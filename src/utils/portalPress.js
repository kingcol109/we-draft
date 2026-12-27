// src/utils/portalPress.js
//
// The writers' portal kits (/press/portal, /press/portal/{school} —
// pages/PressPortal.jsx; user, 2026-12-27): the numbers, the ranks and the
// ready-to-quote sentences. Depth charts lead: nobody else ranks every FBS
// position room as it stands today.
//
// buildPortalPress turns the portal's team pages (compSnapshots/
// _portal_{school}) into one small doc, compSnapshots/_portal_press, written
// with them on every rebuild (server/portal/public.js), so every number
// here is as of the same moment and says so.
//
// A ROOM is one position on a team's projected roster: returning players,
// transfers in and high school signees; players in the portal, declared or
// out of eligibility aren't in it. Its rating adds up the players who'd play
// (WEIGHTS: starters full, backups less), each on his We-Draft.com transfer
// grade, nudged by his role and last season's numbers. Only RANKS are ever
// shown: a player's grade stays off the page unless he's in the portal
// (user, 2026-11-17), and so does a modeled chance to leave.
//
// Class: a player whose first college season isn't on file (3 in 10) has no
// known class. He's in the room, never in a count by class (classOf).
//
// Pure: no React, no Firebase — the server and the tests use it too.
import { portalTeamSlug } from "./portalTeams.js";

// "A", "A and B", "A, B and C".
const joinNames = (list) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0] || "");
export const PRESS_DOC = "_portal_press";
// The doc is one packed string (Firestore caps a doc at 40,000 indexed fields).
export const packPress = ({ season, teams }) => ({ season, json: JSON.stringify(teams) });
export const unpackPress = (d) => (d?.json ? { season: d.season, builtAt: d.builtAt, teams: JSON.parse(d.json) } : null);
export const PRESS_POS = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB"]; // no kickers or punters (user, 2026-12-27)
export const ROOM_NAME = { QB: "quarterback", RB: "running back", WR: "wide receiver", TE: "tight end", OL: "offensive line", EDGE: "edge rusher", DL: "defensive line", LB: "linebacker", DB: "defensive back" };
export const PLAYERS_NAME = { QB: "quarterbacks", RB: "running backs", WR: "wide receivers", TE: "tight ends", OL: "offensive linemen", EDGE: "edge rushers", DL: "defensive linemen", LB: "linebackers", DB: "defensive backs" };
const WEIGHTS = {
  QB: [1, 0.25], RB: [1, 0.6, 0.3], WR: [1, 1, 1, 0.5, 0.3], TE: [1, 0.5], OL: [1, 1, 1, 1, 1, 0.4, 0.4], EDGE: [1, 1, 0.5, 0.3],
  DL: [1, 1, 0.5, 0.3], LB: [1, 1, 0.5, 0.3], DB: [1, 1, 1, 1, 1, 0.4, 0.3],
};
// How much each room counts toward the whole roster.
const ROOM_SHARE = { QB: 3, RB: 1, WR: 2, TE: 0.8, OL: 2.5, EDGE: 1.7, DL: 1.6, LB: 1.2, DB: 2.2 };
export const CLASSES = [[1, "Super Senior"], [2, "Senior"], [3, "Junior"], [4, "Sophomore"]];

const GONE = ["p", "t", "n", "x"];
export const isGone = (r) => GONE.includes(r.f);
// Seasons left, or null when his first college season isn't on file (the
// data then falls back to one season left, which is a guess).
// fs: worked out from past rosters and listed classes (utils/firstSeason.js).
export const classOf = (r) => (r.fs ? r.e : r.e == null || (r.e === 1 && r.cp?.length && !r.cp[0][0]) ? null : r.e);

// Last season's numbers that count at his position, out of his stat line
// ("391 rush yds, 7 TD · 296 pass yds …").
const num = (sl, re) => { const m = re.exec(sl || ""); return m ? Number(m[1].replace(/,/g, "")) : 0; };
export function productionOf(pos, sl) {
  if (pos === "QB") return num(sl, /(-?[\d,.]+) pass yds/);
  if (pos === "RB") return num(sl, /(-?[\d,.]+) rush yds/);
  if (pos === "WR" || pos === "TE") return num(sl, /rec, (-?[\d,.]+) yds/);
  if (pos === "EDGE" || pos === "DL") return num(sl, /([\d.]+) TFL/);
  if (pos === "LB" || pos === "DB") return num(sl, /([\d,.]+) tkl/);
  return 0;
}
export const PROD_NAME = { QB: "passing yards", RB: "rushing yards", WR: "receiving yards", TE: "receiving yards", EDGE: "tackles for loss", DL: "tackles for loss", LB: "tackles", DB: "tackles" };

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

// teams: the _portal_{school} docs; board: _portal_board's entries (portal
// players with no roster row). → { season, teams: { [slug]: {
//   s school, n players, out, in, o4 (left, 4★+), i4, op: { pos: left },
//   need [pos], g overall,
//   rooms: { [pos]: { g rating, n players, hs signees, c [1,2,3,4 seasons
//     left], u class unknown, bc four- and five-star recruits, new,
//     gone, p [returning, all] of last season's production } } } } }
// manual: config/portalManual's entries — a hand-entered move nobody on a
// roster or the board matches still counts, as on the portal page.
export function buildPortalPress(teams, board = [], manual = {}) {
  const known = { ids: new Set(), wds: new Set() };
  teams.forEach((t) => (t.roster || []).forEach((r) => { known.ids.add(String(r.id)); known.wds.add(r.wd || String(r.id).replace(/^wd:/, "")); }));
  board.filter((e) => !e.x).forEach((e) => { if (e.id) known.ids.add(String(e.id)); if (e.wd) known.wds.add(e.wd); });
  const byHand = Object.values(manual || {}).filter((m) => !(m.pid && known.ids.has(String(m.pid))) && !(m.wd && known.wds.has(m.wd)))
    .map((m) => ({ id: m.pid || "", wd: m.wd || "", from: m.from || "", to: m.st === "u" ? "" : m.to || "", st: m.st, pos: m.pos, s: m.s }));
  // Where each stat line stands at its position (0–1), nationally.
  const lines = {};
  teams.forEach((t) => (t.roster || []).forEach((r) => { if (!isGone(r)) { const v = productionOf(r.pos, r.sl); if (v > 0) (lines[r.pos] = lines[r.pos] || []).push(v); } }));
  Object.values(lines).forEach((l) => l.sort((a, b) => a - b));
  const standing = (pos, v) => {
    const l = lines[pos];
    if (!l || v <= 0) return 0;
    let lo = 0, hi = l.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (l[m] < v) lo = m + 1; else hi = m; }
    return lo / l.length;
  };
  const worth = (r) => (r.s || 2) + (r.role === "starter" ? 0.3 : r.role === "rotation" ? 0.15 : 0) + 0.5 * standing(r.pos, productionOf(r.pos, r.sl));
  const signeeWorth = (r) => ({ 5: 3.4, 4: 2.7, 3: 2.1 }[r.rs] || 1.9);
  const out = {};
  teams.forEach((t) => {
    const roster = t.roster || [];
    const staying = roster.filter((r) => !isGone(r));
    const left = roster.filter((r) => r.f === "p" || r.f === "t");
    const came = roster.filter((r) => r.f === "a");
    // CFBD's entries nobody could match to a roster player still count.
    const on = new Set(roster.map((r) => String(r.id)));
    const wds = new Set(roster.map((r) => r.wd || String(r.id).replace(/^wd:/, "")));
    const extra = [...board.filter((e) => !e.x && !(e.id && on.has(String(e.id))) && !(e.wd && wds.has(e.wd))), ...byHand];
    const exOut = extra.filter((e) => e.from === t.school && e.st !== "w" && e.to !== t.school);
    const exIn = extra.filter((e) => e.st === "c" && e.to === t.school && e.from !== t.school);
    const op = {};
    [...left, ...exOut].forEach((r) => { if (r.pos) op[r.pos] = (op[r.pos] || 0) + 1; });
    const rooms = {};
    PRESS_POS.forEach((pos) => {
      const here = staying.filter((r) => r.pos === pos);
      const hs = (t.signees || []).filter((r) => r.pos === pos);
      const values = [...here.map(worth), ...hs.map(signeeWorth)].sort((a, b) => b - a);
      const w = WEIGHTS[pos];
      const was = roster.filter((r) => r.pos === pos && r.f !== "a");
      const prod = (l) => round(l.reduce((a, r) => a + productionOf(pos, r.sl), 0), 1);
      const c = CLASSES.map(([y]) => here.filter((r) => classOf(r) === y).length);
      rooms[pos] = {
        g: round(w.reduce((a, x, i) => a + x * (values[i] || 1), 0) / w.reduce((a, x) => a + x, 0), 3),
        n: here.length + hs.length, hs: hs.length, c, u: here.length - c.reduce((a, x) => a + x, 0),
        bc: [...here, ...hs].filter((r) => r.rs >= 4).length, new: here.filter((r) => r.f === "a").length,
        gone: was.filter(isGone).length, p: [prod(was.filter((r) => !isGone(r))), prod(was)],
      };
    });
    const share = Object.values(ROOM_SHARE).reduce((a, x) => a + x, 0);
    out[t.slug || portalTeamSlug(t.school)] = {
      s: t.school, n: staying.length + (t.signees || []).length, out: left.length + exOut.length, in: came.length + exIn.length,
      o4: [...left, ...exOut].filter((r) => r.s >= 4).length, i4: [...came, ...exIn].filter((r) => r.s >= 4).length, op,
      need: Object.entries(t.needs || {}).filter(([pos, v]) => PRESS_POS.includes(pos) && v >= 1.5).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([pos]) => pos),
      g: round(PRESS_POS.reduce((a, pos) => a + rooms[pos].g * ROOM_SHARE[pos], 0) / share, 3), rooms,
    };
  });
  return { season: teams[0]?.season || null, teams: out };
}

// ── Ranks ──
// Conferences as writers write them; none for the independents.
const CONF = { "Big 10": "Big Ten", "Pac 12": "Pac-12", CUSA: "Conference USA", AAC: "American" };
export const confName = (c) => (c === "Independent" ? "" : CONF[c] || c || "");
const inConf = (c) => `in ${c === "Conference USA" ? "" : "the "}${c}`;

// metric(team) for every team → { [slug]: { nat, natOf, natTie, conf, confOf,
// confTie } }, best first (low: the smallest first). null values sit out.
export function rankTeams(press, confOf, metric, { low = false } = {}) {
  const rows = Object.entries(press.teams).map(([slug, t]) => ({ slug, v: metric(t), c: confName(confOf[slug]) })).filter((r) => r.v != null && Number.isFinite(r.v));
  const ranked = (list) => {
    const m = {};
    list.forEach((r) => { m[r.slug] = [1 + list.filter((x) => (low ? x.v < r.v : x.v > r.v)).length, list.filter((x) => x.v === r.v).length > 1]; });
    return m;
  };
  const nat = ranked(rows);
  const by = {};
  rows.forEach((r) => { if (r.c) (by[r.c] = by[r.c] || []).push(r); });
  const conf = Object.assign({}, ...Object.values(by).map(ranked));
  return Object.fromEntries(rows.map((r) => [r.slug, {
    v: r.v, nat: nat[r.slug][0], natTie: nat[r.slug][1], natOf: rows.length,
    ...(r.c ? { conf: conf[r.slug][0], confTie: conf[r.slug][1], confOf: by[r.c].length, confName: r.c } : {}),
  }]));
}

export const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const WORDS = ["", "", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
const nth = (n) => WORDS[n] || ordinal(n);
// "No. 3 in the ACC and No. 12 nationally" (T-: tied).
export const rankText = (r) => [r.conf && `${r.confTie ? "tied for " : ""}No. ${r.conf} ${inConf(r.confName)}`, `${r.natTie ? "tied for " : ""}No. ${r.nat} nationally`].filter(Boolean).join(" and ");
// "the most in the ACC and fourth-most in the country".
export const mostText = (r, word = "most") => {
  const one = (n, tie, where) => `${tie ? "tied for " : ""}${n === 1 ? `the ${word}` : `${tie ? "the " : ""}${nth(n)}-${word}`} ${where}`;
  return [r.conf && one(r.conf, r.confTie, inConf(r.confName)), one(r.nat, r.natTie, "in the country")].filter(Boolean).join(" and ");
};

// Every rank a kit uses, once. → { out, few, in, roster, blue, room: {pos}, keep: {pos}, bc: {pos} }
export const MIN_PROD = { QB: 500, RB: 500, WR: 700, TE: 150, EDGE: 8, DL: 8, LB: 80, DB: 120 };
export const keptShare = (room, pos) => (room?.p?.[1] >= (MIN_PROD[pos] || Infinity) ? room.p[0] / room.p[1] : null);
export function pressRanks(press, confOf) {
  const R = (m, o) => rankTeams(press, confOf, m, o);
  const by = (f, o) => Object.fromEntries(PRESS_POS.map((pos) => [pos, R((t) => f(t.rooms[pos], pos), o)]));
  return {
    out: R((t) => t.out), few: R((t) => t.out, { low: true }), in: R((t) => t.in), roster: R((t) => t.g), blue: R((t) => PRESS_POS.reduce((a, pos) => a + t.rooms[pos].bc, 0)),
    room: by((r) => r.g), keep: by(keptShare), bc: by((r) => r.bc),
  };
}

// ── Words ──
// Under 10 spelled out, as papers do.
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const count = (n) => NUM[n] || String(n);
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
const plural = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
const pct = (x) => `${Math.round(x * 100)}%`;
export const asOfText = (ms) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" }) : "");
export const portalUrl = (slug) => `https://we-draft.com/portal/${slug}`;
export const roomUrl = (slug, pos) => `https://we-draft.com/portal/${slug}/roster?pos=${pos.toLowerCase()}`;
export const depthUrl = (slug) => `https://we-draft.com/portal/${slug}/roster`;
const of = (n, total) => (n <= 3 || n <= total * 0.2);

// The classes in a room, in words: "one senior, two juniors and four
// sophomores", and the ones it has nobody in.
const CLASS_WORD = { 1: ["super senior", "super seniors"], 2: ["senior", "seniors"], 3: ["junior", "juniors"], 4: ["sophomore", "sophomores"] };
const makeup = (room) => joinNames([...CLASSES.map(([y], i) => room.c[i] && plural(room.c[i], ...CLASS_WORD[y])), room.hs && plural(room.hs, "incoming freshman", "incoming freshmen")].filter(Boolean));

// The team's headline quotes: [[kind, text, link]]. Notable ones only: a
// middle-of-the-pack rank isn't a line anybody runs.
export function teamPortalQuotes(press, ranks, slug, ms) {
  const t = press.teams[slug];
  if (!t) return [];
  const T = t.s;
  const day = asOfText(ms);
  const said = `according to We-Draft.com`;
  const q = [];
  const out = ranks.out[slug], few = ranks.few[slug], came = ranks.in[slug], roster = ranks.roster[slug];
  if (t.out > 0) {
    const many = out.nat <= few.nat;
    const top = Object.entries(t.op).sort((a, b) => b[1] - a[1])[0];
    q.push(["losses", `${T} has lost ${plural(t.out, "player")} to the transfer portal as of ${day}, ${mostText(many ? out : few, many ? "most" : "fewest")}, ${said}.`, portalUrl(slug)]);
    if (top && PLAYERS_NAME[top[0]] && top[1] >= 4 && top[1] / t.out >= 0.22) q.push(["losses-pos", `${cap(count(top[1]))} of the ${count(t.out)} ${T} players in the transfer portal are ${PLAYERS_NAME[top[0]]}, by We-Draft.com's count as of ${day}.`, portalUrl(slug)]);
    if (t.o4 >= 2) q.push(["losses-top", `${cap(count(t.o4))} of ${T}'s ${count(t.out)} portal departures are rated four stars or better by We-Draft.com.`, portalUrl(slug)]);
  } else q.push(["losses", `${T} hasn't lost a player to the transfer portal as of ${day}, ${said}.`, portalUrl(slug)]);
  if (t.in > 0) q.push(["gains", `${T} has added ${plural(t.in, "player")} from the transfer portal as of ${day}${of(came.nat, came.natOf) || came.conf <= 3 ? `, ${mostText(came)}` : ""}, ${said}.`, portalUrl(slug)]);
  if (t.in > 0 && t.out > 0) q.push(["net", `${T} is ${t.in === t.out ? "even" : `${t.in > t.out ? "plus" : "minus"}-${Math.abs(t.in - t.out)}`} in the transfer portal: ${t.in} in and ${t.out} out as of ${day}, ${said}.`, portalUrl(slug)]);
  q.push(["roster", `${T}'s projected ${press.season} roster ranks ${rankText(roster)} in We-Draft.com's depth chart rankings, which rate every FBS position room.`, depthUrl(slug)]);
  const order = [...PRESS_POS].sort((a, b) => ranks.room[a][slug].nat - ranks.room[b][slug].nat);
  const best = order[0], worst = order[order.length - 1];
  q.push(["best-room", `${T}'s strongest position group is at ${ROOM_NAME[best]}: the room ranks ${rankText(ranks.room[best][slug])} in We-Draft.com's ${press.season} depth chart rankings.`, roomUrl(slug, best)]);
  q.push(["thin-room", `${T}'s biggest depth chart question is at ${ROOM_NAME[worst]}, where the current room ranks ${rankText(ranks.room[worst][slug])}, per We-Draft.com's ${press.season} depth chart rankings.`, roomUrl(slug, worst)]);
  const blue = ranks.blue[slug];
  if (blue.v >= 5 && (blue.conf <= 5 || of(blue.nat, blue.natOf))) q.push(["blue-chips", `${T} has ${blue.v} former four- and five-star recruits on its projected ${press.season} roster, ${mostText(blue)}, ${said}.`, depthUrl(slug)]);
  if (t.need.length) q.push(["needs", `We-Draft.com's biggest ${press.season} roster needs for ${T}: ${joinNames(t.need.map((p) => ROOM_NAME[p]))}.`, `${portalUrl(slug)}/targets`]);
  return q;
}

// One room's quotes. rows: the team's roster rows (names), hs: its signees.
export function roomQuotes(press, ranks, slug, pos, ms, rows = [], signees = []) {
  const t = press.teams[slug];
  const room = t?.rooms?.[pos];
  if (!room) return [];
  const T = t.s;
  const name = ROOM_NAME[pos];
  const link = roomUrl(slug, pos);
  const S = press.season;
  const here = rows.filter((r) => r.pos === pos);
  const q = [["rank", `${T}'s ${name} room ranks ${rankText(ranks.room[pos][slug])} in We-Draft.com's ${S} depth chart rankings.`, link, "Rank"]];
  const known = room.c.reduce((a, x) => a + x, 0) + room.hs;
  if (known) q.push(["classes", `The ${T} ${name} room, by class: ${makeup(room)}${room.u ? `, plus ${plural(room.u, "player")} whose class isn't on file` : ""}, per We-Draft.com's ${S} depth chart.`, link, "By class"]);
  const empty = CLASSES.filter((_, i) => !room.c[i]).map(([y]) => y).filter((y) => y >= 2);
  // (Only when every player's class is known: otherwise one could be hiding.)
  if (!room.u && empty.length && room.n >= 3) q.push(["gap", `${T} doesn't have a ${joinNames(empty.map((y) => CLASS_WORD[y][0])).replace(" and ", " or ")} in its ${name} room, per We-Draft.com's ${S} depth chart.`, link, "Class gap"]);
  const keep = ranks.keep[pos]?.[slug];
  if (keep) q.push(["production", `As of ${asOfText(ms)}, ${T} ${keep.v < 0.005 ? "doesn't return any" : `returns ${pct(keep.v)}`} of its ${press.season - 1} ${PROD_NAME[pos]} from ${PLAYERS_NAME[pos]}, ${rankText(keep)}, according to We-Draft.com.`, link, "Returning production"]);
  const bc = ranks.bc[pos][slug];
  if (bc.v >= 2 && (bc.conf <= 4 || of(bc.nat, bc.natOf))) q.push(["blue-chips", `${T}'s ${name} room has ${count(bc.v)} former four- and five-star recruits, ${mostText(bc)}, according to We-Draft.com.`, link, "Recruiting"]);
  const left = here.filter((r) => r.f === "p" || r.f === "t").sort((a, b) => (b.s || 0) - (a.s || 0)).map((r) => r.n);
  if (left.length) q.push(["left", `${T} has lost ${plural(left.length, name === "offensive line" || name === "defensive line" ? PLAYERS_NAME[pos].replace(/men$/, "man") : name, PLAYERS_NAME[pos])} to the transfer portal${left.length <= 5 ? `: ${joinNames(left)}` : `, including ${joinNames(left.slice(0, 3))}`}, according to We-Draft.com.`, link, "Portal losses"]);
  const added = here.filter((r) => r.f === "a").map((r) => `${r.n}${r.o ? ` (${r.o})` : ""}`);
  if (added.length) q.push(["added", `${T} has added ${joinNames(added.slice(0, 4))} to its ${name} room from the transfer portal, according to We-Draft.com.`, link, "Portal additions"]);
  const top = signees.filter((r) => r.pos === pos && r.rs >= 4);
  if (top.length) q.push(["signees", `${cap(joinNames(top.slice(0, 3).map((r) => `${count(r.rs)}-star signee ${r.n}`)))} ${top.length === 1 ? "joins" : "join"} ${T}'s ${name} room in ${S}, per We-Draft.com's depth chart.`, link, "Signees"]);
  return q;
}

// The country's: who's losing and gaining the most, and each position's top room.
export function nationalQuotes(press, ranks, ms) {
  const T = press.teams;
  const day = asOfText(ms);
  const top = (r, n = 3) => Object.entries(r).sort((a, b) => a[1].nat - b[1].nat).slice(0, n).map(([slug]) => slug);
  const q = [];
  const lost = top(ranks.out);
  if (T[lost[0]]?.out) q.push(["most-lost", `${joinNames(lost.map((s) => `${T[s].s} (${T[s].out})`))} have lost the most players to the transfer portal as of ${day}, according to We-Draft.com.`, "https://we-draft.com/portal"]);
  const got = top(ranks.in).filter((s) => T[s].in > 1);
  if (got.length > 1) q.push(["most-added", `${joinNames(got.map((s) => `${T[s].s} (${T[s].in})`))} have added the most players from the transfer portal as of ${day}, according to We-Draft.com.`, "https://we-draft.com/portal"]);
  const best = top(ranks.roster);
  q.push(["best-rosters", `${joinNames(best.map((s) => T[s].s))} have the top three rosters in We-Draft.com's ${press.season} depth chart rankings.`, depthUrl(best[0])]);
  PRESS_POS.forEach((pos) => { const [a, b, c] = top(ranks.room[pos]); q.push([`top-${pos}`, `${T[a].s} has the No. 1 ${ROOM_NAME[pos]} room in the country in We-Draft.com's ${press.season} depth chart rankings, ahead of ${T[b].s} and ${T[c].s}.`, roomUrl(a, pos)]); });
  return q;
}
