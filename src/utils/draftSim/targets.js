// src/utils/draftSim/targets.js
//
// The NFL team page's Targets tab, built from the Draft Sim (user,
// 2026-12-18 — "use user data rather than manually entered"): for each pick
// the team holds, the players realistically there (where every fan takes
// him) that this team's fans want most, with the staff's fit as a tiebreak
// — and a lookup of any player against the team. Editorial lists (WX,
// utils/nflTargets.js) still sit on top when published.
// Data: compSnapshots/simTeam_{year}_{TEAM} (held, table) and
// compSnapshots/simIndex_{year} (insights.js; every 3 hours). Pure.

// "id|First Last|pos|school|slug|rank|n|med|lo|hi" lines → players, board order.
export function parseIndex(doc) {
  if (!doc?.rows) return [];
  const num = (v) => (v === "" || v == null ? null : Number(v));
  return doc.rows.split("\n").filter(Boolean).map((line) => {
    const [id, name, pos, school, slug, rank, n, med, lo, hi] = line.split("|");
    return { id, name, pos, school, slug, rank: num(rank), n: num(n) || 0, med: num(med), lo: num(lo), hi: num(hi) };
  });
}
// "id:n:avg,…" → { [id]: { n, avg } }.
export function parseTable(s) {
  return Object.fromEntries(String(s || "").split(",").filter(Boolean).map((x) => {
    const [id, n, avg] = x.split(":");
    return [id, { n: Number(n) || 0, avg: Number(avg) || null }];
  }));
}

// How far around a pick counts as "there".
export const windowAt = (pick) => Math.max(2, Math.round(pick * 0.12));
// Fewer user picks than this and a player's spot is his board rank.
const MIN_SIM = 5;
const spotOf = (p) => (p.n >= MIN_SIM && p.med != null ? p.med : p.rank);
const rangeOf = (p) => (p.n >= MIN_SIM && p.lo != null ? [p.lo, p.hi] : [p.rank, p.rank]);
export const inRange = (p, pick) => {
  const w = windowAt(pick);
  const [lo, hi] = rangeOf(p);
  return lo - w <= pick && hi + w >= pick;
};

// held: the team's picks; table: parseTable; players: parseIndex; fits:
// { [id]: staff fit 0–100 }. → [{ pick, round, list: [{ ...player, fan,
// fanAvg, fit, score }] }], each player once (his first pick), PER_PICK a pick.
export const PER_PICK = 3;
export function pickTargets({ held = [], table = {}, players = [], fits = {}, perPick = PER_PICK }) {
  const used = new Set();
  return [...new Set(held)].sort((a, b) => a - b).map((pick) => {
    const w = windowAt(pick);
    const list = players.filter((p) => !used.has(p.id) && inRange(p, pick)).map((p) => {
      const fan = table[p.id]?.n || 0;
      const fit = fits[p.id] ?? null;
      const score = 3 * Math.log1p(fan) + (fit != null && fit >= 60 ? (fit - 60) / 10 : 0) - Math.abs(spotOf(p) - pick) / w;
      return { ...p, fan, fanAvg: table[p.id]?.avg || null, fit, score };
    }).sort((a, b) => b.score - a.score || a.rank - b.rank).slice(0, perPick);
    list.forEach((p) => used.add(p.id));
    return { pick, round: Math.min(7, Math.ceil(pick / 32)), list };
  }).filter((g) => g.list.length);
}

// A player against the team: { ...player, fan, fanAvg, fit, near: the held
// pick he's in range of (or null), when: "before" / "between" / "after"
// the team's picks when he isn't }.
export function lookup(player, { held = [], table = {}, fits = {} }) {
  if (!player) return null;
  const sorted = [...held].sort((a, b) => a - b);
  const near = sorted.find((pk) => inRange(player, pk)) ?? null;
  const spot = spotOf(player);
  const when = near != null || !sorted.length ? null : spot < sorted[0] ? "before" : spot > sorted[sorted.length - 1] ? "after" : "between";
  return { ...player, fan: table[player.id]?.n || 0, fanAvg: table[player.id]?.avg || null, fit: fits[player.id] ?? null, near, when };
}

// The index's players matching what's typed (every word, any order), board order.
export function searchPlayers(players, q, limit = 8) {
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return players.filter((p) => {
    const hay = `${p.name} ${p.school} ${p.pos}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }).slice(0, limit);
}

// The admin's WX list from the sim (user, 2026-12-18 — "it should set them
// in the WX NFL targets in admin"): groups (pickTargets) → the players to
// add, best first, each with his round target (day: Round 1 = Day 1,
// Rounds 2–3 = Day 2, later = Day 3). Featured: the top target at each of
// the team's first picks; the list: everyone else, pick by pick. Players
// already on the list (have) are skipped; room: what's left in each section.
export const dayOfRound = (round) => (round <= 1 ? 1 : round <= 3 ? 2 : 3);
export function fillTargets(groups, { have = new Set(), featuredRoom = 5, listRoom = 30 } = {}) {
  const featured = [];
  const list = [];
  const taken = new Set(have);
  const add = (into, room, p, round) => {
    if (taken.has(p.id) || into.length >= room) return false;
    taken.add(p.id);
    into.push({ ...p, day: dayOfRound(round) });
    return true;
  };
  groups.forEach((g) => { if (g.list[0]) add(featured, featuredRoom, g.list[0], g.round); });
  groups.forEach((g) => g.list.forEach((p) => add(list, listRoom, p, g.round)));
  return { featured, list };
}

// A target's stand-in write-up when he has none (user, 2026-12-18 — "add
// their sim stats for that team… something to fill up the space"): one or
// two plain sentences from lookup() — how often this team's fans take him
// and where, where every fan takes him, and whether that's in range of one
// of the team's picks. nick: "Jets".
const spots = (p) => (p.lo === p.hi ? `No. ${p.lo}` : `Nos. ${p.lo}–${p.hi}`);
export function simBlurb(x, nick) {
  if (!x) return "";
  const mocks = "We-Draft.com mock drafts";
  const first = x.fan
    ? `${nick} fans have taken him ${x.fan.toLocaleString()} time${x.fan === 1 ? "" : "s"} in ${mocks}${x.fanAvg ? `, on average at No. ${x.fanAvg}` : ""}.`
    : `${nick} fans haven't taken him yet in ${mocks}.`;
  const sim = x.n >= 5 && x.lo != null;
  const range = x.near != null ? ` — right in range at the ${nick}' No. ${x.near} pick`
    : x.when === "before" ? ` — usually gone before the ${nick} are on the clock` : "";
  const second = sim ? `Across every team he usually goes ${spots(x)}${range}.`
    : x.rank ? `He's No. ${x.rank} on the We-Draft.com board${range}.` : "";
  return [first, second].filter(Boolean).join(" ");
}
