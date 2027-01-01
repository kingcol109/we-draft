// src/pages/AdminPanel.js
import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import LiveDropWipe from "../components/studio/LiveDropWipe";
import { cleanXHandle, xProfileUrl } from "../utils/socialHandles";
import { matchHighSchool, STATE_NAME as HS_STATE_NAME } from "../utils/highSchoolMatch";
import { hsPath } from "../utils/hsRanks";
import { isUnreleasedYear } from "../utils/prospectYears";
import { igApi } from "../utils/instagram/api";
import { collection, collectionGroup, getDocs, getDoc, addDoc, doc, updateDoc, setDoc, deleteDoc, deleteField, query, where, serverTimestamp, arrayUnion, arrayRemove, writeBatch, increment, Timestamp } from "firebase/firestore";
import AdminDailyVisitors from "../components/AdminDailyVisitors";
import AdminUserTiers from "../components/AdminUserTiers";
import { etDay } from "../utils/userTiers";
import { auth, db } from "../firebase";
import { Helmet } from "react-helmet-async";
import { useAuth } from "../context/AuthContext";
import { DndContext, closestCenter, useSensor, useSensors, PointerSensor } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import ArticlesManager from "../components/ArticlesManager";
import ContentCalendarManager from "../components/ContentCalendarManager";
import LoadingSpinner from "../components/LoadingSpinner";
import VideoSuggester from "../components/VideoSuggester";
import TrendSuggester from "../components/TrendSuggester";
import VideoWorkshop, { addWorkshopIdea } from "../components/VideoWorkshop";
import VideoConcepts from "../components/VideoConcepts";
import DraftOrderEditor from "../components/DraftOrderEditor";
import CfbUniverseSearch from "../components/CfbUniverseSearch";
import AdminTransferPortal from "../components/AdminTransferPortal";
import AdminPortalGrades from "../components/AdminPortalGrades";
import AdminPortalSim from "../components/AdminPortalSim";
import AdminPortalSimStats from "../components/AdminPortalSimStats";
import AdminPortalTargets from "../components/AdminPortalTargets";
import AdminPortalPages from "../components/AdminPortalPages";
import AdminPortalManual from "../components/AdminPortalManual";
import AdminPortalNews from "../components/AdminPortalNews";
import AdminPortalCommits from "../components/AdminPortalCommits";
import { portalMovePages, recachePages } from "../utils/recachePage";
import AdminEligibility from "../components/AdminEligibility";
import AdminBoardManager from "../components/AdminBoardManager";
import { sendVerifiedMessage, VERIFIED_MESSAGE } from "../utils/userMessages";
import { currentDraftClass, classTag, firstClassFor } from "../utils/eligibility";
import { enterPortal, withdrawPortal, resolvePortal, removeFromPortal, applyMove } from "../utils/portalMoves";
import { removeCompletely } from "../utils/portalManualStore";
import AdminGo, { useAdminMobile } from "../components/AdminGo";
import AdminTalkReports from "../components/AdminTalkReports";
import AdminUniverseTeams from "../components/AdminUniverseTeams";
import AdminSubPositions from "../components/AdminSubPositions";
import AdminProspectRoles from "../components/AdminProspectRoles";
import AdminStreamManager from "../components/AdminStreamManager";
import AdminYouTubeAnalytics from "../components/AdminYouTubeAnalytics";
import AdminAdsManager from "../components/AdminAdsManager";
import AdminShop from "../components/AdminShop";
import AdminRevenue from "../components/AdminRevenue";
import AdminPlus from "../components/AdminPlus";
import AdminCreators from "../components/AdminCreators";
// Print layouts — the printed evaluation page / draft-class magazine (components/AdminPrint.jsx).
import AdminPrint from "../components/AdminPrint";
import AdminCoachHistory from "../components/AdminCoachHistory";
import { NFL_TEAMS } from "../utils/coachHistory";
import { accoladeSlug, indexIconRow, unindexIconRow } from "../utils/accoladeIcons";
import { loadHighSchools, cacheHighSchool, uncacheHighSchool } from "../utils/adminHighSchools";
import AdminMockDraft from "../components/AdminMockDraft";
import AdminResearch from "../components/AdminResearch";
import AdminProspectResearch from "../components/AdminProspectResearch";
import AdminPhotos from "../components/AdminPhotos";
import AdminRisers from "../components/AdminRisers";
import AdminDynasty from "../components/AdminDynasty";
import AdminSeniorBowlPerf from "../components/AdminSeniorBowlPerf";
import AdminClassIntro from "../components/AdminClassIntro";
import AdminEarlyLook from "../components/AdminEarlyLook";
import AdminPlayerHubs from "../components/AdminPlayerHubs";
import AdminNflTargets from "../components/AdminNflTargets";
import { EARLY_LOOK } from "../utils/earlyLook";
import AdminCombine from "../components/AdminCombine";
import AdminSideGraphics from "../components/AdminSideGraphics";
import AdminDraftBreakdowns from "../components/AdminDraftBreakdowns";
import AdminClassBreakdowns from "../components/AdminClassBreakdowns";
import DrafthousePackage from "../components/drafthouse/DrafthousePackage";
import DraftLotteryPackage from "../components/draftLottery/DraftLotteryPackage";
import PlaylistThumbs from "../components/playlistThumbs/PlaylistThumbs";
import AdminVideoAssets from "../components/AdminVideoAssets";
import FilmManager from "../components/film/FilmManager";
import AdminProDayIcons from "../components/AdminProDayIcons";
import AdminEvents from "../components/AdminEvents";
import AdminYouTubeGraphics from "../components/AdminYouTubeGraphics";
import AdminThumbAnalytics from "../components/AdminThumbAnalytics";
import AdminInstagram from "../components/AdminInstagram";
import AdminPress from "../components/AdminPress";
import AdminEmail from "../components/AdminEmail";
import AdminWeeklyEmail from "../components/AdminWeeklyEmail";
import AdminSubscribers from "../components/AdminSubscribers";
import AdminInstagramAnalytics from "../components/AdminInstagramAnalytics";
import AdminSocial from "../components/AdminSocial";
import AdminX from "../components/AdminX";
import AdminWeU from "../components/AdminWeU";
import { RANKINGS_LIMIT, rankingsWeekKey, fetchWeekRankMap } from "../utils/rankings";
import { STAT_METRICS, computePositionStats, draftedPlayersAsHistorical, findComps, toNumber, isGraded, communityTraits, readMetric } from "../utils/historicalStats";
import { buildSiteSnapshotDocs, snapshotCommitChunks } from "../utils/snapshotBuilders";
import { planEspnHeadshots, headshotPhotoDoc, imageSizeInBrowser, knownEspnPlayers } from "../utils/espnHeadshots";
import verifiedBadge from "../assets/verified.png";
import { unzoomTransform } from "../utils/pageZoom";
import { canonicalEvalData } from "../utils/evaluationCopies";
import { loadImageAsPngBlob } from "../utils/clipboardImage";
import { FRESH_GRADE_CLASSES, gradeIsFresh } from "../utils/gradeWindow";
import { labelCreator } from "../utils/creators";
import { mediavineIdFrom } from "../utils/mediavineVideo";
import { rebuildClassVideos } from "../utils/video/classVideosData";
import MediavinePrep from "../components/admin/MediavinePrep";
import HolderVideos from "../components/admin/HolderVideos";
import AdminPortalVideos from "../components/AdminPortalVideos";

// Admin → Football Sim: playbook AI map + the admin's notes, general rules, Motion Lab (components/simAdmin/FootballSimAdmin.jsx).
const FootballSimAdmin = lazy(() => import("../components/simAdmin/FootballSimAdmin"));

const BLUE = "#0055a5";
const GOLD = "#f6a21d";

const ARCHIVE_YEARS = ["2026"];
// 2030 = the 2027 recruiting class, promoted from Recruits (Dec 2026).
const ACTIVE_YEARS = ["2027", "2028", "2029", "2030"];
const ELIGIBLE_YEARS = [...ARCHIVE_YEARS, ...ACTIVE_YEARS];

const POSITION_ORDER = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB"];

const POSITIONS = [
  "QB", "RB", "WR", "TE", "OL", "OT", "OG", "C",
  "EDGE", "DL", "DT", "DE", "LB", "DB", "CB", "S", "K", "P", "LS",
];

const FLAIR_OPTIONS = [
  "", "Elite", "Star", "Diamond in the Rough", "Under the Radar", "Future Star",
  "Alien", "Second Chance", "Ahead of the Curve", "Early Impact",
  "Early Contributor", "Year 2 Contributor", "Developmental", "Proven",
];

// key is the stored value on Flag (players and recruits both) — label is
// just the admin-facing name for what each color means, so it can change
// without touching any already-saved data or filter logic keyed off color.
const FLAG_COLORS = [
  { key: "red", hex: "#c0392b", label: "Video" },
  { key: "green", hex: "#2e7d32", label: "Watch" },
  { key: "blue", hex: "#1565c0", label: "Follow" },
];

// ── Grade scale — mirrors PlayerProfile.js exactly, so average-grade math
// in the admin panel matches what the public site shows. "Watchlist" is
// intentionally absent — it isn't a scored grade there either. ──
const gradeScale = {
  "Early First Round": 1, "Middle First Round": 2, "Late First Round": 3, "Second Round": 4,
  "Third Round": 5, "Fourth Round": 6, "Fifth Round": 7, "Sixth Round": 8, "Seventh Round": 9, "UDFA": 10,
};
const gradeLabels = {
  1: "Early First Round", 2: "Middle First Round", 3: "Late First Round", 4: "Second Round",
  5: "Third Round", 6: "Fourth Round", 7: "Fifth Round", 8: "Sixth Round", 9: "Seventh Round", 10: "UDFA",
};
const gradeDisplayMap = {
  "Watchlist": { short: "W", bg: "#5F5E5A", border: "#444441" },
  "Early First Round": { short: "1st", bg: "#3B6D11", border: "#27500A" },
  "Middle First Round": { short: "1st", bg: "#3B6D11", border: "#27500A" },
  "Late First Round": { short: "1st", bg: "#3B6D11", border: "#27500A" },
  "Second Round": { short: "2nd", bg: "#0F6E56", border: "#085041" },
  "Third Round": { short: "3rd", bg: "#185FA5", border: "#0C447C" },
  "Fourth Round": { short: "4th", bg: "#BA7517", border: "#854F0B" },
  "Fifth Round": { short: "5th", bg: "#BA7517", border: "#854F0B" },
  "Sixth Round": { short: "6th", bg: "#993C1D", border: "#712B13" },
  "Seventh Round": { short: "7th", bg: "#993C1D", border: "#712B13" },
  "UDFA": { short: "U", bg: "#A32D2D", border: "#791F1F" },
};
const gradeBadgeInfo = (g) => gradeDisplayMap[g] || { short: g, bg: "#5F5E5A", border: "#444441" };

const BLANK_PLAYER_FORM = {
  First: "", Last: "", HighSchool: "", State: "", School: "", Position: "", Eligible: "", RecruitYear: "",
  Height: "", Weight: "", Birthday: "", Bio: "", Flair: "", Live: true, AdminNotes: "", Flag: "", XHandle: "",
};

// ── Recruits (high school players, no public page yet) ──
// Recruit Class is the class the player is committed as a high schooler;
// Draft Class = Recruit Class + 3, mirroring the real 3-years-removed-from-
// high-school NFL draft eligibility rule. A recruit can be promoted to a
// real player page once their Draft Class is one of the site's
// ACTIVE_YEARS: 2026 recruits (2029) and 2027 recruits (2030).
const RECRUIT_CLASSES = ["2026", "2027", "2028", "2029"];
const PROMOTABLE_RECRUIT_CLASSES = RECRUIT_CLASSES.filter((rc) => ACTIVE_YEARS.includes(draftClassForRecruitClass(rc)));
// Best to worst — doubles as both the select's option order and the sort
// rank for the recruit list (see recruitFlairRank below), so "descending"
// visually means best grade first.
const RECRUIT_FLAIR_OPTIONS = ["", "Early Impact", "Early Contributor", "Year 2 Contributor", "Developmental"];
const RECRUIT_GRADE_COLORS = {
  "Early Impact": { bg: "#3B6D11", border: "#27500A" },
  "Early Contributor": { bg: "#0F6E56", border: "#085041" },
  "Year 2 Contributor": { bg: "#BA7517", border: "#854F0B" },
  "Developmental": { bg: "#5F5E5A", border: "#444441" },
};
// No flair sorts after every real grade (Infinity), not before — an
// un-graded recruit isn't "worse than Developmental", it just has no grade
// yet, but it still needs to land somewhere in a descending sort.
function recruitFlairRank(flair) {
  const i = RECRUIT_FLAIR_OPTIONS.indexOf(flair);
  return i > 0 ? i : Infinity;
}

const BLANK_RECRUIT_FORM = {
  First: "", Last: "", HighSchool: "", State: "", Commitment: "", Position: "", RecruitClass: "",
  Height: "", Weight: "", Flair: "", Film: "", InstagramHandle: "", XHandle: "", AdminNotes: "", Flag: "", Grades: {},
  Strengths: [], Weaknesses: [],
};

// ── Scouting grades — a position-specific set of 1-6 attribute grades an
// admin can enter per recruit (distinct from Flair, which is a single
// overall projection tag). Attribute keys are shared canonically across
// position groups (e.g. "frame" and "explosiveness" show up almost
// everywhere) so a recruit's Grades map doesn't need position-prefixed
// keys — only one position group's fields are ever shown/editable at once,
// keyed off gradeGroupForPosition below. ──
const RECRUIT_GRADE_FIELDS = {
  QB: ["armStrength", "frame", "release", "athleticism", "touchBallPlacement", "playmaking", "timing"],
  RB: ["explosiveness", "longSpeed", "frame", "shortAreaQuickness", "instincts"],
  WR: ["explosiveness", "longSpeed", "frame", "changeOfDirection", "ballSkills"],
  TE: ["frame", "explosiveness", "changeOfDirection", "ballSkills", "technique"],
  OL: ["frame", "explosiveness", "agility", "strength", "technique"],
  DL_EDGE: ["frame", "explosiveness", "bend", "strength", "shortAreaQuickness", "technique"],
  LB: ["frame", "explosiveness", "sidelineToSidelineSpeed", "fluidity", "technique", "instincts"],
  DB: ["frame", "explosiveness", "longSpeed", "fluidity", "technique", "instincts"],
};
const RECRUIT_GRADE_LABELS = {
  armStrength: "Arm Strength",
  frame: "Frame",
  release: "Release",
  athleticism: "Athleticism",
  touchBallPlacement: "Touch / Ball Placement",
  playmaking: "Playmaking",
  timing: "Timing",
  explosiveness: "Explosiveness",
  longSpeed: "Long Speed",
  shortAreaQuickness: "Short Area Quickness",
  instincts: "Instincts",
  changeOfDirection: "Change of Direction",
  ballSkills: "Ball Skills",
  technique: "Technique",
  agility: "Agility",
  strength: "Strength",
  bend: "Bend",
  sidelineToSidelineSpeed: "Sideline-to-Sideline Speed",
  fluidity: "Fluidity",
};
// K/P/LS (and a blank Position) intentionally return null — no listed
// rubric fits a specialist, so they skip the Scouting Grades section
// entirely rather than being forced into an ill-fitting field set.
function gradeGroupForPosition(position) {
  switch (position) {
    case "QB": return "QB";
    case "RB": return "RB";
    case "WR": return "WR";
    case "TE": return "TE";
    case "OL": case "OT": case "OG": case "C": return "OL";
    case "EDGE": case "DL": case "DT": case "DE": return "DL_EDGE";
    case "LB": return "LB";
    case "DB": case "CB": case "S": return "DB";
    default: return null;
  }
}

const US_STATES = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut",
  "Delaware", "District of Columbia", "Florida", "Georgia", "Hawaii", "Idaho", "Illinois",
  "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts",
  "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada",
  "New Hampshire", "New Jersey", "New Mexico", "New York", "North Carolina", "North Dakota",
  "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island", "South Carolina",
  "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington",
  "West Virginia", "Wisconsin", "Wyoming",
];

// Full state name -> 2-letter code, purely for the "(LA)" suffix shown
// next to each saved high school in the autocomplete dropdown below —
// the State field itself still stores the full name from US_STATES.
const STATE_ABBR = {
  "Alabama": "AL", "Alaska": "AK", "Arizona": "AZ", "Arkansas": "AR", "California": "CA",
  "Colorado": "CO", "Connecticut": "CT", "Delaware": "DE", "District of Columbia": "DC",
  "Florida": "FL", "Georgia": "GA", "Hawaii": "HI", "Idaho": "ID", "Illinois": "IL",
  "Indiana": "IN", "Iowa": "IA", "Kansas": "KS", "Kentucky": "KY", "Louisiana": "LA",
  "Maine": "ME", "Maryland": "MD", "Massachusetts": "MA", "Michigan": "MI", "Minnesota": "MN",
  "Mississippi": "MS", "Missouri": "MO", "Montana": "MT", "Nebraska": "NE", "Nevada": "NV",
  "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY",
  "North Carolina": "NC", "North Dakota": "ND", "Ohio": "OH", "Oklahoma": "OK", "Oregon": "OR",
  "Pennsylvania": "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD",
  "Tennessee": "TN", "Texas": "TX", "Utah": "UT", "Vermont": "VT", "Virginia": "VA",
  "Washington": "WA", "West Virginia": "WV", "Wisconsin": "WI", "Wyoming": "WY",
};

// "TX" → "Texas" — CFB Universe adds (CfbUniverseSearch.js) store a
// player's home state the way the Player Data form does, by full name.
const STATE_NAME_BY_ABBR = Object.fromEntries(Object.entries(STATE_ABBR).map(([name, abbr]) => [abbr, name]));

// High school team page slugs (/hs/buford-ga) — deterministic from Name +
// State rather than a stored field, so a rename (see
// HighSchoolSchoolsPane's cascadeRenameHighSchool) never leaves a stale
// slug behind; the page always computes the same URL a school's current
// Name/State would produce. Same cleanup approach as generateSlug below,
// applied to "Name State-abbreviation" instead of a player's name parts.
function toHsSlug(name, state) {
  const abbr = STATE_ABBR[state] || state || "";
  const raw = `${name || ""} ${abbr}`;
  return raw
    .replace(/['’`.]/g, "")
    .replace(/[^a-zA-Z0-9\- ]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .replace(/-+/g, "-");
}

function draftClassForRecruitClass(recruitClass) {
  const y = parseInt(recruitClass, 10);
  if (!y) return "";
  return String(y + 3);
}

function generateSlug(first, last, position, eligible) {
  const raw = (first || "") + "-" + (last || "") + "-" + (eligible || "") + "-" + (position || "");
  let s = raw.replace(/['\u2019`.]/g, "");
  s = s.replace(/[^a-zA-Z0-9\- ]/g, "");
  s = s.replace(/\s+/g, "-");
  s = s.toLowerCase();
  s = s.replace(/-+/g, "-");
  return s;
}

// A recruit \u2192 the player doc that becomes their page (one Promote click, or
// a whole class at once). The high school is stored under OUR highSchools
// doc's Name + State (utils/highSchoolMatch.js), so the player links to its
// branding, team page and alumni list; no match keeps what the recruit has.
// Film, Grades and Strengths/Weaknesses stay on the recruit doc (players
// have no fields for them); the recruit points at the player afterwards
// (promotedPlayerId). takenSlugs is updated so a batch never reuses one.
// \u2192 { payload, slug, hs: { how, name, state } | null, warnings: [] }
function recruitToPlayer(r, { highSchools, takenSlugs, players = [] }) {
  const draftClass = draftClassForRecruitClass(r.RecruitClass);
  const base = generateSlug(r.First, r.Last, r.Position, draftClass);
  let slug = base;
  for (let n = 1; takenSlugs.has(slug); n++) slug = `${base}-${n}`;
  takenSlugs.add(slug);
  const m = r.HighSchool ? matchHighSchool(r.HighSchool, r.State, highSchools) : null;
  const warnings = [];
  if (!r.Commitment) warnings.push("No commitment (School will be empty)");
  if (r.HighSchool && !m) warnings.push(`High school "${r.HighSchool}" (${r.State || "no state"}) isn't in High Schools`);
  if (!r.HighSchool) warnings.push("No high school");
  const sameName = players.filter((p) => personKey(`${p.First} ${p.Last}`) === personKey(`${r.First} ${r.Last}`));
  if (sameName.length) warnings.push(`Same name as ${sameName.map((p) => `${p.Position} ${p.School} ${p.Eligible}`).join(", ")}`);
  if (slug !== base) warnings.push(`Slug taken; using "${slug}"`);
  return {
    slug, warnings,
    hs: m ? { how: m.how, name: m.doc.Name, state: m.doc.State } : null,
    payload: {
      First: r.First || "", Last: r.Last || "", School: r.Commitment || "", Position: r.Position || "",
      Eligible: draftClass, RecruitYear: String(r.RecruitClass),
      HighSchool: m ? m.doc.Name : r.HighSchool || "", State: m ? m.doc.State : r.State || "",
      Height: r.Height || "", Weight: r.Weight || "", Bio: "", Flair: r.Flair || "",
      Live: true, AdminNotes: r.AdminNotes || "", Flag: r.Flag || "", Slug: slug,
      ...(r.XHandle ? { XHandle: r.XHandle } : {}),
      promotedFromRecruitId: r.id,
    },
  };
}
const personKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Players section: two groups, each with its own sub-tabs. A group's tab
// reopens its last-used sub-tab.
const PLAYER_GROUPS = [
  {
    key: "data", label: "Data Management", tabs: [
      { key: "players", label: "Player Data" },
      { key: "universe", label: "CFB Universe" },
      { key: "suggestAdds", label: "Suggested Adds" },
      { key: "recruits", label: "Recruits" },
      { key: "subpositions", label: "Sub-positions" },
      { key: "roles", label: "Roles" },
    ],
  },
  {
    // Class changes (components/AdminEligibility.jsx) — every change waits
    // on an admin click.
    key: "offseason", label: "Offseason Manager", tabs: [
      { key: "eligibility", label: "Eligibility Manager" },
      // Bulk class moves (2027 → 2028), portal players suggested (AdminBoardManager.jsx).
      { key: "boardManager", label: "Board Manager" },
    ],
  },
  {
    // The Transfer Portal: transfer stars for every player
    // (components/AdminPortalGrades.jsx), manual portal moves while CFBD
    // lags (AdminPortalManual.jsx), recommended targets per team
    // (AdminPortalTargets.jsx), the public team pages' data + 2027 signee
    // import (AdminPortalPages.jsx) and the CFBD portal sync with its
    // recommended player updates (AdminTransferPortal.js).
    key: "transfer", label: "Transfer Portal", tabs: [
      { key: "grades", label: "Grades" },
      { key: "portalManual", label: "Manual Entries" },
      { key: "portalTargets", label: "Targets" },
      { key: "portalPages", label: "Team Pages" },
      { key: "portal", label: "Portal Sync" },
      { key: "portalSim", label: "Portal Sim" },
      { key: "portalSimStats", label: "Portal Sim Stats" },
      // WX Pages: the portal's editorial pages — Portal News (/portal/news, AdminPortalNews.jsx).
      { key: "portalNews", label: "WX Pages" },
      // Write-ups as players commit, and each school's intro (AdminPortalCommits.jsx).
      { key: "portalCommits", label: "Commit Write-ups" },
    ],
  },
  {
    key: "content", label: "Content", tabs: [
      { key: "historical", label: "Historical" },
      { key: "comps", label: "Comps" },
      { key: "traits", label: "Traits" },
      { key: "trends", label: "Trends" },
      { key: "draftOrder", label: "Draft Order" },
      { key: "dummy", label: "Dummy Content" },
    ],
  },
];

const SECTIONS = [
  // Go: the quick jobs (components/AdminGo.jsx) — made for a phone, and
  // what /admin opens to there; on desktop too since 2026-11-24 (user).
  { key: "go", label: "Go", icon: "⚡", ready: true },
  { key: "players", label: "Players", icon: "🏈", ready: true },
  { key: "videos", label: "Videos", icon: "🎬", ready: true },
  // Game film on the admin's disk, cut into plays and tagged to players (components/film/FilmManager.jsx).
  { key: "film", label: "Film Manager", icon: "🎞️", ready: true },
  { key: "content", label: "Content", icon: "📝", ready: true },
  // Player ↔ Instagram accounts (components/AdminSocial.jsx).
  { key: "social", label: "Social", icon: "💬", ready: true },
  // Creator program: pitch links, who committed, shirts (components/AdminCreators.jsx).
  { key: "creators", label: "Creators", icon: "🎙️", ready: true },
  { key: "analytics", label: "Analytics", icon: "📊", ready: true },
  { key: "coaches", label: "Coach History", icon: "📋", ready: true },
  { key: "cfbschedule", label: "CFB Schedule", icon: "📅", ready: true },
  // Draft-season events: participants, Combine results, pro days (components/AdminEvents.jsx).
  { key: "events", label: "Events", icon: "🗓️", ready: true },
  { key: "requests", label: "Requests", icon: "📥", ready: true },
  { key: "users", label: "Users", icon: "👤", ready: true },
  // Weekly email sign-ups, and sending from our Workspace addresses
  // (components/AdminWeeklyEmail.jsx, AdminSubscribers.jsx, AdminEmail.jsx).
  { key: "email", label: "Email", icon: "✉️", ready: true },
  // Reported posts from player pages' Talk section (components/AdminTalkReports.jsx).
  { key: "talk", label: "Talk Reports", icon: "🚩", ready: true },
  { key: "sim", label: "Football Sim", icon: "🧪", ready: true },
  // We-Draft U, the learning space at /u (components/AdminWeU.jsx).
  { key: "weu", label: "We-Draft U", icon: "🎓", ready: true },
  { key: "streams", label: "Stream Manager", icon: "📡", ready: true },
  { key: "sync", label: "Sync / System", icon: "🔄", ready: false },
  { key: "ads", label: "Ads", icon: "🎯", ready: true },
  // Money: the Shop (orders, contributions, products — components/AdminShop.jsx,
  // api/shop-admin.js) and Plus (trials and paid sign-ups — components/AdminPlus.jsx).
  { key: "money", label: "Money", icon: "💰", ready: true },
  // Print layouts: evaluation pages, later the magazine (components/AdminPrint.jsx).
  { key: "print", label: "Print", icon: "🖨️", ready: true },
];

// Content section: its tabs, each the section it used to be on its own.
const CONTENT_SECTION_TABS = [
  // NFL: the NFL rosters / team research (components/AdminResearch.js, once
  // called Research). Research: prospect research — HS Research first
  // (components/AdminProspectResearch.jsx).
  { key: "nfl", label: "NFL" },
  { key: "research", label: "Research" },
  { key: "mockdraft", label: "Mock Draft" },
  { key: "articles", label: "Articles" },
  { key: "branding", label: "Branding" },
  { key: "calendar", label: "Calendar" },
  { key: "photos", label: "Photos" },
  // WX content, all in one tab (user, 2026-11-21) — new WX pages go in
  // WX_TABS below, not here. Mock Draft and the rest stay as they are.
  { key: "wx", label: "WX" },
  { key: "instagram", label: "Instagram" },
  { key: "instagramAnalytics", label: "Instagram Analytics" },
  { key: "x", label: "X Posts" },
  // Everything for /press (components/AdminPress.jsx): the writers' list,
  // the first messages to them, their questions, and the weekly email.
  { key: "press", label: "Press" },
];
// Content → WX: the WX pages' admin tabs (see the wx-content notes:
// recurring / editioned list pages). Add new WX content here.
const WX_TABS = [
  { key: "risers", label: "Rising Page" },
  // Senior Bowl Top Performers (components/AdminSeniorBowlPerf.jsx).
  { key: "seniorbowl", label: "Senior Bowl" },
  // Hand-ranks the dynasty rookie rankings, /dynasty/{year}.
  { key: "dynasty", label: "Dynasty" },
  // "Meet the Class of 2030" (components/AdminClassIntro.jsx) and the high
  // school prospects page (components/AdminEarlyLook.jsx — working name).
  { key: "classintro", label: "Class of 2030" },
  { key: "earlylook", label: EARLY_LOOK.name },
  // Player News hubs — /player/{slug}/news (components/AdminPlayerHubs.jsx).
  { key: "playernews", label: "Player News" },
  // NFL teams' curated 2027 draft targets — the team pages' Targets tab
  // (components/AdminNflTargets.jsx, utils/nflTargets.js).
  { key: "nfltargets", label: "NFL Targets" },
  // All-time Combine leader graphics (components/AdminCombine.jsx).
  { key: "combine", label: "Combine" },
];
const isWxTab = (k) => WX_TABS.some((t) => t.key === k);

// Old ?section= keys, now tabs: [section, tab]. YouTube Analytics' sign-in
// (api/youtube-analytics.js) still returns to ?section=youtube.
const MOVED_SECTIONS = {
  youtube: ["videos", "youtube"],
  // Side Graphics moved from Content to Videos → Graphics.
  sidegraphics: ["videos", "sidegraphics"],
  // The thumbnail editor (King Cold Sports' edit sign-in returns here).
  thumbnail: ["videos", "thumbnail"],
  breakdowns: ["videos", "breakdowns"],
  portalbreakdowns: ["videos", "portalbreakdowns"],
  reactions: ["videos", "reactions"],
  videoassets: ["videos", "videoassets"],
  // The writers' tools (components/AdminPress.jsx).
  press: ["content", "press"],
  // Shop moved under Money (2026-12-05); ?section=shop / plus still open them.
  shop: ["money", "shop"],
  plus: ["money", "plus"],
  revenue: ["money", "revenue"],
  ...Object.fromEntries(CONTENT_SECTION_TABS.map((t) => [t.key, ["content", t.key]])),
  // A WX page's own key (?section=risers) opens Content → WX on it.
  ...Object.fromEntries(WX_TABS.map((t) => [t.key, ["content", t.key]])),
};

// Money section: its tabs.
const MONEY_TABS = [
  { key: "revenue", label: "Ad revenue" },
  { key: "shop", label: "Shop" },
  { key: "plus", label: "Plus" },
];
function MoneySection({ initialTab }) {
  const [tab, setTab] = useState(MONEY_TABS.some((t) => t.key === initialTab) ? initialTab : "revenue");
  return (
    <>
      <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
        {MONEY_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              padding: "8px 18px", fontWeight: 900, fontSize: "13px",
              textTransform: "uppercase", letterSpacing: "0.05em",
              border: "2px solid " + BLUE, borderRadius: "8px", cursor: "pointer",
              background: tab === t.key ? BLUE : "#fff",
              color: tab === t.key ? "#fff" : BLUE,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "shop" && <AdminShop />}
      {tab === "plus" && <AdminPlus />}
      {tab === "revenue" && <AdminRevenue />}
    </>
  );
}

function ContentSection({ initialTab }) {
  // A WX page's key opens the WX tab on that page.
  const [tab, setTab] = useState(isWxTab(initialTab) ? "wx" : initialTab || "nfl");
  const [wxTab, setWxTab] = useState(isWxTab(initialTab) ? initialTab : WX_TABS[0].key);
  // A record to open in the tab it's being sent to (Content Calendar, Send to
  // X): { tab, id } or, for a new X post, { tab, date }. Fresh each time, so
  // opening the same one twice still opens it.
  const [opening, setOpening] = useState(null);
  const openIn = (target, what) => { setOpening({ tab: target, ...what, at: Date.now() }); setTab(target); };
  return (
    <>
      <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
        {CONTENT_SECTION_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              padding: "8px 18px", fontWeight: 900, fontSize: "13px",
              textTransform: "uppercase", letterSpacing: "0.05em",
              border: "2px solid " + BLUE, borderRadius: "8px", cursor: "pointer",
              background: tab === t.key ? BLUE : "#fff",
              color: tab === t.key ? "#fff" : BLUE,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "nfl" && <AdminResearch />}
      {tab === "research" && <AdminProspectResearch />}
      {tab === "mockdraft" && <AdminMockDraft />}
      {tab === "articles" && <ArticlesManager />}
      {tab === "branding" && <BrandingSection />}
      {tab === "calendar" && <ContentCalendarManager onOpenPost={(platform, what) => openIn(platform === "x" ? "x" : "instagram", what)} />}
      {tab === "photos" && <AdminPhotos />}
      {tab === "wx" && (
        <>
          {/* The WX pages, a second row of smaller tabs. */}
          <div style={{ display: "flex", gap: "6px", marginBottom: "14px", flexWrap: "wrap", paddingBottom: "12px", borderBottom: "1px solid #e3e8ef" }}>
            {WX_TABS.map((t) => (
              <button key={t.key} type="button" onClick={() => setWxTab(t.key)} style={{
                padding: "6px 14px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.05em",
                border: "2px solid " + GOLD, borderRadius: "999px", cursor: "pointer",
                background: wxTab === t.key ? GOLD : "#fff", color: wxTab === t.key ? "#fff" : "#9a5d00",
              }}>{t.label}</button>
            ))}
          </div>
          {wxTab === "risers" && <AdminRisers />}
          {wxTab === "seniorbowl" && <AdminSeniorBowlPerf />}
          {wxTab === "dynasty" && <AdminDynasty />}
          {wxTab === "classintro" && <AdminClassIntro />}
          {wxTab === "earlylook" && <AdminEarlyLook />}
          {wxTab === "playernews" && <AdminPlayerHubs />}
          {wxTab === "nfltargets" && <AdminNflTargets />}
          {wxTab === "combine" && <AdminCombine />}
        </>
      )}
      {tab === "instagram" && <AdminInstagram openPostId={opening?.tab === "instagram" ? opening.id : null} onOpenInX={(id) => openIn("x", { id })} />}
      {tab === "instagramAnalytics" && <AdminInstagramAnalytics />}
      {tab === "x" && <AdminX open={opening?.tab === "x" ? opening : null} />}
      {tab === "press" && <AdminPress />}
    </>
  );
}

// The sections as tabs along the bottom of the header, as /profile's hub
// tabs (UserProfile.js): an underline on the open one, scrolling sideways
// when they don't fit. Layout only — same sections, same setActive.
function AdminTabs({ active, setActive, badgeCounts }) {
  const isMobile = useAdminMobile();
  return (
    <>
      {/* Every section visible: wraps to a second row on wide screens
          (13 sections don't fit one); phones scroll sideways instead. */}
      <div role="tablist" className="wd-admin-tabs" style={{ position: "relative", display: "flex", columnGap: "24px", rowGap: "2px", marginTop: "18px", scrollbarWidth: "none" }}>
        {SECTIONS.filter((s) => !s.mobileOnly || isMobile || active === s.key).map((s) => {
          const isActive = active === s.key;
          const badge = badgeCounts?.[s.key] || 0;
          return (
            <button
              key={s.key}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActive(s.key)}
              style={{
                flexShrink: 0, display: "inline-flex", alignItems: "center", gap: "6px",
                background: "none", border: "none", borderBottom: `3px solid ${isActive ? "#f6a21d" : "transparent"}`,
                padding: "10px 0 9px", color: isActive ? "#fff" : "rgba(255,255,255,.65)",
                fontSize: "13px", fontWeight: 900, letterSpacing: "0.1em", textTransform: "uppercase",
                cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit",
              }}
            >
              <span aria-hidden="true" style={{ fontSize: "14px" }}>{s.icon}</span>
              {s.label}
              {/* Unread-count sticker — currently only wired up for
                  "requests" (see AdminPanel's unreadRequestCount), but keyed
                  generically off badgeCounts so any other section could grow
                  one later without touching this component. */}
              {badge > 0 && (
                <span style={{
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  minWidth: "18px", height: "18px", borderRadius: "9px", padding: "0 5px",
                  background: "#c0392b", color: "#fff", fontSize: "10px", fontWeight: 900, letterSpacing: 0,
                }}>
                  {badge > 99 ? "99+" : badge}
                </span>
              )}
              {!s.ready && (
                <span style={{
                  fontSize: "8px", fontWeight: 900, color: "rgba(255,255,255,.7)",
                  border: "1px solid rgba(255,255,255,.35)", borderRadius: "10px",
                  padding: "2px 6px", letterSpacing: "0.04em",
                }}>
                  Soon
                </span>
              )}
            </button>
          );
        })}
      </div>
      <style>{".wd-admin-tabs { flex-wrap: wrap; } .wd-admin-tabs::-webkit-scrollbar { display: none; } @media (max-width: 767px) { .wd-admin-tabs { flex-wrap: nowrap; overflow-x: auto; } }"}</style>
    </>
  );
}

function ComingSoonPane({ label }) {
  return (
    <div style={{
      border: "2px dashed #ddd", borderRadius: "12px",
      padding: "60px 24px", textAlign: "center", background: "#fafafa",
    }}>
      <div style={{ fontSize: "32px", marginBottom: "12px" }}>🛠️</div>
      <div style={{ fontSize: "18px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.06em" }}>
        {label} — Coming Soon
      </div>
      <div style={{ fontSize: "13px", fontWeight: 700, color: "#aaa", marginTop: "8px" }}>
        This section of the admin panel hasn't been built yet.
      </div>
    </div>
  );
}

// (Football Sim lives in components/simAdmin/FootballSimAdmin.jsx — the way in to /sim, admin-only.)

function SchoolCombobox({ value, onChange, options, getLabel }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const q = (value || "").trim().toLowerCase();
  const filtered = q
    ? options.filter((o) => o.toLowerCase().includes(q)).slice(0, 8)
    : options.slice(0, 8);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <input
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder="Type or select a school..."
        autoComplete="off"
        style={inputStyle}
      />
      {open && filtered.length > 0 && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 50,
          background: "#fff", border: "2px solid #ddd", borderRadius: "6px",
          maxHeight: "220px", overflowY: "auto", boxShadow: "0 4px 14px rgba(0,0,0,0.14)",
        }}>
          {filtered.map((school) => (
            <div
              key={school}
              onClick={() => { onChange(school); setOpen(false); }}
              style={{ padding: "8px 10px", cursor: "pointer", fontWeight: 700, fontSize: "13px", color: "#333" }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#f0f5ff"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
            >
              {getLabel ? getLabel(school) : school}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DropdownChecklist({ title, options, selected, setSelected }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const toggle = (o) => setSelected((prev) => prev.includes(o) ? prev.filter((x) => x !== o) : [...prev, o]);

  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          padding: "7px 14px", fontWeight: 900, fontSize: "12px",
          textTransform: "uppercase", letterSpacing: "0.04em",
          color: selected.length > 0 ? "#fff" : BLUE,
          background: selected.length > 0 ? BLUE : "#fff",
          border: "2px solid " + GOLD, borderRadius: "20px",
          cursor: "pointer", whiteSpace: "nowrap",
        }}
      >
        {title}{selected.length > 0 ? " (" + selected.length + ")" : ""} ▾
      </button>
      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 6px)", left: 0,
          zIndex: 50, width: "240px", maxHeight: "280px", overflowY: "auto",
          background: "#fff", border: "2px solid " + GOLD, borderRadius: "8px",
          boxShadow: "0 6px 16px rgba(0,0,0,0.14)",
        }}>
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "8px 12px", background: BLUE, color: "#fff",
            fontSize: "11px", fontWeight: 900, flexShrink: 0,
          }}>
            <span style={{ textTransform: "uppercase", letterSpacing: "0.06em" }}>{title}</span>
            <div style={{ display: "flex", gap: "10px" }}>
              <button onClick={() => setSelected(options)} style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", fontWeight: 800, fontSize: "11px", textDecoration: "underline" }}>All</button>
              <button onClick={() => setSelected([])} style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", fontWeight: 800, fontSize: "11px", textDecoration: "underline" }}>Clear</button>
            </div>
          </div>
          <div style={{ padding: "8px 10px" }}>
            {options.map((o) => (
              <label key={o} style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "5px", cursor: "pointer", fontSize: "13px", fontWeight: 700 }}>
                <input type="checkbox" checked={selected.includes(o)} onChange={() => toggle(o)} style={{ accentColor: BLUE, width: "13px", height: "13px" }} />
                {o}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function FilterBar({ label, options, selected, setSelected }) {
  const toggle = (opt) => setSelected((prev) => prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]);
  if (options.length === 0) return null;
  return (
    <div>
      {label && (
        <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "5px" }}>
          {label}
        </div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
        {options.map((opt) => {
          const active = selected.includes(opt);
          return (
            <button
              key={opt}
              onClick={() => toggle(opt)}
              style={{
                padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                textTransform: "uppercase", letterSpacing: "0.04em",
                border: "2px solid " + GOLD, borderRadius: "20px", cursor: "pointer",
                background: active ? BLUE : "#fff",
                color: active ? "#fff" : BLUE,
                whiteSpace: "nowrap", transition: "background 0.15s, color 0.15s",
              }}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PlayerDataSection() {
  const [allPlayers, setAllPlayers] = useState([]);
  const [allRecruits, setAllRecruits] = useState([]); // dup-check only, see fetchAllRecruits below
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedYears, setSelectedYears] = useState([]);
  const [selectedPositions, setSelectedPositions] = useState([]);
  const [selectedSchools, setSelectedSchools] = useState([]);
  const [selectedFlags, setSelectedFlags] = useState([]);
  // Quick "who's actually in the portal right now" filter — separate from
  // Flag above (that's the Watch/Follow/Video tag, unrelated), reading
  // InPortal directly instead.
  const [portalOnly, setPortalOnly] = useState(false);
  // Named groups — a separate layer from Flag (one color per player, quick
  // visual tag) for arbitrary many-to-many organizing ("Top 100",
  // "Sleepers", a specific scout's watchlist, etc.). Each playerGroups doc
  // owns its own member-id array rather than players storing which groups
  // they're in, so deleting a group is a single doc delete that can never
  // touch a player doc — see handleDeleteGroup below.
  const [allGroups, setAllGroups] = useState([]); // [{ id, name, playerIds }]
  const [selectedGroups, setSelectedGroups] = useState([]); // filter, by group name
  const [groupError, setGroupError] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [schoolOptions, setSchoolOptions] = useState([]);
  const [highSchoolOptions, setHighSchoolOptions] = useState([]);
  const [duplicateMatches, setDuplicateMatches] = useState(null);
  const [slugCollision, setSlugCollision] = useState(null); // { baseSlug, uniqueSlug } | null
  const [slugChangePrompt, setSlugChangePrompt] = useState(null); // { newBase, oldSlug } | null — editing an existing player
  const [removing, setRemoving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [playerDataTab, setPlayerDataTab] = useState("players");
  // Each PLAYER_GROUPS group's last-used sub-tab.
  const [groupTab, setGroupTab] = useState({ data: "players", offseason: "eligibility", transfer: "grades", content: "historical" });
  // Transfer Portal — "committed to" school typed while resolving a
  // player's portal status (see handleResolvePortal). Its own piece of
  // state rather than part of formState since it isn't a normal editable
  // player field and clears itself the moment the decision is saved.
  const [portalNewSchool, setPortalNewSchool] = useState("");
  // We-Draft.com Select — an admin hand-picked top comp, shown first on
  // the player's Comparison page with the WD mark instead of a match %
  // (see Comparison.js's selectRecord). Stored as players/{id}.WeDraftSelect
  // = { id: historical doc id, label }. The picker searches that position's
  // `historical` rows, read lazily (one query per position, cached) the
  // first time the search box is used.
  const [selectQuery, setSelectQuery] = useState("");
  const [selectPool, setSelectPool] = useState({}); // position -> historical rows
  const selectPoolLoading = useRef({});

  useEffect(() => {
    const fetchSchools = async () => {
      try {
        const snap = await getDocs(collection(db, "schools"));
        const names = snap.docs.map((d) => d.data().School).filter(Boolean).sort();
        setSchoolOptions(names);
      } catch (e) {
        console.error("Admin schools fetch error:", e);
        setSchoolOptions([]);
      }
    };
    fetchSchools();
  }, []);

  // High schools — same shared, lazily-seeded collection RecruitsSection
  // reads/writes (see that section's own comment on the highSchools fetch
  // for why {Name, State} objects rather than plain names). A player who
  // was never a tracked recruit can still pick or create one here.
  useEffect(() => {
    const fetchHighSchools = async () => {
      try {
        const data = (await loadHighSchools())
          .filter((h) => h.Name)
          .sort((a, b) => a.Name.localeCompare(b.Name));
        setHighSchoolOptions(data);
      } catch (e) {
        console.error("Admin high schools fetch error:", e);
        setHighSchoolOptions([]);
      }
    };
    fetchHighSchools();
  }, []);

  useEffect(() => {
    const fetchGroups = async () => {
      try {
        const snap = await getDocs(collection(db, "playerGroups"));
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data(), playerIds: d.data().playerIds || [] }));
        data.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        setAllGroups(data);
      } catch (e) {
        console.error("Admin player groups fetch error:", e);
        setAllGroups([]);
      }
    };
    fetchGroups();
  }, []);

  useEffect(() => {
    const fetchAllPlayers = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, "players"));
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        data.sort((a, b) => (a.Last || "").localeCompare(b.Last || ""));
        setAllPlayers(data);
      } catch (e) {
        console.error("Admin player fetch error:", e);
        setAllPlayers([]);
      } finally {
        setLoading(false);
      }
    };
    fetchAllPlayers();
  }, []);

  // Loaded solely so a new player's name can be cross-checked against the
  // recruits collection too (see findNameMatches) — recruits aren't
  // rendered anywhere in this section.
  useEffect(() => {
    const fetchAllRecruits = async () => {
      try {
        const snap = await getDocs(collection(db, "recruits"));
        setAllRecruits(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch (e) {
        console.error("Admin recruits fetch error (for dup check):", e);
        setAllRecruits([]);
      }
    };
    fetchAllRecruits();
  }, []);

  const allPositions = useMemo(() => {
    const pool = allPlayers.filter((p) => {
      if (selectedYears.length === 0) return p.Eligible !== "2026";
      return selectedYears.includes(p.Eligible);
    });
    const set = [...new Set(pool.map((p) => p.Position).filter(Boolean))];
    return set.sort((a, b) => {
      const ai = POSITION_ORDER.indexOf(a);
      const bi = POSITION_ORDER.indexOf(b);
      if (ai === -1 && bi === -1) return a.localeCompare(b);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });
  }, [allPlayers, selectedYears]);

  // Group membership lives on the group docs (playerIds arrays), not on the
  // player docs — this reverses that into playerId -> [group names] so the
  // filter below and the sidebar row tags can look a player up in O(1)
  // instead of scanning every group per player.
  const groupNamesByPlayer = useMemo(() => {
    const map = new Map();
    allGroups.forEach((g) => {
      (g.playerIds || []).forEach((pid) => {
        const arr = map.get(pid) || [];
        arr.push(g.name);
        map.set(pid, arr);
      });
    });
    return map;
  }, [allGroups]);

  const filtered = allPlayers.filter((p) => {
    if (selectedYears.length === 0) {
      if (p.Eligible === "2026") return false;
    } else {
      if (!selectedYears.includes(p.Eligible)) return false;
    }
    if (selectedPositions.length > 0 && !selectedPositions.includes(p.Position)) return false;
    if (selectedSchools.length > 0 && !selectedSchools.includes(p.School)) return false;
    if (selectedFlags.length > 0 && !selectedFlags.includes(p.Flag)) return false;
    if (portalOnly && !p.InPortal) return false;
    if (selectedGroups.length > 0) {
      const playerGroupNames = groupNamesByPlayer.get(p.id) || [];
      if (!selectedGroups.some((n) => playerGroupNames.includes(n))) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matches =
        ((p.First || "") + " " + (p.Last || "")).toLowerCase().includes(q) ||
        (p.School || "").toLowerCase().includes(q) ||
        (p.Slug || "").toLowerCase().includes(q);
      if (!matches) return false;
    }
    return true;
  });

  const highSchoolNames = useMemo(() => highSchoolOptions.map((h) => h.Name), [highSchoolOptions]);
  const highSchoolLabel = (name) => {
    const match = highSchoolOptions.find((h) => h.Name === name);
    if (!match) return name;
    // City only ever comes from the highSchools doc itself (set via
    // Branding > Teams > High School > Schools), never from this lazy-seed
    // path, so this is the one place it can show up at all.
    const cityState = [match.City, match.State ? (STATE_ABBR[match.State] || match.State) : ""].filter(Boolean).join(", ");
    return cityState ? `${name} (${cityState})` : name;
  };
  // Mirrors RecruitsSection's own handleHighSchoolChange: picking (or
  // exactly typing) a saved high school also fills in State from that
  // record, but only once the typed text is an exact match — a partial
  // match mid-keystroke leaves whatever State is already set alone.
  const handleHighSchoolChange = (name) => {
    setFormState((prev) => {
      const match = highSchoolOptions.find((h) => h.Name.toLowerCase() === name.trim().toLowerCase());
      return { ...prev, HighSchool: name, State: match ? match.State || prev.State : prev.State };
    });
  };

  const selectPlayer = (p) => {
    setSelectedPlayer(p);
    setFormState({
      First: p.First || "",
      Last: p.Last || "",
      HighSchool: p.HighSchool || "",
      State: p.State || "",
      School: p.School || "",
      Position: p.Position || "",
      Eligible: p.Eligible || "",
      RecruitYear: p.RecruitYear || "",
      Height: p.Height || "",
      Weight: p.Weight || "",
      Birthday: p.Birthday || "",
      Bio: p.Bio || "",
      Flair: p.Flair || "",
      Live: p.Live !== false,
      AdminNotes: p.AdminNotes || "",
      Flag: p.Flag || "",
      XHandle: p.XHandle || "",
    });
    setSaveMessage("");
    setDuplicateMatches(null);
    setSlugChangePrompt(null);
    setConfirmDelete(false);
    setPortalNewSchool("");
  };

  const startNewPlayer = () => {
    setSelectedPlayer({ id: null, isNew: true });
    setFormState({ ...BLANK_PLAYER_FORM });
    setSaveMessage("");
    setDuplicateMatches(null);
    setSlugCollision(null);
    setSlugChangePrompt(null);
    setConfirmDelete(false);
    setPortalNewSchool("");
  };

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    // Editing the name after a duplicate warning was shown invalidates that
    // check — force it to re-run against the new value on the next save
    // attempt rather than trusting a match found for the old name.
    setDuplicateMatches(null);
    setSlugCollision(null);
    setSlugChangePrompt(null);
  };

  const previewSlug = useMemo(() => {
    if (!formState) return "";
    return generateSlug(formState.First, formState.Last, formState.Position, formState.Eligible);
  }, [formState]);

  const isNew = selectedPlayer?.isNew === true;

  // ── Same-name check runs against the already-loaded `allPlayers` list
  // (no extra Firestore read needed) rather than the Slug, since two
  // different real players can share a name — Slug already disambiguates
  // by position/year, so this is specifically about catching an admin
  // re-adding someone who's already in the system under a different
  // position/year/school by mistake. Also checked against `allRecruits`
  // (loaded separately, purely for this) so promoting/adding a player
  // doesn't create a stray duplicate of someone still sitting in the
  // recruits pipeline under the same name. ──
  const findNameMatches = (first, last) => {
    const normFirst = first.trim().toLowerCase();
    const normLast = last.trim().toLowerCase();
    const sameName = (r) => (r.First || "").trim().toLowerCase() === normFirst && (r.Last || "").trim().toLowerCase() === normLast;
    return [
      ...allPlayers.filter(sameName).map((p) => ({ ...p, _type: "player" })),
      ...allRecruits.filter(sameName).map((r) => ({ ...r, _type: "recruit" })),
    ];
  };

  // ── generateSlug() is name+position+year only, so a genuinely different
  // player who happens to share all three with an existing one (e.g. two
  // real "Ashton Hampton, DB, 2027"s) collides on the exact same slug.
  // Rather than blocking that admin outright, findUniqueSlug appends "-1",
  // "-2", etc. until it lands on one nothing in the already-loaded
  // `allPlayers` list is using. ──
  const findUniqueSlug = (baseSlug) => {
    const existingSlugs = new Set(allPlayers.map((p) => p.Slug).filter(Boolean));
    let n = 1;
    let candidate = baseSlug + "-" + n;
    while (existingSlugs.has(candidate)) {
      n += 1;
      candidate = baseSlug + "-" + n;
    }
    return candidate;
  };

  // ── Named groups (playerGroups collection) — create/delete the group
  // itself, and toggle one player's membership in it. Deliberately separate
  // from handleSave: a group doc is independent of any player doc, so none
  // of this touches `players` at all. initialPlayerId lets the "+ New
  // Group" quick-create inside a player's edit form create the group and
  // add that player in the same write, instead of two round trips. ──
  const handleCreateGroup = async (name, initialPlayerId = null) => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const dupe = allGroups.find((g) => (g.name || "").trim().toLowerCase() === trimmed.toLowerCase());
    if (dupe) {
      setGroupError("A group named \"" + trimmed + "\" already exists.");
      return null;
    }
    try {
      const payload = {
        name: trimmed,
        playerIds: initialPlayerId ? [initialPlayerId] : [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, "playerGroups"), payload);
      const newGroup = { id: ref.id, ...payload };
      setAllGroups((prev) => [...prev, newGroup].sort((a, b) => (a.name || "").localeCompare(b.name || "")));
      setGroupError("");
      return newGroup;
    } catch (e) {
      console.error("Admin create group error:", e);
      setGroupError("Failed to create group — check console.");
      return null;
    }
  };

  // Lower-stakes than deleting a player (an org label, not real data), so a
  // plain window.confirm() matches the rest of the admin panel's
  // lighter-weight deletes (trends, videos, games, rivalries) rather than
  // the heavier in-panel confirm card reserved for player records.
  const handleDeleteGroup = async (group) => {
    const count = group.playerIds?.length || 0;
    if (!window.confirm("Delete the group \"" + group.name + "\"? This only removes the group — none of its " + count + " player" + (count !== 1 ? "s" : "") + " will be affected.")) return;
    try {
      await deleteDoc(doc(db, "playerGroups", group.id));
      setAllGroups((prev) => prev.filter((g) => g.id !== group.id));
      setSelectedGroups((prev) => prev.filter((n) => n !== group.name));
    } catch (e) {
      console.error("Admin delete group error:", e);
      alert("Failed to delete group — check console.");
    }
  };

  const handleToggleGroupMembership = async (group, playerId) => {
    const isMember = (group.playerIds || []).includes(playerId);
    try {
      await updateDoc(doc(db, "playerGroups", group.id), {
        playerIds: isMember ? arrayRemove(playerId) : arrayUnion(playerId),
        updatedAt: serverTimestamp(),
      });
      setAllGroups((prev) => prev.map((g) => g.id === group.id
        ? { ...g, playerIds: isMember ? (g.playerIds || []).filter((id) => id !== playerId) : [...(g.playerIds || []), playerId] }
        : g
      ));
    } catch (e) {
      console.error("Admin toggle group membership error:", e);
      alert("Failed to update group membership — check console.");
    }
  };

  // Seeds the shared highSchools collection the first time this exact name
  // (case-insensitive) is entered, same lazy find-or-create as
  // RecruitsSection's own handleSave — called from both write paths below
  // so it fires whether this is a brand-new player or an edit to an
  // existing one.
  const seedHighSchoolIfNew = async () => {
    const hsName = (formState.HighSchool || "").trim();
    const hsState = (formState.State || "").trim();
    // Matched on Name AND State together — matching on Name alone meant a
    // second "Aurora" (say, in Colorado) was treated as already existing
    // the instant *any* "Aurora" (say, in California) was on file, so the
    // new one silently never got created. Two schools sharing a name in
    // different states are two different schools.
    const hsExists = highSchoolOptions.some((h) =>
      h.Name.toLowerCase() === hsName.toLowerCase() && (h.State || "").trim().toLowerCase() === hsState.toLowerCase()
    );
    if (hsName && !hsExists) {
      const newHighSchool = { Name: hsName, State: hsState, createdAt: serverTimestamp() };
      const hsRef = await addDoc(collection(db, "highSchools"), newHighSchool);
      cacheHighSchool({ id: hsRef.id, Name: hsName, State: hsState });
      setHighSchoolOptions((prev) => [...prev, newHighSchool].sort((a, b) => a.Name.localeCompare(b.Name)));
    }
  };

  // forcedSlug, when set, is a de-duped slug (base + "-1", "-2", ...) the
  // admin already saw and confirmed via the "Slug Already In Use" card
  // below — skips straight to writing with that slug instead of
  // re-deriving/re-checking the base one. skipSlugUpdate is the editing-an-
  // existing-player equivalent of "no" on the "Slug Would Change" prompt —
  // keep the stored Slug as-is and just flag it outdated instead.
  const handleSave = async (forceDuplicate = false, forcedSlug = null, skipSlugUpdate = false) => {
    if (!selectedPlayer || !formState) return;

    if (isNew) {
      if (!formState.First.trim() || !formState.Last.trim() || !formState.School.trim() || !formState.Position || !formState.Eligible) {
        setSaveMessage("First, Last, School, Position, and Eligible are required.");
        return;
      }
      // Every new player gets a recruit year — the Offseason Manager's
      // eligibility tags (True / +1 / +2) run on it.
      if (!/^\d{4}$/.test(formState.RecruitYear || "")) {
        setSaveMessage("Recruit year is required (their first college season, e.g. 2024).");
        return;
      }
      const baseSlug = generateSlug(formState.First, formState.Last, formState.Position, formState.Eligible);
      if (!baseSlug || baseSlug === "-") {
        setSaveMessage("Couldn't generate a valid slug from these fields.");
        return;
      }

      if (!forceDuplicate) {
        const matches = findNameMatches(formState.First, formState.Last);
        if (matches.length > 0) {
          setDuplicateMatches(matches);
          setSaveMessage("");
          return;
        }
      }
      setDuplicateMatches(null);

      const slug = forcedSlug || baseSlug;

      setSaving(true);
      setSaveMessage("");
      try {
        await seedHighSchoolIfNew();
        const dupSnap = await getDocs(query(collection(db, "players"), where("Slug", "==", slug)));
        if (!dupSnap.empty) {
          // Same name/position/year as an existing player produces the same
          // slug. The admin already confirmed above (via "Yes, Create
          // Anyway") that this is a genuinely different, intentional entry
          // and not a mis-click, so rather than blocking outright, surface
          // the de-duped slug it'll actually be saved under and let them
          // confirm that too before anything gets written.
          setSaving(false);
          setSlugCollision({ baseSlug, uniqueSlug: findUniqueSlug(baseSlug) });
          return;
        }

        const payload = { ...formState, Slug: slug, updatedAt: serverTimestamp() };
        const newDocRef = await addDoc(collection(db, "players"), payload);
        const newPlayer = { id: newDocRef.id, ...payload };

        setAllPlayers((prev) => [...prev, newPlayer].sort((a, b) => (a.Last || "").localeCompare(b.Last || "")));
        setSelectedPlayer(newPlayer);
        setSlugCollision(null);
        setSaveMessage(
          forcedSlug
            ? "Player created — \"" + baseSlug + "\" was already taken, so this one was saved as \"" + slug + "\"."
            : "Player created — slug \"" + slug + "\"."
        );
      } catch (e) {
        console.error("Admin player create error:", e);
        setSaveMessage("Failed to create — check console.");
      } finally {
        setSaving(false);
      }
      return;
    }

    // Editing First/Last/Position/Eligible changes what generateSlug would
    // produce, but the stored Slug is never silently rewritten out from
    // under a live page/shared link — a previously de-duped slug ("...-1")
    // still counts as "matching" its base so re-saving unrelated fields on
    // a player who once collided doesn't re-trigger this every time.
    const newBase = generateSlug(formState.First, formState.Last, formState.Position, formState.Eligible);
    const currentSlug = selectedPlayer.Slug || "";
    const validBase = !!newBase && newBase !== "-";
    const slugStillMatches = !validBase || currentSlug === newBase || currentSlug.startsWith(newBase + "-");
    // A Transfer Portal resolve (see handleResolvePortal) can leave Eligible
    // bumped (2027->2028) while deliberately deferring the slug itself to
    // PendingSlugChangeAt (Feb 1 — see scripts/applyPendingSlugChanges.js)
    // for SEO continuity. Suppress the usual "slug no longer matches"
    // prompt/rewrite entirely while that's pending, so a routine edit in
    // the meantime can't jump the gun and change the slug early.
    const slugChangeDeferred = !!selectedPlayer.PendingSlugChangeAt;

    if (!slugStillMatches && !skipSlugUpdate && !forcedSlug && !slugChangeDeferred) {
      setSlugChangePrompt({ newBase, oldSlug: currentSlug });
      setSaveMessage("");
      return;
    }

    setSaving(true);
    setSaveMessage("");
    try {
      await seedHighSchoolIfNew();
      const fields = { ...formState };
      // A player saved before recruit years existed: don't write an empty one.
      if (!/^\d{4}$/.test(fields.RecruitYear || "")) delete fields.RecruitYear;
      if (skipSlugUpdate) {
        // Admin chose to keep the old slug — leave Slug itself untouched,
        // just flag that it no longer matches this player's current info
        // (see the "SLUG" badge in the player list / this field's note).
        fields.SlugOutdated = true;
      } else if (!slugStillMatches && !slugChangeDeferred) {
        const slugToWrite = forcedSlug || newBase;
        const dupSnap = await getDocs(query(collection(db, "players"), where("Slug", "==", slugToWrite)));
        if (!dupSnap.empty && slugToWrite !== currentSlug) {
          // The new slug collides with a different existing player — same
          // "offer a de-duped alternative" flow as creating a new player.
          setSaving(false);
          setSlugCollision({ baseSlug: newBase, uniqueSlug: findUniqueSlug(newBase) });
          return;
        }
        fields.Slug = slugToWrite;
        fields.SlugOutdated = false;
      } else if (selectedPlayer.SlugOutdated) {
        // The edit brought the slug back in line with the current fields
        // (e.g. a typo revert) — clear a stale flag rather than leave it on.
        fields.SlugOutdated = false;
      }

      // updatedAt drives the player page's sitemap <lastmod> (see
      // generate-sitemap.js) — without it every player showed the same
      // sitemap-generation date regardless of when they were actually
      // last edited.
      await updateDoc(doc(db, "players", selectedPlayer.id), { ...fields, updatedAt: serverTimestamp() });
      // Any slug change, for any reason (name/position/class edit here, or
      // the scheduled Feb 1 script) leaves the old one redirecting to the
      // new one — playerSlugRedirects/{oldSlug} is read by PlayerProfile.js
      // whenever a slug doesn't match a live player, before it falls back
      // to "not found".
      if (fields.Slug && fields.Slug !== currentSlug) {
        await setDoc(doc(db, "playerSlugRedirects", currentSlug), {
          newSlug: fields.Slug,
          playerId: selectedPlayer.id,
          changedAt: serverTimestamp(),
        });
      }
      setAllPlayers((prev) =>
        prev.map((p) => (p.id === selectedPlayer.id ? { ...p, ...fields } : p))
      );
      // Kept in sync (not just allPlayers) since this form's own slug
      // display and the next save's slugStillMatches check both read
      // straight off selectedPlayer — leaving it stale would compare
      // against the pre-update slug on a second edit in the same sitting.
      setSelectedPlayer((prev) => ({ ...prev, ...fields }));
      setSlugChangePrompt(null);
      setSaveMessage(
        fields.Slug && fields.Slug !== currentSlug
          ? "Saved — slug updated to \"" + fields.Slug + "\"."
          : skipSlugUpdate
            ? "Saved — kept the existing slug, flagged as outdated."
            : "Saved."
      );
    } catch (e) {
      console.error("Admin player save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  // ── Transfer Portal ──
  // Three states a player can be in: not in the portal at all (no Flag on
  // this doc for it); InPortal true (their name, position, etc. all stay
  // as-is — only PlayerProfile.js's own hero banner reacts to this — while
  // the destination is unknown); resolved, where School has moved to the
  // new team and PriorSchool/PriorSchoolYear preserve where they came from
  // for the player page's own history line. These write straight to
  // Firestore the moment a button is clicked (like ContentCalendarManager's
  // own Flag reassignment) rather than going through the general Save
  // button/formState — a player's name/position/etc. mid-edit shouldn't be
  // able to block or get bundled into a portal status change, and vice
  // versa.
  const handleEnterPortal = async () => {
    if (!selectedPlayer || isNew) return;
    setSaving(true);
    setSaveMessage("");
    try {
      // The writes: utils/portalMoves.js (shared with Admin → Go).
      const move = enterPortal(selectedPlayer, formState.School);
      await updateDoc(doc(db, "players", selectedPlayer.id), move.write);
      setAllPlayers((prev) => prev.map((p) => (p.id === selectedPlayer.id ? applyMove(p, move) : p)));
      setSelectedPlayer((prev) => applyMove(prev, move));
      setSaveMessage(move.message);
    } catch (e) {
      console.error("Admin enter-portal error:", e);
      setSaveMessage("Failed to update — check console.");
    } finally {
      setSaving(false);
    }
  };

  const selectPosition = formState?.Position || selectedPlayer?.Position || "";
  const loadSelectPool = (position) => {
    if (!position || selectPool[position] || selectPoolLoading.current[position]) return;
    selectPoolLoading.current[position] = true;
    getDocs(query(collection(db, "historical"), where("Position", "==", position)))
      .then((snap) => setSelectPool((prev) => ({ ...prev, [position]: snap.docs.map((d) => ({ id: d.id, ...d.data() })) })))
      .catch((e) => console.error("Admin We-Draft Select pool error:", e))
      .finally(() => { selectPoolLoading.current[position] = false; });
  };
  const selectMatches = useMemo(() => {
    const q = selectQuery.trim().toLowerCase();
    const rows = selectPool[selectPosition] || [];
    if (!q) return [];
    return rows
      .filter((r) => `${r.First || ""} ${r.Last || ""} ${r.Player || ""} ${r.School || ""} ${r.Year || ""}`.toLowerCase().includes(q))
      .sort((a, b) => Number(b.Year) - Number(a.Year))
      .slice(0, 12);
  }, [selectQuery, selectPool, selectPosition]);
  const historicalLabel = (r) => `${(r.First || r.Last) ? `${r.First || ""} ${r.Last || ""}`.trim() : r.Player || ""} · ${r.Year} ${r.Position} · ${r.School || ""}`;

  // Writes straight away, like the portal buttons — not part of formState.
  const handleSetSelect = async (rec) => {
    if (!selectedPlayer || isNew) return;
    setSaving(true);
    setSaveMessage("");
    try {
      const value = rec ? { id: rec.id, label: historicalLabel(rec) } : null;
      await updateDoc(doc(db, "players", selectedPlayer.id), { WeDraftSelect: value ? value : deleteField() });
      const apply = (p) => {
        if (p.id !== selectedPlayer.id) return p;
        const next = { ...p };
        if (value) next.WeDraftSelect = value; else delete next.WeDraftSelect;
        return next;
      };
      setAllPlayers((prev) => prev.map(apply));
      setSelectedPlayer((prev) => apply(prev));
      setSelectQuery("");
      setSaveMessage(value ? "We-Draft.com Select set." : "We-Draft.com Select removed.");
    } catch (e) {
      console.error("Admin We-Draft Select save error:", e);
      setSaveMessage("Failed to update — check console.");
    } finally {
      setSaving(false);
    }
  };

  // Withdrew from the portal and stays at their school — a real move (shown
  // on the public Transfer Portal's updates, with the same school in From
  // and To), unlike Cancel below, which undoes a mistake.
  const handleWithdrawPortal = async () => {
    if (!selectedPlayer || isNew) return;
    setSaving(true);
    setSaveMessage("");
    try {
      const move = withdrawPortal(selectedPlayer);
      await updateDoc(doc(db, "players", selectedPlayer.id), move.write);
      setAllPlayers((prev) => prev.map((p) => (p.id === selectedPlayer.id ? applyMove(p, move) : p)));
      setSelectedPlayer((prev) => applyMove(prev, move));
      setSaveMessage(move.message);
    } catch (e) {
      console.error("Admin withdraw-portal error:", e);
      setSaveMessage("Failed to update — check console.");
    } finally {
      setSaving(false);
    }
  };

  // As if he was never in the portal: clears his portal fields, his manual
  // entry and CFBD's suggestion (utils/portalManualStore.js). School and
  // PriorSchool are untouched.
  const handleCancelPortal = async () => {
    if (!selectedPlayer || isNew) return;
    if (!window.confirm(`Remove ${selectedPlayer.First || ""} ${selectedPlayer.Last || ""} from the portal completely? No trail: no entry, no withdrawal.`)) return;
    setSaving(true);
    setSaveMessage("");
    try {
      await removeCompletely({ wd: selectedPlayer.id });
      const move = removeFromPortal();
      setAllPlayers((prev) => prev.map((p) => (p.id === selectedPlayer.id ? applyMove(p, move) : p)));
      setSelectedPlayer((prev) => applyMove(prev, move));
      recachePages(portalMovePages({ from: selectedPlayer.School, to: "", pos: selectedPlayer.Position, news: true }));
      setSaveMessage("Removed from the Transfer Portal.");
    } catch (e) {
      console.error("Admin cancel-portal error:", e);
      setSaveMessage("Failed to update — check console.");
    } finally {
      setSaving(false);
    }
  };

  // The actual decision — moves School to the new team and files the old
  // one under PriorSchool/PriorSchoolYear (e.g. "2026") for the player
  // page's own history line, permanently (this isn't cleared by a later
  // transfer — only ever the single most recent former school). A 2027
  // (the class about to actually enter the draft) who transfers is,
  // definitionally, not declaring — they're back for another season
  // somewhere new, which bumps them to the 2028 class. Eligible updates to
  // that immediately (it drives grouping/grading everywhere on the site
  // right away), but the slug itself — which bakes the class year in (see
  // generateSlug) — deliberately does NOT change yet, for SEO continuity;
  // PendingSlugChangeAt schedules that for the next Feb 1 instead (see
  // scripts/applyPendingSlugChanges.js, and handleSave's own
  // slugChangeDeferred guard, which keeps the normal edit flow from
  // jumping the gun on it in the meantime).
  const handleResolvePortal = async () => {
    if (!selectedPlayer || isNew) return;
    const newSchool = portalNewSchool.trim();
    if (!newSchool) { setSaveMessage("Enter the school they committed to."); return; }
    setSaving(true);
    setSaveMessage("");
    try {
      const move = resolvePortal(selectedPlayer, newSchool);
      await updateDoc(doc(db, "players", selectedPlayer.id), move.write);
      setAllPlayers((prev) => prev.map((p) => (p.id === selectedPlayer.id ? applyMove(p, move) : p)));
      setSelectedPlayer((prev) => applyMove(prev, move));
      // Keeps the general form's own School/Eligible fields (and anything
      // relying on formState, like the slug regenerate check) in sync too.
      setFormState((prev) => (prev ? { ...prev, School: newSchool, Eligible: move.eligible } : prev));
      setPortalNewSchool("");
      setSaveMessage(move.message);
      recachePages(portalMovePages({ from: selectedPlayer.School, to: newSchool, pos: selectedPlayer.Position, news: true }));
    } catch (e) {
      console.error("Admin resolve-portal error:", e);
      setSaveMessage("Failed to update — check console.");
    } finally {
      setSaving(false);
    }
  };

  // ── Delete requires an explicit in-panel confirmation step (setConfirmDelete)
  // rather than a native window.confirm(), matching the duplicate-name
  // check's pattern — clicking "Delete Player" only reveals the warning;
  // the actual deleteDoc only runs from the "Yes, Delete Permanently" button. ──
  const handleDelete = async () => {
    if (!selectedPlayer || isNew) return;
    setRemoving(true);
    setSaveMessage("");
    try {
      // Clean up the player's own evaluations subcollection first — leaving
      // it behind would keep counting toward site-wide averages via
      // collectionGroup(db, "evaluations") queries elsewhere in the admin
      // panel even after the player itself is gone.
      const evalSnap = await getDocs(collection(db, "players", selectedPlayer.id, "evaluations"));
      await Promise.all(evalSnap.docs.map((d) => deleteDoc(d.ref)));

      await deleteDoc(doc(db, "players", selectedPlayer.id));
      setAllPlayers((prev) => prev.filter((p) => p.id !== selectedPlayer.id));
      setSelectedPlayer(null);
      setFormState(null);
      setConfirmDelete(false);
      setSaveMessage("");
    } catch (e) {
      console.error("Admin player delete error:", e);
      setSaveMessage("Failed to delete — check console.");
    } finally {
      setRemoving(false);
    }
  };

  const activeGroup = PLAYER_GROUPS.find((g) => g.tabs.some((t) => t.key === playerDataTab)) || PLAYER_GROUPS[0];

  return (
    <div>
      <div style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
        {PLAYER_GROUPS.map((g) => {
          const active = g.key === activeGroup.key;
          return (
            <button
              key={g.key}
              onClick={() => setPlayerDataTab(groupTab[g.key])}
              style={{
                padding: "8px 18px", fontWeight: 900, fontSize: "13px",
                textTransform: "uppercase", letterSpacing: "0.05em",
                border: "2px solid " + BLUE, borderRadius: "8px", cursor: "pointer",
                background: active ? BLUE : "#fff",
                color: active ? "#fff" : BLUE,
              }}
            >
              {g.label}
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: "6px", marginBottom: "16px", paddingLeft: "12px", borderLeft: "3px solid " + GOLD }}>
        {activeGroup.tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => { setPlayerDataTab(t.key); setGroupTab((prev) => ({ ...prev, [activeGroup.key]: t.key })); }}
            style={{
              padding: "5px 14px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.05em",
              border: "2px solid " + GOLD, borderRadius: "20px", cursor: "pointer",
              background: playerDataTab === t.key ? GOLD : "#fff",
              color: playerDataTab === t.key ? "#fff" : "#8a5a00",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {playerDataTab === "universe" || playerDataTab === "suggestAdds" ? (
        <CfbUniverseSearch
          key={playerDataTab}
          mode={playerDataTab === "suggestAdds" ? "suggest" : "search"}
          allPlayers={allPlayers}
          generateSlug={generateSlug}
          stateNames={STATE_NAME_BY_ABBR}
          onAdded={(newPlayer) => setAllPlayers((prev) => [...prev, newPlayer].sort((a, b) => (a.Last || "").localeCompare(b.Last || "")))}
        />
      ) : playerDataTab === "portal" ? (
        <AdminTransferPortal allPlayers={allPlayers} setAllPlayers={setAllPlayers} />
      ) : playerDataTab === "grades" ? (
        <AdminPortalGrades allPlayers={allPlayers} />
      ) : playerDataTab === "portalSim" ? (
        <AdminPortalSim />
      ) : playerDataTab === "portalSimStats" ? (
        <AdminPortalSimStats />
      ) : playerDataTab === "portalTargets" ? (
        <AdminPortalTargets allPlayers={allPlayers} />
      ) : playerDataTab === "portalPages" ? (
        <AdminPortalPages />
      ) : playerDataTab === "portalManual" ? (
        <AdminPortalManual allPlayers={allPlayers} />
      ) : playerDataTab === "portalCommits" ? (
        <AdminPortalCommits allPlayers={allPlayers} />
      ) : playerDataTab === "portalNews" ? (
        <AdminPortalNews allPlayers={allPlayers} generateSlug={generateSlug} stateNames={STATE_NAME_BY_ABBR}
          onPlayerAdded={(p) => setAllPlayers((prev) => [...prev, p].sort((a, b) => (a.Last || "").localeCompare(b.Last || "")))} />
      ) : playerDataTab === "boardManager" ? (
        <AdminBoardManager allPlayers={allPlayers} setAllPlayers={setAllPlayers} />
      ) : playerDataTab === "eligibility" ? (
        <AdminEligibility allPlayers={allPlayers} setAllPlayers={setAllPlayers} />
      ) : playerDataTab === "recruits" ? (
        <RecruitsSection />
      ) : playerDataTab === "subpositions" ? (
        <AdminSubPositions />
      ) : playerDataTab === "roles" ? (
        <AdminProspectRoles />
      ) : playerDataTab === "historical" ? (
        <HistoricalSection />
      ) : playerDataTab === "comps" ? (
        <CompsSection />
      ) : playerDataTab === "traits" ? (
        <TraitsSection />
      ) : playerDataTab === "trends" ? (
        <TrendsSection />
      ) : playerDataTab === "draftOrder" ? (
        <DraftOrderEditor />
      ) : playerDataTab === "dummy" ? (
        <DummySection />
      ) : (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Player Data
          </div>
          <button
            onClick={startNewPlayer}
            style={{
              marginLeft: "auto", background: GOLD, color: "#fff", border: "none",
              borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
            }}
          >
            + Add Player
          </button>
        </div>

        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee", display: "flex", flexDirection: "column", gap: "10px" }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, school, or slug..."
            style={{ width: "100%", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 12px", fontWeight: 700, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "flex-start" }}>
            <DropdownChecklist title="School" options={schoolOptions} selected={selectedSchools} setSelected={setSelectedSchools} />
          </div>
          <div>
            <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "5px" }}>
              Eligible Year
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
              {[...ACTIVE_YEARS, "2026"].map((yr) => {
                const isArchive = yr === "2026";
                const active = selectedYears.includes(yr);
                return (
                  <button
                    key={yr}
                    onClick={() => setSelectedYears((prev) => prev.includes(yr) ? prev.filter((y) => y !== yr) : [...prev, yr])}
                    title={isArchive ? "2026 — completed draft class, not shown by default" : undefined}
                    style={{
                      padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.04em",
                      border: "2px solid " + (isArchive ? "#7a5c00" : GOLD), borderRadius: "20px", cursor: "pointer",
                      background: active ? (isArchive ? "#7a5c00" : BLUE) : "#fff",
                      color: active ? "#fff" : (isArchive ? "#7a5c00" : BLUE),
                      whiteSpace: "nowrap", transition: "background 0.15s, color 0.15s",
                    }}
                  >
                    {isArchive ? "📦 2026" : yr}
                  </button>
                );
              })}
            </div>
          </div>
          <FilterBar label="Position" options={allPositions} selected={selectedPositions} setSelected={setSelectedPositions} />
          <div>
            <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "5px" }}>
              Flag
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {FLAG_COLORS.map((f) => {
                const active = selectedFlags.includes(f.key);
                return (
                  <button
                    key={f.key}
                    onClick={() => setSelectedFlags((prev) => prev.includes(f.key) ? prev.filter((x) => x !== f.key) : [...prev, f.key])}
                    title={f.label}
                    style={{
                      display: "flex", flexDirection: "column", alignItems: "center", gap: "3px",
                      background: "none", border: "none", cursor: "pointer", padding: 0,
                    }}
                  >
                    <span
                      style={{
                        display: "block", width: "26px", height: "26px", borderRadius: "50%",
                        background: f.hex, border: active ? "3px solid #333" : "3px solid transparent",
                        boxShadow: active ? "none" : "0 0 0 1px #ddd",
                      }}
                    />
                    <span style={{ fontSize: "8px", fontWeight: 800, color: "#666", textTransform: "uppercase", letterSpacing: "0.06em" }}>{f.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <button
              onClick={() => setPortalOnly((v) => !v)}
              style={{
                display: "flex", alignItems: "center", gap: "6px",
                border: "2px solid #b45309", borderRadius: "20px", padding: "6px 12px",
                background: portalOnly ? "#b45309" : "#fff", color: portalOnly ? "#fff" : "#b45309",
                fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em",
                cursor: "pointer",
              }}
            >
              🔄 In Transfer Portal {portalOnly ? "✓" : ""}
            </button>
          </div>

          {/* Named groups — separate from Flag above (one color per player)
              since a player can belong to any number of these. Filtering
              happens here; creating/deleting a group and adding/removing
              this-or-that player from one both happen in the edit form
              below (see the "Groups" FieldRow), except deleting a group can
              also be done right here so it's not buried inside some
              player's form. */}
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "5px" }}>
              <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                Groups
              </div>
              {allGroups.length > 0 && (
                <DropdownChecklist title="Filter" options={allGroups.map((g) => g.name)} selected={selectedGroups} setSelected={setSelectedGroups} />
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => { setNewGroupName(e.target.value); setGroupError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter" && newGroupName.trim()) { handleCreateGroup(newGroupName); setNewGroupName(""); } }}
                placeholder="New group name..."
                style={{ flex: "1 1 160px", minWidth: "140px", border: "2px solid #ddd", borderRadius: "6px", padding: "6px 10px", fontWeight: 700, fontSize: "12px", outline: "none", boxSizing: "border-box" }}
              />
              <button
                onClick={() => { if (newGroupName.trim()) { handleCreateGroup(newGroupName); setNewGroupName(""); } }}
                disabled={!newGroupName.trim()}
                style={{
                  padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                  textTransform: "uppercase", letterSpacing: "0.04em",
                  border: "2px solid " + BLUE, borderRadius: "6px",
                  background: BLUE, color: "#fff",
                  cursor: newGroupName.trim() ? "pointer" : "default",
                  opacity: newGroupName.trim() ? 1 : 0.5,
                }}
              >
                + Group
              </button>
            </div>
            {groupError && (
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#c0392b", marginTop: "4px" }}>{groupError}</div>
            )}
            {allGroups.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "8px" }}>
                {allGroups.map((g) => (
                  <span
                    key={g.id}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: "6px",
                      border: "2px solid #ddd", borderRadius: "20px",
                      padding: "4px 6px 4px 12px", fontSize: "11px", fontWeight: 800, color: "#555",
                    }}
                  >
                    {g.name} <span style={{ color: "#aaa", fontWeight: 700 }}>({(g.playerIds || []).length})</span>
                    <button
                      onClick={() => handleDeleteGroup(g)}
                      title={"Delete \"" + g.name + "\" — players are unaffected"}
                      style={{
                        display: "flex", alignItems: "center", justifyContent: "center",
                        width: "18px", height: "18px", borderRadius: "50%",
                        border: "none", background: "#eee", color: "#888",
                        fontSize: "11px", fontWeight: 900, cursor: "pointer", lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading players" size={28} minHeight="100px" />
        ) : filtered.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No players match.</div>
        ) : (
          <div style={{ maxHeight: "600px", overflowY: "auto" }}>
            <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
              {filtered.length} player{filtered.length !== 1 ? "s" : ""}
            </div>
            {filtered.map((p) => {
              const isSelected = selectedPlayer?.id === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => selectPlayer(p)}
                  style={{
                    display: "flex", alignItems: "center", gap: "10px",
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 900, fontSize: "14px", color: BLUE }}>
                      {p.Flag && (
                        <span
                          title={(FLAG_COLORS.find((f) => f.key === p.Flag) || {}).label || p.Flag}
                          style={{
                            display: "inline-block", width: "9px", height: "9px", borderRadius: "50%",
                            marginRight: "7px", background: (FLAG_COLORS.find((f) => f.key === p.Flag) || {}).hex || "#999",
                          }}
                        />
                      )}
                      {(p.First || "") + " " + (p.Last || "")}
                      {p.InPortal && (
                        <span
                          title={p.PortalOriginalSchool ? `In the Transfer Portal — from ${p.PortalOriginalSchool}` : "In the Transfer Portal"}
                          style={{ marginLeft: "8px", fontSize: "9px", fontWeight: 900, color: "#b45309", border: "1px solid #b45309", borderRadius: "10px", padding: "1px 6px" }}
                        >
                          🔄 PORTAL
                        </span>
                      )}
                      {p.Live === false && (
                        <span style={{ marginLeft: "8px", fontSize: "9px", fontWeight: 900, color: "#c0392b", border: "1px solid #c0392b", borderRadius: "10px", padding: "1px 6px" }}>
                          HIDDEN
                        </span>
                      )}
                      {p.SlugOutdated && (
                        <span
                          title="Slug no longer matches this player's current name/position/year — see the Slug field below."
                          style={{ marginLeft: "8px", fontSize: "9px", fontWeight: 900, color: "#8a6300", border: "1px solid #e0a300", borderRadius: "10px", padding: "1px 6px" }}
                        >
                          SLUG
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "12px", fontWeight: 700, color: "#888" }}>
                      {p.Position || "—"} · {p.School || "—"} · {p.Eligible || "—"}
                    </div>
                    {(groupNamesByPlayer.get(p.id) || []).length > 0 && (
                      <div style={{ fontSize: "10px", fontWeight: 700, color: "#7a5c00", marginTop: "2px" }}>
                        🏷 {(groupNamesByPlayer.get(p.id) || []).join(", ")}
                      </div>
                    )}
                  </div>
                  {p.Slug && (
                    <a
                      href={"/player/" + p.Slug}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      title="Open player page in a new tab"
                      style={{
                        flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                        width: "30px", height: "30px", borderRadius: "6px",
                        border: "2px solid " + BLUE, color: BLUE, textDecoration: "none",
                        fontSize: "14px", fontWeight: 900,
                      }}
                    >
                      ↗
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {isNew ? "New Player" : selectedPlayer ? "Edit Player" : "Select a Player"}
          </div>
          {!isNew && selectedPlayer?.Slug && (
            <a
              href={"/player/" + selectedPlayer.Slug}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "flex", alignItems: "center", gap: "5px",
                background: "#fff", color: GOLD, border: "none",
                borderRadius: "6px", padding: "5px 10px", fontWeight: 900, fontSize: "11px",
                textTransform: "uppercase", letterSpacing: "0.04em", textDecoration: "none",
                whiteSpace: "nowrap",
              }}
            >
              View Page ↗
            </a>
          )}
        </div>

        {!selectedPlayer || !formState ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a player from the list to edit their record, or "+ Add Player" to create one.
          </div>
        ) : (
          <div style={{ padding: "16px" }}>
            <FieldGroup>
              <FieldRow label="First">
                <input value={formState.First} onChange={(e) => handleFieldChange("First", e.target.value)} style={inputStyle} />
              </FieldRow>
              <FieldRow label="Last">
                <input value={formState.Last} onChange={(e) => handleFieldChange("Last", e.target.value)} style={inputStyle} />
              </FieldRow>
              <FieldRow label="High School">
                <SchoolCombobox
                  value={formState.HighSchool}
                  onChange={handleHighSchoolChange}
                  options={highSchoolNames}
                  getLabel={highSchoolLabel}
                />
                <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                  Type to search saved high schools — picking one fills in State too. A new name is saved automatically the first time you save this player.
                </div>
              </FieldRow>
              <FieldRow label="High School State">
                <select value={formState.State} onChange={(e) => handleFieldChange("State", e.target.value)} style={inputStyle}>
                  <option value="">—</option>
                  {US_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </FieldRow>
              <FieldRow label="School">
                <SchoolCombobox
                  value={formState.School}
                  onChange={(v) => handleFieldChange("School", v)}
                  options={schoolOptions}
                />
                {selectedPlayer?.PriorSchool && !selectedPlayer?.InPortal && (
                  <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                    Transferred from {selectedPlayer.PriorSchool}{selectedPlayer.PriorSchoolYear ? ` (${selectedPlayer.PriorSchoolYear})` : ""}
                  </div>
                )}
                {selectedPlayer?.PendingSlugChangeAt && (() => {
                  const d = selectedPlayer.PendingSlugChangeAt.toDate ? selectedPlayer.PendingSlugChangeAt.toDate() : selectedPlayer.PendingSlugChangeAt;
                  return (
                    <div style={{ fontSize: "11px", color: "#b45309", fontWeight: 700, marginTop: "4px" }}>
                      ⏳ Slug ("{selectedPlayer.Slug}") switches to match the {selectedPlayer.Eligible} class automatically on {d.toLocaleDateString()}.
                    </div>
                  );
                })()}
              </FieldRow>
              {!isNew && (
                <FieldRow label="Transfer Portal">
                  {selectedPlayer?.InPortal ? (
                    <div style={{ border: "2px solid #b45309", borderRadius: "8px", padding: "10px", background: "#fff8ee" }}>
                      <div style={{ fontWeight: 900, fontSize: "12px", color: "#b45309", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "6px" }}>
                        🔄 In the Transfer Portal
                        {selectedPlayer.PortalOriginalSchool ? ` — from ${selectedPlayer.PortalOriginalSchool}` : ""}
                      </div>
                      <div style={{ fontSize: "11px", color: "#888", marginBottom: "8px" }}>
                        Enter their new school once a decision is made — School above updates to it, and {selectedPlayer.PortalOriginalSchool || "their old school"} is saved as their {selectedPlayer.PortalSeasonYear || ""} team.
                        {selectedPlayer.Eligible === currentDraftClass() && (
                          <> Since they're {selectedPlayer.Eligible}, this also moves them to the {+selectedPlayer.Eligible + 1} class — their slug stays put until Feb 1 for SEO, then updates automatically.</>
                        )}
                      </div>
                      <SchoolCombobox
                        value={portalNewSchool}
                        onChange={setPortalNewSchool}
                        options={schoolOptions}
                      />
                      <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                        <button
                          type="button"
                          onClick={handleResolvePortal}
                          disabled={saving || !portalNewSchool.trim()}
                          style={{
                            flex: 1, background: "#b45309", color: "#fff", border: "none",
                            borderRadius: "6px", padding: "8px", fontWeight: 900, fontSize: "12px",
                            textTransform: "uppercase", letterSpacing: "0.04em",
                            cursor: saving || !portalNewSchool.trim() ? "default" : "pointer",
                            opacity: saving || !portalNewSchool.trim() ? 0.6 : 1,
                          }}
                        >
                          Committed — Resolve
                        </button>
                        <button
                          type="button"
                          onClick={handleWithdrawPortal}
                          disabled={saving}
                          title={`Withdrew from the portal — stays at ${selectedPlayer.School || "their school"} (shows on the public portal's updates)`}
                          style={{
                            background: "#fff", color: "#b45309", border: "2px solid #b45309",
                            borderRadius: "6px", padding: "8px 12px", fontWeight: 900, fontSize: "12px",
                            textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer",
                          }}
                        >
                          Withdrew
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelPortal}
                          disabled={saving}
                          title="As if he was never in the portal — no trail"
                          style={{
                            background: "#fff", color: "#999", border: "2px solid #ddd",
                            borderRadius: "6px", padding: "8px 12px", fontWeight: 900, fontSize: "12px",
                            textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer",
                          }}
                        >
                          Remove completely
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                    <button
                      type="button"
                      onClick={handleEnterPortal}
                      disabled={saving}
                      style={{
                        background: "#fff", color: "#b45309", border: "2px solid #b45309",
                        borderRadius: "6px", padding: "8px 14px", fontWeight: 900, fontSize: "12px",
                        textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer",
                      }}
                    >
                      🔄 Move to Transfer Portal
                    </button>
                    {selectedPlayer?.PortalWithdrawnAt && (
                      <button type="button" onClick={handleCancelPortal} disabled={saving} title="He's listed as withdrew — clears it, as if he was never in the portal" style={{ marginLeft: "8px", background: "#fff", color: "#999", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 12px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer" }}>
                        Withdrew · Remove completely
                      </button>
                    )}
                    </>
                  )}
                </FieldRow>
              )}
              {!isNew && (
                <FieldRow label="We-Draft.com Select">
                  {selectedPlayer?.WeDraftSelect ? (
                    <div style={{ border: `2px solid ${GOLD}`, borderRadius: "8px", padding: "10px", background: "#fffaf0", display: "flex", alignItems: "center", gap: "10px" }}>
                      <img src="/wd-icon-512.png" alt="" style={{ width: "28px", height: "28px", flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0, fontSize: "12px", fontWeight: 900, color: BLUE }}>{selectedPlayer.WeDraftSelect.label}</div>
                      <button
                        type="button"
                        onClick={() => handleSetSelect(null)}
                        disabled={saving}
                        style={{
                          background: "#fff", color: "#999", border: "2px solid #ddd", borderRadius: "6px", padding: "6px 10px",
                          fontWeight: 900, fontSize: "11px", textTransform: "uppercase", cursor: saving ? "default" : "pointer",
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div>
                      <input
                        value={selectQuery}
                        onFocus={() => loadSelectPool(selectPosition)}
                        onChange={(e) => { loadSelectPool(selectPosition); setSelectQuery(e.target.value); }}
                        placeholder={selectPosition ? `Search drafted ${selectPosition}s by name, school or year…` : "Set a position first"}
                        disabled={!selectPosition}
                        style={inputStyle}
                      />
                      <div style={{ fontSize: "11px", color: "#888", marginTop: "4px" }}>
                        Hand-picked top comp — shown first on their comparison page with the We-Draft.com mark instead of a match %. Keep it rare. Saves immediately.
                      </div>
                      {selectQuery.trim() && (
                        <div style={{ border: "1px solid #eee", borderRadius: "6px", marginTop: "6px", maxHeight: "220px", overflowY: "auto" }}>
                          {!selectPool[selectPosition] ? (
                            <div style={{ padding: "8px 10px", fontSize: "12px", color: "#999" }}>Loading…</div>
                          ) : selectMatches.length === 0 ? (
                            <div style={{ padding: "8px 10px", fontSize: "12px", color: "#999" }}>No drafted {selectPosition}s match.</div>
                          ) : selectMatches.map((r) => (
                            <div
                              key={r.id}
                              onClick={() => { if (!saving) handleSetSelect(r); }}
                              style={{ padding: "8px 10px", fontSize: "12px", fontWeight: 800, color: BLUE, cursor: saving ? "default" : "pointer", borderBottom: "1px solid #f3f3f3" }}
                              onMouseEnter={(e) => { e.currentTarget.style.background = "#f7f9fc"; }}
                              onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
                            >
                              {historicalLabel(r)}
                              {!((r.Strengths || []).length && (r.Weaknesses || []).length) && (
                                <span style={{ color: "#c0392b", fontWeight: 700 }}> · no traits yet</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </FieldRow>
              )}
              <FieldRow label="Position">
                <select value={formState.Position} onChange={(e) => handleFieldChange("Position", e.target.value)} style={inputStyle}>
                  <option value="">—</option>
                  {POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </FieldRow>
              <FieldRow label="Eligible">
                <select value={formState.Eligible} onChange={(e) => handleFieldChange("Eligible", e.target.value)} style={inputStyle}>
                  <option value="">—</option>
                  {ELIGIBLE_YEARS.map((yr) => <option key={yr} value={yr}>{yr}</option>)}
                </select>
              </FieldRow>
              <FieldRow label={isNew ? "Recruit Year (required)" : "Recruit Year"}>
                <input value={formState.RecruitYear || ""} inputMode="numeric" placeholder="First college season, e.g. 2024"
                  onChange={(e) => handleFieldChange("RecruitYear", e.target.value.replace(/\D/g, "").slice(0, 4))} style={inputStyle} />
                {/^\d{4}$/.test(formState.RecruitYear || "") && formState.Eligible && (
                  <div style={{ fontSize: "11px", fontWeight: 800, color: "#888", marginTop: "3px" }}>
                    {classTag(formState.Eligible, formState.RecruitYear)} {formState.Eligible} · first eligible {firstClassFor(formState.RecruitYear)}
                  </div>
                )}
              </FieldRow>
              <FieldRow label="Height">
                <input value={formState.Height} onChange={(e) => handleFieldChange("Height", e.target.value)} placeholder="e.g. 6'2&quot;" style={inputStyle} />
              </FieldRow>
              <FieldRow label="Weight">
                <input value={formState.Weight} onChange={(e) => handleFieldChange("Weight", e.target.value)} placeholder="e.g. 215" style={inputStyle} />
              </FieldRow>
              <FieldRow label="Birthday">
                <BirthdayPicker key={selectedPlayer?.id || "new"} value={formState.Birthday || ""} onChange={(v) => handleFieldChange("Birthday", v)} />
              </FieldRow>
              <FieldRow label="X (Twitter)">
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <input
                    value={formState.XHandle || ""}
                    onChange={(e) => handleFieldChange("XHandle", cleanXHandle(e.target.value))}
                    placeholder="handle (no @)"
                    style={{ ...inputStyle, flex: 1 }}
                  />
                  {formState.XHandle && (
                    <a href={xProfileUrl(formState.XHandle)} target="_blank" rel="noopener noreferrer"
                      style={{ flexShrink: 0, fontSize: "12px", fontWeight: 900, color: "#111" }}>@{formState.XHandle} ↗</a>
                  )}
                </div>
              </FieldRow>
              <FieldRow label="Bio (shown on player page)">
                <textarea
                  value={formState.Bio}
                  onChange={(e) => handleFieldChange("Bio", e.target.value)}
                  placeholder="A short public bio — shown on the player's page, below the hero and above measurements."
                  style={{ ...inputStyle, height: "100px", resize: "vertical", fontFamily: "inherit" }}
                />
                <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                  Tip: press Enter to start a new paragraph, or start a line with • or - for a bullet point — both render on the player page.
                </div>
              </FieldRow>
              <FieldRow label="Flair">
                <select value={formState.Flair} onChange={(e) => handleFieldChange("Flair", e.target.value)} style={inputStyle}>
                  {FLAIR_OPTIONS.map((f) => <option key={f} value={f}>{f || "None"}</option>)}
                </select>
              </FieldRow>
              <FieldRow label="Live">
                <label style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "13px" }}>
                  <input
                    type="checkbox"
                    checked={formState.Live}
                    onChange={(e) => handleFieldChange("Live", e.target.checked)}
                    style={{ width: "16px", height: "16px", accentColor: BLUE }}
                  />
                  Visible on site
                </label>
              </FieldRow>
              <FieldRow label="Flag">
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  {FLAG_COLORS.map((f) => {
                    const active = formState.Flag === f.key;
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => handleFieldChange("Flag", active ? "" : f.key)}
                        title={f.label}
                        style={{
                          display: "flex", flexDirection: "column", alignItems: "center", gap: "3px",
                          background: "none", border: "none", cursor: "pointer", padding: 0,
                        }}
                      >
                        <span
                          style={{
                            display: "block", width: "28px", height: "28px", borderRadius: "50%",
                            background: f.hex, border: active ? "3px solid #333" : "3px solid transparent",
                            boxShadow: active ? "none" : "0 0 0 1px #ddd",
                          }}
                        />
                        <span style={{ fontSize: "8px", fontWeight: 800, color: "#666", textTransform: "uppercase", letterSpacing: "0.06em" }}>{f.label}</span>
                      </button>
                    );
                  })}
                  {formState.Flag && (
                    <button
                      type="button"
                      onClick={() => handleFieldChange("Flag", "")}
                      style={{
                        background: "none", border: "none", color: "#999", cursor: "pointer",
                        fontWeight: 700, fontSize: "12px", textDecoration: "underline",
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </FieldRow>
              {/* New players don't have a Firestore doc id yet to attach
                  memberships to — save the player first, then this appears
                  on re-opening it. Creating a brand-new group from here
                  (rather than the list above) adds this player to it
                  immediately, in the same write. */}
              {!isNew && (
                <FieldRow label="Groups">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {allGroups.map((g) => {
                      const active = (g.playerIds || []).includes(selectedPlayer.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => handleToggleGroupMembership(g, selectedPlayer.id)}
                          style={{
                            padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                            textTransform: "uppercase", letterSpacing: "0.04em",
                            border: "2px solid " + BLUE, borderRadius: "20px", cursor: "pointer",
                            background: active ? BLUE : "#fff",
                            color: active ? "#fff" : BLUE,
                          }}
                        >
                          {active ? "✓ " : "+ "}{g.name}
                        </button>
                      );
                    })}
                    {allGroups.length === 0 && (
                      <div style={{ fontSize: "12px", fontWeight: 700, color: "#999" }}>
                        No groups yet — create one above the player list.
                      </div>
                    )}
                  </div>
                </FieldRow>
              )}
              <FieldRow label="Admin Notes (internal only)">
                <textarea
                  value={formState.AdminNotes}
                  onChange={(e) => handleFieldChange("AdminNotes", e.target.value)}
                  placeholder="Internal notes — not shown on the public site"
                  style={{ ...inputStyle, height: "80px", resize: "vertical", fontFamily: "inherit" }}
                />
              </FieldRow>

              <FieldRow label={isNew ? "Slug (auto-generated preview)" : "Slug"}>
                <div style={{
                  width: "100%", border: "2px solid " + (!isNew && selectedPlayer.SlugOutdated ? "#e0a300" : "#eee"),
                  borderRadius: "6px", padding: "8px 10px", fontWeight: 700, fontSize: "13px",
                  background: "#fafafa", color: "#666", boxSizing: "border-box",
                  wordBreak: "break-all",
                }}>
                  {isNew ? (previewSlug || "—") : (selectedPlayer.Slug || "—")}
                </div>
                {/* Set when the admin picked "Keep Old Slug" on a Slug Would
                    Change prompt below — cleared automatically the next time
                    an edit brings the slug back in line, or the admin
                    updates it from here. */}
                {!isNew && selectedPlayer.SlugOutdated && (
                  <div style={{ fontSize: "11px", fontWeight: 700, color: "#8a6300", marginTop: "5px" }}>
                    ⚠ Outdated — no longer matches this player's current name/position/year.
                  </div>
                )}
              </FieldRow>
            </FieldGroup>

            {duplicateMatches && duplicateMatches.length > 0 ? (
              <div style={{ marginTop: "16px", border: "2px solid #c0392b", borderRadius: "8px", padding: "12px", background: "#fff3f0" }}>
                <div style={{ fontWeight: 900, fontSize: "12px", color: "#a52a1e", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                  ⚠ Possible Duplicate — {duplicateMatches.length} existing record{duplicateMatches.length !== 1 ? "s" : ""} named "{formState.First} {formState.Last}"
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginBottom: "12px" }}>
                  {duplicateMatches.map((m) => (
                    <div key={m._type + "-" + m.id} style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>
                      <span style={{ color: m._type === "recruit" ? "#8a6300" : "#666" }}>
                        {m._type === "recruit" ? "Recruit" : "Player"}
                      </span>
                      {" · "}
                      {m._type === "recruit"
                        ? (m.Position || "—") + " · " + (m.HighSchool || "—") + " · Class of " + (m.RecruitClass || "—")
                        : (m.Position || "—") + " · " + (m.School || "—") + " · " + (m.Eligible || "—")}
                      {m.Slug && (
                        <a
                          href={"/player/" + m.Slug} target="_blank" rel="noopener noreferrer"
                          style={{ marginLeft: "8px", color: BLUE, fontWeight: 900, textDecoration: "none" }}
                        >
                          View ↗
                        </a>
                      )}
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    onClick={() => setDuplicateMatches(null)}
                    style={{
                      flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd",
                      borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => handleSave(true)}
                    disabled={saving}
                    style={{
                      flex: 1, background: "#c0392b", color: "#fff", border: "2px solid #a52a1e",
                      borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer",
                      opacity: saving ? 0.6 : 1,
                    }}
                  >
                    {saving ? "Creating..." : "Yes, Create Anyway"}
                  </button>
                </div>
              </div>
            ) : slugCollision ? (
              <div style={{ marginTop: "16px", border: "2px solid #c0392b", borderRadius: "8px", padding: "12px", background: "#fff3f0" }}>
                <div style={{ fontWeight: 900, fontSize: "12px", color: "#a52a1e", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                  ⚠ Slug Already In Use
                </div>
                <div style={{ fontSize: "12px", fontWeight: 700, color: "#666", marginBottom: "12px" }}>
                  "{slugCollision.baseSlug}" is already taken — same name, position, and year as an existing player. {isNew ? "Creating" : "Saving"} this player will save it as "{slugCollision.uniqueSlug}" instead.
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    onClick={() => setSlugCollision(null)}
                    style={{
                      flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd",
                      borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => handleSave(true, slugCollision.uniqueSlug)}
                    disabled={saving}
                    style={{
                      flex: 1, background: "#c0392b", color: "#fff", border: "2px solid #a52a1e",
                      borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer",
                      opacity: saving ? 0.6 : 1,
                    }}
                  >
                    {saving ? "Saving..." : "Yes, Save As \"" + slugCollision.uniqueSlug + "\""}
                  </button>
                </div>
              </div>
            ) : slugChangePrompt ? (
              <div style={{ marginTop: "16px", border: "2px solid #e0a300", borderRadius: "8px", padding: "12px", background: "#fffaf0" }}>
                <div style={{ fontWeight: 900, fontSize: "12px", color: "#8a6300", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                  ⚠ Slug Would Change
                </div>
                <div style={{ fontSize: "12px", fontWeight: 700, color: "#666", marginBottom: "12px" }}>
                  These edits change the name, position, or year the slug is built from — it would go from "{slugChangePrompt.oldSlug}" to "{slugChangePrompt.newBase}". Update it now (old links/bookmarks to this page break), or keep the current slug and just flag it as outdated?
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    onClick={() => handleSave(false, null, true)}
                    disabled={saving}
                    style={{
                      flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd",
                      borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer",
                    }}
                  >
                    {saving ? "Saving..." : "Keep Old Slug"}
                  </button>
                  <button
                    onClick={() => handleSave(false, slugChangePrompt.newBase)}
                    disabled={saving}
                    style={{
                      flex: 1, background: "#e0a300", color: "#fff", border: "2px solid #a57a00",
                      borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer",
                      opacity: saving ? 0.6 : 1,
                    }}
                  >
                    {saving ? "Saving..." : "Update Slug"}
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => handleSave()}
                disabled={saving}
                style={{
                  width: "100%", marginTop: "16px",
                  background: BLUE, color: "#fff", border: "2px solid " + GOLD,
                  borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                  textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving ? "default" : "pointer",
                  opacity: saving ? 0.6 : 1,
                }}
              >
                {saving ? "Saving..." : isNew ? "Create Player" : "Save Changes"}
              </button>
            )}
            {saveMessage && (
              <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") || saveMessage.includes("required") || saveMessage.includes("already in use") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}

            {!isNew && (
              <div style={{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid #eee" }}>
                {confirmDelete ? (
                  <div style={{ border: "2px solid #c0392b", borderRadius: "8px", padding: "12px", background: "#fff3f0" }}>
                    <div style={{ fontWeight: 900, fontSize: "12px", color: "#a52a1e", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                      ⚠ Permanently delete {(selectedPlayer.First || "") + " " + (selectedPlayer.Last || "")}?
                    </div>
                    <div style={{ fontSize: "12px", fontWeight: 700, color: "#666", marginBottom: "12px" }}>
                      This removes the player record and their evaluations, and cannot be undone.
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        onClick={() => setConfirmDelete(false)}
                        disabled={removing}
                        style={{
                          flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd",
                          borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                          textTransform: "uppercase", letterSpacing: "0.04em", cursor: removing ? "default" : "pointer",
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleDelete}
                        disabled={removing}
                        style={{
                          flex: 1, background: "#c0392b", color: "#fff", border: "2px solid #a52a1e",
                          borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                          textTransform: "uppercase", letterSpacing: "0.04em", cursor: removing ? "default" : "pointer",
                          opacity: removing ? 0.6 : 1,
                        }}
                      >
                        {removing ? "Deleting..." : "Yes, Delete Permanently"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDelete(true)}
                    style={{
                      width: "100%", background: "#fff", color: "#c0392b", border: "2px solid #c0392b",
                      borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                    }}
                  >
                    Delete Player
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
      )}
    </div>
  );
}

// ── Historical draft picks — the `historical` collection (bulk-imported
// from a spreadsheet, ~6,600 rows spanning 2000-2025), read by TeamPage.js
// to fill out a school's pre-2026 draft history (its own query filters
// Year <= 2025 and dedupes by year+pick/year+name — sheet imports can carry
// duplicate rows). This had no admin UI of any kind before this tab — the
// only way to fix a row was editing Firestore directly. Deliberately a much
// simpler list+form than Players/Recruits above: these are flat draft-log
// entries (who/where/when/to which NFL team), not full scouting profiles —
// no evaluations, no grades, no groups. Given the volume, the list below is
// capped at RESULT_LIMIT rendered rows regardless of how many match a
// search/year filter, both for render performance and because scrolling
// through hundreds of exact-same-shape rows isn't how anyone would actually
// use this — narrowing the search is. ──
const RESULT_LIMIT = 200;

// Combine measurements — added to the historical collection after the
// initial import (1,873 of 6,643 rows have any of these so far; older
// classes are thinner). "40 Yard" is stored on the doc with a literal
// trailing space — "40 Yard " — an artifact of the source spreadsheet's own
// column header, confirmed consistent across every row that has it, so
// saves here write it back the same way rather than creating a second,
// competing key. formKey is this form's own state key (no stray spaces to
// fumble in JS); dataKey is the literal Firestore field name.
// min/max are generous plausibility bounds (a real value should never land
// outside these, not "typical" bounds) — used by historicalFlagsFor below
// to red-flag data that doesn't make sense, same idea as the "4.56 inch
// Hand Size" outliers found while washing the eighths-rounding bug (see
// scripts/fix-historical-combine-decimals.js's own comment) — those never
// got auto-corrected since there was nothing to deterministically fix them
// to, but they should still be visibly flagged for a human to look at.
// eighths: true marks the three measurements actually taken in eighths of
// an inch (Height/Arm Length/Hand Size) — Vertical/Broad aren't, they're
// whole or half inches, so they don't get that particular check.
// inputType distinguishes the three fields whose edit form uses a feet/
// inches/eighths (or inches/eighths) picker instead of a plain text box —
// see the Height/ArmLength/HandSize rendering below, and
// decomposeHeight/decomposeInches further down for the conversion math.
// Typing a raw decimal is exactly how the .375 -> .38 rounding bug (see
// scripts/fix-historical-combine-decimals.js) happened in the first place;
// picking whole numbers from a dropdown can't produce that class of error.
const HISTORICAL_PHYSICAL_FIELDS = [
  { formKey: "Height", dataKey: "Height", label: "Height", min: 60, max: 90, eighths: true, inputType: "height" },
  { formKey: "Weight", dataKey: "Weight", label: "Weight", min: 140, max: 400, inputType: "text" },
  { formKey: "ArmLength", dataKey: "Arm Length", label: "Arm Length", min: 26, max: 38, eighths: true, inputType: "inches" },
  { formKey: "HandSize", dataKey: "Hand Size", label: "Hand Size", min: 7.5, max: 11.5, eighths: true, inputType: "inches" },
];
const HISTORICAL_ATHLETIC_FIELDS = [
  { formKey: "FortyYard", dataKey: "40 Yard ", label: "40 Yard", min: 4.0, max: 6.0, inputType: "text" },
  { formKey: "Vertical", dataKey: "Vertical", label: "Vertical", min: 18, max: 48, inputType: "text" },
  // Broad Jump is stored the same way Height always has been — total
  // inches on the doc (unchanged, no data migration needed) — just entered
  // and displayed as feet'inches ("9'10"") instead of a bare number, same
  // idea as decomposeHeight/recomposeHeight but without the eighths
  // dimension (broad jump is measured to the nearest whole inch, not 1/8").
  { formKey: "Broad", dataKey: "Broad", label: "Broad Jump", min: 80, max: 140, inputType: "broad" },
  { formKey: "Bench", dataKey: "Bench", label: "Bench", min: 0, max: 50, inputType: "text" },
  { formKey: "ThreeCone", dataKey: "3-Cone", label: "3-Cone", min: 6.0, max: 9.0, inputType: "text" },
  { formKey: "Shuttle", dataKey: "Shuttle", label: "Shuttle", min: 3.7, max: 5.5, inputType: "text" },
];
const HISTORICAL_COMBINE_FIELDS = [...HISTORICAL_PHYSICAL_FIELDS, ...HISTORICAL_ATHLETIC_FIELDS];

const EIGHTHS_GRID = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875];
const EIGHTHS_TOLERANCE = 0.006;

// ── Fraction display/entry for Height/Arm Length/Hand Size. Storage is
// unchanged — still a plain decimal-inches string on the doc (e.g.
// "74.375") — this is purely a friendlier way to arrive at that same
// string than typing it by hand, plus a display formatter for showing it
// back as "6'2 3/8"" / "9 3/8"" once entered. eighths is always rounded to
// the nearest 1/8 on the way in (nearestDiff can be nonzero for one of the
// still-unwashed non-eighths outliers — see historicalFlagsFor — which is
// fine, this only runs when the admin actually opens that field to edit
// it, not as a silent background rewrite).
const EIGHTHS_FRACTION_LABEL = { 0: "", 1: "1/8", 2: "1/4", 3: "3/8", 4: "1/2", 5: "5/8", 6: "3/4", 7: "7/8" };

function decomposeHeight(decimalStr) {
  const num = parseFloat(decimalStr);
  if (isNaN(num)) return { feet: "", inches: "", eighths: 0 };
  const totalWhole = Math.floor(num);
  let eighths = Math.round((num - totalWhole) * 8);
  let wholeAdj = totalWhole;
  if (eighths === 8) { eighths = 0; wholeAdj += 1; }
  return { feet: Math.floor(wholeAdj / 12), inches: wholeAdj % 12, eighths };
}
function recomposeHeight({ feet, inches, eighths }) {
  const feetBlank = feet === "" || feet == null;
  const inchesBlank = inches === "" || inches == null;
  // Only stay blank if *neither* has been touched yet — requiring both
  // before writing anything meant picking just Feet on a blank cell wrote
  // nothing, so the select reverted to blank on the next render (the bug
  // this fixes: it looked like the click didn't register). Once either is
  // picked, the other defaults to 0 rather than blocking the write.
  if (feetBlank && inchesBlank) return "";
  const f = feetBlank ? 0 : Number(feet);
  const i = inchesBlank ? 0 : Number(inches);
  return (f * 12 + i + Number(eighths || 0) / 8).toString();
}
function formatHeightDisplay(decimalStr) {
  const { feet, inches, eighths } = decomposeHeight(decimalStr);
  if (feet === "") return "";
  const frac = EIGHTHS_FRACTION_LABEL[eighths];
  return `${feet}'${inches}${frac ? " " + frac : ""}"`;
}

function decomposeInches(decimalStr) {
  const num = parseFloat(decimalStr);
  if (isNaN(num)) return { whole: "", eighths: 0 };
  const whole = Math.floor(num);
  let eighths = Math.round((num - whole) * 8);
  let wholeAdj = whole;
  if (eighths === 8) { eighths = 0; wholeAdj += 1; }
  return { whole: wholeAdj, eighths };
}
function recomposeInches({ whole, eighths }) {
  if (whole === "" || whole == null) return "";
  return (Number(whole) + Number(eighths || 0) / 8).toString();
}
function formatInchesDisplay(decimalStr) {
  const { whole, eighths } = decomposeInches(decimalStr);
  if (whole === "") return "";
  const frac = EIGHTHS_FRACTION_LABEL[eighths];
  return `${whole}${frac ? " " + frac : ""}"`;
}

// Broad Jump — feet + whole inches, no eighths (measured to the nearest
// inch, not 1/8"). Same feet/inches persistence fix as recomposeHeight:
// stays blank only if *neither* part has been touched yet, so picking just
// Feet on a blank cell commits instead of reverting on the next render.
function decomposeFeetInches(decimalStr) {
  const num = parseFloat(decimalStr);
  if (isNaN(num)) return { feet: "", inches: "" };
  const totalWhole = Math.round(num);
  return { feet: Math.floor(totalWhole / 12), inches: totalWhole % 12 };
}
function recomposeFeetInches({ feet, inches }) {
  const feetBlank = feet === "" || feet == null;
  const inchesBlank = inches === "" || inches == null;
  if (feetBlank && inchesBlank) return "";
  const f = feetBlank ? 0 : Number(feet);
  const i = inchesBlank ? 0 : Number(inches);
  return (f * 12 + i).toString();
}
function formatFeetInchesDisplay(decimalStr) {
  const { feet, inches } = decomposeFeetInches(decimalStr);
  if (feet === "") return "";
  return `${feet}'${inches}"`;
}

// Flags for one historical record — a value that's unparseable, malformed
// (e.g. a stray second decimal point), outside a plausible range for that
// measurement, or (for Height/Arm Length/Hand Size specifically) not on the
// eighths grid at all. Returns [] for a clean record. Used both for the
// list's own per-row ⚠ badge and the edit form's per-field highlighting.
function historicalFlagsFor(record) {
  const flags = [];
  HISTORICAL_COMBINE_FIELDS.forEach(({ dataKey, label, min, max, eighths }) => {
    const raw = record[dataKey];
    if (raw == null || raw === "") return;
    const str = String(raw).trim();
    if (!/^-?\d+(\.\d+)?$/.test(str)) {
      flags.push({ dataKey, label, message: `${label}: "${raw}" isn't a valid number` });
      return;
    }
    const num = parseFloat(str);
    if (num < min || num > max) {
      flags.push({ dataKey, label, message: `${label}: ${raw} is outside a plausible range (${min}-${max})` });
    }
    if (eighths) {
      const whole = Math.floor(num);
      const dec = num - whole;
      const nearest = EIGHTHS_GRID.reduce((best, e) => (Math.abs(dec - e) < Math.abs(dec - best) ? e : best), 0);
      if (Math.abs(dec - nearest) > EIGHTHS_TOLERANCE) {
        flags.push({ dataKey, label, message: `${label}: ${raw} isn't measured in eighths of an inch` });
      }
    }
  });
  return flags;
}

function HistoricalSection() {
  const [records, setRecords] = useState([]);
  const [view, setView] = useState("records"); // "records" | "stats"
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedYears, setSelectedYears] = useState([]);
  const [selected, setSelected] = useState(null); // { id, isNew } | full record
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [removing, setRemoving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [highSchoolOptions, setHighSchoolOptions] = useState([]);
  // Retro Grade — a round grade + Strengths/Weaknesses added after the
  // fact by the admin (these old picks were never actually evaluated at
  // the time), same idea and same trait source as Recruits' own Scouting
  // Grades section. Expanded by default — unlike Recruits' version, this
  // is the actual point of working through the Historical tab (retro-
  // grading old picks), not an occasional extra.
  const [gradesExpanded, setGradesExpanded] = useState(true);
  // { "Position Specific": [...], "Generic": [...] } for whichever record
  // is currently selected — refetched on Position change, same source
  // (traits/{Position} + traits/Generic) as every other Strengths/
  // Weaknesses picker in this app.
  const [traitGroups, setTraitGroups] = useState({});

  useEffect(() => {
    const fetchRecords = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, "historical"));
        setRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch (e) {
        console.error("Admin historical fetch error:", e);
        setRecords([]);
      } finally {
        setLoading(false);
      }
    };
    fetchRecords();
  }, []);

  // Same shared, lazily-seeded highSchools collection RecruitsSection and
  // PlayerDataSection read/write — an old draft pick's high school (when
  // known) becomes an autocomplete suggestion for every section after this.
  useEffect(() => {
    const fetchHighSchools = async () => {
      try {
        const data = (await loadHighSchools())
          .filter((h) => h.Name)
          .sort((a, b) => a.Name.localeCompare(b.Name));
        setHighSchoolOptions(data);
      } catch (e) {
        console.error("Admin high schools fetch error:", e);
        setHighSchoolOptions([]);
      }
    };
    fetchHighSchools();
  }, []);

  useEffect(() => {
    const position = formState?.Position;
    if (!position) { setTraitGroups({}); return; }
    const fetchTraits = async () => {
      try {
        const [posSnap, genSnap] = await Promise.all([
          getDoc(doc(db, "traits", position)),
          getDoc(doc(db, "traits", "Generic")),
        ]);
        const g = {};
        if (posSnap.exists()) g["Position Specific"] = (posSnap.data().traits || []).sort();
        // Kickers/punters skip the Generic pool — see PlayerProfile.js.
        if (genSnap.exists() && position !== "K" && position !== "P") g["Generic"] = (genSnap.data().traits || []).sort();
        setTraitGroups(g);
      } catch (e) {
        console.error("Admin historical traits fetch error:", e);
        setTraitGroups({});
      }
    };
    fetchTraits();
  }, [formState?.Position]);

  // Mirrors RecruitsSection's own handleToggleTrait: a trait can't sit in
  // both Strengths and Weaknesses at once, and each list caps at 5.
  const handleToggleTrait = (trait, kind) => {
    const otherKind = kind === "Strengths" ? "Weaknesses" : "Strengths";
    setFormState((prev) => {
      const current = prev[kind] || [];
      const other = prev[otherKind] || [];
      if (other.includes(trait)) return prev;
      if (current.includes(trait)) return { ...prev, [kind]: current.filter((t) => t !== trait) };
      if (current.length >= 5) return prev;
      return { ...prev, [kind]: [...current, trait] };
    });
  };

  // feet/inches/eighths picker for Height — see decomposeHeight/
  // recomposeHeight (module scope) for the actual conversion.
  const setHeightPart = (part, value) => {
    setFormState((p) => {
      const cur = decomposeHeight(p.Height);
      const next = { ...cur, [part]: value === "" ? "" : Number(value) };
      return { ...p, Height: recomposeHeight(next) };
    });
  };
  // inches/eighths picker for Arm Length/Hand Size — formKey-parameterized
  // since both fields use the exact same picker shape.
  const setInchesPart = (formKey, part, value) => {
    setFormState((p) => {
      const cur = decomposeInches(p[formKey]);
      const next = { ...cur, [part]: value === "" ? "" : Number(value) };
      return { ...p, [formKey]: recomposeInches(next) };
    });
  };
  // feet/inches picker for Broad Jump — same shape as setHeightPart, no
  // eighths dimension.
  const setBroadPart = (part, value) => {
    setFormState((p) => {
      const cur = decomposeFeetInches(p.Broad);
      const next = { ...cur, [part]: value === "" ? "" : Number(value) };
      return { ...p, Broad: recomposeFeetInches(next) };
    });
  };

  const years = useMemo(
    () => Array.from(new Set(records.map((r) => r.Year).filter(Boolean))).sort((a, b) => Number(b) - Number(a)),
    [records]
  );
  const positions = useMemo(
    () => Array.from(new Set(records.map((r) => r.Position).filter(Boolean))).sort(),
    [records]
  );
  const rounds = useMemo(
    () => Array.from(new Set(records.map((r) => r.Round).filter(Boolean))).sort((a, b) => Number(a) - Number(b)),
    [records]
  );

  const highSchoolNames = useMemo(() => highSchoolOptions.map((h) => h.Name), [highSchoolOptions]);
  const highSchoolLabel = (name) => {
    const match = highSchoolOptions.find((h) => h.Name === name);
    if (!match) return name;
    // City only ever comes from the highSchools doc itself (set via
    // Branding > Teams > High School > Schools), never from this lazy-seed
    // path, so this is the one place it can show up at all.
    const cityState = [match.City, match.State ? (STATE_ABBR[match.State] || match.State) : ""].filter(Boolean).join(", ");
    return cityState ? `${name} (${cityState})` : name;
  };
  // Mirrors RecruitsSection/PlayerDataSection's own handleHighSchoolChange.
  const handleHighSchoolChange = (name) => {
    setFormState((prev) => {
      const match = highSchoolOptions.find((h) => h.Name.toLowerCase() === name.trim().toLowerCase());
      return { ...prev, HighSchool: name, State: match ? match.State || prev.State : prev.State };
    });
  };

  // Flags computed once per record here (not inline per-row on every
  // render) — historicalFlagsFor is a handful of regex/range checks across
  // 10 fields, cheap alone but not free times 6,643 rows on every keystroke
  // in the search box.
  const flagsById = useMemo(() => {
    const map = {};
    records.forEach((r) => { map[r.id] = historicalFlagsFor(r); });
    return map;
  }, [records]);

  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [selectedPositions, setSelectedPositions] = useState([]);
  const [selectedRounds, setSelectedRounds] = useState([]);
  // "" = all, "added" = at least one Strength, "missing" = none yet.
  const [strengthsFilter, setStrengthsFilter] = useState("");
  // "" = all, "yes" = Extended, "no" = not, "double" = Double Extended.
  const [extendedFilter, setExtendedFilter] = useState("");

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records
      .filter((r) => selectedYears.length === 0 || selectedYears.includes(r.Year))
      .filter((r) => selectedPositions.length === 0 || selectedPositions.includes(r.Position))
      .filter((r) => selectedRounds.length === 0 || selectedRounds.includes(r.Round))
      .filter((r) => {
        if (!strengthsFilter) return true;
        const has = (r.Strengths || []).length > 0;
        return strengthsFilter === "added" ? has : !has;
      })
      .filter((r) => {
        if (!extendedFilter) return true;
        if (extendedFilter === "double") return r.DoubleExtended === true;
        if (extendedFilter === "select") return r.SelectOnly === true;
        return (extendedFilter === "yes") === (r.Extended === true);
      })
      .filter((r) => !flaggedOnly || (flagsById[r.id]?.length > 0))
      .filter((r) => {
        if (!q) return true;
        return (r.Player || "").toLowerCase().includes(q)
          || (r.School || "").toLowerCase().includes(q)
          || (r["NFL Team"] || "").toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const yearDiff = (Number(b.Year) || 0) - (Number(a.Year) || 0);
        if (yearDiff !== 0) return yearDiff;
        return (Number(a.Pick) || 9999) - (Number(b.Pick) || 9999);
      });
  }, [records, searchQuery, selectedYears, selectedPositions, selectedRounds, strengthsFilter, extendedFilter, flaggedOnly, flagsById]);

  // Selecting a specific draft class should show that *entire* class, not
  // a truncated slice of it — the RESULT_LIMIT cap only makes sense as a
  // render-performance guard for an open-ended browse/search across all
  // 6,643 records. A single class tops out around 260 picks either way,
  // trivially renderable in full.
  const shown = selectedYears.length > 0 ? filtered : filtered.slice(0, RESULT_LIMIT);
  const isNew = selected?.isNew;

  const selectRecord = (r) => {
    setSelected(r);
    const combine = {};
    HISTORICAL_COMBINE_FIELDS.forEach(({ formKey, dataKey }) => { combine[formKey] = r[dataKey] || ""; });
    // Falls back to splitting the legacy Player string on the fly for any
    // record scripts/split-historical-names.js hasn't reached yet — First
    // is the first word, Last is everything else (see that script's own
    // comment for why this simple a rule, and for "T. J."-style names).
    const legacySplit = !r.First && r.Player ? (() => {
      const parts = r.Player.trim().split(/\s+/);
      return { first: parts[0] || "", last: parts.slice(1).join(" ") };
    })() : null;
    setFormState({
      First: r.First || legacySplit?.first || "", Last: r.Last || legacySplit?.last || "",
      HighSchool: r.HighSchool || "", State: r.State || "",
      School: r.School || "", Position: r.Position || "",
      Year: r.Year || "", Round: r.Round || "", Pick: r.Pick || "", NFLTeam: r["NFL Team"] || "",
      RoundGrade: r.RoundGrade || "", Strengths: r.Strengths || [], Weaknesses: r.Weaknesses || [],
      ...combine,
    });
    setSaveMessage("");
    setConfirmDelete(false);
    setGradesExpanded(true);
  };

  const startNew = () => {
    setSelected({ isNew: true });
    const combine = {};
    HISTORICAL_COMBINE_FIELDS.forEach(({ formKey }) => { combine[formKey] = ""; });
    setFormState({
      First: "", Last: "", HighSchool: "", State: "", School: "", Position: "", Year: selectedYears.length === 1 ? selectedYears[0] : "", Round: "", Pick: "", NFLTeam: "",
      RoundGrade: "", Strengths: [], Weaknesses: [],
      ...combine,
    });
    setSaveMessage("");
    setConfirmDelete(false);
    setGradesExpanded(true);
  };

  // Extended (historical/{id}.Extended) — eligible as a comp in the 5
  // classes past the We-Draft Recommended 10-class window. DoubleExtended —
  // eligible from any class before those 15, but only for a round 1-2
  // prospect (see recommendedCompWindow in utils/historicalStats.js).
  // Toggled straight from the list, not the edit panel, so a class can be
  // swept quickly; handleSave's updateDoc never touches either. Takes
  // effect on the public page after the next comp snapshot rebuild.
  const [savingExtendedId, setSavingExtendedId] = useState(null);
  const handleToggleExtended = async (r, field) => {
    const next = r[field] !== true;
    setSavingExtendedId(r.id);
    try {
      await updateDoc(doc(db, "historical", r.id), { [field]: next });
      setRecords((prev) => prev.map((x) => (x.id === r.id ? { ...x, [field]: next } : x)));
    } catch (e) {
      console.error("Admin historical Extended toggle error:", e);
      alert("Failed to update — check console.");
    } finally {
      setSavingExtendedId(null);
    }
  };

  const handleSave = async () => {
    if (!formState.First.trim() || !formState.School.trim() || !formState.Year.trim()) {
      setSaveMessage("Failed: First name, School, and Year are required.");
      return;
    }
    setSaving(true);
    setSaveMessage("");
    try {
      // Seeds the shared highSchools collection the first time this exact
      // name (case-insensitive) is entered — same lazy find-or-create as
      // RecruitsSection/PlayerDataSection. Matched on Name AND State
      // together (see PlayerDataSection's own seedHighSchoolIfNew for why —
      // two schools can share a name in different states).
      const hsName = (formState.HighSchool || "").trim();
      const hsState = (formState.State || "").trim();
      const hsExists = highSchoolOptions.some((h) =>
        h.Name.toLowerCase() === hsName.toLowerCase() && (h.State || "").trim().toLowerCase() === hsState.toLowerCase()
      );
      if (hsName && !hsExists) {
        const newHighSchool = { Name: hsName, State: hsState, createdAt: serverTimestamp() };
        const hsRef = await addDoc(collection(db, "highSchools"), newHighSchool);
        cacheHighSchool({ id: hsRef.id, Name: hsName, State: hsState });
        setHighSchoolOptions((prev) => [...prev, newHighSchool].sort((a, b) => a.Name.localeCompare(b.Name)));
      }

      const payload = {
        First: formState.First.trim(),
        Last: formState.Last.trim(),
        // Player stays in sync, auto-derived from First/Last on every
        // save — kept (not dropped) because TeamPage.js's own historical-
        // picks row still reads Player directly, not First/Last.
        Player: `${formState.First.trim()} ${formState.Last.trim()}`.trim(),
        HighSchool: (formState.HighSchool || "").trim(),
        State: formState.State || "",
        School: formState.School.trim(),
        Position: formState.Position.trim(),
        Year: formState.Year.trim(),
        Round: formState.Round.trim(),
        Pick: formState.Pick.trim(),
        "NFL Team": formState.NFLTeam.trim(),
        RoundGrade: formState.RoundGrade || "",
        Strengths: formState.Strengths || [],
        Weaknesses: formState.Weaknesses || [],
        updatedAt: serverTimestamp(),
      };
      // Combine fields. A blank one on a brand-new doc is simply omitted —
      // nothing to clear yet. On an *existing* doc, though, omitting the
      // key isn't the same as clearing it (updateDoc only touches fields
      // present in the payload) — same distinction CFBScheduleSection's
      // own Time/Channel/score handling makes, so blanking a combine
      // number out here has to explicitly deleteField() it, or it'd just
      // keep showing the old value forever. dataKey (not formKey) is the
      // literal Firestore field name — see HISTORICAL_COMBINE_FIELDS's own
      // comment for the "40 Yard " trailing-space quirk this preserves.
      HISTORICAL_COMBINE_FIELDS.forEach(({ formKey, dataKey }) => {
        const v = (formState[formKey] || "").trim();
        if (v) payload[dataKey] = v;
        else if (!isNew) payload[dataKey] = deleteField();
      });
      if (isNew) {
        const newRef = await addDoc(collection(db, "historical"), payload);
        const newRecord = { id: newRef.id, ...payload };
        setRecords((prev) => [...prev, newRecord]);
        setSelected(newRecord);
        setSaveMessage("Record created.");
      } else {
        await updateDoc(doc(db, "historical", selected.id), payload);
        setRecords((prev) => prev.map((r) => {
          if (r.id !== selected.id) return r;
          // deleteField() sentinels aren't real values — mirror the
          // deletion in local state instead of spreading the sentinel in.
          const merged = { ...r, ...payload };
          HISTORICAL_COMBINE_FIELDS.forEach(({ dataKey }) => {
            if (payload[dataKey] && typeof payload[dataKey] === "object") delete merged[dataKey];
          });
          return merged;
        }));
        setSaveMessage("Saved.");
      }
    } catch (e) {
      console.error("Historical save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selected || isNew) return;
    setRemoving(true);
    try {
      await deleteDoc(doc(db, "historical", selected.id));
      setRecords((prev) => prev.filter((r) => r.id !== selected.id));
      setSelected(null);
      setFormState(null);
    } catch (e) {
      console.error("Historical delete error:", e);
      setSaveMessage("Failed to delete — check console.");
    } finally {
      setRemoving(false);
      setConfirmDelete(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading" size={28} minHeight="100px" />;

  // Live off the current form input, not selected's original saved
  // value — a field's flag clears the instant an edit actually fixes it,
  // rather than waiting on a save+refetch round trip.
  const formRecord = {};
  if (formState) HISTORICAL_COMBINE_FIELDS.forEach(({ formKey, dataKey }) => { formRecord[dataKey] = formState[formKey]; });
  const liveFlags = formState ? historicalFlagsFor(formRecord) : [];
  const liveFlaggedKeys = new Set(liveFlags.map((f) => f.dataKey));

  // Records (the list+form below) vs. Stats (position distributions over
  // these same already-loaded records — no second fetch).
  const viewTabs = (
    <div style={{ display: "flex", gap: "6px", marginBottom: "12px", alignItems: "center", flexWrap: "wrap" }}>
      {[{ key: "records", label: "Records" }, { key: "stats", label: "Stats" }].map((t) => (
        <button
          key={t.key}
          onClick={() => setView(t.key)}
          style={{
            padding: "5px 14px", fontWeight: 900, fontSize: "11px",
            textTransform: "uppercase", letterSpacing: "0.05em",
            border: "2px solid " + GOLD, borderRadius: "6px", cursor: "pointer",
            background: view === t.key ? GOLD : "#fff",
            color: view === t.key ? "#fff" : GOLD,
          }}
        >
          {t.label}
        </button>
      ))}
      <CompSnapshotRebuild records={records} />
    </div>
  );

  if (view === "stats") return <>{viewTabs}<HistoricalStatsView records={records} /></>;

  return (
    <>
    {viewTabs}
    <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Historical Draft Picks
          </div>
          <div style={{ color: "rgba(255,255,255,0.6)", fontSize: "11px", fontWeight: 700 }}>
            {records.length.toLocaleString()} total
          </div>
          <button
            onClick={startNew}
            style={{
              marginLeft: "auto", background: GOLD, color: "#fff", border: "none",
              borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
            }}
          >
            + New
          </button>
        </div>
        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee", display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search player, school, or NFL team..."
            style={{ ...inputStyle, flex: 1, minWidth: "160px" }}
          />
          <select value={strengthsFilter} onChange={(e) => setStrengthsFilter(e.target.value)} style={{ ...inputStyle, width: "150px" }}>
            <option value="">All Strengths</option>
            <option value="added">Strengths added</option>
            <option value="missing">No strengths yet</option>
          </select>
          <select value={extendedFilter} onChange={(e) => setExtendedFilter(e.target.value)} style={{ ...inputStyle, width: "130px" }}>
            <option value="">All Extended</option>
            <option value="yes">Extended</option>
            <option value="no">Not extended</option>
            <option value="double">Double extended</option>
            <option value="select">Select only</option>
          </select>
          {/* Combine data doesn't make sense for every field (see
              historicalFlagsFor) — flagged, not auto-corrected, since a
              human needs to decide the true value. This is the only way to
              actually find them across 6,643 rows rather than stumbling
              into one by chance. */}
          <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 800, color: "#c0392b", cursor: "pointer", flexShrink: 0 }}>
            <input type="checkbox" checked={flaggedOnly} onChange={(e) => setFlaggedOnly(e.target.checked)} />
            🚩 Flagged only
          </label>
          <div style={{ width: "100%", display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
            <DropdownChecklist title="Year" options={years} selected={selectedYears} setSelected={setSelectedYears} />
            <DropdownChecklist title="Position" options={positions} selected={selectedPositions} setSelected={setSelectedPositions} />
            <DropdownChecklist title="Round" options={rounds} selected={selectedRounds} setSelected={setSelectedRounds} />
          </div>
        </div>

        {shown.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            No records match.
          </div>
        ) : (
          <div style={{ maxHeight: "700px", overflowY: "auto" }}>
            {shown.map((r) => {
              const isSelected = selected?.id === r.id;
              const flagged = flagsById[r.id]?.length > 0;
              return (
                <div
                  key={r.id}
                  onClick={() => selectRecord(r)}
                  style={{
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : flagged ? "4px solid #c0392b" : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                      {flagged && <span title="Data looks off — see the edit panel for details" style={{ flexShrink: 0, fontSize: "12px" }}>🚩</span>}
                      <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{(r.First || r.Last) ? `${r.First || ""} ${r.Last || ""}`.trim() : (r.Player || "(no name)")}</div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexShrink: 0 }}>
                      <span style={{ fontSize: "11px", fontWeight: 700, color: "#999" }}>
                        {r.Year}{r.Round ? ` · Rd ${r.Round}` : ""}{r.Pick ? `, Pick ${r.Pick}` : ""}
                      </span>
                      {[
                        { field: "Extended", label: "Ext", title: "Extended — eligible as a comp in the 5 classes past the recommended 10-class window" },
                        { field: "DoubleExtended", label: "2x", title: "Double Extended — eligible as a comp from any class before the 15-class window, for round 1-2 prospects only" },
                        { field: "SelectOnly", label: "Sel", title: "Select only — never a model comp; graded only so it can be picked as a We-Draft.com Select" },
                      ].map(({ field, label, title }) => (
                        <label
                          key={field}
                          onClick={(e) => e.stopPropagation()}
                          title={title}
                          style={{ display: "flex", alignItems: "center", gap: "3px", fontSize: "10px", fontWeight: 900, color: r[field] ? GOLD : "#bbb", cursor: "pointer", textTransform: "uppercase" }}
                        >
                          <input
                            type="checkbox"
                            checked={r[field] === true}
                            disabled={savingExtendedId === r.id}
                            onChange={() => handleToggleExtended(r, field)}
                            style={{ accentColor: GOLD, margin: 0 }}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "2px" }}>
                    {r.School || "—"}{r.Position ? ` · ${r.Position}` : ""}{r["NFL Team"] ? ` → ${r["NFL Team"]}` : ""}
                    {(r.Strengths || []).length > 0 && <span style={{ color: "#2e7d32" }}> · Strengths added</span>}
                  </div>
                </div>
              );
            })}
            {selectedYears.length === 0 && filtered.length > RESULT_LIMIT && (
              <div style={{ padding: "12px", textAlign: "center", color: "#999", fontSize: "11px", fontStyle: "italic" }}>
                Showing first {RESULT_LIMIT} of {filtered.length.toLocaleString()} matches — refine your search or pick a year to see the rest.
              </div>
            )}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {isNew ? "New Record" : selected ? "Edit Record" : "Select a Record"}
          </div>
        </div>

        {!selected || !formState ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a record from the list to edit it, or "+ New" to add one.
          </div>
        ) : (
          <div style={{ padding: "16px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>First</div>
                <input value={formState.First} onChange={(e) => setFormState((p) => ({ ...p, First: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Last</div>
                <input value={formState.Last} onChange={(e) => setFormState((p) => ({ ...p, Last: e.target.value }))} style={inputStyle} />
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>High School</div>
                <SchoolCombobox
                  value={formState.HighSchool}
                  onChange={handleHighSchoolChange}
                  options={highSchoolNames}
                  getLabel={highSchoolLabel}
                />
                <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                  Type to search saved high schools — picking one fills in State too. A new name is saved automatically the first time you save this record.
                </div>
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>HS State</div>
                <select value={formState.State} onChange={(e) => setFormState((p) => ({ ...p, State: e.target.value }))} style={inputStyle}>
                  <option value="">—</option>
                  {US_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>School</div>
                <input value={formState.School} onChange={(e) => setFormState((p) => ({ ...p, School: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Position</div>
                <input value={formState.Position} onChange={(e) => setFormState((p) => ({ ...p, Position: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Year</div>
                <input value={formState.Year} onChange={(e) => setFormState((p) => ({ ...p, Year: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Round</div>
                <input value={formState.Round} onChange={(e) => setFormState((p) => ({ ...p, Round: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Pick</div>
                <input value={formState.Pick} onChange={(e) => setFormState((p) => ({ ...p, Pick: e.target.value }))} style={inputStyle} />
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>NFL Team</div>
                <input value={formState.NFLTeam} onChange={(e) => setFormState((p) => ({ ...p, NFLTeam: e.target.value }))} style={inputStyle} />
              </div>
            </div>

            {/* Combine — physical/athletic measurements, added to this
                collection after the initial import (see
                HISTORICAL_COMBINE_FIELDS's own comment). Blank on most
                older classes; that's expected, not an error. Flags recompute
                live off the current form input (not the original saved
                value), via liveFlaggedKeys below, so a field's border
                clears the moment a fix actually resolves it. */}
            <div style={{ fontSize: "10px", fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.08em", marginTop: "14px", marginBottom: "8px" }}>
              Physical
            </div>
            {/* Single column, not the usual 1fr 1fr grid — Height/Arm
                Length/Hand Size each need room for 2-3 selects side by
                side, so a 2-column grid would leave an awkward gap next to
                Weight (the one field that doesn't need the extra width). */}
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "14px" }}>
              {HISTORICAL_PHYSICAL_FIELDS.map(({ formKey, dataKey, label, inputType }) => {
                const flagged = liveFlaggedKeys.has(dataKey);
                const selectStyle = { ...inputStyle, flex: 1, ...(flagged ? { border: "2px solid #c0392b" } : {}) };

                let control;
                if (inputType === "height") {
                  const { feet, inches, eighths } = decomposeHeight(formState.Height);
                  control = (
                    <div style={{ display: "flex", gap: "6px" }}>
                      <select value={feet} onChange={(e) => setHeightPart("feet", e.target.value)} style={selectStyle}>
                        <option value="">Ft</option>
                        {[4, 5, 6, 7].map((f) => <option key={f} value={f}>{f}'</option>)}
                      </select>
                      <select value={inches} onChange={(e) => setHeightPart("inches", e.target.value)} style={selectStyle}>
                        <option value="">In</option>
                        {Array.from({ length: 12 }, (_, i) => i).map((i) => <option key={i} value={i}>{i}"</option>)}
                      </select>
                      <select value={eighths} onChange={(e) => setHeightPart("eighths", e.target.value)} style={selectStyle}>
                        {[0, 1, 2, 3, 4, 5, 6, 7].map((e2) => <option key={e2} value={e2}>{EIGHTHS_FRACTION_LABEL[e2] || "0"}</option>)}
                      </select>
                    </div>
                  );
                } else if (inputType === "inches") {
                  const { whole, eighths } = decomposeInches(formState[formKey]);
                  // Arm Length runs longer than Hand Size — a shared 6-40"
                  // range covers both without needing a third range config.
                  control = (
                    <div style={{ display: "flex", gap: "6px" }}>
                      <select value={whole} onChange={(e) => setInchesPart(formKey, "whole", e.target.value)} style={selectStyle}>
                        <option value="">In</option>
                        {Array.from({ length: 35 }, (_, i) => i + 6).map((i) => <option key={i} value={i}>{i}"</option>)}
                      </select>
                      <select value={eighths} onChange={(e) => setInchesPart(formKey, "eighths", e.target.value)} style={selectStyle}>
                        {[0, 1, 2, 3, 4, 5, 6, 7].map((e2) => <option key={e2} value={e2}>{EIGHTHS_FRACTION_LABEL[e2] || "0"}</option>)}
                      </select>
                    </div>
                  );
                } else {
                  control = (
                    <input
                      value={formState[formKey]}
                      onChange={(e) => setFormState((p) => ({ ...p, [formKey]: e.target.value }))}
                      style={flagged ? { ...inputStyle, border: "2px solid #c0392b" } : inputStyle}
                    />
                  );
                }

                const display = inputType === "height" ? formatHeightDisplay(formState.Height)
                  : inputType === "inches" ? formatInchesDisplay(formState[formKey])
                  : "";

                return (
                  <div key={formKey}>
                    <div style={{ fontSize: "10px", fontWeight: 900, color: flagged ? "#c0392b" : "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>
                      {flagged && "🚩 "}{label}
                      {display && <span style={{ color: "#999", fontWeight: 700, textTransform: "none", letterSpacing: "normal" }}> ({display})</span>}
                    </div>
                    {control}
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize: "10px", fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "8px" }}>
              Athletic
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
              {HISTORICAL_ATHLETIC_FIELDS.map(({ formKey, dataKey, label, inputType }) => {
                const flagged = liveFlaggedKeys.has(dataKey);

                if (inputType === "broad") {
                  const { feet, inches } = decomposeFeetInches(formState.Broad);
                  const display = formatFeetInchesDisplay(formState.Broad);
                  const selectStyle = { ...inputStyle, flex: 1, ...(flagged ? { border: "2px solid #c0392b" } : {}) };
                  return (
                    <div key={formKey} style={{ gridColumn: "1 / -1" }}>
                      <div style={{ fontSize: "10px", fontWeight: 900, color: flagged ? "#c0392b" : "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>
                        {flagged && "🚩 "}{label}
                        {display && <span style={{ color: "#999", fontWeight: 700, textTransform: "none", letterSpacing: "normal" }}> ({display})</span>}
                      </div>
                      <div style={{ display: "flex", gap: "6px" }}>
                        <select value={feet} onChange={(e) => setBroadPart("feet", e.target.value)} style={selectStyle}>
                          <option value="">Ft</option>
                          {Array.from({ length: 8 }, (_, i) => i + 6).map((f) => <option key={f} value={f}>{f}'</option>)}
                        </select>
                        <select value={inches} onChange={(e) => setBroadPart("inches", e.target.value)} style={selectStyle}>
                          <option value="">In</option>
                          {Array.from({ length: 12 }, (_, i) => i).map((i) => <option key={i} value={i}>{i}"</option>)}
                        </select>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={formKey}>
                    <div style={{ fontSize: "10px", fontWeight: 900, color: flagged ? "#c0392b" : "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>
                      {flagged && "🚩 "}{label}
                    </div>
                    <input
                      value={formState[formKey]}
                      onChange={(e) => setFormState((p) => ({ ...p, [formKey]: e.target.value }))}
                      style={flagged ? { ...inputStyle, border: "2px solid #c0392b" } : inputStyle}
                    />
                  </div>
                );
              })}
            </div>

            {/* Retro Grade — these old picks were never actually evaluated
                at the time, so this is entirely admin-entered after the
                fact: a round grade (same scale as a real player's community
                grade — gradeLabels, defined at module scope) plus
                Strengths/Weaknesses from the same traits/{Position} +
                traits/Generic source every other picker in this app uses.
                Collapsed by default (see gradesExpanded) so the form
                doesn't open with a trait checklist already sprawled out. */}
            <div style={{ borderTop: "1px solid #eee", paddingTop: "12px", marginBottom: "12px" }}>
              <button
                type="button"
                onClick={() => setGradesExpanded((v) => !v)}
                style={{
                  display: "flex", alignItems: "center", gap: "6px", width: "100%",
                  background: "none", border: "none", padding: 0, cursor: "pointer",
                  fontSize: "10px", fontWeight: 900, color: "#888",
                  textTransform: "uppercase", letterSpacing: "0.08em",
                }}
              >
                <span style={{ display: "inline-block", transform: gradesExpanded ? "rotate(90deg)" : "none", transition: "transform 0.1s" }}>▶</span>
                Retro Grade
                {formState.RoundGrade && <span style={{ color: "#bbb", fontWeight: 700 }}>({formState.RoundGrade})</span>}
              </button>
              {gradesExpanded && (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "12px" }}>
                  <div>
                    <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Round Grade</div>
                    <select
                      value={formState.RoundGrade}
                      onChange={(e) => setFormState((p) => ({ ...p, RoundGrade: e.target.value }))}
                      style={inputStyle}
                    >
                      <option value="">—</option>
                      {Object.keys(gradeScale).map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </div>
                  {Object.keys(traitGroups).length === 0 ? (
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#999", fontStyle: "italic" }}>
                      Set a Position above to pick Strengths/Weaknesses.
                    </div>
                  ) : [
                    { label: "Strengths", kind: "Strengths" },
                    { label: "Weaknesses", kind: "Weaknesses" },
                  ].map(({ label, kind }) => {
                    const sel = formState[kind] || [];
                    return (
                      <div key={kind}>
                        <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>{label} (max 5)</div>
                        <details style={{ border: "2px solid #ddd", borderRadius: "6px" }}>
                          <summary style={{
                            cursor: "pointer", padding: "8px 10px", fontWeight: 700, fontSize: "13px",
                            color: sel.length > 0 ? "#111" : "#999",
                          }}>
                            {sel.length > 0 ? sel.join(", ") : "Select " + label.toLowerCase()}
                          </summary>
                          <div style={{ padding: "8px 10px", borderTop: "2px solid #ddd" }}>
                            {Object.entries(traitGroups).map(([groupLabel, options]) => (
                              <div key={groupLabel} style={{ marginBottom: "8px" }}>
                                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>
                                  {groupLabel}
                                </div>
                                {options.map((trait) => {
                                  const otherKind = kind === "Strengths" ? "Weaknesses" : "Strengths";
                                  const isOther = (formState[otherKind] || []).includes(trait);
                                  return (
                                    <label key={trait} style={{ display: "block", fontSize: "13px", padding: "3px 0", cursor: isOther ? "default" : "pointer", color: isOther ? "#ccc" : "#333" }}>
                                      <input
                                        type="checkbox"
                                        checked={sel.includes(trait)}
                                        disabled={(!sel.includes(trait) && sel.length >= 5) || isOther}
                                        onChange={() => handleToggleTrait(trait, kind)}
                                        style={{ marginRight: "8px" }}
                                      />
                                      {trait}
                                    </label>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        </details>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {liveFlags.length > 0 && (
              <div style={{ background: "#fdecea", border: "2px solid #c0392b", borderRadius: "8px", padding: "10px 12px", marginBottom: "12px" }}>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#c0392b", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "5px" }}>
                  🚩 Looks off
                </div>
                {liveFlags.map((f, i) => (
                  <div key={i} style={{ fontSize: "11px", fontWeight: 700, color: "#912a20" }}>{f.message}</div>
                ))}
              </div>
            )}

            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                width: "100%",
                background: BLUE, color: "#fff", border: "2px solid " + GOLD,
                borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving ? "default" : "pointer",
                opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? "Saving..." : isNew ? "Create Record" : "Save Changes"}
            </button>

            {!isNew && (
              confirmDelete ? (
                <div style={{ marginTop: "10px", display: "flex", gap: "8px" }}>
                  <button
                    onClick={handleDelete}
                    disabled={removing}
                    style={{
                      flex: 1, background: "#c0392b", color: "#fff", border: "none",
                      borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.06em", cursor: removing ? "default" : "pointer",
                    }}
                  >
                    {removing ? "Deleting..." : "Confirm Delete"}
                  </button>
                  <button
                    onClick={() => setConfirmDelete(false)}
                    style={{
                      flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd",
                      borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmDelete(true)}
                  style={{
                    width: "100%", marginTop: "8px",
                    background: "#fff", color: "#c0392b", border: "2px solid #c0392b",
                    borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                    textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                  }}
                >
                  Delete Record
                </button>
              )
            )}

            {saveMessage && (
              <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
    </>
  );
}

// ── Historical > Stats — per-position distributions of drafted players'
// combine measurements (see src/utils/historicalStats.js for the math and
// what's excluded). The reference baseline for percentiles and historical
// comps; the ±1 SD height window shown per position is the candidate comp
// filter under consideration. Optional draft-class range since the combine
// data is still being filled in class by class — thin older classes can
// be excluded rather than silently diluting the numbers. The 2026 class
// isn't migrated into `historical` yet, so its drafted players are pulled
// from players + draftOrder here and merged in (only when Stats or Comps
// is opened — ~750 reads the Records view doesn't need). ──
const LATEST_DRAFT_YEAR = "2026";

// Fetched at most once per admin session — module-level so flipping
// between Stats and Comps doesn't refetch. Cleared on failure so the next
// mount retries instead of caching the error. Each drafted player's
// evaluations are read too (one subcollection query per pick) so the class
// carries community Strengths/Weaknesses (TraitSource: "community") —
// that's what makes it eligible as comps, which require both.
let latestClassPromise = null;
function fetchLatestDraftClass() {
  if (!latestClassPromise) {
    latestClassPromise = Promise.all([
      getDocs(query(collection(db, "players"), where("Eligible", "==", LATEST_DRAFT_YEAR))),
      getDocs(collection(db, "draftOrder")),
    ]).then(async ([playerSnap, orderSnap]) => {
      const rows = draftedPlayersAsHistorical(
        playerSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        orderSnap.docs.map((d) => d.data()),
        LATEST_DRAFT_YEAR
      );
      const evalSnaps = await Promise.all(rows.map((r) => getDocs(collection(db, "players", r.id, "evaluations"))));
      return rows.map((r, i) => {
        const { strengths, weaknesses } = communityTraits(evalSnaps[i].docs.map((d) => d.data()));
        return { ...r, Strengths: strengths, Weaknesses: weaknesses, TraitSource: "community", EvalCount: evalSnaps[i].size };
      });
    }).catch((e) => {
      latestClassPromise = null;
      throw e;
    });
  }
  return latestClassPromise;
}

// Every drafted player to compare against: historical + the latest class.
// { pool: null } while the latest class is still loading.
function useHistoricalPool(records) {
  const [latestClass, setLatestClass] = useState(null);
  useEffect(() => {
    let cancelled = false;
    fetchLatestDraftClass()
      .then((rows) => { if (!cancelled) setLatestClass(rows); })
      .catch((e) => {
        console.error("Admin historical latest-class fetch error:", e);
        if (!cancelled) setLatestClass([]);
      });
    return () => { cancelled = true; };
  }, []);
  // historical shouldn't hold the latest class too, but if it ever gets
  // migrated in, don't double-count it — drop historical's own copy.
  const pool = useMemo(
    () => (latestClass ? [...records.filter((r) => r.Year !== LATEST_DRAFT_YEAR), ...latestClass] : null),
    [records, latestClass]
  );
  return { pool, latestCount: latestClass?.length || 0 };
}
const STATS_POSITION_ORDER = [...POSITION_ORDER, "K", "P", "LS"];

function formatStatValue(metric, v) {
  if (v == null) return "—";
  if (metric.format === "height") return formatHeightDisplay(String(v));
  if (metric.format === "inches") return formatInchesDisplay(String(v));
  if (metric.format === "feetInches") return formatFeetInchesDisplay(String(v));
  if (metric.suffix) return `${Number(v.toFixed(metric.decimals ?? 1))}${metric.suffix}`;
  return v.toFixed(metric.decimals ?? 1);
}

function HistoricalStatsView({ records }) {
  const [position, setPosition] = useState("QB");
  const [fromYear, setFromYear] = useState("");
  const [toYear, setToYear] = useState("");
  const { pool, latestCount } = useHistoricalPool(records);
  const allRecords = useMemo(() => pool || [], [pool]);
  const years = useMemo(
    () => [...new Set(allRecords.map((r) => r.Year).filter(Boolean))].sort(),
    [allRecords]
  );
  const stats = useMemo(() => computePositionStats(allRecords, { fromYear, toYear }), [allRecords, fromYear, toYear]);
  const positions = STATS_POSITION_ORDER.filter((p) => stats[p])
    .concat(Object.keys(stats).filter((p) => !STATS_POSITION_ORDER.includes(p)).sort());
  const pos = stats[position];
  const heightStat = pos?.metrics.height;

  if (!pool) return <LoadingSpinner label="Loading" size={28} minHeight="100px" />;

  const th = { padding: "8px 10px", fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.05em", color: "#fff", textAlign: "right", whiteSpace: "nowrap" };
  const td = { padding: "8px 10px", fontSize: "13px", fontWeight: 700, textAlign: "right", whiteSpace: "nowrap", borderTop: "1px solid #eee" };

  return (
    <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          Position Stats — Drafted Players
        </div>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "6px", color: "#fff", fontSize: "11px", fontWeight: 800 }}>
          Classes
          <select value={fromYear} onChange={(e) => setFromYear(e.target.value)} style={{ ...inputStyle, width: "90px", padding: "4px 6px" }}>
            <option value="">All</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          to
          <select value={toYear} onChange={(e) => setToYear(e.target.value)} style={{ ...inputStyle, width: "90px", padding: "4px 6px" }}>
            <option value="">All</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee", display: "flex", gap: "6px", flexWrap: "wrap" }}>
        {positions.map((p) => (
          <button
            key={p}
            onClick={() => setPosition(p)}
            style={{
              padding: "5px 12px", fontWeight: 900, fontSize: "12px",
              border: "2px solid " + BLUE, borderRadius: "6px", cursor: "pointer",
              background: position === p ? BLUE : "#fff", color: position === p ? "#fff" : BLUE,
            }}
          >
            {p} <span style={{ opacity: 0.6, fontWeight: 700 }}>{stats[p].players}</span>
          </button>
        ))}
      </div>

      {!pos ? (
        <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
          No drafted players in this range.
        </div>
      ) : (
        <>
          <div style={{ padding: "12px 16px", fontSize: "13px", fontWeight: 700, color: "#333", display: "flex", gap: "24px", flexWrap: "wrap" }}>
            <div><span style={{ color: "#888" }}>Drafted {position}s:</span> {pos.players.toLocaleString()}</div>
            <div><span style={{ color: "#888" }}>Includes {LATEST_DRAFT_YEAR} class:</span> {latestCount} picks (from draftOrder)</div>
            {heightStat?.sd != null && (
              <div>
                <span style={{ color: "#888" }}>±1 SD height window:</span>{" "}
                {formatHeightDisplay(String(heightStat.mean - heightStat.sd))} – {formatHeightDisplay(String(heightStat.mean + heightStat.sd))}
              </div>
            )}
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: BLUE }}>
                  <th style={{ ...th, textAlign: "left" }}>Metric</th>
                  <th style={th}>N</th>
                  <th style={th}>Coverage</th>
                  <th style={th}>Mean</th>
                  <th style={th}>SD</th>
                  <th style={th}>Min</th>
                  <th style={th}>10th</th>
                  <th style={th}>25th</th>
                  <th style={th}>Median</th>
                  <th style={th}>75th</th>
                  <th style={th}>90th</th>
                  <th style={th}>Max</th>
                  <th style={th} title="Values outside plausibility bounds — excluded from these stats">🚩 Excl.</th>
                </tr>
              </thead>
              <tbody>
                {STAT_METRICS.map((m) => {
                  const s = pos.metrics[m.key];
                  const fmt = (v) => (s.n ? formatStatValue(m, v) : "—");
                  return (
                    <tr key={m.key}>
                      <td style={{ ...td, textAlign: "left", fontWeight: 900, color: BLUE }}>
                        {m.label}
                        {m.lowerIsBetter && <span style={{ color: "#999", fontWeight: 700, fontSize: "11px" }}> (lower = better)</span>}
                      </td>
                      <td style={td}>{s.n}</td>
                      <td style={{ ...td, color: "#888" }}>{Math.round((s.n / pos.players) * 100)}%</td>
                      <td style={td}>{fmt(s.mean)}</td>
                      {/* SD as a plain number in the metric's own unit — a
                          spread isn't a height, so no feet'inches format. */}
                      <td style={td}>{s.sd != null ? `${s.sd.toFixed(m.decimals ?? 2)} ${m.unit}` : "—"}</td>
                      <td style={td}>{fmt(s.min)}</td>
                      <td style={td}>{fmt(s.p10)}</td>
                      <td style={td}>{fmt(s.p25)}</td>
                      <td style={td}>{fmt(s.p50)}</td>
                      <td style={td}>{fmt(s.p75)}</td>
                      <td style={td}>{fmt(s.p90)}</td>
                      <td style={td}>{fmt(s.max)}</td>
                      <td style={{ ...td, color: s.invalid ? "#c0392b" : "#bbb" }}>{s.invalid}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ── Historical > Comps — enter a prospect's measurements and/or
// Strengths/Weaknesses, get the closest drafted players at the same
// position (historical + latest class) — only players with Strengths AND
// Weaknesses entered are eligible comps (see findComps' requireTraits);
// SDs still come from every drafted player. All matching math is findComps in
// src/utils/historicalStats.js; this is just input and display. Inputs
// mirror the Historical record form exactly — feet/inches/eighths selects
// for Height, inches/eighths for Arm/Hand, feet/inches for Broad (same
// decompose/recompose helpers, same decimal-inches strings), text for the
// rest, and the same traits/{Position} + traits/Generic checkbox pickers.
// Runs on the button, not per keystroke, so half-entered values don't
// reshuffle the results. ──
const HEIGHT_WINDOW_OPTIONS = [
  { value: "", label: "Off" },
  { value: "0.5", label: "±0.5 SD" },
  { value: "1", label: "±1 SD" },
  { value: "1.5", label: "±1.5 SD" },
  { value: "2", label: "±2 SD" },
];
// How much the Strengths/Weaknesses match counts, in "measurements' worth"
// — see findComps' TRAIT_WEIGHT.
const TRAIT_WEIGHT_OPTIONS = [
  { value: "0", label: "Off" },
  { value: "1", label: "Low (= 1 measurement)" },
  { value: "2", label: "Medium (= 2 measurements)" },
  { value: "4", label: "High (= 4 measurements)" },
];
const COMP_RESULT_LIMIT = 25;
const COMP_PHYSICAL_KEYS = ["height", "weight", "arm", "hand"];
const COMP_ATHLETIC_KEYS = ["forty", "vertical", "broad", "bench", "threeCone", "shuttle"];
const COMP_PICKERS = {
  height: { decompose: decomposeHeight, recompose: recomposeHeight },
  inches: { decompose: decomposeInches, recompose: recomposeInches },
  feetInches: { decompose: decomposeFeetInches, recompose: recomposeFeetInches },
};

// "Load player" autofill — current prospects (ACTIVE_YEARS) only. Their
// docs carry Height/Weight (plus the odd combine number, filled in too if
// present); Strengths/Weaknesses come from their evaluations, either the
// community consensus (communityTraits — same rule as PlayerProfile.js) or
// the site's own admin account's evaluation. Evaluation docs are keyed by
// the evaluator's uid, so the admin one is a single doc read.
const KINGCOLD_UID = "pYSpX6IRyHdAlYpFP5NNbQ19ARI3"; // users/{uid}: "King Cold Sports" (@kingcoldsports)
const TRAIT_SOURCE_OPTIONS = [
  { value: "community", label: "Community consensus" },
  { value: "admin", label: "Admin (@kingcoldsports)" },
];

// ── Rebuild Site Snapshots — every precomputed `compSnapshots` doc the
// public pages read instead of scanning whole collections per visit: the
// comparison page's comp pools + search index, the class sidebar lists
// (PlayerProfile.js + Comparison.js, with grades and overall class rank),
// the margin ads, and the navbar's draft ticker. What's in each doc and
// how it's built lives in utils/snapshotBuilders.js — the same builder the
// weekly scheduled job (scripts/buildSiteSnapshots.mjs, GitHub Actions)
// runs, so a click here and a scheduled run produce identical docs. This
// is just the on-demand version, e.g. right after a batch of retro grades.
//
// Inputs: `records` (this tab's already-loaded historical rows, including
// edits saved this session) plus fresh reads of players, every player's
// evaluations (one subcollection read each, chunked), draftOrder, schools,
// and ads — ~4-5k reads per click. Each doc is size-checked (Firestore's
// 1 MiB cap) before anything is written. The writes go in several
// commits, so one failing partway leaves some docs new and the rest from
// the last build — rebuilding again sets them all.
//
// Then it fills any missing player headshots from ESPN's college rosters
// (utils/espnHeadshots.js — same matching as scripts/importEspnHeadshots.js
// and the weekly job), so a player added since the last import gets his
// photo. That step failing doesn't undo the snapshots. ──
const COMP_SNAPSHOT_MAX_BYTES = 900 * 1024;
const EVAL_READ_CHUNK = 50;
// The browser's commits are smaller than the weekly job's: the web SDK sends
// each value wrapped in its type ({"integerValue":"5"}), 2–3× the raw JSON,
// so a 3 MB chunk went out near Firestore's 10 MiB request cap and the SDK
// retried it forever. 1 MB raw keeps each commit around 3 MiB on the wire.
const SNAPSHOT_COMMIT_BYTES_WEB = 1024 * 1024;
const SNAPSHOT_COMMIT_TIMEOUT_MS = 90 * 1000;

// Saves ESPN headshots for players who have none; returns a short summary.
async function importHeadshots(players, schools, setMessage) {
  setMessage("Checking headshots…");
  const [photoSnap, reviewSnap] = await Promise.all([
    getDocs(collection(db, "playerPhotos")),
    getDoc(doc(db, "config", "headshotReview")),
  ]);
  const dismissed = new Set(reviewSnap.exists() ? reviewSnap.data().dismissed || [] : []);
  const { matches, review, jerseyUpdates, stats } = await planEspnHeadshots({
    players, schools, dismissed,
    known: knownEspnPlayers(photoSnap.docs.map((d) => ({ id: d.id, data: d.data() }))),
    hasHeadshot: new Set(photoSnap.docs.filter((d) => d.data().headshot?.url).map((d) => d.id)),
    imageSize: imageSizeInBrowser,
    onProgress: setMessage,
  });
  const addedAt = Timestamp.now();
  for (let i = 0; i < matches.length; i += 400) {
    const batch = writeBatch(db);
    matches.slice(i, i + 400).forEach((mt) => batch.set(doc(db, "playerPhotos", mt.player.id), { ...headshotPhotoDoc(mt, addedAt), updatedAt: serverTimestamp() }, { merge: true }));
    await batch.commit();
  }
  for (let i = 0; i < jerseyUpdates.length; i += 400) {
    const batch = writeBatch(db);
    jerseyUpdates.slice(i, i + 400).forEach((j) => batch.set(doc(db, "playerPhotos", j.id), { jersey: j.jersey, jerseyEspnId: j.espnId, updatedAt: serverTimestamp() }, { merge: true }));
    await batch.commit();
  }
  // The review list is this run's; dismissals carry over.
  await setDoc(doc(db, "config", "headshotReview"), { items: review, dismissed: [...dismissed], updatedAt: serverTimestamp() });
  return `${stats.matched} new headshot${stats.matched === 1 ? "" : "s"}${stats.review ? ` (${stats.review} to review in Photos)` : ""}${jerseyUpdates.length ? ` · ${jerseyUpdates.length} jersey number${jerseyUpdates.length === 1 ? "" : "s"}` : ""}`;
}

function CompSnapshotRebuild({ records }) {
  const [meta, setMeta] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    getDoc(doc(db, "compSnapshots", "_meta"))
      .then((snap) => { if (!cancelled) setMeta(snap.exists() ? snap.data() : null); })
      .catch(() => { if (!cancelled) setMeta(null); });
    return () => { cancelled = true; };
  }, []);

  const rebuild = async () => {
    setBusy(true);
    setMessage("");
    try {
      setMessage("Reading players…");
      const [playerSnap, orderSnap, schoolSnap, adSnap, nflSnap, coachSnap, inviteSnap] = await Promise.all([
        getDocs(collection(db, "players")),
        getDocs(collection(db, "draftOrder")),
        getDocs(collection(db, "schools")),
        getDocs(collection(db, "ads")),
        getDocs(collection(db, "nfl")),
        getDocs(query(collection(db, "coaches"), where("Status", "==", "current"))),
        // Every Combine invite (scripts/importCombineInvites.mjs); null if unreadable.
        getDocs(collection(db, "combineInvites")).catch(() => null),
      ]);
      const players = playerSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const evalsByPlayerId = {};
      for (let i = 0; i < players.length; i += EVAL_READ_CHUNK) {
        setMessage(`Reading evaluations… ${Math.min(i + EVAL_READ_CHUNK, players.length)}/${players.length}`);
        const chunk = players.slice(i, i + EVAL_READ_CHUNK);
        const snaps = await Promise.all(chunk.map((pl) => getDocs(collection(db, "players", pl.id, "evaluations"))));
        snaps.forEach((snap, j) => { evalsByPlayerId[chunk[j].id] = snap.docs.map((d) => d.data()); });
      }

      const built = buildSiteSnapshotDocs({
        historical: records,
        players,
        draftOrder: orderSnap.docs.map((d) => d.data()),
        evalsByPlayerId,
        schools: schoolSnap.docs.map((d) => d.data()),
        ads: adSnap.docs.map((d) => d.data()),
        nflTeams: nflSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        coaches: coachSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        combineInvites: inviteSnap ? Object.fromEntries(inviteSnap.docs.map((d) => [d.id, d.data().rows || []])) : null,
        latestDraftYear: LATEST_DRAFT_YEAR,
        // Unreleased classes (utils/prospectYears.js) stay out of the public snapshots.
        activeYears: ACTIVE_YEARS.filter((y) => !isUnreleasedYear(y)),
      });
      built.forEach(({ id, data }) => {
        const bytes = new Blob([JSON.stringify(data)]).size;
        if (bytes > COMP_SNAPSHOT_MAX_BYTES) throw new Error(`${id} is ${Math.round(bytes / 1024)}KB — too large for one document`);
      });

      // Several MB in all — committed in chunks under Firestore's per-commit
      // cap; a commit that doesn't come back fails the rebuild, not hangs it.
      const chunks = snapshotCommitChunks(built, SNAPSHOT_COMMIT_BYTES_WEB);
      for (let i = 0; i < chunks.length; i += 1) {
        setMessage(`Writing… ${i + 1}/${chunks.length}`);
        const batch = writeBatch(db);
        chunks[i].forEach(({ id, data }) => batch.set(doc(db, "compSnapshots", id), { ...data, builtAt: serverTimestamp(), builtBy: "admin" }));
        let timer;
        await Promise.race([
          batch.commit(),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`write ${i + 1}/${chunks.length} didn't finish in ${SNAPSHOT_COMMIT_TIMEOUT_MS / 1000}s — check your connection and try again`)), SNAPSHOT_COMMIT_TIMEOUT_MS); }),
        ]).finally(() => clearTimeout(timer));
      }

      const m = built.find((d) => d.id === "_meta").data;
      setMeta({ ...m, builtAt: new Date(), builtBy: "admin" });
      const done = `Rebuilt ${built.length} snapshots · ${m.gradedComps} graded comps · ${m.classLists} class lists · ${m.searchRows} searchable prospects`;
      let photos;
      try {
        photos = await importHeadshots(players, schoolSnap.docs.map((d) => d.data()), setMessage);
      } catch (e) {
        console.error("ESPN headshot import error:", e);
        photos = `headshots failed: ${e.message}`;
      }
      setMessage(`${done} · ${photos}.`);
    } catch (e) {
      console.error("Site snapshot rebuild error:", e);
      setMessage(`Failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const builtAt = meta?.builtAt?.toDate ? meta.builtAt.toDate() : meta?.builtAt instanceof Date ? meta.builtAt : null;
  return (
    <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
      <span style={{ fontSize: "11px", fontWeight: 700, color: message.startsWith("Failed") ? "#c0392b" : "#888" }}>
        {message || (builtAt
          ? `Site snapshots built ${builtAt.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${meta?.builtBy === "schedule" ? " (weekly job)" : ""}`
          : "Site snapshots not built yet")}
      </span>
      <button
        onClick={rebuild}
        disabled={busy}
        title="Rebuild now instead of waiting for the weekly job: comparison pages, class sidebar rankings, ads, and the draft ticker"
        style={{
          padding: "5px 14px", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.05em",
          border: "2px solid " + BLUE, borderRadius: "6px", cursor: busy ? "wait" : "pointer",
          background: busy ? "#eee" : BLUE, color: busy ? "#888" : "#fff",
        }}
      >
        {busy ? "Rebuilding…" : "Rebuild Site Snapshots"}
      </button>
    </div>
  );
}

// Once per admin session, same caching idea as fetchLatestDraftClass.
let activePlayersPromise = null;
function fetchActivePlayers() {
  if (!activePlayersPromise) {
    activePlayersPromise = getDocs(query(collection(db, "players"), where("Eligible", "in", ACTIVE_YEARS)))
      .then((snap) => snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => `${a.Last || ""} ${a.First || ""}`.localeCompare(`${b.Last || ""} ${b.First || ""}`)))
      .catch((e) => {
        activePlayersPromise = null;
        throw e;
      });
  }
  return activePlayersPromise;
}

// { strengths, weaknesses, note } for one prospect from the chosen source,
// capped at 5 each and never the same trait on both sides — the same
// constraints the pickers themselves enforce.
async function fetchProspectTraits(playerId, source) {
  let strengths = [];
  let weaknesses = [];
  let note;
  if (source === "admin") {
    const snap = await getDoc(doc(db, "players", playerId, "evaluations", KINGCOLD_UID));
    if (snap.exists()) {
      strengths = snap.data().strengths || [];
      weaknesses = snap.data().weaknesses || [];
      note = "admin evaluation";
    } else {
      note = "no admin evaluation";
    }
  } else {
    const snap = await getDocs(collection(db, "players", playerId, "evaluations"));
    ({ strengths, weaknesses } = communityTraits(snap.docs.map((d) => d.data())));
    note = `${snap.size} community eval${snap.size === 1 ? "" : "s"}`;
  }
  strengths = strengths.slice(0, 5);
  weaknesses = weaknesses.filter((t) => !strengths.includes(t)).slice(0, 5);
  return { strengths, weaknesses, note };
}

// |z| per metric -> cell color: close / somewhat off / far.
function zColor(z) {
  const a = Math.abs(z);
  if (a < 0.5) return "#2e7d32";
  if (a < 1) return "#b7791f";
  return "#c0392b";
}

// Player Data → Comps: the admin comp calculator on its own tab (it used to
// be a sub-view of Historical). Reads `historical` once per visit — the
// same full read HistoricalSection does — for the comp pool.
function CompsSection() {
  const [records, setRecords] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getDocs(collection(db, "historical"))
      .then((snap) => { if (!cancelled) setRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); })
      .catch((e) => { console.error("Admin comps historical fetch error:", e); if (!cancelled) setRecords([]); });
    return () => { cancelled = true; };
  }, []);
  if (!records) return <LoadingSpinner label="Loading" size={28} minHeight="100px" />;
  return <HistoricalCompsView records={records} />;
}

// Recruits for the comp calculator's "Load Recruit" picker — admin-entered
// Strengths/Weaknesses live right on recruits/{id}. Once per admin session.
let compRecruitsPromise = null;
function fetchCompRecruits() {
  if (!compRecruitsPromise) {
    compRecruitsPromise = getDocs(collection(db, "recruits"))
      .then((snap) => snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => `${a.Last || ""} ${a.First || ""}`.localeCompare(`${b.Last || ""} ${b.First || ""}`)))
      .catch((e) => { compRecruitsPromise = null; throw e; });
  }
  return compRecruitsPromise;
}

function HistoricalCompsView({ records }) {
  const { pool } = useHistoricalPool(records);
  const [position, setPosition] = useState("WR");
  const [inputs, setInputs] = useState({}); // metricKey -> decimal string, same shape as the record form's
  const [strengths, setStrengths] = useState([]);
  const [weaknesses, setWeaknesses] = useState([]);
  const [traitGroups, setTraitGroups] = useState({});
  const [heightWindow, setHeightWindow] = useState("0.5");
  const [traitWeight, setTraitWeight] = useState("2");
  const [submitted, setSubmitted] = useState(null); // { position, values, strengths, weaknesses, heightWindowSd, traitWeight }
  const [activePlayers, setActivePlayers] = useState([]);
  const [playerSearch, setPlayerSearch] = useState("");
  const [loadedPlayerId, setLoadedPlayerId] = useState("");
  const [traitSource, setTraitSource] = useState("community");
  const [loadStatus, setLoadStatus] = useState(""); // "Loading…" / what got filled in
  // "players" (2027-29 prospects, traits from evaluations) or "recruits"
  // (high-school recruits, traits = the admin-entered Strengths/Weaknesses
  // on the recruit record itself).
  const [loadFrom, setLoadFrom] = useState("players");
  const [recruits, setRecruits] = useState(null);
  const [loadedRecruitId, setLoadedRecruitId] = useState("");
  // Guards against a slow earlier load finishing after a newer pick and
  // overwriting it.
  const loadSeq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    fetchActivePlayers()
      .then((rows) => { if (!cancelled) setActivePlayers(rows); })
      .catch((e) => console.error("Admin comps active players fetch error:", e));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (loadFrom !== "recruits" || recruits) return;
    let cancelled = false;
    fetchCompRecruits()
      .then((rows) => { if (!cancelled) setRecruits(rows); })
      .catch((e) => { console.error("Admin comps recruits fetch error:", e); if (!cancelled) setRecruits([]); });
    return () => { cancelled = true; };
  }, [loadFrom, recruits]);

  const recruitOptions = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    const byClass = {};
    (recruits || [])
      .filter((r) => !q || `${r.First || ""} ${r.Last || ""} ${r.HighSchool || ""} ${r.Commitment || ""}`.toLowerCase().includes(q))
      .forEach((r) => { (byClass[r.RecruitClass || "—"] || (byClass[r.RecruitClass || "—"] = [])).push(r); });
    return Object.keys(byClass).sort().map((c) => ({ year: c, players: byClass[c] }));
  }, [recruits, playerSearch]);

  // Recruit: measurements (height/weight, whatever's on file) + their
  // admin-entered traits, all from the one already-loaded record.
  const loadRecruit = (recruitId) => {
    setLoadedRecruitId(recruitId);
    loadSeq.current += 1;
    if (!recruitId) { setLoadStatus(""); return; }
    const r = (recruits || []).find((x) => x.id === recruitId);
    if (!r) return;
    const nextInputs = {};
    STAT_METRICS.forEach((m) => {
      const { value } = readMetric(r, m);
      if (value != null) nextInputs[m.key] = String(value);
    });
    const s = (r.Strengths || []).slice(0, 5);
    const w = (r.Weaknesses || []).filter((t) => !s.includes(t)).slice(0, 5);
    if (r.Position) setPosition(r.Position);
    setInputs(nextInputs);
    setStrengths(s);
    setWeaknesses(w);
    setSubmitted(null);
    const filled = STAT_METRICS.filter((m) => nextInputs[m.key] != null).map((m) => m.label);
    setLoadStatus(`${filled.join(", ") || "No measurements"} · ${s.length} strengths / ${w.length} weaknesses (admin, recruit record)`);
  };

  const playerOptions = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    const byYear = {};
    activePlayers
      .filter((p) => !q || `${p.First || ""} ${p.Last || ""} ${p.School || ""}`.toLowerCase().includes(q))
      .forEach((p) => { (byYear[p.Eligible] || (byYear[p.Eligible] = [])).push(p); });
    return ACTIVE_YEARS.filter((y) => byYear[y]).map((y) => ({ year: y, players: byYear[y] }));
  }, [activePlayers, playerSearch]);

  // Fills measurements from the player doc and traits from the chosen
  // source. Position is set directly (not via changePosition) so the traits
  // about to be filled don't get cleared.
  const loadPlayer = async (playerId, source) => {
    setLoadedPlayerId(playerId);
    if (!playerId) { setLoadStatus(""); return; }
    const player = activePlayers.find((p) => p.id === playerId);
    if (!player) return;
    const seq = ++loadSeq.current;
    const nextInputs = {};
    STAT_METRICS.forEach((m) => {
      const { value } = readMetric(player, m);
      if (value != null) nextInputs[m.key] = String(value);
    });
    setPosition(player.Position);
    setInputs(nextInputs);
    setStrengths([]);
    setWeaknesses([]);
    setSubmitted(null);
    setLoadStatus("Loading traits…");
    try {
      const t = await fetchProspectTraits(playerId, source);
      if (seq !== loadSeq.current) return;
      setStrengths(t.strengths);
      setWeaknesses(t.weaknesses);
      const filled = STAT_METRICS.filter((m) => nextInputs[m.key] != null).map((m) => m.label);
      setLoadStatus(`${filled.join(", ") || "No measurements"} · ${t.strengths.length} strengths / ${t.weaknesses.length} weaknesses (${t.note})`);
    } catch (e) {
      console.error("Admin comps prospect traits fetch error:", e);
      if (seq === loadSeq.current) setLoadStatus("Couldn't load traits.");
    }
  };

  const stats = useMemo(() => (pool ? computePositionStats(pool) : {}), [pool]);
  const positions = STATS_POSITION_ORDER.filter((p) => stats[p]);
  const gradedCount = useMemo(
    () => (pool ? pool.filter((r) => r.Position === position && isGraded(r)).length : 0),
    [pool, position]
  );

  // Same trait source + K/P rule as HistoricalSection's own fetch.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [posSnap, genSnap] = await Promise.all([
          getDoc(doc(db, "traits", position)),
          getDoc(doc(db, "traits", "Generic")),
        ]);
        const g = {};
        if (posSnap.exists()) g["Position Specific"] = (posSnap.data().traits || []).sort();
        if (genSnap.exists() && position !== "K" && position !== "P") g["Generic"] = (genSnap.data().traits || []).sort();
        if (!cancelled) setTraitGroups(g);
      } catch (e) {
        console.error("Admin comps traits fetch error:", e);
        if (!cancelled) setTraitGroups({});
      }
    })();
    return () => { cancelled = true; };
  }, [position]);

  // Traits are position-specific, so a position change clears them.
  const changePosition = (p) => { setPosition(p); setStrengths([]); setWeaknesses([]); };

  // Same rules as HistoricalSection's handleToggleTrait: max 5 each, and a
  // trait can't be both a strength and a weakness.
  const toggleTrait = (trait, kind) => {
    const [list, setList, other] = kind === "Strengths" ? [strengths, setStrengths, weaknesses] : [weaknesses, setWeaknesses, strengths];
    if (other.includes(trait)) return;
    if (list.includes(trait)) setList(list.filter((t) => t !== trait));
    else if (list.length < 5) setList([...list, trait]);
  };

  const setPart = (metric, part, value) => {
    const picker = COMP_PICKERS[metric.format];
    setInputs((prev) => {
      const next = { ...picker.decompose(prev[metric.key]), [part]: value === "" ? "" : Number(value) };
      return { ...prev, [metric.key]: picker.recompose(next) };
    });
  };

  // Parsed + validated against the same plausibility bounds the stats use.
  const parsed = useMemo(() => {
    const out = {};
    STAT_METRICS.forEach((m) => {
      const raw = (inputs[m.key] || "").trim();
      if (!raw) return;
      const num = toNumber(raw);
      out[m.key] = Number.isFinite(num) && num >= m.min && num <= m.max ? { value: num } : { error: true };
    });
    return out;
  }, [inputs]);
  const hasError = Object.values(parsed).some((p) => p.error);
  const values = Object.fromEntries(Object.entries(parsed).filter(([, p]) => !p.error).map(([k, p]) => [k, p.value]));
  const hasTraits = Number(traitWeight) > 0 && strengths.length + weaknesses.length > 0;
  const canSearch = !hasError && (Object.keys(values).length > 0 || hasTraits);

  const results = useMemo(() => {
    if (!submitted || !pool) return [];
    return findComps(
      { position: submitted.position, values: submitted.values, strengths: submitted.strengths, weaknesses: submitted.weaknesses },
      pool, stats,
      { heightWindowSd: submitted.heightWindowSd, traitWeight: submitted.traitWeight, limit: COMP_RESULT_LIMIT }
    );
  }, [submitted, pool, stats]);

  const runSearch = () => {
    if (!canSearch) return;
    setSubmitted({
      position, values, strengths, weaknesses,
      heightWindowSd: heightWindow ? Number(heightWindow) : null,
      traitWeight: Number(traitWeight),
    });
  };
  const clearAll = () => {
    loadSeq.current += 1;
    setInputs({}); setStrengths([]); setWeaknesses([]); setSubmitted(null);
    setLoadedPlayerId(""); setLoadStatus("");
  };

  if (!pool) return <LoadingSpinner label="Loading" size={28} minHeight="100px" />;

  const metricByKey = Object.fromEntries(STAT_METRICS.map((m) => [m.key, m]));
  const submittedMetrics = submitted ? STAT_METRICS.filter((m) => submitted.values[m.key] != null) : [];
  const submittedTraits = submitted && submitted.traitWeight > 0 && submitted.strengths.length + submitted.weaknesses.length > 0;
  const heightStat = stats[position]?.metrics.height;
  const topTen = results.slice(0, 10);
  const roundCounts = {};
  topTen.forEach((r) => { const rd = parseInt(r.record.Round, 10); roundCounts[rd] = (roundCounts[rd] || 0) + 1; });

  const labelStyle = { fontSize: "10px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" };
  const sectionStyle = { fontSize: "10px", fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "8px" };
  const th = { padding: "8px 10px", fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.05em", color: "#fff", textAlign: "right", whiteSpace: "nowrap" };
  const td = { padding: "7px 10px", fontSize: "12px", fontWeight: 700, textAlign: "right", whiteSpace: "nowrap", borderTop: "1px solid #eee" };

  const renderMetric = (key) => {
    const m = metricByKey[key];
    const p = parsed[m.key];
    const selectStyle = { ...inputStyle, flex: 1, ...(p?.error ? { border: "2px solid #c0392b" } : {}) };
    let control;
    if (m.format === "height") {
      const { feet, inches, eighths } = decomposeHeight(inputs.height);
      control = (
        <div style={{ display: "flex", gap: "6px" }}>
          <select value={feet} onChange={(e) => setPart(m, "feet", e.target.value)} style={selectStyle}>
            <option value="">Ft</option>
            {[4, 5, 6, 7].map((f) => <option key={f} value={f}>{f}'</option>)}
          </select>
          <select value={inches} onChange={(e) => setPart(m, "inches", e.target.value)} style={selectStyle}>
            <option value="">In</option>
            {Array.from({ length: 12 }, (_, i) => i).map((i) => <option key={i} value={i}>{i}"</option>)}
          </select>
          <select value={eighths} onChange={(e) => setPart(m, "eighths", e.target.value)} style={selectStyle}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((e2) => <option key={e2} value={e2}>{EIGHTHS_FRACTION_LABEL[e2] || "0"}</option>)}
          </select>
        </div>
      );
    } else if (m.format === "inches") {
      const { whole, eighths } = decomposeInches(inputs[m.key]);
      control = (
        <div style={{ display: "flex", gap: "6px" }}>
          <select value={whole} onChange={(e) => setPart(m, "whole", e.target.value)} style={selectStyle}>
            <option value="">In</option>
            {Array.from({ length: Math.floor(m.max) - Math.floor(m.min) + 1 }, (_, i) => i + Math.floor(m.min)).map((i) => <option key={i} value={i}>{i}"</option>)}
          </select>
          <select value={eighths} onChange={(e) => setPart(m, "eighths", e.target.value)} style={selectStyle}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((e2) => <option key={e2} value={e2}>{EIGHTHS_FRACTION_LABEL[e2] || "0"}</option>)}
          </select>
        </div>
      );
    } else if (m.format === "feetInches") {
      const { feet, inches } = decomposeFeetInches(inputs[m.key]);
      control = (
        <div style={{ display: "flex", gap: "6px" }}>
          <select value={feet} onChange={(e) => setPart(m, "feet", e.target.value)} style={selectStyle}>
            <option value="">Ft</option>
            {Array.from({ length: 8 }, (_, i) => i + 6).map((f) => <option key={f} value={f}>{f}'</option>)}
          </select>
          <select value={inches} onChange={(e) => setPart(m, "inches", e.target.value)} style={selectStyle}>
            <option value="">In</option>
            {Array.from({ length: 12 }, (_, i) => i).map((i) => <option key={i} value={i}>{i}"</option>)}
          </select>
        </div>
      );
    } else {
      control = (
        <input
          value={inputs[m.key] || ""}
          onChange={(e) => setInputs((prev) => ({ ...prev, [m.key]: e.target.value }))}
          onKeyDown={(e) => { if (e.key === "Enter") runSearch(); }}
          style={p?.error ? { ...inputStyle, border: "2px solid #c0392b" } : inputStyle}
        />
      );
    }
    const display = m.format && p?.value != null ? formatStatValue(m, p.value) : "";
    return (
      <div key={m.key} style={m.format === "feetInches" ? { gridColumn: "1 / -1" } : undefined}>
        <div style={{ ...labelStyle, color: p?.error ? "#c0392b" : "#888" }}>
          {m.label}
          {display && <span style={{ color: "#999", fontWeight: 700, textTransform: "none", letterSpacing: "normal" }}> ({display})</span>}
          {p?.error && <span style={{ fontWeight: 700, textTransform: "none", letterSpacing: "normal" }}> — {m.min}–{m.max} {m.unit}</span>}
        </div>
        {control}
      </div>
    );
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "340px 1fr", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          Comp Calculator
        </div>
        <div style={{ padding: "14px" }}>
          <div style={{ marginBottom: "14px", paddingBottom: "14px", borderBottom: "1px solid #eee" }}>
            <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
              {[{ key: "players", label: `Players (${ACTIVE_YEARS[0]}–${ACTIVE_YEARS[ACTIVE_YEARS.length - 1]})` }, { key: "recruits", label: "Recruits" }].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => { setLoadFrom(t.key); setPlayerSearch(""); }}
                  style={{
                    flex: 1, padding: "5px 8px", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em",
                    border: "2px solid " + BLUE, borderRadius: "6px", cursor: "pointer",
                    background: loadFrom === t.key ? BLUE : "#fff", color: loadFrom === t.key ? "#fff" : BLUE,
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <input
              value={playerSearch}
              onChange={(e) => setPlayerSearch(e.target.value)}
              placeholder="Search name or school..."
              style={{ ...inputStyle, marginBottom: "6px" }}
            />
            {loadFrom === "recruits" ? (
              <>
                <select value={loadedRecruitId} onChange={(e) => loadRecruit(e.target.value)} style={{ ...inputStyle, marginBottom: "6px" }}>
                  <option value="">{recruits ? "— Select a recruit —" : "Loading recruits…"}</option>
                  {recruitOptions.map(({ year, players }) => (
                    <optgroup key={year} label={`Class of ${year}`}>
                      {players.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.First} {r.Last} · {r.Position} · {r.HighSchool || r.State || ""}{(r.Strengths || []).length + (r.Weaknesses || []).length ? "" : " (no traits)"}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <div style={{ fontSize: "11px", color: "#888" }}>Traits come from the Strengths/Weaknesses entered on the recruit in Players → Recruits.</div>
              </>
            ) : (
              <>
                <select value={loadedPlayerId} onChange={(e) => loadPlayer(e.target.value, traitSource)} style={{ ...inputStyle, marginBottom: "6px" }}>
                  <option value="">{activePlayers.length ? "— Select a player —" : "Loading players…"}</option>
                  {playerOptions.map(({ year, players }) => (
                    <optgroup key={year} label={year}>
                      {players.map((p) => (
                        <option key={p.id} value={p.id}>{p.First} {p.Last} · {p.Position} · {p.School}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <div style={{ ...labelStyle, color: "#888" }}>Traits from</div>
                <select
                  value={traitSource}
                  onChange={(e) => { setTraitSource(e.target.value); if (loadedPlayerId) loadPlayer(loadedPlayerId, e.target.value); }}
                  style={inputStyle}
                >
                  {TRAIT_SOURCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </>
            )}
            {loadStatus && (
              <div style={{ fontSize: "11px", fontWeight: 700, marginTop: "4px", color: "#888" }}>{loadStatus}</div>
            )}
          </div>

          <div style={{ marginBottom: "14px" }}>
            <div style={{ ...labelStyle, color: "#888" }}>Position</div>
            <select value={position} onChange={(e) => changePosition(e.target.value)} style={inputStyle}>
              {positions.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <div style={{ fontSize: "11px", fontWeight: 700, marginTop: "3px", color: "#888" }}>
              {gradedCount} drafted {position}s have Strengths/Weaknesses — only those are compared
              ({LATEST_DRAFT_YEAR} picks use their community evaluations).
            </div>
          </div>

          <div style={sectionStyle}>Physical</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "14px" }}>
            {COMP_PHYSICAL_KEYS.map(renderMetric)}
          </div>
          <div style={sectionStyle}>Athletic</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "14px" }}>
            {COMP_ATHLETIC_KEYS.map(renderMetric)}
          </div>

          <div style={sectionStyle}>Strengths / Weaknesses</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "14px" }}>
            {Object.keys(traitGroups).length === 0 ? (
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#999", fontStyle: "italic" }}>No traits defined for {position}.</div>
            ) : [
              { kind: "Strengths", sel: strengths },
              { kind: "Weaknesses", sel: weaknesses },
            ].map(({ kind, sel }) => {
              const other = kind === "Strengths" ? weaknesses : strengths;
              return (
                <div key={kind}>
                  <div style={{ ...labelStyle, color: "#888" }}>{kind} (max 5)</div>
                  <details style={{ border: "2px solid #ddd", borderRadius: "6px" }}>
                    <summary style={{ cursor: "pointer", padding: "8px 10px", fontWeight: 700, fontSize: "13px", color: sel.length > 0 ? "#111" : "#999" }}>
                      {sel.length > 0 ? sel.join(", ") : "Select " + kind.toLowerCase()}
                    </summary>
                    <div style={{ padding: "8px 10px", borderTop: "2px solid #ddd" }}>
                      {Object.entries(traitGroups).map(([groupLabel, options]) => (
                        <div key={groupLabel} style={{ marginBottom: "8px" }}>
                          <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>
                            {groupLabel}
                          </div>
                          {options.map((trait) => {
                            const isOther = other.includes(trait);
                            return (
                              <label key={trait} style={{ display: "block", fontSize: "13px", padding: "3px 0", cursor: isOther ? "default" : "pointer", color: isOther ? "#ccc" : "#333" }}>
                                <input
                                  type="checkbox"
                                  checked={sel.includes(trait)}
                                  disabled={(!sel.includes(trait) && sel.length >= 5) || isOther}
                                  onChange={() => toggleTrait(trait, kind)}
                                  style={{ marginRight: "8px" }}
                                />
                                {trait}
                              </label>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </details>
                </div>
              );
            })}
            <div>
              <div style={{ ...labelStyle, color: "#888" }}>Trait weight</div>
              <select value={traitWeight} onChange={(e) => setTraitWeight(e.target.value)} style={inputStyle}>
                {TRAIT_WEIGHT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
          </div>

          <div style={sectionStyle}>Filter</div>
          <div style={{ ...labelStyle, color: "#888" }}>Height window</div>
          <select value={heightWindow} onChange={(e) => setHeightWindow(e.target.value)} style={inputStyle}>
            {HEIGHT_WINDOW_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {heightWindow && heightStat?.sd != null && (
            <div style={{ fontSize: "11px", fontWeight: 700, marginTop: "3px", color: "#888" }}>
              {position} height SD is {heightStat.sd.toFixed(2)}" — ±{(Number(heightWindow) * heightStat.sd).toFixed(2)}" of the entered height.
              {parsed.height?.value == null && " Only applies once a height is entered."}
            </div>
          )}

          <button
            onClick={runSearch}
            disabled={!canSearch}
            style={{
              width: "100%", marginTop: "14px", background: canSearch ? GOLD : "#ccc", color: "#fff", border: "none",
              borderRadius: "8px", padding: "11px", fontWeight: 900, fontSize: "13px",
              textTransform: "uppercase", letterSpacing: "0.06em", cursor: canSearch ? "pointer" : "not-allowed",
            }}
          >
            Find Matches
          </button>
          <button
            onClick={clearAll}
            style={{
              width: "100%", marginTop: "8px", background: "#fff", color: BLUE, border: "2px solid " + BLUE,
              borderRadius: "8px", padding: "8px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
            }}
          >
            Clear
          </button>
        </div>
      </div>

      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Matches
          </div>
          {submitted && (
            <div style={{ color: "rgba(255,255,255,0.7)", fontSize: "11px", fontWeight: 700 }}>
              {submitted.position} · {submittedMetrics.length} metric{submittedMetrics.length === 1 ? "" : "s"}
              {submittedTraits && ` + ${submitted.strengths.length + submitted.weaknesses.length} traits`}
              {submitted.heightWindowSd != null && submitted.values.height != null && ` · height ±${submitted.heightWindowSd} SD`}
            </div>
          )}
        </div>

        {!submitted ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Enter measurements and/or traits, then click Find Matches.
          </div>
        ) : results.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            No graded {submitted.position}s match — try widening the height window.
          </div>
        ) : (
          <>
            <div style={{ padding: "10px 16px", fontSize: "12px", fontWeight: 700, color: "#333", borderBottom: "1px solid #eee", display: "flex", gap: "14px", flexWrap: "wrap" }}>
              <span style={{ color: "#888" }}>Top {topTen.length} went:</span>
              {[1, 2, 3, 4, 5, 6, 7].filter((rd) => roundCounts[rd]).map((rd) => (
                <span key={rd}>R{rd} <span style={{ color: BLUE, fontWeight: 900 }}>×{roundCounts[rd]}</span></span>
              ))}
              <span style={{ color: "#888", marginLeft: "auto" }}>
                Cell color = distance from entry: <span style={{ color: zColor(0) }}>&lt;0.5 SD</span> · <span style={{ color: zColor(0.7) }}>&lt;1 SD</span> · <span style={{ color: zColor(2) }}>1+ SD</span>
              </span>
            </div>
            <div style={{ overflowX: "auto", maxHeight: "700px", overflowY: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: BLUE, position: "sticky", top: 0 }}>
                    <th style={{ ...th, textAlign: "left" }}>#</th>
                    <th style={{ ...th, textAlign: "left" }}>Player</th>
                    <th style={th}>Match</th>
                    <th style={th} title="Entered metrics (and traits, as one) this player also has on record">Data</th>
                    <th style={th}>Drafted</th>
                    {submittedMetrics.map((m) => <th key={m.key} style={th}>{m.label}</th>)}
                    {submittedTraits && <th style={{ ...th, textAlign: "left" }}>Traits</th>}
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ background: "#f4f7fb" }}>
                    <td style={{ ...td, textAlign: "left", color: "#888" }} colSpan={5}>Entered</td>
                    {submittedMetrics.map((m) => <td key={m.key} style={{ ...td, color: BLUE, fontWeight: 900 }}>{formatStatValue(m, submitted.values[m.key])}</td>)}
                    {submittedTraits && (
                      <td style={{ ...td, textAlign: "left", whiteSpace: "normal", minWidth: "220px", fontSize: "11px" }}>
                        {submitted.strengths.length > 0 && <div style={{ color: "#2e7d32" }}>+ {submitted.strengths.join(", ")}</div>}
                        {submitted.weaknesses.length > 0 && <div style={{ color: "#c0392b" }}>− {submitted.weaknesses.join(", ")}</div>}
                      </td>
                    )}
                  </tr>
                  {results.map((r, i) => (
                    <tr key={r.record.id || r.record.Slug || i}>
                      <td style={{ ...td, textAlign: "left", color: "#888" }}>{i + 1}</td>
                      <td style={{ ...td, textAlign: "left" }}>
                        <div style={{ color: BLUE, fontWeight: 900 }}>{r.record.Player || `${r.record.First || ""} ${r.record.Last || ""}`.trim()}</div>
                        <div style={{ color: "#888", fontSize: "11px" }}>{r.record.School}</div>
                      </td>
                      <td style={{ ...td, fontWeight: 900 }}>{r.similarity.toFixed(1)}%</td>
                      <td style={{ ...td, color: r.shared < r.entered ? "#b7791f" : "#888" }}>{r.shared}/{r.entered}</td>
                      <td style={td}>
                        <div>{r.record.Year} · R{parseInt(r.record.Round, 10)}{r.record.Pick ? ` #${r.record.Pick}` : ""}</div>
                        <div style={{ color: "#888", fontSize: "11px" }}>{r.record["NFL Team"]}</div>
                      </td>
                      {submittedMetrics.map((m) => {
                        const z = r.breakdown[m.key];
                        // breakdown z is (entry - candidate) / SD; flipped
                        // here so the tooltip reads from the candidate's
                        // side ("+0.40 SD" = candidate is higher).
                        return (
                          <td key={m.key} style={{ ...td, color: z == null ? "#ccc" : zColor(z) }} title={z == null ? "Not measured" : `${-z >= 0 ? "+" : ""}${(-z).toFixed(2)} SD vs. entry`}>
                            {z == null ? "—" : formatStatValue(m, r.values[m.key])}
                          </td>
                        );
                      })}
                      {submittedTraits && (
                        <td
                          style={{ ...td, textAlign: "left", whiteSpace: "normal", minWidth: "220px", fontSize: "11px" }}
                          title={r.traits ? `Strengths: ${r.traits.strengths.join(", ") || "—"}\nWeaknesses: ${r.traits.weaknesses.join(", ") || "—"}` : ""}
                        >
                          {!r.traits ? <span style={{ color: "#ccc" }}>No traits recorded</span> : (
                            <>
                              <span style={{ fontWeight: 900, color: BLUE }}>{Math.round(r.traits.score * 100)}%</span>
                              {r.record.TraitSource === "community" && (
                                <span style={{ color: "#888", fontWeight: 700 }}> · community ({r.record.EvalCount} eval{r.record.EvalCount === 1 ? "" : "s"})</span>
                              )}
                              {r.traits.sharedStrengths.length > 0 && <div style={{ color: "#2e7d32" }}>+ {r.traits.sharedStrengths.join(", ")}</div>}
                              {r.traits.sharedWeaknesses.length > 0 && <div style={{ color: "#c0392b" }}>− {r.traits.sharedWeaknesses.join(", ")}</div>}
                              {r.traits.conflicts.length > 0 && <div style={{ color: "#999", textDecoration: "line-through" }}>{r.traits.conflicts.join(", ")}</div>}
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Traits — the actual `traits/{Position}` + `traits/Generic` docs every
// Strengths/Weaknesses picker in this app reads from (PlayerProfile's real
// evaluation form, RecruitsSection's Scouting Grades, HistoricalSection's
// Retro Grade above). This is the one place those trait *options* — the
// checkbox list itself — get authored; everywhere else only *selects from*
// what's defined here. Doc id is the position group (DB, DL, EDGE, LB, OL,
// QB, RB, TE, WR — matching every existing fetch's plain
// `doc(db, "traits", position)`, no gradeGroupForPosition-style mapping —
// plus "Generic", which every position's picker shows alongside its own
// position-specific group). Each doc is just `{ position, traits: [...] }`
// — a flat string array, kept sorted for a predictable list. ──
function TraitsSection() {
  const [groups, setGroups] = useState([]); // [{ id, traits: [] }]
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null); // { id, isNew } | { id }
  const [formTraits, setFormTraits] = useState([]);
  const [newGroupId, setNewGroupId] = useState("");
  const [newTraitInput, setNewTraitInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [removing, setRemoving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const fetchGroups = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, "traits"));
        const data = snap.docs.map((d) => ({ id: d.id, traits: (d.data().traits || []).slice().sort() }));
        data.sort((a, b) => a.id.localeCompare(b.id));
        setGroups(data);
      } catch (e) {
        console.error("Admin traits fetch error:", e);
        setGroups([]);
      } finally {
        setLoading(false);
      }
    };
    fetchGroups();
  }, []);

  const isNew = selected?.isNew;

  const selectGroup = (g) => {
    setSelected(g);
    setFormTraits([...g.traits]);
    setNewTraitInput("");
    setSaveMessage("");
    setConfirmDelete(false);
  };

  const startNewGroup = () => {
    setSelected({ isNew: true });
    setFormTraits([]);
    setNewGroupId("");
    setNewTraitInput("");
    setSaveMessage("");
    setConfirmDelete(false);
  };

  const addTrait = () => {
    const t = newTraitInput.trim();
    if (!t) return;
    if (formTraits.some((x) => x.toLowerCase() === t.toLowerCase())) { setNewTraitInput(""); return; }
    setFormTraits((prev) => [...prev, t].sort());
    setNewTraitInput("");
  };
  const removeTrait = (t) => setFormTraits((prev) => prev.filter((x) => x !== t));

  const handleSave = async () => {
    const docId = (isNew ? newGroupId : selected?.id || "").trim();
    if (!docId) {
      setSaveMessage("Failed: enter a position (e.g. \"QB\") or \"Generic\".");
      return;
    }
    setSaving(true);
    setSaveMessage("");
    try {
      await setDoc(doc(db, "traits", docId), { position: docId, traits: formTraits });
      const nextGroup = { id: docId, traits: formTraits };
      setGroups((prev) => {
        const next = prev.filter((g) => g.id !== docId);
        next.push(nextGroup);
        next.sort((a, b) => a.id.localeCompare(b.id));
        return next;
      });
      setSelected(nextGroup);
      setSaveMessage(isNew ? "Group created." : "Saved.");
    } catch (e) {
      console.error("Admin traits save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selected || isNew) return;
    setRemoving(true);
    try {
      await deleteDoc(doc(db, "traits", selected.id));
      setGroups((prev) => prev.filter((g) => g.id !== selected.id));
      setSelected(null);
      setFormTraits([]);
    } catch (e) {
      console.error("Admin traits delete error:", e);
      setSaveMessage("Failed to delete — check console.");
    } finally {
      setRemoving(false);
      setConfirmDelete(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading" size={28} minHeight="100px" />;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Traits
          </div>
          <button
            onClick={startNewGroup}
            style={{
              marginLeft: "auto", background: GOLD, color: "#fff", border: "none",
              borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
            }}
          >
            + New
          </button>
        </div>
        {groups.length === 0 ? (
          <div style={{ padding: "30px 16px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            No trait groups yet.
          </div>
        ) : (
          <div>
            {groups.map((g) => {
              const isSelected = !isNew && selected?.id === g.id;
              return (
                <div
                  key={g.id}
                  onClick={() => selectGroup(g)}
                  style={{
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                    display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <span style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>{g.id}</span>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "#999", flexShrink: 0 }}>{g.traits.length}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {isNew ? "New Group" : selected ? selected.id : "Select a Group"}
          </div>
        </div>

        {!selected ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a group from the list to edit its traits, or "+ New" to add a position that doesn't have one yet.
          </div>
        ) : (
          <div style={{ padding: "16px" }}>
            {isNew && (
              <div style={{ marginBottom: "14px" }}>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>
                  Position (or "Generic")
                </div>
                <input
                  value={newGroupId}
                  onChange={(e) => setNewGroupId(e.target.value)}
                  placeholder="e.g. QB"
                  style={inputStyle}
                />
              </div>
            )}

            <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "8px" }}>
              Traits ({formTraits.length})
            </div>
            {formTraits.length === 0 ? (
              <div style={{ padding: "16px", textAlign: "center", color: "#bbb", fontStyle: "italic", fontSize: "13px", border: "2px dashed #eee", borderRadius: "8px", marginBottom: "14px" }}>
                No traits yet — add one below.
              </div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "14px" }}>
                {formTraits.map((t) => (
                  <span
                    key={t}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: "6px",
                      background: "#eef2f7", border: "1px solid #ddd", borderRadius: "14px",
                      padding: "5px 6px 5px 12px", fontSize: "12px", fontWeight: 700, color: "#333",
                    }}
                  >
                    {t}
                    <button
                      onClick={() => removeTrait(t)}
                      title={`Remove "${t}"`}
                      style={{
                        background: "#ccc", color: "#fff", border: "none", borderRadius: "50%",
                        width: "16px", height: "16px", fontSize: "11px", lineHeight: 1, fontWeight: 900,
                        cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
              <input
                value={newTraitInput}
                onChange={(e) => setNewTraitInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTrait(); } }}
                placeholder="Add a trait..."
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                onClick={addTrait}
                style={{
                  background: BLUE, color: "#fff", border: "none", borderRadius: "8px",
                  padding: "0 16px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase",
                  letterSpacing: "0.04em", cursor: "pointer",
                }}
              >
                Add
              </button>
            </div>

            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                width: "100%",
                background: BLUE, color: "#fff", border: "2px solid " + GOLD,
                borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving ? "default" : "pointer",
                opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? "Saving..." : isNew ? "Create Group" : "Save Changes"}
            </button>

            {!isNew && (
              confirmDelete ? (
                <div style={{ marginTop: "10px", display: "flex", gap: "8px" }}>
                  <button
                    onClick={handleDelete}
                    disabled={removing}
                    style={{
                      flex: 1, background: "#c0392b", color: "#fff", border: "none",
                      borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.06em", cursor: removing ? "default" : "pointer",
                    }}
                  >
                    {removing ? "Deleting..." : "Confirm Delete"}
                  </button>
                  <button
                    onClick={() => setConfirmDelete(false)}
                    style={{
                      flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd",
                      borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmDelete(true)}
                  style={{
                    width: "100%", marginTop: "8px",
                    background: "#fff", color: "#c0392b", border: "2px solid #c0392b",
                    borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                    textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                  }}
                >
                  Delete Group
                </button>
              )
            )}

            {saveMessage && (
              <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Dummy Content — admin-authored evaluations and We-Pick predictions
// that are written into the exact same collections/fields a real user's
// would be, so every read path (Public Evaluations feed, Community Grade
// average, GamePage.js's public picks feed) treats them identically to
// real content. The only things that differ from a real user's own: the
// admin picks the display username by hand instead of it coming from a
// real account, and admin can delete one at any time with no lock/timing
// rule in the way. Each dummy gets its own client-generated Firestore id
// standing in for a real Firebase Auth uid (via an empty doc(collection())
// call, which mints a random id with no network round trip) — nothing else
// in the app can tell the difference. Every dummy doc is tagged
// `isDummy: true`, purely so this admin UI can find its own dummies again
// without touching real users' records — nothing else reads that field. ──
const NFL_TEAM_NAMES = [
  "Arizona Cardinals","Atlanta Falcons","Baltimore Ravens","Buffalo Bills","Carolina Panthers","Chicago Bears",
  "Cincinnati Bengals","Cleveland Browns","Dallas Cowboys","Denver Broncos","Detroit Lions","Green Bay Packers",
  "Houston Texans","Indianapolis Colts","Jacksonville Jaguars","Kansas City Chiefs","Las Vegas Raiders",
  "Los Angeles Chargers","Los Angeles Rams","Miami Dolphins","Minnesota Vikings","New England Patriots",
  "New Orleans Saints","New York Giants","New York Jets","Philadelphia Eagles","Pittsburgh Steelers",
  "San Francisco 49ers","Seattle Seahawks","Tampa Bay Buccaneers","Tennessee Titans","Washington Commanders",
];
const EVAL_GRADE_OPTIONS = ["Watchlist", ...Object.keys(gradeScale)];

const DUMMY_TABS = [
  { key: "evaluations", label: "Evaluations" },
  { key: "predictions", label: "Predictions" },
];

function DummySection() {
  const [tab, setTab] = useState("evaluations");
  return (
    <div>
      <div style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
        {DUMMY_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              padding: "8px 18px", fontWeight: 900, fontSize: "13px",
              textTransform: "uppercase", letterSpacing: "0.05em",
              border: "2px solid " + BLUE, borderRadius: "8px", cursor: "pointer",
              background: tab === t.key ? BLUE : "#fff",
              color: tab === t.key ? "#fff" : BLUE,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "evaluations" ? <DummyEvaluationsSection /> : <DummyPredictionsSection />}
    </div>
  );
}

const BLANK_DUMMY_EVAL_FORM = { username: "", grade: "", visibility: "public", strengths: [], weaknesses: [], nflFit: "", evaluation: "" };

function DummyEvaluationsSection() {
  const [allPlayers, setAllPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  // Same player-picker filters (and same defaults — 2026 hidden unless
  // explicitly selected) as PlayerDataSection's own player list, so finding
  // who to add a dummy evaluation for works identically to finding who to
  // edit there.
  const [schoolOptions, setSchoolOptions] = useState([]);
  const [selectedSchools, setSelectedSchools] = useState([]);
  const [selectedYears, setSelectedYears] = useState([]);
  const [selectedPositions, setSelectedPositions] = useState([]);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [dummyEvals, setDummyEvals] = useState([]);
  const [evalsLoading, setEvalsLoading] = useState(false);
  const [traitGroups, setTraitGroups] = useState({});
  const [editingId, setEditingId] = useState(null); // null while browsing, "" for a brand-new one, or the dummy's id
  const [formState, setFormState] = useState(BLANK_DUMMY_EVAL_FORM);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [removingId, setRemovingId] = useState("");

  useEffect(() => {
    const fetchPlayers = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, "players"));
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        data.sort((a, b) => (a.Last || "").localeCompare(b.Last || ""));
        setAllPlayers(data);
      } catch (e) {
        console.error("Admin dummy evals players fetch error:", e);
        setAllPlayers([]);
      } finally {
        setLoading(false);
      }
    };
    fetchPlayers();
  }, []);

  useEffect(() => {
    const fetchSchools = async () => {
      try {
        const snap = await getDocs(collection(db, "schools"));
        setSchoolOptions(snap.docs.map((d) => d.data().School).filter(Boolean).sort());
      } catch (e) {
        console.error("Admin dummy evals schools fetch error:", e);
        setSchoolOptions([]);
      }
    };
    fetchSchools();
  }, []);

  // Same traits/{Position} + traits/Generic source every real Strengths/
  // Weaknesses picker in this app reads from (PlayerProfile.js's own eval
  // form included), so a dummy eval offers the identical option set a real
  // scout would see for this player's Position.
  useEffect(() => {
    const position = selectedPlayer?.Position;
    if (!position) { setTraitGroups({}); return; }
    const fetchTraits = async () => {
      try {
        const [posSnap, genSnap] = await Promise.all([
          getDoc(doc(db, "traits", position)),
          getDoc(doc(db, "traits", "Generic")),
        ]);
        const g = {};
        if (posSnap.exists()) g["Position Specific"] = (posSnap.data().traits || []).sort();
        // Kickers/punters skip the Generic pool — see PlayerProfile.js.
        if (genSnap.exists() && position !== "K" && position !== "P") g["Generic"] = (genSnap.data().traits || []).sort();
        setTraitGroups(g);
      } catch (e) {
        console.error("Admin dummy evals traits fetch error:", e);
        setTraitGroups({});
      }
    };
    fetchTraits();
  }, [selectedPlayer?.Position]);

  // Same Position-filter pool logic as PlayerDataSection's own
  // allPositions — 2026 excluded from the pool unless it's explicitly one
  // of the selected years, so the option list matches whichever years are
  // actually in view.
  const allPositions = useMemo(() => {
    const pool = allPlayers.filter((p) => selectedYears.length === 0 ? p.Eligible !== "2026" : selectedYears.includes(p.Eligible));
    const set = [...new Set(pool.map((p) => p.Position).filter(Boolean))];
    return set.sort((a, b) => {
      const ai = POSITION_ORDER.indexOf(a);
      const bi = POSITION_ORDER.indexOf(b);
      if (ai === -1 && bi === -1) return a.localeCompare(b);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });
  }, [allPlayers, selectedYears]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPlayers.filter((p) => {
      if (selectedYears.length === 0) {
        if (p.Eligible === "2026") return false;
      } else if (!selectedYears.includes(p.Eligible)) return false;
      if (selectedSchools.length > 0 && !selectedSchools.includes(p.School)) return false;
      if (selectedPositions.length > 0 && !selectedPositions.includes(p.Position)) return false;
      if (q) {
        const matches = ((p.First || "") + " " + (p.Last || "")).toLowerCase().includes(q) || (p.School || "").toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [allPlayers, searchQuery, selectedSchools, selectedYears, selectedPositions]);

  const fetchDummyEvals = async (playerId) => {
    setEvalsLoading(true);
    try {
      const snap = await getDocs(collection(db, "players", playerId, "evaluations"));
      const canonical = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => e.isDummy);
      // A private dummy's written evaluation lives only on its users/ mirror
      // (see utils/evaluationCopies.js), so editing pulls it from there.
      const dummies = await Promise.all(canonical.map(async (e) => {
        if (e.visibility === "public") return e;
        const m = await getDoc(doc(db, "users", e.id, "evaluations", playerId));
        return m.exists() ? { ...e, evaluation: m.data().evaluation || "" } : e;
      }));
      // Username lives on the companion users/{dummyUid} doc, same place
      // PlayerProfile.js's own public-feed username lookup reads it from —
      // batch-fetched here purely so this list can show it without a
      // second round trip per row later.
      const userDocs = await Promise.all(dummies.map((e) => getDoc(doc(db, "users", e.id))));
      const withNames = dummies.map((e, i) => ({ ...e, _username: userDocs[i].exists() ? (userDocs[i].data().username || "") : "" }));
      withNames.sort((a, b) => (a._username || "").localeCompare(b._username || ""));
      setDummyEvals(withNames);
    } catch (e) {
      console.error("Admin dummy evals fetch error:", e);
      setDummyEvals([]);
    } finally {
      setEvalsLoading(false);
    }
  };

  const selectPlayer = (p) => {
    setSelectedPlayer(p);
    setEditingId(null);
    setFormState(BLANK_DUMMY_EVAL_FORM);
    setSaveMessage("");
    fetchDummyEvals(p.id);
  };

  const startNew = () => {
    setEditingId("");
    setFormState(BLANK_DUMMY_EVAL_FORM);
    setSaveMessage("");
  };

  const startEdit = (ev) => {
    setEditingId(ev.id);
    setFormState({
      username: ev._username || "",
      grade: ev.grade || "",
      visibility: ev.visibility || "public",
      strengths: ev.strengths || [],
      weaknesses: ev.weaknesses || [],
      nflFit: ev.nflFit || "",
      evaluation: ev.evaluation || "",
    });
    setSaveMessage("");
  };

  const handleFieldChange = (field, value) => setFormState((prev) => ({ ...prev, [field]: value }));

  const handleToggleTrait = (trait, kind) => {
    const otherKind = kind === "strengths" ? "weaknesses" : "strengths";
    setFormState((prev) => {
      const current = prev[kind] || [];
      const other = prev[otherKind] || [];
      if (other.includes(trait)) return prev;
      if (current.includes(trait)) return { ...prev, [kind]: current.filter((t) => t !== trait) };
      if (current.length >= 5) return prev;
      return { ...prev, [kind]: [...current, trait] };
    });
  };

  const handleSave = async () => {
    if (!selectedPlayer) return;
    if (!formState.username.trim()) { setSaveMessage("Failed: a display username is required."); return; }
    if (!formState.grade) { setSaveMessage("Failed: a grade is required."); return; }
    setSaving(true);
    setSaveMessage("");
    try {
      // A brand-new dummy mints its own id the same way Firestore's own
      // addDoc would, but synchronously and without writing anything yet —
      // this becomes the dummy's stand-in "uid" everywhere below.
      const dummyUid = editingId || doc(collection(db, "players", selectedPlayer.id, "evaluations")).id;
      // First Evaluated survives an edit (the setDocs below overwrite).
      const editing = editingId ? dummyEvals.find((e) => e.id === editingId) : null;
      const evalData = {
        uid: dummyUid, playerId: selectedPlayer.id,
        playerName: `${selectedPlayer.First || ""} ${selectedPlayer.Last || ""}`.trim(),
        grade: formState.grade, strengths: formState.strengths, weaknesses: formState.weaknesses,
        nflFit: formState.nflFit, evaluation: formState.evaluation, visibility: formState.visibility,
        gameNotes: [], isDummy: true,
        firstEvaluatedAt: editing?.firstEvaluatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await Promise.all([
        setDoc(doc(db, "users", dummyUid), { username: formState.username.trim(), verified: false, isDummy: true, updatedAt: serverTimestamp() }, { merge: true }),
        setDoc(doc(db, "players", selectedPlayer.id, "evaluations", dummyUid), canonicalEvalData(evalData)),
        setDoc(doc(db, "users", dummyUid, "evaluations", selectedPlayer.id), evalData),
      ]);
      setEditingId(null);
      setFormState(BLANK_DUMMY_EVAL_FORM);
      setSaveMessage("Saved.");
      fetchDummyEvals(selectedPlayer.id);
    } catch (e) {
      console.error("Admin dummy eval save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  // No lock/timing rule to route around here (that's the whole point) —
  // one confirm, then all three docs (the eval itself, its users/ mirror,
  // and the synthetic users/{dummyUid} doc that only ever existed for this
  // dummy's username) go together.
  const handleDelete = async (dummyUid) => {
    if (!selectedPlayer) return;
    if (!window.confirm("Delete this dummy evaluation? This cannot be undone.")) return;
    setRemovingId(dummyUid);
    try {
      await Promise.all([
        deleteDoc(doc(db, "players", selectedPlayer.id, "evaluations", dummyUid)),
        deleteDoc(doc(db, "users", dummyUid, "evaluations", selectedPlayer.id)),
        deleteDoc(doc(db, "users", dummyUid)),
      ]);
      setDummyEvals((prev) => prev.filter((e) => e.id !== dummyUid));
      if (editingId === dummyUid) { setEditingId(null); setFormState(BLANK_DUMMY_EVAL_FORM); }
    } catch (e) {
      console.error("Admin dummy eval delete error:", e);
      alert("Failed to delete — check console.");
    } finally {
      setRemovingId("");
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 420px", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Pick a Player
          </div>
        </div>
        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee", display: "flex", flexDirection: "column", gap: "10px" }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search player or school..."
            style={{ width: "100%", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 12px", fontWeight: 700, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
          />
          <DropdownChecklist title="School" options={schoolOptions} selected={selectedSchools} setSelected={setSelectedSchools} />
          <div>
            <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "5px" }}>
              Eligible Year
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
              {[...ACTIVE_YEARS, "2026"].map((yr) => {
                const isArchive = yr === "2026";
                const active = selectedYears.includes(yr);
                return (
                  <button
                    key={yr}
                    onClick={() => setSelectedYears((prev) => prev.includes(yr) ? prev.filter((y) => y !== yr) : [...prev, yr])}
                    title={isArchive ? "2026 — completed draft class, not shown by default" : undefined}
                    style={{
                      padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.04em",
                      border: "2px solid " + (isArchive ? "#7a5c00" : GOLD), borderRadius: "20px", cursor: "pointer",
                      background: active ? (isArchive ? "#7a5c00" : BLUE) : "#fff",
                      color: active ? "#fff" : (isArchive ? "#7a5c00" : BLUE),
                      whiteSpace: "nowrap", transition: "background 0.15s, color 0.15s",
                    }}
                  >
                    {isArchive ? "📦 2026" : yr}
                  </button>
                );
              })}
            </div>
          </div>
          <FilterBar label="Position" options={allPositions} selected={selectedPositions} setSelected={setSelectedPositions} />
        </div>
        {loading ? (
          <LoadingSpinner label="Loading" size={28} minHeight="100px" />
        ) : filtered.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No players match.</div>
        ) : (
          <div style={{ maxHeight: "600px", overflowY: "auto" }}>
            <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
              {filtered.length} player{filtered.length !== 1 ? "s" : ""}
            </div>
            {filtered.map((p) => {
              const isSelected = selectedPlayer?.id === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => selectPlayer(p)}
                  style={{
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>{p.First} {p.Last}</div>
                  <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "2px" }}>{p.Position || "—"} · {p.School || "—"}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {selectedPlayer ? `${selectedPlayer.First} ${selectedPlayer.Last}` : "Select a Player"}
          </div>
        </div>

        {!selectedPlayer ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a player to view or add their dummy evaluations.
          </div>
        ) : (
          <div style={{ padding: "16px", maxHeight: "760px", overflowY: "auto" }}>
            {evalsLoading ? (
              <LoadingSpinner label="Loading" size={24} minHeight="60px" />
            ) : dummyEvals.length > 0 && (
              <div style={{ marginBottom: "16px", display: "flex", flexDirection: "column", gap: "8px" }}>
                {dummyEvals.map((ev) => {
                  const gd = gradeBadgeInfo(ev.grade);
                  return (
                    <div key={ev.id} style={{ border: "2px solid #eee", borderRadius: "8px", padding: "8px 10px", display: "flex", alignItems: "center", gap: "10px" }}>
                      <div style={{ flexShrink: 0, width: "34px", height: "28px", borderRadius: "5px", background: gd.bg, border: `2px solid ${gd.border}`, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: "11px", fontWeight: 900 }}>
                        {gd.short}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 900, fontSize: "13px", color: "#333", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {ev._username || "(no username)"}
                        </div>
                        <div style={{ fontSize: "11px", color: "#999", fontWeight: 700 }}>{ev.visibility === "public" ? "🌍 Public" : "🔒 Private"}</div>
                      </div>
                      <button onClick={() => startEdit(ev)} style={{ background: "#fff", border: "2px solid " + BLUE, color: BLUE, borderRadius: "6px", padding: "5px 10px", fontWeight: 900, fontSize: "11px", cursor: "pointer" }}>Edit</button>
                      <button
                        onClick={() => handleDelete(ev.id)}
                        disabled={removingId === ev.id}
                        style={{ background: "#fff", border: "2px solid #c0392b", color: "#c0392b", borderRadius: "6px", padding: "5px 10px", fontWeight: 900, fontSize: "11px", cursor: removingId === ev.id ? "default" : "pointer", opacity: removingId === ev.id ? 0.6 : 1 }}
                      >
                        {removingId === ev.id ? "..." : "Delete"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {editingId === null ? (
              <button
                onClick={startNew}
                style={{ width: "100%", background: BLUE, color: "#fff", border: "2px solid " + GOLD, borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer" }}
              >
                + Add Dummy Evaluation
              </button>
            ) : (
              <div style={{ borderTop: "2px solid #eee", paddingTop: "14px" }}>
                <FieldGroup>
                  <FieldRow label="Display Username">
                    <input value={formState.username} onChange={(e) => handleFieldChange("username", e.target.value)} placeholder="Shown wherever this eval appears" style={inputStyle} />
                  </FieldRow>
                  <FieldRow label="Grade">
                    <select value={formState.grade} onChange={(e) => handleFieldChange("grade", e.target.value)} style={inputStyle}>
                      <option value="">Select a grade</option>
                      {EVAL_GRADE_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </FieldRow>
                  <FieldRow label="Visibility">
                    <select value={formState.visibility} onChange={(e) => handleFieldChange("visibility", e.target.value)} style={inputStyle}>
                      <option value="public">🌍 Public</option>
                      <option value="private">🔒 Private</option>
                    </select>
                  </FieldRow>
                  {!selectedPlayer.Position ? (
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#999", fontStyle: "italic" }}>This player has no Position set, so Strengths/Weaknesses have no options.</div>
                  ) : [
                    { label: "Strengths", kind: "strengths" },
                    { label: "Weaknesses", kind: "weaknesses" },
                  ].map(({ label, kind }) => {
                    const sel = formState[kind] || [];
                    return (
                      <div key={kind}>
                        <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>{label} (max 5)</div>
                        <details style={{ border: "2px solid #ddd", borderRadius: "6px" }}>
                          <summary style={{ cursor: "pointer", padding: "8px 10px", fontWeight: 700, fontSize: "13px", color: sel.length > 0 ? "#111" : "#999" }}>
                            {sel.length > 0 ? sel.join(", ") : "Select " + label.toLowerCase()}
                          </summary>
                          <div style={{ padding: "8px 10px", borderTop: "2px solid #ddd" }}>
                            {Object.entries(traitGroups).map(([groupLabel, options]) => (
                              <div key={groupLabel} style={{ marginBottom: "8px" }}>
                                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>{groupLabel}</div>
                                {options.map((trait) => {
                                  const otherKind = kind === "strengths" ? "weaknesses" : "strengths";
                                  const isOther = (formState[otherKind] || []).includes(trait);
                                  return (
                                    <label key={trait} style={{ display: "block", fontSize: "13px", padding: "3px 0", cursor: isOther ? "default" : "pointer", color: isOther ? "#ccc" : "#333" }}>
                                      <input
                                        type="checkbox"
                                        checked={sel.includes(trait)}
                                        disabled={(!sel.includes(trait) && sel.length >= 5) || isOther}
                                        onChange={() => handleToggleTrait(trait, kind)}
                                        style={{ marginRight: "8px" }}
                                      />
                                      {trait}
                                    </label>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        </details>
                      </div>
                    );
                  })}
                  <FieldRow label="NFL Fit">
                    <select value={formState.nflFit} onChange={(e) => handleFieldChange("nflFit", e.target.value)} style={inputStyle}>
                      <option value="">Select an NFL team</option>
                      {NFL_TEAM_NAMES.map((team) => <option key={team} value={team}>{team}</option>)}
                    </select>
                  </FieldRow>
                  <FieldRow label="Evaluation">
                    <textarea
                      value={formState.evaluation}
                      onChange={(e) => handleFieldChange("evaluation", e.target.value)}
                      placeholder="Scouting take — only shown in the Public Evaluations feed when Visibility is Public and this isn't blank."
                      style={{ ...inputStyle, height: "90px", resize: "vertical", fontFamily: "inherit" }}
                    />
                  </FieldRow>
                </FieldGroup>
                <div style={{ display: "flex", gap: "8px", marginTop: "14px" }}>
                  <button
                    onClick={() => { setEditingId(null); setFormState(BLANK_DUMMY_EVAL_FORM); setSaveMessage(""); }}
                    style={{ flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd", borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    style={{ flex: 2, background: BLUE, color: "#fff", border: "2px solid " + GOLD, borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1 }}
                  >
                    {saving ? "Saving..." : editingId ? "Save Changes" : "Create Evaluation"}
                  </button>
                </div>
                {saveMessage && (
                  <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                    {saveMessage}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const BLANK_DUMMY_PICK_FORM = { username: "", awayScore: "", homeScore: "", prediction: "", ranked: false, visibility: "public" };

function DummyPredictionsSection() {
  const [allGames, setAllGames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedWeek, setSelectedWeek] = useState("");
  const [selectedGame, setSelectedGame] = useState(null);
  const [dummyPicks, setDummyPicks] = useState([]);
  const [picksLoading, setPicksLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formState, setFormState] = useState(BLANK_DUMMY_PICK_FORM);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [removingId, setRemovingId] = useState("");

  useEffect(() => {
    const fetchGames = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, "schedule26"));
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setAllGames(data);
        const weeks = Array.from(new Set(data.map((g) => g.Week).filter(Boolean))).sort((a, b) => weekNumber(a) - weekNumber(b));
        if (weeks.length > 0) setSelectedWeek(weeks[0]);
      } catch (e) {
        console.error("Admin dummy picks games fetch error:", e);
        setAllGames([]);
      } finally {
        setLoading(false);
      }
    };
    fetchGames();
  }, []);

  const weekOptions = useMemo(
    () => Array.from(new Set(allGames.map((g) => g.Week).filter(Boolean))).sort((a, b) => weekNumber(a) - weekNumber(b)),
    [allGames]
  );

  const gamesForWeek = useMemo(
    () => allGames.filter((g) => g.Week === selectedWeek).sort((a, b) => (gameSortMs(a) - gameSortMs(b)) || (a.Home || "").localeCompare(b.Home || "")),
    [allGames, selectedWeek]
  );

  const fetchDummyPicks = async (gameId) => {
    setPicksLoading(true);
    try {
      const snap = await getDocs(collection(db, "schedule26", gameId, "picks"));
      const dummies = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.isDummy);
      dummies.sort((a, b) => (a.displayName || "").localeCompare(b.displayName || ""));
      setDummyPicks(dummies);
    } catch (e) {
      console.error("Admin dummy picks fetch error:", e);
      setDummyPicks([]);
    } finally {
      setPicksLoading(false);
    }
  };

  const selectGame = (g) => {
    setSelectedGame(g);
    setEditingId(null);
    setFormState(BLANK_DUMMY_PICK_FORM);
    setSaveMessage("");
    fetchDummyPicks(g.id);
  };

  const startNew = () => {
    setEditingId("");
    setFormState(BLANK_DUMMY_PICK_FORM);
    setSaveMessage("");
  };

  const startEdit = (p) => {
    setEditingId(p.id);
    setFormState({
      username: p.displayName || "",
      awayScore: p.awayScore != null ? String(p.awayScore) : "",
      homeScore: p.homeScore != null ? String(p.homeScore) : "",
      prediction: p.prediction || "",
      ranked: !!p.ranked,
      visibility: p.visibility || "public",
    });
    setSaveMessage("");
  };

  const handleFieldChange = (field, value) => setFormState((prev) => ({ ...prev, [field]: value }));

  const handleSave = async () => {
    if (!selectedGame) return;
    if (!formState.username.trim()) { setSaveMessage("Failed: a display username is required."); return; }
    const a = Math.max(0, Math.min(99, Math.round(Number(formState.awayScore))));
    const h = Math.max(0, Math.min(99, Math.round(Number(formState.homeScore))));
    if (formState.awayScore === "" || formState.homeScore === "" || isNaN(a) || isNaN(h)) {
      setSaveMessage("Failed: enter both scores.");
      return;
    }
    if (a === h) { setSaveMessage("Failed: scores can't tie — every game has a winner."); return; }
    setSaving(true);
    setSaveMessage("");
    try {
      // No companion users/{dummyUid} doc needed here the way evaluations
      // need one — GamePage.js's public picks feed already falls back to
      // this payload's own displayName whenever a pick's uid has no real
      // live users/ doc, which a synthetic dummy uid never will.
      const dummyUid = editingId || doc(collection(db, "schedule26", selectedGame.id, "picks")).id;
      const payload = {
        uid: dummyUid, displayName: formState.username.trim(), pickType: "score",
        pickedTeam: a > h ? "away" : "home", awayScore: a, homeScore: h,
        prediction: formState.prediction.trim(), ranked: formState.ranked, visibility: formState.visibility,
        isDummy: true, updatedAt: serverTimestamp(),
      };
      await Promise.all([
        setDoc(doc(db, "schedule26", selectedGame.id, "picks", dummyUid), payload),
        setDoc(doc(db, "users", dummyUid, "picks", selectedGame.id), payload),
      ]);
      setEditingId(null);
      setFormState(BLANK_DUMMY_PICK_FORM);
      setSaveMessage("Saved.");
      fetchDummyPicks(selectedGame.id);
    } catch (e) {
      console.error("Admin dummy pick save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (dummyUid) => {
    if (!selectedGame) return;
    if (!window.confirm("Delete this dummy prediction? This cannot be undone.")) return;
    setRemovingId(dummyUid);
    try {
      await Promise.all([
        deleteDoc(doc(db, "schedule26", selectedGame.id, "picks", dummyUid)),
        deleteDoc(doc(db, "users", dummyUid, "picks", selectedGame.id)),
      ]);
      setDummyPicks((prev) => prev.filter((p) => p.id !== dummyUid));
      if (editingId === dummyUid) { setEditingId(null); setFormState(BLANK_DUMMY_PICK_FORM); }
    } catch (e) {
      console.error("Admin dummy pick delete error:", e);
      alert("Failed to delete — check console.");
    } finally {
      setRemovingId("");
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 420px", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Pick a Game
          </div>
        </div>
        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee" }}>
          <select value={selectedWeek} onChange={(e) => setSelectedWeek(e.target.value)} style={inputStyle}>
            {weekOptions.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </div>
        {loading ? (
          <LoadingSpinner label="Loading" size={28} minHeight="100px" />
        ) : gamesForWeek.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No games this week.</div>
        ) : (
          <div style={{ maxHeight: "600px", overflowY: "auto" }}>
            {gamesForWeek.map((g) => {
              const isSelected = selectedGame?.id === g.id;
              return (
                <div
                  key={g.id}
                  onClick={() => selectGame(g)}
                  style={{
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>{g.Away} @ {g.Home}</div>
                  <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "2px" }}>{formatTime12h(g.Time) || "TBD"}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {selectedGame ? `${selectedGame.Away} @ ${selectedGame.Home}` : "Select a Game"}
          </div>
        </div>

        {!selectedGame ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a game to view or add its dummy predictions.
          </div>
        ) : (
          <div style={{ padding: "16px", maxHeight: "760px", overflowY: "auto" }}>
            {picksLoading ? (
              <LoadingSpinner label="Loading" size={24} minHeight="60px" />
            ) : dummyPicks.length > 0 && (
              <div style={{ marginBottom: "16px", display: "flex", flexDirection: "column", gap: "8px" }}>
                {dummyPicks.map((p) => (
                  <div key={p.id} style={{ border: "2px solid #eee", borderRadius: "8px", padding: "8px 10px", display: "flex", alignItems: "center", gap: "10px" }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 900, fontSize: "13px", color: "#333", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {p.displayName || "(no username)"}
                      </div>
                      <div style={{ fontSize: "11px", color: "#999", fontWeight: 700 }}>
                        {p.awayScore}–{p.homeScore}{p.ranked ? " · ⭐ Ranked" : ""}
                      </div>
                    </div>
                    <button onClick={() => startEdit(p)} style={{ background: "#fff", border: "2px solid " + BLUE, color: BLUE, borderRadius: "6px", padding: "5px 10px", fontWeight: 900, fontSize: "11px", cursor: "pointer" }}>Edit</button>
                    <button
                      onClick={() => handleDelete(p.id)}
                      disabled={removingId === p.id}
                      style={{ background: "#fff", border: "2px solid #c0392b", color: "#c0392b", borderRadius: "6px", padding: "5px 10px", fontWeight: 900, fontSize: "11px", cursor: removingId === p.id ? "default" : "pointer", opacity: removingId === p.id ? 0.6 : 1 }}
                    >
                      {removingId === p.id ? "..." : "Delete"}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {editingId === null ? (
              <button
                onClick={startNew}
                style={{ width: "100%", background: BLUE, color: "#fff", border: "2px solid " + GOLD, borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer" }}
              >
                + Add Dummy Prediction
              </button>
            ) : (
              <div style={{ borderTop: "2px solid #eee", paddingTop: "14px" }}>
                <FieldGroup>
                  <FieldRow label="Display Username">
                    <input value={formState.username} onChange={(e) => handleFieldChange("username", e.target.value)} placeholder="Shown wherever this pick appears" style={inputStyle} />
                  </FieldRow>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <FieldRow label={`${selectedGame.Away} (Away) Score`}>
                      <input type="number" min="0" max="99" value={formState.awayScore} onChange={(e) => handleFieldChange("awayScore", e.target.value)} style={inputStyle} />
                    </FieldRow>
                    <FieldRow label={`${selectedGame.Home} (Home) Score`}>
                      <input type="number" min="0" max="99" value={formState.homeScore} onChange={(e) => handleFieldChange("homeScore", e.target.value)} style={inputStyle} />
                    </FieldRow>
                  </div>
                  <FieldRow label="Visibility">
                    <select value={formState.visibility} onChange={(e) => handleFieldChange("visibility", e.target.value)} style={inputStyle}>
                      <option value="public">🌍 Public</option>
                      <option value="private">🔒 Private</option>
                    </select>
                  </FieldRow>
                  <FieldRow label="Ranked (counts toward this week's Ranked 6)">
                    <label style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "13px", cursor: "pointer" }}>
                      <input type="checkbox" checked={formState.ranked} onChange={(e) => handleFieldChange("ranked", e.target.checked)} style={{ width: "16px", height: "16px", accentColor: BLUE }} />
                      Counts toward Ranked
                    </label>
                  </FieldRow>
                  <FieldRow label="Prediction Note (optional)">
                    <textarea
                      value={formState.prediction}
                      onChange={(e) => handleFieldChange("prediction", e.target.value)}
                      placeholder="A short note to go with this pick..."
                      style={{ ...inputStyle, height: "70px", resize: "vertical", fontFamily: "inherit" }}
                    />
                  </FieldRow>
                </FieldGroup>
                <div style={{ display: "flex", gap: "8px", marginTop: "14px" }}>
                  <button
                    onClick={() => { setEditingId(null); setFormState(BLANK_DUMMY_PICK_FORM); setSaveMessage(""); }}
                    style={{ flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd", borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    style={{ flex: 2, background: BLUE, color: "#fff", border: "2px solid " + GOLD, borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1 }}
                  >
                    {saving ? "Saving..." : editingId ? "Save Changes" : "Create Prediction"}
                  </button>
                </div>
                {saveMessage && (
                  <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                    {saveMessage}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── High school recruits — same data model as players but stored in their
// own `recruits` collection with no public page by default (Commitment is
// FBS-only, Eligible becomes Recruit Class capped at 2026-2029, no Bio, and
// Flair is restricted to the four "Recruit Grade" tags). "Add to We-Draft"
// promotes a recruit into a real players/{id} doc + slug — gated to 2026
// recruits, since Draft Class = Recruit Class + 3 and 2029 is the only
// result currently inside ACTIVE_YEARS. The recruit doc is marked with
// promotedPlayerId/Slug/At rather than deleted, so promoting twice is a
// no-op and the origin record stays intact. ──
// The recruit editor's two halves (user, 2026-11-24): the evaluation —
// notes, grade (Flair), flag, film, scouting grades, strengths/weaknesses —
// saves itself as the admin types; the player data saves with its button.
const RECRUIT_EVAL_FIELDS = ["AdminNotes", "Flair", "Flag", "Film", "Grades", "Strengths", "Weaknesses"];
const EVAL_EMPTY = { Grades: {}, Strengths: [], Weaknesses: [] };
const pickEval = (r) => Object.fromEntries(RECRUIT_EVAL_FIELDS.map((f) => [f, r?.[f] ?? (f in EVAL_EMPTY ? EVAL_EMPTY[f] : "")]));
const evalKeyOf = (r) => JSON.stringify(pickEval(r));
// Written by the CFBD commitment sync (server/recruits/commitments.js) —
// the player-data save leaves them alone (Commitment aside).
const COMMITMENT_SYNC_FIELDS = ["Commitment", "PrevCommitment", "CommitmentChangedAt", "CommitmentLog", "CFBDCommitment", "CFBDRecruitId", "RecruitStars", "RecruitRank", "RecruitRating"];
const RECENT_COMMIT_DAYS = 14;
const tsMs = (t) => (t?.toDate ? t.toDate().getTime() : t instanceof Date ? t.getTime() : t ? Date.parse(t) || 0 : 0);
const recentCommitChange = (r) => tsMs(r.CommitmentChangedAt) > Date.now() - RECENT_COMMIT_DAYS * 864e5;
const shortDate = (t) => { const ms = tsMs(t); return ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""; };

function RecruitsSection() {
  const [allRecruits, setAllRecruits] = useState([]);
  const [allPlayers, setAllPlayers] = useState([]); // dup-check only, see fetchAllPlayers below
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedClasses, setSelectedClasses] = useState([]);
  const [selectedPositions, setSelectedPositions] = useState([]);
  const [selectedStates, setSelectedStates] = useState([]);
  const [selectedCommitments, setSelectedCommitments] = useState([]);
  const [selectedGrades, setSelectedGrades] = useState([]);
  // Named recruit groups — same shape/purpose as PlayerDataSection's own
  // playerGroups (own recruitIds array, so deleting a group never touches
  // a recruit doc), just against the separate recruitGroups collection so
  // recruit and player group namespaces never mix.
  const [allGroups, setAllGroups] = useState([]); // [{ id, name, recruitIds }]
  const [selectedGroups, setSelectedGroups] = useState([]); // filter, by group name
  const [groupError, setGroupError] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedRecruit, setSelectedRecruit] = useState(null);
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [fbsSchoolOptions, setFbsSchoolOptions] = useState([]);
  const [highSchoolOptions, setHighSchoolOptions] = useState([]);
  const [removing, setRemoving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [duplicateMatches, setDuplicateMatches] = useState(null);
  const [gradesExpanded, setGradesExpanded] = useState(true);
  // { "Position Specific": [...], "Generic": [...] } for whichever recruit
  // is currently selected — refetched on Position change, same source
  // (traits/{Position} + traits/Generic) as the Strengths/Weaknesses picker
  // on a real player's PlayerProfile evaluation form.
  const [traitGroups, setTraitGroups] = useState({});
  // The evaluation half saves itself (see the autosave below).
  const [evalStatus, setEvalStatus] = useState(""); // "" | "unsaved" | "saving" | "saved" | "error"
  const evalPending = useRef(null); // { id, fields } waiting on the timer
  const evalTimer = useRef(null);
  const notesRef = useRef(null);
  // CFBD commitments (server/recruits/commitments.js): the last run, and
  // the list filter for recent changes.
  const [syncInfo, setSyncInfo] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [recentOnly, setRecentOnly] = useState(false);
  useEffect(() => {
    getDoc(doc(db, "offseason", "recruitCommitments")).then((x) => setSyncInfo(x.exists() ? x.data() : false)).catch(() => setSyncInfo(false));
  }, []);

  useEffect(() => {
    const fetchSchools = async () => {
      try {
        const snap = await getDocs(collection(db, "schools"));
        const names = snap.docs
          .map((d) => d.data())
          .filter((s) => !s.FCS)
          .map((s) => s.School)
          .filter(Boolean)
          .sort();
        setFbsSchoolOptions(names);
      } catch (e) {
        console.error("Admin FBS schools fetch error:", e);
        setFbsSchoolOptions([]);
      }
    };
    fetchSchools();
  }, []);

  useEffect(() => {
    const fetchGroups = async () => {
      try {
        const snap = await getDocs(collection(db, "recruitGroups"));
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data(), recruitIds: d.data().recruitIds || [] }));
        data.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        setAllGroups(data);
      } catch (e) {
        console.error("Admin recruit groups fetch error:", e);
        setAllGroups([]);
      }
    };
    fetchGroups();
  }, []);

  // ── High schools are their own small collection, seeded lazily: typing a
  // new one into the High School field (see handleSave below) creates it
  // here with a unique doc id the first time, so every admin after that
  // gets it as an autocomplete suggestion via SchoolCombobox instead of
  // retyping it from scratch. Kept as {Name, State} objects (not just
  // names) so picking one from the dropdown can auto-fill State and the
  // suggestion list can show "Name (ST)" to disambiguate same-named
  // schools in different states. ──
  useEffect(() => {
    const fetchHighSchools = async () => {
      try {
        const data = (await loadHighSchools())
          .filter((h) => h.Name)
          .sort((a, b) => a.Name.localeCompare(b.Name));
        setHighSchoolOptions(data);
      } catch (e) {
        console.error("Admin high schools fetch error:", e);
        setHighSchoolOptions([]);
      }
    };
    fetchHighSchools();
  }, []);

  useEffect(() => {
    const fetchRecruits = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, "recruits"));
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        data.sort((a, b) => (a.Last || "").localeCompare(b.Last || ""));
        setAllRecruits(data);
      } catch (e) {
        console.error("Admin recruits fetch error:", e);
        setAllRecruits([]);
      } finally {
        setLoading(false);
      }
    };
    fetchRecruits();
  }, []);

  // Loaded solely so a new recruit's name can be cross-checked against the
  // players collection too (see findNameMatches) — players aren't rendered
  // anywhere in this section.
  useEffect(() => {
    const fetchAllPlayers = async () => {
      try {
        const snap = await getDocs(collection(db, "players"));
        setAllPlayers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch (e) {
        console.error("Admin players fetch error (for dup check):", e);
        setAllPlayers([]);
      }
    };
    fetchAllPlayers();
  }, []);

  // Refetches whenever the form's Position changes (new recruit selected,
  // or the admin edits Position on the one open) — mirrors PlayerProfile's
  // own traits fetch exactly, so a recruit and a real player at the same
  // Position see the identical Strengths/Weaknesses options.
  useEffect(() => {
    const position = formState?.Position;
    if (!position) {
      setTraitGroups({});
      return;
    }
    const fetchTraits = async () => {
      try {
        const [posSnap, genSnap] = await Promise.all([
          getDoc(doc(db, "traits", position)),
          getDoc(doc(db, "traits", "Generic")),
        ]);
        const g = {};
        if (posSnap.exists()) g["Position Specific"] = (posSnap.data().traits || []).sort();
        // Kickers/punters skip the Generic pool — see PlayerProfile.js.
        if (genSnap.exists() && position !== "K" && position !== "P") g["Generic"] = (genSnap.data().traits || []).sort();
        setTraitGroups(g);
      } catch (e) {
        console.error("Admin recruit traits fetch error:", e);
        setTraitGroups({});
      }
    };
    fetchTraits();
  }, [formState?.Position]);

  const highSchoolNames = useMemo(() => highSchoolOptions.map((h) => h.Name), [highSchoolOptions]);
  const highSchoolLabel = (name) => {
    const match = highSchoolOptions.find((h) => h.Name === name);
    if (!match) return name;
    // City only ever comes from the highSchools doc itself (set via
    // Branding > Teams > High School > Schools), never from this lazy-seed
    // path, so this is the one place it can show up at all.
    const cityState = [match.City, match.State ? (STATE_ABBR[match.State] || match.State) : ""].filter(Boolean).join(", ");
    return cityState ? `${name} (${cityState})` : name;
  };

  const allPositions = useMemo(() => {
    const set = [...new Set(allRecruits.map((r) => r.Position).filter(Boolean))];
    return set.sort((a, b) => {
      const ai = POSITION_ORDER.indexOf(a);
      const bi = POSITION_ORDER.indexOf(b);
      if (ai === -1 && bi === -1) return a.localeCompare(b);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });
  }, [allRecruits]);

  // Group membership lives on the group docs (recruitIds arrays), not on
  // the recruit docs — reversed here into recruitId -> [group names] so
  // the filter below and the list row's tags can look a recruit up in
  // O(1) instead of scanning every group per recruit.
  const groupNamesByRecruit = useMemo(() => {
    const map = new Map();
    allGroups.forEach((g) => {
      (g.recruitIds || []).forEach((rid) => {
        const arr = map.get(rid) || [];
        arr.push(g.name);
        map.set(rid, arr);
      });
    });
    return map;
  }, [allGroups]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows = allRecruits.filter((r) => {
      if (selectedClasses.length > 0 && !selectedClasses.includes(r.RecruitClass)) return false;
      if (selectedPositions.length > 0 && !selectedPositions.includes(r.Position)) return false;
      if (selectedStates.length > 0 && !selectedStates.includes(r.State)) return false;
      if (selectedCommitments.length > 0 && !selectedCommitments.includes(r.Commitment)) return false;
      if (selectedGrades.length > 0 && !selectedGrades.includes(r.Flair)) return false;
      if (recentOnly && !recentCommitChange(r)) return false;
      if (selectedGroups.length > 0) {
        const recruitGroupNames = groupNamesByRecruit.get(r.id) || [];
        if (!selectedGroups.some((n) => recruitGroupNames.includes(n))) return false;
      }
      if (q) {
        const hay = ((r.First || "") + " " + (r.Last || "") + " " + (r.Commitment || "")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // Best grade first (see recruitFlairRank), last name alphabetical as
    // the tiebreak within a tier.
    return rows.sort((a, b) => {
      const ra = recruitFlairRank(a.Flair);
      const rb = recruitFlairRank(b.Flair);
      if (ra !== rb) return ra - rb;
      return (a.Last || "").localeCompare(b.Last || "");
    });
  }, [allRecruits, searchQuery, selectedClasses, selectedPositions, selectedStates, selectedCommitments, selectedGrades, selectedGroups, groupNamesByRecruit, recentOnly]);

  const [recruitsShown, setRecruitsShown] = useState(300);
  useEffect(() => { setRecruitsShown(300); }, [filtered]);

  const isNew = selectedRecruit?.isNew === true;

  // ── Evaluation autosave: notes, grade, flag, film, scouting grades and
  // strengths/weaknesses write themselves 1.2s after the last change (or
  // now, on Ctrl+S / switching recruits / leaving the tab). Only those
  // fields — the player data has its own Save. ──
  const saveEval = async (id, fields) => {
    setEvalStatus("saving");
    try {
      await updateDoc(doc(db, "recruits", id), { ...fields, updatedAt: serverTimestamp() });
      setAllRecruits((prev) => prev.map((r) => (r.id === id ? { ...r, ...fields } : r)));
      setSelectedRecruit((cur) => (cur?.id === id ? { ...cur, ...fields } : cur));
      setEvalStatus("saved");
    } catch (e) {
      console.error("Admin recruit evaluation save error:", e);
      setEvalStatus("error");
    }
  };
  const flushEval = () => {
    clearTimeout(evalTimer.current);
    const p = evalPending.current;
    evalPending.current = null;
    return p ? saveEval(p.id, p.fields) : null;
  };
  const evalDirty = !!(formState && selectedRecruit && !isNew && evalKeyOf(formState) !== evalKeyOf(selectedRecruit));
  useEffect(() => {
    clearTimeout(evalTimer.current);
    if (!evalDirty) { evalPending.current = null; return; }
    evalPending.current = { id: selectedRecruit.id, fields: pickEval(formState) };
    setEvalStatus("unsaved");
    evalTimer.current = setTimeout(flushEval, 1200);
  }, [formState, selectedRecruit]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { flushEval(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!evalDirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [evalDirty]);
  // The player data's own unsaved changes (everything but the evaluation).
  const dataDirty = !!(formState && selectedRecruit && !isNew && Object.keys({ ...formState, ...selectedRecruit })
    .some((k) => k !== "id" && !RECRUIT_EVAL_FIELDS.includes(k) && JSON.stringify(formState[k] ?? "") !== JSON.stringify(selectedRecruit[k] ?? "")));

  const addDatedNote = () => {
    const stamp = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const cur = formState.AdminNotes || "";
    const next = `${cur.trimEnd()}${cur.trim() ? "\n\n" : ""}${stamp}: `;
    handleFieldChange("AdminNotes", next);
    requestAnimationFrame(() => {
      const el = notesRef.current;
      if (el) { el.focus(); el.setSelectionRange(next.length, next.length); el.scrollTop = el.scrollHeight; }
    });
  };

  // A promoted recruit's player page, to compare its School with his commitment.
  const playersById = useMemo(() => new Map(allPlayers.map((p) => [p.id, p])), [allPlayers]);
  const pageOutOfDate = (r) => {
    const p = r?.promotedPlayerId ? playersById.get(r.promotedPlayerId) : null;
    return p && (p.School || "") !== (r.Commitment || "") ? p : null;
  };
  // The admin's call (players are never written by the sync).
  const updatePageSchool = async (player, school) => {
    if (!window.confirm(`Change ${player.First} ${player.Last}'s player page school from ${player.School || "none"} to ${school || "none (uncommitted)"}?`)) return;
    try {
      await updateDoc(doc(db, "players", player.id), { School: school, updatedAt: serverTimestamp() });
      setAllPlayers((prev) => prev.map((p) => (p.id === player.id ? { ...p, School: school } : p)));
      setSaveMessage(`Player page now says ${school || "no school"}.`);
    } catch (e) {
      console.error("Admin page school update error:", e);
      setSaveMessage("Failed to update the player page — check console.");
    }
  };

  // Sync now (the daily workflow runs the same thing). Reloads the
  // recruits after, and brings the open one's commitment up to date
  // without touching anything typed in the form.
  const runCommitSync = async () => {
    setSyncing(true);
    setClassMessage("");
    try {
      const token = await auth.currentUser?.getIdToken();
      const r = await fetch("/api/portal-sync", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: "commitments" }) });
      if (r.status === 404) throw new Error("the sync runs on the live site (locally: node --env-file=.env scripts/syncCommitments.js)");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.detail || j.error || `HTTP ${r.status}`);
      const snap = await getDocs(collection(db, "recruits"));
      const fresh = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.Last || "").localeCompare(b.Last || ""));
      setAllRecruits(fresh);
      const open = selectedRecruit && !selectedRecruit.isNew ? fresh.find((x) => x.id === selectedRecruit.id) : null;
      if (open) {
        const synced = Object.fromEntries(COMMITMENT_SYNC_FIELDS.map((f) => [f, open[f] ?? null]));
        setSelectedRecruit((cur) => ({ ...cur, ...synced }));
        setFormState((cur) => ({ ...cur, ...synced }));
      }
      setSyncInfo({ ...j, at: new Date() });
      const n = j.changes?.length || 0;
      setClassMessage(`CFBD commitments synced: ${n ? `${n} changed (${j.changes.map((c) => `${c.name} ${c.from || "uncommitted"} → ${c.to || "uncommitted"}`).join("; ")})` : "no changes"}${j.unmapped?.length ? ` · ${j.unmapped.length} committed to schools we don't have` : ""}${j.locked?.length ? ` · ${j.locked.length} locked` : ""}.`);
    } catch (e) {
      setClassMessage(`Commitment sync stopped — ${e.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const startNewRecruit = () => {
    flushEval();
    setEvalStatus("");
    setSelectedRecruit({ isNew: true });
    setFormState({ ...BLANK_RECRUIT_FORM });
    setSaveMessage("");
    setDuplicateMatches(null);
    setConfirmDelete(false);
    setGradesExpanded(true);
  };

  const selectRecruit = (r) => {
    if (r.id === selectedRecruit?.id) return;
    flushEval();
    setEvalStatus("");
    setSelectedRecruit(r);
    setFormState({ ...r });
    setSaveMessage("");
    setDuplicateMatches(null);
    setConfirmDelete(false);
    setGradesExpanded(true);
  };

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    // Editing the name after a duplicate warning was shown invalidates that
    // check — force it to re-run against the new value on the next save
    // attempt rather than trusting a match found for the old name.
    setDuplicateMatches(null);
  };

  // Blank (ungraded) removes the key entirely rather than storing an empty
  // string or 0 — Grades only ever holds real 1-6 values, so anything
  // reading it can treat "key present" as "graded" without a separate
  // ungraded sentinel.
  const handleGradeChange = (key, value) => {
    setFormState((prev) => {
      const grades = { ...(prev.Grades || {}) };
      if (value === "") {
        delete grades[key];
      } else {
        grades[key] = Number(value);
      }
      return { ...prev, Grades: grades };
    });
  };

  // Mirrors the toggle logic on PlayerProfile's own Strengths/Weaknesses
  // picker: a trait can't sit in both lists at once (checked there via the
  // checkbox's `disabled`, guarded again here), and each list caps at 5.
  const handleToggleTrait = (trait, kind) => {
    const otherKind = kind === "Strengths" ? "Weaknesses" : "Strengths";
    setFormState((prev) => {
      const current = prev[kind] || [];
      const other = prev[otherKind] || [];
      if (other.includes(trait)) return prev;
      if (current.includes(trait)) {
        return { ...prev, [kind]: current.filter((t) => t !== trait) };
      }
      if (current.length >= 5) return prev;
      return { ...prev, [kind]: [...current, trait] };
    });
  };

  // ── Same-name check, mirrored from PlayerDataSection's findNameMatches:
  // runs against the already-loaded `allRecruits` list plus the separately
  // loaded `allPlayers` list, so adding a recruit who's already a player
  // (or already another recruit) under the same name gets caught before
  // creating a second record for them. ──
  const findNameMatches = (first, last) => {
    const normFirst = first.trim().toLowerCase();
    const normLast = last.trim().toLowerCase();
    const sameName = (r) => (r.First || "").trim().toLowerCase() === normFirst && (r.Last || "").trim().toLowerCase() === normLast;
    return [
      ...allRecruits.filter(sameName).map((r) => ({ ...r, _type: "recruit" })),
      ...allPlayers.filter(sameName).map((p) => ({ ...p, _type: "player" })),
    ];
  };

  // ── Picking (or typing the exact name of) a saved high school also fills
  // in State from that record, so the admin doesn't have to set both. Fires
  // on every keystroke, not just a dropdown click, but only actually
  // changes State once the typed text exactly matches a saved name — a
  // partial match while still typing leaves whatever State is already set
  // alone. ──
  const handleHighSchoolChange = (name) => {
    setFormState((prev) => {
      const match = highSchoolOptions.find((h) => h.Name.toLowerCase() === name.trim().toLowerCase());
      return { ...prev, HighSchool: name, State: match ? match.State || prev.State : prev.State };
    });
  };

  const handleCreateGroup = async (name, initialRecruitId = null) => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const dupe = allGroups.find((g) => (g.name || "").trim().toLowerCase() === trimmed.toLowerCase());
    if (dupe) {
      setGroupError("A group named \"" + trimmed + "\" already exists.");
      return null;
    }
    try {
      const payload = {
        name: trimmed,
        recruitIds: initialRecruitId ? [initialRecruitId] : [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, "recruitGroups"), payload);
      const newGroup = { id: ref.id, ...payload };
      setAllGroups((prev) => [...prev, newGroup].sort((a, b) => (a.name || "").localeCompare(b.name || "")));
      setGroupError("");
      return newGroup;
    } catch (e) {
      console.error("Admin create recruit group error:", e);
      setGroupError("Failed to create group — check console.");
      return null;
    }
  };

  // Lower-stakes than deleting a recruit (an org label, not real data), so
  // a plain window.confirm() matches PlayerDataSection's own group delete
  // rather than the heavier in-panel confirm card reserved for records.
  const handleDeleteGroup = async (group) => {
    const count = group.recruitIds?.length || 0;
    if (!window.confirm("Delete the group \"" + group.name + "\"? This only removes the group — none of its " + count + " recruit" + (count !== 1 ? "s" : "") + " will be affected.")) return;
    try {
      await deleteDoc(doc(db, "recruitGroups", group.id));
      setAllGroups((prev) => prev.filter((g) => g.id !== group.id));
      setSelectedGroups((prev) => prev.filter((n) => n !== group.name));
    } catch (e) {
      console.error("Admin delete recruit group error:", e);
      alert("Failed to delete group — check console.");
    }
  };

  const handleToggleGroupMembership = async (group, recruitId) => {
    const isMember = (group.recruitIds || []).includes(recruitId);
    try {
      await updateDoc(doc(db, "recruitGroups", group.id), {
        recruitIds: isMember ? arrayRemove(recruitId) : arrayUnion(recruitId),
        updatedAt: serverTimestamp(),
      });
      setAllGroups((prev) => prev.map((g) => g.id === group.id
        ? { ...g, recruitIds: isMember ? (g.recruitIds || []).filter((id) => id !== recruitId) : [...(g.recruitIds || []), recruitId] }
        : g
      ));
    } catch (e) {
      console.error("Admin toggle recruit group membership error:", e);
      alert("Failed to update group membership — check console.");
    }
  };

  const handleSave = async (forceDuplicate = false) => {
    if (!formState.First.trim() || !formState.Last.trim()) {
      setSaveMessage("First and last name are required.");
      return;
    }

    if (isNew && !forceDuplicate) {
      const matches = findNameMatches(formState.First, formState.Last);
      if (matches.length > 0) {
        setDuplicateMatches(matches);
        setSaveMessage("");
        return;
      }
    }
    setDuplicateMatches(null);

    setSaving(true);
    setSaveMessage("");
    try {
      // ── Seed the highSchools collection the first time this exact name
      // (case-insensitive) is entered, so it becomes an autocomplete
      // suggestion for every recruit after this one. Runs on every save
      // rather than on blur, so a recruit that's never actually saved
      // never creates an orphan high school doc. Matched on Name AND State
      // together (see PlayerDataSection's own seedHighSchoolIfNew for why —
      // two schools can share a name in different states). ──
      const hsName = (formState.HighSchool || "").trim();
      const hsState = (formState.State || "").trim();
      const hsExists = highSchoolOptions.some((h) =>
        h.Name.toLowerCase() === hsName.toLowerCase() && (h.State || "").trim().toLowerCase() === hsState.toLowerCase()
      );
      if (hsName && !hsExists) {
        const newHighSchool = { Name: hsName, State: hsState, createdAt: serverTimestamp() };
        const hsRef = await addDoc(collection(db, "highSchools"), newHighSchool);
        cacheHighSchool({ id: hsRef.id, Name: hsName, State: hsState });
        setHighSchoolOptions((prev) => [...prev, newHighSchool].sort((a, b) => a.Name.localeCompare(b.Name)));
      }

      if (isNew) {
        const payload = { ...formState, updatedAt: serverTimestamp() };
        delete payload.isNew;
        const newDocRef = await addDoc(collection(db, "recruits"), payload);
        const newRecruit = { id: newDocRef.id, ...payload };
        setAllRecruits((prev) => [...prev, newRecruit].sort((a, b) => (a.Last || "").localeCompare(b.Last || "")));
        setSelectedRecruit(newRecruit);
        setFormState(newRecruit);
        setSaveMessage("Recruit created.");
      } else {
        // The player data only — the evaluation saves itself.
        const data = { ...formState };
        delete data.id;
        RECRUIT_EVAL_FIELDS.forEach((f) => delete data[f]);
        COMMITMENT_SYNC_FIELDS.forEach((f) => { if (f !== "Commitment") delete data[f]; });
        const payload = { ...data, updatedAt: serverTimestamp() };
        const from = selectedRecruit.Commitment || "";
        const to = data.Commitment || "";
        if (from !== to) {
          const entry = { from, to, at: new Date().toISOString().slice(0, 10), by: "admin" };
          Object.assign(payload, { PrevCommitment: from, CommitmentChangedAt: serverTimestamp(), CommitmentLog: arrayUnion(entry) });
          Object.assign(data, { PrevCommitment: from, CommitmentChangedAt: new Date(), CommitmentLog: [...(selectedRecruit.CommitmentLog || []), entry] });
        }
        await updateDoc(doc(db, "recruits", selectedRecruit.id), payload);
        const updated = { ...selectedRecruit, ...data };
        setAllRecruits((prev) => prev.map((r) => (r.id === updated.id ? updated : r)).sort((a, b) => (a.Last || "").localeCompare(b.Last || "")));
        setSelectedRecruit(updated);
        setFormState((cur) => ({ ...cur, ...data }));
        setSaveMessage("Player data saved.");
      }
    } catch (e) {
      console.error("Admin recruit save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedRecruit || isNew) return;
    setRemoving(true);
    try {
      await deleteDoc(doc(db, "recruits", selectedRecruit.id));
      setAllRecruits((prev) => prev.filter((r) => r.id !== selectedRecruit.id));
      setSelectedRecruit(null);
      setFormState(null);
      setConfirmDelete(false);
      setSaveMessage("");
    } catch (e) {
      console.error("Admin recruit delete error:", e);
      setSaveMessage("Failed to delete — check console.");
    } finally {
      setRemoving(false);
    }
  };

  const handlePromote = async () => {
    if (!selectedRecruit || isNew || !formState) return;
    if (!PROMOTABLE_RECRUIT_CLASSES.includes(formState.RecruitClass)) return;
    if (selectedRecruit.promotedPlayerId) return;
    await flushEval(); // the evaluation's pending typing, before the page copies the notes
    setPromoting(true);
    setSaveMessage("");
    try {
      // Fresh slugs (not the list loaded with the page), so two admins can't collide.
      const playersSnap = await getDocs(collection(db, "players"));
      const existingSlugs = new Set(playersSnap.docs.map((d) => d.data().Slug).filter(Boolean));
      // Already a We-Draft player in this class by the same name (added by
      // hand or from 247 screenshots): link him, never a second page.
      const draftClass = draftClassForRecruitClass(formState.RecruitClass);
      const twin = playersSnap.docs.filter((d) => d.data().Eligible === draftClass && personKey(`${d.data().First} ${d.data().Last}`) === personKey(`${formState.First} ${formState.Last}`));
      if (twin.length === 1 && window.confirm(`${formState.First} ${formState.Last} already has a class of ${draftClass} page (${twin[0].data().Slug}). Link this recruit to it instead of creating a new one?`)) {
        const linkFields = { promotedPlayerId: twin[0].id, promotedSlug: twin[0].data().Slug || "", promotedAt: serverTimestamp(), linkedFrom: "admin" };
        await updateDoc(doc(db, "recruits", selectedRecruit.id), linkFields);
        const linked = { ...selectedRecruit, ...formState, ...linkFields };
        setAllRecruits((prev) => prev.map((r) => (r.id === linked.id ? linked : r)));
        setSelectedRecruit(linked);
        setFormState(linked);
        setSaveMessage(`Linked to the existing page "${linkFields.promotedSlug}".`);
        return;
      }
      const { payload, slug } = recruitToPlayer({ ...selectedRecruit, ...formState }, { highSchools: highSchoolOptions, takenSlugs: existingSlugs });
      const newPlayerRef = await addDoc(collection(db, "players"), { ...payload, updatedAt: serverTimestamp() });

      const promotionFields = { promotedPlayerId: newPlayerRef.id, promotedSlug: slug, promotedAt: serverTimestamp() };
      await updateDoc(doc(db, "recruits", selectedRecruit.id), promotionFields);

      const updated = { ...selectedRecruit, ...formState, ...promotionFields };
      setAllRecruits((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setSelectedRecruit(updated);
      setFormState(updated);
      const ig = formState.InstagramHandle
        ? await carryInstagram([{ playerId: newPlayerRef.id, handle: formState.InstagramHandle, name: `${formState.First} ${formState.Last}` }])
        : { added: 0, failed: [] };
      setSaveMessage("Added to We-Draft — slug \"" + slug + "\"." + igSummary(ig));
    } catch (e) {
      console.error("Admin recruit promote error:", e);
      setSaveMessage("Failed to add to We-Draft — check console.");
    } finally {
      setPromoting(false);
    }
  };

  const canPromote = formState && PROMOTABLE_RECRUIT_CLASSES.includes(formState.RecruitClass);

  // ── Promote a whole recruiting class (Dec 2026: the 2027 class → 2030) ──
  // Plan first: every unpromoted recruit in the class, their slug, high
  // school match and anything worth a look. Nothing is written until
  // "Promote N" is clicked; then players are created in batches (each with
  // its recruit's promotedPlayerId in the same batch, so a failure never
  // leaves one without the other).
  const [classPlan, setClassPlan] = useState(null); // { cls, rows, links, imports }
  // CFBD imports (Source "cfbd" — Transfer Portal → Team Pages) stay out of
  // a class promotion unless ticked in: promoting the whole signing class
  // would create thousands of pages.
  const [includeImports, setIncludeImports] = useState(false);
  const [classPromoting, setClassPromoting] = useState(false);
  const [classMessage, setClassMessage] = useState(""); // shown in the list, not the editor
  // Recruits' saved Instagram handles → Pending accounts in Admin → Social,
  // once their player exists (instagramContacts is server-written:
  // api/instagram.js contact-save, which also refuses a handle already on
  // another player). A failure leaves the handle on the recruit; it can be
  // added in Social by hand. → { added, failed: ["@x (Name): why"] }
  const carryInstagram = async (list) => {
    const out = { added: 0, failed: [] };
    for (const { playerId, handle, name } of list) {
      try {
        await igApi("contact-save", { playerId, username: handle, verificationMethod: "admin_manual", notes: "Carried over from the recruit record at promotion." });
        out.added++;
      } catch (e) {
        out.failed.push(`@${handle} (${name}): ${e.message}`);
      }
    }
    return out;
  };
  const igSummary = (r) => (r.added || r.failed.length
    ? ` Instagram: ${r.added} added to Social as Pending${r.failed.length ? `; ${r.failed.length} not added (${r.failed.join("; ")})` : ""}.`
    : "");
  const planClass = async (cls, withImports = includeImports) => {
    setClassMessage("");
    const playersSnap = await getDocs(collection(db, "players"));
    const players = playersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const taken = new Set(players.map((p) => p.Slug).filter(Boolean));
    const draftClass = draftClassForRecruitClass(cls);
    const open = allRecruits.filter((r) => r.RecruitClass === cls && !r.promotedPlayerId);
    const imports = open.filter((r) => r.Source === "cfbd").length;
    const links = [];
    const rows = open
      .filter((r) => withImports || r.Source !== "cfbd")
      .filter((r) => {
        // Already a page in this class by his name: link, don't create.
        const twin = players.filter((p) => p.Eligible === draftClass && personKey(`${p.First} ${p.Last}`) === personKey(`${r.First} ${r.Last}`));
        if (twin.length === 1) { links.push({ r, player: twin[0] }); return false; }
        return true;
      })
      .sort((a, b) => (a.Last || "").localeCompare(b.Last || ""))
      .map((r) => ({ r, ...recruitToPlayer(r, { highSchools: highSchoolOptions, takenSlugs: taken, players }) }));
    setClassPlan({ cls, rows, links, imports, already: allRecruits.filter((r) => r.RecruitClass === cls && r.promotedPlayerId).length });
  };
  const promoteClass = async () => {
    const rows = classPlan?.rows || [];
    const links = classPlan?.links || [];
    if (!rows.length && !links.length) return;
    if (!rows.length) {
      // Only links to make.
      const batch = writeBatch(db);
      const done = {};
      links.forEach(({ r, player }) => {
        const f = { promotedPlayerId: player.id, promotedSlug: player.Slug || "", linkedFrom: "admin" };
        batch.update(doc(db, "recruits", r.id), { ...f, promotedAt: serverTimestamp() });
        done[r.id] = f;
      });
      await batch.commit();
      setAllRecruits((prev) => prev.map((r) => (done[r.id] ? { ...r, ...done[r.id] } : r)));
      setClassMessage(`Linked ${links.length} recruits to their existing pages.`);
      setClassPlan(null);
      return;
    }
    if (!window.confirm(`Create ${rows.length} player pages for the ${classPlan.cls} recruiting class (draft class ${draftClassForRecruitClass(classPlan.cls)})?\n\n${isUnreleasedYear(draftClassForRecruitClass(classPlan.cls)) ? "The class is unreleased: only admins can see these pages until it launches." : "They're public as soon as they're created."}`)) return;
    setClassPromoting(true);
    const done = {};
    try {
      for (let i = 0; i < rows.length; i += 200) {
        const batch = writeBatch(db);
        rows.slice(i, i + 200).forEach(({ r, payload, slug }) => {
          const ref = doc(collection(db, "players"));
          batch.set(ref, { ...payload, updatedAt: serverTimestamp() });
          batch.update(doc(db, "recruits", r.id), { promotedPlayerId: ref.id, promotedSlug: slug, promotedAt: serverTimestamp() });
          done[r.id] = { promotedPlayerId: ref.id, promotedSlug: slug };
        });
        await batch.commit();
      }
      if (links.length) {
        const batch = writeBatch(db);
        links.forEach(({ r, player }) => {
          batch.update(doc(db, "recruits", r.id), { promotedPlayerId: player.id, promotedSlug: player.Slug || "", promotedAt: serverTimestamp(), linkedFrom: "admin" });
          done[r.id] = { promotedPlayerId: player.id, promotedSlug: player.Slug || "" };
        });
        await batch.commit();
      }
      const ig = await carryInstagram(rows.filter(({ r }) => r.InstagramHandle)
        .map(({ r }) => ({ playerId: done[r.id].promotedPlayerId, handle: r.InstagramHandle, name: `${r.First} ${r.Last}` })));
      setClassMessage(`Promoted ${rows.length} recruits to player pages (draft class ${draftClassForRecruitClass(classPlan.cls)}).${igSummary(ig)}`);
      setClassPlan(null);
    } catch (e) {
      console.error("Admin class promote error:", e);
      setClassMessage(`Promotion stopped after ${Object.keys(done).length} — ${e.message}. Plan again to finish the rest.`);
    } finally {
      setAllRecruits((prev) => prev.map((r) => (done[r.id] ? { ...r, ...done[r.id] } : r)));
      setClassPromoting(false);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: selectedRecruit ? "minmax(300px, 400px) minmax(0, 1fr)" : "1fr 380px", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Recruits
          </div>
          {PROMOTABLE_RECRUIT_CLASSES.filter((cls) => allRecruits.some((r) => r.RecruitClass === cls && !r.promotedPlayerId)).map((cls) => (
            <button key={cls} type="button" onClick={() => planClass(cls)} disabled={classPromoting}
              title={`Plan player pages for every unpromoted ${cls} recruit (draft class ${draftClassForRecruitClass(cls)})`}
              style={{ marginLeft: "auto", background: "#fff", color: BLUE, border: "none", borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer" }}>
              Promote {cls} class…
            </button>
          ))}
          <button
            onClick={startNewRecruit}
            style={{
              marginLeft: PROMOTABLE_RECRUIT_CLASSES.some((cls) => allRecruits.some((r) => r.RecruitClass === cls && !r.promotedPlayerId)) ? 0 : "auto", background: GOLD, color: "#fff", border: "none",
              borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
            }}
          >
            + Add Recruit
          </button>
        </div>

        <div style={{ padding: "7px 14px", borderBottom: "1px solid #eee", display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px", fontSize: "12px", fontWeight: 800, color: "#666", background: "#fafbfd" }}>
          <span>
            CFBD commitments{syncInfo ? ` · synced ${shortDate(syncInfo.at)}${syncInfo.changes ? ` · ${syncInfo.changes.length} changed` : ""}` : syncInfo === false ? " · not synced yet" : ""} · daily
          </span>
          <button type="button" onClick={() => setRecentOnly((v) => !v)}
            style={{ border: "2px solid " + (recentOnly ? BLUE : "#ddd"), background: recentOnly ? BLUE : "#fff", color: recentOnly ? "#fff" : "#555", borderRadius: "999px", padding: "3px 10px", fontWeight: 900, fontSize: "11px", cursor: "pointer" }}>
            Changed in {RECENT_COMMIT_DAYS} days ({allRecruits.filter(recentCommitChange).length})
          </button>
          <button type="button" onClick={runCommitSync} disabled={syncing}
            style={{ marginLeft: "auto", background: BLUE, color: "#fff", border: "none", borderRadius: "6px", padding: "5px 10px", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", cursor: syncing ? "default" : "pointer", opacity: syncing ? 0.6 : 1 }}>
            {syncing ? "Syncing…" : "Sync now"}
          </button>
        </div>
        {classMessage && (
          <div style={{ padding: "8px 14px", borderBottom: "1px solid #eee", fontSize: "13px", fontWeight: 800, color: /stopped/.test(classMessage) ? "#c0392b" : "#2e7d32" }}>
            {classMessage}
          </div>
        )}

        {classPlan && (
          <div style={{ padding: "12px 14px", borderBottom: "2px solid " + BLUE, background: "#f6f9fd" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "8px" }}>
              <div style={{ fontWeight: 900, color: BLUE, fontSize: "14px" }}>
                Promote the {classPlan.cls} class → draft class {draftClassForRecruitClass(classPlan.cls)}
              </div>
              <span style={{ fontSize: "12px", fontWeight: 800, color: "#666" }}>
                {classPlan.rows.length} to create{classPlan.links?.length ? ` · ${classPlan.links.length} to link to existing pages` : ""}{classPlan.already ? ` · ${classPlan.already} already promoted` : ""} · {classPlan.rows.filter((x) => x.hs).length} high schools matched · {classPlan.rows.filter((x) => x.warnings.length).length} to check
              </span>
              {classPlan.imports > 0 && (
                <label style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "12px", fontWeight: 800, color: "#8a5a00" }}>
                  <input type="checkbox" checked={includeImports} disabled={classPromoting}
                    onChange={(e) => { setIncludeImports(e.target.checked); planClass(classPlan.cls, e.target.checked); }} />
                  Include {classPlan.imports} CFBD imports
                </label>
              )}
              <span style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
                <button type="button" onClick={() => setClassPlan(null)} disabled={classPromoting}
                  style={{ background: "#fff", color: "#666", border: "2px solid #ccc", borderRadius: "6px", padding: "5px 10px", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", cursor: "pointer" }}>Cancel</button>
                <button type="button" onClick={promoteClass} disabled={classPromoting || !(classPlan.rows.length || classPlan.links?.length)}
                  style={{ background: "#2e7d32", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", cursor: "pointer", opacity: classPromoting ? 0.6 : 1 }}>
                  {classPromoting ? "Promoting…" : classPlan.rows.length ? `Promote ${classPlan.rows.length}${classPlan.links?.length ? ` · link ${classPlan.links.length}` : ""}` : `Link ${classPlan.links?.length || 0}`}
                </button>
              </span>
            </div>
            <div style={{ fontSize: "11px", fontWeight: 700, color: "#777", marginBottom: "8px" }}>
              Nothing has been written yet. Each page gets School (commitment), high school + state (matched to High Schools), height/weight, grade (Flair) and notes. Film and scouting grades stay on the recruit. Pages are public once created.
            </div>
            <div style={{ maxHeight: "360px", overflowY: "auto", border: "1px solid #e3e7ee", borderRadius: "6px", background: "#fff" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                <thead>
                  <tr style={{ position: "sticky", top: 0, background: "#fff" }}>
                    {["Recruit", "Commit", "High school", "Slug", "Check"].map((h) => (
                      <th key={h} style={{ textAlign: "left", padding: "6px 8px", fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", borderBottom: "2px solid #e3e7ee" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {classPlan.rows.map(({ r, hs, slug, warnings }) => (
                    <tr key={r.id} style={{ borderBottom: "1px solid #f0f2f5", background: warnings.length ? "#fff8ee" : undefined }}>
                      <td style={{ padding: "5px 8px", fontWeight: 800 }}>
                        {r.First} {r.Last} <span style={{ color: "#888" }}>{r.Position}</span>
                        {r.InstagramHandle && <span title="Becomes a Pending account in Admin → Social" style={{ marginLeft: "6px", color: "#c13584", fontWeight: 700 }}>@{r.InstagramHandle}</span>}
                      </td>
                      <td style={{ padding: "5px 8px" }}>{r.Commitment || "—"}</td>
                      <td style={{ padding: "5px 8px" }}>
                        {hs ? <>{hs.name}, {STATE_ABBR[hs.state] || hs.state} <span style={{ color: hs.how === "exact" ? "#2e7d32" : "#b45309", fontWeight: 900 }}>{hs.how === "exact" ? "✓" : hs.how}</span></> : <span style={{ color: "#c0392b", fontWeight: 800 }}>{r.HighSchool || "—"} (no match)</span>}
                      </td>
                      <td style={{ padding: "5px 8px", fontFamily: "monospace", fontSize: "11px", color: "#555" }}>{slug}</td>
                      <td style={{ padding: "5px 8px", color: "#b45309", fontWeight: 700 }}>{warnings.join(" · ") || <span style={{ color: "#2e7d32" }}>OK</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee", display: "flex", flexDirection: "column", gap: "10px" }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name or commitment..."
            style={{ width: "100%", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 12px", fontWeight: 700, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
          />
          <FilterBar label="Recruit Class" options={RECRUIT_CLASSES} selected={selectedClasses} setSelected={setSelectedClasses} />
          <FilterBar label="Position" options={allPositions} selected={selectedPositions} setSelected={setSelectedPositions} />
          <FilterBar label="Recruit Grade" options={RECRUIT_FLAIR_OPTIONS.filter(Boolean)} selected={selectedGrades} setSelected={setSelectedGrades} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "flex-start" }}>
            <DropdownChecklist title="State" options={US_STATES} selected={selectedStates} setSelected={setSelectedStates} />
            <DropdownChecklist title="Commitment" options={fbsSchoolOptions} selected={selectedCommitments} setSelected={setSelectedCommitments} />
          </div>

          {/* Named groups — separate from Flag/Recruit Grade above (a
              recruit can belong to any number of these). Filtering happens
              here; creating/deleting a group and adding/removing this-or-
              that recruit from one both happen in the edit form below (see
              the "Groups" FieldRow), except deleting a group can also be
              done right here so it's not buried inside some recruit's
              form. */}
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "5px" }}>
              <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                Groups
              </div>
              {allGroups.length > 0 && (
                <DropdownChecklist title="Filter" options={allGroups.map((g) => g.name)} selected={selectedGroups} setSelected={setSelectedGroups} />
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => { setNewGroupName(e.target.value); setGroupError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter" && newGroupName.trim()) { handleCreateGroup(newGroupName); setNewGroupName(""); } }}
                placeholder="New group name..."
                style={{ flex: "1 1 160px", minWidth: "140px", border: "2px solid #ddd", borderRadius: "6px", padding: "6px 10px", fontWeight: 700, fontSize: "12px", outline: "none", boxSizing: "border-box" }}
              />
              <button
                onClick={() => { if (newGroupName.trim()) { handleCreateGroup(newGroupName); setNewGroupName(""); } }}
                disabled={!newGroupName.trim()}
                style={{
                  padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                  textTransform: "uppercase", letterSpacing: "0.04em",
                  border: "2px solid " + BLUE, borderRadius: "6px",
                  background: BLUE, color: "#fff",
                  cursor: newGroupName.trim() ? "pointer" : "default",
                  opacity: newGroupName.trim() ? 1 : 0.5,
                }}
              >
                + Group
              </button>
            </div>
            {groupError && (
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#c0392b", marginTop: "4px" }}>{groupError}</div>
            )}
            {allGroups.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "8px" }}>
                {allGroups.map((g) => (
                  <span
                    key={g.id}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: "6px",
                      border: "2px solid #ddd", borderRadius: "20px",
                      padding: "4px 6px 4px 12px", fontSize: "11px", fontWeight: 800, color: "#555",
                    }}
                  >
                    {g.name} <span style={{ color: "#aaa", fontWeight: 700 }}>({(g.recruitIds || []).length})</span>
                    <button
                      onClick={() => handleDeleteGroup(g)}
                      title={"Delete \"" + g.name + "\" — recruits are unaffected"}
                      style={{
                        display: "flex", alignItems: "center", justifyContent: "center",
                        width: "18px", height: "18px", borderRadius: "50%",
                        border: "none", background: "#eee", color: "#888",
                        fontSize: "11px", fontWeight: 900, cursor: "pointer", lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading recruits" size={28} minHeight="100px" />
        ) : filtered.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No recruits match.</div>
        ) : (
          <div style={{ maxHeight: "600px", overflowY: "auto" }}>
            <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
              {filtered.length} recruit{filtered.length !== 1 ? "s" : ""}{filtered.length > recruitsShown ? ` · showing ${recruitsShown}` : ""}
            </div>
            {/* The CFBD signee import puts thousands here — render a page at a time. */}
            {filtered.slice(0, recruitsShown).map((r) => {
              const isSelected = selectedRecruit?.id === r.id;
              return (
                <div
                  key={r.id}
                  onClick={() => selectRecruit(r)}
                  style={{
                    display: "flex", alignItems: "center", gap: "10px",
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 900, fontSize: "14px", color: BLUE }}>
                      {r.Flag && (
                        <span
                          title={(FLAG_COLORS.find((f) => f.key === r.Flag) || {}).label || r.Flag}
                          style={{
                            display: "inline-block", width: "9px", height: "9px", borderRadius: "50%",
                            marginRight: "7px", background: (FLAG_COLORS.find((f) => f.key === r.Flag) || {}).hex || "#999",
                          }}
                        />
                      )}
                      {(r.First || "") + " " + (r.Last || "")}
                      {r.Flair && (
                        <span
                          title={r.Flair}
                          style={{
                            marginLeft: "8px", fontSize: "9px", fontWeight: 900, color: "#fff",
                            background: (RECRUIT_GRADE_COLORS[r.Flair] || {}).bg || "#5F5E5A",
                            border: "1px solid " + ((RECRUIT_GRADE_COLORS[r.Flair] || {}).border || "#444441"),
                            borderRadius: "10px", padding: "1px 6px",
                          }}
                        >
                          {r.Flair}
                        </span>
                      )}
                      {r.promotedPlayerId && (
                        <span style={{ marginLeft: "8px", fontSize: "9px", fontWeight: 900, color: "#2e7d32", border: "1px solid #2e7d32", borderRadius: "10px", padding: "1px 6px" }}>
                          ADDED
                        </span>
                      )}
                      {recentCommitChange(r) && (
                        <span title={`${r.PrevCommitment || "uncommitted"} → ${r.Commitment || "uncommitted"}`} style={{ marginLeft: "6px", fontSize: "9px", fontWeight: 900, color: "#fff", background: "#b45309", borderRadius: "10px", padding: "1px 6px" }}>
                          {!r.PrevCommitment ? "COMMIT" : !r.Commitment ? "DECOMMIT" : "FLIP"}
                        </span>
                      )}
                      {pageOutOfDate(r) && (
                        <span title="His player page's school doesn't match his commitment" style={{ marginLeft: "6px", fontSize: "9px", fontWeight: 900, color: "#c0392b", border: "1px solid #c0392b", borderRadius: "10px", padding: "1px 6px" }}>
                          PAGE ≠
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "12px", fontWeight: 700, color: "#888" }}>
                      {r.Position || "—"} · {r.Commitment || "—"} · Class of {r.RecruitClass || "—"}
                    </div>
                    {(groupNamesByRecruit.get(r.id) || []).length > 0 && (
                      <div style={{ fontSize: "10px", fontWeight: 700, color: "#7a5c00", marginTop: "2px" }}>
                        🏷 {(groupNamesByRecruit.get(r.id) || []).join(", ")}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {filtered.length > recruitsShown && (
              <button type="button" onClick={() => setRecruitsShown((n) => n + 300)}
                style={{ display: "block", width: "100%", padding: "10px", border: "none", borderTop: "1px solid #eee", background: "#f6f9fd", color: BLUE, fontWeight: 900, fontSize: "12px", textTransform: "uppercase", cursor: "pointer" }}>
                Show more ({filtered.length - recruitsShown} left)
              </button>
            )}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", ...(selectedRecruit ? {} : { position: "sticky", top: "20px" }) }}>
        <div style={{ background: GOLD, padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {isNew ? "New Recruit" : selectedRecruit ? "Edit Recruit" : "Select a Recruit"}
          </div>
          {!isNew && selectedRecruit?.promotedSlug && (
            <a
              href={"/player/" + selectedRecruit.promotedSlug}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "flex", alignItems: "center", gap: "5px",
                background: "#fff", color: GOLD, border: "none",
                borderRadius: "6px", padding: "5px 10px", fontWeight: 900, fontSize: "11px",
                textTransform: "uppercase", letterSpacing: "0.04em", textDecoration: "none",
                whiteSpace: "nowrap",
              }}
            >
              View Page ↗
            </a>
          )}
        </div>

        {!selectedRecruit || !formState ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a recruit from the list to edit their record, or "+ Add Recruit" to create one.
          </div>
        ) : (
          <div style={{ padding: "16px", display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.25fr)", gap: "18px", alignItems: "start" }}>
            {/* Player data (left) — saved with its button. */}
            <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: "12px", fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "10px" }}>Player Data</div>
            <FieldGroup>
              <FieldRow label="First">
                <input value={formState.First} onChange={(e) => handleFieldChange("First", e.target.value)} style={inputStyle} />
              </FieldRow>
              <FieldRow label="Last">
                <input value={formState.Last} onChange={(e) => handleFieldChange("Last", e.target.value)} style={inputStyle} />
              </FieldRow>
              <FieldRow label="High School">
                <SchoolCombobox
                  value={formState.HighSchool}
                  onChange={handleHighSchoolChange}
                  options={highSchoolNames}
                  getLabel={highSchoolLabel}
                />
                <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                  Type to search saved high schools — picking one fills in State too. A new name is saved automatically the first time you save this recruit.
                </div>
              </FieldRow>
              <FieldRow label="State">
                <select value={formState.State} onChange={(e) => handleFieldChange("State", e.target.value)} style={inputStyle}>
                  <option value="">—</option>
                  {US_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </FieldRow>
              <FieldRow label="Commitment (FBS only)">
                <select value={formState.Commitment} onChange={(e) => handleFieldChange("Commitment", e.target.value)} style={inputStyle}>
                  <option value="">—</option>
                  {fbsSchoolOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                {/* CFBD keeps it current (server/recruits/commitments.js) unless locked. */}
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 12px", marginTop: "5px", fontSize: "11px", fontWeight: 700, color: "#888" }}>
                  {formState.CFBDRecruitId ? (
                    <span>
                      CFBD: <b style={{ color: (formState.CFBDCommitment || "") === (formState.Commitment || "") ? "#2e7d32" : "#b45309" }}>{formState.CFBDCommitment || "uncommitted"}</b>
                      {formState.RecruitStars ? ` · ${formState.RecruitStars}★` : ""}{formState.RecruitRank ? ` · No. ${formState.RecruitRank}` : ""}
                    </span>
                  ) : <span>Not linked to CFBD{isNew ? "" : " yet — the sync links him by name when it can"}</span>}
                  <label style={{ display: "flex", alignItems: "center", gap: "4px", cursor: "pointer", color: formState.CommitmentLocked ? "#b45309" : "#888" }}>
                    <input type="checkbox" checked={!!formState.CommitmentLocked} onChange={(e) => handleFieldChange("CommitmentLocked", e.target.checked)} />
                    Lock (the sync won't change it)
                  </label>
                </div>
                {(formState.CommitmentLog || []).length > 0 && (
                  <div style={{ marginTop: "4px", fontSize: "11px", fontWeight: 700, color: "#888", lineHeight: 1.5 }}>
                    {[...formState.CommitmentLog].reverse().slice(0, 4).map((l, i) => (
                      <div key={i}>{l.at}: {l.from || "uncommitted"} → <b style={{ color: "#555" }}>{l.to || "uncommitted"}</b> ({l.by === "cfbd" ? "CFBD" : "admin"})</div>
                    ))}
                  </div>
                )}
                {!isNew && pageOutOfDate(selectedRecruit) && (
                  <div style={{ marginTop: "6px", padding: "8px 10px", borderRadius: "6px", background: "#fff3f0", border: "1px solid #f0b8ae", fontSize: "12px", fontWeight: 800, color: "#a52a1e", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <span style={{ flex: 1 }}>His player page still says {pageOutOfDate(selectedRecruit).School || "no school"}.</span>
                    <button type="button" onClick={() => updatePageSchool(pageOutOfDate(selectedRecruit), selectedRecruit.Commitment || "")}
                      style={{ background: "#c0392b", color: "#fff", border: "none", borderRadius: "6px", padding: "5px 10px", fontWeight: 900, fontSize: "11px", cursor: "pointer" }}>
                      Update page to {selectedRecruit.Commitment || "no school"}
                    </button>
                  </div>
                )}
              </FieldRow>
              <FieldRow label="Position">
                <select value={formState.Position} onChange={(e) => handleFieldChange("Position", e.target.value)} style={inputStyle}>
                  <option value="">—</option>
                  {POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </FieldRow>
              <FieldRow label="Recruit Class">
                <select value={formState.RecruitClass} onChange={(e) => handleFieldChange("RecruitClass", e.target.value)} style={inputStyle}>
                  <option value="">—</option>
                  {RECRUIT_CLASSES.map((yr) => <option key={yr} value={yr}>{yr}</option>)}
                </select>
                {formState.RecruitClass && (
                  <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                    Draft Class: {draftClassForRecruitClass(formState.RecruitClass)}
                    {!PROMOTABLE_RECRUIT_CLASSES.includes(formState.RecruitClass) && " — not yet promotable (only " + PROMOTABLE_RECRUIT_CLASSES.join(" and ") + " recruits can be added to We-Draft today)."}
                  </div>
                )}
              </FieldRow>
              <FieldRow label="Height">
                <input value={formState.Height} onChange={(e) => handleFieldChange("Height", e.target.value)} placeholder="e.g. 6'2&quot;" style={inputStyle} />
              </FieldRow>
              <FieldRow label="Weight">
                <input value={formState.Weight} onChange={(e) => handleFieldChange("Weight", e.target.value)} placeholder="e.g. 215" style={inputStyle} />
              </FieldRow>
              {/* Held here until promotion, which turns it into a Pending
                  account in Admin → Social (instagramContacts); after that,
                  Social is where it's managed. */}
              <FieldRow label="Instagram">
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <input
                    value={formState.InstagramHandle || ""}
                    onChange={(e) => handleFieldChange("InstagramHandle", e.target.value.trim().replace(/^@+/, ""))}
                    placeholder="handle (no @)"
                    disabled={!!selectedRecruit?.promotedPlayerId}
                    style={{ ...inputStyle, flex: 1 }}
                  />
                  {formState.InstagramHandle && (
                    <a href={`https://www.instagram.com/${formState.InstagramHandle}/`} target="_blank" rel="noopener noreferrer"
                      style={{ flexShrink: 0, fontSize: "12px", fontWeight: 900, color: "#c13584" }}>@{formState.InstagramHandle} ↗</a>
                  )}
                </div>
                {selectedRecruit?.promotedPlayerId && <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "3px" }}>Promoted: manage it in Admin → Social.</div>}
              </FieldRow>
              {/* Carried to the player on promotion (recruitToPlayer); after
                  that, edit it on the player. */}
              <FieldRow label="X (Twitter)">
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <input
                    value={formState.XHandle || ""}
                    onChange={(e) => handleFieldChange("XHandle", cleanXHandle(e.target.value))}
                    placeholder="handle (no @)"
                    style={{ ...inputStyle, flex: 1 }}
                  />
                  {formState.XHandle && (
                    <a href={xProfileUrl(formState.XHandle)} target="_blank" rel="noopener noreferrer"
                      style={{ flexShrink: 0, fontSize: "12px", fontWeight: 900, color: "#111" }}>@{formState.XHandle} ↗</a>
                  )}
                </div>
              </FieldRow>
              {/* New recruits don't have a Firestore doc id yet to attach
                  memberships to — save the recruit first, then this appears
                  on re-opening it. Creating a brand-new group from here
                  (rather than the filter bar above) adds this recruit to it
                  immediately, in the same write. */}
              {!isNew && (
                <FieldRow label="Groups">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {allGroups.map((g) => {
                      const active = (g.recruitIds || []).includes(selectedRecruit.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => handleToggleGroupMembership(g, selectedRecruit.id)}
                          style={{
                            padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                            textTransform: "uppercase", letterSpacing: "0.04em",
                            border: "2px solid " + BLUE, borderRadius: "20px", cursor: "pointer",
                            background: active ? BLUE : "#fff",
                            color: active ? "#fff" : BLUE,
                          }}
                        >
                          {active ? "✓ " : "+ "}{g.name}
                        </button>
                      );
                    })}
                    {allGroups.length === 0 && (
                      <div style={{ fontSize: "12px", fontWeight: 700, color: "#999" }}>
                        No groups yet — create one above the recruit list.
                      </div>
                    )}
                  </div>
                </FieldRow>
              )}
            </FieldGroup>

            {duplicateMatches && duplicateMatches.length > 0 ? (
              <div style={{ marginTop: "16px", border: "2px solid #c0392b", borderRadius: "8px", padding: "12px", background: "#fff3f0" }}>
                <div style={{ fontWeight: 900, fontSize: "12px", color: "#a52a1e", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                  ⚠ Possible Duplicate — {duplicateMatches.length} existing record{duplicateMatches.length !== 1 ? "s" : ""} named "{formState.First} {formState.Last}"
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginBottom: "12px" }}>
                  {duplicateMatches.map((m) => (
                    <div key={m._type + "-" + m.id} style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>
                      <span style={{ color: m._type === "player" ? "#666" : "#8a6300" }}>
                        {m._type === "player" ? "Player" : "Recruit"}
                      </span>
                      {" · "}
                      {m._type === "player"
                        ? (m.Position || "—") + " · " + (m.School || "—") + " · " + (m.Eligible || "—")
                        : (m.Position || "—") + " · " + (m.HighSchool || "—") + " · Class of " + (m.RecruitClass || "—")}
                      {m.Slug && (
                        <a
                          href={"/player/" + m.Slug} target="_blank" rel="noopener noreferrer"
                          style={{ marginLeft: "8px", color: BLUE, fontWeight: 900, textDecoration: "none" }}
                        >
                          View ↗
                        </a>
                      )}
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    onClick={() => setDuplicateMatches(null)}
                    style={{
                      flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd",
                      borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => handleSave(true)}
                    disabled={saving}
                    style={{
                      flex: 1, background: "#c0392b", color: "#fff", border: "2px solid #a52a1e",
                      borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer",
                      opacity: saving ? 0.6 : 1,
                    }}
                  >
                    {saving ? "Creating..." : "Yes, Create Anyway"}
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => handleSave()}
                disabled={saving || (!isNew && !dataDirty)}
                style={{
                  width: "100%", marginTop: "16px",
                  background: BLUE, color: "#fff", border: "2px solid " + GOLD,
                  borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                  textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving || (!isNew && !dataDirty) ? "default" : "pointer",
                  opacity: saving || (!isNew && !dataDirty) ? 0.5 : 1,
                }}
              >
                {saving ? "Saving..." : isNew ? "Create Recruit" : dataDirty ? "Save Player Data" : "Player Data Saved"}
              </button>
            )}

            {!isNew && (
              <div style={{ marginTop: "10px" }}>
                {selectedRecruit.promotedPlayerId ? (
                  <div style={{
                    width: "100%", textAlign: "center", background: "#eafaf0", color: "#2e7d32",
                    border: "2px solid #2e7d32", borderRadius: "8px", padding: "10px",
                    fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em",
                  }}>
                    ✅ Added — <a href={"/player/" + selectedRecruit.promotedSlug} target="_blank" rel="noopener noreferrer" style={{ color: "#2e7d32" }}>View Page ↗</a>
                  </div>
                ) : (
                  <button
                    onClick={handlePromote}
                    disabled={!canPromote || promoting}
                    title={canPromote ? "" : "Only " + PROMOTABLE_RECRUIT_CLASSES.join(" and ") + " recruits can be added to We-Draft today."}
                    style={{
                      width: "100%", background: canPromote ? GOLD : "#eee", color: canPromote ? "#fff" : "#999",
                      border: "2px solid " + (canPromote ? BLUE : "#ddd"),
                      borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                      textTransform: "uppercase", letterSpacing: "0.06em",
                      cursor: canPromote && !promoting ? "pointer" : "default",
                      opacity: promoting ? 0.6 : 1,
                    }}
                  >
                    {promoting ? "Adding..." : "Add to We-Draft"}
                  </button>
                )}
              </div>
            )}

            {saveMessage && (
              <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") || saveMessage.includes("required") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}

            {!isNew && (
              <div style={{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid #eee" }}>
                {confirmDelete ? (
                  <div style={{ border: "2px solid #c0392b", borderRadius: "8px", padding: "12px", background: "#fff3f0" }}>
                    <div style={{ fontWeight: 900, fontSize: "12px", color: "#a52a1e", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                      ⚠ Permanently delete {(selectedRecruit.First || "") + " " + (selectedRecruit.Last || "")}?
                    </div>
                    <div style={{ fontSize: "12px", fontWeight: 700, color: "#666", marginBottom: "12px" }}>
                      This removes the recruit record{selectedRecruit.promotedPlayerId ? " (their promoted player page is unaffected)" : ""} and cannot be undone.
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        onClick={() => setConfirmDelete(false)}
                        disabled={removing}
                        style={{
                          flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd",
                          borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                          textTransform: "uppercase", letterSpacing: "0.04em", cursor: removing ? "default" : "pointer",
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleDelete}
                        disabled={removing}
                        style={{
                          flex: 1, background: "#c0392b", color: "#fff", border: "2px solid #a52a1e",
                          borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                          textTransform: "uppercase", letterSpacing: "0.04em", cursor: removing ? "default" : "pointer",
                          opacity: removing ? 0.6 : 1,
                        }}
                      >
                        {removing ? "Deleting..." : "Yes, Delete Permanently"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDelete(true)}
                    style={{
                      width: "100%", background: "#fff", color: "#c0392b", border: "2px solid #c0392b",
                      borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                      textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                    }}
                  >
                    Delete Recruit
                  </button>
                )}
              </div>
            )}
            </div>

            {/* Evaluation (right) — saves itself as the admin types. */}
            <div
              onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); flushEval(); } }}
              style={{ minWidth: 0, border: "2px solid #eadfc4", borderRadius: "10px", background: "#fffdf7", padding: "14px", display: "flex", flexDirection: "column", gap: "12px" }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <div style={{ flex: 1, fontSize: "12px", fontWeight: 900, color: "#8a5a00", textTransform: "uppercase", letterSpacing: "0.08em" }}>Evaluation</div>
                {isNew ? <span style={{ fontSize: "11px", fontWeight: 800, color: "#999" }}>Saved with Create Recruit</span>
                  : evalStatus === "unsaved" ? <span style={{ fontSize: "11px", fontWeight: 800, color: "#b45309" }}>Unsaved…</span>
                  : evalStatus === "saving" ? <span style={{ fontSize: "11px", fontWeight: 800, color: "#888" }}>Saving…</span>
                  : evalStatus === "saved" ? <span style={{ fontSize: "11px", fontWeight: 800, color: "#2e7d32" }}>✓ Saved</span>
                  : evalStatus === "error" ? <span style={{ fontSize: "11px", fontWeight: 800, color: "#c0392b" }}>Couldn't save</span> : null}
                {!isNew && (evalStatus === "unsaved" || evalStatus === "error") && (
                  <button type="button" onClick={() => { if (!evalPending.current && evalDirty) evalPending.current = { id: selectedRecruit.id, fields: pickEval(formState) }; flushEval(); }}
                    style={{ background: "#8a5a00", color: "#fff", border: "none", borderRadius: "6px", padding: "4px 10px", fontWeight: 900, fontSize: "11px", cursor: "pointer" }}>
                    Save now
                  </button>
                )}
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                  <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em" }}>Notes (internal only)</div>
                  <button type="button" onClick={addDatedNote}
                    style={{ background: "#fff", color: "#8a5a00", border: "1px solid #eadfc4", borderRadius: "6px", padding: "2px 8px", fontWeight: 900, fontSize: "11px", cursor: "pointer" }}>
                    + Dated entry
                  </button>
                  <span style={{ marginLeft: "auto", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
                    {(formState.AdminNotes || "").trim() ? (formState.AdminNotes || "").trim().split(/\s+/).length : 0} words
                  </span>
                </div>
                <textarea
                  ref={notesRef}
                  value={formState.AdminNotes || ""}
                  onChange={(e) => handleFieldChange("AdminNotes", e.target.value)}
                  placeholder="Your evaluation: film, camps, visits, offers, anything. Saves as you type."
                  style={{ ...inputStyle, minHeight: "340px", resize: "vertical", fontFamily: "inherit", fontSize: "14px", lineHeight: 1.5 }}
                />
                <div style={{ fontSize: "11px", fontWeight: 700, color: "#aaa", marginTop: "3px" }}>
                  Saves automatically (Ctrl+S saves now). Not shown anywhere public; carried to his player page's admin notes when he's added.
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)", gap: "12px" }}>
              <FieldRow label="Flair (recruit grade)">
                <select value={formState.Flair} onChange={(e) => handleFieldChange("Flair", e.target.value)} style={inputStyle}>
                  {RECRUIT_FLAIR_OPTIONS.map((f) => <option key={f} value={f}>{f || "None"}</option>)}
                </select>
              </FieldRow>
              <FieldRow label="Film">
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    value={formState.Film}
                    onChange={(e) => handleFieldChange("Film", e.target.value)}
                    placeholder="https://..."
                    style={{ ...inputStyle, flex: 1 }}
                  />
                  {formState.Film ? (
                    <a
                      href={formState.Film}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        flexShrink: 0, display: "flex", alignItems: "center", gap: "5px",
                        background: BLUE, color: "#fff", border: "none",
                        borderRadius: "6px", padding: "0 12px", fontWeight: 900, fontSize: "12px",
                        textTransform: "uppercase", letterSpacing: "0.04em", textDecoration: "none",
                        whiteSpace: "nowrap",
                      }}
                    >
                      🎥 Film ↗
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      style={{
                        flexShrink: 0, background: "#eee", color: "#999", border: "none",
                        borderRadius: "6px", padding: "0 12px", fontWeight: 900, fontSize: "12px",
                        textTransform: "uppercase", letterSpacing: "0.04em", cursor: "default",
                      }}
                    >
                      🎥 Film
                    </button>
                  )}
                </div>
              </FieldRow>
              </div>
              <FieldRow label="Flag">
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  {FLAG_COLORS.map((f) => {
                    const active = formState.Flag === f.key;
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => handleFieldChange("Flag", active ? "" : f.key)}
                        title={f.label}
                        style={{
                          display: "flex", flexDirection: "column", alignItems: "center", gap: "3px",
                          background: "none", border: "none", cursor: "pointer", padding: 0,
                        }}
                      >
                        <span
                          style={{
                            display: "block", width: "28px", height: "28px", borderRadius: "50%",
                            background: f.hex, border: active ? "3px solid #333" : "3px solid transparent",
                            boxShadow: active ? "none" : "0 0 0 1px #ddd",
                          }}
                        />
                        <span style={{ fontSize: "8px", fontWeight: 800, color: "#666", textTransform: "uppercase", letterSpacing: "0.06em" }}>{f.label}</span>
                      </button>
                    );
                  })}
                  {formState.Flag && (
                    <button
                      type="button"
                      onClick={() => handleFieldChange("Flag", "")}
                      style={{
                        background: "none", border: "none", color: "#999", cursor: "pointer",
                        fontWeight: 700, fontSize: "12px", textDecoration: "underline",
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </FieldRow>
              {/* Scouting Grades + Strengths/Weaknesses share one collapsible
                  section (see gradesExpanded, reset collapsed on every
                  select/new) so the form doesn't open with a dozen extra
                  fields already in view — the admin opts in per visit.
                  Grades' field set comes from Position (gradeGroupForPosition);
                  Strengths/Weaknesses' options come from the traits/{Position}
                  + traits/Generic docs (traitGroups, fetched above) — same
                  source and rules (mutually exclusive, capped at 5) as a real
                  player's picker on PlayerProfile. Either can be empty on its
                  own (e.g. a position with no traits doc yet still gets
                  grade fields) — the whole thing only hides when neither
                  has anything to show. */}
              {(() => {
                const gradeGroup = gradeGroupForPosition(formState.Position);
                const gradeKeys = gradeGroup ? RECRUIT_GRADE_FIELDS[gradeGroup] : null;
                const hasTraits = Object.keys(traitGroups).length > 0;
                if (!gradeKeys && !hasTraits) return null;
                const gradedCount = gradeKeys ? gradeKeys.filter((k) => formState.Grades?.[k] != null).length : 0;
                return (
                  <div style={{ borderTop: "1px solid #eee", paddingTop: "12px" }}>
                    <button
                      type="button"
                      onClick={() => setGradesExpanded((v) => !v)}
                      style={{
                        display: "flex", alignItems: "center", gap: "6px", width: "100%",
                        background: "none", border: "none", padding: 0, cursor: "pointer",
                        fontSize: "10px", fontWeight: 900, color: "#888",
                        textTransform: "uppercase", letterSpacing: "0.08em",
                      }}
                    >
                      <span style={{ display: "inline-block", transform: gradesExpanded ? "rotate(90deg)" : "none", transition: "transform 0.1s" }}>▶</span>
                      Scouting Grades
                      {gradeKeys && (
                        <span style={{ color: "#bbb", fontWeight: 700 }}>({gradedCount}/{gradeKeys.length} graded)</span>
                      )}
                    </button>
                    {gradesExpanded && (
                      <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "12px" }}>
                        {gradeKeys && gradeKeys.map((key) => (
                          <FieldRow key={key} label={RECRUIT_GRADE_LABELS[key]}>
                            <select
                              value={formState.Grades?.[key] ?? ""}
                              onChange={(e) => handleGradeChange(key, e.target.value)}
                              style={inputStyle}
                            >
                              <option value="">—</option>
                              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
                            </select>
                          </FieldRow>
                        ))}
                        {hasTraits && [
                          { label: "Strengths", kind: "Strengths" },
                          { label: "Weaknesses", kind: "Weaknesses" },
                        ].map(({ label, kind }) => {
                          const selected = formState[kind] || [];
                          return (
                            <FieldRow key={kind} label={label + " (max 5)"}>
                              <details style={{ border: "2px solid #ddd", borderRadius: "6px" }}>
                                <summary style={{
                                  cursor: "pointer", padding: "8px 10px", fontWeight: 700, fontSize: "13px",
                                  color: selected.length > 0 ? "#111" : "#999",
                                }}>
                                  {selected.length > 0 ? selected.join(", ") : "Select " + label.toLowerCase()}
                                </summary>
                                <div style={{ padding: "8px 10px", borderTop: "2px solid #ddd" }}>
                                  {Object.entries(traitGroups).map(([groupLabel, options]) => (
                                    <div key={groupLabel} style={{ marginBottom: "8px" }}>
                                      <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "4px" }}>
                                        {groupLabel}
                                      </div>
                                      {options.map((trait) => {
                                        const otherKind = kind === "Strengths" ? "Weaknesses" : "Strengths";
                                        const isOther = (formState[otherKind] || []).includes(trait);
                                        return (
                                          <label key={trait} style={{ display: "block", fontSize: "13px", padding: "3px 0", cursor: isOther ? "default" : "pointer", color: isOther ? "#ccc" : "#333" }}>
                                            <input
                                              type="checkbox"
                                              checked={selected.includes(trait)}
                                              disabled={(!selected.includes(trait) && selected.length >= 5) || isOther}
                                              onChange={() => handleToggleTrait(trait, kind)}
                                              style={{ marginRight: "8px" }}
                                            />
                                            {trait}
                                          </label>
                                        );
                                      })}
                                    </div>
                                  ))}
                                </div>
                              </details>
                            </FieldRow>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TrendBadge({ value }) {
  if (!value) return <span style={{ fontSize: "10px", fontWeight: 700, color: "#bbb" }}>No trend</span>;
  const lower = value.toLowerCase();
  if (lower === "breakout") {
    return (
      <span style={{ fontSize: "10px", fontWeight: 900, color: "#0a6b8f", background: "#e6f7ff", border: "1px solid #8fd8ff", borderRadius: "10px", padding: "2px 8px", textTransform: "uppercase" }}>
        ⚡ Breakout
      </span>
    );
  }
  if (lower === "up") {
    return (
      <span style={{ fontSize: "10px", fontWeight: 900, color: "#16a34a", background: "#eafff0", border: "1px solid #4ade80", borderRadius: "10px", padding: "2px 8px", textTransform: "uppercase" }}>
        ▲ Up
      </span>
    );
  }
  if (lower === "on fire") {
    return (
      <span style={{ fontSize: "10px", fontWeight: 900, color: "#c2410c", background: "#fff1e6", border: "1px solid #ff9d4d", borderRadius: "10px", padding: "2px 8px", textTransform: "uppercase" }}>
        🔥 On Fire
      </span>
    );
  }
  return (
    <span style={{ fontSize: "10px", fontWeight: 900, color: "#666", background: "#f0f0f0", border: "1px solid #ddd", borderRadius: "10px", padding: "2px 8px", textTransform: "uppercase" }}>
      {value}
    </span>
  );
}

// ── One draggable row inside the Active Trends panel. The grip handle (⠿)
// is the only part wired to dnd-kit's listeners — the row itself keeps its
// plain onClick to select the player, so a normal click still works instead
// of being swallowed by drag-gesture detection. Dragging persists a new
// Order value for every active trend (see handleTrendDragEnd in
// TrendsSection), which is what the public player pages' "Top 5 Trending"
// spotlight sorts by. ──
function SortableTrendRow({ trend, isSelected, onSelect }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: trend.id });
  const style = {
    transform: CSS.Transform.toString(unzoomTransform(transform)),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      onClick={onSelect}
      style={{
        ...style,
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px",
        padding: "9px 14px", cursor: "pointer",
        background: isSelected ? "#eaf1ff" : "#fff",
        borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
        borderBottom: "1px solid #f0f0f0",
      }}
      onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
      onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "8px", flex: 1, minWidth: 0 }}>
        <span
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          title="Drag to reorder"
          style={{ cursor: "grab", color: "#bbb", fontSize: "14px", flexShrink: 0, touchAction: "none", padding: "4px" }}
        >
          ⠿
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>
            {(trend.First || "") + " " + (trend.Last || "")}
          </div>
          <div style={{ fontSize: "11px", fontWeight: 700, color: "#888" }}>
            {trend.Position || "—"} · {trend.School || "—"} · {trend.Eligible || "—"}
          </div>
        </div>
      </div>
      <TrendBadge value={trend.Trend} />
    </div>
  );
}

// ── A non-draggable row for the "Not Shown" section — visually identical to
// SortableTrendRow minus the grip handle, since membership (shown vs. not)
// is now set via the dropdown in the edit panel rather than by dragging a
// trend across a section boundary (that cross-container drag was unreliable
// — see the "Show on Player Pages" field in TrendsSection instead). ──
function PlainTrendRow({ trend, isSelected, onSelect }) {
  return (
    <div
      onClick={onSelect}
      style={{
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px",
        padding: "9px 14px 9px 24px", cursor: "pointer",
        background: isSelected ? "#eaf1ff" : "#fff",
        borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
        borderBottom: "1px solid #f0f0f0",
      }}
      onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
      onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>
          {(trend.First || "") + " " + (trend.Last || "")}
        </div>
        <div style={{ fontSize: "11px", fontWeight: 700, color: "#888" }}>
          {trend.Position || "—"} · {trend.School || "—"} · {trend.Eligible || "—"}
        </div>
      </div>
      <TrendBadge value={trend.Trend} />
    </div>
  );
}

// ── The "Showing on Player Pages" section — drag-to-reorder only (order
// within the top 5 still matters for the public spotlight), no cross-section
// dropping. The "Not Shown" section renders as a plain, non-draggable list. ──
function TrendSection({ label, sublabel, accentColor, items, selectedId, onSelect, emptyLabel, maxHeight, sortable }) {
  return (
    <div>
      <div style={{ padding: "8px 14px", background: "#f7f8fa", borderBottom: "1px solid #eee" }}>
        <div style={{ fontSize: "11px", fontWeight: 900, color: accentColor, textTransform: "uppercase", letterSpacing: "0.06em" }}>
          {label}
        </div>
        {sublabel && (
          <div style={{ fontSize: "10px", fontWeight: 700, color: "#999", marginTop: "1px" }}>{sublabel}</div>
        )}
      </div>
      <div style={{ maxHeight: maxHeight || undefined, overflowY: maxHeight ? "auto" : undefined }}>
        {items.length === 0 ? (
          <div style={{ padding: "16px 14px", textAlign: "center", color: "#bbb", fontWeight: 700, fontSize: "12px", fontStyle: "italic" }}>
            {emptyLabel}
          </div>
        ) : sortable ? (
          <SortableContext items={items.map((t) => t.id)} strategy={verticalListSortingStrategy}>
            {items.map((t) => (
              <SortableTrendRow key={t.id} trend={t} isSelected={selectedId === t.id} onSelect={() => onSelect(t)} />
            ))}
          </SortableContext>
        ) : (
          items.map((t) => (
            <PlainTrendRow key={t.id} trend={t} isSelected={selectedId === t.id} onSelect={() => onSelect(t)} />
          ))
        )}
      </div>
    </div>
  );
}

function TrendsSection() {
  const [allPlayers, setAllPlayers] = useState([]);
  const [trendsMap, setTrendsMap] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [showSuggest, setShowSuggest] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [playersSnap, trendsSnap] = await Promise.all([
          getDocs(query(collection(db, "players"), where("Eligible", "in", ACTIVE_YEARS))),
          getDocs(collection(db, "trends")),
        ]);
        const players = playersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        players.sort((a, b) => (a.Last || "").localeCompare(b.Last || ""));
        setAllPlayers(players);

        const map = new Map();
        trendsSnap.docs.forEach((d) => map.set(d.id, d.data()));
        setTrendsMap(map);
      } catch (e) {
        console.error("Admin trends fetch error:", e);
        setAllPlayers([]);
        setTrendsMap(new Map());
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const filtered = allPlayers.filter((p) => {
    if (!p.Slug) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      ((p.First || "") + " " + (p.Last || "")).toLowerCase().includes(q) ||
      (p.School || "").toLowerCase().includes(q) ||
      (p.Slug || "").toLowerCase().includes(q)
    );
  });

  // Every player currently carrying a trend, joined against allPlayers so
  // the summary panel can show name/position/school without a second read —
  // trends is keyed by Slug, so this only surfaces trends whose player is
  // still in the currently-loaded (active-years) roster. `Shown` (an
  // explicit boolean, set via the "Show on Player Pages" dropdown below) is
  // the actual source of truth for membership — NOT array position. An
  // earlier version inferred "shown" purely from being among the first
  // TOP5_LIMIT by Order, which silently broke as soon as there were fewer
  // than 5 total active trends: with only 4 trends, every one of them is
  // "first 5 by position" whether an admin wants it featured or not, so
  // there was no way to actually exclude one. Order only breaks ties within
  // whichever bucket (shown/bench) a trend is already in.
  const activeTrends = useMemo(() => {
    const TREND_ORDER = { Breakout: 0, "On Fire": 1, Up: 2 };
    const list = [];
    allPlayers.forEach((p) => {
      if (!p.Slug) return;
      const t = trendsMap.get(p.Slug);
      if (t?.Trend) list.push({ ...p, Trend: t.Trend, Notes: t.Notes || "", Order: t.Order, Shown: t.Shown === true });
    });
    list.sort((a, b) => {
      const aHasOrder = typeof a.Order === "number";
      const bHasOrder = typeof b.Order === "number";
      if (aHasOrder && bHasOrder) return a.Order - b.Order;
      if (aHasOrder) return -1;
      if (bHasOrder) return 1;
      const ao = TREND_ORDER[a.Trend] ?? 2;
      const bo = TREND_ORDER[b.Trend] ?? 2;
      if (ao !== bo) return ao - bo;
      return (a.Last || "").localeCompare(b.Last || "");
    });
    return list;
  }, [allPlayers, trendsMap]);

  // The public player pages read every trend with Shown === true (ordered
  // by Order among themselves), capped at TOP5_LIMIT — everything else is
  // "active" (still shown in the admin list/badges) but not featured in the
  // public spotlight. Membership is set via the "Show on Player Pages"
  // dropdown in the edit panel below (see handleSave) rather than by
  // dragging a trend across a section boundary — that cross-list drag
  // turned out to be unreliable right at the boundary.
  const TOP5_LIMIT = 5;
  const top5Trends = activeTrends.filter((t) => t.Shown);
  const benchedTrends = activeTrends.filter((t) => !t.Shown);

  const dragSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const selectPlayer = (p) => {
    setSelectedPlayer(p);
    const existing = trendsMap.get(p.Slug);
    setFormState({
      Trend: existing?.Trend || "",
      Notes: existing?.Notes || "",
      // A brand-new trend always defaults to "no" — an admin has to
      // deliberately opt a player into the public top group rather than it
      // happening automatically just because there was room left. Only
      // reflects the actual current Shown value once a trend already exists.
      ShowOnPages: existing ? (existing.Shown ? "yes" : "no") : "no",
    });
    setSaveMessage("");
  };

  const handleSave = async () => {
    if (!selectedPlayer || !formState) return;
    if (!formState.Trend) {
      setSaveMessage("Pick a Trend value before saving — use Remove Trend to clear it instead.");
      return;
    }
    setSaving(true);
    setSaveMessage("");
    try {
      const existing = trendsMap.get(selectedPlayer.Slug);
      const wasShown = existing?.Shown === true;
      const wantShown = formState.ShowOnPages === "yes";

      // bumpUpdate holds the one OTHER trend that needs to flip to
      // Shown:false as a side effect — only happens when featuring this one
      // would push the shown count above TOP5_LIMIT, in which case the
      // current lowest-priority (highest Order) shown trend gets bumped.
      let order;
      let bumpUpdate = null;

      if (existing && typeof existing.Order === "number" && wasShown === wantShown) {
        // Membership isn't changing — leave this trend's position alone so
        // editing notes/trend type never silently reshuffles the order.
        order = existing.Order;
      } else if (wantShown) {
        const otherShown = top5Trends.filter((t) => t.Slug !== selectedPlayer.Slug);
        if (otherShown.length >= TOP5_LIMIT) {
          const toBump = otherShown.reduce((max, t) => ((t.Order ?? 0) > (max.Order ?? 0) ? t : max), otherShown[0]);
          bumpUpdate = { slug: toBump.Slug };
        }
        const maxOrder = otherShown.reduce((m, t) => Math.max(m, typeof t.Order === "number" ? t.Order : -1), -1);
        order = maxOrder + 1;
      } else {
        const otherBench = benchedTrends.filter((t) => t.Slug !== selectedPlayer.Slug);
        const maxOrder = otherBench.reduce((m, t) => Math.max(m, typeof t.Order === "number" ? t.Order : -1), -1);
        order = maxOrder + 1;
      }

      // First/Last/Position/School/Eligible are denormalized onto the trend
      // doc so the public player-page "Top 5 Trending" panel can render
      // straight from a single trends query instead of a join against
      // players on every page load.
      const payload = {
        Trend: formState.Trend,
        Notes: formState.Notes || "",
        Shown: wantShown,
        Order: order,
        First: selectedPlayer.First || "",
        Last: selectedPlayer.Last || "",
        Position: selectedPlayer.Position || "",
        School: selectedPlayer.School || "",
        Eligible: selectedPlayer.Eligible || "",
      };
      await setDoc(doc(db, "trends", selectedPlayer.Slug), payload);
      if (bumpUpdate) {
        await updateDoc(doc(db, "trends", bumpUpdate.slug), { Shown: false });
      }
      setTrendsMap((prev) => {
        const next = new Map(prev);
        next.set(selectedPlayer.Slug, payload);
        if (bumpUpdate) {
          const cur = next.get(bumpUpdate.slug);
          if (cur) next.set(bumpUpdate.slug, { ...cur, Shown: false });
        }
        return next;
      });
      setSaveMessage("Saved.");
    } catch (e) {
      console.error("Admin trend save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!selectedPlayer) return;
    if (!trendsMap.has(selectedPlayer.Slug)) return;
    if (!window.confirm("Remove the trend for " + selectedPlayer.First + " " + selectedPlayer.Last + "?")) return;
    setRemoving(true);
    setSaveMessage("");
    try {
      await deleteDoc(doc(db, "trends", selectedPlayer.Slug));
      setTrendsMap((prev) => {
        const next = new Map(prev);
        next.delete(selectedPlayer.Slug);
        return next;
      });
      setFormState({ Trend: "", Notes: "", ShowOnPages: "no" });
      setSaveMessage("Trend removed.");
    } catch (e) {
      console.error("Admin trend remove error:", e);
      setSaveMessage("Failed to remove — check console.");
    } finally {
      setRemoving(false);
    }
  };

  // ── Drag-to-reorder only within the "Showing on Player Pages" list — no
  // cross-section dropping (see the "Show on Player Pages" dropdown in the
  // edit panel for moving a trend between sections instead). Since
  // membership is now the explicit Shown field rather than array position,
  // this only ever needs to renumber the shown bucket itself. ──
  const handleTrendDragEnd = async (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = top5Trends.findIndex((t) => t.id === active.id);
    const newIndex = top5Trends.findIndex((t) => t.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(top5Trends, oldIndex, newIndex);
    const updates = reordered.map((t, i) => ({ slug: t.Slug, Order: i }));

    setTrendsMap((prev) => {
      const next = new Map(prev);
      updates.forEach(({ slug, Order }) => {
        const cur = next.get(slug);
        if (cur) next.set(slug, { ...cur, Order });
      });
      return next;
    });

    try {
      await Promise.all(updates.map(({ slug, Order }) => updateDoc(doc(db, "trends", slug), { Order })));
    } catch (e) {
      console.error("Admin trend reorder error:", e);
    }
  };

  // A Suggest Trends pick: open him in the edit panel with the suggested
  // label (null = a cooling trend, opened as-is to review). Not saved until
  // the admin hits Save.
  const pickSuggestion = (p, label) => {
    selectPlayer(p);
    if (label) setFormState((prev) => ({ ...prev, Trend: label }));
  };

  // Suggest Trends' "Apply all": each suggestion saved with its label,
  // benched (Shown: false) after the bench's current last; the cooling ones
  // removed when asked; and, when top is given (slugs, best first), those
  // featured on player pages in that order and every other trend benched.
  const applyAllSuggestions = async (add, remove, top = null) => {
    let order = benchedTrends.reduce((m, t) => Math.max(m, typeof t.Order === "number" ? t.Order : -1), -1);
    const saved = [];
    for (const { p, label } of add) {
      if (!p.Slug || !label) continue;
      order += 1;
      const payload = {
        Trend: label, Notes: "", Shown: false, Order: order,
        First: p.First || "", Last: p.Last || "", Position: p.Position || "", School: p.School || "", Eligible: p.Eligible || "",
      };
      await setDoc(doc(db, "trends", p.Slug), payload);
      saved.push([p.Slug, payload]);
    }
    const removed = [];
    for (const p of remove) {
      if (!p.Slug) continue;
      await deleteDoc(doc(db, "trends", p.Slug));
      removed.push(p.Slug);
    }
    // The top 5: featured in order; every other trend benched.
    const current = new Map(trendsMap);
    saved.forEach(([slug, payload]) => current.set(slug, payload));
    removed.forEach((slug) => current.delete(slug));
    const changes = [];
    if (top) {
      const featured = top.filter((slug) => current.has(slug)).slice(0, TOP5_LIMIT);
      featured.forEach((slug, i) => {
        const t = current.get(slug);
        if (t.Shown !== true || t.Order !== i) changes.push([slug, { Shown: true, Order: i }]);
      });
      current.forEach((t, slug) => { if (t.Shown && !featured.includes(slug)) changes.push([slug, { Shown: false }]); });
      for (const [slug, u] of changes) await updateDoc(doc(db, "trends", slug), u);
    }
    setTrendsMap(() => {
      const next = new Map(current);
      changes.forEach(([slug, u]) => next.set(slug, { ...next.get(slug), ...u }));
      return next;
    });
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: "18px", alignItems: "start" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        {showSuggest ? (
          <TrendSuggester players={allPlayers} trendsMap={trendsMap} onPick={pickSuggestion} onApplyAll={applyAllSuggestions} onClose={() => setShowSuggest(false)} />
        ) : (
          <button
            type="button"
            onClick={() => setShowSuggest(true)}
            style={{
              alignSelf: "flex-start", background: BLUE, color: "#fff", border: "none", borderRadius: "6px",
              padding: "8px 16px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
            }}
          >
            💡 Suggest Trends
          </button>
        )}
        <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden" }}>
          <div style={{ background: GOLD, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              Active Trends
            </div>
            <div style={{ marginLeft: "auto", fontSize: "11px", fontWeight: 800, color: "rgba(255,255,255,0.85)" }}>
              {top5Trends.length}/{TOP5_LIMIT} shown · {benchedTrends.length} benched
            </div>
          </div>
          <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa", borderBottom: "1px solid #f0f0f0" }}>
            Drag ⠿ to reorder — use "Show on Player Pages" in the edit panel to move a trend between sections.
          </div>
          {loading ? (
            <LoadingSpinner label="Loading" size={28} minHeight="80px" />
          ) : activeTrends.length === 0 ? (
            <div style={{ padding: "20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
              No active trends — set one below.
            </div>
          ) : (
            <>
              <DndContext sensors={dragSensors} collisionDetection={closestCenter} onDragEnd={handleTrendDragEnd}>
                <TrendSection
                  label="Showing on Player Pages"
                  sublabel={"Top " + TOP5_LIMIT + " — order matters"}
                  accentColor={GOLD}
                  items={top5Trends}
                  selectedId={selectedPlayer?.id}
                  onSelect={selectPlayer}
                  emptyLabel='No trends set to "Show on Player Pages" yet.'
                  sortable
                />
              </DndContext>
              <TrendSection
                label="Not Shown"
                sublabel="Active, but not in the spotlight"
                accentColor="#888"
                items={benchedTrends}
                selectedId={selectedPlayer?.id}
                onSelect={selectPlayer}
                emptyLabel="Nothing benched."
                maxHeight="220px"
              />
            </>
          )}
        </div>

        <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
          <div style={{ background: BLUE, padding: "10px 16px" }}>
            <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              Trends
            </div>
          </div>
          <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee" }}>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, school, or slug..."
              style={{ width: "100%", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 12px", fontWeight: 700, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
            />
          </div>

          {loading ? (
            <LoadingSpinner label="Loading" size={28} minHeight="100px" />
          ) : filtered.length === 0 ? (
            <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No players match.</div>
          ) : (
            <div style={{ maxHeight: "600px", overflowY: "auto" }}>
              <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
                {filtered.length} player{filtered.length !== 1 ? "s" : ""} · {trendsMap.size} with a trend
              </div>
              {filtered.map((p) => {
                const isSelected = selectedPlayer?.id === p.id;
                const existing = trendsMap.get(p.Slug);
                return (
                  <div
                    key={p.id}
                    onClick={() => selectPlayer(p)}
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px",
                      padding: "10px 14px", cursor: "pointer",
                      background: isSelected ? "#eaf1ff" : "#fff",
                      borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                      borderBottom: "1px solid #f0f0f0",
                    }}
                    onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                    onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 900, fontSize: "14px", color: BLUE }}>
                        {(p.First || "") + " " + (p.Last || "")}
                      </div>
                      <div style={{ fontSize: "12px", fontWeight: 700, color: "#888" }}>
                        {p.Position || "—"} · {p.School || "—"} · {p.Eligible || "—"}
                      </div>
                    </div>
                    <TrendBadge value={existing?.Trend} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {selectedPlayer ? "Edit Trend" : "Select a Player"}
          </div>
        </div>

        {!selectedPlayer || !formState ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a player from the list to add or edit their trend.
          </div>
        ) : (
          <div style={{ padding: "16px" }}>
            <div style={{ marginBottom: "14px" }}>
              <div style={{ fontWeight: 900, fontSize: "16px", color: BLUE }}>
                {selectedPlayer.First} {selectedPlayer.Last}
              </div>
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#888", marginTop: "2px" }}>
                {selectedPlayer.Position || "—"} · {selectedPlayer.School || "—"} · {selectedPlayer.Eligible || "—"}
              </div>
            </div>

            <FieldGroup>
              <FieldRow label="Trend">
                <select
                  value={formState.Trend}
                  onChange={(e) => setFormState((prev) => ({ ...prev, Trend: e.target.value }))}
                  style={inputStyle}
                >
                  <option value="">— None —</option>
                  <option value="Up">▲ Up</option>
                  <option value="Breakout">⚡ Breakout</option>
                  <option value="On Fire">🔥 On Fire</option>
                </select>
              </FieldRow>
              <FieldRow label="Show on Player Pages">
                <select
                  value={formState.ShowOnPages}
                  onChange={(e) => setFormState((prev) => ({ ...prev, ShowOnPages: e.target.value }))}
                  style={inputStyle}
                >
                  <option value="yes">Yes — in the Top {TOP5_LIMIT} spotlight</option>
                  <option value="no">No — active, but not shown</option>
                </select>
              </FieldRow>
              <FieldRow label="Notes (one per line)">
                <textarea
                  value={formState.Notes}
                  onChange={(e) => setFormState((prev) => ({ ...prev, Notes: e.target.value }))}
                  placeholder={"e.g.\n3 sacks in last 2 games\nForced 2 fumbles vs. Ohio State"}
                  style={{ ...inputStyle, height: "100px", resize: "vertical", fontFamily: "inherit" }}
                />
              </FieldRow>
            </FieldGroup>

            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                width: "100%", marginTop: "16px",
                background: BLUE, color: "#fff", border: "2px solid " + GOLD,
                borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving ? "default" : "pointer",
                opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? "Saving..." : "Save Trend"}
            </button>

            {trendsMap.has(selectedPlayer.Slug) && (
              <button
                onClick={handleRemove}
                disabled={removing}
                style={{
                  width: "100%", marginTop: "8px",
                  background: "#fff", color: "#c0392b", border: "2px solid #c0392b",
                  borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                  textTransform: "uppercase", letterSpacing: "0.06em", cursor: removing ? "default" : "pointer",
                  opacity: removing ? 0.6 : 1,
                }}
              >
                {removing ? "Removing..." : "Remove Trend"}
              </button>
            )}

            {saveMessage && (
              <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") || saveMessage.includes("Pick a") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const toMs = (ts) => {
  if (!ts) return 0;
  if (ts?.toDate) return ts.toDate().getTime();
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === "number") return ts;
  const parsed = Date.parse(ts);
  return isNaN(parsed) ? 0 : parsed;
};

const RANGE_OPTIONS = [
  { days: 7, label: "7D" },
  { days: 30, label: "30D" },
  { days: 90, label: "90D" },
  { days: 365, label: "1Y" },
];

// Same four rolling windows as RANGE_OPTIONS plus an "All Time" choice —
// used by the Players & Evaluations table, which (unlike the chart above)
// has a real all-time figure to fall back on for both evals and views.
// `days: null` is the sentinel for that no-cutoff case.
const TABLE_RANGE_OPTIONS = [
  { days: 7, label: "7D" },
  { days: 30, label: "30D" },
  { days: 90, label: "90D" },
  { days: 365, label: "1Y" },
  { days: null, label: "All Time" },
];

// Maps a TABLE_RANGE_OPTIONS.days value to the matching field on
// analytics/{slug}.pageViews, written by scripts/syncGoogleAnalytics.js.
const VIEW_FIELD_BY_RANGE_DAYS = {
  7: "last7Days",
  30: "last30Days",
  90: "last90Days",
  365: "lastYear",
};

// Buckets a list of ms timestamps into one count per day over the last
// `rangeDays` days (oldest first) — shared by every daily bar chart below.
function bucketDaily(msList, rangeDays) {
  const buckets = new Map();
  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    buckets.set(d.getTime(), 0);
  }
  msList.forEach((ms) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    const key = d.getTime();
    if (buckets.has(key)) buckets.set(key, buckets.get(key) + 1);
  });
  return Array.from(buckets.entries()).map(([ts, count]) => ({ ts, count }));
}

function DailyBarChart({ dailyCounts, rangeDays, loading, color, emptyLabel, unitLabel }) {
  const maxCount = Math.max(1, ...dailyCounts.map((d) => d.count));
  return (
    <div style={{ padding: "20px 16px" }}>
      {loading ? (
        <LoadingSpinner label="Loading" size={28} minHeight="140px" />
      ) : dailyCounts.every((d) => d.count === 0) ? (
        <div style={{ padding: "40px 0", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
          {emptyLabel}
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "flex-end", gap: rangeDays > 30 ? "1px" : "3px", height: "160px" }}>
          {dailyCounts.map((d) => {
            const h = Math.max(2, (d.count / maxCount) * 150);
            const dateLabel = new Date(d.ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
            return (
              <div
                key={d.ts}
                title={dateLabel + ": " + d.count + " " + unitLabel + (d.count !== 1 ? "s" : "")}
                style={{
                  flex: 1, height: h + "px", background: color, borderRadius: "2px 2px 0 0",
                  minWidth: rangeDays > 60 ? "2px" : "4px",
                }}
              />
            );
          })}
        </div>
      )}
      {!loading && dailyCounts.length > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "8px", fontSize: "10px", fontWeight: 700, color: "#aaa" }}>
          <span>{new Date(dailyCounts[0].ts).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
          <span>{new Date(dailyCounts[dailyCounts.length - 1].ts).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
        </div>
      )}
    </div>
  );
}

function toDateInputValue(d) {
  if (!d) return "";
  const dateObj = d?.toDate ? d.toDate() : d instanceof Date ? d : new Date(d);
  if (isNaN(dateObj.getTime())) return "";
  return dateObj.toISOString().slice(0, 10);
}

// Same idea as toDateInputValue but for <input type="datetime-local">
// (VideosSection's own "Publish At" scheduling field) — YYYY-MM-DDTHH:mm in
// the browser's own local time, not UTC (a datetime-local input has no
// timezone of its own; toISOString would silently shift the displayed time
// against whatever the admin actually typed). Building it from
// getFullYear/getMonth/etc. rather than toISOString().slice(0,16) is what
// keeps it local instead of UTC-shifted.
function toDateTimeLocalValue(d) {
  if (!d) return "";
  const dateObj = d?.toDate ? d.toDate() : d instanceof Date ? d : new Date(d);
  if (isNaN(dateObj.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
}

// ── Player lookup — search by name, connect by ID. Unlike the old
// PlayerSlugCombobox this replaced, the input never displays or accepts the
// connected value directly (an ID isn't something an admin would ever type
// or recognize) — it holds its own search text, shows the selected player's
// name when idle, and only ever calls onChange with a player's doc ID,
// picked from the dropdown. No free-text fallback. ──
function PlayerLookupCombobox({ playerId, onChange, players, placeholder = "Search player by name...", getSubtitle }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const selected = players.find((p) => p.id === playerId) || null;
  const displayValue = open ? query : (selected ? selected.First + " " + selected.Last : "");

  const q = query.trim().toLowerCase();
  const filtered = (q
    ? players.filter((p) => (p.First + " " + p.Last).toLowerCase().includes(q))
    : players
  ).slice(0, 8);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <input
          value={displayValue}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => { setQuery(""); setOpen(true); }}
          placeholder={placeholder}
          autoComplete="off"
          style={{ ...inputStyle, flex: 1 }}
        />
        {selected && !open && (
          <button
            type="button"
            onClick={() => onChange("")}
            title="Clear"
            style={{
              flexShrink: 0, width: "26px", height: "26px", borderRadius: "6px",
              border: "2px solid #ddd", background: "#fff", color: "#999",
              fontWeight: 900, fontSize: "13px", cursor: "pointer",
            }}
          >
            ×
          </button>
        )}
      </div>
      {open && filtered.length > 0 && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 50,
          background: "#fff", border: "2px solid #ddd", borderRadius: "6px",
          maxHeight: "220px", overflowY: "auto", boxShadow: "0 4px 14px rgba(0,0,0,0.14)",
        }}>
          {filtered.map((p) => (
            <div
              key={p.id}
              onClick={() => { onChange(p.id); setQuery(""); setOpen(false); }}
              style={{ padding: "8px 10px", cursor: "pointer" }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#f0f5ff"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
            >
              <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>{p.First} {p.Last}</div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#888" }}>
                {getSubtitle ? getSubtitle(p) : `${p.Position || "—"} · ${p.School || "—"}`}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Game lookup — same shape as PlayerLookupCombobox above, just searching
// schedule26 by team names instead of players by name, and connecting by
// Slug instead of a doc ID (schedule26 docs are already addressed by Slug
// everywhere else in this codebase — see AdminPanel.js's own CFB Schedule
// section). Powers the "Game" field on a CFB-tagged Short (see VideosSection
// below) — PlayerProfile.js's Watch popover reads that Slug back to show
// the clip's opponent/date/score. ──
function GameLookupCombobox({ gameSlug, onChange, games, placeholder = "Search team vs team..." }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const gameLabel = (g) => `${g.Away} @ ${g.Home}`;
  const gameDate = (g) => {
    const ms = toMs(g.Date);
    return ms ? new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";
  };

  const selected = games.find((g) => g.Slug === gameSlug) || null;
  const displayValue = open ? query : (selected ? gameLabel(selected) : "");

  const q = query.trim().toLowerCase();
  const filtered = (q
    ? games.filter((g) => gameLabel(g).toLowerCase().includes(q))
    : games
  ).slice(0, 8);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <input
          value={displayValue}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => { setQuery(""); setOpen(true); }}
          placeholder={placeholder}
          autoComplete="off"
          style={{ ...inputStyle, flex: 1 }}
        />
        {selected && !open && (
          <button
            type="button"
            onClick={() => onChange("")}
            title="Clear"
            style={{
              flexShrink: 0, width: "26px", height: "26px", borderRadius: "6px",
              border: "2px solid #ddd", background: "#fff", color: "#999",
              fontWeight: 900, fontSize: "13px", cursor: "pointer",
            }}
          >
            ×
          </button>
        )}
      </div>
      {open && filtered.length > 0 && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 50,
          background: "#fff", border: "2px solid #ddd", borderRadius: "6px",
          maxHeight: "220px", overflowY: "auto", boxShadow: "0 4px 14px rgba(0,0,0,0.14)",
        }}>
          {filtered.map((g) => (
            <div
              key={g.Slug}
              onClick={() => { onChange(g.Slug); setQuery(""); setOpen(false); }}
              style={{ padding: "8px 10px", cursor: "pointer" }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#f0f5ff"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
            >
              <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>{gameLabel(g)}</div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#888" }}>
                {gameDate(g)}{g.Final && g.HomeScore != null && g.AwayScore != null ? ` · Final ${g.AwayScore}-${g.HomeScore}` : ""}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// commitment is a snapshot of the recruit's Commitment at the moment
// they're tagged (see VideosSection's recruit-select handler) — TeamPage.js
// matches against this frozen value, not a live lookup, so tagging a
// recruit never needs public read access to the recruits collection. Goes
// stale if the recruit's real Commitment changes after tagging; the admin
// form flags that and offers a one-click refresh (see the "commitment
// changed" note below).
const BLANK_VIDEO_ITEM = { type: "player", playerId: "", recruitId: "", commitment: "", title: "", thumb: "" };
// The editor opens with 3 tag slots; "+ Add Tag" expands it one slot at a
// time up to MAX_VIDEO_TAGS.
const DEFAULT_VIDEO_TAGS = 3;
const MAX_VIDEO_TAGS = 10;

// A video with no Tags at all (every video created before this field
// existed) is treated as CFB by VideosPage.js's own filter and never
// excluded from CommunityBoard.js's sidebar — see each file's own comment
// on this — so untagged content doesn't just vanish once tagging exists.
const VIDEO_TAGS = ["Draft", "Recruiting", "CFB"];

// Videos section: Video Management (the list + editor) and Video Creation's
// sub-tabs. A group without tabs is a single tab of its own.
const VIDEO_GROUPS = [
  { key: "manage", label: "Video Management" },
  // Who in the transfer portal to make a video on, with his Film Manager play count (user, 2027-01-01).
  { key: "portalvideos", label: "Portal Videos" },
  // Holder Videos: generated player videos for Mediavine until a KC Video replaces them (user, 2026-12-25).
  { key: "generate", label: "Generate" },
  { key: "youtube", label: "YouTube Analytics" },
  {
    key: "create", label: "Video Creation", tabs: [
      { key: "suggest", label: "Suggest Video" },
      { key: "workshop", label: "Video Workshop" },
      { key: "concepts", label: "Concepts" },
    ],
  },
  {
    // The YouTube videos' graphics: thumbnails (and how the saved ones did), outlines and the side cards.
    key: "graphics", label: "Graphics", tabs: [
      { key: "thumbnail", label: "Thumbnail" },
      { key: "thumbanalytics", label: "Thumb Analytics" },
      { key: "outline", label: "Outline" },
      { key: "sidegraphics", label: "Side Graphics" },
      // Small clips for those videos, made on request — Player Identification first (user, 2026-11-25).
      { key: "videoassets", label: "Assets" },
    ],
  },
  {
    // Whole-video graphics packages (user, 2026-11-27: their own tab, out of Graphics).
    key: "packages", label: "Packages", tabs: [
      // The player breakdown videos' frames (components/AdminDraftBreakdowns.jsx).
      { key: "breakdowns", label: "Draft Breakdowns" },
      // The same generator for transfer portal breakdowns (user, 2026-11-24).
      { key: "portalbreakdowns", label: "Portal Breakdowns" },
      // After the draft: Pick Grade in the verdict's place (user, 2026-11-24).
      { key: "reactions", label: "Draft Reactions" },
      // A thumbnail for each position's playlist: three of the class + the position's name (user, 2026-12-08).
      { key: "playlistthumbs", label: "Playlist Thumbs" },
      // A college team's 2027 recruiting class, one side of the ball per video (user, 2026-11-27).
      { key: "classbreakdowns", label: "Recruiting Wrap-Up" },
      // Ice Cold Cut-Ups: the outline + thumbnail, and EDIT — straight film, no voiceover (user, 2026-11-29).
      { key: "icecutups", label: "Ice Cold Cut-Ups" },
      // Game Review: the package (outline + thumbnail) + RECORD (his film live, face cam + voice → Live Drop) + EDIT (user, 2026-11-30).
      { key: "gamereview", label: "Game Review" },
      // NFL Drafthouse: the NFL team video — needs + targets (scripted, face cam), then a 7-round Draft Sim mock recorded live with the face cam (user, 2026-12-03).
      { key: "drafthouse", label: "NFL Drafthouse" },
      // Draft Lottery: a video a position — three prospects as scratch-off "lottery tickets", revealed one at a time, then their film (user, 2026-12-04).
      { key: "draftlottery", label: "Draft Lottery" },
    ],
  },
];

function VideosSection({ initialTab, onOpenFilm }) {
  // Portal Videos → Breakdown: the player Portal Breakdowns opens on.
  const [breakdownId, setBreakdownId] = useState(null);
  const [videos, setVideos] = useState([]);
  const [allPlayers, setAllPlayers] = useState([]);
  // Recruits (high schoolers with no player page yet) are taggable too —
  // a recruit-tagged video surfaces on their committed school's team page
  // instead of a player page, since they don't have one (see TeamPage.js's
  // own video-fetch effect).
  const [allRecruits, setAllRecruits] = useState([]);
  // Every schedule26 game — powers the "Game" picker on a CFB-tagged Short
  // (see the Game FieldRow further down), letting PlayerProfile.js's Watch
  // popover show that clip's opponent/date/score.
  const [allGames, setAllGames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  // Defaults to long-form only — Shorts are a much smaller, denser list
  // (and easy to lose track of among the regular breakdowns) so they only
  // show up here when an admin actually asks for them.
  const [formatFilter, setFormatFilter] = useState("videos"); // "videos" | "shorts"
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [migrating, setMigrating] = useState(false);
  const [migrateMessage, setMigrateMessage] = useState("");
  // VIDEO_GROUPS tab: "manage" (the list + editor), "youtube" (YouTube
  // Analytics), "suggest", "workshop", "concepts".
  const [videoTab, setVideoTab] = useState(initialTab || "manage");
  // Wipe Live Drop (user, 2026-12-04): the checklist of every video in it.
  const [wipeOpen, setWipeOpen] = useState(false);
  // Mediavine prep panel (components/admin/MediavinePrep.jsx), per open video.
  const [mvPrepOpen, setMvPrepOpen] = useState(false);
  useEffect(() => { setMvPrepOpen(false); }, [selectedVideo?.id]);
  // The workshop idea to open (just added from Suggest Video).
  const [workshopFocus, setWorkshopFocus] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [videosSnap, playersSnap, recruitsSnap, gamesSnap] = await Promise.all([
          getDocs(collection(db, "videos")),
          getDocs(collection(db, "players")),
          getDocs(collection(db, "recruits")),
          // Every schedule26 game, final or not — lets a CFB-tagged Short
          // reference an upcoming game (e.g. a hype clip ahead of kickoff),
          // not just ones that have already been played.
          getDocs(collection(db, "schedule26")),
        ]);
        const vids = videosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        vids.sort((a, b) => toMs(b.Date) - toMs(a.Date));
        setVideos(vids);

        const players = playersSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((p) => p.Slug);
        players.sort((a, b) => (a.Last || "").localeCompare(b.Last || ""));
        setAllPlayers(players);

        const recruits = recruitsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        recruits.sort((a, b) => (a.Last || "").localeCompare(b.Last || ""));
        setAllRecruits(recruits);

        const games = gamesSnap.docs.map((d) => d.data()).filter((g) => g.Slug && g.Home && g.Away);
        games.sort((a, b) => toMs(b.Date) - toMs(a.Date));
        setAllGames(games);
      } catch (e) {
        console.error("Admin videos fetch error:", e);
        setVideos([]);
        setAllPlayers([]);
        setAllRecruits([]);
        setAllGames([]);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const playersById = useMemo(() => {
    const map = new Map();
    allPlayers.forEach((p) => map.set(p.id, p));
    return map;
  }, [allPlayers]);

  const recruitsById = useMemo(() => {
    const map = new Map();
    allRecruits.forEach((r) => map.set(r.id, r));
    return map;
  }, [allRecruits]);

  const filtered = videos
    .filter((v) => (formatFilter === "shorts" ? v.Short === true : v.Short !== true))
    .filter((v) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      const items = Array.isArray(v.items) ? v.items : [];
      return (
        (v.GenTitle || "").toLowerCase().includes(q) ||
        (v.Video || "").toLowerCase().includes(q) ||
        items.some((it) => {
          const tagged = it.type === "recruit" ? recruitsById.get(it.recruitId) : playersById.get(it.playerId);
          return (tagged && (tagged.First + " " + tagged.Last).toLowerCase().includes(q)) || (it.title || "").toLowerCase().includes(q);
        })
      );
    });

  const selectVideo = (v) => {
    setSelectedVideo(v);
    const items = Array.isArray(v.items) ? v.items : [];
    setFormState({
      Video: v.Video || "",
      Date: toDateInputValue(v.Date) || toDateInputValue(new Date()),
      Tags: v.Tags || [],
      Short: v.Short === true,
      GameSlug: v.GameSlug || "",
      GenTitle: v.GenTitle || "",
      GenThumb: v.GenThumb || "",
      MediavineId: v.MediavineId || "",
      // Empty = public immediately (the normal case). A future PublishAt
      // hides this from every public read (see each page's own video-fetch
      // effect) until that moment passes — same idea as scheduling a
      // YouTube upload to go public later, so the two flip on at the same
      // time instead of the We-Draft side leaking it early.
      PublishAt: toDateTimeLocalValue(v.PublishAt),
      // Every item saved before recruit-tagging existed has no `type` at
      // all — treated as "player" here, same as everywhere else this
      // field is read. At least 3 slots, and one per saved tag beyond that
      // (YouTube Analytics can tag more than 3 players) — a 4th tag must
      // never be dropped by opening and saving the video here.
      items: Array.from({ length: Math.max(DEFAULT_VIDEO_TAGS, items.length) }, (_, i) => ({
        type: items[i]?.type === "recruit" ? "recruit" : "player",
        playerId: items[i]?.playerId || "",
        recruitId: items[i]?.recruitId || "",
        commitment: items[i]?.commitment || "",
        title: items[i]?.title || "",
        thumb: items[i]?.thumb || "",
      })),
    });
    setSaveMessage("");
  };

  const startNewVideo = () => {
    setSelectedVideo({ id: null, isNew: true });
    setFormState({
      Video: "",
      Date: toDateInputValue(new Date()),
      // Matches whichever tab is currently open — adding a video while
      // viewing Shorts almost certainly means adding another Short, and
      // auto-tagged CFB the moment it does (see handleToggleShort's own
      // comment on why) — mirrored here so a brand new Short created
      // directly from the Shorts tab starts the same way a video that gets
      // checked Short mid-edit does.
      Short: formatFilter === "shorts",
      Tags: formatFilter === "shorts" ? ["CFB"] : [],
      GameSlug: "",
      GenTitle: "",
      GenThumb: "",
      MediavineId: "",
      PublishAt: "",
      items: [{ ...BLANK_VIDEO_ITEM }, { ...BLANK_VIDEO_ITEM }, { ...BLANK_VIDEO_ITEM }],
    });
    setSaveMessage("");
  };

  // Suggest Video's "+ Create Video": a Video Workshop idea for him with
  // the suggested title, opened in the workshop.
  const addSuggestionToWorkshop = async (player, title) => {
    try {
      setWorkshopFocus(await addWorkshopIdea(player, title));
      setVideoTab("workshop");
    } catch (e) {
      console.error("Workshop add error:", e);
      alert("Failed to add to the Video Workshop — check console.");
    }
  };

  // The Video Workshop's "Create Video": a new long-form video with that
  // player already tagged and the working title filled in.
  const startSuggestedVideo = (player, title) => {
    setFormatFilter("videos");
    setSelectedVideo({ id: null, isNew: true });
    setFormState({
      Video: "",
      Date: toDateInputValue(new Date()),
      Short: false,
      Tags: ["CFB"],
      GameSlug: "",
      GenTitle: title || "",
      GenThumb: "",
      MediavineId: "",
      PublishAt: "",
      items: [{ ...BLANK_VIDEO_ITEM, playerId: player.id }, { ...BLANK_VIDEO_ITEM }, { ...BLANK_VIDEO_ITEM }],
    });
    setSaveMessage("");
    setVideoTab("manage");
  };

  // Concepts' "Create Video" — up to three of the concept's players tagged,
  // its title, and its date (today if it has none).
  const startConceptVideo = ({ playerIds, title, date }) => {
    const ids = (playerIds || []).filter((id) => playersById.has(id)).slice(0, 3);
    setFormatFilter("videos");
    setSelectedVideo({ id: null, isNew: true });
    setFormState({
      Video: "",
      Date: date || toDateInputValue(new Date()),
      Short: false,
      Tags: ["CFB"],
      GameSlug: "",
      GenTitle: title || "",
      GenThumb: "",
      MediavineId: "",
      PublishAt: "",
      items: [0, 1, 2].map((i) => ({ ...BLANK_VIDEO_ITEM, playerId: ids[i] || "" })),
    });
    setSaveMessage("");
    setVideoTab("manage");
  };

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const handleAddItem = () => {
    setFormState((prev) => prev.items.length >= MAX_VIDEO_TAGS ? prev : { ...prev, items: [...prev.items, { ...BLANK_VIDEO_ITEM }] });
  };

  // Only slots past the default 3 can be removed — the first 3 are always shown.
  const handleRemoveItem = (index) => {
    setFormState((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
  };

  const handleItemChange = (index, field, value) => {
    setFormState((prev) => {
      const items = [...prev.items];
      items[index] = { ...items[index], [field]: value };
      return { ...prev, items };
    });
  };

  // Switching a slot between Player/Recruit clears whichever id belonged
  // to the old type — a slot is one or the other, never both at once.
  const handleItemTypeChange = (index, type) => {
    setFormState((prev) => {
      const items = [...prev.items];
      items[index] = { ...items[index], type, playerId: "", recruitId: "", commitment: "" };
      return { ...prev, items };
    });
  };

  // Snapshots the recruit's current Commitment onto the item the moment
  // they're picked (see BLANK_VIDEO_ITEM's own comment on why) — a plain
  // handleItemChange("recruitId", ...) alone wouldn't capture it.
  const handleRecruitSelect = (index, recruitId) => {
    const r = recruitsById.get(recruitId);
    setFormState((prev) => {
      const items = [...prev.items];
      items[index] = { ...items[index], recruitId, commitment: r?.Commitment || "" };
      return { ...prev, items };
    });
  };

  // Re-snapshots commitment from the recruit's current, live Commitment —
  // offered inline whenever the stored value has drifted from it.
  const handleRefreshCommitment = (index) => {
    setFormState((prev) => {
      const items = [...prev.items];
      const r = recruitsById.get(items[index].recruitId);
      items[index] = { ...items[index], commitment: r?.Commitment || "" };
      return { ...prev, items };
    });
  };

  const handleToggleTag = (tag) => {
    setFormState((prev) => {
      const tags = prev.Tags || [];
      return { ...prev, Tags: tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag] };
    });
  };

  // Checking "This is a Short" auto-tags it CFB — only when nothing's been
  // tagged yet, so this never fights an admin who already deliberately
  // tagged it Draft/Recruiting before flipping the Short checkbox. CFB vs
  // Draft is what PlayerProfile.js's Watch popover uses to pick which
  // design to show (see that file's own comment); Recruiting-tagged Shorts
  // just get the plain CFB-style treatment there, same as an untagged one.
  const handleToggleShort = (checked) => {
    setFormState((prev) => ({
      ...prev,
      Short: checked,
      Tags: checked && (!prev.Tags || prev.Tags.length === 0) ? ["CFB"] : prev.Tags,
    }));
  };

  const isNew = selectedVideo?.isNew === true;

  const handleSave = async () => {
    if (!selectedVideo || !formState) return;
    if (!formState.Video.trim()) {
      setSaveMessage("A video URL is required.");
      return;
    }
    setSaving(true);
    setSaveMessage("");
    try {
      const cleanedItems = formState.items
        .filter((it) => (it.type === "recruit" ? it.recruitId : it.playerId))
        .map((it) => it.type === "recruit"
          ? { type: "recruit", recruitId: it.recruitId, commitment: it.commitment || "", title: it.title.trim(), thumb: it.thumb.trim() }
          : { type: "player", playerId: it.playerId, title: it.title.trim(), thumb: it.thumb.trim() }
        );

      const payload = {
        Video: formState.Video.trim(),
        Date: formState.Date ? new Date(formState.Date) : new Date(),
        Tags: formState.Tags || [],
        // Marks this as a short-form clip (30s-1min, vertical) rather than a
        // long-form breakdown — PlayerProfile.js's own Watch button (hero
        // toolbar) pulls every tagged player's Short-marked videos from this
        // same collection, instead of the regular Videos sidebar (which
        // excludes anything marked Short — see that page's own video-fetch
        // effect).
        Short: !!formState.Short,
        // Only meaningful on a CFB-tagged Short (see the Game FieldRow's own
        // comment) — cleared here regardless of Tags so switching a Short
        // away from CFB after picking a game doesn't leave a stale,
        // unreachable reference sitting in Firestore.
        GameSlug: (formState.Tags || []).includes("CFB") ? (formState.GameSlug || "") : "",
        GenTitle: formState.GenTitle.trim(),
        GenThumb: formState.GenThumb.trim(),
        // Mediavine's id for the same video, uploaded there by hand (their
        // embed snippet's data-video-id). When set, the player page plays
        // it through Mediavine's player — ads included — instead of linking
        // out to YouTube (components/player/PlayerVideoPlayer.jsx). A pasted
        // whole snippet is cut down to the id.
        MediavineId: mediavineIdFrom(formState.MediavineId),
        // null (not "", which Firestore would store as a truthy string
        // every reader would then have to also treat as "no schedule") once
        // the admin clears the field — every public read treats "no
        // PublishAt at all" and "PublishAt in the past" identically.
        PublishAt: formState.PublishAt ? new Date(formState.PublishAt) : null,
        items: cleanedItems,
        playerIds: cleanedItems.filter((it) => it.type === "player").map((it) => it.playerId),
        // recruitIds is admin-side bookkeeping only (which recruits are
        // tagged, for this panel's own search/list). recruitSchools is
        // what TeamPage.js actually queries against — each tagged
        // recruit's *snapshotted* Commitment (see BLANK_VIDEO_ITEM's own
        // comment), deliberately not a live lookup, so surfacing a
        // recruit's video on their team page never needs public read
        // access to the recruits collection.
        recruitIds: cleanedItems.filter((it) => it.type === "recruit").map((it) => it.recruitId),
        recruitSchools: [...new Set(cleanedItems.filter((it) => it.type === "recruit" && it.commitment).map((it) => it.commitment))],
        updatedAt: serverTimestamp(),
      };

      if (isNew) {
        const newRef = await addDoc(collection(db, "videos"), payload);
        const newVideo = { id: newRef.id, ...payload };
        setVideos((prev) => [newVideo, ...prev].sort((a, b) => toMs(b.Date) - toMs(a.Date)));
        setSelectedVideo(newVideo);
        setSaveMessage("Video created.");
      } else {
        await updateDoc(doc(db, "videos", selectedVideo.id), payload);
        setVideos((prev) =>
          prev.map((v) => (v.id === selectedVideo.id ? { ...v, ...payload } : v))
            .sort((a, b) => toMs(b.Date) - toMs(a.Date))
        );
        setSaveMessage("Saved.");
      }
      // Each class's newest Mediavine videos (utils/video/classVideos.js).
      if (payload.MediavineId || selectedVideo?.MediavineId) rebuildClassVideos().catch((e) => console.error("class videos rebuild:", e));
    } catch (e) {
      console.error("Admin video save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!selectedVideo || isNew) return;
    if (!window.confirm("Delete this video entry? This cannot be undone.")) return;
    setRemoving(true);
    setSaveMessage("");
    try {
      await deleteDoc(doc(db, "videos", selectedVideo.id));
      if (selectedVideo.MediavineId) rebuildClassVideos().catch((e) => console.error("class videos rebuild:", e));
      setVideos((prev) => prev.filter((v) => v.id !== selectedVideo.id));
      setSelectedVideo(null);
      setFormState(null);
      setSaveMessage("");
    } catch (e) {
      console.error("Admin video remove error:", e);
      setSaveMessage("Failed to remove — check console.");
    } finally {
      setRemoving(false);
    }
  };

  // ── One-time migration for videos saved before the playerId schema —
  // resolves each legacy item's `slug` against the currently-loaded player
  // list and rewrites `items`/`playerIds` in place. Additive only: the old
  // `slugs` field on the doc is left untouched rather than deleted, and any
  // doc whose slug no longer matches a real player (e.g. a since-deleted
  // player) is skipped and reported rather than silently dropped. ──
  const migrateLegacyVideos = async () => {
    setMigrating(true);
    setMigrateMessage("");
    const slugToId = new Map(allPlayers.map((p) => [p.Slug, p.id]));
    const unresolved = new Set();
    let migratedCount = 0;
    try {
      const legacy = videos.filter((v) =>
        !Array.isArray(v.playerIds) &&
        Array.isArray(v.items) &&
        v.items.some((it) => it.slug && !it.playerId)
      );

      for (const v of legacy) {
        const items = v.items
          .map((it) => {
            if (it.playerId) return it;
            const id = slugToId.get(it.slug);
            if (!id) { if (it.slug) unresolved.add(it.slug); return null; }
            return { playerId: id, title: it.title || "", thumb: it.thumb || "" };
          })
          .filter(Boolean);
        if (items.length === 0) continue;
        await updateDoc(doc(db, "videos", v.id), {
          items,
          playerIds: items.map((it) => it.playerId),
          updatedAt: serverTimestamp(),
        });
        migratedCount++;
      }

      setVideos((prev) => prev.map((v) => {
        const match = legacy.find((lv) => lv.id === v.id);
        if (!match) return v;
        const items = match.items
          .map((it) => (it.playerId ? it : (slugToId.get(it.slug) ? { playerId: slugToId.get(it.slug), title: it.title || "", thumb: it.thumb || "" } : null)))
          .filter(Boolean);
        return items.length > 0 ? { ...v, items, playerIds: items.map((it) => it.playerId) } : v;
      }));

      setMigrateMessage(
        migratedCount + " video" + (migratedCount !== 1 ? "s" : "") + " migrated to player IDs." +
        (unresolved.size > 0 ? " Unresolved slugs (no matching player): " + Array.from(unresolved).join(", ") : "")
      );
    } catch (e) {
      console.error("Admin video migration error:", e);
      setMigrateMessage("Migration failed — check console.");
    } finally {
      setMigrating(false);
    }
  };

  const activeVideoGroup = VIDEO_GROUPS.find((g) => (g.tabs ? g.tabs.some((t) => t.key === videoTab) : g.key === videoTab)) || VIDEO_GROUPS[0];

  return (
    <>
    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "16px" }}>
      {VIDEO_GROUPS.map((g) => {
        const active = g.key === activeVideoGroup.key;
        return (
          <button
            key={g.key}
            onClick={() => { setBreakdownId(null); setVideoTab(g.tabs ? (activeVideoGroup.key === g.key ? videoTab : g.tabs[0].key) : g.key); }}
            style={{
              padding: "8px 18px", fontWeight: 900, fontSize: "13px",
              textTransform: "uppercase", letterSpacing: "0.05em",
              border: "2px solid " + BLUE, borderRadius: "8px", cursor: "pointer",
              background: active ? BLUE : "#fff",
              color: active ? "#fff" : BLUE,
            }}
          >
            {g.label}
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => setWipeOpen(true)}
        title="Delete the videos in C:\KC Holdings\KC Entertainment\Live Drop — pick which to keep"
        style={{
          marginLeft: "auto", padding: "8px 14px", fontWeight: 900, fontSize: "13px",
          textTransform: "uppercase", letterSpacing: "0.05em",
          border: "2px solid #b91c1c", borderRadius: "8px", cursor: "pointer", background: "#fff", color: "#b91c1c",
        }}
      >
        🗑 Wipe Live Drop
      </button>
    </div>
    {wipeOpen && <LiveDropWipe onClose={() => setWipeOpen(false)} />}
    {activeVideoGroup.tabs && (
      <div style={{ display: "flex", gap: "6px", marginBottom: "16px", paddingLeft: "12px", borderLeft: "3px solid " + GOLD }}>
        {activeVideoGroup.tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => { setBreakdownId(null); setVideoTab(t.key); }}
            style={{
              padding: "5px 14px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.05em",
              border: "2px solid " + GOLD, borderRadius: "20px", cursor: "pointer",
              background: videoTab === t.key ? GOLD : "#fff",
              color: videoTab === t.key ? "#fff" : "#8a5a00",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
    )}
    {videoTab === "suggest" && (
      <VideoSuggester
        players={allPlayers}
        videos={videos}
        generateSlug={generateSlug}
        stateNames={STATE_NAME_BY_ABBR}
        // A suggestion added to We-Draft from the panel — taggable right away.
        onPlayerAdded={(p) => setAllPlayers((prev) => [...prev, p].sort((a, b) => (a.Last || "").localeCompare(b.Last || "")))}
        onPlayerUpdated={(p) => setAllPlayers((prev) => prev.map((x) => (x.id === p.id ? p : x)))}
        // "+ Create Video" starts a Video Workshop idea.
        onCreate={addSuggestionToWorkshop}
        onClose={() => setVideoTab("manage")}
      />
    )}
    {videoTab === "workshop" && <VideoWorkshop players={allPlayers} focusId={workshopFocus} onCreateVideo={startSuggestedVideo} />}
    {videoTab === "concepts" && <VideoConcepts players={allPlayers} onCreateVideo={startConceptVideo} />}
    {videoTab === "portalvideos" && <AdminPortalVideos players={allPlayers} videos={videos} ready={!loading} onOpenFilm={onOpenFilm} onBreakdown={(id) => { setBreakdownId(id); setVideoTab("portalbreakdowns"); }} />}
    {videoTab === "generate" && <HolderVideos />}
    {videoTab === "youtube" && <AdminYouTubeAnalytics />}
    {videoTab === "thumbnail" && <AdminYouTubeGraphics key="thumbnail" kind="thumbnail" />}
    {videoTab === "outline" && <AdminYouTubeGraphics key="outline" kind="outline" />}
    {videoTab === "sidegraphics" && <AdminSideGraphics />}
    {videoTab === "breakdowns" && <AdminDraftBreakdowns key="draft" kind="draft" />}
    {videoTab === "portalbreakdowns" && <AdminDraftBreakdowns key="portal" kind="portal" startId={breakdownId} />}
    {videoTab === "reactions" && <AdminDraftBreakdowns key="reaction" kind="reaction" />}
    {videoTab === "classbreakdowns" && <AdminClassBreakdowns />}
    {videoTab === "icecutups" && <AdminYouTubeGraphics key="icecutups" pkg="icecold" kind="outline" />}
    {videoTab === "gamereview" && <AdminYouTubeGraphics key="gamereview" pkg="gamereview" kind="outline" />}
    {videoTab === "drafthouse" && <DrafthousePackage />}
    {videoTab === "draftlottery" && <DraftLotteryPackage />}
    {videoTab === "playlistthumbs" && <PlaylistThumbs />}
    {videoTab === "videoassets" && <AdminVideoAssets />}
    {videoTab === "thumbanalytics" && <AdminThumbAnalytics />}
    {videoTab === "manage" && (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 420px", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Videos
          </div>
          <button
            onClick={migrateLegacyVideos}
            disabled={migrating || loading}
            title="Backfill playerIds on videos still using the old slug-only schema"
            style={{
              marginLeft: "auto", background: "transparent", color: "#fff", border: "2px solid #fff",
              borderRadius: "6px", padding: "5px 11px", fontWeight: 900, fontSize: "11px",
              textTransform: "uppercase", letterSpacing: "0.04em", cursor: migrating || loading ? "default" : "pointer",
              opacity: migrating || loading ? 0.6 : 1,
            }}
          >
            {migrating ? "Migrating..." : "Migrate Legacy Videos"}
          </button>
          <button
            onClick={startNewVideo}
            style={{
              background: GOLD, color: "#fff", border: "none",
              borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
            }}
          >
            + Add Video
          </button>
        </div>
        <div style={{ padding: "12px 14px 0", display: "flex", gap: "8px" }}>
          {[{ key: "videos", label: "Videos" }, { key: "shorts", label: "Shorts" }].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFormatFilter(f.key)}
              style={{
                padding: "6px 16px", fontWeight: 900, fontSize: "12px",
                textTransform: "uppercase", letterSpacing: "0.04em",
                border: "2px solid " + GOLD, borderRadius: "20px", cursor: "pointer",
                background: formatFilter === f.key ? BLUE : "#fff",
                color: formatFilter === f.key ? "#fff" : BLUE,
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee" }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, URL, or player name..."
            style={{ width: "100%", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 12px", fontWeight: 700, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
          />
        </div>

        {migrateMessage && (
          <div style={{ padding: "10px 14px", borderBottom: "1px solid #eee", fontSize: "12px", fontWeight: 700, color: "#555" }}>
            {migrateMessage}
          </div>
        )}

        {loading ? (
          <LoadingSpinner label="Loading" size={28} minHeight="100px" />
        ) : filtered.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No videos match.</div>
        ) : (
          <div style={{ maxHeight: "640px", overflowY: "auto" }}>
            <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
              {filtered.length} video{filtered.length !== 1 ? "s" : ""}
            </div>
            {filtered.map((v) => {
              const isSelected = selectedVideo?.id === v.id;
              const items = Array.isArray(v.items) ? v.items : [];
              const displayTitle = v.GenTitle || items[0]?.title || "Untitled Video";
              // Shorts always show the We-Draft shield instead of a real
              // thumbnail — a quick highlight clip doesn't get a bespoke
              // custom thumb the way a long-form breakdown does, so this
              // keeps every Short's list row visually consistent rather
              // than a mix of blank boxes and whatever GenThumb happens to
              // have (usually nothing, for this format).
              const displayThumb = v.Short ? "/wd-icon-512.png" : (v.GenThumb || items[0]?.thumb || "");
              return (
                <div
                  key={v.id}
                  onClick={() => selectVideo(v)}
                  style={{
                    display: "flex", gap: "10px",
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <div style={{ flexShrink: 0, width: "64px", height: "36px", borderRadius: "4px", background: v.Short ? "#f2f4f6" : "#111", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {displayThumb && (
                      <img
                        src={displayThumb}
                        alt=""
                        style={v.Short
                          ? { width: "26px", height: "26px", objectFit: "contain" }
                          : { width: "100%", height: "100%", objectFit: "cover" }}
                        onError={(e) => { e.currentTarget.style.display = "none"; }}
                      />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {/* No inline "Short" badge here — the Videos/Shorts
                        toggle above already separates the two, so every row
                        in view is the same format. */}
                    <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {displayTitle}
                    </div>
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "2px" }}>
                      {/* timeZone: "UTC" — Date is a date-only value from
                          the <input type="date"> below, stored as UTC
                          midnight; formatting it in the browser's local
                          zone instead shifted it a day early for anyone
                          west of UTC. */}
                      {v.Date ? new Date(toMs(v.Date)).toLocaleDateString(undefined, { timeZone: "UTC" }) : "No date"}
                      {(v.Tags || []).length > 0 && " · " + v.Tags.join(", ")}
                    </div>
                    {/* Only while still in the future — once PublishAt
                        passes this is publicly visible same as any other
                        video, so the badge would just be stale noise. */}
                    {v.PublishAt && toMs(v.PublishAt) > Date.now() && (
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 900, color: "#92650a", background: "#fff3d9", borderRadius: "8px", padding: "1px 7px", marginTop: "4px", textTransform: "uppercase", letterSpacing: "0.02em" }}>
                        🕒 Scheduled {new Date(toMs(v.PublishAt)).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                      </div>
                    )}
                    {items.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "4px" }}>
                        {items.map((it, i) => {
                          if (it.type === "recruit") {
                            const r = recruitsById.get(it.recruitId);
                            return (
                              <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 700, color: "#8a5a00", background: "#fff3d9", borderRadius: "8px", padding: "1px 7px" }}>
                                {r ? r.First + " " + r.Last + " (Recruit)" : "Unmigrated recruit"}
                              </span>
                            );
                          }
                          const p = playersById.get(it.playerId);
                          return (
                            <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 700, color: "#666", background: "#f0f0f0", borderRadius: "8px", padding: "1px 7px" }}>
                              {p ? p.First + " " + p.Last : "Unmigrated player"}
                              {p?.Slug && (
                                <a
                                  href={"/player/" + p.Slug}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  title="Open player page in a new tab"
                                  style={{ color: BLUE, textDecoration: "none", fontWeight: 900 }}
                                >
                                  ↗
                                </a>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {isNew ? "New Video" : selectedVideo ? "Edit Video" : "Select a Video"}
          </div>
        </div>

        {!selectedVideo || !formState ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a video from the list to edit it, or "+ Add Video" to create one.
          </div>
        ) : (
          <div style={{ padding: "16px", maxHeight: "720px", overflowY: "auto" }}>
            <FieldGroup>
              <FieldRow label="Video URL">
                <input value={formState.Video} onChange={(e) => handleFieldChange("Video", e.target.value)} placeholder="https://youtu.be/..." style={inputStyle} />
              </FieldRow>
              <FieldRow label="Mediavine ID">
                <div style={{ display: "flex", gap: "6px" }}>
                  <input value={formState.MediavineId || ""} onChange={(e) => handleFieldChange("MediavineId", e.target.value)} placeholder="Paste the Mediavine embed code or its video id" style={inputStyle} />
                  {!isNew && selectedVideo && (
                    <button
                      type="button"
                      onClick={() => setMvPrepOpen((o) => !o)}
                      title="Download the files for Mediavine, copy the form fields, paste the embed back"
                      style={{ flexShrink: 0, border: "none", borderRadius: "6px", padding: "0 12px", background: mvPrepOpen ? "#333" : BLUE, color: "#fff", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer", whiteSpace: "nowrap" }}
                    >
                      {mvPrepOpen ? "Close prep" : "Mediavine prep"}
                    </button>
                  )}
                </div>
                {mvPrepOpen && !isNew && selectedVideo && (
                  <MediavinePrep
                    video={selectedVideo}
                    playersById={playersById}
                    onSaved={(id) => {
                      setFormState((f) => (f ? { ...f, MediavineId: id } : f));
                      setSelectedVideo((v) => (v ? { ...v, MediavineId: id } : v));
                      setVideos((prev) => prev.map((v) => (v.id === selectedVideo.id ? { ...v, MediavineId: id } : v)));
                    }}
                  />
                )}
                <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                  Optional. After uploading this video to Mediavine, paste its embed code (or just the id) here — the player page then plays it with Mediavine's player and ads, with a Watch on YouTube button under it.
                </div>
              </FieldRow>
              <FieldRow label="Date">
                <input type="date" value={formState.Date} onChange={(e) => handleFieldChange("Date", e.target.value)} style={inputStyle} />
              </FieldRow>
              <FieldRow label="Publish At">
                <input
                  type="datetime-local"
                  value={formState.PublishAt}
                  onChange={(e) => handleFieldChange("PublishAt", e.target.value)}
                  style={inputStyle}
                />
                <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                  Optional. Leave blank to publish immediately. Set a future date/time to hide this everywhere on We-Draft until that moment — matches a YouTube upload scheduled to go public later, so both flip on together instead of this leaking early. Your device's own local time.
                </div>
                {formState.PublishAt && new Date(formState.PublishAt).getTime() > Date.now() && (
                  <div style={{ marginTop: "6px", display: "inline-flex", alignItems: "center", gap: "6px", padding: "4px 10px", borderRadius: "20px", background: "#fff8e6", border: `1px solid ${GOLD}`, fontSize: "11px", fontWeight: 900, color: "#92650a", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                    🕒 Scheduled — hidden until {new Date(formState.PublishAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  </div>
                )}
              </FieldRow>
              <FieldRow label="Format">
                <label style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "13px" }}>
                  <input
                    type="checkbox"
                    checked={formState.Short}
                    onChange={(e) => handleToggleShort(e.target.checked)}
                    style={{ width: "16px", height: "16px", accentColor: BLUE }}
                  />
                  This is a Short (30s–1min, vertical)
                </label>
                <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                  A tagged player's most recent Short surfaces as a "▶ Watch" button on their player page (autoplays in a popup) — separate from the regular Videos sidebar below, which only shows long-form videos.
                </div>
              </FieldRow>
              <FieldRow label="Tags">
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {VIDEO_TAGS.map((tag) => {
                    const active = (formState.Tags || []).includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleToggleTag(tag)}
                        style={{
                          padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                          textTransform: "uppercase", letterSpacing: "0.04em",
                          border: "2px solid " + GOLD, borderRadius: "20px", cursor: "pointer",
                          background: active ? BLUE : "#fff",
                          color: active ? "#fff" : BLUE,
                        }}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                  Recruiting-tagged videos are excluded from the Community Board sidebar. An untagged video is treated as CFB everywhere.
                </div>
              </FieldRow>
              {/* Game — only for a CFB-tagged Short. PlayerProfile.js's
                  Watch popover reads this back to show that clip's
                  opponent/date/score right under the video; a Short doesn't
                  need to be *about* the game (a hype clip works fine) since
                  this is purely "which game does this belong to," not "is
                  this clip footage from that game." Offered games are
                  narrowed to ones this Short's own tagged player(s)/
                  recruit(s) actually played — Home or Away matches one of
                  their schools — and already Final, since the popover shows
                  a final score, not a scheduled one. */}
              {formState.Short && (formState.Tags || []).includes("CFB") && (() => {
                const taggedSchools = new Set(
                  formState.items
                    .map((it) => it.type === "recruit" ? it.commitment : (playersById.get(it.playerId)?.School))
                    .filter(Boolean)
                );
                const relevantGames = taggedSchools.size > 0
                  ? allGames.filter((g) => g.Final === true && (taggedSchools.has(g.Home) || taggedSchools.has(g.Away)))
                  : [];
                return (
                  <FieldRow label="Game (optional)">
                    <GameLookupCombobox
                      gameSlug={formState.GameSlug}
                      onChange={(slug) => handleFieldChange("GameSlug", slug)}
                      games={relevantGames}
                      placeholder={taggedSchools.size > 0 ? "Search team vs team..." : "Tag a player/recruit above first"}
                    />
                    <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                      Only final games involving this Short's tagged player(s)' team(s) are offered. Tagging a game shows its opponent, date, and score on the Watch popover — leave blank for a Short that isn't tied to one specific game.
                    </div>
                  </FieldRow>
                );
              })()}
              <FieldRow label="Generic Title (fallback if no player match)">
                <input value={formState.GenTitle} onChange={(e) => handleFieldChange("GenTitle", e.target.value)} placeholder="e.g. 2026 Impact Freshman RBs" style={inputStyle} />
              </FieldRow>
              <FieldRow label="Generic Thumbnail URL (fallback)">
                <input value={formState.GenThumb} onChange={(e) => handleFieldChange("GenThumb", e.target.value)} placeholder="https://..." style={inputStyle} />
              </FieldRow>
            </FieldGroup>

            <div style={{ height: "1px", background: "#eee", margin: "16px 0" }} />

            {formState.items.map((item, i) => {
              const isRecruit = item.type === "recruit";
              return (
              <div key={i} style={{ marginBottom: i < formState.items.length - 1 ? "18px" : 0 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                  <div style={{ fontSize: "11px", fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    Tag {i + 1}
                  </div>
                  <div style={{ display: "flex", gap: "4px" }}>
                    {i >= DEFAULT_VIDEO_TAGS && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(i)}
                        title="Remove this tag"
                        style={{ padding: "3px 8px", fontWeight: 900, fontSize: "10px", border: "2px solid #c0392b", borderRadius: "14px", cursor: "pointer", background: "#fff", color: "#c0392b" }}
                      >
                        ✕
                      </button>
                    )}
                    {["player", "recruit"].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => handleItemTypeChange(i, t)}
                        style={{
                          padding: "3px 10px", fontWeight: 900, fontSize: "10px",
                          textTransform: "uppercase", letterSpacing: "0.04em",
                          border: "2px solid " + GOLD, borderRadius: "14px", cursor: "pointer",
                          background: (t === "recruit") === isRecruit ? BLUE : "#fff",
                          color: (t === "recruit") === isRecruit ? "#fff" : BLUE,
                        }}
                      >
                        {t === "player" ? "Player" : "Recruit"}
                      </button>
                    ))}
                  </div>
                </div>
                <FieldGroup>
                  <FieldRow label={isRecruit ? "Recruit" : "Player"}>
                    {isRecruit ? (
                      <PlayerLookupCombobox
                        playerId={item.recruitId}
                        onChange={(v) => handleRecruitSelect(i, v)}
                        players={allRecruits}
                        placeholder="Search recruit by name..."
                        getSubtitle={(r) => `${r.Position || "—"} · ${r.Commitment || "Uncommitted"}`}
                      />
                    ) : (
                      <PlayerLookupCombobox
                        playerId={item.playerId}
                        onChange={(v) => handleItemChange(i, "playerId", v)}
                        players={allPlayers}
                      />
                    )}
                    {(() => {
                      if (isRecruit) {
                        const r = recruitsById.get(item.recruitId);
                        if (!r) return null;
                        // commitment on the item is a snapshot (see
                        // BLANK_VIDEO_ITEM's own comment) — flag it here
                        // and offer a one-click refresh whenever it's
                        // drifted from the recruit's actual, current
                        // Commitment, so this doesn't just go silently
                        // stale forever.
                        const stale = item.commitment && r.Commitment && item.commitment !== r.Commitment;
                        return (
                          <div style={{ marginTop: "6px" }}>
                            <div style={{ fontSize: "11px", fontWeight: 700, color: "#888" }}>
                              No player page yet — shows on {item.commitment || "their committed school"}'s team page instead.
                            </div>
                            {stale && (
                              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "4px", fontSize: "11px", fontWeight: 800, color: "#a5720a" }}>
                                ⚠ Now committed to {r.Commitment} — this tag still points at {item.commitment}.
                                <button
                                  type="button"
                                  onClick={() => handleRefreshCommitment(i)}
                                  style={{ border: "none", background: "none", color: BLUE, fontWeight: 900, cursor: "pointer", textDecoration: "underline", padding: 0 }}
                                >
                                  Refresh
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      }
                      const p = playersById.get(item.playerId);
                      return p?.Slug ? (
                        <a
                          href={"/player/" + p.Slug}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ display: "inline-block", marginTop: "6px", fontSize: "11px", fontWeight: 800, color: BLUE, textDecoration: "none" }}
                        >
                          View player page ↗
                        </a>
                      ) : null;
                    })()}
                  </FieldRow>
                  <FieldRow label="Title override">
                    <input value={item.title} onChange={(e) => handleItemChange(i, "title", e.target.value)} placeholder="Shown wherever this video appears for them" style={inputStyle} />
                  </FieldRow>
                  <FieldRow label="Thumbnail URL">
                    <input value={item.thumb} onChange={(e) => handleItemChange(i, "thumb", e.target.value)} placeholder="https://..." style={inputStyle} />
                  </FieldRow>
                </FieldGroup>
              </div>
              );
            })}

            {formState.items.length < MAX_VIDEO_TAGS && (
              <button
                type="button"
                onClick={handleAddItem}
                style={{
                  width: "100%", marginTop: "14px",
                  background: "#fff", color: BLUE, border: "2px dashed " + GOLD,
                  borderRadius: "8px", padding: "9px", fontWeight: 900, fontSize: "12px",
                  textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                }}
              >
                + Add Tag ({formState.items.length}/{MAX_VIDEO_TAGS})
              </button>
            )}

            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                width: "100%", marginTop: "18px",
                background: BLUE, color: "#fff", border: "2px solid " + GOLD,
                borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving ? "default" : "pointer",
                opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? "Saving..." : isNew ? "Create Video" : "Save Changes"}
            </button>

            {!isNew && (
              <button
                onClick={handleRemove}
                disabled={removing}
                style={{
                  width: "100%", marginTop: "8px",
                  background: "#fff", color: "#c0392b", border: "2px solid #c0392b",
                  borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                  textTransform: "uppercase", letterSpacing: "0.06em", cursor: removing ? "default" : "pointer",
                  opacity: removing ? 0.6 : 1,
                }}
              >
                {removing ? "Removing..." : "Delete Video"}
              </button>
            )}

            {saveMessage && (
              <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") || saveMessage.includes("required") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
    )}
    </>
  );
}

const REQUEST_TABS = [
  { key: "playerRequests", label: "Player Requests" },
  { key: "issueReports", label: "Issue Reports" },
];

// ── Requests section — surfaces the two "Request a Player" / "Report an
// Issue" forms on UserProfile.js (playerRequests / userReports). Each one is
// Open until an admin resolves it: Resolve opens a reply box, and sending
// writes a userMessages doc (utils/userMessages.js — shows in the
// submitter's profile hub Messages tab + Navbar sticker) and stamps the
// request with status / reply / resolvedAt so it moves to the Resolved view.
// Delete is still there for spam. ──
const REQUEST_REPLY_TEMPLATES = {
  playerRequests: {
    resolved: (r) => `Thanks for the request! ${r.playerName || "This player"}${r.school ? ` (${r.school})` : ""} is now on We-Draft.`,
    declined: (r) => `Thanks for the request! We aren't able to add ${r.playerName || "this player"} right now, but we'll keep it in mind.`,
  },
  userReports: {
    resolved: () => "Thanks for letting us know — this has been fixed.",
    declined: () => "Thanks for the feedback! We looked into it and aren't making a change right now, but we appreciate you sending it.",
  },
};

function requestSubject(collectionName, r) {
  if (collectionName === "playerRequests") {
    const extra = [r.school, r.position].filter(Boolean).join(", ");
    return `Player request: ${r.playerName || "—"}${extra ? ` (${extra})` : ""}`;
  }
  return "Your issue report";
}

function RequestsSection() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("playerRequests");
  const [view, setView] = useState("open");
  const [playerRequests, setPlayerRequests] = useState([]);
  const [issueReports, setIssueReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchErrors, setFetchErrors] = useState([]);
  const [removingId, setRemovingId] = useState(null);
  // The row whose reply box is open: { id, outcome, message }.
  const [replying, setReplying] = useState(null);
  const [sendingId, setSendingId] = useState(null);

  useEffect(() => {
    const fetchAll = async () => {
      setLoading(true);
      setFetchErrors([]);
      const errors = [];
      const [prRes, urRes] = await Promise.allSettled([
        getDocs(collection(db, "playerRequests")),
        getDocs(collection(db, "userReports")),
      ]);

      let prRows = [];
      if (prRes.status === "fulfilled") {
        prRows = prRes.value.docs.map((d) => ({ id: d.id, ...d.data() }));
        prRows.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
        setPlayerRequests(prRows);
      } else {
        console.error("Admin player requests fetch error:", prRes.reason);
        setPlayerRequests([]);
        errors.push("Player Requests: " + (prRes.reason?.message || "read failed."));
      }

      let urRows = [];
      if (urRes.status === "fulfilled") {
        urRows = urRes.value.docs.map((d) => ({ id: d.id, ...d.data() }));
        urRows.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
        setIssueReports(urRows);
      } else {
        console.error("Admin issue reports fetch error:", urRes.reason);
        setIssueReports([]);
        errors.push("Issue Reports: " + (urRes.reason?.message || "read failed."));
      }

      setFetchErrors(errors);
      setLoading(false);

      // Mark everything just shown as read — a doc with no `read` field at
      // all (every one submitted before this existed) counts as unread too.
      // This is what clears the sidebar's sticker: AdminPanel's own count
      // effect refetches on every activeSection change. Fire-and-forget.
      const unreadPr = prRows.filter((r) => r.read !== true);
      const unreadUr = urRows.filter((r) => r.read !== true);
      if (unreadPr.length > 0 || unreadUr.length > 0) {
        try {
          await Promise.all([
            ...unreadPr.map((r) => updateDoc(doc(db, "playerRequests", r.id), { read: true })),
            ...unreadUr.map((r) => updateDoc(doc(db, "userReports", r.id), { read: true })),
          ]);
          if (unreadPr.length > 0) setPlayerRequests((prev) => prev.map((r) => ({ ...r, read: true })));
          if (unreadUr.length > 0) setIssueReports((prev) => prev.map((r) => ({ ...r, read: true })));
        } catch (e) {
          console.error("Admin mark-requests-read error:", e);
        }
      }
    };
    fetchAll();
  }, []);

  const collectionName = activeTab === "playerRequests" ? "playerRequests" : "userReports";
  const setList = activeTab === "playerRequests" ? setPlayerRequests : setIssueReports;
  const isResolved = (r) => r.status === "resolved" || r.status === "declined";

  const handleDelete = async (id) => {
    const label = activeTab === "playerRequests" ? "player request" : "report";
    if (!window.confirm("Delete this " + label + "? This cannot be undone.")) return;
    setRemovingId(id);
    try {
      await deleteDoc(doc(db, collectionName, id));
      setList((prev) => prev.filter((r) => r.id !== id));
    } catch (e) {
      console.error("Admin delete " + collectionName + " error:", e);
      alert("Failed to delete — check console.");
    } finally {
      setRemovingId(null);
    }
  };

  const openReply = (r, outcome = "resolved") => {
    setReplying({ id: r.id, outcome, message: REQUEST_REPLY_TEMPLATES[collectionName][outcome](r) });
  };

  // sendMessage false = close it out quietly (no userMessages doc).
  const resolve = async (r, sendMessage) => {
    const toUid = r.requestedBy || r.submittedBy;
    const message = (replying?.message || "").trim();
    const outcome = replying?.outcome || "resolved";
    if (sendMessage && !toUid) { alert("This request has no user id on it — can't send a message. Resolve without a message instead."); return; }
    if (sendMessage && !message) { alert("Write a message first."); return; }
    setSendingId(r.id);
    try {
      if (sendMessage) {
        await addDoc(collection(db, "userMessages"), {
          toUid, kind: "requestReply", source: collectionName, requestId: r.id,
          subject: requestSubject(collectionName, r),
          original: collectionName === "playerRequests" ? "" : (r.message || ""),
          message, outcome, read: false, createdAt: serverTimestamp(),
        });
      }
      const patch = {
        status: outcome, resolvedAt: serverTimestamp(), resolvedBy: user?.uid || null,
        reply: sendMessage ? message : "",
      };
      await updateDoc(doc(db, collectionName, r.id), patch);
      setList((prev) => prev.map((x) => (x.id === r.id ? { ...x, ...patch, resolvedAt: { seconds: Date.now() / 1000 } } : x)));
      setReplying(null);
    } catch (e) {
      console.error("Admin resolve " + collectionName + " error:", e);
      alert("Failed to resolve — check console.");
    } finally {
      setSendingId(null);
    }
  };

  const reopen = async (r) => {
    setSendingId(r.id);
    try {
      await updateDoc(doc(db, collectionName, r.id), { status: deleteField(), resolvedAt: deleteField(), resolvedBy: deleteField() });
      setList((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: undefined, resolvedAt: undefined } : x)));
    } catch (e) {
      console.error("Admin reopen error:", e);
      alert("Failed to reopen — check console.");
    } finally {
      setSendingId(null);
    }
  };

  const allRows = activeTab === "playerRequests" ? playerRequests : issueReports;
  const activeRows = allRows.filter((r) => (view === "open" ? !isResolved(r) : isResolved(r)));
  const colCount = activeTab === "playerRequests" ? 6 : 4;
  const smallBtn = (color, filled) => ({
    background: filled ? color : "none", border: "2px solid " + (filled ? color : "#ddd"), borderRadius: "6px",
    color: filled ? "#fff" : color, cursor: "pointer", fontSize: "11px", fontWeight: 800, padding: "5px 10px",
    textTransform: "uppercase", letterSpacing: "0.04em", whiteSpace: "nowrap",
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
        {REQUEST_TABS.map((t) => {
          const rows = t.key === "playerRequests" ? playerRequests : issueReports;
          const count = rows.filter((r) => !isResolved(r)).length;
          return (
            <button
              key={t.key}
              onClick={() => { setActiveTab(t.key); setReplying(null); }}
              style={{
                padding: "9px 18px", fontWeight: 900, fontSize: "13px",
                textTransform: "uppercase", letterSpacing: "0.05em",
                border: "2px solid " + BLUE, borderRadius: "8px", cursor: "pointer",
                background: activeTab === t.key ? BLUE : "#fff",
                color: activeTab === t.key ? "#fff" : BLUE,
              }}
            >
              {t.label}{count > 0 ? " (" + count + ")" : ""}
            </button>
          );
        })}
        <div style={{ marginLeft: "auto", display: "flex", border: "2px solid #ddd", borderRadius: "8px", overflow: "hidden" }}>
          {[["open", "Open"], ["resolved", "Resolved"]].map(([k, label]) => (
            <button key={k} onClick={() => { setView(k); setReplying(null); }} style={{
              padding: "7px 14px", border: "none", cursor: "pointer", fontSize: "11px", fontWeight: 900,
              textTransform: "uppercase", letterSpacing: "0.05em",
              background: view === k ? "#333" : "#fff", color: view === k ? "#fff" : "#666",
            }}>{label}</button>
          ))}
        </div>
      </div>

      {!loading && fetchErrors.length > 0 && (
        <div style={{ padding: "10px 16px", background: "#fff3f0", border: "2px solid #c0392b", borderRadius: "8px" }}>
          {fetchErrors.map((msg, i) => (
            <div key={i} style={{ fontSize: "12px", fontWeight: 700, color: "#a52a1e" }}>⚠ {msg}</div>
          ))}
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading requests" size={28} minHeight="100px" />
      ) : activeRows.length === 0 ? (
        <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
          {view === "open"
            ? (activeTab === "playerRequests" ? "No open player requests." : "No open issue reports.")
            : (activeTab === "playerRequests" ? "No resolved player requests yet." : "No resolved issue reports yet.")}
        </div>
      ) : (
        <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: BLUE }}>
                  {activeTab === "playerRequests" ? (
                    <>
                      <th style={thStyle}>Player</th>
                      <th style={thStyle}>School</th>
                      <th style={thStyle}>Position</th>
                      <th style={thStyle}>Requested By</th>
                      <th style={thStyle}>Date</th>
                    </>
                  ) : (
                    <>
                      <th style={thStyle}>Message</th>
                      <th style={thStyle}>Submitted By</th>
                      <th style={thStyle}>Date</th>
                    </>
                  )}
                  <th style={{ ...thStyle, textAlign: "right" }}></th>
                </tr>
              </thead>
              <tbody>
                {activeRows.map((r, i) => {
                  const dateMs = toMs(r.createdAt);
                  const isUnread = r.read !== true;
                  const newTag = isUnread && (
                    <span style={{
                      display: "inline-block", marginLeft: "8px", fontSize: "9px", fontWeight: 900,
                      color: "#fff", background: "#c0392b", borderRadius: "10px", padding: "2px 6px",
                      textTransform: "uppercase", letterSpacing: "0.04em", verticalAlign: "middle",
                    }}>
                      New
                    </span>
                  );
                  const busy = sendingId === r.id;
                  const isReplying = replying?.id === r.id;
                  const bg = i % 2 === 0 ? "#fff" : "#fafbfc";
                  return (
                    <Fragment key={r.id}>
                      <tr style={{ background: bg, borderBottom: isReplying || isResolved(r) ? "none" : "1px solid #f0f0f0" }}>
                        {activeTab === "playerRequests" ? (
                          <>
                            <td style={tdStyle}>{r.playerName || "—"}{newTag}</td>
                            <td style={tdStyle}>{r.school || "—"}</td>
                            <td style={tdStyle}>{r.position || "—"}</td>
                            <td style={tdStyle}>{r.email || "—"}</td>
                            <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{dateMs > 0 ? new Date(dateMs).toLocaleDateString() : "—"}</td>
                          </>
                        ) : (
                          <>
                            <td style={{ ...tdStyle, maxWidth: "420px", whiteSpace: "pre-wrap" }}>{r.message || "—"}{newTag}</td>
                            <td style={tdStyle}>{r.email || "—"}</td>
                            <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{dateMs > 0 ? new Date(dateMs).toLocaleDateString() : "—"}</td>
                          </>
                        )}
                        <td style={{ ...tdStyle, textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: "6px" }}>
                            {isResolved(r) ? (
                              <button onClick={() => reopen(r)} disabled={busy} style={smallBtn("#666", false)}>{busy ? "…" : "Reopen"}</button>
                            ) : !isReplying && (
                              <button onClick={() => openReply(r)} style={smallBtn("#2e7d32", true)}>Resolve</button>
                            )}
                            <button onClick={() => handleDelete(r.id)} disabled={removingId === r.id} style={smallBtn("#999", false)}>
                              {removingId === r.id ? "…" : "Delete"}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isResolved(r) && (
                        <tr style={{ background: bg, borderBottom: "1px solid #f0f0f0" }}>
                          <td colSpan={colCount} style={{ ...tdStyle, paddingTop: 0 }}>
                            <span style={{ fontSize: "10px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.05em", color: r.status === "declined" ? "#888" : "#2e7d32" }}>
                              {r.status === "declined" ? "Declined" : "Resolved"}{toMs(r.resolvedAt) > 0 ? " " + new Date(toMs(r.resolvedAt)).toLocaleDateString() : ""}
                            </span>
                            <span style={{ marginLeft: "8px", fontWeight: 600, color: "#555", whiteSpace: "pre-wrap" }}>
                              {r.reply ? "Reply: " + r.reply : "(no message sent)"}
                            </span>
                          </td>
                        </tr>
                      )}
                      {isReplying && (
                        <tr style={{ background: "#f4f8fc", borderBottom: "1px solid #f0f0f0" }}>
                          <td colSpan={colCount} style={{ padding: "12px" }}>
                            <div style={{ display: "flex", gap: "6px", marginBottom: "8px", alignItems: "center", flexWrap: "wrap" }}>
                              <span style={{ fontSize: "11px", fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.05em", marginRight: "4px" }}>
                                Reply to {r.email || "user"}
                              </span>
                              {[["resolved", "Done / added", "#2e7d32"], ["declined", "Not doing it", "#888"]].map(([k, label, c]) => (
                                <button key={k} onClick={() => openReply(r, k)} style={smallBtn(c, replying.outcome === k)}>{label}</button>
                              ))}
                            </div>
                            <textarea
                              value={replying.message}
                              onChange={(e) => setReplying((p) => ({ ...p, message: e.target.value }))}
                              rows={3}
                              style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", border: "2px solid #cfd8e3", borderRadius: "6px", fontSize: "13px", fontFamily: "Arial, sans-serif", resize: "vertical" }}
                            />
                            <div style={{ display: "flex", gap: "6px", marginTop: "8px", flexWrap: "wrap" }}>
                              <button onClick={() => resolve(r, true)} disabled={busy} style={smallBtn(BLUE, true)}>{busy ? "Sending…" : "Send & resolve"}</button>
                              <button onClick={() => resolve(r, false)} disabled={busy} style={smallBtn("#666", false)}>Resolve without message</button>
                              <button onClick={() => setReplying(null)} disabled={busy} style={smallBtn("#999", false)}>Cancel</button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

const thStyle = {
  padding: "9px 10px", fontSize: "10px", fontWeight: 900, color: "#fff",
  textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "left", whiteSpace: "nowrap",
};
const tdStyle = {
  padding: "9px 10px", fontSize: "12px", fontWeight: 700, color: "#666",
};

// ── Clickable <th> for a sortable column — clicking toggles asc/desc when
// it's already the active column, or switches to it (desc first) otherwise.
// Used by UsersSection's Joined/Evaluations/Last Active columns. ──
function SortableTh({ label, sortKey, activeKey, dir, onSort, align = "left" }) {
  const isActive = activeKey === sortKey;
  return (
    <th
      onClick={() => onSort(sortKey)}
      style={{ ...thStyle, textAlign: align, cursor: "pointer", userSelect: "none" }}
    >
      {label}
      <span style={{ display: "inline-block", width: "10px", marginLeft: "3px", opacity: isActive ? 1 : 0.35 }}>
        {isActive ? (dir === "asc" ? "▲" : "▼") : "▼"}
      </span>
    </th>
  );
}

// ── Users section — full users collection read once, client-side search
// (username/email/friend code) since even a large user base is small
// relative to what other admin sections already fetch whole (Player Data
// pulls 1000+ docs the same way). "Verify" writes `verified` on the target
// user's own users/{uid} doc — firestore.rules already lets isAdmin() write
// role/verified on ANY user (that bypass existed before this UI did, for
// the Dummy Content feature; verified/role were previously only ever set by
// hand in the Firebase console). Dummy accounts (isDummy: true) are
// filtered out — they're synthetic evaluation authors, not real people to
// manage here. "Sim Beta" writes `simBeta` the same way — it opens /sim
// (normally admin-only, see SimRoute.js) to that user and shows them a Sim
// button on their own profile; same rules protection as verified. ──
function UsersSection() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [savingUid, setSavingUid] = useState(null);
  const [savingSimUid, setSavingSimUid] = useState(null);
  const [fetchError, setFetchError] = useState("");
  // uid -> saved-evaluation count, from the private users/{uid}/evaluations
  // mirror (see PlayerProfile.js handleSaveEvaluation — it writes the same
  // evalData to both players/{playerId}/evaluations/{uid} and this mirror).
  // The mirror is keyed one level per uid, so a single collectionGroup read
  // filtered to that parent gives an exact per-user count in one query
  // instead of iterating every user's own subcollection individually.
  const [evalCounts, setEvalCounts] = useState({});
  // uid -> the days (Eastern) its evaluations were saved (updatedAt) — for
  // the tiers above the table (components/AdminUserTiers.jsx).
  const [evalDays, setEvalDays] = useState({});
  // Social links (youtube/x/instagram) — verified-only, same three fields
  // UserProfile.js's own Social Links section writes and
  // VerifiedNameBadge.js's hover card reads everywhere a verified name
  // shows. editingUid opens one inline edit row at a time, right below
  // that user's own row rather than a separate modal.
  const [editingUid, setEditingUid] = useState(null);
  const [socialsForm, setSocialsForm] = useState({ youtube: "", x: "", instagram: "" });
  const [savingSocials, setSavingSocials] = useState(false);
  // Sortable columns: Joined/Evaluations/Last Active. "joined" defaults to
  // desc (newest first) to match the fetch's own initial sort; clicking the
  // already-active column flips direction instead of no-op'ing.
  const [sortKey, setSortKey] = useState("joined");
  // Messages sent to each user ({ uid: [msg] }, newest first) and whose list is open.
  const [msgsByUid, setMsgsByUid] = useState({});
  const [openMsgsUid, setOpenMsgsUid] = useState(null);
  const [sendingUid, setSendingUid] = useState(null);
  const [sortDir, setSortDir] = useState("desc");

  useEffect(() => {
    const fetchUsers = async () => {
      setLoading(true);
      setFetchError("");
      try {
        const [usersSnap, evalsRes, msgsRes, emailsRes] = await Promise.allSettled([
          getDocs(collection(db, "users")),
          getDocs(collectionGroup(db, "evaluations")),
          // Everything admins have sent (utils/userMessages.js), by recipient.
          getDocs(collection(db, "userMessages")),
          // Addresses: their own private collection (AuthContext keepEmail).
          getDocs(collection(db, "accountEmails")),
        ]);
        const emails = new Map(emailsRes.status === "fulfilled" ? emailsRes.value.docs.map((d) => [d.id, d.data().email]) : []);
        if (emailsRes.status !== "fulfilled") console.error("Admin users emails fetch error:", emailsRes.reason);
        if (msgsRes.status === "fulfilled") {
          const by = {};
          msgsRes.value.docs.forEach((d) => { const m = { id: d.id, ...d.data() }; (by[m.toUid] = by[m.toUid] || []).push(m); });
          Object.values(by).forEach((l) => l.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)));
          setMsgsByUid(by);
        } else console.error("Admin users messages fetch error:", msgsRes.reason);

        if (usersSnap.status === "fulfilled") {
          const rows = usersSnap.value.docs
            .map((d) => ({ id: d.id, ...d.data(), email: emails.get(d.id) || d.data().email || "" }))
            .filter((u) => !u.isDummy);
          rows.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
          setUsers(rows);
        } else {
          throw usersSnap.reason;
        }

        if (evalsRes.status === "fulfilled") {
          const counts = {};
          const days = {};
          evalsRes.value.docs.forEach((d) => {
            if (d.ref.parent?.parent?.parent?.id !== "users") return;
            const uid = d.ref.parent.parent.id;
            counts[uid] = (counts[uid] || 0) + 1;
            const ms = toMs(d.data().updatedAt);
            if (ms) (days[uid] = days[uid] || []).push(etDay(ms));
          });
          setEvalCounts(counts);
          setEvalDays(days);
        } else {
          console.error("Admin users evaluations fetch error:", evalsRes.reason);
          setEvalCounts({});
        }
      } catch (e) {
        console.error("Admin users fetch error:", e);
        setFetchError(e?.message || "Failed to load users.");
      } finally {
        setLoading(false);
      }
    };
    fetchUsers();
  }, []);

  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? users.filter((u) =>
        (u.username || "").toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        (u.friendCode || "").toLowerCase().includes(q)
      )
    : users;

  const SORT_VALUE = {
    joined: (u) => toMs(u.createdAt),
    evaluations: (u) => evalCounts[u.id] || 0,
    lastActive: (u) => toMs(u.lastActiveAt),
  };
  const sorted = useMemo(() => {
    const getValue = SORT_VALUE[sortKey];
    if (!getValue) return filtered;
    const rows = [...filtered];
    rows.sort((a, b) => (getValue(a) - getValue(b)) * (sortDir === "asc" ? 1 : -1));
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, evalCounts, sortKey, sortDir]);

  const handleSort = (key) => {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const handleToggleVerified = async (u) => {
    setSavingUid(u.id);
    const next = !u.verified;
    try {
      await updateDoc(doc(db, "users", u.id), { verified: next });
      setUsers((prev) => prev.map((row) => (row.id === u.id ? { ...row, verified: next } : row)));
      // Newly verified: offer the welcome message (profile hub → Messages).
      if (next && window.confirm(`${u.username || "This user"} is verified. Send them the verification message?`)) await sendVerified(u);
    } catch (e) {
      console.error("Admin toggle verified error:", e);
      alert("Failed to update — check console.");
    } finally {
      setSavingUid(null);
    }
  };

  // ✉ — (re)send the verification message to a verified user.
  // Sends it and adds it to the user's list here, so the row shows it right away.
  const sendVerified = async (u) => {
    setSendingUid(u.id);
    try {
      const ref = await sendVerifiedMessage(u.id);
      const m = { id: ref.id, toUid: u.id, kind: "verified", subject: "You're Verified on We-Draft.com", message: VERIFIED_MESSAGE, createdAt: new Date(), read: false };
      setMsgsByUid((prev) => ({ ...prev, [u.id]: [m, ...(prev[u.id] || [])] }));
    } catch (e) { console.error("Send verified message error:", e); alert("Couldn't send — check console."); }
    finally { setSendingUid(null); }
  };
  const msgMs = (m) => toMs(m.createdAt) || (m.createdAt instanceof Date ? m.createdAt.getTime() : 0);
  const handleSendVerified = (u) => {
    const sent = (msgsByUid[u.id] || []).find((m) => m.kind === "verified");
    const when = sent ? new Date(msgMs(sent) || Date.now()).toLocaleString() : "";
    if (!window.confirm(sent ? `${u.username || "This user"} already got the verification message (${when}). Send it again?` : `Send the verification message to ${u.username || "this user"}?`)) return;
    sendVerified(u);
  };

  const handleToggleSimBeta = async (u) => {
    setSavingSimUid(u.id);
    const next = !u.simBeta;
    try {
      await updateDoc(doc(db, "users", u.id), { simBeta: next });
      setUsers((prev) => prev.map((row) => (row.id === u.id ? { ...row, simBeta: next } : row)));
    } catch (e) {
      console.error("Admin toggle sim beta error:", e);
      alert("Failed to update — check console.");
    } finally {
      setSavingSimUid(null);
    }
  };

  // Creator (user, 2026-12-10): free We-Draft+ (no end), verified, a
  // spot on /creators — server/creators.js (the server sets plusUntil /
  // creator, which the rules keep off-limits to the client). Off: their free
  // Plus goes and they leave /creators; verified stays.
  const [savingCreatorUid, setSavingCreatorUid] = useState(null);
  const handleToggleCreator = async (u) => {
    const next = !u.creator;
    if (!next && !window.confirm(`Take ${u.username || "this user"} off creators? Their free We-Draft+ ends and they leave /creators.`)) return;
    setSavingCreatorUid(u.id);
    try {
      const r = await labelCreator(u.id, next);
      setUsers((prev) => prev.map((row) => (row.id === u.id ? { ...row, creator: next, ...(next ? { verified: true, creatorId: r.profileId } : {}) } : row)));
    } catch (e) {
      console.error("Admin toggle creator error:", e);
      alert(e.message || "Failed to update — check console.");
    } finally {
      setSavingCreatorUid(null);
    }
  };

  const startEditSocials = (u) => {
    setEditingUid(u.id);
    setSocialsForm({ youtube: u.youtube || "", x: u.x || "", instagram: u.instagram || "" });
  };

  const handleSaveSocials = async (uid) => {
    setSavingSocials(true);
    try {
      const fields = { youtube: socialsForm.youtube.trim(), x: socialsForm.x.trim(), instagram: socialsForm.instagram.trim() };
      await updateDoc(doc(db, "users", uid), fields);
      setUsers((prev) => prev.map((row) => (row.id === uid ? { ...row, ...fields } : row)));
      setEditingUid(null);
    } catch (e) {
      console.error("Admin save socials error:", e);
      alert("Failed to save — check console.");
    } finally {
      setSavingSocials(false);
    }
  };

  const verifiedCount = users.filter((u) => u.verified).length;
  const simBetaCount = users.filter((u) => u.simBeta).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by username, email, or friend code..."
          style={{ ...inputStyle, maxWidth: "360px" }}
        />
        <div style={{ fontSize: "12px", fontWeight: 800, color: "#999" }}>
          {loading ? "Loading…" : `${users.length} user${users.length === 1 ? "" : "s"} · ${verifiedCount} verified · ${simBetaCount} sim beta`}
        </div>
      </div>

      {/* Stars / Active / Inactive / Dogs, and regulars without an account. */}
      {!loading && users.length > 0 && <AdminUserTiers users={users} evalDays={evalDays} />}

      {fetchError && (
        <div style={{ padding: "10px 16px", background: "#fff3f0", border: "2px solid #c0392b", borderRadius: "8px" }}>
          <div style={{ fontSize: "12px", fontWeight: 700, color: "#a52a1e" }}>⚠ {fetchError}</div>
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading users" size={28} minHeight="100px" />
      ) : filtered.length === 0 ? (
        <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
          {q ? "No users match that search." : "No users found."}
        </div>
      ) : (
        <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: BLUE }}>
                  <th style={thStyle}>User</th>
                  <th style={thStyle}>Email</th>
                  <th style={thStyle}>Friend Code</th>
                  <SortableTh label="Joined" sortKey="joined" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
                  <SortableTh label="Evaluations" sortKey="evaluations" activeKey={sortKey} dir={sortDir} onSort={handleSort} align="center" />
                  <SortableTh label="Last Active" sortKey="lastActive" activeKey={sortKey} dir={sortDir} onSort={handleSort} />
                  <th style={thStyle}>Socials</th>
                  <th style={{ ...thStyle, textAlign: "center" }}>Creator</th>
                  <th style={{ ...thStyle, textAlign: "center" }}>Sim Beta</th>
                  <th style={{ ...thStyle, textAlign: "center" }}>Messages</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>Verified</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((u, i) => {
                  const dateMs = toMs(u.createdAt);
                  const lastActiveMs = toMs(u.lastActiveAt);
                  return (
                  <Fragment key={u.id}>
                    <tr style={{ background: i % 2 === 0 ? "#fff" : "#fafbfc", borderBottom: "1px solid #f0f0f0" }}>
                      <td style={tdStyle}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span style={{ fontWeight: 900, color: "#222" }}>{u.username || "(no username)"}</span>
                          {u.verified && <img src={verifiedBadge} alt="Verified" style={{ width: "14px", height: "14px" }} />}
                          {u.role === "admin" && (
                            <span style={{
                              fontSize: "9px", fontWeight: 900, color: "#fff", background: BLUE,
                              borderRadius: "8px", padding: "1px 6px", textTransform: "uppercase", letterSpacing: "0.03em",
                            }}>
                              Admin
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={tdStyle}>{u.email || "—"}</td>
                      <td style={{ ...tdStyle, fontFamily: "monospace" }}>{u.friendCode || "—"}</td>
                      <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{dateMs > 0 ? new Date(dateMs).toLocaleDateString() : "—"}</td>
                      <td style={{ ...tdStyle, textAlign: "center", fontWeight: 800 }}>{evalCounts[u.id] || 0}</td>
                      <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{lastActiveMs > 0 ? new Date(lastActiveMs).toLocaleDateString() : "—"}</td>
                      <td style={tdStyle}>
                        {u.verified ? (
                          <button
                            onClick={() => startEditSocials(u)}
                            style={{
                              background: "none", border: "2px solid " + BLUE, borderRadius: "6px",
                              color: BLUE, cursor: "pointer", fontSize: "11px", fontWeight: 800,
                              padding: "5px 10px", textTransform: "uppercase", letterSpacing: "0.03em",
                            }}
                          >
                            {[u.youtube, u.x, u.instagram].some(Boolean) ? "Edit" : "+ Add"}
                          </button>
                        ) : (
                          <span style={{ fontSize: "11px", color: "#bbb", fontStyle: "italic" }}>Verify first</span>
                        )}
                      </td>
                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        <button
                          onClick={() => handleToggleCreator(u)}
                          disabled={savingCreatorUid === u.id}
                          title={u.creator ? "Creator — click to take it off" : "Make a creator: free We-Draft+, verified"}
                          style={{
                            padding: "6px 14px", fontWeight: 900, fontSize: "11px", minWidth: "80px",
                            textTransform: "uppercase", letterSpacing: "0.04em",
                            border: "2px solid " + (u.creator ? BLUE : "#ddd"), borderRadius: "20px",
                            cursor: savingCreatorUid === u.id ? "default" : "pointer",
                            background: u.creator ? BLUE : "#fff",
                            color: u.creator ? "#fff" : "#999",
                          }}
                        >
                          {savingCreatorUid === u.id ? "…" : u.creator ? "Creator ✓" : "Make"}
                        </button>
                      </td>
                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        {u.role === "admin" ? (
                          <span style={{ fontSize: "11px", color: "#bbb", fontStyle: "italic" }}>Admin</span>
                        ) : (
                          <button
                            onClick={() => handleToggleSimBeta(u)}
                            disabled={savingSimUid === u.id}
                            style={{
                              padding: "6px 14px", fontWeight: 900, fontSize: "11px", minWidth: "80px",
                              textTransform: "uppercase", letterSpacing: "0.04em",
                              border: "2px solid " + (u.simBeta ? GOLD : "#ddd"), borderRadius: "20px",
                              cursor: savingSimUid === u.id ? "default" : "pointer",
                              background: u.simBeta ? GOLD : "#fff",
                              color: u.simBeta ? "#fff" : "#999",
                            }}
                          >
                            {savingSimUid === u.id ? "…" : u.simBeta ? "On ✓" : "Grant"}
                          </button>
                        )}
                      </td>
                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        {(msgsByUid[u.id] || []).length ? (
                          <button onClick={() => setOpenMsgsUid((x) => (x === u.id ? null : u.id))}
                            style={{ padding: "5px 10px", fontSize: "11px", fontWeight: 900, borderRadius: "20px", cursor: "pointer", border: "2px solid " + BLUE, background: openMsgsUid === u.id ? BLUE : "#fff", color: openMsgsUid === u.id ? "#fff" : BLUE }}>
                            ✉ {msgsByUid[u.id].length} {openMsgsUid === u.id ? "▴" : "▾"}
                          </button>
                        ) : <span style={{ fontSize: "11px", color: "#bbb", fontStyle: "italic" }}>None</span>}
                      </td>
                      <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap" }}>
                        {u.verified && (() => {
                          const sent = (msgsByUid[u.id] || []).find((m) => m.kind === "verified");
                          return (
                            <button onClick={() => handleSendVerified(u)} disabled={sendingUid === u.id}
                              title={sent ? "Verification message sent — click to send again" : "Send the verification message"}
                              style={{
                                marginRight: "6px", padding: "5px 10px", fontSize: "11px", fontWeight: 900, letterSpacing: "0.03em", textTransform: "uppercase", borderRadius: "20px", cursor: "pointer",
                                border: "2px solid " + (sent ? "#2e7d32" : GOLD), background: sent ? "#e8f5e9" : GOLD, color: sent ? "#2e7d32" : "#fff",
                              }}>
                              {sendingUid === u.id ? "Sending…" : sent ? `✉ Sent ${new Date(msgMs(sent) || Date.now()).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "✉ Send message"}
                            </button>
                          );
                        })()}
                        <button
                          onClick={() => handleToggleVerified(u)}
                          disabled={savingUid === u.id}
                          style={{
                            padding: "6px 14px", fontWeight: 900, fontSize: "11px", minWidth: "92px",
                            textTransform: "uppercase", letterSpacing: "0.04em",
                            border: "2px solid " + (u.verified ? "#2e7d32" : "#ddd"), borderRadius: "20px",
                            cursor: savingUid === u.id ? "default" : "pointer",
                            background: u.verified ? "#2e7d32" : "#fff",
                            color: u.verified ? "#fff" : "#999",
                          }}
                        >
                          {savingUid === u.id ? "…" : u.verified ? "Verified ✓" : "Verify"}
                        </button>
                      </td>
                    </tr>
                    {/* Everything sent to this user, newest first (the ✉ count above). */}
                    {openMsgsUid === u.id && (
                      <tr style={{ background: "#f5f8fc", borderBottom: "1px solid #e3e9f2" }}>
                        <td colSpan={11} style={{ padding: "10px 12px" }}>
                          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                            {(msgsByUid[u.id] || []).map((m) => {
                              const kind = m.kind === "verified" ? ["Verified", "#2e7d32"] : m.kind === "announcement" ? ["Update", BLUE] : m.outcome === "declined" ? ["Closed", "#8a96a8"] : ["Reply", GOLD];
                              const ms = msgMs(m);
                              return (
                                <div key={m.id} style={{ background: "#fff", border: "1px solid #e3e9f2", borderLeft: "4px solid " + kind[1], borderRadius: "8px", padding: "8px 12px" }}>
                                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                                    <span style={{ fontSize: "10px", fontWeight: 900, color: "#fff", background: kind[1], borderRadius: "10px", padding: "2px 8px", textTransform: "uppercase", letterSpacing: "0.05em" }}>{kind[0]}</span>
                                    <span style={{ fontWeight: 900, color: "#1d2733", fontSize: "13px", flex: 1, minWidth: 0 }}>{m.subject || "Message from We-Draft"}</span>
                                    <span style={{ fontSize: "11px", fontWeight: 800, color: m.read ? "#8a96a8" : "#b45309" }}>{m.read ? "Read" : "Unread"}</span>
                                    <span style={{ fontSize: "11px", fontWeight: 700, color: "#8a96a8" }}>{ms ? new Date(ms).toLocaleString() : ""}</span>
                                  </div>
                                  {m.original && <div style={{ marginTop: "6px", fontSize: "12px", color: "#66758a" }}><b>They wrote:</b> {m.original}</div>}
                                  <div style={{ marginTop: "4px", fontSize: "12px", color: "#333", whiteSpace: "pre-wrap" }}>{m.message}</div>
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    )}
                    {/* Inline social-links editor — its own full-width row
                        directly under this user's own row (via
                        startEditSocials/"Edit"/"+ Add" above), rather than a
                        separate modal. */}
                    {editingUid === u.id && (
                      <tr style={{ background: "#fffaf0", borderBottom: "1px solid #f0f0f0" }}>
                        <td colSpan={11} style={{ padding: "12px 10px" }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                            <input
                              value={socialsForm.youtube}
                              onChange={(e) => setSocialsForm((p) => ({ ...p, youtube: e.target.value }))}
                              placeholder="▶ YouTube handle"
                              style={{ ...inputStyle, flex: "1 1 160px", width: "auto" }}
                            />
                            <input
                              value={socialsForm.x}
                              onChange={(e) => setSocialsForm((p) => ({ ...p, x: e.target.value }))}
                              placeholder="𝕏 X handle"
                              style={{ ...inputStyle, flex: "1 1 160px", width: "auto" }}
                            />
                            <input
                              value={socialsForm.instagram}
                              onChange={(e) => setSocialsForm((p) => ({ ...p, instagram: e.target.value }))}
                              placeholder="📷 Instagram handle"
                              style={{ ...inputStyle, flex: "1 1 160px", width: "auto" }}
                            />
                            <button
                              onClick={() => handleSaveSocials(u.id)}
                              disabled={savingSocials}
                              style={{
                                background: BLUE, color: "#fff", border: "none", borderRadius: "6px",
                                padding: "8px 16px", fontWeight: 900, fontSize: "11px", textTransform: "uppercase",
                                letterSpacing: "0.04em", cursor: savingSocials ? "default" : "pointer", opacity: savingSocials ? 0.6 : 1,
                              }}
                            >
                              {savingSocials ? "Saving..." : "Save"}
                            </button>
                            <button
                              onClick={() => setEditingUid(null)}
                              disabled={savingSocials}
                              style={{
                                background: "#fff", color: "#666", border: "2px solid #ddd", borderRadius: "6px",
                                padding: "8px 16px", fontWeight: 900, fontSize: "11px", textTransform: "uppercase",
                                letterSpacing: "0.04em", cursor: savingSocials ? "default" : "pointer",
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Analytics section — read-only dashboard pulling real numbers from
// Firestore. Evaluations live in a players/{playerId}/evaluations/{uid}
// subcollection (see PlayerProfile.js), so this reads via
// collectionGroup(db, "evaluations") — one query instead of iterating each
// player's subcollection individually. playerId is taken from the doc's
// parent path (d.ref.parent.parent.id) rather than the stored playerId
// field, since the path is correct even if that field is stale.
//
// Page views come from the `analytics` collection — populated separately by
// scripts/syncGoogleAnalytics.js (a daily GitHub Actions cron pulling from
// GA4), keyed by player Slug. This section only reads it; it doesn't
// trigger a sync. "Last synced" is the max updatedAt across all analytics
// docs, so a stale/broken cron job is visible here rather than silent.
//
// Signups come from users/{uid}.createdAt, stamped by AuthContext.js at
// first sign-in for every provider (including Google, which never wrote a
// profile doc otherwise). Accounts created before that write existed won't
// have createdAt and are excluded from the New Accounts chart rather than
// miscounted.
//
// One chart panel, not two — chartMetric toggles which series (Evaluations
// vs. New Accounts) DailyBarChart renders; both share the same rangeDays.
// Page views aren't part of that toggle since the analytics docs only store
// four fixed rolling windows (24h/7d/30d/total), not a daily-granularity
// history, so there's no per-day series to plot. ──
// Top-level tabs inside the Analytics section — "Overview" is everything
// that already existed (stat cards, page-view totals, the evals/signups
// chart, and the Players & Evaluations table); Games/Articles are new,
// each backed by ContentAnalyticsTable + CONTENT_ANALYTICS_CONFIG further
// down this file.
const CONTENT_TABS = [
  { key: "overview", label: "Overview" },
  { key: "game", label: "Games" },
  { key: "article", label: "Articles" },
  { key: "comparison", label: "Comparisons" },
  { key: "draftsim", label: "Draft Sim" },
  { key: "mock", label: "Mocks" },
  { key: "nfl", label: "NFL Teams" },
  { key: "staff", label: "Staff" },
  { key: "board", label: "Boards" },
  { key: "live", label: "Live" },
  { key: "team", label: "College Teams" },
  { key: "cfb", label: "CFB" },
  { key: "portal", label: "Portal" },
  { key: "portalsim", label: "Portal Sim" },
  { key: "risers", label: "Draft Risers" },
  { key: "hs", label: "High Schools" },
];

function AnalyticsSection() {
  const [activeTab, setActiveTab] = useState("overview");
  const [rangeDays, setRangeDays] = useState(7);
  const [chartMetric, setChartMetric] = useState("evaluations");
  const [loading, setLoading] = useState(true);
  const [allEvals, setAllEvals] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [pageViewTotals, setPageViewTotals] = useState({ last24: 0, last7: 0, last30: 0, total: 0, lastSyncedMs: 0, playerCount: 0 });
  const [allPages, setAllPages] = useState([]); // every analytics doc, for Top Pages
  const [fetchErrors, setFetchErrors] = useState([]);

  // ── Two evaluation copies exist per save: the canonical
  // players/{playerId}/evaluations/{uid} doc, and a mirrored
  // users/{uid}/evaluations/{playerId} doc (see PlayerProfile.js
  // handleSaveEvaluation — it writes both). Both subcollections are named
  // "evaluations", so collectionGroup() returns both copies of every eval
  // unless filtered. d.ref.parent.parent.parent.id is the top-level
  // collection two levels up from the doc — "players" for the canonical
  // copy, "users" for the mirror — so filtering on that keeps exactly one
  // copy per real evaluation. Promise.allSettled (not Promise.all) so one
  // failing query doesn't blank out the others — and the failure gets shown
  // on screen instead of only logged to console. ──
  useEffect(() => {
    const fetchAll = async () => {
      setLoading(true);
      setFetchErrors([]);
      const errors = [];
      const [evalRes, usersRes, analyticsRes] = await Promise.allSettled([
        getDocs(collectionGroup(db, "evaluations")),
        getDocs(collection(db, "users")),
        getDocs(collection(db, "analytics")),
      ]);

      if (evalRes.status === "fulfilled") {
        const evals = evalRes.value.docs
          .filter((d) => d.ref.parent?.parent?.parent?.id === "players")
          .map((d) => {
            const data = d.data();
            const playerId = data.playerId || d.ref.parent.parent?.id || null;
            return {
              playerId,
              uid: data.uid || d.id,
              visibility: data.visibility || "public",
              grade: data.grade || "",
              updatedAtMs: toMs(data.updatedAt),
            };
          });
        setAllEvals(evals);
      } else {
        console.error("Admin analytics evaluations fetch error:", evalRes.reason);
        setAllEvals([]);
        errors.push("Evaluations: " + (evalRes.reason?.message || "read failed — likely missing a Firestore rule for collection-group reads on \"evaluations\"."));
      }

      if (usersRes.status === "fulfilled") {
        const users = usersRes.value.docs.map((d) => ({ id: d.id, createdAtMs: toMs(d.data().createdAt) }));
        setAllUsers(users);
      } else {
        console.error("Admin analytics users fetch error:", usersRes.reason);
        setAllUsers([]);
        errors.push("Users: " + (usersRes.reason?.message || "read failed."));
      }

      if (analyticsRes.status === "fulfilled") {
        // Player-only — the analytics collection now also holds game/
        // article docs (namespaced as "{type}_{slug}", see
        // syncGoogleAnalytics.js), each with its own tab below. A doc with
        // no `type` at all predates that field and is still a player doc.
        let last24 = 0, last7 = 0, last30 = 0, total = 0, lastSyncedMs = 0, playerCount = 0;
        setAllPages(analyticsRes.value.docs.map((d) => {
          const data = d.data();
          return { type: data.type || "player", slug: data.slug || d.id, path: data.path || null, pageViews: data.pageViews || {} };
        }));
        analyticsRes.value.docs.forEach((d) => {
          const data = d.data();
          if (data.type && data.type !== "player") return;
          playerCount++;
          const pv = data.pageViews || {};
          last24 += Number(pv.last24Hours) || 0;
          last7 += Number(pv.last7Days) || 0;
          last30 += Number(pv.last30Days) || 0;
          total += Number(pv.total) || 0;
          const ms = toMs(data.updatedAt);
          if (ms > lastSyncedMs) lastSyncedMs = ms;
        });
        setPageViewTotals({ last24, last7, last30, total, lastSyncedMs, playerCount });
      } else {
        console.error("Admin analytics page-views fetch error:", analyticsRes.reason);
        setPageViewTotals({ last24: 0, last7: 0, last30: 0, total: 0, lastSyncedMs: 0, playerCount: 0 });
        setAllPages([]);
        errors.push("Page Views: " + (analyticsRes.reason?.message || "read failed."));
      }

      setFetchErrors(errors);
      setLoading(false);
    };
    fetchAll();
  }, []);

  const cutoffMs = useMemo(() => Date.now() - rangeDays * 24 * 60 * 60 * 1000, [rangeDays]);
  const evalsInRange = useMemo(() => allEvals.filter((e) => e.updatedAtMs >= cutoffMs), [allEvals, cutoffMs]);
  const signupsInRange = useMemo(() => allUsers.filter((u) => u.createdAtMs >= cutoffMs), [allUsers, cutoffMs]);

  const activeEvaluators = useMemo(() => new Set(evalsInRange.map((e) => e.uid)).size, [evalsInRange]);
  const totalUsers = allUsers.length;

  const evalDailyCounts = useMemo(
    () => bucketDaily(evalsInRange.map((e) => e.updatedAtMs), rangeDays),
    [evalsInRange, rangeDays]
  );
  const signupDailyCounts = useMemo(
    () => bucketDaily(signupsInRange.map((u) => u.createdAtMs), rangeDays),
    [signupsInRange, rangeDays]
  );

  const STAT_CARDS = [
    { label: "Active Evaluators", value: activeEvaluators, sub: "last " + rangeDays + "d" },
    { label: "New Accounts", value: signupsInRange.length, sub: "last " + rangeDays + "d" },
    { label: "Registered Users", value: totalUsers },
  ];

  const rangeLabel = (RANGE_OPTIONS.find((o) => o.days === rangeDays) || {}).label || rangeDays + "d";

  const CHART_METRICS = [
    {
      key: "evaluations", label: "Evaluations", title: "Evaluations Saved", color: BLUE,
      unitLabel: "evaluation", emptyLabel: "No evaluations saved in this range yet.",
      dailyCounts: evalDailyCounts,
    },
    {
      key: "signups", label: "New Accounts", title: "New Accounts", color: "#2e7d32",
      unitLabel: "signup", emptyLabel: "No new accounts in this range yet.",
      dailyCounts: signupDailyCounts,
    },
  ];
  const activeMetric = CHART_METRICS.find((m) => m.key === chartMetric) || CHART_METRICS[0];

  const lastSyncedLabel = pageViewTotals.lastSyncedMs > 0
    ? new Date(pageViewTotals.lastSyncedMs).toLocaleString()
    : "Never synced";
  const syncIsStale = pageViewTotals.lastSyncedMs > 0 && (Date.now() - pageViewTotals.lastSyncedMs) > 36 * 60 * 60 * 1000; // >36h old

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        {CONTENT_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            style={{
              padding: "9px 18px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.05em",
              border: "2px solid " + BLUE, borderRadius: "8px", cursor: "pointer",
              background: activeTab === t.key ? BLUE : "#fff",
              color: activeTab === t.key ? "#fff" : BLUE,
              transition: "background 0.15s, color 0.15s",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab !== "overview" && <ContentAnalyticsTable type={activeTab} />}

      {activeTab === "overview" && (
      <>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{
          background: BLUE, padding: "10px 16px",
          display: "flex", alignItems: "center", gap: "10px",
        }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Analytics
          </div>
          <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                onClick={() => setRangeDays(opt.days)}
                style={{
                  padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                  textTransform: "uppercase", letterSpacing: "0.04em",
                  border: "2px solid " + GOLD, borderRadius: "20px", cursor: "pointer",
                  background: rangeDays === opt.days ? GOLD : "transparent",
                  color: "#fff",
                  whiteSpace: "nowrap", transition: "background 0.15s",
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid #eee", fontSize: "12px", fontWeight: 700, color: "#999" }}>
          {loading
            ? "Loading live numbers from Firestore…"
            : "Read-only — pulled from the evaluations, users, and analytics collections."}
        </div>

        {!loading && fetchErrors.length > 0 && (
          <div style={{ padding: "10px 16px", background: "#fff3f0", borderBottom: "2px solid #c0392b" }}>
            {fetchErrors.map((msg, i) => (
              <div key={i} style={{ fontSize: "12px", fontWeight: 700, color: "#a52a1e" }}>⚠ {msg}</div>
            ))}
          </div>
        )}

        <div style={{
          display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "1px", background: "#eee",
        }}>
          {STAT_CARDS.map((card) => (
            <div key={card.label} style={{ background: "#fff", padding: "18px 16px" }}>
              <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>
                {card.label}
              </div>
              <div style={{ fontSize: "26px", fontWeight: 900, color: BLUE }}>
                {loading ? "—" : card.value}
              </div>
              {card.sub && (
                <div style={{ fontSize: "11px", fontWeight: 700, color: "#bbb", marginTop: "4px" }}>
                  {card.sub}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── Daily Visitors: new / returning (GA4) and accounts ── */}
      <AdminDailyVisitors />

      {/* ── Page Views (Google Analytics, via analytics/{slug}) ── */}
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Page Views
          </div>
          <div style={{ fontSize: "9px", fontWeight: 900, color: "rgba(255,255,255,0.6)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
            Google Analytics
          </div>
        </div>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid #eee", fontSize: "12px", fontWeight: 700, color: syncIsStale ? "#a52a1e" : "#999" }}>
          {loading
            ? "Loading…"
            : "Last synced: " + lastSyncedLabel + (syncIsStale ? " — sync may be stale, check the GitHub Actions cron." : "") + " · " + pageViewTotals.playerCount + " player page" + (pageViewTotals.playerCount !== 1 ? "s" : "") + " tracked"}
        </div>
        <div style={{
          display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: "1px", background: "#eee",
        }}>
          {[
            { label: "Views (24h)", value: pageViewTotals.last24 },
            { label: "Views (7d)", value: pageViewTotals.last7 },
            { label: "Views (30d)", value: pageViewTotals.last30 },
            { label: "Views (All-Time)", value: pageViewTotals.total },
          ].map((card) => (
            <div key={card.label} style={{ background: "#fff", padding: "16px" }}>
              <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "6px" }}>
                {card.label}
              </div>
              <div style={{ fontSize: "22px", fontWeight: 900, color: BLUE }}>
                {loading ? "—" : card.value.toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>

      <TopPagesPanel pages={allPages} loading={loading} />

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: GOLD, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {activeMetric.title} — {rangeLabel}
          </div>
          <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
            {CHART_METRICS.map((m) => (
              <button
                key={m.key}
                onClick={() => setChartMetric(m.key)}
                style={{
                  padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                  textTransform: "uppercase", letterSpacing: "0.04em",
                  border: "2px solid #fff", borderRadius: "20px", cursor: "pointer",
                  background: chartMetric === m.key ? "#fff" : "transparent",
                  color: chartMetric === m.key ? GOLD : "#fff",
                  whiteSpace: "nowrap", transition: "background 0.15s, color 0.15s",
                }}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <DailyBarChart
          dailyCounts={activeMetric.dailyCounts}
          rangeDays={rangeDays}
          loading={loading}
          color={activeMetric.color}
          unitLabel={activeMetric.unitLabel}
          emptyLabel={activeMetric.emptyLabel}
        />
      </div>

      <PlayerEvaluationsTable />
      </>
      )}
    </div>
  );
}

// ── Players + Evaluations table — same filter pattern as Player Data
// (search, School dropdown, Eligible Year, Position bar; 2026 excluded by
// default), but read-only and joined against a per-player evaluation
// summary instead of an edit form. Same join-key reasoning as
// AnalyticsSection above (d.ref.parent.parent.id). Page views are joined
// separately by Slug against the analytics collection — same field the
// public site's /player/{slug} route and the sync script both key off of.
// Likes are joined from players/{playerId}/reactions, counting only docs
// with liked === true — same subcollection PlayerProfile.js's Like button
// reads/writes — and are all-time (not windowed by the range picker like
// Evals/Views), since a reaction doc only has a current on/off state, not
// a history of when it was toggled. Columns are sortable by clicking the
// header. ──
function PlayerEvaluationsTable() {
  const [allPlayers, setAllPlayers] = useState([]);
  const [allEvals, setAllEvals] = useState([]);
  const [likesByPlayer, setLikesByPlayer] = useState(new Map());
  const [pageViewsBySlug, setPageViewsBySlug] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedYears, setSelectedYears] = useState([]);
  const [selectedPositions, setSelectedPositions] = useState([]);
  const [selectedSchools, setSelectedSchools] = useState([]);
  const [schoolOptions, setSchoolOptions] = useState([]);
  const [sortKey, setSortKey] = useState("count");
  const [sortDir, setSortDir] = useState("desc");
  const [fetchErrors, setFetchErrors] = useState([]);
  const [rangeDays, setRangeDays] = useState(null); // null = All Time

  useEffect(() => {
    const fetchSchools = async () => {
      try {
        const snap = await getDocs(collection(db, "schools"));
        const names = snap.docs.map((d) => d.data().School).filter(Boolean).sort();
        setSchoolOptions(names);
      } catch (e) {
        setSchoolOptions([]);
      }
    };
    fetchSchools();
  }, []);

  // ── Same canonical-copy filtering as AnalyticsSection: evaluations are
  // written to both players/{playerId}/evaluations/{uid} (canonical) and a
  // mirrored users/{uid}/evaluations/{playerId} doc, both collections named
  // "evaluations" — collectionGroup() returns both unless filtered down to
  // the players-rooted copy via d.ref.parent.parent.parent.id. Promise
  // .allSettled so a failed read on any one of the three sources still lets
  // the other two render instead of blanking the whole table, and each
  // failure is shown on screen rather than only logged. ──
  useEffect(() => {
    const fetchAll = async () => {
      setLoading(true);
      setFetchErrors([]);
      const errors = [];
      const [playersRes, evalRes, reactionsRes, analyticsRes] = await Promise.allSettled([
        getDocs(collection(db, "players")),
        getDocs(collectionGroup(db, "evaluations")),
        getDocs(collectionGroup(db, "reactions")),
        getDocs(collection(db, "analytics")),
      ]);

      if (playersRes.status === "fulfilled") {
        const players = playersRes.value.docs.map((d) => ({ id: d.id, ...d.data() }));
        players.sort((a, b) => (a.Last || "").localeCompare(b.Last || ""));
        setAllPlayers(players);
      } else {
        console.error("Admin player-evaluations players fetch error:", playersRes.reason);
        setAllPlayers([]);
        errors.push("Players: " + (playersRes.reason?.message || "read failed."));
      }

      if (evalRes.status === "fulfilled") {
        const evals = evalRes.value.docs
          .filter((d) => d.ref.parent?.parent?.parent?.id === "players")
          .map((d) => {
            const data = d.data();
            const playerId = data.playerId || d.ref.parent.parent?.id || null;
            return {
              playerId,
              uid: data.uid || d.id,
              visibility: data.visibility || "public",
              grade: data.grade || "",
              updatedAtMs: toMs(data.updatedAt),
            };
          });
        setAllEvals(evals);
      } else {
        console.error("Admin player-evaluations evaluations fetch error:", evalRes.reason);
        setAllEvals([]);
        errors.push("Evaluations: " + (evalRes.reason?.message || "read failed — likely missing a Firestore rule for collection-group reads on \"evaluations\"."));
      }

      // Likes come from players/{playerId}/reactions/{uid} — the same
      // subcollection PlayerProfile.js's own like button reads/writes
      // (see its handleToggleLike). It's the only collection named
      // "reactions" in the app, so unlike evaluations there's no second
      // copy to filter out — every doc the query returns belongs here.
      if (reactionsRes.status === "fulfilled") {
        const likes = new Map();
        reactionsRes.value.docs.forEach((d) => {
          if (!d.data().liked) return;
          const playerId = d.ref.parent?.parent?.id;
          if (!playerId) return;
          likes.set(playerId, (likes.get(playerId) || 0) + 1);
        });
        setLikesByPlayer(likes);
      } else {
        console.error("Admin player-evaluations reactions fetch error:", reactionsRes.reason);
        setLikesByPlayer(new Map());
        errors.push("Likes: " + (reactionsRes.reason?.message || "read failed — likely missing a Firestore rule for collection-group reads on \"reactions\"."));
      }

      if (analyticsRes.status === "fulfilled") {
        const map = new Map();
        analyticsRes.value.docs.forEach((d) => {
          const data = d.data();
          map.set(d.id, data.pageViews || { last24Hours: 0, last7Days: 0, last30Days: 0, last90Days: 0, lastYear: 0, total: 0 });
        });
        setPageViewsBySlug(map);
      } else {
        console.error("Admin player-evaluations page-views fetch error:", analyticsRes.reason);
        setPageViewsBySlug(new Map());
        errors.push("Page Views: " + (analyticsRes.reason?.message || "read failed."));
      }

      setFetchErrors(errors);
      setLoading(false);
    };
    fetchAll();
  }, []);

  const allPositions = useMemo(() => {
    const pool = allPlayers.filter((p) => {
      if (selectedYears.length === 0) return p.Eligible !== "2026";
      return selectedYears.includes(p.Eligible);
    });
    const set = [...new Set(pool.map((p) => p.Position).filter(Boolean))];
    return set.sort((a, b) => {
      const ai = POSITION_ORDER.indexOf(a);
      const bi = POSITION_ORDER.indexOf(b);
      if (ai === -1 && bi === -1) return a.localeCompare(b);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });
  }, [allPlayers, selectedYears]);

  // rangeDays === null is "All Time" — no cutoff, every evaluation counts.
  const cutoffMs = useMemo(
    () => (rangeDays == null ? 0 : Date.now() - rangeDays * 24 * 60 * 60 * 1000),
    [rangeDays]
  );
  const viewField = rangeDays == null ? "total" : VIEW_FIELD_BY_RANGE_DAYS[rangeDays];

  // Re-aggregated per player whenever the selected range changes, rather
  // than once up front — Evals/Pub-Priv/Last-Updated all need to reflect
  // only the evaluations that fall inside the chosen window.
  const statsByPlayer = useMemo(() => {
    const map = new Map();
    allEvals.forEach((e) => {
      if (!e.playerId) return;
      if (e.updatedAtMs < cutoffMs) return;
      const entry = map.get(e.playerId) || { count: 0, publicCount: 0, grades: [], freshGrades: [], lastUpdatedMs: 0 };
      entry.count += 1;
      if (e.visibility === "public") entry.publicCount += 1;
      if (e.grade && gradeScale[e.grade] != null) {
        entry.grades.push(gradeScale[e.grade]);
        if (gradeIsFresh(e)) entry.freshGrades.push(gradeScale[e.grade]);
      }
      if (e.updatedAtMs > entry.lastUpdatedMs) entry.lastUpdatedMs = e.updatedAtMs;
      map.set(e.playerId, entry);
    });
    return map;
  }, [allEvals, cutoffMs]);

  const rows = useMemo(() => {
    const filtered = allPlayers.filter((p) => {
      if (selectedYears.length === 0) {
        if (p.Eligible === "2026") return false;
      } else {
        if (!selectedYears.includes(p.Eligible)) return false;
      }
      if (selectedPositions.length > 0 && !selectedPositions.includes(p.Position)) return false;
      if (selectedSchools.length > 0 && !selectedSchools.includes(p.School)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matches =
          ((p.First || "") + " " + (p.Last || "")).toLowerCase().includes(q) ||
          (p.School || "").toLowerCase().includes(q) ||
          (p.Slug || "").toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });

    const withStats = filtered.map((p) => {
      const stats = statsByPlayer.get(p.id) || { count: 0, publicCount: 0, grades: [], freshGrades: [], lastUpdatedMs: 0 };
      // The community grade refresh (utils/gradeWindow.js): 2027 / 2028
      // average only grades saved since Aug 2026.
      const counted = FRESH_GRADE_CLASSES.includes(String(p.Eligible)) ? stats.freshGrades : stats.grades;
      const avgGrade = counted.length > 0
        ? counted.reduce((a, b) => a + b, 0) / counted.length
        : null;
      const avgGradeLabel = avgGrade != null ? gradeLabels[Math.round(avgGrade)] : null;
      const pageViews = (p.Slug && pageViewsBySlug.get(p.Slug)) || null;
      // Undefined (not 0) means this window hasn't been synced yet for this
      // slug — e.g. last90Days/lastYear on analytics docs written before
      // those fields existed — so it renders as "—" rather than a
      // misleading zero.
      const viewsRaw = pageViews ? pageViews[viewField] : null;
      return {
        ...p,
        evalCount: stats.count,
        publicCount: stats.publicCount,
        privateCount: stats.count - stats.publicCount,
        avgGradeLabel,
        lastUpdatedMs: stats.lastUpdatedMs,
        views: viewsRaw != null ? (Number(viewsRaw) || 0) : null,
        likes: likesByPlayer.get(p.id) || 0,
      };
    });

    withStats.sort((a, b) => {
      let av, bv;
      if (sortKey === "name") { av = a.Last || ""; bv = b.Last || ""; }
      else if (sortKey === "grade") { av = a.avgGradeLabel ? gradeScale[a.avgGradeLabel] : 99; bv = b.avgGradeLabel ? gradeScale[b.avgGradeLabel] : 99; }
      else if (sortKey === "updated") { av = a.lastUpdatedMs; bv = b.lastUpdatedMs; }
      else if (sortKey === "views") { av = a.views ?? -1; bv = b.views ?? -1; }
      else if (sortKey === "likes") { av = a.likes; bv = b.likes; }
      else { av = a.evalCount; bv = b.evalCount; }
      if (typeof av === "string") {
        const cmp = av.localeCompare(bv);
        return sortDir === "asc" ? cmp : -cmp;
      }
      return sortDir === "asc" ? av - bv : bv - av;
    });

    return withStats;
  }, [allPlayers, statsByPlayer, likesByPlayer, pageViewsBySlug, viewField, selectedYears, selectedPositions, selectedSchools, searchQuery, sortKey, sortDir]);

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const rangeLabel = (TABLE_RANGE_OPTIONS.find((o) => o.days === rangeDays) || {}).label || "All Time";

  const SortHeader = ({ label, sortId, align }) => (
    <th
      onClick={() => toggleSort(sortId)}
      style={{
        padding: "9px 10px", cursor: "pointer", userSelect: "none",
        fontSize: "10px", fontWeight: 900, color: "#fff", textTransform: "uppercase",
        letterSpacing: "0.06em", textAlign: align || "left", whiteSpace: "nowrap",
      }}
    >
      {label}{sortKey === sortId ? (sortDir === "asc" ? " ▲" : " ▼") : ""}
    </th>
  );

  return (
    <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          Players &amp; Evaluations
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
          {TABLE_RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              onClick={() => setRangeDays(opt.days)}
              style={{
                padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                textTransform: "uppercase", letterSpacing: "0.04em",
                border: "2px solid " + GOLD, borderRadius: "20px", cursor: "pointer",
                background: rangeDays === opt.days ? GOLD : "transparent",
                color: "#fff",
                whiteSpace: "nowrap", transition: "background 0.15s",
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee", display: "flex", flexDirection: "column", gap: "10px" }}>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search name, school, or slug..."
          style={{ width: "100%", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 12px", fontWeight: 700, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
        />
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "flex-start" }}>
          <DropdownChecklist title="School" options={schoolOptions} selected={selectedSchools} setSelected={setSelectedSchools} />
        </div>
        <div>
          <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "5px" }}>
            Eligible Year
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {[...ACTIVE_YEARS, "2026"].map((yr) => {
              const isArchive = yr === "2026";
              const active = selectedYears.includes(yr);
              return (
                <button
                  key={yr}
                  onClick={() => setSelectedYears((prev) => prev.includes(yr) ? prev.filter((y) => y !== yr) : [...prev, yr])}
                  title={isArchive ? "2026 — completed draft class, not shown by default" : undefined}
                  style={{
                    padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                    textTransform: "uppercase", letterSpacing: "0.04em",
                    border: "2px solid " + (isArchive ? "#7a5c00" : GOLD), borderRadius: "20px", cursor: "pointer",
                    background: active ? (isArchive ? "#7a5c00" : BLUE) : "#fff",
                    color: active ? "#fff" : (isArchive ? "#7a5c00" : BLUE),
                    whiteSpace: "nowrap", transition: "background 0.15s, color 0.15s",
                  }}
                >
                  {isArchive ? "📦 2026" : yr}
                </button>
              );
            })}
          </div>
        </div>
        <FilterBar label="Position" options={allPositions} selected={selectedPositions} setSelected={setSelectedPositions} />
      </div>

      {!loading && fetchErrors.length > 0 && (
        <div style={{ padding: "10px 16px", background: "#fff3f0", borderBottom: "2px solid #c0392b" }}>
          {fetchErrors.map((msg, i) => (
            <div key={i} style={{ fontSize: "12px", fontWeight: 700, color: "#a52a1e" }}>⚠ {msg}</div>
          ))}
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading" size={28} minHeight="100px" />
      ) : rows.length === 0 ? (
        <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No players match.</div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
            {rows.length} player{rows.length !== 1 ? "s" : ""}
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: BLUE }}>
                <SortHeader label="Player" sortId="name" />
                <th style={{ padding: "9px 10px", fontSize: "10px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "left", whiteSpace: "nowrap" }}>Pos</th>
                <th style={{ padding: "9px 10px", fontSize: "10px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "left", whiteSpace: "nowrap" }}>School</th>
                <th style={{ padding: "9px 10px", fontSize: "10px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "left", whiteSpace: "nowrap" }}>Year</th>
                <SortHeader label={"Evals (" + rangeLabel + ")"} sortId="count" align="center" />
                <th style={{ padding: "9px 10px", fontSize: "10px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "center", whiteSpace: "nowrap" }}>Pub / Priv</th>
                <SortHeader label="Avg Grade" sortId="grade" align="center" />
                <SortHeader label={"Views (" + rangeLabel + ")"} sortId="views" align="center" />
                <SortHeader label="Likes" sortId="likes" align="center" />
                <SortHeader label="Last Updated" sortId="updated" align="right" />
              </tr>
            </thead>
            <tbody>
              {rows.map((p, i) => {
                const gd = p.avgGradeLabel ? gradeBadgeInfo(p.avgGradeLabel) : null;
                return (
                  <tr
                    key={p.id}
                    style={{ background: i % 2 === 0 ? "#fff" : "#fafbfc", borderBottom: "1px solid #f0f0f0" }}
                  >
                    <td style={{ padding: "9px 10px", fontWeight: 900, fontSize: "13px", color: BLUE, whiteSpace: "nowrap" }}>
                      {(p.First || "") + " " + (p.Last || "")}
                      {p.Live === false && (
                        <span style={{ marginLeft: "6px", fontSize: "8px", fontWeight: 900, color: "#c0392b", border: "1px solid #c0392b", borderRadius: "10px", padding: "1px 5px" }}>
                          HIDDEN
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "9px 10px", fontSize: "12px", fontWeight: 700, color: "#666" }}>{p.Position || "—"}</td>
                    <td style={{ padding: "9px 10px", fontSize: "12px", fontWeight: 700, color: "#666" }}>{p.School || "—"}</td>
                    <td style={{ padding: "9px 10px", fontSize: "12px", fontWeight: 700, color: "#666" }}>{p.Eligible || "—"}</td>
                    <td style={{ padding: "9px 10px", fontSize: "13px", fontWeight: 900, color: p.evalCount > 0 ? BLUE : "#ccc", textAlign: "center" }}>{p.evalCount}</td>
                    <td style={{ padding: "9px 10px", fontSize: "11px", fontWeight: 700, color: "#888", textAlign: "center" }}>
                      {p.evalCount > 0 ? (p.publicCount + " / " + p.privateCount) : "—"}
                    </td>
                    <td style={{ padding: "9px 10px", textAlign: "center" }}>
                      {gd ? (
                        <span style={{
                          display: "inline-block", fontSize: "10px", fontWeight: 900, color: "#fff",
                          background: gd.bg, border: "1px solid " + gd.border, borderRadius: "10px", padding: "2px 8px",
                        }}>
                          {gd.short}
                        </span>
                      ) : (
                        <span style={{ fontSize: "11px", color: "#ccc" }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: "9px 10px", fontSize: "13px", fontWeight: 900, color: p.views != null && p.views > 0 ? BLUE : "#ccc", textAlign: "center" }}>
                      {p.views != null ? p.views.toLocaleString() : "—"}
                    </td>
                    <td style={{ padding: "9px 10px", fontSize: "13px", fontWeight: 900, color: p.likes > 0 ? "#ff4d6d" : "#ccc", textAlign: "center" }}>
                      {p.likes > 0 ? p.likes.toLocaleString() : "—"}
                    </td>
                    <td style={{ padding: "9px 10px", fontSize: "11px", fontWeight: 700, color: "#999", textAlign: "right", whiteSpace: "nowrap" }}>
                      {p.lastUpdatedMs > 0 ? new Date(p.lastUpdatedMs).toLocaleDateString() : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const inputStyle = {
  width: "100%", border: "2px solid #ddd", borderRadius: "6px",
  padding: "8px 10px", fontWeight: 700, fontSize: "13px",
  outline: "none", boxSizing: "border-box", fontFamily: "inherit",
};

// ── Source-collection readers for the Games/Articles analytics tabs — each
// returns a flat { slug, title, subtitle, dateMs } row. Kept separate per
// type since each source collection has a completely different shape;
// ContentAnalyticsTable below joins whatever comes back against analytics
// docs by slug. ──
async function fetchGameRows() {
  const snap = await getDocs(collection(db, "schedule26"));
  return snap.docs
    .map((d) => d.data())
    .filter((g) => g.Slug)
    .map((g) => ({
      slug: g.Slug,
      title: `${g.Away || "?"} @ ${g.Home || "?"}`,
      subtitle: [g.Week, g.Final ? "Final" : null].filter(Boolean).join(" · "),
      dateMs: toMs(g.Date),
    }));
}

async function fetchArticleRows() {
  // Articles and plain news items both serve from the same /news/:slug
  // route (see NewsArticle.jsx) and both get tracked under the "article"
  // analytics type (see syncGoogleAnalytics.js), so both source
  // collections are read and merged here.
  const [articlesSnap, newsSnap] = await Promise.all([
    getDocs(collection(db, "articles")),
    getDocs(collection(db, "news")),
  ]);
  const articleRows = articlesSnap.docs
    .map((d) => d.data())
    .filter((a) => a.slug)
    .map((a) => ({
      slug: a.slug,
      title: a.title || "Untitled article",
      subtitle: a.author ? "By " + a.author : "Article",
      dateMs: toMs(a.publishedAt),
    }));
  const newsRows = newsSnap.docs
    .map((d) => d.data())
    .filter((n) => n.slug)
    .map((n) => ({
      slug: n.slug,
      title: n.title || "Untitled",
      subtitle: "News",
      dateMs: toMs(n.publishedAt),
    }));
  return [...articleRows, ...newsRows];
}

async function fetchComparisonRows() {
  // Every prospect has a /comparison/<Slug> page, so listing them all would
  // bury the handful that actually get traffic under thousands of "—" rows.
  // Only slugs the sync has seen views for are listed, named from players.
  const [analyticsSnap, playersSnap] = await Promise.all([
    getDocs(query(collection(db, "analytics"), where("type", "==", "comparison"))),
    getDocs(collection(db, "players")),
  ]);
  const bySlug = new Map();
  playersSnap.docs.forEach((d) => {
    const p = d.data();
    if (p.Slug) bySlug.set(p.Slug, p);
  });
  return analyticsSnap.docs
    .map((d) => d.data().slug)
    .filter(Boolean)
    .map((slug) => {
      const p = bySlug.get(slug);
      return {
        slug,
        title: p ? `${p.First || ""} ${p.Last || ""}`.trim() || slug : slug,
        subtitle: p ? [p.Position, p.School, p.Eligible].filter(Boolean).join(" · ") : "Player not found",
        dateMs: 0,
      };
    });
}

// The analytics docs the sync has written for a type → [slug] (most of the
// newer tabs list only pages that have had views). seenPaths: slug → the
// page's URL as the sync saw it (its `path`, on docs synced since it was
// added) — a row's link when the slug alone can't rebuild it.
async function fetchSeen(type) {
  const snap = await getDocs(query(collection(db, "analytics"), where("type", "==", type)));
  const paths = new Map();
  snap.docs.forEach((d) => { const x = d.data(); if (x.slug) paths.set(x.slug, x.path || null); });
  return paths;
}
async function fetchSeenSlugs(type) {
  return [...(await fetchSeen(type)).keys()];
}
// "we-pick-standings" → "We Pick Standings"
const titleWords = (slug) => slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const nflTeamName = (abbr) => NFL_TEAMS[String(abbr || "").toUpperCase()] || String(abbr || "").toUpperCase();
// Slugs and links per syncGoogleAnalytics.js PAGE_TYPES: "hub" is the bare
// page, multi-part paths are joined with "-" (2027-nyj ↔ /draftsim/2027/nyj).
const DRAFTSIM_PAGES = { hub: "Draft Sim", live: "On the Clock (live)", community: "Community drafts", recent: "Recent sims", profile: "Sim profile" };
async function fetchDraftSimRows() {
  return (await fetchSeenSlugs("draftsim")).map((slug) => {
    const [a, b] = slug.split("-");
    const year = /^\d{4}$/.test(a);
    // /draftsim/2028 is a class's sim, /draftsim/nyj and /draftsim/2027/nyj a team's.
    const team = b && year ? { year: a, abbr: b } : !DRAFTSIM_PAGES[slug] && !year ? { abbr: a } : null;
    return {
      slug,
      title: DRAFTSIM_PAGES[slug] || (team ? `${nflTeamName(team.abbr)} Draft Sim` : `${a} Draft Sim`),
      subtitle: team ? ["Team sim", team.year].filter(Boolean).join(" · ") : year ? "Class" : "Page",
      href: slug === "hub" ? "/draftsim" : `/draftsim/${team?.year ? `${team.year}/${team.abbr}` : slug}`,
      dateMs: 0,
    };
  });
}
const MOCK_PAGES = { hub: "Mock Draft Central", my: "My Mocks", create: "Create a mock", view: "Users' shared mocks (all)", editor: "Mock editor (all)" };
async function fetchMockRows() {
  return (await fetchSeenSlugs("mock")).map((slug) => {
    const [a, b] = slug.split("-");
    const year = /^\d{4}$/.test(a);
    return {
      slug,
      title: MOCK_PAGES[slug] || (year ? `${a} Weekly Mock` : `${nflTeamName(a)} mock${b ? ` · ${b}` : ""}`),
      subtitle: MOCK_PAGES[slug] ? "Page" : year ? "Weekly Mock class" : "Team mock",
      href: slug === "hub" ? "/mocks" : slug === "view" || slug === "editor" ? null : `/mocks/${b ? `${a}/${b}` : a}`,
      dateMs: 0,
    };
  });
}
async function fetchNflRows() {
  // Every team, views or not, plus the /nfl hub.
  return [
    { slug: "hub", title: "NFL (all teams)", subtitle: "Page", href: "/nfl", dateMs: 0 },
    ...Object.entries(NFL_TEAMS).map(([abbr, name]) => ({ slug: abbr.toLowerCase(), title: name, subtitle: abbr, href: `/nfl/${abbr.toLowerCase()}`, dateMs: 0 })),
  ];
}
async function fetchStaffRows() {
  const [slugs, coachSnap] = await Promise.all([fetchSeenSlugs("staff"), getDocs(query(collection(db, "coaches"), where("Status", "==", "current")))]);
  const coaches = new Map(coachSnap.docs.map((d) => [d.id, d.data()]));
  return slugs.map((slug) => {
    const c = coaches.get(slug);
    const now = c?.Current || [];
    return {
      slug,
      title: c?.Name || slug,
      subtitle: now.length ? now.map((x) => `${x.Role} · ${x.Team}`).join(", ") : c ? "" : "Not a current coach",
      dateMs: 0,
    };
  });
}

async function fetchBoardRows() {
  return (await fetchSeenSlugs("board")).map((slug) => {
    const [year, pos] = slug.split("-");
    return {
      slug,
      title: slug === "hub" ? "Community Board" : pos ? `${year} ${pos.toUpperCase()} board` : `${year} big board`,
      subtitle: slug === "hub" ? "Page" : pos ? "Position board" : "Class board",
      href: slug === "hub" ? "/community" : `/community/${year}${pos ? `/${pos}` : ""}`,
      dateMs: 0,
    };
  });
}
async function fetchLiveRows() {
  const seen = await fetchSeen("live");
  return [...seen].map(([slug, path]) => ({
    slug,
    title: slug === "hub" ? "We-Draft Live" : titleWords(slug),
    subtitle: slug === "hub" ? "Page" : "Live page",
    href: slug === "hub" ? "/live" : path || null,
    dateMs: 0,
  }));
}
async function fetchCollegeTeamRows() {
  const [slugs, schoolSnap] = await Promise.all([fetchSeenSlugs("team"), getDocs(collection(db, "schools"))]);
  const bySlug = new Map();
  schoolSnap.docs.forEach((d) => { const x = d.data(); if (x.Slug) bySlug.set(String(x.Slug).toLowerCase(), x); });
  return slugs.map((slug) => {
    const sc = bySlug.get(slug);
    return { slug, title: sc?.School || titleWords(slug), subtitle: sc ? sc.Conference || "" : "School not found", dateMs: 0 };
  });
}
async function fetchCfbRows() {
  const seen = await fetchSeen("cfb");
  return [...seen].map(([slug, path]) => {
    const [section, ...rest] = slug.split("-");
    return {
      slug,
      title: slug === "hub" ? "College Football" : `${titleWords(section)}${rest.length ? ` · ${titleWords(rest.join("-"))}` : ""}`,
      subtitle: slug === "hub" ? "Page" : titleWords(section),
      href: slug === "hub" ? "/cfb" : path || null,
      dateMs: 0,
    };
  });
}

// Transfer Portal / Portal Sim / Draft Risers — slugs per
// syncGoogleAnalytics.js: portal "news-qb-in", "qb", "ohio-state";
// portalsim "ohio-state"; risers "2027", "2027-week-3".
const PORTALSIM_PAGES = { hub: "Transfer Portal Sim", classes: "Portal Sim classes", community: "Portal Sim community", recent: "Recent portal sims" };
// /portal/{position} pages (TransferPortal.jsx POSITIONS); anything else is a team.
const isPortalPos = (s) => ["qb", "rb", "wr", "te", "ol", "edge", "dl", "lb", "db", "k", "p"].includes(s);
function portalTitle(slug) {
  if (slug === "hub") return "Transfer Portal";
  if (slug === "news") return "Portal News";
  if (slug.startsWith("news-")) return `Portal News · ${slug.slice(5).split("-").map((w) => (w.length <= 3 ? w.toUpperCase() : titleWords(w))).join(" ")}`;
  return isPortalPos(slug) ? `${slug.toUpperCase()} Transfer Portal` : `${titleWords(slug)} Portal`;
}
const portalSimTitle = (slug) => PORTALSIM_PAGES[slug] || `${titleWords(slug)} Portal Sim`;
function risersTitle(slug) {
  if (slug === "hub") return "Draft Risers";
  const [year, ...rest] = slug.split("-");
  return `${year} Draft Risers${rest.length ? ` · ${titleWords(rest.join("-"))}` : ""}`;
}
function seenRows(type, prefix, titleOf, subtitleOf) {
  return async () => [...(await fetchSeen(type))].map(([slug, path]) => ({
    slug, title: titleOf(slug), subtitle: subtitleOf(slug),
    href: path || (slug === "hub" ? prefix : `${prefix}/${slug}`), dateMs: 0,
  }));
}
const fetchPortalRows = seenRows("portal", "/portal", portalTitle,
  (s) => (s === "hub" ? "Page" : s.startsWith("news") ? "Portal News" : isPortalPos(s) ? "Position" : "Team"));
const fetchPortalSimRows = seenRows("portalsim", "/portalsim", portalSimTitle, (s) => (PORTALSIM_PAGES[s] ? "Page" : "Team sim"));
const fetchRisersRows = seenRows("risers", "/risers", risersTitle, (s) => (s === "hub" ? "Page" : s.includes("-") ? "Edition" : "Class"));
// High schools — slugs per syncGoogleAnalytics.js: "hub" (/hs), "nfl",
// "ga" (/hs/ga), "ga-nfl", "ga-buford" (/hs/ga/buford), "rankings".
const hsParts = (slug) => {
  const m = /^([a-z]{2})(?:-(.+))?$/.exec(slug);
  return m && HS_STATE_NAME[m[1].toUpperCase()] ? { st: m[1].toUpperCase(), rest: m[2] || null } : null;
};
function hsTitle(slug) {
  if (slug === "hub") return "High Schools";
  if (slug === "nfl") return "High Schools · NFL Draft";
  if (slug === "rankings") return "HS Rankings";
  const p = hsParts(slug);
  if (!p) return titleWords(slug);
  const state = HS_STATE_NAME[p.st];
  if (!p.rest) return `${state} High Schools`;
  if (p.rest === "nfl") return `${state} High Schools · NFL Draft`;
  return `${titleWords(p.rest)} (${p.st})`;
}
const hsSubtitle = (slug) => {
  const p = hsParts(slug);
  return !p ? "Page" : !p.rest || p.rest === "nfl" ? "State" : "School";
};
const hsHref = (slug) => {
  if (slug === "hub") return "/hs";
  const p = hsParts(slug);
  return p ? `/hs/${p.st.toLowerCase()}${p.rest ? `/${p.rest}` : ""}` : `/hs/${slug}`;
};
async function fetchHsRows() {
  return [...(await fetchSeen("hs"))].map(([slug, path]) => ({
    slug, title: hsTitle(slug), subtitle: hsSubtitle(slug), href: path || hsHref(slug), dateMs: 0,
  }));
}

// ── Top Pages (Overview): every page the sync tracks, all sections in one
// ranking. Players' names come from the players collection (one read);
// every other title is built from the slug — the section tabs have the
// full details. ──
const TOP_PAGES_RANGES = [{ field: "last24Hours", label: "24H" }, { field: "last7Days", label: "7D" }, { field: "last30Days", label: "30D" }, { field: "last90Days", label: "90D" }, { field: "lastYear", label: "1Y" }, { field: "total", label: "All Time" }];
const TOP_PAGES_SHOWN = 25;
const TOP_PAGES_MORE = 100;
const SECTION_LABEL = { player: "Players", ...Object.fromEntries(CONTENT_TABS.filter((t) => t.key !== "overview").map((t) => [t.key, t.label])) };
// "bear-bachmeier-2027-qb" → "Bear Bachmeier · 2027 QB" — the player's
// real name when it's known (names: slug → "JJ Buchanan").
function playerTitle(slug, names) {
  const m = slug.match(/^(.*)-(\d{4})-([a-z]+)$/);
  const name = names?.get(slug);
  return m ? `${name || titleWords(m[1])} · ${m[2]} ${m[3].toUpperCase()}` : name || titleWords(slug);
}
function pageTitleOf({ type, slug }, names) {
  const [a, b] = slug.split("-");
  const year = /^\d{4}$/.test(a);
  switch (type) {
    case "player": return playerTitle(slug, names);
    case "comparison": return `Comparison: ${playerTitle(slug, names)}`;
    case "game": {
      const m = slug.match(/^(.*)-(\d{1,2})-(\d{1,2})-(\d{4})$/);
      return m ? `${titleWords(m[1]).replace(/ Vs /, " vs ")} · ${m[2]}/${m[3]}/${m[4]}` : titleWords(slug);
    }
    case "draftsim": return DRAFTSIM_PAGES[slug] || (b && year ? `${nflTeamName(b)} Draft Sim · ${a}` : year ? `${a} Draft Sim` : `${nflTeamName(a)} Draft Sim`);
    case "mock": return MOCK_PAGES[slug] || (year ? `${a} Weekly Mock` : `${nflTeamName(a)} mock${b ? ` · ${b}` : ""}`);
    case "nfl": return slug === "hub" ? "NFL (all teams)" : nflTeamName(slug);
    case "board": return slug === "hub" ? "Community Board" : b ? `${a} ${b.toUpperCase()} board` : `${a} big board`;
    case "live": return slug === "hub" ? "We-Draft Live" : titleWords(slug);
    case "cfb": return slug === "hub" ? "College Football" : titleWords(slug);
    case "portal": return portalTitle(slug);
    case "portalsim": return portalSimTitle(slug);
    case "risers": return risersTitle(slug);
    case "hs": return hsTitle(slug);
    default: return titleWords(slug);
  }
}
// A page's link: the URL the sync saw, except NFL teams (their main page,
// not a tab) and hubs; null where there's no one page (all users' mocks).
function pageHrefOf({ type, slug, path }) {
  if (type === "mock" && (slug === "view" || slug === "editor")) return null;
  if (type === "nfl") return slug === "hub" ? "/nfl" : `/nfl/${slug}`;
  if (path) return path;
  if (type === "player") return `/player/${slug}`;
  if (type === "hs") return hsHref(slug);
  const prefix = CONTENT_ANALYTICS_CONFIG[type]?.publicPrefix;
  if (!prefix) return null;
  return slug === "hub" ? prefix.replace(/\/$/, "") : prefix + slug;
}

function TopPagesPanel({ pages, loading }) {
  const [field, setField] = useState("last7Days");
  const [section, setSection] = useState("all");
  const [more, setMore] = useState(false);
  const [names, setNames] = useState(null);
  useEffect(() => {
    let live = true;
    getDocs(collection(db, "players")).then((snap) => {
      if (!live) return;
      const m = new Map();
      snap.docs.forEach((d) => { const x = d.data(); if (x.Slug) m.set(x.Slug, `${x.First || ""} ${x.Last || ""}`.trim()); });
      setNames(m);
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  const sections = useMemo(() => {
    const seen = new Set(pages.map((p) => p.type));
    return Object.keys(SECTION_LABEL).filter((k) => seen.has(k));
  }, [pages]);
  const ranked = useMemo(() => pages
    .filter((p) => section === "all" || p.type === section)
    .map((p) => ({ ...p, views: Number(p.pageViews[field]) || 0 }))
    .filter((p) => p.views > 0)
    .sort((x, y) => y.views - x.views), [pages, field, section]);
  const totalViews = ranked.reduce((t, p) => t + p.views, 0);
  const shown = ranked.slice(0, more ? TOP_PAGES_MORE : TOP_PAGES_SHOWN);
  const chip = (on, onClick, label, key) => (
    <button key={key || label} onClick={onClick} style={{
      padding: "5px 12px", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em",
      border: "2px solid " + BLUE, borderRadius: "20px", cursor: "pointer", whiteSpace: "nowrap",
      background: on ? BLUE : "#fff", color: on ? "#fff" : BLUE,
    }}>{label}</button>
  );
  const th = { padding: "9px 10px", fontSize: "10px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "left", whiteSpace: "nowrap" };

  return (
    <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>Top Pages</div>
        <div style={{ fontSize: "9px", fontWeight: 900, color: "rgba(255,255,255,0.6)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Whole site</div>
        <div style={{ marginLeft: "auto", display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {TOP_PAGES_RANGES.map((o) => (
            <button key={o.field} onClick={() => setField(o.field)} style={{
              padding: "6px 14px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em",
              border: "2px solid " + GOLD, borderRadius: "20px", cursor: "pointer", whiteSpace: "nowrap",
              background: field === o.field ? GOLD : "transparent", color: "#fff",
            }}>{o.label}</button>
          ))}
        </div>
      </div>
      <div style={{ padding: "10px 14px", borderBottom: "1px solid #eee", display: "flex", gap: "6px", flexWrap: "wrap" }}>
        {chip(section === "all", () => setSection("all"), "All")}
        {sections.map((k) => chip(section === k, () => setSection(k), SECTION_LABEL[k], k))}
      </div>
      {loading ? (
        <LoadingSpinner label="Loading" size={28} minHeight="100px" />
      ) : !ranked.length ? (
        <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No views in this window.</div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
            {ranked.length.toLocaleString()} page{ranked.length !== 1 ? "s" : ""} with views · {totalViews.toLocaleString()} views
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: BLUE }}>
                <th style={{ ...th, textAlign: "right", width: 36 }}>#</th>
                <th style={th}>Page</th>
                <th style={th}>Section</th>
                <th style={{ ...th, textAlign: "center" }}>Views</th>
                <th style={{ ...th, textAlign: "right" }}>Share</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p, i) => {
                const href = pageHrefOf(p);
                const title = pageTitleOf(p, names);
                return (
                  <tr key={p.type + ":" + p.slug} style={{ background: i % 2 === 0 ? "#fff" : "#fafbfc", borderBottom: "1px solid #f0f0f0" }}>
                    <td style={{ padding: "9px 10px", fontSize: "11px", fontWeight: 900, color: "#aaa", textAlign: "right" }}>{i + 1}</td>
                    <td style={{ padding: "9px 10px", fontWeight: 900, fontSize: "13px" }}>
                      {href ? <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: BLUE, textDecoration: "none" }}>{title}</a> : <span style={{ color: BLUE }}>{title}</span>}
                    </td>
                    <td style={{ padding: "9px 10px", fontSize: "12px", fontWeight: 700, color: "#666", whiteSpace: "nowrap" }}>{SECTION_LABEL[p.type] || p.type}</td>
                    <td style={{ padding: "9px 10px", fontSize: "13px", fontWeight: 900, color: BLUE, textAlign: "center" }}>{p.views.toLocaleString()}</td>
                    <td style={{ padding: "9px 10px", fontSize: "11px", fontWeight: 700, color: "#999", textAlign: "right" }}>{totalViews ? `${((p.views / totalViews) * 100).toFixed(1)}%` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {ranked.length > TOP_PAGES_SHOWN && (
            <div style={{ padding: "10px 14px", textAlign: "center" }}>
              <button onClick={() => setMore((m) => !m)} style={{ background: "none", border: 0, color: BLUE, fontWeight: 900, fontSize: "12px", cursor: "pointer", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                {more ? "Show top " + TOP_PAGES_SHOWN : "Show top " + Math.min(TOP_PAGES_MORE, ranked.length)}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const CONTENT_ANALYTICS_CONFIG = {
  game: { label: "Games", noun: "game", publicPrefix: "/live/", fetchRows: fetchGameRows },
  article: { label: "Articles", noun: "article", publicPrefix: "/news/", fetchRows: fetchArticleRows },
  comparison: { label: "Comparisons", noun: "comparison", publicPrefix: "/comparison/", fetchRows: fetchComparisonRows },
  draftsim: { label: "Draft Sim", noun: "page", publicPrefix: "/draftsim/", fetchRows: fetchDraftSimRows },
  mock: { label: "Mocks", noun: "page", publicPrefix: "/mocks/", fetchRows: fetchMockRows },
  nfl: { label: "NFL Teams", noun: "team", publicPrefix: "/nfl/", fetchRows: fetchNflRows },
  staff: { label: "Staff", noun: "coach", publicPrefix: "/staff/", fetchRows: fetchStaffRows },
  board: { label: "Boards", noun: "board", publicPrefix: "/community/", fetchRows: fetchBoardRows },
  live: { label: "Live", noun: "page", publicPrefix: "/live/", fetchRows: fetchLiveRows },
  team: { label: "College Teams", noun: "team", publicPrefix: "/team/", fetchRows: fetchCollegeTeamRows },
  cfb: { label: "CFB", noun: "page", publicPrefix: "/cfb/", fetchRows: fetchCfbRows },
  portal: { label: "Portal", noun: "page", publicPrefix: "/portal/", fetchRows: fetchPortalRows },
  portalsim: { label: "Portal Sim", noun: "page", publicPrefix: "/portalsim/", fetchRows: fetchPortalSimRows },
  risers: { label: "Draft Risers", noun: "page", publicPrefix: "/risers/", fetchRows: fetchRisersRows },
  hs: { label: "High Schools", noun: "page", publicPrefix: "/hs/", fetchRows: fetchHsRows },
};

// ── Games/Articles page-view table — one reusable component driven by
// CONTENT_ANALYTICS_CONFIG, joined against the analytics
// collection's type-namespaced docs (analytics/{type}_{slug}, see
// syncGoogleAnalytics.js) by their `slug` field rather than doc id, since
// the doc id carries the type prefix this query already filtered on. Same
// range/sort/search conventions as PlayerEvaluationsTable above, minus the
// player-only filters (school/year/position) that don't apply here. ──
function ContentAnalyticsTable({ type }) {
  const config = CONTENT_ANALYTICS_CONFIG[type];
  const [rows, setRows] = useState([]);
  const [pageViewsBySlug, setPageViewsBySlug] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [fetchErrors, setFetchErrors] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState("views");
  const [sortDir, setSortDir] = useState("desc");
  const [rangeDays, setRangeDays] = useState(null); // null = All Time

  useEffect(() => {
    const fetchAll = async () => {
      setLoading(true);
      setFetchErrors([]);
      const errors = [];
      const [rowsRes, analyticsRes] = await Promise.allSettled([
        config.fetchRows(),
        getDocs(query(collection(db, "analytics"), where("type", "==", type))),
      ]);

      if (rowsRes.status === "fulfilled") {
        setRows(rowsRes.value);
      } else {
        console.error(`Admin ${type} analytics rows fetch error:`, rowsRes.reason);
        setRows([]);
        errors.push(config.label + ": " + (rowsRes.reason?.message || "read failed."));
      }

      if (analyticsRes.status === "fulfilled") {
        const map = new Map();
        analyticsRes.value.docs.forEach((d) => {
          const data = d.data();
          if (data.slug) map.set(data.slug, data.pageViews || {});
        });
        setPageViewsBySlug(map);
      } else {
        console.error(`Admin ${type} analytics page-views fetch error:`, analyticsRes.reason);
        setPageViewsBySlug(new Map());
        errors.push("Page Views: " + (analyticsRes.reason?.message || "read failed."));
      }

      setFetchErrors(errors);
      setLoading(false);
    };
    fetchAll();
    // `config` is a stable lookup (CONTENT_ANALYTICS_CONFIG[type]) that only
    // ever changes when `type` does, so `type` alone is the real dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  const viewField = rangeDays == null ? "total" : VIEW_FIELD_BY_RANGE_DAYS[rangeDays];

  // Undefined (not 0) means this window hasn't synced for this slug yet —
  // e.g. it's a brand-new page, or predates the sync script tracking this
  // type at all — so it renders as "—" rather than a misleading zero.
  const withViews = useMemo(() => {
    return rows.map((r) => {
      const pv = pageViewsBySlug.get(r.slug);
      const viewsRaw = pv ? pv[viewField] : null;
      return { ...r, views: viewsRaw != null ? (Number(viewsRaw) || 0) : null };
    });
  }, [rows, pageViewsBySlug, viewField]);

  const filtered = useMemo(() => {
    let list = withViews;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((r) =>
        (r.title || "").toLowerCase().includes(q) ||
        (r.subtitle || "").toLowerCase().includes(q) ||
        (r.slug || "").toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      let av, bv;
      if (sortKey === "title") { av = a.title || ""; bv = b.title || ""; }
      else if (sortKey === "date") { av = a.dateMs || 0; bv = b.dateMs || 0; }
      else { av = a.views ?? -1; bv = b.views ?? -1; }
      if (typeof av === "string") {
        const cmp = av.localeCompare(bv);
        return sortDir === "asc" ? cmp : -cmp;
      }
      return sortDir === "asc" ? av - bv : bv - av;
    });
  }, [withViews, searchQuery, sortKey, sortDir]);

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const rangeLabel = (TABLE_RANGE_OPTIONS.find((o) => o.days === rangeDays) || {}).label || "All Time";

  const SortHeader = ({ label, sortId, align }) => (
    <th
      onClick={() => toggleSort(sortId)}
      style={{
        padding: "9px 10px", cursor: "pointer", userSelect: "none",
        fontSize: "10px", fontWeight: 900, color: "#fff", textTransform: "uppercase",
        letterSpacing: "0.06em", textAlign: align || "left", whiteSpace: "nowrap",
      }}
    >
      {label}{sortKey === sortId ? (sortDir === "asc" ? " ▲" : " ▼") : ""}
    </th>
  );

  return (
    <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          {config.label} — Page Views
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
          {TABLE_RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              onClick={() => setRangeDays(opt.days)}
              style={{
                padding: "6px 14px", fontWeight: 900, fontSize: "12px",
                textTransform: "uppercase", letterSpacing: "0.04em",
                border: "2px solid " + GOLD, borderRadius: "20px", cursor: "pointer",
                background: rangeDays === opt.days ? GOLD : "transparent",
                color: "#fff",
                whiteSpace: "nowrap", transition: "background 0.15s",
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee" }}>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={"Search " + config.noun + "s..."}
          style={inputStyle}
        />
      </div>

      {!loading && fetchErrors.length > 0 && (
        <div style={{ padding: "10px 16px", background: "#fff3f0", borderBottom: "2px solid #c0392b" }}>
          {fetchErrors.map((msg, i) => (
            <div key={i} style={{ fontSize: "12px", fontWeight: 700, color: "#a52a1e" }}>⚠ {msg}</div>
          ))}
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading" size={28} minHeight="100px" />
      ) : filtered.length === 0 ? (
        <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
          No {config.noun}s match.
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
            {filtered.length} {config.noun}{filtered.length !== 1 ? "s" : ""}
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: BLUE }}>
                <SortHeader label="Title" sortId="title" />
                <th style={{ padding: "9px 10px", fontSize: "10px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "left", whiteSpace: "nowrap" }}>Details</th>
                <SortHeader label="Date" sortId="date" align="right" />
                <SortHeader label={"Views (" + rangeLabel + ")"} sortId="views" align="center" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((r, i) => (
                <tr key={type + "-" + r.slug + "-" + i} style={{ background: i % 2 === 0 ? "#fff" : "#fafbfc", borderBottom: "1px solid #f0f0f0" }}>
                  <td style={{ padding: "9px 10px", fontWeight: 900, fontSize: "13px" }}>
                    {/* href: a row's own link (null — no single page, e.g. all users' mocks). */}
                    {r.href === null ? <span style={{ color: BLUE }}>{r.title}</span> : (
                      <a href={r.href || config.publicPrefix + r.slug} target="_blank" rel="noopener noreferrer" style={{ color: BLUE, textDecoration: "none" }}>
                        {r.title}
                      </a>
                    )}
                  </td>
                  <td style={{ padding: "9px 10px", fontSize: "12px", fontWeight: 700, color: "#666" }}>{r.subtitle || "—"}</td>
                  <td style={{ padding: "9px 10px", fontSize: "11px", fontWeight: 700, color: "#999", textAlign: "right", whiteSpace: "nowrap" }}>
                    {r.dateMs > 0 ? new Date(r.dateMs).toLocaleDateString() : "—"}
                  </td>
                  <td style={{ padding: "9px 10px", fontSize: "13px", fontWeight: 900, color: r.views != null && r.views > 0 ? BLUE : "#ccc", textAlign: "center" }}>
                    {r.views != null ? r.views.toLocaleString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── CFB Schedule — direct editor for the schedule26 collection (each doc is
// one game: Home, Away, Date, Week, optional Home/AwayScore once played).
// This is the same collection TeamPage.js reads for its Schedule sidebar —
// editing here is the only way to fix a wrong score/date/matchup short of
// going into the Firebase console directly. ──
const BLANK_GAME_FORM = {
  // Channel holds the TV channel's Name (matching tvChannels/{doc}.Name) —
  // same "reference by name, not doc id" convention Home/Away already use
  // for schools — so GamePage.js can look up that channel's logos with a
  // plain equality check, no id plumbing needed. See Misc Branding
  // (MiscBrandingSection) for where channels/logos actually get managed.
  Home: "", Away: "", Date: "", Time: "", Week: "", Channel: "", Neutral: false, HomeScore: "", AwayScore: "",
  // GameOfWeek is a separate, higher tier than Featured (see GamePage.js's
  // ribbon — GameOfWeek shows a bigger, fire-themed one instead of the gold
  // Featured one when both are set) rather than replacing it, so a game can
  // be Featured most weeks and additionally called out as THE game some weeks.
  Featured: false, GameOfWeek: false, Final: false, Notes: "",
  KeyPlayersHome: [], KeyPlayersAway: [], KeyPlayerNotes: {},
  // CollegeFootballData game id — links this game to We-Draft Live data
  // (liveGames/{id}). Normally filled by scripts/mapCfbdGames.js; editing
  // it here marks the mapping manual so that script never overrides it.
  CFBDGameId: "",
  // Score picks (GamePage.js's "Make Your Pick") normally unlock the Monday
  // before the game's own week and lock again once it's Final — this lets
  // an admin override that and open picks early for a specific game.
  PicksForceOpen: false,
  // Excludes this game from We-Pick's ranked "Pick 6" lineup (WePickHub.js)
  // — still fully pickable for unranked score/winner picks either way, this
  // only gates ranked eligibility (e.g. a lopsided or otherwise uninteresting
  // matchup an admin doesn't want counting toward the leaderboard).
  RankedDisqualified: false,
};

const weekNumber = (w) => {
  const m = /(\d+)/.exec(w || "");
  return m ? Number(m[1]) : 999;
};

const createSlug = (text) => (text || "").toLowerCase().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-");

// Individual game page slug — "away-vs-home-month-day-year", e.g.
// "florida-state-vs-miami-10-29-2026" — the year keeps an annual rivalry
// (same two teams, same month/day every year) from colliding across
// seasons. Matches the schedule's own "Away at Home" ordering, just with
// the away team leading here too. Recomputed from scratch on every save
// (rather than only set once) so a corrected matchup/date always keeps the
// slug in sync — nothing else derives an identity from the old slug, since
// the doc ID (not the slug) is the canonical foreign key other collections
// point at. Every existing game was also one-time backfilled to a
// year-inclusive slug (previously only games
// saved after this function was added got one) via a script run directly
// against schedule26 — no schedule26 doc should be missing the year now.
const gameSlugFor = (away, home, dateInputValue) => {
  const parts = [createSlug(away), "vs", createSlug(home)];
  if (dateInputValue) {
    // dateInputValue is an <input type="date"> value: "YYYY-MM-DD".
    const [y, m, d] = dateInputValue.split("-");
    if (m && d) parts.push(`${Number(m)}-${Number(d)}`);
    if (y) parts.push(y);
  }
  return parts.filter(Boolean).join("-");
};

// Games within a day have no natural order until a kickoff Time is entered
// (the Date field alone is always midnight — see handleSave below) — this
// layers the optional Time on top of the date for a real chronological sort,
// and games without a Time just sort to the start of their day rather than
// blocking the rest of the week from ordering correctly.
const timeToMinutes = (t) => {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return isNaN(h) || isNaN(m) ? null : h * 60 + m;
};
const formatTime12h = (t) => {
  const mins = timeToMinutes(t);
  if (mins == null) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
};
const gameSortMs = (g) => {
  const mins = timeToMinutes(g.Time);
  return toMs(g.Date) + (mins != null ? mins * 60000 : 0);
};

// The actual UTC instant a kickoff Time (ET wall-clock, no zone attached —
// CFB kickoffs are always quoted in US Eastern) lands at, combined with a
// game's Date (UTC midnight) — same conversion GamePage.js's
// kickoffMsFromDate and WePickHub.js's kickoffMs independently use to
// decide client-side whether picks are still open. Persisted here (see
// handleSave's own KickoffAt field below) as a plain UTC Timestamp so
// firestore.rules can enforce the same lock server-side without needing
// Intl/timezone math of its own — rules just compare request.time against
// this already-converted value. Reads the actual UTC offset for
// America/New_York on the game's own date via Intl (not hardcoded UTC-5)
// so this stays correct across the EDT/EST switch partway through the
// season instead of drifting an hour on one side of it.
const ET_OFFSET_FALLBACK_MIN = -300; // EST — only used if Intl's parse ever fails
const etOffsetMinutesAt = (ms) => {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "shortOffset" }).formatToParts(new Date(ms));
    const tz = parts.find((p) => p.type === "timeZoneName")?.value || "";
    const m = /GMT([+-]\d+)(?::(\d+))?/.exec(tz);
    if (!m) return ET_OFFSET_FALLBACK_MIN;
    const h = parseInt(m[1], 10);
    const mins = m[2] ? parseInt(m[2], 10) : 0;
    return h * 60 + (h < 0 ? -mins : mins);
  } catch {
    return ET_OFFSET_FALLBACK_MIN;
  }
};
const kickoffMsFromDate = (dateMs, time) => {
  const mins = timeToMinutes(time);
  if (!dateMs || mins == null) return null;
  return dateMs + mins * 60000 - etOffsetMinutesAt(dateMs) * 60000;
};

// Renders the current Key Players selections — one row per player, since
// each one carries an optional note (shown on GamePage.js when that
// player's row is hovered) that needs room for a text field.
function KeyPlayersChips({ playerIds, allPlayers, onRemove, notes, onNoteChange }) {
  if (!playerIds.length) return null;
  const byId = new Map(allPlayers.map((p) => [p.id, p]));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginBottom: "8px" }}>
      {playerIds.map((pid) => {
        const p = byId.get(pid);
        return (
          <div key={pid} style={{ background: "#f5f5f5", border: "2px solid #ddd", borderRadius: "8px", padding: "6px 8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "5px" }}>
              <span style={{ flex: 1, fontSize: "12px", fontWeight: 800, color: "#555" }}>{p ? `${p.First} ${p.Last}` : "Unknown"}</span>
              <button
                type="button"
                onClick={() => onRemove(pid)}
                style={{ background: "none", border: "none", color: "#999", fontWeight: 900, fontSize: "14px", cursor: "pointer", padding: "0 2px", lineHeight: 1 }}
              >
                ×
              </button>
            </div>
            <input
              value={notes[pid] || ""}
              onChange={(e) => onNoteChange(pid, e.target.value)}
              placeholder="Note shown when hovered on the game page (optional)..."
              style={{ ...inputStyle, fontSize: "11px", padding: "5px 8px" }}
            />
          </div>
        );
      })}
    </div>
  );
}

// Key Players are meant to be the future draft picks worth watching in a
// given matchup, not every senior on the roster — restricted to the three
// classes still actively evaluated as prospects (this season's true
// freshmen through juniors), same as the CFB rankings' upcoming-class scope.
const KEY_PLAYER_ELIGIBLE_YEARS = ["2027", "2028", "2029"];

// Search-and-add combobox scoped to one team's roster (School) — used
// twice per game (Away/Home) to pick that side's Key Players. Disabled
// until a school is chosen for that side, since "key players" without a
// team to filter by would just be the entire ~4,000-player database.
function KeyPlayersCombobox({ school, excludeIds, players, onAdd }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const roster = players.filter((p) => p.School === school && KEY_PLAYER_ELIGIBLE_YEARS.includes(p.Eligible));
  const q = query.trim().toLowerCase();
  const excluded = new Set(excludeIds);
  const filtered = (q
    ? roster.filter((p) => `${p.First} ${p.Last}`.toLowerCase().includes(q))
    : roster
  ).filter((p) => !excluded.has(p.id)).slice(0, 8);

  if (!school) {
    return (
      <input disabled placeholder="Select this team first..." style={{ ...inputStyle, opacity: 0.5, cursor: "not-allowed" }} />
    );
  }

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <input
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder="Add a key player..."
        autoComplete="off"
        style={inputStyle}
      />
      {open && filtered.length > 0 && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 50,
          background: "#fff", border: "2px solid #ddd", borderRadius: "6px",
          maxHeight: "220px", overflowY: "auto", boxShadow: "0 4px 14px rgba(0,0,0,0.14)",
        }}>
          {filtered.map((p) => (
            <div
              key={p.id}
              onClick={() => { onAdd(p.id); setQuery(""); setOpen(false); }}
              style={{ padding: "8px 10px", cursor: "pointer" }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#f0f5ff"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
            >
              <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>{p.First} {p.Last}</div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#888" }}>{p.Position || "—"} · {p.Eligible || "—"}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Top 25 Rankings — one doc per week (rankings/{Week}), edited here
// directly below the Schedule editor for whichever week is selected there,
// so the two obviously stay in sync (same week, same screen) rather than
// living in their own separate tab. Week 0 has no doc of its own — every
// lookup sitewide treats it as an alias for Week 1's doc (see
// rankingsWeekKey in src/utils/rankings.js, the same helper this panel
// itself uses), since there's only one poll published before the season
// opens and it covers both. Editing while Week 0 is selected transparently
// reads/writes that same Week 1 doc rather than blocking outright — just
// flags it with a note so it's not surprising the header says "Week 1". ──
function Top25RankingsPanel({ week, schoolNames }) {
  const key = rankingsWeekKey(week);
  const [ranks, setRanks] = useState(() => Array(RANKINGS_LIMIT).fill(""));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    if (!key) { setRanks(Array(RANKINGS_LIMIT).fill("")); setLoading(false); return; }
    let alive = true;
    setLoading(true);
    setSaveMessage("");
    fetchWeekRankMap(key).then((map) => {
      if (!alive) return;
      // fetchWeekRankMap returns { School: Rank } — invert it back into the
      // 25 fixed slots this form edits.
      const next = Array(RANKINGS_LIMIT).fill("");
      Object.entries(map).forEach(([school, rank]) => {
        if (rank >= 1 && rank <= RANKINGS_LIMIT) next[rank - 1] = school;
      });
      setRanks(next);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [key]);

  const handleSave = async () => {
    if (!key) return;
    setSaving(true);
    setSaveMessage("");
    try {
      const Top25 = ranks
        .map((school, i) => (school ? { Rank: i + 1, School: school } : null))
        .filter(Boolean);
      await setDoc(doc(db, "rankings", key), { Top25, updatedAt: serverTimestamp() });
      setSaveMessage("Rankings saved.");
    } catch (e) {
      console.error("Rankings save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  if (!week) return null;

  return (
    <div style={{ marginTop: "18px", border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          🏆 Top 25 — {key}
        </div>
        {key !== week && (
          <span style={{ color: "rgba(255,255,255,0.75)", fontSize: "11px", fontWeight: 700 }}>
            ({week} uses this same poll)
          </span>
        )}
        <button
          onClick={handleSave}
          disabled={saving || loading}
          style={{
            marginLeft: "auto", background: GOLD, color: "#fff", border: "none",
            borderRadius: "6px", padding: "6px 16px", fontWeight: 900, fontSize: "12px",
            textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer",
            opacity: saving ? 0.6 : 1,
          }}
        >
          {saving ? "Saving..." : "Save Rankings"}
        </button>
      </div>
      {loading ? (
        <LoadingSpinner label="Loading" size={22} minHeight="80px" />
      ) : (
        <div style={{ padding: "14px 16px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "8px" }}>
          {ranks.map((school, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <div style={{ flexShrink: 0, width: "26px", textAlign: "right", fontWeight: 900, fontSize: "13px", color: BLUE }}>#{i + 1}</div>
              <SchoolCombobox
                value={school}
                onChange={(v) => setRanks((prev) => { const next = [...prev]; next[i] = v; return next; })}
                options={schoolNames}
              />
            </div>
          ))}
        </div>
      )}
      {saveMessage && (
        <div style={{ padding: "0 16px 14px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
          {saveMessage}
        </div>
      )}
    </div>
  );
}

function CFBScheduleSection() {
  const [cfbTab, setCfbTab] = useState("schedule");
  const [games, setGames] = useState([]);
  const [schoolNames, setSchoolNames] = useState([]);
  const [channelNames, setChannelNames] = useState([]);
  const [allPlayers, setAllPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedWeek, setSelectedWeek] = useState("");
  const [selectedGame, setSelectedGame] = useState(null);
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [gamesSnap, schoolsSnap, playersSnap, channelsSnap] = await Promise.all([
          getDocs(collection(db, "schedule26")),
          getDocs(collection(db, "schools")),
          getDocs(collection(db, "players")),
          getDocs(collection(db, "tvChannels")),
        ]);
        const gameDocs = gamesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setGames(gameDocs);
        setSchoolNames(schoolsSnap.docs.map((d) => d.data().School).filter(Boolean).sort());
        setAllPlayers(playersSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setChannelNames(channelsSnap.docs.map((d) => d.data().Name).filter(Boolean).sort());

        const weeks = Array.from(new Set(gameDocs.map((g) => g.Week).filter(Boolean))).sort((a, b) => weekNumber(a) - weekNumber(b));
        if (weeks.length > 0) setSelectedWeek(weeks[0]);
      } catch (e) {
        console.error("CFB schedule fetch error:", e);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const weekOptions = useMemo(
    () => Array.from(new Set(games.map((g) => g.Week).filter(Boolean))).sort((a, b) => weekNumber(a) - weekNumber(b)),
    [games]
  );

  const gamesForWeek = useMemo(() => {
    return games
      .filter((g) => g.Week === selectedWeek)
      .sort((a, b) => (gameSortMs(a) - gameSortMs(b)) || (a.Home || "").localeCompare(b.Home || ""));
  }, [games, selectedWeek]);

  const selectGame = (g) => {
    setSelectedGame(g);
    setFormState({
      Home: g.Home || "", Away: g.Away || "",
      Date: toDateInputValue(g.Date), Time: g.Time || "", Week: g.Week || selectedWeek, Channel: g.Channel || "",
      Neutral: !!g.Neutral,
      HomeScore: g.HomeScore != null ? String(g.HomeScore) : "",
      AwayScore: g.AwayScore != null ? String(g.AwayScore) : "",
      Featured: !!g.Featured,
      GameOfWeek: !!g.GameOfWeek,
      Final: !!g.Final,
      Notes: g.Notes || "",
      KeyPlayersHome: g.KeyPlayersHome || [],
      KeyPlayersAway: g.KeyPlayersAway || [],
      KeyPlayerNotes: g.KeyPlayerNotes || {},
      PicksForceOpen: !!g.PicksForceOpen,
      RankedDisqualified: !!g.RankedDisqualified,
      CFBDGameId: g.CFBDGameId != null ? String(g.CFBDGameId) : "",
    });
    setSaveMessage("");
  };

  const startNewGame = () => {
    setSelectedGame({ id: null, isNew: true });
    setFormState({ ...BLANK_GAME_FORM, Week: selectedWeek });
    setSaveMessage("");
  };

  const isNew = selectedGame?.isNew === true;

  // "Final" can only be set once both scores are entered — this is the
  // explicit admin action that flips the game (and its public page) from
  // pregame to postgame state, distinct from just having scores typed in.
  const canMarkFinal = formState?.HomeScore?.trim() !== "" && formState?.AwayScore?.trim() !== "";

  const handleSave = async () => {
    if (!formState) return;
    if (!formState.Home.trim() || !formState.Away.trim() || !formState.Week.trim()) {
      setSaveMessage("Failed: Home, Away, and Week are required.");
      return;
    }
    // Date is required too — every game page shows a date/pick-lock date
    // derived from it (see GamePage.js), so a game saved without one would
    // render with a blank masthead date and never unlock for picks.
    if (!formState.Date) {
      setSaveMessage("Failed: Date is required.");
      return;
    }
    if (formState.Final && !canMarkFinal) {
      setSaveMessage("Failed: enter both scores before marking this game Final.");
      return;
    }
    setSaving(true);
    setSaveMessage("");
    try {
      const payload = {
        Home: formState.Home.trim(),
        Away: formState.Away.trim(),
        Week: formState.Week.trim(),
        Neutral: formState.Neutral,
        Featured: formState.Featured,
        GameOfWeek: formState.GameOfWeek,
        PicksForceOpen: formState.PicksForceOpen,
        RankedDisqualified: formState.RankedDisqualified,
        Final: formState.Final && canMarkFinal,
        // Top 25 rank snapshot — only written/refreshed while the game is
        // actually Final, from that week's *current* rankings at save time.
        // GamePage.js (and anywhere else showing this specific game) prefers
        // these frozen fields over a live rankings lookup once set, so the
        // numbers on a finished game's page don't drift if that week's poll
        // gets corrected later. Cleared back off (not just left stale) the
        // moment a game is un-marked Final, so an in-progress/upcoming game
        // always falls back to a live lookup instead of showing a leftover
        // number from whenever it was last marked Final.
        HomeRank: null,
        AwayRank: null,
        Notes: formState.Notes || "",
        KeyPlayersHome: formState.KeyPlayersHome,
        KeyPlayersAway: formState.KeyPlayersAway,
        KeyPlayerNotes: formState.KeyPlayerNotes,
        Slug: gameSlugFor(formState.Away.trim(), formState.Home.trim(), formState.Date),
        updatedAt: serverTimestamp(),
      };
      if (formState.Date) payload.Date = new Date(formState.Date);
      // Same delete-vs-omit distinction as the scores below: a cleared
      // kickoff Time on an existing doc has to be explicitly deleted, or
      // updateDoc() just leaves whatever Time was saved before in place.
      // KickoffAt (the real UTC instant, for firestore.rules to enforce the
      // pick lock server-side — see kickoffMsFromDate's own comment above)
      // tracks Time the same way: set alongside it, cleared alongside it.
      let timeCleared = false;
      if (formState.Time) {
        payload.Time = formState.Time;
        const kickoffMs = kickoffMsFromDate(new Date(formState.Date).getTime(), formState.Time);
        if (kickoffMs != null) payload.KickoffAt = new Date(kickoffMs);
      } else if (!isNew) {
        payload.Time = deleteField();
        payload.KickoffAt = deleteField();
        timeCleared = true;
      }
      // Same delete-vs-omit treatment for the TV channel — clearing it back
      // to "— None —" on an existing game has to explicitly remove the
      // field, or it'd just keep showing the old channel's logo forever.
      let channelCleared = false;
      if (formState.Channel) {
        payload.Channel = formState.Channel;
      } else if (!isNew) {
        payload.Channel = deleteField();
        channelCleared = true;
      }
      // Kickoff and final score are normally filled in automatically by
      // We-Draft Live (server/live/scheduleSync.js). An admin actually
      // changing either here takes ownership of that group ("manual"), which
      // the automation never overwrites — saving a game for some other edit
      // (notes, key players) leaves it automated.
      if (!isNew) {
        const kickoffChanged = (formState.Time || "") !== (selectedGame.Time || "") || (formState.Date || "") !== toDateInputValue(selectedGame.Date);
        const prevScore = (v) => (v != null ? String(v) : "");
        const scoreChanged = formState.HomeScore.trim() !== prevScore(selectedGame.HomeScore)
          || formState.AwayScore.trim() !== prevScore(selectedGame.AwayScore)
          || !!formState.Final !== !!selectedGame.Final;
        if (kickoffChanged) payload.KickoffSource = "manual";
        if (scoreChanged) payload.ScoreSource = "manual";
      }
      // CFBD game link — only written when the admin actually changed it,
      // so ordinary saves leave an auto mapping as auto. A change (including
      // clearing it) is recorded as manual, which scripts/mapCfbdGames.js
      // never overwrites.
      const cfbdIdInput = (formState.CFBDGameId || "").trim();
      const prevCfbdId = selectedGame?.CFBDGameId != null ? String(selectedGame.CFBDGameId) : "";
      let cfbdChanged = false;
      if (cfbdIdInput !== prevCfbdId) {
        if (cfbdIdInput && !/^\d+$/.test(cfbdIdInput)) {
          setSaveMessage("Failed: CFBD Game ID must be a number.");
          setSaving(false);
          return;
        }
        payload.CFBDGameId = cfbdIdInput ? Number(cfbdIdInput) : (isNew ? null : deleteField());
        payload.CFBDMatch = { method: "manual", matchedAt: new Date() };
        cfbdChanged = true;
      }
      // Blank scores are simply omitted on a brand-new doc (Firestore
      // rejects `undefined` outright, and there's nothing to remove yet).
      // On an EXISTING doc, though, omitting the key is not the same as
      // clearing it — updateDoc() only touches fields present in the
      // payload, so a blanked-out score previously saved as e.g. 34 would
      // silently stay 34 forever unless explicitly deleted here.
      let homeScoreCleared = false, awayScoreCleared = false;
      if (formState.HomeScore.trim() !== "") {
        payload.HomeScore = Number(formState.HomeScore);
      } else if (!isNew) {
        payload.HomeScore = deleteField();
        homeScoreCleared = true;
      }
      if (formState.AwayScore.trim() !== "") {
        payload.AwayScore = Number(formState.AwayScore);
      } else if (!isNew) {
        payload.AwayScore = deleteField();
        awayScoreCleared = true;
      }

      // Snapshot this week's ranks onto the game the moment it's saved
      // Final — see the HomeRank/AwayRank comment above.
      if (payload.Final) {
        const weekRanks = await fetchWeekRankMap(payload.Week);
        payload.HomeRank = weekRanks[payload.Home] ?? null;
        payload.AwayRank = weekRanks[payload.Away] ?? null;
      }

      if (isNew) {
        const newRef = await addDoc(collection(db, "schedule26"), payload);
        const newGame = { id: newRef.id, ...payload };
        setGames((prev) => [...prev, newGame]);
        setSelectedGame(newGame);
        setSaveMessage("Game created.");
      } else {
        await updateDoc(doc(db, "schedule26", selectedGame.id), payload);
        setGames((prev) => prev.map((g) => {
          if (g.id !== selectedGame.id) return g;
          // deleteField() sentinels aren't real values — mirror the
          // deletion in local state instead of spreading the sentinel in.
          const merged = { ...g, ...payload };
          if (homeScoreCleared) delete merged.HomeScore;
          if (awayScoreCleared) delete merged.AwayScore;
          if (timeCleared) { delete merged.Time; delete merged.KickoffAt; }
          if (channelCleared) delete merged.Channel;
          if (cfbdChanged && !cfbdIdInput) delete merged.CFBDGameId;
          return merged;
        }));
        // Keep the selected game's CFBD id current so a second save without
        // further edits doesn't read as another change.
        if (cfbdChanged) setSelectedGame((prev) => (prev ? { ...prev, CFBDGameId: cfbdIdInput ? Number(cfbdIdInput) : undefined } : prev));
        setSaveMessage("Saved.");
      }
      if (payload.Week !== selectedWeek) setSelectedWeek(payload.Week);
    } catch (e) {
      console.error("CFB schedule save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedGame || isNew) return;
    if (!window.confirm("Delete this game? This cannot be undone.")) return;
    setRemoving(true);
    setSaveMessage("");
    try {
      await deleteDoc(doc(db, "schedule26", selectedGame.id));
      setGames((prev) => prev.filter((g) => g.id !== selectedGame.id));
      setSelectedGame(null);
      setFormState(null);
    } catch (e) {
      console.error("CFB schedule delete error:", e);
      setSaveMessage("Failed to delete — check console.");
    } finally {
      setRemoving(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading" size={28} minHeight="100px" />;

  return (
    <div>
      {/* Internal tab bar — Rivalries lives here alongside the Schedule
          editor (not as its own top-level sidebar section) since it's
          schedule-adjacent metadata (used to badge/flavor individual game
          pages), authored by the same admin working the schedule. */}
      <div style={{ display: "flex", gap: "8px", marginBottom: "14px" }}>
        {[["schedule", "📅 Schedule"], ["rivalries", "⚔️ Rivalries"]].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setCfbTab(key)}
            style={{
              background: cfbTab === key ? BLUE : "#fff", color: cfbTab === key ? "#fff" : BLUE,
              border: `2px solid ${BLUE}`, borderRadius: "8px", padding: "8px 18px",
              fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.05em", cursor: "pointer",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {cfbTab === "rivalries" ? (
        <RivalriesSection schoolNames={schoolNames} />
      ) : (
      <>
      <div style={{ display: "grid", gridTemplateColumns: "380px 1fr", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            CFB Schedule
          </div>
          <button
            onClick={startNewGame}
            style={{
              marginLeft: "auto", background: GOLD, color: "#fff", border: "none",
              borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
            }}
          >
            + New
          </button>
        </div>
        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee" }}>
          <select value={selectedWeek} onChange={(e) => setSelectedWeek(e.target.value)} style={inputStyle}>
            {weekOptions.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </div>

        {gamesForWeek.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No games in this week.</div>
        ) : (
          <div style={{ maxHeight: "700px", overflowY: "auto" }}>
            {gamesForWeek.map((g) => {
              const isSelected = selectedGame?.id === g.id;
              const played = g.HomeScore != null && g.AwayScore != null;
              // Date-only field is stored as UTC midnight (`new Date("YYYY-MM-DD")`
              // below in handleSave) — formatting it in the viewer's local zone can
              // roll it back a calendar day west of UTC, so pin display to UTC too.
              const dateStr = toMs(g.Date) ? new Date(toMs(g.Date)).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }) : "TBD";
              const timeStr = formatTime12h(g.Time);
              return (
                <div
                  key={g.id}
                  onClick={() => selectGame(g)}
                  style={{
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                    <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE, display: "flex", alignItems: "center", gap: "5px" }}>
                      {g.GameOfWeek && <span title="Game of the Week">🔥</span>}
                      {g.Featured && <span title="Featured">⭐</span>}
                      {g.Away} at {g.Home}
                      {g.RankedDisqualified && (
                        <span style={{ flexShrink: 0, background: "#eee", color: "#999", fontSize: "9px", fontWeight: 900, padding: "1px 6px", borderRadius: "4px", letterSpacing: "0.03em" }}>
                          NOT QUALIFIED
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "#999", flexShrink: 0 }}>{dateStr}{timeStr ? ` · ${timeStr}` : ""}</span>
                  </div>
                  {g.Final && played ? (
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "2px" }}>
                      Final: {g.Home} {g.HomeScore} – {g.AwayScore} {g.Away}
                    </div>
                  ) : played ? (
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#c98a00", marginTop: "2px" }}>
                      Score entered, not yet marked Final
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {isNew ? "New Game" : selectedGame ? "Edit Game" : "Select a Game"}
          </div>
        </div>

        {!selectedGame || !formState ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a game from the list to edit it, or "+ New" to add one to {selectedWeek || "a week"}.
          </div>
        ) : (
          <div style={{ padding: "16px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Away</div>
                <SchoolCombobox value={formState.Away} onChange={(v) => setFormState((p) => ({ ...p, Away: v }))} options={schoolNames} />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Home</div>
                <SchoolCombobox value={formState.Home} onChange={(v) => setFormState((p) => ({ ...p, Home: v }))} options={schoolNames} />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Date</div>
                <input type="date" value={formState.Date} onChange={(e) => setFormState((p) => ({ ...p, Date: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Kickoff Time (optional)</div>
                <input type="time" value={formState.Time} onChange={(e) => setFormState((p) => ({ ...p, Time: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Week</div>
                <input value={formState.Week} onChange={(e) => setFormState((p) => ({ ...p, Week: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                {/* Names come from tvChannels (Misc Branding, MiscBrandingSection)
                    — GamePage.js looks up that channel's dark logo by this
                    same Name to show under the at/vs button. */}
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>TV Channel</div>
                <select value={formState.Channel} onChange={(e) => setFormState((p) => ({ ...p, Channel: e.target.value }))} style={inputStyle}>
                  <option value="">— None —</option>
                  {channelNames.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Away Score</div>
                <input type="number" value={formState.AwayScore} onChange={(e) => setFormState((p) => ({ ...p, AwayScore: e.target.value }))} placeholder="—" style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>Home Score</div>
                <input type="number" value={formState.HomeScore} onChange={(e) => setFormState((p) => ({ ...p, HomeScore: e.target.value }))} placeholder="—" style={inputStyle} />
              </div>
              <div>
                {/* We-Draft Live link — auto-filled by scripts/mapCfbdGames.js;
                    only edit to correct a wrong/missing match. */}
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>
                  CFBD Game ID{selectedGame?.CFBDMatch?.method === "manual" ? " (manual)" : ""}
                </div>
                <input value={formState.CFBDGameId} onChange={(e) => setFormState((p) => ({ ...p, CFBDGameId: e.target.value }))} placeholder="—" inputMode="numeric" style={inputStyle} />
              </div>
            </div>

            <div style={{ display: "flex", gap: "20px", marginBottom: "16px" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                <input type="checkbox" checked={formState.Neutral} onChange={(e) => setFormState((p) => ({ ...p, Neutral: e.target.checked }))} />
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>Neutral site</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                <input type="checkbox" checked={formState.Featured} onChange={(e) => setFormState((p) => ({ ...p, Featured: e.target.checked }))} />
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>⭐ Featured game</span>
              </label>
              {/* A separate, higher tier than Featured (see GamePage.js's
                  ribbon) rather than a replacement — a game can be Featured
                  most weeks and additionally called out as THE game some
                  weeks. */}
              <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                <input type="checkbox" checked={formState.GameOfWeek} onChange={(e) => setFormState((p) => ({ ...p, GameOfWeek: e.target.checked }))} />
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>🔥 Game of the Week</span>
              </label>
              {/* Score picks normally unlock the Monday before the game's
                  own week and lock again once it's Final (see GamePage.js) —
                  this overrides that to open picks early for this game. */}
              <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                <input type="checkbox" checked={formState.PicksForceOpen} onChange={(e) => setFormState((p) => ({ ...p, PicksForceOpen: e.target.checked }))} />
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>🔓 Force picks open</span>
              </label>
              {/* Still fully pickable either way (unranked score/winner
                  picks stay open) — this only excludes the game from
                  We-Pick's ranked "Pick 6" lineup (WePickHub.js). */}
              <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                <input type="checkbox" checked={formState.RankedDisqualified} onChange={(e) => setFormState((p) => ({ ...p, RankedDisqualified: e.target.checked }))} />
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>🚫 Disqualify from Ranked We-Pick</span>
              </label>
            </div>

            {/* Key Players — a search-and-add chip pattern, split into two
                lists (one per side) so each team's picks stay scoped to
                that team's roster. */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "14px" }}>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>
                  Key Players — Away{formState.Away ? ` (${formState.Away})` : ""}
                </div>
                <KeyPlayersChips
                  playerIds={formState.KeyPlayersAway}
                  allPlayers={allPlayers}
                  notes={formState.KeyPlayerNotes}
                  onNoteChange={(pid, note) => setFormState((p) => ({ ...p, KeyPlayerNotes: { ...p.KeyPlayerNotes, [pid]: note } }))}
                  onRemove={(pid) => setFormState((p) => {
                    const KeyPlayerNotes = { ...p.KeyPlayerNotes };
                    delete KeyPlayerNotes[pid];
                    return { ...p, KeyPlayersAway: p.KeyPlayersAway.filter((id) => id !== pid), KeyPlayerNotes };
                  })}
                />
                <KeyPlayersCombobox
                  school={formState.Away}
                  excludeIds={formState.KeyPlayersAway}
                  players={allPlayers}
                  onAdd={(pid) => setFormState((p) => ({ ...p, KeyPlayersAway: [...p.KeyPlayersAway, pid] }))}
                />
              </div>
              <div>
                <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>
                  Key Players — Home{formState.Home ? ` (${formState.Home})` : ""}
                </div>
                <KeyPlayersChips
                  playerIds={formState.KeyPlayersHome}
                  allPlayers={allPlayers}
                  notes={formState.KeyPlayerNotes}
                  onNoteChange={(pid, note) => setFormState((p) => ({ ...p, KeyPlayerNotes: { ...p.KeyPlayerNotes, [pid]: note } }))}
                  onRemove={(pid) => setFormState((p) => {
                    const KeyPlayerNotes = { ...p.KeyPlayerNotes };
                    delete KeyPlayerNotes[pid];
                    return { ...p, KeyPlayersHome: p.KeyPlayersHome.filter((id) => id !== pid), KeyPlayerNotes };
                  })}
                />
                <KeyPlayersCombobox
                  school={formState.Home}
                  excludeIds={formState.KeyPlayersHome}
                  players={allPlayers}
                  onAdd={(pid) => setFormState((p) => ({ ...p, KeyPlayersHome: [...p.KeyPlayersHome, pid] }))}
                />
              </div>
            </div>

            {/* Notes — one field whose purpose (and label) flips once the
                game is marked Final: pregame it's forward-looking preview
                copy, postgame the admin overwrites it with a recap. */}
            <div style={{ marginBottom: "14px" }}>
              <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>
                {formState.Final ? "Review Notes" : "Preview Notes"} (public)
              </div>
              <textarea
                value={formState.Notes}
                onChange={(e) => setFormState((p) => ({ ...p, Notes: e.target.value }))}
                placeholder={formState.Final ? "Recap the game for the public game page..." : "Preview the matchup for the public game page..."}
                style={{ ...inputStyle, minHeight: "110px", resize: "vertical", lineHeight: 1.5, fontWeight: 500 }}
              />
            </div>

            <label
              title={!canMarkFinal ? "Enter both scores before marking Final" : ""}
              style={{
                display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px",
                cursor: canMarkFinal ? "pointer" : "not-allowed", opacity: canMarkFinal ? 1 : 0.5,
              }}
            >
              <input
                type="checkbox"
                checked={formState.Final}
                disabled={!canMarkFinal}
                onChange={(e) => setFormState((p) => ({ ...p, Final: e.target.checked }))}
              />
              <span style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>
                Mark game Final {!canMarkFinal && "(enter both scores first)"}
              </span>
            </label>

            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                width: "100%",
                background: BLUE, color: "#fff", border: "2px solid " + GOLD,
                borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving ? "default" : "pointer",
                opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? "Saving..." : isNew ? "Create Game" : "Save Changes"}
            </button>

            {!isNew && (
              <button
                onClick={handleDelete}
                disabled={removing}
                style={{
                  width: "100%", marginTop: "8px",
                  background: "#fff", color: "#c0392b", border: "2px solid #c0392b",
                  borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                  textTransform: "uppercase", letterSpacing: "0.06em", cursor: removing ? "default" : "pointer",
                  opacity: removing ? 0.6 : 1,
                }}
              >
                {removing ? "Deleting..." : "Delete Game"}
              </button>
            )}

            {saveMessage && (
              <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}
          </div>
        )}
      </div>
    </div>

    <Top25RankingsPanel week={selectedWeek} schoolNames={schoolNames} />
      </>
      )}
    </div>
  );
}

const BLANK_RIVALRY_FORM = { Title: "", TeamA: "", TeamB: "", Logo: "", Description: "" };

// Admin editor for the "rivalries" collection — two designated teams, an
// optional rivalry-specific logo (a trophy graphic, a shared nickname
// badge, etc. — same "paste a URL" convention every other logo field in
// this app uses, no real file upload anywhere in this codebase), and a
// short writeup, so a game page between two rivals can badge/flavor itself
// accordingly. Lives as a tab inside CFB Schedule (see CFBScheduleSection)
// rather than its own top-level sidebar section since it's schedule-
// adjacent metadata authored by the same admin.
function RivalriesSection({ schoolNames }) {
  const [rivalries, setRivalries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    const fetchRivalries = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, "rivalries"));
        setRivalries(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch (e) {
        console.error("Rivalries fetch error:", e);
      } finally {
        setLoading(false);
      }
    };
    fetchRivalries();
  }, []);

  const selectRivalry = (r) => {
    setSelected(r);
    setFormState({ Title: r.Title || "", TeamA: r.TeamA || "", TeamB: r.TeamB || "", Logo: r.Logo || "", Description: r.Description || "" });
    setSaveMessage("");
  };

  const startNew = () => {
    setSelected({ id: null, isNew: true });
    setFormState({ ...BLANK_RIVALRY_FORM });
    setSaveMessage("");
  };

  const isNew = selected?.isNew === true;

  const handleSave = async () => {
    if (!formState) return;
    if (!formState.Title.trim()) {
      setSaveMessage("Failed: give the rivalry a title.");
      return;
    }
    if (!formState.TeamA || !formState.TeamB) {
      setSaveMessage("Failed: choose both teams.");
      return;
    }
    if (formState.TeamA === formState.TeamB) {
      setSaveMessage("Failed: pick two different teams.");
      return;
    }
    setSaving(true);
    setSaveMessage("");
    try {
      const payload = {
        Title: formState.Title.trim(),
        TeamA: formState.TeamA,
        TeamB: formState.TeamB,
        Logo: formState.Logo.trim(),
        Description: formState.Description.trim(),
        updatedAt: serverTimestamp(),
      };
      if (isNew) {
        const ref = await addDoc(collection(db, "rivalries"), payload);
        const newRivalry = { id: ref.id, ...payload };
        setRivalries((prev) => [...prev, newRivalry]);
        setSelected(newRivalry);
      } else {
        await setDoc(doc(db, "rivalries", selected.id), payload, { merge: true });
        setRivalries((prev) => prev.map((r) => (r.id === selected.id ? { ...r, ...payload } : r)));
      }
      setSaveMessage("Saved!");
    } catch (e) {
      console.error("Rivalry save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selected || isNew) return;
    if (!window.confirm("Delete this rivalry? This cannot be undone.")) return;
    setRemoving(true);
    try {
      await deleteDoc(doc(db, "rivalries", selected.id));
      setRivalries((prev) => prev.filter((r) => r.id !== selected.id));
      setSelected(null);
      setFormState(null);
    } catch (e) {
      console.error("Rivalry delete error:", e);
    } finally {
      setRemoving(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading" size={28} minHeight="100px" />;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "380px 1fr", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Rivalries
          </div>
          <button
            onClick={startNew}
            style={{
              marginLeft: "auto", background: GOLD, color: "#fff", border: "none",
              borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
            }}
          >
            + New
          </button>
        </div>
        {rivalries.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No rivalries yet.</div>
        ) : (
          <div style={{ maxHeight: "700px", overflowY: "auto" }}>
            {rivalries.map((r) => {
              const isSelected = selected?.id === r.id;
              return (
                <div
                  key={r.id}
                  onClick={() => selectRivalry(r)}
                  style={{
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                >
                  <div style={{ fontWeight: 900, fontSize: "13px", color: "#222" }}>{r.Title || `${r.TeamA} vs ${r.TeamB}`}</div>
                  <div style={{ fontSize: "11px", fontWeight: 700, color: "#aaa", marginTop: "1px" }}>{r.TeamA} vs {r.TeamB}</div>
                  {r.Description && (
                    <div style={{ fontSize: "11px", color: "#888", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {r.Description}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        {!formState ? (
          <div style={{ padding: "40px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Select a rivalry, or start a new one.
          </div>
        ) : (
          <div style={{ padding: "16px" }}>
            <FieldGroup>
              <FieldRow label="Rivalry Title">
                <input
                  value={formState.Title}
                  onChange={(e) => setFormState((p) => ({ ...p, Title: e.target.value }))}
                  placeholder='e.g. "The Iron Bowl"'
                  style={inputStyle}
                />
              </FieldRow>
              <FieldRow label="Team A">
                <select value={formState.TeamA} onChange={(e) => setFormState((p) => ({ ...p, TeamA: e.target.value }))} style={inputStyle}>
                  <option value="">— Select —</option>
                  {schoolNames.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </FieldRow>
              <FieldRow label="Team B">
                <select value={formState.TeamB} onChange={(e) => setFormState((p) => ({ ...p, TeamB: e.target.value }))} style={inputStyle}>
                  <option value="">— Select —</option>
                  {schoolNames.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </FieldRow>
              <FieldRow label="Rivalry Logo">
                <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                  <div style={{
                    flexShrink: 0, width: "52px", height: "52px", borderRadius: "6px",
                    border: "2px solid #ddd", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
                  }}>
                    {formState.Logo ? (
                      <img src={formState.Logo} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    ) : (
                      <span style={{ fontSize: "8px", color: "#bbb", fontWeight: 700, textAlign: "center" }}>No logo</span>
                    )}
                  </div>
                  <input
                    value={formState.Logo}
                    onChange={(e) => setFormState((p) => ({ ...p, Logo: e.target.value }))}
                    placeholder="https://..."
                    style={{ ...inputStyle, flex: 1 }}
                  />
                </div>
              </FieldRow>
              <FieldRow label="Description">
                <textarea
                  value={formState.Description}
                  onChange={(e) => setFormState((p) => ({ ...p, Description: e.target.value }))}
                  rows={5}
                  placeholder="What makes this one a rivalry — history, trophy, streak, anything worth telling..."
                  style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }}
                />
              </FieldRow>
            </FieldGroup>

            <div style={{ display: "flex", gap: "10px", marginTop: "16px", alignItems: "center" }}>
              {!isNew && (
                <button
                  onClick={handleDelete}
                  disabled={removing}
                  style={{ background: "#fff", color: "#c0392b", border: "2px solid #c0392b", borderRadius: "8px", padding: "9px 16px", fontWeight: 900, fontSize: "12px", cursor: removing ? "default" : "pointer", opacity: removing ? 0.6 : 1 }}
                >
                  {removing ? "Deleting…" : "Delete"}
                </button>
              )}
              <button
                onClick={handleSave}
                disabled={saving}
                style={{ marginLeft: "auto", background: BLUE, color: "#fff", border: `2px solid ${GOLD}`, borderRadius: "8px", padding: "9px 20px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em", cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1 }}
              >
                {saving ? "Saving…" : isNew ? "Create Rivalry" : "Save Changes"}
              </button>
            </div>
            {saveMessage && (
              <div style={{ marginTop: "10px", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// Same 11 conferences Navbar.js's CFB dropdown groups schools into — kept
// as its own constant here (rather than imported) since every other small
// shared list in this codebase (BLUE/GOLD, TREND_STYLE, etc.) is duplicated
// per-file the same way instead of factored out.
const CFB_CONFERENCES = [
  "ACC", "Big 10", "Big 12", "SEC", "Pac 12", "Independent",
  "AAC", "CUSA", "MAC", "Mountain West", "Sun Belt",
];

// ── Branding — logos & colors for CFB (schools) and NFL (nfl) teams. This
// is both the lookup point for pulling brand assets to build graphics
// (banners, social cards, etc.) and the place to fix them — edits write
// straight to the same schools/{School} and nfl/{Abbreviation} docs every
// public team page, player card, and draft graphic already reads from. ──
const LEAGUE_CONFIG = {
  cfb: {
    label: "CFB",
    collectionName: "schools",
    nameField: "School",
    subLabelField: "Mascot",
    groupField: "Conference",
    // The school's own short-form abbreviation (e.g. "Bama") —
    // GameMarginSidebars.js's scoreboard bug reads this.
    shortField: "Short",
    shortLabel: "Short Name",
    conferenceOptions: CFB_CONFERENCES,
    // Which NFL team this school is associated with (MarginAds.js matches
    // ads.Team against it) — an NFL team has no analogous "parent" team, so
    // this only applies to the CFB side.
    hasNflAssociation: true,
    searchPlaceholder: "Search school, mascot, or conference...",
  },
  nfl: {
    label: "NFL",
    collectionName: "nfl",
    nameField: "Team",
    subLabelField: "City",
    groupField: "Conference",
    shortField: "Abbreviation",
    shortLabel: "Abbreviation",
    conferenceOptions: ["AFC", "NFC"],
    hasNflAssociation: false,
    searchPlaceholder: "Search team, city, or conference...",
  },
};

// Classic CSS checkerboard trick — lets a transparent-background logo PNG
// be told apart from "no logo set" instead of both rendering as blank white.
const CHECKER_BG = {
  backgroundColor: "#fff",
  backgroundImage:
    "linear-gradient(45deg, #eee 25%, transparent 25%), linear-gradient(-45deg, #eee 25%, transparent 25%), " +
    "linear-gradient(45deg, transparent 75%, #eee 75%), linear-gradient(-45deg, transparent 75%, #eee 75%)",
  backgroundSize: "12px 12px",
  backgroundPosition: "0 0, 0 6px, 6px -6px, -6px 0px",
};

// `status` drives both the label and color: "idle" | "copying" | "copied" | "failed".
function CopyButton({ onClick, disabled, status, idleLabel }) {
  const isBusy = status === "copying";
  const isSuccess = status === "copied";
  const isError = status === "failed";
  const label = isBusy ? "Copying…" : isSuccess ? "Copied ✓" : isError ? "Failed" : (idleLabel || "Copy");
  const accent = isSuccess ? "#2e7d32" : isError ? "#c0392b" : null;
  return (
    <button
      onClick={onClick}
      disabled={disabled || isBusy}
      style={{
        flexShrink: 0, padding: "8px 12px", fontWeight: 900, fontSize: "11px",
        textTransform: "uppercase", letterSpacing: "0.04em", cursor: (disabled || isBusy) ? "default" : "pointer",
        border: "2px solid " + (accent || "#ddd"), borderRadius: "6px",
        background: accent || "#fff", color: accent ? "#fff" : "#666",
        opacity: disabled ? 0.5 : 1, whiteSpace: "nowrap", minWidth: "88px",
      }}
    >
      {label}
    </button>
  );
}

function LogoUrlField({ label, value, onChange, onCopy, copyStatus }) {
  return (
    <FieldRow label={label}>
      <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
        <div style={{
          flexShrink: 0, width: "52px", height: "52px", borderRadius: "6px",
          border: "2px solid #ddd", display: "flex", alignItems: "center", justifyContent: "center",
          overflow: "hidden", ...CHECKER_BG,
        }}>
          {value ? (
            <img
              src={value} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }}
              onError={(e) => { e.currentTarget.style.display = "none"; }}
            />
          ) : (
            <span style={{ fontSize: "8px", color: "#bbb", fontWeight: 700, textAlign: "center" }}>No logo</span>
          )}
        </div>
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://..."
          style={{ ...inputStyle, flex: 1 }}
        />
        <CopyButton onClick={onCopy} disabled={!value} status={copyStatus} idleLabel="Copy Image" />
      </div>
      {copyStatus === "failed" && (
        <div style={{ fontSize: "10px", fontWeight: 700, color: "#c0392b", marginTop: "5px" }}>
          Couldn't copy the image directly (often a cross-origin restriction from the image host) —
          right-click the preview thumbnail above and choose "Copy image" instead.
        </div>
      )}
    </FieldRow>
  );
}

function ColorHexField({ label, value, onChange, onCopy, copied }) {
  const pickerValue = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000";
  return (
    <FieldRow label={label}>
      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
        <input
          type="color"
          value={pickerValue}
          onChange={(e) => onChange(e.target.value)}
          title="Pick a color"
          style={{ width: "40px", height: "36px", flexShrink: 0, border: "2px solid #ddd", borderRadius: "6px", padding: "2px", cursor: "pointer", background: "#fff" }}
        />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="#000000"
          style={{ ...inputStyle, flex: 1 }}
        />
        <CopyButton onClick={onCopy} disabled={!value} status={copied ? "copied" : "idle"} idleLabel="Copy" />
      </div>
    </FieldRow>
  );
}

// "Teams" (the existing CFB/NFL logo/color editor) and "Misc" (TV channel
// logos, formerly its own top-level "Misc Branding" sidebar section — moved
// here since it's just another flavor of branding asset, not a separate
// concern) as sibling tabs under one Branding section.
const BRANDING_TABS = [
  { key: "teams", label: "Teams" },
  { key: "misc", label: "Misc" },
  { key: "trivia", label: "Trivia" },
  { key: "proday", label: "Pro Day" },
];

// "High School" sits alongside CFB/NFL in the same league toggle, but isn't
// backed by LEAGUE_CONFIG/TeamBrandingPane — its field shape genuinely
// differs (City/State/Mascot instead of a conference+colors+wordmark set,
// no NFL association, no FCS flag), so it gets its own pane. It reads/
// writes the same `highSchools` collection RecruitsSection/PlayerDataSection/
// HistoricalSection already lazily seed with {Name, State} — this is just
// the place to fill in the rest (City, Mascot, logos) or add one by hand.
// WFL / WCAA: the Football Sim's fictional universe — one team for every NFL team / FBS school, starting from the
// real team's colors (AdminUniverseTeams.jsx, config/universeWfl + config/universeWcaa).
const BRANDING_LEAGUE_TABS = [
  ...Object.entries(LEAGUE_CONFIG).map(([key, cfg]) => ({ key, label: cfg.label })),
  { key: "highschool", label: "High School" },
  { key: "wfl", label: "WFL" },
  { key: "wcaa", label: "WCAA" },
];

function BrandingSection() {
  const [brandingTab, setBrandingTab] = useState("teams");
  const [league, setLeague] = useState("cfb");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div style={{ display: "flex", gap: "8px" }}>
        {BRANDING_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setBrandingTab(t.key)}
            style={{
              padding: "9px 22px", fontWeight: 900, fontSize: "13px",
              textTransform: "uppercase", letterSpacing: "0.06em",
              border: "2px solid " + GOLD, borderRadius: "8px", cursor: "pointer",
              background: brandingTab === t.key ? GOLD : "#fff",
              color: brandingTab === t.key ? "#fff" : GOLD,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {brandingTab === "teams" && (
        <>
          <div style={{ display: "flex", gap: "8px" }}>
            {BRANDING_LEAGUE_TABS.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setLeague(key)}
                style={{
                  padding: "9px 22px", fontWeight: 900, fontSize: "13px",
                  textTransform: "uppercase", letterSpacing: "0.06em",
                  border: "2px solid " + BLUE, borderRadius: "8px", cursor: "pointer",
                  background: league === key ? BLUE : "#fff",
                  color: league === key ? "#fff" : BLUE,
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {/* key={league} forces a clean remount on toggle rather than trying to
              reuse fetch/selection state across different collections. */}
          {league === "wfl" || league === "wcaa" ? (
            <AdminUniverseTeams key={league} league={league} />
          ) : league === "highschool" ? (
            <HighSchoolBrandingPane key="highschool" />
          ) : (
            <TeamBrandingPane key={league} league={league} />
          )}
        </>
      )}

      {brandingTab === "misc" && <MiscBrandingSection />}
      {brandingTab === "trivia" && <TriviaBrandingPane />}
      {brandingTab === "proday" && <AdminProDayIcons />}
    </div>
  );
}

// ── Branding > Trivia ── team trivia (teamTrivia, one doc per fact:
// { teamId, school, text }) — rotated into We-Draft Live's halftime /
// quarter break cards and timeouts for that team's games (the ingester
// picks it up per game: server/live/breaks.js). Teams come from the
// normalized `schools` list and are keyed by CFBD team id, the same id the
// live system uses; picking a team lists its trivia.
function TriviaBrandingPane() {
  const [schools, setSchools] = useState(null);
  const [teamId, setTeamId] = useState("");
  const [filter, setFilter] = useState("");
  const [items, setItems] = useState(null);
  const [counts, setCounts] = useState({});
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    Promise.all([
      getDocs(collection(db, "schools")),
      getDocs(collection(db, "teamTrivia")),
    ]).then(([sc, tr]) => {
      if (!alive) return;
      setSchools(sc.docs.map((d) => d.data()).filter((x) => x.School && x.CFBDTeamId != null)
        .map((x) => ({ id: Number(x.CFBDTeamId), school: x.School, logo: x.Logo1 || "" }))
        .sort((a, b) => a.school.localeCompare(b.school)));
      const c = {};
      tr.docs.forEach((d) => { const t = d.data().teamId; c[t] = (c[t] || 0) + 1; });
      setCounts(c);
    }).catch((e) => { console.error("Trivia load error:", e); if (alive) setSchools([]); });
    return () => { alive = false; };
  }, []);

  const load = async (id) => {
    setItems(null);
    if (id === "") return;
    try {
      const snap = await getDocs(query(collection(db, "teamTrivia"), where("teamId", "==", Number(id))));
      const toMs = (t) => (t?.toMillis ? t.toMillis() : 0);
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)));
    } catch (e) {
      console.error("Trivia fetch error:", e);
      setItems([]);
    }
  };
  useEffect(() => { load(teamId); }, [teamId]); // eslint-disable-line react-hooks/exhaustive-deps

  const team = schools?.find((x) => String(x.id) === String(teamId));
  const shown = (schools || []).filter((x) => !filter || x.school.toLowerCase().includes(filter.toLowerCase()));

  const add = async () => {
    const t = text.trim();
    if (!team || !t) return;
    setBusy(true); setErr("");
    try {
      await addDoc(collection(db, "teamTrivia"), { teamId: team.id, school: team.school, text: t, createdAt: serverTimestamp() });
      setText("");
      setCounts((c) => ({ ...c, [team.id]: (c[team.id] || 0) + 1 }));
      await load(team.id);
    } catch (e) {
      console.error("Trivia save error:", e);
      setErr("Couldn't save — try again.");
    }
    setBusy(false);
  };
  const remove = async (item) => {
    if (!window.confirm("Delete this trivia?")) return;
    try {
      await deleteDoc(doc(db, "teamTrivia", item.id));
      setItems((list) => list.filter((x) => x.id !== item.id));
      setCounts((c) => ({ ...c, [item.teamId]: Math.max(0, (c[item.teamId] || 1) - 1) }));
    } catch (e) {
      console.error("Trivia delete error:", e);
    }
  };

  const box = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "16px" };
  const label = { fontSize: "11px", fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#666", marginBottom: "6px" };
  if (!schools) return <LoadingSpinner />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px", maxWidth: "820px" }}>
      <div style={box}>
        <div style={label}>Team</div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter teams…"
            style={{ padding: "8px 10px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "14px", width: "180px" }} />
          <select value={teamId} onChange={(e) => setTeamId(e.target.value)}
            style={{ padding: "8px 10px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "14px", minWidth: "260px" }}>
            <option value="">Select a team…</option>
            {shown.map((x) => <option key={x.id} value={x.id}>{x.school}{counts[x.id] ? ` (${counts[x.id]})` : ""}</option>)}
          </select>
          {team?.logo && <img src={team.logo} alt="" style={{ width: "32px", height: "32px", objectFit: "contain" }} />}
        </div>
      </div>

      {team && (
        <div style={box}>
          <div style={label}>Add trivia for {team.school}</div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={400}
            placeholder={`e.g. ${team.school} has ...`}
            style={{ width: "100%", padding: "10px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "14px", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box" }} />
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "8px" }}>
            <button onClick={add} disabled={busy || !text.trim()}
              style={{ padding: "9px 20px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.06em", border: "none", borderRadius: "8px",
                cursor: busy || !text.trim() ? "default" : "pointer", background: busy || !text.trim() ? "#9ca3af" : BLUE, color: "#fff" }}>
              {busy ? "Saving…" : "Add trivia"}
            </button>
            <span style={{ fontSize: "12px", color: "#888" }}>{text.length}/400</span>
            {err && <span style={{ fontSize: "12px", color: "#b91c1c" }}>{err}</span>}
          </div>
        </div>
      )}

      {team && (
        <div style={box}>
          <div style={label}>{team.school} trivia{items ? ` · ${items.length}` : ""}</div>
          {!items ? <LoadingSpinner /> : !items.length ? (
            <div style={{ fontSize: "14px", color: "#888" }}>No trivia for {team.school} yet.</div>
          ) : items.map((item) => (
            <div key={item.id} style={{ display: "flex", gap: "12px", alignItems: "flex-start", padding: "10px 0", borderTop: "1px solid #f0f0f0" }}>
              <div style={{ flex: 1, fontSize: "14px", lineHeight: 1.45, color: "#222", whiteSpace: "pre-wrap" }}>{item.text}</div>
              <button onClick={() => remove(item)}
                style={{ padding: "5px 10px", fontSize: "12px", fontWeight: 800, border: "1px solid #fca5a5", background: "#fff", color: "#b91c1c", borderRadius: "6px", cursor: "pointer" }}>
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TeamBrandingPane({ league }) {
  const cfg = LEAGUE_CONFIG[league];
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [copiedField, setCopiedField] = useState("");
  const [logoCopyStatus, setLogoCopyStatus] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [nflTeamOptions, setNflTeamOptions] = useState([]);

  useEffect(() => {
    const fetchTeams = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, cfg.collectionName));
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        data.sort((a, b) => (a[cfg.nameField] || "").localeCompare(b[cfg.nameField] || ""));
        setTeams(data);
      } catch (e) {
        console.error("Admin branding fetch error (" + league + "):", e);
        setTeams([]);
      } finally {
        setLoading(false);
      }
    };
    fetchTeams();
  }, [league, cfg.collectionName, cfg.nameField]);

  // NFL team options for the CFB side's "NFL Team" association dropdown —
  // skipped entirely on the NFL pane, which has no such field.
  useEffect(() => {
    if (!cfg.hasNflAssociation) { setNflTeamOptions([]); return; }
    const fetchNflTeams = async () => {
      try {
        const snap = await getDocs(collection(db, "nfl"));
        const opts = snap.docs
          .map((d) => ({ id: d.id, label: `${d.data().City || ""} ${d.data().Team || d.id}`.trim() + ` (${d.data().Abbreviation || d.id})` }))
          .sort((a, b) => a.label.localeCompare(b.label));
        setNflTeamOptions(opts);
      } catch (e) {
        console.error("Admin branding NFL-options fetch error:", e);
        setNflTeamOptions([]);
      }
    };
    fetchNflTeams();
  }, [cfg.hasNflAssociation]);

  const groupOptions = useMemo(() => {
    const set = [...new Set(teams.map((t) => t[cfg.groupField]).filter(Boolean))];
    return set.sort();
  }, [teams, cfg.groupField]);

  const filtered = useMemo(() => {
    return teams.filter((t) => {
      if (selectedGroups.length > 0 && !selectedGroups.includes(t[cfg.groupField])) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matches =
          (t[cfg.nameField] || "").toLowerCase().includes(q) ||
          (t[cfg.subLabelField] || "").toLowerCase().includes(q) ||
          (t[cfg.groupField] || "").toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [teams, selectedGroups, searchQuery, cfg]);

  const selectTeam = (t) => {
    setSelectedTeam(t);
    setFormState({
      [cfg.subLabelField]: t[cfg.subLabelField] || "",
      [cfg.groupField]: t[cfg.groupField] || "",
      [cfg.shortField]: t[cfg.shortField] || "",
      ...(cfg.hasNflAssociation ? { NFL: t.NFL || "" } : {}),
      ...(league === "cfb" ? { Division: t.Division || (t.FCS ? "FCS" : "FBS") } : {}),
      Logo1: t.Logo1 || "",
      Logo2: t.Logo2 || "",
      Wordmark: t.Wordmark || "",
      WordmarkDark: t.WordmarkDark || "",
      LogoDark: t.LogoDark || "",
      LogoBlack: t.LogoBlack || "",
      ...(league === "nfl" ? { LogoAlt: t.LogoAlt || "" } : {}),
      Color1: t.Color1 || BLUE,
      Color2: t.Color2 || GOLD,
    });
    setSaveMessage("");
    setCopiedField("");
    setLogoCopyStatus({});
    setConfirmDelete(false);
  };

  // ── Add a brand-new team (school or NFL club) — same form as editing, plus
  // a name/mascot pair up top that only ever applies here: an existing
  // team's name is treated as immutable everywhere else in this pane since
  // players, games, and ads all reference it by that exact string, and
  // silently renaming it would orphan every reference. ──
  const startNewTeam = () => {
    setSelectedTeam({ id: null, isNew: true });
    setFormState({
      [cfg.nameField]: "",
      [cfg.subLabelField]: "",
      [cfg.groupField]: "",
      [cfg.shortField]: "",
      ...(cfg.hasNflAssociation ? { NFL: "" } : {}),
      ...(league === "cfb" ? { Division: "FBS" } : {}),
      Logo1: "",
      Logo2: "",
      Wordmark: "",
      WordmarkDark: "",
      LogoDark: "",
      LogoBlack: "",
      ...(league === "nfl" ? { LogoAlt: "" } : {}),
      Color1: BLUE,
      Color2: GOLD,
    });
    setSaveMessage("");
    setCopiedField("");
    setLogoCopyStatus({});
    setConfirmDelete(false);
  };

  const isNewTeam = selectedTeam?.isNew === true;

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const handleCopy = async (field, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField((f) => (f === field ? "" : f)), 1500);
    } catch (e) {
      console.error("Clipboard copy failed:", e);
    }
  };

  // ── Copies the actual logo pixels (not the URL) so it can be pasted
  // straight into a graphics tool. navigator.clipboard.write() is called
  // synchronously (with a pending Promise<Blob> as the value) rather than
  // after an awaited fetch, since some browsers only honor clipboard writes
  // that happen within the original click's user-activation window. ──
  const handleCopyImage = (field, url) => {
    if (!url) return;
    setLogoCopyStatus((prev) => ({ ...prev, [field]: "copying" }));
    let clipboardPromise;
    try {
      clipboardPromise = navigator.clipboard.write([
        new window.ClipboardItem({ "image/png": loadImageAsPngBlob(url) }),
      ]);
    } catch (e) {
      clipboardPromise = Promise.reject(e);
    }
    clipboardPromise
      .then(() => setLogoCopyStatus((prev) => ({ ...prev, [field]: "copied" })))
      .catch((e) => {
        console.error("Copy image to clipboard failed:", e);
        setLogoCopyStatus((prev) => ({ ...prev, [field]: "failed" }));
      })
      .finally(() => {
        setTimeout(() => {
          setLogoCopyStatus((prev) => (prev[field] === "copying" ? prev : { ...prev, [field]: "idle" }));
        }, 2400);
      });
  };

  const handleSave = async () => {
    if (!selectedTeam || !formState) return;
    if (isNewTeam && !formState[cfg.nameField]?.trim()) {
      setSaveMessage(`Failed: ${cfg.nameField} name is required.`);
      return;
    }
    setSaving(true);
    setSaveMessage("");
    try {
      const payload = {
        // The name itself only ever gets set here at creation — see
        // startNewTeam's own comment for why an existing team's name is
        // treated as immutable in this pane. subLabelField (Mascot for
        // CFB, City for NFL) isn't load-bearing the same way anything else
        // references it by, so unlike the name it stays editable anytime.
        ...(isNewTeam ? { [cfg.nameField]: formState[cfg.nameField].trim() } : {}),
        [cfg.subLabelField]: (formState[cfg.subLabelField] || "").trim(),
        [cfg.groupField]: formState[cfg.groupField].trim(),
        [cfg.shortField]: formState[cfg.shortField].trim(),
        ...(cfg.hasNflAssociation ? { NFL: formState.NFL.trim() } : {}),
        // Division (FBS / FCS / D2 / D3 / NAIA — filled from CFBD's team
        // classification); FCS stays the "not FBS" flag every page reads
        // (TeamPage.js's stripped-down layout, the FBS-only lists).
        ...(league === "cfb" ? { Division: formState.Division, FCS: formState.Division !== "FBS" } : {}),
        Logo1: formState.Logo1.trim(),
        Logo2: formState.Logo2.trim(),
        Wordmark: formState.Wordmark.trim(),
        WordmarkDark: formState.WordmarkDark.trim(),
        LogoDark: formState.LogoDark.trim(),
        LogoBlack: formState.LogoBlack.trim(),
        // NFL only: the alternate logo the graphics draw in the background (the First Pick graphic).
        ...(league === "nfl" ? { LogoAlt: (formState.LogoAlt || "").trim() } : {}),
        Color1: formState.Color1.trim(),
        Color2: formState.Color2.trim(),
        updatedAt: serverTimestamp(),
      };
      if (isNewTeam) {
        const ref = await addDoc(collection(db, cfg.collectionName), payload);
        const newTeam = { id: ref.id, ...payload };
        setTeams((prev) => [...prev, newTeam].sort((a, b) => (a[cfg.nameField] || "").localeCompare(b[cfg.nameField] || "")));
        setSelectedTeam(newTeam);
        setSaveMessage("Team created.");
      } else {
        await updateDoc(doc(db, cfg.collectionName, selectedTeam.id), payload);
        setTeams((prev) => prev.map((t) => (t.id === selectedTeam.id ? { ...t, ...payload } : t)));
        setSelectedTeam((prev) => (prev ? { ...prev, ...payload } : prev));
        setSaveMessage("Saved.");
      }
    } catch (e) {
      console.error("Admin branding save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  // ── Same two-step in-panel confirmation as the Player delete (clicking
  // "Delete Team" only reveals the warning; the actual deleteDoc only runs
  // from "Yes, Delete Permanently") rather than a native window.confirm() —
  // deleting a team is higher blast-radius than the video/game/trend deletes
  // that do use window.confirm() elsewhere, since players, schedule games,
  // and ads all reference a team by name/abbreviation and aren't cleaned up
  // here (see the warning copy below). ──
  const handleDeleteTeam = async () => {
    if (!selectedTeam || isNewTeam) return;
    setRemoving(true);
    setSaveMessage("");
    try {
      await deleteDoc(doc(db, cfg.collectionName, selectedTeam.id));
      setTeams((prev) => prev.filter((t) => t.id !== selectedTeam.id));
      setSelectedTeam(null);
      setFormState(null);
      setConfirmDelete(false);
    } catch (e) {
      console.error("Admin branding delete error:", e);
      setSaveMessage("Failed to delete — check console.");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 420px", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {cfg.label} Teams
          </div>
          <button
            onClick={startNewTeam}
            style={{
              marginLeft: "auto", background: GOLD, color: "#fff", border: "none",
              borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
            }}
          >
            + New Team
          </button>
        </div>

        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee", display: "flex", flexDirection: "column", gap: "10px" }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={cfg.searchPlaceholder}
            style={{ width: "100%", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 12px", fontWeight: 700, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
          />
          <DropdownChecklist title="Conference" options={groupOptions} selected={selectedGroups} setSelected={setSelectedGroups} />
        </div>

        {loading ? (
          <LoadingSpinner label="Loading" size={28} minHeight="100px" />
        ) : filtered.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No teams match.</div>
        ) : (
          <div style={{ maxHeight: "640px", overflowY: "auto" }}>
            <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
              {filtered.length} team{filtered.length !== 1 ? "s" : ""}
            </div>
            {filtered.map((t) => {
              const isSelected = selectedTeam?.id === t.id;
              const c1 = t.Color1 || "#ccc";
              const c2 = t.Color2 || "#eee";
              return (
                <div
                  key={t.id}
                  onClick={() => selectTeam(t)}
                  style={{
                    display: "flex", alignItems: "center", gap: "12px",
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <div style={{
                    flexShrink: 0, width: "40px", height: "40px", borderRadius: "8px",
                    background: c1, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
                  }}>
                    {(t.LogoDark || t.Logo1) ? (
                      <img src={t.LogoDark || t.Logo1} alt="" style={{ width: "80%", height: "80%", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    ) : (
                      <span style={{ color: "#fff", fontWeight: 900, fontSize: "14px" }}>{(t[cfg.nameField] || "?").charAt(0)}</span>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {t[cfg.nameField] || "Untitled"}
                      </div>
                      {(t.FCS || (t.Division && t.Division !== "FBS")) && (
                        <span style={{ flexShrink: 0, background: "#eee", color: "#666", fontSize: "9px", fontWeight: 900, padding: "1px 6px", borderRadius: "4px", letterSpacing: "0.04em" }}>
                          {t.Division || "FCS"}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {[t[cfg.subLabelField], t[cfg.groupField]].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                    <div title={"Color 1: " + c1} style={{ width: "16px", height: "16px", borderRadius: "50%", background: c1, border: "1px solid rgba(0,0,0,0.15)" }} />
                    <div title={"Color 2: " + c2} style={{ width: "16px", height: "16px", borderRadius: "50%", background: c2, border: "1px solid rgba(0,0,0,0.15)" }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {isNewTeam ? (formState?.[cfg.nameField] || `New ${cfg.label} Team`) : (selectedTeam ? (selectedTeam[cfg.nameField] || "Edit Team") : "Select a Team")}
          </div>
        </div>

        {!selectedTeam || !formState ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a team from the list to view and edit its logos and colors, or "+ New Team" to add one.
          </div>
        ) : (
          <div style={{ padding: "16px", maxHeight: "760px", overflowY: "auto" }}>
            {/* The name field only ever shows at creation (see handleSave's
                own comment for why an existing team's name is immutable
                here), but subLabelField — Mascot for CFB, City for NFL —
                stays editable anytime, not just when the team is first
                created. */}
            <FieldGroup>
              {isNewTeam && (
                <FieldRow label={`${cfg.nameField} Name`}>
                  <input
                    value={formState[cfg.nameField]}
                    onChange={(e) => handleFieldChange(cfg.nameField, e.target.value)}
                    placeholder={cfg.nameField}
                    style={inputStyle}
                  />
                </FieldRow>
              )}
              <FieldRow label={cfg.subLabelField}>
                <input
                  value={formState[cfg.subLabelField]}
                  onChange={(e) => handleFieldChange(cfg.subLabelField, e.target.value)}
                  placeholder={cfg.subLabelField}
                  style={inputStyle}
                />
              </FieldRow>
            </FieldGroup>
            <div style={{ marginBottom: "18px" }}>
              <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "8px" }}>
                Graphic Preview
              </div>
              <div style={{ borderRadius: "10px", overflow: "hidden", border: "2px solid #eee" }}>
                <div style={{
                  background: /^#[0-9a-fA-F]{3,8}$/.test(formState.Color1) ? formState.Color1 : BLUE,
                  padding: "24px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px",
                }}>
                  <div style={{
                    width: "64px", height: "64px", borderRadius: "50%", background: "#fff",
                    display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
                  }}>
                    {formState.Logo1 ? (
                      <img src={formState.Logo1} alt="" style={{ width: "80%", height: "80%", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    ) : (
                      <span style={{ color: "#ccc", fontWeight: 900, fontSize: "20px" }}>?</span>
                    )}
                  </div>
                  <div style={{ color: "#fff", fontWeight: 900, fontSize: "14px", textTransform: "uppercase", letterSpacing: "0.06em", textAlign: "center" }}>
                    {isNewTeam ? (formState[cfg.nameField] || "New Team") : selectedTeam[cfg.nameField]}
                  </div>
                </div>
                <div style={{ height: "6px", background: /^#[0-9a-fA-F]{3,8}$/.test(formState.Color2) ? formState.Color2 : GOLD }} />
              </div>
            </div>

            <FieldGroup>
              <FieldRow label="Conference">
                <select
                  value={formState[cfg.groupField]}
                  onChange={(e) => handleFieldChange(cfg.groupField, e.target.value)}
                  style={inputStyle}
                >
                  <option value="">— Select —</option>
                  {cfg.conferenceOptions.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </FieldRow>
              <FieldRow label={cfg.shortLabel}>
                <input
                  value={formState[cfg.shortField]}
                  onChange={(e) => handleFieldChange(cfg.shortField, e.target.value)}
                  placeholder={cfg.shortLabel}
                  style={inputStyle}
                />
              </FieldRow>
              {cfg.hasNflAssociation && (
                <FieldRow label="NFL Team">
                  <select
                    value={formState.NFL}
                    onChange={(e) => handleFieldChange("NFL", e.target.value)}
                    style={inputStyle}
                  >
                    <option value="">— None —</option>
                    {nflTeamOptions.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </FieldRow>
              )}
              {league === "cfb" && (
                <FieldRow label="Division">
                  <select
                    value={formState.Division || "FBS"}
                    onChange={(e) => handleFieldChange("Division", e.target.value)}
                    style={inputStyle}
                  >
                    {[["FBS", "FBS"], ["FCS", "FCS"], ["D2", "Division II"], ["D3", "Division III"], ["NAIA", "NAIA"], ["JUCO", "JUCO"]].map(([v, label]) => (
                      <option key={v} value={v}>{label}</option>
                    ))}
                  </select>
                </FieldRow>
              )}
              <LogoUrlField
                label="Logo 1 (Primary)"
                value={formState.Logo1}
                onChange={(v) => handleFieldChange("Logo1", v)}
                onCopy={() => handleCopyImage("Logo1", formState.Logo1)}
                copyStatus={logoCopyStatus.Logo1 || "idle"}
              />
              <LogoUrlField
                label="Logo 2 (Secondary / Alt)"
                value={formState.Logo2}
                onChange={(v) => handleFieldChange("Logo2", v)}
                onCopy={() => handleCopyImage("Logo2", formState.Logo2)}
                copyStatus={logoCopyStatus.Logo2 || "idle"}
              />
              <LogoUrlField
                label="Wordmark"
                value={formState.Wordmark}
                onChange={(v) => handleFieldChange("Wordmark", v)}
                onCopy={() => handleCopyImage("Wordmark", formState.Wordmark)}
                copyStatus={logoCopyStatus.Wordmark || "idle"}
              />
              <LogoUrlField
                label="Wordmark (Dark)"
                value={formState.WordmarkDark}
                onChange={(v) => handleFieldChange("WordmarkDark", v)}
                onCopy={() => handleCopyImage("WordmarkDark", formState.WordmarkDark)}
                copyStatus={logoCopyStatus.WordmarkDark || "idle"}
              />
              <LogoUrlField
                label="Logo (Dark)"
                value={formState.LogoDark}
                onChange={(v) => handleFieldChange("LogoDark", v)}
                onCopy={() => handleCopyImage("LogoDark", formState.LogoDark)}
                copyStatus={logoCopyStatus.LogoDark || "idle"}
              />
              <LogoUrlField
                label="Logo (Black)"
                value={formState.LogoBlack}
                onChange={(v) => handleFieldChange("LogoBlack", v)}
                onCopy={() => handleCopyImage("LogoBlack", formState.LogoBlack)}
                copyStatus={logoCopyStatus.LogoBlack || "idle"}
              />
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "-8px" }}>
                Optional — several spots on the site (PlayerProfile.js's left margin, GamePage.js, WePickHub.js) use this team's dark logo by default and switch to this black version once set.
              </div>
              {league === "nfl" && (
                <>
                  <LogoUrlField
                    label="Alternate Logo (Graphics)"
                    value={formState.LogoAlt || ""}
                    onChange={(v) => handleFieldChange("LogoAlt", v)}
                    onCopy={() => handleCopyImage("LogoAlt", formState.LogoAlt || "")}
                    copyStatus={logoCopyStatus.LogoAlt || "idle"}
                  />
                  <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "-8px" }}>
                    Optional — the logo drawn big in the background of graphics (the First Pick graphic on team mock pages). Falls back to the dark logo.
                  </div>
                </>
              )}
              <ColorHexField
                label="Color 1 (Primary)"
                value={formState.Color1}
                onChange={(v) => handleFieldChange("Color1", v)}
                onCopy={() => handleCopy("Color1", formState.Color1)}
                copied={copiedField === "Color1"}
              />
              <ColorHexField
                label="Color 2 (Secondary)"
                value={formState.Color2}
                onChange={(v) => handleFieldChange("Color2", v)}
                onCopy={() => handleCopy("Color2", formState.Color2)}
                copied={copiedField === "Color2"}
              />
            </FieldGroup>

            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                width: "100%", marginTop: "18px",
                background: BLUE, color: "#fff", border: "2px solid " + GOLD,
                borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving ? "default" : "pointer",
                opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? "Saving..." : isNewTeam ? "Create Team" : "Save Changes"}
            </button>

            {saveMessage && (
              <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}

            {!isNewTeam && (
            <div style={{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid #eee" }}>
              {confirmDelete ? (
                <div style={{ border: "2px solid #c0392b", borderRadius: "8px", padding: "12px", background: "#fff3f0" }}>
                  <div style={{ fontWeight: 900, fontSize: "12px", color: "#a52a1e", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                    ⚠ Permanently delete {selectedTeam[cfg.nameField] || "this team"}?
                  </div>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#666", marginBottom: "12px" }}>
                    This removes the {cfg.label} team record and cannot be undone. Players, schedule games,
                    and ads that still reference "{selectedTeam[cfg.nameField]}" by name won't be
                    cleaned up automatically and may show broken logos/links afterward.
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      onClick={() => setConfirmDelete(false)}
                      disabled={removing}
                      style={{
                        flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd",
                        borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                        textTransform: "uppercase", letterSpacing: "0.04em", cursor: removing ? "default" : "pointer",
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleDeleteTeam}
                      disabled={removing}
                      style={{
                        flex: 1, background: "#c0392b", color: "#fff", border: "2px solid #a52a1e",
                        borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                        textTransform: "uppercase", letterSpacing: "0.04em", cursor: removing ? "default" : "pointer",
                        opacity: removing ? 0.6 : 1,
                      }}
                    >
                      {removing ? "Deleting..." : "Yes, Delete Permanently"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmDelete(true)}
                  style={{
                    width: "100%", background: "#fff", color: "#c0392b", border: "2px solid #c0392b",
                    borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                    textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                  }}
                >
                  Delete Team
                </button>
              )}
            </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// "Schools" (per-school logos, the original High School pane) and "States"
// (one silhouette image per US state, see StateSilhouettesPane below) as
// sibling sub-tabs — same nested-tab shape BrandingSection itself already
// uses for Teams/Misc, one level deeper.
const HIGH_SCHOOL_TABS = [
  { key: "schools", label: "Schools" },
  { key: "states", label: "States" },
];

function HighSchoolBrandingPane() {
  const [tab, setTab] = useState("schools");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div style={{ display: "flex", gap: "8px" }}>
        {HIGH_SCHOOL_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              padding: "8px 18px", fontWeight: 900, fontSize: "13px",
              textTransform: "uppercase", letterSpacing: "0.05em",
              border: "2px solid " + BLUE, borderRadius: "8px", cursor: "pointer",
              background: tab === t.key ? BLUE : "#fff",
              color: tab === t.key ? "#fff" : BLUE,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "schools" ? <HighSchoolSchoolsPane /> : <StateSilhouettesPane />}
    </div>
  );
}

// ── High school branding — a full editor over the same `highSchools`
// collection RecruitsSection/PlayerDataSection/HistoricalSection lazily
// seed with just {Name, State} the first time an admin types a new one into
// a player/recruit/historical record. This pane is where the rest gets
// filled in (City, Mascot, logos, colors), or where a school can be added
// by hand ahead of time instead of waiting for one of those sections to
// create it. Deliberately its own component rather than squeezed into
// TeamBrandingPane via LEAGUE_CONFIG — high schools have no conference/
// division and no NFL association, so forcing that shared shape would mean
// more conditional branches in TeamBrandingPane than it'd actually save
// here, even though the brand-asset fields themselves (logo/wordmark/
// color/short name) now mirror it closely. ──
function HighSchoolSchoolsPane() {
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStates, setSelectedStates] = useState([]);
  const [selectedSchool, setSelectedSchool] = useState(null);
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [logoCopyStatus, setLogoCopyStatus] = useState({});
  const [copiedField, setCopiedField] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    const fetchSchools = async () => {
      setLoading(true);
      try {
        const data = [...(await loadHighSchools())];
        data.sort((a, b) => (a.Name || "").localeCompare(b.Name || ""));
        setSchools(data);
      } catch (e) {
        console.error("Admin high school branding fetch error:", e);
        setSchools([]);
      } finally {
        setLoading(false);
      }
    };
    fetchSchools();
  }, []);

  const stateOptions = useMemo(() => {
    const set = [...new Set(schools.map((h) => h.State).filter(Boolean))];
    return set.sort();
  }, [schools]);

  const filtered = useMemo(() => {
    return schools.filter((h) => {
      if (selectedStates.length > 0 && !selectedStates.includes(h.State)) return false;
      if (searchQuery.trim()) {
        // Punctuation/spacing-blind, so "st edward" finds "St. Edward".
        const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const q = norm(searchQuery);
        const matches = [h.Name, h.City, h.Mascot, ...(h.CFBDNames || [])].some((x) => norm(x).includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [schools, selectedStates, searchQuery]);

  const selectSchool = (h) => {
    setSelectedSchool(h);
    setFormState({
      Name: h.Name || "", City: h.City || "", State: h.State || "",
      Mascot: h.Mascot || "", Short: h.Short || "",
      // Ranking has no doc-level default — a school saved before this field
      // existed just has no value at all, so it's defaulted to 1 here at
      // read time rather than needing a backfill migration.
      Ranking: h.Ranking || 1,
      Logo1: h.Logo1 || "", LogoDark: h.LogoDark || "",
      Wordmark: h.Wordmark || "", WordmarkDark: h.WordmarkDark || "",
      Color1: h.Color1 || BLUE, Color2: h.Color2 || GOLD,
    });
    setSaveMessage("");
    setLogoCopyStatus({});
    setCopiedField("");
    setConfirmDelete(false);
  };

  // Unlike TeamBrandingPane's team name (immutable after creation, since
  // nothing there cascade-updates a rename), a high school's Name can be
  // edited anytime — handleSave's own cascadeRenameHighSchool below
  // rewrites every players/recruits/historical record already tagged with
  // the old name so nothing orphans.
  const startNewSchool = () => {
    setSelectedSchool({ id: null, isNew: true });
    setFormState({
      Name: "", City: "", State: "", Mascot: "", Short: "", Ranking: 1,
      Logo1: "", LogoDark: "", Wordmark: "", WordmarkDark: "", Color1: BLUE, Color2: GOLD,
    });
    setSaveMessage("");
    setLogoCopyStatus({});
    setCopiedField("");
    setConfirmDelete(false);
  };

  const isNewSchool = selectedSchool?.isNew === true;

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  // Same clipboard-image-copy approach as TeamBrandingPane's own
  // handleCopyImage — see loadImageAsPngBlob's comment for why the
  // clipboard write starts synchronously rather than after an awaited fetch.
  const handleCopyImage = (field, url) => {
    if (!url) return;
    setLogoCopyStatus((prev) => ({ ...prev, [field]: "copying" }));
    let clipboardPromise;
    try {
      clipboardPromise = navigator.clipboard.write([
        new window.ClipboardItem({ "image/png": loadImageAsPngBlob(url) }),
      ]);
    } catch (e) {
      clipboardPromise = Promise.reject(e);
    }
    clipboardPromise
      .then(() => setLogoCopyStatus((prev) => ({ ...prev, [field]: "copied" })))
      .catch((e) => {
        console.error("Copy image to clipboard failed:", e);
        setLogoCopyStatus((prev) => ({ ...prev, [field]: "failed" }));
      })
      .finally(() => {
        setTimeout(() => {
          setLogoCopyStatus((prev) => (prev[field] === "copying" ? prev : { ...prev, [field]: "idle" }));
        }, 2400);
      });
  };

  // Text-copy for the color hex fields — same as TeamBrandingPane's own
  // handleCopy.
  const handleCopy = async (field, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField((f) => (f === field ? "" : f)), 1500);
    } catch (e) {
      console.error("Clipboard copy failed:", e);
    }
  };

  // Renaming an existing school has to update every players/recruits/
  // historical doc that references it by this exact string too, or they'd
  // silently orphan (still showing the old name, no longer matching the
  // renamed highSchools doc at all). Queries each collection for an exact
  // match on the old name and rewrites HighSchool on every hit — chunked
  // into batches of 450 (Firestore's own cap is 500 writes/batch) even
  // though a single high school realistically never has enough tagged
  // records to need more than one.
  const cascadeRenameHighSchool = async (oldName, newName) => {
    const collections = ["players", "recruits", "historical"];
    const snaps = await Promise.all(
      collections.map((c) => getDocs(query(collection(db, c), where("HighSchool", "==", oldName))))
    );
    const refs = [];
    snaps.forEach((snap, i) => {
      snap.docs.forEach((d) => refs.push(doc(db, collections[i], d.id)));
    });
    for (let i = 0; i < refs.length; i += 450) {
      const batch = writeBatch(db);
      refs.slice(i, i + 450).forEach((ref) => batch.update(ref, { HighSchool: newName }));
      await batch.commit();
    }
    return refs.length;
  };

  const handleSave = async () => {
    if (!selectedSchool || !formState) return;
    const trimmedName = formState.Name.trim();
    if (!trimmedName) {
      setSaveMessage("Failed: high school name is required.");
      return;
    }
    const renaming = !isNewSchool && trimmedName !== selectedSchool.Name;
    if (isNewSchool || renaming) {
      const dupe = schools.find((h) => h.id !== selectedSchool.id && (h.Name || "").trim().toLowerCase() === trimmedName.toLowerCase());
      if (dupe) {
        setSaveMessage(`"${trimmedName}" already exists — select it from the list to edit instead.`);
        return;
      }
    }
    setSaving(true);
    setSaveMessage("");
    try {
      const payload = {
        Name: trimmedName,
        // The /hs/:slug page finds its school by this (one indexed query),
        // so it's rewritten on every save — a rename moves the page.
        Slug: toHsSlug(trimmedName, formState.State || ""),
        City: formState.City.trim(),
        State: formState.State || "",
        Mascot: formState.Mascot.trim(),
        Short: formState.Short.trim(),
        Ranking: Number(formState.Ranking) || 1,
        Logo1: formState.Logo1.trim(),
        LogoDark: formState.LogoDark.trim(),
        Wordmark: formState.Wordmark.trim(),
        WordmarkDark: formState.WordmarkDark.trim(),
        Color1: formState.Color1.trim(),
        Color2: formState.Color2.trim(),
        updatedAt: serverTimestamp(),
      };
      if (isNewSchool) {
        const ref = await addDoc(collection(db, "highSchools"), { ...payload, createdAt: serverTimestamp() });
        const newSchool = { id: ref.id, ...payload };
        cacheHighSchool(newSchool);
        setSchools((prev) => [...prev, newSchool].sort((a, b) => (a.Name || "").localeCompare(b.Name || "")));
        setSelectedSchool(newSchool);
        setSaveMessage("High school created.");
      } else {
        let renamedCount = 0;
        if (renaming) renamedCount = await cascadeRenameHighSchool(selectedSchool.Name, trimmedName);
        await updateDoc(doc(db, "highSchools", selectedSchool.id), payload);
        cacheHighSchool({ id: selectedSchool.id, ...payload });
        setSchools((prev) => prev.map((h) => (h.id === selectedSchool.id ? { ...h, ...payload } : h)).sort((a, b) => (a.Name || "").localeCompare(b.Name || "")));
        setSelectedSchool((prev) => (prev ? { ...prev, ...payload } : prev));
        setSaveMessage(renaming ? `Saved — renamed on ${renamedCount} record${renamedCount !== 1 ? "s" : ""}.` : "Saved.");
      }
    } catch (e) {
      console.error("Admin high school branding save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  // Same two-step in-panel confirm as TeamBrandingPane's handleDeleteTeam —
  // players/recruits/historical records that still reference this school by
  // name aren't cleaned up here.
  const handleDeleteSchool = async () => {
    if (!selectedSchool || isNewSchool) return;
    setRemoving(true);
    setSaveMessage("");
    try {
      await deleteDoc(doc(db, "highSchools", selectedSchool.id));
      uncacheHighSchool(selectedSchool.id);
      setSchools((prev) => prev.filter((h) => h.id !== selectedSchool.id));
      setSelectedSchool(null);
      setFormState(null);
      setConfirmDelete(false);
    } catch (e) {
      console.error("Admin high school branding delete error:", e);
      setSaveMessage("Failed to delete — check console.");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 420px", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            High Schools
          </div>
          {/* The HS leaderboards (pages/HighSchoolRankings.jsx) — not linked
              anywhere public yet. */}
          <a href="/hs/rankings" target="_blank" rel="noopener noreferrer"
            style={{ marginLeft: "auto", color: "#fff", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.06em", textDecoration: "underline", textUnderlineOffset: "3px", whiteSpace: "nowrap" }}>
            HS Rankings ↗
          </a>
          <button
            onClick={startNewSchool}
            style={{ background: GOLD, color: "#fff", border: "none",
              borderRadius: "6px", padding: "6px 12px", fontWeight: 900, fontSize: "12px",
              textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
            }}
          >
            + New High School
          </button>
        </div>

        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee", display: "flex", flexDirection: "column", gap: "10px" }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search school, city, or mascot..."
            style={{ width: "100%", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 12px", fontWeight: 700, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
          />
          <DropdownChecklist title="State" options={stateOptions} selected={selectedStates} setSelected={setSelectedStates} />
        </div>

        {loading ? (
          <LoadingSpinner label="Loading" size={28} minHeight="100px" />
        ) : filtered.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No high schools match.</div>
        ) : (
          <div style={{ maxHeight: "640px", overflowY: "auto" }}>
            <div style={{ padding: "8px 14px", fontSize: "11px", fontWeight: 700, color: "#aaa" }}>
              {filtered.length} school{filtered.length !== 1 ? "s" : ""}
            </div>
            {filtered.map((h) => {
              const isSelected = selectedSchool?.id === h.id;
              const c1 = h.Color1 || "#ccc";
              const c2 = h.Color2 || "#eee";
              return (
                <div
                  key={h.id}
                  onClick={() => selectSchool(h)}
                  style={{
                    display: "flex", alignItems: "center", gap: "12px",
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <div style={{
                    flexShrink: 0, width: "40px", height: "40px", borderRadius: "8px",
                    background: c1, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
                  }}>
                    {(h.LogoDark || h.Logo1) ? (
                      <img src={h.LogoDark || h.Logo1} alt="" style={{ width: "80%", height: "80%", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    ) : (
                      <span style={{ color: "#fff", fontWeight: 900, fontSize: "14px" }}>{(h.Name || "?").charAt(0)}</span>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {h.Name || "Untitled"}
                    </div>
                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#888", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {[h.City, h.State ? (STATE_ABBR[h.State] || h.State) : "", h.Mascot].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </div>
                  {/* Same little color-dot pair TeamBrandingPane's own team
                      list rows show — a quick visual of a school's saved
                      Color1/Color2 without opening it. */}
                  <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                    <div title={"Color 1: " + c1} style={{ width: "16px", height: "16px", borderRadius: "50%", background: c1, border: "1px solid rgba(0,0,0,0.15)" }} />
                    <div title={"Color 2: " + c2} style={{ width: "16px", height: "16px", borderRadius: "50%", background: c2, border: "1px solid rgba(0,0,0,0.15)" }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {isNewSchool ? (formState?.Name || "New High School") : (selectedSchool ? (selectedSchool.Name || "Edit High School") : "Select a High School")}
          </div>
          {/* Every school with a logo has a page (HighSchoolTeamPage.js).
              Not linked from anywhere public yet — the admin is the only way
              in, along with the HS Rankings link. */}
          {!isNewSchool && formState?.Logo1 && formState?.Name && (
            <a
              href={hsPath(toHsSlug(formState.Name, formState.State))}
              target="_blank"
              rel="noopener noreferrer"
              style={{ marginLeft: "auto", flexShrink: 0, background: "rgba(255,255,255,0.2)", color: "#fff", border: "2px solid #fff", borderRadius: "6px", padding: "5px 10px", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em", textDecoration: "none", whiteSpace: "nowrap" }}
            >
              View Page ↗
            </a>
          )}
        </div>

        {!selectedSchool || !formState ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a high school from the list to view and edit it, or "+ New High School" to add one.
          </div>
        ) : (
          <div style={{ padding: "16px", maxHeight: "760px", overflowY: "auto" }}>
            <FieldGroup>
              <FieldRow label="School Name">
                <input
                  value={formState.Name}
                  onChange={(e) => handleFieldChange("Name", e.target.value)}
                  placeholder="High School Name"
                  style={inputStyle}
                />
                {!isNewSchool && (
                  <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                    Renaming updates every player, recruit, and historical record already tagged with this school.
                  </div>
                )}
              </FieldRow>
              <FieldRow label="City">
                <input
                  value={formState.City}
                  onChange={(e) => handleFieldChange("City", e.target.value)}
                  placeholder="City"
                  style={inputStyle}
                />
              </FieldRow>
              <FieldRow label="State">
                <select value={formState.State} onChange={(e) => handleFieldChange("State", e.target.value)} style={inputStyle}>
                  <option value="">—</option>
                  {US_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </FieldRow>
              <FieldRow label="Mascot">
                <input
                  value={formState.Mascot}
                  onChange={(e) => handleFieldChange("Mascot", e.target.value)}
                  placeholder="Mascot"
                  style={inputStyle}
                />
              </FieldRow>
              <FieldRow label="Short Name">
                <input
                  value={formState.Short}
                  onChange={(e) => handleFieldChange("Short", e.target.value)}
                  placeholder="e.g. IMG"
                  style={inputStyle}
                />
              </FieldRow>
              {/* No display logic reads this yet — just admin-set for now,
                  defaults to 1 for every school (including ones saved
                  before this field existed, via selectSchool/startNewSchool
                  above) until an admin changes it. */}
              <FieldRow label="Ranking">
                <div style={{ display: "flex", gap: "6px" }}>
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => handleFieldChange("Ranking", n)}
                      style={{
                        flex: 1, padding: "8px", fontWeight: 900, fontSize: "13px",
                        border: "2px solid " + GOLD, borderRadius: "6px", cursor: "pointer",
                        background: formState.Ranking === n ? BLUE : "#fff",
                        color: formState.Ranking === n ? "#fff" : BLUE,
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </FieldRow>
              <LogoUrlField
                label="Logo 1"
                value={formState.Logo1}
                onChange={(v) => handleFieldChange("Logo1", v)}
                onCopy={() => handleCopyImage("Logo1", formState.Logo1)}
                copyStatus={logoCopyStatus.Logo1 || "idle"}
              />
              <LogoUrlField
                label="Logo (Dark)"
                value={formState.LogoDark}
                onChange={(v) => handleFieldChange("LogoDark", v)}
                onCopy={() => handleCopyImage("LogoDark", formState.LogoDark)}
                copyStatus={logoCopyStatus.LogoDark || "idle"}
              />
              <LogoUrlField
                label="Wordmark"
                value={formState.Wordmark}
                onChange={(v) => handleFieldChange("Wordmark", v)}
                onCopy={() => handleCopyImage("Wordmark", formState.Wordmark)}
                copyStatus={logoCopyStatus.Wordmark || "idle"}
              />
              <LogoUrlField
                label="Wordmark (Dark)"
                value={formState.WordmarkDark}
                onChange={(v) => handleFieldChange("WordmarkDark", v)}
                onCopy={() => handleCopyImage("WordmarkDark", formState.WordmarkDark)}
                copyStatus={logoCopyStatus.WordmarkDark || "idle"}
              />
              <ColorHexField
                label="Color 1 (Primary)"
                value={formState.Color1}
                onChange={(v) => handleFieldChange("Color1", v)}
                onCopy={() => handleCopy("Color1", formState.Color1)}
                copied={copiedField === "Color1"}
              />
              <ColorHexField
                label="Color 2 (Secondary)"
                value={formState.Color2}
                onChange={(v) => handleFieldChange("Color2", v)}
                onCopy={() => handleCopy("Color2", formState.Color2)}
                copied={copiedField === "Color2"}
              />
            </FieldGroup>

            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                width: "100%", marginTop: "18px",
                background: BLUE, color: "#fff", border: "2px solid " + GOLD,
                borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving ? "default" : "pointer",
                opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? "Saving..." : isNewSchool ? "Create High School" : "Save Changes"}
            </button>

            {saveMessage && (
              <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}

            {!isNewSchool && (
            <div style={{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid #eee" }}>
              {confirmDelete ? (
                <div style={{ border: "2px solid #c0392b", borderRadius: "8px", padding: "12px", background: "#fff3f0" }}>
                  <div style={{ fontWeight: 900, fontSize: "12px", color: "#a52a1e", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                    ⚠ Permanently delete {selectedSchool.Name || "this high school"}?
                  </div>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#666", marginBottom: "12px" }}>
                    This removes the high school record and cannot be undone. Players, recruits, and historical
                    picks that still reference "{selectedSchool.Name}" by name won't be cleaned up automatically.
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      onClick={() => setConfirmDelete(false)}
                      disabled={removing}
                      style={{
                        flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd",
                        borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                        textTransform: "uppercase", letterSpacing: "0.04em", cursor: removing ? "default" : "pointer",
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleDeleteSchool}
                      disabled={removing}
                      style={{
                        flex: 1, background: "#c0392b", color: "#fff", border: "2px solid #a52a1e",
                        borderRadius: "6px", padding: "10px", fontWeight: 900, fontSize: "12px",
                        textTransform: "uppercase", letterSpacing: "0.04em", cursor: removing ? "default" : "pointer",
                        opacity: removing ? 0.6 : 1,
                      }}
                    >
                      {removing ? "Deleting..." : "Yes, Delete Permanently"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmDelete(true)}
                  style={{
                    width: "100%", background: "#fff", color: "#c0392b", border: "2px solid #c0392b",
                    borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                    textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                  }}
                >
                  Delete High School
                </button>
              )}
            </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── State silhouettes — one image per US state, stored at
// stateSilhouettes/{StateName} (doc id is the state's own name — no
// separate id needed since the list of 50 states is fixed, unlike schools/
// teams which grow over time). Deliberately no "+ Add" or delete here:
// every state already "exists" the moment this pane loads (from the same
// US_STATES list Recruits/Players/Historical's own State dropdowns use),
// so there's nothing to create or remove — just click one and set (or
// clear) its silhouette. ──
function StateSilhouettesPane() {
  const [silhouettesByState, setSilhouettesByState] = useState({});
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedState, setSelectedState] = useState("");
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [copyStatus, setCopyStatus] = useState("idle");

  useEffect(() => {
    const fetchSilhouettes = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, "stateSilhouettes"));
        const map = {};
        snap.docs.forEach((d) => { map[d.id] = d.data(); });
        setSilhouettesByState(map);
      } catch (e) {
        console.error("Admin state silhouettes fetch error:", e);
        setSilhouettesByState({});
      } finally {
        setLoading(false);
      }
    };
    fetchSilhouettes();
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return US_STATES;
    return US_STATES.filter((s) => s.toLowerCase().includes(q));
  }, [searchQuery]);

  const selectState = (name) => {
    setSelectedState(name);
    setFormState({ Silhouette: silhouettesByState[name]?.Silhouette || "" });
    setSaveMessage("");
    setCopyStatus("idle");
  };

  const handleCopyImage = (url) => {
    if (!url) return;
    setCopyStatus("copying");
    let clipboardPromise;
    try {
      clipboardPromise = navigator.clipboard.write([
        new window.ClipboardItem({ "image/png": loadImageAsPngBlob(url) }),
      ]);
    } catch (e) {
      clipboardPromise = Promise.reject(e);
    }
    clipboardPromise
      .then(() => setCopyStatus("copied"))
      .catch((e) => { console.error("Copy image to clipboard failed:", e); setCopyStatus("failed"); })
      .finally(() => {
        setTimeout(() => setCopyStatus((s) => (s === "copying" ? s : "idle")), 2400);
      });
  };

  const handleSave = async () => {
    if (!selectedState || !formState) return;
    setSaving(true);
    setSaveMessage("");
    try {
      const payload = { Name: selectedState, Silhouette: formState.Silhouette.trim(), updatedAt: serverTimestamp() };
      await setDoc(doc(db, "stateSilhouettes", selectedState), payload, { merge: true });
      setSilhouettesByState((prev) => ({ ...prev, [selectedState]: { ...prev[selectedState], ...payload } }));
      setSaveMessage("Saved.");
    } catch (e) {
      console.error("Admin state silhouette save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 420px", gap: "18px", alignItems: "start" }}>
      <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{ background: BLUE, padding: "10px 16px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            States
          </div>
        </div>
        <div style={{ padding: "12px 14px", borderBottom: "1px solid #eee" }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search state..."
            style={{ width: "100%", border: "2px solid #ddd", borderRadius: "6px", padding: "8px 12px", fontWeight: 700, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
          />
        </div>
        {loading ? (
          <LoadingSpinner label="Loading" size={28} minHeight="100px" />
        ) : filtered.length === 0 ? (
          <div style={{ padding: "30px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>No states match.</div>
        ) : (
          <div style={{ maxHeight: "640px", overflowY: "auto" }}>
            {filtered.map((name) => {
              const isSelected = selectedState === name;
              const silhouette = silhouettesByState[name]?.Silhouette;
              return (
                <div
                  key={name}
                  onClick={() => selectState(name)}
                  style={{
                    display: "flex", alignItems: "center", gap: "12px",
                    padding: "10px 14px", cursor: "pointer",
                    background: isSelected ? "#eaf1ff" : "#fff",
                    borderLeft: isSelected ? "4px solid " + BLUE : "4px solid transparent",
                    borderBottom: "1px solid #f0f0f0",
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#f7f9fc"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#fff"; }}
                >
                  <div style={{
                    flexShrink: 0, width: "36px", height: "36px", borderRadius: "6px",
                    display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", ...CHECKER_BG,
                  }}>
                    {silhouette ? (
                      <img src={silhouette} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    ) : (
                      <span style={{ color: "#ccc", fontWeight: 900, fontSize: "12px" }}>{name.charAt(0)}</span>
                    )}
                  </div>
                  <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>{name}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ border: "2px solid " + GOLD, borderRadius: "10px", overflow: "hidden", position: "sticky", top: "20px" }}>
        <div style={{ background: GOLD, padding: "10px 16px" }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {selectedState || "Select a State"}
          </div>
        </div>
        {!selectedState || !formState ? (
          <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
            Click a state from the list to set its silhouette.
          </div>
        ) : (
          <div style={{ padding: "16px" }}>
            <FieldGroup>
              <LogoUrlField
                label="Silhouette"
                value={formState.Silhouette}
                onChange={(v) => setFormState({ Silhouette: v })}
                onCopy={() => handleCopyImage(formState.Silhouette)}
                copyStatus={copyStatus}
              />
            </FieldGroup>
            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                width: "100%", marginTop: "18px",
                background: BLUE, color: "#fff", border: "2px solid " + GOLD,
                borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px",
                textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving ? "default" : "pointer",
                opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
            {saveMessage && (
              <div style={{ marginTop: "10px", textAlign: "center", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FieldGroup({ children }) {
  return <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>{children}</div>;
}

// players.Birthday: "YYYY-MM-DD", "U" (looked, couldn't find) or "" (none).
// Month / Day / Year dropdowns; the value only changes once all three are
// picked (or all cleared), so a half-picked date never overwrites one.
const BDAY_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const BDAY_YEARS = (() => { const top = new Date().getFullYear() - 13; return Array.from({ length: 30 }, (_, i) => String(top - i)); })();
function BirthdayPicker({ value, onChange }) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  const [parts, setParts] = useState(() => (m ? { y: m[1], mo: m[2], d: m[3] } : { y: "", mo: "", d: "" }));
  const unknown = value === "U";
  const pad = (n) => String(n).padStart(2, "0");
  const valid = (p) => new Date(Number(p.y), Number(p.mo) - 1, Number(p.d)).getMonth() === Number(p.mo) - 1;
  const full = (p) => p.y && p.mo && p.d;
  const set = (k, v) => {
    const next = { ...parts, [k]: v };
    setParts(next);
    if (full(next)) { if (valid(next)) onChange(`${next.y}-${next.mo}-${next.d}`); }
    else if (!next.y && !next.mo && !next.d) onChange("");
  };
  const incomplete = !unknown && (parts.y || parts.mo || parts.d) && !full(parts);
  const invalid = !unknown && full(parts) && !valid(parts);
  const sel = { ...inputStyle, width: "auto", flex: "1 1 0", minWidth: 0 };
  return (
    <div>
      <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
        <select value={parts.mo} disabled={unknown} onChange={(e) => set("mo", e.target.value)} style={{ ...sel, flex: "2 1 0" }}>
          <option value="">Month</option>
          {BDAY_MONTHS.map((name, i) => <option key={name} value={pad(i + 1)}>{name}</option>)}
        </select>
        <select value={parts.d} disabled={unknown} onChange={(e) => set("d", e.target.value)} style={sel}>
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => <option key={i} value={pad(i + 1)}>{i + 1}</option>)}
        </select>
        <select value={parts.y} disabled={unknown} onChange={(e) => set("y", e.target.value)} style={sel}>
          <option value="">Year</option>
          {(parts.y && !BDAY_YEARS.includes(parts.y) ? [parts.y, ...BDAY_YEARS] : BDAY_YEARS).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <label style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "12px", fontWeight: 800, color: "#666", whiteSpace: "nowrap", cursor: "pointer" }}>
          <input type="checkbox" checked={unknown} onChange={(e) => {
            if (e.target.checked) onChange("U");
            else onChange(full(parts) && valid(parts) ? `${parts.y}-${parts.mo}-${parts.d}` : "");
          }} />
          Unknown
        </label>
      </div>
      {(incomplete || invalid) && (
        <div style={{ fontSize: "11px", fontWeight: 800, color: "#c0392b", marginTop: "3px" }}>
          {invalid ? "That date doesn't exist." : "Pick month, day and year."} The saved birthday won't change until it's a full date.
        </div>
      )}
    </div>
  );
}

function FieldRow({ label, children }) {
  return (
    <div>
      <div style={{ fontSize: "10px", fontWeight: 900, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "4px" }}>
        {label}
      </div>
      {children}
    </div>
  );
}

// ── Misc — a home for branding assets (and now small site-wide settings)
// that don't fit a school or NFL team. TV channels: CFBScheduleSection's own
// "TV Channel" dropdown references a channel by this same Name, and
// GamePage.js looks up that channel's LogoDark to show under the at/vs
// button. Deliberately its own simple manager rather than another
// LEAGUE_CONFIG entry in TeamBrandingPane — a channel has no conference,
// short name, or NFL association, just a name and two logos, so the
// team-shaped machinery there would be mostly unused ceremony here.
// HomePageModeToggle: which Home.js design (src/pages/HomeOffSeason.js vs
// HomeInSeason.js) is currently live — not a branding asset either, but
// this is the closest thing to a "site settings" home this admin panel has,
// and one small toggle doesn't earn its own top-level sidebar section. ──
function MiscBrandingSection() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <HomePageModeToggle />
      <ComparisonFeatureToggle />
      <WePickCurrentWeekControl />
      <WePickEndWeekControl />
      <TvChannelsManager />
      <AccoladeIconsManager kind="conference" />
      <AccoladeIconsManager kind="award" />
    </div>
  );
}

// config/features.comparisonEnabled — read by both PlayerProfile.js's Find
// Comparison button and Comparison.js's /comparison route itself, so
// flipping this off doesn't just unlink the button, it blocks the route
// (direct link redirects home) while the calculator's still in
// development. Same instant, no-deploy shape as HomePageModeToggle above.
function ComparisonFeatureToggle() {
  const [enabled, setEnabled] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    const fetchFlag = async () => {
      try {
        const snap = await getDoc(doc(db, "config", "features"));
        setEnabled(snap.exists() && snap.data().comparisonEnabled === true);
      } catch (e) {
        console.error("Comparison feature-flag fetch error:", e);
        setEnabled(false);
      }
    };
    fetchFlag();
  }, []);

  const handleSet = async (next) => {
    if (next === enabled || saving) return;
    setSaving(true);
    setSaveMessage("");
    try {
      await setDoc(doc(db, "config", "features"), { comparisonEnabled: next, updatedAt: serverTimestamp() }, { merge: true });
      setEnabled(next);
      setSaveMessage(next ? "Find Comparison is now live for everyone." : "Find Comparison is hidden and its route is blocked.");
    } catch (e) {
      console.error("Comparison feature-flag save error:", e);
      setSaveMessage("Failed to update — check console.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          🔎 Find Comparison
        </div>
      </div>
      <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "10px" }}>
        {enabled === null ? (
          <LoadingSpinner label="Loading" size={20} minHeight="50px" />
        ) : (
          <>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>
              Whether the Find Comparison button (player pages) and its /comparison calculator are live to visitors.
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              {[[false, "Hidden"], [true, "Live"]].map(([key, label]) => (
                <button
                  key={String(key)}
                  onClick={() => handleSet(key)}
                  disabled={saving}
                  style={{
                    flex: 1, padding: "10px", borderRadius: "8px",
                    border: "2px solid " + BLUE,
                    background: enabled === key ? BLUE : "#fff",
                    color: enabled === key ? "#fff" : BLUE,
                    fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.05em",
                    cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1,
                  }}
                >
                  {enabled === key ? "✓ " : ""}{label}
                </button>
              ))}
            </div>
            {saveMessage && (
              <div style={{ fontSize: "11px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// config/wePick.currentWeekOverride — read by WePickHub.js's pickCurrentWeek
// (My Picks and Standings both share it) and, when it names a real week,
// wins outright over that function's own kickoff-timestamp guess. The auto
// logic is right most of the time, but it's still inferring "current" from
// each game's Time field, and there's no code-free way to correct it when
// it's wrong (a typo'd kickoff time, a Thursday opener, a bye week) short of
// this override. "Auto" clears the override and hands the default back to
// the kickoff-based logic.
function WePickCurrentWeekControl() {
  const [weeks, setWeeks] = useState(null); // null = not loaded yet
  const [override, setOverride] = useState(""); // "" = Auto
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [gamesSnap, configSnap] = await Promise.all([
          getDocs(collection(db, "schedule26")),
          getDoc(doc(db, "config", "wePick")),
        ]);
        const games = gamesSnap.docs.map((d) => d.data());
        const weekList = Array.from(new Set(games.map((g) => g.Week).filter(Boolean)))
          .sort((a, b) => weekNumber(a) - weekNumber(b));
        setWeeks(weekList);
        setOverride(configSnap.exists() ? configSnap.data().currentWeekOverride || "" : "");
      } catch (e) {
        console.error("We-Pick current-week fetch error:", e);
        setWeeks([]);
      }
    };
    fetchData();
  }, []);

  const handleSet = async (next) => {
    if (next === override || saving) return;
    setSaving(true);
    setSaveMessage("");
    try {
      await setDoc(doc(db, "config", "wePick"), { currentWeekOverride: next, updatedAt: serverTimestamp() });
      setOverride(next);
      setSaveMessage(next ? `${next} is now the default for everyone.` : "Back to auto (kickoff-based) default.");
    } catch (e) {
      console.error("We-Pick current-week save error:", e);
      setSaveMessage("Failed to update — check console.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          🏈 We-Pick Current Week
        </div>
      </div>
      <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "10px" }}>
        {weeks === null ? (
          <LoadingSpinner label="Loading" size={20} minHeight="50px" />
        ) : (
          <>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>
              Which week My Picks and Standings default to. Auto follows kickoffs; picking a week here pins it for everyone.
            </div>
            <select
              value={override}
              disabled={saving}
              onChange={(e) => handleSet(e.target.value)}
              style={{
                padding: "10px", borderRadius: "8px", border: "2px solid " + BLUE,
                fontWeight: 800, fontSize: "13px", color: BLUE, background: "#fff",
                cursor: saving ? "default" : "pointer",
              }}
            >
              <option value="">Auto (kickoff-based)</option>
              {weeks.map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>
            {saveMessage && (
              <div style={{ fontSize: "11px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── Duplicated scoring/qualification helpers — same exact copy
// scripts/gradeWePickWeek.js keeps of WePickHub.js's own scoreGamePick/
// isRankedQualified, kept a third time here since this runs in the browser
// bundle (client Firestore SDK, under the signed-in admin's own auth) while
// that script runs in plain Node via the Admin SDK — neither can import
// from the other. If the scoring spec ever changes, all three copies need
// updating together. ──
const wePickIsGameFinal = (g) => g.Final && g.HomeScore != null && g.AwayScore != null;
const wePickHasScorePick = (p) => !!p && p.awayScore != null && p.homeScore != null;
const wePickPickedSideOf = (p) => {
  if (p.pickedTeam === "away" || p.pickedTeam === "home") return p.pickedTeam;
  if (p.awayScore == null || p.homeScore == null) return null;
  if (p.awayScore > p.homeScore) return "away";
  if (p.homeScore > p.awayScore) return "home";
  return null;
};
function wePickScoreGamePick(pick, game) {
  if (!game || !wePickIsGameFinal(game) || !wePickHasScorePick(pick)) return 0;
  const side = wePickPickedSideOf(pick);
  const actualWinner = game.AwayScore > game.HomeScore ? "away" : game.HomeScore > game.AwayScore ? "home" : null;
  if (!actualWinner || side !== actualWinner) return 0;
  const awayAcc = Math.max(0, 100 - 10 * Math.abs(game.AwayScore - pick.awayScore));
  const homeAcc = Math.max(0, 100 - 10 * Math.abs(game.HomeScore - pick.homeScore));
  return 100 + awayAcc + homeAcc;
}
function wePickIsRankedQualified(rankedGames, week) {
  const total = rankedGames.length;
  if (week === "Week 0") return total === 6;
  const gotwCount = rankedGames.filter((g) => g.GameOfWeek).length;
  const featuredCount = rankedGames.filter((g) => g.Featured).length;
  return total === 6 && gotwCount >= 1 && featuredCount >= 2;
}

// ── The actual grading pass for one week — a client-SDK port of
// scripts/gradeWePickWeek.js's own gradeWeek, callable from the "End Week"
// button below instead of only from the Sunday-morning GitHub Actions cron.
// Runs under the signed-in admin's own auth rather than the Admin SDK, so
// every collection this touches (schedule26/{id}/picks, users,
// wePickStandings2026, users/{uid}/wePickStats) already has to allow an
// isAdmin() write/read in firestore.rules — see each of those rules' own
// comments, all written with exactly this "trusted process" in mind even
// before this button existed. Writes the week's standings doc (entries +
// graded: true, the same idempotency flag the cron script checks) and
// increments every earned badge counter, then fully recomputes the season
// totals from every graded week so this is safe to call even out of strict
// week order. ──
async function gradeWeekClient(week, games) {
  const pickSnaps = await Promise.all(
    games.map((g) => getDocs(collection(db, "schedule26", g.id, "picks")))
  );

  const byUid = new Map(); // uid -> [{ pick, game }]
  games.forEach((game, i) => {
    pickSnaps[i].forEach((snap) => {
      const uid = snap.id;
      const pick = snap.data();
      if (!byUid.has(uid)) byUid.set(uid, []);
      byUid.get(uid).push({ pick, game });
    });
  });

  const uids = [...byUid.keys()];
  const userSnaps = await Promise.all(uids.map((uid) => getDoc(doc(db, "users", uid))));
  const usernameByUid = {};
  userSnaps.forEach((snap, i) => {
    usernameByUid[uids[i]] = snap.exists() ? (snap.data().username || "").trim() : "";
  });

  const badgeDeltas = new Map(); // uid -> { sweep, snipe, topDog, immaculate }
  const bump = (uid, key, n = 1) => {
    if (!badgeDeltas.has(uid)) badgeDeltas.set(uid, { sweep: 0, snipe: 0, topDog: 0, immaculate: 0 });
    badgeDeltas.get(uid)[key] += n;
  };

  const entries = [];
  let maxPoints = null;

  for (const [uid, rows] of byUid) {
    rows.forEach(({ pick, game }) => {
      if (wePickHasScorePick(pick) && wePickScoreGamePick(pick, game) === 300) bump(uid, "snipe");
    });

    const rankedRows = rows.filter((r) => r.pick?.ranked === true && wePickHasScorePick(r.pick) && !r.game.RankedDisqualified);
    if (!wePickIsRankedQualified(rankedRows.map((r) => r.game), week)) continue; // unqualified = didn't play, for standings purposes

    let points = 0;
    let correct = 0;
    let diffTotal = 0;
    let allPerfect = rankedRows.length === 6;
    rankedRows.forEach(({ pick, game }) => {
      const p = wePickScoreGamePick(pick, game);
      points += p;
      if (p > 0) correct++;
      if (p !== 300) allPerfect = false;
      diffTotal += Math.abs(game.AwayScore - pick.awayScore) + Math.abs(game.HomeScore - pick.homeScore);
    });

    entries.push({ uid, displayName: usernameByUid[uid] || "Anonymous Fan", correct, total: rankedRows.length, points, diffTotal });
    if (rankedRows.length === 6 && correct === 6) bump(uid, "sweep");
    if (allPerfect) bump(uid, "immaculate");
    if (maxPoints === null || points > maxPoints) maxPoints = points;
  }

  if (maxPoints !== null) {
    entries.forEach((e) => { if (e.points === maxPoints) bump(e.uid, "topDog"); });
  }

  await setDoc(doc(db, "wePickStandings2026", week), {
    entries, graded: true, gradedAt: serverTimestamp(),
  });

  const badgeEntries = [...badgeDeltas.entries()].filter(([, d]) => d.sweep || d.snipe || d.topDog || d.immaculate);
  for (let i = 0; i < badgeEntries.length; i += 500) { // Firestore's own hard cap on ops per batch
    const batch = writeBatch(db);
    badgeEntries.slice(i, i + 500).forEach(([uid, d]) => {
      const ref = doc(db, "users", uid, "wePickStats", "season2026");
      const inc = {};
      if (d.sweep) inc.sweepCount = increment(d.sweep);
      if (d.snipe) inc.snipeCount = increment(d.snipe);
      if (d.topDog) inc.topDogCount = increment(d.topDog);
      if (d.immaculate) inc.immaculateCount = increment(d.immaculate);
      batch.set(ref, inc, { merge: true });
    });
    await batch.commit();
  }

  // Full recompute (not an incremental merge) from every graded week's
  // entries — same reasoning as the cron script's own recomputeSeasonStandings:
  // self-healing if a past week's entries were ever hand-corrected, and
  // safe to call after ending a week out of order.
  const standingsSnap = await getDocs(collection(db, "wePickStandings2026"));
  const totals = new Map();
  standingsSnap.forEach((docSnap) => {
    if (docSnap.id === "season") return;
    const data = docSnap.data();
    if (!data?.graded || !Array.isArray(data.entries)) return;
    data.entries.forEach((e) => {
      if (!totals.has(e.uid)) {
        totals.set(e.uid, { uid: e.uid, displayName: e.displayName, points: 0, correct: 0, total: 0, diffTotal: 0, weeksPlayed: 0 });
      }
      const t = totals.get(e.uid);
      t.displayName = e.displayName || t.displayName;
      t.points += e.points || 0;
      t.correct += e.correct || 0;
      t.total += e.total || 0;
      t.diffTotal += e.diffTotal || 0;
      t.weeksPlayed += 1;
    });
  });
  await setDoc(doc(db, "wePickStandings2026", "season"), {
    entries: [...totals.values()], graded: true, gradedAt: serverTimestamp(),
  });

  return { participants: uids.length, qualified: entries.length, topDogPoints: maxPoints, badgesAwarded: badgeEntries.length };
}

// ── "End Week" — the manual, admin-triggered equivalent of
// scripts/gradeWePickWeek.js's own Sunday-morning cron run (see
// gradeWeekClient above), for whenever the admin wants a week's winner
// declared and badges awarded right now rather than waiting on the next
// scheduled run. Deliberately requires every game in the chosen week to
// already be Final before the button will do anything — grading a week
// with games still in progress would score those games' picks as 0 (an
// unplayed game isn't "wrong", it just isn't graded yet), incorrectly
// zeroing out real Ranked 6 entries that include it. Also refuses a week
// that's already graded, the same idempotency guard the cron script checks
// (wePickStandings2026/{week}.graded), so a double-click can't double-count
// badges. Once grading succeeds, advances config/wePick.currentWeekOverride
// (the same field WePickCurrentWeekControl above manages) to the next week
// in schedule order — "ending" a week is also what flips My Picks/
// Standings's own default over to the next one for every user. ──
function WePickEndWeekControl() {
  const [weeks, setWeeks] = useState(null); // null = not loaded yet
  const [gamesByWeek, setGamesByWeek] = useState(new Map());
  const [gradedWeeks, setGradedWeeks] = useState(new Set());
  const [selectedWeek, setSelectedWeek] = useState("");
  const [ending, setEnding] = useState(false);
  const [message, setMessage] = useState("");
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [gamesSnap, standingsSnap] = await Promise.all([
          getDocs(collection(db, "schedule26")),
          getDocs(collection(db, "wePickStandings2026")),
        ]);
        const games = gamesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const byWeek = new Map();
        games.forEach((g) => {
          if (!g.Week) return;
          if (!byWeek.has(g.Week)) byWeek.set(g.Week, []);
          byWeek.get(g.Week).push(g);
        });
        setGamesByWeek(byWeek);
        setWeeks([...byWeek.keys()].sort((a, b) => weekNumber(a) - weekNumber(b)));

        const graded = new Set();
        standingsSnap.forEach((d) => { if (d.id !== "season" && d.data()?.graded) graded.add(d.id); });
        setGradedWeeks(graded);
      } catch (e) {
        console.error("We-Pick end-week fetch error:", e);
        setWeeks([]);
      }
    };
    fetchData();
  }, []);

  const selectedGames = selectedWeek ? gamesByWeek.get(selectedWeek) || [] : [];
  const notFinalCount = selectedGames.filter((g) => !wePickIsGameFinal(g)).length;
  const allFinal = selectedGames.length > 0 && notFinalCount === 0;
  const alreadyGraded = !!selectedWeek && gradedWeeks.has(selectedWeek);
  const canEnd = !!selectedWeek && allFinal && !alreadyGraded && !ending;

  const handleEndWeek = async () => {
    if (!canEnd) return;
    if (!window.confirm(`End ${selectedWeek}? This declares the winner, awards badges, and advances the default week for every user. This can't be undone from here.`)) return;
    setEnding(true);
    setMessage("");
    setSummary(null);
    try {
      const result = await gradeWeekClient(selectedWeek, selectedGames);
      setSummary(result);
      setGradedWeeks((prev) => new Set(prev).add(selectedWeek));

      const idx = weeks.indexOf(selectedWeek);
      const nextWeek = idx >= 0 && idx < weeks.length - 1 ? weeks[idx + 1] : null;
      if (nextWeek) {
        await setDoc(doc(db, "config", "wePick"), { currentWeekOverride: nextWeek, updatedAt: serverTimestamp() }, { merge: true });
      }
      setMessage(`${selectedWeek} ended.` + (nextWeek ? ` Default week advanced to ${nextWeek}.` : " No later week on the schedule to advance to."));
    } catch (e) {
      console.error("End week error:", e);
      setMessage("Failed to end the week — check console.");
    } finally {
      setEnding(false);
    }
  };

  return (
    <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          🏁 End We-Pick Week
        </div>
      </div>
      <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "10px" }}>
        {weeks === null ? (
          <LoadingSpinner label="Loading" size={20} minHeight="50px" />
        ) : (
          <>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>
              Declares the winner, awards badges (Sweep/Snipe/Top Dog/Immaculate), and advances everyone's default week — same result as waiting for Sunday morning's automatic grading, done right now instead.
            </div>
            <select
              value={selectedWeek}
              disabled={ending}
              onChange={(e) => { setSelectedWeek(e.target.value); setMessage(""); setSummary(null); }}
              style={{
                padding: "10px", borderRadius: "8px", border: "2px solid " + BLUE,
                fontWeight: 800, fontSize: "13px", color: BLUE, background: "#fff",
                cursor: ending ? "default" : "pointer",
              }}
            >
              <option value="">Select a week...</option>
              {weeks.map((w) => (
                <option key={w} value={w}>{w}{gradedWeeks.has(w) ? " — already graded" : ""}</option>
              ))}
            </select>
            {selectedWeek && !alreadyGraded && !allFinal && (
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#8a6300" }}>
                ⚠ {notFinalCount} game{notFinalCount !== 1 ? "s" : ""} in {selectedWeek} {notFinalCount !== 1 ? "aren't" : "isn't"} marked Final yet — mark every game Final in CFB Schedule first.
              </div>
            )}
            {alreadyGraded && (
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#666" }}>
                {selectedWeek} has already been graded.
              </div>
            )}
            <button
              onClick={handleEndWeek}
              disabled={!canEnd}
              style={{
                padding: "10px", borderRadius: "8px", border: "2px solid " + BLUE,
                background: canEnd ? BLUE : "#eee", color: canEnd ? "#fff" : "#999",
                fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.05em",
                cursor: canEnd ? "pointer" : "default",
              }}
            >
              {ending ? "Ending..." : "End Week & Advance"}
            </button>
            {summary && (
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#666" }}>
                {summary.qualified}/{summary.participants} qualified · top score {summary.topDogPoints ?? "—"} · {summary.badgesAwarded} user{summary.badgesAwarded !== 1 ? "s" : ""} earned a badge
              </div>
            )}
            {message && (
              <div style={{ fontSize: "11px", fontWeight: 800, color: message.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {message}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// config/home.mode ("offseason" | "inseason") — read by Home.js on every
// page load to decide which of the two actual designs to render. Flipping
// this here is instant and fully reversible; it never requires a code
// deploy in either direction.
function HomePageModeToggle() {
  const [mode, setMode] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    const fetchMode = async () => {
      try {
        const snap = await getDoc(doc(db, "config", "home"));
        setMode(snap.exists() && snap.data().mode === "inseason" ? "inseason" : "offseason");
      } catch (e) {
        console.error("Home mode fetch error:", e);
        setMode("offseason");
      }
    };
    fetchMode();
  }, []);

  const handleSet = async (next) => {
    if (next === mode || saving) return;
    setSaving(true);
    setSaveMessage("");
    try {
      await setDoc(doc(db, "config", "home"), { mode: next, updatedAt: serverTimestamp() });
      setMode(next);
      setSaveMessage(next === "inseason" ? "In-Season Home is now live." : "Off-Season Home is now live.");
    } catch (e) {
      console.error("Home mode save error:", e);
      setSaveMessage("Failed to update — check console.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          🏠 Home Page
        </div>
      </div>
      <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "10px" }}>
        {mode === null ? (
          <LoadingSpinner label="Loading" size={20} minHeight="50px" />
        ) : (
          <>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#666" }}>
              Which Home page design visitors currently see.
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              {[["offseason", "Off-Season"], ["inseason", "In-Season"]].map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => handleSet(key)}
                  disabled={saving}
                  style={{
                    flex: 1, padding: "10px", borderRadius: "8px",
                    border: "2px solid " + BLUE,
                    background: mode === key ? BLUE : "#fff",
                    color: mode === key ? "#fff" : BLUE,
                    fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.05em",
                    cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1,
                  }}
                >
                  {mode === key ? "✓ " : ""}{label}
                </button>
              ))}
            </div>
            {saveMessage && (
              <div style={{ fontSize: "11px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                {saveMessage}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function TvChannelsManager() {
  const [channels, setChannels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selected, setSelected] = useState(null); // { id, isNew } | full channel doc
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [logoCopyStatus, setLogoCopyStatus] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    const fetchChannels = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(collection(db, "tvChannels"));
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        data.sort((a, b) => (a.Name || "").localeCompare(b.Name || ""));
        setChannels(data);
      } catch (e) {
        console.error("Admin TV channels fetch error:", e);
        setChannels([]);
      } finally {
        setLoading(false);
      }
    };
    fetchChannels();
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter((c) => (c.Name || "").toLowerCase().includes(q));
  }, [channels, searchQuery]);

  const selectChannel = (c) => {
    setSelected(c);
    setFormState({ Short: c.Short || "", Logo: c.Logo || "", LogoDark: c.LogoDark || "" });
    setSaveMessage("");
    setLogoCopyStatus({});
    setConfirmDelete(false);
  };

  const startNewChannel = () => {
    setSelected({ id: null, isNew: true });
    setFormState({ Name: "", Short: "", Logo: "", LogoDark: "" });
    setSaveMessage("");
    setLogoCopyStatus({});
    setConfirmDelete(false);
  };

  const isNewChannel = selected?.isNew === true;

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  // Same clipboard-image-copy as TeamBrandingPane's own handleCopyImage —
  // duplicated rather than shared since that one is a closure over that
  // component's own logoCopyStatus setter.
  const handleCopyImage = (field, url) => {
    if (!url) return;
    setLogoCopyStatus((prev) => ({ ...prev, [field]: "copying" }));
    let clipboardPromise;
    try {
      clipboardPromise = navigator.clipboard.write([
        new window.ClipboardItem({ "image/png": loadImageAsPngBlob(url) }),
      ]);
    } catch (e) {
      clipboardPromise = Promise.reject(e);
    }
    clipboardPromise
      .then(() => setLogoCopyStatus((prev) => ({ ...prev, [field]: "copied" })))
      .catch((e) => {
        console.error("Copy image to clipboard failed:", e);
        setLogoCopyStatus((prev) => ({ ...prev, [field]: "failed" }));
      })
      .finally(() => {
        setTimeout(() => {
          setLogoCopyStatus((prev) => (prev[field] === "copying" ? prev : { ...prev, [field]: "idle" }));
        }, 2400);
      });
  };

  const handleSave = async () => {
    if (!selected || !formState) return;
    if (isNewChannel && !formState.Name?.trim()) {
      setSaveMessage("Failed: Channel name is required.");
      return;
    }
    setSaving(true);
    setSaveMessage("");
    try {
      const payload = {
        // Same immutable-after-creation rule as a school/NFL team's name
        // (see TeamBrandingPane's handleSave) — CFBScheduleSection
        // references channels by this exact string, so renaming one here
        // would silently orphan every game already pointed at it.
        ...(isNewChannel ? { Name: formState.Name.trim() } : {}),
        // The short form shown next to date/time on the schedule sidebars
        // (GameMarginSidebars.js) — e.g. "ESPN" stays "ESPN", but
        // "ACC Network" becomes "ACCN" so it doesn't crowd a narrow row.
        Short: (formState.Short || "").trim(),
        Logo: (formState.Logo || "").trim(),
        LogoDark: (formState.LogoDark || "").trim(),
        updatedAt: serverTimestamp(),
      };
      if (isNewChannel) {
        const ref = await addDoc(collection(db, "tvChannels"), payload);
        const newChannel = { id: ref.id, ...payload };
        setChannels((prev) => [...prev, newChannel].sort((a, b) => (a.Name || "").localeCompare(b.Name || "")));
        setSelected(newChannel);
        setSaveMessage("Channel created.");
      } else {
        await updateDoc(doc(db, "tvChannels", selected.id), payload);
        setChannels((prev) => prev.map((c) => (c.id === selected.id ? { ...c, ...payload } : c)));
        setSelected((prev) => (prev ? { ...prev, ...payload } : prev));
        setSaveMessage("Saved.");
      }
    } catch (e) {
      console.error("Admin TV channel save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteChannel = async () => {
    if (!selected || isNewChannel) return;
    setRemoving(true);
    try {
      await deleteDoc(doc(db, "tvChannels", selected.id));
      setChannels((prev) => prev.filter((c) => c.id !== selected.id));
      setSelected(null);
      setFormState(null);
    } catch (e) {
      console.error("Admin TV channel delete error:", e);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div>
      <div style={{ fontSize: "20px", fontWeight: 900, color: BLUE, marginBottom: "4px" }}>📺 TV Channels</div>
      <div style={{ fontSize: "12px", fontWeight: 700, color: "#888", marginBottom: "14px" }}>
        Logos referenced by CFB Schedule's "TV Channel" field and shown on each game's own page.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: "16px" }}>
        <div style={{ border: "2px solid #eee", borderRadius: "10px", overflow: "hidden", display: "flex", flexDirection: "column" }}>
          <div style={{ padding: "10px", borderBottom: "1px solid #eee" }}>
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search channels..."
              style={inputStyle}
            />
          </div>
          <div style={{ maxHeight: "560px", overflowY: "auto", flex: 1 }}>
            {loading ? (
              <div style={{ padding: "20px", textAlign: "center", color: "#999", fontSize: "13px" }}>Loading…</div>
            ) : filtered.length === 0 ? (
              <div style={{ padding: "20px", textAlign: "center", color: "#999", fontSize: "13px", fontStyle: "italic" }}>No channels found.</div>
            ) : (
              filtered.map((c) => (
                <div
                  key={c.id}
                  onClick={() => selectChannel(c)}
                  style={{
                    display: "flex", alignItems: "center", gap: "10px", padding: "10px 12px", cursor: "pointer",
                    background: selected?.id === c.id ? "#eaf1ff" : "#fff", borderBottom: "1px solid #f5f5f5",
                  }}
                >
                  <div style={{ width: "28px", height: "28px", borderRadius: "4px", ...CHECKER_BG, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                    {(c.LogoDark || c.Logo) ? (
                      <img src={c.LogoDark || c.Logo} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    ) : null}
                  </div>
                  <span style={{ fontWeight: 800, fontSize: "13px", color: BLUE }}>{c.Name || "Untitled"}</span>
                </div>
              ))
            )}
          </div>
          <button
            onClick={startNewChannel}
            style={{ width: "100%", padding: "12px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.04em", background: GOLD, color: "#fff", border: "none", cursor: "pointer" }}
          >
            + New Channel
          </button>
        </div>

        <div style={{ border: "2px solid #eee", borderRadius: "10px", padding: "16px" }}>
          {!selected || !formState ? (
            <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
              Click a channel from the list to edit its logos, or "+ New Channel" to add one.
            </div>
          ) : (
            <>
              <div style={{ fontWeight: 900, fontSize: "16px", color: BLUE, marginBottom: "14px" }}>
                {isNewChannel ? (formState.Name || "New Channel") : (selected.Name || "Edit Channel")}
              </div>
              <FieldGroup>
                {isNewChannel && (
                  <FieldRow label="Channel Name">
                    <input
                      value={formState.Name}
                      onChange={(e) => handleFieldChange("Name", e.target.value)}
                      placeholder="e.g. ACC Network"
                      style={inputStyle}
                    />
                  </FieldRow>
                )}
                {/* Editable anytime, unlike Name — nothing references a
                    channel by its Short form, so there's no orphan risk in
                    changing it later. */}
                <FieldRow label="Short Name (for schedule sidebars)">
                  <input
                    value={formState.Short}
                    onChange={(e) => handleFieldChange("Short", e.target.value)}
                    placeholder="e.g. ACCN"
                    style={inputStyle}
                  />
                </FieldRow>
                <LogoUrlField
                  label="Logo"
                  value={formState.Logo}
                  onChange={(v) => handleFieldChange("Logo", v)}
                  onCopy={() => handleCopyImage("Logo", formState.Logo)}
                  copyStatus={logoCopyStatus.Logo || "idle"}
                />
                <LogoUrlField
                  label="Logo (Dark)"
                  value={formState.LogoDark}
                  onChange={(v) => handleFieldChange("LogoDark", v)}
                  onCopy={() => handleCopyImage("LogoDark", formState.LogoDark)}
                  copyStatus={logoCopyStatus.LogoDark || "idle"}
                />
              </FieldGroup>

              <div style={{ display: "flex", gap: "10px", marginTop: "18px" }}>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  style={{
                    flex: 1, background: BLUE, color: "#fff", border: "none", borderRadius: "8px",
                    padding: "12px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase",
                    letterSpacing: "0.06em", cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1,
                  }}
                >
                  {saving ? "Saving..." : isNewChannel ? "Create Channel" : "Save Changes"}
                </button>
              </div>
              {saveMessage && (
                <div style={{ marginTop: "10px", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>
                  {saveMessage}
                </div>
              )}

              {!isNewChannel && (
                <div style={{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid #eee" }}>
                  {!confirmDelete ? (
                    <button
                      onClick={() => setConfirmDelete(true)}
                      style={{
                        width: "100%", background: "#fff", color: "#c0392b", border: "2px solid #c0392b",
                        borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px",
                        textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                      }}
                    >
                      Delete Channel
                    </button>
                  ) : (
                    <div style={{ border: "2px solid #c0392b", borderRadius: "8px", padding: "12px", background: "#fff5f5" }}>
                      <div style={{ fontSize: "12px", fontWeight: 800, color: "#c0392b", marginBottom: "10px" }}>
                        ⚠ Permanently delete {selected.Name || "this channel"}? Any game still pointed at it by name will just show no channel logo — this doesn't touch schedule26.
                      </div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <button
                          onClick={handleDeleteChannel}
                          disabled={removing}
                          style={{
                            flex: 1, background: "#c0392b", color: "#fff", border: "none", borderRadius: "6px",
                            padding: "9px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase",
                            cursor: removing ? "default" : "pointer", opacity: removing ? 0.6 : 1,
                          }}
                        >
                          {removing ? "Deleting…" : "Yes, Delete Permanently"}
                        </button>
                        <button
                          onClick={() => setConfirmDelete(false)}
                          style={{
                            flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd", borderRadius: "6px",
                            padding: "9px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", cursor: "pointer",
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Conference logos / award icons for the player page's Career Path
// accolades (utils/accoladeIcons.js): accoladeIcons/{kind}-{slug}. A
// conference's Name is how its all-conference lines spell it ("SEC" in
// "First-Team All-SEC"); an award's is the national award's name as ESPN
// lists it ("Heisman Trophy"), "All-American" (every All-America line) or
// "National Champion". Aliases catch other spellings. The list starts with
// the names in use (honors conferences / synced award names), so most rows
// just need an icon pasted in.
const ACCOLADE_CONFERENCES = ["AAC", "ACC", "Big 12", "Big Ten", "C-USA", "MAC", "Mountain West", "Pac-12", "SEC", "Sun Belt"];
const ACCOLADE_KINDS = {
  conference: { title: "🏟️ Conference Logos", noun: "Conference", blurb: "Shown next to a player's all-conference honors on their Career Path. The name must match the honor (\"SEC\" for \"First-Team All-SEC\").", placeholder: "e.g. Big Ten" },
  award: { title: "🏆 Award Icons", noun: "Award", blurb: "Shown next to national awards, All-America honors (\"All-American\") national titles (\"National Champion\") and the high school recruiting line (\"5-Star Recruit\", \"4-Star Recruit\", \"3-Star Recruit\") on a player's Career Path. \"Fallback\" is used for any line with no icon of its own.", placeholder: "e.g. Heisman Trophy" },
};
function AccoladeIconsManager({ kind }) {
  const cfg = ACCOLADE_KINDS[kind];
  const [saved, setSaved] = useState([]);
  const [known, setKnown] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selected, setSelected] = useState(null); // a row: { id, Name, …, isNew }
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [logoCopyStatus, setLogoCopyStatus] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const snap = await getDocs(query(collection(db, "accoladeIcons"), where("Kind", "==", kind)));
        let names = ACCOLADE_CONFERENCES;
        if (kind === "award") {
          // Season docs only (awards/_byAthlete has no season field).
          const aw = await getDocs(query(collection(db, "awards"), where("season", ">", 0))).catch(() => null);
          const set = new Set(["All-American", "National Champion", "5-Star Recruit", "4-Star Recruit", "3-Star Recruit", "Fallback"]);
          // Coach / contribution awards — no prospect wins them (also left
          // out of scripts/seedAccoladeIcons.js, which preloads the rest).
          const skip = /Teevens|Eddie Robinson|Broyles|Contributions/i;
          aw?.docs.forEach((d) => (d.data().awards || []).forEach((a) => { if (a.name && a.winners?.length && !skip.test(a.name)) set.add(a.name); }));
          names = [...set];
        }
        if (cancelled) return;
        setSaved(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setKnown(names);
      } catch (e) {
        console.error(`Admin accolade icons (${kind}) fetch error:`, e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [kind]);

  // Saved rows plus every in-use name without one yet; iconless rows first.
  const rows = useMemo(() => {
    const have = new Set(saved.map((r) => accoladeSlug(r.Name)));
    const all = [...saved, ...known.filter((n) => !have.has(accoladeSlug(n))).map((n) => ({ id: null, Name: n, isNew: true }))];
    const q = searchQuery.trim().toLowerCase();
    const hasIcon = (r) => (r.Logo || r.LogoDark ? 1 : 0);
    return all
      .filter((r) => !q || (r.Name || "").toLowerCase().includes(q))
      .sort((a, b) => hasIcon(a) - hasIcon(b) || (a.Name || "").localeCompare(b.Name || ""));
  }, [saved, known, searchQuery]);

  const openRow = (r) => {
    setSelected(r);
    setFormState({ Name: r.Name || "", Aliases: (r.Aliases || []).join(", "), Logo: r.Logo || "", LogoDark: r.LogoDark || "" });
    setSaveMessage("");
    setLogoCopyStatus({});
    setConfirmDelete(false);
  };

  // Same clipboard-image-copy as TvChannelsManager's.
  const handleCopyImage = (field, url) => {
    if (!url) return;
    setLogoCopyStatus((prev) => ({ ...prev, [field]: "copying" }));
    let clipboardPromise;
    try {
      clipboardPromise = navigator.clipboard.write([new window.ClipboardItem({ "image/png": loadImageAsPngBlob(url) })]);
    } catch (e) {
      clipboardPromise = Promise.reject(e);
    }
    clipboardPromise
      .then(() => setLogoCopyStatus((prev) => ({ ...prev, [field]: "copied" })))
      .catch((e) => { console.error("Copy image to clipboard failed:", e); setLogoCopyStatus((prev) => ({ ...prev, [field]: "failed" })); })
      .finally(() => setTimeout(() => setLogoCopyStatus((prev) => (prev[field] === "copying" ? prev : { ...prev, [field]: "idle" })), 2400));
  };

  const handleSave = async () => {
    if (!selected || !formState) return;
    const name = formState.Name.trim();
    if (!name) { setSaveMessage(`Failed: ${cfg.noun} name is required.`); return; }
    const id = selected.id || `${kind}-${accoladeSlug(name)}`;
    if (!selected.id && saved.some((r) => r.id === id)) { setSaveMessage(`Failed: ${name} already exists.`); return; }
    setSaving(true);
    setSaveMessage("");
    try {
      const payload = {
        Kind: kind, Name: name,
        Aliases: formState.Aliases.split(",").map((a) => a.trim()).filter(Boolean),
        Logo: formState.Logo.trim(), LogoDark: formState.LogoDark.trim(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, "accoladeIcons", id), payload, { merge: true });
      await indexIconRow(id, payload); // the player page reads this one doc
      const row = { id, ...payload };
      setSaved((prev) => [...prev.filter((r) => r.id !== id), row]);
      setSelected(row);
      setSaveMessage("Saved.");
    } catch (e) {
      console.error("Admin accolade icon save error:", e);
      setSaveMessage("Failed to save — check console.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selected?.id) return;
    try {
      await deleteDoc(doc(db, "accoladeIcons", selected.id));
      await unindexIconRow(selected.id).catch(() => {}); // no index yet: nothing to drop
      setSaved((prev) => prev.filter((r) => r.id !== selected.id));
      setSelected(null);
      setFormState(null);
    } catch (e) {
      console.error("Admin accolade icon delete error:", e);
      setSaveMessage("Failed to delete — check console.");
    }
  };

  const isSelected = (r) => !!selected && (r.id ? selected.id === r.id : !selected.id && selected.Name === r.Name);

  return (
    <div>
      <div style={{ fontSize: "20px", fontWeight: 900, color: BLUE, marginBottom: "4px" }}>{cfg.title}</div>
      <div style={{ fontSize: "12px", fontWeight: 700, color: "#888", marginBottom: "14px" }}>{cfg.blurb}</div>
      <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: "16px" }}>
        <div style={{ border: "2px solid #eee", borderRadius: "10px", overflow: "hidden", display: "flex", flexDirection: "column" }}>
          <div style={{ padding: "10px", borderBottom: "1px solid #eee" }}>
            <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={`Search ${cfg.noun.toLowerCase()}s...`} style={inputStyle} />
          </div>
          <div style={{ maxHeight: "460px", overflowY: "auto", flex: 1 }}>
            {loading ? (
              <div style={{ padding: "20px", textAlign: "center", color: "#999", fontSize: "13px" }}>Loading…</div>
            ) : rows.length === 0 ? (
              <div style={{ padding: "20px", textAlign: "center", color: "#999", fontSize: "13px", fontStyle: "italic" }}>Nothing found.</div>
            ) : rows.map((r) => {
              const img = r.Logo || r.LogoDark;
              return (
                <div
                  key={r.id || `new-${r.Name}`}
                  onClick={() => openRow(r)}
                  style={{ display: "flex", alignItems: "center", gap: "10px", padding: "10px 12px", cursor: "pointer", background: isSelected(r) ? "#eaf1ff" : "#fff", borderBottom: "1px solid #f5f5f5" }}
                >
                  <div style={{ width: "28px", height: "28px", borderRadius: "4px", ...CHECKER_BG, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                    {img ? <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} /> : null}
                  </div>
                  <span style={{ fontWeight: 800, fontSize: "13px", color: img ? BLUE : "#999" }}>{r.Name}</span>
                  {!img && <span style={{ marginLeft: "auto", fontSize: "9px", fontWeight: 900, color: "#bbb", textTransform: "uppercase", whiteSpace: "nowrap" }}>No icon</span>}
                </div>
              );
            })}
          </div>
          <button
            onClick={() => openRow({ id: null, Name: "", isNew: true, blank: true })}
            style={{ width: "100%", padding: "12px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.04em", background: GOLD, color: "#fff", border: "none", cursor: "pointer" }}
          >
            + New {cfg.noun}
          </button>
        </div>

        <div style={{ border: "2px solid #eee", borderRadius: "10px", padding: "16px" }}>
          {!selected || !formState ? (
            <div style={{ padding: "30px 20px", textAlign: "center", color: "#999", fontWeight: 700, fontSize: "13px" }}>
              Click a {cfg.noun.toLowerCase()} to set its icon, or "+ New {cfg.noun}" to add one.
            </div>
          ) : (
            <>
              <div style={{ fontWeight: 900, fontSize: "16px", color: BLUE, marginBottom: "14px" }}>
                {formState.Name || `New ${cfg.noun}`}
              </div>
              <FieldGroup>
                {/* Name is fixed once saved (it's the doc id and the match key). */}
                {selected.blank && (
                  <FieldRow label={`${cfg.noun} Name`}>
                    <input value={formState.Name} onChange={(e) => setFormState((p) => ({ ...p, Name: e.target.value }))} placeholder={cfg.placeholder} style={inputStyle} />
                  </FieldRow>
                )}
                <FieldRow label="Other spellings (comma-separated)">
                  <input value={formState.Aliases} onChange={(e) => setFormState((p) => ({ ...p, Aliases: e.target.value }))} placeholder={kind === "conference" ? "e.g. American Athletic" : "e.g. Heisman"} style={inputStyle} />
                </FieldRow>
                <LogoUrlField label="Icon" value={formState.Logo} onChange={(v) => setFormState((p) => ({ ...p, Logo: v }))} onCopy={() => handleCopyImage("Logo", formState.Logo)} copyStatus={logoCopyStatus.Logo || "idle"} />
                <LogoUrlField label="Icon (Dark)" value={formState.LogoDark} onChange={(v) => setFormState((p) => ({ ...p, LogoDark: v }))} onCopy={() => handleCopyImage("LogoDark", formState.LogoDark)} copyStatus={logoCopyStatus.LogoDark || "idle"} />
              </FieldGroup>
              <button
                onClick={handleSave}
                disabled={saving}
                style={{ width: "100%", marginTop: "18px", background: BLUE, color: "#fff", border: "none", borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1 }}
              >
                {saving ? "Saving..." : "Save"}
              </button>
              {saveMessage && (
                <div style={{ marginTop: "10px", fontSize: "12px", fontWeight: 800, color: saveMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32" }}>{saveMessage}</div>
              )}
              {selected.id && (
                <div style={{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid #eee" }}>
                  {!confirmDelete ? (
                    <button onClick={() => setConfirmDelete(true)} style={{ width: "100%", background: "#fff", color: "#c0392b", border: "2px solid #c0392b", borderRadius: "8px", padding: "10px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer" }}>
                      Delete {cfg.noun}
                    </button>
                  ) : (
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button onClick={handleDelete} style={{ flex: 1, background: "#c0392b", color: "#fff", border: "none", borderRadius: "6px", padding: "9px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", cursor: "pointer" }}>Yes, Delete</button>
                      <button onClick={() => setConfirmDelete(false)} style={{ flex: 1, background: "#fff", color: "#666", border: "2px solid #ddd", borderRadius: "6px", padding: "9px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", cursor: "pointer" }}>Cancel</button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminPanel() {
  const { user } = useAuth();
  // ?section=<key> opens that section — Stream Manager's YouTube sign-in
  // returns to /admin?section=streams — or the tab a moved one became
  // (MOVED_SECTIONS: YouTube Analytics' ?section=youtube).
  const [opened] = useState(() => {
    const k = new URLSearchParams(window.location.search).get("section");
    if (MOVED_SECTIONS[k]) return { section: MOVED_SECTIONS[k][0], tab: MOVED_SECTIONS[k][1] };
    // No section asked for: a phone opens Go, anything wider Players.
    const fallback = typeof window !== "undefined" && window.innerWidth < 768 ? "go" : "players";
    return { section: SECTIONS.some((s) => s.key === k) ? k : fallback, tab: null };
  });
  const [activeSection, setActiveSection] = useState(opened.section);
  // A player opened in the Film Manager from Videos → Portal Videos; the Videos tab goes back to that list, any other tab clears him.
  const [filmWho, setFilmWho] = useState(null);
  const [unreadRequestCount, setUnreadRequestCount] = useState(0);

  // ── Sidebar badge for the Requests section — lives up here (not inside
  // RequestsSection itself) so the count is visible without ever having to
  // open that section. Refetches on every activeSection change rather than
  // just once on mount: that's what catches the count dropping back to 0
  // right after a visit to Requests, since RequestsSection marks everything
  // it just loaded as read (see its own effect) the moment it's viewed. ──
  useEffect(() => {
    const fetchUnread = async () => {
      try {
        const [prSnap, urSnap] = await Promise.all([
          getDocs(collection(db, "playerRequests")),
          getDocs(collection(db, "userReports")),
        ]);
        const unread = [...prSnap.docs, ...urSnap.docs].filter((d) => d.data().read !== true).length;
        setUnreadRequestCount(unread);
      } catch (e) {
        console.error("Admin unread-requests count error:", e);
      }
    };
    fetchUnread();
  }, [activeSection]);

  return (
    <>
      <Helmet>
        <title>Admin | We-Draft.com</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div style={{ maxWidth: "1400px", margin: "0 auto", padding: "24px 24px 80px", fontFamily: "'Arial Black', Arial, sans-serif" }}>
        {/* Header, as /profile's: the title, who's signed in, then the
            sections as tabs — the whole width below is the section's. */}
        <div style={{ position: "relative", overflow: "hidden", borderRadius: "18px", background: "linear-gradient(120deg, #062a55 0%, #0055a5 70%, #1f74c8 100%)", color: "#fff", padding: "22px 26px 0", boxShadow: "0 10px 30px rgba(0,40,90,.18)" }}>
          <span aria-hidden="true" style={{ position: "absolute", right: "-10px", top: "6px", font: "italic 900 92px/1 Arial, sans-serif", color: "rgba(255,255,255,.06)", pointerEvents: "none", whiteSpace: "nowrap" }}>We-Draft.com</span>
          <div style={{ position: "relative" }}>
            <div style={{ fontSize: "26px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.04em", lineHeight: 1.1 }}>
              Admin Panel
            </div>
            <div style={{ fontSize: "13px", fontWeight: 700, color: "rgba(255,255,255,.75)", marginTop: "4px", fontFamily: "Arial, sans-serif" }}>
              Signed in as {user?.email || "—"}
            </div>
          </div>
          <AdminTabs active={activeSection} setActive={(k) => { if (k !== "videos") setFilmWho(null); setActiveSection(k); }} badgeCounts={{ requests: unreadRequestCount }} />
        </div>

        <div style={{ marginTop: "22px" }}>
          <div>
            {activeSection === "go" && <AdminGo />}
            {activeSection === "players" && <PlayerDataSection />}
            {activeSection === "videos" && <VideosSection initialTab={filmWho ? "portalvideos" : opened.section === "videos" ? opened.tab : null} onOpenFilm={(p) => { setFilmWho(p); setActiveSection("film"); }} />}
            {activeSection === "film" && <FilmManager start={filmWho} />}
            {activeSection === "content" && <ContentSection initialTab={opened.section === "content" ? opened.tab : null} />}
            {activeSection === "social" && <AdminSocial />}
            {activeSection === "analytics" && <AnalyticsSection />}
            {activeSection === "coaches" && <AdminCoachHistory />}
            {activeSection === "cfbschedule" && <CFBScheduleSection />}
            {activeSection === "events" && <AdminEvents />}
            {activeSection === "requests" && <RequestsSection />}
            {activeSection === "users" && <UsersSection />}
            {activeSection === "email" && <div style={{ maxWidth: 820 }}><AdminWeeklyEmail /><AdminSubscribers /><AdminEmail /></div>}
            {activeSection === "talk" && <AdminTalkReports />}
            {activeSection === "sim" && <Suspense fallback={<div style={{ color: "#9fb0c8" }}>Loading Football Sim…</div>}><FootballSimAdmin /></Suspense>}
            {activeSection === "weu" && <AdminWeU />}
            {activeSection === "streams" && <AdminStreamManager />}
            {activeSection === "sync" &&<ComingSoonPane label="Sync / System Status" />}
            {activeSection === "ads" && <AdminAdsManager />}
            {activeSection === "money" && <MoneySection initialTab={opened.section === "money" ? opened.tab : null} />}
            {activeSection === "creators" && <AdminCreators />}
            {activeSection === "print" && <AdminPrint />}
          </div>
        </div>
      </div>
    </>
  );
}