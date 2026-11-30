// src/utils/youtube/gameReviewStats.js
//
// Game Review's stat line for a game (user, 2026-11-30: "show rushing
// yards"): six stats a game, by position — a QB's runs count too — picked
// from his ESPN game log (AdminSideGraphics espnGamelog → statOptions). The
// package's chips can change them (keys, saved with the draft). "cmpAtt" is
// completions / attempts as one ("21/30"). The yards stats are lit (hi).
export const CMP_ATT = "cmpAtt";
export const GR_STAT_DEFAULTS = {
  QB: [CMP_ATT, "passing.passingYards", "passing.passingTouchdowns", "passing.interceptions", "rushing.rushingYards", "rushing.rushingTouchdowns"],
  RB: ["rushing.rushingAttempts", "rushing.rushingYards", "rushing.yardsPerRushAttempt", "rushing.rushingTouchdowns", "receiving.receptions", "receiving.receivingYards"],
  WR: ["receiving.receptions", "receiving.receivingYards", "receiving.receivingTouchdowns", "receiving.longReception", "receiving.yardsPerReception", "rushing.rushingYards"],
};
// Shorter names on the tiles.
const SHORT = { "passing.interceptions": "INT", "rushing.rushingAttempts": "Carries", "rushing.yardsPerRushAttempt": "Yds / Carry" };
const HI = new Set(["passing.passingYards", "rushing.rushingYards", "receiving.receivingYards", "defensive.totalTackles"]);

export function grPosGroup(pos) {
  const p = String(pos || "").toUpperCase().trim();
  if (p === "QB") return "QB";
  if (["RB", "HB", "FB"].includes(p)) return "RB";
  if (["WR", "TE"].includes(p)) return "WR";
  return "";
}

/** A game's Comp/Att ("21/30"), or null. */
export function cmpAttOf(game) {
  const ps = game?.stats?.passing;
  if (!ps || ps.completions == null || ps.passingAttempts == null) return null;
  return { key: CMP_ATT, label: "Comp/Att", value: `${ps.completions}/${ps.passingAttempts}` };
}

/** The game's line: options (statOptions for this game: [{ key, label, value }]),
 *  keys (picked, in order) or null = his position's defaults, then the first
 *  others he has, up to 6. → [{ key, label, value, hi }]. */
export function gameLine(game, options, pos, keys = null) {
  const byKey = Object.fromEntries((options || []).map((o) => [o.key, o]));
  const ca = cmpAttOf(game);
  if (ca) byKey[CMP_ATT] = ca;
  const want = keys || GR_STAT_DEFAULTS[grPosGroup(pos)] || [];
  const out = want.map((k) => byKey[k]).filter(Boolean);
  if (!keys) (options || []).forEach((o) => { if (out.length < 6 && !out.some((x) => x.key === o.key)) out.push(o); });
  return out.slice(0, 6).map((o) => ({ key: o.key, label: SHORT[o.key] || o.label, value: o.value, hi: HI.has(o.key) }));
}
