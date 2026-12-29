// src/utils/draftChallenge/challenges.js
//
// The Daily Draft (user, 2026-12-18): one Draft Sim challenge a day, the
// same for everyone — same team(s), same seed (so the same CPU behavior),
// same twist — one try each, a raw score the moment you finish and a
// social score that settles as more people finish (scoring.js).
//
// Firestore:
//   draftChallenges/{YYYY-MM-DD}   the day's challenge (admin writes; public
//     reads once status is live/closed and opensAt has passed — rules).
//     { date, status: draft | scheduled | closed, opensAt (Timestamp, midnight
//       ET), theme, title, story, teaser, year, teams: [abbr], rounds, seed,
//       settings: { cpuTrades, variance, fanPull, board, orderMode },
//       rules: [{ type, value }], notes, noteStatus: open | done, noteReply }
//     "notes" are the admin's instructions to Claude (scripts/draftChallenges.mjs
//     --notes lists the open ones; --reply marks one done with an answer).
//   draftChallengeEntries/{date}_{uid}  one entry a user a day (create only).
//   compSnapshots/draftChallenge_{date}  leaderboard (scripts/buildDraftChallenges.mjs)
//   compSnapshots/draftChallengeIndex    past challenges for the archive
import { SIM_YEAR } from "../draftSim/years.js";

// ── The weekly rhythm (user, 2026-12-18): about 80% of days are STANDARD —
// draft as one team with one light requirement ("take a QB in Round 1") or
// none — and once or twice a week a WILD day rolls one of the out-of-the-box
// themes. The admin can set any theme on any day; this is the default and
// the generator's guide.
export const THEMES = {
  standard: { label: "Daily Draft", blurb: "One team, one light requirement (or none)." },
  wild: { label: "Wild Day", blurb: "Rolls one of the out-of-the-box themes below." },
  constraint: { label: "Constraint Day", blurb: "A hard rule you have to draft around.", wild: true },
  chaos: { label: "Chaos Day", blurb: "The league goes sideways: random order, max variance, heavy fan pull.", wild: true },
  trade: { label: "Trade Day", blurb: "Trades are the game — CPU teams deal a lot.", wild: true },
  throwback: { label: "Throwback Day", blurb: "Re-draft a past class.", wild: true },
  format: { label: "Format Day", blurb: "A different shape: one round, several teams.", wild: true },
  boss: { label: "Boss Challenge", blurb: "Two or three twists stacked.", wild: true },
};
export const WILD_THEMES = Object.keys(THEMES).filter((k) => THEMES[k].wild);
// Sunday … Saturday. Saturday is wild; flip any other day in the admin.
export const WEEK_THEMES = ["standard", "standard", "standard", "standard", "standard", "standard", "wild"];
export const themeForDate = (date) => WEEK_THEMES[new Date(`${date}T12:00:00Z`).getUTCDay()];

// ── Rules a challenge can set. Two kinds:
//   per-pick rules — check(prospect, picksSoFar, value) → true when the pick
//     is allowed; a pick that breaks one costs raw score (scoring.js);
//   requirements (requirement: true) — met(rows, value) over the whole class
//     (rows: [{ prospect, round }]); a missed one costs more.
// The board doesn't block or flag them yet (open item: grey out illegal
// players / show the requirement in the sim).
export const OFFENSE = ["QB", "RB", "FB", "WR", "TE", "OT", "OL", "IOL", "OG", "G", "C"];
export const DEFENSE = ["EDGE", "DL", "IDL", "DT", "DE", "NT", "LB", "ILB", "OLB", "CB", "S", "FS", "SS", "DB"];
// Position words a rule can use beyond single positions.
export const POS_GROUPS = { OL: ["OT", "OL", "IOL", "OG", "G", "C"], IOL: ["IOL", "OG", "G", "C"], DL: ["DL", "IDL", "DT", "DE", "NT"], DB: ["CB", "S", "FS", "SS", "DB"], S: ["S", "FS", "SS"], OFFENSE, DEFENSE };
const list = (v) => (Array.isArray(v) ? v : String(v || "").split(",")).map((x) => String(x).trim()).filter(Boolean);
const posIn = (pos, spec) => list(spec).some((x) => x === pos || (POS_GROUPS[x.toUpperCase()] || []).includes(pos));
const posWord = (spec) => list(spec).join(" / ");
export const RULE_TYPES = {
  mustTake: {
    label: "Must take (by a round)", input: "requirement", requirement: true,
    say: (v) => {
      const n = Number(v?.count) || 1;
      const r = Number(v?.round) || 1;
      return n > 1 ? `${n} ${posWord(v?.pos)} by Round ${r}` : r === 1 ? `${posWord(v?.pos)} in Round 1` : `${posWord(v?.pos)} by Round ${r}`;
    },
    met: (rows, v) => rows.filter((x) => x.round <= (Number(v?.round) || 1) && posIn(x.prospect.Position, v?.pos)).length >= (Number(v?.count) || 1),
  },
  noPositions: { label: "No players at", input: "positions", say: (v) => `No ${posWord(v)}`, check: (p, _, v) => !posIn(p.Position, v) },
  onlyPositions: { label: "Only players at", input: "positions", say: (v) => `Only ${posWord(v)}`, check: (p, _, v) => posIn(p.Position, v) },
  offenseOnly: { label: "Offense only", input: null, say: () => "Offense only", check: (p) => OFFENSE.includes(p.Position) },
  defenseOnly: { label: "Defense only", input: null, say: () => "Defense only", check: (p) => DEFENSE.includes(p.Position) },
  schools: { label: "Only players from", input: "schools", say: (v) => `Only ${list(v).join(", ")} players`, check: (p, _, v) => list(v).includes(p.School) },
  noSchools: { label: "No players from", input: "schools", say: (v) => `No ${list(v).join(", ")} players`, check: (p, _, v) => !list(v).includes(p.School) },
  onePerPosition: { label: "One player per position", input: null, say: () => "One player per position", check: (p, before) => !before.some((q) => q.Position === p.Position) },
  maxPerSchool: { label: "Max per school", input: "number", say: (v) => `No more than ${Number(v) || 1} from a school`, check: (p, before, v) => before.filter((q) => q.School === p.School).length < (Number(v) || 1) },
};
export const ruleText = (r) => RULE_TYPES[r.type]?.say(r.value) || r.type;

// Which of a team's picks break the per-pick rules: [{ index, rule }].
export function brokenRules(prospects, rules = []) {
  const out = [];
  prospects.forEach((p, i) => {
    const before = prospects.slice(0, i);
    rules.forEach((r) => {
      const t = RULE_TYPES[r.type];
      if (t?.check && !t.check(p, before, r.value)) out.push({ index: i, rule: r });
    });
  });
  return out;
}
// The requirements a team's class didn't meet. rows: [{ prospect, round }].
export function missedRequirements(rows, rules = []) {
  return rules.filter((r) => RULE_TYPES[r.type]?.requirement && !RULE_TYPES[r.type].met(rows, r.value));
}

// ── Settings the sim takes (DraftSim.jsx optsOf), with the challenge defaults.
export const DEFAULT_SETTINGS = { cpuTrades: "normal", variance: "normal", fanPull: "light", board: "community", orderMode: "real" };
export const SETTING_CHOICES = {
  cpuTrades: ["off", "normal", "frequent"],
  variance: ["none", "less", "normal", "more"],
  fanPull: ["off", "light", "heavy"],
  board: ["community", "fun", "hindsight"],
  orderMode: ["real", "random"],
};

// ── Dates: challenges turn over at midnight Eastern.
export function etDate(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
// Midnight Eastern on a "YYYY-MM-DD", as a Date (EST or EDT that day).
export function etDayStart(date) {
  const noonUtc = new Date(`${date}T12:00:00Z`);
  const etHour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hour12: false }).format(noonUtc));
  const offset = 12 - etHour; // 5 in winter, 4 in summer
  return new Date(`${date}T${String(offset).padStart(2, "0")}:00:00Z`);
}
export function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const prettyDate = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

// A blank challenge for a date (the admin's starting point).
export function blankChallenge(date) {
  return {
    date, status: "draft", theme: themeForDate(date) === "wild" ? "wild" : "standard", title: "", story: "", teaser: "",
    year: SIM_YEAR, teams: [], rounds: 3, seed: seedFor(date), settings: { ...DEFAULT_SETTINGS }, rules: [],
    notes: "", noteStatus: "open", noteReply: "",
  };
}
// A stable seed for a date, so a re-saved challenge keeps its CPU behavior.
export function seedFor(date) {
  let h = 2166136261;
  for (const ch of `wd-daily-${date}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % 2 ** 31;
}

// ── The generator: a suggestion for a date from its theme. rand: () → [0,1).
// teams: NFL abbreviations; names: { abbr: "Arizona Cardinals" } for the story.
const pickOne = (arr, rand) => arr[Math.floor(rand() * arr.length)];
// Standard days' light requirements — null = a straight draft.
export const STANDARD_TWISTS = [
  null, null,
  { type: "mustTake", value: { pos: "QB", round: 1, count: 1 } },
  { type: "mustTake", value: { pos: "OL", round: 1, count: 1 } },
  { type: "mustTake", value: { pos: "WR", round: 2, count: 1 } },
  { type: "mustTake", value: { pos: "EDGE", round: 2, count: 1 } },
  { type: "mustTake", value: { pos: "DL", round: 1, count: 1 } },
  { type: "mustTake", value: { pos: "DB", round: 3, count: 2 } },
  { type: "mustTake", value: { pos: "OL", round: 3, count: 2 } },
  { type: "mustTake", value: { pos: "DEFENSE", round: 2, count: 2 } },
  { type: "noPositions", value: "QB" },
  { type: "maxPerSchool", value: 1 },
];
// Wild days' harder rules (Constraint Day, Boss Challenge).
const WILD_RULES = [
  { type: "offenseOnly" },
  { type: "defenseOnly" },
  { type: "onePerPosition" },
  { type: "noPositions", value: "WR,CB" },
  { type: "mustTake", value: { pos: "QB", round: 1, count: 1 } },
];
const STORIES = {
  standard: ["Draft as the {name}.", "The {name} are on the clock — run their draft."],
  standardRule: ["Draft as the {name}. One catch: {rule}.", "The {name} are on the clock, and the owner has one demand: {rule}."],
  constraint: ["The {name} have a rule today: {rule}. Build the best class you can anyway."],
  chaos: ["The league's gone sideways — the order's shuffled and nobody's sticking to the script. Keep the {name} steady."],
  trade: ["The phones won't stop ringing. Work the trade market for the {name} and come out ahead."],
  throwback: ["Back to {year}: redo the class for the {name} with everything we know now."],
  format: ["One round, no second chances. Make the {name}' first-rounder count."],
  boss: ["Boss Challenge: the {name}, {rule}, and a league in chaos. Good luck."],
};
const lower = (r) => { const t = ruleText(r); return t.charAt(0).toLowerCase() + t.slice(1); };
export function suggestChallenge(date, teams, rand = Math.random, { theme = themeForDate(date), redraftYears = [], names = {} } = {}) {
  const c = blankChallenge(date);
  const resolved = theme === "wild" ? pickOne(WILD_THEMES, rand) : theme;
  c.theme = resolved;
  c.teams = [pickOne(teams, rand)];
  let rule = null;
  if (resolved === "standard") rule = pickOne(STANDARD_TWISTS, rand);
  if (resolved === "constraint" || resolved === "boss") rule = pickOne(WILD_RULES, rand);
  c.rules = rule ? [rule] : [];
  if (resolved === "chaos" || resolved === "boss") c.settings = { ...c.settings, orderMode: "random", variance: "more", fanPull: "heavy" };
  if (resolved === "trade") c.settings = { ...c.settings, cpuTrades: "frequent" };
  if (resolved === "throwback" && redraftYears.length) { c.year = pickOne(redraftYears, rand); c.settings = { ...c.settings, cpuTrades: "off", board: "hindsight", fanPull: "off" }; }
  if (resolved === "format") c.rounds = 1;
  const full = names[c.teams[0]] || c.teams[0];
  const nick = full.split(" ").slice(-1)[0];
  const storyKey = resolved === "standard" ? (rule ? "standardRule" : "standard") : resolved;
  c.story = pickOne(STORIES[storyKey], rand).replace("{name}", nick).replace("{rule}", rule ? lower(rule) : "").replace("{year}", c.year);
  c.title = resolved === "standard" ? `${nick}${rule ? `: ${ruleText(rule)}` : ""}` : `${THEMES[resolved].label}: ${nick}`;
  return c;
}

// Chips for a challenge's card: what's different about today.
export function twistChips(c) {
  const s = { ...DEFAULT_SETTINGS, ...(c.settings || {}) };
  return [
    `${c.rounds} round${c.rounds === 1 ? "" : "s"}`,
    ...(c.rules || []).map(ruleText),
    ...(s.orderMode === "random" ? ["Shuffled order"] : []),
    ...(s.cpuTrades === "frequent" ? ["Trade-happy CPU"] : s.cpuTrades === "off" ? ["No trades"] : []),
    ...(s.variance === "more" ? ["Chaos boards"] : s.variance === "less" || s.variance === "none" ? ["Chalk boards"] : []),
    ...(s.fanPull === "heavy" ? ["Heavy fan influence"] : s.fanPull === "off" ? ["No fan influence"] : []),
    ...(s.board === "hindsight" ? ["Hindsight board"] : s.board === "fun" ? ["Fun board"] : []),
  ];
}
