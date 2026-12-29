// src/utils/portalPress.js
//
// The writers' college kits (/press/portal, /press/portal/{school} —
// pages/PressPortal.jsx): the counts, their conference and national context,
// and the ready-to-quote sentences.
//
// THE POINT (user, 2026-12-29): who's in and who's out, so a writer can gauge
// a roster's health at a glance. Never a judgement of the players: no room
// rankings, no "strongest" or "thinnest" group, no ratings, no needs. Only
// counts of the players who are there, who left and who's coming.
//
// buildPortalPress turns the portal's team pages (compSnapshots/
// _portal_{school}) into one small doc, compSnapshots/_portal_press, written
// with them on every rebuild (server/portal/public.js), so every number
// here is as of the same moment and says so.
//
// How the counts add up (countsOf), for a team or one position:
//   was  = back + out + nfl + elig      last season's roster
//   now  = back + in + hs               the projected roster
//   out: in the portal or already at a new school. nfl: declared. elig: out
//   of eligibility. in: transfers who committed. hs: high school signees.
//
// Class: a player whose first college season isn't on file has no known
// class. He's on the roster, never in a count by class (classOf).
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
//   s school, n players, r returning, out, in, nf to the NFL, el out of
//   eligibility, hs signees, op / ip: { pos: left / added in the portal },
//   rooms: { [pos]: { n, r, hs, nf, el, c [1,2,3,4 seasons left], u class
//     unknown, bc four- and five-star recruits, p [returning, all] of last
//     season's production } } } } }
// manual: config/portalManual's entries — a hand-entered move nobody on a
// roster or the board matches still counts, as on the portal page.
export function buildPortalPress(teams, board = [], manual = {}) {
  const known = { ids: new Set(), wds: new Set() };
  teams.forEach((t) => (t.roster || []).forEach((r) => { known.ids.add(String(r.id)); known.wds.add(r.wd || String(r.id).replace(/^wd:/, "")); }));
  board.filter((e) => !e.x).forEach((e) => { if (e.id) known.ids.add(String(e.id)); if (e.wd) known.wds.add(e.wd); });
  const byHand = Object.values(manual || {}).filter((m) => !(m.pid && known.ids.has(String(m.pid))) && !(m.wd && known.wds.has(m.wd)))
    .map((m) => ({ id: m.pid || "", wd: m.wd || "", from: m.from || "", to: m.st === "u" ? "" : m.to || "", st: m.st, pos: m.pos, s: m.s }));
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
    const byPos = (l) => { const m = {}; l.forEach((r) => { if (r.pos) m[r.pos] = (m[r.pos] || 0) + 1; }); return m; };
    const op = byPos([...left, ...exOut]);
    const ip = byPos([...came, ...exIn]);
    const extraIn = byPos(exIn);
    const flag = (l, f) => l.filter((r) => r.f === f).length;
    const rooms = {};
    PRESS_POS.forEach((pos) => {
      const here = staying.filter((r) => r.pos === pos);
      const hs = (t.signees || []).filter((r) => r.pos === pos);
      const was = roster.filter((r) => r.pos === pos && r.f !== "a");
      const prod = (l) => round(l.reduce((a, r) => a + productionOf(pos, r.sl), 0), 1);
      const c = CLASSES.map(([y]) => here.filter((r) => classOf(r) === y).length);
      const more = extraIn[pos] || 0; // committed here, not matched to a roster player: his class isn't on file
      rooms[pos] = {
        n: here.length + hs.length + more, r: here.filter((r) => r.f !== "a").length, hs: hs.length, nf: flag(was, "n"), el: flag(was, "x"),
        c, u: here.length + more - c.reduce((a, x) => a + x, 0),
        bc: [...here, ...hs].filter((r) => r.rs >= 4).length, p: [prod(was.filter((r) => !isGone(r))), prod(was)],
      };
    });
    out[t.slug || portalTeamSlug(t.school)] = {
      s: t.school, n: staying.length + (t.signees || []).length + exIn.length, r: staying.length - came.length, out: left.length + exOut.length, in: came.length + exIn.length,
      nf: flag(roster, "n"), el: flag(roster, "x"), hs: (t.signees || []).length, op, ip, rooms,
    };
  });
  return { season: teams[0]?.season || null, teams: out };
}

// ── Ranks ──
// Conferences as writers write them; none for the independents.
const CONF = { "Big 10": "Big Ten", "Pac 12": "Pac-12", CUSA: "Conference USA", AAC: "American" };
export const confName = (c) => (c === "Independent" ? "" : CONF[c] || c || "");
const inConf = (c) => `in ${c === "Conference USA" ? "" : "the "}${c}`;

// metric(team) for every team → { [slug]: { v, nat, natOf, natTie, natAvg, conf,
// confOf, confTie, confAvg } }, best first (low: the smallest first). null values sit out.
export function rankTeams(press, confOf, metric, { low = false } = {}) {
  const rows = Object.entries(press.teams).map(([slug, t]) => ({ slug, v: metric(t), c: confName(confOf[slug]) })).filter((r) => r.v != null && Number.isFinite(r.v));
  const ranked = (list) => {
    const m = {};
    list.forEach((r) => { m[r.slug] = [1 + list.filter((x) => (low ? x.v < r.v : x.v > r.v)).length, list.filter((x) => x.v === r.v).length > 1]; });
    return m;
  };
  const avg = (l) => l.reduce((a, x) => a + x.v, 0) / l.length;
  const nat = ranked(rows);
  const natAvg = rows.length ? avg(rows) : 0;
  const by = {};
  rows.forEach((r) => { if (r.c) (by[r.c] = by[r.c] || []).push(r); });
  const conf = Object.assign({}, ...Object.values(by).map(ranked));
  const confAvg = Object.fromEntries(Object.entries(by).map(([c, l]) => [c, avg(l)]));
  return Object.fromEntries(rows.map((r) => [r.slug, {
    v: r.v, nat: nat[r.slug][0], natTie: nat[r.slug][1], natOf: rows.length, natAvg,
    ...(r.c ? { conf: conf[r.slug][0], confTie: conf[r.slug][1], confOf: by[r.c].length, confAvg: confAvg[r.c], confName: r.c } : {}),
  }]));
}

export const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const WORDS = ["", "", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
const nth = (n) => WORDS[n] || ordinal(n);
// "No. 3 in the ACC and No. 12 nationally" (T-: tied).
export const rankText = (r) => [r.conf && `${r.confTie ? "tied for " : ""}No. ${r.conf} ${inConf(r.confName)}`, `${r.natTie ? "tied for " : ""}No. ${r.nat} nationally`].filter(Boolean).join(" and ");
// "the most in the ACC and fourth-most in the country".
export const mostText = (r, word = "most") => {
  const one = (n, tie, where) => `${tie ? "tied for " : ""}the ${n === 1 ? word : `${nth(n)}-${word}`} ${where}`;
  return [r.conf && one(r.conf, r.confTie, inConf(r.confName)), one(r.nat, r.natTie, "in the country")].filter(Boolean).join(" and ");
};

// A team's counts, or one position's. null: the saved doc predates them.
export function countsOf(t, pos = "") {
  const x = pos ? t?.rooms?.[pos] : t;
  if (!x || x.r == null) return null;
  const out = pos ? t.op?.[pos] || 0 : t.out;
  const came = pos ? t.ip?.[pos] || 0 : t.in;
  const was = x.r + out + x.nf + x.el;
  return { now: x.n, back: x.r, was, gone: out + x.nf + x.el, kept: was ? x.r / was : null, out, nfl: x.nf, elig: x.el, in: came, hs: x.hs, net: came - out };
}
// The counts in the order the pages list them: [key, label, what it is].
export const COUNTS = [
  ["now", "On the roster", "Projected for next season: returning, transfers in and signees"],
  ["back", "Returning", "On last season's roster and still there"],
  ["kept", "Share returning", "Returning players out of last season's roster"],
  ["out", "Portal out", "In the transfer portal or already at a new school"],
  ["nfl", "To the NFL", "Declared for the draft"],
  ["elig", "Out of eligibility", "Played their last college season"],
  ["in", "Portal in", "Committed from the transfer portal"],
  ["hs", "Signees", "High school signees"],
  ["net", "Portal net", "Portal in minus portal out"],
];
// "82%", "+3", "14" — an average keeps one decimal.
export function countText(key, v, avg = false) {
  if (v == null || !Number.isFinite(v)) return "—";
  if (key === "kept") return `${Math.round(v * 100)}%`;
  const n = avg ? (Math.round(v * 10) / 10).toFixed(1) : String(v);
  return key === "net" && v > 0 && Number(n) !== 0 ? `+${n}` : n;
}

// Every rank and average a kit uses, once. → { of: { all | [pos]: { [count]:
// ranks } }, few (losses, fewest first), keep: { [pos] }, bc: { [pos] }, blue }
export const MIN_PROD = { QB: 500, RB: 500, WR: 700, TE: 150, EDGE: 8, DL: 8, LB: 80, DB: 120 };
export const keptShare = (room, pos) => (room?.p?.[1] >= (MIN_PROD[pos] || Infinity) ? room.p[0] / room.p[1] : null);
export function pressRanks(press, confOf) {
  const R = (m, o) => rankTeams(press, confOf, m, o);
  const by = (f, o) => Object.fromEntries(PRESS_POS.map((pos) => [pos, R((t) => f(t.rooms[pos], pos), o)]));
  return {
    of: Object.fromEntries(["", ...PRESS_POS].map((pos) => [pos || "all", Object.fromEntries(COUNTS.map(([k]) => [k, R((t) => countsOf(t, pos)?.[k] ?? null)]))])),
    few: R((t) => t.out, { low: true }), blue: R((t) => PRESS_POS.reduce((a, pos) => a + t.rooms[pos].bc, 0)),
    keep: by(keptShare), bc: by((r) => r.bc),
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

// How a count compares: its rank when that's worth a line (top of the
// conference or the country), else the averages it sits between.
const context = (key, r, word = "most") => {
  if (!r) return "";
  if (r.nat <= 25 || r.conf <= 3) return mostText(r, word);
  const avg = (v) => countText(key, v, true);
  return r.conf ? `against an average of ${avg(r.confAvg)} ${inConf(r.confName)} and ${avg(r.natAvg)} nationally` : `against a national average of ${avg(r.natAvg)}`;
};

// The team's headline quotes: [[kind, text, link]] — who's in and who's out.
export function teamPortalQuotes(press, ranks, slug, ms) {
  const t = press.teams[slug];
  if (!t) return [];
  const T = t.s;
  const day = asOfText(ms);
  const said = "according to We-Draft.com";
  const all = Object.fromEntries(COUNTS.map(([k]) => [k, ranks.of.all[k][slug]]));
  const c = countsOf(t);
  const q = [];
  if (c?.kept != null) q.push(["returning", `${T} has ${c.back} of the ${c.was} players from its ${press.season - 1} roster back for ${press.season} (${pct(c.kept)}) as of ${day}, ${context("kept", all.kept, "highest share")}, ${said}.`, depthUrl(slug)]);
  if (t.out > 0) {
    const few = ranks.few[slug];
    const many = !all.out || all.out.nat <= few.nat;
    q.push(["losses", `${T} has lost ${plural(t.out, "player")} to the transfer portal as of ${day}, ${context("out", many ? all.out || few : few, many ? "most" : "fewest")}, ${said}.`, portalUrl(slug)]);
    const top = Object.entries(t.op).sort((a, b) => b[1] - a[1])[0];
    if (top && PLAYERS_NAME[top[0]] && top[1] >= 4 && top[1] / t.out >= 0.22) q.push(["losses-pos", `${cap(count(top[1]))} of the ${count(t.out)} ${T} players in the transfer portal are ${PLAYERS_NAME[top[0]]}, by We-Draft.com's count as of ${day}.`, portalUrl(slug)]);
  } else q.push(["losses", `${T} hasn't lost a player to the transfer portal as of ${day}, ${said}.`, portalUrl(slug)]);
  if (t.in > 0) q.push(["gains", `${T} has added ${plural(t.in, "player")} from the transfer portal as of ${day}, ${context("in", all.in)}, ${said}.`, portalUrl(slug)]);
  if (t.in > 0 && t.out > 0) q.push(["net", `${T} is ${t.in === t.out ? "even" : `${t.in > t.out ? "plus" : "minus"}-${Math.abs(t.in - t.out)}`} in the transfer portal: ${t.in} in and ${t.out} out as of ${day}, ${said}.`, portalUrl(slug)]);
  if (c && c.nfl + c.elig > 0) q.push(["other-losses", `Outside the portal, ${T} loses ${[c.elig && `${plural(c.elig, "player")} to expired eligibility`, c.nfl && `${count(c.nfl)} to the NFL Draft`].filter(Boolean).join(" and ")}, ${said}.`, depthUrl(slug)]);
  if (c) {
    const spots = PRESS_POS.map((pos) => [pos, countsOf(t, pos)]).filter(([, x]) => x?.was >= 4);
    const most = [...spots].sort((a, b) => a[1].kept - b[1].kept)[0];
    const least = [...spots].sort((a, b) => b[1].kept - a[1].kept)[0];
    if (most && most[1].gone >= 2) q.push(["most-turnover", `${T}'s biggest turnover is at ${ROOM_NAME[most[0]]}, where ${most[1].back ? `${count(most[1].gone)} of ${count(most[1].was)} players from ${press.season - 1} are gone` : `all ${count(most[1].was)} players from ${press.season - 1} are gone`}, by We-Draft.com's count as of ${day}.`, roomUrl(slug, most[0])]);
    if (least && least[0] !== most?.[0]) q.push(["least-turnover", `${T} returns ${least[1].gone ? `${count(least[1].back)} of its ${count(least[1].was)}` : `all ${count(least[1].was)} of its`} ${PLAYERS_NAME[least[0]]} from ${press.season - 1}, by We-Draft.com's count as of ${day}.`, roomUrl(slug, least[0])]);
  }
  const blue = ranks.blue[slug];
  if (blue.v >= 5 && (blue.conf <= 5 || of(blue.nat, blue.natOf))) q.push(["blue-chips", `${T} has ${blue.v} former four- and five-star recruits on its projected ${press.season} roster, ${mostText(blue)}, ${said}.`, depthUrl(slug)]);
  return q;
}

// One position's quotes. rows: the team's roster rows (names), signees: its signees.
export function roomQuotes(press, ranks, slug, pos, ms, rows = [], signees = []) {
  const t = press.teams[slug];
  const room = t?.rooms?.[pos];
  if (!room) return [];
  const T = t.s;
  const name = ROOM_NAME[pos];
  const link = roomUrl(slug, pos);
  const S = press.season;
  const here = rows.filter((r) => r.pos === pos);
  const one = PLAYERS_NAME[pos].replace(/men$/, "man").replace(/s$/, "");
  const c = countsOf(t, pos);
  const q = [];
  if (c) {
    const parts = joinNames([c.back && `${count(c.back)} returning`, c.in && plural(c.in, "transfer"), c.hs && plural(c.hs, "incoming freshman", "incoming freshmen")].filter(Boolean));
    const r = ranks.of[pos].now[slug];
    q.push(["count", `${T} has ${plural(c.now, one, PLAYERS_NAME[pos])} on its projected ${S} roster${parts ? ` (${parts})` : ""}, against an average of ${r.conf ? `${countText("now", r.confAvg, true)} ${inConf(r.confName)} and ` : ""}${countText("now", r.natAvg, true)} nationally, according to We-Draft.com.`, link, "How many"]);
    if (c.was >= 2) q.push(["turnover", c.gone ? `${T} returns ${c.back ? count(c.back) : "none"} of its ${count(c.was)} ${PLAYERS_NAME[pos]} from ${S - 1}, with ${joinNames([c.out && `${count(c.out)} in the portal or at a new school`, c.nfl && `${count(c.nfl)} headed to the NFL Draft`, c.elig && `${count(c.elig)} out of eligibility`].filter(Boolean))}, according to We-Draft.com.` : `${T} returns all ${count(c.was)} of its ${PLAYERS_NAME[pos]} from ${S - 1}, according to We-Draft.com.`, link, "Who's back"]);
  }
  const known = room.c.reduce((a, x) => a + x, 0) + room.hs;
  if (known) q.push(["classes", `${T}'s ${PLAYERS_NAME[pos]}, by class: ${makeup(room)}${room.u ? `, plus ${plural(room.u, "player")} whose class isn't on file` : ""}, per We-Draft.com's ${S} depth chart.`, link, "By class"]);
  const empty = CLASSES.filter((_, i) => !room.c[i]).map(([y]) => y).filter((y) => y >= 2);
  // (Only when every player's class is known: otherwise one could be hiding.)
  if (!room.u && empty.length && room.n >= 3) q.push(["gap", `${T} doesn't have a ${joinNames(empty.map((y) => CLASS_WORD[y][0])).replace(" and ", " or ")} among its ${PLAYERS_NAME[pos]}, per We-Draft.com's ${S} depth chart.`, link, "Class gap"]);
  const keep = ranks.keep[pos]?.[slug];
  if (keep) q.push(["production", `As of ${asOfText(ms)}, ${T} ${keep.v < 0.005 ? "doesn't return any" : `returns ${pct(keep.v)}`} of its ${S - 1} ${PROD_NAME[pos]} from ${PLAYERS_NAME[pos]}, against an average of ${keep.conf ? `${pct(keep.confAvg)} ${inConf(keep.confName)} and ` : ""}${pct(keep.natAvg)} nationally, according to We-Draft.com.`, link, "Returning production"]);
  const bc = ranks.bc[pos][slug];
  if (bc.v >= 2 && (bc.conf <= 4 || of(bc.nat, bc.natOf))) q.push(["blue-chips", `${T} has ${count(bc.v)} former four- and five-star recruits among its ${PLAYERS_NAME[pos]}, ${mostText(bc)}, according to We-Draft.com.`, link, "Recruiting"]);
  const left = here.filter((r) => r.f === "p" || r.f === "t").sort((a, b) => (b.s || 0) - (a.s || 0)).map((r) => r.n);
  if (left.length) q.push(["left", `${T} has lost ${plural(left.length, one, PLAYERS_NAME[pos])} to the transfer portal${left.length <= 5 ? `: ${joinNames(left)}` : `, including ${joinNames(left.slice(0, 3))}`}, according to We-Draft.com.`, link, "Portal losses"]);
  const added = here.filter((r) => r.f === "a").map((r) => `${r.n}${r.o ? ` (${r.o})` : ""}`);
  if (added.length) q.push(["added", `${T} has added ${joinNames(added.slice(0, 4))} at ${name} from the transfer portal, according to We-Draft.com.`, link, "Portal additions"]);
  const top = signees.filter((r) => r.pos === pos && r.rs >= 4);
  if (top.length) q.push(["signees", `${cap(joinNames(top.slice(0, 3).map((r) => `${count(r.rs)}-star signee ${r.n}`)))} ${top.length === 1 ? "joins" : "join"} ${T}'s ${PLAYERS_NAME[pos]} in ${S}, per We-Draft.com's depth chart.`, link, "Signees"]);
  return q;
}

// The country's: who's losing, adding and returning the most.
export function nationalQuotes(press, ranks, ms) {
  const T = press.teams;
  const day = asOfText(ms);
  const url = "https://we-draft.com/portal";
  const all = ranks.of.all;
  const top = (r, n = 3) => Object.entries(r).sort((a, b) => a[1].nat - b[1].nat || a[0].localeCompare(b[0])).slice(0, n).map(([slug]) => slug);
  const names = (list, f) => joinNames(list.map((s) => `${T[s].s} (${f(s)})`));
  const q = [];
  // "The most" is only true of a list nobody outside it ties.
  const clean = (r, list) => list.length > 1 && !Object.entries(r).some(([s, x]) => !list.includes(s) && x.v === r[list[list.length - 1]].v);
  const say = (kind, r, f, line, min = 0) => { const list = [3, 4, 5, 2].map((n) => top(r, n)).find((l) => clean(r, l)); if (list && r[list[list.length - 1]].v > min) q.push([kind, line(names(list, f)), url]); };
  say("most-lost", all.out, (s) => T[s].out, (x) => `${x} have lost the most players to the transfer portal as of ${day}, according to We-Draft.com.`);
  say("most-added", all.in, (s) => T[s].in, (x) => `${x} have added the most players from the transfer portal as of ${day}, according to We-Draft.com.`, 1);
  say("most-back", all.kept, (s) => pct(all.kept[s].v), (x) => `${x} return the largest shares of their ${press.season - 1} rosters as of ${day}, according to We-Draft.com.`);
  const any = Object.values(all.out)[0];
  if (any) q.push(["average-lost", `The average FBS team has lost ${countText("out", any.natAvg, true)} players to the transfer portal as of ${day}, according to We-Draft.com.`, url]);
  const kept = Object.values(all.kept)[0];
  if (kept) q.push(["average-back", `The average FBS team returns ${pct(kept.natAvg)} of its ${press.season - 1} roster in ${press.season} as of ${day}, according to We-Draft.com.`, url]);
  // By conference: the average team's losses, most first.
  const confs = Object.values(Object.fromEntries(Object.values(all.out).filter((r) => r.conf).map((r) => [r.confName, r]))).sort((a, b) => b.confAvg - a.confAvg);
  if (confs.length > 1) q.push(["conferences", `By conference, ${confs[0].confName} teams have lost the most players to the portal on average (${countText("out", confs[0].confAvg, true)} each) and ${confs[confs.length - 1].confName} teams the fewest (${countText("out", confs[confs.length - 1].confAvg, true)}) as of ${day}, according to We-Draft.com.`, url]);
  return q;
}
