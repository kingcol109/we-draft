// src/sim/drills/positionDrills.js — the position games on the Football Sim's own bodies: the /arcade games and
// Prospect Sim's on-field work (all-star practice, pro day, football training weeks). User 2026-12-19: "every
// position should get its own repeatable mini game using our sim controls … we are going to offer these games as
// standalone products on /arcade … we will also use these to tweak actual football sim gameplay."
//
// A game is an entry in GAMES (id → meta + setup + tick). The ones here are the base set; games/*.js add the rest
// (each file a list of entries built from kit.js). A DrillSession runs one rep of one game: the user drives one
// player, the CPU everything else (and him too on AUTO REP / in tests), and the rep ends with
//   result { win, big, grade (0–1), type, text }
// The 3D view (components/prospectSim/FieldDrill.jsx) draws a session the way the sim draws a play, so a session
// looks enough like an engine for that: players, ball, timeline, playType, assign.
//
// Game meta:
//   id, title, pos: [Prospect Sim positions], side: "O" | "D" | { POS: side }, scheme: "keys" | "mouse"
//   how / touch     the controls, said simply (desktop / phone)
//   buttons         phone buttons: [{ label, input: "action" | "click" | "tapL" | "tapR" | "rclick" }]
//   risk            how much a rep moves stock in Prospect Sim (1 = normal; quick game 0.7, deep shots 1.4)
//   train           Prospect Sim ratings a training week on it works on
//   cam             { pitch, dist, yaw, ahead } for the 3D view
//   clickAims       a canvas click is a spot to throw to (QB), not the action
//   arcade          false hides it from /arcade
//
// Input each step (FieldDrill builds it): { dir (sim radians | null), half, action (Space / the button, true on
// the frame pressed), click (mouse / tap on the field, that frame), aim ({x, y} of the click on the field),
// mouse ({x, y} where the pointer is on the field — mouse games steer the body with it), rclick, tapL, tapR (← →
// presses that frame — mouse games), throwTo (a receiver id) }.
// Sessions also expose, for the view: marks ([{ x, y, r, color }] ground rings, or { poly: [{x,y}], color }),
// meter ({ label, value 0–1, color }), hint (a short instruction for right now).
import { integrate } from "../systems/movement.js";
import {
  LOS, CX, physOf, clamp, dist, angTo, UP, DOWN, rngOf, prospectTraits, makePlayer, seek, ROUTES, SHORT_ROUTES, DEEP_ROUTES, routePoints, runRoute,
} from "./kit.js";
import { OFFENSE_GAMES } from "./games/offense.js";
import { TRENCH_GAMES } from "./games/trenches.js";
import { DEFENSE_GAMES } from "./games/defense.js";

// ── QB concepts.
const CONCEPTS = [
  { name: "Smash", X: "hitch", H: "corner", Z: "hitch" },
  { name: "Slants", X: "slant", H: "out", Z: "slant" },
  { name: "Four Verts", X: "go", H: "go", Z: "go" },
  { name: "Curl-Flat", X: "curl", H: "out", Z: "curl" },
  { name: "Mills", X: "post", H: "dig", Z: "hitch" },
];
const QUICK_CONCEPTS = [
  { name: "Slants", X: "slant", H: "quickOut", Z: "slant" },
  { name: "Stick", X: "hitch", H: "stick", Z: "quickOut" },
  { name: "Quick Outs", X: "quickOut", H: "drag", Z: "quickOut" },
  { name: "Hitch-Drag", X: "hitch", H: "drag", Z: "hitch" },
];
const DEEP_CONCEPTS = [
  { name: "Four Verts", X: "go", H: "seam", Z: "go" },
  { name: "Post-Wheel", X: "post", H: "corner", Z: "fade" },
  { name: "Double Move", X: "dblMove", H: "dig", Z: "go" },
  { name: "Yankee", X: "post", H: "drag", Z: "fade" },
];

const BASE_GAMES = [
  { id: "qb7", title: "7-ON-7", pos: ["QB"], side: "O", scheme: "keys", clickAims: true, risk: 1,
    how: "WASD / arrows move him (drop, slide, step up). Click a spot to throw there — or 1, 2, 3 for a receiver. Five seconds.",
    touch: "Move with the pad. Tap a receiver button to throw. Five seconds.",
    train: ["accShort", "accMid", "accDeep"], cam: { pitch: 26, dist: 22, yaw: 0, ahead: 8 },
    setup: (s, pr) => s.setup_qb7(pr, { concepts: CONCEPTS, clock: 5, drop: 7 }), tick: (s, i, dt) => s.tick_qb7(i, dt) },
  { id: "qbQuick", title: "QUICK GAME", pos: ["QB"], side: "O", scheme: "keys", clickAims: true, risk: 0.7,
    how: "Three-step drop — get it out. Click a spot or 1, 2, 3. You have 2.8 seconds. Safer for your stock.",
    touch: "Tap a receiver button. 2.8 seconds — get it out.",
    train: ["accShort", "instincts"], cam: { pitch: 26, dist: 20, yaw: 0, ahead: 7 },
    setup: (s, pr) => s.setup_qb7(pr, { concepts: QUICK_CONCEPTS, clock: 2.8, drop: 3, cpuRead: 1.3 }), tick: (s, i, dt) => s.tick_qb7(i, dt) },
  { id: "qbDeep", title: "DEEP SHOTS", pos: ["QB"], side: "O", scheme: "keys", clickAims: true, risk: 1.4,
    how: "Seven-step drop, push it downfield. Click a spot or 1, 2, 3. Only a completion 15+ yards out wins. Riskier.",
    touch: "Tap a receiver button. Only a deep completion wins.",
    train: ["armStrength", "accDeep"], cam: { pitch: 28, dist: 26, yaw: 0, ahead: 12 },
    setup: (s, pr) => s.setup_qb7(pr, { concepts: DEEP_CONCEPTS, clock: 5, drop: 8, cpuRead: 2.8, minYards: 15 }), tick: (s, i, dt) => s.tick_qb7(i, dt) },

  { id: "okla", title: "OKLAHOMA", pos: ["RB", "LB"], side: { RB: "O", LB: "D" }, scheme: "keys", risk: 1,
    how: "WASD / arrows. Stay in the lane. Space: lower the shoulder (back) / break down and strike (backer).",
    touch: "Move with the pad. HIT: lower the shoulder / strike.", buttons: [{ label: "HIT", input: "action" }],
    train: ["contactBalance", "strength", "tackling"], cam: { pitch: 22, dist: 12, yaw: 18 },
    setup: (s, pr) => s.setup_okla(pr), tick: (s, i, dt) => s.tick_okla(i, dt) },

  { id: "wrShort", title: "SHORT ROUTES", pos: ["WR", "TE"], side: "O", scheme: "keys", risk: 0.8,
    how: "WASD / arrows: release and run it — the ball's out at 1.4 s. Space: hands up at the catch.",
    touch: "Move with the pad. HANDS at the catch.", buttons: [{ label: "HANDS", input: "action" }],
    train: ["routeShort", "saq", "hands"], cam: { pitch: 24, dist: 14, yaw: 20 },
    setup: (s, pr) => s.setup_oneOnOne(pr, { routes: SHORT_ROUTES, throwAt: 1.4 }), tick: (s, i, dt) => s.tick_oneOnOne(i, dt) },
  { id: "wrDeep", title: "DEEP ROUTES", pos: ["WR", "TE"], side: "O", scheme: "keys", risk: 1.2,
    how: "WASD / arrows: stack him and run — the ball's out at 2.3 s. Space: high-point it.",
    touch: "Move with the pad. HIGH-POINT at the catch.", buttons: [{ label: "HIGH-POINT", input: "action" }],
    train: ["routeDeep", "longSpeed", "ballTracking"], cam: { pitch: 26, dist: 17, yaw: 18 },
    setup: (s, pr) => s.setup_oneOnOne(pr, { routes: DEEP_ROUTES, throwAt: 2.3 }), tick: (s, i, dt) => s.tick_oneOnOne(i, dt) },
  { id: "dbMan", title: "MAN COVERAGE", pos: ["CB", "S"], side: "D", scheme: "keys", risk: 1,
    how: "WASD / arrows: stay in phase — on his hip, the meter full. Click / Space at the catch point to attack the ball.",
    touch: "Move with the pad. ATTACK at the catch point.", buttons: [{ label: "ATTACK", input: "action" }],
    train: ["man", "cod", "ballTracking"], cam: { pitch: 24, dist: 14, yaw: 20 },
    setup: (s, pr) => s.setup_oneOnOne(pr, { routes: Object.keys(ROUTES), throwAt: 2.1, phase: true }), tick: (s, i, dt) => s.tick_oneOnOne(i, dt) },

  // the first keyboard pass-rush rep (the mouse games in games/trenches.js replace it in Prospect Sim)
  { id: "trench", title: "1-ON-1 PASS RUSH", pos: ["OT", "OG", "C", "EDGE", "DL"], side: { OT: "O", OG: "O", C: "O", EDGE: "D", DL: "D" }, scheme: "keys", risk: 1, arcade: false,
    how: "Lineman: A / D mirror him, Space punches when he engages. Rusher: A / D to set up a side, Space is your move when you engage, W + Space bull rushes.",
    touch: "Move with the pad. The button is your punch / rush move — time it on contact.", buttons: [{ label: "PUNCH / MOVE", input: "action" }],
    train: ["handUse", "strength"], cam: { pitch: 22, dist: 10, yaw: 22 },
    setup: (s, pr) => s.setup_trench(pr), tick: (s, i, dt) => s.tick_trench(i, dt) },
];

export const GAMES = {};
[...BASE_GAMES, ...OFFENSE_GAMES, ...TRENCH_GAMES, ...DEFENSE_GAMES].forEach((g) => { GAMES[g.id] = g; });
export const sideOf = (game, pos) => (typeof game.side === "string" ? game.side : game.side[pos] || Object.values(game.side)[0]);
// The games a position plays (arcade order).
export const gamesFor = (pos) => Object.values(GAMES).filter((g) => g.pos.includes(pos) && g.arcade !== false);
// Prospect Sim's default rep (the all-star week, the pro day): the first of these that exists.
const DEFAULT = {
  QB: ["qb7"], RB: ["rbVision", "okla"], WR: ["wrShort"], TE: ["wrShort"], CB: ["dbMan"], S: ["dbMan"],
  OT: ["olPass", "trench"], OG: ["olPass", "trench"], C: ["olPass", "trench"], EDGE: ["dlRush", "trench"], DL: ["dlRush", "trench"], LB: ["lbRun", "okla"],
};
export const defaultGame = (pos) => (DEFAULT[pos] || ["wrShort"]).find((id) => GAMES[id]) || "wrShort";
// Back-compat: the drill a position gets.
export const DRILL_OF = Object.fromEntries(Object.keys(DEFAULT).map((pos) => [pos, { kind: defaultGame(pos), side: sideOf(GAMES[defaultGame(pos)], pos) }]));
export const DRILL_INFO = Object.fromEntries(Object.values(GAMES).map((g) => [g.id, { title: g.title, how: g.how, touch: g.touch }]));

export class DrillSession {
  // prospect: { pos, ratings, weight, height }; game: a GAMES id (default: his position's); level: the other side's
  // quality (1 = an average starter); auto: the CPU plays his man too.
  constructor({ prospect, game = null, seed = 1, level = 1, auto = false }) {
    this.rng = rngOf(seed);
    this.seed = seed;
    this.auto = auto;
    this.level = level;
    this.pos = prospect.pos;
    this.meta = GAMES[game] || GAMES[defaultGame(prospect.pos)];
    this.kind = this.meta.id;
    this.side = sideOf(this.meta, prospect.pos);
    this.t = 0;
    this.startedAt = null;
    this.timeline = [];
    this.result = null;
    this.popups = [];
    this.players = [];
    this.assign = {};
    this.marks = [];
    this.meter = null;
    this.hint = "";
    this.ball = { x: CX, y: LOS, z: 0, state: "dead", carrierId: null };
    this.playType = "pass";
    this.meta.setup(this, prospect);
    this.byId = Object.fromEntries(this.players.map((p) => [p.id, p]));
  }
  get sinceSnap() { return this.startedAt == null ? -1 : this.t - this.startedAt; }
  get state() { return this.result ? "PLAY_END" : this.startedAt == null ? "PRE_SNAP" : "LIVE"; }
  event(type, extra = {}) { this.timeline.push({ type, t: this.sinceSnap, ...extra }); }
  pop(text) { this.popups.push({ text, t: this.t }); }
  end(win, big, type, text) {
    if (this.result) return;
    const grade = win ? (big ? 1 : 0.75) : big ? 0.1 : 0.3;
    this.result = { win, big, grade, type, text };
    this.endAt = this.t;
  }
  // a result from the offense's side → the user's side
  endOff(offWin, big, type, text) { this.end(this.side === "O" ? offWin : !offWin, big, type, text); }

  step(input = {}, dt = 1 / 60) {
    if (this.result) { this.t += dt; this.players.forEach((p) => { p.desired = { dir: null, speed: 0, face: p.facing }; integrate(p, dt); }); this.carryBall(); return; }
    this.t += dt;
    let inp = input;
    if (inp && inp.click && !this.meta.clickAims && this.meta.scheme !== "mouse") inp = { ...inp, action: true };
    const moved = inp && (inp.dir != null || inp.action || inp.aim || inp.throwTo || inp.click || inp.tapL || inp.tapR || inp.rclick);
    if (this.startedAt == null) {
      if (!moved && !this.auto) { this.players.forEach((p) => { p.desired = { dir: null, speed: 0, face: p.facing }; }); return; }
      this.startedAt = this.t;
      if (this.playType !== "run") this.event("snap");
    }
    this.meta.tick(this, this.auto ? null : inp, dt);
    this.players.forEach((p) => integrate(p, dt));
    this.carryBall();
  }
  carryBall() {
    const c = this.ball.carrierId && this.byId[this.ball.carrierId];
    if (c) { this.ball.x = c.x; this.ball.y = c.y; this.ball.z = 1; }
  }
  // the user's player moves by the input — keys (dir), or the pointer on the field (mouse games) — or by the CPU's
  // plan when there's no input at all (AUTO REP)
  drive(p, input, plan, face = null) {
    if (!input) return plan();
    if (input.dir != null) { p.desired = { dir: input.dir, speed: physOf(p).top * (input.half ? 0.5 : 1), face: input.face ?? face }; return; }
    if (this.meta.scheme === "mouse" && input.mouse) { seek(p, input.mouse, 1, input.face ?? face); return; }
    p.desired = { dir: null, speed: 0, face: input.face ?? face ?? p.facing };
  }

  // ── WR / DB 1-on-1s. opts: { routes, throwAt, phase (the DB's in-phase meter) }
  setup_oneOnOne(pr, opts = {}) {
    const off = this.side === "O";
    const wrPos = off ? (pr.pos === "TE" ? "TE" : "WR") : "WR";
    const dbPos = off ? "CB" : pr.pos === "S" ? "FS" : "CB";
    const x0 = CX - 13;
    this.wr = makePlayer({ position: wrPos, id: wrPos === "TE" ? "Y" : "X", role: "WR", team: "O", x: x0, y: LOS - 0.6, facing: UP }, off ? prospectTraits(pr, wrPos) : null, off ? 1 : this.level);
    this.db = makePlayer({ position: dbPos, id: "CB-L", role: "CB", team: "D", x: x0 + 0.3, y: LOS + (this.rng() < 0.5 ? 1.2 : 6), facing: DOWN }, off ? null : prospectTraits(pr, dbPos), off ? this.level : 1);
    this.you = off ? this.wr : this.db;
    this.players = [this.wr, this.db];
    const pool = opts.routes || Object.keys(ROUTES);
    this.route = pool[Math.floor(this.rng() * pool.length)];
    this.wp = routePoints(this.route, x0);
    this.wpi = 0;
    this.throwAt = opts.throwAt ?? 2.1;
    this.phaseOn = !!opts.phase;
    this.phaseSum = 0; this.phaseN = 0;
    this.assign = { [this.wr.id]: { kind: "route" }, [this.db.id]: { kind: "man" } };
    this.qbSpot = { x: CX, y: LOS - 6 };
    this.ball = { x: CX, y: LOS - 6, z: 1.6, state: "held", carrierId: null };
  }
  tick_oneOnOne(input, dt) {
    const s = this.sinceSnap, wr = this.wr, db = this.db;
    const routeIt = () => {
      if (this.flight) return seek(wr, this.flight.to, 1); // the ball's up: go get it
      while (this.wpi < this.wp.length - 1 && dist(wr, this.wp[this.wpi]) < 0.9) this.wpi++;
      return seek(wr, this.wp[this.wpi], 1);
    };
    // the defender: trail his man (reacting late by his reaction), stay a yard over the top early
    const cover = () => {
      const lag = 0.32 / (db.traits.reaction || 1);
      const aim = { x: wr.x + wr.vx * lag, y: wr.y + wr.vy * lag + (s < 1.2 ? 0.8 : 0.2) };
      if (this.flight && s > this.flight.at - 0.5) seek(db, this.flight.to, 1); else seek(db, aim, 1, angTo(db, wr));
    };
    if (this.side === "O") { this.drive(wr, input, routeIt); cover(); } else { routeIt(); this.drive(db, input, cover, angTo(db, wr)); }
    if (input?.action && this.flight) this.playBall = this.t; // DB: attacked the ball / WR: hands up
    if (this.auto && this.flight && !this.playBall && s > this.flight.at - 0.3) this.playBall = this.t;
    // in phase: on his hip (a yard, a yard and a half), not trailing, not beaten over the top
    if (this.phaseOn) {
      const d = dist(db, wr), behind = wr.y - db.y;
      const inPhase = clamp(1 - Math.max(0, d - 1.2) / 2.6 - Math.max(0, behind - 0.6) * 0.25, 0, 1);
      this.phaseNow = inPhase;
      if (!this.flight || s < this.flight.at) { this.phaseSum += inPhase * dt; this.phaseN += dt; }
      this.meter = { label: "IN PHASE", value: inPhase, color: inPhase > 0.66 ? "#4ade80" : inPhase > 0.33 ? "#f6a21d" : "#f87171" };
      if (this.flight && !this.result) this.hint = s > this.flight.at - 0.45 ? "ATTACK THE BALL!" : "";
    }
    // the throw: at throwAt, to where he's going
    if (!this.flight && s >= this.throwAt) {
      const air = 0.85;
      const to = { x: clamp(wr.x + wr.vx * air, 1, 52), y: wr.y + wr.vy * air };
      this.flight = { from: { ...this.qbSpot }, to, at: s + air, t0: s, air };
      this.ball.state = "air";
      this.event("throw", { intended: wr.id });
    }
    if (this.flight) {
      const u = clamp((s - this.flight.t0) / this.flight.air, 0, 1);
      this.ball.x = this.flight.from.x + (this.flight.to.x - this.flight.from.x) * u;
      this.ball.y = this.flight.from.y + (this.flight.to.y - this.flight.from.y) * u;
      this.ball.z = 1.8 + Math.sin(u * Math.PI) * 4;
      this.marks = [{ x: this.flight.to.x, y: this.flight.to.y, r: 0.9, color: "rgba(246,162,29,.9)" }];
      if (u >= 1) this.catchPoint(wr, [db], this.flight.to);
    }
    if (!this.result && s > 5) this.end(this.side === "D", false, "nothing", "The ball never came.");
  }
  // the ball arrives: the receiver's distance from it vs the nearest defender's
  catchPoint(rcv, defs, at) {
    const dR = dist(rcv, at);
    const dfn = defs.slice().sort((a, b) => dist(a, at) - dist(b, at))[0];
    const dD = dfn ? dist(dfn, at) : 99;
    const timely = (t) => t && this.t - t < 1.2 && this.t - t >= 0;
    const userD = this.side === "D" && this.you === dfn && timely(this.playBall);
    const userO = this.side === "O" && timely(this.playBall);
    // the DB's timing at the catch point: right on it (≤ 0.35 s before) is a real shot at the ball
    const sharp = userD && this.t - this.playBall < 0.45;
    // in phase all rep long makes him a factor at the catch
    const phaseBonus = this.phaseOn && this.you === dfn ? ((this.phaseSum / Math.max(0.01, this.phaseN)) - 0.5) * 0.3 : 0;
    const hands = (rcv.traits.hands ?? 1), skills = dfn ? (dfn.traits.ballSkills ?? dfn.traits.hands ?? 1) : 1;
    let pCatch = dR > 2.2 ? 0 : dD > 2.6 ? 0.92 : clamp(0.1 + dD * 0.26 - dR * 0.18 + (hands - skills) * 0.25 + (userO ? 0.1 : 0) - (userD ? (sharp ? 0.26 : 0.12) : 0) - phaseBonus, 0.05, 0.9);
    pCatch *= clamp(1.15 - dR * 0.18, 0, 1);
    // the throw itself (QB games): a better passer puts it where only his man gets it
    if (this.acc != null) pCatch *= 0.55 + 0.5 * this.acc;
    const r = this.rng();
    const offWin = r < pCatch;
    if (offWin) {
      this.ball.state = "carried"; this.ball.carrierId = rcv.id;
      this.event("catch", { by: rcv.id });
      const open = dD - dR;
      this.endOff(true, open > 2.5, "catch", open > 2.5 ? `Wide open — ${open.toFixed(1)} yards of separation.` : "Caught it in traffic.");
    } else {
      const pick = dD < 1.0 && r > (sharp ? 0.8 : 0.88);
      this.ball.state = "dead";
      if (pick && dfn) { this.ball.carrierId = dfn.id; this.ball.state = "carried"; this.event("catch", { by: dfn.id }); }
      this.endOff(false, pick, pick ? "int" : dD < 1.4 ? "pbu" : "incomplete", pick ? "Picked off." : dD < 1.4 ? "Broken up." : dR > 2.2 ? "Never got to it." : "Dropped.");
    }
  }

  // ── Oklahoma: RB vs LB in a five-yard lane
  setup_okla(pr) {
    const off = this.side === "O";
    this.playType = "run";
    this.rb = makePlayer({ position: "RB", id: "RB", role: "RB", team: "O", x: CX, y: LOS - 4, facing: UP }, off ? prospectTraits(pr, "RB") : null, off ? 1 : this.level);
    this.lb = makePlayer({ position: "MLB", id: "MLB", role: "LB", team: "D", x: CX, y: LOS + 3, facing: DOWN }, off ? null : prospectTraits(pr, "MLB"), off ? this.level : 1);
    this.you = off ? this.rb : this.lb;
    this.players = [this.rb, this.lb];
    this.ball = { x: this.rb.x, y: this.rb.y, z: 1, state: "carried", carrierId: "RB" };
    this.rb.hasBall = true;
    this.lane = [CX - 2.5, CX + 2.5];
    this.marks = [{ poly: [{ x: this.lane[0], y: LOS - 5 }, { x: this.lane[1], y: LOS - 5 }, { x: this.lane[1], y: LOS + 5.5 }, { x: this.lane[0], y: LOS + 5.5 }], color: "rgba(255,255,255,.35)" }];
    this.fake = this.rng() < 0.5 ? -1 : 1;
    this.assign = { RB: { kind: "carry" }, MLB: { kind: "fill" } };
  }
  tick_okla(input, dt) {
    const rb = this.rb, lb = this.lb;
    const runIt = () => {
      const near = dist(rb, lb) < 2.6 + (rb.traits.agility || 1) * 0.4;
      if (near && !this.cut) this.cut = this.t;
      const side = this.cut ? -this.fake : this.fake;
      seek(rb, { x: CX + side * 1.7, y: rb.y + 6 }, 1);
    };
    const fill = () => {
      const lead = 0.3;
      const aim = { x: clamp(rb.x + rb.vx * lead, this.lane[0], this.lane[1]), y: Math.max(LOS - 1, rb.y + rb.vy * lead + 0.4) };
      seek(lb, aim, dist(lb, rb) < 1.8 ? 0.85 : 1, angTo(lb, rb));
    };
    if (this.side === "O") { this.drive(rb, input, runIt); fill(); } else { runIt(); this.drive(lb, input, fill, angTo(lb, rb)); }
    if (input?.action) this.hit = this.t;
    if (rb.x < this.lane[0] - 0.4 || rb.x > this.lane[1] + 0.4) return this.endOff(false, false, "out", "Out of the lane.");
    if (rb.y > LOS + 5.5) { this.event("through", { by: "RB" }); return this.endOff(true, rb.y - lb.y > 2, "through", "Through clean."); }
    if (lb.stun <= 0 && dist(rb, lb) < 0.85 && !this.contactAt && !this.missed) {
      this.contactAt = this.t;
      const rbStr = rb.traits.strength || 1, lbStr = lb.traits.strength || 1, tk = lb.traits.tackling || 1;
      const truck = this.side === "O" ? this.hit && this.t - this.hit < 0.45 : this.rng() < 0.35;
      const strike = this.side === "D" ? this.hit && this.t - this.hit < 0.45 : this.rng() < 0.4;
      const juked = this.cut && this.t - this.cut < 0.4;
      const p = clamp(0.5 + (lbStr - rbStr) * 0.5 + (tk - 1) * 0.6 + (strike ? 0.14 : 0) - (truck ? 0.14 : 0) - (juked ? 0.12 * (rb.traits.agility || 1) : 0), 0.12, 0.92);
      if (this.rng() < p) {
        this.event("tackle", { by: "MLB", carrier: "RB" });
        this.ball.state = "dead";
        return this.endOff(false, strike && lbStr > rbStr, "tackle", strike ? "Stoned him." : "Wrapped up.");
      }
      this.event("missedTackle", { by: "MLB", carrier: "RB" });
      lb.stun = 1.2;
      this.missed = true;
      this.pop(truck ? "Ran him over!" : "Slipped it!");
    }
    if (this.contactAt && this.t - this.contactAt > 0.9) this.contactAt = null;
    if (this.sinceSnap > 6) this.endOff(false, false, "stall", "Too slow.");
    return undefined;
  }

  // ── OL vs DL: the first keyboard pass-rush rep
  setup_trench(pr) {
    const off = this.side === "O";
    const olPos = "OL", dlPos = !off && pr.pos === "DL" ? "DT" : "DE";
    this.ol = makePlayer({ position: olPos, id: pr.pos === "C" ? "C" : pr.pos === "OG" ? "LG" : "LT", role: "OL", team: "O", x: CX, y: LOS - 1, facing: UP }, off ? prospectTraits(pr, "OL") : null, off ? 1 : this.level);
    this.dl = makePlayer({ position: dlPos, id: dlPos === "DT" ? "DT-L" : "DE-L", role: "DL", team: "D", x: CX - 0.7, y: LOS + 0.9, facing: DOWN }, off ? null : prospectTraits(pr, dlPos), off ? this.level : 1);
    this.you = off ? this.ol : this.dl;
    this.players = [this.ol, this.dl];
    this.qb = { x: CX + 1, y: LOS - 7 };
    this.rushSide = this.rng() < 0.5 ? -1 : 1;
    this.assign = { [this.ol.id]: { kind: "passPro" }, [this.dl.id]: { kind: "rush" } };
    this.ball = { x: CX, y: LOS - 7, z: 1.2, state: "held", carrierId: null };
  }
  tick_trench(input, dt) {
    const ol = this.ol, dl = this.dl, qb = this.qb;
    const engaged = dist(ol, dl) < 1.15;
    if (engaged && this.engagedAt == null) { this.engagedAt = this.t; ol.engagedWith = dl.id; dl.blockers = [ol.id]; }
    const block = () => {
      const a = angTo(qb, dl);
      const want = { x: dl.x - Math.cos(a) * 1.05, y: dl.y - Math.sin(a) * 1.05 };
      seek(ol, { x: want.x, y: Math.min(want.y, LOS - 0.6) }, 0.9, angTo(ol, dl));
    };
    const rush = () => {
      if (!this.won) seek(dl, { x: ol.x + this.rushSide * 1.3, y: ol.y - 0.4 }, 1, angTo(dl, qb));
      else seek(dl, qb, 1);
    };
    if (this.side === "O") { if (input && input.dir != null) this.drive(ol, { ...input, face: angTo(ol, dl) }, block); else block(); rush(); } else { block(); this.drive(dl, input, rush); }
    if (input?.action) this.move = { t: this.t, bull: input.dir != null && Math.abs(Math.sin(input.dir)) > 0.7 && Math.sin(input.dir) < 0, side: input.dir != null ? Math.sign(Math.cos(input.dir)) || this.rushSide : this.rushSide };
    if (engaged && !this.won) {
      const timing = (m) => m && Math.abs(m.t - this.engagedAt) < 0.35;
      const olStr = ol.traits.strength || 1, dlStr = dl.traits.strength || 1;
      const punch = this.side === "O" ? timing(this.move) : this.rng() < 0.015;
      let moveOn = this.side === "D" && !this.auto ? timing(this.move) : false;
      if ((this.side === "O" || this.auto) && !this.cpuMoved && this.t - this.engagedAt > 0.3) { this.cpuMoved = true; moveOn = true; }
      if (punch && !this.punched) { this.punched = true; dl.stun = 0.45; this.pop("Great punch!"); }
      if (moveOn && !this.tried) {
        this.tried = true;
        const bull = this.side === "D" && !this.auto ? this.move?.bull : this.rng() < 0.4;
        const pWin = clamp(0.4 + (bull ? (dlStr - olStr) * 0.9 : ((dl.traits.agility || 1) - (ol.traits.agility || 1)) * 0.9) + (this.side === "D" && !this.auto ? 0.12 : 0) - (this.punched ? 0.2 : 0), 0.08, 0.85);
        if (this.rng() < pWin) {
          this.won = true;
          if (this.side === "D" && this.move?.side) this.rushSide = this.move.side;
          ol.engagedWith = null; dl.blockers = [];
          ol.stun = 0.5;
          this.pop(bull ? "Bull rush — walked him back!" : "Beat him with the move!");
        } else this.pop(this.punched ? "Stoned it." : "Stalemate.");
      }
      const push = ((dlStr - olStr) * 1.6 + (this.punched ? -0.6 : 0)) * dt;
      const a = angTo(dl, qb);
      if (!this.won) { dl.x += Math.cos(a) * Math.max(0, push) * 0.6; dl.y += Math.sin(a) * Math.max(0, push) * 0.6; }
    }
    if (dist(dl, qb) < 1.1) { this.event("sack", { by: dl.id }); return this.endOff(false, true, "sack", "Sack."); }
    if (this.won && dl.y < ol.y - 0.4 && this.sinceSnap > 1) return this.endOff(false, false, "beat", "Beat him clean.");
    if (this.sinceSnap > 3.5) this.endOff(true, !this.engagedAt || this.punched, "held", this.punched ? "Locked him up." : "Held up.");
    return undefined;
  }

  // ── QB games: three receivers on a concept vs two corners (man), a deep safety and a hook backer.
  // opts: { concepts, clock (seconds to get it out), drop (yards), cpuRead (when the CPU throws), minYards (a
  // completion short of this loses — deep shots) }
  setup_qb7(pr, opts = {}) {
    const qb = makePlayer({ position: "QB", id: "QB", role: "QB", team: "O", x: CX, y: LOS - 5, facing: UP }, prospectTraits(pr, "QB"));
    qb.hasBall = true;
    this.arm = (pr.ratings?.armStrength ?? 75) / 100;
    this.acc = ((pr.ratings?.accShort ?? 72) + (pr.ratings?.accMid ?? 72) + (pr.ratings?.accDeep ?? 70)) / 300;
    this.onRun = (pr.ratings?.throwOnRun ?? 70) / 100;
    this.clock = opts.clock ?? 5;
    this.drop = opts.drop ?? 7;
    this.cpuRead = opts.cpuRead ?? 2.2;
    this.minYards = opts.minYards || 0;
    const list = opts.concepts || CONCEPTS;
    const concept = list[Math.floor(this.rng() * list.length)];
    this.concept = concept.name;
    const spots = { X: CX - 18, H: CX - 9, Z: CX + 18 };
    this.rcv = ["X", "H", "Z"].map((id) => {
      const x = spots[id];
      const r = makePlayer({ position: "WR", id, role: "WR", team: "O", x, y: LOS - 0.6, facing: UP }, null, 1);
      r.route = routePoints(concept[id], x);
      r.wpi = 0;
      return r;
    });
    const defs = [
      makePlayer({ position: "CB", id: "CB-L", role: "CB", team: "D", x: CX - 18, y: LOS + 6, facing: DOWN }, null, this.level),
      makePlayer({ position: "CB", id: "CB-R", role: "CB", team: "D", x: CX + 18, y: LOS + 6, facing: DOWN }, null, this.level),
      makePlayer({ position: "FS", id: "FS", role: "S", team: "D", x: CX - 3, y: LOS + 14, facing: DOWN }, null, this.level),
      makePlayer({ position: "MLB", id: "MLB", role: "LB", team: "D", x: CX - 4, y: LOS + 5, facing: DOWN }, null, this.level),
    ];
    this.defs = defs;
    this.you = qb;
    this.qb = qb;
    this.players = [qb, ...this.rcv, ...defs];
    this.ball = { x: qb.x, y: qb.y, z: 1.4, state: "carried", carrierId: "QB" };
    this.assign = Object.fromEntries([...this.rcv.map((r) => [r.id, { kind: "route" }]), ["CB-L", { kind: "man" }], ["CB-R", { kind: "man" }], ["FS", { kind: "zone" }], ["MLB", { kind: "zone" }]]);
  }
  tick_qb7(input, dt) {
    const s = this.sinceSnap, qb = this.qb;
    this.rcv.forEach((r) => {
      if (this.flight && this.flight.intended === r.id) return seek(r, this.flight.to, 1);
      return runRoute(r, 0.95);
    });
    const [cl, cr, fs, lb] = this.defs;
    const man = (d, r) => { const lag = 0.35 / (d.traits.reaction || 1); seek(d, { x: r.x + r.vx * lag, y: r.y + r.vy * lag + 0.9 }, 0.97, angTo(d, r)); };
    man(cl, this.rcv[0]); man(cr, this.rcv[2]);
    const ballAt = this.flight ? this.flight.to : null;
    seek(fs, ballAt && s > this.flight.t0 + 0.15 ? ballAt : { x: CX + (qb.x - CX) * 0.3, y: LOS + 14 }, 0.9, angTo(fs, qb));
    seek(lb, ballAt && s > this.flight.t0 + 0.2 ? ballAt : { x: CX + (qb.x - CX) * 0.5 - 2, y: LOS + 6 }, 0.8, angTo(lb, qb));
    if (!this.flight) {
      const dropTo = { x: CX, y: LOS - this.drop };
      const dropT = 0.35 + this.drop * 0.08;
      this.drive(qb, input && { ...input, face: UP }, () => seek(qb, s < dropT ? dropTo : { x: qb.x, y: qb.y }, 0.8, UP));
      let to = null, intended = null;
      if (input?.throwTo || input?.aim) {
        const r = input.throwTo ? this.byId[input.throwTo] : null;
        if (r) { intended = r.id; to = this.lead(r); } else { to = input.aim; intended = this.rcv.slice().sort((a, b) => dist(a, to) - dist(b, to))[0].id; }
      } else if (!input && s > this.cpuRead) {
        const pool = this.rcv.filter((r) => !this.minYards || r.y - LOS > this.minYards - 4);
        const best = (pool.length ? pool : this.rcv).map((r) => ({ r, open: Math.min(...this.defs.map((d) => dist(d, r))) })).sort((a, b) => b.open - a.open)[0];
        intended = best.r.id; to = this.lead(best.r);
      }
      if (to) this.throwBall(to, intended);
      if (!this.flight) this.meter = { label: "CLOCK", value: clamp(1 - s / this.clock, 0, 1), color: s > this.clock - 1 ? "#f87171" : "#f6a21d" };
      if (!this.flight && s > this.clock) { this.event("sack", { by: "MLB" }); this.ball.state = "dead"; this.end(false, true, "clock", `Held it too long — the ${this.clock}-second clock hit zero.`); return; }
    } else {
      this.meter = null;
      seek(qb, { x: qb.x, y: qb.y }, 0.4, UP);
      const u = clamp((s - this.flight.t0) / this.flight.air, 0, 1);
      this.ball.x = this.flight.from.x + (this.flight.to.x - this.flight.from.x) * u;
      this.ball.y = this.flight.from.y + (this.flight.to.y - this.flight.from.y) * u;
      this.ball.z = 1.8 + Math.sin(u * Math.PI) * Math.min(7, 1.5 + this.flight.len * 0.18);
      this.marks = [{ x: this.flight.to.x, y: this.flight.to.y, r: 0.9, color: "rgba(246,162,29,.9)" }];
      if (u >= 1) {
        const r = this.byId[this.flight.intended];
        this.catchPoint(r, this.defs, this.flight.to);
        // deep shots: a short completion doesn't count
        if (this.result && this.result.type === "catch" && this.minYards && this.flight.to.y - LOS < this.minYards) {
          this.result = { ...this.result, win: false, big: false, grade: 0.4, type: "short", text: `Checked it down — ${Math.round(this.flight.to.y - LOS)} yards. The drill wants ${this.minYards}+.` };
        }
        if (this.result) this.result.text = `${this.result.text} ${this.concept}, ${s.toFixed(1)} s.`;
      }
    }
  }
  lead(r) {
    const d = dist(this.qb, r);
    const v = 16 + this.arm * 10;
    const air = d / v + 0.15;
    return { x: clamp(r.x + r.vx * air, 1, 52), y: r.y + r.vy * air };
  }
  throwBall(to, intended) {
    const qb = this.qb;
    const len = dist(qb, to);
    const moving = Math.hypot(qb.vx, qb.vy) > 1.5;
    const pressured = this.pressure || 0; // pocket games: a rusher in his face
    const err = (1.05 - this.acc) * (0.6 + len / 22) * (moving ? 1.6 - this.onRun * 0.6 : 1) * (1 + pressured * 0.8);
    const a = this.rng() * Math.PI * 2, m = this.rng() * err * 2.2;
    const spot = { x: clamp(to.x + Math.cos(a) * m, 0.5, 52.8), y: to.y + Math.sin(a) * m };
    const v = 16 + this.arm * 10;
    this.flight = { from: { x: qb.x, y: qb.y }, to: spot, t0: this.sinceSnap, air: len / v + 0.15, len, intended };
    this.ball.state = "air"; this.ball.carrierId = null; qb.hasBall = false;
    this.event("throw", { intended });
  }
}

// A rep played out by the CPU on both sides (AUTO REP, tests): → result.
export function autoRep(opts) {
  const s = new DrillSession({ ...opts, auto: true });
  for (let i = 0; i < 60 * 12 && !s.result; i++) s.step({}, 1 / 60);
  if (!s.result) s.end(false, false, "stall", "Nothing happened.");
  return s.result;
}
