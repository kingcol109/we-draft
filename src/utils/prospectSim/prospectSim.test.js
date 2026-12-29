import { newRun, buildCards, applyCard, rollCard, rollRange, finishBuild, projection, moveStock, BUILD_ROUNDS, ROUND_BUMP } from "./core";
import { drawEvent, resolveEffect, EVENTS, fillText } from "./events";
import { MESSAGES } from "./phone";
import { statBits, talkVars, trendOf } from "./stats";
import { profileOf } from "./profile";
import { runTest, runTestValue, COMBINE_TESTS, proDayDrills, runDrill } from "./drills";
import { questionsFor } from "./interviews";
import { needTeams, startInterest, startDraftNight, nextPick, answerCall, yourPick, runScore, YOU_ID, boardSpot, runMock, MOCKS, dueDecision, applyDecision } from "./draft";
import { armHand, inchesText } from "./measurables";
import { nflComp, compLine } from "./comps";
import { deskLine, combineBuzz } from "./desk";
import { makeRng } from "./core";
import { newGame, advanceWeek, doActivity, answerMessage, currentWeek, weeksOf, applyEffect } from "./game";
import { seasonWeeks, weekRange, periodOf } from "./calendar";
import { ACTIVITIES, activitiesFor } from "./activities";
import { weekAdvice, proDayPlan, rerunStock } from "./agent";
import { GAMES } from "../../sim/drills/positionDrills";
import { schoolQuiz, historyQuiz, interviewPlan, matchScore, recallScore, recallTest, MATCH_PAIRS } from "./tests";

const TEAMS = Array.from({ length: 32 }, (_, i) => `T${String(i).padStart(2, "0")}`);
const POS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
const board = Array.from({ length: 300 }, (_, i) => ({
  id: `p${i}`, First: "P", Last: String(i), Position: POS[i % POS.length], School: "S", Slug: `p-${i}`,
  cr: i + 1, rank: i + 1, positionRank: 1, avg: 3, count: 1, strengths: [], weaknesses: [], fits: {}, bestFit: 0, roles: [],
}));
const order = [];
for (let r = 1; r <= 7; r++) TEAMS.forEach((t, i) => order.push({ Pick: (r - 1) * 32 + i + 1, Round: r, Team: t }));
const needs = Object.fromEntries(TEAMS.map((t, i) => [t, i % 3 === 0 ? { WR: { labels: ["Upgrade Needed"] } } : {}]));
const data = { board, order, chart: {}, staff: {}, needs };
const player = { first: "Test", last: "Guy", pos: "WR", school: "Ohio State" };

test("a run builds and moves stock", () => {
  let run = newRun({ seed: 42, player, storyline: "steady" });
  for (let r = 0; r < BUILD_ROUNDS; r++) run = applyCard(run, rollCard(run, buildCards(run, r)[0], r));
  run = finishBuild(run);
  expect(run.step).toBe("training");
  expect(run.stock.history.length).toBeGreaterThan(1);
  expect(projection(40).round).toBe(2);
  expect(moveStock(run, 10, "x").stock.rank).toBeLessThan(run.stock.rank);
});

test("build rolls: five tiered rolls that land above or below the average; frame cards move arms with height", () => {
  const run = newRun({ seed: 42, player: { ...player, height: 72, weight: 200 }, storyline: "steady" });
  expect(run.player.arm).toBeGreaterThan(28);
  expect(run.player.hand).toBeGreaterThan(8);
  expect(BUILD_ROUNDS).toBe(5);
  expect(ROUND_BUMP[0]).toBeGreaterThan(ROUND_BUMP[BUILD_ROUNDS - 1]);
  // The same card rolls differently on different runs, within the range.
  const card = buildCards(run, 0)[0];
  const k = Object.keys(card.attrs)[0];
  const rolls = Array.from({ length: 40 }, (_, sd) => rollCard({ ...run, seed: sd }, card, 0).rolled[k]);
  const [lo, hi] = rollRange(ROUND_BUMP[0]);
  expect(Math.min(...rolls)).toBeLessThan(ROUND_BUMP[0]);
  expect(Math.max(...rolls)).toBeGreaterThan(ROUND_BUMP[0]);
  rolls.forEach((x) => { expect(x).toBeGreaterThanOrEqual(lo - 1); expect(x).toBeLessThanOrEqual(hi + 1); });
  const before = run.ratings[k];
  expect(applyCard(run, rollCard(run, card, 0)).ratings[k]).toBe(Math.min(99, before + rollCard(run, card, 0).rolled[k]));
  // Somewhere in the build there's a frame card.
  const seeds = Array.from({ length: 10 }, (_, i) => i);
  expect(seeds.some((sd) => [0, 1, 2, 3].some((r) => buildCards({ ...run, seed: sd }, r).some((c) => c.kind === "body")))).toBe(true);
  const grow = { id: "g", kind: "body", attrs: {}, body: { inches: 2, lbs: 10 }, cost: 1 };
  const taller = applyCard(run, grow);
  expect(taller.player.height).toBe(74);
  expect(taller.player.weight).toBe(210);
  expect(taller.player.arm).toEqual(armHand(74, run.player.armZ, run.player.handZ).arm);
  expect(armHand(80).arm).toBeGreaterThan(armHand(68).arm);
  expect(inchesText(32.375)).toBe("32⅜\"");
});

test("no interview question twice in a run", () => {
  let run = { ...newRun({ seed: 9, player, storyline: "steady" }), results: { interviews: [] } };
  const seen = [];
  ["T00", "T03", "T06", "T09", "T12"].forEach((t) => {
    const q = questionsFor(run, "visit", 1, t)[0];
    seen.push(q.id);
    run = { ...run, results: { interviews: [...run.results.interviews, { q: q.id, team: t }] } };
  });
  expect(new Set(seen).size).toBe(seen.length);
});

test("mocks, comps and draft-night decisions", () => {
  let run = newRun({ seed: 3, player: { ...player, height: 73, weight: 200 }, storyline: "steady" });
  run = { ...run, stock: { ...run.stock, rank: 40 }, interest: startInterest(run, needs) };
  const mk = runMock(run, data, MOCKS[0]);
  expect(mk.picks.length).toBeGreaterThan(200);
  expect(mk.picks.filter((p) => p[6]).length).toBeLessThanOrEqual(1);
  // Same real class in the mock (him added, nobody moved).
  expect(mk.picks.filter((p) => !p[6]).every((p) => p[3])).toBe(true);
  const rows = [
    ["Close Match", "WR", 2015, 2, 50, "NYJ", 73, 200, 32, 9.5, 4.45, 36, 122, 12, 6.9, 4.2],
    ["Far Off", "WR", 2010, 1, 5, "NYG", 77, 230, 34, 10, 4.7, 30, 110, 20, 7.3, 4.5],
    ["Wrong Pos", "QB", 2012, 1, 1, "IND", 73, 200, 32, 9.5, 4.45, 36, 122, 12, 6.9, 4.2],
  ];
  const tested = { ...run, results: { ...run.results, combineRaw: { forty: 4.46, vertical: 35, broad: 121, bench: 12, cone: 6.95, shuttle: 4.22 } } };
  expect(nflComp(tested, rows).name).toBe("Close Match");
  expect(compLine(tested, nflComp(tested, rows))).toMatch(/Close Match/);
  // A team that likes him and picks before his range sets up the promise.
  const liked = { ...run, interest: { ...run.interest, T00: 80 } };
  const state = startDraftNight(liked, data);
  const d = dueDecision(state, liked, {});
  expect(d?.id).toBe("promise");
  const moved = applyDecision(state, d, d.choices[0]);
  expect(moved.teamBoards[d.team][YOU_ID]).toBeLessThan(state.teamBoards[d.team][YOU_ID]);
});

test("combine, pro day, interviews and events produce results", () => {
  const run = { ...newRun({ seed: 7, player, storyline: "rawAthlete" }), results: { interviews: [] }, events: [] };
  const t = runTest(run, COMBINE_TESTS[0], 0.9);
  expect(t.value).toBeGreaterThan(4);
  expect(t.value).toBeLessThan(5);
  expect(proDayDrills(run).length).toBe(3);
  expect(Number.isFinite(runDrill(run, proDayDrills(run)[0], 0.5).stock)).toBe(true);
  expect(questionsFor(run, "visit", 2, "T00").length).toBe(2);
  let dealt = 0;
  for (let s = 0; s < 50; s++) if (drawEvent({ ...run, seed: s }, "training")) dealt++;
  expect(dealt).toBeGreaterThan(10);
  const gamble = EVENTS.find((e) => e.id === "podcast").choices[0].effect;
  expect(resolveEffect(gamble, makeRng(1)).won).not.toBeNull();
});

test("draft night: he's in the real class and need teams draft him", () => {
  expect(needTeams(needs, "WR").length).toBe(11);
  let run = newRun({ seed: 3, player, storyline: "steady" });
  run = { ...run, stock: { ...run.stock, rank: 50 }, interest: startInterest(run, needs) };
  let state = startDraftNight(run, data);
  expect(state.board.length).toBe(301);
  expect(state.board.filter((p) => p.id !== YOU_ID).map((p) => p.rank)).toEqual(board.map((p) => p.rank));
  let calls = 0;
  const callers = [];
  let guard = 0;
  while (!state.done && !yourPick(state) && guard++ < 400) {
    const r = nextPick(state);
    if (r.call) { calls++; callers.push(r.call.team); state = answerCall(state, true).state; } else state = r.state;
  }
  const landed = yourPick(state);
  expect(calls).toBe(1);
  expect(needTeams(needs, "WR").map((t) => t.team)).toContain(callers[0]);
  expect(landed.pick).toBeLessThan(120);
  expect(runScore(run, landed).total).toBeGreaterThan(0);
});

// ── The week-by-week game.

test("season lengths keep every event and drop free weeks", () => {
  const evs = (l) => seasonWeeks(l).filter((w) => w.event).map((w) => w.event);
  expect(evs("full")).toEqual(["allStar", "combine", "proDay", "visits", "draft"]);
  expect(evs("quick")).toEqual(evs("full"));
  expect(seasonWeeks("full").length).toBe(17);
  expect(seasonWeeks("standard").length).toBe(12);
  expect(seasonWeeks("quick").length).toBe(9);
  expect(weekRange(1)).toBe("Jan 4 – 10");
});

test("the calendar runs on the real draft-season dates", () => {
  const full = seasonWeeks("full");
  const at = (e) => full.find((w) => w.event === e);
  expect(at("allStar").title).toBe("Senior Bowl");
  expect(at("allStar").when).toBe("Sat Jan 30");
  expect(at("combine").start).toBe("2027-03-01");
  expect(at("draft").when).toBe("Apr 29 – May 1");
  // A small-school guy plays in the Shrine Bowl.
  expect(seasonWeeks("full", { storyline: "smallSchool" }).find((w) => w.event === "allStar").title).toBe("East-West Shrine Bowl");
  // His school's real pro day sets the week.
  const pd = seasonWeeks("full", { proDay: { school: "Ohio State", date: "2027-03-31" } }).find((w) => w.event === "proDay");
  expect(pd.title).toBe("Ohio State Pro Day");
  expect(pd.start).toBe("2027-03-29");
});

test("board spot and the desk's personalities", () => {
  const board = [
    { rank: 1, First: "A", Last: "One", Position: "WR", School: "X" },
    { rank: 2, First: "B", Last: "Two", Position: "QB", School: "X" },
    { rank: 3, First: "C", Last: "Three", Position: "WR", School: "X" },
    { rank: 4, First: "D", Last: "Four", Position: "DB", School: "X" },
  ];
  const g = { ...newGame({ seed: 5, player: { ...player, pos: "WR" }, storyline: "steady" }), stock: { rank: 3, start: 3, history: [] } };
  const spot = boardSpot(g, board);
  expect(spot).toMatchObject({ overall: 3, pos: "WR", posRank: 2 });
  expect(spot.above.name).toBe("B Two");
  expect(spot.below.name).toBe("C Three");
  const history = { years: [2000, 2026], teams: ["NYJ"], schools: [player.school], picks: [[2019, 2, 40, 0, "WR", 0, "Old Guy"]] };
  const lines = Array.from({ length: 60 }, (_, i) => deskLine(g, 6, i, { spot, history, nick: () => "Jets" })).filter(Boolean);
  const seen = new Set(lines.map((l) => l.pid));
  expect(lines.filter((l) => /\{\w+\}/.test(l.text))).toEqual([]);
  expect(seen.has("wedraft")).toBe(true);
  expect(seen.has("thad")).toBe(true);
});

test("a season plays week by week with the phone on", () => {
  let g = newGame({ seed: 11, player, storyline: "steady", length: "full", phone: true });
  expect(currentWeek(g).n).toBe(1);
  const rest = ACTIVITIES.find((a) => a.id === "rest");
  const speed = ACTIVITIES.find((a) => a.id === "speed");
  const before = g.ratings.longSpeed;
  g = doActivity(g, speed, { exec: 1, note: "40 yards in 4.41" }).game;
  expect(g.ratings.longSpeed).toBeGreaterThan(before);
  expect(g.weekLog[0].lines[0]).toBe("40 yards in 4.41");
  expect(g.weekDone).toBe(true);
  let texts = 0;
  for (let i = 0; i < weeksOf(g).length - 1; i++) {
    const r = advanceWeek(g, needs);
    g = r.game;
    texts += r.messages.length;
    const open = g.phone.messages.find((m) => m.choices && m.answered == null);
    if (open) g = answerMessage(g, open.key, 0).game;
    if (!currentWeek(g).event) g = doActivity(g, rest).game;
  }
  expect(currentWeek(g).event).toBe("draft");
  expect(texts).toBeGreaterThan(3);
  expect(Object.keys(g.interest).length).toBe(32);
  expect(g.energy).toBeUndefined();
  // His rank every week, for the trend.
  expect(g.rankLog.length).toBe(weeksOf(g).length - 1);
});

test("phone off means no texts; gambles resolve", () => {
  let g = newGame({ seed: 12, player, storyline: "steady", length: "quick", phone: false });
  for (let i = 0; i < 5; i++) g = advanceWeek(g, needs).game;
  expect(g.phone.messages.length).toBe(0);
  const r = applyEffect(g, { odds: [1, { stock: 10 }, { stock: -10 }] }, "x");
  expect(r.won).toBe(true);
  expect(r.game.stock.rank).toBe(g.stock.rank - 10);
});

// ── The interview test (tests.js).
test("quizzes come from his school's stats and the team's draft history", () => {
  const run = newRun({ seed: 31, player: { first: "A", last: "B", pos: "WR", school: "Toledo", height: 73, weight: 200 } });
  const roster = Array.from({ length: 10 }, (_, i) => ({ first: "R", last: `P${i}`, s: { receiving: { YDS: 1000 - i * 80 } } }));
  const sq = schoolQuiz(run, roster, makeRng(1));
  const rec = sq.find((q) => q.id === "quiz-rec");
  expect(rec.q).toMatch(/Toledo in receiving/);
  expect(rec.answers).toHaveLength(4);
  expect(rec.answers.filter((a) => a.right).map((a) => a.text)).toEqual(["R P0"]);
  const history = { teams: ["MIA", "NYJ"], schools: ["Toledo", "Ohio State"], picks: [
    [2024, 3, 80, 0, "WR", 1, "Old Wr"], [2025, 2, 50, 0, "WR", 0, "Last Wr"], [2025, 1, 10, 1, "WR", 1, "Jet Wr"], [2024, 4, 120, 1, "WR", 0, "Jet Two"], [2023, 5, 150, 1, "WR", 1, "Jet Three"], [2026, 1, 12, 0, "DB", 1, "Fish Db"], [2026, 1, 14, 1, "DB", 1, "Jet Db"], [2026, 1, 20, 1, "QB", 0, "Jet Qb"], [2026, 1, 25, 1, "TE", 0, "Jet Te"],
  ] };
  const hq = historyQuiz(run, history, { team: "MIA", nick: "Dolphins" }, makeRng(2));
  const last = hq.find((q) => q.id === "quiz-lastpos-MIA");
  expect(last.q).toBe("Who was the last receiver the Dolphins drafted?");
  expect(last.answers.find((a) => a.right).text).toBe("Last Wr");
  expect(hq.find((q) => q.id === "quiz-lastschool-MIA").answers.find((a) => a.right).text).toBe("Last Wr");
  // A visit: quizzes on them (never on his college), a gut question, a timed test.
  const plan = interviewPlan(run, { where: "visit", team: "MIA", nick: "Dolphins", facts: { roster, history } });
  expect(plan[0].kind).toBe("quiz");
  expect(plan[1].kind).toBe("gut");
  expect(plan.filter((x) => x.topic === "YOUR TEAM")).toHaveLength(0);
  expect(["recall", "match"]).toContain(plan[plan.length - 1].kind);
  // The combine has the memory test; nothing asked twice in a run.
  const combine = interviewPlan(run, { where: "combine", facts: { roster, history } });
  expect(combine.map((x) => x.kind)).toContain("match");
  const asked = { ...run, results: { ...run.results, interviews: combine.map((x) => ({ q: x.id })) } };
  const again = interviewPlan(asked, { where: "combine", facts: { roster, history } });
  expect(again.filter((x) => x.kind === "quiz" && combine.some((c) => c.id === x.id))).toHaveLength(0);
});
test("memory and play-call tests", () => {
  // Timed: faster is better.
  expect(matchScore(MATCH_PAIRS * 2000)).toBe(1);
  expect(matchScore(MATCH_PAIRS * 3200)).toBeLessThan(0.6);
  expect(matchScore(120000)).toBe(-1);
  expect(recallScore(true, 1500)).toBeGreaterThan(recallScore(true, 6000));
  expect(recallScore(false, 500)).toBeLessThan(0);
  const run = newRun({ seed: 3, player: { first: "A", last: "B", pos: "CB", school: "Toledo", height: 71, weight: 190 } });
  const r = recallTest(run, makeRng(4));
  expect(r.answers.filter((a) => a.right).map((a) => a.text)).toEqual([r.call]);
  expect(r.call).toMatch(/Cover|Fire|Pressure|Quarters/);
});

// ── Stats, trends, the event deck, the phone, the profile (round 6).
test("his season stats and trend fill every talk variable", () => {
  for (const pos of ["QB", "RB", "WR", "TE", "OT", "EDGE", "DL", "LB", "CB", "S"]) {
    const run = newRun({ seed: 41, player: { first: "A", last: "B", pos, school: "Toledo", height: 74, weight: 230 } });
    expect(statBits(run).length).toBeGreaterThan(1);
    const v = talkVars(run);
    expect(v.statLine).toMatch(/\d/);
    expect(v.trend).toBeTruthy();
  }
  const g = { ...newGame({ seed: 5, player, storyline: "steady" }), rankLog: [90, 84, 80] };
  g.stock = { ...g.stock, rank: 71 };
  const t = trendOf(g);
  expect(t.dir).toBe("up");
  expect(t.streak).toBe(3);
  expect(t.moved).toBe(19);
});

test("the event deck is big, fills its text and favors what he did last week", () => {
  expect(EVENTS.length).toBeGreaterThanOrEqual(40);
  expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length);
  const base = newGame({ seed: 77, player, storyline: "steady" });
  // After a social media week, social cards come up far more often.
  const social = ["viral-workout", "highlight-reel", "old-posts", "ratio", "challenge"];
  let hits = 0;
  let plain = 0;
  for (let s = 0; s < 200; s++) {
    const g = { ...base, seed: s, wi: 3, weekLog: [{ wi: 2, activity: "social" }] };
    const e = drawEvent(g, "training", EVENTS, { chance: 1 });
    if (e && social.includes(e.id)) hits += 1;
    const e2 = drawEvent({ ...g, weekLog: [{ wi: 2, activity: "rest" }] }, "training", EVENTS, { chance: 1 });
    if (e2 && social.includes(e2.id)) plain += 1;
  }
  expect(hits).toBeGreaterThan(plain * 3);
  // Different runs see different cards.
  const firsts = new Set(Array.from({ length: 40 }, (_, s) => drawEvent({ ...base, seed: s * 13 }, "training", EVENTS, { chance: 1 })?.id));
  expect(firsts.size).toBeGreaterThan(10);
  // Every card's text fills in.
  EVENTS.forEach((e) => expect(fillText(e.text, base, { range: "Round 3" })).not.toMatch(/\{\w+\}/));
});

test("texts: many of them, all different wordings fill in, never repeat in a run", () => {
  expect(MESSAGES.length).toBeGreaterThanOrEqual(40);
  let g = newGame({ seed: 3, player, storyline: "steady", length: "full", phone: true });
  const ids = [];
  for (let i = 0; i < weeksOf(g).length - 1; i++) {
    const r = advanceWeek(g, needs);
    g = r.game;
    r.messages.forEach((m) => { ids.push(m.id); expect(m.text).not.toMatch(/\{\w+\}/); });
  }
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBeLessThan(weeksOf(g).length);
});

test("the profile: a round grade, strengths vs weaknesses, a user evaluation", () => {
  const g = newGame({ seed: 8, player, storyline: "steady" });
  const pf = profileOf(g);
  expect(pf.grade.label).toBeTruthy();
  expect(pf.ratings.athletic.length).toBe(5);
  pf.strengths.forEach((r) => expect(r.vs).toBeGreaterThan(0));
  pf.weaknesses.forEach((r) => expect(r.vs).toBeLessThan(0));
  expect(pf.eval.text.length).toBeGreaterThan(60);
  expect(pf.eval.grade).toBeTruthy();
});

test("a measured test value scores like runTest", () => {
  const g = newGame({ seed: 8, player, storyline: "steady" });
  const bench = COMBINE_TESTS.find((t) => t.id === "bench");
  const ran = runTest(g, bench, 0.5);
  const same = runTestValue(g, bench, ran.value);
  expect(Math.abs(same.score - ran.score)).toBeLessThan(0.75);
  expect(runTestValue(g, bench, 40).score).toBeGreaterThan(runTestValue(g, bench, 8).score);
});

test("combine numbers follow the traits: a 99 long speed WR with a great rep runs elite", () => {
  const wr = newRun({ seed: 9, player: { first: "A", last: "B", pos: "WR", school: "Toledo", height: 73, weight: 195 } });
  const fast = { ...wr, ratings: { ...wr.ratings, longSpeed: 99, explosiveness: 95 } };
  const slow = { ...wr, ratings: { ...wr.ratings, longSpeed: 82, explosiveness: 80 } };
  const forty = COMBINE_TESTS.find((t) => t.id === "forty");
  const great = runTest(fast, forty, 1).value;
  expect(great).toBeLessThan(4.3);
  expect(great).toBeGreaterThanOrEqual(4.21);
  expect(runTest(fast, forty, 0.2).value).toBeGreaterThan(great);
  expect(runTest(slow, forty, 1).value).toBeGreaterThan(4.5);
  // And the desk notices.
  const posts = combineBuzz(fast, [{ test: forty, res: runTest(fast, forty, 1) }]);
  expect(posts.length).toBe(1);
  expect(posts[0].text).toMatch(/4\.2\d/);
});

// ── The blocks, the grouped activities, the agent, the pro day plan (2026-12-19).
test("free weeks lead up to the next event: football → athletic → second chances → teams", () => {
  ["full", "standard", "quick"].forEach((length) => {
    const g = newGame({ seed: 4, player, storyline: "steady", length });
    const weeks = weeksOf(g);
    const seen = weeks.map((w, i) => (w.event ? null : periodOf(weeks, i).period.key)).filter(Boolean);
    const order = ["football", "athletic", "retry", "teams"];
    const ranks = seen.map((k) => order.indexOf(k));
    expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
    expect(seen[0]).toBe("football");
    expect(seen).toContain("retry");
  });
});
test("activities come in three groups, football is his position's 3D games", () => {
  const g = newGame({ seed: 4, player, storyline: "steady" });
  const opts = activitiesFor(g, 12);
  expect(new Set(opts.map((a) => a.group))).toEqual(new Set(["athletic", "football", "personality"]));
  const field = opts.filter((a) => a.game === "field");
  expect(field.length).toBeGreaterThanOrEqual(3);
  field.forEach((a) => expect(GAMES[a.fieldGame].pos).toContain("WR"));
  const ol = activitiesFor(newGame({ seed: 4, player: { ...player, pos: "OT" }, storyline: "steady" }), 12).filter((a) => a.game === "field");
  expect(ol.map((a) => a.fieldGame)).toEqual(expect.arrayContaining(["olPass", "olRun"]));
});
test("the agent: the block's focus, football when he'll test great, the redo before the pro day", () => {
  const base = newGame({ seed: 4, player, storyline: "steady" });
  const weeks = weeksOf(base);
  const at = (key) => weeks.findIndex((w, i) => !w.event && periodOf(weeks, i).period.key === key);
  const adv = (g, key) => { const i = at(key); const p = periodOf(weeks, i); return weekAdvice({ ...g, wi: i }, p.period, { next: p.next, weeksAway: p.weeksAway, weekN: weeks[i].n }); };
  const opts = activitiesFor(base, 12);
  const groupOf = (id) => opts.find((a) => a.id === id)?.group;
  expect(groupOf(adv(base, "football").id)).toBe("football");
  // a poor athlete gets athletic work before the combine; an elite one gets football
  const slow = { ...base, ratings: { ...base.ratings, longSpeed: 60, explosiveness: 60, cod: 60, saq: 60, strength: 55 } };
  expect(groupOf(adv(slow, "athletic").id)).toBe("athletic");
  const fast = { ...base, ratings: { ...base.ratings, longSpeed: 99, explosiveness: 99, cod: 99, saq: 99, strength: 99 } };
  expect(groupOf(adv(fast, "athletic").id)).toBe("football");
  // a slow 40 in Indy → speed work before the pro day, and a re-run on the plan
  const ran = { ...base, results: { ...base.results, combine: { forty: "4.71s", cone: "6.80s" }, combineRaw: { forty: 4.71, cone: 6.8 } } };
  const a = adv(ran, "retry");
  expect(a.id).toBe("speed");
  expect(a.text).toMatch(/4\.71/);
  const plan = proDayPlan(ran);
  expect(plan.find((p) => p.test.id === "forty").call).toBe("rerun");
  expect(plan.find((p) => p.test.id === "cone").call).toBe("stand");
  // a re-run: worse costs more than better earns
  const forty = COMBINE_TESTS.find((t) => t.id === "forty");
  const before = plan.find((p) => p.test.id === "forty");
  const up = rerunStock(ran, before, runTestValue(ran, forty, 4.6));
  const down = rerunStock(ran, before, runTestValue(ran, forty, 4.82));
  expect(up).toBeGreaterThan(0);
  expect(-down).toBeGreaterThan(up);
});
