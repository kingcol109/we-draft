// src/sim/anim/animator.js — the 3D view's brain (Admin → Football Sim → 3D).
//
// The 2D sim decides where everyone is, which way he faces, who's blocking whom. This file turns that into
// bodies, one frame at a time (so it works on a recorded rep AND live, while someone plays):
//
//   grabFrame()      a sim frame as plain data (positions, velocities, blocks, the ball)
//   classify()       what a player is doing in animation terms (pass set, zone drop, rush, mesh, …). A recorded
//                    rep knows its future (when the throw / catch / tackle come); live play only knows what
//                    has happened, plus what's coming (the QB winding up, a ball in the air to his man)
//   Animator         per player: a tagged clip for his state (profiles.js), placed at the sim's spot and
//                    facing, blended on each change; then the hand-built layers (procedural.js): set
//                    stances + breathing before the snap, legs that step (planted feet never slide),
//                    pass-pro hands, the mesh, catch hands, the tuck, a steady head
//   recordPlay() / buildRep()   a whole demo rep (Smash or Inside Zone Read vs a 4-2-5 Tampa 2), headless
//
// World for drawing (utils/motion/scene.js): x along the field (offense attacks +x), y across, z up, yards.
// Sim: x across (0..53.3), y downfield (offense attacks +y). Scene x = sim y - 60 + LOS_X, scene y = 53.33 - sim x:
// the drawn field is the real one (sim y 60 = the 50, own goal line y 10 = scene -45), so a drive's spot is
// where it is on the field (user 2026-12-16: drives in 3D). losScene(): the line of scrimmage now, in scene x.
import { SimEngine } from "../engine.js";
import { LOS } from "../field.js";
import { PROFILES, EDGE_FROM_DL, profileKeyOf } from "./profiles.js";
import {
  stancePose, hasStance, setStanceSpecs, fixHead, ik2, stepFeet, blockHands, setArm, blendArms, tuckArm, tuckBall, meshArms, qbHands,
  catchHands, breathe, bodyFrame, lerp3,
} from "./procedural.js";
import { sliceClip, liveEntries, stanceSpecsOf, catOf } from "./library.js";
import { QBMesh } from "./qbMesh.js";
import { PassSet } from "./passSet.js";
import { QBPasser, WINDUP, RELEASE } from "./qbPasser.js";
import { Locomotion } from "./locomotion.js";
import { styleOf, bodiesOf } from "./style.js";
import { planTackle, planMiss, brokenEnv } from "./tackle.js";

export const LOS_X = 5;                    // the line of scrimmage on the drawn field (scene x; midfield)
const W = 53.333;
const PRE_SNAP = 1.6;                      // seconds of stance before the snap in a recorded rep
const AFTER = 2.6;                         // seconds kept after the whistle (the tackle, the pile, getting up)
const FADE = 0.2;                          // crossfade between clips, s
const SNAP_BLEND = 0.25;                   // stance -> clip after the snap, s
export const DT = 1 / 60;
const MIRROR = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15];

const MID_Y = 60;
export const toScene = (x, y) => [y - MID_Y + LOS_X, W - x];
export const toSim = (X, Y) => ({ x: W - Y, y: X - LOS_X + MID_Y });
export const losScene = (los = LOS) => los - MID_Y + LOS_X;
export const dirToScene = (a) => [Math.sin(a), -Math.cos(a)]; // sim facing angle -> scene unit vector
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

// ------------------------------------------------------------------------------------------- frames
export function grabFrame(e, t) {
  const b = e.ball;
  return {
    t,
    players: e.players.map((p) => ({
      id: p.id, team: p.team, position: p.position, x: p.x, y: p.y, vx: p.vx, vy: p.vy, facing: p.facing,
      speed: Math.hypot(p.vx, p.vy), hasBall: b.carrierId === p.id,
      engagedWith: p.engagedWith || null, blockers: p.blockers ? [...p.blockers] : [], blockTarget: p.blockTarget || null,
      stun: p.stun || 0, cutting: !!(p.cut && e.t < p.cut.land),
      jersey: p.info && p.info.number != null ? p.info.number : null,
      hipAim: p.hipAim ?? null, // pursuing the carrier: which of his hips he's attacking (+1 / -1 sim x, 0 = square)
      gaze: p.gaze ?? null, // his eyes when the sim turns them off his chest (the QB on the read man, the back on his gap)
    })),
    ball: { x: b.x, y: b.y, z: b.z || 0, state: b.state, carrierId: b.carrierId || null },
  };
}
export const assignmentsOf = (e) => {
  const assign = {};
  e.players.forEach((p) => { assign[p.id] = p.assignment ? JSON.parse(JSON.stringify(p.assignment, (k, v) => (k === "box" || k === "def" ? undefined : v))) : null; });
  return assign;
};

// demo QB (the QB AI is paused): played like a person would with the 2D controls — eyes (the mouse) on the
// safeties, then the read side's flat corner, a step up in the pocket (W), then Smash's read on that corner —
// he sinks under the corner route, throw the hitch; he squats on the hitch, throw the corner.
function smashRead(e, left) {
  const cb = e.byId[left ? "CB-L" : "CB-R"];
  const sank = cb && cb.y - LOS > 6;
  return left ? (sank ? "X" : "H") : (sank ? "Z" : "Y");
}
function demoEyes(e, t, left, throwAt) {
  const CXs = W / 2;
  const cb = e.byId[left ? "CB-L" : "CB-R"];
  let want;
  if (t < 0.55) want = { x: CXs, y: LOS + 15 };                                     // the safeties
  else if (t < throwAt - 0.45 || !cb) want = cb ? { x: cb.x, y: cb.y } : { x: CXs, y: LOS + 10 }; // the flat corner
  else { const r = e.byId[smashRead(e, left)]; want = { x: r.x, y: r.y }; }         // his man
  const m = e.input.mouse || { x: CXs, y: LOS + 10 };
  const k = 0.12; // the eyes move quickly but not instantly
  e.input.mouse = { x: m.x + (want.x - m.x) * k, y: m.y + (want.y - m.y) * k };
}

// (the whole call, user 2026-12-16 "open 3D sim … whole playbook": any play / formation / front / coverage, variance,
// a spot; without them, the original proof of concept: Spread Weak vs a 4-2-5 Tampa 2 at midfield)
export function newEngine({ play = "smash", formation = "spreadWeak", front = "nickel", coverage = "tampa2", variance = false, ballOn, lineToGain, cpuQB = false } = {}) {
  return new SimEngine({ play, formation, front, coverage, variance, ballOn, lineToGain, cpuQB });
}

// drive (optional): (engine) => void, called before every step — stands in for a person at the controls (tests:
// the back reading, then hitting the hole, then cutting). Without it the autopilot runs the play.
export function recordPlay({ play = "smash", formation = "spreadWeak", seed = 7, throwAt = 2.1, run = "read", drive = null, front, coverage, variance, ballOn, lineToGain } = {}) {
  // Smash plays the scripted demo read below; every other pass play has the computer QB (ai/qb.js) throw it
  const demoQB = play === "smash";
  const e = newEngine({ play, formation, front, coverage, variance, ballOn, lineToGain, cpuQB: !drive && !demoQB });
  e.autoReset = false;
  e.autopilot = drive ? null : { run };
  e.reset(seed);
  let fin = null;
  e.onFinished = (r) => { fin = r; };
  const frames = [];
  for (let t = -PRE_SNAP; t < 0; t += DT) frames.push(grabFrame(e, t));
  const assign = assignmentsOf(e);
  e.snap();
  let target = null;
  const ballX0 = e.byId.C ? e.byId.C.x : W / 2;
  // the clock: the sim's sinceSnap stops at the whistle, so time after it is counted here
  let tEnd = null, tLast = 0;
  const left = (hash(`${seed}|side`) & 1) === 1;
  const keys = e.input && e.input.keys;
  for (let i = 0; i < 60 * 14; i++) {
    if (e.playType === "pass" && !target && demoQB) {
      demoEyes(e, e.sinceSnap, left, throwAt);
      // a step up in the pocket after the drop
      if (keys) { if (e.sinceSnap >= throwAt - 0.75 && e.sinceSnap < throwAt - 0.35) keys.add("w"); else keys.delete("w"); }
    }
    if (e.playType === "pass" && !target && demoQB && e.sinceSnap >= throwAt && e.canThrow()) {
      target = smashRead(e, left);
      const r = e.byId[target];
      e.throwBall(0.25, r.x + r.vx * 0.35, r.y + r.vy * 0.35);
    }
    if (drive && !fin) drive(e);
    // (after the whistle the sim settles for a moment with its clock stopped: the rep's clock keeps running)
    if (!fin) { const was = e.state; e.step(DT); tLast = was === "PLAY_END" ? tLast + DT : e.sinceSnap; } else tLast += DT;
    if (target && keys) keys.delete("w");
    if (e.state === "PLAY_END" && tEnd == null) tEnd = e.endAt != null ? e.endAt - (e.snapAt || 0) : tLast;
    if (fin && tEnd == null) tEnd = e.endAt ?? tLast;
    frames.push(grabFrame(e, tLast));
    if (tEnd != null && tLast > tEnd + AFTER) break;
  }
  const events = e.timeline.map((x) => ({ ...x }));
  return {
    play, formation: e.config.formation, front: e.config.front, coverage: e.config.coverage, seed, playType: e.playType, label: e.play && e.play.label, losSim: LOS, ltgSim: e.lineToGain, ballX0,
    frames, events, assign, result: fin, target, endAt: tEnd, bodies: bodiesOf(e),
  };
}

// ------------------------------------------------------------------------------------------- states
// info: { t, isRun, assign, events (known so far, or all), endT, throwing (live: QB winding up),
//         lookahead (recorded rep: the future is known) }
export function eventInfo(events, lookahead, t) {
  const seen = lookahead ? events : events.filter((x) => x.t <= t + 1e-6);
  const find = (type) => seen.find((x) => x.type === type);
  const handoff = find("handoff"), pull = seen.find((x) => x.type === "keep" || x.type === "pull");
  return {
    throwE: find("throw"), catchE: find("catch"), handoff, pull, exchange: find("exchange"),
    tackles: seen.filter((x) => x.type === "tackle" || x.type === "missedTackle"),
  };
}

export function classify(p, fr, info) {
  const { t, isRun, assign, ev, endT, lookahead } = info;
  const key = profileKeyOf(p);
  const a = (assign && assign[p.id]) || {};
  const engaged = !!p.engagedWith || p.blockers.length > 0;
  const carrier = fr.ball.carrierId;
  const { throwE, catchE, handoff, pull, tackles } = ev;
  const runKnown = isRun ? (handoff ? handoff.t : pull ? pull.t : 0.6) : Infinity;
  if (t < 0) return "stance";
  // a made tackle: from the contact on, the two of them are the tackle (down, then up) for the rest of the rep;
  // a broken one: the defender's whiff / missed dive (tackle.js). (the carrier runs on — locomotion's broken-tackle lean)
  const tk = tackles.find((x) => x.type === "tackle" && (x.by === p.id || x.carrier === p.id) && t >= x.t - (lookahead ? 0.25 : 0));
  if (tk) return tk.by === p.id ? "tackle" : "tackled";
  const ms = tackles.find((x) => x.type === "missedTackle" && x.by === p.id && t >= x.t - (lookahead ? 0.12 : 0) && t <= x.t + (x.dive ? 2.0 : 0.5));
  if (ms) return "tackleMiss";
  if (t > endT + 0.25) return "after";
  // a ball in the air to his man: lookahead knows the catch; live, it's on its way to him and close
  const ballTo = (id) => {
    if (catchE && catchE.by === id) return lookahead ? t >= catchE.t - 0.5 : false;
    if (fr.ball.state === "air" && throwE && throwE.intended === id) {
      const me = fr.players.find((q) => q.id === id);
      return me && Math.hypot(fr.ball.x - me.x, fr.ball.y - me.y) < 7;
    }
    return false;
  };
  if (p.team === "O") {
    if (carrier === p.id && p.id !== "QB") return key === "WR" || key === "TE" ? (catchE && t < catchE.t + 0.3 ? "catch" : "rac") : p.cutting ? "cut" : "carry";
    if (key === "OT" || key === "OG" || key === "C") {
      if (!isRun) return engaged ? "passProEngaged" : "passSet";
      if (engaged) return "driveBlock";
      if (p.y > LOS + 1.5 && t > 0.6) return "climb";
      return "zoneStep";
    }
    if (key === "TE") return isRun ? (engaged ? "driveBlock" : t > 0.8 ? "climb" : "zoneStep") : a.kind === "route" ? (ballTo(p.id) ? "catch" : "route") : "passSet";
    if (key === "QB") {
      if (isRun) return carrier === "QB" && handoff == null && (pull || t > (lookahead ? 1.0 : 1.6)) ? "qbRun" : handoff && t > handoff.t + 0.15 ? "carryOut" : "mesh";
      // the dropback is built from the sim (qbPasser.js): the throw only when the sim throws
      if (carrier === "QB" && !throwE && p.y > LOS + 0.5) return "qbRun";
      if (throwE && t >= throwE.t) return t > throwE.t + RELEASE + 0.5 ? "afterThrow" : "throw";
      if (t < (ev.exchange ? ev.exchange.t : 0.33) + 0.12 && !info.throwing) return "snapCatch";
      if (info.throwing || (lookahead && throwE && t >= throwE.t - WINDUP)) return "throw";
      // rolling out (moving across the field, not throwing yet): the running body with the rollout carriage
      if (p.speed > 2.2 && Math.abs(p.vx) > 0.6 * p.speed) return "roll";
      if (p.speed > 0.8 && p.vy < -0.4 * p.speed) return "drop";
      return p.speed > 0.6 ? "stepUp" : "pocket";
    }
    if (key === "RB") {
      if (isRun) return t < (handoff ? handoff.t : pull ? pull.t : 1.1) + 0.1 ? "mesh" : "fake";
      if (ballTo(p.id)) return "catch";
      return a.kind === "route" ? "route" : "passPro";
    }
    if (key === "WR") {
      if (a.kind === "stalk" || isRun) return "stalk";
      if (ballTo(p.id)) return "catch";
      if (t < 0.8) return "release";
      return a.route ? `route:${a.route}` : "route";
    }
    return "route";
  }
  const cover = a.cover || {};
  const runNow = t >= runKnown;
  const thrown = throwE && t >= throwE.t;
  const caught = catchE && t >= catchE.t;
  if (key === "DL" || key === "EDGE") {
    if (t < 0.45) return "getOff";
    if (runNow || caught) return engaged ? "runFit" : p.speed > 2.5 ? "pursuit" : "runFit";
    return engaged ? "rushEngaged" : "rush";
  }
  if (key === "LB") {
    if (t < 0.4) return "readStep";
    if (runNow) return engaged ? "runFit" : (p.vy < -1 ? "fill" : "pursuit");
    if (caught) return "pursuit";
    if (thrown) return "breakOnBall";
    return cover.zone === "tampa" ? "tampaRun" : "zoneDrop";
  }
  if (engaged) return "blockShed";
  if (runNow || caught) return p.speed > 2 ? "pursuit" : "zoneDrop";
  if (thrown) return "breakOnBall";
  return cover.zone === "flat" ? "flatSink" : "zoneDrop";
}

// A whole recorded rep, with lookahead, then debounced (a state must hold 0.12 s; the block / speed flags
// flicker frame to frame in the sim). Event-driven ones always count.
const KEEP = /tackle|tackled|throw|Throw|catch|stance/; // event-driven: never debounced (incl. afterThrow)
export function labelStates(rep) {
  const ids = rep.frames[0].players.map((p) => p.id);
  const out = {}; ids.forEach((id) => { out[id] = new Array(rep.frames.length); });
  const ev = eventInfo(rep.events, true, 0);
  rep.frames.forEach((fr, fi) => {
    const info = { t: fr.t, isRun: rep.playType === "run", assign: rep.assign, ev, endT: rep.endAt ?? Infinity, lookahead: true };
    fr.players.forEach((p) => { out[p.id][fi] = classify(p, fr, info); });
  });
  ids.forEach((id) => {
    const a = out[id];
    let i = 0;
    while (i < a.length) {
      let j = i; while (j + 1 < a.length && a[j + 1] === a[i]) j++;
      if (i > 0 && j - i + 1 < 7 && !KEEP.test(a[i])) for (let k = i; k <= j; k++) a[k] = a[i - 1];
      i = j + 1;
    }
  });
  return out;
}

// Live: the same, with hysteresis instead of hindsight (a new state counts once it has held 7 frames).
export class LiveStates {
  constructor() { this.cur = {}; this.pend = {}; }
  update(fr, info) {
    const out = {};
    fr.players.forEach((p) => {
      const raw = classify(p, fr, info);
      const cur = this.cur[p.id];
      if (cur == null || raw === cur || KEEP.test(raw)) { this.cur[p.id] = raw; this.pend[p.id] = null; }
      else {
        const pd = this.pend[p.id];
        if (pd && pd.s === raw) { pd.n++; if (pd.n >= 7) { this.cur[p.id] = raw; this.pend[p.id] = null; } }
        else this.pend[p.id] = { s: raw, n: 1 };
      }
      out[p.id] = this.cur[p.id];
    });
    return out;
  }
}

// ------------------------------------------------------------------------------------------- clips
function keyFrameOfThrow(c) {
  // the release: the wrist furthest forward of the hips while above the shoulders, moving forward fastest
  let best = -Infinity, at = null;
  for (let i = 1; i < c.n; i++) {
    for (const [w, s] of [[9, 5], [10, 6]]) {
      const J = c.j[i], P = c.j[i - 1];
      if (J[w][2] < J[s][2]) continue;
      const v = (J[w][0] - P[w][0]) * c.fps;
      if (v > best) { best = v; at = i; }
    }
  }
  return at;
}

// prefs (Motion Lab → Positions): { off: [clip ids switched off for the 3D view] }
// opts (user, 2026-12-16 — "the sim is too influenced by the bad parts" of film):
//   filmDrafts  false (default): only APPROVED film animations play; drafts and tags not in the library never do,
//               and nothing stands in for a missing clip (the man is built from the sim instead). true: every
//               switched-on film animation plays, as before (to compare)
//   mocap       prepareMocap() (mocap.js): the motion-capture running body; null = the old hand-built one
export function makeLibrary(doc, prefs, animDoc, opts = {}) {
  const filmDrafts = !!opts.filmDrafts;
  const raw = (doc && doc.clips) || [];
  const rawById = new Map(raw.map((c) => [c.id, c]));
  // The animation library (Motion Lab → Animations), when there is one, says what plays: its film animations
  // that are switched on (trimmed / flipped as set there), plus any tagged clip not in the library yet.
  // Without one, the old per-clip switches (prefs.off) apply.
  const anims = animDoc && animDoc.anims && animDoc.anims.length ? animDoc.anims : null;
  let clips;
  const libClips = [];
  if (anims) {
    const inLib = new Set(anims.filter((a) => a.source && a.source.type === "film").map((a) => a.source.clip));
    liveEntries(animDoc).forEach((a) => {
      if (!a.source || a.source.type !== "film" || !rawById.has(a.source.clip)) return;
      if (!filmDrafts && a.status !== "approved") return;
      const c = sliceClip(rawById.get(a.source.clip), a);
      if (c) libClips.push(c);
    });
    clips = filmDrafts ? [...libClips, ...raw.filter((c) => !inLib.has(c.id))] : libClips;
    setStanceSpecs(stanceSpecsOf(animDoc));
  } else {
    const off = new Set((prefs && prefs.off) || []);
    clips = filmDrafts ? raw.filter((c) => !off.has(c.id)) : []; // nothing is approved without a library
    setStanceSpecs(null);
  }
  const byAction = new Map();
  const edgeIds = new Set();
  clips.forEach((c) => {
    const k = `${c.pos}|${c.action}`;
    if (!byAction.has(k)) byAction.set(k, []);
    byAction.get(k).push(c);
    if (EDGE_FROM_DL.some((e) => e.game === c.game && +e.play === +c.play && +e.pid === +c.pid)) edgeIds.add(c.id);
    if (c.action === "Throw" || c.action === "Play-action fake") c.key = keyFrameOfThrow(c);
    c.dur = (c.n - 1) / c.fps;
  });
  // library animations by the 3D state their category feeds: "QB|throw" → [clips]; Generic ones under "Generic|…"
  const byState = new Map();
  libClips.forEach((c) => catOf(c.libPos, c.cat).states.forEach((st) => {
    const k = `${c.libPos}|${st}`;
    if (!byState.has(k)) byState.set(k, []);
    byState.get(k).push(c);
  }));
  return { clips, byAction, byState, edgeIds, byId: new Map(clips.map((c) => [c.id, c])), library: !!anims, strict: !filmDrafts, mocap: opts.mocap || null };
}
// The candidates for a state: [{ clip, source: "own" | "edge" | "borrowed" | "generic" | "stand-in" }]
// With the library: his position's animations whose category feeds this state come first; then the
// profile's own / borrowed tag actions; then Generic animations (running, cuts, falls); then a stand-in.
export function candidatesFor(lib, key, state) {
  const prof = PROFILES[key];
  const spec = prof && (prof.anim[state] || (state.startsWith("route:") ? prof.anim.route : null));
  if (!spec) return { spec: null, list: [] };
  const list = [];
  const push = (arr, source) => arr.forEach((clip) => { if (!list.some((x) => x.clip === clip)) list.push({ clip, source }); });
  const byState = lib.byState || new Map();
  const st = byState.has(`${key}|${state}`) ? state : state.startsWith("route:") ? "route" : state;
  push(byState.get(`${key}|${st}`) || [], "own");
  if (list.length) { /* the library's own animations for this */ } else if (key === "EDGE") {
    // his own EDGE tags (once there are some), then the DL tags whose notes are edge work
    spec.own.forEach((a) => push(lib.byAction.get(`EDGE|${a}`) || [], "own"));
    if (!list.length) push(lib.clips.filter((c) => lib.edgeIds.has(c.id) && (spec.edge || (spec.borrow || []).some(([p, a]) => p === c.pos && a === c.action))), "edge");
  } else spec.own.forEach((a) => push(lib.byAction.get(`${key}|${a}`) || [], "own"));
  if (!list.length) (spec.borrow || []).forEach(([p, a]) => push(lib.byAction.get(`${p}|${a}`) || [], "borrowed"));
  if (spec.prefer && list.length > 1) {
    const pref = list.filter((x) => spec.prefer.test(x.clip.note));
    if (pref.length) list.splice(0, list.length, ...pref, ...list.filter((x) => !pref.includes(x)));
  }
  if (!list.length) push(byState.get(`Generic|${st}`) || [], "generic");
  if (!list.length && !lib.strict) {
    // nothing tagged that fits: any clip of a moving player, or anyone standing in a stance
    const moving = /pursuit|run|carry|rac|route|climb|fill|break/i.test(state);
    const pool = lib.clips.filter((c) => (moving ? c.action === "Pursuit" : c.snapIdx != null && c.pos === (key === "EDGE" ? "DL" : key)));
    push(pool.length ? pool : lib.clips.slice(0, 1), "stand-in");
  }
  return { spec, list };
}

function seekFor(clip, mode, ctx) {
  if (mode === "snap") {
    const at = clip.snapIdx != null ? Math.max(0, clip.snapIdx / clip.fps + Math.max(0, ctx.t)) : 0;
    if (at < clip.dur - 0.6) return at;
    mode = "speed"; // the snap-aligned moment is past this clip's end: start where he moves like the sim player
  }
  if (mode === "key" && clip.key != null) return Math.max(0, clip.key / clip.fps - ctx.toKey);
  if (mode === "speed") {
    const from = clip.snapIdx != null ? clip.snapIdx : 0;
    const want = ctx.speed;
    let best = from, bd = Infinity;
    for (let i = from; i < Math.max(from + 1, clip.n - 15); i++) { const d = Math.abs(clip.spd[i] - want); if (d < bd) { bd = d; best = i; } if (d < 0.35) break; }
    return best / clip.fps;
  }
  return 0;
}

// clip pose at time t (s), in its team frame: 17 x [fwd, left, up], and its yaw then
function sample(clip, t) {
  const f = Math.max(0, Math.min(clip.n - 1, t * clip.fps));
  const i = Math.floor(f), k = Math.min(clip.n - 1, i + 1), u = f - i;
  const A = clip.j[i], B = clip.j[k];
  return { J: A.map((q, n) => [q[0] + (B[n][0] - q[0]) * u, q[1] + (B[n][1] - q[1]) * u, q[2] + (B[n][2] - q[2]) * u]), yaw: clip.yaw[i] + (clip.yaw[k] - clip.yaw[i]) * u, spd: clip.spd[i] };
}

// put a clip pose in the world: root (scene xy), team forward (scene unit), yaw mode, mirror, sim facing (scene unit)
function place(s, root, teamF, mode, mirror, faceDir) {
  let J = s.J, yaw = s.yaw;
  if (mirror) { J = MIRROR.map((m) => [s.J[m][0], -s.J[m][1], s.J[m][2]]); yaw = -yaw; }
  let F = teamF;
  if (mode === "start") {
    // keep the clip's own body turn (a kick-slide, a hip opening) while the sim agrees within ~35 degrees;
    // past that the sim wins by the excess (he turned to chase, to wall off a rusher, …)
    const simRel = Math.atan2(teamF[0] * faceDir[1] - teamF[1] * faceDir[0], teamF[0] * faceDir[0] + teamF[1] * faceDir[1]);
    let d = simRel - yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const corr = Math.sign(d) * Math.max(0, Math.abs(d) - 0.6);
    if (corr) { const c = Math.cos(corr), sn = Math.sin(corr); F = [teamF[0] * c - teamF[1] * sn, teamF[0] * sn + teamF[1] * c]; }
  }
  if (mode === "follow") {
    const c = Math.cos(-yaw), sn = Math.sin(-yaw);
    J = J.map((q) => [q[0] * c - q[1] * sn, q[0] * sn + q[1] * c, q[2]]);
    F = faceDir;
  }
  const L = [-F[1], F[0]];
  return J.map((q) => [root[0] + q[0] * F[0] + q[1] * L[0], root[1] + q[0] * F[1] + q[1] * L[1], q[2]]);
}

// Blending two poses joint by joint shortens / folds limbs: re-solve each arm and leg to its blended end with
// the bone lengths of `ref` (the pose he's blending into), bending the way the blended elbow / knee points.
function resolveLimbs(J, ref) {
  [[5, 7, 9], [6, 8, 10], [11, 13, 15], [12, 14, 16]].forEach(([a, b, c]) => {
    const l1 = Math.hypot(...ref[b].map((v, i) => v - ref[a][i])), l2 = Math.hypot(...ref[c].map((v, i) => v - ref[b][i]));
    const m = lerp3(J[a], J[c], 0.5);
    const [e, w] = ik2(J[a], J[c], l1, l2, [J[b][0] - m[0], J[b][1] - m[1], J[b][2] - m[2]]);
    J[b] = e; J[c] = w;
  });
  return J;
}

// The overlay's elbows and wrists, eased in the shoulders' frame (~0.07 s), then each arm re-solved to its bone
// lengths bending the way the eased elbow points.
const ARM_TAU = 0.07;
function smoothArms(d, J) {
  const { F, L, sho } = bodyFrame(J);
  const toL = (w) => { const v = [w[0] - sho[0], w[1] - sho[1], w[2] - sho[2]]; return [v[0] * F[0] + v[1] * F[1], v[0] * L[0] + v[1] * L[1], v[2]]; };
  const toW = (q) => [sho[0] + F[0] * q[0] + L[0] * q[1], sho[1] + F[1] * q[0] + L[1] * q[1], sho[2] + q[2]];
  const now = [7, 8, 9, 10].map((k) => toL(J[k]));
  if (!d.armSm) { d.armSm = now; return; }
  const k = 1 - Math.exp(-DT / ARM_TAU);
  d.armSm = d.armSm.map((q, i) => q.map((v, j) => v + (now[i][j] - v) * k));
  [[5, 7, 9, 0, 2], [6, 8, 10, 1, 3]].forEach(([a, b, c, ei, wi]) => {
    const l1 = Math.hypot(...J[b].map((v, i) => v - J[a][i])), l2 = Math.hypot(...J[c].map((v, i) => v - J[b][i]));
    const e = toW(d.armSm[ei]), w = toW(d.armSm[wi]);
    const m = lerp3(J[a], w, 0.5);
    const [e2, w2] = ik2(J[a], w, l1, l2, [e[0] - m[0], e[1] - m[1], e[2] - m[2]]);
    J[b] = e2; J[c] = w2;
  });
}

// ------------------------------------------------------------------------------------------- the animator
const PASSER = /^(snapCatch|drop|pocket|stepUp|throw|afterThrow)$/;
// free movement — built from the sim (locomotion.js), never a film clip (a clip drags along whatever else that
// player did on the tagged play: hand fighting while chasing nobody)
// positions that play low out of their stance and while they aren't flat out (locomotion.js bodyMocap)
const LOW_BASE = { LB: { drop: 0.13, lean: 0.12, upTo: 5, cad: 0.5, wide: 0.1 },
  // the DL off the ball and working his rush (film mxp0lfnvymel: hips ~0.9, chest out, at 4–5 yd/s)
  DL: { drop: 0.09, lean: 0.12, upTo: 6.5, cad: 0.3, wide: 0.04 },
  // DBs (all 15 coverage clips): hips ~15% under their standing height pedaling / bailing at ~4 yd/s, chest just over
  // the knees — low enough to break either way
  DB: { drop: 0.08, lean: 0.06, upTo: 6.5, cad: 0.3, wide: 0.06 }, EDGE: { drop: 0.08, lean: 0.12, upTo: 6.5, cad: 0.3, wide: 0.04 } }; // cad: short quick steps creeping forward (the read step); wide: feet out when settled
// who opens his hips on a drop (locomotion DROP_OPEN) and breaks down on the ball carrier (BREAKDOWN)
const DROP_OPENERS = /^LB$/, BREAKERS = /^(LB|DB)$/;
// A lineman in pass pro (passSet.js): what he's doing and who on — the sim's calls. help = his man is one a
// teammate already has (a spare lineman, assignPassPro); scan = nobody (threats: rushers nobody's on, to look at)
export const PASS_SETTERS = /^(OT|OG|C|TE)$/;
function passJob(p, fr) {
  const by = (id) => fr.players.find((q) => q.id === id);
  const m = by(p.engagedWith || p.blockTarget);
  if (!m) {
    const threats = fr.players.filter((q) => q.team !== p.team && !q.engagedWith && !(q.blockers && q.blockers.length) && Math.abs(q.y - LOS) < 6).map((q) => toScene(q.x, q.y));
    return { job: "scan", man: null, threats };
  }
  const others = [...(m.blockers || []), m.engagedWith].filter((id) => id && id !== p.id);
  const mine = p.engagedWith === m.id;
  const help = others.length > 0 && (!mine || (m.engagedWith && m.engagedWith !== p.id));
  // a spare man is looking for work (film mxp0szsq5uk5) until the one he'd help is close enough to go get
  if (help && !mine && Math.hypot(m.x - p.x, m.y - p.y) > 2.2) {
    const threats = [toScene(m.x, m.y), ...fr.players.filter((q) => q.team !== p.team && q.id !== m.id && !q.engagedWith && !(q.blockers && q.blockers.length) && Math.abs(q.y - LOS) < 6).map((q) => toScene(q.x, q.y))];
    return { job: "scan", man: null, threats };
  }
  return { job: help ? "help" : mine ? "engaged" : "set", man: toScene(m.x, m.y), threats: [] };
}
// Run blocks and the defensive line on the same body (user 2026-12-16): the job from what the sim says.
//   OL / TE (zoneStep, driveBlock): engaged → "double" when his man has another blocker on him too (eyes on the
//   nearest backer, the one he'd climb to), else "drive"; not engaged yet → "zone" (his man, if he has one)
//   DL / EDGE (engaged): two blockers → "doubled"; a pass rush → "rush"; a run → "stack"
function trenchJob(p, fr, key, state) {
  const by = (id) => (id ? fr.players.find((q) => q.id === id) : null);
  if (key === "DL" || key === "EDGE") {
    const bl = (p.blockers || []).map(by).filter(Boolean);
    const eng = by(p.engagedWith) || bl[0];
    if (!eng) return null;
    if (bl.length >= 2) return { job: "doubled", man: toScene(bl[0].x, bl[0].y), man2: toScene(bl[1].x, bl[1].y) };
    return { job: state === "rushEngaged" ? "rush" : "stack", man: toScene(eng.x, eng.y) };
  }
  const m = by(p.engagedWith);
  if (m) {
    const two = (m.blockers || []).some((id) => id !== p.id) || (m.engagedWith && m.engagedWith !== p.id);
    if (two) {
      let lb = null, ld = 9;
      fr.players.forEach((q) => { if (q.team === p.team || !/LB$/.test(q.position || "")) return; const dd = Math.hypot(q.x - p.x, q.y - p.y); if (dd < ld) { ld = dd; lb = q; } });
      return { job: "double", man: toScene(m.x, m.y), lookAt: lb ? toScene(lb.x, lb.y) : null };
    }
    return { job: "drive", man: toScene(m.x, m.y) };
  }
  const tg = by(p.blockTarget);
  return { job: "zone", man: tg ? toScene(tg.x, tg.y) : null };
}
// Climbing to the second level (film mxoxw1vvh286): under control as he gets to the backer — the breakdown, hands
// up. A whiff (mxoypfz4d6vx): he got within reach and the man's gone by him → a lunge after him (d.lunge 0..1).
function climbOf(d, p, fr, t) {
  const m = p.blockTarget && fr.players.find((q) => q.id === p.blockTarget);
  if (!m || p.engagedWith) { d.climb = null; d.lunge = 0; return null; }
  const dist = Math.hypot(m.x - p.x, m.y - p.y);
  if (!d.climb || d.climb.id !== m.id) d.climb = { id: m.id, near: dist, whiffAt: null };
  const c = d.climb;
  c.near = Math.min(c.near, dist);
  const ahead = (m.x - p.x) * Math.cos(p.facing) + (m.y - p.y) * Math.sin(p.facing);
  if (c.whiffAt == null && c.near < 1.3 && dist > c.near + 0.35 && ahead < 0.2) c.whiffAt = t;
  d.lunge = c.whiffAt != null ? Math.max(0, 1 - Math.abs(t - c.whiffAt - 0.2) / 0.35) : 0;
  d.whiffAim = toScene(m.x, m.y);
  if (dist < 0.6 || dist > 3.6) return null;
  const u = clamp((3.6 - dist) / 1.8, 0, 1);
  return { w: u * u * (3 - 2 * u), aim: toScene(m.x, m.y) };
}
// the blocker on him (scene spot), if he's engaged
function engagedSpot(p, fr) {
  const id = p.engagedWith || (p.blockers && p.blockers[0]);
  const q = id && fr.players.find((x) => x.id === id);
  return q ? toScene(q.x, q.y) : null;
}
// the breakdown's weight: closing the last few yards on the carrier (not blocked, not already on him)
function breakdownOf(p, fr, carrier) {
  const c = carrier && fr.players.find((q) => q.id === carrier);
  if (!c || c.team === p.team || p.engagedWith || (p.blockers && p.blockers.length)) return null;
  const dx = c.x - p.x, dy = c.y - p.y, d = Math.hypot(dx, dy);
  if (d < 0.6 || d > 3.6) return null;
  const closing = ((p.vx - c.vx) * dx + (p.vy - c.vy) * dy) / d;
  if (closing < 0.5) return null;
  const u = Math.min(1, (3.6 - d) / 1.8);
  return { w: u * u * (3 - 2 * u), aim: toScene(c.x + (p.hipAim || 0) * 0.3, c.y) };
}
export const LOCO_STATES = /^(roll|mesh|pursuit|after|carry|rac|cut|fake|carryOut|qbRun|route|route:.*|breakOnBall|fill|tampaRun|run)$/;
const XFADE = 0.2; // s: blend when he switches between a clip, the run and the QB body
const HEAD_RATE = 9; // rad/s: how fast his eyes come round to where the sim has them
const SEAT_IN = 0.16, SEAT_OUT = 0.22; // s: the QB's ball into the back's belly / back out of it
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angWrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const BLOCK_STATES = { OT: /passSet|passProEngaged|driveBlock|zoneStep|climb/, OG: /passSet|passProEngaged|driveBlock|zoneStep|climb/, C: /passSet|passProEngaged|driveBlock|zoneStep|climb/, TE: /passSet|driveBlock|zoneStep|climb/, RB: /^passPro$/ };

// One per rep (live: a new one after every reset). first = the first frame (pre-snap), seed = the rep's,
// bodies = style.bodiesOf(engine): ratings + height / weight per id, for the way he moves (none: the average man).
export class Animator {
  constructor(lib, { first, seed = 1, ballX0, bodies = null }) {
    this.lib = lib;
    this.seed = seed;
    this.ballX0 = ballX0 ?? (first.players.find((p) => p.id === "C") || { x: W / 2 }).x;
    this.usage = new Map();
    this.tkPlans = new Map();   // tackle.js plans, one per contact
    this.drv = first.players.map((p) => {
      const key = profileKeyOf(p);
      const off = p.team === "O";
      return {
        id: p.id, key, off, teamF: off ? [1, 0] : [-1, 0],
        lat: off ? -(p.x - this.ballX0) : p.x - this.ballX0,   // + = his team's left of the ball
        breath: hash(`${p.id}|${seed}|breath`),
        cur: null, prev: null, fadeT: 0, lastState: null, picks: 0, snapAt: null,
        feet: {}, armW: 0, hands: null, tuckSide: null, carryFrom: null, body: (bodies && bodies[p.id]) || null, vh: [],
      };
    });
  }

  choose(d, state, fr, t, toKey) {
    const { spec, list } = candidatesFor(this.lib, d.key, state);
    if (!list.length) return null;
    // a change of state keeps the clip he's in when it's one of the new state's clips (no needless cut)
    if (d.cur && list.some((x) => x.clip === d.cur.clip) && d.cur.ct < d.cur.clip.dur - 0.5) return { ...d.cur, state, keep: true };
    const avoid = d.cur && list.length > 1 ? d.cur.clip : null;
    let k = hash(`${d.id}|${state}|${this.seed}|${d.picks++}`) % list.length;
    if (list[k].clip === avoid) k = (k + 1) % list.length;
    const pick = list[k];
    const clip = pick.clip;
    const mirror = clip.lat0 != null && Math.abs(clip.lat0) > 0.6 && Math.abs(d.lat) > 0.6 && Math.sign(clip.lat0) !== Math.sign(d.lat);
    const ct = seekFor(clip, spec ? spec.seek : "speed", { t, speed: fr.speed, toKey });
    return { clip, source: pick.source, mode: spec ? spec.yaw : "follow", mirror, ct, state };
  }

  // fr: grabFrame(); states: { id: state }; ctx: { t, clock, events (so far or all), toKey }
  frame(fr, states, ctx) {
    const { t, clock } = ctx;
    const exchangeT = (ctx.events.find((x) => x.type === "exchange") || { t: 0.33 }).t;
    const byId = {}; fr.players.forEach((q) => { byId[q.id] = q; });
    const poses = [], using = [];
    let ball = null;
    const carrier = fr.ball.carrierId;
    this.drv.forEach((d, pi) => {
      const p = fr.players[pi];
      const state = states[d.id];
      const root = toScene(p.x, p.y);
      const face = dirToScene(p.facing);
      const stance = hasStance(d.key) ? stancePose(d.key, root, d.teamF, d.lat) : null;
      const style = styleOf(d.id, d.body);
      d.feet.style = style;
      // the zone back: his inside (the QB's side) fixed at the snap — the arm that comes up, and the foot he
      // steps with first (it steps in front, the back foot replaces it)
      if (d.key === "RB" && state === "mesh" && t >= 0 && d.meshSide == null && byId.QB) {
        const q = toScene(byId.QB.x, byId.QB.y);
        d.meshSide = (q[0] - root[0]) * -d.teamF[1] + (q[1] - root[1]) * d.teamF[0] > 0 ? "l" : "r";
        d.feet.first = d.meshSide;
      }
      let J, mocapLegs = false, tko = null;
      d.lastRoot = root;
      if (state !== "tackleMiss") d.missYaw = null;
      d.bd = null;
      // his last ~0.7 s of velocity (scene), for a tackle's read of the contact (the whistle zeroes it)
      if (!d.vh.length || d.vh[d.vh.length - 1].t < t - 1e-6) { d.vh.push({ t, v: dirToScene(Math.atan2(p.vy, p.vx)).map((v) => v * p.speed), s: p.speed }); if (d.vh.length > 42) d.vh.shift(); }
      // ---- 1. before the snap: his set stance, breathing at his own pace
      if (t >= 0 && /^(tackle|tackled|tackleMiss)$/.test(state) && (tko = this.tackleRig(d, p, fr, state, t, ctx.events, root))) {
        // ---- 2a. a tackle / getting tackled / a broken tackle's whiff or dive (tackle.js): the whole body, no clip
        J = tko.J; mocapLegs = true;
        d.cur = null; d.prev = null; d.lastState = state;
        this.source(d, "tackle");
        using.push({ clip: null, source: "procedural", state, mirror: false, mode: tko.mode });
      } else if (state === "stance" || t < 0) {
        J = breathe(stance, clock, d.breath);
        d.cur = null; d.prev = null; d.snapAt = null; d.src = "stance";
        using.push({ clip: null, source: "stance", state: "stance", mirror: false });
      } else if (d.key === "QB" && state === "mesh") {
        // ---- 2a. the shotgun mesh: low, the open step to the back's side, the ride (qbMesh.js), no clip
        if (d.snapAt == null) d.snapAt = t;
        if (!d.mesh) d.mesh = new QBMesh();
        const rbp = byId.RB ? toScene(byId.RB.x, byId.RB.y) : null;
        const feet0 = stance ? { l: stance[15], r: stance[16] } : null;
        J = d.mesh.body({ t, dt: DT, root, face, teamF: d.teamF, exchangeT, rb: rbp, feet0 }).J;
        mocapLegs = true;
        d.cur = null; d.prev = null; d.lastState = state;
        this.source(d, "qbMesh");
        const since = t - d.snapAt;
        if (stance && since < SNAP_BLEND) { const w = 1 - since / SNAP_BLEND; const Jn = J; J = resolveLimbs(J.map((q, n) => lerp3(q, stance[n], w)), Jn); }
        using.push({ clip: null, source: "procedural", state, mirror: false, mode: d.mesh.last && d.mesh.last.open < 1 ? "meshOpen" : "meshRide" });
      } else if (d.key === "QB" && (PASSER.test(state) || (state === "after" && d.passer))) {
        // ---- 2a. the dropback QB: built from the sim every frame (qbPasser.js), no clip
        if (d.snapAt == null) d.snapAt = t;
        if (!d.passer) d.passer = new QBPasser();
        const throwE = ctx.events.find((x) => x.type === "throw");
        const released = throwE && t >= throwE.t - 1e-6;
        const charging = ctx.throwing != null ? ctx.throwing : !!(throwE && t >= throwE.t - WINDUP && !released);
        let throwDir = null;
        if (throwE) {
          const r = byId[throwE.intended || throwE.to];
          if (r) { const a = toScene(r.x, r.y); const dd = [a[0] - root[0], a[1] - root[1]]; const l = Math.hypot(dd[0], dd[1]) || 1; throwDir = [dd[0] / l, dd[1] / l]; }
        }
        if (state === "after" && !d.passer.releaseAt) { d.passer.releaseAt = t - 3; d.passer.windFrom = t - 3.2; }
        const vel = dirToScene(Math.atan2(p.vy, p.vx)).map((v) => v * p.speed);
        J = d.passer.body({ t, dt: DT, root, face, vel, exchangeT, charging, releaseT: released ? throwE.t : null, throwDir }).J;
        d.cur = null; d.prev = null; d.lastState = state; d.armW = 1;
        this.source(d, "passer");
        const since = t - d.snapAt;
        if (stance && since < SNAP_BLEND) { const w = 1 - since / SNAP_BLEND; const Jn = J; J = resolveLimbs(J.map((q, n) => lerp3(q, stance[n], w)), Jn); }
        using.push({ clip: null, source: "procedural", state, mirror: false, mode: d.passer.last ? d.passer.last.phase || "passer" : "passer" });
      } else if ((d.pj = this.trench(d, p, fr, state))) {
        // ---- 2a. a lineman's body (passSet.js), no clip: the pass set (kick-slide, punch, hand fight, help, scan), the
        // run blocks (zone step, drive, double) and the defensive line engaged (rush, stack, doubled)
        if (d.snapAt == null) d.snapAt = t;
        if (!d.ps) d.ps = new PassSet(d.key);
        const vel = dirToScene(Math.atan2(p.vy, p.vx)).map((v) => v * p.speed);
        const pj = d.pj;
        const feet0 = stance ? { l: stance[15], r: stance[16] } : null;
        J = d.ps.body({ t, dt: DT, root, vel, face, teamF: d.teamF, lat: d.lat, job: pj.job, man: pj.man, man2: pj.man2, lookAt: pj.lookAt, threats: pj.threats, feet0 }).J;
        mocapLegs = true;
        d.cur = null; d.prev = null; d.lastState = state;
        this.source(d, "passSet");
        const since = t - d.snapAt;
        if (stance && since < SNAP_BLEND) { const w = 1 - since / SNAP_BLEND; const Jn = J; J = resolveLimbs(J.map((q, n) => lerp3(q, stance[n], w)), Jn); }
        using.push({ clip: null, source: "procedural", state, mirror: false, mode: `ps:${pj.job}` });
      } else {
        if (d.snapAt == null) d.snapAt = t;
        // the run is now mostly motion capture: a man who'd stand in for a film clip he doesn't have runs it
        let loco = LOCO_STATES.test(state);
        if (!loco) {
          const ended = d.cur && d.cur.ct >= d.cur.clip.dur - 1e-3;
          if (!d.cur || state !== d.lastState || (ended && !/tackle|tackled|throw/.test(state))) {
            const next = this.choose(d, state, p, t, ctx.toKey ?? 0.3);
            if (next && next.keep) d.cur = next;
            else if (next) { d.prev = d.src === "clip" ? d.cur : null; d.cur = next; d.fadeT = d.prev ? FADE : 0; }
            d.lastState = state;
          }
          if (!d.cur) loco = true; // nothing fits: run it from the sim rather than freeze
        }
        if (loco) {
          // ---- 2b. moving freely: the run, built from the sim (locomotion.js)
          if (!d.loco) d.loco = new Locomotion({ defense: !d.off, mocap: this.lib.mocap, seed: d.breath });
          // out of the mesh: his feet stay where they were planted and he runs off them
          const planted = d.src === "qbMesh" && d.mesh ? d.mesh.feet : d.src === "passSet" && d.ps ? d.ps.feet : null;
          if (planted) {
            const lk = (f) => ({ mode: "lock", pos: f.pos.slice(), off: [0, 0, 0], offT: 0 });
            d.loco.lock = { l: lk(planted.l), r: lk(planted.r) };
          }
          const vel = dirToScene(Math.atan2(p.vy, p.vx)).map((v) => v * p.speed);
          // (the carry-out fake is run like he has it)
          const roll = state === "roll" ? { dom: (-d.teamF[1] * vel[0] + d.teamF[0] * vel[1]) < 0, downYaw: Math.atan2(d.teamF[1], d.teamF[0]) } : null;
          const lb = d.loco.body({ root, vel, face, dt: DT, feet: d.feet, cutting: p.cutting, style, carrier: d.off && (p.hasBall || state === "carryOut") && state !== "roll",
            roll, low: LOW_BASE[d.key] || null, since: t - (d.snapAt ?? 0),
            dropOpen: DROP_OPENERS.test(d.key),
            dbCover: d.key === "DB" && /^(zoneDrop|flatSink)$/.test(state) ? { qbYaw: byId.QB ? (() => { const q = toScene(byId.QB.x, byId.QB.y); return Math.atan2(q[1] - root[1], q[0] - root[0]); })() : null } : null,
            breakdown: BREAKERS.test(d.key) ? (d.bd = breakdownOf(p, fr, carrier)) : state === "climb" && PASS_SETTERS.test(d.key) ? climbOf(d, p, fr, t) : null,
            lunge: state === "climb" ? d.lunge || 0 : 0,
            releaseT: (d.key === "WR" || d.key === "TE" || (d.key === "RB" && state === "route")) && /^(release|route)/.test(state) && t - (d.snapAt ?? 0) < 1.2 ? t - (d.snapAt ?? 0) : null,
            engageAt: d.key === "LB" ? engagedSpot(p, fr) : null,
            // the LB's read (film mxqn7qztv2da @ 0–2.05 s), a hitch / curl's sit (mxqmn31adnft @ 2.65–3.72 s), the swing
            // back running tall with his eyes on the QB (mxqmnjt92gx9 @ 2.27–3.62 s), and a carrier breaking a tackle
            read: d.key === "LB" ? t - (d.snapAt ?? 0) : null,
            sit: /^route:(hitch|hitch6|curl)$/.test(state),
            wait: /^route:(tunnel|hbScreen)$/.test(state) && t - (d.snapAt ?? 0) > 0.6, // set and waiting on the screen (mxqnn0g3feeh)
            lookAt: d.key === "RB" && state === "route" && byId.QB && t - (d.snapAt ?? 0) > 1.4 ? { at: toScene(byId.QB.x, byId.QB.y), w: clamp((t - (d.snapAt ?? 0) - 1.4) / 0.5, 0, 1) } : null,
            broken: carrier === d.id ? this.brokenFor(d, p, t, ctx.events) : null });
          J = lb.J; mocapLegs = !!lb.mocap;
          d.cur = null; d.prev = null; d.lastState = state;
          this.source(d, "loco");
          const since = t - d.snapAt;
          if (stance && since < SNAP_BLEND) { const w = 1 - since / SNAP_BLEND; const Jn = J; J = resolveLimbs(J.map((q, n) => lerp3(q, stance[n], w)), Jn); }
          using.push({ clip: null, source: "procedural", state, mirror: false, mode: d.loco.mode });
        } else {
        // ---- 2. the clip for what he's doing (placed at the sim's spot / facing), blended on changes
        this.source(d, "clip");
        const s = sample(d.cur.clip, d.cur.ct);
        J = place(s, root, d.teamF, d.cur.mode, d.cur.mirror, face);
        if (d.prev && d.fadeT > 0) {
          const Jp = place(sample(d.prev.clip, d.prev.ct), root, d.teamF, d.prev.mode, d.prev.mirror, face);
          const w = d.fadeT / FADE;
          J = J.map((q, n) => lerp3(q, Jp[n], w));
          d.prev.ct = Math.min(d.prev.clip.dur, d.prev.ct + DT);
          d.fadeT -= DT;
        }
        // out of the stance into the clip
        const since = t - d.snapAt;
        if (stance && since < SNAP_BLEND) { const w = 1 - since / SNAP_BLEND; const Jn = J; J = resolveLimbs(J.map((q, n) => lerp3(q, stance[n], w)), Jn); }
        const rate = d.cur.mode === "follow" && p.speed > 1.2 && s.spd > 1.2 ? Math.max(0.6, Math.min(1.7, p.speed / s.spd)) : 1;
        d.cur.ct = Math.min(d.cur.clip.dur, d.cur.ct + DT * rate);
        using.push({ clip: d.cur.clip.id, source: d.cur.source, state, mirror: d.cur.mirror });
        const uk = `${d.key}|${state}`;
        if (!this.usage.has(uk)) this.usage.set(uk, { key: d.key, state, secs: 0, sources: {}, clips: new Set(), players: new Set() });
        const u = this.usage.get(uk);
        u.secs += DT; u.sources[d.cur.source] = (u.sources[d.cur.source] || 0) + DT; u.clips.add(d.cur.clip.id); u.players.add(d.id);
        }
      }
      // switching between a clip, the run and the QB body: blend from his last pose (relative to where he is)
      if (d.xf && d.xf.T > 0 && d.src !== "stance") {
        const w = d.xf.T / XFADE;
        const Jn = J;
        J = J.map((q, n) => lerp3(q, [root[0] + d.xf.rel[n][0], root[1] + d.xf.rel[n][1], d.xf.rel[n][2]], w));
        // blending two different bodies can fold a limb: re-solve them with the new pose's bone lengths
        resolveLimbs(J, Jn);
        d.xf.T -= DT;
      }
      d.lastRel = J.map((q) => [q[0] - root[0], q[1] - root[1], q[2]]);
      // ---- 3. legs move him: planted feet hold, steps keep up with the sim
      const vel = dirToScene(Math.atan2(p.vy, p.vx)).map((v) => v * p.speed);
      // (the motion-capture run plants its own feet — its stride matches his speed — unless it's blending out)
      if (!(mocapLegs && !(d.xf && d.xf.T > 0))) J = stepFeet(J, d.feet, t < 0 ? [0, 0] : vel, DT, { free: /tackle|tackled/.test(state) });
      // ---- 4. hands
      const over = J.map((q) => q.slice());
      let want = 0, myBall = null, ballOf = null; // ballOf: the ball's spot from the (eased) hands
      let hb = null; // which overlay drew the arms (for the motion check: using[].hands)
      if (t >= 0 && d.src === "passSet" && d.pj) {
        // the lineman body's own hands for its job
        const tgt = d.ps.hands(J, { t, man: d.pj.man, man2: d.pj.man2, job: d.pj.job });
        d.hands = d.hands ? [lerp3(d.hands[0], tgt[0], 0.35), lerp3(d.hands[1], tgt[1], 0.35)] : tgt;
        // inside hands: elbows down and in, not flared (the scan's wide hands keep the default)
        const { L: Lb } = bodyFrame(J);
        const inE = d.pj.job === "scan" ? null : (s) => add3([0, 0, 0], Lb.map((v) => v * (s === "l" ? -0.5 : 0.5)));
        setArm(over, "l", d.hands[0], inE && inE("l")); setArm(over, "r", d.hands[1], inE && inE("r"));
        want = 1; hb = "passSet";
      } else if (t >= 0 && BLOCK_STATES[d.key] && BLOCK_STATES[d.key].test(state) && !(d.key === "RB" && carrier === d.id)) {
        const opp = fr.players.filter((q) => q.team !== p.team);
        const engagedId = p.engagedWith || (p.blockers && p.blockers[0]) || null;
        const eng = engagedId ? opp.find((q) => q.id === engagedId) : null;
        const { F } = bodyFrame(J);
        let threat = null, td = Infinity;
        opp.forEach((q) => { const r = toScene(q.x, q.y); const dd = [r[0] - root[0], r[1] - root[1]]; const dist = Math.hypot(dd[0], dd[1]); if (dist < td && (dd[0] * F[0] + dd[1] * F[1]) > -0.2) { td = dist; threat = [r[0], r[1], 0]; } });
        let tgt = blockHands(J, { threat, threatDist: td, engagedAt: eng ? [...toScene(eng.x, eng.y), 0] : null });
        // a whiff on the climb: both hands reach out after the man who slipped him
        if (state === "climb" && d.lunge > 0.02 && d.whiffAim) {
          const { sho } = bodyFrame(J);
          const v = [d.whiffAim[0] - sho[0], d.whiffAim[1] - sho[1]]; const l = Math.hypot(v[0], v[1]) || 1;
          const reach = [sho[0] + (v[0] / l) * 0.62, sho[1] + (v[1] / l) * 0.62, sho[2] - 0.15];
          tgt = tgt.map((h) => lerp3(h, reach, d.lunge));
        }
        d.hands = d.hands ? [lerp3(d.hands[0], tgt[0], 0.35), lerp3(d.hands[1], tgt[1], 0.35)] : tgt;
        setArm(over, "l", d.hands[0]); setArm(over, "r", d.hands[1]);
        want = 1; hb = "block";
      } else if (t >= 0 && d.key === "LB" && !(carrier === d.id) && d.src !== "tackle") {
        // a linebacker taking on a blocker (user 2026-12-16, film mxp00frsrbbd): hands fire to the blocker's chest
        // as he closes, then stay inside on it while they're engaged
        const engagedId = p.engagedWith || (p.blockers && p.blockers[0]) || null;
        const opp = fr.players.filter((q) => q.team !== p.team && q.id !== carrier);
        const eng = engagedId ? opp.find((q) => q.id === engagedId) : null;
        let threat = null, td = Infinity;
        if (!eng) opp.forEach((q) => { if (q.engagedWith && q.engagedWith !== p.id) return; const dd = Math.hypot(q.x - p.x, q.y - p.y); const toMe = ((q.vx || 0) * (p.x - q.x) + (q.vy || 0) * (p.y - q.y)) / (dd || 1); if (dd < 2.2 && toMe > 1 && dd < td) { td = dd; threat = [...toScene(q.x, q.y), 0]; } });
        if (eng || threat) {
          const tgt = blockHands(J, { threat, threatDist: td, engagedAt: eng ? [...toScene(eng.x, eng.y), 0] : null });
          d.hands = d.hands ? [lerp3(d.hands[0], tgt[0], 0.35), lerp3(d.hands[1], tgt[1], 0.35)] : tgt;
          setArm(over, "l", d.hands[0]); setArm(over, "r", d.hands[1]);
          want = 1; hb = "lbBlock";
        } else if (t - (d.snapAt ?? 0) < 2.6 && p.speed < 1.6 && state !== "tackle") {
          const { F, L, hip } = bodyFrame(J);
          const tg = (sg) => add3(add3([hip[0], hip[1], hip[2] - 0.06], F.map((v) => v * 0.3)), L.map((v) => v * 0.19 * sg));
          setArm(over, "l", tg(1)); setArm(over, "r", tg(-1));
          d.hands = null; want = 1; hb = "lbRead";
        } else d.hands = null;
      } else d.hands = null;
      // breaking down on the carrier: hands up and ready in front of the chest
      if (d.bd && d.bd.w > 0.3 && want === 0 && carrier !== d.id && BREAKERS.test(d.key) && d.src !== "tackle") {
        const tgt = blockHands(J, {});
        setArm(over, "l", tgt[0]); setArm(over, "r", tgt[1]);
        want = 1; hb = "breakdown";
      }
      if (d.key === "RB" && state === "mesh" && carrier !== d.id && d.meshSide) {
        // pocket open coming to the mesh; once the QB's ball is in his belly, the top arm comes down over it
        d.pocket = meshArms(over, d.meshSide, this.qbSeat > 0.5 && carrier === "QB" ? "ride" : "open");
        want = 1;
      }
      if (d.key === "RB" && state === "fake" && d.meshSide) {
        // the QB pulled it: he carries out the fake, arms closed on a ball he doesn't have
        if (d.fakeFrom == null) d.fakeFrom = t;
        if (t - d.fakeFrom < 0.8) { meshArms(over, d.meshSide, "clamp"); want = 1; }
      }
      if (d.src === "passer" && t >= 0) {
        const [bx, by] = toScene(fr.ball.x, fr.ball.y);
        myBall = d.passer.arms(over, { t, exchangeT, hasBall: carrier === "QB", simBall: [bx, by, Math.max(0.1, fr.ball.z || 0)] });
        want = 1;
      }
      if (d.key === "QB" && t >= 0 && state === "mesh") {
        // snap, then the ball at his belt; the ride itself (the ball in the back's belly) is put on after every
        // body is built — it needs the back's pocket (see below)
        qbHands(over, t < exchangeT ? "snap" : "hold");
        if (carrier === "QB" && t >= exchangeT) ballOf = (A) => lerp3(A[9], A[10], 0.5); // between his hands
        want = 1;
      }
      // rolling out: both hands on it — up by his back shoulder to his throwing side, at the chest to his off side
      if (d.key === "QB" && state === "roll" && carrier === "QB") {
        const { F, L, sho } = bodyFrame(over);
        const dom = d.loco && d.loco.lastRoll != null ? d.loco.lastRoll : true;
        const c = add3(add3([sho[0], sho[1], sho[2] - (dom ? 0.12 : 0.33)], F.map((v) => v * (dom ? 0.18 : 0.24))), L.map((v) => v * (dom ? -0.09 : 0)));
        setArm(over, "l", add3(c, L.map((v) => v * 0.07))); setArm(over, "r", add3(c, L.map((v) => v * -0.07)));
        ballOf = () => c;
        want = 1;
      }
      // catching: both hands out to the ball as it comes
      if (state === "catch" && carrier !== d.id && fr.ball.state === "air") {
        const [bx, by] = toScene(fr.ball.x, fr.ball.y);
        catchHands(over, [bx, by, Math.max(0.6, fr.ball.z || 1.2)]);
        want = 1; hb = "catch";
      }
      // ball carriers: both arms close on it for a beat, then it's tucked on the sideline arm
      if (d.src === "tackle") {
        // the tackle's own arms (wrapped, reaching, breaking the fall); the carrier's ball held into his chest
        if (tko && tko.ball && carrier === d.id) myBall = tko.ball;
      } else if (carrier === d.id && d.id !== "QB") {
        if (d.carryFrom == null) d.carryFrom = t;
        if (!d.tuckSide) { const { L } = bodyFrame(J); d.tuckSide = (root[1] - W / 2) * L[1] > 0 ? "l" : "r"; }
        if (t - d.carryFrom < 0.25) myBall = meshArms(over, d.tuckSide === "l" ? "r" : "l", true);
        else { tuckArm(over, d.tuckSide); const sd = d.tuckSide; ballOf = (A) => tuckBall(A, sd); }
        // breaking a tackle: the free arm stiff-arms the man (or, a dive at his legs, goes down for balance)
        if (d.brk && d.brk.w > 0.25) {
          const fs2 = d.tuckSide === "l" ? "r" : "l";
          const { F, L, sho } = bodyFrame(over);
          const td = Math.hypot(d.brk.toD[0], d.brk.toD[1]) || 1;
          const tgt = d.brk.dive
            ? add3(add3([sho[0], sho[1], 0.35], F.map((v) => v * 0.45)), L.map((v) => v * (fs2 === "l" ? 0.3 : -0.3)))
            : [sho[0] + (d.brk.toD[0] / td) * 0.6, sho[1] + (d.brk.toD[1] / td) * 0.6, sho[2] + 0.02];
          setArm(over, fs2, lerp3(over[fs2 === "l" ? 9 : 10], tgt, clamp((d.brk.w - 0.25) / 0.35, 0, 1)));
        }
        want = 1;
      } else if (d.key === "QB" && (state === "qbRun" || state === "carryOut" || (carrier === "QB" && state === "tackled"))) {
        // the keep / a scramble, or the carry-out fake: run like he has it — both arms close on it at his belly for
        // a beat (as if he pulled it), then it's tucked on the sideline arm
        if (!d.tuckSide) { const { L } = bodyFrame(J); d.tuckSide = (root[1] - W / 2) * L[1] > 0 ? "l" : "r"; }
        if (d.qbCarryFrom == null) d.qbCarryFrom = t;
        if (t - d.qbCarryFrom < 0.3) { const b = meshArms(over, d.tuckSide === "l" ? "r" : "l", true); if (carrier === "QB") myBall = b; }
        else {
          tuckArm(over, d.tuckSide);
          if (carrier === "QB") { const sd = d.tuckSide; ballOf = (A) => tuckBall(A, sd); }
        }
        want = 1;
      }
      // a change of what the hands are doing (snap → hold, pocket open → ride → clamp → tuck) eases over instead of
      // jumping; the passer's throw is fast on purpose and keeps its own timing
      if (want && !hb) hb = d.src === "passer" ? "passer" : carrier === d.id ? "carry" : state;
      if (using.length) using[using.length - 1].hands = want ? hb : d.armW > 0 ? "fading" : null;
      if (want && d.src !== "passer") smoothArms(d, over); else d.armSm = null;
      if (ballOf) myBall = ballOf(over);
      if (d.key === "QB" && myBall && d.src !== "passer") d.hold = myBall; // where the ride starts from / comes back to
      d.armW = Math.max(0, Math.min(1, d.armW + (want ? 1 : -1) * DT / 0.12));
      J = blendArms(J, over, d.armW);
      if (!myBall && carrier === d.id && t >= 0) myBall = lerp3(J[9], J[10], 0.5);
      if (myBall) ball = myBall;
      // ---- 5. the head: steady on the shoulders, eyes where the sim has them (his gaze, else his facing) — the
      // QB on the read man, the back on his first gap — turning at a human rate
      let look = null;
      if (t >= 0 && d.src !== "stance") {
        // (the back on a swing, past ~1.4 s: eyes back on the QB for the ball — film mxqmnjt92gx9)
        const swingEyes = d.key === "RB" && state === "route" && byId.QB && t - (d.snapAt ?? 0) > 1.4 ? toScene(byId.QB.x, byId.QB.y) : null;
        const wd = swingEyes ? [swingEyes[0] - root[0], swingEyes[1] - root[1]] : d.src === "passSet" && d.ps && d.ps.look ? d.ps.look : dirToScene(p.gaze ?? p.facing), wy = Math.atan2(wd[1], wd[0]);
        if (d.headYaw == null) { const { F } = bodyFrame(J); d.headYaw = Math.atan2(F[1], F[0]); }
        d.headYaw += clamp(angWrap(wy - d.headYaw), -HEAD_RATE * DT, HEAD_RATE * DT);
        look = [Math.cos(d.headYaw), Math.sin(d.headYaw)];
      } else d.headYaw = null;
      poses.push(d.src === "tackle" ? J : fixHead(J, look));
    });
    // ---- 6. the ride (zone read): the QB seats the ball in the back's belly as he gets there and rides it with
    // him — his hands on it, the ball in the pocket — until the give (he lets go) or the pull (it comes back out
    // to him, then the tuck)
    const qi = this.drv.findIndex((x) => x.id === "QB"), ri = this.drv.findIndex((x) => x.id === "RB");
    if (qi >= 0 && ri >= 0 && t >= 0) {
      const dq = this.drv[qi], dr = this.drv[ri];
      const qp = fr.players[qi], rp = fr.players[ri];
      const qs = states[dq.id], rs = states[dr.id];
      const gap = Math.hypot(qp.x - rp.x, qp.y - rp.y);
      const riding = carrier === "QB" && qs === "mesh" && rs === "mesh" && t > exchangeT + 0.1 && dr.pocket && gap < 1.2;
      const s0 = this.qbSeat || 0;
      this.qbSeat = riding ? Math.min(1, s0 + DT / SEAT_IN) : Math.max(0, s0 - DT / SEAT_OUT);
      const seat = this.qbSeat * this.qbSeat * (3 - 2 * this.qbSeat);
      if (seat > 0 && dr.pocket && dq.hold && dq.src !== "passer") {
        const Jq = poses[qi].map((q) => q.slice());
        const at = lerp3(dq.hold, dr.pocket, seat);
        const { L } = bodyFrame(Jq);
        // one hand over the ball, one under it (from the side), easing in from wherever his hands were
        const w = seat;
        setArm(Jq, "l", lerp3(Jq[9], add3(at, [L[0] * 0.06, L[1] * 0.06, 0.05]), w));
        setArm(Jq, "r", lerp3(Jq[10], add3(at, [-L[0] * 0.06, -L[1] * 0.06, -0.05]), w));
        poses[qi] = Jq;
        if (carrier === "QB") ball = at;
      }
    } else this.qbSeat = 0;
    if (!ball) {
      const b = fr.ball;
      if (t < 0 || b.state === "dead") {
        // on the ground under the center's hand before the snap
        const ci = this.drv.findIndex((d) => d.id === "C");
        ball = ci >= 0 ? [poses[ci][10][0], poses[ci][10][1], 0.12] : [...toScene(b.x, b.y), 0.12];
      } else { const [x, y] = toScene(b.x, b.y); ball = [x, y, Math.max(0.1, b.z || 0)]; }
    }
    return { poses, using, ball };
  }

  // the lineman body's job for him now, or null (he's on another body). Pullers and anyone getting out in space
  // run on the running body (hysteresis so a man at the edge of it doesn't flicker)
  trench(d, p, fr, state) {
    if (!PASS_SETTERS.test(d.key) && d.key !== "DL" && d.key !== "EDGE") return null;
    if (PASS_SETTERS.test(d.key) && (state === "passSet" || state === "passProEngaged")) return passJob(p, fr);
    if (PASS_SETTERS.test(d.key) && (state === "zoneStep" || state === "driveBlock")) {
      const engaged = !!p.engagedWith;
      d.pulling = !engaged && p.speed > (d.pulling ? 2.6 : 3.4);
      return d.pulling ? null : trenchJob(p, fr, d.key, state);
    }
    if ((d.key === "DL" || d.key === "EDGE") && (state === "rushEngaged" || state === "runFit")) return trenchJob(p, fr, d.key, state);
    return null;
  }

  // which body is drawing him; on a change (not out of the stance — that's SNAP_BLEND) blend from his last pose
  // The tackle body (tackle.js) for a man in a tackle / tackled / tackleMiss state, or null before the contact
  tackleRig(d, p, fr, state, t, events, root) {
    const miss = state === "tackleMiss";
    const ev = miss ? events.filter((x) => x.type === "missedTackle" && x.by === d.id && t >= x.t - 1e-6).pop() : events.find((x) => x.type === "tackle");
    if (!ev || t < ev.t - 1e-6) return null;
    const key = `${ev.type}|${ev.t.toFixed(3)}|${ev.by}`;
    let plan = this.tkPlans.get(key);
    if (!plan) {
      const info = (id) => {
        const dd = this.drv.find((x) => x.id === id), q = fr.players.find((x) => x.id === id);
        if (!dd || !q) return null;
        // velocity just before the contact (the frame of the whistle can have it zeroed), and his fastest in the last second
        const hist = dd.vh.filter((h) => h.t <= ev.t + 1e-6);
        const last = hist.length > 1 ? hist[hist.length - 2] : hist[hist.length - 1] || { v: [0, 0], s: 0 };
        const peak = hist.filter((h) => h.t > ev.t - 1).reduce((m, h) => Math.max(m, h.s), 0);
        return { id, key: dd.key, body: dd.body, pos: toScene(q.x, q.y), vel: last.v, peak, face: dirToScene(q.facing) };
      };
      const D = info(ev.by), C = info(ev.carrier);
      if (!D || !C) return null;
      plan = miss ? planMiss(ev, D, C, hash(key)) : planTackle(ev, D, C, hash(key));
      this.tkPlans.set(key, plan);
    }
    const u = t - ev.t;
    if (miss) return plan.root ? plan.pose(u, root, d.missYaw ?? (d.missYaw = Math.atan2(dirToScene(p.facing)[1], dirToScene(p.facing)[0]))) : plan.pose(u);
    d.missYaw = null;
    return plan.pose(ev.by === d.id ? "tackler" : "carrier", u);
  }

  // a carrier breaking a tackle (a miss on him in the last ~0.5 s): how much, from which side, a dive at his legs or not
  brokenFor(d, p, t, events) {
    const m = events.filter((x) => x.type === "missedTackle" && x.carrier === d.id && t >= x.t - 0.08 && t <= x.t + 0.55).pop();
    if (!m) { d.brk = null; return null; }
    const w = brokenEnv(t - m.t, m.dive);
    if (!d.brk || d.brk.t !== m.t) {
      const by = this.drv.find((x) => x.id === m.by);
      const h = d.vh.length ? d.vh[d.vh.length - 1].v : [1, 0];
      const me = toScene(m.x, m.y);
      const dp = by && by.lastRoot ? by.lastRoot : me;
      const toD = [dp[0] - me[0], dp[1] - me[1]];
      d.brk = { t: m.t, side: Math.sign(h[0] * toD[1] - h[1] * toD[0]) || 1, toD, dive: !!m.dive };
    }
    d.brk.w = w;
    return { w, side: d.brk.side, dive: d.brk.dive, toD: d.brk.toD };
  }

  source(d, src) {
    if (d.src && d.src !== src && d.src !== "stance" && d.lastRel) d.xf = { rel: d.lastRel, T: XFADE };
    d.src = src;
  }

  usageList() { return [...this.usage.values()].map((u) => ({ ...u, clips: [...u.clips], players: [...u.players] })); }
}

// ------------------------------------------------------------------------------------------- a whole rep
export function poseRep(rep, states, lib) {
  const N = rep.frames.length;
  const A = new Animator(lib, { first: rep.frames[0], seed: rep.seed, ballX0: rep.ballX0, bodies: rep.bodies });
  const ids = rep.frames[0].players.map((p) => p.id);
  const poses = ids.map(() => new Array(N)), using = ids.map(() => new Array(N)), balls = new Array(N);
  const throwE = rep.events.find((x) => x.type === "throw");
  rep.frames.forEach((fr, fi) => {
    const st = {}; ids.forEach((id) => { st[id] = states[id][fi]; });
    const r = A.frame(fr, st, { t: fr.t, clock: fi * DT, events: rep.events, toKey: throwE ? Math.max(0, throwE.t - fr.t) : 0.3 });
    r.poses.forEach((J, pi) => { poses[pi][fi] = J; using[pi][fi] = r.using[pi]; });
    balls[fi] = r.ball;
  });
  return { ids, poses, using, balls, usage: A.usageList() };
}

export function ballAt(rep, posed, fi) { return posed.balls[fi]; }

export function buildRep(opts, lib) {
  const rep = recordPlay(opts);
  const states = labelStates(rep);
  const posed = poseRep(rep, states, lib);
  return { rep, states, posed };
}
