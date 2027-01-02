// scripts/buildPortalMock.mjs
//
// Plays and publishes the mock portal (server/portal/mock.js), then
// refreshes the team pages' fan lists so they carry it.
//
//   node --env-file=.env scripts/buildPortalMock.mjs             200 runs, written
//   node --env-file=.env scripts/buildPortalMock.mjs --runs 40
//   node --env-file=.env scripts/buildPortalMock.mjs --release     a new edition now (they come out on their own on Mondays)
//   node --env-file=.env scripts/buildPortalMock.mjs --dry --out mock.json   nothing written to the site
//
// The runs are split over the machine's cores (up to --workers, default 4).
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import os from "node:os";
import fs from "node:fs";
import { runOnce } from "../src/utils/portalSim/fanMock.js";

if (!isMainThread) {
  const { job, seeds } = workerData;
  parentPort.postMessage(seeds.map((s) => runOnce(job.data, job.fans, s)));
} else {
  const require = createRequire(import.meta.url);
  const args = process.argv.slice(2);
  const arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
  const dry = args.includes("--dry");
  const runs = Number(arg("--runs", 200));
  const { getFirestore } = require("./firebaseAdmin");
  const { prepareMock, finishMock } = require("../server/portal/mock");
  const db = getFirestore();
  const t0 = Date.now();
  const prep = await prepareMock(db);
  const cores = Math.max(1, Math.min(Number(arg("--workers", 4)), os.cpus().length));
  const seeds = Array.from({ length: runs }, (_, i) => 7919 * (i + 1) + 13);
  const played = (await Promise.all(Array.from({ length: cores }, (_, w) => new Promise((resolve, reject) => {
    const mine = seeds.filter((_x, i) => i % cores === w);
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { job: prep.job, seeds: mine } });
    worker.on("message", resolve);
    worker.on("error", reject);
  })))).flat();
  const { doc, ...sum } = await finishMock(db, prep, played, { dry, release: args.includes("--release") });
  if (arg("--out", "")) fs.writeFileSync(arg("--out", ""), JSON.stringify(doc));
  console.log(JSON.stringify({ ...sum, runs, cores, seconds: Math.round((Date.now() - t0) / 1000), dry }));
  if (!dry) {
    const { buildPortalPages } = require("../server/portal/public");
    const r = await buildPortalPages(db, { fansOnly: true });
    console.log(`fans on ${r.fanTeams} team pages`);
  }
  process.exit(0);
}
