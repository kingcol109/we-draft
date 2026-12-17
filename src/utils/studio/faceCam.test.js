import { anchorOf, faceAt, faceSpans, faceTotal, remapMarks, splitClip, timeOf } from "./faceCam";
import { mmss, noteId, scriptParts, scriptText, scriptTotals, secondsOf, wordCount } from "./script";

jest.mock("../../firebase", () => ({ db: {} }));

const clips = [
  { id: "a", fileId: "fa", in: 2, out: 32, dur: 40 }, // 30 s
  { id: "b", fileId: "fb", in: 0, out: 45, dur: 45 }, // 45 s
  { id: "c", fileId: "fc", in: 5, out: 25, dur: 30 }, // 20 s
];

describe("face cam takes", () => {
  test("spans run back to back", () => {
    const s = faceSpans(clips);
    expect(s.map((x) => [x.start, x.end])).toEqual([[0, 30], [30, 75], [75, 95]]);
    expect(faceTotal(clips)).toBe(95);
  });
  test("a moment → its take and file time", () => {
    const s = faceSpans(clips);
    expect(faceAt(s, 10)).toMatchObject({ i: 0, local: 12 });
    expect(faceAt(s, 30)).toMatchObject({ i: 1, local: 0 });
    expect(faceAt(s, 94)).toMatchObject({ i: 2, local: 24 });
    expect(faceAt(s, 500)).toMatchObject({ i: 2, local: 25 });
  });
  test("anchors survive trims and reorders", () => {
    const s = faceSpans(clips);
    const an = anchorOf(s, 40); // 10 s into take b
    expect(an).toEqual({ id: "b", local: 10 });
    // Take a trimmed by 10 s: the mark moves up 10 s with its words.
    const trimmed = [{ ...clips[0], out: 22 }, clips[1], clips[2]];
    expect(timeOf(faceSpans(trimmed), an, s)).toBe(30);
    // b moved first.
    expect(timeOf(faceSpans([clips[1], clips[0], clips[2]]), an, s)).toBe(10);
  });
  test("a removed take: its marks go to the next take's start", () => {
    const s = faceSpans(clips);
    const without = [clips[0], clips[2]];
    expect(timeOf(faceSpans(without), anchorOf(s, 40), s)).toBe(30);
  });
  test("remapMarks carries every mark", () => {
    const marks = { background: 30, strengths: 50, community: 80 };
    const next = [{ ...clips[0], in: 12 }, clips[1], clips[2]]; // a loses 10 s from its head
    expect(remapMarks(marks, clips, next)).toEqual({ background: 20, strengths: 40, community: 70 });
  });
  test("split cuts a take in two", () => {
    const out = splitClip(clips, "b", 20, "b2");
    expect(out.map((c) => [c.id, c.in, c.out])).toEqual([["a", 2, 32], ["b", 0, 20], ["b2", 20, 45], ["c", 5, 25]]);
    expect(faceTotal(out)).toBe(95);
    expect(splitClip(clips, "b", 0.05, "x")).toBe(clips); // at its edge: no split
  });
});

describe("scripts", () => {
  const segs = [{ key: "intro", label: "INTRO" }, { key: "strengths", label: "STRENGTHS" }];
  const bd = { strengths: [{ title: "Burst", key: true }, { title: "Hands", key: false }] };
  test("words and 150 wpm", () => {
    expect(wordCount("He's a 6'4\" guy — runs a 4.4, no doubt.")).toBe(9);
    expect(secondsOf(150)).toBe(60);
    expect(mmss(75)).toBe("1:15");
  });
  test("parts: strengths open with their own box, then the sections added (none by default)", () => {
    expect(scriptParts(segs[1], bd, {}).map((p) => p.id)).toEqual(["strengths"]);
    const t = { "parts:strengths": [{ id: "strengths:a1", label: "Burst" }, { id: "strengths:a2", label: "" }] };
    expect(scriptParts(segs[1], bd, t).map((p) => [p.id, p.label])).toEqual([["strengths", null], ["strengths:a1", "Burst"], ["strengths:a2", "Untitled section"]]);
  });
  test("parts: an older script's trait boxes with words carry over", () => {
    expect(scriptParts(segs[1], bd, { "strengths:Burst": "fast", "strengths:Hands": " " }).map((p) => p.id)).toEqual(["strengths", "strengths:Burst"]);
  });
  test("subtotals and total; margin notes never count", () => {
    const text = { intro: "one two three", "strengths:Burst": "four five", [noteId("intro")]: "lots of notes here not counted", [noteId("strengths:Burst")]: "nope" };
    const t = scriptTotals(segs, bd, text);
    expect(t.sections.map((s) => s.words)).toEqual([3, 2]);
    expect(t.words).toBe(5);
    expect(t.sec).toBe(2);
    expect(scriptText(segs, bd, text)).not.toMatch(/notes|nope/);
    expect(scriptText(segs, bd, text)).toMatch(/BURST\nfour five/);
  });
});

describe("play edits", () => {
  // eslint-disable-next-line global-require
  const { editOf, srcAt, localOf, marksAt } = require("./playFx");
  const { filmLayout, filmAt } = require("./timeline");
  const item = { play: "p", in: 100, out: 106, fx: [
    { id: "a", kind: "pause", at: 102, dur: 1.5 },
    { id: "b", kind: "rewind", at: 104, back: 2, speed: 2 },
    { id: "c", kind: "circle", at: 102, dur: 2, x: 0.5, y: 0.5, r: 0.1 },
  ] };
  test("pause and rewind make it longer", () => {
    // 2 fwd + 1.5 hold + 2 fwd + 1 rev (2 s at 2×) + 2 replay + 2 fwd = 10.5
    expect(editOf(item).len).toBeCloseTo(10.5);
  });
  test("the frame at each moment", () => {
    expect(srcAt(item, 1)).toEqual({ src: 101, mode: "fwd" });
    expect(srcAt(item, 2.5)).toEqual({ src: 102, mode: "hold" });
    expect(srcAt(item, 4.5)).toMatchObject({ mode: "fwd" });
    expect(srcAt(item, 4.5).src).toBeCloseTo(103);
    expect(srcAt(item, 6)).toMatchObject({ mode: "rev" });
    expect(srcAt(item, 6).src).toBeCloseTo(103); // 0.5 s into the rewind at 2×
    expect(srcAt(item, 7.5).src).toBeCloseTo(103); // 1 s into the replay (from 102)
    expect(srcAt(item, 10).src).toBeCloseTo(105.5);
  });
  test("a cut skips the game time between two angles", () => {
    // eslint-disable-next-line global-require
    const { cutsOf, pastCuts } = require("./playFx");
    const two = { play: "p", in: 90, out: 106, fx: [
      { id: "k", kind: "cut", at: 94, to: 100 },
      { id: "p", kind: "pause", at: 97, dur: 1 }, // inside the cut — dropped
      { id: "q", kind: "pause", at: 102, dur: 1 },
    ] };
    // 4 (first angle) + 2 + 1 hold + 4 = 11
    expect(editOf(two).len).toBeCloseTo(11);
    expect(srcAt(two, 3.9).src).toBeCloseTo(93.9);
    expect(srcAt(two, 4.1).src).toBeCloseTo(100.1);
    expect(srcAt(two, 6.5)).toEqual({ src: 102, mode: "hold" });
    expect(srcAt(two, 8).src).toBeCloseTo(103);
    expect(localOf(two, 96)).toBeNull();
    // overlapping cuts merge; clipped to the play
    expect(cutsOf({ in: 0, out: 10, fx: [{ kind: "cut", at: 2, to: 4 }, { kind: "cut", at: 3, to: 5 }, { kind: "cut", at: 9, to: 12 }] }).map((k) => [k.at, k.to])).toEqual([[2, 5], [9, 10]]);
    expect(pastCuts(two, 95)).toBe(100);
    expect(pastCuts(two, 101)).toBe(101);
  });
  test("after a cut the new angle starts full frame (Jeremiah Smith's Illinois play)", () => {
    // eslint-disable-next-line global-require
    const { keysAfterCut } = require("./playFx");
    // eslint-disable-next-line global-require
    const { washAt } = require("../../components/film/FilmPlayer");
    const keys = [{ t: 514.36, x: 0.445, y: 0.231, z: 2.52 }, { t: 516.42, x: 0.277, y: 0.276, z: 3.7 }, { t: 517.79, x: 0.272, y: 0.335, z: 5 }, { t: 518.76, x: 0.271, y: 0.349, z: 5 }, { t: 541.21, x: 0.271, y: 0.349, z: 2.7 }];
    const out = keysAfterCut({ keys, keyed: true, start: 511.7, cuts: [], at: 518.98, to: 524.39, washAt });
    expect(out.map((k) => k.t)).toEqual([514.36, 516.42, 517.79, 518.76, 518.98, 524.39]);
    expect(washAt(out, 518.9).z).toBeCloseTo(5); // the first angle holds its zoom to the cut
    expect(washAt(out, 524.39)).toMatchObject({ x: 0.5, y: 0.5, z: 1 });
    expect(washAt(out, 550).z).toBe(1); // the old 541 key (from one shot) is gone
    // one framing (unkeyed): held to the cut, then full
    const one = keysAfterCut({ keys: [{ t: 515, x: 0.3, y: 0.3, z: 2 }], keyed: false, start: 511.7, cuts: [], at: 518, to: 524, washAt });
    expect(washAt(one, 512).z).toBe(2);
    expect(washAt(one, 530).z).toBe(1);
    // a later angle keeps its keys
    const later = keysAfterCut({ keys: [{ t: 512, x: 0.3, y: 0.3, z: 2 }, { t: 540, x: 0.6, y: 0.6, z: 3 }], keyed: true, start: 511.7, cuts: [{ at: 530, to: 535 }], at: 518, to: 524, washAt });
    expect(later.map((k) => k.t)).toEqual([512, 518, 524, 530, 540]);
    expect(washAt(later, 540).z).toBe(3);
  });
  test("a circle shows from where the play reaches it — through the pause", () => {
    expect(localOf(item, 102)).toBe(2);
    expect(marksAt(item, 1.9)).toHaveLength(0);
    expect(marksAt(item, 2.6)).toHaveLength(1);
    expect(marksAt(item, 4.1)).toHaveLength(0);
  });
  test("the timeline uses the edited length", () => {
    const layout = filmLayout({ segKeys: ["intro"], marks: { intro: 0 }, duration: 20, assign: { intro: [item] }, plays: { p: { id: "p" } }, loop: false });
    expect(layout[0].end - layout[0].start).toBeCloseTo(10.5);
    expect(filmAt(layout, 2.5)).toMatchObject({ srcTime: 102, mode: "hold" });
  });
});
