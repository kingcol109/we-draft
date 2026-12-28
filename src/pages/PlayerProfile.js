// src/pages/PlayerProfile.js
import { useParams, useNavigate, Link } from "react-router-dom";
import { useEffect, useMemo, useState, useRef } from "react";
import ReactDOM from "react-dom";
import Logo1 from "../assets/Logo1.png";
import HomageLogo from "../assets/homagelogo-sm.png"; // small copy: shown <=12px tall (full size stays for AdminSideGraphics)
import WatchLogo from "../assets/watchlogo.png";
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  documentId,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { cfbdPlayerFor, setLivePlayerFollow } from "../utils/liveFollowSync";
import { getSiteSnapshot, fetchAds, fetchCfbAds, fetchAdTeamLogos } from "../utils/siteSnapshots";
import { loadWeeklyMockSummary, weeklyMockPlayerTitle, weeklyYearHref, hasTeamPages, WEEKLY_YEARS } from "../utils/weeklyMockNews";
import { riserNewsItem } from "../utils/risers";
import { hubNewsItem, agoLabel } from "../utils/playerHubs";
import { portalNewsItem } from "../utils/portalNews";
import { fetchPortalBoard, fetchPortalLocks, fetchPortalManual, starsWithLocks } from "../utils/portalData";
import TransferStars from "../components/TransferStars";
import { perfNewsItem } from "../utils/seniorBowlPerf";
import { eventNewsItems } from "../utils/events";
import { classIntroNewsItem } from "../utils/classIntro";
import { NflTeamPicker, useMarginAdFit } from "../components/MarginAds";
import AdBanner, { MobileAdCard, MOBILE_AD_HEIGHT } from "../components/AdBanner";
import { useAdFree } from "../utils/adFree";
import AdSlot from "../ads/AdSlot";
import { homageRetired } from "../ads/adRuntime";
import MarginSlots from "../ads/MarginSlots";
import GetMorePlus, { PlusNudge } from "../components/PlusPitch";
import { claimPlusNudge } from "../utils/plusNudge";
import { showsPlusPitch } from "../utils/membership";
import { takePlayerBySlug, takeSchoolByName } from "../utils/playerPrefetch";
import { STAT_METRICS, readMetric, percentileFromTable } from "../utils/historicalStats";
import { useAuth } from "../context/AuthContext";
import LoadingSpinner from "../components/LoadingSpinner";
import PlayerHeaderShell from "../components/PlayerHeaderShell";
import { useMobileStuckPageWatchdog } from "../hooks/useMobileStuckPageWatchdog";
import VerifiedNameBadge from "../components/VerifiedNameBadge";
// 2026 season stats + game log from the linked CFBD player (right column).
import PlayerStatsCard from "../components/PlayerStatsCard";
// The Stats tab: ESPN season-by-season and game logs (players with an ESPN id).
import PlayerEspnStats from "../components/PlayerEspnStats";
// "Playing now" + Follow Live while the player's team is on the field.
import PlayerLiveCard, { LivePill, usePlayerLiveGame } from "../components/PlayerLiveCard";
import SimAdCard from "../components/draftSim/SimAdCard";
import { Helmet } from "react-helmet-async";
import ShareTextButton from "../components/ShareTextButton";
import PlayerEvalGraphic from "../components/PlayerEvalGraphic";
import { claimSharePrompt } from "../utils/sharePrompt";
import confetti from "canvas-confetti";


// ── Trend icons — Breakout/On Fire use these custom images sitewide now
// instead of the ⚡/🔥 emoji glyphs (Up keeps its ▲ triangle text). ──
import BreakoutIcon from "../assets/breakout1.png";
import OnFireIcon from "../assets/onfire.png";
import { fetchTeammateVideos } from "../components/PlayerSidebars";
import { canonicalEvalData } from "../utils/evaluationCopies";
import { isPlus } from "../utils/plus";
import { buildPlayerMetaDescription } from "../utils/playerMetaDescription";
import PlayerQuickFacts, { exactAge } from "../components/player/PlayerQuickFacts";
import PlayerVideoPlayer from "../components/player/PlayerVideoPlayer";
import { useClassVideo } from "../utils/video/classVideosData";
import { videoTestOn } from "../utils/mediavineVideo";
import { classSnapshotRanks } from "../utils/classRanks";
import { readableOn, textOn } from "../utils/teamColors";
import { communityAverage, gradeCounts } from "../utils/gradeWindow";
import { eligibilityInfo } from "../utils/eligibility";
import PlayerEligibilityInfo, { playerAnswers } from "../components/PlayerEligibilityInfo";
import PlayerTalk from "../components/player/PlayerTalk";
import { MobileHero, MobileStatStrip, MobileTabBar, SwipePanel, MobileScouting, MobileSection, MobileDock, MobileSheet, mobileRoundBtn } from "../components/player/PlayerMobileLayout";
import { readMobileV2 } from "../utils/mobileV2";
import { usePreviewMode } from "../utils/previewLinks";
import { PUBLIC_PROSPECT_YEARS } from "../utils/prospectYears";
import { buildPlayerTitle, buildPlayerSummary } from "../utils/playerSeoText";
import { FBS_CONFERENCES, portalTeamSlug } from "../utils/portalTeams";
import { moveOfPlayer } from "../utils/portalCommits";
import { PITCH_STRENGTHS } from "../components/PitchGraphic";
import { lateGamesFor } from "../utils/postseasonGames";

// ── Grade lock: 2026 prospects only, locked at 8PM ET April 23rd 2026 ────────
const GRADE_LOCK_DATE = new Date("2026-04-23T20:00:00-04:00");

// ── Sidebar list caps ──────────────────────────────────────────────────────
const DRAFT_CLASS_LIMIT = 20;
const SIDEBAR_NEWS_LIMIT = 8;

function sanitizeImgur(url) {
  if (!url) return "";
  if (/^https?:\/\/i\.imgur\.com\/.+\.(png|jpe?g|gif|webp)$/i.test(url)) return url;
  // imgur.com/ID.png (no i.) — most stored logos — only redirects to the
  // i.imgur.com file, an extra round trip per image; go there directly.
  const fileMatch = url.match(/^https?:\/\/imgur\.com\/([A-Za-z0-9]+\.(png|jpe?g|gif|webp))$/i);
  if (fileMatch) return `https://i.imgur.com/${fileMatch[1]}`;
  const singleMatch = url.match(/^https?:\/\/imgur\.com\/(?!a\/|gallery\/)([A-Za-z0-9]+)$/i);
  if (singleMatch) return `https://i.imgur.com/${singleMatch[1]}.png`;
  if (/^https?:\/\/imgur\.com\/(a|gallery)\//i.test(url)) return "";
  return url;
}
function sanitizeGoogleDrive(url) {
  if (!url) return "";
  const m = url.match(/https?:\/\/drive\.google\.com\/file\/d\/([^/]+)\//i);
  if (m) return `https://drive.google.com/uc?export=download&id=${m[1]}`;
  return url;
}
function sanitizeUrl(url) {
  let u = (url || "").trim();
  if (!u) return "";
  if (u.includes("imgur.com")) u = sanitizeImgur(u);
  if (u.includes("drive.google.com")) u = sanitizeGoogleDrive(u);
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u;
}

// Video thumbnails are often full 1920x1080 PNGs (1.5MB+) shown ~230px wide;
// imgur's "l" variant (640px JPEG) of the same image is a few dozen KB.
// Hash-style ids are 5 or 7 chars — anything else is left alone.
function thumbUrl(url) {
  const u = sanitizeUrl(url);
  const m = u.match(/^https:\/\/i\.imgur\.com\/([A-Za-z0-9]{5}|[A-Za-z0-9]{7})\.(png|jpe?g)$/i);
  return m ? `https://i.imgur.com/${m[1]}l.jpg` : u;
}

// Search crawlers: Prerender.io's renderer (middleware.js sends Google and
// Bing through it) or a bot rendering the page itself.
const IS_CRAWLER = typeof navigator !== "undefined" && /prerender|googlebot|bingbot|applebot|yandex|baiduspider/i.test(navigator.userAgent || "");

const SITE_BLUE = "#0055a5";
const SITE_GOLD = "#f6a21d";

// ── Extracts a YouTube video ID out of any of the URL shapes a `videos`
// collection doc's own Video field (AdminPanel.js VideosSection) might
// actually contain — a Short link (youtube.com/shorts/ID), a normal watch
// link (youtube.com/watch?v=ID, with or without a timestamp/playlist tacked
// on), a shortened youtu.be/ID link, or an already-bare embed URL
// (youtube.com/embed/ID). Returns "" for anything else (a non-YouTube URL,
// or a malformed one) so the caller can fall back to just opening the raw
// link instead of trying to embed it. Used by watchClips/WatchButton below
// (the hero toolbar's "▶ Watch" button/popover). ──
function extractYouTubeId(url) {
  if (!url) return "";
  const patterns = [
    /youtube\.com\/shorts\/([A-Za-z0-9_-]{6,})/,
    /youtube\.com\/embed\/([A-Za-z0-9_-]{6,})/,
    /[?&]v=([A-Za-z0-9_-]{6,})/,
    /youtu\.be\/([A-Za-z0-9_-]{6,})/,
  ];
  for (const re of patterns) {
    const m = url.match(re);
    if (m) return m[1];
  }
  return "";
}

// ── Measurement display formatting — mirrors AdminPanel.js's own
// decompose*/format*Display helpers (EIGHTHS_FRACTION_LABEL included) for
// the same feet/inches/eighths math, duplicated here since this page never
// imported that admin-only module. Height is usually already stored as a
// clean "F'I\"" string (AdminPanel.js's own picker writes it that way), but
// a handful of bulk-imported records — mostly 2026's — have a leftover
// decimal in the inches slot instead (6'2.5" instead of 6'2 1/2"); Arm
// Length/Hand Size/Wingspan/Broad are stored as plain decimal inches with
// no formatting applied at all yet. Each formatter below only touches the
// shape it's meant to fix — an already-clean value (whole inches, or
// anything already containing a "/" or '"') passes through untouched. ──
const EIGHTHS_FRACTION_LABEL = { 0: "", 1: "1/8", 2: "1/4", 3: "3/8", 4: "1/2", 5: "5/8", 6: "3/4", 7: "7/8" };
function decimalToEighths(num) {
  const whole = Math.floor(num);
  let eighths = Math.round((num - whole) * 8);
  let wholeAdj = whole;
  if (eighths === 8) { eighths = 0; wholeAdj += 1; }
  return { whole: wholeAdj, eighths };
}
function formatHeightForDisplay(raw) {
  if (!raw) return raw;
  const s = String(raw).trim();
  const m = s.match(/^(\d+)'(\d+(?:\.\d+)?)"?$/);
  if (!m) return s; // not the expected "F'I"" shape — show as-is rather than guess
  const inchesNum = parseFloat(m[2]);
  if (Number.isInteger(inchesNum)) return s; // already whole inches, nothing to fix
  const { whole, eighths } = decimalToEighths(inchesNum);
  const frac = EIGHTHS_FRACTION_LABEL[eighths];
  return `${m[1]}'${whole}${frac ? " " + frac : ""}"`;
}
function formatInchesForDisplay(raw) {
  if (!raw) return raw;
  const s = String(raw).trim();
  if (s.includes('"') || s.includes("/")) return s; // already formatted
  const num = parseFloat(s);
  if (isNaN(num)) return s;
  const { whole, eighths } = decimalToEighths(num);
  const frac = EIGHTHS_FRACTION_LABEL[eighths];
  return `${whole}${frac ? " " + frac : ""}"`;
}
// Vertical: inches with an inch mark — 34 -> 34", 34.5 -> 34.5" (a trailing
// .0 dropped; an inch mark already in the stored value isn't doubled).
// Same display the comparison page uses (STAT_METRICS' vertical suffix).
function formatVerticalForDisplay(raw) {
  if (raw == null || raw === "") return "";
  const num = parseFloat(String(raw).replace(/"/g, ""));
  if (isNaN(num)) return String(raw);
  return `${Number(num.toFixed(1))}"`;
}
function formatFeetInchesForDisplay(raw) {
  if (!raw) return raw;
  const s = String(raw).trim();
  if (s.includes('"') || s.includes("'")) return s; // already formatted
  const num = parseFloat(s);
  if (isNaN(num)) return s;
  const total = Math.round(num);
  return `${Math.floor(total / 12)}'${total % 12}"`;
}

// Same drift/spotlight treatment as TeamPage.js's and GamePage.js's own
// heroes (each page injects its own copy since CSS-in-JS here is scoped
// per-component, not shared) — gives the player hero panel below the same
// "family" feel as those two instead of the old flat color1 bar.
const PLAYER_HERO_STYLE = `
  @keyframes wdPlayerHeroDrift {
    0%   { transform: translate(0, 0); }
    100% { transform: translate(-80px, -46px); }
  }
  @keyframes wdPlayerHeroSpotlight {
    0%, 100% { opacity: 0.7; }
    50%      { opacity: 1; }
  }
`;

// ── Modern look — /live's design language on a light page: team colors
// only in the hero (everything below is site blue/gold), 1px hairlines
// instead of 2–3px borders, one radius scale (10 / 14 / pill), compact
// left-anchored blue headers, outline-by-default pills, no sub-10px text,
// clickable headers underlined instead of arrowed. Scoped under .wdm
// and layered over the existing inline styles (hence !important), so it
// only applies where the root carries .wdm — see `modern` below. ──
const MODERN_STYLE = `
  .wdm {
    --ink: #0f1b2d; --ink-2: #33415a; --ink-3: #5b6b84; --ink-4: #8a97ab;
    --line: #e3e8ef; --line-2: #eef1f5; --soft: #f7f9fc;
  }
  body:has(.wdm) { background: #f4f6f9; }
  .wdm .wdm-hero { border: 1px solid var(--line) !important; border-radius: 16px !important; background: #fff; }
  .wdm .wdm-stripe { display: none !important; }

  /* hero toolbar: outlined pills, filled only when active; Evaluate is the one gold CTA */
  .wdm .wdm-tb, .wdm .wd-watch-btn {
    border: 1px solid rgba(255,255,255,0.4) !important; border-radius: 999px !important;
    font-size: 14px !important; font-weight: 800 !important; padding: 8px 16px !important;
    transition: background 0.15s, border-color 0.15s !important;
  }
  .wdm .wdm-tb:not(.on), .wdm .wd-watch-btn { background: rgba(255,255,255,0.06) !important; }
  .wdm .wdm-tb:not(.on):hover, .wdm .wd-watch-btn:hover { border-color: #fff !important; background: rgba(255,255,255,0.14) !important; opacity: 1 !important; }
  .wdm .wd-watch-btn { animation: none !important; }
  .wdm .wdm-tb-primary { border-color: rgba(255,255,255,0.6) !important; }
  .wdm .wdm-tb-primary:hover { filter: brightness(1.1); }
  .wdm .wdm-pospill { border: 1px solid rgba(255,255,255,0.45) !important; background: rgba(255,255,255,0.1) !important; }
  .wdm .wdm-hero h1 { letter-spacing: -0.005em !important; }

  /* measurables */
  .wdm .wdm-stats { padding-top: 14px !important; padding-bottom: 18px !important; }
  .wdm .wdm-pill { border-radius: 10px !important; transition: background 0.15s, border-color 0.15s !important; }
  .wdm .wdm-pill { border-width: 1px !important; }
  .wdm .wdm-pill { font-variant-numeric: tabular-nums; }
  .wdm .wdm-pill:not(.on) .wdm-pill-l { color: var(--ink-4) !important; }
  .wdm .wdm-noshadow { box-shadow: none !important; }
  .wdm .wdm-updated { font-style: normal !important; color: var(--ink-4) !important; }

  /* section titles: a quiet eyebrow, not a 22px banner + rule */
  .wdm .wdm-sectitle { color: ${SITE_BLUE} !important; font-size: 14px !important; letter-spacing: 0.14em !important; margin: 0 0 12px 2px !important; }
  .wdm .wdm-secbar { display: none !important; }

  /* cards */
  .wdm .wdm-card { border: 1px solid var(--line) !important; border-radius: 14px !important; background: #fff; }
  .wdm .wdm-card [style*="border-right: 1px solid rgb(229, 231, 235)"] { border-right-color: var(--line-2) !important; }
  .wdm .wdm-card [style*="border-bottom: 1px solid rgb(229, 231, 235)"] { border-bottom-color: var(--line-2) !important; }
  /* card headers: site blue + white text, compact and left-anchored */
  .wdm .wdm-cardhead { padding: 10px 16px !important; }
  .wdm .wdm-cardhead .text-white, .wdm .wdm-cardhead > div:first-child { font-size: 14px !important; letter-spacing: 0.08em !important; }
  .wdm .wdm-cardhead-d { color: rgba(255,255,255,0.75) !important; font-size: 13px !important; }
  .wdm .wdm-cardhead img { height: 20px !important; }

  /* in-card headings → eyebrows; list items → sentence case, lighter */
  .wdm .wdm-h { border-bottom: 0 !important; font-size: 12px !important; letter-spacing: 0.14em !important; padding-bottom: 0 !important; }
  .wdm .wdm-item { color: var(--ink) !important; }
  .wdm .wdm-item + div, .wdm [style*="border-bottom: 1px solid rgb(240, 240, 240)"] { border-color: var(--line-2) !important; }
  .wdm .wdm-rank { color: var(--ink-2) !important; font-weight: 700 !important; font-variant-numeric: tabular-nums; }
  .wdm .wdm-grade { border: 0 !important; border-radius: 12px !important; }

  /* evaluation form */
  .wdm .wdm-form select, .wdm .wdm-form textarea, .wdm .wdm-form details {
    border: 1px solid #d5dce6 !important; border-radius: 10px !important; font-weight: 600 !important; background: #fff;
  }
  .wdm .wdm-form select:focus, .wdm .wdm-form textarea:focus { outline: none; border-color: var(--c1) !important; box-shadow: 0 0 0 3px color-mix(in srgb, var(--c1) 18%, transparent); }
  .wdm .wdm-form details summary { border-radius: 10px; }
  .wdm .wdm-form button { border-radius: 999px !important; }
  .wdm .wdm-btn-primary { background: var(--c1) !important; border: 1px solid var(--c1) !important; color: #fff !important; border-radius: 999px !important; box-shadow: none !important; }
  .wdm .wdm-btn-ghost { background: #fff !important; border: 1px solid var(--line) !important; color: var(--ink-2) !important; border-radius: 999px !important; transition: border-color 0.15s, color 0.15s !important; }
  .wdm .wdm-btn-ghost:hover { border-color: var(--c1) !important; color: var(--c1) !important; opacity: 1 !important; }

  /* sidebars: site-blue header, compact and left-anchored */
  .wdm .wdm-col > .rounded-lg { border: 1px solid var(--line) !important; border-radius: 14px !important; background: #fff; }
  .wdm .wdm-col > .rounded-lg > div:first-child { padding: 12px 16px !important; text-align: left !important; }
  .wdm .wdm-col > .rounded-lg > div:first-child h2,
  .wdm .wdm-col > .rounded-lg > div:first-child h2 a { color: #fff !important; font-size: 13px !important; letter-spacing: 0.14em !important; text-align: left !important; }
  .wdm .wdm-col > .rounded-lg > div:nth-child(2) { display: none !important; }
  /* clickable headers: underline, no arrow */
  .wdm .wdm-col > .rounded-lg > div:first-child h2 a span { display: none !important; }
  .wdm .wdm-col > .rounded-lg > div:first-child h2 a { text-decoration: underline !important; text-underline-offset: 4px; text-decoration-thickness: 2px; text-decoration-color: rgba(255,255,255,0.55) !important; }
  .wdm .wdm-col > .rounded-lg > div:first-child h2 a:hover { text-decoration-color: #fff !important; }
  .wdm .wdm-sidelink { background: var(--soft) !important; color: ${SITE_BLUE} !important; border-bottom: 1px solid var(--line-2) !important; font-size: 12px !important; }
  .wdm .wdm-sidelink:hover { background: #eef3fa !important; }
  .wdm .wdm-col > .rounded-lg button { background: var(--soft) !important; color: ${SITE_BLUE} !important; border-top: 1px solid var(--line-2) !important; }
  .wdm .wdm-col > .rounded-lg button:hover { background: #eef3fa !important; }
  .wdm .wd-trend2-chip { border: 1px solid var(--line) !important; animation: none !important; box-shadow: none !important; }
  .wdm .wd-trend2-chip-self { border-color: ${SITE_GOLD} !important; }
  .wdm .wd-trend2-chip:not(:hover) .wd-trend2-name { color: var(--ink) !important; }
  .wdm .wd-trend2-name { font-size: 15px !important; font-weight: 800 !important; }
  .wdm .wd-trend2-sub { color: var(--ink-3) !important; font-size: 12px !important; }
  .wdm .wd-trend2-chip:hover .wd-trend2-sub { color: rgba(255,255,255,0.85) !important; }
  .wdm .wdm-vtitle { text-transform: none !important; letter-spacing: 0 !important; font-weight: 800 !important; font-size: 14px !important; }
  .wdm .wdm-ntitle { text-transform: none !important; letter-spacing: 0 !important; font-weight: 700 !important; font-size: 14px !important; line-height: 1.35 !important; color: var(--ink) !important; }
  .wdm .wdm-date { border: 1px solid var(--line) !important; border-radius: 8px !important; }
  .wdm .wdm-date > div:first-child { background: var(--soft) !important; padding: 2px 0 !important; }
  .wdm .wdm-date > div:first-child span { color: var(--ink-4) !important; font-size: 10px !important; }
  .wdm .wdm-date > div:last-child span { color: var(--ink) !important; font-variant-numeric: tabular-nums; }

  /* no text under 10px */
  .wdm [style*="font-size: 6px"], .wdm [style*="font-size: 6.5px"], .wdm [style*="font-size: 7px"] { font-size: 9px !important; }
  .wdm [style*="font-size: 8px"] { font-size: 10px !important; }
  .wdm [style*="font-size: 9px"] { font-size: 11px !important; }
`;

// ── Trend → visual treatment. badgeBg/badgeBorder are the trend's own
// colors — badgeBg fills the Top 5 Trending sidebar chip on hover (and
// the small inline icon before the name), badgeBorder strokes the chip's
// logo box — matching the header trend badges (see the "On Fire" /
// "Breakout" / "Trending Up" tags further down) so a player's trend reads
// consistently everywhere it shows up. Breakout/On Fire use the custom
// iconImg assets (see the imports above) instead of an emoji glyph — Up
// keeps its ▲ triangle text, no iconImg. On Fire's whole palette is red
// (#ff0000-based) now, not its old orange/yellow. ──
const TREND_STYLE = {
  up: {
    icon: "▲", label: "Up",
    badgeBg: "#16a34a", badgeBorder: "#0f6e33",
    boxBorder: "#bdf0cf",
    // Top 5 Trending sidebar chip's own ambient glow — a quieter, slower
    // version of this same trend's header-tag glow (wd-trendup-tag etc.
    // further down), so a chip reads as "trending up" even before you
    // hover it.
    glowClass: "wd-trend2-glow-up",
    // A steady little bounce (not a flicker — "up" reads as a smooth
    // climb, not chaos), same idea as On Fire's icon jitter below.
    iconClass: "wd-trendup-icon",
  },
  breakout: {
    icon: "⚡", iconImg: BreakoutIcon, label: "Breakout",
    badgeBg: "#4a535e", badgeBorder: "#2c333b",
    boxBorder: "#bfe6fb",
    glowClass: "wd-trend2-glow-breakout",
    // A quick electric wobble, same idea as On Fire's flicker below.
    iconClass: "wd-breakout-icon",
  },
  "on fire": {
    icon: "🔥", iconImg: OnFireIcon, label: "On Fire",
    badgeBg: "#ff0000", badgeBorder: "#a30000",
    boxBorder: "#ffb3b3",
    // On Fire gets the flickery version (see wdTrend2GlowOnFire) instead
    // of a smooth pulse, plus its own icon jitter (wd-onfire-icon, defined
    // further down) — Up/Breakout get their own themed icon animations too
    // (wd-trendup-icon/wd-breakout-icon), just calmer/quicker respectively
    // instead of a flicker.
    glowClass: "wd-trend2-glow-onfire",
    iconClass: "wd-onfire-icon",
  },
};

// ── Game Notes tag scale — a coarse 5-tier scale specific to this per-game
// evaluator note: how this one game looked for this player. ──
const GAME_NOTE_TAGS = [
  { key: "Great", color: "#16a34a" },
  { key: "Good", color: "#0f6e56" },
  { key: "Average", color: "#888888" },
  { key: "Bad", color: "#c17a1f" },
  { key: "Awful", color: "#c0392b" },
];
const GAME_NOTE_MAX_WORDS = 50;

const toTeamSlug = (school) => {
  if (!school) return "";
  return school.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9\s]/g, "").trim().replace(/\s+/g, "-");
};

// "WRs", "QBs" — but the line groups (OL, DL, IOL) read as plural already.
const pluralPos = (pos) => (!pos ? "" : /^(I?OL|DL)$/i.test(pos) ? pos : `${pos}s`);

const formatEligible = (eligible) => {
  if (!eligible) return "";
  const match = String(eligible).match(/^(\d{4})s$/i);
  if (match) return `${match[1]} (Supplemental)`;
  return String(eligible);
};

// The player page's Share and Share Evaluation (ShareTextButton): what goes
// in the message, and the card the share dialog shows of it (PlayerShareCard)
// — name, position and school; height and weight; the grade; class ranks
// (ranks — the page's Share only); strengths; weaknesses; a piece of the
// written evaluation (Share Evaluation only); the page's link. A line with
// nothing to say is left out of both.
const EVAL_EXCERPT_CHARS = 240;
function playerShare({ player, gradeLabel, gradeTitle, ranks = [], strengths = [], weaknesses = [], evaluation, url }) {
  const ht = formatHeightForDisplay(player.Height);
  const wt = player.Weight ? (/^\d+$/.test(String(player.Weight).trim()) ? `${String(player.Weight).trim()} lbs` : String(player.Weight)) : "";
  const posSchool = [player.Position, player.School].filter(Boolean).join(", ");
  // The evaluation as one paragraph — bullets and line breaks flattened —
  // cut at a word near EVAL_EXCERPT_CHARS.
  let excerpt = String(evaluation || "").split("\n").map((l) => l.trim().replace(/^[•\-*]\s+/, "")).filter(Boolean).join(" ");
  if (excerpt.length > EVAL_EXCERPT_CHARS) excerpt = `${excerpt.slice(0, EVAL_EXCERPT_CHARS).replace(/\s+\S*$/, "")}…`;
  const text = [
    `${player.First} ${player.Last}${posSchool ? ` — ${posSchool}` : ""}`,
    [ht && `Ht: ${ht}`, wt && `Wt: ${wt}`].filter(Boolean).join(" · "),
    gradeLabel && `${gradeTitle}: ${gradeLabel}`,
    ranks.length && `Class Rank: ${ranks.join(" · ")}`,
    strengths.length && `Strengths: ${strengths.join(", ")}`,
    weaknesses.length && `Weaknesses: ${weaknesses.join(", ")}`,
    excerpt && `"${excerpt}"`,
    url,
  ].filter(Boolean).join("\n");
  return { text, card: { player, ht, wt, gradeLabel, gradeTitle, ranks, strengths, weaknesses, excerpt, url } };
}

// The share dialog's picture of the message: a header in the team's colors
// (logo, name, position · school · class, height and weight — and his
// headshot cutout standing on the header's right edge), the grade and
// class ranks, strengths and weaknesses as tags, the evaluation's excerpt,
// and the link along the bottom.
function PlayerShareCard({ card, color1, color2, logo, headshot }) {
  const { player, ht, wt, gradeLabel, gradeTitle, ranks, strengths, weaknesses, excerpt, url } = card;
  const ink = textOn(color1, color2);
  const grade = gradeLabel ? gradeDisplay(gradeLabel) : null;
  const label = { fontSize: 10, fontWeight: 900, color: "#8a94a6", letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 6 };
  const tag = (bg, fg) => ({ display: "inline-block", background: bg, color: fg, borderRadius: 999, padding: "3px 9px", fontSize: 11, fontWeight: 800, margin: "0 5px 5px 0", textTransform: "uppercase", letterSpacing: "0.03em" });
  const facts = [[player.Position, player.School].filter(Boolean).join(" · "), formatEligible(player.Eligible)].filter(Boolean).join(" · ");
  return (
    <div style={{ borderRadius: 14, overflow: "hidden", border: "1px solid #e3e7ee", background: "#fff", textAlign: "left", fontFamily: "'Arial Black', Arial, sans-serif" }}>
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 12, padding: headshot ? "14px 112px 14px 16px" : "14px 16px", minHeight: headshot ? 88 : undefined, overflow: "hidden", background: `linear-gradient(135deg, ${color1} 0%, ${color1} 60%, ${color2} 140%)`, color: ink, borderBottom: `4px solid ${color2}` }}>
        {headshot && <img src={headshot} alt="" style={{ position: "absolute", right: 4, bottom: 0, height: "calc(100% - 6px)", maxHeight: 104, width: "auto", objectFit: "contain", objectPosition: "bottom", filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.35))", pointerEvents: "none" }} />}
        {logo && <img src={logo} alt="" style={{ width: 52, height: 52, objectFit: "contain", flexShrink: 0, filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.25))" }} />}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.05, textTransform: "uppercase", overflowWrap: "anywhere" }}>{player.First} {player.Last}</div>
          {facts && <div style={{ fontSize: 12, fontWeight: 800, opacity: 0.9, marginTop: 4 }}>{facts}</div>}
          {(ht || wt) && <div style={{ fontSize: 11, fontWeight: 800, opacity: 0.75, marginTop: 2 }}>{[ht, wt].filter(Boolean).join(" · ")}</div>}
        </div>
      </div>
      <div style={{ padding: "12px 16px 4px" }}>
        {(grade || ranks.length > 0) && (
          <div style={{ display: "flex", gap: 12, alignItems: "stretch", marginBottom: 12 }}>
            {grade && (
              <div style={{ flex: "0 0 auto", display: "flex", alignItems: "center", gap: 8, background: grade.bg, border: `2px solid ${grade.border}`, borderRadius: 8, padding: "6px 10px", color: "#fff" }}>
                <span style={{ fontSize: 24, fontWeight: 900, lineHeight: 1 }}>{grade.short}</span>
                <span style={{ display: "flex", flexDirection: "column", gap: 2, textTransform: "uppercase", maxWidth: 110 }}>
                  <span style={{ fontSize: 8, fontWeight: 800, letterSpacing: "0.1em", opacity: 0.75 }}>{gradeTitle}</span>
                  <span style={{ fontSize: 10, fontWeight: 900, lineHeight: 1.2 }}>{gradeLabel}</span>
                </span>
              </div>
            )}
            {ranks.length > 0 && (
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                <div style={{ ...label, marginBottom: 3 }}>Class Rank</div>
                {ranks.map((r) => <div key={r} style={{ fontSize: 12, fontWeight: 900, color: readableOn(color1, "#ffffff"), lineHeight: 1.4 }}>{r}</div>)}
              </div>
            )}
          </div>
        )}
        {strengths.length > 0 && (
          <div style={{ marginBottom: 8 }}>
            <div style={label}>Strengths</div>
            {strengths.map((s) => <span key={s} style={tag("#e7f6ec", "#15803d")}>✓ {s}</span>)}
          </div>
        )}
        {weaknesses.length > 0 && (
          <div style={{ marginBottom: 8 }}>
            <div style={label}>Weaknesses</div>
            {weaknesses.map((w) => <span key={w} style={tag("#fdecec", "#b91c1c")}>✕ {w}</span>)}
          </div>
        )}
        {excerpt && (
          <div style={{ margin: "4px 0 12px", borderLeft: `4px solid ${color2}`, background: `${color1}0d`, borderRadius: "0 10px 10px 0", padding: "10px 12px", fontFamily: "Georgia, 'Times New Roman', serif", fontStyle: "italic", fontSize: 13, lineHeight: 1.55, color: "#2a313d" }}>
            “{excerpt}”
          </div>
        )}
      </div>
      <div style={{ background: color1, color: ink, padding: "8px 16px", fontSize: 11, fontWeight: 900, letterSpacing: "0.04em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {url.replace(/^https?:\/\//, "")}
      </div>
    </div>
  );
}

// A cfbAds row carries School instead of Team (same as MarginAds.js).
const isCfbAd = (ad) => !!ad?.School && !ad?.Team;

function teamNameFromAbbr(abbr) {
  const map = {
    ARI:"Arizona Cardinals",ATL:"Atlanta Falcons",BAL:"Baltimore Ravens",BUF:"Buffalo Bills",
    CAR:"Carolina Panthers",CHI:"Chicago Bears",CIN:"Cincinnati Bengals",CLE:"Cleveland Browns",
    DAL:"Dallas Cowboys",DEN:"Denver Broncos",DET:"Detroit Lions",GB:"Green Bay Packers",
    HOU:"Houston Texans",IND:"Indianapolis Colts",JAX:"Jacksonville Jaguars",KC:"Kansas City Chiefs",
    LV:"Las Vegas Raiders",LAC:"Los Angeles Chargers",LAR:"Los Angeles Rams",MIA:"Miami Dolphins",
    MIN:"Minnesota Vikings",NE:"New England Patriots",NO:"New Orleans Saints",NYG:"New York Giants",
    NYJ:"New York Jets",PHI:"Philadelphia Eagles",PIT:"Pittsburgh Steelers",SF:"San Francisco 49ers",
    SEA:"Seattle Seahawks",TB:"Tampa Bay Buccaneers",TEN:"Tennessee Titans",WAS:"Washington Commanders",
  };
  return map[abbr] || abbr;
}

const teamNameToAbbr = {
  "Arizona Cardinals":"ARI","Atlanta Falcons":"ATL","Baltimore Ravens":"BAL","Buffalo Bills":"BUF",
  "Carolina Panthers":"CAR","Chicago Bears":"CHI","Cincinnati Bengals":"CIN","Cleveland Browns":"CLE",
  "Dallas Cowboys":"DAL","Denver Broncos":"DEN","Detroit Lions":"DET","Green Bay Packers":"GB",
  "Houston Texans":"HOU","Indianapolis Colts":"IND","Jacksonville Jaguars":"JAX","Kansas City Chiefs":"KC",
  "Las Vegas Raiders":"LV","Los Angeles Chargers":"LAC","Los Angeles Rams":"LAR","Miami Dolphins":"MIA",
  "Minnesota Vikings":"MIN","New England Patriots":"NE","New Orleans Saints":"NO","New York Giants":"NYG",
  "New York Jets":"NYJ","Philadelphia Eagles":"PHI","Pittsburgh Steelers":"PIT","San Francisco 49ers":"SF",
  "Seattle Seahawks":"SEA","Tampa Bay Buccaneers":"TB","Tennessee Titans":"TEN","Washington Commanders":"WAS",
};

// ── Shared sidebar shell ──
// `to`: makes the header a link (Videos → /tv).
function SidebarCard({ title, color1, color2, children, to }) {
  return (
    <div className="rounded-lg overflow-hidden" style={{ border: `2px solid ${color1}` }}>
      <div style={{ backgroundColor: color1, padding: "12px 14px", textAlign: "center" }}>
        <h2 className="font-black uppercase" style={{ color: "#fff", fontSize: "20px", letterSpacing: "0.08em", textAlign: "center" }}>
          {to ? (
            <Link to={to} title={`All ${title.toLowerCase()}`} style={{ color: "#fff", textDecoration: "none" }}>
              {title} <span style={{ color: textOn(color1, color2), fontSize: "16px" }}>→</span>
            </Link>
          ) : title}
        </h2>
      </div>
      <div style={{ height: "4px", backgroundColor: color2 }} />
      <div style={{ background: "#fff" }}>{children}</div>
    </div>
  );
}

// ── Class rank as a stat (mobile Community Scouting Report): the big rank
// with "of 120" beside it, and its field ("2027 WRs") on its own line
// underneath — so it fits a half-width column without cutting off. ──
function RankStat({ rank, of, label, color }) {
  return (
    <div style={{ textAlign:"center", minWidth:0 }}>
      <div style={{ display:"flex", alignItems:"baseline", justifyContent:"center", gap:"5px", fontVariantNumeric:"tabular-nums" }}>
        <span style={{ fontSize:"28px", fontWeight:900, color:"#0f1b2d", lineHeight:1 }}>#{rank}</span>
        <span style={{ fontSize:"13px", fontWeight:800, color:"#5b6b84" }}>of {of}</span>
      </div>
      <div style={{ marginTop:"3px", fontSize:"11px", fontWeight:900, color, textTransform:"uppercase", letterSpacing:"0.06em", lineHeight:1.2 }}>{label}</div>
    </div>
  );
}

// ── Trend pill (Up / Breakout / On Fire) — shared by all three since
// they're identical except for color/icon/copy. Just the pill: no hover or
// click tooltip anymore (the tooltip props are still passed but unused). ──
function TrendTag({ icon, iconImg, iconClassName, label, tagClassName, tagGradient, tagBorder, tagColor, isMobile }) {
  return (
    <div style={{ position: "relative", display: "inline-block" }}>
      <span
        className={`font-extrabold rounded-full ${tagClassName}`}
        style={{
          display: "inline-flex", alignItems: "center", gap: "5px",
          backgroundImage: tagGradient,
          border: `1px solid ${tagBorder}`,
          color: tagColor,
          letterSpacing: "0.06em",
          fontSize: isMobile ? "11px" : "16px",
          padding: isMobile ? "2px 10px" : "3px 15px",
          textTransform: "uppercase",
        }}
      >
        <span className={iconClassName}>
          {iconImg ? (
            <img src={iconImg} alt="" style={{ width: "1em", height: "1em", objectFit: "contain", verticalAlign: "middle" }} />
          ) : icon}
        </span> {label}
      </span>
    </div>
  );
}

// ── Lazily loads the YouTube IFrame Player API script (needed, instead of
// a plain static iframe, so WatchButton below can detect a clip actually
// ending and auto-advance the queue — there's no reliable "video ended"
// signal without it). Cached on window so remounting the popover across
// opens/closes — or a future second WatchButton on the same page — never
// re-injects the script or races a second copy of the same promise. ──
export function loadYouTubeIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!window.__wdYouTubeApiPromise) {
    window.__wdYouTubeApiPromise = new Promise((resolve) => {
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prevReady?.(); resolve(window.YT); };
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(tag);
    });
  }
  return window.__wdYouTubeApiPromise;
}

// GameInfoFooter (opponent wordmark/result footer for a CFB-tagged Short)
// used to render here — removed along with its last two call sites (the
// small Watch popover, scrapped separately, and WatchFullscreenFeed's own
// mobile overlay/desktop left-margin copies). Admin can still tag a Short
// to its game (AdminPanel.js's Game FieldRow, GameSlug) and this file still
// resolves that into a gameInfo object per clip (see the player video-fetch
// effect's buildGameInfo) — it's just never displayed anywhere in the Watch
// feed anymore, gameInfo sits unused on each clip instead.

// ── Watch button — a self-contained trigger, portals straight into
// WatchFullscreenFeed (below) on click, on both mobile and desktop. This
// used to open a small anchored popover first (with its own mini YT.Player
// and an "⤢" button to expand from there), same as mobile's "screen in
// screen" used to; both were scrapped once full screen was just as available
// one click away — a small embedded player added a whole second YT.Player
// lifecycle to maintain for a experience full screen already covers better.
//
// clips — every Short tagged to this player, most-recently-added first (see
// watchClips in the main component): { video, isDraft, gameInfo }.
// WatchFullscreenFeed plays the newest first and auto-advances backwards
// through the rest, then keeps going into other players' Shorts once this
// player's queue runs out. ──
// Exported (named) so Comparison.js's hero toolbar can show the same Watch
// button — it builds its clips via components/PlayerSidebars.js's
// usePlayerSidebarData, shaped the same as watchClips here.
export function WatchButton({ clips, color1, color2, isMobile, originPlayer }) {
  const [show, setShow] = useState(false);

  const hasClips = !!(clips && clips.length > 0);
  const youTubeIds = (clips || []).map((c) => extractYouTubeId(c.video)).filter(Boolean);

  const handleClick = () => {
    // None of this player's clips are a recognizable YouTube URL — no
    // reliable way to embed/autoplay them, so just open the newest one like
    // Film does rather than pretending to have a player for it.
    if (youTubeIds.length === 0) { window.open(sanitizeUrl(clips[0].video), "_blank", "noopener,noreferrer"); return; }
    setShow(true);
  };

  if (!hasClips) return null;

  return (
    <>
      {/* The trigger button's ambient "there's something here" pulse —
          always running, so the button reads as alive even before anyone
          hovers it. Rides on color2 (this player's own team color) via a
          CSS custom property rather than baked into the keyframe itself, so
          one keyframe definition works for every player instead of needing
          a version per team. */}
      <style>{`
        @keyframes wdWatchBtnPulse {
          0%   { box-shadow: 0 0 0 0 var(--wd-watch-glow), 0 0 0 0 var(--wd-watch-glow); }
          40%  { box-shadow: 0 0 0 6px var(--wd-watch-glow), 0 0 14px 4px var(--wd-watch-glow); }
          70%  { box-shadow: 0 0 0 14px transparent, 0 0 14px 4px transparent; }
          100% { box-shadow: 0 0 0 14px transparent, 0 0 14px 4px transparent; }
        }
        .wd-watch-btn { animation: wdWatchBtnPulse 3s ease-out infinite; }
      `}</style>
      <button
        onClick={handleClick}
        className="text-white font-extrabold rounded-full transition hover:opacity-80 wd-watch-btn"
        style={{ "--wd-watch-glow": `${color2}dd`, border:"2px solid #fff", background:"rgba(255,255,255,0.12)", fontSize:isMobile?"14px":"16px", padding:isMobile?"7px 14px":"9px 18px" }}
      >
        ▶ Watch
      </button>
      {show && youTubeIds.length > 0 && ReactDOM.createPortal(
        <WatchFullscreenFeed
          initialClips={clips.map((c) => ({
            ...c,
            isOrigin: true,
            playerId: originPlayer?.id || "",
            playerName: originPlayer?.name || "",
            playerSlug: originPlayer?.slug || "",
            playerPosition: originPlayer?.position || "",
            playerSchool: originPlayer?.school || "",
            playerEligible: originPlayer?.eligible || "",
          }))}
          excludeVideoUrls={clips.map((c) => c.video)}
          onClose={() => setShow(false)}
          color1={color1}
          color2={color2}
          isMobile={isMobile}
          originPlayerSlug={originPlayer?.slug || ""}
        />,
        document.body
      )}
    </>
  );
}

// ── Full-viewport Shorts feed — opened via WatchButton's "⤢" expand
// button, on both mobile and desktop. Starts with this player's own
// remaining queue (initialClips), then extends itself with the most
// recently added Shorts site-wide (any player) once that fetch resolves,
// so scrolling down keeps finding more instead of dead-ending. One
// vertical-snap slide per clip; only the currently-active slide (per
// IntersectionObserver, not scroll position math) ever has a live
// YT.Player mounted — every other slide is just a plain black placeholder,
// so this never runs more than one iframe at a time regardless of how many
// clips have loaded. Audio starts ON here (unlike the small popover, which
// starts muted) — a deliberate, requested exception, since expanding to
// full screen is itself the explicit "yes, play sound" gesture.
//
// Mobile full-bleeds the video edge to edge, TikTok/Reels-style, with a
// horizontal "Watch Next" strip pinned above the bottom safe area. Desktop
// instead keeps the video at its native 9:16 width (full-bleeding a
// vertical video across an entire wide monitor would look absurd) and puts
// the freed-up width to use as two side margins: left shows who's playing
// right now (name/position/school/class, plus a link to their real page),
// right lists other players to jump to — same underlying "recommended"
// data as mobile's bottom strip, just laid out to fit a tall column
// instead of a short wide one. ──
export function WatchFullscreenFeed({ initialClips, excludeVideoUrls, onClose, color1, color2, isMobile, originPlayerSlug = "" }) {
  const [feed, setFeed] = useState(initialClips);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(false); // starts unmuted — see header comment
  // We-Draft's own branded spinner (LoadingSpinner) over the video layer
  // while a clip is buffering — starts true (nothing's loaded yet), flips
  // false once YouTube actually reports PLAYING, and back to true every
  // time the active slide changes and a new video gets loaded in.
  const [videoLoading, setVideoLoading] = useState(true);
  // Mobile-only "more info" panel — see its own render comment further
  // down for the full reasoning. Closed on every slide change so it never
  // sits open showing a since-scrolled-away player's info over whoever's
  // playing now.
  const [infoOpen, setInfoOpen] = useState(false);

  const feedRef = useRef(initialClips); // kept in sync below; lets the player-rebuild
  const activeIndexRef = useRef(0);     // effect and the ended-handler read the latest
  const mutedRef = useRef(false);       // feed/index/mute without listing them as deps
  const slideRefs = useRef([]);         // DOM node per slide, indexed — scrollIntoView targets
  const videoLayerRef = useRef(null);   // the single, fixed video layer — see its own render comment
  const playerRef = useRef(null);       // the single YT.Player instance, created once, never moved

  useEffect(() => { feedRef.current = feed; }, [feed]);
  useEffect(() => { activeIndexRef.current = activeIndex; setInfoOpen(false); }, [activeIndex]);

  // Extends the feed with recent Shorts from every player, not just this
  // one — runs once (a fresh WatchFullscreenFeed instance mounts each time
  // this is opened, so "on mount" already means "once per session"). A
  // failure here just means the feed stops at initialClips instead of
  // continuing — never blocks the clips already playing. This is also the
  // only source of "Watch Next" recommendations (recommended below
  // excludes every isOrigin clip, i.e. everything in initialClips), which
  // is why that list was reported showing up "only sometimes": mobile
  // browsers routinely suspend an in-flight request when the tab gets
  // backgrounded (screen lock, app switch, a notification) without ever
  // rejecting the promise — same class of bug already fixed for the main
  // player-page fetch elsewhere (see PlayerProfile's own watchdog comment)
  // — and since this effect only ever runs once, it never notices its own
  // fetch silently died; Watch Next just never populates for the rest of
  // that session. Retrying the same fetchMore() (not reloading the page —
  // this shouldn't interrupt whatever's already playing) once the tab
  // comes back visible, or after a flat timeout regardless, covers both
  // "hung while backgrounded" and "just hung." `appended` guards against
  // the original hung call and a retry both eventually landing and
  // double-appending the same batch.
  useEffect(() => {
    let cancelled = false;
    let appended = false;
    const excludeSet = new Set(excludeVideoUrls || []);
    const toMsLocal = (ts) => ts?.toDate?.() ? ts.toDate().getTime() : typeof ts === "number" ? ts : Date.parse(ts) || 0;
    const fetchMore = async () => {
      try {
        const [snap, trendSnap] = await Promise.all([
          getDocs(query(collection(db, "videos"), where("Short", "==", true))),
          // Same "trends" collection/Shown flag/Order the page's own "Top 5
          // Trending" sidebar and the Watch Next chips already read — used
          // below to reorder this batch: top-5-trending players' Shorts
          // first (in their own Order), then everyone else who's trending
          // at all, then the rest by recency (already the base sort order,
          // and a stable sort preserves it within each tier).
          getDocs(collection(db, "trends")),
        ]);
        const trendOrderBySlug = {};
        trendSnap.docs.forEach((d) => {
          const data = d.data();
          if (data.Shown === true) trendOrderBySlug[d.id] = data.Order ?? 0;
        });
        const top5Slugs = new Set(
          Object.entries(trendOrderBySlug).sort((a, b) => a[1] - b[1]).slice(0, 5).map(([slug]) => slug)
        );
        const raw = snap.docs
          .map((d) => {
            const data = d.data();
            const items = Array.isArray(data.items) ? data.items : [];
            const playerItem = items.find((it) => it.type === "player" && it.playerId) || null;
            return {
              video: data.Video || "",
              date: data.Date || null,
              isDraft: Array.isArray(data.Tags) && data.Tags.includes("Draft"),
              playerId: playerItem?.playerId || "",
              publishAt: data.PublishAt || null,
            };
          })
          // publishAt (AdminPanel.js's "Publish At" scheduling field) hides
          // a Short from every public read until that moment passes — same
          // idea as a YouTube upload scheduled to go public later, so the
          // two flip on together instead of We-Draft leaking it early.
          .filter((v) => v.video && extractYouTubeId(v.video) && !excludeSet.has(v.video) && (!v.publishAt || toMsLocal(v.publishAt) <= Date.now()))
          .sort((a, b) => toMsLocal(b.date) - toMsLocal(a.date))
          .slice(0, 30);

        // One extra round trip to attach each clip's actual player name —
        // the video doc itself only carries a playerId, not a display name.
        const playerIds = [...new Set(raw.map((r) => r.playerId).filter(Boolean))];
        const playersById = {};
        if (playerIds.length > 0) {
          const chunks = [];
          for (let i = 0; i < playerIds.length; i += 10) chunks.push(playerIds.slice(i, i + 10));
          const playerSnaps = await Promise.all(
            chunks.map((chunk) => getDocs(query(collection(db, "players"), where(documentId(), "in", chunk))))
          );
          playerSnaps.forEach((pSnap) => pSnap.docs.forEach((d) => { playersById[d.id] = d.data(); }));
        }

        const more = raw.map((r) => {
          const p = r.playerId ? playersById[r.playerId] : null;
          return {
            video: r.video,
            isDraft: r.isDraft,
            isOrigin: false,
            gameInfo: null, // only this player's own CFB-tagged clips carry a resolved game — not worth re-deriving here for every other player's clip
            playerId: r.playerId || "",
            playerName: p ? `${p.First || ""} ${p.Last || ""}`.trim() : "",
            playerSlug: p?.Slug || "",
            playerPosition: p?.Position || "",
            playerSchool: p?.School || "",
            playerEligible: p?.Eligible || "",
          };
        });

        // Tier 0 = top 5 trending (own Order rank breaks ties within it),
        // tier 1 = trending but outside the top 5, tier 2 = everyone else.
        // A stable sort (native to every modern engine) leaves tier 1/2
        // exactly as `raw`'s own most-recent-first order already left them.
        const tierOf = (slug) => (top5Slugs.has(slug) ? 0 : slug in trendOrderBySlug ? 1 : 2);
        more.sort((a, b) => {
          const ta = tierOf(a.playerSlug), tb = tierOf(b.playerSlug);
          if (ta !== tb) return ta - tb;
          return ta === 0 ? trendOrderBySlug[a.playerSlug] - trendOrderBySlug[b.playerSlug] : 0;
        });

        if (!cancelled && !appended && more.length > 0) {
          appended = true;
          setFeed((prev) => [...prev, ...more]);
        }
      } catch (e) {
        console.error("Watch fullscreen feed extension error:", e);
      }
    };
    fetchMore();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && !appended) fetchMore();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    const retryTimer = setTimeout(() => { if (!appended) fetchMore(); }, 8000);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      clearTimeout(retryTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately once-on-mount; excludeVideoUrls/initialClips are a fresh snapshot every time this component mounts (see its own header comment)
  }, []);

  // Creates the single YT.Player exactly once — targeting videoLayerRef, a
  // fixed layer that always visually covers whichever slide is currently
  // scrolled into view (every slide is exactly one viewport tall — see the
  // render below), not any one slide's own DOM position. Reads
  // activeIndexRef (not the activeIndex this effect closed over — this
  // only ever runs once, on mount) so if the user scrolls before the API
  // script finishes loading, it still starts on whatever's actually active
  // by the time it's ready, not stale slide 0.
  //
  // An earlier version of this tried to relocate a *single* iframe between
  // each slide's own mount div (destroying nothing, just moving it via
  // appendChild as the active slide changed) — the video itself was
  // supposed to update via that relocation, but in practice it silently
  // kept playing whatever it started on. Rather than keep chasing exactly
  // why relocation wasn't taking, this switches to the same mechanism the
  // small Watch popover already uses successfully for its own auto-advance
  // (loadVideoById on a player that never moves in the DOM at all) —
  // proven code path, and there's no relocation left to go wrong.
  // Plays a clip respecting mutedRef, with a fallback for mobile browsers
  // that silently refuse unmuted autoplay: this whole chain (tap Watch →
  // async script load → YT.Player construction → onReady) never happens
  // inside the same synchronous tick as the tap that started it, so by the
  // time playVideo() actually runs, the "user activation" a lot of mobile
  // browsers require for unmuted autoplay has already expired — the video
  // just sits paused, which combined with the loading spinner (only ever
  // cleared by an actual PLAYING event) read as stuck loading forever. If
  // playback hasn't actually started shortly after asking for it unmuted,
  // force mute and retry once — silent-but-playing beats frozen-and-silent,
  // and the mute button is right there for anyone who wants sound back.
  // Never fires at all once already muted, and never fires when unmuted
  // autoplay does succeed (most desktop browsers).
  const attemptPlay = (player) => {
    if (mutedRef.current) player.mute(); else player.unMute();
    player.playVideo();
    if (mutedRef.current) return;
    setTimeout(() => {
      if (!playerRef.current || mutedRef.current) return;
      const state = playerRef.current.getPlayerState?.();
      if (state !== window.YT?.PlayerState?.PLAYING) {
        mutedRef.current = true;
        setMuted(true);
        playerRef.current.mute();
        playerRef.current.playVideo();
      }
    }, 900);
  };

  useEffect(() => {
    let cancelled = false;
    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !videoLayerRef.current) return;
      const clip = feedRef.current[activeIndexRef.current];
      const vid = clip ? extractYouTubeId(clip.video) : "";
      if (!vid) return;
      playerRef.current = new YT.Player(videoLayerRef.current, {
        videoId: vid,
        playerVars: { autoplay: 1, playsinline: 1, controls: 0, disablekb: 1, fs: 0, modestbranding: 1, rel: 0 },
        events: {
          onReady: (e) => attemptPlay(e.target),
          // Auto-advance — scrolling to the next slide (rather than
          // loadVideoById in place) is the mechanism here; the
          // IntersectionObserver below notices the scroll and updates
          // activeIndex itself, so there's exactly one path (manual swipe
          // or this) that ever changes which slide is "active," and the
          // effect right below is what actually swaps the video for it.
          // Also where the loading spinner turns off/on: PLAYING and PAUSED
          // both mean "there's an actual frame on screen now" (PAUSED
          // covers a still-blocked-autoplay clip that attemptPlay's own
          // retry hasn't resolved yet — better to show that frozen frame
          // than hide it behind a spinner that would otherwise never
          // clear), BUFFERING covers both the very first load and every
          // later re-buffer.
          onStateChange: (e) => {
            if (e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.PAUSED) setVideoLoading(false);
            else if (e.data === YT.PlayerState.BUFFERING) setVideoLoading(true);
            if (e.data !== YT.PlayerState.ENDED) return;
            slideRefs.current[activeIndexRef.current + 1]?.scrollIntoView({ behavior: "smooth", block: "start" });
          },
        },
      });
    });
    return () => {
      cancelled = true;
      try { playerRef.current?.destroy(); } catch { /* already gone */ }
      playerRef.current = null;
    };
  }, []);

  // Swaps the video whenever the active slide changes. The player itself
  // never moves — see the fixed videoLayerRef above — so this is just
  // loadVideoById, nothing more.
  useEffect(() => {
    const clip = feedRef.current[activeIndex];
    const vid = clip ? extractYouTubeId(clip.video) : "";
    if (!vid || !playerRef.current) return;
    setVideoLoading(true); // back to buffering until onStateChange reports PLAYING/PAUSED for the new clip
    playerRef.current.loadVideoById(vid);
    attemptPlay(playerRef.current); // same blocked-unmuted-autoplay fallback as the very first clip
  }, [activeIndex]);

  // Watches every slide currently in the DOM and promotes whichever one is
  // most in view to "active." Re-runs as feed.length grows so newly added
  // slides (from the background fetch above) actually get observed too —
  // disconnecting and re-observing everything on each grow is simpler than
  // tracking which slides are already watched, and cheap at this scale
  // (at most a few dozen slides).
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const idx = Number(entry.target.dataset.idx);
        if (!Number.isNaN(idx) && idx !== activeIndexRef.current) setActiveIndex(idx);
      });
    }, { threshold: 0.6 });
    slideRefs.current.forEach((el) => { if (el) observer.observe(el); });
    return () => observer.disconnect();
  }, [feed.length]);

  const toggleMute = () => {
    const next = !muted;
    mutedRef.current = next;
    if (next) playerRef.current?.mute(); else playerRef.current?.unMute();
    setMuted(next);
  };

  // Left margin's player card (school logo, community grade, top
  // strengths/weaknesses) for whichever clip is active — fetched lazily
  // per player and cached by id, since computing this for every clip in
  // the feed up front (each one's own evaluations subcollection) would be
  // needlessly expensive when only one card is ever shown at a time.
  // playerCardsRef mirrors the state so the effect can check "already
  // cached" synchronously without listing playerCards itself as a
  // dependency (which would re-fire this on every cache write).
  const [playerCards, setPlayerCards] = useState({}); // playerId -> { gradeLabel, topStrengths, topWeaknesses, schoolLogo, recentVideo }
  const playerCardsRef = useRef({});
  useEffect(() => { playerCardsRef.current = playerCards; }, [playerCards]);

  useEffect(() => {
    const clip = feedRef.current[activeIndex];
    const playerId = clip?.playerId;
    if (!playerId || playerCardsRef.current[playerId]) return;
    let cancelled = false;
    (async () => {
      try {
        const [evalsSnap, schoolSnap, videosSnap] = await Promise.all([
          getDocs(collection(db, "players", playerId, "evaluations")),
          clip.playerSchool
            ? getDocs(query(collection(db, "schools"), where("School", "==", clip.playerSchool)))
            : Promise.resolve(null),
          // Same playerIds array-contains query the main PlayerProfile
          // page's own video fetch uses for its "Videos" sidebar — filtered
          // to long-form (Short !== true) below, since this margin card is
          // meant to surface a real profile video, not another Short.
          getDocs(query(collection(db, "videos"), where("playerIds", "array-contains", playerId))),
        ]);
        const sCounts = {}, wCounts = {};
        evalsSnap.forEach((d) => {
          const data = d.data();
          if (Array.isArray(data.strengths)) data.strengths.forEach((s) => { sCounts[s] = (sCounts[s] || 0) + 1; });
          if (Array.isArray(data.weaknesses)) data.weaknesses.forEach((w) => { wCounts[w] = (wCounts[w] || 0) + 1; });
        });
        // Only the grades that count for his class (utils/gradeWindow.js).
        const eligible = clip.playerEligible ?? (await getDoc(doc(db, "players", playerId)).then((s) => s.data()?.Eligible).catch(() => null));
        const avg = communityAverage(evalsSnap.docs.map((d) => d.data()), eligible, gradeScale);
        const gradeLabel = avg != null ? gradeLabels[Math.round(avg)] : "Watchlist";
        const topStrengths = Object.entries(sCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s]) => s);
        const topWeaknesses = Object.entries(wCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => w);
        const schoolData = schoolSnap && !schoolSnap.empty ? schoolSnap.docs[0].data() : null;
        // Same LogoBlack → LogoDark → Logo1 preference GamePage.js/
        // WePickHub.js already use — LogoBlack is the asset meant for
        // exactly this kind of dark-background placement.
        const schoolLogo = schoolData?.LogoBlack || schoolData?.LogoDark || schoolData?.Logo1 || "";
        const toMsLocal = (ts) => ts?.toDate?.() ? ts.toDate().getTime() : typeof ts === "number" ? ts : Date.parse(ts) || 0;
        const recentVideo = videosSnap.docs
          .map((d) => {
            const data = d.data();
            const items = Array.isArray(data.items) ? data.items : [];
            const matched = items.find((it) => it.playerId === playerId) || null;
            const first = items[0] || null;
            return {
              video: data.Video || "",
              date: data.Date || null,
              short: data.Short === true,
              title: matched?.title || first?.title || data.GenTitle || "",
              thumb: matched?.thumb || first?.thumb || data.GenThumb || "",
              publishAt: data.PublishAt || null,
            };
          })
          .filter((v) => v.video && !v.short && (!v.publishAt || toMsLocal(v.publishAt) <= Date.now()))
          .sort((a, b) => toMsLocal(b.date) - toMsLocal(a.date))[0] || null;
        if (!cancelled) setPlayerCards((prev) => ({ ...prev, [playerId]: { gradeLabel, topStrengths, topWeaknesses, schoolLogo, recentVideo } }));
      } catch (e) {
        console.error("Watch fullscreen player card fetch error:", e);
      }
    })();
    return () => { cancelled = true; };
  }, [activeIndex]);

  // Site-wide trending players (same trends collection/Shown flag/Order the
  // page's own "Top 5 Trending" sidebar reads) — fetched once so the
  // "Watch Next" list below can put a trending player ahead of a plain
  // recommendation and badge them the same Up/Breakout/On Fire way that
  // sidebar does. Keyed by slug for an O(1) lookup per recommended clip.
  const [trendBySlug, setTrendBySlug] = useState({});
  useEffect(() => {
    let cancelled = false;
    getDocs(collection(db, "trends")).then((snap) => {
      if (cancelled) return;
      const map = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        const type = (data.Trend || "").toString().trim().toLowerCase();
        if (data.Shown === true && TREND_STYLE[type]) map[d.id] = { type, order: data.Order ?? 0 };
      });
      setTrendBySlug(map);
    }).catch((e) => console.error("Watch fullscreen trends fetch error:", e));
    return () => { cancelled = true; };
  }, []);

  // Team logo + colors per school, for the "Watch Next" chips — same
  // team-colored-chip pattern as PlayersMentionedList.js (Color1 as the
  // chip's border/hover-fill, Color2 as the logo box's accent stroke)
  // instead of the trend badge driving those colors; the trend (if any)
  // still shows as plain label text in the subtitle, it just doesn't own
  // the chip's color anymore. Fetched incrementally as new schools show up
  // in the feed (schoolLogoRef mirrors the state so this can check
  // "already have or already tried" without listing schoolLogoBySchool
  // itself as a dependency); a school with no record on file is cached as
  // {} so it's never re-requested.
  const [schoolLogoBySchool, setSchoolLogoBySchool] = useState({});
  const schoolLogoRef = useRef({});
  useEffect(() => { schoolLogoRef.current = schoolLogoBySchool; }, [schoolLogoBySchool]);
  useEffect(() => {
    const schools = [...new Set(feed.map((c) => c.playerSchool).filter(Boolean))]
      .filter((s) => !(s in schoolLogoRef.current));
    if (schools.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const chunks = [];
        for (let i = 0; i < schools.length; i += 10) chunks.push(schools.slice(i, i + 10));
        const snaps = await Promise.all(
          chunks.map((chunk) => getDocs(query(collection(db, "schools"), where("School", "in", chunk))))
        );
        const found = {};
        snaps.forEach((sSnap) => sSnap.docs.forEach((d) => {
          const data = d.data();
          if (data.School) found[data.School] = { logo: data.LogoDark || data.Logo1 || "", color1: data.Color1 || "", color2: data.Color2 || "" };
        }));
        schools.forEach((s) => { if (!(s in found)) found[s] = {}; }); // no match — cache empty, don't retry
        if (!cancelled) setSchoolLogoBySchool((prev) => ({ ...prev, ...found }));
      } catch (e) {
        console.error("Watch fullscreen school logo fetch error:", e);
      }
    })();
    return () => { cancelled = true; };
  }, [feed.length]);

  // Other players currently in the feed, deduped to their first
  // appearance, excluding whoever's playing right now — the tappable
  // "watch someone else" row/column. isOrigin (this player's own clips —
  // see initialClips) never qualifies, which is exactly right: you
  // wouldn't recommend the player already on screen. Trending-with-a-Short
  // players sort first (in their sidebar's own Order), everyone else
  // follows in whatever order they appeared in the feed.
  const activeClip = feed[activeIndex] || null;
  const activeCard = playerCards[activeClip?.playerId] || null;
  // The left margin's own team-color accents (View Full Profile button,
  // "Now Watching"/"Recent Video" labels) need to follow WHOEVER'S ACTIVE,
  // not stay stuck on color1/color2 — those two props are
  // fixed for this whole session (the player whose Watch button opened it),
  // so without this every other player scrolled/jumped to kept showing the
  // original player's colors instead of their own. Same schoolLogoBySchool
  // lookup the Watch Next chips already use for exactly this reason; falls
  // back to the session's own color1/color2 until that fetch resolves for
  // this particular school (or if it has none on file).
  const activeSchoolInfo = schoolLogoBySchool[activeClip?.playerSchool] || {};
  const activeColor1 = activeSchoolInfo.color1 || color1;
  const activeColor2 = activeSchoolInfo.color2 || color2;
  const activePlayerSlug = activeClip?.playerSlug || "";
  const recommended = [];
  const seenSlugs = new Set();
  for (const c of feed) {
    if (c.isOrigin || !c.playerName || !c.playerSlug || c.playerSlug === activePlayerSlug || seenSlugs.has(c.playerSlug)) continue;
    seenSlugs.add(c.playerSlug);
    recommended.push({ ...c, trend: trendBySlug[c.playerSlug] || null });
    if (recommended.length >= 8) break;
  }
  recommended.sort((a, b) => {
    if (!!a.trend !== !!b.trend) return a.trend ? -1 : 1;
    if (a.trend && b.trend) return a.trend.order - b.trend.order;
    return 0;
  });
  // "auto" (instant), not "smooth" — clicking a Watch Next chip or search
  // result should just cut straight to that clip, the same as if it were
  // already queued up next, not visibly scroll/fly past every slide in
  // between to get there.
  const jumpToPlayer = (playerSlug) => {
    const idx = feed.findIndex((c) => c.playerSlug === playerSlug);
    if (idx >= 0) slideRefs.current[idx]?.scrollIntoView({ behavior: "auto", block: "start" });
  };

  // Search — find ANY player site-wide who has a Short, not just the ~30
  // already loaded into feed. null until first opened/focused (loaded
  // lazily so someone who never searches never pays for this fetch); once
  // loaded it's cached for the rest of this fullscreen session. Each
  // result is that player's own MOST RECENT Short only — a player search
  // is about finding *them*, not picking among their individual clips.
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchablePlayers, setSearchablePlayers] = useState(null);
  const loadSearchablePlayers = () => {
    if (searchablePlayers !== null) return;
    setSearchablePlayers([]); // mark "loading" immediately so a second focus/keystroke doesn't refire this
    (async () => {
      try {
        const snap = await getDocs(query(collection(db, "videos"), where("Short", "==", true)));
        const toMsLocal = (ts) => ts?.toDate?.() ? ts.toDate().getTime() : typeof ts === "number" ? ts : Date.parse(ts) || 0;
        const rows = snap.docs
          .map((d) => {
            const data = d.data();
            const items = Array.isArray(data.items) ? data.items : [];
            const playerItem = items.find((it) => it.type === "player" && it.playerId) || null;
            return {
              video: data.Video || "",
              date: data.Date || null,
              isDraft: Array.isArray(data.Tags) && data.Tags.includes("Draft"),
              playerId: playerItem?.playerId || "",
              publishAt: data.PublishAt || null,
            };
          })
          .filter((v) => v.video && v.playerId && extractYouTubeId(v.video) && (!v.publishAt || toMsLocal(v.publishAt) <= Date.now()))
          .sort((a, b) => toMsLocal(b.date) - toMsLocal(a.date));

        const latestByPlayer = {};
        rows.forEach((r) => { if (!latestByPlayer[r.playerId]) latestByPlayer[r.playerId] = r; });

        const playerIds = Object.keys(latestByPlayer);
        const playersById = {};
        const chunks = [];
        for (let i = 0; i < playerIds.length; i += 10) chunks.push(playerIds.slice(i, i + 10));
        const playerSnaps = await Promise.all(
          chunks.map((chunk) => getDocs(query(collection(db, "players"), where(documentId(), "in", chunk))))
        );
        playerSnaps.forEach((pSnap) => pSnap.docs.forEach((d) => { playersById[d.id] = d.data(); }));

        const list = playerIds
          .map((id) => {
            const p = playersById[id];
            const r = latestByPlayer[id];
            if (!p?.Slug) return null;
            return {
              playerId: id, video: r.video, isDraft: r.isDraft,
              name: `${p.First || ""} ${p.Last || ""}`.trim(),
              slug: p.Slug, position: p.Position || "", school: p.School || "", eligible: p.Eligible || "",
            };
          })
          .filter(Boolean)
          .sort((a, b) => a.name.localeCompare(b.name));
        setSearchablePlayers(list);
      } catch (e) {
        console.error("Watch fullscreen search fetch error:", e);
      }
    })();
  };
  const searchResults = searchQuery.trim() && searchablePlayers
    ? searchablePlayers.filter((p) => p.name.toLowerCase().includes(searchQuery.trim().toLowerCase())).slice(0, 8)
    : [];

  // Picking a result either jumps to it if it's already loaded (e.g. it
  // came up via the trending/recommended path too) or inserts it as a new
  // clip at the end of the feed and jumps there once it's actually
  // rendered — pendingJumpIndexRef defers that scrollIntoView to the next
  // commit (the ref won't exist until React actually renders the new
  // slide), same "wait for it to land, then act" shape the auto-advance
  // effect above already uses via scrollIntoView off a ref. "auto"
  // (instant), same reasoning as jumpToPlayer above — no scroll-through.
  const pendingJumpIndexRef = useRef(null);
  useEffect(() => {
    if (pendingJumpIndexRef.current === null) return;
    const idx = pendingJumpIndexRef.current;
    pendingJumpIndexRef.current = null;
    slideRefs.current[idx]?.scrollIntoView({ behavior: "auto", block: "start" });
  }, [feed.length]);
  const selectSearchResult = (result) => {
    const existingIdx = feed.findIndex((c) => c.playerSlug === result.slug);
    if (existingIdx >= 0) {
      slideRefs.current[existingIdx]?.scrollIntoView({ behavior: "auto", block: "start" });
    } else {
      pendingJumpIndexRef.current = feed.length;
      setFeed((prev) => [...prev, {
        video: result.video, isDraft: result.isDraft, isOrigin: false, gameInfo: null,
        playerId: result.playerId, playerName: result.name, playerSlug: result.slug,
        playerPosition: result.position, playerSchool: result.school, playerEligible: result.eligible,
      }]);
    }
    setSearchOpen(false);
    setSearchQuery("");
  };

  // Mobile full-bleeds .wd-watch-col to the viewport's own width/height,
  // but a Short is a fixed 9:16 clip — on a phone whose screen isn't
  // exactly that ratio, something has to give: either crop the video (not
  // an option, YouTube's embed doesn't) or letterbox/pillarbox it, and
  // YouTube does that letterboxing itself, inside the iframe, with its own
  // opaque black fill — pixels this page has no CSS reach into (cross-
  // origin iframe content). The only way to make those bars anything but
  // black is to never let YouTube's own letterboxing happen at all: size
  // the iframe's OWN box to exactly the video's 9:16 (so YouTube fills it
  // edge to edge, no internal letterboxing of its own), center that box,
  // and paint OUR OWN background — the active player's Color1 — behind it
  // in whatever margin is left on whichever axis actually has one. The
  // double min() handles either axis: a screen narrower than 9:16 gets the
  // gap on top/bottom, one wider than 9:16 gets it on the sides, and
  // either way the math never lets the box overflow the viewport. Desktop
  // already gets this for free — .wd-watch-col itself is already capped to
  // `min(100%, calc(100dvh * 9/16))` — so this only branches for mobile.
  const mobileFrameStyle = isMobile
    ? { position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: "min(100vw, calc((100dvh / var(--pz, 1) - var(--wd-anchor, 0px)) * 9 / 16))", height: "min(calc(100dvh / var(--pz, 1) - var(--wd-anchor, 0px)), calc(100vw * 16 / 9))" }
    : { position: "absolute", inset: 0 };

  return (
    <div style={{ position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 10000, background: "#000", display: "flex", alignItems: "stretch", justifyContent: "center" }}>
      {/* Height fallback pairs (a real stylesheet rule, not an inline style
          object — a JS style object can't hold two values for the same
          property the way text CSS can) so a browser without dvh support
          still gets a sensible full-height slide/column instead of an
          unset one.
          .wd-watch-video-layer's iframe rule is the actual video-sizing
          fix: the YouTube IFrame API sizes the <iframe> it creates off its
          own default (roughly 640x390) whenever the target element's
          computed size isn't already well-established at construction
          time — an absolutely-positioned, inset:0 div can easily still
          read as 0x0 at that exact instant. Whatever size the iframe ends
          up with as an HTML attribute, a real CSS rule targeting it
          overrides that outright, so this forces it to fill the layer
          regardless of what YouTube decided on construction. */}
      <style>{`
        .wd-watch-slide, .wd-watch-col { height: calc(100vh / var(--pz, 1) - var(--wd-anchor, 0px)); height: calc(100dvh / var(--pz, 1) - var(--wd-anchor, 0px)); } /* above a sticky footer ad (user, 2026-12-23) */
        .wd-watch-video-layer, .wd-watch-video-layer iframe {
          position: absolute; inset: 0; width: 100% !important; height: 100% !important; border: none;
        }
        /* Every scrollable area in this overlay (the slide feed itself,
           both margins, the search dropdowns) gets this same thin, dark,
           team-colored-thumb scrollbar instead of each browser's chunky
           default one, which read jarring against the fullscreen black —
           scrollbar-color/-width for Firefox, ::-webkit-scrollbar for
           everything Chromium/Safari-based. color2 (this feed's own
           team-color prop) drives the thumb so it's never just a plain
           gray bar, same idea as everything else in this overlay riding on
           the active player's colors. */
        .wd-watch-scroll { scrollbar-width: thin; scrollbar-color: ${color2} rgba(255,255,255,0.08); }
        .wd-watch-scroll::-webkit-scrollbar { width: 6px; height: 6px; }
        .wd-watch-scroll::-webkit-scrollbar-track { background: rgba(255,255,255,0.08); border-radius: 4px; }
        .wd-watch-scroll::-webkit-scrollbar-thumb { background: ${color2}; border-radius: 4px; }
        .wd-watch-scroll::-webkit-scrollbar-thumb:hover { background: ${color1}; }

        /* Duplicated verbatim from PlayerProfile's own "Top 5 Trending"
           sidebar style block (its own comment there has the full history)
           rather than only relying on that copy — this component gets
           portaled straight to document.body from WatchPage.jsx's /watch
           route too, which never mounts PlayerProfile at all, so the
           original copy isn't guaranteed to actually be in the document.
           Without these rules the chip's own layout (flex row, the logo
           box's size/fill, hover states) silently falls back to browser
           defaults for a bare <button>/<div> — which is exactly the "only
           shows logos, nothing else lines up" bug this fixes. Harmless to
           duplicate when both copies ARE mounted (opened via a player's own
           Watch button) — identical rules, same selectors, nothing to
           conflict. */
        .wd-trend2-chip {
          display: flex; align-items: center; gap: 12px; padding: 12px 14px;
          text-decoration: none; border-radius: 10px; background: #fff;
          border: 2px solid var(--c1);
          transition: background 0.18s ease;
        }
        .wd-trend2-chip:hover { background: var(--c1); }
        .wd-trend2-name {
          display: flex; flex-direction: column;
          color: ${SITE_BLUE}; font-weight: 900; font-size: 17px; line-height: 1.2;
          word-break: break-word;
          transition: color 0.18s ease;
        }
        .wd-trend2-chip:hover .wd-trend2-name { color: #fff; }
        .wd-trend2-sub {
          color: #777; font-weight: 700; font-size: 13px; margin-top: 3px;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
          transition: color 0.18s ease;
        }
        .wd-trend2-chip:hover .wd-trend2-sub { color: #fff; }
        .wd-trend2-logobox {
          flex-shrink: 0; display: flex; align-items: center; justify-content: center;
          width: 40px; height: 40px; border-radius: 8px; overflow: visible;
          background: var(--c1); border: 2px solid var(--c2);
          transition: background 0.35s ease 0.1s, border-color 0.35s ease 0.1s;
        }
        .wd-trend2-chip:hover .wd-trend2-logobox {
          background: transparent; border-color: transparent;
          transition: background 0.18s ease, border-color 0.18s ease;
        }
        .wd-trend2-logo-icon {
          display: flex; align-items: center; justify-content: center;
          width: 100%; height: 100%;
          font-size: 18px; line-height: 1; color: #fff;
          transform-origin: center;
          transition: transform 0.22s ease;
        }
        .wd-trend2-chip:hover .wd-trend2-logo-icon { transform: scale(1.7); }
        .wd-trend2-chevron {
          flex-shrink: 0; color: var(--c1); font-size: 20px; font-weight: 900;
          opacity: 0; transform: translateX(-6px);
          transition: opacity 0.18s ease, transform 0.18s ease, color 0.18s ease;
        }
        .wd-trend2-chip:hover .wd-trend2-chevron {
          opacity: 1; transform: translateX(0); color: #fff;
        }
        /* Same reasoning — the left margin's "Recent Video" card reuses
           PlayerProfile's own Videos-sidebar card classes for its thumbnail
           hover-zoom, which live in that same not-guaranteed-mounted style
           block. */
        .wd-video-card:hover .wd-video-thumb { transform: scale(1.08); }
        .wd-video-card:hover .wd-video-play { opacity: 1; transform: translate(-50%, -50%) scale(1); }
      `}</style>

      {/* Left margin — desktop only. Who's playing right now — school logo,
          name/position/class, community grade, top strengths/weaknesses —
          plus a way out to their real page for the full evaluation this
          feed has no room for. Grade/strengths/weaknesses/logo (activeCard)
          load in a beat after the name/position (activeClip, already known
          synchronously) since they're a separate lazy fetch — the card
          just renders without them until that resolves, no spinner. */}
      {!isMobile && (
        <div className="wd-watch-scroll" style={{ width: "260px", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", overflowY: "auto" }}>
          {activeClip && (activeClip.playerName || activeClip.playerSlug) && (
            <div style={{ color: "#fff", maxWidth: "230px" }}>
              {activeCard?.schoolLogo && (
                <img
                  src={sanitizeUrl(activeCard.schoolLogo)}
                  alt={activeClip.playerSchool}
                  style={{ height: "min(120px, calc(14vh / var(--pz, 1)))", width: "auto", maxWidth: "100%", objectFit: "contain", marginBottom: "14px" }}
                  referrerPolicy="no-referrer"
                  onError={(e) => { e.currentTarget.style.display = "none"; }}
                />
              )}
              <div style={{ fontSize: "10px", fontWeight: 900, color: readableOn(activeColor2, "#111111"), textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: "8px" }}>Now Watching</div>
              <div style={{ fontSize: "26px", fontWeight: 900, lineHeight: 1.1, textTransform: "uppercase", marginBottom: "10px" }}>{activeClip.playerName || "—"}</div>
              {(activeClip.playerPosition || activeClip.playerSchool) && (
                <div style={{ fontSize: "14px", fontWeight: 700, color: "rgba(255,255,255,0.8)", marginBottom: "4px" }}>
                  {[activeClip.playerPosition, activeClip.playerSchool].filter(Boolean).join(" · ")}
                </div>
              )}
              {activeClip.playerEligible && (
                <div style={{ fontSize: "13px", fontWeight: 700, color: "rgba(255,255,255,0.55)", marginBottom: "16px" }}>
                  {formatEligible(activeClip.playerEligible)} Class
                </div>
              )}
              {activeCard?.gradeLabel && (() => {
                const gd = gradeDisplay(activeCard.gradeLabel);
                return (
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "40px", height: "40px", borderRadius: "8px", backgroundColor: gd.bg, border: `2px solid ${gd.border}`, flexShrink: 0 }}>
                      <span style={{ fontSize: "15px", fontWeight: 900, color: "#fff" }}>{gd.short}</span>
                    </div>
                    <div style={{ fontSize: "11px", fontWeight: 800, color: "rgba(255,255,255,0.85)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                      Community<br />Grade: {activeCard.gradeLabel}
                    </div>
                  </div>
                );
              })()}
              {activeCard?.topStrengths?.length > 0 && (
                <div style={{ marginBottom: "14px" }}>
                  <div style={{ fontSize: "10px", fontWeight: 900, color: "#16a34a", textTransform: "uppercase", letterSpacing: "0.08em", borderBottom: "1px solid rgba(255,255,255,0.15)", paddingBottom: "4px", marginBottom: "6px" }}>Strengths</div>
                  {activeCard.topStrengths.map((s, i) => (
                    <div key={i} style={{ fontSize: "12px", fontWeight: 800, color: "#fff", textTransform: "uppercase", letterSpacing: "0.02em", padding: "2px 0" }}>{s}</div>
                  ))}
                </div>
              )}
              {activeCard?.topWeaknesses?.length > 0 && (
                <div style={{ marginBottom: "18px" }}>
                  <div style={{ fontSize: "10px", fontWeight: 900, color: "#dc2626", textTransform: "uppercase", letterSpacing: "0.08em", borderBottom: "1px solid rgba(255,255,255,0.15)", paddingBottom: "4px", marginBottom: "6px" }}>Weaknesses</div>
                  {activeCard.topWeaknesses.map((w, i) => (
                    <div key={i} style={{ fontSize: "12px", fontWeight: 800, color: "#fff", textTransform: "uppercase", letterSpacing: "0.02em", padding: "2px 0" }}>{w}</div>
                  ))}
                </div>
              )}
              {/* Only their single most recent long-form video, not a
                  list — this margin is about this one clip playing right
                  now, a whole "Videos" list is what their real profile
                  page is for. Reuses the exact .wd-video-card/.wd-video-
                  thumb classes the profile page's own Videos sidebar
                  defines (that page's global <style> block is always
                  mounted underneath this portal), so the same thumbnail
                  hover-zoom just works here too with nothing new to style. */}
              {activeCard?.recentVideo && (
                <div style={{ marginBottom: "18px" }}>
                  <div style={{ fontSize: "10px", fontWeight: 900, color: activeColor2, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "6px" }}>Recent Video</div>
                  <a
                    href={sanitizeUrl(activeCard.recentVideo.video)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wd-video-card"
                    style={{ display: "block", position: "relative", textDecoration: "none", borderRadius: "8px", overflow: "hidden" }}
                  >
                    <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#111", overflow: "hidden" }}>
                      {activeCard.recentVideo.thumb ? (
                        <img
                          className="wd-video-thumb"
                          src={thumbUrl(activeCard.recentVideo.thumb)}
                          alt={activeCard.recentVideo.title || "Video thumbnail"}
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", transition: "transform 0.4s ease" }}
                          referrerPolicy="no-referrer"
                          onError={(e) => { e.currentTarget.style.display = "none"; }}
                          loading="lazy"
                        />
                      ) : (
                        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <span style={{ color: "#fff", fontSize: "26px" }}>▶</span>
                        </div>
                      )}
                      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.15) 55%, transparent 100%)", pointerEvents: "none" }} />
                      {activeCard.recentVideo.title && (
                        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "8px 10px" }}>
                          <h3 style={{ color: "#fff", fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.02em", lineHeight: 1.2, textShadow: "0 1px 4px rgba(0,0,0,0.7)" }}>
                            {activeCard.recentVideo.title}
                          </h3>
                        </div>
                      )}
                    </div>
                  </a>
                </div>
              )}
              {/* Game info scrapped from Shorts entirely (mobile already
                  dropped it — see that per-slide comment; this was the
                  last place it still showed, desktop's own left margin).
                  Admin can still tag a CFB Short to its game (GameSlug) —
                  that's just not surfaced anywhere in this feed anymore,
                  gameInfo is simply never read here now. */}
              {/* If this was opened from that exact player's own page (see
                  originPlayerSlug — WatchButton passes its own player's
                  slug through) and their own clip is what's active, this
                  link would just navigate to the page already sitting
                  underneath the overlay — a same-route Link React Router
                  won't necessarily even re-render for. Closing instead
                  reveals it directly, which is the same result and doesn't
                  depend on that. Anyone else's clip still navigates
                  normally, same as always. */}
              {activeClip.playerSlug && (
                activeClip.playerSlug === originPlayerSlug ? (
                  <button
                    onClick={onClose}
                    style={{ display: "inline-block", fontSize: "12px", fontWeight: 900, color: "#fff", background: activeColor1, border: `2px solid ${activeColor2}`, borderRadius: "8px", padding: "9px 16px", textDecoration: "none", textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer" }}
                  >
                    View Full Profile →
                  </button>
                ) : (
                  <Link
                    to={`/player/${activeClip.playerSlug}`}
                    style={{ display: "inline-block", fontSize: "12px", fontWeight: 900, color: "#fff", background: activeColor1, border: `2px solid ${activeColor2}`, borderRadius: "8px", padding: "9px 16px", textDecoration: "none", textTransform: "uppercase", letterSpacing: "0.04em" }}
                  >
                    View Full Profile →
                  </Link>
                )
              )}
            </div>
          )}
        </div>
      )}

      {/* Center — the video column itself. Full-bleed width on mobile;
          capped to its own native 9:16 (never wider than the viewport is
          tall) on desktop, so the two side margins actually have room to
          exist instead of the video eating the whole monitor. */}
      <div className="wd-watch-col" style={{ position: "relative", width: isMobile ? "100%" : "min(100%, calc((100dvh / var(--pz, 1) - var(--wd-anchor, 0px)) * 9 / 16))", flexShrink: 0, background: isMobile ? activeColor1 : "#000" }}>
        {/* The single, fixed video layer — always covers exactly whichever
            slide is currently scrolled into view, since every slide is one
            full viewport tall (see .wd-watch-slide). Sits behind the
            scrollable list below (DOM order = stacking order here, no
            z-index needed) so touch/scroll gestures still reach the
            scrollable container above it instead of getting captured by
            the iframe first. Sized/centered via mobileFrameStyle (see its
            own comment above) — on mobile this box IS exactly the video's
            9:16, so whatever's left of .wd-watch-col around it (this div's
            own activeColor1 background, set above) is what actually shows
            as the "bars," not YouTube's own internal letterboxing. */}
        {/* Wraps (rather than being) the sized/centered box — .wd-watch-
            video-layer's own CSS class forces width/height:100% !important
            (needed so the iframe inside it always fills whatever box it's
            given, mobile or desktop), which would silently win over trying
            to set a smaller size on that same element inline. Nesting the
            actual sizing on a plain wrapper div one level up sidesteps
            that: the video layer's own 100%/100% then resolves against
            THIS box, not .wd-watch-col directly. */}
        <div style={{ ...mobileFrameStyle, overflow: "hidden" }}>
          <div ref={videoLayerRef} className="wd-watch-video-layer" style={{ position: "absolute", inset: 0, background: "#000", overflow: "hidden" }} />
        </div>
        {/* We-Draft's own branded spinner, not YouTube's — sits above the
            video layer but below the scrollable slide chrome (pointer
            events off, since it's purely a "hang on" indicator, never
            something to click through). Same mobileFrameStyle box as the
            video itself, so it never covers the colored bars alongside it. */}
        {videoLoading && (
          <div style={{ ...mobileFrameStyle, zIndex: 1, display: "flex", alignItems: "center", justifyContent: "center", background: "#000", pointerEvents: "none" }}>
            <LoadingSpinner size={48} />
          </div>
        )}
        <div
          className="wd-watch-scroll"
          style={{ position: "absolute", inset: 0, overflowY: "auto", scrollSnapType: "y mandatory", WebkitOverflowScrolling: "touch" }}
        >
          {feed.map((clip, i) => {
            const isDraftClip = !!clip.isDraft;
            const headerGradient = isDraftClip
              ? `linear-gradient(120deg, #1a1a1a, ${SITE_GOLD})`
              : `linear-gradient(120deg, ${color1}, ${color2})`;
            return (
              <div
                key={i}
                ref={(el) => { slideRefs.current[i] = el; }}
                data-idx={i}
                className="wd-watch-slide"
                style={{ position: "relative", width: "100%", scrollSnapAlign: "start" }}
              >
                {/* Per-slide branded header — same gradient/label logic as
                    the small popover's own header, just overlaid on the
                    video instead of sitting above it (there's no room to
                    spare in a true full-screen layout). Shows the clip's
                    own player name once the feed extends past
                    initialClips (or immediately, on desktop, where the
                    left margin already needs it — see activeClip above).
                    The badge itself is a real link to that player's page
                    (even on a Draft-labeled clip — the label reads
                    differently, but it's still that same real player's
                    highlight) — pointerEvents:none on the backdrop wrapper
                    keeps the rest of that gradient area from swallowing
                    scroll gestures, re-enabled just on the badge so it's
                    still tappable. */}
                <div style={{ position: "absolute", top: 0, left: 0, right: 0, padding: "14px 14px 20px", backgroundImage: "linear-gradient(to bottom, rgba(0,0,0,0.55), transparent)", pointerEvents: "none" }}>
                  {clip.playerSlug ? (
                    <Link
                      to={`/player/${clip.playerSlug}`}
                      style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "5px 10px", borderRadius: "20px", backgroundImage: headerGradient, textDecoration: "none", pointerEvents: "auto" }}
                    >
                      {isDraftClip ? <span style={{ fontSize: "12px" }}>🏈</span> : <img src="/wd-icon.png" alt="" style={{ width: "13px", height: "13px", objectFit: "contain" }} />}
                      <span style={{ fontSize: "10px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                        {isDraftClip ? "NFL Draft" : (clip.playerName || "Watch")}
                      </span>
                    </Link>
                  ) : (
                    <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "5px 10px", borderRadius: "20px", backgroundImage: headerGradient }}>
                      {isDraftClip ? <span style={{ fontSize: "12px" }}>🏈</span> : <img src="/wd-icon.png" alt="" style={{ width: "13px", height: "13px", objectFit: "contain" }} />}
                      <span style={{ fontSize: "10px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                        {isDraftClip ? "NFL Draft" : (clip.playerName || "Watch")}
                      </span>
                    </div>
                  )}
                </div>
                {/* Game tag scrapped on mobile — desktop still gets it in
                    the left margin (there's a side to put it on there);
                    mobile has no equivalent margin, and it competed for the
                    same bottom-of-video real estate the "more info" panel
                    now owns (see the persistent chrome below), so it's
                    gone here entirely rather than fighting for the same
                    space. */}
              </div>
            );
          })}
        </div>

        {/* Persistent chrome — close + mute float above every slide rather
            than living inside one, so they're always reachable regardless
            of scroll position. Anchored to this column (not the whole
            screen) so on desktop they hug the video itself instead of
            stranding out at the browser window's outer edges. */}
        <button
          onClick={onClose}
          aria-label="Close"
          style={{
            position: "absolute", top: "max(14px, env(safe-area-inset-top))", right: "14px", zIndex: 1,
            width: "36px", height: "36px", borderRadius: "50%",
            background: "rgba(0,0,0,0.55)", border: "1px solid rgba(255,255,255,0.4)",
            color: "#fff", fontSize: "20px", cursor: "pointer", lineHeight: 1,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >
          ×
        </button>
        <button
          onClick={toggleMute}
          aria-label={muted ? "Unmute" : "Mute"}
          style={{
            position: "absolute", bottom: isMobile ? "max(90px, calc(env(safe-area-inset-bottom) + 76px))" : "14px", right: "14px", zIndex: 1,
            width: "38px", height: "38px", borderRadius: "50%",
            background: "rgba(0,0,0,0.55)", border: "1px solid rgba(255,255,255,0.4)",
            color: "#fff", fontSize: "16px", cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
        >
          {muted ? "🔇" : "🔊"}
        </button>

        {/* Persistent, site-wide (not tied to whoever's active clip is)
            YouTube subscribe link — sub_confirmation=1 opens the channel
            with YouTube's own subscribe dialog already up rather than just
            landing on the channel page. Bottom-left mirrors the mute
            button's own bottom-right placement/offset, including the same
            "make room for the mobile Watch Next strip" bump. */}
        <a
          href="https://www.youtube.com/@kingcoldsports?sub_confirmation=1"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Subscribe to @kingcoldsports on YouTube"
          title="Subscribe on YouTube"
          style={{
            position: "absolute", bottom: isMobile ? "max(90px, calc(env(safe-area-inset-bottom) + 76px))" : "14px", left: "14px", zIndex: 1,
            display: "flex", alignItems: "center", gap: "6px",
            background: "#FF0000", border: "1px solid rgba(255,255,255,0.4)", borderRadius: "20px",
            padding: "8px 14px 8px 10px", color: "#fff", fontSize: "12px", fontWeight: 900,
            textDecoration: "none", textTransform: "uppercase", letterSpacing: "0.03em",
            boxShadow: "0 2px 10px rgba(0,0,0,0.4)",
          }}
        >
          <span style={{ fontSize: "14px", lineHeight: 1 }}>▶</span>
          Subscribe
        </a>

        {/* Mobile-only search trigger — desktop's search box lives inline in
            the right margin panel instead (below), so this button (and the
            overlay it opens) only render on mobile. */}
        {isMobile && (
          <button
            onClick={() => { setSearchOpen(true); loadSearchablePlayers(); }}
            aria-label="Search players"
            style={{
              position: "absolute", top: "max(14px, env(safe-area-inset-top))", left: "14px", zIndex: 1,
              width: "36px", height: "36px", borderRadius: "50%",
              background: "rgba(0,0,0,0.55)", border: "1px solid rgba(255,255,255,0.4)",
              color: "#fff", fontSize: "15px", cursor: "pointer", lineHeight: 1,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            🔍
          </button>
        )}

        {isMobile && searchOpen && (
          <div style={{ position: "absolute", inset: 0, zIndex: 3, background: "rgba(0,0,0,0.92)", display: "flex", flexDirection: "column", padding: "max(14px, env(safe-area-inset-top)) 16px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search players with Shorts..."
                style={{ flex: 1, boxSizing: "border-box", background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.35)", borderRadius: "8px", padding: "11px 12px", color: "#fff", fontSize: "14px", fontWeight: 700, outline: "none" }}
              />
              <button
                onClick={() => { setSearchOpen(false); setSearchQuery(""); }}
                aria-label="Close search"
                style={{ width: "36px", height: "36px", borderRadius: "50%", flexShrink: 0, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.35)", color: "#fff", fontSize: "18px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                ×
              </button>
            </div>
            <div className="wd-watch-scroll" style={{ flex: 1, overflowY: "auto" }}>
              {!searchQuery.trim() ? null : searchablePlayers === null || (searchablePlayers.length === 0 && searchResults.length === 0) ? (
                <div style={{ padding: "10px 4px", color: "rgba(255,255,255,0.5)", fontSize: "13px", fontWeight: 700 }}>Loading…</div>
              ) : searchResults.length === 0 ? (
                <div style={{ padding: "10px 4px", color: "rgba(255,255,255,0.5)", fontSize: "13px", fontWeight: 700 }}>No matches</div>
              ) : (
                searchResults.map((r) => (
                  <button
                    key={r.playerId}
                    onClick={() => selectSearchResult(r)}
                    style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: "none", borderBottom: "1px solid rgba(255,255,255,0.1)", padding: "12px 4px", cursor: "pointer" }}
                  >
                    <div style={{ color: "#fff", fontWeight: 900, fontSize: "15px", textTransform: "uppercase" }}>{r.name}</div>
                    {(r.position || r.school) && (
                      <div style={{ color: "rgba(255,255,255,0.55)", fontSize: "12px", fontWeight: 700, marginTop: "2px" }}>
                        {[r.position, r.school].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Mobile-only "more info" trigger — desktop already has this same
            player info sitting permanently in its own left margin, so this
            only exists here. Bottom-center, same row/offset as
            subscribe (left) and mute (right). */}
        {isMobile && (
          <button
            onClick={() => setInfoOpen((o) => !o)}
            aria-label={infoOpen ? "Hide player info" : "Show player info"}
            style={{
              position: "absolute", bottom: "max(90px, calc(env(safe-area-inset-bottom) + 76px))", left: "50%", transform: "translateX(-50%)", zIndex: 1,
              width: "38px", height: "38px", borderRadius: "50%",
              background: "rgba(0,0,0,0.55)", border: "1px solid rgba(255,255,255,0.4)",
              color: "#fff", fontSize: "17px", fontWeight: 900, fontStyle: "italic", fontFamily: "Georgia, serif", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            i
          </button>
        )}

        {/* Mobile-only "more info" panel — player info (grade/strengths/
            weaknesses/link to profile), same data the desktop left margin
            already shows, but there's no margin to put it in here. The
            video keeps playing behind/above it rather than pausing —
            sized to match the fixed bottom-bar band every Short's own
            template already bakes into the clip (a stat callout, team
            colors); the actual game footage above that band is
            deliberately left uncovered. Anchored just above the "Watch
            Next" strip's own content (tuned to roughly clear that strip's
            label + chip row, not the taller button-row offset above it —
            sitting there instead left this covering more of the actual
            video than intended) rather than flush to the video's bottom
            edge; that strip's own z-index (see its own comment) still wins
            on top of this either way if they ever do touch. The outer box
            is pointer-events:none so the video above the panel stays
            scrollable/swipeable; the panel itself re-enables pointer-
            events to be its own interactive surface. */}
        {isMobile && infoOpen && activeClip && (activeClip.playerName || activeClip.playerSlug) && (
          <div style={{ ...mobileFrameStyle, zIndex: 2, pointerEvents: "none" }}>
            <div
              className="wd-watch-scroll"
              style={{
                position: "absolute", left: 0, right: 0, bottom: "max(66px, calc(env(safe-area-inset-bottom) + 52px))", height: "22%", minHeight: "150px",
                overflowY: "auto", pointerEvents: "auto", boxSizing: "border-box",
                background: "rgba(10,10,10,0.94)", borderRadius: "10px", border: `2px solid ${activeColor2}`,
                margin: "0 14px", padding: "10px 44px 10px 14px",
              }}
            >
              <button
                onClick={() => setInfoOpen(false)}
                aria-label="Close player info"
                style={{ position: "absolute", top: "8px", right: "10px", background: "none", border: "none", color: "#fff", fontSize: "20px", cursor: "pointer", lineHeight: 1, padding: "4px" }}
              >
                ×
              </button>
              <div style={{ fontSize: "15px", fontWeight: 900, color: "#fff", textTransform: "uppercase", lineHeight: 1.15 }}>
                {activeClip.playerName || "—"}
              </div>
              {(activeClip.playerPosition || activeClip.playerSchool || activeClip.playerEligible) && (
                <div style={{ fontSize: "12px", fontWeight: 700, color: "rgba(255,255,255,0.75)", marginTop: "2px" }}>
                  {[activeClip.playerPosition, activeClip.playerSchool, activeClip.playerEligible && `${formatEligible(activeClip.playerEligible)} Class`].filter(Boolean).join(" · ")}
                </div>
              )}
              {activeCard?.gradeLabel && (() => {
                const gd = gradeDisplay(activeCard.gradeLabel);
                return (
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "26px", height: "26px", borderRadius: "6px", backgroundColor: gd.bg, border: `2px solid ${gd.border}`, flexShrink: 0 }}>
                      <span style={{ fontSize: "10px", fontWeight: 900, color: "#fff" }}>{gd.short}</span>
                    </div>
                    <span style={{ fontSize: "11px", fontWeight: 800, color: "rgba(255,255,255,0.85)", textTransform: "uppercase" }}>{activeCard.gradeLabel}</span>
                  </div>
                );
              })()}
              {activeCard?.topStrengths?.length > 0 && (
                <div style={{ fontSize: "11px", fontWeight: 800, color: "#16a34a", textTransform: "uppercase", marginTop: "8px" }}>
                  ✓ {activeCard.topStrengths.join(" · ")}
                </div>
              )}
              {activeCard?.topWeaknesses?.length > 0 && (
                <div style={{ fontSize: "11px", fontWeight: 800, color: "#dc2626", textTransform: "uppercase", marginTop: "4px" }}>
                  ✕ {activeCard.topWeaknesses.join(" · ")}
                </div>
              )}
              {activeClip.playerSlug && (
                activeClip.playerSlug === originPlayerSlug ? (
                  <button
                    onClick={onClose}
                    style={{ display: "inline-block", fontSize: "11px", fontWeight: 900, color: "#fff", background: activeColor1, border: `2px solid ${activeColor2}`, borderRadius: "8px", padding: "7px 14px", marginTop: "10px", textTransform: "uppercase", cursor: "pointer" }}
                  >
                    View Full Profile →
                  </button>
                ) : (
                  <Link
                    to={`/player/${activeClip.playerSlug}`}
                    style={{ display: "inline-block", fontSize: "11px", fontWeight: 900, color: "#fff", background: activeColor1, border: `2px solid ${activeColor2}`, borderRadius: "8px", padding: "7px 14px", marginTop: "10px", textDecoration: "none", textTransform: "uppercase" }}
                  >
                    View Full Profile →
                  </Link>
                )
              )}
            </div>
          </div>
        )}

        {/* Mobile-only — desktop gets the vertical "Watch Next" list in the
            right margin instead (below). Tap a name to jump the feed
            straight to their clip instead of scrolling to find it.
            zIndex above the "more info" panel (2) — recommended players
            should always stay reachable/visible on top of it rather than
            the two fighting over the same strip of screen. */}
        {isMobile && recommended.length > 0 && (
          <div style={{ position: "absolute", left: 0, right: 0, bottom: "max(14px, env(safe-area-inset-bottom))", padding: "0 14px", zIndex: 3 }}>
            <div style={{ fontSize: "9px", fontWeight: 900, color: "rgba(255,255,255,0.7)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "6px", paddingLeft: "2px" }}>
              Watch Next
            </div>
            <div style={{ display: "flex", gap: "8px", overflowX: "auto" }}>
              {recommended.map((c) => {
                const style = c.trend ? TREND_STYLE[c.trend.type] : null;
                const schoolInfo = schoolLogoBySchool[c.playerSchool] || {};
                const iconNode = style?.iconImg
                  ? <img src={style.iconImg} alt="" style={{ width: "11px", height: "11px", objectFit: "contain", verticalAlign: "middle" }} />
                  : style?.icon;
                return (
                  <button
                    key={c.playerSlug}
                    onClick={() => jumpToPlayer(c.playerSlug)}
                    style={{
                      flexShrink: 0, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "5px",
                      background: "rgba(0,0,0,0.55)", border: `1px solid ${schoolInfo.color1 || color2}`, borderRadius: "20px",
                      padding: "6px 14px", color: "#fff", fontSize: "12px", fontWeight: 900,
                      textTransform: "uppercase", letterSpacing: "0.03em", cursor: "pointer",
                    }}
                  >
                    {iconNode && <span>{iconNode}</span>}
                    {c.playerName}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right margin — desktop only. Same recommended-players data as
          mobile's bottom strip, laid out as a scrollable vertical list
          instead — a tall narrow column suits that shape much better than
          a short wide one would. Reuses the exact wd-trend2-chip classes
          this page's own "Top 5 Trending" sidebar defines (that big <style>
          block lives in PlayerProfile's own render, which is always
          mounted underneath this portal, so the rules are already in the
          document — nothing new to define here), but colored the same way
          PlayersMentionedList.js colors its own chips: each player's real
          team Color1/Color2 (border + hover-fill, logo box accent), not a
          trend badge color — the logo box always shows their real team
          logo, and a trend (if any) just reads as label text in the
          subtitle now instead of owning the chip's color. */}
      {!isMobile && (
        <div className="wd-watch-scroll" style={{ width: "260px", flexShrink: 0, display: "flex", flexDirection: "column", justifyContent: "flex-start", padding: "20px", overflowY: "auto" }}>
          {/* Search — any player site-wide with a Short, not just whoever's
              already loaded into feed (see searchablePlayers/loadSearchablePlayers
              above). Picking a result jumps to it if already in the feed,
              otherwise appends it as a new clip and jumps there. */}
          <div style={{ position: "relative", marginBottom: "20px" }}>
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={loadSearchablePlayers}
              placeholder="🔍 Search players with Shorts..."
              style={{ width: "100%", boxSizing: "border-box", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.3)", borderRadius: "8px", padding: "10px 12px", color: "#fff", fontSize: "12.5px", fontWeight: 700, outline: "none" }}
            />
            {searchQuery.trim() && (
              <div className="wd-watch-scroll" style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 2, background: "#161616", border: "1px solid rgba(255,255,255,0.2)", borderRadius: "8px", maxHeight: "280px", overflowY: "auto", boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}>
                {searchablePlayers === null || (searchablePlayers.length === 0 && searchResults.length === 0) ? (
                  <div style={{ padding: "10px 12px", color: "rgba(255,255,255,0.5)", fontSize: "12px", fontWeight: 700 }}>Loading…</div>
                ) : searchResults.length === 0 ? (
                  <div style={{ padding: "10px 12px", color: "rgba(255,255,255,0.5)", fontSize: "12px", fontWeight: 700 }}>No matches</div>
                ) : (
                  searchResults.map((r) => (
                    <button
                      key={r.playerId}
                      onClick={() => selectSearchResult(r)}
                      style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: "none", borderBottom: "1px solid rgba(255,255,255,0.08)", padding: "9px 12px", cursor: "pointer" }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(255,255,255,0.06)"; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = "none"; }}
                    >
                      <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase" }}>{r.name}</div>
                      {(r.position || r.school) && (
                        <div style={{ color: "rgba(255,255,255,0.55)", fontSize: "11px", fontWeight: 700, marginTop: "2px" }}>
                          {[r.position, r.school].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          {recommended.length > 0 && (
            <>
              <div style={{ fontSize: "10px", fontWeight: 900, color: "rgba(255,255,255,0.7)", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: "10px" }}>
                Watch Next
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {recommended.map((c) => {
                  const style = c.trend ? TREND_STYLE[c.trend.type] : null;
                  const schoolInfo = schoolLogoBySchool[c.playerSchool] || {};
                  const color1 = schoolInfo.color1 || SITE_BLUE;
                  const color2 = schoolInfo.color2 || SITE_GOLD;
                  // The logo box always shows the player's real team logo
                  // when one's on file. Only falls back to the trend icon
                  // (or a plain play glyph) for a school with no logo yet.
                  const logoNode = schoolInfo.logo ? (
                    <img
                      src={sanitizeUrl(schoolInfo.logo)}
                      alt={c.playerSchool}
                      style={{ width: "70%", height: "70%", objectFit: "contain" }}
                      referrerPolicy="no-referrer"
                      onError={(e) => { e.currentTarget.style.display = "none"; }}
                    />
                  ) : style?.iconImg ? (
                    <img src={style.iconImg} alt="" style={{ width: "18px", height: "18px", objectFit: "contain" }} />
                  ) : (style?.icon || "▶");
                  return (
                    <button
                      key={c.playerSlug}
                      onClick={() => jumpToPlayer(c.playerSlug)}
                      className="wd-trend2-chip"
                      style={{ "--c1": color1, "--c2": color2, textAlign: "left", cursor: "pointer" }}
                    >
                      <div className="wd-trend2-logobox">
                        <span className="wd-trend2-logo-icon">{logoNode}</span>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
                        <span className="wd-trend2-name" style={{ fontSize: "13px" }}><span>{c.playerName}</span></span>
                        {(c.playerPosition || c.playerSchool || style) && (
                          <span className="wd-trend2-sub">
                            {[c.playerPosition, c.playerSchool, style?.label].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </div>
                      <span className="wd-trend2-chevron">›</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {/* Fills whatever's left below the list (marginTop:"auto" pushes
              it to the bottom of this flex column) rather than leaving that
              space empty — a short list of recommendations, or none at all,
              otherwise just trails off into bare black. */}
          <div style={{ marginTop: "auto", paddingTop: "24px", display: "flex", justifyContent: "center" }}>
            <img src={WatchLogo} alt="We-Draft.com" style={{ width: "70%", maxWidth: "180px", objectFit: "contain" }} />
          </div>
        </div>
      )}
    </div>
  );
}

// ── Renders evaluation text with lines starting in •, -, or * grouped into
// real bullet lists; everything else renders as normal paragraphs. Used
// anywhere a saved evaluation is displayed (Scout's Take, public feed,
// archived snapshot, export card) so plain text still works unchanged.
// hideFromLine: when set, every line at or past that index (0-based, raw
// "\n"-split lines, same count TruncatedEvaluationText uses) still renders
// but with display:none — so collapsed text stays in the DOM for crawlers
// instead of being cut out, and looks exactly like the old sliced version.
function renderEvaluationText(text, keyPrefix = "ev", hideFromLine = null) {
  if (!text) return null;
  const lines = text.split("\n");
  const blocks = [];
  let currentList = [];
  const isHidden = (lineIdx) => hideFromLine != null && lineIdx >= hideFromLine;

  const flushList = () => {
    if (currentList.length > 0) {
      blocks.push(
        <ul
          key={`${keyPrefix}-ul-${blocks.length}`}
          style={{
            margin: "0 0 8px 0",
            paddingLeft: "20px",
            listStyleType: "disc",
            listStylePosition: "outside",
            ...(currentList.every((item) => isHidden(item.lineIdx)) ? { display: "none" } : {}),
          }}
        >
          {currentList.map((item, i) => (
            <li key={i} style={{ display: isHidden(item.lineIdx) ? "none" : "list-item", marginBottom: "4px" }}>{item.text}</li>
          ))}
        </ul>
      );
      currentList = [];
    }
  };

  lines.forEach((line, lineIdx) => {
    const trimmed = line.trim();
    const bulletMatch = trimmed.match(/^[•\-*]\s+(.*)/);
    if (bulletMatch) {
      currentList.push({ text: bulletMatch[1], lineIdx });
    } else {
      flushList();
      if (trimmed) {
        blocks.push(<p key={`${keyPrefix}-p-${blocks.length}`} style={{ margin: "0 0 8px 0", ...(isHidden(lineIdx) ? { display: "none" } : {}) }}>{trimmed}</p>);
      }
    }
  });
  flushList();
  return blocks;
}

const PUBLIC_EVAL_LINE_LIMIT = 8;

// ── Truncates a public evaluation to PUBLIC_EVAL_LINE_LIMIT lines (not
// characters) with a Show More/Less toggle. Line-based so a bulleted
// evaluation never gets cut mid-bullet — each hidden/shown unit is always a
// whole line. Collapsed lines are hidden with CSS, not removed, so the full
// Scout's Take is in the DOM (and the prerendered HTML) before any click.
// Only used in the Public Evaluations feed. ──
function TruncatedEvaluationText({ text, keyPrefix, color }) {
  const [expanded, setExpanded] = useState(false);
  if (!text) return null;
  const isLong = text.split("\n").length > PUBLIC_EVAL_LINE_LIMIT;
  return (
    <>
      {renderEvaluationText(text, keyPrefix, isLong && !expanded ? PUBLIC_EVAL_LINE_LIMIT : null)}
      {isLong && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="font-black uppercase hover:underline"
          style={{ fontSize: "11px", letterSpacing: "0.08em", color: color, background: "none", border: "none", padding: 0, cursor: "pointer" }}
        >
          {expanded ? "Show Less" : "Show More"}
        </button>
      )}
    </>
  );
}

// Game Notes / Games Watched for one public evaluation in the feed below
// (read-only — no remove button, unlike the evaluator's own editor). A note
// with actual written text renders as a full card, its grade badge included
// only if one was actually set (neither a grade nor a note is required to
// log a game — see handleAddGameNote's own comment); a note added with no
// text — graded or not — is only a "watched" marker, so it drops into the
// plainer Games Watched row instead and never surfaces a grade at all —
// same with-text/watched-only split as the editor's own panel.
// A game note in the feed: the Scouting Terminal allows 500 words, so a long
// one starts clamped to a few lines with "Read more".
function FeedGameNote({ text, mobile, color }) {
  const [open, setOpen] = useState(false);
  const long = String(text || "").split(/\s+/).length > 60;
  return (
    <div style={{ fontSize: mobile ? "11.5px" : "12.5px", color: "#555", marginTop: "4px", lineHeight: 1.4 }}>
      <div style={{ whiteSpace: "pre-wrap", ...(long && !open ? { display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" } : null) }}>{text}</div>
      {long && (
        <button type="button" onClick={() => setOpen((o) => !o)} style={{ background: "none", border: 0, padding: 0, marginTop: "3px", color, fontWeight: 800, fontSize: mobile ? "10.5px" : "11.5px", cursor: "pointer" }}>
          {open ? "Show less" : "Read more"}
        </button>
      )}
    </div>
  );
}

function GameNotesFeedSection({ gameNotes, color, mobile }) {
  if (!Array.isArray(gameNotes) || gameNotes.length === 0) return null;
  const sorted = [...gameNotes].sort((a, b) => (b.dateMs || 0) - (a.dateMs || 0));
  const withText = sorted.filter((n) => n.note?.trim());
  const watchedOnly = sorted.filter((n) => !n.note?.trim());
  const fmtDate = (ms) => (ms ? ` (${new Date(ms).toLocaleDateString("en-US", { timeZone: "UTC" })})` : "");
  const headingSize = mobile ? "8px" : "14px";
  return (
    <div style={{ padding: mobile ? "0 12px 12px" : "0 16px 16px" }}>
      {withText.length > 0 && (
        <div style={{ marginBottom: watchedOnly.length > 0 ? (mobile ? "8px" : "12px") : 0 }}>
          <div className="font-black uppercase" style={{ fontSize: headingSize, color, letterSpacing: "0.1em", borderBottom: `${mobile ? "1px" : "2px"} solid ${color}`, paddingBottom: mobile ? "3px" : "4px", marginBottom: mobile ? "6px" : "10px" }}>
            Game Notes
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: mobile ? "6px" : "8px" }}>
            {withText.map((n) => {
              const tagInfo = GAME_NOTE_TAGS.find((t) => t.key === n.tag);
              return (
                <div key={n.gameId} style={{ border: "1px solid #eee", borderRadius: "6px", padding: mobile ? "6px 8px" : "8px 10px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                    <div style={{ fontSize: mobile ? "11px" : "12px", fontWeight: 900, color: "#333" }}>
                      vs {n.opponent}{fmtDate(n.dateMs)}
                    </div>
                    {n.tag && (
                      <span style={{ fontSize: "9px", fontWeight: 900, color: "#fff", background: tagInfo?.color || "#999", borderRadius: "10px", padding: "2px 8px", textTransform: "uppercase" }}>
                        {n.tag}
                      </span>
                    )}
                  </div>
                  <FeedGameNote text={n.note} mobile={mobile} color={color} />
                </div>
              );
            })}
          </div>
        </div>
      )}
      {watchedOnly.length > 0 && (
        <div>
          <div style={{ fontSize: mobile ? "8px" : "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "6px" }}>
            Games Watched
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {watchedOnly.map((n) => (
              <span key={n.gameId} style={{ fontSize: mobile ? "10px" : "11px", fontWeight: 800, color: "#555", background: "#f3f3f3", borderRadius: "20px", padding: "3px 10px" }}>
                vs {n.opponent}{fmtDate(n.dateMs)}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Grade scale/labels/display — module scope (pure, no component state)
// so WatchFullscreenFeed's own left-margin player card can reuse the exact
// same grade treatment as the rest of this page without duplicating it,
// not just PlayerProfile's own render. ──
const gradeScale = {
  "Early First Round":1,"Middle First Round":2,"Late First Round":3,"Second Round":4,
  "Third Round":5,"Fourth Round":6,"Fifth Round":7,"Sixth Round":8,"Seventh Round":9,"UDFA":10,
};
// Preview links' sidebar list: the current public class.
const PREVIEW_LIST_YEAR = PUBLIC_PROSPECT_YEARS[0];

const gradeLabels = {
  1:"Early First Round",2:"Middle First Round",3:"Late First Round",4:"Second Round",
  5:"Third Round",6:"Fourth Round",7:"Fifth Round",8:"Sixth Round",9:"Seventh Round",10:"UDFA",
};
const gradeDisplay = (g) => {
  const map = {
    "Watchlist":          { short:"W",   bg:"#5F5E5A", border:"#444441" },
    "Early First Round":  { short:"1st", bg:"#3B6D11", border:"#27500A" },
    "Middle First Round": { short:"1st", bg:"#3B6D11", border:"#27500A" },
    "Late First Round":   { short:"1st", bg:"#3B6D11", border:"#27500A" },
    "Second Round":       { short:"2nd", bg:"#0F6E56", border:"#085041" },
    "Third Round":        { short:"3rd", bg:"#185FA5", border:"#0C447C" },
    "Fourth Round":       { short:"4th", bg:"#BA7517", border:"#854F0B" },
    "Fifth Round":        { short:"5th", bg:"#BA7517", border:"#854F0B" },
    "Sixth Round":        { short:"6th", bg:"#993C1D", border:"#712B13" },
    "Seventh Round":      { short:"7th", bg:"#993C1D", border:"#712B13" },
    "UDFA":               { short:"U",   bg:"#A32D2D", border:"#791F1F" },
  };
  return map[g] || { short:g, bg:"#5F5E5A", border:"#444441" };
};

// "Ellis Robinson IV" → "Robinson": a full name's last name, without a suffix.
const lastNameOf = (name) => String(name || "").replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i, "").split(" ").pop();

// An In The News item's date as ms: a Firestore Timestamp, a Date, ms, an
// ISO string or { seconds }; 0 when there's none.
function newsMs(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === "number") return ts;
  if (typeof ts === "object" && ts.seconds != null) return ts.seconds * 1000;
  const n = Date.parse(ts);
  return Number.isNaN(n) ? 0 : n;
}

export default function PlayerProfile() {
  const { slug } = useParams();
  // Modern look (MODERN_STYLE) — on for every player; ?modern=0 shows the
  // old look for comparison.
  const modern = new URLSearchParams(window.location.search).get("modern") !== "0";
  const navigate = useNavigate();
  const [player, setPlayer] = useState(null);
  const { user, login, profile } = useAuth();
  // Opened through a private preview link (utils/previewLinks.js): the
  // scouting report shows the pitch graphic's sample — Early First Round,
  // its strengths, no weaknesses, the link's NFL fits, #1 in position and
  // class — under a SAMPLE watermark. null otherwise.
  const preview = usePreviewMode();
  const evaluationFormRef = useRef(null);
  // Scouting tabs under the hero — "community" (Scouting Report,
  // the default on every player) or "mine" (My Evaluation).
  // ?tab=talk opens the Talk tab (links from /talk's player search).
  const urlTab = () => (new URLSearchParams(window.location.search).get("tab") === "talk" ? "talk" : "community");
  const [scoutTab, setScoutTab] = useState(urlTab);
  useEffect(() => { setScoutTab(urlTab()); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  // Bio starts collapsed behind a "Show Bio" button so it doesn't push the
  // rest of the page down for visitors who don't want the long writeup.
  const [bioOpen, setBioOpen] = useState(false);
  // Watch button (see WatchButton above) — watchClips is every Short tagged
  // to this player, most-recently-added first (see the video-fetch effect
  // below, which pulls them from the same `videos` collection/
  // AdminPanel.js VideosSection the regular Videos sidebar uses — just
  // filtered to Short === true instead of excluding it). WatchButton plays
  // the first one, then auto-advances backwards through the rest as each
  // one ends. An empty array hides the Watch button entirely.
  const [watchClips, setWatchClips] = useState([]);
  const evaluationTextareaRef = useRef(null);
  const [draftedBy, setDraftedBy] = useState(null);
  const [draftInfo, setDraftInfo] = useState(null);
  const [playerNews, setPlayerNews] = useState([]);
  const [playerVideos, setPlayerVideos] = useState([]);
  // Whether playerVideos are his own (tagged to him) — not teammates' or
  // the site's newest — which decides where In The News sits beside them.
  const [ownVideos, setOwnVideos] = useState(false);
  // The player whose videos have finished loading (the class video waits for it).
  const [videosFor, setVideosFor] = useState("");
  // A current-class player with no Mediavine video of his own plays a
  // classmate's (utils/video/classVideos.js — user, 2026-12-27), so
  // Mediavine doesn't fill the page with any class's clip. Waits for his own
  // videos (a player never swaps one Mediavine target for another). Read once a session.
  const classVideo = useClassVideo(player?.Eligible, { skip: player?.id || "", on: !!player && videosFor === player.id && !player.HolderVideo?.id && !(ownVideos && playerVideos.some((v) => v.mediavineId)) });
  // Videos sidebar shows one video until "Show More Videos" (then +3 a click).
  const [visibleVideoCount, setVisibleVideoCount] = useState(1);
  // ── Measurement pill percentiles — same hover treatment as the
  // comparison page's chips (Comparison.js): hover (tap on touch) fills the
  // pill with color1 and swaps the value for its percentile among every
  // drafted player at the position. Tables come from the weekly
  // compSnapshots/pct_{Position} doc (a few KB — see
  // utils/snapshotBuilders.js); the latest drafted class's own pages use
  // the "classes before theirs" cutoff so a player isn't ranked against
  // himself. No doc yet (before the first rebuild) = pills stay static. ──
  const [pctTables, setPctTables] = useState(null);
  const [activePill, setActivePill] = useState(null);
  const pillPointerType = useRef("mouse");
  useEffect(() => {
    if (!player?.Position) { setPctTables(null); return; }
    let cancelled = false;
    getSiteSnapshot(`pct_${player.Position}`).then((snap) => {
      if (cancelled) return;
      const cutoffs = snap?.cutoffs;
      setPctTables(cutoffs ? (cutoffs[String(parseInt(player.Eligible, 10))] || cutoffs.all || null) : null);
    });
    return () => { cancelled = true; };
  }, [player?.Position, player?.Eligible]);
  const [branding, setBranding] = useState(null);
  const cfbLogoRef = useRef("");
  const schoolSlugRef = useRef("");
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  // The phone-first layout (components/player/PlayerMobileLayout.jsx) — on
  // for everyone (utils/mobileV2.js; ?mobile=old switches a device back).
  // Never on preview links.
  const [mobileV2Pref] = useState(() => readMobileV2());
  // The phone layout's class list (a bottom sheet) — closed on every new player.
  const [classSheet, setClassSheet] = useState(false);
  useEffect(() => { setClassSheet(false); }, [slug]);
  // Phones: his team's in-progress game, while there is one — the hero
  // toolbar swaps Watch for Follow Live (and drops Evaluate) then.
  const mobileLiveGame = usePlayerLiveGame(isMobile ? player : null);
  const [evalCount, setEvalCount] = useState(0);
  const [seoDataReady, setSeoDataReady] = useState(false);
  const [brandingReady, setBrandingReady] = useState(false);
  // The player's headshot (playerPhotos, Admin → Content → Photos) — the
  // hero's left side when there is one, with the team logo moved right.
  const [headshot, setHeadshot] = useState("");
  // His jersey number (playerPhotos/{id}.jersey, from ESPN's roster — see
  // utils/espnHeadshots.js); the hero shows it in front of the team logo.
  const [jersey, setJersey] = useState("");
  // The ESPN athlete id his headshot was matched on — turns on the Stats
  // tab (PlayerEspnStats); the sidebar's PlayerStatsCard then shows just
  // the season totals, ESPN's numbers with CFBD's ranks.
  const [espnId, setEspnId] = useState("");
  // ESPN came back with no stats for him: the tab goes away again.
  const [espnEmpty, setEspnEmpty] = useState(false);
  const [headshotReady, setHeadshotReady] = useState(false);
  const [pageVisible, setPageVisible] = useState(false);
  // Find Comparison button — gated on config/features.comparisonEnabled
  // (toggled in Admin > Branding > Misc, see AdminPanel.js's
  // ComparisonFeatureToggle) while the public comps calculator
  // (src/pages/Comparison.js) is still in development. Defaults hidden.
  const [comparisonEnabled, setComparisonEnabled] = useState(false);

  const [grade, setGrade] = useState("");
  const [strengths, setStrengths] = useState([]);
  const [weaknesses, setWeaknesses] = useState([]);
  const [nflFit, setNflFit] = useState("");
  const [evaluation, setEvaluation] = useState("");
  // Goes up to open Share Evaluation after a save (the once-a-day prompt).
  const [evalSharePrompt, setEvalSharePrompt] = useState(0);
  const [plusNudge, setPlusNudge] = useState(false); // the mini We-Draft+ ad after a save (utils/plusNudge.js)
  const [visibility, setVisibility] = useState("public");
  // Per-game notes on this player's evaluation — one tag(grade)+note per
  // final game they played in (see the "Game Notes" panel below the
  // evaluation textarea). The written note is optional — grading a game
  // with no note attached is just a "watched" marker and renders under
  // Games Watched instead (see gameNotesWithText/gameNotesWatchedOnly).
  // Stored as part of the same evaluation doc, not a separate collection —
  // {gameId, opponent, dateMs, tag, note} per entry, with opponent/dateMs
  // captured at add time so displaying an already-added note never needs
  // to re-fetch or re-hold onto the full games list.
  const [gameNotes, setGameNotes] = useState([]);
  const [showGameNotes, setShowGameNotes] = useState(false);
  const [availableGames, setAvailableGames] = useState(null); // null = not fetched yet
  const [gamesLoading, setGamesLoading] = useState(false);
  const [selectedGameId, setSelectedGameId] = useState("");
  const [noteTag, setNoteTag] = useState("");
  const [noteText, setNoteText] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  // When this user first evaluated this player (firstEvaluatedAt).
  const [firstEvaluated, setFirstEvaluated] = useState(null);
  const [saving, setSaving] = useState(false);
  const [traits, setTraits] = useState({});
  const [communityLive, setCommunity] = useState({ avgGrade: null, topStrengths: [], topWeaknesses: [], topFits: [] });
  // avgGrade 1 = Early First Round.
  // Memoized: effects key on community.topFits, so it must keep its identity.
  const previewCommunity = useMemo(() => (preview
    ? { avgGrade: 1, topStrengths: PITCH_STRENGTHS.map(([term, pct]) => ({ term, pct })), topWeaknesses: [], topFits: [] }
    : null), [preview]);
  const community = previewCommunity || communityLive;
  // Most recent updatedAt across every scouting evaluation on this player
  // (public or private — a private eval still moves the Community
  // Grade/Strengths/Weaknesses/Fits percentages shown on the page, so it
  // counts as "the page changed" even though the eval text itself is never
  // shown). Computed for free off the same evaluations read the community
  // stats above already require — no extra fetch. ──
  const [lastEvalUpdate, setLastEvalUpdate] = useState(null);
  const [publicFeed, setPublicFeed] = useState([]);
  const [visibleCount, setVisibleCount] = useState(3);
  const [fitLogos, setFitLogos] = useState([]);
  const [nflFitLogo, setNflFitLogo] = useState("");
  const [feedLogoCache, setFeedLogoCache] = useState({});
  const [archivedEval, setArchivedEval] = useState(null);
  const [archiving, setArchiving] = useState(false);
  const [playerStats, setPlayerStats] = useState(null);
  const [trend, setTrend] = useState(null);
  // Whether the signed-in user follows this player — separate from evaluations/
  // reactions above, stored at users/{uid}/follows/{playerId} so "My Feed"
  // (MyFeed.js) can list a user's own follows without a collection-group scan.
  const [following, setFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  // Trending Up / Breakout / On Fire tag tooltips each manage their own
  // show/hide + position state internally now (see TrendTag) — they used
  // to live here as three separate booleans this component threaded
  // through onMouseEnter/onMouseLeave/onClick by hand.

  // ── Sponsored margin ads (Homage) — desktop-only, wide-viewport-only.
  // Layout (width + per-side offset) is measured from the actual rendered
  // content grid via mainGridRef, not estimated from window.innerWidth minus
  // an assumed 1600px — that guess doesn't account for padding, box-sizing,
  // or the scrollbar, which is why it kept hugging the edge incorrectly. ──
  const mainGridRef = useRef(null);
  const [adData, setAdData] = useState(null);
  const [allAds, setAllAds] = useState([]);
  const [adTeamLogos, setAdTeamLogos] = useState({});
  // false until the first ad fetch settles — AdBanner's slot holds its
  // height until then so the evaluation form below doesn't jump.
  const [adsResolved, setAdsResolved] = useState(false);
  const [adVisible, setAdVisible] = useState(false);
  const [adTeamBranding, setAdTeamBranding] = useState(null);
  // We-Draft+ members: no ads, nothing fetched (utils/adFree.js).
  const adFree = useAdFree();
  // Homage spots go quiet once a network is picked (ads/adConfig.js); the
  // AdSlot in the same spot takes over.
  const newAds = homageRetired();

  // ── Draft class sidebar ──
  const [draftClassPlayers, setDraftClassPlayers] = useState([]);
  const [draftClassLoading, setDraftClassLoading] = useState(false);
  const [classRankLive, setClassRank] = useState(null);
  // We-Draft rank within the player's own position group, from the grade
  // ranking — set explicitly (not derived from the sidebar list's order)
  // because the drafted class's sidebar is shown in *draft* order, and the
  // rank must stay the We-Draft rank. null = derive from list position
  // (the live build's list is grade-ordered, so that's the same thing).
  const [positionRankLive, setPositionRank] = useState(null);
  const [classSizeLive, setClassSize] = useState(0);
  // Preview: #1 in their class and position (the link carries the counts).
  const classRank = preview ? 1 : classRankLive;
  const positionRank = preview ? 1 : positionRankLive;
  const classSize = preview ? (preview.classOf || classSizeLive || 1) : classSizeLive;


  // ── Margin ad placement + size, measured off the content grid's real
  // gutters (shared with MarginAds.js — see useMarginAdFit). The grid has
  // its own 60px horizontal padding (see the style below), so the visible
  // sidebar starts 60px inside the measured box edge; that padding is
  // subtracted or the ad would center against invisible padding. Re-measured
  // once pageVisible flips true, since the grid has no real size before. ──
  const CONTENT_H_PADDING = 60;
  const adFit = useMarginAdFit({ contentRef: mainGridRef, horizontalPadding: CONTENT_H_PADDING, isMobile, watch: [pageVisible] });
  const showMarginAds = adFit.show && !preview && !adFree && !newAds; // no ads on preview links or for members

  useEffect(() => {
    const handler = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener("resize", handler);

    return () => window.removeEventListener("resize", handler);
  }, []);

  // Find Comparison button visibility — same config/features doc the new
  // /comparison page itself checks (see Comparison.js), so the button never
  // shows while the route it points to is still blocked. Site-wide, not
  // per-player, so this only needs to fetch once.
  useEffect(() => {
    let cancelled = false;
    getDoc(doc(db, "config", "features"))
      .then((snap) => { if (!cancelled) setComparisonEnabled(!!snap.exists() && snap.data().comparisonEnabled === true); })
      .catch((e) => { console.error("Comparison feature-flag fetch error:", e); if (!cancelled) setComparisonEnabled(false); });
    return () => { cancelled = true; };
  }, []);

  // Skews raw percentages so bars read as "more filled" at a glance — a low
  // exponent (< 0.5) pushes small percentages up more aggressively than a
  // straight square root did. Tune BAR_SKEW_EXPONENT to taste: lower = fuller.
  const BAR_SKEW_EXPONENT = 0.3;
  const barPct = (pct) => Math.pow(pct/100, BAR_SKEW_EXPONENT) * 100;

  const bannedWords = ["faggot","nigger","monkey","nigga","fuck"];
  const containsProfanity = (text) => {
    if (!text) return false;
    return bannedWords.some((w) => text.toLowerCase().includes(w));
  };

  // ── Reset immediately when navigating to a new player, so stale content
  // (old team colors, old name, etc.) doesn't linger while the next player's
  // data streams in piecemeal — and jump the viewport back to the top. ──
  useEffect(() => {
    setPlayer(null);
    setPageVisible(false);
    setSeoDataReady(false);
    setBrandingReady(false);
    setLastEvalUpdate(null);
    // draftedBy/draftInfo used to survive a slug change untouched — the
    // draftOrder lookup below only ever *sets* them, never clears them, so
    // navigating from a drafted player to a not-yet-drafted (or
    // differently-drafted) one kept showing the previous player's NFL team
    // colors/logo until (if ever) a new draftOrder match happened to
    // overwrite it. Clearing here means every player page starts from the
    // same "not drafted" baseline regardless of what the last one showed.
    setDraftedBy(null);
    setDraftInfo(null);
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [slug]);

  // ── Tells Prerender.io's headless browser when this page's SEO-critical
  // data — grades/evaluations (below) AND school branding/logo (separate
  // fetch, see the branding effect above) — has actually finished loading,
  // instead of letting it guess via a fixed timeout or the browser's `load`
  // event, which fires once the JS bundle executes, long before the
  // Firestore reads this page depends on have resolved. Without this,
  // Prerender.io can snapshot the page mid-fetch — sidebar stuck on
  // "Loading...", grade sections empty, or (as seen after the first fix
  // attempt) the school logo box rendering empty even though the flair icon
  // loaded fine, since that one comes from a separate fetch this didn't
  // originally account for. Requires ALL tracked fetches to report ready,
  // not just one, so a single slow dependency can't slip through again. A
  // capped safety timeout forces readiness anyway after 8s so a slow or
  // failed fetch can't hang Prerender.io indefinitely. ──
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.prerenderReady = false;
    const safetyTimer = setTimeout(() => { window.prerenderReady = true; }, 8000);
    return () => clearTimeout(safetyTimer);
  }, [slug]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (seoDataReady && brandingReady && headshotReady) window.prerenderReady = true;
  }, [seoDataReady, brandingReady, headshotReady]);

  useEffect(() => {
    if (!player?.id) return undefined;
    let live = true;
    setHeadshot(""); setJersey(""); setHeadshotReady(false); setEspnId(""); setEspnEmpty(false);
    getDoc(doc(db, "playerPhotos", player.id))
      .then((snap) => {
        if (!live) return;
        const hs = snap.exists() ? snap.data().headshot : null;
        setHeadshot(hs?.url || "");
        setJersey(snap.exists() && snap.data().jersey != null ? String(snap.data().jersey).trim() : "");
        setEspnId(hs?.espnId ? String(hs.espnId) : "");
      })
      .catch(() => {})
      .finally(() => { if (live) setHeadshotReady(true); });
    return () => { live = false; };
  }, [player?.id]);

  useEffect(() => {
    const fetch = async () => {
      try {
        // Usually already in flight since app boot (utils/playerPrefetch.js).
        const snap = await takePlayerBySlug(slug);
        if (!snap.empty) {
          const d = snap.docs[0];
          const data = {...d.data()};
          const fortyKey = Object.keys(data).find((k) => k.replace(/\s/g,"") === "40Yard");
          if (fortyKey) data["40 Yard"] = data[fortyKey];
          setPlayer({ id:d.id, ...data });
          return;
        }
        // No live player on this slug — it may be a former one (name/
        // position/class edit via AdminPanel.js, or a Transfer Portal
        // class bump's scheduled Feb 1 change — see
        // scripts/applyPendingSlugChanges.js). playerSlugRedirects/{slug}
        // is written every time a slug changes for any reason, keyed by
        // the OLD slug, so a stale bookmark/shared link/search result
        // still lands on the right page instead of a dead end.
        const redirectSnap = await getDoc(doc(db,"playerSlugRedirects",slug));
        if (redirectSnap.exists() && redirectSnap.data().newSlug) {
          navigate(`/player/${redirectSnap.data().newSlug}`, { replace: true });
        }
      } catch(e) { console.error(e); }
    };
    fetch();
  }, [slug, navigate]);

  // Mobile "stuck loading forever" watchdog — see the hook's own comment.
  // First written inline here; now shared with every other page that has
  // this same "load one thing by slug, spinner until it lands" shape.
  useMobileStuckPageWatchdog(!player, slug, { enabled: isMobile });

  // ── Fade the page in once the core player doc has loaded, instead of
  // popping straight to fully-rendered content. ──
  useEffect(() => {
    if (!player) return;
    const t = setTimeout(() => setPageVisible(true), 20);
    return () => clearTimeout(t);
  }, [player]);

  // ── Sponsored margin ads (Homage). Deliberately deferred to be the very
  // last network call the page makes: waits for pageVisible (so it never
  // competes with real content), then adds its own delay on top. Selection
  // priority: (1) the team that actually drafted this player, if drafted —
  // feels intentional rather than random; (1b) undrafted: the player's own
  // school's CFB ad (cfbAds, AdminAdsManager.js) — a default only, never
  // added to the NFL team grid, so the visitor can still switch to any NFL
  // team and there's no way back to it but a reload; (2) the player's college's NFL
  // affiliate (Schools sheet's NFL column — a scouting/feeder relationship,
  // not a draft outcome) for undrafted prospects; (3) random, as a last
  // resort. Fails silently — an ad that doesn't load should never be
  // visible as a broken/blank state. ──
  useEffect(() => {
    // Not gated on the rails being visible: AdBanner (above My Evaluation)
    // shows this same ad on desktops too narrow for the rails, and
    // MobileAdCard takes that spot on phones.
    if (!pageVisible || adFree || newAds) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        // One read from the weekly ads snapshot (see utils/siteSnapshots.js
        // — falls back to the ads collection if it's missing).
        const [ads, cfbAds, logos] = await Promise.all([
          fetchAds(),
          !draftedBy && branding?.school ? fetchCfbAds() : [],
          fetchAdTeamLogos(),
        ]);
        if (!cancelled) setAdTeamLogos(logos);
        const schoolAd = cfbAds.find((a) => a.School === branding?.school) || null;
        if (!cancelled && (ads.length > 0 || schoolAd)) {
          setAllAds(ads);
          const draftedAd = draftedBy ? ads.find((a) => a.Team === draftedBy) : null;
          const affiliateAd = !draftedAd && branding?.nflAffiliate
            ? ads.find((a) => a.Team === branding.nflAffiliate)
            : null;
          setAdData(draftedAd || schoolAd || affiliateAd || ads[Math.floor(Math.random() * ads.length)]);
        }
      } catch (e) { /* ads are non-critical — fail silently */ }
      if (!cancelled) setAdsResolved(true);
    }, 1500);
    return () => { cancelled = true; clearTimeout(t); };
  }, [pageVisible, adFree, newAds, draftedBy, branding?.nflAffiliate, branding?.school]);

  useEffect(() => {
    if (!adData) return;
    const t = setTimeout(() => setAdVisible(true), 20);
    return () => clearTimeout(t);
  }, [adData]);

  // ── The right-side ad card is stylized to whichever team is currently
  // selected (shared `adData` state, driven by the left card's picker) —
  // pull that team's real Color1/Color2/Logo from the nfl collection.
  // Tagged with the team it belongs to (_for): the rail cards keep the
  // previous team's colors for the moment a switch takes, while AdBanner
  // waits for a match rather than showing mismatched colors. ──
  useEffect(() => {
    // A CFB ad is always this player's own school — reuse its branding.
    if (isCfbAd(adData)) {
      setAdTeamBranding(branding ? {
        Color1: branding.color1, Color2: branding.color2, Logo1: branding.logo1, LogoDark: branding.logoDark,
        Wordmark: branding.wordmark, WordmarkDark: branding.wordmarkDark, Mascot: branding.mascot,
        _for: adData.School,
      } : null);
      return;
    }
    if (!adData?.Team) { setAdTeamBranding(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, "nfl", adData.Team));
        if (!cancelled) setAdTeamBranding(snap.exists() ? { ...snap.data(), _for: adData.Team } : { _for: adData.Team });
      } catch (e) {
        // Still tagged, so AdBanner shows (in site colors) instead of waiting forever.
        if (!cancelled) setAdTeamBranding({ _for: adData.Team });
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adData?.Team, adData?.School, branding]);

  useEffect(() => {
    if (!slug) return;
    const fetch = async () => {
      try {
        const q = query(collection(db,"draftOrder"), where("Selection","==",slug));
        const snap = await getDocs(q);
        if (!snap.empty) {
          const d = snap.docs[0].data();
          setDraftedBy(d.Team);
          setDraftInfo({ round:d.Round, pick:d.Pick });
        } else {
          // Explicit, not just relying on the slug-change reset effect above
          // — keeps this effect correct on its own if it's ever re-run
          // without an intervening slug change (e.g. a draftOrder write
          // landing between two renders).
          setDraftedBy(null);
          setDraftInfo(null);
        }
      } catch(e) { console.error(e); }
    };
    fetch();
  }, [slug]);

  useEffect(() => {
    if (!slug) return;
    const fetch = async () => {
      try {
        // These three reads (player news, player articles, school items)
        // don't depend on each other at all — they used to run as
        // sequential awaits, one after another, which on a real network is
        // that many round-trips of latency stacked up for one sidebar feed.
        // Firing them together via Promise.all cuts that to about one
        // round-trip's worth of wall-clock time. Each still has its own
        // try/catch (an unrelated missing index or transient failure in one
        // shouldn't wipe out the others' results).
        const schoolSlug = player?.School ? toTeamSlug(player.School) : null;

        const fetchPlayerNews = async () => {
          try {
            const newsSnap = await getDocs(query(collection(db,"news"), where("active","==",true), where("slugs","array-contains",slug), orderBy("publishedAt","desc")));
            return newsSnap.docs.map((d) => ({ id:d.id, type:"news", _priority:1, ...d.data() }));
          } catch(newsErr) {
            console.warn("News index missing, skipping:", newsErr);
            return [];
          }
        };

        const fetchPlayerArticles = async () => {
          if (!player?.id) return [];
          try {
            const articleSnap = await getDocs(query(collection(db,"articles"), where("status","==","published"), where("playerIds","array-contains",player.id), orderBy("publishedAt","desc")));
            return articleSnap.docs.map((d) => { const data = d.data(); return { id:d.id, type:"article", _priority:1, ...data, title: data.titleShort || data.title }; });
          } catch(articleErr) {
            console.warn("Articles index missing, skipping:", articleErr);
            return [];
          }
        };

        // School articles/news — fill remaining slots when player content is sparse
        const fetchSchoolItems = async () => {
          if (!schoolSlug) return [];
          try {
            const [schoolArticleSnap, schoolNewsSnap] = await Promise.all([
              getDocs(query(collection(db,"articles"), where("status","==","published"), where("slugs","array-contains",schoolSlug), limit(8))),
              getDocs(query(collection(db,"news"), where("active","==",true), where("slugs","array-contains",schoolSlug), limit(8))),
            ]);
            return [
              ...schoolArticleSnap.docs.map((d) => { const data = d.data(); return { id:d.id, type:"article", _priority:2, ...data, title: data.titleShort || data.title }; }),
              ...schoolNewsSnap.docs.map((d) => ({ id:d.id, type:"news", _priority:2, ...d.data() })),
            ];
          } catch(e) { return []; }
        };

        const [playerNewsItems, playerArticleItems, schoolItemsRaw] = await Promise.all([
          fetchPlayerNews(), fetchPlayerArticles(), fetchSchoolItems(),
        ]);

        const existingIds = new Set([...playerNewsItems, ...playerArticleItems].map((n) => n.id));
        const schoolItems = schoolItemsRaw.filter((n) => !existingIds.has(n.id));

        // Ordered with the weekly mocks below (newsItems): newest first.
        setPlayerNews([...playerArticleItems, ...playerNewsItems, ...schoolItems]);
      } catch(e) { setPlayerNews([]); }
    };
    fetch();
  }, [slug, player?.id, player?.School, player?.Last]);

  // The current Weekly Mocks as the top In The News items (utils/
  // weeklyMockNews.js — one cached config read a class; only the latest,
  // they're updated in place), each linking to its class's whole mock
  // (/mocks/{year}) as "2027 Mock Draft: Chiefs Take Simmons". A drafted
  // player gets the mocks of the team that drafted him (its first pick in
  // each — the classes with team pages only); a prospect gets the team that
  // takes him in his class's mock, if any.
  const [weeklyMockItems, setWeeklyMockItems] = useState([]);
  // His own class's current Weekly Mock pick (a prospect only) — Quick
  // facts and the meta description: { year, overall, team, teamName }.
  const [mockPick, setMockPick] = useState(null);
  useEffect(() => {
    let live = true;
    setWeeklyMockItems([]);
    setMockPick(null);
    Promise.all(WEEKLY_YEARS.map((y) => loadWeeklyMockSummary(y))).then((all) => {
      if (!live) return;
      const items = all.filter(Boolean).map((s) => {
        if (draftedBy) {
          const first = hasTeamPages(s.year) ? s.teams?.[draftedBy]?.first : null;
          return first ? { id: `weeklyMock${s.year}`, type: "mock", publishedAt: s.publishedAt, href: weeklyYearHref(s.year), title: weeklyMockPlayerTitle(s.year, draftedBy, lastNameOf(first.name)) } : null;
        }
        const at = s.players?.[player?.id];
        if (at && String(s.year) === String(player?.Eligible)) setMockPick({ year: String(s.year), overall: at.overall, team: at.team, teamName: s.teams?.[at.team]?.name || at.team });
        return at ? { id: `weeklyMock${s.year}`, type: "mock", aboutPlayer: true, publishedAt: s.publishedAt, href: weeklyYearHref(s.year), title: weeklyMockPlayerTitle(s.year, at.team, player.Last) } : null;
      }).filter(Boolean);
      setWeeklyMockItems(items);
    });
    return () => { live = false; };
  }, [draftedBy, player?.id, player?.Last, player?.Eligible]);
  // His class's Draft Risers board (/risers/{year}), when he's on it — an
  // In The News item like the weekly mocks: "2027 Draft Risers: Moore On
  // Fire", dated the board's last save, linking to the board.
  const [riserItems, setRiserItems] = useState([]);
  useEffect(() => {
    let live = true;
    setRiserItems([]);
    if (player?.id && player?.Eligible) riserNewsItem(player).then((it) => live && it && setRiserItems([it])).catch(() => {});
    return () => { live = false; };
  }, [player?.id, player?.Eligible, player?.Last]); // eslint-disable-line react-hooks/exhaustive-deps
  // His Player News hub (/player/{slug}/news, utils/playerHubs.js), once
  // released — pinned at the top of In The News with how long ago it was
  // updated. Admins see an unreleased one too, marked Preview.
  const [hubItems, setHubItems] = useState([]);
  const hubAdmin = profile?.role === "admin";
  useEffect(() => {
    let live = true;
    setHubItems([]);
    if (player?.id && player?.Slug) hubNewsItem(player, { isAdmin: hubAdmin }).then((it) => live && it && setHubItems([it])).catch(() => {});
    return () => { live = false; };
  }, [player?.id, player?.Slug, player?.Eligible, hubAdmin]); // eslint-disable-line react-hooks/exhaustive-deps
  // Portal News (/portal/news, utils/portalNews.js), when he's on it — the
  // same kind of item: "Top Transfer Portal Moves: Heintschel to Florida
  // State", linking to his position's list (/portal/news/qb).
  const [portalItems, setPortalItems] = useState([]);
  useEffect(() => {
    let live = true;
    setPortalItems([]);
    if (player?.id) portalNewsItem(player).then((it) => live && it && setPortalItems((l) => [...l, it])).catch(() => {});
    // …and the Senior Bowl Top Performers (utils/seniorBowlPerf.js).
    if (player?.id) perfNewsItem(player).then((it) => live && it && setPortalItems((l) => [...l, it])).catch(() => {});
    // …and "Meet the Class of 2030", once it's released (utils/classIntro.js).
    if (player?.id) classIntroNewsItem(player).then((it) => live && it && setPortalItems((l) => [...l, it])).catch(() => {});
    // …and his draft-season events — Combine, Senior Bowl, Shrine Bowl, pro day (utils/events.js).
    if (player?.id) eventNewsItems(player).then((its) => live && its.length && setPortalItems((l) => [...l, ...its])).catch(() => {});
    return () => { live = false; };
  }, [player?.id, player?.Last, player?.Eligible]); // eslint-disable-line react-hooks/exhaustive-deps
  // In The News: everything about him (articles, news, the weekly mocks,
  // the risers board, Portal News) newest first, then his school's, newest first.
  // (_priority 0 — the pinned Player News hub — sorts first.)
  const newsItems = [...hubItems, ...weeklyMockItems, ...riserItems, ...portalItems, ...playerNews].sort((a, b) =>
    ((a._priority ?? 1) - (b._priority ?? 1)) || (newsMs(b.publishedAt) - newsMs(a.publishedAt)));

  // ── Videos attached to this player's ID (Google Sheet "Videos" tab synced
  // to the `videos` collection, migrated from slug- to playerId-keyed items —
  // see AdminPanel.js VideosSection). Each video can reference up to 3
  // players, each with its own title/thumb override — fall back to items[0]
  // if this player's own tag has no override set. A video marked Short
  // (AdminPanel.js's own "Format" checkbox) is a 30s-1min vertical clip, not
  // a long-form breakdown — it's excluded from the Videos sidebar entirely
  // and instead feeds the hero toolbar's "▶ Watch" button (watchClips, all
  // of this player's own Shorts, most-recent first — WatchButton plays the
  // newest and auto-advances backwards through the rest) via the same
  // fetch, no second query. Every Short also carries a bit of display info
  // WatchButton uses per-clip: isDraft (Tags includes "Draft" — swaps in a
  // different popover treatment) and gameInfo (a CFB-tagged Short's linked
  // schedule26 game, resolved here into opponent/date/result so the popover
  // never needs its own extra fetch). If the player has no long-form videos
  // of their own, fall back to their current teammates' 3 newest, then the
  // 3 most recently added CFB/Draft videos site-wide (same tag treatment as VideosPage.js, also Short-excluded),
  // using each video's own GenTitle/GenThumb rather than a per-player
  // override since none of these are actually tagged to this player. ──
  useEffect(() => {
    if (!player?.id) return;
    const toMs = (ts) => ts?.toDate?.() ? ts.toDate().getTime() : typeof ts==="number" ? ts : Date.parse(ts)||0;
    const fetch = async () => {
      try {
        const snap = await getDocs(query(collection(db,"videos"), where("playerIds","array-contains",player.id)));
        const all = snap.docs
          .map((d) => {
            const data = d.data();
            const items = Array.isArray(data.items) ? data.items : [];
            const matched = items.find((it) => it.playerId === player.id) || null;
            const first = items[0] || null;
            return {
              id: d.id,
              video: data.Video || "",
              date: data.Date || null,
              short: data.Short === true,
              tags: Array.isArray(data.Tags) ? data.Tags : [],
              gameSlug: data.GameSlug || "",
              // GenTitle/GenThumb (AdminPanel.js VideosSection) are the
              // video's own fallback, set once per video rather than per
              // player — last resort once neither this player's own tag nor
              // the first item on the video has an override set.
              title: matched?.title || first?.title || data.GenTitle || "",
              thumb: matched?.thumb || first?.thumb || data.GenThumb || "",
              mediavineId: data.MediavineId || "",
              publishAt: data.PublishAt || null,
            };
          })
          // publishAt (AdminPanel.js's "Publish At" scheduling field) hides
          // this everywhere on We-Draft until that moment — same idea as a
          // YouTube upload scheduled to go public later, so both flip on
          // together instead of leaking here early.
          .filter((v) => v.video && (!v.publishAt || toMs(v.publishAt) <= Date.now()))
          .sort((a, b) => toMs(b.date) - toMs(a.date));

        const shorts = all.filter((v) => v.short);

        // Resolve each CFB-tagged Short's linked game (AdminPanel.js's Game
        // FieldRow, GameSlug) into the opponent/date/result WatchButton
        // shows under the video — schedule26 docs are addressed by Slug via
        // a query, same as GamePage.js's own lookup, not a plain doc(id)
        // (the doc's real ID is an unrelated sheet row key).
        const gameSlugs = [...new Set(shorts.filter((v) => v.tags.includes("CFB") && v.gameSlug).map((v) => v.gameSlug))];
        const gamesBySlug = {};
        if (gameSlugs.length > 0) {
          const gameSnaps = await Promise.all(
            gameSlugs.map((s) => getDocs(query(collection(db, "schedule26"), where("Slug", "==", s))))
          );
          gameSnaps.forEach((gSnap, i) => { if (!gSnap.empty) gamesBySlug[gameSlugs[i]] = gSnap.docs[0].data(); });
        }
        const buildGameInfo = (g) => {
          if (!g) return null;
          const isHome = g.Home === player.School;
          const opponent = isHome ? g.Away : g.Home;
          let resultLabel = "";
          if (g.Final && g.HomeScore != null && g.AwayScore != null) {
            const own = isHome ? g.HomeScore : g.AwayScore;
            const opp = isHome ? g.AwayScore : g.HomeScore;
            resultLabel = `${own > opp ? "W" : own < opp ? "L" : "T"} ${own}-${opp}`;
          }
          return { opponent, dateMs: toMs(g.Date), resultLabel };
        };

        const rawClips = shorts.map((v) => ({
          video: v.video,
          isDraft: v.tags.includes("Draft"),
          gameInfo: v.tags.includes("CFB") ? buildGameInfo(gamesBySlug[v.gameSlug]) : null,
        }));

        // Resolves each gameInfo's opponent to its Wordmark (shown instead
        // of the school name — see the Watch popover's game-info footer;
        // WordmarkDark/Logo1 are fallbacks for a school with no light-bg
        // wordmark on file) plus its short-form name (schools/{School}.Short,
        // e.g. "Bama" — same field GameMarginSidebars.js's scoreboard bug
        // already reads) as the img alt text/final fallback if nothing else
        // is set. "in" queries cap at 10 values, hence the chunking
        // (opponents across a player's whole Shorts history should rarely
        // exceed that, but never assume).
        const opponents = [...new Set(rawClips.filter((c) => c.gameInfo).map((c) => c.gameInfo.opponent))];
        const schoolInfoByOpponent = {};
        if (opponents.length > 0) {
          const chunks = [];
          for (let i = 0; i < opponents.length; i += 10) chunks.push(opponents.slice(i, i + 10));
          const schoolSnaps = await Promise.all(
            chunks.map((chunk) => getDocs(query(collection(db, "schools"), where("School", "in", chunk))))
          );
          schoolSnaps.forEach((sSnap) => sSnap.docs.forEach((d) => {
            const data = d.data();
            if (data.School) schoolInfoByOpponent[data.School] = { short: data.Short || "", logo: data.Wordmark || data.WordmarkDark || data.Logo1 || "" };
          }));
        }

        setWatchClips(rawClips.map((c) => {
          if (!c.gameInfo) return c;
          const info = schoolInfoByOpponent[c.gameInfo.opponent];
          return { ...c, gameInfo: { ...c.gameInfo, opponent: info?.short || c.gameInfo.opponent, logo: info?.logo || "" } };
        }));
        const vids = all.filter((v) => !v.short);

        if (vids.length > 0) {
          setPlayerVideos(vids);
          setOwnVideos(true);
          setVisibleVideoCount(1);
          return;
        }

        // No long-form videos tagged to this player — their current
        // teammates' 3 newest (components/PlayerSidebars.js
        // fetchTeammateVideos), else the 3 most recent CFB/Draft videos
        // site-wide.
        const mates = await fetchTeammateVideos(player).catch(() => []);
        if (mates.length > 0) {
          setPlayerVideos(mates);
          setOwnVideos(false);
          setVisibleVideoCount(1);
          return;
        }
        // Newest 30 only, not the whole (ever-growing) videos collection —
        // plenty of room for the Shorts / non-CFB-or-Draft / unpublished
        // ones filtered out below to still leave 3. Every video has a
        // Timestamp Date, so this is a plain single-field orderBy. Same fix
        // as components/PlayerSidebars.js's copy of this fallback.
        const allSnap = await getDocs(query(collection(db, "videos"), orderBy("Date", "desc"), limit(30)));
        const fallback = allSnap.docs
          .map((d) => {
            const data = d.data();
            const items = Array.isArray(data.items) ? data.items : [];
            const first = items[0] || null;
            const tags = Array.isArray(data.Tags) ? data.Tags : [];
            return {
              id: d.id,
              video: data.Video || "",
              date: data.Date || null,
              short: data.Short === true,
              title: data.GenTitle || first?.title || "",
              thumb: data.GenThumb || first?.thumb || "",
              tags: tags.length > 0 ? tags : ["CFB"],
              publishAt: data.PublishAt || null,
            };
          })
          .filter((v) => v.video && !v.short && v.tags.some((t) => t === "CFB" || t === "Draft") && (!v.publishAt || toMs(v.publishAt) <= Date.now()))
          .sort((a, b) => toMs(b.date) - toMs(a.date))
          .slice(0, 3);
        setPlayerVideos(fallback);
        setOwnVideos(false);
        setVisibleVideoCount(1);
      } catch(e) { setPlayerVideos([]); setOwnVideos(false); setWatchClips([]); }
      finally { setVideosFor(player.id); }
    };
    fetch();
  }, [player?.id, player?.School]);

  useEffect(() => {
    const fetch = async () => {
      if (!player?.School) { setBranding(null); setBrandingReady(true); return; }
      try {
        // Queried by the `School` field rather than assumed to be the doc's
        // own ID — a school's doc ID is only ever the school name for
        // whatever was in the original bulk import; any team added since
        // through AdminPanel.js's Team Branding "+ New Team" form (that's
        // most FCS schools, added ad hoc when a game/player needed one) gets
        // a random auto-generated ID instead, so a straight doc(db,
        // "schools", player.School) lookup silently found nothing for them
        // and every FCS player fell back to no branding at all.
        // Usually already in flight (utils/playerPrefetch.js chains it on the
        // player doc) — the hero holds its placeholder until this lands.
        const schoolQuery = await takeSchoolByName(player.School);
        if (!schoolQuery.empty) {
          const b = schoolQuery.docs[0].data();
          // Dark variant preferred — this now feeds a full-opacity
          // background layer in the drafted-player hero (see heroCollegeLogo
          // below), not a small box on a light card, so it needs the same
          // dark-background-friendly mark as the NFL logo beside it. Falls
          // straight back to Logo1 (not Logo2, which isn't guaranteed to be
          // dark-background-friendly either) when no LogoDark is set —
          // matches the LogoDark-then-Logo1 fallback every other logo spot
          // in the app already uses (see AdminPanel.js's team preview).
          cfbLogoRef.current = b.LogoDark || b.Logo1 || "";
          schoolSlugRef.current = b.Slug || "";
          setBranding({ color1:b.Color1||SITE_BLUE, color2:b.Color2||SITE_GOLD, logo1:b.Logo1||"", logoDark:b.LogoDark||"", wordmark:b.Wordmark||"", wordmarkDark:b.WordmarkDark||"", slug:b.Slug||"", conference:b.Conference||"", nflAffiliate:b.NFL||"", school:b.School||"", mascot:b.Mascot||"" });
        } else { setBranding(null); }
      } catch(e) { setBranding(null); }
      finally {
        // Marks the school logo/branding fetch as done, same reasoning as
        // seoDataReady below — the school logo depends on this separate
        // async call, and was slipping through the original prerenderReady
        // gate because it only watched the evaluations fetch.
        setBrandingReady(true);
      }
    };
    fetch();
  }, [player]);

  useEffect(() => {
    if (!draftedBy) return;
    const fetch = async () => {
      try {
        const snap = await getDoc(doc(db,"nfl",draftedBy));
        if (snap.exists()) {
          const n = snap.data();
          setBranding({ color1:n.Color1, color2:n.Color2, nflLogo:n.Logo1, nflLogoDark:n.LogoDark||"", cfbLogo:cfbLogoRef.current, slug:schoolSlugRef.current });
        }
      } catch(e) { console.error(e); }
    };
    fetch();
  }, [draftedBy]);

  const color1 = draftedBy ? branding?.color1 : (branding?.color1 || SITE_BLUE);
  const color2 = draftedBy ? branding?.color2 : (branding?.color2 || SITE_GOLD);
  // Modern look: team colors stay in the hero; everything below it is site-themed.
  const siteC1 = modern ? SITE_BLUE : color1;
  const siteC2 = modern ? SITE_GOLD : color2;
  const teamSlug = branding?.slug || toTeamSlug(player?.School);
  // His school's links go to its projected depth chart while he's in
  // college at an FBS school (user, 2026-12-21: "replace the links on player
  // pages that go to the normal cfb team pages" — the depth charts are the
  // pages writers cite); drafted or past players keep the team page.
  // This cycle's portal commitment: his spot on his new school's portal page.
  const portalClassPath = !draftedBy && FBS_CONFERENCES.includes(branding?.conference) && moveOfPlayer(player)?.status === "committed"
    ? `/portal/${portalTeamSlug(player.School)}#${player.Slug || ""}` : "";
  const schoolPath = !draftedBy && FBS_CONFERENCES.includes(branding?.conference) && Number(player?.Eligible) >= Number(PUBLIC_PROSPECT_YEARS[0])
    ? `/portal/${portalTeamSlug(player.School)}/roster` : `/team/${teamSlug}`;
  // In the Transfer Portal (user, 2026-12-01): the hero leaves his old
  // school's colors for the portal's site blue/gold (the /portal popups'
  // look), his old logo fades, the school line reads "Minnesota → ?" with
  // his transfer stars, and a Transfer Portal card sits under the hero.
  const inPortal = !!player?.InPortal && !draftedBy;
  const heroC1 = inPortal ? SITE_BLUE : color1;
  const heroC2 = inPortal ? SITE_GOLD : color2;
  const portalFrom = player?.PortalOriginalSchool || player?.School || "";
  // Transfer stars (portal players only): his manual entry's grade, else the
  // board's built grade, with the admin's locks on top.
  const [portalStars, setPortalStars] = useState(null);
  useEffect(() => {
    setPortalStars(null);
    if (!inPortal || !player?.id) return undefined;
    let live = true;
    Promise.all([fetchPortalLocks(), fetchPortalManual(), fetchPortalBoard().catch(() => ({ stars: {} }))])
      .then(([locks, manual, board]) => {
        if (!live) return;
        const m = Object.values(manual || {}).find((e) => e.wd === player.id);
        const [poolId, built] = board?.stars?.[player.id] || [];
        setPortalStars(starsWithLocks(locks, { id: m?.pid || poolId, wdId: player.id, stars: m?.s || built }));
      })
      .catch(() => {});
    return () => { live = false; };
  }, [inPortal, player?.id]);

  useEffect(() => {
    const fetch = async () => {
      if (!player?.Position) return;
      try {
        const [posSnap, genSnap] = await Promise.all([getDoc(doc(db,"traits",player.Position)), getDoc(doc(db,"traits","Generic"))]);
        const g = {};
        if (posSnap.exists()) g["Position Specific"] = (posSnap.data().traits||[]).sort();
        // Kickers/punters skip the Generic pool entirely — those traits
        // ("elite burst," "high football IQ," etc.) are written with every
        // other position in mind and don't really apply to a specialist,
        // so their eval only ever offers Position Specific options.
        if (genSnap.exists() && player.Position !== "K" && player.Position !== "P") g["Generic"] = (genSnap.data().traits||[]).sort();
        setTraits(g);
      } catch(e) { console.error(e); }
    };
    fetch();
  }, [player]);

useEffect(() => {
  const fetch = async () => {
    if (!user || !player?.id) return;
    // Always reset first so switching to an unevaluated player clears the form
    setGrade(""); setStrengths([]); setWeaknesses([]);
    setNflFit(""); setEvaluation(""); setVisibility("public"); setLastUpdated(null); setFirstEvaluated(null);
    setGameNotes([]); setShowGameNotes(false); setSelectedGameId(""); setNoteTag(""); setNoteText("");
    try {
      const snap = await getDoc(doc(db,"users",user.uid,"evaluations",player.id));
      if (snap.exists()) {
        const d = snap.data();
        setGrade(d.grade||""); setStrengths(d.strengths||[]); setWeaknesses(d.weaknesses||[]);
        setNflFit(d.nflFit||""); setEvaluation(d.evaluation||"");
        setVisibility(d.visibility||"public"); setLastUpdated(d.updatedAt||null);
        setFirstEvaluated(d.firstEvaluatedAt||null);
        setGameNotes(Array.isArray(d.gameNotes) ? d.gameNotes : []);
      }
    } catch(e) { console.error(e); }
  };
  fetch();
}, [user, player]);

  useEffect(() => {
    const fetch = async () => {
      if (!user || !player?.id) return;
      try {
        const snap = await getDoc(doc(db,"users",user.uid,"archivedEvaluations",player.id));
        if (snap.exists()) setArchivedEval(snap.data());
        else setArchivedEval(null);
      } catch(e) { console.error(e); }
    };
    fetch();
  }, [user, player]);

  useEffect(() => {
    const fetch = async () => {
      if (!player?.Slug) return;
      try {
        const snap = await getDoc(doc(db,"playerStats",player.Slug));
        if (snap.exists()) setPlayerStats(snap.data());
        else setPlayerStats(null);
      } catch(e) { console.error(e); }
    };
    fetch();
  }, [player]);

  // ── Trend (Google Sheet "Trends" tab synced to the `trends` collection,
  // keyed by player Slug). Purely cosmetic — never blocks page render. ──
  useEffect(() => {
    const fetch = async () => {
      if (!player?.Slug) { setTrend(null); return; }
      try {
        const snap = await getDoc(doc(db,"trends",player.Slug));
        if (snap.exists()) {
          // (No full-screen Breakout animation on load — removed, user 2026-11-24.)
          setTrend(snap.data());
        } else {
          setTrend(null);
        }
      } catch(e) { setTrend(null); }
    };
    fetch();
  }, [player]);


  useEffect(() => {
    const fetch = async () => {
      if (!player?.id) return;
      try {
        const evalsSnap = await getDocs(collection(db,"players",player.id,"evaluations"));
        if (!evalsSnap.empty) {
          setEvalCount(evalsSnap.size);
          let grades=[], sC={}, wC={}, fC={}, pubEvals=[];
          const pubUids = new Set();
          const toMsEarly = (ts) => ts?.toDate?.() ? ts.toDate().getTime() : typeof ts==="number" ? ts : Date.parse(ts)||0;
          let maxEvalMs = 0;
          evalsSnap.forEach((d) => {
            const data = d.data();
            // Only the grades that count for his class (utils/gradeWindow.js).
            if (data.grade && gradeScale[data.grade] && gradeCounts(data, player.Eligible)) grades.push(gradeScale[data.grade]);
            if (Array.isArray(data.strengths)) data.strengths.forEach((s) => (sC[s]=(sC[s]||0)+1));
            if (Array.isArray(data.weaknesses)) data.weaknesses.forEach((w) => (wC[w]=(wC[w]||0)+1));
            if (data.nflFit) fC[data.nflFit]=(fC[data.nflFit]||0)+1;
            if (data.visibility==="public" && data.evaluation && data.evaluation.trim() !== "" && !containsProfanity(data.evaluation)) {
              pubEvals.push({ id:d.id, ...data });
              if (data.uid) pubUids.add(data.uid);
            }
            maxEvalMs = Math.max(maxEvalMs, toMsEarly(data.updatedAt));
          });
          setLastEvalUpdate(maxEvalMs > 0 ? maxEvalMs : null);
          const userDocs = await Promise.all(Array.from(pubUids).map((uid) => getDoc(doc(db,"users",uid))));
          const uMap = {};
          userDocs.forEach((snap) => { if (snap.exists()) { const u=snap.data(); uMap[snap.id]={name:u.username||"Anonymous Scout", verified:u.verified||false}; } });
          const toMs = toMsEarly;
          const pubWithNames = pubEvals
            .map((ev) => ({ ...ev, username:uMap[ev.uid]?.name||"Anonymous Scout", verified:uMap[ev.uid]?.verified||false }))
            .sort((a,b) => { if (a.verified&&!b.verified) return -1; if (!a.verified&&b.verified) return 1; return toMs(b.updatedAt)-toMs(a.updatedAt); });
          // Strength/weakness bar denominator. A Watchlist eval left without
          // any strengths/weaknesses is just a bookmark, so it shouldn't
          // dilute the percentages; one that did pick traits still counts.
          const totalReports = evalsSnap.docs.filter((d) => {
            const data = d.data();
            if (data.grade !== "Watchlist") return true;
            return (data.strengths?.length || 0) + (data.weaknesses?.length || 0) > 0;
          }).length || 1;
          const dedupedS = Object.entries(sC).filter(([term,count]) => count >= (wC[term] ?? -Infinity));
          const dedupedW = Object.entries(wC).filter(([term,count]) => count > (sC[term] ?? -Infinity));
          setCommunity({
            avgGrade: grades.length>0 ? (grades.reduce((a,b)=>a+b,0)/grades.length).toFixed(1) : null,
            topStrengths: dedupedS.sort((a,b)=>b[1]-a[1]).slice(0,5).map(([s,count])=>({ term:s, pct:(count/totalReports)*100 })),
            topWeaknesses: dedupedW.sort((a,b)=>b[1]-a[1]).slice(0,5).map(([w,count])=>({ term:w, pct:(count/totalReports)*100 })),
            topFits: Object.entries(fC).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([t])=>t),
          });
          setPublicFeed(pubWithNames);
        } else {
          setCommunity({ avgGrade:null, topStrengths:[], topWeaknesses:[], topFits:[] });
          setPublicFeed([]);
          setLastEvalUpdate(null);
        }
      } catch(e) { console.error(e); }
      finally {
        // Marks the SEO-critical data fetch as done regardless of success,
        // empty result, or error — see the prerenderReady effect below.
        setSeoDataReady(true);
      }
    };
    fetch();
  }, [player]);

  // ── Follow status — single-doc read at users/{uid}/follows/{playerId},
  // not a whole-subcollection scan (there's nothing to
  // aggregate here, just "does this doc exist"). ──
  useEffect(() => {
    const fetch = async () => {
      if (!player?.id || !user) { setFollowing(false); return; }
      try {
        const snap = await getDoc(doc(db, "users", user.uid, "follows", player.id));
        setFollowing(snap.exists());
      } catch (e) { console.error(e); }
    };
    fetch();
  }, [player, user]);

  // ── Toggle follow: writes/deletes users/{uid}/follows/{playerId} (and the
  // matching We-Draft Live follow), denormalizing
  // just enough display fields (name/school/position/eligible year) for MyFeed.js
  // and BoardsMarginSidebars.js to list a user's follows without re-fetching each
  // player doc. Optimistic UI, reverted on write failure. ──
  const handleToggleFollow = async () => {
    if (!user) { login(); return; }
    if (!player?.id || followLoading) return;
    const next = !following;
    setFollowing(next);
    setFollowLoading(true);
    try {
      const ref = doc(db, "users", user.uid, "follows", player.id);
      if (next) {
        await setDoc(ref, {
          playerId: player.id,
          playerSlug: player.Slug || "",
          playerName: `${player.First || ""} ${player.Last || ""}`.trim(),
          playerSchool: player.School || "",
          playerPosition: player.Position || "",
          playerEligible: player.Eligible || "",
          followedAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(ref);
      }
      // Also follow/unfollow him on We-Draft Live (his linked CFBD player —
      // utils/liveFollowSync.js); no-op when he has no CFBD link.
      cfbdPlayerFor(player.id)
        .then((cp) => cp && setLivePlayerFollow(user.uid, cp, next))
        .catch(() => {});
    } catch (e) {
      console.error(e);
      setFollowing(!next);
    } finally {
      setFollowLoading(false);
    }
  };

  // ── Fetch draft class (whole class once; position group + class rank both derive from it) ──
  useEffect(() => {
    const fetchDraftClass = async () => {
      if (!player?.Position || !player?.Eligible) {
        setDraftClassPlayers([]); setClassRank(null); setClassSize(0); setPositionRank(null);
        return;
      }
      setDraftClassLoading(true);
      // Preview link: the sidebar list is the current public class at their
      // position (PREVIEW_LIST_YEAR), each row linking to that real page —
      // their own class stays hidden. Ranks come from the link (above).
      if (preview) {
        try {
          const snapDoc = await getSiteSnapshot(`class_${PREVIEW_LIST_YEAR}_${player.Position}`);
          setDraftClassPlayers((snapDoc?.rows || []).filter((r) => r.sl).map((r) => ({
            id: r.i, First: r.F || "", Last: r.L || "", School: r.s || "", Slug: r.sl || "",
            Position: player.Position, avgGrade: r.g ?? null, isSelf: false, SchoolLogo: r.lg || "",
            draftRound: null, draftPick: null, draftTeam: "", teamLogo: "", overallRank: r.cr ?? null,
          })));
        } catch (e) {
          console.error(e);
          setDraftClassPlayers([]);
        } finally {
          setDraftClassLoading(false);
        }
        return;
      }
      // Normal path: one read — the weekly class snapshot for this class +
      // position (compSnapshots/class_{Eligible}_{Position}, built by
      // utils/snapshotBuilders.js): already ranked with this page's exact
      // rules, each row carrying its avg grade, overall class rank (cr),
      // and school logo, plus the doc's classSize. Rankings there update
      // weekly by design. A not-Live player isn't in anyone's list, so
      // their own page gets its precomputed placement from the doc's
      // `hidden` map instead (rank with them added, and where they slot
      // into the position list) — same result the live build gives by
      // ranking the Live class + self. Falls through to the live build
      // below if the snapshot is missing or predates this player.
      try {
        const snapDoc = await getSiteSnapshot(`class_${player.Eligible}_${player.Position}`);
        const selfRow = snapDoc?.rows?.find((r) => r.i === player.id);
        const hidden = !selfRow ? snapDoc?.hidden?.[player.id] : null;
        if (snapDoc && (selfRow || hidden)) {
          // rd/pk/tm/tl only exist on the drafted class's docs (ordered by
          // pick — see utils/snapshotBuilders.js); they switch the list
          // into draft mode below.
          const draftFields = (r) => ({ draftRound: r.rd ?? null, draftPick: r.pk ?? null, draftTeam: r.tm || "", teamLogo: r.tl || "", overallRank: r.cr ?? null });
          const rows = snapDoc.rows.map((r) => ({
            id: r.i, First: r.F || "", Last: r.L || "", School: r.s || "", Slug: r.sl || "",
            Position: player.Position, avgGrade: r.g ?? null, isSelf: r.i === player.id, SchoolLogo: r.lg || "",
            ...draftFields(r),
          }));
          if (hidden) {
            rows.splice(hidden.pi, 0, {
              id: player.id, First: player.First || "", Last: player.Last || "", School: player.School || "", Slug: player.Slug || "",
              Position: player.Position, avgGrade: hidden.g ?? null, isSelf: true, SchoolLogo: hidden.lg || "",
              ...draftFields(hidden),
            });
          }
          setDraftClassPlayers(rows);
          // Position rank = 1 + position-group players ranked ahead overall
          // (cr is the grade-ranked overall class rank), however the list
          // itself happens to be ordered. Shared with CommunityBoard.js's
          // rank chips (utils/classRanks.js) so both show the same numbers.
          const selfRanks = classSnapshotRanks(snapDoc)[player.id] || {};
          setPositionRank(selfRanks.positionRank ?? null);
          setClassRank(selfRanks.classRank ?? null);
          setClassSize((snapDoc.classSize || 0) + (hidden ? 1 : 0));
          setDraftClassLoading(false);
          return;
        }
      } catch { /* fall through to the live build */ }
      try {
        const q = query(
          collection(db, "players"),
          where("Eligible", "==", player.Eligible)
        );
        const snap = await getDocs(q);
        const list = await Promise.all(
          snap.docs
            .filter((d) => d.id === player.id || d.data().Live !== false)
            .map(async (d) => {
              const data = d.data();
              let avgGrade = null;
              try {
                const evalsSnap = await getDocs(collection(db, "players", d.id, "evaluations"));
                avgGrade = communityAverage(evalsSnap.docs.map((ev) => ev.data()), data.Eligible, gradeScale);
              } catch { }
              return {
                id: d.id,
                First: data.First || "",
                Last: data.Last || "",
                School: data.School || "",
                Slug: data.Slug || "",
                Position: data.Position || "",
                avgGrade,
                isSelf: d.id === player.id,
              };
            })
        );
        // Mirror the Community Board's ranking: sort by rounded grade label (not raw
        // average), and leave ties in Firestore's natural order — same as CommunityBoard.js —
        // so this rank matches what the board actually shows.
        list.sort((a, b) => {
          const aLabel = a.avgGrade != null ? gradeLabels[Math.round(a.avgGrade)] : null;
          const bLabel = b.avgGrade != null ? gradeLabels[Math.round(b.avgGrade)] : null;
          const aV = aLabel ? gradeScale[aLabel] : null;
          const bV = bLabel ? gradeScale[bLabel] : null;
          if (aV && bV) return aV - bV;
          if (aV && !bV) return -1;
          if (!aV && bV) return 1;
          return 0;
        });
        const posList = list.filter((p) => p.Position === player.Position);

        // ── School logos for the class list rows — same batched "in" query
        // pattern WatchButton uses for its schoolLogoBySchool map, just
        // scoped to only the schools that actually show up in this
        // position group (not the whole class year) since that's all the
        // rows below ever render. ──
        const schoolNames = [...new Set(posList.map((p) => p.School).filter(Boolean))];
        const schoolLogos = {};
        if (schoolNames.length > 0) {
          try {
            const chunks = [];
            for (let i = 0; i < schoolNames.length; i += 10) chunks.push(schoolNames.slice(i, i + 10));
            const schoolSnaps = await Promise.all(
              chunks.map((chunk) => getDocs(query(collection(db, "schools"), where("School", "in", chunk))))
            );
            schoolSnaps.forEach((sSnap) => sSnap.docs.forEach((d) => {
              const sData = d.data();
              // Logo1 specifically (not the LogoDark-first fallback other
              // dark-background spots on this page use) — these rows sit
              // on a plain white background, same as the NFL Fits logos
              // above, which use Logo1 directly too.
              if (sData.School) schoolLogos[sData.School] = sData.Logo1 || "";
            }));
          } catch (e) {
            console.error("Draft class school logo fetch error:", e);
          }
        }
        setDraftClassPlayers(posList.map((p) => ({ ...p, SchoolLogo: schoolLogos[p.School] || "" })));
        setPositionRank(null); // grade-ordered list — list position is the rank
        const classSelfIndex = list.findIndex((p) => p.isSelf);
        setClassRank(classSelfIndex >= 0 ? classSelfIndex + 1 : null);
        setClassSize(list.length);
      } catch (e) {
        console.error(e);
        setDraftClassPlayers([]);
        setClassRank(null);
        setClassSize(0);
      } finally {
        setDraftClassLoading(false);
      }
    };
    fetchDraftClass();
  }, [player, preview]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!publicFeed.length) return;
    const missing = [...new Set(publicFeed.map((ev)=>ev.nflFit).filter(Boolean))].filter((t)=>!feedLogoCache[t]);
    if (!missing.length) return;
    const fetch = async () => {
      const entries = await Promise.all(missing.map(async (tn) => {
        const abbr = teamNameToAbbr[tn];
        if (!abbr) return [tn,null];
        try { const snap=await getDoc(doc(db,"nfl",abbr)); return [tn, snap.exists()?snap.data().Logo1||null:null]; }
        catch { return [tn,null]; }
      }));
      setFeedLogoCache((prev)=>({...prev,...Object.fromEntries(entries)}));
    };
    fetch();
  }, [publicFeed]);

  useEffect(() => {
    const fetch = async () => {
      if (!nflFit) { setNflFitLogo(""); return; }
      const abbr = teamNameToAbbr[nflFit];
      if (!abbr) { setNflFitLogo(""); return; }
      try { const snap=await getDoc(doc(db,"nfl",abbr)); setNflFitLogo(snap.exists()?snap.data().Logo1||"":""); }
      catch { setNflFitLogo(""); }
    };
    fetch();
  }, [nflFit]);

  useEffect(() => {
    const fetch = async () => {
      if (!community.topFits.length) { setFitLogos([]); return; }
      try {
        const logos = await Promise.all(community.topFits.map(async (tn) => {
          const abbr = teamNameToAbbr[tn];
          if (!abbr) return {teamName:tn, logo:null};
          const snap = await getDoc(doc(db,"nfl",abbr));
          return {teamName:tn, logo:snap.exists()?snap.data().Logo1:null};
        }));
        setFitLogos(logos);
      } catch(e) { setFitLogos([]); }
    };
    fetch();
  }, [community.topFits]);

  // We-Draft.com NFL fits — teams whose current GM/HC/coordinators' draft
  // history this prospect fits Very Strong or better (the team pages'
  // Targets-tab staff score, precomputed weekly into
  // compSnapshots/_nflFits — see utils/draftProfiles.js). Shown first in the
  // NFL Fits column, above the community's picks. Logos ride on the _ads
  // snapshot the margin ads already read.
  const [wdFitsLive, setWdFits] = useState([]);
  const [wdFitLogosLive, setWdFitLogos] = useState({});
  // Preview: the NFL fits picked for the link (with their logos).
  const wdFits = useMemo(() => (preview ? (preview.fits || []).map((f) => ({ t: f.abbr })) : wdFitsLive), [preview, wdFitsLive]);
  const wdFitLogos = useMemo(() => (preview
    ? { ...wdFitLogosLive, ...Object.fromEntries((preview.fits || []).filter((f) => f.logo).map((f) => [f.abbr, f.logo])) }
    : wdFitLogosLive), [preview, wdFitLogosLive]);
  useEffect(() => {
    if (!player?.id) { setWdFits([]); return; }
    let cancelled = false;
    setWdFits([]);
    getSiteSnapshot("_nflFits").then((snap) => {
      const rows = snap?.rows?.[player.id] || [];
      if (cancelled) return;
      setWdFits(rows);
      if (rows.length) fetchAdTeamLogos().then((l) => { if (!cancelled) setWdFitLogos(l); });
    });
    return () => { cancelled = true; };
  }, [player?.id]);

  // ── Insert a bullet line into the evaluation textarea at the cursor,
  // starting a new line if the cursor isn't already at the start of one.
  const handleInsertBullet = () => {
    const el = evaluationTextareaRef.current;
    if (!el) {
      setEvaluation((prev) => (prev && !prev.endsWith("\n") ? prev + "\n• " : prev + "• "));
      return;
    }
    const start = el.selectionStart ?? evaluation.length;
    const end = el.selectionEnd ?? evaluation.length;
    const before = evaluation.slice(0, start);
    const after = evaluation.slice(end);
    const needsNewline = before.length > 0 && !before.endsWith("\n");
    const insert = `${needsNewline ? "\n" : ""}• `;
    const next = before + insert + after;
    setEvaluation(next);
    const cursorPos = before.length + insert.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  // ── Game Notes — lazily fetched the first time the panel opens (not on
  // every player-page load, since most visitors never touch it): every
  // schedule26 game that's gone Final with this player's School on either
  // side, so "available" naturally includes both teams in a matchup the
  // moment it's final, for anyone evaluating a player from either side.
  // Two small queries — his school's home games and its away games — not
  // the whole schedule26 collection (~900 reads → ~15; 2026-11-25). ──
  const handleToggleGameNotes = async () => {
    const opening = !showGameNotes;
    setShowGameNotes(opening);
    if (opening && availableGames === null && player?.School) {
      setGamesLoading(true);
      try {
        const [home, away] = await Promise.all([
          getDocs(query(collection(db, "schedule26"), where("Home", "==", player.School))),
          getDocs(query(collection(db, "schedule26"), where("Away", "==", player.School))),
        ]);
        const rows = [...home.docs, ...away.docs].map((d) => d.data());
        const games = rows
          .filter((g) => g.Final && g.HomeScore != null && g.AwayScore != null && (g.Home === player.School || g.Away === player.School))
          .map((g) => ({
            id: g.Slug,
            opponent: g.Home === player.School ? g.Away : g.Home,
            dateMs: g.Date?.toDate ? g.Date.toDate().getTime() : (g.Date ? new Date(g.Date).getTime() : 0),
          }))
          .filter((g) => g.id);
        // Conference title games, bowls and playoff games once played (not on
        // our schedule — utils/postseasonGames.js), keyed like the Scouting Terminal's.
        const ours = new Set(rows.map((g) => Number(g.CFBDGameId)).filter(Boolean));
        const late = await lateGamesFor(player.School, ours).catch(() => []);
        games.push(...late.map((g) => ({ id: `cfbd-${g.id}`, opponent: g.opponent, dateMs: g.dateMs })));
        games.sort((a, b) => b.dateMs - a.dateMs);
        setAvailableGames(games);
      } catch (e) {
        console.error("Game Notes fetch error:", e);
        setAvailableGames([]);
      } finally {
        setGamesLoading(false);
      }
    }
  };

  // Games already noted don't show up again in the picker — one note per
  // game, matching one evaluation per player.
  const notedGameIds = new Set(gameNotes.map((n) => n.gameId));
  const pickableGames = (availableGames || []).filter((g) => !notedGameIds.has(g.id));

  // Split for display: a note with actual written text is a real "Game
  // Note" (tag + note shown together, if a tag was even set — see its own
  // render); a note added with no text — whether or not a grade was
  // picked — is just a "watched" marker, so it renders under Games
  // Watched instead with any grade left off (see the Game Notes panel
  // below).
  const sortedGameNotes = [...gameNotes].sort((a, b) => b.dateMs - a.dateMs);
  const gameNotesWithText = sortedGameNotes.filter((n) => n.note?.trim());
  const gameNotesWatchedOnly = sortedGameNotes.filter((n) => !n.note?.trim());

  // Adding/removing a note immediately triggers a full evaluation save
  // (not just a "gameNotes" field patch) — the note itself only lives in
  // Firestore once handleSaveEvaluation actually writes the doc, so
  // leaving it purely local until some *later* manual save would mean it's
  // silently unsaved (and lost on navigating away) the moment it's added.
  // `overrideGameNotes` is how the just-computed array reaches that save
  // without waiting on setGameNotes' own state update to land first.
  // Neither the grade (tag) nor a written note is required — picking a
  // game and hitting "Mark Watched" is enough on its own to log it as
  // watched (see Games Watched above); a grade and/or a note are both
  // there for anyone who wants to say more, not a requirement to log
  // having seen the game at all.
  const handleAddGameNote = async () => {
    const game = (availableGames || []).find((g) => g.id === selectedGameId);
    if (!game) return;
    const text = noteText.trim();
    if (text.split(/\s+/).filter(Boolean).length > GAME_NOTE_MAX_WORDS) {
      alert(`Keep the note to ${GAME_NOTE_MAX_WORDS} words or fewer.`);
      return;
    }
    if (text && containsProfanity(text)) { alert("❌ That note contains inappropriate language."); return; }
    const updated = [...gameNotes, { gameId: game.id, opponent: game.opponent, dateMs: game.dateMs, tag: noteTag, note: text }];
    setGameNotes(updated);
    setSelectedGameId(""); setNoteTag(""); setNoteText("");
    await handleSaveEvaluation(updated);
  };

  const handleRemoveGameNote = async (gameId) => {
    const updated = gameNotes.filter((n) => n.gameId !== gameId);
    setGameNotes(updated);
    await handleSaveEvaluation(updated);
  };

  const handleSaveEvaluation = async (overrideGameNotes) => {
    if (!user||!player?.id) return alert("You must sign in first.");
    if (visibility==="public"&&containsProfanity(evaluation)) return alert("❌ Your evaluation contains inappropriate language.");
    const gradeLocked = player?.Eligible === "2026" && new Date() >= GRADE_LOCK_DATE;
    setSaving(true);
    try {
      const existing = await getDoc(doc(db,"users",user.uid,"evaluations",player.id));
      const prev = existing.exists() ? existing.data() : null;
      let savedGrade = grade;
      if (gradeLocked) savedGrade = prev ? (prev.grade || grade) : grade;
      // First Evaluated: stamped on the first save and carried on every
      // re-save (setDoc overwrites the doc) — and across archive → fresh
      // start, since an archive keeps the original date.
      // An archive from before First Evaluated existed falls back to its
      // last save (updatedAt), same as the backfill.
      const archFirst = archivedEval?.firstEvaluatedAt || archivedEval?.updatedAt || null;
      const firstEvaluatedAt = prev?.firstEvaluatedAt || archFirst || serverTimestamp();
      const evalData = {
        uid:user.uid, playerId:player.id,
        playerName:`${player.First||""} ${player.Last||""}`.trim(),
        grade: savedGrade, strengths, weaknesses, nflFit, evaluation, visibility,
        gameNotes: overrideGameNotes ?? gameNotes,
        firstEvaluatedAt,
        updatedAt:serverTimestamp(),
      };
      await setDoc(doc(db,"players",player.id,"evaluations",user.uid), canonicalEvalData(evalData));
      await setDoc(doc(db,"users",user.uid,"evaluations",player.id), evalData);
      confetti({ particleCount:140, spread:75, origin:{y:0.65}, colors:[color1,color2,"#ffffff"] });
      setLastUpdated(Date.now());
      setFirstEvaluated(prev?.firstEvaluatedAt || archFirst || Date.now());
      // Save Evaluation itself (not a game note's auto-save): offer to share
      // it — once a day (utils/sharePrompt.js).
      if (overrideGameNotes === undefined) {
        const sharing = !!grade && claimSharePrompt(user.uid, profile);
        if (sharing) setEvalSharePrompt((n) => n + 1);
        // Now and then, the mini We-Draft+ ad (utils/plusNudge.js: ~1 in 5
        // saves, once a week) — never on the same save as the share prompt.
        if (showsPlusPitch(user.uid, profile) && claimPlusNudge(user.uid, profile, { blocked: sharing })) setPlusNudge(true);
      }
    } catch(e) { alert("❌ Failed to save evaluation. Try again."); }
    finally { setSaving(false); }
  };

  async function handleRemoveEvaluation() {
    if (!user||!player?.id) return alert("You must sign in first.");
    if (!window.confirm("Remove evaluation from your board?")) return;
    try {
      const { deleteDoc, doc:fDoc } = await import("firebase/firestore");
      await Promise.all([deleteDoc(fDoc(db,"players",player.id,"evaluations",user.uid)), deleteDoc(fDoc(db,"users",user.uid,"evaluations",player.id))]);
      setGrade(""); setStrengths([]); setWeaknesses([]); setNflFit(""); setEvaluation(""); setVisibility("public"); setLastUpdated(null); setFirstEvaluated(null);
      setGameNotes([]);
      alert("🗑️ Evaluation removed from your board.");
    } catch(e) { alert("❌ Failed to remove evaluation. Try again."); }
  }

  async function handleArchiveEvaluation() {
    if (!user||!player?.id) return alert("You must sign in first.");
    if (!lastUpdated) return alert("Save your evaluation first before archiving.");
    const overwriteWarning = archivedEval ? "\n\n⚠️ You already have an archived evaluation for this player. This will overwrite it." : "";
    const confirmed = window.confirm(`📦 Archive this evaluation?\n\nArchiving takes a snapshot of your current evaluation and locks it as a read-only record. Your current evaluation will be cleared so you can start fresh.\n\nYou can only have one archive per player — archiving again will overwrite the previous snapshot.${overwriteWarning}`);
    if (!confirmed) return;
    setArchiving(true);
    try {
      const snap = await getDoc(doc(db,"users",user.uid,"evaluations",player.id));
      if (!snap.exists()) return alert("Save your evaluation first before archiving.");
      const data = snap.data();
      const now = new Date();
      const archiveData = { ...data, archivedAt: serverTimestamp(), archivedAtISO: now.toISOString(), playerName: `${player.First||""} ${player.Last||""}`.trim() };
      await setDoc(doc(db,"users",user.uid,"archivedEvaluations",player.id), archiveData);
      const { deleteDoc, doc:fDoc } = await import("firebase/firestore");
      await Promise.all([deleteDoc(fDoc(db,"players",player.id,"evaluations",user.uid)), deleteDoc(fDoc(db,"users",user.uid,"evaluations",player.id))]);
      setArchivedEval({ ...archiveData, archivedAt: { toDate: () => now } });
      setGrade(""); setStrengths([]); setWeaknesses([]); setNflFit(""); setEvaluation(""); setVisibility("public"); setLastUpdated(null); setFirstEvaluated(null);
      setGameNotes([]);
      alert("📦 Evaluation archived and current eval cleared. You can now start a fresh evaluation.");
    } catch(e) { console.error(e); alert("❌ Failed to archive evaluation. Try again."); }
    finally { setArchiving(false); }
  }

  const renderDate = (ts) => {
    if (!ts) return "";
    try { return ts?.toDate?.() ? ts.toDate().toLocaleString() : typeof ts==="number" ? new Date(ts).toLocaleString() : new Date(ts).toLocaleString(); }
    catch { return ""; }
  };
  // Date only (no time) — First Evaluated.
  const renderDay = (ts) => {
    if (!ts) return "";
    try { const d = ts?.toDate?.() ? ts.toDate() : new Date(ts); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { month:"short", day:"numeric", year:"numeric" }); }
    catch { return ""; }
  };

  // Header-shaped placeholder (name/class from the slug), not a bare
  // spinner — the route's Suspense fallback is the same component, so a cold
  // visit shows one steady header from chunk download through this fetch.
  // Held until the school's colors/logos are in too, so the placeholder
  // swaps straight to the team-colored hero instead of site blue first.
  if (!player || !brandingReady) return <PlayerHeaderShell />;

  const gradeIsLocked = player?.Eligible === "2026" && new Date() >= GRADE_LOCK_DATE;
  const isTrendingUp = (trend?.Trend || "").toString().trim().toLowerCase() === "up";
  const isBreakoutTrend = (trend?.Trend || "").toString().trim().toLowerCase() === "breakout";
  const isOnFireTrend = (trend?.Trend || "").toString().trim().toLowerCase() === "on fire";
  const breakoutStats = (trend?.Notes || "").toString().split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  const trendNotesList = breakoutStats;

  // Built from the player record + community aggregates only (all loaded
  // before prerenderReady), never from an evaluation's written text.
  // His scouting report cover (api/player-og/[file].js), in its three
  // frames — og:image and the structured data's image. Needs a headshot.
  const ogSlug = player.Slug || slug;
  const ogCover = headshot && ogSlug ? {
    wide: `https://we-draft.com/api/player-og/${ogSlug}-scouting-report.png`,
    four3: `https://we-draft.com/api/player-og/${ogSlug}-scouting-report-4x3.png`,
    square: `https://we-draft.com/api/player-og/${ogSlug}-scouting-report-1x1.png`,
  } : null;

  const metaDescription = buildPlayerMetaDescription({
    name: `${player.First || ""} ${player.Last || ""}`.trim(),
    school: player.School,
    position: player.Position,
    classYear: player.Eligible,
    height: formatHeightForDisplay(player.Height),
    weight: player.Weight,
    communityGrade: community.avgGrade != null ? gradeLabels[Math.round(community.avgGrade)] : "",
    hasTraits: community.topStrengths.length > 0 || community.topWeaknesses.length > 0,
    publicEvalCount: publicFeed.length,
    age: exactAge(player.Birthday),
    projection: mockPick ? `Projected No. ${mockPick.overall} to the ${mockPick.teamName} in our weekly mock.` : "",
  });
  // The search title, and the readable summary under the hero — the text
  // Google should quote, rather than the pills (utils/playerSeoText.js).
  const seoFacts = { name: `${player.First || ""} ${player.Last || ""}`.trim(), school: player.School, position: player.Position, classYear: player.Eligible };
  const pageTitle = buildPlayerTitle(seoFacts);
  const summaryText = preview ? "" : buildPlayerSummary({
    ...seoFacts,
    school: inPortal ? portalFrom : player.School,
    height: formatHeightForDisplay(player.Height),
    weight: player.Weight,
    communityGrade: community.avgGrade != null ? gradeLabels[Math.round(community.avgGrade)] : "",
    mock: mockPick,
    drafted: draftedBy && draftInfo ? { round: draftInfo.round, pick: draftInfo.pick, teamName: teamNameFromAbbr(draftedBy) } : null,
    past: Number(player.Eligible) < Number(PUBLIC_PROSPECT_YEARS[0]),
    inPortal,
  });
  const playerSummary = summaryText && (
    <p style={{ margin: 0, background: "#fff", color: "#1b2533", fontWeight: 600, fontSize: isMobile ? 14 : 15, lineHeight: 1.5, padding: isMobile ? "12px 14px 4px" : "14px 24px 0" }}>{summaryText}</p>
  );
  // Quick facts (components/player/PlayerQuickFacts.jsx), shown on every layout.
  const quickFactsFor = (narrow) => (
    <PlayerQuickFacts narrow={narrow} player={player} height={formatHeightForDisplay(player.Height)} isMobile={isMobile} color={SITE_BLUE}
      grade={community.avgGrade != null ? gradeLabels[Math.round(community.avgGrade)] : ""} mock={mockPick}
      drafted={draftedBy && draftInfo ? `Round ${draftInfo.round} · Pick ${draftInfo.pick}, ${teamNameFromAbbr(draftedBy)}` : ""} />
  );
  const quickFacts = quickFactsFor(false);
  // Desktop: the same facts at the top of the left column (user, 2026-12-22 —
  // the Risers top 5 came off the player page to make room), stacked to fit it.
  const quickFactsNarrow = quickFactsFor(true);

  // ── "Last updated" stamp — the most recent of: the player record itself
  // being edited (player.updatedAt), any scouting evaluation on this player
  // changing (lastEvalUpdate, public or private — even a private eval moves
  // the Community Grade/Strengths/Weaknesses/Fits percentages shown on the
  // page), or a news/article mentioning this player being published
  // (playerNews[].publishedAt). All three are data this page already
  // fetches for its own content, so this doesn't add any network calls —
  // just takes the max of timestamps already in hand. ──
  const toMsForStamp = (ts) => ts?.toDate?.() ? ts.toDate().getTime() : typeof ts === "number" ? ts : 0;
  const pageLastUpdatedMs = Math.max(
    toMsForStamp(player.updatedAt),
    lastEvalUpdate || 0,
    ...newsItems.filter((n) => n.type !== "mock" || n.aboutPlayer).map((n) => toMsForStamp(n.publishedAt)),
  );

  // mk = the STAT_METRICS key its percentile comes from (Wingspan has no
  // historical data to rank against, so it never gets one).
  const physicalMeasurements = [
    {val:formatHeightForDisplay(player.Height),label:"Height",mk:"height"},{val:player.Weight,label:"Weight",mk:"weight"},
    {val:formatInchesForDisplay(player.Wingspan),label:"Wing",mk:null},{val:formatInchesForDisplay(player["Arm Length"]),label:"Arm",mk:"arm"},{val:formatInchesForDisplay(player["Hand Size"]),label:"Hand",mk:"hand"},
  ].filter((m)=>m.val);

  const athleticMeasurements = [
    {val:player["40 Yard"],label:"40 Yd",mk:"forty"},{val:formatVerticalForDisplay(player.Vertical),label:"Vert",mk:"vertical"},{val:formatFeetInchesForDisplay(player.Broad),label:"Broad",mk:"broad"},
    {val:player["3-Cone"],label:"3-Cone",mk:"threeCone"},{val:player.Shuttle,label:"Shutt",mk:"shuttle"},{val:player.Bench,label:"Bench",mk:"bench"},
  ].filter((m)=>m.val);

  const hasAthletic = athleticMeasurements.length > 0;

  // Called as a function (renderStatPill(m)), not rendered as
  // <StatPill/>: defined inside render, a component would get a new type
  // every render and remount on each hover — killing the fade.
  const renderStatPill = ({ val, label, mk }) => {
    const metric = mk ? STAT_METRICS.find((x) => x.key === mk) : null;
    const pct = metric ? percentileFromTable(readMetric(player, metric).value, pctTables?.[mk], metric.lowerIsBetter) : null;
    const pctRounded = pct == null ? null : Math.min(99, Math.max(1, Math.round(pct)));
    const active = activePill === label && pctRounded != null;
    const suffix = (n) => (n % 100 >= 11 && n % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
    return (
      <div
        key={label}
        onPointerDown={(e) => { pillPointerType.current = e.pointerType; }}
        onPointerEnter={(e) => { if (e.pointerType === "mouse" && pctRounded != null) setActivePill(label); }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setActivePill((c) => (c === label ? null : c)); }}
        onClick={() => { if (pillPointerType.current !== "mouse" && pctRounded != null) setActivePill((c) => (c === label ? null : label)); }}
        title={pctRounded == null ? undefined : `${pctRounded}${suffix(pctRounded)} percentile among drafted ${pluralPos(player.Position)}`}
        className={"wdm-pill" + (active ? " on" : "")}
        style={{
          display:"inline-flex", flexDirection:"row", alignItems:"baseline", gap:"6px",
          background: active ? color1 : "#fff", border:`2px solid ${color1}`, borderRadius:"8px",
          padding: isMobile ? "3px 8px" : "4px 12px",
          transition:"background 0.2s ease", cursor:"default",
        }}
      >
        {/* Value and percentile share one grid cell with only visibility
            toggled, so the pill keeps its size on hover (same as
            Comparison.js's chips). */}
        <span style={{ display:"grid", fontSize: isMobile ? "13px" : "16px", fontWeight:900, lineHeight:1.1, justifyItems:"center" }}>
          <span className="wdm-pill-v" style={{ gridArea:"1 / 1", color:color1, visibility: active ? "hidden" : "visible" }}>{val}</span>
          {pctRounded != null && (
            <span style={{ gridArea:"1 / 1", color:"#fff", visibility: active ? "visible" : "hidden" }} aria-hidden={!active}>{pctRounded}%</span>
          )}
        </span>
        <span className="wdm-pill-l" style={{ fontSize:isMobile?"9px":"11px", fontWeight:800, color: active ? "rgba(255,255,255,0.8)" : "#888", letterSpacing:"0.08em", textTransform:"uppercase", transition:"color 0.2s ease" }}>{label}</span>
      </div>
    );
  };

  // ── Sponsored margin ad card — lives entirely outside the content grid via
  // position:fixed, so it never competes with the page layout for space.
  // Outer wrapper is a div rather than an anchor because it now contains a
  // real <select> team picker — nesting an interactive control inside an <a>
  // is invalid HTML and breaks click handling, so only the image/copy/CTA
  // portion is wrapped in its own link. Defaults to a random team on load;
  // the picker lets the visitor override that with any team in `allAds`.
  // This is the LEFT card — it drives the shared `adData` selection; the
  // right card (MarginAdTeamCard, below) just follows whatever this picks. ──
  const MarginAd = ({ side }) => {
    if (!adData) return null;
    const teamLabel = isCfbAd(adData) ? adData.School : teamNameFromAbbr(adData.Team) || adData.Team;
    return (
      <div
        className="wd-margin-ad"
        ref={adFit.refFor(side)}
        style={adFit.styleFor(side, adVisible)}
      >
        <div style={{ fontSize:"9px", fontWeight:800, color:"#aaa", textTransform:"uppercase", letterSpacing:"0.12em", marginBottom:"6px" }}>
          Sponsored
        </div>
        <div
          className="wd-margin-ad-card"
          style={{
            width:"100%", borderRadius:"14px", overflow:"hidden",
            border:"1px solid #eee", background:"#fff",
            boxShadow:"0 4px 18px rgba(0,0,0,0.08)",
            transition:"box-shadow 0.2s ease, transform 0.2s ease",
          }}
        >
          <div style={{ padding:"9px 10px", borderBottom:"1px solid #f3f3f3" }}>
            <div style={{ fontSize:"9px", fontWeight:900, color:"#c8102e", textTransform:"uppercase", letterSpacing:"0.06em", textAlign:"center" }}>
              {teamLabel}
            </div>
          </div>

          <a
            href={sanitizeUrl(adData.Link)}
            target="_blank"
            rel="sponsored noopener noreferrer"
            style={{ display:"block" }}
          >
            <img
              src={sanitizeUrl(adData.Image1)}
              alt={`${teamLabel} throwback gear`}
              style={{ width:"100%", display:"block", aspectRatio:"1600 / 1920", objectFit:"cover", background:"#fafafa" }}
              loading="lazy"
              fetchpriority="low"
              referrerPolicy="no-referrer"
              onError={(e)=>{e.currentTarget.style.display="none";}}
            />
          </a>

          {/* Always-visible 8x4 grid of all 32 NFL teams, directly under the product shot */}
          <div style={{ padding:"10px 10px 6px", borderTop:"1px solid #f3f3f3" }}>
            <NflTeamPicker allAds={allAds} activeTeam={adData.Team} teamLogos={adTeamLogos} onPick={setAdData} />
          </div>

          <a
            href={sanitizeUrl(adData.Link)}
            target="_blank"
            rel="sponsored noopener noreferrer"
            style={{ display:"block", textDecoration:"none" }}
          >
            <div style={{ padding:"9px 12px 12px", textAlign:"center", borderTop:"1px solid #f3f3f3" }}>
              <div style={{ fontSize:"10px", fontWeight:900, color:"#111", textTransform:"uppercase", letterSpacing:"0.02em", marginBottom:"3px" }}>
                Officially Licensed Throwback Apparel
              </div>
              <div style={{ fontSize:"9px", fontWeight:700, color:"#888", lineHeight:1.35, marginBottom:"9px" }}>
                All 32 NFL Teams + MLB, NBA, NHL &amp; More
              </div>
              <div
                className="wd-margin-ad-cta"
                style={{
                  display:"inline-flex", alignItems:"center", gap:"4px",
                  background:"#c8102e", color:"#fff",
                  fontSize:"10px", fontWeight:900,
                  padding:"7px 16px", borderRadius:"20px",
                  textTransform:"uppercase", letterSpacing:"0.05em",
                  transition:"background 0.15s ease",
                }}
              >
                Shop Now →
              </div>
            </div>
          </a>

          <div style={{ padding:"8px 10px", display:"flex", alignItems:"center", justifyContent:"center", borderTop:"1px solid #f3f3f3" }}>
            <img src={HomageLogo} alt="Homage" style={{ height:"12px", objectFit:"contain" }} loading="lazy" />
          </div>
        </div>
      </div>
    );
  };

  // ── Right-side companion ad card. Doesn't have its own team picker — it
  // just follows whatever team is currently selected in `adData` (shared
  // state, driven by the left card). Stylized to that team using its real
  // Color1/Color2/Logo1 from adTeamBranding instead of generic Homage red,
  // and shows Image2 + Image3 (a 2-up gallery) instead of Image1, so the two
  // cards read as complementary rather than duplicates of each other. ──
  const MarginAdTeamCard = ({ side }) => {
    if (!adData) return null;
    const teamLabel = isCfbAd(adData) ? adData.School : teamNameFromAbbr(adData.Team) || adData.Team;
    const tColor1 = adTeamBranding?.Color1 || SITE_BLUE;
    const tColor2 = adTeamBranding?.Color2 || SITE_GOLD;
    const tLogo = adTeamBranding?.Logo1 || adTeamBranding?.Logo2 || "";
    const gallery = [adData.Image2, adData.Image3].filter(Boolean);
    const displayImages = gallery.length > 0 ? gallery : (adData.Image1 ? [adData.Image1] : []);

    return (
      <div
        className="wd-margin-ad"
        ref={adFit.refFor(side)}
        style={adFit.styleFor(side, adVisible)}
      >
        <div style={{ fontSize:"9px", fontWeight:800, color:"#aaa", textTransform:"uppercase", letterSpacing:"0.12em", marginBottom:"6px" }}>
          Sponsored
        </div>
        <div
          className="wd-margin-ad-card"
          style={{
            width:"100%", borderRadius:"14px", overflow:"hidden",
            border:`2px solid ${tColor1}`, background:"#fff",
            boxShadow:`0 4px 18px ${tColor1}40`,
            transition:"box-shadow 0.2s ease, transform 0.2s ease",
          }}
        >
          <div style={{ background:`linear-gradient(135deg, ${tColor1}, ${tColor1}cc)`, padding:"12px 10px", display:"flex", alignItems:"center", justifyContent:"center" }}>
            {(() => {
              // NFL: "Arizona" / "Cardinals". CFB: school / mascot, or the
              // school alone on the big line when there's no mascot.
              const parts = teamLabel.split(" ");
              const cfb = isCfbAd(adData);
              const nickname = cfb ? (adTeamBranding?.Mascot || teamLabel) : parts.pop();
              const cityLine = cfb ? (adTeamBranding?.Mascot ? teamLabel : "") : parts.join(" ");
              return (
                <div style={{ display:"flex", flexDirection:"column", alignItems:"center", lineHeight:1.15 }}>
                  <div style={{ fontSize:"12px", fontWeight:900, color:"#fff", textTransform:"uppercase", letterSpacing:"0.06em", textAlign:"center" }}>
                    {cityLine}
                  </div>
                  <div style={{ fontSize:"16px", fontWeight:900, color:"#fff", textTransform:"uppercase", letterSpacing:"0.06em", textAlign:"center" }}>
                    {nickname}
                  </div>
                </div>
              );
            })()}
          </div>

          <a
            href={sanitizeUrl(adData.Link)}
            target="_blank"
            rel="sponsored noopener noreferrer"
            style={{ display:"block" }}
          >
            {displayImages.length === 2 ? (
              <div style={{ display:"flex", flexDirection:"column", gap:"2px", background:tColor2 }}>
                {displayImages.map((img, i) => (
                  <img
                    key={i}
                    src={sanitizeUrl(img)}
                    alt={`${teamLabel} gear ${i + 1}`}
                    style={{ width:"100%", display:"block", aspectRatio:"1600 / 1920", objectFit:"cover", background:"#fafafa" }}
                    loading="lazy"
                    fetchpriority="low"
                    referrerPolicy="no-referrer"
                    onError={(e)=>{e.currentTarget.style.display="none";}}
                  />
                ))}
              </div>
            ) : displayImages[0] ? (
              <img
                src={sanitizeUrl(displayImages[0])}
                alt={`${teamLabel} gear`}
                style={{ width:"100%", display:"block", aspectRatio:"1600 / 1920", objectFit:"cover", background:"#fafafa" }}
                loading="lazy"
                fetchpriority="low"
                referrerPolicy="no-referrer"
                onError={(e)=>{e.currentTarget.style.display="none";}}
              />
            ) : null}
          </a>

          <a
            href={sanitizeUrl(adData.Link)}
            target="_blank"
            rel="sponsored noopener noreferrer"
            style={{ display:"block", textDecoration:"none" }}
          >
            <div style={{ padding:"9px 12px 12px", textAlign:"center", borderTop:`1px solid ${tColor1}22` }}>
              <div style={{ fontSize:"10px", fontWeight:900, color:"#111", textTransform:"uppercase", letterSpacing:"0.02em", marginBottom:"3px" }}>
                Officially Licensed Throwback Apparel
              </div>
              <div style={{ fontSize:"9px", fontWeight:700, color:"#888", lineHeight:1.35, marginBottom:"9px" }}>
                All 32 NFL Teams + MLB, NBA, NHL &amp; More
              </div>
              <div
                className="wd-margin-ad-cta-team"
                style={{
                  display:"inline-flex", alignItems:"center", gap:"4px",
                  background:tColor1, color:"#fff",
                  fontSize:"10px", fontWeight:900,
                  padding:"7px 16px", borderRadius:"20px",
                  textTransform:"uppercase", letterSpacing:"0.05em",
                  border:`1px solid ${tColor2}`,
                  transition:"filter 0.15s ease",
                }}
              >
                Shop Now →
              </div>
            </div>
          </a>

          {tLogo && (
            <div style={{ padding:"16px 10px", display:"flex", alignItems:"center", justifyContent:"center", background:"#fff", borderTop:`1px solid ${tColor1}22` }}>
              <img
                src={sanitizeUrl(tLogo)}
                alt={teamLabel}
                style={{ height:"64px", objectFit:"contain" }}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={(e)=>{e.currentTarget.style.display="none";}}
              />
            </div>
          )}

          <div style={{ padding:"8px 10px", display:"flex", alignItems:"center", justifyContent:"center", borderTop:`1px solid ${tColor1}22` }}>
            <img src={HomageLogo} alt="Homage" style={{ height:"12px", objectFit:"contain" }} loading="lazy" />
          </div>
        </div>
      </div>
    );
  };

  const SectionTitle = ({ children, right }) => (
    <>
      {right ? (
        <div className="flex items-center justify-between mb-2" style={{ gap: "10px" }}>
          <h2 className="font-black uppercase wdm-sectitle" style={{ color:siteC1, fontSize:isMobile?"17px":"22px", letterSpacing:"0.08em", margin: 0 }}>{children}</h2>
          {right}
        </div>
      ) : (
        <h2 className="font-black uppercase mb-2 wdm-sectitle" style={{ color:siteC1, fontSize:isMobile?"17px":"22px", letterSpacing:"0.08em" }}>{children}</h2>
      )}
      <div className="mb-4 rounded-sm wdm-secbar" style={{ height:"3px", backgroundColor:siteC1 }} />
    </>
  );

  // ── Draft Class list (shared between desktop sidebar and mobile dropdown) ──
  // The sidebar list's class: their own, or on a preview link the current
  // public class (PREVIEW_LIST_YEAR).
  const listYear = preview ? PREVIEW_LIST_YEAR : player.Eligible;
  const draftClassLabel = `${formatEligible(listYear)} ${player.Position}`.trim();
  const communityYearPath = String(listYear) === "2027" ? "/community" : `/community/${listYear}`;

  // Drafted-class list (rows carry draft picks) — see draftMode below.
  const draftListMode = draftClassPlayers.some((p) => p.draftPick != null);

  // ── Ensure the current player is always visible even if ranked beyond the cap ──
  const selfIndex = draftClassPlayers.findIndex((p) => p.isSelf);
  // The position rank's "#n of N": in preview, #1 of the link's count.
  const rankSelf = preview ? 0 : selfIndex;
  const posOf = preview ? (preview.posOf || draftClassPlayers.length || 1) : draftClassPlayers.length;
  const displayList = selfIndex >= DRAFT_CLASS_LIMIT
    ? [...draftClassPlayers.slice(0, DRAFT_CLASS_LIMIT), draftClassPlayers[selfIndex]]
    : draftClassPlayers.slice(0, DRAFT_CLASS_LIMIT);

  // Mobile-only row look (team logo between badge and name, name resized
  // to the badge's footprint, school line dropped) vs. desktop's original
  // row (stacked name/school, no logo) — desktop was never meant to change
  // here, so this takes a flag instead of being one shared JSX block.
  const renderDraftClassListContent = (mobileVariant) => (
    <>
      <Link
        to={communityYearPath}
        className="wdm-sidelink"
        style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          padding: "10px 14px", textDecoration: "none",
          background: SITE_BLUE, color: SITE_GOLD,
          fontWeight: 900, fontSize: "12px",
          textTransform: "uppercase", letterSpacing: "0.1em",
          gap: "6px", borderBottom: "1px solid #f0f0f0",
        }}
        onMouseEnter={(e) => { e.currentTarget.style.background = "#003a7a"; }}
        onMouseLeave={(e) => { e.currentTarget.style.background = SITE_BLUE; }}
      >
        Full {formatEligible(listYear)} Board →
      </Link>
      {draftClassLoading ? (
        <LoadingSpinner label="Loading" size={24} minHeight="60px" />
      ) : draftClassPlayers.length === 0 ? (
        <div style={{ padding: "16px", textAlign: "center", color: "#999", fontStyle: "italic", fontSize: "13px" }}>No other prospects yet.</div>
      ) : (
        <>
          {displayList.map((p, i) => {
          const gradeLabel = p.avgGrade != null ? gradeLabels[Math.round(p.avgGrade)] : "Watchlist";
          const gd = gradeDisplay(gradeLabel);
          // Draft mode — the drafted class's list (already in pick order):
          // the drafting team's logo replaces the grade badge, and
          // "Round 1 Pick 15" replaces the school. Undrafted players in
          // that class (listed after every pick) get a blank badge slot and
          // "Undrafted".
          const draftMode = draftListMode;
          const draftLine = p.draftPick != null ? `Round ${p.draftRound} Pick ${p.draftPick}` : "Undrafted";
          const rowStyle = {
            display: "flex", alignItems: "center", gap: "10px", padding: "10px 14px",
            textDecoration: "none",
            borderBottom: i < Math.min(displayList.length, DRAFT_CLASS_LIMIT + 1) - 1 ? "1px solid #f0f0f0" : "none",
            background: p.isSelf ? "#fff8e6" : "#fff",
            borderLeft: p.isSelf ? `4px solid ${SITE_GOLD}` : "4px solid transparent",
          };
          const rowContent = (
            <>
              {draftMode ? (
                <div style={{ flexShrink: 0, width: "28px", height: "28px", display: "flex", alignItems: "center", justifyContent: "center" }}
                  title={p.draftTeam ? teamNameFromAbbr(p.draftTeam) : "Undrafted"}>
                  {p.teamLogo ? (
                    <img
                      src={sanitizeUrl(p.teamLogo)} alt={p.draftTeam ? teamNameFromAbbr(p.draftTeam) : ""}
                      style={{ width: "28px", height: "28px", objectFit: "contain" }}
                      loading="lazy" referrerPolicy="no-referrer"
                      onError={(e) => { e.currentTarget.style.display = "none"; }}
                    />
                  ) : (
                    <span style={{ color: "#ccc", fontWeight: 900, fontSize: "14px" }}>—</span>
                  )}
                </div>
              ) : (
              <div
                style={{
                  flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                  width: "28px", height: "28px", borderRadius: "5px",
                  backgroundColor: gd.bg,
                  border: `2px solid ${gd.border}`,
                  color: "#fff",
                  fontSize: "10px", fontWeight: 900,
                }}
                title={gradeLabel}
              >
                {gd.short}
              </div>
              )}
              {mobileVariant && draftMode ? (
                // Mobile, draft mode: logo + name, pick on the right — no
                // school logo (a second logo next to the team's would read
                // as noise).
                <div style={{ minWidth: 0, flex: 1, display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ flex: 1, minWidth: 0, color: SITE_BLUE, fontWeight: 900, fontSize: "18px", lineHeight: "28px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {`${p.First} ${p.Last}`}
                  </span>
                  <span style={{ flexShrink: 0, color: "#777", fontWeight: 800, fontSize: "11px", whiteSpace: "nowrap" }}>{draftLine}</span>
                </div>
              ) : mobileVariant ? (
                <>
                  {/* Team logo — same 28px footprint as the grade badge to
                      its left, sitting between it and the name. A school
                      with no logo on file just leaves this slot empty
                      rather than showing a broken image. */}
                  {p.SchoolLogo && (
                    <img
                      src={sanitizeUrl(p.SchoolLogo)} alt={p.School} title={p.School}
                      style={{ flexShrink: 0, width: "28px", height: "28px", objectFit: "contain" }}
                      loading="lazy" referrerPolicy="no-referrer"
                      onError={(e) => { e.currentTarget.style.display = "none"; }}
                    />
                  )}
                  {/* School dropped — name alone now fills the cell, sized
                      to match the round-tag's overall 28px box footprint
                      (not its tiny internal digits) so the two sit at the
                      same visual scale side by side. */}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: "block", color: SITE_BLUE, fontWeight: 900, fontSize: "18px", lineHeight: "28px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {`${p.First} ${p.Last}`}
                    </span>
                  </div>
                </>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                  <span style={{ color: SITE_BLUE, fontWeight: 900, fontSize: "14px", lineHeight: 1.2 }}>
                    {`${p.First} ${p.Last}`}
                  </span>
                  <span style={{ color: "#777", fontWeight: 700, fontSize: "12px", marginTop: "2px" }}>
                    {draftMode ? draftLine : (p.School || "—")}
                  </span>
                </div>
              )}
            </>
          );
          return p.isSelf ? (
            <div key={p.id} style={rowStyle}>{rowContent}</div>
          ) : (
            <Link key={p.id} to={`/player/${p.Slug}`} style={rowStyle}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#f7f9fc"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}>
              {rowContent}
            </Link>
          );
        })}
        </>
      )}
    </>
  );

  // ── Desktop: full sidebar card — original row look, unchanged. ──
  const DraftClassList = (
    <SidebarCard title={draftClassLabel} color1={SITE_BLUE} color2={SITE_GOLD}>
      {renderDraftClassListContent(false)}
    </SidebarCard>
  );

  // ── Mobile: collapsible dropdown ──
  // Banner reads purely as "{year} {position} Class" now (e.g. "2027 QB
  // Class") — no player name — sized up big/bold as the headline text
  // instead of a small caption under the player's name, so it reads as a
  // section banner rather than a label on this particular player.
  const DraftClassDropdown = (
    <details style={{ border: `2px solid ${SITE_BLUE}`, borderRadius: "10px", overflow: "hidden", background: "#fff" }}>
      <summary style={{
        backgroundColor: SITE_BLUE,
        padding: "8px 14px",
        cursor: "pointer",
        listStyle: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        userSelect: "none",
      }}>
        <h2 style={{ color: "#fff", fontWeight: 900, fontSize: "20px", letterSpacing: "0.04em", textTransform: "uppercase" }}>
          {draftClassLabel} Class
        </h2>
        <span style={{ color: SITE_GOLD, fontWeight: 900, fontSize: "12px", letterSpacing: "0.06em", textTransform: "uppercase", whiteSpace: "nowrap" }}>View More</span>
      </summary>
      <div style={{ height: "4px", backgroundColor: SITE_GOLD }} />
      {renderDraftClassListContent(true)}
    </details>
  );

  // (The Risers top 5 sidebar came off the player page — user, 2026-12-22; Quick facts took its spot.)

  // ── Videos sidebar — only rendered at all when the player has at least one
  // attached video; each row shows that video's per-slug title/thumb as a
  // full-width card (thumbnail on top, title overlaid in a gradient scrim). ──
  // The fixed video player (components/player/PlayerVideoPlayer.jsx): LIVE
  // (user, 2026-12-26) for a player with a Mediavine video — his KC Video or
  // Holder Video — replacing the Videos dropdown, the right column 320px.
  // ?video=test also gives everyone else his newest YouTube video there.
  const videoTest = videoTestOn();
  // Which video plays (user, 2026-12-25): his KC Video with a Mediavine id,
  // else his Holder Video (generated — players.HolderVideo, Admin → Videos →
  // Generate), else his newest video (YouTube).
  const ownFirst = ownVideos && playerVideos.length > 0 ? playerVideos[0] : null;
  const kcVideo = ownVideos ? playerVideos.find((v) => v.mediavineId) : null;
  const holderVideo = player?.HolderVideo?.id ? { mediavineId: player.HolderVideo.id, title: `${player.First || ""} ${player.Last || ""} scouting report`.trim(), video: "" } : null;
  const fixedVideo = kcVideo || holderVideo || (videoTest ? ownFirst : null) || classVideo || null;
  const videoPlayer = fixedVideo && <PlayerVideoPlayer video={fixedVideo} fallback={fixedVideo === holderVideo ? ownFirst : null} color={SITE_BLUE} gold={SITE_GOLD} isMobile={isMobile} label={fixedVideo === classVideo ? `${player.Eligible} class film` : "Watch"} />;
  const showVideosSidebar = !fixedVideo || fixedVideo === classVideo;
  const VideosSidebar = (
    <SidebarCard title="Videos" color1={SITE_BLUE} color2={SITE_GOLD} to="/tv">
      {playerVideos.slice(0, visibleVideoCount).map((v, i, arr) => (
        <a
          key={v.id}
          href={sanitizeUrl(v.video)}
          target="_blank"
          rel="noopener noreferrer"
          className="wd-video-card"
          style={{
            display: "block",
            position: "relative",
            textDecoration: "none",
            borderBottom: i < arr.length - 1 ? "1px solid #f0f0f0" : "none",
          }}
        >
          <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#111", overflow: "hidden" }}>
            {/* Search crawlers get the thumbnail as a CSS background — it
                looks the same, but Google doesn't pick a background as the
                result's image, so his scouting report cover (og:image) wins
                over a sidebar video (often not even his). Visitors keep the
                <img>: imgur is asked without a referrer, which a background
                can't do. */}
            {v.thumb && IS_CRAWLER ? (
              <div className="wd-video-thumb" role="img" aria-label={v.title || "Video thumbnail"}
                style={{ width: "100%", height: "100%", backgroundImage: `url("${thumbUrl(v.thumb).replace(/["\\\n]/g, encodeURIComponent)}")`, backgroundSize: "cover", backgroundPosition: "center" }} />
            ) : v.thumb ? (
              <img
                className="wd-video-thumb"
                src={thumbUrl(v.thumb)}
                alt={v.title || "Video thumbnail"}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", transition: "transform 0.4s ease" }}
                referrerPolicy="no-referrer"
                onError={(e)=>{e.currentTarget.style.display="none";}}
                loading="lazy"
              />
            ) : (
              <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span style={{ color: "#fff", fontSize: "32px" }}>▶</span>
              </div>
            )}

            {/* gradient scrim so the title reads over any thumbnail */}
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.15) 55%, transparent 100%)", pointerEvents: "none" }} />

            {/* play button — scales/fades in on hover */}
            <div
              className="wd-video-play"
              style={{
                position: "absolute", top: "50%", left: "50%",
                transform: "translate(-50%, -50%) scale(0.8)",
                width: "48px", height: "48px", borderRadius: "50%",
                background: "rgba(255,255,255,0.95)",
                display: "flex", alignItems: "center", justifyContent: "center",
                opacity: 0, transition: "opacity 0.25s ease, transform 0.25s ease",
                boxShadow: "0 6px 18px rgba(0,0,0,0.4)",
              }}
            >
              <span style={{ color: color1, fontSize: "18px", marginLeft: "3px" }}>▶</span>
            </div>

            {v.title && (
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "10px 12px" }}>
                <h3 className="font-black uppercase leading-tight wdm-vtitle" style={{ color: "#fff", fontSize: "13px", letterSpacing: "0.03em", textShadow: "0 1px 4px rgba(0,0,0,0.7)" }}>
                  {v.title}
                </h3>
              </div>
            )}
          </div>
        </a>
      ))}
      {visibleVideoCount < playerVideos.length && (
        <button
          onClick={() => setVisibleVideoCount((c) => c + 3)}
          className="wdm-sidelink"
          style={{
            display: "block", width: "100%",
            padding: "10px 14px",
            background: SITE_BLUE, color: SITE_GOLD,
            border: "none", cursor: "pointer",
            fontWeight: 900, fontSize: "12px",
            textTransform: "uppercase", letterSpacing: "0.1em",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = "#003a7a"; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = SITE_BLUE; }}
        >
          Show More Videos ▾
        </button>
      )}
    </SidebarCard>
  );

  // ── In The News sidebar ──
  const NewsSidebar = (
    <SidebarCard title="In The News" color1={SITE_BLUE} color2={SITE_GOLD}>
      {newsItems.length === 0 ? (
        <div style={{ padding: "16px", textAlign: "center", color: "#999", fontStyle: "italic", fontSize: "13px" }}>No recent news.</div>
      ) : (
        newsItems.slice(0, SIDEBAR_NEWS_LIMIT).map((n, i) => (
          <Link key={n.slug || n.id} to={n.href || `/news/${n.slug}`}
            style={{ display: "flex", alignItems: "center", gap: "10px", padding: "10px 14px", textDecoration: "none", background: n.pinned ? "#fff8ea" : "#fff", borderBottom: i < Math.min(newsItems.length, SIDEBAR_NEWS_LIMIT) - 1 ? "1px solid #f0f0f0" : "none" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = n.pinned ? "#fff1d6" : "#f7f9fc"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = n.pinned ? "#fff8ea" : "#fff"; }}
          >
            <div className="flex-shrink-0 rounded overflow-hidden wdm-date" style={{ width: 36, border: `2px solid ${SITE_BLUE}`, background: "#fff", display: "flex", flexDirection: "column" }}>
              <div style={{ background: SITE_GOLD, lineHeight: 1, padding: "1px 0", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span style={{ fontSize: "8px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  {n.publishedAt?.toDate?.().toLocaleDateString(undefined, { month: "short" })}
                </span>
              </div>
              <div style={{ padding: "3px 0 2px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span style={{ fontSize: "15px", fontWeight: 900, color: SITE_BLUE, lineHeight: 1 }}>
                  {n.publishedAt?.toDate?.().toLocaleDateString(undefined, { day: "numeric" })}
                </span>
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              {n.pinned && (
                <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 3, fontSize: "9.5px", fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: SITE_GOLD }}>
                  <span aria-hidden="true">📌</span>{n.preview ? "Preview · " : ""}Updated {agoLabel(n.updatedMs)}
                </div>
              )}
              <h3 className="font-black uppercase leading-tight wdm-ntitle" style={{ color: "#222", letterSpacing: "0.03em", fontSize: "12px" }}>{n.title}</h3>
            </div>
          </Link>
        ))
      )}
    </SidebarCard>
  );

  // Giant faded watermark for the hero panel below — same "dark-background
  // variant preferred" convention TeamPage.js/GamePage.js use for their own
  // hero wordmarks. Drafted players drop it entirely — with the NFL logo
  // and college logo both already sitting in the background (see below), a
  // third mark just cluttered things. Non-drafted players keep it.
  const heroWatermark = draftedBy
    ? ""
    : (branding?.wordmarkDark || branding?.wordmark || "");
  // The main team/NFL logo, now rendered as a full-opacity background layer
  // (no white card behind it) instead of a small foreground box — same
  // dark-background-variant preference as heroWatermark above.
  const heroLogo = draftedBy
    ? (branding?.nflLogoDark || branding?.nflLogo || "")
    : (branding?.logoDark || branding?.logo1 || "");
  // Drafted players only: the college logo used to sit in the right-side
  // box, but now joins the NFL logo as a second full-opacity background
  // layer instead (branding.cfbLogo already prefers LogoDark — see the
  // school-fetch effect above). Not shown with a headshot, when the NFL
  // logo takes the right side.
  const heroCollegeLogo = draftedBy ? (branding?.cfbLogo || "") : "";
  // His jersey number in front, when we have it (not for drafted players —
  // that's his college number). The team logo then becomes the big faded
  // background mark in the wordmark's place.
  // A preview link carries the number typed for its pitch graphic.
  const heroNumber = preview?.number ? preview.number : !draftedBy && jersey ? jersey.replace(/^#/, "") : "";

  // Find Comparison — a compact pill beside the Community Scouting Report
  // heading (null when the feature is off or the player has no slug).
  const findComparisonLink = preview ? (
    // Preview links: shown, not clickable.
    <span
      aria-disabled="true"
      className="wdm-noshadow"
      style={{
        display: "inline-flex", alignItems: "center", gap: "6px", flexShrink: 0, cursor: "default",
        background: color1, color: "#fff", fontWeight: 900, fontSize: isMobile ? "11px" : "13px",
        textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap",
        padding: isMobile ? "6px 10px" : "8px 18px", borderRadius: "999px",
        boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
      }}
    >
      🔎 {isMobile ? "Compare" : "Comparison"}
    </span>
  ) : comparisonEnabled && player.Slug ? (
    <Link
      to={`/comparison/${player.Slug}`}
      className="transition hover:opacity-90 wdm-noshadow"
      style={{
        display: "inline-flex", alignItems: "center", gap: "6px", flexShrink: 0,
        background: color1, color: "#fff", fontWeight: 900, fontSize: isMobile ? "11px" : "13px",
        textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap",
        padding: isMobile ? "6px 10px" : "8px 18px", borderRadius: "999px", textDecoration: "none",
        boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
      }}
    >
      🔎 {isMobile ? "Compare" : "Comparison"}
    </Link>
  ) : null;
  // The strip along the bottom of the Community Scouting Report card: a
  // "Measurements" label + one-line stat pills, then the last-updated
  // stamp and a small Show Bio on the right (wraps on narrow phones), with
  // the bio opening underneath. Rendered whenever any of those exist, so a
  // player with no measurements on file still gets Show Bio / the stamp.
  const hasMeasurements = physicalMeasurements.length > 0;
  const measurementsBlock = (hasMeasurements || player.Bio || pageLastUpdatedMs > 0) && (
    <div className="bg-white wdm-stats" style={{ padding: isMobile ? "6px 10px" : "6px 16px" }}>
      {/* data-nosnippet: Google was quoting this strip as his description. The bio below stays quotable. */}
      <div data-nosnippet="" style={{ display:"flex", alignItems:"center", flexWrap:"wrap", gap: isMobile ? "6px 8px" : "8px 14px" }}>
        {hasMeasurements && (
          <>
            <h3 className="wdm-h font-black uppercase" style={{ color:siteC1, fontSize: isMobile ? "11px" : "13px", letterSpacing:"0.14em", margin:0, flexShrink:0 }}>Measurements</h3>
            <div style={{ display:"flex", flexWrap:"wrap", gap: isMobile ? "5px" : "7px" }}>
              {physicalMeasurements.map(renderStatPill)}
              {hasAthletic && athleticMeasurements.map(renderStatPill)}
            </div>
          </>
        )}
        {(player.Bio || pageLastUpdatedMs > 0) && (
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "10px", flexShrink: 0 }}>
            {pageLastUpdatedMs > 0 && (
              <span className="wdm-updated" style={{ fontSize: "11px", fontWeight: 700, color: "#aaa", fontStyle: "italic", whiteSpace: "nowrap" }}>
                Last updated {new Date(pageLastUpdatedMs).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
              </span>
            )}
            {player.Bio && (
              <button
                type="button"
                onClick={() => setBioOpen((o) => !o)}
                aria-expanded={bioOpen}
                className="transition hover:opacity-90"
                style={{
                  background: "#fff", color: color1, border: `1.5px solid ${color1}`, fontWeight: 800, fontSize: "12px",
                  textTransform: "uppercase", letterSpacing: "0.05em", cursor: "pointer",
                  padding: "4px 12px", borderRadius: "999px",
                }}
              >
                {bioOpen ? "Hide Bio" : "Show Bio"}
              </button>
            )}
          </div>
        )}
      </div>
      {player.Bio && bioOpen && (
        <div style={{ maxWidth: "760px", margin: "10px auto 0", borderLeft: `4px solid ${siteC1}`, background: "#fafafa", borderRadius: "0 8px 8px 0", padding: isMobile ? "14px 16px" : "18px 22px" }}>
          {/* Same bullet/paragraph renderer as evaluations, so a multi-
              paragraph or bulleted bio renders as such. */}
          <div style={{ fontSize: isMobile ? "14px" : "16px", fontWeight: 600, color: "#1a1a1a", lineHeight: 1.7, textAlign: "left" }}>
            {renderEvaluationText(player.Bio, "bio")}
          </div>
        </div>
      )}
    </div>
  );
  // We-Draft.com fits for the NFL Fits column: each team's logo, linking to
  // its team page — unlabeled, the hover says it's a We-Draft.com fit. The column holds three teams in
  // all — the community's picks take room first, so it's 3 We-Draft fits
  // with none from the community, 2 alongside one, and 1 alongside two or
  // more. `row` lays them out side by side (mobile / narrow) instead of
  // stacked.
  const hasAnyFits = wdFits.length > 0 || community.topFits.length > 0;
  // The Share (hero toolbar) and Share Evaluation messages — the community's
  // grade, ranks, strengths and weaknesses as the page shows them; the
  // evaluator's own for theirs.
  const playerUrl = `https://we-draft.com/player/${slug}`;
  const classYear = formatEligible(player.Eligible);
  const ranks = [
    classRank && `#${classRank} of ${classSize} ${classYear} prospects`,
    rankSelf >= 0 && `#${positionRank ?? rankSelf + 1} of ${posOf} ${classYear} ${pluralPos(player.Position)}`,
  ].filter(Boolean);
  const pageShare = playerShare({
    player, url: playerUrl, ranks,
    gradeTitle: "Round Grade", gradeLabel: community.avgGrade != null ? gradeLabels[Math.round(community.avgGrade)] : "",
    strengths: community.topStrengths.map((s) => s.term), weaknesses: community.topWeaknesses.map((w) => w.term),
  });
  const evalShare = playerShare({
    player, url: playerUrl, gradeTitle: "My Grade", gradeLabel: grade, strengths, weaknesses, evaluation,
  });
  // Share Evaluation's graphic (components/PlayerEvalGraphic.jsx) — an
  // Instagram post of the report, in the school's colors.
  // The page's Share (pageShare) gets the community's version: the
  // community grade, how many evaluations, the class ranks where the quote
  // would be.
  const graphicBase = {
    player,
    facts: [player.Position, player.School, classYear].filter(Boolean).join(" · "),
    size: [evalShare.card.ht, evalShare.card.wt].filter(Boolean).join(" · "),
    color1: color1 || SITE_BLUE, color2: color2 || SITE_GOLD,
    logo: sanitizeUrl(branding?.logoDark || branding?.logo1 || ""), headshot: headshot ? sanitizeUrl(headshot) : "",
    site: `we-draft.com/player/${slug}`.toUpperCase(),
  };
  const graphicName = (kind) => `WeDraft_${player.First || ""}${player.Last || ""}_${kind}.png`.replace(/[^\w.-]/g, "");
  const evalGraphic = {
    fileName: graphicName("ScoutingReport"),
    render: (ref) => (
      <PlayerEvalGraphic ref={ref} {...graphicBase}
        grade={grade ? gradeDisplay(grade) : null} gradeLabel={grade} by={profile?.username || ""}
        strengths={strengths} weaknesses={weaknesses} evaluation={evaluation} />
    ),
  };
  const communityGrade = pageShare.card.gradeLabel;
  const pageGraphic = {
    fileName: graphicName("CommunityReport"),
    render: (ref) => (
      <PlayerEvalGraphic ref={ref} {...graphicBase} badge="COMMUNITY SCOUTING REPORT"
        grade={communityGrade ? gradeDisplay(communityGrade) : null} gradeTitle="COMMUNITY GRADE" gradeLabel={communityGrade}
        byTitle="EVALUATIONS" by={evalCount ? String(evalCount) : ""}
        strengths={pageShare.card.strengths} weaknesses={pageShare.card.weaknesses}
        ranks={[
          rankSelf >= 0 && { rank: positionRank ?? rankSelf + 1, of: posOf, label: `${classYear} ${pluralPos(player.Position)}` },
          classRank && { rank: classRank, of: classSize, label: `${classYear} Prospects` },
        ].filter(Boolean)} />
    ),
  };
  const shareCard = (s) => <PlayerShareCard card={s.card} color1={color1 || SITE_BLUE} color2={color2 || SITE_GOLD} logo={heroLogo} headshot={headshot ? sanitizeUrl(headshot) : ""} />;
  const wdFitsShown = wdFits.slice(0, community.topFits.length >= 2 ? 1 : community.topFits.length === 1 ? 2 : 3);
  const renderWdFits = (size, row) => wdFitsShown.length > 0 && (
    <div style={{ width: "100%" }}>
      <div className={row ? "" : "wd-scout-fitlogos"} style={{ display: "flex", flexDirection: row ? "row" : "column", flexWrap: row ? "wrap" : "nowrap", alignItems: "center", justifyContent: "center", gap: "10px" }}>
        {wdFitsShown.map(({ t }) => {
          return (
            <Link key={t} to={`/nfl/${t.toLowerCase()}`} title={`We-Draft.com fit: ${teamNameFromAbbr(t)}`} style={{ display: "flex", flexDirection: "column", alignItems: "center", textDecoration: "none" }}>
              {wdFitLogos[t]
                ? <img src={sanitizeUrl(wdFitLogos[t])} alt={teamNameFromAbbr(t)} style={{ width: size, height: size, objectFit: "contain" }} loading="lazy" referrerPolicy="no-referrer" />
                : <span style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "12px", fontWeight: 900, color: "#9aa5b4" }}>{t}</span>}
            </Link>
          );
        })}
      </div>
      {community.topFits.length > 0 && <div style={{ height: "12px" }} />}
    </div>
  );
  // The tab row: both tabs where the section heading used to be, Find
  // Comparison still on the right.
  // Preview links always get Stats (a blank freshman season — see below).
  const showStatsTab = (!!espnId && !espnEmpty) || !!preview;
  // Info tab: the player's college eligibility (utils/eligibility.js) —
  // when there's something to say (a recruit year, an undrafted class)…
  const eligibilityText = eligibilityInfo(player);
  // …and career stops / high school: the tab shows when either has something.
  const showInfoTab = !!eligibilityText || !!player?.CareerStops?.length || !!player?.HighSchool || !!espnId // espnId: hometown
    || playerAnswers(player, profile?.role === "admin").length > 0; // In Their Own Words
  const scoutTabs = (
    <>
      {/* One row, never wrapping — on phones the labels and the Find
          Comparison pill shorten to fit. */}
      <div className="flex items-center justify-between mb-2" style={{ gap: "10px", flexWrap: "nowrap" }}>
        <div role="tablist" style={{ display: "flex", alignItems: "flex-end", gap: isMobile ? "8px" : "24px", minWidth: 0, ...(isMobile ? { flex: 1, overflowX: "auto", scrollbarWidth: "none" } : {}) }}>
          {/* Info sits first (leftmost); Scouting Report stays the tab a page opens on. */}
          {[...(showInfoTab ? [["info", "Info"]] : []), ["community", isMobile ? "Scouting" : "Scouting Report"], ...(preview ? [] : [["mine", isMobile && showStatsTab ? "My Eval" : "My Evaluation"]]), ...(showStatsTab ? [["stats", "Stats"]] : []), ...(preview ? [] : [["talk", "Talk"]])].map(([key, label]) => {
            const on = scoutTab === key;
            return (
              <button
                key={key} role="tab" aria-selected={on} onClick={() => setScoutTab(key)}
                className="font-black uppercase"
                style={{
                  background: "none", border: "none", margin: 0, padding: "0 0 5px", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
                  color: on ? siteC1 : "#9aa5b4", fontSize: isMobile ? "11.5px" : modern ? "14px" : "22px", letterSpacing: isMobile ? "0.06em" : modern ? "0.1em" : "0.08em",
                  borderBottom: `3px solid ${on ? siteC2 : "transparent"}`, transition: "color 0.15s ease",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
        {findComparisonLink}
      </div>
      <div className="mb-4 rounded-sm wdm-secbar" style={{ height:"3px", backgroundColor:siteC1 }} />
    </>
  );
  const communityScoutingSection = (
          <div style={{ position: "relative" }}>
            {preview && (
              <div aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 3, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none", overflow: "hidden" }}>
                <span style={{ transform: "rotate(-12deg)", fontSize: isMobile ? "64px" : "120px", fontWeight: 900, letterSpacing: "0.18em", color: "rgba(15,23,42,0.12)", textTransform: "uppercase", whiteSpace: "nowrap", fontFamily: "'Arial Black', Arial, sans-serif" }}>
                  Sample
                </span>
              </div>
            )}
            {isMobile ? (
              <div className="bg-white rounded-lg overflow-hidden wdm-card" style={{ border:`2px solid ${siteC1}` }}>
                {/* Grade and Class Rank are now matched half-width columns —
                    same footprint as the Strengths/Weaknesses row below —
                    instead of Grade eating most of the row next to a cramped
                    fixed-width NFL Fits column. NFL Fits drops out entirely
                    when the player has none (no reason to reserve space for
                    an empty list); when it does exist it gets its own full-
                    width row below Strengths/Weaknesses instead of squeezing
                    into row one. */}
                <div className="flex" style={{ borderBottom:"1px solid #e5e7eb" }}>
                  <div className="flex-1 px-3 py-3" style={{ borderRight:"1px solid #e5e7eb" }}>
                    <h3 className="wdm-h text-xs font-black uppercase pb-1 mb-2 text-center" style={{ color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.12em" }}>Community Grade</h3>
                    {(() => {
                      // No scored evaluations yet -> represent that as a Watchlist
                      // grade (already a real, selectable grade value) rather than
                      // a blank "no grade" state, since that's what it means.
                      const hasGrade = community.avgGrade != null;
                      const label = hasGrade ? gradeLabels[Math.round(community.avgGrade)] : "Watchlist";
                      const { short, bg, border } = gradeDisplay(label);
                      return (
                        <div>
                          {/* Big number left, written label stacked to its
                              right (wraps across lines as needed) instead of
                              the number sitting on top of the label — same
                              box footprint (padding unchanged), just the
                              internal arrangement and text sizing. */}
                          <div className="rounded wdm-grade" style={{ backgroundColor:bg, border:`2px solid ${border}`, padding:"6px 10px", display:"flex", alignItems:"center", gap:"8px" }}>
                            <div style={{ fontSize:"32px", fontWeight:900, color:"#fff", lineHeight:1, flexShrink:0 }}>{short}</div>
                            <div style={{ flex:1, fontSize:"9px", fontWeight:800, color:"rgba(255,255,255,0.85)", textTransform:"uppercase", lineHeight:1.3, textAlign:"left" }}>{label}</div>
                          </div>
                          {hasGrade && (
                            <div className="mt-2">
                              <div style={{ height:"5px", background:"#eee", borderRadius:"3px", position:"relative", overflow:"hidden" }}>
                                <div style={{ position:"absolute", left:`${((parseFloat(community.avgGrade)-1)/9)*92}%`, width:"8%", height:"100%", backgroundColor:bg, borderRadius:"3px" }} />
                              </div>
                              <div className="flex justify-between mt-1" style={{ fontSize:"8px", color:"#bbb", fontWeight:700 }}><span>1st</span><span>UDFA</span></div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  <div className="flex-1 px-3 py-3">
                    <h3 className="wdm-h text-xs font-black uppercase pb-1 mb-2 text-center" style={{ color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.12em" }}>Class Rank</h3>
                    {(rankSelf >= 0 || classRank) ? (
                      <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:"10px" }}>
                        {rankSelf >= 0 && (
                          <RankStat rank={positionRank ?? rankSelf+1} of={posOf} label={`${formatEligible(player.Eligible)} ${pluralPos(player.Position)}`} color={siteC1} />
                        )}
                        {classRank && (
                          <RankStat rank={classRank} of={classSize} label={`${formatEligible(player.Eligible)} Prospects`} color={siteC1} />
                        )}
                      </div>
                    ) : <p className="italic text-gray-400 text-xs text-center">Not ranked</p>}
                  </div>
                </div>
                <div className="flex" style={{ borderBottom: hasAnyFits ? "1px solid #e5e7eb" : "none" }}>
                  <div className="flex-1 px-3 py-3" style={{ borderRight:"1px solid #e5e7eb" }}>
                    <h3 className="wdm-h text-xs font-black uppercase pb-1 mb-2" style={{ color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.12em" }}>Top Strengths</h3>
                    {community.topStrengths.length > 0 ? community.topStrengths.map((s,i) => (
                      <div key={i} className="py-1" style={{ borderBottom:i<community.topStrengths.length-1?"1px solid #f0f0f0":"none" }}>
                        <div className="wdm-item sm font-black uppercase" style={{ fontSize:"10px", color:"#222", letterSpacing:"0.04em" }}>{s.term}</div>
                        {(evalCount >= 5 || preview) && (
                          <div style={{ height:"3px", background:"#eee", borderRadius:"2px", marginTop:"3px", overflow:"hidden" }}>
                            <div style={{ width:`${barPct(s.pct)}%`, height:"100%", backgroundColor:"#16a34a", borderRadius:"2px" }} />
                          </div>
                        )}
                      </div>
                    )) : <p className="italic text-gray-400 text-xs">None yet</p>}
                  </div>
                  <div className="flex-1 px-3 py-3">
                    <h3 className="wdm-h text-xs font-black uppercase pb-1 mb-2" style={{ color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.12em" }}>Top Weaknesses</h3>
                    {community.topWeaknesses.length > 0 ? community.topWeaknesses.map((w,i) => (
                      <div key={i} className="py-1" style={{ borderBottom:i<community.topWeaknesses.length-1?"1px solid #f0f0f0":"none" }}>
                        <div className="wdm-item sm font-black uppercase" style={{ fontSize:"10px", color:"#222", letterSpacing:"0.04em" }}>{w.term}</div>
                        {(evalCount >= 5 || preview) && (
                          <div style={{ height:"3px", background:"#eee", borderRadius:"2px", marginTop:"3px", overflow:"hidden" }}>
                            <div style={{ width:`${barPct(w.pct)}%`, height:"100%", backgroundColor:"#dc2626", borderRadius:"2px" }} />
                          </div>
                        )}
                      </div>
                    )) : <p className="italic text-gray-400 text-xs">None yet</p>}
                  </div>
                </div>
                {hasAnyFits && (
                  <div className="px-3 py-3">
                    <h3 className="wdm-h text-xs font-black uppercase pb-1 mb-2 text-center" style={{ color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.12em" }}>NFL Fits</h3>
                    {/* One row: the We-Draft.com fits, then the community's, big logos side by side. */}
                    <div style={{ display:"flex", alignItems:"center", justifyContent:"space-evenly", flexWrap:"nowrap", gap:"8px" }}>
                      {wdFitsShown.map(({ t }) => (
                        <Link key={t} to={`/nfl/${t.toLowerCase()}`} title={`We-Draft.com fit: ${teamNameFromAbbr(t)}`} style={{ display:"flex", textDecoration:"none", minWidth:0 }}>
                          {wdFitLogos[t]
                            ? <img src={sanitizeUrl(wdFitLogos[t])} alt={teamNameFromAbbr(t)} style={{ width:"60px", height:"60px", maxWidth:"100%", objectFit:"contain" }} loading="lazy" referrerPolicy="no-referrer" />
                            : <span style={{ width:"60px", height:"60px", display:"flex", alignItems:"center", justifyContent:"center", fontSize:"13px", fontWeight:900, color:"#9aa5b4" }}>{t}</span>}
                        </Link>
                      ))}
                      {community.topFits.length === 0 ? null : fitLogos.length > 0
                        ? fitLogos.map(({ teamName, logo }) => logo ? <img key={teamName} src={sanitizeUrl(logo)} alt={teamName} title={teamName} style={{ width:"60px", height:"60px", maxWidth:"100%", minWidth:0, objectFit:"contain" }} loading="lazy" referrerPolicy="no-referrer" onError={(e)=>{e.currentTarget.style.display="none";}} /> : null)
                        : community.topFits.map((t,i) => <span key={i} className="text-xs font-bold text-gray-600 text-center">{t}</span>)}
                    </div>
                  </div>
                )}
                {measurementsBlock && <div style={{ borderTop: "1px solid #e5e7eb" }}>{measurementsBlock}</div>}
              </div>
            ) : (
              <div style={{ containerType:"inline-size" }}>
              {/* When the center column is narrow (laptop widths), NFL Fits
                  drops to its own full-width row instead of being clipped. */}
              <style>{`
                @container (max-width: 700px) {
                  .wd-scout-row { flex-wrap: wrap; }
                  .wd-scout-weak { border-right: 0 !important; }
                  .wd-scout-fits { flex: 1 1 100% !important; border-top: 1px solid #e5e7eb; }
                  .wd-scout-fitlogos { flex-direction: row !important; justify-content: center !important; flex-wrap: wrap; }
                }
              `}</style>
              <div className="flex bg-white rounded-lg overflow-hidden wd-scout-row wdm-card" style={{ border:`2px solid ${siteC1}`, flexWrap: "wrap" }}>
                <div className="flex flex-col items-center text-center px-6 py-5" style={{ flex:"0 0 210px", borderRight:"1px solid #e5e7eb" }}>
                  <h3 className="wdm-h text-sm font-black uppercase pb-2 mb-4 w-full text-center" style={{ color:siteC1, borderBottom:`3px solid ${siteC1}`, letterSpacing:"0.14em" }}>Community Grade</h3>
                  {(() => {
                    // No scored evaluations yet -> represent that as a Watchlist
                    // grade (already a real, selectable grade value) rather than
                    // a blank "no grade" state, since that's what it means.
                    const hasGrade = community.avgGrade != null;
                    const label = hasGrade ? gradeLabels[Math.round(community.avgGrade)] : "Watchlist";
                    const { short, bg, border } = gradeDisplay(label);
                    return (
                      <>
                        <div className="rounded text-center wdm-grade" style={{ backgroundColor:bg, border:`3px solid ${border}`, padding:"10px 14px", width:"110px" }}>
                          <div style={{ fontSize:"36px", fontWeight:900, color:"#fff", lineHeight:1, letterSpacing:"-0.02em" }}>{short}</div>
                          <div style={{ fontSize:"8px", fontWeight:800, color:"rgba(255,255,255,0.8)", textTransform:"uppercase", letterSpacing:"0.07em", marginTop:"3px" }}>{label}</div>
                        </div>
                        {hasGrade && (
                          <div className="mt-4 w-full">
                            <div className="flex justify-between mb-1" style={{ fontSize:"9px", fontWeight:800, color:"#bbb", letterSpacing:"0.06em", textTransform:"uppercase" }}>
                              <span>1st Rd</span><span>UDFA</span>
                            </div>
                            <div style={{ height:"8px", background:"#eee", borderRadius:"4px", position:"relative", overflow:"hidden" }}>
                              <div style={{ position:"absolute", left:`${((parseFloat(community.avgGrade)-1)/9)*92}%`, width:"8%", height:"100%", backgroundColor:bg, borderRadius:"4px" }} />
                            </div>
                          </div>
                        )}
                        {(rankSelf >= 0 || classRank) && (
                          <div className="mt-4 w-full">
                            <div className="wdm-h text-xs font-black uppercase pb-1 mb-2 text-center" style={{ color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.1em" }}>Class Rank</div>
                            <div className="text-center wdm-rank" style={{ fontSize:"13px", fontWeight:900, color:"#444", letterSpacing:"0.02em", lineHeight:1.7 }}>
                              {rankSelf >= 0 && <div>{positionRank ?? rankSelf+1} / {posOf} {formatEligible(player.Eligible)} {pluralPos(player.Position)}</div>}
                              {classRank && <div>{classRank} / {classSize} {formatEligible(player.Eligible)} Prospects</div>}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
                <div className="flex-1 px-5 py-5" style={{ borderRight:"1px solid #e5e7eb" }}>
                  <h3 className="wdm-h text-sm font-black uppercase pb-2 mb-3" style={{ color:siteC1, borderBottom:`3px solid ${siteC1}`, letterSpacing:"0.14em" }}>Top Strengths</h3>
                  {community.topStrengths.length > 0 ? community.topStrengths.map((s,i) => (
                    <div key={i} className="py-2" style={{ borderBottom:i<community.topStrengths.length-1?"1px solid #f0f0f0":"none" }}>
                      <div className="wdm-item font-black uppercase text-sm" style={{ color:"#222", letterSpacing:"0.06em" }}>{s.term}</div>
                      {(evalCount >= 5 || preview) && (
                        <div style={{ height:"4px", background:"#eee", borderRadius:"2px", marginTop:"4px", overflow:"hidden" }}>
                          <div style={{ width:`${barPct(s.pct)}%`, height:"100%", backgroundColor:"#16a34a", borderRadius:"2px" }} />
                        </div>
                      )}
                    </div>
                  )) : <p className="italic text-gray-400 text-sm">No strengths yet</p>}
                </div>
                <div className="flex-1 px-5 py-5 wd-scout-weak" style={{ borderRight:"1px solid #e5e7eb" }}>
                  <h3 className="wdm-h text-sm font-black uppercase pb-2 mb-3" style={{ color:siteC1, borderBottom:`3px solid ${siteC1}`, letterSpacing:"0.14em" }}>Top Weaknesses</h3>
                  {community.topWeaknesses.length > 0 ? community.topWeaknesses.map((w,i) => (
                    <div key={i} className="py-2" style={{ borderBottom:i<community.topWeaknesses.length-1?"1px solid #f0f0f0":"none" }}>
                      <div className="wdm-item font-black uppercase text-sm" style={{ color:"#222", letterSpacing:"0.06em" }}>{w.term}</div>
                      {(evalCount >= 5 || preview) && (
                        <div style={{ height:"4px", background:"#eee", borderRadius:"2px", marginTop:"4px", overflow:"hidden" }}>
                          <div style={{ width:`${barPct(w.pct)}%`, height:"100%", backgroundColor:"#dc2626", borderRadius:"2px" }} />
                        </div>
                      )}
                    </div>
                  )) : <p className="italic text-gray-400 text-sm">No weaknesses yet</p>}
                </div>
                <div className="flex flex-col px-5 py-5 wd-scout-fits" style={{ flex:"0 0 150px" }}>
                  <h3 className="wdm-h text-sm font-black uppercase pb-2 mb-3" style={{ color:siteC1, borderBottom:`3px solid ${siteC1}`, letterSpacing:"0.14em" }}>NFL Fits</h3>
                  {renderWdFits("64px", false)}
                  {fitLogos.length > 0 ? (
                    <div className="flex flex-col items-center justify-start flex-1 gap-3 wd-scout-fitlogos">
                      {fitLogos.map(({ teamName, logo }) => logo ? <img key={teamName} src={sanitizeUrl(logo)} alt={teamName} title={teamName} className="object-contain" style={{ width:"80px", height:"80px" }} loading="lazy" referrerPolicy="no-referrer" onError={(e)=>{e.currentTarget.style.display="none";}} /> : null)}
                    </div>
                  ) : community.topFits.length > 0 ? (
                    <div className="flex flex-col gap-1">{community.topFits.map((t,i) => <p key={i} className="text-sm font-bold text-gray-600">{t}</p>)}</div>
                  ) : !wdFits.length && <p className="italic text-gray-400 text-sm">No fits yet</p>}
                </div>
                {measurementsBlock && <div style={{ flex: "1 1 100%", borderTop: "1px solid #e5e7eb" }}>{measurementsBlock}</div>}
              </div>
              </div>
            )}
          </div>
  );

  // Shared by the desktop/classic layout and the new mobile layout
  // (components/player/PlayerMobileLayout.jsx): the open scouting tab's
  // body, the Homage ad, the archived evaluation and the public feed.
  // Talk (components/player/PlayerTalk.jsx) — the casual side, its own tab
  // next to Stats on every layout. Not on preview links.
  const playerTalk = !preview && (
    <PlayerTalk player={player} headshot={headshot ? sanitizeUrl(headshot) : ""} logo={heroLogo ? sanitizeUrl(heroLogo) : ""}
      color1={siteC1} color2={siteC2} isMobile={isMobile} />
  );
  const scoutTabContent = (
            scoutTab === "talk" && playerTalk ? playerTalk
            : scoutTab === "info" && showInfoTab ? (
              <PlayerEligibilityInfo player={player} text={eligibilityText} espnId={espnId} draft={draftedBy ? { team: draftedBy, round: draftInfo?.round, pick: draftInfo?.pick } : null} color1={siteC1} isMobile={isMobile} />
            ) : scoutTab === "stats" && showStatsTab ? (
              preview ? (
                // Preview link: blank stats, their freshman season loaded.
                <PlayerEspnStats color1={siteC1} color2={siteC2} isMobile={isMobile}
                  sample={{
                    year: Number(player.RecruitYear) || (Number(player.Eligible) ? Number(player.Eligible) - 3 : new Date().getFullYear()),
                    position: player.Position,
                    team: { name: player.School || "", logo: sanitizeUrl(branding?.logo1 || "") },
                  }} />
              ) : (
                <PlayerEspnStats espnId={espnId} color1={siteC1} color2={siteC2} isMobile={isMobile} onEmpty={() => { setEspnEmpty(true); setScoutTab("community"); }} />
              )
            ) : scoutTab === "mine" ? (
          <div className="bg-white rounded-lg overflow-hidden wdm-card wdm-form" style={{ border:`2px solid ${siteC1}` }}>
            <div className="flex items-center justify-between wdm-cardhead" style={{ backgroundColor:siteC1, padding:isMobile?"8px 12px":"10px 20px" }}>
              <div className="font-black uppercase text-white tracking-wide" style={{ fontSize:isMobile?"13px":"18px" }}>
                {`${player.First||""} ${player.Last||""}`.toUpperCase()}
              </div>
              <img src={Logo1} alt="We-Draft.com Logo" className="w-auto object-contain opacity-90" style={{ height:isMobile?"20px":"28px", filter:"brightness(0) invert(1)" }} loading="lazy" />
            </div>

            {!user ? (
              <div style={{ padding: isMobile ? "24px 16px" : "36px 32px", textAlign: "center", background: "#fafafa" }}>
                <div style={{ fontSize: isMobile ? "20px" : "26px", fontWeight: 900, color: siteC1, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "12px" }}>
                  Create Your Scouting Report
                </div>
                <div style={{ fontSize: isMobile ? "14px" : "15px", fontWeight: 700, color: "#666", lineHeight: 1.65, maxWidth: "360px", margin: "0 auto 24px" }}>
                  Grade players, evaluate strengths and weaknesses, and find an NFL fit.
                </div>
                <button
                  onClick={login}
                  className="wdm-btn-primary"
                  style={{
                    backgroundColor: siteC1, color: "#fff",
                    border: `3px solid ${siteC2}`,
                    borderRadius: "10px",
                    padding: isMobile ? "14px 28px" : "16px 40px",
                    fontWeight: 900, fontSize: isMobile ? "15px" : "17px",
                    textTransform: "uppercase", letterSpacing: "0.08em",
                    cursor: "pointer", width: "100%", maxWidth: "360px",
                    boxShadow: `0 4px 20px ${siteC1}33`,
                  }}
                >
                  Sign In to Evaluate →
                </button>
                <div style={{ fontSize: "12px", color: "#aaa", marginTop: "12px", fontWeight: 700 }}>
                  Free · Sign in with Google
                </div>
              </div>
            ) : (
              <div style={{ padding:isMobile?"12px":"24px" }}>
                {gradeIsLocked && (
                  <div style={{ display:"flex", alignItems:"center", gap:"10px", background:"#fff8e1", border:`2px solid ${SITE_GOLD}`, borderRadius:"8px", padding:"10px 14px", marginBottom:"16px" }}>
                    <span style={{ fontSize:"18px" }}>🔒</span>
                    <div>
                      <div style={{ fontWeight:900, fontSize:"13px", color:"#7a5c00", textTransform:"uppercase", letterSpacing:"0.06em" }}>Grade Locked</div>
                      <div style={{ fontWeight:700, fontSize:"12px", color:"#9a7a00", marginTop:"2px" }}>
                        2026 draft grades were locked at 8PM ET on April 23rd. You can still edit your scouting notes, strengths, weaknesses, and NFL fit.
                      </div>
                    </div>
                  </div>
                )}

                <div className={isMobile?"flex flex-col gap-4 mb-4":"grid grid-cols-2 gap-6 mb-6"}>
                  <div>
                    <div className="wdm-h text-sm font-black uppercase pb-2 mb-3" style={{ color:siteC1, borderBottom:`3px solid ${siteC1}`, letterSpacing:"0.14em" }}>
                      Grade {gradeIsLocked && <span style={{ fontSize:"11px", color:"#aaa", fontWeight:700, textTransform:"none", letterSpacing:0 }}>— locked</span>}
                    </div>
                    {gradeIsLocked ? (
                      <div style={{ width:"100%", borderRadius:"6px", padding:"10px 12px", border:`2px solid #ddd`, background:"#f9f9f9", fontWeight:700, fontSize:"14px", color:"#888", display:"flex", alignItems:"center", gap:"8px" }}>
                        <span>🔒</span><span>{grade || "No grade set"}</span>
                      </div>
                    ) : (
                      <select value={grade} onChange={(e)=>setGrade(e.target.value)} className="w-full rounded px-3 py-2 border-2 font-bold" style={{ borderColor:siteC1, color:grade?"#111":"#999" }}>
                        <option value="">Select a grade</option>
                        {["Watchlist","Early First Round","Middle First Round","Late First Round","Second Round","Third Round","Fourth Round","Fifth Round","Sixth Round","Seventh Round","UDFA"].map((g)=><option key={g} value={g}>{g}</option>)}
                      </select>
                    )}
                  </div>
                  <div>
                    <div className="wdm-h text-sm font-black uppercase pb-2 mb-3" style={{ color:siteC1, borderBottom:`3px solid ${siteC1}`, letterSpacing:"0.14em" }}>Visibility</div>
                    <select value={visibility} onChange={(e)=>setVisibility(e.target.value)} className="w-full rounded px-3 py-2 border-2 font-bold" style={{ borderColor:siteC1 }}>
                      <option value="public">🌍 Public</option>
                      <option value="private">🔒 Private</option>
                    </select>
                  </div>
                </div>

                <div className={isMobile?"flex flex-col gap-4 mb-4":"grid grid-cols-2 gap-6 mb-6"}>
                  {[
                    { label:"Strengths (max 5)", state:strengths, setState:setStrengths, other:weaknesses },
                    { label:"Weaknesses (max 5)", state:weaknesses, setState:setWeaknesses, other:strengths },
                  ].map(({ label, state, setState, other }) => (
                    <div key={label}>
                      <div className="wdm-h text-sm font-black uppercase pb-2 mb-3" style={{ color:siteC1, borderBottom:`3px solid ${siteC1}`, letterSpacing:"0.14em" }}>{label}</div>
                      <details className="w-full rounded border-2" style={{ borderColor:siteC1 }}>
                        <summary className="cursor-pointer px-3 py-2 bg-white font-bold text-sm" style={{ color:state.length>0?"#111":"#999" }}>
                          {state.length>0 ? state.join(", ") : `Select ${label.split(" ")[0].toLowerCase()}`}
                        </summary>
                        <div className="px-3 py-2 bg-white">
                          {Object.entries(traits).map(([lbl, options]) => (
                            <div key={lbl} className="mb-2">
                              <p className="font-black text-xs uppercase tracking-wider mb-1" style={{ color:siteC1 }}>{lbl}</p>
                              {options.map((trait) => (
                                <label key={trait} className="block text-sm py-1 cursor-pointer">
                                  <input type="checkbox" checked={state.includes(trait)} disabled={(!state.includes(trait)&&state.length>=5)||other.includes(trait)}
                                    onChange={()=>setState(state.includes(trait)?state.filter((x)=>x!==trait):[...state,trait])} className="mr-2" />
                                  {trait}
                                </label>
                              ))}
                            </div>
                          ))}
                        </div>
                      </details>
                    </div>
                  ))}
                </div>

                <div className="mb-4">
                  <div className="wdm-h text-sm font-black uppercase pb-2 mb-3" style={{ color:siteC1, borderBottom:`3px solid ${siteC1}`, letterSpacing:"0.14em" }}>NFL Fit</div>
                  <select value={nflFit} onChange={(e)=>setNflFit(e.target.value)} className="w-full rounded px-3 py-2 border-2 font-bold" style={{ borderColor:siteC1, color:nflFit?"#111":"#999" }}>
                    <option value="">Select an NFL team</option>
                    {["Arizona Cardinals","Atlanta Falcons","Baltimore Ravens","Buffalo Bills","Carolina Panthers","Chicago Bears","Cincinnati Bengals","Cleveland Browns","Dallas Cowboys","Denver Broncos","Detroit Lions","Green Bay Packers","Houston Texans","Indianapolis Colts","Jacksonville Jaguars","Kansas City Chiefs","Las Vegas Raiders","Los Angeles Chargers","Los Angeles Rams","Miami Dolphins","Minnesota Vikings","New England Patriots","New Orleans Saints","New York Giants","New York Jets","Philadelphia Eagles","Pittsburgh Steelers","San Francisco 49ers","Seattle Seahawks","Tampa Bay Buccaneers","Tennessee Titans","Washington Commanders"].map((team)=><option key={team} value={team}>{team}</option>)}
                  </select>
                </div>

                <div className="mb-4">
                  <div className="wdm-h flex items-center justify-between pb-2 mb-3" style={{ borderBottom:`3px solid ${siteC1}` }}>
                    <div className="wdm-h text-sm font-black uppercase" style={{ color:siteC1, letterSpacing:"0.14em" }}>Evaluation</div>
                    <button
                      type="button"
                      onClick={handleInsertBullet}
                      style={{
                        display: "flex", alignItems: "center", gap: "5px",
                        background: "#fff", border: `1.5px solid ${siteC1}`, color: siteC1,
                        borderRadius: "6px", padding: "4px 10px", fontSize: "11px", fontWeight: 800,
                        textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer",
                      }}
                    >
                      • Add Bullet
                    </button>
                  </div>
                  <textarea
                    ref={evaluationTextareaRef}
                    value={evaluation}
                    onChange={(e)=>setEvaluation(e.target.value)}
                    placeholder="Write your evaluation... start a line with • or - for bullet points"
                    className="w-full rounded px-3 py-2 h-32 border-2 font-medium"
                    style={{ borderColor:siteC1 }}
                  />
                  <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                    Tip: start any line with • or - to make it a bullet point.
                  </div>
                </div>

                {/* Game Notes — one tag+note per final game this player's
                    team has played (see handleToggleGameNotes above; the
                    same final game is offered to anyone evaluating a
                    player on either team). Starts collapsed behind a
                    button; games already noted drop out of the picker.
                    2026 is the completed/archived draft class (same class
                    Grade gets locked for, see gradeIsLocked) — there's no
                    ongoing season to take game-by-game notes on, so the
                    whole feature drops out rather than showing an empty,
                    permanently-unusable picker. */}
                {player.Eligible !== "2026" && (
                <div className="mb-4">
                  <button
                    type="button"
                    onClick={handleToggleGameNotes}
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%",
                      background: showGameNotes ? siteC1 : "#fff", color: showGameNotes ? "#fff" : siteC1,
                      border: `2px solid ${siteC1}`, borderRadius: showGameNotes ? "6px 6px 0 0" : "6px", padding: "10px 14px",
                      fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                    }}
                  >
                    <span>🏈 Game Notes{gameNotes.length > 0 ? ` (${gameNotes.length})` : ""}</span>
                    <span>{showGameNotes ? "▲" : "▼"}</span>
                  </button>

                  {showGameNotes && (
                    <div style={{ border: `2px solid ${siteC1}`, borderTop: "none", borderRadius: "0 0 6px 6px", padding: "12px 14px" }}>
                      {/* A note with actual text keeps the full tag+note card
                          below; a note that's just a grade with no written
                          note (added without ever filling in the textarea —
                          see handleAddGameNote) is just a "watched" marker,
                          so it drops into the plainer Games Watched list
                          instead and never surfaces its grade. */}
                      {gameNotesWithText.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "14px" }}>
                          {gameNotesWithText.map((n) => {
                            const tagInfo = GAME_NOTE_TAGS.find((t) => t.key === n.tag);
                            return (
                              <div key={n.gameId} style={{ border: "1px solid #eee", borderRadius: "6px", padding: "8px 10px" }}>
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                                  <div style={{ fontSize: "12px", fontWeight: 900, color: "#333" }}>
                                    vs {n.opponent}{n.dateMs ? ` (${new Date(n.dateMs).toLocaleDateString("en-US", { timeZone: "UTC" })})` : ""}
                                  </div>
                                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    {n.tag && (
                                      <span style={{ fontSize: "9px", fontWeight: 900, color: "#fff", background: tagInfo?.color || "#999", borderRadius: "10px", padding: "2px 8px", textTransform: "uppercase" }}>
                                        {n.tag}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveGameNote(n.gameId)}
                                      disabled={saving}
                                      style={{ background: "none", border: "none", color: "#c0392b", fontSize: "11px", fontWeight: 800, textDecoration: "underline", cursor: saving ? "default" : "pointer", padding: 0, opacity: saving ? 0.5 : 1 }}
                                    >
                                      {saving ? "…" : "Remove"}
                                    </button>
                                  </div>
                                </div>
                                <div style={{ fontSize: "12.5px", color: "#555", marginTop: "4px", lineHeight: 1.4 }}>{n.note}</div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {gameNotesWatchedOnly.length > 0 && (
                        <div style={{ marginBottom: "14px" }}>
                          <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "6px" }}>
                            Games Watched
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                            {gameNotesWatchedOnly.map((n) => (
                              <div key={n.gameId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", border: "1px solid #eee", borderRadius: "6px", padding: "6px 10px" }}>
                                <div style={{ fontSize: "12px", fontWeight: 900, color: "#333" }}>
                                  vs {n.opponent}{n.dateMs ? ` (${new Date(n.dateMs).toLocaleDateString("en-US", { timeZone: "UTC" })})` : ""}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveGameNote(n.gameId)}
                                  disabled={saving}
                                  style={{ background: "none", border: "none", color: "#c0392b", fontSize: "11px", fontWeight: 800, textDecoration: "underline", cursor: saving ? "default" : "pointer", padding: 0, opacity: saving ? 0.5 : 1 }}
                                >
                                  {saving ? "…" : "Remove"}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {gamesLoading ? (
                        <LoadingSpinner label="Loading games" size={20} minHeight="40px" />
                      ) : pickableGames.length === 0 ? (
                        <div style={{ fontSize: "12px", fontWeight: 700, color: "#999", fontStyle: "italic" }}>
                          {availableGames && availableGames.length === 0
                            ? "No final games for this player's team yet."
                            : "No more games available to note — every final game already has one."}
                        </div>
                      ) : (
                        <div>
                          <select
                            value={selectedGameId}
                            onChange={(e) => { setSelectedGameId(e.target.value); setNoteTag(""); setNoteText(""); }}
                            className="w-full rounded px-3 py-2 border-2 font-bold"
                            style={{ borderColor: siteC1, marginBottom: "8px" }}
                          >
                            <option value="">Select a game...</option>
                            {pickableGames.map((g) => (
                              <option key={g.id} value={g.id}>
                                vs {g.opponent}{g.dateMs ? ` (${new Date(g.dateMs).toLocaleDateString("en-US", { timeZone: "UTC" })})` : ""}
                              </option>
                            ))}
                          </select>

                          {selectedGameId && (() => {
                            const noteWordCount = noteText.trim() ? noteText.trim().split(/\s+/).filter(Boolean).length : 0;
                            const overLimit = noteWordCount > GAME_NOTE_MAX_WORDS;
                            return (
                              <>
                                <select
                                  value={noteTag}
                                  onChange={(e) => setNoteTag(e.target.value)}
                                  className="w-full rounded px-3 py-2 border-2 font-bold"
                                  style={{ borderColor: siteC1, marginBottom: "8px" }}
                                >
                                  <option value="">Grade this game (optional)...</option>
                                  {GAME_NOTE_TAGS.map((t) => <option key={t.key} value={t.key}>{t.key}</option>)}
                                </select>
                                <textarea
                                  value={noteText}
                                  onChange={(e) => setNoteText(e.target.value)}
                                  placeholder={`Optional — a short note on this game (up to ${GAME_NOTE_MAX_WORDS} words)...`}
                                  className="w-full rounded px-3 py-2 border-2 font-medium"
                                  style={{ borderColor: overLimit ? "#c0392b" : siteC1, height: "70px" }}
                                />
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "4px" }}>
                                  <span style={{ fontSize: "11px", fontWeight: 700, color: overLimit ? "#c0392b" : "#999" }}>
                                    {noteWordCount}/{GAME_NOTE_MAX_WORDS} words
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleAddGameNote()}
                                    disabled={overLimit || saving}
                                    style={{
                                      background: siteC1, color: "#fff", border: `2px solid ${siteC2}`, borderRadius: "6px",
                                      padding: "7px 16px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em",
                                      cursor: (overLimit || saving) ? "default" : "pointer",
                                      opacity: (overLimit || saving) ? 0.5 : 1,
                                    }}
                                  >
                                    {saving ? "Saving..." : noteText.trim() ? "Add Note" : "Mark Watched"}
                                  </button>
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                )}

                <div className="flex flex-col gap-2">
                  {/* () => handleSaveEvaluation() — not onClick={handleSaveEvaluation}
                      directly, which would pass the click event itself as
                      overrideGameNotes (now that handleSaveEvaluation takes
                      that param for the add/remove-note auto-save above). */}
                  <button onClick={() => handleSaveEvaluation()} disabled={saving} className="wdm-btn-primary w-full font-black uppercase py-3 rounded transition hover:opacity-90" style={{ backgroundColor:siteC1, border:`2px solid ${siteC2}`, color:"#fff", letterSpacing:"0.08em" }}>
                    {saving?"Saving...":"Save Evaluation"}
                  </button>
                  <ShareTextButton text={evalShare.text} preview={shareCard(evalShare)} graphic={evalGraphic} openSignal={evalSharePrompt} promptTitle="Evaluation saved, do you want to share it?" subject={`My scouting report: ${player.First} ${player.Last}`} color={siteC1}
                    className="wdm-btn-ghost w-full font-black uppercase py-3 rounded transition hover:opacity-90" style={{ backgroundColor:"#fff", border:`2px solid ${siteC1}`, color:siteC1, letterSpacing:"0.08em" }}>
                    Share Evaluation
                  </ShareTextButton>
                  {/* Not on We-Draft+: the pitch (components/PlusPitch.jsx). */}
                  {showsPlusPitch(user?.uid, profile) && <GetMorePlus uid={user?.uid} profile={profile} isMobile={isMobile} />}
                  {plusNudge && <PlusNudge uid={user?.uid} profile={profile} isMobile={isMobile} onClose={() => setPlusNudge(false)} />}
                  {/* We-Draft Plus: the same evaluation, in the Scouting Terminal. */}
                  {(isPlus(user?.uid, profile) || profile?.role === "admin") && (
                    <a href={`/plus?p=${encodeURIComponent(player.id)}`} className="w-full font-black uppercase py-3 rounded transition hover:opacity-90"
                      style={{ display:"block", textAlign:"center", backgroundColor:"#0b0f19", border:"2px solid #0b0f19", color:SITE_GOLD, letterSpacing:"0.08em", textDecoration:"none" }}>
                      Open in Plus
                    </a>
                  )}
                  {(lastUpdated || archivedEval) && (
                    <button onClick={handleArchiveEvaluation} disabled={archiving || !lastUpdated} className="w-full font-black uppercase py-3 rounded transition hover:opacity-90"
                      style={{ backgroundColor:"#fff", border:`2px solid ${SITE_GOLD}`, color: lastUpdated ? "#7a5c00" : "#bbb", letterSpacing:"0.08em", cursor: lastUpdated ? "pointer" : "default" }}>
                      {archiving ? "Archiving..." : archivedEval ? "📦 Update Archive" : "📦 Archive This Evaluation"}
                    </button>
                  )}
                  {lastUpdated && <button onClick={handleRemoveEvaluation} className="w-full text-xs text-gray-400 hover:text-red-500 font-medium underline transition pt-1">Remove from Board</button>}
                  {lastUpdated && <p style={{ textAlign:"center", fontSize:"13px", fontWeight:700, color:"#888", marginTop:"4px" }}>Saved: {renderDate(lastUpdated)}</p>}
                  {lastUpdated && firstEvaluated && <p style={{ textAlign:"center", fontSize:"13px", fontWeight:700, color:"#888", marginTop:"0" }}>First Evaluated: {renderDay(firstEvaluated)}</p>}
                </div>
              </div>
            )}
          </div>
            ) : communityScoutingSection
  );
  const adSection = (<>
        {/* ===== Homage ad — same ad the margin rails are showing. Desktop:
            the wordmark banner. Phones (no rails): MobileAdCard, with the
            product shot and its own team dropdown. ===== */}
        {preview ? null : newAds ? (
          // The network's in-content unit, in the Homage card's spot: first
          // thing under the tabs on phones (every tab), under the hero on
          // desktop. Renders nothing at all for members.
          <AdSlot name="player-top" size="rect" style={{ marginBottom: 32 }} />
        ) : adFree ? null : adData ? (
          <div className="mb-8">
            {isMobile ? (
              <MobileAdCard
                ad={adData}
                branding={adTeamBranding}
                label={isCfbAd(adData) ? adData.School : teamNameFromAbbr(adData.Team) || adData.Team}
                allAds={allAds}
                onPick={setAdData}
                visible={adVisible && adTeamBranding?._for === (adData.Team || adData.School)}
              />
            ) : (
              <AdBanner
                ad={adData}
                branding={adTeamBranding}
                label={isCfbAd(adData) ? adData.School : teamNameFromAbbr(adData.Team) || adData.Team}
                isMobile={false}
                visible={adVisible && adTeamBranding?._for === (adData.Team || adData.School)}
              />
            )}
          </div>
        ) : !adsResolved && (
          // Holds the ad's height (+ its "Sponsored" label) until it loads.
          <div className="mb-8" aria-hidden="true" style={{ height: isMobile ? `${MOBILE_AD_HEIGHT + 17}px` : "131px" }} />
        )}
  </>);
  const archivedEvalSection = (<>
        {/* ===== Archived Evaluation ===== */}
        {user && archivedEval && (
          <div className="mb-8">
            <SectionTitle>My Archived Evaluation</SectionTitle>
            <div className="bg-white rounded-lg overflow-hidden" style={{ border:`2px solid ${SITE_GOLD}`, opacity: 0.95 }}>
              <div style={{ background:`linear-gradient(135deg, #7a5c00 0%, #b8860b 100%)`, padding:isMobile?"8px 12px":"10px 20px", display:"flex", alignItems:"center", justifyContent:"space-between" }}>
                <div style={{ display:"flex", alignItems:"center", gap:"8px" }}>
                  <span style={{ fontSize:"14px" }}>📦</span>
                  <span style={{ fontWeight:900, color:"#fff", fontSize:isMobile?"12px":"14px", textTransform:"uppercase", letterSpacing:"0.06em" }}>Archived Snapshot</span>
                  <span style={{ background:"rgba(255,255,255,0.2)", color:"#fff", fontSize:"9px", fontWeight:800, padding:"2px 8px", borderRadius:"20px", letterSpacing:"0.08em" }}>READ ONLY</span>
                </div>
                <div style={{ display:"flex", alignItems:"center", gap:"10px" }}>
                  {(archivedEval.archivedAt || archivedEval.archivedAtISO) && (
                    <span style={{ color:"#fff", fontSize:"14px", fontWeight:900 }}>
                      {archivedEval.archivedAt?.toDate?.()?.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})
                        || (archivedEval.archivedAtISO ? new Date(archivedEval.archivedAtISO).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}) : "")}
                    </span>
                  )}
                  <button
                    onClick={async () => {
                      if (!window.confirm("Delete your archived evaluation? This cannot be undone.")) return;
                      try {
                        const { deleteDoc, doc:fDoc } = await import("firebase/firestore");
                        await deleteDoc(fDoc(db,"users",user.uid,"archivedEvaluations",player.id));
                        setArchivedEval(null);
                      } catch(e) { alert("❌ Failed to delete archive. Try again."); }
                    }}
                    style={{ background:"rgba(255,255,255,0.15)", border:"1px solid rgba(255,255,255,0.4)", color:"#fff", borderRadius:"6px", padding:"4px 10px", fontSize:"11px", fontWeight:900, cursor:"pointer", letterSpacing:"0.04em" }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(200,0,0,0.4)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "rgba(255,255,255,0.15)"; }}
                  >
                    Delete
                  </button>
                </div>
              </div>
              <div style={{ height:"3px", background:SITE_GOLD }} />
              <div style={{ padding:isMobile?"12px":"20px", display:"flex", flexDirection:"column", gap:"16px" }}>
                {archivedEval.grade && (() => {
                  const gd = gradeDisplay(archivedEval.grade);
                  if (!gd) return null;
                  const isFirstRound = ["Early First Round","Middle First Round","Late First Round"].includes(archivedEval.grade);
                  const qualifier = isFirstRound ? archivedEval.grade.replace(" First Round","").toUpperCase() : null;
                  return (
                    <div style={{ display:"flex", alignItems:"center", gap:"12px" }}>
                      <div style={{ display:"inline-flex", flexDirection:"column", alignItems:"center", justifyContent:"center", backgroundColor:gd.bg, border:`2px solid ${gd.border}`, borderRadius:"5px", width:"56px", height:"46px", flexShrink:0, gap:"1px" }}>
                        {qualifier && <span style={{ fontSize:"7px", fontWeight:900, color:"rgba(255,255,255,0.9)", textTransform:"uppercase", letterSpacing:"0.06em", lineHeight:1 }}>{qualifier}</span>}
                        <span style={{ fontSize:"16px", fontWeight:900, color:"#fff", lineHeight:1, letterSpacing:"-0.02em" }}>{gd.short}</span>
                        <span style={{ fontSize:"6px", fontWeight:800, color:"rgba(255,255,255,0.85)", textTransform:"uppercase", letterSpacing:"0.05em", lineHeight:1.1 }}>
                          {archivedEval.grade === "Watchlist" ? "WATCHLIST" : "ROUND"}
                        </span>
                      </div>
                      <div style={{ fontSize:isMobile?"13px":"15px", fontWeight:900, color:siteC1, textTransform:"uppercase", letterSpacing:"0.04em" }}>{archivedEval.grade}</div>
                    </div>
                  );
                })()}
                {(archivedEval.strengths?.length > 0 || archivedEval.weaknesses?.length > 0) && (
                  <div style={{ display:"grid", gridTemplateColumns:isMobile?"1fr":"1fr 1fr", gap:"12px" }}>
                    {archivedEval.strengths?.length > 0 && (
                      <div>
                        <div className="wdm-h" style={{ fontSize:"10px", fontWeight:900, color:siteC1, textTransform:"uppercase", letterSpacing:"0.1em", borderBottom:`2px solid ${siteC1}`, paddingBottom:"4px", marginBottom:"8px" }}>Strengths</div>
                        {archivedEval.strengths.map((s,i) => (
                          <div key={i} className="wdm-item sm" style={{ fontSize:isMobile?"12px":"13px", fontWeight:800, color:"#222", textTransform:"uppercase", letterSpacing:"0.04em", padding:"3px 0", borderBottom:i<archivedEval.strengths.length-1?"1px solid #f0f0f0":"none" }}>{s}</div>
                        ))}
                      </div>
                    )}
                    {archivedEval.weaknesses?.length > 0 && (
                      <div>
                        <div className="wdm-h" style={{ fontSize:"10px", fontWeight:900, color:siteC1, textTransform:"uppercase", letterSpacing:"0.1em", borderBottom:`2px solid ${siteC1}`, paddingBottom:"4px", marginBottom:"8px" }}>Weaknesses</div>
                        {archivedEval.weaknesses.map((w,i) => (
                          <div key={i} className="wdm-item sm" style={{ fontSize:isMobile?"12px":"13px", fontWeight:800, color:"#222", textTransform:"uppercase", letterSpacing:"0.04em", padding:"3px 0", borderBottom:i<archivedEval.weaknesses.length-1?"1px solid #f0f0f0":"none" }}>{w}</div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {archivedEval.nflFit && (
                  <div>
                    <div className="wdm-h" style={{ fontSize:"10px", fontWeight:900, color:siteC1, textTransform:"uppercase", letterSpacing:"0.1em", borderBottom:`2px solid ${siteC1}`, paddingBottom:"4px", marginBottom:"8px" }}>NFL Fit</div>
                    <div style={{ fontSize:isMobile?"13px":"14px", fontWeight:800, color:"#333" }}>{archivedEval.nflFit}</div>
                  </div>
                )}
                {archivedEval.evaluation && (
                  <div>
                    <div className="wdm-h" style={{ fontSize:"10px", fontWeight:900, color:siteC1, textTransform:"uppercase", letterSpacing:"0.1em", borderBottom:`2px solid ${siteC1}`, paddingBottom:"4px", marginBottom:"8px" }}>Scout's Take</div>
                    <div style={{ fontStyle:"italic", fontSize:isMobile?"13px":"15px", color:"#222", lineHeight:1.6 }}>
                      {renderEvaluationText(archivedEval.evaluation, "archived")}
                    </div>
                  </div>
                )}
                <div style={{ fontSize:"11px", fontWeight:700, color:"#bbb", textAlign:"center", fontStyle:"italic" }}>
                  This evaluation is locked and cannot be edited. Use "Archive This Evaluation" on your current eval to update it.
                </div>
              </div>
            </div>
          </div>
        )}
  </>);
  const publicFeedSection = (<>
        {/* ===== Public Feed ===== */}
        <div className="mb-10">
          <SectionTitle>Public Evaluations</SectionTitle>
          {publicFeed.length > 0 ? (
            <>
              {/* Every public eval renders; ones past visibleCount are only
                  hidden with CSS so crawlers still get the full feed. */}
              {publicFeed.map((ev, feedIdx) => (
                <div key={ev.uid} className="bg-white rounded-lg overflow-hidden mb-4 wdm-card wdm-feed" style={{ border:`2px solid ${siteC1}`, ...(feedIdx >= visibleCount ? { display:"none" } : {}) }}>
                  <div className="flex items-center justify-between px-3 py-2 wdm-cardhead" style={{ backgroundColor:siteC1 }}>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-white uppercase tracking-wide" style={{ fontSize:isMobile?"13px":"17px" }}>
                        <VerifiedNameBadge uid={ev.uid} name={ev.username} verified={!!ev.verified} size={16} />
                      </span>
                    </div>
                    {(ev.updatedAt || ev.firstEvaluatedAt) && (
                      <div className="wdm-cardhead-d" style={{ textAlign:"right", lineHeight:1.25 }}>
                        {ev.updatedAt && <div style={{ color:"rgba(255,255,255,0.85)", fontSize:"13px", fontWeight:700 }}>{renderDate(ev.updatedAt)}</div>}
                        {ev.firstEvaluatedAt && <div style={{ color:"rgba(255,255,255,0.7)", fontSize:isMobile?"10px":"11px", fontWeight:700, textTransform:"uppercase", letterSpacing:"0.04em" }}>First Evaluated {renderDay(ev.firstEvaluatedAt)}</div>}
                      </div>
                    )}
                  </div>
                  {isMobile ? (
                    <div>
                      {ev.grade && (() => { const { short, bg, border } = gradeDisplay(ev.grade); return (
                        <div className="flex items-center gap-3 px-3 py-3" style={{ borderBottom:"1px solid #e5e7eb" }}>
                          {/* Same left-number/right-label reformat as the
                              Community Grade box above — same footprint
                              (padding + minWidth unchanged), number bigger
                              and on the left instead of stacked above the
                              written grade. */}
                          <div className="rounded flex-shrink-0 wdm-grade" style={{ backgroundColor:bg, border:`2px solid ${border}`, padding:"6px 10px", minWidth:"60px", display:"flex", alignItems:"center", gap:"6px" }}>
                            <div style={{ fontSize:"28px", fontWeight:900, color:"#fff", lineHeight:1, flexShrink:0 }}>{short}</div>
                            <div style={{ fontSize:"7px", fontWeight:800, color:"rgba(255,255,255,0.85)", textTransform:"uppercase", lineHeight:1.3 }}>{ev.grade}</div>
                          </div>
                          {ev.nflFit && (
                            <div className="flex flex-col items-center">
                              <div style={{ fontSize:"8px", fontWeight:800, color:siteC1, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:"3px" }}>NFL Fit</div>
                              {feedLogoCache[ev.nflFit] ? <img src={sanitizeUrl(feedLogoCache[ev.nflFit])} alt={ev.nflFit} title={ev.nflFit} style={{ width:"36px", height:"36px", objectFit:"contain" }} loading="lazy" referrerPolicy="no-referrer" onError={(e)=>{e.currentTarget.style.display="none";}} />
                                : <div style={{ fontSize:"10px", fontWeight:800, color:siteC1, textAlign:"center" }}>{ev.nflFit}</div>}
                            </div>
                          )}
                        </div>
                      ); })()}
                      {(ev.strengths?.length > 0 || ev.weaknesses?.length > 0) && (
                        <div className="flex" style={{ borderBottom:ev.evaluation?"1px solid #e5e7eb":"none" }}>
                          {ev.strengths?.length > 0 && <div className="flex-1 px-3 py-2" style={{ borderRight:ev.weaknesses?.length>0?"1px solid #e5e7eb":"none" }}>
                            <div className="wdm-h" style={{ fontSize:"8px", fontWeight:900, color:siteC1, textTransform:"uppercase", letterSpacing:"0.1em", borderBottom:`1px solid ${siteC1}`, paddingBottom:"3px", marginBottom:"4px" }}>Strengths</div>
                            {ev.strengths.map((s,i) => <div key={i} className="wdm-item sm" style={{ fontSize:"10px", fontWeight:900, textTransform:"uppercase", color:"#222", letterSpacing:"0.04em", padding:"2px 0" }}>{s}</div>)}
                          </div>}
                          {ev.weaknesses?.length > 0 && <div className="flex-1 px-3 py-2">
                            <div className="wdm-h" style={{ fontSize:"8px", fontWeight:900, color:siteC1, textTransform:"uppercase", letterSpacing:"0.1em", borderBottom:`1px solid ${siteC1}`, paddingBottom:"3px", marginBottom:"4px" }}>Weaknesses</div>
                            {ev.weaknesses.map((w,i) => <div key={i} className="wdm-item sm" style={{ fontSize:"10px", fontWeight:900, textTransform:"uppercase", color:"#222", letterSpacing:"0.04em", padding:"2px 0" }}>{w}</div>)}
                          </div>}
                        </div>
                      )}
                      {ev.evaluation && <div className="px-3 py-3" style={{ borderLeft: `3px solid ${siteC1}`, margin: "0 8px 8px", borderRadius: "0 4px 4px 0", background: "#fafafa" }}>
                        <div className="wdm-h" style={{ fontSize:"8px", fontWeight:900, color:siteC1, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:"6px" }}>Scout's Take</div>
                        <div style={{ fontSize:"13px", fontWeight:600, color:"#111", lineHeight:1.65 }}>
                          <TruncatedEvaluationText text={ev.evaluation} keyPrefix={`feed-m-${ev.uid}`} color={siteC1} />
                        </div>
                      </div>}
                      <GameNotesFeedSection gameNotes={ev.gameNotes} color={siteC1} mobile />
                    </div>
                  ) : (
                    <div>
                      <div className="flex gap-0">
                        {ev.grade && (() => { const { short, bg, border } = gradeDisplay(ev.grade); return (
                          <div className="flex flex-col items-center justify-center text-center px-4 py-4" style={{ flex:"0 0 130px", borderRight:"1px solid #e5e7eb" }}>
                            <div className="wdm-h font-black uppercase pb-1 mb-3 w-full text-center" style={{ fontSize:"14px", color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.12em" }}>Grade</div>
                            <div className="rounded w-full text-center wdm-grade" style={{ backgroundColor:bg, border:`3px solid ${border}`, padding:"8px 10px" }}>
                              <div style={{ fontSize:"36px", fontWeight:900, color:"#fff", lineHeight:1, letterSpacing:"-0.02em" }}>{short}</div>
                              <div style={{ fontSize:"8px", fontWeight:800, color:"rgba(255,255,255,0.8)", textTransform:"uppercase", letterSpacing:"0.07em", marginTop:"3px" }}>{ev.grade}</div>
                            </div>
                          </div>
                        ); })()}
                        {ev.strengths?.length > 0 && <div className="flex-1 px-4 py-4" style={{ borderRight:"1px solid #e5e7eb" }}>
                          <div className="wdm-h font-black uppercase pb-1 mb-3" style={{ fontSize:"14px", color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.12em" }}>Strengths</div>
                          {ev.strengths.map((s,i) => <div key={i} className="wdm-item font-black uppercase py-1" style={{ fontSize:"14px", color:"#222", letterSpacing:"0.06em", borderBottom:i<ev.strengths.length-1?"1px solid #f0f0f0":"none" }}>{s}</div>)}
                        </div>}
                        {ev.weaknesses?.length > 0 && <div className="flex-1 px-4 py-4" style={{ borderRight:ev.nflFit||ev.evaluation?"1px solid #e5e7eb":"none" }}>
                          <div className="wdm-h font-black uppercase pb-1 mb-3" style={{ fontSize:"14px", color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.12em" }}>Weaknesses</div>
                          {ev.weaknesses.map((w,i) => <div key={i} className="wdm-item font-black uppercase py-1" style={{ fontSize:"14px", color:"#222", letterSpacing:"0.06em", borderBottom:i<ev.weaknesses.length-1?"1px solid #f0f0f0":"none" }}>{w}</div>)}
                        </div>}
                        {ev.nflFit && <div className="flex flex-col items-center justify-center px-4 py-4" style={{ flex:"0 0 120px", borderRight:ev.evaluation?"1px solid #e5e7eb":"none" }}>
                          <div className="wdm-h font-black uppercase pb-1 mb-3 w-full text-center" style={{ fontSize:"14px", color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.12em" }}>NFL Fit</div>
                          {feedLogoCache[ev.nflFit] ? <img src={sanitizeUrl(feedLogoCache[ev.nflFit])} alt={ev.nflFit} title={ev.nflFit} className="object-contain" style={{ width:"52px", height:"52px" }} loading="lazy" referrerPolicy="no-referrer" onError={(e)=>{e.currentTarget.style.display="none";}} />
                            : <div className="font-black uppercase text-center" style={{ fontSize:"13px", color:siteC1, letterSpacing:"0.04em", lineHeight:1.4 }}>{ev.nflFit}</div>}
                        </div>}
                      </div>
                      {ev.evaluation && <>
                        <div style={{ height:"1px", backgroundColor:"#e5e7eb", margin:"0 16px" }} />
                        <div className="px-4 py-4">
                          <div className="wdm-h font-black uppercase pb-1 mb-3" style={{ fontSize:"14px", color:siteC1, borderBottom:`2px solid ${siteC1}`, letterSpacing:"0.12em" }}>Scout's Take</div>
                          <div style={{ borderLeft:`3px solid ${siteC1}`, paddingLeft:"14px", background:"#fafafa", borderRadius:"0 4px 4px 0", padding:"10px 14px" }}>
                            <div style={{ fontSize:"16px", fontWeight:600, color:"#111", lineHeight:1.7 }}>
                              <TruncatedEvaluationText text={ev.evaluation} keyPrefix={`feed-d-${ev.uid}`} color={siteC1} />
                            </div>
                          </div>
                        </div>
                      </>}
                      {Array.isArray(ev.gameNotes) && ev.gameNotes.length > 0 && <div style={{ height:"1px", backgroundColor:"#e5e7eb", margin:"0 16px" }} />}
                      <GameNotesFeedSection gameNotes={ev.gameNotes} color={siteC1} />
                    </div>
                  )}
                </div>
              ))}
              {visibleCount < publicFeed.length && (
                <button onClick={()=>setVisibleCount((prev)=>prev+3)} className="wdm-btn-ghost w-full font-black uppercase py-3 rounded transition hover:opacity-90" style={{ backgroundColor:siteC1, border:`2px solid ${siteC2}`, color:"#fff", letterSpacing:"0.08em" }}>
                  Show More
                </button>
              )}
            </>
          ) : (
            <p className="italic text-gray-400 text-sm">No public evaluations yet.</p>
          )}
        </div>
  </>);

  // ── The phone-first layout (mobileV2) — the same pieces as the classic
  // page, arranged for a phone. See components/player/PlayerMobileLayout.jsx. ──
  const mobileTabs = [
    ...(showInfoTab ? [["info", "Info"]] : []),
    ["community", "Scouting"],
    ["mine", "My Eval"],
    ...(showStatsTab ? [["stats", "Stats"]] : []),
    ["talk", "Talk"],
  ];
  const mobileGrade = (() => {
    const label = community.avgGrade != null ? gradeLabels[Math.round(community.avgGrade)] : "Watchlist";
    return { ...gradeDisplay(label), label };
  })();
  const mobileRanks = [
    rankSelf >= 0 && { rank: positionRank ?? rankSelf + 1, of: posOf, label: `${classYear} ${pluralPos(player.Position)}` },
    classRank && { rank: classRank, of: classSize, label: `${classYear} Class` },
  ].filter(Boolean);
  const mobileFits = [
    ...wdFitsShown.map(({ t }) => ({ key: `wd-${t}`, to: `/nfl/${t.toLowerCase()}`, logo: wdFitLogos[t] ? sanitizeUrl(wdFitLogos[t]) : "", title: teamNameFromAbbr(t), wd: true })),
    ...(fitLogos.length > 0
      ? fitLogos.filter((x) => x.logo).map(({ teamName, logo }) => ({ key: `c-${teamName}`, logo: sanitizeUrl(logo), title: teamName }))
      : community.topFits.map((t) => ({ key: `c-${t}`, logo: "", title: t }))),
  ];
  const mobileTrendTags = [
    isTrendingUp && <TrendTag key="up" icon="▲" iconClassName="wd-trendup-icon" label="Up" tagClassName="wd-trendup-tag"
      tagGradient="linear-gradient(135deg, #14532d, #16a34a)" tagBorder="#4ade80" tagColor="#eafff0"
      tooltipGradient="linear-gradient(135deg, #0f2b1a, #1e4028)" tooltipBorder="rgba(74,222,128,0.55)"
      tooltipGlow="rgba(74,222,128,0.08)" tooltipDivider="rgba(74,222,128,0.6)" tooltipTextColor="#eafff0" headerIcon="▲"
      headerText={`${player.First || ""} ${player.Last || ""}`.trim() + " Trending Up"} notes={trendNotesList} notesColor="#d4f5df" isMobile />,
    isBreakoutTrend && <TrendTag key="bo" iconImg={BreakoutIcon} iconClassName="wd-breakout-icon" headerIconImg={BreakoutIcon} label="Breakout" tagClassName="wd-breakout-tag"
      tagGradient="linear-gradient(135deg, #2c333b, #4a535e)" tagBorder="#8fd8ff" tagColor="#eaf6ff"
      tooltipGradient="linear-gradient(135deg, #1c2128, #2f3742)" tooltipBorder="rgba(143,216,255,0.55)"
      tooltipGlow="rgba(143,216,255,0.08)" tooltipDivider="rgba(143,216,255,0.6)" tooltipTextColor="#eaf6ff"
      headerText={`${player.First || ""} ${player.Last || ""}`.trim() + " Breakout Performance"} notes={breakoutStats} notesColor="#cfe9ff" isMobile />,
    isOnFireTrend && <TrendTag key="fire" iconImg={OnFireIcon} iconClassName="wd-onfire-icon" headerIconImg={OnFireIcon} label="On Fire" tagClassName="wd-onfire-tag"
      tagGradient="linear-gradient(135deg, #4d0000, #ff0000)" tagBorder="#ff6666" tagColor="#ffe6e6"
      tooltipGradient="linear-gradient(135deg, #2b0000, #5c0000)" tooltipBorder="rgba(255,102,102,0.55)"
      tooltipGlow="rgba(255,0,0,0.08)" tooltipDivider="rgba(255,102,102,0.6)" tooltipTextColor="#ffe6e6"
      headerText={`${player.First || ""} ${player.Last || ""}`.trim() + " On Fire"} notes={trendNotesList} notesColor="#ffcccc" isMobile />,
  ].filter(Boolean);
  const mobileCompare = comparisonEnabled && player.Slug ? (
    <Link to={`/comparison/${player.Slug}`} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "13px", borderRadius: 14,
      background: "#fff", border: `2px solid ${siteC1}`, color: siteC1, fontWeight: 900, fontSize: 14, letterSpacing: "0.08em", textTransform: "uppercase", textDecoration: "none" }}>
      🔎 Comparison
    </Link>
  ) : null;
  const shareIcon = (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" />
    </svg>
  );
  const mobileV2 = isMobile && mobileV2Pref && !preview;
  // The Transfer Portal card under the hero (inPortal only): where he's
  // coming from → undecided and his transfer stars. Never a projection of where he'll land.
  const portalCard = inPortal ? (
    <div style={{ background: "#f3f7fd", borderBottom: "1px solid #dde6f2", padding: isMobile ? "10px 12px" : "14px 24px",
      display: "flex", alignItems: "center", gap: isMobile ? "10px" : "18px", flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 6 : 10 }}>
        {heroLogo ? <img src={sanitizeUrl(heroLogo)} alt={portalFrom} style={{ width: isMobile ? 30 : 40, height: isMobile ? 30 : 40, objectFit: "contain",
          background: color1 || SITE_BLUE, borderRadius: 8, padding: 4 }} /> : null}
        <span style={{ color: SITE_GOLD, fontWeight: 900, fontSize: isMobile ? 16 : 22 }}>→</span>
        <span style={{ width: isMobile ? 30 : 40, height: isMobile ? 30 : 40, borderRadius: 8, border: `2px dashed ${SITE_BLUE}`, color: SITE_BLUE,
          display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: isMobile ? 15 : 20 }}>?</span>
      </div>
      <div style={{ flex: 1, minWidth: isMobile ? 150 : 220 }}>
        <div style={{ color: SITE_BLUE, fontWeight: 900, fontSize: isMobile ? 13 : 16, textTransform: "uppercase", letterSpacing: "0.08em" }}>In the Transfer Portal</div>
      </div>
      {portalStars ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
          <TransferStars stars={portalStars} size={isMobile ? "sm" : "md"} />
          <span style={{ fontSize: 10, fontWeight: 900, color: "#8a97ab", textTransform: "uppercase", letterSpacing: "0.1em" }}>Transfer grade</span>
        </div>
      ) : null}
    </div>
  ) : null;

  const mobileLayout = mobileV2 && (
    <div className={modern ? "wdm" : ""} style={{ "--c1": siteC1, "--c2": siteC2, margin: "-8px 0 0", paddingBottom: 96, background: "#f4f6f9" }}>
      <MobileHero
        first={player.First} last={player.Last} color1={heroC1 || SITE_BLUE} color2={heroC2 || SITE_GOLD}
        headshot={headshot ? sanitizeUrl(headshot) : ""} logo={heroLogo ? sanitizeUrl(heroLogo) : ""} number={heroNumber}
        position={player.Position} school={player.School} schoolHref={draftedBy ? `/nfl/${draftedBy.toLowerCase()}` : schoolPath}
        classLabel={formatEligible(player.Eligible)} onBack={() => navigate(-1)}
        topRight={
          <ShareTextButton text={pageShare.text} preview={shareCard(pageShare)} graphic={pageGraphic}
            subject={`${player.First} ${player.Last} — We-Draft.com`} color={siteC1} title="Share this player" style={mobileRoundBtn}>
            {shareIcon}
          </ShareTextButton>
        }
        banners={null}
        draftLine={<>
          {!player.InPortal && player.PriorSchool && (
            <div style={{ marginTop: 6, color: "rgba(255,255,255,0.75)", fontWeight: 700, fontSize: 12 }}>
              Transferred from {player.PriorSchool}{player.PriorSchoolYear ? ` (${player.PriorSchoolYear})` : ""}
              {portalClassPath && <> · <a href={portalClassPath} style={{ color: "inherit", textDecoration: "underline", pointerEvents: "auto", position: "relative", zIndex: 2 }}>{player.School} transfer portal</a></>}
            </div>
          )}
          {draftedBy && draftInfo && (
            <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ background: color2, border: "1.5px solid #fff", color: "#fff", borderRadius: 999, fontWeight: 900, fontSize: 11,
                letterSpacing: "0.05em", textTransform: "uppercase", padding: "3px 10px" }}>Round {draftInfo.round} · Pick {draftInfo.pick}</span>
              <Link to={`/nfl/${draftedBy.toLowerCase()}`} style={{ color: "#fff", fontWeight: 900, fontSize: 13, textTransform: "uppercase", textDecoration: "none" }}>
                {teamNameFromAbbr(draftedBy)}
              </Link>
            </div>
          )}
        </>}
        trendTags={mobileTrendTags.length ? mobileTrendTags : null}
      />
      {playerSummary}
      {videoPlayer && <div style={{ padding: "12px 12px 0" }}>{videoPlayer}</div>}
      <MobileSheet open={classSheet} onClose={() => setClassSheet(false)} title={`${draftClassLabel} Class`} color={siteC1}>
        {renderDraftClassListContent(true)}
      </MobileSheet>
      <div ref={evaluationFormRef} style={{ scrollMarginTop: 66, marginTop: 4 }}>
        <MobileTabBar tabs={mobileTabs} active={scoutTab} onChange={setScoutTab} color={siteC1} />
        <div style={{ padding: "4px 12px 0" }}>
          <SwipePanel keys={mobileTabs.map(([k]) => k)} active={scoutTab} onChange={setScoutTab}>
            {scoutTab === "community" ? (
              <MobileScouting
                summary={<MobileStatStrip grade={mobileGrade} ranks={mobileRanks} color={siteC1} />}
                strengths={community.topStrengths} weaknesses={community.topWeaknesses} showBars={evalCount >= 5} barPct={barPct}
                fits={mobileFits} pills={[...physicalMeasurements.map(renderStatPill), ...(hasAthletic ? athleticMeasurements.map(renderStatPill) : [])]}
                bio={player.Bio ? renderEvaluationText(player.Bio, "bio-m") : null} bioOpen={bioOpen} onBio={() => setBioOpen((o) => !o)}
                updated={pageLastUpdatedMs > 0 ? `Last updated ${new Date(pageLastUpdatedMs).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : ""}
                compare={mobileCompare} color={siteC1}
              />
            ) : scoutTabContent}
          </SwipePanel>
        </div>
      </div>

      <div style={{ padding: "22px 12px 0", display: "flex", flexDirection: "column", gap: 22 }}>
        {adSection}
        {archivedEvalSection}
        {publicFeedSection}
        <MobileSection color={siteC1}>{DraftClassDropdown}</MobileSection>
        {quickFacts}
        <SimAdCard player={player} />
        {showVideosSidebar && ownVideos && playerVideos.length > 0 && VideosSidebar}
        {NewsSidebar}
        {showVideosSidebar && !ownVideos && playerVideos.length > 0 && VideosSidebar}
        <PlayerStatsCard player={player} color1={SITE_BLUE} color2={SITE_GOLD} espnId={showStatsTab ? espnId : ""} />
        <a href="?mobile=old" style={{ textAlign: "center", fontSize: 12, fontWeight: 800, color: "#9aa5b4", textDecoration: "underline" }}>
          Switch to the classic layout
        </a>
      </div>

      <MobileDock color1={color1 || SITE_BLUE} color2={color2 || SITE_GOLD}>
        {mobileLiveGame ? <LivePill game={mobileLiveGame} size="toolbar" /> : (
          <WatchButton clips={watchClips} color1={color1} color2={color2} isMobile
            originPlayer={{ id: player.id, name: `${player.First || ""} ${player.Last || ""}`.trim(), slug: player.Slug || slug, position: player.Position || "", school: player.School || "", eligible: player.Eligible || "" }} />
        )}
        {/* The class list (a bottom sheet) — the way on to his classmates.
            Evaluating lives in the My Eval tab. */}
        <button type="button" onClick={() => setClassSheet(true)}
          style={{ flex: 1, border: "none", borderRadius: 999, background: "#fff", color: color1 || SITE_BLUE, fontWeight: 900, fontSize: 14,
            letterSpacing: "0.08em", textTransform: "uppercase", padding: "11px 12px", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>
          {draftClassLabel} Class
        </button>
        {comparisonEnabled && player.Slug && (
          <Link to={`/comparison/${player.Slug}`} aria-label="Comparison" title="Comparison"
            style={{ ...mobileRoundBtn, background: "rgba(255,255,255,0.14)", border: "1.5px solid #fff", textDecoration: "none", fontSize: 16 }}>🔎</Link>
        )}
      </MobileDock>
    </div>
  );


  return (
    <>
      <Helmet>
        <title>{pageTitle}</title>
        {preview && <meta name="robots" content="noindex, nofollow" />}
        <meta name="description" content={metaDescription} />
        <link rel="canonical" href={`https://we-draft.com/player/${slug}`} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={metaDescription} />
        <meta property="og:url" content={`https://we-draft.com/player/${slug}`} />
        <meta property="og:site_name" content="We-Draft.com" />
        {/* The link preview and Google's image: his scouting report cover
            (api/player-og.js — the headshot cut-out on a We-Draft.com cover),
            not the headshot itself. Only with a headshot (the cover needs
            one). Bots get this page through api/bot-render.js, which waits on
            prerenderReady — and that waits on headshotReady, so the tags are
            in place when it's captured. */}
        {ogCover && <meta property="og:image" content={ogCover.wide} />}
        {ogCover && <meta property="og:image:width" content="1200" />}
        {ogCover && <meta property="og:image:height" content="675" />}
        {ogCover && <meta property="og:image:alt" content={`${player.First||""} ${player.Last||""} NFL Draft scouting report`.trim()} />}
        {ogCover && <meta name="twitter:image" content={ogCover.wide} />}
        <meta name="twitter:card" content={ogCover ? "summary_large_image" : "summary"} />
        <meta name="twitter:title" content={pageTitle} />
        <meta name="twitter:description" content={metaDescription} />
        <meta name="robots" content="index, follow, max-image-preview:large" />

        {/* Home → Draft Prospects → Player Name, mirroring TeamPage.js's own
            Home → College Football → Team breadcrumb pattern. "Draft
            Prospects" points at /community — the site's actual draft-class
            rankings hub (App.js's <Route path="/community" ...>, "NFL Draft
            Community Board" — there's no separate /prospects route). */}
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org", "@type": "BreadcrumbList",
          "itemListElement": [
            { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://we-draft.com/" },
            { "@type": "ListItem", "position": 2, "name": "Draft Prospects", "item": "https://we-draft.com/community" },
            { "@type": "ListItem", "position": 3, "name": `${player.First||""} ${player.Last||""}`.trim(), "item": `https://we-draft.com/player/${slug}` },
          ],
        })}</script>

        {/* ProfilePage/Person structured data — only populated from fields
            that actually exist on the player doc (see BLANK_PLAYER_FORM /
            AdminPanel.js's Player Data form for the full field list), plus
            the headshot (playerPhotos) as "image" when there is one. */}
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org", "@type": "ProfilePage",
          "url": `https://we-draft.com/player/${slug}`,
          // The cover in Google's three shapes (16:9, 4:3, 1:1) — the page's image.
          ...(ogCover ? { "image": [ogCover.wide, ogCover.four3, ogCover.square], "primaryImageOfPage": { "@type": "ImageObject", "url": ogCover.wide, "width": 1200, "height": 675 } } : {}),
          "name": pageTitle,
          "mainEntity": {
            "@type": "Person",
            "name": `${player.First||""} ${player.Last||""}`.trim(),
            "url": `https://we-draft.com/player/${slug}`,
            ...(player.School ? { "affiliation": { "@type": "SportsTeam", "name": player.School } } : {}),
            ...(player.Position ? { "jobTitle": player.Position } : {}),
            ...(headshot ? { "image": sanitizeUrl(headshot) } : {}),
            ...(formatHeightForDisplay(player.Height) ? { "height": formatHeightForDisplay(player.Height) } : {}),
            ...(/^\d+(\.\d+)?$/.test(String(player.Weight || "").trim()) ? { "weight": { "@type": "QuantitativeValue", "value": Number(player.Weight), "unitCode": "LBR" } } : {}),
            ...(exactAge(player.Birthday) ? { "birthDate": String(player.Birthday).trim() } : {}),
            ...(player.Hometown ? { "homeLocation": { "@type": "Place", "name": player.Hometown } } : {}),
            ...(player.HighSchool ? { "alumniOf": { "@type": "HighSchool", "name": [player.HighSchool, player.State].filter(Boolean).join(", ") } } : {}),
          },
        })}</script>
      </Helmet>

      <style>{PLAYER_HERO_STYLE}</style>
      {modern && <style>{MODERN_STYLE}</style>}

      {adData && (
        <style>{`
          .wd-margin-ad:hover .wd-margin-ad-card {
            box-shadow: 0 8px 26px rgba(0,0,0,0.14);
            transform: translateY(-2px);
          }
          .wd-margin-ad:hover .wd-margin-ad-cta {
            background: #a10d24;
          }
          .wd-margin-ad:hover .wd-margin-ad-cta-team {
            filter: brightness(0.85);
          }
          .wd-team-btn:hover {
            border-color: #c8102e !important;
            box-shadow: 0 2px 8px rgba(200,16,46,0.25);
            transform: translateY(-1px);
          }
          .wd-team-btn:active {
            transform: translateY(0) scale(0.94);
          }
        `}</style>
      )}

      {playerVideos.length > 0 && (
        <style>{`
          .wd-video-card:hover .wd-video-thumb { transform: scale(1.08); }
          .wd-video-card:hover .wd-video-play { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        `}</style>
      )}


      {/* Trend glow/icon-animation keyframes — rendered unconditionally (not
          gated on this page's own trend) since the Top 5 Trending sidebar
          can show any of these three trend types regardless of which player
          page you're on. Each trend's chip/tag glow AND its own icon (see
          wd-trendup-icon/wd-breakout-icon/wd-onfire-icon) are themed to its
          own personality — Up a steady climbing bounce, Breakout a quick
          electric wobble, On Fire an irregular flicker — rather than one
          shared animation reused across all three. */}
      <style>{`
        @keyframes wdBreakoutTagGlow {
          0%, 100% { box-shadow: 0 0 6px 1px rgba(143,216,255,0.45); }
          50%      { box-shadow: 0 0 12px 3px rgba(143,216,255,0.85); }
        }
        /* Breakout: no animation (no glow pulse, no icon twitch) — a still tag. */
        .wd-breakout-tag { box-shadow: 0 0 8px 2px rgba(143,216,255,0.55); }

        @keyframes wdTrendUpTagGlow {
          0%, 100% { box-shadow: 0 0 6px 1px rgba(74,222,128,0.45); }
          50%      { box-shadow: 0 0 12px 3px rgba(74,222,128,0.85); }
        }
        .wd-trendup-tag { animation: wdTrendUpTagGlow 2.4s ease-in-out infinite; }

        /* Up's own icon animation — just a slow, steady zoom in and back
           out, no bounce or rotation, so it reads as calm/deliberate
           rather than jittery like the other two. */
        @keyframes wdTrendUpIconZoom {
          0%, 100% { transform: scale(1); filter: drop-shadow(0 0 3px rgba(74,222,128,0.7)); }
          50%      { transform: scale(1.25); filter: drop-shadow(0 0 6px rgba(74,222,128,1)); }
        }
        .wd-trendup-icon { display:inline-block; transform-origin: center; animation: wdTrendUpIconZoom 4s ease-in-out infinite; }

        /* Breakout's own icon animation — a genuine twitch, not a smooth
           wobble: steps() timing means each stop snaps instantly to the
           next instead of easing between them, in Breakout's own blue
           rather than red/green. */
        @keyframes wdBreakoutIconTwitch {
          0%   { transform: scale(1) rotate(0deg); filter: drop-shadow(0 0 3px rgba(143,216,255,0.8)); }
          8%   { transform: scale(1.1) rotate(-9deg) translateX(-1px); filter: drop-shadow(0 0 6px rgba(143,216,255,1)); }
          16%  { transform: scale(0.95) rotate(7deg) translateX(1px); filter: drop-shadow(0 0 3px rgba(143,216,255,0.7)); }
          24%  { transform: scale(1.08) rotate(-5deg); filter: drop-shadow(0 0 5px rgba(143,216,255,1)); }
          32%  { transform: scale(1) rotate(0deg); filter: drop-shadow(0 0 3px rgba(143,216,255,0.8)); }
          40%  { transform: scale(1.06) rotate(8deg) translateY(-1px); filter: drop-shadow(0 0 5px rgba(143,216,255,0.9)); }
          48%  { transform: scale(0.94) rotate(-6deg); filter: drop-shadow(0 0 3px rgba(143,216,255,0.7)); }
          56%  { transform: scale(1) rotate(0deg); filter: drop-shadow(0 0 3px rgba(143,216,255,0.8)); }
          64%  { transform: scale(1.1) rotate(-7deg) translateX(1px); filter: drop-shadow(0 0 6px rgba(143,216,255,1)); }
          72%  { transform: scale(0.96) rotate(5deg); filter: drop-shadow(0 0 3px rgba(143,216,255,0.7)); }
          100% { transform: scale(1) rotate(0deg); filter: drop-shadow(0 0 3px rgba(143,216,255,0.8)); }
        }
        .wd-breakout-icon { display:inline-block; filter: drop-shadow(0 0 3px rgba(143,216,255,0.8)); }

        @keyframes wdOnFireTagGlow {
          0%   { box-shadow: 0 0 6px 1px rgba(255,0,0,0.5), 0 0 16px 4px rgba(255,0,0,0.25); }
          20%  { box-shadow: 0 0 10px 3px rgba(255,0,0,0.65), 0 0 20px 6px rgba(255,0,0,0.35); }
          40%  { box-shadow: 0 0 7px 2px rgba(255,0,0,0.55), 0 0 14px 3px rgba(255,0,0,0.3); }
          60%  { box-shadow: 0 0 13px 4px rgba(255,0,0,0.75), 0 0 22px 7px rgba(255,0,0,0.4); }
          80%  { box-shadow: 0 0 8px 2px rgba(255,0,0,0.5), 0 0 16px 4px rgba(255,0,0,0.3); }
          100% { box-shadow: 0 0 6px 1px rgba(255,0,0,0.5), 0 0 16px 4px rgba(255,0,0,0.25); }
        }
        .wd-onfire-tag { animation: wdOnFireTagGlow 1.4s ease-in-out infinite; }
        @keyframes wdOnFireIconFlicker {
          0%, 100% { transform: scale(1) rotate(0deg); filter: drop-shadow(0 0 3px rgba(255,0,0,0.9)); }
          25%      { transform: scale(1.08) rotate(-3deg); filter: drop-shadow(0 0 6px rgba(255,0,0,1)); }
          50%      { transform: scale(0.96) rotate(2deg); filter: drop-shadow(0 0 4px rgba(255,0,0,0.85)); }
          75%      { transform: scale(1.05) rotate(-2deg); filter: drop-shadow(0 0 7px rgba(255,0,0,1)); }
        }
        .wd-onfire-icon { display:inline-block; animation: wdOnFireIconFlicker 0.9s ease-in-out infinite; }

        /* Top 5 Trending sidebar chips — same mechanics as
           PlayersMentionedList.js's chips (whole chip fills solid on hover,
           name flips white, chevron slides in, logo box grows dramatically
           from center), except --c1/--c2 are the trend's own colors
           (TREND_STYLE.badgeBg/badgeBorder) rather than a school color, and
           the "logo" in the logo box is the trend's own icon (▲/⚡/🔥) —
           there's no real team logo to show here, the icon just plays that
           role: sits on the left, grows out of its box on hover the same
           way a team logo would. The logo box's un-hover is deliberately
           asymmetric, copied from PlayersMentionedList.js's own tuning:
           entering hover is an instant 0.18s fade, but returning to rest
           waits 0.1s (so the still-oversized icon gets a head start
           shrinking back down) before fading back in over 0.35s — without
           that gap the box reappears while the icon is still visibly
           larger than it. */
        /* Ambient per-trend glow on the chip itself — quieter, slower
           versions of this same trend's header-tag glow further down
           (wd-trendup-tag/wd-breakout-tag share those rgba families; On
           Fire also gets that tag's flicker cadence instead of a smooth
           pulse, since a steady glow reads as "up", not "on fire"). Runs
           continuously regardless of hover. */
        @keyframes wdTrend2GlowUp {
          0%, 100% { box-shadow: 0 0 0 1px rgba(74,222,128,0.18), 0 0 6px 2px rgba(74,222,128,0.18); }
          50%      { box-shadow: 0 0 0 1px rgba(74,222,128,0.32), 0 0 10px 3px rgba(74,222,128,0.35); }
        }
        .wd-trend2-glow-up { animation: wdTrend2GlowUp 3.2s ease-in-out infinite; }
        @keyframes wdTrend2GlowBreakout {
          0%, 100% { box-shadow: 0 0 0 1px rgba(143,216,255,0.18), 0 0 6px 2px rgba(143,216,255,0.18); }
          50%      { box-shadow: 0 0 0 1px rgba(143,216,255,0.32), 0 0 10px 3px rgba(143,216,255,0.35); }
        }
        .wd-trend2-glow-breakout { animation: none; }
        @keyframes wdTrend2GlowOnFire {
          0%   { box-shadow: 0 0 6px 1px rgba(255,0,0,0.45), 0 0 14px 3px rgba(255,0,0,0.22); }
          20%  { box-shadow: 0 0 9px 2px rgba(255,0,0,0.55), 0 0 18px 5px rgba(255,0,0,0.3); }
          40%  { box-shadow: 0 0 7px 2px rgba(255,0,0,0.45), 0 0 12px 3px rgba(255,0,0,0.25); }
          60%  { box-shadow: 0 0 11px 3px rgba(255,0,0,0.6), 0 0 20px 6px rgba(255,0,0,0.32); }
          80%  { box-shadow: 0 0 8px 2px rgba(255,0,0,0.45), 0 0 14px 3px rgba(255,0,0,0.25); }
          100% { box-shadow: 0 0 6px 1px rgba(255,0,0,0.45), 0 0 14px 3px rgba(255,0,0,0.22); }
        }
        .wd-trend2-glow-onfire { animation: wdTrend2GlowOnFire 1.4s ease-in-out infinite; }

        .wd-trend2-chip {
          display: flex; align-items: center; gap: 12px; padding: 12px 14px;
          text-decoration: none; border-radius: 10px; background: #fff;
          border: 2px solid var(--c1);
          transition: background 0.18s ease;
        }
        .wd-trend2-chip:hover { background: var(--c1); }
        .wd-trend2-chip-self { background: #fff8e6; border-color: ${SITE_GOLD}; }
        /* First/Last always stack on their own line each (a flex column of
           two spans), not a single text run. */
        .wd-trend2-name {
          display: flex; flex-direction: column;
          color: ${SITE_BLUE}; font-weight: 900; font-size: 17px; line-height: 1.2;
          word-break: break-word;
          transition: color 0.18s ease;
        }
        .wd-trend2-chip:hover .wd-trend2-name { color: #fff; }
        .wd-trend2-sub {
          color: #777; font-weight: 700; font-size: 13px; margin-top: 3px;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
          transition: color 0.18s ease;
        }
        .wd-trend2-chip:hover .wd-trend2-sub { color: #fff; }
        .wd-trend2-logobox {
          flex-shrink: 0; display: flex; align-items: center; justify-content: center;
          width: 40px; height: 40px; border-radius: 8px; overflow: visible;
          background: var(--c1); border: 2px solid var(--c2);
          transition: background 0.35s ease 0.1s, border-color 0.35s ease 0.1s;
        }
        .wd-trend2-chip:hover .wd-trend2-logobox {
          background: transparent; border-color: transparent;
          transition: background 0.18s ease, border-color 0.18s ease;
        }
        /* display:flex + a full 100%/100% of the (definitely-sized)
           logobox — not inline-block — so a percentage-sized <img> child
           (the Watch Next chip's real team logo, width/height:70%) has an
           actual box to resolve that percentage against. inline-block had
           no set size of its own (it sized to content instead), so the
           image's own percentage dimensions had nothing definite to
           resolve against and it fell back to its natural intrinsic size —
           the "logos not fitting the box" bug. Fixed-size icons (the trend
           emoji/img elsewhere this class is reused for) still center fine
           inside the full box either way. */
        .wd-trend2-logo-icon {
          display: flex; align-items: center; justify-content: center;
          width: 100%; height: 100%;
          font-size: 18px; line-height: 1; color: #fff;
          transform-origin: center;
          transition: transform 0.22s ease;
        }
        .wd-trend2-chip:hover .wd-trend2-logo-icon { transform: scale(1.7); }
        .wd-trend2-chevron {
          flex-shrink: 0; color: var(--c1); font-size: 20px; font-weight: 900;
          opacity: 0; transform: translateX(-6px);
          transition: opacity 0.18s ease, transform 0.18s ease, color 0.18s ease;
        }
        .wd-trend2-chip:hover .wd-trend2-chevron {
          opacity: 1; transform: translateX(0); color: #fff;
        }

        /* Hero's background team logo — still a live link to the team page,
           so it gets its own hover reaction (grow + brighten) to read as
           clickable despite sitting in the background layer, not a card. */
        .wd-hero-logo-link { cursor: pointer; }
        .wd-hero-logo-img { transition: transform 0.2s ease, filter 0.2s ease; }
        .wd-hero-logo-link:hover .wd-hero-logo-img {
          transform: scale(1.08);
          filter: drop-shadow(0 6px 20px rgba(0,0,0,0.55)) brightness(1.1);
        }
      `}</style>

      {mobileV2 ? mobileLayout : (
      <div
        ref={mainGridRef}
        // wd-content (Ben, Mediavine, 2026-12-22): on the whole frame, side
        // columns included, so the dual edge ads build outside them. maxWidth
        // 1320 = 220 + 800 + 220 + 2×16 gap + 2×24 padding, so the frame's
        // edges are where the content ends (1600 left the box wider than the
        // columns and no measured open space).
        className={"mx-auto pb-40 wd-content" + (modern ? " wdm" : "")}
        style={
          isMobile
            ? { "--c1": siteC1, "--c2": siteC2, padding: "10px 10px 160px", display: "flex", flexDirection: "column", gap: "24px" }
            // ~16px under the navbar (.wd-main pads 10px — index.css, 2026-12-22;
            // this pulled up -24px when that was 80 + 25). Side columns 220px
            // (were 260 — user, 2026-12-22: room either side for Mediavine's
            // rails, the layout otherwise as it was).
            : { "--c1": siteC1, "--c2": siteC2, maxWidth: "1320px", margin: "6px auto 0", padding: "0 24px 160px", display: "grid", gridTemplateColumns: `220px minmax(0, 800px) ${fixedVideo ? 320 : 220}px`, gap: "16px", alignItems: "start", justifyContent: "center", ...(videoTest ? { maxWidth: "1420px" } : null) }
        }
      >

        {/* ===== LEFT COLUMN: Trending + Draft Class ===== */}
        {isMobile ? (
          // No Trending on mobile — only the desktop sidebar shows it.
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            {DraftClassDropdown}
          </div>
        ) : (
          <div className="wdm-col wd-sticky-fit" style={{ position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 14px)", "--sf-top": "calc(var(--wd-nav-offset, 66px) + 14px)", transition: "top .25s ease", display: "flex", flexDirection: "column", gap: "16px" }}>
            {/* Quick facts where the Risers top 5 was (user, 2026-12-22). */}
            {quickFactsNarrow}
            {DraftClassList}
          </div>
        )}

        {/* ===== MAIN COLUMN ===== */}
        <div>

        {/* ===== HERO CARD ===== */}
        <div className="mb-6 rounded-lg overflow-hidden wdm-hero" style={{ border: `3px solid ${heroC1}` }}>
          {/* Toolbar — kept as its own flat color1 bar, formatted exactly as
              before (not part of the gradient hero below it); only the
              up/down vote arrows were dropped, Like stays on its own. */}
          {/* A 3-column grid (not justify-content:space-between, which only
              balances the *gap* on either side and drifts off-center as
              soon as the Back button and the Follow/Film/Evaluate group
              aren't the same width) it used to need a 3-column grid to keep
              a middle group centered; now that Like has moved into the
              right-hand button group (directly left of Follow), it's just
              two groups pinned to either edge. */}
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", backgroundColor:heroC1, padding:isMobile?"10px 12px":"12px 20px" }}>
            <button onClick={()=>navigate(-1)} className="text-white font-extrabold transition wdm-tb"
              style={{ border:"2px solid #fff", background:"rgba(255,255,255,0.12)", fontSize:isMobile?"14px":"16px", padding:isMobile?"8px 16px":"10px 22px", borderRadius:"8px", cursor:"pointer", letterSpacing:"0.04em" }}>
              ← Back
            </button>

            <div className="flex gap-2" style={{ flexWrap:"wrap", rowGap:"6px" }}>
              {/* Share (where Like was) — sends the player as a message
                  (pageShare). Same pill as Follow/Evaluate beside it. */}
              <ShareTextButton
                text={pageShare.text} preview={shareCard(pageShare)} graphic={pageGraphic}
                subject={`${player.First} ${player.Last} — We-Draft.com`}
                color={siteC1}
                title="Share this player"
                className="font-extrabold rounded-full transition hover:opacity-90 wdm-tb"
                style={{
                  display:"flex", alignItems:"center", gap:"6px",
                  border: "2px solid #fff",
                  background: "rgba(255,255,255,0.12)",
                  color: "#fff",
                  fontSize: isMobile ? "14px" : "16px",
                  padding: isMobile ? "7px 14px" : "9px 18px",
                  fontWeight: 900,
                  cursor: "pointer",
                }}
              >
                <svg width={isMobile ? 14 : 16} height={isMobile ? 14 : 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" />
                </svg>
                Share
              </ShareTextButton>
              {/* Mobile drops Follow entirely, per explicit request — worth
                  knowing this is the *only* place a user can ever follow a
                  player (MyFeed.js reads the same users/{uid}/follows
                  collection but only lets you unfollow from there; its own
                  empty state literally says "Hit the Follow button on any
                  player page"). Hiding it here means mobile visitors have
                  no way to follow a player at all until/unless another
                  entry point exists. */}
              {!isMobile && (
                <button
                  onClick={handleToggleFollow}
                  title={following ? "Unfollow" : "Follow — get their news in your feed"}
                  className={"font-extrabold rounded-full transition hover:opacity-90 wdm-tb" + (following ? " on" : "")}
                  style={{
                    border: "2px solid #fff",
                    background: following ? "#fff" : "rgba(255,255,255,0.12)",
                    color: following ? heroC1 : "#fff",
                    fontSize: "16px",
                    padding: "9px 18px",
                    fontWeight: 900,
                    cursor: "pointer",
                    opacity: followLoading ? 0.6 : 1,
                  }}
                >
                  {following ? "✓ Following" : "+ Follow"}
                </button>
              )}
              {/* Drops once the player has an actual NFL draft result
                  (draftedBy) — the hero already carries their landing team
                  and pick info at that point, so a "Film" link back to
                  pre-draft tape reads as stale clutter next to it. */}
              {/* Watch — every Short tagged to this player, newest first
                  (watchClips, set from the same `videos` collection/
                  AdminPanel.js VideosSection the Videos sidebar uses — just
                  filtered to Short === true instead of excluding it). See
                  WatchButton above for the popover + auto-advance queue. */}
              {/* Phones while his team is playing: Follow Live takes Watch's
                  spot (and Evaluate steps aside, below) — no room for the
                  Playing Now scoreboard card on a phone. */}
              {mobileLiveGame ? <LivePill game={mobileLiveGame} size="toolbar" /> : <WatchButton
                clips={watchClips}
                color1={heroC1}
                color2={heroC2}
                isMobile={isMobile}
                originPlayer={{
                  id: player.id,
                  name: `${player.First || ""} ${player.Last || ""}`.trim(),
                  slug: player.Slug || slug,
                  position: player.Position || "",
                  school: player.School || "",
                  eligible: player.Eligible || "",
                }}
              />}
              {player.Link && String(player.Eligible) === "2026" && !draftedBy && (
                <button onClick={()=>{ const url=Array.isArray(player.Link)?player.Link[0]:player.Link; window.open(url,"_blank","noopener,noreferrer"); }}
                  className="text-white font-extrabold rounded-full transition hover:opacity-80 wdm-tb"
                  style={{ border:"2px solid #fff", background:"rgba(255,255,255,0.12)", fontSize:isMobile?"14px":"16px", padding:isMobile?"7px 14px":"9px 18px" }}>
                  Film
                </button>
              )}
            </div>
          </div>

          {/* Same DNA as TeamPage.js's HeroCard and GamePage.js's matchup
              hero: a color1→color2 gradient (heroC1/heroC2: site blue/gold in the portal) with a dark overlay, a drifting
              stripe texture + breathing spotlight (PLAYER_HERO_STYLE above),
              a giant faded wordmark bleeding off the edge, and each team
              color's own soft corner glow — instead of the old plain white
              card. Just wraps the headshot/logo/name band; the toolbar above
              stays its own flat color1 bar. */}
          <div style={{
            position: "relative", overflow: "hidden",
            background: [
              `radial-gradient(circle 220px at top left, ${heroC2}55, transparent 100%)`,
              `radial-gradient(circle 220px at bottom right, ${heroC2}55, transparent 100%)`,
              "linear-gradient(rgba(0,0,0,0.4), rgba(0,0,0,0.4))",
              `linear-gradient(120deg, ${heroC1} 0%, ${heroC1} 55%, ${heroC2} 100%)`,
            ].join(", "),
          }}>
            {/* Animated overlay layers — see PLAYER_HERO_STYLE; both sit
                behind the zIndex:1 content below. */}
            <div aria-hidden="true" style={{
              position: "absolute", inset: "-20%", zIndex: 0, pointerEvents: "none",
              background: "repeating-linear-gradient(115deg, rgba(255,255,255,0.05) 0px, rgba(255,255,255,0.05) 2px, transparent 2px, transparent 40px)",
              animation: "wdPlayerHeroDrift 18s linear infinite",
            }} />
            <div aria-hidden="true" style={{
              position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none",
              background: "radial-gradient(circle at 20% 30%, rgba(255,255,255,0.16), transparent 55%)",
              animation: "wdPlayerHeroSpotlight 5s ease-in-out infinite",
            }} />
            {heroNumber && heroLogo ? (
              <img
                src={sanitizeUrl(heroLogo)} alt="" aria-hidden="true"
                style={headshot ? {
                  // Centered behind the headshot (which stands over it at
                  // zIndex 1); with no headshot, it sits on the number's side.
                  position: "absolute", top: "50%", left: isMobile ? "calc(1% + 68px)" : "calc(2% + 125px)", transform: "translate(-50%, -50%)",
                  height: isMobile ? "135%" : "150%", width: "auto", maxWidth: isMobile ? "60%" : "40%", objectFit: "contain",
                  opacity: 0.13, zIndex: 0, pointerEvents: "none",
                } : {
                  position: "absolute", top: "50%", right: isMobile ? "-14%" : "-6%", transform: "translateY(-50%)",
                  height: isMobile ? "135%" : "150%", width: "auto", maxWidth: isMobile ? "80%" : "62%", objectFit: "contain",
                  opacity: 0.13, zIndex: 0, pointerEvents: "none",
                }}
                onError={(e) => { e.currentTarget.style.display = "none"; }}
              />
            ) : heroWatermark && !isMobile && (
              <img
                src={sanitizeUrl(heroWatermark)} alt="" aria-hidden="true"
                style={{
                  position: "absolute", top: "50%", right: "-4%", transform: "translateY(-50%)",
                  width: "55%", maxWidth: "520px", height: "auto", objectFit: "contain",
                  opacity: 0.14, zIndex: 0, pointerEvents: "none",
                }}
                onError={(e) => { e.currentTarget.style.display = "none"; }}
              />
            )}
            {/* Main logo — a background layer like heroWatermark above, but
                at full opacity (not faded) since it's meant to read as the
                hero's own art, not a soft decoration. Still a live link back
                to the team page (with its own hover reaction, see
                .wd-hero-logo-link below), same as the old foreground box. */}
            {/* The headshot (a transparent cutout, uncropped) stands on the
                hero's bottom edge on the left, behind the name row — the
                position pill sits over the player. The team logo then moves
                to the right, where the flair badge used to be. */}
            {headshot && (
              <img
                src={sanitizeUrl(headshot)} alt={`${player.First || ""} ${player.Last || ""}`.trim()}
                style={{
                  position: "absolute", bottom: 0, left: isMobile ? "1%" : "2%",
                  height: isMobile ? "88%" : "92%", width: "auto", maxWidth: isMobile ? "140px" : "260px", objectFit: "contain", objectPosition: "bottom",
                  zIndex: 1, pointerEvents: "none",
                }}
                onError={(e) => { e.currentTarget.style.display = "none"; }}
              />
            )}
            {inPortal ? (
              // In the portal: the Transfer Portal mark takes the number's
              // (or the logo's) side, linking to the portal board.
              <Link
                to="/portal"
                aria-label="Transfer Portal"
                className="wd-hero-logo-link"
                style={{
                  position: "absolute", top: 0, bottom: 0, [headshot ? "right" : "left"]: 0,
                  width: isMobile ? (headshot ? "27%" : "30%") : "32%", boxSizing: "border-box", zIndex: 2,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}
              >
                <img src="/logos/transfer-portal-white.svg" alt="Transfer Portal" className="wd-hero-logo-img"
                  style={{ height: isMobile ? (headshot ? "48%" : "60%") : "70%", width: "auto", maxWidth: "80%", objectFit: "contain",
                    filter: "drop-shadow(0 4px 14px rgba(0,0,0,0.45))" }} />
              </Link>
            ) : heroNumber ? (
              // The number centered in its side of the hero (the right with a
              // headshot, else the left); the "#" hangs off its top-left
              // corner, outside the centering, so the digits sit dead center.
              <Link
                to={schoolPath}
                aria-label={`Number ${heroNumber}, ${player.School}`}
                className="wd-hero-logo-link"
                style={{
                  position: "absolute", top: 0, bottom: 0, [headshot ? "right" : "left"]: 0,
                  // Room on the left for the hanging "#", so the digits center
                  // in what's left and the mark never clips at the hero's edge.
                  width: isMobile ? (headshot ? "27%" : "30%") : "32%", paddingLeft: isMobile ? "14px" : "36px", boxSizing: "border-box", zIndex: 2,
                  display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none",
                  fontFamily: "'Arial Black', 'Helvetica Neue', Arial, sans-serif", fontWeight: 900, color: "#fff",
                  textShadow: `0 4px 18px rgba(0,0,0,0.45), 3px 3px 0 ${heroC2}`,
                }}
              >
                <span className="wd-hero-logo-img" style={{
                  position: "relative", display: "block", lineHeight: 0.82, letterSpacing: "-0.04em",
                  fontSize: isMobile
                    ? (headshot ? (heroNumber.length > 1 ? "46px" : "56px") : (heroNumber.length > 1 ? "60px" : "72px"))
                    : (heroNumber.length > 1 ? "120px" : "160px"),
                }}>
                  <span aria-hidden="true" style={{
                    position: "absolute", right: "100%", top: isMobile ? "2px" : "6px", marginRight: isMobile ? "2px" : "4px",
                    fontSize: isMobile ? "20px" : "44px", lineHeight: 1, letterSpacing: 0, opacity: 0.85,
                  }}>#</span>
                  {heroNumber}
                </span>
              </Link>
            ) : heroLogo && (
              <Link
                to={draftedBy ? `/nfl/${draftedBy.toLowerCase()}` : schoolPath}
                aria-label={draftedBy ? teamNameFromAbbr(draftedBy) : player.School}
                className="wd-hero-logo-link"
                style={{
                  position: "absolute", top: "50%", [headshot ? "right" : "left"]: isMobile ? "4%" : "3%", transform: "translateY(-50%)",
                  // Phones with a headshot: a smaller logo, leaving the name room.
                  height: isMobile ? (headshot ? "48%" : "60%") : "70%", zIndex: 2,
                  display: "flex", alignItems: "center",
                }}
              >
                <img
                  src={sanitizeUrl(heroLogo)} alt={draftedBy ? teamNameFromAbbr(draftedBy) : player.School}
                  className="wd-hero-logo-img"
                  style={{
                    height: "100%", width: "auto", maxWidth: isMobile ? (headshot ? "64px" : "90px") : "220px", objectFit: "contain",
                    opacity: 1, filter: "drop-shadow(0 4px 14px rgba(0,0,0,0.45))",
                  }}
                  onError={(e) => { e.currentTarget.style.display = "none"; }}
                />
              </Link>
            )}
            {/* College logo — drafted players only, a smaller second
                background layer opposite the NFL logo (used to live in the
                right-side box; see heroCollegeLogo above for why it moved). */}
            {heroCollegeLogo && !headshot && (
              <Link
                to={schoolPath}
                aria-label={player.School}
                className="wd-hero-logo-link"
                style={{
                  position: "absolute", top: "50%", right: isMobile ? "4%" : "3%", transform: "translateY(-50%)",
                  height: isMobile ? "45%" : "55%", zIndex: 2,
                  display: "flex", alignItems: "center",
                }}
              >
                <img
                  src={sanitizeUrl(heroCollegeLogo)} alt={player.School}
                  className="wd-hero-logo-img"
                  style={{
                    height: "100%", width: "auto", maxWidth: isMobile ? "70px" : "170px", objectFit: "contain",
                    opacity: 1, filter: "drop-shadow(0 4px 14px rgba(0,0,0,0.45))",
                  }}
                  onError={(e) => { e.currentTarget.style.display = "none"; }}
                />
              </Link>
            )}
            <div style={{ position: "relative", zIndex: 1 }}>
          {/* pointerEvents:none here — this row is a full-width block (its
              sole child is flex:1), so even the "empty" space around the
              centered name geometrically sits on top of the background team
              logos. The logos themselves also sit above this row's own
              zIndex:1 (see their zIndex:2) so they win regardless — this is
              belt-and-suspenders on top of that, so a click landing on any
              other bit of "empty" row space (not just directly over a logo)
              still falls through instead of being swallowed. Every actual
              interactive element inside (the school-name link, the
              trending-tag popovers, "Selected by" team link) opts back in
              with its own pointerEvents:"auto". */}
          {/* minHeight: every hero band the size it first loads at — a long
              name's font shrinks to fit once the jersey number takes its
              side room, and that used to shrink the whole band with it.
              Desktop: two lines of the full-size name (the h1's own clamp)
              plus the pills and padding, so it scales with the screen the
              same way the name does (Darian Mensah's band is the standard). */}
          <div className="flex items-center" style={{ position:"relative", padding:isMobile?"12px 10px 8px":"20px 24px 10px", minHeight:isMobile?134:"calc(2 * clamp(36px, 5vw, 58px) + 76px)", boxSizing:"border-box", pointerEvents:"none", ...(isMobile ? { alignItems:"flex-start" } : {}) }}>
            {/* The sole flex child, so text-center here centers the
                name/tags on the row's true middle. */}
            {/* With a headshot, the name and pills keep to the space between
                it and the logo (wrapping, a hyphenated name at the hyphen)
                rather than running under the logo. containerType lets the
                name's size follow this column's width (nameFit below). */}
            {/* With a jersey number, equal padding on both sides (wide enough
                to clear the number's side) keeps the block on the hero's
                exact middle whichever side the number is on. */}
            <div className="flex-1 text-center" style={{ containerType: "inline-size", ...((heroNumber || inPortal)
              ? { paddingLeft: isMobile ? "27%" : "28%", paddingRight: isMobile ? "27%" : "28%" }
              : headshot ? { paddingLeft: isMobile ? 64 : 150, paddingRight: isMobile ? 76 : 170 } : {}) }}>
              {/* Transfer Portal banner — the one thing on this page that
                  reacts to AdminPanel.js's "Move to Transfer Portal"
                  action (see PlayerDataSection there); everything else
                  about the player (name, position, etc.) stays exactly as
                  it was until a destination school actually resolves it. */}
              <HeroName first={player.First} last={player.Last} isMobile={isMobile} />
              {/* A fixed-height row, so the labels sit in the same spot with
                  or without a trend pill. */}
              <div className="flex items-center justify-center flex-nowrap mt-2" style={{ whiteSpace:"nowrap", gap:isMobile?"6px":"10px", minHeight:isMobile?24:36 }}>
                {/* Position · school · class stay on one row (never wrap) —
                    a long one spills past the padded column evenly on both
                    sides (justify-center), over the headshot if need be.
                    Desktop trend tags can still wrap to the next line. */}
                <span style={{ display:"inline-flex", alignItems:"center", flexShrink:0, whiteSpace:"nowrap", gap:isMobile?"6px":"10px" }}>
                <span className="font-extrabold rounded-full wdm-pospill" style={{ background:headshot?"rgba(0,0,0,0.45)":"rgba(255,255,255,0.14)", backdropFilter:headshot?"blur(4px)":undefined, border:"2px solid #fff", color:"#fff", letterSpacing:"0.05em", fontSize:isMobile?"11px":"17px", padding:isMobile?"2px 8px":"3px 16px" }}>
                  {player.Position}
                </span>
                <span style={{ color:"rgba(255,255,255,0.4)" }}>·</span>
                {/* A real link opening the team page in a new tab. */}
                <a href={schoolPath} target="_blank" rel="noopener noreferrer" onClick={(e)=>e.stopPropagation()} className="font-extrabold hover:underline cursor-pointer" style={{ color:"#fff", textDecoration:"none", fontSize:isMobile?"12px":"19px", textShadow:"0 1px 4px rgba(0,0,0,0.4)", pointerEvents:"auto", position:"relative", zIndex:2 }}>
                  {inPortal ? portalFrom : player.School}
                </a>
                {inPortal && (
                  <span style={{ display:"inline-flex", alignItems:"center", gap:isMobile?"5px":"8px" }}>
                    <span style={{ color:SITE_GOLD, fontWeight:900, fontSize:isMobile?"13px":"20px" }}>→</span>
                    <span title="Undecided" style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:isMobile?18:28, height:isMobile?18:28, borderRadius:"50%", border:`2px dashed ${SITE_GOLD}`, color:SITE_GOLD, fontWeight:900, fontSize:isMobile?"11px":"16px" }}>?</span>
                  </span>
                )}
                <span style={{ color:"rgba(255,255,255,0.4)" }}>·</span>
                <span className="font-bold" style={{ color:"rgba(255,255,255,0.8)", fontSize:isMobile?"12px":"19px" }}>{formatEligible(player.Eligible)}</span>
                </span>
                {/* Desktop keeps the trend tag inline with position/school/
                    year (room enough on that wide a row); mobile moves it to
                    its own row below instead — see the block right after
                    this row — so the tag's tooltip glow/animation don't
                    crowd the name/position/school/year line on a narrow
                    screen. */}
                {!isMobile && isTrendingUp && (
                  <>
                    <span style={{ color:"rgba(255,255,255,0.4)" }}>·</span>
                    <TrendTag
                      icon="▲" iconClassName="wd-trendup-icon" label="Up"
                      tagClassName="wd-trendup-tag"
                      tagGradient="linear-gradient(135deg, #14532d, #16a34a)" tagBorder="#4ade80" tagColor="#eafff0"
                      tooltipGradient="linear-gradient(135deg, #0f2b1a, #1e4028)" tooltipBorder="rgba(74,222,128,0.55)"
                      tooltipGlow="rgba(74,222,128,0.08)" tooltipDivider="rgba(74,222,128,0.6)"
                      tooltipTextColor="#eafff0" headerIcon="▲"
                      headerText={((player.First||"") + " " + (player.Last||"")).trim() + " Trending Up"}
                      notes={trendNotesList} notesColor="#d4f5df" isMobile={isMobile}
                    />
                  </>
                )}
                {!isMobile && isBreakoutTrend && (
                  <>
                    <span style={{ color:"rgba(255,255,255,0.4)" }}>·</span>
                    <TrendTag
                      iconImg={BreakoutIcon} iconClassName="wd-breakout-icon" headerIconImg={BreakoutIcon} label="Breakout"
                      tagClassName="wd-breakout-tag"
                      tagGradient="linear-gradient(135deg, #2c333b, #4a535e)" tagBorder="#8fd8ff" tagColor="#eaf6ff"
                      tooltipGradient="linear-gradient(135deg, #1c2128, #2f3742)" tooltipBorder="rgba(143,216,255,0.55)"
                      tooltipGlow="rgba(143,216,255,0.08)" tooltipDivider="rgba(143,216,255,0.6)"
                      tooltipTextColor="#eaf6ff"
                      headerText={((player.First||"") + " " + (player.Last||"")).trim() + " Breakout Performance"}
                      notes={breakoutStats} notesColor="#cfe9ff" isMobile={isMobile}
                    />
                  </>
                )}
                {!isMobile && isOnFireTrend && (
                  <>
                    <span style={{ color:"rgba(255,255,255,0.4)" }}>·</span>
                    <TrendTag
                      iconImg={OnFireIcon} iconClassName="wd-onfire-icon" headerIconImg={OnFireIcon} label="On Fire"
                      tagClassName="wd-onfire-tag"
                      tagGradient="linear-gradient(135deg, #4d0000, #ff0000)" tagBorder="#ff6666" tagColor="#ffe6e6"
                      tooltipGradient="linear-gradient(135deg, #2b0000, #5c0000)" tooltipBorder="rgba(255,102,102,0.55)"
                      tooltipGlow="rgba(255,0,0,0.08)" tooltipDivider="rgba(255,102,102,0.6)"
                      tooltipTextColor="#ffe6e6"
                      headerText={((player.First||"") + " " + (player.Last||"")).trim() + " On Fire"}
                      notes={trendNotesList} notesColor="#ffcccc" isMobile={isMobile}
                    />
                  </>
                )}
              </div>
              {/* Mobile-only trend tag row — same tags as above, just
                  demoted to their own line under position/school/year
                  instead of fighting them for space on the narrow row. */}
              {isMobile && (isTrendingUp || isBreakoutTrend || isOnFireTrend) && (
                <div className="flex items-center justify-center flex-wrap mt-2" style={{ gap:"6px" }}>
                  {isTrendingUp && (
                    <TrendTag
                      icon="▲" iconClassName="wd-trendup-icon" label="Up"
                      tagClassName="wd-trendup-tag"
                      tagGradient="linear-gradient(135deg, #14532d, #16a34a)" tagBorder="#4ade80" tagColor="#eafff0"
                      tooltipGradient="linear-gradient(135deg, #0f2b1a, #1e4028)" tooltipBorder="rgba(74,222,128,0.55)"
                      tooltipGlow="rgba(74,222,128,0.08)" tooltipDivider="rgba(74,222,128,0.6)"
                      tooltipTextColor="#eafff0" headerIcon="▲"
                      headerText={((player.First||"") + " " + (player.Last||"")).trim() + " Trending Up"}
                      notes={trendNotesList} notesColor="#d4f5df" isMobile={isMobile}
                    />
                  )}
                  {isBreakoutTrend && (
                    <TrendTag
                      iconImg={BreakoutIcon} iconClassName="wd-breakout-icon" headerIconImg={BreakoutIcon} label="Breakout"
                      tagClassName="wd-breakout-tag"
                      tagGradient="linear-gradient(135deg, #2c333b, #4a535e)" tagBorder="#8fd8ff" tagColor="#eaf6ff"
                      tooltipGradient="linear-gradient(135deg, #1c2128, #2f3742)" tooltipBorder="rgba(143,216,255,0.55)"
                      tooltipGlow="rgba(143,216,255,0.08)" tooltipDivider="rgba(143,216,255,0.6)"
                      tooltipTextColor="#eaf6ff"
                      headerText={((player.First||"") + " " + (player.Last||"")).trim() + " Breakout Performance"}
                      notes={breakoutStats} notesColor="#cfe9ff" isMobile={isMobile}
                    />
                  )}
                  {isOnFireTrend && (
                    <TrendTag
                      iconImg={OnFireIcon} iconClassName="wd-onfire-icon" headerIconImg={OnFireIcon} label="On Fire"
                      tagClassName="wd-onfire-tag"
                      tagGradient="linear-gradient(135deg, #4d0000, #ff0000)" tagBorder="#ff6666" tagColor="#ffe6e6"
                      tooltipGradient="linear-gradient(135deg, #2b0000, #5c0000)" tooltipBorder="rgba(255,102,102,0.55)"
                      tooltipGlow="rgba(255,0,0,0.08)" tooltipDivider="rgba(255,102,102,0.6)"
                      tooltipTextColor="#ffe6e6"
                      headerText={((player.First||"") + " " + (player.Last||"")).trim() + " On Fire"}
                      notes={trendNotesList} notesColor="#ffcccc" isMobile={isMobile}
                    />
                  )}
                </div>
              )}
              {/* Former school — set once a portal move resolves (see
                  AdminPanel.js's handleResolvePortal); stays visible
                  permanently after that, same as the rest of the player's
                  bio, rather than only while InPortal is true. */}
              {!player.InPortal && player.PriorSchool && (
                <div className="mt-1" style={{ color:"rgba(255,255,255,0.65)", fontWeight:700, fontSize:isMobile?"11px":"13px" }}>
                  Transferred from {player.PriorSchool}{player.PriorSchoolYear ? ` (${player.PriorSchoolYear})` : ""}
              {portalClassPath && <> · <a href={portalClassPath} style={{ color: "inherit", textDecoration: "underline", pointerEvents: "auto", position: "relative", zIndex: 2 }}>{player.School} transfer portal</a></>}
                </div>
              )}
              {/* Drafted players: one pill in the team colors reading
                  "Round 1 · Pick 1" (Pick is the overall pick number, same
                  as draftOrder stores it), then the drafting team's name,
                  still linking to its NFL team page — replaces the old pair
                  of square Rd/Pick chips + "Selected by" label. Pill styling
                  mirrors the position pill above, filled with color2. */}
              {draftedBy && draftInfo && (
                <div className="flex items-center justify-center flex-wrap mt-2" style={{ gap:isMobile?"6px":"10px" }}>
                  <span className="font-extrabold rounded-full" style={{
                    background:heroC2, border:"2px solid #fff", color:"#fff",
                    letterSpacing:"0.05em", textTransform:"uppercase", whiteSpace:"nowrap",
                    fontSize:isMobile?"11px":"15px", padding:isMobile?"2px 10px":"3px 16px",
                    textShadow:"0 1px 3px rgba(0,0,0,0.25)",
                  }}>
                    Round {draftInfo.round} · Pick {draftInfo.pick}
                  </span>
                  <span onClick={()=>navigate(`/nfl/${draftedBy.toLowerCase()}`)} className="font-black uppercase cursor-pointer hover:underline" style={{ fontSize:isMobile?"13px":"18px", color:"#fff", letterSpacing:"0.04em", textShadow:"0 1px 4px rgba(0,0,0,0.4)", pointerEvents:"auto" }}>
                    {teamNameFromAbbr(draftedBy)}
                  </span>
                </div>
              )}
            </div>

          </div>
            </div>
          </div>
          <div className="wdm-stripe" style={{ height: "4px", background: heroC2 }} />
          {inPortal && portalCard}
          {playerSummary}

          {/* Community Scouting Report leads the card, right under the hero
              banner — Find Comparison beside its heading, and the
              measurements, last-updated stamp and Show Bio along its bottom
              edge (measurementsBlock below the card's columns). */}
          {/* Tabs: Community Scouting Report (always the default) and My
              Evaluation — the evaluation form, one click away instead of
              below the ad. */}
          <div ref={evaluationFormRef} className="bg-white" style={{ padding: isMobile ? "10px 10px 8px" : "16px 24px 10px", scrollMarginTop: "80px" }}>
            {scoutTabs}
            {scoutTabContent}
          </div>


          <div className="wdm-stripe" style={{ height:"5px", backgroundColor:siteC2 }} />
        </div>

        {adSection}

        {/* PC only, where My Evaluation used to be: opens its tab up top.
            Not on preview links (no My Evaluation there). */}
        {!isMobile && !preview && (
          <div className="mb-8" style={{ display: "flex", justifyContent: "center" }}>
            <button onClick={()=>{ setScoutTab("mine"); evaluationFormRef.current?.scrollIntoView({behavior:"smooth",block:"start"}); }}
              className="font-black uppercase rounded-full transition hover:opacity-90"
              style={{ backgroundColor:siteC1, border:`3px solid ${siteC2}`, color:"#fff", fontSize:"16px", padding:"10px 28px", letterSpacing:"0.08em", cursor:"pointer" }}>
              My Evaluation
            </button>
          </div>
        )}

        {archivedEvalSection}

        {publicFeedSection}

        </div>
        {/* ===== END MAIN COLUMN ===== */}

        {/* ===== RIGHT COLUMN: (live scoreboard) + Draft Sim ad + Videos and In The News + Stats =====
            His own videos first with In The News right under them; teammates'
            or the site's newest videos go under In The News instead. */}
        {isMobile ? (
          <div className="wdm-col" style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            {quickFacts}
            <SimAdCard player={player} />
            {ownVideos && playerVideos.length > 0 && VideosSidebar}
            {NewsSidebar}
            {!ownVideos && playerVideos.length > 0 && VideosSidebar}
            <PlayerStatsCard player={player} color1={SITE_BLUE} color2={SITE_GOLD} espnId={showStatsTab ? espnId : ""} />
          </div>
        ) : (
          <div className="wdm-col wd-sticky-fit" style={{ position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 14px)", "--sf-top": "calc(var(--wd-nav-offset, 66px) + 14px)", transition: "top .25s ease", display: "flex", flexDirection: "column", gap: "18px" }}>
            {videoPlayer}
            <PlayerLiveCard player={player} />
            <SimAdCard player={player} />
            {showVideosSidebar && ownVideos && playerVideos.length > 0 && VideosSidebar}
            {NewsSidebar}
            {showVideosSidebar && !ownVideos && playerVideos.length > 0 && VideosSidebar}
            <PlayerStatsCard player={player} color1={SITE_BLUE} color2={SITE_GOLD} espnId={showStatsTab ? espnId : ""} />
          </div>
        )}

      </div>
      )}

      {newAds && !preview && <MarginSlots contentRef={mainGridRef} horizontalPadding={CONTENT_H_PADDING} isMobile={isMobile} watch={[pageVisible]} />}
      {showMarginAds && !isMobile && adData && (
        <>
          <MarginAd side="left" />
          <MarginAdTeamCard side="right" />
        </>
      )}
    </>
  );
}

// The hero's name: two lines (first / last) in a fixed-height box sized for
// the full-size name, so everything under it (position · school · class)
// sits in the same spot for every player. A long name is measured and scaled
// down to exactly fit the space it has (never above full size) — a word
// never breaks; only a name too long even at 60% wraps (at a hyphen).
function HeroName({ first, last, isMobile }) {
  const full = isMobile ? "clamp(20px,6vw,30px)" : "clamp(36px,5vw,58px)";
  const gap = isMobile ? 2 : 4;
  const boxRef = useRef(null);
  const lineRefs = useRef([]);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    let raf = 0;
    const fit = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const avail = box.clientWidth;
        const widths = lineRefs.current.filter(Boolean).map((el) => el.offsetWidth);
        if (!avail || !widths.length) return;
        // Widths were measured at the current scale; back out to full size.
        setScale((cur) => {
          const natural = Math.max(...widths) / cur;
          const next = Math.min(1, (avail * 0.98) / natural);
          return Math.abs(next - cur) < 0.01 ? cur : next;
        });
      });
    };
    fit();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    ro?.observe(box);
    document.fonts?.ready?.then(fit);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [first, last, isMobile]);
  const wrap = scale < 0.6;
  return (
    <div ref={boxRef} style={{ height: `calc(2 * ${full} + ${gap}px)`, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <h1 className="font-black uppercase leading-none" style={{ fontSize: `calc(${full} * ${wrap ? 0.6 : scale})`, color: "#fff", letterSpacing: "0.02em", textShadow: "0 2px 8px rgba(0,0,0,0.4)", margin: 0 }}>
        {[first, last].map((part, i) => (
          <div key={i} style={{ marginTop: i ? gap : 0 }}>
            <span ref={(el) => { lineRefs.current[i] = el; }} style={{ display: "inline-block", whiteSpace: wrap ? "normal" : "nowrap" }}>{part}</span>
          </div>
        ))}
      </h1>
    </div>
  );
}
