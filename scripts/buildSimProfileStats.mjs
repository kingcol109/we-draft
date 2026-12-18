// scripts/buildSimProfileStats.mjs
//
// Builds compSnapshots/simProfileStats_{year} — what every Sim Profile is
// measured against (src/utils/draftSim/profileStats.js): the percentile
// cutoffs (sims, picks, average grade, best streak), each player's
// "higher on him than N% of drafters" cutoffs, and the co-picks behind
// "players you're missing". Counts and cutoffs only — no uids, no names
// of users.
//
// Cost: every users/{uid}/simProfile doc (the class docs, the streak and
// the badges doc — about 3 reads a signed-in sim player), once a week
// (.github/workflows/build-sim-profile-stats.yml; user, 2026-12-18: none
// of it needs to be instant).
// Usage:
//   node --env-file=.env scripts/buildSimProfileStats.mjs            # write
//   node --env-file=.env scripts/buildSimProfileStats.mjs --dry-run  # build + report only
import { createRequire } from "module";
import { buildProfileStats, profileStatsDoc } from "../src/utils/draftSim/profileStats.js";
import { SIM_YEARS } from "../src/utils/draftSim/years.js";
import { COMP_SNAPSHOT_VERSION } from "../src/utils/historicalStats.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

const DRY_RUN = process.argv.includes("--dry-run");
const db = getFirestore();

const snap = await db.collectionGroup("simProfile").get();
const byYear = Object.fromEntries(SIM_YEARS.map((y) => [String(y), []]));
const streaks = {};
snap.docs.forEach((d) => {
  const uid = d.ref.parent.parent?.id;
  if (!uid) return;
  if (d.id === "streak") streaks[uid] = d.data();
  else if (byYear[d.id]) byYear[d.id].push({ uid, data: d.data() });
});
console.log(`${snap.size} simProfile docs read`);

for (const y of SIM_YEARS) {
  const stats = buildProfileStats(byYear[String(y)], streaks, y);
  const kb = Math.round(Buffer.byteLength(JSON.stringify(stats)) / 1024);
  console.log(`${profileStatsDoc(y)}: ${stats.n} profiles, ${stats.shareN} with shares, ${Object.keys(stats.guys).length} players, ${Object.keys(stats.co).length} with co-picks, ${kb}KB`);
  if (kb > 900) { console.error(`  too big for one doc (${kb}KB) — not written`); continue; }
  if (DRY_RUN) {
    console.log(`  sims cutoffs (10/50/90): ${[9, 49, 89].map((i) => stats.dist.sims[i]).join(" / ")}`);
    continue;
  }
  await db.collection("compSnapshots").doc(profileStatsDoc(y)).set({ version: COMP_SNAPSHOT_VERSION, ...stats, builtAt: FieldValue.serverTimestamp() });
  console.log(`  wrote compSnapshots/${profileStatsDoc(y)}`);
}
process.exit(0);
