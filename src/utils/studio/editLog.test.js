import { breakdownEditLog } from "./editLog";

test("a breakdown's edit log: chapters, cuts, plays, reveals, counts", () => {
  const log = breakdownEditLog({
    segs: [{ key: "intro", label: "Intro" }, { key: "strengths", label: "Strengths" }, { key: "verdict", label: "Verdict" }],
    marks: { strengths: 20, verdict: 100, reveal1: 110 },
    duration: 120,
    spans: [{ start: 0, end: 50 }, { start: 50, end: 120 }],
    layout: [
      { seg: "strengths", pass: 0, start: 20, end: 30, src: { opp: "Alabama", year: 2025, label: "Great", traits: ["Arm Strength"], keys: [{}] }, overlay: { kind: "scoutcard" }, fx: [{}] },
      { seg: "strengths", pass: 1, start: 30, end: 40, src: { label: "Great" } },
    ],
    reveals: ["reveal1"],
    extra: { barOn: true, thumbSavedAt: 5 },
  });
  expect(log.duration).toBe(120);
  expect(log.open).toEqual({ on: true, dur: 20, thumb: true });
  expect(log.counts).toMatchObject({ takes: 2, faceCuts: 1, filmCuts: 1, cuts: 2, plays: 1, loops: 1, graphics: 1, fx: 1, reveals: 1, washed: 1, chapters: 3 });
  expect(log.cutsPerMin).toBe(1);
  expect(log.grades).toEqual({ Great: 1 });
  expect(log.events.map((e) => e.kind)).toEqual(["open", "chapter", "play", "graphic", "cut", "chapter", "reveal"]);
  expect(log.events.find((e) => e.kind === "play").label).toBe("Play · vs Alabama · 2025 · Great · Arm Strength");
});
