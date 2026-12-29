// src/utils/prospectSim/draft.js — teams and draft night (Prospect Sim).
//
// He's dropped into the REAL 2027 class: the board stays exactly as it is
// (no ranks renumbered, nobody moved) and he's slotted in at his stock rank.
// Teams that want him are teams with a real need at his position (their
// stored needs, the Draft Sim's). Draft night runs the Draft Sim engine
// with every team on CPU; his interest with each team moves where that
// team has him on its own board (state.teamBoards).
import { initSim, stepCpu, makePick, chooseCpuPick, currentPick } from "../draftSim/engine.js";
import { makeRng, POSITIONS, BOARD_SIZE, roundOf, projection } from "./core.js";

export const YOU_ID = "prospect-sim-you";

// How much each need label makes a team want his position (0 = not at all).
export const NEED_PULL = { "Upgrade Needed": 1, "Expiring Contract": 0.65, "Aging Talent": 0.6, "Upgrade Wanted": 0.5, "Depth Needed": 0.35, Set: 0, "Crowded Room": 0 };
const strengthOf = (labels = []) => Math.max(0, ...labels.map((l) => NEED_PULL[l] ?? 0));

// Teams with a real need at his position, best fit first:
// [{ team, labels, strength 0–1 }]. needs: data.needs (resolved).
export function needTeams(needs = {}, pos) {
  const key = POSITIONS[pos]?.need;
  return Object.entries(needs)
    .map(([team, n]) => ({ team, labels: n?.[key]?.labels || [], strength: strengthOf(n?.[key]?.labels) }))
    .filter((t) => t.strength > 0)
    .sort((a, b) => b.strength - a.strength || a.team.localeCompare(b.team));
}

// Starting interest (0–100) for every team: need teams 35–70 by strength,
// everyone else low. Seeded wobble so runs differ.
export function startInterest(run, needs) {
  const rng = makeRng(run.seed + 555);
  const out = {};
  Object.keys(needs || {}).forEach((team) => { out[team] = Math.round(8 + rng.range(0, 10)); });
  needTeams(needs, run.player.pos).forEach((t) => { out[t.team] = Math.round(35 + t.strength * 30 + rng.range(-6, 6)); });
  return out;
}
export const bumpInterest = (run, team, by) => ({ ...run, interest: { ...run.interest, [team]: Math.max(0, Math.min(100, (run.interest[team] ?? 20) + by)) } });
export function bumpAllInterested(run, by) {
  let r = run;
  Object.entries(run.interest).forEach(([team, v]) => { if (v >= 30) r = bumpInterest(r, team, by); });
  return r;
}

// Top-30 visit candidates: need teams, ranked by interest; the user picks
// up to VISIT_PICKS of the first VISIT_POOL.
export const VISIT_PICKS = 5;
export const VISIT_POOL = 10;
export function visitCandidates(run, needs) {
  return needTeams(needs, run.player.pos)
    .map((t) => ({ ...t, interest: run.interest[t.team] ?? 0 }))
    .sort((a, b) => b.interest - a.interest)
    .slice(0, VISIT_POOL);
}

// ── Draft night.
// A board rank → a grade on the site's 1–10 scale.
export function gradeValue(rank) {
  if (rank > BOARD_SIZE) return 10;
  if (rank <= 32) return 1 + Math.min(2, Math.floor((rank - 1) / 11));
  return roundOf(rank) + 2;
}
// His board entry, slotted just ahead of the player at his stock rank.
export function prospectEntry(run, logo = "") {
  const p = POSITIONS[run.player.pos];
  return {
    id: YOU_ID, First: run.player.first, Last: run.player.last, Position: p.sim, subPosition: p.sub || null,
    School: run.player.school, Slug: "", logo, logoDark: logo, cr: null, roles: [],
    height: run.player.height ?? null, weight: run.player.weight ?? null,
    // avg: his grade on the site's scale (utils/gradeScale: 1–3 the thirds
    // of round 1, then 4 = 2nd … 9 = 7th, 10 = UDFA) from where he's ranked
    // (engine withinValue drops the ungraded).
    avg: gradeValue(run.stock.rank), count: 1, strengths: [], weaknesses: [], fits: {}, bestFit: 0, stats: null,
    // A whole number, like everyone's (the Draft Sim's pick card shows it):
    // he goes just AHEAD of the player already at that rank (boardWithYou).
    rank: Math.min(run.stock.rank, BOARD_SIZE + 40), positionRank: null, you: true,
  };
}
// Where he sits on the real We-Draft.com 2027 board (data.board): his
// overall rank, his rank at the site's position (WR, OL, DB…) and the real
// players just above and below him. → null without the board.
export function boardSpot(run, board) {
  if (!board?.length) return null;
  const p = POSITIONS[run.player.pos];
  const at = Math.min(run.stock.rank, BOARD_SIZE + 40) - 0.5;
  const above = [...board].reverse().find((r) => r.rank < at) || null;
  const below = board.find((r) => r.rank > at) || null;
  const posRank = board.filter((r) => r.Position === p.sim && r.rank < at).length + 1;
  const name = (r) => (r ? { name: `${r.First} ${r.Last}`, pos: r.Position, school: r.School, rank: r.rank, slug: r.Slug || "" } : null);
  return { overall: Math.round(at + 0.5), pos: p.sim, posRank, above: name(above), below: name(below) };
}
export function boardWithYou(board, entry) {
  const i = board.findIndex((p) => p.rank >= entry.rank);
  const out = [...board];
  out.splice(i < 0 ? out.length : i, 0, entry);
  return out;
}

// How many board spots interest moves him on a team's own board: 50 is
// neutral; 100 ≈ a quarter of his rank (at least 8) earlier, 0 later.
export function interestSpots(rank, interest) {
  const span = Math.max(8, rank * 0.28);
  return ((interest - 50) / 50) * span;
}

// A draft-night state: the real order, the 2027 board with him in it, all
// CPU. data: loadSimData's. → engine state with draft.youId.
export function startDraftNight(run, data, { rounds = 7, logo = "" } = {}) {
  const entry = { ...prospectEntry(run, logo), positionRank: boardSpot(run, data.board)?.posRank || null };
  const board = boardWithYou(data.board, entry);
  const state = initSim({
    order: data.order, futureOrder: data.futureOrder || [], futureYear: data.futureYear || null,
    board, chart: data.chart, staff: data.staff, needs: data.needs, qbTeams: data.qbTeams, posRules: data.posRules,
    rounds, seed: run.seed, cpuTrades: "less", variance: "normal", fanPull: "off", userTeams: [],
  });
  const teamBoards = { ...state.teamBoards };
  Object.keys(teamBoards).forEach((team) => {
    const base = teamBoards[team][YOU_ID] ?? entry.rank;
    teamBoards[team] = { ...teamBoards[team], [YOU_ID]: Math.max(0.5, base - interestSpots(entry.rank, run.interest[team] ?? 15)) };
  });
  return { ...state, teamBoards };
}

// One pick on draft night. Peeks at the CPU's choice first: when a team is
// about to take him, it calls — { call: { team, pick } } and nothing is
// picked until answerCall. Otherwise the pick is made: { state, events }.
// A team that already called and passed doesn't call twice.
export function nextPick(state, passed = {}) {
  if (state.done) return { state, events: [] };
  const pick = currentPick(state);
  const choice = chooseCpuPick(state);
  if (choice?.prospect?.id === YOU_ID && !passed[pick.owner]) return { state, events: [], call: { team: pick.owner, pick } };
  return stepCpu(state);
}
// The team on the clock's final answer: take him, or (a bad answer) pass —
// he drops on their board and they pick someone else.
export function answerCall(state, take) {
  const pick = currentPick(state);
  if (take) return makePick(state, YOU_ID, state.seed);
  const teamBoards = { ...state.teamBoards, [pick.owner]: { ...state.teamBoards[pick.owner], [YOU_ID]: 9999 } };
  return stepCpu({ ...state, teamBoards });
}
// Where he went: { pick, round, inRound, team } or null (undrafted so far).
export function yourPick(state) {
  const p = state.picks.find((x) => x.selection === YOU_ID);
  return p ? { pick: p.overall, round: p.round, inRound: p.inRound, team: p.owner } : null;
}

// Random draft-night calls (flavor). Tweak freely: { id, from, text, weight }.
export const RANDOM_CALLS = [
  { id: "mom", from: "Mom", text: "\"Baby, whatever happens tonight, I'm proud of you.\"", weight: 1 },
  { id: "coach", from: "Your college coach", text: "\"Keep your phone charged. I've heard your name twice tonight.\"", weight: 1 },
  { id: "prank", from: "Unknown number", text: "\"This is the GM… just kidding. Good luck, man.\" Click.", weight: 0.6 },
  { id: "agent", from: "Your agent", text: "\"Three teams in the next 20 picks asked for your medicals again. Stay ready.\"", weight: 1 },
  { id: "teammate", from: "Your old teammate", text: "\"Bro I'm watching with the whole squad. We're losing our minds.\"", weight: 0.8 },
];
export function randomCall(seed, n) {
  const rng = makeRng(seed + 91 * (n + 1));
  return rng.weighted(RANDOM_CALLS, (c) => c.weight);
}

// ── Score: where he went (most of it), beating his starting projection,
// and the process (interviews, drills). → { total, parts }
export function slotPoints(pick) {
  if (!pick) return 0;
  return Math.round(700 * (1 - Math.log(pick) / Math.log(300)) + 100);
}
export function runScore(run, landed) {
  const slot = landed ? slotPoints(landed.pick) : 40;
  const start = run.stock.start;
  const beat = landed ? Math.max(-100, Math.min(200, Math.round((start - landed.pick) * 1.5))) : -50;
  const ints = run.results.interviews || [];
  const process = Math.round(Math.max(0, ints.reduce((t, i) => t + (i.score || 0), 0)) * 12);
  return { total: Math.max(0, slot + beat + process), parts: { slot, beat, process } };
}

// ── We-Draft.com mock drafts (user, 2026-12-19): one after the combine,
// one the week of the draft. Each is a full CPU run of the Draft Sim engine
// with him on the board (a different seed each, so mocks disagree a
// little), kept so the user can read it.
// → { id, title, wi, picks: [[overall, round, team, name, pos, school, you]], you: { pick, round, team } | null }
export const MOCKS = [
  { id: "mock1", title: "We-Draft.com Mock Draft 1.0", note: "Post-combine", salt: 811 },
  { id: "final", title: "We-Draft.com Final Mock Draft", note: "Draft week", salt: 977 },
];
export function runMock(run, data, mock, { rounds = 7 } = {}) {
  let state = startDraftNight({ ...run, seed: run.seed + mock.salt }, data, { rounds });
  let guard = 0;
  while (!state.done && guard++ < 400) state = stepCpu(state).state;
  const picks = state.picks.filter((p) => p.selection).map((p) => {
    const pl = state.byId[p.selection] || {};
    return [p.overall, p.round, p.owner, p.selection === YOU_ID ? `${run.player.first} ${run.player.last}` : `${pl.First || ""} ${pl.Last || ""}`.trim(), pl.Position || "", pl.School || "", p.selection === YOU_ID ? 1 : 0];
  });
  const mine = picks.find((p) => p[6]);
  return { id: mock.id, title: mock.title, note: mock.note, wi: run.wi, picks, you: mine ? { pick: mine[0], round: mine[1], team: mine[2] } : null };
}

// ── Draft-night intrigue: the agent's decision points. Each fires once, at
// most, when its moment comes (checked before every pick). Tune freely.
//   when(ctx)  ctx: { pick (the one on the clock), lo, hi (his projected
//              range), interest, teamsLeft (interested teams still to pick,
//              [{ team, next }]), fired }
//   text       the agent's line ({team} {n} {last} fill in)
//   choices    [{ label, result, move: { team?: spots, all?: spots } }] —
//              spots he moves up (+) those teams' boards tonight
export const DRAFT_DECISIONS = [
  { id: "promise", when: (c) => c.pick.overall === 1 && c.teamsLeft.some((t) => t.next < c.hi),
    pickTeam: (c) => c.teamsLeft.find((t) => t.next < c.hi)?.team,
    text: "Before it starts: the {team} told me if you're there at {n}, they're taking you. Want me to tell everybody else to back off?",
    choices: [
      { label: "Tell them to back off — I want the {team}", move: { team: 14, all: -6 }, result: "Marcus makes the calls. Some teams don't love being told." },
      { label: "Keep every door open", move: {}, result: "\"Smart. A promise on draft night is a rumor with a tie on.\"" },
    ] },
  { id: "tradeUp", when: (c) => c.pick.overall >= c.lo - 14 && c.pick.overall <= c.lo - 3 && c.teamsLeft.some((t) => t.next > c.hi + 6),
    pickTeam: (c) => c.teamsLeft.find((t) => t.next > c.hi + 6)?.team,
    text: "The {team} are trying to trade up for you. Their doctors want your full medical file tonight. Send it?",
    choices: [
      { label: "Send everything", move: { team: 22 }, result: "\"Done. Now we wait.\"" },
      { label: "No — they can wait like everybody else", move: { team: -6 }, result: "\"Your call. They won't like it.\"" },
    ] },
  { id: "slide", when: (c) => c.pick.overall > c.hi + 3,
    text: "You're sliding, {last}. It happens. Want me to work the phones and tell teams you'll play special teams, anything?",
    choices: [
      { label: "Make the calls", move: { all: 12 }, result: "Marcus is on two phones at once." },
      { label: "No. Somebody's getting a steal.", move: { all: 3 }, result: "You put your phone face down. Somebody's getting a steal." },
    ] },
  { id: "camera", when: (c) => c.pick.overall === Math.max(2, c.lo - 20),
    text: "The broadcast wants a camera on you and your family for the next hour. If you go, it's live. If you don't, it's live too.",
    choices: [
      { label: "Let them in", move: { all: 2 }, result: "Your mom waves at the camera. The internet loves her." },
      { label: "Keep it private", move: {}, result: "Just family. The way it should be." },
    ] },
];
// The decision due before this pick, or null.
export function dueDecision(state, run, fired = {}) {
  if (state.done) return null;
  const pick = currentPick(state);
  const pr = projection(run.stock.rank);
  const lo = pr.lo || 220;
  const hi = pr.hi || 257;
  const teamsLeft = Object.entries(run.interest || {}).filter(([, v]) => v >= 50)
    .map(([team]) => ({ team, next: state.picks.slice(state.idx).find((p) => p.owner === team)?.overall }))
    .filter((t) => t.next).sort((a, b) => a.next - b.next);
  const c = { pick, lo, hi, teamsLeft, interest: run.interest || {}, fired };
  const d = DRAFT_DECISIONS.find((x) => !fired[x.id] && x.when(c));
  if (!d) return null;
  const team = d.pickTeam ? d.pickTeam(c) : null;
  const n = team ? teamsLeft.find((t) => t.team === team)?.next : null;
  return { ...d, team, n };
}
// Apply a choice's move to tonight's team boards (lower = earlier).
export function applyDecision(state, decision, choice) {
  const m = choice.move || {};
  const teamBoards = { ...state.teamBoards };
  const rank = (t) => teamBoards[t]?.[YOU_ID];
  Object.keys(teamBoards).forEach((t) => {
    let spots = m.all || 0;
    if (decision.team && t === decision.team) spots += m.team || 0;
    if (spots && rank(t) != null && rank(t) < 9000) teamBoards[t] = { ...teamBoards[t], [YOU_ID]: Math.max(0.5, rank(t) - spots) };
  });
  return { ...state, teamBoards };
}
