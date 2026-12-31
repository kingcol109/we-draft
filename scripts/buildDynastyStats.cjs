// scripts/buildDynastyStats.cjs
//
// The dynasty rankings' season stats (/dynasty/{year}) →
// src/utils/dynasty/stats.json. Reads only; writes that one local file.
// From the cfbRosters docs (every player on a roster, all his stat groups),
// not the national tables, which leave out a back's catches or a
// quarterback's rushing when he isn't among the leaders.
// Re-run after more games, or as classes change, then rebuild the site:
// (Recruiting ranks come from the players promoted from Recruits.)
//   node -r dotenv/config scripts/buildDynastyStats.cjs
const fs = require("fs");
const path = require("path");
const { getFirestore } = require("./firebaseAdmin");

const YEARS = ["2027", "2028", "2029", "2030"];
// Still in high school: their recruiting ranks (recruits, from CFBD) set
// their starting order instead.
const HS_YEAR = "2030";
const POSITIONS = ["QB", "RB", "WR", "TE"];
// [our key, stat group, their key]
const KEEP = [
  ["pc", "passing", "COMPLETIONS"], ["pa", "passing", "ATT"], ["py", "passing", "YDS"], ["ptd", "passing", "TD"], ["int", "passing", "INT"],
  ["ra", "rushing", "CAR"], ["ry", "rushing", "YDS"], ["rtd", "rushing", "TD"],
  ["rec", "receiving", "REC"], ["cy", "receiving", "YDS"], ["ctd", "receiving", "TD"],
];

(async () => {
  const db = getFirestore();
  const [rosters, tables, ...classes] = await Promise.all([
    db.collection("cfbRosters").get(),
    db.collection("cfbLeaders").doc("tables").get(),
    ...YEARS.flatMap((y) => POSITIONS.map((p) => db.collection("compSnapshots").doc(`class_${y}_${p}`).get())),
  ]);
  const want = new Set(classes.flatMap((d) => (d.data()?.rows || []).map((r) => r.sl)).filter(Boolean));
  const season = tables.data()?.season || null;
  const bySlug = {};
  rosters.docs.forEach((d) => (d.data().players || []).forEach((p) => { if (want.has(p.slug) && p.s) bySlug[p.slug] = p.s; }));
  const players = {};
  want.forEach((slug) => {
    const s = bySlug[slug];
    if (!s) return;
    const out = {};
    KEEP.forEach(([k, group, key]) => { const v = Number(s[group]?.[key]); if (Number.isFinite(v) && v !== 0) out[k] = v; });
    if (Object.keys(out).length) players[slug] = out;
  });
  const hsRows = classes.slice(YEARS.indexOf(HS_YEAR) * POSITIONS.length).flatMap((d) => d.data()?.rows || []);
  const slugOf = new Map(hsRows.map((r) => [r.i, r.sl]));
  const hs = {};
  const hsIds = [...slugOf.keys()];
  for (let i = 0; i < hsIds.length; i += 30) {
    const snap = await db.collection("recruits").where("promotedPlayerId", "in", hsIds.slice(i, i + 30)).get();
    snap.docs.forEach((d) => { const r = d.data(); if (Number(r.RecruitRank) > 0) hs[slugOf.get(r.promotedPlayerId)] = Number(r.RecruitRank); });
  }
  const file = path.join(__dirname, "..", "src", "utils", "dynasty", "stats.json");
  fs.writeFileSync(file, JSON.stringify({ season, players, hs }));
  console.log(`season ${season}: ${Object.keys(players).length} of ${want.size} players, ${Math.round(fs.statSync(file).size / 1024)} KB; ${Object.keys(hs).length} of ${hsRows.length} recruiting ranks`);
  console.log("No stats:", [...want].filter((s) => !players[s]).slice(0, 60).join(", "));
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
