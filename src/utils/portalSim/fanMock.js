// src/utils/portalSim/fanMock.js
//
// The mock portal (user, 2027-01-02: "lets have the mock portal be fan
// results" — but every player gets one team). Every school is run by its own
// fans: who THEY sign for it in the Portal Sim decides who it goes after,
// all of them at once, in Portal Frenzy (portalFrenzy.js, `fans`).
//
//   fanBoards    each school's board: the share of its own runs that signed
//                each player. Few runs → smaller shares, and the school falls
//                back on its needs (the sim's)
//   runOnce      one portal: [[player, school, price]]
//   tally        many of them → how often each player lands at each school
//   mixVotes     the fans' votes, mixed into those odds
//   assignMock   one school a player out of those odds: the biggest players
//                first, each to the school he lands at most, unless its class
//                is full — no more players (in all, and at his position) than
//                it signs in an average run, and no more than its money. A
//                pick stays put until another school leads by FLIP points
//                (hold: whatever happens, between Monday editions).
//
// Plain functions, no Firebase: server/portal/mock.js runs them.
import { initFrenzy, startPeriod, finishPeriod } from "./portalFrenzy.js";
import { TOSS_UP } from "./mockDoc.js";

export const MIN_RUNS = 8; // runs added to every school's count: a share needs a real sample
export const FLIP = 5; // points
const TOSS_FROM = 12; // a long shot everywhere is not a toss-up

const CLASS = 8; // players a school's fans sign in a run
const SCALE = 2.5;
// fanRuns: server/portal/fanTargets.js fanSignings; open: is he available?
// A run on the real portal counts double: everyone signed there was there to
// be signed. The others signed plenty who never entered, so the shares are
// scaled up toward a full class of players who did.
export function fanBoards({ runs, liveRuns = {}, signed }, open = () => true) {
  const out = {};
  Object.entries(signed || {}).forEach(([slug, players]) => {
    const total = (runs[slug] || 0) + (liveRuns[slug] || 0) + MIN_RUNS;
    const trust = total ? 1 - MIN_RUNS / total : 0;
    const rows = Object.entries(players).filter(([id]) => open(id)).map(([id, e]) => [id, (e.n + e.live) / total]).filter(([, x]) => x >= 0.02);
    const sum = rows.reduce((n, [, x]) => n + x, 0);
    const k = Math.max(1, Math.min(SCALE, (CLASS * trust) / (sum || 1)));
    if (rows.length) out[slug] = Object.fromEntries(rows.map(([id, x]) => [id, Math.min(0.9, x * k)]));
  });
  return out;
}

export function runOnce(data, fans, seed) {
  let s = initFrenzy(data, { seed, fans });
  s = finishPeriod(startPeriod(finishPeriod(startPeriod(s))));
  return Object.values(s.players).filter((p) => p.signed).map((p) => [p.id, p.signed.slug, p.signed.nil]);
}

// runs: [runOnce's] → { n, odds: { [id]: [[slug, %, average price]] best first },
//   size: { [slug]: { n, pos: { [pos]: n } } } — its average class }
export function tally(runs, posOf) {
  const n = runs.length;
  const by = {};
  const size = {};
  runs.forEach((run) => run.forEach(([id, slug, nil]) => {
    const e = ((by[id] = by[id] || {})[slug] = by[id][slug] || { n: 0, nil: 0 });
    e.n += 1;
    e.nil += nil;
    const t = (size[slug] = size[slug] || { n: 0, pos: {} });
    t.n += 1 / n;
    t.pos[posOf(id)] = (t.pos[posOf(id)] || 0) + 1 / n;
  }));
  const odds = Object.fromEntries(Object.entries(by).map(([id, teams]) => [id, Object.entries(teams)
    .map(([slug, e]) => [slug, (100 * e.n) / n, e.nil / e.n]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))]));
  return { n, odds, size };
}

// The published odds: half where the runs put him, half the fans' own vote —
// each school's share of its runs that signed him, side by side (so a school
// isn't ahead for having more fans). Few fans have signed him: the runs count
// for more. A school the runs never send him to (no money, no spot) gets its
// vote only once it's VOTE_MIN of his vote.
const VOTE_MIN = 0.15;
export function mixVotes(odds, { runs, liveRuns = {}, signed }) {
  const votes = {};
  Object.entries(signed || {}).forEach(([slug, players]) => Object.entries(players).forEach(([id, e]) => {
    (votes[id] = votes[id] || []).push([slug, (e.n + e.live) / ((runs[slug] || 0) + (liveRuns[slug] || 0) + MIN_RUNS), e.n + e.live]);
  }));
  return Object.fromEntries(Object.entries(odds).map(([id, list]) => {
    const v = votes[id];
    if (!v) return [id, list];
    const n = v.reduce((a, x) => a + x[2], 0);
    const sum = v.reduce((a, x) => a + x[1], 0);
    const w = 0.5 * (n / (n + 10));
    const price = list.reduce((a, x) => a + x[2], 0) / list.length;
    const by = new Map(list.map((x) => [x[0], [x[0], (1 - w) * x[1], x[2]]]));
    v.forEach(([slug, share]) => {
      const x = by.get(slug) || (share / sum >= VOTE_MIN ? [slug, 0, price] : null);
      if (x) by.set(slug, [slug, x[1] + (100 * w * share) / sum, x[2]]);
    });
    return [id, [...by.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))];
  }));
}

// players: [{ id, pos, stars }]; budgets: { [slug]: money }; before: { [id]: slug }.
// → { [id]: { to, pct, full (the leader, when its class had no room), toss } }
export function assignMock({ players, odds, size, budgets, before = {}, hold = false }) {
  const used = {};
  const room = (slug, pos, price) => {
    const u = used[slug] || { n: 0, spent: 0, pos: {} };
    const avg = size[slug];
    if (!avg) return false;
    return u.n < Math.ceil(avg.n) + 1 && (u.pos[pos] || 0) < Math.max(1, Math.ceil((avg.pos[pos] || 0) - 0.25)) && u.spent + price <= (budgets[slug] ?? Infinity);
  };
  const picks = {};
  players.filter((p) => odds[p.id]?.length)
    .sort((a, b) => (hold ? !!before[b.id] - !!before[a.id] : 0) || b.stars - a.stars || odds[b.id][0][1] - odds[a.id][0][1] || String(a.id).localeCompare(String(b.id)))
    .forEach((p) => {
      const list = odds[p.id];
      const top = list[0];
      const was = list.find((x) => x[0] === before[p.id]);
      const order = was && (hold || top[1] - was[1] < FLIP) ? [was, ...list.filter((x) => x !== was)] : list;
      const got = hold && was ? was : order.find(([slug, , price]) => room(slug, p.pos, price));
      if (!got) return;
      const [slug, pct, price] = got;
      const u = (used[slug] = used[slug] || { n: 0, spent: 0, pos: {} });
      u.n += 1; u.spent += price; u.pos[p.pos] = (u.pos[p.pos] || 0) + 1;
      picks[p.id] = { to: slug, pct: Math.round(pct), ...(top[1] - pct >= FLIP && !(hold && was) ? { full: top[0] } : {}), ...(list[1] && top[1] >= TOSS_FROM && top[1] - list[1][1] < TOSS_UP ? { toss: 1 } : {}) };
    });
  return picks;
}
