// src/utils/offseasonSim/frenzy.js
//
// Frenzy mode (user, 2026-12-12): free agency on the UDFA Frenzy's live
// clock (utils/draftSim/udfa.js) instead of windows. Each free agent has
// three buttons — Bid Low / Medium / High — that open at 85% / 100% / 115%
// of his ask and raise the top offer by 5% / 10% / 20% of it. The years
// are his (yrsAsk), the guarantees what he expects. He signs once nobody's
// topped the leader for quietMs; at 0:00 everyone with an offer signs.
//
// CPU clubs plan before the clock with the same brains as the windows
// (cpu.js): one entry per want — its best targets, a ceiling from their
// own opinion and plan, top needs in early and hard, depth later and cheap.
// Lose a target and the next one on the list for that want takes over. A
// club never leads on two players for one want.
import { buildIndex, capRoom, needsOf, opinionOf, roomOf } from "./roster";
import { targetsFor, styleOf, stillWants } from "./cpu";
import { draw, round2, firstYearHit, gtdWanted, minSalary } from "./value";
import { finishMarket } from "./engine";

const r05 = (n) => Math.round(n * 20) / 20;

export function bidAmount(state, id, kind) {
  const f = state.frenzy;
  const p = state.players[id];
  const [open, step] = state.cfg.frenzy.bids[kind];
  const cur = f.top[id] || 0;
  return r05(Math.max(minSalary(state.cfg, p.exp), cur ? cur + Math.max(0.05, p.ask * step) : p.ask * open));
}
const hitOf = (state, id, apy) => firstYearHit(state.cfg, apy, state.players[id].yrsAsk);

// Leading offers' first-year hits, by club.
function leadingHits(state, abbr) {
  const f = state.frenzy;
  let n = 0;
  state.faIds.forEach((id) => { if (f.leader[id] === abbr && state.players[id].status === "fa") n += hitOf(state, id, f.top[id]); });
  return n;
}
export const frenzyRoom = (state, abbr, idx = buildIndex(state)) => round2(capRoom(state, idx, abbr) - leadingHits(state, abbr));

// ── Setup ──────────────────────────────────────────────────────────────
export function initFrenzy(prev) {
  const state = { ...prev };
  const { cfg } = state;
  const idx = buildIndex(state);
  const fas = state.faIds.map((id) => state.players[id]).filter((p) => p.status === "fa");
  const byPos = {};
  fas.forEach((p) => { (byPos[p.pos] ||= []).push(p); });
  const plans = {};
  Object.keys(state.teams).filter((a) => !state.teams[a].user).forEach((a) => {
    const t = state.teams[a];
    const style = styleOf(state, a);
    const wants = needsOf(state, idx, a).slice(0, 14);
    const list = [];
    const used = new Set();
    wants.forEach((want, wi) => {
      const key = `${want.pos}|${want.slot}|${wi}`;
      const qb = want.pos === "QB" && want.kind !== "depth";
      const budget = qb ? capRoom(state, idx, a) - t.cushion : want.kind === "depth" ? 3 : t.faBudget;
      const top = want.kind !== "depth";
      const ranked = targetsFor(state, a, want, (byPos[want.pos] || []).filter((p) => !used.has(p.id) && p.cutBy !== a), { budgetLeft: budget });
      // The best value first — and, for a starting spot, the best player too.
      const short = ranked.slice(0, top ? 3 : 2);
      const best = top ? ranked.slice().sort((x, y) => y.op - x.op)[0] : null;
      if (best && !short.includes(best)) short.push(best);
      short.forEach((c, i) => {
          if (i === 0) used.add(c.p.id);
          const urgency = want.kind === "hole" ? 1.08 : want.kind === "upgrade" ? 1 : 0.92;
          list.push({
            id: c.p.id, want: key, kind: want.kind, tier: top ? "top" : "depth",
            ceiling: round2(Math.max(minSalary(cfg, c.p.exp), Math.min(c.worth * urgency * (1 + style.star * (c.op >= 85 ? 0.5 : 0)), budget))),
            // Top needs wake first; depth waits for the market to settle.
            wake: top ? draw(state.seed, `wake|${a}|${c.p.id}`) * 25000 + i * 10000 : 30000 + draw(state.seed, `wake|${a}|${c.p.id}`) * 140000,
            op: c.op,
          });
        });
    });
    // Star chases: the best players they'd start, need or not (All-In two,
    // Contend / Retool one; a retool only chases young ones).
    const chase = { allin: 2, contend: 1, retool: 1 }[t.style] || 0;
    fas.map((p) => ({ p, op: opinionOf(state, a, p) }))
      .filter(({ p, op }) => op >= 84 && (t.style !== "retool" || (p.age ?? 30) <= 27) && !list.some((e) => e.id === p.id))
      .map((c) => ({ ...c, weakest: roomOf(state, idx, a, c.p.pos).list[cfg.starters[c.p.pos] - 1]?.v ?? 0 }))
      .filter((c) => c.op >= c.weakest + 4)
      .sort((x, y) => (y.op - y.weakest) * cfg.posValue[y.p.pos] - (x.op - x.weakest) * cfg.posValue[x.p.pos])
      .slice(0, chase)
      .forEach((c) => {
        const pick = targetsFor(state, a, { pos: c.p.pos, kind: "upgrade", cur: c.weakest, min: c.weakest + 4 }, [c.p], { budgetLeft: c.p.pos === "QB" ? capRoom(state, idx, a) - t.cushion : t.faBudget })[0];
        if (pick) list.push({ id: c.p.id, want: `chase|${c.p.id}`, kind: "upgrade", tier: "top", ceiling: round2(pick.worth * (1 + style.star * 0.5)), wake: draw(state.seed, `wake|${a}|${c.p.id}`) * 20000, op: pick.op });
      });
    plans[a] = { list, goal: wants.length };
  });
  state.frenzy = {
    t: 0, clock: cfg.frenzy.clockMs, done: false,
    top: {}, leader: {}, lastAt: {}, bids: {}, bidders: {}, plans,
    log: [],
  };
  return state;
}

// ── Bids ───────────────────────────────────────────────────────────────
// Why a club can't make this bid (null when it can).
export function bidBlock(state, abbr, id, kind, idx) {
  const f = state.frenzy;
  const p = state.players[id];
  if (!f || f.done || !p || p.status !== "fa") return "closed";
  if (f.leader[id] === abbr) return "leading";
  const amount = bidAmount(state, id, kind);
  if (hitOf(state, id, amount) > frenzyRoom(state, abbr, idx) - (state.teams[abbr].user ? 0 : state.teams[abbr].cushion * 0.6)) return "cap";
  return null;
}

function applyBid(state, abbr, id, kind) {
  const f = state.frenzy;
  const amount = bidAmount(state, id, kind);
  const prev = f.leader[id] || null;
  f.top = { ...f.top, [id]: amount };
  f.leader = { ...f.leader, [id]: abbr };
  f.lastAt = { ...f.lastAt, [id]: f.t };
  f.bids = { ...f.bids, [id]: (f.bids[id] || 0) + 1 };
  f.bidders = { ...f.bidders, [id]: (f.bidders[id] || []).includes(abbr) ? f.bidders[id] : [...(f.bidders[id] || []), abbr] };
  f.log = [...f.log, { t: f.t, type: "bid", team: abbr, id, amount, kind, prev }];
}

// The user's button (before the clock starts too — it goes out at the top).
export function userBid(prev, id, kind) {
  if (!prev.frenzy || bidBlock(prev, prev.user, id, kind)) return prev;
  const state = { ...prev, frenzy: { ...prev.frenzy } };
  applyBid(state, state.user, id, kind);
  return { ...state, board: state.board.includes(id) ? state.board : [...state.board, id] };
}

// The bidding before this club's top offer: { team, amount } or null.
function priorBid(state, id, not) {
  const bids = state.frenzy.log.filter((l) => l.type === "bid" && l.id === id && l.team !== not);
  const byTeam = {};
  bids.forEach((l) => { byTeam[l.team] = l.amount; });
  const best = Object.entries(byTeam).sort((a, b) => b[1] - a[1])[0];
  return best ? { team: best[0], amount: best[1] } : null;
}

function sign(state, id, idx) {
  const f = state.frenzy;
  const abbr = f.leader[id];
  const p = { ...state.players[id] };
  if (!abbr) return;
  // A CPU club that's filled the spot since (it kept two irons in the fire)
  // backs out: the next-best offer stands, and he waits again.
  if (!stillWants(state, idx, abbr, p, { apy: f.top[id] })) {
    const prior = priorBid(state, id, abbr);
    f.leader = { ...f.leader, [id]: prior?.team || null };
    f.top = { ...f.top, [id]: prior?.amount || 0 };
    f.lastAt = { ...f.lastAt, [id]: f.t };
    f.log = [...f.log, { t: f.t, type: "withdraw", team: abbr, id }];
    return;
  }
  const apy = f.top[id];
  p.status = "signed";
  p.to = abbr;
  p.deal = { apy, yrs: p.yrsAsk, gtd: round2(gtdWanted(state.cfg, p.proj)), hit: hitOf(state, id, apy) };
  p.signedW = 0;
  p.mix = (f.bidders[id] || []).map((team) => ({ team }));
  state.players = { ...state.players, [id]: p };
  idx.roster[abbr].push(p);
  idx.used[abbr] += p.deal.hit;
  state.teams = { ...state.teams, [abbr]: { ...state.teams[abbr], faSpent: round2((state.teams[abbr].faSpent || 0) + p.deal.hit) } };
  state.log = [...state.log, { w: 1, type: "sign", team: abbr, id, apy, yrs: p.yrsAsk, from: p.from, rivals: (f.bidders[id] || []).length - 1, t: f.t }];
  f.log = [...f.log, { t: f.t, type: "sign", team: abbr, id, amount: apy }];
}

// The CPU's moves for this second.
function cpuBids(state, idx) {
  const f = state.frenzy;
  const { cfg } = state;
  const options = [];
  const pressure = 1 + 2 * (f.t / f.clock);
  const urgency = (id) => (f.lastAt[id] == null ? 0 : (f.t - f.lastAt[id]) / cfg.frenzy.quietMs);
  Object.entries(f.plans).forEach(([a, plan]) => {
    // Wants already filled (signed) or held (leading) this frenzy — a
    // starting spot can hold two irons in the fire, a depth spot one.
    const filled = new Set(), held = {};
    plan.list.forEach((e) => {
      const p = state.players[e.id];
      if (p.status === "signed" && p.to === a) filled.add(e.want);
      if (p.status === "fa" && f.leader[e.id] === a) held[e.want] = (held[e.want] || 0) + 1;
    });
    const room = frenzyRoom(state, a, idx) - state.teams[a].cushion * 0.6;
    plan.list.forEach((e) => {
      const p = state.players[e.id];
      if (p.status !== "fa" || filled.has(e.want) || (held[e.want] || 0) >= (e.tier === "top" ? 2 : 1) || f.t < e.wake) return;
      if (!stillWants(state, idx, a, p, { apy: f.top[e.id] || p.ask })) return;
      const cap = Math.min(e.ceiling, f.top[e.id] ? room + hitOf(state, e.id, f.top[e.id]) : room);
      if (bidAmount(state, e.id, "low") > cap) return;
      options.push({ a, id: e.id, cap, tier: e.tier, chance: (e.tier === "top" ? 0.06 : 0.025 * pressure) * (1 + 3 * urgency(e.id)), want: e.want });
    });
  });
  for (let i = options.length - 1; i > 0; i -= 1) {
    const j = Math.floor(draw(state.seed, `sh|${f.t}|${i}`) * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  let made = 0;
  const heldNow = new Set();
  for (const o of options) {
    if (made >= cfg.frenzy.maxCpuBids) break;
    if (draw(state.seed, `ch|${f.t}|${o.a}|${o.id}`) >= o.chance) continue;
    if (f.leader[o.id] === o.a || heldNow.has(`${o.a}|${o.want}`)) continue;
    const room = o.cap - (f.top[o.id] || 0);
    const p = state.players[o.id];
    const r = draw(state.seed, `kind|${f.t}|${o.a}|${o.id}`);
    const kind = o.tier === "top"
      ? (room > p.ask * 0.4 && r < 0.3 ? "high" : room > p.ask * 0.15 && r < 0.75 ? "market" : "low")
      : (room > p.ask * 0.2 && r < 0.25 ? "market" : "low");
    const pick = bidAmount(state, o.id, kind) <= o.cap ? kind : "low";
    if (bidAmount(state, o.id, pick) > o.cap || bidBlock(state, o.a, o.id, pick, idx)) continue;
    applyBid(state, o.a, o.id, pick);
    heldNow.add(`${o.a}|${o.want}`);
    made += 1;
  }
}

// One tick of the clock: decisions, then the CPU's bids; at 0:00 everyone
// with an offer signs and the market closes.
export function tickFrenzy(prev, dt = prev.cfg.frenzy.tickMs) {
  if (!prev.frenzy || prev.frenzy.done) return prev;
  const state = { ...prev, frenzy: { ...prev.frenzy } };
  const f = state.frenzy;
  f.t = Math.min(f.clock, f.t + dt);
  const idx = buildIndex(state);
  state.faIds.forEach((id) => {
    if (state.players[id].status === "fa" && f.leader[id] && f.t - f.lastAt[id] >= state.cfg.frenzy.quietMs) sign(state, id, idx);
  });
  if (f.t >= f.clock) {
    state.faIds.forEach((id) => { if (state.players[id].status === "fa" && f.leader[id]) sign(state, id, idx); });
    f.done = true;
    return finishMarket(state);
  }
  cpuBids(state, idx);
  return state;
}

// The rest of the clock at once.
export function finishFrenzy(prev) {
  let state = prev;
  while (state.frenzy && !state.frenzy.done) state = tickFrenzy(state);
  return state;
}

// ms until he decides (null with no offer).
export const decideIn = (state, id) => {
  const f = state.frenzy;
  return f && state.players[id].status === "fa" && f.leader[id] ? Math.max(0, state.cfg.frenzy.quietMs - (f.t - f.lastAt[id])) : null;
};
