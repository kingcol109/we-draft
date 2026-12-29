// src/utils/prospectSim/tests.js — the interview TEST (Prospect Sim).
//
// Interviews are part test, part gut (user, 2026-12-19): teams quiz him on
// himself and on them, multiple choice, from real data — and there are
// short mental-acuity tests. Gut questions (interviews.js QUESTIONS) have no
// one right answer; each front office values different things.
//
//   quiz   a fact with one right answer:
//            his school last season (cfbRosters stats): the leading passer,
//            rusher, receiver, tackler, pass rusher, ball hawk;
//            the team's draft history (draftHistory.json): the last player
//            at his position they drafted, the last one from his school,
//            last year's first pick; the combine asks about the last class.
//   match  memory: flip two, find the pairs (MATCH_PAIRS of them).
//   recall a play call on screen for a few seconds — which one was it?
//
// interviewPlan(run, { where, team, facts }) → the items for one room.
// facts: { roster: cfbRosters players (his school), history: draftHistory.json,
// nick: team → nickname }.
import { makeRng, POSITIONS } from "./core.js";
import { questionsFor } from "./interviews.js";

export const QUIZ_RIGHT = 1;
export const QUIZ_WRONG = -0.6;
export const MATCH_PAIRS = 6;
export const RECALL_MS = 3500;

const HIST_POS = { QB: "QB", RB: "RB", WR: "WR", TE: "TE", OT: "OL", OG: "OL", C: "OL", EDGE: "EDGE", DL: "DL", LB: "LB", CB: "DB", S: "DB" };
const POS_WORD = { QB: "quarterback", RB: "running back", WR: "receiver", TE: "tight end", OL: "offensive lineman", EDGE: "edge rusher", DL: "defensive lineman", LB: "linebacker", DB: "defensive back" };
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const fmt = (n) => Number(n).toLocaleString("en-US");

// Four choices — the answer and three others — in a seeded order.
function choicesOf(rng, right, others) {
  const pool = [...new Set(others.filter((o) => o && o !== right))];
  const picked = [];
  while (picked.length < 3 && pool.length) picked.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]);
  if (picked.length < 3) return null;
  const all = [right, ...picked];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return all.map((text) => ({ text, right: text === right }));
}

// His school last season: who led it in what. roster: cfbRosters players.
const LEADERS = [
  { id: "pass", cat: "passing", stat: "YDS", q: "Who was {school}'s starting quarterback last season?", line: (v) => `${fmt(v)} passing yards` },
  { id: "rush", cat: "rushing", stat: "YDS", q: "Who led {school} in rushing last season?", line: (v) => `${fmt(v)} rushing yards` },
  { id: "rec", cat: "receiving", stat: "YDS", q: "Who led {school} in receiving yards last season?", line: (v) => `${fmt(v)} receiving yards` },
  { id: "tkl", cat: "defensive", stat: "TOT", q: "Who led {school}'s defense in tackles last season?", line: (v) => `${fmt(v)} tackles` },
  { id: "sack", cat: "defensive", stat: "SACKS", q: "Who led {school} in sacks last season?", line: (v) => `${v} sacks` },
  { id: "int", cat: "interceptions", stat: "INT", q: "Who led {school} in interceptions last season?", line: (v) => `${v} interceptions` },
];
export function schoolQuiz(run, roster, rng) {
  if (!roster?.length) return [];
  const name = (p) => `${p.first || ""} ${p.last || ""}`.trim();
  const out = [];
  LEADERS.forEach((L) => {
    const rows = roster.filter((p) => num(p.s?.[L.cat]?.[L.stat]) > 0).sort((a, b) => num(b.s[L.cat][L.stat]) - num(a.s[L.cat][L.stat]));
    if (!rows.length || num(rows[0].s[L.cat][L.stat]) < (L.cat === "passing" ? 500 : L.stat === "INT" || L.stat === "SACKS" ? 2 : 150)) return;
    const top = rows[0];
    // Others who also put up numbers there first (it's a real test), then teammates.
    const others = [...rows.slice(1, 8).map(name), ...roster.map(name)];
    const answers = choicesOf(rng, name(top), others);
    if (!answers) return;
    out.push({ id: `quiz-${L.id}`, kind: "quiz", topic: "YOUR TEAM", q: L.q.replace("{school}", run.player.school), answers, why: `${name(top)} — ${L.line(top.s[L.cat][L.stat])}.` });
  });
  return out;
}

// draftHistory.json rows → { year, round, overall, team, pos, school, name }.
const histRows = (h) => (h?.picks || []).map(([year, round, overall, t, pos, s, name]) => ({ year, round, overall, team: h.teams[t], pos, school: h.schools[s], name }));

// The team's draft history (visits), or the last class (the combine).
export function historyQuiz(run, history, { team = null, nick = null } = {}, rng) {
  const rows = histRows(history);
  if (!rows.length) return [];
  const hpos = HIST_POS[POSITIONS[run.player.pos]?.sim || run.player.pos] || POSITIONS[run.player.pos]?.sim;
  const word = POS_WORD[hpos] || "player";
  const latest = Math.max(...rows.map((r) => r.year));
  const out = [];
  const near = (r, pool) => pool.filter((x) => x.name !== r.name && Math.abs(x.year - r.year) <= 3).map((x) => x.name);
  if (team) {
    const theirs = rows.filter((r) => r.team === team).sort((a, b) => b.year - a.year || b.overall - a.overall);
    const lastPos = theirs.find((r) => r.pos === hpos);
    if (lastPos) {
      const answers = choicesOf(rng, lastPos.name, near(lastPos, rows.filter((r) => r.pos === hpos && r.team !== team)));
      if (answers) out.push({ id: `quiz-lastpos-${team}`, kind: "quiz", topic: "OUR HISTORY", q: `Who was the last ${word} the ${nick} drafted?`, answers, why: `${lastPos.name} — ${lastPos.year}, round ${lastPos.round} (pick ${lastPos.overall}).` });
    }
    const lastSchool = theirs.find((r) => r.school === run.player.school);
    if (lastSchool) {
      const answers = choicesOf(rng, lastSchool.name, near(lastSchool, rows.filter((r) => r.school === run.player.school && r.team !== team).concat(rows.filter((r) => r.team === team && r.school !== run.player.school))));
      if (answers) out.push({ id: `quiz-lastschool-${team}`, kind: "quiz", topic: "OUR HISTORY", q: `Who's the last ${run.player.school} player the ${nick} drafted?`, answers, why: `${lastSchool.name} (${lastSchool.pos}) — ${lastSchool.year}, round ${lastSchool.round}.` });
    }
    const first = theirs.filter((r) => r.year === latest).sort((a, b) => a.overall - b.overall)[0];
    if (first) {
      const answers = choicesOf(rng, first.name, rows.filter((r) => r.year === latest && r.team !== team && r.round === first.round).map((r) => r.name));
      if (answers) out.push({ id: `quiz-first-${team}`, kind: "quiz", topic: "OUR HISTORY", q: `Who was the ${nick}' first pick in the ${latest} draft?`, answers, why: `${first.name} (${first.pos}) — round ${first.round}, pick ${first.overall}.` });
    }
  } else {
    const firstPos = rows.filter((r) => r.year === latest && r.pos === hpos).sort((a, b) => a.overall - b.overall)[0];
    if (firstPos) {
      const answers = choicesOf(rng, firstPos.name, rows.filter((r) => r.year === latest && r.pos === hpos && r.name !== firstPos.name).map((r) => r.name));
      if (answers) out.push({ id: "quiz-firstpos", kind: "quiz", topic: "THE LEAGUE", q: `Who was the first ${word} taken in the ${latest} NFL Draft?`, answers, why: `${firstPos.name} — pick ${firstPos.overall} to ${firstPos.team}.` });
    }
  }
  return out;
}

// Play calls for the recall test (by side of the ball).
const CALLS = {
  offense: ["Gun Trips Right 74 Y-Stick", "Gun Trey Left 62 Z-Spot", "Pistol Twins Right 38 Power", "Under Center Ace 19 Bootleg", "Gun Empty Right 92 Mesh", "Gun Bunch Left 76 Y-Cross", "I-Right 26 Lead Zap", "Gun Doubles 88 Dagger"],
  defense: ["Nickel Over Cover 3 Buzz", "Base Under Cover 1 Robber", "Dime Tite Cover 6 Hold", "Nickel Odd Fire Zone 3", "Bear Cover 0 Cross Dog", "Nickel Mint Quarters Cloud", "Base Over Cover 2 Invert", "Dime Sim Pressure Cover 3"],
};
// → { id, kind: "recall", call, answers }
export function recallTest(run, rng, salt = "") {
  const side = POSITIONS[run.player.pos]?.side === "defense" || ["EDGE", "DL", "LB", "CB", "S"].includes(run.player.pos) ? "defense" : "offense";
  const pool = CALLS[side];
  const call = pool[Math.floor(rng.next() * pool.length)];
  // Near misses: the same call with one piece changed, then other calls.
  const bits = call.split(" ");
  const tweak = (i, w) => bits.map((b, k) => (k === i ? w : b)).join(" ");
  const swaps = [tweak(bits.length - 1, side === "offense" ? "Slant" : "Sky"), tweak(1, bits[1] === "Right" ? "Left" : bits[1] === "Left" ? "Right" : "Trips"), ...pool.filter((c) => c !== call)];
  return { id: `recall-${salt}${call}`, kind: "recall", call, answers: choicesOf(rng, call, swaps) };
}
// The memory match: { id, kind: "match" } — the board is dealt by the screen.
export const matchTest = (salt = "") => ({ id: `match-${salt}`, kind: "match" });

// The mental tests are timed (user, 2026-12-19: "faster is better").
// The match: ms from the end of the peek to the last pair. Par is
// MATCH_PAR_MS a pair; every pair's worth of time past par costs.
export const MATCH_PAR_MS = 2200;
export function matchScore(ms, pairs = MATCH_PAIRS) {
  const par = pairs * MATCH_PAR_MS;
  return Math.max(-1, Math.min(1, 1 - (ms - par) / (pairs * 1600)));
}
// The recall: right AND fast. ms from the call disappearing to the answer.
export function recallScore(right, ms) {
  if (!right) return QUIZ_WRONG;
  return Math.max(0.35, Math.min(1.2, 1.3 - ms / 7000));
}

// The items for one room.
//   combine  YOUR TEAM quiz, a gut question, the matching test, THE LEAGUE quiz
//   visit    OUR HISTORY quizzes (the team, the team + his school), a gut
//            question, a timed test (play recall or memory match)
//   call     one gut question (draft night)
export function interviewPlan(run, { where, team = null, nick = null, facts = {} } = {}) {
  const rng = makeRng(run.seed + [...`${where}${team || ""}`].reduce((a, c) => a * 37 + c.charCodeAt(0), 11));
  const asked = new Set((run.results?.interviews || []).map((i) => i.q));
  const fresh = (list) => list.filter((q) => !asked.has(q.id));
  const pick = (list) => (list.length ? list[Math.floor(rng.next() * list.length)] : null);
  const school = fresh(schoolQuiz(run, facts.roster, rng));
  const gut = (n) => questionsFor(run, where, n, team || where).map((q) => ({ ...q, kind: "gut" }));
  const items = [];
  if (where === "combine") {
    const s = pick(school);
    if (s) items.push(s);
    items.push(...gut(1));
    items.push(matchTest("combine"));
    const h = pick(fresh(historyQuiz(run, facts.history, {}, rng)));
    if (h) items.push(h);
  } else if (where === "visit") {
    // The team's own history and its ties to his school (his college
    // quiz is the combine's — user, 2026-12-19), a gut question, a timed test.
    const hist = fresh(historyQuiz(run, facts.history, { team, nick }, rng));
    const h = pick(hist);
    if (h) items.push(h);
    items.push(...gut(1));
    const h2 = pick(hist.filter((q) => q !== h));
    if (h2) items.push(h2);
    items.push(rng.next() < 0.5 ? recallTest(run, rng, team || "") : matchTest(team || "visit"));
  } else items.push(...gut(1));
  return items.filter(Boolean);
}
