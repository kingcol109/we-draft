import { parsePortalList } from "./portalPaste";

const teams = ["Alabama", "Texas", "Texas Tech", "Akron", "Miami", "Miami (OH)", "Ohio State"].map((school) => ({ school, slug: school.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "") }));
const players = [["1", "John Smith Jr.", "WR", "alabama"], ["2", "John Smith", "QB", "akron"], ["3", "D'Andre O'Neal", "DB", "texas"], ["4", "Jaron-Keawe Sagapolutele", "QB", "ohio-state"], ["5", "Mike Jones", "OL", "miami-oh"]]
  .map(([id, name, pos, team]) => ({ id, name, pos, team }));
const run = (t) => parsePortalList(t, { players, teams });
const brief = (r) => r.found.map((x) => [x.players.map((p) => p.id).join("|"), x.st, x.to]);

test("bullets, punctuation and suffixes", () => {
  expect(brief(run("1. D’Andre O’Neal, CB, Texas\n• Jaron-Keawe Sagapolutele (QB)"))).toEqual([["3", "u", ""], ["4", "u", ""]]);
});
test("the school, the heading or the position settles a shared name", () => {
  expect(brief(run("John Smith, Akron"))).toEqual([["2", "u", ""]]);
  expect(brief(run("Alabama:\nJohn Smith"))).toEqual([["1", "u", ""]]);
  expect(brief(run("QB John Smith"))).toEqual([["2", "u", ""]]);
  expect(brief(run("John Smith"))).toEqual([["1|2", "u", ""]]);
});
test("commitments and withdrawals", () => {
  expect(brief(run("Alabama WR John Smith has committed to Texas Tech"))).toEqual([["1", "c", "texas-tech"]]);
  expect(brief(run("D'Andre O'Neal → Miami (OH)"))).toEqual([["3", "c", "miami-oh"]]);
  expect(brief(run("Mike Jones is withdrawing from the portal"))).toEqual([["5", "w", ""]]);
  expect(brief(run("John Smith commits to Texas from Akron"))).toEqual([["2", "c", "texas"]]);
});
test("several on a line, each with his own news", () => {
  expect(brief(run("Mike Jones, D'Andre O'Neal committed to Alabama"))).toEqual([["5", "u", ""], ["3", "c", "alabama"]]);
});
test("somebody not on a roster comes back to add by hand", () => {
  expect(run("Zed Nobody, LB, Akron\n\nLast updated today").unknown).toMatchObject([{ name: "Zed Nobody", pos: "LB", from: "akron", st: "u" }]);
});
