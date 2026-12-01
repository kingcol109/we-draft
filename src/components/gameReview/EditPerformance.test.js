import { biggestDrops, retentionAt } from "./EditPerformance";

// A 100 s video: 100% at the start, a steep drop at 30–33 s, then a slow slide.
const points = Array.from({ length: 101 }, (_, i) => {
  const r = i / 100;
  const v = i <= 30 ? 1 - i * 0.004 : i <= 33 ? 0.88 - (i - 30) * 0.08 : 0.64 - (i - 33) * 0.002;
  return [r, v, 0.5];
});

test("retention at a moment, between points", () => {
  expect(retentionAt(points, 100, 0)).toBeCloseTo(1);
  expect(retentionAt(points, 100, 30)).toBeCloseTo(0.88);
  expect(retentionAt(points, 100, 31.5)).toBeCloseTo(0.76);
  expect(retentionAt([], 100, 10)).toBeNull();
});

test("the biggest drop is found, with the edit's moment there", () => {
  const events = [{ t: 29.5, kind: "open", label: "Zoom into the frame" }, { t: 31, kind: "cut", label: "Cut" }, { t: 70, kind: "chapter", label: "Section 2" }];
  const [top] = biggestDrops(points, 100, events);
  expect(top.a).toBeGreaterThanOrEqual(29);
  expect(top.a).toBeLessThanOrEqual(31);
  expect(top.lost).toBeGreaterThan(0.2);
  // Cuts are too many to name a drop after; the open's zoom is the moment.
  expect(top.near).toMatchObject({ kind: "open" });
});
