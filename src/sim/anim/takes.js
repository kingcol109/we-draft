// src/sim/anim/takes.js — the Animation Tester's drills and takes (Admin → Motion Lab → Animation tester, user
// 2026-12-15: "control a player with a position doing different things — a running back reading and then exploding
// into the hole, DBs backpedaling and then breaking … it will seed that play when I choose to and replay the
// animation. Then I'll open it with you to discuss what I want changed — changes animation-wide, not one cut").
//
// A take is what the SIM did (every frame's positions / velocities / facings, the events, the throw being held) —
// never the poses. Replaying a take re-runs today's animation code over it, so an old take shows the new
// animation after a change: the same rep, before and after.
//
//   play drills   the real 2D engine on a real play, seeded (the same seed = the same defense, the same rep),
//                 you drive the player the drill is about with the 2D controls
//   open drills   one player alone on the field, the sim's own body (movement.js: acceleration, plants, turn
//                 rate, backpedal / shuffle speed limits) under WASD (relative to the camera) with his eyes on
//                 the mouse — for backpedal-and-break, read steps, releases, cuts
import { createPlayer, physOf } from "../player.js";
import { integrate } from "../systems/movement.js";
import { LOS, CX } from "../field.js";
import { Animator, LiveStates, grabFrame, assignmentsOf, eventInfo, newEngine, DT } from "./animator.js";
import { bodiesOf } from "./style.js";

const UP = Math.PI / 2, DOWN = -Math.PI / 2;

// Open-field players: position key (as the animation profiles see him) → the sim's position / id / role / team
export const OPEN_PLAYERS = {
  QB: { position: "QB", id: "QB", role: "QB", team: "O" },
  RB: { position: "RB", id: "RB", role: "RB", team: "O" },
  WR: { position: "WR", id: "X", role: "WR", team: "O" },
  TE: { position: "TE", id: "Y", role: "WR", team: "O" },
  OT: { position: "OL", id: "LT", role: "OL", team: "O" },
  OG: { position: "OL", id: "LG", role: "OL", team: "O" },
  C: { position: "OL", id: "C", role: "OL", team: "O" },
  DL: { position: "DT", id: "DT-L", role: "DL", team: "D" },
  EDGE: { position: "DE", id: "DE-L", role: "DL", team: "D" },
  LB: { position: "MLB", id: "MLB", role: "LB", team: "D" },
  DB: { position: "CB", id: "CB-L", role: "CB", team: "D" },
};

export const DRILLS = {
  rbZone: { label: "RB: read & explode (inside zone)", kind: "play", play: "insideZone", you: "RB",
    how: "Space snaps. Let the QB give (Space pulls it). Steer the back with the mouse — far = all-out, close = patient; W bursts, A / D jump cut." },
  qbSmash: { label: "QB: snap, drop, scan, step up, throw (Smash)", kind: "play", play: "smash", you: "QB",
    how: "Space snaps. Mouse = his eyes. WASD moves his feet (step up, slide). Press a spot to aim there, hold for more arc, release to throw; Esc lets go." },
  dbPedal: { label: "DB: backpedal & break", kind: "open", pos: "DB", eyes: true, x: CX - 9, y: LOS + 7, facing: DOWN,
    how: "Any move key starts him. Keep the mouse on the QB's spot (the eyes), hold S to backpedal, then W / A / D to break. Shift = half speed. Space ends the take." },
  lbRead: { label: "LB: read steps & fill", kind: "open", pos: "LB", eyes: true, x: CX + 1.5, y: LOS + 4.5, facing: DOWN,
    how: "Eyes on the mouse. Tap W / A / D for read steps (Shift = half speed), then fill. Space ends the take." },
  wrRelease: { label: "WR: release & route", kind: "open", pos: "WR", eyes: false, x: CX - 15, y: LOS - 0.6, facing: UP,
    how: "W off the line, then steer with A / D (he faces where he runs; turn on eyes-on-mouse to look back for the ball). Space ends the take." },
  open: { label: "Open field run (any position)", kind: "open", pos: null, eyes: false, facing: null,
    how: "WASD runs him relative to the camera, Shift = half speed, mouse = his eyes when eyes-on-mouse is on. Space ends the take." },
};

// The tester's player build: ratings (multipliers, 1 = league average) and height (in) / weight (lb). They change
// the SIM's body (top speed, burst, cut sharpness: physOf) and, through style.js, the way he moves.
export const BUILD_KEYS = ["speed", "accel", "agility", "height", "weight"];
export function applyBuild(p, build) {
  if (!build) return;
  ["speed", "accel", "agility"].forEach((k) => { if (Number.isFinite(build[k])) { p.traits[k] = build[k]; if (p.ratings) p.ratings[k] = build[k]; } });
  if (Number.isFinite(build.height)) p.body = { ...p.body, height: build.height, scale: build.height / (p.body.avgHeight || build.height) };
  if (Number.isFinite(build.weight)) p.body = { ...p.body, weight: build.weight };
}
export const buildOf = (p) => ({ speed: p.traits.speed, accel: p.traits.accel, agility: p.traits.agility, height: p.body.height, weight: p.body.weight });

// ---- an open-field session: one player, the sim's body, nothing else
export class OpenDrill {
  constructor({ pos, x, y, facing, carry, build }) {
    const spec = OPEN_PLAYERS[pos] || OPEN_PLAYERS.RB;
    const f = facing ?? (spec.team === "O" ? UP : DOWN);
    this.p = createPlayer({ ...spec, x: x ?? CX - 3, y: y ?? (spec.team === "O" ? LOS - 1 : LOS + 3), facing: f });
    applyBuild(this.p, build);
    this.players = [this.p];
    this.ball = { x: this.p.x, y: this.p.y, z: carry ? 1 : 0, state: carry ? "carried" : "dead", carrierId: carry ? this.p.id : null };
    this.p.hasBall = !!carry;
    this.t = 0;           // engine time
    this.startedAt = null; // first move = "the snap"
  }
  get sinceSnap() { return this.startedAt == null ? -1 : this.t - this.startedAt; }
  // input: { dir (sim radians or null), half, speed (yd/s, optional: scripted checks), eyes (sim point or null) }
  step(input, dt) {
    this.t += dt;
    if (this.startedAt == null && input.dir != null) this.startedAt = this.t;
    const p = this.p, ph = physOf(p);
    const face = input.eyes ? Math.atan2(input.eyes.y - p.y, input.eyes.x - p.x) : null;
    p.desired = input.dir == null ? { dir: null, speed: 0, face: face ?? p.facing } : { dir: input.dir, speed: input.speed ?? ph.top * (input.half ? 0.5 : 1), face };
    integrate(p, dt);
    if (this.ball.carrierId) { this.ball.x = p.x; this.ball.y = p.y; }
  }
  frame() { return grabFrame(this, this.sinceSnap); }
}

// ---- a recorded take → poses, with today's animation code. Each frame record: { fr, throwing, endT }
export class TakeRunner {
  constructor(lib, take) {
    this.lib = lib; this.take = take;
    this.live = new LiveStates(); this.anim = null; this.clock = 0;
  }
  step(rec, events) {
    const { fr } = rec;
    if (!this.anim) this.anim = new Animator(this.lib, { first: fr, seed: this.take.seed || 1, ballX0: this.take.ballX0, bodies: this.take.bodies });
    this.clock += DT;
    let states;
    const t = fr.t;
    const ev = events.filter((x) => x.t <= t + 1e-6);
    if (this.take.kind === "open") {
      const id = fr.players[0].id;
      states = { [id]: t < 0 ? "stance" : fr.ball.carrierId === id ? "carry" : "run" };
    } else {
      const info = { t, isRun: this.take.playType === "run", assign: this.take.assign, ev: eventInfo(ev, false, t), endT: rec.endT ?? Infinity, throwing: !!rec.throwing, lookahead: false };
      states = this.live.update(fr, info);
    }
    const out = this.anim.frame(fr, states, { t, clock: this.clock, events: ev, toKey: 0.25, throwing: !!rec.throwing });
    return { ...out, states };
  }
}

export function poseTake(lib, take) {
  const R = new TakeRunner(lib, take);
  const ids = take.frames[0].fr.players.map((p) => p.id);
  const poses = [], balls = [], using = [], states = [];
  take.frames.forEach((rec) => {
    const o = R.step(rec, take.events || []);
    poses.push(o.poses); balls.push(o.ball); using.push(o.using); states.push(o.states);
  });
  return { ids, poses, balls, using, states };
}

// ---- a play drill: the engine, seeded
export function playEngine(drill, seed) {
  const e = newEngine({ play: drill.play });
  e.autoReset = false;
  e.reset(seed);
  return e;
}
export const takeMeta = (e) => ({ assign: assignmentsOf(e), playType: e.playType, bodies: bodiesOf(e) });

// numbers rounded for saving (a take is mostly floats)
export const packTake = (take) => JSON.stringify(take, (k, v) => (typeof v === "number" ? (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null) : v));
