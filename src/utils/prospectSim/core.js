// src/utils/prospectSim/core.js — Prospect Sim (working name, user 2026-12-18)
//
// Roles reversed: the user IS the prospect. A ~10-minute run — create a
// player, draft his build, offseason training, combine testing (+ an
// interview), top-30 visits (pick up to 5 teams, interviews there too),
// pro day (on-field drills), then a ~2-minute draft night on the Draft Sim
// engine where he's dropped into the REAL 2027 class (nothing else in the
// class changes) and teams with a real need at his position decide.
// Draft Stock is always public: a rank on the 2027 board and the projected
// range it means ("Round 2 · Picks 38–52").
//
// This file: the seeded rng, positions, storylines, the run state and the
// stock. Content that's meant to be tweaked lives in its own files:
//   events.js      the event deck (storyline-weighted moments)
//   interviews.js  interview questions and answers
//   desk.js        the desk's messages and the agent's lines
//   drills.js      combine tests and pro day drills
//   draft.js       draft night on the Draft Sim engine
import { withFrame, armHand, heightText, inchesText } from "./measurables.js";
import { STARTER_MEAN, starterMean, overall, POSITION_ATTRS, ATTR_LABELS, ATTR_SHORT } from "../../sim/dynasty/attributes.js";

// ── Seeded randomness: everything in a run comes from its seed (shareable;
// a Daily Draft "Prospect Day" is a fixed seed).
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    range: (lo, hi) => lo + next() * (hi - lo),
    int: (lo, hi) => Math.floor(lo + next() * (hi - lo + 1)),
    weighted: (items, w) => {
      const total = items.reduce((t, x) => t + w(x), 0);
      let r = next() * total;
      for (const x of items) { r -= w(x); if (r <= 0) return x; }
      return items[items.length - 1];
    },
  };
}
export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

// ── Positions: the roster positions a player can be (the 2D sim's ratings,
// sim/dynasty/attributes.js) and what they are on the Draft Sim board.
// group: which drill family he does at the pro day.
export const POSITIONS = {
  QB: { label: "Quarterback", sim: "QB", need: "QB", group: "qb", height: [73, 78], weight: [205, 240] },
  RB: { label: "Running Back", sim: "RB", need: "RB", group: "skill", height: [68, 73], weight: [190, 230] },
  WR: { label: "Wide Receiver", sim: "WR", need: "WR", group: "skill", height: [69, 77], weight: [170, 225] },
  TE: { label: "Tight End", sim: "TE", need: "TE", group: "skill", height: [75, 79], weight: [235, 265] },
  OT: { label: "Offensive Tackle", sim: "OL", sub: "OT", need: "OT", group: "trenches", height: [76, 80], weight: [300, 340] },
  OG: { label: "Guard", sim: "OL", sub: "G", need: "G", group: "trenches", height: [74, 78], weight: [305, 335] },
  C: { label: "Center", sim: "OL", sub: "C", need: "C", group: "trenches", height: [73, 77], weight: [295, 320] },
  EDGE: { label: "Edge Rusher", sim: "EDGE", need: "EDGE", group: "trenches", height: [74, 79], weight: [240, 275] },
  DL: { label: "Defensive Tackle", sim: "DL", need: "IDL", group: "trenches", height: [73, 78], weight: [290, 330] },
  LB: { label: "Linebacker", sim: "LB", need: "LB", group: "back7", height: [72, 76], weight: [225, 250] },
  CB: { label: "Cornerback", sim: "DB", sub: "CB", need: "CB", group: "back7", height: [69, 74], weight: [180, 205] },
  S: { label: "Safety", sim: "DB", sub: "S", need: "S", group: "back7", height: [70, 74], weight: [195, 215] },
};
export { ATTR_LABELS, ATTR_SHORT };
export const ATHLETIC = ["explosiveness", "longSpeed", "cod", "saq", "strength"];

// ── Storylines: one a run, the backbone (user, 2026-12-18). Numbers to tune:
//   start      the stock rank range he starts at (a 2027 board spot)
//   points     build points to spend on the build draft
//   athletic / skill  added to the starter mean for his base ratings
//   weights    how much each step moves his stock (1 = normal) — a raw
//              athlete's on-field work counts more
//   schools    "fbs" (any) or "small" (the small-school list)
export const STORYLINES = {
  blueChip: {
    label: "Blue-Chip Pressure", pitch: "Everybody's had you in the first round since you were 17. Now you have to stay there.",
    start: [8, 26], points: 10, athletic: 4, skill: 4, weights: { training: 0.8, testing: 0.9, field: 0.9, interviews: 1.1 }, schools: "fbs", tags: ["hype"],
  },
  steady: {
    label: "Steady Starter", pitch: "Three years as a starter, nothing flashy, nothing wrong. Give them a reason to call your name early.",
    start: [45, 90], points: 12, athletic: 0, skill: 2, weights: { training: 1, testing: 1, field: 1, interviews: 1 }, schools: "fbs", tags: [],
  },
  rawAthlete: {
    label: "Raw Athlete", pitch: "The tools jump off the screen. The tape doesn't — yet. Your on-field work is everything.",
    start: [70, 130], points: 14, athletic: 7, skill: -8, weights: { training: 1.2, testing: 1.2, field: 1.6, interviews: 0.9 }, schools: "fbs", tags: ["raw"],
  },
  smallSchool: {
    label: "Small School Jump", pitch: "You dominated a level most scouts don't watch. Prove it translates.",
    start: [110, 180], points: 14, athletic: 2, skill: 0, weights: { training: 1, testing: 1.3, field: 1.4, interviews: 1 }, schools: "small", tags: ["sleeper"],
  },
  injuryComeback: {
    label: "Injury Comeback", pitch: "Before the injury you were a first-rounder. Teams need to see you're all the way back.",
    start: [60, 120], points: 11, athletic: 1, skill: 4, weights: { training: 1.2, testing: 1.3, field: 1.1, interviews: 1 }, schools: "fbs", tags: ["medical"],
  },
  characterQuestions: {
    label: "Character Questions", pitch: "The talent's real. So are the stories. Every room you walk into is a job interview.",
    start: [40, 100], points: 12, athletic: 3, skill: 3, weights: { training: 1, testing: 0.9, field: 1, interviews: 2 }, schools: "fbs", tags: ["character"],
  },
};

// Small-school programs for Small School Jump (any can be typed too).
export const SMALL_SCHOOLS = [
  "North Dakota State", "South Dakota State", "Montana", "Montana State", "Sacramento State", "Jackson State", "Southern Illinois",
  "Illinois State", "Villanova", "Furman", "Idaho", "UC Davis", "Incarnate Word", "Eastern Washington", "Lehigh", "Tennessee State",
  "Grambling", "William & Mary", "Northern Iowa", "Youngstown State",
];

// ── The run. Steps in order; each UI step reads and returns a run.
export const STEPS = ["create", "build", "training", "allStar", "combine", "visits", "proDay", "draft", "results"];
export const BOARD_SIZE = 260; // past this he's a UDFA projection

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// A new run: { seed, step, player, storyline, ratings, stock, log, desk, … }.
// player: { first, last, pos, school, hometown, height, weight }.
export function newRun({ seed = newSeed(), player, storyline = null }) {
  const rng = makeRng(seed);
  const story = storyline && STORYLINES[storyline] ? storyline : rng.pick(Object.keys(STORYLINES));
  const st = STORYLINES[story];
  const pos = player.pos;
  const ratings = baseRatings(pos, st, rng);
  const rank = Math.round(rng.range(st.start[0], st.start[1]));
  return {
    v: 1, seed, step: "build", storyline: story, player: withFrame(player, makeRng(seed + 4421)), ratings,
    storylineTags: st.tags, weights: st.weights,
    points: st.points,
    hidden: { ceiling: rng.range(-3, 6) }, // revealed a little by testing
    stock: { rank, start: rank, history: [{ rank, why: "Your starting stock", step: "create" }] },
    interest: {}, // team → 0–100, from interviews, visits, events (draft.js)
    visits: [], results: { training: [], combine: {}, proDay: [], interviews: [] },
    events: [], desk: [], flags: {},
    draft: null,
  };
}

// His base ratings: the position's starter mean, shifted by the storyline,
// a little seeded noise each.
function baseRatings(pos, st, rng) {
  const out = {};
  POSITION_ATTRS[pos].forEach((k) => {
    const shift = ATHLETIC.includes(k) || k === "instincts" ? st.athletic : st.skill;
    out[k] = clamp(Math.round(starterMean(pos, k) - 8 + shift + rng.range(-4, 4)), 35, 95);
  });
  return out;
}
export const ovrOf = (run) => overall(run.player.pos, run.ratings);

// ── Stock. rank: his spot on the 2027 board (lower is better); the range is
// where he'd go. moveStock nudges it by "spots" (positive = up the board),
// scaled down near the top (moving from 10 to 5 is harder than 100 to 95).
export function moveStock(run, spots, why, step = run.step) {
  const r = run.stock.rank;
  const scale = r < 32 ? 0.45 : r < 64 ? 0.7 : 1;
  const next = clamp(Math.round(r - spots * scale), 1, BOARD_SIZE + 40);
  if (next === r) return run;
  return { ...run, stock: { ...run.stock, rank: next, history: [...run.stock.history, { rank: next, why, step, delta: r - next }] } };
}
// The board rank as a projection: { label, lo, hi, round }.
export function projection(rank) {
  if (rank > BOARD_SIZE) return { label: "Undrafted projection", lo: null, hi: null, round: null };
  const spread = Math.max(3, Math.round(rank * 0.18));
  const lo = Math.max(1, rank - spread);
  const hi = Math.min(BOARD_SIZE, rank + spread);
  const round = roundOf(rank);
  return { label: `Round ${round} · Picks ${lo}–${hi}`, lo, hi, round };
}
// Roughly 32 a round (comp picks pad the later ones).
export const roundOf = (overallPick) => (overallPick <= 32 ? 1 : overallPick <= 64 ? 2 : overallPick <= 100 ? 3 : overallPick <= 138 ? 4 : overallPick <= 176 ? 5 : overallPick <= 216 ? 6 : 7);

// ── The build draft: BUILD_ROUNDS rounds of "pick one of three", and
// every pick is a ROLL (user, 2026-12-19): you choose the trait, the dice
// choose how much — more or less than the round's average. The rounds are
// tiered: the first's average is the biggest, each after it smaller. One
// card in a round can be his FRAME (height / weight). Tune here:
//   ROUND_BUMP   the average rating points a pick adds, round by round
//   ROLL_SPREAD  how far a roll can land from the average (0.6 = ±60%)
//   BODY_CARDS   the frame cards, by round
export const BUILD_ROUNDS = 5;
export const ROUND_BUMP = [10, 8, 6, 4, 3];
export const ROLL_SPREAD = 0.6;
export const BODY_CARDS = [
  [{ inches: 2, lbs: 10, attrs: { strength: 2 }, label: "Grow into a bigger frame", sub: "+2\" height · +10 lbs · Strength" }],
  [{ inches: 1, lbs: 6, attrs: {}, label: "An extra inch", sub: "+1\" height · +6 lbs" }, { inches: 0, lbs: 12, attrs: { strength: 3, longSpeed: -1 }, label: "Add 12 pounds", sub: "+12 lbs · Strength, a little Long Speed lost" }],
  [{ inches: 0, lbs: -8, attrs: { longSpeed: 2, saq: 1 }, label: "Lean out", sub: "−8 lbs · Long Speed · Short-Area Quickness" }, { inches: 0, lbs: 8, attrs: { strength: 2 }, label: "Add 8 pounds", sub: "+8 lbs · Strength" }],
  [{ inches: 0, lbs: 4, attrs: { strength: 1 }, label: "Bulk up a little", sub: "+4 lbs · Strength" }],
  [{ inches: 0, lbs: 4, attrs: { strength: 1 }, label: "Bulk up a little", sub: "+4 lbs · Strength" }],
];
// The roll's range for an average: [lo, hi].
export const rollRange = (avg) => [Math.max(1, Math.round(avg * (1 - ROLL_SPREAD))), Math.round(avg * (1 + ROLL_SPREAD))];
// → [{ id, kind: "attrs" | "body", attrs (the AVERAGE each), body?, label, sub }]
export function buildCards(run, round) {
  const rng = makeRng(run.seed + 101 * (round + 1));
  const attrs = POSITION_ATTRS[run.player.pos];
  const athletic = attrs.filter((k) => ATHLETIC.includes(k));
  const skill = attrs.filter((k) => !ATHLETIC.includes(k));
  const bump = ROUND_BUMP[round] ?? 2;
  // One body card somewhere in the first three rounds (round from the seed).
  const bodyRound = makeRng(run.seed + 77).int(0, 2);
  const cards = [0, 1, 2].map((i) => {
    const pool = i === 0 ? athletic : i === 1 ? skill : attrs;
    const a = rng.pick(pool);
    let b = rng.pick(attrs);
    if (b === a) b = rng.pick(attrs.filter((k) => k !== a));
    // The third card splits the roll over two ratings (a bit more in all).
    const out = i === 2 && b ? { [a]: (bump + 1) / 2, [b]: (bump + 1) / 2 } : { [a]: bump };
    return { id: `${round}-${i}`, kind: "attrs", attrs: out, label: Object.keys(out).map((k) => ATTR_LABELS[k]).join(" + ") };
  });
  if (round === bodyRound || (round === BUILD_ROUNDS - 1 && rng.next() < 0.4)) {
    const body = rng.pick(BODY_CARDS[round] || BODY_CARDS[BODY_CARDS.length - 1]);
    cards[2] = { id: `${round}-body`, kind: "body", attrs: body.attrs, body: { inches: body.inches, lbs: body.lbs }, label: body.label, sub: body.sub };
  }
  return cards;
}
// The dice: the card with its rolled amounts (seeded by the run, so a
// reload doesn't re-roll). Storylines with more build points roll a little
// higher. → { ...card, rolled: { attr: n }, luck (−1…+1 vs the average) }
export function rollCard(run, card, round) {
  const rng = makeRng(run.seed + 7919 * (round + 1) + card.id.length * 13 + (card.kind === "body" ? 5 : Number(card.id.split("-")[1]) || 0) * 211);
  const tilt = ((STORYLINES[run.storyline]?.points ?? 12) - 12) * 0.04;
  const luck = clamp(rng.range(-1, 1) + tilt, -1, 1);
  const rolled = {};
  Object.entries(card.attrs || {}).forEach(([k, avg]) => {
    if (avg <= 0) { rolled[k] = avg; return; }
    rolled[k] = Math.max(1, Math.round(avg * (1 + luck * ROLL_SPREAD + rng.range(-0.08, 0.08))));
  });
  return { ...card, rolled, luck };
}
export function applyCard(run, card) {
  if (!card) return run;
  const ratings = { ...run.ratings };
  Object.entries(card.rolled || card.attrs || {}).forEach(([k, v]) => { if (ratings[k] != null) ratings[k] = clamp(ratings[k] + Math.round(v), 35, 99); });
  let player = run.player;
  if (card.body) {
    const height = (player.height || 72) + (card.body.inches || 0);
    player = { ...player, height, weight: (player.weight || 200) + (card.body.lbs || 0), ...armHand(height, player.armZ, player.handZ) };
  }
  return { ...run, ratings, player };
}
// The build's done: his base stock from it.
export function finishBuild(run) {
  const ratings = { ...run.ratings };
  // Base stock from the finished build: an OVR above the position's 75 is worth spots.
  const ovr = overall(run.player.pos, ratings);
  let done = moveStock({ ...run, ratings, points: 0, step: "training" }, Math.round((ovr - 72) * 1.4), `Your build (${ovr} OVR)`, "build");
  // His frame: height against his position's typical range, arm length for that height.
  const p = run.player;
  const [lo, hi] = POSITIONS[p.pos].height;
  const frame = Math.round(((p.height || (lo + hi) / 2) - (lo + hi) / 2) * 1.2 + (p.armZ || 0) * 2);
  if (frame) done = moveStock(done, frame, `Your frame (${heightText(p.height)}, ${p.weight} lbs, ${inchesText(p.arm)} arms)`, "build");
  return done;
}

export function addRating(run, attrs) {
  const ratings = { ...run.ratings };
  Object.entries(attrs || {}).forEach(([k, v]) => { if (ratings[k] != null) ratings[k] = clamp(ratings[k] + v, 35, 99); });
  return { ...run, ratings };
}
export const setStep = (run, step) => ({ ...run, step });
export const STARTER = STARTER_MEAN;
