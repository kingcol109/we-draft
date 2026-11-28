import { coverFit, washToFit, fitAt, setKey, fitRect, clipLen, playItem, staleVideos } from "./filmClip";

const WIN = { x: 36, y: 170, w: 1008, h: 800, r: 28 };
const AR = 16 / 9;

describe("filmClip fit", () => {
  test("cover fit fills the window, centered", () => {
    const f = coverFit(WIN, AR);
    const r = fitRect(f, AR);
    expect(r.w).toBeGreaterThanOrEqual(WIN.w - 1e-6);
    expect(r.h).toBeGreaterThanOrEqual(WIN.h - 1e-6);
    expect(f.x).toBeCloseTo(WIN.x + WIN.w / 2);
    expect(f.y).toBeCloseTo(WIN.y + WIN.h / 2);
  });

  test("an unzoomed wash is the cover fit", () => {
    const a = washToFit({ x: 0.5, y: 0.5, z: 1 }, WIN, AR);
    const b = coverFit(WIN, AR);
    expect(a.w).toBeCloseTo(b.w);
    expect(a.x).toBeCloseTo(b.x);
    expect(a.y).toBeCloseTo(b.y);
  });

  test("a zoomed wash puts its center in the window's middle", () => {
    const view = { x: 0.7, y: 0.4, z: 2.5 };
    const f = washToFit(view, WIN, AR);
    const r = fitRect(f, AR);
    // The film point at the view's center lands on the window's center.
    const px = r.x + view.x * r.w;
    const py = r.y + view.y * r.h;
    expect(px).toBeCloseTo(WIN.x + WIN.w / 2);
    expect(py).toBeCloseTo(WIN.y + WIN.h / 2);
  });

  test("keys ease between, hold outside, and replace near ones", () => {
    let keys = setKey([], { t: 10, x: 100, y: 100, w: 1000 });
    keys = setKey(keys, { t: 12, x: 300, y: 100, w: 2000 });
    expect(fitAt(keys, 9, WIN, AR).x).toBe(100);
    expect(fitAt(keys, 13, WIN, AR).w).toBe(2000);
    expect(fitAt(keys, 11, WIN, AR).x).toBeCloseTo(200);
    keys = setKey(keys, { t: 12.05, x: 500, y: 100, w: 2000 });
    expect(keys).toHaveLength(2);
    expect(keys[1].x).toBe(500);
  });

  test("no keys: the film covers the window", () => {
    expect(fitAt([], 5, WIN, AR)).toEqual(coverFit(WIN, AR));
  });
});

describe("filmClip items", () => {
  const play = { id: "p1", gameId: "g1", in: 100, out: 108, players: { wd_x: { label: "Great", trim: { in: 101, out: 107 }, wash: { keys: [{ t: 102, x: 0.5, y: 0.5, z: 2 }] } } } };
  test("a play uses his trim and starts from his wash", () => {
    const it = playItem(play, "wd_x", { name: "A vs B" }, WIN);
    expect(it.in).toBe(101);
    expect(it.out).toBe(107);
    expect(it.keys).toHaveLength(1);
    expect(it.label).toBe("Great");
    expect(clipLen([it, it])).toBe(12);
  });
  test("stale videos are film videos in another look", () => {
    const vs = [{ path: "a" }, { path: "b", film: {}, brand: "" }, { path: "c", film: {}, brand: "LSU" }];
    expect(staleVideos(vs, "LSU").map((v) => v.path)).toEqual(["b"]);
    expect(staleVideos(vs, "").map((v) => v.path)).toEqual(["c"]);
  });
});

describe("filmClip marks", () => {
  const { spotShowing, markOf } = require("./filmClip");
  test("his mark comes with the play and shows from its start until it was put down", () => {
    const play = { id: "p", gameId: "g", in: 50, out: 60, players: { wd_y: { spot: { t: 53, x: 0.4, y: 0.6, size: 0.06 }, legacy: { mark: "arrow" } } } };
    const it = playItem(play, "wd_y", null, WIN);
    expect(it.spot.kind).toBe("arrow");
    expect(spotShowing(it, 50)).toBe(true);
    expect(spotShowing(it, 53)).toBe(true);
    expect(spotShowing(it, 54)).toBe(false);
    expect(spotShowing({ ...it, marks: false }, 51)).toBe(false);
    expect(markOf({})).toBeNull();
  });
});
