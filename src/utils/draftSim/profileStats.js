// src/utils/draftSim/profileStats.js
//
// What every Sim Profile is measured against (user, 2026-12-18) — built
// once a week from all of them (scripts/buildSimProfileStats.mjs →
// compSnapshots/simProfileStats_{year}), read by the Sim Profile page:
//
//   { version, year, builtAt,
//     n: profiles with a finished sim,
//     dist: { sims, picks, grade, streak }: 99 cutoffs each (1st … 99th
//       percentile) — "Top 8% of We-Draft drafters"; grade is grade points
//       (GRADE_POINTS) over profiles with GRADE_MIN_SIMS sims or more,
//     shareN: profiles with GUY_MIN_PICKS picks or more (the share base),
//     guys: { [id]: { k: of them, the ones who drafted him, q: 9 cutoffs
//       of their share of their own picks that are him (10th … 90th),
//       m: the average share over all shareN } } — "higher on him than 94%
//       of drafters", for players GUY_MIN_USERS or more drafted,
//     co: { [id]: [{ id, l: lift, n: users }] } — drafters whose guys
//       include him also have these among theirs (most lift first),
//     info: { [id]: { name, slug, pos, school } } — the players co names }
//
// Pure (no Firebase): the build script and the page both import it.

export const profileStatsDoc = (year) => `simProfileStats_${year}`;
// Percentiles show once this many profiles stand behind them.
export const PERCENTILE_MIN_PROFILES = 50;
// A profile's player shares count once it has made this many picks.
export const GUY_MIN_PICKS = 10;
// A player gets a "guys" line once this many profiles have drafted him.
export const GUY_MIN_USERS = 3;
// A user's basket for the co-picks: their top players by lift.
export const BASKET = 25;
export const CO_MIN_USERS = 3;
export const CO_LIST = 6;
export const GRADE_MIN_SIMS = 3;

// A letter grade as points (A+ 4.3 … F- 0).
export const GRADE_POINTS = { "A+": 4.3, A: 4, "A-": 3.7, "B+": 3.3, B: 3, "B-": 2.7, "C+": 2.3, C: 2, "C-": 1.7, "D+": 1.3, D: 1, "D-": 0.7, F: 0.3, "F-": 0 };
// The profile's grades ({ letter: count }) averaged, in points; null with none.
export function gradePoints(grades = {}) {
  let n = 0;
  let total = 0;
  Object.entries(grades).forEach(([l, c]) => { if (GRADE_POINTS[l] != null) { n += c; total += GRADE_POINTS[l] * c; } });
  return n ? total / n : null;
}

const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
// k - 1 cutoffs splitting the values into k equal groups.
export function quantiles(values, k) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return [];
  return Array.from({ length: k - 1 }, (_, i) => v[Math.min(v.length - 1, Math.max(0, Math.ceil(((i + 1) * v.length) / k) - 1))]);
}
// The share of values below v, read off cutoffs (0 … 1).
export function fractionBelow(cuts = [], v) {
  if (!cuts.length || v == null) return null;
  return cuts.filter((c) => c < v).length / (cuts.length + 1);
}
// "Top N%": the share at or above v, in whole percents (1 at best).
export function topPercent(cuts, v) {
  const below = fractionBelow(cuts, v);
  return below == null ? null : Math.max(1, Math.round(100 * (1 - below)));
}

// profiles: [{ uid, data: users/{uid}/simProfile/{year} }]; streaks:
// { [uid]: users/{uid}/simProfile/streak }.
export function buildProfileStats(profiles, streaks = {}, year) {
  const live = profiles.filter((p) => (p.data?.sims || 0) > 0);
  const n = live.length;
  const graded = live.filter((p) => p.data.sims >= GRADE_MIN_SIMS).map((p) => gradePoints(p.data.grades)).filter((v) => v != null);
  const dist = {
    sims: quantiles(live.map((p) => p.data.sims || 0), 100),
    picks: quantiles(live.map((p) => p.data.picks || 0), 100),
    grade: quantiles(graded, 100).map((v) => round(v, 3)),
    streak: quantiles(live.map((p) => streaks[p.uid]?.best || 0), 100),
  };

  // Shares: each player's slice of a user's own picks.
  const sharers = live.filter((p) => (p.data.picks || 0) >= GUY_MIN_PICKS);
  const shareN = sharers.length;
  const byPlayer = {};
  sharers.forEach((p) => Object.entries(p.data.players || {}).forEach(([id, c]) => {
    if (c > 0) (byPlayer[id] = byPlayer[id] || []).push(c / p.data.picks);
  }));
  const guys = {};
  Object.entries(byPlayer).forEach(([id, shares]) => {
    if (shares.length < GUY_MIN_USERS) return;
    guys[id] = { k: shares.length, q: quantiles(shares, 10).map((v) => round(v, 5)), m: round(shares.reduce((t, s) => t + s, 0) / shareN, 6) };
  });

  // Co-picks: each user's basket — their top BASKET players by lift over
  // the average share, drafted twice or more.
  const baskets = sharers.map((p) => Object.entries(p.data.players || {})
    .filter(([id, c]) => c >= 2 && guys[id]?.m)
    .map(([id, c]) => [id, c / p.data.picks / guys[id].m])
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, BASKET).map(([id]) => id)).filter((b) => b.length);
  const single = {};
  const pairs = {};
  baskets.forEach((b) => {
    b.forEach((a) => { single[a] = (single[a] || 0) + 1; });
    for (let i = 0; i < b.length; i += 1) for (let j = i + 1; j < b.length; j += 1) {
      const key = b[i] < b[j] ? `${b[i]}|${b[j]}` : `${b[j]}|${b[i]}`;
      pairs[key] = (pairs[key] || 0) + 1;
    }
  });
  const U = baskets.length;
  const coAll = {};
  Object.entries(pairs).forEach(([key, c]) => {
    if (c < CO_MIN_USERS) return;
    const [a, b] = key.split("|");
    const l = round((c * U) / (single[a] * single[b]), 2);
    if (l <= 1) return;
    (coAll[a] = coAll[a] || []).push({ id: b, l, n: c });
    (coAll[b] = coAll[b] || []).push({ id: a, l, n: c });
  });
  const co = Object.fromEntries(Object.entries(coAll).map(([id, list]) => [id,
    list.sort((x, y) => y.l - x.l || y.n - x.n || (x.id < y.id ? -1 : 1)).slice(0, CO_LIST)]));

  // Names for every player co can recommend.
  const want = new Set(Object.values(co).flatMap((l) => l.map((x) => x.id)));
  const info = {};
  live.forEach((p) => Object.entries(p.data.playerInfo || {}).forEach(([id, i]) => {
    if (want.has(id) && !info[id]) info[id] = { name: i.name || "", slug: i.slug || "", pos: i.pos || "", school: i.school || "" };
  }));
  return { year: String(year), n, dist, shareN, guys, co, info };
}

// ── On the page ──

// How many of the profiles a share beats (0 … 1): the ones who never
// drafted him, plus the drafters below it.
export function shareBeats(stats, id, share) {
  const g = stats?.guys?.[id];
  if (!g || !stats.shareN) return null;
  const below = fractionBelow(g.q, share) ?? 0;
  return (stats.shareN - g.k + g.k * below) / stats.shareN;
}

// The user's guys (user, 2026-12-18 — the profile's player list): players
// they take far more than other drafters do. Most "higher than" first
// once percentiles show; before, most over the average share; with no
// stats yet at all, most drafted. Each: { id, n (times drafted), beats
// (0 … 1 or null), lift (× the average share or null), ...info }.
export function yourGuys(prof, stats, limit = 5) {
  const picks = prof?.picks || 0;
  const info = prof?.playerInfo || {};
  const minTimes = picks >= 150 ? 3 : 2;
  const ready = !!stats && stats.shareN >= PERCENTILE_MIN_PROFILES && picks >= GUY_MIN_PICKS;
  const rows = Object.entries(prof?.players || {}).filter(([, n]) => n > 0).map(([id, n]) => {
    const share = picks ? n / picks : 0;
    const m = stats?.guys?.[id]?.m;
    return { id, n, beats: ready ? shareBeats(stats, id, share) : null, lift: m && picks >= GUY_MIN_PICKS ? share / m : null, ...(info[id] || {}) };
  });
  const scored = stats && picks >= GUY_MIN_PICKS ? rows.filter((r) => r.n >= minTimes && r.lift != null) : [];
  if (!scored.length) return { mode: "count", list: rows.sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1)).slice(0, limit) };
  if (ready) return { mode: "beats", list: scored.sort((a, b) => b.beats - a.beats || b.lift - a.lift || b.n - a.n).slice(0, limit) };
  return { mode: "lift", list: scored.sort((a, b) => b.lift - a.lift || b.n - a.n).slice(0, limit) };
}

// Players they're missing: drafters who love the user's guys also love
// these, and the user barely takes them — more so the more they've passed
// on him (prof.passes: a better-ranked player left on the board for the
// pick they made). Each: { id, via (the guy most behind it), viaName,
// passes, ...info }.
export function playersMissing(prof, stats, guys, limit = 3) {
  if (!stats?.co || !guys?.length) return [];
  const mine = prof?.players || {};
  const passes = prof?.passes || {};
  const guyIds = new Set(guys.map((g) => g.id));
  const acc = {};
  guys.forEach((g) => (stats.co[g.id] || []).forEach(({ id, l }) => {
    if (guyIds.has(id) || (mine[id] || 0) >= 2 || !stats.info?.[id]) return;
    const a = (acc[id] = acc[id] || { score: 0, via: null, best: 0 });
    a.score += l;
    if (l > a.best) { a.best = l; a.via = g; }
  }));
  return Object.entries(acc)
    .map(([id, a]) => ({ id, score: a.score * (1 + 0.25 * Math.min(passes[id] || 0, 8)), via: a.via.id, viaName: a.via.name || "", passes: passes[id] || 0, ...stats.info[id] }))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
    .slice(0, limit);
}
