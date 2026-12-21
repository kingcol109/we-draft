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
  // Weeks-old picks (recency-weighted, FAN_OLD_WEIGHT) still read, a little softer.
  expect(fan.teams.NYJ.b).toBeGreaterThan(0.3);
  expect(fan.teams.NYJ.a || 0).toBeLessThan(fan.teams.NYJ.b / 2); // everyone takes him at 5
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

test("recent picks count more than old ones", () => {
  const oldOnly = [{ year: "2027", team: "NYJ", day: OLD, p: { "5_a": 20, "5_b": 15 } }, { year: "2027", team: "CLE", day: OLD, p: { "5_a": 40 } }];
  const newOnly = oldOnly.map((d) => ({ ...d, day: NEW }));
  // Same picks: the ratio is the same either way…
  expect(unpackFanPull(buildFanPull(oldOnly, 2027, NOW)).teams.NYJ.b).toBeCloseTo(unpackFanPull(buildFanPull(newOnly, 2027, NOW)).teams.NYJ.b, 0);
  // …but mixed in, new picks outweigh old ones.
  const mixed = [
    { year: "2027", team: "NYJ", day: OLD, p: { "5_x": 20 } }, { year: "2027", team: "NYJ", day: NEW, p: { "5_y": 20 } },
    { year: "2027", team: "CLE", day: OLD, p: { "5_a": 40 } }, { year: "2027", team: "CLE", day: NEW, p: { "5_a": 40 } },
  ];
  const t = unpackFanPull(buildFanPull(mixed, 2027, NOW)).teams.NYJ;
  expect(t.y).toBeGreaterThan(t.x);
});

test("fan value reads where fans take a player, not the pick number or team", () => {
  // 20 players taken right around their rank; "hot" (rank 40) goes ~20.
  const p = {};
  for (let i = 1; i <= 20; i += 1) p[`${i}_r${i}`] = 10;
  p["20_hot"] = 10;
  const ranks = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`r${i + 1}`, i + 1]));
  ranks.hot = 40;
  const a = unpackFanPull(buildFanPull([{ year: "2027", team: "NYJ", day: NEW, p }], 2027, NOW, ranks));
  expect(a.value.hot).toBeGreaterThan(2);
  expect(a.value.r5 || 0).toBe(0);
  // Same picks by another team at other pick numbers ±2: the same value.
  const shifted = Object.fromEntries(Object.entries(p).map(([k, n]) => { const [o, id] = k.split("_"); return [`${Number(o) + 2}_${id}`, n]; }));
  const b = unpackFanPull(buildFanPull([{ year: "2027", team: "CLE", day: NEW, p: shifted }], 2027, NOW, ranks));
  expect(b.value.hot).toBeCloseTo(a.value.hot, 0);
  // Every CPU team's board moves him up.
  const board = Array.from({ length: 60 }, (_, i) => ({ id: i === 39 ? "hot" : `p${i}`, rank: i + 1, Position: "WR" }));
  expect(buildTeamBoards(board, ["DAL"], 1, 0, a, 1).DAL.hot).toBeLessThan(40);
});
