import React, { useEffect, useState, useRef } from "react";
import { collection, getDocs, getDoc, doc, setDoc, serverTimestamp, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { averageGradesFor, gradeLabel } from "../utils/communityGrades";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import LoadingSpinner from "../components/LoadingSpinner";
import { Helmet } from "react-helmet-async";
import { useAuth } from "../context/AuthContext";
import { DYNASTY_RELEASED } from "../utils/dynasty/release";
import { useMobileStuckPageWatchdog } from "../hooks/useMobileStuckPageWatchdog";
import { canonicalEvalData } from "../utils/evaluationCopies";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { classSnapshotRanks, compareRanks } from "../utils/classRanks";
import { SideRailAd } from "../components/MarginAds";
import { homageRetired, useAdsState } from "../ads/adRuntime";
import AdSlot from "../ads/AdSlot";
import SimAdCard from "../components/draftSim/SimAdCard";
import { BOARD_MODERN_STYLE, RANK_CHIP, rankSlotWidth, POS_COL_W, LOGO_COL_W, RankChips, DropdownChecklist, ArchiveDropdown as KitArchiveDropdown, gradeScale, GradeBadge, PlusBadge, displayCommGrade, formatHeight, parseHeight } from "../components/boardKit";
import { SUB_TABS, inSubTab } from "../utils/subPositions";
import { isSiteUpdate } from "../utils/siteUpdates";
import { PROSPECT_YEARS, useVisibleProspectYears } from "../utils/prospectYears";
import { readMobileV2 } from "../utils/mobileV2";
import { BoardHero, BoardToolbar, BoardSubChips, BoardRow, BoardFilterSheet, sheetChip } from "../components/board/BoardMobile";
import PlayerVideoPlayer from "../components/player/PlayerVideoPlayer";
import { useClassVideo } from "../utils/video/classVideosData";
import { CLASS_VIDEO_YEARS } from "../utils/video/classVideos";
import { videoTestOn } from "../utils/mediavineVideo";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";

const ARCHIVE_YEARS = ["2026"];
// utils/prospectYears.js: 2027–2030. The 2030 tab shows once it has players.
const ACTIVE_YEARS = PROSPECT_YEARS;

const SIDEBAR_NEWS_LIMIT = 8;
const SIDEBAR_VIDEO_LIMIT = 10;

// Board position → its CFB stat table (/cfb/stats/:group).
const STATS_GROUP = { QB: "passing", RB: "rushing", WR: "receiving", TE: "receiving", EDGE: "defense", DL: "defense", DT: "defense", DE: "defense", LB: "defense", DB: "defense", CB: "defense", S: "defense" };

const POSITION_LABELS = {
  QB: "Quarterback", RB: "Running Back", WR: "Wide Receiver", TE: "Tight End",
  OL: "Offensive Line", OT: "Offensive Tackle", OG: "Offensive Guard", C: "Center",
  EDGE: "Edge Rusher", DL: "Defensive Line", DT: "Defensive Tackle", DE: "Defensive End",
  LB: "Linebacker", DB: "Defensive Back", CB: "Cornerback", S: "Safety",
  K: "Kicker", P: "Punter", LS: "Long Snapper",
};

// Round pages — /community/{year}/{pos}/{slug}, a Google landing page per
// class × position × round: the board with the Comm Grade filter preset to
// that round's grades. Only these classes and positions (no K/P/LS); the
// sitemap (scripts/generate-sitemap.js) lists the same set — keep in sync.
const ROUND_YEARS = ["2027", "2028"];
const ROUND_POSITIONS = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB"];
const ROUND_PAGES = {
  "first-round": { label: "First Round", short: "1st", grades: ["Early First Round", "Middle First Round", "Late First Round"] },
  "day-2": { label: "Day 2", short: "Day 2", grades: ["Second Round", "Third Round"] },
  "day-3": { label: "Day 3", short: "Day 3", grades: ["Fourth Round", "Fifth Round", "Sixth Round", "Seventh Round"] },
  "second-round": { label: "Second Round", short: "2nd", grades: ["Second Round"] },
  "third-round": { label: "Third Round", short: "3rd", grades: ["Third Round"] },
  "fourth-round": { label: "Fourth Round", short: "4th", grades: ["Fourth Round"] },
  "fifth-round": { label: "Fifth Round", short: "5th", grades: ["Fifth Round"] },
  "sixth-round": { label: "Sixth Round", short: "6th", grades: ["Sixth Round"] },
  "seventh-round": { label: "Seventh Round", short: "7th", grades: ["Seventh Round"] },
};
// Link-row order: rounds, then the day groups.
const ROUND_LINK_ORDER = ["first-round", "second-round", "third-round", "fourth-round", "fifth-round", "sixth-round", "seventh-round", "day-2", "day-3"];
const hasRoundPages = (yr, pos) => ROUND_YEARS.includes(yr) && ROUND_POSITIONS.includes(pos);

// The Round pill: a dropdown of a position's round pages (and All Rounds).
// Its links stay in the page while the menu is closed (hidden, not
// unmounted) so Google can crawl to every round page — the chips only
// navigate client-side.
function RoundDropdown({ year, pos, active, yearPath }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);
  const item = (to, label, on, note) => (
    <Link key={to} to={to} onClick={() => setOpen(false)} style={{
      display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px",
      padding: "9px 14px", fontSize: "14px", fontWeight: 800, textDecoration: "none",
      color: on ? "#fff" : BLUE, background: on ? BLUE : "#fff", borderBottom: "1px solid #f0f0f0",
    }}>
      <span>{label}</span>
      {note && <span style={{ fontSize: "11px", fontWeight: 700, color: on ? "rgba(255,255,255,0.8)" : "#8a94a3" }}>{note}</span>}
    </Link>
  );
  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        className={"wdb-pill" + (active ? " on" : "")}
        style={{
          padding: "8px 16px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.05em",
          color: "#fff", background: BLUE, border: "2px solid " + GOLD, borderRadius: "8px", cursor: "pointer", whiteSpace: "nowrap",
        }}
      >
        Round{active ? ": " + ROUND_PAGES[active].label : ""} ▾
      </button>
      <nav aria-label="Rankings by round" className="wdb-menu" style={{
        display: open ? "block" : "none",
        position: "absolute", top: "calc(100% + 6px)", left: "50%", transform: "translateX(-50%)",
        zIndex: 50, width: "210px", background: "#fff", border: "2px solid " + GOLD, borderRadius: "8px",
        boxShadow: "0 6px 16px rgba(0,0,0,0.12)", overflow: "hidden",
      }}>
        <div style={{ padding: "8px 12px", background: BLUE, color: "#fff", fontSize: "12px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em" }}>Round</div>
        <div className="wdb-stripe" style={{ height: "3px", background: GOLD }} />
        {item(yearPath(year, pos), "All Rounds", !active)}
        {ROUND_LINK_ORDER.map((slug) => item(yearPath(year, pos, slug), ROUND_PAGES[slug].label, active === slug,
          slug === "day-2" ? "Rds 2–3" : slug === "day-3" ? "Rds 4–7" : null))}
      </nav>
    </div>
  );
}

const gradeOrder = [
  "Watchlist",
  "Early First Round", "Middle First Round", "Late First Round",
  "Second Round", "Third Round", "Fourth Round",
  "Fifth Round", "Sixth Round", "Seventh Round", "UDFA",
];

const commGradeOrder = [
  "Early First Round", "Middle First Round", "Late First Round",
  "Second Round", "Third Round", "Fourth Round",
  "Fifth Round", "Sixth Round", "Seventh Round", "UDFA",
];

// Mobile sort menu — the same keys the desktop column headers sort by.
const MOBILE_SORTS = [
  { value: "ClassRank:asc", label: "Class Rank (CRK)" },
  { value: "PositionRank:asc", label: "Position Rank (PRK)" },
  { value: "CommunityGrade:asc", label: "Comm Grade" },
  { value: "MyGrade:asc", label: "My Grade" },
  { value: "Player:asc", label: "Name" },
  { value: "Pick:asc", label: "Draft Pick", only: (is2026) => is2026 },
];



function sanitizeUrl(url) {
  if (!url) return "";
  const u = url.trim();
  if (!/^https?:\/\//i.test(u)) return `https://${u}`;
  return u;
}

const toMs = (ts) => (ts && ts.toDate ? ts.toDate().getTime() : typeof ts === "number" ? ts : Date.parse(ts) || 0);

// Only ever called with a video's Date (see VideosSidebar below) — a
// date-only value entered via AdminPanel.js's <input type="date">, which
// JS parses as UTC midnight with no real time-of-day meaning. Bucketing by
// *local* calendar day (the previous version) shifted it a day early for
// anyone west of UTC — "8/22" in Firestore reading as "Yesterday" the
// moment it's actually still 8/22 in UTC but already the evening of 8/21
// locally. UTC getters on both sides keep this consistent with how the
// date was entered and stored, not with whichever timezone happens to be
// reading the page.
function formatRelativeTime(input) {
  if (!input) return "";
  const d = input && input.toDate ? input.toDate() : typeof input === "number" ? new Date(input) : new Date(input);
  if (isNaN(d.getTime())) return "";
  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startOfDate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const diffDays = Math.round((startOfToday - startOfDate) / 86400000);

  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays <= 7) return "This Week";
  if (diffDays <= 30) {
    const weeks = Math.max(1, Math.floor(diffDays / 7));
    return weeks === 1 ? "Last Week" : weeks + " Weeks Ago";
  }
  if (diffDays <= 60) return "Last Month";
  if (diffDays <= 365) {
    const months = Math.max(1, Math.floor(diffDays / 30));
    return months + " Month" + (months > 1 ? "s" : "") + " Ago";
  }
  return "Last Year";
}

// Real <Link>s (not <button>s) — before, these were plain buttons whose
// click handler drove a client-side navigate() once exactly one position
// was selected, so a URL like /community/2027/qb existed but was never
// backed by a real href anywhere on the site: nothing for Google to crawl
// or discover it from. Rendering an actual <a href> here (one per
// position, for the currently-viewed year) fixes that while leaving the
// multi-select toggle click behavior for real users completely unchanged —
// the click handler still preventDefaults and runs the same toggle()
// instead of letting the browser navigate normally.
function PositionFilterBar({ options, selected, setSelected, isMobile, eligibleYear }) {
  // Mobile-only single-select: clicking a position shows just that group
  // (replacing whatever was selected before); clicking the already-active
  // one deselects it and falls back to the whole class. Desktop keeps its
  // original multi-select checkbox-style toggle.
  const toggle = (pos) => setSelected((prev) => {
    if (!isMobile) return prev.includes(pos) ? prev.filter((x) => x !== pos) : [...prev, pos];
    return prev.includes(pos) ? [] : [pos];
  });

  return (
    <div style={{
      display: "flex",
      // Mobile-only: nowrap + horizontal scroll fallback so the (now
      // shorter, K/P-dropped) chip row fits one line; desktop is
      // untouched (wraps, centered, original spacing).
      flexWrap: isMobile ? "nowrap" : "wrap",
      overflowX: isMobile ? "auto" : "visible",
      WebkitOverflowScrolling: "touch",
      gap: isMobile ? "5px" : "8px",
      justifyContent: isMobile ? "flex-start" : "center",
      marginBottom: isMobile ? "8px" : "12px",
    }}>
      {options.map((pos) => {
        const active = selected.includes(pos);
        return (
          <Link
            key={pos}
            to={`/community/${eligibleYear}/${pos.toLowerCase()}`}
            // Plain left-clicks toggle in place; a modified/middle click
            // (open in new tab/window) is left to the browser — before,
            // preventDefault blocked that too.
            onClick={(e) => {
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault(); toggle(pos);
            }}
            aria-pressed={active}
            className={"wdb-pill wdb-sel" + (active ? " on" : "")}
            style={{
              flexShrink: 0,
              padding: isMobile ? "7px 10px" : "8px 18px",
              fontWeight: 900, fontSize: isMobile ? "12px" : "15px",
              textTransform: "uppercase", letterSpacing: "0.05em",
              border: (isMobile ? "2px" : "3px") + " solid " + GOLD, borderRadius: isMobile ? "8px" : "10px", cursor: "pointer",
              background: active ? BLUE : "#fff",
              color: active ? "#fff" : BLUE,
              whiteSpace: "nowrap", transition: "background 0.15s, color 0.15s",
              textDecoration: "none", display: "inline-block",
            }}
          >
            {pos}
          </Link>
        );
      })}
    </div>
  );
}

// The sub-position chips under the position bar, when OL or DB is the one
// position picked: All, then its tabs (utils/subPositions.js — OT / IOL,
// CB / S). A player listed at two shows under each.
function SubPositionBar({ position, selected, setSelected, isMobile }) {
  const tabs = SUB_TABS[position];
  if (!tabs) return null;
  return (
    <div role="tablist" aria-label={position + " positions"} style={{
      display: "flex", gap: isMobile ? "5px" : "6px", justifyContent: isMobile ? "flex-start" : "center", marginBottom: isMobile ? "8px" : "12px", flexWrap: "wrap",
    }}>
      {[["", "All " + position], ...tabs.map(([k]) => [k, k])].map(([k, text]) => {
        const active = selected === k;
        return (
          <button key={k || "all"} role="tab" aria-selected={active} onClick={() => setSelected(k)} className={"wdb-pill wdb-sel" + (active ? " on" : "")} style={{
            padding: isMobile ? "5px 10px" : "5px 14px", fontWeight: 900, fontSize: isMobile ? "11px" : "13px", textTransform: "uppercase", letterSpacing: "0.05em",
            border: "2px solid " + GOLD, borderRadius: "999px", cursor: "pointer", fontFamily: "inherit",
            background: active ? GOLD : "#fff", color: active ? "#fff" : BLUE, whiteSpace: "nowrap",
          }}>{text}</button>
        );
      })}
    </div>
  );
}


// ── Mobile-only "Draft Year" dropdown — the desktop header instead shows the
// full row of big year pills + the separate Archive dropdown; on mobile that
// row eats too much vertical space and wraps awkwardly, so this collapses
// all four years (2027/2028/2029 + the 2026 archive) into one compact
// button. Defaults to showing "2027" (the bare /community route) and
// navigates on selection, same as ArchiveDropdown above. ──
function YearDropdown({ eligibleYear, onSelect }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const visibleYears = useVisibleProspectYears();
  const years = [...ACTIVE_YEARS.filter((y) => visibleYears.includes(y) || y === eligibleYear), ...ARCHIVE_YEARS];

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const label = ARCHIVE_YEARS.includes(eligibleYear) ? (eligibleYear + " Archive") : eligibleYear;

  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="wdb-pill"
        style={{
          padding: "8px 16px", fontWeight: 900, fontSize: "13px",
          textTransform: "uppercase", letterSpacing: "0.05em",
          color: "#fff", background: BLUE, border: "2px solid " + GOLD,
          borderRadius: "8px", cursor: "pointer", whiteSpace: "nowrap",
        }}
      >
        Year: {label} ▾
      </button>

      {open && (
        <div className="wdb-menu" style={{
          position: "absolute", top: "calc(100% + 8px)", left: "50%",
          transform: "translateX(-50%)",
          zIndex: 50, minWidth: "200px",
          background: "#fff", border: "2px solid " + GOLD, borderRadius: "10px",
          boxShadow: "0 6px 20px rgba(0,0,0,0.14)", overflow: "hidden",
        }}>
          <div style={{ background: BLUE, padding: "8px 14px", fontSize: "11px", fontWeight: 900, color: GOLD, textTransform: "uppercase", letterSpacing: "0.1em" }}>
            Draft Year
          </div>
          <div className="wdb-stripe" style={{ height: "3px", background: GOLD }} />
          {years.map((yr) => {
            const isArchiveYr = ARCHIVE_YEARS.includes(yr);
            const active = eligibleYear === yr;
            return (
              <div
                key={yr}
                onClick={() => { onSelect(yr); setOpen(false); }}
                style={{
                  padding: "11px 16px", cursor: "pointer", fontWeight: 900,
                  fontSize: "15px", color: active ? "#fff" : BLUE,
                  background: active ? BLUE : "#fff",
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  borderBottom: "1px solid #f0f0f0",
                }}
                onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = "#f0f5ff"; }}
                onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = "#fff"; }}
              >
                <span>{isArchiveYr ? (yr + " Archive") : yr}</span>
                {active && <span style={{ color: GOLD }}>✓</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BoardDropdown({ dropdownRef, open, setOpen, isMobile, onNavigate, onMyBoards }) {
  return (
    <div ref={dropdownRef} style={{ position: "relative", display: "inline-block", flexShrink: 0 }}>
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="wdb-pill"
        style={{
          padding: isMobile ? "8px 14px" : "8px 16px",
          fontWeight: 900, fontSize: isMobile ? "12px" : "13px",
          textTransform: "uppercase", letterSpacing: "0.05em",
          border: "2px solid " + GOLD, borderRadius: "8px", cursor: "pointer",
          background: "#fff", color: BLUE, whiteSpace: "nowrap",
        }}
      >
        My Board ▾
      </button>

      {open && (
        <div className="wdb-menu" style={{
          position: "absolute", top: "calc(100% + 6px)", left: 0,
          zIndex: 50, minWidth: "180px",
          background: "#fff", border: "2px solid " + GOLD, borderRadius: "8px",
          boxShadow: "0 6px 16px rgba(0,0,0,0.12)", overflow: "hidden",
        }}>
          <div style={{ background: BLUE, padding: "8px 12px", fontSize: "12px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            My Board
          </div>
          <div className="wdb-stripe" style={{ height: "3px", background: GOLD }} />
          <div
            onClick={() => { setOpen(false); onMyBoards(); }}
            style={{
              padding: "11px 14px", cursor: "pointer", fontWeight: 800,
              fontSize: "14px", color: BLUE, background: "#fff",
              display: "flex", alignItems: "center", gap: "8px",
              borderBottom: "1px solid #eee",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#f0f5ff"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
          >
            My Boards
          </div>
          <div
            onClick={() => { setOpen(false); onNavigate(); }}
            style={{
              padding: "11px 14px", cursor: "pointer", fontWeight: 800,
              fontSize: "14px", color: BLUE, background: "#fff",
              display: "flex", alignItems: "center", gap: "8px",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#f0f5ff"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
          >
            Open Whiteboard
          </div>
        </div>
      )}
    </div>
  );
}

// `to` makes the header title itself a link, underlined like the player
// page's clickable sidebar headers (e.g. Videos -> /tv).
function SidebarCard({ title, to, color1, color2, children }) {
  return (
    <div className="rounded-lg overflow-hidden wdb-side" style={{ border: "2px solid " + color1 }}>
      <div className="wdb-sidehead" style={{ backgroundColor: color1, padding: "12px 14px", textAlign: "center" }}>
        <div className="font-black uppercase" style={{ color: "#fff", fontSize: "20px", letterSpacing: "0.08em", textAlign: "center" }}>
          {to ? (
            <Link to={to} className="wdb-sidehead-link" style={{ color: "#fff", textDecoration: "underline", textUnderlineOffset: "4px", textDecorationThickness: "2px", textDecorationColor: "rgba(255,255,255,0.55)" }}>
              {title}
            </Link>
          ) : title}
        </div>
      </div>
      <div className="wdb-stripe" style={{ height: "4px", backgroundColor: color2 }} />
      <div style={{ background: "#fff" }}>{children}</div>
    </div>
  );
}

// Sub-position URLs (/community/2027/ot) aren't pages of their own — the
// board has one OL / DL / DB page with sub-tab filters — so they redirect.
const PARENT_POSITION = { OT: "OL", OG: "OL", G: "OL", C: "OL", IOL: "OL", DT: "DL", DE: "DL", CB: "DB", S: "DB" };

export default function CommunityBoard() {
  const { year, position, round } = useParams();
  const parent = position && PARENT_POSITION[position.toUpperCase()];
  if (parent) return <Navigate to={"/community/" + (year || "2027") + "/" + parent.toLowerCase() + (round ? "/" + round : "")} replace />;
  return <CommunityBoardPage />;
}

function CommunityBoardPage() {
  // PC: the left column is an ad (user, 2026-12-23), like the home page — a
  // sticky 300×600 slot on the page from the first render; hidden for an
  // ad-free member, whose board takes the room.
  const ads = useAdsState();
  const adCol = homageRetired() && (ads.live || ads.mount || ads.preview);
  const adColHidden = adCol && ads.hold && !ads.preview;
  const adColShown = adCol && !adColHidden;
  const { user, profile, login } = useAuth();
  const navigate = useNavigate();
  const { year, position, round } = useParams();

  const eligibleYear = year || "2027";
  // The current class's board plays one of its own prospects' videos, rotating
  // among the newest (utils/video/classVideos.js — user, 2026-12-27); other
  // classes keep the site's newest Mediavine video (boardVideo).
  const classBoardVideo = useClassVideo(eligibleYear);
  // Year tabs: a new class appears once it has players (or when it's the one open).
  const visibleYears = useVisibleProspectYears();
  const yearTabs = ACTIVE_YEARS.filter((y) => visibleYears.includes(y) || y === eligibleYear);

  // ── yearPath is needed for the URL/canonical below, so it's defined up
  // here rather than further down with the rest of the nav helpers. ──
  const yearPath = (yr, pos, rnd) => {
    if (pos) return "/community/" + yr + "/" + pos.toLowerCase() + (rnd ? "/" + rnd : "");
    return yr === "2027" ? "/community" : "/community/" + yr;
  };

  // ── SEO tags — computed from URL params alone (no fetched data), so they
  // can render on every pass, including the loading spinner. This is what
  // lets Prerender.io capture a valid <title>/description/canonical even if
  // it snapshots before the player list has loaded. positionParam stays the
  // raw (possibly comma-joined — see NFLTeamPage.jsx's "+" links, e.g.
  // /community/2027/dl,edge) URL segment for anything that just echoes it
  // back into a URL; positionParams is the parsed array for anything that
  // needs to reason about each position individually. ──
  const positionParam = position ? position.toUpperCase() : null;
  const positionParams = positionParam ? positionParam.split(",").map((p) => p.trim()).filter(Boolean) : [];
  const positionLabel = positionParams.length > 0
    ? positionParams.map((p) => POSITION_LABELS[p] || p).join(" / ")
    : null;

  // A round page (/community/2028/rb/first-round): only for ROUND_YEARS ×
  // ROUND_POSITIONS — any other round segment is ignored (and the canonical
  // points at the plain position page).
  const roundSlug = round && positionParams.length === 1 && hasRoundPages(eligibleYear, positionParams[0]) && ROUND_PAGES[round] ? round : null;
  const roundPage = roundSlug ? ROUND_PAGES[roundSlug] : null;

  // Titles, headings and descriptions in the words people search (user,
  // 2026-12-21 SEO pass, Ahrefs): "{year} nfl draft prospects", "{year}
  // draft class", "{year} qb draft class", "top qb prospects {year}" —
  // not "community board" (0 searches) or "quarterback rankings".
  // posAbbr: the URL's positions as written ("QB", "DL/EDGE").
  const posAbbr = positionParams.join("/");
  // A round's name as an adjective: "First-Round", "Day 2", "Third-Round".
  const roundAdj = roundPage ? (roundSlug.endsWith("-round") ? roundPage.label.replace(" Round", "-Round") : roundPage.label) : "";
  const roundSpan = roundSlug === "day-2" ? " (rounds 2–3)" : roundSlug === "day-3" ? " (rounds 4–7)" : "";
  const pageTitle = roundPage
    ? eligibleYear + " " + roundAdj + " " + posAbbr + " Prospects: " + positionLabel + " Draft Rankings | We-Draft.com"
    : positionLabel
    ? eligibleYear + " " + posAbbr + " Draft Class: Top " + positionLabel + " Prospects Ranked | We-Draft.com"
    : eligibleYear + " NFL Draft Prospects: Consensus Big Board & Class Rankings | We-Draft.com";
  const pageDescription = roundPage
    ? "The " + eligibleYear + " " + posAbbr + " prospects with a " + roundAdj.toLowerCase() + roundSpan + " community grade, ranked: strengths, weaknesses and NFL fits for every " + positionLabel.toLowerCase() + " prospect, voted on by the community."
    : positionLabel
    ? "The " + eligibleYear + " " + posAbbr + " draft class ranked: the top " + positionLabel.toLowerCase() + " prospects with community grades, strengths, weaknesses and NFL fits, voted on by the community."
    : "The top " + eligibleYear + " NFL Draft prospects, ranked: the full " + eligibleYear + " draft class big board with community grades, strengths, weaknesses and NFL fits, voted on by the community.";
  // The page's heading, as lead + gold accent (desktop hero and the phone
  // board's BoardHero), and the line under it.
  const headLead = roundPage ? eligibleYear + " " + roundAdj + " " + posAbbr : positionLabel ? eligibleYear + " " + posAbbr : eligibleYear + " NFL Draft";
  const headAccent = roundPage ? "Prospects" : positionLabel ? "Draft Class" : "Prospects";
  const headSub = roundPage
    ? "Top " + eligibleYear + " " + positionLabel + " Prospects" + roundSpan.replace(" (", " · ").replace(")", "") + " · Ranked by Community Grades"
    : positionLabel
    ? "Top " + eligibleYear + " " + positionLabel + " Prospects · Ranked by Community Grades"
    : eligibleYear + " Draft Class Big Board · Ranked by Community Grades";
  const pageUrl = "https://we-draft.com" + yearPath(eligibleYear, positionParam, roundSlug);

  const SeoTags = (
    <Helmet>
      <title>{pageTitle}</title>
      <meta name="description" content={pageDescription} />
      <link rel="canonical" href={pageUrl} />
      <meta property="og:type" content="website" />
      <meta property="og:title" content={pageTitle} />
      <meta property="og:description" content={pageDescription} />
      <meta property="og:url" content={pageUrl} />
      <meta property="og:site_name" content="We-Draft.com" />
      <meta name="twitter:card" content="summary" />
      <meta name="twitter:title" content={pageTitle} />
      <meta name="twitter:description" content={pageDescription} />
    </Helmet>
  );

  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [seoDataReady, setSeoDataReady] = useState(false);
  // Separate from `loading` (which clears after phase 1 of the fetch below)
  // so the board keeps showing the spinner until community grades are in,
  // instead of flashing an alphabetical board that then re-sorts. Kept off
  // `loading` so the mobile stuck-page watchdog's 3s reload timer doesn't
  // fire while the slower grade hydration is still running.
  const [gradesReady, setGradesReady] = useState(false);
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  // The phone-first board (components/board/BoardMobile.jsx), opt-in with
  // ?mobile=new (utils/mobileV2.js). sheet: "" | "sort" | "filters".
  const [mobileV2] = useState(() => typeof window !== "undefined" && readMobileV2());
  const [sheet, setSheet] = useState("");
  const [boardDropdownOpen, setBoardDropdownOpen] = useState(false);
  const boardDropdownRef = useRef(null);

  const [draftMap, setDraftMap] = useState({});
  const [nflTeams, setNflTeams] = useState({});

  const [sidebarNews, setSidebarNews] = useState([]);
  const [sidebarVideos, setSidebarVideos] = useState([]);
  // The video player at the top of the right column (user, 2026-12-26): the
  // newest video uploaded to Mediavine (a MediavineId), else the newest one.
  const [boardVideo, setBoardVideo] = useState(null);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  // ── Same mobile stuck-page reload as PlayerProfile.js/TeamPage.js/etc —
  // a backgrounded tab can leave this page's fetch hanging indefinitely,
  // so force a real reload after 3s (or on tab refocus) rather than let it
  // spin forever. Keyed on year+position so switching boards resets it. ──
  useMobileStuckPageWatchdog(loading, `community_${eligibleYear}_${positionParam || "all"}`, { enabled: isMobile });

  // ── Tells Prerender.io's headless browser when this page's data has
  // actually finished loading, instead of letting it guess via a fixed
  // timeout or the browser's `load` event. Same pattern as PlayerProfile.js
  // and TeamPage.js. ──
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.prerenderReady = false;
    const safetyTimer = setTimeout(() => { window.prerenderReady = true; }, 8000);
    return () => clearTimeout(safetyTimer);
  }, [eligibleYear, position]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (seoDataReady) window.prerenderReady = true;
  }, [seoDataReady]);

  useEffect(() => {
    const handler = (e) => {
      if (boardDropdownRef.current && !boardDropdownRef.current.contains(e.target)) {
        setBoardDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const [boardMap, setBoardMap] = useState(new Map());
  const [addingId, setAddingId] = useState(null);

  // null = this page's default sort (see defaultSortKey below), so the
  // default always follows the current page instead of a stale choice.
  const [sortKey, setSortKey] = useState(null);
  const [sortOrder, setSortOrder] = useState("asc");
  const [filtersOpen, setFiltersOpen] = useState(false); // mobile filter panel
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSchools, setSelectedSchools] = useState([]);
  // Seeded from the URL, so a first render at /community/2027/qb already
  // agrees with it — starting empty, the URL-sync effect below read that as
  // "no position" and navigated straight back to /community.
  const [selectedPositions, setSelectedPositions] = useState(() => positionParams);
  // The sub-position tab (SubPositionBar) — only while OL or DB is the one position picked.
  const [selectedSub, setSelectedSub] = useState("");
  const subPosition = selectedPositions.length === 1 && SUB_TABS[selectedPositions[0]] ? selectedPositions[0] : null;
  useEffect(() => { setSelectedSub(""); }, [subPosition]);
  // Seeded from a round page's grades (/community/2028/rb/first-round).
  const [selectedCommGrades, setSelectedCommGrades] = useState(() => (roundPage ? roundPage.grades : []));
  const [selectedMyGrades, setSelectedMyGrades] = useState([]);
  const [showAvailableOnly, setShowAvailableOnly] = useState(false);
  // "View All" — non-live (admin-hidden) players are excluded by default;
  // this reveals them for the current view. Small/off-by-default on
  // purpose, since Live:false is a deliberate admin choice most visitors
  // shouldn't need to think about.
  const [showInactive, setShowInactive] = useState(false);

  const prevYearRef = useRef(eligibleYear);
  useEffect(() => {
    if (prevYearRef.current !== eligibleYear) {
      prevYearRef.current = eligibleYear;
      setSearchQuery("");
      setSelectedPositions([]);
      setSelectedSchools([]);
      setSelectedCommGrades([]);
      setSelectedMyGrades([]);
      setShowAvailableOnly(false);
      setShowInactive(false);
    }
  }, [eligibleYear]);

  // Moving between round pages (the Round dropdown) sets the Comm Grade
  // filter to that round; leaving one for a plain page clears it. Changing
  // the filter by hand doesn't touch the URL.
  const prevRoundRef = useRef(roundSlug);
  useEffect(() => {
    if (prevRoundRef.current === roundSlug) return;
    prevRoundRef.current = roundSlug;
    setSelectedCommGrades(roundSlug ? ROUND_PAGES[roundSlug].grades : []);
  }, [roundSlug]);

  // ── Context-aware default sort. A single-position page
  // (/community/2027/wr) ranks by position rank; a class page
  // (/community, /community/2028) — and a multi-position deep link like
  // /community/2027/dl,edge, where DL1 and EDGE1 can't be ordered against
  // each other — ranks by class rank. Any change of page (year or
  // position, including the position chips, which change the URL) drops a
  // manual column sort back to that page's default. ──
  const defaultSortKey = positionParams.length === 1 ? "PositionRank" : "ClassRank";
  const effectiveSortKey = sortKey || defaultSortKey;
  useEffect(() => {
    setSortKey(null);
    setSortOrder("asc");
  }, [eligibleYear, position]);

  const programmaticNavRef = useRef(false);

  useEffect(() => {
    if (programmaticNavRef.current) {
      programmaticNavRef.current = false;
      return;
    }
    // posList is normally 0 or 1 positions (the position bar is single-
    // select — see PositionFilterBar's own toggle), but a deep link can
    // land here with more than one (comma-joined, e.g. NFLTeamPage.jsx's
    // "+" button linking a Defensive Line group to /community/2027/dl,edge)
    // — those just seed selectedPositions with every position listed.
    const posList = position ? position.toUpperCase().split(",").map((p) => p.trim()).filter(Boolean) : [];
    setSelectedPositions((prev) => {
      const same = prev.length === posList.length && posList.every((p) => prev.includes(p));
      return same ? prev : posList;
    });
  }, [position]);

  useEffect(() => {
    // Sorted so a 2+-position deep link's URL round-trips as the same
    // string regardless of selection order, instead of this effect
    // reading it as "changed" and re-navigating in a loop.
    const currentPos = position ? position.toUpperCase().split(",").sort().join(",") : null;
    const desiredPos = selectedPositions.length > 0 ? [...selectedPositions].sort().join(",") : null;
    if (desiredPos === currentPos) return;
    programmaticNavRef.current = true;
    navigate(yearPath(eligibleYear, desiredPos), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPositions, eligibleYear]);

  useEffect(() => {
    const fetch = async () => {
      try {
        const snap = await getDocs(collection(db, "nfl"));
        const map = {};
        snap.docs.forEach((d) => { map[d.id] = d.data(); });
        setNflTeams(map);
      } catch (e) { console.error(e); }
    };
    fetch();
  }, []);

  useEffect(() => {
    const fetch = async () => {
      try {
        const snap = await getDocs(collection(db, "draftOrder"));
        const map = {};
        snap.docs.forEach((d) => {
          const data = d.data();
          if (data.Selection) map[data.Selection] = { team: data.Team, round: data.Round, pick: data.Pick };
        });
        setDraftMap(map);
      } catch (e) { console.error(e); }
    };
    fetch();
  }, []);

  useEffect(() => {
    const fetchNews = async () => {
      try {
        const newsSnap = await getDocs(query(collection(db, "news"), where("active", "==", true)));
        const newsItems = newsSnap.docs.map((d) => ({ id: d.id, type: "news", ...d.data() }));

        let articleItems = [];
        try {
          const articleSnap = await getDocs(query(collection(db, "articles"), where("status", "==", "published")));
          // Site updates (utils/siteUpdates.js) stay out of this list.
          articleItems = articleSnap.docs.map((d) => ({ id: d.id, type: "article", ...d.data() })).filter((a) => !isSiteUpdate(a));
        } catch (articleErr) {
          console.warn("Articles index missing, skipping:", articleErr);
        }

        const combined = [...articleItems, ...newsItems].sort(function (a, b) {
          return toMs(b.publishedAt) - toMs(a.publishedAt);
        });
        setSidebarNews(combined.slice(0, SIDEBAR_NEWS_LIMIT));
      } catch (e) {
        setSidebarNews([]);
      }
    };
    fetchNews();
  }, []);

  useEffect(() => {
    const fetchVideos = async () => {
      try {
        const snap = await getDocs(collection(db, "videos"));
        const vids = snap.docs
          .map(function (d) {
            const data = d.data();
            const items = Array.isArray(data.items) ? data.items : [];
            const first = items.length > 0 ? items[0] : null;
            return {
              id: d.id,
              video: data.Video || "",
              date: data.Date || null,
              // A Short (AdminPanel.js's "Format" checkbox) is a 30s-1min
              // vertical clip meant for a player page's own Watch button,
              // not a long-form breakdown — excluded here same as
              // PlayerProfile.js's own Videos sidebar.
              short: data.Short === true,
              title: data.GenTitle || (first && first.title) || "",
              thumb: data.GenThumb || (first && first.thumb) || "",
              tags: Array.isArray(data.Tags) ? data.Tags : [],
              mediavineId: data.MediavineId || "",
              publishAt: data.PublishAt || null,
            };
          })
          // Recruiting-tagged videos don't belong on the (draft-class-
          // focused) Community Board sidebar — an untagged video (nothing
          // set yet in AdminPanel.js's Videos tab) is never excluded here,
          // only an explicit Recruiting tag is.
          .filter(function (v) { return !!v.video && !v.short && !v.tags.includes("Recruiting"); })
          .sort(function (a, b) { return toMs(b.date) - toMs(a.date); });
        const out = vids.filter(function (v) { return !v.publishAt || toMs(v.publishAt) <= Date.now(); });
        const playing = out.find(function (v) { return v.mediavineId; }) || out[0] || null;
        setBoardVideo(playing);
        // The one in the player isn't listed again under it.
        // (Live when it's a Mediavine video; ?video=test plays any.)
        const skip = playing && (playing.mediavineId || videoTestOn()) ? playing.id : null;
        setSidebarVideos(vids.filter(function (v) { return v.id !== skip; }).slice(0, SIDEBAR_VIDEO_LIMIT));
      } catch (e) {
        setSidebarVideos([]);
      }
    };
    fetchVideos();
  }, []);

  const [playerCache, setPlayerCache] = useState({});

  // ── Two-phase fetch: (1) grab the base player list — names, schools,
  // positions, physicals — in a single query and render it immediately, so
  // `loading` clears and prerenderReady can fire on real, crawlable content
  // without waiting on anything else. (2) hydrate CommunityGrade in the
  // background via the per-player evaluations subcollection reads, which
  // are the slow part (N extra round-trips) but aren't needed for SEO or
  // for the page to be usable — they just fill in badges a beat later. ──
  useEffect(() => {
    setSeoDataReady(false);

    if (playerCache[eligibleYear]) {
      setPlayers(playerCache[eligibleYear]);
      setLoading(false);
      setGradesReady(true);
      setSeoDataReady(true);
      return;
    }

    const isActiveYear = ACTIVE_YEARS.includes(eligibleYear);
    const isArchiveYear = ARCHIVE_YEARS.includes(eligibleYear);
    if (!isActiveYear && !isArchiveYear) {
      // No matching year — nothing to fetch, but loading must still clear
      // or this route hangs on the spinner forever.
      setLoading(false);
      setGradesReady(true);
      setSeoDataReady(true);
      return;
    }

    let cancelled = false;

    const fetchPlayers = async () => {
      setLoading(true);
      setGradesReady(false);
      try {
        // Non-live (Live === false, admin-hidden) players are no longer
        // dropped here — they're kept in `players` and filtered out later,
        // client-side, by the `showInactive` toggle below (see "View All").
        // The query itself was never scoped by Live anyway (there's no
        // where("Live", ...) clause), so keeping them costs nothing extra.
        const snap = await getDocs(query(collection(db, "players"), where("Eligible", "==", eligibleYear)));
        const basePlayers = snap.docs
          .map((docSnap) => {
            const p = { id: docSnap.id, ...docSnap.data() };
            const fortyKey = Object.keys(p).find((k) => k.replace(/\s/g, "") === "40Yard");
            if (fortyKey) p["40 Yard"] = p[fortyKey];
            if (p.Height) p.HeightInches = parseHeight(p.Height);
            p.CommunityGrade = "-"; // placeholder — hydrated below
            return p;
          });

        if (cancelled) return;

        // Phase 1 done — clears `loading` (for the stuck-page watchdog), but
        // the spinner stays up via gradesReady, and prerenderReady waits for
        // phase 2 too so Prerender.io snapshots the sorted board, not the
        // spinner.
        setPlayers(basePlayers);
        setLoading(false);

        // Phase 2 — community grades: one snapshot read for the whole class
        // (utils/communityGrades.js), not one evaluations query per player.
        // Alongside it, the class/position rank chips: the same weekly
        // class_{year}_{pos} snapshot docs PlayerProfile.js's Class Rank box
        // reads (one per position in the class, cached for the session), so
        // the board and each profile show identical ranks. A missing doc or
        // player just means no chip for them.
        const classPositions = [...new Set(basePlayers.map((p) => p.Position).filter(Boolean))];
        const [avgs, rankDocs] = await Promise.all([
          averageGradesFor(basePlayers.map((p) => p.id)),
          Promise.all(classPositions.map((pos) => getSiteSnapshot(`class_${eligibleYear}_${pos}`))),
        ]);
        const ranks = Object.assign({}, ...rankDocs.map(classSnapshotRanks));
        // School logos for the desktop rows: the same snapshot rows carry
        // each school's logo (lg); only schools missing from them get a
        // batched schools lookup (same "in" chunks PlayerProfile.js uses).
        const logoBySchool = {};
        rankDocs.forEach((d) => (d?.rows || []).forEach((r) => { if (r.s && r.lg) logoBySchool[r.s] = r.lg; }));
        const missingSchools = [...new Set(basePlayers.map((p) => p.School).filter((s) => s && !(s in logoBySchool)))];
        try {
          const chunks = [];
          for (let i = 0; i < missingSchools.length; i += 10) chunks.push(missingSchools.slice(i, i + 10));
          const snaps = await Promise.all(chunks.map((c) => getDocs(query(collection(db, "schools"), where("School", "in", c)))));
          snaps.forEach((s) => s.docs.forEach((d) => { const sd = d.data(); if (sd.School) logoBySchool[sd.School] = sd.Logo1 || ""; }));
        } catch (e) { console.error("Board school logo fetch error:", e); }
        const withGrades = basePlayers.map((p) => {
          p.CommunityGrade = gradeLabel(avgs[p.id]) || "-";
          p.ClassRank = ranks[p.id]?.classRank ?? null;
          p.PositionRank = ranks[p.id]?.positionRank ?? null;
          p.SchoolLogo = logoBySchool[p.School] || "";
          return p;
        });

        if (cancelled) return;
        setPlayers(withGrades);
        setPlayerCache((prev) => ({ ...prev, [eligibleYear]: withGrades }));
        setGradesReady(true);
        setSeoDataReady(true);
      } catch (err) {
        console.error("Error fetching players:", err);
        if (!cancelled) {
          setLoading(false);
          setGradesReady(true);
          setSeoDataReady(true);
        }
      }
    };
    fetchPlayers();

    return () => { cancelled = true; };
  }, [eligibleYear]);

  useEffect(() => {
    const fetchBoard = async () => {
      if (!user || !user.uid) { setBoardMap(new Map()); return; }
      try {
        const snap = await getDocs(collection(db, "users", user.uid, "evaluations"));
        const m = new Map();
        snap.docs.forEach((d) => m.set(d.id, d.data().grade || "Watchlist"));
        setBoardMap(m);
      } catch (err) { console.error("Error fetching board:", err); }
    };
    fetchBoard();
  }, [user]);

  const handleAddToBoard = async (p) => {
    if (!user) { login(); return; }
    if (boardMap.has(p.id)) return;
    setAddingId(p.id);
    try {
      // An archived eval (archive → fresh start) keeps the original date.
      const archived = await getDoc(doc(db, "users", user.uid, "archivedEvaluations", p.id)).catch(() => null);
      const a = archived?.exists() ? archived.data() : null;
      const evalData = {
        uid: user.uid,
        playerId: p.id,
        playerName: (p.First || "") + " " + (p.Last || ""),
        grade: "Watchlist", strengths: [], weaknesses: [],
        nflFit: "", evaluation: "", visibility: "private",
        // Only ever a first add (boardMap guard above), so this is the
        // user's first touch on the player — unless an archive says earlier.
        firstEvaluatedAt: a?.firstEvaluatedAt || a?.updatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, "players", p.id, "evaluations", user.uid), canonicalEvalData(evalData));
      await setDoc(doc(db, "users", user.uid, "evaluations", p.id), evalData);
      setBoardMap((prev) => new Map([...prev, [p.id, "Watchlist"]]));
    } catch (err) {
      console.error("Error adding to board:", err);
      alert("Failed to add player. Try again.");
    } finally {
      setAddingId(null);
    }
  };

  const handleSort = (key) => {
    if (effectiveSortKey === key) { setSortKey(key); setSortOrder(sortOrder === "asc" ? "desc" : "asc"); }
    else { setSortKey(key); setSortOrder("asc"); }
  };

  const resetFilters = () => {
    setSelectedSchools([]); setSelectedPositions([]); setSelectedSub("");
    setSelectedCommGrades([]); setSelectedMyGrades([]);
    setSearchQuery(""); setShowAvailableOnly(false); setShowInactive(false);
    setSortKey(null); setSortOrder("asc");
  };

  const is2026 = eligibleYear === "2026";
  // Rank columns only when this board has ranks at all (an archive year
  // with no class snapshot has none — no point reserving empty slots).
  const showRanks = players.some((p) => p.ClassRank || p.PositionRank);
  const activeFilterCount = selectedSchools.length + selectedMyGrades.length + selectedCommGrades.length + (showAvailableOnly ? 1 : 0);
  // A newer class with no players yet (2030 until the 2027 recruits are
  // promoted): a coming-soon card instead of an empty board.
  const is2029Empty = ["2029", "2030"].includes(eligibleYear) && !loading && players.length === 0;

  // Every filter except the live/inactive one, applied first — this is what
  // "View All" needs to count against (how many *additional* players, given
  // whatever else is currently filtered, are only hidden because they're
  // non-live), not the raw unfiltered player count.
  const visibleFilteredPlayers = players
    .filter((p) => !searchQuery.trim() ? true : ((p.First || "") + " " + (p.Last || "")).toLowerCase().includes(searchQuery.trim().toLowerCase()))
    .filter((p) => selectedPositions.length === 0 ? true : selectedPositions.includes(p.Position))
    .filter((p) => !subPosition || !selectedSub || inSubTab(p, subPosition, selectedSub))
    .filter((p) => selectedSchools.length === 0 ? true : selectedSchools.includes(p.School))
    .filter((p) => selectedCommGrades.length === 0 ? true : selectedCommGrades.includes(p.CommunityGrade))
    .filter((p) => {
      if (selectedMyGrades.length === 0) return true;
      const myGrade = boardMap.get(p.id);
      return myGrade ? selectedMyGrades.includes(myGrade) : false;
    })
    .filter((p) => showAvailableOnly ? !draftMap[p.Slug] : true);

  const inactiveHiddenCount = visibleFilteredPlayers.filter((p) => p.Live === false).length;
  const filteredPlayers = visibleFilteredPlayers.filter((p) => showInactive ? true : p.Live !== false);

  // Ties (and unranked players, which always go last): community grade,
  // then name — a fixed order, so equal ranks never shuffle between renders.
  const byGradeThenName = (a, b) => {
    const g = compareRanks(gradeScale[a.CommunityGrade], gradeScale[b.CommunityGrade]);
    if (g !== 0) return g;
    return (a.Last || "").localeCompare(b.Last || "") || (a.First || "").localeCompare(b.First || "");
  };
  const sortKeyNow = effectiveSortKey;
  const sortedPlayers = [...filteredPlayers].sort((a, b) => {
    if (sortKeyNow === "ClassRank" || sortKeyNow === "PositionRank") {
      const field = sortKeyNow;
      const r = compareRanks(a[field], b[field], sortOrder);
      if (r !== 0) return r;
      // Position rank restarts per position on a multi-position view —
      // class rank orders equal position ranks before the grade fallback.
      const c = field === "PositionRank" ? compareRanks(a.ClassRank, b.ClassRank, sortOrder) : 0;
      return c !== 0 ? c : byGradeThenName(a, b);
    }
    const sortKey = sortKeyNow;
    if (sortKey === "CommunityGrade") {
      const aV = gradeScale[a.CommunityGrade];
      const bV = gradeScale[b.CommunityGrade];
      if (aV && bV) return sortOrder === "asc" ? aV - bV : bV - aV;
      if (aV && !bV) return sortOrder === "asc" ? -1 : 1;
      if (!aV && bV) return sortOrder === "asc" ? 1 : -1;
      return (a.Last || "").localeCompare(b.Last || "");
    }
    if (sortKey === "MyGrade") {
      const myGradeOrder = {
        "Early First Round": 1, "Middle First Round": 2, "Late First Round": 3,
        "Second Round": 4, "Third Round": 5, "Fourth Round": 6,
        "Fifth Round": 7, "Sixth Round": 8, "Seventh Round": 9,
        "UDFA": 10, "Watchlist": 11,
      };
      const aG = boardMap.get(a.id), bG = boardMap.get(b.id);
      const aV = aG !== undefined ? (myGradeOrder[aG] || 99) : 999;
      const bV = bG !== undefined ? (myGradeOrder[bG] || 99) : 999;
      return sortOrder === "asc" ? aV - bV : bV - aV;
    }
    if (sortKey === "Pick") {
      const aD = draftMap[a.Slug], bD = draftMap[b.Slug];
      return sortOrder === "asc" ? ((aD && aD.pick) || 9999) - ((bD && bD.pick) || 9999) : ((bD && bD.pick) || 9999) - ((aD && aD.pick) || 9999);
    }
    if (sortKey === "Player") {
      const cmp = (a.Last || "").localeCompare(b.Last || "");
      if (cmp !== 0) return sortOrder === "asc" ? cmp : -cmp;
      return sortOrder === "asc" ? (a.First || "").localeCompare(b.First || "") : (b.First || "").localeCompare(a.First || "");
    }
    if (sortKey === "Height") {
      const aV = a.HeightInches, bV = b.HeightInches;
      const aH = !isNaN(aV), bH = !isNaN(bV);
      if (aH && bH) return sortOrder === "asc" ? aV - bV : bV - aV;
      if (aH) return -1; if (bH) return 1; return 0;
    }
    if (sortKey === "Weight") {
      const aV = parseFloat(a.Weight), bV = parseFloat(b.Weight);
      const aH = !isNaN(aV), bH = !isNaN(bV);
      if (aH && bH) return sortOrder === "asc" ? aV - bV : bV - aV;
      if (aH) return -1; if (bH) return 1; return 0;
    }
    const aV = (a[sortKey] || "").toString().toLowerCase();
    const bV = (b[sortKey] || "").toString().toLowerCase();
    if (aV < bV) return sortOrder === "asc" ? -1 : 1;
    if (aV > bV) return sortOrder === "asc" ? 1 : -1;
    return 0;
  });

  const POSITION_ORDER = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB"];
  const allPositions = [...new Set(players.map((p) => p.Position).filter(Boolean))].sort(
    (a, b) => {
      const ai = POSITION_ORDER.indexOf(a);
      const bi = POSITION_ORDER.indexOf(b);
      if (ai === -1 && bi === -1) return a.localeCompare(b);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    }
  );
  // Mobile-only: Kicker/Punter dropped so the chip row fits one line on a
  // narrow screen. Desktop keeps the full allPositions list unchanged.
  const mobilePositions = allPositions.filter((pos) => pos !== "K" && pos !== "P");
  // Stats button (left of School): the selected position(s)' national stat
  // table on the CFB page (/cfb/stats/:group, components/CfbLeaders.js),
  // filtered to this class. Only when every selected position maps to the
  // same table, and only for classes still in college (2027+).
  const statsGroup = (() => {
    const groups = new Set(selectedPositions.map((pos) => STATS_GROUP[pos]));
    if (groups.size !== 1 || groups.has(undefined) || Number(eligibleYear) < 2027) return null;
    return [...groups][0];
  })();
  const statsButton = statsGroup && (
    <Link to={`/cfb/stats/${statsGroup}?class=${eligibleYear}`} className="wdb-pill" style={{
      padding: "8px 16px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.05em",
      color: "#fff", background: BLUE, border: "2px solid " + GOLD, borderRadius: "8px", whiteSpace: "nowrap",
      textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box",
    }}>
      📊 Stats
    </Link>
  );
  const allSchools = [...new Set(players.map((p) => p.School).filter(Boolean))].sort();

  // Until community grades are in, the page chrome (header, filters,
  // sidebars) renders as normal and only the ranking list shows a spinner —
  // never an alphabetical list that then re-sorts.
  const listLoading = loading || !gradesReady;
  // Two sentences crawlers can read above the list (user, 2026-12-21 SEO
  // pass): how many prospects the page ranks and its top three, linked.
  // Only on the page as its URL defines it — not while a visitor's own
  // search or filters change the list.
  const introTop = sortedPlayers.filter((p) => p.Slug).slice(0, 3);
  const pageAsDefined = !searchQuery.trim() && selectedSchools.length === 0 && selectedMyGrades.length === 0 && !showAvailableOnly;
  // Phones: the dynasty rankings (the desktop menu lists them; the phone menu doesn't).
  const dynastyLink = (DYNASTY_RELEASED || (user && profile?.role === "admin")) && ["2027", "2028", "2029", "2030"].includes(eligibleYear) ? (
    <Link to={"/dynasty/" + eligibleYear} style={{ display: "block", margin: "0 0 10px", padding: "11px 14px", borderRadius: 12, border: "1px solid #e3e8ef", background: "#fff", color: BLUE, fontSize: 14, fontWeight: 900, textDecoration: "none" }}>
      {eligibleYear} Dynasty Rookie Rankings →
    </Link>
  ) : null;
  const boardIntro = !listLoading && pageAsDefined && introTop.length > 0 ? (() => {
    const n = sortedPlayers.length;
    const names = introTop.map((p, i) => (
      <React.Fragment key={p.id}>
        {i > 0 ? (i === introTop.length - 1 ? " and " : ", ") : ""}
        <Link to={"/player/" + p.Slug} style={{ color: BLUE, fontWeight: 800, textDecoration: "none" }}>{(p.First || "") + " " + (p.Last || "")}</Link>
      </React.Fragment>
    ));
    const lead = roundPage
      ? <>{n} {eligibleYear} {posAbbr} prospect{n !== 1 ? "s carry" : " carries"} a {roundAdj.toLowerCase()}{roundSpan} community grade, led by </>
      : positionLabel
      ? <>The {eligibleYear} {posAbbr} draft class has {n} {positionLabel.toLowerCase()} prospect{n !== 1 ? "s" : ""} on our board, led by </>
      : <>The {eligibleYear} NFL Draft class has {n} prospects on our consensus big board, led by </>;
    return (
      <p style={{ margin: "0 0 10px", color: "#3a4658", fontSize: "14px", lineHeight: 1.55, fontFamily: "Arial, sans-serif", fontWeight: 400 }}>
        {lead}{names}. Rankings come from community grades: every grade fans give a prospect, combined.
      </p>
    );
  })() : null;
  const ListSpinner = <div style={{ background: "#fff" }}><LoadingSpinner label="Loading Board" size={48} minHeight="320px" /></div>;

  // The round links under the position chips (one position, 2027/2028).
  const roundLinkPos = positionParams.length === 1 ? positionParams[0] : null;
  const roundLinkRow = roundLinkPos && hasRoundPages(eligibleYear, roundLinkPos)
    ? <RoundDropdown year={eligibleYear} pos={roundLinkPos} active={roundSlug} yearPath={yearPath} />
    : null;
  // A round page with nobody graded into it yet stays out of Google.
  const emptyRoundPage = !!roundPage && !loading && gradesReady && filteredPlayers.length === 0;

  const NewsSidebar = (
    <SidebarCard title="In The News" color1={BLUE} color2={GOLD}>
      {sidebarNews.length === 0 ? (
        <div style={{ padding: "16px", textAlign: "center", color: "#999", fontStyle: "italic", fontSize: "13px" }}>No recent news.</div>
      ) : (
        sidebarNews.map((n, i) => (
          <Link key={n.slug || n.id} to={"/news/" + n.slug}
            style={{ display: "flex", alignItems: "center", gap: "10px", padding: "10px 14px", textDecoration: "none", borderBottom: i < sidebarNews.length - 1 ? "1px solid #f0f0f0" : "none" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "#f7f9fc"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
          >
            <div className="flex-shrink-0 rounded overflow-hidden wdb-date" style={{ width: 36, border: "2px solid " + BLUE, background: "#fff", display: "flex", flexDirection: "column" }}>
              <div style={{ background: GOLD, lineHeight: 1, padding: "1px 0", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span style={{ fontSize: "8px", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  {n.publishedAt && n.publishedAt.toDate ? n.publishedAt.toDate().toLocaleDateString(undefined, { month: "short" }) : ""}
                </span>
              </div>
              <div style={{ padding: "3px 0 2px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span style={{ fontSize: "15px", fontWeight: 900, color: BLUE, lineHeight: 1 }}>
                  {n.publishedAt && n.publishedAt.toDate ? n.publishedAt.toDate().toLocaleDateString(undefined, { day: "numeric" }) : ""}
                </span>
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="font-black uppercase leading-tight wdb-ntitle" style={{ color: "#222", letterSpacing: "0.03em", fontSize: "12px" }}>{n.title}</div>
            </div>
          </Link>
        ))
      )}
    </SidebarCard>
  );

  const VideosSidebar = (
    <SidebarCard title="Videos" to="/tv" color1={BLUE} color2={GOLD}>
      {sidebarVideos.length === 0 ? (
        <div style={{ padding: "16px", textAlign: "center", color: "#999", fontStyle: "italic", fontSize: "13px" }}>No videos yet.</div>
      ) : (
        sidebarVideos.map((v, i) => {
          const relTime = formatRelativeTime(v.date);
          return (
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
                borderBottom: i < sidebarVideos.length - 1 ? "1px solid #f0f0f0" : "none",
              }}
            >
              <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#111", overflow: "hidden" }}>
                {v.thumb ? (
                  <img
                    className="wd-video-thumb"
                    src={sanitizeUrl(v.thumb)}
                    alt={v.title || "Video thumbnail"}
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", transition: "transform 0.4s ease" }}
                    referrerPolicy="no-referrer"
                    onError={(e) => { e.currentTarget.style.display = "none"; }}
                    loading="lazy"
                  />
                ) : (
                  <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <span style={{ color: "#fff", fontSize: "32px" }}>▶</span>
                  </div>
                )}

                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.15) 55%, transparent 100%)", pointerEvents: "none" }} />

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
                  <span style={{ color: BLUE, fontSize: "18px", marginLeft: "3px" }}>▶</span>
                </div>

                {relTime && (
                  <div style={{ position: "absolute", top: "8px", right: "8px" }}>
                    <span style={{ background: "rgba(0,0,0,0.65)", color: "#fff", fontSize: "9px", fontWeight: 900, padding: "3px 8px", borderRadius: "20px", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                      {relTime}
                    </span>
                  </div>
                )}

                {v.title && (
                  <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "10px 12px" }}>
                    <div className="font-black uppercase leading-tight wdb-vtitle" style={{ color: "#fff", fontSize: "13px", letterSpacing: "0.03em", textShadow: "0 1px 4px rgba(0,0,0,0.7)" }}>
                      {v.title}
                    </div>
                  </div>
                )}
              </div>
            </a>
          );
        })
      )}
    </SidebarCard>
  );

  const MainContent = (
    <div style={{ fontFamily: "'Arial Black', Arial, sans-serif" }}>
      {/* Compact header — no site logo (the navbar already carries it);
          the title names the board being viewed. */}
      <div className="wdb-hero" style={{ marginBottom: isMobile ? "10px" : "14px", border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
        <div style={{
          background: BLUE, padding: isMobile ? "10px 12px" : "14px 20px",
          display: "flex", flexDirection: "column", alignItems: "center", gap: "4px",
        }}>
          <h1 style={{
            fontSize: isMobile ? "22px" : "36px", fontWeight: 900, textTransform: "uppercase",
            letterSpacing: "0.03em", color: "#fff", lineHeight: 1.05, textAlign: "center", width: "100%",
            margin: 0,
          }}>
            {headLead + " "}<span style={{ color: GOLD }}>{headAccent}</span>
          </h1>
          <div style={{ fontSize: isMobile ? "10px" : "12px", fontWeight: 700, color: "rgba(255,255,255,0.8)", letterSpacing: "0.06em", textTransform: "uppercase", textAlign: "center", lineHeight: 1.3 }}>
            {headSub}
          </div>
        </div>
        <div className="wdb-stripe" style={{ height: "3px", background: GOLD }} />
      </div>

      {boardIntro}

      {/* Draft Sim strip — mobile only, between the class header and the
          filters; desktop has the full card above Videos in the right rail. */}
      {isMobile && <div style={{ marginBottom: "10px" }}><SimAdCard year={eligibleYear} compact /></div>}
      {isMobile && dynastyLink}

      {/* Draft Year — desktop only up here now; on mobile the year filter
          moved down into the 2x2 filter grid (in Position's old slot, as a
          YearDropdown button) instead of getting its own row, since
          Position now gets the same full chip bar desktop uses (see
          below) and there wasn't room for both a standalone year row and a
          standalone position row on a narrow screen. */}
      {!isMobile && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px", marginBottom: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
            <KitArchiveDropdown archiveYears={ARCHIVE_YEARS} eligibleYear={eligibleYear} onSelect={(yr) => navigate(yearPath(yr))} />
            {yearTabs.map((yr) => (
              <Link
                key={yr}
                to={yearPath(yr)}
                aria-current={eligibleYear === yr ? "page" : undefined}
                className={"wdb-pill wdb-sel" + (eligibleYear === yr ? " on" : "")}
                style={{
                  border: "2px solid " + GOLD, borderRadius: "20px",
                  padding: "7px 24px",
                  fontWeight: 900, fontSize: "16px",
                  background: eligibleYear === yr ? BLUE : "#fff",
                  color: eligibleYear === yr ? "#fff" : BLUE,
                  transition: "background 0.15s, color 0.15s",
                  textDecoration: "none", display: "inline-block",
                }}
              >
                {yr}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Desktop-only Position chip row, unchanged from before the mobile
          rework — mobile gets its own copy further down (see the "Position
          — its own centered row" comment below), scoped to mobile-only
          fixes (single-select toggle, K/P dropped, one-line sizing). */}
      {!is2029Empty && !isMobile && (
        <>
          <PositionFilterBar options={allPositions} selected={selectedPositions} setSelected={setSelectedPositions} isMobile={isMobile} eligibleYear={eligibleYear} />
          {subPosition && <SubPositionBar position={subPosition} selected={selectedSub} setSelected={setSelectedSub} isMobile={isMobile} />}
        </>
      )}

      {is2029Empty ? (
        <div className="wdb-card" style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
          <div className="wdb-cardhead" style={{ background: BLUE, padding: "8px 16px" }}>
            <div style={{ color: GOLD, fontWeight: 900, fontSize: "12px", letterSpacing: "0.1em", textTransform: "uppercase" }}>{eligibleYear} Draft Class</div>
          </div>
          <div className="wdb-stripe" style={{ height: "3px", background: GOLD }} />
          <div style={{ padding: isMobile ? "40px 20px" : "60px 40px", textAlign: "center", background: "#fff" }}>
            <div style={{ fontSize: "40px", marginBottom: "16px" }}>🏈</div>
            <div style={{ fontSize: isMobile ? "18px" : "22px", fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "10px" }}>
              {eligibleYear} Players Coming Soon
            </div>
            <div style={{ fontSize: isMobile ? "13px" : "15px", fontWeight: 700, color: "#888", maxWidth: "480px", margin: "0 auto", lineHeight: 1.6 }}>
              {eligibleYear === "2030"
                ? "The 2030 draft class (the high school class of 2027) is coming soon. Check back to start evaluating the next wave of prospects."
                : "The 2029 draft class will be added once the 2026 college football season kicks off. Check back then to start evaluating the next wave of prospects."}
            </div>
          </div>
        </div>
      ) : (
        <>
          {isMobile ? (
            <div style={{ marginBottom: "12px" }}>
              {/* One consistent 2-column grid for every filter button —
                  Position, School, My Grade, Comm Grade, Board, and (2026
                  only) Available — instead of splitting them across a
                  lopsided 3-item grid and a separate mixed row of
                  dropdown/toggle/search-input/text-link that wrapped
                  unpredictably. Search and Reset get their own clean rows
                  below since a growing text input doesn't belong in a
                  fixed-column button grid. */}
              {/* Always-visible row: year, the collapsible Filters toggle
                  (count of active filters on it), and sort — so the board
                  itself stays above the fold instead of under a tall grid. */}
              <div className="wd-mobile-filter-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "8px" }}>
                <YearDropdown eligibleYear={eligibleYear} onSelect={(yr) => navigate(yearPath(yr))} />
                <button
                  onClick={() => setFiltersOpen((o) => !o)}
                  aria-expanded={filtersOpen}
                  aria-controls="wd-board-filters"
                  className={"wdb-pill" + (filtersOpen || activeFilterCount ? " on" : "")}
                  style={{
                    padding: "8px 12px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.05em",
                    color: filtersOpen || activeFilterCount ? "#fff" : BLUE, background: filtersOpen || activeFilterCount ? BLUE : "#fff",
                    border: "2px solid " + GOLD, borderRadius: "8px", cursor: "pointer", whiteSpace: "nowrap",
                  }}
                >
                  Filters{activeFilterCount ? " (" + activeFilterCount + ")" : ""} {filtersOpen ? "▴" : "▾"}
                </button>
              </div>
              {filtersOpen && (
              <div id="wd-board-filters" className="wd-mobile-filter-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "8px" }}>
                {statsButton}
                <DropdownChecklist title="School" options={allSchools} selected={selectedSchools} setSelected={setSelectedSchools} />
                <DropdownChecklist title="My Grade" options={gradeOrder} selected={selectedMyGrades} setSelected={setSelectedMyGrades} ordered />
                <DropdownChecklist title="Comm Grade" options={commGradeOrder} selected={selectedCommGrades} setSelected={setSelectedCommGrades} ordered />
                {roundLinkRow}
                <BoardDropdown
                  dropdownRef={boardDropdownRef}
                  open={boardDropdownOpen}
                  setOpen={setBoardDropdownOpen}
                  isMobile={isMobile}
                  onNavigate={() => navigate("/whiteboard")}
                  onMyBoards={() => navigate("/boards")}
                />
                {is2026 && (
                  <button
                    onClick={() => setShowAvailableOnly((v) => !v)}
                    className={"wdb-pill" + (showAvailableOnly ? " on" : "")}
                    style={{
                      padding: "8px 16px", fontWeight: 900, fontSize: "13px",
                      textTransform: "uppercase", letterSpacing: "0.05em",
                      border: "2px solid " + GOLD, borderRadius: "8px", cursor: "pointer",
                      background: showAvailableOnly ? GOLD : "#fff",
                      color: showAvailableOnly ? "#fff" : BLUE, whiteSpace: "nowrap",
                    }}
                  >
                    {showAvailableOnly ? "✓ Available" : "Available"}
                  </button>
                )}
              </div>
              )}
              {/* Position — mobile-only fix: its own row above the search
                  box, using the K/P-dropped mobilePositions list (scrolls
                  sideways if it still doesn't fit). Desktop's chip row stays
                  up top with the full allPositions list. */}
              <PositionFilterBar options={mobilePositions} selected={selectedPositions} setSelected={setSelectedPositions} isMobile={isMobile} eligibleYear={eligibleYear} />
              {subPosition && <SubPositionBar position={subPosition} selected={selectedSub} setSelected={setSelectedSub} isMobile={isMobile} />}
              <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                <input type="search" className="wdb-input" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search player..." aria-label="Search players"
                  style={{ flex: 1, minWidth: 0, boxSizing: "border-box", border: "2px solid " + GOLD, borderRadius: "8px", padding: "8px 12px", fontWeight: 700, fontSize: "14px", color: BLUE, outline: "none" }} />
                <select
                  value={effectiveSortKey + ":" + sortOrder}
                  onChange={(e) => { const [k, o] = e.target.value.split(":"); setSortKey(k); setSortOrder(o); }}
                  aria-label="Sort players"
                  className="wdb-input"
                  style={{ flexShrink: 0, maxWidth: "46%", border: "2px solid " + GOLD, borderRadius: "8px", padding: "8px 6px", fontWeight: 800, fontSize: "12px", color: BLUE, background: "#fff" }}
                >
                  {MOBILE_SORTS.filter((s) => !s.only || s.only(is2026)).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              {(activeFilterCount > 0 || searchQuery) && (
                <div style={{ textAlign: "center", marginTop: "4px" }}>
                  <button onClick={resetFilters} style={{ background: "none", border: "none", color: "#777", fontSize: "12px", fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>Reset Filters</button>
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", justifyContent: "center", marginBottom: "10px" }}>
              {statsButton}
              <DropdownChecklist title="School" options={allSchools} selected={selectedSchools} setSelected={setSelectedSchools} />
              <DropdownChecklist title="My Grade" options={gradeOrder} selected={selectedMyGrades} setSelected={setSelectedMyGrades} ordered />
              <DropdownChecklist title="Comm Grade" options={commGradeOrder} selected={selectedCommGrades} setSelected={setSelectedCommGrades} ordered />
              {roundLinkRow}
              <BoardDropdown
                dropdownRef={boardDropdownRef}
                open={boardDropdownOpen}
                setOpen={setBoardDropdownOpen}
                isMobile={isMobile}
                onNavigate={() => navigate("/whiteboard")}
                onMyBoards={() => navigate("/boards")}
              />
              {is2026 && (
                <button
                  onClick={() => setShowAvailableOnly((v) => !v)}
                    className={"wdb-pill" + (showAvailableOnly ? " on" : "")}
                  style={{
                    padding: "8px 16px", fontWeight: 900, fontSize: "13px",
                    textTransform: "uppercase", letterSpacing: "0.05em",
                    border: "2px solid " + GOLD, borderRadius: "8px", cursor: "pointer",
                    background: showAvailableOnly ? GOLD : "#fff",
                    color: showAvailableOnly ? "#fff" : BLUE, whiteSpace: "nowrap",
                  }}
                >
                  {showAvailableOnly ? "✓ Available" : "Available"}
                </button>
              )}
              <input type="text" className="wdb-input" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search player..."
                style={{ border: "2px solid " + GOLD, borderRadius: "8px", padding: "8px 14px", fontWeight: 700, fontSize: "13px", color: BLUE, outline: "none", width: "280px" }} />
              <button onClick={resetFilters} style={{ background: "none", border: "none", color: "#999", fontSize: "12px", fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>Reset</button>
            </div>
          )}

          <div className="wdb-card" style={{ border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
            <div className="wdb-cardhead" style={{ background: BLUE, padding: "8px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ color: GOLD, fontWeight: 900, fontSize: "12px", letterSpacing: "0.1em", textTransform: "uppercase" }}>
                {selectedPositions.length > 0
                  ? (eligibleYear + " " + selectedPositions.map((p) => POSITION_LABELS[p] || p).join(" / ") + " Rankings")
                  : (eligibleYear + " Draft Class")}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ color: "rgba(255,255,255,0.7)", fontSize: "11px", fontWeight: 700 }}>
                  {listLoading ? "" : sortedPlayers.length + " player" + (sortedPlayers.length !== 1 ? "s" : "")}
                </div>
                {/* "View All" — small and easy to miss on purpose, since
                    non-live players are hidden by an admin's own deliberate
                    choice; this is an opt-in escape hatch, not something
                    most visitors need front-and-center. Only shows up at all
                    when there's actually something it would add. */}
                {!listLoading && (inactiveHiddenCount > 0 || showInactive) && (
                  <button
                    onClick={() => setShowInactive((v) => !v)}
                    style={{
                      background: "none", border: "none", cursor: "pointer",
                      color: showInactive ? GOLD : "rgba(255,255,255,0.55)",
                      fontSize: "10px", fontWeight: 800, textTransform: "uppercase",
                      letterSpacing: "0.05em", textDecoration: "underline", padding: 0,
                    }}
                  >
                    {showInactive ? "Hide Inactive" : "View All" + (inactiveHiddenCount > 0 ? " (+" + inactiveHiddenCount + ")" : "")}
                  </button>
                )}
              </div>
            </div>
            <div className="wdb-stripe" style={{ height: "3px", background: GOLD }} />

            {isMobile ? (
              <div style={{ maxHeight: "calc(70vh / var(--pz, 1))", overflowY: "auto" }}>
                {listLoading ? ListSpinner : sortedPlayers.length === 0 ? (
                  <div style={{ padding: "28px", textAlign: "center", color: "#999", fontStyle: "italic", fontSize: "13px" }}>
                    No players match your filters.
                  </div>
                ) : sortedPlayers.map((p) => {
                  const myGrade = boardMap.get(p.id);
                  const onBoard = myGrade !== undefined;
                  const isAdding = addingId === p.id;
                  const draft = draftMap[p.Slug];
                  const teamData = draft ? nflTeams[draft.team] : null;
                  const c1 = (teamData && teamData.Color1) || BLUE;
                  const c2 = (teamData && teamData.Color2) || GOLD;
                  return (
                    <div key={p.id} className="wdb-row" style={{ display: "flex", alignItems: "center", gap: "8px", padding: "8px 8px 8px 10px", background: "#fff", borderBottom: "1px solid " + GOLD }}>
                      {is2026 && draft && (
                        <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: "3px" }}>
                          <div style={{ width: 32, height: 32, borderRadius: "6px", background: c1, border: "2px solid " + c2, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                            <span style={{ fontSize: "7px", fontWeight: 900, color: "rgba(255,255,255,0.7)", lineHeight: 1 }}>Rd {draft.round}</span>
                            <span style={{ fontSize: "13px", fontWeight: 900, color: "#fff", lineHeight: 1 }}>{draft.pick}</span>
                          </div>
                          {teamData && teamData.Logo1 ? (
                            <img src={sanitizeUrl(teamData.Logo1)} alt={draft.team} loading="lazy" style={{ width: "24px", height: "24px", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
                          ) : (
                            <span style={{ fontSize: "8px", fontWeight: 900, color: c1 }}>{draft.team}</span>
                          )}
                        </div>
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                          {showRanks && (
                            <RankChips classRank={p.ClassRank} positionRank={p.PositionRank} position={p.Position} small />
                          )}
                          <Link
                            to={"/player/" + p.Slug}
                            style={{ color: BLUE, fontWeight: 900, fontSize: "15px", textDecoration: "none", display: "block", lineHeight: 1.2, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                            onMouseEnter={(e) => { e.currentTarget.style.textDecoration = "underline"; }}
                            onMouseLeave={(e) => { e.currentTarget.style.textDecoration = "none"; }}
                          >
                            {(p.First || "") + " " + (p.Last || "")}
                          </Link>
                        </div>
                        {/* Position · school · size on one line — truncates
                            instead of wrapping so every row stays the same
                            compact height. */}
                        <div style={{ fontSize: "12px", fontWeight: 700, color: "#555", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {p.Position || "—"} · {p.School || "—"}
                          {(p.HeightInches || p.Weight) && (
                            <span style={{ color: "#888" }}>
                              {" · "}{p.HeightInches ? formatHeight(p.HeightInches) : ""}{p.HeightInches && p.Weight ? ", " : ""}{p.Weight ? (p.Weight + " lbs") : ""}
                            </span>
                          )}
                        </div>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "center" }}>
                        <div style={{ fontSize: "8px", fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.06em" }}>My</div>
                        {isAdding ? (
                          <div style={{ width: "48px", height: "40px", border: "2px solid " + BLUE, borderRadius: "5px", opacity: 0.4 }} />
                        ) : onBoard ? (
                          <GradeBadge grade={myGrade} small />
                        ) : (
                          <PlusBadge onClick={() => handleAddToBoard(p)} loading={isAdding} small user={user} login={login} label={"Add " + ((p.First || "") + " " + (p.Last || "")).trim() + " to your board"} />
                        )}
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "center" }}>
                        <div style={{ fontSize: "8px", fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.06em" }}>Comm</div>
                        <GradeBadge grade={displayCommGrade(p.CommunityGrade)} small />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ maxHeight: "760px", overflowY: "auto" }}>
                {(() => {
                  const SortLabel = ({ sortK, label, align = "center", width, title }) => {
                    const active = effectiveSortKey === sortK;
                    return (
                      <button
                        type="button"
                        onClick={() => handleSort(sortK)}
                        title={title}
                        aria-label={"Sort by " + (title || label)}
                        aria-pressed={active}
                        onMouseEnter={(e) => { e.currentTarget.style.opacity = "1"; }}
                        onMouseLeave={(e) => { e.currentTarget.style.opacity = active ? "1" : "0.72"; }}
                        style={{
                          ...(width ? { width, flexShrink: 0 } : { flex: 1, minWidth: 0 }),
                          display: "flex", alignItems: "center", gap: "5px",
                          justifyContent: align === "left" ? "flex-start" : "center",
                          color: active ? GOLD : "#fff",
                          fontWeight: 900, fontSize: "13px",
                          textTransform: "uppercase", letterSpacing: "0.08em",
                          cursor: "pointer", userSelect: "none",
                          opacity: active ? 1 : 0.72,
                          transition: "opacity 0.15s ease, color 0.15s ease",
                          background: "none", border: "none", padding: 0, fontFamily: "inherit",
                        }}
                      >
                        <span style={{ whiteSpace: "nowrap" }}>{label}</span>
                        <span aria-hidden="true" style={{ fontSize: "10px", opacity: active ? 1 : 0.5 }}>
                          {active ? (sortOrder === "asc" ? "▲" : "▼") : "▲"}
                        </span>
                      </button>
                    );
                  };
                  return (
                    <div className="wdb-colhead" style={{
                      position: "sticky", top: 0, zIndex: 10,
                      display: "flex", alignItems: "center", gap: "16px",
                      background: "linear-gradient(135deg, " + BLUE + ", #003d7a)",
                      padding: "12px 20px",
                    }}>
                      {is2026 && <SortLabel sortK="Pick" label="Pick" width="64px" />}
                      {is2026 && <div style={{ width: "56px", flexShrink: 0 }} />}
                      <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "14px" }}>
                        {showRanks && (
                          <div style={{ width: rankSlotWidth(RANK_CHIP.desktop) + "px", display: "flex", gap: RANK_CHIP.desktop.gap + "px", flexShrink: 0 }}>
                            <SortLabel sortK="ClassRank" label="CRK" title="Class Rank" width={RANK_CHIP.desktop.classW + "px"} />
                            <SortLabel sortK="PositionRank" label="PRK" title="Position Rank" width={RANK_CHIP.desktop.posW + "px"} />
                          </div>
                        )}
                        <SortLabel sortK="Position" label="Pos" title="Position" width={POS_COL_W + "px"} />
                        <div aria-hidden="true" style={{ width: LOGO_COL_W + "px", flexShrink: 0 }} />
                        <SortLabel sortK="Player" label="Player" align="left" />
                      </div>
                      <SortLabel sortK="MyGrade" label="My Grade" width="104px" />
                      <SortLabel sortK="CommunityGrade" label="Comm Grade" width="104px" />
                      <SortLabel sortK="Height" label="HT" width="60px" />
                      <SortLabel sortK="Weight" label="WT" width="60px" />
                    </div>
                  );
                })()}
                <div className="wdb-stripe" style={{ height: "3px", background: GOLD }} />

                {listLoading ? ListSpinner : sortedPlayers.length === 0 ? (
                  <div style={{ padding: "32px", textAlign: "center", color: "#999", fontStyle: "italic", fontSize: "14px", background: "#fff" }}>
                    No players match your filters.
                  </div>
                ) : sortedPlayers.map((p) => {
                  const myGrade = boardMap.get(p.id);
                  const onBoard = myGrade !== undefined;
                  const isAdding = addingId === p.id;
                  const draft = draftMap[p.Slug];
                  const teamData = draft ? nflTeams[draft.team] : null;
                  const c1 = (teamData && teamData.Color1) || BLUE;
                  const c2 = (teamData && teamData.Color2) || GOLD;
                  return (
                    <div
                      key={p.id}
                      className="wdb-row"
                      style={{ display: "flex", alignItems: "center", gap: "16px", padding: "11px 20px", background: "#fff", borderBottom: "1px solid #eee", transition: "background 0.12s" }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = "#f3f8ff"; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
                    >
                      {is2026 && (
                        <div style={{ width: "64px", flexShrink: 0, display: "flex", justifyContent: "center" }}>
                          {draft ? (
                            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "48px", height: "48px", borderRadius: "7px", background: c1, border: "2px solid " + c2 }}>
                              <span style={{ fontSize: "8px", fontWeight: 900, color: "rgba(255,255,255,0.7)", lineHeight: 1, textTransform: "uppercase" }}>Rd {draft.round}</span>
                              <span style={{ fontSize: "19px", fontWeight: 900, color: "#fff", lineHeight: 1 }}>{draft.pick}</span>
                            </div>
                          ) : <span style={{ color: "#ddd" }}>—</span>}
                        </div>
                      )}
                      {is2026 && (
                        <div style={{ width: "56px", flexShrink: 0, display: "flex", justifyContent: "center" }}>
                          {teamData && teamData.Logo1 ? (
                            <img src={sanitizeUrl(teamData.Logo1)} alt={draft.team} title={(teamData && teamData.Name) || draft.team} loading="lazy" style={{ width: "40px", height: "40px", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
                          ) : draft ? <span style={{ fontSize: "11px", fontWeight: 900, color: c1 }}>{draft.team}</span> : <span style={{ color: "#ddd" }}>—</span>}
                        </div>
                      )}

                      <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "14px" }}>
                        {showRanks && <RankChips classRank={p.ClassRank} positionRank={p.PositionRank} position={p.Position} />}
                        {/* Position label sits directly left of the name. */}
                        <div style={{ width: POS_COL_W + "px", flexShrink: 0, display: "flex", justifyContent: "center" }}>
                          {p.Position ? (
                            <span style={{ fontSize: "14px", fontWeight: 900, color: BLUE, background: "#eaf1ff", padding: "6px 0", width: "100%", textAlign: "center", borderRadius: "6px", textTransform: "uppercase" }}>
                              {p.Position}
                            </span>
                          ) : <span style={{ color: "#ddd" }}>—</span>}
                        </div>
                        {/* School logo between position and name (the school
                            name text was dropped — the logo carries it, with
                            the name as alt/tooltip). Fixed slot so names stay
                            in one column with or without a logo. */}
                        <div style={{ width: LOGO_COL_W + "px", height: LOGO_COL_W + "px", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {p.SchoolLogo && (
                            <img src={sanitizeUrl(p.SchoolLogo)} alt={p.School || ""} title={p.School || undefined} loading="lazy"
                              style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
                              onError={(e) => { e.currentTarget.style.display = "none"; }} />
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <Link
                            to={"/player/" + p.Slug}
                            style={{ color: BLUE, fontWeight: 900, fontSize: "28px", textDecoration: "none", display: "block", lineHeight: 1.1, overflowWrap: "break-word" }}
                            onMouseEnter={(e) => { e.currentTarget.style.textDecoration = "underline"; }}
                            onMouseLeave={(e) => { e.currentTarget.style.textDecoration = "none"; }}
                          >
                            {(p.First || "") + " " + (p.Last || "")}
                          </Link>
                        </div>
                      </div>

                      <div style={{ width: "104px", flexShrink: 0, display: "flex", justifyContent: "center" }}>
                        {isAdding ? (
                          <div style={{ width: "64px", height: "52px", border: "2px solid " + BLUE, borderRadius: "5px", opacity: 0.4 }} />
                        ) : onBoard ? (
                          <GradeBadge grade={myGrade} />
                        ) : (
                          <PlusBadge onClick={() => handleAddToBoard(p)} loading={isAdding} user={user} login={login} label={"Add " + ((p.First || "") + " " + (p.Last || "")).trim() + " to your board"} />
                        )}
                      </div>

                      <div style={{ width: "104px", flexShrink: 0, display: "flex", justifyContent: "center" }}>
                        <GradeBadge grade={displayCommGrade(p.CommunityGrade)} />
                      </div>

                      <div style={{ width: "60px", flexShrink: 0, textAlign: "center", fontSize: "20px", fontWeight: 900, color: "#333" }}>
                        {p.HeightInches ? formatHeight(p.HeightInches) : (p.Height || "-")}
                      </div>

                      <div style={{ width: "60px", flexShrink: 0, textAlign: "center", fontSize: "20px", fontWeight: 900, color: "#333" }}>
                        {p.Weight || "-"}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {!user && (
            <p style={{ textAlign: "center", marginTop: "14px", fontSize: "13px", color: "#999", fontWeight: 700 }}>
              <span onClick={login} style={{ color: BLUE, fontWeight: 900, cursor: "pointer", textDecoration: "underline" }}>Sign in</span> to add players to your board
            </p>
          )}
        </>
      )}
    </div>
  );

  // ── The phone-first board (?mobile=new) ──
  const mobileSorts = MOBILE_SORTS.filter((s) => !s.only || s.only(is2026));
  const sortValue = effectiveSortKey + ":" + sortOrder;
  const sortLabel = (mobileSorts.find((s) => s.value === sortValue) || mobileSorts[0]).label;
  const heroYears = [...yearTabs.map((y) => [y, y]), ...ARCHIVE_YEARS.map((y) => [y, y + " Archive"])];
  const MobileMain = (
    <div style={{ fontFamily: "'Arial Black', Arial, sans-serif" }}>
      <BoardHero
        kicker="Community Board" title={headLead} accent={headAccent}
        sub={listLoading ? "Ranked by community grades" : sortedPlayers.length + " players · ranked by community grades"}
        years={heroYears} year={eligibleYear} yearHref={(y) => yearPath(y)}
      />
      {boardIntro && <div style={{ margin: "12px 0 0" }}>{boardIntro}</div>}
      {dynastyLink}
      {is2029Empty ? (
        <div style={{ margin: "16px 0", padding: "36px 20px", textAlign: "center", background: "#fff", borderRadius: 16, border: "1px solid #e3e8ef" }}>
          <div style={{ fontSize: 18, fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>{eligibleYear} Players Coming Soon</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#888", lineHeight: 1.6 }}>
            {eligibleYear === "2030"
              ? "The 2030 draft class (the high school class of 2027) is coming soon."
              : "The 2029 draft class will be added once the 2026 college football season kicks off."}
          </div>
        </div>
      ) : (
        <>
          <BoardToolbar
            positions={mobilePositions} selected={selectedPositions.length === 1 ? selectedPositions[0] : ""}
            onPosition={(pos) => setSelectedPositions(pos ? [pos] : [])} posHref={(pos) => yearPath(eligibleYear, pos)}
            subChips={subPosition ? <BoardSubChips tabs={SUB_TABS[subPosition].map(([k]) => [k, k])} selected={selectedSub} onSelect={setSelectedSub} /> : null}
            search={searchQuery} onSearch={setSearchQuery} sortLabel={sortLabel} onSort={() => setSheet("sort")}
            filterCount={activeFilterCount} onFilters={() => setSheet("filters")}
          />
          {roundLinkRow && <div style={{ display: "flex", justifyContent: "center", margin: "8px 0 2px" }}>{roundLinkRow}</div>}
          <div style={{ margin: "10px -10px 0", background: "#fff", borderTop: "1px solid #e3e8ef", borderBottom: "1px solid #e3e8ef" }}>
            {listLoading ? ListSpinner : sortedPlayers.length === 0 ? (
              <div style={{ padding: 28, textAlign: "center", color: "#8a97ab", fontWeight: 800, fontSize: 14 }}>
                No players match.{" "}
                <button type="button" onClick={resetFilters} style={{ background: "none", border: "none", color: BLUE, fontWeight: 900, cursor: "pointer", textDecoration: "underline", fontFamily: "inherit", fontSize: 14 }}>Reset filters</button>
              </div>
            ) : sortedPlayers.map((p, i) => (
              <React.Fragment key={p.id}>
                <BoardRow
                  p={{ ...p, _commGrade: displayCommGrade(p.CommunityGrade) }} href={"/player/" + p.Slug}
                  rank={showRanks ? p.ClassRank : i + 1} logo={p.SchoolLogo ? sanitizeUrl(p.SchoolLogo) : ""}
                  myGrade={boardMap.get(p.id)} adding={addingId === p.id}
                  onAdd={() => (user ? handleAddToBoard(p) : login())} draft={is2026 ? draftMap[p.Slug] : null}
                />
                {/* The Draft Sim, in the list after the top 10. */}
                {i === 9 && <div style={{ padding: 10, background: "#f4f6f9" }}><SimAdCard year={eligibleYear} compact /></div>}
              </React.Fragment>
            ))}
          </div>
          {!listLoading && (inactiveHiddenCount > 0 || showInactive) && (
            <div style={{ textAlign: "center", marginTop: 12 }}>
              <button type="button" onClick={() => setShowInactive((v) => !v)} style={{ ...sheetChip(false), padding: "8px 16px" }}>
                {showInactive ? "Hide inactive players" : "Show " + inactiveHiddenCount + " more players"}
              </button>
            </div>
          )}
          {!user && (
            <p style={{ textAlign: "center", marginTop: 14, fontSize: 13, color: "#8a97ab", fontWeight: 700 }}>
              <span onClick={login} style={{ color: BLUE, fontWeight: 900, cursor: "pointer", textDecoration: "underline" }}>Sign in</span> to add players to your board
            </p>
          )}
          <BoardFilterSheet
            open={!!sheet} onClose={() => setSheet("")} focus={sheet}
            sorts={mobileSorts} sortValue={sortValue} onSort={(v) => { const [k, o] = v.split(":"); setSortKey(k); setSortOrder(o); }}
            schools={allSchools} selectedSchools={selectedSchools} setSelectedSchools={setSelectedSchools}
            myGrades={gradeOrder} selectedMyGrades={selectedMyGrades} setSelectedMyGrades={setSelectedMyGrades}
            commGrades={commGradeOrder} selectedCommGrades={selectedCommGrades} setSelectedCommGrades={setSelectedCommGrades}
            onReset={resetFilters} resultCount={sortedPlayers.length}
            extras={<>
              {statsGroup && <Link to={`/cfb/stats/${statsGroup}?class=${eligibleYear}`} style={sheetChip(false)}>📊 {selectedPositions[0]} Stats</Link>}
              <Link to="/boards" style={sheetChip(false)}>My Boards</Link>
              <Link to="/whiteboard" style={sheetChip(false)}>Whiteboard</Link>
              {is2026 && <button type="button" onClick={() => setShowAvailableOnly((v) => !v)} aria-pressed={showAvailableOnly} style={sheetChip(showAvailableOnly)}>Available only</button>}
            </>}
          />
        </>
      )}
    </div>
  );

  // Modern look (BOARD_MODERN_STYLE) — on by default; ?modern=0 shows the
  // old look for comparison.
  const modern = typeof window === "undefined" || new URLSearchParams(window.location.search).get("modern") !== "0";

  // The video player tops the right column (behind ?video=test while it's tried out): the column
  // goes 280 → 320 (the board column gives up the 40px — the frame, and the edge ads' room, stay put).
  const shownVideo = CLASS_VIDEO_YEARS.includes(eligibleYear) ? classBoardVideo || null : boardVideo;
  const boardVideoOn = !!shownVideo && (!!shownVideo.mediavineId || videoTestOn());
  const rightCol = boardVideoOn ? 320 : 280;
  return (
    <>
      {SeoTags}
      {emptyRoundPage && <Helmet><meta name="robots" content="noindex, follow" /></Helmet>}
      {modern && <style>{BOARD_MODERN_STYLE}</style>}

      {/* Mobile filter grid — every button (Position/School/My Grade/Comm
          Grade/Board/Available) is a different shared component with its
          own naturally content-sized <button>, so left to themselves they
          render at whatever width their own label needs, producing a
          ragged, misaligned block instead of a clean grid. This stretches
          each one to fill its grid cell and centers its label, so the
          buttons actually line up into even columns instead of "all over
          the place." Scoped to .wd-mobile-filter-grid — doesn't touch the
          same components' desktop appearance. */}
      {isMobile && (
        <style>{`
          .wd-mobile-filter-grid button { width: 100%; box-sizing: border-box; text-align: center; }
          /* When the grid has an odd number of buttons (e.g. no Available
             toggle outside the 2026 archive), the trailing one lands alone
             in the left column with an empty gap beside it — span it across
             both columns instead so it doesn't look orphaned. :last-child +
             :nth-child(odd) only matches when the total count is odd. */
          .wd-mobile-filter-grid > *:last-child:nth-child(odd) { grid-column: 1 / -1; }
        `}</style>
      )}

      {sidebarVideos.length > 0 && (
        <style>{".wd-video-card:hover .wd-video-thumb { transform: scale(1.08); } .wd-video-card:hover .wd-video-play { opacity: 1; transform: translate(-50%, -50%) scale(1); }"}</style>
      )}

      {isMobile ? (
        <div className={modern ? "wdb" : undefined} style={{ padding: "4px 10px 60px", display: "flex", flexDirection: "column", gap: "24px" }}>
          {/* wd-content: the column Mediavine places its in-content ads in (Ben, 2026-12-21). */}
          <div className="wd-content" style={{ maxWidth: "700px", margin: "0 auto", width: "100%" }}>{mobileV2 ? MobileMain : MainContent}</div>
          {sidebarNews.length > 0 && <div style={{ maxWidth: "700px", margin: "0 auto", width: "100%" }}>{NewsSidebar}</div>}
          {sidebarVideos.length > 0 && <div style={{ maxWidth: "700px", margin: "0 auto", width: "100%" }}>{VideosSidebar}</div>}
        </div>
      ) : (
        // wd-content on the whole frame once a network runs: Mediavine's dual edge
        // side ads build outside it, so they never land on the Videos column.
        <div className={[modern ? "wdb" : "", homageRetired() ? "wd-content" : ""].filter(Boolean).join(" ") || undefined} style={{ maxWidth: homageRetired() ? (adColShown ? "1968px" : "1648px") : "1900px", margin: "0 auto", padding: "6px 24px 60px", display: "grid", gridTemplateColumns: homageRetired() ? (adColShown ? `300px minmax(0, 1300px) ${rightCol}px` : `minmax(0, 1300px) ${rightCol}px`) : `280px minmax(0, 1300px) ${rightCol}px`, gap: "20px", alignItems: "start" }}>
          {/* Left column is the ad rail; News only shows in the mobile stack. */}
          {/* The left ad column goes once a network runs (Mediavine dual edge rails, user 2026-12-21: "we can go rail") — the open space either side is theirs. */}
          {!homageRetired() && <div style={{ position: "sticky", top: "20px" }}><SideRailAd isMobile={isMobile} /></div>}
          {adCol && (
            <aside style={{ alignSelf: "stretch", ...(adColHidden ? { display: "none" } : null) }}>
              <AdSlot name="community-sidebar" size="sidebar" sticky style={{ top: "calc(var(--wd-nav-offset, 66px) + 14px)" }} />
            </aside>
          )}
          <div className={homageRetired() ? undefined : "wd-content"}>{MainContent}</div>
          <div className="wd-sticky-fit" style={{ position: "sticky", top: "20px", display: "flex", flexDirection: "column", gap: "18px" }}>
            {boardVideoOn && <PlayerVideoPlayer video={shownVideo} color={BLUE} gold={GOLD} label={shownVideo === classBoardVideo ? `${eligibleYear} class film` : "Watch"} />}
            <SimAdCard year={eligibleYear} />
            {VideosSidebar}
          </div>
        </div>
      )}
    </>
  );
}