// src/sim/anim/locomotion.js — the generic running body, built every frame from the sim (user, 2026-12-15: "players
// just do random stuff in pursuit because they did it some other time, like hand fight when they are chasing
// nobody … we don't really have a generic running animation yet"). Film clips are whole tagged moments, so a
// pursuit clip drags whatever else that player did along with it; running is now built from what the sim's body
// is doing right now and nothing else:
//
//   speed            jog → run → sprint: lower hips, more lean, longer arm swing (stride / cadence: stepFeet)
//   acceleration     driving out (lean forward, low) · braking / plant (sit back, hips drop)
//   turning / cuts   the trunk leans into the turn (the sideways force the sim puts on him), hips drop on a plant
//   chest vs travel  the sim's facing (eyes / chest) against where he's moving:
//                      run       hips follow the travel, shoulders / head toward the eyes within reach
//                      backpedal chest over the toes, hips low, short arm pump (DBs, LBs, a dropping QB)
//                      shuffle   square to the eyes, wide feet, hands out front (a slide, a mirror step)
//                      stand     athletic (defense: hands ready) or relaxed (offense)
//   arms             swing opposite the legs, in step with the feet (stepFeet's swing phase), elbows bent back
//
// It decides nothing: every input is the sim's. His ratings / body shape it (style.js: effort, agility, size).
import { add, mul, setArm, setLeg, ik2, BONES } from "./procedural.js";
import { STYLE, NEUTRAL, effortOf } from "./style.js";
import { gaitPose, idlePose, oneShotPose, boneLens, reLimb, LIMBS } from "./mocap.js";

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angWrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dirOf = (yaw) => [Math.cos(yaw), Math.sin(yaw), 0];
const leftOf = (yaw) => [-Math.sin(yaw), Math.cos(yaw), 0];
const turn = (cur, want, max) => (cur == null ? want : cur + clamp(angWrap(want - cur), -max, max));

// Tunables in one place — what the Animation Tester sessions change "animation-wide"
export const LOCO = {
  standHip: { off: 0.93, def: 0.89 },
  runHip: 0.93, hipPerSpeed: 0.009, hipDrive: 0.02,         // yd lower per yd/s, and while driving
  pedalHip: 0.83, shuffleHip: 0.84, plantDrop: 0.06,
  lean: 0.06, leanPerSpeed: 0.013, leanDrive: 0.02, leanBrake: 0.025, leanMax: 0.34,
  pedalLean: 0.17, shuffleLean: 0.13, standLean: 0.1,
  turnLean: 0.022, turnLeanMax: 0.2,                         // shoulders into the turn per yd/s² sideways
  bounce: 0.03,                                              // hips up through each stride at full speed
  armSwing: 0.24, armRise: 0.15,                            // hand travel fore / aft, and up toward the chin
  stepWidth: { run: 0.13, pedal: 0.18, shuffle: 0.3, stand: 0.21 },
  shoReach: 55 * DEG,                                        // shoulders / head can be this far off the hips
  hipTurn: 9, shoTurn: 11,                                   // rad/s
};

// Motion capture body (mocap.js, user 2026-12-16): how much extra the sim's forces tip him, on top of the
// lean already in the capture. Angles in radians.
export const MOCAP_LOCO = {
  turnLean: 0.028, turnLeanMax: 0.32,    // into the turn, per yd/s² sideways
  driveLean: 0.025, driveMax: 0.12,      // forward while accelerating
  brakeLean: 0.03, brakeMax: 0.22,       // back while braking / planting
  plantDrop: 0.09,                       // hips down on a hard plant (yd)
  defStand: 0.05,                        // a defender standing sinks into an athletic base (yd)
  slip: 0.3,                             // a planted foot this far from where the body wants it lets go (yd)
  revSpeed: 2.2, revTurn: 1.9,           // a reversal (Running Turn 180): from this speed, heading swings past this
};

// The plant and cut (user 2026-12-16: "if he changes direction, he plants his foot and does so. mxoyyoumdmv7 has a
// good plant a little after 1.76"). Measured on that clip (RB toss, pressing the line, ~4.4 yd/s): the hips sink
// ~0.15 yd over ~0.15 s, the outside foot plants ~0.5 yd outside his old line and ~0.3 yd ahead of the hips, holds
// ~0.2 s while the chest stays forward over it, then he drives off it the new way. It fires when the sim turns his
// chest off his run while he's braking — that's when the sim's body is changing direction hard.
export const CUT = {
  faceOff: 25 * DEG, brake: 5, minSpeed: 2.5,  // chest this far off the run, braking this hard (yd/s²), this fast
  sink: 0.13, hold: 0.24, T: 0.45,             // s: hips down by, foot held until, all done by
  drop: 0.15, footOut: 0.5, footAhead: 0.3,    // yd (at a full-depth cut)
  lean: 0.1,                                   // rad: chest forward over the plant
  cool: 0.35,                                  // s before another can start
};
// A ball carrier's cut is a juke (user 2026-12-16: "juke moves to look more realistic player should drop pad level
// and launch off of outside foot"): the pads drop (hips ~0.24 yd, chest folded forward), the outside foot plants
// wider and a touch less ahead, then he LAUNCHES off it — the whole body tips into the new way as the plant leg
// pushes, and comes back up into his run. (Better once there are juke clips to measure — RB "Juke" tags.)
export const JUKE = { drop: 0.24, lean: 0.3, footOut: 0.64, footAhead: 0.2, launch: 0.34, cap: 0.08 };

// A ball carrier's two looks (user 2026-12-16: "if user is keeping him slow, it should look like he is reading. when
// he moves the mouse to hit the hole, he should look like he explodes"). Read: hips down, chest over his feet, short
// quick steps. Explode: driving out of it — low, leaning hard, quick drive steps.
export const CARRY = {
  readEffort: 0.55, readBand: 0.2,             // reading below this share of his top speed (fading over the band)
  readDrop: 0.08, readLean: 0.12, readCad: 0.55,  // yd, rad, extra cadence floor (× the clips' own)
  burstFrom: 1.5, burstBand: 4,                  // exploding: forward acceleration past this (yd/s²), full over the band
  burstDrop: 0.04, burstLean: 0.2, burstCad: 0.25,
  baseDrop: 0.1, baseLean: 0.14,               // slow with it, not reading (out of a mesh, gathering, getting going): low, not standing up
};

// The QB rolling out (user 2026-12-16, film refs): to his throwing side (mxp0bzuejyu0 @ 2.23–3.29 s) he runs tall
// (hips ~0.93), ball up by his back shoulder, hips ~20° and shoulders ~35° open toward the line; to his off side
// (mxp0fke3pol5 @ 3.58–5.31 s) he's lower (hips ~0.85), leaning into the run, hips ~30° open and his shoulders
// turned nearly square to the line (~60° off his run) so he can throw across his body, ball at the chest.
export const ROLL = {
  dom: { hips: 22 * DEG, sho: 35 * DEG, drop: 0, lean: 0.03 },
  off: { hips: 28 * DEG, sho: 62 * DEG, drop: 0.07, lean: 0.14 },
};

// A linebacker's drop (user 2026-12-16, film mxoz8adwcfne / mxp0gm5klbbd): going back with any speed he opens his
// hips and runs it — hips ~40° off his run toward the QB, shoulders as far round as they go, head on the QB —
// rather than backpedalling or sliding sideways. Slowing into his landmark he squares back up and settles (LOW_BASE: low, wide).
export const DROP_OPEN = { from: 2.6, keep: 2.0, hips: 40 * DEG, sho: 95 * DEG };
// A DB in coverage (user 2026-12-16: "go through all the zone drop clips … really iron out DBs transitions. reading
// leverage is a massive part of the game"). Measured on all 15 DB coverage clips (zone drops, COD, backpedal, man:
// 62 hip flips, 40 breaks): moving back he keeps his hips OPEN to the QB — ~47° at a pedal (4.2 yd/s, travel ~156°
// off the hips), ~67° bailing (3.9 yd/s, travel ~90° off them), ~93° even running — never turned his back the way
// the sim's "flat out, turn and run" did (130°). Eyes stay on the QB (the shoulders turn ~a third as far).
export const DB_COVER = { hipsLo: 45 * DEG, hipsHi: 95 * DEG, from: 3, band: 4, sho: 0.35, minOff: 60 * DEG, flipAt: 155 * DEG,
  pedalLean: 0.36 }; // rad: chest kept over the knees in his pedal (film ~2° forward; the capture's backward run leans ~12° back)

// Breaking down on the ball carrier (user 2026-12-16, film mxozlbnepd0w): closing the last few yards he sinks,
// widens, chops his feet and squares his chest to the hip the sim has him attacking (his leverage side).
export const BREAKDOWN = { drop: 0.14, lean: 0.06, wide: 0.1, cad: 0.6, hips: 0.5 };

// Taking on a blocker (user 2026-12-16, film mxp00frsrbbd): chest square to him and leaning INTO him (~0.4 yd of
// shoulders over the hips in the film), base wide — whichever way the block is moving him.
export const RELEASE = { drop: 0.04, lean: 0.15, cap: 0.12, torso: 0.36, hold: 0.6, fade: 0.5 }; // lean / cap: whole-body tilt, torso: the chest folded over the hips (radians)
export const ENGAGE = { lean: 0.22, hips: 0.6, wide: 0.12, drop: 0.06 };

// Film, Arkansas–Tennessee 2026 wk 6 (user 2026-12-16 "watch them then update or add animations"):
// SIT   a hitch / curl break (mxqmn31adnft @ 2.65–3.72 s): he sits down into it — ~8 → <2 yd/s over ~0.5 s, the hips
//       their lowest of the route (~10% under his run) and the chest back behind them (−12° against +23° in the stem),
//       then turns to the QB and stands up. Replaces the generic plant & cut on those routes.
// SWING the back on a swing (mxqmnjt92gx9): out of the open step / crossover low and leaning (the release, ~29°), then
//       from ~1.8 s after the snap he runs TALL — no lean, hips up — shoulders ~20–35° back toward the QB, eyes on him.
// READ  a linebacker reading (mxqn7qztv2da @ 0–2.05 s): barely moving, wide, hips sinking ~0.1 yd over ~2 s, chest
//       15–25° forward, hands low in front of his thighs (animator), then the trigger.
// BROKEN a carrier breaking a tackle: drops his pad level and leans through it, away from the man (a stiff arm with the
//       free hand, animator); a dive at his legs: he stumbles forward over it, a hand down for balance.
export const SIT = { drop: 0.1, lean: 0.14, from: 2, band: 4 };
export const SWING = { sho: 32 * DEG, hips: 0.35, tall: 0.85 };
export const READ = { drop: 0.07, lean: 0.14, speed: 1.6, until: 2.6 };
// Waiting on a screen (film mxqnn0g3feeh @ 0.98–2.49 s, WR screen): set, hips down ~0.2 yd (1.10 → 0.89) on a wide
// base, chest a touch forward, eyes on the QB — the read posture, deeper; off once he's moving (> ~1.6 yd/s)
export const SCREEN_WAIT = { drop: 0.16, lean: 0.1 };
export const BROKEN = { drop: 0.1, lean: 0.2, diveLean: 0.3, away: 0.22 };

const brakeA0 = (along) => Math.max(0, -along);

export class Locomotion {
  // mocap: prepareMocap(doc) (mocap.js) — when given, the run / backpedal / shuffle / idle come from motion
  // capture; without it, the hand-built body below (the old one, kept for comparing)
  constructor({ defense = false, mocap = null, seed = 0 } = {}) {
    this.defense = defense;
    this.mocap = mocap;
    this.seed = seed;
    this.gst = { phase: 0 };   // the gait's phase
    this.mw = 0;               // standing (0) … moving (1), eased
    this.idleT = 0;
    this.lock = { l: null, r: null };
    this.heads = [];           // recent travel headings, to spot a reversal
    this.rev = null;           // a reversal one-shot playing
    this.cut = null;           // a plant and cut playing
    this.cutCool = 0;
    this.carryW = { read: 0, burst: 0, base: 0 };
    this.hipYaw = null; this.shoYaw = null;
    this.prevVel = null; this.acc = [0, 0];
    this.arm = 0;            // left hand: +1 forward … -1 back
    this.mode = "stand";
    this.sm = null;          // smoothed height / lean / width, so run ↔ backpedal ↔ shuffle doesn't pop
    this.hands = null;       // smoothed hand spots, in the shoulders' frame
    this.vs = null;          // the sim's velocity, smoothed: its heading wobbles a little frame to frame
    this.velYaw = null;      // travel direction, kept when he stops (so "sideways" doesn't flip frames)
  }

  // ctx: { root [x, y] scene, vel scene yd/s, face scene unit (the sim's facing), dt, feet (stepFeet state), cutting,
  //        style (style.styleOf: his ratings / body) }
  body(ctx) {
    const { root, vel, face, dt, feet = {} } = ctx;
    const st = ctx.style || NEUTRAL;
    const kv = 1 - Math.exp(-dt / 0.06);
    this.vs = this.vs ? [this.vs[0] + (vel[0] - this.vs[0]) * kv, this.vs[1] + (vel[1] - this.vs[1]) * kv] : [vel[0], vel[1]];
    const vs = this.vs;
    const speed = Math.hypot(vs[0], vs[1]);
    const effort = effortOf(speed, st);
    const faceYaw = Math.atan2(face[1], face[0]);
    if (speed > 0.3 || this.velYaw == null) this.velYaw = speed > 0.3 ? Math.atan2(vs[1], vs[0]) : faceYaw;
    const velYaw = this.velYaw;
    // acceleration, smoothed (the body reacts over ~0.1 s)
    if (this.prevVel) {
      const a = [(vs[0] - this.prevVel[0]) / dt, (vs[1] - this.prevVel[1]) / dt];
      this.acc = [this.acc[0] + (a[0] - this.acc[0]) * 0.18, this.acc[1] + (a[1] - this.acc[1]) * 0.18];
    }
    this.prevVel = vs.slice();
    const Fv = dirOf(velYaw), Lv = leftOf(velYaw);
    const along = this.acc[0] * Fv[0] + this.acc[1] * Fv[1];
    const side = this.acc[0] * Lv[0] + this.acc[1] * Lv[1];

    // ---- what kind of movement
    const rel = angWrap(velYaw - faceYaw);
    // (with a little hysteresis, so he doesn't flicker between two at a threshold)
    const was = this.mode, ar = Math.abs(rel);
    let mode;
    if (speed < (was === "stand" ? 0.8 : 0.6)) mode = "stand";
    else if (ar < (was === "run" ? 63 : 55) * DEG || speed > (was === "run" ? 5.1 : 5.5)) mode = "run"; // flat out he turns and runs
    else if (ar > (was === "pedal" ? 117 : 125) * DEG) mode = "pedal";
    else mode = "shuffle";
    if (ctx.roll && speed > 1.5) mode = "run"; // a rollout is a run, wherever his eyes are (the chest opens: ROLL)
    // a linebacker dropping with speed opens his hips and runs it (DROP_OPEN)
    if (ctx.dropOpen && mode !== "stand" && Math.abs(rel) > (this.opened ? 45 : 55) * DEG && speed > (this.opened ? DROP_OPEN.keep : DROP_OPEN.from)) { mode = "run"; this.opened = true; }
    else this.opened = false;
    // a DB in coverage moving away from his eyes: hips open to the side he's going, never more than DB_COVER.hipsHi
    // (hips opened off the QB, not wherever the sim has his eyes — film: ~93° at most even bailing deep; and the side
    // he opens to holds until he's clearly going the other way, so straight back doesn't flicker him side to side)
    let cover = 0, coverYaw = faceYaw;
    if (ctx.dbCover) {
      coverYaw = ctx.dbCover.qbYaw != null ? ctx.dbCover.qbYaw : faceYaw;
      const rq = angWrap(velYaw - coverYaw);
      if (mode !== "stand" && Math.abs(rq) > DB_COVER.minOff) {
        const sg = Math.sign(rq) || 1;
        cover = this.coverSide && this.coverSide !== sg && Math.abs(rq) > DB_COVER.flipAt ? this.coverSide : sg;
        mode = "shuffle";
      }
    }
    this.coverSide = cover || null;
    // how much he's going away from the QB (for the pedal's lean): 0 at 110° off him, 1 straight away
    this.coverAway = ctx.dbCover ? clamp((Math.abs(angWrap(velYaw - coverYaw)) - 110 * DEG) / (40 * DEG), 0, 1) : 0;
    this.mode = mode;

    // ---- hips and shoulders
    let hipT, shoT;
    if (mode === "run") { hipT = velYaw; shoT = velYaw + clamp(angWrap(faceYaw - velYaw), -LOCO.shoReach, LOCO.shoReach); }
    else { hipT = faceYaw; shoT = faceYaw; }
    // rolling out: hips and shoulders opened toward the line by how far he's got into the run (ROLL)
    const roll = ctx.roll && mode === "run" ? ROLL[ctx.roll.dom ? "dom" : "off"] : null;
    const rollW = roll ? clamp((speed - 2) / 1.5, 0, 1) : 0;
    this.lastRoll = ctx.roll ? ctx.roll.dom : null;
    if (roll) {
      const sg = Math.sign(angWrap(ctx.roll.downYaw - velYaw)) || 1;
      hipT = velYaw + sg * roll.hips * rollW; shoT = velYaw + sg * roll.sho * rollW;
    }
    if (this.opened) {
      const sg = Math.sign(angWrap(faceYaw - velYaw)) || 1;
      hipT = velYaw + sg * Math.min(DROP_OPEN.hips, Math.abs(angWrap(faceYaw - velYaw)) * 0.6); shoT = velYaw + sg * Math.min(Math.abs(angWrap(faceYaw - velYaw)), DROP_OPEN.sho);
    }
    if (cover) {
      const rq = Math.abs(angWrap(velYaw - coverYaw));
      const h = Math.min(rq, DB_COVER.hipsLo + (DB_COVER.hipsHi - DB_COVER.hipsLo) * clamp((speed - DB_COVER.from) / DB_COVER.band, 0, 1));
      hipT = coverYaw + cover * h; shoT = coverYaw + cover * h * DB_COVER.sho;
    }
    // breaking down on the carrier: chest (and half the hips) squared to the hip he's attacking
    const bd = ctx.breakdown && ctx.breakdown.w > 0 ? ctx.breakdown : null;
    const eg = ctx.engageAt || null;
    if (eg) {
      const toYaw = Math.atan2(eg[1] - root[1], eg[0] - root[0]);
      shoT = toYaw; hipT = hipT + angWrap(toYaw - hipT) * ENGAGE.hips;
    }
    if (bd) {
      const aimYaw = Math.atan2(bd.aim[1] - root[1], bd.aim[0] - root[0]);
      shoT = shoT + angWrap(aimYaw - shoT) * bd.w; hipT = hipT + angWrap(aimYaw - hipT) * BREAKDOWN.hips * bd.w;
    }
    const la = ctx.lookAt && mode === "run" ? ctx.lookAt : null;
    if (la) {
      const toQ = angWrap(Math.atan2(la.at[1] - root[1], la.at[0] - root[0]) - velYaw);
      const o = clamp(toQ, -SWING.sho, SWING.sho) * la.w;
      shoT = velYaw + o; hipT = velYaw + o * SWING.hips;
    }
    this.hipYaw = turn(this.hipYaw, hipT, LOCO.hipTurn * st.turnRate * dt);
    this.shoYaw = turn(this.shoYaw, shoT, LOCO.shoTurn * st.turnRate * dt);
    const off = angWrap(this.shoYaw - this.hipYaw);
    if (Math.abs(off) > LOCO.shoReach) this.shoYaw = this.hipYaw + Math.sign(off) * LOCO.shoReach;

    // ---- height and lean
    const L = LOCO;
    const drive = Math.max(0, along), brake = Math.max(0, -along);
    let hipZ, lean;
    if (mode === "run") {
      hipZ = L.runHip - L.hipPerSpeed * speed - L.hipDrive * clamp(drive / 4, 0, 1);
      lean = clamp(L.lean + L.leanPerSpeed * speed + STYLE.effort.lean * effort * effort + L.leanDrive * clamp(drive / 3, 0, 2) - L.leanBrake * clamp(brake / 4, 0, 3), -0.08, L.leanMax);
    } else if (mode === "pedal") { hipZ = L.pedalHip; lean = L.pedalLean; }
    else if (mode === "shuffle") { hipZ = L.shuffleHip; lean = L.shuffleLean; }
    else { hipZ = this.defense ? L.standHip.def : L.standHip.off; lean = L.standLean; }
    // a plant (hard braking or a hard sideways push) sits him down
    const plant = clamp((brake - 5) / 8, 0, 1) + clamp((Math.abs(side) - 6) / 8, 0, 1) + (ctx.cutting ? 0.6 : 0);
    hipZ -= L.plantDrop * st.plant * clamp(plant, 0, 1);
    // agile men chop their steps braking into a break (stepFeet reads it)
    feet.chop = mode === "run" || mode === "pedal" ? st.chop * clamp((brake - 2) / 6, 0, 1) : 0;
    // smooth the posture between modes (~0.12 s)
    const k = 1 - Math.exp(-dt / (0.12 / st.quick));
    const wdt0 = L.stepWidth[mode] * st.width;
    // the lean as one vector (forward over the hips' or the shoulders' way, plus into the turn), so a change of
    // mode or of which way he leans eases over instead of jumping
    const tlMax = L.turnLeanMax * st.turnLean;
    const tlT = clamp(side * L.turnLean * st.turnLean, -tlMax, tlMax);
    const Fl = dirOf(mode === "run" ? this.hipYaw : this.shoYaw);
    const lv = [Fl[0] * lean + Lv[0] * tlT, Fl[1] * lean + Lv[1] * tlT];
    if (!this.sm) this.sm = { hipZ, lv, tl: tlT, wdt: wdt0 };
    this.sm.hipZ += (hipZ - this.sm.hipZ) * k; this.sm.wdt += (wdt0 - this.sm.wdt) * k;
    this.sm.lv = [this.sm.lv[0] + (lv[0] - this.sm.lv[0]) * k, this.sm.lv[1] + (lv[1] - this.sm.lv[1]) * k];
    this.sm.tl += (tlT - this.sm.tl) * k;
    if (this.mocap) return this.bodyMocap({ root, dt, feet, st, speed, velYaw, faceYaw, mode, along, side, plant: clamp(plant, 0, 1), k, effort, carrier: !!ctx.carrier, rollX: roll ? { drop: roll.drop * rollW, lean: roll.lean * rollW } : null, low: ctx.low || null, since: ctx.since, bdW: bd ? bd.w : 0, engageAt: eg, lunge: ctx.lunge || 0, releaseT: ctx.releaseT ?? null, sit: !!ctx.sit, read: ctx.read ?? null, wait: !!ctx.wait, cover: !!ctx.dbCover, tall: la ? la.w : 0, broken: ctx.broken || null });
    hipZ = this.sm.hipZ;
    // bounce, on the gait clock (stepFeet): low at each landing, high mid-flight
    const ph = feet.phase;
    if (ph != null && mode === "run") hipZ += L.bounce * st.bounce * clamp(speed / 7, 0, 1) * -Math.cos(4 * Math.PI * ph);

    const Fh = dirOf(this.hipYaw), Lh = leftOf(this.hipYaw);
    const Fs = dirOf(this.shoYaw), Ls = leftOf(this.shoYaw);
    // into the turn: the sim's sideways force leans the shoulders that way, the hips a little the other.
    // The trunk is one fixed length (BONES.torso), tipped by the lean.
    const tl = this.sm.tl;
    const hipC = add([root[0], root[1], hipZ], mul(Lv, -tl * 0.25));
    const lvx = this.sm.lv[0], lvy = this.sm.lv[1];
    const up = Math.sqrt(Math.max(0.05, BONES.torso * BONES.torso - lvx * lvx - lvy * lvy));
    const shoC = add(hipC, [lvx, lvy, up]);

    const J = new Array(17).fill(null).map(() => [0, 0, 0]);
    J[11] = add(hipC, mul(Lh, 0.12)); J[12] = add(hipC, mul(Lh, -0.12));
    J[5] = add(shoC, mul(Ls, 0.21)); J[6] = add(shoC, mul(Ls, -0.21));

    // ---- feet: under the hips (stepFeet plants them and paces the strides)
    const wdt = this.sm.wdt;
    const g = [hipC[0], hipC[1], 0.08];
    J[15] = add(g, mul(Lh, wdt)); J[16] = add(g, mul(Lh, -wdt));
    // knees bent forward, the mannequin's own bone lengths (stepFeet re-solves them to where the feet are)
    [[11, 13, 15], [12, 14, 16]].forEach(([h, kn, a]) => { const [m, t] = ik2(J[h], J[a], BONES.thigh, BONES.shin, Fh); J[kn] = m; J[a] = t; });

    // ---- arms, on the gait clock: the left foot lands ahead (phase 0) with the left hand back, the right foot
    // lands (phase 0.5) with the left hand forward
    if (ph != null) this.arm = -Math.cos(2 * Math.PI * (ph + 0.04));
    else this.arm *= 0.85;
    // arm drive from effort (his speed against his own top), not raw speed: a fast man cruising keeps them easy
    const A = (mode === "run" ? clamp(STYLE.effort.armBase + STYLE.effort.arms * effort, 0.25, 1.2) * clamp(speed / 3, 0.3, 1) : mode === "pedal" ? 0.35 : 0) * st.arms;
    const hand = (s, a) => {
      const out = s === "l" ? 1 : -1;
      if (mode === "run" || mode === "pedal") {
        const fwd = 0.05 + L.armSwing * a * A;
        const z = shoC[2] - 0.34 + L.armRise * Math.max(0, a) * A;
        return add(add([shoC[0], shoC[1], z], mul(Fs, fwd)), mul(Ls, out * (0.16 + st.elbows - 0.04 * Math.max(0, a))));
      }
      if (mode === "shuffle" || this.defense) return add(add([shoC[0], shoC[1], shoC[2] - 0.42], mul(Fs, 0.26)), mul(Ls, out * 0.2));
      return add(add([shoC[0], shoC[1], shoC[2] - 0.55], mul(Fs, 0.07)), mul(Ls, out * 0.24));
    };
    // placeholder arms (setArm needs a bone length to start from)
    J[7] = add(J[5], [0, 0, -BONES.upper]); J[8] = add(J[6], [0, 0, -BONES.upper]);
    J[9] = add(J[7], [0, 0, -BONES.fore]); J[10] = add(J[8], [0, 0, -BONES.fore]);
    const back = mul(Fs, mode === "run" ? -1.4 : -0.6); // elbows bend back when running
    // hand spots in the shoulders' frame, smoothed (so a change of mode eases the arms over too)
    const toLocal = (w) => { const d = [w[0] - shoC[0], w[1] - shoC[1], w[2] - shoC[2]]; return [d[0] * Fs[0] + d[1] * Fs[1], d[0] * Ls[0] + d[1] * Ls[1], d[2]]; };
    const toWorld = (q) => add(add(add(shoC, mul(Fs, q[0])), mul(Ls, q[1])), [0, 0, q[2]]);
    const want = [toLocal(hand("l", this.arm)), toLocal(hand("r", -this.arm))];
    const kh = 1 - Math.exp(-dt / (ph != null && mode === "run" ? 0.035 : 0.1));
    this.hands = this.hands ? this.hands.map((h, i) => h.map((v, j) => v + (want[i][j] - v) * kh)) : want;
    setArm(J, "l", toWorld(this.hands[0]), back);
    setArm(J, "r", toWorld(this.hands[1]), back);
    return { J, mode };
  }

  // The motion-capture body. Everything that decides — speed, which way he travels, which way the hips / chest
  // face, how hard he's accelerating or being pushed sideways — is the sim's (worked out in body() above); the
  // capture only says how a person's limbs move doing that.
  bodyMocap({ root, dt, feet, st, speed, velYaw, faceYaw, mode, along, side, plant, k, effort, carrier, rollX, low, since, bdW = 0, engageAt = null, lunge = 0, releaseT = null, sit = false, read = null, wait = false, cover = false, tall = 0, broken = null }) {
    const M = this.mocap, P = MOCAP_LOCO;
    const ease = (tau) => 1 - Math.exp(-dt / tau);
    // ---- a plant and cut: the chest has come off the run while he's braking hard
    const brakeA = Math.max(0, -along);
    const turnOff = angWrap(faceYaw - velYaw);
    this.cutCool = Math.max(0, this.cutCool - dt);
    // (a hitch / curl sits down into its break instead: SIT)
    const sitT = sit ? clamp((brakeA0(along) - SIT.from) / SIT.band, 0, 1) * clamp(speed / 1.2, 0, 1) : 0;
    this.sitW = (this.sitW || 0) + (sitT - (this.sitW || 0)) * ease(sitT > (this.sitW || 0) ? 0.06 : 0.3);
    const lbReadT = read != null && read < READ.until ? clamp((READ.speed - speed) / 0.8, 0, 1) : 0;
    const waitT = wait ? clamp((READ.speed - speed) / 0.8, 0, 1) : 0;
    this.waitW = (this.waitW || 0) + (waitT - (this.waitW || 0)) * ease(0.2);
    this.readW = (this.readW || 0) + (lbReadT - (this.readW || 0)) * ease(0.15);
    const readDeep = clamp((read || 0) / 2, 0, 1);
    this.tallW = (this.tallW || 0) + (tall - (this.tallW || 0)) * ease(0.2);
    const bw = broken ? broken.w : 0;
    if (!sit && !this.cut && !this.rev && !this.cutCool && speed > CUT.minSpeed && brakeA > CUT.brake && Math.abs(turnOff) > CUT.faceOff && Math.abs(turnOff) < 150 * DEG) {
      const depth = clamp((speed - 2) / 3, 0.4, 1) * clamp(Math.abs(turnOff) / (60 * DEG), 0.5, 1);
      // the outside foot: on the side away from the new way, ~0.5 yd outside his old line, a little ahead
      const Fv = dirOf(velYaw), out = mul(leftOf(velYaw), -Math.sign(turnOff));
      const hipG = [root[0], root[1]];
      const pick = ["l", "r"].map((s2) => { const f = this.lock[s2]; const q = f ? f.pos : hipG; return { s: s2, d: (q[0] - hipG[0]) * out[0] + (q[1] - hipG[1]) * out[1] }; });
      const foot = pick[0].d >= pick[1].d ? "l" : "r";
      const juke = !!carrier;
      const fA = juke ? JUKE.footAhead : CUT.footAhead, fO = juke ? JUKE.footOut : CUT.footOut;
      const spot = [hipG[0] + Fv[0] * fA + out[0] * fO * depth, hipG[1] + Fv[1] * fA + out[1] * fO * depth, 0.08];
      this.cut = { t: 0, depth, foot, spot, fromJ: this.lastBody || null, juke, sgn: Math.sign(turnOff) };
      // his gait lands that foot now (0 = left touchdown, 0.5 = right), blended over from where it was
      this.gst.phase = foot === "l" ? 0.02 : 0.52;
    }
    let cutEnv = 0, launch = 0, jk = 0;
    if (this.cut) {
      const c = this.cut;
      c.t += dt;
      // the launch: from just before the foot lets go to the end, tipping into the new way and back up
      if (c.juke) { jk = 1; const u = clamp((c.t - (CUT.hold - 0.06)) / (CUT.T - CUT.hold + 0.06), 0, 1); launch = Math.sin(Math.PI * u) * c.sgn * c.depth; }
      cutEnv = c.t < CUT.sink ? c.t / CUT.sink : c.t < CUT.hold ? 1 : clamp(1 - (c.t - CUT.hold) / (CUT.T - CUT.hold), 0, 1);
      cutEnv = cutEnv * cutEnv * (3 - 2 * cutEnv) * c.depth;
      if (c.t >= CUT.T) { this.cut = null; this.cutCool = CUT.cool; }
    }
    // ---- a ball carrier reading the hole, or exploding through it
    const cw = this.carryW;
    const readT = carrier && this.mode !== "pedal" ? clamp((CARRY.readEffort - (effort || 0)) / CARRY.readBand, 0, 1) * clamp((speed - 0.5) / 0.8, 0, 1) * (1 - clamp(Math.max(0, along) / CARRY.burstFrom, 0, 1)) : 0;
    const burstT = carrier || low ? clamp((Math.max(0, along) - CARRY.burstFrom) / CARRY.burstBand, 0, 1) * clamp((speed - 1) / 1.5, 0, 1) : 0;
    cw.read += (readT - cw.read) * ease(0.15);
    cw.burst += (burstT - cw.burst) * ease(burstT > cw.burst ? 0.05 : 0.2);
    // a position that plays low (linebackers: user 2026-12-16 "they should have a strafe forward motion where they
    // stay low"): sitting in his base whenever he isn't running flat out — and right out of his stance
    const lowT = low ? Math.max(clamp((low.upTo - speed) / 2, 0, 1), since != null && since < 0.8 ? 1 : 0) : 0;
    this.lowW = (this.lowW || 0) + (lowT - (this.lowW || 0)) * ease(0.15);
    this.bdW = (this.bdW || 0) + (bdW - (this.bdW || 0)) * ease(0.1);
    // a receiver coming off the line (film mxp0ttmdu57y): out of his stance low, driving, chest out over his feet for
    // the first ~0.6 s of the get-off, then up into his run
    const relT = releaseT == null ? 0 : (releaseT < RELEASE.hold ? 1 : clamp(1 - (releaseT - RELEASE.hold) / RELEASE.fade, 0, 1)) * clamp(speed / 0.5, 0, 1);
    this.relW = (this.relW || 0) + (relT - (this.relW || 0)) * ease(0.04);
    this.egW = (this.egW || 0) + ((engageAt ? 1 : 0) - (this.egW || 0)) * ease(0.1);
    if (engageAt) this.egAt = engageAt;
    const lowDrop = (low ? low.drop * this.lowW : 0) + BREAKDOWN.drop * this.bdW + ENGAGE.drop * this.egW + SIT.drop * this.sitW + READ.drop * readDeep * this.readW + SCREEN_WAIT.drop * this.waitW + BROKEN.drop * bw,
      lowLean = (low ? low.lean * this.lowW : 0) + BREAKDOWN.lean * this.bdW + READ.lean * this.readW + SCREEN_WAIT.lean * this.waitW - SIT.lean * this.sitW + (broken ? (broken.dive ? BROKEN.diveLean : BROKEN.lean) * bw : 0);
    cw.base = (cw.base || 0) + ((carrier ? clamp((3.5 - speed) / 2, 0, 1) * (1 - cw.read) : 0) - (cw.base || 0)) * ease(0.1);
    // ---- a reversal (he's run one way, now he's going back): the plant-and-pivot from the capture
    this.heads.push({ y: velYaw, v: speed });
    if (this.heads.length > 24) this.heads.shift();                      // ~0.4 s
    const revClip = M.oneShot["Running Turn 180"];
    if (!this.rev && !this.cut && revClip && this.heads.length >= 12) {
      const old = this.heads.reduce((m, h) => (h.v > m.v ? h : m), this.heads[0]);
      const swing = angWrap(velYaw - old.y);
      if (old.v > P.revSpeed && Math.abs(swing) > P.revTurn) {
        // the clip turns right (clockwise); a turn to the left plays it mirrored. Start at the plant (~frame 5).
        // (the capture's crouch is a full-speed plant: turning back from a near stop, only part of it)
        this.rev = { t: 5 / revClip.fps, mirror: swing > 0, clip: revClip, depth: clamp((speed - 1) / 4, 0.3, 1) };
        this.heads = [];
      }
    }
    // ---- standing ↔ moving
    const mwT = clamp((speed - 0.3) / 0.8, 0, 1);
    this.mw += (mwT - this.mw) * ease(0.12);
    const phi = angWrap(velYaw - this.hipYaw);
    const g = gaitPose(M, this.gst, phi, Math.max(speed, 0.4), dt, (st && st.stride) || 1,
      { lo: 0.8 + CARRY.readCad * cw.read + 0.4 * cw.burst + (low ? (low.cad || 0) * this.lowW * clamp((3 - speed) / 1.5, 0, 1) : 0) + BREAKDOWN.cad * this.bdW, hi: 1.25 + CARRY.burstCad * cw.burst });
    this.idleT += dt;
    const idle = idlePose(M, this.idleT + this.idleOff());
    let J = g.J, cl = g.cl, cr = g.cr;
    const lens = boneLens(J);
    if (idle && this.mw < 0.999) {
      const w = this.mw;
      J = idle.map((q, n) => [q[0] + (J[n][0] - q[0]) * w, q[1] + (J[n][1] - q[1]) * w, q[2] + (J[n][2] - q[2]) * w]);
      cl = 1 + (cl - 1) * w; cr = 1 + (cr - 1) * w;
    }
    // ---- the reversal one-shot over the top, in and out quickly
    if (this.rev) {
      const r = this.rev, c = r.clip, dur = (c.n - 1) / c.fps;
      const o = oneShotPose(c, r.t, r.mirror);
      if (r.depth < 1) {
        const hz0 = (c.j[0][11][2] + c.j[0][12][2]) / 2, hz = (o.J[11][2] + o.J[12][2]) / 2;
        const up = Math.max(0, hz0 - hz) * (1 - r.depth);
        for (let n = 0; n <= 14; n++) o.J[n] = [o.J[n][0], o.J[n][1], o.J[n][2] + up];
      }
      const left = dur - r.t, into = r.t - 5 / c.fps;
      const w = clamp(Math.min(into / 0.08, left / 0.12), 0, 1);
      J = J.map((q, n) => [q[0] + (o.J[n][0] - q[0]) * w, q[1] + (o.J[n][1] - q[1]) * w, q[2] + (o.J[n][2] - q[2]) * w]);
      cl += (o.cl - cl) * w; cr += (o.cr - cr) * w;
      this.revW = w;
      r.t += dt;
      if (r.t >= dur) this.rev = null;
    }
    // the cut re-timed his gait: ease over from the pose he had (~0.1 s)
    if (this.cut && this.cut.fromJ && this.cut.t < 0.1) {
      const w = 1 - this.cut.t / 0.1, F = this.cut.fromJ;
      J = J.map((q, n) => [q[0] + (F[n][0] - q[0]) * w, q[1] + (F[n][1] - q[1]) * w, q[2] + (F[n][2] - q[2]) * w]);
    }
    // a wide base: settled in his zone (standing, low-base positions) or breaking down
    const wide = (low && low.wide ? low.wide * this.lowW * (1 - this.mw) : 0) + BREAKDOWN.wide * this.bdW + ENGAGE.wide * this.egW;
    if (wide > 1e-3) { J[15] = [J[15][0], J[15][1] + wide, J[15][2]]; J[16] = [J[16][0], J[16][1] - wide, J[16][2]]; }
    lens.forEach(([l1, l2], i) => reLimb(J, ...LIMBS[i], l1, l2));
    this.lastBody = J.map((q) => q.slice());
    // ---- hips down: a hard plant, or a defender standing in his base (feet stay; the legs bend)
    if (!this.rev) this.revW = 0;
    // (the reversal clip has its own crouch — no extra drop on top of it)
    const dropT = (P.plantDrop * ((st && st.plant) || 1) * plant * (1 - cutEnv) + (jk ? JUKE.drop : CUT.drop) * cutEnv
      + CARRY.readDrop * cw.read + CARRY.burstDrop * cw.burst + CARRY.baseDrop * cw.base + lowDrop + (rollX ? rollX.drop : 0) + RELEASE.drop * this.relW) * (1 - (this.revW || 0))
      + (this.defense ? P.defStand * (1 - this.mw) : 0);
    this.drop = (this.drop || 0) + (Math.min(dropT * (1 - SWING.tall * (this.tallW || 0)), 0.2 + JUKE.cap * cutEnv * jk) - (this.drop || 0)) * ease(jk ? 0.05 : 0.08); // (everything together: never more than 0.2 yd down — a juke a bit more)
    if (this.drop > 1e-3) {
      const ank = [J[15].slice(), J[16].slice()];
      J = J.map((q) => [q[0], q[1], q[2] - this.drop]);
      J[15] = ank[0]; J[16] = ank[1];
      [LIMBS[2], LIMBS[3]].forEach(([a, b, c], i) => reLimb(J, a, b, c, lens[2 + i][0], lens[2 + i][1]));
    }
    // ---- the chest turned toward his eyes (the sim's facing), off the hips
    const hc = [(J[11][0] + J[12][0]) / 2, (J[11][1] + J[12][1]) / 2];
    const tw = angWrap(this.shoYaw - this.hipYaw);
    if (Math.abs(tw) > 1e-3) {
      const ct = Math.cos(tw), stw = Math.sin(tw);
      for (let n = 0; n <= 10; n++) {
        const dx = J[n][0] - hc[0], dy = J[n][1] - hc[1];
        J[n] = [hc[0] + dx * ct - dy * stw, hc[1] + dx * stw + dy * ct, J[n][2]];
      }
    }
    // ---- lean on top of the capture's own: forward driving, back braking, into the turn (whole body, from the
    // ground under him, like a bike)
    const drive = Math.max(0, along), brake = Math.max(0, -along);
    const aF0 = clamp(P.driveLean * drive, 0, P.driveMax) - clamp(P.brakeLean * brake, 0, P.brakeMax) * (1 - Math.min(1, cutEnv * 1.5))
      + ((jk ? JUKE.lean : CUT.lean) * cutEnv + CARRY.readLean * cw.read + CARRY.burstLean * cw.burst + CARRY.baseLean * cw.base + lowLean + (rollX ? rollX.lean : 0)) * (1 - (this.revW || 0));
    // (a lineman whiffing on a climb, film mxoypfz4d6vx: he lunges after the man who slipped him — past the usual cap)
    const aF = Math.min(aF0 * (1 - (this.egW || 0)) + (ENGAGE.lean + lowLean) * (this.egW || 0) + RELEASE.lean * this.relW, 0.3 + RELEASE.cap * this.relW + 0.1 * cutEnv * jk) + 0.16 * clamp(lunge, 0, 1); // (all together never tip him past this; engaged: into the blocker)
    // (a DB pedaling: lean toward his hips' front — against the travel — so his chest stays over his knees)
    const pedW = cover ? (this.coverAway || 0) * clamp((speed - 1) / 1.5, 0, 1) : 0;
    const aFc = aF - DB_COVER.pedalLean * pedW;
    const aL = clamp(side * P.turnLean * ((st && st.turnLean) || 1), -P.turnLeanMax, P.turnLeanMax) * clamp(speed / 3, 0, 1) - (broken ? broken.side * BROKEN.away * bw * (broken.dive ? 0.5 : 1) : 0) + JUKE.launch * launch;
    this.lf = (this.lf || 0) + (aFc * (1 - SWING.tall * (this.tallW || 0)) - (this.lf || 0)) * k;
    this.ll = (this.ll || 0) + (aL - (this.ll || 0)) * k;
    // (engaged: the forward lean goes into the blocker, not along wherever the block is moving him)
    let leanYaw = phi;
    if (this.egW > 0.01 && this.egAt) {
      const toB = angWrap(Math.atan2(this.egAt[1] - root[1], this.egAt[0] - root[0]) - this.hipYaw);
      leanYaw = phi + angWrap(toB - phi) * this.egW;
    }
    const tv = [Math.cos(leanYaw), Math.sin(leanYaw)], lv = [-tv[1], tv[0]];
    const tau = [tv[0] * this.lf + lv[0] * this.ll, tv[1] * this.lf + lv[1] * this.ll];
    const th = Math.hypot(tau[0], tau[1]);
    const ankZ = [J[15][2], J[16][2]]; // (a hard lean tips the trailing foot down: a swinging foot keeps its height)
    if (th > 1e-4) {
      const ax = [-tau[1] / th, tau[0] / th]; // horizontal axis; tipping "up" toward tau
      const c = Math.cos(th), s = Math.sin(th);
      J = J.map((q) => {
        // Rodrigues about (ax[0], ax[1], 0)
        const d = ax[0] * q[0] + ax[1] * q[1];
        const cx = ax[1] * q[2], cy = -ax[0] * q[2], cz = ax[0] * q[1] - ax[1] * q[0];
        return [q[0] * c + cx * s + ax[0] * d * (1 - c), q[1] * c + cy * s + ax[1] * d * (1 - c), q[2] * c + cz * s];
      });
    }
    // the release's drive: the chest folds out over his hips (the hips stay up — the film's ~0.88 with the shoulders
    // ~0.45 yd out in front of them)
    const fold = RELEASE.torso * (this.relW || 0);
    if (fold > 1e-3) {
      const hc = [(J[11][0] + J[12][0]) / 2, (J[11][1] + J[12][1]) / 2, (J[11][2] + J[12][2]) / 2];
      const ax = [-tv[1], tv[0]];
      const c = Math.cos(fold), sn = Math.sin(fold);
      for (let n = 0; n <= 10; n++) {
        const q = [J[n][0] - hc[0], J[n][1] - hc[1], J[n][2] - hc[2]];
        const d = ax[0] * q[0] + ax[1] * q[1];
        const cx = ax[1] * q[2], cy = -ax[0] * q[2], cz = ax[0] * q[1] - ax[1] * q[0];
        J[n] = [hc[0] + q[0] * c + cx * sn + ax[0] * d * (1 - c), hc[1] + q[1] * c + cy * sn + ax[1] * d * (1 - c), hc[2] + q[2] * c + cz * sn];
      }
    }
    // ---- into the world: body frame (forward = his hips) at the sim's spot
    const Fh = [Math.cos(this.hipYaw), Math.sin(this.hipYaw)], Lh = [-Fh[1], Fh[0]];
    J = J.map((q) => [root[0] + q[0] * Fh[0] + q[1] * Lh[0], root[1] + q[0] * Fh[1] + q[1] * Lh[1], q[2]]);
    // ---- feet: a planted foot holds its spot (the stride already matches his speed; this holds the last bit).
    // Lifting off, it eases from where it was planted into the capture's swing (no pop). A standing man the sim
    // moves (a blocker pushed back) gets a quick step once his foot falls behind, one foot at a time.
    const vel = [Math.cos(velYaw) * speed, Math.sin(velYaw) * speed];
    [["l", 15, cl], ["r", 16, cr]].forEach(([s, ai, c0]) => {
      let c = c0;
      const other = this.lock[s === "l" ? "r" : "l"];
      const anim = J[ai].slice();
      if (c0 < 0.5) anim[2] = Math.max(anim[2], ankZ[ai - 15]);
      let f = this.lock[s];
      if (!f) f = this.lock[s] = { mode: "free", pos: anim.slice(), off: [0, 0, 0], offT: 0 };
      f.skip = Math.max(0, (f.skip || 0) - dt);
      const cut = this.cut;
      if (cut && cut.foot === s && cut.t < CUT.hold && !cut.done) {
        // the plant: onto the cut spot (reaching it over the sink), then held
        if (f.mode !== "plant") { f.mode = "plant"; f.from = f.pos.slice(); }
        const u = clamp(cut.t / 0.08, 0, 1), e = u * u * (3 - 2 * u);
        f.pos = [f.from[0] + (cut.spot[0] - f.from[0]) * e, f.from[1] + (cut.spot[1] - f.from[1]) * e, f.from[2] + (cut.spot[2] - f.from[2]) * e + Math.sin(Math.PI * u) * 0.1];
        // (the hips have gone past it as far as a leg reaches: push off now)
        if (Math.hypot(f.pos[0] - root[0], f.pos[1] - root[1]) > 0.7 && cut.t > 0.1) cut.done = true;
        setLeg(J, s, f.pos);
        return;
      }
      if (f.mode === "plant") {
        // push off: ease from the plant into the capture's swing, and don't re-plant until it's swung through
        f.off = [f.pos[0] - anim[0], f.pos[1] - anim[1], f.pos[2] - anim[2]]; f.offT = 0.12; f.mode = "free"; f.skip = 0.18;
      }
      if (f.skip > 0) c = 0;
      if (f.mode === "step") {
        f.t += dt;
        const u = clamp(f.t / f.T, 0, 1), e = u * u * (3 - 2 * u);
        const to = [anim[0] + vel[0] * 0.08, anim[1] + vel[1] * 0.08, Math.min(anim[2], 0.1)];
        f.pos = [f.from[0] + (to[0] - f.from[0]) * e, f.from[1] + (to[1] - f.from[1]) * e, f.from[2] + (to[2] - f.from[2]) * e + Math.sin(Math.PI * u) * 0.07];
        if (u >= 1) { f.mode = "lock"; f.pos = to; }
      } else if (c > 0.5) {
        if (f.mode !== "lock") { f.mode = "lock"; f.pos = [f.pos[0], f.pos[1], Math.min(f.pos[2], 0.1)]; }
        const far = Math.hypot(f.pos[0] - anim[0], f.pos[1] - anim[1]);
        if (far > (this.mw > 0.5 ? P.slip : 0.17) && !(other && other.mode === "step")) {
          f.mode = "step"; f.from = f.pos.slice(); f.t = 0; f.T = this.mw > 0.5 ? 0.1 : 0.16;
        }
      } else {
        if (f.mode === "lock") { f.off = [f.pos[0] - anim[0], f.pos[1] - anim[1], f.pos[2] - anim[2]]; f.offT = 0.1; }
        f.mode = "free";
        if (f.offT > 0 && !f.offT0) f.offT0 = f.offT;
        const w = f.offT > 0 ? f.offT / (f.offT0 || 0.1) : 0; f.offT = Math.max(0, f.offT - dt);
        if (!f.offT) f.offT0 = 0;
        f.pos = [anim[0] + f.off[0] * w, anim[1] + f.off[1] * w, anim[2] + f.off[2] * w];
      }
      setLeg(J, s, f.pos);
    });
    // hand the feet over in case the next frame is a clip / stepFeet body
    feet.l = { pos: J[15].slice(), swing: null, down: 0 }; feet.r = { pos: J[16].slice(), swing: null, down: 0 };
    feet.phase = null; feet.moving = speed > 0.6;
    return { J, mode, mocap: true, cut: !!this.cut, read: cw.read, burst: cw.burst };
  }

  // each man breathes on his own clock
  idleOff() { if (this.idleO == null) this.idleO = ((this.seed || 0) % 997) / 97; return this.idleO; }
}
