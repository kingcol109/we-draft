// scripts/fillNflTargetsFromSim.mjs
//
// Fills every NFL team's WX targets list (nflTargets/{TEAM}, utils/
// nflTargets.js) from the Draft Sim and publishes it (user, 2026-12-18 —
// "fill from sim and publish every team automatically"): the same fill as
// Admin → WX → NFL Targets' "Fill from sim" (utils/draftSim/targets.js
// fillTargets — each pick's top target to Featured, the rest to the list,
// round target set), into the OPEN slots only: players already on a team's
// list stay where they are, with their notes. Names/slugs come from the
// players docs (as the editor's save does). Staff fit (teamTargets_{TEAM})
// is the tiebreak.
// Reads: compSnapshots simIndex_{year} + 32 × (simTeam, teamTargets,
// nflTargets) + the picked players. Writes: nflTargets/{TEAM} × 32.
// Usage:
//   node --env-file=.env scripts/fillNflTargetsFromSim.mjs --dry-run   # report only
//   node --env-file=.env scripts/fillNflTargetsFromSim.mjs             # write + publish
//   ... --no-publish   fill without publishing; --team=NYJ  one team
import { createRequire } from "module";
import { parseIndex, parseTable, pickTargets, fillTargets } from "../src/utils/draftSim/targets.js";
import { simTeamDoc, simIndexDoc } from "../src/utils/draftSim/insights.js";
import { TARGETS_YEAR, NFL_TARGETS_DOC, FEATURED_MAX, LIST_MAX } from "../src/utils/nflTargets.js";
import { NFL_TEAMS } from "../src/utils/coachHistory.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

const DRY_RUN = process.argv.includes("--dry-run");
const PUBLISH = !process.argv.includes("--no-publish");
const ONLY = (process.argv.find((a) => a.startsWith("--team=")) || "").slice(7).toUpperCase();
const db = getFirestore();
const snaps = db.collection("compSnapshots");

const indexDoc = (await snaps.doc(simIndexDoc(TARGETS_YEAR)).get()).data();
const index = parseIndex(indexDoc);
if (!index.length) { console.error(`No ${simIndexDoc(TARGETS_YEAR)} — run scripts/buildSimInsights.mjs first.`); process.exit(1); }
const byOrder = (l) => [...(l || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const renumber = (l) => l.map((r, i) => ({ ...r, order: i }));

const teams = Object.keys(NFL_TEAMS).filter((t) => !ONLY || t === ONLY).sort();
for (const team of teams) {
  const [simSnap, fitSnap, curSnap] = await Promise.all([
    snaps.doc(simTeamDoc(TARGETS_YEAR, team)).get(),
    snaps.doc(`teamTargets_${team}`).get(),
    db.collection(NFL_TARGETS_DOC).doc(team).get(),
  ]);
  const sim = simSnap.data();
  if (!sim?.table || !sim?.held) { console.log(`${team}: no sim table yet — skipped`); continue; }
  const fits = Object.fromEntries((fitSnap.data()?.rows || []).filter((r) => String(r.E) === TARGETS_YEAR).map((r) => [r.i, r.s]));
  const cur = curSnap.exists ? curSnap.data() : {};
  const featured = byOrder(cur.featured);
  const list = byOrder(cur.list);
  const have = new Set([...featured, ...list].map((r) => r.id));
  const groups = pickTargets({ held: sim.held, table: parseTable(sim.table), players: index, fits });
  const add = fillTargets(groups, { have, featuredRoom: Math.max(0, FEATURED_MAX - featured.length), listRoom: Math.max(0, LIST_MAX - list.length) });
  const ids = [...add.featured, ...add.list].map((p) => p.id);
  const docs = ids.length ? await db.getAll(...ids.map((id) => db.collection("players").doc(id))) : [];
  const pl = Object.fromEntries(docs.filter((d) => d.exists).map((d) => [d.id, d.data()]));
  const entry = (p) => {
    const d = pl[p.id] || {};
    const [first, ...rest] = String(p.name || "").split(" ");
    return { id: p.id, slug: d.Slug || p.slug || "", first: d.First ?? first, last: d.Last ?? rest.join(" "), pos: d.Position || p.pos || "", school: d.School || p.school || "", note: "", day: p.day };
  };
  const nextFeatured = renumber([...featured, ...add.featured.map(entry)]);
  const nextList = renumber([...list, ...add.list.map(entry)]);
  const publish = PUBLISH && nextFeatured.length > 0;
  console.log(`${team}: ${featured.length}+${add.featured.length} featured, ${list.length}+${add.list.length} list${publish ? " → publish" : ""} | ${nextFeatured.map((r) => `${r.first} ${r.last}`).join(", ")}`);
  if (DRY_RUN) continue;
  await db.collection(NFL_TARGETS_DOC).doc(team).set({
    year: TARGETS_YEAR, team, intro: cur.intro || "", published: publish || !!cur.published,
    featured: nextFeatured, list: nextList, updatedAt: FieldValue.serverTimestamp(),
    ...(cur.publishedAt ? { publishedAt: cur.publishedAt } : publish ? { publishedAt: FieldValue.serverTimestamp() } : {}),
  });
}
console.log(DRY_RUN ? "Dry run — nothing written." : `Wrote ${teams.length} nflTargets docs.`);
process.exit(0);
