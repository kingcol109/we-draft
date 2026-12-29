// src/pages/ProspectSim.jsx — /prospectsim (admin-only for now)
//
// Prospect Sim (working name, user 2026-12-18): you ARE the prospect, played
// week by week from January to draft week. Setup deals a storyline and
// picks the season length (Full / Standard / Quick — fewer free weeks) and
// whether the phone is on. Free weeks: pick how to spend them (training
// minigames, buzz, life — each brings on its own moments). Event weeks: all-star game, combine (testing +
// interview), pro day (on-field), top-30 visits, draft night on the Draft
// Sim engine with the real 2027 class.
//
// Desktop: the Desk (and the Phone) stay open on the right, like the Draft
// Sim's desk. Phone: a sticky game bar (Draft Stock, trend, Desk / Phone
// with an unread badge) opens them in a bottom sheet; texts drop in under
// the bar; a team's draft-night call takes over the screen.
//
// The run saves to this browser (localStorage) after every change, so a
// phone reloading the tab doesn't lose it — Continue on the setup screen.
// Nothing goes to the server yet.
//
// Logic + tweakable content: utils/prospectSim/ (core, calendar,
// activities, phone, events, interviews, drills, desk, draft, game).
// Screens: components/prospectSim/.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { loadSimData, SIM_YEAR } from "../utils/draftSim/data";
import { newSeed } from "../utils/prospectSim/core";
import { agentLine } from "../utils/prospectSim/desk";
import { weekRange, COMBINE_WEEK, combineDay } from "../utils/prospectSim/calendar";
import { boardSpot, runMock, MOCKS } from "../utils/prospectSim/draft";
import { nflComp, compLine } from "../utils/prospectSim/comps";
import { namePools } from "../sim/dynasty/generate";
import { fetchEventYear, proDaySchedule, CURRENT_EVENT_YEAR } from "../utils/events";
import { currentWeek, weeksOf, advanceWeek, answerMessage, markRead, answerEvent, finishEvent, deskPost } from "../utils/prospectSim/game";
import { useIsMobile } from "../components/MockDraftKit";
import { anchorHeight } from "../ads/anchorWatch";
import { cssRect, viewportCssHeight, toCssPx } from "../utils/pageZoom";
import { BG, CSS, H, label, GOLD, GOOD, BAD, MUTED, SOFT, BODY, GAME_BAR, Panel, Btn, MobileCtx, useNavHeight } from "../components/prospectSim/ui";
import { Hud, Calendar, MobileBar } from "../components/prospectSim/Hud";
import { Rail, RailSheet, unreadOf } from "../components/prospectSim/Rail";
import { Build } from "../components/prospectSim/Build";
import { DraftNight } from "../components/prospectSim/DraftNight";
import { MockViewer } from "../components/prospectSim/MockViewer";
import { Setup, FreeWeek, VisitPicker, EventCard, StepTitle, AgentSays, Ratings } from "../components/prospectSim/Steps";
import { FinalScreen } from "../components/prospectSim/FinalScreen";
import { EventLaunch, CombineRoom, VisitsRoom, ProDayRoom, AllStarRoom, ResultRoom, COMBINE_LOOK, teamLook, schoolLook, allStarLook } from "../components/prospectSim/EventRoom";
import { COMBINE_TESTS, proDayDrills, ALL_STAR_SNAPS } from "../utils/prospectSim/drills";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "../firebase";
const SAVE_KEY = "wd-prospectsim-v2";
const readSave = () => {
  try {
    const s = JSON.parse(window.localStorage.getItem(SAVE_KEY) || "null");
    return s?.game?.player && s.game.step !== "results" ? s : null;
  } catch { return null; }
};

// We-Draft.com's first post: he's declared, and where he debuts on the real board.
function debutText(g, board) {
  const spot = boardSpot(g, board);
  const name = `${g.player.first} ${g.player.last}`;
  return `${name} (${g.player.pos}, ${g.player.school}) has declared for the ${SIM_YEAR} NFL Draft.${spot ? ` He debuts at No. ${spot.overall} on the We-Draft.com Big Board — ${spot.pos}${spot.posRank} in the class.` : ""}`;
}
// The page lock + no footer while the desktop frame is up (same classes the
// Draft Sim uses; their rules live in its CSS, repeated here).
const PAGE_CSS = `
  html.wd-sim-lock, html.wd-sim-lock body { overflow: hidden; overscroll-behavior: none; }
  .wd-sim-nofooter footer { display: none; }
  [data-sim-frame]:fullscreen { background: #070d18; }
`;
function ToolButton({ children, onClick, label: aria }) {
  return (
    <button onClick={onClick} aria-label={aria} title={aria} style={{ minHeight: 34, padding: "0 12px", background: "rgba(11,20,38,.8)", border: "1px solid #1d2a44", borderRadius: 999, color: "#9fb0c8", fontSize: 12, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit" }}>{children}</button>
  );
}
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

export default function ProspectSim() {
  const isMobile = useIsMobile();
  const navH = useNavHeight();
  const [game, setGame] = useState(null);
  const [saved, setSaved] = useState(readSave);
  const [setupSeed, setSetupSeed] = useState(null);
  const [setupStory, setSetupStory] = useState(null); // "play this story again"
  const [names, setNames] = useState(null);
  const [pending, setPending] = useState(null); // an event card
  const [tab, setTab] = useState("desk");
  const [sheet, setSheet] = useState(false); // phone: the Desk / Phone sheet
  const [schools, setSchools] = useState({});
  const [data, setData] = useState(null);
  const [proDays, setProDays] = useState([]);
  // An event week's takeover ({ kind, picked }) and its result screen
  // ({ before, after, lines, look, title }) — EventRoom.jsx.
  const [room, setRoom] = useState(null);
  const [result, setResult] = useState(null);
  // His school's roster and last season's stats (cfbRosters) — the
  // interview tests quiz him on it.
  const [roster, setRoster] = useState(null);
  const schoolName = game?.player?.school || null;
  useEffect(() => {
    setRoster(null);
    if (!schoolName) return;
    getDocs(query(collection(db, "cfbRosters"), where("school", "==", schoolName), limit(1)))
      .then((snap) => setRoster(snap.docs[0]?.data()?.players || []))
      .catch(() => setRoster([]));
  }, [schoolName]);
  const topRef = useRef(null);

  useEffect(() => {
    getSiteSnapshot("_cfbTeams").then((s) => setSchools(Object.fromEntries(Object.values(s?.teams || {}).filter((t) => t.School).map((t) => [t.School, t])))).catch(() => {});
    // The 2027 class, order and needs — warmed early (teams' interest needs them).
    loadSimData(SIM_YEAR).then(setData).catch(() => setData({ error: true }));
    // Real pro day dates (Admin → Events) — his school's sets his pro day week.
    fetchEventYear(CURRENT_EVENT_YEAR).then((d) => setProDays(proDaySchedule(d))).catch(() => {});
    // First and last names: every player in the We-Draft.com database (the
    // site search index). Real full names stay off-limits (names.real).
    getSiteSnapshot("_search").then((d) => setNames(namePools((d?.rows || []).map((r) => ({ first: r.F, last: r.L }))))).catch(() => setNames({ firsts: [], lasts: [], real: new Set() }));
  }, []);

  // The site's main column has top padding (a white strip under the fixed
  // header): measure it and tuck the page up under the header.
  const rootRef = useRef(null);
  const [lift, setLift] = useState(0);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    // (CSS px — the page zoom.)
    const natural = cssRect(el).top + toCssPx(window.scrollY) + lift;
    setLift(Math.max(0, Math.round(natural - toCssPx(navH))));
  }, [navH, isMobile]); // eslint-disable-line react-hooks/exhaustive-deps

  // Desktop season: an anchored frame — the stage and calendar stay put and
  // only the middle scrolls (and the desk, in its own column). The page
  // itself doesn't scroll meanwhile, the footer's hidden. Full screen (our
  // button, or the navbar's ⛶ — it targets data-sim-frame) takes the frame.
  const frameRef = useRef(null);
  const mainRef = useRef(null);
  const [frameH, setFrameH] = useState(null);
  const [full, setFull] = useState(false);
  const draftNow = !!game && game.step === "season" && currentWeek(game)?.event === "draft" && !pending;
  const framedNow = (!isMobile && !!game && game.step !== "build" && game.step !== "results") || (isMobile && draftNow);
  useLayoutEffect(() => {
    if (!framedNow) return undefined;
    const html = document.documentElement;
    html.classList.add("wd-sim-lock");
    document.body.classList.add("wd-sim-nofooter");
    const read = () => {
      const el = frameRef.current;
      const fs = !!document.fullscreenElement && !!el && document.fullscreenElement === el;
      setFull(fs);
      if (el && !fs) {
        // In CSS px (the site's page zoom, utils/pageZoom.js); above a sticky footer ad.
        const anchorCss = anchorHeight() * (viewportCssHeight() / (window.innerHeight || 1));
        setFrameH(Math.max(480, Math.floor(viewportCssHeight() - cssRect(el).top - anchorCss)));
      }
    };
    window.scrollTo(0, 0);
    read();
    const t = setTimeout(read, 300);
    window.addEventListener("resize", read);
    window.addEventListener("wd-anchor", read);
    document.addEventListener("fullscreenchange", read);
    return () => {
      clearTimeout(t);
      window.removeEventListener("wd-anchor", read);
      window.removeEventListener("resize", read);
      document.removeEventListener("fullscreenchange", read);
      html.classList.remove("wd-sim-lock");
      document.body.classList.remove("wd-sim-nofooter");
    };
  }, [framedNow, lift]);
  const toggleFull = () => {
    if (document.fullscreenElement) { document.exitFullscreen?.().catch(() => {}); return; }
    const el = frameRef.current;
    if (el?.requestFullscreen) el.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  };

  // Save after every change (a finished run clears it).
  useEffect(() => {
    if (!game) return;
    try {
      if (game.step === "results") window.localStorage.removeItem(SAVE_KEY);
      else window.localStorage.setItem(SAVE_KEY, JSON.stringify({ game, pending }));
    } catch { /* storage full or blocked — play on */ }
  }, [game, pending]);

  // A new screen starts at the top of the week (under the phone's game bar).
  const screen = game ? `${game.step}-${game.wi}-${game.weekDone}-${pending?.id || ""}-${!!pending?.done}` : "setup";
  useEffect(() => {
    if (mainRef.current) { mainRef.current.scrollTo?.({ top: 0 }); return; }
    const el = topRef.current;
    if (typeof window === "undefined") return;
    // Setup → build → the season: each starts at the top of the page.
    if (!el) { if (window.scrollY > 0) window.scrollTo?.({ top: 0 }); return; }
    const y = el.getBoundingClientRect().top + window.scrollY - navH - (isMobile ? GAME_BAR + 10 : 12);
    // Only ever back UP to it (never skip the player card on the way down).
    if (window.scrollY > y + 4) window.scrollTo?.({ top: Math.max(0, y), behavior: "smooth" });
  }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps

  const gameRef = useRef(game);
  gameRef.current = game;
  const nick = (t) => data?.branding?.[t]?.Team || t;
  // A We-Draft.com mock (draft.js runMock): run it a beat after the week
  // turns (it's a whole draft), post it to the desk with a link.
  const publishMock = (mock) => setTimeout(() => {
    const cur = gameRef.current;
    if (!cur || !data?.board || cur.mocks?.some((x) => x.id === mock.id)) return;
    const mk = runMock(cur, data, mock);
    const where = mk.you ? `goes No. ${mk.you.pick} to the ${nick(mk.you.team)} (Round ${mk.you.round})` : "goes undrafted";
    setGame((g) => deskPost({ ...g, mocks: [...(g.mocks || []), mk] }, { kind: "desk", pid: "wedraft", who: "We-Draft.com", mock: mk.id, text: `${mk.title} is out. ${g.player.first} ${g.player.last} ${where}.` }));
  }, 80);
  // Kenneth Cold's NFL comp, from the historical combine data (loaded when needed).
  const giveComp = () => {
    import("../utils/prospectSim/combineHistory.json").then((mod) => {
      const cur = gameRef.current;
      if (!cur || cur.comp) return;
      const comp = nflComp(cur, (mod.default || mod).rows);
      if (!comp) return;
      setGame((g) => deskPost({ ...g, comp }, { kind: "desk", pid: "kenneth", who: "Kenneth Cold", text: compLine(g, comp) }));
    }).catch(() => {});
  };
  // On to the next week (from `base` — an event's result, or the game now).
  const advance = (base = game) => {
    const was = currentWeek(base);
    const res = advanceWeek(base, data?.needs || null, { board: data?.board, history: data?.history, nick });
    setGame(res.game);
    if (res.event) setPending(res.event);
    const now = currentWeek(res.game);
    // After the combine: Mock Draft 1.0 and his NFL comp. Draft week: the final mock.
    if (was?.event === "combine") { publishMock(MOCKS[0]); giveComp(); }
    if (now?.event === "draft") publishMock(MOCKS[1]);
  };
  const restart = (seed, story = null) => {
    setSetupStory(story);
    setGame(null); setPending(null); setRoom(null); setResult(null); setTab("desk"); setSheet(false); setSaved(null);
    try { window.localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
    setSetupSeed(seed || newSeed());
  };
  const newGameAsk = () => {
    if (game && game.step !== "results" && !window.confirm("Start a new game? This run will be lost.")) return;
    restart();
  };
  const resume = () => { setGame(saved.game); setPending(saved.pending || null); setSaved(null); };
  const openRail = (t) => { setTab(t); setSheet(true); };
  const [mockOpen, setMockOpen] = useState(null);
  const openMock = (id) => { setSheet(false); setMockOpen(game?.mocks?.find((x) => x.id === id) || null); };

  const week = game ? currentWeek(game) : null;
  const school = game ? schools[game.player.school] : null;
  const inSeason = game && game.step !== "build" && game.step !== "results";
  const agentKey = !week ? null : week.event || (week.n < COMBINE_WEEK ? "training" : "free");

  let main = null;
  if (!game) {
    main = (
      <>
        {saved && (
          <div style={{ maxWidth: 820, margin: "0 auto 14px" }}>
            <Panel glow style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                <div style={{ ...label, color: GOLD }}>CONTINUE YOUR RUN</div>
                <div style={{ ...H, fontSize: 26 }}>{saved.game.player.first} {saved.game.player.last}</div>
                <div style={{ color: SOFT, fontSize: 13, fontWeight: 700 }}>
                  {saved.game.step === "build" ? "Building your player" : `Week ${saved.game.wi + 1} of ${weeksOf(saved.game).length} · ${currentWeek(saved.game)?.title || ""}`}
                </div>
              </div>
              <Btn block={isMobile} onClick={resume}>CONTINUE</Btn>
            </Panel>
          </div>
        )}
        <Setup key={setupSeed || "new"} seed={setupSeed} story={setupStory} schools={schools} names={names} onStart={(g) => {
          setSaved(null);
          const day = proDays.find((p) => norm(p.school) === norm(g.player.school));
          setGame({ ...g, proDay: day ? { school: day.school, date: day.date } : null });
        }} />
      </>
    );
  } else if (game.step === "build") {
    main = <Build game={game} school={school} setGame={setGame} onDone={(g) => setGame({ ...g, step: "season", desk: [{ kind: "desk", pid: "wedraft", who: "We-Draft.com", text: debutText(g, data?.board), wi: 0 }] })} />;
  } else if (game.step === "results") main = <FinalScreen game={game} data={data} onAgain={() => restart()} onSame={() => restart(game.seed, game.storyline)} />;
  else if (pending) {
    main = (
      <EventCard ev={pending} game={game}
        onAnswer={(ev, c) => { const r = answerEvent(game, ev, c); setGame(r.game); setPending({ ...ev, done: true, result: r.result, effect: r.effect }); }}
        onClose={() => setPending(null)} />
    );
  } else if (week?.event === "draft") {
    main = null; // draft night takes the whole frame (below)
  } else if (week?.event && game.weekDone) {
    const moved = game.weekStartRank - game.stock.rank;
    main = (
      <Panel className="ps-pop">
        <StepTitle kicker="WEEK COMPLETE" title={week.title.toUpperCase()} />
        <div style={{ fontWeight: 800, fontSize: 16, color: moved > 0 ? GOOD : moved < 0 ? BAD : MUTED }}>{moved > 0 ? `▲ Up ${moved} spots this week` : moved < 0 ? `▼ Down ${-moved} spots this week` : "Your stock held steady"}</div>
        <Btn style={{ marginTop: 16 }} onClick={advance}>ADVANCE TO NEXT WEEK →</Btn>
      </Panel>
    );
  } else if (week?.event === "visits") {
    main = <VisitPicker key={week.n} game={game} data={data} onStart={(picked) => setRoom({ kind: "visits", picked })} onSkip={() => advance(finishEvent(game))} />;
  } else if (week?.event) {
    // The launch card: starting it takes over the screen (below).
    const launch = {
      combine: { look: COMBINE_LOOK, lines: ["The weigh-in: height, weight, arms, hands", `Testing: ${COMBINE_TESTS.map((t) => t.label).join(", ")}`, "The formal interview — a test on you and the league, a memory test, and the questions with no right answer"], cta: "ENTER THE COMBINE →" },
      proDay: { look: schoolLook(school, `${game.player.school} Pro Day`), lines: [`${proDayDrills(game).length} on-field drills: ${proDayDrills(game).map((d) => d.label).join(", ")}`, "Scouts from every team, on your field"], cta: "TAKE THE FIELD →" },
      allStar: { look: allStarLook(week), lines: [`${ALL_STAR_SNAPS} snaps against the best seniors in the class`, "Pick your approach every snap — the scouts in the stands grade every rep"], cta: "SUIT UP →" },
    }[week.event];
    main = launch ? <EventLaunch look={launch.look} when={week.when} lines={launch.lines} cta={launch.cta} onStart={() => setRoom({ kind: week.event })} /> : null;
  } else if (week) {
    main = <FreeWeek key={week.n} game={game} week={week} data={data} onDone={setGame} onNext={() => advance()} />;
  }
  // The takeover and its result screen.
  const facts = { roster: roster || [], history: data?.history || null };
  const roomDone = (look, title) => (after, extra = {}) => { setRoom(null); setResult({ before: game, after, lines: extra.lines || [], look: extra.look || look, title }); };
  let roomEl = null;
  if (result) {
    roomEl = <ResultRoom {...result} data={data} onContinue={() => { const g = finishEvent(result.after); setResult(null); setGame(g); advance(g); }} />;
  } else if (room && game && week) {
    if (room.kind === "combine") roomEl = <CombineRoom game={game} data={data} facts={facts} week={week} onDone={roomDone(COMBINE_LOOK, "YOUR COMBINE")} />;
    else if (room.kind === "proDay") roomEl = <ProDayRoom game={game} school={school} onDone={roomDone(schoolLook(school, `${game.player.school} Pro Day`), "YOUR PRO DAY")} />;
    else if (room.kind === "allStar") roomEl = <AllStarRoom game={game} week={week} onDone={roomDone(allStarLook(week), `YOUR ${String(week.short || "ALL-STAR").toUpperCase()} WEEK`)} />;
    else if (room.kind === "visits") roomEl = <VisitsRoom game={game} data={data} facts={facts} picked={room.picked} onDone={roomDone(teamLook(data, room.picked[0]), "YOUR TOP-30 VISITS")} />;
  }
  const showWeek = week && game.step !== "results" && !pending;
  const unread = game ? unreadOf(game) : 0;
  const draftMode = !!(inSeason && game.step !== "results" && !pending && week?.event === "draft");
  const framed = !isMobile && inSeason; // desktop season: the anchored frame

  const tools = game && (
    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
      {!isMobile && <ToolButton onClick={toggleFull} label={full ? "Exit full screen" : "Full screen"}>{full ? "⤡" : "⛶"}</ToolButton>}
      <ToolButton onClick={newGameAsk} label="New game">New game</ToolButton>
    </div>
  );
  const railEl = (
    <Rail game={game} tab={tab} setTab={setTab} onOpenMock={openMock} school={school} board={data?.board}
      onReadAll={() => setGame((g) => markRead(g))}
      onAnswer={(key, ci) => setGame((g) => answerMessage(g, key, ci).game)} />
  );
  // Draft night: the Draft Sim's broadcast, filling the frame (desktop) or
  // the screen under the game bar (phone).
  const draftEl = draftMode && (
    <DraftNight key={`draft-${game.seed}`} game={game} data={data} school={school} onNewGame={newGameAsk}
      onDone={(patch) => setGame((g) => ({ ...g, step: "results", draft: patch.draft, results: { ...g.results, interviews: [...g.results.interviews, ...(patch.interviews || [])] } }))} />
  );
  const content = inSeason && (
    <>
      {showWeek && !draftMode && (
        <div>
          <div style={label}>WEEK {game.wi + 1} · {weekRange(week.n).toUpperCase()}</div>
          <div style={{ ...H, fontSize: isMobile ? 32 : 40, lineHeight: 1 }}>{week.title.toUpperCase()}</div>
          {(week.when || week.extras?.length > 0) && (
            <div style={{ color: SOFT, fontSize: 13, fontWeight: 700, marginTop: 4 }}>
              {[week.event && `${week.when}${week.expected ? " (expected)" : ""}`, week.event === "combine" && combineDay(game.player.pos) && `${game.player.pos} workouts ${combineDay(game.player.pos)}`, ...(week.extras || []).map((x) => `${x.title} · ${x.when}`)].filter(Boolean).join("  ·  ")}
            </div>
          )}
        </div>
      )}
      {showWeek && !draftMode && !game.weekDone && week.event && <AgentSays text={agentLine(game, agentKey)} />}
      {main}
      {game.step !== "results" && !draftMode && <Panel><Ratings game={game} /></Panel>}
      {isMobile && <div style={{ display: "flex", justifyContent: "center", marginTop: 8 }}>{tools}</div>}
    </>
  );

  return (
    <MobileCtx.Provider value={isMobile}>
      <div ref={rootRef} className="ps-root" style={{ marginTop: -lift, background: BG, minHeight: framed ? 0 : "100vh", color: "#fff", fontFamily: BODY, overflowX: "clip", "--ps-nav": `${navH}px` }}>
        <Helmet><title>Prospect Sim | We-Draft.com</title><meta name="robots" content="noindex" /></Helmet>
        <style>{CSS}{PAGE_CSS}</style>
        {framed ? (
          <div ref={frameRef} data-sim-frame="" style={{ height: full ? "100vh" : frameH || "calc(100vh / var(--pz, 1) - 90px)", background: BG, padding: full ? 14 : "14px 20px 12px", boxSizing: "border-box", overflow: "hidden" }}>
            <div style={{ maxWidth: full ? "none" : 1320, margin: "0 auto", height: "100%", display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
              {draftMode ? (
                <div style={{ flex: 1, minHeight: 0 }}>{draftEl}</div>
              ) : (
                <>
                  <div style={{ flexShrink: 0, display: "grid", gap: 10 }}>
                    <Hud game={game} school={school} board={data?.board} />
                    {game.step !== "results" ? <Calendar game={game} tools={tools} /> : <div style={{ display: "flex", justifyContent: "flex-end" }}>{tools}</div>}
                  </div>
                  <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,370px)", gap: 16 }}>
                    <div ref={mainRef} className="ps-scroll" style={{ overflowY: "auto", minHeight: 0, display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 14, alignContent: "start", paddingRight: 4, paddingBottom: 16 }}>
                      {content}
                    </div>
                    <div style={{ minHeight: 0, display: "flex" }}>{railEl}</div>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          <div style={{ maxWidth: 1320, margin: "0 auto", padding: isMobile ? "12px 10px 80px" : "22px 20px 70px" }}>
            {!inSeason ? (
              <>
                {!game && (
                  <div style={{ display: "flex", alignItems: "baseline", gap: 10, maxWidth: 820, margin: "0 auto", marginBottom: isMobile ? 10 : 14 }}>
                    <h1 style={{ ...H, fontSize: isMobile ? 26 : 34, whiteSpace: "nowrap" }}>PROSPECT <span style={{ color: GOLD }}>SIM</span></h1>
                    <span style={{ ...label, fontSize: 10 }}>ROAD TO THE {SIM_YEAR} DRAFT</span>
                  </div>
                )}
                {game && <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>{tools}</div>}
                {main}
              </>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 12 }}>
                <MobileBar game={game} board={data?.board} unread={unread} onOpen={openRail} />
                {!draftMode && game.step !== "results" && <div style={{ position: "sticky", top: `calc(${navH}px + ${GAME_BAR}px)`, zIndex: 45, margin: "-12px -10px 0", padding: "6px 10px 6px", background: "rgba(7,13,24,.94)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}><Calendar game={game} compact /></div>}
                {!draftMode && <Hud game={game} school={school} board={data?.board} />}
                {draftMode ? (
                  <div style={{ height: `calc(100dvh - ${navH + GAME_BAR + 16}px - var(--wd-anchor, 0px))`, minHeight: 460, display: "flex", flexDirection: "column", margin: "-6px -4px 0" }}>{draftEl}</div>
                ) : (
                  <div ref={topRef} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 12, minWidth: 0, scrollMarginTop: navH + GAME_BAR + 50 }}>
                    {content}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {isMobile && game && sheet && (
          <RailSheet game={game} tab={tab} setTab={setTab} onClose={() => setSheet(false)} onOpenMock={openMock} school={school} board={data?.board}
            onReadAll={() => setGame((g) => markRead(g))}
            onAnswer={(key, ci) => setGame((g) => answerMessage(g, key, ci).game)} />
        )}
        {mockOpen && <MockViewer mock={mockOpen} data={data} onClose={() => setMockOpen(null)} />}
        {roomEl}
      </div>
    </MobileCtx.Provider>
  );
}
