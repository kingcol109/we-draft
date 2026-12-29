// src/utils/prospectSim/events.js — the event deck (Prospect Sim).
//
// The moments dealt between weeks so no two runs feel the same, and the
// only things that move his stock outside of his workouts and interviews
// (no energy or confidence — user, 2026-12-19). THIS IS THE FILE TO TWEAK:
// add a card, change a weight, add a choice. Fields:
//   id       unique (a card is dealt once a run)
//   phase    when: training (before the combine) | combine (the week after
//            it) | proDay | visits | late (after the combine) | any
//   weight   how often (1 = normal; 0 = off)
//   after    free-week activities that bring it on (activities.js ids):
//            ×6 the week after one of them; `only` with afterOnly: never
//            otherwise
//   streak   weeks of training in a row it needs (burnout, tweaks)
//   trend    "up" | "down": only while his stock is heading that way
//   tags     storyline tags that make it likelier (×3): hype raw sleeper medical character
//   only / not   storylines it's limited to / kept out of
//   pos      positions it applies to
//   beforeVisits  only before his top-30 visits have happened
//   text     what happens. {name} {last} {first} {school} {pos} and the
//            talk variables (stats.js talkVars): {statLine} {stat1} {stat2}
//            {trend} {rank} {round} {posWord} {games}
//   effect   no choice: { stock, attrs, interest, flag, odds }
//   choices  [{ label, effect, result }] — the user picks one
//     effect.stock     spots up (+) or down (−) the board
//     effect.attrs     rating changes { cod: +2 }
//     effect.interest  every interested team's interest +/- (0–100 scale)
//     effect.flag      a flag later cards / interviews can check
//     effect.odds      [chance, good effect, bad effect] — a gamble
// Only the prospect changes: nothing in the 2027 class is touched.
import { makeRng } from "./core.js";
import { trainingStreak } from "./activities.js";
import { trendOf, talkVars } from "./stats.js";

const BIG = ["OT", "OG", "C", "DL", "EDGE", "TE"];
const SKILL = ["WR", "RB", "TE", "CB", "S"];

export const EVENTS = [
  // ── Social media and buzz (social, media)
  { id: "viral-workout", phase: "any", weight: 0.6, after: ["social", "speed", "agility"], tags: ["hype", "raw"], text: "{name}'s workout clip goes viral — 2 million views overnight. Scouts are sharing it in group chats.", effect: { stock: 4 } },
  { id: "highlight-reel", phase: "any", weight: 0.4, after: ["social"], text: "{last} posts a season highlight reel: {statLine}. It hits every draft account by lunch.", effect: { stock: 3 } },
  { id: "old-posts", phase: "any", weight: 0.35, after: ["social"], tags: ["character"], text: "Someone digs up {last}'s old posts from high school. They're making the rounds.",
    choices: [
      { label: "Own it publicly", effect: { interest: 3, flag: "ownedIt" }, result: "Teams liked how you handled it." },
      { label: "Delete and say nothing", effect: { odds: [0.5, {}, { stock: -5, interest: -5 }] }, result: "" },
    ] },
  { id: "ratio", phase: "any", weight: 0.3, after: ["social"], text: "{last} replies to a hater. The reply gets ratioed. Then the ratio gets ratioed.",
    choices: [
      { label: "Lean into it — post a joke", effect: { odds: [0.55, { stock: 2 }, { stock: -3 }] }, result: "" },
      { label: "Log off for the week", effect: {}, result: "It blows over by Thursday." },
    ] },
  { id: "challenge", phase: "any", weight: 0.3, after: ["social"], pos: SKILL, text: "An NFL star challenges {last} to a race on social media.",
    choices: [
      { label: "Accept — film it", effect: { odds: [0.5, { stock: 5 }, { stock: -3 }] }, result: "" },
      { label: "\"See you in Indy\"", effect: { stock: 1 }, result: "Cold. The internet loved it." },
    ] },
  { id: "podcast", phase: "any", weight: 0.5, after: ["media"], tags: ["character"], text: "A big podcast wants {last} on. Live, no edits.",
    choices: [
      { label: "Do it", effect: { odds: [0.6, { stock: 5, interest: 4 }, { stock: -6, interest: -6, flag: "badPodcast" }] }, result: "" },
      { label: "Pass — keep your head down", effect: {}, result: "Quiet week. Nobody's mad about quiet." },
    ] },
  { id: "tv-hit", phase: "any", weight: 0.3, after: ["media"], text: "A national draft show breaks down {last}'s tape on air: \"{stat1} — and he made it look easy.\"", effect: { stock: 3 } },
  { id: "misquote", phase: "any", weight: 0.3, after: ["media"], text: "A headline twists something {last} said on a podcast. It reads like he dissed his old coaching staff.",
    choices: [
      { label: "Call the coaches yourself", effect: { interest: 3 }, result: "Your coach posts that you two are good. Story over." },
      { label: "Post a clarification", effect: { odds: [0.6, {}, { stock: -3 }] }, result: "" },
    ] },
  // ── Training, streaks and the body
  { id: "hamstring", phase: "any", weight: 0.15, streak: 3, after: ["speed"], tags: ["medical"], text: "Three straight weeks of sprint work and {last}'s hamstring grabs on a rep.",
    choices: [
      { label: "Shut it down for a week", effect: { attrs: { longSpeed: -1 }, stock: -1 }, result: "Lost a little speed work, kept the leg." },
      { label: "Push through", effect: { odds: [0.5, { attrs: { longSpeed: 1 } }, { attrs: { longSpeed: -4, explosiveness: -2 }, stock: -5, flag: "hamstring" }] }, result: "" },
    ] },
  { id: "burnout", phase: "any", weight: 0.2, streak: 4, text: "Four straight weeks of two-a-days. {last}'s trainer pulls him aside: \"You're flat. Your reps are getting worse.\"", effect: { stock: -3, attrs: { explosiveness: -1 } } },
  { id: "back-tight", phase: "any", weight: 0.12, streak: 3, after: ["weights"], text: "{last}'s lower back tightens up mid-set. The training staff tells the scouts it's nothing.", effect: { odds: [0.6, { stock: -1 }, { stock: -4, interest: -3 }] } },
  { id: "rested-legs", phase: "any", weight: 0.2, after: ["rest"], text: "Fresh legs: {last} clocks his best sprint of the spring the week after a rest week. His trainer posts the time.", effect: { stock: 2, attrs: { longSpeed: 1 } } },
  { id: "speed-coach", phase: "training", weight: 0.45, after: ["speed"], text: "A famous speed coach watches {last} train and offers to work with him for free.", effect: { attrs: { longSpeed: 1, explosiveness: 1 } } },
  { id: "pr-lift", phase: "any", weight: 0.3, after: ["weights"], text: "{last} sets a personal record in the weight room. The video's 14 seconds long and every scout has seen it.", effect: { stock: 2, attrs: { strength: 1 } } },
  { id: "weight-gain", phase: "training", weight: 0.4, after: ["weights"], pos: BIG, text: "Your nutritionist wants 12 more pounds on you before the combine.",
    choices: [
      { label: "Add the weight", effect: { attrs: { strength: 2, longSpeed: -1 }, flag: "heavier" }, result: "Heavier, stronger, a step slower." },
      { label: "Stay where you are", effect: {}, result: "You stay light. Teams will see the frame you've got." },
    ] },
  { id: "cut-drill-clip", phase: "any", weight: 0.3, after: ["agility"], text: "A clip of {last} in the cone drill makes the rounds: \"That's a 6.7 three-cone if he runs it like that in Indy.\"", effect: { stock: 2 } },
  { id: "vets-vouch", phase: "any", weight: 0.3, after: ["vets"], text: "An NFL veteran {last} trained with goes on a podcast: \"That kid's ready. I'd want him in my room.\"", effect: { stock: 3, interest: 2 } },
  { id: "vets-schooled", phase: "any", weight: 0.2, after: ["vets"], text: "A pro at {last}'s position dusts him in a drill and the clip gets out. Nobody looks great in that clip.", effect: { stock: -2, attrs: { instincts: 1 } } },
  { id: "film-room-notes", phase: "any", weight: 0.25, after: ["film", "position"], text: "{last}'s position coach tells a team scout he's \"the best film-room kid I've had in ten years.\"", effect: { interest: 4 } },
  { id: "tape-fix", phase: "any", weight: 0.25, after: ["position"], text: "Scouts notice {last} fixed the footwork they flagged on his {school} tape. One calls it \"night and day.\"", effect: { stock: 3 } },
  // ── Character, community, home
  { id: "camp-kids", phase: "any", weight: 0.3, after: ["community"], text: "A local news crew films {last} running a free youth camp in his hometown. It goes national.", effect: { stock: 2, interest: 3 } },
  { id: "charity", phase: "any", weight: 0.2, after: ["community"], tags: ["character"], text: "{last} quietly pays for a teammate's family to fly in for his pro day. A reporter finds out.", effect: { interest: 4 } },
  { id: "family", phase: "any", weight: 0.25, after: ["home"], text: "A family emergency back home. Your agent says the work can wait a day.",
    choices: [
      { label: "Go home", effect: { interest: 3, attrs: { instincts: -1 } }, result: "Teams noticed. They respect it." },
      { label: "Stay and work", effect: { attrs: { strength: 1 } }, result: "You got your work in." },
    ] },
  { id: "hs-coach", phase: "any", weight: 0.25, after: ["home"], text: "{last}'s high school coach tells a scout story after story. Every one of them ends with him being the first one in the building.", effect: { interest: 3 } },
  { id: "late-night", phase: "any", weight: 0.2, after: ["home"], tags: ["character"], text: "{last} is spotted out late back home. Somebody's posting photos.",
    choices: [
      { label: "Get ahead of it with your agent", effect: { interest: 1 }, result: "It's nothing, and now everybody knows it's nothing." },
      { label: "Ignore it", effect: { odds: [0.5, {}, { stock: -4, interest: -4 }] }, result: "" },
    ] },
  // ── Stats and the tape
  { id: "stat-thread", phase: "any", weight: 0.5, text: "A draft analytics account posts a thread on {last}: {statLine} — \"and he did it against real defenses.\"", effect: { stock: 2 } },
  { id: "stat-doubt", phase: "any", weight: 0.4, not: ["blueChip"], text: "A film analyst picks apart {last}'s numbers: \"{stat1}, sure. Watch how many came against bad teams.\"", effect: { stock: -3 } },
  { id: "game-rewatch", phase: "any", weight: 0.35, text: "Scouts go back to {last}'s best game from last season. The clips are everywhere this week.", effect: { stock: 2 } },
  { id: "bowl-tape", phase: "training", weight: 0.35, text: "{school}'s bowl game tape gets passed around. {last} was the best player on the field.", effect: { stock: 3 } },
  { id: "small-school-doubt", phase: "any", weight: 0.4, only: ["smallSchool"], text: "A scout on the record: \"{stat1} at that level? Great. Now do it against an SEC team.\"", effect: { stock: -2 } },
  { id: "film-cutup", phase: "any", weight: 0.35, text: "A popular film account cuts up every one of {last}'s snaps from last season. The replies are split.", effect: { odds: [0.55, { stock: 3 }, { stock: -2 }] } },
  // ── Trend: riding the wave or stopping the slide
  { id: "riser-list", phase: "any", weight: 0.5, trend: "up", text: "{last} makes every \"risers\" list this week — {trend}. Teams that weren't calling are calling now.", effect: { interest: 4, stock: 1 } },
  { id: "riser-backlash", phase: "any", weight: 0.35, trend: "up", text: "After a run like that ({trend}), the backlash starts: a scout calls {last} \"the most overrated prospect in the class.\"", effect: { stock: -2 } },
  { id: "faller-chatter", phase: "any", weight: 0.45, trend: "down", text: "{last} is {trend} and the whispers are starting. Your agent wants to get in front of it.",
    choices: [
      { label: "Do a sit-down interview", effect: { odds: [0.6, { stock: 4 }, { stock: -2 }] }, result: "" },
      { label: "Let the work talk", effect: { stock: 1 }, result: "Head down. The work will talk." },
    ] },
  { id: "buy-low", phase: "any", weight: 0.35, trend: "down", text: "A GM tells reporters {last} is a \"buy-low guy\" after he slid ({trend}). That's not nothing.", effect: { interest: 4 } },
  { id: "board-grades-up", phase: "any", weight: 0.5, trend: "up", text: "We-Draft.com users keep grading {last} up — {trend}. He's No. {rank} on the Big Board now.", effect: { stock: 2 } },
  { id: "board-grades-down", phase: "any", weight: 0.4, trend: "down", not: ["blueChip"], text: "{last} keeps sliding on the We-Draft.com Big Board as user grades come in — {trend}.", effect: { stock: -2 } },
  // ── The calendar: after the combine, the pro day, the visits
  { id: "medical-recheck", phase: "combine", weight: 1, only: ["injuryComeback"], text: "Team doctors flag {last}'s knee at the combine medicals.",
    choices: [
      { label: "Agree to a recheck in April", effect: { odds: [0.65, { stock: 6, interest: 4 }, { stock: -8 }] }, result: "" },
      { label: "Release your own doctors' report", effect: { stock: 1 }, result: "It helps some. Not everybody buys it." },
    ] },
  { id: "small-school-buzz", phase: "combine", weight: 1, tags: ["sleeper"], text: "A scout at the combine: \"Where has {last} been all year?\"", effect: { stock: 4, interest: 3 } },
  { id: "interview-leak", phase: "combine", weight: 0.5, text: "A story leaks that {last} was \"the best interview in the building.\"", effect: { interest: 5 } },
  { id: "measure-talk", phase: "combine", weight: 0.4, text: "Scouts are talking about {last}'s measurements more than his testing. Some love the frame. Some don't.", effect: { odds: [0.5, { stock: 2 }, { stock: -2 }] } },
  { id: "pro-day-crowd", phase: "proDay", weight: 1, tags: ["sleeper", "raw"], text: "Twenty-two teams show up to {school}'s pro day. They came for {last}.", effect: { stock: 2, interest: 3 } },
  { id: "pro-day-rain", phase: "proDay", weight: 0.4, text: "It poured at {school}'s pro day. {last}'s times were slow, and everybody knows why — but the numbers are the numbers.", effect: { stock: -2 } },
  { id: "visit-cancel", phase: "proDay", beforeVisits: true, weight: 0.4, text: "One team cancels its top-30 visit with {last} — they're \"going another direction.\"", effect: { interest: -2 } },
  { id: "private-workout", phase: "visits", weight: 0.6, text: "A team asks for a private workout the day after your visit.",
    choices: [
      { label: "Say yes", effect: { odds: [0.6, { stock: 3, interest: 4 }, { stock: -2 }] }, result: "" },
      { label: "Say you've shown enough", effect: { interest: -1 }, result: "They don't love the answer." },
    ] },
  { id: "dinner", phase: "visits", weight: 0.4, text: "A head coach takes {last} to dinner after his visit. Three hours. They talked about everything but football.", effect: { interest: 5 } },
  { id: "headset-rumor", phase: "late", weight: 0.5, text: "Draft week rumor: a team in the top 50 \"loves\" {last}.", effect: { stock: 3 } },
  { id: "smokescreen", phase: "late", weight: 0.4, text: "A GM says {last} \"isn't on our board.\" Your agent says that's a lie — the question is who believes it.", effect: { odds: [0.5, { stock: 2 }, { stock: -2 }] } },
  { id: "mock-shift", phase: "late", weight: 0.4, text: "Three national draft writers move {last} into their {round} in the same week.", effect: { stock: 2 } },
  { id: "red-flag-rumor", phase: "late", weight: 0.3, tags: ["character"], text: "An anonymous scout: \"{last} has a red flag nobody's talking about.\" Nobody can say what it is.",
    choices: [
      { label: "Have your agent call around", effect: { odds: [0.65, { stock: 1 }, { stock: -3 }] }, result: "" },
      { label: "Say nothing", effect: { stock: -1 }, result: "Silence reads like something." },
    ] },
];

// Text with the run's names in it.
export function fillText(text, run, extra = {}) {
  const p = run.player;
  const map = { name: `${p.first} ${p.last}`, last: p.last, first: p.first, school: p.school, pos: p.pos, ...(run.stock && /\{(stat|trend|rank|round|posWord|games|streak|moved|sinceStart)/.test(text) ? talkVars(run) : {}), ...extra };
  return text.replace(/\{(\w+)\}/g, (m, k) => (map[k] != null ? map[k] : m));
}

// The card dealt after a week (or null — not every week gets one). Seeded
// by the run; opts.salt (the week) varies the draw, opts.chance overrides
// the phase's. A card's odds climb when what he did last week brings it on.
export const EVENT_CHANCE = { training: 0.55, combine: 0.8, visits: 0.65, proDay: 0.8, late: 0.55, any: 0.5 };
const AFTER_PULL = 6;
export function drawEvent(run, phase, deck = EVENTS, opts = {}) {
  const rng = makeRng(run.seed + phase.length * 977 + (run.events?.length || 0) * 31 + (opts.salt || 0) * 7919);
  const last = (run.weekLog || []).slice(-1)[0];
  const lastAct = last && last.wi === run.wi - 1 ? last.activity : null;
  // A week he did something that brings cards on deals one more often.
  if (rng.next() > Math.min(0.9, (opts.chance ?? EVENT_CHANCE[phase] ?? 0.5) + (lastAct ? 0.15 : 0))) return null;
  const seen = new Set((run.events || []).map((e) => e.id));
  const { storyline } = run;
  const tags = run.storylineTags || [];
  const streak = trainingStreak(run);
  const trend = run.stock ? trendOf(run).dir : "flat";
  const late = phase === "late" || phase === "visits" || phase === "proDay";
  const fits = (e) => e.phase === phase || e.phase === "any" || (e.phase === "late" && late);
  const pool = deck.filter((e) => fits(e) && (e.weight ?? 1) > 0 && !seen.has(e.id)
    && (!e.only || e.only.includes(storyline)) && !(e.not || []).includes(storyline)
    && (!e.pos || e.pos.includes(run.player.pos)) && !(e.beforeVisits && run.visits?.length)
    && (!e.streak || streak >= e.streak) && (!e.trend || e.trend === trend));
  if (!pool.length) return null;
  const weightOf = (e) => (e.weight ?? 1)
    * ((e.tags || []).some((t) => tags.includes(t)) ? 3 : 1)
    * (lastAct && (e.after || []).includes(lastAct) ? AFTER_PULL : 1);
  return rng.weighted(pool, weightOf);
}

// An effect's gamble resolved: { effect, won } (won null with no gamble).
export function resolveEffect(effect = {}, rng) {
  if (!effect.odds) return { effect, won: null };
  const [chance, good, bad] = effect.odds;
  const won = rng.next() < chance;
  return { effect: won ? good : bad, won };
}
