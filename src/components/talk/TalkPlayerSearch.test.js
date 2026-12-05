import { searchPlayers } from "./TalkPlayerSearch";

const rows = [
  { i: "1", F: "Jeremiah", L: "Smith", P: "WR", S: "Ohio State", E: "2027", sl: "jeremiah-smith-2027-wr" },
  { i: "2", F: "Jordan", L: "Smith", P: "CB", S: "Alabama", E: "2026", sl: "jordan-smith-2026-cb" },
  { i: "3", F: "Marquis", L: "Buchanan", P: "WR", S: "Tulane", E: "2027", sl: "marquis-buchanan-2027-wr" },
  { i: "4", F: "Smithy", L: "Jones", P: "QB", S: "Texas", E: "2026", sl: "smithy-jones-2026-qb" },
];

test("searchPlayers: name, last name, school, position; 2+ letters", () => {
  expect(searchPlayers(rows, "j")).toEqual([]);
  expect(searchPlayers(rows, "jeremiah sm").map((r) => r.i)).toEqual(["1"]);
  expect(searchPlayers(rows, "smith").map((r) => r.i)).toEqual(["4", "1", "2"]);
  expect(searchPlayers(rows, "tulane").map((r) => r.i)).toEqual(["3"]);
  expect(searchPlayers(rows, "wr ohio").map((r) => r.i)).toEqual(["1"]);
});
