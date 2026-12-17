// The motion health check as a guard (user, 2026-12-15): the built-in open-field drills, built entirely from the
// sim (no film clips), must stay healthy, and ratings / size must keep showing in the way a man moves.
// Coarse limits on purpose — they catch a real break (a 1-yard leg pop, a folded arm, a sliding foot), while the
// finer numbers are scripts/motion-lab/anim-health.mjs and the tester's Health panel.
import { makeLibrary, DT } from "./animator.js";
import { OpenDrill, poseTake, buildOf } from "./takes.js";
import { motionHealth } from "./health.js";
import { applyTuning, tuningValues, setTune, DEFAULTS } from "./tuning.js";
import { LOS, CX } from "../field.js";

const lib = makeLibrary({ clips: [] }, null, null);
const UP = Math.PI / 2, DOWN = -Math.PI / 2;
const QB = { x: CX, y: LOS - 5 };

function openTake(pos, at, script, { build = null, carry = false, secs = 4 } = {}) {
  const od = new OpenDrill({ pos, ...at, carry, build });
  const take = { kind: "open", pos, you: od.p.id, frames: [], events: [], bodies: { [od.p.id]: buildOf(od.p) } };
  for (let i = 0; i < 20; i++) { od.step({ dir: null }, DT); take.frames.push({ fr: od.frame() }); }
  for (let t = 0; t < secs; t += DT) { od.step(script(t), DT); take.frames.push({ fr: od.frame() }); }
  return take;
}
const checksOf = (take) => {
  const posed = poseTake(lib, take);
  return Object.fromEntries(motionHealth(posed, take.frames)[0].checks.map((c) => [c.key, c.value]));
};

const DRILLS = {
  "DB backpedal, break": ["DB", { x: CX - 9, y: LOS + 7, facing: DOWN }, (t) => ({ dir: t < 1.2 ? UP : Math.atan2(-7, -6), eyes: QB })],
  "DB mirror, turn and run": ["DB", { x: CX - 9, y: LOS + 7, facing: DOWN }, (t) => ({ dir: t < 1 ? Math.PI : UP, half: t < 1, eyes: t < 1 ? QB : null })],
  "RB sprint, cut": ["RB", { x: CX, y: LOS - 6, facing: UP }, (t) => ({ dir: t < 2 ? UP : UP - Math.PI / 3 }), { carry: true }],
  "LB read steps, fill": ["LB", { x: CX + 1.5, y: LOS + 4.5, facing: DOWN }, (t) => ({ dir: t < 0.5 ? Math.PI : t < 0.8 ? null : DOWN + 0.4, half: t < 0.5, eyes: QB })],
  "WR release, break out": ["WR", { x: CX - 15, y: LOS - 0.6, facing: UP }, (t) => ({ dir: t < 1.6 ? UP : Math.PI })],
};

describe("motion health — sim-built drills", () => {
  test.each(Object.keys(DRILLS))("%s", (name) => {
    const [pos, at, script, opts] = DRILLS[name];
    const c = checksOf(openTake(pos, at, script, opts));
    expect(c.nan).toBe(0);
    expect(c.stretch).toBeLessThan(0.05);   // the run and the stance share one skeleton
    expect(c.slide).toBeLessThan(0.6);
    expect(c.pop).toBeLessThan(0.45);       // ~0.34 worst today (a break / a start)
    expect(c.hips).toBeGreaterThan(0.6);
    expect(c.ball).toBeLessThan(0.3);       // 0 when he has no ball
  });
});

describe("style — ratings and size show", () => {
  const run = (build) => openTake("RB", { x: CX, y: LOS - 25, facing: UP }, (t) => (t < 3 ? { dir: UP, speed: 4 } : t < 6 ? { dir: UP } : { dir: UP - Math.PI / 3 }), { build, secs: 7 });
  const landings = (take, t0, t1) => {
    const posed = poseTake(lib, take);
    let n = 0;
    take.frames.forEach((r, i) => {
      if (i < 1 || r.fr.t < t0 || r.fr.t >= t1) return;
      [15, 16].forEach((f) => { if (posed.poses[i][0][f][2] <= 0.095 && posed.poses[i - 1][0][f][2] > 0.095) n++; });
    });
    const cut = take.frames.map((r, i) => [r.fr.t, i]).filter(([t]) => t >= 6 && t < 6.6).map(([, i]) => i);
    return { n, plantHips: Math.min(...cut.map((i) => (posed.poses[i][0][11][2] + posed.poses[i][0][12][2]) / 2)) };
  };
  test("a fast, light, agile back strides longer at the same speed and sinks lower into a cut", () => {
    const fast = landings(run({ speed: 1.1, accel: 1.08, agility: 1.12, height: 69, weight: 195 }), 1.5, 3);
    const slow = landings(run({ speed: 0.88, accel: 0.95, agility: 0.84, height: 74, weight: 250 }), 1.5, 3);
    expect(fast.n).toBeLessThan(slow.n);              // fewer, longer steps at 4 yd/s
    expect(fast.plantHips).toBeLessThan(slow.plantHips - 0.02);
  });
});

describe("tuning", () => {
  test("a saved tuning applies, and only differences are kept", () => {
    applyTuning({});
    expect(tuningValues()).toEqual({});
    setTune("LOCO.bounce", 0.05);
    expect(tuningValues()).toEqual({ "LOCO.bounce": 0.05 });
    applyTuning({ "GAIT.stepMax": 1.9, "nope.x": 3 });
    expect(tuningValues()).toEqual({ "GAIT.stepMax": 1.9 });
    applyTuning({});
    expect(tuningValues()).toEqual({});
    expect(DEFAULTS["LOCO.bounce"]).toBeGreaterThan(0);
  });
});
