import { dynastyRankings, dynastyValue, pprPoints, mockGrade, moveId, matchPositions, recruitGrade, classOf, rankingsOf } from "./rankings";
import stats from "./stats.json";

const p = (id, pos, grade, cr) => ({ id, pos, grade, cr });

test("position weights move a quarterback between formats", () => {
  const list = [p("wr1", "WR", 1, 1), p("qb", "QB", 2.1, 9), p("wr2", "WR", 3, 20), p("rb", "RB", 3.6, 50), p("ot", "OL", 1, 2)];
  const ids = (format) => dynastyRankings(list, { format }).ranked.map((x) => x.id);
  expect(ids("sf")).toEqual(["wr1", "qb", "wr2", "rb"]);
  expect(ids("1qb")).toEqual(["wr1", "wr2", "rb", "qb"]);
});

test("an elite quarterback can still be second in 1QB", () => {
  const { ranked } = dynastyRankings([p("wr", "WR", 1, 1), p("qb", "QB", 1, 2), p("wr2", "WR", 3, 5)], { format: "1qb" });
  expect(ranked.map((x) => x.id)).toEqual(["wr", "qb", "wr2"]);
});

test("ties go to the better class rank; ungraded players are left out unless a grade is implied", () => {
  const list = [p("b", "WR", 3, 30), p("a", "WR", 3, 20), p("m", "QB", null, 50), p("u", "RB", null, 40)];
  const plain = dynastyRankings(list);
  expect(plain.ranked.map((x) => [x.id, x.rank, x.posRank])).toEqual([["a", 1, 1], ["b", 2, 2]]);
  expect(plain.unranked.map((x) => x.id)).toEqual(["u", "m"]);
  const mocked = dynastyRankings(list.map((x) => (x.id === "m" ? { ...x, implied: mockGrade(1) } : x)));
  expect(mocked.ranked[0]).toMatchObject({ id: "m", value: dynastyValue(mockGrade(1), "QB", "sf") });
  expect(mocked.unranked.map((x) => x.id)).toEqual(["u"]);
});

test("PPR points", () => {
  expect(pprPoints({ rec: 94, cy: 1572, ctd: 20, ry: 7, ra: 2 })).toBe(372);
  expect(pprPoints({ py: 2500, ptd: 20, int: 5 })).toBe(170);
  expect(pprPoints(null)).toBeNull();
  expect(Object.keys(stats.players).length).toBeGreaterThan(300);
});

test("a hand-ranked order replaces the formula's", () => {
  const list = [p("a", "WR", 1, 1), p("b", "WR", 2, 2), p("c", "RB", 3, 3), p("d", "WR", 4, 4), p("u", "TE", null, 9), p("v", "TE", null, 8)];
  // c first, the ungraded u ranked, someone gone from the class, b graded since.
  const { ranked, unranked } = dynastyRankings(list, { order: ["c", "gone", "a", "u", "d"] });
  expect(ranked.map((x) => [x.id, x.rank, x.posRank])).toEqual([["c", 1, 1], ["a", 2, 1], ["b", 3, 2], ["u", 4, 1], ["d", 5, 3]]);
  expect(ranked.filter((x) => x.isNew).map((x) => x.id)).toEqual(["b"]);
  expect(unranked.map((x) => x.id)).toEqual(["v"]);
});

test("moving a player and copying position orders", () => {
  expect(moveId(["a", "b", "c", "d"], "d", 1)).toEqual(["a", "d", "b", "c"]);
  expect(moveId(["a", "b", "c", "d"], "a", 2)).toEqual(["b", "c", "a", "d"]);
  expect(moveId(["a", "b"], "a", 50)).toEqual(["b", "a"]);
  // Q spots stay put; the W spots follow the other list.
  expect(matchPositions(["w1", "w2", "q1", "w3"], ["q1", "w3", "w1"], (id) => id[0])).toEqual(["w3", "w1", "q1", "w2"]);
});

test("a class's list is the devy list without the other classes", () => {
  const y = (year, x) => ({ ...x, year });
  const players = [y("2028", p("a1", "WR", 1, 1)), y("2028", p("a2", "WR", 3, 2)), y("2028", p("au", "TE", null, 3)), y("2029", p("b1", "WR", 1, 1)), y("2030", { ...p("c1", "WR", null, 1), implied: recruitGrade(1) })];
  const data = { players, hand: { "1qb": ["a2", "c1", "b1", "a1"] } };
  // Formula: a tie goes to the nearer class.
  expect(rankingsOf(data, "sf").ranked.map((x) => x.id)).toEqual(["a1", "b1", "c1", "a2"]);
  // Hand-ranked: every class follows.
  const devy = rankingsOf(data, "1qb");
  expect(devy.ranked.map((x) => x.id)).toEqual(["a2", "c1", "b1", "a1"]);
  const c28 = classOf(devy, "2028");
  expect(c28.ranked.map((x) => [x.id, x.rank, x.posRank, x.devyRank])).toEqual([["a2", 1, 1, 1], ["a1", 2, 2, 4]]);
  expect(c28.unranked.map((x) => x.id)).toEqual(["au"]);
  expect(rankingsOf(data, "1qb", null).ranked[0].id).toBe("a1");
});
