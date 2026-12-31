// src/components/draftSim/SimBroadcast.jsx
//
// Draft Sim's live screen, dressed as a draft broadcast: the top bar
// (LIVE, round/pick, speed controls), the stage (team on the clock → "the
// pick is in" → the pick card), the user's war room when they're up (best
// available + trade offers), the board / best available / my picks tabs,
// and the analyst feed (SimFeed.jsx).
// The console under the stage: Draft, Draft Board, War Room (the front
// office's picks, each in his own words, and the team's needs), My Picks, Roster (the
// user's team first) and Trades.
// One anchored screen on every device (DraftSim.jsx sizes it to the
// window): the stage and everything around it never move — only the
// console's tab content scrolls. Up Next is a slim strip of team
// abbreviations along the stage's bottom. Phones: the controls sit right
// above the console. Desktop: the bar on top, the desk down the right side.
// State comes from useDraftSim.js.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gradeOf, posRankOf } from "./gradeOf";
import { SLOT_TITLE, POS_WORD, needPhrase, starLine, agreeLine, frontOfficeLine } from "../../utils/draftSim/warRoomLines";
import { openNeeds, currentPick, available, pickName, pickByKey, pickStance, pickInterest, counterOffer, subsOf, SIM_POSITIONS, SPECIALISTS, tradeablePicks, evaluateProposal, warRoomFor, sideOf, rngNext, needName, needGroup, needWord, NEED_LABELS } from "../../utils/draftSim/engine";
import { davinSuggestion, otherSchools } from "../../utils/draftSim/analysts";
import { SUB_TABS } from "../../utils/subPositions";
import { useVideoLog } from "../../utils/draftSim/videoLog";
import { useSchools } from "../DraftArchiveList";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../../utils/coachHistory";
import { textOn, readableOn, isReadable } from "../../utils/teamColors";
import SimFeed, { Avatar } from "./SimFeed";
import { SPEEDS } from "./useDraftSim";
import { PlayerName } from "./FitName";
import { ProspectCardProvider, PlayerLink } from "./ProspectCard";
import { fetchEspnRoster, fetchDepthOrder, groupRoster } from "../../utils/nflRoster";
import TeamStatsPanel from "./TeamStatsPanel";
import { loadHeadshot, useHeadshot } from "./simHeadshots";
import { startSimPickCard } from "../FirstPickGraphic";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { simSlotsDoc } from "../../utils/draftSim/insights";
import { SIM_YEARS } from "../../utils/draftSim/years";
import { optimizedImageUrl } from "../../utils/imgOptimize";


// The Desk's ad (SimFeed deskAd): one per pick of ONE user team — the first
// they're running — so a multi-team draft isn't an ad every few picks
// (user, 2026-12-15). onClock: that team's pick while it's on the clock;
// done: its picks already made.
function deskAdOf(s) {
  const team = s.sim.userTeams[0];
  if (!team) return null;
  const cp = currentPick(s.sim);
  const done = s.sim.picks.slice(0, s.sim.idx).filter((p) => p.owner === team && !p.future).map((p) => p.overall);
  // Not tied to the phase: from on the clock through the pick's reveal, the
  // ad must stay put (dropping out for a beat would reload it).
  return { onClock: cp && !cp.future && cp.owner === team ? cp.overall : null, done };
}
// The Desk's props. Hoops: only We-Draft.com posts there, with no ads and no
// football pick graphics.
const deskProps = (s, data) => (data.hoops
  ? { lineup: false }
  : { cardPick: { teams: s.sim.userTeams, year: data.year }, deskAd: deskAdOf(s) });
const BLUE = "#0055a5";
const GOLD_HEX = "#f6a21d";
// The accent: gold, or a sister site's own (We-Draft Hoops' orange).
const GOLD = "var(--wd-sim-accent, #f6a21d)";
const PANEL = { background: "#0e1626", border: "1px solid #1f2b42", borderRadius: 16, overflow: "hidden" };
const BODY = "Arial, sans-serif";

// Motion: a beat lands in place rather than swapping the stage out —
// labels and numbers flip over where they sit, the pick card turns over,
// one soft light sweep crosses the stage per beat. Nothing flashes.
export const SIM_CSS = `
  [data-sim-fs]:fullscreen { background: #070d18; overflow: hidden; }
  [data-sim-fs]:fullscreen [data-sim-col] { max-width: none !important; padding: 0 !important; margin: 0 !important; }
  /* A finished run's results stay fullscreen and scroll there, laid out like the page (pages/DraftSim.jsx FinalResults). */
  [data-sim-fs]:fullscreen .wd-sim-final { height: calc(100vh / var(--pz, 1)); overflow-y: auto; box-sizing: border-box; }
  [data-sim-fs]:fullscreen .wd-sim-final [data-sim-col] { max-width: 1200px !important; margin: 0 auto !important; padding: 16px 20px 40px !important; }
  .wd-fit-school { display: none; }
  @container (min-width: 300px) { .wd-fit-school { display: block; } }
  @keyframes wdSimFlip { from { opacity: 0; transform: perspective(600px) rotateX(-70deg); } to { opacity: 1; transform: none; } }
  @keyframes wdSimCardFlip { from { opacity: 0; transform: perspective(900px) rotateY(-75deg) scale(.97); } to { opacity: 1; transform: none; } }
  @keyframes wdSimSweep { from { transform: translateX(-120%) skewX(-18deg); } to { transform: translateX(380%) skewX(-18deg); } }
  @keyframes wdSimEnvelope { 0%,100% { transform: scale(1); } 50% { transform: scale(1.08); } }
  @keyframes wdSimGlow { 0%,100% { box-shadow: 0 0 0 0 rgba(255,255,255,0); } 50% { box-shadow: 0 0 0 5px rgba(255,255,255,0.16); } }
  .wd-sim-flip { animation: wdSimFlip .55s cubic-bezier(.2,.8,.2,1) both; transform-origin: 50% 0; }
  .wd-sim-cardflip { animation: wdSimCardFlip .7s cubic-bezier(.2,.8,.2,1) both; }
  .wd-sim-sweep { position: absolute; top: 0; bottom: 0; left: 0; width: 30%; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.14), transparent); animation: wdSimSweep 1.2s ease-out both; pointer-events: none; }
  .wd-sim-envelope { animation: wdSimEnvelope 1.2s ease-in-out infinite; }
  .wd-sim-cardglow { animation: wdSimGlow 1.2s ease-in-out infinite; }
  /* Desktop stage card: it grows with the stage (full screen), and once it's
     wide its face goes side by side — the headline on the left, the team's
     picks / needs on the right — instead of a tall stack with empty room
     beside it (user, 2026-12-15). */
  .wd-stage-card { container-type: inline-size; }
  /* Stage transitions (user, 2026-12-15).
     Trade: the team moving up slams in from the left to the seam, holds,
     then its half sweeps across the whole stage, and that dissolves into
     "the pick is in" (a still copy of it fading on top). */
  @keyframes wdTradeIn { from { clip-path: polygon(0 0, 0 0, -8% 100%, 0 100%); } to { clip-path: polygon(0 0, 54% 0, 46% 100%, 0 100%); } }
  @keyframes wdTradeGrow { from { clip-path: polygon(0 0, 54% 0, 46% 100%, 0 100%); } to { clip-path: polygon(0 0, 162% 0, 154% 100%, 0 100%); } }
  @keyframes wdSimFadeOut { from { opacity: 1; } to { opacity: 0; } }
  .wd-stage-fade { animation: wdSimFadeOut .45s ease both; }
  /* The next team: the old logo / wordmark fade out in place as the new
     ones fade in — no blink to an empty stage between them. */
  .wd-sim-xin { animation: wdSimFade .55s ease both; }
  .wd-sim-xout { animation: wdSimFadeOut .45s ease both; }
  /* The leaving copy is a still frame: nothing inside it replays. */
  .wd-sim-still * { animation: none !important; transition: none !important; }
  .wd-face-row { display: flex; flex-direction: column; align-items: flex-start; }
  @container (min-width: 600px) {
    .wd-face-row { flex-direction: row; align-items: center; justify-content: space-between; gap: 28px; }
    .wd-face-row > .wd-face-side { align-items: flex-end; text-align: right; }
    .wd-face-row > .wd-face-side > * { justify-content: flex-end; }
  }
  @keyframes wdSimPulse { 0%,100% { opacity: 1; } 50% { opacity: .45; } }
  @keyframes wdSimClock { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  @keyframes wdSimFade { from { opacity: 0; } to { opacity: 1; } }
  .wd-sim-live-dot { width: 9px; height: 9px; border-radius: 50%; background: #ff3b3b; animation: wdSimPulse 3s ease-in-out infinite; display: inline-block; flex-shrink: 0; }
  .wd-sim-post { animation: wdSimFade .8s ease both; }
  .wd-sim-in { animation: wdSimFade .9s ease both; }
  @keyframes wdSimPop { from { opacity: 0; transform: translateY(8px) scale(.97); } to { opacity: 1; transform: none; } }
  .wd-sim-pop { animation: wdSimPop .5s cubic-bezier(.2,.8,.2,1) both; }
  @keyframes wdSimLeave { from { opacity: 1; transform: none; } to { opacity: 0; transform: translateY(-12px) scale(.98); } }
  .wd-sim-leave { animation: wdSimLeave .5s cubic-bezier(.4,0,.2,1) both; pointer-events: none; }
  .wd-sim-back { animation: wdSimFade .45s ease both; }
  @keyframes wdSimConfetti { 0% { transform: translateY(-20px) rotate(0); opacity: 1; } 100% { transform: translateY(520px) rotate(540deg); opacity: 0; } }
  .wd-sim-confetti { position: absolute; top: -12px; animation: wdSimConfetti 2.6s ease-in infinite; }
  @media (prefers-reduced-motion: reduce) { .wd-sim-confetti { display: none; } }
  .wd-sim-row:hover { background: #16213a !important; }
  .wd-sim-draft:hover { filter: brightness(1.1); }
  .wd-sim-pickteam:hover { opacity: 1 !important; }
  .wd-sim-nofooter footer { display: none; }
  /* A prospect's name opens his card (ProspectCard.jsx) — on phones too,
     since it stays in the sim. A name that would leave for his page (a past
     class's pick) isn't a link on phones (too easy to hit mid-draft). */
  .wd-sim-pname:hover, .wd-sim-pname:focus-visible { text-decoration: underline !important; text-decoration-color: rgba(255,255,255,0.4) !important; text-underline-offset: 3px; }
  @media (max-width: 767px) { a.wd-sim-plink { pointer-events: none; cursor: default; } }
  html.wd-sim-lock, html.wd-sim-lock body { overflow: hidden; overscroll-behavior: none; }  html.wd-sim-navhide .wd-navbar-wrap { transform: translateY(-100%); transition: transform .25s ease !important; }
  html.wd-sim-navhide.wd-sim-navopen .wd-navbar-wrap { transform: none; }
  html.wd-sim-dark, html.wd-sim-dark body { background: #070d18; }
  html.wd-sim-dark footer { margin-top: 0; padding-top: 40px; }
  html.wd-sim-dark footer .text-gray-500 { color: #8b9bb4; }
  html.wd-sim-dark footer .text-gray-400 { color: #6f7f99; }
  .wd-sim-bar-row::-webkit-scrollbar { display: none; }
  .wd-sim-scroll { scrollbar-width: thin; scrollbar-color: var(--wd-sim-accent, #f6a21d) #0b1322; }
  .wd-sim-scroll::-webkit-scrollbar { width: 10px; height: 10px; }
  .wd-sim-scroll::-webkit-scrollbar-track { background: #0b1322; }
  .wd-sim-scroll::-webkit-scrollbar-thumb { background: linear-gradient(var(--wd-sim-accent, #f6a21d), #0055a5); border-radius: 999px; border: 2px solid #0b1322; }
  .wd-sim-scroll::-webkit-scrollbar-thumb:hover { background: var(--wd-sim-accent, #f6a21d); }
  @media (prefers-reduced-motion: reduce) {
    .wd-sim-live-dot, .wd-sim-post, .wd-sim-in, .wd-sim-flip, .wd-sim-cardflip, .wd-sim-envelope, .wd-sim-cardglow { animation: none !important; }
    .wd-sim-sweep { display: none; }
  }
`;

const brandOf = (data, team) => data.branding[team] || {};
// The league being drafted for. A sim for another one (We-Draft Hoops —
// hoops/lib/simData.js) brings its own: { name, teams }.
const NFL = { name: "NFL", teams: NFL_TEAM_ABBRS };
const leagueOf = (data) => data.league || NFL;

// Prospects' school logos for dark panels and team colors — LogoBlack,
// else LogoDark, else Logo1, already resolved when the sim loads (data.js).
const logoOf = (p) => p.logoDark || p.logo;
const colors = (b) => ({ c1: b.Color1 || BLUE, c2: b.Color2 || GOLD_HEX });

function TeamLogo({ brand, team, size, dark = true }) {
  const src = dark ? brand.LogoDark || brand.Logo1 : brand.Logo1 || brand.LogoDark;
  return src
    ? <img src={src} alt={team} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />
    : <span style={{ width: size, height: size, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 900, color: "#fff", fontSize: typeof size === "number" ? size * 0.3 : 11, flexShrink: 0 }}>{team}</span>;
}

// "Leave the draft?" before Settings — fixed over the page (and over the
// sim when it's fullscreen, since it renders inside it).
function LeaveSimConfirm({ onStay, onLeave }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onStay(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStay]);
  return (
    <div role="presentation" onClick={onStay} style={{ position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 10000, background: "rgba(3,8,18,0.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="wd-leave-sim-title" onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 380, background: "#0e1626", border: "1px solid #24324d", borderRadius: 16, padding: "22px 22px 18px", boxShadow: "0 18px 50px rgba(0,0,0,0.55)", color: "#fff", textAlign: "center", whiteSpace: "normal" }}>
        <div id="wd-leave-sim-title" style={{ fontSize: 18, fontWeight: 900, letterSpacing: "0.02em" }}>Leave this draft?</div>
        <p style={{ margin: "10px 0 18px", color: "#c9d4e5", fontFamily: "Arial, sans-serif", fontSize: 14, lineHeight: 1.5 }}>
          Going to Settings leaves the draft. Your sim will reset and its picks won&apos;t be saved.
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          <button onClick={onStay} autoFocus style={{ ...barBtn, padding: "10px 18px", fontSize: 13 }}>Keep drafting</button>
          <button onClick={onLeave} style={{ ...barBtn, padding: "10px 18px", fontSize: 13, background: "#c8102e" }}>Leave &amp; reset</button>
        </div>
      </div>
    </div>
  );
}

// ── Top bar ──
const BROADCAST_SKIPPABLE = ["clock", "trade", "pickIn", "reveal"];
function BroadcastBar({ s, data, isMobile, onSettings }) {
  const live = s.phase !== "done";
  // Mobile, once the draft's on: just the current speed with an arrow that
  // opens the others (the full row on the starting screen).
  const [speedsOpen, setSpeedsOpen] = useState(false);
  const collapsed = isMobile && s.phase !== "intro" && !speedsOpen;
  const speeds = collapsed ? [[s.speed, SPEEDS[s.speed]]] : Object.entries(SPEEDS);
  const chooseSpeed = (k) => {
    if (collapsed) { setSpeedsOpen(true); return; }
    s.setSpeed(k);
    setSpeedsOpen(false);
  };
  // Mock Draft mode, the user on the clock: the CPU makes this pick, or
  // the rest of the round.
  // Undo steps back one of their picks, as far as the first.
  const mockSims = s.quick && (
    <>
      {s.phase === "user" && (
        <>
          <button onClick={s.simPick} style={{ ...barBtn, background: GOLD, color: "#fff" }} title="The CPU makes this pick">Sim Pick ⏭</button>
          <button onClick={s.simRound} style={barBtn} title="The CPU makes every pick left this round">Sim Round ⏩</button>
        </>
      )}
      {s.phase !== "intro" && <button onClick={s.undo} disabled={!s.canUndo} style={{ ...barBtn, opacity: s.canUndo ? 1 : 0.4, cursor: s.canUndo ? "pointer" : "default" }} title="Take back your last pick">↶ Undo</button>}
    </>
  );
  // Pause shows when there's a wait to hold — and Resume whenever paused,
  // even once the beat it froze has passed.
  const canSkip = s.phase === "reveal" || (s.speed !== "instant" && !s.skipToUser && BROADCAST_SKIPPABLE.includes(s.phase));
  // Skip To ▼ opens its options in place, like the speeds: the next pick,
  // the user's next pick, the end of the draft. All three are always there
  // (dimmed when they don't apply right now). On the user's own clock the
  // CPU makes their pick: Next Pick shows it, My Next Pick sims on to the
  // one after.
  // It stays open until the user closes it. End asks first: it turns into
  // "Are You Sure?", and anything else (or closing) takes that back.
  const [skipOpen, setSkipOpen] = useState(false);
  const [endSure, setEndSure] = useState(false);
  const canEnd = !s.skipToUser;
  // s.skipTo: a page's own Skip To options ([label, on, fn, title]) — the
  // Prospect Sim's (next moment, his range).
  const skips = s.skipTo ? s.skipTo.map(([label, on, fn, title]) => [label, on, () => { setEndSure(false); fn(); }, title]) : [
    s.phase === "user"
      ? ["Next Pick", true, () => { setEndSure(false); s.simPick(); }, "The CPU makes your pick"]
      : ["Next Pick", canSkip, () => { setEndSure(false); s.skip(); }, "Make the pick now"],
    s.phase === "user"
      ? ["My Next Pick", s.userPicksAfter, () => { setEndSure(false); s.simToMyPick(); }, s.userPicksAfter ? "The CPU makes this pick, then sims to your next one" : "This is your last pick"]
      : ["My Next Pick", s.userPicksLeft && s.phase !== "simming", () => { setEndSure(false); s.simToMyPick(); }, s.userPicksLeft ? "Sim every pick up to your next one" : "You have no picks left"],
    endSure && canEnd
      ? ["Are You Sure?", true, () => { setEndSure(false); s.simToEnd(); }, "Click again to sim the rest of the draft", { background: "#c8102e" }]
      : ["End", canEnd, () => setEndSure(true), s.userPicksLeft ? "Sim the rest of the draft — the CPU makes your picks too" : "Sim the rest of the draft"],
  ];
  const skipPill = { border: "none", borderRadius: 999, padding: "5px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 900, whiteSpace: "nowrap", background: "transparent", color: "#fff" };
  const skipMenu = !["intro", "done"].includes(s.phase) && (
    <div role="group" aria-label="Skip" style={{ display: "inline-flex", alignItems: "center", flexShrink: 0, background: "#121c2f", borderRadius: 999, padding: 3 }}>
      <button onClick={() => { setSkipOpen(!skipOpen); setEndSure(false); }} aria-expanded={skipOpen} style={{ ...skipPill, background: GOLD, color: "#fff" }}>
        Skip To<span aria-hidden="true" style={{ marginLeft: 5, fontSize: 9 }}>{skipOpen ? "◀" : "▼"}</span>
      </button>
      {skipOpen && skips.map(([label, on, fn, title, look]) => (
        <button key={label} onClick={fn} disabled={!on} title={title} style={{ ...skipPill, ...look, ...(on ? null : { opacity: 0.35, cursor: "default" }) }}>{label}</button>
      ))}
    </div>
  );
  // Settings leaves the draft and starts it over — ask first, with the
  // draft paused behind the question (Cancel picks it back up).
  const [leaving, setLeaving] = useState(null); // null, or { wasPaused }
  const askSettings = () => { setLeaving({ wasPaused: !!s.paused }); if (!s.paused) s.setPaused(true); };
  const stay = () => { if (leaving && !leaving.wasPaused) s.setPaused(false); setLeaving(null); };
  const leaveConfirm = leaving && <LeaveSimConfirm onStay={stay} onLeave={() => { setLeaving(null); onSettings(); }} />;
  // Mock Draft mode has no speeds — CPU picks are instant.
  const controls = live && (
    <>
      {!s.quick && <div role="group" aria-label="Speed" style={{ display: "inline-flex", alignItems: "center", flexShrink: 0, background: "#121c2f", borderRadius: 999, padding: 3 }}>
        {speeds.map(([k, v]) => (
          <button key={k} onClick={() => chooseSpeed(k)} aria-pressed={s.speed === k} aria-expanded={isMobile && s.phase !== "intro" ? !collapsed : undefined} style={{
            border: "none", borderRadius: 999, padding: isMobile ? "5px 9px" : "5px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 900, whiteSpace: "nowrap",
            background: s.speed === k ? "#fff" : "transparent", color: s.speed === k ? "#0b1220" : "#9fb0c8",
          }}>{v.label}{collapsed && <span aria-hidden="true" style={{ marginLeft: 5, fontSize: 9 }}>▼</span>}</button>
        ))}
        {isMobile && s.phase !== "intro" && !collapsed && (
          <button onClick={() => setSpeedsOpen(false)} aria-label="Close speeds" style={{ border: "none", background: "transparent", color: "#9fb0c8", padding: "5px 8px", cursor: "pointer", fontSize: 9, fontFamily: "inherit" }}>◀</button>
        )}
      </div>}
      {(canSkip || s.paused) && <button onClick={() => s.setPaused(!s.paused)} style={barBtn}>{s.paused ? "▶ Resume" : "❚❚ Pause"}</button>}
      {skipMenu}
      {mockSims}
      {onSettings && <button onClick={askSettings} style={barBtn}>Settings</button>}{leaveConfirm}
    </>
  );
  // Mobile: just the controls, one row right above the console's tabs (the
  // stage says who's up) — a fixed height that never wraps; the buttons
  // scroll sideways if they run long.
  if (isMobile) {
    if (!controls) return null;
    return (
      // Scrolls sideways only — overflow-x alone would let it scroll up and
      // down too, by the pixel or two the buttons stand taller.
      <div className="wd-sim-bar-row" style={{
        display: "flex", alignItems: "center", gap: 6, height: 42, flexShrink: 0, boxSizing: "border-box", padding: "0 8px", whiteSpace: "nowrap", minWidth: 0,
        overflowX: "auto", overflowY: "hidden", overscrollBehaviorX: "contain", scrollbarWidth: "none",
        background: "#070d18", borderRadius: 12, border: "1px solid #1f2b42", margin: "6px 0",
      }}>{controls}</div>
    );
  }
  return (
    <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 14, flexWrap: "wrap", padding: isMobile ? "10px 12px" : "10px 16px", background: "#070d18", borderRadius: 14, border: "1px solid #1f2b42", marginBottom: 12 }}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "#c8102e", color: "#fff", borderRadius: 6, padding: "3px 9px", fontWeight: 900, fontSize: 11, letterSpacing: "0.14em" }}>
        <span className="wd-sim-live-dot" style={{ background: "#fff" }} /> LIVE
      </span>
      <span style={{ color: "#fff", fontWeight: 900, fontSize: isMobile ? 13 : 15, letterSpacing: "0.08em" }}>{s.barTitle || `${data.year} ${data.dynasty ? "DYNASTY DRAFT" : `${leagueOf(data).name} DRAFT SIM`}`}</span>
      {/* No round · pick · number here — the stage shows it, and the
          controls (with "Are You Sure?" on Skip To) need the room. */}
      <span style={{ flex: 1 }} />
      {live && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {!s.quick && (
            <div role="group" aria-label="Speed" style={{ display: "inline-flex", background: "#121c2f", borderRadius: 999, padding: 3 }}>
              {Object.entries(SPEEDS).map(([k, v]) => (
                <button key={k} onClick={() => s.setSpeed(k)} aria-pressed={s.speed === k} style={{
                  border: "none", borderRadius: 999, padding: isMobile ? "5px 9px" : "5px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 900,
                  background: s.speed === k ? "#fff" : "transparent", color: s.speed === k ? "#0b1220" : "#9fb0c8",
                }}>{v.label}</button>
              ))}
            </div>
          )}
          {(canSkip || s.paused) && <button onClick={() => s.setPaused(!s.paused)} style={barBtn}>{s.paused ? "▶ Resume" : "❚❚ Pause"}</button>}
          {skipMenu}
          {mockSims}
          {onSettings && <button onClick={askSettings} style={barBtn}>Settings</button>}{leaveConfirm}
          <FullscreenButton />
        </div>
      )}
      {!live && <FullscreenButton />}
    </div>
  );
}

// Desktop: the sim's frame (DraftSim.jsx DesktopFill, data-sim-frame) to
// the whole screen and back — only where the browser allows it.
const SIM_FRAME = "[data-sim-frame]";
// What goes fullscreen: the page's wrapper around the run (pages/DraftSim.jsx
// data-sim-fs), which stays put from one run to the next — so a double's
// screen in between and its second draft stay fullscreen — else the frame.
const SIM_FS = "[data-sim-fs]";
export function FullscreenButton() {
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  if (!document.fullscreenEnabled) return null;
  const toggle = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else (document.querySelector(SIM_FS) || document.querySelector(SIM_FRAME) || document.documentElement).requestFullscreen?.().catch(() => {});
  };
  // Just the icon, beside Settings: arrows out to go fullscreen, in to leave.
  return (
    <button onClick={toggle} title={on ? "Exit fullscreen (Esc)" : "Fullscreen"} aria-label={on ? "Exit fullscreen" : "Fullscreen"} aria-pressed={on}
      style={{ ...barBtn, padding: "6px 8px", lineHeight: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {on
          ? <path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" />
          : <path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6" />}
      </svg>
    </button>
  );
}
const barBtn = { border: "none", borderRadius: 999, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 900, letterSpacing: "0.04em", background: "#1a2438", color: "#fff", whiteSpace: "nowrap", flexShrink: 0 };

// ── Stage ──
// One persistent frame for every stage state. Its colors cross-fade from
// team to team and only the content inside fades in — swapping whole cards
// let the dark page blink through between them.
const STAGE_FADE = "background-color .7s ease, color .7s ease";
const SECOND_COLOR_MASK = "linear-gradient(115deg, transparent 48%, #000 135%)";

const teamLook = (brand) => {
  const { c1, c2 } = colors(brand);
  return { c1, c2, ink: textOn(c1, c2), wordmark: brand.WordmarkDark || brand.Wordmark || null };
};
const NEUTRAL_LOOK = { c1: "#0d2f5c", c2: BLUE, ink: "#fff", wordmark: null };
const SIMMING_LOOK = { c1: "#0b1630", c2: "#12305c", ink: "#fff", wordmark: null };
const TRADE_LOOK = { c1: "#5a0b17", c2: "#c8102e", ink: "#fff", wordmark: null };

// One fixed height for every phase (clock, pick is in, the pick card,
// trades…), so the stage never resizes and nothing below it jumps.
const STAGE_HEIGHT = (isMobile) => (isMobile ? 290 : 260);
// Up Next's strip along the stage's bottom (UpNextStrip).
const STRIP_HEIGHT = (isMobile) => (isMobile ? 26 : 32);

// strip: a row under the footer, the stage that much taller.
// reserveStrip: no strip, but keep its height (the trade uses the room).
// The value that was just replaced, for `ms` after it changes (null
// otherwise) — so the old logo / wordmark can fade out under the new one.
function useDeparting(value, ms = 500) {
  const last = useRef(value);
  const [gone, setGone] = useState(null);
  useLayoutEffect(() => {
    if (last.current !== value) { setGone({ v: last.current, id: Date.now() }); last.current = value; }
  }, [value]);
  useEffect(() => {
    if (!gone) return undefined;
    const t = setTimeout(() => setGone(null), ms);
    return () => clearTimeout(t);
  }, [gone, ms]);
  return gone ? gone.v : null;
}

// The frame's background: the first color (on the frame itself), the
// second sweeping in from the right, the stripes, the wordmark.
function StageBackdrop({ look, instant = false }) {
  const oldMark = useDeparting(instant ? null : look.wordmark);
  return (
    <>
      {/* The team's second color sweeping in from the right. */}
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, backgroundColor: look.c2, WebkitMaskImage: SECOND_COLOR_MASK, maskImage: SECOND_COLOR_MASK, transition: instant ? "none" : STAGE_FADE, pointerEvents: "none" }} />
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(115deg, rgba(255,255,255,0.035) 0 2px, transparent 2px 22px)", pointerEvents: "none" }} />
      {/* The wordmark, right side and vertically centered. The opacity sits
          on the wrapper — the image's fade-in animation ends at opacity 1 and
          would override it. */}
      {(look.wordmark || oldMark) && (
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, opacity: 0.25, pointerEvents: "none" }}>
          {[oldMark && oldMark !== look.wordmark ? [oldMark, "wd-sim-xout"] : null, look.wordmark ? [look.wordmark, "wd-sim-xin"] : null].filter(Boolean).map(([src, cls]) => (
            <img key={`${cls}-${src}`} className={cls} src={src} alt="" style={{
              position: "absolute", right: "-4%", top: "50%", transform: "translateY(-50%)", height: "140%", maxWidth: "72%",
              objectFit: "contain", objectPosition: "right center",
            }} />
          ))}
        </div>
      )}
    </>
  );
}

// leaving: the stage that's going, drawn as a still copy over the new one
// and faded away — { kind: "fade", look, content, full }.
// instant: the new colors land at once (the copy hides the change), not
// cross-faded.
function StageFrame({ look, isMobile, footer, strip, reserveStrip = false, beat, instant = false, leaving = null, children }) {
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 16, height: STAGE_HEIGHT(isMobile) + (strip || reserveStrip ? STRIP_HEIGHT(isMobile) : 0), flexShrink: 0, display: "flex", flexDirection: "column", backgroundColor: look.c1, color: look.ink, transition: instant ? "none" : STAGE_FADE }}>
      <StageBackdrop look={look} instant={instant} />
      {/* One light sweep across the stage per beat. */}
      {beat && <div key={beat} aria-hidden="true" className="wd-sim-sweep" />}
      <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", alignItems: "center" }}>{children}</div>
      {footer}
      {strip}
      {leaving && (
        <>
          <div key={`l-${leaving.id}`} aria-hidden="true" className={`wd-sim-still wd-stage-${leaving.kind}`} style={{ position: "absolute", inset: 0, zIndex: 5, display: "flex", flexDirection: "column", backgroundColor: leaving.look.c1, color: leaving.look.ink, pointerEvents: "none" }}>
            <StageBackdrop look={leaving.look} instant />
            <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", alignItems: "center" }}>{leaving.content}</div>
            {/* The old clock bar and Up Next band (their room, not their text). */}
            {!leaving.full && <div style={{ position: "relative", height: 6, background: "rgba(0,0,0,0.28)" }} />}
            {!leaving.full && strip && <div style={{ position: "relative", height: STRIP_HEIGHT(isMobile), background: "rgba(0,0,0,0.38)" }} />}
          </div>
        </>
      )}
    </div>
  );
}

// The pick-is-in icon: an envelope with the card inside.
const PickInIcon = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
    <rect x="3" y="6" width="18" height="13" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M3.5 7l8.5 6 8.5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
  </svg>
);

const tag = (isMobile) => ({ display: "inline-block", background: "rgba(0,0,0,0.3)", color: "#fff", borderRadius: 6, padding: "3px 10px", fontWeight: 900, fontSize: isMobile ? 11 : 13, letterSpacing: "0.2em" });
const bigName = (isMobile) => ({ fontSize: isMobile ? 28 : 52, fontWeight: 900, lineHeight: 1, textTransform: "uppercase", margin: "8px 0 6px", overflowWrap: "anywhere" });
const pad = (isMobile) => ({ display: "flex", alignItems: "center", gap: isMobile ? 14 : 26, padding: isMobile ? "18px 16px" : "26px 30px", width: "100%", boxSizing: "border-box" });

// The clock, filling left to right in the team's own accent color. Always
// there under the pick stage (empty on the user's clock and the pick card)
// so the stage's content area never changes height.
function ClockBar({ s, pick, look, running }) {
  return (
    <div style={{ position: "relative", height: 6, background: "rgba(0,0,0,0.28)" }}>
      {running && (
        <div key={`bar-${pick.overall}-${pick.owner}-${s.speed}`} style={{
          height: "100%", background: look.ink, opacity: 0.85, transformOrigin: "left", transition: "background-color 1.2s ease",
          ...(s.phase === "pickIn" ? {} : { animation: `wdSimClock ${s.timing.clock}ms linear forwards`, animationPlayState: s.paused ? "paused" : "running" }),
        }} />
      )}
    </div>
  );
}

// One line of text shrunk only as far as it takes to fit its box.
function ShrinkText({ text, max, min, style }) {
  const ref = useRef(null);
  const [size, setSize] = useState(max);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      el.style.fontSize = `${max}px`;
      const ratio = el.clientWidth / Math.max(1, el.scrollWidth);
      const next = ratio < 1 ? Math.max(min, Math.floor(max * ratio)) : max;
      el.style.fontSize = `${next}px`;
      setSize(next);
    };
    fit();
    if (typeof ResizeObserver === "undefined") return undefined;
    // Re-fit a frame later, not inside the observer's callback — resizing
    // the text there re-triggers it ("ResizeObserver loop completed").
    let frame = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); });
    ro.observe(el.parentElement || el);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); };
  }, [text, max, min]);
  return <div ref={ref} style={{ ...style, fontSize: size, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{text}</div>;
}

// ── The pick stage: one persistent layout from "on the clock" through "the
// pick is in" to the pick itself, and on to the next team. A beat only
// changes what changed — the logo holds its size and spot (the next
// team's fades in where the last one was), the label, name and numbers
// flip over in place, and the card on the right turns over to show the
// pick. ──
const LOGO_SIZE = (isMobile) => (isMobile ? 76 : 156);

// fill: fit the logo to its box (width and height 100%) instead of a
// square — a wide logo (the Jets') runs wide and a round one tall
// (full screen, user 2026-12-15). On a team change the old logo fades out
// where it stood as the new one fades in.
// Logo files are square with transparent padding, so a wide logo (the
// Jets') is a thin strip in a big square and "contain" leaves it small.
// The painted area is measured once per file (alpha bounding box) and the
// fill view sizes that area, not the square, to the box. A file that can't
// be read (no CORS) falls back to the plain square.
const LOGO_TRIM = new Map();
const LOGO_TRIM_WAIT = new Set();
function measureLogo(src) {
  if (LOGO_TRIM.has(src)) return;
  LOGO_TRIM.set(src, null);
  const done = () => LOGO_TRIM_WAIT.forEach((f) => f());
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const W = img.naturalWidth, H = img.naturalHeight;
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, W, H).data;
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (d[(y * W + x) * 4 + 3] > 16) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 >= x0 && y1 >= y0) LOGO_TRIM.set(src, { W, H, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    } catch { /* tainted canvas: keep the square */ }
    done();
  };
  img.onerror = done;
  // The small copy (proportions are all that's measured), at its own URL:
  // the page's copy was loaded without CORS and can't be read.
  const small = optimizedImageUrl(src);
  img.src = `${small}${small.includes("?") ? "&" : "?"}trim=1`;
}
function useLogoTrim(src) {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!src) return undefined;
    const f = () => bump((n) => n + 1);
    LOGO_TRIM_WAIT.add(f);
    measureLogo(src);
    return () => { LOGO_TRIM_WAIT.delete(f); };
  }, [src]);
  return src ? LOGO_TRIM.get(src) || null : null;
}

function FillLogo({ brand, team }) {
  const src = brand.LogoDark || brand.Logo1;
  const t = useLogoTrim(src);
  if (!src || !t) return <TeamLogo brand={brand} team={team} size="100%" />;
  const r = t.w / t.h;
  return (
    <div style={{ position: "relative", width: `min(100cqw, ${r} * 100cqh)`, height: `min(100cqh, 100cqw / ${r})` }}>
      <img src={src} alt={team} style={{ position: "absolute", maxWidth: "none", left: `${(-t.x0 / t.w) * 100}%`, top: `${(-t.y0 / t.h) * 100}%`, width: `${(t.W / t.w) * 100}%`, height: `${(t.H / t.h) * 100}%` }} />
    </div>
  );
}

function StageLogo({ brand, team, isMobile, fill = false }) {
  const size = LOGO_SIZE(isMobile);
  const brands = useRef({});
  brands.current[team] = brand;
  const oldTeam = useDeparting(team);
  const layer = (t, b, cls) => (
    <div key={`${cls}-${t}`} className={cls} style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.35))" }}>
      {fill ? <FillLogo brand={b} team={t} /> : <TeamLogo brand={b} team={t} size={size} />}
    </div>
  );
  return (
    <div style={fill ? { position: "relative", width: "100%", maxWidth: 460, height: "100%", margin: "0 auto", containerType: "size" } : { position: "relative", width: size, height: size, flexShrink: 0 }}>
      {oldTeam && oldTeam !== team && brands.current[oldTeam] && layer(oldTeam, brands.current[oldTeam], "wd-sim-xout")}
      {layer(team, brand, "wd-sim-xin")}
    </div>
  );
}

function StageTag({ mode, isUser, isMobile }) {
  const [k, body] = mode === "pickIn"
    ? ["in", <><PickInIcon size={isMobile ? 15 : 18} /> THE PICK IS IN</>]
    : mode === "reveal"
      ? ["sel", "OFFICIAL PICK"]
      : ["clock", isUser ? "YOU'RE ON THE CLOCK" : "ON THE CLOCK"];
  return (
    <div style={{ height: isMobile ? 24 : 28, display: "flex", alignItems: "center" }}>
      <span key={k} className="wd-sim-flip" style={{ ...tag(isMobile), display: "inline-flex", alignItems: "center", gap: 8, background: mode === "pickIn" ? "rgba(0,0,0,0.5)" : "rgba(0,0,0,0.3)" }}>{body}</span>
    </div>
  );
}

function PickBox({ label, value, isMobile, solid }) {
  return (
    <div style={{
      display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", minWidth: isMobile ? 48 : 66,
      padding: isMobile ? "3px 8px" : "6px 12px", borderRadius: 10, overflow: "hidden",
      background: solid ? "#fff" : "rgba(0,0,0,0.32)", color: solid || "#fff", boxShadow: solid ? "0 6px 18px rgba(0,0,0,0.25)" : "none",
      transition: "color 1.2s ease",
    }}>
      <span style={{ fontSize: isMobile ? 9 : 10, fontWeight: 900, letterSpacing: "0.18em", opacity: solid ? 0.8 : 0.75 }}>{label}</span>
      <span key={String(value)} className="wd-sim-flip" style={{ display: "block", fontSize: isMobile ? 20 : 34, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );
}

// Counts the clock down, frozen while paused; restarts when it remounts.
function useCountdown(ms, paused) {
  const [left, setLeft] = useState(ms);
  const state = useRef({ left: ms, last: 0 });
  useEffect(() => {
    if (paused) return undefined;
    state.current.last = Date.now();
    const t = setInterval(() => {
      const now = Date.now();
      state.current.left = Math.max(0, state.current.left - (now - state.current.last));
      state.current.last = now;
      setLeft(state.current.left);
    }, 100);
    return () => clearInterval(t);
  }, [paused]);
  return left;
}

const cardLabel = { fontSize: 10, fontWeight: 900, letterSpacing: "0.18em", opacity: 0.75 };

// The team's remaining picks this draft, current one first.
function TeamPicks({ s, team, isMobile }) {
  const left = s.sim.picks.slice(s.sim.idx).filter((p) => p.owner === team && !p.future).slice(0, isMobile ? 4 : 6);
  if (!left.length) return null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
      <span style={cardLabel}>PICKS</span>
      {left.map((p, i) => (
        <span key={p.overall} style={{ fontSize: 11, fontWeight: 900, padding: "2px 7px", borderRadius: 999, fontVariantNumeric: "tabular-nums", background: i === 0 ? "#fff" : "rgba(255,255,255,0.12)", color: i === 0 ? "#0b1220" : "#fff" }}>{p.overall}</span>
      ))}
    </div>
  );
}

// Mock Draft mode: the team's top three open needs, for the Your Pick card.
function TopNeeds({ s, team, isMobile }) {
  const needs = openNeeds(s.sim, team).filter((n, i, all) => all.findIndex((x) => needGroup(x.key) === needGroup(n.key)) === i).slice(0, 3);
  if (!needs.length) return null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", margin: isMobile ? "0 0 8px" : "0 0 10px" }}>
      <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.14em", opacity: 0.8 }}>TOP NEEDS</span>
      {needs.map((n) => (
        <span key={n.key} title={n.label} style={{ background: "rgba(0,0,0,0.3)", borderRadius: 6, padding: "2px 8px", fontSize: 12, fontWeight: 900 }}>{needName(n.key)}</span>
      ))}
    </div>
  );
}

function ClockFace({ s, team, isMobile, isUser }) {
  const left = useCountdown(s.timing.clock, s.paused);
  const secs = Math.ceil(left / 1000);
  if (isUser) {
    // Mobile: "YOUR PICK" big across the card.
    if (isMobile) {
      return (
        <>
          <ShrinkText text="YOUR PICK" max={52} min={30} style={{ fontWeight: 900, lineHeight: 1, color: GOLD }} />
          <div style={{ fontSize: 13, fontWeight: 700, fontFamily: BODY, opacity: 0.9, margin: "6px 0 8px" }}>Draft from the board below.</div>
          {s.quick && <TopNeeds s={s} team={team} isMobile />}
          <TeamPicks s={s} team={team} isMobile />
        </>
      );
    }
    return (
      <div className="wd-face-row">
        <div>
          <span style={cardLabel}>ON THE CLOCK</span>
          <div style={{ fontSize: 40, fontWeight: 900, lineHeight: 1, margin: "6px 0 10px", color: GOLD }}>YOUR PICK</div>
          <div style={{ fontSize: 12, fontWeight: 700, fontFamily: BODY, opacity: 0.85, marginBottom: 10 }}>Draft from the board below.</div>
        </div>
        <div className="wd-face-side" style={{ display: "flex", flexDirection: "column" }}>
          {s.quick && <TopNeeds s={s} team={team} />}
          <TeamPicks s={s} team={team} isMobile={isMobile} />
        </div>
      </div>
    );
  }
  return (
    <div className={isMobile ? undefined : "wd-face-row"} style={isMobile ? { display: "flex", flexDirection: "row", alignItems: "center", gap: 16 } : undefined}>
      <div>
        <span style={cardLabel}>{s.paused ? "PAUSED" : "TIME LEFT"}</span>
        <div style={{ fontSize: isMobile ? 44 : 72, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums", margin: isMobile ? "2px 0 0" : "4px 0 10px", color: secs <= 3 && !s.paused ? "#ffd2d2" : "#fff", transition: "color .3s ease" }}>
          0:{String(secs).padStart(2, "0")}
        </div>
      </div>
      <TeamPicks s={s} team={team} isMobile={isMobile} />
    </div>
  );
}

function PickInFace({ pick, isMobile }) {
  // Mobile: the envelope beside the words, sized to the card's short height.
  if (isMobile) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, height: "100%" }}>
        <span className="wd-sim-envelope" style={{ display: "inline-flex" }}><PickInIcon size={52} /></span>
        <div style={{ textAlign: "left" }}>
          <div style={{ fontSize: 24, fontWeight: 900, letterSpacing: "0.1em", lineHeight: 1.05 }}>THE PICK IS IN</div>
          <div style={{ fontSize: 13, fontWeight: 700, fontFamily: BODY, opacity: 0.85, marginTop: 4 }}>No. {pick.overall} · announcing the pick…</div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", gap: isMobile ? 4 : 8, height: "100%" }}>
      <span className="wd-sim-envelope" style={{ display: "inline-flex" }}><PickInIcon size={isMobile ? 32 : 54} /></span>
      <div style={{ fontSize: isMobile ? 15 : 20, fontWeight: 900, letterSpacing: "0.14em" }}>THE PICK IS IN</div>
      <div style={{ fontSize: 12, fontWeight: 700, fontFamily: BODY, opacity: 0.8 }}>No. {pick.overall} · announcing the pick…</div>
    </div>
  );
}

// ── Headshots on the pick card: see ./simHeadshots.
// The pick card's 600×436 headshot, bottom-right and bleeding off the
// card's edges. The name beside it keeps clear of his head
// (HEADSHOT_CLEAR); his chest can sit under the stats.
// Phones: the photo tops out at 60% of the card's width and the text stops at
// 58% (padding is a share of the card), so a wide-framed photo shrinks
// rather than running into the name.
const HEADSHOT_CLEAR = (isMobile) => (isMobile ? "40%" : 170);
// The headshot fades in from the left, so the name can run up to it.
const HEADSHOT_FADE = "linear-gradient(90deg, transparent 0%, #000 26%)";
function CardHeadshot({ url, height = "100%", maxWidth = "none", right = 0 }) {
  return (
    <div aria-hidden="true" style={{ position: "absolute", right, bottom: 0, height, maxWidth, aspectRatio: "600 / 436", pointerEvents: "none", WebkitMaskImage: HEADSHOT_FADE, maskImage: HEADSHOT_FADE }}>
      <img src={url} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", maxWidth: "none", objectFit: "contain", objectPosition: "bottom", filter: "drop-shadow(0 8px 18px rgba(0,0,0,0.45))" }} />
    </div>
  );
}

// The team color that reads on the card's dark glass (primary first).
const CARD_DARK = "#0a0f1c";
const cardAccent = (look) => [look.c1, look.c2].find((c) => c && isReadable(c, CARD_DARK)) || "#ffffff";

// A stat on the pick card: small label over the value, hairline between.
function CardStat({ label, value, sub, subColor, first = false, isMobile }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: first ? "0 12px 0 0" : "0 12px", borderLeft: first ? "none" : "1px solid rgba(255,255,255,0.14)", flexShrink: 0, whiteSpace: "nowrap" }}>
      <span style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.16em", color: "rgba(255,255,255,0.55)", fontFamily: BODY }}>{label}</span>
      <span style={{ fontSize: isMobile ? 15 : 19, fontWeight: 900, lineHeight: 1.1, color: "#fff", fontVariantNumeric: "tabular-nums" }}>{value}</span>
      {sub && <span style={{ fontSize: 10, fontWeight: 800, color: subColor, fontFamily: BODY, lineHeight: 1.2 }}>{sub}</span>}
    </div>
  );
}

// The pick card's face: dark glass, the team's color glowing behind his
// headshot, his name, position and school logo (no school name), then the
// grade and his board and position ranks.
function RevealFace({ event, data, isMobile, look, headshot }) {
  const p = event.prospect;
  const badge = gradeOf(p);
  // The dark-background logo: the card is dark glass.
  const schoolLogo = logoOf(p);
  const accent = cardAccent(look);
  const accentInk = textOn(accent, "#0b1220");
  // Off the board's order only — a pick right on it needs no note.
  const valueText = event.value === 0 ? null : event.value > 0 ? `+${event.value} value` : `${event.value} reach`;
  const valueColor = event.value > 0 ? "#5fd38a" : "#ffb86b";
  const gradeName = p.mine ? "My Grade" : "Comm. Grade";
  const posRank = posRankOf(p);
  // Desktop: on a wide card (full screen) the name grows into the room
  // instead of leaving a gap before the headshot (user, 2026-12-15).
  const nameRef = useRef(null);
  const [nameRoom, setNameRoom] = useState(0);
  useLayoutEffect(() => {
    const el = nameRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const read = () => setNameRoom(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const wide = nameRoom - 176 > 380; // room left of the headshot (HEADSHOT_CLEAR + padding)
  const backdrop = (
    <>
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: `radial-gradient(55% 85% at 80% 75%, ${accent}66, transparent 72%)`, pointerEvents: "none" }} />
      <div aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 4, background: accent }} />
    </>
  );
  const posChip = <span style={{ background: accent, color: accentInk, borderRadius: 4, padding: "2px 7px", fontWeight: 900, fontSize: isMobile ? 11 : 12, letterSpacing: "0.06em", flexShrink: 0, lineHeight: 1.3 }}>{p.Position}</span>;
  const school = schoolLogo && <img src={schoolLogo} alt={p.School || ""} title={p.School || ""} style={{ width: isMobile ? 20 : 24, height: isMobile ? 20 : 24, maxWidth: "none", objectFit: "contain", flexShrink: 0, filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.5))" }} />;
  const first = <ShrinkText text={p.First} max={isMobile ? 13 : 15} min={10} style={{ flexShrink: 0, fontWeight: 900, lineHeight: 1.1, letterSpacing: "0.16em", color: "rgba(255,255,255,0.7)", textTransform: "uppercase" }} />;
  if (isMobile) {
    return (
      <div style={{ position: "relative", display: "flex", alignItems: "center", height: "100%", minWidth: 0 }}>
        {backdrop}
        {headshot ? <CardHeadshot url={headshot} maxWidth="62%" right={-14} />
          : schoolLogo && <img src={schoolLogo} alt="" aria-hidden="true" style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", width: 96, height: 96, objectFit: "contain", opacity: 0.9 }} />}
        <div style={{ position: "relative", flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", paddingLeft: 6, paddingRight: headshot || schoolLogo ? HEADSHOT_CLEAR(true) : 0 }}>
          {/* No "THE CHARGERS SELECT": the stage says CHARGERS right above. */}
          {first}
          <ShrinkText text={p.Last} max={34} min={12} style={{ flexShrink: 0, fontWeight: 900, lineHeight: 1, textTransform: "uppercase", color: "#fff", margin: "1px 0 8px" }} />
          <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
            {posChip}
            {school}
            {badge && <GradeBadge badge={badge} small />}
          </div>
          <span style={{ marginTop: 7, alignSelf: "flex-start", fontSize: 11, fontWeight: 800, fontFamily: BODY, color: "rgba(255,255,255,0.75)", whiteSpace: "nowrap", ...(headshot ? { background: "rgba(10,15,28,0.72)", borderRadius: 999, padding: "2px 8px", marginLeft: -2 } : null) }}>
            Board #{p.rank}{posRank ? ` · ${posRank}` : ""}{valueText && <span style={{ color: valueColor }}> · {valueText}</span>}
          </span>
        </div>
      </div>
    );
  }
  return (
    <>
      {backdrop}
      {headshot ? <CardHeadshot url={headshot} right={-10} />
        : schoolLogo && <img src={schoolLogo} alt="" aria-hidden="true" style={{ position: "absolute", right: 18, top: "50%", transform: "translateY(-50%)", width: 140, height: 140, objectFit: "contain", opacity: 0.9 }} />}
      {/* The name block keeps clear of the headshot's head; the stats row
          below may run over his chest. */}
      <div ref={nameRef} style={{ position: "relative", display: "flex", flexDirection: "column", minWidth: 0, flexShrink: 0, paddingLeft: 6, paddingRight: headshot || schoolLogo ? HEADSHOT_CLEAR(false) : 0 }}>
        {/* No "THE CHARGERS SELECT" here — "CHARGERS SELECTION" beside the card says it. */}
        {first}
        <ShrinkText text={p.Last} max={wide ? 64 : 42} min={14} style={{ flexShrink: 0, fontWeight: 900, lineHeight: 1, textTransform: "uppercase", color: "#fff", margin: "2px 0 10px" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0, flexShrink: 0 }}>
          {posChip}
          {school}
          {badge && <span title={`${gradeName}: ${badge.label}`} style={{ display: "flex" }}><GradeBadge badge={badge} small /></span>}
        </div>
      </div>
      {/* Board and position rank — kept short so they stop before his face. */}
      <div style={{ position: "relative", display: "flex", alignItems: "stretch", marginTop: 14, paddingLeft: 6, minWidth: 0, flexShrink: 0 }}>
        <CardStat label="BOARD" value={`#${p.rank}`} sub={valueText} subColor={valueColor} first />
        {posRank && <CardStat label="POS" value={posRank} />}
      </div>
    </>
  );
}

// A community (or My Board) grade as player pages brand it: the round in
// its color, EARLY / MIDDLE / LATE over a 1st, ROUND under it.
function GradeBadge({ badge, small = false }) {
  const { label, short, bg, border, qualifier, unit, fg = null } = badge;
  const tiny = { fontWeight: 900, color: fg || "rgba(255,255,255,0.85)", textTransform: "uppercase", letterSpacing: "0.06em", lineHeight: 1 };
  if (small) {
    return (
      <span title={label} style={{ display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0, background: bg, border: `2px solid ${border}`, borderRadius: 6, padding: "1px 6px", color: fg || "#fff" }}>
        {qualifier && <span style={{ ...tiny, fontSize: 8 }}>{qualifier}</span>}
        <span style={{ fontSize: 12, fontWeight: 900, lineHeight: 1.2 }}>{short}</span>
        {unit && <span style={{ ...tiny, fontSize: 8 }}>{unit}</span>}
      </span>
    );
  }
  return (
    <span title={label} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1, flexShrink: 0, minWidth: 50, background: bg, border: `3px solid ${border}`, borderRadius: 6, padding: "4px 7px" }}>
      {qualifier && <span style={{ ...tiny, fontSize: 7 }}>{qualifier}</span>}
      <span style={{ fontSize: 20, fontWeight: 900, color: fg || "#fff", lineHeight: 1, letterSpacing: "-0.02em" }}>{short}</span>
      {unit && <span style={{ ...tiny, fontSize: 7, color: fg || "rgba(255,255,255,0.8)" }}>{unit === "RD" ? "ROUND" : unit}</span>}
    </span>
  );
}

// The right-hand card: light glass while the team's on the clock, turning
// over to dark glass for the pick.
function StageCard({ mode, s, data, isMobile, pick, team, look, event }) {
  const reveal = mode === "reveal";
  const headshot = useHeadshot(reveal ? event?.prospect?.id : null);
  const faceKey = mode === "reveal" ? `reveal-${pick.overall}` : mode === "pickIn" ? `in-${pick.overall}` : `clock-${pick.overall}-${s.speed}`;
  let face;
  if (reveal) face = <RevealFace event={event} data={data} isMobile={isMobile} look={look} headshot={headshot} />;
  else if (mode === "pickIn") face = <PickInFace pick={pick} isMobile={isMobile} />;
  else face = <ClockFace s={s} team={team} isMobile={isMobile} isUser={mode === "user"} />;
  return (
    <div className={`wd-stage-card${mode === "pickIn" ? " wd-sim-cardglow" : ""}`} style={{
      // Wide enough on desktop for the pick's name beside his headshot, up
      // to 600px on a wide stage (full screen) — 760 was too wide (user,
      // 2026-12-15). It follows the team block (PickStage), so any spare
      // room ends up on the right, over the wordmark, not in the middle.
      position: "relative", flex: isMobile ? 1 : "0 0 auto", width: isMobile ? "auto" : "min(600px, 52%)", minHeight: 0,
      borderRadius: 14, overflow: "hidden",
      background: reveal ? `linear-gradient(160deg, rgba(10,15,28,0.94) 0%, rgba(10,15,28,0.84) 100%)` : "rgba(0,0,0,0.3)",
      border: `1px solid ${reveal ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.18)"}`,
      boxShadow: reveal ? "0 18px 40px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.08)" : "none",
      backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)",
      color: "#fff",
      transition: "background-color .5s ease, border-color .5s ease, box-shadow .5s ease",
    }}>
      <div key={faceKey} className={reveal ? "wd-sim-cardflip" : "wd-sim-flip"} style={{
        position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "center",
        padding: isMobile ? "10px 14px" : "16px 20px", boxSizing: "border-box",
      }}>
        {face}
      </div>
    </div>
  );
}

function PickStage({ s, data, isMobile, mode, pick, team, look, event, trade }) {
  const brand = brandOf(data, team);
  const isUser = s.sim.userTeams.includes(team);
  const { c1 } = colors(brand);
  // Wide stage (full screen): the team side and the card are the same
  // width, side by side in the middle, and the team side's logo and name
  // grow to fill its half (user, 2026-12-15). The normal view is unchanged.
  const rowRef = useRef(null);
  const [rowW, setRowW] = useState(0);
  useLayoutEffect(() => {
    const el = rowRef.current;
    if (isMobile || !el || typeof ResizeObserver === "undefined") return undefined;
    const read = () => setRowW(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isMobile]);
  const wide = !isMobile && rowW >= 1150;
  const info = (
    <div style={{ minWidth: 0, flex: wide ? "0 1 auto" : 1 }}>
      {/* The pick itself drops the tag ("OFFICIAL PICK"): on desktop the
          name reads "CHARGERS / SELECTION"; on phones the card gets the room. */}
      {/* The user's own clock drops the tag too: the card already reads
          "ON THE CLOCK · YOUR PICK" (user, 2026-12-15). */}
      {mode !== "reveal" && !(isUser && (mode === "user" || mode === "clock")) && <StageTag mode={mode} isUser={isUser} isMobile={isMobile} />}
      <div style={{ margin: isMobile ? "4px 0 6px" : "8px 0 10px" }}>
        <div key={team} className="wd-sim-flip">
          <ShrinkText text={brand.Team || team} max={isMobile ? 30 : wide ? 76 : 52} min={isMobile ? 16 : 22} style={{ fontWeight: 900, lineHeight: 1.05, textTransform: "uppercase" }} />
        </div>
        {mode === "reveal" && !isMobile && (
          <div className="wd-sim-flip" style={{ fontSize: 22, fontWeight: 900, letterSpacing: "0.28em", lineHeight: 1.1, opacity: 0.85, marginTop: 2 }}>SELECTION</div>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "stretch", gap: isMobile ? 6 : 8, flexWrap: "wrap" }}>
        {/* Round highlighted, then the overall pick number (called PICK). */}
        <PickBox label="ROUND" value={pick.round} isMobile={isMobile} solid={c1} />
        <PickBox label="PICK" value={pick.overall} isMobile={isMobile} />
        {/* A trade up shows where the pick came from, beside the numbers —
            not over the player's name. */}
        {trade ? <PickBox label="TRADED UP" value={trade.from} isMobile={isMobile} />
          : pick.via && <PickBox label="VIA" value={pick.via} isMobile={isMobile} />}
      </div>
    </div>
  );
  const card = <StageCard mode={mode} s={s} data={data} isMobile={isMobile} pick={pick} team={team} look={look} event={event} />;
  return (
    <div ref={rowRef} style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: "stretch", gap: isMobile ? 12 : wide ? 40 : 26, padding: isMobile ? "14px" : wide ? "22px 7% 22px 26px" : "22px 26px", height: "100%", width: "100%", boxSizing: "border-box" }}>
      {/* Desktop: sized to its content (shrinks to fit when tight, the name
          shrinking with it), so the card sits right after it. */}
      {/* Wide: this side runs from the stage's left edge to the card, the
          logo (bigger) centered in the room left of the name (user,
          2026-12-15). */}
      <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 14 : 26, flex: isMobile ? "0 0 auto" : wide ? "1 1 0" : "0 1 auto", minWidth: 0 }}>
        {wide
          ? <div style={{ flex: 1, minWidth: 0, alignSelf: "stretch", margin: "-16px 0" }}><StageLogo brand={brand} team={team} isMobile={isMobile} fill /></div>
          : <StageLogo brand={brand} team={team} isMobile={isMobile} />}
        {info}
      </div>
      {card}
    </div>
  );
}

// The NFL's divisions, for naming a group the user drafts as.
const DIVISIONS = {
  "AFC East": ["BUF", "MIA", "NE", "NYJ"], "AFC North": ["BAL", "CIN", "CLE", "PIT"],
  "AFC South": ["HOU", "IND", "JAX", "TEN"], "AFC West": ["DEN", "KC", "LV", "LAC"],
  "NFC East": ["DAL", "NYG", "PHI", "WAS"], "NFC North": ["CHI", "DET", "GB", "MIN"],
  "NFC South": ["ATL", "CAR", "NO", "TB"], "NFC West": ["ARI", "LAR", "SF", "SEA"],
};
const andList = (xs) => (xs.length < 3 ? xs.join(" & ") : `${xs.slice(0, -1).join(", ")} & ${xs[xs.length - 1]}`);

// The intro's headline for the teams the user drafts as → { tag, title }:
// one team or two or three by name, a conference or whole divisions by
// name, all 32 as the league, anything else as a count.
export function introHeadline(teams, nickname, year, league = NFL) {
  const size = league.teams.length;
  if (!teams.length) return { tag: "THE DRAFT IS ABOUT TO BEGIN", title: `${year} ${league.name} Draft` };
  if (teams.length >= size) return { tag: "YOU'RE RUNNING THE WHOLE LEAGUE", title: `All ${size} Teams` };
  if (league !== NFL) return teams.length <= 3 ? { tag: "DRAFTING AS THE", title: andList(teams.map(nickname)) } : { tag: "DRAFTING FOR", title: `${teams.length} Teams` };
  const has = (list) => list.every((t) => teams.includes(t));
  const divs = Object.entries(DIVISIONS).filter(([, list]) => has(list));
  const covered = divs.flatMap(([, list]) => list);
  if (teams.length > 3 && covered.length === teams.length) {
    const confs = ["AFC", "NFC"].filter((c) => divs.filter(([d]) => d.startsWith(c)).length === 4);
    if (confs.length === 1 && teams.length === 16) return { tag: "DRAFTING FOR THE", title: confs[0] };
    if (divs.length <= 2) return { tag: "DRAFTING FOR THE", title: andList(divs.map(([d]) => d)) };
  }
  if (teams.length <= 3) return { tag: "DRAFTING AS THE", title: andList(teams.map(nickname)) };
  return { tag: "DRAFTING FOR", title: `${teams.length} Teams` };
}
// Logo size for a group of n on the intro, smaller the more there are.
const groupLogo = (n, isMobile) => (n <= 3 ? (isMobile ? 44 : 56) : n <= 8 ? (isMobile ? 34 : 44) : n <= 16 ? (isMobile ? 28 : 34) : (isMobile ? 24 : 28));

// Before the first pick: who the user is drafting as.
function IntroContent({ s, data, isMobile, onPickTeam }) {
  const teams = s.sim.userTeams;
  const one = teams.length === 1 ? teams[0] : null;
  const league = leagueOf(data);
  const all = teams.length >= league.teams.length;
  // The Dynasty Draft Sim's teams are "Team 4", not a nickname to say "the" before.
  const head = data.dynasty && one ? { tag: `${data.year} DYNASTY DRAFT · YOU'RE`, title: brandOf(data, one).Team || one }
    : introHeadline(teams, (t) => brandOf(data, t).Team || t, data.year, league);
  // Several teams: all their logos, in pick order of their first pick.
  const firstOf = (t) => s.sim.picks.find((p) => p.owner === t)?.overall ?? Infinity;
  const ordered = [...teams].sort((a, b) => firstOf(a) - firstOf(b));
  const logoSize = groupLogo(teams.length, isMobile);
  const logoGrid = (maxWidth) => (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(teams.length, all ? 8 : teams.length <= 3 ? 3 : teams.length <= 8 ? 4 : 6)}, ${logoSize}px)`, gap: all ? 4 : 6, justifyContent: "center", maxWidth }}>
      {ordered.map((t) => <TeamLogo key={t} brand={brandOf(data, t)} team={t} size={logoSize} />)}
    </div>
  );
  const first = s.sim.picks.find((p) => teams.includes(p.owner));
  // The team's second color (site gold when drafting as several or none).
  const buttonColor = (one && brandOf(data, one).Color2) || GOLD;
  const startButton = (
    <button onClick={s.start} className="wd-sim-draft" style={{ marginTop: isMobile ? 0 : 14, border: "none", borderRadius: 999, padding: isMobile ? "11px 26px" : "12px 26px", cursor: "pointer", fontFamily: "inherit", fontWeight: 900, fontSize: isMobile ? 15 : 16, letterSpacing: "0.1em", background: buttonColor, color: "#fff", boxShadow: "0 4px 14px rgba(0,0,0,0.25)" }}>
      START THE DRAFT ▶
    </button>
  );
  const firstLine = !first ? `All ${data.dynasty ? data.dynasty.teams : league.teams.length} teams on the CPU.`
    : all ? "Every pick is yours — you're on the clock from No. 1."
      : teams.length > 1 ? `First up: No. ${first.overall} (Round ${first.round}), ${data.dynasty ? "" : "the "}${brandOf(data, first.owner).Team || first.owner}.`
        : `Your first pick: No. ${first.overall} (Round ${first.round}).`;
  // Mobile: the team's logo oversized behind everything at 30% (contain, so
  // a wide one like the Jets' runs the full width), the team name big over
  // it, and the start button centered along the bottom of the stage.
  if (isMobile) {
    const bg = one && (brandOf(data, one).LogoDark || brandOf(data, one).Logo1);
    return (
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "16px 14px 18px", boxSizing: "border-box" }}>
        {bg && (
          // Fills the stage, then grows from its center — dead center however
          // wide or tall the logo is.
          <img aria-hidden="true" alt="" src={bg} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", objectPosition: "center", transform: "scale(1.25)", transformOrigin: "center", opacity: 0.3, pointerEvents: "none" }} />
        )}
        {onPickTeam && (
          <button onClick={onPickTeam} className="wd-sim-pickteam" style={{ position: "absolute", top: 10, right: 12, zIndex: 1, border: "none", background: "none", padding: 0, cursor: "pointer", fontFamily: BODY, fontWeight: 700, fontSize: 12, color: "inherit", opacity: 0.85, textDecoration: "underline", textUnderlineOffset: 3 }}>
            {teams.length ? "Pick another team" : "Pick a team"}
          </button>
        )}
        <div style={{ position: "relative", flex: 1, minHeight: 0, width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8 }}>
          {teams.length > 1 && logoGrid("100%")}
          <div style={{ ...tag(isMobile), fontSize: all ? 12 : 16, padding: "5px 14px", letterSpacing: "0.22em" }}>{head.tag}</div>
          <ShrinkText text={head.title} max={teams.length > 1 ? 52 : 96} min={20}
            style={{ maxWidth: "100%", fontWeight: 900, lineHeight: 1, textTransform: "uppercase", textShadow: "0 3px 14px rgba(0,0,0,0.35)" }} />
          {teams.length > 1 && <div style={{ fontSize: 13, fontWeight: 800, opacity: 0.85, fontFamily: BODY }}>{firstLine}</div>}
        </div>
        <div style={{ position: "relative" }}>{startButton}</div>
      </div>
    );
  }
  return (
    <div style={{ ...pad(isMobile), flexWrap: "wrap" }}>
      {one ? <TeamLogo brand={brandOf(data, one)} team={one} size={LOGO_SIZE(isMobile)} /> : teams.length > 1 && <div style={{ flexShrink: 0 }}>{logoGrid(all ? 300 : 280)}</div>}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={tag(isMobile)}>{head.tag}</div>
        <ShrinkText text={head.title} max={52} min={24} style={{ ...bigName(isMobile), overflowWrap: "normal" }} />
        <div style={{ fontSize: 14, fontWeight: 800, opacity: 0.85, fontFamily: BODY }}>{firstLine}</div>
        {startButton}
        {/* Back to the setup screen's team picker, nothing selected. */}
        {onPickTeam && (
          <button onClick={onPickTeam} className="wd-sim-pickteam" style={{ display: "block", marginTop: 10, border: "none", background: "none", padding: 0, cursor: "pointer", fontFamily: BODY, fontWeight: 700, fontSize: 13, color: "inherit", opacity: 0.85, textDecoration: "underline", textUnderlineOffset: 3 }}>
            {teams.length ? "Pick another team" : "Pick a team"}
          </button>
        )}
      </div>
    </div>
  );
}

// Instant / Skip to My Pick: the board fills while the stage just says so.
function SimmingContent({ s, data, isMobile }) {
  const made = s.sim.picks.filter((p) => p.selection).length;
  const total = s.sim.picks.length;
  const last = [...s.sim.picks].reverse().find((p) => p.selection);
  const lastPl = last && s.sim.byId[last.selection];
  const mine = s.skipToUser ? s.sim.picks.slice(s.sim.idx).find((p) => s.sim.userTeams.includes(p.owner)) : null;
  return (
    <div style={{ ...pad(isMobile), flexDirection: "column", alignItems: "flex-start", gap: 0 }}>
      <div style={{ fontSize: isMobile ? 30 : 52, fontWeight: 900, letterSpacing: "0.12em" }}>SIMMING…</div>
      <div style={{ fontSize: isMobile ? 13 : 15, fontWeight: 800, color: "#9fb0c8", fontFamily: BODY, marginTop: 6 }}>
        Pick {Math.min(made + 1, total)} of {total}{mine ? ` · to your pick at No. ${mine.overall}` : ""}
      </div>
      <div style={{ height: 6, width: "100%", background: "rgba(255,255,255,0.1)", borderRadius: 999, marginTop: 16, overflow: "hidden", maxWidth: 560 }}>
        <div style={{ height: "100%", width: `${(made / Math.max(1, total)) * 100}%`, background: GOLD, transition: "width .3s linear" }} />
      </div>
      {lastPl && (
        <div style={{ marginTop: 12, fontSize: 13, color: "#c9d4e5", fontFamily: BODY }}>
          Last: No. {last.overall} {brandOf(data, last.owner).Team || last.owner} — {lastPl.First} {lastPl.Last}, {lastPl.Position}
        </div>
      )}
    </div>
  );
}

// The trade announcement — the whole stage, Up Next strip included (it's
// hidden for the trade): split down a slanted seam, the team moving up on
// the left in its colors, the team moving down on the right in theirs, each
// with a giant faint logo behind big type, what it gets, and the
// TRADE badge on the seam.
const TRADE_SEAM = "polygon(0 0, 54% 0, 46% 100%, 0 100%)";
const TRADE_SEAM_R = "polygon(54% 0, 100% 0, 100% 100%, 46% 100%)";

function TradeHalf({ brand, team, side, verb, picks, isMobile, extra = null }) {
  const look = teamLook(brand);
  const left = side === "left";
  const logo = brand.LogoDark || brand.Logo1;
  // The nickname as big as its half allows: start at the max, then shrink
  // until it fits its column (measured — letter widths vary too much).
  const name = brand.Team || team;
  const maxSize = isMobile ? 30 : 72;
  const nameRef = useRef(null);
  const [nameSize, setNameSize] = useState(maxSize);
  // Refit whenever its column changes width (full screen in or out).
  useLayoutEffect(() => {
    const el = nameRef.current;
    if (!el) return undefined;
    const fit = () => {
      let size = maxSize;
      el.style.fontSize = `${size}px`;
      while (size > 12 && el.scrollWidth > el.clientWidth) { size -= 2; el.style.fontSize = `${size}px`; }
      setNameSize(size);
    };
    fit();
    if (typeof ResizeObserver === "undefined") return undefined;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; fit(); } });
    ro.observe(el);
    return () => ro.disconnect();
  }, [name, maxSize]);
  return (
    <div aria-hidden="false" style={{ position: "absolute", inset: 0, clipPath: left ? TRADE_SEAM : TRADE_SEAM_R, background: `linear-gradient(${left ? 135 : 225}deg, ${look.c1} 30%, ${look.c2} 140%)`, color: look.ink, ...extra }}>
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,0.35))" }} />
      {/* The giant faint logo. Opacity on the wrapper: the fade-in ends at
          opacity 1 and would override it on the image. */}
      {logo && (
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, opacity: 0.16, pointerEvents: "none" }}>
          <img alt="" src={logo} className="wd-sim-in" style={{ position: "absolute", top: "-25%", [left ? "left" : "right"]: isMobile ? "-22%" : "-8%", height: "150%" }} />
        </div>
      )}
      <div style={{ position: "absolute", top: 0, bottom: 0, [left ? "left" : "right"]: 0, width: isMobile ? "50%" : "46%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: isMobile ? 6 : 10, padding: isMobile ? "38px 10px 10px" : "54px 28px 18px", boxSizing: "border-box", textAlign: "center" }}>
        <div className="wd-sim-flip" style={{ fontSize: isMobile ? 12 : 16, fontWeight: 900, letterSpacing: "0.24em", opacity: 0.85 }}>{verb}</div>
        <div ref={nameRef} style={{ fontSize: nameSize, fontWeight: 900, textTransform: "uppercase", lineHeight: 0.95, width: "100%", overflow: "hidden", whiteSpace: "nowrap", textShadow: "0 4px 18px rgba(0,0,0,0.35)" }}>{name}</div>
        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 5 : 8, flexWrap: "wrap", justifyContent: "center", marginTop: isMobile ? 4 : 8 }}>
          <span style={{ fontSize: isMobile ? 11 : 14, fontWeight: 900, letterSpacing: "0.18em", opacity: 0.75 }}>GET</span>
          {picks.map((p) => <span key={p} style={{ background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 999, padding: isMobile ? "4px 10px" : "6px 16px", fontSize: isMobile ? 14 : 20, fontWeight: 900, whiteSpace: "nowrap" }}>{p}</span>)}
        </div>
      </div>
    </div>
  );
}

// The takeover (user, 2026-12-15): the team moving up slams in from the
// left to the seam (over the stage still in the other team's colors), the
// seam and TRADE badge land, and for the announcement's last ~0.8 s its half
// sweeps across the whole stage. ms: the trade beat's length (no sweep
// without it); grown: drawn already swept across (the still copy that
// dissolves into "the pick is in").
const TRADE_FULL = "polygon(0 0, 162% 0, 154% 100%, 0 100%)";
function TradeContent({ event, data, isMobile, ms = 0, paused = false, grown = false }) {
  const to = brandOf(data, event.to);
  const from = brandOf(data, event.from);
  const growAt = ms > 1100 ? Math.max(250, ms - 850) : 0;
  const play = paused ? "paused" : "running";
  const leftAnim = grown ? { clipPath: TRADE_FULL }
    : { animation: `wdTradeIn .75s cubic-bezier(.2,.9,.25,1.05) both${growAt ? `, wdTradeGrow .8s cubic-bezier(.65,0,.35,1) ${growAt}ms forwards` : ""}`, animationPlayState: play };
  const seamAnim = grown ? { display: "none" }
    : { animation: `wdSimFade .3s ease .55s both${growAt ? `, wdSimFadeOut .25s ease ${growAt}ms forwards` : ""}`, animationPlayState: play };
  return (
    <div role="group" aria-label={`Trade: the ${to.Team || event.to} move up to ${pickName(event.pick)}`} style={{ position: "absolute", inset: 0 }}>
      <TradeHalf brand={from} team={event.from} side="right" verb="MOVE DOWN" picks={event.give.map(pickName)} isMobile={isMobile} />
      <TradeHalf brand={to} team={event.to} side="left" verb="MOVE UP" picks={[pickName(event.pick)]} isMobile={isMobile} extra={leftAnim} />
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none", ...seamAnim }}>
      {/* The seam's edge, and the badge on it. */}
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
        <line x1="54" y1="0" x2="46" y2="100" stroke="rgba(255,255,255,0.9)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* At the top of the seam, clear of the names. */}
      <div style={{ position: "absolute", left: "50%", top: isMobile ? 10 : 14, transform: "translateX(-50%)", display: "flex", alignItems: "center", gap: 8 }}>
        <span className="wd-sim-flip" style={{ display: "inline-block", background: "#fff", color: "#a50e24", borderRadius: 8, padding: isMobile ? "3px 12px" : "4px 16px", fontSize: isMobile ? 17 : 24, fontWeight: 900, letterSpacing: "0.12em", lineHeight: 1.05, boxShadow: "0 8px 24px rgba(0,0,0,0.45)" }}>TRADE</span>
        {!isMobile && <span style={{ background: "rgba(0,0,0,0.6)", color: "#fff", borderRadius: 999, padding: "5px 12px", fontSize: 12, fontWeight: 900, letterSpacing: "0.14em", whiteSpace: "nowrap" }}>{pickName(event.pick).toUpperCase()}</span>}
      </div>
      </div>
    </div>
  );
}

// How the stage moves from one scene to the next: a trade's grown half
// fades into its team's pick; anything else — the next team on the clock
// included — updates in place (colors shift, logo and wordmark cross-fade,
// text flips; a wipe there was too much — user, 2026-12-15).
const sceneChange = (from, to) => (from.startsWith("trade-") && to.startsWith("team-") ? "fade" : null);

function Stage({ s, data, isMobile, onPickTeam, strip = null }) {
  let look = NEUTRAL_LOOK;
  let key = s.phase;
  let content = null;
  let footer = null;
  let beat = null;

  const pickEvent = s.phase === "reveal" ? s.reveal?.events.filter((e) => e.type === "pick").pop() : null;
  const tradeEvent = s.phase === "reveal" ? s.reveal?.events.find((e) => e.type === "trade") : null;
  // Before the reveal, the pick that's coming (made after any trade up —
  // so "the pick is in" shows the team that moved up).
  const pendingTrade = ["trade", "pickIn"].includes(s.phase) ? s.pendingEvents?.find((e) => e.type === "trade") : null;
  const pendingPick = s.phase === "pickIn" ? s.pendingEvents?.find((e) => e.type === "pick") : null;
  const pick = currentPick(s.sim);
  // "The pick is in": fetch the pick's headshot for the card that's next.
  const pendingId = pendingPick?.prospect?.id;
  useEffect(() => { if (pendingId) loadHeadshot(pendingId); }, [pendingId]);
  // …and a user pick's card (its Desk post's graphic), so it's drawn by the
  // time the post is in — queued, drawn when the browser's idle.
  useEffect(() => {
    if (pendingPick && !data.hoops && s.sim.userTeams.includes(pendingPick.team)) {
      const p = pendingPick.prospect;
      startSimPickCard({ id: p.id, first: p.First, last: p.Last, pos: p.Position, school: p.School, logo: p.logo, pick: pendingPick.pick.overall, round: pendingPick.pick.round, team: pendingPick.team, year: data.year });
    }
  }, [pendingId]); // eslint-disable-line react-hooks/exhaustive-deps

  let tradeOn = false;
  let sceneTeam = null;
  let still = null; // what the leaving copy shows, if this scene's the one that goes
  if (s.phase === "intro") {
    if (s.sim.userTeams.length === 1) look = teamLook(brandOf(data, s.sim.userTeams[0]));
    content = <IntroContent s={s} data={data} isMobile={isMobile} onPickTeam={onPickTeam} />;
  } else if (s.phase === "simming") {
    look = SIMMING_LOOK;
    content = <SimmingContent s={s} data={data} isMobile={isMobile} />;
  } else if (s.phase === "trade" && pendingTrade) {
    // Under the halves: the colors of the team that was on the clock, so the
    // team moving up visibly takes the stage over from them.
    look = teamLook(brandOf(data, pendingTrade.from));
    key = `trade-${pendingTrade.pick.overall}`;
    beat = key;
    tradeOn = true;
    content = <TradeContent event={pendingTrade} data={data} isMobile={isMobile} ms={s.timing.trade} paused={s.paused} />;
    still = <TradeContent event={pendingTrade} data={data} isMobile={isMobile} grown />;
  } else if (pickEvent || (pick && !tradeEvent)) {
    // Clock, pick is in, the user's clock and the pick card all share one
    // mounted PickStage (same key), so each beat updates it in place.
    const mode = pickEvent ? "reveal" : s.phase === "pickIn" ? "pickIn" : s.phase === "user" ? "user" : "clock";
    const at = pickEvent ? pickEvent.pick : pendingPick ? pendingPick.pick : pick;
    const team = pickEvent ? pickEvent.team : pendingPick ? pendingPick.team : pick.owner;
    look = teamLook(brandOf(data, team));
    key = "pick-stage";
    sceneTeam = team;
    beat = `${mode}-${at.overall}`;
    content = <PickStage s={s} data={data} isMobile={isMobile} mode={mode} pick={at} team={team} look={look} event={pickEvent} trade={tradeEvent || pendingTrade} />;
    footer = <ClockBar s={s} pick={at} look={look} running={mode === "pickIn" || mode === "clock"} />;
  } else if (tradeEvent) {
    look = TRADE_LOOK;
    key = `trade-${tradeEvent.pick.overall}`;
    tradeOn = true;
    content = <TradeContent event={tradeEvent} data={data} isMobile={isMobile} />;
  }

  // ── Scene changes (user, 2026-12-15) ── A trade's grown half dissolves
  // into "the pick is in". The scene that's going is kept (last committed) and drawn as a
  // still copy over the new one while it animates away.
  const frameLook = isMobile ? { ...look, wordmark: null } : look;
  const scene = sceneTeam ? `team-${sceneTeam}` : key;
  const frameNow = { scene, look: frameLook, full: tradeOn, content: still || <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center" }}>{content}</div> };
  const lastFrame = useRef(null);
  const [leaving, setLeaving] = useState(null);
  const changing = lastFrame.current && lastFrame.current.scene !== scene ? sceneChange(lastFrame.current.scene, scene) : null;
  // On a scene change, the last committed frame of the old scene goes
  // (this runs before the one below records the new frame).
  useLayoutEffect(() => {
    const prev = lastFrame.current;
    const kind = prev && prev.scene !== scene ? sceneChange(prev.scene, scene) : null;
    if (kind) setLeaving({ ...prev, kind, id: Date.now() });
  }, [scene]);
  useLayoutEffect(() => { lastFrame.current = frameNow; });
  useEffect(() => {
    if (!leaving) return undefined;
    const t = setTimeout(() => setLeaving(null), 500);
    return () => clearTimeout(t);
  }, [leaving]);

  return (
    // Mobile: no wordmark behind the stage — before the draft the team's
    // logo is the background (IntroContent), and during it the stage is
    // too busy for one.
    // A trade takes the Up Next strip's room too (same total height).
    <StageFrame look={frameLook} isMobile={isMobile} footer={footer} strip={tradeOn ? null : strip} reserveStrip={tradeOn && !!strip} beat={beat} instant={!!changing || !!leaving} leaving={leaving}>
      <div key={key} className="wd-sim-in" style={{ width: "100%", height: "100%", display: "flex", alignItems: "center" }}>{content}</div>
    </StageFrame>
  );
}

// ── Up Next as a slim strip along the stage's bottom — the next picks by
// number and team abbreviation (no logos), the team on the clock
// brightest, the user's own picks in gold. ──
function UpNextStrip({ s, isMobile }) {
  const upcoming = s.sim.picks.slice(s.sim.idx).filter((p) => !p.future).slice(0, isMobile ? 12 : 24);
  if (s.phase === "done" || !upcoming.length) return null;
  const onClock = ["clock", "pickIn", "user"].includes(s.phase);
  const [label, num, team, gap] = isMobile ? [9, 9, 11, 11] : [11, 11, 14, 16];
  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center", gap: isMobile ? 10 : 14, height: STRIP_HEIGHT(isMobile), flexShrink: 0, padding: isMobile ? "0 10px" : "0 16px", background: "rgba(0,0,0,0.38)", whiteSpace: "nowrap", overflow: "hidden" }}>
      <span style={{ flexShrink: 0, color: GOLD, fontSize: label, fontWeight: 900, letterSpacing: "0.16em" }}>UP NEXT</span>
      <div style={{ display: "flex", gap, overflow: "hidden", WebkitMaskImage: "linear-gradient(90deg, #000 85%, transparent)", maskImage: "linear-gradient(90deg, #000 85%, transparent)" }}>
        {upcoming.map((p, i) => {
          const mine = s.sim.userTeams.includes(p.owner);
          const now = i === 0 && onClock;
          return (
            <span key={p.overall} title={`No. ${p.overall}${p.via ? ` (via ${p.via})` : ""}`} style={{ fontSize: team, fontWeight: 900, letterSpacing: "0.04em", color: mine ? GOLD : now ? "#fff" : "rgba(255,255,255,0.72)" }}>
              <span style={{ fontSize: num, opacity: 0.65, marginRight: 3, fontVariantNumeric: "tabular-nums" }}>{p.inRound === 1 && p.round > 1 ? `R${p.round}·` : ""}{p.overall}</span>
              {p.owner}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ── The Console: the tabbed panel under the stage. A fixed height with its
// own scrolling, so the page itself doesn't have to. ──
const consoleHeight = (isMobile) => (isMobile ? "58vh" : 400);
// The Draft Board can run 100 deep — it alone scrolls, inside this.
const boardHeight = (isMobile) => (isMobile ? "70vh" : 720);
const DRAFT_BTN = { flexShrink: 0, border: "none", borderRadius: 999, padding: "7px 14px", cursor: "pointer", fontFamily: "inherit", fontWeight: 900, fontSize: 12, letterSpacing: "0.06em", background: GOLD, color: "#fff" };
const EMPTY = { padding: 20, color: "#6f7f99", fontSize: 13, fontFamily: BODY };

// Draft tab: the picks so far, round by round (or just the user's).
// onTradePick(pick): open a pick that's still to come in Trades. fit (the
// anchored desktop screen): the round's rows share the console's height,
// so every pick shows without scrolling — and each pick grows into its
// cell (FIT: sizes in container units of the cell, capped), with the
// player's school logo at its right.
// (Each by the cell's height and width both, so a short, wide cell and a
// tall, narrow one each stay in proportion; the school logo only in a cell
// wide enough for it — .wd-fit-school in SIM_CSS.)
const FIT = {
  num: "clamp(11px, min(18cqh, 5.5cqw), 20px)", logo: "clamp(22px, min(58cqh, 17cqw), 60px)", name: "clamp(12px, min(26cqh, 7cqw), 26px)",
  sub: "clamp(10px, min(16cqh, 4.6cqw), 16px)", school: "clamp(0px, min(52cqh, 12cqw), 56px)", gap: "clamp(6px, min(10cqh, 3cqw), 16px)",
  pad: "clamp(2px, 6cqh, 10px) clamp(8px, 4cqw, 18px)",
};
function DraftTab({ s, data, isMobile, onTradePick, fit = false }) {
  const rounds = [...new Set(s.sim.picks.map((p) => p.round))];
  const current = currentPick(s.sim);
  const [round, setRound] = useState(null);
  const shownRound = round ?? current?.round ?? rounds[0];
  const picks = s.sim.picks.filter((p) => p.round === shownRound);
  const chipBtn = (on) => ({ ...barBtn, background: on ? GOLD : "#1a2438", color: on ? "#fff" : "#9fb0c8" });
  if (isMobile) return <MobileDraftList s={s} data={data} rounds={rounds} shownRound={shownRound} setRound={setRound} picks={picks} current={current} chipBtn={chipBtn} onTradePick={onTradePick} />;
  const cols = 4;
  const rowCount = Math.ceil(picks.length / cols) || 1;
  return (
    <div style={{ padding: fit ? "8px 12px" : 12, ...(fit ? { height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column" } : {}) }}>
      <div style={{ display: "flex", gap: 4, marginBottom: fit ? 6 : 10, flexWrap: "wrap", flexShrink: 0 }}>
        {rounds.length > 1 && rounds.map((r) => (
          <button key={r} onClick={() => setRound(r)} aria-pressed={shownRound === r} style={chipBtn(shownRound === r)}>R{r}</button>
        ))}
      </div>
      {/* Down the columns, not across: 1–8 in the first, 9–16 the next… */}
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rowCount}, ${fit ? "minmax(0, 1fr)" : "auto"})`, gridAutoFlow: "column", gap: fit ? 4 : 6, ...(fit ? { flex: 1, minHeight: 0 } : {}) }}>
        {picks.map((p) => {
          const b = brandOf(data, p.owner);
          const pl = s.sim.byId[p.selection];
          const live = current && current.overall === p.overall && s.phase !== "done";
          const mine = s.sim.userTeams.includes(p.owner);
          const tradeable = !pl && onTradePick && s.phase !== "done";
          return (
            <div key={p.overall} onClick={tradeable ? () => onTradePick(p) : undefined} role={tradeable ? "button" : undefined} tabIndex={tradeable ? 0 : undefined}
              onKeyDown={tradeable ? (e) => { if (e.key === "Enter") onTradePick(p); } : undefined}
              title={tradeable ? `Trade ${mine ? "this pick" : `for No. ${p.overall}`}` : undefined} style={{
              display: "flex", alignItems: "center", gap: fit ? FIT.gap : 7, padding: fit ? FIT.pad : "7px 8px", borderRadius: 10, minWidth: 0, minHeight: 0, overflow: "hidden", cursor: tradeable ? "pointer" : "default",
              ...(fit ? { containerType: "size" } : {}),
              background: live ? "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.16)" : pl ? "#121c2f" : "#0b1322",
              border: `1px solid ${live ? GOLD : mine ? "#3a5a8c" : "#1a2640"}`,
            }}>
              <span style={{ color: "#6f7f99", fontWeight: 900, fontSize: fit ? FIT.num : 11, width: fit ? "1.9em" : 22, textAlign: "right", flexShrink: 0 }}>{p.overall}</span>
              <TeamLogo brand={b} team={p.owner} size={fit ? FIT.logo : 22} />
              <span style={{ minWidth: 0, flex: 1, ...(fit ? { lineHeight: 1.15 } : {}) }}>
                {pl
                  ? <PlayerLink className="wd-sim-plink" p={pl} style={{ display: "block", textDecoration: "none" }}><PlayerName p={pl} style={{ color: "#fff", fontSize: fit ? FIT.name : 12, fontWeight: 900 }} /></PlayerLink>
                  : <span style={{ display: "block", color: live ? GOLD : "#55657e", fontSize: fit ? FIT.name : 12, fontWeight: 900, whiteSpace: "nowrap" }}>{live ? "On the clock" : "—"}</span>}
                {/* Always two lines, so an open slot is already its full size and just fills in. */}
                <span style={{ display: "block", color: "#8b9bb4", fontSize: fit ? FIT.sub : 10, fontWeight: 800, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {pl ? `${pl.Position} ${pl.School}${fit && p.via ? ` · via ${p.via}` : ""}` : fit && p.via ? `via ${p.via}` : " "}
                </span>
              </span>
              {fit && pl && logoOf(pl) && <img className="wd-fit-school" src={logoOf(pl)} alt="" style={{ width: FIT.school, height: FIT.school, objectFit: "contain", flexShrink: 0, opacity: 0.9 }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// The Draft tab on a phone: one pick per row, top to bottom, round chips
// on top, the pick on the clock highlighted. (No scrolling to it — the list
// is part of the page now, and that would yank the page away from the stage.)
function MobileDraftList({ s, data, rounds, shownRound, setRound, picks, current, chipBtn, onTradePick }) {
  const liveOverall = current && s.phase !== "done" ? current.overall : null;
  return (
    <div>
      {rounds.length > 1 && (
        <div className="wd-sim-scroll" style={{ display: "flex", gap: 4, padding: "8px 10px", background: "#0e1626", borderBottom: "1px solid #1f2b42", overflowX: "auto" }}>
          {rounds.map((r) => <button key={r} onClick={() => setRound(r)} aria-pressed={shownRound === r} style={{ ...chipBtn(shownRound === r), flexShrink: 0 }}>Round {r}</button>)}
        </div>
      )}
      {picks.map((p) => {
        const b = brandOf(data, p.owner);
        const pl = s.sim.byId[p.selection];
        const live = p.overall === liveOverall;
        const mine = s.sim.userTeams.includes(p.owner);
        const tradeable = !pl && onTradePick && s.phase !== "done";
        return (
          <div key={p.overall} onClick={tradeable ? () => onTradePick(p) : undefined} role={tradeable ? "button" : undefined} style={{
            display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", minWidth: 0, cursor: tradeable ? "pointer" : "default",
            borderBottom: "1px solid #18233a", borderLeft: `3px solid ${live ? GOLD : mine ? "#3a5a8c" : "transparent"}`,
            background: live ? "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.14)" : "transparent",
          }}>
            <span style={{ color: live ? GOLD : "#6f7f99", fontWeight: 900, fontSize: 13, width: 26, textAlign: "right", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{p.overall}</span>
            <TeamLogo brand={b} team={p.owner} size={30} />
            <span style={{ flex: 1, minWidth: 0 }}>
              {pl ? (
                <>
                  <PlayerLink className="wd-sim-plink" p={pl} style={{ display: "block", textDecoration: "none" }}><PlayerName p={pl} style={{ color: "#fff", fontSize: 14, fontWeight: 900 }} /></PlayerLink>
                  <span style={{ display: "block", color: "#8b9bb4", fontSize: 11, fontWeight: 800, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {pl.Position} · {pl.School}{p.via ? ` · via ${p.via}` : ""}
                  </span>
                </>
              ) : (
                <>
                  <span style={{ display: "block", color: live ? "#fff" : "#9fb0c8", fontSize: 13, fontWeight: 900, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{b.Team || p.owner}</span>
                  <span style={{ display: "block", color: live ? GOLD : "#55657e", fontSize: 11, fontWeight: 800 }}>{live ? "On the clock" : mine ? "Your pick" : "Up later"}{p.via ? ` · via ${p.via}` : ""}</span>
                </>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// My Picks tab: the user's teams' selections so far — pick, player, board
// value or reach, the need he filled — then the picks still to come, with
// how far off each one is; in a sim carried over from last year's
// (data.prior), the picks each team made in that one after them.
function MyPicksTab({ s, data, isMobile }) {
  const teams = s.sim.userTeams;
  return (
    <div>
      {teams.map((team) => {
        const brand = brandOf(data, team);
        const mine = s.sim.picks.filter((p) => p.owner === team);
        const made = mine.filter((p) => p.selection);
        const left = mine.filter((p) => !p.selection && !p.future);
        return (
          <div key={team}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: "1px solid #1f2b42", flexWrap: "wrap" }}>
              <TeamLogo brand={brand} team={team} size={24} />
              <span style={{ color: "#fff", fontWeight: 900, fontSize: 12, letterSpacing: "0.12em" }}>{(brand.Team || team).toUpperCase()} PICKS</span>
              <span style={{ marginLeft: "auto", color: "#6f7f99", fontSize: 11, fontFamily: BODY }}>
                {made.length} made · {left.length} to go
              </span>
            </div>
            {!made.length && <div style={{ ...EMPTY, paddingBottom: 8 }}>No selections yet.</div>}
            {made.map((p) => {
              const pl = s.sim.byId[p.selection];
              const value = SPECIALISTS.includes(pl.Position) ? 0 : p.overall - pl.rank;
              // Mobile: just who they took — no value or need columns.
              if (isMobile) {
                return (
                  <div key={p.overall} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: "1px solid #18233a", minWidth: 0 }}>
                    <span style={{ color: "#6f7f99", fontWeight: 900, fontSize: 11, width: 30, flexShrink: 0, lineHeight: 1.25, textAlign: "center" }}>R{p.round}<br />{p.overall}</span>
                    {logoOf(pl) ? <img src={logoOf(pl)} alt="" style={{ width: 30, height: 30, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 30, flexShrink: 0 }} />}
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <PlayerLink className="wd-sim-plink" p={pl} style={{ display: "block", textDecoration: "none" }}><PlayerName p={pl} style={{ color: "#fff", fontWeight: 900, fontSize: 14 }} /></PlayerLink>
                      <span style={{ display: "block", color: "#8b9bb4", fontSize: 11, fontWeight: 800, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pl.Position} · {pl.School}</span>
                    </span>
                  </div>
                );
              }
              return (
                <div key={p.overall} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 14px", borderBottom: "1px solid #18233a", minWidth: 0 }}>
                  <span style={{ color: "#6f7f99", fontWeight: 900, fontSize: 11, width: 52, flexShrink: 0, lineHeight: 1.25, textAlign: "center", whiteSpace: "nowrap" }}>R{p.round}<br />No. {p.overall}</span>
                  {logoOf(pl) ? <img src={logoOf(pl)} alt="" style={{ width: 28, height: 28, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 28, flexShrink: 0 }} />}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <PlayerLink className="wd-sim-plink" p={pl} style={{ display: "block", textDecoration: "none" }}><PlayerName p={pl} style={{ color: "#fff", fontWeight: 900, fontSize: 14 }} /></PlayerLink>
                    <span style={{ display: "block", color: "#8b9bb4", fontSize: 11, fontWeight: 800, textTransform: "uppercase" }}>{pl.Position} · {pl.School} · Board #{pl.rank}</span>
                  </span>
                  <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 900, color: value > 0 ? "#4ade80" : value < 0 ? "#ff8a9a" : "#9fb0c8", width: 64, textAlign: "right" }}>
                    {value > 0 ? `+${value} value` : value < 0 ? `${value} reach` : "on the board"}
                  </span>
                  {data.hoops ? <span style={{ flexShrink: 0, minWidth: 92, display: "flex", justifyContent: "flex-end" }}>{gradeOf(pl) && <GradeBadge badge={gradeOf(pl)} small />}</span> : <span style={{ flexShrink: 0, minWidth: 170, fontSize: 11, fontWeight: 800, fontFamily: BODY, color: p.need ? "#ffb3bf" : "#55657e" }}>
                    {p.need ? (p.need.label === "Crowded Room" ? `Into a crowded room: ${needName(p.need.key)}` : `Filled: ${needLine(p.need)}`) : "No need filled"}
                  </span>}
                </div>
              );
            })}
            {left.length > 0 && !isMobile && (
              <div style={{ padding: "8px 14px 4px", color: "#8b9bb4", fontSize: 10, fontWeight: 900, letterSpacing: "0.16em" }}>REMAINING PICKS</div>
            )}
            {!isMobile && left.map((p) => {
              const away = s.sim.picks.indexOf(p) - s.sim.idx;
              const live = away === 0 && s.phase !== "done";
              return (
                <div key={p.overall} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", borderBottom: "1px solid #18233a", background: live ? "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.1)" : "transparent" }}>
                  <span style={{ color: live ? GOLD : "#6f7f99", fontWeight: 900, fontSize: 11, width: 52, flexShrink: 0, lineHeight: 1.25, textAlign: "center", whiteSpace: "nowrap" }}>R{p.round}<br />No. {p.overall}</span>
                  <span style={{ flex: 1, minWidth: 0, color: live ? "#fff" : "#9fb0c8", fontSize: 13, fontWeight: 900 }}>
                    {live ? "On the clock" : away === 1 ? "Next pick" : `In ${away} picks`}
                  </span>
                  {p.via && <span style={{ flexShrink: 0, color: "#6f7f99", fontSize: 11, fontWeight: 800, fontFamily: BODY }}>via {p.via}</span>}
                </div>
              );
            })}
            <PriorPicks data={data} team={team} isMobile={isMobile} />
          </div>
        );
      })}
    </div>
  );
}

// A team's picks in last year's sim, under its picks in this one (My Picks).
function PriorPicks({ data, team, isMobile }) {
  const prior = (data.prior?.picks || []).filter((p) => p.owner === team && p.player).sort((a, b) => a.overall - b.overall);
  if (!prior.length) return null;
  return (
    <>
      <div style={{ padding: "12px 14px 4px", color: PRIOR, fontSize: 10, fontWeight: 900, letterSpacing: "0.16em", borderTop: "1px solid #1f2b42" }}>YOUR {data.prior.year} PICKS</div>
      {prior.map((p) => {
        const pl = p.player;
        return (
          <div key={p.overall} style={{ display: "flex", alignItems: "center", gap: 10, padding: isMobile ? "9px 14px" : "8px 14px", borderBottom: "1px solid #18233a", minWidth: 0 }}>
            <span style={{ color: "#6f7f99", fontWeight: 900, fontSize: 11, width: isMobile ? 30 : 52, flexShrink: 0, lineHeight: 1.25, textAlign: "center", whiteSpace: "nowrap" }}>R{p.round}<br />{isMobile ? "" : "No. "}{p.overall}</span>
            {logoOf(pl) ? <img src={logoOf(pl)} alt="" style={{ width: 26, height: 26, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 26, flexShrink: 0 }} />}
            <span style={{ flex: 1, minWidth: 0 }}>
              {pl.Slug
                ? <PlayerLink className="wd-sim-plink" p={pl} style={{ display: "block", textDecoration: "none" }}><PlayerName p={pl} style={{ color: "#fff", fontWeight: 900, fontSize: 13 }} /></PlayerLink>
                : <PlayerName p={pl} style={{ color: "#fff", fontWeight: 900, fontSize: 13 }} />}
              <span style={{ display: "block", color: "#8b9bb4", fontSize: 11, fontWeight: 800, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pl.Position} · {pl.School}</span>
            </span>
            <span style={{ flexShrink: 0, borderRadius: 5, padding: "1px 6px", fontSize: 9, fontWeight: 900, letterSpacing: "0.08em", background: PRIOR, color: "#111" }}>{data.prior.year}</span>
          </div>
        );
      })}
    </>
  );
}

// Draft Board tab: everyone still available. Drafting happens here.
// Sub-tabs for the positions that split: tackles and the interior, corners
// and safeties (a player who plays both shows under each — utils/subPositions.js).

function DraftBoardTab({ s, data, isMobile }) {
  const [pos, setPos] = useState("ALL");
  const [sub, setSub] = useState("");
  const [q, setQ] = useState("");
  const onClock = s.phase === "user";
  const subKeys = SUB_TABS[pos]?.find(([k]) => k === sub)?.[1] || null;
  // A sim's own positions (data.positions — Hoops: guards, forwards and
  // centers, each opening into its positions; a player can be at several).
  const own = data.positions || null;
  const subTabs = own ? own.subs[pos] : SUB_TABS[pos]?.map(([k]) => k);
  const rows = useMemo(() => available(s.sim)
    .filter((p) => (own ? pos === "ALL" || own.match(p, sub || pos) : (pos === "ALL" || p.Position === pos) && (!subKeys || subsOf(p).some((k) => subKeys.includes(k))))
      && (!q || `${p.First} ${p.Last} ${p.School}`.toLowerCase().includes(q.toLowerCase())))
    .slice(0, 100), [s.sim, pos, sub, subKeys, own, q]);
  const subChip = (on) => ({
    border: `1px solid ${on ? GOLD : "#24324d"}`, borderRadius: 999, padding: "4px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 900,
    background: on ? "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.15)" : "transparent", color: on ? GOLD : "#9fb0c8",
  });

  return (
    <div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "10px 12px", borderBottom: "1px solid #1f2b42" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label="Search prospects"
          style={{ flex: "1 1 140px", minWidth: 0, background: "#121c2f", border: "1px solid #24324d", borderRadius: 999, color: "#fff", padding: "6px 12px", fontSize: 13, fontFamily: BODY, outline: "none" }} />
        {/* Phones: every position on one line, sharing the width (user, 2026-12-21). */}
        <div style={isMobile ? { display: "flex", gap: 3, flex: "1 1 100%", minWidth: 0 } : { display: "flex", gap: 4, flexWrap: "wrap" }}>
          {(own ? ["ALL", ...own.groups] : ["ALL", ...SIM_POSITIONS, ...SPECIALISTS]).map((k) => (
            <button key={k} onClick={() => { setPos(k); setSub(""); }} aria-pressed={pos === k} style={{
              border: "none", borderRadius: 999, padding: isMobile ? "6px 3px" : "5px 9px", cursor: "pointer", fontFamily: "inherit", fontSize: isMobile ? 10 : 11, fontWeight: 900,
              ...(isMobile ? { flex: "1 1 auto", minWidth: 0, whiteSpace: "nowrap", letterSpacing: "-0.02em" } : null),
              background: pos === k ? GOLD : "#1a2438", color: pos === k ? "#fff" : "#9fb0c8",
            }}>{own ? own.names[k] || k : isMobile && k === "EDGE" ? "ED" : k}</button>
          ))}
        </div>
      </div>
      {subTabs?.length > 1 && (
        <div role="tablist" aria-label={`${pos} positions`} style={{ display: "flex", gap: 6, padding: "8px 12px", borderBottom: "1px solid #1f2b42", background: "#0b1322" }}>
          {[["", `ALL ${own ? own.names[pos].toUpperCase() : pos}`], ...subTabs.map((k) => [k, k])].map(([k, text]) => (
            <button key={k || "all"} role="tab" aria-selected={sub === k} onClick={() => setSub(k)} style={subChip(sub === k)}>{text}</button>
          ))}
        </div>
      )}
      {rows.map((p) => {
        const label = gradeOf(p)?.label;
        return (
          <div key={p.id} className="wd-sim-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: isMobile ? "8px 10px" : "9px 14px", borderBottom: "1px solid #18233a" }}>
            <span style={{ width: 30, textAlign: "right", color: "#6f7f99", fontWeight: 900, fontSize: 13, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{p.rank}</span>
            {logoOf(p) ? <img src={logoOf(p)} alt="" style={{ width: 26, height: 26, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 26, flexShrink: 0 }} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              {/* Phones: one line a player, name and position; the logo says the
                  school, the name links to his page (user, 2026-12-21). */}
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, minWidth: 0, whiteSpace: "nowrap" }}>
                <PlayerLink className="wd-sim-plink" p={p} style={{ color: "#fff", fontWeight: 900, fontSize: 14, textDecoration: "none", textTransform: "uppercase", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{p.First} {p.Last}</PlayerLink>
                {isMobile && <span style={{ color: "#8b9bb4", fontSize: 12, fontWeight: 900, flexShrink: 0 }}>{p.Position}</span>}
              </div>
              {!isMobile && (
                <div style={{ color: "#8b9bb4", fontSize: 12, fontFamily: BODY, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.Position} · {p.School}{label ? ` · ${label}${p.mine ? " (yours)" : ""}` : ""}</div>
              )}
            </div>
            {onClock && <button className="wd-sim-draft" onClick={() => s.draft(p.id)} style={DRAFT_BTN}>DRAFT</button>}
          </div>
        );
      })}
      {rows.length === 0 && <div style={{ ...EMPTY, textAlign: "center" }}>No prospects match.</div>}
    </div>
  );
}

// War Room tab: the front office's picks for the team on the clock (engine
// warRoomFor) — the GM's (value first; or a trade down, or a trade up for
// his player, with a button to the Trades tab), the head coach's (needs
// first), then a coordinator's for the other side of the ball from the
// head coach's pick — or, at most once a draft, Davin McGavitt's
// joke pick from his favorite-players list in the coordinator's place: on
// the first of the user's picks after round 1 to win a DAVIN_CHANCE roll
// (seeded by the sim and the pick, so it stays put), and only while
// they're on the clock for it. The team's needs are listed under them.
const DAVIN_CHANCE = 0.05;
const SLOT_TAG = { GM: "GM", HC: "HEAD COACH", OC: "OC", DC: "DC" };
const SLOT_ACCENT = { GM: BLUE, HC: "#d6455d", OC: GOLD, DC: GOLD };

// Only ever for the user's own teams: their pick when they're on the
// clock, otherwise their next one coming up (from the board as it stands).
// onTrade: open the Trades tab (the GM's trade down).
function WarRoomTab({ s, data, isMobile, onTrade }) {
  const onPick = currentPick(s.sim);
  const pick = onPick && s.sim.userTeams.includes(onPick.owner)
    ? onPick
    : s.sim.picks.slice(s.sim.idx).find((p) => !p.future && s.sim.userTeams.includes(p.owner));
  const team = pick?.owner;
  const room = useMemo(() => (pick ? warRoomFor(s.sim, team, pick.overall) : null), [s.sim, team, pick]);
  const overall = pick?.overall;
  const rollFor = (n) => { let seed = (s.sim.seed ^ Math.imul(n, 2654435761)) | 0; return () => { const r = rngNext(seed); seed = r.seed; return r.value; }; };
  // Davin's one pick of the draft (its overall), or null.
  const davinAt = useMemo(() => s.sim.picks.find((p) => p.round > 1 && s.sim.userTeams.includes(p.owner) && rollFor(p.overall)() < DAVIN_CHANCE)?.overall ?? null,
    [s.sim.picks, s.sim.userTeams]); // eslint-disable-line react-hooks/exhaustive-deps
  const davinHere = !!team && overall === davinAt && pick === onPick && s.phase === "user";
  const davin = useMemo(() => {
    if (!davinHere) return null;
    const rand = rollFor(overall);
    rand();
    return davinSuggestion(team, { ...s.ctx, rand });
  }, [davinHere, team, overall]); // eslint-disable-line react-hooks/exhaustive-deps
  const legendSchool = useLegendSchool(davin?.legend.school, data);
  if (!pick) return <div style={EMPTY}>{onPick ? "You're out of picks in this draft." : "The draft's over."}</div>;
  const brand = brandOf(data, team);
  const upcoming = pick !== onPick;
  const staffNames = data.staff[team] || {};
  const onClock = s.phase === "user";
  const ctx = { nick: brand.Team || team, overall: pick.overall, round: pick.round, topNeed: room.topNeed, team, stars: data.stars };
  const staffCard = (c) => {
    const who = staffNames[c.slot]?.n;
    return (
      <SuggestionCard key={c.slot} tag={`${SLOT_TAG[c.slot]}${who ? ` ${who.toUpperCase()}` : ""}`} accent={SLOT_ACCENT[c.slot]} p={c.p} onClock={onClock} s={s}
        quote={{ text: c.agrees.length ? agreeLine(c, staffNames, ctx) : frontOfficeLine(c, ctx), by: { name: who || "", title: SLOT_TITLE[c.slot] } }}
        extra={onTrade && (c.tradeDown || c.tradeUp) ? <button onClick={onTrade} style={{ ...DRAFT_BTN, background: "#1a2438", color: "#fff", border: `1px solid ${BLUE}` }}>{c.tradeUp ? "TRADE UP" : "TRADE DOWN"}</button> : null} />
    );
  };
  // GM and head coach always; then the coordinator, or Davin in his place.
  const cards = [room.gm, room.hc].filter(Boolean).map(staffCard);
  if (davin) cards.push(<DavinCard key="davin" davin={davin} school={legendSchool} />);
  else if (room.coordinator) cards.push(staffCard(room.coordinator));

  return (
    <div>
      {/* Which pick these are for — unless it's the one on the clock now (the stage says it). */}
      {(isMobile || upcoming || s.phase !== "user") && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: "1px solid #1f2b42" }}>
          <TeamLogo brand={brand} team={team} size={24} />
          <span style={{ color: "#fff", fontWeight: 900, fontSize: 12, letterSpacing: "0.12em" }}>{upcoming ? "YOUR NEXT PICK" : "YOUR PICK"} · NO. {pick.overall}</span>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))", gap: 10, padding: 12 }}>
        {cards}
        {!cards.length && <div style={EMPTY}>Nothing left to suggest.</div>}
      </div>
      <FanPicks s={s} data={data} team={team} overall={pick.overall} nick={brand.Team || team} onClock={onClock} isMobile={isMobile} />
      <TeamNeedsList needs={room.needs} />
    </div>
  );
}

// Fan picks, under the staff's (user, 2026-12-11): who users take at this
// pick in the Draft Sim — as this team when enough of its fans have been
// here (FAN_MIN picks), else as anyone — the ones still on the board, with
// any of the fans' favorites already gone noted. compSnapshots/simSlots_{year}
// (utils/draftSim/insights.js buildSimSlots, rebuilt every 3 hours); not for
// re-drafts or dynasty drafts.
const FAN_MIN = 8;
const FAN_SHOW = 3;
const slotDocs = {};
const loadSlots = (year) => (slotDocs[year] = slotDocs[year] || getSiteSnapshot(simSlotsDoc(year)).catch(() => null));
function FanPicks({ s, data, team, overall, nick, onClock, isMobile }) {
  const year = String(data.year || "");
  const on = SIM_YEARS.includes(year) && !data.dynasty;
  const [doc, setDoc] = useState(null);
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    loadSlots(year).then((d) => live && setDoc(d));
    return () => { live = false; };
  }, [on, year]);
  const slot = doc?.slots?.[overall];
  const view = useMemo(() => {
    if (!slot) return null;
    const mine = slot.team === team && slot.tOf >= FAN_MIN;
    const list = mine ? slot.t : slot.a;
    const of = mine ? slot.tOf : slot.aOf;
    const byId = Object.fromEntries(s.sim.board.map((p) => [p.id, p]));
    const rows = list.map((x) => ({ ...x, p: byId[x.id], share: Math.round((100 * x.n) / of) })).filter((x) => x.p && x.share > 0);
    const open = rows.filter((x) => !s.sim.taken[x.id]).slice(0, FAN_SHOW);
    const top = rows[0];
    const gone = top && s.sim.taken[top.id] ? top : null;
    return { mine, of, open, gone };
  }, [slot, team, s.sim.board, s.sim.taken]);
  if (!view || (!view.open.length && !view.gone)) return null;
  const best = view.open[0]?.share || 1;
  return (
    <div style={{ padding: "0 12px 14px" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap", margin: "2px 2px 8px" }}>
        <span style={{ color: "#8b9bb4", fontSize: 10, fontWeight: 900, letterSpacing: "0.14em" }}>FAN PICKS</span>
        <span style={{ color: "#6f7f99", fontSize: 11, fontWeight: 800, fontFamily: BODY }}>
          {view.mine ? `What ${nick} fans take at No. ${overall}` : `What fans take around No. ${overall}`} · {view.of.toLocaleString()} picks, all time
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {view.open.map(({ p, share }, i) => (
          <div key={p.id} style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, padding: isMobile ? "8px 10px" : "8px 12px", borderRadius: 10, overflow: "hidden",
            background: "#121c2f", border: `1px solid ${i === 0 ? "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.45)" : "#1f2b42"}` }}>
            {/* The share, as a fill behind the row. */}
            <span aria-hidden style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.max(4, (100 * share) / best) * 0.55}%`, background: i === 0 ? "linear-gradient(90deg, rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.22), rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.04))" : "linear-gradient(90deg, rgba(120,150,200,0.14), rgba(120,150,200,0.02))", pointerEvents: "none" }} />
            <span style={{ position: "relative", width: 16, color: i === 0 ? GOLD : "#6f7f99", fontWeight: 900, fontSize: 14, textAlign: "center" }}>{i + 1}</span>
            {logoOf(p) ? <img src={logoOf(p)} alt="" style={{ position: "relative", width: 28, height: 28, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 28 }} />}
            <span style={{ position: "relative", flex: 1, minWidth: 0 }}>
              <PlayerLink className="wd-sim-plink" p={p} style={{ display: "block", color: "#fff", fontWeight: 900, fontSize: 14, textTransform: "uppercase", textDecoration: "none", lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.First} {p.Last}</PlayerLink>
              <span style={{ display: "block", color: "#8b9bb4", fontSize: 11, fontWeight: 800, textTransform: "uppercase", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.Position} {p.School} · Board #{p.rank}</span>
            </span>
            <span style={{ position: "relative", textAlign: "right", flexShrink: 0 }}>
              <span style={{ display: "block", color: i === 0 ? GOLD : "#fff", fontWeight: 900, fontSize: 18, lineHeight: 1 }}>{share}%</span>
              <span style={{ display: "block", color: "#6f7f99", fontSize: 9, fontWeight: 900, letterSpacing: "0.1em", marginTop: 2 }}>OF FANS</span>
            </span>
            {onClock && <button className="wd-sim-draft" onClick={() => s.draft(p.id)} style={{ ...DRAFT_BTN, position: "relative", flexShrink: 0 }}>DRAFT</button>}
          </div>
        ))}
      </div>
      {view.gone && (
        <div style={{ color: "#8b9bb4", fontSize: 11.5, fontWeight: 700, fontFamily: BODY, margin: "8px 2px 0" }}>
          The fans&apos; top choice here, <b style={{ color: "#dbe4f0" }}>{view.gone.p.First} {view.gone.p.Last}</b> ({view.gone.share}%), is already off the board.
        </div>
      )}
    </div>
  );
}

// The team's needs under the war room's picks, a section for each need
// strength (most urgent first) with its needs as chips underneath — each
// under its strongest label, any weaker ones beside its name, its note on
// hover, a check once it's been drafted for.
function TeamNeedsList({ needs }) {
  const sections = NEED_LABELS.map((label) => ({ label, needs: needs.filter((n) => n.labels[0] === label) })).filter((x) => x.needs.length);
  return (
    <div style={{ padding: "0 12px 12px" }}>
      <div style={{ color: "#8b9bb4", fontSize: 10, fontWeight: 900, letterSpacing: "0.14em", margin: "2px 2px 8px" }}>TEAM NEEDS</div>
      {!needs.length && <div style={{ color: "#6f7f99", fontSize: 12, fontFamily: BODY }}>No needs listed — this roster&apos;s set.</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {sections.map(({ label, needs: list }) => (
          <div key={label}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, color: needColor(label), fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", margin: "0 2px 5px" }}>
              <span style={{ width: 6, height: 6, borderRadius: 999, background: needColor(label) }} />
              {label}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {list.map((n) => (
                <span key={n.key} title={n.note || undefined} style={{
                  display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 999, fontSize: 11, fontWeight: 800,
                  background: n.filled ? "rgba(63,185,80,0.12)" : "#121c2f", border: `1px solid ${n.filled ? "#2f6b3a" : "#1f2b42"}`, color: n.filled ? "#7ee08a" : "#dbe4f0",
                }}>
                  {n.filled && <span>✓</span>}
                  <span style={{ fontWeight: 900, textDecoration: n.filled ? "line-through" : "none" }}>{needName(n.key)}</span>
                  {n.labels.length > 1 && <span style={{ color: n.filled ? "#7ee08a" : "#8b9bb4", fontWeight: 800 }}>+ {n.labels.slice(1).join(" + ")}</span>}
                  {n.count && !n.filled && <span style={{ color: "#8b9bb4", fontWeight: 800 }}>{n.count.filled} of {n.count.of}</span>}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
const needColor = (label) => ({ "Upgrade Needed": "#ff8a9a", "Expiring Contract": "#ffa94d", "Aging Talent": "#b197fc", "Upgrade Wanted": GOLD, "Depth Needed": "#74c0fc", "Crowded Room": "#63e6be" }[label] || "#8b9bb4");

// A team need, as the cards say it: "Cornerback (Upgrade Needed)".
const needLine = (n) => `${needName(n.key)} (${n.label})${n.note ? ` — ${n.note}` : ""}`;

// The war room's reaction to the user's pick, on the War Room tab for a while after it —
// it takes over the tab (Console REACTION_MS): one staffer's
// word (reactionFor), big, over a breakdown of the pick (pickBreakdown). A
// pick that makes sense is a celebration (team-colored confetti); one that
// doesn't (ev.oddity) gets a quiet room. ev: the pick event — its `room`
// and `oddity` from useDraftSim withRoom.
function WarRoomReaction({ ev, data, isMobile, onClose }) {
  const brand = brandOf(data, ev.team);
  const { c1, c2 } = colors(brand);
  const accent = readableOn(c1, "#121c2f");
  const p = ev.prospect;
  const party = !ev.oddity;
  const ctx = { team: ev.team, stars: data.stars, overall: ev.pick.overall, round: ev.pick.round };
  const { slot, text } = reactionFor(ev, ctx);
  const who = (data.staff[ev.team] || {})[slot]?.n;
  const schoolLogo = logoOf(p);
  return (
    <div className="wd-sim-pop" style={{
      position: "relative", overflow: "hidden", margin: isMobile ? 10 : 12, borderRadius: 14, padding: isMobile ? 14 : 20,
      border: `1px solid ${party ? accent : "#2a3650"}`,
      background: party ? `linear-gradient(135deg, ${c1}55 0%, #121c2f 55%, ${c2}33 100%)` : "#111a2b",
    }}>
      {party && <Confetti palette={[c1, c2]} />}
      <button onClick={onClose} aria-label="Close" style={{ position: "absolute", top: 8, right: 8, zIndex: 1, border: "none", background: "rgba(0,0,0,0.35)", color: "#c9d4e5", width: 28, height: 28, borderRadius: 999, cursor: "pointer", fontSize: 14, lineHeight: 1 }}>✕</button>
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 10 }}>
        <TeamLogo brand={brand} team={ev.team} size={isMobile ? 30 : 38} />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", color: party ? accent : "#8b9bb4", fontSize: 11, fontWeight: 900, letterSpacing: "0.16em" }}>THE WAR ROOM · RD {ev.pick.round} · NO. {ev.pick.overall}</span>
          <span style={{ display: "block", color: "#fff", fontSize: isMobile ? 20 : 26, fontWeight: 900, letterSpacing: "0.02em", lineHeight: 1.05 }}>
            {headlineFor(ev, brand)}
          </span>
        </span>
      </div>
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 14, marginTop: isMobile ? 14 : 18 }}>
        {schoolLogo && <img src={schoolLogo} alt="" style={{ width: isMobile ? 54 : 72, height: isMobile ? 54 : 72, objectFit: "contain", flexShrink: 0 }} />}
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", color: "#c9d4e5", fontSize: isMobile ? 13 : 15, fontWeight: 900, textTransform: "uppercase" }}>{p.First}</span>
          <span style={{ display: "block", color: "#fff", fontSize: isMobile ? 28 : 40, fontWeight: 900, textTransform: "uppercase", lineHeight: 1, overflowWrap: "anywhere" }}>{p.Last}</span>
          <span style={{ display: "block", color: "#9fb0c8", fontSize: 12, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>{p.Position} · {p.School}</span>
        </span>
      </div>
      <blockquote className="wd-sim-pop" style={{
        position: "relative", animationDelay: "0.35s", margin: `${isMobile ? 14 : 18}px 0 0`, padding: isMobile ? "12px 14px" : "14px 18px",
        borderLeft: `4px solid ${SLOT_ACCENT[slot]}`, background: "rgba(0,0,0,0.28)", borderRadius: "0 12px 12px 0",
      }}>
        <span style={{ display: "block", color: "#fff", fontSize: isMobile ? 17 : 21, fontFamily: BODY, fontStyle: "italic", fontWeight: 600, lineHeight: 1.35 }}>“{text}”</span>
        <span style={{ display: "block", color: "#9fb0c8", fontSize: 12, fontWeight: 800, marginTop: 8 }}>— {who ? `${who}, ${SLOT_TITLE[slot]}` : SLOT_TITLE[slot]}</span>
      </blockquote>
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, minmax(0, 1fr))", gap: 8, marginTop: 14 }}>
        {pickBreakdown(ev).map((t, i) => (
          <div key={t.label} className="wd-sim-pop" style={{ animationDelay: `${0.6 + i * 0.12}s`, background: "rgba(0,0,0,0.3)", border: `1px solid ${t.tone}55`, borderRadius: 10, padding: "9px 11px", minWidth: 0 }}>
            <span style={{ display: "block", color: "#8b9bb4", fontSize: 10, fontWeight: 900, letterSpacing: "0.14em" }}>{t.label}</span>
            <span style={{ display: "block", color: t.tone, fontSize: isMobile ? 15 : 17, fontWeight: 900, marginTop: 3 }}>{t.value}</span>
            <span style={{ display: "block", color: "#9fb0c8", fontSize: 11, fontFamily: BODY, marginTop: 2, lineHeight: 1.3 }}>{t.note}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// The reaction's headline: "get their man" only when two or more of the
// staff had him; one staffer's own guy, his; else the pick is just in —
// or, when it makes no sense, a quiet room.
function headlineFor(ev, brand) {
  if (ev.oddity) return "THE ROOM GOES QUIET";
  const fans = ["GM", "HC", "OC", "DC"].filter((k) => ev.room?.[k] === ev.prospect.id);
  if (fans.length >= 2) return `THE ${(brand.Team || ev.team).toUpperCase()} GET THEIR MAN`;
  if (fans.length === 1) return `THE ${SLOT_TAG[fans[0]]} GETS HIS GUY`;
  return "THE PICK IS IN";
}

// Confetti falling through the celebration — none for reduced motion (SIM_CSS).
const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100, delay: ((i * 13) % 20) / 10, dur: 2.2 + ((i * 7) % 10) / 6, size: 6 + (i % 4) * 2, round: i % 3 === 0,
}));
function Confetti({ palette }) {
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
      {CONFETTI.map((b, i) => (
        <span key={i} className="wd-sim-confetti" style={{
          left: `${b.left}%`, width: b.size, height: b.round ? b.size : b.size * 0.45, background: palette[i % palette.length],
          borderRadius: b.round ? 999 : 2, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`,
        }} />
      ))}
    </div>
  );
}

// The pick, broken down → [{ label, value, note, tone }]: his value against
// the board, the need he fills (or doesn't), where he went at his position
// (or why the room's quiet), and how he fits the staff's draft history.
const TONE = { good: "#3fb950", ok: GOLD_HEX, bad: "#ff7b72", flat: "#c9d4e5" };
const BIG_NEEDS = ["Upgrade Needed", "Expiring Contract", "Aging Talent", "Upgrade Wanted"];
const ordinal = (n) => `${n}${(n % 100 >= 11 && n % 100 <= 13) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th")}`;
function pickBreakdown(ev) {
  const p = ev.prospect;
  const pos = POS_WORD[p.Position] || p.Position;
  const v = ev.value;
  const value = SPECIALISTS.includes(p.Position)
    ? { value: `${p.Position}`, note: `A ${pos} — off the main board.`, tone: TONE.flat }
    : v >= 5 ? { value: `+${v} value`, note: `Board #${p.rank}, still there at No. ${ev.pick.overall}.`, tone: TONE.good }
    : v >= 0 ? { value: v ? `+${v} value` : "Right on it", note: `Board #${p.rank} — about where he goes.`, tone: TONE.good }
    : v > -5 ? { value: "Fair value", note: `Board #${p.rank} — about where he goes.`, tone: TONE.good }
    : v > -10 ? { value: `${-v}-spot reach`, note: `Board #${p.rank} — a little early.`, tone: TONE.ok }
    : { value: `${-v}-spot reach`, note: `Board #${p.rank} — well ahead of the board.`, tone: TONE.bad };
  const n = ev.need;
  const need = !n ? { value: "Best available", note: `No listed need at ${pos}.`, tone: TONE.flat }
    : n.label === "Crowded Room" ? { value: "Crowded room", note: `Already deep at ${needName(n.key)}.`, tone: TONE.bad }
    : { value: needName(n.key), note: `Fills a need: ${n.label}.`, tone: BIG_NEEDS.includes(n.label) ? TONE.good : TONE.ok };
  const room = ev.oddity === "secondQb" ? { label: "QB ROOM", value: "2nd QB", note: "Already took one this draft.", tone: TONE.bad }
    : ev.oddity === "qbRoom" ? { label: "QB ROOM", value: "Room's full", note: "The starter's already in place.", tone: TONE.bad }
    : ev.oddity === "repeat" ? { label: "POSITION", value: "Back to back", note: "Same position as the last pick.", tone: TONE.bad }
    : { label: "POSITION", value: `${ordinal(ev.positionOrdinal || 1)} ${p.Position}`, note: "Off the board in this draft.", tone: TONE.flat };
  const fit = Math.round(ev.fit?.s || 0);
  const staff = fit >= 60 ? { value: `${fit} fit`, note: "Matches who this staff has drafted.", tone: fit >= 80 ? TONE.good : TONE.ok }
    : { value: "New profile", note: "Not this staff's usual type.", tone: TONE.flat };
  return [{ label: "VALUE", ...value }, { label: "NEED", ...need }, room, { label: "STAFF FIT", ...staff }];
}

// Who speaks up about the user's pick, and what he says → { slot, text }.
// A pick that makes no sense (ev.oddity) gets the room's honest, puzzled
// word — the GM on a reach or a quarterback room he's already paid for,
// the head coach on a second quarterback or a crowded room, the pick's
// coordinator on doubling up. Otherwise it's a good day: the staffer who
// had him (over the moon), else the head coach on a need he fills or a
// star he helps, the GM on value, the coordinator on his side of the ball.
const ODD_SPEAKER = { secondQb: "HC", qbRoom: "GM", offBoard: "GM", repeat: "side", crowded: "HC" };
const ODD_LINES = {
  secondQb: ["…We just took a quarterback. Are we starting two of them?", "Another quarterback? I'll be honest, I didn't see that coming. We'll figure it out.", "Two quarterbacks. Okay. That's going to be an interesting meeting room."],
  qbRoom: ["We have our quarterback. I'm not sure what this one does for us.", "I'm going to need somebody to explain this one to me. We're set at quarterback."],
  offBoard: ["{last}? I had to look him up. Hopefully we know something nobody else does.", "That's… a bold one. Nobody had {last} anywhere near here.", "Well, nobody's going to say we followed the board. {last}, everybody."],
  repeat: ["Another {pos}? We just took one. I guess they can compete for it.", "Two {plural} in a row. I hope someone has a plan for the depth chart.", "Okay, so we really like {plural}. Noted."],
  crowded: ["We're already deep at {pos}. Not where I'd have gone, but we'll find him a role.", "That room's crowded already. {last} is going to have to fight for snaps."],
};
// "lineman" → "linemen", everything else takes an s.
const pluralOf = (word) => (/man$/.test(word) ? word.replace(/man$/, "men") : `${word}s`);
function reactionFor(ev, ctx) {
  const p = ev.prospect;
  const n = ev.pick.overall;
  const pos = POS_WORD[p.Position] || p.Position;
  const fill = (lines, slot) => lines[(p.rank + n + slot.length) % lines.length]
    .replace(/\{name\}/g, `${p.First} ${p.Last}`).replace(/\{last\}/g, p.Last).replace(/\{n\}/g, n)
    .replace(/\{pos\}/g, pos).replace(/\{plural\}/g, pluralOf(pos));
  const side = sideOf(p.Position) || "GM";
  if (ev.oddity) {
    const slot = ODD_SPEAKER[ev.oddity] === "side" ? side : ODD_SPEAKER[ev.oddity];
    return { slot, text: fill(ODD_LINES[ev.oddity], slot) };
  }
  const room = ev.room || {};
  const fan = ["GM", "HC", "OC", "DC"].find((k) => room[k] === p.id);
  if (fan) {
    return { slot: fan, text: fill(fan === "GM"
      ? ["That's the one I wanted. {last} was the top name on our board.", "Exactly who I had circled. {name} at No. {n} — great pick.", "{last} was my guy from the start. Couldn't be happier."]
      : ["That's my guy! I've been pounding the table for {last} all week.", "Yes! {last} was my pick. Can't wait to get him in the building.", "We got him! {last} is exactly what I wanted."], fan) };
  }
  const need = ev.need && ev.need.label !== "Crowded Room" ? ev.need : null;
  const star = starLine({ p }, ctx);
  if (star) return { slot: "HC", text: `Love it. ${star}` };
  if (need) return { slot: "HC", text: `${needPhrase(needGroup(need.key), p) || `We needed a ${needWord(need.key)}.`} ${p.Last} checks that box. Love the pick.` };
  if (ev.value >= 5) return { slot: "GM", text: fill(["Getting {name} at No. {n}? That's a steal.", "{last} should've been gone already. Great value at No. {n}."], "GM") };
  if (ev.value >= 0) return { slot: "GM", text: fill(["{name} at No. {n} is right where he should go. Good, solid pick.", "Fair value, good player. I like {last} at No. {n}."], "GM") };
  if (side !== "GM") return { slot: side, text: fill(["{last} is going to make my job a lot easier. I'll take him.", "I've got plans for {last} already. We'll get him going."], side) };
  return { slot: "GM", text: fill(["A little early for {last} maybe, but we had conviction. He wasn't making it to our next pick."], "GM") };
}

// A suggestion: its label, the player, and the front office's word on him
// (quote: { text, by: { name, title } }) — the label and the quote say why.
// extra: another button beside Draft (the GM's Trade Down).
function SuggestionCard({ tag, accent, p, onClock, s, quote, extra = null }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, background: "#121c2f", border: "1px solid #1f2b42", borderTop: `3px solid ${accent}`, borderRadius: 12, padding: 12, minWidth: 0 }}>
      <span style={{ alignSelf: "flex-start", background: accent, color: accent === GOLD ? "#111" : "#fff", borderRadius: 6, padding: "2px 8px", fontSize: 10, fontWeight: 900, letterSpacing: "0.1em", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tag}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
        {logoOf(p) ? <img src={logoOf(p)} alt="" style={{ width: 34, height: 34, objectFit: "contain", flexShrink: 0 }} /> : null}
        <span style={{ minWidth: 0 }}>
          <PlayerLink className="wd-sim-plink" p={p} style={{ display: "block", color: "#fff", fontWeight: 900, fontSize: 15, textTransform: "uppercase", textDecoration: "none", lineHeight: 1.1 }}>{p.First} {p.Last}</PlayerLink>
          <span style={{ display: "block", color: "#8b9bb4", fontSize: 11, fontWeight: 800, textTransform: "uppercase", marginTop: 2 }}>{p.Position} {p.School} · Board #{p.rank}</span>
        </span>
      </div>
      {quote && (
        <blockquote style={{ margin: 0, padding: "6px 10px", borderLeft: `3px solid ${accent}`, background: "rgba(255,255,255,0.04)", borderRadius: "0 8px 8px 0" }}>
          <span style={{ display: "block", color: "#fff", fontSize: 13, fontFamily: BODY, fontStyle: "italic", lineHeight: 1.4 }}>“{quote.text}”</span>
          <span style={{ display: "block", color: "#8b9bb4", fontSize: 11, fontWeight: 800, marginTop: 3 }}>— {quote.by.name ? `${quote.by.name}, ${quote.by.title}` : quote.by.title}</span>
        </blockquote>
      )}
      <span style={{ flex: 1 }} />
      {(onClock || extra) && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {onClock && <button className="wd-sim-draft" onClick={() => s.draft(p.id)} style={DRAFT_BTN}>DRAFT</button>}
          {extra}
        </div>
      )}
    </div>
  );
}

// A favorite's school branding: one of the admin's other schools, an NFL
// team (by full name — "New York Jets"), else the real school's doc →
// { logo, color } (logo dark-ready).
const nflByName = Object.fromEntries(Object.entries(NFL_TEAMS).map(([abbr, n]) => [n, abbr]));
function useLegendSchool(name, data) {
  const other = name ? otherSchools().find((o) => o.name === name) : null;
  const nfl = name ? nflByName[name] : null;
  const docs = useSchools(name && !other && !nfl ? [name] : []);
  if (!name) return null;
  if (other) return { logo: other.logo || "", color: other.color1 || "" };
  if (nfl) { const b = brandOf(data, nfl); return { logo: b.LogoDark || b.Logo1 || "", color: b.Color1 || "" }; }
  const d = docs[name];
  return d ? { logo: d.LogoBlack || d.LogoDark || d.Logo1 || "", color: d.Color1 || "" } : { logo: "", color: "" };
}

function DavinCard({ davin, school }) {
  const { analyst, legend, pos, text } = davin;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, background: "#141a2e", border: "1px dashed #4b3a7a", borderTop: `3px solid ${analyst.color}`, borderRadius: 12, padding: 12, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
        <Avatar analyst={analyst} size={22} />
        <span style={{ background: analyst.color, color: "#fff", borderRadius: 6, padding: "2px 8px", fontSize: 10, fontWeight: 900, letterSpacing: "0.1em" }}>DAVIN&apos;S PICK</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
        {school?.logo ? <img src={school.logo} alt="" style={{ width: 34, height: 34, objectFit: "contain", flexShrink: 0 }} /> : null}
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", color: "#fff", fontWeight: 900, fontSize: 15, textTransform: "uppercase", lineHeight: 1.1 }}>{legend.name}</span>
          <span style={{ display: "block", color: "#8b9bb4", fontSize: 11, fontWeight: 800, textTransform: "uppercase", marginTop: 2 }}>{pos}{legend.school ? ` ${legend.school}` : ""}</span>
        </span>
      </div>
      <div style={{ color: "#c9d4e5", fontSize: 12, fontFamily: BODY, lineHeight: 1.45, flex: 1, fontStyle: "italic" }}>&ldquo;{text}&rdquo;</div>
      <span style={{ alignSelf: "flex-start", color: "#8b7fb8", fontSize: 10, fontWeight: 900, letterSpacing: "0.1em" }}>NOT IN THIS DRAFT</span>
    </div>
  );
}

// Roster tab: a team's current roster by position group, in the team
// page's Depth Chart order (utils/nflRoster.js), with the rookies it's
// drafted in this sim slotted into their groups — and, in a sim carried
// over from last year's (data.prior — weeklyMock.js carryOverData), the
// players it took in that one. Follows the team on the
// clock until another team is picked. A Roster | Stats switch shows the
// team's season instead (TeamStatsPanel — a stat page with its own tabs:
// team vs. opponents, then every player by category; ESPN).
const rosterCache = {};
const loadRoster = (team) => rosterCache[team] || (rosterCache[team] = Promise.all([
  fetchEspnRoster(team),
  fetchDepthOrder(team).catch(() => []),
]).catch((e) => { delete rosterCache[team]; throw e; }));

// udfa: { [team]: [{ id, amount }] } — the UDFA Frenzy's signings
// (UdfaFrenzy.jsx), in each room beside the draft picks.
// cols: chips a row (default 2 on a phone, 3 on desktop).
export function RosterTab({ s, data, isMobile, udfa = null, cols = null }) {
  const onClock = currentPick(s.sim)?.owner;
  const [chosen, setChosen] = useState(null);
  const [view, setView] = useState("roster");
  // The user's own team by default (not whoever's on the clock) — in Mock
  // Draft mode, the team on the clock, a pick from the list holding only
  // until the next pick's up.
  // Controlling several teams (all 32, say) follows the clock too, whenever
  // one of them is up.
  const follow = s.quick || (s.sim.userTeams.length > 1 && s.sim.userTeams.includes(onClock));
  useEffect(() => { if (follow) setChosen(null); }, [follow, onClock]);
  const team = chosen || (follow ? onClock : s.sim.userTeams[0]) || onClock || leagueOf(data).teams[0];
  const brand = brandOf(data, team);
  const [loaded, setLoaded] = useState({});
  const load = data.roster?.load || loadRoster;
  useEffect(() => {
    if (loaded[team]) return undefined;
    let live = true;
    load(team)
      .then(([roster, order]) => live && setLoaded((m) => ({ ...m, [team]: { roster, order } })))
      .catch(() => live && setLoaded((m) => ({ ...m, [team]: { roster: [], order: [], failed: true } })));
    return () => { live = false; };
  }, [team, loaded, load]);
  const got = loaded[team];
  // Each pick goes into his own room — a DB with a sub-position under
  // Cornerbacks or Safeties, an OL under the line by his.
  const rookies = s.sim.picks.filter((p) => p.owner === team && p.selection).map((p) => {
    const pl = s.sim.byId[p.selection];
    return { id: `sim-${pl.id}`, fullName: `${pl.First} ${pl.Last}`, position: subsOf(pl)[0] || pl.Position, rosterStatus: "active", rookie: p, prospect: pl };
  });
  const prior = (data.prior?.picks || []).filter((p) => p.owner === team && p.player).map((p) => ({
    id: `prior-${p.player.id}`, fullName: `${p.player.First} ${p.player.Last}`, position: subsOf(p.player)[0] || p.player.Position,
    rosterStatus: "active", rookie: p, prospect: p.player, priorYear: data.prior.year,
  }));
  const udfas = (udfa?.[team] || []).map(({ id, amount }) => {
    const pl = s.sim.byId[id];
    return { id: `udfa-${id}`, fullName: `${pl.First} ${pl.Last}`, position: subsOf(pl)[0] || pl.Position, rosterStatus: "active", udfa: amount, prospect: pl };
  });
  const groups = got ? (data.roster?.group || groupRoster)([...got.roster, ...prior, ...rookies, ...udfas], got.order) : null;
  const look = colors(brand);
  const nameOf = (t) => (brandOf(data, t).Team ? `${brandOf(data, t).City || ""} ${brandOf(data, t).Team}`.trim() : t);
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: "1px solid #1f2b42", flexWrap: "wrap" }}>
        <TeamLogo brand={brand} team={team} size={24} />
        <span style={{ color: "#fff", fontWeight: 900, fontSize: 12, letterSpacing: "0.12em" }}>{(brand.Team || team).toUpperCase()}</span>
        {!data.hoops && <span role="tablist" style={{ display: "inline-flex", gap: 2, padding: 2, borderRadius: 999, background: "#0b1322", border: "1px solid #24324d" }}>
          {[["roster", "ROSTER"], ["stats", "STATS"]].map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} style={{
              border: "none", cursor: "pointer", borderRadius: 999, padding: "4px 11px", fontSize: 11, fontWeight: 900, letterSpacing: "0.1em",
              background: view === k ? GOLD : "transparent", color: view === k ? "#111" : "#c9d4e5",
            }}>{label}</button>
          ))}
        </span>}
        {view === "roster" && prior.length > 0 && <span style={{ color: PRIOR, fontSize: 11, fontWeight: 900, letterSpacing: "0.08em" }}>+{prior.length} FROM {data.prior.year}</span>}
        {view === "roster" && rookies.length > 0 && <span style={{ color: GOLD, fontSize: 11, fontWeight: 900, letterSpacing: "0.08em" }}>+{rookies.length} DRAFTED</span>}
        {view === "roster" && udfas.length > 0 && <span style={{ color: UDFA_HUE, fontSize: 11, fontWeight: 900, letterSpacing: "0.08em" }}>+{udfas.length} UDFA</span>}
        <select value={team} onChange={(e) => setChosen(e.target.value)} aria-label="Team" style={{ ...selectStyle, marginLeft: "auto", padding: "5px 10px", fontSize: 12 }}>
          {leagueOf(data).teams.map((t) => <option key={t} value={t}>{nameOf(t)}{s.sim.userTeams.includes(t) ? " (your team)" : t === onClock ? " (on the clock)" : ""}</option>)}
        </select>
      </div>
      {view === "stats" ? <TeamStatsPanel team={team} teamName={brand.Team || team} c1={look.c1} />
        : !got ? <div style={EMPTY}>Loading roster…</div>
        : got.failed || !Object.keys(groups).length ? <div style={EMPTY}>Roster unavailable.</div>
        : Object.entries(groups).map(([group, players]) => (
          <div key={group} style={{ padding: "10px 14px", borderBottom: "1px solid #18233a" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
              <span style={{ color: "#c9d4e5", fontWeight: 900, fontSize: 11, letterSpacing: "0.14em" }}>{group.toUpperCase()}</span>
              <span style={{ color: "#6f7f99", fontWeight: 900, fontSize: 11 }}>{players.length}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols || (isMobile ? 2 : 3)}, minmax(0, 1fr))`, gap: 6 }}>
              {players.map((pl) => <RosterChip key={pl.id} pl={pl} c1={look.c1} year={data.year} />)}
            </div>
          </div>
        ))}
    </div>
  );
}

const ROSTER_TAGS = { reserve: "IR", suspended: "SUSP", ps: "PS" };
// Last year's picks in a carried-over sim, apart from this draft's (gold).
const PRIOR = "#58a6ff";
// UDFA Frenzy signings.
const UDFA_HUE = "#3fb950";
const udfaMoney = (n) => `$${Math.round(n / 1000)}K`;
function RosterChip({ pl, c1, year }) {
  if (pl.udfa != null) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "6px 9px", borderRadius: 10, minWidth: 0, background: "rgba(63,185,80,0.12)", border: `1px solid ${UDFA_HUE}`, borderLeft: `3px solid ${UDFA_HUE}` }}>
        <span style={{ minWidth: 0, flex: 1 }}>
          <span style={{ display: "block", color: "#fff", fontSize: 12, fontWeight: 900, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pl.fullName}</span>
          <span style={{ display: "block", color: UDFA_HUE, fontSize: 10, fontWeight: 800, fontFamily: BODY, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{udfaMoney(pl.udfa)} · {pl.prospect.School}</span>
        </span>
        <span style={{ flexShrink: 0, borderRadius: 5, padding: "1px 5px", fontSize: 9, fontWeight: 900, letterSpacing: "0.08em", background: UDFA_HUE, color: "#111" }}>UDFA</span>
      </div>
    );
  }
  const r = pl.rookie;
  const hue = pl.priorYear ? PRIOR : GOLD;
  const tag = ROSTER_TAGS[pl.rosterStatus];
  const exp = pl.experience === 0 ? "Rookie" : pl.experience != null ? `${pl.experience} yr${pl.experience === 1 ? "" : "s"}` : null;
  const sub = r
    ? `R${r.round} · No. ${r.overall} · ${pl.prospect.School}`
    : [pl.jersey && `#${pl.jersey}`, pl.position, exp].filter(Boolean).join(" · ");
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 7, padding: "6px 9px", borderRadius: 10, minWidth: 0,
      background: r ? (pl.priorYear ? "rgba(88,166,255,0.12)" : "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.12)") : "#121c2f", border: `1px solid ${r ? hue : "#1a2640"}`,
      borderLeft: `3px solid ${r ? hue : c1}`, opacity: tag ? 0.6 : 1,
    }}>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "block", color: "#fff", fontSize: 12, fontWeight: 900, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pl.fullName}</span>
        <span style={{ display: "block", color: r ? hue : "#8b9bb4", fontSize: 10, fontWeight: 800, fontFamily: BODY, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</span>
      </span>
      {(r || tag) && <span style={{ flexShrink: 0, borderRadius: 5, padding: "1px 5px", fontSize: 9, fontWeight: 900, letterSpacing: "0.08em", background: r ? hue : "#2a3550", color: r ? "#111" : "#c9d4e5" }}>{r ? `${pl.priorYear || year} DRAFT PICK` : tag}</span>}
    </div>
  );
}

// Next year's picks by round only — and whose they were, when it's not the
// team's own ("2028 R1 · via LV").
const pickLabel = (p) => (p.future ? `${pickName(p)}${p.original && p.original !== p.owner ? ` · via ${p.original}` : ""}` : `R${p.round} · No. ${p.overall}`);

// A pick, as the trade console shows it (on: the side coming to the user).
const dealLabel = { color: "#8b9bb4", fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", whiteSpace: "nowrap" };
const PickChip = ({ p, on = false }) => (
  <span style={{ display: "inline-flex", alignItems: "center", padding: "5px 9px", borderRadius: 8, fontFamily: BODY, fontSize: 12, fontWeight: 800,
    background: on ? GOLD : "#0b1322", color: on ? "#111" : "#dbe4f0", border: `1px solid ${on ? GOLD : "#24324d"}` }}>{p ? pickLabel(p) : "—"}</span>
);

// How badly a team wants the user's pick on the clock (engine interestOf /
// pickInterest) — on its offers and when the user calls it.
const INTEREST = {
  eager: { tag: "WANTS YOUR PICK", color: "#3fb950", text: "We really want to get up to No. {n}. We'll make it worth your while." },
  interested: { tag: "INTERESTED", color: GOLD, text: "We'd move up to No. {n} for the right price." },
  cool: { tag: "LUKEWARM", color: "#8b9bb4", text: "We're not looking to move up to No. {n} — you'd have to make it a bargain." },
};

// What the team on the clock says about dealing its pick (engine pickStance).
const STANCE = {
  back: { tag: "OPEN TO MOVING BACK", color: "#3fb950", text: "We'd move back. There's nobody here we have to have — make us an offer." },
  locked: { tag: "STAYING PUT", color: "#c8102e", text: "We want to stay put. It will take a lot to move us off this pick." },
  open: { tag: "LISTENING", color: GOLD, text: "We like where we're at, but we'll listen if the price is right." },
  movedUp: { tag: "NOT MOVING BACK", color: "#8b9bb4", text: "We just traded up to get here. We're not moving back down." },
};

// The trade meter: how close the deal is to a yes (engine evaluateProposal —
// what the user sends against the partner's price). No chart points, just a
// bar and the partner's mood, so it reads like a phone call, not a calculator.
const METER = [
  { at: 0.5, tag: "NOT CLOSE", color: "#c8102e" },
  { at: 0.8, tag: "GETTING THERE", color: "#e07b00" },
  { at: 0.95, tag: "CLOSE", color: GOLD },
  { at: 1, tag: "ALMOST THERE", color: "#9ccc65" },
];
function TradeMeter({ verdict, them }) {
  const fill = verdict.movedUp ? 0 : Math.min(1, verdict.target ? verdict.give / verdict.target : 0);
  const level = verdict.movedUp ? { tag: "WON'T MOVE BACK", color: "#8b9bb4" }
    : verdict.accept ? { tag: "THEY'D ACCEPT", color: "#3fb950" }
    : METER.find((m) => fill < m.at) || METER[METER.length - 1];
  return (
    <div style={{ marginTop: 10 }} role="meter" aria-label={`Trade meter: ${level.tag.toLowerCase()} with the ${them}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fill * 100)}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
        <span style={dealLabel}>TRADE METER</span>
        <span style={{ marginLeft: "auto", color: level.color, fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", textAlign: "right" }}>{level.tag}</span>
      </div>
      <div style={{ height: 8, borderRadius: 999, background: "#0b1322", border: "1px solid #24324d", overflow: "hidden" }}>
        <div style={{ width: `${fill * 100}%`, height: "100%", borderRadius: 999, background: level.color, transition: "width 0.25s ease, background 0.25s ease" }} />
      </div>
    </div>
  );
}

// One side of a trade: its picks, each a toggle — click (or tap) one to put
// it in the deal (gold, checked), again to take it out. No chart values:
// the user offers to find out. onPlace(side, pick, inDeal).
function DealSide({ side, title, picks, chosen, onPlace }) {
  const count = picks.filter((p) => chosen.includes(p.overall)).length;
  return (
    <div style={{ flex: 1, minWidth: 0, background: "#0b1322", borderRadius: 12, border: "1px solid #1f2b42" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", color: "#fff", fontWeight: 900, fontSize: 11, letterSpacing: "0.12em", borderBottom: "1px solid #1f2b42" }}>
        <span style={{ minWidth: 0 }}>{title}</span>
        {count > 0 && <span style={{ marginLeft: "auto", color: GOLD, flexShrink: 0 }}>{count} IN DEAL</span>}
      </div>
      <div style={{ padding: 10, display: "flex", flexWrap: "wrap", gap: 6 }}>
        {picks.length === 0 && <div style={{ ...EMPTY, padding: 2 }}>No picks to trade.</div>}
        {picks.map((p) => {
          const on = chosen.includes(p.overall);
          return (
            <button key={p.overall} type="button" onClick={() => onPlace(side, p.overall, !on)} aria-pressed={on}
              aria-label={`${pickLabel(p)} — ${on ? "in the deal; press to take it out" : "press to add it to the deal"}`}
              style={{
                display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 10px", borderRadius: 8, fontFamily: BODY, fontSize: 12, fontWeight: 800, cursor: "pointer",
                background: on ? GOLD : "#121c2f", color: on ? "#111" : "#dbe4f0", border: `1px solid ${on ? GOLD : "#24324d"}`,
              }}>
              {on && <span aria-hidden="true">✓</span>}
              {pickLabel(p)}
              {!p.future && p.capital && <span style={{ color: on ? "#5a3d00" : "#6f7f99", fontSize: 10 }}>(not simmed)</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Trades tab: offers for the user's pick, and proposing their own deals.
// Mock Draft mode (s.quick): the user deals for both sides — any two teams,
// done the moment they say so, no offers coming in.
// seed: a deal to open with ({ partner, give, get } — a pick clicked on the
// Draft tab), else the team on the clock's pick when a CPU team's up.
function TradesTab({ s, data, isMobile, seed = null }) {
  const god = s.quick;
  const league = leagueOf(data).teams;
  const userTeams = god ? league : s.sim.userTeams;
  const pick = currentPick(s.sim);
  // The pick on the clock trades too — the user's, or a CPU team's until
  // its card is turned in (instant sims move too fast to deal mid-pick).
  const includeCurrent = !["simming", "done"].includes(s.phase);
  // Opened while a CPU team's on the clock: it's the one to call, its pick
  // already in the deal.
  const onClockCpu = !god && includeCurrent && pick && !userTeams.includes(pick.owner) ? pick : null;
  const [team, setTeam] = useState(god ? "" : userTeams[0] || null);
  const [partner, setPartner] = useState(seed?.partner ?? onClockCpu?.owner ?? "");
  const [give, setGive] = useState(seed?.give || []);
  const [get, setGet] = useState(seed?.get || (onClockCpu ? [onClockCpu.overall] : []));
  const [result, setResult] = useState(null);

  if (!userTeams.length) return <div style={EMPTY}>Trades are for your own teams — pick one in Settings.</div>;

  const byName = (a, b) => (brandOf(data, a).Team || a).localeCompare(brandOf(data, b).Team || b);
  const mine = team ? tradeablePicks(s.sim, team, { includeCurrent }) : [];
  const partners = league.filter((t) => t !== team && (god || !userTeams.includes(t)) && tradeablePicks(s.sim, t, { includeCurrent }).length).sort(byName);
  const sides = god ? league.filter((t) => tradeablePicks(s.sim, t, { includeCurrent }).length).sort(byName) : userTeams;
  const theirs = partner ? tradeablePicks(s.sim, partner, { includeCurrent }) : [];
  // The partner's word on its pick, when it's the one on the clock (engine pickStance).
  const stance = !god && includeCurrent ? pickStance(s.sim, partner) : null;
  // …or, with the user's own pick on the clock, how badly the partner wants it.
  const interest = !god && includeCurrent && !stance && partner ? pickInterest(s.sim, partner) : null;
  const banner = stance ? STANCE[stance]
    : interest ? { ...INTEREST[interest], text: INTEREST[interest].text.replace("{n}", pick.overall) } : null;
  // Mock Draft mode: there's no one to ask, so the chart's shown. Otherwise
  // it drives the trade meter, once the user's asking for something.
  const verdict = god || (partner && get.length) ? evaluateProposal(s.sim, { give, get }) : null;
  const sideList = { give: [give, setGive], get: [get, setGet] };
  // Into the deal, or back out of it.
  const place = (side, n, inDeal) => {
    const [list, setList] = sideList[side];
    if (inDeal === list.includes(n)) return;
    setResult(null);
    setList(inDeal ? [...list, n] : list.filter((x) => x !== n));
  };

  // A team's interest, for the partner list: its word on its own pick on
  // the clock, or how badly it wants the user's.
  const interestTag = (t) => {
    if (god || !includeCurrent) return "";
    const st = pickStance(s.sim, t);
    if (st) return ` — ${STANCE[st].tag.toLowerCase()}`;
    const i = pickInterest(s.sim, t);
    return i ? ` — ${INTEREST[i].tag.toLowerCase()}` : "";
  };
  // Their own offer for the deal as it stands (engine counterOffer).
  const askOffer = () => {
    const them = brandOf(data, partner).Team || partner;
    const o = counterOffer(s.sim, { team, partner, give, get });
    if (o) { setGive(o.give); setGet(o.get); }
    setResult(o
      ? { ok: true, offer: true, text: `The ${them}' offer — propose it and it's done.` }
      : { ok: false, text: `The ${them} don't have a deal for that.` });
  };

  const propose = () => {
    const v = s.proposeTrade({ team, partner, give, get });
    const them = brandOf(data, partner).Team || partner;
    setResult(v.accept ? { ok: true, text: god ? "Done — the picks have moved." : `Done — the ${them} accepted.` } : v.stale ? { ok: false, text: "Too late — a pick in that deal was just made." } : v.movedUp ? { ok: false, text: `The ${them} passed — they traded up already and aren't moving back down.` } : { ok: false, text: `The ${them} passed.` });
    if (v.accept || v.stale) { setGive([]); setGet([]); }
  };

  const pickList = (side, title, picks) => (
    <DealSide side={side} title={title} picks={picks} chosen={sideList[side][0]} onPlace={place} />
  );

  return (
    <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Offers for the pick on the clock — only when there are some (none in Mock Draft mode). */}
      {!god && s.sim.offers.length > 0 && <div>
        <div style={{ ...labelSm, marginBottom: 8 }}>Offers ({s.sim.offers.length})</div>
        {(
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 8 }}>
            {s.sim.offers.map((o) => {
              const ob = brandOf(data, o.team);
              return (
                <div key={o.team} style={{ background: "#121c2f", borderRadius: 12, border: `1px solid ${INTEREST[o.interest]?.color || GOLD}`, padding: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <TeamLogo brand={ob} team={o.team} size={28} />
                    <span style={{ color: "#fff", fontWeight: 900, fontSize: 13 }}>{ob.Team || o.team}</span>
                    {INTEREST[o.interest] && <span style={{ marginLeft: "auto", color: INTEREST[o.interest].color, fontSize: 10, fontWeight: 900, letterSpacing: "0.1em" }}>{INTEREST[o.interest].tag}</span>}
                  </div>
                  {/* The deal at a glance: their picks → yours. */}
                  <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 10px", alignItems: "center", margin: "10px 0" }}>
                    <span style={dealLabel}>YOU GET</span>
                    <span style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>{o.give.map((n) => <PickChip key={n} p={pickByKey(s.sim, n)} on />)}</span>
                    <span style={dealLabel}>YOU GIVE</span>
                    <span style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>{pick && <PickChip p={pick} />}</span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button onClick={() => s.takeOffer(o)} style={{ ...barBtn, background: "#2e7d32" }}>Accept</button>
                    <button onClick={() => s.declineOffer(o)} style={barBtn}>Decline</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>}

      {/* Propose a trade. */}
      <div>
        <div style={{ ...labelSm, marginBottom: 8 }}>{god ? "Make a Trade" : "Propose a Trade"}</div>
        {god && <div style={{ color: "#8b9bb4", fontSize: 13, fontFamily: BODY, marginBottom: 8 }}>Pick any two teams and the picks each one sends — it goes through as you build it.</div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          {(god || userTeams.length > 1) && (
            <select value={team || ""} onChange={(e) => { setTeam(e.target.value); setGive([]); if (e.target.value === partner) { setPartner(""); setGet([]); } setResult(null); }} aria-label={god ? "First team" : "Your team"} style={selectStyle}>
              {god && <option value="">Team…</option>}
              {sides.map((t) => <option key={t} value={t}>{god ? `${brandOf(data, t).City || ""} ${brandOf(data, t).Team || t}`.trim() : brandOf(data, t).Team || t}</option>)}
            </select>
          )}
          <select value={partner} onChange={(e) => { setPartner(e.target.value); setGet([]); setResult(null); }} aria-label="Trade partner" style={selectStyle}>
            <option value="">Trade with…</option>
            {partners.map((t) => <option key={t} value={t}>{brandOf(data, t).City} {brandOf(data, t).Team || t}{interestTag(t)}</option>)}
          </select>
        </div>
        {team && partner && (
          <>
            {banner && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#121c2f", border: `1px solid ${banner.color}`, borderLeft: `4px solid ${banner.color}`, borderRadius: 10, padding: "8px 12px", marginBottom: 10 }}>
                <TeamLogo brand={brandOf(data, partner)} team={partner} size={26} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", color: banner.color, fontSize: 10, fontWeight: 900, letterSpacing: "0.12em" }}>{banner.tag} · NO. {pick.overall}</span>
                  <span style={{ display: "block", color: "#dbe4f0", fontSize: 13, fontFamily: BODY, lineHeight: 1.4 }}>&ldquo;{banner.text}&rdquo;</span>
                </span>
              </div>
            )}
            <div style={{ color: "#8b9bb4", fontSize: 12, fontFamily: BODY, marginBottom: 8 }}>Click picks to add them to the deal (click again to take one out) — then make your offer.</div>
            <div style={{ display: "flex", gap: 8, flexDirection: isMobile ? "column" : "row" }}>
              {pickList("give", `${god ? "SENDS" : "YOU GIVE"} · ${(brandOf(data, team).Team || team).toUpperCase()}`, mine)}
              {pickList("get", `${god ? "SENDS" : "YOU GET"} · ${(brandOf(data, partner).Team || partner).toUpperCase()}`, theirs)}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
              {/* Their decision once there's one; until then, how it works. */}
              <span style={{ color: result ? (result.ok ? "#3fb950" : GOLD) : "#c9d4e5", fontSize: 13, fontWeight: result ? 800 : 400, fontFamily: BODY }}>
                {god
                  ? <>The {brandOf(data, team).Team || team} send <strong>{verdict.give.toLocaleString()}</strong> pts · the {brandOf(data, partner).Team || partner} send <strong>{verdict.get.toLocaleString()}</strong> pts</>
                  : result ? result.text : "Make an offer, or ask them for theirs."}
              </span>
              {!god && (
                <button onClick={askOffer} style={{ ...DRAFT_BTN, marginLeft: "auto", background: "#1a2438", color: "#fff", border: `1px solid ${BLUE}` }}>GET OFFER</button>
              )}
              {(() => {
                const ready = god ? give.length + get.length > 0 : give.length > 0 && get.length > 0;
                return (
                  <button onClick={propose} disabled={!ready} style={{ ...DRAFT_BTN, marginLeft: god ? "auto" : 0, opacity: ready ? 1 : 0.5, cursor: ready ? "pointer" : "default" }}>
                    {god ? "MAKE TRADE" : "PROPOSE TRADE"}
                  </button>
                );
              })()}
            </div>
            {!god && verdict && <TradeMeter verdict={verdict} them={brandOf(data, partner).Team || partner} />}
            {god && result && <div style={{ marginTop: 8, color: result.ok ? "#3fb950" : GOLD, fontSize: 13, fontWeight: 800, fontFamily: BODY }}>{result.text}</div>}
          </>
        )}
      </div>
    </div>
  );
}
const labelSm = { color: "#fff", fontWeight: 900, fontSize: 12, letterSpacing: "0.12em", textTransform: "uppercase" };
const selectStyle = { background: "#121c2f", color: "#fff", border: "1px solid #24324d", borderRadius: 999, padding: "7px 12px", fontSize: 13, fontFamily: BODY, outline: "none" };

// call: a tab to light up gold — the Draft Board, when they're on the clock
// with The Desk open (phones), so it's plain where to make the pick.
function Tabs({ tabs, active, onChange, call = null }) {
  return (
    <div role="tablist" className="wd-sim-scroll" style={{ display: "flex", gap: 4, padding: 6, borderBottom: "1px solid #1f2b42", background: "#0b1322", overflowX: "auto" }}>
      {tabs.map(([k, label, badge]) => (
        <button key={k} role="tab" aria-selected={active === k} onClick={() => onChange(k)} style={{
          display: "inline-flex", alignItems: "center", gap: 6,
          border: "none", borderRadius: 8, padding: "7px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 900, letterSpacing: "0.06em", whiteSpace: "nowrap",
          background: active === k ? "#1f2b42" : call === k ? GOLD : "transparent", color: active === k || call === k ? "#fff" : "#8b9bb4",
        }}>
          {label.toUpperCase()}
          {badge > 0 && (
            <span aria-label={`${badge} new`} style={{ minWidth: 18, height: 18, borderRadius: 999, background: "#c8102e", color: "#fff", fontSize: 11, fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 5px" }}>
              {badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

const REACTION_MS = 10000;
// Its way out (SIM_CSS .wd-sim-leave), then the tab fades back in (.wd-sim-back).
const REACTION_LEAVE_MS = 500;
// s.gameTab: a page's own tab, first and open by default ({ key, label,
// badge, node, focus — bump focus to bring it back up}). The Prospect Sim's
// draft night: his green room. With it there are no trades (no user team).
// Phones: the console's list takes all the room under the stage while it's
// scrolled down — the controls bar and the tab bar fold away, and come back
// on a scroll up, at the top, or on a tab change (user, 2026-12-21: "the
// stage fixed but scrolling uses all the space below the stage").
// onCompact(bool) — BroadcastBody owns the state (the bar is its child).
// On for every phone (user tested it as admin, 2026-12-21: "works well").
const FOLD_AT = 40, FOLD_DELTA = 24;
const foldStyle = (folded, max) => ({ maxHeight: folded ? 0 : max, opacity: folded ? 0 : 1, overflow: folded ? "hidden" : "visible", flexShrink: 0, transition: "max-height .2s ease, opacity .15s ease" });
function useFoldOnScroll(onCompact) {
  const last = useRef({ y: 0, acc: 0, folded: false });
  const set = useCallback((v) => { if (last.current.folded !== v) { last.current.folded = v; onCompact?.(v); } }, [onCompact]);
  const onScroll = useCallback((e) => {
    const y = e.currentTarget.scrollTop, st = last.current;
    const d = y - st.y; st.y = y;
    if (y <= 8) { st.acc = 0; set(false); return; }
    st.acc = Math.sign(d) === Math.sign(st.acc) ? st.acc + d : d;
    if (st.acc > FOLD_DELTA && y > FOLD_AT) set(true);
    else if (st.acc < -FOLD_DELTA) set(false);
  }, [set]);
  const reset = useCallback(() => { last.current.y = 0; last.current.acc = 0; set(false); }, [set]);
  return [onScroll, reset, last];
}

function Console({ s, data, isMobile, fill = false, compact = false, onCompact = null }) {
  const game = s.gameTab || null;
  const [tab, setTab] = useState(game ? game.key : isMobile ? "desk" : "draft");
  const [onFoldScroll, resetFold] = useFoldOnScroll(isMobile ? onCompact : null);
  useEffect(() => { resetFold(); }, [tab, resetFold]);
  useEffect(() => { if (game?.focus) setTab(game.key); }, [game?.focus]); // eslint-disable-line react-hooks/exhaustive-deps
  // Video mode: every screen flip goes in the video log (utils/draftSim/videoLog.js).
  const vlog = useVideoLog();
  useEffect(() => { vlog?.add("tab", { tab }); }, [tab, vlog]);
  // A pick clicked on the Draft tab, opened in Trades ({ partner, give, get, key }).
  const [tradeSeed, setTradeSeed] = useState(null);
  const tradePick = (p) => {
    const ours = s.sim.userTeams.includes(p.owner);
    setTradeSeed({ partner: ours ? "" : p.owner, give: ours ? [p.overall] : [], get: ours ? [] : [p.overall], key: `${p.overall}:${Date.now()}` });
    setTab("trades");
  };
  // Simming: watch the picks fill in. On the clock: the board, to draft.
  const toDesk = useRef(false);
  const scroller = useRef(null);
  useEffect(() => {
    if (game) return;
    if (s.phase === "simming") {
      // Phones, Skip To → My Next Pick: The Desk, and it stays up once
      // they're on the clock, so the Desk's ad is seen (user, 2026-12-27).
      // Dynasty has no ads, so it keeps going to the board.
      toDesk.current = isMobile && !data.dynasty && !data.hoops && s.skipToUser;
      setTab(toDesk.current ? "desk" : "draft");
    }
    if (s.phase === "user") {
      setTab(toDesk.current ? "desk" : "board");
      // Already on The Desk and scrolled down: back up to the top.
      if (toDesk.current && scroller.current) scroller.current.scrollTop = 0;
      toDesk.current = false;
    }
  }, [s.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const tabs = [
    ...(game ? [[game.key, game.label, game.badge]] : []),
    ...(isMobile ? [["desk", "The Desk"]] : []),
    ["draft", "Draft"],
    ["board", "Draft Board"],
    // The War Room is only for the user's own teams — none when watching.
    // The Dynasty Draft Sim has no staffs or NFL rosters: My Picks only.
    ...(s.sim.userTeams.length ? [...(data.dynasty || data.hoops ? [] : [["warroom", "War Room"]]), ["mypicks", "My Picks"]] : []),
    ...(data.dynasty ? [] : [["roster", "Roster"]]),
    // A re-draft has no trades (engine noTrades).
    ...(s.sim.noTrades || game ? [] : [["trades", "Trades", s.sim.offers.length]]),
  ];
  // The war room's reaction to the user's pick, wherever it was made: for
  // REACTION_MS after it (the sim goes on underneath), the War Room tab
  // shows it — open already or opened then — until they close it. It eases
  // out (leaving), then the tab eases back in (back).
  const [cheer, setCheer] = useState(null);
  const cheerRef = useRef(null);
  cheerRef.current = cheer;
  const [leaving, setLeaving] = useState(false);
  const [back, setBack] = useState(false);
  useEffect(() => {
    const ev = s.phase === "reveal" ? s.reveal?.events.filter((e) => e.type === "pick").pop() : null;
    if (ev?.isUser && ev.room) { setCheer(ev); setLeaving(false); }
  }, [s.reveal]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!cheer) return undefined;
    const t = setTimeout(() => setLeaving(true), REACTION_MS);
    return () => clearTimeout(t);
  }, [cheer]);
  // Simming ahead closes it, like its ✕.
  useEffect(() => {
    if (s.simAhead) setLeaving((l) => l || !!cheerRef.current);
  }, [s.simAhead]);
  // Only the War Room eases back in — the tab the reaction was on. Any other
  // tab never left, so it stays as it is.
  const tabRef = useRef(tab);
  tabRef.current = tab;
  useEffect(() => {
    if (!leaving) return undefined;
    const t = setTimeout(() => { setCheer(null); setLeaving(false); setBack(tabRef.current === "warroom"); }, REACTION_LEAVE_MS);
    return () => clearTimeout(t);
  }, [leaving]);
  useEffect(() => { setBack(false); }, [tab]);
  const reaction = cheer && tab === "warroom"
    ? (
      <div className={leaving ? "wd-sim-leave" : undefined}>
        <WarRoomReaction key={cheer.pick.overall} ev={cheer} data={data} isMobile={isMobile} onClose={() => setLeaving(true)} />
      </div>
    )
    : null;
  const body = game && tab === game.key ? game.node : {
    desk: <SimFeed feed={s.feed} branding={data.branding} height={isMobile ? "auto" : consoleHeight(isMobile)} isMobile={isMobile} {...deskProps(s, data)} />,
    draft: <DraftTab s={s} data={data} isMobile={isMobile} onTradePick={s.quick || s.sim.noTrades ? null : tradePick} fit={fill && !isMobile} />,
    board: <DraftBoardTab s={s} data={data} isMobile={isMobile} />,
    warroom: <WarRoomTab s={s} data={data} isMobile={isMobile} onTrade={s.sim.noTrades ? null : () => { setTradeSeed(null); setTab("trades"); }} />,
    mypicks: <MyPicksTab s={s} data={data} isMobile={isMobile} />,
    roster: <RosterTab s={s} data={data} isMobile={isMobile} />,
    trades: <TradesTab key={tradeSeed?.key || "trades"} s={s} data={data} isMobile={isMobile} seed={tradeSeed} />,
  }[tab];
  // Mobile (and the anchored desktop screen, fill): the console fills the
  // rest of the screen under the stage — the tab bar stays put and only the
  // tab's content scrolls (from the top again on each tab).
  if (isMobile || fill) {
    return (
      <div style={{ ...PANEL, flex: 1, minHeight: 0, display: "flex", flexDirection: "column", ...(isMobile ? {} : { marginTop: 12 }) }}>
        <div style={isMobile ? foldStyle(compact, 80) : undefined}>
          <Tabs tabs={tabs} active={tab} call={isMobile && s.phase === "user" && tab === "desk" ? "board" : null} onChange={(k) => { setTradeSeed(null); setTab(k); }} />
        </div>
        <div key={tab} ref={scroller} className="wd-sim-scroll" onScroll={isMobile ? onFoldScroll : undefined} style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", WebkitOverflowScrolling: "touch" }}>{reaction || (back ? <div className="wd-sim-back" style={{ height: "100%" }}>{body}</div> : body)}</div>
      </div>
    );
  }
  return (
    <div style={{ ...PANEL, marginTop: 12 }}>
      <Tabs tabs={tabs} active={tab} onChange={(k) => { setTradeSeed(null); setTab(k); }} />
      {reaction || (tab === "board" ? <div className="wd-sim-scroll" style={{ maxHeight: boardHeight(isMobile), overflowY: "auto" }}>{body}</div> : back ? <div className="wd-sim-back">{body}</div> : body)}
    </div>
  );
}

// The anchored desktop screen on a short window (a laptop): the stage
// shrinks (CSS zoom, down to STAGE_MIN_ZOOM) so the console under it keeps
// CONSOLE_ROOM px — enough for the board's first several rows.
const CONSOLE_ROOM = 380;
const STAGE_MIN_ZOOM = 0.7;
function useStageZoom(on) {
  const ref = useRef(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!on || !el) return undefined;
    // Layout px (offsetHeight), not getBoundingClientRect: the page zoom
    // (utils/pageZoom) scales the box that reports.
    const stage = STAGE_HEIGHT(false) + STRIP_HEIGHT(false);
    const read = () => setZoom(Math.min(1, Math.max(STAGE_MIN_ZOOM, Math.round(((el.offsetHeight - CONSOLE_ROOM) / stage) * 100) / 100)));
    read();
    let frame = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(read); });
    ro.observe(el);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); };
  }, [on]);
  return [ref, zoom];
}

// fill (desktop): the anchored screen — sized by its parent (DraftSim.jsx),
// the console the only part that scrolls.
// A prospect's name anywhere in it opens his card (ProspectCard.jsx) — with
// DRAFT on it when the user's on the clock.
export default function SimBroadcast(props) {
  const { s, data, isMobile } = props;
  return (
    <ProspectCardProvider sim={s.sim} data={data} isMobile={isMobile} onDraft={s.phase === "user" ? s.draft : null}>
      <BroadcastBody {...props} />
    </ProspectCardProvider>
  );
}

function BroadcastBody({ s, data, isMobile, onSettings, onPickTeam, fill = false }) {
  const [colRef, stageZoom] = useStageZoom(fill && !isMobile);
  const [compact, setCompact] = useState(false);
  const foldOn = isMobile;
  // Mobile: the anchored part — the stage, Up Next along its bottom — then
  // the controls and the console filling the rest of the screen (DraftSim.jsx
  // pins this to the viewport).
  if (isMobile) {
    return (
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        <Stage s={s} data={data} isMobile onPickTeam={onPickTeam} strip={<UpNextStrip s={s} isMobile />} />
        <div style={foldStyle(foldOn && compact, 140)}>
          <BroadcastBar s={s} data={data} isMobile onSettings={onSettings} />
        </div>
        <Console s={s} data={data} isMobile compact={foldOn && compact} onCompact={foldOn ? setCompact : null} />
      </div>
    );
  }
  if (fill) {
    return (
      <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
        <BroadcastBar s={s} data={data} isMobile={false} onSettings={onSettings} />
        <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr) 360px", gridTemplateRows: "minmax(0, 1fr)", gap: 12 }}>
          <div ref={colRef} style={{ minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>
            <div style={{ flexShrink: 0, zoom: stageZoom === 1 ? undefined : stageZoom }}>
              <Stage s={s} data={data} isMobile={false} onPickTeam={onPickTeam} strip={<UpNextStrip s={s} isMobile={false} />} />
            </div>
            <Console s={s} data={data} isMobile={false} fill />
          </div>
          <SimFeed feed={s.feed} branding={data.branding} height="100%" isMobile={false} {...deskProps(s, data)} />
        </div>
      </div>
    );
  }
  return (
    <div>
      <BroadcastBar s={s} data={data} isMobile={isMobile} onSettings={onSettings} />
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) 360px", gap: 12, alignItems: "start" }}>
        <div style={{ minWidth: 0 }}>
          <Stage s={s} data={data} isMobile={isMobile} onPickTeam={onPickTeam} strip={<UpNextStrip s={s} isMobile={isMobile} />} />
          <Console s={s} data={data} isMobile={isMobile} />
        </div>
        {!isMobile && (
          <div style={{ position: "sticky", top: 12 }}>
            <SimFeed feed={s.feed} branding={data.branding} height="calc((100vh - var(--wd-anchor, 0px)) / var(--pz, 1) - 120px)" isMobile={false} {...deskProps(s, data)} />
          </div>
        )}
      </div>
    </div>
  );
}
