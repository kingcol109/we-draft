// scripts/freezeCfbRosters.js
//
// Freezes a season's college rosters: copies every cfbRosters/{teamId} doc
// (the live roster, rewritten weekly by syncCfbdRosters.js — so it picks up
// transfers and, once SEASON moves, next year's roster) into
// cfbRosterSeasons/{season}_{teamId}, which nothing else writes. The
// Scouting Terminal's Film Assistant (utils/filmAssistant.js loadRoster)
// reads these, so a game's rosters stay the ones that played it — the
// transfer portal never moves a player off the team he played for.
//
// A doc that's already frozen is left alone (pass --force to overwrite).
// Only docs whose season matches the one asked for are copied.
//
// Run with:
//   node -r dotenv/config scripts/freezeCfbRosters.js 2026
//   add --dry to report without writing, --force to overwrite frozen docs

const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

const season = Number(process.argv.find((a) => /^\d{4}$/.test(a)));
const DRY = process.argv.includes("--dry");
const FORCE = process.argv.includes("--force");

(async () => {
  if (!season) { console.error("Give the season: node -r dotenv/config scripts/freezeCfbRosters.js 2026"); process.exit(1); }
  const db = getFirestore();
  const [live, frozen] = await Promise.all([
    db.collection("cfbRosters").get(),
    db.collection("cfbRosterSeasons").where("season", "==", season).get(),
  ]);
  const have = new Set(frozen.docs.map((d) => d.id));
  let wrote = 0; let skipped = 0; let wrongSeason = 0; let players = 0;
  let batch = db.batch(); let n = 0;
  for (const d of live.docs) {
    const x = d.data();
    if (Number(x.season) !== season) { wrongSeason += 1; continue; }
    const id = `${season}_${d.id}`;
    if (have.has(id) && !FORCE) { skipped += 1; continue; }
    players += (x.players || []).length;
    wrote += 1;
    if (DRY) continue;
    batch.set(db.collection("cfbRosterSeasons").doc(id), { ...x, teamId: x.teamId ?? d.id, season, frozenAt: FieldValue.serverTimestamp() });
    n += 1;
    if (n >= 400) { await batch.commit(); batch = db.batch(); n = 0; }
  }
  if (!DRY && n) await batch.commit();
  console.log(`${DRY ? "[dry] " : ""}${season}: ${wrote} teams frozen (${players} players), ${skipped} already frozen, ${wrongSeason} live docs on another season`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
