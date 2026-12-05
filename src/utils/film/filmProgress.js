// src/utils/film/filmProgress.js
//
// The Film Manager's Progress tab (components/film/ProgressTab.jsx; user,
// 2026-11-29): how much film we have for every player on the board, and who
// needs it — highly graded by the community, little film. The board comes
// from the class snapshots (compSnapshots/class_{year}_{pos}: rows
// { i, F, L, s (school), g (community grade, 1 = early first … 10 = UDFA), cr (class rank) }).
import { getSiteSnapshot } from "../siteSnapshots";
import { cfbdTeam } from "./schedule";

export const POS_GROUPS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
const OFFENSE = new Set(["QB", "RB", "WR", "TE", "OL"]);
export const sideOf = (pos) => (OFFENSE.has(pos) ? "offense" : "defense");
const teamKey = (name) => String(cfbdTeam(name || "")).trim().toLowerCase();

// The released classes (the site's search list) → every player on their boards.
export async function loadBoard() {
  const search = await getSiteSnapshot("_search");
  const classes = [...new Set((search?.rows || []).map((r) => String(r.E || "")).filter(Boolean))].sort();
  const docs = await Promise.all(classes.flatMap((cls) => POS_GROUPS.map((pos) => getSiteSnapshot(`class_${cls}_${pos}`).then((d) => ({ cls, pos, d })))));
  const board = [];
  docs.forEach(({ cls, pos, d }) => (d?.rows || []).forEach((r) => board.push({
    id: r.i, name: `${r.F || ""} ${r.L || ""}`.trim(), pos, cls, school: r.s || "", g: r.g ?? null, cr: r.cr ?? null, slug: r.sl || "",
  })));
  return { classes, board };
}

const EMPTY = { plays: 0, secs: 0, opps: 0, games: 0 };
export const filmOf = (tally, id) => tally[id] || EMPTY;

// Who needs film: graded, at most maxPlays plays — best grade first, then the least film.
export function needs(board, tally, { cls = "", maxPlays = 20 } = {}) {
  return board
    .filter((p) => p.g != null && (!cls || p.cls === cls) && filmOf(tally, p.id).plays <= maxPlays)
    .sort((a, b) => a.g - b.g || filmOf(tally, a.id).plays - filmOf(tally, b.id).plays || (a.cr ?? 1e9) - (b.cr ?? 1e9));
}

// The same, by position: { QB: [top n], … }.
export function needsByPos(list, n = 5) {
  return Object.fromEntries(POS_GROUPS.map((pos) => [pos, list.filter((p) => p.pos === pos).slice(0, n)]));
}

// Team + side of the ball: one game's film is one team's offense or defense,
// so Louisville's QB and OL go together (not its QB and DL). → [{ key,
// school, side, players (needs order), best (grade), library: { games, cut } }],
// the most players first. games: the library's games of that team on that
// side; cut: how many of those have plays cut.
export function teamNeeds(list, games = []) {
  const groups = new Map();
  list.forEach((p) => {
    if (!p.school) return;
    const key = `${teamKey(p.school)}|${sideOf(p.pos)}`;
    if (!groups.has(key)) groups.set(key, { key, school: p.school, side: sideOf(p.pos), players: [] });
    groups.get(key).players.push(p);
  });
  return [...groups.values()].map((gp) => {
    const tk = teamKey(gp.school);
    const mine = games.filter((g) => (g.broadcast ? [g.offense, g.defense] : [gp.side === "offense" ? g.offense : g.defense]).some((t) => teamKey(t) === tk));
    return { ...gp, best: Math.min(...gp.players.map((p) => p.g)), library: { games: mine.length, cut: mine.filter((g) => (g.plays || 0) > 0).length } };
  }).sort((a, b) => b.players.length - a.players.length || a.best - b.best);
}

// ── Productivity (user, 2026-11-29): plays to bang out — a player's tag on a
// play with no label ("untagged", the Film Manager's word), no circle, or no
// wash. QBs and RBs aren't circled as a rule, so their circles don't count.
// Every tagged person (not just the board). → [{ key, name, pos, team,
// untagged, uncircled (null: not counted), unwashed, work }], the most work first.
const NO_CIRCLE = new Set(["QB", "RB"]);
export const circles = (pos) => !NO_CIRCLE.has(String(pos || "").toUpperCase());
export function workQueue(plays) {
  const by = new Map();
  plays.forEach((p) => Object.entries(p.players || {}).forEach(([key, tg]) => {
    if (!tg) return;
    if (!by.has(key)) by.set(key, { key, name: tg.name || key, pos: tg.pos || "", team: tg.team || "", wd: tg.wd || (key.startsWith("wd_") ? key.slice(3) : null), cfbd: tg.cfbd || null, untagged: 0, uncircled: 0, unwashed: 0, plays: 0 });
    const w = by.get(key);
    w.plays += 1;
    if (!tg.label) w.untagged += 1;
    if (!tg.spot) w.uncircled += 1;
    if (!tg.wash?.keys?.length) w.unwashed += 1;
  }));
  return [...by.values()].map((w) => {
    const c = circles(w.pos);
    return { ...w, uncircled: c ? w.uncircled : null, work: w.untagged + (c ? w.uncircled : 0) + w.unwashed };
  }).filter((w) => w.work > 0).sort((a, b) => b.work - a.work || a.name.localeCompare(b.name));
}
