// src/sim/anim/qbPasser.js — the dropback QB's body, built every frame from what the sim says (user, 2026-12-15:
// "the system clearly combined the drop back and the throw … if you drop back and just stand there the QB keeps
// throwing without throwing it"). The film clips for the QB all had a throw baked in, so the pass game's QB is
// no longer a clip at all: the sim's position, velocity, facing (his eyes / chest — your mouse) and the throw
// (charging, the release) drive it, phase by phase:
//
//   catch     hands out for the snap, then the ball comes up to the chest
//   drop      backing up: hips open to his throwing side, crossover steps (the legs, stepFeet), eyes downfield,
//             ball at the numbers in both hands
//   pocket    set: feet a little wider than the hips, back foot staggered, knees bent, feet alive (a light
//             bounce and small chops); he scans with his shoulders (the sim's facing) and the hips / feet follow
//             once the eyes get far enough round — a re-set step, not a slide
//   step up   moving forward or sliding in the pocket: same carriage, the legs step, a little forward lean
//   throw     ONLY when the sim throws: the wind-up while the throw is charging (both hands take it up to the
//             ear, front shoulder closes to the target, the off hand points), a stride at the target, the
//             release as the sim releases it, the follow-through across the body, then he relaxes
//
// Nothing here decides anything — no timing, no direction, no throw that the sim didn't make.
import { add, sub, mul, lerp3, setArm, fixHead } from "./procedural.js";

const RIGHT = true; // right-handed (the sim has no handedness yet)
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (u) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };
const angWrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dirOf = (yaw) => [Math.cos(yaw), Math.sin(yaw), 0];
const leftOf = (yaw) => [-Math.sin(yaw), Math.cos(yaw), 0];

export const WINDUP = 0.28;   // s: ball from the chest to the ear (a charge shorter than this whips through faster)
export const RELEASE = 0.08;  // s: the arm coming through as the ball leaves
const FOLLOW = 0.4;           // s: the follow-through
const RELAX = 0.5;            // s: back to a relaxed stand

export class QBPasser {
  constructor() {
    this.hipYaw = null; this.shoYaw = null;
    this.windFrom = null;      // t the wind-up started (charging / the recorded throw's lead-in)
    this.releaseAt = null;     // t the ball left
    this.targetYaw = null;     // the throw's direction, frozen at the wind-up / release
    this.caughtAt = null;
    this.chop = 0;
  }

  // ctx: { t, dt, root [x, y] (scene), face (scene unit: the sim's facing = his eyes / chest), vel (scene yd/s),
  //        exchangeT, hasBall, charging (bool), releaseT (t the ball left, or null), throwDir (scene unit or null) }
  // Returns { J (17 joints, legs only say where the feet want to be — stepFeet plants them), phase }.
  body(ctx) {
    const { t, dt, root, face, vel } = ctx;
    const faceYaw = Math.atan2(face[1], face[0]);
    const speed = Math.hypot(vel[0], vel[1]);
    const s = RIGHT ? -1 : 1; // turning "closed" for a right-hander = clockwise (toward his right)

    // ---- the throw's clock
    if (ctx.releaseT != null && this.releaseAt == null) {
      this.releaseAt = ctx.releaseT;
      if (this.windFrom == null) this.windFrom = ctx.releaseT - 0.12; // released without a seen wind-up: a quick flick
      if (ctx.throwDir) this.targetYaw = Math.atan2(ctx.throwDir[1], ctx.throwDir[0]);
    }
    if (this.releaseAt == null) {
      if (ctx.charging) { if (this.windFrom == null) { this.windFrom = t; this.targetYaw = faceYaw; } else this.targetYaw = faceYaw; }
      else this.windFrom = null; // the charge was dropped (couldn't throw): back to the carriage
    }
    const since = this.releaseAt != null ? t - this.releaseAt : null;
    const windDur = this.releaseAt != null ? Math.max(0.08, Math.min(WINDUP, this.releaseAt - this.windFrom)) : WINDUP;
    const wind = this.windFrom == null ? 0 : since != null ? 1 : smooth((t - this.windFrom) / WINDUP);
    const rel = since == null ? 0 : smooth(since / RELEASE);
    const fol = since == null ? 0 : smooth((since - RELEASE) / FOLLOW);
    const relax = since == null ? 0 : smooth((since - RELEASE - FOLLOW) / RELAX);
    const tYaw = this.targetYaw ?? faceYaw;

    let phase;
    if (t < (ctx.exchangeT ?? 0.33) + 0.12 && since == null && !ctx.charging) phase = "catch";
    else if (since != null) phase = relax > 0.5 ? "afterThrow" : "throw";
    else if (this.windFrom != null) phase = "throw";
    else if (speed > 0.8 && (vel[0] * face[0] + vel[1] * face[1]) < -0.4 * speed) phase = "drop";
    else if (speed > 0.6) phase = "stepUp";
    else phase = "pocket";

    // ---- where the hips and shoulders point
    const rel2face = speed > 0.3 ? angWrap(Math.atan2(vel[1], vel[0]) - faceYaw) : 0;
    let hipT, shoT;
    if (phase === "drop" || (speed > 0.8 && Math.abs(rel2face) > 110 * DEG)) {
      hipT = faceYaw + s * 40 * DEG;       // backing up: hips open to the throwing side, crossover steps
      shoT = faceYaw + s * 14 * DEG;
    } else if (speed > 1.2) {
      // moving across / up: the hips turn toward where he's going (within reach of his eyes)
      hipT = faceYaw + clamp(rel2face, -70 * DEG, 70 * DEG) * clamp((speed - 1.2) / 2.5, 0, 1) + s * 18 * DEG;
      shoT = faceYaw + s * 10 * DEG;
    } else {
      hipT = faceYaw + s * 28 * DEG;       // set: a passer stands a bit closed to his eyes
      shoT = faceYaw + s * 12 * DEG;
    }
    // the throw takes over the torso: closed for the wind-up, through the target at the release, past it after
    if (wind > 0) {
      const sw = tYaw + s * 72 * DEG, hw = tYaw + s * 50 * DEG;
      shoT = shoT + angWrap(sw - shoT) * wind; hipT = hipT + angWrap(hw - hipT) * wind;
    }
    if (since != null) {
      const sr = tYaw - s * 8 * DEG, hr = tYaw + s * 5 * DEG, sf = tYaw - s * 30 * DEG, hf = tYaw - s * 12 * DEG;
      shoT = sr + angWrap(sf - sr) * fol; hipT = hr + angWrap(hf - hr) * fol;
      const k = 1 - rel; shoT = shoT + angWrap(tYaw + s * 72 * DEG - shoT) * k; hipT = hipT + angWrap(tYaw + s * 50 * DEG - hipT) * k;
      if (relax > 0) { shoT = shoT + angWrap(faceYaw + s * 10 * DEG - shoT) * relax; hipT = hipT + angWrap(faceYaw + s * 22 * DEG - hipT) * relax; }
    }
    // turn at a human rate (the throw is fast, a scan is not); the hips never get more than ~65° off the shoulders
    const turn = (cur, want, rate) => (cur == null ? want : cur + clamp(angWrap(want - cur), -rate * dt, rate * dt));
    const fast = wind > 0 && relax < 1 ? 16 : 5;
    this.shoYaw = turn(this.shoYaw, shoT, fast);
    this.hipYaw = turn(this.hipYaw, hipT, fast * 0.8);
    const off = angWrap(this.hipYaw - this.shoYaw);
    if (Math.abs(off) > 65 * DEG) this.hipYaw = this.shoYaw + Math.sign(off) * 65 * DEG;

    // ---- the trunk
    this.chop += dt;
    const set = phase === "pocket" ? 1 : 0;
    const bounce = set * 0.012 * Math.sin(this.chop * 2 * Math.PI * 2.3);
    let hipZ = 0.9 + bounce - Math.min(0.05, speed * 0.008);
    const Ft = dirOf(tYaw);
    // weight: back on the wind-up, onto the front foot through the release
    let shift = [0, 0, 0];
    if (wind > 0) shift = mul(Ft, -0.06 * wind + 0.16 * rel - 0.02 * fol);
    if (wind > 0) hipZ -= 0.03 * wind * (1 - relax);
    const hipC = [root[0] + shift[0], root[1] + shift[1], hipZ];
    const Fh = dirOf(this.hipYaw), Lh = leftOf(this.hipYaw);
    const Fs = dirOf(this.shoYaw), Ls = leftOf(this.shoYaw);
    const lean = 0.1 + Math.min(0.12, speed * 0.02) + (since != null ? 0.14 * rel * (1 - relax) : -0.04 * wind);
    const shoC = add(add(hipC, mul(Fs, lean)), [0, 0, 0.53]);
    const J = new Array(17).fill(null).map(() => [0, 0, 0]);
    J[11] = add(hipC, mul(Lh, 0.12)); J[12] = add(hipC, mul(Lh, -0.12));
    J[5] = add(shoC, mul(Ls, 0.21)); J[6] = add(shoC, mul(Ls, -0.21));

    // ---- where the feet want to be (stepFeet plants them and steps when they're too far off)
    const g = [hipC[0], hipC[1], 0.08];
    const front = RIGHT ? "l" : "r";
    let fl = add(add(g, mul(Fh, 0.1)), mul(Lh, 0.22)), fr = add(add(g, mul(Fh, -0.12)), mul(Lh, -0.21));
    // the stride: the front foot steps at the target as the arm loads
    const stride = smooth((wind - 0.45) / 0.55) * (1 - relax);
    if (stride > 0) {
      const Lt = leftOf(tYaw);
      const fTarget = add(add([root[0], root[1], 0.08], mul(Ft, 0.42)), mul(Lt, RIGHT ? 0.1 : -0.1));
      if (front === "l") fl = lerp3(fl, fTarget, stride); else fr = lerp3(fr, fTarget, stride);
    }
    // feet alive in the pocket: small chops, one foot then the other
    if (set) {
      const c = (this.chop * 2.3) % 2;
      const lift = (u) => Math.sin(Math.PI * clamp(u / 0.45, 0, 1)) * 0.03;
      fl[2] += c < 1 ? lift(c) : 0; fr[2] += c >= 1 ? lift(c - 1) : 0;
    }
    J[15] = fl; J[16] = fr;
    J[13] = add(lerp3(J[11], fl, 0.5), mul(Fh, 0.12)); J[14] = add(lerp3(J[12], fr, 0.5), mul(Fh, 0.12));
    // arms hanging to start (the real ones are set by arms())
    J[7] = add(J[5], [0, 0, -0.33]); J[8] = add(J[6], [0, 0, -0.33]);
    J[9] = add(J[7], mul(Fs, 0.3)); J[10] = add(J[8], mul(Fs, 0.3));
    this.last = { phase, wind, rel, fol, relax, since, tYaw, windDur };
    return { J, phase };
  }

  // The arms on the final body (after the feet): returns the ball's spot while it's his (null once it's gone).
  // ctx: { t, exchangeT, hasBall, simBall [x, y, z] (scene) }
  arms(J, ctx) {
    const { wind, rel, fol, relax, since, tYaw } = this.last;
    const sho = lerp3(J[5], J[6], 0.5), hip = lerp3(J[11], J[12], 0.5);
    const v = sub(J[6], J[5]);
    const Ls = [-v[0], -v[1], 0].map((x) => x / (Math.hypot(v[0], v[1]) || 1));
    const Fs = [-Ls[1], Ls[0], 0].map((x) => -x); // forward = left rotated clockwise
    const T = RIGHT ? "r" : "l", O = RIGHT ? "l" : "r";
    const tSide = RIGHT ? -1 : 1;
    const Ft = dirOf(tYaw), Lt = leftOf(tYaw);
    // the carriage: ball at the numbers, a touch to the throwing side, throwing hand behind it, off hand under
    const carry = add(add([sho[0], sho[1], sho[2] - 0.22], mul(Fs, 0.24)), mul(Ls, tSide * 0.06));
    let ballAt = carry, tHand = add(add(carry, mul(Ls, tSide * 0.05)), [0, 0, 0.02]), oHand = add(add(carry, mul(Ls, -tSide * 0.06)), [0, 0, -0.03]);
    // the snap: hands out low for it, then the ball comes up to the chest
    const exT = ctx.exchangeT ?? 0.33;
    if (ctx.t < exT + 0.15 && since == null && wind === 0) {
      const out = add([sho[0], sho[1], sho[2] - 0.36], mul(Fs, 0.42));
      const k = smooth((ctx.t - exT) / 0.15);
      ballAt = lerp3(out, carry, k);
      tHand = add(ballAt, mul(Ls, tSide * 0.07)); oHand = add(ballAt, mul(Ls, -tSide * 0.07));
    }
    const shoT = RIGHT ? J[6] : J[5], shoO = RIGHT ? J[5] : J[6];
    // the wind-up: both hands take it up to the ear, then the off hand leaves it and points at the target
    if (wind > 0) {
      const ear = add(add(add(shoT, [0, 0, 0.16]), mul(Ft, -0.14)), mul(Lt, tSide * 0.04));
      const up = smooth(wind / 0.5);
      ballAt = lerp3(ballAt, ear, up);
      tHand = lerp3(tHand, add(ear, mul(Ft, -0.03)), up);
      const point = add(add(shoO, mul(Ft, 0.34)), [0, 0, -0.04]);
      oHand = lerp3(lerp3(oHand, add(ballAt, mul(Lt, -tSide * 0.06)), up), point, smooth((wind - 0.25) / 0.75)); // over the whole wind-up: a fast cross of the chest flips the elbow
    }
    // the release: the arm comes over the top and through; the off hand pulls in to the hip
    if (since != null) {
      const relPt = add(add(shoT, mul(Ft, 0.42)), [0, 0, 0.22]);
      const across = add(add([hip[0], hip[1], hip[2] + 0.12], mul(Ft, 0.26)), mul(Lt, -tSide * 0.2));
      const pulled = add(add([hip[0], hip[1], hip[2] + 0.32], mul(Lt, -tSide * 0.24)), mul(Ft, 0.04));
      const ear = add(add(add(shoT, [0, 0, 0.16]), mul(Ft, -0.14)), mul(Lt, tSide * 0.04));
      tHand = lerp3(lerp3(ear, relPt, rel), across, fol);
      oHand = lerp3(add(shoO, mul(Ft, 0.34)), pulled, smooth(rel * 0.4 + fol * 0.8)); // the pull, over ~0.3 s
      // from wherever the hands really were when he let it go (a quick release never reached the ear), over 0.1 s
      if (this.relFrom) {
        const b = smooth(since / 0.1);
        const back = (q, sh) => add(sh, add(add(mul(Fs, q[0]), mul(Ls, q[1])), [0, 0, q[2]]));
        tHand = lerp3(back(this.relFrom.t, shoT), tHand, b); oHand = lerp3(back(this.relFrom.o, shoO), oHand, b);
      }
      // relaxed: hands down by the hips
      if (relax > 0) {
        tHand = lerp3(tHand, add(add([hip[0], hip[1], hip[2] - 0.08], mul(Ls, tSide * 0.27)), mul(Fs, 0.06)), relax);
        oHand = lerp3(oHand, add(add([hip[0], hip[1], hip[2] - 0.08], mul(Ls, -tSide * 0.27)), mul(Fs, 0.06)), relax);
      }
      // the ball: in the hand for a blink, then it's the sim's
      const handBall = add(tHand, mul(Ft, 0.06));
      ballAt = since < 0.1 && ctx.simBall ? lerp3(handBall, ctx.simBall, smooth((since - 0.03) / 0.07)) : null;
    }
    // a hand path that passes over its own shoulder folds the arm and swings the elbow all the way round: keep
    // each hand at least 0.3 yd out, pushed forward
    const keepOut = (h, sh) => {
      const d = sub(h, sh); const l = Math.hypot(d[0], d[1], d[2]);
      if (l >= 0.3) return h;
      // a soft slide forward, by how close it is (only forward, and only by distance: anything that picks a
      // side or a sphere point jumps as the hand passes over the shoulder)
      return add(h, mul(Ft, (0.3 - l) * 1.5));
    };
    tHand = keepOut(tHand, shoT); oHand = keepOut(oHand, shoO);
    // remember the hands (in the shoulders' frame) until the release, to blend the throw out of
    const loc = (h, sh) => { const d = sub(h, sh); return [d[0] * Fs[0] + d[1] * Fs[1], d[0] * Ls[0] + d[1] * Ls[1], d[2]]; };
    if (since == null) this.preRel = { t: loc(tHand, shoT), o: loc(oHand, shoO) };
    else if (!this.relFrom) this.relFrom = this.preRel || { t: loc(tHand, shoT), o: loc(oHand, shoO) };
    // elbows up on the wind-up — eased in and out (switching the bend all at once flips the elbow)
    const tUp = since == null ? smooth(wind / 0.25) : 1 - smooth(fol);
    const oUp = since == null ? smooth((wind - 0.25) / 0.5) : 1 - smooth(relax); // stays back through the pull to the hip
    setArm(J, T, tHand, tUp > 0 ? [0, 0, 1.4 * tUp] : undefined);
    // the off elbow points back and down while that hand points at the target (never along the arm, or it flips)
    const outO = mul(Ls, -tSide);
    setArm(J, O, oHand, oUp > 0 ? add(add(mul(Ft, -1.0 * oUp), mul(outO, -0.4 * oUp)), [0, 0, 0.3 * oUp]) : undefined);
    return ctx.hasBall || (since != null && since < 0.1) ? ballAt : null;
  }

  pose(J) { return fixHead(J); }
}
