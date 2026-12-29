// src/sim/drills/kit.js — the shared pieces every position game is built from (src/sim/drills/games/*.js,
// positionDrills.js). Everything that moves is the Football Sim: createPlayer bodies with their ratings → traits,
// integrate() (movement.js) every step — so movement and model work in the sim shows up in the games, and
// mechanics tuned in the games can go back into the sim.
//
// Coordinates are the sim's: yards, x across (0–53.3, CX the middle), y down the field (LOS = 60), the offense
// going UP (+y). Angles are sim radians, atan2(dy, dx).
import { createPlayer, physOf } from "../player.js";
import { traitsFor } from "../dynasty/traits.js";
import { LOS, CX } from "../field.js";

export { LOS, CX, physOf };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const angTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
export const UP = Math.PI / 2, DOWN = -Math.PI / 2;
export const speedOf = (p) => Math.hypot(p.vx || 0, p.vy || 0);

// A small seeded RNG (mulberry32): () → 0…1.
export function rngOf(seed) {
  let a = seed >>> 0 || 1;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// The user's sim body from his ratings (0–100) and weight.
export function prospectTraits(prospect, position) {
  return traitsFor({ pos: prospect.pos, ratings: prospect.ratings || {}, weight: prospect.weight }, { position, assignment: {} });
}
// A player: the prospect's traits, or a CPU body scaled by `level` (1 = an average starter).
// spec: { position (sim position: QB RB WR TE OL DE DT MLB OLB CB FS SS), id, role, team "O"|"D", x, y, facing }
export function makePlayer(spec, traits, level = 1) {
  const p = createPlayer(spec);
  if (traits) { p.traits = { ...p.traits, ...traits }; p.ratings = { ...p.ratings, ...traits }; }
  else if (level !== 1) ["speed", "accel", "agility", "strength", "block", "shed", "tackling", "reaction"].forEach((k) => { if (p.traits[k] != null) p.traits[k] = p.traits[k] * level; });
  return p;
}
// Run at a spot (frac of top speed, easing in near it); face: where he looks (null = where he runs).
export function seek(p, target, frac = 1, face = null) {
  const ph = physOf(p);
  const d = dist(p, target);
  if (d < 0.15) { p.desired = { dir: null, speed: 0, face: face ?? p.facing }; return; }
  p.desired = { dir: angTo(p, target), speed: ph.top * frac * clamp(d / 1.2, 0.35, 1), face };
}
export function hold(p, face = null) { p.desired = { dir: null, speed: 0, face: face ?? p.facing }; }
// A trait with a default (traits are ~0.6–1.4, 1 = an average starter): speed accel agility strength block shed tackling hands reaction recognition vision.
export const tr = (p, k, d = 1) => (p?.traits?.[k] ?? d);

// Routes: waypoints relative to the receiver's spot (dx > 0 = toward HIS sideline, dy = yards past the LOS).
export const ROUTES = {
  go: [[0, 6], [0.4, 22]], slant: [[0, 3], [-5, 9], [-9, 13]], out: [[0, 9], [5, 9.5], [10, 9]], curl: [[0, 11], [-0.6, 9.5]],
  post: [[0, 10], [-6, 22]], corner: [[0, 10], [6, 20]], hitch: [[0, 6], [0, 5]], dig: [[0, 11], [-10, 12]],
  quickOut: [[0, 5], [5, 5.3], [9, 5]], stick: [[0, 6], [-0.5, 5.2]], drag: [[0, 2], [-12, 4], [-22, 4.5]], seam: [[0, 8], [-1, 24]],
  fade: [[0, 6], [1.5, 24]], dblMove: [[0, 6], [3, 8], [3.5, 10], [1, 24]],
};
export const SHORT_ROUTES = ["slant", "quickOut", "stick", "hitch", "drag", "curl"];
export const DEEP_ROUTES = ["go", "post", "corner", "fade", "seam", "dblMove"];
// A route's waypoints on the field for a receiver lined up at x (his sideline is the near one).
export function routePoints(name, x) {
  const side = x < CX ? -1 : 1;
  return ROUTES[name].map(([dx, dy]) => ({ x: clamp(x + dx * side, 1, 52.3), y: LOS + dy }));
}
// Follow waypoints (p.route, p.wpi).
export function runRoute(p, frac = 1) {
  while (p.wpi < p.route.length - 1 && dist(p, p.route[p.wpi]) < 0.9) p.wpi++;
  seek(p, p.route[p.wpi], frac);
}

// The window a timed press counts in.
export const within = (t, at, win) => at != null && Math.abs(t - at) <= win;
