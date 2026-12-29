// src/utils/offseasonSim/value.js
//
// What a player is worth: his projected rating for the coming season (the
// league's consensus rating aged a year), his asking price (the veteran
// market at his position for a player that good), the years and guarantees
// he wants, and how he scores an offer. Pure.
import { SPECIALISTS } from "./config";

// ── Seeded randomness ──────────────────────────────────────────────────
// A stable 32-bit hash of a string, and a draw in [0, 1) from it — so a
// team's opinion of a player is the same all run without storing it.
export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h += h << 13; h ^= h >>> 7; h += h << 3; h ^= h >>> 17; h += h << 5;
  return h >>> 0;
}
export const draw = (seed, key) => hash(`${seed}|${key}`) / 4294967296;
// Standard normal from two draws.
export const normal = (seed, key) => {
  const u = Math.max(1e-9, draw(seed, `${key}|a`));
  const v = draw(seed, `${key}|b`);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
export const between = (seed, key, [lo, hi]) => lo + (hi - lo) * draw(seed, key);

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const round2 = (n) => Math.round(n * 100) / 100;
// Money the way the sim shows it: $1.25M, $850K.
export const money = (m) => (m == null ? "—" : Math.abs(m) >= 1 ? `$${(Math.round(m * 100) / 100).toFixed(m >= 10 ? 1 : 2).replace(/\.?0+$/, "")}M` : `$${Math.round(m * 1000)}K`);

// ── Ratings ────────────────────────────────────────────────────────────
// His rating for the coming season: the consensus, aged a year.
export function projOf(p, cfg) {
  const age = p.age ?? 27;
  const start = cfg.decline[p.pos] ?? 30;
  let delta = 0;
  if (age > start) delta -= cfg.ageRate * Math.pow(age - start, 1.5);
  else if (age < 25.5 && p.role > 0.25 && !SPECIALISTS.includes(p.pos)) delta += Math.min(cfg.youngBump, 0.9 * (25.5 - age));
  return clamp(Math.round(p.r + delta), 40, 99);
}

// ── The market ─────────────────────────────────────────────────────────
// The veteran APY at a percentile (0–1) of his position, interpolated.
export function marketAt(market, pos, q) {
  const m = market[pos];
  if (!m) return 1;
  const x = clamp(q, 0, 1) * (m.length - 1);
  const i = Math.floor(x);
  return m[i] + (m[Math.min(m.length - 1, i + 1)] - m[i]) * (x - i);
}
export const minSalary = (cfg, exp) => cfg.minSalary[Math.min(cfg.minSalary.length - 1, exp <= 3 ? Math.max(0, exp | 0) : exp <= 6 ? 4 : 5)];

// For each position, a function rating → share of this year's free-agent
// class at the position at or below it — so an ask is "the 90th-percentile
// edge rusher in the class costs what the 90th-percentile free-agent edge
// deal of the last three years cost". (A position with under 5 free agents:
// the whole league's players there. Above the class's best → 1.)
export function buildRanker(players, fallback = players) {
  const by = {};
  players.forEach((p) => { (by[p.pos] ||= []).push(p.proj); });
  fallback.forEach((p) => { if ((by[p.pos]?.length || 0) < 5) (by[`all|${p.pos}`] ||= []).push(p.proj); });
  Object.keys(by).filter((k) => k.startsWith("all|")).forEach((k) => { const pos = k.slice(4); if ((by[pos]?.length || 0) < 5) by[pos] = by[k]; delete by[k]; });
  const sorted = Object.fromEntries(Object.entries(by).map(([pos, l]) => [pos, l.sort((a, b) => a - b)]));
  return (pos, rating) => {
    const s = sorted[pos];
    if (!s || s.length < 2) return 0.5;
    let lo = 0, hi = s.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (s[mid] < rating) lo = mid + 1; else hi = mid; }
    return lo / (s.length - 1);
  };
}

// What the market pays a player rated `rating` (at his age): $M APY.
// anchor = what his current veteran deal pays in this year's cap dollars
// (anchorOf) — the market remembers what a player was paid, so it's blended
// in (cfg.anchor of the weight).
export function worthOf(ctx, pos, rating, age, exp = 4, anchor = 0) {
  const { cfg, market, rank } = ctx;
  // marketCurve > 1 bends asks down the middle of the market, < 1 up
  // (fit against past offseasons — scripts/backtestNflOffseason.mjs).
  let apy = marketAt(market, pos, Math.pow(rank(pos, rating), cfg.marketCurve ?? 1)) * cfg.marketHeat;
  const w = cfg.anchor ?? 0;
  if (w > 0 && anchor > 0) apy = Math.exp((1 - w) * Math.log(Math.max(0.1, apy)) + w * Math.log(anchor));
  // Past his decline age, less every year.
  const start = cfg.decline[pos] ?? 30;
  if (age != null && age >= start - 1) apy *= Math.max(0.4, 1 - (cfg.ageDecay ?? 0.11) * (age - start + 1.5));
  return Math.max(minSalary(cfg, exp), round2(apy));
}

// His current deal in this year's cap dollars (veteran deals only — a
// rookie scale deal says nothing about his market).
export const anchorOf = (cfg, p) => (p.rk ? 0 : (p.sh || 0) * cfg.cap);

// The years he wants: young and good → long; old or fringe → short.
// (cfg.years: the average real deal by rating band × age; the fraction
// rounds up by chance, seeded — so a 2.4 is a 2 or a 3.)
export function yearsWanted(p, cfg, seed = 0) {
  const age = p.age ?? 27;
  const row = cfg.years.find(([r]) => p.proj >= r)[1];
  const m = row[age < 27 ? 0 : age < 30 ? 1 : age < 33 ? 2 : 3];
  return clamp(Math.floor(m + draw(seed, `yrs|${p.id}`)), 1, 5);
}
export const gtdWanted = (cfg, rating) => cfg.gtdExpect.find(([r]) => rating >= r)[1];
export const firstYearHit = (cfg, apy, yrs) => round2(apy * cfg.firstYearHit[Math.min(cfg.firstYearHit.length - 1, Math.max(1, yrs) - 1)]);

// ── How a player sees an offer ─────────────────────────────────────────
// Money: APY, plus the guarantees against what he expects, and the years
// against what he wants (an old player wants security; a young one doesn't
// want to be locked in cheap) — 1 = his ask. { apy, yrs, gtd }.
export function moneyScore(cfg, p, offer) {
  const want = gtdWanted(cfg, p.proj);
  const g = offer.gtd ?? want;
  const yrsGap = (offer.yrs ?? p.yrsAsk) - p.yrsAsk;
  // Short of the years he wants: −6% each; past them, +3% each (older),
  // −2% (young — he'd rather hit the market again).
  const yrsF = yrsGap < 0 ? 1 + 0.06 * yrsGap : 1 + yrsGap * ((p.age ?? 27) >= 30 ? 0.03 : -0.02);
  const gtdF = 1 + 0.35 * (g - want);
  return (offer.apy / Math.max(0.1, p.ask)) * yrsF * gtdF;
}
