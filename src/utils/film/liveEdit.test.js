import { addTake, chapters, clipAt, clipsFromTake, editLength, move, moveRun, playAt, playMarks, runOf, split, takeLength, timed, toggleRun, trim, unseenTakes } from "./liveEdit";

const take = (stem, events, extra = {}) => ({ stem, film: `${stem}.mp4`, face: `${stem} facecam.mp4`, log: { events, plays: [{ id: "a", n: 1, opp: "West Virginia", year: "2025" }, { id: "b", n: 2, opp: "Baylor", year: "2025" }], ...extra } });

test("one recording = one clip, with when each play came up", () => {
  const t = take("K take 1", [{ t: 0, type: "start" }, { t: 400, type: "play", id: "a" }, { t: 5000, type: "play", id: "b" }, { t: 9000, type: "stop" }]);
  expect(takeLength(t.log)).toBe(9);
  const c = clipsFromTake(t);
  expect(c.map((x) => [x.id, x.in, x.out, x.playId, x.opp])).toEqual([["K take 1#0", 0, 9, "a", "West Virginia"]]);
  expect(c[0].marks.map((m) => [m.t, m.playId])).toEqual([[0, "a"], [5, "b"]]);
  expect(c[0].film).toBe("K take 1.mp4");
  expect(c[0].face).toBe("K take 1 facecam.mp4");
});

test("the play on screen, across trims and clips", () => {
  const c = clipsFromTake(take("T", [{ t: 0, type: "play", id: "a" }, { t: 3000, type: "play", id: "b" }, { t: 3100, type: "play", id: "b" }, { t: 6000, type: "play", id: "a" }, { t: 8000, type: "stop" }]))[0];
  expect(c.marks.map((m) => m.playId)).toEqual(["a", "b", "a"]);
  // Trimmed to start at 4 s (inside b): b is up at 0.
  const clips = [{ ...c, in: 4, out: 8 }, { id: "x", in: 0, out: 2, playId: "z", opp: "Baylor" }];
  expect(playMarks(clips).map((m) => [m.t, m.playId])).toEqual([[0, "b"], [2, "a"], [4, "z"]]);
  expect(playAt(clips, 2.5)).toMatchObject({ playId: "a", n: 2, total: 3 });
  expect(playAt(clips, 0)).toMatchObject({ playId: "b", n: 1 });
});

test("a re-record replaces its clip in place; other takes go on the end", () => {
  let e = addTake(null, take("T1", [{ t: 0, type: "play", id: "a" }, { t: 4000, type: "play", id: "b" }, { t: 8000, type: "stop" }]));
  expect(e.clips.map((c) => c.id)).toEqual(["T1#0"]);
  e = addTake(e, take("T2", [{ t: 0, type: "play", id: "a" }, { t: 2500, type: "stop" }], { replace: "T1#0", only: "a" }));
  expect(e.clips.map((c) => [c.id, c.out])).toEqual([["T2#0", 2.5]]);
  e = addTake(e, take("T3", [{ t: 0, type: "play", id: "b" }, { t: 1000, type: "stop" }]));
  expect(e.clips.map((c) => c.id)).toEqual(["T2#0", "T3#0"]);
  expect(unseenTakes(e, [{ stem: "T1" }, { stem: "T4" }]).map((x) => x.stem)).toEqual(["T1", "T4"]);
});

test("timing, trimming, splitting, moving", () => {
  const clips = [{ id: "x", in: 1, out: 4 }, { id: "y", in: 0, out: 2 }];
  expect(timed(clips).map((c) => [c.start, c.end])).toEqual([[0, 3], [3, 5]]);
  expect(editLength(clips)).toBe(5);
  expect(clipAt(clips, 3.5)).toMatchObject({ i: 1, local: 0.5 });
  expect(trim(clips, "x", { in: 3.9 }, 10)[0]).toMatchObject({ in: 3.7, out: 4 });
  expect(trim(clips, "x", { out: 99 }, 10)[0]).toMatchObject({ in: 1, out: 10 });
  expect(split(clips, "x", 2).map((c) => [c.in, c.out])).toEqual([[1, 2], [2, 4], [0, 2]]);
  expect(split(clips, "x", 1.1)).toBe(clips);
  expect(move(clips, "y", 0).map((c) => c.id)).toEqual(["y", "x"]);
});

test("chapters: one a play, merged when the same game runs on", () => {
  const c = [{ id: 1, in: 0, out: 70, opp: "West Virginia", year: "2025" }, { id: 2, in: 0, out: 10, opp: "West Virginia", year: "2025" }, { id: 3, in: 0, out: 30, kind: "hs", year: "2022" }];
  expect(chapters(c)).toBe("0:00 Play 1 · vs West Virginia '25\n1:20 Play 3 · High school 2022");
});

test("the run: pick and order the plays", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  expect(runOf(items, null)).toBe(items);
  let run = toggleRun(items, null, "b");
  expect(run).toEqual(["a", "c"]);
  run = toggleRun(items, run, "b");
  expect(run).toEqual(["a", "c", "b"]);
  run = moveRun(items, run, "b", 0);
  expect(runOf(items, run).map((x) => x.id)).toEqual(["b", "a", "c"]);
});

test("sections: numbered markers, by play order", () => {
  const { sectionMap, orderMarkers } = require("./liveEdit");
  expect(orderMarkers(["a", "b", "c", "d"], ["c", "a", "zz"])).toEqual(["a", "c"]);
  expect(sectionMap(["x", "a", "b", "c", "d"], ["a", "c"])).toEqual({ x: 0, a: 1, b: 1, c: 2, d: 2 });
});

test("drops add into a section, never swap", () => {
  const { dropInRun } = require("./liveEdit");
  const ids = ["a", "b", "c", "d", "e"]; // sections: 1 = a b, 2 = c d e
  const mk = ["a", "c"];
  // b onto d: before d, still in section 2's span; sections unchanged.
  expect(dropInRun(ids, mk, "b", "d")).toEqual({ ids: ["a", "c", "b", "d", "e"], markers: ["a", "c"] });
  // e onto c (section 2's first): e becomes section 2's first.
  expect(dropInRun(ids, mk, "e", "c")).toEqual({ ids: ["a", "b", "e", "c", "d"], markers: ["a", "e"] });
  // e onto section 2's bar: the end of section 1.
  expect(dropInRun(ids, mk, "e", "c", false)).toEqual({ ids: ["a", "b", "e", "c", "d"], markers: ["a", "c"] });
  // c (section 2's first) onto b: section 2 now starts at d; c joins section 1.
  expect(dropInRun(ids, mk, "c", "b")).toEqual({ ids: ["a", "c", "b", "d", "e"], markers: ["a", "d"] });
  // A play from outside the run, onto e.
  expect(dropInRun(ids, mk, "z", "e")).toEqual({ ids: ["a", "b", "c", "d", "z", "e"], markers: ["a", "c"] });
  // Downward moves land before the target too.
  expect(dropInRun(ids, mk, "a", "e").ids).toEqual(["b", "c", "d", "a", "e"]);
});
