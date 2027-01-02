// scripts/generate-sitemap.js
import { NEWS_POSITIONS, newsPosGroup, newsPath, PORTAL_NEWS_DOC } from "../src/utils/portalNews.js";
import { REDRAFT_YEARS } from "../src/utils/draftSim/years.js";
import { COMMITS_DOC, moveOfManual, moveOfPlayer } from "../src/utils/portalCommits.js";
import { activePortalSeason } from "../src/utils/eligibility.js";
import fs from "fs";
import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  getDocs,
  doc,
  getDoc,
  collectionGroup,
} from "firebase/firestore";

// --- Firebase config ---
const firebaseConfig = {
  apiKey: "AIzaSyCdxYPX6WjKEd_x8nKPqpXuqPAsE6k8op4",
  authDomain: "we-draft.firebaseapp.com",
  projectId: "we-draft",
};

// --- Initialize Firebase ---
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// When the portal team pages last changed shape — the oldest date they carry.
const PORTAL_REBUILT = "2026-12-27";

// When the re-draft pages (/draftsim/{year}) went public.
const REDRAFT_RELEASED = "2026-12-26";

// Unreleased draft classes — admin-only, kept out of the sitemap. Keep in sync
// with src/utils/prospectYears.js UNRELEASED_YEARS.
const UNRELEASED_YEARS = ["2030"];
// The mock portal and the new Targets pages: same switch as the site.
const PORTAL_PUBLIC = JSON.parse(fs.readFileSync(new URL("../src/utils/portalRelease.json", import.meta.url), "utf8")).public === true;
const DYNASTY_RELEASED = false; // same switch as src/utils/dynasty/release.js

/**
 * SAFETY:
 * Slug must be lowercase, hyphenated, ascii only
 * Prevents sitemap corruption
 */
function isValidSlug(slug) {
  return (
    typeof slug === "string" &&
    slug.length > 0 &&
    /^[a-z0-9-]+$/.test(slug)
  );
}
function toTeamSlug(school) {
  if (!school) return "";

  const map = {
    "Army West Point": "army",
    "NC State": "nc-state",
    "UConn": "uconn",
  };

  if (map[school]) return map[school];

  return school
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}
/**
 * Fetch all docs from a collection that uses `Slug` (players)
 */
async function getAllDocs(colName) {
  const colRef = collection(db, colName);
  const allDocs = [];
  let lastDoc = null;

  while (true) {
    const q = lastDoc
      ? query(colRef, orderBy("Slug"), startAfter(lastDoc), limit(100))
      : query(colRef, orderBy("Slug"), limit(100));

    const snapshot = await getDocs(q);
    if (snapshot.empty) break;

    allDocs.push(...snapshot.docs);
    lastDoc = snapshot.docs[snapshot.docs.length - 1];

    if (snapshot.size < 100) break;
  }

  return allDocs;
}

/**
 * Fetch all ACTIVE news articles (uses `slug`)
 */
async function getAllNews() {
  const colRef = collection(db, "news");
  const q = query(colRef, where("active", "==", true));
  const snapshot = await getDocs(q);
  return snapshot.docs;
}

async function getAllArticles() {
  const colRef = collection(db, "articles");
  const q = query(colRef, where("status", "==", "published"));
  const snapshot = await getDocs(q);
  return snapshot.docs;
}
async function getAllTeams() {
  const colRef = collection(db, "schools");
  const snapshot = await getDocs(colRef);
  return snapshot.docs;
}
// Current head coaches / GMs — the ones with /staff/ pages.
async function getCurrentStaff() {
  const q = query(collection(db, "coaches"), where("Status", "==", "current"));
  const snapshot = await getDocs(q);
  return snapshot.docs;
}
// A class's published Weekly Mock summary (written on Publish in
// AdminWeeklyMock.jsx; null before the first). Ids and URLs as in
// src/utils/weeklyMockNews.js: the main class at /mocks/{abbr}, the next at
// /mocks/{abbr}/{year}. A class with teamPages: false is only its whole
// mock (2029's).
const WEEKLY_CLASSES = [
  { year: "2027", doc: "weeklyMock", suffix: "" },
  { year: "2028", doc: "weeklyMock2028", suffix: "/2028" },
  { year: "2029", doc: "weeklyMock2029", suffix: "/2029", teamPages: false },
];
async function getWeeklyMockSummary(docId) {
  const snap = await getDoc(doc(db, "config", docId));
  return snap.exists() ? snap.data() : null;
}
// The teams whose first pick in this week has a First Pick graphic (an
// action shot placed for it — playerPhotos action[i].firstPick), as
// api/first-pick.js and WeeklyTeamMock.jsx decide it: Set of abbrs.
async function firstPickGraphicTeams(weekId, abbrs) {
  const week = weekId ? await getDoc(doc(db, "weeklyMocks", weekId)) : null;
  const picks = week?.exists() ? week.data().picks || [] : [];
  const out = new Set();
  await Promise.all(abbrs.map(async (abbr) => {
    const first = picks.filter((p) => p.owner === abbr && p.player?.id).sort((a, b) => a.overall - b.overall)[0];
    if (!first) return;
    const ph = await getDoc(doc(db, "playerPhotos", first.player.id));
    if ((ph.exists() ? ph.data().action || [] : []).some((a) => a?.url && a.firstPick)) out.add(abbr);
  }));
  return out;
}
async function getAllGames() {
  const colRef = collection(db, "schedule26");
  const snapshot = await getDocs(colRef);
  return snapshot.docs;
}
async function generateSitemap() {
  const { CFB_STAT_PATHS: cfbStatPaths } = await import("../src/utils/cfbSeo.mjs");
  // The Transfer Portal Sim's FBS schools (/portalsim/{slug}).
  const { default: portalSimTeams } = await import("../src/utils/portalSim/simTeams.js");
  const baseUrl = "https://we-draft.com";
  const today = new Date().toISOString().split("T")[0];

  /* =========================
     PLAYERS
  ========================= */
  console.log("🔄 Fetching player data from Firestore...");
  const allPlayers = await getAllDocs("players");
  console.log(`✅ Found ${allPlayers.length} players.`);
  // An empty read means something went wrong, not that the site has no
  // players — keep the sitemap that's there rather than shrink it.
  if (!allPlayers.length) throw new Error("No players read; keeping the existing sitemap.");

  // Newest public evaluation per player — a new or edited written take is
  // the biggest change a player page gets, so its date moves the page's
  // lastmod (and Google re-crawls it). One collection-group query; the
  // rules let anyone read public evals. users/{uid}/evaluations mirrors
  // match too, so only players/{id}/evaluations docs count. A failed read
  // just leaves lastmod on the player record, as before.
  const lastEvalMs = new Map();
  try {
    // orderBy rides the existing (visibility, updatedAt desc) index.
    const evalSnap = await getDocs(query(collectionGroup(db, "evaluations"), where("visibility", "==", "public"), orderBy("updatedAt", "desc")));
    for (const d of evalSnap.docs) {
      const playerRef = d.ref.parent.parent;
      if (!playerRef || playerRef.parent.id !== "players") continue;
      const ms = d.data().updatedAt?.toMillis?.() || 0;
      if (ms > (lastEvalMs.get(playerRef.id) || 0)) lastEvalMs.set(playerRef.id, ms);
    }
    console.log(`✅ Public evaluations: ${evalSnap.size} (${lastEvalMs.size} players).`);
  } catch (e) {
    console.warn("⚠️ Couldn't read public evaluations — player lastmod uses the player record only:", e.message);
  }

  const playerPages = [];
  // Every player also has a Find Comparison page (/comparison/<Slug>, see
  // Comparison.js) — same slug, same lastmod.
  const comparisonPages = [];

  for (const doc of allPlayers) {
    const data = doc.data();
    const slug = data?.Slug;
    // Unreleased classes are admin-only (src/utils/prospectYears.js).
    if (UNRELEASED_YEARS.includes(String(data?.Eligible))) continue;

    if (!isValidSlug(slug)) {
      console.warn("⚠️ Skipping invalid player slug:", slug);
      continue;
    }

    // AdminPanel.js's player editor now stamps updatedAt on every save
    // (both create and edit) — falls back to today for any player last
    // touched before that started, which won't have the field at all.
    // …or the newest public evaluation, whichever is later.
    const lastmod = data.updatedAt?.toDate?.()
      ? new Date(Math.max(data.updatedAt.toMillis(), lastEvalMs.get(doc.id) || 0)).toISOString().split("T")[0]
      : today;

    playerPages.push({
      path: `/player/${slug}`,
      priority: 0.7,
      lastmod,
    });
    comparisonPages.push({
      path: `/comparison/${slug}`,
      priority: 0.6,
      lastmod,
    });
  }

  /* =========================
     NEWS ARTICLES
  ========================= */
console.log("🔄 Fetching news articles from Firestore...");
  const allNews = await getAllNews();
  const allArticles = await getAllArticles();
  console.log(`✅ Found ${allNews.length} news + ${allArticles.length} articles.`);

  const newsPages = [];

  for (const doc of [...allNews, ...allArticles]) {
    const data = doc.data();
    const slug = data?.slug;

    if (!isValidSlug(slug)) {
      console.warn("⚠️ Skipping invalid article slug:", slug);
      continue;
    }

    const lastmod =
      data.updatedAt?.toDate?.()
        ? data.updatedAt.toDate().toISOString().split("T")[0]
        : data.publishedAt?.toDate?.()
        ? data.publishedAt.toDate().toISOString().split("T")[0]
        : today;

    // avoid duplicates if same slug exists in both collections
    if (!newsPages.find(p => p.path === `/news/${slug}`)) {
      newsPages.push({
        path: `/news/${slug}`,
        priority: 0.8, // bumped up — articles are high value SEO
        lastmod,
      });
    }
  }
/* =========================
   TEAM PAGES
========================= */
console.log("🔄 Fetching team data from Firestore...");
const allTeams = await getAllTeams();
console.log(`✅ Found ${allTeams.length} teams.`);

const teamPages = [];

for (const doc of allTeams) {
  const data = doc.data();
  const school = data?.School;

  // Prefer the manually-set Slug field from Firestore (e.g. "lt").
  // Fall back to the auto-generated long-form slug only if it's missing.
  const manualSlug = data?.Slug;
  const slug = isValidSlug(manualSlug) ? manualSlug : toTeamSlug(school);

  if (!isValidSlug(slug)) {
    console.warn("⚠️ Skipping invalid team slug:", school);
    continue;
  }

  // AdminPanel.js's branding manager (TeamBrandingPane) already stamps
  // updatedAt on every school save — falls back to today for any school
  // that predates that field existing.
  const lastmod = data.updatedAt?.toDate?.()
    ? data.updatedAt.toDate().toISOString().split("T")[0]
    : today;

  teamPages.push({
    path: `/team/${slug}`,
    priority: 0.65,
    lastmod,
  });
}

  /* =========================
     GAME PAGES
  ========================= */
  console.log("🔄 Fetching games from Firestore...");
  const allGames = await getAllGames();
  console.log(`✅ Found ${allGames.length} games.`);

  const gamePages = [];

  for (const doc of allGames) {
    const data = doc.data();
    // Field is capitalized `Slug` here (schedule26's own convention),
    // unlike players/news/articles' lowercase `slug`.
    const slug = data?.Slug;

    if (!isValidSlug(slug)) {
      console.warn("⚠️ Skipping invalid game slug:", slug);
      continue;
    }

    const lastmod =
      data.updatedAt?.toDate?.()
        ? data.updatedAt.toDate().toISOString().split("T")[0]
        : today;

    // A game's page is its We-Draft Live page (/live/{slug}) once it's
    // matched to a CFBD game — every real game; a "TBD vs …" placeholder
    // with no match keeps its old /game/{slug} page.
    gamePages.push({
      path: data.CFBDGameId != null ? `/live/${slug}` : `/game/${slug}`,
      priority: 0.6,
      lastmod,
    });
  }

  /* =========================
     STATIC PAGES
  ========================= */
  const staticPages = [
    { path: "/", priority: 1.0, lastmod: today },
    { path: "/news", priority: 0.8, lastmod: today },
    { path: "/tv", priority: 0.8, lastmod: today },
    { path: "/cfb", priority: 0.7, lastmod: today },
    { path: "/cfb/schedule", priority: 0.65, lastmod: today },
    // Every /cfb/stats view — overview, player stat groups, leader
    // categories, team offense / defense (src/utils/cfbSeo.mjs).
    ...cfbStatPaths.map((path) => ({ path, priority: path === "/cfb/stats" ? 0.65 : 0.6, lastmod: today })),
    { path: "/live", priority: 0.75, lastmod: today },
    { path: "/community", priority: 0.8, lastmod: today },
    { path: "/boards", priority: 0.8, lastmod: today },
    { path: "/comparison", priority: 0.7, lastmod: today },
    { path: "/draftorder", priority: 0.8, lastmod: today },
    // Past drafts, 2000–2026 (pages/DraftHistory.jsx).
    { path: "/draft/history", priority: 0.7, lastmod: today },
    ...Array.from({ length: 27 }, (_, i) => 2026 - i).map((y) => ({ path: `/draft/${y}`, priority: y >= 2017 ? 0.7 : 0.6, lastmod: today })),
    // Draft events: the calendar and each event's page (utils/events.js).
    { path: "/events", priority: 0.75, lastmod: today },
    ...["combine", "senior-bowl", "east-west-bowl", "pro-days"].flatMap((ev) => [
      { path: `/events/${ev}/2027`, priority: 0.7, lastmod: today },
      { path: `/events/${ev}/2027/participants`, priority: 0.6, lastmod: today },
    ]),
    { path: "/events/combine/2027/results", priority: 0.65, lastmod: today },
    // Draft declarations: the early-entrant tracker + the out-of-eligibility list.
    { path: "/events/declarations/2027", priority: 0.7, lastmod: today },
    { path: "/events/declarations/2027/out-of-eligibility", priority: 0.6, lastmod: today },
    // Senior Bowl Top Performers (WX content) — the latest only; editions are noindex.
    { path: "/events/senior-bowl/2027/performances", priority: 0.65, lastmod: today },
    ...["qb", "rb", "wr", "te", "ol", "edge", "dl", "lb", "db"].map((pos) => ({ path: `/events/combine/2027/results/${pos}`, priority: 0.5, lastmod: today })),
    // The Combine hub: all-time position averages + records, each position's profile, every year.
    { path: "/events/combine", priority: 0.7, lastmod: today },
    { path: "/events/combine/years", priority: 0.5, lastmod: today },
    // Each drill's all-time top 10 across every position.
    ...["40-yard-dash", "vertical-jump", "broad-jump", "bench-press", "3-cone-drill", "20-yard-shuttle"]
      .map((d) => ({ path: `/events/combine/${d}`, priority: 0.65, lastmod: today })),
    // Every past Combine since 2000: its results page.
    ...Array.from({ length: 27 }, (_, i) => 2026 - i).map((y) => ({ path: `/events/combine/${y}`, priority: y >= 2020 ? 0.55 : 0.45, lastmod: today })),
    ...["qb", "rb", "wr", "te", "ol", "edge", "dl", "lb", "db"].map((pos) => ({ path: `/events/combine/${pos}`, priority: 0.6, lastmod: today })),
    // Each drill's all-time ranking at each position (components/events/CombineProfiles.jsx DRILL_PAGES).
    ...["qb", "rb", "wr", "te", "ol", "edge", "dl", "lb", "db"].flatMap((pos) => ["40-yard-dash", "vertical-jump", "broad-jump", "bench-press", "3-cone-drill", "20-yard-shuttle"]
      .map((d) => ({ path: `/events/combine/${pos}/${d}`, priority: 0.5, lastmod: today }))),
    // The Draft Sim's own two pages (/draftsim, /draftsim/2028) are in
    // sitemap-sim.xml (api/sitemap-sim.js), dated live by the Weekly Mock.
    // Re-drafts of past classes: their data only changes when it's rebuilt.
    ...REDRAFT_YEARS.map((y) => ({ path: `/draftsim/${y}`, priority: 0.5, lastmod: REDRAFT_RELEASED })),
    // What fans draft (rebuilt every 3 hours — scripts/buildSimInsights.mjs).
    // Dynasty rookie rankings (src/utils/dynasty/rankings.js DYNASTY_RANK_YEARS).
    ...(DYNASTY_RELEASED ? [...["2027", "2028", "2029", "2030"].map((y) => ({ path: `/dynasty/${y}`, priority: y === "2027" ? 0.8 : 0.65, lastmod: today })), { path: "/devy", priority: 0.8, lastmod: today }] : []),
    { path: "/draftsim/community", priority: 0.7, lastmod: today },
    // Dynasty Draft Sim (fantasy rookie drafts), each class.
    ...["2027", "2028", "2029"].map((y) => ({ path: `/draftsim/dynasty/${y}`, priority: y === "2027" ? 0.7 : 0.55, lastmod: today })),
    // Transfer Portal Sim (each school's page is with portalSimPages below).
    { path: "/portalsim", priority: 0.8, lastmod: today },
    { path: "/portalsim/community", priority: 0.55, lastmod: today },
    { path: "/portalsim/recent", priority: 0.5, lastmod: today },
    // Transfer Portal board, updates feed and position boards (team pages
    // are with portalPages below). Released 2026-11-18.
    { path: "/portal", priority: 0.8, lastmod: today },
    ...(PORTAL_PUBLIC ? [{ path: "/portal/mock", priority: 0.75, lastmod: today },
      ...["qb", "rb", "wr", "te", "ol", "edge", "dl", "lb", "db"].map((pos) => ({ path: `/portal/mock/${pos}`, priority: 0.55, lastmod: today }))] : []),
    { path: "/portal/news/updates", priority: 0.6, lastmod: today },
    ...["qb", "rb", "wr", "te", "ol", "edge", "dl", "lb", "db", "k", "p"].map((pos) => ({ path: `/portal/${pos}`, priority: 0.55, lastmod: today })),
    { path: "/mocks", priority: 0.7, lastmod: today },
    { path: "/profile", priority: 0.6, lastmod: today },
    // We-Pick lives inside We-Draft Live now (/live/we-pick…); the old
    // /we-pick URLs just redirect there, so only the new ones are listed.
    { path: "/live/we-pick", priority: 0.8, lastmod: today },
    { path: "/live/we-pick/standings", priority: 0.7, lastmod: today },
    { path: "/live/we-pick/stats", priority: 0.6, lastmod: today },
    // Legal — low priority (utility pages, not content anyone searches for)
    // but still worth Google actually crawling/indexing, same reasoning as
    // every other static page here.
    { path: "/about", priority: 0.5, lastmod: today },
    { path: "/terms", priority: 0.3, lastmod: today },
    { path: "/privacy", priority: 0.3, lastmod: today },
    { path: "/guidelines", priority: 0.3, lastmod: today },
    { path: "/cookies", priority: 0.3, lastmod: today },
  ];

  /* =========================
     COMMUNITY BOARD — year + position variants
     (/community/:year and /community/:year/:position, e.g.
     /community/2027/qb — CommunityBoard.js's own route). These were never
     enumerated here before, so Google had no sitemap entry — and no real
     <a>/<Link> anywhere on the site points at a position variant either,
     they're only reachable by clicking a filter chip that does a
     client-side navigate() — so they had no crawlable path to them at all.
     ACTIVE_YEARS/ARCHIVE_YEARS/POSITION_LABELS below must be kept in sync
     with the same constants in src/pages/CommunityBoard.js by hand — this
     plain Node script can't import that file (it drags in React/JSX this
     script isn't set up to run).
  ========================= */
  const COMMUNITY_ARCHIVE_YEARS = ["2026"];
  // 2030 (src/utils/prospectYears.js) is listed only once it has players,
  // the same rule the board's year tabs follow — and not while unreleased.
  const COMMUNITY_ACTIVE_YEARS = ["2027", "2028", "2029", "2030"]
    .filter((y) => !UNRELEASED_YEARS.includes(y))
    .filter((y) => y <= "2029" || allPlayers.some((d) => String(d.data()?.Eligible) === y));
  // The board's real positions only — OT/OG/C, DT/DE and CB/S are sub-tab
  // filters on the OL / DL / DB pages, and their URLs redirect there.
  const COMMUNITY_POSITIONS = [
    "QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB", "K", "P", "LS",
  ];
  const communityYears = [...COMMUNITY_ACTIVE_YEARS, ...COMMUNITY_ARCHIVE_YEARS];

  const communityBoardPages = [];
  for (const yr of communityYears) {
    // CommunityBoard.js's own yearPath() collapses the no-position 2027
    // URL down to the bare "/community" (already in staticPages above) —
    // every other year still gets its own year-only page.
    if (yr !== "2027") {
      communityBoardPages.push({ path: `/community/${yr}`, priority: 0.7, lastmod: today });
    }
    for (const pos of COMMUNITY_POSITIONS) {
      communityBoardPages.push({ path: `/community/${yr}/${pos.toLowerCase()}`, priority: 0.55, lastmod: today });
    }
  }
  // Round pages — /community/{yr}/{pos}/{round} ("2028 NFL Draft First Round
  // Running Back Rankings"). Must match ROUND_YEARS / ROUND_POSITIONS /
  // ROUND_PAGES in src/pages/CommunityBoard.js by hand. Community grades are
  // averaged in the browser, so every one is listed; a page that loads with
  // nobody in it marks itself noindex.
  const ROUND_YEARS = ["2027", "2028"].filter((y) => !UNRELEASED_YEARS.includes(y));
  const ROUND_POSITIONS = ["qb", "rb", "wr", "te", "ol", "edge", "dl", "lb", "db"];
  const ROUND_SLUGS = ["first-round", "second-round", "third-round", "fourth-round", "fifth-round", "sixth-round", "seventh-round", "day-2", "day-3"];
  for (const yr of ROUND_YEARS) {
    for (const pos of ROUND_POSITIONS) {
      for (const slug of ROUND_SLUGS) {
        communityBoardPages.push({ path: `/community/${yr}/${pos}/${slug}`, priority: slug === "first-round" ? 0.55 : 0.5, lastmod: today });
      }
    }
  }

  /* =========================
     NFL TEAM + STAFF PAGES
     /nfl/{abbr} (Targets) with its Projected Picks / Staff / Depth Chart /
     Draft History tabs
     (NFLTeamPage.jsx), and /staff/{slug} with its tabs (StaffPage.jsx) for
     every current head coach and GM. NFL_TEAM_ABBRS must match
     src/utils/coachHistory.js by hand (same reason as the community lists
     above).
  ========================= */
  const NFL_TEAM_ABBRS = [
    "ARI", "ATL", "BAL", "BUF", "CAR", "CHI", "CIN", "CLE", "DAL", "DEN", "DET", "GB", "HOU", "IND", "JAX", "KC",
    "LV", "LAC", "LAR", "MIA", "MIN", "NE", "NO", "NYG", "NYJ", "PHI", "PIT", "SF", "SEA", "TB", "TEN", "WAS",
  ];
  const nflPages = NFL_TEAM_ABBRS.flatMap((abbr) => {
    const base = `/nfl/${abbr.toLowerCase()}`;
    return [
      { path: base, priority: 0.7, lastmod: today },
      { path: `${base}/picks`, priority: 0.6, lastmod: today },
      { path: `${base}/staff`, priority: 0.55, lastmod: today },
      { path: `${base}/depth`, priority: 0.55, lastmod: today },
      { path: `${base}/history`, priority: 0.5, lastmod: today },
      // That team's Draft Sim, both classes.
      { path: `/draftsim/${abbr.toLowerCase()}`, priority: 0.65, lastmod: today },
      { path: `/draftsim/2028/${abbr.toLowerCase()}`, priority: 0.5, lastmod: today },
    ];
  });

  /* =========================
     WEEKLY MOCK
     Each team's page (/mocks/{abbr}, WeeklyTeamMock.jsx — the permanent
     URLs) and the class's full mock (/mocks/{year}, its current week),
     dated by when that week was published (Eastern time, the date the
     pages show) — not by this run. None before the first Weekly Mock is
     published. A week's /view URL redirects there (the current week) or is
     noindexed (past weeks, ViewMock.js), so they're left out.
  ========================= */
  console.log("🔄 Fetching the Weekly Mock summaries from Firestore...");
  const weeklyMockPages = [];
  for (const cls of WEEKLY_CLASSES) {
    const weekly = await getWeeklyMockSummary(cls.doc);
    const weeklyDate = weekly?.publishedAt?.toDate?.()?.toLocaleDateString("en-CA", { timeZone: "America/New_York" }) || null;
    if (!weekly || !weeklyDate) continue;
    const priority = cls.suffix ? 0.6 : 0.7;
    // A team page whose first pick has a graphic lists it (its permanent
    // URL — the image there is always the current week's).
    const graphics = cls.teamPages === false ? new Set() : await firstPickGraphicTeams(weekly.weekId, NFL_TEAM_ABBRS);
    weeklyMockPages.push(
      ...(cls.teamPages === false ? [] : NFL_TEAM_ABBRS.map((abbr) => ({
        path: `/mocks/${abbr.toLowerCase()}${cls.suffix}`, priority, lastmod: weeklyDate,
        ...(graphics.has(abbr) ? { image: `${baseUrl}/api/first-pick?team=${abbr.toLowerCase()}&year=${cls.year}` } : {}),
      }))),
      { path: `/mocks/${cls.year}`, priority: priority + 0.05, lastmod: weeklyDate },
      // Its later rounds, each its own page (/mocks/{year}/round-{n} —
      // weeklyMockNews.js weeklyRoundHref; Round 1 is /mocks/{year}).
      ...Array.from({ length: Math.max(0, (Number(weekly.rounds) || 1) - 1) }, (_, i) => ({
        path: `/mocks/${cls.year}/round-${i + 2}`, priority: priority - 0.05, lastmod: weeklyDate,
      })),
    );
    console.log(`✅ ${cls.year} Weekly Mock published ${weeklyDate}${graphics.size ? ` — ${graphics.size} First Pick graphics` : ""}.`);
  }
  console.log(`✅ ${weeklyMockPages.length} Weekly Mock pages.`);

  /* =========================
     DRAFT RISERS — each class's latest list (/risers/{year}), dated to its
     last Save; a class with no list yet is left out. Past editions
     (/risers/{year}/{date}) are noindexed, like past Weekly Mock weeks.
  ========================= */
  const riserPages = [];
  for (const [i, year] of ["2027", "2028", "2029"].entries()) {
    const snap = await getDoc(doc(db, "risers", year)).catch(() => null);
    const data = snap?.exists() ? snap.data() : null;
    if (!(data?.players || []).length) continue;
    const lastmod = data.updatedAt?.toDate?.()?.toLocaleDateString("en-CA", { timeZone: "America/New_York" }) || today;
    riserPages.push({ path: `/risers/${year}`, priority: i ? 0.6 : 0.75, lastmod });
  }
  console.log(`✅ ${riserPages.length} Draft Risers pages.`);

  /* =========================
     MEET THE CLASS OF 2030 (/class-of-2030) and the high school prospects
     page (/early-look — working name): only once the admin releases them
     (live). Before that the rules keep them unreadable here, so they're
     left out either way. Past Early Look editions are noindexed.
  ========================= */
  const prospectPages = [];
  for (const [coll, id, path, priority] of [["classIntro", "2030", "/class-of-2030", 0.7], ["earlyLook", "current", "/early-look", 0.65]]) {
    const snap = await getDoc(doc(db, coll, id)).catch(() => null);
    const data = snap?.exists() ? snap.data() : null;
    if (!data?.live) continue;
    const lastmod = data.updatedAt?.toDate?.()?.toLocaleDateString("en-CA", { timeZone: "America/New_York" }) || today;
    prospectPages.push({ path, priority, lastmod });
  }
  console.log(`✅ ${prospectPages.length} high school prospect pages (released only).`);

  /* =========================
     PLAYER NEWS — /player/{slug}/news (utils/playerHubs.js), released hubs
     only (the rules keep the rest unreadable here). Dated like the page's
     "Updated" line: the admin's last Save or the latest Weekly Mock he's in,
     whichever is newer. Past editions (/news/{date}) are noindexed.
  ========================= */
  const playerNewsPages = [];
  {
    const hubs = await getDocs(query(collection(db, "playerHubs"), where("live", "==", true))).catch(() => null);
    const summaries = {};
    for (const h of hubs?.docs || []) {
      const data = h.data();
      if (!data.slug) continue;
      const y = String(data.year || "");
      if (!(y in summaries)) summaries[y] = await getWeeklyMockSummary(y === "2027" ? "weeklyMock" : `weeklyMock${y}`).catch(() => null);
      const s = summaries[y];
      const saved = data.updatedAt?.toMillis?.() || 0;
      const mocked = s?.players?.[h.id] ? s.publishedAt?.toMillis?.() || 0 : 0;
      const ms = Math.max(saved, mocked);
      const lastmod = ms ? new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" }) : today;
      playerNewsPages.push({ path: `/player/${data.slug}/news`, priority: 0.8, lastmod });
    }
  }
  console.log(`✅ ${playerNewsPages.length} Player News pages (released only).`);

  /* =========================
     PORTAL NEWS — /portal/news and its IN / OUT and position pages, like the
     Risers: only once a board is published (portalNews/current has players),
     dated to its last Save, and only the pages that have someone on them
     (an empty position page has nothing to rank, so it's left out here).
  ========================= */
  // The portal's own records and moves: Portal News's sides, and each team
  // page's real last-changed date (it used to say "today" for all of them,
  // which Google learns to ignore).
  const portalRecords = new Map();
  const portalMoved = {}; // { [school]: ms }
  {
    const [inP, cyc, board, manual, commits] = await Promise.all([
      getDocs(query(collection(db, "players"), where("InPortal", "==", true))),
      getDocs(query(collection(db, "players"), where("PortalCycle", "==", String(activePortalSeason())))),
      getDoc(doc(db, "compSnapshots", "_portal_board")), getDoc(doc(db, "config", "portalManual")), getDoc(doc(db, ...COMMITS_DOC)),
    ]);
    const mark = (school, ms) => { if (school && ms > (portalMoved[school] || 0)) portalMoved[school] = ms; };
    [...inP.docs, ...cyc.docs].forEach((d) => portalRecords.set(d.id, d.data()));
    const moves = [...[...portalRecords.values()].map((p) => moveOfPlayer(p)), ...Object.values(manual.data()?.entries || {}).map(moveOfManual),
      ...(board.data()?.entries || []).filter((e) => !e.x).map((e) => ({ from: e.from, to: e.to, ms: e.d || 0 }))].filter(Boolean);
    moves.forEach((m) => { mark(m.from, m.ms); mark(m.to, m.ms); });
    Object.entries(commits.data()?.teams || {}).forEach(([slug, t]) => mark(`/${slug}`, t.at || 0));
  }
  const portalNewsPages = [];
  {
    const snap = await getDoc(doc(db, ...PORTAL_NEWS_DOC)).catch(() => null);
    const data = snap?.exists() ? snap.data() : null;
    const entries = data?.entries || [];
    if (entries.length) {
      const lastmod = data.updatedAt?.toDate?.()?.toLocaleDateString("en-CA", { timeZone: "America/New_York" }) || today;
      // His own record knows first (utils/portalCommits.js moveOfPlayer).
      const sideOf = (e) => (e.status === "committed" || moveOfPlayer(portalRecords.get(e.id))?.status === "committed" ? "out" : "in");
      const has = (pos, side) => entries.some((e) => (!pos || newsPosGroup(e.pos) === pos) && (!side || sideOf(e) === side));
      for (const pos of ["", ...NEWS_POSITIONS]) {
        // (The bare addresses show the IN list and name it as the original.)
        for (const side of ["in", "out"]) {
          if (!has(pos, side)) continue;
          portalNewsPages.push({ path: newsPath(pos, side), priority: !pos ? 0.75 : 0.6, lastmod });
        }
      }
    }
  }
  console.log(`✅ ${portalNewsPages.length} Portal News pages.`);

  console.log("🔄 Fetching current staff from Firestore...");
  const staffDocs = await getCurrentStaff();
  const staffPages = [];
  for (const docSnap of staffDocs) {
    const data = docSnap.data();
    const slug = docSnap.id;
    const hasPage = (data.Current || []).some((c) => ["HC", "IHC", "GM"].includes(c.Role));
    if (!hasPage) continue;
    if (!isValidSlug(slug)) {
      console.warn("⚠️ Skipping invalid staff slug:", slug);
      continue;
    }
    const lastmod = typeof data.updatedAt === "string" ? data.updatedAt.split("T")[0] : today;
    staffPages.push(
      { path: `/staff/${slug}`, priority: 0.65, lastmod },
      { path: `/staff/${slug}/targets`, priority: 0.55, lastmod },
      { path: `/staff/${slug}/record`, priority: 0.5, lastmod },
      { path: `/staff/${slug}/career`, priority: 0.45, lastmod },
    );
  }
  console.log(`✅ Found ${staffPages.length / 4} staff pages.`);

  /* =========================
     WRITE FILE
  ========================= */
// Split into chunks of 1000
  const chunkSize = 1000;
  // Everything — the NFL team, staff and Weekly Mock pages too (they were
  // built but left out of this list until 2026-10-26).
  const portalSimPages = Object.keys(portalSimTeams).map((slug) => ({ path: `/portalsim/${slug}`, priority: 0.6, lastmod: today }));

  /* High school pages (released 2026-11-20): /hs and /hs/nfl, every state
     (/hs/{st}, /hs/{st}/nfl) with data, and every school page
     (/hs/{st}/{school} — a school with a logo, hsPath of its Slug). Read
     from the precomputed docs: hsAlumni/_hub, then each _state_{ST}. */
  const hsPages = [];
  try {
    const hub = await getDoc(doc(db, "hsAlumni", "_hub"));
    const states = hub.exists() ? (hub.data().states || []).map((x) => x.a).filter(Boolean) : [];
    if (states.length) {
      hsPages.push({ path: "/hs", priority: 0.75, lastmod: today }, { path: "/hs/nfl", priority: 0.7, lastmod: today });
      const stateDocs = await Promise.all(states.map((a) => getDoc(doc(db, "hsAlumni", `_state_${a}`)).catch(() => null)));
      const seen = new Set();
      states.forEach((a, i) => {
        const st = a.toLowerCase();
        hsPages.push({ path: `/hs/${st}`, priority: 0.6, lastmod: today }, { path: `/hs/${st}/nfl`, priority: 0.55, lastmod: today });
        const d = stateDocs[i];
        (d?.exists() ? d.data().schools || [] : []).forEach((x) => {
          const m = /^(.+)-([a-z]{2})$/.exec(String(x?.[5] || ""));
          if (!m) return;
          const path = `/hs/${m[2]}/${m[1]}`;
          if (seen.has(path)) return;
          seen.add(path);
          hsPages.push({ path, priority: 0.5, lastmod: today });
        });
      });
    }
  } catch (e) {
    console.warn("High school pages skipped:", e.message);
  }
  console.log(`✅ ${hsPages.length} high school pages.`);
  // Interactive maps: the directory, the draft map, every FBS school's recruiting map.
  // Admin-only for now (user, 2026-11-18) — flip MAPS_RELEASED to list them.
  const MAPS_RELEASED = false;
  const mapPages = [
    { path: "/map", priority: 0.6, lastmod: today },
    { path: "/map/draft", priority: 0.7, lastmod: today },
  ];
  // Transfer Portal team pages (/portal/{slug}, utils/portalTeams.js) and their tabs.
  const { buildPortalTeams, portalTeamSlug } = await import("../src/utils/portalTeams.js");
  const portalTeamSlugs = Object.keys(buildPortalTeams(allTeams.map((d) => d.data())));
  portalTeamSlugs.forEach((slug) => mapPages.push({ path: `/map/${slug}`, priority: 0.5, lastmod: today }));
  const movedBySlug = {};
  Object.entries(portalMoved).forEach(([k, ms]) => { const s = k.startsWith("/") ? k.slice(1) : portalTeamSlug(k); movedBySlug[s] = Math.max(movedBySlug[s] || 0, ms); });
  const portalDay = (slug) => (movedBySlug[slug] ? new Date(movedBySlug[slug]).toLocaleDateString("en-CA", { timeZone: "America/New_York" }) : PORTAL_REBUILT);
  const portalPages = portalTeamSlugs.flatMap((slug) => [
    // The main page of the three since 2026-12-27 (Team Needs is on /targets).
    { path: `/portal/${slug}`, priority: 0.7, lastmod: portalDay(slug) },
    { path: `/portal/${slug}/roster`, priority: 0.6, lastmod: portalDay(slug) },
    { path: `/portal/${slug}/roster/${activePortalSeason() + 1}`, priority: 0.5, lastmod: portalDay(slug) },
    { path: `/portal/${slug}/targets`, priority: PORTAL_PUBLIC ? 0.7 : 0.6, lastmod: PORTAL_PUBLIC ? today : portalDay(slug) },
    ...(PORTAL_PUBLIC ? [{ path: `/portal/mock/${slug}`, priority: 0.55, lastmod: today }] : []),
  ]);
  const allUrls = [...staticPages, ...communityBoardPages, ...teamPages, ...nflPages, ...portalSimPages, ...portalPages, ...hsPages, ...(MAPS_RELEASED ? mapPages : []), ...weeklyMockPages, ...riserPages, ...prospectPages, ...playerNewsPages, ...portalNewsPages, ...staffPages, ...playerPages, ...comparisonPages, ...newsPages, ...gamePages];
  const chunks = [];
  
  for (let i = 0; i < allUrls.length; i += chunkSize) {
    chunks.push(allUrls.slice(i, i + chunkSize));
  }

  chunks.forEach((chunk, idx) => {
    const chunkXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${chunk.map(u => `
  <url>
    <loc>${baseUrl}${u.path}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <priority>${u.priority}</priority>${u.image ? `
    <image:image><image:loc>${u.image.replace(/&/g, "&amp;")}</image:loc></image:image>` : ""}
  </url>`).join("")}
</urlset>`;
    fs.writeFileSync(`public/sitemap-${idx + 1}.xml`, chunkXml);
  });

  // Write sitemap index
  const sitemapIndex = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${chunks.map((_, idx) => `
  <sitemap>
    <loc>${baseUrl}/sitemap-${idx + 1}.xml</loc>
    <lastmod>${today}</lastmod>
  </sitemap>`).join("")}
  <sitemap>
    <loc>${baseUrl}/sitemap-sim.xml</loc>
  </sitemap>
</sitemapindex>`;

  fs.writeFileSync("public/sitemap.xml", sitemapIndex);

console.log(
  `✅ sitemap.xml generated
  - ${staticPages.length} static pages
  - ${communityBoardPages.length} community board pages
  - ${teamPages.length} team pages
  - ${nflPages.length} NFL team pages
  - ${portalSimPages.length} Transfer Portal Sim team pages
  - ${portalPages.length} Transfer Portal team pages (all tabs)
  - ${MAPS_RELEASED ? mapPages.length : 0} map pages
  - ${weeklyMockPages.length} Weekly Mock pages
  - ${staffPages.length} staff pages
  - ${playerPages.length} player pages
  - ${comparisonPages.length} comparison pages
  - ${newsPages.length} news articles
  - ${gamePages.length} games`
);
}

// Run
generateSitemap().catch((err) =>
  console.error("❌ Sitemap generation failed:", err)
);