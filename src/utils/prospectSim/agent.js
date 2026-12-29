// src/utils/prospectSim/agent.js — the agent's brain (Prospect Sim): what to do with a free week, and the pro day
// plan. User 2026-12-19: "agent will be really smart about recommendations, so if user has good athletic numbers
// he will recommend drills as training … for pro day, agent will be aware of what user failed on and recommend
// giving them another shot but they will be risky because outcome will be worse if he does bad again. can offer
// risky or safe strategies."
//
// Everything reads his ratings against a starter at his position (gap, in rating points), what he's done (the
// week log, the combine numbers, the all-star reps, the interviews) and the block he's in (calendar.js periodOf).
import { starterMean } from "../../sim/dynasty/attributes.js";
import { ATTR_LABELS } from "./core.js";
import { COMBINE_TESTS, runTestValue, skillAttrs } from "./drills.js";
import { activitiesFor, trainingStreak } from "./activities.js";
import { GAMES } from "../../sim/drills/positionDrills.js";

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
// His rating vs a starter's over some attributes (+ = better), and the weakest one.
export function gapOf(run, keys) {
  const ks = (keys || []).filter((k) => run.ratings[k] != null);
  if (!ks.length) return { gap: 0, weak: null };
  const gaps = ks.map((k) => ({ k, v: run.ratings[k], mean: Math.round(starterMean(run.player.pos, k)), d: run.ratings[k] - starterMean(run.player.pos, k) }));
  return { gap: avg(gaps.map((x) => x.d)), weak: gaps.sort((a, b) => a.d - b.d)[0] };
}
const keysOf = (run, a) => [...(a.train?.attrs || []), ...(a.train?.skill ? skillAttrs(run, a.train.skill) : [])];
const timesDone = (run, id) => (run.weekLog || []).filter((w) => (w.id || w.activity) === id).length;
const pickWeakest = (run, list) => list
  .map((a) => ({ a, ...gapOf(run, keysOf(run, a)) }))
  .sort((x, y) => x.gap + timesDone(run, x.a.id) * 2.5 - (y.gap + timesDone(run, y.a.id) * 2.5))[0];

// The combine, test by test: { test, value, display, z } (worst first).
export function combineReport(run) {
  const raw = run.results?.combineRaw || {};
  return COMBINE_TESTS.filter((t) => raw[t.id] != null)
    .map((t) => { const r = runTestValue(run, t, raw[t.id]); return { test: t, value: raw[t.id], display: run.results.combine?.[t.id] || r.display, z: r.z }; })
    .sort((a, b) => a.z - b.z);
}
// What went badly: combine tests well under a starter, lost all-star reps (by game).
export function failures(run) {
  const tests = combineReport(run).filter((x) => x.z < -0.4);
  const reps = (run.results?.allStar || []).filter((r) => !r.win);
  const lostGames = [...new Set(reps.map((r) => r.game))].filter((id) => GAMES[id]);
  return { tests, lostGames, reps };
}

// ── The week: → { id (an activity id), text, why } — the agent's pick from the options.
export function weekAdvice(run, period, ctx = {}) {
  const opts = ctx.options || activitiesFor(run, ctx.weekN || 1);
  const has = (id) => opts.find((a) => a.id === id);
  const ath = opts.filter((a) => a.group === "athletic" && a.train);
  const foot = opts.filter((a) => a.game === "field");
  const until = ctx.next ? `${ctx.next.title} is ${ctx.weeksAway <= 1 ? "next week" : `${ctx.weeksAway} weeks out`}` : "The draft's coming";
  const say = (a, text) => (a ? { id: a.id, text } : null);
  // Burnout first.
  if (trainingStreak(run) >= 3 && has("rest")) return say(has("rest"), "Three straight weeks of training. Take this one off — a pulled hamstring costs more than a week.");
  if (run.storyline === "injuryComeback" && has("rehab") && timesDone(run, "rehab") < 2 && period.key !== "teams") return say(has("rehab"), "Before anything else, the knee. Teams' doctors will poke at it in Indy — let's give them nothing.");

  const athBest = pickWeakest(run, ath);
  const footBest = pickWeakest(run, foot);
  const athGapMin = Math.min(...ath.map((a) => gapOf(run, keysOf(run, a)).gap));
  const footGapMin = Math.min(...foot.map((a) => gapOf(run, keysOf(run, a)).gap));
  const weakText = (x) => (x?.weak ? `your ${ATTR_LABELS[x.weak.k] || x.weak.k} is a ${x.weak.v} — starters sit around ${x.weak.mean}` : "that's where you're thinnest");

  if (period.key === "football") {
    if (footBest && footGapMin < 4) return say(footBest.a, `${until}. Scouts grade those practices on football — ${weakText(footBest)}. Let's run ${footBest.a.label.toLowerCase()} until it's clean.`);
    if (athBest) return say(athBest.a, `Your tape's ready for ${ctx.next?.title || "the all-star week"}. Get ahead on the combine instead — ${weakText(athBest)}.`);
  }
  if (period.key === "athletic") {
    // good athletic numbers → keep the football sharp
    if (athGapMin >= 3 && footBest) return say(footBest.a, `You're going to test great in Indy — don't chase tenths. Keep the football sharp: ${footBest.a.label.toLowerCase()}. ${weakText(footBest).replace(/^your/, "Your")}.`);
    if (athBest) return say(athBest.a, `${until}. ${weakText(athBest).replace(/^your/, "Your")}. That's the number that'll get circled — ${athBest.a.label.toLowerCase()} this week.`);
  }
  if (period.key === "retry") {
    const f = failures(run);
    const worst = f.tests[0];
    if (worst) {
      const a = opts.find((x) => (x.tests || []).includes(worst.test.id) && x.train);
      if (a) return say(a, `You ran ${worst.display} in the ${worst.test.label.toLowerCase()} in Indy. We can run it again at your pro day — but only if it's fixed. ${a.label} this week.`);
    }
    const lost = f.lostGames.map((id) => has(`drill:${id}`)).find(Boolean);
    if (lost) return say(lost, `The all-star week got away from us in ${lost.label.toLowerCase()}. Scouts will want to see it again at your pro day — let's fix it now.`);
    if (footBest) return say(footBest.a, `Nothing to fix from Indy — you did your job. Your pro day is on-field work: ${footBest.a.label.toLowerCase()} keeps you sharp.`);
  }
  // the teams block: interviews, then a private workout
  const iv = avg((run.results?.interviews || []).map((x) => x.score ?? 0));
  if ((run.results?.interviews || []).length && iv < 0.35 && has("prep")) return say(has("prep"), "The interviews have been the weak spot. Teams are about to sit you down one at a time — mock interviews with me this week.");
  if (has("workout") && timesDone(run, "workout") < 2) return say(has("workout"), "A private workout puts you in front of one team's staff, alone. Pick a team that needs you.");
  if (has("prep") && !run.flags?.prepped) return say(has("prep"), "We prep for every room. One more round of mock interviews.");
  return say(has("community") || opts[0], "Keep your name clean and your phone quiet. A good-news story never hurts.");
}

// ── The pro day plan: every combine test — the agent's call (RE-RUN it, or STAND on the number).
// → [{ test, display, z, call: "rerun" | "stand", why }]
export function proDayPlan(run) {
  return combineReport(run).map((x) => {
    const bad = x.z < -0.4, meh = x.z < 0.2;
    const call = bad ? "rerun" : "stand";
    const why = bad ? `${x.display} hurt you. Beat it and that's the number they remember — run worse and it's worse than staying home.`
      : meh ? `${x.display} is fine. Running it again is a coin flip for a little gain.`
        : `${x.display} is a good number. Stand on it.`;
    return { ...x, call, why };
  });
}
export const proDayAgentText = (plan) => {
  const redo = plan.filter((p) => p.call === "rerun");
  if (!plan.length) return "No combine numbers to defend — everything you run today is new to them.";
  if (!redo.length) return "You tested well in Indy. My advice: stand on those numbers and show them football.";
  const names = redo.map((p) => `the ${p.test.label.toLowerCase()}`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return `You struggled in ${list} in Indy. I'd run ${redo.length > 1 ? "them" : "it"} again — it's a risk: run worse and it's worse than not running.`;
};
// A re-run's stock: better → the new number counts (and a bump for the effort); worse → the scouts saw it (×1.5).
export function rerunStock(run, before, after) {
  const w = run.weights?.testing ?? 1;
  const d = after.z - before.z;
  return d >= 0 ? Math.round(d * 1.6 * w + 1) : Math.round(d * 1.6 * 1.5 * w - 2);
}
