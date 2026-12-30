// src/hoops/lib/draftOrder.js — the NBA draft order: standings → lottery →
// picks 1–60 and who owns them.
//
// The 3-2-1 Lottery (2027–2029 drafts; nba.com's explainer, Dec 2026): 16
// teams, 37 balls, every one of the first 16 picks drawn.
//   10 teams outside the play-in: 3 balls — but the three worst records are
//   "draft relegated": 2 balls, and never later than No. 12
//   No. 9 and 10 seeds: 2 balls · losers of the 7-vs-8 games: 1 ball
// 17–30 go by record, worst first. Round 2 mirrors the lottery backwards
// (the No. 1 winner picks 46th, No. 16 picks 31st), then 47–60 by record.
// A team's own pick can't be No. 1 two years running or top five three years
// running, whoever holds it: noFirst / noTop5.
import { rulesFor } from "./pickRules";

export const LOTTERY_SIZE = 16;
export const RELEGATED_FLOOR = 12;

// From the 2025 and 2026 results: Washington's pick was No. 1 in 2026, Utah's
// was top five in both. Editable in Hoops Admin → Draft Order.
export const DEFAULT_LIMITS = { noFirst: ["WSH"], noTop5: ["UTAH"] };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// standings below: [{ abbr, conf, wins, losses, pct, seed }] (server/hoops/sources.js).
const worstFirst = (a, b) => a.pct - b.pct || b.losses - a.losses || a.abbr.localeCompare(b.abbr);

// If the season ended today: lottery = [{ ...team, balls, relegated }] worst
// record first, playoffs = the other 14 worst first. The 7-vs-8 losers are
// the No. 8 seeds, unless rng is given (then each game is a coin flip leaning
// to the home No. 7).
export function lotteryField(standings, rng = null) {
  const losers = new Set(["East", "West"].map((conf) => {
    const at = (s) => standings.find((t) => t.conf === conf && t.seed === s)?.abbr;
    return rng && rng() < 0.4 ? at(7) : at(8);
  }));
  const out = standings.filter((t) => t.seed >= 11).sort(worstFirst);
  const relegated = new Set(out.slice(0, 3).map((t) => t.abbr));
  const lottery = standings.filter((t) => t.seed >= 9 || losers.has(t.abbr)).sort(worstFirst).map((t) => ({
    ...t, relegated: relegated.has(t.abbr), balls: losers.has(t.abbr) ? 1 : t.seed >= 11 && !relegated.has(t.abbr) ? 3 : 2,
  }));
  const inLottery = new Set(lottery.map((t) => t.abbr));
  return { lottery, playoffs: standings.filter((t) => !inLottery.has(t.abbr)).sort(worstFirst) };
}

// Draws all 16: [abbr] in pick order. The floor: once the picks left through
// No. 12 are only enough for the relegated teams still waiting, they're the
// only ones in the draw.
export function drawLottery(field, rng, { noFirst = [], noTop5 = [] } = {}) {
  let left = [...field];
  const order = [];
  while (left.length) {
    const pick = order.length + 1;
    const waiting = left.filter((t) => t.relegated);
    let pool = left;
    if (waiting.length && RELEGATED_FLOOR - pick + 1 <= waiting.length) pool = waiting;
    const allowed = pool.filter((t) => !(pick === 1 && noFirst.includes(t.abbr)) && !(pick <= 5 && noTop5.includes(t.abbr)));
    if (allowed.length) pool = allowed;
    let ball = rng() * pool.reduce((n, t) => n + t.balls, 0);
    const won = pool.find((t) => (ball -= t.balls) < 0) || pool[pool.length - 1];
    order.push(won.abbr);
    left = left.filter((t) => t !== won);
  }
  return order;
}

// 16 lottery teams in pick order + 14 others worst first → every pick:
// [{ overall, round, original, team }]. year: its trades' protections and swaps
// decide who gets each pick in this order (pickRules.js; settled: what 2027
// did, for 2028). owners: { "1_ATL": "SA" } set by hand, over those;
// forfeited: ["2_XXX"] drop out and later picks move up.
export const pickKey = (round, original) => `${round}_${original}`;
export function buildPicks(lotteryOrder, playoffTeams, { year = null, settled = null, owners = {}, forfeited = [] } = {}) {
  const slots = [
    ...[...lotteryOrder, ...playoffTeams].map((t) => [1, t]),
    ...[...[...lotteryOrder].reverse(), ...playoffTeams].map((t) => [2, t]),
  ];
  const traded = rulesFor(year, slotsOf(slots.map(([r, t], i) => ({ overall: i + 1, round: r, original: t }))), settled);
  return slots.filter(([r, t]) => !forfeited.includes(pickKey(r, t)))
    .map(([round, original], i) => ({ overall: i + 1, round, original, team: owners[pickKey(round, original)] || traded[pickKey(round, original)] || original }));
}
// { "1_ATL": 20 } — where each team's own pick landed.
export const slotsOf = (picks) => Object.fromEntries(picks.map((p) => [pickKey(p.round, p.original), p.overall]));
