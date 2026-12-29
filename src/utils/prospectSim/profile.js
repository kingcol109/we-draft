// src/utils/prospectSim/profile.js — his We-Draft.com-style draft profile
// (Prospect Sim's Profile tab, user 2026-12-19): the grade badge,
// strengths and weaknesses from his ratings against an NFL starter at his
// position, and one generated user evaluation. The ratings show here and
// nowhere else.
import { makeRng, POSITIONS, ATHLETIC, ATTR_LABELS, STORYLINES, projection, ovrOf } from "./core.js";
import { starterMean } from "../../sim/dynasty/attributes.js";
import { gradeValue } from "./draft.js";
import { gradeLabel } from "../gradeScale.js";
import { statBits, trendOf } from "./stats.js";

// His ratings, split athletic / football, each with how far off a starter.
export function ratingRows(run) {
  const pos = run.player.pos;
  const rows = Object.entries(run.ratings).map(([k, v]) => ({ k, label: ATTR_LABELS[k] || k, v, vs: v - starterMean(pos, k) }));
  return {
    athletic: rows.filter((r) => ATHLETIC.includes(r.k)),
    football: rows.filter((r) => !ATHLETIC.includes(r.k)),
  };
}
// Top three over a starter, bottom three under (no overlap; a short list
// when he has few weaknesses).
export function strengthsWeaknesses(run) {
  const { athletic, football } = ratingRows(run);
  const all = [...athletic, ...football].sort((a, b) => b.vs - a.vs);
  const strengths = all.filter((r) => r.vs >= 1).slice(0, 3);
  const weaknesses = all.slice().reverse().filter((r) => r.vs < 0 && !strengths.includes(r)).slice(0, 3);
  return { strengths, weaknesses };
}
// His We-Draft.com round grade (the site's 1–10 scale) from his board spot.
export function roundGrade(run) {
  const value = gradeValue(run.stock.rank);
  return { value, label: gradeLabel(value) };
}

// ── One user's evaluation (seeded: the same user every run).
const USERS = ["FilmRoomFrank", "Tape_Dont_Lie", "DraftNerd42", "CoachK_Scouts", "AllDay_Grades", "SundayProjection", "Trench_Talk", "BigBoardBen", "ThirdAndLong", "HashMarkHank", "RedZoneRita", "ScoutingDept", "TwoDeepTim", "PlaybookPat"];
const praise = {
  explosiveness: ["explodes out of his stance", "the burst is real", "gets to top speed in a hurry"],
  longSpeed: ["has legit long speed", "can run away from people", "the speed shows up on every long play"],
  cod: ["changes direction without gearing down", "sinks his hips and goes", "smooth in and out of breaks"],
  saq: ["quick in a phone booth", "has the short-area quickness to win early", "the feet are always under him"],
  strength: ["plays strong", "wins with power at the point of attack", "isn't moved off his spot"],
  instincts: ["plays fast because he sees it fast", "the processing is ahead of his age", "always seems to be where the ball is"],
};
const concern = {
  explosiveness: ["the first step can be slow", "lacks a second gear off the line"],
  longSpeed: ["gets caught from behind", "long speed is a question"],
  cod: ["rounds his breaks", "stiff when he has to redirect"],
  saq: ["a little slow in tight spaces", "needs a step to get going"],
  strength: ["gets pushed around", "needs to add functional strength"],
  instincts: ["a beat late diagnosing", "still thinking instead of reacting"],
};
const pickOf = (rng, list) => list[Math.floor(rng.next() * list.length)];
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
export function userEvaluation(run) {
  const rng = makeRng(run.seed + 6007);
  const user = pickOf(rng, USERS);
  const p = run.player;
  const { strengths, weaknesses } = strengthsWeaknesses(run);
  const bits = statBits(run);
  const t = trendOf(run);
  // Users don't grade in lockstep: within a round of the board's grade.
  const g = roundGrade(run).value;
  const mine = Math.max(1, Math.min(10, g + (rng.next() < 0.35 ? -1 : rng.next() < 0.5 ? 1 : 0)));
  const s1 = strengths[0];
  const s2 = strengths[1];
  const w1 = weaknesses[0];
  const say = (r, bank) => (bank[r.k] ? pickOf(rng, bank[r.k]) : `${bank === praise ? "his" : "the"} ${lower(r.label)} ${bank === praise ? "is a weapon" : "needs work"}`);
  const parts = [];
  parts.push(pickOf(rng, [
    `Watched four ${p.school} games on ${p.last}.`,
    `Finally got to ${p.last}'s tape.`,
    `${p.last} is one of my favorite evaluations in this ${POSITIONS[p.pos].label.toLowerCase()} class.`,
  ]));
  if (bits[0]) parts.push(`${bits[0].text}${bits[1] ? ` and ${bits[1].text}` : ""} last season, and it's not empty production.`);
  if (s1) parts.push(`He ${say(s1, praise)}${s2 ? ` and ${say(s2, praise)}` : ""}.`);
  if (w1) parts.push(`My concern: ${say(w1, concern)}.`);
  if (t.dir === "up" && t.streak >= 2) parts.push("The board's catching up to him — I'm not surprised he's rising.");
  else if (t.dir === "down" && t.streak >= 2) parts.push("He's sliding on boards, but I think that's an overreaction.");
  parts.push(mine <= 3 ? "Day 1 talent. I'd be happy taking him in the first." : mine <= 5 ? "A Day 2 player who starts early in his career." : mine <= 7 ? "Good value on Day 3." : "A priority free agent at worst who sticks on a roster.");
  return { user, grade: gradeLabel(mine), value: mine, text: parts.join(" "), story: STORYLINES[run.storyline]?.label };
}

// Everything the tab shows in one place.
export function profileOf(run) {
  const pr = projection(run.stock.rank);
  return { grade: roundGrade(run), projection: pr, ovr: ovrOf(run), ratings: ratingRows(run), ...strengthsWeaknesses(run), stats: statBits(run), eval: userEvaluation(run) };
}
