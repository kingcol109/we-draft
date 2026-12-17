// src/sim/anim/passSet.js — an offensive lineman's pass set, built every frame from the sim (user, 2026-12-16:
// "offensive lineman pass sets are awful … take what works for each position"). Numbers off the tagged film:
//
//   set      mxp0z7z7o704 (tackle footwork): out of the stance the hips come up to ~0.9 and stay there, chest out
//            over his toes; kick-slide — the foot on the side he's going to kicks, the other slides after it, never
//            both off the ground, never crossing; feet ~0.85 yd apart, the outside foot back; a tackle's hips open
//            30–55° to his outside as he kicks back, the chest stays on the rusher. Hands low and ready, close in.
//   punch    as the rusher gets to him: both hands shoot out ~0.5 yd, inside, up at the chest (mxp0z7z7o704 1.4 s).
//   engaged  sits into him (a touch lower), chest square to him, hands inside on his chest.
//   fight    mxow37objk8s / mxp0pwalick0 (hand fighting a rusher working outside him): the hands keep re-firing —
//            one strikes while the other resets, ~2 a second, moving up and down his chest.
//   help     mxp0uaco0z2b (a guard helping the tackle): nobody of his own; the hips swing 50–90° to the man his
//            teammate has and he slides over and punches his near half.
//   scan     mxp0szsq5uk5 (a center with nobody): set and looking — hands out wide and ready, the head and chest
//            swinging to whoever could come free, short choppy feet.
// Run blocks and the defensive line (user 2026-12-16), the same body with other jobs:
//   zone     mxozs1ao5ddp: the zone step — hips turn to the play side as he goes, more forward lean than a pass set
//   drive    engaged on a run: sits into him, hands inside; a man working off either shoulder → hand fighting
//   double   mxozlzsxmkt1: two on one — hips to the man's near half, both hands on it, eyes on the backer he'd climb to
//   rush     mxp0lfnvymel (a DL working an outside rush, engaged): hips turned to his rush lane, chest on the blocker,
//            the hands working — club and rip, the inside arm coming up through
//   stack    a DL on a run block: low, arms locked out on the blocker's chest
//   doubled  mxow77en15i2 (a DL losing a double team): turned sideways by it, a hand on each blocker, straightened up
//            the longer it goes (hips rise, lean comes off) as they drive him back
// Where he goes, who he blocks, when he's engaged: all the sim. This only decides how it looks. Feet are his own
// (the animator skips stepFeet for this body).
import { add, sub, mul, ik2, BONES, bodyFrame } from "./procedural.js";

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (u) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };
const angWrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dirOf = (yaw) => [Math.cos(yaw), Math.sin(yaw), 0];
const leftOf = (yaw) => [-Math.sin(yaw), Math.cos(yaw), 0];
const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const flat = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l, 0]; };

export const PASS_SET = {
  hip: { set: 0.87, engaged: 0.83, help: 0.86, scan: 0.88, zone: 0.85, drive: 0.82, double: 0.82, rush: 0.87, stack: 0.82, doubled: 0.82 },
  lean: { set: 0.26, engaged: 0.31, help: 0.24, scan: 0.2, zone: 0.36, drive: 0.37, double: 0.35, rush: 0.3, stack: 0.33, doubled: 0.42 },
  doubledUp: { T: 1.2, hip: 0.95, lean: 0.12 },                 // doubled: over this long he's straightened to these
  halfBase: 0.42,                                               // yd: each foot out from the middle
  stagger: { OT: 0.32, OG: 0.16, C: 0.06, TE: 0.22, DL: 0.2, EDGE: 0.24 }, // yd: his outside foot back
  open: { OT: 42 * DEG, OG: 22 * DEG, C: 15 * DEG, TE: 30 * DEG }, // hips open to the rusher's side, at most
  kickOpen: 14 * DEG,                                           // more as he kicks back and out
  shoReach: 45 * DEG,                                           // chest off the hips at most (help: more)
  step: { thr: 0.15, still: 0.24, T: 0.15, kickLift: 0.07, slideLift: 0.045 },
  hands: { readyF: 0.22, readyZ: -0.38, readyW: 0.2, punchAt: 1.9, punchFull: 0.9, wideW: 0.6 },
  fightHz: 2.1,
};

export class PassSet {
  constructor(key) {
    this.key = key;
    this.hipYaw = null; this.shoYaw = null; this.feet = null; this.job = "set";
    this.hipZ = null; this.lean = null; this.look = null; this.lookYaw = null;
    this.t0 = null; this.scanAt = 0; this.scanTo = 0; this.doubledFor = 0;
  }

  // ctx: { t, dt, root [x, y] (scene), vel [x, y] (scene yd/s), face (scene unit: the sim's facing), teamF (scene unit),
  //        lat (+ = his team's left of the ball: his outside), job "set" | "engaged" | "help" | "scan",
  //        man [x, y] (scene: his rusher / the man he's on / the man he's helping on), threats [[x, y], …] (scene:
  //        rushers nobody has, for the scan), feet0 { l, r } (scene ankles he starts from) }
  body(ctx) {
    const { t, dt, root, vel, face, job, man } = ctx;
    const P = PASS_SET;
    if (this.t0 == null) this.t0 = t;
    this.job = job;
    const teamF = [ctx.teamF[0], ctx.teamF[1], 0];
    const downYaw = Math.atan2(teamF[1], teamF[0]);
    const Ld = leftOf(downYaw);
    const os = this.key === "C" ? 0 : Math.sign(ctx.lat || 0);   // + = his outside is his left
    const speed = Math.hypot(vel[0], vel[1]);
    const latV = vel[0] * Ld[0] + vel[1] * Ld[1], backV = -(vel[0] * teamF[0] + vel[1] * teamF[1]);
    const manYaw = man ? Math.atan2(man[1] - root[1], man[0] - root[0]) : null;
    const manRel = manYaw == null ? 0 : angWrap(manYaw - downYaw);
    const manD = man ? Math.hypot(man[0] - root[0], man[1] - root[1]) : Infinity;
    const openMax = P.open[this.key] || P.open.OG;
    const velRel = speed > 0.6 ? angWrap(Math.atan2(vel[1], vel[0]) - downYaw) : 0;
    this.doubledFor = job === "doubled" ? this.doubledFor + dt : Math.max(0, this.doubledFor - dt * 2);

    // ---- hips and chest
    let hipT, shoT, reach = P.shoReach;
    if (job === "help" && man) {
      // swing to the man his teammate has (the film: 50–90°)
      hipT = downYaw + clamp(manRel * 0.85, -95 * DEG, 95 * DEG);
      shoT = manYaw; reach = 30 * DEG;
    } else if ((job === "engaged" || job === "drive" || job === "stack") && man) {
      hipT = downYaw + clamp(manRel * (job === "stack" ? 0.85 : 0.75), -70 * DEG, 70 * DEG);
      shoT = manYaw;
    } else if (job === "double" && man) {
      hipT = downYaw + clamp(manRel * 0.6, -60 * DEG, 60 * DEG);
      shoT = manYaw;
    } else if (job === "rush" && man) {
      // chest on the blocker, hips turned off him toward the lane he's working (the way the sim moves him)
      const work = Math.sign(angWrap(Math.atan2(vel[1], vel[0]) - manYaw)) || os || 1;
      shoT = manYaw; hipT = manYaw + work * (speed > 0.5 ? 50 : 30) * DEG; reach = 60 * DEG;
    } else if (job === "doubled" && man) {
      // turned sideways by it: toward the second man, chest between them
      const m2 = ctx.man2 || man;
      const y2 = Math.atan2(m2[1] - root[1], m2[0] - root[0]);
      shoT = manYaw + angWrap(y2 - manYaw) * 0.5; hipT = y2; reach = 50 * DEG;
    } else if (job === "zone") {
      // the zone step: hips go with him to the play side; chest on his man (if he has one in front of him)
      hipT = downYaw + clamp(velRel * 0.5, -45 * DEG, 45 * DEG);
      shoT = man && Math.abs(manRel) < 70 * DEG ? manYaw : hipT;
    } else if (job === "scan") {
      hipT = downYaw + clamp(latV * 0.08, -12 * DEG, 12 * DEG);
      shoT = downYaw + angWrap((this.lookYaw ?? downYaw) - downYaw) * 0.5;
    } else {
      // the set: open toward the rusher's side, more as he kicks back and out to it
      const side = man ? Math.sign(manRel) || os : os || Math.sign(latV);
      const kick = clamp(backV / 2.5, 0, 1) * clamp(Math.abs(latV) / 1.5 + 0.4, 0, 1) * P.kickOpen;
      hipT = downYaw + clamp(manRel * 0.6, -openMax, openMax) + (Math.sign(manRel || side) === side ? side * kick : 0);
      shoT = man ? downYaw + clamp(manRel, -70 * DEG, 70 * DEG) : Math.atan2(face[1], face[0]);
    }
    const turn = (cur, want, rate) => (cur == null ? want : cur + clamp(angWrap(want - cur), -rate * dt, rate * dt));
    this.hipYaw = turn(this.hipYaw, hipT, 6);
    this.shoYaw = turn(this.shoYaw, shoT, 8);
    const off = angWrap(this.shoYaw - this.hipYaw);
    if (Math.abs(off) > reach) this.shoYaw = this.hipYaw + Math.sign(off) * reach;
    const Fh = dirOf(this.hipYaw), Lh = leftOf(this.hipYaw);
    const Fs = dirOf(this.shoYaw), Ls = leftOf(this.shoYaw);

    // ---- feet: kick-slide. Each foot's spot is beside his hips (outside one back); when one falls behind, it steps
    // — the lead foot (the side he's moving to) first, the other follows; one at a time, low and quick
    const g = [root[0], root[1], 0.08];
    const stag = P.stagger[this.key] ?? P.stagger.OG;
    const outSide = os > 0 ? "l" : os < 0 ? "r" : null;
    const lead = [vel[0] * 0.12, vel[1] * 0.12, 0];
    const home = (s) => {
      const sg = s === "l" ? 1 : -1;
      let p = add(add(g, mul(Lh, sg * P.halfBase)), lead);
      if (outSide === s) p = add(p, mul(Fh, -stag));
      else if (outSide) p = add(p, mul(Fh, stag * 0.25));
      return p;
    };
    if (!this.feet) {
      const f0 = ctx.feet0 || {};
      this.feet = { l: { pos: (f0.l || home("l")).slice() }, r: { pos: (f0.r || home("r")).slice() } };
      this.feet.l.pos[2] = 0.08; this.feet.r.pos[2] = 0.08;
    }
    const st = P.step;
    let bob = 0;
    ["l", "r"].forEach((s) => {
      const f = this.feet[s];
      if (!f.step) return;
      f.step.t += dt;
      const u = clamp(f.step.t / f.step.T, 0, 1);
      f.pos = lerp3(f.step.from, f.step.to, smooth(u)); f.pos[2] = 0.08 + Math.sin(Math.PI * u) * f.step.lift;
      bob = Math.max(bob, Math.sin(Math.PI * u));
      if (u >= 1) { f.pos = f.step.to.slice(); f.step = null; f.rest = 0.03; }
    });
    if (!this.feet.l.step && !this.feet.r.step) {
      const err = (s) => Math.hypot(home(s)[0] - this.feet[s].pos[0], home(s)[1] - this.feet[s].pos[1]);
      const thr = speed > 0.5 ? st.thr : st.still;
      const dirSide = Math.abs(latV) > 0.3 ? (latV > 0 ? "l" : "r") : outSide && backV > 0.5 ? outSide : null;
      const cand = ["l", "r"].filter((s) => err(s) > thr && !((this.feet[s].rest || 0) > 0));
      ["l", "r"].forEach((s) => { if (this.feet[s].rest) this.feet[s].rest -= dt; });
      if (cand.length) {
        const s = cand.length === 2 ? (dirSide || (err("l") > err("r") ? "l" : "r")) : cand[0];
        const kick = s === dirSide;
        const T = clamp(st.T - speed * 0.01, 0.11, st.T);
        const to = add(home(s), [vel[0] * T * 0.6, vel[1] * T * 0.6, 0]); to[2] = 0.08;
        // (never across the other foot)
        const o = this.feet[s === "l" ? "r" : "l"].pos;
        const sg = s === "l" ? 1 : -1;
        const across = ((to[0] - o[0]) * Lh[0] + (to[1] - o[1]) * Lh[1]) * sg;
        if (across < 0.3) { to[0] += Lh[0] * sg * (0.3 - across); to[1] += Lh[1] * sg * (0.3 - across); }
        this.feet[s].step = { from: this.feet[s].pos.slice(), to, t: 0, T, lift: kick ? st.kickLift : st.slideLift };
      }
    }

    // ---- the trunk: up out of the stance into his set; a little lower once he's on a man
    let hz = P.hip[job] ?? P.hip.set, ln = P.lean[job] ?? P.lean.set;
    if (job === "doubled") { const u = smooth(this.doubledFor / P.doubledUp.T); hz += (P.doubledUp.hip - hz) * u; ln += (P.doubledUp.lean - ln) * u; }
    // locked up close (a run block: the sim holds them ~0.72 yd apart) he leans only into his half of the gap
    if (man && /^(engaged|drive|double|stack|rush|doubled|help)$/.test(job)) ln = Math.min(ln, Math.max(0.16, manD / 2 - 0.13));
    this.hipZ = this.hipZ == null ? hz : this.hipZ + (hz - this.hipZ) * Math.min(1, dt / 0.12);
    this.lean = this.lean == null ? ln : this.lean + (ln - this.lean) * Math.min(1, dt / 0.12);
    const mid = lerp3(this.feet.l.pos, this.feet.r.pos, 0.5);
    const hipC = [root[0] + (mid[0] - root[0]) * 0.3, root[1] + (mid[1] - root[1]) * 0.3, this.hipZ - 0.012 * bob];
    // a planted foot never pulled off the ground by a leg that can't reach it: he sits lower instead
    const reachMax = 0.95 * (BONES.thigh + BONES.shin);
    [["l", 1], ["r", -1]].forEach(([sd, sg]) => {
      const f = this.feet[sd];
      if (f.step) return;
      const hj = add(hipC, mul(Lh, sg * 0.13));
      const horiz = Math.hypot(f.pos[0] - hj[0], f.pos[1] - hj[1]);
      const zMax = f.pos[2] + Math.sqrt(Math.max(0.2, reachMax * reachMax - horiz * horiz));
      if (hipC[2] > zMax) hipC[2] = zMax;
    });
    const torso = BONES.torso || 0.573;
    const lean = Math.min(this.lean, torso * 0.6);
    const shoC = add(add(hipC, mul(Fs, lean)), [0, 0, Math.sqrt(Math.max(0.05, torso * torso - lean * lean))]);
    const J = new Array(17).fill(null).map(() => [0, 0, 0]);
    J[11] = add(hipC, mul(Lh, 0.13)); J[12] = add(hipC, mul(Lh, -0.13));
    J[5] = add(shoC, mul(Ls, 0.22)); J[6] = add(shoC, mul(Ls, -0.22));
    [["l", 11, 13, 15], ["r", 12, 14, 16]].forEach(([s, h, k, a]) => {
      const pole = add(Fh, mul(Lh, s === "l" ? 0.45 : -0.45));
      const [m, tt] = ik2(J[h], this.feet[s].pos, BONES.thigh, BONES.shin, pole);
      J[k] = m; J[a] = tt;
    });
    J[7] = add(J[5], [0, 0, -BONES.upper]); J[8] = add(J[6], [0, 0, -BONES.upper]);
    J[9] = add(J[7], mul(Fs, BONES.fore)); J[10] = add(J[8], mul(Fs, BONES.fore));
    J[0] = add(shoC, [0, 0, 0.2]);
    for (let n = 1; n <= 4; n++) J[n] = J[0].slice();

    // ---- the eyes: on his man; scanning, on whoever could come free — else a look each way
    if (job === "scan") {
      const th = (ctx.threats || []).filter((q) => Math.hypot(q[0] - root[0], q[1] - root[1]) < 7)
        .sort((a, b) => Math.hypot(a[0] - root[0], a[1] - root[1]) - Math.hypot(b[0] - root[0], b[1] - root[1]))[0];
      if (th) this.scanTo = clamp(angWrap(Math.atan2(th[1] - root[1], th[0] - root[0]) - downYaw), -70 * DEG, 70 * DEG);
      else if (t >= this.scanAt) { this.scanTo = (this.scanTo > 0 ? -1 : 1) * (30 + 15 * Math.abs(Math.sin(t * 3.1))) * DEG; this.scanAt = t + 0.75; }
      const want = downYaw + this.scanTo;
      this.lookYaw = this.lookYaw == null ? downYaw : this.lookYaw + clamp(angWrap(want - this.lookYaw), -6 * dt, 6 * dt);
      this.look = [Math.cos(this.lookYaw), Math.sin(this.lookYaw)];
    } else if (job === "double" && ctx.lookAt) {
      // on the double, his eyes are on the backer he'd come off to
      const ly = Math.atan2(ctx.lookAt[1] - root[1], ctx.lookAt[0] - root[0]);
      this.lookYaw = ly; this.look = [Math.cos(ly), Math.sin(ly)];
    } else if (man) { this.lookYaw = manYaw; this.look = [Math.cos(manYaw), Math.sin(manYaw)]; }
    else { this.lookYaw = null; this.look = null; }
    this.last = { job, manD, manRel, hipYaw: this.hipYaw, os };
    return { J };
  }

  // where his hands go (scene targets [l, r]) on the pose the animator built from body()
  hands(J, ctx) {
    const { t, man, job } = ctx;
    const H = PASS_SET.hands;
    const { F, L, sho } = bodyFrame(J);
    const chestZ = sho[2] - 0.16;
    const at = (f, z, w, s) => add(add([sho[0], sho[1], sho[2] + z], mul(F, f)), mul(L, s * w));
    if (job === "scan") {
      // wide and ready (the film's scanning center: hands ~1.3 yd apart), up a bit as somebody comes
      return [at(0.24, -0.3, H.wideW, 1), at(0.24, -0.3, H.wideW, -1)];
    }
    let l = at(H.readyF, H.readyZ, H.readyW, 1), r = at(H.readyF, H.readyZ, H.readyW, -1);
    if (!man) return [l, r];
    const d = sub([man[0], man[1], chestZ], [sho[0], sho[1], chestZ]);
    const dist = Math.hypot(d[0], d[1]);
    const n = flat(d), side = [-n[1], n[0], 0];
    // his chest, a little short of the middle of him
    const chest = sub([man[0], man[1], chestZ + 0.04], mul(n, 0.3));
    if (job === "doubled") {
      // a hand on each of them
      const m2 = ctx.man2 || man;
      const on = (m) => { const v = flat(sub([m[0], m[1], 0], [sho[0], sho[1], 0])); return sub([m[0], m[1], chestZ], mul(v, 0.32)); };
      const a = on(man), b = on(m2);
      const la = (a[0] - sho[0]) * L[0] + (a[1] - sho[1]) * L[1], lb = (b[0] - sho[0]) * L[0] + (b[1] - sho[1]) * L[1];
      return la >= lb ? [a, b] : [b, a];
    }
    if (job === "stack") {
      // arms locked out on his chest (further off him than a pass-pro fit)
      const c = sub([man[0], man[1], chestZ + 0.05], mul(n, 0.42));
      return [add(c, mul(side, 0.15)), add(c, mul(side, -0.15))];
    }
    if (job === "rush") {
      // club and rip: the hands keep working, the inside arm (toward his lane) rips up through every other beat
      const w = 2 * Math.PI * 1.7 * t;
      const lst = this.last || {};
      const work = Math.sign(angWrap((lst.hipYaw ?? 0) - Math.atan2(n[1], n[0]))) || 1; // + = working to his left
      let hl = add(chest, mul(side, 0.16)), hr = add(chest, mul(side, -0.16));
      const sA = Math.sin(w), sB = Math.sin(w + Math.PI);
      hl = add(add(hl, mul(n, 0.15 * sA)), [0, 0, (work > 0 ? 0.2 : 0.06) * Math.max(0, sA)]);
      hr = add(add(hr, mul(n, 0.15 * sB)), [0, 0, (work < 0 ? 0.2 : 0.06) * Math.max(0, sB)]);
      return [hl, hr];
    }
    if (job === "double") {
      // both hands on his near half (the half toward me — my teammate has the other)
      const latOff = ((man[0] - sho[0]) * L[0] + (man[1] - sho[1]) * L[1]);
      const near = latOff > 0 ? -1 : 1;
      return [add(add(chest, mul(side, 0.14)), mul(side, 0.12 * near)), add(add(chest, mul(side, -0.14)), mul(side, 0.12 * near))];
    }
    if (job === "engaged" || job === "drive" || (job === "help" && dist < 1.2)) {
      // a rusher working outside him (his far side off my chest) → hand fighting: strike, reset, strike
      const latOff = ((man[0] - sho[0]) * L[0] + (man[1] - sho[1]) * L[1]);
      // (outside him = off his downfield line toward his outside — a center / guard: off it either way)
      const lst = this.last || {};
      const outside = (job === "engaged" && lst.manRel != null && Math.abs(lst.manRel) > (lst.os ? 22 : 35) * DEG && (!lst.os || Math.sign(lst.manRel) === lst.os))
        || (job === "drive" && lst.manRel != null && Math.abs(lst.manRel) > 25 * DEG); // (a run block: working off either shoulder)
      let hl = add(chest, mul(side, 0.14)), hr = add(chest, mul(side, -0.14));
      if (job === "help") {
        // the near half of him: both hands on the shoulder closest to me
        const near = latOff > 0 ? -1 : 1;
        hl = add(hl, mul(side, 0.12 * near)); hr = add(hr, mul(side, 0.12 * near));
      }
      if (outside) {
        const w = 2 * Math.PI * PASS_SET.fightHz * t;
        const strike = (ph) => { const s = Math.sin(w + ph); return { f: 0.13 * s, z: 0.09 * Math.cos(w * 0.5 + ph) }; };
        const a = strike(0), b = strike(Math.PI);
        hl = add(add(hl, mul(n, a.f)), [0, 0, a.z]); hr = add(add(hr, mul(n, b.f)), [0, 0, b.z]);
      }
      return [hl, hr];
    }
    // the punch: as he closes the hands go from ready to his chest, inside
    const e = smooth((H.punchAt - dist) / (H.punchAt - H.punchFull));
    if (e > 0) {
      const pl = add(chest, mul(side, 0.12)), pr = add(chest, mul(side, -0.12));
      // never past arm's length from the shoulders
      const cap = (p, s) => { const v = sub(p, s); const len = Math.hypot(v[0], v[1], v[2]); return len > 0.6 ? add(s, mul(v, 0.6 / len)) : p; };
      l = lerp3(l, cap(pl, J[5]), e); r = lerp3(r, cap(pr, J[6]), e);
    }
    return [l, r];
  }
}
