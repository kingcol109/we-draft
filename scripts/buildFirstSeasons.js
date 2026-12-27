// scripts/buildFirstSeasons.js
//
// First college seasons for the FBS players CFBD has no class for (rule and
// sources: src/utils/firstSeason.js). Reports by default; --write saves
// offseason/firstSeasons { season, rows: { [cfbdId]: year } (the sure ones),
// guesses: { [cfbdId]: year } }, which the next pool rebuild
// (server/portalSim/pool.js) uses only when nothing else gives a class.
// Never touches a players doc.
//
//   node -r dotenv/config scripts/buildFirstSeasons.js            # report
//   node -r dotenv/config scripts/buildFirstSeasons.js --write
const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

const WRITE = process.argv.includes("--write");
const nameKey = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");
async function getJson(url, headers = {}) {
  let last;
  for (let i = 0; i < 3; i += 1) {
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(25000) });
      if (r.ok) return await r.json();
      last = r.status;
    } catch (e) { last = e.message; }
    await new Promise((done) => setTimeout(done, 600 * (i + 1)));
  }
  throw new Error(`${url.split("?")[0]}: ${last}`);
}

(async () => {
  const db = getFirestore();
  const { firstSeason } = await import("../src/utils/firstSeason.js");
  const [teamsSnap, rosterSnap, listedSnap] = await Promise.all([
    db.collection("compSnapshots").doc("_cfbTeams").get(), db.collection("cfbRosters").get(), db.collection("rosters").get(),
  ]);
  const slugOf = new Map(Object.entries(teamsSnap.data().teams).map(([slug, t]) => [t.School, slug]));
  const teams = rosterSnap.docs.map((d) => d.data()).filter((t) => slugOf.has(t.school));
  const season = Math.max(...teams.map((t) => t.season || 0));

  const seen = new Map(); // CFBD id → first season on a roster
  const espn = new Map(); // same ids → listed class
  let espnMissing = 0;
  const years = Array.from({ length: 6 }, (_, i) => season - 5 + i);
  const queue = [...teams];
  await Promise.all([
    ...years.map(async (y) => {
      const rows = await getJson(`https://api.collegefootballdata.com/roster?year=${y}`, { Authorization: `Bearer ${process.env.CFBD_API_KEY}` });
      if (rows.length < 5000) throw new Error(`Only ${rows.length} roster rows for ${y}`);
      rows.forEach((p) => seen.set(String(p.id), Math.min(seen.get(String(p.id)) || 9999, y)));
    }),
    ...Array.from({ length: 8 }, async () => {
      while (queue.length) {
        const t = queue.shift();
        const r = await getJson(`https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/${t.teamId}/roster?limit=300`).catch(() => { espnMissing += 1; return null; });
        (r?.athletes || []).flatMap((g) => g.items || []).forEach((a) => espn.set(String(a.id), a.experience?.displayValue || ""));
      }
    }),
  ]);
  const listed = new Map(); // team|name → row; null when two share a name
  listedSnap.docs.forEach((d) => (d.data().players || []).forEach((p) => {
    const k = `${d.id}|${nameKey(`${p.First}${p.Last}`)}`;
    listed.set(k, listed.has(k) ? null : p);
  }));

  const rows = {}, guesses = {}, sure = {}, guess = {}, check = {};
  let none = 0;
  teams.forEach((t) => (t.players || []).forEach((p) => {
    const l = listed.get(`${slugOf.get(t.school)}|${nameKey(`${p.first}${p.last}`)}`);
    const got = firstSeason({ season, seen: seen.get(String(p.id)) || null, espn: espn.get(String(p.id)), listed: l?.Year, redshirt: l?.RS === "Yes" });
    if (p.rc || p.yr) { // class known: how often the rule gets the same seasons left
      if (!p.rc || !got) return;
      const c = check[`${got.sure ? "sure" : "guess"} ${got.first}`] = check[`${got.sure ? "sure" : "guess"} ${got.first}`] || { n: 0, right: 0 };
      c.n += 1;
      if (Math.max(season - 4, got.first) === Math.max(season - 4, p.rc)) c.right += 1;
      return;
    }
    if (!got) { none += 1; return; }
    (got.sure ? rows : guesses)[String(p.id)] = got.first;
    const by = got.sure ? sure : guess;
    by[got.first] = (by[got.first] || 0) + 1;
  }));
  console.log(JSON.stringify({ season, teams: teams.length, espnMissing, sure: Object.keys(rows).length, bySeason: sure, guesses: Object.keys(guesses).length, guessBySeason: guess, none }));
  console.log("Right on players whose class is known:");
  Object.entries(check).sort().forEach(([k, c]) => console.log(`  ${k}: ${((c.right / c.n) * 100).toFixed(1)}% of ${c.n}`));
  const s = Object.entries(check).filter(([k]) => k.startsWith("sure")).reduce((a, [, c]) => [a[0] + c.right, a[1] + c.n], [0, 0]);
  console.log(`  all sure: ${((s[0] / s[1]) * 100).toFixed(1)}% of ${s[1]}`);
  if (!WRITE) { console.log("Nothing written (--write saves it)."); process.exit(0); }
  if (espnMissing > 5) throw new Error(`ESPN rosters missing for ${espnMissing} teams: not saved.`);
  await db.collection("offseason").doc("firstSeasons").set({ season, rows, guesses, builtAt: FieldValue.serverTimestamp() });
  console.log("Saved offseason/firstSeasons.");
  process.exit(0);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
