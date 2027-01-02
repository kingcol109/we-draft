// scripts/buildPortalInsights.mjs
//
// The Portal Sim's Community → Insights (compSnapshots/_portal_insights):
// this week and all time, from every finished run. One read a run; on the
// Draft Sim insights' schedule (.github/workflows/build-sim-insights.yml).
//   node --env-file=.env scripts/buildPortalInsights.mjs [--dry]
import { createRequire } from "node:module";
import { INSIGHTS_DOC, summarize } from "../src/utils/portalSim/insights.js";

const { getFirestore } = createRequire(import.meta.url)("./firebaseAdmin");
const db = getFirestore();
const at = Date.now();
const snap = await db.collection("portalSimResults").select("team", "school", "frequency", "n", "spent", "signings", "createdAt").get();
// (Crazy runs never count: publicSims.js recordPortalResult.)
const runs = snap.docs.map((d) => d.data()).filter((r) => r.team && r.frequency !== "crazy");
const out = { week: summarize(runs.filter((r) => (r.createdAt?.toMillis?.() || 0) >= at - 7 * 86400000)), all: summarize(runs) };
const data = JSON.stringify(out);
if (!process.argv.includes("--dry")) await db.collection("compSnapshots").doc(INSIGHTS_DOC).set({ at, data });
const top = (x) => x.ins.topPlayers.slice(0, 3).map((p) => [p.name, p.n]);
console.log(JSON.stringify({ week: out.week.totals, all: out.all.totals, topWeek: top(out.week), topAll: top(out.all), kb: Math.round(data.length / 1024) }));
process.exit(0);
