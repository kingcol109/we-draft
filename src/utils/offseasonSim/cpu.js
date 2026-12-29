// src/utils/offseasonSim/cpu.js
//
// The CPU front offices (user, 2026-12-12): "teams need to be really smart
// and spend their money intelligently. They should prioritize needs but also
// make depth signings or try to replace guys they lost. They should
// economize their salary cap … every team has a cogent plan."
//
// Each club gets a PLAN for the run — All-In / Contend / Balanced / Retool /
// Rebuild — from how good it was (record + roster) with a seeded nudge, so
// the same team can take a different road in a different sim. The plan sets
// how much of its room it means to spend, how old a player it'll commit to,
// its pull toward stars and its standard at each position. Every decision
// runs through the team's own opinion of each player (roster.js opinionOf).
import { POSITIONS, SPECIALISTS } from "./config";
import { between, draw, round2, minSalary, firstYearHit, gtdWanted, clamp } from "./value";
import { opinionOf, teamWorth, needsOf, roomOf, capRoom, pendingOf } from "./roster";

export const styleOf = (state, abbr) => state.cfg.styles[state.teams[abbr].style] || state.cfg.styles.balanced;

// ── The plan ───────────────────────────────────────────────────────────
// contend 0..1 → a style, with a seeded swing either way.
export function pickStyle(seed, abbr, contend, qbNeed) {
  const r = draw(seed, `style|${abbr}`);
  const c = contend + (r - 0.5) * 0.22;
  if (c >= 0.7) return r < 0.6 ? "allin" : "contend";
  if (c >= 0.55) return r < 0.25 ? "allin" : r < 0.75 ? "contend" : "balanced";
  if (c >= 0.42) return r < 0.6 ? "balanced" : qbNeed ? "retool" : r < 0.85 ? "contend" : "retool";
  if (c >= 0.3) return r < 0.45 ? "retool" : r < 0.75 ? "balanced" : "rebuild";
  return r < 0.7 ? "rebuild" : "retool";
}
export const STYLE_LINES = {
  allin: "Win now. Pay for proven starters, keep the core together.",
  contend: "Stay on top. Fill the holes, replace who we lose, don't get silly.",
  balanced: "Value first. Spend where it matters and build depth cheaply.",
  retool: "Reload on the fly. Younger starters, real money for the right guys.",
  rebuild: "Get younger, stay flexible. Short deals for veterans, save the cap.",
};

// The room a club wants for free agency before it starts cutting.
export const roomWanted = (style, scale = 1) => scale * ({ allin: 28, contend: 22, balanced: 16, retool: 22, rebuild: 10 }[style] ?? 16);

// ── Restricted / exclusive-rights free agents ──────────────────────────
// What a tender costs: ERFA the minimum; RFA the level's amount or 110% of
// his last salary, whichever's more.
export const TENDER_LEVELS = [{ key: "rofr", label: "Right of first refusal" }, { key: "2nd", label: "2nd-round tender" }, { key: "1st", label: "1st-round tender" }];
export function tenderAmount(state, p, level) {
  if (p.rights === "erfa") return minSalary(state.cfg, p.acc ?? p.exp + 1);
  const i = Math.max(0, TENDER_LEVELS.findIndex((l) => l.key === level));
  return round2(Math.max(state.tenders[i], 1.1 * (p.apy || 0)));
}
// A CPU club's call on its own ERFA / RFA: the tender level, or null (he
// goes unrestricted). By its own rating of him — and an RFA's tender has to
// be worth it to them.
export function tenderCall(state, idx, abbr, p) {
  const T = state.cfg.tender;
  const op = opinionOf(state, abbr, p);
  void idx;
  if (p.rights === "erfa") return op >= T.erfaMin - (SPECIALISTS.includes(p.pos) ? 4 : 0) ? "erfa" : null;
  const keys = TENDER_LEVELS.map((l) => l.key);
  let i = op >= T.first ? 2 : op >= T.second ? 1 : op >= T.rfaMin ? 0 : -1;
  // A higher level only when he's worth it — else the cheaper tender.
  const worth = teamWorth(state, abbr, p);
  while (i > 0 && tenderAmount(state, p, keys[i]) > worth * 1.6) i -= 1;
  return i >= 0 ? keys[i] : null;
}

// ── Re-signing (end of the opening period) ─────────────────────────────
// Would this club keep him, and at what price? { keep, apy, yrs, why }.
export function resignCall(state, idx, abbr, p) {
  const { cfg } = state;
  const style = styleOf(state, abbr);
  const op = opinionOf(state, abbr, p);
  const room = roomOf(state, idx, abbr, p.pos);
  // Where he'd sit on next year's depth chart with him back.
  const ahead = room.list.filter((x) => x.v > op).length;
  const k = cfg.starters[p.pos];
  // They know him, and replacing a starter costs more than keeping one.
  const roleF = ahead < k ? 1.1 : ahead < cfg.depth[p.pos] ? 0.8 : 0.5;
  let worth = teamWorth(state, abbr, p) * style.keep * roleF * (cfg.keepScale ?? 1);
  const age = p.age ?? 27;
  if (age > style.ageCap) worth *= 0.85;
  // Rebuilds let paid veterans walk.
  if (state.teams[abbr].style === "rebuild" && age >= 30 && p.ask > 4) return { keep: false, why: "rebuild" };
  if (op < 56 && !SPECIALISTS.includes(p.pos)) return { keep: false, why: "level" };
  if (worth < p.ask * (ahead < k ? 0.9 : 0.97)) return { keep: false, why: "price", op };
  const yrs = age > style.ageCap ? Math.min(p.yrsAsk, 2) : p.yrsAsk;
  return { keep: true, apy: round2(Math.min(worth, p.ask * 1.04)), yrs, why: ahead < k ? "starter" : "depth", op };
}

// ── The franchise tag ──────────────────────────────────────────────────
// One year at the average of the position's top five APYs — fully
// guaranteed, and the player can't say no. One a club.
// (The real tag averages cap percentages over five years — about 0.9× the
// top five APYs today.)
export const tagAmount = (state, p) => round2(Math.max(0.9 * (state.ctx.tags?.[p.pos] || 0), p.ask));

// Which of the players walking away (if any) a club tags: a core player
// (their eyes) young enough for its plan, at a price it can carry.
export function tagCall(state, idx, abbr, walkers) {
  const t = state.teams[abbr];
  const room = capRoom(state, idx, abbr) - t.cushion;
  return walkers
    .map((p) => ({ p, op: opinionOf(state, abbr, p) }))
    .filter(({ p, op }) => (op >= 81 || (p.pos === "QB" && op >= 76)) && !SPECIALISTS.includes(p.pos)
      && (p.age ?? 30) <= (t.style === "rebuild" ? 27 : 30))
    .filter(({ p }) => tagAmount(state, p) <= room + 4 && tagAmount(state, p) <= teamWorth(state, abbr, p) * 1.3)
    .sort((a, b) => b.op * state.cfg.posValue[b.p.pos] - a.op * state.cfg.posValue[a.p.pos])[0]?.p || null;
}

// ── Cap moves (end of the opening period) ──────────────────────────────
// Restructure: base salary above the minimum becomes bonus spread over 5
// years — saves (base − min) × 4/5 now.
export const restructureSavings = (cfg, p) => (p.rk || p.base < 4 || p.restructured || (p.age ?? 27) > 32 || p.left < 2 ? 0 : round2((p.base - minSalary(cfg, p.exp)) * 0.8));
// Cut before June 1: saves the cap hit less the dead money.
export const cutSavings = (p) => round2(p.cap - p.dead);

// The moves a club makes to get to the room it wants: [{ type, id, save }].
// extra = room on top (the re-signs the club means to make).
export function capPlan(state, idx, abbr, extra = 0) {
  const { cfg } = state;
  const t = state.teams[abbr];
  const want = roomWanted(t.style, cfg.scale) + t.cushion + extra;
  let room = capRoom(state, idx, abbr);
  // Over the cap, or nowhere near the room they need: whatever it takes.
  const desperate = room < want * 0.4;
  const moves = [];
  const roster = idx.roster[abbr].filter((p) => p.status === "contract");
  // 1. Overpaid players whose cut saves real money — the worst value first;
  //    never a starter they can't replace (unless he's badly overpaid).
  const casualties = roster
    .map((p) => {
      const worth = teamWorth(state, abbr, p);
      const save = cutSavings(p);
      const rm = roomOf(state, idx, abbr, p.pos);
      const rank = rm.list.findIndex((x) => x.p.id === p.id);
      const starter = rank >= 0 && rank < cfg.starters[p.pos];
      return { p, worth, save, starter, over: p.cap - worth };
    })
    .filter((c) => c.save >= 2 && c.worth < c.p.cap * (c.starter ? 0.5 : 0.75) * (desperate ? 1.5 : 1))
    // Never a good player — unless a rebuild is moving on from a veteran.
    // (Never a franchise quarterback, never anyone they rate 85+.)
    .filter((c) => { const op = opinionOf(state, abbr, c.p); return op < 80 || (t.style === "rebuild" && (c.p.age ?? 0) >= 30 && op < 85 && c.p.pos !== "QB"); })
    .sort((a, b) => b.over - a.over);
  const restructures = t.style === "rebuild" && !desperate ? [] : roster
    .map((p) => ({ p, save: restructureSavings(cfg, p), op: opinionOf(state, abbr, p) }))
    .filter((c) => c.save >= 1.5 && c.op >= (desperate ? 66 : 72))
    .sort((a, b) => b.save - a.save);
  // Rebuilding clubs shed paid veterans even with room.
  if (t.style === "rebuild" && !t.shed) {
    t.shed = true;
    casualties.filter((c) => (c.p.age ?? 0) >= 30 && c.save >= 4 && c.worth < c.p.cap * 0.95).slice(0, 2).forEach((c) => {
      moves.push({ type: "cut", id: c.p.id, save: c.save }); room += c.save; c.used = true;
    });
  }
  // Over the cap or short of the room they want: restructure the best
  // players first (contenders), then cut.
  let ri = 0, ci = 0;
  // Over the cap: whatever it takes.
  const maxR = desperate ? 8 : 5, maxC = desperate ? 10 : 6;
  while (room < want && (ri < Math.min(maxR, restructures.length) || ci < Math.min(maxC, casualties.length))) {
    const r = restructures[ri], c = casualties[ci];
    if (c?.used) { ci += 1; continue; }
    // Contenders restructure before they cut a contributor.
    const preferR = r && (!c || t.style === "allin" || t.style === "contend" || r.save > c.save);
    if (preferR) { moves.push({ type: "restructure", id: r.p.id, save: r.save }); room += r.save; ri += 1; }
    else if (c) { moves.push({ type: "cut", id: c.p.id, save: c.save }); room += c.save; ci += 1; }
    else break;
  }
  return moves;
}

// ── Free agency ────────────────────────────────────────────────────────
// What a club means to spend in free agency: its room past the cushion ×
// its plan's appetite (drawn once, when the market opens).
export function faBudget(state, idx, abbr) {
  const t = state.teams[abbr];
  const style = styleOf(state, abbr);
  const room = capRoom(state, idx, abbr) - t.cushion;
  return round2(Math.max(0, room) * between(state.seed, `spend|${abbr}`, style.spend));
}
export const faSpent = (state, abbr) => state.teams[abbr].faSpent || 0;

// The best free agents for one want, by this club's eyes and wallet:
// [{ p, op, worth, score }]. cands = FAs at the position.
export function targetsFor(state, abbr, want, cands, { budgetLeft }) {
  const style = styleOf(state, abbr);
  return cands
    .map((p) => {
      const op = opinionOf(state, abbr, p);
      if (op < want.min) return null;
      const age = p.age ?? 27;
      // Old for their plan: only on a short, fair deal.
      const old = age > style.ageCap;
      if (old && state.teams[abbr].style === "rebuild" && p.ask > 6) return null;
      const worth = teamWorth(state, abbr, p) * style.pay * (old ? 0.88 : 1);
      // He'd never take what they'd pay.
      if (worth < p.ask * 0.8 || firstYearHit(state.cfg, Math.min(worth, p.ask * 1.1), p.yrsAsk) > budgetLeft) return null;
      const gain = op - (want.kind === "depth" ? 50 : want.cur);
      const star = op >= 85 ? style.star : 0;
      const value = gain / Math.pow(Math.max(1, p.ask), want.kind === "depth" ? 0.9 : 0.45);
      const youth = state.teams[abbr].style === "rebuild" || state.teams[abbr].style === "retool" ? clamp((28 - age) * 0.04, -0.2, 0.15) : 0;
      return { p, op, worth: round2(worth), score: value * (1 + star + youth) + draw(state.seed, `tg|${abbr}|${p.id}`) * 0.15 };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
}

// The offer a club makes him: APY between his ask and its ceiling — more
// for a hole, more as the market closes, more when others are in.
export function cpuOffer(state, abbr, t, want, window, { rivals = 0, beat = 0 } = {}) {
  const { cfg } = state;
  const p = t.p;
  const urgency = want.kind === "hole" ? 1.04 : want.kind === "upgrade" ? 1 : 0.94;
  const ceiling = t.worth * (want.kind === "hole" ? 1.08 : 1);
  let apy = p.ask * urgency * (1 + 0.04 * Math.min(rivals, 3)) * (0.97 + 0.06 * draw(state.seed, `bid|${abbr}|${p.id}|${window}`));
  if (beat) apy = Math.max(apy, beat * 1.04);
  apy = Math.min(apy, ceiling);
  const age = p.age ?? 27;
  const style = styleOf(state, abbr);
  const yrs = age > style.ageCap ? Math.min(p.yrsAsk, 2) : state.teams[abbr].style === "rebuild" && age >= 29 ? 1 : p.yrsAsk;
  const gtd = clamp(gtdWanted(cfg, p.proj) * (0.92 + 0.16 * draw(state.seed, `gtd|${abbr}|${p.id}`)), 0, 1);
  apy = round2(Math.max(minSalary(cfg, p.exp), apy));
  return { apy, yrs, gtd: round2(gtd), hit: firstYearHit(cfg, apy, yrs), w: window, ceiling: round2(ceiling) };
}

// One club's moves this window: offers to make (new or raised) and offers
// to pull. Wants are covered as if every offer out will be accepted.
export function cpuWindow(state, idx, abbr, window, faByPos) {
  const { cfg } = state;
  const t = state.teams[abbr];
  const wants = needsOf(state, idx, abbr);
  const out = { offers: [], pulls: [] };
  const pending = pendingOf(state, abbr);
  let left = Math.min(t.faBudget - faSpent(state, abbr) - pending, capRoom(state, idx, abbr, { pending: true }) - t.cushion);
  // Keep the minimum back for each depth body still to come.
  const depthWants = wants.filter((w) => w.kind === "depth").length;
  const reserve = depthWants * minSalary(cfg, 2) * 0.6;
  // My open offers, by position.
  const mine = {};
  (state.faIds || []).forEach((id) => {
    const p = state.players[id];
    if (p.status === "fa" && p.offers[abbr]) (mine[p.pos] ||= []).push(p);
  });
  const late = window >= cfg.windows.length - 2;
  let made = 0;
  const maxOffers = late ? 10 : 8;
  // Early on a club keeps two irons in the fire for a starter it needs
  // (the first to sign fills it; the other offer comes off — stillWants).
  const irons = window <= 1 ? 2 : 1;
  // Positions now covered (signed since the offer): pull the extras.
  POSITIONS.forEach((pos) => {
    const posWants = wants.filter((w) => w.pos === pos);
    const allowed = posWants.reduce((n, w) => n + (w.kind === "depth" ? 1 : irons), 0);
    const open = mine[pos] || [];
    if (open.length > allowed) {
      open.map((p) => ({ p, op: opinionOf(state, abbr, p) })).sort((a, b) => a.op - b.op)
        .slice(0, open.length - allowed).forEach(({ p }) => { out.pulls.push(p.id); left += p.offers[abbr].hit; });
    }
  });
  const pulled = new Set(out.pulls);
  const chosen = new Set();
  const covered = {};
  Object.entries(mine).forEach(([pos, l]) => { covered[pos] = l.filter((p) => !pulled.has(p.id)).length; });
  for (const want of wants) {
    if (made >= maxOffers) break;
    if ((covered[want.pos] || 0) > 0) { covered[want.pos] -= 1; continue; }
    // Depth waits for the market to settle (unless the room's empty).
    if (want.kind === "depth" && window < 2 && want.cur === 0 && (idx.roster[abbr].filter((p) => p.pos === want.pos).length > 0)) continue;
    // A starting quarterback is worth the whole wallet, not the FA budget.
    const qbRoom = want.pos === "QB" && want.kind !== "depth" ? capRoom(state, idx, abbr, { pending: true }) - t.cushion - reserve : 0;
    const budget = want.kind === "depth" ? Math.min(left, 3) : Math.max(left - reserve, qbRoom);
    if (budget <= 0.5) continue;
    const cands = (faByPos[want.pos] || []).filter((p) => p.status === "fa" && !p.offers[abbr] && !chosen.has(p.id) && !(p.cutBy === abbr));
    const list = targetsFor(state, abbr, want, cands, { budgetLeft: budget });
    // Skip players another club is already paying past this club's ceiling.
    const picks = list.filter((c) => {
      const best = Math.max(0, ...Object.values(c.p.offers).map((o) => o.apy));
      return best <= c.worth * 1.02;
    }).slice(0, want.kind === "depth" ? 1 : irons);
    let most = 0;
    for (const pick of picks) {
      const rivals = Object.keys(pick.p.offers).length;
      const best = Math.max(0, ...Object.values(pick.p.offers).map((o) => o.apy));
      const offer = cpuOffer(state, abbr, pick, want, window, { rivals, beat: best });
      if (offer.hit > budget) continue;
      out.offers.push({ id: pick.p.id, offer, want: want.kind });
      chosen.add(pick.p.id);
      most = Math.max(most, offer.hit);
      made += 1;
    }
    // (Only one of them will sign: the budget holds the bigger.)
    left -= most;
  }
  // Chasing: stars (and, for a rebuild, young starters) worth having even
  // without a listed want — the bidding wars of the first days.
  const key = t.style;
  const young = key === "rebuild" || key === "retool";
  // (Chases have their own slots — a full slate of needs doesn't stop a
  // club going after a star.)
  const chase = window > 2 ? 0 : key === "allin" ? 2 : 1;
  if (chase) {
    const cands = Object.values(faByPos).flat()
      .filter((p) => p.status === "fa" && !p.offers[abbr] && !chosen.has(p.id) && p.cutBy !== abbr && (!young || (p.age ?? 30) <= 27))
      .map((p) => {
        const op = opinionOf(state, abbr, p);
        if (op < (young ? 76 : 82)) return null;
        const room = roomOf(state, idx, abbr, p.pos);
        const weakest = room.list[cfg.starters[p.pos] - 1]?.v ?? 0;
        if (op < weakest + 4) return null;
        return { p, weakest, gain: (op - weakest) * cfg.posValue[p.pos] };
      })
      .filter(Boolean).sort((a, b) => b.gain - a.gain);
    let n = 0;
    for (const c of cands) {
      if (n >= chase) break;
      const want = { pos: c.p.pos, kind: "upgrade", cur: c.weakest, min: c.weakest + 4 };
      // A quarterback — or a star by their eyes — is worth the whole wallet,
      // not just the free-agency budget (clubs find the room for one).
      const star = c.p.pos === "QB" || opinionOf(state, abbr, c.p) >= (cfg.starWallet ?? 88);
      const wallet = star ? capRoom(state, idx, abbr, { pending: true }) - t.cushion - reserve : left - reserve;
      const pick = targetsFor(state, abbr, want, [c.p], { budgetLeft: wallet })[0];
      if (!pick) continue;
      const best = Math.max(0, ...Object.values(c.p.offers).map((o) => o.apy));
      if (best > pick.worth * 1.02) continue;
      const offer = cpuOffer(state, abbr, pick, want, window, { rivals: Object.keys(c.p.offers).length, beat: best });
      if (offer.hit > wallet) continue;
      out.offers.push({ id: c.p.id, offer, want: "chase" });
      left -= offer.hit;
      n += 1;
    }
  }

  // Raise where they're losing a player they still want.
  Object.values(mine).flat().forEach((p) => {
    if (pulled.has(p.id)) return;
    const my = p.offers[abbr];
    const best = Math.max(...Object.values(p.offers).map((o) => o.apy));
    if (my.apy >= best || my.ceiling <= best * 1.02) return;
    const apy = round2(Math.min(my.ceiling, best * (1.03 + 0.04 * draw(state.seed, `raise|${abbr}|${p.id}|${window}`))));
    const hit = firstYearHit(cfg, apy, my.yrs);
    if (hit - my.hit > left) return;
    out.offers.push({ id: p.id, offer: { ...my, apy, hit, w: window }, want: "raise" });
    left -= hit - my.hit;
  });
  return out;
}

// At decision time: does the club still want him, at this price, with the
// signings made since its offer? An upgrade on a starter, yes; a body for
// the depth chart only at depth money (no second $50M quarterback, no
// second punter).
export const depthPay = (pos, scale = 1) => scale * (pos === "QB" ? 6 : 4.5);
export function stillWants(state, idx, abbr, p, offer) {
  if (state.teams[abbr].user) return true;
  const { cfg } = state;
  const list = idx.roster[abbr].filter((x) => x.pos === p.pos).map((x) => opinionOf(state, abbr, x)).sort((a, b) => b - a);
  const k = cfg.starters[p.pos];
  const op = opinionOf(state, abbr, p);
  const dp = depthPay(p.pos, cfg.scale);
  const cheap = !offer || offer.apy <= dp;
  // Starter money already spent here this offseason, for every starting spot.
  const paid = idx.roster[abbr].filter((x) => x.pos === p.pos && (x.status === "signed" || x.status === "resigned") && x.deal.apy > dp).length;
  if (!cheap && paid >= k) return false;
  if (op > (list[k - 1] ?? 0) + 1) return true;
  if (list.length < cfg.depth[p.pos]) return cheap;
  return cheap && !SPECIALISTS.includes(p.pos) && (list[k] ?? 0) < 62 && op >= 64;
}
