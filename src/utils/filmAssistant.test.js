jest.mock("../firebase", () => ({ db: {} }));
jest.mock("firebase/firestore", () => ({ doc: () => ({}), getDoc: () => Promise.resolve({ exists: () => false }) }));

/* eslint-disable import/first */
import { appendNote, boxFromSummary, boxLine, buildPeople, findPerson, gamesFromSchedule, gradeFromWords, parseCommand } from "./filmAssistant";

const people = [
  { key: "wd1", cfbd: "1", name: "Gunner Stockton", first: "Gunner", last: "Stockton", pos: "QB", jersey: "14", team: "Georgia" },
  { key: "cfbd-2", cfbd: "2", name: "Zion Turner", first: "Zion", last: "Turner", pos: "QB", jersey: "1", team: "Marshall" },
  { key: "cfbd-3", cfbd: "3", name: "Colbie Young", first: "Colbie", last: "Young", pos: "WR", jersey: "1", team: "Georgia" },
  { key: "wd4", cfbd: "4", name: "CJ Allen", first: "CJ", last: "Allen", pos: "LB", jersey: "53", team: "Georgia" },
];
const traitsOf = () => ["Ball Skills", "Arm Strength", "Pocket Presence"];

test("grades from speech", () => {
  expect(gradeFromWords("second round")).toBe("Second Round");
  expect(gradeFromWords("late first")).toBe("Late First Round");
  expect(gradeFromWords("he's a 4th rounder")).toBe("Fourth Round");
  expect(gradeFromWords("undrafted")).toBe("UDFA");
  expect(gradeFromWords("great play")).toBeNull();
});

test("finds people by name and number", () => {
  expect(findPerson(["stockton"], people).key).toBe("wd1");
  expect(findPerson(["number", "53"], people).key).toBe("wd4");
  expect(findPerson(["1"], people).options).toEqual(["cfbd-2", "cfbd-3"]);
  expect(findPerson(["1", "georgia"], people).key).toBe("cfbd-3");
  expect(findPerson(["1"], people, ["cfbd-3"]).key).toBe("cfbd-3");
  const twins = [...people, { key: "x", name: "Mike Allen", first: "Mike", last: "Allen", jersey: "9", team: "Marshall" }];
  expect(findPerson(["allen"], twins).options).toEqual(expect.arrayContaining(["wd4", "x"]));
});

test("commands", () => {
  const o = { traitsOf, featured: ["wd1"] };
  expect(parseCommand("note Stockton great throw on the run", people, o)).toMatchObject({ kind: "note", key: "wd1", text: "great throw on the run" });
  expect(parseCommand("Stockton note sailed the slant", people, o)).toMatchObject({ kind: "note", key: "wd1", text: "sailed the slant" });
  expect(parseCommand("grade Allen second round", people, o)).toMatchObject({ kind: "grade", key: "wd4", grade: "Second Round" });
  expect(parseCommand("Allen third round", people, o)).toMatchObject({ kind: "grade", key: "wd4", grade: "Third Round" });
  expect(parseCommand("strength pocket presence", people, o)).toMatchObject({ kind: "strength", key: "wd1", trait: "Pocket Presence" });
  expect(parseCommand("Allen weakness ball skills", people, o)).toMatchObject({ kind: "weakness", key: "wd4", trait: "Ball Skills" });
  expect(parseCommand("feature number 53", people, o)).toMatchObject({ kind: "feature", key: "wd4" });
  expect(parseCommand("how did Stockton do", people, o)).toMatchObject({ kind: "stats", key: "wd1", scope: "game" });
  expect(parseCommand("Allen season stats", people, o)).toMatchObject({ kind: "stats", key: "wd4", scope: "season" });
  expect(parseCommand("career stats for Colbie Young", people, o)).toMatchObject({ kind: "stats", key: "cfbd-3", scope: "career" });
  expect(parseCommand("Stockton great", people, o)).toMatchObject({ kind: "tag", key: "wd1", tag: "Great" });
  expect(parseCommand("Turner", people, o)).toMatchObject({ kind: "open", key: "cfbd-2" });
  expect(parseCommand("end of game", people, o).kind).toBe("review");
  expect(parseCommand("Allen fills the gap fast", people, o)).toMatchObject({ kind: "note", key: "wd4", text: "fills the gap fast" });
});

test("ESPN schedule and box score", () => {
  const sched = { events: [{ id: "9", date: "2025-08-30T19:30Z", week: { number: 1, text: "Week 1" }, season: { year: 2025 }, competitions: [{ competitors: [
    { homeAway: "home", score: { displayValue: "45" }, winner: true, team: { id: "61", displayName: "Georgia Bulldogs", logos: [{ rel: ["full", "default"], href: "l" }, { rel: ["full", "dark"], href: "d" }] } },
    { homeAway: "away", score: { displayValue: "7" }, team: { id: "276", displayName: "Marshall" } },
  ] }] }] };
  const [g] = gamesFromSchedule(sched);
  expect(g.teams.map((t) => t.id)).toEqual(["276", "61"]); // away first
  expect(g.teams[1].logo).toBe("d");
  const box = boxFromSummary({ boxscore: { players: [{ team: { id: "61" }, statistics: [
    { name: "passing", labels: ["C/ATT", "YDS", "AVG", "TD", "INT"], athletes: [{ athlete: { id: "1", displayName: "Gunner Stockton", jersey: "14" }, stats: ["20/28", "245", "8.8", "2", "0"] }] },
    { name: "rushing", labels: ["CAR", "YDS", "AVG", "TD"], athletes: [{ athlete: { id: "1", displayName: "Gunner Stockton", jersey: "14" }, stats: ["6", "31", "5.2", "0"] }, { athlete: { id: "77", displayName: "Walk On", jersey: "40" }, stats: ["1", "3", "3", "0"] }] },
  ] }] } });
  expect(boxLine(box.players.get("1"))).toBe("20/28, 245 yds, 2 TD · 6 car, 31 yds");
  expect(buildPeople(g, {}, box, (r) => `cfbd-${r.id}`).every((p) => p.jersey === null)).toBe(true); // 2025: box players, no numbers
  const ppl = buildPeople({ ...g, season: 2026 }, { 61: { players: [{ id: 1, first: "Gunner", last: "Stockton", pos: "QB", no: 12 }] } }, box, (r) => `cfbd-${r.id}`);
  expect(ppl.find((p) => p.cfbd === "1").jersey).toBe("14"); // the game's number wins
  expect(ppl.find((p) => p.cfbd === "77")).toMatchObject({ name: "Walk On", jersey: "40", teamId: "61" });
});

test("appendNote", () => {
  expect(appendNote("", "one")).toBe("one");
  expect(appendNote("one", "two")).toBe("one\ntwo");
});
