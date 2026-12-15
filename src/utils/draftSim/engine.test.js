import {
  withinValue, chooseCpuPick, buildBoard, applyMyGrades, buildTeamBoards, gradeSpreadFactor, VARIANCE, DEFAULT_VARIANCE, teamRank, initSim, stepCpu, makePick, isUserOnClock, currentPick, findTradeUpOffers, acceptOffer, movedUp,
  teamHaul, pickValue, letterFor, evaluateProposal, applyProposal, tradeablePicks, pickWorth, pickName, pickByKey, warRoomFor, likelyPicks, sideOf, needName, needWord, groupedNeeds,
  positionValue, earlyNudge, resolveNeeds, needKeysFor, needPull, roleFit, needFor, depthOnly, shuffleOrder, relabelOrder, swapTeams, orderTeams, ROLES, ROLE_WEIGHT, needWeight,
} from "./engine";
import { reactTo, shockOf, LIVE_ANALYSTS, ANALYSTS, weDraftFacts, statFacts, pickVars, ISAAC_LINES, MAKALI_LINES, DAVIN_LINES, lineText, gradeTake, applyDeskLines, applyDeskLegends, davinSuggestion, applyPlayerTakes, singular } from "./analysts";
import { bestGame } from "./data";

const TEAMS = ["AAA", "BBB", "CCC", "DDD"];
const POS = ["QB", "WR", "EDGE", "OL", "DB", "RB", "LB", "DL", "TE"];

// 4 teams × 3 rounds, 40 prospects graded in id order.
const order = [1, 2, 3].flatMap((round) => TEAMS.map((t, i) => ({ Pick: (round - 1) * 4 + i + 1, Round: round, Team: t })));
const prospects = Array.from({ length: 40 }, (_, i) => ({
  id: `p${String(i).padStart(2, "0")}`, First: "F", Last: `L${i}`, Position: POS[i % POS.length], School: "S", Slug: `s${i}`,
}));
const grades = Object.fromEntries(prospects.map((p, i) => [p.id, [1 + i * 0.2, 5]]));
const board = buildBoard(prospects, grades, { p10: [{ a: "AAA", s: 95, GM: 95 }] });
const sim = (opts = {}) => initSim({ order, board, seed: 42, rounds: 3, ...opts });

test("board: graded by grade, ungraded last by fit", () => {
  const b = buildBoard([...prospects.slice(0, 3), { id: "zz", Position: "QB" }, { id: "yy", Position: "WR" }], grades, { yy: [{ a: "AAA", s: 80 }] });
  expect(b.map((p) => p.id)).toEqual(["p00", "p01", "p02", "yy", "zz"]);
  expect(b[0].rank).toBe(1);
});

test("my board: their grades re-rank it, community fills the rest", () => {
  // p30's community grade is 7.0; they grade him Early First (1) → into the
  // first-round bucket, behind the community's p00–p02 (ties keep board order).
  const mine = applyMyGrades(board, { p30: 1, p01: 9, nope: 1 });
  expect(mine.slice(0, 4).map((p) => p.id)).toEqual(["p00", "p02", "p30", "p03"]);
  expect(mine.find((p) => p.id === "p30")).toMatchObject({ avg: 1, mine: true, rank: 3, count: 5 });
  expect(mine.find((p) => p.id === "p01")).toMatchObject({ avg: 9, mine: true });
  expect(mine.find((p) => p.id === "p02").mine).toBeUndefined();
  expect(mine.map((p) => p.rank)).toEqual(mine.map((_, i) => i + 1));
  const qbs = mine.filter((p) => p.Position === "QB");
  expect(qbs.map((p) => p.positionRank)).toEqual(qbs.map((_, i) => i + 1));
  // None of theirs on this board → the board untouched.
  expect(applyMyGrades(board, { nope: 1 })).toBe(board);
  expect(applyMyGrades(board)).toBe(board);
});

test("rounds limit the picks; traded picks belong to the new team", () => {
  const s = initSim({ order: order.map((p) => (p.Pick === 2 ? { ...p, Traded: "DDD" } : p)), board, rounds: 2, seed: 1 });
  expect(s.picks).toHaveLength(8);
  expect(s.picks[1]).toMatchObject({ owner: "DDD", via: "BBB", inRound: 2 });
});

test("a CPU-only sim is deterministic and never drafts a player twice", () => {
  const run = () => {
    let s = sim({ chaos: 0 });
    while (!s.done) s = stepCpu(s).state;
    return s.picks.map((p) => p.selection);
  };
  const a = run();
  expect(a).toEqual(run());
  expect(new Set(a).size).toBe(a.length);
  expect(a.every(Boolean)).toBe(true);
});

test("strong staff fit pulls a player up the board", () => {
  // p10 is No. 11 on the board but a 95 fit for AAA, picking 1st.
  const { event } = (() => { const r = stepCpu(sim({ chaos: 0 })); return { event: r.events.find((e) => e.type === "pick") }; })();
  expect(event.team).toBe("AAA");
  expect(["p00", "p10"]).toContain(event.prospect.id);
});

test("the CPU stops for the user's pick", () => {
  let s = sim({ userTeams: ["CCC"], chaos: 0 });
  s = stepCpu(s).state;
  s = stepCpu(s).state;
  expect(isUserOnClock(s)).toBe(true);
  expect(stepCpu(s).state).toBe(s);
  const { state, event } = makePick(s, board[30].id);
  expect(event).toMatchObject({ isUser: true, team: "CCC", value: 3 - 31 });
  expect(state.idx).toBe(3);
});

test("accepting a trade swaps the picks", () => {
  const s = sim({ userTeams: ["AAA"] });
  const offer = { team: "CCC", give: [3, 7], ratio: 1.1, value: 0, target: board[0] };
  const { state, event } = acceptOffer(s, offer);
  expect(currentPick(state)).toMatchObject({ owner: "CCC", via: "AAA" });
  expect(state.picks.filter((p) => p.owner === "AAA").map((p) => p.overall)).toEqual([3, 5, 7, 9]);
  expect(event).toMatchObject({ type: "trade", from: "AAA", to: "CCC", userInvolved: true });
});

test("trade-up offers pay at least the pick's chart value", () => {
  const s = { ...sim({ userTeams: ["AAA"] }), chart: {} };
  findTradeUpOffers(s, { threshold: 0 }).forEach((o) => {
    expect(o.value).toBeGreaterThanOrEqual(pickValue({}, 1));
    expect(o.give.every((n) => n > 1)).toBe(true);
  });
});

test("grades: letters and a team's haul", () => {
  expect(letterFor(1.2)).toBe("A+");
  expect(letterFor(0)).toBe("B");
  expect(letterFor(-1.7)).toBe("D");
  expect(letterFor(-5)).toBe("F-");
  let s = sim({ chaos: 0 });
  while (!s.done) s = stepCpu(s).state;
  const h = teamHaul(s, "BBB");
  expect(h.rows).toHaveLength(3);
  expect(h.letter).toMatch(/^([A-D][+-]?|F-?)$/);
  const take = gradeTake(h, { teamName: (t) => t, nickname: (t) => t, rand: () => 0.1 });
  expect(take.analyst.id).toBe("isaac");
  expect(take.text).not.toMatch(/[{}]/);
  expect(gradeTake({ ...h, rows: [], letter: "—" }, { rand: () => 0.1 })).toBeNull();
});

test("the desk: We-Draft always posts first, Davin's live", () => {
  const { events } = stepCpu(sim({ chaos: 0 }));
  const ctx = { teamName: (t) => t, nickname: (t) => t, staff: {}, rand: () => 0.1 };
  const posts = reactTo(events.find((e) => e.type === "pick"), ctx);
  expect(posts[0].analyst.id).toBe("wedraft");
  expect(posts[0].text).toMatch(/^PICK 1 · AAA/);
  expect(LIVE_ANALYSTS.map((a) => a.id)).toContain("davin");
});

test("board: official class rank wins, position ranks count within the position", () => {
  const b = buildBoard([
    { id: "a", Position: "QB", cr: 3 }, { id: "b", Position: "WR", cr: 1 }, { id: "c", Position: "QB", cr: 2 }, { id: "d", Position: "QB" },
  ], { d: [1, 9] });
  expect(b.map((p) => p.id)).toEqual(["b", "c", "a", "d"]);
  expect(b.map((p) => p.positionRank)).toEqual([1, 1, 2, 3]);
});

const deskCtx = (chatter, r = 0.99) => ({ teamName: (t) => t, nickname: (t) => t, staff: {}, season: 2026, chatter, memory: {}, rand: () => r });

test("personalities: always on the user's pick, per desk chatter otherwise", () => {
  // A quiet mid-round pick (No. 1 always gets a take — tested below).
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  const cpu = { ...first, pick: { ...first.pick, overall: 3 }, value: 0 };
  const ids = (ctx, e) => reactTo(e, ctx).map((p) => p.analyst.id);
  const personalities = ["isaac", "pp", "makali", "davin"];
  expect(ids(deskCtx("mine"), cpu)).toEqual(["wedraft"]);
  // Every pick (the default): We-Draft.com, then exactly one personality.
  for (let r = 0; r < 1; r += 0.1) {
    const out = ids(deskCtx("all", r), cpu);
    expect(out).toHaveLength(2);
    expect(out[0]).toBe("wedraft");
    expect(personalities).toContain(out[1]);
  }
  expect(ids(deskCtx("some", 0.99), cpu)).toEqual(["wedraft"]);
  expect(ids(deskCtx("mine"), { ...cpu, isUser: true })).toHaveLength(2);
  // Makali on Rutgers players and Eagles picks, almost always.
  const rutgers = { ...cpu, prospect: { ...cpu.prospect, School: "Rutgers" } };
  const hits = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8].filter((r) => ids(deskCtx("all", r), rutgers)[1] === "makali").length;
  expect(hits).toBeGreaterThanOrEqual(5);
  const ctx = { ...deskCtx("all", 0.5), memory: { lastVoice: "isaac" } };
  const post = reactTo({ ...rutgers, team: "PHI" }, ctx)[1];
  expect(post.analyst.id).toBe("makali");
  expect(MAKALI_LINES.rutgersEagles.lines.some((l) => post.text.startsWith(l.split("{")[0]))).toBe(true);
});

test("Isaac brings up a big CFBD game; the best one is picked from the log", () => {
  expect(bestGame([
    { opponent: "Ohio", stats: { defensive: { SACKS: "2", TOT: "5" } } },
    { opponent: "Tennessee", stats: { defensive: { SACKS: "4", TFL: "4" } } },
    { opponent: "Kent State", stats: { rushing: { YDS: "60" } } },
  ])).toEqual({ line: "4 sacks", opp: "Tennessee" });
  expect(bestGame([{ opponent: "Ohio", stats: { defensive: { SACKS: "1" } } }])).toBeNull();
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  const e = { ...first, pick: { ...first.pick, overall: 9 }, value: 0, fit: null, positionRun: 0, prospect: { ...first.prospect, Position: "EDGE" } };
  const games = { [e.prospect.id]: { line: "4 sacks", opp: "Tennessee" } };
  const kc = ANALYSTS.find((a) => a.id === "isaac").react(e, { ...deskCtx("all", 0.1), games });
  expect(kc.text).toMatch(/4 sacks/);
  expect(kc.text).toMatch(/Tennessee/);
});

test("We-Draft.com facts: national leader, community traits, position rank", () => {
  const p = {
    ...board[0], First: "Colin", Last: "Simmons", Position: "EDGE", positionRank: 1, strengths: ["Bend", "First Step"], weaknesses: ["Run Defense"],
    stats: { leaders: [{ key: "sacks", title: "Sacks", v: 10, rank: 1, tied: false }], lines: {} },
  };
  const e = { type: "pick", pick: { overall: 3, round: 1 }, team: "AAA", prospect: p, value: 2, fit: null, positionRun: 1, positionOrdinal: 1 };
  expect(weDraftFacts(e, deskCtx("some")).map((f) => f.cat)).toEqual(expect.arrayContaining(["traitsBoth", "posRankTop"]));
  expect(statFacts(e, deskCtx("some")).map((f) => f.cat)).toEqual(["leaderFirst"]);
  // We-Draft.com: one fact, never a rank (the card's tiles carry board and position rank).
  const post = reactTo(e, { ...deskCtx("mine"), rand: () => 0 })[0];
  expect(post.lines).toHaveLength(1);
  expect(post.lines[0]).not.toMatch(/board rank|No\. 1 |top-rated/i);
  expect(post.card).toMatchObject({ first: "Colin", last: "Simmons", posRank: 1 });
  // Dr. PP Johnson reads the numbers.
  const pp = ANALYSTS.find((a) => a.id === "pp").react(e, { ...deskCtx("all"), rand: () => 0 });
  expect(pp.lines[0]).toBe("Simmons' 10 sacks in 2026 are the most in college football.");
});

test("No. 1 overall gets first-pick wording, never 'sitting there a few picks'", () => {
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  expect(first.pick.overall).toBe(1);
  for (let r = 0; r < 1; r += 0.05) {
    const posts = reactTo(first, { ...deskCtx("some"), year: "2027", rand: () => r });
    const kc = posts.find((p) => p.analyst.id === "isaac");
    expect(ISAAC_LINES.firstOverall.lines.map(lineText).some((l) => kc.text.startsWith(l.split("{")[0]))).toBe(true);
    expect(kc.text).not.toMatch(/sitting there/);
  }
  const later = { ...first, pick: { ...first.pick, overall: 3 }, value: 0, fit: null, positionRun: 0, prospect: { ...first.prospect, Position: "WR" } };
  const isaac = ANALYSTS.find((a) => a.id === "isaac");
  for (let r = 0; r < 1; r += 0.05) {
    expect(isaac.react(later, { ...deskCtx("all"), rand: () => r }).text).not.toMatch(/sitting there/);
  }
});

test("proposed trades: the CPU wants more than it gives, then the picks swap", () => {
  const s = { ...sim({ userTeams: ["DDD"] }), chart: { 4: 1800, 5: 1700, 8: 1400, 12: 1100, 1: 3000 } };
  // DDD's No. 8 for AAA's No. 5: not enough.
  expect(evaluateProposal(s, { give: [8], get: [5] }).accept).toBe(false);
  expect(applyProposal(s, { team: "DDD", partner: "AAA", give: [8], get: [5] }).event).toBe(null);
  // No. 8 + No. 12 (2500) for No. 5 (1700 × 1.05 = 1785): done.
  const { state, event } = applyProposal(s, { team: "DDD", partner: "AAA", give: [8, 12], get: [5] });
  expect(state.picks.find((p) => p.overall === 5)).toMatchObject({ owner: "DDD", via: "AAA" });
  expect(state.picks.filter((p) => [8, 12].includes(p.overall)).map((p) => p.owner)).toEqual(["AAA", "AAA"]);
  expect(event).toMatchObject({ type: "trade", to: "DDD", from: "AAA", userInvolved: true });
  expect(event.give.map((p) => p.overall)).toEqual([8, 12]);
  // Only undrafted picks after the clock are tradeable.
  expect(tradeablePicks(state, "DDD").map((p) => p.overall)).toEqual([4, 5]);
  // The pick on the clock: AAA's GM loves a player there (fit 95), so the
  // chart alone (No. 4 + No. 8 = 3200 for No. 1's 3150) isn't enough.
  expect(evaluateProposal(s, { give: [4, 8], get: [1] }).accept).toBe(false);
});

test("trades: a CPU team that's moved up doesn't trade back down", () => {
  // CCC trades up into No. 1 — nobody can then trade up into it from CCC.
  const s = sim();
  const { state } = acceptOffer(s, { team: "CCC", give: [3, 7], ratio: 1.1, value: 0, target: board[0] });
  expect(movedUp(state, "CCC")).toBe(true);
  expect(movedUp(state, "AAA")).toBe(false);
  expect(findTradeUpOffers(state, { threshold: 0 })).toEqual([]);
  // The user moves AAA up to No. 4 in a proposal; AAA then won't give it back, at any price.
  const u = { ...sim({ userTeams: ["DDD"] }), chart: { 4: 1800, 5: 1700, 8: 1400, 9: 1000, 12: 1100, 1: 3000 } };
  const up = applyProposal(u, { team: "DDD", partner: "AAA", give: [4], get: [5] }).state;
  expect(movedUp(up, "AAA")).toBe(true);
  const back = evaluateProposal(up, { give: [5, 8, 12], get: [4] });
  expect(back).toMatchObject({ accept: false, movedUp: true });
  // Moving AAA up again is fine.
  expect(evaluateProposal(up, { give: [8], get: [9] }).movedUp).toBeUndefined();
});

test("admin-edited desk lines replace a situation's built-ins, and reset back", () => {
  const before = MAKALI_LINES.any.lines;
  applyDeskLines({ makali: { any: ["{last} is my guy."] } });
  expect(MAKALI_LINES.any.lines).toEqual(["{last} is my guy."]);
  expect(MAKALI_LINES.rutgers.lines.length).toBeGreaterThan(1);
  applyDeskLines({});
  expect(MAKALI_LINES.any.lines).toBe(before);
});

test("coach and GM names fill in as variables", () => {
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  applyDeskLines({ makali: { any: ["{hc} and {gmLast} just got their guy."] } });
  const ctx = { ...deskCtx("all", 0.99), staff: { [first.team]: { HC: { n: "Kevin Stefanski" }, GM: { n: "Andrew Berry Jr." } } } };
  const e = { ...first, pick: { ...first.pick, overall: 9 }, value: 0, prospect: { ...first.prospect, Position: "WR" } };
  expect(ANALYSTS.find((a) => a.id === "makali").react(e, ctx).text).toBe("Kevin Stefanski and Berry just got their guy.");
  applyDeskLines({});
});

test("Davin: loves FSU, compares good picks to FSU legends", () => {
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  const davin = ANALYSTS.find((a) => a.id === "davin");
  const base = { ...first, team: "NYJ", pick: { ...first.pick, overall: 9, round: 1 }, value: 0 };
  const fsuQb = { ...base, prospect: { ...first.prospect, First: "Ashton", Last: "Daniels", School: "Florida State", Position: "QB" } };
  const nextLine = davin.react(fsuQb, { ...deskCtx("all", 0.1), nickname: () => "Jets" }).text;
  expect(nextLine).toMatch(/Jameis Winston|Seminole|Florida State|Doak/);
  expect(davin.weight(fsuQb)).toBeGreaterThan(10);
  // A good non-FSU RB pick (rand under 0.5) → the FSU legend at RB.
  const rb = { ...base, pick: { ...base.pick, round: 2 }, prospect: { ...first.prospect, School: "Oregon", Position: "RB" } };
  expect(davin.react(rb, deskCtx("all", 0.1)).text).toMatch(/Dalvin Cook|Greg Jones|Jashaun Corbin|Tim Riggins|Burt Reynolds/);
  for (let r = 0; r < 1; r += 0.05) expect(davin.react(rb, deskCtx("all", r)).text).not.toMatch(/[{}]/);
});

test("a line with a blank variable is skipped; {legend} fills in any Davin line", () => {
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  // A reach, but short of a Day 2 shock (25).
  const e = { ...first, pick: { ...first.pick, overall: 40, round: 2 }, value: -20, prospect: { ...first.prospect, School: "Oregon", Position: "LB" } };
  const davin = ANALYSTS.find((a) => a.id === "davin");
  applyDeskLines({ davin: { nonsense: ["Has {legend} been picked yet?"], take: ["Has {legend} been picked yet?"] } });
  for (let r = 0; r < 1; r += 0.1) expect(davin.react(e, deskCtx("all", r)).text).toMatch(/^Has \S.* been picked yet\?$/);
  // {gm} with no GM on file: the other line runs instead.
  applyDeskLines({ makali: { any: ["{gm} nailed it.", "Love it."] } });
  const cpu = { ...e, value: 0 };
  for (let r = 0.6; r < 1; r += 0.1) expect(ANALYSTS.find((a) => a.id === "makali").react(cpu, deskCtx("all", r)).text).toBe("Love it.");
  applyDeskLines({});
});

test("kickers and punters: bottom of the board, never a CPU pick early on", () => {
  const b = buildBoard([{ id: "k", Position: "K", cr: 1 }, { id: "a", Position: "QB", cr: 2 }, { id: "p", Position: "P", cr: 3 }, { id: "b", Position: "WR", cr: 4 }]);
  expect(b.map((p) => p.id)).toEqual(["a", "b", "k", "p"]);
  expect(b.find((p) => p.id === "a").rank).toBe(1);
  // A CPU-only sim never takes one.
  let s = initSim({ order: [1, 2, 3, 4].map((n) => ({ Pick: n, Round: 1, Team: `T${n}` })), board: b, rounds: 1, seed: 5 });
  while (!s.done) s = stepCpu(s).state;
  expect(s.picks.map((p) => s.byId[p.selection]?.Position).filter(Boolean)).toEqual(expect.not.arrayContaining(["K", "P"]));
  // The user can, and it's graded as neither value nor reach.
  const u = initSim({ order: [{ Pick: 1, Round: 1, Team: "ME" }], board: b, userTeams: ["ME"], rounds: 1, seed: 5 });
  const { event } = makePick(u, "k");
  expect(event.prospect.Position).toBe("K");
  expect(event.value).toBe(0);
});

test("next year's picks trade at a 15% discount", () => {
  const order = [1, 2, 3, 4].map((n) => ({ Pick: n, Round: 1, Team: `T${n}` }));
  const chart = { 1: 3000, 2: 2600, 3: 2200, 4: 1800 };
  const s = initSim({ order, futureOrder: order, futureYear: 2028, board, chart, userTeams: ["T1"], rounds: 1, seed: 3 });
  const mine = tradeablePicks(s, "T1", { includeCurrent: true });
  const next = mine.find((p) => p.future);
  expect(next).toMatchObject({ year: 2028, number: 1, round: 1, overall: 1001 });
  expect(pickWorth(s, next)).toBe(2550);
  expect(pickName(next)).toBe("2028 R1");
  // T1's 2028 1st (2550) for T4's 2027 1st (1800): they take it, and the pick moves.
  expect(evaluateProposal(s, { give: [1001], get: [4] })).toMatchObject({ give: 2550, get: 1800, accept: true });
  const { state, event } = applyProposal(s, { team: "T1", partner: "T4", give: [1001], get: [4] });
  expect(event).not.toBeNull();
  expect(pickByKey(state, 1001).owner).toBe("T4");
  expect(pickByKey(state, 4).owner).toBe("T1");
});

test("Davin's favorites are editable: positions, ANY, and his joke pick", () => {
  applyDeskLegends([{ name: "Thad Castle", positions: ["LB"], school: "Blue Mountain State" }, { name: "Burt Reynolds", positions: ["ANY"], school: "Florida State" }], [{ name: "Blue Mountain State", logo: "", color1: "#000" }]);
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  const davin = ANALYSTS.find((a) => a.id === "davin");
  const rb = { ...first, pick: { ...first.pick, overall: 40, round: 2 }, value: 2, prospect: { ...first.prospect, School: "Oregon", Position: "RB" } };
  // An RB comparison can only be the ANY favorite.
  expect(davin.react(rb, deskCtx("all", 0.1)).text).toMatch(/Burt Reynolds/);
  const joke = davinSuggestion("NYJ", { ...deskCtx("all", 0.1), nickname: () => "Jets" });
  expect(["Thad Castle", "Burt Reynolds"]).toContain(joke.legend.name);
  expect(joke.text).not.toMatch(/[{}]/);
  applyDeskLegends([], []);
});

test("position value comes from real drafts: QBs and EDGEs jump in round 1, LBs slide, it washes out late", () => {
  expect(positionValue("QB", 10)).toBeLessThan(0.7);
  expect(positionValue("EDGE", 10)).toBeLessThan(0.9);
  expect(positionValue("LB", 10)).toBeGreaterThan(1.05);
  ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"].forEach((pos) => {
    expect(positionValue(pos, 200)).toBeGreaterThan(0.85);
    expect(positionValue(pos, 200)).toBeLessThan(1.15);
  });
  expect(positionValue("ZZ", 10)).toBe(1);
});

test("the early nudge is a factor, not a rule: tiny for a WR at No. 1, big for a kicker in round 1, never a bonus", () => {
  expect(earlyNudge("WR", 1)).toBeLessThan(1.5);
  expect(earlyNudge("K", 30)).toBeGreaterThan(earlyNudge("TE", 5));
  expect(earlyNudge("QB", 1)).toBe(0);
  for (let n = 1; n <= 257; n += 16) ["QB", "WR", "RB", "K", "P"].forEach((pos) => expect(earlyNudge(pos, n)).toBeGreaterThanOrEqual(0));
});

// Pick 1 carries the engine's usual noise, so it's a favorite, not a lock.
test("a WR at the top of the board is still the most likely first overall pick", () => {
  const b = buildBoard([
    { id: "wr", Position: "WR", cr: 1 }, { id: "ol", Position: "OL", cr: 2 }, { id: "qb", Position: "QB", cr: 3 },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, Position: POS[i % POS.length], cr: 4 + i })),
  ]);
  const firsts = {};
  for (let seed = 1; seed <= 600; seed++) {
    const id = stepCpu(initSim({ order: [{ Pick: 1, Round: 1, Team: "T1" }], board: b, rounds: 1, seed })).state.picks[0].selection;
    firsts[id] = (firsts[id] || 0) + 1;
  }
  expect(Object.entries(firsts).sort((x, y) => y[1] - x[1])[0][0]).toBe("wr");
});

test("over a full draft the CPU takes a kicker or punter late, never early, never two for one team", () => {
  const teams = Array.from({ length: 32 }, (_, i) => `T${String(i).padStart(2, "0")}`);
  const full = Array.from({ length: 7 * 32 }, (_, i) => ({ Pick: i + 1, Round: Math.floor(i / 32) + 1, Team: teams[i % 32] }));
  const b = buildBoard([
    ...Array.from({ length: 400 }, (_, i) => ({ id: `n${i}`, Position: POS[i % POS.length], cr: i + 1 })),
    ...["K", "K", "K", "K", "P", "P", "P"].map((Position, i) => ({ id: `s${i}`, Position })),
  ]);
  let s = initSim({ order: full, board: b, rounds: 7, seed: 9 });
  while (!s.done) s = stepCpu(s).state;
  const specials = s.picks.filter((p) => ["K", "P"].includes(s.byId[p.selection]?.Position));
  expect(specials.length).toBeGreaterThan(0);
  specials.forEach((p) => expect(p.overall).toBeGreaterThanOrEqual(59));
  const owners = specials.map((p) => `${p.owner}-${s.byId[p.selection].Position}`);
  expect(new Set(owners).size).toBe(owners.length);
});

// ── Team needs ──
// { QB: "Upgrade Needed" } → the stored shape, { QB: { labels: [...] } }.
const needsOf = (team, map) => ({ [team]: resolveNeeds(Object.fromEntries(Object.entries(map).map(([k, l]) => [k, { labels: [l] }]))) });

test("needs: the admin's labels and notes, known positions and labels only", () => {
  const r = resolveNeeds({
    QB: { labels: ["Aging Talent", "Expiring Contract"], note: "He turns 38" }, WR: { labels: [], note: "Only two under contract" },
    TE: { labels: ["Nope"] }, OL: { labels: ["Upgrade Needed"] }, RB: "Extreme Need",
  });
  expect(r.QB).toEqual({ labels: ["Aging Talent", "Expiring Contract"], note: "He turns 38" });
  expect(r.WR).toEqual({ labels: ["Set"], note: "Only two under contract" });
  expect(r.TE.labels).toEqual(["Set"]);
  expect(r.OL).toBeUndefined();
  expect(r.RB).toBeUndefined();
});

test("needs: OL and DB fill their sub-position, or an equal share of each without one", () => {
  expect(needKeysFor({ Position: "OL", subPosition: "OT" })).toEqual([{ key: "OT", share: 1 }]);
  expect(needKeysFor({ Position: "OL" }).map((k) => [k.key, k.share])).toEqual([["OT", 1 / 3], ["G", 1 / 3], ["C", 1 / 3]]);
  expect(needKeysFor({ Position: "DB" })).toEqual([{ key: "CB", share: 0.5 }, { key: "S", share: 0.5 }]);
  expect(needKeysFor({ Position: "DL" })).toEqual([{ key: "IDL", share: 1 }]);
  expect(needKeysFor({ Position: "K" })).toEqual([]);
});

test("needs: an OL or DB with several sub-positions shares them, but pulls in full toward any", () => {
  expect(needKeysFor({ Position: "OL", subPosition: ["C"] })).toEqual([{ key: "C", share: 1 }]);
  expect(needKeysFor({ Position: "OL", subPosition: ["OT", "G"] })).toEqual([{ key: "OT", share: 0.5, flex: true }, { key: "G", share: 0.5, flex: true }]);
  // An old IOL is a guard or a center.
  expect(needKeysFor({ Position: "OL", subPosition: "IOL" })).toEqual([{ key: "G", share: 0.5, flex: true }, { key: "C", share: 0.5, flex: true }]);
  const s = initSim({ order, board, needs: needsOf("AAA", { OT: "Upgrade Needed" }) });
  const swing = needPull(s, "AAA", { Position: "OL", subPosition: ["OT", "G"], rank: 10 }, 10);
  expect(swing).toBe(needPull(s, "AAA", { Position: "OL", subPosition: "OT", rank: 10 }, 10));
  expect(swing).toBeGreaterThan(needPull(s, "AAA", { Position: "OL", rank: 10 }, 10));
});

test("needs: Upgrade Needed pulls hardest, depth waits for later rounds, a crowded room pushes away", () => {
  const s = initSim({ order, board, needs: needsOf("AAA", { QB: "Upgrade Needed", WR: "Upgrade Wanted", RB: "Depth Needed", TE: "Crowded Room", LB: "Set" }) });
  const qb = { Position: "QB", rank: 5 };
  expect(needPull(s, "AAA", qb, 5)).toBe(needWeight("QB"));
  expect(needPull(s, "AAA", { Position: "WR", rank: 5 }, 5)).toBeLessThan(1);
  expect(needPull(s, "AAA", { Position: "RB", rank: 5 }, 1)).toBeLessThan(0.01);
  expect(needPull(s, "AAA", { Position: "RB", rank: 150 }, 150)).toBeGreaterThan(0.3);
  expect(needPull(s, "AAA", { Position: "TE", rank: 5 }, 5)).toBeLessThan(0);
  expect(needPull(s, "AAA", { Position: "LB", rank: 5 }, 5)).toBe(0);
  expect(needPull(s, "BBB", qb, 5)).toBe(0);
  // Once the team drafts for it, the need stops pulling.
  expect(needPull({ ...s, needFilled: { AAA: { QB: 1 } } }, "AAA", qb, 40)).toBe(0);
});

test("needs: a hole at tackle is a bigger deal than one at running back, and starter needs fade by round", () => {
  const s = initSim({ order, board, needs: needsOf("AAA", { QB: "Upgrade Needed", OT: "Upgrade Needed", WR: "Upgrade Needed", RB: "Upgrade Needed" }) });
  const at = (Position, n, extra = {}) => needPull(s, "AAA", { Position, rank: n, ...extra }, n);
  expect(at("QB", 5)).toBeGreaterThan(at("OL", 5, { subPosition: "OT" }));
  expect(at("OL", 5, { subPosition: "OT" })).toBeGreaterThan(at("WR", 5));
  expect(at("WR", 5)).toBeGreaterThan(at("RB", 5));
  // A fourth-rounder is no one's expected starter: the pull's half what it was in round 1.
  expect(at("WR", 110) / at("WR", 5)).toBeCloseTo(0.5);
});

test("needs: a team that badly needs a QB still won't reach for one it doesn't rate", () => {
  const s = initSim({ order, board, needs: needsOf("AAA", { QB: "Upgrade Needed" }) });
  const pull = (rank) => needPull(s, "AAA", { Position: "QB", rank }, 10);
  expect(pull(12)).toBe(needWeight("QB"));
  expect(pull(25)).toBeLessThan(needWeight("QB"));
  expect(pull(40)).toBe(0);
});

test("needs settle a close call at No. 1: the team that needs a QB takes him over the top WR", () => {
  const b = buildBoard([
    { id: "wr", Position: "WR", cr: 1 }, { id: "ol", Position: "OL", cr: 2 }, { id: "qb", Position: "QB", cr: 3 },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, Position: POS[i % POS.length], cr: 4 + i })),
  ]);
  const firsts = (needs) => {
    const out = {};
    for (let seed = 1; seed <= 100; seed++) {
      const id = stepCpu(initSim({ order: [{ Pick: 1, Round: 1, Team: "T1" }], board: b, needs, rounds: 1, seed })).state.picks[0].selection;
      out[id] = (out[id] || 0) + 1;
    }
    return out;
  };
  const needsQb = firsts(needsOf("T1", { QB: "Upgrade Needed", WR: "Set" }));
  const needsWr = firsts(needsOf("T1", { QB: "Set", WR: "Upgrade Needed" }));
  expect(needsQb.qb).toBeGreaterThan(50);
  expect(needsWr.wr).toBeGreaterThan(50);
});

test("needs: a team that needs a corner takes the corner, not the safety ahead of him", () => {
  const b = buildBoard([
    { id: "saf", Position: "DB", subPosition: "S", cr: 1 }, { id: "cb", Position: "DB", subPosition: "CB", cr: 2 },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, Position: POS[i % POS.length], cr: 3 + i })),
  ]);
  let cb = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const s = initSim({ order: [{ Pick: 1, Round: 1, Team: "T1" }], board: b, needs: needsOf("T1", { CB: "Upgrade Needed", S: "Crowded Room" }), rounds: 1, seed });
    if (stepCpu(s).state.picks[0].selection === "cb") cb++;
  }
  expect(cb).toBeGreaterThanOrEqual(35);
});

test("needs: no premium pick (rounds 1–2) on a depth-only position", () => {
  const NO_RB = POS.filter((p) => p !== "RB");
  const b = buildBoard([
    { id: "rb", Position: "RB", cr: 1 },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, Position: NO_RB[i % NO_RB.length], cr: 2 + i })),
  ]);
  const needs = needsOf("T1", { RB: "Depth Needed" });
  const at = (round) => {
    let rb = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const s = initSim({ order: [{ Pick: 1, Round: round, Team: "T1" }], board: b, needs, rounds: round, seed });
      if (stepCpu(s).state.picks[0].selection === "rb") rb++;
    }
    return rb;
  };
  expect(at(1)).toBe(0);
  expect(at(2)).toBe(0);
  expect(at(3)).toBeGreaterThan(0);
  // A more urgent label alongside it, or no label at all, lifts the rule.
  const s = initSim({ order, board, needs: needsOf("AAA", { RB: "Depth Needed", CB: "Depth Needed" }) });
  expect(depthOnly(s, "AAA", { Position: "RB" })).toBe(true);
  expect(depthOnly(s, "AAA", { Position: "DB" })).toBe(false);
  expect(depthOnly(s, "AAA", { Position: "DB", subPosition: "CB" })).toBe(true);
  const both = initSim({ order, board, needs: { AAA: resolveNeeds({ RB: { labels: ["Depth Needed", "Expiring Contract"] } }) } });
  expect(depthOnly(both, "AAA", { Position: "RB" })).toBe(false);
});

test("needs: a depth-only QB waits for Day 2's third round, like any backup", () => {
  const NO_QB = POS.filter((p) => p !== "QB");
  const b = buildBoard([
    { id: "qb", Position: "QB", cr: 1 },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, Position: NO_QB[i % NO_QB.length], cr: 2 + i })),
  ]);
  const qbs = (round) => {
    let n = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const s = initSim({ order: [{ Pick: 1, Round: round, Team: "T1" }], board: b, needs: needsOf("T1", { QB: "Depth Needed" }), rounds: round, seed });
      if (stepCpu(s).state.picks[0].selection === "qb") n++;
    }
    return n;
  };
  [1, 2].forEach((round) => expect(qbs(round)).toBe(0));
  expect(qbs(3)).toBeGreaterThan(0);
});

test("needs: a team with a full QB room passes on a first-round QB unless he's too good", () => {
  const NO_QB = POS.filter((p) => p !== "QB");
  // A QB the board has at `qbRank`, on the clock at `overall`.
  const qbs = (label, qbRank, overall, fit = null) => {
    const b = buildBoard([
      ...Array.from({ length: 60 }, (_, i) => ({ id: `x${i}`, Position: NO_QB[i % NO_QB.length], cr: i + 1 + (i + 1 >= qbRank ? 1 : 0) })),
      { id: "qb", Position: "QB", cr: qbRank },
    ], {}, fit ? { qb: [{ a: "T1", s: fit, GM: fit }] } : {});
    const order = Array.from({ length: overall }, (_, i) => ({ Pick: i + 1, Round: 1, Team: i + 1 === overall ? "T1" : `O${i}` }));
    let n = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let s = initSim({ order, board: b, needs: needsOf("T1", { QB: label, WR: "Upgrade Wanted" }), rounds: 1, seed });
      // Everyone ahead takes the next non-QB off the board.
      for (let i = 0; i < overall - 1; i++) { const { taken } = s; s = makePick(s, b.find((p) => p.Position !== "QB" && !taken[p.id]).id).state; }
      if (stepCpu(s).state.picks[overall - 1].selection === "qb") n++;
    }
    return n;
  };
  // The No. 5 QB at No. 10: a team that needs one takes him; a set room doesn't.
  expect(qbs("Upgrade Needed", 5, 10)).toBeGreaterThan(45);
  expect(qbs("Set", 5, 10)).toBeLessThanOrEqual(2);
  expect(qbs("Crowded Room", 5, 10)).toBe(0);
  // The board's No. 1 player still there at No. 20, a strong fit for the
  // staff, can be too good to pass up — sometimes.
  expect(qbs("Set", 1, 20)).toBe(0);
  const tooGood = qbs("Set", 1, 20, 95);
  expect(tooGood).toBeGreaterThan(0);
  expect(tooGood).toBeLessThan(30);
});

test("random order: each team takes over another's picks, trades and all, and the seed replays it", () => {
  const real = [...order.slice(0, 5), { ...order[5], Traded: "AAA" }, ...order.slice(6)];
  const a = shuffleOrder(real, 7);
  expect(shuffleOrder(real, 7)).toEqual(a);
  expect(a.map((p) => p.Pick)).toEqual(real.map((p) => p.Pick));
  // One team for one team: AAA's two-pick haul (its own + the one traded in) lands with a single team.
  const to = Object.fromEntries(real.map((p, i) => [p.Team, a[i].Team]));
  expect(new Set(Object.values(to)).size).toBe(TEAMS.length);
  expect(a[5].Traded).toBe(to.AAA);
  expect([1, 2, 3, 4, 5, 6, 8].some((seed) => shuffleOrder(real, seed)[0].Team !== "AAA")).toBe(true);
});

test("custom order: swapping two teams trades their whole sets of picks", () => {
  const real = [...order.slice(0, 5), { ...order[5], Traded: "AAA" }, ...order.slice(6)];
  const identity = Object.fromEntries(orderTeams(real).map((t) => [t, t]));
  const once = swapTeams(identity, "AAA", "CCC");
  const a = relabelOrder(real, once);
  expect(a[0].Team).toBe("CCC");
  expect(a[2].Team).toBe("AAA");
  expect(a[5].Traded).toBe("CCC");
  // Swapping by who holds the slot now, not who started there.
  const twice = relabelOrder(real, swapTeams(once, "CCC", "BBB"));
  expect(twice[0].Team).toBe("BBB");
  expect(twice[1].Team).toBe("CCC");
  expect(twice[2].Team).toBe("AAA");
});

test("CPU trades: Off means none between CPU teams, Less fewer and Frequent more than Normal, and by round", () => {
  const big = buildBoard(Array.from({ length: 120 }, (_, i) => ({ id: `b${i}`, Position: POS[i % POS.length], cr: i + 1 })));
  const teams = Array.from({ length: 16 }, (_, i) => `T${i}`);
  const ord = [1, 2].flatMap((round) => teams.map((t, i) => ({ Pick: (round - 1) * 16 + i + 1, Round: round, Team: t })));
  // Every team needs something badly, so someone always wants to move up.
  const keys = ["QB", "WR", "EDGE", "OT", "CB", "RB", "LB", "IDL", "TE"];
  const tradeNeeds = Object.fromEntries(teams.map((t, i) => [t, resolveNeeds({ [keys[i % keys.length]]: { labels: ["Upgrade Needed"] } })]));
  const count = (cpuTrades, round = null) => {
    let n = 0;
    for (let seed = 1; seed <= 25; seed++) {
      let s = initSim({ order: ord, board: big, rounds: 2, seed, cpuTrades, needs: tradeNeeds });
      while (!s.done) {
        const r = stepCpu(s);
        n += r.events.filter((e) => e.type === "trade" && (round == null || e.pick.round === round)).length;
        s = r.state;
      }
    }
    return n;
  };
  const off = count("off");
  const less = count("less");
  const normal = count("normal");
  const frequent = count("frequent");
  expect(off).toBe(0);
  expect(less).toBeLessThan(normal);
  expect(normal).toBeGreaterThan(0);
  expect(frequent).toBeGreaterThan(normal);
  // By round: off after round 1 means no round-2 deals, round 1 as usual.
  expect(count({ 1: "normal", late: "off" }, 2)).toBe(0);
  expect(count({ 1: "normal", late: "off" }, 1)).toBe(count("normal", 1));
});

test("needs reach the desk: the pick event carries the need, and the lines fill in", () => {
  const s = initSim({ order, board, needs: { AAA: resolveNeeds({ QB: { labels: ["Aging Talent"], note: "Their starter turns 38" } }) } });
  const qb = board.find((p) => p.Position === "QB");
  const { event } = makePick(s, qb.id);
  expect(event.need).toEqual({ key: "QB", label: "Aging Talent", note: "Their starter turns 38" });
  const ev = { ...event, pick: { ...event.pick, overall: 9, round: 1 } };
  const isaac = ANALYSTS.find((a) => a.id === "isaac");
  for (let r = 0; r < 0.7; r += 0.1) {
    const text = isaac.react(ev, deskCtx("all", r)).text;
    expect(text).not.toMatch(/[{}]/);
  }
  // Needs are the analysts' — We-Draft.com sticks to the board.
  expect(weDraftFacts(ev, deskCtx("all")).map((f) => f.cat).filter((c) => /^need/.test(c))).toEqual([]);
  // A need the team already drafted for isn't a need any more.
  const after = makePick({ ...s, needFilled: { AAA: { QB: 1 } } }, qb.id).event;
  expect(after.need).toBeNull();
});

// ── Roles ──
const role = (key) => ROLES.find((r) => r.key === key);

test("role fit: only the roles the admin's given him, at the role's position", () => {
  const back = { Position: "RB", roles: ["RB3"], strengths: [] };
  expect(roleFit(role("RB3"), back)).toBe(1);
  // Strengths alone no longer make a role.
  expect(roleFit(role("RB3"), { Position: "RB", strengths: ["Receiving Ability", "Pass Protection"] })).toBe(0);
  expect(roleFit(role("RB3"), { ...back, Position: "WR" })).toBe(0);
  expect(roleFit(role("SLOTCB"), { Position: "DB", subPosition: "S", roles: ["SLOTCB"] })).toBe(1);
  expect(roleFit(role("NOSE"), { Position: "DL" })).toBe(0);
});

test("old IOL needs count for guards and centers", () => {
  expect(resolveNeeds({ IOL: { labels: ["Upgrade Needed"], note: "x" } })).toEqual({
    G: { labels: ["Upgrade Needed"], note: "x" }, C: { labels: ["Upgrade Needed"], note: "x" },
  });
  // Once G or C is saved on its own, that one wins.
  expect(resolveNeeds({ IOL: { labels: ["Upgrade Needed"] }, C: { labels: ["Set"] } }).C.labels).toEqual(["Set"]);
});

test("a role pulls the same share of its position's pull for every role", () => {
  const pull = (key, p) => needPull(initSim({ order, board, needs: { AAA: resolveNeeds({ [key]: { labels: ["Upgrade Needed"] } }) } }), "AAA", p, 10);
  const nose = { Position: "DL", rank: 10, roles: ["NOSE"] };
  const nickel = { Position: "DB", subPosition: "CB", rank: 10, roles: ["SLOTCB"] };
  expect(pull("NOSE", nose) / pull("IDL", nose)).toBeCloseTo(ROLE_WEIGHT);
  expect(pull("SLOTCB", nickel) / pull("CB", nickel)).toBeCloseTo(ROLE_WEIGHT);
  expect(ROLE_WEIGHT).toBeLessThan(1);
});

test("a role pulls only the prospects who have it, and fills once one is drafted", () => {
  const needs = { AAA: resolveNeeds({ RB: { labels: ["Set"] }, RB3: { labels: ["Upgrade Needed"] } }) };
  const s = initSim({ order, board, needs });
  const receiver = { Position: "RB", rank: 10, roles: ["RB3"] };
  const plodder = { Position: "RB", rank: 10, roles: [] };
  expect(needPull(s, "AAA", receiver, 10)).toBeCloseTo(ROLE_WEIGHT * needWeight("RB"));
  expect(needPull(s, "AAA", plodder, 10)).toBe(0);
  expect(needFor(s, "AAA", receiver)).toEqual({ key: "RB3", label: "Upgrade Needed", note: "" });
  expect(needFor(s, "AAA", plodder)).toBeNull();
  // Draft him → filled.
  const rb = board.find((p) => p.Position === "RB");
  const withHim = { ...s, byId: { ...s.byId, [rb.id]: { ...rb, roles: ["RB3"] } } };
  const { state } = makePick(withHim, rb.id);
  expect(state.needFilled.AAA.RB3).toBe(1);
  expect(needPull(state, "AAA", receiver, 40)).toBe(0);
});

test("the desk says the role in words", () => {
  const s = initSim({ order, board, needs: { AAA: resolveNeeds({ SLOTCB: { labels: ["Upgrade Needed"], note: "" } }) } });
  const db = board.find((p) => p.Position === "DB");
  const withHim = { ...s, byId: { ...s.byId, [db.id]: { ...db, subPosition: "CB", roles: ["SLOTCB"] } } };
  const { event } = makePick(withHim, db.id);
  expect(event.need.key).toBe("SLOTCB");
  expect(pickVars({ ...event, pick: { ...event.pick, overall: 9 } }, deskCtx("all")).needPos).toBe("slot corner");
});

test("trades and doubling up go by need: a corner then a safety isn't doubling up", () => {
  const s0 = initSim({ order, board, needs: {} });
  const cb = board.find((p) => p.Position === "DB");
  const after = makePick({ ...s0, byId: { ...s0.byId, [cb.id]: { ...cb, subPosition: "CB" } } }, cb.id).state;
  const scoreOf = (p) => needPull(after, "AAA", p, 10);
  expect(after.needFilled.AAA.CB).toBe(1);
  expect(after.needFilled.AAA.S || 0).toBe(0);
  expect(scoreOf({ Position: "DB", subPosition: "S", rank: 5 })).toBe(0);
});

test("grades weigh needs: a pick that fills an Upgrade Needed grades better, and needs met count", () => {
  const needs = { AAA: resolveNeeds({ QB: { labels: ["Upgrade Needed"] }, WR: { labels: ["Upgrade Needed"] } }) };
  const s = initSim({ order, board, needs, rounds: 3 });
  const qb = board.find((p) => p.Position === "QB");
  const filled = makePick(s, qb.id).state;
  const h = teamHaul(filled, "AAA");
  expect(h.rows[0].need).toEqual({ key: "QB", label: "Upgrade Needed", note: "" });
  // One pick: judged on its one most pressing need (QB), not faulted for the WR hole.
  expect(h.needs.met.map((n) => n.key)).toEqual(["QB"]);
  expect(h.needs.items.map((n) => n.key)).toEqual(["QB"]);
  expect(h.needs.open).toEqual([]);
  const plain = teamHaul(makePick(initSim({ order, board, rounds: 3 }), qb.id).state, "AAA");
  expect(h.rows[0].score).toBeGreaterThan(plain.rows[0].score);
});

// One team's draft on a deep board (700 prospects, positions in POS order):
// its picks (order rows) made with these players, in turn.
const deepBoard = buildBoard(Array.from({ length: 700 }, (_, i) => ({ id: `b${i}`, First: "F", Last: `B${i}`, Position: POS[i % POS.length], School: "S", Slug: `b${i}`, cr: i + 1 })));
const draftAs = (picks, ids, needs = {}) => {
  let st = initSim({ order: picks.map(([Pick, Round]) => ({ Pick, Round, Team: "AAA" })), board: deepBoard, needs: { AAA: resolveNeeds(needs) }, rounds: 7 });
  ids.forEach((id) => { st = makePick(st, id).state; });
  return teamHaul(st, "AAA");
};
const SEVEN = [[5, 1], [37, 2], [69, 3], [101, 4], [133, 5], [165, 6], [197, 7]];
const take = (h) => gradeTake(h, { teamName: (t) => t, nickname: (t) => t, rand: () => 0.1 }).text;

test("grades: an off-the-board pick is an F-, need or not — a draft of them is an F-", () => {
  const jokes = draftAs(SEVEN, ["b600", "b601", "b602", "b603", "b604", "b605", "b606"], { QB: { labels: ["Upgrade Needed"] } });
  expect(jokes.rows.every((r) => r.offBoard && r.letter === "F-")).toBe(true);
  expect(jokes.letter).toBe("F-");
  expect(take(jokes)).toMatch(/B600/);
  // The same slots with sensible picks.
  const fair = draftAs(SEVEN, ["b4", "b36", "b68", "b100", "b132", "b164", "b196"]);
  expect(fair.rows.some((r) => r.offBoard)).toBe(false);
  expect(fair.score).toBeGreaterThan(jokes.score + 3);
});

test("grades: a second quarterback costs — a lot early, a little late", () => {
  const two = draftAs([[1, 1], [2, 1]], ["b0", "b9"]);
  const one = draftAs([[1, 1], [2, 1]], ["b1", "b9"]);
  expect(two.rows[1].secondQb).toBe(true);
  expect(one.rows[1].secondQb).toBe(false);
  expect(one.rows[1].score - two.rows[1].score).toBeCloseTo(1.2, 5);
  expect(take(two)).toMatch(/B9/);
  const late = draftAs([[1, 1], [197, 7]], ["b0", "b189"]);
  expect(late.rows[1].secondQb).toBe(true);
  expect(late.rows[1].score).toBeGreaterThan(two.rows[1].score);
});

test("grades: value with the major needs left open is alright, not great — and the take says why", () => {
  const needs = { QB: { labels: ["Upgrade Needed"] }, CB: { labels: ["Upgrade Needed"] } };
  const steals = draftAs([[20, 1], [52, 2], [84, 3]], ["b1", "b10", "b19"], needs);
  expect(steals.needs.open.map((n) => n.key).sort()).toEqual(["CB", "QB"]);
  expect(steals.letter).toMatch(/^[BC]/);
  expect(take(steals)).toMatch(/quarterback/);
  // Needs answered early with fair value grades higher.
  const met = draftAs([[20, 1], [52, 2], [84, 3]], ["b18", "b49", "b82"], needs);
  expect(met.score).toBeGreaterThan(steals.score);
});

test("grades: a pressing need answered only late is called out", () => {
  const h = draftAs([[5, 1], [37, 2], [69, 3], [101, 4]], ["b1", "b37", "b70", "b99"], { QB: { labels: ["Upgrade Needed"] } });
  expect(h.needs.late).toMatchObject([{ key: "QB", round: 4 }]);
  expect(take(h)).toMatch(/fourth/);
});

test("trades: a team that loves who's there is hard to move; one that doesn't gets called", () => {
  const b = buildBoard([
    { id: "qb", Position: "QB", cr: 1 }, { id: "wr", Position: "WR", cr: 2 },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, Position: ["RB", "LB", "TE", "OL"][i % 4], cr: 3 + i })),
  ], {}, { qb: [{ a: "T5", s: 95, HC: 95 }] });
  // T5 at No. 6 loves the QB (fit + need); T1 is on the clock at No. 1.
  const order = [1, 2, 3, 4, 5, 6].map((n) => ({ Pick: n, Round: 1, Team: n === 6 ? "T5" : `T${n === 1 ? 1 : n + 10}` }))
    .concat([{ Pick: 40, Round: 2, Team: "T5" }, { Pick: 70, Round: 3, Team: "T5" }]);
  const callerNeeds = { T5: resolveNeeds({ QB: { labels: ["Upgrade Needed"] } }) };
  const offersWhen = (ownerNeeds) => findTradeUpOffers(initSim({ order, board: b, rounds: 3, seed: 1, needs: { ...callerNeeds, ...ownerNeeds } }), { threshold: 0.9 });
  // T1 doesn't love anyone there → T5 calls.
  expect(offersWhen({}).map((o) => o.team)).toContain("T5");
  // T1 needs a QB too → it asks more than the chart allows; no deal.
  expect(offersWhen({ T1: resolveNeeds({ QB: { labels: ["Upgrade Needed"] } }) }).map((o) => o.team)).not.toContain("T5");
});

test("the recap knows every trade: what each side got and gave, next year's picks too", () => {
  const order = [1, 2, 3, 4].map((n) => ({ Pick: n, Round: 1, Team: `T${n}` }));
  const s = initSim({ order, futureOrder: order, futureYear: 2028, board, chart: { 1: 3000, 2: 2600, 3: 2200, 4: 1800 }, userTeams: ["T1"], rounds: 1, seed: 3 });
  const { state } = applyProposal(s, { team: "T1", partner: "T4", give: [1001], get: [4] });
  const mine = teamHaul(state, "T1").trades;
  expect(mine).toHaveLength(1);
  expect(mine[0].partner).toBe("T4");
  expect(mine[0].got.map(pickName)).toEqual([pickName(pickByKey(s, 4))]);
  expect(mine[0].gave.map(pickName)).toEqual(["2028 R1"]);
  expect(teamHaul(state, "T4").trades[0]).toMatchObject({ partner: "T1" });
  expect(teamHaul(state, "T2").trades).toEqual([]);
});

test("Kenneth: his written take on the player — any pick, old situations' lines too, never one kept off the sim; quiet without one", () => {
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  const base = { ...first, pick: { ...first.pick, overall: 20 }, value: 0, need: null };
  const kenneth = ANALYSTS.find((a) => a.id === "kenneth");
  applyPlayerTakes({});
  expect(kenneth.weight(base, deskCtx("all"))).toBe(0);
  expect(kenneth.react(base, deskCtx("all"))).toBeNull();
  applyPlayerTakes({ [base.prospect.id]: { normal: ["Take on {last} for the {nick}.", { text: "Off the sim.", noSim: true, mock: true }], steal: ["Old steal take."], depth: ["  "] } });
  const ctx = deskCtx("all");
  const said = new Set([8, -8, 0, 8, -8, 0].map((value) => kenneth.react({ ...base, value }, ctx).text));
  expect([...said].sort()).toEqual(["Old steal take.", `Take on ${base.prospect.Last} for the ${base.team}.`].sort());
  expect(kenneth.weight(base, deskCtx("all"))).toBeGreaterThan(0);
  expect(kenneth.weight({ ...base, pick: { ...base.pick, overall: 1 } }, deskCtx("all"))).toBe(0);
  expect(kenneth.react({ type: "trade" }, deskCtx("all"))).toBeNull();
  // Only lines kept off the sim: no Kenneth.
  applyPlayerTakes({ [base.prospect.id]: { normal: [{ text: "Off the sim.", noSim: true }] } });
  expect(kenneth.weight(base, deskCtx("all"))).toBe(0);
  expect(kenneth.react(base, deskCtx("all"))).toBeNull();
  applyPlayerTakes({});
});

test("team boards: each team's own read of the community board, wider down the board", () => {
  const big = buildBoard(Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, Position: POS[i % POS.length], cr: i + 1 })));
  const boards = buildTeamBoards(big, ["AAA", "BBB"], 7);
  const drift = (lo, hi) => {
    const ids = big.filter((p) => p.rank >= lo && p.rank <= hi);
    return ids.reduce((t, p) => t + Math.abs(boards.AAA[p.id] - p.rank), 0) / ids.length;
  };
  expect(drift(1, 15)).toBeLessThan(1.5);
  expect(drift(1, 15)).toBeLessThan(drift(16, 50));
  expect(drift(16, 50)).toBeLessThan(drift(51, 100));
  expect(drift(51, 100)).toBeLessThan(drift(151, 300));
  // A real board: 1…N, every player once; teams differ; same seed → same boards.
  expect(Object.values(boards.AAA).sort((a, b) => a - b)).toEqual(big.map((_, i) => i + 1));
  expect(boards.AAA).not.toEqual(boards.BBB);
  expect(buildTeamBoards(big, ["AAA"], 7).AAA).toEqual(boards.AAA);
  // No chaos, no spread — and grading stays on the community rank.
  expect(buildTeamBoards(big, ["AAA"], 7, 0)).toEqual({});
  const s = initSim({ order: [{ Pick: 1, Round: 1, Team: "AAA" }], board: big, rounds: 1, seed: 7 });
  const { event } = makePick(s, "n40");
  expect(event.value).toBe(1 - 41);
  expect(teamRank(s, "AAA", big[40])).toBe(s.teamBoards.AAA.n40);
});

test("user teams draft off the community board — only CPU teams get boards of their own", () => {
  const big = buildBoard(Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, Position: POS[i % POS.length], cr: i + 1 })));
  const ord = [{ Pick: 1, Round: 1, Team: "AAA" }, { Pick: 2, Round: 1, Team: "BBB" }];
  const s = initSim({ order: ord, board: big, rounds: 1, seed: 7, userTeams: ["AAA"] });
  expect(s.teamBoards.AAA).toBeUndefined();
  expect(s.teamBoards.BBB).toBeDefined();
  expect(teamRank(s, "AAA", big[40])).toBe(big[40].rank);
  // The same pick whatever the seed: no noise for a user team.
  const picks = [1, 2, 3, 4, 5].map((seed) => chooseCpuPick(initSim({ order: ord, board: big, rounds: 1, seed, userTeams: ["AAA"] })).prospect.id);
  expect(new Set(picks).size).toBe(1);
});

test("board variance: None, Less, Normal, More — in that order; None drafts straight off the board, More strays furthest", () => {
  expect(Object.keys(VARIANCE)).toEqual(["none", "less", "normal", "more"]);
  expect(DEFAULT_VARIANCE).toBe("normal");
  const big = buildBoard(Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, Position: POS[i % POS.length], cr: i + 1 })));
  const ord = Array.from({ length: 32 }, (_, i) => ({ Pick: i + 1, Round: 1, Team: `T${i}` }));
  const drift = (variance) => {
    const s = initSim({ order: ord, board: big, rounds: 1, seed: 5, variance });
    return Object.values(s.teamBoards).reduce((t, b) => t + big.reduce((u, p) => u + Math.abs((b[p.id] ?? p.rank) - p.rank), 0), 0);
  };
  expect(initSim({ order: ord, board: big, rounds: 1, seed: 5, variance: "none" }).teamBoards).toEqual({});
  expect(drift("less")).toBeLessThan(drift("normal"));
  expect(drift("normal")).toBeLessThan(drift("more"));
  // No setting (an old saved run) is Normal.
  expect(drift(undefined)).toBe(drift("normal"));
});

test("team boards: grade spread scales a prospect's spread — only with 5+ counted grades, and only when the board carries it", () => {
  expect(gradeSpreadFactor({ gradeSd: 0, count: 6 })).toBe(0.5);
  expect(gradeSpreadFactor({ gradeSd: 0.8, count: 5 })).toBe(1);
  expect(gradeSpreadFactor({ gradeSd: 1.2, count: 9 })).toBeCloseTo(1.5);
  expect(gradeSpreadFactor({ gradeSd: 3, count: 9 })).toBe(2);
  expect(gradeSpreadFactor({ gradeSd: 2, count: 4 })).toBe(1);
  expect(gradeSpreadFactor({ count: 12 })).toBe(1);
  // buildBoard carries the _grades spread (row [4]) only when asked (a GRADE_SPREAD_CLASSES class).
  const rows = { a: [3, 6, "", "", 1.6] };
  expect(buildBoard([{ id: "a", Position: "QB", cr: 1 }], rows)[0].gradeSd).toBeUndefined();
  expect(buildBoard([{ id: "a", Position: "QB", cr: 1 }], rows, {}, {}, { gradeSpread: true })[0].gradeSd).toBe(1.6);
  // My Board swaps in the user's grade but keeps the community's spread and count.
  const mine = applyMyGrades(buildBoard([{ id: "a", Position: "QB", cr: 1 }], rows, {}, {}, { gradeSpread: true }), { a: 7 })[0];
  expect(mine).toMatchObject({ avg: 7, mine: true, gradeSd: 1.6, count: 6 });
  expect(gradeSpreadFactor(mine)).toBe(2);
  // A polarizing prospect drifts further across teams than a consensus one at the same spot.
  const big = buildBoard(Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, Position: POS[i % POS.length], cr: i + 1 })),
    Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`n${i}`, [5, 8, "", "", i % 2 ? 1.6 : 0]])), {}, {}, { gradeSpread: true });
  const teams = Array.from({ length: 32 }, (_, i) => `T${i}`);
  const boards = buildTeamBoards(big, teams, 3);
  const drift = (odd) => big.filter((p, i) => p.rank > 100 && i % 2 === odd)
    .reduce((t, p) => t + teams.reduce((u, tm) => u + Math.abs(boards[tm][p.id] - p.rank), 0), 0);
  expect(drift(1)).toBeGreaterThan(drift(0) * 2);
});

test("Isaac: a trade up and the pick it bought are one take, at the pick", () => {
  const s = sim();
  const offer = { team: "CCC", give: [3, 7], ratio: 1.1, value: 0, target: board[0] };
  const { state, event: trade } = acceptOffer(s, offer);
  expect(currentPick(state).tradeUp).toMatchObject({ from: "AAA" });
  expect(currentPick(state).tradeUp.give.map((p) => p.overall)).toEqual([3, 7]);
  const isaac = ANALYSTS.find((a) => a.id === "isaac");
  // Not on the trade itself…
  expect(isaac.weight(trade, deskCtx("all"))).toBe(0);
  // …but on the pick, with the trade folded in.
  const { event } = makePick(state, board[0].id);
  const later = { ...event, pick: { ...event.pick, overall: 9 }, value: 0 };
  expect(isaac.weight(later, deskCtx("all"))).toBeGreaterThan(3);
  const lines = ISAAC_LINES.tradeUp.lines.map(lineText);
  for (let r = 0; r < 1; r += 0.2) {
    const text = isaac.react(later, { ...deskCtx("all"), rand: () => r }).text;
    expect(lines.some((l) => text.startsWith(fill0(l)))).toBe(true);
    expect(text).not.toMatch(/[{}]/);
  }
  expect(isaac.react({ ...later, value: -20 }, deskCtx("all", 0.1)).text).toMatch(/board/);
  // A pick nobody traded for gets no trade-up take.
  const plain = makePick(s, board[0].id).event;
  expect(plain.pick.tradeUp).toBeUndefined();
});

test("passed need: a pick that skips an open Upgrade Needed position for a lesser one — not one big need over another", () => {
  const s = sim({ needs: needsOf("AAA", { QB: "Upgrade Needed", WR: "Upgrade Needed", CB: "Upgrade Wanted" }) });
  // Taking the other big need isn't passing.
  expect(makePick(s, "p01").event.passedNeed).toBeNull();
  expect(makePick(s, "p00").event.passedNeed).toBeNull();
  // A corner (a lesser need) passes on the quarterback — QB first in need order.
  const first = makePick(s, "p04");
  expect(first.event.passedNeed).toEqual({ key: "QB", times: 0 });
  // Again at AAA's next pick: "still no quarterback".
  let t = first.state;
  ["p02", "p03", "p05"].forEach((id) => { t = makePick(t, id).state; });
  const again = makePick(t, "p13").event;
  expect(again.passedNeed).toEqual({ key: "QB", times: 1 });
  const isaac = ANALYSTS.find((a) => a.id === "isaac");
  expect(isaac.weight(again, deskCtx("all"))).toBe(6);
  const text = isaac.react(again, deskCtx("all", 0.1)).text;
  expect(ISAAC_LINES.stillNoNeed.lines.map(lineText).some((l) => text.startsWith(fill0(l)))).toBe(true);
  expect(text).toMatch(/quarterback/);
  expect(text).not.toMatch(/[{}]/);
  ["makali", "davin"].forEach((id) => {
    const out = ANALYSTS.find((a) => a.id === id).react(again, deskCtx("all", 0.1)).text;
    expect(out).toMatch(/quarterback/);
    expect(out).not.toMatch(/[{}]/);
  });
  // No big need, nothing passed.
  expect(makePick(sim({ needs: needsOf("AAA", { QB: "Upgrade Wanted" }) }), "p04").event.passedNeed).toBeNull();
});

test("desk: a pick 10+ spots off the board in round 1 (25+ on Day 2) is a shock — the desk always reacts, Thad and PP sit it out", () => {
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  const at = (n, value, round = 1) => ({ ...first, isUser: false, pick: { ...first.pick, overall: n, round }, value });
  expect(shockOf(at(20, 10))).toBe("shockSteal");
  expect(shockOf(at(20, -12))).toBe("shockReach");
  expect(shockOf(at(20, 9))).toBeNull();
  // Day 2 (rounds 2–3) takes 25; nothing after.
  expect(shockOf(at(40, -15, 2))).toBeNull();
  expect(shockOf(at(40, -25, 2))).toBe("shockReach");
  expect(shockOf(at(80, 30, 3))).toBe("shockSteal");
  expect(shockOf(at(110, 40, 4))).toBeNull();
  const quiet = { ...deskCtx("some"), rand: () => 0.99 };
  // Even with chatter at "now and then" and a roll that would stay quiet.
  expect(reactTo(at(20, -12), quiet)[1]).toBeTruthy();
  expect(reactTo(at(20, -2), quiet)[1]).toBeUndefined();
  const byId = (id) => ANALYSTS.find((a) => a.id === id);
  expect(byId("thad").weight(at(20, -12), deskCtx("all"))).toBe(0);
  expect(byId("pp").weight(at(20, -12), deskCtx("all"))).toBe(0);
  expect(byId("isaac").weight(at(20, -12), deskCtx("all"))).toBe(10);
  [["isaac", ISAAC_LINES], ["makali", MAKALI_LINES], ["davin", DAVIN_LINES]].forEach(([id, table]) => {
    ["shockReach", "shockSteal"].forEach((cat) => {
      const text = byId(id).react(at(20, cat === "shockReach" ? -12 : 12), deskCtx("all", 0.1)).text;
      expect(table[cat].lines.map(lineText).some((l) => text.startsWith(fill0(l)))).toBe(true);
      expect(text).not.toMatch(/[{}]/);
    });
  });
});

test("desk: a personality never posts the same line twice in a round; a new round starts fresh", () => {
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  const e = { ...first, isUser: false, pick: { ...first.pick, overall: 20, round: 1 }, value: 0 };
  let seed = 7;
  const ctx = { ...deskCtx("all"), memory: {}, rand: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } };
  // The same pick over and over: identical variables, so a repeated line is a repeated text.
  const posted = () => reactTo(e, ctx).slice(1).map((p) => `${p.analyst.id}|${p.text}`);
  const round1 = Array.from({ length: 40 }, posted).flat();
  expect(round1.length).toBeGreaterThanOrEqual(10);
  expect(new Set(round1).size).toBe(round1.length);
  // Round 2: lines from round 1 are allowed again.
  const e2 = { ...e, pick: { ...e.pick, overall: 40, round: 2 } };
  const again = Array.from({ length: 40 }, () => reactTo({ ...e2, pick: { ...e2.pick, overall: 20 }, value: 0 }, ctx).slice(1)).flat();
  expect(again.length).toBeGreaterThan(0);
});

test("desk: Makali, Davin and Thad never post twice in a row; Isaac can", () => {
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  const fsu = { ...first, pick: { ...first.pick, overall: 20, round: 2 }, prospect: { ...first.prospect, School: "Florida State" } };
  const voices = (last) => {
    const seen = new Set();
    for (let r = 0.01; r < 1; r += 0.02) {
      const posts = reactTo(fsu, { ...deskCtx("all"), memory: { lastVoice: last }, rand: () => r });
      if (posts[1]) seen.add(posts[1].analyst.id);
    }
    return seen;
  };
  expect(voices("isaac").has("davin")).toBe(true);
  ["davin", "makali", "thad"].forEach((id) => expect(voices(id).has(id)).toBe(false));
  expect(ANALYSTS.filter((a) => a.noRepeat).map((a) => a.id).sort()).toEqual(["davin", "makali", "thad"]);
});

test("desk: no personality posts on a trade by itself; Makali and Davin tell it with the pick, Kenneth and PP sit it out", () => {
  const s = sim();
  const offer = { team: "CCC", give: [3, 7], ratio: 1.1, value: 0, target: board[0] };
  const { state, event: trade } = acceptOffer(s, offer);
  // Only We-Draft.com's trade announcement, even with every post on.
  expect(reactTo(trade, deskCtx("all")).map((p) => p.analyst.id)).toEqual(["wedraft"]);
  ANALYSTS.filter((a) => a.weight).forEach((a) => expect(a.weight(trade, deskCtx("all")) || 0).toBe(0));
  const { event } = makePick(state, board[0].id);
  const later = { ...event, pick: { ...event.pick, overall: 9 }, value: 0 };
  [["makali", MAKALI_LINES], ["davin", DAVIN_LINES]].forEach(([id, table]) => {
    const text = ANALYSTS.find((a) => a.id === id).react(later, deskCtx("all")).text;
    expect(table.tradeUp.lines.map(lineText).some((l) => text.startsWith(fill0(l)))).toBe(true);
    expect(text).not.toMatch(/[{}]/);
  });
  expect(ANALYSTS.find((a) => a.id === "pp").weight(later, deskCtx("all"))).toBe(0);
  expect(ANALYSTS.find((a) => a.id === "kenneth").weight(later, deskCtx("all"))).toBe(0);
});
// A line's opening words, before its first {variable}.
const fill0 = (l) => l.split("{")[0];

test("Jeremiah Smith goes first unless that team has a big QB need", () => {
  const b = buildBoard([
    { id: "qb1", Position: "QB", cr: 1 }, { id: "row_183", First: "Jeremiah", Last: "Smith", Position: "WR", cr: 2 },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, Position: POS[i % POS.length], cr: 3 + i })),
  ]);
  const two = [{ Pick: 1, Round: 1, Team: "T1" }, { Pick: 2, Round: 1, Team: "T2" }];
  for (let seed = 1; seed <= 50; seed++) {
    expect(stepCpu(initSim({ order: two, board: b, rounds: 1, seed })).state.picks[0].selection).toBe("row_183");
  }
  // A team that needs a QB drafts its own way; he goes next.
  const needs = { T1: resolveNeeds({ QB: { labels: ["Upgrade Needed"] } }) };
  let s = initSim({ order: two, board: b, rounds: 1, seed: 3, needs });
  s = stepCpu(s).state;
  expect(s.picks[0].selection).not.toBe("row_183");
  expect(stepCpu(s).state.picks[1].selection).toBe("row_183");
  // Not on the user's clock — they pick for themselves.
  const mine = initSim({ order: two, board: b, rounds: 1, seed: 3, userTeams: ["T1"] });
  expect(stepCpu(mine).state).toBe(mine);
});

test("a team that only wants a QB sometimes takes one over Jeremiah Smith", () => {
  const b = buildBoard([
    { id: "row_183", First: "Jeremiah", Last: "Smith", Position: "WR", cr: 1 }, { id: "qb1", Position: "QB", cr: 2 },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, Position: POS[i % POS.length] === "QB" ? "WR" : POS[i % POS.length], cr: 3 + i })),
  ]);
  const two = [{ Pick: 1, Round: 1, Team: "T1" }, { Pick: 2, Round: 1, Team: "T2" }];
  const needs = { T1: resolveNeeds({ QB: { labels: ["Upgrade Wanted"] } }) };
  const firsts = Array.from({ length: 200 }, (_, i) => stepCpu(initSim({ order: two, board: b, rounds: 1, seed: i + 1, needs })).state.picks[0].selection);
  const qbShare = firsts.filter((id) => id === "qb1").length / firsts.length;
  expect([...new Set(firsts)].sort()).toEqual(["qb1", "row_183"]);
  expect(qbShare).toBeGreaterThan(0.2);
  expect(qbShare).toBeLessThan(0.5);
  // No QB worth the pick (none on the board in range) → Smith.
  const noQb = buildBoard([
    { id: "row_183", First: "Jeremiah", Last: "Smith", Position: "WR", cr: 1 },
    ...Array.from({ length: 40 }, (_, i) => ({ id: `x${i}`, Position: POS[i % POS.length] === "QB" ? "WR" : POS[i % POS.length], cr: 2 + i })),
    { id: "qbLate", Position: "QB", cr: 60 },
  ]);
  for (let seed = 1; seed <= 50; seed++) {
    expect(stepCpu(initSim({ order: two, board: noQb, rounds: 1, seed, needs })).state.picks[0].selection).toBe("row_183");
  }
  // The weekly mock's QB teams stand: not one of them → Smith.
  for (let seed = 1; seed <= 50; seed++) {
    expect(stepCpu(initSim({ order: two, board: b, rounds: 1, seed, needs, qbTeams: ["T2"] })).state.picks[0].selection).toBe("row_183");
  }
});

test("Isaac: a later OL protects the team's first-round QB, a WR or TE is a weapon for him", () => {
  const b = buildBoard([
    { id: "qb", First: "Joe", Last: "Burrow", Position: "QB", cr: 1 }, { id: "ol", First: "Penei", Last: "Sewell", Position: "OL", cr: 2 },
    { id: "wr", First: "Ja'Marr", Last: "Chase", Position: "WR", cr: 3 }, { id: "lb", Position: "LB", cr: 4 },
    ...Array.from({ length: 20 }, (_, i) => ({ id: `x${i}`, Position: POS[i % POS.length], cr: 5 + i })),
  ]);
  const ord = [{ Pick: 1, Round: 1, Team: "AAA" }, { Pick: 2, Round: 2, Team: "AAA" }, { Pick: 3, Round: 2, Team: "BBB" }];
  let s = initSim({ order: ord, board: b, rounds: 2, seed: 1, chaos: 0 });
  s = makePick(s, "qb").state;
  const { state, event: ol } = makePick(s, "ol");
  expect(ol.rookieQb.id).toBe("qb");
  const isaac = ANALYSTS.find((a) => a.id === "isaac");
  expect(isaac.weight(ol, deskCtx("all"))).toBeGreaterThan(3);
  const protect = ISAAC_LINES.qbProtect.lines.map(lineText);
  for (let r = 0; r < 0.75; r += 0.1) {
    const text = isaac.react(ol, { ...deskCtx("all"), rand: () => r }).text;
    expect(protect.some((l) => text.startsWith(fill0(l)) || text.includes("Burrow"))).toBe(true);
    expect(text).not.toMatch(/[{}]/);
  }
  expect(isaac.react(ol, { ...deskCtx("all"), rand: () => 0 }).text).toBe("The AAA are investing in protecting Joe Burrow. Penei Sewell is the pick.");
  const wr = makePick(s, "wr").event;
  expect(isaac.react(wr, { ...deskCtx("all"), rand: () => 0 }).text).toBe("The AAA got Joe Burrow a weapon with Ja'Marr Chase.");
  // Another team's pick, or a non-OL/WR/TE, doesn't count.
  expect(makePick(state, "wr").event.rookieQb).toBeNull();
  expect(isaac.weight(makePick(s, "lb").event, deskCtx("all"))).toBeLessThan(4);
});

test("trades: a CPU team's pick on the clock can be had; a pick made mid-deal can't", () => {
  const s = { ...sim({ userTeams: ["DDD"] }), chart: { 1: 3000, 4: 1800, 8: 1400, 12: 1100 } };
  expect(currentPick(s)).toMatchObject({ overall: 1, owner: "AAA" });
  expect(tradeablePicks(s, "AAA", { includeCurrent: true }).map((p) => p.overall)).toContain(1);
  const { state, event } = applyProposal(s, { team: "DDD", partner: "AAA", give: [4, 8, 12], get: [1] });
  expect(event).toMatchObject({ type: "trade", to: "DDD", from: "AAA" });
  expect(isUserOnClock(state)).toBe(true);
  // The clock ran out while they were dealing: No. 1 is gone, nothing swaps.
  const after = stepCpu(s).state;
  const stale = applyProposal(after, { team: "DDD", partner: "AAA", give: [4, 8, 12], get: [1] });
  expect(stale.event).toBeNull();
  expect(stale.verdict.stale).toBe(true);
  expect(stale.state).toBe(after);
});

test("desk: a personality that throws costs its post, not the draft", () => {
  const first = stepCpu(sim({ chaos: 0 })).events.find((e) => e.type === "pick");
  const e = { ...first, pick: { ...first.pick, overall: 3 }, value: 0 };
  const isaac = ANALYSTS.find((a) => a.id === "isaac");
  const { weight, react } = isaac;
  const quiet = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    isaac.weight = () => 1000;
    isaac.react = () => { throw new Error("bad line"); };
    const posts = reactTo(e, deskCtx("all", 0.5));
    expect(posts[0].analyst.id).toBe("wedraft");
    expect(posts.some((p) => p.analyst.id === "isaac")).toBe(false);
    isaac.weight = () => { throw new Error("bad weight"); };
    expect(() => reactTo(e, deskCtx("all", 0.5))).not.toThrow();
  } finally {
    isaac.weight = weight;
    isaac.react = react;
    quiet.mockRestore();
  }
});

test("value: no one graded more than three rounds past the pick while someone inside it is there; ungraded only after graded", () => {
  const p = (id, avg, Position = "RB") => ({ id, avg, Position });
  const list = [p("a", 7), p("b", 4.4), p("c", null), p("k", null, "K")];
  expect(withinValue(list, 1).map((x) => x.id)).toEqual(["b", "k"]);
  expect(withinValue([p("a", 7), p("c", null)], 2).map((x) => x.id)).toEqual(["a"]);
  expect(withinValue([p("c", null), p("d", null)], 2).map((x) => x.id)).toEqual(["c", "d"]);
  expect(withinValue(list, 4).map((x) => x.id)).toEqual(["a", "b", "k"]);
});

test("stat lines: a defender's interceptions come from CFBD's own group, and a count of 1 reads singular", () => {
  const e = { pick: { overall: 43, round: 2 }, team: "CHI", value: 0, prospect: { First: "K", Last: "Lopa", Position: "DB", stats: { leaders: [], lines: { defensive: { PD: 1, TOT: 31, TFL: 1, SACKS: 0 }, interceptions: { INT: 5 } } } } };
  const cover = statFacts(e, { teamName: (t) => t, nickname: (t) => t }).find((f) => f.cat === "coverage");
  expect(cover.vars).toMatchObject({ INT: "5", PD: "1", TOT: "31" });
  expect(singular("31 tackles, 1 passes defended, 1.5 sacks, 21 sacks and 1 tackles for loss")).toBe("31 tackles, 1 pass defended, 1.5 sacks, 21 sacks and 1 tackle for loss");
});

test("roles reach past their parent: any DB can be a safety, nickel or sub LB; an edge, an interior rusher or run stopper", () => {
  expect(roleFit(role("SUBLB"), { Position: "DB", roles: ["SUBLB"] })).toBe(1);
  expect(roleFit(role("FS"), { Position: "DB", subPosition: "CB", roles: ["FS"] })).toBe(1);
  expect(roleFit(role("RUSHDL"), { Position: "EDGE", roles: ["RUSHDL"] })).toBe(1);
  expect(roleFit(role("RUNDL"), { Position: "EDGE", roles: ["RUNDL"] })).toBe(1);
  expect(roleFit(role("NOSE"), { Position: "EDGE", roles: ["NOSE"] })).toBe(0);
  // A DB tagged Sub LB pulls toward a team's Sub LB need.
  const s = initSim({ order, board, needs: { AAA: resolveNeeds({ SUBLB: { labels: ["Upgrade Needed"] } }) } });
  expect(needPull(s, "AAA", { Position: "DB", subPosition: "S", rank: 10, roles: ["SUBLB"] }, 10)).toBeCloseTo(ROLE_WEIGHT);
});


// ── War Room ──
const roomBoard = (extra = [], fits = {}) => buildBoard([
  { id: "qb", Position: "QB", cr: 1 }, { id: "wr", Position: "WR", cr: 2 }, { id: "cb", Position: "DB", subPosition: "CB", cr: 3 }, { id: "lb", Position: "LB", cr: 4 },
  ...extra,
  ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, Position: ["RB", "TE", "OL"][i % 3], cr: 10 + i })),
], {}, fits);
const room = (needs, { board: b = roomBoard(), pickAt = 3, team = "T1" } = {}) => warRoomFor(
  initSim({ order: [{ Pick: pickAt, Round: 1, Team: team }, { Pick: pickAt + 40, Round: 2, Team: team }], board: b, userTeams: [team], rounds: 2, seed: 1, needs: { [team]: resolveNeeds(needs) } }), team);

test("war room: the GM goes by value, the head coach by needs, a coordinator for his side", () => {
  const r = room({ CB: { labels: ["Upgrade Needed"], note: "Lost both starters" } });
  expect(r.gm.slot).toBe("GM");
  // The GM's value pick can fill the need too; the head coach's always does when one's there.
  expect(r.hc.need?.key === "CB" || r.gm.need?.key === "CB").toBe(true);
  // The coordinator's from the other side of the ball from the head coach's
  // pick — unless the GM and head coach agree on him, and he backs them.
  expect(r.coordinator.slot).toMatch(/^(OC|DC)$/);
  const consensus = r.gm.p.id === r.hc.p.id;
  expect(r.coordinator.slot === sideOf(r.hc.p.Position)).toBe(consensus);
  expect(r.coordinator.agrees.includes("HC")).toBe(consensus);
  // Each makes his own call — the same player twice says so.
  [r.hc, r.coordinator].forEach((c) => expect(c.agrees).toEqual([r.gm, r.hc].filter((x) => x !== c && x.p.id === c.p.id && x.slot !== c.slot).map((x) => x.slot)));
  expect(sideOf(r.coordinator.p.Position)).toBe(r.coordinator.slot);
  expect(r.needs).toEqual([{ key: "CB", labels: ["Upgrade Needed"], note: "Lost both starters", filled: false }]);
});

test("war room: no one suggests a quarterback into a crowded room (the 49ers)", () => {
  const r = room({ QB: { labels: ["Crowded Room"] }, WR: { labels: ["Upgrade Wanted"] } });
  [r.gm, r.hc, r.coordinator].forEach((c) => expect(c.p.Position).not.toBe("QB"));
  // A set QB room keeps the coaches off one with premium capital too.
  const set = room({ QB: { labels: ["Set"] }, LB: { labels: ["Upgrade Needed"] } });
  expect(set.hc.p.Position).not.toBe("QB");
});

test("likely picks: one per position, no second quarterback, nor one into a full QB room or a player into a crowded room", () => {
  const b = buildBoard([
    ...Array.from({ length: 5 }, (_, i) => ({ id: `qb${i}`, Position: "QB", cr: i + 1 })),
    { id: "lb", Position: "LB", cr: 6 },
    ...Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, Position: ["RB", "TE", "OL", "WR"][i % 4], cr: 10 + i })),
  ]);
  const order = [{ Pick: 1, Round: 1, Team: "T1" }, { Pick: 33, Round: 2, Team: "T1" }];
  // Took a quarterback at 1: at 33 the four left at the top of the board aren't targets.
  const s = makePick(initSim({ order, board: b, userTeams: ["T1"], rounds: 2, seed: 1 }), "qb0").state;
  const after = likelyPicks(s, "T1", 33, 3);
  expect(after).toHaveLength(3);
  after.forEach((p) => expect(p.Position).not.toBe("QB"));
  // Set at quarterback, crowded at linebacker: neither shows up.
  const set = initSim({ order, board: b, userTeams: ["T1"], rounds: 2, seed: 1, needs: { T1: resolveNeeds({ QB: { labels: ["Set"] }, LB: { labels: ["Crowded Room"] }, WR: { labels: ["Upgrade Needed"] } }) } });
  likelyPicks(set, "T1", 1, 3).forEach((p) => { expect(p.Position).not.toBe("QB"); expect(p.id).not.toBe("lb"); });
  // One per position.
  expect(new Set(after.map((p) => p.Position)).size).toBe(after.length);
});

test("war room: draft history pulls each staffer to his own players", () => {
  // Two linebackers side by side on the board; the head coach's history loves the second.
  const b = roomBoard([{ id: "a", Position: "LB", cr: 5 }, { id: "b", Position: "LB", cr: 6 }], { b: [{ a: "T1", s: 70, HC: 100 }] });
  const s0 = initSim({ order: [{ Pick: 5, Round: 1, Team: "T1" }, { Pick: 40, Round: 2, Team: "T1" }], board: b, userTeams: ["T1"], rounds: 2, seed: 1 });
  const s = ["qb", "wr", "cb", "lb"].reduce((st, id) => ({ ...st, taken: { ...st.taken, [id]: true } }), s0);
  const r = warRoomFor(s, "T1");
  expect(r.gm.p.id).toBe("a");
  expect(r.hc.p.id).toBe("b");
});

test("war room: the GM says trade down when nothing's worth the pick", () => {
  // Pick 3, but the board's top 8 are gone: the best left is board #9.
  const s0 = initSim({ order: [{ Pick: 3, Round: 1, Team: "T1" }, { Pick: 40, Round: 2, Team: "T1" }], board: roomBoard(), userTeams: ["T1"], rounds: 2, seed: 1 });
  const s = ["qb", "wr", "cb", "lb", "x0", "x1", "x2", "x3"].reduce((st, id) => ({ ...st, taken: { ...st.taken, [id]: true } }), s0);
  expect(warRoomFor(s, "T1").gm.tradeDown).toBe(true);
  expect(room({}).gm.tradeDown).toBe(false);
});

test("war room: a coordinator goes after his side's needs", () => {
  // The head coach goes offense on value; the DC passes on the corner and
  // linebacker ahead of him for the safety the team wants.
  const b = roomBoard([{ id: "saf", Position: "DB", subPosition: "S", cr: 12 }]);
  const r = room({ S: { labels: ["Upgrade Wanted"] } }, { board: b, pickAt: 5 });
  expect(sideOf(r.hc.p.Position)).toBe("OC");
  expect(r.coordinator).toMatchObject({ slot: "DC", p: { id: "saf" } });
});

test("war room: crowded rooms and set positions aren't listed as needs", () => {
  const r = room({ QB: { labels: ["Crowded Room"] }, WR: { labels: ["Set"] }, CB: { labels: ["Upgrade Needed", "Crowded Room"] } });
  expect(r.needs).toEqual([{ key: "CB", labels: ["Upgrade Needed"], note: "", filled: false }]);
});

test("war room: the GM says trade up for a player he loves who won't last", () => {
  // Another team's on the clock at 8 with the board's #1 still there; ours is 16.
  const at = (needs, { clock = 8, ours = 16 } = {}) => warRoomFor(initSim({ order: [{ Pick: clock, Round: 1, Team: "T2" }, { Pick: ours, Round: 1, Team: "T1" }, { Pick: 60, Round: 2, Team: "T1" }],
    board: roomBoard(), userTeams: ["T1"], rounds: 2, seed: 1, needs: { T1: resolveNeeds(needs) } }), "T1", ours);
  const qbNeed = { QB: { labels: ["Upgrade Needed"] } };
  const r = at(qbNeed);
  expect(r.gm.p.id).toBe("qb");
  expect(r.gm.tradeUp).toBe(true);
  // No need, no history: he's not worth moving up for.
  expect(at({}).gm.tradeUp).toBeFalsy();
  // Depth isn't worth it either.
  expect(at({ QB: { labels: ["Depth Needed"] } }).gm.tradeUp).toBeFalsy();
  // He hasn't slid: the pick on the clock is right where he goes.
  expect(at(qbNeed, { clock: 3 }).gm.tradeUp).toBeFalsy();
  // Too far to go up.
  expect(at(qbNeed, { ours: 30 }).gm.tradeUp).toBeFalsy();
  // On the clock, there's nowhere to go up to.
  expect(room({ QB: { labels: ["Upgrade Needed"] } }).gm.tradeUp).toBeFalsy();
});

test("war room: role needs speak for themselves, and drafted needs are checked off", () => {
  const b = roomBoard([{ id: "rush", Position: "DL", cr: 5, roles: ["RUSHDL"] }]);
  const r = room({ RUSHDL: { labels: ["Upgrade Needed"] }, IDL: { labels: ["Set"] } }, { board: b, pickAt: 5 });
  expect([r.hc.p.id, r.coordinator?.p.id]).toContain("rush");
  const s0 = initSim({ order: [{ Pick: 1, Round: 1, Team: "T1" }, { Pick: 30, Round: 2, Team: "T1" }], board: b, userTeams: ["T1"], rounds: 2, seed: 1, needs: { T1: resolveNeeds({ WR: { labels: ["Upgrade Needed"] } }) } });
  const after = makePick(s0, "wr").state;
  expect(warRoomFor(after, "T1").needs).toEqual([{ key: "WR", labels: ["Upgrade Needed"], note: "", filled: true }]);
});

test("war room: staffers who like the same player both suggest him", () => {
  // A team that needs a QB, one QB worth it: GM, head coach and OC all land on him.
  const b = roomBoard();
  const r = room({ QB: { labels: ["Upgrade Needed"] } }, { board: b, pickAt: 1 });
  expect(r.gm.p.id).toBe("qb");
  expect(r.hc.p.id).toBe("qb");
  expect(r.hc.agrees).toEqual(["GM"]);
  expect(r.coordinator).toMatchObject({ slot: "OC", agrees: ["GM", "HC"] });
});

test("war room: the coordinator's from the other side of the ball from the head coach's pick", () => {
  // No needs: the GM and head coach can land on the QB, but he fills none,
  // so the DC speaks for the defense.
  const r = room({}, { pickAt: 1 });
  expect(r.hc.p.Position).toBe("QB");
  expect(r.coordinator.slot).toBe("DC");
  // With no defender left, the OC speaks instead.
  const off = room({}, { board: buildBoard([{ id: "qb", Position: "QB", cr: 1 }, { id: "wr", Position: "WR", cr: 2 }, { id: "rb", Position: "RB", cr: 3 }]), pickAt: 1 });
  expect(off.coordinator.slot).toBe("OC");
});

test("an interior lineman fills the need he's taken for in full", () => {
  const b = buildBoard([{ id: "iol", Position: "OL", subPosition: "IOL", cr: 1 }, ...Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, Position: "WR", cr: 2 + i }))]);
  const s = initSim({ order: [{ Pick: 1, Round: 1, Team: "T1" }, { Pick: 2, Round: 1, Team: "T1" }], board: b, userTeams: ["T1"], rounds: 1, needs: { T1: resolveNeeds({ IOL: { labels: ["Upgrade Needed"] } }) } });
  const after = makePick(s, "iol").state;
  expect(after.needFilled.T1).toMatchObject({ G: 1 });
  expect(after.needFilled.T1.C || 0).toBe(0);
  // An old IOL need is a guard and a center: one of two.
  expect(warRoomFor(after, "T1").needs.find((n) => n.key === "IOL")).toMatchObject({ filled: false, count: { filled: 1, of: 2 } });
});

test("guards and centers show as one interior need — one pick fills one of two", () => {
  const b = buildBoard([{ id: "iol", Position: "OL", subPosition: ["G", "C"], cr: 1 }, ...Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, Position: "WR", cr: 2 + i }))]);
  const s = initSim({ order: [{ Pick: 1, Round: 1, Team: "T1" }, { Pick: 2, Round: 1, Team: "T1" }], board: b, userTeams: ["T1"], rounds: 1,
    needs: { T1: resolveNeeds({ G: { labels: ["Upgrade Needed"] }, C: { labels: ["Upgrade Wanted"] } }) } });
  expect(warRoomFor(s, "T1").needs).toEqual([{ key: "IOL", labels: ["Upgrade Needed", "Upgrade Wanted"], note: "", filled: false, count: { filled: 0, of: 2 } }]);
  const after = makePick(s, "iol").state;
  expect(warRoomFor(after, "T1").needs[0]).toMatchObject({ key: "IOL", filled: false, count: { filled: 1, of: 2 } });
  expect(needName("C")).toBe("Interior O-Line");
  expect(needWord("G")).toBe("interior lineman");
});

test("the report card counts an interior lineman once — met in round 1, not 'late' at the other spot", () => {
  const b = buildBoard([{ id: "iol", Position: "OL", subPosition: ["G", "C"], cr: 1 }, ...Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, Position: "WR", cr: 2 + i }))]);
  const s = initSim({ order: [{ Pick: 1, Round: 1, Team: "T1" }, { Pick: 2, Round: 1, Team: "T1" }], board: b, userTeams: ["T1"], rounds: 1,
    needs: { T1: resolveNeeds({ IOL: { labels: ["Upgrade Needed"] } }) } });
  const haul = teamHaul(makePick(makePick(s, "iol").state, "x0").state, "T1");
  expect(haul.needs.items.filter((n) => n.status === "late")).toEqual([]);
  expect(groupedNeeds(haul.needs).met).toEqual([expect.objectContaining({ key: "IOL", round: 1, count: { filled: 1, of: 2 } })]);
  expect(groupedNeeds(haul.needs).open).toEqual([]);
});
