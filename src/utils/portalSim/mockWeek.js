// src/utils/portalSim/mockWeek.js
//
// The mock portal's Monday editions (user, 2027-01-02: "we will release one
// every monday… every week every mock should be smart how it prioritizes
// information"). Plain functions: server/portal/mock.js and pages/
// PortalMock.jsx both use them.
//
// A release re-picks everyone. Until the next one his pick stays put: new
// entrants get a pick as they come in, real commitments lock.
//   mock.release  { n (1, 2, …), date (the Monday), at, prevAt (the one before's) }
//   player.ed     the edition he was first in (release.n + 1: he's come in since)
//   mock.signed   every real commitment: { id, n, pos, sub, from, fn, s, slug,
//                 wd, sims, to, toName, ms } — newest first
//
// storyOf orders a week's page. There's no draft order to lean on, so each
// player has a weight (how good he is, how many fans want him, whether he's
// news) and each section is as high as its biggest names:
//   top     the biggest signings, always first
//   signed  who's really signed since the last edition
//   fresh   who's new to the mock
//   moved   whose pick changed
// Nobody's in two sections. Everyone is in the full list under them.
const TOP = 10;
const SECTION = 25;
const QB = 8;
const NEWS = 12;
const MOVED = 6;

const dayOf = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const hourOf = (ms) => Number(new Date(ms).toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }));
export const RELEASE_HOUR = 6; // Eastern
export const mockWeekDoc = (date) => `_portal_mock_${date}`; // compSnapshots, as it was that Monday

// The Monday an edition would carry right now (after RELEASE_HOUR), as
// "YYYY-MM-DD"; null before the season's first (the first Monday of January
// from the 2nd on, when the portal opens).
export function editionDate(season, now = Date.now()) {
  const today = new Date(`${dayOf(now)}T12:00:00Z`);
  const back = (today.getUTCDay() + 6) % 7;
  const early = back === 0 && hourOf(now) < RELEASE_HOUR;
  const mon = new Date(today.getTime() - (back + (early ? 7 : 0)) * 86400000);
  const first = new Date(`${season}-01-02T12:00:00Z`);
  while (first.getUTCDay() !== 1) first.setUTCDate(first.getUTCDate() + 1);
  return mon < first ? null : mon.toISOString().slice(0, 10);
}

// How much a player matters this week.
export function weightOf(p, { news = false, moved = false } = {}) {
  return 2 * (p.s || 2) ** 2 + 3 * Math.log2(1 + (p.sims || 0)) + (p.pos === "QB" ? QB : 0) + (news ? NEWS : 0) + (moved ? MOVED : 0);
}
const strength = (rows, f) => rows.slice(0, 3).reduce((n, p) => n + f(p), 0);

// → { n, top: [players], sections: [{ key, rows }] best first }
export function storyOf(mock) {
  const r = mock?.release || { n: 1, at: mock?.at || 0, prevAt: null };
  const isNew = (p) => (p.ed || 1) > r.n || (r.n > 1 && p.ed === r.n);
  const moved = (p) => r.n > 1 && !!p.was && p.flip >= r.at;
  const weight = (p) => weightOf(p, { news: isNew(p), moved: moved(p) });
  const best = (rows) => [...rows].sort((a, b) => weight(b) - weight(a) || a.n.localeCompare(b.n));
  const picked = best((mock?.players || []).filter((p) => p.to));
  const top = picked.slice(0, TOP);
  const used = new Set(top.map((p) => p.id));
  const rest = picked.filter((p) => !used.has(p.id));
  // The first edition's signings are the ones since it came out; after
  // that, since the one before, so Monday's page has the whole week.
  const since = r.prevAt || r.at;
  const signed = (mock?.signed || []).filter((p) => p.ms > since).map((p) => [p, weightOf(p, { news: true })]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const fresh = rest.filter(isNew);
  const sections = [
    { key: "signed", rows: signed, at: strength(signed, (p) => weightOf(p, { news: true })) },
    { key: "fresh", rows: fresh, at: strength(fresh, weight) },
    { key: "moved", rows: rest.filter((p) => !isNew(p) && moved(p)), at: 0 },
  ];
  sections[2].at = strength(sections[2].rows, weight);
  return { n: r.n, top, isNew, sections: sections.filter((x) => x.rows.length).sort((a, b) => b.at - a.at).map(({ key, rows }) => ({ key, rows: rows.slice(0, SECTION), total: rows.length })) };
}
