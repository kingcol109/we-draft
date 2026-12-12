// src/utils/draftSim/simRollup.js
//
// The Draft Sim's usage counters, rolled up — so the community insights
// build (scripts/buildSimInsights.mjs, every 3 hours) reads a fixed amount
// instead of every counter doc ever written. Days older than the insights'
// week window never change what they add (all-time totals only), so they're
// folded into a few rollup docs once, and each run reads those plus the
// recent days' raw docs.
//
//   draftSimRollup/summary              { through: "YYYY-MM-DD", daily: { sims, completed, picks, … },
//                                         teams: { [year]: { [team]: n } } }
//   draftSimRollup/picks_{year}_{team}  { year, team, through, p: { "{overall}_{playerId}": n } }
//
// The raw docs stay (Admin → Mock Draft → Statistics reads them); `through`
// is the last day folded in. A rollup reads back as ordinary counter docs
// dated ROLLUP_DAY — before any week window — so utils/draftSim/insights.js
// treats it exactly like the old days it replaces. No imports — the build
// (Node) and tests share it.

export const ROLLUP_DAY = "0000-00-00";
export const rollupPicksId = (year, team) => `picks_${year}_${team}`;

const addInto = (into, from) => {
  Object.entries(from || {}).forEach(([k, n]) => { if (typeof n === "number") into[k] = (into[k] || 0) + n; });
  return into;
};

// Fold raw counter docs (teams: { year, day, t }; picks: { year, team, day,
// p }; daily: { day, …counts }) into a rollup — `prev` the one so far, if any.
// → { summary: { daily, teams }, picks: { [id]: { year, team, p } } }
export function foldRollup({ teams = [], picks = [], daily = [] }, prev = null) {
  const summary = {
    daily: addInto({}, prev?.summary?.daily),
    teams: Object.fromEntries(Object.entries(prev?.summary?.teams || {}).map(([y, t]) => [y, { ...t }])),
  };
  const out = Object.fromEntries(Object.entries(prev?.picks || {}).map(([id, d]) => [id, { year: d.year, team: d.team, p: { ...d.p } }]));
  daily.forEach(({ day, ...counts }) => addInto(summary.daily, counts));
  teams.forEach((d) => { addInto(summary.teams[String(d.year)] || (summary.teams[String(d.year)] = {}), d.t); });
  picks.forEach((d) => {
    const id = rollupPicksId(d.year, d.team);
    addInto((out[id] || (out[id] = { year: String(d.year), team: d.team, p: {} })).p, d.p);
  });
  return { summary, picks: out };
}

// A rollup as counter docs dated ROLLUP_DAY, to put in front of the recent raw docs.
export function rollupAsDocs(rollup) {
  if (!rollup) return { teams: [], picks: [], daily: [] };
  return {
    daily: [{ day: ROLLUP_DAY, ...rollup.summary.daily }],
    teams: Object.entries(rollup.summary.teams).map(([year, t]) => ({ year, day: ROLLUP_DAY, t })),
    picks: Object.values(rollup.picks).map((d) => ({ year: d.year, team: d.team, day: ROLLUP_DAY, p: d.p })),
  };
}
