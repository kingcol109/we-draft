import { buildBoard, initSim, stepCpu } from "./engine";
import { initUdfa, tickUdfa, userBid, warRoomTargets, finishUdfa, budgetLeft, bidBlock, udfaSummary, committed, UDFA_BUDGET, QUIET_MS, BIDS } from "./udfa";

const TEAMS = Array.from({ length: 32 }, (_, i) => `T${String(i).padStart(2, "0")}`);
const POS = ["QB", "WR", "EDGE", "OL", "DB", "RB", "LB", "DL", "TE", "OL", "DB", "WR"];
const order = [1, 2, 3].flatMap((round) => TEAMS.map((t, i) => ({ Pick: (round - 1) * 32 + i + 1, Round: round, Team: t })));
// A real class leaves ~340 undrafted after 7 rounds; 3 rounds here, so 450 prospects.
const prospects = Array.from({ length: 450 }, (_, i) => ({ id: `p${String(i).padStart(3, "0")}`, First: "F", Last: `L${i}`, Position: POS[i % POS.length], School: "S", Slug: `s${i}` }));
const grades = Object.fromEntries(prospects.map((p, i) => [p.id, [1 + i * 0.03, 5]]));
// Three needs a team, like the real ones (one urgent, two depth-ish).
const KEYS = ["WR", "CB", "EDGE", "OT", "S", "LB", "IDL", "G", "RB", "TE", "QB", "C"];
const needs = Object.fromEntries(TEAMS.map((t, i) => [t, {
  [KEYS[i % 12]]: { labels: ["Upgrade Needed"] },
  [KEYS[(i + 5) % 12]]: { labels: ["Upgrade Wanted"] },
  [KEYS[(i + 7) % 12]]: { labels: ["Depth Needed"] },
}]));

function drafted(userTeams = []) {
  // The CPU drafts for everyone; the user's teams are only the bidders here.
  let sim = initSim({ order, board: buildBoard(prospects, grades), seed: 7, rounds: 3, needs, cpuTrades: "off" });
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
  // Everyone undrafted: 450 prospects, 96 picks.
  expect(u.pool).toHaveLength(450 - 96);
  // Halfway: the running totals match the offers on the board.
  let mid = u;
  for (let i = 0; i < 90; i += 1) mid = tickUdfa(mid);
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
  for (let i = 0; i < QUIET_MS / 1000; i += 1) t = tickUdfa(t);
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
  for (let i = 0; i < 60; i += 1) t = tickUdfa(t);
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
