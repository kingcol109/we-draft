// src/sim/frame.js
// ── What a renderer gets: one plain-data snapshot of the play, every step.
//
// The 2D canvas (render.js) draws the world — field, players, ball, labels,
// the vision mask, popups, the result — from this and nothing else; a 3D
// view (or a replay, or a video export) reads the same object, so the
// engine never knows who's drawing. render.js's coaching overlays (play
// art, debug, Learn demos, the throw aim) still read the engine: they're
// 2D tools about assignments, not the world.
//
// Physical moments (a catch, a tackle, a block engaged or shed…) are in
// frame.timeline — the engine's per-play list (engine.emit; the TIMELINE
// comment below lists every kind) — so an animation can fire on them.
//
// Conventions (the sim's own — nothing is converted):
//   units      yards and seconds; speeds yd/s, accelerations yd/s²
//   x          across the field: 0 = the offense's left sideline … FIELD.width (53.3)
//   y          along it: 0 = the back of the offense's own end zone,
//              y up = downfield for the offense (LOS is the line of scrimmage)
//   z          height off the ground (the ball; a player's bodyHeight)
//   angles     radians, 0 = +x, counter-clockwise (π/2 = straight downfield)
//   t          seconds since the engine started; sinceSnap since the snap
//
// FRAME_VERSION goes up when a field changes meaning, so a saved replay
// knows what it holds. ──

import { TUNING } from "./config.js";
import { LOS } from "./field.js";
import { occluderHeight, isLow } from "./systems/perception.js";

export const FRAME_VERSION = 1;

// TIMELINE — every kind engine.emit writes (t: seconds since the snap; ids
// are player ids; x/y/z where it happened):
//   snap        { by }                              the center snaps it
//   exchange    { to }                              the QB has the snap
//   handoff     { from, to, x, y }
//   keep        { by, why }                         the QB keeps it (pulled the read / no mesh)
//   pitch       { from, to, x, y, speed }
//   throw       { by, intended, x, y, z, vx, vy, vz, speed, angle, kind }
//   catch       { by, x, y, z, side, contested, defender }   side: the ball's arrival
//               relative to his chest (radians, 0 = straight on, + = his left)
//   interception{ by, x, y, z, side }
//   incomplete  { why, by, x, y, z }                why: drop:* | brokenUp | batted |
//               neverSaw | ground | out | pitch
//   engage      { blocker, defender, squared }      squared: 1 = chest on, 0 = 90° off
//   release     { blocker, defender, why }          why: beaten | slipped | lost contact | released
//   shed        { defender, blockers, toward }
//   tackle      { by, carrier, x, y, dive, approach, closing, lateral, sack }
//   missedTackle{ by, carrier, x, y, dive, approach, closing, lateral }
//               approach: tackler's chest vs. the line to the carrier (0 = squared up);
//               closing: yd/s toward him; lateral: the carrier's speed across his face
//   cut         { by, side }                        a jump cut (side: 1 = left, −1 = right)
//   burst       { by }
//   scramble    { by }                              QB over the line on a pass play
//   outOfBounds { by, x, y }
//   touchdown   { by, x, y }
//   end         { result }                          the play's over (result: engine.result)

export function buildFrame(engine) {
  const carrierId = engine.ball.carrierId || null;
  return {
    v: FRAME_VERSION,
    t: engine.t,
    sinceSnap: engine.snapAt == null ? 0 : engine.t - engine.snapAt,
    state: engine.state,
    playType: engine.playType,
    seed: engine.seed,
    field: {
      los: LOS,
      lineToGain: engine.lineToGain ?? null,
      // (Dynasty / College: the home team's field — its color and logo.)
      home: engine.config.homeField || null,
    },
    ball: framedBall(engine.ball),
    players: engine.players.map((p) => framedPlayer(p, carrierId, engine.t)),
    controlledId: engine.controlledId(),
    viewerId: engine.viewerId(),
    popups: engine.popups.map((p) => ({ ...p })),
    result: engine.result ? { ...engine.result } : null,
    endAt: engine.endAt,
    timeline: engine.timeline,
  };
}

function framedBall(b) {
  return { x: b.x, y: b.y, z: b.z, vx: b.vx || 0, vy: b.vy || 0, vz: b.vz || 0, state: b.state, carrierId: b.carrierId || null };
}

function framedPlayer(p, carrierId, t) {
  const info = p.info || null;
  return {
    id: p.id,
    team: p.team,
    position: p.position,
    role: p.role,
    // Dynasty: who he is — name, jersey, his team's color.
    jersey: info ? `${info.number}` : null,
    name: info ? { first: info.first, last: info.last } : null,
    color: (info && info.team && info.team.color) || null,
    x: p.x,
    y: p.y,
    vx: p.vx,
    vy: p.vy,
    // Over the last step, everything included (legs, contact, collisions).
    ax: p.ax || 0,
    ay: p.ay || 0,
    speed: Math.hypot(p.vx, p.vy),
    facing: p.facing,
    // Where his head points (null = with his chest).
    gaze: p.gaze ?? null,
    // How tall he stands right now (yd): low in a lineman's stance, a
    // block or pass pro, tall otherwise — perception's own line-of-sight height.
    bodyHeight: occluderHeight(p),
    low: isLow(p),
    // His measurables (body.js): height (in), weight (lb), arm length (in).
    body: { height: p.body.height, weight: p.body.weight, arm: p.body.arm },
    hasBall: p.id === carrierId,
    engagedWith: p.engagedWith || null,
    blockers: [...p.blockers],
    // Seconds of stumble left (a missed tackle, a dive).
    stun: p.stun || 0,
    // A jump cut in the air / landing, a burst under way.
    cutting: !!(p.cut && t < p.cut.land),
    cut: p.cut ? { side: p.cut.side, start: p.cut.start, until: p.cut.until, land: p.cut.land } : null,
    bursting: !!p.bursting,
  };
}

// The body's size in the sim (yd) — what the 2D square is drawn at.
export const BODY = { width: TUNING.body.width, depth: TUNING.body.depth };
