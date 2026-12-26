// src/utils/instagram/fanStats.js
//
// The Weekly Mock carousel's community slide (posts.js statsSlideSvg): what
// Draft Sim users did the week before the mock was published, read the way
// scripts/buildWeeklyFanPulse.js reads it — the 7 days ending the day before
// publishedAt (Eastern), from the admin-only counters:
//   draftSimPicks  { year, team, day, p: { "{overall}_{playerId}": n } }
//   draftSimTeams  { year, day, t: { [team]: sims } }
//   draftSimDaily  doc id = day: { sims, completed, picks } (every class)
// and the week before that (risers / fallers, the totals' change).
//
// Order-free (user, 2026-12-21): the draft order moves week to week, so
// nothing here is "who went at No. X" — players by how often and how early
// fans took them (fan ADP), teams by the sims run as them and their fans'
// picks by round.
//
// Pure: raw docs' data in, plain objects out (the admin page loads the docs
// with the client SDK, scripts/renderInstagram.mjs with the Admin SDK).
//
//   fanWindow(publishedAt)          { from, to, prevFrom, prevTo } (YYYY-MM-DD)
//   fanWeek({ year, picks, prevPicks, teams, daily, prevDaily })
//                                   the week's tallies
//   fanStatOptions(fw, { mock, people, branding })
//                                   every stat the slide can show, best first
//   recommendStats(options, n)      the slide's suggested keys

export const STAT_SLOTS = 5;
const WINDOW_DAYS = 7;
// The fewest picks a player needs (each week) to rank in a stat built on
// his ADP — fewer is noise.
const ADP_MIN = 12;
// The fewest round-1 picks a team's fans need for its consensus to count.
const CONSENSUS_MIN = 20;
const POSITIONS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];

const dayOf = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// The mock's fan week and the week before it.
export function fanWindow(publishedAt) {
  const when = publishedAt?.toDate ? publishedAt.toDate() : publishedAt instanceof Date ? publishedAt : new Date(publishedAt || Date.now());
  const to = addDays(dayOf(when), -1);
  const from = addDays(to, -(WINDOW_DAYS - 1));
  return { from, to, prevTo: addDays(from, -1), prevFrom: addDays(from, -WINDOW_DAYS) };
}

// One week's picks → { classPicks, players: { id: { n, adp } }, byTeam: { team: { picks, ids, r1: { of, ids } } } }.
function tallyPicks(docs, year) {
  const players = {};
  const byTeam = {};
  let classPicks = 0;
  (docs || []).forEach((x) => {
    if (String(x.year) !== String(year)) return;
    Object.entries(x.p || {}).forEach(([key, n]) => {
      const cut = key.indexOf("_");
      const overall = Number(key.slice(0, cut));
      const id = key.slice(cut + 1);
      if (!id || !(overall >= 1) || !(n > 0)) return;
      classPicks += n;
      const p = players[id] || (players[id] = { n: 0, sum: 0 });
      p.n += n;
      p.sum += overall * n;
      if (!x.team) return;
      const t = byTeam[x.team] || (byTeam[x.team] = { picks: 0, ids: {}, r1: { of: 0, ids: {} } });
      t.picks += n;
      t.ids[id] = (t.ids[id] || 0) + n;
      // Round 1 by pick number's range (the round boundaries hardly move).
      if (overall <= 32) { t.r1.of += n; t.r1.ids[id] = (t.r1.ids[id] || 0) + n; }
    });
  });
  Object.values(players).forEach((p) => { p.adp = Math.round((p.sum / p.n) * 10) / 10; delete p.sum; });
  return { classPicks, players, byTeam };
}

const sumDaily = (docs) => (docs || []).reduce((a, x) => ({ sims: a.sims + (x.sims || 0), completed: a.completed + (x.completed || 0), picks: a.picks + (x.picks || 0) }), { sims: 0, completed: 0, picks: 0 });

export function fanWeek({ year, picks = [], prevPicks = [], teams = [], daily = [], prevDaily = [], from = "", to = "" }) {
  const now = tallyPicks(picks, year);
  const prev = tallyPicks(prevPicks, year);
  const sims = {};
  (teams || []).forEach((x) => {
    if (String(x.year) !== String(year)) return;
    Object.entries(x.t || {}).forEach(([t, n]) => { if (/^[A-Z]{2,3}$/.test(t) && t !== "WATCH") sims[t] = (sims[t] || 0) + (n || 0); });
  });
  return {
    year: String(year), from, to,
    totals: { ...sumDaily(daily), classPicks: now.classPicks },
    prevTotals: { ...sumDaily(prevDaily), classPicks: prev.classPicks },
    players: now.players, prevPlayers: prev.players, byTeam: now.byTeam, sims,
  };
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const plusMinus = (n) => (n > 0 ? `+${n}` : `${n}`);
const nickname = (branding, t) => branding?.[t]?.Team || t;
const fmtAdp = (v) => (v == null ? "" : Number(v).toFixed(1));

// Every stat the slide can show → [{ key, group, label, title, item, score }],
// best first. item: what statsSlideSvg draws —
//   { kind: "player", id, team (an NFL team for his color, logo), value,
//     unit, detail, also }  or  { kind: "team", team, value, unit, detail, also }
// label: the admin's menu text. mock: week.picks (overall, round, owner,
// player.id); people: { [id]: { F, L, pos, s } } (the class snapshots'
// rows); branding: the nfl docs by abbr.
export function fanStatOptions(fw, { mock = [], people = {}, branding = {} } = {}) {
  if (!fw) return [];
  const mockOf = Object.fromEntries((mock || []).filter((p) => p.player?.id).map((p) => [p.player.id, p]));
  const nameOf = (id) => { const r = people[id] || {}; const m = mockOf[id]?.player || {}; return `${r.F || m.First || ""} ${r.L || m.Last || ""}`.replace(/\s+/g, " ").trim(); };
  const known = (id) => !!nameOf(id);
  const posOf = (id) => people[id]?.pos || mockOf[id]?.player?.Position || "";
  const schoolOf = (id) => people[id]?.s || mockOf[id]?.player?.School || "";
  const bio = (id) => [posOf(id), schoolOf(id)].filter(Boolean).join(" · ");
  // The team whose fans took him most → [team, times].
  const topTeamOf = (id) => Object.entries(fw.byTeam).map(([t, v]) => [t, v.ids[id] || 0]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || ["", 0];
  const ranked = Object.entries(fw.players).filter(([id]) => known(id)).sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]));
  const out = [];
  // A player's row shows no NFL team (user, 2026-12-26) — except Most
  // drafted, which is the team–player link: the team that took him most.
  const player = (key, group, title, id, value, unit, detail, also, score, team = "") => out.push({
    key, group, title, score,
    label: `${title.charAt(0)}${title.slice(1).toLowerCase().replace(/\b(qb|rb|wr|te|ol|dl|edge|lb|db)\b/, (x) => x.toUpperCase())}: ${nameOf(id)} (${value} ${unit.toLowerCase()})`,
    item: { kind: "player", id, team, name: nameOf(id), bio: bio(id), value: String(value), unit, detail, also },
  });
  const alsoOf = (list, fmt) => list.slice(1, 3).map(fmt).filter(Boolean);

  // Most drafted — and where to: the team that took him most.
  if (ranked.length) {
    const [id, p] = ranked[0];
    const [t, tn] = topTeamOf(id);
    player("drafted", "Players", "MOST DRAFTED", id, p.n.toLocaleString("en-US"), "TIMES DRAFTED",
      t ? `${bio(id)} · TO THE ${up(nickname(branding, t))} ${tn} TIMES` : `${bio(id)} · FAN ADP ${fmtAdp(p.adp)}`,
      alsoOf(ranked, ([i, x]) => `${nameOf(i)} ${x.n}`), 95, t);
  }

  // The most popular team: the most sims run as them.
  const teamList = Object.entries(fw.sims).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (teamList.length) {
    const [t, n] = teamList[0];
    const picks = fw.byTeam[t]?.picks || 0;
    out.push({
      key: "team", group: "Teams", title: "MOST POPULAR TEAM", score: 100,
      label: `Most popular team: ${nickname(branding, t)} (${n} sims)`,
      item: {
        kind: "team", team: t, name: [branding[t]?.City, branding[t]?.Team].filter(Boolean).join(" ") || t, value: n.toLocaleString("en-US"), unit: "SIMS RUN",
        detail: picks ? `${picks.toLocaleString("en-US")} PICKS MADE AS THE ${up(nickname(branding, t))}` : "", also: alsoOf(teamList, ([x, c]) => `${nickname(branding, x)} ${c}`),
      },
    });
  }

  // Fan ADP week over week (enough picks both weeks).
  const moved = Object.entries(fw.players)
    .filter(([id, p]) => known(id) && p.n >= ADP_MIN && fw.prevPlayers[id]?.n >= ADP_MIN)
    .map(([id, p]) => [id, Math.round(fw.prevPlayers[id].adp - p.adp), p.adp, fw.prevPlayers[id].adp]);
  // Ranked by spots over the square root of where he was: ten spots in
  // round 1 says more than ten on day 3.
  const weight = (m) => m[1] / Math.sqrt(Math.max(4, m[3]));
  const risers = moved.filter((m) => m[1] > 0).sort((a, b) => weight(b) - weight(a));
  const fallers = moved.filter((m) => m[1] < 0).sort((a, b) => weight(a) - weight(b));
  if (risers.length) {
    const [id, d, now, before] = risers[0];
    player("riser", "Players", "RISING IN THE SIM", id, plusMinus(d), "SPOTS", `FAN ADP WAS ${fmtAdp(before)}, NOW ${fmtAdp(now)}`, alsoOf(risers, ([i, x]) => `${nameOf(i)} ${plusMinus(x)}`), 80 + Math.min(15, d));
  }
  if (fallers.length) {
    const [id, d, now, before] = fallers[0];
    player("faller", "Players", "FALLING IN THE SIM", id, plusMinus(d), "SPOTS", `FAN ADP WAS ${fmtAdp(before)}, NOW ${fmtAdp(now)}`, alsoOf(fallers, ([i, x]) => `${nameOf(i)} ${plusMinus(x)}`), 55 + Math.min(15, -d));
  }

  // The mock against the fans: where the mock took him vs his fan ADP.
  const gaps = Object.entries(fw.players)
    .filter(([id, p]) => mockOf[id] && p.n >= ADP_MIN)
    .map(([id, p]) => [id, Math.round(mockOf[id].overall - p.adp), mockOf[id].overall, p.adp]);
  const gapWeight = (g) => g[1] / Math.sqrt(Math.max(4, g[2]));
  const higher = gaps.filter((g) => g[1] > 0).sort((a, b) => gapWeight(b) - gapWeight(a));
  const lower = gaps.filter((g) => g[1] < 0).sort((a, b) => gapWeight(a) - gapWeight(b));
  if (higher.length) {
    const [id, d, at, adp] = higher[0];
    player("higher", "The mock vs fans", "FANS ARE HIGHER ON", id, plusMinus(d), "SPOTS", `MOCKED NO. ${at} · FAN ADP ${fmtAdp(adp)}`, alsoOf(higher, ([i, x]) => `${nameOf(i)} ${plusMinus(x)}`), 75 + Math.min(15, d / 2));
  }
  if (lower.length) {
    const [id, d, at, adp] = lower[0];
    player("lower", "The mock vs fans", "FANS ARE LOWER ON", id, plusMinus(d), "SPOTS", `MOCKED NO. ${at} · FAN ADP ${fmtAdp(adp)}`, alsoOf(lower, ([i, x]) => `${nameOf(i)} ${plusMinus(x)}`), 60 + Math.min(15, -d / 2));
  }

  // A fan base's consensus: the biggest share of a team's round-1 picks on one player.
  const consensus = Object.entries(fw.byTeam)
    .filter(([, v]) => v.r1.of >= CONSENSUS_MIN)
    .map(([t, v]) => { const top = Object.entries(v.r1.ids).filter(([id]) => known(id)).sort((a, b) => b[1] - a[1])[0]; return top ? [t, top[0], pct(top[1], v.r1.of)] : null; })
    .filter(Boolean).sort((a, b) => b[2] - a[2]);
  if (consensus.length) {
    const [t, id, share] = consensus[0];
    out.push({
      key: "consensus", group: "Teams", title: "FAN CONSENSUS", score: 70 + Math.min(20, share / 5),
      label: `Fan consensus: ${nickname(branding, t)} fans → ${nameOf(id)} (${share}% of their round 1 picks)`,
      item: {
        kind: "player", id, team: "", name: nameOf(id), bio: bio(id), value: `${share}%`, unit: "OF ROUND 1 PICKS",
        detail: `${up(nickname(branding, t))} FANS' TOP ROUND 1 PICK`, also: alsoOf(consensus, ([x, i, s]) => `${nickname(branding, x)}: ${nameOf(i)} ${s}%`),
      },
    });
  }

  // Day 3's favorite: the most drafted with a fan ADP past round 3.
  const late = ranked.filter(([, p]) => p.adp > 100);
  if (late.length) {
    const [id, p] = late[0];
    player("late", "Players", "DAY 3 FAVORITE", id, p.n.toLocaleString("en-US"), "TIMES DRAFTED", `${bio(id)} · FAN ADP ${fmtAdp(p.adp)}`, alsoOf(late, ([i, x]) => `${nameOf(i)} ${x.n}`), 50);
  }

  // The most drafted at each position.
  POSITIONS.forEach((pos, k) => {
    const list = ranked.filter(([id]) => posOf(id) === pos);
    if (!list.length) return;
    const [id, p] = list[0];
    player(`pos_${pos}`, "By position", `MOST DRAFTED ${pos}`, id, p.n.toLocaleString("en-US"), "TIMES DRAFTED", `${schoolOf(id)} · FAN ADP ${fmtAdp(p.adp)}`, alsoOf(list, ([i, x]) => `${nameOf(i)} ${x.n}`), 40 - k);
  });

  return out.sort((a, b) => b.score - a.score);
}

const up = (s) => String(s ?? "").toUpperCase();
const leadOf = (o) => (o.item.kind === "player" ? o.item.id : `team:${o.item.team}`);

// The slide's suggested stats: the best-scoring, one stat a player or team
// (the second time someone leads a stat, it's skipped), at most one by position.
export function recommendStats(options, n = STAT_SLOTS) {
  const seen = new Set();
  const out = [];
  let positional = 0;
  for (const o of options) {
    if (out.length >= n) break;
    const lead = leadOf(o);
    if (seen.has(lead) || (o.group === "By position" && positional >= 1)) continue;
    if (o.group === "By position") positional += 1;
    seen.add(lead);
    out.push(o.key);
  }
  return out;
}

// The totals band: sims run and the class's picks made (user, 2026-12-26:
// those two, no percentages).
export function fanTotals(fw) {
  if (!fw) return null;
  return [
    { value: fw.totals.sims, unit: "SIMS RUN" },
    { value: fw.totals.classPicks, unit: `${fw.year} PICKS MADE` },
  ];
}
