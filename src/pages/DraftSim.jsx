// src/pages/DraftSim.jsx
//
// Draft Sim — /draftsim and /draftsim/:team. A simulated NFL draft run like
// a broadcast: CPU teams pick off the community board weighted by their own
// staff's draft history (utils/draftSim/engine.js), trades happen on the
// site's trade chart, and an analyst desk reacts to every pick
// (utils/draftSim/analysts.js).
//
// /draftsim/2028 (and /draftsim/2028/:team) drafts the 2028 class instead of
// 2027 (SIM_YEARS) — only as
// many rounds as its board can fill (maxRounds); the setup screen switches
// between them.
//
// A finished class with a next one (2027 → 2028) offers to carry the draft
// over: the next class drafted on top of it (weeklyMock.js carryOverData —
// needs a year on, the Weekly Mock's position rules for CPU teams, the order
// shuffled in tiers, the run's trades of next year's picks carried, its
// picks on the Roster tab), same teams and settings, on the Expanded Board
// as a next-class run starts. Both years' results show at the end
// (SimResults DoubleResults), saved as one draft. The setup screen's
// "2027 + 2028" (config.double) does it on its own: when 2027's done, a
// screen in between (SimResults CarryInterlude — the recap, the 2028 order,
// what changed) and a button to begin 2028.
//
// /draftsim/tb is the marketed entry: it skips setup and starts the draft
// right away with the default settings, the Buccaneers as the user's team
// ("Drafting as the Buccaneers" on the stage first). /draftsim is the setup
// screen — any number of teams (or none, and just watch), rounds, speed and
// desk chatter; the live sim's Settings button comes back here with its
// teams still picked. "My Board" drafts off the signed-in user's own round
// grades instead of the community's (engine applyMyGrades). The setup
// screen's My Drafts tab (?tab=saved) lists the user's saved sims
// (components/draftSim/SavedSims.jsx). Linked from the mock drafts hub (MockDraftHub.jsx) —
// the hand-built, written mocks stay there.
import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { SimHero } from "../components/draftSim/simHero";
import RedraftGuide from "../components/draftSim/RedraftGuide";
import { loadWeeklyMockSummary, weeklyMockDate, weeklyYearHref } from "../utils/weeklyMockNews";
import LoadingSpinner from "../components/LoadingSpinner";
import { useMobileStuckPageWatchdog } from "../hooks/useMobileStuckPageWatchdog";
import { useNavTuck } from "../utils/navTuck";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import { loadSimSetup, loadSimData, loadExpandedBoard, loadMyGrades, SIM_YEAR, SIM_YEARS, REDRAFT_YEARS, WEDRAFT_BOARD_YEARS, isRedraft, classRounds, teamNamer, udfaYear } from "../utils/draftSim/data";
import { applyBoardOrder, applyMyGrades, teamHaul, shuffleOrder, relabelOrder, orderTeams, randomTeamMap, swapTeams, CPU_TRADES, VARIANCE, DEFAULT_VARIANCE, FAN_PULL, DEFAULT_FAN_PULL } from "../utils/draftSim/engine";
import { useAuth } from "../context/AuthContext";
import { countSim, countTeams, countUserPick, flushPicks } from "../utils/draftSim/stats";
import { countDynasty } from "../utils/dynastySim/stats";
import { countRedraftRun, countRedraftDone, countRedraftPick, flushRedraftPicks } from "../utils/draftSim/redraftStats";
import { recordSimProfile, extendStreak, extendGuestStreak, onDefaults, PROFILE_PATH } from "../utils/draftSim/simProfile";
import { CHATTER, DEFAULT_CHATTER } from "../utils/draftSim/analysts";
import { setHeadshotOverrides } from "../components/draftSim/simHeadshots";
import { DYNASTY_YEARS } from "../utils/dynastySim/engine";
import { useIsMobile, BLUE, GOLD } from "../components/MockDraftKit";
import useDraftSim, { SPEEDS, DEFAULT_SPEED } from "../components/draftSim/useDraftSim";
import SimBroadcast, { SIM_CSS, introHeadline } from "../components/draftSim/SimBroadcast";
import SimAdDock from "../ads/SimAdDock";
import SimResults, { DoubleResults, CarryInterlude } from "../components/draftSim/SimResults";
import VideoStage, { VIDEO_FRAME, readVideoMode, writeVideoMode } from "../components/draftSim/VideoMode";
import { isCreator } from "../utils/creators";
import CreatorRecap from "../components/draftSim/CreatorRecap";
import { createVideoLog } from "../utils/draftSim/videoLog";
import SavedSims from "../components/draftSim/SavedSims";
import SimProfile from "../components/draftSim/SimProfile";
import SimCommunity, { SubTabs } from "../components/draftSim/SimCommunity";
import RecentSims from "../components/draftSim/RecentSims";
import TeamSimHub from "../components/draftSim/TeamSimHub";
import SimSetupGuide from "../components/draftSim/SimSetupGuide";
import useSimBadges from "../components/draftSim/useSimBadges";
import { BadgeToasts } from "../components/draftSim/SimBadges";
import { RECENT_PATH, COMMUNITY_PATH } from "../utils/draftSim/publicSims";
import { anchorHeight } from "../ads/anchorWatch";
import MarginAds from "../components/MarginAds";
import { useFullscreenHandoff, useSiteFullscreen } from "../components/SiteFullscreenButton";
import { cssRect, viewportCssHeight } from "../utils/pageZoom";
import UdfaFrenzy from "../components/draftSim/UdfaFrenzy";

const BODY = "Arial, sans-serif";
const FONT = "'Arial Black', Arial, sans-serif";
const STAGE_BG = "radial-gradient(1200px 500px at 50% -10%, #12305c 0%, #070d18 60%), #070d18";
const ROUND_OPTIONS = [1, 2, 3, 4, 5, 6, 7];
const DEFAULT_ROUNDS = 7;
// Classes whose sims and mocks start on the Expanded Board (a thin site board).
const EXPANDED_YEARS = ["2028"];
// Mock Draft mode's default.
const MOCK_ROUNDS = 1;
// .wd-main pads every page 10px below the navbar (index.css, 2026-12-22 —
// was 80 + 25); the sim's dark stage runs right up to the navbar instead of
// leaving a white strip.
const APP_TOP_PADDING = 10;
// On mobile it runs right up to the navbar's bottom edge and fills the screen below. Phones
// pad the body to the 66px navbar already and .wd-main 8px (index.css, 2026-11-20 navbar
// rework) — so it pulls up just those 8px (it pulled up 39 for the old 80 + 25, which hid
// the tabs under the navbar — user, 2026-12-17).
const MOBILE_MAIN_PADDING = 8;
const MOBILE_NAV_HEIGHT = 66;

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

// Enough rounds that the user gets a pick: stretched only when none of
// their teams picks in the rounds chosen (a lone team without a
// 1st-rounder still drafts) — not to reach every team's first pick, or one
// team that traded its 1st turns a one-round draft into two.
function roundsFor(order, teams, rounds) {
  const firsts = teams.map((t) => Math.min(...order.filter((p) => (p.Traded || p.Team) === t).map((p) => p.Round))).filter(Number.isFinite);
  return firsts.length ? Math.max(rounds, Math.min(...firsts)) : rounds;
}

// The centered content column. contentRef: the one the side ads center
// in the gutters beside. Wide (the sim, its results): 1320px, growing on a
// big screen to fill it — up to 2200px — while leaving each gutter about
// 380px, enough for a full-size side ad (MarginAds scales them to fit).
const WIDE_MAX = "max(1320px, min(2200px, calc(100vw / var(--pz, 1) - 760px)))";
// max: a width of its own (Community: its margins hold the team list and Rising).
// flush: no top padding (a bar sits above it — PageTabs).
function Column({ wide, max, flush, isMobile, contentRef, children }) {
  return (
    <div ref={contentRef} data-sim-col="" style={{ maxWidth: max || (wide ? WIDE_MAX : 1100), margin: "0 auto", padding: isMobile ? `${flush ? 0 : 12}px 10px 60px` : `${flush ? 0 : 18}px 20px 60px`, fontFamily: FONT }}>
      {children}
    </div>
  );
}

// page: "profile" (/draftsim/profile), "community" (/draftsim/community)
// or "recent" (/draftsim/recent, Community's Recent Drafts) — a page of its
// own, with the setup screen's tabs over it.
// Every class the sim can open: the draft classes, then past drafts to re-draft.
const ALL_YEARS = [...SIM_YEARS, ...REDRAFT_YEARS];
const PAGE_PATHS = { profile: PROFILE_PATH, community: COMMUNITY_PATH, drafts: RECENT_PATH };
const PROFILE_VIEWS = [["profile", "Profile"], ["drafts", "My Drafts"]];
export default function DraftSim({ page = null }) {
  // /draftsim/:team, /draftsim/:year (a SIM_YEARS year in the team slot) or
  // /draftsim/:year/:team.
  const params = useParams();
  const pathYear = params.year || (ALL_YEARS.includes(params.team) ? params.team : null);
  const teamParam = pathYear && !params.year ? null : params.team;
  const team = teamParam ? teamParam.toUpperCase() : null;
  const location = useLocation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const year = ALL_YEARS.includes(pathYear) ? pathYear : SIM_YEAR;
  const yearPath = year === SIM_YEAR ? "" : `/${year}`;
  const { user, profile } = useAuth();
  const admin = profile?.role === "admin";
  const [setup, setSetup] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  // config: null on the setup screen; { teams, rounds, speed, chatter, board, seed } once started.
  const [config, setConfig] = useState(null);
  const [pending, setPending] = useState(null);
  // The Expanded Board (hidden players in), loaded the first time a run asks.
  const [expandedBoard, setExpandedBoard] = useState(null);
  // The teams picked on the setup screen (the side ads default to one).
  const [setupTeams, setSetupTeams] = useState([]);
  const contentRef = useRef(null);
  const tabsRef = useRef(null);
  // The signed-in user's own grades ({} signed out or unreadable), for My Board.
  const [myGrades, setMyGrades] = useState(null);
  // A finished run: its results sit under the setup screen's tabs, "New
  // Draft" as "This Draft". Sim Profile and Community open in place (doneTab,
  // doneView) rather than by route — another route remounts the page and
  // the run's gone; This Draft brings the results back. null until the run's
  // finished.
  const [doneTab, setDoneTab] = useState(null);
  const [doneView, setDoneView] = useState({ profile: "profile" });
  // Carrying a finished run over to the next class (carryOver below) — loading it.
  const [carrying, setCarrying] = useState(false);
  useEffect(() => { setDoneTab(null); }, [config]);
  // Full screen on the sim is always the sim's own, ad-free view (user,
  // 2026-11-21): a run that starts while the whole site is full screen
  // takes it over (SiteFullscreenButton.jsx useFullscreenHandoff), and the
  // setup screen drops the gutter ads while the site is full screen.
  const simFsRef = useRef(null);
  const siteFullscreen = useSiteFullscreen();
  useFullscreenHandoff(simFsRef, !!config && !(doneTab && doneTab !== "new") && !!setup && !error);
  const openDoneTab = (t) => {
    // Those tabs sit outside the fullscreen wrapper (it's hidden for them).
    if (t !== "new" && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    setDoneTab(t);
    window.scrollTo(0, 0);
  };

  // The whole page dark while it's up — the strip the body's navbar padding
  // leaves above the stage, the footer and anything under it (SIM_CSS).
  useEffect(() => {
    document.documentElement.classList.add("wd-sim-dark");
    return () => document.documentElement.classList.remove("wd-sim-dark");
  }, []);

  useEffect(() => {
    setMyGrades(null);
    if (!user?.uid) { setMyGrades({}); return undefined; }
    let live = true;
    loadMyGrades(user.uid).then((g) => live && setMyGrades(g)).catch((e) => { console.error("Draft sim my grades error:", e); if (live) setMyGrades({}); });
    return () => { live = false; };
  }, [user?.uid]);
  // How many of this class's board they've graded (null while loading).
  const myCount = data && myGrades ? data.board.filter((p) => myGrades[p.id] != null).length : null;

  useEffect(() => {
    setSetup(null);
    setData(null);
    setExpandedBoard(null);
    setError(false);
    let live = true;
    loadSimSetup(year).then((s) => live && setSetup(s)).catch((e) => { console.error("Draft sim setup error:", e); if (live) setError(true); });
    // Warm the full board while the user's choosing.
    loadSimData(year).then((d) => { if (d.headshots) setHeadshotOverrides(d.headshots); if (live) setData(d); }).catch((e) => { console.error("Draft sim data error:", e); if (live) setError(true); });
    return () => { live = false; };
  }, [year]);

  // The Expanded Board, once a run (started or waiting to) wants it.
  const wantsExpanded = !!((config?.expanded && !config.carry) || pending?.expanded);
  useEffect(() => {
    if (!wantsExpanded || expandedBoard) return;
    loadExpandedBoard(year).then(setExpandedBoard).catch((e) => { console.error("Draft sim expanded board error:", e); setError(true); });
  }, [wantsExpanded, expandedBoard, year]);

  // A start pressed before the board (or, for My Board, their grades) finished loading.
  useEffect(() => {
    if (pending && data && (pending.board !== "mine" || myGrades) && (!pending.expanded || expandedBoard)) { setConfig(pending); setPending(null); }
  }, [pending, data, myGrades, expandedBoard]);

  // The team page (see the start effect below).
  const validTeam = team && NFL_TEAMS[team] ? team : null;
  const playing = new URLSearchParams(location.search).get("play") === "1";
  const hub = !!validTeam && !playing && SIM_YEARS.includes(year);
  const [hubReady, setHubReady] = useState(false);
  const onHubReady = useCallback(() => setHubReady(true), []);
  // The setup screen of a sim class (/draftsim, /draftsim/2028) has what
  // fans draft under it (SimSetupGuide) — bots wait for that too.
  const guide = !validTeam && !page && SIM_YEARS.includes(year);
  const [guideReady, setGuideReady] = useState(false);
  const onGuideReady = useCallback(() => setGuideReady(true), []);
  // "Updated …": when this class's Weekly Mock last went up (user, 2026-12-26)
  // — the same date the page's structured data (DraftSimMeta) and the sitemap
  // (api/sitemap-sim.js) give Google. undefined while it loads; bots wait for it.
  const [weeklyAt, setWeeklyAt] = useState(undefined);
  useEffect(() => {
    if (!guide) return undefined;
    let live = true;
    setWeeklyAt(undefined);
    loadWeeklyMockSummary(year).then((w) => live && setWeeklyAt(w?.publishedAt || null));
    return () => { live = false; };
  }, [guide, year]);
  // A re-draft's setup screen: its guide reads the class's own data.
  const redraftSetup = !validTeam && !page && isRedraft(year);
  // Stuck on the spinner (a request a backgrounded tab abandoned, or one
  // that just never comes back): one real page reload after 5 seconds, as
  // player pages do — on desktop too.
  // A run on the Expanded Board waits for it too.
  const boardReady = !!data && (!config?.expanded || !!config.carry || !!expandedBoard);
  const stuckLoading = !error && (!setup || ((config || pending) && !boardReady));
  useMobileStuckPageWatchdog(stuckLoading, `draftsim_${year}`, { enabled: true, timeoutMs: 5000 });
  // Loaded (its tags are DraftSimMeta's, set from the start): tell
  // Prerender.io the page is ready to snapshot (public/index.html starts it
  // false) — without it the bots' copy waits out Prerender's timeout.
  useEffect(() => {
    if (stuckLoading || (hub && !hubReady) || (guide && (!guideReady || weeklyAt === undefined)) || (redraftSetup && !data)) return undefined;
    const frame = requestAnimationFrame(() => { window.prerenderReady = true; });
    return () => cancelAnimationFrame(frame);
  }, [stuckLoading, hub, hubReady, guide, guideReady, weeklyAt, redraftSetup, data]);

  // /draftsim/:team is the team's page (TeamSimHub — what fans draft as
  // them; user, 2026-12-11); its Draft as the … button adds ?play=1, which
  // starts straight away on the default settings. A re-draft has no page —
  // it starts. /draftsim is the setup screen.
  useEffect(() => {
    setPending(null);
    setConfig(validTeam && setup && !hub ? {
      teams: [validTeam], baseRounds: DEFAULT_ROUNDS, rounds: roundsFor(setup.order, [validTeam], DEFAULT_ROUNDS),
      speed: DEFAULT_SPEED, chatter: DEFAULT_CHATTER, board: defaultBoard(year), seed: newSeed(), expanded: EXPANDED_YEARS.includes(year),
      ...(isRedraft(year) ? { cpuTrades: "off" } : {}),
    } : null);
    if (hub) window.scrollTo(0, 0);
  }, [validTeam, setup, year, hub]);

  if ((team && !validTeam) || (params.year && !ALL_YEARS.includes(params.year))) return <Navigate to={`/draftsim${yearPath}`} replace />;

  // The setup screen's tabs: "new" (set up a draft), "profile" (Sim
  // Profile, /draftsim/profile — its sub-tabs the profile itself and My
  // Drafts, ?view=drafts) and "community" (/draftsim/community — Insights,
  // and Recent Drafts at /draftsim/recent). The old ?tab=profile /
  // ?tab=saved links land on the profile.
  const searchTab = new URLSearchParams(location.search).get("tab");
  if (!page && searchTab === "profile") return <Navigate to={PROFILE_PATH} replace />;
  if (!page && searchTab === "saved") return <Navigate to={`${PROFILE_PATH}?view=drafts`} replace />;
  // User Drafts (/draftsim/recent) is a tab of its own beside Community
  // (user, 2026-12-12); a team's page (/draftsim/{team}) sits under Community.
  const tab = page === "recent" ? "drafts" : page === "community" ? "community" : page || "new";
  const view = new URLSearchParams(location.search).get("view") === "drafts" ? "drafts" : "profile";
  const setTab = (t) => {
    if (PAGE_PATHS[t]) navigate(PAGE_PATHS[t]);
    // New Draft from a team's page: the setup screen with that team picked.
    else if (hub) navigate(`/draftsim${yearPath}`, { state: { teams: [validTeam] } });
    else navigate({ pathname: page ? `/draftsim${yearPath}` : location.pathname, search: "" }, { replace: !page, state: location.state });
  };
  const setView = (v) => navigate(v === "drafts" ? `${PROFILE_PATH}?view=drafts` : PROFILE_PATH, { replace: true });
  // The Sim Profile and Community tabs' contents, for the setup screen and a finished run.
  const tabBody = (t, v, onView) => (t === "profile" ? (
    <>
      <SubTabs views={PROFILE_VIEWS} view={v} onView={onView} />
      {v === "drafts" ? <SavedSims branding={setup.branding} isMobile={isMobile} /> : <SimProfile branding={setup.branding} names={names.teamName} isMobile={isMobile} />}
    </>
  ) : t === "drafts" ? <RecentSims branding={setup.branding} names={names.teamName} nickname={names.nickname} isMobile={isMobile} />
    : <SimCommunity branding={setup.branding} names={names.teamName} nickname={names.nickname} order={setup.order} orderYear={setup.year} isMobile={isMobile} />);
  const doneAway = doneTab && doneTab !== "new";
  // The setup screen shows its heading, intro and tabs right away, and the
  // rest once it loads (simHero.js) — not a spinner over all of it.
  const heroFirst = tab === "new" && !validTeam && !config;

  const names = teamNamer(setup?.branding || {});
  // Title, description and canonical: components/draftSim/DraftSimMeta.jsx (App.js).

  // cfg.baseRounds: the rounds picked; rounds stretches them to reach each
  // team's first pick in this run's order (a random one is new every start).
  const start = (cfg) => {
    const seed = newSeed();
    const order = cfg.orderMode === "random" ? shuffleOrder(setup.order, seed) : cfg.orderMode === "custom" && cfg.orderMap ? relabelOrder(setup.order, cfg.orderMap) : null;
    const next = { ...cfg, seed, order, rounds: roundsFor(order || setup.order, cfg.teams, cfg.baseRounds ?? cfg.rounds) };
    if (data && (next.board !== "mine" || myGrades) && (!next.expanded || expandedBoard)) setConfig(next); else setPending(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  // Back to the setup screen with this sim's teams (and board) picked.
  // opts: the run's other setup choices ({ mode, orderMode, orderMap, cpuTrades, variance, expanded }),
  // with the year they were made for.
  const openSettings = (teams, board, runOpts) => {
    const opts = { ...runOpts, year };
    if (team) navigate(`/draftsim${yearPath}`, { state: { teams, board, opts } });
    else { navigate(`/draftsim${yearPath}`, { replace: true, state: { ...location.state, teams, board, opts } }); setConfig(null); setPending(null); }
  };
  // "Pick another team": a clean setup screen — no teams carried over (not
  // even ones from an earlier Settings trip, which ride in the history
  // state) and every option back to its default.
  const pickAnother = () => {
    setConfig(null);
    setPending(null);
    navigate(`/draftsim${yearPath}`, { replace: !team, state: null });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Carry over: the next class drafted on top of the finished run (prev:
  // its leg — sim, data, … and the config it ran on). The next class's
  // board (the Expanded Board, as a next-class run starts) and the carried
  // order, needs and rules are ready before the run starts.
  const carryYear = SIM_YEARS.includes(year) ? SIM_YEARS[SIM_YEARS.indexOf(year) + 1] || null : null;
  // The next year's run, ready to start (prev: the finished leg, with its config).
  const prepareCarry = async (prev) => {
    const [{ carryOverData }, next, board] = await Promise.all([
      import("../utils/draftSim/weeklyMock"), loadSimData(carryYear), loadExpandedBoard(carryYear),
    ]);
    const seed = newSeed();
    const first = prev.config;
    const { data: carried, changes, carried: moved } = carryOverData({ ...next, board }, prev.sim, prev.data.year, seed);
    // No more rounds than the next class's own board fills (2028: three) —
    // what its setup screen allows — even when this one went longer.
    const cap = classRounds(carryYear, next.board);
    return {
      ...rerunOf(first), orderMode: undefined, orderMap: undefined, order: null, expanded: true, seed,
      baseRounds: Math.min(first.baseRounds ?? first.rounds, cap),
      rounds: Math.min(cap, roundsFor(carried.order, first.teams, first.baseRounds ?? first.rounds)),
      carry: { data: carried, prev: { ...prev, config: undefined }, first, changes, moved },
    };
  };
  const beginCarry = (cfg) => { setConfig(cfg); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const carryOver = async (prev) => {
    if (!carryYear || carrying) return;
    setCarrying(true);
    try {
      beginCarry(await prepareCarry(prev));
    } catch (e) {
      console.error("Draft sim carry over error:", e);
      alert(`Couldn't load the ${carryYear} draft — try again.`);
    } finally {
      setCarrying(false);
    }
  };
  // A carried run's restart, start over and settings go back to its first year's.
  const firstOf = (c) => c.carry?.first || c;

  return (
    <>
      <style>{SIM_CSS}</style>

      <div style={{
        background: STAGE_BG,
        marginTop: isMobile ? -MOBILE_MAIN_PADDING : -APP_TOP_PADDING,
        minHeight: isMobile ? `calc(100svh - ${MOBILE_NAV_HEIGHT}px)` : "calc(100vh / var(--pz, 1) - 35px)",
      }}>
        {/* The sim's two ad containers, on the page from its first render (ads/SimAdDock.jsx). */}
        <SimAdDock />
        {error ? (
          <Column isMobile={isMobile}><div style={{ color: "#fff", textAlign: "center", padding: 60, fontFamily: BODY }}>Couldn&apos;t load the draft — try again.</div></Column>
        ) : (!setup && !heroFirst) || (config && !boardReady) ? (
          <Column isMobile={isMobile}><LoadingSpinner label="Loading the draft" size={40} minHeight="50vh" /></Column>
        ) : config ? (
          <>
            {/* Kept mounted (hidden) while a finished run's other tab is open. */}
            {/* data-sim-fs: what fullscreen takes (SimBroadcast.jsx SIM_FS) — it
                outlives each run, so a double stays fullscreen from 2027 through
                the screen in between into 2028. */}
            <div ref={simFsRef} data-sim-fs="" style={doneAway ? { display: "none" } : undefined}>
              <SimErrorBoundary key={config.seed} isMobile={isMobile}
                onRestart={() => (config.carry ? carryOver({ ...config.carry.prev, config: config.carry.first }) : start(rerunOf(config)))}
                onSettings={() => openSettings(config.teams, config.board, optsOf(firstOf(config)))}>
                <LiveSim data={config.carry ? config.carry.data : config.expanded && expandedBoard ? { ...data, board: expandedBoard } : data} config={config} myGrades={myGrades} isMobile={isMobile} contentRef={contentRef}
                  onRerun={() => start(rerunOf(firstOf(config)))}
                  onSettings={() => openSettings(config.teams, config.board, optsOf(firstOf(config)))}
                  onCarry={config.carry ? undefined : carryOver} carryYear={config.carry ? null : carryYear} carrying={carrying}
                  prepareCarry={prepareCarry} onBegin={beginCarry}
                  onPickTeam={pickAnother}
                  onDone={() => setDoneTab((t) => t || "new")}
                  tabs={<SetupTabs tab="new" thisDraft onTab={openDoneTab} isMobile={isMobile} />} />
              </SimErrorBoundary>
            </div>
            {doneAway && (
              // Community and User Drafts on their own pages' 1640 frame: in
              // the narrower WIDE_MAX one their team rail and side column
              // squeezed the drafts to "Dy…" names (bug, 2026-12-13).
              <Column wide max={doneTab === "community" || doneTab === "drafts" ? 1640 : undefined} isMobile={isMobile}>
                <SetupTabs tab={doneTab} thisDraft onTab={openDoneTab} isMobile={isMobile} />
                {tabBody(doneTab, doneView[doneTab], (v) => setDoneView((d) => ({ ...d, [doneTab]: v })))}
              </Column>
            )}
          </>
        ) : hub ? (
          // Its own width: the team list and Rising stand in the margins (no side ads).
          // wd-content: Mediavine's in-content ads on the team sim pages (Ben, 2026-12-21).
          <div ref={contentRef} className="wd-content" style={{ maxWidth: 1640, margin: "0 auto", padding: isMobile ? "12px 10px 90px" : "18px 20px 60px", fontFamily: FONT }}>
            <SetupTabs tab="community" onTab={setTab} isMobile={isMobile} />
            <TeamSimHub team={validTeam} year={year} setup={setup} names={names} isMobile={isMobile} onReady={onHubReady} />
          </div>
        ) : (
          <>
          {/* The tabs on Community's wide frame on every tab (user, 2026-12-11:
              "make sim profile and new draft copy that location so it doesnt
              move"); the page itself keeps its own width below. */}
          <div ref={tabsRef} style={{ maxWidth: 1640, margin: "0 auto", padding: isMobile ? "12px 10px 0" : "18px 20px 0", fontFamily: FONT }}>
            <SetupTabs tab={tab} onTab={setTab} isMobile={isMobile} />
          </div>
          <Column flush isMobile={isMobile} contentRef={contentRef} max={tab === "community" || tab === "drafts" ? 1640 : undefined}>
            {tab === "new" && <SimHero year={year} updated={weeklyAt ? <>Updated {weeklyMockDate(weeklyAt, { month: "short", day: "numeric", year: "numeric" })} with the new <Link to={weeklyYearHref(year)}>weekly mock</Link></> : null} />}
            {tab !== "new" ? tabBody(tab, view, setView)
              : !setup ? <LoadingSpinner label="Loading the draft" size={40} minHeight="30vh" />
              : <Setup key={year} admin={admin} creator={isCreator(profile)} profile={profile} setup={setup} year={year} rounds={data ? classRounds(year, data.board) : null} initialTeams={location.state?.teams || []} initialBoard={location.state?.board} initialOpts={location.state?.opts} signedIn={!!user} myCount={myCount} isMobile={isMobile} names={names} onStart={start} starting={!!pending} onTeams={setSetupTeams}
              onYear={(y, extra) => navigate(`/draftsim${y === SIM_YEAR ? "" : `/${y}`}`, { replace: true, state: extra ? { ...location.state, opts: { ...(location.state?.opts || {}), ...extra, year: y } } : location.state })} />}
            {tab === "new" && redraftSetup && data && setup && <RedraftGuide year={year} data={data} branding={setup.branding} names={names} isMobile={isMobile} />}
            {tab === "new" && guide && setup && <SimSetupGuide year={year} setup={setup} names={names} isMobile={isMobile} onReady={onGuideReady} />}
          </Column>
          </>
        )}
      </div>

      {/* Homage NFL ads in the gutters, desktop only, in the sim's dark
          colors: the user's team (the first, if several) by default, else
          random. */}
      {setup && !error && !siteFullscreen && !(hub && !config) && !(!config && (tab === "community" || tab === "drafts")) && (
        <MarginAds contentRef={contentRef} clearRef={config || hub ? null : tabsRef} isMobile={isMobile} horizontalPadding={20} dark
          preferTeam={adTeam(config ? config.teams : hub ? [validTeam] : tab === "new" ? setupTeams : [])}
          teamLogos={adLogos(setup.branding)} watch={[!!config, tab]} />
      )}
    </>
  );
}

// A class's board to start on: a re-draft with no We-Draft.com board of its
// own drafts off Hindsight.
const defaultBoard = (year) => (isRedraft(year) && !WEDRAFT_BOARD_YEARS.includes(String(year)) ? "fun" : "community");

// The sim's page frame — the dark stage background under the navbar, and
// the sim's CSS — for other pages that run the broadcast (the Dynasty Draft
// Sim, pages/DynastySim.jsx). Column and LiveSim go inside it.
export function SimFrame({ isMobile, children }) {
  return (
    <>
      <style>{SIM_CSS}</style>
      <div style={{
        background: STAGE_BG,
        marginTop: isMobile ? -MOBILE_MAIN_PADDING : -APP_TOP_PADDING,
        minHeight: isMobile ? `calc(100svh - ${MOBILE_NAV_HEIGHT}px)` : "calc(100vh / var(--pz, 1) - 35px)",
      }}>{children}</div>
    </>
  );
}
export { Column };

// A run's setup choices, to run it again or take back to Settings.
const optsOf = (c) => ({ mode: c.mode, orderMode: c.orderMode, orderMap: c.orderMap, cpuTrades: c.cpuTrades, variance: c.variance, fanPull: c.fanPull, expanded: !!c.expanded, double: !!c.double, udfa: !!c.udfa });
const rerunOf = (c) => ({ mode: c.mode, teams: c.teams, baseRounds: c.baseRounds, rounds: c.rounds, speed: c.speed, chatter: c.chatter, board: c.board, ...optsOf(c) });

// The ad's team: the one the user's drafting as (the first of several);
// none — so random — when watching or drafting as all 32.
const adTeam = (teams) => (teams.length && teams.length < NFL_TEAM_ABBRS.length ? teams[0] : "");
// The picker's logos, dark-ready like the rest of the sim.
const adLogos = (branding) => Object.fromEntries(
  Object.entries(branding || {}).map(([t, b]) => [t, b.LogoDark || b.Logo1]).filter(([, logo]) => logo),
);

// The finished run's results. A fullscreen sim stays fullscreen (user,
// 2026-11-21 — ending a mock used to drop out): the results and their tabs
// render inside the fullscreen wrapper, so they scroll in it there
// (SimBroadcast.jsx SIM_CSS .wd-sim-final). Only opening another tab
// (My Drafts, Community — outside the wrapper) leaves fullscreen
// (openDoneTab).
function FinalResults({ children }) {
  return <div className="wd-sim-final">{children}</div>;
}

// Anything the live sim throws: a way back in instead of a blank page.
// Keyed by the run's seed, so a restart (a new seed) clears it.
class SimErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error("Draft sim crashed:", error, info?.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { onRestart, onSettings, isMobile } = this.props;
    const btn = (primary) => ({
      border: primary ? "none" : `1px solid ${GOLD}`, borderRadius: 999, padding: "10px 18px", cursor: "pointer", fontFamily: FONT, fontWeight: 900,
      fontSize: 12, letterSpacing: "0.06em", background: primary ? GOLD : "transparent", color: "#fff",
    });
    return (
      <Column isMobile={isMobile}>
        <div style={{ background: "#0e1626", border: "1px solid #1f2b42", borderRadius: 16, padding: 28, textAlign: "center", color: "#fff", fontFamily: BODY }}>
          <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 20, textTransform: "uppercase" }}>The draft hit a snag</div>
          <p style={{ color: "#c9d4e5", margin: "8px 0 16px" }}>Something went wrong mid-draft. Restart it with the same settings, or head back to setup.</p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={onRestart} style={btn(true)}>RESTART DRAFT</button>
            <button onClick={onSettings} style={btn(false)}>BACK TO SETUP</button>
          </div>
        </div>
      </Column>
    );
  }
}

// onDone: the run's finished; tabs: the tab bar over its results.
// onCarry(leg): draft the next class on top of this finished one (carrying
// while it loads); config.carry: this run is that next class — carry.prev
// the finished first leg, shown beside it at the end.
// config.double (the setup screen's 2027 + 2028), first year done: the
// screen in between instead of results — prepareCarry(leg) readies the
// next year, onBegin(cfg) starts it.
// embed: { onSim(s, data) } — the sim inside another screen (NFL Drafthouse's
// Record Mock, components/drafthouse/MockRecorder.jsx): just the broadcast
// (the results once it's done) filling its box, nothing counted or saved,
// and every change of the sim handed to onSim.
// challenge: the Daily Draft (pages/DraftChallenge.jsx) — { onFinish(sim,
// data), result(sim, data) → the end screen }: counted nowhere (no stats,
// streak, Sim Profile, badges or User Drafts post); the day's own scoring
// screen instead of the results.
export function LiveSim({ data: communityData, config, myGrades, isMobile, contentRef, onRerun, onSettings, onPickTeam, onDone, tabs, onCarry, carryYear, carrying, prepareCarry, onBegin, embed = null, challenge = null }) {
  // My Board: their grades over the community's (fixed for this run — the
  // sim remounts on every start).
  // A random order (config.order) over the real one.
  const [data] = useState(() => ({
    ...communityData,
    ...(config.board === "mine" && myGrades ? { board: applyMyGrades(communityData.board, myGrades) } : {}),
    // A re-draft's Fun board (the real draft and hindsight mixed) or
    // Hindsight board (older classes) — each CPU team's own board still
    // varies it, as in any sim.
    ...(config.board === "fun" && communityData.mix ? { board: applyBoardOrder(communityData.board, communityData.mix) } : {}),
    ...(config.board === "hindsight" && communityData.hindsight ? { board: applyBoardOrder(communityData.board, communityData.hindsight) } : {}),
    ...(config.order ? { order: config.order } : {}),
  }));
  // No more rounds than the class's board can fill (2028 is thin).
  // (A dynasty draft's rounds are already capped to its own board — pages/DynastySim.jsx.)
  const rounds = data.dynasty || data.hoops ? config.rounds : Math.min(config.rounds, classRounds(data.year, data.board));
  // Mock Draft mode: the same sim, no pause between picks (useDraftSim quick).
  const mock = config.mode === "mock";
  // Usage counts (Admin → Mock Draft → Statistics): this run once START THE
  // DRAFT takes it past the intro (not just opening it — /draftsim/{team}
  // lands on the intro) and the teams it's drafting as, its finish, and
  // every pick the user makes. A combo draft (2027 + 2028 — config.carry is
  // its second year, planned on the setup screen or carried over from a
  // 2027 run's results) also counts as a combo when its second year starts
  // and finishes; each year still counts as a sim of its own.
  const { user, profile } = useAuth();
  // A re-draft counts for nothing: no usage stats, streak, Sim Profile or badges.
  // (A dynasty draft too — utils/dynastySim: nothing saved or badged, and only
  // its starts and finishes counted, in counters of its own: dynastySim/stats.js.)
  // (Nor is a We-Draft Hoops draft — hoops/HoopsSim.jsx: football's records only.)
  const redraft = isRedraft(data.year) || !!data.dynasty || !!data.hoops;
  // (Embedded — a video being recorded: counted nowhere either.)
  const quiet = redraft || !!embed || !!challenge;
  const uid = quiet ? null : user?.uid || null;
  // …but a re-draft's picks ARE counted, in counters of their own
  // (redraftStats.js, user 2026-12-26): the /draft/{year} re-draft stats.
  // Still not saved, posted, streaked or badged. Never a dynasty draft, a
  // recording or a challenge.
  const tallyRedraft = isRedraft(data.year) && !data.dynasty && !embed && !challenge;
  const tallyDynasty = !!data.dynasty && !embed && !challenge;
  const rdUid = user?.uid || null;
  // The streak (simProfile.js extendStreak): the user's first pick of the
  // run counts, and when it's the day's first, it pops up over the sim
  // (BadgeToasts) right then.
  const streakTried = useRef(false);
  const pushToast = useRef(null);
  const onUserPick = useCallback((event) => {
    if (tallyRedraft) countRedraftPick(rdUid, data.year, event);
    if (quiet) return;
    countUserPick(uid, data.year, event);
    // Signed out: the browser's own streak (extendGuestStreak), same pop-up.
    if (!streakTried.current) {
      streakTried.current = true;
      const popStreak = (r) => { if (r?.fresh) pushToast.current?.({ kind: "streak", id: `streak-${r.current}`, current: r.current, best: r.best, guest: !!r.guest }); };
      if (uid) extendStreak(uid).then(popStreak);
      else popStreak(extendGuestStreak());
    }
  }, [uid, data.year, quiet, tallyRedraft, rdUid]);
  const s = useDraftSim(data, { userTeams: config.teams, rounds, speed: config.speed, chatter: config.chatter, seed: config.seed, cpuTrades: config.cpuTrades, variance: config.variance, fanPull: config.fanPull || DEFAULT_FAN_PULL, quick: mock, onUserPick });
  const started = s.phase !== "intro";
  useEffect(() => { if (started && tallyDynasty) countDynasty(rdUid, data.year, "started"); if (started && tallyRedraft) countRedraftRun(rdUid, data.year, config.teams, config.board); if (started && !quiet) { countSim(uid, "sims"); if (config.carry) countSim(uid, "combos"); countTeams(uid, data.year, config.teams); } }, [started]); // eslint-disable-line react-hooks/exhaustive-deps
  const finished = s.phase === "done";
  // The UDFA Frenzy (setup option — UdfaFrenzy.jsx): once the draft's done,
  // live bidding on the undrafted, then the results with the UDFA class.
  // Counted, badged and saved as the draft alone — the frenzy is extra.
  const [udfa, setUdfa] = useState(null);
  // Whether this run can have one at all: a full 7-round Draft Sim of a
  // class that drafts 7 (udfaYear — never 2028 while it's capped at 3, and
  // never the second year of a carried-over pair, which keeps the first
  // year's settings), no team (a whole-league sim watches it) or one.
  const udfaFits = !quiet && !mock && !config.carry && udfaYear(data.year) && rounds >= DEFAULT_ROUNDS && config.teams.length <= 1;
  // Picked on the setup screen, or added from the end screen afterward
  // (user, 2026-12-14 — SimResults' "Add the UDFA Frenzy").
  const [udfaAdded, setUdfaAdded] = useState(false);
  const frenzy = finished && udfaFits && (!!config.udfa || udfaAdded) && !udfa;
  const addUdfa = udfaFits && !config.udfa && !udfaAdded && !udfa ? () => { setUdfaAdded(true); window.scrollTo(0, 0); } : undefined;
  const frenzyView = (mobile) => <UdfaFrenzy sim={s.sim} data={data} seed={config.seed} isMobile={mobile} onRan={() => countSim(uid, "udfa")} onDone={(sum) => { setUdfa(sum); window.scrollTo(0, 0); }} />;
  // A 2027-only run the user chose to carry over from its results: the
  // screen in between, as a "2027 + 2028" run gets on its own.
  const [rolling, setRolling] = useState(false);
  useEffect(() => { if (finished && tallyDynasty) countDynasty(rdUid, data.year, "done"); if (finished && tallyRedraft) countRedraftDone(rdUid); if (finished && !quiet) { flushPicks(); countSim(uid, "completed"); if (config.carry) countSim(uid, "combosDone"); } if (finished && !redraft) onDone?.(); if (finished && challenge) challenge.onFinish?.(s.sim, data); }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps
  // Picks are tallied and written in batches (stats.js): leaving the sim writes what's left.
  useEffect(() => () => { flushPicks(); flushRedraftPicks(); }, []);
  // The signed-in user's Sim Profile (utils/draftSim/simProfile.js), once
  // the draft's finished (the streak's counted on their first pick, above): only a
  // single-team sim on the default settings (speed and chatter aside)
  // goes on the profile. Once a run — and a run finished signed out counts
  // when they sign in from the end screen (its sign-in prompt).
  const counted = !quiet && onDefaults(config, { maxRounds: classRounds(data.year, data.board), defaultRounds: DEFAULT_ROUNDS, defaultExpanded: EXPANDED_YEARS.includes(data.year) });
  const profiled = useRef(false);
  useEffect(() => {
    if (!finished || !uid || profiled.current) return;
    profiled.current = true;
    if (counted) recordSimProfile(uid, { year: data.year, hauls: config.teams.map((t) => teamHaul(s.sim, t)), state: s.sim });
  }, [finished, uid]); // eslint-disable-line react-hooks/exhaustive-deps
  // Badges (components/draftSim/useSimBadges.js): popped up as they're
  // earned, saved at the end. My Board's ranks don't count for the value ones.
  const badges = useSimBadges({ sim: s.sim, year: data.year, valueBoard: config.board !== "mine", uid, admin: profile?.role === "admin", off: mock || quiet, double: !!config.carry });
  pushToast.current = badges.push;
  const toasts = <BadgeToasts queue={badges.queue} onDone={badges.dismiss} isMobile={isMobile} />;
  // Video mode (admins, desktop — components/draftSim/VideoMode.jsx, the
  // NFL Drafthouse videos): the run in a camera-ready frame over the team's
  // colors, with REC logging what happens (utils/draftSim/videoLog.js). Set
  // on the setup screen (or ?video=1); Exit drops back to the normal layout
  // mid-run. One log a run, kept through the results.
  // Creators too (user, 2026-12-10): the frame with their @, no REC.
  // Admins can run it as Creator Sim too — exactly what creators see.
  const [videoKind] = useState(() => (embed || isMobile || data.hoops ? "off" : readVideoMode({ admin: profile?.role === "admin", creator: isCreator(profile) })));
  const [video, setVideo] = useState(videoKind !== "off");
  const videoCreator = videoKind === "creator";
  // Creator Sim's end: the recap (CreatorRecap.jsx), the full results a click away.
  const [fullResults, setFullResults] = useState(false);
  // Embedded: the sim's every change to the screen around it.
  useEffect(() => { embed?.onSim?.(s, data); }, [s.sim, s.phase, s.paused]); // eslint-disable-line react-hooks/exhaustive-deps
  const [vlog] = useState(() => createVideoLog({
    config: { year: data.year, teams: config.teams, rounds, seed: config.seed, speed: config.speed, cpuTrades: config.cpuTrades, variance: config.variance, fanPull: config.fanPull || DEFAULT_FAN_PULL, board: config.board, mode: config.mode || "sim" },
    frame: VIDEO_FRAME,
  }));
  // Mobile, mid-draft: one anchored screen pinned to the viewport — the
  // stage never moves, and only the console's tab scrolls (SimBroadcast).
  // The page itself doesn't scroll (wd-sim-lock), the site footer is
  // hidden, and the navbar slides up out of the way, with an arrow tab at
  // the top to bring it back down (navOpen).
  const live = isMobile && (!finished || frenzy);
  const [navOpen, setNavOpen] = useState(false);
  const navHeight = useNavHeight(live);
  useEffect(() => {
    if (!live) return undefined;
    const html = document.documentElement;
    document.body.classList.add("wd-sim-nofooter");
    html.classList.add("wd-sim-lock", "wd-sim-navhide");
    return () => {
      document.body.classList.remove("wd-sim-nofooter");
      html.classList.remove("wd-sim-lock", "wd-sim-navhide", "wd-sim-navopen");
    };
  }, [live]);
  useEffect(() => { document.documentElement.classList.toggle("wd-sim-navopen", live && navOpen); }, [live, navOpen]);
  // iOS scrolls the page under the fixed screen when the keyboard opens (the
  // search box) and can leave it there — taps then land below what's shown
  // (on the board instead of the tabs). Back to the top whenever a field
  // lets go or the keyboard closes, and on the way in.
  useEffect(() => {
    if (!live) return undefined;
    const reset = () => setTimeout(() => window.scrollTo(0, 0), 60);
    reset();
    const vv = window.visualViewport;
    document.addEventListener("focusout", reset);
    vv?.addEventListener("resize", reset);
    return () => {
      document.removeEventListener("focusout", reset);
      vv?.removeEventListener("resize", reset);
    };
  }, [live]);
  if (live) {
    return (
      <>
        <div style={{ position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 50, display: "flex", flexDirection: "column", padding: "6px 6px calc(6px + env(safe-area-inset-bottom))", boxSizing: "border-box", background: STAGE_BG, fontFamily: FONT }}>
          {frenzy ? frenzyView(true) : <SimBroadcast s={s} data={data} isMobile onSettings={onSettings} onPickTeam={onPickTeam} />}
        </div>
        {toasts}
        <button onClick={() => setNavOpen((o) => !o)} aria-label={navOpen ? "Hide the menu" : "Show the menu"} aria-expanded={navOpen} style={{
          position: "fixed", top: navOpen ? navHeight : 0, left: "50%", transform: "translateX(-50%)", zIndex: 10002, transition: "top .25s ease",
          border: "none", borderRadius: "0 0 10px 10px", background: "#0055a5", color: "#fff", padding: "1px 16px 3px", fontSize: 11, lineHeight: 1.2, cursor: "pointer",
          boxShadow: "0 2px 6px rgba(0,0,0,0.35)",
        }}>{navOpen ? "▲" : "▼"}</button>
      </>
    );
  }
  const interlude = finished && (config.double || rolling) && !config.carry && !!carryYear;
  if (embed) {
    return (
      <div style={{ height: "100%", fontFamily: FONT }}>
        {finished
          ? <div className="wd-sim-scroll" style={{ height: "100%", overflowY: "auto" }}>{doneView()}</div>
          : <div style={{ height: "100%" }}><SimBroadcast s={s} data={data} isMobile={false} onSettings={onSettings} onPickTeam={onPickTeam} fill /></div>}
      </div>
    );
  }
  if (video) {
    return (
      <VideoStage log={vlog} s={s} data={data} team={config.teams[0] || ""} year={data.year} creator={videoCreator} username={profile?.username || ""} onExit={() => { if (!videoCreator) writeVideoMode("off"); setVideo(false); }}>
        {frenzy
          ? <div style={{ height: "100%" }}>{frenzyView(false)}</div>
          : finished && videoCreator && !interlude && !fullResults
          ? <CreatorRecap sim={s.sim} data={data} username={profile?.username || ""} onFull={() => setFullResults(true)} onNew={onSettings}
            onCarry={onCarry && carryYear ? () => setRolling(true) : undefined} carryYear={carryYear} carrying={carrying} />
          : finished
            ? <div className="wd-sim-scroll" style={{ height: "100%", overflowY: "auto" }}>
              {videoCreator && !interlude && <button onClick={() => setFullResults(false)} style={{ border: "none", borderRadius: 999, padding: "8px 14px", margin: "0 0 10px", background: "#1a2438", color: "#fff", fontFamily: FONT, fontSize: 12, fontWeight: 900, letterSpacing: "0.06em", cursor: "pointer" }}>← BACK TO THE RECAP</button>}
              {doneView()}
            </div>
            : <div style={{ height: "100%" }}><SimBroadcast s={s} data={data} isMobile={false} onSettings={onSettings} onPickTeam={onPickTeam} fill /></div>}
        {toasts}
      </VideoStage>
    );
  }
  if (frenzy) {
    return (
      <Column wide isMobile={isMobile} contentRef={contentRef}>
        {/* The navbar tucks away for the frenzy (user, 2026-12-23) and the frame takes its room. */}
        <DesktopFill tuck>{frenzyView(false)}</DesktopFill>
        {toasts}
      </Column>
    );
  }
  if (finished && !interlude) return <FinalResults>{doneView()}</FinalResults>;
  if (interlude && !isMobile) {
    // Desktop: the screen in between sits in the sim's own frame — the
    // same one, so a fullscreen sim stays fullscreen — scrolling inside it.
    return (
      <Column wide isMobile={isMobile} contentRef={contentRef}>
        <DesktopFill><div className="wd-sim-scroll" style={{ height: "100%", overflowY: "auto" }}>{doneView()}</div></DesktopFill>
        {toasts}
      </Column>
    );
  }
  // Mobile: the screen in between, as a page.
  if (finished) return <Column wide isMobile={isMobile} contentRef={contentRef}>{doneView()}{toasts}</Column>;
  function doneView() {
    if (challenge) return <Column wide isMobile={isMobile} contentRef={contentRef}>{challenge.result(s.sim, data)}</Column>;
    const leg = { sim: s.sim, data, ctx: s.ctx, speed: s.speed, mock, counted, badges: badges.runEarned, badgeTotal: badges.total };
    if (interlude) return <CarryInterlude leg={leg} nextYear={carryYear} prepare={() => prepareCarry({ ...leg, config })} onBegin={onBegin} isMobile={isMobile} />;
    return (
      <Column wide isMobile={isMobile} contentRef={contentRef}>
        {tabs}
        {config.carry ? (
          <DoubleResults legs={[config.carry.prev, leg]} isMobile={isMobile} onRerun={onRerun} onNew={onSettings} onUndo={mock && s.canUndo ? s.undo : undefined} />
        ) : (
          <SimResults sim={s.sim} data={data} ctx={s.ctx} speed={s.speed} isMobile={isMobile} onRerun={onRerun} onNew={onSettings} mock={mock} counted={counted} onUndo={mock && s.canUndo ? s.undo : undefined}
            badges={badges.runEarned} badgeTotal={badges.total} udfa={udfa} onUdfa={addUdfa}
            onCarry={onCarry && carryYear ? () => { setRolling(true); window.scrollTo(0, 0); } : undefined} carryYear={carryYear} carrying={carrying} />
        )}
        {toasts}
      </Column>
    );
  }
  // Desktop, mid-draft: anchored too — the sim fills the window under the
  // navbar and only its console scrolls (SimBroadcast fill).
  return (
    <Column wide isMobile={isMobile} contentRef={contentRef}>
      {/* The navbar tucks away for the whole run too (user, 2026-12-23): the frame
          gets its room back, so the footer ad costs the board nothing. */}
      <DesktopFill tuck><SimBroadcast s={s} data={data} isMobile={isMobile} onSettings={onSettings} onPickTeam={onPickTeam} fill /></DesktopFill>
      {toasts}
    </Column>
  );
}

// The desktop sim's frame: from where it starts down to the window's
// bottom edge (in CSS px — the page zoom, utils/pageZoom.js), re-measured
// on resize. The page itself doesn't scroll meanwhile (wd-sim-lock), and
// the footer is hidden. Fullscreen (the broadcast bar's button —
// SimBroadcast.jsx SIM_FS) takes the page's wrapper around the run — and
// so this frame — to the whole screen.
const FILL_BOTTOM_GAP = 14;
const FULLSCREEN_PAD = 14;
// tuck: the navbar tucks away while it's up and the frame grows into its
// room (utils/navTuck.js) — the UDFA Frenzy.
function DesktopFill({ children, tuck = false }) {
  const ref = useRef(null);
  useNavTuck(tuck, { pull: true });
  const [height, setHeight] = useState(null);
  const [full, setFull] = useState(false);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    const html = document.documentElement;
    html.classList.add("wd-sim-lock");
    document.body.classList.add("wd-sim-nofooter");
    const read = () => {
      const fs = !!document.fullscreenElement && !!ref.current && document.fullscreenElement.contains(ref.current);
      setFull(fs);
      if (fs) setHeight(window.innerHeight - FULLSCREEN_PAD * 2);
      else if (ref.current) {
        // A sticky footer ad (ads/anchorWatch.js) takes the bottom of the
        // screen: the frame stops above it. Its height is in screen px.
        const anchorCss = anchorHeight() * (viewportCssHeight() / (window.innerHeight || 1));
        setHeight(Math.max(420, Math.floor(viewportCssHeight() - cssRect(ref.current).top - FILL_BOTTOM_GAP - anchorCss)));
      }
    };
    read();
    window.addEventListener("resize", read);
    window.addEventListener("wd-anchor", read);
    // The navbar tucking or coming back moves the frame's top (wd-nav-pull).
    const navMoved = () => requestAnimationFrame(read);
    window.addEventListener("wd-nav-change", navMoved);
    document.addEventListener("fullscreenchange", read);
    return () => {
      window.removeEventListener("resize", read);
      window.removeEventListener("wd-anchor", read);
      window.removeEventListener("wd-nav-change", navMoved);
      document.removeEventListener("fullscreenchange", read);
      html.classList.remove("wd-sim-lock");
      document.body.classList.remove("wd-sim-nofooter");
    };
  }, []);
  return (
    <div ref={ref} data-sim-frame="" style={{ height: full ? "100vh" : height ?? "calc(100vh / var(--pz, 1) - 120px)", ...(full ? { padding: FULLSCREEN_PAD, background: "#0b1220", boxSizing: "border-box" } : {}) }}>
      {full ? <div style={{ height: "100%" }}>{children}</div> : children}
    </div>
  );
}

// The fixed navbar's height (it can change — the LIVE button, a font
// loading), re-read on resize while `on`: where the arrow tab sits when the
// navbar's brought back down.
function useNavHeight(on) {
  const [height, setHeight] = useState(MOBILE_NAV_HEIGHT);
  useLayoutEffect(() => {
    if (!on) return undefined;
    const read = () => {
      const nav = document.querySelector("nav");
      if (nav) setHeight(Math.round(nav.getBoundingClientRect().height));
    };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [on]);
  return height;
}

// ── Setup ──

// thisDraft: over a finished run — "New Draft" is "This Draft", its results.
function SetupTabs({ tab, onTab, isMobile, thisDraft = false }) {
  const tabStyle = (on) => ({
    border: "none", borderBottom: `3px solid ${on ? GOLD : "transparent"}`, background: "none", color: on ? "#fff" : "#8b9bb4",
    padding: "8px 4px", cursor: "pointer", fontFamily: FONT, fontWeight: 900, fontSize: isMobile ? 11 : 13, letterSpacing: isMobile ? "0.05em" : "0.1em", textTransform: "uppercase", whiteSpace: "nowrap", flexShrink: 0,
  });
  const tabs = [["new", thisDraft ? "This Draft" : "New Draft", thisDraft ? "This Draft" : "New"], ["profile", "Sim Profile", "Profile"], ["community", "Community", "Community"], ["drafts", "User Drafts", "Drafts"]];
  return (
    // Centered on desktop (user, 2026-12-18 — was tied to the ad switch).
    // Phones keep a left-aligned strip that scrolls sideways.
    <div role="tablist" style={{ display: "flex", gap: isMobile ? 12 : 18, justifyContent: isMobile ? "flex-start" : "center", borderBottom: "1px solid #1f2b42", marginBottom: 14, overflowX: "auto" }}>
      {tabs.map(([key, label, short]) => (
        <button key={key} role="tab" aria-selected={tab === key} onClick={() => onTab(key)} style={tabStyle(tab === key)}>{isMobile ? short : label}</button>
      ))}
    </div>
  );
}

const chipStyle = (on) => ({
  border: `2px solid ${on ? GOLD : "#24324d"}`, background: on ? GOLD : "#0e1626", color: on ? "#fff" : "#c9d4e5",
  borderRadius: 999, padding: "7px 14px", cursor: "pointer", fontFamily: FONT, fontWeight: 900, fontSize: 12, letterSpacing: "0.05em",
});

// year / onYear: the class being drafted and switching it; rounds: how
// many rounds its board can fill (null while it loads).
// initialBoard / signedIn / myCount: the board choice coming back from a
// sim, whether there's a user to have grades, and how many of this class
// they've graded (null while it loads).
function Setup({ admin = false, creator = false, profile = null, setup, year, rounds: maxRoundsForYear, onYear, initialTeams, initialBoard, initialOpts, signedIn, myCount, isMobile, names, onStart, starting, onTeams }) {
  const navigate = useNavigate();
  const [teams, setTeams] = useState(() => initialTeams.filter((t) => NFL_TEAMS[t]));
  // Video mode (admins, desktop): the run in a camera-ready frame with REC (components/draftSim/VideoMode.jsx).
  // Creators too (user, 2026-12-10), with their @ on screen — saved in this
  // browser, first filled from their socials.
  // Creator Sim is the creators' default (user, 2026-12-10); admins pick
  // Admin Draft (REC, NFL Drafthouse) or Creator Sim (exactly what creators
  // see) — or neither.
  const canVideo = admin || creator;
  const [videoMode, setVideoModeState] = useState(() => readVideoMode({ admin, creator }));
  const setVideoMode = (m) => { writeVideoMode(m); setVideoModeState(m); };
  // "sim" or "mock" (Mock Draft: the same sim with no pause between picks,
  // all 32 by default, exports as a mock draft post). Switching to Mock
  // Draft picks all 32 and back restores the teams from before.
  const [mode, setMode] = useState(() => (initialOpts?.mode === "mock" ? "mock" : "sim"));
  const simTeams = useRef(null);
  const simRounds = useRef(null);
  const switchMode = (m) => {
    if (m === mode) return;
    if (m === "mock") {
      simTeams.current = teams;
      simRounds.current = chosenRounds;
      setTeams([...NFL_TEAM_ABBRS]);
      setRounds(MOCK_ROUNDS);
    } else {
      setTeams(simTeams.current || []);
      setRounds(simRounds.current || DEFAULT_ROUNDS);
    }
    setMode(m);
  };
  useEffect(() => { onTeams?.(teams); }, [teams]); // eslint-disable-line react-hooks/exhaustive-deps
  const [chosenRounds, setRounds] = useState(() => (initialOpts?.mode === "mock" ? MOCK_ROUNDS : DEFAULT_ROUNDS));
  const rounds = maxRoundsForYear ? Math.min(chosenRounds, maxRoundsForYear) : chosenRounds;
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const [chatter, setChatter] = useState(DEFAULT_CHATTER);
  const redraft = isRedraft(year);
  // A re-draft: the We-Draft.com Board (2026 only) or Hindsight; no My Board.
  // A class we graded (2026): We-Draft Board and Fun. Older ones: Fun and
  // Hindsight (not 2026 — one season's too soon).
  const graded = WEDRAFT_BOARD_YEARS.includes(String(year));
  const boards = redraft
    ? [...(graded ? [["community", "We-Draft Board"]] : []), ["fun", "Fun"], ...(graded ? [] : [["hindsight", "Hindsight"]])]
    : [["community", "Community"]];
  const [board, setBoard] = useState(() => (initialBoard === "mine" && signedIn && !redraft ? "mine"
    : boards.some(([k]) => k === initialBoard) ? initialBoard : defaultBoard(year)));
  const [orderMode, setOrderMode] = useState(() => (ORDER_MODES.some((m) => m.key === initialOpts?.orderMode) ? initialOpts.orderMode : "real"));
  // Custom: who holds each team's picks, every team listed so a swap stays
  // a one-for-one trade of places (Settings' map only if it's this year's teams).
  const [orderMap, setOrderMap] = useState(() => {
    const all = orderTeams(setup.order);
    const kept = initialOpts?.orderMap;
    return kept && all.every((t) => kept[t]) ? kept : Object.fromEntries(all.map((t) => [t, t]));
  });
  const [cpuTrades, setCpuTrades] = useState(() => (CPU_TRADES[initialOpts?.cpuTrades] ? initialOpts.cpuTrades : "normal"));
  const [variance, setVariance] = useState(() => (VARIANCE[initialOpts?.variance] ? initialOpts.variance : DEFAULT_VARIANCE));
  // Fan Influence (user, 2026-12-18): CPU teams lean toward what their fans draft.
  const [fanPull, setFanPull] = useState(() => (FAN_PULL[initialOpts?.fanPull] ? initialOpts.fanPull : DEFAULT_FAN_PULL));
  // The UDFA Frenzy (components/draftSim/UdfaFrenzy.jsx): live bidding on
  // the undrafted after a full 2027 Draft Sim (not Mock Draft, a re-draft or
  // 2027 + 2028), drafting as at least one team. A Rounds choice, "7 + UDFA",
  // right after 7 (user, 2026-12-12) — 7 alone stays the default.
  const [udfa, setUdfa] = useState(() => !!initialOpts?.udfa);
  // 2027 + 2028: this class, then the next one carried over from it
  // (only from a class that has a next one — the first).
  const doubleYear = SIM_YEARS.includes(year) ? SIM_YEARS[SIM_YEARS.indexOf(year) + 1] || null : null;
  const [double, setDouble] = useState(() => !!initialOpts?.double && !!doubleYear);
  const pickDouble = () => {
    if (doubleYear) setDouble(true);
    else onYear(SIM_YEARS[0], { double: true });
  };
  // Their own choice for this class (back from Settings), else the class's default.
  const [expanded, setExpanded] = useState(() => (initialOpts?.year === year ? !!initialOpts.expanded : EXPANDED_YEARS.includes(year)));
  // More Options: the choices off their defaults, shown on the closed
  // section — open from the start when there are any (back from Settings).
  // Shown for 2027; ready when the run can have it; on when picked and still ready.
  const udfaShown = udfaYear(year) && !redraft && (maxRoundsForYear == null || maxRoundsForYear >= DEFAULT_ROUNDS);
  // No team (the whole league) or one — not two or more (user, 2026-12-13).
  const udfaReady = udfaShown && mode === "sim" && !double && teams.length <= 1;
  const udfaOk = udfaReady && rounds === DEFAULT_ROUNDS;
  const changed = [
    orderMode !== "real" && (orderMode === "custom" ? "Custom order" : "Random order"),
    mode === "sim" && cpuTrades !== "normal" && `CPU trades ${CPU_TRADES[cpuTrades].label.toLowerCase()}`,
    variance !== DEFAULT_VARIANCE && `Variance: ${VARIANCE[variance].label}`,
    !redraft && fanPull !== DEFAULT_FAN_PULL && `Fan Influence: ${FAN_PULL[fanPull].label}`,
    expanded !== EXPANDED_YEARS.includes(year) && (expanded ? "Expanded Board" : "Site Board"),
    board === "mine" && "My Board",
    chatter !== DEFAULT_CHATTER && `Chatter: ${CHATTER.find((c) => c.key === chatter)?.label}`,
  ].filter(Boolean);
  const [moreOpen, setMoreOpen] = useState(() => changed.length > 0);
  const boardNote = redraft
    ? board === "fun"
      ? `Where each player really went in ${year}, mixed with how he's played since${graded ? " (this season so far)" : " (his NFL career)"}. Every team still reads the board its own way and drafts for its needs.`
      : board === "hindsight"
        ? `The ${year} class ranked by NFL career value alone: approximate value, Pro Bowls and All-Pros. Every team still reads the board its own way and drafts for its needs.`
        : `Every team drafts off the We-Draft.com community grades from before the ${year} draft.`
    : !signedIn
    ? "Sign in to draft off your own grades."
    : board === "community"
      ? "Every team drafts off the We-Draft community grades."
      : `Your round grades replace the community's and re-rank the board. Players you haven't graded use the community grade, and strengths and weaknesses are always the community's.${myCount != null ? ` You've graded ${myCount} of the ${year} class.` : ""}`;

  const sortedTeams = useMemo(() => [...NFL_TEAM_ABBRS].sort((a, b) => names.teamName(a).localeCompare(names.teamName(b))), [names]);
  const toggle = (t) => setTeams((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const startLabel = starting ? "Loading the board…" : mode === "mock" ? (teams.length ? "Start the Mock Draft" : "Watch the CPU Mock") : teams.length === 0 ? "Watch the CPU Draft" : teams.length === 1 ? `Start the ${names.nickname(teams[0])}' Draft` : `Start Draft · ${teams.length} Teams`;

  return (
    <div className="wd-sim-in">
      <div style={{ background: "#0e1626", border: "1px solid #1f2b42", borderRadius: 16, padding: isMobile ? 14 : 22, marginTop: 14 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, marginBottom: 18 }}>
          {MODES.map((m) => (
            <button key={m.key} onClick={() => (m.key === "dynasty" ? navigate(`/draftsim/dynasty/${DYNASTY_YEARS.includes(String(year)) ? year : DYNASTY_YEARS[0]}`) : switchMode(m.key))} aria-pressed={mode === m.key} style={{
              textAlign: "left", borderRadius: 12, padding: isMobile ? "10px 12px" : "12px 16px", cursor: "pointer", fontFamily: FONT,
              border: `2px solid ${mode === m.key ? GOLD : "#1f2b42"}`, background: mode === m.key ? "rgba(246,162,29,0.12)" : "#0b1322",
            }}>
              <span style={{ display: "block", color: mode === m.key ? GOLD : "#fff", fontWeight: 900, fontSize: isMobile ? 12 : 16, letterSpacing: "0.08em", textTransform: "uppercase" }}>{m.label}</span>
              <span style={{ display: "block", color: "#8b9bb4", fontSize: isMobile ? 10.5 : 12, fontFamily: BODY, marginTop: 2 }}>{m.note}</span>
            </button>
          ))}
        </div>
        {canVideo && !isMobile && (
          <div style={{ marginBottom: 18, borderRadius: 14, padding: "14px 16px", border: `2px solid ${videoMode === "creator" ? GOLD : "#1f2b42"}`, background: videoMode === "creator" ? "linear-gradient(90deg, rgba(246,162,29,0.14), rgba(246,162,29,0.04))" : "#0b1322" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button onClick={() => setVideoMode(videoMode === "creator" ? "off" : "creator")} aria-pressed={videoMode === "creator"} style={{ ...chipStyle(videoMode === "creator"), fontSize: 14, padding: "8px 16px" }}>🎬 Creator Sim{videoMode === "creator" ? " · On" : ""}</button>
              {admin && <button onClick={() => setVideoMode(videoMode === "admin" ? "off" : "admin")} aria-pressed={videoMode === "admin"} style={{ ...chipStyle(videoMode === "admin"), fontSize: 14, padding: "8px 16px" }}>🔴 Admin Draft{videoMode === "admin" ? " · On" : ""}</button>}
            </div>
            <div style={{ color: "#8b9bb4", fontSize: 12, fontFamily: BODY, marginTop: 8 }}>
              {videoMode === "creator" ? `On — the draft opens in a camera-ready frame for ${teams[0] ? NFL_TEAMS[teams[0]] : "your team"} with your We-Draft username, and your picks take over the screen.${admin ? " (Exactly what creators see.)" : ""}`
                : videoMode === "admin" ? `On — the draft opens in a camera-ready frame for ${teams[0] ? NFL_TEAMS[teams[0]] : "your team"}, with REC to log it for the NFL Drafthouse studio (Admin → Videos → Packages).`
                : admin ? "Creator Sim: see the draft exactly as creators do. Admin Draft: record an NFL Drafthouse video."
                : "Off — turn it on for a camera-ready frame to record or stream your mock."}
            </div>
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 16 }}>
          <Field label="Draft" note={maxRoundsForYear && maxRoundsForYear < 7 ? `The ${year} sim drafts ${maxRoundsForYear} round${maxRoundsForYear === 1 ? "" : "s"}.` : null}>
            {SIM_YEARS.map((y) => <button key={y} onClick={() => (y === year ? setDouble(false) : onYear(y))} aria-pressed={year === y && !double && !redraft} style={chipStyle(year === y && !double)}>{y}</button>)}
            {SIM_YEARS.length > 1 && (
              <button onClick={pickDouble} aria-pressed={double} title="Draft 2027, then roll straight into 2028" style={chipStyle(double)}>{SIM_YEARS[0]} + {SIM_YEARS[1]}</button>
            )}
            {/* Past drafts to re-draft (REDRAFT_YEARS, newest first). */}
            <button onClick={() => !redraft && onYear(REDRAFT_YEARS[0])} aria-pressed={redraft} title="Draft a past draft again" style={chipStyle(redraft)}>Re-Draft</button>
            {redraft && (
              <div style={{ flexBasis: "100%", display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {REDRAFT_YEARS.map((y) => <button key={y} onClick={() => y !== year && onYear(y)} aria-pressed={year === y} style={{ ...chipStyle(year === y), padding: "5px 11px", fontSize: 11 }}>{y}</button>)}
              </div>
            )}
            {redraft && (
              <div style={{ flexBasis: "100%", color: "#9fb0c8", fontSize: 12, fontFamily: BODY, lineHeight: 1.5, marginTop: 6 }}>
                Re-draft {year}: the real order with comp picks dropped ({Number(year) < 2002 ? 31 : 32} a round), no trades, {Number(year) < 2017 ? <>each team drafting for what it needs today</> : <>each team&apos;s needs as they stood before the draft</>}, and the desk checks every pick against what really happened. Re-drafts aren&apos;t saved to your Sim Profile.
              </div>
            )}
            {double && (
              <div style={{ flexBasis: "100%", color: "#9fb0c8", fontSize: 12, fontFamily: BODY, lineHeight: 1.5, marginTop: 6 }}>
                Two drafts back to back. When {year} is done, every team keeps the players it drafted and any {doubleYear} picks it traded for, its needs move a year on, and the {doubleYear} order is shuffled within tiers (picks 1–10, 11–20, 21–32). A recap and the {doubleYear} order come up in between, then you start {doubleYear}. Results for both at the end.
              </div>
            )}
          </Field>
          <Field label="Rounds" note={udfaShown && udfaOk && udfa ? "All 7 rounds, then the UDFA Frenzy: 3:00 of live bidding on the best undrafted players, $1M a team." : null}>
            {ROUND_OPTIONS.map((r) => {
              const off = maxRoundsForYear != null && r > maxRoundsForYear;
              const on = rounds === r && !(udfaOk && udfa);
              return <button key={r} onClick={() => { if (!off) { setRounds(r); setUdfa(false); } }} disabled={off} aria-pressed={on} style={{ ...chipStyle(on), opacity: off ? 0.35 : 1, cursor: off ? "not-allowed" : "pointer" }}>{r}</button>;
            })}
            {udfaShown && (
              <button onClick={() => { if (udfaReady) { setRounds(DEFAULT_ROUNDS); setUdfa(true); } }} disabled={!udfaReady} aria-pressed={udfaOk && udfa}
                title={udfaReady ? "7 rounds, then live bidding on the undrafted" : mode === "mock" ? "Draft Sim only — not Mock Draft" : double ? `Not with ${SIM_YEARS[0]} + ${SIM_YEARS[1]}` : "One team at most — not with more than one team picked"}
                style={{ ...chipStyle(udfaOk && udfa), opacity: udfaReady ? 1 : 0.35, cursor: udfaReady ? "pointer" : "not-allowed" }}>7 + UDFA</button>
            )}
          </Field>
          {/* A re-draft's board choice sits up top (everything else stays in More Options). */}
          {redraft && (
            <Field label="Board" note={boardNote}>
              {boards.map(([k, label]) => <button key={k} onClick={() => setBoard(k)} aria-pressed={board === k} style={chipStyle(board === k)}>{label}</button>)}
            </Field>
          )}
          {mode === "sim" && (
            <Field label="Speed" note={SPEEDS[speed]?.note}>
              {Object.entries(SPEEDS).map(([k, v]) => <button key={k} onClick={() => setSpeed(k)} aria-pressed={speed === k} style={chipStyle(speed === k)}>{v.label}</button>)}
            </Field>
          )}
        </div>

        <div style={{ marginTop: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <span style={labelStyle}>Pick Your Teams</span>
            <span style={{ color: "#8b9bb4", fontSize: 12, fontFamily: BODY }}>
              {teams.length > 3 ? introHeadline(teams, names.nickname, year).title : teams.length ? teams.map((t) => names.nickname(t)).join(", ") : "None — the CPU drafts for everyone"}
            </span>
            <span style={{ flex: 1 }} />
            <button onClick={() => setTeams([...NFL_TEAM_ABBRS])} style={{ ...chipStyle(false), padding: "5px 12px", fontSize: 11 }}>All 32</button>
            <button onClick={() => setTeams([])} style={{ ...chipStyle(false), padding: "5px 12px", fontSize: 11 }}>Clear</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 4 : 8}, minmax(0, 1fr))`, gap: 6 }}>
            {sortedTeams.map((t) => {
              const b = setup.branding[t] || {};
              const on = teams.includes(t);
              return (
                <button key={t} onClick={() => toggle(t)} aria-pressed={on} title={names.teamName(t)} style={{
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "8px 4px", borderRadius: 12, cursor: "pointer",
                  border: `2px solid ${on ? GOLD : "#1f2b42"}`, background: on ? `linear-gradient(160deg, ${b.Color1 || BLUE}, #0e1626 130%)` : "#0b1322",
                  fontFamily: FONT,
                }}>
                  {b.LogoDark || b.Logo1 ? <img src={b.LogoDark || b.Logo1} alt="" style={{ width: isMobile ? 34 : 40, height: isMobile ? 34 : 40, objectFit: "contain", filter: on ? "drop-shadow(0 2px 6px rgba(0,0,0,0.4))" : "grayscale(0.4)", opacity: on ? 1 : 0.8 }} /> : <span style={{ height: 40 }} />}
                  <span style={{ color: on ? "#fff" : "#8b9bb4", fontSize: 10, fontWeight: 900, letterSpacing: "0.04em" }}>{t}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen} style={{
          display: "flex", alignItems: "center", gap: 10, width: "100%", marginTop: 18, padding: "10px 0 0", border: "none", borderTop: "1px solid #1f2b42",
          background: "none", cursor: "pointer", fontFamily: FONT, textAlign: "left",
        }}>
          <span style={labelStyle}>More Options</span>
          {!moreOpen && changed.length > 0 && <span style={{ color: GOLD, fontSize: 12, fontWeight: 800, fontFamily: BODY }}>{changed.join(" · ")}</span>}
          <span style={{ marginLeft: "auto", color: "#8b9bb4", fontSize: 14, transform: moreOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}>▾</span>
        </button>
        {moreOpen && (
          <div>
            <div style={{ marginTop: 14 }}>
              <Field label="Draft Order" note={ORDER_MODES.find((m) => m.key === orderMode).note(year)}>
                {ORDER_MODES.map((m) => <button key={m.key} onClick={() => setOrderMode(m.key)} aria-pressed={orderMode === m.key} style={chipStyle(orderMode === m.key)}>{m.label}</button>)}
              </Field>
              {orderMode === "custom" && <OrderEditor order={setup.order} map={orderMap} onMap={setOrderMap} branding={setup.branding} names={names} isMobile={isMobile} />}
            </div>

            {/* Mock Draft mode: no CPU trades — the user makes every deal. */}
            {mode === "sim" && !redraft && (
              <div style={{ marginTop: 18 }}>
                <Field label="CPU Trades" note={CPU_TRADES[cpuTrades].note}>
                  {Object.entries(CPU_TRADES).filter(([, v]) => !v.hidden).map(([k, v]) => <button key={k} onClick={() => setCpuTrades(k)} aria-pressed={cpuTrades === k} style={chipStyle(cpuTrades === k)}>{v.label}</button>)}
                </Field>
              </div>
            )}

            {(!redraft || graded) && <div style={{ marginTop: 18 }}>
              <Field label="Player Pool" note={expanded ? "We-Draft.com's expanded board — more of the class than the main board." : "We-Draft.com's class board."}>
                <button onClick={() => setExpanded(false)} aria-pressed={!expanded} style={chipStyle(!expanded)}>Site Board</button>
                <button onClick={() => setExpanded(true)} aria-pressed={expanded} style={chipStyle(expanded)}>Expanded Board</button>
              </Field>
            </div>}

            {!redraft && (
              <div style={{ marginTop: 18 }}>
                <Field label="Board" note={boardNote}>
                  {boards.map(([k, label]) => <button key={k} onClick={() => setBoard(k)} aria-pressed={board === k} style={chipStyle(board === k)}>{label}</button>)}
                  <button onClick={() => signedIn && setBoard("mine")} disabled={!signedIn} aria-pressed={board === "mine"} style={{ ...chipStyle(board === "mine"), opacity: signedIn ? 1 : 0.35, cursor: signedIn ? "pointer" : "not-allowed" }}>My Board</button>
                </Field>
              </div>
            )}

            {/* Both modes: CPU teams draft off their own boards in each. */}
            <div style={{ marginTop: 18 }}>
              <Field label="Board Variance" note={VARIANCE[variance].note}>
                {Object.entries(VARIANCE).map(([k, v]) => <button key={k} onClick={() => setVariance(k)} aria-pressed={variance === k} style={chipStyle(variance === k)}>{v.label}</button>)}
              </Field>
            </div>

            {!redraft && (
              <div style={{ marginTop: 18 }}>
                <Field label="Fan Influence" note={FAN_PULL[fanPull].note}>
                  {Object.entries(FAN_PULL).map(([k, v]) => <button key={k} onClick={() => setFanPull(k)} aria-pressed={fanPull === k} style={chipStyle(fanPull === k)}>{v.label}</button>)}
                </Field>
              </div>
            )}

            <div style={{ marginTop: 18 }}>
              <Field label="Desk Chatter" note={CHATTER.find((c) => c.key === chatter)?.note}>
                {CHATTER.map((c) => <button key={c.key} onClick={() => setChatter(c.key)} aria-pressed={chatter === c.key} style={chipStyle(chatter === c.key)}>{c.label}</button>)}
              </Field>
            </div>
          </div>
        )}

        <button onClick={() => onStart({ mode, teams, baseRounds: rounds, speed, chatter, board, expanded, orderMode, orderMap: orderMode === "custom" ? orderMap : null, cpuTrades: mode === "mock" || redraft ? "off" : cpuTrades, variance, fanPull: redraft ? "off" : fanPull, double: double && !!doubleYear, udfa: udfaOk && udfa })} disabled={starting} style={{
          marginTop: 20, width: "100%", border: "none", borderRadius: 14, padding: isMobile ? "15px 18px" : "18px 22px", cursor: starting ? "wait" : "pointer",
          background: `linear-gradient(90deg, ${GOLD}, #ffcc66)`, color: "#fff", fontFamily: FONT, fontWeight: 900, fontSize: isMobile ? 16 : 20, letterSpacing: "0.08em",
          textTransform: "uppercase", boxShadow: "0 10px 30px rgba(246,162,29,0.25)",
        }}>
          {startLabel}{double && doubleYear && !starting ? ` · ${year} + ${doubleYear}` : ""} →
        </button>
      </div>

      <div style={{ marginTop: 16, display: "flex", gap: 14, flexWrap: "wrap", color: "#8b9bb4", fontSize: 12, fontFamily: BODY }}>
        <span>Prefer to build it by hand?</span>
        <Link to="/mocks" style={{ color: GOLD, fontWeight: 800 }}>Write a mock draft →</Link>
        <Link to="/draftorder" style={{ color: GOLD, fontWeight: 800 }}>See the full draft order →</Link>
      </div>
    </div>
  );
}

const MODES = [
  { key: "sim", label: "Draft Sim", note: "The broadcast: on the clock, the desk, trades." },
  { key: "mock", label: "Mock Draft", note: "The sim with no pauses between picks — then post it as a mock." },
  // Its own page (/draftsim/dynasty/{year} — pages/DynastySim.jsx).
  { key: "dynasty", label: "Dynasty", note: "Fantasy rookie draft: QB, RB, WR, TE." },
];

const ORDER_MODES = [
  { key: "real", label: "Real", note: (year) => `The real ${year} draft order, trades included.` },
  { key: "custom", label: "Custom", note: () => "Tap two teams to swap them — each takes the other's picks in every round, trades included." },
  { key: "random", label: "Randomize", note: () => "Every team takes over a random team's picks — a new order each run." },
];

// Custom order: all 32 teams, each in its own first-round slot as it
// stands under the map — a slot traded away still shows its team, with who
// owns the pick now. Tap one team, then another, to swap them.
function OrderEditor({ order, map, onMap, branding, names, isMobile }) {
  const [picked, setPicked] = useState(null);
  const relabeled = useMemo(() => relabelOrder(order, map), [order, map]);
  const firsts = relabeled.filter((p) => p.Round === 1).sort((a, b) => a.Pick - b.Pick);
  const tap = (t) => {
    if (!picked) { setPicked(t); return; }
    if (picked !== t) onMap(swapTeams(map, picked, t));
    setPicked(null);
  };
  const isReal = Object.entries(map).every(([k, v]) => k === v);
  const cols = `repeat(${isMobile ? 3 : 8}, minmax(0, 1fr))`;
  const slot = (p) => {
    const t = p.Team;
    const owner = p.Traded && p.Traded !== t ? p.Traded : null;
    const b = branding[t] || {};
    const on = picked === t;
    return (
      <button key={p.Pick} onClick={() => tap(t)} aria-pressed={on} title={`${names.teamName(t)}${owner ? ` — pick owned by the ${names.teamName(owner)}` : ""}`} style={{
        display: "flex", alignItems: "center", gap: 6, padding: "6px 8px", borderRadius: 10, cursor: "pointer", minWidth: 0,
        border: `2px solid ${on ? GOLD : "#1f2b42"}`, background: on ? `linear-gradient(160deg, ${b.Color1 || BLUE}, #0e1626 130%)` : "#0e1626", fontFamily: FONT,
      }}>
        <span style={{ color: "#6f7f99", fontSize: 10, fontWeight: 900, width: 16, textAlign: "right", flexShrink: 0 }}>{p.Pick}</span>
        {b.LogoDark || b.Logo1 ? <img src={b.LogoDark || b.Logo1} alt="" style={{ width: 22, height: 22, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 22, flexShrink: 0 }} />}
        <span style={{ minWidth: 0, textAlign: "left" }}>
          <span style={{ display: "block", color: on ? "#fff" : "#c9d4e5", fontSize: 11, fontWeight: 900, letterSpacing: "0.04em" }}>{t}</span>
          {owner && <span style={{ display: "block", color: GOLD, fontSize: 9, fontWeight: 900, letterSpacing: "0.04em", whiteSpace: "nowrap" }}>OWNED BY {owner}</span>}
        </span>
      </button>
    );
  };
  return (
    <div style={{ marginTop: 10, background: "#0b1322", border: "1px solid #1f2b42", borderRadius: 12, padding: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
        <span style={{ color: "#8b9bb4", fontSize: 12, fontFamily: BODY }}>{picked ? `Now tap the team to swap with the ${names.nickname(picked)}.` : "Round 1"}</span>
        <span style={{ flex: 1 }} />
        <button onClick={() => { onMap(randomTeamMap(order, Math.floor(Math.random() * 2 ** 31))); setPicked(null); }} style={{ ...chipStyle(false), padding: "5px 12px", fontSize: 11 }}>Shuffle</button>
        <button onClick={() => { onMap(Object.fromEntries(Object.keys(map).map((t) => [t, t]))); setPicked(null); }} disabled={isReal} style={{ ...chipStyle(false), padding: "5px 12px", fontSize: 11, opacity: isReal ? 0.35 : 1 }}>Reset</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: cols, gap: 5 }}>
        {firsts.map(slot)}
      </div>
    </div>
  );
}

const labelStyle = { color: "#fff", fontWeight: 900, fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase" };

function Field({ label, note, children }) {
  return (
    <div>
      <div style={{ ...labelStyle, marginBottom: 8 }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{children}</div>
      {note && <div style={{ marginTop: 6, color: "#8b9bb4", fontSize: 12, fontFamily: BODY }}>{note}</div>}
    </div>
  );
}

// NFL Drafthouse's Record Mock (components/drafthouse/MockRecorder.jsx): the
// Draft Sim for one team on the default settings, inside the recorder's
// film window. A new runKey = a new run (a fresh seed). onSim(s, data) on
// every change. Admin only — nothing counted, saved or badged.
export function EmbeddedSim({ team, year = SIM_YEAR, runKey = 0, onSim }) {
  const [setup, setSetup] = useState(null);
  const [data, setData] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [error, setError] = useState("");
  const wantExpanded = EXPANDED_YEARS.includes(year);
  useEffect(() => {
    let live = true;
    Promise.all([loadSimSetup(year), loadSimData(year), wantExpanded ? loadExpandedBoard(year) : null])
      .then(([st, d, ex]) => { if (!live) return; if (d.headshots) setHeadshotOverrides(d.headshots); setSetup(st); setData(d); setExpanded(ex); })
      .catch((e) => { console.error("Embedded sim error:", e); if (live) setError(e.message || "Couldn't load the sim."); });
    return () => { live = false; };
  }, [year, wantExpanded]);
  const config = useMemo(() => (setup && team ? {
    teams: [team], baseRounds: DEFAULT_ROUNDS, rounds: roundsFor(setup.order, [team], DEFAULT_ROUNDS),
    speed: DEFAULT_SPEED, chatter: DEFAULT_CHATTER, board: defaultBoard(year), seed: newSeed(), expanded: wantExpanded,
    ...(isRedraft(year) ? { cpuTrades: "off" } : {}),
  } : null), [setup, team, year, wantExpanded, runKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <div style={{ color: "#ff8a9a", padding: 20, fontFamily: FONT }}>{error}</div>;
  if (!config || !data) return <div style={{ color: "#8b9bb4", padding: 20, fontFamily: FONT }}>Loading the Draft Sim…</div>;
  return (
    <LiveSim key={config.seed} data={expanded ? { ...data, board: expanded } : data} config={config} myGrades={null} isMobile={false}
      onRerun={() => {}} onSettings={() => {}} onPickTeam={() => {}} embed={{ onSim }} />
  );
}


// The Daily Draft's run (pages/DraftChallenge.jsx): the day's challenge as a
// Draft Sim config — its teams, rounds, seed (the same CPU behavior for
// everyone), settings and order — on the normal broadcast. onFinish(sim,
// data) once it ends; result(sim, data) is the end screen.
export function ChallengeSim({ challenge, isMobile, onFinish, result, onExit }) {
  const year = String(challenge.year || SIM_YEAR);
  const [setup, setSetup] = useState(null);
  const [data, setData] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [error, setError] = useState("");
  const wantExpanded = EXPANDED_YEARS.includes(year);
  useEffect(() => {
    let live = true;
    Promise.all([loadSimSetup(year), loadSimData(year), wantExpanded ? loadExpandedBoard(year) : null])
      .then(([st, d, ex]) => { if (!live) return; if (d.headshots) setHeadshotOverrides(d.headshots); setSetup(st); setData(d); setExpanded(ex); })
      .catch((e) => { console.error("Daily Draft error:", e); if (live) setError(e.message || "Couldn't load the sim."); });
    return () => { live = false; };
  }, [year, wantExpanded]);
  const config = useMemo(() => {
    if (!setup) return null;
    const st = challenge.settings || {};
    const redraft = isRedraft(year);
    const order = st.orderMode === "random" ? shuffleOrder(setup.order, challenge.seed) : null;
    return {
      mode: "sim", teams: challenge.teams, baseRounds: challenge.rounds, rounds: roundsFor(order || setup.order, challenge.teams, challenge.rounds),
      speed: DEFAULT_SPEED, chatter: DEFAULT_CHATTER, seed: challenge.seed, order, expanded: wantExpanded,
      board: !st.board || st.board === "community" ? defaultBoard(year) : st.board,
      cpuTrades: redraft ? "off" : st.cpuTrades || "normal", variance: st.variance || DEFAULT_VARIANCE, fanPull: redraft ? "off" : st.fanPull || DEFAULT_FAN_PULL,
    };
  }, [setup, challenge, year, wantExpanded]);
  if (error) return <div style={{ color: "#ff8a9a", padding: 20, fontFamily: FONT }}>{error}</div>;
  if (!config || !data) return <div style={{ color: "#8b9bb4", padding: 20, fontFamily: FONT }}>Loading today's draft…</div>;
  return (
    <LiveSim key={config.seed} data={expanded ? { ...data, board: expanded } : data} config={config} myGrades={null} isMobile={isMobile}
      onRerun={onExit} onSettings={onExit} onPickTeam={() => {}} challenge={{ onFinish, result }} />
  );
}
