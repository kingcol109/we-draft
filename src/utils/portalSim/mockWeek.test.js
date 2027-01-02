import { editionDate, storyOf } from "./mockWeek";
import { applyMoves } from "./mockDoc";
import { assignMock } from "./fanMock";

const at = (iso) => Date.parse(iso);
test("an edition comes out Mondays at 6 Eastern, from the first Monday of the portal", () => {
  expect(editionDate(2027, at("2027-01-02T18:00:00Z"))).toBe(null);
  expect(editionDate(2027, at("2027-01-04T10:59:00Z"))).toBe(null);
  expect(editionDate(2027, at("2027-01-04T11:01:00Z"))).toBe("2027-01-04");
  expect(editionDate(2027, at("2027-01-11T04:30:00Z"))).toBe("2027-01-04"); // Sunday night
  expect(editionDate(2027, at("2027-01-13T15:00:00Z"))).toBe("2027-01-11");
});

const p = (id, s, o = {}) => ({ id, n: `P${id}`, pos: "WR", s, to: "a", ed: 1, sims: 5, ...o });
test("week 1: only the top signings", () => {
  const s = storyOf({ release: { n: 1, at: 100, prevAt: null }, players: [p("1", 3), p("2", 5)], signed: [] });
  expect(s.top.map((x) => x.id)).toEqual(["2", "1"]);
  expect(s.sections).toEqual([]);
});
test("later weeks: news sections, the one with the biggest names first, nobody twice", () => {
  const many = Array.from({ length: 10 }, (_, i) => p(`t${i}`, 6));
  const mock = {
    release: { n: 2, at: 200, prevAt: 100 },
    players: [...many, p("new3", 3, { ed: 2 }), p("new2", 2, { ed: 3 }), p("moved4", 4, { was: "b", flip: 200 }), p("old", 4)],
    signed: [{ id: "x", n: "X", pos: "QB", s: 5, to: "b", ms: 150 }, { id: "y", n: "Y", pos: "QB", s: 6, to: "b", ms: 50 }],
  };
  const s = storyOf(mock);
  expect(s.sections.map((x) => [x.key, x.rows.map((r) => r.id)])).toEqual([["signed", ["x"]], ["fresh", ["new3", "new2"]], ["moved", ["moved4"]]]);
});

const size = { a: { n: 1, pos: { QB: 1 } }, b: { n: 3, pos: { QB: 1 } } };
const odds = { 1: [["a", 60, 1], ["b", 20, 1]], 2: [["a", 50, 1], ["b", 40, 1]] };
const players = [{ id: "1", pos: "QB", stars: 5 }, { id: "2", pos: "QB", stars: 4 }];
test("one school a player, and no school past its room", () => {
  const r = assignMock({ players, odds, size, budgets: { a: 9, b: 9 } });
  expect([r[1].to, r[2].to, r[2].full]).toEqual(["a", "b", "a"]);
});
test("between editions a pick holds, whoever shows up", () => {
  const r = assignMock({ players, odds, size, budgets: { a: 9, b: 9 }, before: { 2: "a" }, hold: true });
  expect([r[2].to, r[1].to]).toEqual(["a", "b"]);
});
test("a real commitment leaves the board and is marked", () => {
  const m = applyMoves({ players: [p("1", 4), p("2", 4)], done: [] }, (id) => (id === "1" ? { st: "c", to: "b", ms: 5 } : null));
  expect(m.players.map((x) => x.id)).toEqual(["2"]);
  expect(m.done[0]).toMatchObject({ id: "1", pick: "a", to: "b", hit: 0 });
});
