// scripts/buildGradeHistory.mjs
//
// Dated community-grade snapshots — gradeHistory/{YYYY-MM-DD} — the "price
// history" behind the stock-style prospect hub WX pages (grade + class rank
// over time, Morningstar-style). What goes in a doc is defined in
// src/utils/snapshotBuilders.js (buildGradeHistoryDoc).
//
// Scheduled runs (.github/workflows/build-grade-history.yml): every Tuesday
// morning and the 1st of each month, as of the moment it runs; the doc id is
// that day's date in Eastern time.
//
// Backfill: dates before we started saving are rebuilt by subtraction —
// each grader's CURRENT grade counts from the day he first graded the player
// (firstEvaluatedAt; falls back to his last save). A grader who changed his
// grade later shows his new grade back to that first day — the old one is
// gone. Marked kind "backfill" / rules "estimate" on the doc.
//
// Cost: every players doc + each player's evaluations (~3k reads), one write
// per date.
//
// Usage (writes PROD unless --dry-run):
//   node --env-file=.env scripts/buildGradeHistory.mjs                 # today, as of now
//   node --env-file=.env scripts/buildGradeHistory.mjs --date 2026-09-01
//   node --env-file=.env scripts/buildGradeHistory.mjs --backfill      # 1st of each month + every Tuesday, 2026-09-01 → yesterday
//   add --dry-run to build + report only; --force to overwrite existing
//   docs on --date/--backfill (scheduled runs always overwrite their day).
import { createRequire } from "module";
import { buildGradeHistoryDoc, buildGradeSeries } from "../src/utils/snapshotBuilders.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

// Classes saved. The hub starts with 2027; 2028 is saved now because its
// history can't be rebuilt well later (re-saves overwrite old grades).
const YEARS = ["2027", "2028", "2029"];
const BACKFILL_FROM = "2026-09-01";
const EVAL_READ_CHUNK = 100;

const argv = process.argv.slice(2);
const DRY_RUN = argv.includes("--dry-run");
const FORCE = argv.includes("--force");
const BACKFILL = argv.includes("--backfill");
const dateArg = argv.includes("--date") ? argv[argv.indexOf("--date") + 1] : null;
const known = new Set(["--dry-run", "--force", "--backfill", "--date", dateArg]);
const unknown = argv.filter((a) => !known.has(a));
if (unknown.length) { console.error(`Unknown argument(s): ${unknown.join(" ")}`); process.exit(1); }
if (dateArg != null && !/^\d{4}-\d{2}-\d{2}$/.test(dateArg)) { console.error("--date needs YYYY-MM-DD"); process.exit(1); }
if (dateArg && BACKFILL) { console.error("Use --date or --backfill, not both."); process.exit(1); }

// Today's date in Eastern time, YYYY-MM-DD.
function etDate(ms = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
}
// Midnight Eastern at the start of a YYYY-MM-DD date, in ms (EDT or EST).
function etMidnightMs(date) {
  const utc = Date.parse(`${date}T00:00:00Z`);
  for (const h of [4, 5]) {
    const ms = utc + h * 3600e3;
    const hour = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(ms);
    if (hour === "00") return ms;
  }
  throw new Error(`No ET midnight for ${date}`);
}

// The dates to build: [{ date, asOfMs, kind }].
function targets() {
  if (dateArg) return [{ date: dateArg, asOfMs: etMidnightMs(dateArg), kind: "backfill" }];
  if (BACKFILL) {
    // The 1st of each month and every Tuesday (the scheduled days), from
    // BACKFILL_FROM up to yesterday — today is the scheduled run's.
    const list = [];
    const today = etDate();
    for (let ms = Date.parse(`${BACKFILL_FROM}T12:00:00Z`); ; ms += 86400e3) {
      const date = new Date(ms).toISOString().slice(0, 10);
      if (date >= today) break;
      if (date.endsWith("-01") || new Date(ms).getUTCDay() === 2) list.push({ date, asOfMs: etMidnightMs(date), kind: "backfill" });
    }
    return list;
  }
  return [{ date: etDate(), asOfMs: Date.now(), kind: "scheduled" }];
}

async function main() {
  const db = getFirestore();
  const playerSnap = await db.collection("players").get();
  const players = playerSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const evalsByPlayerId = {};
  let evalDocs = 0;
  for (let i = 0; i < playerSnap.docs.length; i += EVAL_READ_CHUNK) {
    const chunk = playerSnap.docs.slice(i, i + EVAL_READ_CHUNK);
    const snaps = await Promise.all(chunk.map((d) => d.ref.collection("evaluations").select("grade", "updatedAt", "uid", "playerId", "firstEvaluatedAt").get()));
    snaps.forEach((snap, j) => { evalsByPlayerId[chunk[j].id] = snap.docs.map((e) => e.data()); evalDocs += snap.size; });
  }
  console.log(`${players.length} players, ${evalDocs} evaluations`);

  const built = [];
  for (const { date, asOfMs, kind } of targets()) {
    const ref = db.collection("gradeHistory").doc(date);
    if (kind === "backfill" && !FORCE && !DRY_RUN && (await ref.get()).exists) {
      console.log(`${date}: exists — skipped (--force to overwrite)`);
      continue;
    }
    const years = buildGradeHistoryDoc({ players, evalsByPlayerId, years: YEARS, asOfMs, estimate: kind === "backfill" });
    const size = Math.round(Buffer.byteLength(JSON.stringify(years)) / 1024);
    const summary = YEARS.map((y) => {
      const top = Object.entries(years[y].rows).find(([, r]) => r[2] === 1);
      const name = top ? players.find((p) => p.id === top[0]) : null;
      return `${y} ${years[y].count} graded${name ? ` (No. 1 ${name.First} ${name.Last} ${top[1][0]}, ${top[1][1]} graders)` : ""}`;
    }).join("; ");
    console.log(`${date} as of ${new Date(asOfMs).toISOString()} [${kind}] ${size}KB — ${summary}`);
    if (DRY_RUN) { built.push({ date, years }); continue; }
    await ref.set({ date, asOfMs, kind, rules: kind === "backfill" ? "estimate: current grades from first evaluation (gradeWindow, today's rules)" : "gradeWindow (today's rules)", years, builtAt: FieldValue.serverTimestamp() });
    built.push({ date, years });
  }

  // Each player's series across every dated doc (gradeSeries/{playerId}) —
  // what his news page reads. Rebuilt whole every run (a few hundred small
  // writes); in a dry run, from the stored docs plus what was just built.
  const stored = (await db.collection("gradeHistory").get()).docs.map((d) => ({ date: d.id, years: d.get("years") }));
  const byDate = new Map(stored.map((h) => [h.date, h]));
  built.forEach((h) => byDate.set(h.date, h));
  const series = buildGradeSeries([...byDate.values()]);
  const ids = Object.keys(series);
  console.log(`gradeSeries: ${ids.length} players across ${byDate.size} dates`);
  if (DRY_RUN) { console.log("Dry run — nothing written."); return; }
  for (let i = 0; i < ids.length; i += 400) {
    const batch = db.batch();
    ids.slice(i, i + 400).forEach((id) => batch.set(db.collection("gradeSeries").doc(id), { ...series[id], builtAt: FieldValue.serverTimestamp() }));
    await batch.commit();
  }
  console.log(`Wrote ${ids.length} gradeSeries docs.`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
