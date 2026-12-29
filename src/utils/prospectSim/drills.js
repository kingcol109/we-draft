// src/utils/prospectSim/drills.js — training, the all-star game, combine
// testing and pro day drills (Prospect Sim).
//
// Every drill: his ratings + how well the user hit the mini game
// (`exec`, 0–1 from the timing meter; 0.5 = average) + a little seeded luck
// → a result, and the result vs. a starter at his position moves his
// stock. Tweak the numbers here.
import { makeRng, ATTR_LABELS, POSITIONS } from "./core.js";
import { starterMean } from "../../sim/dynasty/attributes.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const avgOf = (run, keys) => {
  const ks = keys.filter((k) => run.ratings[k] != null);
  return ks.length ? ks.reduce((t, k) => t + run.ratings[k], 0) / ks.length : 60;
};
const meanOf = (pos, keys) => keys.reduce((t, k) => t + starterMean(pos, k), 0) / Math.max(1, keys.length);

// ── Offseason training: pick TRAINING_PICKS of these. Each works on its
// attributes; the mini game decides +1 … +3 each.
export const TRAINING_PICKS = 2;
export const TRAINING = [
  { id: "speed", label: "Speed camp", blurb: "Sprint mechanics with a track coach.", attrs: ["longSpeed", "explosiveness"] },
  { id: "agility", label: "Agility work", blurb: "Cones, ladders, hips.", attrs: ["cod", "saq"] },
  { id: "weights", label: "Weight room", blurb: "Bench, squat, eat.", attrs: ["strength"] , big: true },
  { id: "film", label: "Film study", blurb: "Learn the NFL playbook early.", attrs: ["instincts"], skill: 1 },
  { id: "position", label: "Position coach", blurb: "Technique, technique, technique.", skill: 2 },
  { id: "rehab", label: "Rehab & recovery", blurb: "Get the body right first.", attrs: [], only: ["injuryComeback"], stock: 4 },
];
// The position skills a "skill" pick works on: his two lowest weighted ones.
export function skillAttrs(run, n) {
  const universal = ["explosiveness", "longSpeed", "cod", "saq", "strength", "instincts"];
  return Object.keys(run.ratings).filter((k) => !universal.includes(k))
    .sort((a, b) => run.ratings[a] - starterMean(run.player.pos, a) - (run.ratings[b] - starterMean(run.player.pos, b)))
    .slice(0, n);
}
export function trainingOptions(run) {
  return TRAINING.filter((t) => !t.only || t.only.includes(run.storyline));
}
// → { attrs: { key: +n }, stock, text }
export function trainResult(run, option, exec) {
  const rng = makeRng(run.seed + option.id.length * 131 + Math.round(exec * 1000));
  const keys = [...(option.attrs || []), ...(option.skill ? skillAttrs(run, option.skill) : [])];
  const gain = clamp(Math.round(1 + exec * 2 + rng.range(-0.4, 0.4) + (option.big ? 0.5 : 0)), 0, 4);
  const attrs = Object.fromEntries(keys.map((k) => [k, gain]));
  const weight = run.weights?.training ?? 1;
  const stock = Math.round((option.stock || 0) * weight + (exec > 0.85 ? 1 : 0));
  const text = keys.length ? keys.map((k) => `+${gain} ${ATTR_LABELS[k]}`).join(" · ") : "Feeling 100%";
  return { attrs, stock, text };
}

// ── The all-star game (Senior Bowl week). A few snaps: pick an approach,
// his ratings + luck decide it. A stand-in until the 2D sim plays it.
export const ALL_STAR_SNAPS = 3;
const SNAP_PLANS = {
  qb: [{ label: "Take the deep shot", keys: ["armStrength", "accDeep"], risk: 1.3 }, { label: "Move the chains", keys: ["accShort", "accMid", "instincts"], risk: 0.7 }, { label: "Escape and throw on the run", keys: ["throwOnRun", "saq"], risk: 1 }],
  skill: [{ label: "Win deep", keys: ["longSpeed", "routeDeep", "ballTracking"], risk: 1.3 }, { label: "Separate underneath", keys: ["routeShort", "cod", "hands"], risk: 0.7 }, { label: "Make one miss", keys: ["contactBalance", "saq", "explosiveness"], risk: 1 }],
  trenches: [{ label: "Power through him", keys: ["strength", "powerRush", "passBlockPower", "runBlock"], risk: 1 }, { label: "Win with your hands", keys: ["handUse", "passBlockFinesse"], risk: 0.8 }, { label: "Beat him off the snap", keys: ["explosiveness", "speedRush", "saq"], risk: 1.3 }],
  back7: [{ label: "Jump the route", keys: ["instincts", "ballTracking", "zone"], risk: 1.4 }, { label: "Stay in his hip", keys: ["man", "cod", "longSpeed"], risk: 0.8 }, { label: "Come downhill", keys: ["tackling", "angleTackling", "explosiveness"], risk: 1 }],
};
export function snapPlans(run) { return SNAP_PLANS[POSITIONS[run.player.pos].group]; }
// → { win: bool, big: bool, text, stock }
export function playSnap(run, plan, snapIndex) {
  const rng = makeRng(run.seed + 7001 * (snapIndex + 1) + plan.label.length);
  const keys = plan.keys.filter((k) => run.ratings[k] != null);
  const edge = (avgOf(run, keys) - meanOf(run.player.pos, keys)) / 10; // ~ −1…+2
  const roll = rng.range(-1, 1) * plan.risk + edge * 0.6;
  const win = roll > 0;
  const big = Math.abs(roll) > 0.9 * plan.risk;
  const weight = run.weights?.field ?? 1;
  const stock = Math.round((win ? 1 : -1) * (big ? 4 : 2) * plan.risk * weight);
  const text = win ? (big ? "Huge rep — the scouts' pens are moving." : "Clean win.") : (big ? "Lost that one badly. It'll be on every highlight." : "He got you that time.");
  return { win, big, text, stock };
}

// ── Combine: TESTING only (user, 2026-12-18 — on-field drills are at the
// pro day). base: an average starter's number (a starter-mean rating in the
// drill's attributes); keys: the ratings that drive it (weights); sd: one
// standard deviation of the result; best: the all-time best; better: lower or higher.
export const COMBINE_TESTS = [
  { id: "forty", label: "40-yard dash", unit: "s", keys: { longSpeed: 0.75, explosiveness: 0.25 }, sd: 0.1, better: "low", digits: 2, best: 4.21,
    base: { QB: 4.78, RB: 4.52, WR: 4.48, TE: 4.68, OT: 5.18, OG: 5.25, C: 5.2, EDGE: 4.65, DL: 4.98, LB: 4.62, CB: 4.46, S: 4.52 } },
  { id: "vertical", label: "Vertical jump", unit: "\"", keys: { explosiveness: 1 }, sd: 3.2, better: "high", digits: 1, best: 46,
    base: { QB: 31, RB: 35, WR: 36, TE: 33.5, OT: 28.5, OG: 28, C: 28.5, EDGE: 34, DL: 30, LB: 35, CB: 37, S: 36.5 } },
  { id: "broad", label: "Broad jump", unit: "\"", keys: { explosiveness: 0.7, strength: 0.3 }, sd: 6.5, better: "high", digits: 0, best: 147,
    base: { QB: 113, RB: 121, WR: 123, TE: 118, OT: 104, OG: 102, C: 103, EDGE: 119, DL: 108, LB: 119, CB: 124, S: 122 } },
  { id: "bench", label: "Bench press", unit: " reps", keys: { strength: 1 }, sd: 4.5, floor: 3, better: "high", digits: 0, best: 49,
    base: { QB: 16, RB: 19, WR: 14, TE: 20, OT: 25, OG: 27, C: 26, EDGE: 23, DL: 28, LB: 21, CB: 14, S: 16 } },
  { id: "cone", label: "3-cone drill", unit: "s", keys: { cod: 0.7, saq: 0.3 }, sd: 0.18, better: "low", digits: 2, best: 6.28,
    base: { QB: 7.1, RB: 7.0, WR: 6.95, TE: 7.15, OT: 7.75, OG: 7.8, C: 7.7, EDGE: 7.15, DL: 7.6, LB: 7.05, CB: 6.95, S: 6.95 } },
  { id: "shuttle", label: "Short shuttle", unit: "s", keys: { saq: 0.7, cod: 0.3 }, sd: 0.12, better: "low", digits: 2, best: 3.81,
    base: { QB: 4.3, RB: 4.25, WR: 4.2, TE: 4.35, OT: 4.7, OG: 4.75, C: 4.65, EDGE: 4.35, DL: 4.6, LB: 4.25, CB: 4.15, S: 4.2 } },
];
// How many rating points is one standard deviation of a combine result
// (ratings bunch near the top: a 99 long speed WR is ~2 SD over a starter).
export const RATING_SD = 4.5;
// The test's rating vs a starter's: weighted by its keys.
const testRating = (run, test) => {
  const ks = Object.entries(test.keys).filter(([k]) => run.ratings[k] != null);
  const w = ks.reduce((t, [, x]) => t + x, 0) || 1;
  const mine = ks.reduce((t, [k, x]) => t + run.ratings[k] * x, 0) / w;
  const mean = ks.reduce((t, [k, x]) => t + starterMean(run.player.pos, k) * x, 0) / w;
  return { mine: ks.length ? mine : 60, mean: ks.length ? mean : 60 };
};
export const testKeys = (test) => Object.keys(test.keys);
const zToValue = (test, pos, z) => {
  const dir = test.better === "low" ? -1 : 1;
  const v = test.base[pos] + dir * z * test.sd;
  return Math.max(test.floor ?? 0, dir < 0 ? Math.max(test.best, v) : Math.min(test.best, v));
};
const testResult = (run, test, value, z) => {
  const score = clamp(z, -2.5, 2.5);
  const stock = Math.round(score * 1.6 * (run.weights?.testing ?? 1));
  return { id: test.id, value, display: `${value.toFixed(test.digits)}${test.unit}`, score, z, stock };
};
// → { value, display, score (−2.5…+2.5 vs a starter), z, stock }. His
// ratings set where he lands; a great rep (exec 1) is worth ~+0.6 SD, a
// bad one −0.6; then a little luck. A 99 long speed WR with a great rep
// runs about 4.22.
export function runTest(run, test, exec) {
  const rng = makeRng(run.seed + test.id.length * 4441 + Math.round(exec * 997));
  const { mine, mean } = testRating(run, test);
  const z = clamp((mine - mean) / RATING_SD + (exec - 0.5) * 1.2 + rng.range(-0.2, 0.2), -3.2, 3);
  const value = zToValue(test, run.player.pos, z);
  return testResult(run, test, value, z);
}
// A test's MEASURED value (a minigame that produced its own number, like
// the bench's rep count) scored the same way.
export function runTestValue(run, test, measured) {
  const dir = test.better === "low" ? -1 : 1;
  const value = Math.max(test.floor ?? 0, measured);
  const z = ((value - test.base[run.player.pos]) / test.sd) * dir;
  return testResult(run, test, value, z);
}
export const testById = (id) => COMBINE_TESTS.find((t) => t.id === id);
// Ratings a great test reveals were underrated: a small boost to the attrs.
export function testBoost(test, result) {
  if (result.score < 1.4) return null;
  return Object.fromEntries(testKeys(test).map((k) => [k, 1]));
}

// ── Pro day: ON-FIELD drills for his position group. A raw athlete's field
// weight (storyline weights.field) makes these count most for him.
export const PRO_DAY = {
  qb: [
    { id: "script", label: "Scripted throws", keys: ["accShort", "accMid", "accDeep"] },
    { id: "deep", label: "Deep ball", keys: ["armStrength", "accDeep"] },
    { id: "rollout", label: "Rollouts", keys: ["throwOnRun", "saq"] },
  ],
  skill: [
    { id: "gauntlet", label: "The gauntlet", keys: ["hands", "ballTracking"] },
    { id: "routes", label: "Route tree", keys: ["routeShort", "routeMid", "routeDeep", "cod"] },
    { id: "contested", label: "Contested catches", keys: ["contestedCatch", "strength"] },
  ],
  trenches: [
    { id: "bags", label: "Bag work", keys: ["handUse", "saq"] },
    { id: "mirror", label: "Mirror drill", keys: ["passBlockFinesse", "speedRush", "cod"] },
    { id: "sled", label: "Sled / power", keys: ["strength", "powerRush", "passBlockPower", "runBlock"] },
  ],
  back7: [
    { id: "w-drill", label: "W drill", keys: ["cod", "saq", "man"] },
    { id: "ball", label: "Ball drills", keys: ["ballTracking", "instincts", "zone"] },
    { id: "tackle", label: "Tackling circuit", keys: ["tackling", "angleTackling"] },
  ],
};
export function proDayDrills(run) { return PRO_DAY[POSITIONS[run.player.pos].group]; }
const PRO_DAY_WORDS = [[1.3, "Elite"], [0.6, "Sharp"], [-0.2, "Solid"], [-0.9, "Shaky"], [-Infinity, "Rough"]];
// → { label (Elite…Rough), score, stock }
export function runDrill(run, drill, exec) {
  const rng = makeRng(run.seed + drill.id.length * 3331 + Math.round(exec * 991));
  const keys = drill.keys.filter((k) => run.ratings[k] != null);
  const eff = avgOf(run, keys) + (exec - 0.5) * 12 + rng.range(-3, 3);
  const score = clamp((eff - meanOf(run.player.pos, keys)) / 7, -2.5, 2.5);
  const weight = run.weights?.field ?? 1;
  return { id: drill.id, score, label: PRO_DAY_WORDS.find(([t]) => score >= t)[1], stock: Math.round(score * 1.5 * weight) };
}

// ── The meter mini game: a needle sweeps; tapping near the center is the
// best rep. pos 0–1 (where the needle stopped) → exec 0–1.
export const execFromMeter = (pos, sweet = 0.5) => clamp(1 - Math.abs(pos - sweet) * 2.2, 0, 1);
