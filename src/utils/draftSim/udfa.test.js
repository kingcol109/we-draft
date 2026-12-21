import { buildBoard, initSim, stepCpu } from "./engine";
import { initUdfa, tickUdfa, userBid, warRoomTargets, finishUdfa, budgetLeft, bidBlock, udfaSummary, committed, UDFA_BUDGET, UDFA_TICK_MS, QUIET_MS, BIDS, setAutoBid, clearAutoBid, withdrawOffer, autoBlock, autoAmount, AUTO_STEP, CPU_CYCLE_MS } from "./udfa";

const TEAMS = Array.from({ length: 32 }, (_, i) => `T${String(i).padStart(2, "0")}`);
const POS = ["QB", "WR", "EDGE", "OL", "DB", "RB", "LB", "DL", "TE", "OL", "DB", "WR"];
const order = [1, 2, 3, 4, 5, 6, 7].flatMap((round) => TEAMS.map((t, i) => ({ Pick: (round - 1) * 32 + i + 1, Round: round, Team: t })));
// A real class leaves ~340 undrafted after 7 rounds (values run off board rank, so the rounds matter).
const prospects = Array.from({ length: 600 }, (_, i) => ({ id: `p${String(i).padStart(3, "0")}`, First: "F", Last: `L${i}`, Position: POS[i % POS.length], School: "S", Slug: `s${i}` }));
const grades = Object.fromEntries(prospects.map((p, i) => [p.id, [1 + i * 0.015, 5]]));
// Three needs a team, like the real ones (one urgent, two depth-ish).
const KEYS = ["WR", "CB", "EDGE", "OT", "S", "LB", "IDL", "G", "RB", "TE", "QB", "C"];
const needs = Object.fromEntries(TEAMS.map((t, i) => [t, {
  [KEYS[i % 12]]: { labels: ["Upgrade Needed"] },
  [KEYS[(i + 5) % 12]]: { labels: ["Upgrade Wanted"] },
  [KEYS[(i + 7) % 12]]: { labels: ["Depth Needed"] },
}]));

function drafted(userTeams = []) {
  // The CPU drafts for everyone; the user's teams are only the bidders here.
  let sim = initSim({ order, board: buildBoard(prospects, grades), seed: 7, rounds: 7, needs, cpuTrades: "off" });
  while (!sim.done) sim = stepCpu(sim).state;
  return { ...sim, userTeams };
}

test("UDFA frenzy: pool, budgets, signings at the clock", () => {
  const sim = drafted();
  // Across seeds: where the best UDFA lands.
  // eslint-disable-next-line no-console
  console.log("tops", [1, 2, 3, 4, 5, 6].map((sd) => {
    const d = finishUdfa(initUdfa(sim, { teams: TEAMS, userTeams: [], seed: sd }));
    return Math.max(...d.pool.map((id) => d.players[id].top)) / 1000;
  }));
  let u = initUdfa(sim, { teams: TEAMS, userTeams: [], seed: 3 });
  // Everyone undrafted: 600 prospects, 224 picks.
  expect(u.pool).toHaveLength(600 - 224);
  // Halfway: the running totals match the offers on the board.
  let mid = u;
  for (let i = 0; i < 90000 / UDFA_TICK_MS; i += 1) mid = tickUdfa(mid);
  TEAMS.forEach((t) => {
    const leading = mid.pool.reduce((sum, id) => (mid.players[id].status === "open" && mid.players[id].leader === t ? sum + mid.players[id].top : sum), 0);
    expect(committed(mid, t)).toBe(mid.spent[t] + leading);
  });
  u = finishUdfa(u);
  expect(u.done).toBe(true);
  const signed = u.pool.map((id) => u.players[id]).filter((p) => p.status === "signed");
  // Nobody left open; nobody over budget.
  expect(u.pool.every((id) => u.players[id].status !== "open")).toBe(true);
  TEAMS.forEach((t) => expect(u.spent[t]).toBeLessThanOrEqual(UDFA_BUDGET));
  const top = Math.max(...signed.map((p) => p.top));
  // The best UDFA goes for around $300K.
  expect(top).toBeGreaterThan(200000);
  expect(top).toBeLessThan(450000);
  // eslint-disable-next-line no-console
  console.log("signed", signed.length, "top 8", signed.slice(0, 8).map((p) => p.top / 1000), "tail", signed.slice(-5).map((p) => p.top / 1000));
});

test("UDFA frenzy: the user's buttons", () => {
  const sim = drafted(["T00"]);
  let u = initUdfa(sim, { teams: TEAMS, userTeams: ["T00"], seed: 3 });
  const id = u.pool[0];
  u = userBid(u, "T00", id, "high");
  expect(u.players[id]).toMatchObject({ top: BIDS.high.open, leader: "T00" });
  expect(budgetLeft(u, "T00")).toBe(UDFA_BUDGET - BIDS.high.open);
  // Leading already → can't bid over himself.
  expect(bidBlock(u, "T00", id, "low")).toBe("leading");
  expect(userBid(u, "T00", id, "low")).toBe(u);
  // Nobody tops it for QUIET_MS → he signs (unless a CPU team jumps in).
  let t = u;
  for (let i = 0; i < QUIET_MS / UDFA_TICK_MS; i += 1) t = tickUdfa(t);
  const pl = t.players[id];
  expect(pl.leader !== "T00" || pl.status === "signed").toBe(true);
  const done = finishUdfa(t);
  expect(udfaSummary(done).T00.spent).toBe(done.spent.T00);
});

test("UDFA frenzy: CPU plans spread out, lone low offers get contested", () => {
  const sim = drafted(["T00"]);
  const u0 = initUdfa(sim, { teams: TEAMS, userTeams: ["T00"], seed: 5 });
  // The War Room: the user's own plan, top targets first.
  const room = warRoomTargets(u0, "T00");
  expect(room.length).toBeGreaterThanOrEqual(10);
  expect(room[0].tier).toBe("top");
  // The user opens at $50K on 20 deeper players (pool spots 30–150) before the clock.
  let u = u0;
  const picks = u.pool.filter((_, i) => i >= 30 && i < 150 && i % 6 === 0);
  picks.forEach((id) => { u = userBid(u, "T00", id, "low"); });
  // The first minute: who's drawn a CPU offer, by pool spot.
  let t = u;
  for (let i = 0; i < 60000 / UDFA_TICK_MS; i += 1) t = tickUdfa(t);
  const offered = t.pool.map((id, i) => [i, t.players[id]]).filter(([, pl]) => pl.bidders.some((b) => b !== "T00"));
  const bucket = (lo, hi) => offered.filter(([i]) => i >= lo && i < hi).length;
  const done = finishUdfa(t);
  const counts = TEAMS.slice(1).map((tm) => done.signed[tm].length);
  const mineKept = picks.filter((id) => done.players[id].leader === "T00").length;
  // eslint-disable-next-line no-console
  console.log("first minute CPU-offered by pool spot", { "0-10": bucket(0, 10), "10-30": bucket(10, 30), "30-80": bucket(30, 80), "80-150": bucket(80, 150), "150+": bucket(150, 999) },
    "\nCPU signings per team", counts.join(","), "\nuser kept", mineKept, "of", picks.length, "lone $50K offers",
    "\ntop price", Math.max(...done.pool.map((id) => done.players[id].top)) / 1000);
  expect(Math.min(...counts)).toBeGreaterThanOrEqual(6);
  expect(Math.max(...counts)).toBeLessThanOrEqual(15);
  expect(bucket(30, 150)).toBeGreaterThan(10);
});

test("UDFA frenzy: auto-bid holds the max, answers +$25K, gives the rest back", () => {
  const sim = drafted(["T00"]);
  let u = initUdfa(sim, { teams: TEAMS, userTeams: ["T00"], seed: 7 });
  const id = u.pool[0];
  // Below the minimum / over the budget: refused.
  expect(autoBlock(u, "T00", id, 40000)).toBe("min");
  expect(autoBlock(u, "T00", id, UDFA_BUDGET + 5000)).toBe("budget");
  // $200K max: opens at Bid High's $75K, the whole $200K held.
  u = setAutoBid(u, "T00", id, 200000);
  expect(u.players[id]).toMatchObject({ top: BIDS.high.open, leader: "T00" });
  expect(committed(u, "T00")).toBe(200000);
  expect(budgetLeft(u, "T00")).toBe(UDFA_BUDGET - 200000);
  // Topped by $5K → it answers with the top + $25K, still holding $200K in all.
  u = { ...u, players: { ...u.players, [id]: { ...u.players[id], top: 90000, leader: "T01" } }, lead: { ...u.lead, T00: 0, T01: 90000 } };
  u = tickUdfa(u);
  expect(u.players[id]).toMatchObject({ leader: "T00", top: 115000 });
  expect(committed(u, "T00")).toBe(200000);
  // Past the max: never more than the max.
  expect(autoAmount({ top: 190000 }, 200000)).toBe(200000);
  expect(autoAmount({ top: 200000 }, 200000)).toBe(null);
  expect(autoAmount({ top: 100000 }, 200000)).toBe(100000 + AUTO_STEP);
  // Cleared: only the leading offer stays committed.
  const c = clearAutoBid(u, "T00", id);
  expect(committed(c, "T00")).toBe(c.players[id].leader === "T00" ? c.players[id].top : 0);
  // At 0:00 he signs for his offer — what's left of the max is back.
  const done = finishUdfa(u);
  expect(committed(done, "T00")).toBe(done.spent.T00);
});

test("UDFA frenzy: the CPU bids only on its cycle", () => {
  const sim = drafted([]);
  let u = initUdfa(sim, { teams: TEAMS, userTeams: [], seed: 4 });
  const offersAt = [];
  for (let i = 0; i < 30000 / UDFA_TICK_MS; i += 1) {
    const before = u.log.length;
    u = tickUdfa(u);
    if (u.log.slice(before).some((e) => e.type === "bid")) offersAt.push(u.t);
  }
  expect(offersAt.length).toBeGreaterThan(0);
  offersAt.forEach((t) => expect(t % CPU_CYCLE_MS).toBe(0));
});

test("UDFA War Room: a 15-man class that fits the budget, one QB, none of the top QBs after an early one", () => {
  const sim = drafted();
  const qbTeam = TEAMS.find((t) => sim.picks.some((pk) => pk.owner === t && pk.selection && sim.byId[pk.selection].Position === "QB"));
  const other = TEAMS.find((t) => !sim.picks.some((pk) => pk.owner === t && pk.selection && sim.byId[pk.selection].Position === "QB"));
  const u = initUdfa(sim, { teams: TEAMS, userTeams: [qbTeam, other].filter(Boolean), seed: 3 });
  const topQbs = u.pool.filter((id) => u.players[id].pos === "QB").slice(0, 5);
  [qbTeam, other].filter(Boolean).forEach((team) => {
    const list = warRoomTargets(u, team);
    expect(list).toHaveLength(15);
    expect(list.reduce((s, e) => s + e.ceiling, 0)).toBeLessThanOrEqual(UDFA_BUDGET);
    expect(list.filter((e) => e.pos === "QB").length).toBeLessThanOrEqual(1);
    expect(team === qbTeam && list.some((e) => topQbs.includes(e.id))).toBe(false);
    // eslint-disable-next-line no-console
    console.log(team, list.map((e) => `${e.pos}:${e.ceiling / 1000}`).join(" "));
  });
});

test("UDFA: an offer made before the clock can be taken back, not after", () => {
  const sim = drafted(["T00"]);
  let u = initUdfa(sim, { teams: TEAMS, userTeams: ["T00"], seed: 5 });
  const [a, b] = u.pool;
  u = userBid(u, "T00", a, "low");
  u = setAutoBid(u, "T00", b, 150000);
  expect(u.players[a].leader).toBe("T00");
  const before = budgetLeft(u, "T00");
  u = withdrawOffer(withdrawOffer(u, "T00", a), "T00", b);
  expect(u.players[a]).toMatchObject({ leader: null, top: 0, bids: 0, bidders: [] });
  expect(u.players[b].leader).toBe(null);
  expect(u.auto.T00[b]).toBeUndefined();
  expect(u.lead.T00).toBe(0);
  expect(budgetLeft(u, "T00")).toBe(UDFA_BUDGET);
  expect(budgetLeft(u, "T00")).toBeGreaterThan(before);
  expect(u.log.some((x) => x.id === a || x.id === b)).toBe(false);
  // He can be bid on again, and once the clock runs the offer stands.
  u = tickUdfa(userBid(u, "T00", a, "low"));
  expect(withdrawOffer(u, "T00", a)).toBe(u);
});
