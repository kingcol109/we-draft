// src/utils/prospectSim/comps.js — his NFL comp (Prospect Sim).
//
// After the combine, Kenneth Cold gives him an NFL comp: the drafted player
// since 2000 at his position (the site's position groups) whose frame and
// testing look most like his, from combineHistory.json (every drafted
// player with a 40 — scripts/buildProspectSimData.cjs). Distance is in
// standard deviations of that position's numbers, so a tenth in the 40 and
// an inch of arm count the same as they matter; a comp drafted near where
// he's projected wins ties.
//
// rows: [[name, pos, year, round, pick, team, height, weight, arm, hand,
//         forty, vertical, broad, bench, threeCone, shuttle]]
import { roundOf } from "./core.js";

export const COMP_POS = { QB: "QB", RB: "RB", WR: "WR", TE: "TE", OT: "OL", OG: "OL", C: "OL", EDGE: "EDGE", DL: "DL", LB: "LB", CB: "DB", S: "DB" };
// Column → his value, and how much it counts.
const METRICS = [
  { col: 6, key: "height", w: 1.2, his: (r) => r.player.height },
  { col: 7, key: "weight", w: 1.2, his: (r) => r.player.weight },
  { col: 8, key: "arm", w: 0.8, his: (r) => r.player.arm },
  { col: 10, key: "forty", w: 1.5, his: (r) => r.results?.combineRaw?.forty },
  { col: 11, key: "vertical", w: 0.8, his: (r) => r.results?.combineRaw?.vertical },
  { col: 12, key: "broad", w: 0.8, his: (r) => r.results?.combineRaw?.broad },
  { col: 13, key: "bench", w: 0.6, his: (r) => r.results?.combineRaw?.bench },
  { col: 14, key: "threeCone", w: 0.8, his: (r) => r.results?.combineRaw?.cone },
  { col: 15, key: "shuttle", w: 0.8, his: (r) => r.results?.combineRaw?.shuttle },
];
const statsCache = new WeakMap();
function spreads(rows, pos) {
  if (!statsCache.has(rows)) statsCache.set(rows, {});
  const c = statsCache.get(rows);
  if (!c[pos]) {
    const at = rows.filter((r) => r[1] === pos);
    c[pos] = METRICS.map((m) => {
      const xs = at.map((r) => r[m.col]).filter((x) => x != null);
      const mean = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
      const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, xs.length - 1)) || 1;
      return { ...m, sd };
    });
  }
  return c[pos];
}

// → { name, pos, year, round, pick, team, shared: [keys], why } or null.
export function nflComp(run, rows) {
  const pos = COMP_POS[run.player.pos];
  if (!pos || !rows?.length) return null;
  const ms = spreads(rows, pos).filter((m) => m.his(run) != null);
  if (ms.length < 3) return null;
  const projRound = roundOf(run.stock.rank);
  let best = null;
  rows.forEach((r) => {
    if (r[1] !== pos) return;
    let d = 0;
    let n = 0;
    ms.forEach((m) => {
      if (r[m.col] == null) return;
      const z = (r[m.col] - m.his(run)) / m.sd;
      d += m.w * z * z;
      n += m.w;
    });
    if (n < 4) return;
    const score = Math.sqrt(d / n) + Math.abs(r[3] - projRound) * 0.08;
    if (!best || score < best.score) best = { r, score };
  });
  if (!best) return null;
  const [name, p, year, round, pick, team, height, weight, , , forty] = best.r;
  return { name, pos: p, year, round, pick, team, height, weight, forty, score: Math.round(best.score * 100) / 100 };
}

// Kenneth's post: "{name} reminds me of …".
export function compLine(run, comp) {
  if (!comp) return null;
  const fr = run.results?.combineRaw?.forty;
  const speed = comp.forty && fr ? ` He ran a ${comp.forty.toFixed(2)}; ${run.player.last} ran a ${fr.toFixed(2)}.` : "";
  return `NFL comp for ${run.player.first} ${run.player.last}: ${comp.name} (${comp.year}, Round ${comp.round}, pick ${comp.pick}${comp.team ? `, ${comp.team}` : ""}). Same kind of frame, same kind of athlete.${speed}`;
}
