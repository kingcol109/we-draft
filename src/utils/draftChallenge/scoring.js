// src/utils/draftChallenge/scoring.js
//
// The Daily Draft's two scores (user, 2026-12-18: "every user a raw score
// and then a 'social' score that will set as more users complete their
// drafts"). Pure — no sim engine — so scripts/buildDraftChallenges.mjs
// runs the same code. Both are first versions, meant to be tuned.
//
// RAW (0–1000, final the moment the draft ends): the sim's own grade for
//   the class (engine teamHaul score: value for the slot + needs met),
//   mapped onto 0–1000, less RULE_PENALTY a broken-rule pick and
//   MISS_PENALTY a missed requirement ("a QB in Round 1").
// SOCIAL (0–100, settles as entries come in): how your class looks to the
//   crowd that played the same challenge. Each pick earns
//     endorsement — the share of entrants who also drafted that player, and
//     crowd value  — how much later you got him than the crowd's usual slot
//   weighted by round; your total is ranked against every entrant's
//   (a percentile). Shown as provisional until SOCIAL_MIN entries.
import { brokenRules, missedRequirements } from "./challenges.js";

export const RAW_MAX = 1000;
export const RULE_PENALTY = 120;
export const MISS_PENALTY = 200;
export const SOCIAL_MIN = 25;
// teamHaul scores run about -3 (F-) to +1.5 (A+ and up): the scale's ends.
const SCORE_FLOOR = -3;
const SCORE_SPAN = 4.5;

// hauls: engine teamHaul() for each of the user's teams; challenge: the
// day's doc. → { raw, letter, parts: { grade, penalty }, broken: n }
export function rawScore(hauls, challenge) {
  const rows = hauls.flatMap((h) => h.rows);
  if (!rows.length) return { raw: 0, letter: "—", parts: { grade: 0, penalty: 0 }, broken: 0, missed: [] };
  // The grade over every team's picks, weighted by how many each made.
  const score = hauls.reduce((t, h) => t + h.score * h.rows.length, 0) / rows.length;
  const grade = Math.round(Math.max(0, Math.min(1, (score - SCORE_FLOOR) / SCORE_SPAN)) * RAW_MAX);
  const broken = hauls.reduce((n, h) => n + brokenRules(h.rows.map((r) => r.prospect), challenge.rules || []).length, 0);
  // Requirements are per team: each of the user's teams has to meet them.
  const missed = hauls.flatMap((h) => missedRequirements(h.rows.map((r) => ({ prospect: r.prospect, round: r.pick?.round ?? 1 })), challenge.rules || []));
  const penalty = broken * RULE_PENALTY + missed.length * MISS_PENALTY;
  return { raw: Math.max(0, grade - penalty), letter: hauls.length === 1 ? hauls[0].letter : null, parts: { grade, penalty }, broken, missed };
}

// An entry's picks as stored: [{ id, overall, round, team }].
const ROUND_WEIGHT = [3, 2.2, 1.6, 1.2, 1, 1, 1];
const weightOf = (round) => ROUND_WEIGHT[Math.min(Math.max(round, 1), ROUND_WEIGHT.length) - 1];
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

// entries: [{ id, picks }] → { [entry id]: { social (0–100), points, rank } }
// plus { n, settled }. Every entry is scored against the whole crowd —
// itself included, which matters little once there are a few dozen.
export function socialScores(entries) {
  const n = entries.length;
  const took = {}; // player id → [overall, …] across entrants
  entries.forEach((e) => (e.picks || []).forEach((p) => { (took[p.id] = took[p.id] || []).push(p.overall); }));
  const crowd = Object.fromEntries(Object.entries(took).map(([id, slots]) => [id, { share: slots.length / n, slot: median(slots) }]));
  const points = entries.map((e) => {
    let total = 0;
    let weights = 0;
    (e.picks || []).forEach((p) => {
      const c = crowd[p.id];
      const w = weightOf(p.round);
      // Lasting to you later than the crowd took him (+), or reaching (−); ±1 at 16 picks.
      const value = c && c.share * n >= 3 ? Math.max(-1, Math.min(1, (p.overall - c.slot) / 16)) : 0;
      total += w * (0.6 * (c?.share || 0) + 0.4 * (value + 1) / 2);
      weights += w;
    });
    return { id: e.id, points: weights ? total / weights : 0 };
  });
  const sorted = points.map((p) => p.points).sort((a, b) => a - b);
  const out = {};
  points.forEach((p) => {
    const below = sorted.filter((x) => x < p.points).length;
    const ties = sorted.filter((x) => x === p.points).length;
    out[p.id] = {
      social: n > 1 ? Math.round(((below + (ties - 1) / 2) / (n - 1)) * 100) : 50,
      points: Math.round(p.points * 1000) / 1000,
      rank: n - below - ties + 1,
    };
  });
  return { scores: out, n, settled: n >= SOCIAL_MIN };
}
