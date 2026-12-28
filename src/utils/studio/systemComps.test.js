import { rankSystemComps, compOf, teamAbbr } from "./systemComps";

jest.mock("../../firebase", () => ({ db: {} }));
jest.mock("../../components/MarginAds", () => ({
  NFL_TEAM_ABBRS: ["ATL", "NYJ", "LV"],
  teamNameFromAbbr: (a) => ({ ATL: "Atlanta Falcons", NYJ: "New York Jets", LV: "Las Vegas Raiders" }[a]),
}));

const rec = (i, x = {}) => ({ id: `r${i}`, Position: "WR", Year: "2020", Round: "2", Pick: "40", First: "Guy", Last: `N${i}`, School: "Ohio State", "NFL Team": "Atlanta Falcons",
  Height: String(70 + (i % 6)), Weight: String(185 + i * 3), Strengths: ["Hands"], Weaknesses: ["Press"], ...x });
const pool = [...Array(12)].map((_, i) => rec(i));
const him = { id: "p", Position: "WR", Eligible: "2027", Height: "73", Weight: "194" };

test("team names become the graphics' abbreviations", () => {
  expect(teamAbbr("New York Jets")).toBe("NYJ");
  expect(teamAbbr("Oakland Raiders")).toBe("LV");
  expect(teamAbbr("ATL")).toBe("ATL");
  expect(compOf(pool[0])).toEqual({ name: "Guy N0", year: 2020, round: 2, pick: 40, team: "ATL", pos: "WR", school: "Ohio State" });
});

test("closest first, only graded players from classes before his", () => {
  const { top, all } = rankSystemComps(him, [], [...pool, rec(20, { Year: "2027" }), rec(21, { Strengths: [], Weaknesses: [] })]);
  expect(top[0].comp.name).toBe("Guy N3");
  expect(all).toHaveLength(12);
  expect(top.every((x, i) => !i || x.match <= top[i - 1].match)).toBe(true);
});

test("select-only players can be searched but aren't suggested; a hand-picked Select leads", () => {
  const only = rec(3, { id: "so", Last: "Only", SelectOnly: true });
  const r = rankSystemComps(him, [], [...pool, only]);
  expect(r.top.some((x) => x.comp.name === "Guy Only")).toBe(false);
  expect(r.all.some((x) => x.comp.name === "Guy Only")).toBe(true);
  const s = rankSystemComps(him, [], pool, { Player: "Julio Jones", Year: "2011", Round: "1", Pick: "6", "NFL Team": "Atlanta Falcons" });
  expect(s.top[0]).toMatchObject({ select: true, comp: { name: "Julio Jones", team: "ATL", pos: "WR" } });
  expect(s.top.length).toBeLessThanOrEqual(8);
});
