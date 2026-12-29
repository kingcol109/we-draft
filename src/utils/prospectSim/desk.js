// src/utils/prospectSim/desk.js — the agent and the desk (Prospect Sim).
//
// The agent walks the user through each step; the desk is a simulated
// draft-media feed that reacts to his stock now and then. Lines are data —
// tweak freely. {name} {last} {school} {pos} {range} {team} fill in.
import { makeRng, projection } from "./core.js";
import { fillText } from "./events.js";
import { talkVars, trendOf } from "./stats.js";

export const AGENT_NAME = "Marcus Hale";

// The agent's line at the start of each step, by storyline when there's
// one (falls back to "default").
export const AGENT_LINES = {
  build: { default: "First thing: who are you as a player? Spend your points — you can't be everything." },
  training: {
    default: "The combine is coming. Pick where the work goes — teams will see every rep of it.",
    injuryComeback: "Your knee is the story whether you like it or not. Decide how hard we push.",
    rawAthlete: "Your tools are already elite. What scares teams is the tape. Use this time.",
  },
  allStar: {
    default: "All-star week. Every scout in the league is at practice. Win your one-on-ones.",
    smallSchool: "This is the first time they've seen you against real competition. Make them write your name down.",
  },
  combine: {
    default: "Indy. Testing only — the field work is at your pro day. Then the formal interviews.",
    characterQuestions: "Run fast, sure. But the room with the GMs is where your draft gets decided.",
  },
  visits: { default: "Top-30 visits. These teams need your position. Pick five — choose like it's your career." },
  proDay: {
    default: "Pro day. Your field, your drills. Show them the football player.",
    rawAthlete: "This is the one that matters most for you. Show them you can play, not just test.",
  },
  draft: { default: "Phone's charged. Stay close to it. When a team calls, it's real." },
  // A free week before the combine is "training"; after it, "free".
  free: {
    default: "Nothing on the calendar this week. How you use it is up to you — teams notice who keeps working.",
    characterQuestions: "Quiet week. Keep it quiet.",
  },
};
export function agentLine(run, step) {
  const lines = AGENT_LINES[step] || {};
  return fillText(lines[run.storyline] || lines.default || "", run);
}

// ── The desk: Draft Sim's personalities (utils/draftSim/analysts.js —
// same names, handles, colors and profile pictures, admin-edited ones
// included) talking about HIM, week by week. Lines are data — tweak freely.
//
//   wedraft   We-Draft.com, the house account: his Big Board moves, overall
//             and position rank on the real 2027 board, who he passed.
//   isaac     Walter Donaldson, the draft analyst: opinions on his range.
//   kenneth   Kenneth Cold, the player analyst: what he is on tape.
//   pp        Dr. PP Johnson, the stat guy: his testing numbers (after Indy).
//   makali    Makali Pennycooke, the optimist: loves him (Rutgers most).
//   davin     davin mcgavitt, the jester: cheeseburgers, fullbacks, FSU.
//   thad      Thad Murphy, the historian: his school at his position since 2000.
//
// Variables: {name} {last} {school} {pos} {range} {overall} {posRank}
// {posTag} (WR8) {passed} (a real player he moved past) {forty} {vertical}
// {bench} {broad} {cone} {shuttle} {hpos} (the history books' OL/DB…) {prev} {prevYear} {prevN} {prevTeam}
// {count} {years} {firstYear}.
export const PERSONAS = {
  wedraft: { name: "We-Draft.com", color: "#0055a5", initials: "WD", avatar: "/wd-icon.png" },
  isaac: { name: "Walter Donaldson", color: "#14a3a3", initials: "WD" },
  kenneth: { name: "Kenneth Cold", color: "#f6a21d", initials: "KC" },
  pp: { name: "Dr. PP Johnson", color: "#2e9e5b", initials: "PJ" },
  makali: { name: "Makali Pennycooke", color: "#cc0033", initials: "MP" },
  davin: { name: "davin mcgavitt", color: "#7a3cff", initials: "DM" },
  thad: { name: "Thad Murphy", color: "#a0662b", initials: "TM" },
};

// { [persona]: { [situation]: [lines] } }. Situations: up / down / flat
// (his stock this week), plus the persona's own (combine, rutgers, fsu,
// first, last, none).
export const DESK_LINES = {
  // Categories: up / down / flat (this week's move), upRun / downRun (two
  // or more weeks the same way), stats (his season). Talk variables
  // (stats.js talkVars): {statLine} {stat1} {stat2} {stat3} {trend}
  // {streak} {moved} {sinceStart} {rank} {round} {posWord} {games}.
  wedraft: {
    up: [
      "BIG BOARD UPDATE: {name} ({pos}, {school}) climbs to No. {overall} overall — {posTag} in the 2027 class.",
      "User grades lift {name} past {passed} on the We-Draft.com Big Board. Now No. {overall}, {posTag}.",
      "Riser: users have {name} up to No. {overall} on the We-Draft.com Big Board ({posTag}). Projection: {range}.",
    ],
    upRun: [
      "{name} is {trend} on the We-Draft.com Big Board. No. {overall} now, {posTag}.",
      "Nobody's moved like {name} lately: {trend}. He's No. {overall} overall.",
    ],
    down: [
      "BIG BOARD UPDATE: {name} slides to No. {overall} overall, {posTag} in the class.",
      "User grades drop {name} to No. {overall} on the We-Draft.com Big Board. {posTag} now.",
    ],
    downRun: [
      "{name} is {trend} on the We-Draft.com Big Board. No. {overall}, {posTag}.",
      "Faller watch: {name} — {trend}. Users have him No. {overall}.",
    ],
    flat: [
      "{name} holds at No. {overall} on the We-Draft.com Big Board — {posTag}, {range}.",
      "{name} ({pos}, {school}): No. {overall} overall, {posTag}. Last season: {statLine}.",
    ],
    stats: [
      "PROSPECT PROFILE: {name}, {pos}, {school}. Last season: {statLine}. No. {overall} on the Big Board.",
    ],
  },
  isaac: {
    up: [
      "{last} is the riser of the week. I've got him {range} now, and I'm not sure that's high enough.",
      "Hearing teams picking around {range} are doing extra work on {last}. That tracks.",
      "I'll say it: {last} is a top-{top} guy in this class by April.",
    ],
    upRun: [
      "{last} is {trend}. At some point you stop calling it a hot streak and start calling it who he is.",
      "Every week I move {last} up and every week it's not enough. {trend}.",
    ],
    down: [
      "Not a great week for {last}. {range} feels right now, maybe later.",
      "A scout texted me: \"{last} isn't who we thought.\" That's not nothing.",
      "I was in on {last}. I'm less in now. {range}.",
    ],
    downRun: [
      "{last} is {trend}. That's a trend, not a blip. {range} now.",
      "Somebody stop the slide. {last}: {trend}.",
    ],
    flat: [
      "{last} is who he is: {range}. That's a good player.",
      "Quiet on {last}. Quiet isn't bad this time of year.",
      "Teams have {last} {range}. Production says he could go higher: {stat1}.",
    ],
    stats: [
      "{stat1} and {stat2}. {last}'s tape and his numbers agree — {range}.",
      "{last} put up {statLine} last season and he's still {range}? Somebody's getting value.",
    ],
  },
  kenneth: {
    up: [
      "Went back to the {school} tape on {last}. I was too low. The movement skills are real.",
      "{last} plays faster than his workout numbers. That's the tape talking.",
    ],
    upRun: [
      "{last} is {trend} and the tape backs it up. {stat1} wasn't an accident.",
    ],
    down: [
      "On tape, {last} still has some things to clean up. Teams see it too.",
      "Watched three more {school} games. {last} has the tools — the consistency isn't there yet.",
    ],
    downRun: [
      "{last} is {trend}. The tape hasn't changed — the league's just catching up to it.",
    ],
    flat: [
      "{last} on tape: {pos}{posRank} in this class sounds about right to me. Good player.",
    ],
    stats: [
      "Everyone quotes {last}'s {stat1}. Watch how he got them. That's the real story.",
      "{statLine}. {last} did that in {games} games. Turn on any of them.",
      "{last}'s {stat2} tells you more than the headline number. He's a {posWord} who wins on every down.",
    ],
  },
  pp: {
    combine: [
      "Numbers on {last} from Indy: {forty} in the 40, {vertical} vertical, {broad} broad. Write those down.",
      "{last} put up {bench} on the bench and ran a {cone} 3-cone. The data doesn't lie, folks.",
      "{last}: {forty} forty, {shuttle} shuttle. That's {pos}{posRank} on the board and the numbers back it up.",
    ],
    stats: [
      "Ran the numbers on {last}: {statLine}. Per-game, that's top-tier production for a {posWord}.",
      "{last}, last season: {stat1}. Adjusted for schedule, it's even better. The data doesn't lie, folks.",
      "Statistically, {last}'s {stat2} is the stat that translates. Bookmark it.",
    ],
    upRun: [
      "{last} is {trend}. Historically, spring risers like that go earlier than their board spot. The data doesn't lie.",
    ],
  },
  makali: {
    up: [
      "{last} is going to be a STAR. I've been saying it. {school} develops guys!",
      "Every team should want {last}. Every single one. Love this kid.",
    ],
    upRun: [
      "{trend}!! {last} is the best story in this draft and I will not be taking questions.",
    ],
    down: [
      "Don't care what anyone says, {last} is going to have a great career. Bad week? Who cares.",
      "{last} is {trend}? Good. More value for my team. LOVE him.",
    ],
    flat: [
      "{last} is a Day 1 starter wherever he goes. Mark it down.",
    ],
    stats: [
      "{stat1}!!! {last} is a PROBLEM. Pro Bowl in year two.",
    ],
    rutgers: [
      "A RUTGERS GUY! {last} is going to be a Pro Bowler. Chop! 🪓",
      "{last} from Rutgers. Enough said. Greatest player in the class, don't @ me.",
    ],
  },
  davin: {
    up: [
      "Everyone's on {last} now. I'm not. I'd rather have 5,000 cheeseburgers.",
      "{last} is rising? Okay. Can he play fullback? Then I don't care.",
    ],
    upRun: [
      "{last} is {trend}. You know what else goes up? Cheeseburger prices. Bad.",
    ],
    down: [
      "Told you about {last}. My bones are never wrong.",
      "{last} dropped. Meanwhile I found a two-for-one cheeseburger deal. Good week for one of us.",
    ],
    downRun: [
      "{last}: {trend}. I called this in January. Nobody listens to me.",
    ],
    flat: [
      "{last}? Never heard of him. That's on {school}, not me.",
      "Sorry, I was looking up cheeseburger deals. Who's {last}? Bad.",
    ],
    stats: [
      "{last} had {stat1}. I had 41 cheeseburgers last season. We are not the same.",
    ],
    fsu: [
      "{last} from Florida State. Greatest player in the class. Peter Warrick reincarnated. No notes.",
      "A Seminole! {last} is going top 5, I don't care what the board says.",
    ],
  },
  thad: {
    last: [
      "History check: the last {school} {hpos} drafted was {prev} — {prevYear}, pick {prevN} to {prevTeam}. {last} wants to be next.",
      "{school} has had {count} {hpos} picks since {firstYear}. The last one was {prev} in {prevYear}.",
    ],
    first: [
      "Here's one: no {school} {hpos} has been drafted since {firstYear}. If {last} hears his name, that's history.",
    ],
    none: [
      "{school} hasn't had a player drafted since {firstYear}. {last} would be the first.",
    ],
  },
};

// "Round 5 (picks 142–204)", or "undrafted" — for writing into a sentence.
export function rangeText(rank) {
  const pr = projection(rank);
  return pr.round ? `Round ${pr.round} (picks ${pr.lo}–${pr.hi})` : "undrafted";
}
export const DESK_CHANCE = 0.65;

// His school and position in the draft history (draftHistory.json —
// data.history): the last one taken, how many since 2000.
const HIST_POS = { QB: "QB", RB: "RB", WR: "WR", TE: "TE", OT: "OL", OG: "OL", C: "OL", EDGE: "EDGE", DL: "DL", LB: "LB", CB: "DB", S: "DB" };
const histCache = new WeakMap();
export function schoolHistory(history, school, pos) {
  if (!history?.picks) return null;
  if (!histCache.has(history)) histCache.set(history, history.picks.map(([year, round, overall, t, p, s, name]) => ({ year, round, overall, team: history.teams[t], pos: p, school: history.schools[s], name })));
  const rows = histCache.get(history).filter((r) => r.school === school);
  const at = rows.filter((r) => r.pos === HIST_POS[pos]).sort((a, b) => b.year - a.year || b.overall - a.overall);
  return { any: rows.length, count: at.length, last: at[0] || null, firstYear: history.years?.[0] || 2000 };
}

// One desk post for the week, or null. ctx: { spot (draft.js boardSpot),
// history (data.history), nick (team abbr → nickname) }. Never the
// persona who spoke last if it can help it.
export function deskLine(run, delta, salt = 0, ctx = {}) {
  const rng = makeRng(run.seed + 313 * (salt + 1));
  const t = trendOf(run);
  const run2 = t.streak >= 2 && t.dir !== "flat";
  const mood = delta >= 4 ? "up" : delta <= -4 ? "down" : "flat";
  const moodCat = (pid) => (run2 && DESK_LINES[pid]?.[`${t.dir}Run`] && ((t.dir === "up" && mood !== "down") || (t.dir === "down" && mood !== "up")) ? `${t.dir}Run` : mood);
  const spot = ctx.spot;
  const c = run.results?.combine || {};
  const hist = schoolHistory(ctx.history, run.player.school, run.player.pos);
  const said = new Set((run.desk || []).map((d) => d.pid));
  const lastPid = (run.desk || []).find((d) => d.kind === "desk")?.pid;
  const vars = {
    ...talkVars(run),
    range: rangeText(run.stock.rank), overall: spot?.overall ?? run.stock.rank, posRank: spot?.posRank, posTag: spot ? `${spot.pos}${spot.posRank}` : run.player.pos,
    passed: mood === "up" ? spot?.below?.name : undefined, top: Math.max(10, Math.ceil(run.stock.rank / 10) * 10 - (mood === "up" ? 10 : 0)),
    forty: c.forty, vertical: c.vertical, broad: c.broad, bench: c.bench, cone: c.cone, shuttle: c.shuttle,
    hpos: HIST_POS[run.player.pos], count: hist?.count ?? 0, firstYear: hist?.firstYear ?? 2000,
    prev: hist?.last?.name, prevYear: hist?.last?.year, prevN: hist?.last?.overall, prevTeam: hist?.last ? (ctx.nick?.(hist.last.team) || hist.last.team) : undefined,
  };
  // Who can speak this week, and how likely.
  const options = [];
  const add = (pid, cat, w) => { const lines = DESK_LINES[pid]?.[cat]; if (lines?.length && w > 0) options.push({ pid, cat, w: pid === lastPid ? w * 0.05 : w }); };
  if (spot && mood !== "flat") add("wedraft", moodCat("wedraft"), mood === "up" && vars.passed ? 3 : 2);
  else if (spot) add("wedraft", run2 ? moodCat("wedraft") : "flat", run2 ? 1.6 : 0.6);
  add("isaac", moodCat("isaac"), 1.4);
  add("kenneth", moodCat("kenneth"), 1);
  // His stats: the stat-minded voices, more on a quiet week.
  add("isaac", "stats", mood === "flat" ? 0.9 : 0.4);
  add("kenneth", "stats", mood === "flat" ? 1.2 : 0.5);
  add("pp", "stats", mood === "flat" ? 1.2 : 0.5);
  if (run2 && t.dir === "up") add("pp", "upRun", 0.6);
  if (c.forty && !said.has("pp")) add("pp", "combine", 4);
  add("makali", run.player.school === "Rutgers" ? "rutgers" : moodCat("makali"), run.player.school === "Rutgers" ? 3 : 0.7);
  add("makali", "stats", 0.3);
  add("davin", run.player.school === "Florida State" ? "fsu" : moodCat("davin"), run.player.school === "Florida State" ? 3 : 0.7);
  add("davin", "stats", 0.25);
  if (hist && !said.has("thad")) add("thad", hist.last ? "last" : hist.any ? "first" : "none", 1.6);
  // Big weeks always get a post; quiet ones sometimes.
  if (!options.length || (mood === "flat" && rng.next() > DESK_CHANCE)) return null;
  const o = rng.weighted(options, (x) => x.w);
  // Only lines whose {variables} all have a value.
  const recent = new Set((run.desk || []).map((d) => d.text));
  const ok = DESK_LINES[o.pid][o.cat].filter((l) => !/\{\w+\}/.test(fillText(l, run, vars)) && !recent.has(fillText(l, run, vars)));
  if (!ok.length) return null;
  const text = fillText(rng.pick(ok), run, vars);
  return { pid: o.pid, who: PERSONAS[o.pid].name, text };
}

// ── The combine's wild numbers: the desk reacts the day they happen.
// results: [{ test, res }] (drills.runTest). → [{ pid, who, text }] for any
// test ~1.8 SD off a starter (an elite or a rough number), loudest first.
const BUZZ = {
  elite: [
    ["wedraft", "WOW. {name} just ran a {value} {test} at the combine. {posWord}s don't do that."],
    ["isaac", "{last} with a {value} {test}. Somebody in the first two rounds just moved him up their board."],
    ["pp", "{value} in the {test} for {last}. Elite for a {posWord}. The data doesn't lie, folks."],
    ["makali", "{value}!!!!! {last} IS A FREAK. Told you."],
    ["kenneth", "That {value} {test} matches the tape. {last} plays that fast."],
    ["davin", "{last} ran a {value} {test}. Fine. I still want the cheeseburgers."],
  ],
  rough: [
    ["isaac", "That {test} ({value}) is going to cost {last} some spots."],
    ["kenneth", "{last} ran a {value} {test}. He plays faster than that on tape. Teams will go back to the film."],
    ["pp", "{value} {test} for {last}. Bottom tier at his position. Not ideal."],
    ["davin", "{value}?? My bones were right about {last}. Bad."],
  ],
};
const TEST_WORD = { forty: "40", vertical: "vertical", broad: "broad jump", bench: "bench", cone: "3-cone", shuttle: "short shuttle" };
export function combineBuzz(run, results, salt = 0) {
  const rng = makeRng(run.seed + 9091 + salt);
  const big = results.filter((x) => Math.abs(x.res.z ?? x.res.score) >= 1.8).sort((a, b) => Math.abs(b.res.z ?? b.res.score) - Math.abs(a.res.z ?? a.res.score)).slice(0, 2);
  const used = new Set();
  return big.map((x) => {
    const bank = (x.res.z ?? x.res.score) > 0 ? BUZZ.elite : BUZZ.rough;
    const pool = bank.filter(([pid]) => !used.has(pid));
    const [pid, line] = rng.pick(pool.length ? pool : bank);
    used.add(pid);
    const text = fillText(line, run, { value: x.res.display, test: TEST_WORD[x.test.id] || x.test.label, posWord: talkVars(run).posWord });
    return { pid, who: PERSONAS[pid].name, text };
  });
}
