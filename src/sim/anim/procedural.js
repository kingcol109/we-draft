// src/sim/anim/procedural.js — hand-built layers on top of the tagged clips (3D proof of concept), for what the
// film can't give yet or gets wrong (admin's review, 2026-12-15):
//
//   stances   offense is SET before the snap: receivers in a two-point stance with the inside foot up, the back
//             low with his hands on his thighs (like a linebacker), the QB in the gun with his hands out for
//             the snap. (Linemen hold their own clip's snap frame.)
//   feet      planted feet stay planted (no sliding when the sim moves a man faster than his clip): a foot
//             that falls too far behind where the clip wants it takes a quick step instead
//   arms      pass pro hands up and ready (palms out), punch when the rusher closes, hands on him once engaged;
//             the mesh (back steps in front of the QB, inside arm up, collapses on the ball; the QB only
//             reaches out once he has the ball and the back is there); ball carriers tuck it, and the QB's
//             carry-out fake runs like he has it
//   head      static on the shoulders (the tracked head points are noisy): follows the torso
//
// Everything here works on world poses: 17 COCO joints [x, y, z] in the scene's yards (z up).
import { STYLE, NEUTRAL, effortOf } from "./style.js";

// ---------------------------------------------------------------------------------------------- vectors
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mid = (a, b) => lerp3(a, b, 0.5);
const UP = [0, 0, 1];

// The body's frame from a pose: forward (ground), left (ground), up; and the shoulder / hip centres.
export function bodyFrame(J) {
  const r = add(sub(J[12], J[11]), sub(J[6], J[5]));
  let F = [-r[1], r[0], 0];
  const l = Math.hypot(F[0], F[1]) || 1; F = [F[0] / l, F[1] / l, 0];
  const L = [-F[1], F[0], 0];
  return { F, L, sho: mid(J[5], J[6]), hip: mid(J[11], J[12]) };
}

// Two-bone IK: root a, target t, bone lengths l1 l2, pole direction (where the middle joint should point).
// Returns [middle joint, end joint] (the end clamped to reach).
export function ik2(a, t, l1, l2, pole) {
  let d = sub(t, a); let dist = len(d);
  const reach = (l1 + l2) * 0.999;
  if (dist > reach) { d = mul(norm(d), reach); dist = reach; }
  if (dist < Math.abs(l1 - l2) + 1e-3) dist = Math.abs(l1 - l2) + 1e-3;
  const n = norm(d);
  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  let p = sub(pole, mul(n, dot(pole, n)));
  if (len(p) < 1e-4) p = sub(UP, mul(n, dot(UP, n)));
  p = norm(p);
  const m = add(a, add(mul(n, l1 * cosA), mul(p, l1 * sinA)));
  return [m, add(a, mul(n, dist))];
}

// ---------------------------------------------------------------------------------------------- stances
// Hand-set stances for every position, the heights / lean / width / hand spots taken from the film's average
// pose at the snap (Motion Lab clips, 2026-12-15) and cleaned up; knees and elbows are solved so the bones
// stay the right length. Team frame [forward, left, up] yd for a man lined up LEFT of the ball (his inside =
// his right; "out" = his left). Mirrored for the other side.
//   hip: [fwd, z]   sho: [fwd, z]   feet: { l: [fwd, left], r: [fwd, left] }   hands: { l: [fwd, left, z], r: [...] }
const STANCE_SPECS = {
  // receiver: two-point, inside foot up, back heel light, chest over the front knee, hands loose at the thighs
  WR: { hip: [-0.02, 0.86], sho: [0.26, 1.39], feet: { l: [-0.42, 0.1], r: [0.3, -0.1] }, hands: { l: [0.2, 0.19, 0.86], r: [0.36, -0.15, 0.9] } },
  // back: low and square, hands on the thighs above the knees (like a linebacker)
  RB: { hip: [-0.04, 0.72], sho: [0.28, 1.22], feet: { l: [0.04, 0.2], r: [0.04, -0.2] }, hands: { l: [0.28, 0.16, 0.6], r: [0.28, -0.16, 0.6] } },
  // QB in the gun: knees flexed, hands out at the film's height for the snap
  QB: { hip: [0, 0.93], sho: [0.2, 1.45], feet: { l: [0.04, 0.21], r: [0.04, -0.21] }, hands: { l: [0.52, 0.08, 1.2], r: [0.52, -0.08, 1.2] } },
  // tackle: wide two-point, outside foot back, hands hanging in front of the knees ready to punch
  OT: { hip: [0, 0.78], sho: [0.42, 1.15], feet: { l: [-0.24, 0.4], r: [0.06, -0.32] }, hands: { l: [0.44, 0.25, 0.62], r: [0.46, -0.24, 0.66] } },
  // guard: wide, near square (a little stagger), same hands
  OG: { hip: [0, 0.77], sho: [0.4, 1.17], feet: { l: [-0.1, 0.4], r: [0.02, -0.4] }, hands: { l: [0.42, 0.24, 0.64], r: [0.44, -0.24, 0.68] } },
  // center: right hand on the ball, left forearm on the thigh
  C: { hip: [0, 0.78], sho: [0.55, 0.8], feet: { l: [-0.04, 0.4], r: [0.04, -0.4] }, hands: { l: [0.42, 0.24, 0.52], r: [0.7, -0.03, 0.14] } },
  TE: { hip: [0, 0.82], sho: [0.4, 1.2], feet: { l: [-0.25, 0.3], r: [0.05, -0.26] }, hands: { l: [0.42, 0.24, 0.66], r: [0.44, -0.22, 0.7] } },
  // interior DL: three-point, right hand down, right foot back, hips up
  DL: { hip: [0, 0.82], sho: [0.55, 0.7], feet: { l: [0.02, 0.3], r: [-0.26, -0.28] }, hands: { l: [0.46, 0.22, 0.46], r: [0.72, -0.18, 0.05] } },
  // edge: two-point (stand-up), outside foot back, hands up and ready
  EDGE: { hip: [0, 0.9], sho: [0.38, 1.22], feet: { l: [-0.36, 0.22], r: [0.16, -0.18] }, hands: { l: [0.44, 0.2, 0.76], r: [0.5, -0.16, 0.8] } },
  // linebacker: square and wide, hands in front above the knees
  LB: { hip: [0, 0.92], sho: [0.38, 1.35], feet: { l: [0.02, 0.4], r: [0.02, -0.4] }, hands: { l: [0.4, 0.22, 0.82], r: [0.4, -0.22, 0.82] } },
  // DB: tall athletic stance, slight stagger, hands at the waist
  DB: { hip: [0, 0.98], sho: [0.27, 1.46], feet: { l: [-0.14, 0.2], r: [0.1, -0.15] }, hands: { l: [0.2, 0.17, 0.92], r: [0.22, -0.17, 0.95] } },
};
// the mannequin's bone lengths (yd) — every hand-built body uses them, so a man doesn't change size between bodies
export const BONES = { thigh: 0.47, shin: 0.45, upper: 0.34, fore: 0.33, torso: 0.573 };
export function stanceJoints(spec) {
  const J = new Array(17).fill(null).map(() => [0, 0, 0]);
  J[11] = [spec.hip[0], 0.12, spec.hip[1]]; J[12] = [spec.hip[0], -0.12, spec.hip[1]];
  J[5] = [spec.sho[0], 0.21, spec.sho[1]]; J[6] = [spec.sho[0], -0.21, spec.sho[1]];
  const ank = { l: [spec.feet.l[0], spec.feet.l[1], 0.08], r: [spec.feet.r[0], spec.feet.r[1], 0.08] };
  [["l", 11, 13, 15, 1], ["r", 12, 14, 16, -1]].forEach(([s, h, k, a, side]) => {
    const [m, t] = ik2(J[h], ank[s], BONES.thigh, BONES.shin, [1, side * 0.35, 0]);
    J[k] = m; J[a] = t;
  });
  [["l", 5, 7, 9, 1], ["r", 6, 8, 10, -1]].forEach(([s, sh, e, w, side]) => {
    const [m, t] = ik2(J[sh], spec.hands[s], BONES.upper, BONES.fore, [-0.3, side * 0.8, -1]);
    J[e] = m; J[w] = t;
  });
  return J;
}
// the built-in stances (the library's first stance for each position starts from these)
export const STANCE_DEFAULTS = JSON.parse(JSON.stringify(STANCE_SPECS));
const STANCES = {};
Object.entries(STANCE_SPECS).forEach(([k, v]) => { STANCES[k] = stanceJoints(v); });
// The animation library's default stances (src/sim/anim/library.js) replace the built-in ones; a position
// with none in the library keeps its built-in stance.
export function setStanceSpecs(map) {
  Object.entries(STANCE_SPECS).forEach(([k, v]) => { STANCES[k] = stanceJoints((map && map[k]) || v); });
  Object.entries(map || {}).forEach(([k, v]) => { if (!STANCE_SPECS[k]) STANCES[k] = stanceJoints(v); });
}
const MIRROR = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15];

// world pose of a stance: root (scene xy), team forward (scene unit), lat (+ = his team's left of the ball)
export function stancePose(kind, root, teamF, lat) {
  const S = STANCES[kind]; if (!S) return null;
  return placeStance(S, root, teamF, lat);
}
// a stance straight from its spec (the library editor's live preview)
export const stancePoseFromSpec = (spec, root, teamF, lat) => placeStance(stanceJoints(spec), root, teamF, lat);
function placeStance(S, root, teamF, lat) {
  const J = lat < 0 ? MIRROR.map((m) => [S[m][0], -S[m][1], S[m][2]]) : S;
  const L = [-teamF[1], teamF[0]];
  return fixHead(J.map((q) => [root[0] + q[0] * teamF[0] + q[1] * L[0], root[1] + q[0] * teamF[1] + q[1] * L[1], q[2]]));
}
export const hasStance = (kind) => !!STANCES[kind];
export const STANCE_KINDS = Object.keys(STANCE_SPECS);

// Breathing before the snap: the chest rises and falls (shoulders, arms with them), the weight drifts a touch.
// Every man has his own pace (2.8–4.6 s a breath) and his own place in it, so nobody moves in step.
export function breathe(J, clock, seed) {
  const period = 2.8 + (seed % 1000) / 1000 * 1.8;
  const phase = ((seed >>> 10) % 1000) / 1000 * Math.PI * 2;
  const sway = 5.5 + ((seed >>> 20) % 100) / 100 * 3;
  const b = Math.sin((clock / period) * Math.PI * 2 + phase);
  const w = Math.sin((clock / sway) * Math.PI * 2 + phase * 1.7);
  const { F, L } = bodyFrame(J);
  const lift = 0.012 * b, out = 0.006 * b, drift = 0.008 * w;
  return J.map((q, i) => {
    const upper = i <= 10 ? 1 : i <= 12 ? 0.35 : 0;              // head + shoulders + arms, hips a little, legs not at all
    const arm = i >= 7 && i <= 10 ? 0.7 : 1;
    const k = upper * arm;
    return [q[0] + (F[0] * out + L[0] * drift) * k, q[1] + (F[1] * out + L[1] * drift) * k, q[2] + lift * k];
  });
}

// ---------------------------------------------------------------------------------------------- head
// A steady head on the shoulders, following the torso's lean. look (optional, scene unit [x, y]): where his eyes
// are (the sim's gaze / facing) — the face turns that way, no further than HEAD_TURN off the chest.
export const HEAD_TURN = 80 * Math.PI / 180;
export function fixHead(J, look) {
  const { F, L, sho, hip } = bodyFrame(J);
  const up = norm(sub(sho, hip));
  const head = add(add(sho, mul(up, 0.26)), mul(F, 0.05));
  let Fh = F, Lh = L;
  if (look) {
    let a = Math.atan2(look[1], look[0]) - Math.atan2(F[1], F[0]);
    while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
    a = Math.max(-HEAD_TURN, Math.min(HEAD_TURN, a));
    const c = Math.cos(a), sn = Math.sin(a);
    Fh = [F[0] * c - F[1] * sn, F[0] * sn + F[1] * c, 0]; Lh = [-Fh[1], Fh[0], 0];
  }
  const out = J.slice();
  out[0] = add(add(head, mul(Fh, 0.11)), mul(up, -0.02));
  out[1] = add(add(add(head, mul(Fh, 0.09)), mul(Lh, 0.035)), mul(up, 0.02));
  out[2] = add(add(add(head, mul(Fh, 0.09)), mul(Lh, -0.035)), mul(up, 0.02));
  out[3] = add(head, mul(Lh, 0.085));
  out[4] = add(head, mul(Lh, -0.085));
  return out;
}

// ---------------------------------------------------------------------------------------------- arms
const armLens = (J, s, e, w) => [Math.max(0.24, Math.min(0.36, len(sub(J[e], J[s])))), Math.max(0.22, Math.min(0.34, len(sub(J[w], J[e]))))];

// Put one arm's wrist at a target (elbows down and out by default). side: "l" | "r"
export function setArm(J, side, target, poleExtra) {
  const [s, e, w] = side === "l" ? [5, 7, 9] : [6, 8, 10];
  const { L } = bodyFrame(J);
  const out = side === "l" ? L : mul(L, -1);
  const pole = norm(add(add(mul(UP, -1), mul(out, 0.8)), poleExtra || [0, 0, 0]));
  const [l1, l2] = armLens(J, s, e, w);
  const [m, t] = ik2(J[s], target, l1, l2, pole);
  J[e] = m; J[w] = t;
}

// blend two poses' arms only (joints 5..10 untouched for shoulders; elbows + wrists blended)
// (mixing joint by joint folds the arm mid-blend: each arm is re-solved to the overlay's bone lengths, bending
// the way the mixed elbow points)
export function blendArms(base, over, w) {
  if (w <= 0) return base;
  const out = base.slice();
  const k = Math.min(1, w);
  [[5, 7, 9], [6, 8, 10]].forEach(([s, e, h]) => {
    const em = lerp3(base[e], over[e], k), wm = lerp3(base[h], over[h], k);
    if (k >= 1) { out[e] = em; out[h] = wm; return; }
    const l1 = len(sub(over[e], over[s])), l2 = len(sub(over[h], over[e]));
    const m = mid(out[s], wm);
    const [e2, w2] = ik2(out[s], wm, l1, l2, sub(em, m));
    out[e] = e2; out[h] = w2;
  });
  return out;
}

// Pass pro / block hands. ctx: { threat: world point of the nearest rusher's chest or null, threatDist, engagedAt: world
// point of the man he's engaged with or null }. Returns the wrist targets [left, right].
export function blockHands(J, ctx) {
  const { F, L, sho } = bodyFrame(J);
  const chestZ = sho[2] - 0.16;
  const ready = (side) => add(add([sho[0], sho[1], chestZ], mul(F, 0.34)), mul(L, side * 0.17));
  let l = ready(1), r = ready(-1);
  const toward = (tgt, k) => { const d = sub([tgt[0], tgt[1], chestZ], [sho[0], sho[1], chestZ]); const n = norm([d[0], d[1], 0]); return n.map((v) => v * k); };
  if (ctx.engagedAt) {
    // hands inside on his chest: a little short of his body centre
    const tgt = [ctx.engagedAt[0], ctx.engagedAt[1], chestZ];
    const n = toward(tgt, 1); const sideV = [-n[1], n[0], 0];
    const c = sub(tgt, mul(n, 0.28));
    l = add(c, mul(sideV, 0.15)); r = add(c, mul(sideV, -0.15));
  } else if (ctx.threat && ctx.threatDist < 2.2) {
    // the punch: hands fire at him as he closes (fully out by ~1 yd)
    const e = Math.max(0, Math.min(1, (2.2 - ctx.threatDist) / 1.2));
    const n = toward(ctx.threat, 1);
    l = add(l, mul(n, 0.26 * e)); r = add(r, mul(n, 0.26 * e));
  }
  return [l, r];
}

// The ball tucked high and tight on one side ("l" | "r"): wrist at the ribs, ball under the forearm
// High and tight (user 2026-12-16: "ball carriers should hold ball high and tight"): the hand up by his chest,
// just outside the middle, so the ball sits against the pec with the elbow pinned to his side.
export function tuckTarget(J, side) {
  const { F, L, sho } = bodyFrame(J);
  const s = side === "l" ? 1 : -1;
  return add(add([sho[0], sho[1], sho[2] - 0.2], mul(F, 0.17)), mul(L, s * 0.07));
}
// the tuck on that arm: elbow down and in against his ribs (not flared out)
export function tuckArm(J, side) {
  const { L } = bodyFrame(J);
  const out = side === "l" ? L : mul(L, -1);
  setArm(J, side, tuckTarget(J, side), mul(out, -0.65));
}
// The ball's spot for a tuck: just in front of that wrist
export function tuckBall(J, side) {
  const { F } = bodyFrame(J);
  const w = side === "l" ? J[9] : J[10];
  return add(add(w, mul(F, 0.04)), [0, 0, 0.03]);
}

// The back at the mesh (user, 2026-12-15, with a photo of a gun zone mesh): the inside arm (the QB's side) UP —
// elbow up and out, forearm flat across the chest — the outside arm low, palm up, under the belly: the pocket
// the ball goes into from the side. mode: "open" (coming to the mesh) · "ride" (the QB's ball is in his belly:
// the top arm comes down over it, soft — the QB still has it) · "clamp" (it's his: both arms close on it).
// (true / false = "clamp" / "open".) Returns the pocket: the ball's spot in his belly.
export function meshArms(J, insideSide, mode) {
  if (mode === true) mode = "clamp"; else if (!mode) mode = "open";
  const { F, L, sho, hip } = bodyFrame(J);
  const s = insideSide === "l" ? 1 : -1;
  const pocket = add(add(add(hip, mul(F, 0.21)), mul(L, s * 0.02)), [0, 0, 0.27]);
  let inT, outT;
  if (mode === "open") {
    inT = add(add([sho[0], sho[1], sho[2] - 0.1], mul(F, 0.22)), mul(L, -s * 0.12));
    outT = add(add(pocket, mul(L, -s * 0.03)), [0, 0, -0.13]);
  } else if (mode === "ride") {
    inT = add(add(pocket, mul(L, -s * 0.06)), add(mul(F, 0.02), [0, 0, 0.12]));
    outT = add(add(pocket, mul(L, -s * 0.03)), [0, 0, -0.1]);
  } else {
    inT = add(pocket, [0, 0, 0.08]);
    outT = add(pocket, [0, 0, -0.04]);
  }
  const outSide = insideSide === "l" ? "r" : "l";
  const outward = mul(L, s); // toward his inside
  setArm(J, insideSide, inT, mode === "clamp" ? null : add(mul(UP, 1.6), mul(outward, 0.4)));
  setArm(J, outSide, outT);
  return pocket;
}

// The QB's hands: "snap" out front for the ball, "hold" ball at the chest, "give" reaching to a point (the
// back's belly). Returns the ball's spot.
export function qbHands(J, mode, giveAt) {
  const { F, L, sho } = bodyFrame(J);
  let c;
  if (mode === "snap") c = add([sho[0], sho[1], sho[2] - 0.34], mul(F, 0.42));
  else if (mode === "give" && giveAt) {
    const d = sub([giveAt[0], giveAt[1], 0], [sho[0], sho[1], 0]);
    const reach = Math.min(0.55, Math.hypot(d[0], d[1]));
    const n = norm(d);
    c = add([sho[0], sho[1], sho[2] - 0.45], mul(n, reach));
  } else c = add([sho[0], sho[1], sho[2] - 0.3], mul(F, 0.24));
  setArm(J, "l", add(c, mul(L, 0.07)));
  setArm(J, "r", add(c, mul(L, -0.07)));
  return c;
}

// ---------------------------------------------------------------------------------------------- feet
// Leg IK for one side to an ankle target, the knee pointing the way the clip had it.
export function setLeg(J, side, target, poleHint) {
  const [h, k, a] = side === "l" ? [11, 13, 15] : [12, 14, 16];
  const l1 = Math.max(0.36, Math.min(0.55, len(sub(J[k], J[h]))));
  const l2 = Math.max(0.36, Math.min(0.55, len(sub(J[a], J[k]))));
  const pole = poleHint || sub(J[k], mid(J[h], J[a]));
  const { F } = bodyFrame(J);
  const [m, t] = ik2(J[h], target, l1, l2, len(pole) > 0.02 ? pole : F);
  J[k] = m; J[a] = t;
}

// Legs move the man. Feet are either planted (they don't move at all) or stepping; the sim moves the body and
// the feet keep up by stepping, at a pace that grows with speed. Run over a player's frames in order; `feet`
// keeps the state between frames.
//   J        this frame's pose from the clip (its legs only say where each foot should be relative to the hips)
//   rootVel  the sim's velocity (scene yd/s)
//   A foot steps when it falls too far from where the clip wants it, or — on the move — when it's been down long
//   enough and the other foot is down; it lands ahead of where the body will be (the faster, the further).
//   If a planted foot is out of reach, the hips sink a little rather than the foot sliding.
// Running gait (user, 2026-12-15 tester: feet landing ahead of the hips, hips sinking, arms out of step): a gait
// clock. Left lands, then right half a cycle later; each foot is down for the contact time, then swings to land
// just ahead of where the hips will be. Step length and contact time come from speed (a jog: short steps, long
// contacts; a sprint: ~1.75 yd steps, ~0.06 s on the ground, a flight phase between).
// contact time = contactLen / (speed + contactSpeed0): a walk / slow jog always has a foot down, a sprint flies
export const GAIT = { stepBase: 0.42, stepPerSpeed: 0.155, stepMax: 1.75, contactLen: 1.1, contactSpeed0: 0.8, minContact: 0.06, lift: 0.05, liftPerSpeed: 0.028, liftMax: 0.3, start: 0.9, stop: 0.6 };
// Style (style.js, feet.style / feet.chop set by the animator / the run): stride from height, speed rating and how
// easy he's going (effort), choppier while braking into a break.
const wrap1 = (x) => x - Math.floor(x);
export function stepFeet(J, feet, rootVel, dt, opts = {}) {
  const speed = Math.hypot(rootVel[0], rootVel[1]);
  // his acceleration (smoothed), so a step lands where he'll really be — slowing to a stop, not a yard past it
  if (feet.pv) {
    const k = 1 - Math.exp(-dt / 0.05);
    const a = [(rootVel[0] - feet.pv[0]) / dt, (rootVel[1] - feet.pv[1]) / dt];
    feet.acc = feet.acc ? [feet.acc[0] + (a[0] - feet.acc[0]) * k, feet.acc[1] + (a[1] - feet.acc[1]) * k] : a;
  }
  feet.pv = [rootVel[0], rootVel[1]];
  const ahead = (T) => {
    const acc = feet.acc || [0, 0];
    const along = speed > 0.05 ? (acc[0] * rootVel[0] + acc[1] * rootVel[1]) / speed : 0;
    const Tm = along < -0.5 ? Math.min(T, speed / -along) : T; // he stops before then
    return [rootVel[0] * Tm + acc[0] * Tm * Tm / 2, rootVel[1] * Tm + acc[1] * Tm * Tm / 2];
  };
  if (opts.free) { feet.l = { pos: J[15].slice(), swing: null, down: 0 }; feet.r = { pos: J[16].slice(), swing: null, down: 0 }; feet.phase = null; return J; }
  const { F, L } = bodyFrame(J);
  const hipMid = mid(J[11], J[12]);
  const root = [hipMid[0], hipMid[1], 0];
  feet.moving = feet.moving ? speed > GAIT.stop : speed > GAIT.start;
  const moving = feet.moving;
  const sides = { l: 15, r: 16 };
  // where the pose wants each foot, relative to the hips; on the move, kept under him (its width, a short reach)
  const want = (s) => {
    const a = J[sides[s]];
    if (!moving) return [a[0], a[1], Math.max(0.06, Math.min(0.1, a[2]))];
    const d = [a[0] - root[0], a[1] - root[1]];
    const lat = Math.max(-0.42, Math.min(0.42, d[0] * L[0] + d[1] * L[1]));
    const fwd = Math.max(-0.12, Math.min(0.12, d[0] * F[0] + d[1] * F[1]));
    return [root[0] + F[0] * fwd + L[0] * lat, root[1] + F[1] * fwd + L[1] * lat, 0.08];
  };
  ["l", "r"].forEach((s) => { if (!feet[s]) feet[s] = { pos: want(s), swing: null, down: 0 }; });
  const swingTo = (f, s, remain, tc) => {
    const w = want(s);
    const d = ahead(remain + tc / 2);
    return [w[0] + d[0], w[1] + d[1], w[2]];
  };
  const moveSwing = (f, s, lift, aim) => {
    f.swing.t += dt;
    const u = Math.min(1, f.swing.t / f.swing.T);
    const e = u * u * (3 - 2 * u);
    if (aim) f.swing.to = lerp3(f.swing.to, aim, 0.35);
    f.pos = lerp3(f.swing.from, f.swing.to, e);
    f.pos[2] = f.swing.to[2] + Math.sin(Math.PI * u) * lift;
    return u;
  };
  if (moving) {
    const st = feet.style || NEUTRAL;
    const easy = 1 + STYLE.effort.easyStride * (1 - Math.min(1, effortOf(speed, st))) * Math.min(1, speed / 4);
    const stepLen = Math.max(0.5, Math.min(GAIT.stepMax * st.stride, (GAIT.stepBase + GAIT.stepPerSpeed * speed) * st.stride * easy * (1 - (feet.chop || 0))));
    const ts = stepLen / Math.max(0.5, speed);                       // landing to landing (one foot, then the other)
    const tc = Math.max(GAIT.minContact, Math.min(GAIT.contactLen / (speed + GAIT.contactSpeed0), ts * 1.2));
    const c = Math.min(0.95, tc / (2 * ts));                         // share of the cycle each foot is down
    const lift = Math.min(GAIT.liftMax, GAIT.lift + GAIT.liftPerSpeed * speed);
    if (feet.phase == null) {
      // starting off: the foot further behind lifts first
      const back = (s) => (feet[s].pos[0] - root[0]) * F[0] + (feet[s].pos[1] - root[1]) * F[1];
      // (feet.first: the animator's call — the zone back's first step is his inside foot)
      const lFirst = feet.first ? feet.first === "l" : back("l") <= back("r");
      feet.phase = lFirst ? c : wrap1(0.5 + c);
      feet.first = null;
    }
    feet.phase = wrap1(feet.phase + dt / (2 * ts));
    const start = { l: 0, r: 0.5 };
    ["l", "r"].forEach((s) => {
      const f = feet[s];
      const into = wrap1(feet.phase - start[s]);                     // how far into this foot's cycle
      const down = into < c;
      if (down) {
        if (f.swing) {
          // slowing down widens the "down" window: a foot still in the air finishes its step (~4 frames) instead of
          // snapping to where it was going
          if (f.swing.t + dt < f.swing.T - 1e-6) {
            f.swing.T = Math.min(f.swing.T, f.swing.t + 0.07);
            // stopped dead (a collision in the sim): a step aimed a yard past where he is now comes down under him
            const w = want(s);
            const far = Math.hypot(f.swing.to[0] - w[0], f.swing.to[1] - w[1]) > 0.6;
            if (far) f.swing.T = Math.max(f.swing.T, f.swing.t + 0.12);
            if (moveSwing(f, s, lift, far ? w : null) < 1) return;
          }
          f.pos = f.swing.to.slice(); f.swing = null; f.down = 0; // it lands
        }
        f.down += dt;
        return;
      }
      const remain = (1 - into) * 2 * ts;                            // time until it lands
      if (!f.swing) f.swing = { from: f.pos.slice(), to: swingTo(f, s, remain, tc), t: 0, T: Math.max(0.05, remain) };
      else f.swing.T = Math.max(f.swing.t + dt, f.swing.t + remain);
      moveSwing(f, s, lift, swingTo(f, s, remain, tc));
    });
  } else {
    feet.phase = null;
    ["l", "r"].forEach((s) => {
      const f = feet[s], o = feet[s === "l" ? "r" : "l"];
      if (f.swing) { const u = moveSwing(f, s, 0.06, want(s)); if (u >= 1) { f.swing = null; f.down = 0; } return; }
      f.down += dt;
      const w = want(s);
      const off = Math.hypot(f.pos[0] - w[0], f.pos[1] - w[1]);
      if (off > 0.16 && (!o.swing || off > 0.32)) f.swing = { from: f.pos.slice(), to: [w[0] + rootVel[0] * 0.2, w[1] + rootVel[1] * 0.2, w[2]], t: 0, T: 0.2 };
    });
  }
  // sink the hips if a planted foot is out of reach
  const reach = (h, a) => len(sub(J[a === 15 ? 13 : 14], J[h])) + len(sub(J[a], J[a === 15 ? 13 : 14]));
  let drop = 0;
  [[11, 15, "l"], [12, 16, "r"]].forEach(([h, a, s]) => {
    const need = len(sub(feet[s].pos, J[h])) - reach(h, a) * 0.97;
    if (need > drop) drop = need;
  });
  drop = Math.min(0.14, drop);
  const out = drop > 0 ? J.map((q) => [q[0], q[1], q[2] - drop]) : J.slice();
  [["l", 11, 13, 15], ["r", 12, 14, 16]].forEach(([s, h, k, a]) => setLeg(out, s, feet[s].pos, sub(J[k], mid(J[h], J[a]))));
  return out;
}

// Receiver attacking the ball: both hands go out to it (thumbs together above the chest, pinkies below), from
// ~0.5 s before it gets there. ball = its world spot; returns nothing (sets the arms).
export function catchHands(J, ball) {
  const { L, sho } = bodyFrame(J);
  const d = sub(ball, sho);
  const dist = len(d);
  const n = norm(d);
  const reach = Math.min(dist, 0.6);
  const c = add(sho, mul(n, reach));
  setArm(J, "l", add(c, mul(L, 0.07)), mul(n, -0.5));
  setArm(J, "r", add(c, mul(L, -0.07)), mul(n, -0.5));
}
