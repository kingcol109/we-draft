// src/utils/prospectSim/activities.js — what a free week can be spent on (Prospect Sim). Tweak freely.
//
// The free weeks lead up to the next event (user 2026-12-19): the football block before the all-star game, the
// athletic block before the combine, a spillover before the pro day (try again at what went badly), then the teams
// block before the draft (calendar.js periodOf). The selector groups them in three expandable tabs — ATHLETIC,
// FOOTBALL, PERSONALITY — and the agent (agent.js) recommends one each week. Training is the minigames: the
// athletic ones (stride, cuts, bench) and the position games in the 3D sim (src/sim/drills GAMES — the football
// tab is HIS position's games).
//
// No energy or confidence: what he does makes certain things LIKELIER next (events.js `after` — an activity's id,
// or its `logAs`). Fields:
//   id, label, blurb, group (athletic | football | personality), tag (a short category on the card)
//   game         the minigame: stride (sprints), cuts (agility; course cone | shuttle), bench, field (a 3D position
//                game — fieldGame is its GAMES id) or meter (everything else)
//   train        { attrs: [...], skill: n } — the rep raises these (drills.trainResult; +1…+3 by the rep)
//   tests        the combine tests it gets him ready for (the agent's spillover picks)
//   stock        stock spots (a flat bump) — or odds: [chance, good, bad]
//   interest     interest change with ONE team the user picks (team: true)
//   flag         sets a run flag (e.g. "prepped" helps the next interview)
//   brings       what it brings on, shown on the card ("Viral posts", …)
//   fromWeek / toWeek   calendar weeks it's offered; only: storylines only
import { gamesFor } from "../../sim/drills/positionDrills.js";
import { POSITION_ATTRS } from "../../sim/dynasty/attributes.js";

export const GROUPS = [
  { key: "athletic", label: "Athletic", blurb: "Speed, quickness, strength — the combine." },
  { key: "football", label: "Football", blurb: "Your position, in the 3D sim — what the all-star week and the pro day grade." },
  { key: "personality", label: "Personality", blurb: "Interviews, the media, your people." },
];

export const ACTIVITIES = [
  { id: "speed", label: "Speed camp", group: "athletic", tag: "40", game: "stride", blurb: "Sprint mechanics with a track coach. Stride it out.", train: { attrs: ["longSpeed", "explosiveness"] }, tests: ["forty", "vertical", "broad"], brings: "Workout clips" },
  { id: "agility", label: "Cone work", group: "athletic", tag: "3-CONE", game: "cuts", course: "cone", blurb: "Plant, drop the hips, go — the 3-cone.", train: { attrs: ["cod", "saq"] }, tests: ["cone"], brings: "Workout clips" },
  { id: "shuttle", label: "Short-area quickness", group: "athletic", tag: "SHUTTLE", game: "cuts", course: "shuttle", blurb: "5-10-5 reps until your feet are faster than your brain.", train: { attrs: ["saq", "cod"] }, tests: ["shuttle"], brings: "Workout clips", logAs: "agility" },
  { id: "weights", label: "Weight room", group: "athletic", tag: "BENCH", game: "bench", blurb: "Bench day. How many can you put up?", train: { attrs: ["strength"], big: true }, tests: ["bench", "broad"], brings: "Bigger frame talk" },
  { id: "rest", label: "Rest week", group: "athletic", tag: "BODY", blurb: "Sleep, recover, reset. The body heals.", brings: "Fewer tweaks" },
  { id: "rehab", label: "Rehab & recovery", group: "athletic", tag: "BODY", blurb: "Get the knee right before anyone tests it.", stock: 3, only: ["injuryComeback"], toWeek: 12, brings: "Medical news" },

  { id: "film", label: "Film study", group: "football", tag: "FILM", game: "meter", blurb: "Learn an NFL playbook early.", train: { attrs: ["instincts"], skill: 1 }, brings: "Scouts' respect" },
  { id: "vets", label: "Train with NFL vets", group: "football", tag: "PROS", game: "meter", blurb: "A week with pros at your position. They'll talk about you.", train: { skill: 1, attrs: ["instincts"] }, fromWeek: 3, brings: "Pros vouching" },
  { id: "workout", label: "Private workout", group: "football", tag: "TEAMS", game: "meter", blurb: "Work out for one team that needs your position.", team: true, interest: 10, fromWeek: 10, brings: "Team buzz" },

  { id: "prep", label: "Interview prep", group: "personality", tag: "MIND", blurb: "Mock interviews with your agent. Helps the next real one.", flag: "prepped", brings: "A better next interview" },
  { id: "social", label: "Post on social media", group: "personality", tag: "BUZZ", blurb: "Workout clips, a highlight reel, a little personality.", brings: "Viral posts — and old posts" },
  { id: "media", label: "Media tour", group: "personality", tag: "BUZZ", blurb: "Podcasts and a TV hit. Big upside, real risk.", odds: [0.6, { stock: 5 }, { stock: -5 }], brings: "Headlines" },
  { id: "community", label: "Community event", group: "personality", tag: "LIFE", blurb: "A youth camp back home. Cameras show up.", brings: "Character stories" },
  { id: "home", label: "Go home", group: "personality", tag: "LIFE", blurb: "Family, home cooking, your people.", brings: "Family moments" },
];

// His position's 3D games as football training weeks ("drill:<game id>"; the event deck reads them as "position").
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s-])([a-z0-9])/g, (m) => m.toUpperCase());
export function fieldActivities(pos) {
  const have = new Set(POSITION_ATTRS[pos] || []);
  return gamesFor(pos).map((g) => {
    const attrs = (g.train || []).filter((k) => have.has(k)).slice(0, 3);
    return {
      id: `drill:${g.id}`, label: titleCase(g.title), group: "football", tag: "3D", game: "field", fieldGame: g.id, logAs: "position",
      blurb: `${g.how.split(/\.\s/)[0].replace(/\.$/, "")}.`,
      train: { attrs, skill: attrs.length ? 0 : 1 }, risk: g.risk ?? 1, brings: "Tape talk",
    };
  });
}

export function activitiesFor(run, weekN) {
  return [...ACTIVITIES.slice(0, 6), ...fieldActivities(run.player.pos), ...ACTIVITIES.slice(6)]
    .filter((a) => (!a.only || a.only.includes(run.storyline)) && (!a.fromWeek || weekN >= a.fromWeek) && (!a.toWeek || weekN <= a.toWeek));
}
// Training: the athletic minigames and the football reps (not rest, not personality).
export const TRAINING = ["speed", "agility", "shuttle", "weights", "position", "film", "vets", "workout"];
export const isTraining = (id = "") => id.startsWith("drill:") || TRAINING.includes(id);

// Weeks in a row he's trained (the latest free weeks), for the burnout cards.
export function trainingStreak(run) {
  let n = 0;
  for (let i = (run.weekLog || []).length - 1; i >= 0; i--) {
    const w = run.weekLog[i];
    if (!isTraining(w.id || w.activity)) break;
    n += 1;
  }
  return n;
}
