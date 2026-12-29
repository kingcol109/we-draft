// src/utils/prospectSim/measurables.js — his frame: height, weight, arm
// length and hand size (Prospect Sim).
//
// Arms and hands are pegged to his height: every Combine measurement from
// 2000–2026 (compSnapshots/_combine_*, built into combineHistory.json by
// scripts/buildProspectSimData.cjs) gives a mean and standard deviation at
// each height. A prospect gets a z-score for each (seeded, so they vary
// player to player) and keeps it: grow an inch in the build and his arms
// and hands move with the new height's average.
//
// ARM_HAND: { [inches]: { arm: [mean, sd, n], hand: [mean, sd, n] } } —
// copied from combineHistory.json's byHeight (rebuild the JSON, then paste).
export const ARM_HAND = {
  68: { arm: [29.74, 0.83, 44], hand: [8.98, 0.42, 44] },
  69: { arm: [30.11, 0.87, 75], hand: [9.14, 0.45, 75] },
  70: { arm: [30.57, 0.81, 158], hand: [9.21, 0.47, 160] },
  71: { arm: [31, 0.86, 245], hand: [9.24, 0.47, 245] },
  72: { arm: [31.43, 0.84, 317], hand: [9.31, 0.47, 317] },
  73: { arm: [31.87, 0.92, 342], hand: [9.46, 0.53, 343] },
  74: { arm: [32.27, 1.01, 342], hand: [9.59, 0.5, 342] },
  75: { arm: [32.77, 1, 416], hand: [9.73, 0.53, 415] },
  76: { arm: [33.1, 0.92, 397], hand: [9.81, 0.48, 397] },
  77: { arm: [33.48, 1.11, 360], hand: [9.97, 0.53, 361] },
  78: { arm: [33.68, 1.07, 212], hand: [9.97, 0.5, 212] },
  79: { arm: [34.12, 1.13, 62], hand: [10.11, 0.46, 61] },
  80: { arm: [34.47, 1.16, 23], hand: [10.19, 0.53, 22] },
};
const HEIGHTS = Object.keys(ARM_HAND).map(Number);
const MIN_H = Math.min(...HEIGHTS);
const MAX_H = Math.max(...HEIGHTS);

// Mean and sd at a height; past the table's ends, extend the slope.
function at(height, key) {
  const h = Math.round(height);
  if (ARM_HAND[h]) return ARM_HAND[h][key];
  const edge = h < MIN_H ? MIN_H : MAX_H;
  const next = h < MIN_H ? MIN_H + 1 : MAX_H - 1;
  const [m0, sd0] = ARM_HAND[edge][key];
  const slope = m0 - ARM_HAND[next][key][0];
  return [m0 + slope * Math.abs(h - edge), sd0];
}
const eighth = (x) => Math.round(x * 8) / 8;
// A standard normal from a seeded rng (Box–Muller), clamped to ±2.5.
export function zScore(rng) {
  const u = Math.max(1e-9, rng.next());
  const v = rng.next();
  return Math.max(-2.5, Math.min(2.5, Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)));
}
// His arms and hands at his height, from his z-scores.
export function armHand(height, armZ = 0, handZ = 0) {
  if (!height) return { arm: null, hand: null };
  const [am, asd] = at(height, "arm");
  const [hm, hsd] = at(height, "hand");
  return { arm: eighth(am + armZ * asd), hand: eighth(hm + handZ * hsd) };
}
// A player with arms and hands (z-scores dealt once, kept after).
export function withFrame(player, rng) {
  const armZ = player.armZ ?? Math.round(zScore(rng) * 100) / 100;
  const handZ = player.handZ ?? Math.round(zScore(rng) * 100) / 100;
  return { ...player, armZ, handZ, ...armHand(player.height, armZ, handZ) };
}
// 32.375 → 32⅜", 74 → 6'2"
const FRAC = { 0: "", 0.125: "⅛", 0.25: "¼", 0.375: "⅜", 0.5: "½", 0.625: "⅝", 0.75: "¾", 0.875: "⅞" };
export const inchesText = (x) => (x == null ? "" : `${Math.floor(x)}${FRAC[eighth(x) - Math.floor(x)] ?? ""}"`);
export const heightText = (h) => (h ? `${Math.floor(h / 12)}'${h % 12}"` : "");
// Percentile-ish label vs. his height's average: "long", "short", "average".
export function frameNote(player) {
  if (player.armZ == null) return "";
  if (player.armZ >= 1) return "Long arms for his height";
  if (player.armZ <= -1) return "Short arms for his height";
  return "";
}
