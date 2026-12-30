import { classSlugs, draftEligible, groupKey, isFirstRound, nextSchool, nextYearRoster, withSpecialists } from "./rosterYear";

const row = (id, e, more = {}) => ({ id, n: id, pos: "QB", f: "r", e, cp: [[2024, 2026, "X"]], ...more });

test("everyone ages a year; the last season graduates", () => {
  const { players, graduates } = nextYearRoster([row("super", 1), row("senior", 2), row("junior", 3), row("soph", 4)], [{ id: "kid", n: "Kid", pos: "WR" }]);
  expect(graduates.map((r) => [r.id, r.f, r.e])).toEqual([["super", "x", 0]]);
  expect(players.map((r) => [r.id, r.e])).toEqual([["senior", 1], ["junior", 2], ["soph", 3], ["kid", 4]]);
  expect(players[3]).toMatchObject({ f: "r", signee: true, base: { id: "kid" } });
});
test("no class on file: neither aged nor graduated", () => {
  const { players, graduates } = nextYearRoster([row("guess", 1, { cp: [[null, 2026, "X"]] }), row("none", null)]);
  expect(graduates).toEqual([]);
  expect(players.map((r) => r.e)).toEqual([1, null]);
});
test("his card keeps today's facts", () => {
  const { graduates } = nextYearRoster([row("in", 1, { f: "a", o: "Ohio" })]);
  expect(graduates[0].base).toMatchObject({ f: "a", e: 1, o: "Ohio" });
});
test("first rounders go to the NFL list, last season or not", () => {
  const rows = [row("star", 2, { slug: "a-star-2027-wr" }), row("vet", 1, { slug: "a-vet-2027-qb" }), row("super", 1), row("kid", 3, { slug: "a-kid-2028-qb" })];
  expect(classSlugs(rows, 2027)).toEqual(["a-star-2027-wr", "a-vet-2027-qb"]);
  const { players, graduates, pros } = nextYearRoster(rows, [], (r) => ["star", "vet"].includes(r.id));
  expect(pros.map((r) => [r.id, r.f, r.base.f])).toEqual([["star", "n", "r"], ["vet", "n", "r"]]);
  expect([players.map((r) => r.id), graduates.map((r) => r.id)]).toEqual([["kid"], ["super"]]);
});
test("first-round grades round like the player page", () => expect([1, 3, 3.333, 3.5, 4, null].map(isFirstRound)).toEqual([true, true, true, false, false, false]));
test("draft eligible: juniors and up", () => expect([1, 2, 3, 4, null].map(draftEligible)).toEqual([true, true, true, false, false]));
test("kickers, punters and snappers share a tab", () => {
  expect(["K", "P", "LS", "QB"].map(groupKey)).toEqual(["SPC", "SPC", "SPC", "QB"]);
  expect(withSpecialists([["QB", "Q"], ["K", "Kickers"], ["P", "P"], ["LS", "L"]]).map(([k]) => k)).toEqual(["QB", "SPC"]);
});
test("next school: the rival, else the next in the conference", () => {
  const teams = { "ohio-state": { School: "Ohio State", Conference: "B" }, michigan: { School: "Michigan", Conference: "B" }, rice: { School: "Rice", Conference: "A" }, tulsa: { School: "Tulsa", Conference: "A" } };
  expect(nextSchool("ohio-state", teams)).toEqual({ slug: "michigan", rival: true });
  expect(nextSchool("tulsa", teams)).toEqual({ slug: "rice", rival: false });
});
