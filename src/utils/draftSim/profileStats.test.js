import { buildProfileStats, topPercent, yourGuys, playersMissing, shareBeats, quantiles, PERCENTILE_MIN_PROFILES } from "./profileStats";

// 60 drafters: everyone takes "a" sometimes; drafters 0–19 love "x" and "y"
// together; drafter 59 loves "x" but never takes "y" and passed on him.
const profiles = Array.from({ length: 60 }, (_, i) => {
  const players = { a: 2 + (i % 3), [`f${i}`]: 1 };
  if (i < 20) { players.x = 6; players.y = 5; }
  if (i === 59) { players.x = 9; }
  const picks = 20 + i;
  return { uid: `u${i}`, data: { sims: 1 + i, picks, players, grades: { B: 3 }, playerInfo: { x: { name: "X Guy", pos: "WR", school: "S1" }, y: { name: "Y Guy", pos: "QB", school: "S2", slug: "y" }, a: { name: "A Guy" } } } };
});
const streaks = Object.fromEntries(profiles.map((p, i) => [p.uid, { best: i }]));

test("quantiles + topPercent", () => {
  const cuts = quantiles(Array.from({ length: 100 }, (_, i) => i + 1), 100);
  expect(cuts).toHaveLength(99);
  expect(topPercent(cuts, 100)).toBe(1);
  expect(topPercent(cuts, 1)).toBe(100);
  expect(topPercent(cuts, 51)).toBe(50);
});

test("buildProfileStats: counts, shares, co-picks", () => {
  const s = buildProfileStats(profiles, streaks, 2027);
  expect(s.n).toBe(60);
  expect(s.shareN).toBe(60);
  expect(s.dist.sims).toHaveLength(99);
  expect(s.guys.x.k).toBe(21);
  expect(s.guys.f3).toBeUndefined(); // only one drafter
  expect(s.co.x.map((c) => c.id)).toContain("y");
  expect(s.info.y.name).toBe("Y Guy");
  expect(JSON.stringify(s)).not.toMatch(/"u\d+"/); // no uids
});

test("yourGuys + playersMissing", () => {
  const s = buildProfileStats(profiles, streaks, 2027);
  expect(s.shareN).toBeGreaterThanOrEqual(PERCENTILE_MIN_PROFILES);
  const me = { ...profiles[59].data, passes: { y: 4 } };
  const g = yourGuys(me, s, 5);
  expect(g.mode).toBe("beats");
  expect(g.list[0].id).toBe("x");
  expect(shareBeats(s, "x", 9 / me.picks)).toBeGreaterThan(0.6);
  const miss = playersMissing(me, s, yourGuys(me, s, 8).list, 3);
  expect(miss[0]).toMatchObject({ id: "y", via: "x", passes: 4, name: "Y Guy" });
  // No stats yet: most drafted.
  expect(yourGuys(me, null).mode).toBe("count");
});
