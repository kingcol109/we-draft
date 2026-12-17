// src/sim/anim/tackle.js — tackles, broken tackles and getting up, built in code from the contact (user, 2026-12-16:
// "tackle animations trigger based on momentum. if a defender comes in under control he wraps. if he tries to
// initiate the tackle away from his body he goes for the ankles. if a defender flies in at full speed without
// breaking down a bigger hit occurs … tackling from different angles and different speeds should look different,
// same as getting tackled … also a good animation for broken tackles for both ball carrier and defender").
//
// Film references (Motion Lab, Arkansas–Tennessee 2026 wk 6):
//   wrap / low tackle  mxqn7qztv2da @ 2.57–3.59 s (LB: triggers, hips to ~0.65 of standing, chest ~33° forward,
//                      hits low and goes horizontal with the carrier inside ~0.5 s)
//   pursuit tackle     mxqn9t7c3a3k @ 2.64–5.29 s (DB: drives at ~7 yd/s with hips ~0.75, chest ~35°), gets up
//                      @ 7.04–7.92 s
//   sack               mxqmh12vr1eo @ 1.05–2.47 s (DL: hands up to the shoulders closing, hits from the side, both
//                      on the ground ~0.7 s after contact)
// (the ground phase of those clips is a pile — the tracking breaks — so the falls are built, not copied)
//
// The kind comes from the contact (tackleStyle — kept separate so the game side can use the same read later):
//   ankles  a dive, or a tackle started from out at the edge of his reach: he lays out for the legs, the carrier's
//           feet are caught and he pitches forward over them
//   hit     full speed (near his top speed, not slowed to break down) and closing hard: a shoulder through him —
//           the carrier is knocked the way the hit goes, off his feet
//   wrap    under control: fit, wrap, drive, take him down
// and the angle: front (squared up), side, behind (chasing). Which way the two go down is their momentum together
// (mass × velocity, plus the tackler's drive): the carrier falls forward (face down), back (on his back) or to a
// side by where that goes against the way he was running; the tackler ends on top of him — or, when the carrier's
// momentum wins head on, under him on his back.
import { add, sub, mul, norm, lerp3, ik2, BONES } from "./procedural.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angWrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const sm = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const g2 = (a) => [a[0], a[1]];
const n2 = (a) => { const l = Math.hypot(a[0], a[1]); return l > 1e-6 ? [a[0] / l, a[1] / l] : [1, 0]; };
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];
const yawOf = (v) => Math.atan2(v[1], v[0]);
const dirY = (y) => [Math.cos(y), Math.sin(y)];
const at = (p, z) => [p[0], p[1], z];
const plus = (p, v, k) => [p[0] + v[0] * k, p[1] + v[1] * k];

// Tunables (yd, s, rad)
export const TACKLE = {
  // started away from his body → the ankles: a dive; contact from past his normal reach (the sim resolves a tackle the
  // moment he gets within reach, ~0.95–1.1 yd, so this is for when a user can start one early); or reaching across a
  // carrier who is getting by him (this fast across his face, not squared up)
  reachFrom: 1.15, reachLateral: 3.5, reachOff: 0.55, // (…and his chest this far off the line to him, rad: not squared up)
  hitSpeed: 6.0,        // a hit: at least this fast…
  hitOfPeak: 0.86,      // …this share of the fastest he was going in the last second (he didn't break down)…
  hitClosing: 4.5,      // …and closing this hard
  controlSpeed: 3.6,    // slower than this into the contact: a drive tackle (fit, run his feet, take him down)
  standHip: 0.93, lieZ: 0.15, onTopZ: 0.36,
  getUp: 0.85,          // s on the ground before the tackler starts up (the carrier a little later)
};
const POS_MASS = { OT: 315, OG: 315, C: 305, DL: 300, EDGE: 255, TE: 250, LB: 238, RB: 215, QB: 220, WR: 200, DB: 195 };
export const massOf = (key, body) => (body && body.weight) || POS_MASS[key] || 220;

// The read of a contact (scene units). d / c: { pos, vel, peak (his top speed over the last second), key, body }
// ev: the sim's tackle event (dive, closing). Returns { kind, angle, side, n, dist, sD, sC, hC }
export function tackleStyle(d, c, ev) {
  const v = [c.pos[0] - d.pos[0], c.pos[1] - d.pos[1]];
  const dist = Math.hypot(v[0], v[1]);
  const sD = Math.hypot(d.vel[0], d.vel[1]), sC = Math.hypot(c.vel[0], c.vel[1]);
  const n = dist > 0.05 ? [v[0] / dist, v[1] / dist] : n2(d.vel);
  const hC = sC > 1 ? n2(c.vel) : c.face ? n2(c.face) : [-n[0], -n[1]];
  const closing = ev && ev.closing != null ? ev.closing : dot2(sub2(d.vel, c.vel), n);
  const ca0 = dot2(hC, [-n[0], -n[1]]);
  const lateral = ev && ev.lateral != null ? ev.lateral : Math.abs(cross2(sub2(c.vel, d.vel), n));
  let kind = "wrap";
  if ((ev && ev.dive) || dist > TACKLE.reachFrom || (lateral > TACKLE.reachLateral && ca0 < 0.45 && (ev && ev.approach != null ? ev.approach : 1) > TACKLE.reachOff)) kind = "ankles";
  else if (sD >= TACKLE.hitSpeed && sD >= TACKLE.hitOfPeak * (d.peak || sD) && closing >= TACKLE.hitClosing) kind = "hit";
  const ca = dot2(hC, [-n[0], -n[1]]);
  const angle = ca > 0.45 ? "front" : ca < -0.45 ? "behind" : "side";
  // which side of him the tackler comes from (+1 his left)
  const side = Math.sign(cross2(hC, [-n[0], -n[1]])) || 1;
  return { kind, angle, side, n, dist, sD, sC, hC, control: sD < TACKLE.controlSpeed, dive: !!(ev && ev.dive) };
}
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];

// ------------------------------------------------------------------------------------------ the rig
// A whole body from a few numbers: pelvis P (world), yaw / pitch (+ = chest forward, π/2 = face down) / roll (+ = tipped
// to his left), and where each foot and hand go. Limb spots:
//   { w: [x, y, z] }          a world point
//   { b: [f, l, u] }          from the pelvis (legs) / the shoulders' middle (arms), in his tipped body's axes
//   { g: [f, l] }             a foot on the ground, from under the pelvis along his (untipped) yaw
function axesOf(yaw, pitch, roll) {
  const F0 = [Math.cos(yaw), Math.sin(yaw), 0], L0 = [-Math.sin(yaw), Math.cos(yaw), 0], U0 = [0, 0, 1];
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const U1 = add(mul(U0, cp), mul(F0, sp)), F1 = sub(mul(F0, cp), mul(U0, sp));
  const U = add(mul(U1, cr), mul(L0, sr)), L = sub(mul(L0, cr), mul(U1, sr));
  return { F: F1, L, U, F0, L0 };
}
function limbAt(spec, base, ax, P) {
  if (!spec) return null;
  if (spec.w) return spec.w;
  if (spec.g) return [P[0] + ax.F0[0] * spec.g[0] + ax.L0[0] * spec.g[1], P[1] + ax.F0[1] * spec.g[0] + ax.L0[1] * spec.g[1], 0.08];
  const b = spec.b;
  return add(add(add(base, mul(ax.F, b[0])), mul(ax.L, b[1])), mul(ax.U, b[2]));
}
function build(k) {
  const ax = axesOf(k.yaw, k.pitch, k.roll);
  const P = k.P;
  const J = new Array(17).fill(null).map(() => [0, 0, 0]);
  J[11] = add(P, mul(ax.L, 0.12)); J[12] = add(P, mul(ax.L, -0.12));
  const S = add(P, mul(ax.U, BONES.torso));
  J[5] = add(S, mul(ax.L, 0.21)); J[6] = add(S, mul(ax.L, -0.21));
  const legs = k.legsW, arms = k.armsW;
  [["l", 11, 13, 15], ["r", 12, 14, 16]].forEach(([s, h, kn, a]) => {
    const t = legs[s];
    const pole = add(ax.F, mul(ax.U, 0.15));
    const [m, e] = ik2(J[h], t, BONES.thigh, BONES.shin, pole);
    J[kn] = m; J[a] = e;
  });
  [["l", 5, 7, 9, 1], ["r", 6, 8, 10, -1]].forEach(([s, sh, el, w, sg]) => {
    const pole = norm(add(mul(ax.U, -1), mul(ax.L, 0.8 * sg)));
    const [m, e] = ik2(J[sh], arms[s], BONES.upper, BONES.fore, pole);
    J[el] = m; J[w] = e;
  });
  // the head along the spine, the face the way his chest faces (down when face down, up on his back)
  const head = add(S, mul(ax.U, 0.26));
  J[0] = add(add(head, mul(ax.F, 0.11)), mul(ax.U, -0.02));
  J[1] = add(add(add(head, mul(ax.F, 0.09)), mul(ax.L, 0.035)), mul(ax.U, 0.02));
  J[2] = add(add(add(head, mul(ax.F, 0.09)), mul(ax.L, -0.035)), mul(ax.U, 0.02));
  J[3] = add(head, mul(ax.L, 0.085)); J[4] = add(head, mul(ax.L, -0.085));
  // nothing through the ground: a body lying on the grass sits on it
  let lo = Infinity;
  for (let i = 0; i < 17; i++) lo = Math.min(lo, J[i][2] - (i <= 4 ? 0.1 : i === 11 || i === 12 || i === 5 || i === 6 ? 0.12 : 0.05));
  if (lo < 0) for (let i = 0; i < 17; i++) J[i] = [J[i][0], J[i][1], J[i][2] - lo];
  return { J, ax, S };
}

// one keyframe: u (s from contact), P, yaw, pitch, roll, legs {l, r}, arms {l, r} (limb specs)
const K = (u, P, yaw, pitch, roll, legs, arms, extra) => ({ u, P, yaw, pitch, roll, legs, arms, ...extra });
const LEGS_STAND = { l: { g: [0, 0.14] }, r: { g: [0, -0.14] } };
const LEGS_LIE = { l: { b: [0.03, 0.15, -0.9] }, r: { b: [-0.03, -0.13, -0.89] } };
const ARMS_LOOSE = { l: { b: [0.08, 0.22, -0.55] }, r: { b: [0.08, -0.22, -0.55] } };

// evaluate a track at u: the numbers eased between keys; the limbs resolved on both keys' terms and blended
function evalTrack(keys, u, ctx) {
  let i = 0; while (i < keys.length - 1 && u > keys[i + 1].u) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
  const w = b === a || u <= a.u ? (u >= b.u ? 1 : 0) : sm((u - a.u) / (b.u - a.u));
  const k = {
    P: lerp3(a.P, b.P, w), yaw: a.yaw + angWrap(b.yaw - a.yaw) * w, pitch: a.pitch + (b.pitch - a.pitch) * w, roll: a.roll + (b.roll - a.roll) * w,
  };
  const ax = axesOf(k.yaw, k.pitch, k.roll);
  const S = add(k.P, mul(ax.U, BONES.torso));
  const res = (spec, base) => (typeof spec === "function" ? spec(ctx, u) : limbAt(spec, base, ax, k.P));
  k.legsW = {}; k.armsW = {};
  for (const s of ["l", "r"]) {
    k.legsW[s] = lerp3(res(a.legs[s], k.P), res(b.legs[s], k.P), w);
    k.armsW[s] = lerp3(res(a.arms[s], S), res(b.arms[s], S), w);
  }
  k.tag = w < 0.5 ? a.tag : b.tag;
  return k;
}

// ------------------------------------------------------------------------------------------ a tackle
// D / C: { id, key, body, pos (scene xy at contact), vel (scene yd/s just before), peak, face (scene unit) }
// Returns { style, carrier: keys, tackler: keys, pose(role, u) → { J, ball?, mode } }
export function planTackle(ev, D, C, seed = 1) {
  const st = tackleStyle(D, C, ev);
  const rnd = mulberry(seed);
  const jit = (a) => (rnd() * 2 - 1) * a;
  const mD = massOf(D.key, D.body), mC = massOf(C.key, C.body);
  const { n, hC, kind } = st;
  const perp = [-n[1], n[0]];
  // the pile's way: the two momenta together, plus the tackler's drive through him
  const Pm = [(D.vel[0] * mD + C.vel[0] * mC) / (mD + mC), (D.vel[1] * mD + C.vel[1] * mC) / (mD + mC)];
  const push = kind === "hit" ? 2.2 + 0.15 * st.sD : kind === "wrap" ? (st.control ? 1.4 : 0.8) : 0;
  let V = kind === "ankles" ? [C.vel[0] * 0.85 + n[0] * 0.4, C.vel[1] * 0.85 + n[1] * 0.4] : [Pm[0] + n[0] * push, Pm[1] + n[1] * push];
  if (Math.hypot(V[0], V[1]) < 0.5) V = kind === "ankles" ? hC : n;
  const sp = Math.hypot(V[0], V[1]);
  const dF = n2(V);
  // the carrier's fall, against the way he was going
  const fc = dot2(dF, hC);
  const cMode = kind === "ankles" ? "forward" : fc > 0.4 ? "forward" : fc < -0.35 ? "back" : "side";
  const cRoll = cMode === "side" ? (cross2(hC, dF) > 0 ? 1 : -1) : 0;
  // head on, his momentum beat the tackler's: the tackler goes down under him
  const under = kind !== "ankles" && dot2(dF, n) < -0.25;
  const T = kind === "hit" ? clamp(0.6 - 0.02 * sp, 0.42, 0.6) : kind === "ankles" ? clamp(0.82 - 0.04 * st.sC, 0.5, 0.8) : st.control && st.angle === "front" ? 1.05 : clamp(0.95 - 0.06 * sp, 0.55, 0.92);
  const Dd = kind === "hit" ? clamp(0.8 + 0.22 * sp, 0.9, 2.6) : kind === "ankles" ? clamp(0.5 + 0.2 * st.sC, 0.6, 2.0) : clamp(0.35 + 0.18 * sp, 0.35, 1.7);
  const Cp = C.pos, Dp = D.pos;
  const C1 = plus(Cp, kind === "ankles" ? hC : dF, Dd);
  const yawC0 = yawOf(hC);
  const yawCF = cMode === "forward" ? yawOf(kind === "ankles" ? hC : dF) + jit(0.25) : cMode === "back" ? yawOf([-dF[0], -dF[1]]) + jit(0.25) : yawC0 + jit(0.2);
  const pitchCF = cMode === "forward" ? 1.45 : cMode === "back" ? -1.38 : 0.12;
  const rollCF = cMode === "side" ? 1.32 * cRoll : jit(0.12);
  const cZ = under ? TACKLE.onTopZ : TACKLE.lieZ;
  // ---- the carrier
  const cArmsFall = cMode === "forward" ? { l: { b: [0.3, 0.22, 0.3] }, r: { b: [0.3, -0.22, 0.3] } }
    : cMode === "back" ? { l: { b: [-0.05, 0.5, 0.12] }, r: { b: [-0.05, -0.5, 0.12] } }
      : { l: { b: [0.25, 0.2 * cRoll, 0.25] }, r: { b: [0.3, -0.25 * cRoll, -0.1] } };
  const cLegsRun = { l: { g: [-0.12, 0.14] }, r: { g: [0.22, -0.14] } };
  const pin = (k) => ({ w: at(plus(Cp, perp, k), 0.08) });
  const ck = [K(0, at(Cp, 0.9), yawC0, 0.14, 0, cLegsRun, ARMS_LOOSE, { tag: "contact" })];
  if (kind === "hit") {
    // knocked off his feet the way the hit goes: the hips jump, the upper body whips back, arms fly out
    const whip = cMode === "back" ? -0.55 : cMode === "forward" ? 0.45 : 0.1;
    ck.push(K(0.11, at(plus(Cp, dF, 0.55 + 0.04 * sp), 1.0), yawC0 + angWrap(yawCF - yawC0) * 0.3, whip, rollCF * 0.3,
      { l: { b: [0.3, 0.16, -0.78] }, r: { b: [0.12, -0.16, -0.84] } }, { l: { b: [-0.1, 0.48, 0.15] }, r: { b: [-0.1, -0.48, 0.15] } }, { tag: "launched" }));
    ck.push(K(T * 0.62, at(plus(Cp, dF, Dd * 0.8), 0.6), yawC0 + angWrap(yawCF - yawC0) * 0.75, pitchCF * 0.62, rollCF * 0.6,
      { l: { b: [0.35, 0.18, -0.75] }, r: { b: [0.2, -0.16, -0.82] } }, cArmsFall, { tag: "falling" }));
  } else if (kind === "ankles") {
    // his feet are caught: he stumbles a step, pitches forward over them and reaches for the ground
    ck.push(K(0.13, at(plus(Cp, hC, 0.4), 0.86), yawC0, 0.38, jit(0.1), { l: pin(0.12), r: { g: [0.55, -0.12] } }, { l: { b: [0.35, 0.3, -0.2] }, r: { b: [0.35, -0.3, -0.2] } }, { tag: "tripped" }));
    ck.push(K(T * 0.55, at(plus(Cp, hC, Dd * 0.55), 0.55), yawC0 + angWrap(yawCF - yawC0) * 0.5, 0.95, jit(0.15), { l: { w: at(plus(Cp, hC, 0.25), 0.15) }, r: { w: at(plus(plus(Cp, hC, 0.3), perp, -0.2), 0.2) } }, { l: { b: [0.45, 0.25, 0.2] }, r: { b: [0.45, -0.25, 0.2] } }, { tag: "falling" }));
  } else {
    // wrapped: absorbs it, gets driven, the legs buckle, down
    const absorb = cMode === "back" ? -0.18 : cMode === "forward" ? 0.32 : 0.1;
    ck.push(K(0.12, at(plus(Cp, dF, 0.15), 0.86), yawC0 + angWrap(yawCF - yawC0) * 0.15, absorb, rollCF * 0.12, { l: pin(0.14), r: pin(-0.14) }, ARMS_LOOSE, { tag: "wrapped" }));
    if (st.control && st.angle === "front") ck.push(K(T * 0.45, at(plus(Cp, dF, Dd * 0.4), 0.82), yawC0, absorb * 1.2, rollCF * 0.15,
      { l: { g: [-0.35, 0.15] }, r: { g: [0.05, -0.15] } }, ARMS_LOOSE, { tag: "driven" }));
    ck.push(K(T * 0.6, at(plus(Cp, dF, Dd * 0.62), 0.6), yawC0 + angWrap(yawCF - yawC0) * 0.55, pitchCF * 0.5, rollCF * 0.5,
      { l: { b: [0.25, 0.16, -0.7] }, r: { b: [0.05, -0.15, -0.85] } }, cArmsFall, { tag: "buckling" }));
  }
  ck.push(K(T, at(C1, cZ), yawCF, pitchCF, rollCF, LEGS_LIE, cArmsFall, { tag: "down" }));
  ck.push(K(T + 0.14, at(plus(C1, kind === "ankles" ? hC : dF, 0.08), cZ - 0.02), yawCF, pitchCF * 1.03, rollCF, LEGS_LIE, cArmsFall, { tag: "down" }));

  // ---- the tackler
  const yawN = yawOf(n);
  const yawT = yawOf(n2([n[0] * 0.6 + dF[0] * 0.4, n[1] * 0.6 + dF[1] * 0.4])) + jit(0.2);
  const tDir = dirY(yawT);
  // his arms around the carrier's thighs (user 2026-12-16: "clean tackles … more of a wrap around the thighs"): each
  // hand to the back of the thigh on its side, a bit above mid-thigh, from the carrier's built pose at that moment —
  // the arms ride his legs down as they buckle
  const wrap = (s) => (ctx, u) => {
    const CJ = ctx.carrierJ(u);
    const sg = s === "l" ? 1 : -1;
    const Lt = [-Math.sin(ctx.tYaw(u)), Math.cos(ctx.tYaw(u))];
    const th = (h, k) => lerp3(CJ[h], CJ[k], 0.42);
    const a = th(11, 13), b = th(12, 14);
    const mine = dot2([a[0] - b[0], a[1] - b[1]], Lt) * sg > 0 ? a : b;
    // round to the back of it (away from the tackler), hands a touch in toward each other
    return add(mine, [n[0] * 0.11 - Lt[0] * 0.03 * sg, n[1] * 0.11 - Lt[1] * 0.03 * sg, 0]);
  };
  const ARMS_WRAP = { l: wrap("l"), r: wrap("r") };
  const tk = [];
  const tZ = under ? TACKLE.lieZ : TACKLE.onTopZ;
  const T1 = at(plus(C1, tDir, -0.68), tZ);
  const tPitchF = under ? -1.3 : 1.38;
  if (kind === "hit") {
    const lead = st.side; // the shoulder he leads with: toward the carrier's side he comes from
    tk.push(K(0, at(plus(Dp, n, 0.15), 0.64), yawN, 0.85, 0.25 * lead, { l: { g: [-0.45, 0.16] }, r: { g: [0.15, -0.16] } },
      { l: { b: [0.45, 0.1, lead > 0 ? 0.15 : -0.15] }, r: { b: [0.45, -0.1, lead > 0 ? -0.15 : 0.15] } }, { tag: "hit" }));
    tk.push(K(0.13, at(plus(Dp, n, 0.75 + 0.03 * st.sD), 0.7), yawN, 0.95, 0.15 * lead, { l: { g: [-0.6, 0.15] }, r: { g: [0.1, -0.15] } },
      { l: { b: [0.55, 0.15, 0] }, r: { b: [0.55, -0.15, 0] } }, { tag: "through" }));
    tk.push(K(T * 0.65, at(plus(plus(Cp, dF, Dd * 0.7), tDir, -0.9), 0.45), yawT, 1.2, 0, { l: { b: [-0.1, 0.16, -0.85] }, r: { b: [0.15, -0.16, -0.75] } },
      { l: { b: [0.5, 0.2, 0.1] }, r: { b: [0.5, -0.2, 0.1] } }, { tag: "falling" }));
    tk.push(K(T + 0.06, T1, yawT, tPitchF, 0, LEGS_LIE, ARMS_WRAP, { tag: "down" }));
  } else if (kind === "ankles") {
    // lays out (a dive from distance: a long one, in the air; a reach from his feet: short and low) for the legs
    const lay = st.dive ? clamp(st.dist * 0.6, 0.5, 1.05) : clamp(st.dist * 0.45, 0.3, 0.6);
    const feet = (s) => (ctx, u) => { const sg = s === "l" ? 1 : -1; const f = plus(plus(Cp, hC, Math.min(0.3, u * 0.6)), perp, 0.12 * sg); return at(f, 0.12); };
    tk.push(K(0, at(plus(Dp, n, 0.15), 0.66), yawN, 0.9, jit(0.1), { l: { g: [-0.5, 0.14] }, r: { g: [0.1, -0.14] } }, { l: { b: [0.55, 0.12, -0.05] }, r: { b: [0.55, -0.12, -0.05] } }, { tag: "launch" }));
    tk.push(K(st.dive ? 0.17 : 0.12, at(plus(Dp, n, lay), st.dive ? 0.42 : 0.38), yawN, 1.45, jit(0.12), { l: { b: [-0.05, 0.14, -0.88] }, r: { b: [0.08, -0.14, -0.86] } }, { l: feet("l"), r: feet("r") }, { tag: "dive" }));
    tk.push(K(st.dive ? 0.32 : 0.24, at(plus(Dp, n, lay + 0.25), TACKLE.lieZ), yawN, 1.55, 0, LEGS_LIE, { l: feet("l"), r: feet("r") }, { tag: "down" }));
    tk.push(K(0.6, at(plus(Dp, n, lay + 0.42), TACKLE.lieZ), yawN, 1.55, 0, LEGS_LIE, { l: feet("l"), r: feet("r") }, { tag: "down" }));
  } else {
    // fit (head across, hips under him, arms wrapped), run the feet, take him down
    const fitLegs = { l: { g: [-0.35, 0.18] }, r: { g: [0.12, -0.18] } };
    tk.push(K(0, at(plus(Dp, n, 0.12), 0.66), yawN, 0.78, 0.12 * st.side, fitLegs, ARMS_WRAP, { tag: "fit" }));
    const drv = (u, kk) => K(u, at(plus(plus(Cp, dF, Dd * kk), n, -0.6), 0.66), yawN + angWrap(yawT - yawN) * kk, 0.82, 0.1 * st.side, { l: { g: [-0.5, 0.16] }, r: { g: [0.15, -0.16] } }, ARMS_WRAP, { tag: "drive" });
    tk.push(drv(T * 0.4, 0.35));
    tk.push(K(T * 0.75, at(plus(plus(Cp, dF, Dd * 0.75), tDir, -0.75), 0.45), yawT, under ? -0.6 : 1.1, 0, { l: { b: [-0.1, 0.16, -0.85] }, r: { b: [0.2, -0.16, -0.72] } }, ARMS_WRAP, { tag: "takedown" }));
    tk.push(K(T + 0.04, T1, yawT, tPitchF, 0, LEGS_LIE, ARMS_WRAP, { tag: "down" }));
  }
  // ---- getting up: the tackler first, then the carrier
  const tDown = tk[tk.length - 1], cDown = ck[ck.length - 1];
  addGetUp(tk, tDown, tDown.u + TACKLE.getUp + jit(0.15) + 0.2);
  addGetUp(ck, cDown, cDown.u + TACKLE.getUp + 0.45 + jit(0.15));
  const ctx = {
    carrierAt: (u) => evalTrack(ck, u, ctx),
    carrierJ: (u) => { if (ctx.cjU !== u) { ctx.cjU = u; ctx.cj = build(evalTrack(ck, u, ctx)).J; } return ctx.cj; },
    tYaw: (u) => evalTrack(tk.map((k) => ({ ...k, legs: LEGS_STAND, arms: ARMS_LOOSE })), u, ctx).yaw,
  };
  const label = `${kind}${kind === "wrap" && st.control ? " (drive)" : ""} · ${st.angle} · carrier ${cMode}${under ? " · tackler under" : ""}`;
  return {
    style: st, kind, cMode, label, T, dF,
    pose(role, u) {
      const k = evalTrack(role === "carrier" ? ck : tk, u, ctx);
      const { J, ax, S } = build(k);
      // the carrier's ball: held into his chest
      const ball = role === "carrier" ? add(add(S, mul(ax.U, -0.2)), mul(ax.F, 0.16)) : null;
      return { J, ball, mode: `${role === "carrier" ? "tackled" : "tackle"}:${label}:${k.tag || ""}` };
    },
  };
}

// down → hands and knees → up (from his back he sits up first)
function addGetUp(keys, down, u0) {
  const P = down.P, yaw = down.yaw;
  const f = dirY(yaw);
  const onBack = down.pitch < -0.5;
  if (onBack) keys.push(K(u0 + 0.35, at(plus(g2(P), f, -0.1), 0.32), yaw, -0.25, 0, { l: { b: [0.55, 0.18, -0.25] }, r: { b: [0.55, -0.18, -0.25] } }, { l: { b: [-0.25, 0.25, -0.45] }, r: { b: [-0.25, -0.25, -0.45] } }, { tag: "sit up" }));
  const k1 = (onBack ? 0.35 : 0) + 0.45;
  const P1 = at(plus(g2(P), f, onBack ? 0.1 : -0.3), 0.5);
  const back1 = plus(g2(P1), f, -0.55);
  keys.push(K(u0 + k1, P1, yaw, 0.65, 0, { l: { w: at(plus(back1, [-f[1], f[0]], 0.15), 0.08) }, r: { w: at(plus(back1, [-f[1], f[0]], -0.15), 0.08) } },
    { l: { b: [0.2, 0.2, -0.5] }, r: { b: [0.2, -0.2, -0.5] } }, { tag: "getting up" }));
  keys.push(K(u0 + k1 + 0.45, at(g2(P1), 0.9), yaw, 0.12, 0, LEGS_STAND, ARMS_LOOSE, { tag: "up" }));
}

// ------------------------------------------------------------------------------------------ broken tackles
// The defender who missed. A whiff (he was there, the carrier got by): a lunge with his arms after where the carrier
// was, off balance, a stumble step, back into his run — on the sim's spot as it moves (root). A missed dive: laid out on
// the ground where he landed, then up.
// D: { pos, vel, face }, C: { pos, vel } at the miss
export function planMiss(ev, D, C, seed = 1) {
  const rnd = mulberry(seed);
  const hv = Math.hypot(D.vel[0], D.vel[1]) > 0.8 ? n2(D.vel) : n2(D.face || [1, 0]);
  const toC = n2(sub2(C.pos, D.pos));
  const side = Math.sign(cross2(hv, toC)) || 1;
  const yaw = yawOf(hv);
  if (ev.dive) {
    const P0 = D.pos, lay = 0.7 + rnd() * 0.3;
    const keys = [
      K(0, at(plus(P0, hv, 0.1), 0.64), yaw, 0.9, 0, { l: { g: [-0.5, 0.14] }, r: { g: [0.1, -0.14] } }, { l: { b: [0.55, 0.15, -0.05] }, r: { b: [0.55, -0.15, -0.05] } }, { tag: "dive" }),
      K(0.17, at(plus(P0, hv, lay), 0.4), yaw + side * 0.15, 1.45, side * 0.1, { l: { b: [-0.05, 0.14, -0.88] }, r: { b: [0.08, -0.14, -0.86] } }, { l: { b: [0.6, 0.2, 0.25] }, r: { b: [0.6, -0.1, 0.25] } }, { tag: "dive" }),
      K(0.33, at(plus(P0, hv, lay + 0.35), TACKLE.lieZ), yaw + side * 0.15, 1.56, 0, LEGS_LIE, { l: { b: [0.3, 0.3, 0.35] }, r: { b: [0.3, -0.3, 0.35] } }, { tag: "missed" }),
    ];
    addGetUp(keys, keys[2], 0.75);
    return { kind: "missDive", root: false, pose: (u) => withMode(build(evalTrack(keys, u, {})), "miss:dive") };
  }
  // root-relative: P etc. in his heading frame from wherever the sim has him (f, l, z); turned into world per frame
  const R = (f, l, z) => [f, l, z];
  const keys = [
    K(0, R(0.05, 0, 0.8), 0, 0.55, side * 0.15, { l: { g: [-0.35, 0.15] }, r: { g: [0.2, -0.15] } }, { l: { b: [0.5, 0.2 * side + 0.15, -0.05] }, r: { b: [0.5, 0.2 * side - 0.15, -0.05] } }, { tag: "lunge" }),
    K(0.17, R(0.2, side * 0.05, 0.7), side * 0.25, 0.85, side * 0.3, { l: { g: [-0.45, 0.2] }, r: { g: [0.3, -0.1] } }, { l: { b: [0.62, 0.35 * side + 0.12, 0] }, r: { b: [0.62, 0.35 * side - 0.12, 0] } }, { tag: "whiff" }),
    K(0.34, R(0.1, 0, 0.8), side * 0.1, 0.45, side * 0.1, { l: { g: [0.3, 0.2] }, r: { g: [-0.2, -0.16] } }, { l: { b: [0.25, 0.3, -0.25] }, r: { b: [0.25, -0.3, -0.25] } }, { tag: "stumble" }),
    K(0.5, R(0, 0, 0.88), 0, 0.2, 0, { l: { g: [-0.2, 0.14] }, r: { g: [0.2, -0.14] } }, ARMS_LOOSE, { tag: "recover" }),
  ];
  return {
    kind: "whiff", root: true,
    pose(u, root, liveYaw) {
      const y0 = liveYaw ?? yaw, F = dirY(y0), Lr = [-F[1], F[0]];
      const world = (k) => ({ ...k, P: [root[0] + F[0] * k.P[0] + Lr[0] * k.P[1], root[1] + F[1] * k.P[0] + Lr[1] * k.P[1], k.P[2]], yaw: y0 + k.yaw });
      return withMode(build(evalTrack(keys.map(world), u, {})), "miss:whiff");
    },
  };
}
const withMode = (b, mode) => ({ J: b.J, mode });

// The ball carrier breaking one (the overlay on his run, see locomotion BROKEN + animator): w (0..1 over ~0.5 s),
// from his left (+1) or right, a dive at his legs or not
export function brokenEnv(u, dive) {
  if (u < -0.08 || u > 0.55) return 0;
  return u < 0.06 ? sm((u + 0.08) / 0.14) : sm(1 - (u - 0.06) / (dive ? 0.49 : 0.42));
}

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

