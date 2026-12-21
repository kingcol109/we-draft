// scripts/buildSimInsights.mjs
//
// Builds compSnapshots/simInsights (and simPlayers_{year}, each player's own
// summary for his news page; simFanPull_{year}, the CPU's Fan Influence) — the Draft Sim's Community tab: the
// teams users draft as, the players they take, the community's first
// round, and sim totals (src/utils/draftSim/insights.js), from the usage
// counters (draftSimTeams, draftSimPicks, draftSimDaily — admin-only).
// Counts only, no users. Admin → Mock Draft → Statistics' "Publish
// community insights" builds the same doc on demand.
//
// Cost: the counter rollup (utils/draftSim/simRollup.js — every day older
// than the last ~9, folded once into ~70 docs) plus the recent days' raw
// counter docs (one per class per day, one per class/team/day, one per
// day), each class's board snapshots (compSnapshots/class_{year}_
// {pos} — the community favorites' board spots), each class's draft order
// (the first round's teams) plus the named players — a few thousand reads a run, every
// 3 hours (.github/workflows/build-sim-insights.yml).
// Usage:
//   node --env-file=.env scripts/buildSimInsights.mjs            # write
//   node --env-file=.env scripts/buildSimInsights.mjs --dry-run  # build + report only
import { createRequire } from "module";
import { foldRollup, rollupAsDocs } from "../src/utils/draftSim/simRollup.js";
import { sinceDay, WEEK_DAYS, buildSimInsights, buildSimPlayers, simPlayersDoc, playerIds, withNames, boardRanks, boardPositions, BOARD_POSITIONS, INSIGHTS_DOC, buildSimTeams, teamPlayerIds, simTeamDoc, buildSimSlots, simSlotsDoc, buildFanPull, simFanPullDoc, buildSimIndex, simIndexDoc } from "../src/utils/draftSim/insights.js";
import { NFL_TEAMS } from "../src/utils/coachHistory.js";
import { SIM_YEARS } from "../src/utils/draftSim/years.js";
import { picksFromOrder, withEffectiveOrder, followsOrder, ORDER_YEAR } from "../src/utils/draftOrder.js";
import { COMP_SNAPSHOT_VERSION } from "../src/utils/historicalStats.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const { FieldValue, FieldPath } = require("firebase-admin/firestore");

const DRY_RUN = process.argv.includes("--dry-run");
const db = getFirestore();

// The counters: the rollup of the old days (draftSimRollup — days before
// `before`), then only the raw docs from `before` on. No rollup yet: every
// raw doc, and the first write makes one.
const ROLLUP = db.collection("draftSimRollup");
const summarySnap = await ROLLUP.doc("summary").get();
const before = summarySnap.exists ? summarySnap.data().before : null;
let prev = null;
if (before) {
  const docs = (await ROLLUP.get()).docs;
  prev = { summary: summarySnap.data(), picks: Object.fromEntries(docs.filter((d) => d.id.startsWith("picks_")).map((d) => [d.id, d.data()])) };
}
const rawOf = async (name, byId = false) => {
  let q = db.collection(name);
  if (before) q = q.where(byId ? FieldPath.documentId() : "day", ">=", before);
  return (await q.get()).docs.map((d) => ({ day: d.id, ...d.data() }));
};
const [rawTeams, rawPicks, rawDaily] = await Promise.all([rawOf("draftSimTeams"), rawOf("draftSimPicks"), rawOf("draftSimDaily", true)]);
const rolled = rollupAsDocs(prev);
const teams = [...rolled.teams, ...rawTeams];
const picks = [...rolled.picks, ...rawPicks];
const daily = [...rolled.daily, ...rawDaily];
console.log(before ? `Rollup before ${before} + ${rawTeams.length + rawPicks.length + rawDaily.length} raw counter docs` : `No rollup yet — every raw counter doc (${rawTeams.length + rawPicks.length + rawDaily.length})`);
// Each class's board snapshots -> its board spots (the favorites) and each
// player's position (the first round's one-per-position rule).
const rowsByYear = Object.fromEntries(await Promise.all(SIM_YEARS.map(async (y) => {
  const snaps = await db.getAll(...BOARD_POSITIONS.map((pos) => db.collection("compSnapshots").doc(`class_${y}_${pos}`)));
  return [String(y), Object.fromEntries(snaps.map((d, i) => [BOARD_POSITIONS[i], d.exists ? d.data().rows || [] : []]))];
})));
const boards = Object.fromEntries(Object.entries(rowsByYear).map(([y, rows]) => [y, boardRanks(rows)]));
const positions = Object.fromEntries(Object.entries(rowsByYear).map(([y, rows]) => [y, boardPositions(rows)]));
// Each class's current draft order (as components/UpcomingPicks.jsx
// fetchDraft reads it) — the community's first round is laid out on it.
const orderDoc = async (y) => { const s = await db.collection("draftOrders").doc(String(y)).get(); return s.exists ? s.data() : null; };
const orders = Object.fromEntries(await Promise.all(SIM_YEARS.map(async (y) => {
  const own = await orderDoc(y);
  const base = followsOrder(y) ? await orderDoc(ORDER_YEAR) : own;
  if (base?.order?.length) return [String(y), picksFromOrder(withEffectiveOrder(y, own, base))];
  return [String(y), (await db.collection(`draftOrder${y}`).get()).docs.map((d) => d.data())];
})));
const built = buildSimInsights({ teams, picks, daily, years: SIM_YEARS, boards, orders, positions });
const ids = playerIds(built);
const docs = ids.length ? await db.getAll(...ids.map((id) => db.collection("players").doc(id))) : [];
const insights = withNames(built, docs.filter((d) => d.exists).map((d) => ({ id: d.id, ...d.data() })));
console.log(`${teams.length} team docs, ${picks.length} pick docs, ${daily.length} days → ${ids.length} players named; ${insights.totals.all.sims} sims all time, ${insights.totals.week.sims} this week`);

// Each player's own summary, a doc a class (the player news pages).
const simPlayers = SIM_YEARS.map((y) => buildSimPlayers(picks, y, Date.now(), orders[String(y)] || []));
simPlayers.forEach((s) => console.log(`${simPlayersDoc(s.year)}: ${Object.keys(s.players).length} players, ${s.picks} user picks, ${Math.round(Buffer.byteLength(JSON.stringify(s)) / 1024)}KB`));

// Fan picks by pick number, a doc a class (the sim's War Room).
const simSlots = SIM_YEARS.map((y) => buildSimSlots(picks, y, orders[String(y)] || []));
simSlots.forEach((s) => console.log(`${simSlotsDoc(s.year)}: ${Object.keys(s.slots).length} picks, ${Math.round(Buffer.byteLength(JSON.stringify(s)) / 1024)}KB`));

// The class index, a doc a class (the Targets tab's search).
const simIndexes = SIM_YEARS.map((y, i) => ({ year: String(y), ...buildSimIndex(rowsByYear[String(y)], boards[String(y)], simPlayers[i]) }));
simIndexes.forEach((s) => console.log(`${simIndexDoc(s.year)}: ${s.rows ? s.rows.split("\n").length : 0} players, ${Math.round(Buffer.byteLength(JSON.stringify(s)) / 1024)}KB`));

// Fan Influence, a doc a class (the CPU teams' fan pull; engine FAN_PULL).
const fanDebug = Object.fromEntries(SIM_YEARS.map((y) => [String(y), []]));
const fanPulls = SIM_YEARS.map((y) => buildFanPull(picks, y, Date.now(), boards[String(y)], DRY_RUN ? fanDebug[String(y)] : null));
// FAN_DUMP=path (with --dry-run): the fan pull docs as JSON, to inspect.
if (DRY_RUN && process.env.FAN_DUMP) (await import("fs")).writeFileSync(process.env.FAN_DUMP, JSON.stringify({ fanPulls, boards }));
fanPulls.forEach((s) => console.log(`${simFanPullDoc(s.year)}: ${Object.keys(s.teams).length} teams, ${s.surge ? s.surge.split(",").length : 0} surging, ${s.value ? s.value.split(",").length : 0} fan-value players, ${Math.round(Buffer.byteLength(JSON.stringify(s)) / 1024)}KB`));

// Each team's own profile, a doc a class and team (the team hubs,
// /draftsim/{team}). Names, schools, dark logos from the class snapshots
// (rows and hidden players); anyone missing from the players docs; headshots
// from playerPhotos.
const rowInfo = {};
Object.values(rowsByYear).forEach((byPos) => Object.entries(byPos).forEach(([pos, rows]) => rows.forEach((r) => {
  rowInfo[r.i] = { F: r.F || "", L: r.L || "", pos, s: r.s || "", sl: r.sl || "", lg: r.ld || r.lg || "" };
})));
const hiddenInfo = {};
const allPositions = {};
await Promise.all(SIM_YEARS.map(async (y) => {
  const snaps = await db.getAll(...BOARD_POSITIONS.map((pos) => db.collection("compSnapshots").doc(`class_${y}_${pos}`)));
  allPositions[String(y)] = { ...positions[String(y)] };
  snaps.forEach((d, i) => Object.entries(d.exists ? d.data().hidden || {} : {}).forEach(([id, h]) => {
    allPositions[String(y)][id] = allPositions[String(y)][id] || BOARD_POSITIONS[i];
    hiddenInfo[id] = { F: h.F || "", L: h.L || "", pos: BOARD_POSITIONS[i], s: h.s || "", sl: h.sl || "", lg: h.ld || h.lg || "" };
  }));
}));
const teamList = Object.keys(NFL_TEAMS);
const teamDocs = SIM_YEARS.flatMap((y) => Object.entries(buildSimTeams({
  teams, picks, year: y, teamList, ranks: boards[String(y)], positions: allPositions[String(y)], order: orders[String(y)] || [],
})).map(([team, profile]) => ({ year: String(y), team, profile })));
const teamIds = [...new Set([...teamDocs.flatMap((t) => teamPlayerIds(t.profile)), ...ids])];
const missing = teamIds.filter((id) => !rowInfo[id] && !hiddenInfo[id]);
const missingDocs = missing.length ? await db.getAll(...missing.map((id) => db.collection("players").doc(id))) : [];
const docInfo = Object.fromEntries(missingDocs.filter((d) => d.exists).map((d) => {
  const p = d.data();
  return [d.id, { F: p.First || "", L: p.Last || "", pos: p.Position || "", s: p.School || "", sl: p.Slug || "", lg: "" }];
}));
const photoDocs = teamIds.length ? await db.getAll(...teamIds.map((id) => db.collection("playerPhotos").doc(id))) : [];
const shots = Object.fromEntries(photoDocs.filter((d) => d.exists && d.data().headshot?.url).map((d) => [d.id, d.data().headshot.url]));
const infoOf = (id) => ({ ...(rowInfo[id] || hiddenInfo[id] || docInfo[id] || { F: "", L: "", pos: "", s: "", sl: "", lg: "" }), h: shots[id] || "" });
// The insights doc's players get the same dark logo and headshot (Community).
Object.keys(insights.players).forEach((id) => { const i = infoOf(id); insights.players[id] = { ...insights.players[id], lg: i.lg, h: i.h }; });
console.log(`team profiles: ${teamDocs.length} docs, ${teamIds.length} players (${missing.length} from players docs, ${Object.keys(shots).length} headshots)`);

if (DRY_RUN) {
  fanPulls.forEach((s) => console.log(`${s.year} fan pull — week ${s.week} of ${s.picks} picks; surging: ${s.surge}\n  share jumps: ${JSON.stringify(fanDebug[s.year])}`));
  console.log(JSON.stringify(insights.years, null, 1).slice(0, 2000));
  const nyj = teamDocs.find((t) => t.team === "NYJ" && t.year === String(SIM_YEARS[0]));
  if (nyj) console.log(`NYJ held ${JSON.stringify(nyj.profile.held)}; table ${nyj.profile.table.length} chars: ${nyj.profile.table.slice(0, 200)}`);
  const big = teamDocs.map((t) => Buffer.byteLength(JSON.stringify(t.profile))).sort((a, b) => b - a)[0];
  console.log(`largest team doc (before names): ${Math.round(big / 1024)}KB`);
  console.log(simIndexes[0].rows.split("\n").slice(0, 3).join("\n"));
} else {
  for (let i = 0; i < teamDocs.length; i += 400) {
    const batch = db.batch();
    teamDocs.slice(i, i + 400).forEach(({ year, team, profile }) => {
      const ids = teamPlayerIds(profile);
      batch.set(db.collection("compSnapshots").doc(simTeamDoc(year, team)), {
        version: COMP_SNAPSHOT_VERSION, year, team, ...profile,
        players: Object.fromEntries(ids.map((id) => [id, infoOf(id)])), builtAt: FieldValue.serverTimestamp(),
      });
    });
    await batch.commit();
  }
  console.log(`Wrote ${teamDocs.length} compSnapshots/simTeam_{year}_{team}`);
  await db.collection("compSnapshots").doc(INSIGHTS_DOC).set({ version: COMP_SNAPSHOT_VERSION, ...insights, builtAt: FieldValue.serverTimestamp() });
  console.log(`Wrote compSnapshots/${INSIGHTS_DOC}`);
  for (const s of simPlayers) await db.collection("compSnapshots").doc(simPlayersDoc(s.year)).set({ version: COMP_SNAPSHOT_VERSION, ...s, builtAt: FieldValue.serverTimestamp() });
  console.log(`Wrote ${simPlayers.map((s) => `compSnapshots/${simPlayersDoc(s.year)}`).join(", ")}`);
  for (const s of simSlots) await db.collection("compSnapshots").doc(simSlotsDoc(s.year)).set({ version: COMP_SNAPSHOT_VERSION, ...s, builtAt: FieldValue.serverTimestamp() });
  console.log(`Wrote ${simSlots.map((s) => `compSnapshots/${simSlotsDoc(s.year)}`).join(", ")}`);
  for (const s of simIndexes) await db.collection("compSnapshots").doc(simIndexDoc(s.year)).set({ version: COMP_SNAPSHOT_VERSION, ...s, builtAt: FieldValue.serverTimestamp() });
  console.log(`Wrote ${simIndexes.map((s) => `compSnapshots/${simIndexDoc(s.year)}`).join(", ")}`);
  for (const s of fanPulls) await db.collection("compSnapshots").doc(simFanPullDoc(s.year)).set({ version: COMP_SNAPSHOT_VERSION, ...s, builtAt: FieldValue.serverTimestamp() });
  console.log(`Wrote ${fanPulls.map((s) => `compSnapshots/${simFanPullDoc(s.year)}`).join(", ")}`);

  // Fold the days that have left the week window (with two days' margin)
  // into the rollup, so the next run doesn't read them raw again.
  const nextBefore = sinceDay(WEEK_DAYS + 2);
  if (!before || nextBefore > before) {
    const old = (d) => d.day < nextBefore;
    const roll = foldRollup({ teams: rawTeams.filter(old), picks: rawPicks.filter(old), daily: rawDaily.filter(old) }, prev);
    const batch = db.batch();
    Object.entries(roll.picks).forEach(([id, d]) => batch.set(ROLLUP.doc(id), { ...d, before: nextBefore }));
    batch.set(ROLLUP.doc("summary"), { ...roll.summary, before: nextBefore, builtAt: FieldValue.serverTimestamp() });
    await batch.commit();
    console.log(`Rolled up the counters before ${nextBefore} (${Object.keys(roll.picks).length} pick docs)`);
  }
}
process.exit(0);
