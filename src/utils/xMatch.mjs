// src/utils/xMatch.mjs
//
// We-Draft X (the professional terminal, /x — user 2026-12-05: "dedicated
// to professionals, mostly agents") — the player ↔ school matching model.
// Pure, no imports, so both the builder (scripts/buildXData.js, which has
// the admin-only inputs) and the browser (the matching itself) load it.
//
// 1. A player's VALUE (0–100): how good he is, on one scale across levels.
//    A blend, each part weighted by how much it can be trusted:
//      performance   PFF season grade on real snaps, adjusted for the level
//                    he played it at (a 70 in the SEC is worth more than a
//                    70 in the Sun Belt) — admin-side input only; the value
//                    never carries a PFF number out (memory: PFF data is
//                    admin-only; number-free derived outputs are OK)
//      production    his CFBD season production, percentile in his position
//                    group and division, level-adjusted (OL: his role)
//      pedigree      recruiting rating / stars — counts most before he's
//                    played, fades each season
//      draft grade   the community's, when he has one
//      admin lock    the admin's locked transfer stars (config/portalGrades)
//    plus a weak prior at walk-on level, so a player with nothing to go on
//    doesn't float up.
// 2. A team's BAND: what a starter (and a rotation player) is worth at its
//    tier — measured from the data (the starters at each tier), not guessed.
// 3. FIT (player × team), 0–100:
//      level        his value against the team's starter band — a player
//                   well under it drops out fast (a player who didn't play
//                   well in the SEC isn't sent to a top SEC team); one far
//                   over it fits less (he'd aim higher)
//      opportunity  where he'd slot in the room that's coming back
//      need         the team's need at his position (0..3)
//      home         distance from his hometown, same-state bonus
//    Strong fit / Good fit / Worth a look by score.

export const SEASON = 2026;

// ── Levels ──
export const LEVELS = [["P4", "Power 4"], ["G5", "Group of 5"], ["FCS", "FCS"]];
const P4_CONF = ["SEC", "Big 10", "ACC", "Big 12"];
const P4_INDEPENDENTS = ["Notre Dame"];
// A schools doc → "P4" | "G5" | "FCS" | null (not a level we match).
export function levelOf(s) {
  if (!s) return null;
  if (s.Division === "FBS") return P4_CONF.includes(s.Conference) || P4_INDEPENDENTS.includes(s.School) ? "P4" : "G5";
  if (s.Division === "FCS") return "FCS";
  return null;
}
// The Portal Sim's starting tiers (utils/portalSim/config.js defaultTier) —
// the admin's tiers (config/portalSim.tiers) win in the builder.
const BLUE_BLOODS = ["Ohio State", "Georgia", "Alabama", "Texas", "Oregon", "Michigan", "LSU", "Notre Dame", "USC", "Penn State", "Miami", "Clemson", "Texas A&M", "Florida State", "Oklahoma", "Tennessee"];
const CONF_TIER = { SEC: 2, "Big 10": 2, ACC: 3, "Big 12": 3, "Pac 12": 4, Independent: 4, AAC: 4, "Mountain West": 4, "Sun Belt": 5, CUSA: 5, MAC: 5 };
export const defaultTier = (school, conference, division) => (division === "FCS" ? 6 : BLUE_BLOODS.includes(school) ? 1 : CONF_TIER[conference] || 5);
export const TIER_NAME = { 1: "Top Power 4", 2: "Power 4", 3: "Power 4", 4: "Upper G5", 5: "G5", 6: "FCS" };

// ── Position groups ──
const POS_GROUP = {
  QB: "QB", RB: "RB", FB: "RB", HB: "RB", WR: "WR", TE: "TE",
  OL: "OL", OT: "OL", OG: "OL", G: "OL", T: "OL", C: "OL", IOL: "OL",
  DL: "DL", DT: "DL", NT: "DL", IDL: "DL", DE: "EDGE", EDGE: "EDGE",
  LB: "LB", OLB: "LB", ILB: "LB", MLB: "LB",
  DB: "DB", CB: "DB", S: "DB", FS: "DB", SS: "DB", SAF: "DB",
  K: "ST", PK: "ST", P: "ST", LS: "ST",
};
export const groupOf = (pos) => POS_GROUP[String(pos || "").toUpperCase()] || "ATH";
export const MATCH_GROUPS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB", "ST"];
export const GROUP_NAME = { QB: "Quarterback", RB: "Running back", WR: "Wide receiver", TE: "Tight end", OL: "Offensive line", DL: "Defensive line", EDGE: "Edge", LB: "Linebacker", DB: "Defensive back", ST: "Specialist", ATH: "Athlete" };
// Starters a room plays.
export const STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, DL: 2, EDGE: 2, LB: 2, DB: 5, ST: 2, ATH: 1 };
// A team without the DL / EDGE split (no Portal Sim doc — FCS) keeps one
// front: an edge is matched against its DL room (four starters).
export function roomKey(group, team) {
  if ((group === "EDGE" || group === "DL") && !team?.room?.EDGE) return "DL";
  return group;
}
export const startersIn = (key, team) => (key === "DL" && !team?.room?.EDGE ? 4 : STARTERS[key] || 1);

// ── Eligibility (five seasons — terminalTeams.js eligLeft) ──
export function eligLeft(row, season = SEASON) {
  const yr = Number(row?.yr);
  const rc = Number(row?.rc) || (yr > 1000 ? yr : 0);
  const byYr = yr > 0 && yr < 1000 ? yr : yr > 1000 ? season - yr + 1 : 0;
  const byRc = rc ? season - rc + 1 : 0;
  const n = Math.max(byYr, byRc);
  return n > 0 ? Math.max(0, 5 - n) : null;
}

// ── Production ──
// One number for a season's production in his group (terminalTeams.js
// productionOf) — the builder turns it into a percentile.
const num = (v) => Number(v) || 0;
export function production(group, s) {
  if (!s) return 0;
  const ps = s.passing || {}; const ru = s.rushing || {}; const re = s.receiving || {};
  const d = s.defensive || {}; const it = s.interceptions || {};
  switch (group) {
    case "QB": return num(ps.YDS) + num(ru.YDS) + 20 * (num(ps.TD) + num(ru.TD)) - 25 * num(ps.INT);
    case "RB": case "WR": case "TE": case "ATH": return num(ru.YDS) + num(re.YDS) + 20 * (num(ru.TD) + num(re.TD));
    case "DL": case "EDGE": return num(d.TOT) + 3 * num(d.TFL) + 5 * num(d.SACKS) + 2 * num(d.PD);
    case "LB": return num(d.TOT) + 2 * num(d.TFL) + 3 * num(d.SACKS) + 5 * num(it.INT) + 2 * num(d.PD);
    case "DB": return num(d.TOT) + 2 * num(d.TFL) + 8 * num(it.INT) + 4 * num(d.PD);
    case "ST": return num(s.kicking?.PTS) + num(s.punting?.NO);
    default: return 0;
  }
}

// ── Stats by position (the X player finder's stat view and filters) ──
// [category, CFBD key, label] — cfbRosters players[].s.
const REC = [["receiving", "REC", "Rec"], ["receiving", "YDS", "Rec yds"], ["receiving", "YPR", "YPR"], ["receiving", "TD", "Rec TD"], ["receiving", "LONG", "Long"]];
const FRONT = [["defensive", "TOT", "Tkl"], ["defensive", "TFL", "TFL"], ["defensive", "SACKS", "Sacks"], ["defensive", "QB HUR", "QB hur"], ["defensive", "PD", "PD"]];
export const STAT_COLS = {
  QB: [["passing", "YDS", "Pass yds"], ["passing", "TD", "Pass TD"], ["passing", "INT", "INT"], ["passing", "PCT", "Cmp %"], ["passing", "YPA", "Y/A"], ["rushing", "YDS", "Rush yds"], ["rushing", "TD", "Rush TD"]],
  RB: [["rushing", "CAR", "Car"], ["rushing", "YDS", "Rush yds"], ["rushing", "YPC", "YPC"], ["rushing", "TD", "Rush TD"], ["receiving", "REC", "Rec"], ["receiving", "YDS", "Rec yds"]],
  WR: REC,
  TE: REC,
  DL: FRONT,
  EDGE: FRONT,
  LB: [["defensive", "TOT", "Tkl"], ["defensive", "SOLO", "Solo"], ["defensive", "TFL", "TFL"], ["defensive", "SACKS", "Sacks"], ["interceptions", "INT", "INT"], ["defensive", "PD", "PD"]],
  DB: [["defensive", "TOT", "Tkl"], ["interceptions", "INT", "INT"], ["defensive", "PD", "PD"], ["defensive", "TFL", "TFL"], ["interceptions", "YDS", "INT yds"]],
  ST: [["kicking", "FGM", "FGM"], ["kicking", "FGA", "FGA"], ["kicking", "PCT", "FG %"], ["kicking", "LONG", "Long"], ["punting", "NO", "Punts"], ["punting", "YPP", "Avg"]],
};
// A season's stats → his group's columns ("" when he has none).
export function statsFor(group, s) {
  const cols = STAT_COLS[group];
  if (!cols || !s) return "";
  const vals = cols.map(([c, k]) => { const v = Number(s[c]?.[k]); return Number.isFinite(v) ? Math.round(v * 10) / 10 : 0; });
  return vals.some((v) => v) ? vals.join(",") : "";
}

// ── Value ──
export const PFF_MIN = { passing: 100, rushing: 60, receiving: 100, blocking: 200, defense: 150, kicking: 8, punting: 15 };
const PFF_LEVEL = { 1: 5, 2: 3, 3: 1, 4: -1, 5: -3, 6: -14 };
const PROD_LEVEL = { 1: 6, 2: 4, 3: 2, 4: 0, 5: -2, 6: -14 };
const PEDIGREE_FADE = { 1: 1, 2: 0.55, 3: 0.3, 4: 0.2, 5: 0.15 };
const LOCK_VALUE = { 6: 94, 5: 87, 4: 78, 3: 66, 2: 52 };
const ROLE_PCT = { starter: 0.75, rotation: 0.5, reserve: 0.2 };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export function recruitValue(rating, stars) {
  const r = Number(rating);
  if (r > 0.5) return clamp(40 + (r - 0.8) * 250, 35, 92);
  return { 5: 85, 4: 67, 3: 55, 2: 45 }[Number(stars)] ?? null;
}
export const draftValue = (avg) => (avg == null || !Number.isFinite(Number(avg)) ? null : clamp(96 - 3.5 * (Number(avg) - 1), 55, 96));

// i = { tier (of his team, 1..6), pff: { g, sn, cat } | null, prodPct
// (0..1 | null), produced (bool — any production), role, rating, stars
// (recruiting), seasons (played, incl. this one), draftAvg, lock (admin
// stars), ts (transfer stars), tsEarned (from a draft grade or a lock) }
// → { v (0..100, integer), conf (0..1) }
export function playerValue(i) {
  const parts = [];
  const tier = Number(i.tier) || 5;
  if (i.pff && i.pff.g != null && PFF_MIN[i.pff.cat]) {
    const rel = clamp((i.pff.sn || 0) / (2 * PFF_MIN[i.pff.cat]), 0, 1);
    if (rel > 0.05) parts.push([i.pff.g + (PFF_LEVEL[tier] ?? 0), 3 * rel]);
  }
  let pct = i.prodPct;
  if (pct == null && i.role && ROLE_PCT[i.role] != null) pct = ROLE_PCT[i.role];
  if (pct != null) parts.push([40 + 40 * pct + (PROD_LEVEL[tier] ?? 0), i.produced || i.role ? 1.2 : 0.5]);
  const rec = recruitValue(i.rating, i.stars);
  if (rec != null) parts.push([rec, 2 * (PEDIGREE_FADE[clamp(i.seasons || 1, 1, 5)] ?? 0.15)]);
  const dv = draftValue(i.draftAvg);
  if (dv != null) parts.push([dv, 1.5]);
  if (LOCK_VALUE[i.lock]) parts.push([LOCK_VALUE[i.lock], 4]);
  const known = parts.reduce((m, [, w]) => m + w, 0);
  parts.push([45, 0.5]); // walk-on prior
  const num = parts.reduce((m, [v, w]) => m + v * w, 0);
  const den = parts.reduce((m, [, w]) => m + w, 0);
  // Transfer stars set a floor when they're earned (a draft grade or the
  // admin's lock — not the recruiting floor): 6★ / 5★ start at the top
  // level, 4★ (a round 2–7 grade) at least a Power 4 starter.
  const floor = i.tsEarned ? ({ 6: 86, 5: 80, 4: 70 }[i.ts] || 0) : 0;
  return { v: Math.round(clamp(Math.max(num / den, floor), 20, 99)), conf: Math.round(clamp(Math.max(known / 4, floor ? 0.8 : 0), 0, 1) * 100) / 100 };
}

// ── Bands ──
// What a starter (s) and a rotation player (r) are worth at each tier.
export const DEFAULT_BANDS = { 1: { s: 78, r: 72 }, 2: { s: 74, r: 68 }, 3: { s: 71, r: 65 }, 4: { s: 67, r: 61 }, 5: { s: 64, r: 58 }, 6: { s: 56, r: 50 } };
const quantile = (xs, q) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
// startersByTier: { [tier]: [values of that tier's starters] } → bands
// (the median starter; a rotation player, the bottom quarter of starters).
// A tier with too few starters keeps its default; bands never invert.
export function bandsFrom(startersByTier) {
  const out = {};
  [1, 2, 3, 4, 5, 6].forEach((t) => {
    const xs = startersByTier[t] || [];
    out[t] = xs.length >= 40 ? { s: quantile(xs, 0.5), r: quantile(xs, 0.25) } : { ...DEFAULT_BANDS[t] };
  });
  for (let t = 2; t <= 6; t += 1) {
    out[t].s = Math.min(out[t].s, out[t - 1].s - 1);
    out[t].r = Math.min(out[t].r, out[t].s - 2);
  }
  return out;
}
// Value → the level he projects to start at.
export function projectedLevel(v, bands) {
  const b = bands || DEFAULT_BANDS;
  if (v >= b[1].s) return { tier: 1, label: "Top P4 starter" };
  if (v >= b[2].s) return { tier: 2, label: "P4 starter" };
  if (v >= b[3].s) return { tier: 3, label: "P4 starter" };
  if (v >= b[4].s) return { tier: 4, label: "Top G5 starter" };
  if (v >= b[5].s) return { tier: 5, label: "G5 starter" };
  if (v >= b[6].s) return { tier: 6, label: "FCS starter" };
  return { tier: 7, label: "Depth" };
}

// ── Need ──
// From the room coming back: how far its best players sit under the
// team's starter band (an empty starting spot counts as a big gap) → 0..3.
export function roomNeed(room, starters, band) {
  let gap = 0;
  for (let i = 0; i < starters; i += 1) gap += Math.max(0, band - (room[i] ?? band - 20));
  return clamp(Math.round((gap / starters / 5) * 10) / 10, 0, 3);
}

// ── Geography ──
export function milesBetween(a, b) {
  if (!a || !b || a[0] == null || b[0] == null) return null;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * 3959 * Math.asin(Math.sqrt(h));
}
export const stateOf = (home) => { const m = String(home || "").match(/,\s*([A-Z]{2})\s*$/); return m ? m[1] : ""; };

// ── Fit ──
export const FIT_TIERS = [[78, "Strong fit", "#5ee0a0"], [64, "Good fit", "#f2d15c"], [50, "Worth a look", "#8ccfff"]];
export const fitTier = (score) => FIT_TIERS.find(([n]) => score >= n) || null;
const W = { level: 0.38, opp: 0.27, need: 0.2, home: 0.15 };

// p = { id, g (group), v, c (confidence 0..1), ts (transfer stars 2–6),
//       team (teamId), ct (his
//       team's tier), homeLoc: [lat, lng], st }
// t = { id, tier, room: { [group]: [values, best first] }, need: { [group]: 0..3 }, loc: [lat, lng], st }
// → { score, level, opp, need, home, miles, ahead, starters, slot, reasons }
export function fit(p, t, bands) {
  const b = (bands || DEFAULT_BANDS)[t.tier] || DEFAULT_BANDS[5];
  const key = roomKey(p.g, t);
  const S = startersIn(key, t);
  const room = t.room?.[key] || [];
  const d = p.v - b.s;
  const proj = projectedLevel(p.v, bands).tier;
  // Under the level he projects to start at: he'd aim higher (an elite
  // player isn't an FCS fit). At it: 1. Over his head: drops fast.
  const over = Math.max(0, t.tier - proj);
  let level = over > 0 ? Math.max(0, 1 - 0.22 * over) : d >= -3 ? 1 : Math.max(0, 1 + (d + 3) / 9);
  // Big jumps up (FCS → Power 4) are rarer than the numbers say, and
  // rarer still on thin data.
  const jump = (p.ct || t.tier) - t.tier;
  if (jump >= 3) level *= 0.82 ** (jump - 2);
  if (jump > 0) level *= 0.75 + 0.25 * (p.c ?? 1);
  const ahead = room.filter((x) => x > p.v + 1).length;
  // A 5–6★ transfer (utils/portalStars.mjs — first-round draft grades)
  // starts anywhere: no competing for it (user, 2026-12-05).
  const star = (p.ts || 0) >= 5;
  const slot = star || ahead < S ? "start" : ahead < S + Math.ceil(S / 2) ? "rotation" : ahead < 2 * S + 1 ? "depth" : "buried";
  const opp = { start: 1, rotation: 0.6, depth: 0.3, buried: 0.1 }[slot];
  const needRaw = t.need?.[key] ?? 1;
  const need = clamp(needRaw / 3, 0, 1);
  const miles = milesBetween(p.homeLoc, t.loc);
  const home = clamp((miles == null ? 0.4 : Math.max(0, 1 - miles / 1200)) + (p.st && p.st === t.st ? 0.2 : 0), 0, 1);
  let score = W.level * level + W.opp * opp + W.need * need + W.home * home;
  if (level < 0.25) score *= 0.45; // over his head: not a realistic landing spot
  const reasons = [];
  if (jump >= 3) reasons.push("Big jump in level");
  if (over > 0) reasons.push("Could play higher");
  else if (d >= -3 && jump < 3) reasons.push(star ? "Would start" : slot === "start" ? "Level fits — would compete to start" : "Level fits");
  else if (d >= -3) reasons.push(slot === "start" ? "Numbers say he'd compete to start" : "Numbers say he fits");
  else if (d >= -8) reasons.push("A stretch for his level");
  else reasons.push("A reach");
  if (slot === "start" && over > 0 && !star) reasons.push("Would start");
  else if (slot === "rotation") reasons.push("Rotation role");
  else if (slot !== "start") reasons.push(`${ahead} ahead of him`);
  if (needRaw >= 2) reasons.push(`Needs ${key === "ST" ? "a specialist" : GROUP_NAME[key]?.toLowerCase() || key}`);
  if (miles != null && miles <= 250) reasons.push(miles < 60 ? "Close to home" : `${Math.round(miles)} mi from home`);
  else if (p.st && p.st === t.st) reasons.push("Home state");
  return { score: Math.round(score * 100), level, opp, need, home, miles: miles == null ? null : Math.round(miles), ahead, starters: S, slot, reasons };
}

// Schools for a player, best fit first (not his own). opts: { level, max }
export function schoolsFor(p, teams, bands, { level = "", max = 40 } = {}) {
  return (teams || [])
    .filter((t) => t.id !== p.team && (!level || t.level === level))
    .map((t) => ({ t, f: fit(p, t, bands) }))
    .filter((x) => x.f.score >= FIT_TIERS[FIT_TIERS.length - 1][0])
    .sort((a, b) => b.f.score - a.f.score)
    .slice(0, max);
}
// Players for a team at a group, best fit first (not its own). opts:
// { group, filter(p) → bool, max }
export function playersFor(t, players, bands, { group, filter, max = 60 } = {}) {
  return (players || [])
    .filter((p) => p.team !== t.id && p.e > 0 && (!group || p.g === group || (group === "DL" && !t.room?.EDGE && p.g === "EDGE")) && (!filter || filter(p)))
    .map((p) => ({ p, f: fit(p, t, bands) }))
    .filter((x) => x.f.score >= FIT_TIERS[FIT_TIERS.length - 1][0])
    .sort((a, b) => b.f.score - a.f.score || b.p.v - a.p.v)
    .slice(0, max);
}

// ── Packing (xData docs: Firestore has no nested arrays) ──
// Player: "id|name|pos|g|teamId|elig|v|conf|home|lat|lng|rStars|role|fate|slug|wd|tStars|stats"
export function packPlayer(p) {
  return [p.id, p.n, p.pos, p.g, p.team, p.e ?? "", p.v, p.c, p.home || "", p.homeLoc?.[0] ?? "", p.homeLoc?.[1] ?? "", p.rs || "", p.role || "", p.f || "", p.slug || "", p.wd || "", p.ts || "", p.stats || ""]
    .map((x) => String(x).replace(/\|/g, "/")).join("|");
}
export function unpackPlayer(s) {
  const [id, n, pos, g, team, e, v, c, home, lat, lng, rs, role, f, slug, wd, ts, st] = String(s).split("|");
  const la = lat === "" ? null : Number(lat); const lo = lng === "" ? null : Number(lng);
  return { id, n, pos, g, team, e: e === "" ? null : Number(e), v: Number(v), c: Number(c), home, homeLoc: la == null ? null : [la, lo], st: stateOf(home), rs: rs ? Number(rs) : null, role, f, slug, wd, ts: ts ? Number(ts) : null, stats: st ? st.split(",").map(Number) : null };
}
