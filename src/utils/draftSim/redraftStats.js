// src/utils/draftSim/redraftStats.js
//
// Re-draft usage (user, 2026-12-26): which players fans take at each pick
// when they re-draft a past class — the stats shown on the /draft/{year}
// reference pages, and later the yearly Community Redraft. Kept apart from
// the Draft Sim's own counters (stats.js) so a re-draft never shows up in
// the weekly mock's fan pull, the Instagram fans' week or "sims run".
// Counters only, written by anyone (signed in or not), read by admins
// (firestore.rules); a re-draft still isn't saved, posted, streaked or
// badged — only counted.
//   redraftDaily/{YYYY-MM-DD}    { runs, completed, picks } — Eastern time
//   redraftTeams/{year}_{YYYY-MM-DD}
//                                { year, day, t: { [team]: n, WATCH: n },
//                                  b: { [board]: n } } — teams re-drafted
//                                as at START, and the board each run used
//   redraftPicks/{year}_{team}_{YYYY-MM-DD}
//                                { year, team, day, p: { "{overall}_{playerId}": n } }
// Batched like stats.js: picks tally in memory and go out in one write at
// the end, on leaving or hiding the tab, and every FLUSH_AT picks.
import { doc, setDoc, increment, writeBatch } from "firebase/firestore";
import { db } from "../../firebase";
import { statsDay, STATS_EXCLUDED_UIDS, WATCH_KEY } from "./stats";

const counted = (uid) => !STATS_EXCLUDED_UIDS.includes(uid);
const quietly = (p) => p.catch((e) => console.warn("Re-draft stats:", e?.code || e));
const BOARDS = ["fun", "hindsight", "community"];

// A re-draft started: one run, the teams it drafts as (none → WATCH) and its board.
export function countRedraftRun(uid, year, teams, board) {
  if (!counted(uid)) return;
  const day = statsDay();
  quietly(setDoc(doc(db, "redraftDaily", day), { runs: increment(1) }, { merge: true }));
  const keys = teams.length ? teams : [WATCH_KEY];
  quietly(setDoc(doc(db, "redraftTeams", `${year}_${day}`), {
    year: String(year), day,
    t: Object.fromEntries(keys.map((k) => [k, increment(1)])),
    b: { [BOARDS.includes(board) ? board : "other"]: increment(1) },
  }, { merge: true }));
}

// A re-draft finished.
export function countRedraftDone(uid) {
  if (!counted(uid)) return;
  flushRedraftPicks();
  quietly(setDoc(doc(db, "redraftDaily", statsDay()), { completed: increment(1) }, { merge: true }));
}

const FLUSH_AT = 12;
let pending = { n: 0, days: {}, docs: {} };

// A pick the user made in a re-draft: event is engine makePick's pick event.
export function countRedraftPick(uid, year, event) {
  if (!counted(uid) || !event?.prospect?.id) return;
  const key = `${event.pick.overall}_${event.prospect.id}`;
  const day = statsDay();
  const id = `${year}_${event.team}_${day}`;
  pending.n += 1;
  pending.days[day] = (pending.days[day] || 0) + 1;
  const d = pending.docs[id] || (pending.docs[id] = { year: String(year), team: event.team, day, p: {} });
  d.p[key] = (d.p[key] || 0) + 1;
  if (pending.n >= FLUSH_AT) flushRedraftPicks();
}

export function flushRedraftPicks() {
  if (!pending.n) return;
  const { days, docs } = pending;
  pending = { n: 0, days: {}, docs: {} };
  const batch = writeBatch(db);
  Object.entries(days).forEach(([day, n]) => batch.set(doc(db, "redraftDaily", day), { picks: increment(n) }, { merge: true }));
  Object.entries(docs).forEach(([id, d]) => batch.set(doc(db, "redraftPicks", id), {
    year: d.year, team: d.team, day: d.day, p: Object.fromEntries(Object.entries(d.p).map(([k, n]) => [k, increment(n)])),
  }, { merge: true }));
  quietly(batch.commit());
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushRedraftPicks);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushRedraftPicks(); });
}
