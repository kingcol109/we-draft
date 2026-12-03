import { barFor, chapterList, chaptersText, clockBy, clockMarkAt, defaultFocus, defaultMarkers, focusAt, lineUp, mockMoments, picksBy, scriptSegs, sectionSpans, takeoverAt, userPicks } from "./video";

const talk = [
  { id: "a", take: "T take 1", part: "intro", in: 0, out: 10 },
  { id: "b", take: "T take 2", part: "needs", in: 1, out: 21 },
  { id: "c", take: "T take 3", part: "targets", in: 0, out: 5 },
  { id: "d", take: "T take 4", part: "t:p1", in: 0, out: 15 },
];
const mock = [
  { id: "m1", take: "M take 1", part: "mock", in: 2, out: 62 },
  { id: "m2", take: "M take 2", part: "mock", in: 0, out: 30 },
];
const partSeg = { intro: "intro", needs: "needs", targets: "targets", "t:p1": "targets" };
const logs = {
  "M take 1": { events: [
    { t: 0, type: "snapshot", picks: [], clock: { o: 1, team: "TEN", user: false } },
    { t: 5000, type: "pick", o: 1, team: "TEN", user: false, name: "A" },
    { t: 20000, type: "clock", o: 2, team: "NYJ", user: true },
    { t: 40000, type: "pick", o: 2, team: "NYJ", user: true, name: "Me", pid: "x" },
    { t: 70000, type: "pick", o: 3, team: "DAL", user: false },
  ] },
  "M take 2": { events: [
    { t: 0, type: "snapshot", picks: [{ o: 1 }, { o: 2, user: true, name: "Me" }, { o: 3 }], clock: { o: 4, team: "CHI" } },
    { t: 10000, type: "clock", o: 39, team: "NYJ", user: true },
  ] },
};

test("script: a box per target under Draft Targets", () => {
  const segs = scriptSegs([{ id: "p1", first: "A", last: "B" }]);
  expect(segs.map((s) => s.key)).toEqual(["intro", "needs", "targets"]);
  expect(segs[2].parts).toEqual([{ id: "t:p1", label: "A B" }]);
});

test("line up: talk then mock, sections where their first clip starts", () => {
  const L = lineUp(talk, mock);
  expect(L.talkLen).toBe(50);
  expect(L.duration).toBe(140);
  const spans = sectionSpans(L, partSeg);
  expect(spans.map((s) => [s.key, s.a, s.b])).toEqual([["intro", 0, 10], ["needs", 10, 30], ["targets", 30, 50], ["mock", 50, 140]]);
});

test("mock moments land on the video through the clips (trimmed ones dropped)", () => {
  const L = lineUp(talk, mock);
  const m = mockMoments(L, logs);
  const pick = m.find((e) => e.type === "pick" && e.o === 2);
  expect(pick.at).toBe(50 + 38); // 40 s into the take, the clip starts at 2
  expect(m.some((e) => e.o === 3 && e.type === "pick")).toBe(false); // 70 s: past the clip's out
  const { clocks, picks } = defaultMarkers(m);
  expect(clocks.map((c) => c.o)).toEqual([2, 39]);
  expect(picks.map((c) => [c.o, c.at])).toEqual([[2, 88]]);
});

test("picks made by t: the snapshot + the take's picks so far", () => {
  const L = lineUp(talk, mock);
  expect(picksBy(L, logs, 60).map((p) => p.o)).toEqual([1]);
  expect(picksBy(L, logs, 100).map((p) => p.o)).toEqual([1, 2]);
  expect(picksBy(L, logs, 115).map((p) => p.o)).toEqual([1, 2, 3]); // take 2's snapshot
  expect(clockBy(L, logs, 70)).toMatchObject({ o: 2, user: true });
  expect(clockBy(L, logs, 95)).toMatchObject({ o: 2, made: true });
});

test("focus defaults to each target's script clip; takeover / focus / clock at t", () => {
  const L = lineUp(talk, mock);
  const f = defaultFocus(L);
  expect(f).toHaveLength(1);
  expect(f[0]).toMatchObject({ pid: "p1", at: 35, dur: 15 });
  expect(focusAt(f, 34)).toBeNull();
  expect(focusAt(f, 35.35).u).toBeCloseTo(0.5);
  expect(focusAt(f, 49.9).v).toBeGreaterThan(0.5);
  expect(takeoverAt([{ at: 88, o: 2 }], 90, 6)).toMatchObject({ k: 2 });
  expect(takeoverAt([{ at: 88, o: 2 }], 95, 6)).toBeNull();
  expect(clockMarkAt([{ at: 60, o: 2 }, { at: 120, o: 39 }], 100).o).toBe(2);
});

test("user picks from every log; chapters 10 s apart from 0:00", () => {
  expect(Object.keys(userPicks(logs))).toEqual(["2"]);
  const L = lineUp(talk, mock);
  const ch = chapterList(sectionSpans(L, partSeg), { focus: [{ at: 35, pid: "p1" }], picks: [{ at: 88, o: 2 }], name: () => "Target: A B", pickName: () => "Pick 1.02" });
  expect(chaptersText(ch).split("\n")).toEqual(["0:00 Intro", "0:10 Team Needs", "0:30 Draft Targets", "0:50 The Mock Draft", "1:28 Pick 1.02"]);
});

describe("barFor", () => {
  const spans = [{ key: "intro", a: 0, b: 20 }, { key: "needs", a: 20, b: 80 }, { key: "targets", a: 80, b: 200 }, { key: "mock", a: 200, b: 600 }];
  test("sections become chapters, mock featured, default icons", () => {
    const b = barFor(spans, 600);
    expect(b.on).toBe(true);
    expect(b.chapters.map((c) => [c.id, c.t, c.label])).toEqual([["needs", 20, "Team Needs"], ["targets", 80, "Draft Targets"], ["mock", 200, "Mock Draft"]]);
    expect(b.featured).toBe("mock");
    expect(b.icons.targets).toBe("vec:target");
  });
  test("stored choices win; a missing featured falls back", () => {
    const b = barFor(spans, 600, { on: false, icons: { needs: "🔥" }, featured: "targets" });
    expect(b.on).toBe(false);
    expect(b.icons.needs).toBe("🔥");
    expect(b.featured).toBe("targets");
    expect(barFor(spans.slice(0, 2), 80, { featured: "mock" }).featured).toBe("needs");
  });
});
