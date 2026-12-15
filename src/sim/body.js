// src/sim/body.js
// ── A player's body: height (in), weight (lb), arm length (in) — and what
// it does on the field.
//
// Sizes come from the site's combine database (`historical`, ~2,000
// measured prospects, pulled 2026-12-14): each position group's mean and
// spread, and how arm length runs with height (the correlation r — a long
// receiver's arms are long, a lineman's barely follow his height). A sim
// slot with no rostered player (the lab, Learn's demos) is the average man
// at his spot; a dynasty player brings his own height and weight, and his
// arms are read off his height plus a fixed per-player wobble (armFor —
// the same player always has the same arms).
//
// Where it counts (each system reads p.body):
//   catching   reach: radius, how high he can high-point it, the catch point
//              matchup (height + arms against the man on him)
//   blocking   hand-fighting: the longer arms win the first punch, both
//              ways (block and shed); a long blocker gets hands on sooner
//   tackling   a longer reach to wrap up or lay out
//   perception eye height and how much of the field a body hides
// Weight is already a dynasty player's strength (dynasty/traits.js), which
// drives every collision, block and tackle. ──

// The combine groups: [mean, SD] height (in), weight (lb), arm (in), and r =
// the height–arm correlation within the group.
export const COMBINE = {
  QB: { h: [74.83, 1.7], w: [220.4, 10.1], arm: [31.83, 1.16], r: 0.67 },
  RB: { h: [70.73, 1.81], w: [214.6, 15.0], arm: [30.95, 1.05], r: 0.64 },
  WR: { h: [72.61, 2.27], w: [200.1, 15.8], arm: [31.7, 1.29], r: 0.75 },
  TE: { h: [76.64, 1.23], w: [250.9, 7.9], arm: [32.9, 0.89], r: 0.23 },
  OL: { h: [76.84, 1.57], w: [313.6, 11.6], arm: [33.6, 1.11], r: 0.39 },
  EDGE: { h: [75.92, 1.37], w: [264.5, 16.7], arm: [33.58, 1.0], r: 0.42 },
  DL: { h: [75.11, 1.5], w: [307.8, 17.2], arm: [33.13, 1.02], r: 0.54 },
  LB: { h: [73.86, 1.51], w: [238.5, 10.0], arm: [32.37, 1.07], r: 0.47 },
  DB: { h: [72.0, 1.57], w: [197.9, 11.0], arm: [31.46, 1.07], r: 0.61 },
  K: { h: [71.96, 2.77], w: [202.1, 18.1], arm: [30.6, 1.0], r: 0.5 },
  P: { h: [73.81, 2.13], w: [211.5, 16.2], arm: [30.95, 1.25], r: 0.5 },
};

// The average man in each sim spot: his combine group, and where the group
// splits (tackle / guard / center, corner / safety) that spot's own height
// and weight (dynasty/generate.js DEFAULT_MEASURABLES — same database).
// (A fullback isn't a combine group: a back's arms on a bigger frame.)
const SPOTS = {
  QB: { g: "QB" },
  RB: { g: "RB" },
  FB: { g: "RB", h: 72.4, w: 243 },
  WR: { g: "WR" },
  TE: { g: "TE" },
  OT: { g: "OL", h: 77.6, w: 315 },
  OG: { g: "OL", h: 76.3, w: 316 },
  OC: { g: "OL", h: 75.6, w: 305 },
  DE: { g: "EDGE" },
  OLB: { g: "EDGE" },
  DT: { g: "DL" },
  NT: { g: "DL", w: 320 },
  LB: { g: "LB" },
  CB: { g: "DB", h: 71.5, w: 192 },
  S: { g: "DB", h: 72.5, w: 206 },
  K: { g: "K" },
  P: { g: "P" },
};
const SPOT_OF = {
  // Sim position → spot (the offensive line by where he lines up).
  OL: (id) => (id === "C" ? "OC" : id === "LG" || id === "RG" ? "OG" : "OT"),
  MLB: () => "LB", ILB: () => "LB", SLB: () => "LB", WLB: () => "LB",
  NB: () => "CB", FS: () => "S", SS: () => "S",
};
export const spotOf = (position, id) => (SPOT_OF[position] ? SPOT_OF[position](id) : SPOTS[position] ? position : "WR");

const eighth = (v) => Math.round(v * 8) / 8;

// His arms for his height in his group: the group's line through height,
// plus the part height doesn't explain (z, in SDs — fixed per player).
export function armFor(group, height, z = 0) {
  const c = COMBINE[group] || COMBINE.WR;
  const slope = (c.r * c.arm[1]) / c.h[1];
  const spread = Math.sqrt(1 - c.r * c.r) * c.arm[1];
  return eighth(c.arm[0] + slope * (height - c.h[0]) + spread * Math.max(-2.5, Math.min(2.5, z)));
}

// A steady normal draw from a string (a player id): the same every time.
function zOf(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const u1 = ((h >>> 0) % 100000 + 0.5) / 100000;
  h = Math.imul(h ^ 0x9e3779b9, 2246822519);
  const u2 = ((h >>> 0) % 100000 + 0.5) / 100000;
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// The average man at a spot.
export function spotBody(spot) {
  const s = SPOTS[spot] || SPOTS.WR;
  const c = COMBINE[s.g];
  const height = s.h ?? c.h[0];
  return { height, weight: s.w ?? c.w[0], arm: armFor(s.g, height) };
}

// A roster position's combine group (dynasty: QB RB WR TE OT OG C EDGE DL LB CB S K P LS).
const ROSTER_GROUP = { OT: "OL", OG: "OL", C: "OL", CB: "DB", S: "DB", LS: "TE" };
const groupOf = (rosterPos) => ROSTER_GROUP[rosterPos] || (COMBINE[rosterPos] ? rosterPos : null);

// A player's body: `measured` ({ height, weight, arm?, pos? } — a dynasty
// roster's) over his spot's average; arms he wasn't measured for come from
// his height in his own position group (a tight end at Y keeps a tight
// end's arms) — key: his roster id, for the wobble.
export function bodyFor(position, slotId, measured = null, key = null) {
  const spot = spotOf(position, slotId);
  const avg = spotBody(spot);
  // scale: his height against the average man at his spot (perception's
  // heights) — kept on the body, it's read thousands of times a step.
  // (avgHeight / avgArm: his spot's average man's — everything he does is measured against him.)
  if (!measured || !measured.height) return { ...avg, spot, scale: 1, avgHeight: avg.height, avgArm: avg.arm };
  const group = groupOf(measured.pos) || (SPOTS[spot] || SPOTS.WR).g;
  return {
    height: measured.height,
    weight: measured.weight || avg.weight,
    arm: measured.arm || armFor(group, measured.height, key ? zOf(String(key)) : 0),
    spot,
    scale: measured.height / avg.height,
    avgHeight: avg.height,
    avgArm: avg.arm,
  };
}

// A rostered player's arm length — the one he plays with (bodyFor reads
// the same), for the roster's player card.
export const rosterArm = (p) => p.arm || armFor(groupOf(p.pos) || "WR", p.height || 73, zOf(String(p.id)));
// 32.375 → 32⅜".
const EIGHTHS = ["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"];
export const armLabel = (inches) => `${Math.floor(inches)}${EIGHTHS[Math.round((inches % 1) * 8) % 8]}"`;

// ── What it does. Every effect is his body against the average man at his
// spot (the sim slot he's in) — the man the tuning in config.js and the
// position ratings were built around (a corner's shed rating already is a
// corner's frame). So an average body plays exactly as before, and a 6'5"
// receiver, a 35" tackle or a 5'9" corner plays bigger or smaller than his
// spot: in the matchups (the hand fight, the catch point) his edge over
// his spot against the other man's over his.
const IN = 1 / 36; // yd per inch
// Off: every body plays as his spot's average man (tests measure the effects against it).
let effects = true;
export const setBodyEffects = (on) => { effects = !!on; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const bodyOf = (p) => p.body || { ...spotBody(spotOf(p.position, p.id)), spot: spotOf(p.position, p.id) };
// How much taller / longer than the average man at his spot (in).
function over(p) {
  const b = bodyOf(p);
  const avg = b.avgHeight != null ? { height: b.avgHeight, arm: b.avgArm } : spotBody(b.spot || spotOf(p.position, p.id));
  return { h: b.height - avg.height, arm: b.arm - avg.arm };
}

// Catch radius multiplier: arms most, height (the jump, the frame) some.
export function catchReach(p) {
  if (!effects) return 1;
  const o = over(p);
  return 1 + 0.01 * clamp(o.h, -6, 8) + 0.025 * clamp(o.arm, -4, 5);
}
// How much higher (yd) than his spot's average man he can play a ball.
export const highPoint = (p) => {
  if (!effects) return 0;
  const o = over(p);
  return clamp((o.h + o.arm) * IN, -0.35, 0.45);
};
// Height + arms over his spot: the catch point matchup (in).
export const catchPointReach = (p) => {
  if (!effects) return 0;
  const o = over(p);
  return o.h + o.arm;
};

// The hand fight: the longer arms land first — ×power for `a` against `b`
// (+4% an inch of reach on him, past what their spots give, 0.85–1.15).
export function reachEdge(a, b) {
  if (!a || !b || !effects) return 1;
  return clamp(1 + 0.04 * (over(a).arm - over(b).arm), 0.85, 1.15);
}
// A blocker's hands get on a man this much sooner (yd).
export const engageReach = (p) => (!effects ? 0 : clamp(over(p).arm * IN, -0.15, 0.12));
// Tackle and dive range (yd) beyond his spot's.
export const tackleReach = (p) => (!effects ? 0 : clamp(over(p).arm * IN, -0.12, 0.12));
// Eye / body heights scale with his height against his spot's average man
// (the perception constants are for that man).
export function heightScale(p) {
  if (!effects) return 1;
  if (p.body && p.body.scale != null) return p.body.scale;
  const b = bodyOf(p);
  return b.height / spotBody(b.spot || spotOf(p.position, p.id)).height;
}
