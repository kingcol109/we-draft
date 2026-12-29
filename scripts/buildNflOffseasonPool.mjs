// scripts/buildNflOffseasonPool.mjs
//
// The NFL Offseason Sim's player pool (src/utils/offseasonSim/) — every
// player on an NFL roster who has a contract on Over The Cap, with what the
// sim needs to value him and pay him. ADMIN ONLY: the contract data comes
// from nflverse's OTC scrape and We-Draft.com has no license for it yet
// (user, 2026-12-12), so it's written to offseason/nflFaPool — the
// `offseason` collection is admin-read-only in firestore.rules.
//
// The pool itself is built in scripts/lib/nflOffseasonPool.mjs (shared with
// scripts/backtestNflOffseason.mjs, which scores the sim against past
// offseasons). Sources (nflverse-data GitHub releases, parquet):
// contracts/historical_contracts, rosters/roster_{season},
// snap_counts/{season, season-1}, nflverse/nfldata games.csv; plus
// nflPlayerGrades (We-Draft.com's own admin grades) as a nudge.
//
// offseason/nflFaPool: { season (the offseason, e.g. 2027), played, builtAt,
//   asOf, cap (that league year's cap, $M — a projection until announced),
//   cols: [...], rows: [[...]] (one per player, see COLS),
//   teams: { [abbr]: { w, l, t } },
//   market: { [pos]: [APY $M at percentile 0, 5, …, 100] } — veteran deals
//     signed in the last three league years, as cap shares × this cap,
//   tags: { [pos]: franchise tag $M }, tenders: [RFA $M: ROFR, 2nd, 1st] }
//
// Run:
//   node scripts/buildNflOffseasonPool.mjs                 dry run: stats + JSON file
//   node scripts/buildNflOffseasonPool.mjs --season 2026   the season just played (default 2026)
//   node scripts/buildNflOffseasonPool.mjs --cap 320       the coming league year's cap, $M (default 320)
//   node scripts/buildNflOffseasonPool.mjs --out FILE      JSON to FILE (default next to the cache)
//   node scripts/buildNflOffseasonPool.mjs --cache DIR     keep the downloads in DIR
//   node -r dotenv/config scripts/buildNflOffseasonPool.mjs --grades   blend in nflPlayerGrades (reads Firestore)
//   node -r dotenv/config scripts/buildNflOffseasonPool.mjs --write    grades + write offseason/nflFaPool
// (--grades/--write need .env's Firebase admin credentials; nothing is written without --write.)
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { makeLoader, loadSources, buildPool, nameKey } from "./lib/nflOffseasonPool.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const SEASON = Number(opt("--season")) || 2026; // the season just played
const CAP = Number(opt("--cap")) || 320; // the 2027 cap (projection)
const CACHE = opt("--cache") || path.join(os.tmpdir(), "wd-nflverse");
const OUT = opt("--out") || path.join(CACHE, `nflFaPool_${SEASON + 1}.json`);
void nameKey;

async function main() {
  const t0 = Date.now();
  console.log(`nflverse → offseason ${SEASON + 1} pool (cache ${CACHE})`);
  const src = await loadSources(makeLoader(CACHE), SEASON);

  // We-Draft.com's own grades (Admin → Research), when the script can read them.
  const grades = {};
  if (flag("--write") || flag("--grades")) {
    const require = createRequire(import.meta.url);
    const db = require("./firebaseAdmin").getFirestore();
    const snap = await db.collection("nflPlayerGrades").get();
    snap.docs.forEach((d) => { const g = d.data(); if (g.k && g.grade) grades[`${g.k}|${g.team}`] = g.grade; });
    console.log(`admin grades: ${snap.size}`);
  }

  const { doc } = buildPool(src, { season: SEASON, current: true, grades, capNext: CAP });
  const json = JSON.stringify(doc);
  fs.writeFileSync(OUT, json);

  // Report.
  const C = Object.fromEntries(doc.cols.map((c, i) => [c, i]));
  const rows = doc.rows;
  const exp = rows.filter((x) => x[C.end] === SEASON);
  const rights = { erfa: exp.filter((x) => x[C.acc] <= 2).length, rfa: exp.filter((x) => x[C.acc] === 3).length };
  console.log(`players ${rows.length}, expiring ${exp.length} (ERFA ${rights.erfa}, RFA ${rights.rfa}, UFA ${exp.length - rights.erfa - rights.rfa}); size ${(json.length / 1024).toFixed(0)} KB → ${OUT}`);
  console.log(`cap $${doc.cap}M; RFA tenders ${doc.tenders.map((v) => `$${v}M`).join(" / ")}`);
  console.log("tags:", Object.entries(doc.tags).map(([p, v]) => `${p} $${v}M`).join(", "));
  console.log("market median / 90th / top:", Object.entries(doc.market).map(([p, m]) => `${p} ${m[10]}/${m[18]}/${m[20]}`).join(", "));
  const top = exp.slice().sort((a, b) => b[C.r] - a[C.r]).slice(0, 20);
  console.log("top expiring:", top.map((x) => `${x[C.n]} ${x[C.pos]} ${x[C.team]} r${x[C.r]}`).join(" | "));

  if (flag("--write")) {
    if (json.length > 1000000) throw new Error(`pool is ${json.length} bytes — over Firestore's 1 MB doc limit`);
    const require = createRequire(import.meta.url);
    const { FieldValue } = require("firebase-admin/firestore");
    const db = require("./firebaseAdmin").getFirestore();
    await db.collection("offseason").doc("nflFaPool").set({ ...doc, rows: rows.map((row) => JSON.stringify(row)), builtAt: FieldValue.serverTimestamp() });
    console.log("wrote offseason/nflFaPool");
  }
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main().catch((e) => { console.error(e); process.exit(1); });
