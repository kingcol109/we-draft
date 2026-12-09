// scripts/buildMockHistory.mjs
//
// Rebuilds compSnapshots/weeklyMockHistory_{year} — every published Weekly
// Mock week of a class and where each player went in it (src/utils/
// mockHistory.js), what the player news pages read. Admin → Weekly Mock
// rebuilds it on every Publish; this is the backfill / backstop.
//
// Cost: one read per weekly mock doc of each class, one write per class.
// Usage (writes PROD unless --dry-run):
//   node --env-file=.env scripts/buildMockHistory.mjs [--dry-run]
import { createRequire } from "module";
import { buildMockHistory, mockHistoryDocId } from "../src/utils/mockHistory.js";
import { COMP_SNAPSHOT_VERSION } from "../src/utils/historicalStats.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

const YEARS = ["2027", "2028", "2029"]; // utils/weeklyMockNews.js WEEKLY_YEARS
const argv = process.argv.slice(2);
const unknown = argv.filter((a) => a !== "--dry-run");
if (unknown.length) { console.error(`Unknown argument(s): ${unknown.join(" ")}`); process.exit(1); }
const DRY_RUN = argv.includes("--dry-run");

const db = getFirestore();
for (const year of YEARS) {
  const snap = await db.collection("weeklyMocks").where("year", "==", year).get();
  const h = buildMockHistory(snap.docs.map((d) => ({ id: d.id, ...d.data() })), year);
  console.log(`${mockHistoryDocId(year)}: ${h.weeks.length} weeks, ${Object.keys(h.players).length} players, ${Math.round(Buffer.byteLength(JSON.stringify(h)) / 1024)}KB`);
  if (!DRY_RUN) await db.collection("compSnapshots").doc(mockHistoryDocId(year)).set({ version: COMP_SNAPSHOT_VERSION, ...h, builtAt: FieldValue.serverTimestamp() });
}
console.log(DRY_RUN ? "Dry run — nothing written." : "Done.");
process.exit(0);
