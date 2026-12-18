import { parseIndex, parseTable, pickTargets, lookup, searchPlayers } from "./targets";

const index = parseIndex({ rows: [
  "a|Al Pha|QB|Ohio State|al-pha|1|500|1|1|2",
  "b|Bo Bee|WR|Texas|bo-bee|5|300|6|4|8",
  "c|Cy See|DB|LSU|cy-see|7|200|7|6|9",
  "d|Di Dee|OL|Iowa|di-dee|40|20|42|38|46",
  "e|Ed Eee|LB|Rutgers|ed-eee|44||||",
].join("\n") });
const table = parseTable("c:40:7,b:5:6,d:9:43");

test("parse", () => {
  expect(index).toHaveLength(5);
  expect(index[4]).toMatchObject({ id: "e", n: 0, med: null, rank: 44 });
  expect(table.c).toEqual({ n: 40, avg: 7 });
});

test("pick-by-pick: fans' favorite in range first, each player once", () => {
  const groups = pickTargets({ held: [6, 41], table, players: index, fits: { b: 90 } });
  expect(groups[0].pick).toBe(6);
  expect(groups[0].list[0].id).toBe("c");
  expect(groups[0].list.map((p) => p.id)).not.toContain("a");
  expect(groups[1].list.map((p) => p.id)).toEqual(["d", "e"]);
});

test("lookup + search", () => {
  expect(lookup(index[0], { held: [6, 41], table })).toMatchObject({ near: null, when: "before", fan: 0 });
  expect(lookup(index[3], { held: [6, 41], table })).toMatchObject({ near: 41, fan: 9 });
  expect(searchPlayers(index, "texas wr")[0].id).toBe("b");
  expect(searchPlayers(index, "")).toEqual([]);
});

test("fillTargets: featured = each pick's top target, the rest to the list", () => {
  const { fillTargets } = require("./targets");
  const groups = pickTargets({ held: [6, 41], table, players: index });
  const out = fillTargets(groups, { have: new Set(["e"]), featuredRoom: 5, listRoom: 30 });
  expect(out.featured.map((p) => [p.id, p.day])).toEqual([["c", 1], ["d", 2]]);
  expect(out.list.map((p) => p.id)).not.toContain("c");
  expect(out.list.map((p) => p.id)).not.toContain("e");
});

test("simBlurb", () => {
  const { simBlurb } = require("./targets");
  expect(simBlurb(lookup(index[2], { held: [6, 41], table }), "Jets"))
    .toBe("Jets fans have taken him 40 times in We-Draft.com mock drafts, on average at No. 7. Across every team he usually goes Nos. 6–9 — right in range at the Jets' No. 6 pick.");
  expect(simBlurb(lookup(index[0], { held: [6, 41], table }), "Jets"))
    .toBe("Jets fans haven't taken him yet in We-Draft.com mock drafts. Across every team he usually goes Nos. 1–2 — usually gone before the Jets are on the clock.");
  expect(simBlurb(lookup(index[4], { held: [6, 41], table }), "Jets")).toMatch(/No\. 44 on the We-Draft\.com board — right in range at the Jets' No\. 41 pick/);
});
