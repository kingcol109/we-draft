// src/utils/portalSim/portalFrenzy.js
//
// Portal Frenzy (user, 2027-01-02): the Transfer Portal Sim's default mode —
// the UDFA Frenzy's live clock (utils/draftSim/udfa.js) on the REAL portal
// only. The longer game (engine.js) stays as "Portal Period"; its two
// opening windows aren't used here.
//
//   board      no clock: star players, the staff suggests (suggestions)
//   p1         1:30. Players sign only with a reason to (readyNow below)
//   halftime   no clock: who signed, reset the board; CPU schools re-plan
//   p2         1:30. He decides once it's quiet; at 0:00 everyone with an
//              offer signs with his leader
//   done
//
// The highest TOTAL leads, not the highest offer:
//   total = NIL + head start
// The head start is worth a share of his asking price (HEAD) and comes only
// from things anyone can check — would he start (the real depth chart),
// how close is home, how much does the school win, is it one he's known to
// like (interest.js) — plus the school's visits to him. It's never paid. The buttons (priceOf) are what the school
// would actually pay to take the lead, so nobody does that math.
//
// Visits: VISITS a period, VISIT_MAX a player over both, use them or lose them.
//
// Nothing here is a percentage chance of landing him. How CPU schools pick
// their targets (the Portal Period's wantsOf + each school's own opinion)
// stays behind the scenes.
//
// Plain data in, new state out (the one passed in is never changed); seeded,
// so a run replays. Everything the board needs per row is rowOf().
import * as E from "./engine.js";
import * as M from "./models.js";
import { interestBySchool } from "./interest.js";

export const PERIOD_MS = 90000;
export const TICK_MS = 500;
export const CPU_CYCLE_MS = 2500;
export const BOARD_MAX = 25;
export const MAX_SIGNINGS = 20;
export const VISITS = 3;
export const VISIT_MAX = 2;
export const HEAD = { starter: 0.15, rotation: 0.07, home: 0.1, win: 0.1, want: 0.12, visit: 0.1 };
export const HOME_MILES = { full: 100, zero: 500 };
export const MIN_OFFER = 0.6; // × his ask: nobody signs for less
export const KINDS = ["low", "market", "high"];
export const OPEN = { low: 0.85, market: 1, high: 1.15 }; // the first offer, × his ask
export const STEP = { low: 0.05, market: 0.1, high: 0.2 }; // over the top total, × his ask
// Period 1: a clear leader (margin × his ask) nobody's topped for `quiet`, or
// for `horn` when the period ends. Period 2: nobody decides before his
// `hold` (his own draw in the range; bigger stars wait longer, so the last
// half minute matters), then `quiet`.
export const P1 = { quiet: 25000, horn: 15000, margin: 0.15, overpay: 1.25 };
export const P2 = { hold: { 2: [20000, 55000], 3: [25000, 70000], 4: [40000, 82000], 5: [65000, 88000], 6: [75000, 88000] }, quiet: 20000, closing: 15000 };
// (Budgets are the Portal Period's, by tier: user, 2027-01-02.)
// Frenzy's prices, × the Portal Period's ask: only real entrants are for
// sale here, so the same budgets chase fewer players (user, 2027-01-02:
// top schools weren't spending). Checked over full runs: tier 1 went from
// 23% of its money to about 42%.
export const PRICE = { 2: 1.1, 3: 2.25, 4: 2.2, 5: 1.8, 6: 1.7 };
const TOP_QB = 0.85; // 5★ quarterbacks ran past the real market
const CPU_QBS = 2;
const KEPT = 0.15;
const LEVEL_SLACK = 0.5; // tiers under his level a school can be and still fit
const round5k = (n) => Math.ceil(n / 5000 - 1e-6) * 5000;

function rand(s) {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const copy = (s) => ({ ...s, players: { ...s.players }, teams: { ...s.teams } });
const setP = (s, id, patch) => { s.players[id] = { ...s.players[id], ...patch }; return s.players[id]; };
const setT = (s, slug, patch) => { s.teams[slug] = { ...s.teams[slug], ...patch }; return s.teams[slug]; };

// ── Setup ──
// data: loadPortalSim's { pool, factors, tiers, config }. Real moves only:
// out of eligibility / declared players are gone, real entrants are in the
// portal, real commits are at their new schools.
// fans: the mock portal's (fanMock.js) — { [slug]: { [id]: share of that
// school's own runs that signed him } }; every school then goes after who
// its fans sign.
// Real commitments are locked in: on their new rosters, their money spent
// (user, 2027-01-02). scratch: the portal from the start — everyone who
// entered is available and every school has all its money.
export function initFrenzy(data, { userTeam = null, seed = Date.now(), fans = null, scratch = false } = {}) {
  let base = E.initPortalSim(data.pool, { config: data.config, tiers: data.tiers, factors: data.factors, seed, live: true });
  base = E.openNflWindow(base);
  const all = { ...base.players };
  Object.values(all).forEach((p) => {
    if (!p.live) return;
    if (scratch) { all[p.id] = { ...p, status: "portal", realTo: null }; return; }
    all[p.id] = p.realTo && base.teams[p.realTo] ? { ...p, status: "committed", to: p.realTo, deal: { nil: p.ask } } : { ...p, status: p.realTo ? "left" : "portal" };
  });
  base = { ...base, players: all };
  const s = { seed: seed | 0 || 1, phase: "board", t: 0, user: userTeam, base, players: {}, teams: {}, board: [], auto: {}, maxed: {}, log: [] };
  Object.values(all).forEach((p) => {
    if (p.status !== "portal") return;
    s.players[p.id] = { id: p.id, name: p.name, pos: p.pos, sub: p.sub || "", from: p.team, stars: p.stars, elig: p.elig, ask: round5k(p.ask * (PRICE[p.stars] || 1) * (p.pos === "QB" && p.stars >= 5 ? TOP_QB : 1)), home: p.home || null, status: "open", offers: {}, visits: {}, leader: null, top: 0, lastAt: 0, signed: null, hold: 0 };
    const [h0, h1] = P2.hold[p.stars] || P2.hold[2];
    s.players[p.id].hold = Math.round((h0 + (h1 - h0) * rand(s)) / TICK_MS) * TICK_MS;
  });
  Object.values(base.teams).forEach((t) => {
    if (t.fcs) return;
    s.teams[t.slug] = { slug: t.slug, school: t.school, tier: t.tier, budget: t.budget, spent: 0, lead: 0, leading: 0, signed: [], visitsLeft: 0, loc: t.loc, win: t.success, cpu: t.slug !== userTeam && !t.academy, rooms: roomsOf(base, t.slug), plan: [] };
  });
  // How much of its money each top school means to spend this run (see
  // planFor): now and then one has a quiet portal.
  Object.values(s.teams).forEach((t) => { if (t.tier <= UPGRADE.tier) t.aim = t.cpu && rand(s) < UPGRADE.quiet ? 0.25 : 0.6 + 0.35 * rand(s); });
  // The schools he's known to like: { [slug]: { [id]: 1 } }.
  s.likes = interestBySchool(data.interest);
  s.qbs = Object.keys(s.players).filter((id) => s.players[id].pos === "QB");
  if (fans) s.fans = fans;
  // Who each school has signed for real, and what it has left: never under
  // KEPT of its money (our prices are a guess).
  const spent = {};
  Object.values(all).forEach((p) => {
    const t = p.live && p.realTo && p.realTo !== p.team && s.teams[p.realTo];
    if (!t) return;
    (t.real = t.real || []).push(p.id);
    spent[t.slug] = (spent[t.slug] || 0) + p.ask * (PRICE[p.stars] || 1);
  });
  Object.entries(spent).forEach(([slug, n]) => { const t = s.teams[slug]; t.budget = round5k(Math.max(t.budget * KEPT, t.budget - n)); });
  return s;
}
// { [pos]: [{ sub, talent }] } — who's on the roster next season.
function roomsOf(base, slug) {
  const rooms = {};
  E.rosterOf(base, slug).forEach((x) => { (rooms[x.pos] = rooms[x.pos] || []).push({ id: x.id, sub: x.sub || "", talent: M.talent(x) }); });
  return rooms;
}

// ── The head start ──
// starter | rotation | depth: who's ahead of him in the room.
export function roleAt(s, slug, id) {
  const cfg = s.base.cfg;
  const p = s.base.players[id];
  const subs = p.sub ? cfg.cpu?.subStarters?.[p.pos] : null;
  const t = M.talent(p);
  let ahead = 0;
  (s.teams[slug].rooms[p.pos] || []).forEach((x) => {
    if (x.id === id || (subs && x.sub && x.sub !== p.sub)) return;
    if (x.talent > t) ahead += 1; else if (x.talent === t) ahead += 0.5;
  });
  const pt = M.roomPt(ahead, subs?.[p.sub] ?? (cfg.starters[p.pos] || 1), cfg);
  return pt >= cfg.roomPt.starter ? "starter" : pt >= cfg.roomPt.rotation ? "rotation" : "depth";
}
// { total, role, miles, parts: { play, home, win, want, visit } } in dollars.
export function headStart(s, slug, id) {
  const p = s.players[id];
  const t = s.teams[slug];
  const role = roleAt(s, slug, id);
  const miles = M.milesBetween(p.home, t.loc);
  const near = miles == null ? 0 : Math.max(0, Math.min(1, (HOME_MILES.zero - miles) / (HOME_MILES.zero - HOME_MILES.full)));
  const parts = {
    play: Math.round(p.ask * (HEAD[role] || 0)), home: Math.round(p.ask * HEAD.home * near),
    win: Math.round(p.ask * HEAD.win * (t.win || 0)), want: s.likes?.[slug]?.[id] ? Math.round(p.ask * HEAD.want) : 0, visit: Math.round(p.ask * HEAD.visit * (p.visits[slug] || 0)),
  };
  return { total: parts.play + parts.home + parts.win + parts.want + parts.visit, role, miles: miles == null ? null : Math.round(miles), parts };
}

// How interested he is in the school, in words (user, 2027-01-02: a label is
// easier to read than the number behind it): the head start as a share of
// his ask → 0 low | 1 mild | 2 high | 3 very high.
export const INTEREST = ["Low Interest", "Mild Interest", "High Interest", "Very High Interest"];
const INTEREST_AT = [0.11, 0.2, 0.3];
export const interestOf = (head, ask) => INTEREST_AT.filter((x) => head.total / ask >= x).length;

// ── Money ──
// The user's auto-bids hold their whole max (less an offer already leading).
// but: leave this player's own auto-bid out of it.
export const autoHeld = (s, slug, but = null) => (slug !== s.user ? 0 : Object.entries(s.auto).reduce((n, [id, max]) => {
  const p = s.players[id];
  return id === but || p.status !== "open" ? n : n + Math.max(0, max - (p.leader === slug ? p.held : 0));
}, 0));
export const budgetLeft = (s, slug, but = null) => s.teams[slug].budget - s.teams[slug].spent - s.teams[slug].lead - autoHeld(s, slug, but);
// What this button would cost the school: the NIL that takes the lead.
export function priceOf(s, slug, id, kind) {
  const p = s.players[id];
  const mine = p.offers[slug] || 0;
  const want = p.leader && p.leader !== slug ? p.top + p.ask * STEP[kind] - headStart(s, slug, id).total
    : p.leader === slug ? mine + p.ask * STEP[kind] : p.ask * OPEN[kind];
  return round5k(Math.max(want, p.ask * MIN_OFFER, mine));
}
const live = (s) => s.phase === "p1" || s.phase === "p2";
// The user's opening offers can go in before the clock starts.
const bidding = (s) => live(s) || s.phase === "board";
const inOnHim = (p, slug) => p.offers[slug] != null || p.visits[slug] > 0;
// Why the school can't (null when it can).
export function offerBlock(s, slug, id, nil) {
  const p = s.players[id];
  if (!bidding(s) || !p || p.status !== "open") return "closed";
  if (p.from === slug) return "own";
  if (s.phase === "p2" && PERIOD_MS - s.t <= P2.closing && !inOnHim(p, slug)) return "late";
  const t = s.teams[slug];
  const held = p.leader === slug ? p.offers[slug] : 0;
  if (!held && t.signed.length + t.leading >= MAX_SIGNINGS) return "full";
  if (nil - held > budgetLeft(s, slug, id)) return "budget";
  return null;
}
export function visitBlock(s, slug, id) {
  const p = s.players[id];
  if (!live(s) || !p || p.status !== "open") return "closed";
  if (p.from === slug) return "own";
  if (s.teams[slug].visitsLeft < 1) return "none";
  if ((p.visits[slug] || 0) >= VISIT_MAX) return "max";
  return null;
}

// Who leads: the highest total among offers their schools can still cover
// (an offer a school can no longer afford comes off). Ties: who led stays.
// (A CPU school never holds more than CPU_QBS quarterbacks, signed or leading.)
function canHold(s, slug, id, nil) {
  const t = s.teams[slug];
  return nil <= budgetLeft(s, slug, id) && t.signed.length + t.leading < MAX_SIGNINGS && !(t.cpu && s.players[id].pos === "QB" && qbsOf(s, slug) >= CPU_QBS);
}
function settle(s, id, { fresh = false } = {}) {
  let p = s.players[id];
  const was = p.leader;
  if (was) {
    const t = s.teams[was];
    setT(s, was, { lead: t.lead - p.held, leading: t.leading - 1 });
    p = setP(s, id, { leader: null, held: 0 });
  }
  const ranked = Object.entries(p.offers).map(([slug, nil]) => ({ slug, nil, total: nil + headStart(s, slug, id).total }))
    .sort((a, b) => b.total - a.total || (b.slug === was) - (a.slug === was));
  const offers = { ...p.offers };
  while (ranked.length && !canHold(s, ranked[0].slug, id, ranked[0].nil)) delete offers[ranked.shift().slug];
  const best = ranked[0] || null;
  const moved = fresh || (best?.slug || null) !== was;
  p = setP(s, id, { offers, leader: best?.slug || null, held: best?.nil || 0, top: best?.total || 0, second: ranked[1]?.total || 0, ...(moved ? { lastAt: s.t } : {}) });
  if (best) { const t = s.teams[best.slug]; setT(s, best.slug, { lead: t.lead + best.nil, leading: t.leading + 1 }); }
  return p;
}
function putOffer(s, slug, id, nil) {
  setP(s, id, { offers: { ...s.players[id].offers, [slug]: nil } });
  settle(s, id, { fresh: true });
}
function putVisit(s, slug, id) {
  const p = s.players[id];
  setT(s, slug, { visitsLeft: s.teams[slug].visitsLeft - 1 });
  setP(s, id, { visits: { ...p.visits, [slug]: (p.visits[slug] || 0) + 1 } });
  settle(s, id);
}

// Players on the board who've signed don't use up a spot.
export const boardCount = (s) => s.board.filter((id) => s.players[id].status === "open").length;
const without = (o, id) => { if (!(id in o)) return o; const n = { ...o }; delete n[id]; return n; };

// ── The user's buttons (every one of them is in the board row) ──
export function star(prev, id) {
  const on = prev.board.includes(id);
  if (!on && (boardCount(prev) >= BOARD_MAX || prev.players[id]?.status !== "open")) return prev;
  // Off the board: an opening offer comes back. Once the clock's run, a
  // player the school leads for stays on.
  if (on && prev.players[id].status === "open" && prev.players[id].leader === prev.user) {
    if (prev.phase !== "board") return prev;
    const s = copy(prev);
    setP(s, id, { offers: {} });
    s.auto = without(s.auto, id);
    settle(s, id);
    return { ...s, board: prev.board.filter((x) => x !== id) };
  }
  return { ...prev, auto: on ? without(prev.auto, id) : prev.auto, board: on ? prev.board.filter((x) => x !== id) : [...prev.board, id] };
}
export function bid(prev, id, kind) {
  const nil = priceOf(prev, prev.user, id, kind);
  if (offerBlock(prev, prev.user, id, nil)) return prev;
  const s = copy(prev);
  // Bidding past his auto-bid's max by hand ends the auto-bid.
  if (s.auto[id] != null && nil > s.auto[id]) s.auto = without(s.auto, id);
  putOffer(s, prev.user, id, nil);
  return s.board.includes(id) || boardCount(s) >= BOARD_MAX ? s : { ...s, board: [...s.board, id] };
}
export function visit(prev, id) {
  if (visitBlock(prev, prev.user, id)) return prev;
  const s = copy(prev);
  putVisit(s, prev.user, id);
  return s;
}

// Auto-bid (the UDFA Frenzy's): the most the user would pay. Whenever
// another school leads, the smallest offer that takes it back, up to max.
// Set at any time, halftime included; out of room, it ends and the money
// comes back.
export function autoBlock(s, id, max) {
  const p = s.players[id];
  if (!p || p.status !== "open" || s.phase === "done") return "closed";
  if (p.from === s.user) return "own";
  if (!(max >= round5k(p.ask * MIN_OFFER))) return "min";
  if (p.leader === s.user ? max <= p.held : p.leader && max + headStart(s, s.user, id).total <= p.top) return "low";
  const held = p.leader === s.user ? p.held : 0;
  if (!held && s.teams[s.user].signed.length + s.teams[s.user].leading >= MAX_SIGNINGS) return "full";
  return max - held > budgetLeft(s, s.user, id) ? "budget" : null;
}
function runAuto(s) {
  Object.entries(s.auto).forEach(([id, max]) => {
    const p = s.players[id];
    if (p.status !== "open") { s.auto = without(s.auto, id); return; }
    if (p.leader === s.user || !bidding(s)) return;
    const nil = Math.min(priceOf(s, s.user, id, "low"), max);
    if ((p.leader && nil + headStart(s, s.user, id).total <= p.top) || offerBlock(s, s.user, id, nil)) { s.auto = without(s.auto, id); s.maxed = { ...s.maxed, [id]: max }; return; }
    putOffer(s, s.user, id, nil);
  });
}
export function setAuto(prev, id, max) {
  if (autoBlock(prev, id, max)) return prev;
  const s = copy(prev);
  s.auto = { ...s.auto, [id]: max };
  s.maxed = without(s.maxed, id);
  if (!s.board.includes(id) && boardCount(s) < BOARD_MAX) s.board = [...s.board, id];
  runAuto(s);
  return s;
}
export const clearAuto = (prev, id) => ({ ...prev, auto: without(prev.auto, id) });

// ── Where he stands ──
// Is the school at his level? (Portal Period's idealTier by stars.)
export const fitsLevel = (s, slug, id) => s.teams[slug].tier <= (s.base.cfg.idealTier[s.players[id].stars] ?? 4.5) + LEVEL_SLACK;
// { key: none | bigger | close | quiet | signed | unsigned, signIn: ms or null }
//   none    no offers        bigger  waiting on bigger schools (period 1)
//   close   too close to call (period 1)
//   quiet   ready: signs in signIn unless he's topped
export function standing(s, id) {
  const p = s.players[id];
  if (p.status !== "open") return { key: p.status, signIn: null };
  if (!p.leader) return { key: "none", signIn: null };
  if (s.phase === "p2") return { key: "quiet", signIn: Math.max(0, Math.min(PERIOD_MS - s.t, Math.max(p.hold, p.lastAt + P2.quiet) - s.t)) };
  if (!fitsLevel(s, p.leader, id) && p.held < p.ask * P1.overpay) return { key: "bigger", signIn: null };
  if (p.second && p.top - p.second < p.ask * P1.margin) return { key: "close", signIn: null };
  return { key: "quiet", signIn: Math.max(0, p.lastAt + P1.quiet - s.t) };
}
// Everything a board row shows, for the user's school.
export function rowOf(s, id, slug = s.user) {
  const p = s.players[id];
  const head = headStart(s, slug, id);
  const prices = Object.fromEntries(KINDS.map((k) => { const nil = priceOf(s, slug, id, k); return [k, { nil, block: offerBlock(s, slug, id, nil) }]; }));
  return { player: p, head, interest: interestOf(head, p.ask), auto: slug === s.user ? s.auto[id] ?? null : null, maxed: slug === s.user && p.leader !== slug ? s.maxed[id] ?? null : null, prices, visits: p.visits[slug] || 0, visitBlock: visitBlock(s, slug, id), mine: p.offers[slug] ?? null, leading: p.leader === slug, leader: p.leader, suitors: Object.keys(p.offers).length, ...standing(s, id) };
}
// His recruitment, best first, for the player's card: every school in on him.
export const racesOf = (s, id) => [...new Set([...Object.keys(s.players[id].offers), ...Object.keys(s.players[id].visits)])]
  .map((slug) => { const nil = s.players[id].offers[slug] ?? null; const head = headStart(s, slug, id); return { slug, nil, head, total: nil == null ? null : nil + head.total }; })
  .sort((a, b) => (b.total ?? -1) - (a.total ?? -1));

// ── CPU schools ──
// One entry a want (the Portal Period's wants, plus bodies at thin
// positions): its ranked targets, each with the most it would pay.
const BODY_SHARE = 0.95; // a roster short of its freshmen, × cfg.rosterSize
const LIST = 14;
const UPGRADE = { tier: 1, quiet: 0.2, pos: [["WR", 2], ["OL", 2], ["DL", 1], ["EDGE", 2], ["LB", 1], ["DB", 2], ["RB", 1], ["TE", 1]] };
const STAR_WANTS = { 1: 1 }; // by tier
function wantsFor(s, slug) {
  const cfg = s.base.cfg;
  const t = s.teams[slug];
  const std = cfg.cpu.standard[t.tier] ?? 3.5;
  const wants = E.wantsOf(s.base, slug).filter((w) => w.kind !== "body").map((w) => ({ ...w }));
  Object.entries(cfg.rosterSize).forEach(([pos, [avg]]) => {
    const group = pos === "DL" ? ["DL", "EDGE"] : [pos];
    const have = group.reduce((n, g) => n + (t.rooms[g] || []).length, 0) + wants.filter((w) => group.includes(w.pos)).length;
    for (let i = have; i < Math.round(avg * BODY_SHARE); i += 1) wants.push({ pos: group[i % group.length], kind: "body", min: Math.max(0.25, std - 2.5), max: pos === "QB" ? std - 1.25 : null, base: Math.max(0.25, std - 2.5) - 0.75, pri: 0.3 });
  });
  return wants.sort((a, b) => b.pri - a.pri).slice(0, MAX_SIGNINGS - t.signed.length);
}
function planFor(s, slug, byPos) {
  const cfg = s.base.cfg;
  const t = s.teams[slug];
  const agg = cfg.aggressiveness[t.tier] || 1;
  const plan = wantsFor(s, slug).map((w) => {
    const list = (byPos[w.pos] || []).map((id) => {
      const p = s.players[id];
      if (p.status !== "open" || p.from === slug || (w.sub && p.sub && w.sub !== p.sub)) return null;
      const opinion = E.opinionOf(s.base, slug, id);
      const level = E.effOf(s.base.players[id], cfg) + opinion;
      if (level < w.min || (w.max != null && level > w.max)) return null;
      // A player well over the school's head: only a few tries, and only near home or to start.
      const reach = t.tier - (cfg.idealTier[p.stars] ?? 4.5);
      if (reach > 1.6) return null;
      const head = headStart(s, slug, id).total / p.ask;
      const ceiling = p.ask * agg * (0.85 + 0.25 * Math.min(1, w.pri / 2.5) + 0.15 * opinion + 0.2 * rand(s));
      // The most of its money one player gets: more for a star or a big need.
      const most = (t.budget - t.spent) * (p.stars >= 5 ? 0.8 : w.pri >= 1.5 ? 0.5 : 0.3);
      if (p.ask * MIN_OFFER > most) return null;
      return { id, ceiling: Math.min(ceiling, most), score: (level - w.base) + 2 * head - 0.35 * Math.max(0, reach) + 0.5 * rand(s) };
    }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, LIST);
    return { pos: w.pos, kind: w.kind, pri: w.pri, list, on: null, wake: w.pri >= 1.5 ? rand(s) * 5000 : rand(s) * (w.kind === "body" ? 35000 : 20000) };
  }).filter((w) => w.list.length);
  // No holes is no reason to sit out (user, 2027-01-02: Notre Dame and
  // Tennessee barely spent): until the spots it's serious about add up to
  // its aim, a top school goes after 4★+ players who'd start for it, two a
  // position at most, ahead of bodies.
  if (t.aim) {
    let goal = t.budget * t.aim - t.spent - plan.filter((w) => w.pri >= 1.5).reduce((n, w) => n + w.list[0].ceiling, 0);
    const spots = UPGRADE.pos.flatMap(([pos, most]) => {
      const have = plan.filter((w) => w.pos === pos && w.pri >= 1.5).length;
      const list = (byPos[pos] || []).map((id) => s.players[id]).filter((p) => p.stars >= 4 && p.from !== slug && roleAt(s, slug, p.id) === "starter")
        .map((p) => ({ id: p.id, ceiling: Math.min(p.ask * agg * (1.05 + 0.3 * rand(s)), (t.budget - t.spent) * 0.5), score: p.stars + E.opinionOf(s.base, slug, p.id) + 2 * (headStart(s, slug, p.id).total / p.ask) }))
        .sort((a, b) => b.score - a.score);
      return Array.from({ length: Math.max(0, most - have) }, (_, k) => ({ pos, list: list.filter((_x, j) => j % most === k).slice(0, LIST), at: rand(s) + 0.5 * k })).filter((x) => x.list.length);
    }).sort((a, b) => a.at - b.at);
    while (goal > 0 && spots.length) {
      const { pos, list } = spots.shift();
      goal -= list[0].ceiling;
      // It takes the place of a small want there, or the last body.
      const weak = plan.findIndex((w) => w.pos === pos && w.pri < 1.5);
      if (weak >= 0) plan.splice(weak, 1); else if (plan.length >= MAX_SIGNINGS - t.signed.length) plan.pop();
      plan.unshift({ pos, kind: "upgrade", pri: 1.5, list, on: null, wake: rand(s) * 15000 });
    }
  }
  // Stars, need or not (user, 2027-01-02: a 6★ kept landing at middling
  // schools): every top school goes after one, if he'd play there.
  for (let n = STAR_WANTS[t.tier] || 0; n > 0; n -= 1) {
    const list = Object.values(byPos).flat().map((id) => s.players[id]).filter((p) => p.stars >= 5 && p.status === "open" && p.from !== slug).map((p) => {
      const head = headStart(s, slug, p.id);
      if (head.role === "depth" || (p.pos === "QB" && head.role !== "starter")) return null;
      const ceiling = Math.min(p.ask * agg * (1.05 + 0.3 * rand(s)), (t.budget - t.spent) * 0.8);
      return p.ask * MIN_OFFER > ceiling ? null : { id: p.id, ceiling, score: p.stars + 3 * (head.total / p.ask) + 1.5 * rand(s) };
    }).filter(Boolean).sort((a, b) => b.score - a.score);
    if (list.length) plan.unshift({ pos: s.players[list[0].id].pos, kind: "star", pri: 2.5, list, on: null, wake: rand(s) * 8000 });
  }
  return oneQb(s, slug, withLikes(s, slug, s.fans?.[slug] ? withFans(s, slug, plan) : plan));
}
// One quarterback at a time (user, 2027-01-02: "they pick one and can fall
// back to the other one"): every serious want there becomes one list, and
// it's gone once he's signed. Cheap depth is its own thing.
const isQb1 = (w) => w.pos === "QB" && w.kind !== "star" && w.kind !== "body";
const hasQb = (s, slug) => (s.teams[slug].real || []).some((id) => s.base.players[id].pos === "QB" && s.base.players[id].stars >= 3) || s.teams[slug].signed.some((id) => s.players[id].pos === "QB" && s.players[id].stars >= 3);
function oneQb(s, slug, plan) {
  const all = plan.filter(isQb1);
  if (!all.length) return plan;
  if (hasQb(s, slug)) return plan.filter((w) => !isQb1(w));
  if (all.length < 2) return plan;
  const seen = new Set();
  const list = all.flatMap((w) => w.list).filter((c) => !seen.has(c.id) && seen.add(c.id));
  return plan.filter((w) => !isQb1(w) || w === all[0]).map((w) => (w === all[0] ? { ...w, list } : w));
}
// Players known to like the school (interest.js) go on its board, usually at
// the top of a spot it's filling. Never more spots than it has: one
// quarterback, or as many as it needs at the position, and the rest are who
// it turns to next. Who's first is the school's own ranking.
const LIKED_PAY = [1.25, 0.4]; // the most it pays for one, × his ask: from, and up to this much more
const LIKED_FIRST = 0.75; // how often they come before the school's own list
function withLikes(s, slug, plan) {
  const t = s.teams[slug];
  const by = {};
  Object.keys(s.likes?.[slug] || {}).forEach((id) => { const p = s.players[id]; if (p && p.status === "open" && p.from !== slug) (by[p.pos] = by[p.pos] || []).push(p); });
  let out = plan;
  Object.entries(by).forEach(([pos, players]) => {
    const left = t.budget - t.spent;
    const order = players.map((p) => {
      const most = left * (p.stars >= 5 ? 0.8 : 0.5);
      if (p.ask * MIN_OFFER > most) return null;
      const level = E.effOf(s.base.players[p.id], s.base.cfg) + E.opinionOf(s.base, slug, p.id);
      return { id: p.id, ceiling: Math.min(p.ask * (LIKED_PAY[0] + LIKED_PAY[1] * rand(s)), most), score: level + 2 * (headStart(s, slug, p.id).total / p.ask) + 0.5 * rand(s) };
    }).filter(Boolean).sort((a, b) => b.score - a.score);
    const real = out.filter((w) => w.pos === pos && w.kind !== "star" && w.pri >= 1.5).length;
    const have = t.signed.filter((id) => s.players[id].pos === pos && s.likes[slug][id]).length;
    const n = pos === "QB" ? (hasQb(s, slug) ? 0 : Math.min(1, order.length)) : Math.min(order.length, Math.max(1, real) - have);
    if (n < 1) return;
    const ids = new Set(order.map((x) => x.id));
    out = out.map((w) => (w.list.some((c) => ids.has(c.id)) ? { ...w, list: w.list.filter((c) => !ids.has(c.id)) } : w)).filter((w) => w.list.length);
    for (let i = 0; i < n; i += 1) {
      const mine = order.filter((_, j) => j % n === i);
      // The spot it takes: its biggest one there, a small one, or the last body.
      let at = out.findIndex((w) => w.pos === pos && w.kind !== "star" && !w.liked);
      const rest = at >= 0 ? out[at].list : [];
      const was = at >= 0 ? out[at] : null;
      if (at < 0 && out.length >= MAX_SIGNINGS - t.signed.length) at = out.length - 1;
      out = at >= 0 ? out.filter((_, j) => j !== at) : [...out];
      const first = !rest.length || rand(s) < LIKED_FIRST;
      out.unshift({ pos, kind: first ? "like" : was.kind, liked: true, pri: Math.max(2, was?.pri || 0), list: first ? [...mine, ...rest] : [rest[0], ...mine, ...rest.slice(1)], on: null, wake: rand(s) * 8000 });
    }
  });
  return out;
}
// The mock portal's schools: as many spots a position as the school's fans
// fill there in a run, each going after one of their players — who, drawn
// by how often they sign him. They go in ahead of the sim's own needs.
function withFans(s, slug, plan) {
  const t = s.teams[slug];
  const by = {};
  Object.entries(s.fans[slug]).forEach(([id, share]) => {
    const p = s.players[id];
    if (!p || p.from === slug) return;
    const g = (by[p.pos] = by[p.pos] || { sum: 0, list: [] });
    g.sum += share;
    if (p.status === "open") g.list.push({ p, at: Math.log(share) - Math.log(-Math.log(Math.max(1e-9, rand(s)))) });
  });
  // A school with plenty of runs to go by: its fans decide on the stars too.
  const sure = Object.values(s.fans[slug]).reduce((n, x) => n + x, 0) >= 3;
  const out = plan.filter((w) => !(sure && w.kind === "star"));
  const top = Math.max(...Object.values(s.fans[slug]));
  Object.entries(by).forEach(([pos, { sum, list }]) => {
    const have = t.signed.filter((id) => s.players[id].pos === pos && s.fans[slug][id]).length;
    const n = Math.min(list.length, Math.floor(sum + rand(s)) - have);
    const order = list.sort((a, b) => b.at - a.at);
    for (let i = 0; i < n; i += 1) {
      // Their favorites are worth overpaying for.
      const targets = order.filter((_, j) => j % n === i).slice(0, 6)
        .map(({ p, at }) => ({ id: p.id, ceiling: Math.min(p.ask * (1.25 + 0.7 * (s.fans[slug][p.id] / top) + 0.3 * rand(s)), (t.budget - t.spent) * 0.7), score: at }));
      const weak = out.map((w) => w.pos === pos && w.kind !== "fan").lastIndexOf(true);
      if (weak >= 0) out.splice(weak, 1); else if (out.length >= MAX_SIGNINGS - t.signed.length) out.pop();
      out.unshift({ pos, kind: "fan", pri: 2.5, list: targets, on: null, wake: rand(s) * 6000 });
    }
  });
  return out;
}
function planAll(s) {
  const byPos = {};
  Object.values(s.players).forEach((p) => { if (p.status === "open") (byPos[p.pos] = byPos[p.pos] || []).push(p.id); });
  Object.values(s.teams).forEach((t) => setT(s, t.slug, { visitsLeft: VISITS, plan: t.cpu ? planFor(s, t.slug, byPos) : t.plan }));
}
// Two targets in play at a hole, one elsewhere. The plan entry is filled
// once he signs; lose him and the next on the list is up.
const qbsOf = (s, slug) => s.qbs.filter((id) => { const p = s.players[id]; return p.status === "signed" ? p.signed.slug === slug : p.status === "open" && p.leader === slug; }).length;
function cpuMoves(s) {
  const order = Object.keys(s.teams).filter((k) => s.teams[k].cpu).map((k) => [rand(s), k]).sort((a, b) => a[0] - b[0]);
  order.forEach(([, slug]) => {
    let moves = 0;
    for (const w of s.teams[slug].plan) {
      if (moves >= 2) break;
      if (w.filled || s.t < w.wake || (w.pos === "QB" && qbsOf(s, slug) >= CPU_QBS)) continue;
      if (w.list.some((c) => s.players[c.id].leader === slug && s.players[c.id].status === "open")) continue;
      if (rand(s) > (w.pri >= 1.5 ? 0.6 : 0.35)) continue;
      for (const c of w.list) {
        const p = s.players[c.id];
        if (p.status !== "open") continue;
        const r = rand(s);
        let nil = priceOf(s, slug, c.id, r < 0.55 ? "low" : r < 0.9 ? "market" : "high");
        if (nil > c.ceiling) nil = priceOf(s, slug, c.id, "low");
        // A visit when money won't do it, or to hold off a close race.
        if (nil > c.ceiling && w.pri >= 1 && !visitBlock(s, slug, c.id) && inOnHim(p, slug)) { putVisit(s, slug, c.id); moves += 1; if (s.players[c.id].leader === slug) break; nil = priceOf(s, slug, c.id, "low"); }
        if (nil > c.ceiling || offerBlock(s, slug, c.id, nil)) continue;
        putOffer(s, slug, c.id, nil);
        moves += 1;
        break;
      }
    }
    // Visits go to its biggest targets, spread over the period.
    const t = s.teams[slug];
    if (t.visitsLeft > 0 && rand(s) < 0.09) {
      const w = t.plan.find((x) => !x.filled && x.list.some((c) => s.players[c.id].status === "open" && s.players[c.id].offers[slug] && !visitBlock(s, slug, c.id)));
      const c = w?.list.find((x) => s.players[x.id].status === "open" && s.players[x.id].offers[slug] && !visitBlock(s, slug, x.id));
      if (c) putVisit(s, slug, c.id);
    }
  });
}

// ── The clock ──
function signsNow(s, id, over) {
  const { key, signIn } = standing(s, id);
  return key === "quiet" && (signIn === 0 || (over && s.t - s.players[id].lastAt >= P1.horn));
}
function signNow(s, ids) {
  const touched = new Set();
  ids.forEach((id) => {
    const p = s.players[id];
    const slug = p.leader;
    const nil = p.held;
    const t = s.teams[slug];
    const bp = s.base.players[id];
    setP(s, id, { status: "signed", signed: { slug, nil, period: s.phase, t: s.t, suitors: Object.keys(p.offers).length } });
    setT(s, slug, {
      spent: t.spent + nil, lead: t.lead - nil, leading: t.leading - 1, signed: [...t.signed, id],
      rooms: { ...t.rooms, [p.pos]: [...(t.rooms[p.pos] || []), { id, sub: bp.sub || "", talent: M.talent(bp) }] },
      // (A star fills the star chase and the need he was also on.)
      plan: (() => { let done = false; return t.plan.map((w) => { if (w.filled || !w.list.some((c) => c.id === id) || (done && w.kind !== "star")) return w; if (w.kind !== "star") done = true; return { ...w, filled: id }; }); })(),
    });
    s.log = [...s.log, { id, slug, nil, period: s.phase, t: s.t }];
    touched.add(`${slug}|${p.pos}`);
  });
  // The room got more crowded: that school's other offers there are worth less.
  if (touched.size) {
    Object.values(s.players).forEach((p) => {
      if (p.status === "open" && Object.keys(p.offers).some((slug) => touched.has(`${slug}|${p.pos}`))) settle(s, p.id);
    });
  }
}
export function startPeriod(prev) {
  if (prev.phase !== "board" && prev.phase !== "half") return prev;
  const s = copy(prev);
  s.phase = prev.phase === "board" ? "p1" : "p2";
  s.t = 0;
  // Halftime signings are on the rosters the CPU plans from.
  if (s.phase === "p2") {
    const players = { ...s.base.players };
    s.log.forEach((l) => { players[l.id] = { ...players[l.id], status: "committed", to: l.slug, deal: { nil: l.nil, pt: roleAt(s, l.slug, l.id) } }; });
    s.base = { ...s.base, players };
    Object.values(s.players).forEach((p) => { if (p.status === "open") setP(s, p.id, { lastAt: 0 }); });
  }
  planAll(s);
  runAuto(s);
  return s;
}
export function tick(prev, dt = TICK_MS) {
  if (!live(prev)) return prev;
  const s = copy(prev);
  s.t = Math.min(PERIOD_MS, prev.t + dt);
  const over = s.t >= PERIOD_MS;
  if (!over && Math.floor(s.t / CPU_CYCLE_MS) > Math.floor(prev.t / CPU_CYCLE_MS)) cpuMoves(s);
  if (!over) runAuto(s);
  const open = Object.values(s.players).filter((p) => p.status === "open" && p.leader);
  signNow(s, open.filter((p) => (over && s.phase === "p2") || signsNow(s, p.id, over)).map((p) => p.id));
  if (over) {
    if (s.phase === "p2") Object.values(s.players).forEach((p) => { if (p.status === "open") setP(s, p.id, { status: "unsigned" }); });
    s.phase = s.phase === "p1" ? "half" : "done";
  }
  return s;
}
// The rest of this period at once.
export function finishPeriod(prev) {
  let s = prev;
  while (live(s)) s = tick(s);
  return s;
}

// ── The staff's suggestions (the user's board) ──
// Who a CPU school in the user's place would go after, and why:
// [{ id, pos, kind, role, miles }]: whoever's known to like the school
// (interest.js), then the biggest spots first, two a spot.
const BIG_MAX = 3;
const BIG_SHARE = 0.25;
const LIST_MONEY = 2;
const LIKES_MAX = 10;
const CHEAP = 0.06; // depth this cheap always fits
export function suggestions(prev, max = 15) {
  const s = copy(prev);
  const byPos = {};
  Object.values(s.players).forEach((p) => { if (p.status === "open") (byPos[p.pos] = byPos[p.pos] || []).push(p.id); });
  const seen = new Set();
  const out = [];
  // A list the school could really chase: BIG_MAX expensive players (over
  // BIG_SHARE of its money), and no more asking than LIST_MONEY × its money.
  const money = s.teams[s.user].budget - s.teams[s.user].spent;
  let big = 0;
  let asks = 0;
  const fits = (c) => { const a = s.players[c.id].ask; return !seen.has(c.id) && (a <= money * CHEAP || asks + a <= money * LIST_MONEY) && (a <= money * BIG_SHARE || big < BIG_MAX); };
  // A kicker or punter only when there's nobody on the roster, and last.
  const kick = (w) => w.pos === "K" || w.pos === "P";
  const near = {};
  Object.keys(s.likes?.[s.user] || {}).map((id) => s.players[id]).filter((p) => p && p.status === "open" && p.from !== s.user).sort((a, b) => b.stars - a.stars).slice(0, LIKES_MAX).forEach((p) => {
    const head = headStart(s, s.user, p.id);
    seen.add(p.id);
    near[p.pos] = (near[p.pos] || 0) + 1;
    out.push({ id: p.id, pos: p.pos, kind: "like", role: head.role, miles: head.miles });
  });
  const wants = planFor(s, s.user, byPos).filter((w) => !kick(w) || !(s.teams[s.user].rooms[w.pos] || []).length);
  [...wants.filter((w) => !kick(w)).slice(0, max - wants.filter(kick).length), ...wants.filter(kick)].forEach((w) => {
    for (let n = w.pri >= 1.5 ? 2 : 1; n > 0; n -= 1) {
      if (near[w.pos] > 0) { near[w.pos] -= 1; continue; } // (that spot's already got a name)
      const c = w.list.find(fits);
      if (!c) break;
      seen.add(c.id);
      asks += s.players[c.id].ask;
      if (s.players[c.id].ask > money * BIG_SHARE) big += 1;
      const head = headStart(s, s.user, c.id);
      out.push({ id: c.id, pos: w.pos, kind: w.kind, role: head.role, miles: head.miles });
    }
  });
  const field = out.filter((x) => !kick(x));
  const kicks = out.filter(kick);
  return [...field.slice(0, Math.max(0, max - kicks.length)), ...kicks];
}

// ── The final classes ──
// Every school's: score = stars² summed. rank: in the country. grade:
// against the schools at its own level (the same kind of budget).
const GRADES = [[0.08, "A+"], [0.2, "A"], [0.32, "A-"], [0.44, "B+"], [0.56, "B"], [0.67, "B-"], [0.78, "C+"], [0.88, "C"], [0.95, "C-"], [1.01, "D"]];
export function finalClasses(s) {
  const list = Object.values(s.teams).map((t) => ({ slug: t.slug, school: t.school, tier: t.tier, n: t.signed.length, spent: t.spent, ids: t.signed, score: t.signed.reduce((n, id) => n + s.players[id].stars ** 2, 0) }))
    .sort((a, b) => b.score - a.score || b.n - a.n);
  const peers = {};
  list.forEach((c) => { (peers[c.tier] = peers[c.tier] || []).push(c); });
  return list.map((c, i) => {
    const group = peers[c.tier];
    const place = group.findIndex((x) => x.score === c.score) / Math.max(1, group.length);
    return { ...c, rank: i + 1, of: list.filter((x) => x.n).length, grade: c.n ? GRADES.find(([p]) => place < p)[1] : null };
  });
}
