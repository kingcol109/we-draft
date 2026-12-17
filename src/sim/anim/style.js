// src/sim/anim/style.js — how a player's ratings and body show in the way he moves (user, 2026-12-15: "the
// animations will be tuned so different speed or agility ratings get different ones"). Two men at the same speed
// shouldn't look the same: a 4.3 corner at 6 yd/s floats, a linebacker at 6 yd/s is near his top and straining.
//
//   effort     how close he is to HIS top speed (the sim's physOf top), not raw speed: lean, arm drive, and
//              stride — a fast man takes long easy strides at a speed where a slow man is pumping
//   agility    the agility rating: how low and how quickly he sinks into a plant, choppier steps into a break,
//              a sharper hip turn and more lean into the turn; a stiff man rounds it, upright and slower to sink
//   size       height → stride length; weight → heavier steps (less bounce, wider base)
//   signature  a small fixed difference per player (from his id): stride, arm carry, bounce, base width — so
//              two corners with the same ratings still aren't clones
//
// Style is looks only: the ratings already decide what happens in the sim (movement.js); this only reads them.
// Every number is in STYLE so the Animation Tester's sliders can tune it animation-wide (tuning.js).

export const STYLE = {
  effort: {
    lean: 0.1,         // yd more forward lean at full effort
    armBase: 0.5,      // arm swing at no effort … armBase + arms at full effort
    arms: 0.65,
    easyStride: 0.22,  // stride longer when he's cruising well under his top (×(1 - effort))
  },
  agility: {
    plant: 1.6,        // plant sink × (1 + plant·(agility − 1))
    quick: 1.5,        // how fast his posture follows (sink, rise) × (1 + quick·(agility − 1))
    turnLean: 1.4,     // lean into a turn × (1 + turnLean·(agility − 1))
    hipTurn: 1.2,      // hip / shoulder turn rate × (1 + hipTurn·(agility − 1))
    chop: 0.35,        // steps up to this much shorter while braking into a break (agile men chop, stiff don't)
  },
  size: {
    refHeight: 73,     // inches: the man the base numbers describe
    refWeight: 215,    // lb
    stride: 1.0,       // stride × (height / ref) ^ stride
    bounce: 0.8,       // bounce × (ref / weight) ^ bounce
    width: 0.45,       // base width × (weight / ref) ^ width
    speedStride: 0.5,  // stride × (1 + speedStride·(speed rating − 1))
  },
  signature: {
    stride: 0.05,      // ± share, per player
    arms: 0.14,
    bounce: 0.3,
    width: 0.15,
    elbows: 0.05,      // yd: hands carried wider / tighter
  },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash01 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10007) / 10007; };
const sig = (id, k) => hash01(`${id}|${k}`) * 2 - 1;

// The inputs, from a live engine / player (kept with a take, so a replay has them): speed / accel / agility
// ratings, height / weight, his top speed (yd/s).
export const TOP_SPEED = 8.8; // config.js TUNING.move.topSpeed (1.0 speed rating)
export function bodyInputs(p) {
  const t = p.traits || {}, b = p.body || {};
  return {
    speed: t.speed ?? 1, accel: t.accel ?? 1, agility: t.agility ?? 1,
    height: b.height ?? STYLE.size.refHeight, weight: b.weight ?? STYLE.size.refWeight,
  };
}
export const bodiesOf = (e) => {
  const out = {};
  e.players.forEach((p) => { out[p.id] = bodyInputs(p); });
  return out;
};

// → the multipliers the run (locomotion.js) and the feet (procedural.stepFeet) read. Recomputed on every call
// (cheap), so a slider change shows on the next frame.
export function styleOf(id, inp) {
  const S = STYLE, i = inp || {};
  const speedR = i.speed ?? 1, ag = i.agility ?? 1;
  const h = i.height ?? S.size.refHeight, w = i.weight ?? S.size.refWeight;
  const sid = String(id || "");
  return {
    top: TOP_SPEED * speedR,
    stride: Math.pow(h / S.size.refHeight, S.size.stride) * (1 + S.size.speedStride * (speedR - 1)) * (1 + S.signature.stride * sig(sid, "stride")),
    bounce: Math.pow(S.size.refWeight / w, S.size.bounce) * (1 + S.signature.bounce * sig(sid, "bounce")),
    width: Math.pow(w / S.size.refWeight, S.size.width) * (1 + S.signature.width * sig(sid, "width")),
    arms: 1 + S.signature.arms * sig(sid, "arms"),
    elbows: S.signature.elbows * sig(sid, "elbows"),
    plant: clamp(1 + S.agility.plant * (ag - 1), 0.3, 2),
    quick: clamp(1 + S.agility.quick * (ag - 1), 0.4, 2),
    turnLean: clamp(1 + S.agility.turnLean * (ag - 1), 0.3, 2),
    turnRate: clamp(1 + S.agility.hipTurn * (ag - 1), 0.4, 2),
    chop: clamp(S.agility.chop * (1 + 2 * (ag - 1)), 0, 0.7),
  };
}
export const NEUTRAL = styleOf("", {});

// how hard he's going: his speed against his own top (0 … ~1)
export const effortOf = (speed, st) => clamp(speed / ((st && st.top) || TOP_SPEED), 0, 1.1);
