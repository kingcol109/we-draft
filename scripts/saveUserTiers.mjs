// scripts/saveUserTiers.mjs
//
// Saves how many accounts were Stars, Active, Inactive and Dogs on each
// finished day (src/utils/userTiers.js) for Admin → Users' trend graph:
//   siteDailyAccounts/{YYYY-MM-DD}.tiers  { star, active, inactive, dog }
// Saved so history stays put: an evaluation keeps only its latest save
// date, so re-saving one would quietly change past Stars. Only finished
// days — visitors may write only `u` on today's doc (firestore.rules).
//
// Runs with the grade snapshots (.github/workflows/build-grade-snapshots.yml);
// fills any of the last 40 days not saved yet, and stops right away when
// there are none.
//
//   node -r dotenv/config scripts/saveUserTiers.mjs [--dry]
import { createRequire } from "module";
import { TIER_RULES, tierCounts, firstTierDay, etDay, shiftDay } from "../src/utils/userTiers.js";

const { getFirestore } = createRequire(import.meta.url)("./firebaseAdmin");
const LOOKBACK = 40;
const EXCLUDED = ["pYSpX6IRyHdAlYpFP5NNbQ19ARI3"]; // draftSim/stats.js STATS_EXCLUDED_UIDS
const dry = process.argv.includes("--dry");
const toMs = (v) => (v?.toMillis ? v.toMillis() : v ? Date.parse(v) || 0 : 0);

async function main() {
  const db = getFirestore();
  const col = db.collection("siteDailyAccounts");
  const today = etDay(Date.now());
  const since = shiftDay(today, -(LOOKBACK + TIER_RULES.days));
  const [firstSnap, daysSnap] = await Promise.all([col.orderBy("__name__").limit(1).get(), col.where("__name__", ">=", since).get()]);
  const trackedFrom = firstSnap.docs[0]?.id;
  if (!trackedFrom) return console.log("No visit days yet.");
  const saved = new Set(daysSnap.docs.filter((d) => d.data().tiers).map((d) => d.id));
  const missing = [];
  for (let d = [firstTierDay(trackedFrom), shiftDay(today, -LOOKBACK)].sort()[1]; d < today; d = shiftDay(d, 1)) if (!saved.has(d)) missing.push(d);
  if (!missing.length) return console.log("User tiers: every day is saved.");

  const [usersSnap, evalsSnap] = await Promise.all([
    db.collection("users").select("isDummy", "createdAt", "lastActiveAt").get(),
    db.collectionGroup("evaluations").select("updatedAt").get(),
  ]);
  const visitDays = {};
  daysSnap.docs.forEach((d) => Object.keys(d.data().u || {}).forEach((uid) => (visitDays[uid] ??= []).push(d.id)));
  const evalDays = {};
  evalsSnap.docs.forEach((d) => {
    const owner = d.ref.parent.parent;
    const ms = toMs(d.data().updatedAt);
    if (owner?.parent.id === "users" && ms) (evalDays[owner.id] ??= []).push(etDay(ms));
  });
  const users = usersSnap.docs.filter((d) => !d.data().isDummy && !EXCLUDED.includes(d.id)).map((d) => {
    const joined = toMs(d.data().createdAt);
    const seen = toMs(d.data().lastActiveAt);
    return { id: d.id, joinedDay: joined ? etDay(joined) : null, lastActiveDay: seen ? etDay(seen) : null };
  });
  const batch = db.batch();
  missing.forEach((day) => {
    const tiers = tierCounts({ users, visitDays, evalDays, day, trackedFrom });
    console.log(day, JSON.stringify(tiers));
    batch.set(col.doc(day), { tiers }, { merge: true });
  });
  if (!dry) await batch.commit();
  console.log(`${dry ? "Would save" : "Saved"} ${missing.length} day${missing.length === 1 ? "" : "s"}.`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
