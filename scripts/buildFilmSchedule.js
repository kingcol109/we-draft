// scripts/buildFilmSchedule.js
//
// The Film Manager's game schedules — compSnapshots/_filmSchedule_{season}
// (read by components/film/FilmManager.jsx, utils/film/schedule.js and the
// voice assistant). Every FBS + FCS game of a season from CFBD, regular
// season AND postseason: conference title games (late regular-season weeks),
// bowls, the CFP and the FCS playoffs. Games whose teams aren't set yet
// ("TBD") are left out — run it again once they are.
//
// Row: { id, week, type ("regular"|"postseason"), date (ISO), home, away,
// neutral, hp, ap }.
//
//   node -r dotenv/config scripts/buildFilmSchedule.js                 (2026, report only)
//   node -r dotenv/config scripts/buildFilmSchedule.js --season 2025   (report only)
//   node -r dotenv/config scripts/buildFilmSchedule.js --write         (writes prod)

const { FieldValue } = require("firebase-admin/firestore");
const { getFirestore } = require("./firebaseAdmin");
const { cfbd } = require("../server/live/cfbdClient");

const args = process.argv.slice(2);
const at = args.indexOf("--season");
const season = at >= 0 ? Number(args[at + 1]) : 2026;
const write = args.includes("--write");
if (!season || season < 2000) { console.error("Bad --season"); process.exit(1); }

const TBD = (t) => !t || /^tbd$|to be determined/i.test(String(t).trim());

(async () => {
  const byId = new Map();
  for (const classification of ["fbs", "fcs"]) {
    const rows = await cfbd.games({ year: season, seasonType: "both", classification });
    rows.forEach((g) => byId.set(g.id, g));
  }
  const games = [...byId.values()]
    .filter((g) => !TBD(g.homeTeam) && !TBD(g.awayTeam))
    .map((g) => ({
      id: g.id, week: g.week, type: g.seasonType === "postseason" ? "postseason" : "regular",
      date: g.startDate || "", home: g.homeTeam, away: g.awayTeam, neutral: !!g.neutralSite,
      hp: g.homePoints ?? null, ap: g.awayPoints ?? null,
    }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const count = {};
  games.forEach((g) => { const k = g.type === "postseason" ? "postseason" : `week ${g.week}`; count[k] = (count[k] || 0) + 1; });
  console.log(`${season}: ${games.length} games`, JSON.stringify(count));

  const ref = getFirestore().collection("compSnapshots").doc(`_filmSchedule_${season}`);
  const old = (await ref.get()).data()?.games || [];
  const had = new Set(old.map((g) => g.id));
  const added = games.filter((g) => !had.has(g.id));
  const dropped = old.filter((g) => !byId.has(g.id));
  console.log(`vs saved: +${added.length} new, ${dropped.length} no longer listed`);
  added.filter((g) => g.type === "postseason" || g.week >= 14).forEach((g) => console.log(`  + ${g.type === "postseason" ? "Post" : `Wk ${g.week}`} ${g.date.slice(0, 10)} ${g.away} ${g.neutral ? "vs" : "at"} ${g.home}`));
  if (dropped.length) dropped.slice(0, 20).forEach((g) => console.log(`  - ${g.type} ${g.week} ${g.away} at ${g.home}`));

  if (!write) { console.log("Report only — pass --write to save."); process.exit(0); }
  await ref.set({ version: 1, season: String(season), games, builtAt: FieldValue.serverTimestamp() });
  console.log(`Saved compSnapshots/_filmSchedule_${season}.`);
  process.exit(0);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
