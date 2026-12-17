// src/sim/anim/mocap.js — the running body from motion capture (Mixamo, user 2026-12-16: "use these animations to
// make the game look much better"). scripts/motion-lab/mixamo.cjs turns the FBX files into clips; this blends
// their run cycles into one gait that does whatever the sim's body is doing:
//
//   direction   the cycles are pinned at the way each one travels against the hips (forward, forward-diagonal,
//               strafe, back-diagonal, backpedal — mirrored for the other side) and blended between the two
//               nearest, so a man drifting while his hips face up the field gets a real crossover / pedal
//   speed       forward: jog → slow run → fast run → run, blended by the sim's speed; every cycle is played on a
//               shared phase (0 = the left foot lands), its cadence eased between the cycles' own, and the
//               stride stretched / shortened so the planted foot travels exactly as fast as the sim moves him
//               (that is what stops feet sliding)
//   idle        the breathing idle when he's standing
//
// It decides nothing — every input is the sim's (locomotion.js reads speed / direction / turn off the sim and
// leans / twists / plants the result). Film never drives basic movement; it only tunes it (style.js).
import { ik2 } from "./procedural.js";

const MIRROR = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angWrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const FWD_SET = ["Jog Forward", "Slow Run", "Fast Run", "Running"];
const DIR_CLIPS = ["Jog Forward Diagonal", "Jog Strafe Left", "Jog Backward Diagonal", "Run Backward"];
export const MOCAP = {
  minCadence: 0.8, maxCadence: 1.25,   // × the blended cycles' own cadence; past that the stride changes
  // Top speed turns the legs over faster rather than stretching the stride (user 2026-12-16 "legs kick up in weird
  // ways"): the sprint clip steps ~3.2/s where a sprinter steps ~4.5/s — up to +0.2 × more cadence from 6 → 8.5 yd/s
  sprintCad: 0.2, sprintFrom: 6, sprintBand: 2.5,
  // The fast clips ("Fast Run", "Running") kick the heel up to ~0.85 yd (nearly hip height) and hold the hands at the
  // chest the whole cycle (never below 0.43 yd under the shoulder — "in pursuit their arms will stay up"). Fixed on
  // the pose: heel lift over heelFrom is squashed to heelKeep of itself; each hand's height follows how far forward
  // it is — back at the hip pocket (handBack under the shoulder) to the chin in front (handFront)
  heelFrom: 0.4, heelKeep: 0.35, handBack: -0.5, handFront: -0.08, handSpan: [-0.3, 0.35],
  // a lifted foot folds up under the hips instead of trailing out flat behind: the higher it is (trailZ0 → trailZ1)
  // the closer behind the hips it has to stay (trailBack → trailFold yd); past that it's pulled in (keeps trailKeep)
  trailZ0: 0.12, trailZ1: 0.45, trailBack: -0.62, trailFold: -0.24, trailKeep: 0.3,
  fastClips: ["Fast Run", "Running"],
};

// one cycle, ready to sample: its pose in the body frame (forward = where his hips face), mirrored if asked
function cycleOf(c, mirror, alignTravel) {
  const n = c.n;
  let j = c.j;
  // the forward set: turn the cycle so it runs straight ahead (they drift a few degrees)
  if (alignTravel && c.travel) {
    const a = -c.travel, ca = Math.cos(a), sa = Math.sin(a);
    j = j.map((fr) => fr.map((q) => [q[0] * ca - q[1] * sa, q[0] * sa + q[1] * ca, q[2]]));
  }
  let contact = c.contact;
  if (mirror) {
    j = j.map((fr) => MIRROR.map((m) => [fr[m][0], -fr[m][1], fr[m][2]]));
    contact = { l: c.contact.r, r: c.contact.l };
  }
  // phase 0 = this (possibly mirrored) left foot landing
  let touch = 0;
  for (let i = 0; i < n - 1; i++) { const a = contact.l[(i + n - 2) % (n - 1)], b = contact.l[i]; if (!a && b) { touch = i; break; } }
  const travel = alignTravel ? 0 : mirror ? -c.travel : c.travel;
  return { name: c.name, n, j, contact, touch, T: c.cycleT, spd: c.natSpd, dist: c.cycleDist, travel, mirror };
}

// The doc from /api/motion/mocap → the gait (null if the run cycles aren't there)
export function prepareMocap(doc) {
  const clips = (doc && doc.clips) || [];
  const by = new Map(clips.map((c) => [c.name, c]));
  const fwd = FWD_SET.map((n) => by.get(n)).filter((c) => c && c.cyclic).map((c) => cycleOf(c, false, true)).sort((a, b) => a.spd - b.spd);
  if (!fwd.length) return null;
  const dirs = [{ ang: 0, set: fwd }];
  DIR_CLIPS.forEach((n) => {
    const c = by.get(n);
    if (!c || !c.cyclic) return;
    dirs.push({ ang: c.travel, set: [cycleOf(c, false, false)] });
    dirs.push({ ang: -c.travel, set: [cycleOf(c, true, false)] });
  });
  dirs.sort((a, b) => a.ang - b.ang);
  const idle = by.get("Breathing Idle") || null;
  const oneShot = {};
  clips.filter((c) => !c.cyclic || c.name === "Breathing Idle").forEach((c) => { oneShot[c.name] = c; });
  return { dirs, idle, oneShot, names: clips.map((c) => c.name) };
}

// sample a cycle at phase u (0..1): pose (body frame) + contacts
function sampleCycle(cy, u) {
  const m = cy.n - 1;
  const f = ((cy.touch + u * m) % m + m) % m;
  const i = Math.floor(f), k = i + 1, t = f - i;
  const A = cy.j[i], B = cy.j[k];
  const J = A.map((q, n) => [q[0] + (B[n][0] - q[0]) * t, q[1] + (B[n][1] - q[1]) * t, q[2] + (B[n][2] - q[2]) * t]);
  const c = (arr) => arr[i] + (arr[k] - arr[i]) * t;
  return { J, cl: c(cy.contact.l), cr: c(cy.contact.r) };
}

// the cycles that make up a direction / speed, with weights
function weightsFor(M, phi, v) {
  const D = M.dirs;
  let a = D[D.length - 1], b = D[0], w = 0;
  for (let i = 0; i < D.length; i++) {
    const p = D[i], q = D[(i + 1) % D.length];
    const pa = p.ang, qa = i + 1 < D.length ? q.ang : q.ang + 2 * Math.PI;
    let x = phi; if (x < D[0].ang) x += 2 * Math.PI;
    if (x >= pa && x <= qa) { a = p; b = q; w = qa > pa ? (x - pa) / (qa - pa) : 0; break; }
  }
  const out = [];
  const addSet = (dir, wd) => {
    if (wd <= 1e-4) return;
    const s = dir.set;
    if (s.length === 1 || v <= s[0].spd) { out.push({ cy: s[0], w: wd }); return; }
    if (v >= s[s.length - 1].spd) { out.push({ cy: s[s.length - 1], w: wd }); return; }
    for (let i = 0; i < s.length - 1; i++) {
      if (v >= s[i].spd && v <= s[i + 1].spd) {
        const t = (v - s[i].spd) / (s[i + 1].spd - s[i].spd);
        out.push({ cy: s[i], w: wd * (1 - t) }, { cy: s[i + 1], w: wd * t });
        return;
      }
    }
  };
  addSet(a, 1 - w); addSet(b, w);
  return out;
}

// re-solve a leg / arm to bone lengths `ref` gives, bending the way the pose's middle joint points
function reLimb(J, a, b, c, l1, l2) {
  const m = [(J[a][0] + J[c][0]) / 2, (J[a][1] + J[c][1]) / 2, (J[a][2] + J[c][2]) / 2];
  const [e, w] = ik2(J[a], J[c], l1, l2, [J[b][0] - m[0], J[b][1] - m[1], J[b][2] - m[2]]);
  J[b] = e; J[c] = w;
}
const LIMBS = [[5, 7, 9], [6, 8, 10], [11, 13, 15], [12, 14, 16]];
const boneLens = (J) => LIMBS.map(([a, b, c]) => [Math.hypot(J[b][0] - J[a][0], J[b][1] - J[a][1], J[b][2] - J[a][2]), Math.hypot(J[c][0] - J[b][0], J[c][1] - J[b][1], J[c][2] - J[b][2])]);

// The gait pose for this frame. st: { phase } (kept by the caller), phi: travel vs his hips (rad, left +),
// v: speed yd/s, stride: style multiplier. Returns { J (17 joints, body frame [fwd, left, up]), cl, cr (contact 0..1) }.
// cad (optional): { lo, hi } — the cadence range against the clips' own (default MOCAP's): a back reading the
// hole chops short quick steps (lo up), one exploding out of it drives quicker still (hi up)
export function gaitPose(M, st, phi, v, dt, stride = 1, cadR = null) {
  const ws = weightsFor(M, angWrap(phi), v);
  let cad = 0, dist = 0;
  ws.forEach(({ cy, w }) => { cad += w / cy.T; dist += w * cy.dist; });
  const lo = (cadR && cadR.lo) || MOCAP.minCadence, hi = Math.max(lo, (cadR && cadR.hi) || MOCAP.maxCadence);
  const hiV = hi + MOCAP.sprintCad * clamp((v - MOCAP.sprintFrom) / MOCAP.sprintBand, 0, 1);
  const rate = clamp(v / Math.max(0.05, dist * stride), lo * cad, hiV * cad);
  st.phase = ((st.phase || 0) + rate * dt) % 1;
  const perCycle = v / rate;                                   // how far he really goes each cycle
  let J = null, cl = 0, cr = 0, ref = null, fast = 0;
  ws.forEach(({ cy, w }) => {
    const s = sampleCycle(cy, st.phase);
    // stride: the feet's reach along this cycle's travel, scaled so the planted foot keeps pace with the sim
    const k = clamp(perCycle / Math.max(0.05, cy.dist), 0.15, 1.6);
    const tx = Math.cos(cy.travel), ty = Math.sin(cy.travel);
    [13, 14, 15, 16].forEach((n) => {
      const q = s.J[n]; const along = q[0] * tx + q[1] * ty;
      const d = along * (k - 1);
      s.J[n] = [q[0] + tx * d, q[1] + ty * d, q[2]];
    });
    if (!ref || w > ref.w) ref = { J: cy.j[0], w };
    if (MOCAP.fastClips.includes(cy.name) && Math.abs(Math.cos(cy.travel)) > 0.7) fast += w;
    if (!J) J = s.J.map((q) => q.map((x) => x * w));
    else s.J.forEach((q, n) => { J[n][0] += q[0] * w; J[n][1] += q[1] * w; J[n][2] += q[2] * w; });
    cl += s.cl * w; cr += s.cr * w;
  });
  // blending / stretching changes limb lengths: put them back to the main cycle's
  if (fast > 0.01) fixFastRun(J, fast);
  boneLens(ref.J).forEach(([l1, l2], i) => reLimb(J, ...LIMBS[i], l1, l2));
  return { J: fitBody(J), cl, cr, rate };
}

// the fast clips' heel kick and high hands, brought to a football sprint (body frame [fwd, left, up]); w = how
// much of the pose is those clips. The elbow / knee are re-solved after (reLimb) to reach the moved hand / foot.
function fixFastRun(J, w) {
  const hx = (J[11][0] + J[12][0]) / 2;
  for (const a of [15, 16]) {
    const z = J[a][2];
    if (z > MOCAP.heelFrom) J[a][2] = z - w * (z - MOCAP.heelFrom) * (1 - MOCAP.heelKeep);
    const lift = clamp((J[a][2] - MOCAP.trailZ0) / (MOCAP.trailZ1 - MOCAP.trailZ0), 0, 1);
    const minX = hx + MOCAP.trailBack + (MOCAP.trailFold - MOCAP.trailBack) * lift;
    if (J[a][0] < minX) J[a][0] += (minX - J[a][0]) * (1 - MOCAP.trailKeep) * w;
  }
  const [b0, b1] = MOCAP.handSpan;
  for (const [sh, wr] of [[5, 9], [6, 10]]) {
    const fwd = J[wr][0] - J[sh][0];
    const u = clamp((fwd - b0) / (b1 - b0), 0, 1);
    const want = J[sh][2] + MOCAP.handBack + (MOCAP.handFront - MOCAP.handBack) * u * u * (3 - 2 * u);
    J[wr][2] += (want - J[wr][2]) * w;
  }
}

// The capture's body is smaller up top than the sim's mannequin (procedural.js: shoulders 0.42 yd wide, hips 0.24,
// torso 0.57, arms 0.34 + 0.33) — shoulders ~0.31, torso ~0.49, arms ~0.29 + 0.29 — so a player changed shape every
// time he went from his stance / a block / a tackle to the run and back (user 2026-12-16, "not real human
// movements"). Every capture pose is put on the mannequin's proportions: hips stay, the torso and shoulders are
// rebuilt around the same lines, the head rides with the shoulders, the arms keep their direction and bend.
const FIT = { hipW: 0.24, shoW: 0.42, torso: Math.sqrt(0.573 * 0.573 - 0.09 * 0.09), upper: 0.34, fore: 0.33, thigh: 0.47, shin: 0.45 };
function fitBody(J) {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const H = mid(J[11], J[12]), S = mid(J[5], J[6]);
  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((x) => x / l); };
  const out = J.map((q) => q.slice());
  const hl = unit([J[11][0] - J[12][0], J[11][1] - J[12][1], J[11][2] - J[12][2]]);
  out[11] = H.map((v, i) => v + hl[i] * FIT.hipW / 2); out[12] = H.map((v, i) => v - hl[i] * FIT.hipW / 2);
  const up = unit([S[0] - H[0], S[1] - H[1], S[2] - H[2]]);
  const S2 = H.map((v, i) => v + up[i] * FIT.torso);
  const sl = unit([J[5][0] - J[6][0], J[5][1] - J[6][1], J[5][2] - J[6][2]]);
  out[5] = S2.map((v, i) => v + sl[i] * FIT.shoW / 2); out[6] = S2.map((v, i) => v - sl[i] * FIT.shoW / 2);
  const dS = [S2[0] - S[0], S2[1] - S[1], S2[2] - S[2]];
  for (const n of [0, 1, 2, 3, 4]) out[n] = J[n].map((v, i) => v + dS[i]);
  // arms: the elbow + hand keep their offsets from their own shoulder, the reach scaled to the longer arm
  for (const [a, b, c] of [[5, 7, 9], [6, 8, 10]]) {
    const k = (FIT.upper + FIT.fore) / ((Math.hypot(...[0, 1, 2].map((i) => J[b][i] - J[a][i])) + Math.hypot(...[0, 1, 2].map((i) => J[c][i] - J[b][i]))) || 1);
    out[b] = out[a].map((v, i) => v + (J[b][i] - J[a][i]) * k);
    out[c] = out[a].map((v, i) => v + (J[c][i] - J[a][i]) * k);
    reLimb(out, a, b, c, FIT.upper, FIT.fore);
  }
  // legs: the feet stay where the capture put them (they're planted), the knees re-solved to the mannequin's bones
  reLimb(out, 11, 13, 15, FIT.thigh, FIT.shin); reLimb(out, 12, 14, 16, FIT.thigh, FIT.shin);
  return out;
}

// the breathing idle at time t (loops)
export function idlePose(M, t) {
  const c = M.idle;
  if (!c) return null;
  const f = (t * c.fps) % (c.n - 1);
  const i = Math.floor(f), k = i + 1, u = f - i;
  return fitBody(c.j[i].map((q, n) => [q[0] + (c.j[k][n][0] - q[0]) * u, q[1] + (c.j[k][n][1] - q[1]) * u, q[2] + (c.j[k][n][2] - q[2]) * u]));
}

// a one-shot clip's pose at time t, turned so his facing at that moment is forward (body frame); and its yaw
export function oneShotPose(c, t, mirror) {
  const f = clamp(t * c.fps, 0, c.n - 1);
  const i = Math.floor(f), k = Math.min(c.n - 1, i + 1), u = f - i;
  let J = c.j[i].map((q, n) => [q[0] + (c.j[k][n][0] - q[0]) * u, q[1] + (c.j[k][n][1] - q[1]) * u, q[2] + (c.j[k][n][2] - q[2]) * u]);
  let yaw = c.yaw[i] + (c.yaw[k] - c.yaw[i]) * u;
  if (mirror) { J = MIRROR.map((m) => [J[m][0], -J[m][1], J[m][2]]); yaw = -yaw; }
  const ca = Math.cos(-yaw), sa = Math.sin(-yaw);
  J = J.map((q) => [q[0] * ca - q[1] * sa, q[0] * sa + q[1] * ca, q[2]]);
  const ci = mirror ? c.contact.r : c.contact.l, cj = mirror ? c.contact.l : c.contact.r;
  J = fitBody(J);
  return { J, yaw, cl: ci[i], cr: cj[i], spd: c.spd[i] };
}

export { boneLens, reLimb, LIMBS };
