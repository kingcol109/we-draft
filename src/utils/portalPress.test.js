import { buildPortalPress, countsOf, nationalQuotes, packPress, unpackPress, classOf, mostText, pressRanks, productionOf, rankText, rankTeams, roomQuotes, teamPortalQuotes } from "./portalPress";

const pl = (n, pos, x = {}) => ({ id: n, n, pos, s: 3, e: 2, role: "starter", f: "r", cp: [[2024, 2026, "X"]], ...x });
const teams = [
  { slug: "a", school: "A", season: 2027, needs: { K: 3, P: 2, QB: 2.5, OL: 1 }, signees: [{ id: "s", n: "Sig Nee", pos: "QB", rs: 4 }],
    roster: [pl("q1", "QB", { s: 5, sl: "3000 pass yds, 20 TD, 5 INT" }), pl("q2", "QB", { f: "p", s: 4, sl: "1,000 pass yds, 2 TD, 1 INT" }), pl("w", "QB", { e: 1, cp: [[null, 2026, "A"]] })] },
  { slug: "b", school: "B", season: 2027, needs: {}, signees: [], roster: [pl("q3", "QB", { s: 3 }), pl("q4", "QB", { f: "a", o: "C" })] },
  { slug: "c", school: "C", season: 2027, needs: {}, signees: [], roster: [pl("q5", "QB", { s: 2 })] },
];
const board = [{ id: "q2", from: "A", st: "u" }, { id: "zz", from: "A", st: "u", pos: "OL", s: 2 }, { id: "yy", from: "A", st: "u", x: 1 }, { id: "ww", from: "C", st: "w", to: "C" }];
const press = buildPortalPress(teams, board);
const conf = { a: "ACC", b: "ACC", c: "Independent" };

test("counts: the unmatched portal entries count once, unrated and withdrawn ones don't", () => {
  expect([press.teams.a.out, press.teams.b.in, press.teams.c.out]).toEqual([2, 1, 0]);
  expect(press.teams.a.op).toEqual({ QB: 1, OL: 1 });
});
test("a player with no first season on file is in the room, in no class", () => {
  expect(classOf(teams[0].roster[2])).toBeNull();
  expect(press.teams.a.rooms.QB).toMatchObject({ n: 3, hs: 1, u: 1, c: [0, 1, 0, 0], bc: 1, r: 2, p: [3000, 4000] });
});
test("the counts add up, for a team and a position", () => {
  expect(countsOf(press.teams.a)).toEqual({ now: 3, back: 2, was: 4, gone: 2, kept: 0.5, out: 2, nfl: 0, elig: 0, in: 0, hs: 1, net: -2 });
  expect(countsOf(press.teams.a, "QB")).toMatchObject({ now: 3, back: 2, was: 3, gone: 1, out: 1, hs: 1 });
  expect(countsOf(press.teams.b, "QB")).toMatchObject({ now: 2, back: 1, in: 1, net: 1 });
  Object.values(press.teams).forEach((t) => ["", "QB", "OL"].forEach((pos) => { const c = countsOf(t, pos); expect(c.now).toBe(c.back + c.in + c.hs); }));
});
test("a doc saved before the counts has none", () => expect(countsOf({ out: 3, in: 1, rooms: { QB: { n: 4 } } }, "QB")).toBeNull());
test("stat lines", () => {
  expect(productionOf("RB", "391 rush yds, 7 TD · 296 pass yds, 1 TD, 4 INT")).toBe(391);
  expect(productionOf("WR", "9 rec, 1,188 yds, 2 TD")).toBe(1188);
  expect(productionOf("DL", "10 tkl, 2.5 TFL, 0 sk")).toBe(2.5);
});
test("ranks and their words, ties and independents", () => {
  const r = pressRanks(press, conf);
  expect(rankText(r.of.QB.now.a)).toBe("No. 1 in the ACC and No. 1 nationally");
  expect(rankText(r.of.QB.now.c)).toBe("No. 3 nationally");
  expect(mostText(r.of.all.out.a)).toBe("the most in the ACC and the most in the country");
  expect(mostText(rankTeams(press, conf, () => 1).b)).toBe("tied for the most in the ACC and tied for the most in the country");
});
test("averages, by conference and the country", () => {
  const r = pressRanks(press, conf).of.QB.now.a;
  expect([r.confAvg, r.natAvg]).toEqual([2.5, 2]);
});
test("every quote names We-Draft.com exactly once, carries a link and never judges a room", () => {
  const r = pressRanks(press, conf);
  const all = Object.keys(press.teams).flatMap((s) => [...teamPortalQuotes(press, r, s, Date.now()), ...["QB", "RB"].flatMap((p) => roomQuotes(press, r, s, p, Date.now(), teams.find((t) => t.slug === s).roster, []))]).concat(nationalQuotes(press, r, Date.now()));
  expect(all.length).toBeGreaterThan(10);
  all.forEach(([, text, link]) => { expect(text.split("We-Draft.com").length).toBe(2); expect(link).toMatch(/^https:\/\/we-draft\.com\/portal/); expect(text).not.toMatch(/undefined|NaN|\bnull\b/); expect(text).not.toMatch(/strongest|weakest|best|thin|question|needs?\b|rated|rank/i); });
});
test("a hand-entered move nobody else has counts once", () => {
  const t = teams[0];
  const onRoster = (t.roster || []).find((r) => r.f === "p" || r.f === "t" || r.f === "r") || t.roster[0];
  const p = buildPortalPress(teams, [], { a: { n: "New Guy", pos: "DB", from: t.school, st: "u" }, b: { pid: String(onRoster.id), pos: onRoster.pos, from: t.school, st: "u" } });
  const before = buildPortalPress(teams, []);
  expect(p.teams[t.slug].out).toBe(before.teams[t.slug].out + 1);
});
test("the saved doc unpacks to what was packed", () => {
  const p = buildPortalPress(teams, []);
  expect(unpackPress({ ...packPress(p), builtAt: 1 })).toEqual({ ...p, builtAt: 1 });
  expect(Object.keys(packPress(p))).toEqual(["season", "json"]);
});
