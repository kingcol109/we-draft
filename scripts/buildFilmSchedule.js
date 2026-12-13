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
//   node -r dotenv/config scripts/buildFilmSchedule.js                 (this season, report only)
//   node -r dotenv/config scripts/buildFilmSchedule.js --season 2025   (report only)
//   node -r dotenv/config scripts/buildFilmSchedule.js --write         (writes prod)
//
// Also writes compSnapshots/_postseason_{season} (public): the games late in
// the season that our own schedule (schedule26) doesn't have — conference
// title games, bowls, the CFP, the FCS playoffs (week 14+ or postseason) —
// for the "games watched" pickers (src/utils/postseasonGames.js). Rows:
// { id, w, t ("p" postseason), d (ISO), h, a, hp, ap, n (neutral) }. Kept
// current by .github/workflows/sync-film-schedule.yml (daily).

const { FieldValue } = require("firebase-admin/firestore");
const { getFirestore } = require("./firebaseAdmin");
const { cfbd } = require("../server/live/cfbdClient");

const args = process.argv.slice(2);
const at = args.indexOf("--season");
// Default: the season being played (Aug–Dec), or just finished (Jan–Jul: bowls, CFP).
const now = new Date();
const season = at >= 0 ? Number(args[at + 1]) : (now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1);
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
  const ours = new Set((await getFirestore().collection("schedule26").select("CFBDGameId").get()).docs.map((d) => Number(d.data().CFBDGameId)).filter(Boolean));
  const late = games.filter((g) => (g.type === "postseason" || g.week >= 14) && !ours.has(Number(g.id)))
    .map((g) => ({ id: g.id, w: g.week, t: g.type === "postseason" ? "p" : "r", d: g.date, h: g.home, a: g.away, hp: g.hp, ap: g.ap, n: g.neutral }));
  await getFirestore().collection("compSnapshots").doc(`_postseason_${season}`).set({ season: String(season), games: late, builtAt: FieldValue.serverTimestamp() });
  console.log(`Saved compSnapshots/_postseason_${season}: ${late.length} games (${late.filter((g) => g.hp != null).length} final).`);
  process.exit(0);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
