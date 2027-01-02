// src/pages/TransferPortal.jsx
//
// /portal and /portal/:position — the public Transfer Portal: every
// We-Draft player in this cycle's portal on one board, every draft class at
// once (players.PortalCycle = the season the portal feeds, set from Admin →
// Players when they enter): uncommitted (InPortal), committed (resolved:
// PortalCommittedAt, PriorSchool → School) and withdrawn (PortalWithdrawnAt,
// still at School — the same logo in From and To).
//
// /portal/news/updates (was /portal/updates) — the moves themselves, newest first: entered, committed,
// withdrew (view="updates"; same data, no extra reads).
//
// /portal/:team(/:tab) — every FBS team (utils/portalTeams.js, slug from the
// school name: /portal/ohio-state), three tabs. A WX page with reference tabs
// behind it, in the mock pages' frame (user, 2026-12-27 —
// components/portal/PortalShell.jsx):
//   Transfers (default) the class so far in a few sentences plus the admin's
//                       own (portalNews/commits teams), then every incoming
//                       transfer as a WX row (components/portal/TeamIncoming.jsx:
//                       action shots first, then headshots, each by stars, an
//                       ad every 5), where the new players fit on the depth chart, and who's leaving at
//                       the bottom. Localhost ?demo=1 fills it with a class.
//   /roster             the projected 2027 roster, position by position
//                       (like the NFL team pages): returning players,
//                       portal additions and the 2027 high school class,
//                       departures at the bottom — still in the portal,
//                       transferred, NFL, out of eligibility
//   /roster/2028        the same a season ahead (utils/rosterYear.js): everyone
//                       a year older, last-season players on a graduation
//                       list, no new signees. Its own page, not a filter
//   /targets            "Transfer Portal Targets and Team Needs": the
//                       admin's recommended targets, then the sim's needs by
//                       position (was its own tab, /needs — redirects here)
//                       (config/portalTargets — by stars, then the admin's
//                       order, then last name) and the sim's suggestions
// Roster and Targets come from compSnapshots/_portal_{slug}
// (server/portal/public.js — the Portal Sim's own logic, run server side).
// A segment that's a position (qb…) is the board; anything else is looked
// up as a team. Built like the Community Board (CommunityBoard.js — same
// kit, components/boardKit.js): position pills with their own routes (OL
// and DB split into OT / IOL and CB / S, ?sub=), filters, sortable columns.
//
// Stars: the admin's transfer stars (2–6, the Grades tab — the same grades
// the Portal Sim uses), never community draft grades (user, 2026-11-17).
//
// Where the board shows class rank, the portal shows seasons of eligibility
// left (utils/eligibility.js seasonsLeft — the 5-season rule, from the
// recruit year), counted from the season the open portal feeds. Filters:
// status (All / Uncommitted / Committed, ?status=), home state, eligibility
// left, previous school's conference, stars, search.
//
// Reads: two queries (players where PortalCycle == this cycle; players
// where InPortal == true, for anyone entered before the cycle tag), the
// board snapshot (utils/portalData.js — the CFBD portal's other entries and
// every We-Draft player's stars), the admin's locks (config/portalGrades)
// and the schools' branding (useSchools, batched). A team page adds its
// own snapshot, and Targets the admin's recommendations.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { HERO_H, portalWindow } from "../utils/portalWindow";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { Helmet } from "react-helmet-async";
import { db } from "../firebase";
import LoadingSpinner from "../components/LoadingSpinner";
import { SideRailAd } from "../components/MarginAds";
import { homageRetired } from "../ads/adRuntime";
import { useSchools } from "../components/DraftArchiveList";
import {
  BOARD_MODERN_STYLE, POS_COL_W, LOGO_COL_W, DropdownChecklist, formatHeight, parseHeight,
} from "../components/boardKit";
import TransferStars from "../components/TransferStars";
import PortalSimButton from "../components/portalSim/PortalSimButton";
import DepartureIcon, { GRAD_ICON, NFL_ICON } from "../components/DepartureIcon";
import { CareerStop, useCareerPath } from "../components/PlayerEligibilityInfo";
import { useHeadshot } from "../components/draftSim/simHeadshots";
import { usePortalBeta } from "../utils/portalRelease";
import { activePortalSeason, currentDraftClass, seasonsLeft } from "../utils/eligibility";
import { isUnreleasedSlug, isUnreleasedYear, useIsAdmin } from "../utils/prospectYears";
import {
  DEPARTURES, ROSTER_GROUPS, WANT_LABEL, fetchPortalBoard, fetchPortalLeaving, fetchPortalLocks, fetchPortalManual, fetchPortalStats, fetchPortalTargets, fetchPortalTeamPage,
  manualStands, sortRecommendations, starsWithLocks, teamRecommendations,
} from "../utils/portalData";
import { SUB_TABS, inSubTab } from "../utils/subPositions";
import { STATE_ABBR, stateName } from "../utils/highSchoolMatch";
import StateShape from "../components/StateShape";
import { FBS_CONFERENCES, buildPortalTeams, portalTeamSlug } from "../utils/portalTeams";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { STAT_COLUMNS } from "../utils/portalStats";
import PortalShell, { usePortalRail } from "../components/portal/PortalShell";
import PortalVideo, { usePortalVideo } from "../components/portal/PortalVideo";
import TeamIncoming, { leadGraphic, useIncoming } from "../components/portal/TeamIncoming";
import { COMMITS_DOC, commitNoteAt, joinNames, teamPortalSummary } from "../utils/portalCommits";
import { classOf } from "../utils/portalPress";
import { leavingText } from "../utils/portalLeaving";
import { averageGradesFor } from "../utils/communityGrades";
import { classSlugs, draftEligible, groupKey, isFirstRound, nextSchool, nextYearRoster, withSpecialists } from "../utils/rosterYear";
import TeamTargets from "../components/portal/TeamTargets";
import PortalDirectory from "../components/portal/PortalDirectory";
import { loadPortalNewsBoard } from "../utils/portalNews";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const INK = "#0f1b2d";
const SEASON = activePortalSeason();
const NEXT_SEASON = SEASON + 1;
const GROUPS = withSpecialists(ROSTER_GROUPS);
const CONF_LABEL = { "Big 10": "Big Ten", "Pac 12": "Pac-12", AAC: "American", CUSA: "Conference USA", Independent: "Independents" };
// Localhost-only preview of the Targets tab with 3 sample targets (?demo=1).
// The same switch fills the Transfers tab with a made-up class (below, all).
// Localhost ?demo=1: a school whose sample class is these players only (user,
// 2026-12-27, to see the layout). In memory; they haven't committed anywhere.
const DEMO_CLASS = { "florida-state": ["marcus-stokes-2027-qb", "jett-jefferson-2027-db"] };
const DEMO_TARGETS = typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname) && new URLSearchParams(window.location.search).has("demo");
// The board shows this many at first, the rest behind "Show all" (user,
// 2026-12-27: the whole portal was a 4.5 MB page for Google to read).
const BOARD_FIRST = 200;

const POSITIONS = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB", "K", "P"];
const POSITION_PLURAL = {
  QB: "Quarterback", RB: "Running Back", WR: "Wide Receiver", TE: "Tight End", OL: "Offensive Line",
  EDGE: "Edge Rusher", DL: "Defensive Line", LB: "Linebacker", DB: "Defensive Back", K: "Kicker", P: "Punter",
};
const STAR_OPTIONS = ["6★", "5★", "4★", "3★", "2★"];
// Text on a fill: ink on a light one (a white or gold Color2), else white.
function inkOn(hex) {
  const m = String(hex || "").replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return "#fff";
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? INK : "#fff";
}
const eligLabel = (n) => (n === 1 ? "1 Season Left" : `${n} Seasons Left`);

// Seasons-left chip colors: plenty left is green, one left is gold.
const ELIG_COLOR = (n) => (n >= 3 ? "#2e7d32" : n === 2 ? BLUE : n === 1 ? "#c77700" : "#8a97ab");

const MOBILE_SORTS = [
  ["Stars:desc", "Stars"],
  ["Elig:desc", "Most Eligibility"],
  ["Player:asc", "Name"],
];
// Status: everyone this cycle, still in the portal, or committed. A player who
// withdrew isn't on the board (user, 2027-01-01) — only in the updates feed.
const STATUSES = [["", "All"], ["uncommitted", "Uncommitted"], ["committed", "Committed"]];
// The updates feed's move types.
const MOVES = [["", "All Moves"], ["entered", "Entered"], ["committed", "Committed"], ["withdrew", "Withdrew"]];
const MOVE_STYLE = {
  entered: { label: "Entered", color: BLUE, bg: "#eaf1ff" },
  committed: { label: "Committed", color: "#2e7d32", bg: "#e8f5e9" },
  withdrew: { label: "Withdrew", color: "#8a5a00", bg: "#fff4dd" },
};
// "Today", "Yesterday", or "Wednesday, Nov 12" — the updates feed's day headers.
function dayLabel(ms) {
  const d = new Date(ms);
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

// Home state as its two-letter code ("TX"); the high school is in its
// tooltip and the search.
const stateCode = (p) => STATE_ABBR[p.State] || p.State || "";

// The From / To logo columns (desktop).
const FROM_TO_W = 52;

const toMs = (ts) => (ts?.toMillis ? ts.toMillis() : ts?.toDate ? ts.toDate().getTime() : ts instanceof Date ? ts.getTime() : Number(ts) || 0);
const fmtDate = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—");
const fullName = (p) => `${p.First || ""} ${p.Last || ""}`.trim();

// This cycle's portal players — cached for the session, so moving between
// the board, the updates and team pages doesn't read them again.
let portalPromise = null;
function fetchPortalPlayers() {
  if (!portalPromise) {
    portalPromise = Promise.all([
      getDocs(query(collection(db, "players"), where("InPortal", "==", true))),
      getDocs(query(collection(db, "players"), where("PortalCycle", "==", String(SEASON)))),
    ]).then(([inSnap, outSnap]) => {
      const byId = new Map();
      inSnap.docs.forEach((d) => byId.set(d.id, { id: d.id, ...d.data() }));
      outSnap.docs.forEach((d) => { if (!byId.has(d.id)) byId.set(d.id, { id: d.id, ...d.data() }); });
      return [...byId.values()];
    }).catch((e) => { portalPromise = null; throw e; });
  }
  return portalPromise;
}

// Every FBS team by portal slug: compSnapshots/_cfbTeams (one read), or one
// schools query by conference before that doc exists. Cached for the session.
let teamsPromise = null;
function fetchPortalTeams() {
  if (!teamsPromise) {
    teamsPromise = (async () => {
      const snap = await getSiteSnapshot("_cfbTeams");
      if (snap?.teams) return snap.teams;
      const live = await getDocs(query(collection(db, "schools"), where("Conference", "in", FBS_CONFERENCES)));
      return buildPortalTeams(live.docs.map((d) => d.data()));
    })().catch((e) => { console.error("Portal teams load error:", e); teamsPromise = null; return {}; });
  }
  return teamsPromise;
}

function useIsMobile() {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  useEffect(() => {
    const h = () => setM(window.innerWidth < 768);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return m;
}

// A roster chip's face (user, 2026-11-17: headshots on the roster): ESPN's
// college headshot by his CFBD id (the same as ESPN's), else the team's
// logo (user, 2026-11-17), else his initials in the team color. Module
// level, so its fallback survives re-renders.
// muted: off the roster (grey); dashed: in the portal.
const espnHeadshot = (id) => (id && /^\d+$/.test(String(id)) ? `https://a.espncdn.com/i/headshots/college-football/players/full/${id}.png` : "");
function RosterFace({ id, name, size, color, logo = "", muted = false, dashed = false }) {
  const [ok, setOk] = useState(true);
  const [logoOk, setLogoOk] = useState(true);
  useEffect(() => { setOk(true); }, [id]);
  useEffect(() => { setLogoOk(true); }, [logo]);
  const src = ok ? espnHeadshot(id) : "";
  const initials = String(name || "").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <div style={{
      width: size, height: size, flexShrink: 0, borderRadius: 9, overflow: "hidden", boxSizing: "border-box",
      background: muted ? "#e3e7ec" : `color-mix(in srgb, ${color} 12%, #fff)`, border: dashed ? "2px dashed #c77700" : `2px solid ${muted ? "#c3cad4" : color}`,
      display: "flex", alignItems: "flex-end", justifyContent: "center",
    }}>
      {src
        ? <img src={src} alt="" loading="lazy" onError={() => setOk(false)} style={{ width: "135%", maxWidth: "none", height: "auto", flexShrink: 0, filter: muted ? "grayscale(1)" : "none" }} />
        : logo && logoOk
          ? <img src={logo} alt="" loading="lazy" onError={() => setLogoOk(false)} style={{ alignSelf: "center", width: "72%", height: "72%", objectFit: "contain", filter: muted ? "grayscale(1)" : "none", opacity: muted ? 0.6 : 1 }} />
          : <span style={{ alignSelf: "center", fontWeight: 900, fontSize: Math.round(size * 0.34), color: muted ? "#8a97ab" : color }}>{initials}</span>}
    </div>
  );
}

// One line of text at the biggest size that fits its box (max → min px):
// the player card's stacked first / last name (user, 2026-11-17).
function FitLine({ text, max, min = 12, style }) {
  const ref = useRef(null);
  const [size, setSize] = useState(max);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      let s = max;
      el.style.fontSize = `${s}px`;
      while (s > min && el.scrollWidth > el.clientWidth) { s -= 1; el.style.fontSize = `${s}px`; }
      setSize(s);
    };
    fit();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [text, max, min]);
  return <div ref={ref} style={{ ...style, fontSize: size, whiteSpace: "nowrap", overflow: "hidden" }}>{text}</div>;
}

// embedded (Portal News's Latest Moves tab — pages/PortalNews.jsx, at
// /portal/news/updates): the updates feed alone — its move filters and the
// feed — inside that page's own layout; no hero, rails or SEO tags here.
export default function TransferPortal({ view = "board", embedded = false }) {
  const isUpdates = view === "updates";
  const { isAdmin } = useIsAdmin();
  const { on: portalBeta } = usePortalBeta();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const { position: posParam, tab: tabParam, year: yearParam } = useParams();
  const [params, setParams] = useSearchParams();
  const position = POSITIONS.includes(String(posParam || "").toUpperCase()) ? String(posParam).toUpperCase() : "";
  const sub = SUB_TABS[position]?.some(([k]) => k === params.get("sub")) ? params.get("sub") : "";
  const status = STATUSES.some(([k]) => k && k === params.get("status")) ? params.get("status") : "";
  // Not a position: a team (/portal/ohio-state). An unknown one goes back to
  // the full portal once the teams are in.
  const teamSlug = posParam && !position ? String(posParam).toLowerCase() : "";
  const [teams, setTeams] = useState(null);
  useEffect(() => { let c = false; fetchPortalTeams().then((t) => { if (!c) setTeams(t); }); return () => { c = true; }; }, []);
  const team = teamSlug && teams ? teams[teamSlug] || null : null;
  useEffect(() => {
    if ((teamSlug && teams && !teams[teamSlug]) || (position && tabParam)) navigate("/portal", { replace: true });
  }, [teamSlug, teams, position, tabParam, navigate]);
  const TEAM_TABS = [["", "Transfers"], ["targets", "Targets"], ["roster", "Depth Chart"]];
  const teamTab = TEAM_TABS.some(([k]) => k && k === tabParam) ? tabParam : "";
  const isTeam = !!teamSlug;
  // The depth chart a season ahead (/roster/2028). Any other year → /roster.
  const isNext = teamTab === "roster" && yearParam === String(NEXT_SEASON);
  const rosterSeason = isNext ? NEXT_SEASON : SEASON;
  const tabPath = `${teamTab}${isNext ? `/${NEXT_SEASON}` : ""}`;
  useEffect(() => {
    if (teamSlug && yearParam && !isNext) navigate(`/portal/${teamSlug}${teamTab ? `/${teamTab}` : ""}`, { replace: true });
  }, [teamSlug, yearParam, isNext, teamTab, navigate]);
  // An old team tab: Team Needs is part of Targets now (user, 2026-12-27);
  // activity / additions / losses → Transfers.
  useEffect(() => {
    if (teamSlug && tabParam && !TEAM_TABS.some(([k]) => k === tabParam)) {
      navigate(`/portal/${teamSlug}${tabParam === "needs" ? "/targets" : ""}`, { replace: true });
    }
  }, [teamSlug, tabParam, navigate]); // eslint-disable-line react-hooks/exhaustive-deps

  const [real, setReal] = useState(null); // null = loading
  const [board, setBoard] = useState(null); // { entries, stars } — null = loading
  const [locks, setLocks] = useState({});
  const [manual, setManual] = useState({}); // the admin's manual portal entries (config/portalManual)
  // The quick player card: what the clicked row knows, plus his team-page
  // row (high school, recruiting, college stops, 2026 stats —
  // server/portal/public.js) found by pool id on his old school's page.
  const [card, setCard] = useState(null);
  const [cardRow, setCardRow] = useState(undefined); // undefined = looking
  // The page behind holds still while the card is open.
  const cardOpen = !!card;
  useEffect(() => {
    if (!cardOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [cardOpen]);
  useEffect(() => {
    if (!card) return undefined;
    if (card.row) { setCardRow(card.row); return undefined; }
    if (!card.poolId || !card.from) { setCardRow(null); return undefined; }
    let c = false;
    setCardRow(undefined);
    fetchPortalTeamPage(portalTeamSlug(card.from))
      .then((d) => { if (!c) setCardRow((d?.roster || []).find((r) => String(r.id) === String(card.poolId)) || null); })
      .catch(() => { if (!c) setCardRow(null); });
    return () => { c = true; };
  }, [card]);
  // His career path the way the player page draws it (PlayerEligibilityInfo
  // useCareerPath): a We-Draft player's own record, else one put together
  // from the team-page row — college stops, high school, recruiting; his
  // CFBD id doubles as ESPN's (national awards, hometown).
  const careerPlayer = useMemo(() => {
    if (!card || cardRow === undefined) return null;
    if (card.doc) return card.doc;
    const r = cardRow || {};
    if (r.hsRow) {
      return { School: card.to || "", HighSchool: r.hs || "", State: r.st || "", RecruitStars: r.rs, RecruitRank: r.rr, RecruitYear: String(SEASON), Eligible: String(SEASON + 3) };
    }
    const next = card.status === "committed" && card.to && card.to !== card.from ? card.to : "";
    const cp = r.cp || [];
    return {
      School: next || card.from || "", CareerStops: cp.map(([From, To, School]) => ({ School, From, To })),
      HighSchool: r.hs?.[0] || "", State: r.hs?.[2] || card.st || "", RecruitStars: r.rs, RecruitRank: r.rr,
      RecruitYear: cp[0]?.[0] ? String(cp[0][0]) : "", InPortal: card.status === "uncommitted",
      // Leaving for the draft / out of eligibility: his college years end
      // this season (no "Present").
      Eligible: String(Number(currentDraftClass()) + (card.fate === "n" || card.fate === "x" ? -1 : 1)),
    };
  }, [card, cardRow]);
  const career = useCareerPath(careerPlayer, card?.poolId ? String(card.poolId) : "", null);
  // Headshot: We-Draft's own (playerPhotos), else ESPN's college one.
  const wdShot = useHeadshot(card?.wd || "");
  const [espnShot, setEspnShot] = useState(true);
  useEffect(() => { setEspnShot(true); }, [card]);
  useEffect(() => {
    if (!card) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setCard(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card]);

  const [states, setStates] = useState([]);
  const [eligs, setEligs] = useState([]);
  const [confs, setConfs] = useState([]);
  const [starPicks, setStarPicks] = useState([]);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState("Stars");
  const [showAll, setShowAll] = useState(false); // past the board's first BOARD_FIRST
  const [showUnrated, setShowUnrated] = useState(false); // the board's "Show more" (unrated FCS players)
  const [sortOrder, setSortOrder] = useState("desc");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [railConf, setRailConf] = useState(""); // the side rail's conference ("" = all FBS)
  // A position board's Stats view (user, 2026-11-18): ?view=stats, on the
  // main portal's position pages only, where the position keeps stats (no
  // OL). The stats doc is read only once it opens.
  const statCols = position && !teamSlug && !isUpdates ? STAT_COLUMNS[position] || null : null;
  const statsView = !!statCols && params.get("view") === "stats";
  const [stats, setStats] = useState(null); // null = not loaded
  const [statSort, setStatSort] = useState({ i: -1, dir: "desc" }); // -1 = the position's default
  useEffect(() => {
    if (!statsView || stats) return undefined;
    let c = false;
    fetchPortalStats().then((d) => { if (!c) setStats(d); }).catch(() => { if (!c) setStats({ season: null, rows: {} }); });
    return () => { c = true; };
  }, [statsView, stats]);
  useEffect(() => { setStatSort({ i: -1, dir: "desc" }); }, [position]);
  const move = MOVES.some(([k]) => k && k === params.get("move")) ? params.get("move") : "";

  // This cycle's portal — everyone tagged with it, plus anyone still in the
  // portal from before the tag existed — the board snapshot (the CFBD
  // portal's other entries + stars) and the admin's locks.
  useEffect(() => {
    let cancelled = false;
    fetchPortalPlayers()
      .then((list) => { if (!cancelled) setReal(list); })
      .catch((e) => { console.error("Transfer portal load error:", e); if (!cancelled) setReal([]); });
    fetchPortalBoard()
      .then((b) => { if (!cancelled) setBoard(b); })
      .catch((e) => { console.error("Transfer portal board error:", e); if (!cancelled) setBoard({ entries: [], stars: {} }); });
    fetchPortalLocks().then((l) => { if (!cancelled) setLocks(l); }).catch(() => {});
    fetchPortalManual().then((m) => { if (!cancelled) setManual(m); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // A team's own snapshot (roster, signees, needs, sim targets) and the
  // admin's recommendations (not on the depth chart).
  const [teamPage, setTeamPage] = useState(undefined); // undefined = loading, null = not built
  const [recs, setRecs] = useState(null);
  const needsTeamPage = !!teamSlug;
  useEffect(() => {
    if (!needsTeamPage) return undefined;
    let c = false;
    setTeamPage(undefined);
    fetchPortalTeamPage(teamSlug).then((d) => { if (!c) setTeamPage(d); }).catch(() => { if (!c) setTeamPage(null); });
    return () => { c = true; };
  }, [needsTeamPage, teamSlug]);
  // The depth charts' "Likely in the NFL" (user, 2026-12-30): this season's
  // draft prospects with a first-round community grade, by page slug.
  // undefined = loading: the chart shows
  // at once, and they move when the grades arrive.
  // Every school's confirmed departures, for where this one ranks.
  const [leavingCounts, setLeavingCounts] = useState(null);
  useEffect(() => {
    if (teamTab !== "roster" || isNext) return undefined;
    let c = false;
    fetchPortalLeaving().then((d) => { if (!c) setLeavingCounts(d); }).catch(() => {});
    return () => { c = true; };
  }, [teamTab, isNext]);
  // The school whose "All Teams" list is open (another school starts closed).
  const [allTeamsAt, setAllTeamsAt] = useState("");
  const [firstRounders, setFirstRounders] = useState(undefined);
  useEffect(() => {
    if (teamTab !== "roster" || !teamPage) return undefined;
    let c = false;
    setFirstRounders(undefined);
    (async () => {
      const slugs = classSlugs(teamPage.roster || [], SEASON);
      const found = [];
      for (let i = 0; i < slugs.length; i += 30) {
        found.push(...(await getDocs(query(collection(db, "players"), where("Slug", "in", slugs.slice(i, i + 30))))).docs);
      }
      const grades = await averageGradesFor(found.map((d) => d.id));
      return new Set(found.filter((d) => isFirstRound(grades[d.id])).map((d) => d.data().Slug));
    })().then((s) => { if (!c) setFirstRounders(s); })
      .catch((e) => { console.error("Community grades load error:", e); if (!c) setFirstRounders(new Set()); });
    return () => { c = true; };
  }, [teamTab, teamPage]);
  useEffect(() => {
    if (!teamSlug || teamTab === "roster") return undefined;
    let c = false;
    fetchPortalTargets().then(async (d) => {
      // Localhost preview (?demo=1, user 2026-11-21): the sim's top 3 for
      // this team join as admin picks, in memory only — nothing is saved,
      // and it never runs on the live site.
      if (DEMO_TARGETS) {
        const sim = (await getDoc(doc(db, "offseason", "portalSimTargets")).catch(() => null))?.data()?.teams?.[teamSlug] || [];
        const pick = sim.filter((t) => d.teams?.[teamSlug]?.[t.id] == null).slice(0, 3);
        d = {
          ...d,
          teams: { ...d.teams, [teamSlug]: { ...(d.teams?.[teamSlug] || {}), ...Object.fromEntries(pick.map((t) => [t.id, 0])) } },
          players: { ...d.players, ...Object.fromEntries(pick.map((t) => [t.id, { n: t.n, pos: t.pos, sub: t.sub, from: t.from, s: t.s, e: t.e, ht: t.ht, wt: t.wt, st: t.st, slug: t.slug }])) },
        };
      }
      if (!c) setRecs(d);
    }).catch(() => { if (!c) setRecs({ teams: {}, players: {} }); });
    return () => { c = true; };
  }, [teamSlug, teamTab]);

  // The admin's manual entries that stand (utils/portalData.js precedence):
  // not a We-Draft player with his own portal record, and not one CFBD
  // already has committed while the entry doesn't.
  const manualEff = useMemo(() => {
    const liveWd = new Set((real || []).map((p) => p.id));
    const cfbdById = new Map((board?.entries || []).filter((e) => e.id).map((e) => [String(e.id), e]));
    return Object.entries(manual || {}).map(([key, m]) => ({ key, ...m }))
      .filter((m) => !(m.wd && liveWd.has(m.wd)) && manualStands(m, m.pid ? cfbdById.get(String(m.pid)) : null));
  }, [manual, real, board]);

  const all = useMemo(() => {
    const stars = board?.stars || {};
    // We-Draft players: their own records (live).
    const mine = (real || []).filter((p) => isAdmin || !isUnreleasedYear(p.Eligible)).map((p) => {
      const left = seasonsLeft(p, SEASON);
      const withdrawn = !p.InPortal && !!p.PortalWithdrawnAt;
      const committed = !p.InPortal && !withdrawn;
      const [poolId, built] = stars[p.id] || [];
      return {
        ...p,
        status: p.InPortal ? "uncommitted" : withdrawn ? "withdrawn" : "committed",
        committed,
        withdrawn,
        // Withdrawn: still at their school — the same school both ways.
        from: committed ? (p.PriorSchool || "") : (p.PortalOriginalSchool || p.School || ""),
        to: committed || withdrawn ? (p.School || "") : "",
        committedMs: committed ? toMs(p.PortalCommittedAt) : 0,
        withdrawnMs: withdrawn ? toMs(p.PortalWithdrawnAt) : 0,
        elig: left ? left.n : null,
        eligEst: !!left?.est,
        enteredMs: toMs(p.PortalEnteredAt),
        HeightInches: parseHeight(p.Height),
        stars: starsWithLocks(locks, { id: poolId, wdId: p.id, stars: built }),
        poolId: poolId || null,
      };
    });
    // The admin's manual entries (they replace CFBD's row for the player).
    const covered = new Set(manualEff.filter((m) => m.pid).map((m) => String(m.pid)));
    const entered = manualEff.map((m) => {
      const sp = String(m.n || "").split(" ");
      const status = m.st === "c" ? "committed" : m.st === "w" ? "withdrawn" : "uncommitted";
      return {
        id: `man:${m.key}`, First: sp[0] || "", Last: sp.slice(1).join(" "), Position: m.pos || "", SubPosition: m.sub || "", Slug: m.slug || "",
        State: m.state || "", Weight: m.wt || "", HeightInches: m.ht || null,
        status, committed: status === "committed", withdrawn: status === "withdrawn", from: m.from || "", to: m.st === "u" ? "" : m.to || "",
        committedMs: m.st === "c" ? m.cd || 0 : 0, withdrawnMs: m.st === "w" ? m.cd || 0 : 0, enteredMs: m.d || 0,
        elig: m.e ?? null, eligEst: false, stars: starsWithLocks(locks, { id: m.pid, wdId: m.wd, stars: m.s }), poolId: m.pid || null, wd: m.wd || "",
      };
    });
    // Everyone else in the CFBD portal (server/portal/public.js _portal_board).
    const theirs = (board?.entries || []).filter((e) => !(e.id && covered.has(String(e.id)))).map((e) => {
      const sp = String(e.n || "").split(" ");
      const status = e.st === "u" ? "uncommitted" : e.st === "w" ? "withdrawn" : "committed";
      return {
        id: `cfbd:${e.k}`, First: sp[0] || "", Last: sp.slice(1).join(" "), Position: e.pos || "", SubPosition: e.sub || "", Slug: "",
        State: e.state || "", Weight: e.wt || "", HeightInches: e.ht || null,
        status, committed: status === "committed", withdrawn: status === "withdrawn", from: e.from || "", to: e.st === "u" ? "" : e.to || "",
        committedMs: status === "committed" ? e.d || 0 : 0, withdrawnMs: status === "withdrawn" ? e.d || 0 : 0, enteredMs: e.d || 0,
        elig: e.e ?? null, eligEst: false,
        stars: starsWithLocks(locks, { id: e.id, stars: e.s }), poolId: e.id || null, statId: e.sid || null,
        // An FCS player the admin hasn't given transfer stars: behind the
        // board's "Show more" (server/portal/public.js x).
        unrated: !!e.x,
      };
    });
    const list = [...mine, ...entered, ...theirs];
    if (DEMO_TARGETS && team) {
      // Localhost ?demo=1: a class for this team, in memory only — We-Draft
      // players in the portal, plus a few who aren't on We-Draft.
      const open = list.filter((p) => p.status === "uncommitted" && p.from !== team.School);
      const named = DEMO_CLASS[teamSlug];
      const pick = new Set(named ? open.filter((p) => named.includes(p.Slug)) : [...open.filter((p) => p.Eligible).sort((a, b) => (b.stars || 0) - (a.stars || 0)).slice(0, 14), ...open.filter((p) => !p.Eligible && !p.unrated && p.stars >= 3).slice(0, 3)]);
      return list.map((p) => (pick.has(p) ? { ...p, status: "committed", committed: true, to: team.School, committedMs: Date.now() } : p));
    }
    return list;
  }, [real, board, locks, isAdmin, manualEff, team, teamSlug]);

  // Previous and new schools: logos and conferences.
  const schools = useSchools(all.flatMap((p) => [p.from, p.to]));
  const confOf = (p) => schools[p.from]?.Conference || "";

  // Filter options from who's in the portal.
  const stateOptions = useMemo(() => [...new Set(all.map((p) => p.State).filter(Boolean))].sort(), [all]);
  const eligOptions = useMemo(() => [...new Set(all.map((p) => p.elig).filter((n) => n != null))].sort((a, b) => b - a).map(eligLabel), [all]);
  const confOptions = [...new Set(all.map(confOf).filter(Boolean))].sort();

  const inFilters = (p, { skipPos = false, skipStatus = false, withUnrated = showUnrated } = {}) => {
    // Withdrew: not in the portal, so not on the board.
    if (p.withdrawn) return false;
    // Unrated FCS players: only after "Show more", or when searched by name.
    if (p.unrated && !withUnrated && !search.trim()) return false;
    if (!skipStatus && status && p.status !== status) return false;
    if (!skipPos && position && p.Position !== position) return false;
    if (!skipPos && sub && !inSubTab(p, position, sub)) return false;
    if (states.length && !states.includes(p.State)) return false;
    if (eligs.length && !(p.elig != null && eligs.includes(eligLabel(p.elig)))) return false;
    if (confs.length && !confs.includes(confOf(p))) return false;
    if (starPicks.length && !starPicks.includes(`${p.stars}★`)) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (![fullName(p), p.from, p.to, p.HighSchool].some((x) => String(x || "").toLowerCase().includes(q))) return false;
    }
    return true;
  };

  // The board's sort (column headers), reused by the team tables.
  const sortRows = (input) => {
    const list = [...input];
    const dir = sortOrder === "asc" ? 1 : -1;
    const cmp = {
      Stars: (a, b) => (a.stars || 0) - (b.stars || 0),
      // Uncommitted first, then committed (by school).
      Status: (a, b) => (["uncommitted", "committed"].indexOf(a.status) - ["uncommitted", "committed"].indexOf(b.status)) || (a.to || "").localeCompare(b.to || ""),
      Elig: (a, b) => (a.elig ?? -1) - (b.elig ?? -1),
      Entered: (a, b) => a.enteredMs - b.enteredMs,
      From: (a, b) => (a.from || "").localeCompare(b.from || ""),
      Position: (a, b) => POSITIONS.indexOf(a.Position) - POSITIONS.indexOf(b.Position),
      Player: (a, b) => (a.Last || "").localeCompare(b.Last || "") || (a.First || "").localeCompare(b.First || ""),
      State: (a, b) => (stateCode(a) || "~").localeCompare(stateCode(b) || "~"),
      Height: (a, b) => (a.HeightInches || 0) - (b.HeightInches || 0),
      Weight: (a, b) => (Number(a.Weight) || 0) - (Number(b.Weight) || 0),
    }[sortKey];
    // Ties: most stars, then most eligibility, then newest.
    return list.sort((a, b) => dir * cmp(a, b) || (b.stars || 0) - (a.stars || 0) || (b.elig ?? -1) - (a.elig ?? -1) || b.enteredMs - a.enteredMs);
  };
  const shown = useMemo(() => sortRows(all.filter((p) => inFilters(p))),
    [all, position, sub, status, states, eligs, confs, starPicks, search, sortKey, sortOrder, schools, showUnrated]); // eslint-disable-line react-hooks/exhaustive-deps
  // How many more "Show more" would add under the current filters.
  const unratedHidden = useMemo(() => (showUnrated ? 0 : all.filter((p) => p.unrated && inFilters(p, { withUnrated: true })).length),
    [all, position, sub, status, states, eligs, confs, starPicks, search, schools, showUnrated]); // eslint-disable-line react-hooks/exhaustive-deps

  // Counts per position under the other filters (the pills show them).
  const posCounts = useMemo(() => {
    const c = {};
    all.filter((p) => inFilters(p, { skipPos: true })).forEach((p) => { c[p.Position] = (c[p.Position] || 0) + 1; });
    return c;
  }, [all, status, states, eligs, confs, starPicks, search, schools, showUnrated]); // eslint-disable-line react-hooks/exhaustive-deps

  // Counts per status under the other filters (the status pills show them).
  const statusCounts = useMemo(() => {
    const list = all.filter((p) => inFilters(p, { skipStatus: true }));
    const c = { "": list.length, uncommitted: 0, committed: 0 };
    list.forEach((p) => { c[p.status] += 1; });
    return c;
  }, [all, position, sub, states, eligs, confs, starPicks, search, schools, showUnrated]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSort = (k) => {
    if (sortKey === k) setSortOrder((o) => (o === "asc" ? "desc" : "asc"));
    else { setSortKey(k); setSortOrder(["Stars", "Elig", "Entered", "Height", "Weight"].includes(k) ? "desc" : "asc"); }
  };
  const activeFilters = states.length + eligs.length + confs.length + starPicks.length;
  const reset = () => { setStates([]); setEligs([]); setConfs([]); setStarPicks([]); setSearch(""); setParam("status", ""); };
  const setParam = (key, v) => { const n = new URLSearchParams(params); if (v) n.set(key, v); else n.delete(key); setParams(n, { replace: true }); };
  const setSub = (k) => setParam("sub", k);

  const loading = real === null || board === null;
  const posLabel = position ? (sub || POSITION_PLURAL[position]) : "";
  const statusLabel = STATUSES.find(([k]) => k === status)?.[1];
  const title = `${SEASON} ${posLabel ? `${posLabel} ` : ""}Transfer Portal${status ? ` · ${statusLabel}` : ""}`;

  // Every move this cycle, newest first — the updates feed and Latest Moves.
  // Unrated FCS players only when they commit to an FBS school (that team's
  // news); their other moves stay off the feed.
  const moves = useMemo(() => all.flatMap((p) => (p.unrated && !(p.committed && teams?.[portalTeamSlug(p.to)]) ? [] : [
    p.enteredMs && { kind: "entered", ms: p.enteredMs, p },
    p.committed && p.committedMs && { kind: "committed", ms: p.committedMs, p },
    p.withdrawn && p.withdrawnMs && { kind: "withdrew", ms: p.withdrawnMs, p },
  ].filter(Boolean))).sort((a, b) => b.ms - a.ms), [all, teams]);

  // ── Headers: the CFB team page's hero (TeamPage.js HeroCard) — a
  // color1 → color2 sweep under a dark overlay, drifting stripes and a
  // breathing spotlight, a faded mark off the right, logo | name | buttons
  // (user, 2026-11-18). The board's runs in site blue / gold with the
  // portal mark; a team's in its colors. The counts that used to sit under
  // it were dropped — the status pills and the side rail already say them.
  // to: the team page — the logo and the big name link there (user,
  // 2026-11-18: they replace the old Team Page button).
  // titleTag: the depth chart tab's h1 is its own heading (below), so its hero name is a div.
  const win = [portalWindow()].find((w) => w && w.state !== "closed") || null;
  // One slim size on every /portal page (user, 2026-12-30), Portal News
  // included (utils/portalWindow.js HERO_H); the transfer window is a line in it.
  const heroShell = ({ c1, c2, mark, watermark, title: h, sub, links, team: simTeam = "", school = "", to, toLabel }) => (
    <div style={{
      position: "relative", overflow: "hidden", boxSizing: "border-box", minHeight: isMobile ? HERO_H.phone : HERO_H.desktop, display: "flex", alignItems: "center",
      borderRadius: "14px", border: `2px solid ${c2}`, marginBottom: isMobile ? "10px" : "14px", boxShadow: "0 10px 28px rgba(0,0,0,0.22)", padding: isMobile ? "10px 12px" : "8px 22px",
      background: ["linear-gradient(rgba(0,0,0,0.38), rgba(0,0,0,0.38))", `linear-gradient(120deg, ${c1} 0%, ${c1} 40%, ${c2} 100%)`].join(", "),
    }}>
      <div aria-hidden="true" style={{ position: "absolute", inset: "-20%", zIndex: 0, pointerEvents: "none", background: "repeating-linear-gradient(115deg, rgba(255,255,255,0.05) 0px, rgba(255,255,255,0.05) 2px, transparent 2px, transparent 40px)", animation: "tpHeroDrift 18s linear infinite" }} />
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none", background: "radial-gradient(circle at 20% 30%, rgba(255,255,255,0.18), transparent 55%)", animation: "tpHeroSpotlight 5s ease-in-out infinite" }} />
      {watermark && !isMobile && <img src={watermark} alt="" aria-hidden="true" style={{ position: "absolute", top: "50%", right: "-4%", transform: "translateY(-50%)", width: "60%", maxWidth: "560px", maxHeight: "170%", objectFit: "contain", opacity: 0.14, zIndex: 0, pointerEvents: "none" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />}
      <div style={{ position: "relative", zIndex: 1, flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: isMobile ? "10px" : "18px" }}>
        {mark && (() => {
          const size = isMobile ? 46 : 80;
          const img = <img src={mark} alt={to ? toLabel || "" : ""} style={{ display: "block", flexShrink: 0, width: size, height: size, objectFit: "contain", filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.45))" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />;
          return to ? <Link to={to} className="tp-hero-home" title={toLabel} style={{ flexShrink: 0 }}>{img}</Link> : img;
        })()}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ margin: 0, fontWeight: 900, color: "#fff", lineHeight: 1.05, letterSpacing: "0.02em", textTransform: "uppercase", textShadow: "0 2px 8px rgba(0,0,0,0.4)", fontSize: isMobile ? "18px" : "32px", overflowWrap: "break-word" }}>
            {to ? <Link to={to} className="tp-hero-home" title={toLabel} style={{ color: "inherit", textDecoration: "none" }}>{h}</Link> : h}
            {sub && <> <span style={{ display: "block", fontSize: isMobile ? "12px" : "19px", color: "rgba(255,255,255,0.9)", marginTop: 2 }}>{sub}</span></>}
          </h1>
          <div style={{ marginTop: "4px", display: "flex", gap: isMobile ? "2px 10px" : "14px", flexWrap: "wrap", fontSize: isMobile ? "11px" : "12px", fontWeight: 800 }}>
            {links}
            {win && <Link to="/events" title="Draft events calendar" style={{ color: "rgba(255,255,255,0.92)", textDecoration: "none" }}>{isMobile && links ? win.status : `Transfer portal ${win.status.charAt(0).toLowerCase()}${win.status.slice(1)}`}</Link>}
          </div>
        </div>
        {/* The Portal Sim, the portal's "on the clock" button; a small pill on a phone. */}
        {isMobile ? (
          <Link to={`/portalsim${simTeam ? `/${simTeam}` : ""}`} aria-label={school ? `Run ${school} in the Transfer Portal Sim` : "Start the Transfer Portal Sim"} style={{ flexShrink: 0, padding: "8px 12px", borderRadius: 12, background: "#fff", color: inkOn(c1) === "#fff" ? c1 : INK, border: `2px solid ${c2}`, textAlign: "center", textDecoration: "none", fontSize: 11, fontWeight: 900, lineHeight: 1.2, letterSpacing: "0.05em", textTransform: "uppercase" }}>Portal<br />Sim →</Link>
        ) : <PortalSimButton team={simTeam} school={school} c1={c1} c2={c2} />}
      </div>
    </div>
  );
  const heroLink = (to, label) => <Link key={to} to={to} style={{ color: "#fff", textDecoration: "underline", textUnderlineOffset: "3px", textDecorationColor: "rgba(255,255,255,0.5)" }}>{label}</Link>;
  const Hero = heroShell({
    c1: BLUE, c2: GOLD, mark: "/logos/transfer-portal-white.svg", watermark: "",
    title: isUpdates ? <>{SEASON} <span style={{ color: GOLD }}>Portal</span> Updates</> : <>{SEASON} <span style={{ color: GOLD }}>{posLabel || "Transfer"}</span> Portal</>,
    sub: isUpdates ? "Every move, newest first" : isMobile ? "Rankings · Commitments" : "Rankings · Eligibility · Commitments",
    links: isUpdates ? heroLink("/portal", "← Portal board") : null,
  });

  const posPill = (key, label, count) => {
    const active = position === key;
    return (
      <Link key={key || "all"} to={(key ? `/portal/${key.toLowerCase()}` : "/portal") + (() => { const q = new URLSearchParams(); if (status) q.set("status", status); if (statsView && STAT_COLUMNS[key]) q.set("view", "stats"); const t = q.toString(); return t ? `?${t}` : ""; })()} aria-current={active ? "page" : undefined}
        className={"wdb-pill wdb-sel" + (active ? " on" : "")}
        style={{
          flexShrink: 0, display: "inline-flex", alignItems: "center", gap: "6px", padding: isMobile ? "7px 11px" : "7px 13px",
          fontWeight: 900, fontSize: isMobile ? "12px" : "14px", textTransform: "uppercase", letterSpacing: "0.05em", textDecoration: "none",
          border: "2px solid " + GOLD, borderRadius: "10px", background: active ? BLUE : "#fff", color: active ? "#fff" : BLUE, whiteSpace: "nowrap",
          opacity: count === 0 && !active ? 0.55 : 1,
        }}>
        {label}
        {count != null && <span style={{ fontSize: isMobile ? "10px" : "11px", fontWeight: 900, opacity: 0.7 }}>{count}</span>}
      </Link>
    );
  };
  const totalUnderFilters = Object.values(posCounts).reduce((a, b) => a + b, 0);
  const PositionBar = (
    <div style={{ display: "flex", flexWrap: isMobile ? "nowrap" : "wrap", overflowX: isMobile ? "auto" : "visible", gap: isMobile ? "5px" : "6px", justifyContent: isMobile ? "flex-start" : "center", marginBottom: isMobile ? "8px" : "12px", paddingBottom: isMobile ? "2px" : 0 }}>
      {posPill("", "All", loading ? null : totalUnderFilters)}
      {POSITIONS.map((p) => posPill(p, p, loading ? null : posCounts[p] || 0))}
    </div>
  );
  // Status — All / Uncommitted (in the portal, yet to transfer) / Committed.
  const StatusBar = (
    <div role="tablist" aria-label="Portal status" style={{ display: "flex", justifyContent: "center", marginBottom: isMobile ? "8px" : "12px" }}>
      {/* Phones: equal cells across the screen, the count under each
          label — it used to run off the right edge (user, 2026-11-18). */}
      <div style={isMobile
        ? { display: "grid", gridTemplateColumns: `repeat(${STATUSES.length}, minmax(0, 1fr))`, width: "100%", boxSizing: "border-box", padding: "3px", borderRadius: "14px", background: "#fff", border: "1px solid #e3e8ef", gap: "2px" }
        : { display: "inline-flex", padding: "3px", borderRadius: "999px", background: "#fff", border: "1px solid #e3e8ef", gap: "2px" }}>
        {STATUSES.map(([k, label]) => {
          const on = status === k;
          return (
            <button key={k || "all"} type="button" role="tab" aria-selected={on} onClick={() => setParam("status", k)} style={{
              padding: isMobile ? "6px 2px" : "7px 18px", borderRadius: isMobile ? "11px" : "999px", border: "none", cursor: "pointer", fontFamily: "inherit",
              background: on ? BLUE : "transparent", color: on ? "#fff" : BLUE, fontWeight: 900, fontSize: isMobile ? "10px" : "13px",
              textTransform: "uppercase", letterSpacing: isMobile ? "0.02em" : "0.05em", whiteSpace: "nowrap", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis",
              ...(isMobile ? { display: "flex", flexDirection: "column", alignItems: "center", lineHeight: 1.2 } : {}),
            }}>
              {label}{!loading && <span style={{ marginLeft: isMobile ? 0 : "6px", opacity: 0.7, fontSize: "11px" }}>{statusCounts[k]}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
  const SubBar = SUB_TABS[position] && (
    <div style={{ display: "flex", gap: "6px", justifyContent: isMobile ? "flex-start" : "center", marginBottom: isMobile ? "8px" : "12px", flexWrap: "wrap" }}>
      {[["", `All ${position}`], ...SUB_TABS[position].map(([k]) => [k, k])].map(([k, text]) => (
        <button key={k || "all"} type="button" onClick={() => setSub(k)} className={"wdb-pill wdb-sel" + (sub === k ? " on" : "")} style={{
          padding: isMobile ? "5px 10px" : "5px 14px", fontWeight: 900, fontSize: isMobile ? "11px" : "13px", textTransform: "uppercase", letterSpacing: "0.05em",
          border: "2px solid " + GOLD, borderRadius: "999px", cursor: "pointer", fontFamily: "inherit", background: sub === k ? GOLD : "#fff", color: sub === k ? "#fff" : BLUE,
        }}>{text}</button>
      ))}
    </div>
  );

  const dropdowns = (
    <>
      <DropdownChecklist title="State" options={stateOptions} selected={states} setSelected={setStates} />
      <DropdownChecklist title="Eligibility" options={eligOptions} selected={eligs} setSelected={setEligs} ordered />
      <DropdownChecklist title="Conference" options={confOptions} selected={confs} setSelected={setConfs} />
      <DropdownChecklist title="Stars" options={STAR_OPTIONS} selected={starPicks} setSelected={setStarPicks} ordered />
    </>
  );
  const searchBox = (
    <input type="search" className="wdb-input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search player, school, high school..." aria-label="Search the portal"
      style={{ border: "2px solid " + GOLD, borderRadius: "8px", padding: "8px 14px", fontWeight: 700, fontSize: isMobile ? "14px" : "13px", color: BLUE, outline: "none", width: isMobile ? undefined : "300px", flex: isMobile ? 1 : undefined, minWidth: 0, boxSizing: "border-box" }} />
  );
  const Filters = isMobile ? (
    <div style={{ marginBottom: "10px" }}>
      <div className="wd-mobile-filter-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "8px" }}>
        <button type="button" onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen} className={"wdb-pill" + (filtersOpen || activeFilters ? " on" : "")}
          style={{ padding: "8px 12px", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.05em", border: "2px solid " + GOLD, borderRadius: "8px", cursor: "pointer", background: filtersOpen || activeFilters ? BLUE : "#fff", color: filtersOpen || activeFilters ? "#fff" : BLUE }}>
          Filters{activeFilters ? ` (${activeFilters})` : ""} {filtersOpen ? "▴" : "▾"}
        </button>
        <select value={`${sortKey}:${sortOrder}`} onChange={(e) => { const [k, o] = e.target.value.split(":"); setSortKey(k); setSortOrder(o); }} aria-label="Sort players" className="wdb-input"
          style={{ border: "2px solid " + GOLD, borderRadius: "8px", padding: "8px 6px", fontWeight: 800, fontSize: "12px", color: BLUE, background: "#fff" }}>
          {MOBILE_SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          {!MOBILE_SORTS.some(([v]) => v === `${sortKey}:${sortOrder}`) && <option value={`${sortKey}:${sortOrder}`}>{sortKey}</option>}
        </select>
      </div>
      {filtersOpen && (
        <div className="wd-mobile-filter-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "8px" }}>
          {dropdowns}
        </div>
      )}
      {StatusBar}
      {PositionBar}
      {SubBar}
      <div style={{ display: "flex", gap: "6px" }}>{searchBox}</div>
      {(activeFilters > 0 || search) && (
        <div style={{ textAlign: "center", marginTop: "4px" }}>
          <button type="button" onClick={reset} style={{ background: "none", border: "none", color: "#777", fontSize: "12px", fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>Reset Filters</button>
        </div>
      )}
    </div>
  ) : (
    <>
      {StatusBar}
      {PositionBar}
      {SubBar}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", justifyContent: "center", marginBottom: "12px" }}>
        {dropdowns}
        {searchBox}
        <button type="button" onClick={reset} style={{ background: "none", border: "none", color: "#999", fontSize: "12px", fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>Reset</button>
      </div>
    </>
  );

  // A player's We-Draft page, when he has a public one (CFBD-only portal
  // players don't; an unreleased class is admin-only).
  const pageOf = (p) => (p?.Slug && (isAdmin || !isUnreleasedSlug(p.Slug)) ? `/player/${p.Slug}` : "");
  // A player's name opens his quick card (user, 2026-11-17) — the profile
  // link lives in the card.
  const openCard = (p, row = null) => setCard({
    n: fullName(p), pos: p.SubPosition && typeof p.SubPosition === "string" && ["OT", "IOL", "CB", "S"].includes(p.SubPosition) ? p.SubPosition : p.Position, s: p.stars, e: p.elig, eEst: p.eligEst,
    ht: p.HeightInches || parseHeight(p.Height), wt: p.Weight, st: stateCode(p), from: p.from, to: p.to, status: p.status, slug: p.Slug,
    poolId: p.poolId || null, row, fate: row?.f || "",
    // A We-Draft player's own record (the board's live rows): his saved
    // career path, accolades and portal / draft status, as on his page.
    doc: p.Eligible && p.id && !String(p.id).includes(":") ? p : null,
    wd: p.Eligible && p.id && !String(p.id).includes(":") ? p.id : row?.wd || "",
  });
  // With a page of his own it's a real link to it (Google follows those,
  // and so do ctrl / middle clicks) that a plain click still opens as the card.
  const NameLink = ({ p, style, hover = true }) => {
    const page = pageOf(p);
    const props = {
      onClick: (e) => { if (page && (e.metaKey || e.ctrlKey || e.shiftKey)) return; e.preventDefault(); e.stopPropagation(); openCard(p); },
      style: { ...style, background: "none", border: "none", padding: 0, margin: 0, cursor: "pointer", fontFamily: "inherit", textAlign: "left", textDecoration: "none" },
      onMouseEnter: hover ? (e) => { e.currentTarget.style.textDecoration = "underline"; } : undefined,
      onMouseLeave: hover ? (e) => { e.currentTarget.style.textDecoration = "none"; } : undefined,
    };
    return page ? <a href={page} {...props}>{fullName(p)}</a> : <button type="button" {...props}>{fullName(p)}</button>;
  };

  // ── Rows ──
  const EligChip = ({ p, small }) => {
    if (p.elig == null) return <div style={{ width: small ? 40 : 58, flexShrink: 0, textAlign: "center", color: "#ccc", fontWeight: 900 }}>—</div>;
    const c = ELIG_COLOR(p.elig);
    return (
      <div title={`${eligLabel(p.elig)} (from ${SEASON})${p.eligEst ? " — estimated from draft class" : ""}`} style={{
        width: small ? 40 : 58, height: small ? 34 : 44, flexShrink: 0, borderRadius: "8px", border: `2px solid ${c}`, background: `color-mix(in srgb, ${c} 9%, #fff)`,
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1,
      }}>
        <span style={{ fontSize: small ? "16px" : "21px", fontWeight: 900, color: c, fontVariantNumeric: "tabular-nums" }}>{p.eligEst ? "~" : ""}{p.elig}</span>
        <span style={{ fontSize: "10px", fontWeight: 900, color: c, letterSpacing: "0.08em", marginTop: "2px" }}>{p.elig === 1 ? "YR" : "YRS"}</span>
      </div>
    );
  };

  // ── Phone rows: one layout for the board, the updates feed, team tabs and
  // Targets.
  //   [From → To]  Name ............................. [Comm]
  //                POS  3 YRS  TX
  //                6'4" · 335 lbs · Oct 20
  // `extra` replaces line three (the feed's move, Targets' reasons), `left`
  // goes before the logos (a Targets rank), `lead` before the chips.
  const pill = (text, color, bg, border) => (
    <span style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", height: "20px", padding: "0 7px", borderRadius: "6px", fontSize: "11px", fontWeight: 900, letterSpacing: "0.04em", color, background: bg, border: border ? `1.5px solid ${border}` : "none", whiteSpace: "nowrap" }}>{text}</span>
  );
  const MobileRow = ({ p, fromMuted, toNode, lead, meta, extra, left }) => {
    const ec = p.elig != null ? ELIG_COLOR(p.elig) : null;
    const facts = [
      p.HeightInches ? formatHeight(p.HeightInches) : "",
      p.Weight ? `${p.Weight} lbs` : "",
      meta,
    ].filter(Boolean);
    return (
      <div className="wdb-row" style={{ display: "flex", alignItems: "center", gap: "10px", padding: "11px 12px", background: "#fff" }}>
        {left}
        <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: "3px", padding: "5px 6px", borderRadius: "10px", background: "#f7f9fc", border: "1px solid #eef1f5" }}>
          <SchoolMark name={p.from} size={26} title={`From ${p.from}`} muted={fromMuted} />
          <span aria-hidden="true" style={{ color: "#b8c2d1", fontWeight: 900, fontSize: "11px" }}>→</span>
          {toNode}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
            <NameLink p={p} style={{ color: INK, fontWeight: 900, fontSize: "16px", lineHeight: 1.15, overflowWrap: "break-word", minWidth: 0 }} />
          </div>
          <div style={{ marginTop: "5px", display: "flex", alignItems: "center", gap: "5px", minWidth: 0, overflow: "hidden" }}>
            {lead}
            {p.Position && pill(p.Position, BLUE, "#eaf1ff")}
            {ec && pill(`${p.eligEst ? "~" : ""}${p.elig} ${p.elig === 1 ? "YR" : "YRS"}`, ec, `color-mix(in srgb, ${ec} 9%, #fff)`, ec)}
            {stateCode(p) && <span style={{ flexShrink: 0, fontSize: "12px", fontWeight: 900, color: "#5b6b84", marginLeft: "1px" }}>{stateCode(p)}</span>}
          </div>
          {extra || (facts.length > 0 && <div style={{ marginTop: "4px", fontSize: "12px", fontWeight: 700, color: "#8a97ab", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{facts.join(" · ")}</div>)}
        </div>
        {p.hideStars ? null : <TransferStars stars={p.stars} size="sm" />}
      </div>
    );
  };

  // A school's logo (its abbreviation when there's no logo on file).
  // muted: the old school once they've committed elsewhere — black and white.
  // An FBS school links to its portal page.
  const SchoolMark = ({ name, size, title: t, muted = false, link = true }) => {
    const logo = schools[name]?.Logo1 || teams?.[portalTeamSlug(name)]?.Logo1;
    const slug = teams && name && teams[portalTeamSlug(name)] ? portalTeamSlug(name) : "";
    const style = { width: size, height: size, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", filter: muted ? "grayscale(1)" : "none", opacity: muted ? 0.6 : 1 };
    const inner = logo
      ? <img src={logo} alt={name} loading="lazy" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
      : name ? <span style={{ fontSize: size > 30 ? "11px" : "9px", fontWeight: 900, color: BLUE }}>{name.slice(0, 3).toUpperCase()}</span> : null;
    return link && slug && slug !== teamSlug
      ? <Link to={`/portal/${slug}`} title={t || name} style={style} onClick={(e) => e.stopPropagation()}>{inner}</Link>
      : <div title={t || name} style={style}>{inner}</div>;
  };
  // Where they're headed: the new school, or a question mark while
  // uncommitted.
  const ToCell = ({ p, size }) => (p.withdrawn && p.to
    ? <SchoolMark name={p.to} size={size} title={`Withdrew — staying at ${p.to}${p.withdrawnMs ? ` (${fmtDate(p.withdrawnMs)})` : ""}`} />
    : p.committed && p.to
    ? <SchoolMark name={p.to} size={size} title={`Committed to ${p.to}${p.committedMs ? ` (${fmtDate(p.committedMs)})` : ""}`} />
    : (
      <div title="Uncommitted" aria-label="Uncommitted" style={{ width: size, height: size, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{
          width: Math.round(size * 0.78), height: Math.round(size * 0.78), borderRadius: "50%", border: "2px dashed #b8c2d1", background: "#f7f9fc",
          display: "flex", alignItems: "center", justifyContent: "center", color: "#8a97ab", fontWeight: 900, fontSize: Math.round(size * 0.42), lineHeight: 1,
        }}>?</span>
      </div>
    ));

  // A column header that doesn't sort (From, To, State — user, 2026-11-17).
  const ColLabel = ({ label, width, title: t }) => (
    // (A <span>-less div keeps its own color: the light header row — wdb-colhead — only recolors buttons.)
    <div title={t} style={{ width, flexShrink: 0, textAlign: "center", color: "#5b6b84", fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.08em", whiteSpace: "nowrap" }}>{label}</div>
  );
  const SortLabel = ({ k, label, width, align = "center", title: t }) => {
    const active = sortKey === k;
    return (
      <button type="button" onClick={() => handleSort(k)} aria-pressed={active} aria-label={`Sort by ${t || label}`} title={t}
        style={{
          ...(width ? { width, flexShrink: 0 } : { flex: 1, minWidth: 0 }), display: "flex", alignItems: "center", gap: "5px",
          justifyContent: align === "left" ? "flex-start" : "center", color: active ? GOLD : "#fff", fontWeight: 900, fontSize: "13px",
          textTransform: "uppercase", letterSpacing: "0.08em", cursor: "pointer", background: "none", border: "none", padding: 0, fontFamily: "inherit", opacity: active ? 1 : 0.72,
        }}>
        <span style={{ whiteSpace: "nowrap" }}>{label}</span>
        <span aria-hidden="true" style={{ fontSize: "10px", opacity: active ? 1 : 0.5 }}>{active ? (sortOrder === "asc" ? "▲" : "▼") : "▲"}</span>
      </button>
    );
  };

  const empty = (
    <div style={{ padding: isMobile ? "36px 18px" : "56px 40px", textAlign: "center", background: "#fff" }}>
      {all.length === 0 ? (
        <>
          <div style={{ fontSize: isMobile ? "18px" : "22px", fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>The portal is quiet</div>
          <div style={{ fontSize: isMobile ? "13px" : "15px", fontWeight: 700, color: "#888", maxWidth: "460px", margin: "0 auto", lineHeight: 1.6 }}>
            No We-Draft players have entered the {SEASON} transfer portal yet. Players show up here as soon as they enter.
          </div>
        </>
      ) : <div style={{ color: "#999", fontStyle: "italic", fontSize: "14px" }}>No players match your filters.</div>}
    </div>
  );

  // A player table (the board's): rows, its title, and which date shows in
  // the last column.
  const renderTable = (every, { title: tt = title, emptyNode = empty, more = null } = {}) => {
    const rows = showAll ? every : every.slice(0, BOARD_FIRST);
    return (
    <div className="wdb-card" style={{ borderRadius: "14px", overflow: "hidden", background: "#fff" }}>
      <div className="wdb-cardhead" style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: "12px", letterSpacing: "0.1em", textTransform: "uppercase" }}>{tt}</div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ color: "rgba(255,255,255,0.75)", fontSize: "11px", fontWeight: 700, whiteSpace: "nowrap" }}>
            {loading ? "" : `${rows.length < every.length ? `Top ${rows.length} of ` : ""}${every.length} player${every.length === 1 ? "" : "s"}`}
          </div>
          {!loading && more}
        </div>
      </div>
      {loading ? <LoadingSpinner label="Loading" size={32} minHeight="240px" /> : isMobile ? (
        <div style={{ maxHeight: "calc(72vh / var(--pz, 1))", overflowY: "auto" }}>
          {rows.length === 0 ? emptyNode : rows.map((p) => (
            <MobileRow key={p.id} p={p} fromMuted={p.committed} toNode={<ToCell p={p} size={26} />} />
          ))}
        </div>
      ) : (
        <div style={{ maxHeight: "820px", overflowY: "auto" }}>
          <div className="wdb-colhead" style={{ position: "sticky", top: 0, zIndex: 10, display: "flex", alignItems: "center", gap: "16px", background: "linear-gradient(135deg, " + BLUE + ", #003d7a)", padding: "12px 20px" }}>
            <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "14px" }}>
              <SortLabel k="Stars" label="Stars" title="Transfer stars" width="70px" />
              <SortLabel k="Elig" label="Elig" title="Seasons of eligibility left" width="58px" />
              <SortLabel k="Position" label="Pos" title="Position" width={POS_COL_W + "px"} />
              <ColLabel label="From" title="Previous school" width={FROM_TO_W + "px"} />
              <ColLabel label="To" title="New school" width={FROM_TO_W + "px"} />
              <SortLabel k="Player" label="Player" align="left" />
            </div>
            <ColLabel label="State" title="Home state" width="62px" />
            <SortLabel k="Height" label="HT" width="56px" />
            <SortLabel k="Weight" label="WT" width="52px" />
          </div>
          {rows.length === 0 ? emptyNode : rows.map((p) => {
            return (
              <div key={p.id} className="wdb-row" style={{ display: "flex", alignItems: "center", gap: "16px", padding: "11px 20px", background: "#fff", transition: "background 0.12s" }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "#f3f8ff"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}>
                <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "14px" }}>
                  <div style={{ width: "70px", flexShrink: 0, display: "flex", justifyContent: "center" }}><TransferStars stars={p.stars} /></div>
                  <EligChip p={p} />
                  <div style={{ width: POS_COL_W + "px", flexShrink: 0 }}>
                    <span style={{ display: "block", fontSize: "14px", fontWeight: 900, color: BLUE, background: "#eaf1ff", padding: "6px 0", textAlign: "center", borderRadius: "6px" }}>{p.Position || "—"}</span>
                  </div>
                  <div style={{ width: FROM_TO_W + "px", flexShrink: 0, display: "flex", justifyContent: "center" }}><SchoolMark name={p.from} size={LOGO_COL_W} title={`From ${p.from}`} muted={p.committed} /></div>
                  <div style={{ width: FROM_TO_W + "px", flexShrink: 0, display: "flex", justifyContent: "center" }}><ToCell p={p} size={LOGO_COL_W} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {/* Long names wrap (as on the board) rather than truncate. */}
                    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "4px 10px", minWidth: 0 }}>
                      <NameLink p={p} hover style={{ color: BLUE, fontWeight: 900, fontSize: "24px", lineHeight: 1.1, overflowWrap: "break-word", minWidth: 0 }} />
                    </div>
                  </div>
                </div>
                <div title={p.HighSchool ? `${p.State}${p.HighSchool ? ` · ${p.HighSchool}` : ""}` : p.State || undefined} style={{ width: "62px", flexShrink: 0, textAlign: "center", fontSize: "19px", fontWeight: 900, color: "#333" }}>{stateCode(p) || "-"}</div>
                <div style={{ width: "56px", flexShrink: 0, textAlign: "center", fontSize: "19px", fontWeight: 900, color: "#333" }}>{p.HeightInches ? formatHeight(p.HeightInches) : (p.Height || "-")}</div>
                <div style={{ width: "52px", flexShrink: 0, textAlign: "center", fontSize: "19px", fontWeight: 900, color: "#333" }}>{p.Weight || "-"}</div>
              </div>
            );
          })}
        </div>
      )}
      {/* The whole portal is one tap away (user, 2026-12-27). */}
      {!loading && every.length > BOARD_FIRST && (
        <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} style={{
          display: "block", width: "100%", padding: "13px 16px", border: "none", borderTop: "1px solid #e3e8ef", background: "#f7f9fc", color: BLUE, cursor: "pointer",
          fontFamily: "inherit", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.06em",
        }}>{showAll ? `Show the top ${BOARD_FIRST} ▴` : `Show all ${every.length.toLocaleString("en-US")} players ▾`}</button>
      )}
    </div>
    );
  };
  // In the board's header bar, small like the Community Board's "View All".
  const ShowMore = (unratedHidden > 0 || showUnrated) && (
    <button type="button" onClick={() => setShowUnrated((v) => !v)} style={{
      background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: "inherit",
      color: showUnrated ? GOLD : "rgba(255,255,255,0.55)", fontSize: "10px", fontWeight: 800,
      textTransform: "uppercase", letterSpacing: "0.05em", textDecoration: "underline", whiteSpace: "nowrap",
    }}>{showUnrated ? "Hide unrated FCS" : `+ ${unratedHidden} unrated FCS`}</button>
  );
  const List = renderTable(shown, { more: ShowMore });

  // ── A position's Stats view: the same players and filters, last
  // season's numbers in the position's columns (utils/portalStats.js). ──
  const ViewBar = statCols && (
    <div role="tablist" aria-label="View" style={{ display: "flex", justifyContent: "center", marginBottom: isMobile ? "8px" : "12px" }}>
      <div style={{ display: "inline-flex", padding: "3px", borderRadius: "10px", background: BLUE, gap: "2px" }}>
        {[["", "Portal Board"], ["stats", "Stats"]].map(([k, label]) => {
          const on = (k === "stats") === statsView;
          return (
            <button key={k || "board"} type="button" role="tab" aria-selected={on} onClick={() => setParam("view", k)} style={{
              padding: isMobile ? "6px 16px" : "7px 22px", borderRadius: "8px", border: "none", cursor: "pointer", fontFamily: "inherit",
              background: on ? GOLD : "transparent", color: "#fff", fontWeight: 900, fontSize: isMobile ? "12px" : "13px", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap",
            }}>{label}</button>
          );
        })}
      </div>
    </div>
  );
  const statDefault = statCols ? Math.max(0, statCols.findIndex((c) => c.label === "YDS")) : 0;
  const statIdx = statSort.i >= 0 && statCols?.[statSort.i] ? statSort.i : statDefault;
  const statOf = (p) => { const id = p.poolId || p.statId; return (id && stats?.rows?.[String(id)]) || null; };
  // Players with no stats last; ties by stars.
  const statRows = !statsView ? [] : [...shown].sort((a, b) => {
    const sa = statOf(a);
    const sb = statOf(b);
    if (!sa || !sb) return ((sa ? -1 : 0) + (sb ? 1 : 0)) || (b.stars || 0) - (a.stars || 0);
    const d = statCols[statIdx].sort(sa) - statCols[statIdx].sort(sb);
    return (statSort.dir === "asc" ? d : -d) || (b.stars || 0) - (a.stars || 0);
  });
  const subOf = (p) => (typeof p.SubPosition === "string" && ["OT", "IOL", "CB", "S"].includes(p.SubPosition) ? p.SubPosition : p.Position);
  const STAT_W = isMobile ? 52 : 66;
  const statW = (c) => (c.label.includes("/") || c.label === "FG" || c.label === "XP" ? STAT_W + 18 : STAT_W);
  const StatsTable = statsView && (() => {
    const nameW = 150;
    const head = (
      <div className="wdb-colhead" style={{ position: "sticky", top: 0, zIndex: 10, display: "flex", alignItems: "center", gap: isMobile ? "8px" : "12px", background: "linear-gradient(135deg, " + BLUE + ", #003d7a)", padding: isMobile ? "10px 12px" : "12px 20px" }}>
        {!isMobile && <ColLabel label="Stars" width="70px" />}
        <ColLabel label="Pos" width={(isMobile ? 40 : POS_COL_W) + "px"} />
        {!isMobile && <ColLabel label="From" width={FROM_TO_W + "px"} />}
        {!isMobile && <ColLabel label="To" width={FROM_TO_W + "px"} />}
        <div style={{ ...(isMobile ? { width: nameW, flexShrink: 0 } : { flex: 1, minWidth: 140 }), color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.72 }}>Player</div>
        {statCols.map((c, i) => {
          const on = i === statIdx;
          return (
            <button key={c.label} type="button" title={c.title} aria-label={`Sort by ${c.title}`} aria-pressed={on}
              onClick={() => setStatSort((cur) => ({ i, dir: i === statIdx && cur.dir === "desc" ? "asc" : "desc" }))}
              style={{ width: statW(c), flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: "3px", background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit", color: on ? GOLD : "#fff", opacity: on ? 1 : 0.72, fontWeight: 900, fontSize: isMobile ? "11px" : "12px", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
              {c.label}{on && <span aria-hidden="true" style={{ fontSize: "9px" }}>{statSort.dir === "asc" && statSort.i === i ? "▲" : "▼"}</span>}
            </button>
          );
        })}
      </div>
    );
    return (
      <div className="wdb-card" style={{ borderRadius: "14px", overflow: "hidden", background: "#fff" }}>
        <div className="wdb-cardhead" style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: "12px", letterSpacing: "0.1em", textTransform: "uppercase" }}>{title} · {stats?.season ? `${stats.season} ` : ""}Season Stats</div>
          <div style={{ color: "rgba(255,255,255,0.75)", fontSize: "11px", fontWeight: 700, whiteSpace: "nowrap" }}>{loading ? "" : `${statRows.length} player${statRows.length === 1 ? "" : "s"}`}</div>
        </div>
        {loading || !stats ? <LoadingSpinner label="Loading stats" size={32} minHeight="240px" /> : (
          <div style={{ maxHeight: isMobile ? "calc(72vh / var(--pz, 1))" : "820px", overflow: "auto" }}>
            <div style={{ minWidth: isMobile ? "max-content" : undefined }}>
              {head}
              {statRows.length === 0 ? empty : statRows.map((p) => {
                const st = statOf(p);
                return (
                  <div key={p.id} className="wdb-row" style={{ display: "flex", alignItems: "center", gap: isMobile ? "8px" : "12px", padding: isMobile ? "9px 12px" : "10px 20px", background: "#fff" }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "#f3f8ff"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}>
                    {!isMobile && <div style={{ width: "70px", flexShrink: 0, display: "flex", justifyContent: "center" }}><TransferStars stars={p.stars} /></div>}
                    <div style={{ width: (isMobile ? 40 : POS_COL_W) + "px", flexShrink: 0 }}>
                      <span style={{ display: "block", fontSize: isMobile ? "11px" : "13px", fontWeight: 900, color: BLUE, background: "#eaf1ff", padding: "5px 0", textAlign: "center", borderRadius: "6px" }}>{subOf(p) || "—"}</span>
                    </div>
                    {!isMobile && <div style={{ width: FROM_TO_W + "px", flexShrink: 0, display: "flex", justifyContent: "center" }}><SchoolMark name={p.from} size={34} title={`From ${p.from}`} muted={p.committed} /></div>}
                    {!isMobile && <div style={{ width: FROM_TO_W + "px", flexShrink: 0, display: "flex", justifyContent: "center" }}><ToCell p={p} size={34} /></div>}
                    <div style={isMobile ? { width: nameW, flexShrink: 0, display: "flex", alignItems: "center", gap: "6px", minWidth: 0 } : { flex: 1, minWidth: 140 }}>
                      {isMobile && <SchoolMark name={p.from} size={22} title={`From ${p.from}`} muted={p.committed} />}
                      <NameLink p={p} hover style={{ color: BLUE, fontWeight: 900, fontSize: isMobile ? "13px" : "19px", lineHeight: 1.15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: isMobile ? "nowrap" : "normal", minWidth: 0 }} />
                    </div>
                    {statCols.map((c, i) => {
                      const v = st ? c.value(st) : "";
                      return (
                        <div key={c.label} style={{ width: statW(c), flexShrink: 0, textAlign: "center", fontSize: isMobile ? "13px" : "16px", fontWeight: 900, fontVariantNumeric: "tabular-nums", color: !st ? "#c3cad4" : i === statIdx ? INK : "#4a5568" }}>
                          {st && v !== "" ? (typeof v === "number" ? v.toLocaleString("en-US") : v) : "—"}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  })();

  // ── Sidebars: latest entries, and the portal by position. ──
  const latest = moves.slice(0, 8);
  // Each school's comings and goings (commits in; entries and transfers
  // out — a withdrawal stays home) — the team rails.
  const flow = useMemo(() => {
    const add = {};
    const lost = {};
    all.forEach((p) => {
      if (p.committed && p.to) add[p.to] = (add[p.to] || 0) + 1;
      if (p.from && !p.withdrawn) lost[p.from] = (lost[p.from] || 0) + 1;
    });
    return { add, lost };
  }, [all]);
  const teamRows = (list) => list.map(([slug, t]) => {
    const add = flow.add[t.School] || 0;
    const lost = flow.lost[t.School] || 0;
    return { slug, t, add, lost, net: add - lost };
  }).sort((a, b) => b.net - a.net || b.add - a.add || a.t.School.localeCompare(b.t.School));
  // A team table (In / Out / Net), each row its portal page.
  const TeamTable = ({ rows, here = "", tint = BLUE, maxHeight }) => (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 30px 30px 34px", gap: "6px", padding: "6px 14px", fontSize: "10px", fontWeight: 900, color: "#8a97ab", textTransform: "uppercase", letterSpacing: "0.08em", borderBottom: "1px solid #eef1f5" }}>
        <span>Team</span><span style={{ textAlign: "right" }}>In</span><span style={{ textAlign: "right" }}>Out</span><span style={{ textAlign: "right" }}>Net</span>
      </div>
      <div style={maxHeight ? { maxHeight, overflowY: "auto" } : undefined}>
        {rows.length === 0 && <div style={{ padding: "16px 14px", fontSize: "12px", fontWeight: 700, color: "#8a97ab" }}>No teams.</div>}
        {rows.map((r, i) => (
          <Link key={r.slug} to={`/portal/${r.slug}`} style={{ display: "grid", gridTemplateColumns: "1fr 30px 30px 34px", gap: "6px", alignItems: "center", padding: "7px 14px", textDecoration: "none", background: r.slug === here ? `color-mix(in srgb, ${tint} 9%, #fff)` : "#fff", borderBottom: i < rows.length - 1 ? "1px solid #eef1f5" : "none" }}
            onMouseEnter={(e) => { if (r.slug !== here) e.currentTarget.style.background = "#f7f9fc"; }}
            onMouseLeave={(e) => { if (r.slug !== here) e.currentTarget.style.background = "#fff"; }}>
            <span style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
              {r.t.Logo1 ? <img src={r.t.Logo1} alt="" loading="lazy" style={{ width: 20, height: 20, objectFit: "contain", flexShrink: 0 }} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} /> : <span style={{ width: 20, flexShrink: 0 }} />}
              <span style={{ fontSize: "13px", fontWeight: 800, color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.t.School}</span>
            </span>
            <span style={{ textAlign: "right", fontSize: "12px", fontWeight: 900, color: "#2e7d32" }}>{r.add}</span>
            <span style={{ textAlign: "right", fontSize: "12px", fontWeight: 900, color: "#c0392b" }}>{r.lost}</span>
            <span style={{ textAlign: "right", fontSize: "12px", fontWeight: 900, color: r.net > 0 ? "#2e7d32" : r.net < 0 ? "#c0392b" : "#8a97ab" }}>{r.net > 0 ? `+${r.net}` : r.net}</span>
          </Link>
        ))}
      </div>
    </>
  );
  // The board's rail (user, 2026-11-18 — in place of By Position): every
  // FBS team's portal page, a conference at a time.
  const railConfs = FBS_CONFERENCES.filter((c) => Object.values(teams || {}).some((t) => t.Conference === c));
  const railRows = teamRows(Object.entries(teams || {}).filter(([, t]) => !railConf || t.Conference === railConf));
  const SideCard = ({ title: t, to, children }) => (
    <div className="wdb-side" style={{ borderRadius: "14px", overflow: "hidden", background: "#fff" }}>
      <div className="wdb-sidehead" style={{ background: BLUE, padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
        <div style={{ color: "#fff", fontWeight: 900, fontSize: "13px", letterSpacing: "0.14em", textTransform: "uppercase" }}>{t}</div>
        {to && <Link to={to} className="wdb-sidehead-link" style={{ color: "#fff", fontSize: "11px", fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", textDecoration: "underline", textUnderlineOffset: "4px", textDecorationThickness: "2px", textDecorationColor: "rgba(255,255,255,0.55)" }}>All</Link>}
      </div>
      {children}
    </div>
  );
  const Sidebars = !loading && all.length > 0 && (
    <>
      {!isUpdates && (
        <SideCard title="Latest Moves" to="/portal/news/updates">
          {latest.map((m, i) => {
            const st = MOVE_STYLE[m.kind];
            return (
              <Link key={`${m.p.id}-${m.kind}`} to={pageOf(m.p) || `/portal/${portalTeamSlug(m.kind === "entered" ? m.p.from : m.p.to)}`} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "9px 14px", textDecoration: "none", borderBottom: i < latest.length - 1 ? "1px solid #eef1f5" : "none" }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "#f7f9fc"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}>
                <SchoolMark name={m.kind === "entered" ? m.p.from : m.p.to} size={26} link={false} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "14px", fontWeight: 800, color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName(m.p)}</div>
                  <div style={{ fontSize: "11px", fontWeight: 800, color: st.color, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {m.p.Position} · {m.kind === "entered" ? `Entered from ${m.p.from}` : m.kind === "committed" ? `Committed to ${m.p.to}` : `Withdrew, stays at ${m.p.to}`}
                  </div>
                </div>
                <div style={{ flexShrink: 0, fontSize: "11px", fontWeight: 900, color: "#5b6b84" }}>{fmtDate(m.ms)}</div>
              </Link>
            );
          })}
        </SideCard>
      )}
      {teams && Object.keys(teams).length > 0 && (
        <SideCard title="Team Portals">
          <div style={{ padding: "10px 14px 8px", borderBottom: "1px solid #eef1f5" }}>
            <select value={railConf} onChange={(e) => setRailConf(e.target.value)} aria-label="Conference" className="wdb-input"
              style={{ width: "100%", boxSizing: "border-box", border: "2px solid " + GOLD, borderRadius: "8px", padding: "7px 8px", fontWeight: 800, fontSize: "13px", color: BLUE, background: "#fff", fontFamily: "inherit" }}>
              <option value="">All FBS Teams</option>
              {railConfs.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <TeamTable rows={railRows} maxHeight={isMobile ? "360px" : "520px"} />
        </SideCard>
      )}
    </>
  );

  // /portal/news/updates: every move, newest first, under day headers.
  const moveCounts = MOVES.reduce((c, [k]) => ({ ...c, [k]: k ? moves.filter((m) => m.kind === k).length : moves.length }), {});
  const shownMoves = moves.filter((m) => (!move || m.kind === move)
    && (!search.trim() || [fullName(m.p), m.p.from, m.p.to].some((x) => String(x || "").toLowerCase().includes(search.trim().toLowerCase()))));
  const MoveBar = (
    <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", justifyContent: "center", gap: "8px", marginBottom: "12px" }}>
      <div role="tablist" aria-label="Move type" style={{ display: "inline-flex", justifyContent: isMobile ? "space-between" : "flex-start", padding: "3px", borderRadius: "999px", background: "#fff", border: "1px solid #e3e8ef", gap: "2px", maxWidth: "100%", overflowX: "auto" }}>
        {MOVES.map(([k, label]) => {
          const on = move === k;
          return (
            <button key={k || "all"} type="button" role="tab" aria-selected={on} onClick={() => setParam("move", k)} style={{
              padding: isMobile ? "6px 8px" : "7px 16px", borderRadius: "999px", border: "none", cursor: "pointer", fontFamily: "inherit", flexShrink: 0,
              background: on ? BLUE : "transparent", color: on ? "#fff" : BLUE, fontWeight: 900, fontSize: isMobile ? "11px" : "13px",
              textTransform: "uppercase", letterSpacing: "0.05em", whiteSpace: "nowrap",
            }}>
              {isMobile && !k ? "All" : label}{!loading && <span style={{ marginLeft: "6px", opacity: 0.7, fontSize: "11px" }}>{moveCounts[k]}</span>}
            </button>
          );
        })}
      </div>
      {searchBox}
    </div>
  );
  // A moves feed under day headers — the updates page and a team's Activity.
  const renderFeed = (list, { title: tt = `${SEASON} Portal Updates`, emptyText = moves.length === 0 ? `No moves in the ${SEASON} portal yet.` : "No moves match." } = {}) => {
    const groups = [];
    list.forEach((m) => {
      const label = dayLabel(m.ms);
      if (!groups.length || groups[groups.length - 1].label !== label) groups.push({ label, items: [] });
      groups[groups.length - 1].items.push(m);
    });
    return (
    <div className="wdb-card" style={{ borderRadius: "14px", overflow: "hidden", background: "#fff" }}>
      <div className="wdb-cardhead" style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
        <h2 style={{ margin: 0, color: GOLD, fontWeight: 900, fontSize: "12px", letterSpacing: "0.1em", textTransform: "uppercase" }}>{tt}</h2>
        <div style={{ color: "rgba(255,255,255,0.75)", fontSize: "11px", fontWeight: 700, whiteSpace: "nowrap" }}>
          {loading ? "" : `${list.length} move${list.length === 1 ? "" : "s"}`}
        </div>
      </div>
      {loading ? <LoadingSpinner label="Loading" size={32} minHeight="240px" /> : list.length === 0 ? (
        typeof emptyText === "string" ? (
          <div style={{ padding: "48px 20px", textAlign: "center", color: "#999", fontStyle: "italic", fontSize: "14px" }}>
            {emptyText}
          </div>
        ) : emptyText
      ) : groups.map((g) => (
        <div key={g.label}>
          <div style={{ position: "sticky", top: 0, zIndex: 2, padding: "8px 16px", background: "#f7f9fc", borderBottom: "1px solid #e3e8ef", fontSize: "11px", fontWeight: 900, color: "#5b6b84", textTransform: "uppercase", letterSpacing: "0.12em" }}>{g.label}</div>
          {g.items.map((m) => {
            const st = MOVE_STYLE[m.kind];
            const p = m.p;
            // From → To as of this move: an entry hasn't landed anywhere yet;
            // a commitment greys the old school; a withdrawal is the same
            // school both ways, in color.
            const toMark = m.kind === "entered"
              ? <ToCell p={{ ...p, committed: false, withdrawn: false }} size={isMobile ? 30 : 38} />
              : <SchoolMark name={p.to} size={isMobile ? 30 : 38} title={m.kind === "committed" ? `Committed to ${p.to}` : `Withdrew — staying at ${p.to}`} />;
            if (isMobile) {
              return (
                <MobileRow key={`${p.id}-${m.kind}`} p={p} fromMuted={m.kind === "committed"}
                  toNode={m.kind === "entered" ? <ToCell p={{ ...p, committed: false, withdrawn: false }} size={26} /> : <SchoolMark name={p.to} size={26} title={m.kind === "committed" ? `Committed to ${p.to}` : `Withdrew — staying at ${p.to}`} />}
                  extra={<div style={{ marginTop: "4px", fontSize: "12px", fontWeight: 900, color: st.color, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {m.kind === "entered" ? `Entered from ${p.from}` : m.kind === "committed" ? `Committed to ${p.to}` : `Withdrew, stays at ${p.to}`}
                  </div>} />
              );
            }
            return (
              <div key={`${p.id}-${m.kind}`} className="wdb-row" style={{ display: "flex", alignItems: "center", gap: isMobile ? "8px" : "14px", padding: isMobile ? "10px 10px" : "12px 18px", background: "#fff" }}>
                {!isMobile && <span style={{ flexShrink: 0, width: "96px", textAlign: "center", fontSize: isMobile ? "10px" : "11px", fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: st.color, background: st.bg, borderRadius: "999px", padding: "5px 0" }}>{st.label}</span>}
                <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: isMobile ? "4px" : "8px" }}>
                  <SchoolMark name={p.from} size={isMobile ? 30 : 38} title={`From ${p.from}`} muted={m.kind === "committed"} />
                  <span aria-hidden="true" style={{ color: "#b8c2d1", fontWeight: 900, fontSize: isMobile ? "12px" : "14px" }}>→</span>
                  {toMark}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                    <NameLink p={p} style={{ color: BLUE, fontWeight: 900, fontSize: isMobile ? "15px" : "20px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }} />
                  </div>
                  <div style={{ marginTop: "2px", fontSize: isMobile ? "11px" : "13px", fontWeight: 700, color: "#5b6b84", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {isMobile && <span style={{ color: st.color, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.04em" }}>{st.label} · </span>}
                    {[p.Position, stateCode(p), !isMobile && (m.kind === "entered" ? `From ${p.from}` : m.kind === "committed" ? `${p.from} → ${p.to}` : `Stays at ${p.to}`)].filter(Boolean).join(" · ")}
                  </div>
                </div>
                {!isMobile && <EligChip p={p} />}
                <TransferStars stars={p.stars} size={isMobile ? "sm" : "md"} />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
  };
  const Feed = renderFeed(shownMoves);

  // ── Team pages (/portal/ohio-state) ──
  const T = team?.School || "";
  // Comings (committed here) and goings (entered from here, or left and
  // committed elsewhere). A withdrawal — back home — shows under All only.
  const isIn = (m) => m.kind === "committed" && m.p.to === T;
  const isOut = (m) => (m.kind === "entered" && m.p.from === T) || (m.kind === "committed" && m.p.from === T && m.p.to !== T);
  const teamMoves = !team ? [] : moves.filter((m) => isIn(m) || isOut(m) || (m.kind === "withdrew" && m.p.to === T));
  const outMoves = teamMoves.filter((m) => !isIn(m)); // leaving, and the ones who withdrew
  const incomingRows = useMemo(() => (loading || !T ? undefined : all.filter((p) => p.committed && p.to === T && p.from !== T)), [loading, all, T]);
  const leavingRows = !T ? [] : all.filter((p) => p.from === T && p.to !== T && !p.withdrawn && !p.unrated);
  // The Portal News board (his photo pick, design, stats) and the write-ups.
  const [news, setNews] = useState(undefined);
  const [commits, setCommits] = useState(undefined);
  useEffect(() => {
    if (!teamSlug || teamTab) return undefined;
    let c = false;
    loadPortalNewsBoard().then((n) => { if (!c) setNews(n?.simulated ? { entries: [] } : n); });
    // (Localhost ?demo=1: every write-up is this sample, to see the layout.)
    if (DEMO_TARGETS) {
      const sample = { note: "Sample write-up. This is where the editorial on what he brings goes: the kind of player he is, how he won at his last stop, and what the staff saw in him.\n\nA second paragraph covers the fit: who he's replacing, who he's competing with, and how soon he should be on the field.", at: Date.now() };
      setCommits({ notes: new Proxy({}, { get: (_t, k) => (DEMO_CLASS[teamSlug] || String(k).length % 2 ? sample : undefined) }), teams: { [teamSlug]: { note: "Sample team intro: how this class is shaping up so far.", at: Date.now() } } });
    } else getDoc(doc(db, ...COMMITS_DOC)).then((s) => { if (!c) setCommits(s.exists() ? s.data() : {}); }).catch(() => { if (!c) setCommits({}); });
    return () => { c = true; };
  }, [teamSlug, teamTab]);
  const incoming = useIncoming({ rows: teamTab ? null : incomingRows, news, commits, teamRows: teamPage === undefined ? undefined : teamPage?.roster || [] });
  // The newest video of an incoming transfer: top of the side column on every
  // tab. No column (phones): under the first player on the main page, above
  // the list on Targets and the roster (user, 2027-01-01).
  const rail = usePortalRail(isMobile);
  const incomingIds = useMemo(() => incomingRows?.map((r) => r.wd || r.id), [incomingRows]);
  const teamVideo = usePortalVideo(isTeam ? incomingIds : []);
  // The board's (user, 2027-01-01): the newest Mediavine video of a player in
  // the portal this cycle — on a position's page, one at that position. By
  // position only: the other filters don't swap the player mid-watch.
  const videoRows = useMemo(() => (isTeam || isUpdates ? [] : loading ? undefined : all.filter((p) => !p.withdrawn && !p.unrated)), [isTeam, isUpdates, loading, all]);
  const videoIds = useMemo(() => videoRows?.map((p) => p.wd || p.id), [videoRows]);
  const posVideoIds = useMemo(() => videoRows?.filter((p) => !position || p.Position === position).map((p) => p.wd || p.id), [videoRows, position]);
  const boardFound = usePortalVideo(videoIds, posVideoIds);
  const boardVideo = boardFound?.video.mediavineId ? boardFound : null;
  // Prerender.io: a team page is ready once its class and data are in (10s cap).
  const teamReady = !isTeam || (!loading && teamPage !== undefined && (!!teamTab || incoming !== undefined));
  useEffect(() => {
    if (!isTeam) return undefined;
    window.prerenderReady = false;
    const t = setTimeout(() => { window.prerenderReady = true; }, 10000);
    return () => clearTimeout(t);
  }, [isTeam, teamSlug, teamTab]);
  useEffect(() => {
    if (!isTeam || !teamReady) return undefined;
    const f = requestAnimationFrame(() => { window.prerenderReady = true; });
    return () => cancelAnimationFrame(f);
  }, [isTeam, teamReady, teamSlug, teamTab]);
  const tc1 = team?.Color1 || BLUE;
  const tc2 = team?.Color2 || GOLD;

  // The page's own name, under the school's: together, its h1 ("Ohio State
  // Transfer Portal 2027"; the depth chart's is "Ohio State Football Roster &
  // Depth Chart 2027").
  const PAGE_NAME = { "": `Transfer Portal ${SEASON}`, roster: `Football Roster & Depth Chart ${rosterSeason}`, targets: `Transfer Portal Targets ${SEASON}` };
  // The team's header: the CFB team page's hero in its colors — its logo and
  // name go to the team page — and its Portal Sim (the sim started as this
  // team; PortalSimButton, the portal's "on the clock").
  const TeamHero = team && heroShell({
    c1: tc1, c2: tc2, mark: team.LogoDark || team.Logo1, watermark: team.WordmarkDark || team.Wordmark || "",
    title: T, sub: PAGE_NAME[teamTab], links: heroLink("/portal", "← Full portal"), team: teamSlug, school: T,
    to: team.teamSlug ? `/team/${team.teamSlug}` : null, toLabel: `${T} team page`,
  });
  // The Portal Sim, in the school's colors (the window bar up top has the dates).
  const SimPromo = team && (
    <div>
      <Link to={`/portalsim/${teamSlug}`} className="tp-sim-ad" style={{
        position: "relative", overflow: "hidden", display: "flex", alignItems: "center", gap: isMobile ? "14px" : "28px",
        margin: "0 0 14px", padding: isMobile ? "14px" : "28px 32px",
        borderRadius: "16px", textDecoration: "none", textAlign: "left", color: "#fff", border: `2px solid ${tc2}`, boxShadow: "0 10px 28px rgba(0,0,0,0.2)",
        background: `linear-gradient(115deg, ${tc1} 0%, ${tc1} 55%, color-mix(in srgb, ${tc2} 55%, ${tc1}) 100%)`,
      }}>
        <span aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(rgba(0,0,0,0.12), rgba(0,0,0,0.38))", pointerEvents: "none" }} />
        <img src="/logos/transfer-portal-white.svg" alt="" aria-hidden="true" style={{ position: "absolute", right: isMobile ? -30 : -10, top: "50%", transform: "translateY(-50%) rotate(-8deg)", height: isMobile ? 130 : 240, opacity: 0.09, pointerEvents: "none" }} />
        {(team.LogoDark || team.Logo1) && <img src={team.LogoDark || team.Logo1} alt="" style={{ position: "relative", width: isMobile ? 52 : 120, height: isMobile ? 52 : 120, objectFit: "contain", flexShrink: 0, filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.4))" }} />}
        <span style={{ position: "relative", flex: 1, minWidth: 0 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "rgba(0,0,0,0.35)", borderRadius: "6px", padding: isMobile ? "2px 8px" : "4px 10px", fontWeight: 900, fontSize: isMobile ? "10px" : "11px", letterSpacing: "0.14em", whiteSpace: "nowrap" }}>
            <img src="/logos/transfer-portal-white.svg" alt="" aria-hidden="true" style={{ width: isMobile ? 12 : 14, height: isMobile ? 12 : 14 }} />{isMobile ? "PORTAL SIM" : "TRANSFER PORTAL SIM"}
          </span>
          <span style={{ display: "block", fontWeight: 900, fontSize: isMobile ? "16px" : "30px", lineHeight: 1.08, marginTop: isMobile ? "5px" : "8px", textTransform: "uppercase", textShadow: "0 2px 10px rgba(0,0,0,0.3)" }}>Run {T} through the portal</span>
          {!isMobile && (
            <>
              <span style={{ display: "block", fontSize: "14px", fontWeight: 700, opacity: 0.92, marginTop: "6px", maxWidth: "560px" }}>Keep your stars from the NFL, make NIL offers, beat every FBS school to your targets and get a grade for your portal class.</span>
              <span style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "12px" }}>
                {["NFL decisions", "Retention", "NIL offers", "Coaching staff", "Class grade"].map((x) => (
                  <span key={x} style={{ fontSize: "11px", fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", padding: "4px 10px", borderRadius: "999px", background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.25)" }}>{x}</span>
                ))}
              </span>
            </>
          )}
        </span>
        <span style={{ position: "relative", flexShrink: 0, background: "#fff", color: inkOn(tc1) === "#fff" ? tc1 : "#111", borderRadius: "999px", padding: isMobile ? "8px 12px" : "14px 26px", fontWeight: 900, fontSize: isMobile ? "12px" : "15px", letterSpacing: "0.06em", textTransform: "uppercase", whiteSpace: "nowrap", boxShadow: "0 6px 16px rgba(0,0,0,0.25)" }}>{isMobile ? "Play →" : "Play the Sim →"}</span>
      </Link>
    </div>
  );
  const teamCounts = { "": incomingRows?.length || 0 };
  // Phones (user, 2026-11-20 — 75% of traffic): one segmented control that
  // fits the width with short labels, instead of a row that ran off screen
  // and hid Targets.
  const TAB_SHORT = { "": "Transfers", roster: "Depth Chart", targets: "Targets" };
  const TeamTabs = team && (isMobile ? (
    <div role="tablist" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 3, padding: 3, marginBottom: 12, borderRadius: 12, background: "#fff", border: `1.5px solid ${tc1}` }}>
      {TEAM_TABS.map(([k]) => {
        const on = teamTab === k;
        return (
          <Link key={k || "movement"} role="tab" aria-selected={on} to={`/portal/${teamSlug}${k ? `/${k}` : ""}`} aria-current={on ? "page" : undefined} style={{
            display: "flex", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 38, padding: "0 4px", borderRadius: 9, textDecoration: "none",
            background: on ? tc1 : "transparent", color: on ? "#fff" : tc1,
            fontWeight: 900, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em", whiteSpace: "nowrap",
          }}>
            {TAB_SHORT[k]}{!loading && teamCounts[k] > 0 && <span style={{ fontSize: 10, opacity: 0.75 }}>{teamCounts[k]}</span>}
          </Link>
        );
      })}
    </div>
  ) : (
    <div style={{ display: "flex", gap: "8px", justifyContent: "center", marginBottom: "12px" }}>
      {TEAM_TABS.map(([k, label]) => {
        const on = teamTab === k;
        return (
          <Link key={k || "movement"} to={`/portal/${teamSlug}${k ? `/${k}` : ""}`} aria-current={on ? "page" : undefined} style={{
            flexShrink: 0, display: "inline-flex", alignItems: "center", gap: "6px", padding: "8px 20px", borderRadius: "10px", textDecoration: "none",
            border: `2px solid ${tc1}`, background: on ? tc1 : "#fff", color: on ? "#fff" : tc1,
            fontWeight: 900, fontSize: "14px", textTransform: "uppercase", letterSpacing: "0.05em", whiteSpace: "nowrap",
          }}>
            {label}{!loading && teamCounts[k] > 0 && <span style={{ fontSize: "11px", opacity: 0.75 }}>{teamCounts[k]}</span>}
          </Link>
        );
      })}
    </div>
  ));
  const teamEmpty = (text) => <div style={{ padding: "44px 20px", textAlign: "center", color: "#999", fontStyle: "italic", fontSize: "14px", background: "#fff" }}>{text}</div>;
  const teamCard = (title, right, children, { head = tc1, tag: Tag = "h2" } = {}) => (
    <div className="wdb-card" style={{ borderRadius: "14px", overflow: "hidden", background: "#fff", marginBottom: "14px" }}>
      <div className="wdb-cardhead" style={{ background: head, padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
        <Tag style={{ margin: 0, color: "#fff", fontWeight: 900, fontSize: "12px", letterSpacing: "0.1em", textTransform: "uppercase" }}>{title}</Tag>
        {right != null && <div style={{ color: "rgba(255,255,255,0.8)", fontSize: "11px", fontWeight: 700, whiteSpace: "nowrap" }}>{right}</div>}
      </div>
      {children}
    </div>
  );
  const notBuilt = teamEmpty(`${T}'s projections haven't been built yet.`);

  // ── Roster: the projected 2027 roster, position by position ──
  // The built roster, with the admin's manual moves laid over it live (they
  // reach the sim itself at the next rebuild).
  const manualByPid = new Map(manualEff.filter((m) => m.pid).map((m) => [String(m.pid), m]));
  const manualRow = (m, f, o) => ({ id: m.pid || `man:${m.key}`, n: m.n, pos: m.pos, sub: m.sub || "", s: m.s, e: m.e ?? null, role: "", ht: m.ht, wt: m.wt, st: m.state || "", slug: m.slug || "", f, ...(o ? { o } : {}) });
  const builtRows = (teamPage?.roster || [])
    .filter((r) => { const m = manualByPid.get(String(r.id)); return !(r.f === "a" && m && !(m.st === "c" && m.to === T)); })
    .map((r) => {
      const m = manualByPid.get(String(r.id));
      if (!m || r.f === "a") return r;
      if (m.st === "u") return { ...r, f: "p" };
      if (m.st === "c" && m.to !== m.from) return { ...r, f: "t", o: m.to };
      return { ...r, f: r.e === 0 ? "x" : "r" }; // withdrew: back on the roster
    });
  const manualAdds = !team ? [] : manualEff.flatMap((m) => {
    if (m.st === "c" && m.to === T && m.from !== T && !builtRows.some((r) => String(r.id) === String(m.pid) && r.f === "a")) return [manualRow(m, "a", m.from)];
    // Hand-entered (no pool id): his old team's departure.
    if (!m.pid && m.from === T && m.st !== "w") return [manualRow(m, m.st === "c" ? "t" : "p", m.st === "c" ? m.to : "")];
    return [];
  });
  // The portal's live moves over all of it: a commitment or an exit shows on
  // the depth chart at once, before the next rebuild (user, 2026-12-27).
  const liveOf = new Map(!team ? [] : all.filter((x) => x.poolId && (x.from === T || x.to === T)).map((x) => [String(x.poolId), x]));
  const known = new Set();
  const withLive = [...builtRows, ...manualAdds].flatMap((r) => {
    known.add(String(r.id));
    const x = liveOf.get(String(r.id));
    if (!x) return [r];
    if (r.f === "a") return x.committed && x.to === T ? [r] : [];
    if (x.from !== T) return [r];
    if (x.status === "uncommitted") return [{ ...r, f: "p" }];
    if (x.committed && x.to !== T) return [{ ...r, f: "t", o: x.to }];
    return [r];
  });
  const liveAdds = [...liveOf.values()].filter((x) => x.committed && x.to === T && x.from !== T && !known.has(String(x.poolId))).map((x) => ({
    id: x.poolId, n: fullName(x), pos: x.Position, sub: typeof x.SubPosition === "string" ? x.SubPosition : "", s: x.stars, e: x.elig, role: "", ht: x.HeightInches, wt: x.Weight, st: stateCode(x), slug: x.Slug || "", f: "a", o: x.from,
  }));
  const rosterRows = [...withLive, ...liveAdds].map((r) => ({ ...r, s: starsWithLocks(locks, { id: r.id, stars: r.s }) }));
  // Likely first-round picks who haven't declared come off this season's chart
  // too (user, 2026-12-30): listed with the departures, on both years' pages.
  const isLikelyPro = (r) => !!firstRounders?.has(r.slug);
  const here = rosterRows.filter((r) => r.f === "r" || r.f === "a");
  const likelyPros = here.filter(isLikelyPro).map((r) => ({ ...r, f: "n", likely: true, base: r }));
  const staying = here.filter((r) => !isLikelyPro(r));
  const departing = [...likelyPros, ...rosterRows.filter((r) => !(r.f === "r" || r.f === "a"))];
  const signees = teamPage?.signees || [];
  const ROLE_ORDER = { starter: 0, rotation: 1, reserve: 2, none: 3 };
  const byDepth = (a, b) => (b.s || 0) - (a.s || 0) || (ROLE_ORDER[a.role] ?? 4) - (ROLE_ORDER[b.role] ?? 4) || (a.e ?? 9) - (b.e ?? 9) || String(a.n).localeCompare(String(b.n));
  const nameParts = (n) => { const sp = String(n || "").split(" "); return [sp[0] || "", sp.slice(1).join(" ") || ""]; };
  // One chip — the NFL team page's depth chip, with his headshot where the
  // jersey number goes. Transfer stars only for players who came through
  // the portal (user, 2026-11-17: stars show only for portal players — they
  // still order the roster). A render function, not an inner component, so
  // the headshots aren't remounted on every render.
  // noYears: a position view — the class headers already say it.
  // On the 2028 chart a row was aged (r.base = today's): his card opens as of today.
  const rosterChip = (r, kind, { noYears = false } = {}) => {
    const [first, last] = nameParts(r.n);
    const gone = kind === "gone";
    const hs = kind === "hs";
    const portal = gone && r.f === "p";
    const viaPortal = !hs && ["p", "t", "a"].includes(r.f);
    // (Out of eligibility: no "0 YRS" — the section says it.)
    const tags = [r.pos && (r.sub || r.pos), noYears ? "" : hs ? `'${String(SEASON).slice(2)} HS` : classOf(r) != null && r.f !== "x" && !(isNext && r.f === "n") ? `${r.e} ${r.e === 1 ? "YR" : "YRS"}` : ""].filter(Boolean);
    const other = r.o;
    const asPlayer = (r, hs) => {
      const other = r.o;
      const [fn, ...ln] = String(r.n || "").split(" ");
      return {
        First: fn, Last: ln.join(" "), Position: r.pos, SubPosition: r.sub, poolId: hs ? null : r.id || null, stars: hs ? null : r.s, elig: hs ? null : classOf(r), HeightInches: r.ht, Weight: r.wt, State: r.st, Slug: r.slug,
        from: r.f === "a" ? other : hs ? "" : T, to: r.f === "a" || hs ? T : r.f === "t" ? other : "", status: r.f === "p" ? "uncommitted" : r.f === "a" || r.f === "t" ? "committed" : "",
      };
    };
    const now = r.base || r;
    const nowHs = hs || !!r.signee;
    const open = () => openCard(asPlayer(now, nowHs), { ...now, hsRow: nowHs });
    const title = hs
      ? [r.hs, r.st, r.rr ? `No. ${r.rr} nationally` : ""].filter(Boolean).join(" · ")
      : r.f === "a" ? `Transfer from ${other}` : r.f === "t" ? `Transferred to ${other}` : r.f === "p" ? "In the transfer portal — uncommitted" : undefined;
    return (
      <div key={`${hs ? "hs" : kind || "r"}-${r.id}`} role="button" tabIndex={0} title={title} onClick={open}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }} style={{
        containerType: "inline-size", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: "inherit", display: "flex", alignItems: "center", gap: isMobile ? 8 : 10, minWidth: 0,
        padding: isMobile ? "8px" : "9px 10px", borderRadius: 12, background: gone && !portal ? "#f6f7f9" : "#fff",
        boxShadow: portal ? "0 0 0 1.5px #f3d39b" : "0 1px 3px rgba(0,0,0,0.07), 0 0 0 1px #e6ebf2",
      }}>
        <RosterFace id={nowHs ? "" : r.id} name={r.n} size={isMobile ? 38 : 44} color={tc1} logo={team?.Logo1 || ""} muted={gone && !portal} dashed={portal} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: isMobile ? 9 : 10, fontWeight: 700, color: "#6b7685", textTransform: "uppercase", letterSpacing: "0.05em", lineHeight: 1.15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{first}</div>
          <div style={{ fontSize: isMobile ? 13 : 15, fontWeight: 900, color: gone && !portal ? "#6b7685" : INK, textTransform: "uppercase", letterSpacing: "0.02em", lineHeight: 1.15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {/* A real link for Google; a tap still opens his card (the chip's own click). */}
            {pageOf({ Slug: r.slug }) ? <a href={pageOf({ Slug: r.slug })} aria-label={r.n} tabIndex={-1} onClick={(ev) => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey) ev.stopPropagation(); else ev.preventDefault(); }} style={{ color: "inherit", textDecoration: "none" }}>{last}</a> : last}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 3, minWidth: 0 }}>
            {tags.map((x, i) => (
              <span key={x} style={{ flexShrink: 0, fontSize: 9, fontWeight: 900, letterSpacing: "0.05em", borderRadius: 4, padding: "1px 5px", whiteSpace: "nowrap", ...(i === 0 ? { color: "#fff", background: gone && !portal ? "#aab3bf" : tc1 } : { color: "#5b6b84", background: "#eef1f5" }) }}>{x}</span>
            ))}
            {r.f === "a" && !isNext && <span style={{ flexShrink: 0, fontSize: 9, fontWeight: 900, letterSpacing: "0.05em", borderRadius: 4, padding: "1px 5px", color: "#2e7d32", background: "#e8f5e9" }}>NEW</span>}
          </div>
        </div>
        {/* Stars only where they fit (the card always has them). */}
        {viaPortal && r.s ? <span className="tp-chip-stars" style={{ flexShrink: 0, display: "flex" }}><TransferStars stars={r.s} size="sm" /></span> : null}
        {/* Where he came from / went: the other school's logo. */}
        {(r.f === "a" || r.f === "t") && other && (
          <span style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 3 }}>
            {r.f === "t" && <span aria-hidden="true" style={{ color: "#b8c2d1", fontWeight: 900, fontSize: 11 }}>→</span>}
            <SchoolMark name={other} size={isMobile ? 22 : 26} link={false} />
          </span>
        )}
        {portal && <ToCell p={{ committed: false, withdrawn: false }} size={isMobile ? 22 : 26} />}
        {/* Off to the NFL / out of eligibility (light chip: the black cap). */}
        {gone && (r.f === "n" || r.f === "x") && <DepartureIcon kind={r.f === "n" ? "nfl" : "grad"} size={isMobile ? 22 : 26} />}
      </div>
    );
  };
  const chipGrid = (children) => (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : "repeat(auto-fill, minmax(210px, 1fr))", gap: isMobile ? 8 : 10 }}>{children}</div>
  );
  const groupTitle = (label, n, color = tc1) => (
    <div style={{ display: "flex", alignItems: "center", gap: "10px", margin: "16px 0 8px" }}>
      <h3 style={{ margin: 0, fontSize: isMobile ? "13px" : "15px", fontWeight: 900, color, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</h3>
      <span style={{ flex: 1, height: 2, background: `color-mix(in srgb, ${color} 25%, #fff)` }} />
      <span style={{ fontSize: "12px", fontWeight: 900, color: "#5b6b84" }}>{n}</span>
    </div>
  );
  // Who the chart shows: this season's, or everyone a year older with the
  // likely first-round picks and the graduates as its only departures (utils/rosterYear.js).
  const ahead = isNext ? nextYearRoster(here, signees, isLikelyPro) : null;
  const onChart = ahead ? ahead.players : staying;
  const newClass = ahead ? [] : signees;
  const offChart = ahead ? [...ahead.pros, ...ahead.graduates] : departing;
  const knownPos = new Set(GROUPS.map(([k]) => k));
  const groups = [...GROUPS, ["", "Other"]].map(([pos, label]) => {
    const inPos = (r) => (pos ? groupKey(r.pos) === pos : !knownPos.has(groupKey(r.pos)));
    return { pos, label, players: onChart.filter(inPos).sort(byDepth), hs: newClass.filter(inPos) };
  }).filter((g) => g.players.length || g.hs.length);
  const added = staying.filter((r) => r.f === "a").length;
  // Position tabs (user, 2026-11-17): All, then one per position the roster
  // has — ?pos=qb. A position shows its returning players, transfers,
  // signees and its own departures.
  const departingAt = (pos) => offChart.filter((r) => groupKey(r.pos) === pos).length;
  // (A position everyone left still gets a tab — its departures.)
  const posTabs = GROUPS.map(([pos]) => groups.find((g) => g.pos === pos) || { pos, players: [], hs: [] })
    .filter((g) => g.players.length || g.hs.length || departingAt(g.pos));
  // (?pos=k and ?pos=p, from before the SPC tab, still land on it.)
  const askedPos = groupKey(String(params.get("pos") || "").toUpperCase());
  const rosterPos = posTabs.some((g) => g.pos === askedPos) ? askedPos : "";
  const shownGroups = rosterPos ? groups.filter((g) => g.pos === rosterPos) : groups;
  const shownDeparting = rosterPos ? offChart.filter((r) => groupKey(r.pos) === rosterPos) : offChart;
  const PosTabs = (
    <div style={{ display: "flex", flexWrap: isMobile ? "nowrap" : "wrap", overflowX: isMobile ? "auto" : "visible", gap: isMobile ? "5px" : "6px", justifyContent: isMobile ? "flex-start" : "center", margin: "0 0 12px", paddingBottom: isMobile ? "2px" : 0 }}>
      {[["", "All", onChart.length + newClass.length], ...posTabs.map((g) => [g.pos, g.pos, g.players.length + g.hs.length])].map(([k, label, n]) => {
        const on = rosterPos === k;
        return (
          <button key={k || "all"} type="button" aria-pressed={on} onClick={() => setParam("pos", k.toLowerCase())} style={{
            flexShrink: 0, display: "inline-flex", alignItems: "center", gap: "6px", padding: isMobile ? "6px 10px" : "6px 13px", borderRadius: "10px", cursor: "pointer", fontFamily: "inherit",
            border: `2px solid ${tc1}`, background: on ? tc1 : "#fff", color: on ? "#fff" : tc1, fontWeight: 900, fontSize: isMobile ? "12px" : "13px", textTransform: "uppercase", letterSpacing: "0.05em", whiteSpace: "nowrap",
          }}>{label}<span style={{ fontSize: "11px", opacity: 0.75 }}>{n}</span></button>
        );
      })}
    </div>
  );
  // Who's leaving, by kind — only the kinds that have someone.
  const LIKELY_NFL = ["likely", "Likely in the NFL", `First-round community grade for the ${SEASON} draft`];
  const departureGroups = (isNext ? [LIKELY_NFL, ["x", "Graduation List", `Out of eligibility after the ${SEASON} season`]] : [LIKELY_NFL, ...DEPARTURES]).map(([f, label, hint]) => {
    const list = shownDeparting.filter((r) => (f === "likely" ? r.f === "n" && (isNext || r.likely) : r.f === f && !r.likely)).sort(byDepth);
    if (!list.length) return null;
    return (
      <div key={f}>
        {groupTitle(label, list.length, f === "p" ? "#c77700" : "#5b6b84")}
        <div style={{ margin: "-4px 0 8px", fontSize: "11px", fontWeight: 700, color: "#8a97ab" }}>{hint}</div>
        {chipGrid(list.map((r) => rosterChip(r, "gone")))}
      </div>
    );
  });
  const rosterSummary = (() => {
    if (!team || !teamPage) return "";
    if (ahead) {
      const eligible = onChart.filter((r) => draftEligible(classOf(r))).length;
      const unknown = onChart.filter((r) => classOf(r) == null).length;
      return `${onChart.length} players on ${T}'s projected ${SEASON} roster could be back in ${NEXT_SEASON}${unknown ? `, including ${unknown} whose class isn't on file` : ""}. ${ahead.pros.length ? `${ahead.pros.length} more ${ahead.pros.length === 1 ? "has" : "have"} a first-round community grade for the ${SEASON} NFL Draft and ${ahead.pros.length === 1 ? "is" : "are"} likely to be in the NFL. ` : ""}${ahead.graduates.length} ${ahead.graduates.length === 1 ? "is" : "are"} in ${ahead.graduates.length === 1 ? "his" : "their"} final season in ${SEASON}. ${eligible} of the returning players will be juniors or older in ${NEXT_SEASON}, which makes them draft eligible.`;
    }
    const n = (k) => departing.filter((r) => r.f === k && !r.likely).length;
    const plural = (c, one, many = `${one}s`) => `${c} ${c === 1 ? one : many}`;
    const returning = staying.length - added;
    // (Players whose first season isn't on file are left out: their count is a guess.)
    const lastYear = staying.filter((r) => classOf(r) === 1).length;
    const parts = [
      `${T}'s projected ${SEASON} roster has ${plural(staying.length + signees.length, "player")}: ${returning} returning, ${plural(added, "transfer portal addition")} and ${plural(signees.length, "signee")} in the ${SEASON} class.`,
      leavingText({
        school: T, slug: teamSlug, own: [n("p") + n("t"), n("n"), n("x")], saved: leavingCounts,
        confOf: Object.fromEntries(Object.entries(teams || {}).map(([k, t]) => [k, t.Conference])),
      }),
      likelyPros.length ? `${plural(likelyPros.length, "more has", "more have")} a first-round community grade and ${likelyPros.length === 1 ? "is" : "are"} likely to be in the NFL.` : "",
      lastYear ? `${plural(lastYear, "player is", "players are")} in ${lastYear === 1 ? "his" : "their"} final season of eligibility.` : "",
    ];
    return parts.filter(Boolean).join(" ");
  })();
  // 2027 | 2028 — two pages that read as a switch; it keeps the position.
  const keepPos = rosterPos ? `?pos=${rosterPos.toLowerCase()}` : "";
  const YearSwitch = (
    <nav aria-label="Roster season" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 3, padding: 3, margin: isMobile ? "0 0 10px" : "0 0 12px", width: isMobile ? "auto" : 270,  borderRadius: 12, background: "#fff", border: `1.5px solid ${tc1}` }}>
      {[SEASON, NEXT_SEASON].map((y) => {
        const on = y === rosterSeason;
        return (
          <Link key={y} to={`/portal/${teamSlug}/roster${y === NEXT_SEASON ? `/${y}` : ""}${keepPos}`} state={{ keepScroll: true }} aria-current={on ? "page" : undefined} style={{
            display: "flex", alignItems: "center", justifyContent: "center", minHeight: isMobile ? 36 : 32, borderRadius: 9, textDecoration: "none", background: on ? tc1 : "transparent", color: on ? inkOn(tc1) : tc1, fontWeight: 900, fontSize: 13, letterSpacing: "0.04em",
          }}>{y} Roster</Link>
        );
      })}
    </nav>
  );
  // The rest of the conference, one tap from this roster to theirs (user,
  // 2026-12-30: another school's roster is where most readers go next).
  const confName = CONF_LABEL[team?.Conference] || team?.Conference;
  const confTeams = Object.entries(teams || {}).filter(([k, t]) => team && k !== teamSlug && t.Conference === team.Conference).sort((a, b) => a[1].School.localeCompare(b[1].School));
  // All Teams, at its end, opens every school in place (on a phone it stays
  // put while the logos scroll).
  const allOpen = !!teamSlug && allTeamsAt === teamSlug;
  const AllTeamsButton = (
    <button type="button" aria-expanded={allOpen} aria-controls="all-team-rosters" onClick={() => setAllTeamsAt(allOpen ? "" : teamSlug)} style={{ flexShrink: 0, height: isMobile ? 40 : 36, padding: "0 11px", borderRadius: 10, border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase", whiteSpace: "nowrap", background: allOpen ? tc1 : "#fff", color: allOpen ? inkOn(tc1) : tc1, boxShadow: `0 0 0 1.5px ${tc1}` }}>
      All Teams <span aria-hidden="true">{allOpen ? "▴" : "▾"}</span>
    </button>
  );
  const ConfRow = team && (
    <>
    <nav aria-label={`${confName} rosters`} style={{ margin: "0 0 10px", display: "flex", alignItems: "flex-start", justifyContent: "center", gap: isMobile ? 8 : 6 }}>
      <div style={{ minWidth: 0, padding: 1, display: "flex", flexWrap: isMobile ? "nowrap" : "wrap", justifyContent: isMobile ? "flex-start" : "center", gap: 6, overflowX: isMobile ? "auto" : "visible", paddingBottom: isMobile ? 4 : 1 }}>
        {confTeams.map(([k, t]) => (
          <Link key={k} to={`/portal/${k}/${tabPath}`} title={`${t.School} ${rosterSeason} roster`} aria-label={`${t.School} ${rosterSeason} roster`} style={{ flexShrink: 0, width: isMobile ? 40 : 36, height: isMobile ? 40 : 36, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 10, background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,0.07), 0 0 0 1px #e6ebf2", textDecoration: "none", color: INK, fontSize: 11, fontWeight: 900 }}>
            {t.Logo1 ? <img src={t.Logo1} alt="" loading="lazy" style={{ width: 26, height: 26, objectFit: "contain" }} /> : t.Short || t.School.slice(0, 4)}
          </Link>
        ))}
      </div>
      <div style={{ padding: "1px 2px 1px 0" }}>{AllTeamsButton}</div>
    </nav>
    {allOpen && <PortalDirectory id="all-team-rosters" title={`Every Team's ${rosterSeason} Roster`} teams={teams} current={teamSlug} mine={team.Conference} tab={tabPath} color={tc1} isMobile={isMobile} style={{ margin: "0 0 14px", maxHeight: "60vh", overflowY: "auto", ...(isMobile ? { padding: "14px 6px" } : {}) }} />}
    </>
  );
  // The foot of the chart: one more roster to read, the rival's if there is one.
  const upNext = team ? nextSchool(teamSlug, teams) : null;
  const upTeam = upNext && teams[upNext.slug];
  const NextUp = upTeam && (
    <Link to={`/portal/${upNext.slug}/${tabPath}`} style={{ display: "flex", alignItems: "center", gap: isMobile ? 12 : 18, margin: "24px 0 4px", padding: isMobile ? "14px" : "18px 24px", borderRadius: 14, textDecoration: "none", background: upTeam.Color1 || BLUE, color: inkOn(upTeam.Color1 || BLUE) }}>
      {(upTeam.LogoDark || upTeam.Logo1) && <img src={upTeam.LogoDark || upTeam.Logo1} alt="" loading="lazy" style={{ width: isMobile ? 48 : 64, height: isMobile ? 48 : 64, objectFit: "contain", flexShrink: 0 }} />}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", opacity: 0.85 }}>{upNext.rival ? "Check on the rival" : "Next up"}</span>
        <span style={{ display: "block", marginTop: 2, fontSize: isMobile ? 17 : 24, fontWeight: 900, textTransform: "uppercase", lineHeight: 1.1 }}>{upTeam.School} {rosterSeason} Roster</span>
      </span>
      <span aria-hidden="true" style={{ flexShrink: 0, fontSize: 24, fontWeight: 900 }}>→</span>
    </Link>
  );
  // The last rebuild, or a portal move since.
  const rosterUpdated = Math.max(toMs(teamPage?.builtAt), 0, ...teamMoves.map((m) => m.ms || 0));
  const Counts = (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: isMobile ? "2px 12px" : "4px 20px", margin: isMobile ? "0 0 -4px" : "-2px 0 -4px", fontSize: isMobile ? 11 : 13, fontWeight: 800, color: "#5b6b84" }}>
      {(isNext ? [[onChart.length, "could return", INK], ...(ahead.pros.length ? [[ahead.pros.length, "likely NFL", tc1]] : []), [ahead.graduates.length, "graduating", "#c0392b"]]
        : [[staying.length - added, "returning", INK], [added, isMobile ? "portal adds" : "portal additions", "#2e7d32"], [signees.length, isMobile ? "signees" : `${SEASON} signees`, tc1], [departing.length, "departures", "#c0392b"]])
        .map(([n, label, color]) => <span key={label}><b style={{ color }}>{n}</b> {label}</span>)}
      {rosterUpdated > 0 && <time dateTime={new Date(rosterUpdated).toISOString()} style={{ color: "#66758c", fontWeight: 700 }}>Updated {new Date(rosterUpdated).toLocaleDateString("en-US", { month: "short", day: "numeric", year: isMobile ? undefined : "numeric", timeZone: "America/New_York" })}</time>}
    </div>
  );
  // The chart in a sentence or two — numbers only, no names (user,
  // 2026-12-21): crawlable, quotable, unique to each school. At the foot, so
  // the players come first (user, 2026-12-30).
  const AboutRoster = teamPage && (
    <div style={{ marginTop: 24 }}>
      {teamCard(`About This ${rosterSeason} Roster`, `${onChart.length + newClass.length} players`, (
        <div style={{ padding: isMobile ? "10px 12px" : "12px 18px", fontFamily: "Arial, sans-serif" }}>
          <p style={{ margin: 0, fontSize: isMobile ? 13 : 14, fontWeight: 600, lineHeight: 1.55, color: "#3d4b63" }}>{rosterSummary}</p>
          <p style={{ margin: "6px 0 0", fontSize: 12, fontWeight: 600, lineHeight: 1.5, color: "#66758c" }}>
            {isNext
              ? `Everyone on the ${SEASON} roster, one year older. Prospects with a first-round community grade for the ${SEASON} draft are listed as likely in the NFL; other early entries, future transfers and the ${NEXT_SEASON} signing class aren't projected.`
              : `Ordered by our transfer grades; stars show for players who came through the portal. Eligibility counts the ${SEASON} season. Tap a player for his career path.`}
          </p>
        </div>
      ))}
    </div>
  );
  const RosterView = team && (teamPage === undefined ? <LoadingSpinner label="Loading roster" size={32} minHeight="240px" /> : !teamPage ? notBuilt : (
    <>
      {ConfRow}
      {PosTabs}
      {Counts}
      {rosterPos ? (() => {
        // A position (user, 2026-11-17): returning players and transfers by
        // seasons left — 1, then 2, 3… (stars still order each group, never
        // shown off the portal); its signees in their own section; then
        // who's leaving — only the kinds that have someone (user,
        // 2026-11-17), "No departures." when nobody is.
        const g = shownGroups[0] || { players: [], hs: [] };
        // Class by seasons left in the coming season (user, 2026-11-17):
        // 1 Super Senior, 2 Senior, 3 Junior, 4 Sophomore; the incoming
        // class is the Freshman section below.
        const CLASS = { 1: "Super Senior", 2: "Senior", 3: "Junior", 4: "Sophomore" };
        const classLabel = (y) => (y === 99 ? "Class Not on File" : `${CLASS[y] || "Freshman"} (${y} ${y === 1 ? "Year" : "Years"} Remaining)`);
        // Every class has its heading, empty or not (user, 2026-12-27). A
        // player whose first season isn't on file goes in none of them.
        const yearOf = (r) => classOf(r) ?? 99;
        const years = [...new Set([...(rosterPos === "ATH" ? [] : [1, 2, 3, 4]), ...g.players.map(yearOf)])].sort((a, b) => a - b);
        const none = (text) => <div style={{ padding: "10px 14px", borderRadius: 12, background: "#fff", boxShadow: "0 0 0 1px #e6ebf2", fontSize: "13px", fontWeight: 800, color: "#8a97ab" }}>{text}</div>;
        // ATH is a recruiting label (user, 2026-11-18): just the commits —
        // no "No returning players.", and departures only if there are any.
        const ath = rosterPos === "ATH";
        return (
          <>
            {years.map((y) => {
              const list = g.players.filter((r) => yearOf(r) === y).sort(byDepth);
              return (
                <div key={y}>
                  {groupTitle(isNext && draftEligible(y) ? <>{classLabel(y)} <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 999, background: GOLD, color: INK, fontSize: isMobile ? 10 : 11, letterSpacing: "0.06em", verticalAlign: "middle", whiteSpace: "nowrap" }}>Draft Eligible</span></> : classLabel(y), list.length)}
                  {list.length ? chipGrid(list.map((r) => rosterChip(r, undefined, { noYears: true }))) : <div aria-hidden="true" style={{ height: isMobile ? 30 : 38 }} />}
                </div>
              );
            })}
            {!isNext && <div style={{ marginTop: ath && !g.players.length ? 0 : "22px" }}>
              {groupTitle(ath ? `${SEASON} Commits` : `Freshman (${SEASON} Commits)`, g.hs.length)}
              {g.hs.length ? chipGrid(g.hs.map((r) => rosterChip(r, "hs", { noYears: true }))) : <div aria-hidden="true" style={{ height: isMobile ? 30 : 38 }} />}
            </div>}
            {!(ath && !shownDeparting.length) && <div id="departures" style={{ marginTop: "28px" }}>
              {teamCard(isNext ? `${rosterPos} Off the ${NEXT_SEASON} Roster` : `${rosterPos} Departures`, `${shownDeparting.length} player${shownDeparting.length === 1 ? "" : "s"}`, null, { head: "#5b6b84" })}
              {shownDeparting.length ? departureGroups : none(isNext ? "No one leaves." : "No departures.")}
            </div>}
          </>
        );
      })() : (
        <>
          {shownGroups.map((g) => (
            <div key={g.pos || "other"}>
              {groupTitle(g.label, g.players.length + g.hs.length)}
              {chipGrid([...g.players.map((r) => rosterChip(r)), ...g.hs.map((r) => rosterChip(r, "hs"))])}
            </div>
          ))}
          <div id="departures" style={{ marginTop: "28px" }}>
            {teamCard(isNext ? `Off the ${NEXT_SEASON} Roster` : "Departures", `${shownDeparting.length} player${shownDeparting.length === 1 ? "" : "s"}`, null, { head: "#5b6b84" })}
            {shownDeparting.length ? departureGroups : <div style={{ padding: "10px 14px", borderRadius: 12, background: "#fff", boxShadow: "0 0 0 1px #e6ebf2", fontSize: "13px", fontWeight: 800, color: "#8a97ab" }}>{isNext ? "No one leaves." : "No departures."}</div>}
          </div>
        </>
      )}
      {AboutRoster}
      {NextUp}
    </>
  ));

  // ── Targets: the sim's needs, the admin's picks, the sim's suggestions ──
  // Need levels (user, 2026-11-18 — the sim's: engine needsOf, averaged
  // over the build's runs): Needs Upgrade (red), Needs Talent (orange),
  // Needs Depth (yellow), Set (green).
  const needLevel = (v) => (v >= 2.5 ? ["Needs Upgrade", "#c0392b"] : v >= 1.5 ? ["Needs Talent", "#e67e22"] : v >= 0.5 ? ["Needs Depth", "#d4a017"] : ["Set", "#2e7d32"]);
  // (No kickers or punters: user, 2026-12-27.)
  const needs = Object.entries(teamPage?.needs || {}).filter(([pos]) => pos !== "K" && pos !== "P").sort((a, b) => b[1] - a[1]);
  // Recommended Targets (user, 2027-01-02): one list. The admin's hand-added
  // players first (stars, then the admin's order), then the players users
  // sign most for the school in the Portal Sim (teamPage.fans,
  // server/portal/fanTargets.js), up to SIM_SPOTS; a school without enough
  // runs fills the rest with the sim's own fits. Sim players only once
  // they're IN the portal: We-Draft.com doesn't project who will enter.
  // Hidden by the admin (config/portalTargets skip) = off the list.
  const SIM_SPOTS = 20;
  const inPortalNow = new Set(all.filter((x) => x.status === "uncommitted" && x.poolId).map((x) => String(x.poolId)));
  // Committed or withdrew since the last build: off the list at once.
  const gone = new Set(all.filter((x) => x.status !== "uncommitted" && x.poolId && !inPortalNow.has(String(x.poolId))).map((x) => String(x.poolId)));
  const isGone = (t) => gone.has(String(t.id)) || ["c", "w"].includes(manualByPid.get(String(t.id))?.st);
  const fanList = teamPage?.fans?.list || [];
  const fanOf = new Map(fanList.map((t) => [String(t.id), t]));
  const adminRecs = (team && recs ? teamRecommendations(recs, teamSlug, locks) : []).filter((t) => !isGone(t))
    .map((t) => ({ ...t, src: "pick", ...(({ sims, pct, mi, kind, fit, wd } = {}) => ({ sims, pct, mi, kind, fit, wd }))(fanOf.get(String(t.id))), live: inPortalNow.has(String(t.id)) ? 1 : 0 }));
  const recIds = new Set(adminRecs.map((r) => String(r.id)));
  // In-portal sim picks (the build's, plus manual entries made since).
  const simRows = (list, src) => list
    .filter((t) => !recIds.has(String(t.id)) && !recs?.skip?.[teamSlug]?.[t.id] && !isGone(t) && (t.live || inPortalNow.has(String(t.id))))
    .map((t) => ({ ...t, src, rank: 0, live: 1, s: starsWithLocks(locks, { id: t.id, stars: t.s }) }));
  const fanRows = simRows(fanList, "fan").slice(0, SIM_SPOTS);
  const fanIds = new Set(fanRows.map((t) => String(t.id)));
  const fitRows = sortRecommendations(simRows(teamPage?.fans?.fits || teamPage?.targets || [], "fit").filter((t) => !fanIds.has(String(t.id))).slice(0, SIM_SPOTS - fanRows.length));
  const recList = [...adminRecs, ...fanRows, ...fitRows];
  // What left at each position, for the needs.
  const leftAt = {};
  departing.forEach((r) => { leftAt[r.pos] = (leftAt[r.pos] || 0) + 1; });
  // Targets who've picked a school: the build's, then anyone since (his own
  // record or a manual entry says so before the next one).
  const recRow = (t) => ({ ...t, got: 0 });
  const builtResults = (teamPage?.fans?.results || []).filter((r) => manualByPid.get(String(r.id))?.st !== "u" && !inPortalNow.has(String(r.id)));
  const resultIds = new Set(builtResults.map((r) => String(r.id)));
  const newResults = [...fanList.map((t, i) => ({ ...recRow(t), rank: i + 1 })), ...(team && recs ? teamRecommendations(recs, teamSlug, locks).map(recRow) : [])]
    .filter((t) => !resultIds.has(String(t.id)) && gone.has(String(t.id)))
    .map((t) => ({ ...t, move: all.find((x) => x.status === "committed" && String(x.poolId) === String(t.id)) }))
    .filter((t, i, l) => t.move && l.findIndex((x) => String(x.id) === String(t.id)) === i)
    .map(({ move: m, ...t }) => ({ ...t, to: m.to, ms: m.committedMs, got: portalTeamSlug(m.to) === teamSlug ? 1 : 0 }));
  const targetResults = [...newResults, ...builtResults].sort((x, y) => (y.ms || 0) - (x.ms || 0));
  const teamInk = inkOn(tc1);
  const publicRecs = (() => {
    // Recommended Targets (user, 2026-11-17): the admin's picks, plus the
    // sim's picks once they're actually IN the portal — We-Draft.com doesn't
    // project who will enter (the full sim list is admin only). One list:
    // stars, then the admin's order, then last name (sortRecommendations).
    const adminRecs = (team && recs ? teamRecommendations(recs, teamSlug, locks) : []).map((t) => ({ ...t, live: inPortalNow.has(String(t.id)) ? 1 : 0 }));
    const recIds = new Set(adminRecs.map((r) => String(r.id)));
    // In-portal sim picks (the build's, plus manual entries made since).
    const simLive = (teamPage?.targets || [])
      .filter((t) => !recIds.has(String(t.id)) && !["c", "w"].includes(manualByPid.get(String(t.id))?.st) && (t.live || inPortalNow.has(String(t.id))))
      .map((t) => ({ ...t, rank: 0, live: 1, s: starsWithLocks(locks, { id: t.id, stars: t.s }) }));
    return sortRecommendations([...adminRecs, ...simLive]);
  })();
  // What everyone but admins and Sim Beta users sees until the new Targets
  // pages open (utils/portalRelease.js); goes away with the switch.
  const publicTargets = () => {
    const wantsAt = (pos) => (teamPage?.wants || []).filter((w) => w.pos === pos);
    const NeedsCard = teamCard(`${T} Team Needs`, "Portal Sim projection", (
      <div style={{ padding: isMobile ? "8px 12px 12px" : "10px 18px 14px" }}>
        <div style={{ fontSize: "12px", fontWeight: 700, color: "#5b6b84", marginBottom: "8px", lineHeight: 1.5 }}>
          What the We-Draft.com Portal Sim expects {T} to need once players leave for the NFL Draft and the portal: starting spots to fill, starters to upgrade, and depth it&apos;s short on.
        </div>
        {needs.map(([pos, v]) => {
          const [label, color] = needLevel(v);
          const ws = wantsAt(pos);
          return (
            <div key={pos} style={{ display: "grid", gridTemplateColumns: isMobile ? "44px 1fr 70px" : "52px 1fr 86px minmax(0, 1.2fr)", alignItems: "center", gap: isMobile ? "8px" : "12px", padding: "6px 0", borderTop: "1px solid #f0f2f6" }}>
              <span style={{ fontSize: "13px", fontWeight: 900, color: tc1 }}>{pos}</span>
              <span style={{ height: "9px", borderRadius: "5px", background: "#eef1f5", overflow: "hidden" }}>
                <span style={{ display: "block", height: "100%", width: `${Math.min(100, (v / 3) * 100)}%`, background: color, borderRadius: "5px" }} />
              </span>
              <span style={{ fontSize: "11px", fontWeight: 900, color, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</span>
              {!isMobile && (
                <span style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                  {ws.map((w) => <span key={`${w.sub}${w.kind}`} style={{ fontSize: "11px", fontWeight: 900, color: tc1, background: `color-mix(in srgb, ${tc1} 9%, #fff)`, borderRadius: "999px", padding: "2px 8px", whiteSpace: "nowrap" }}>{WANT_LABEL[w.kind]}{w.sub ? ` · ${w.sub}` : ""}</span>)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    ));
    // A target row. t: { id, n, pos, sub, from, s, e, ht, wt, st, slug }.
    const chipStyle = (color, bg) => ({ fontSize: "11px", fontWeight: 900, color, background: bg, borderRadius: "999px", padding: "2px 8px", whiteSpace: "nowrap" });
    const TargetRow = ({ t, rank, chips }) => {
      const [first, ...rest] = String(t.n || "").split(" ");
      // Stars only for a player actually in the portal (the sim's targets are
      // mostly players still on rosters — ordered by stars, never shown).
      const p = { id: t.id, poolId: t.id, First: first, Last: rest.join(" "), Slug: t.slug, Position: t.pos, SubPosition: t.sub, from: t.from, elig: t.e ?? null, HeightInches: t.ht, Weight: t.wt, State: t.st, stars: t.s, status: t.live ? "uncommitted" : "", hideStars: !t.live };
      const chipNodes = <div style={{ marginTop: "5px", display: "flex", flexWrap: "wrap", gap: "4px" }}>{chips.map(([text, color, bg]) => <span key={text} style={chipStyle(color, bg)}>{text}</span>)}</div>;
      const stAbbr = t.st ? (String(t.st).length === 2 ? String(t.st).toUpperCase() : STATE_ABBR[t.st] || "") : "";
      if (isMobile) {
        return <MobileRow p={p} toNode={<ToCell p={{}} size={26} />} left={<span style={{ width: 18, flexShrink: 0, textAlign: "right", fontSize: "13px", fontWeight: 900, color: rank <= 3 ? GOLD : "#8a97ab" }}>{rank}</span>} extra={chipNodes} />;
      }
      return (
        <div className="wdb-row" style={{ display: "flex", alignItems: "center", gap: "14px", padding: "11px 18px", background: "#fff" }}>
          <div style={{ width: 28, flexShrink: 0, textAlign: "right", fontSize: "15px", fontWeight: 900, color: rank <= 3 ? GOLD : "#8a97ab", fontVariantNumeric: "tabular-nums" }}>{rank}</div>
          <div style={{ width: 52, flexShrink: 0, display: "flex", justifyContent: "center" }}>{p.hideStars ? null : <TransferStars stars={t.s} />}</div>
          <EligChip p={p} />
          <span style={{ flexShrink: 0, width: 52, textAlign: "center", fontSize: "14px", fontWeight: 900, color: BLUE, background: "#eaf1ff", padding: "5px 0", borderRadius: "6px" }}>{t.sub || t.pos || "—"}</span>
          {/* From → ? (where he lands is still open), as on the board. */}
          <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: "4px", padding: "5px 7px", borderRadius: "10px", background: "#f7f9fc", border: "1px solid #eef1f5" }}>
            <SchoolMark name={t.from} size={34} title={`From ${t.from}`} />
            <span aria-hidden="true" style={{ color: "#b8c2d1", fontWeight: 900, fontSize: "14px" }}>→</span>
            <ToCell p={{}} size={34} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <NameLink p={p} hover style={{ color: BLUE, fontWeight: 900, fontSize: "20px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, display: "block" }} />
            {chipNodes}
          </div>
          {/* Size up big, then his home state as its /hs silhouette (user
              2026-11-21) — the state's name on hover. */}
          <div style={{ flexShrink: 0, textAlign: "right", lineHeight: 1.2 }}>
            {t.ht && <div style={{ fontSize: "19px", fontWeight: 900, color: INK, fontVariantNumeric: "tabular-nums" }}>{formatHeight(t.ht)}</div>}
            {t.wt && <div style={{ fontSize: "15px", fontWeight: 800, color: "#5b6b84", fontVariantNumeric: "tabular-nums" }}>{t.wt} lbs</div>}
          </div>
          <div style={{ width: 48, flexShrink: 0, display: "flex", justifyContent: "center" }}>
            {stAbbr && <StateShape abbr={stAbbr} size={44} glow={false} title={stateName(stAbbr)} />}
          </div>
        </div>
      );
    };
    const recList = publicRecs;
    const FIT = { starter: "Would start", rotation: "Rotation", depth: "Depth" };
    const recChips = (t) => [
      [t.kind ? `${t.sub || t.pos} · ${WANT_LABEL[t.kind] || "Need"}` : t.sub || t.pos, tc1, `color-mix(in srgb, ${tc1} 9%, #fff)`],
      ...(FIT[t.fit] ? [[FIT[t.fit], BLUE, "#eaf1ff"]] : []),
      ...(!t.kind && t.from ? [[`From ${t.from}`, "#5b6b84", "#eef1f5"]] : []),
      ...(t.live ? [["In the Portal", "#2e7d32", "#e8f5e9"]] : []),
    ];
    return team && (teamPage === undefined ? <LoadingSpinner label="Loading" size={32} minHeight="240px" /> : !teamPage ? notBuilt : (
      <>
        {teamCard(`${T} Recommended Targets`, `${recList.length} player${recList.length === 1 ? "" : "s"}`, (
          recList.length === 0
            ? teamEmpty(isAdmin ? "No recommendations yet. Add them in Admin → Players → Transfer Portal → Targets; the sim's picks join as they enter the portal." : `No recommended targets for ${T} yet.`)
            : <div>{recList.map((t, i) => <TargetRow key={t.id} t={t} rank={i + 1} chips={recChips(t)} />)}</div>
        ))}
        <div id="needs" style={{ scrollMarginTop: 90 }}>{NeedsCard}</div>
      </>
    ));
  };
  const TargetsView = !portalBeta ? publicTargets() : team && (teamPage === undefined || !recs || loading ? <LoadingSpinner label="Loading" size={32} minHeight="240px" /> : !teamPage ? notBuilt : (
    <TeamTargets T={T} teamSlug={teamSlug} team={team} teams={teams} list={recList} results={targetResults} needs={needs} left={leftAt} fans={teamPage.fans}
      updated={Math.max(teamPage.fans?.updated || 0, toMs(teamPage.builtAt))} needLevel={needLevel} c1={tc1} c2={tc2} ink={teamInk} hidden={(t) => !!recs?.skip?.[teamSlug]?.[t.id] || isGone(t)} isMobile={isMobile} isAdmin={isAdmin} />
  ));

  // ── Transfers: the page itself (user, 2026-12-27) ──
  // (The needs are as of the last rebuild: a position someone has since
  // committed at isn't called one until the next.)
  const filled = new Set((incomingRows || []).map((r) => r.Position));
  const topNeeds = needs.filter(([pos, v]) => v >= 1.5 && !filled.has(pos)).slice(0, 3).map(([pos]) => POSITION_PLURAL[pos]?.toLowerCase() || pos);
  const teamNote = commits?.teams?.[teamSlug]?.note || "";
  const teamUpdated = Math.max(0, ...teamMoves.map((m) => m.ms), toMs(commits?.teams?.[teamSlug]?.at), ...(incomingRows || []).map((r) => toMs(commitNoteAt(commits, { wd: r.wd || r.id, pid: r.poolId }))));
  const summary = team && incomingRows ? teamPortalSummary({ school: T, season: SEASON, incoming: incomingRows, leaving: leavingRows, needs: topNeeds }) : "";
  const videoRow = teamVideo && incomingRows?.find((r) => (r.wd || r.id) === teamVideo.pid);
  const VideoInline = !rail && teamVideo ? (
    <PortalVideo found={teamVideo} isMobile={isMobile} color={tc1} gold={tc2} ink={teamInk}
      player={videoRow && { name: fullName(videoRow), slug: pageOf(videoRow) ? videoRow.Slug : "", line: `${videoRow.Position}, ${videoRow.from} to ${T}` }} />
  ) : null;
  // Where the newcomers fit: each one's position, top of the depth chart
  // down; nobody yet — the spots with the biggest needs.
  const newAt = groups.filter((g) => g.players.some((r) => r.f === "a")).map((g) => g.pos);
  const previewPos = (newAt.length ? newAt : needs.slice(0, 3).map(([pos]) => pos)).slice(0, 5);
  const DepthPreview = team && teamPage && previewPos.length > 0 && (
    <section style={{ marginBottom: 14 }}>
      {teamCard(newAt.length ? "Where the New Players Fit" : "Depth Chart: The Biggest Needs", null, null)}
      {previewPos.map((pos) => {
        const g = groups.find((x) => x.pos === pos);
        if (!g) return null;
        const top = g.players.filter((r, i) => i < 4 || r.f === "a").slice(0, 8);
        return <div key={pos}>{groupTitle(g.label, g.players.length + g.hs.length)}{chipGrid(top.map((r) => rosterChip(r)))}</div>;
      })}
      <div style={{ textAlign: "center", padding: "14px 0 4px" }}>
        <Link to={`/portal/${teamSlug}/roster`} style={{ color: tc1, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.05em", textDecoration: "none" }}>Full {T} depth chart →</Link>
      </div>
    </section>
  );
  const TransfersView = team && (
    <>
      <section style={{ background: "#fff", borderRadius: 14, borderLeft: `6px solid ${tc1}`, boxShadow: "0 1px 3px rgba(0,0,0,0.07), 0 0 0 1px #e6ebf2", padding: isMobile ? "14px 14px" : "18px 22px", marginBottom: 14, fontFamily: "Arial, sans-serif" }}>
        {teamUpdated > 0 && <time dateTime={new Date(teamUpdated).toISOString()} style={{ display: "block", fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: "#7a8597", marginBottom: 6 }}>Updated {new Date(teamUpdated).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" })}</time>}
        {teamNote.split(/\n{2,}/).filter((x) => x.trim()).map((x, i) => <p key={i} style={{ margin: "0 0 10px", fontSize: isMobile ? 16 : 17, lineHeight: 1.6, fontWeight: 600, color: INK }}>{x}</p>)}
        <p style={{ margin: 0, fontSize: isMobile ? 14 : 15, lineHeight: 1.6, fontWeight: 600, color: "#3a4352", minHeight: "1.6em" }}>{summary}</p>
      </section>
      {VideoInline && !incomingRows?.length ? null : !isMobile && VideoInline}
      {incomingRows === undefined || (incomingRows.length > 0 && incoming === undefined) ? <LoadingSpinner label="Loading" size={32} minHeight="240px" /> : incoming?.length > 0 ? (
        <section id="incoming" style={{ marginBottom: isMobile ? 18 : 22 }}>
          <h2 style={{ margin: isMobile ? "4px 4px 12px" : "4px 0 12px", fontSize: isMobile ? 20 : 28, fontWeight: 900, color: INK, textTransform: "uppercase", letterSpacing: "-0.01em", lineHeight: 1 }}>
            Incoming Transfers <span style={{ color: tc1 }}>({incoming.length})</span>
          </h2>
          <TeamIncoming list={incoming} schools={schools} isMobile={isMobile} afterFirst={isMobile ? VideoInline : null} />
        </section>
      ) : null}
      {DepthPreview}
      {!incoming?.length && SimPromo}
      <div id="leaving">{renderFeed(outMoves, { title: `Leaving ${T}`, emptyText: `No ${T} players in the ${SEASON} portal yet.` })}</div>
    </>
  );

  const TeamBody = team && (
    teamTab === "roster" ? RosterView
      : teamTab === "targets" ? TargetsView
        : TransfersView
  );
  // The bottom of a team page: its conference, each school's net (it was the
  // right rail until 2026-12-27 — that side is Mediavine's now).
  const confRows = team ? teamRows(Object.entries(teams || {}).filter(([, t]) => t.Conference === team.Conference)) : [];
  const ConfCard = team && (
    <div className="wdb-side" style={{ borderRadius: "14px", overflow: "hidden", background: "#fff", marginTop: 18 }}>
      <div className="wdb-sidehead" style={{ background: BLUE, padding: "12px 16px" }}>
        <h2 style={{ margin: 0, color: "#fff", fontWeight: 900, fontSize: "13px", letterSpacing: "0.14em", textTransform: "uppercase" }}>{team.Conference} Transfer Portal</h2>
      </div>
      <TeamTable rows={confRows} here={teamSlug} tint={tc1} />
    </div>
  );

  const Main = isTeam ? (
    // (PortalShell, around this, is wd-content on every tab: Mediavine's in-content ads.)
    <div style={{ fontFamily: "'Arial Black', Arial, sans-serif" }}>
      {!team ? <LoadingSpinner label="Loading" size={40} minHeight="300px" /> : (
        <>
          {TeamHero}
          {teamTab === "roster" ? <div style={isMobile ? undefined : { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "0 18px" }}>{TeamTabs}{YearSwitch}</div> : TeamTabs}
          {teamTab && VideoInline}
          {TeamBody}
          {!loading && ConfCard}
          <PortalDirectory teams={teams} current={teamSlug} mine={team.Conference} tab={tabPath} color={tc1} isMobile={isMobile} />
        </>
      )}
    </div>
  ) : (
    <div style={{ fontFamily: "'Arial Black', Arial, sans-serif" }}>
      {Hero}
      {isMobile && boardVideo && <PortalVideo found={boardVideo} isMobile color={BLUE} gold={GOLD} />}
      {isUpdates ? <>{MoveBar}{Feed}</> : <>{Filters}{ViewBar}{statsView ? StatsTable : List}</>}
    </div>
  );

  // ── The quick player card ──
  const CardModal = card && (() => {
    const r = cardRow || {};
    const hsRow = r.hsRow;
    const next = card.status === "committed" && card.to && card.to !== card.from ? card.to : "";
    const page = pageOf({ Slug: card.slug || r.slug });
    const lines = String(r.sl || "").split(" · ").filter(Boolean);
    const gone = card.fate === "n" ? "nfl" : card.fate === "x" ? "grad" : null;
    const shot = wdShot || (card.poolId && espnShot ? espnHeadshot(card.poolId) : "");
    // In the portal (any portal move): his stars. Otherwise none.
    const inPortal = ["uncommitted", "committed", "withdrawn"].includes(card.status) || ["p", "t", "a"].includes(card.fate);
    // Header in a school's colors, like the Portal Sim's card (user,
    // 2026-11-17): his new school once he's committed, else his own.
    const brandOf = (name) => (name ? teams?.[portalTeamSlug(name)] || schools[name] || null : null);
    const homeName = next || card.from || card.to || "";
    const tb = brandOf(homeName);
    const h1 = tb?.Color1 || BLUE;
    const h2 = tb?.Color2 || GOLD;
    const headBg = `linear-gradient(115deg, ${h1} 0%, ${h1} 50%, color-mix(in srgb, ${h2} 70%, ${h1}) 100%)`;
    const markOf = (b) => b?.LogoDark || b?.Logo1 || "";
    const homeMark = markOf(tb);
    // A logo on the team-color fill (its abbreviation when there's none).
    const HeadLogo = ({ name, size, muted = false }) => {
      const src = markOf(brandOf(name));
      return (
        <span title={name} style={{ width: size, height: size, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", filter: muted ? "grayscale(1)" : "none", opacity: muted ? 0.65 : 1 }}>
          {src ? <img loading="lazy" src={src} alt={name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} /> : <span style={{ fontSize: 11, fontWeight: 900 }}>{String(name || "").slice(0, 3).toUpperCase()}</span>}
        </span>
      );
    };
    const status = card.status === "uncommitted" ? ["In the Portal", GOLD] : next ? [`Committed to ${next}`, "#7ee2a8"]
      : card.status === "withdrawn" ? ["Withdrew", "#fff"] : gone === "nfl" ? ["Declared for the NFL Draft", GOLD] : gone === "grad" ? ["Out of eligibility", GOLD] : ["", "#fff"];
    const moving = card.status === "uncommitted" || !!next || !!gone;
    // His position (user, 2026-11-18 — restyled): a solid white tag in the
    // school's color, leading the stars / status line.
    const posTag = card.pos ? (
      <span style={{
        flexShrink: 0, display: "inline-flex", alignItems: "center", height: 20, padding: "0 8px", borderRadius: 5, background: "#fff",
        color: inkOn(h1) === "#fff" ? h1 : INK, fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", lineHeight: 1, boxShadow: "0 1px 4px rgba(0,0,0,0.25)",
      }}>{card.pos}</span>
    ) : null;
    const statusRows = gone === "nfl" ? [{ key: "nfl", name: `${SEASON} NFL Draft`, brand: { Logo1: NFL_ICON }, span: "Declared", accolades: [] }]
      : gone === "grad" ? [{ key: "grad", name: "Out of Eligibility", brand: { Logo1: GRAD_ICON.light }, span: `Final season ${SEASON - 1}`, accolades: [] }] : [];
    const rows = [...statusRows, ...career.rows];
    const box = (label, value) => (
      <div style={{ flex: 1, minWidth: 0, background: "#f7f9fc", border: "1px solid #eef1f5", borderRadius: "10px", padding: "8px 6px", textAlign: "center" }}>
        <div style={{ fontSize: "17px", fontWeight: 900, color: INK, lineHeight: 1.1 }}>{value || "—"}</div>
        <div style={{ marginTop: "3px", fontSize: "9px", fontWeight: 900, color: "#8a97ab", textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</div>
      </div>
    );
    const head = (t) => <div style={{ margin: "16px 0 10px", fontSize: "12px", fontWeight: 900, color: h1, textTransform: "uppercase", letterSpacing: "0.08em" }}>{t}</div>;
    return (
      <div role="dialog" aria-modal="true" aria-label={`${card.n} — player card`} onClick={() => setCard(null)} style={{
        position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 2000, background: "rgba(15,27,45,0.55)", display: "flex", alignItems: isMobile ? "flex-end" : "center", justifyContent: "center", padding: isMobile ? 0 : "20px",
      }}>
        <div onClick={(e) => e.stopPropagation()} style={{
          // Divided by the site's CSS zoom (--pz) so the card really fits the
          // screen and scrolls inside itself; contain keeps the wheel from
          // carrying on to the page (user 2026-11-21).
          width: isMobile ? "100%" : "500px", maxHeight: "calc(88vh / var(--pz, 1))", overflowY: "auto", overscrollBehavior: "contain", background: "#fff",
          borderRadius: isMobile ? "16px 16px 0 0" : "16px", boxShadow: "0 20px 50px rgba(0,0,0,0.3)", fontFamily: "'Arial Black', Arial, sans-serif",
        }}>
          {/* Header (the Portal Sim card's): his name on top, old school →
              where he's headed, stars / position / status; headshot on the
              right over his school's faded logo — no headshot, the logo
              itself in full color. */}
          <div style={{ position: "relative", overflow: "hidden", background: headBg, color: "#fff", borderBottom: `4px solid ${h2}` }}>
            <div style={{ position: "absolute", inset: 0, background: "radial-gradient(circle at 85% 120%, rgba(0,0,0,0.05), rgba(0,0,0,0.5) 70%)" }} />
            <div style={{ position: "relative", display: "flex", alignItems: "flex-end", gap: isMobile ? 8 : 12, padding: isMobile ? "14px 0 0 14px" : "18px 0 0 20px", minHeight: isMobile ? 120 : 140 }}>
              <div style={{ flex: 1, minWidth: 0, paddingBottom: isMobile ? 14 : 16 }}>
                {/* First name over last, each sized to fit. */}
                {(() => {
                  const [fn, ...rest] = String(card.n || "").split(" ");
                  const ln = rest.join(" ");
                  const line = { fontWeight: 900, textTransform: "uppercase", letterSpacing: "-0.01em", textShadow: "0 2px 12px rgba(0,0,0,0.35)", paddingRight: shot || homeMark ? 0 : 30 };
                  return (
                    <>
                      <FitLine text={ln ? fn : ""} max={isMobile ? 20 : 24} style={{ ...line, lineHeight: 1, opacity: 0.9, display: ln ? "block" : "none" }} />
                      <FitLine text={ln || fn} max={isMobile ? 34 : 44} style={{ ...line, lineHeight: 0.95 }} />
                    </>
                  );
                })()}
                {(card.from || card.to) && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: isMobile ? 10 : 12 }}>
                    {/* A signee has no old school: his new one. */}
                    <HeadLogo name={card.from || card.to} size={isMobile ? 30 : 36} muted={!!next || !!gone} />
                    {moving && <span aria-hidden="true" style={{ fontSize: isMobile ? 18 : 22, fontWeight: 900, opacity: 0.85 }}>→</span>}
                    {next ? <HeadLogo name={next} size={isMobile ? 30 : 36} />
                      : gone ? <DepartureIcon kind={gone} dark size={isMobile ? 30 : 36} />
                        : card.status === "uncommitted" ? <span aria-label="Undecided" style={{ width: isMobile ? 30 : 36, height: isMobile ? 30 : 36, flexShrink: 0, borderRadius: "50%", border: "2px dashed rgba(255,255,255,0.65)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: isMobile ? 15 : 18, fontWeight: 900 }}>?</span> : null}
                  </div>
                )}
                {(posTag || (inPortal && card.s) || status[0]) && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                    {posTag}
                    {inPortal && card.s ? <TransferStars stars={card.s} size="sm" /> : null}
                    {status[0] && <span style={{ fontSize: 12, fontWeight: 900, color: status[1], textShadow: "0 1px 6px rgba(0,0,0,0.4)" }}>{status[0]}</span>}
                  </div>
                )}
              </div>
              {shot
                ? (
                  <div style={{ position: "relative", flexShrink: 0, alignSelf: "flex-end", display: "flex" }}>
                    {/* His school's faded logo, centered behind his head. */}
                    {homeMark && <img src={homeMark} alt="" aria-hidden="true" style={{ position: "absolute", left: "50%", top: "42%", transform: "translate(-50%, -50%)", width: isMobile ? 130 : 160, height: isMobile ? 130 : 160, objectFit: "contain", opacity: 0.16, pointerEvents: "none" }} />}
                    <img src={shot} alt="" onError={() => setEspnShot(false)} style={{ position: "relative", height: isMobile ? 112 : 136, width: "auto", objectFit: "contain", filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.45))" }} />
                  </div>
                )
                : homeMark ? <img src={homeMark} alt={homeName} style={{ flexShrink: 0, width: isMobile ? 88 : 108, height: isMobile ? 88 : 108, objectFit: "contain", alignSelf: "center", margin: isMobile ? "0 14px 0 0" : "0 22px 0 0", filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.35))" }} /> : null}
            </div>
            <button type="button" aria-label="Close" onClick={() => setCard(null)} style={{ position: "absolute", top: 8, right: 8, zIndex: 2, background: "rgba(0,0,0,0.4)", border: "none", borderRadius: "50%", width: 28, height: 28, color: "#fff", fontSize: "17px", lineHeight: "28px", cursor: "pointer", padding: 0 }}>×</button>
          </div>
          <div style={{ padding: "14px 18px 18px" }}>
            <div style={{ display: "flex", gap: "6px" }}>
              {box("Height", card.ht ? formatHeight(card.ht) : "")}
              {box("Weight", card.wt ? `${card.wt}` : "")}
              {box("Elig. Left", card.e != null ? `${card.eEst ? "~" : ""}${card.e} ${card.e === 1 ? "yr" : "yrs"}` : hsRow ? "5 yrs" : "")}
              {box("Home", card.st || "")}
            </div>
            {career.hometown && <div style={{ marginTop: "8px", fontSize: "12px", fontWeight: 800, color: "#5b6b84" }}>Hometown: <span style={{ color: INK }}>{career.hometown}</span></div>}
            {cardRow === undefined ? <LoadingSpinner label="Loading" size={22} minHeight="90px" /> : (
              <>
                {head("Career Path")}
                {rows.length === 0 ? <div style={{ fontSize: "12px", fontWeight: 700, color: "#8a97ab" }}>No career history on file.</div> : (
                  <div style={{ position: "relative" }}>
                    {rows.map(({ key, ...x }, i) => <CareerStop key={key} {...x} isMobile last={i === rows.length - 1} />)}
                  </div>
                )}
                {lines.length > 0 && (
                  <>
                    {head(`${SEASON - 1} Stats`)}
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      {lines.map((l) => <div key={l} style={{ fontSize: "14px", fontWeight: 900, color: INK }}>{l}</div>)}
                    </div>
                  </>
                )}
              </>
            )}
            {page && (
              <Link to={page} onClick={() => setCard(null)} style={{ marginTop: "16px", display: "block", textAlign: "center", padding: "11px", borderRadius: "10px", background: BLUE, color: "#fff", fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.06em", textDecoration: "none" }}>
                View We-Draft Profile →
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  })();

  // ── SEO — from the URL (and the team's name once the teams are in), so a
  // prerender gets real tags before the data loads. ──
  const seo = (() => {
    const base = "https://we-draft.com/portal";
    if (isTeam) {
      const name = T || teamSlug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
      const url = `${base}/${teamSlug}${tabPath ? `/${tabPath}` : ""}`;
      if (teamTab === "targets" && !portalBeta) return {
        url, title: `${name} Transfer Portal Targets ${SEASON} and Team Needs | We-Draft.com`,
        description: `${name} transfer portal targets for ${SEASON}: ${publicRecs.length ? `${joinNames([...publicRecs.slice(0, 3).map((t) => t.n), ...(publicRecs.length > 3 ? ["more"] : [])])}, with` : "recommended targets with"} transfer star ratings, plus the team needs they would fill, position by position.`,
      };
      if (teamTab === "targets") return {
        url, title: `${name} Transfer Portal Targets ${SEASON}: Who Fans Want & Team Needs | We-Draft.com`,
        description: `${name} transfer portal targets for ${SEASON}: ${recList.length ? `${joinNames([...recList.slice(0, 3).map((t) => t.n), ...(recList.length > 3 ? ["more"] : [])])}, with` : "the players fans want most, with"} how often fans sign them, where the mock portal has each one, and the team needs they would fill.`,
      };
      if (isNext) return {
        url, title: `${name} Football Roster ${NEXT_SEASON}: Returning Players & Depth Chart | We-Draft.com`,
        description: `Who could be back for ${name} in ${NEXT_SEASON}: the projected football roster by position and class, which players are draft eligible, and everyone in their final season in ${SEASON}.`,
      };
      if (teamTab === "roster") return {
        // "{team} football roster" leads, "depth chart" second (user,
        // 2026-12-21; Ahrefs: roster out-searches depth chart for every team,
        // both easy — and school sites don't post the new roster until spring
        // or add transfers until they're official). Year-free phrases are what
        // people search; "football" keeps Utah/Jazz-style names apart.
        url, title: `${name} Football Roster & Depth Chart ${SEASON}: Projected Transfers & Signees | We-Draft.com`,
        description: `${name}'s projected ${SEASON} football roster and depth chart, position by position: returning players, transfer portal additions and the ${SEASON} signing class, plus every departure to the portal, the NFL Draft and graduation.`,
      };
      return {
        url, title: `${name} Transfer Portal ${SEASON}: Commits, Departures & Depth Chart | We-Draft.com`,
        description: incomingRows?.length
          ? `${name} has ${incomingRows.length} transfer portal commitment${incomingRows.length === 1 ? "" : "s"} for ${SEASON}: ${joinNames([...[...incomingRows].sort((a, b) => (b.stars || 0) - (a.stars || 0)).slice(0, 3).map(fullName), ...(incomingRows.length > 3 ? ["more"] : [])])}. Star ratings, write-ups, who's leaving and the updated depth chart.`
          : `${name}'s ${SEASON} transfer portal tracker: every commitment as it happens with transfer star ratings, who's leaving and the updated depth chart.`,
      };
    }
    if (isUpdates) return {
      url: `${base}/news/updates`, title: `${SEASON} Transfer Portal Updates: Latest Entries, Commitments and Withdrawals | We-Draft.com`,
      description: `The latest ${SEASON} college football transfer portal moves, newest first: who entered, who committed and where, and who withdrew, with transfer star ratings.`,
    };
    const what = posLabel ? `${posLabel} ` : "";
    return {
      url: `${base}${position ? `/${position.toLowerCase()}` : ""}`,
      title: `${SEASON} College Football ${what}Transfer Portal Tracker${statusLabel && status ? ` · ${statusLabel}` : ""} | We-Draft.com`,
      description: `Every ${what ? what.toLowerCase() : "college football player "}in the ${SEASON} transfer portal: transfer star ratings, seasons of eligibility left, previous school, commitments and home state.`,
    };
  })();

  // A team page's structured data: the page and when it last changed, its
  // class (or its targets, on that tab) as a list, and where it sits.
  const teamImage = isTeam && !teamTab ? leadGraphic(incoming) : null;
  const teamLd = !isTeam || !team ? null : (() => {
    const site = "https://we-draft.com";
    const list = teamTab === "targets" ? recList.slice(0, 20).map((t) => ({ name: t.n, slug: t.slug, description: `${t.sub || t.pos}, from ${t.from}` }))
      : teamTab ? [] : (incoming || []).map((x) => ({ name: fullName(x), slug: x.entry.slug, description: `${x.Position}, ${x.from} to ${T}` }));
    return { "@context": "https://schema.org", "@graph": [
      { "@type": "CollectionPage", "@id": `${seo.url}#webpage`, url: seo.url, name: seo.title.replace(/ \| We-Draft\.com$/, ""), description: seo.description, inLanguage: "en-US",
        isPartOf: { "@type": "WebSite", "@id": `${site}/#website`, url: `${site}/`, name: "We-Draft.com" }, breadcrumb: { "@id": `${seo.url}#breadcrumb` },
        about: { "@type": "SportsTeam", name: `${T} ${team.Mascot || ""}`.trim(), sport: "American Football" },
        ...((teamTab === "roster" ? rosterUpdated : teamUpdated) ? { dateModified: new Date(teamTab === "roster" ? rosterUpdated : teamUpdated).toISOString() } : {}), ...(list.length ? { mainEntity: { "@id": `${seo.url}#list` } } : {}),
        ...(teamImage ? { primaryImageOfPage: { "@type": "ImageObject", url: teamImage.url, width: 1080, height: 1350 } } : {}) },
      ...(list.length ? [{ "@type": "ItemList", "@id": `${seo.url}#list`, name: teamTab ? `${T} transfer portal targets` : `${T} incoming transfers`, numberOfItems: list.length,
        itemListElement: list.map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, description: x.description, ...(pageOf({ Slug: x.slug }) ? { url: `${site}/player/${x.slug}` } : {}) })) }] : []),
      { "@type": "BreadcrumbList", "@id": `${seo.url}#breadcrumb`, itemListElement: [["Home", "/"], ["Transfer Portal", "/portal"], [T, `/portal/${teamSlug}`], ...(teamTab ? [[teamTab === "targets" ? "Targets" : "Depth Chart", `/portal/${teamSlug}/${teamTab}`]] : []), ...(isNext ? [[String(NEXT_SEASON), `/portal/${teamSlug}/${tabPath}`]] : [])]
        .map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${site}${path}` })) },
    ] };
  })();

  if (embedded && isUpdates) {
    return (
      <>
        <style>{BOARD_MODERN_STYLE}</style>
        {CardModal}
        <div className="wdb" style={{ fontFamily: "'Arial Black', Arial, sans-serif" }}>{MoveBar}{Feed}</div>
      </>
    );
  }
  return (
    <>
      <Helmet>
        <title>{seo.title}</title>
        <meta name="description" content={seo.description} />
        <link rel="canonical" href={seo.url} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={seo.title} />
        <meta property="og:description" content={seo.description} />
        <meta property="og:url" content={seo.url} />
        <meta property="og:site_name" content="We-Draft.com" />
        {teamImage && <meta property="og:image" content={teamImage.url} />}
        {teamImage && <meta property="og:image:width" content="1080" />}
        {teamImage && <meta property="og:image:height" content="1350" />}
        {teamImage && <meta property="og:image:alt" content={teamImage.alt} />}
        {teamImage && <meta name="twitter:image" content={teamImage.url} />}
        {teamImage && <meta name="robots" content="max-image-preview:large" />}
        <meta name="twitter:card" content={teamImage ? "summary_large_image" : "summary"} />
        {teamLd && <script type="application/ld+json">{JSON.stringify(teamLd)}</script>}
        <meta name="twitter:title" content={seo.title} />
        <meta name="twitter:description" content={seo.description} />
      </Helmet>
      <style>{BOARD_MODERN_STYLE}</style>
      <style>{"@container (max-width: 265px) { .tp-chip-stars { display: none !important; } }"
        + " @keyframes tpHeroDrift { 0% { transform: translate(0, 0); } 100% { transform: translate(-80px, -46px); } }"
        + " @keyframes tpHeroSpotlight { 0%, 100% { opacity: 0.7; } 50% { opacity: 1; } }"
        + " .tp-hero-btn { transition: filter 0.15s ease, background 0.15s ease; } .tp-hero-btn:hover { filter: brightness(1.12); } .tp-hero-btn.ghost:hover { background-color: rgba(255,255,255,0.18) !important; border-color: #fff !important; }"
        + " .tp-sim-ad { transition: transform 0.15s ease, box-shadow 0.15s ease; } .tp-sim-ad:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(0,0,0,0.25) !important; }"
        + " .tp-hero-home { transition: transform 0.15s ease, opacity 0.15s ease; } .tp-hero-home:hover { opacity: 0.9; } a.tp-hero-home:hover img { transform: scale(1.04); transition: transform 0.15s ease; } h1 a.tp-hero-home:hover { text-decoration: underline !important; text-underline-offset: 4px; text-decoration-thickness: 2px !important; }"
        + " @media (prefers-reduced-motion: reduce) { [style*='tpHero'] { animation: none !important; } }"}</style>
      {CardModal}
      {/* Phones: the page never moves sideways (user, 2026-11-18) — rows of
          pills scroll inside their own strips instead. */}
      {isMobile && <style>{"html, body { overflow-x: clip; }"}</style>}
      {isMobile && <style>{".wd-mobile-filter-grid button { width: 100%; box-sizing: border-box; text-align: center; } .wd-mobile-filter-grid > *:last-child:nth-child(odd) { grid-column: 1 / -1; }"}</style>}
      {isTeam ? (
        <PortalShell rail={rail} isMobile={isMobile} video={rail && teamVideo ? <PortalVideo rail found={teamVideo} color={tc1} gold={tc2} ink={teamInk} /> : null}>
          <div className="wdb">{Main}</div>
        </PortalShell>
      ) : isMobile ? (
        <div className="wdb" style={{ padding: "4px 10px 60px", display: "flex", flexDirection: "column", gap: "20px" }}>
          {Main}
          {Sidebars && <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>{Sidebars}</div>}
        </div>
      ) : (
        <div className="wdb" style={{ maxWidth: homageRetired() ? "1648px" : "1900px", margin: "0 auto", padding: "10px 24px 60px", display: "grid", gridTemplateColumns: homageRetired() ? `minmax(0, 1300px) ${boardVideo ? 320 : 280}px` : "280px minmax(0, 1300px) 280px", gap: "20px", alignItems: "start" }}>
          {/* The left ad column goes once a network runs (Mediavine dual edge rails, user 2026-12-21: "we can go rail") — the open space either side is theirs. */}
          {!homageRetired() && <div style={{ position: "sticky", top: "20px" }}><SideRailAd isMobile={isMobile} /></div>}
          {Main}
          <div className="wd-sticky-fit" style={{ position: "sticky", top: "20px", display: "flex", flexDirection: "column", gap: "18px" }}>
            {boardVideo && <PortalVideo rail found={boardVideo} color={BLUE} gold={GOLD} />}
            {Sidebars}
          </div>
        </div>
      )}
    </>
  );
}
