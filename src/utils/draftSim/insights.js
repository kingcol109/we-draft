// src/utils/draftSim/insights.js
//
// Draft Sim community insights — what everyone running the sim does, for
// the Community tab (components/draftSim/SimCommunity.jsx). Built from the
// usage counters (stats.js: draftSimTeams, draftSimPicks, draftSimDaily —
// admin-only) into one public doc, compSnapshots/simInsights, by
// scripts/buildSimInsights.mjs (every 3 hours) or Admin → Mock Draft →
// Statistics' "Publish community insights". Counts only, no users.
//   { version, builtAt,
//     totals: { all, week: { sims, completed, picks } },
//     years: { [year]: { all, week: {
//       teams: [{ t, n }]          teams users draft as, most first
//       players: [{ id, n }]       the players users draft most (TOP_PLAYERS)
//       favorites: [{ id, n, median }] the community's favorites: the
//                                  players users take furthest ahead of
//                                  their board spot — the median pick of
//                                  theirs, in spots early (n picks,
//                                  FAVORITE_MIN at least), most first. The
//                                  page shows them in the most-picked list's
//                                  place once there are TOP_FAVORITES
//                                  (favoritesReady).
//       firstRound: [{ overall, team?, id, n, of }] — the community's
//                                  first round on the current draft order
//                                  (communityRound): each slot its team's
//                                  favorite still on the board, so no
//                                  player goes twice (n: that team's
//                                  first-round picks of him, of: all its
//                                  first-round picks; with no order or no
//                                  picks by its team, the slot's own)
//     risers: [{ id, n, now, before, level, t }] — rising this week, league-
//                                  wide (communityRisers; on the year, not
//                                  the period)
//       teamMocks: { [team]: [{ overall, round, id, n, of }] } — each
//                                  team's average 7-round mock from user
//                                  picks only (teamMock): every pick it
//                                  holds in the current order, the player
//                                  users take most for it around that slot
//                                  (id null: no user picks near it yet; n:
//                                  his picks near it, of: all its picks
//                                  near it)
//     } } },
//     players: { [id]: { F, L, pos, s, sl } } — everyone named above }
// week: the last WEEK_DAYS days (Eastern time). Board spots are the sim
// board's (boardRanks — the class snapshots as they stand now).
export const INSIGHTS_DOC = "simInsights";
export const WEEK_DAYS = 7;
const TOP_PLAYERS = 10;
export const TOP_FAVORITES = 10;
// The selections a favorite needs.
export const FAVORITE_MIN = 10;
// Enough volume for the favorites to stand in for the most picked: a full list.
export const favoritesReady = (favorites) => (favorites || []).length >= TOP_FAVORITES;
// The sim board's positions (engine SIM_POSITIONS — kickers and punters
// aren't on it).
export const BOARD_POSITIONS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
const FIRST_ROUND = 32;
const WATCH = "WATCH";

// Today minus n−1 days, as the counters' YYYY-MM-DD (Eastern time).
const dayOf = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
export const sinceDay = (days, now = Date.now()) => dayOf(new Date(now - (days - 1) * 86400000));

// Most first; ties by key, so a list cut short never depends on the order
// the counter docs were read in (or on rolled-up days — simRollup.js).
const keyOrder = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byCount = (a, b) => b[1] - a[1] || keyOrder(a[0], b[0]);
const ranked = (counts) => Object.entries(counts).sort(byCount);

// The median of counted values ({ [value]: count }).
function medianOf(counts) {
  const values = Object.entries(counts).map(([v, n]) => [Number(v), n]).sort((a, b) => a[0] - b[0]);
  const total = values.reduce((t, [, n]) => t + n, 0);
  const at = (k) => { let seen = 0; for (const [v, n] of values) { seen += n; if (seen > k) return v; } return values[values.length - 1][0]; };
  return total % 2 ? at((total - 1) / 2) : (at(total / 2 - 1) + at(total / 2)) / 2;
}

// A class's board spots, as the sim's board ranks it (engine buildBoard:
// by class rank): rowsByPos { [pos]: class snapshot rows } → { [id]: rank }.
export function boardRanks(rowsByPos) {
  const rows = BOARD_POSITIONS.flatMap((pos) => rowsByPos[pos] || []).filter((r) => r.cr != null)
    .sort((a, b) => a.cr - b.cr || String(a.i).localeCompare(String(b.i)));
  return Object.fromEntries(rows.map((r, i) => [r.i, i + 1]));
}

// Each board player's position ({ [id]: pos }), from the same snapshot rows.
export function boardPositions(rowsByPos) {
  return Object.fromEntries(BOARD_POSITIONS.flatMap((pos) => (rowsByPos[pos] || []).map((r) => [r.i, pos])));
}

// One class's insights from its counter docs (already cut to the period).
// ranks: its board spots (boardRanks); order: its current first round
// ([{ Pick, Team, Traded }]); positions: boardPositions'.
function yearInsights(teamDocs, pickDocs, ranks = {}, favoriteMin = FAVORITE_MIN, order = [], positions = {}) {
  const teams = {};
  teamDocs.forEach((d) => Object.entries(d.t || {}).forEach(([t, n]) => { if (t !== WATCH) teams[t] = (teams[t] || 0) + n; }));
  const players = {};
  // Each player's picks by spots early ({ [id]: { [spots]: n } }).
  const early = {};
  const slots = {};
  // Each team's first-round picks: { [team]: { [id]: { [overall]: n } } }.
  const byTeam = {};
  // The same, every round (the team mocks).
  const allByTeam = {};
  pickDocs.forEach((d) => Object.entries(d.p || {}).forEach(([key, n]) => {
    const [overall, id] = [Number(key.slice(0, key.indexOf("_"))), key.slice(key.indexOf("_") + 1)];
    players[id] = (players[id] || 0) + n;
    if (ranks[id] != null) {
      const e = (early[id] = early[id] || {});
      e[ranks[id] - overall] = (e[ranks[id] - overall] || 0) + n;
    }
    if (d.team && overall >= 1) {
      const t = ((allByTeam[d.team] = allByTeam[d.team] || {})[id] = allByTeam[d.team][id] || {});
      t[overall] = (t[overall] || 0) + n;
    }
    if (overall >= 1 && overall <= FIRST_ROUND) {
      const slot = (slots[overall] = slots[overall] || {});
      slot[id] = (slot[id] || 0) + n;
      if (d.team) {
        const t = ((byTeam[d.team] = byTeam[d.team] || {})[id] = byTeam[d.team][id] || {});
        t[overall] = (t[overall] || 0) + n;
      }
    }
  }));
  return {
    teams: ranked(teams).map(([t, n]) => ({ t, n })),
    players: ranked(players).slice(0, TOP_PLAYERS).map(([id, n]) => ({ id, n })),
    favorites: Object.entries(early)
      .map(([id, e]) => ({ id, n: Object.values(e).reduce((a, b) => a + b, 0), median: medianOf(e) }))
      .filter((f) => f.n >= favoriteMin && f.median > 0)
      .sort((a, b) => b.median - a.median || b.n - a.n || keyOrder(a.id, b.id)).slice(0, TOP_FAVORITES),
    firstRound: order.length ? teamRound(order, byTeam, slots, positions) : communityRound(slots),
    teamMocks: teamMocks(order, allByTeam, positions),
  };
}

// Each team's average mock, from user picks only: every pick it holds in
// the current order (all rounds), in order, takes the player users take
// most for it around that slot — picks within MOCK_WINDOW of it, a pick
// SLOT_PULL away counting half — that it hasn't already taken. A position
// it's already taken counts half again for each (never a second QB). A
// slot with no user picks near it is left open (id null). Teams with no
// user picks at all are left out.
const MOCK_WINDOW = 32;
function teamMocks(order, allByTeam, positions = {}) {
  const out = {};
  Object.entries(allByTeam).forEach(([team, mine]) => {
    const held = order.filter((p) => (p.Traded || p.Team) === team).sort((a, b) => a.Pick - b.Pick);
    if (!held.length) return;
    const taken = new Set();
    const had = {};
    const mock = held.map((p) => {
      const near = Object.entries(mine).map(([id, at]) => {
        const close = Object.entries(at).filter(([o]) => Math.abs(o - p.Pick) <= MOCK_WINDOW);
        return [id, close.reduce((a, [, n]) => a + n, 0), close.reduce((a, [o, n]) => a + n / (1 + Math.abs(o - p.Pick) / SLOT_PULL), 0)];
      }).filter(([, n]) => n > 0);
      const of = near.reduce((a, [, n]) => a + n, 0);
      const best = near
        .filter(([id]) => !taken.has(id) && !(positions[id] === "QB" && had.QB))
        .map(([id, n, score]) => [id, n, score * 0.5 ** (had[positions[id]] || 0)])
        .sort((a, b) => b[2] - a[2] || b[1] - a[1] || keyOrder(a[0], b[0]))[0];
      const round = Number(p.Round) || Math.ceil(p.Pick / FIRST_ROUND);
      if (!best) return { overall: p.Pick, round, id: null, n: 0, of };
      taken.add(best[0]);
      if (positions[best[0]]) had[positions[best[0]]] = (had[positions[best[0]]] || 0) + 1;
      return { overall: p.Pick, round, id: best[0], n: best[1], of };
    });
    if (mock.some((m) => m.id)) out[team] = mock;
  });
  return out;
}

// The community's first round on the current order, tied to teams, not
// pick numbers — the order changes every week, and a slot's past picks
// were some other team's. Slot by slot, the team holding it takes the
// player users take most for it in round 1, still on the board; a pick
// made near this slot counts more than one made far from it (SLOT_PULL
// picks away counts half). A team with more than one first-rounder takes
// one player a position (positions: boardPositions') — a repeat only when
// it's all that's left, and never a second QB. A team with nobody left (or
// no picks yet) takes the slot's own most common pick, as communityRound.
const SLOT_PULL = 10;
function teamRound(order, byTeam, slots, positions = {}) {
  const taken = new Set();
  const had = {};
  const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  // The first of a ranked [[id, score]] list the team can take: a new
  // position first, then a repeat (not a QB).
  const choose = (list, team) => {
    const mine = had[team] || [];
    const open = list.filter(([id]) => !taken.has(id) && !(positions[id] === "QB" && mine.includes("QB")));
    return open.find(([id]) => !positions[id] || !mine.includes(positions[id])) || open[0] || null;
  };
  return [...order].filter((p) => p.Pick >= 1 && p.Pick <= FIRST_ROUND).sort((a, b) => a.Pick - b.Pick).flatMap((p) => {
    const team = p.Traded || p.Team;
    const mine = byTeam[team] || {};
    const take = (id) => { taken.add(id); (had[team] = had[team] || []).push(positions[id]); };
    const best = choose(Object.entries(mine)
      .map(([id, at]) => [id, Object.entries(at).reduce((a, [o, n]) => a + n / (1 + Math.abs(o - p.Pick) / SLOT_PULL), 0)])
      .sort(byCount), team);
    if (best) {
      take(best[0]);
      return [{ overall: p.Pick, team, id: best[0], n: total(mine[best[0]]), of: Object.values(mine).reduce((a, at) => a + total(at), 0) }];
    }
    const counts = slots[p.Pick] || {};
    const fallback = choose(ranked(counts), team);
    if (!fallback) return [];
    take(fallback[0]);
    return [{ overall: p.Pick, team, id: fallback[0], n: fallback[1], of: total(counts) }];
  });
}

// The community's first round by pick number alone (no order to go on):
// slot by slot, each takes its most common pick among the players still
// on the board. A slot whose every pick went earlier is left out.
function communityRound(slots) {
  const taken = new Set();
  return Object.keys(slots).map(Number).sort((a, b) => a - b).flatMap((overall) => {
    const counts = slots[overall];
    const best = ranked(counts).find(([id]) => !taken.has(id));
    if (!best) return [];
    taken.add(best[0]);
    return [{ overall, id: best[0], n: best[1], of: Object.values(counts).reduce((a, b) => a + b, 0) }];
  });
}

const sum = (docs) => docs.reduce((t, d) => ({ sims: t.sims + (d.sims || 0), completed: t.completed + (d.completed || 0), picks: t.picks + (d.picks || 0) }), { sims: 0, completed: 0, picks: 0 });

// The counter docs → the insights doc (without names: playerIds lists who
// to look up, withNames fills them in). teams / picks: draftSimTeams /
// draftSimPicks docs ({ year, day, … }); daily: draftSimDaily docs with
// their day ({ day, sims, completed, picks }); boards: { [year]: board
// spots (boardRanks) }; orders: { [year]: its current draft order (fetchDraft's
// picks — round 1 is used) }; positions: { [year]: boardPositions' };
// favoriteMin: the selections a favorite needs.
export function buildSimInsights({ teams = [], picks = [], daily = [], years, boards = {}, orders = {}, positions = {}, favoriteMin = FAVORITE_MIN, now = Date.now() }) {
  const week = sinceDay(WEEK_DAYS, now);
  const recent = (d) => d.day >= week;
  const out = {
    totals: { all: sum(daily), week: sum(daily.filter(recent)) },
    years: Object.fromEntries(years.map((y) => {
      const ty = teams.filter((d) => String(d.year) === String(y));
      const py = picks.filter((d) => String(d.year) === String(y));
      const ranks = boards[y] || boards[String(y)] || {};
      const order = orders[y] || orders[String(y)] || [];
      const pos = positions[y] || positions[String(y)] || {};
      return [String(y), { all: yearInsights(ty, py, ranks, favoriteMin, order, pos), week: yearInsights(ty.filter(recent), py.filter(recent), ranks, favoriteMin, order, pos), risers: communityRisers(py, week) }];
    })),
  };
  return out;
}

// Rising this week across every team (Community): each player's share of
// all user picks in the last WEEK_DAYS days against his share all time,
// hottest first. level 1–3 — how clear the jump is (the heat meter,
// components/draftSim/simKit.jsx Heat): the gain relative to where he was,
// trusted more with more picks behind it. t: the team users take him for
// most this week.
const RISER_MIN = 8;
const RISERS = 6;
export function communityRisers(pickDocs, week) {
  const all = {};
  const wk = {};
  const teamOf = {};
  let allN = 0;
  let wkN = 0;
  pickDocs.forEach((d) => Object.entries(d.p || {}).forEach(([key, n]) => {
    const id = key.slice(key.indexOf("_") + 1);
    if (!id) return;
    all[id] = (all[id] || 0) + n;
    allN += n;
    if (d.day >= week) {
      wk[id] = (wk[id] || 0) + n;
      wkN += n;
      if (d.team) { const t = (teamOf[id] = teamOf[id] || {}); t[d.team] = (t[d.team] || 0) + n; }
    }
  }));
  if (!wkN || !allN) return [];
  return Object.entries(wk).filter(([, n]) => n >= RISER_MIN).map(([id, n]) => {
    const now = n / wkN;
    const before = all[id] / allN;
    // The jump relative to where he was, times √picks (more picks, clearer
    // trend): it both ranks the list and sets the heat, so the hottest lead.
    return { id, n, now, before, delta: now - before, score: (now / before - 1) * Math.sqrt(n) };
  }).filter((r) => r.delta > 0).sort((a, b) => b.score - a.score || keyOrder(a.id, b.id))
    .map((r) => ({ ...r, level: r.score >= 6.5 ? 3 : r.score >= 3.5 ? 2 : 1 }))
    // Only the surging (user, 2026-12-11: "lets just show the hottest surging
    // players") — the hottest there are when no one's surging yet.
    .filter((r, i, all) => r.level === 3 || !all.some((x) => x.level === 3))
    .map((r) => ({ id: r.id, n: r.n, now: Math.round(r.now * 1e5) / 1e5, before: Math.round(r.before * 1e5) / 1e5, level: r.level, t: ranked(teamOf[r.id] || {})[0]?.[0] || null }))
    // No more than RISER_TEAM_MAX from one team (user, 2026-12-12), so one
    // team's fans can't fill the list; the next hottest take their spots.
    .filter(function capTeams(r) {
      if (!r.t) return true;
      this[r.t] = (this[r.t] || 0) + 1;
      return this[r.t] <= RISER_TEAM_MAX;
    }, {})
    .slice(0, RISERS);
}
const RISER_TEAM_MAX = 2;

// Every player an insights doc names.
export const playerIds = (insights) => [...new Set(Object.values(insights.years).flatMap((y) => [...(y.risers || []).map((r) => r.id), ...["all", "week"].flatMap((k) => [
  ...y[k].players.map((p) => p.id), ...y[k].favorites.map((p) => p.id), ...y[k].firstRound.map((p) => p.id),
  ...Object.values(y[k].teamMocks || {}).flatMap((m) => m.map((p) => p.id).filter(Boolean)),
])]))];

// players docs ({ id, First, Last, Position, School, Slug }) → the doc's names.
export const withNames = (insights, docs) => ({
  ...insights,
  players: Object.fromEntries(docs.filter(Boolean).map((p) => [p.id, { F: p.First || "", L: p.Last || "", pos: p.Position || "", s: p.School || "", sl: p.Slug || "" }])),
});

// ── Per-team sim profiles (the team hubs, /draftsim/{team}) ──
// compSnapshots/simTeam_{year}_{TEAM} — what users draft when they sim as
// that team (user, 2026-12-11: "draftsim/nyj will now basically show only
// the jets sim pick breakdowns"), from the same user-pick counters. Built
// with simInsights (scripts/buildSimInsights.mjs). Counts only, no users.
//   { version, year, team, builtAt,
//     all, week: {
//       sims: times users drafted as the team, rank: its place among the 32
//         by that (null with none), picks: users' picks for it,
//       firstPick: { overall, of, top: [{ id, n }] } — who users take at its
//         first pick in the current order (picks within FIRST_WINDOW of it)
//       mock: [{ overall, round, id, n, of }] — its average mock (teamMocks)
//       positions: { [pos]: n } — every pick, by board position
//       rounds: [{ [pos]: n }] × 4 — Round 1, Round 2, Round 3, Day 3
//       most: [{ id, n, avg, board }] — most drafted (avg: average pick,
//         board: his board spot now)
//       reaches: [{ id, n, median }] — taken furthest ahead of the board
//         (median spots early, TEAM_MIN picks at least)
//       steals: [{ id, n, median }] — taken furthest after it (median spots late)
//     },
//     players: { [id]: { F, L, pos, s, sl, lg, h } } — everyone named above
//       (lg: dark-background school logo, h: headshot),
//     held: [overall] — the team's picks in the current order,
//     table: "id:n:avg,…" — every player its fans have drafted, all time
//       (n picks, avg: average pick) — the Targets tab and its search
//       (utils/draftSim/targets.js; user, 2026-12-18) }
export const simTeamDoc = (year, team) => `simTeam_${year}_${team}`;
// A team's risers (simTeam doc) — its sim page and its mock page's Draft Sim
// card: players whose share of the team's picks is up most this week over all time.
export function teamRisers(doc) {
  const week = doc?.week;
  const all = doc?.all;
  if (!week?.picks || !all?.picks) return [];
  const allShare = Object.fromEntries(all.most.map((m) => [m.id, m.n / all.picks]));
  const floor = all.most.length ? all.most[all.most.length - 1].n / all.picks : 0;
  return week.most.filter((m) => m.n >= 3).map((m) => ({ ...m, now: m.n / week.picks, before: allShare[m.id] ?? floor }))
    .map((m) => ({ ...m, delta: m.now - m.before })).filter((m) => m.delta > 0.005)
    // How clear the trend is: the jump in share, trusted more with more picks
    // behind it. The hottest lead, then the biggest jump.
    .map((m) => ({ ...m, level: m.delta >= 0.03 && m.n >= 8 ? 3 : m.delta >= 0.018 && m.n >= 5 ? 2 : 1 }))
    .sort((a, b) => b.level - a.level || b.delta - a.delta).slice(0, 4);
}
const FIRST_WINDOW = 4;
const TEAM_TOP = 10;
const TEAM_LIST = 5;
const TEAM_MIN = 3;
// Round 1, Round 2, Round 3, Day 3.
export const ROUND_GROUPS = ["Round 1", "Round 2", "Round 3", "Day 3"];
const roundGroup = (overall) => Math.min(4, Math.ceil(overall / FIRST_ROUND)) - 1;

function teamProfile(team, teamDocs, pickDocs, ranks, positions, order) {
  const simsBy = {};
  teamDocs.forEach((d) => Object.entries(d.t || {}).forEach(([t, n]) => { if (t !== WATCH) simsBy[t] = (simsBy[t] || 0) + n; }));
  const sims = simsBy[team] || 0;
  const rank = sims ? ranked(simsBy).findIndex(([t]) => t === team) + 1 : null;
  const at = {};
  let picks = 0;
  pickDocs.filter((d) => d.team === team).forEach((d) => Object.entries(d.p || {}).forEach(([key, n]) => {
    const cut = key.indexOf("_");
    const overall = Number(key.slice(0, cut));
    const id = key.slice(cut + 1);
    if (!id || !(overall >= 1)) return;
    picks += n;
    const a = (at[id] = at[id] || {});
    a[overall] = (a[overall] || 0) + n;
  }));
  const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const positionsN = {};
  const rounds = ROUND_GROUPS.map(() => ({}));
  Object.entries(at).forEach(([id, o]) => {
    const pos = positions[id] || "Other";
    Object.entries(o).forEach(([overall, n]) => {
      positionsN[pos] = (positionsN[pos] || 0) + n;
      const r = rounds[roundGroup(Number(overall))];
      r[pos] = (r[pos] || 0) + n;
    });
  });
  const held = order.filter((p) => (p.Traded || p.Team) === team).sort((a, b) => a.Pick - b.Pick);
  const first = held[0]?.Pick || null;
  const near = first ? Object.entries(at).map(([id, o]) => [id, total(Object.fromEntries(Object.entries(o).filter(([ov]) => Math.abs(ov - first) <= FIRST_WINDOW)))]).filter(([, n]) => n > 0) : [];
  const median = (id, dir) => {
    const spots = {};
    Object.entries(at[id]).forEach(([overall, n]) => { const s = dir * (ranks[id] - overall); spots[s] = (spots[s] || 0) + n; });
    return medianOf(spots);
  };
  const graded = Object.keys(at).filter((id) => ranks[id] != null && total(at[id]) >= TEAM_MIN);
  const listBy = (dir) => graded.map((id) => ({ id, n: total(at[id]), median: median(id, dir) }))
    .filter((x) => x.median > 0).sort((a, b) => b.median - a.median || b.n - a.n || keyOrder(a.id, b.id)).slice(0, TEAM_LIST);
  return {
    sims, rank, picks,
    firstPick: { overall: first, of: near.reduce((a, [, n]) => a + n, 0), top: near.sort(byCount).slice(0, TEAM_LIST).map(([id, n]) => ({ id, n })) },
    mock: (held.length && Object.keys(at).length ? teamMocks(order, { [team]: at }, positions)[team] : null) || [],
    positions: positionsN,
    rounds,
    most: ranked(Object.fromEntries(Object.entries(at).map(([id, o]) => [id, total(o)]))).slice(0, TEAM_TOP).map(([id, n]) => ({
      id, n, avg: Math.round(Object.entries(at[id]).reduce((a, [ov, k]) => a + ov * k, 0) / n), board: ranks[id] ?? null,
    })),
    reaches: listBy(1),
    steals: listBy(-1),
  };
}

// Every team's profile for one class: { [TEAM]: { all, week } } (without
// names — teamPlayerIds lists who to look up). teams: the 32 abbreviations.
export function buildSimTeams({ teams: teamDocs = [], picks: pickDocs = [], year, teamList, ranks = {}, positions = {}, order = [], now = Date.now() }) {
  const week = sinceDay(WEEK_DAYS, now);
  const recent = (d) => d.day >= week;
  const ty = teamDocs.filter((d) => String(d.year) === String(year));
  const py = pickDocs.filter((d) => String(d.year) === String(year));
  const tw = ty.filter(recent);
  const pw = py.filter(recent);
  return Object.fromEntries(teamList.map((t) => [t, {
    all: teamProfile(t, ty, py, ranks, positions, order),
    week: teamProfile(t, tw, pw, ranks, positions, order),
    held: order.filter((p) => (p.Traded || p.Team) === t).map((p) => Number(p.Pick)).filter((n) => n >= 1).sort((a, b) => a - b),
    table: teamTable(t, py),
  }]));
}
// A team's fans' every pick, packed: "id:n:avg" (most first).
function teamTable(team, pickDocs) {
  const acc = {};
  pickDocs.filter((d) => d.team === team).forEach((d) => Object.entries(d.p || {}).forEach(([key, n]) => {
    const cut = key.indexOf("_");
    const overall = Number(key.slice(0, cut));
    const id = key.slice(cut + 1);
    if (!id || !(overall >= 1)) return;
    const a = (acc[id] = acc[id] || { n: 0, sum: 0 });
    a.n += n;
    a.sum += overall * n;
  }));
  return Object.entries(acc).sort((a, b) => b[1].n - a[1].n || keyOrder(a[0], b[0]))
    .map(([id, a]) => `${id}:${a.n}:${Math.round(a.sum / a.n)}`).join(",");
}

// ── The class index (the Targets tab's search and pick-by-pick targets) ──
// compSnapshots/simIndex_{year}: every board player with his league-wide
// sim numbers, one line each — "id|First Last|pos|school|slug|rank|n|med|
// lo|hi" (n: user picks of him, any team; med / lo / hi: median, 25th and
// 75th percentile pick — blank with none), board order.
export const simIndexDoc = (year) => `simIndex_${year}`;
export function buildSimIndex(rowsByPos, ranks, simPlayers) {
  const lines = [];
  BOARD_POSITIONS.forEach((pos) => (rowsByPos[pos] || []).forEach((r) => {
    if (!r.i || ranks[r.i] == null) return;
    const sp = simPlayers?.players?.[r.i];
    const clean = (v) => String(v || "").replace(/[|\n]/g, " ");
    lines.push([ranks[r.i], [r.i, clean(`${r.F || ""} ${r.L || ""}`.trim()), pos, clean(r.s), clean(r.sl), ranks[r.i], sp?.n || 0, sp?.med ?? "", sp?.lo ?? "", sp?.hi ?? ""].join("|")]);
  }));
  return { rows: lines.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join("\n") };
}
export const teamPlayerIds = (profile) => [...new Set(["all", "week"].flatMap((k) => {
  const p = profile[k];
  return [...p.firstPick.top, ...p.mock, ...p.most, ...p.reaches, ...p.steals].map((x) => x.id).filter(Boolean);
}))];

// ── Per-player sim summaries (the player news pages, the player page's sim card) ──
// compSnapshots/simPlayers_{year} — where users draft each player in the
// Draft Sim, from the same user-pick counters (draftSimPicks; the CPU's
// picks aren't counted). Built with simInsights (scripts/buildSimInsights.mjs).
//   { version, year, builtAt, picks: all user picks in the class,
//     players: { [id]: {
//       n: his user picks, w: of them in the last WEEK_DAYS days,
//       r: [7] picks by round (32 a round; round 7 holds anything later),
//       t: [{ t: team, n }] the teams users take him for, most first (TOP_TEAMS;
//          objects — Firestore can't store arrays in arrays),
//       med / lo / hi: median, 25th and 75th percentile pick,
//       avg: average draft position (one decimal),
//       tn / tnN: the teams users take him for that hold a pick in [lo, hi]
//          in today's order (top 3), and all their picks of him (the share's
//          base),
//     } } }
export const simPlayersDoc = (year) => `simPlayers_${year}`;
const SIM_ROUND = 32;
const TOP_TEAMS = 8;
function percentileOf(counts, q) {
  const values = Object.entries(counts).map(([v, n]) => [Number(v), n]).sort((a, b) => a[0] - b[0]);
  const total = values.reduce((t, [, n]) => t + n, 0);
  const k = Math.max(0, Math.ceil(q * total) - 1);
  let seen = 0;
  for (const [v, n] of values) { seen += n; if (seen > k) return v; }
  return values.length ? values[values.length - 1][0] : null;
}
// order: the class's current draft order ([{ Pick, Team, Traded }]) — the
// teams that hold a pick in his usual range today (tn).
const NFL_ABBR = /^[A-Z]{2,3}$/;
export function buildSimPlayers(picks, year, now = Date.now(), order = []) {
  const holder = {};
  order.forEach((p) => { if (p?.Pick) holder[p.Pick] = p.Traded || p.Team; });
  const week = sinceDay(WEEK_DAYS, now);
  const acc = {};
  let total = 0;
  picks.filter((d) => String(d.year) === String(year)).forEach((d) => Object.entries(d.p || {}).forEach(([key, n]) => {
    const cut = key.indexOf("_");
    const overall = Number(key.slice(0, cut));
    const id = key.slice(cut + 1);
    if (!id || !(overall >= 1)) return;
    total += n;
    const a = (acc[id] = acc[id] || { n: 0, w: 0, r: [0, 0, 0, 0, 0, 0, 0], t: {}, o: {} });
    a.n += n;
    if (d.day >= week) a.w += n;
    a.r[Math.min(7, Math.ceil(overall / SIM_ROUND)) - 1] += n;
    if (d.team) a.t[d.team] = (a.t[d.team] || 0) + n;
    a.o[overall] = (a.o[overall] || 0) + n;
  }));
  const players = Object.fromEntries(Object.entries(acc).map(([id, a]) => {
    const lo = percentileOf(a.o, 0.25);
    const hi = percentileOf(a.o, 0.75);
    // The teams that can still take him there: a pick in [lo, hi] in today's
    // order (a pick that changed hands mid-season — No. 1 Titans → Chargers —
    // leaves only its holder now). No order: every NFL team he went to.
    const inRange = new Set();
    for (let k = lo; k <= hi; k += 1) if (holder[k]) inRange.add(holder[k]);
    const nfl = ranked(a.t).filter(([t]) => NFL_ABBR.test(t));
    const now = inRange.size ? nfl.filter(([t]) => inRange.has(t)) : nfl;
    return [id, {
      n: a.n, w: a.w, r: a.r, t: nfl.slice(0, TOP_TEAMS).map(([t, n]) => ({ t, n })),
      med: medianOf(a.o), lo, hi,
      // avg: his average draft position (the player page's sim card).
      avg: Math.round((10 * Object.entries(a.o).reduce((t, [o, n]) => t + Number(o) * n, 0)) / a.n) / 10,
      tn: now.slice(0, 3).map(([t, n]) => ({ t, n })), tnN: now.reduce((t, [, n]) => t + n, 0),
    }];
  }));
  return { year: String(year), picks: total, players };
}

// ── Fan picks by pick number (the sim's War Room, under the staff's picks) ──
// compSnapshots/simSlots_{year} — for every pick in the class's current
// order, who users take around it: as the team that holds it now (t), and
// as anyone (a). A pick's window is SLOT_NEAR picks either side in round 1,
// SLOT_NEAR_LATER after; most picks first (as the team pages rank them).
// The sim shows the ones still on the board.
//   { version, year, builtAt, slots: { [overall]: {
//       team, t: [{ id, n }], tOf, a: [{ id, n }], aOf } } }
export const simSlotsDoc = (year) => `simSlots_${year}`;
// Round 1's window is the team pages' (FIRST_WINDOW), so a team's first
// pick reads the same in the War Room as on its All Time view.
const SLOT_NEAR = FIRST_WINDOW;
const SLOT_NEAR_LATER = 5;
const SLOT_LIST = 8;
export function buildSimSlots(picks, year, order = []) {
  // [overall, team, id, n] for every user pick in the class.
  const rows = [];
  picks.filter((d) => String(d.year) === String(year)).forEach((d) => Object.entries(d.p || {}).forEach(([key, n]) => {
    const cut = key.indexOf("_");
    const overall = Number(key.slice(0, cut));
    const id = key.slice(cut + 1);
    if (id && overall >= 1) rows.push([overall, d.team || "", id, n]);
  }));
  const top = (list, at) => {
    const acc = {};
    let of = 0;
    list.forEach(([o, , id, n]) => {
      const a = (acc[id] = acc[id] || { n: 0, s: 0 });
      a.n += n;
      a.s += n / (1 + Math.abs(o - at));
      of += n;
    });
    return { list: Object.entries(acc).sort((x, y) => y[1].n - x[1].n || (Math.abs(y[1].s - x[1].s) > 1e-9 ? y[1].s - x[1].s : 0) || keyOrder(x[0], y[0])).slice(0, SLOT_LIST).map(([id, a]) => ({ id, n: a.n })), of };
  };
  const slots = {};
  order.forEach((p) => {
    const at = Number(p.Pick);
    if (!(at >= 1)) return;
    const team = p.Traded || p.Team || "";
    const near = at <= FIRST_ROUND ? SLOT_NEAR : SLOT_NEAR_LATER;
    const inWindow = rows.filter(([o]) => Math.abs(o - at) <= near);
    const t = top(inWindow.filter(([, tm]) => tm === team), at);
    const a = top(inWindow, at);
    if (!a.of) return;
    slots[at] = { team, t: t.list, tOf: t.of, a: a.list, aOf: a.of };
  });
  return { year: String(year), slots };
}
export const slotPlayerIds = (doc) => [...new Set(Object.values(doc.slots).flatMap((x) => [...x.t, ...x.a].map((p) => p.id)))];

// ── Fan Influence (the CPU's fan pull; engine.js FAN_PULL) ──
// compSnapshots/simFanPull_{year} (user, 2026-12-18): what each team's
// fans draft, for CPU teams to lean toward. Human picks only (these
// counters never hold the CPU's), so the CPU can't learn from itself.
//   { version, year, builtAt, picks: user picks in the class, week,
//     teams: { [team]: "id:f,id:f" }, surge: "id:g,id:g" }
// f: the body of the season — a team's fans' picks of him against what
// every fan takes around the same picks (so drafting at No. 5 doesn't
// read as loving the No. 5 player), ln((seen + FAN_PRIOR) / (expected +
// FAN_PRIOR)), FAN_MIN_SEEN picks or more, held to FAN_MAX. g (0 … 1): this
// week far over his share before it — enough picks and a clear jump
// (SURGE_*) — the one recent signal, so only a real surge moves him. With
// ranks (the class board, { id: rank }), a surge also needs picks from
// before this week (SURGE_MIN_BEFORE — not just new on the board) and fans
// taking him well ahead of his board rank now, past the usual lead every
// player gets (users can only take a player before the CPU does): a board
// move alone isn't a surge — the CPU already reads the board.
// Recency (user, 2026-12-21): every pick counts by its age — half as much
// every FAN_HALF_LIFE days, the rolled-up old days (dated "0000-00-00") at
// FAN_OLD_WEIGHT — so last week leads but older weeks still add sample.
// value: "id:v,…" (with ranks) — the league's fan value, v in board spots
// (+ earlier, − later): his recency-weighted median pick against his board
// rank, after the usual lead every player gets (the median ratio), a share
// (FAN_VALUE_SHARE) of the gap, held to ± max(2, 10% of his rank). It
// reads where fans take a player, never which pick number or team — so it
// carries over when the draft order changes (user, 2026-12-21).
export const simFanPullDoc = (year) => `simFanPull_${year}`;
const FAN_PRIOR = 4;
const FAN_MIN_SEEN = 3;
const FAN_MIN = 0.15;
const FAN_MAX = Math.log(4);
const FAN_LIST = 150;
const FAN_NEAR = 3;
const FAN_NEAR_LATER = 6;
export const FAN_HALF_LIFE = 14;
export const FAN_OLD_WEIGHT = 0.2;
export const FAN_VALUE_MIN = 8;
export const FAN_VALUE_SHARE = 0.25;
const FAN_VALUE_FLOOR = 0.5;
export const fanWeight = (day, now = Date.now()) => {
  if (!day || day < "1000") return FAN_OLD_WEIGHT;
  const age = Math.max(0, (now - Date.parse(`${day}T12:00:00Z`)) / 86400000);
  return Math.max(FAN_OLD_WEIGHT, 0.5 ** (age / FAN_HALF_LIFE));
};
const weightedMedian = (list) => {
  const v = [...list].sort((a, b) => a[0] - b[0]);
  const half = v.reduce((t, [, w]) => t + w, 0) / 2;
  let acc = 0;
  for (const [x, w] of v) { acc += w; if (acc >= half) return x; }
  return v.length ? v[v.length - 1][0] : 0;
};
export const SURGE_MIN_WEEK = 12;
export const SURGE_RATIO = 1.6;
export const SURGE_Z = 3;
export const SURGE_MIN_BEFORE = 15;
const SURGE_LEAD = (rank) => Math.max(6, 0.12 * rank);
const median = (list) => { const v = [...list].sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : 0; };
const r2 = (v) => Math.round(v * 100) / 100;
// debug: an array to collect every share-jump candidate in (dry runs).
export function buildFanPull(picks, year, now = Date.now(), ranks = null, debug = null) {
  const week = sinceDay(WEEK_DAYS, now);
  const rows = [];
  picks.filter((d) => String(d.year) === String(year)).forEach((d) => Object.entries(d.p || {}).forEach(([key, n]) => {
    const cut = key.indexOf("_");
    const overall = Number(key.slice(0, cut));
    const id = key.slice(cut + 1);
    if (id && overall >= 1 && n > 0) rows.push({ o: overall, team: d.team || "", id, n, w: n * fanWeight(d.day, now), recent: d.day >= week });
  }));
  // Every fan's picks at each pick number (recency-weighted).
  const at = {};
  rows.forEach((r) => { const a = (at[r.o] = at[r.o] || {}); a[r.id] = (a[r.id] || 0) + r.w; });
  const nearCache = {};
  const nearDist = (o) => {
    if (nearCache[o]) return nearCache[o];
    const w = o <= FIRST_ROUND ? FAN_NEAR : FAN_NEAR_LATER;
    const acc = {};
    let tot = 0;
    for (let k = o - w; k <= o + w; k += 1) {
      for (const [id, n] of Object.entries(at[k] || {})) { acc[id] = (acc[id] || 0) + n; tot += n; }
    }
    nearCache[o] = { acc, tot };
    return nearCache[o];
  };
  // Teams: seen vs expected at the picks they made.
  const byTeam = {};
  rows.filter((r) => /^[A-Z]{2,3}$/.test(r.team)).forEach((r) => {
    const t = (byTeam[r.team] = byTeam[r.team] || { seen: {}, raw: {}, slots: {} });
    t.seen[r.id] = (t.seen[r.id] || 0) + r.w;
    t.raw[r.id] = (t.raw[r.id] || 0) + r.n;
    t.slots[r.o] = (t.slots[r.o] || 0) + r.w;
  });
  const teams = {};
  Object.entries(byTeam).sort((a, b) => keyOrder(a[0], b[0])).forEach(([team, t]) => {
    const expected = {};
    Object.entries(t.slots).forEach(([o, n]) => {
      const { acc, tot } = nearDist(Number(o));
      if (tot) Object.entries(acc).forEach(([id, c]) => { expected[id] = (expected[id] || 0) + (n * c) / tot; });
    });
    const list = Object.entries(t.seen)
      .filter(([id]) => t.raw[id] >= FAN_MIN_SEEN)
      .map(([id, n]) => [id, Math.min(FAN_MAX, Math.log((n + FAN_PRIOR) / ((expected[id] || 0) + FAN_PRIOR)))])
      .filter(([, f]) => f >= FAN_MIN)
      .sort((a, b) => b[1] - a[1] || keyOrder(a[0], b[0]))
      .slice(0, FAN_LIST);
    if (list.length) teams[team] = list.map(([id, f]) => `${id}:${r2(f)}`).join(",");
  });
  // Surge: this week's share against the share before it.
  let total = 0;
  let weekTotal = 0;
  const all = {};
  const recent = {};
  const weekAt = {};
  rows.forEach((r) => {
    total += r.n;
    all[r.id] = (all[r.id] || 0) + r.n;
    if (r.recent) {
      weekTotal += r.n;
      recent[r.id] = (recent[r.id] || 0) + r.n;
      const list = (weekAt[r.id] = weekAt[r.id] || []);
      for (let i = 0; i < r.n; i += 1) list.push(r.o);
    }
  });
  // Each player's lead this week: board rank − his median pick; the usual
  // lead, over everyone with enough picks.
  const leadOf = (id) => (ranks?.[id] ? ranks[id] - median(weekAt[id] || []) : null);
  const usual = ranks ? median(Object.keys(recent).filter((id) => recent[id] >= SURGE_MIN_WEEK && ranks[id]).map(leadOf)) : 0;
  const beforeTotal = total - weekTotal;
  const surge = [];
  if (weekTotal && beforeTotal) {
    Object.entries(recent).forEach(([id, w]) => {
      if (w < SURGE_MIN_WEEK) return;
      const base = Math.max((all[id] - w) / beforeTotal, 0.5 / beforeTotal);
      const ratio = w / weekTotal / base;
      const z = (w - weekTotal * base) / Math.sqrt(weekTotal * base);
      if (ratio < SURGE_RATIO || z < SURGE_Z) return;
      if (ranks && debug) debug.push({ id, w, before: all[id] - w, ratio: r2(ratio), z: r2(z), rank: ranks[id], lead: ranks[id] ? r2(leadOf(id) - usual) : null });
      if (ranks) {
        if (!ranks[id] || all[id] - w < SURGE_MIN_BEFORE) return;
        if (leadOf(id) - usual < SURGE_LEAD(ranks[id])) return;
      }
      surge.push([id, r2(Math.min(1, 0.25 + (ratio - SURGE_RATIO) / 2.4))]);
    });
  }
  surge.sort((a, b) => b[1] - a[1] || keyOrder(a[0], b[0]));
  // Fan value: where fans take him (weighted median) against his board rank.
  const value = [];
  if (ranks) {
    const at2 = {};
    rows.forEach((r) => { const a = (at2[r.id] = at2[r.id] || { n: 0, list: [] }); a.n += r.n; a.list.push([r.o, r.w]); });
    const cands = Object.entries(at2).filter(([id, a]) => a.n >= FAN_VALUE_MIN && ranks[id]).map(([id, a]) => [id, weightedMedian(a.list)]);
    const usualRatio = median(cands.map(([id, m]) => m / ranks[id]));
    if (usualRatio > 0) {
      cands.forEach(([id, m]) => {
        const rank = ranks[id];
        const cap = Math.max(2, 0.1 * rank);
        const v = Math.max(-cap, Math.min(cap, FAN_VALUE_SHARE * (rank - m / usualRatio)));
        if (Math.abs(v) >= FAN_VALUE_FLOOR) value.push([id, r2(v)]);
      });
    }
    value.sort((a, b) => b[1] - a[1] || keyOrder(a[0], b[0]));
  }
  return { year: String(year), picks: total, week: weekTotal, teams, surge: surge.map(([id, g]) => `${id}:${g}`).join(","), value: value.map(([id, v]) => `${id}:${v}`).join(",") };
}
// The doc as the engine reads it: { teams: { [team]: { [id]: f } }, surge: { [id]: g }, value: { [id]: v } }.
const unpack = (s) => Object.fromEntries(String(s || "").split(",").filter(Boolean).map((x) => { const i = x.lastIndexOf(":"); return [x.slice(0, i), Number(x.slice(i + 1)) || 0]; }));
export function unpackFanPull(doc) {
  if (!doc?.teams) return null;
  return { teams: Object.fromEntries(Object.entries(doc.teams).map(([t, s]) => [t, unpack(s)])), surge: unpack(doc.surge), value: unpack(doc.value) };
}
