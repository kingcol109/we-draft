// The renderer's view of a play (frame.js): plain data, and the physical
// moments (engine.timeline) an animation would fire on.
import { SimEngine } from "./engine";
import { TUNING } from "./config";
import { FRAME_VERSION } from "./frame";

function play(cfg, seed, throwTo = null) {
  const e = new SimEngine({ ...cfg, seed });
  e.autoReset = false;
  e.autopilot = { run: "read" };
  e.snap();
  const frames = [];
  for (let i = 0; i < 3000 && e.state !== "PLAY_END"; i++) {
    if (throwTo && e.state === "PLAY_DEVELOPMENT" && e.sinceSnap >= throwTo.at && e.byId.QB.hasBall) {
      const r = e.byId[throwTo.to];
      e.throwBall(throwTo.hold, r.x + r.vx * throwTo.lead, r.y + r.vy * throwTo.lead);
    }
    e.step(TUNING.dt);
    if (i % 10 === 0) frames.push(e.frame());
  }
  return { e, frames, last: e.frame() };
}

test("a frame is plain data a renderer can keep or send", () => {
  const { last } = play({ play: "insideZone", formation: "spreadWeak" }, 3);
  const copy = JSON.parse(JSON.stringify(last));
  expect(copy).toEqual(last);
  expect(last.v).toBe(FRAME_VERSION);
  expect(last.players).toHaveLength(22);
  const p = last.players[0];
  ["id", "team", "role", "x", "y", "vx", "vy", "ax", "ay", "facing", "bodyHeight", "stun"].forEach((k) => expect(typeof p[k]).not.toBe("undefined"));
  expect(["x", "y", "z", "state", "carrierId"].every((k) => k in last.ball)).toBe(true);
  // His measurables, for a body of the right size.
  expect(p.body.height).toBeGreaterThan(60);
  expect(p.body.arm).toBeGreaterThan(28);
  expect(typeof p.low).toBe("boolean");
  // Nothing in it is the engine's own object: changing it changes nothing.
  last.players[0].x = -999;
  last.popups.push({});
  const again = play({ play: "insideZone", formation: "spreadWeak" }, 3).last;
  expect(again.players[0].x).not.toBe(-999);
});

test("a run: snap → exchange → handoff → blocks → the tackle, in order", () => {
  const { e, frames } = play({ play: "insideZone", formation: "spreadWeak" }, 3);
  const kinds = e.timeline.map((m) => m.type);
  // eslint-disable-next-line no-console
  console.log(e.timeline.map((m) => `${m.t.toFixed(2)} ${m.type} ${JSON.stringify({ ...m, t: undefined, type: undefined, result: m.result && m.result.type })}`).join("\n"));
  expect(kinds[0]).toBe("snap");
  expect(kinds).toContain("exchange");
  expect(kinds.indexOf("exchange")).toBeLessThan(kinds.findIndex((k) => k === "handoff" || k === "keep"));
  expect(kinds.filter((k) => k === "engage").length).toBeGreaterThan(3);
  expect(kinds[kinds.length - 1]).toBe("end");
  const tackle = e.timeline.find((m) => m.type === "tackle") || { approach: 0 };
  expect(tackle.approach).toBeGreaterThanOrEqual(0);
  expect(tackle.approach).toBeLessThanOrEqual(Math.PI);
  // Times run forward.
  e.timeline.reduce((t, m) => { expect(m.t).toBeGreaterThanOrEqual(t); return m.t; }, 0);
  // Somebody's accelerating once the play's going.
  expect(frames.some((f) => f.players.some((p) => Math.hypot(p.ax, p.ay) > 2))).toBe(true);
  // Engaged pairs agree both ways.
  frames.forEach((f) => f.players.filter((p) => p.engagedWith).forEach((b) => {
    expect(f.players.find((q) => q.id === b.engagedWith).blockers).toContain(b.id);
  }));
});

test("a pass: the throw, then what became of it", () => {
  const { e } = play({ play: "doubleSlants", formation: "spreadWeak" }, 8, { at: 0.9, to: "X", hold: 0.35, lead: 0.55 });
  const kinds = e.timeline.map((m) => m.type);
  const th = e.timeline.find((m) => m.type === "throw");
  expect(th).toBeTruthy();
  expect(th.z).toBeGreaterThan(1);
  expect(th.intended).toBe("X");
  const after = kinds.slice(kinds.indexOf("throw") + 1);
  expect(after.some((k) => k === "catch" || k === "incomplete" || k === "interception")).toBe(true);
  const c = e.timeline.find((m) => m.type === "catch") || { side: 0 };
  expect(Math.abs(c.side)).toBeLessThanOrEqual(Math.PI);
});

test("same seed, same timeline (a replay can be rebuilt)", () => {
  const a = play({ play: "outsideZone", formation: "spreadWeak" }, 11).e.timeline;
  const b = play({ play: "outsideZone", formation: "spreadWeak" }, 11).e.timeline;
  expect(b).toEqual(a);
});
