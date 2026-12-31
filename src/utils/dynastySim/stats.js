// src/utils/dynastySim/stats.js
//
// Dynasty Draft Sim usage (user, 2026-12-31): drafts started and finished,
// by class. Kept apart from the Draft Sim's counters (draftSim/stats.js) so
// fantasy drafts never show up in its "sims run" or the fan data. Counters
// only, written by anyone (signed in or not), read by admins
// (firestore.rules; Admin → Mock Draft → Statistics) — a dynasty draft still
// isn't saved, streaked or badged.
//   dynastyDaily/{YYYY-MM-DD}  { started2027, done2027, started2028, … } — Eastern time
// A new class year needs its two fields added to firestore.rules.
import { doc, setDoc, increment } from "firebase/firestore";
import { db } from "../../firebase";
import { statsDay, STATS_EXCLUDED_UIDS } from "../draftSim/stats";

// what: "started" or "done".
export function countDynasty(uid, year, what) {
  if (STATS_EXCLUDED_UIDS.includes(uid)) return;
  setDoc(doc(db, "dynastyDaily", statsDay()), { [`${what}${year}`]: increment(1) }, { merge: true })
    .catch((e) => console.warn("Dynasty stats:", e?.code || e));
}
