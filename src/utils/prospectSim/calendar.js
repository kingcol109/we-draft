// src/utils/prospectSim/calendar.js — the season calendar (Prospect Sim).
//
// Built from the site's real draft-season dates (utils/draftCalendar.js —
// the /events calendar) and, for the pro day, the school's real date from
// Admin → Events (events/{year}.proDays) when one is on file. Weeks run
// Monday–Sunday from the first Monday after the season (Jan 4, 2027, the
// portal opening) through draft week (Round 1, Apr 29).
//
// Event weeks:
//   all-star   the Senior Bowl's week (game day) — the East-West Shrine Bowl
//              for a Small School Jump (that's where small-school guys go)
//   combine    the Combine's week
//   pro day    his school's pro day if it's scheduled, else DEFAULT_PRO_DAY
//   visits     top-30 visits (no official date): VISITS_DAY's week
//   draft      Round 1's week
// Every other week is a free week. A shorter season drops free weeks only
// (per gap between events: Full keeps all, Standard about half, Quick one
// in each gap of two or more).
import { DRAFT_EVENTS } from "../draftCalendar.js";

export const SEASON_START = "2027-01-04"; // a Monday
export const DEFAULT_PRO_DAY = "2027-03-24";
export const VISITS_DAY = "2027-04-12";

const EVENT_IDS = { allStar: "senior-bowl", allStarSmall: "east-west", combine: "combine", draft: "draft-r1" };
const LOGOS = { "senior-bowl": "/logos/senior-bowl.png", "east-west": "/logos/east-west-bowl.png", combine: "/logos/nfl-combine.png", "draft-r1": "/logos/nfl-draft-2027.png" };

export const SEASON_LENGTHS = {
  full: { label: "Full season", blurb: "Every week from January to the draft." },
  standard: { label: "Standard", blurb: "The key weeks, fewer free weeks." },
  quick: { label: "Quick", blurb: "The events plus a few free weeks. Fast." },
};
export const DEFAULT_LENGTH = "standard";

// ── Dates ("YYYY-MM-DD", no time zone games: everything in UTC noon).
const toDate = (iso) => new Date(`${iso}T12:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (isoDay, n) => { const d = toDate(isoDay); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const weekStartIso = (n) => addDays(SEASON_START, (n - 1) * 7);
// The calendar week (1…) a day falls in.
export const weekOfDay = (isoDay) => Math.floor((toDate(isoDay) - toDate(SEASON_START)) / (7 * 864e5)) + 1;
export const weekStart = (n) => toDate(weekStartIso(n));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const shortDate = (d) => { const x = typeof d === "string" ? toDate(d) : d; return `${MONTHS[x.getUTCMonth()]} ${x.getUTCDate()}`; };
export const dayName = (isoDay) => DAYS[toDate(isoDay).getUTCDay()];
export function weekRange(n) {
  const a = weekStart(n);
  const b = new Date(a);
  b.setUTCDate(b.getUTCDate() + 6);
  return `${shortDate(a)} – ${a.getUTCMonth() === b.getUTCMonth() ? b.getUTCDate() : shortDate(b)}`;
}
const eventById = (id) => DRAFT_EVENTS.find((e) => e.id === id);
const spanLabel = (e) => (e.end ? `${shortDate(e.date)} – ${shortDate(e.end)}` : `${dayName(e.date)} ${shortDate(e.date)}`);

// The season's weeks: [{ n, start, event?, title, short, logo, when, extras, lvl }].
// opts: { length, storyline, proDay: { date, school } | null }
export function buildCalendar({ length = DEFAULT_LENGTH, storyline = null, proDay = null } = {}) {
  const allStarEv = eventById(storyline === "smallSchool" ? EVENT_IDS.allStarSmall : EVENT_IDS.allStar);
  const combineEv = eventById(EVENT_IDS.combine);
  const draftEv = eventById(EVENT_IDS.draft);
  const lastDraftDay = eventById("draft-r47")?.date || draftEv.date;
  const proDate = proDay?.date || DEFAULT_PRO_DAY;
  const events = {};
  events[weekOfDay(allStarEv.date)] = { event: "allStar", title: allStarEv.title, short: allStarEv.id === "east-west" ? "SHRINE" : "SR BOWL", logo: LOGOS[allStarEv.id], when: spanLabel(allStarEv), src: allStarEv.id };
  events[weekOfDay(combineEv.date)] = { event: "combine", title: "NFL Combine", short: "COMBINE", logo: LOGOS.combine, when: spanLabel(combineEv), src: "combine" };
  let proWeek = Math.max(weekOfDay(proDate), weekOfDay(combineEv.date) + 1);
  while (events[proWeek]) proWeek++;
  events[proWeek] = { event: "proDay", title: `${proDay?.school || "Your"} Pro Day`, short: "PRO DAY", when: `${dayName(proDate)} ${shortDate(proDate)}`, expected: !proDay?.date, src: "proday" };
  const draftWeek = weekOfDay(draftEv.date);
  let visitWeek = Math.max(weekOfDay(VISITS_DAY), proWeek + 1);
  if (visitWeek >= draftWeek) visitWeek = draftWeek - 1;
  if (events[visitWeek]) visitWeek = proWeek + 1;
  events[visitWeek] = { event: "visits", title: "Top-30 Visits", short: "VISITS", when: "Team facilities", src: "visits" };
  events[draftWeek] = { event: "draft", title: "NFL Draft", short: "DRAFT", logo: LOGOS["draft-r1"], when: `${shortDate(draftEv.date)} – ${shortDate(lastDraftDay)}`, src: "draft-r1" };

  // The real calendar's other dates, shown on the week they fall in.
  // (Not the all-star practices — that week is the event — or the college
  // transfer portal: he's leaving.)
  const shown = new Set(["senior-bowl", "east-west", "senior-bowl-practice", "east-west-practice", "combine", "draft-r1", "draft-r23", "draft-r47", "portal-open", "portal-close"]);
  const extrasOf = (n) => DRAFT_EVENTS.filter((e) => !shown.has(e.id) && e.type !== "workout" && weekOfDay(e.date) === n)
    .map((e) => ({ title: e.title, short: e.short || e.title, when: spanLabel(e) }));

  const all = [];
  for (let n = 1; n <= draftWeek; n++) all.push({ n, start: weekStartIso(n), ...(events[n] || { title: "Free Week", short: "FREE" }), extras: extrasOf(n) });
  // Free weeks per gap between events: which survive a shorter season.
  let gap = [];
  const flush = () => {
    gap.forEach((w, i) => { w.lvl = i === 0 && gap.length >= 2 ? 1 : i < Math.ceil(gap.length / 2) ? 2 : 3; });
    gap = [];
  };
  all.forEach((w) => { if (w.event) flush(); else gap.push(w); });
  flush();
  const maxLvl = { full: 3, standard: 2, quick: 1 }[length] || 2;
  return all.filter((w) => w.event || w.lvl <= maxLvl);
}
export const seasonWeeks = (length, opts = {}) => buildCalendar({ ...opts, length });
export const weekCount = (length, opts = {}) => seasonWeeks(length, opts).length;

// The phase a week belongs to, for event cards and phone messages:
// before the combine it's "training", after it "any".
export const COMBINE_WEEK = weekOfDay(eventById(EVENT_IDS.combine).date);
export const phaseOfWeek = (n) => (n < COMBINE_WEEK ? "training" : "any");
// The next event from a week on: { week, weeksAway } or null.
export function nextEvent(weeks, i) {
  for (let j = i; j < weeks.length; j++) if (weeks[j].event) return { week: weeks[j], weeksAway: j - i };
  return null;
}
// His position group's on-field day in Indianapolis (the combine workout
// schedule on the site's calendar) — "Fri Mar 6 · QB · RB · WR".
const WORKOUT_DAY = { QB: "combine-wo-qb", RB: "combine-wo-qb", WR: "combine-wo-qb", TE: "combine-wo-db", CB: "combine-wo-db", S: "combine-wo-db", OT: "combine-wo-ol", OG: "combine-wo-ol", C: "combine-wo-ol", DL: "combine-wo-dl", EDGE: "combine-wo-dl", LB: "combine-wo-dl" };
export function combineDay(pos) {
  const e = eventById(WORKOUT_DAY[pos]);
  return e ? `${dayName(e.date)} ${shortDate(e.date)}` : null;
}

// ── The blocks (user 2026-12-19: "each week should lead up to the next event"): a free week belongs to the event
// it leads up to — football before the all-star game, athletic testing before the combine, a spillover before the
// pro day (try again at anything that went badly), the teams before the draft.
export const PERIODS = {
  football: { key: "football", focus: "football", label: "Football", kicker: (ev) => `ROAD TO THE ${ev.toUpperCase()}`, blurb: "Scouts grade the all-star practices on football. Sharpen your position work." },
  athletic: { key: "athletic", focus: "athletic", label: "Athletic testing", kicker: () => "ROAD TO THE COMBINE", blurb: "Indianapolis is testing: the 40, the jumps, the bench, the cones." },
  retry: { key: "retry", focus: null, label: "Second chances", kicker: () => "ROAD TO YOUR PRO DAY", blurb: "Anything that went badly, you can work on now — and run again at your pro day." },
  teams: { key: "teams", focus: "personality", label: "The teams", kicker: () => "ROAD TO THE DRAFT", blurb: "Visits and interviews. Who you are matters now." },
};
const PERIOD_OF_EVENT = { allStar: "football", combine: "athletic", proDay: "retry", visits: "teams", draft: "teams" };
// The block a week is in (event weeks are in the block they end): { period, next (the event week), weeksAway }.
export function periodOf(weeks, i) {
  const nx = nextEvent(weeks, i);
  if (!nx) return { period: PERIODS.teams, next: null, weeksAway: 0 };
  return { period: PERIODS[PERIOD_OF_EVENT[nx.week.event]] || PERIODS.teams, next: nx.week, weeksAway: nx.weeksAway };
}
