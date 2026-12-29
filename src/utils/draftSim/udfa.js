// src/utils/draftSim/udfa.js
//
// The UDFA Frenzy (Draft Sim option, off by default — user, 2026-12-12):
// after a full draft, every team gets $1M to sign the best players nobody
// drafted, live, on a 3:00 clock. No portal-style offer sheets — each
// player has three buttons: Bid Low / Bid Medium / Bid High (+$5K / +$10K /
// +$25K over the top offer; a first offer opens at $50K / $60K / $75K).
//
// A player signs with his top offer once nobody's topped it for QUIET_MS
// (he "makes his decision"); at 0:00 everyone with an offer signs with his
// top one and the rest go unsigned. A team's leading offers count against
// its budget until they're beaten.
//
// CPU teams (user, 2026-12-12) set their plan before the clock: a goal of
// 10–15 signings and a ranked list — 3–5 top targets (the bidding wars:
// first in, most aggressive, big jumps) and then depth at their needs from
// anywhere on the board (in from the start too, but less often and mostly
// small raises, up to ~$50–90K). Lose a target and the next one on the list
// takes his slot; with the list run dry, the best open players nobody's
// offered (at the minimum) — every team fills its class, so only the bottom
// of the pool goes unsigned. Teams short of their goal push harder as the
// clock runs down. Ceilings: his market value (the best UDFA ~$290K, falling
// off fast) × their interest — how their own draft board (teamRank) has him
// against the consensus and their unfilled needs at his spot (needFor) —
// less as their money goes, less again for each player already signed at
// his position, and never so much they can't pay $50K for each slot left.
// Any player who draws an offer can also pull in a team that needs his
// position (a counter now and then), so a lone $50K offer isn't a sure thing.
// The user's own plan is the same, unused for bidding: the War Room.
//
// Pure: every function takes the state and returns a new one (seeded rng —
// engine rngNext — so a run replays the same).
import { available, needFor, teamRank, rngNext, positionValue, needWeight, isSpecialist, SPECIALISTS } from "./engine";

export const UDFA_BUDGET = 1000000;
export const UDFA_CLOCK_MS = 180000;
export const UDFA_TICK_MS = 500;
// The CPU teams make their offers in rounds this far apart (user,
// 2026-12-13: not instantly) — decisions and auto-bids still run every tick.
export const CPU_CYCLE_MS = 2500;
// No new offer for this long → he signs with the top one.
export const QUIET_MS = 20000;
export const MAX_SIGNINGS = 15;
export const BIDS = {
  low: { label: "Bid Low", step: 5000, open: 50000 },
  market: { label: "Bid Medium", step: 10000, open: 60000 },
  high: { label: "Bid High", step: 25000, open: 75000 },
};
// Auto-bid (user, 2026-12-13): the user sets a max; whenever he's topped,
// his team answers with the top offer + AUTO_STEP, up to the max. The whole
// max is held against the budget while it's live; what's left of it comes
// back once the player signs (or the auto-bid runs out).
export const AUTO_STEP = 25000;
// The CPU's odds were set per second; a cycle is CPU_CYCLE_MS of them.
const PER_CYCLE = CPU_CYCLE_MS / 1000;
// At most this many CPU offers a cycle.
const MAX_CPU_BIDS = Math.round(14 * PER_CYCLE);
const URGENT = ["Upgrade Needed", "Expiring Contract", "Aging Talent", "Upgrade Wanted"];

// A player's market by BOARD rank (user, 2026-12-14) — not where he
// falls among the undrafted: a top-10 talent who somehow went undrafted is
// worth the max to everyone; the usual best UDFA (a board rank around 200
// after seven rounds) ~$250K; #300 ~$100K; past ~#500 the $50K minimum or
// under. Each CPU team reads it off its own board (engine teamRank — the
// draft's randomized team boards), so teams value him differently.
// Anchors: [board rank, dollars], log-rank between them.
export const MAX_VALUE = 500000;
const CURVE = [[1, MAX_VALUE], [32, MAX_VALUE], [100, 380000], [200, 250000], [250, 165000], [300, 110000], [350, 82000], [425, 62000], [500, 50000], [700, 40000]];
export function rankValue(rank) {
  const r = Math.max(1, rank || 1);
  if (r >= CURVE[CURVE.length - 1][0]) return CURVE[CURVE.length - 1][1];
  for (let k = 1; k < CURVE.length; k += 1) {
    const [r1, v1] = CURVE[k];
    if (r <= r1) {
      const [r0, v0] = CURVE[k - 1];
      const f = (Math.log(r) - Math.log(r0)) / (Math.log(r1) - Math.log(r0) || 1);
      return v0 + f * (v1 - v0);
    }
  }
  return CURVE[CURVE.length - 1][1];
}
const round5k = (n) => Math.round(n / 5000) * 5000;
export const money = (n) => (n >= 1000000 ? `$${(n / 1000000).toFixed(n % 1000000 ? 2 : 0)}M` : `$${Math.round(n / 1000)}K`);

function rand(state) {
  const r = rngNext(state.seed);
  state.seed = r.seed;
  return r.value;
}

// His market value at a board rank (the consensus p.rank, or a team's own),
// as the draft values positions (user, 2026-12-12): over how early real
// drafts take his position there (engine positionValue — under 1 goes
// earlier, so worth more), never past MAX_VALUE; a kicker or punter near
// the minimum.
export function playerValue(p, rank = p.rank) {
  if (isSpecialist(p)) return Math.min(rankValue(rank), 55000);
  return Math.min(MAX_VALUE, rankValue(rank) / positionValue(p.Position, rank));
}
// Worth the max on this team's board (MAX_VALUE runs to board rank 32).
const elite = (sim, team, p) => !isSpecialist(p) && teamRank(sim, team, p) <= 32;
// What one team thinks he's worth: off its own board.
export const teamValue = (sim, team, p) => playerValue(p, teamRank(sim, team, p));

// How much a CPU team wants him, ×market value: their own board against
// the consensus, and a need at his spot — weighed, as in the draft, by how
// big a deal the position is (engine needWeight: QB 1.4 … RB/TE 0.75).
export function interestOf(sim, team, p) {
  const tr = teamRank(sim, team, p);
  const grade = Math.max(-0.25, Math.min(0.25, (p.rank - tr) / (p.rank * 0.5 + 20)));
  const need = needFor(sim, team, p);
  const base = !need ? -0.1 : need.label === "Crowded Room" ? -0.35 : URGENT.includes(need.label) ? 0.3 : need.label === "Depth Needed" ? 0.12 : 0;
  const needF = base > 0 ? base * needWeight(need.key) : base;
  const open = need && need.label !== "Crowded Room";
  // fit: × his value on their own board (teamValue) — the board already
  // carries how they grade him, so only the need moves it.
  return { factor: 0.75 + grade + needF, fit: 0.85 + needF, grade, need: open ? need.label : null, needKey: open ? need.key : null };
}

const NEED_WEIGHT = (need) => (!need ? 0.2 : URGENT.includes(need) ? 1 : need === "Depth Needed" ? 0.6 : 0.5);

// A team's plan: { goal, list: [{ id, tier: "top" | "mid" | "depth", ceiling, wake, need }] },
// top targets first, then the mid tier (user, 2026-12-14: the middle of the
// board went untouched for a minute and signed at the minimum), then depth.
// cands: [{ p, i, value }] in board order.
export const TOP_MIN = 140000;
export const MID_MIN = 70000;
function planFor(state, sim, team, cands) {
  const scored = cands.map(({ p, value }) => {
    const { fit, need, needKey, grade } = interestOf(sim, team, p);
    const own = teamValue(sim, team, p);
    return { p, value, need, needKey, grade, base: own * (fit + (rand(state) - 0.5) * 0.24) };
  });
  const pickTier = (pool, n) => pool
    .map((c) => ({ c, k: c.base * (0.8 + rand(state) * 0.4) }))
    .sort((a, b) => b.k - a.k)
    .slice(0, n)
    .map(({ c }) => c);
  const top = pickTier(scored.filter((c) => c.base >= TOP_MIN), 3 + Math.floor(rand(state) * 3))
    // An elite talent (a first-rounder on their board — "if Jeremiah Smith
    // went undrafted"): the max, every team, every time.
    .map((c) => ({ id: c.p.id, tier: "top", ceiling: elite(sim, team, c.p) ? MAX_VALUE : Math.min(round5k(c.base), MAX_VALUE - 25000), wake: rand(state) * 4000, need: c.need, needKey: c.needKey, grade: c.grade }));
  const taken = new Set(top.map((t) => t.id));
  // Mid: the next names on their board they'd pay real money for — weighted
  // to their needs, in from the first seconds.
  const mid = pickTier(scored.filter((c) => !taken.has(c.p.id) && !isSpecialist(c.p) && c.base >= MID_MIN && c.base < TOP_MIN * 1.6)
    .map((c) => ({ ...c, base: c.base })), 3 + Math.floor(rand(state) * 3))
    .map((c) => ({ id: c.p.id, tier: "mid", ceiling: round5k(c.base * (c.need ? 1.1 : 1)), wake: rand(state) * 8000, need: c.need, needKey: c.needKey, grade: c.grade }));
  mid.forEach((m) => taken.add(m.id));
  const depth = scored
    .filter((c) => !taken.has(c.p.id) && (c.need || c.grade > 0))
    .map((c) => ({ c, k: NEED_WEIGHT(c.need) * (c.needKey ? needWeight(c.needKey) : 1) + c.grade + rand(state) * 0.5 + Math.min(c.value / 300000, 0.3) }))
    .sort((a, b) => b.k - a.k)
    .slice(0, 60)
    .map(({ c }) => {
      const floor = isSpecialist(c.p) ? BIDS.low.open : BIDS.low.open + (URGENT.includes(c.need) ? 30000 : c.need ? 15000 : 5000) * (c.needKey ? needWeight(c.needKey) : 1) * (0.6 + rand(state) * 0.8);
      return { id: c.p.id, tier: "depth", ceiling: round5k(Math.max(c.base, Math.min(floor, Math.max(c.base, 95000)))), wake: 1000 + rand(state) * 11000, need: c.need, needKey: c.needKey, grade: c.grade };
    });
  return { goal: 10 + Math.floor(rand(state) * 6), list: [...top, ...mid, ...depth] };
}

// sim: the finished draft (engine state); userTeams: the user's teams (they
// bid with the buttons); teams: every team in the draft.
// posCaps ({ [position]: most a CPU team signs }): the Weekly Mock's
// (weeklyUdfa.js) — none in the Draft Sim, where a team can load up at a spot.
export function initUdfa(sim, { teams, userTeams = [], seed = 1, posCaps = null } = {}) {
  const state = { seed: seed | 0 || 1, t: 0, clock: UDFA_CLOCK_MS, done: false, user: [...userTeams], teams: [...teams], posCaps };
  // Everyone in the class nobody drafted (user, 2026-12-12), in board order.
  const pool = available(sim);
  state.pool = pool.map((p) => p.id);
  state.players = {};
  const cands = pool.map((p, i) => ({ p, i, value: round5k(playerValue(p)) }));
  cands.forEach(({ p, value }) => {
    state.players[p.id] = { id: p.id, pos: p.Position, value, top: 0, leader: null, lastAt: null, bids: 0, bidders: [], status: "open" };
  });
  state.plans = Object.fromEntries(state.teams.map((team) => [team, planFor(state, sim, team, cands)]));
  // The War Room's class for each user team (no rng).
  state.room = Object.fromEntries(state.user.map((team) => [team, roomFor(sim, team, cands)]));
  // Counters: teams with a need at his spot (or who like him), and what
  // they'd go to if he draws an offer they're not already in on.
  state.react = {};
  cands.forEach(({ p, value }) => {
    const r = {};
    state.teams.forEach((team) => {
      if (state.user.includes(team)) return;
      const { factor, fit, need, needKey } = interestOf(sim, team, p);
      if (!need && factor < 1) return;
      const ceiling = round5k(Math.max(teamValue(sim, team, p) * fit, need && !isSpecialist(p) ? BIDS.low.open + (URGENT.includes(need) ? 20000 : 5000) * needWeight(needKey) * rand(state) : 0));
      if (ceiling >= BIDS.low.open + BIDS.low.step) r[team] = ceiling;
    });
    state.react[p.id] = r;
  });
  state.spent = Object.fromEntries(state.teams.map((t) => [t, 0]));
  // The offers each team is leading on, summed (kept as offers come and go).
  state.lead = Object.fromEntries(state.teams.map((t) => [t, 0]));
  state.signed = Object.fromEntries(state.teams.map((t) => [t, []]));
  // The user's auto-bids: { [team]: { [playerId]: max } }.
  state.auto = Object.fromEntries(state.user.map((t) => [t, {}]));
  state.log = [];
  return state;
}

// ── The War Room (user, 2026-12-13): the user team's staff picks out its
// signing class — ROOM_SIZE players, the "staff would pay" prices fitting
// the budget, a sensible mix of positions (one quarterback at most), and
// none of the top UDFA quarterbacks for a team that just drafted one early.
// Built once at the start (no rng — the CPU's bidding is untouched); each
// call fills the class from it as things stand: their signings count, a
// player signed elsewhere or bid past what the staff would pay is replaced
// by the next one that fits.
export const ROOM_SIZE = MAX_SIGNINGS;
// Most of one position in a class.
const ROOM_CAPS = { QB: 1, RB: 2, WR: 3, TE: 2, OL: 4, DL: 2, EDGE: 2, LB: 2, DB: 4, K: 1, P: 1 };
const EARLY_ROUND = 3;
// A team with an early quarterback: no UDFA quarterback above this, and none of the best few.
const QB_BACKUP_MAX = 60000;
const TOP_QBS = 5;
const ROOM_TOP = 100000;
const ROOM_TOP_MAX = 5;

function roomFor(sim, team, cands) {
  const drafted = (sim.picks || []).filter((pk) => pk.owner === team && pk.selection).map((pk) => ({ pos: sim.byId[pk.selection]?.Position, round: pk.round }));
  const caps = { ...ROOM_CAPS };
  Object.keys(caps).forEach((pos) => {
    const mine = drafted.filter((d) => d.pos === pos);
    // Drafted early at a spot, or two there: one fewer in the class.
    if (pos !== "QB" && (mine.some((d) => d.round <= EARLY_ROUND) || mine.length >= 2)) caps[pos] = Math.max(caps[pos] > 1 ? 1 : 0, caps[pos] - 1);
  });
  const earlyQb = drafted.some((d) => d.pos === "QB" && d.round <= EARLY_ROUND);
  const topQbs = new Set(cands.filter(({ p }) => p.Position === "QB").slice(0, TOP_QBS).map(({ p }) => p.id));
  const list = cands.map(({ p, value }) => {
    const { fit, need, needKey, grade } = interestOf(sim, team, p);
    const own = teamValue(sim, team, p) * fit;
    const ceiling = round5k(Math.max(BIDS.low.open, own));
    return { id: p.id, pos: p.Position, ceiling, need, needKey, grade, score: own };
  }).filter((c) => {
    // A kicker or punter only when they need one.
    if (SPECIALISTS.includes(c.pos)) return !!c.need;
    if (c.pos === "QB" && earlyQb) return !topQbs.has(c.id) && c.ceiling <= QB_BACKUP_MAX;
    return true;
  }).sort((a, b) => b.score - a.score);
  return { caps, list };
}

export function warRoomTargets(state, team) {
  const room = state.room?.[team];
  if (!room) return [];
  const signed = state.signed[team] || [];
  const caps = { ...room.caps };
  signed.forEach((id) => { const pos = state.players[id].pos; if (caps[pos] != null) caps[pos] -= 1; });
  let left = UDFA_BUDGET - state.spent[team];
  let slots = ROOM_SIZE - signed.length;
  let tops = 0;
  const out = [];
  for (const c of room.list) {
    if (slots <= 0) break;
    const pl = state.players[c.id];
    if (pl.status !== "open" || !((caps[c.pos] ?? 0) > 0)) continue;
    const theirs = pl.leader === team;
    // Bid past what the staff would pay (by someone else): they move on.
    if (!theirs && pl.top + BIDS.low.step > c.ceiling) continue;
    const cost = theirs ? Math.max(pl.top, c.ceiling) : c.ceiling;
    // The price fits, with the $50K minimum still there for every other slot.
    if (cost + (slots - 1) * BIDS.low.open > left) continue;
    const tier = tops < ROOM_TOP_MAX && c.ceiling >= ROOM_TOP ? "top" : "depth";
    if (tier === "top") tops += 1;
    out.push({ ...c, tier });
    caps[c.pos] -= 1;
    left -= cost;
    slots -= 1;
  }
  return out;
}

// The rest of each live auto-bid's max (the part not already in a leading offer).
export const autoHeld = (state, team) => Object.entries(state.auto?.[team] || {}).reduce((sum, [id, max]) => {
  const pl = state.players[id];
  return pl?.status === "open" ? sum + Math.max(0, max - (pl.leader === team ? pl.top : 0)) : sum;
}, 0);
// Spent + the offers they're leading on + what their auto-bids hold back.
export const committed = (state, team) => state.spent[team] + state.lead[team] + autoHeld(state, team);
export const budgetLeft = (state, team) => UDFA_BUDGET - committed(state, team);

export const bidAmount = (pl, kind) => (pl.top ? pl.top + BIDS[kind].step : BIDS[kind].open);

// His worth (user, 2026-12-13): a guide for the user only — the CPU never
// looks at it. His market value, never under the $50K minimum.
export const worthOf = (pl) => Math.max(BIDS.low.open, pl?.value || 0);

// What an auto-bid offers now: the top + AUTO_STEP (an opening offer at
// Bid High's), never past the max. null when it can't top him.
export function autoAmount(pl, max) {
  const want = pl.top ? pl.top + AUTO_STEP : BIDS.high.open;
  const amount = Math.min(want, max);
  return amount > (pl.top || 0) && amount >= BIDS.low.open ? amount : null;
}

// Why the user can't set this auto-bid (null when they can).
export function autoBlock(state, team, id, max) {
  const pl = state.players[id];
  if (state.done || !pl || pl.status !== "open") return "closed";
  if (!(max >= BIDS.low.open)) return "min";
  if (max <= (pl.leader === team ? 0 : pl.top)) return "low";
  const leading = state.pool.reduce((n, pid) => (state.players[pid].status === "open" && state.players[pid].leader === team ? n + 1 : n), 0);
  if (pl.leader !== team && state.signed[team].length + leading >= MAX_SIGNINGS) return "full";
  // The whole max comes out of the budget (less an old auto-bid on him, and
  // his offer from them on top now).
  const old = state.auto?.[team]?.[id];
  const freed = old != null ? Math.max(0, old - (pl.leader === team ? pl.top : 0)) : 0;
  if (max - (pl.leader === team ? pl.top : 0) > budgetLeft(state, team) + freed) return "budget";
  return null;
}

// Why a team can't make this offer now (null when it can).
export function bidBlock(state, team, id, kind) {
  const pl = state.players[id];
  // (Before the clock starts too: offers made then go out at 3:00.)
  if (state.done || !pl || pl.status !== "open") return "closed";
  if (pl.leader === team) return "leading";
  // Signed plus offers on top: no more than MAX_SIGNINGS, so 0:00 can't
  // sign a 16th.
  const leading = state.pool.reduce((n, pid) => (state.players[pid].status === "open" && state.players[pid].leader === team ? n + 1 : n), 0);
  if (state.signed[team].length + leading >= MAX_SIGNINGS) return "full";
  if (bidAmount(pl, kind) > budgetLeft(state, team)) return "budget";
  return null;
}

function applyBid(state, team, id, kind, exact = null) {
  const pl = state.players[id];
  const amount = exact ?? bidAmount(pl, kind);
  const prev = pl.leader;
  state.lead = { ...state.lead, [team]: state.lead[team] + amount, ...(prev ? { [prev]: state.lead[prev] - pl.top } : {}) };
  state.players = {
    ...state.players,
    [id]: { ...pl, top: amount, leader: team, lastAt: state.t, bids: pl.bids + 1, bidders: pl.bidders.includes(team) ? pl.bidders : [...pl.bidders, team] },
  };
  state.log = [...state.log, { t: state.t, type: "bid", team, id, amount, kind, prev }];
}

// The user's button.
export function userBid(prev, team, id, kind) {
  if (!prev.user.includes(team) || bidBlock(prev, team, id, kind)) return prev;
  const state = { ...prev };
  applyBid(state, team, id, kind);
  return state;
}

// Auto-bids answer: each one that's been topped offers the top +
// AUTO_STEP (up to its max); one that can't top him any more is done, and
// what it held goes back to the budget.
function runAutos(state) {
  state.user.forEach((team) => {
    const autos = state.auto?.[team] || {};
    Object.entries(autos).forEach(([id, max]) => {
      const pl = state.players[id];
      if (!pl || pl.status !== "open") { dropAuto(state, team, id); return; }
      if (pl.leader === team) return;
      const amount = autoAmount(pl, max);
      const leading = state.pool.reduce((n, pid) => (state.players[pid].status === "open" && state.players[pid].leader === team ? n + 1 : n), 0);
      if (amount == null || state.signed[team].length + leading >= MAX_SIGNINGS) { dropAuto(state, team, id, "auto-out"); return; }
      applyBid(state, team, id, "auto", amount);
    });
  });
}
function dropAuto(state, team, id, logType = null) {
  const { [id]: _gone, ...rest } = state.auto[team] || {};
  state.auto = { ...state.auto, [team]: rest };
  if (logType) state.log = [...state.log, { t: state.t, type: logType, team, id }];
}

// Set (or change) an auto-bid: max in dollars. It answers right away if
// he's not theirs (before the clock too — that offer goes out at the start).
export function setAutoBid(prev, team, id, max) {
  if (!prev.user.includes(team) || autoBlock(prev, team, id, max)) return prev;
  const state = { ...prev, auto: { ...prev.auto, [team]: { ...(prev.auto?.[team] || {}), [id]: max } } };
  runAutos(state);
  return state;
}
// Before the clock starts (t 0), the user can take an offer back — taking
// him off their Board does it (user, 2026-12-20). Only the CPU bids once
// the clock runs, so before it their offer is the only one on him: he goes
// back to untouched, and an auto-bid on him goes too. Once the clock's
// started an offer on top stands.
export function withdrawOffer(prev, team, id) {
  const pl = prev.players[id];
  if (prev.t !== 0 || prev.done || !prev.user.includes(team) || !pl || pl.status !== "open") return prev;
  const auto = prev.auto?.[team]?.[id] != null;
  if (pl.leader !== team && !auto) return prev;
  const state = { ...prev };
  if (auto) dropAuto(state, team, id);
  if (pl.leader === team) {
    state.lead = { ...state.lead, [team]: state.lead[team] - pl.top };
    state.players = { ...state.players, [id]: { ...pl, top: 0, leader: null, lastAt: null, bids: 0, bidders: [] } };
    state.log = state.log.filter((x) => !(x.type === "bid" && x.id === id));
  }
  return state;
}
export function clearAutoBid(prev, team, id) {
  if (!prev.auto?.[team]?.[id]) return prev;
  const state = { ...prev };
  dropAuto(state, team, id);
  return state;
}

function sign(state, id) {
  const pl = state.players[id];
  if (!pl.leader) {
    state.players = { ...state.players, [id]: { ...pl, status: "unsigned" } };
    return;
  }
  const team = pl.leader;
  state.players = { ...state.players, [id]: { ...pl, status: "signed", signedAt: state.t } };
  state.spent = { ...state.spent, [team]: state.spent[team] + pl.top };
  state.lead = { ...state.lead, [team]: state.lead[team] - pl.top };
  state.signed = { ...state.signed, [team]: [...state.signed[team], id] };
  state.log = [...state.log, { t: state.t, type: "sign", team, id, amount: pl.top, bidders: pl.bidders.length }];
}

// A CPU team's top offer for him right now: his ceiling, less as their
// money goes and for each player signed at his position (never under the
// $50K minimum) — and never so
// much they couldn't pay the $50K minimum for each other slot still open.
function capFor(state, team, id, ceiling, open) {
  const pos = state.players[id].pos;
  const same = state.signed[team].filter((sid) => state.players[sid].pos === pos).length;
  const left = budgetLeft(state, team);
  const reserve = Math.max(0, open - 1) * BIDS.low.open;
  // The max for an elite talent: full price as long as the money's there
  // (no slots held back) — they'd fill fewer slots to land him.
  if (ceiling >= MAX_VALUE) return Math.min(MAX_VALUE, left);
  // The $50K minimum is always on the table for a player they're after.
  return Math.min(Math.max(BIDS.low.open, ceiling * (0.65 + 0.35 * (left / UDFA_BUDGET)) * Math.pow(0.85, same)), left - reserve);
}

// Whether a CPU team is at its limit at his position (posCaps): the players
// it signed there plus the ones it's leading on.
function posFull(state, team, id) {
  const cap = state.posCaps?.[state.players[id].pos];
  if (cap == null) return false;
  const { pos } = state.players[id];
  const signed = state.signed[team].filter((sid) => state.players[sid].pos === pos).length;
  const leading = state.pool.filter((pid) => { const pl = state.players[pid]; return pl.pos === pos && pl.status === "open" && pl.leader === team; }).length;
  return signed + leading >= cap;
}

function cpuBids(state) {
  const options = [];
  // Close to signing → more likely (up to 4×).
  const urgency = (pl) => (pl.lastAt == null ? 0 : (state.t - pl.lastAt) / QUIET_MS);
  // Every offer each team has on top, on its list or not.
  const leadingAll = {};
  state.pool.forEach((id) => {
    const pl = state.players[id];
    if (pl.status === "open" && pl.leader) leadingAll[pl.leader] = (leadingAll[pl.leader] || 0) + 1;
  });
  state.teams.forEach((team) => {
    if (state.user.includes(team)) return;
    const plan = state.plans[team];
    const slots = plan.goal - state.signed[team].length;
    if (slots <= 0) return;
    const active = plan.list.filter((e) => state.players[e.id].status === "open" && (state.players[e.id].leader === team || !posFull(state, team, e.id))).slice(0, slots);
    // Slots with no offer of theirs on top yet.
    const open = slots - (leadingAll[team] || 0);
    if (open <= 0) return;
    const mine = new Set(active.map((e) => e.id));
    // The clock running down: teams short of their goal push harder (up to 3×).
    // (Gentler than it was — user, 2026-12-14: depth offers go out early.)
    const pressure = 1 + state.t / state.clock;
    active.forEach((e) => {
      const pl = state.players[e.id];
      if (pl.leader === team || state.t < e.wake) return;
      const cap = capFor(state, team, e.id, e.ceiling, open);
      if (bidAmount(pl, "low") > cap) return;
      const perSec = e.tier === "top" ? 0.035 : e.tier === "mid" ? 0.03 : 0.03 * pressure;
      options.push({ team, id: e.id, cap, tier: e.tier, chance: Math.min(0.9, PER_CYCLE * perSec * (1 + 3 * urgency(pl))) });
    });
    // List run dry (its players signed elsewhere): the best open players
    // nobody's offered yet, at the minimum — every team means to fill its
    // class, so only the bottom of the pool goes unsigned. A team-specific
    // start keeps them from all landing on the same player.
    const short = slots - active.length;
    if (short > 0) {
      // (One kicker and one punter a team, at most.)
      const hasSpec = (pos) => SPECIALISTS.includes(pos) && state.signed[team].some((sid) => state.players[sid].pos === pos);
      const free = state.pool.filter((id) => !mine.has(id) && state.players[id].status === "open" && !state.players[id].leader && !hasSpec(state.players[id].pos) && !posFull(state, team, id));
      const from = Math.floor(rand(state) * Math.min(12, free.length));
      free.slice(from, from + short).forEach((id) => {
        const cap = capFor(state, team, id, BIDS.market.open, open);
        if (BIDS.low.open <= cap) options.push({ team, id, cap, tier: "depth", chance: PER_CYCLE * 0.03 * pressure });
      });
    }
    // Counters on players with an offer they're not in on yet.
    state.pool.forEach((id) => {
      const pl = state.players[id];
      if (!pl.leader || pl.leader === team || pl.status !== "open" || mine.has(id)) return;
      const ceiling = state.react[id]?.[team];
      if (!ceiling) return;
      const cap = capFor(state, team, id, ceiling, open);
      if (bidAmount(pl, "low") > cap) return;
      // Mid-board players (worth real money to them) draw counters more.
      options.push({ team, id, cap, tier: ceiling >= MID_MIN + 15000 ? "mid" : "depth", chance: PER_CYCLE * (ceiling >= MID_MIN + 15000 ? 0.014 : 0.006) * (1 + 3 * urgency(pl)) });
    });
  });
  // Shuffled, then each takes its chance until the second's quota is met.
  for (let i = options.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand(state) * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  let made = 0;
  for (const o of options) {
    if (made >= MAX_CPU_BIDS) break;
    if (rand(state) >= o.chance) continue;
    const pl = state.players[o.id];
    if (pl.leader === o.team || pl.status !== "open") continue;
    // Already as many offers on top as slots left (from earlier this second).
    if ((leadingAll[o.team] || 0) + state.signed[o.team].length >= state.plans[o.team].goal) continue;
    if (posFull(state, o.team, o.id)) continue;
    // Top targets: lots of room → a big jump. Depth: mostly the minimum.
    const room = o.cap - (pl.top || BIDS.low.open - BIDS.low.step);
    const r = rand(state);
    const kind = o.tier === "top"
      ? (room > 100000 && r < 0.3 ? "high" : room > 30000 && r < 0.75 ? "market" : "low")
      : o.tier === "mid"
        ? (room > 60000 && r < 0.2 ? "high" : room > 15000 && r < 0.65 ? "market" : "low")
        : (room > 20000 && r < 0.3 ? "market" : "low");
    const pick = bidAmount(pl, kind) <= o.cap ? kind : "low";
    if (bidBlock(state, o.team, o.id, pick) || bidAmount(pl, pick) > o.cap) continue;
    if (pl.leader) leadingAll[pl.leader] -= 1;
    applyBid(state, o.team, o.id, pick);
    leadingAll[o.team] = (leadingAll[o.team] || 0) + 1;
    made += 1;
  }
}

// One tick of the clock (dt ms): decisions, the CPU's offers (each CPU_CYCLE_MS), auto-bids; at
// 0:00, everyone with an offer signs.
export function tickUdfa(prev, dt = UDFA_TICK_MS) {
  if (prev.done) return prev;
  const state = { ...prev, t: Math.min(prev.clock, prev.t + dt) };
  state.pool.forEach((id) => {
    const pl = state.players[id];
    if (pl.status === "open" && pl.leader && state.t - pl.lastAt >= QUIET_MS) sign(state, id);
  });
  if (state.t >= state.clock) {
    state.pool.forEach((id) => { if (state.players[id].status === "open") sign(state, id); });
    state.auto = Object.fromEntries(state.user.map((t) => [t, {}]));
    state.done = true;
    state.log = [...state.log, { t: state.t, type: "end" }];
    return state;
  }
  // The CPU in rounds, every CPU_CYCLE_MS; the user's auto-bids answer every tick.
  if (Math.floor(state.t / CPU_CYCLE_MS) !== Math.floor(prev.t / CPU_CYCLE_MS)) cpuBids(state);
  runAutos(state);
  return state;
}

// The rest of the clock, all at once.
export function finishUdfa(prev) {
  let state = prev;
  while (!state.done) state = tickUdfa(state);
  return state;
}

// ms until he decides (null with no offer yet).
export const decideIn = (state, pl) => (pl.status === "open" && pl.leader ? Math.max(0, QUIET_MS - (state.t - pl.lastAt)) : null);

// A team's UDFA class, biggest deals first: [{ id, amount }].
export const udfaClass = (state, team) => (state.signed[team] || [])
  .map((id) => ({ id, amount: state.players[id].top }))
  .sort((a, b) => b.amount - a.amount);

// What the results keep: { [team]: { spent, class: [{ id, amount }] } } for the user's teams.
export const udfaSummary = (state) => Object.fromEntries(state.user.map((t) => [t, { spent: state.spent[t], class: udfaClass(state, t) }]));

// The league's biggest UDFA deals: [{ id, team, amount, bidders }], top n.
export const biggestDeals = (state, n = 25) => state.pool
  .map((id) => state.players[id])
  .filter((pl) => pl.status === "signed")
  .sort((a, b) => b.top - a.top || a.signedAt - b.signedAt)
  .slice(0, n)
  .map((pl) => ({ id: pl.id, team: pl.leader, amount: pl.top, bidders: pl.bidders.length }));
