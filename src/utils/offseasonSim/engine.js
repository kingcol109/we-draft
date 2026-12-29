// src/utils/offseasonSim/engine.js
//
// The NFL Offseason Sim (user, 2026-12-12) — the Transfer Portal Sim's
// cousin for NFL free agency. ADMIN ONLY until the contract data (nflverse /
// Over The Cap) is licensed.
//
// 1. Re-sign period (phase "resign"): the user re-signs his own expiring
//    players (or lets them walk), releases or restructures to make room, and
//    stars players around the league onto his Board. Retirements are known
//    up front. When it ends every CPU club makes its calls — who to keep, who
//    to let walk, cuts and restructures to reach the room its plan wants
//    (cpu.js) — and the rest hit free agency.
// 2. Free agency, two modes:
//    periodic — turn-based windows (Legal Tampering → Pre-Draft): the user
//      offers (APY / years / guaranteed), then CPU clubs, then players decide.
//      Bars fall each window and unsigned asks soften.
//    frenzy — the UDFA Frenzy's live clock (frenzy.js): bid buttons, a player
//      signs when nobody tops his offer for a few seconds.
// 3. Clubs fill depth at the minimum from whoever's left; the end screen
//    grades every team's offseason.
//
// Pure: every exported step takes a state and returns a new one. Money in $M.
import { DEFAULT_CONFIG, DEFAULT_TENDERS, POSITIONS, rookieHit } from "./config";
import { projOf, buildRanker, worthOf, anchorOf, yearsWanted, between, draw, moneyScore, firstYearHit, minSalary, round2, gtdWanted, clamp } from "./value";
import { buildIndex, indexAdd, indexRemove, capRoom, pendingOf, opinionOf, strengthOf, needsOf, onRoster } from "./roster";
import { pickStyle, roomWanted, resignCall, capPlan, faBudget, cpuWindow, restructureSavings, cutSavings, tagAmount, tagCall, stillWants, tenderAmount, tenderCall, TENDER_LEVELS } from "./cpu";

export const PLAYED = 2026;

// ── Setup ──────────────────────────────────────────────────────────────
// data: { season, played, cap, rows: [{ id, n, pos, team, … }], teams: { abbr: { w, l, t } },
//   market: { pos: [...] }, tags: { pos: $M }, tenders: [ROFR, 2nd, 1st], order: [{ Pick, Team }] }.
export function initOffseason(data, { user = null, mode = "periodic", seed = 1, config = {} } = {}) {
  const base = { ...DEFAULT_CONFIG, ...config };
  // The league year's cap (the pool's, or the knob), and the dollar knobs
  // scaled to it.
  const cap = config.cap || data.cap || base.cap;
  const scale = cap / base.capBase;
  const cfg = {
    ...base, cap, scale,
    minSalary: base.minSalary.map((v) => round2(v * scale)),
    cushion: { min: base.cushion.min * scale, max: base.cushion.max * scale },
  };
  const played = data.played || PLAYED;
  const players = {};
  data.rows.forEach((row) => {
    const p = { ...row };
    p.proj = projOf(p, cfg);
    // Accrued seasons once this one's done.
    p.acc = p.acc ?? (p.exp ?? 4) + 1;
    players[p.id] = p;
  });
  // Asks rank each player against this year's class of unrestricted free
  // agents (the market data is what free agents signed).
  const all = Object.values(players);
  const rank = buildRanker(all.filter((p) => p.end <= played && !(p.acc <= 3)), all);
  const ctx = { cfg, market: data.market, rank, tags: data.tags || {} };
  Object.values(players).forEach((p) => {
    p.ask = worthOf(ctx, p.pos, p.proj, p.age, p.exp, anchorOf(cfg, p));
    p.yrsAsk = yearsWanted(p, cfg, seed);
    p.from = p.team;
    p.offers = {};
    p.pers = Object.fromEntries(Object.entries(cfg.personality).map(([k, range]) => [k, round2(between(seed, `pers|${k}|${p.id}`, range))]));
    p.status = p.end <= played ? "expiring" : "contract";
    if (p.status === "expiring") {
      // Restricted (3 accrued seasons) / exclusive-rights (2 or fewer).
      p.rights = p.acc <= 2 ? "erfa" : p.acc === 3 ? "rfa" : null;
      // Retirement: from 35 (39 for specialists), less for good players.
      const shift = ["K", "P", "LS"].includes(p.pos) ? cfg.retire.specialistShift : 0;
      const age = (p.age ?? 0) - shift;
      if (age >= cfg.retire.from) {
        const chance = clamp(cfg.retire.base + cfg.retire.perYear * (age - cfg.retire.from) - (p.proj - 70) / 120, 0.03, 0.92);
        if (draw(seed, `retire|${p.id}`) < chance) p.status = "retired";
      }
      // The best ones may want to test the market.
      p.tests = !p.rights && p.proj >= 80 && draw(seed, `tests|${p.id}`) < cfg.testMarket * (p.proj - 76) / 20;
    }
  });

  // Clubs: last season, how good the roster was, the plan.
  const abbrs = [...new Set([...Object.keys(data.teams || {}), ...Object.values(players).map((p) => p.team)])].filter(Boolean).sort();
  const before = {};
  abbrs.forEach((a) => { before[a] = Object.values(players).filter((p) => p.team === a && p.status !== "retired"); });
  const strength = Object.fromEntries(abbrs.map((a) => [a, strengthOf({ cfg }, before[a], cfg)]));
  const sorted = abbrs.slice().sort((a, b) => strength[a] - strength[b]);
  const picks = {};
  (data.order || []).forEach((pk) => { if (pk.Team) (picks[pk.Team] ||= []).push(Number(pk.Pick)); });
  const teams = {};
  abbrs.forEach((a) => {
    const rec = data.teams?.[a] || { w: 0, l: 0, t: 0 };
    const games = rec.w + rec.l + rec.t;
    const winPct = games ? (rec.w + 0.5 * rec.t) / games : 0.5;
    const strengthPct = sorted.indexOf(a) / Math.max(1, abbrs.length - 1);
    const contend = round2(0.7 * winPct + 0.3 * strengthPct);
    const qbs = before[a].filter((p) => p.pos === "QB" && p.status === "contract").map((p) => p.proj);
    const qbNeed = !qbs.length || Math.max(...qbs) < 72;
    teams[a] = {
      abbr: a, user: a === user, rec, winPct: round2(winPct), contend,
      style: pickStyle(seed, a, contend, qbNeed), qbNeed,
      cushion: round2(between(seed, `cushion|${a}`, [cfg.cushion.min, cfg.cushion.max])),
      rookie: round2(picks[a]?.length ? picks[a].reduce((s, pk) => s + rookieHit(pk, scale), 0) : 12 * scale),
      picks: (picks[a] || []).sort((x, y) => x - y),
      // An expiring deal's void years still hit next year's cap.
      dead: round2(Object.values(players).filter((p) => p.team === a && p.end <= played && p.cap > 0).reduce((n, p) => n + p.cap, 0)),
      lost: [], faSpent: 0, strength0: round2(strength[a]),
    };
  });
  const state = {
    seed, cfg, ctx, mode, user, season: data.season || played + 1, played,
    tenders: data.tenders?.length === 3 ? data.tenders : DEFAULT_TENDERS.map((v) => round2(v * scale)),
    phase: "resign", window: 0, players, teams, board: [], log: [], faIds: [],
  };
  Object.values(players).filter((p) => p.status === "retired").forEach((p) => state.log.push({ w: 0, type: "retire", team: p.team, id: p.id }));
  return state;
}

// ── Helpers ────────────────────────────────────────────────────────────
const clonePlayers = (state) => Object.fromEntries(Object.entries(state.players).map(([id, p]) => [id, { ...p, offers: { ...p.offers } }]));
export const expiringOf = (state, abbr) => Object.values(state.players).filter((p) => p.from === abbr && (p.status === "expiring" || p.resignOffer));
export const freeAgents = (state) => state.faIds.map((id) => state.players[id]).filter((p) => p.status === "fa");
export const isUser = (state, abbr) => !!state.teams[abbr]?.user;
export const windowName = (state, w = state.window) => state.cfg.windows[w] || "";
export const lastWindow = (state) => state.cfg.windows.length - 1;

// How he'd fit a club's depth chart (the consensus): 1 starter, 0.55 next
// man up, 0.2 buried.
export function roleAt(state, idx, abbr, p) {
  const ahead = idx.roster[abbr].filter((x) => x.pos === p.pos && x.id !== p.id && x.proj > p.proj).length;
  const k = state.cfg.starters[p.pos];
  return ahead < k ? 1 : ahead < k + 1 ? 0.55 : 0.2;
}

// His grade of an offer from `abbr`: money (moneyScore × his money weight),
// winning, the role he'd have, loyalty to his old club.
export function utilityOf(state, idx, p, abbr, offer) {
  const { pers } = p;
  const ms = moneyScore(state.cfg, p, offer);
  const t = state.teams[abbr];
  return {
    ms,
    u: pers.money * ms + pers.win * (t.contend - 0.5) + pers.role * (roleAt(state, idx, abbr, p) - 0.5) + (abbr === p.from ? pers.loyal : 0),
  };
}

// What he needs this window: his money weight × the window's bar.
export const barOf = (state, p, w = state.window) => p.pers.money * (state.cfg.bar[w] ?? 0.6);

// ── The user's moves ───────────────────────────────────────────────────
const mustUser = (state, pid) => (state.user ? state.players[pid] : null);

// Re-sign one of his own: { apy, yrs, gtd }.
export function offerResign(state, pid, { apy, yrs, gtd }) {
  const p = mustUser(state, pid);
  if (!p || state.phase !== "resign" || p.from !== state.user || p.status !== "expiring") return state;
  const offer = { apy: round2(apy), yrs, gtd: round2(gtd ?? gtdWanted(state.cfg, p.proj)), hit: firstYearHit(state.cfg, apy, yrs) };
  return { ...state, players: { ...state.players, [pid]: { ...p, resignOffer: offer } } };
}
// The franchise tag: one a club, one year, fully guaranteed — he can't say no.
export function tagPlayer(state, pid) {
  const p = mustUser(state, pid);
  if (!p || state.phase !== "resign" || p.from !== state.user || p.status !== "expiring") return state;
  const apy = tagAmount(state, p);
  const players = { ...state.players };
  Object.values(players).forEach((x) => { if (x.from === state.user && x.resignOffer?.tag) { const { resignOffer, ...rest } = x; void resignOffer; players[x.id] = rest; } });
  players[pid] = { ...p, resignOffer: { apy, yrs: 1, gtd: 1, hit: apy, tag: true } };
  return { ...state, players };
}
export { tagAmount, tenderAmount, TENDER_LEVELS };
// Tender one of his own ERFAs / RFAs: one year, and he can't go anywhere
// (level: "erfa", or an RFA's "rofr" | "2nd" | "1st").
export function tenderPlayer(state, pid, level) {
  const p = mustUser(state, pid);
  if (!p || !p.rights || state.phase !== "resign" || p.from !== state.user || p.status !== "expiring") return state;
  const lvl = p.rights === "erfa" ? "erfa" : level;
  const apy = tenderAmount(state, p, lvl);
  return { ...state, players: { ...state.players, [pid]: { ...p, resignOffer: { apy, yrs: 1, gtd: 0, hit: apy, tender: lvl } } } };
}

export function clearResign(state, pid) {
  const p = state.players[pid];
  if (!p?.resignOffer) return state;
  const { resignOffer, ...rest } = p;
  void resignOffer;
  return { ...state, players: { ...state.players, [pid]: rest } };
}

// Will he take this to stay? { ms, need, verdict: yes | close | no, tests }.
export function resignOdds(state, p, offer) {
  if (offer?.tag) return { ms: 1, need: 0, tests: !!p.tests, verdict: "yes", tag: true };
  if (offer?.tender) return { ms: 1, need: 0, tests: false, verdict: "yes", tender: true };
  const ms = moneyScore(state.cfg, p, offer);
  const need = p.tests ? 1.15 : 1 - 0.04 - p.pers.loyal;
  return { ms, need, tests: !!p.tests, verdict: ms >= need ? "yes" : ms >= need - 0.08 ? "close" : "no" };
}

// Cut one of his players: the savings now, the dead money stays.
export function releasePlayer(state, pid) {
  const p = state.players[pid];
  if (!p || p.status !== "contract" || p.team !== state.user || state.phase === "done") return state;
  const t = state.teams[state.user];
  const np = cutPlayer(state, { ...p, offers: {} }, state.user);
  const players = { ...state.players, [pid]: np };
  const faIds = state.phase === "resign" ? state.faIds : [...state.faIds, pid];
  return {
    ...state, players, faIds,
    teams: { ...state.teams, [state.user]: { ...t, dead: round2(t.dead + p.dead) } },
    log: [...state.log, { w: state.window, type: "cut", team: state.user, id: pid, save: cutSavings(p) }],
  };
}
function cutPlayer(state, p, abbr) {
  const ask = worthOf(state.ctx, p.pos, p.proj, p.age, p.exp, anchorOf(state.cfg, p));
  return { ...p, status: state.phase === "resign" ? "cut" : "fa", cutBy: abbr, from: abbr, ask, ask0: ask, yrsAsk: yearsWanted(p, state.cfg, state.seed), offers: {} };
}
export function restructurePlayer(state, pid) {
  const p = state.players[pid];
  const save = p ? restructureSavings(state.cfg, p) : 0;
  if (!p || !save || p.team !== state.user || p.status !== "contract") return state;
  return {
    ...state,
    players: { ...state.players, [pid]: { ...p, cap: round2(p.cap - save), base: minSalary(state.cfg, p.exp), restructured: true } },
    log: [...state.log, { w: state.window, type: "restructure", team: state.user, id: pid, save }],
  };
}

// ☆ a player onto the Board (anyone heading for the market, or there).
export function toggleBoard(state, pid) {
  const on = state.board.includes(pid);
  if (!on && state.board.length >= state.cfg.boardMax) return state;
  return { ...state, board: on ? state.board.filter((x) => x !== pid) : [...state.board, pid] };
}

// A free-agent offer (periodic): { apy, yrs, gtd }. Refused (state back)
// when it doesn't fit under the cap with his other offers out.
export function userOffer(state, pid, { apy, yrs, gtd }) {
  const p = state.players[pid];
  if (!p || p.status !== "fa" || state.phase !== "fa") return state;
  const offer = { apy: round2(apy), yrs, gtd: round2(gtd), hit: firstYearHit(state.cfg, apy, yrs), w: state.window, user: true };
  if (offerBlock(state, pid, offer)) return state;
  return { ...state, players: { ...state.players, [pid]: { ...p, offers: { ...p.offers, [state.user]: offer } } }, board: state.board.includes(pid) ? state.board : [...state.board, pid] };
}
// Why an offer can't go out (null = it can).
export function offerBlock(state, pid, offer) {
  const p = state.players[pid];
  const idx = buildIndex(state);
  const mine = p.offers[state.user]?.hit || 0;
  const room = capRoom(state, idx, state.user, { pending: true }) + mine;
  if (offer.hit > room) return "cap";
  if (offer.apy < minSalary(state.cfg, p.exp)) return "min";
  return null;
}
export function pullOffer(state, pid) {
  const p = state.players[pid];
  if (!p?.offers[state.user]) return state;
  const offers = { ...p.offers };
  delete offers[state.user];
  return { ...state, players: { ...state.players, [pid]: { ...p, offers } } };
}

// ── End of the re-sign period ──────────────────────────────────────────
export function endResign(prev) {
  if (prev.phase !== "resign") return prev;
  const state = { ...prev, players: clonePlayers(prev), teams: Object.fromEntries(Object.entries(prev.teams).map(([a, t]) => [a, { ...t, lost: [] }])), log: [...prev.log] };
  const { cfg } = state;
  const P = state.players;
  // Who started for each club last year (before anyone left).
  const starters0 = {};
  Object.keys(state.teams).forEach((a) => {
    const set = new Set();
    POSITIONS.forEach((pos) => {
      Object.values(P).filter((p) => p.team === a && p.pos === pos && p.status !== "retired" && p.r >= 60)
        .sort((x, y) => y.proj - x.proj).slice(0, cfg.starters[pos]).forEach((p) => set.add(p.id));
    });
    starters0[a] = set;
  });
  let idx = buildIndex(state);
  const sign = (p, abbr, offer, type) => {
    p.status = "resigned";
    p.to = abbr;
    p.deal = { ...offer, hit: offer.hit ?? firstYearHit(cfg, offer.apy, offer.yrs) };
    indexAdd(idx, p, abbr);
    state.log.push({ w: 0, type, team: abbr, id: p.id, apy: p.deal.apy, yrs: p.deal.yrs });
  };
  const walk = (p, why) => {
    p.status = "fa";
    p.walkWhy = why;
    state.log.push({ w: 0, type: "walk", team: p.from, id: p.id, why });
  };

  // 1. The user's own: what he offered, if they take it.
  Object.values(P).filter((p) => p.from === state.user && p.status === "expiring").forEach((p) => {
    if (p.resignOffer && resignOdds(state, p, p.resignOffer).verdict === "yes") sign(p, state.user, p.resignOffer, p.resignOffer.tag ? "tag" : p.resignOffer.tender ? "tender" : "resign");
    else walk(p, p.resignOffer ? "declined" : p.rights ? "untendered" : "unoffered");
  });

  // CPU cap moves: restructure / cut to reach the room each plan wants —
  // once before re-signing (so the money's there for their own), once after.
  const capMoves = (extra = {}) => Object.keys(state.teams).filter((a) => !state.teams[a].user).forEach((a) => {
    capPlan(state, idx, a, extra[a] || 0).forEach((m) => {
      const p = P[m.id];
      if (m.type === "restructure") {
        const before = p.cap;
        p.cap = round2(p.cap - m.save);
        p.base = minSalary(cfg, p.exp);
        p.restructured = true;
        idx.used[a] -= before - p.cap;
      } else {
        const hit = p.cap;
        Object.assign(p, cutPlayer({ ...state, phase: "fa" }, p, a));
        state.teams[a].dead = round2(state.teams[a].dead + p.dead);
        indexRemove(idx, p, a, hit);
        idx.used[a] += p.dead;
      }
      state.log.push({ w: 0, type: m.type, team: a, id: p.id, save: m.save });
    });
  });
  // What each club's keepers will cost (first-year hits, the best 8).
  const keepCost = {};
  Object.keys(state.teams).filter((a) => !state.teams[a].user).forEach((a) => {
    keepCost[a] = Object.values(P).filter((p) => p.from === a && p.status === "expiring" && !p.rights)
      .map((p) => resignCall(state, idx, a, p)).filter((c) => c.keep && c.op >= 72)
      .map((c) => firstYearHit(cfg, c.apy, c.yrs)).sort((x, y) => y - x).slice(0, 8).reduce((n, h) => n + h, 0);
  });
  capMoves(keepCost);

  // 2. CPU clubs: the best of their own first, while the money's sensible —
  //    their own come before free agency, but some room stays for it.
  Object.keys(state.teams).filter((a) => !state.teams[a].user).forEach((a) => {
    const t = state.teams[a];
    let budget = Math.max(0, capRoom(state, idx, a) - t.cushion - roomWanted(t.style, cfg.scale) * 0.35);
    const walkers = [];
    Object.values(P).filter((p) => p.from === a && p.status === "expiring")
      .map((p) => ({ p, op: opinionOf(state, a, p) }))
      .sort((x, y) => y.op * state.cfg.posValue[y.p.pos] - x.op * state.cfg.posValue[x.p.pos])
      .forEach(({ p }) => {
        // ERFAs / RFAs: tender him (he stays a year) or let him go
        // unrestricted. A tender's cheap — the cap, not the budget, decides.
        if (p.rights) {
          const level = tenderCall(state, idx, a, p);
          const apy = level ? tenderAmount(state, p, level) : 0;
          if (level && capRoom(state, idx, a) - t.cushion * 0.5 >= apy) {
            sign(p, a, { apy, yrs: 1, gtd: 0, hit: apy, tender: level }, "tender");
            budget -= apy;
          } else walk(p, "untendered");
          return;
        }
        const call = resignCall(state, idx, a, p);
        if (!call.keep) { walk(p, call.why); if (call.why === "price") walkers.push(p); return; }
        const offer = { apy: call.apy, yrs: call.yrs, gtd: gtdWanted(cfg, p.proj), hit: firstYearHit(cfg, call.apy, call.yrs) };
        if (offer.hit > budget) { walk(p, "money"); walkers.push(p); return; }
        if (resignOdds(state, p, offer).verdict !== "yes") { walk(p, p.tests ? "market" : "declined"); walkers.push(p); return; }
        sign(p, a, offer, "resign");
        budget -= offer.hit;
      });
    // The tag, for a core player who'd otherwise walk.
    const tagged = tagCall(state, idx, a, walkers);
    if (tagged) {
      const apy = tagAmount(state, tagged);
      state.log = state.log.filter((l) => !(l.type === "walk" && l.id === tagged.id));
      delete tagged.walkWhy;
      sign(tagged, a, { apy, yrs: 1, gtd: 1, hit: apy, tag: true }, "tag");
    }
  });

  // 3. Released this period by the user: into the pool.
  Object.values(P).filter((p) => p.status === "cut").forEach((p) => { p.status = "fa"; });

  // 4. CPU cap moves again: anyone still short of the room their plan wants
  //    (or over the cap) after re-signing.
  idx = buildIndex(state);
  capMoves();

  // 5. Who each club lost from last year's lineup — the ones to replace.
  Object.keys(state.teams).forEach((a) => {
    state.teams[a].lost = [...starters0[a]].map((id) => P[id]).filter((p) => p.status === "fa" || p.status === "retired")
      .map((p) => ({ id: p.id, pos: p.pos, proj: p.proj }));
  });

  // 6. The market opens.
  state.faIds = Object.values(P).filter((p) => p.status === "fa").sort((a, b) => b.proj - a.proj).map((p) => p.id);
  idx = buildIndex(state);
  Object.keys(state.teams).forEach((a) => {
    state.teams[a].faBudget = faBudget(state, idx, a);
    state.teams[a].room0 = capRoom(state, idx, a);
  });
  state.phase = state.mode === "frenzy" ? "frenzy" : "fa";
  state.window = 0;
  state.recap = { type: "resign" };
  return state;
}

// ── A periodic window ──────────────────────────────────────────────────
// CPU clubs make their moves, then every free agent with an offer decides.
export function endWindow(prev) {
  if (prev.phase !== "fa") return prev;
  const state = { ...prev, players: clonePlayers(prev), teams: Object.fromEntries(Object.entries(prev.teams).map(([a, t]) => [a, { ...t }])), log: [...prev.log] };
  const w = state.window;
  const last = w >= lastWindow(state);
  const P = state.players;
  let idx = buildIndex(state);
  const fas = () => state.faIds.map((id) => P[id]).filter((p) => p.status === "fa");
  const byPos = {};
  fas().forEach((p) => { (byPos[p.pos] ||= []).push(p); });

  // 1. CPU clubs, in a fresh order each window.
  const order = Object.keys(state.teams).filter((a) => !state.teams[a].user)
    .map((a) => ({ a, k: draw(state.seed, `order|${a}|${w}`) })).sort((x, y) => x.k - y.k).map((x) => x.a);
  order.forEach((a) => {
    const { offers, pulls } = cpuWindow(state, idx, a, w, byPos);
    pulls.forEach((id) => { delete P[id].offers[a]; });
    offers.forEach(({ id, offer }) => { P[id].offers[a] = offer; });
  });

  // 2. Decisions — best players first, so signings shape the rooms the
  //    next ones see.
  const signed = [];
  fas().filter((p) => Object.keys(p.offers).length).sort((a, b) => b.proj - a.proj).forEach((p) => {
    const offersIn = p.offers;
    const graded = Object.entries(p.offers)
      .filter(([a, o]) => capRoom(state, idx, a) >= o.hit - 0.01 && stillWants(state, idx, a, p, o))
      .map(([a, o]) => ({ a, o, ...utilityOf(state, idx, p, a, o) }))
      .sort((x, y) => y.u - x.u);
    const best = graded[0];
    if (!best) return;
    // Good players shop: the first two windows they wait for a second offer
    // (or one too good to pass up); the best wait out Legal Tampering.
    const shop = w <= 1 && p.proj >= state.cfg.patience.shop && graded.length < state.cfg.patience.offers && best.ms < 1.1;
    const waits = shop || (w === 0 && p.proj >= state.cfg.patience.stars && graded.length < state.cfg.patience.offers && best.ms < 1.15);
    const need = last ? p.pers.money * 0.55 : barOf(state, p, w);
    if (waits || best.u < need) return;
    p.status = "signed";
    p.to = best.a;
    p.deal = { apy: best.o.apy, yrs: best.o.yrs, gtd: best.o.gtd, hit: best.o.hit };
    p.signedW = w;
    p.mix = graded.slice(0, 5).map((g) => ({ team: g.a, apy: g.o.apy, yrs: g.o.yrs }));
    p.offers = {};
    indexAdd(idx, p, best.a);
    state.teams[best.a].faSpent = round2((state.teams[best.a].faSpent || 0) + p.deal.hit);
    state.log.push({ w: w + 1, type: "sign", team: best.a, id: p.id, apy: p.deal.apy, yrs: p.deal.yrs, gtd: p.deal.gtd, from: p.from, rivals: Object.keys(offersIn).length - 1 });
    signed.push(p.id);
  });

  // 3. The market softens for whoever's left.
  if (w >= 1) fas().forEach((p) => { p.ask = round2(Math.max(minSalary(state.cfg, p.exp), p.ask * state.cfg.soften)); });

  state.recap = { type: "window", w };
  if (last) return finishMarket(state, idx);
  state.window = w + 1;
  return state;
}

// ── The end of the market ──────────────────────────────────────────────
// CPU clubs fill their depth chart at the minimum from whoever's left (best
// first by their own eyes), then the rest are unsigned.
export function finishMarket(state, idx = buildIndex(state)) {
  const { cfg } = state;
  const P = state.players;
  lateBargains(state, idx);
  if (cfg.fillDepth) {
    for (let round = 0; round < 3; round += 1) {
      Object.keys(state.teams).filter((a) => !state.teams[a].user).forEach((a) => {
        needsOf(state, idx, a).forEach((want) => {
          const cands = state.faIds.map((id) => P[id]).filter((p) => p.status === "fa" && p.pos === want.pos);
          if (!cands.length) return;
          const pick = cands.map((p) => ({ p, op: opinionOf(state, a, p) })).sort((x, y) => y.op - x.op)[0];
          if (!pick || pick.op < 48) return;
          const apy = round2(Math.max(minSalary(cfg, pick.p.exp), Math.min(pick.p.ask, minSalary(cfg, pick.p.exp) * 1.6)));
          const hit = firstYearHit(cfg, apy, 1);
          // (Minimum deals may dip into the cushion, never through it.)
          if (capRoom(state, idx, a) - state.teams[a].cushion * 0.6 < hit) return;
          const p = pick.p;
          p.status = "signed"; p.to = a; p.deal = { apy, yrs: 1, gtd: round2(gtdWanted(cfg, p.proj) * 0.5), hit }; p.depth = true; p.offers = {};
          indexAdd(idx, p, a);
          state.teams[a].faSpent = round2((state.teams[a].faSpent || 0) + hit);
          state.log.push({ w: lastWindow(state) + 1, type: "depth", team: a, id: p.id, apy, yrs: 1, from: p.from });
        });
      });
    }
  }
  campBodies(state, idx);
  state.faIds.forEach((id) => { if (P[id].status === "fa") { P[id].status = "unsigned"; P[id].offers = {}; } });
  state.phase = "done";
  state.final = finalOf(state, idx);
  return state;
}

// Late bargains: a good player still out there when the market closes signs
// a one-year prove-it deal (his softened ask × cfg.bargain) with the club
// where he'd play most — a starting spot first, else a real backup job —
// that has the room. The April signings.
function lateBargains(state, idx) {
  const { cfg } = state;
  const clubs = Object.keys(state.teams).filter((a) => !state.teams[a].user);
  const late = state.faIds.map((id) => state.players[id]).filter((p) => p.status === "fa" && p.proj >= (cfg.bargainMin ?? 66)).sort((a, b) => b.proj - a.proj);
  late.forEach((p) => {
    const apy = round2(Math.max(minSalary(cfg, p.exp), p.ask * (cfg.bargain ?? 0.6)));
    const spec = SPECIALISTS_SET.has(p.pos);
    let best = null;
    clubs.forEach((a) => {
      if (p.cutBy === a || capRoom(state, idx, a) - state.teams[a].cushion * 0.6 < apy) return;
      const list = idx.roster[a].filter((x) => x.pos === p.pos).map((x) => opinionOf(state, a, x)).sort((x, y) => y - x);
      const op = opinionOf(state, a, p);
      const k = cfg.starters[p.pos];
      const starter = op - (list[k - 1] ?? 0);
      const backup = op - (list[k] ?? 0);
      const s = starter > 0 ? 2 * starter : !spec && backup > 4 ? backup : 0;
      if (s > 0 && (!best || s * cfg.posValue[p.pos] > best.s)) best = { a, s: s * cfg.posValue[p.pos] };
    });
    if (!best) return;
    p.status = "signed"; p.to = best.a; p.late = true; p.offers = {};
    p.deal = { apy, yrs: 1, gtd: round2(gtdWanted(cfg, p.proj) * 0.5), hit: apy };
    p.signedW = lastWindow(state) + 1;
    indexAdd(idx, p, best.a);
    state.teams[best.a].faSpent = round2((state.teams[best.a].faSpent || 0) + apy);
    state.log.push({ w: lastWindow(state) + 1, type: "sign", team: best.a, id: p.id, apy, yrs: 1, gtd: p.deal.gtd, from: p.from, rivals: 0, late: true });
  });
}

// Camp bodies: CPU clubs fill out their offseason roster at the minimum —
// one a round, so the leftovers spread around; their own players first (the
// futures deals every club hands its practice squad). Outside the top 51:
// no cap hit.
function campBodies(state, idx) {
  const { cfg } = state;
  const P = state.players;
  const want = Object.fromEntries(POSITIONS.map((pos) => [pos, SPECIALISTS_SET.has(pos) ? 1 : Math.round(cfg.depth[pos] * (cfg.campDepth ?? 0))]));
  const left = () => state.faIds.map((id) => P[id]).filter((p) => p.status === "fa");
  const clubs = Object.keys(state.teams).filter((a) => !state.teams[a].user);
  const count = {};
  clubs.forEach((a) => { count[a] = {}; idx.roster[a].forEach((p) => { count[a][p.pos] = (count[a][p.pos] || 0) + 1; }); });
  for (let round = 0; round < 40; round += 1) {
    const pool = left();
    if (!pool.length) break;
    let any = false;
    const order = clubs.map((a) => ({ a, k: draw(state.seed, `camp|${a}|${round}`) })).sort((x, y) => x.k - y.k).map((x) => x.a);
    for (const a of order) {
      let best = null;
      for (const p of pool) {
        if (p.status !== "fa" || (count[a][p.pos] || 0) >= want[p.pos] || p.cutBy === a) continue;
        const own = p.from === a;
        const op = opinionOf(state, a, p);
        if (op < (own ? 40 : 50)) continue;
        const s = op + (own ? cfg.campOwn ?? 0 : 0);
        if (!best || s > best.s) best = { p, s };
      }
      if (!best) continue;
      const p = best.p;
      const apy = minSalary(cfg, p.acc ?? p.exp);
      p.status = "signed"; p.to = a; p.deal = { apy, yrs: 1, gtd: 0, hit: 0 }; p.camp = true; p.offers = {};
      indexAdd(idx, p, a);
      count[a][p.pos] = (count[a][p.pos] || 0) + 1;
      state.log.push({ w: lastWindow(state) + 1, type: "camp", team: a, id: p.id, apy, yrs: 1, from: p.from });
      any = true;
    }
    if (!any) break;
  }
}
const SPECIALISTS_SET = new Set(["K", "P", "LS"]);

// ── Grades ─────────────────────────────────────────────────────────────
export const VERDICTS = [
  { min: 0.03, label: "Much Better", color: "#2fbf71" },
  { min: 0.008, label: "Got Better", color: "#7fd08a" },
  { min: -0.008, label: "Held Steady", color: "#c9d4e5" },
  { min: -0.03, label: "Got Worse", color: "#f0a04b" },
  { min: -Infinity, label: "Much Worse", color: "#e5484d" },
];
export const verdictOf = (delta) => VERDICTS.find((v) => delta >= v.min);

// Every club's offseason: { [abbr]: { signed, resigned, lost, cut, spent,
// capLeft, before, after, delta, verdict } }.
export function finalOf(state, idx = buildIndex(state)) {
  const out = {};
  // Graded against the league: everyone ages and loses players before the
  // draft, so "Held Steady" is the median club.
  Object.keys(state.teams).forEach((a) => {
    const t = state.teams[a];
    const all = Object.values(state.players);
    const before = all.filter((p) => p.team === a);
    const after = idx.roster[a];
    const b = strengthOf(state, before);
    const af = strengthOf(state, after);
    const delta = (af - b) / b;
    const signed = after.filter((p) => p.status === "signed" && !p.camp).sort((x, y) => y.deal.apy - x.deal.apy);
    out[a] = {
      abbr: a, style: t.style,
      signed: signed.map((p) => p.id),
      resigned: after.filter((p) => p.status === "resigned").map((p) => p.id),
      lost: before.filter((p) => !after.includes(p)).map((p) => p.id),
      cut: state.log.filter((l) => l.type === "cut" && l.team === a).map((l) => l.id),
      spent: round2(signed.reduce((s, p) => s + p.deal.apy, 0)),
      capLeft: capRoom(state, idx, a),
      before: round2(b), after: round2(af), delta: round2(delta * 1000) / 1000,
    };
  });
  const deltas = Object.values(out).map((o) => o.delta).sort((x, y) => x - y);
  const median = deltas[Math.floor(deltas.length / 2)] || 0;
  Object.values(out).forEach((o) => { o.rel = round2((o.delta - median) * 1000) / 1000; o.verdict = verdictOf(o.rel).label; });
  return out;
}

export const teamMoves = (state, abbr) => state.log.filter((l) => l.team === abbr || state.players[l.id]?.from === abbr);
export { buildIndex, capRoom, pendingOf, needsOf, onRoster, opinionOf };
