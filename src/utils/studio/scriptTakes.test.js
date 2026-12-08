import { addPartTake, partClip, partClips, sectionStarts } from "./scriptTakes";

const T = (n, part, dur = 10, extra = {}) => ({ stem: `D Portal Breakdown take ${n}`, n, film: `D Portal Breakdown take ${n}.mp4`, dur, log: { part, partLabel: `Label ${part}`, events: [], ...extra } });
const ORDER = ["intro", "background", "strengths", "strengths:Touch", "weaknesses"];
const parts = (e) => e.clips.map((c) => c.part);

test("partClip: one clip for the take, named for its part", () => {
  const c = partClip(T(1, "background", 12.5));
  expect(c).toMatchObject({ take: "D Portal Breakdown take 1", part: "background", playId: "background", name: "Label background", in: 0, out: 12.5, face: null, marks: [] });
  expect(partClip(T(2, "x", 0.1))).toBeNull();
});

test("addPartTake: script order, whatever order they're recorded in", () => {
  let e = { v: 1, clips: [] };
  e = addPartTake(e, T(1, "strengths:Touch"), ORDER);
  e = addPartTake(e, T(2, "intro"), ORDER);
  e = addPartTake(e, T(3, "weaknesses"), ORDER);
  e = addPartTake(e, T(4, "background"), ORDER);
  expect(parts(e)).toEqual(["intro", "background", "strengths:Touch", "weaknesses"]);
});

test("addPartTake: a new take of a part goes right after its last take; a re-record replaces its clip", () => {
  let e = { v: 1, clips: [] };
  ["intro", "background", "weaknesses"].forEach((p, i) => { e = addPartTake(e, T(i + 1, p), ORDER); });
  e = addPartTake(e, T(9, "background", 7), ORDER);
  e = addPartTake(e, T(11, "background", 4), ORDER);
  expect(parts(e)).toEqual(["intro", "background", "background", "background", "weaknesses"]);
  expect(e.clips.map((c) => c.take)).toEqual(["D Portal Breakdown take 1", "D Portal Breakdown take 2", "D Portal Breakdown take 9", "D Portal Breakdown take 11", "D Portal Breakdown take 3"]);
  const id = e.clips[4].id;
  e = addPartTake(e, T(10, "weaknesses", 5, { replace: id }), ORDER);
  expect(e.clips[4]).toMatchObject({ take: "D Portal Breakdown take 10", part: "weaknesses" });
  expect(e.clips).toHaveLength(5);
});

test("addPartTake: the same take twice is added once", () => {
  let e = { v: 1, clips: [] };
  e = addPartTake(e, T(1, "intro"), ORDER);
  e = addPartTake(e, T(1, "intro"), ORDER);
  expect(e.clips).toHaveLength(1);
});

test("sectionStarts: where each section's first clip starts", () => {
  let e = { v: 1, clips: [] };
  ["intro", "background", "strengths", "strengths:Touch"].forEach((p, i) => { e = addPartTake(e, T(i + 1, p, 10), ORDER); });
  const seg = { intro: "intro", background: "background", strengths: "strengths", "strengths:Touch": "strengths" };
  expect(sectionStarts(e.clips, seg)).toEqual({ intro: 0, background: 10, strengths: 20 });
});

test("partClips: a rolled-on take splits at each roll, back to back in the one file", () => {
  const t = T(9, "weaknesses", 20, { partLabel: "Pocket", events: [{ t: 0, type: "start" }, { t: 7317, type: "part", part: "weaknesses:Exp", partLabel: "Experience" }, { t: 20000, type: "stop" }] });
  const cs = partClips(t);
  expect(cs.map((c) => [c.part, c.in, c.out, c.name])).toEqual([["weaknesses", 0, 7.317, "Pocket"], ["weaknesses:Exp", 7.317, 20, "Experience"]]);
  expect(new Set(cs.map((c) => c.id)).size).toBe(2);
  let e = addPartTake({ v: 1, clips: [] }, T(1, "intro"), ORDER);
  e = addPartTake(e, t, [...ORDER, "weaknesses:Exp"]);
  expect(parts(e)).toEqual(["intro", "weaknesses", "weaknesses:Exp"]);
  expect(addPartTake(e, t, ORDER)).toBe(e); // already in
});
