// src/utils/portalSim/insights.js
//
// Community → Insights' lists, from finished runs (portalSimResults —
// publicSims.js). Plain functions: the page and scripts/
// buildPortalInsights.mjs both use them.
export const INSIGHTS_DOC = "_portal_insights"; // compSnapshots

// Every run → { totals: { runs, signings, spent }, ins }.
export function summarize(runs) {
  const add = (k) => runs.reduce((t, r) => t + (Number(r[k]) || 0), 0);
  const ins = portalInsights(runs);
  const bare = ({ to, ...p }) => p;
  return { totals: { runs: runs.length, signings: add("n"), spent: add("spent") }, ins: { ...ins, topTeams: ins.topTeams.slice(0, 12), topPlayers: ins.topPlayers.map(bare), mostValued: ins.mostValued && bare(ins.mostValued) } };
}

// Positions as Insights groups them: OT / IOL → OL, CB / S → DB, K and P together.
const POS_GROUP = { OT: "OL", IOL: "OL", OG: "OL", C: "OL", CB: "DB", S: "DB", K: "K/P", P: "K/P" };
export const POS_ORDER = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB", "K/P"];
const groupOf = (pos) => POS_GROUP[pos] || pos;

// runs: portalSimResults docs → the lists.
//   topTeams     the schools users run, most first
//   topPlayers   the transfers signed most (total times) and the 3
//                schools users take each to most (dests)
//   mostValued   the transfer users pay the most NIL on average
//                (signed 2+ times when anyone has been)
//   positions    how users value each position: average NIL per signing
//                and its share of all NIL spent
export function portalInsights(runs) {
  const teams = {};
  const players = {};
  const pos = {};
  let nilAll = 0;
  runs.forEach((s) => {
    teams[s.team] = teams[s.team] || { t: s.team, school: s.school, n: 0 };
    teams[s.team].n += 1;
    (s.signings || []).forEach((p) => {
      const k = String(p.id);
      const e = (players[k] = players[k] || { ...p, n: 0, to: {}, nil: 0 });
      e.n += 1;
      e.nil += p.nil || 0;
      e.to[s.team] = (e.to[s.team] || 0) + 1;
      const g = groupOf(p.pos);
      const x = (pos[g] = pos[g] || { pos: g, n: 0, nil: 0 });
      x.n += 1;
      x.nil += p.nil || 0;
      nilAll += p.nil || 0;
    });
  });
  const all = Object.values(players).map((p) => {
    // Where users take him, most often first (user, 2026-11-22: show the
    // top 3) — dests [{ t, n }]; dest / destN stay for older readers.
    const dests = Object.entries(p.to).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => ({ t, n }));
    return { ...p, avgNil: p.nil / p.n, dest: dests[0].t, destN: dests[0].n, dests };
  });
  const topTeams = Object.values(teams).sort((a, b) => b.n - a.n);
  const topPlayers = [...all].sort((a, b) => b.n - a.n || b.stars - a.stars || b.avgNil - a.avgNil).slice(0, 10);
  const repeat = all.some((p) => p.n >= 2) ? all.filter((p) => p.n >= 2) : all;
  const mostValued = [...repeat].sort((a, b) => b.avgNil - a.avgNil)[0] || null;
  const positions = POS_ORDER.filter((g) => pos[g]).map((g) => ({ ...pos[g], avg: pos[g].nil / pos[g].n, share: nilAll ? pos[g].nil / nilAll : 0 }));
  return { runs: runs.length, topTeams, topPlayers, mostValued, positions };
}
