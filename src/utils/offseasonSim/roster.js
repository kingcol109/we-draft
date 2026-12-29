// src/utils/offseasonSim/roster.js
//
// A team's 2027 roster, cap and needs, read off the sim state. Pure.
//
// A player is on a team's 2027 roster when he's under contract there
// (status "contract", team) or has signed there this offseason ("resigned"
// or "signed", `to`). The cap counts those cap hits, dead money from cuts,
// the rookie pool for the team's draft picks and — for planning — the first-
// year hits of offers still out ("pending").
import { POSITIONS, SPECIALISTS } from "./config";
import { normal, round2, worthOf, anchorOf } from "./value";

export const onRoster = (p, abbr) => (p.status === "contract" && p.team === abbr) || ((p.status === "resigned" || p.status === "signed") && p.to === abbr);
export const capHitOf = (p) => (p.status === "contract" ? p.cap : p.deal?.hit || 0);

// Every team's roster and cap in one pass: { roster: { abbr: [p] }, used: { abbr: $M } }.
export function buildIndex(state) {
  const roster = Object.fromEntries(Object.keys(state.teams).map((t) => [t, []]));
  const used = Object.fromEntries(Object.keys(state.teams).map((t) => [t, round2(state.teams[t].dead + state.teams[t].rookie)]));
  Object.values(state.players).forEach((p) => {
    const t = p.status === "contract" ? p.team : p.status === "resigned" || p.status === "signed" ? p.to : null;
    if (!t || !roster[t]) return;
    roster[t].push(p);
    used[t] += capHitOf(p);
  });
  return { roster, used };
}
// Keep an index current after a signing / release.
export function indexAdd(idx, p, abbr) { idx.roster[abbr].push(p); idx.used[abbr] += capHitOf(p); }
export function indexRemove(idx, p, abbr, hit) {
  idx.roster[abbr] = idx.roster[abbr].filter((x) => x.id !== p.id);
  idx.used[abbr] -= hit;
}

// Offers a team has out (not yet answered): their first-year hits.
export function pendingOf(state, abbr) {
  let n = 0;
  (state.faIds || []).forEach((id) => { const o = state.players[id].offers?.[abbr]; if (o && state.players[id].status === "fa") n += o.hit; });
  return n;
}

// Cap room left (pending offers counted when asked).
export function capRoom(state, idx, abbr, { pending = false } = {}) {
  return round2(state.cfg.cap - idx.used[abbr] - (pending ? pendingOf(state, abbr) : 0));
}

// ── Opinions ───────────────────────────────────────────────────────────
// A team's own rating of a player: the consensus ± its read of him ± its
// taste for his position. Stable all run (hashed, not stored).
export function opinionOf(state, abbr, p) {
  if (state.teams[abbr]?.user) return p.proj;
  const { cfg, seed } = state;
  // A club knows its own players better than the league does.
  const sd = cfg.opinionSd * (p.team === abbr ? 0.45 : 1);
  return Math.round(p.proj + sd * normal(seed, `op|${abbr}|${p.id}`) + cfg.posTasteSd * normal(seed, `pt|${abbr}|${p.pos}`));
}
// What a team thinks he's worth a year (its rating on the market's scale).
export const teamWorth = (state, abbr, p) => worthOf(state.ctx, p.pos, opinionOf(state, abbr, p), p.age, p.exp, anchorOf(state.cfg, p));

// ── Needs ──────────────────────────────────────────────────────────────
export const NEED_LEVELS = [
  { key: "set", label: "Set", color: "#3fae5a" },
  { key: "depth", label: "Needs Depth", color: "#e3c23d" },
  { key: "upgrade", label: "Needs Upgrade", color: "#f08a24" },
  { key: "hole", label: "Need a Starter", color: "#e5484d" },
];
export const standardOf = (state, abbr, pos) => {
  const t = state.teams[abbr];
  const style = state.cfg.styles[t.style] || state.cfg.styles.balanced;
  return style.standard + (pos === "QB" ? 4 : 0) + (SPECIALISTS.includes(pos) ? -6 : 0);
};

// A position's room on a team: its players best first, the starters, and
// what's missing. { pos, list, starters, wants: [{ kind, slot, cur, min }] }.
export function roomOf(state, idx, abbr, pos, { rating = (p) => opinionOf(state, abbr, p) } = {}) {
  const { cfg } = state;
  const list = idx.roster[abbr].filter((p) => p.pos === pos).map((p) => ({ p, v: rating(p) })).sort((a, b) => b.v - a.v);
  const k = cfg.starters[pos];
  const std = standardOf(state, abbr, pos);
  const wants = [];
  for (let i = 0; i < k; i += 1) {
    const cur = list[i]?.v ?? 0;
    if (!list[i] || cur < 61) wants.push({ kind: "hole", slot: i, cur, min: 62 });
    else if (cur < std - 6) wants.push({ kind: "upgrade", slot: i, cur, min: cur + 4 });
  }
  // A real backup behind the starters (not at specialist spots).
  if (!SPECIALISTS.includes(pos) && list[k] && list[k].v < 62) wants.push({ kind: "depth", slot: k, cur: list[k].v, min: 64, backup: true });
  // Bodies short of the depth chart (a missing starter is already a hole).
  const short = cfg.depth[pos] - Math.max(list.length, k);
  for (let i = 0; i < short; i += 1) wants.push({ kind: "depth", slot: k + i, cur: 0, min: SPECIALISTS.includes(pos) ? 50 : 55 });
  return { pos, list, wants, std };
}

// The team's needs, most urgent first: [{ pos, kind, cur, min, pri, lost }].
export function needsOf(state, idx, abbr) {
  const { cfg } = state;
  const t = state.teams[abbr];
  const out = [];
  POSITIONS.forEach((pos) => {
    const room = roomOf(state, idx, abbr, pos);
    const lost = (t.lost || []).filter((l) => l.pos === pos);
    room.wants.forEach((w) => {
      const sev = w.kind === "hole" ? 1.4 + (61 - Math.min(61, w.cur)) / 40 : w.kind === "upgrade" ? 0.6 + (room.std - w.cur) / 20 : 0.25;
      // Replacing a starter they lost is the first job.
      const replacing = lost.length && w.kind !== "depth" ? 0.3 : 0;
      out.push({ pos, ...w, pri: (sev + replacing) * cfg.posValue[pos] * (pos === "QB" && w.kind === "hole" ? 1.6 : 1), lost: lost.map((l) => l.id) });
    });
  });
  return out.sort((a, b) => b.pri - a.pri);
}

// One level per position (worst want), for the Roster & Needs strip.
export function needLevels(state, idx, abbr) {
  const levels = {};
  POSITIONS.forEach((pos) => {
    const { wants } = roomOf(state, idx, abbr, pos, { rating: (p) => p.proj });
    levels[pos] = wants.some((w) => w.kind === "hole") ? 3 : wants.some((w) => w.kind === "upgrade") ? 2 : wants.length ? 1 : 0;
  });
  return levels;
}

// Roster strength: starters by position value + a little for depth (the
// consensus rating). For before/after verdicts.
export function strengthOf(state, players, cfg = state.cfg) {
  let s = 0, w = 0;
  POSITIONS.forEach((pos) => {
    const list = players.filter((p) => p.pos === pos).map((p) => p.proj).sort((a, b) => b - a);
    const k = cfg.starters[pos];
    for (let i = 0; i < cfg.depth[pos]; i += 1) {
      const weight = cfg.posValue[pos] * (i < k ? 1 : 0.2);
      s += (list[i] ?? 45) * weight;
      w += weight;
    }
  });
  return s / w;
}
