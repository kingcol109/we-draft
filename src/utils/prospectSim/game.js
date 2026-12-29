// src/utils/prospectSim/game.js — the week-by-week game loop (Prospect Sim).
//
// A game is a run (core.js newRun) plus the season: which week it is, the
// phone, the desk feed, his weekly board ranks (rankLog — trends). No energy
// or confidence (user, 2026-12-19): moments move his stock instead. Every function takes a
// game and returns a new one (pure, seeded), so the page just renders it.
//
//   newGame        → after the build, week 0 of the chosen season
//   doActivity     a free week's choice (one per week)
//   finishEvent    an event week's step finished (all-star, combine, …)
//   advanceWeek    on to the next week: phone texts, the desk, maybe an event card
//   answerMessage  reply to a text
//   applyEffect    the one place effects land (events, texts, activities)
import { newRun, makeRng, moveStock, addRating } from "./core.js";
import { seasonWeeks, phaseOfWeek, DEFAULT_LENGTH } from "./calendar.js";
import { drawEvent, fillText } from "./events.js";
import { drawMessages } from "./phone.js";
import { deskLine, rangeText } from "./desk.js";
import { bumpAllInterested, bumpInterest, startInterest, boardSpot } from "./draft.js";
import { trainResult } from "./drills.js";
import { talkVars } from "./stats.js";

// A free week's event card is a little rarer than an event week's.
export const FREE_WEEK_EVENT_CHANCE = 0.5;

// proDay: his school's real pro day { school, date } (events/{year}), or null.
export function newGame({ seed, player, storyline, length = DEFAULT_LENGTH, phone = true, proDay = null }) {
  const run = newRun({ seed, player, storyline });
  return {
    ...run, length, phoneOn: !!phone, proDay, wi: 0, rankLog: [],
    phone: { messages: [] }, desk: [], weekLog: [], weekDone: false, weekStartRank: run.stock.rank,
  };
}
export const weeksOf = (g) => seasonWeeks(g.length, { storyline: g.storyline, proDay: g.proDay });
export const currentWeek = (g) => weeksOf(g)[g.wi] || null;

// Effects: { stock, attrs, interest, team+teamInterest, flag, odds }.
// → { game, effect (the resolved one), won (null with no gamble) }
export function applyEffect(g, effect = {}, why = "", salt = 0) {
  let eff = effect;
  let won = null;
  if (effect.odds) {
    const rng = makeRng(g.seed + 6151 * (salt + 1) + (g.wi + 1) * 13);
    const [chance, good, bad] = effect.odds;
    won = rng.next() < chance;
    const { odds, ...rest } = effect;
    eff = { ...rest, ...(won ? good : bad) };
  }
  let out = g;
  if (eff.attrs) out = addRating(out, eff.attrs);
  if (eff.interest && Object.keys(out.interest || {}).length) out = bumpAllInterested(out, eff.interest);
  if (eff.team && eff.teamInterest) out = bumpInterest(out, eff.team, eff.teamInterest);
  if (eff.stock) out = moveStock(out, eff.stock, why);
  if (eff.flag) out = { ...out, flags: { ...out.flags, [eff.flag]: true } };
  return { game: out, effect: eff, won };
}

// The meter's needle speed.
export const meterSpeed = (g, base = 1.3) => base;
// Interview prep helps an answer land.
export const interviewBonus = (g) => (g.flags?.prepped ? 0.15 : 0);
export const spendPrep = (g) => (g.flags?.prepped ? { ...g, flags: { ...g.flags, prepped: false } } : g);

// A free week: the activity (exec from its meter rep when it trains; team
// for a private workout). → { game, lines: [text] }
export function doActivity(g, activity, { exec = 0.5, team = null, note = null } = {}) {
  let out = g;
  const lines = note ? [note] : [];
  if (activity.train) {
    const opt = { id: activity.id, label: activity.label, attrs: activity.train.attrs, skill: activity.train.skill, big: activity.train.big };
    const res = trainResult(out, opt, exec);
    out = addRating(out, res.attrs);
    lines.push(res.text);
  }
  const base = { stock: activity.stock, flag: activity.flag, odds: activity.odds };
  if (team && activity.interest) Object.assign(base, { team, teamInterest: activity.interest });
  const { game, effect, won } = applyEffect(out, base, activity.label, g.wi);
  out = game;
  if (effect.stock) lines.push(`${effect.stock > 0 ? "▲" : "▼"} Stock ${Math.abs(effect.stock)}`);
  if (won != null) lines.unshift(won ? "It went well." : "It went badly.");
  if (team && activity.interest) lines.push(`${team} interest +${activity.interest}`);
  return { game: { ...out, weekDone: true, weekLog: [...out.weekLog, { wi: g.wi, activity: activity.logAs || activity.id, id: activity.id, exec, lines }] }, lines };
}

// An event week's step is done (its component returns the updated game).
export const finishEvent = (g) => ({ ...g, weekDone: true });

const post = (g, item) => ({ ...g, desk: [{ ...item, wi: g.wi }, ...g.desk].slice(0, 40) });
export const deskPost = post;

// On to the next week. needs: data.needs (teams' interest starts once
// they're in). desk: { board, history, nick } for the desk's personalities
// (data.board, data.history, team → nickname). → { game, event (a card to show, or null), messages (new texts) }
export function advanceWeek(g, needs = null, desk = {}) {
  let out = g;
  const week = currentWeek(out);
  // Texts nobody answered: their "ignore" effect.
  const msgs = out.phone.messages.map((m) => {
    if (m.choices && m.answered == null && m.wi === out.wi) {
      if (m.ignore) out = applyEffect(out, m.ignore, `Ignored: ${m.from}`, 99).game;
      return { ...m, answered: -1 };
    }
    return m;
  });
  out = { ...out, phone: { messages: msgs } };
  // The desk on how the week went.
  const line = deskLine(out, out.weekStartRank - out.stock.rank, out.wi + 1, { spot: boardSpot(out, desk.board), history: desk.history, nick: desk.nick });
  // (Never the same line as one of the last few.)
  if (line && !out.desk.slice(0, 6).some((d) => d.text === line.text)) out = post(out, { kind: "desk", pid: line.pid, who: line.who, text: line.text });
  // Next week.
  const wi = out.wi + 1;
  const weeks = weeksOf(out);
  out = { ...out, wi, weekDone: false, weekStartRank: out.stock.rank, rankLog: [...(out.rankLog || []), out.stock.rank] };
  if (needs && !Object.keys(out.interest || {}).length) out = { ...out, interest: startInterest(out, needs) };
  const next = weeks[wi];
  if (!next) return { game: out, event: null, messages: [] };
  // The phone.
  let fresh = [];
  if (out.phoneOn) {
    fresh = drawMessages(out, next.n).map((m) => ({ ...m, key: `${m.id}-${wi}`, wi, read: false, answered: m.choices ? null : undefined, text: fillText(m.text, out, { range: rangeText(out.stock.rank), ...talkVars(out) }) }));
    fresh.forEach((m) => { if (!m.choices && m.effect) out = applyEffect(out, m.effect, m.from, wi).game; });
    out = { ...out, phone: { messages: [...fresh, ...out.phone.messages] } };
  }
  // An event card: after an event week (its phase), or now and then in a free one.
  const phase = week?.event && week.event !== "allStar" && week.event !== "draft" ? week.event : phaseOfWeek(next.n);
  const event = week?.event === "draft" ? null : drawEvent(out, phase, undefined, { salt: wi, ...(week?.event ? {} : { chance: FREE_WEEK_EVENT_CHANCE }) });
  return { game: out, event, messages: fresh };
}

// Reply to a text: the choice's effect. → { game, reply }
export function answerMessage(g, key, ci) {
  const m = g.phone.messages.find((x) => x.key === key);
  if (!m || !m.choices || m.answered != null) return { game: g, reply: "" };
  const c = m.choices[ci];
  let { game, won } = applyEffect(g, c.effect, `Text: ${m.from}`, ci + 31 * g.wi);
  game = { ...game, phone: { messages: game.phone.messages.map((x) => (x.key === key ? { ...x, answered: ci, read: true, won } : x)) } };
  return { game, reply: c.reply };
}
export const markRead = (g) => ({ ...g, phone: { messages: g.phone.messages.map((m) => ({ ...m, read: true })) } });
export const unreadCount = (g) => (g.phone?.messages || []).filter((m) => !m.read).length;

// An event card answered (events.js): applies its effect, posts it to the desk.
export function answerEvent(g, ev, choice) {
  const { game, effect, won } = applyEffect(g, choice ? choice.effect : ev.effect, fillText(ev.text, g, talkVars(g)).slice(0, 60), (g.events?.length || 0) + 7);
  let out = { ...game, events: [...(game.events || []), { id: ev.id, choice: choice?.label || null, won }] };
  out = post(out, { kind: "news", pid: "wedraft", who: "We-Draft.com", text: fillText(ev.text, g, talkVars(g)) });
  return { game: out, effect, won, result: choice?.result || (won == null ? "" : won ? "It worked out." : "It backfired.") };
}
