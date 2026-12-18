import { buildFanPull, unpackFanPull, SURGE_MIN_WEEK } from "./insights";
import { buildTeamBoards, fanSpots } from "./engine";

const NOW = Date.parse("2026-12-18T17:00:00Z");
const OLD = "2026-11-01";
const NEW = "2026-12-17";
// Pick 5: everyone takes "a" there — the NYJ fans included — except NYJ fans
// also love "b" (a 40th-ranked guy) at 5; "s" surges league-wide this week.
const picks = [
  { year: "2027", team: "NYJ", day: OLD, p: { "5_a": 20, "5_b": 15 } },
  { year: "2027", team: "CLE", day: OLD, p: { "5_a": 40, "6_c": 30, "40_s": 2 } },
  { year: "2027", team: "CLE", day: NEW, p: { "6_c": 10, "30_s": SURGE_MIN_WEEK + 8 } },
];

test("team pull reads the slot, not the pick number", () => {
  const doc = buildFanPull(picks, 2027, NOW);
  const fan = unpackFanPull(doc);
  expect(fan.teams.NYJ.b).toBeGreaterThan(0.5);
  expect(fan.teams.NYJ.a || 0).toBe(0); // everyone takes him at 5
  expect(fan.surge.s).toBeGreaterThan(0);
  expect(fan.surge.c).toBeUndefined(); // steady, not surging
});

test("the pull moves a CPU team's board, more on Heavy", () => {
  const fan = unpackFanPull(buildFanPull(picks, 2027, NOW));
  const board = Array.from({ length: 60 }, (_, i) => ({ id: i === 39 ? "b" : `p${i}`, rank: i + 1, Position: "WR" }));
  const off = buildTeamBoards(board, ["NYJ"], 1, 0, null, 0);
  expect(off).toEqual({});
  const light = buildTeamBoards(board, ["NYJ"], 1, 0, fan, 1).NYJ.b;
  const heavy = buildTeamBoards(board, ["NYJ"], 1, 0, fan, 2).NYJ.b;
  expect(light).toBeLessThan(40);
  expect(heavy).toBeLessThan(light);
  expect(buildTeamBoards(board, ["CLE"], 1, 0, fan, 1).CLE.b).toBe(40);
  expect(fanSpots(fan, "NYJ", "b", 40, 0)).toBe(0);
});
