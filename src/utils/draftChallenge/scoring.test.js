import { rawScore, socialScores, RULE_PENALTY } from "./scoring";
import { brokenRules, suggestChallenge, etDayStart, seedFor, themeForDate } from "./challenges";

const haul = (score, prospects) => ({ score, letter: "B", rows: prospects.map((p) => ({ prospect: p })) });

test("raw score maps the grade and charges broken rules", () => {
  const qb = { Position: "QB", School: "Ohio State" };
  const wr = { Position: "WR", School: "Ohio State" };
  const clean = rawScore([haul(0, [wr])], { rules: [{ type: "noPositions", value: "QB" }] });
  const broke = rawScore([haul(0, [qb])], { rules: [{ type: "noPositions", value: "QB" }] });
  expect(clean.raw).toBe(667);
  expect(broke.raw).toBe(667 - RULE_PENALTY);
  expect(broke.broken).toBe(1);
  expect(rawScore([haul(5, [wr])], {}).raw).toBe(1000);
  expect(rawScore([haul(-9, [wr])], {}).raw).toBe(0);
});

test("requirements: a QB in Round 1, two DBs by Round 3", () => {
  const qb = { Position: "QB", School: "A" };
  const cb = { Position: "CB", School: "B" };
  const s = { Position: "S", School: "C" };
  const rules = [{ type: "mustTake", value: { pos: "QB", round: 1, count: 1 } }, { type: "mustTake", value: { pos: "DB", round: 3, count: 2 } }];
  const pick = (round) => ({ round });
  const h = (rows) => ({ score: 0, letter: "B", rows: rows.map(([prospect, round]) => ({ prospect, pick: pick(round) })) });
  expect(rawScore([h([[qb, 1], [cb, 2], [s, 3]])], { rules }).missed).toEqual([]);
  const late = rawScore([h([[cb, 1], [qb, 2], [s, 4]])], { rules });
  expect(late.missed.length).toBe(2);
  expect(late.raw).toBe(667 - 400);
});

test("rules that look at earlier picks", () => {
  const ps = [{ Position: "WR", School: "A" }, { Position: "WR", School: "B" }, { Position: "CB", School: "A" }];
  expect(brokenRules(ps, [{ type: "onePerPosition" }]).map((b) => b.index)).toEqual([1]);
  expect(brokenRules(ps, [{ type: "maxPerSchool", value: 1 }]).map((b) => b.index)).toEqual([2]);
});

test("social: crowd favorites taken late beat lonely reaches", () => {
  const crowdPick = (overall) => ({ id: "star", overall, round: 1 });
  const entries = [
    ...Array.from({ length: 8 }, (_, i) => ({ id: `e${i}`, picks: [crowdPick(10)] })),
    { id: "late", picks: [crowdPick(20)] },
    { id: "odd", picks: [{ id: "nobody", overall: 10, round: 1 }] },
  ];
  const { scores, n, settled } = socialScores(entries);
  expect(n).toBe(10);
  expect(settled).toBe(false);
  expect(scores.late.social).toBe(100);
  expect(scores.odd.social).toBe(0);
  expect(scores.late.rank).toBe(1);
});

test("dates and the generator", () => {
  expect(etDayStart("2026-12-18").toISOString()).toBe("2026-12-18T05:00:00.000Z");
  expect(etDayStart("2027-06-18").toISOString()).toBe("2027-06-18T04:00:00.000Z");
  expect(seedFor("2026-12-18")).toBe(seedFor("2026-12-18"));
  expect(themeForDate("2026-12-18")).toBe("standard"); // a Friday
  expect(themeForDate("2026-12-19")).toBe("wild"); // Saturday
  const names = { NYJ: "New York Jets", ARI: "Arizona Cardinals" };
  const std = suggestChallenge("2026-12-18", ["ARI"], () => 0.2, { names }); // index 2: QB in Round 1
  expect(std.theme).toBe("standard");
  expect(std.title).toBe("Cardinals: QB in Round 1");
  expect(std.story).toMatch(/Cardinals/);
  const wild = suggestChallenge("2026-12-19", ["NYJ"], () => 0.3, { names });
  expect(wild.theme).not.toBe("wild");
  expect(wild.theme).not.toBe("standard");
});
