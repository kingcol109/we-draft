// src/sim/recorder.js
// ── The recording half of replays (replay.js has the format and playback):
// what engine.js calls as a play runs. No engine import, so the engine can
// use it. ──

import { TUNING } from "./config.js";

export const REPLAY_VERSION = 1;
// A recording stops growing past this many entries (a lab left sitting pre-snap).
const MAX_LOG = 60000;

export const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

// The input as the sim reads it.
function inputNow(engine) {
  const inp = engine.input;
  return {
    mouse: { x: inp.mouse.x, y: inp.mouse.y },
    keys: [...inp.keys].sort(),
    moveAccum: inp.moveAccum ?? null,
    autopilot: engine.autopilot ? JSON.stringify(engine.autopilot) : null,
  };
}

// ── Recording (engine.js calls these). ──
export function startRecording(engine) {
  const rec = { v: REPLAY_VERSION, config: clone(engine.config), seed: engine.seed, dt: TUNING.dt, n: 0, log: [], last: null, truncated: false };
  noteInput(engine, rec);
  return rec;
}

// Whatever input changed since the last entry, as of step rec.n.
export function noteInput(engine, rec) {
  if (rec.truncated) return;
  const now = inputNow(engine);
  const was = rec.last || {};
  const diff = {};
  if (!was.mouse || was.mouse.x !== now.mouse.x || was.mouse.y !== now.mouse.y) diff.mouse = now.mouse;
  if (!was.keys || was.keys.join() !== now.keys.join()) diff.keys = now.keys;
  if (was.moveAccum !== now.moveAccum) diff.moveAccum = now.moveAccum;
  if (was.autopilot !== now.autopilot) diff.autopilot = now.autopilot;
  rec.last = now;
  if (Object.keys(diff).length) push(rec, { i: rec.n, in: diff });
}

export function noteStep(engine, rec, dt) {
  noteInput(engine, rec);
  if (dt !== rec.dt) push(rec, { i: rec.n, dt });
  rec.n += 1;
}

export function noteCommand(engine, rec, cmd, args) {
  noteInput(engine, rec);
  push(rec, { i: rec.n, cmd, args });
}

function push(rec, entry) {
  if (rec.log.length >= MAX_LOG) {
    rec.truncated = true;
    return;
  }
  rec.log.push(entry);
}

// What gets saved: the recording without its working state.
export function finishRecording(rec) {
  if (!rec) return null;
  const { last, ...out } = rec;
  return clone(out);
}
