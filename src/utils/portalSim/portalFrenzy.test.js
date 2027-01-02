import { HEAD, KINDS, MIN_OFFER, PERIOD_MS, VISITS, VISIT_MAX, autoHeld, bid, budgetLeft, clearAuto, finishPeriod, headStart, initFrenzy, priceOf, rowOf, setAuto, standing, star, startPeriod, suggestions, tick, visit } from "./portalFrenzy";

// Eight schools, a few players a position, one in four in the portal.
const SCHOOLS = [["Ohio State", "Big 10"], ["Florida State", "ACC"], ["Georgia", "SEC"], ["Iowa", "Big 10"], ["Akron", "MAC"], ["UCF", "Big 12"], ["Toledo", "MAC"], ["Texas", "SEC"]];
const slugOf = (s) => s.toLowerCase().replace(/ /g, "-");
const POS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
const data = () => ({
  pool: {
    season: 2026,
    teams: SCHOOLS.map(([school, conference], i) => ({ slug: slugOf(school), school, conference, loc: [30 + i, -84 + i] })),
    players: SCHOOLS.flatMap(([school], i) => POS.flatMap((pos, j) => [0, 1, 2, 3].map((k) => ({
      id: `${i}-${j}-${k}`, name: `P ${i}${j}${k}`, pos, team: slugOf(school), stars: 2 + ((i + j + k) % 4), elig: 2, role: k ? "reserve" : "starter", home: [30 + k, -84 + j], live: k === 1,
    })))),
  },
  factors: {}, tiers: {}, config: {},
});
const start = (o) => initFrenzy(data(), { userTeam: "florida-state", seed: 7, ...o });
const target = (s) => Object.values(s.players).find((p) => p.from !== "florida-state" && p.ask * 1.3 < s.teams["florida-state"].budget).id;

test("only real portal players are available", () => {
  const s = start();
  expect(Object.keys(s.players)).toHaveLength(72);
  expect(Object.keys(s.players).every((id) => id.endsWith("-1"))).toBe(true);
});

test("the total is the offer plus the head start, and a visit raises it for free", () => {
  let s = startPeriod(start());
  const id = target(s);
  s = bid(s, id, "market");
  const before = s.players[id];
  expect(before.leader).toBe("florida-state");
  expect(before.top).toBe(before.held + headStart(s, "florida-state", id).total);
  const spent = s.teams["florida-state"].lead;
  s = visit(s, id);
  expect(s.players[id].top - before.top).toBe(Math.round(before.ask * HEAD.visit));
  expect(s.teams["florida-state"].lead).toBe(spent);
});

test("visits are capped per player and per period", () => {
  let s = startPeriod(start());
  const id = target(s);
  for (let i = 0; i < 5; i += 1) s = visit(s, id);
  expect(s.players[id].visits["florida-state"]).toBe(VISIT_MAX);
  expect(s.teams["florida-state"].visitsLeft).toBe(VISITS - VISIT_MAX);
});

test("a button's price takes the lead, never under the minimum", () => {
  const s = startPeriod(start());
  const other = bid({ ...s, user: "georgia" }, target(s), "market");
  const mine = { ...other, user: "florida-state" };
  const id = target(s);
  KINDS.forEach((k) => expect(priceOf(mine, "florida-state", id, k)).toBeGreaterThanOrEqual(s.players[id].ask * MIN_OFFER));
  const after = bid(mine, id, "low");
  expect(after.players[id].leader).toBe("florida-state");
});

test("schools he's known to like: a head start, recommended, and one quarterback, not two", () => {
  const qbs = Object.values(start().players).filter((p) => p.pos === "QB" && p.from !== "florida-state" && p.from !== "georgia").slice(0, 2).map((p) => p.id);
  const interest = Object.fromEntries(qbs.map((id) => [id, ["florida-state", "georgia"]]));
  const s = initFrenzy({ ...data(), interest }, { userTeam: "florida-state", seed: 7 });
  expect(headStart(s, "florida-state", qbs[0]).parts.want).toBe(Math.round(s.players[qbs[0]].ask * HEAD.want));
  expect(headStart(s, "texas", qbs[0]).parts.want).toBe(0);
  expect(suggestions(s).filter((x) => x.kind === "like").map((x) => x.id).sort()).toEqual([...qbs].sort());
  const plan = startPeriod(s).teams.georgia.plan;
  expect(plan.filter((w) => w.list.some((c) => qbs.includes(c.id))).length).toBeLessThanOrEqual(1);
});

test("real commitments are locked in and paid for; from scratch they're available again", () => {
  const d = data();
  const p = d.pool.players.find((x) => x.live && x.team === "akron" && x.pos === "WR");
  p.realTo = "georgia";
  const s = initFrenzy(d, { userTeam: "florida-state", seed: 7 });
  const z = initFrenzy(d, { userTeam: "florida-state", seed: 7, scratch: true });
  expect(s.players[p.id]).toBeUndefined();
  expect(s.teams.georgia.real).toEqual([p.id]);
  expect(s.teams.georgia.rooms.WR.some((x) => x.id === p.id)).toBe(true);
  expect(s.teams.georgia.budget).toBeLessThan(z.teams.georgia.budget);
  expect(z.players[p.id].status).toBe("open");
  expect(z.teams.georgia.rooms.WR.some((x) => x.id === p.id)).toBe(false);
});

test("a close race never ends in period 1", () => {
  let s = startPeriod(start());
  const id = target(s);
  s = bid(s, id, "market");
  const p = s.players[id];
  s = { ...s, players: { ...s.players, [id]: { ...p, second: p.top - 1 } } };
  expect(["close", "bigger"]).toContain(standing(s, id).key);
});

test("a full run: budgets hold, everyone's settled, and the seed replays it", () => {
  const play = () => {
    let s = start();
    suggestions(s).forEach((x) => { s = star(s, x.id); });
    s = finishPeriod(startPeriod(s));
    expect(s.phase).toBe("half");
    return finishPeriod(startPeriod(s));
  };
  const s = play();
  expect(s.phase).toBe("done");
  expect(s.log.length).toBeGreaterThan(0);
  expect(Object.values(s.players).every((p) => p.status === "signed" || p.status === "unsigned")).toBe(true);
  Object.values(s.teams).forEach((t) => { expect(t.spent).toBeLessThanOrEqual(t.budget); expect(t.lead).toBe(0); });
  expect(play().log).toEqual(s.log);
});

test("the last 15 seconds are only for schools already in on him", () => {
  let s = startPeriod(finishPeriod(startPeriod(start())));
  while (s.t < PERIOD_MS - 15000) s = tick(s);
  const open = Object.values(s.players).find((p) => p.status === "open" && p.from !== s.user && !p.offers[s.user] && !p.visits[s.user]);
  if (open) expect(rowOf(s, open.id).prices.low.block).toBe("late");
});

test("auto-bid holds its max, answers a rival, and never pays past the max", () => {
  let s = startPeriod(start());
  const id = target(s);
  const team = "florida-state";
  const max = Math.ceil((s.players[id].ask * 1.3) / 5000) * 5000;
  const had = budgetLeft(s, team);
  s = setAuto(s, id, max);
  expect(s.players[id].leader).toBe(team);
  expect(had - budgetLeft(s, team)).toBe(max);
  s = { ...bid({ ...s, user: "georgia", auto: {} }, id, "low"), user: team, auto: s.auto };
  expect(s.players[id].leader).toBe("georgia");
  s = tick(s);
  expect(s.players[id].offers[team]).toBeLessThanOrEqual(max);
  expect(autoHeld(clearAuto(s, id), team)).toBe(0);
  s = finishPeriod(startPeriod(finishPeriod(s)));
  if (s.players[id].signed?.slug === team) expect(s.players[id].signed.nil).toBeLessThanOrEqual(max);
  expect(s.teams[team].spent).toBeLessThanOrEqual(s.teams[team].budget);
});
