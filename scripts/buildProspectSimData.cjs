// scripts/buildProspectSimData.cjs — the Prospect Sim's historical combine
// data, as a local JSON (src/utils/prospectSim/combineHistory.json).
//
// READ-ONLY against Firestore: reads compSnapshots/_combine_{2000…2026}
// (the Combine pages' snapshots) and writes one file in the repo.
//
//   node -r dotenv/config scripts/buildProspectSimData.cjs
//
// Output:
//   byHeight  { [inches]: { arm: [mean, sd, n], hand: [mean, sd, n] } } —
//             arm length and hand size at every height (all positions),
//             so a prospect's arms and hands are pegged to his height.
//   rows      [[name, pos, year, round, pick, team, height, weight, arm, hand,
//             forty, vertical, broad, bench, threeCone, shuttle]] — every
//             DRAFTED player with a 40, for NFL comps (null = not tested).
const fs = require("fs");
const path = require("path");
const { getFirestore } = require("./firebaseAdmin");

const FIRST = 2000;
const LAST = 2026;
const OUT = path.join(__dirname, "..", "src", "utils", "prospectSim", "combineHistory.json");
const KEYS = ["height", "weight", "arm", "hand", "forty", "vertical", "broad", "bench", "threeCone", "shuttle"];

const stats = (xs) => {
  const n = xs.length;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  return [Math.round(mean * 100) / 100, Math.round(sd * 100) / 100, n];
};

(async () => {
  const db = getFirestore();
  const all = [];
  for (let y = FIRST; y <= LAST; y++) {
    const s = await db.collection("compSnapshots").doc(`_combine_${y}`).get();
    const rows = s.exists ? s.data().rows || [] : [];
    rows.forEach((r) => all.push({ ...r, year: y }));
    console.log(y, rows.length);
  }
  // Arms and hands by height.
  const by = {};
  all.forEach((r) => {
    const h = Math.round(r.results?.height || 0);
    if (h < 64 || h > 82) return;
    by[h] = by[h] || { arm: [], hand: [] };
    if (r.results.arm > 25 && r.results.arm < 40) by[h].arm.push(r.results.arm);
    if (r.results.hand > 7 && r.results.hand < 12) by[h].hand.push(r.results.hand);
  });
  const byHeight = {};
  Object.entries(by).forEach(([h, v]) => { if (v.arm.length >= 5 && v.hand.length >= 5) byHeight[h] = { arm: stats(v.arm), hand: stats(v.hand) }; });
  // Drafted players with a 40, for comps.
  const rows = all
    .filter((r) => r.round && r.results?.forty && r.results?.height && r.results?.weight)
    .map((r) => [r.name, r.position, r.year, r.round, r.pick, r.team || "", ...KEYS.map((k) => (r.results[k] != null ? r.results[k] : null))]);
  fs.writeFileSync(OUT, JSON.stringify({ built: new Date().toISOString().slice(0, 10), years: [FIRST, LAST], keys: KEYS, byHeight, rows }));
  console.log("heights", Object.keys(byHeight).length, "comp rows", rows.length, "→", OUT);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
