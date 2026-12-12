// src/utils/draftSim/cfbStatsIndex.js
//
// CFBD season stats by player slug, from the cfbLeaders docs:
//   { [slug]: { leaders: [{ key, title, group, v, rank, tied }] — national
//     top-50 spots, lines: { passing|rushing|…: { STAT: value } } } }
// The sim's board reads it (data.js loadCfbStats). The weekly simGames build
// (scripts/buildSimGamesSnapshot.mjs) bakes the sim prospects' part into
// compSnapshots/simGames, so a sim doesn't download both cfbLeaders docs
// (~470 KB, every FBS player) for its few hundred. No imports — the build
// (Node) and the app share it.

// current: cfbLeaders/current ({ categories: [{ key, title, group, rows }] });
// tables: cfbLeaders/tables ({ tables: { [group]: [{ slug, s }] } }).
// slugs: only these players (a Set), or every one when omitted.
export function cfbStatsBySlug(current, tables, slugs = null) {
  const bySlug = {};
  const want = (slug) => slug && (!slugs || slugs.has(slug));
  const entry = (slug) => bySlug[slug] || (bySlug[slug] = { leaders: [], lines: {} });
  (current?.categories || []).forEach((c) => {
    (c.rows || []).forEach((r) => {
      if (!want(r.slug)) return;
      const first = c.rows.findIndex((x) => x.v === r.v);
      const tied = c.rows.filter((x) => x.v === r.v).length > 1;
      entry(r.slug).leaders.push({ key: c.key, title: c.title, group: c.group, v: r.v, rank: first + 1, tied });
    });
  });
  Object.values(tables?.tables || {}).flat().forEach((r) => {
    if (want(r.slug)) Object.assign(entry(r.slug).lines, r.s || {});
  });
  return bySlug;
}
