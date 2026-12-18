// src/utils/draftSim/simProfile.js
//
// A signed-in user's Sim Profile — one per class (2027, 2028) — running
// totals over the Draft Sims they finish, saved or not, read by the Sim
// Profile page (components/draftSim/SimProfile.jsx) and the end screen's
// snapshot. Only finished single-team sims on the default settings count
// (onDefaults — speed and desk chatter don't matter), so the numbers
// compare like with like; the streak counts any day the user makes a pick.
// Owner-only docs (firestore.rules):
//   users/{uid}/simProfile/{year}
//     { sims (finished), picks,
//       teams: { [abbr]: sims }, positions: { [pos]: picks },
//       firsts: { [pos]: each team's first pick }, schools: { [school]: picks },
//       players: { [id]: picks }, playerInfo: { [id]: { name, slug, pos, school } },
//       passes: { [id]: times he sat on the board, ranked better than the
//         player they took (up to PASS_TOP a pick; user, 2026-12-18 —
//         "players you're missing", profileStats.js) },
//       grades: { [letter]: team grades },
//       best / worst: the biggest value pick and the biggest reach
//         ({ value, name, slug, pos, school, team, overall, round, year }),
//       bestDraft: the highest-graded team ({ score, letter, team, year, day }),
//       lastAt }
//   users/{uid}/simProfile/streak
//     { current, best, lastDay } — days in a row (Eastern time) with a
//     pick made in any sim, any class or settings.
// Fire-and-forget, like stats.js: a failed write never touches the sim.
import { doc, getDoc, setDoc, increment, serverTimestamp } from "firebase/firestore";
import { db } from "../../firebase";
import { SPECIALISTS, DEFAULT_VARIANCE, DEFAULT_FAN_PULL } from "./engine";
import { statsDay } from "./stats";
import { GRADE_POINTS } from "./profileStats";

// The Sim Profile page.
export const PROFILE_PATH = "/draftsim/profile";
export const simProfileRef = (uid, year) => doc(db, "users", uid, "simProfile", String(year));
export const streakRef = (uid) => doc(db, "users", uid, "simProfile", "streak");

// Whether a run counts toward the profile: a single-team Draft Sim on the
// community board, the real order, normal CPU trades and variance, the
// class's own player pool, and every round the class's board can fill (up
// to defaultRounds). cfg: DraftSim.jsx's run config; maxRounds: the class's
// (2028's board is thin); defaultExpanded: the class's default pool.
export function onDefaults(cfg, { maxRounds, defaultRounds, defaultExpanded }) {
  return cfg.mode !== "mock" && cfg.teams.length === 1 && cfg.board !== "mine"
    && (!cfg.orderMode || cfg.orderMode === "real")
    && (!cfg.cpuTrades || cfg.cpuTrades === "normal")
    && (!cfg.variance || cfg.variance === DEFAULT_VARIANCE)
    && (!cfg.fanPull || cfg.fanPull === DEFAULT_FAN_PULL)
    && !!cfg.expanded === defaultExpanded
    && Math.min(cfg.baseRounds ?? cfg.rounds, maxRounds) >= Math.min(defaultRounds, maxRounds);
}

const quietly = (p) => p.catch((e) => console.warn("Sim profile:", e?.code || e));
// { [key]: increment(times it appears) }.
const bump = (keys) => {
  const counts = {};
  keys.filter(Boolean).forEach((k) => { counts[k] = (counts[k] || 0) + 1; });
  return Object.fromEntries(Object.entries(counts).map(([k, n]) => [k, increment(n)]));
};

// A pick's value against the board: how many spots after his board rank he
// went (a reach is negative). Kickers and punters aren't measured.
export const pickValueOf = (overall, prospect) => (SPECIALISTS.includes(prospect.Position) ? null : overall - prospect.rank);

// "2026-10-27" → the day after / before.
const shiftDay = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// The streak as it stands today: 0 once a whole day's gone by without a sim.
export function liveStreak(s) {
  if (!s?.lastDay) return 0;
  const today = statsDay();
  return s.lastDay === today || s.lastDay === shiftDay(today, -1) ? s.current || 0 : 0;
}

// The last run's writes, so the end screen's snapshot reads the profile
// with that run in it.
let lastWrite = Promise.resolve();
export const profileWritten = () => lastWrite;
const track = (p) => { lastWrite = Promise.all([lastWrite, p.catch(() => {})]); };

// A finished run that counts (onDefaults). hauls: engine teamHaul for the
// user's team.
export function recordSimProfile(uid, run) {
  if (uid) track(writeProfile(uid, run));
}

// The streak counts the day's first pick the user makes in any sim (user,
// 2026-12-14) — not finishing one. Resolves { current, best, fresh }:
// fresh when this pick extended it (the first of the day), null signed
// out or when it couldn't be read/written.
export function extendStreak(uid) {
  if (!uid) return Promise.resolve(null);
  const p = writeStreak(uid);
  track(p);
  return p.catch(() => null);
}

// The next streak from the saved one ({ current, best, lastDay }), today.
function nextStreak(cur = {}, today = statsDay()) {
  if (cur.lastDay === today) return { current: cur.current || 0, best: cur.best || 0, lastDay: today, fresh: false };
  const current = cur.lastDay === shiftDay(today, -1) ? (cur.current || 0) + 1 : 1;
  return { current, best: Math.max(current, cur.best || 0), lastDay: today, fresh: true };
}

async function writeStreak(uid) {
  const cur = (await getDoc(streakRef(uid))).data() || {};
  const next = nextStreak(cur);
  if (next.fresh) await setDoc(streakRef(uid), { current: next.current, best: next.best, lastDay: next.lastDay });
  return { current: next.current, best: next.best, fresh: next.fresh };
}

// Signed out (user, 2026-12-18): the pop-up still shows on the day's first
// pick, but the streak stays at 1 every day until they make an account —
// the browser only remembers which day it last popped. Same
// { current, best, fresh } as extendStreak, plus guest: true.
const GUEST_STREAK_KEY = "wd_simStreakDay";
export function extendGuestStreak() {
  const today = statsDay();
  let last = null;
  try { last = localStorage.getItem(GUEST_STREAK_KEY); } catch { /* storage off */ }
  const fresh = last !== today;
  if (fresh) {
    try { localStorage.setItem(GUEST_STREAK_KEY, today); } catch { /* storage off: still pops */ }
  }
  return { current: 1, best: 1, fresh, guest: true };
}

// The better-ranked players a pick left on the board (passes): up to
// PASS_TOP a pick, best first. Kickers and punters aside, and anyone the
// user took elsewhere in the same draft. state: the finished sim.
export const PASS_TOP = 3;
export function passesOf(state, rows) {
  if (!state?.picks || !state.byId) return [];
  const all = Object.values(state.byId).filter((p) => !SPECIALISTS.includes(p.Position) && p.rank != null).sort((a, b) => a.rank - b.rank);
  const mine = new Set(rows.map((r) => r.prospect.id));
  return rows.flatMap(({ pick, prospect }) => {
    if (SPECIALISTS.includes(prospect.Position) || prospect.rank == null) return [];
    const at = state.picks.findIndex((p) => p.overall === pick.overall);
    if (at < 0) return [];
    const gone = new Set(state.picks.slice(0, at).map((p) => p.selection).filter(Boolean));
    const out = [];
    for (const p of all) {
      if (p.rank >= prospect.rank || out.length >= PASS_TOP) break;
      if (!gone.has(p.id) && !mine.has(p.id)) out.push(p.id);
    }
    return out;
  });
}

async function writeProfile(uid, { year, hauls, state }) {
  const ref = simProfileRef(uid, year);
  const mine = hauls.filter((h) => h.rows.length);
  const rows = mine.flatMap((h) => h.rows.map((r) => ({ ...r, team: h.team })));
  if (!rows.length) return undefined;
  const pickOf = ({ pick, prospect, team }, value) => ({
    value, id: prospect.id, name: `${prospect.First} ${prospect.Last}`, slug: prospect.Slug || "", pos: prospect.Position, school: prospect.School || "",
    team, overall: pick.overall, round: pick.round, year: String(year),
  });
  let best = null;
  let worst = null;
  rows.forEach((r) => {
    const value = pickValueOf(r.pick.overall, r.prospect);
    if (value == null) return;
    if (!best || value > best.value) best = pickOf(r, value);
    if (!worst || value < worst.value) worst = pickOf(r, value);
  });
  const top = mine.reduce((a, h) => (!a || h.score > a.score ? h : a), null);
  const bestDraft = { score: top.score, letter: top.letter, team: top.team, year: String(year), day: statsDay() };
  const update = {
    sims: increment(1), picks: increment(rows.length), lastAt: serverTimestamp(),
    teams: bump(mine.map((h) => h.team)),
    positions: bump(rows.map((r) => r.prospect.Position)),
    firsts: bump(mine.map((h) => h.rows[0].prospect.Position)),
    schools: bump(rows.map((r) => r.prospect.School)),
    players: bump(rows.map((r) => r.prospect.id)),
    passes: bump(passesOf(state, rows)),
    playerInfo: Object.fromEntries(rows.map(({ prospect: p }) => [p.id, { name: `${p.First} ${p.Last}`, slug: p.Slug || "", pos: p.Position, school: p.School || "" }])),
    grades: bump(mine.map((h) => h.letter)),
  };
  try {
    const cur = (await getDoc(ref)).data() || {};
    if (best && (!cur.best || best.value > cur.best.value)) update.best = best;
    if (worst && (!cur.worst || worst.value < cur.worst.value)) update.worst = worst;
    if (!cur.bestDraft || bestDraft.score > cur.bestDraft.score) update.bestDraft = bestDraft;
  } catch (e) { /* still count the run */ }
  return quietly(setDoc(ref, update, { merge: true }));
}

// A letter grade as points (profileStats.js GRADE_POINTS), and back.
const POINTS = GRADE_POINTS;
export function averageGrade(grades = {}) {
  let n = 0;
  let total = 0;
  Object.entries(grades).forEach(([l, c]) => { if (POINTS[l] != null) { n += c; total += POINTS[l] * c; } });
  if (!n) return null;
  const avg = total / n;
  return Object.entries(POINTS).reduce((a, b) => (Math.abs(b[1] - avg) < Math.abs(a[1] - avg) ? b : a))[0];
}
