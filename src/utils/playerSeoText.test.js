import { buildPlayerTitle, buildPlayerSummary } from "./playerSeoText";

const curtis = { name: "Jared Curtis", school: "Vanderbilt", position: "QB", classYear: "2029", height: `6'3"`, weight: 230 };

test("title: name, year, school and position", () => {
  expect(buildPlayerTitle({ name: "Julian Armella", school: "UCLA", position: "OL", classYear: "2029" }))
    .toBe("Julian Armella Scouting Report: 2029 NFL Draft, UCLA OL");
});

test("title: drops the school, then the position, to fit", () => {
  expect(buildPlayerTitle({ ...curtis, name: "Nicholas Rodriguez", school: "Southern Mississippi" }))
    .toBe("Nicholas Rodriguez Scouting Report: 2029 NFL Draft, QB");
  expect(buildPlayerTitle({ ...curtis, name: "Christopherson Featherstonehaugh" }))
    .toBe("Christopherson Featherstonehaugh Scouting Report: 2029 NFL Draft");
  expect(buildPlayerTitle({ name: "Sam Lee" })).toBe("Sam Lee Scouting Report: NFL Draft");
});

test("title: 2027 and 2028 lead with NFL Draft and projection", () => {
  expect(buildPlayerTitle({ name: "Trinidad Chambliss", school: "Ole Miss", position: "QB", classYear: "2027" }))
    .toBe("Trinidad Chambliss NFL Draft 2027: Projection & Scouting Report");
  expect(buildPlayerTitle({ name: "Jaron-Keawe Sagapolutele", position: "QB", classYear: "2028" }))
    .toBe("Jaron-Keawe Sagapolutele NFL Draft 2028: Projection");
});

test("summary: the community grade as a projection, 2027 and 2028 only", () => {
  const p = { name: "Trinidad Chambliss", school: "Ole Miss", position: "QB", classYear: "2027", communityGrade: "Late First Round" };
  const line = "Trinidad Chambliss' NFL Draft projection is Late First Round, based on We-Draft.com community grades.";
  expect(buildPlayerSummary(p)).toContain(line);
  expect(buildPlayerSummary({ ...p, communityGrade: "" })).not.toContain("projection");
  expect(buildPlayerSummary({ ...p, communityGrade: "Watchlist" })).not.toContain("projection");
  expect(buildPlayerSummary({ ...p, past: true })).toContain("The We-Draft.com community grade is Late First Round.");
  expect(buildPlayerSummary({ ...p, classYear: "2029" })).toContain("The We-Draft.com community grade is Late First Round.");
});

test("summary: a prospect with a mock pick", () => {
  expect(buildPlayerSummary({ ...curtis, mock: { overall: 6, teamName: "Indianapolis Colts" } }))
    .toBe(`Jared Curtis is a 6'3", 230-pound quarterback at Vanderbilt in the 2029 NFL Draft class. We-Draft.com's latest weekly mock has him going No. 6 to the Indianapolis Colts.`);
});

test("summary: portal, drafted, undrafted past class, missing facts", () => {
  expect(buildPlayerSummary({ ...curtis, inPortal: true })).toContain("quarterback in the 2029 NFL Draft class, in the transfer portal from Vanderbilt.");
  expect(buildPlayerSummary({ ...curtis, classYear: "2026", past: true, drafted: { round: 1, pick: 3, teamName: "New York Jets" } }))
    .toBe(`Jared Curtis is a 6'3", 230-pound quarterback from Vanderbilt. The New York Jets took him in round 1, No. 3 overall, in the 2026 NFL Draft.`);
  expect(buildPlayerSummary({ ...curtis, classYear: "2026", past: true })).toContain("is a 6'3\", 230-pound quarterback from Vanderbilt who was in the 2026 NFL Draft class.");
  expect(buildPlayerSummary({ name: "Sam Lee", position: "OL", communityGrade: "Watchlist" })).toBe("Sam Lee is an offensive lineman.");
  expect(buildPlayerSummary({ name: "Sam Lee" })).toBe("");
});
