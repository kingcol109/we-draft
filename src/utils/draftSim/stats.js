// src/utils/draftSim/stats.js
//
// Draft Sim usage, for Admin → Mock Draft → Statistics. Counters only — no
// per-visit log to read back — written by anyone running the sim (signed
// in or not), read by admins (firestore.rules):
//   draftSimDaily/{YYYY-MM-DD}   { sims, completed, picks } — sims started,
//                                sims finished, picks users made, by day
//                                (Eastern time); combos / combosDone —
//                                combo drafts (2027 + 2028, back to back)
//                                whose second year started / finished.
//   draftSimPicks/{year}_{team}_{YYYY-MM-DD}
//                                { year, team, day, p: { "{overall}_{playerId}": n } }
//                                — who users took for that team at each pick,
//                                on that day (Eastern time).
//   draftSimTeams/{year}_{YYYY-MM-DD}
//                                { year, day, t: { [team]: n, WATCH: n } } —
//                                the teams users drafted as when they pressed
//                                START THE DRAFT (every team of a multi-team
//                                sim; WATCH: no team, watching the CPU).
// The site's own account (King Cold Sports) isn't counted. Fire-and-forget:
// a failed write never touches the sim.
//
// Picks are batched, not written one by one: countUserPick only tallies in
// memory, and flushPicks writes the tally in one batch — at the end of the
// draft, when the tab's hidden or closed, when the sim unmounts, and every
// FLUSH_AT picks so a long multi-team draft never holds many. That's a few
// writes a draft instead of two a pick, and the shared draftSimDaily doc
// isn't hit on every pick of every user.
import { doc, setDoc, increment, writeBatch } from "firebase/firestore";
import { db } from "../../firebase";

export const STATS_EXCLUDED_UIDS = [
  "pYSpX6IRyHdAlYpFP5NNbQ19ARI3", // nycsportstalk1@gmail.com (King Cold Sports)
];
const counted = (uid) => !STATS_EXCLUDED_UIDS.includes(uid);

// Today in Eastern time, as YYYY-MM-DD.
export const statsDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);

const quietly = (p) => p.catch((e) => console.warn("Draft sim stats:", e?.code || e));

// field: "sims" (a sim started), "completed" (one finished), "picks", or
// "combos" / "combosDone" (a combo draft's second year started / finished).
export function countSim(uid, field) {
  if (!counted(uid)) return;
  quietly(setDoc(doc(db, "draftSimDaily", statsDay()), { [field]: increment(1) }, { merge: true }));
}

// Picks tallied since the last flush: per day, how many (draftSimDaily
// picks) and, per draftSimPicks doc, each "{overall}_{playerId}" count.
const FLUSH_AT = 12;
let pending = { n: 0, days: {}, docs: {} };

// A pick the user made: event is engine makePick's pick event.
export function countUserPick(uid, year, event) {
  if (!counted(uid) || !event?.prospect?.id) return;
  const key = `${event.pick.overall}_${event.prospect.id}`;
  const day = statsDay();
  const id = `${year}_${event.team}_${day}`;
  pending.n += 1;
  pending.days[day] = (pending.days[day] || 0) + 1;
  const d = pending.docs[id] || (pending.docs[id] = { year: String(year), team: event.team, day, p: {} });
  d.p[key] = (d.p[key] || 0) + 1;
  if (pending.n >= FLUSH_AT) flushPicks();
}

// Write the tallied picks (one batch) and start a new tally.
export function flushPicks() {
  if (!pending.n) return;
  const { days, docs } = pending;
  pending = { n: 0, days: {}, docs: {} };
  const batch = writeBatch(db);
  Object.entries(days).forEach(([day, n]) => batch.set(doc(db, "draftSimDaily", day), { picks: increment(n) }, { merge: true }));
  Object.entries(docs).forEach(([id, d]) => batch.set(doc(db, "draftSimPicks", id), {
    year: d.year, team: d.team, day: d.day, p: Object.fromEntries(Object.entries(d.p).map(([k, n]) => [k, increment(n)])),
  }, { merge: true }));
  quietly(batch.commit());
}

// Leaving or hiding the tab mid-draft still counts its picks.
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushPicks);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushPicks(); });
}

// The teams a started sim drafts as (none → WATCH), once per start.
export const WATCH_KEY = "WATCH";
export function countTeams(uid, year, teams) {
  if (!counted(uid)) return;
  const day = statsDay();
  const keys = teams.length ? teams : [WATCH_KEY];
  quietly(setDoc(doc(db, "draftSimTeams", `${year}_${day}`), {
    year: String(year), day, t: Object.fromEntries(keys.map((k) => [k, increment(1)])),
  }, { merge: true }));
}
