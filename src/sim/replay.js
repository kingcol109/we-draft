// src/sim/replay.js
// ── Replays: a play rebuilt exactly from what went into it.
//
// The engine is deterministic for a seed, so a play is its config, its seed
// and its inputs: the mouse / keys / autopilot as they were at each step
// (only when they change) and every command from outside the loop — snap,
// pull, pitch, a cut or burst, the throw's wind-up and release (with how long
// it was held), and the pre-snap blocking preview (it reads the field). The
// engine records all of it as it runs (engine.rec; the last finished rep's
// is engine.lastRecording once the next one starts). Playing one back is a
// fresh engine stepped through the same inputs: the same frames, the same
// timeline, the same result — at any speed, forward from the start.
//
// A recording is plain JSON (save it, share it, render it in 3D):
//   { v, config, seed, dt, n, log: [entry] }
//   entry  { i, in: { mouse?, keys?, moveAccum?, autopilot? } }   inputs, from step i on
//          { i, cmd, args }                                        a command before step i
//          { i, dt }                                               a step that wasn't dt long
// n: steps recorded. Entries are in the order they happened. ──

import { SimEngine } from "./engine.js";
import { REPLAY_VERSION, clone } from "./recorder.js";

export { REPLAY_VERSION, finishRecording } from "./recorder.js";

// ── Playback. ──
const COMMANDS = {
  snap: (e) => e.snap(),
  pull: (e) => e.pull(),
  pitch: (e) => e.pitch(),
  hardCut: (e, [side]) => e.hardCut(side),
  burst: (e) => e.burst(),
  beginThrow: (e) => e.beginThrow(0),
  release: (e, [hold, spot]) => e.releaseHold(hold, !!spot),
  throwBall: (e, [hold, x, y, spot]) => e.throwBall(hold, x, y, !!spot),
  previewZoneCall: (e) => e.previewZoneCall(),
};

function applyInput(engine, d) {
  if (d.mouse) engine.input.mouse = { ...d.mouse };
  if (d.keys) engine.input.keys = new Set(d.keys);
  if ("moveAccum" in d) engine.input.moveAccum = d.moveAccum == null ? undefined : d.moveAccum;
  if ("autopilot" in d) engine.autopilot = d.autopilot ? JSON.parse(d.autopilot) : null;
}

// A replay you step through (and draw: replay.engine is a real engine —
// renderFrame / engine.frame() work on it as on a live one).
export function createReplay(rec) {
  if (!rec || rec.v !== REPLAY_VERSION) throw new Error(`Not a replay this version can play (v${rec && rec.v})`);
  const engine = new SimEngine(clone(rec.config));
  engine.autoReset = false;
  engine.recording = false; // (a replay doesn't record itself)
  engine.reset(rec.seed);
  let at = 0; // next log entry
  let i = 0; // steps taken
  const log = rec.log;
  const replay = {
    engine,
    get step() { return i; },
    get done() { return i >= rec.n; },
    // One step, with every input and command that came before it.
    advance() {
      if (i >= rec.n) return false;
      let dt = rec.dt;
      while (at < log.length && log[at].i === i) {
        const e = log[at++];
        if (e.in) applyInput(engine, e.in);
        else if (e.cmd) COMMANDS[e.cmd](engine, e.args || []);
        else if (e.dt) dt = e.dt;
      }
      engine.step(dt);
      i += 1;
      return true;
    },
    // Straight to the end (onFrame: each step's frame, if you want them).
    toEnd(onFrame) {
      while (replay.advance()) if (onFrame) onFrame(engine.frame());
      return engine;
    },
  };
  return replay;
}
