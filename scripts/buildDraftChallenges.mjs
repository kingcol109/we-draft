// scripts/buildDraftChallenges.mjs — the Daily Draft's leaderboards.
//
// For today's and recent challenges: reads the day's entries, works out
// every entrant's social score (src/utils/draftChallenge/scoring.js —
// settles as more people finish) and writes
//   compSnapshots/draftChallenge_{date}  { date, n, settled, rows: [[username,
//     raw, social, letter, socialRank]] (raw order, top ROWS_MAX), builtAt }
//   compSnapshots/draftChallengeIndex    { items: [{ date, title, theme, teams, n }] }
// and closes days that have ended (status scheduled → closed). Raw scores
// are the browser's (create-only, 0–1000 by rules); a later version can
// replay the day's seed with the stored picks to check them.
//
// Cost: the entries of the days it builds (one read each) + the challenge
// docs; run every 3 hours with the sim insights (build-sim-insights.yml).
// Usage:
//   node --env-file=.env scripts/buildDraftChallenges.mjs            # write
//   node --env-file=.env scripts/buildDraftChallenges.mjs --dry-run  # build + report only
import { createRequire } from "module";
import { socialScores } from "../src/utils/draftChallenge/scoring.js";
import { etDate, addDays } from "../src/utils/draftChallenge/challenges.js";
import { COMP_SNAPSHOT_VERSION } from "../src/utils/historicalStats.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

const DRY_RUN = process.argv.includes("--dry-run");
// Late finishers still move yesterday's social scores, so rebuild a couple of days back.
const REBUILD_DAYS = 2;
const ROWS_MAX = 200;
const INDEX_MAX = 90;
const db = getFirestore();
const today = etDate();

const recent = await db.collection("draftChallenges").where("date", ">=", addDays(today, -INDEX_MAX)).where("date", "<=", today).get();
const challenges = recent.docs.map((d) => d.data()).filter((c) => c.status === "scheduled" || c.status === "closed");
const counts = {};
for (const c of challenges.filter((x) => x.date >= addDays(today, -REBUILD_DAYS))) {
  const snap = await db.collection("draftChallengeEntries").where("date", "==", c.date).get();
  const entries = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const { scores, n, settled } = socialScores(entries);
  counts[c.date] = n;
  const rows = entries
    .map((e) => [e.username || "", e.raw || 0, scores[e.id]?.social ?? null, e.letter || null, scores[e.id]?.rank ?? null])
    .sort((a, b) => b[1] - a[1])
    .slice(0, ROWS_MAX);
  console.log(`${c.date}: ${n} entries${settled ? "" : " (social provisional)"}; top raw ${rows[0]?.[1] ?? "—"}`);
  if (DRY_RUN) continue;
  await db.collection("compSnapshots").doc(`draftChallenge_${c.date}`).set({ version: COMP_SNAPSHOT_VERSION, date: c.date, n, settled, rows, builtAt: FieldValue.serverTimestamp() });
  if (c.date < today && c.status === "scheduled") await db.collection("draftChallenges").doc(c.date).set({ status: "closed" }, { merge: true });
}

// The archive: closed and past days, newest first (counts carried from the last build).
const prior = (await db.collection("compSnapshots").doc("draftChallengeIndex").get()).data()?.items || [];
const priorN = Object.fromEntries(prior.map((it) => [it.date, it.n]));
const items = challenges.filter((c) => c.date < today)
  .sort((a, b) => b.date.localeCompare(a.date))
  .map((c) => ({ date: c.date, title: c.title || "", theme: c.theme || "", teams: c.teams || [], n: counts[c.date] ?? priorN[c.date] ?? 0 }));
console.log(`Index: ${items.length} past challenges`);
if (!DRY_RUN) await db.collection("compSnapshots").doc("draftChallengeIndex").set({ version: COMP_SNAPSHOT_VERSION, items, builtAt: FieldValue.serverTimestamp() });
process.exit(0);
