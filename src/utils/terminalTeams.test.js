import {
  confLabel, teamsFromSchools, conferencesOf, searchTeams, classOf, groupOfPos, groupOfRow, productionOf,
  buildOutlook, heuristicOpening, openingOf, teamGames, recordOf, darkLogo, eligLeft, outOfElig, liveFates, withLive,
} from "./terminalTeams";

test("teams: only schools with a CFBD id, conference by division, dark logo first", () => {
  const teams = teamsFromSchools([
    { School: "Ohio State", CFBDTeamId: 194, Division: "FBS", Conference: "Big 10", LogoDark: "d.png", Logo1: "l.png" },
    { School: "Notre Dame", CFBDTeamId: 87, Division: "FBS", Conference: "" , LogoBlack: "b.png" },
    { School: "Robert Morris", CFBDTeamId: 2523, Division: "FCS", Conference: "" },
    { School: "Nowhere", Division: "FBS", Conference: "SEC" },
  ]);
  expect(teams.map((t) => t.school)).toEqual(["Notre Dame", "Ohio State", "Robert Morris"]);
  expect(teams[0].conf).toBe("Independent");
  expect(teams[0].logo).toBe("b.png");
  expect(teams[1].logo).toBe("d.png");
  expect(teams[2].conf).toBe("FCS");
  expect(conferencesOf(teams)).toEqual(["Big 10", "Independent", "FCS"]);
  expect(searchTeams(teams, "ohio").map((t) => t.school)).toEqual(["Ohio State"]);
  expect(searchTeams(teams, "", "FCS").map((t) => t.school)).toEqual(["Robert Morris"]);
  expect(confLabel({ Division: "D2", Conference: "Gulf South" })).toBe("D2");
  expect(darkLogo({ Logo1: "x" })).toBe("x");
});

test("class years and position groups", () => {
  expect(classOf(1)).toBe("FR");
  expect(classOf(2026)).toBe("FR");
  expect(classOf(4)).toBe("SR");
  expect(classOf(5)).toBe("GR");
  expect(classOf(undefined)).toBe("");
  expect(groupOfPos("CB")).toBe("DB");
  expect(groupOfPos("DE")).toBe("EDGE");
  expect(groupOfPos("PK")).toBe("ST");
  expect(groupOfPos("XYZ")).toBe("ATH");
  expect(groupOfRow({ pos: "DL" }, { pos: "EDGE" })).toBe("EDGE");
  expect(productionOf("WR", { receiving: { YDS: 500, TD: 5 } })).toBe(600);
  expect(productionOf("OL", { receiving: { YDS: 5 } })).toBe(0);
});

const rows = [
  { id: "1", first: "A", last: "Senior", pos: "WR", yr: 5, s: { receiving: { YDS: 800, TD: 0 } } },
  { id: "4", first: "D", last: "Fourth", pos: "TE", yr: 4, rc: 2023 },
  { id: "2", first: "B", last: "Young", pos: "WR", yr: 2, s: { receiving: { YDS: 200, TD: 0 } } },
  { id: "3", first: "C", last: "Edge", pos: "DL", yr: 3 },
];

test("outlook from the portal doc: fates, starters, production, arrivals, sim need", () => {
  const portal = {
    roster: [
      { id: "1", pos: "WR", f: "x", role: "starter" },
      { id: "2", pos: "WR", f: "r", role: "starter" },
      { id: "3", pos: "EDGE", f: "p", role: "rotation" },
      { id: "9", n: "New Guy", pos: "WR", f: "a", o: "Elsewhere" },
      { id: "8", n: "Gone", pos: "WR", f: "t", o: "Rival", role: "reserve" },
    ],
    signees: [{ id: "s1", n: "Kid", pos: "CB" }],
    needs: { WR: 2.5, EDGE: 1, DB: 0 },
    wants: [{ pos: "WR", kind: "upgrade", sub: "" }],
  };
  const o = buildOutlook(rows, portal);
  const wr = o.find((g) => g.group === "WR");
  expect(wr.total).toBe(3); // two on the roster + the transfer CFBD dropped
  expect(wr.leaving).toEqual({ x: 1, n: 0, p: 0, t: 1, all: 2 });
  expect(wr.starters).toBe(2);
  expect(wr.startersBack).toBe(1);
  expect(wr.prodShareBack).toBeCloseTo(0.2);
  expect(wr.arrivals.map((a) => a.n)).toEqual(["New Guy"]);
  expect(wr.need).toBe(2.5);
  expect(wr.needSource).toBe("sim");
  expect(wr.wants).toHaveLength(1);
  const edge = o.find((g) => g.group === "EDGE");
  expect(edge.leaving.p).toBe(1);
  expect(o.find((g) => g.group === "DB").signees).toHaveLength(1);
  expect(o.find((g) => g.group === "DL")).toBeUndefined();
});

test("eligibility: five seasons", () => {
  expect(eligLeft({ yr: 4, rc: 2023 })).toBe(1); // a 4th-year with a season left
  expect(eligLeft({ yr: 4, rc: 2022 })).toBe(0); // redshirt CFBD still calls a senior: his 5th season
  expect(eligLeft({ yr: 5 })).toBe(0);
  expect(eligLeft({ yr: 2026 })).toBe(4); // this year's freshman
  expect(eligLeft({ yr: 1 })).toBe(4);
  expect(eligLeft({})).toBeNull();
  expect(outOfElig({ yr: 4 })).toBe(false);
});

test("live portal: by CFBD id, by name + school, We-Draft players; withdrew / committed", () => {
  const roster = [
    { id: "10", first: "Martel", last: "Hight", slug: "" },
    { id: "11", first: "Sam", last: "Jones Jr.", slug: "" },
    { id: "12", first: "Pat", last: "Wd", slug: "pat-wd-2027-qb" },
    { id: "13", first: "Lee", last: "Back" },
  ];
  const live = liveFates(roster, "Vanderbilt", {
    manual: { a: { pid: "10", n: "Martel Hight", from: "Vanderbilt", st: "u" }, b: { pid: "13", n: "Lee Back", from: "Vanderbilt", st: "w" } },
    board: [{ id: "", n: "Sam Jones", from: "Vanderbilt", to: "Texas", st: "c" }, { id: "", n: "Sam Jones", from: "Rice", st: "u" }],
    wdInPortal: [{ Slug: "pat-wd-2027-qb", PortalOriginalSchool: "Vanderbilt" }, { Slug: "x", First: "Lee", Last: "Back", School: "Ohio State" }],
  });
  expect(live.get("10")).toEqual({ f: "p", o: "" });
  expect(live.get("11")).toEqual({ f: "t", o: "Texas" });
  expect(live.get("12").f).toBe("p");
  expect(live.get("13").f).toBe("r");
  expect(withLive("r", { f: "p" })).toBe("p");
  expect(withLive("x", { f: "p" })).toBe("x");
  expect(withLive("p", { f: "r" })).toBe("r");
  const o = buildOutlook([{ id: "10", pos: "DB", yr: 2 }], null, live);
  expect(o.find((g) => g.group === "DB").leaving.p).toBe(1);
});

test("outlook without a portal doc: out-of-eligibility players count as leaving, heuristic need", () => {
  const o = buildOutlook(rows, null);
  const wr = o.find((g) => g.group === "WR");
  expect(wr.seniors).toBe(1);
  expect(wr.leaving.all).toBe(1);
  expect(wr.needSource).toBe("roster");
  expect(wr.need).toBe(3); // 80% of production leaving
  expect(o.find((g) => g.group === "DL").total).toBe(1);
  expect(heuristicOpening({ prodLeaving: 0.1, returning: 14, group: "DB" })).toBe(0);
  expect(heuristicOpening({ prodLeaving: 0.1, returning: 5, group: "DB" })).toBe(2);
  expect(openingOf(2.6)[1]).toBe("Thin");
  expect(openingOf(0.2)[1]).toBe("Deep");
});

test("games and record", () => {
  const docs = [
    { id: "g2", Home: "Ohio State", Away: "Michigan", HomeScore: 45, AwayScore: 0, Date: "2026-11-28" },
    { id: "g1", Home: "Oregon", Away: "Ohio State", HomeScore: 41, AwayScore: 28, Date: "2026-11-07", HomeRank: 3 },
    { id: "g2", Home: "Ohio State", Away: "Michigan", HomeScore: 45, AwayScore: 0, Date: "2026-11-28" },
    { id: "g3", Home: "Ohio State", Away: "Indiana", Date: "2026-12-05" },
  ];
  const games = teamGames(docs, "Ohio State");
  expect(games.map((g) => g.id)).toEqual(["g1", "g2", "g3"]);
  expect(games[0]).toMatchObject({ opponent: "Oregon", home: false, result: "L", pts: 28, opp: 41, oppRank: 3 });
  expect(games[2].result).toBe("");
  expect(recordOf(games)).toBe("1-1");
  expect(recordOf([])).toBe("");
});
