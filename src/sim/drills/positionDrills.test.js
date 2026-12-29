import { DrillSession, autoRep, DRILL_OF } from "./positionDrills";

const ratings = (v) => ({ explosiveness: v, longSpeed: v, cod: v, saq: v, strength: v, instincts: v, armStrength: v, accShort: v, accMid: v, accDeep: v, throwOnRun: v, tackling: v, hands: v });

test("every position's drill plays to a result on the sim's bodies", () => {
  Object.keys(DRILL_OF).forEach((pos) => {
    for (let seed = 1; seed <= 4; seed++) {
      const r = autoRep({ prospect: { pos, ratings: ratings(80), weight: 230 }, seed });
      expect(r).toBeTruthy();
      expect(r.grade).toBeGreaterThanOrEqual(0);
      expect(r.grade).toBeLessThanOrEqual(1);
      expect(typeof r.text).toBe("string");
    }
  });
});

test("better players win more reps", () => {
  const wins = (v, pos) => Array.from({ length: 40 }, (_, i) => autoRep({ prospect: { pos, ratings: ratings(v), weight: 230 }, seed: i + 1 }).win).filter(Boolean).length;
  ["WR", "CB", "RB", "OT", "EDGE"].forEach((pos) => expect(wins(97, pos)).toBeGreaterThanOrEqual(wins(55, pos)));
});

test("the user drives his player; nothing moves until he does", () => {
  const s = new DrillSession({ prospect: { pos: "WR", ratings: ratings(85), weight: 200 }, seed: 3 });
  const y0 = s.you.y;
  for (let i = 0; i < 30; i++) s.step({ dir: null }, 1 / 60);
  expect(s.startedAt).toBe(null);
  for (let i = 0; i < 90; i++) s.step({ dir: Math.PI / 2 }, 1 / 60);
  expect(s.you.y).toBeGreaterThan(y0 + 3);
  // the QB throws where he's told
  const q = new DrillSession({ prospect: { pos: "QB", ratings: ratings(85), weight: 220 }, seed: 3 });
  for (let i = 0; i < 70; i++) q.step({ dir: -Math.PI / 2 }, 1 / 60);
  q.step({ throwTo: "Z" }, 1 / 60);
  expect(q.flight.intended).toBe("Z");
  for (let i = 0; i < 200 && !q.result; i++) q.step({}, 1 / 60);
  expect(q.result).toBeTruthy();
});
