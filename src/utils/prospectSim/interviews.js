// src/utils/prospectSim/interviews.js — interview questions (Prospect Sim).
//
// Combine formal interviews, top-30 visits and draft-night calls all draw
// from here. Tweak freely. Each question:
//   id, where: ["combine", "visit", "call"], tags (storyline tags that
//   bring it up more), q (the question; {team} {last} {pos} fill in),
//   answers: [{ text, fit }] — fit by what the team values:
//     fit.honest / fit.confident / fit.team / fit.football: −2…+2
//   A team's "wants" (teamWants) weights those, so the same answer can win
//   one room and lose another.
import { makeRng } from "./core.js";

export const QUESTIONS = [
  { id: "weakness", where: ["combine", "visit"], q: "What's the worst thing on your tape?",
    answers: [
      { text: "My hand usage disappears late in games. I've been fixing it all spring.", fit: { honest: 2, football: 1 } },
      { text: "Honestly? I don't think there is one.", fit: { confident: 2, honest: -2 } },
      { text: "Whatever my coaches tell me to fix, I fix.", fit: { team: 1 } },
    ] },
  { id: "why-us", where: ["visit", "call"], q: "Why should {team} spend a pick on you?",
    answers: [
      { text: "You need a {pos}. I'll start by Week 1.", fit: { confident: 2, football: 1 } },
      { text: "I'll do whatever you ask — special teams, scout team, anything.", fit: { team: 2 } },
      { text: "Because I've watched your film. Here's where I fit.", fit: { football: 2, honest: 1 } },
    ] },
  { id: "whiteboard", where: ["combine", "visit"], q: "Get up to the board. Draw your favorite play and tell us everyone's job.",
    answers: [
      { text: "Draw all 11, with the adjustments.", fit: { football: 2 } },
      { text: "Draw your part and admit you'd need to learn the rest.", fit: { honest: 2, football: -1 } },
      { text: "Joke about your handwriting, then nail it.", fit: { confident: 1, team: 1 } },
    ] },
  { id: "off-field", where: ["combine", "visit", "call"], tags: ["character"], q: "We heard some things about your off-field stuff. Talk to us.",
    answers: [
      { text: "Tell them everything before they ask the follow-up.", fit: { honest: 2 } },
      { text: "That's not who I am anymore.", fit: { confident: 1, honest: -1 } },
      { text: "Point them to your coaches and let them vouch.", fit: { team: 1 } },
    ] },
  { id: "injury", where: ["combine", "visit", "call"], tags: ["medical"], q: "How's the knee? Really.",
    answers: [
      { text: "100%. Put me through anything.", fit: { confident: 2, honest: -1 } },
      { text: "It's 95% and I know exactly where the last 5% comes from.", fit: { honest: 2, football: 1 } },
      { text: "Ask your doctors — they've seen it more than I have.", fit: { team: 1 } },
    ] },
  { id: "level", where: ["combine", "visit", "call"], tags: ["sleeper"], q: "You never played anybody. Why would that translate?",
    answers: [
      { text: "Turn on the bowl game. I played up.", fit: { confident: 2, football: 1 } },
      { text: "Fair. That's why I'm working twice as hard.", fit: { honest: 2 } },
      { text: "The guys I played will be at your camp too.", fit: { confident: 1, team: -1 } },
    ] },
  { id: "raw", where: ["visit", "call"], tags: ["raw"], q: "You're a project. Are you okay sitting a year?",
    answers: [
      { text: "Whatever it takes. I'll be ready when you need me.", fit: { team: 2 } },
      { text: "I won't need a year.", fit: { confident: 2, honest: -1 } },
      { text: "Yes — and here's what I'd work on first.", fit: { football: 2, honest: 1 } },
    ] },
  { id: "pressure", where: ["visit", "call"], tags: ["hype"], q: "Everybody's had you as a first-rounder for years. What happens when it gets hard?",
    answers: [
      { text: "It's been hard. Nobody saw that part.", fit: { honest: 2 } },
      { text: "I've never been scared of a spotlight.", fit: { confident: 2 } },
      { text: "I lean on the guys next to me.", fit: { team: 2 } },
    ] },
  { id: "last-call", where: ["call"], q: "We're on the clock. One question: are you ready to be a {team} today?",
    answers: [
      { text: "I've been ready. Make the call.", fit: { confident: 2 } },
      { text: "Yes sir. Whatever you need.", fit: { team: 2 } },
      { text: "Can I ask where you see me playing first?", fit: { football: 1, honest: 1, confident: -1 } },
    ] },
  { id: "film-room", where: ["combine", "visit"], q: "We're going to put on your worst game. Walk us through it.",
    answers: [
      { text: "Point out every mistake before they can.", fit: { honest: 2, football: 1 } },
      { text: "Explain what the scheme asked of you that day.", fit: { football: 2, honest: -1 } },
      { text: "\"I've watched it more than you. It won't happen again.\"", fit: { confident: 2 } },
    ] },
  { id: "teammate-trouble", where: ["combine", "visit"], q: "Tell us about a teammate you didn't get along with.",
    answers: [
      { text: "Name the situation and how you fixed it.", fit: { honest: 2, team: 1 } },
      { text: "\"I get along with everybody.\"", fit: { team: 1, honest: -1 } },
      { text: "\"We didn't have to like each other. We had to win.\"", fit: { confident: 1, football: 1 } },
    ] },
  { id: "money", where: ["combine", "visit", "call"], q: "First check clears. What's the first thing you buy?",
    answers: [
      { text: "Something for my mom.", fit: { team: 1, honest: 1 } },
      { text: "Nothing. It goes to a financial planner.", fit: { football: 1, honest: 1 } },
      { text: "A car. I've earned it.", fit: { confident: 2, team: -1 } },
    ] },
  { id: "position-switch", where: ["visit", "call"], q: "We might move you around. Would you play somewhere other than {pos}?",
    answers: [
      { text: "Wherever gets me on the field.", fit: { team: 2 } },
      { text: "I'm a {pos}. That's where I'm best.", fit: { confident: 2, team: -1 } },
      { text: "Show me the plan and I'll learn it.", fit: { football: 2 } },
    ] },
  { id: "coach-says", where: ["combine", "visit"], q: "What would your college coach say is your biggest flaw?",
    answers: [
      { text: "\"I hold onto mistakes too long.\" — and what you do about it.", fit: { honest: 2, football: 1 } },
      { text: "\"He'd say I work too hard.\"", fit: { confident: 1, honest: -2 } },
      { text: "\"Call him. He'll tell you the truth.\"", fit: { team: 1, honest: 1 } },
    ] },
  { id: "rookie-year", where: ["visit", "call"], q: "What does a successful rookie year look like for you?",
    answers: [
      { text: "Starting by midseason.", fit: { confident: 2 } },
      { text: "Earning the trust of the vets in the room.", fit: { team: 2 } },
      { text: "Knowing the whole playbook, not just my part.", fit: { football: 2 } },
    ] },
  { id: "quick-math", where: ["combine"], q: "Quick: a train leaves Chicago at 60 mph… (the scouts are watching you, not the answer)",
    answers: [
      { text: "Work it out loud, calmly.", fit: { football: 1, honest: 1 } },
      { text: "\"Is this going to be on the test?\"", fit: { confident: 1, team: -1 } },
      { text: "Laugh, then ask a clarifying question.", fit: { team: 1, honest: 1 } },
    ] },
  { id: "who-else", where: ["visit"], q: "Who else have you visited? Be honest.",
    answers: [
      { text: "Tell them, straight up.", fit: { honest: 2 } },
      { text: "\"I'm here now. This is where I want to be.\"", fit: { team: 2, honest: -1 } },
      { text: "\"Respectfully, that's between me and them.\"", fit: { confident: 2 } },
    ] },
  { id: "leader", where: ["combine", "visit"], q: "Are you a leader, or do you lead by example?",
    answers: [
      { text: "\"I'm loud when it matters.\"", fit: { confident: 2 } },
      { text: "\"Rookies lead by example. I'll earn the right to talk.\"", fit: { team: 2, honest: 1 } },
      { text: "Tell a story from the locker room.", fit: { honest: 1, football: 1 } },
    ] },
  { id: "draft-day", where: ["call"], q: "If we take you, you're on a plane tomorrow morning. Anything we should know first?",
    answers: [
      { text: "\"Nothing. I'm packed.\"", fit: { confident: 2 } },
      { text: "Mention a small thing before they find it.", fit: { honest: 2 } },
      { text: "\"Just tell me who to call first.\"", fit: { team: 2 } },
    ] },
  { id: "gm-gut", where: ["call"], q: "This is the GM. My scouts are split on you. Give me one reason.",
    answers: [
      { text: "\"Turn on any fourth quarter.\"", fit: { football: 2, confident: 1 } },
      { text: "\"I won't be a guy you have to worry about.\"", fit: { team: 2 } },
      { text: "\"I'm the best player left at my spot.\"", fit: { confident: 2, honest: -1 } },
    ] },
];

// What each team's front office values, from the team abbreviation (seeded
// — the same team wants the same things in a run). { honest, confident, team, football }
export function teamWants(team, seed) {
  const rng = makeRng(seed + [...team].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const w = { honest: rng.range(0.4, 1.4), confident: rng.range(0.2, 1.3), team: rng.range(0.4, 1.4), football: rng.range(0.5, 1.5) };
  return w;
}
// One answer's score for a team: −1…+1-ish (then × interview weight).
export function answerScore(answer, wants) {
  const fit = answer.fit || {};
  const s = Object.entries(fit).reduce((t, [k, v]) => t + v * (wants[k] ?? 1), 0);
  return Math.max(-1.5, Math.min(1.5, s / 3));
}

// The questions for one interview: n of them for this setting, storyline
// questions likelier. Seeded by `salt` (a team, a step).
export function questionsFor(run, where, n = 2, salt = "") {
  const rng = makeRng(run.seed + [...`${where}${salt}`].reduce((a, c) => a * 33 + c.charCodeAt(0), 5));
  const tags = run.storylineTags || [];
  // Never the same question twice in a run (any team, any room) — unless
  // the bank for this room has run dry, then never twice from one team.
  const ints = run.results?.interviews || [];
  const askedAll = new Set(ints.map((i) => i.q));
  const askedHere = new Set(ints.filter((i) => i.team === salt).map((i) => i.q));
  let pool = QUESTIONS.filter((q) => q.where.includes(where) && !askedAll.has(q.id));
  if (pool.length < n) pool = QUESTIONS.filter((q) => q.where.includes(where) && !askedHere.has(q.id));
  const out = [];
  while (out.length < n && pool.length) {
    const q = rng.weighted(pool, (x) => ((x.tags || []).some((t) => tags.includes(t)) ? 4 : (x.tags?.length ? 0.15 : 1)));
    out.push(q);
    pool = pool.filter((x) => x !== q);
  }
  return out;
}

export function fillQuestion(text, { team = "the team", last = "", pos = "" } = {}) {
  return text.replace(/\{team\}/g, team).replace(/\{last\}/g, last).replace(/\{pos\}/g, pos);
}
