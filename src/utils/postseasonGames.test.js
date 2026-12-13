import { cfbSeason, playedLateGames } from "./postseasonGames";

const rows = [
  { id: 1, w: 14, t: "r", d: "2026-12-05T21:00:00.000Z", h: "Georgia", a: "Texas", hp: 34, ap: 17, n: true },
  { id: 2, w: 1, t: "p", d: "2026-12-19T21:00:00.000Z", h: "Texas", a: "Boise State", hp: null, ap: null, n: false },
  { id: 3, w: 1, t: "p", d: "2026-12-25T21:00:00.000Z", h: "UNLV", a: "Hawai'i", hp: 20, ap: 24, n: true },
  { id: 4, w: 14, t: "r", d: "2026-12-05T21:00:00.000Z", h: "Texas", a: "Rice", hp: 40, ap: 3, n: false },
];

test("his played late games: title game in, unplayed bowl out, our-schedule games skipped", () => {
  const g = playedLateGames(rows, "Texas", new Set([4]));
  expect(g.map((x) => [x.id, x.opponent, x.pts, x.opp, x.home])).toEqual([["1", "Georgia", 17, 34, false]]);
});

test("CFBD spellings match our school names", () => {
  expect(playedLateGames(rows, "Hawaii").map((x) => [x.opponent, x.postseason])).toEqual([["UNLV", true]]);
});

test("season rolls in August", () => {
  expect(cfbSeason(new Date("2027-01-10"))).toBe(2026);
  expect(cfbSeason(new Date("2026-12-13"))).toBe(2026);
  expect(cfbSeason(new Date("2027-08-20"))).toBe(2027);
});
