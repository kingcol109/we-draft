// scripts/buildSimGamesSnapshot.mjs
//
// Builds compSnapshots/simGames — every Draft Sim prospect's standout game
// this season ({ line: "4 sacks", opp: "Tennessee" }), for Isaac Walker's
// big-game takes. Without it the sim looks each drafted player up as he's
// picked (his cfbdPlayers link, then up to 20 game-log docs) — ~3–4.5k reads
// over a full seven-round sim at Normal speed. With it: one read a session
// (utils/draftSim/data.js loadBestGame). Scored by the sim's own bestGame
// (utils/draftSim/bestGame.js), so a game reads the same either way.
//
//   { version, season, rows: { [playerId]: { line, opp } },
//     stats: { [slug]: { leaders, lines } }, builtAt }
//
// stats: the sim prospects' season stats and national leader spots, from
// cfbLeaders/current + tables (utils/draftSim/cfbStatsIndex.js, the same
// code the sim falls back to) — so a sim reads them here instead of
// downloading both cfbLeaders docs (~470 KB, every FBS player). Two more
// reads a run.
//
// honors: each prospect's national awards (awards/_byAthlete, through his
// ESPN id on playerPhotos) and All-America / all-conference teams
// (honors/_byCfbd through his CFBD links, honors/_byPlayer) — baked into
// his stats entry as `honors` (utils/draftSim/honors.js) for Walter
// Donaldson's award takes. ~10 more reads a run.
//
// Only players with a big game are in rows; the sim treats a missing one as
// "no big game", same as before. Prospects: every class the sim drafts
// (SIM_YEARS), linked to CFBD ("verified" / "suggested").
//
// Cost: the linked cfbdPlayers docs (~1,300) + each sim prospect's games
// this season (~5 each so far) — about 5–10k reads a run, once a week
// (.github/workflows/build-sim-games.yml, after Saturday's games).
// Usage:
//   node --env-file=.env scripts/buildSimGamesSnapshot.mjs            # write
//   node --env-file=.env scripts/buildSimGamesSnapshot.mjs --dry-run  # build + report only
import { createRequire } from "module";
import { bestGame } from "../src/utils/draftSim/bestGame.js";
import { cfbStatsBySlug } from "../src/utils/draftSim/cfbStatsIndex.js";
import { bakeHonors } from "../src/utils/draftSim/honors.js";
import { SIM_YEARS } from "../src/utils/draftSim/years.js";
import { COMP_SNAPSHOT_VERSION } from "../src/utils/historicalStats.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

const DRY_RUN = process.argv.includes("--dry-run");
const CHUNK = 50;

const db = getFirestore();
// The season the sim reads stats from (data.js loadCfbStats).
const [leadersCur, leadersTables] = await Promise.all(["current", "tables"].map((id) => db.collection("cfbLeaders").doc(id).get().then((s) => s.data() || null)));
const season = Number(leadersCur?.season);
if (!season) throw new Error("cfbLeaders/current has no season");

const [linkedSnap, ...classSnaps] = await Promise.all([
  db.collection("cfbdPlayers").where("mappingStatus", "in", ["suggested", "verified"]).select("wedraftPlayerId").get(),
  ...SIM_YEARS.map((y) => db.collection("players").where("Eligible", "==", y).select("Slug").get()),
]);
const slugOf = Object.fromEntries(classSnaps.flatMap((s) => s.docs.map((d) => [d.id, d.data().Slug])).filter(([, s]) => s));
const prospects = new Set(classSnaps.flatMap((s) => s.docs.map((d) => d.id)));
const slugs = new Set(classSnaps.flatMap((s) => s.docs.map((d) => d.data().Slug).filter(Boolean)));
const linked = linkedSnap.docs.filter((d) => prospects.has(d.data().wedraftPlayerId));
console.log(`Season ${season}: ${prospects.size} sim prospects (${SIM_YEARS.join(", ")}), ${linked.length} linked to CFBD`);

const rows = {};
let gameDocs = 0;
for (let i = 0; i < linked.length; i += CHUNK) {
  const chunk = linked.slice(i, i + CHUNK);
  const logs = await Promise.all(chunk.map((d) => d.ref.collection("games").where("season", "==", season).get()));
  logs.forEach((snap, j) => {
    gameDocs += snap.size;
    const best = bestGame(snap.docs.map((g) => g.data()));
    if (best) rows[chunk[j].data().wedraftPlayerId] = best;
  });
}
const stats = cfbStatsBySlug(leadersCur, leadersTables, slugs);

// Awards + honors, into each prospect's stats entry.
const [awardsByEspn, honorsByCfbd, honorsByPlayer] = await Promise.all([
  db.collection("awards").doc("_byAthlete").get(), db.collection("honors").doc("_byCfbd").get(), db.collection("honors").doc("_byPlayer").get(),
].map((p) => p.then((s) => s.data()?.rows || {})));
const awardsOf = {};
const espnIds = Object.keys(awardsByEspn);
for (let i = 0; i < espnIds.length; i += 30) {
  const snap = await db.collection("playerPhotos").where("headshot.espnId", "in", espnIds.slice(i, i + 30)).select("headshot").get();
  snap.docs.forEach((d) => { if (prospects.has(d.id)) awardsOf[d.id] = awardsByEspn[d.data().headshot?.espnId] || []; });
}
const teamsOf = {};
Object.entries(honorsByPlayer).forEach(([id, rows]) => { if (prospects.has(id)) (teamsOf[id] ||= []).push(...rows); });
linked.forEach((d) => { const id = d.data().wedraftPlayerId; if (honorsByCfbd[d.id]) (teamsOf[id] ||= []).push(...honorsByCfbd[d.id]); });
let honored = 0;
new Set([...Object.keys(awardsOf), ...Object.keys(teamsOf)]).forEach((id) => {
  const rows = bakeHonors(awardsOf[id], teamsOf[id]);
  if (!rows.length || !slugOf[id]) return;
  (stats[slugOf[id]] ||= { leaders: [], lines: {} }).honors = rows;
  honored++;
});
console.log(`Honors: ${honored} prospects (${Object.keys(awardsOf).length} with a national award)`);
const doc = { version: COMP_SNAPSHOT_VERSION, season, rows, stats };
const bytes = Buffer.byteLength(JSON.stringify(doc));
console.log(`Read ${gameDocs} game docs; ${Object.keys(rows).length} prospects with a big game, ${Object.keys(stats).length} with season stats (${Math.round(bytes / 1024)} KB)`);
if (bytes > 900 * 1024) throw new Error("simGames would be over Firestore's 1 MB doc limit");

if (DRY_RUN) {
  console.log("Dry run — sample:", JSON.stringify(Object.entries(rows).slice(0, 3)));
  console.log("Honors sample:", JSON.stringify(Object.entries(stats).filter(([, v]) => v.honors?.some((h) => h[2] === "a")).slice(0, 8).map(([k, v]) => [k, v.honors])));
} else {
  await db.collection("compSnapshots").doc("simGames").set({ ...doc, builtAt: FieldValue.serverTimestamp() });
  console.log("Wrote compSnapshots/simGames");
}
