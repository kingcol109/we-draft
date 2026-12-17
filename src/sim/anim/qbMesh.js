// src/sim/anim/qbMesh.js — the shotgun QB's body through the mesh (zone read / give), built every frame from the
// sim (user, 2026-12-16: "he just stands up when he goes into it he should stay low and take a step with the
// outside foot to turn to read the end … the whole thing just doesnt look athletic right now").
//
//   catch   the snap in an athletic base: feet a little wider than his shoulders, knees bent, chest over his toes
//   open    the step: his outside foot (the back's side — the backside, where the read end is) drops back and
//           out, turning his hips open to the back coming at him and the end behind the back
//   ride    low the whole time: the ball out to the back's belly, his chest following the back across his front
//           (the sim's facing), his weight riding from the back foot onto the front one; his eyes stay on the end
//           (the sim's gaze — the animator turns the head)
// After the give the carry-out fake runs on the running body (like he has it); the keep is the qbRun.
//
// Feet are his own here (planted where they land; a quick step only if the sim slides him off them), so the
// animator skips stepFeet for this body. Nothing decides anything: the snap, the back, the give / pull and where
// the sim moves him are all the sim's.
import { add, mul, ik2, BONES } from "./procedural.js";

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (u) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };
const angWrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dirOf = (yaw) => [Math.cos(yaw), Math.sin(yaw), 0];
const leftOf = (yaw) => [-Math.sin(yaw), Math.cos(yaw), 0];
const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

export const QB_MESH = {
  catchHip: 0.85, rideHip: 0.77,      // yd: hips at the catch, then sitting down into the ride
  lean: 0.27,                         // yd: shoulders out over his toes
  feetOut: 0.27, feetBack: 0.04,      // yd: each foot out from the middle (and a touch staggered)
  openAt: 0.06, openT: 0.2,           // s after the snap's exchange: the outside foot's step, and how long it takes
  openBack: 0.32, openOut: 0.1,       // yd: where it goes (back and out)
  openHips: 50 * DEG,                 // his hips turned toward the back's side by the step
  shoReach: 70 * DEG,                 // chest off the hips at most
  shift: 0.12,                        // yd: weight carried from the back foot to the front through the ride
  slip: 0.28,                         // yd: the sim moves him this far off a foot -> a quick step
};

export class QBMesh {
  constructor() {
    this.hipYaw = null; this.shoYaw = null;
    this.feet = null;          // { l: { pos, from, t, T } , r: … } (scene, planted)
    this.outside = null;       // "l" | "r": the foot on the back's side
    this.opened = false;
    this.t0 = null;
  }

  // ctx: { t, dt, root [x, y] (scene), face (scene unit: the sim's facing), teamF (scene unit: downfield),
  //        exchangeT, rb [x, y] (scene, the back), feet0 { l, r } (scene ankle spots he starts from, optional) }
  body(ctx) {
    const { t, dt, root, face, exchangeT = 0.33, rb } = ctx;
    const teamF = [ctx.teamF[0], ctx.teamF[1], 0];
    const P = QB_MESH;
    if (this.t0 == null) this.t0 = t;
    const downYaw = Math.atan2(teamF[1], teamF[0]);
    const Ld = leftOf(downYaw);
    // the back's side, fixed at the start (he lines up beside the QB and runs across him)
    if (!this.outside) {
      const lat = rb ? (rb[0] - root[0]) * Ld[0] + (rb[1] - root[1]) * Ld[1] : 1;
      this.outside = lat >= 0 ? "l" : "r";
    }
    const os = this.outside === "l" ? 1 : -1;   // + = the back / the end are to his left
    const sinceEx = t - exchangeT;
    const open = smooth((sinceEx - P.openAt) / P.openT);
    // how far the back has come across his front (0 = on the outside, 1 = past him to the play side)
    let across = 0;
    if (rb) {
      const lat = ((rb[0] - root[0]) * Ld[0] + (rb[1] - root[1]) * Ld[1]) * os;
      across = clamp((0.9 - lat) / 1.8, 0, 1);
    }

    // ---- hips and chest: square to the line for the catch, open to the back's side with the step, then the
    // chest follows the back across (the sim's facing) and the hips go with it, a little behind
    const faceYaw = Math.atan2(face[1], face[0]);
    const openYaw = downYaw + os * P.openHips;
    let shoT = sinceEx < 0 ? downYaw : faceYaw;
    let hipT = downYaw + (openYaw - downYaw) * open;
    if (open > 0) hipT = hipT + angWrap(shoT - hipT) * 0.45 * across;
    const turn = (cur, want, rate) => (cur == null ? want : cur + clamp(angWrap(want - cur), -rate * dt, rate * dt));
    this.hipYaw = turn(this.hipYaw, hipT, 7);
    this.shoYaw = turn(this.shoYaw, shoT, 8);
    const off = angWrap(this.shoYaw - this.hipYaw);
    if (Math.abs(off) > P.shoReach) this.shoYaw = this.hipYaw + Math.sign(off) * P.shoReach;
    const Fh = dirOf(this.hipYaw), Lh = leftOf(this.hipYaw);
    const Fs = dirOf(this.shoYaw), Ls = leftOf(this.shoYaw);

    // ---- feet: planted. Start where they are (the stance), the outside one steps open, the sim sliding him off
    // them makes a quick step.
    const g = [root[0], root[1], 0.08];
    const home = (s) => add(add(g, mul(Ld, (s === "l" ? 1 : -1) * P.feetOut)), mul(teamF, -P.feetBack));
    if (!this.feet) {
      const f0 = ctx.feet0 || {};
      this.feet = { l: { pos: (f0.l || home("l")).slice() }, r: { pos: (f0.r || home("r")).slice() } };
      this.feet.l.pos[2] = 0.08; this.feet.r.pos[2] = 0.08;
    }
    const want = {
      l: home("l"), r: home("r"),
    };
    want[this.outside] = add(add(want[this.outside], mul(teamF, -P.openBack * open)), mul(Ld, os * P.openOut * open));
    ["l", "r"].forEach((s) => {
      const f = this.feet[s];
      if (f.step) {
        f.step.t += dt;
        const u = smooth(f.step.t / f.step.T);
        f.pos = lerp3(f.step.from, f.step.to, u); f.pos[2] = 0.08 + Math.sin(Math.PI * clamp(f.step.t / f.step.T, 0, 1)) * f.step.lift;
        if (f.step.t >= f.step.T) { f.pos = f.step.to.slice(); f.step = null; }
        return;
      }
      const far = Math.hypot(want[s][0] - f.pos[0], want[s][1] - f.pos[1]);
      const other = this.feet[s === "l" ? "r" : "l"];
      // the open step: once, as it starts; afterwards only if he's been moved off his feet
      const isOpen = s === this.outside && !this.opened && open > 0;
      if ((isOpen || far > P.slip) && !other.step) {
        if (isOpen) this.opened = true;
        // (the open step goes all the way to its spot)
        const to = isOpen ? add(add(home(s), mul(teamF, -P.openBack)), mul(Ld, os * P.openOut)) : want[s].slice();
        f.step = { from: f.pos.slice(), to, t: 0, T: isOpen ? P.openT : 0.15, lift: isOpen ? 0.07 : 0.05 };
      }
    });

    // ---- the trunk: low and forward. Hips sit down as he opens; his weight rides across with the back.
    const hipZ = P.catchHip + (P.rideHip - P.catchHip) * smooth((sinceEx + 0.05) / 0.3);
    const mid = lerp3(this.feet.l.pos, this.feet.r.pos, 0.5);
    const playDir = mul(Ld, -os);
    const shift = (across - 0.5) * 2 * P.shift * open;
    const hipC = [mid[0] + (root[0] - mid[0]) * 0.35 + playDir[0] * shift, mid[1] + (root[1] - mid[1]) * 0.35 + playDir[1] * shift, hipZ];
    const torso = BONES.torso || 0.53;
    const lean = Math.min(P.lean, torso * 0.6);
    const shoC = add(add(hipC, mul(Fs, lean)), [0, 0, Math.sqrt(Math.max(0.05, torso * torso - lean * lean))]);
    const J = new Array(17).fill(null).map(() => [0, 0, 0]);
    J[11] = add(hipC, mul(Lh, 0.12)); J[12] = add(hipC, mul(Lh, -0.12));
    J[5] = add(shoC, mul(Ls, 0.21)); J[6] = add(shoC, mul(Ls, -0.21));
    // legs: knees out over the toes (athletic), to the planted feet
    [["l", 11, 13, 15], ["r", 12, 14, 16]].forEach(([s, h, k, a]) => {
      const out = mul(Lh, s === "l" ? 0.35 : -0.35);
      const pole = add(Fh, out);
      const [m, tt] = ik2(J[h], this.feet[s].pos, BONES.thigh, BONES.shin, pole);
      J[k] = m; J[a] = tt;
    });
    // arms hanging to start (the hands — the snap, the ball, the ride — are put on by the animator)
    J[7] = add(J[5], [0, 0, -BONES.upper]); J[8] = add(J[6], [0, 0, -BONES.upper]);
    J[9] = add(J[7], mul(Fs, BONES.fore)); J[10] = add(J[8], mul(Fs, BONES.fore));
    J[0] = add(shoC, [0, 0, 0.2]); // (fixHead puts the head on properly)
    for (let n = 1; n <= 4; n++) J[n] = J[0].slice();
    this.last = { open, across, outside: this.outside };
    return { J, open, across };
  }
}
