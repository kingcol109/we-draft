// scripts/buildMockHub.mjs
//
// Builds compSnapshots/_mockHub — a card's worth of every public written
// mock, for /mocks (src/utils/mockHub.js has the shape). The page reads this
// one doc plus only the mocks changed since `asOf`, instead of every public
// mock whole (~50 KB each with its picks and notes).
//
// Authors: their username only (never an email).
//
// Cost: the public mocks + one users doc per author — a few dozen reads a
// run, every 3 hours (.github/workflows/build-sim-insights.yml).
// Usage:
//   node --env-file=.env scripts/buildMockHub.mjs            # write
//   node --env-file=.env scripts/buildMockHub.mjs --dry-run  # build + report only
import { createRequire } from "module";
import { mockCardOf, MOCK_HUB_DOC } from "../src/utils/mockHub.js";
import { COMP_SNAPSHOT_VERSION } from "../src/utils/historicalStats.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const { FieldValue, Timestamp } = require("firebase-admin/firestore");

const DRY_RUN = process.argv.includes("--dry-run");
const db = getFirestore();

// Taken before reading, so a mock saved mid-build is still "changed since".
const asOf = Timestamp.now();
const snap = await db.collection("mockDrafts").where("visibility", "==", "public").get();
const rows = snap.docs.map((d) => mockCardOf(d.id, d.data())).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
const owners = [...new Set(rows.map((r) => r.ownerId).filter(Boolean))];
const userDocs = owners.length ? await db.getAll(...owners.map((uid) => db.collection("users").doc(uid))) : [];
const authors = Object.fromEntries(userDocs.map((d) => [d.id, (d.exists && d.data().username) || ""]));

const doc = { version: COMP_SNAPSHOT_VERSION, asOf, rows, authors };
const bytes = Buffer.byteLength(JSON.stringify(doc));
console.log(`${rows.length} public mocks, ${owners.length} authors → ${Math.round(bytes / 1024)} KB`);
if (bytes > 900 * 1024) throw new Error("_mockHub would be over Firestore's 1 MB doc limit");

if (DRY_RUN) {
  console.log(JSON.stringify(rows.slice(0, 2), null, 1));
} else {
  await db.collection("compSnapshots").doc(MOCK_HUB_DOC).set({ ...doc, builtAt: FieldValue.serverTimestamp(), builtBy: "schedule" });
  console.log(`Wrote compSnapshots/${MOCK_HUB_DOC}`);
}
process.exit(0);
