// src/pages/ScoutingTerminal.jsx — /terminal, the Scouting Terminal
// (We-Draft Plus, utils/plus.js).
//
// Two modes, switched at the top left next to the We-Draft+ logo:
//   - Scout: the player list (left, sticky) · the open player (center, the
//     page scrolls) · his spot on your board (right, sticky). The player's
//     tabs: Evaluation · Game Notes · Notes · Archive · Info · Stats.
//   - Board: your Whiteboard full width (components/terminal/BoardMode.jsx)
//     — drag to reorder, a bigger view per position, 2027–2030 classes
//     (2029 / 2030 are Plus only), click a player for your evaluation.
// No per-player routes: the open player rides in ?p= (a players doc id, or
// "cfbd-{id}" for someone not on We-Draft.com yet), the mode in ?mode=board.
//
// Saving: the player page's fields and copies (utils/scoutTerminal.js), so
// a terminal evaluation feeds his player page and the community grade like
// any other. Game notes: his ESPN game log with each game's box score.
// Info / Stats: the player page's own Info and Stats components.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useSearchParams } from "react-router-dom";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { isPlus } from "../utils/plus";
import { membershipInfo, subscribe, startTrial, waitForAccess, manageMembership, myMembership, membershipsOpen, daysLeft, PLAN_PRICE, TRIAL_DAYS } from "../utils/membership";
import {
  BOARD_CLASSES, BOARD_POSITIONS, EMPTY_EVAL, LOCKED_BOARD_CLASSES, archiveEval, renameArchive, boardSpot, deleteArchive, isCfbdKey,
  loadArchives, loadBoard, loadClassPlayers, loadEval, loadGameLog, loadMyEvals, loadNotes, loadPlayer, loadUniverse,
  mergeGameNotes, placeOnBoard, playerName, promoteOwnLinked, removeEval, saveBoard, saveEval, saveNotes, searchUniverse, tsMs,
  loadLists, saveList, deleteList, toggleInList, containsProfanity,
} from "../utils/scoutTerminal";
import SiteLogo from "../assets/Logo2.png";
import { T, TerminalStyles, GradePill, PlusLogoImg, XLogoImg, Face, fmtDateTime } from "../components/terminal/theme";
import EvalPanel from "../components/terminal/EvalPanel";
import GameNotesPanel from "../components/terminal/GameNotesPanel";
import NotesPanel from "../components/terminal/NotesPanel";
import ArchivePanel from "../components/terminal/ArchivePanel";
import SaveArchivePrompt from "../components/terminal/SaveArchivePrompt";
import { BoardRail } from "../components/terminal/BoardPanels";
import BoardMode from "../components/terminal/BoardMode";
import TeamView from "../components/terminal/TeamView";
import FilmAssistant from "../components/terminal/FilmAssistant";
import ScoutHome from "../components/terminal/ScoutHome";
import { ListMenu, ListsMode } from "../components/terminal/ListsPanel";
import PrintMenu, { PrintMode } from "../components/terminal/PrintMenu";
import GraphicsMode from "../components/terminal/GraphicsMode";
import { isCreator, creatorThemeOf } from "../utils/creators";
import PlusTab from "../components/profileHub/PlusTab";
import PlusSettings from "../components/terminal/PlusSettings";
import { EMPTY_PLUS_GRADE, MAX_NFL_FITS, gradeGroupOf, loadGradingSettings, loadPlusGrade, samePlusGrade, savePlusGrade } from "../utils/plusGrading";
import { InfoPanel, StatsPanel, CommunityPanel } from "../components/terminal/PlayerTabs";
import { XRating, PlayerFits, TeamFits } from "../components/terminal/XParts";
import { XPlayersMode, XNeedsMode } from "../components/terminal/XModes";
import { isX, loadXData, loadXInstagram, loadXRatings, saveXRating, xRowFor, eligOf, eligText, xKey } from "../utils/x";

const GRADE_LOCK_DATE = new Date("2026-04-23T20:00:00-04:00"); // PlayerProfile.js
const EVAL_FIELDS = ["grade", "strengths", "weaknesses", "nflFit", "evaluation", "visibility"];
const pickFields = (d) => Object.fromEntries(EVAL_FIELDS.map((k) => [k, d?.[k] ?? EMPTY_EVAL[k]]));
const sameFields = (a, b) => JSON.stringify(pickFields(a)) === JSON.stringify(pickFields(b));
const TABS = [["eval", "Evaluation"], ["games", "Game Notes"], ["notes", "Notes"], ["archive", "Archive"], ["info", "Info"], ["stats", "Stats"], ["community", "Community"]];
const SCOPES = [["all", "All"], ["mine", "My evals"], ["board", "My board"]];
// The terminal has its own top bar (no site navbar — App.js routes /terminal
// outside MainLayout): the We-Draft+ logo, the modes, and a way back to
// We-Draft.com.
const BAR_H = 68;
// Full screen (the browser's): the whole terminal, no browser bars.
function useFullscreen() {
  const [on, setOn] = useState(() => typeof document !== "undefined" && !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  return [on, toggle];
}
const canFullscreen = () => typeof document !== "undefined" && !!document.documentElement.requestFullscreen;
function FullscreenButton({ on, toggle }) {
  if (!canFullscreen()) return null;
  return (
    <button type="button" className="st-btn st-btn-ghost" onClick={toggle} title={on ? "Exit full screen (Esc)" : "Full screen"} aria-label={on ? "Exit full screen" : "Full screen"}
      style={{ minHeight: 34, padding: "0 10px", flex: "0 0 auto" }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {on
          ? <path d="M9 3v4a2 2 0 0 1-2 2H3M21 9h-4a2 2 0 0 1-2-2V3M3 15h4a2 2 0 0 1 2 2v4M15 21v-4a2 2 0 0 1 2-2h4" />
          : <path d="M3 9V5a2 2 0 0 1 2-2h4M15 3h4a2 2 0 0 1 2 2v4M21 15v4a2 2 0 0 1-2 2h-4M9 21H5a2 2 0 0 1-2-2v-4" />}
      </svg>
    </button>
  );
}

// Top right: the site's logo, back to the homepage.
const HomeLink = () => (
  <a href="/" title="Back to We-Draft.com" style={{ display: "block", flex: "0 0 auto", opacity: 0.9 }}>
    <img src={SiteLogo} alt="We-Draft.com" style={{ height: 26, width: "auto", display: "block" }} />
  </a>
);

function useWidth() {
  const [w, setW] = useState(() => (typeof window === "undefined" ? 1400 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

// ── Locked / signed-out screen ────────────────────────────────────────────
const X_FEATURES = [
  ["Every college player", "Every FBS and FCS player with eligibility left — by position, home state, eligibility and level."],
  ["Team needs by level", "Power 4, Group of 5 and FCS rooms, what's coming back and where the openings are."],
  ["Fits, both ways", "The schools that fit a player, and the players who fit a school — level, role, need and home."],
  ["Your own ratings", "Rate any player 0–100. Only you see them."],
  ["Scouting tools", "Evaluations, game notes, the Film Assistant and lists — everything in We-Draft+."],
];
function Gate({ signedIn, onSignIn, product, uid, onAccess, profile, isMobile }) {
  const isXp = product === "x";
  // We-Draft+: the product page (Profile → Plus's pitch + slides) with sign-up.
  if (!isXp) return <PlusGate uid={uid} profile={profile} isMobile={isMobile} />;
  return <XGate signedIn={signedIn} onSignIn={onSignIn} uid={uid} onAccess={onAccess} />;
}
function PlusGate({ uid, profile, isMobile }) {
  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: isMobile ? "18px 10px 60px" : "40px 24px 90px" }}>
      <PlusTab uid={uid} profile={profile} isMobile={isMobile} />
    </div>
  );
}
function XGate({ signedIn, onSignIn, uid, onAccess }) {
  const isXp = true;
  const plan = isXp ? "x" : "plus";
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { text, bad? }
  const [params, setParams] = useSearchParams();
  const back = params.get("checkout");
  // X: only through an invite link (/x?invite=CODE); kept for this visit.
  const [invite] = useState(() => {
    const q = params.get("invite");
    try { if (q) sessionStorage.setItem("wdXInvite", q); return q || sessionStorage.getItem("wdXInvite") || ""; } catch { return q || ""; }
  });
  useEffect(() => {
    let live = true;
    membershipInfo(isXp ? invite : "").then((r) => { if (live) setInfo(r); }).catch(() => { if (live) setInfo(null); });
    return () => { live = false; };
  }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
  // Back from Stripe: wait for the webhook to turn the membership on.
  useEffect(() => {
    if (!uid || back !== "success") return undefined;
    let live = true;
    setNote({ text: "Setting up your membership…" });
    waitForAccess(uid, plan).then((flags) => {
      if (!live) return;
      if (flags) { onAccess(flags); setParams((p) => { p.delete("checkout"); p.delete("session_id"); return p; }, { replace: true }); }
      else setNote({ text: "Your payment went through — your membership is still being set up. Refresh in a minute.", bad: true });
    }).catch(() => live && setNote({ text: "Refresh in a minute to open your membership.", bad: true }));
    return () => { live = false; };
  }, [uid, back]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = info?.plans?.[plan];
  const trial = p ? p.trialAvailable : true;
  const price = PLAN_PRICE[plan];
  const member = info?.member;
  // A paying member moving plans (a card-free trial just starts the other plan's trial).
  const switching = !!member?.access && !!member.hasCard && member.plan !== plan;
  // Signed out: the button signs in first (the invite / release check runs after).
  const canBuy = !!info && (!signedIn ? (isXp ? !!invite : membershipsOpen(uid)) : info.open && (!isXp || info.xInvite));
  const start = async () => {
    setBusy(true); setNote(null);
    try {
      if (trial && !switching) {
        // The card-free trial: access straight away.
        const r = await startTrial(plan, isXp ? invite : "");
        onAccess(plan === "x" ? { xUntil: r.trialEnd, plusUntil: r.trialEnd } : { plusUntil: r.trialEnd });
        return;
      }
      const r = await subscribe(plan, isXp ? invite : "");
      if (r.changed) { const flags = await waitForAccess(uid, plan, { tries: 6, every: 1500 }); if (flags) onAccess(flags); }
    } catch (e) { setNote({ text: e.message, bad: true }); setBusy(false); }
  };
  const features = isXp ? X_FEATURES : [
    ["Every college player", "Scout any FBS or FCS player — not just the ones on We-Draft.com."],
    ["Game-by-game notes", "Up to 500 words a game, with his box score right next to your note."],
    ["Your Whiteboard, built in", "Drag your board into order, 2027 through 2030, without leaving the page."],
    ["Unlimited archives", "Keep a dated copy of every evaluation — preseason, midseason, post-combine."],
    ["Private notes", "Background, interviews, things to keep watching, on every player."],
    ["Counts everywhere", "Your grades, strengths, weaknesses and NFL fit feed every player page."],
  ];
  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: "70px 24px 90px" }}>
      {isXp ? <XLogoImg height={34} /> : <PlusLogoImg height={34} />}
      <h1 style={{ fontFamily: T.head, fontSize: "clamp(44px, 7vw, 80px)", letterSpacing: ".02em", lineHeight: 0.92, margin: "26px 0 0" }}>{isXp ? "We-Draft X" : "The Scouting Terminal"}</h1>
      <p style={{ color: T.dim, fontSize: 17, maxWidth: 560, lineHeight: 1.6, marginTop: 16 }}>
        {isXp
          ? "For professionals: every college roster, every team's needs, and the fits between them — on one screen."
          : "Your whole scouting operation on one screen — every player, every game, your board — and no ads anywhere on We-Draft.com, with We-Draft+."}
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12, margin: "34px 0" }}>
        {features.map(([h, b]) => (
          <div key={h} className="st-card">
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>{h}</div>
            <div style={{ color: T.dim, fontSize: 14, lineHeight: 1.55 }}>{b}</div>
          </div>
        ))}
      </div>
      {!canBuy ? (
        <span className="st-btn st-btn-gold" style={{ minHeight: 46, padding: "0 22px", fontSize: 15, cursor: "default" }}>
          {!info ? "Loading…" : isXp ? "We-Draft X is invite-only" : "We-Draft+ is coming soon"}
        </span>
      ) : (<>
      <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <button type="button" className="st-btn st-btn-gold" disabled={busy || back === "success"} style={{ minHeight: 46, padding: "0 22px", fontSize: 15 }}
          onClick={signedIn ? start : onSignIn}>
          {busy ? "One moment…" : switching ? `Upgrade to We-Draft X — $${price}/month` : trial ? "Start my free trial" : `Join — $${price}/month`}
        </button>
        <div style={{ color: T.dim, fontSize: 14, lineHeight: 1.5 }}>
          {switching ? <>Your We-Draft+ membership moves to X. {member.status === "trialing" ? "Your free trial carries over." : "You only pay the difference for the rest of this month."}</>
            : trial ? <>{TRIAL_DAYS} days free — no card needed.<br />Then just <b style={{ color: T.text }}>${price}/month</b> if you keep it.</> : <>Just <b style={{ color: T.text }}>${price}/month</b>. Cancel anytime.</>}
          {isXp && <><br />Includes everything in We-Draft+.</>}
        </div>
      </div>
      {!signedIn && <div style={{ color: T.faint, fontSize: 13, marginTop: 10 }}>Sign in or create a free account first.</div>}
      </>)}
      {back === "canceled" && !note && <div style={{ color: T.faint, fontSize: 13, marginTop: 10 }}>Checkout canceled — nothing was charged.</div>}
      {note && <div style={{ color: note.bad ? T.gold : T.dim, fontSize: 14, marginTop: 12 }}>{note.text}</div>}
    </div>
  );
}

// Info for a player who isn't on We-Draft.com yet: his CFBD roster row.
// elig (We-Draft X): eligibility left, shown in place of class and draft class.
function ProspectInfo({ p, elig }) {
  const xp = elig !== undefined;
  const rows = [
    ["Position", p.cfbdPos || p.pos], ["School", p.school], ["Jersey", p.no !== "" && p.no != null ? `#${p.no}` : ""],
    ["Class year", xp ? "" : p.yr ? (p.yr > 1000 ? "Freshman" : ["", "Freshman", "Sophomore", "Junior", "Senior"][p.yr] || "Graduate") : ""],
    ["Height", p.ht], ["Weight", p.wt ? `${p.wt} lbs` : ""], ["Hometown", p.hometown], ["High school", p.hs],
    ["Recruiting", p.stars ? `${p.stars}-star` : ""], xp ? ["Eligibility", eligText(elig)] : ["Projected draft class", p.cls],
  ].filter(([, v]) => v);
  return (
    <div className="st-card">
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "11px 0", borderBottom: `1px solid ${T.line}`, fontSize: 14 }}>
          <span style={{ color: T.dim }}>{k}</span><span style={{ fontWeight: 600, textAlign: "right" }}>{v}</span>
        </div>
      ))}
      <div style={{ fontSize: 12.5, color: T.faint, marginTop: 12 }}>He isn't on We-Draft.com yet — your evaluation follows him to his profile when he's added.</div>
    </div>
  );
}


function Toast({ toast }) {
  return (
    <div role="status" style={{ position: "fixed", right: 20, bottom: 20, zIndex: 70, background: toast.bad ? "#2a1214" : T.raised, color: toast.bad ? "#ffb3b0" : T.text, borderRadius: 12, padding: "12px 18px", fontSize: 14, fontWeight: 600, boxShadow: "0 14px 40px rgba(0,0,0,.5)", maxWidth: 400 }}>
      {toast.msg}
    </div>
  );
}

// product: "plus" (We-Draft+, /plus — fans) or "x" (We-Draft X, /x —
// professionals: utils/x.js).
// The top bar's membership button: where they stand, with the date it
// starts charging, renews or ends (user, 2026-12-05).
const shortDay = (t) => (t?.toDate ? t.toDate().toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");
function memberLabel(m) {
  if (m.status === "past_due") return "Payment failed · update card";
  if (m.status === "trialing") return m.cancelAtPeriodEnd ? `Canceled · ends ${shortDay(m.trialEnd)}` : `Free trial · first payment ${shortDay(m.trialEnd)}`;
  if (m.status === "active") return m.cancelAtPeriodEnd ? `Canceled · ends ${shortDay(m.currentPeriodEnd)}` : `Renews ${shortDay(m.currentPeriodEnd)}`;
  return "Membership";
}

// A phone, by its screen (not the window), so a narrow window on a laptop
// still gets the terminal. Phones' short side is under 600 CSS px; tablets
// and computers are wider.
const ON_PHONE = typeof window !== "undefined" && !!window.screen
  && Math.min(window.screen.width || 9999, window.screen.height || 9999) < 600;

// What a member sees at /plus (or /x) on a phone.
function ComputerOnly({ product, Brand }) {
  const url = `https://we-draft.com/${product}`;
  const [copied, setCopied] = useState(false);
  const name = product === "x" ? "We-Draft X" : "We-Draft+";
  const copy = async () => {
    try {
      if (navigator.share) await navigator.share({ title: name, url });
      else { await navigator.clipboard.writeText(url); setCopied(true); }
    } catch { /* closed the share sheet */ }
  };
  return (
    <div style={{ maxWidth: 520, margin: "0 auto", padding: "48px 22px 80px", textAlign: "center" }}>
      <div style={{ fontSize: 46, lineHeight: 1 }} aria-hidden="true">🖥️</div>
      <div style={{ marginTop: 18, display: "flex", justifyContent: "center" }}><Brand height={34} /></div>
      <div style={{ fontFamily: T.head, fontSize: 38, lineHeight: 1, marginTop: 16, letterSpacing: "0.02em" }}>Built for the big screen</div>
      <div style={{ fontSize: 15.5, lineHeight: 1.6, color: T.dim, marginTop: 12 }}>
        The Scouting Terminal works on a laptop or desktop computer. Open <b style={{ color: T.text }}>we-draft.com/{product}</b> there to pick up right where you left off.
      </div>
      <div style={{ fontSize: 13.5, lineHeight: 1.6, color: T.faint, marginTop: 10 }}>
        Your membership works everywhere: no ads on your phone, and every evaluation you save here shows up in the terminal.
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 24 }}>
        <button type="button" className="st-btn st-btn-gold" onClick={copy} style={{ padding: "11px 20px", fontSize: 14 }}>{copied ? "Link copied" : "Send the link to my computer"}</button>
        <a href="/" className="st-btn" style={{ padding: "11px 20px", fontSize: 14, textDecoration: "none" }}>Back to We-Draft.com</a>
      </div>
    </div>
  );
}

export default function ScoutingTerminal({ product = "plus" }) {
  const { user, profile, authReady, openAuthModal, patchProfile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const isXp = product === "x";
  const hasAccess = !!user && ((isXp ? isX(user.uid, profile) : isPlus(user.uid, profile)) || isAdmin);
  // Computer only (user, 2026-12-05): on a phone, members get "open it on a
  // computer" instead of the terminal, and nothing loads. The pitch and the
  // trial still work on a phone.
  const allowed = hasAccess && !ON_PHONE;
  const Brand = isXp ? XLogoImg : PlusLogoImg;
  const width = useWidth();
  const [fullscreen, toggleFullscreen] = useFullscreen();
  const wide = width >= 1320; // list · player · board rail
  const mid = width >= 900; // list · player (the rail becomes a tab)
  const [params, setParams] = useSearchParams();
  const selKey = params.get("p") || "";
  // Creator (user, 2026-12-10/11): creators (and admins) only, in We-Draft+ —
  // Graphics for now (components/terminal/GraphicsMode.jsx).
  const graphics = !isXp && (isCreator(profile) || isAdmin);
  const MODES = isXp ? ["players", "teams", "film", "lists", "print", "settings"] : ["board", "film", "teams", "lists", ...(graphics ? ["creator"] : []), "print", "settings"];
  // Creators: Creator is the first tab and where /plus opens (user, 2026-12-11).
  // (Opening a player — ?p= with no mode — is Scout, as always.)
  const creatorFirst = !isXp && isCreator(profile);
  const mode = MODES.includes(params.get("mode")) ? params.get("mode") : params.get("mode") === "scout" || !creatorFirst || params.get("p") ? "scout" : "creator";

  const [rows, setRows] = useState(null);
  const [myEvals, setMyEvals] = useState({});
  const [text, setText] = useState("");
  const [pos, setPos] = useState("");
  const [cls, setCls] = useState("");
  const [scope, setScope] = useState("all");
  // We-Draft X: its data, the member's ratings, Instagram handles, the
  // eligibility filter (in place of class) and the team open in Teams.
  const [x, setX] = useState(null);
  const [ratings, setRatings] = useState({});
  const [ig, setIg] = useState({});
  const [eligF, setEligF] = useState("");
  const [xTeam, setXTeam] = useState("");
  const [hi, setHi] = useState(0);
  const [showList, setShowList] = useState(true);
  const [tab, setTab] = useState("eval");

  const [player, setPlayer] = useState(null);
  const [playerErr, setPlayerErr] = useState("");
  const [schoolLook, setSchoolLook] = useState({});
  const [evalDoc, setEvalDoc] = useState(null);
  const [draft, setDraft] = useState(EMPTY_EVAL);
  // We-Draft+ grading (utils/plusGrading.js): the member's settings, and the
  // open player's Plus grade (trait ratings / score / NFL fits) as saved and as edited.
  const [grading, setGrading] = useState({ mode: "classic", systems: {} });
  const [pg, setPg] = useState(EMPTY_PLUS_GRADE);
  const [pgSaved, setPgSaved] = useState(EMPTY_PLUS_GRADE);
  const [traits, setTraits] = useState({});
  const [games, setGames] = useState(null);
  const [notes, setNotes] = useState([]);
  const [archives, setArchives] = useState(null);
  // The whole page goes dark (no light bands above / below the terminal).
  useEffect(() => {
    document.body.classList.add("st-dark");
    return () => document.body.classList.remove("st-dark");
  }, []);
  const [lists, setLists] = useState(null);
  const [boards, setBoards] = useState({});
  const [classNames, setClassNames] = useState({});
  const [boardCls, setBoardCls] = useState("2027");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState(null);
  const searchRef = useRef(null);
  const toastTimer = useRef(null);

  const flash = useCallback((msg, bad) => {
    clearTimeout(toastTimer.current);
    setToast({ msg, bad });
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  useEffect(() => {
    if (!allowed || !user?.uid) return undefined;
    let live = true;
    loadGradingSettings(user.uid).then((s) => { if (live) setGrading(s); }).catch(() => {});
    return () => { live = false; };
  }, [allowed, user?.uid]);
  // A paying member's subscription (memberships/{uid}) → the "Membership" button.
  const [membership, setMembership] = useState(null);
  useEffect(() => {
    if (!allowed || !user?.uid) return undefined;
    let live = true;
    myMembership(user.uid).then((m) => { if (live) setMembership(m); });
    return () => { live = false; };
  }, [allowed, user?.uid]);
  const openMembership = async () => {
    try { await manageMembership(); } catch (e) { flash(e.message, true); }
  };

  const setMode = (m) => {
    const next = new URLSearchParams(params);
    if (m !== "scout" || creatorFirst) next.set("mode", m); else next.delete("mode");
    setParams(next);
    window.scrollTo(0, 0);
  };

  // ── Boot: carry-over, then the user's evals and the search list. ──
  useEffect(() => {
    if (!allowed) return undefined;
    let live = true;
    (async () => {
      const moved = await promoteOwnLinked(user.uid).catch(() => 0);
      if (moved && live) flash(`${moved} evaluation${moved === 1 ? "" : "s"} moved to new We-Draft.com profiles.`);
      const ev = await loadMyEvals(user.uid).catch(() => ({}));
      if (live) setMyEvals(ev);
    })();
    loadLists(user.uid).then((l) => { if (live) setLists(l); }).catch(() => { if (live) setLists([]); });
    loadUniverse().then((r) => { if (live) setRows(r); }).catch(() => { if (live) setRows([]); });
    if (isXp) {
      loadXData().then((d) => { if (live) setX(d); }).catch((e) => { console.error(e); if (live) flash("Couldn't load We-Draft X data.", true); });
      loadXRatings(user.uid).then((r) => { if (live) setRatings(r); }).catch(() => {});
      loadXInstagram().then((m) => { if (live) setIg(m); });
    }
    return () => { live = false; };
  }, [allowed, user?.uid, flash, isXp]);
  // A 0–100 rating (X): shown at once, saved behind.
  const rate = useCallback((key, n) => {
    setRatings((m) => { const next = { ...m }; if (n == null) delete next[key]; else next[key] = n; return next; });
    saveXRating(user.uid, key, n).catch(() => flash("Couldn't save that rating.", true));
  }, [user?.uid, flash]);

  const byKey = useMemo(() => new Map((rows || []).map((r) => [r.key, r])), [rows]);
  const keyBySlug = useMemo(() => new Map((rows || []).filter((r) => r.slug).map((r) => [r.slug, r.key])), [rows]);
  // A Teams roster row → the terminal's player key (We-Draft player by slug, else CFBD).
  const keyForRosterRow = useCallback((r) => (r.slug && keyBySlug.get(r.slug)) || (String(r.id).startsWith("wd:") ? String(r.id).slice(3) : `cfbd-${r.id}`), [keyBySlug]);

  // ── Film Assistant ──
  // A game's person → a row loadPlayer takes (the universe's row when we have it).
  const rowForPerson = useCallback((pp) => byKey.get(pp.key) || {
    key: pp.key, wd: false, cfbd: pp.cfbd, teamId: pp.teamId, first: pp.first, last: pp.last, pos: pp.pos, school: pp.team,
  }, [byKey]);

  // A Teams card's roster row → the row loadPlayer takes.
  const rowForTeamRow = useCallback((key, r, team) => byKey.get(key) || {
    key, wd: false, cfbd: String(r.id), teamId: team?.teamId, first: r.first, last: r.last, pos: r.pos, school: team?.school || "",
  }, [byKey]);

  // ── Lists ──
  const writeList = useCallback(async (l) => {
    setLists((ls) => (ls || []).map((x) => (x.id === l.id ? l : x)));
    try {
      const saved = await saveList(user.uid, l);
      setLists((ls) => [saved, ...(ls || []).filter((x) => x.id !== saved.id)]);
      return saved;
    } catch (e) { console.error(e); flash("Couldn't save that list.", true); return null; }
  }, [user?.uid, flash]);
  const createList = useCallback((name, key, p) => writeList(key && p ? toggleInList({ name, items: [], players: {} }, key, p) : { name, items: [], players: {} }), [writeList]);
  const removeList = useCallback(async (id) => {
    setLists((ls) => (ls || []).filter((x) => x.id !== id));
    await deleteList(user.uid, id).catch(() => flash("Couldn't delete that list.", true));
  }, [user?.uid, flash]);
  const listMenu = (key, p, align) => (
    <ListMenu lists={lists} pkey={key} align={align}
      onToggle={(id) => { const l = (lists || []).find((x) => x.id === id); if (l) writeList(toggleInList(l, key, p)); }}
      onCreate={(name) => createList(name, key, p)} />
  );

  // ── Open a player (?p=). ──
  useEffect(() => {
    if (!allowed || !selKey || !rows) return undefined;
    let live = true;
    const prospect = isCfbdKey(selKey) ? Object.values(boards).map((b) => b?.prospects?.[selKey]).find(Boolean) : null;
    const row = byKey.get(selKey)
      || classNames[selKey]
      || (prospect ? { key: selKey, wd: false, cfbd: prospect.cfbd, teamId: prospect.teamId, first: prospect.First, last: prospect.Last, pos: prospect.Position, school: prospect.School } : null)
      || (isCfbdKey(selKey) ? null : { key: selKey, wd: true, first: "", last: "", pos: "", school: "", cls: "" });
    setPlayer(null); setPlayerErr(""); setEvalDoc(null); setDraft(EMPTY_EVAL); setPg(EMPTY_PLUS_GRADE); setPgSaved(EMPTY_PLUS_GRADE); setGames(null); setNotes([]); setArchives(null); setTraits({});
    if (!row) { setPlayerErr("We couldn't find that player."); return undefined; }
    (async () => {
      try {
        const p = await loadPlayer(row);
        if (!live) return;
        if (p.key !== selKey) { setParams({ p: p.key }, { replace: true }); return; }
        setPlayer(p);
        const [ev, nt, g] = await Promise.all([loadEval(user.uid, p), loadNotes(user.uid, p), loadPlusGrade(user.uid, p.key)]);
        if (!live) return;
        setEvalDoc(ev);
        setDraft(ev ? { ...EMPTY_EVAL, ...ev } : EMPTY_EVAL);
        // His top NFL fit may have been changed on the player page: keep it first.
        const fits = ev?.nflFit ? [ev.nflFit, ...(g.nflFits || []).filter((t) => t !== ev.nflFit)].slice(0, MAX_NFL_FITS) : g.nflFits || [];
        setPg({ ...g, nflFits: fits }); setPgSaved({ ...g, nflFits: fits });
        setNotes(nt);
        loadArchives(user.uid, p).then((a) => live && setArchives(a)).catch(() => live && setArchives([]));
        loadGameLog(p).then((g) => live && setGames(g)).catch(() => live && setGames([]));
      } catch (e) {
        console.error("Terminal player:", e);
        if (live) setPlayerErr("We couldn't load that player.");
      }
    })();
    return () => { live = false; };
  }, [selKey, rows, allowed]); // eslint-disable-line react-hooks/exhaustive-deps

  // His traits (traits/{position} + Generic; K / P get only their own).
  useEffect(() => {
    if (!player?.pos) return undefined;
    let live = true;
    const posKey = player.pos;
    (async () => {
      const [posSnap, genSnap] = await Promise.all([getDoc(doc(db, "traits", posKey)), getDoc(doc(db, "traits", "Generic"))]).catch(() => [null, null]);
      let own = posSnap?.exists() ? posSnap.data().traits || [] : [];
      if (!own.length && posKey === "DB") {
        const cb = await getDoc(doc(db, "traits", "CB")).catch(() => null);
        own = cb?.exists() ? cb.data().traits || [] : [];
      }
      const g = {};
      if (own.length) g["Position Specific"] = [...own].sort();
      if (genSnap?.exists() && posKey !== "K" && posKey !== "P") g.Generic = [...(genSnap.data().traits || [])].sort();
      if (live) setTraits(g);
    })();
    return () => { live = false; };
  }, [player?.pos]);

  // His school's logo + color.
  useEffect(() => {
    const school = player?.school;
    if (!school || schoolLook[school]) return;
    getDocs(query(collection(db, "schools"), where("School", "==", school)))
      .then((s) => {
        const x = s.docs[0]?.data() || {};
        setSchoolLook((m) => ({ ...m, [school]: { logo: x.LogoDark || x.LogoBlack || x.Logo1 || "", color: x.Color1 || T.blue } }));
      })
      .catch(() => setSchoolLook((m) => ({ ...m, [school]: { logo: "", color: T.blue } })));
  }, [player?.school]); // eslint-disable-line react-hooks/exhaustive-deps

  // Boards (and their class's players, for names) for the open player's class.
  const ensureBoard = useCallback((c) => {
    if (!c || !BOARD_CLASSES.includes(c) || boards[c] !== undefined || !user) return;
    setBoards((b) => ({ ...b, [c]: null }));
    loadBoard(user.uid, c).then((b) => setBoards((m) => ({ ...m, [c]: b }))).catch(() => setBoards((m) => ({ ...m, [c]: undefined })));
    loadClassPlayers(c).then((ps) => setClassNames((m) => ({ ...m, ...Object.fromEntries(ps.map((p) => [p.key, p])) }))).catch(() => {});
  }, [boards, user]);
  useEffect(() => { if (allowed && player?.cls) ensureBoard(player.cls); }, [allowed, player?.cls, ensureBoard]);
  const onBoardChange = useCallback((c, b) => setBoards((m) => ({ ...m, [c]: b })), []);

  // ── Derived ──
  const dirty = !!player && (!sameFields(draft, evalDoc || EMPTY_EVAL) || !samePlusGrade(pg, pgSaved));
  // A Film Assistant save: the list, and the open player's eval if it's him
  // (his unsaved edits stay a draft).
  const onFilmEval = useCallback((key, data) => {
    setMyEvals((m) => { const n = { ...m }; if (data) n[key] = { ...data, wd: !key.startsWith("cfbd-") }; else delete n[key]; return n; });
    if (player?.key === key) {
      setEvalDoc(data);
      if (!dirty) setDraft(data ? { ...EMPTY_EVAL, ...data } : EMPTY_EVAL);
    }
  }, [player?.key, dirty]);
  const gradeLocked = player?.cls === "2026" && new Date() >= GRADE_LOCK_DATE;
  const gradeOf = useCallback((key) => (key === player?.key ? draft.grade : myEvals[key]?.grade) || "", [myEvals, player?.key, draft.grade]);
  const nameOf = useCallback((key) => {
    const r = byKey.get(key) || classNames[key];
    if (r) return r;
    for (const b of Object.values(boards)) {
      const x = b?.prospects?.[key];
      if (x) return { key, first: x.First, last: x.Last, school: x.School, pos: x.Position };
    }
    return player?.key === key ? player : null;
  }, [byKey, classNames, boards, player]);

  const results = useMemo(() => {
    if (!rows) return [];
    if (scope === "mine") {
      const list = Object.entries(myEvals).map(([key, e]) => {
        const r = nameOf(key) || { key, first: (e.playerName || "").split(" ")[0], last: (e.playerName || "").split(" ").slice(1).join(" "), pos: e.position || "", school: e.school || "", cls: e.draftClass || "", wd: e.wd };
        return { ...r, key, _at: tsMs(e.updatedAt) };
      });
      return searchUniverse(list.sort((a, b) => b._at - a._at), text, { pos, cls, limit: 500 });
    }
    if (scope === "board") {
      const c = cls || player?.cls || "2027";
      const b = boards[c];
      if (!b) return [];
      const ids = BOARD_POSITIONS.flatMap((p) => Object.values(b.board).flatMap((r) => r[p]));
      return searchUniverse(ids.map((id) => nameOf(id)).filter(Boolean).map((r) => ({ ...r, cls: c })), text, { pos, limit: 500 });
    }
    if (isXp) {
      if (!text.trim() && !pos && eligF === "") return [];
      const pool = eligF === "" ? rows : rows.filter((r) => eligOf(x, r) === Number(eligF));
      return searchUniverse(pool, text, { pos, limit: 120 });
    }
    if (!text.trim() && !pos && !cls) return [];
    return searchUniverse(rows, text, { pos, cls, limit: 120 });
  }, [rows, text, pos, cls, scope, myEvals, boards, nameOf, player?.cls, isXp, eligF, x]);
  useEffect(() => { setHi(0); }, [text, pos, cls, scope]);
  useEffect(() => { if (scope === "board") ensureBoard(cls || player?.cls || "2027"); }, [scope, cls, player?.cls, ensureBoard]);

  const open = useCallback((key) => {
    if (!key) return;
    if (key === selKey) { if (mode !== "scout") setParams({ p: key }); return; }
    if (dirty && !window.confirm("You have unsaved changes to this evaluation. Leave without saving?")) return;
    setParams({ p: key });
    setTab("eval");
    if (!mid) setShowList(false);
    window.scrollTo(0, 0);
  }, [selKey, dirty, setParams, mid, mode]);

  // ── Saves ──
  const persist = useCallback(async (fields, msg) => {
    const data = await saveEval(user.uid, player, fields, evalDoc);
    const stored = { ...data, firstEvaluatedAt: evalDoc?.firstEvaluatedAt || Date.now(), updatedAt: Date.now() };
    setEvalDoc(stored);
    setMyEvals((m) => ({ ...m, [player.key]: { ...stored, wd: player.wd } }));
    if (msg) flash(msg);
    return stored;
  }, [user, player, evalDoc, flash]);

  // archiveAs: null = just save; a string (maybe "") = archive the last
  // save first, under that name.
  const doSave = useCallback(async (archiveAs = null) => {
    if (!player || busy) return;
    if (draft.visibility === "public" && containsProfanity(draft.evaluation)) { flash("Your evaluation contains inappropriate language.", true); return; }
    setBusy("eval");
    try {
      if (archiveAs != null && evalDoc) {
        const a = await archiveEval(user.uid, player, evalDoc, archiveAs);
        setArchives((list) => (list ? [a, ...list] : list));
      }
      const fields = { ...draft, grade: gradeLocked ? (evalDoc?.grade || draft.grade) : draft.grade, gameNotes: evalDoc?.gameNotes || draft.gameNotes || [] };
      if (!samePlusGrade(pg, pgSaved)) { const g = await savePlusGrade(user.uid, player.key, pg); setPg(g); setPgSaved(g); }
      await persist(fields, archiveAs != null ? "Old evaluation archived — new one saved." : player.wd ? "Saved — it counts on his player page." : "Evaluation saved.");
    } catch (e) { console.error(e); flash("Couldn't save. Try again.", true); }
    finally { setBusy(""); }
  }, [player, busy, draft, gradeLocked, evalDoc, persist, flash, pg, pgSaved, user]);

  // Saving over an existing evaluation asks whether to archive the old one
  // first (SaveArchivePrompt, user 2026-12-05). A first save, or a change to
  // only the Plus grade, just saves.
  const [savePrompt, setSavePrompt] = useState(false);
  const handleSave = useCallback(() => {
    if (!player || busy) return;
    const hadEval = evalDoc && (evalDoc.grade || evalDoc.evaluation || evalDoc.strengths?.length || evalDoc.weaknesses?.length);
    if (hadEval && !sameFields(draft, evalDoc)) { setSavePrompt(true); return; }
    doSave(null);
  }, [player, busy, evalDoc, draft, doSave]);

  const saveGameNotes = async (gameNotes, msg) => {
    setBusy("games");
    try {
      // Only the notes change — unsaved edits to the rest stay a draft.
      await persist({ ...(evalDoc || EMPTY_EVAL), gameNotes }, msg);
      setDraft((d) => ({ ...d, gameNotes }));
    } catch (e) { console.error(e); flash("Couldn't save the note.", true); }
    finally { setBusy(""); }
  };
  const handleSaveNote = (note) => {
    if (note.note && (evalDoc?.visibility || draft.visibility) === "public" && containsProfanity(note.note)) { flash("That note contains inappropriate language.", true); return; }
    saveGameNotes(mergeGameNotes((evalDoc?.gameNotes || []).filter((n) => n.gameId !== note.gameId), [note]), note.note ? "Game note saved." : "Marked as watched.");
  };
  const handleRemoveNote = (gameId) => {
    if (!window.confirm("Delete this game note?")) return;
    saveGameNotes((evalDoc?.gameNotes || []).filter((n) => n.gameId !== gameId), "Game note deleted.");
  };
  const handleRemoveEval = async () => {
    if (!window.confirm(`Remove your evaluation of ${playerName(player)}? Archive it first if you want to keep a copy.`)) return;
    setBusy("eval");
    try {
      await removeEval(user.uid, player);
      setEvalDoc(null); setDraft(EMPTY_EVAL);
      setMyEvals((m) => { const n = { ...m }; delete n[player.key]; return n; });
      flash("Evaluation removed.");
    } catch (e) { flash("Couldn't remove it.", true); }
    finally { setBusy(""); }
  };
  const handleNotes = async (next) => {
    setBusy("notes");
    try { await saveNotes(user.uid, player, next); setNotes(next); }
    catch (e) { flash("Couldn't save the note.", true); }
    finally { setBusy(""); }
  };
  // name: what they called this archive (optional). → false if they backed out.
  const handleArchive = async (fresh, name = "") => {
    if (!evalDoc) return false;
    if (dirty && !window.confirm("Unsaved changes won't be in the archive — it keeps your last save. Continue?")) return false;
    if (fresh && !window.confirm("Archive this evaluation and clear it so you can start fresh?")) return false;
    setBusy("archive");
    try {
      const a = await archiveEval(user.uid, player, evalDoc, name);
      setArchives((list) => [a, ...(list || [])]);
      if (fresh) {
        await removeEval(user.uid, player);
        setEvalDoc(null); setDraft(EMPTY_EVAL);
        setMyEvals((m) => { const n = { ...m }; delete n[player.key]; return n; });
      }
      flash(fresh ? "Archived — the evaluation is clear for a fresh start." : "Snapshot archived.");
    } catch (e) { console.error(e); flash("Couldn't archive it.", true); return false; }
    finally { setBusy(""); }
    return true;
  };
  const handleRenameArchive = async (a, name) => {
    try {
      const nm = await renameArchive(user.uid, a, name);
      setArchives((list) => (list || []).map((x) => (x.id === a.id ? { ...x, archiveName: nm } : x)));
      flash(nm ? `Renamed “${nm}”.` : "Name removed.");
    } catch (e) { console.error(e); flash("Couldn't rename it.", true); }
  };
  const handleRestore = (a) => {
    setDraft((d) => ({ ...d, ...pickFields(a), grade: gradeLocked ? d.grade : a.grade || "" }));
    setTab("eval");
    flash("Loaded into the editor — save to keep it.");
  };
  const handleDeleteArchive = async (a) => {
    if (!window.confirm("Delete this archive? This can't be undone.")) return;
    setBusy("archive");
    try { await deleteArchive(user.uid, a); setArchives((list) => list.filter((x) => x.id !== a.id)); }
    catch (e) { flash("Couldn't delete it.", true); }
    finally { setBusy(""); }
  };

  const board = player?.cls ? boards[player.cls] : null;
  const boardLocked = LOCKED_BOARD_CLASSES.includes(player?.cls);
  const writeBoard = async (next) => {
    setBusy("board");
    const c = player.cls;
    const prev = boards[c];
    setBoards((m) => ({ ...m, [c]: next }));
    try { const saved = await saveBoard(user.uid, c, next); setBoards((m) => ({ ...m, [c]: saved })); }
    catch (e) { console.error(e); setBoards((m) => ({ ...m, [c]: prev })); flash("Couldn't update your board.", true); }
    finally { setBusy(""); }
  };
  const handlePlace = (round) => board && writeBoard(placeOnBoard(board, player, round));
  const handleMarker = (kind) => {
    if (!board) return;
    const m = board.markers[player.key] || {};
    let next = { ...board, markers: { ...board.markers, [player.key]: { ...m, [kind]: !m[kind] } } };
    if (!player.wd && !boardSpot(board, player.key)) next = { ...next, prospects: { ...board.prospects, [player.key]: { First: player.first, Last: player.last, Position: player.pos, School: player.school, Eligible: player.cls, cfbd: String(player.cfbd), teamId: player.teamId ?? null } } };
    writeBoard(next);
  };

  // ── Keyboard ──
  useEffect(() => {
    if (!allowed) return undefined;
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && mode === "scout") { e.preventDefault(); if (tab === "eval") handleSave(); return; }
      if (e.key === "/" && !typing && mode === "scout") { e.preventDefault(); setShowList(true); setTimeout(() => searchRef.current?.focus(), 0); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [allowed, handleSave, tab, mode]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // ── Render ──
  const shell = (children) => (
    <div className="st-root" style={{ minHeight: "100vh" }}>
      <Helmet><title>{isXp ? "We-Draft X" : "Scouting Terminal"} | We-Draft.com</title><meta name="robots" content="noindex" /></Helmet>
      <TerminalStyles />
      {children}
    </div>
  );
  const plainBar = (
    <div style={{ display: "flex", alignItems: "center", gap: 18, height: BAR_H, padding: "0 24px", borderBottom: `1px solid ${T.line}` }}>
      <a href={`/${product}`} aria-label={isXp ? "We-Draft X" : "Scouting Terminal"}><Brand height={26} /></a>
      <div style={{ flex: 1 }} />
      <FullscreenButton on={fullscreen} toggle={toggleFullscreen} />
      <HomeLink />
    </div>
  );
  if (!authReady) return shell(<>{plainBar}<div className="st-live" style={{ padding: 60, color: T.dim }}>Loading…</div></>);
  if (hasAccess && ON_PHONE) return shell(<>{plainBar}<ComputerOnly product={product} Brand={Brand} /></>);
  if (!allowed) return shell(<>{plainBar}<Gate signedIn={!!user} onSignIn={() => openAuthModal?.("signin")} product={product} uid={user?.uid} onAccess={patchProfile} profile={profile} isMobile={!mid} /></>);

  const evalCount = Object.keys(myEvals).length;
  const look = schoolLook[player?.school] || {};
  const baseTabs = isXp ? [TABS[0], ["fits", "Fits"], ...TABS.slice(1)] : TABS;
  const tabs = wide || isXp ? baseTabs : [...baseTabs, ["board", "Board"]];
  // On a phone the bar wraps and scrolls away; from tablets up it stays on top.
  const NAV_H = mid ? BAR_H : 0;
  const stickyH = `calc(100vh - ${NAV_H}px)`;

  const topBar = (
    <div style={{
      display: "flex", alignItems: "center", gap: mid ? 18 : 10, padding: mid ? "0 24px" : "10px 14px", borderBottom: `1px solid ${T.line}`, flexWrap: mid ? "nowrap" : "wrap",
      background: T.bg, zIndex: 30, ...(mid ? { position: "sticky", top: 0, height: BAR_H } : {}),
    }}>
      <a href={`/${product}`} aria-label={isXp ? "We-Draft X" : "Scouting Terminal"} style={{ flex: "0 0 auto" }}><Brand height={mid ? (isXp ? 24 : 26) : 18} /></a>
      <div className="st-seg" style={{ padding: 5 }}>
        {(isXp
          ? [["scout", "Scout"], ["players", "Players"], ["teams", "Teams"], ["film", "Film"], ["lists", "Lists"], ["print", "Print"], ["settings", "Settings"]]
          : [...(creatorFirst ? [["creator", "Creator"]] : []), ["scout", "Scout"], ["board", "Board"], ["film", "Film"], ["teams", "Teams"], ["lists", "Lists"], ...(graphics && !creatorFirst ? [["creator", "Creator"]] : []), ["print", "Print"], ["settings", "Settings"]]).map(([m, l]) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={`st-mode${mode === m ? " on" : ""}`} style={{ padding: width >= 1200 ? "8px 24px 6px" : mid ? "7px 16px 5px" : "6px 12px 4px" }}>{l}</button>
        ))}
      </div>
      {!mid && mode === "scout" && <button type="button" className="st-btn" onClick={() => setShowList((s) => !s)}>{showList ? "Close list" : "Players"}</button>}
      <div style={{ flex: 1 }} />
      {width >= 1100 && <span style={{ fontSize: 13, color: T.faint, whiteSpace: "nowrap" }}>{evalCount} evaluation{evalCount === 1 ? "" : "s"}</span>}
      {membership?.source === "trial" && membership.trialEnd?.toMillis() > Date.now() && (
        <a href="/profile?tab=plus" className="st-btn st-btn-ghost" style={{ textDecoration: "none", color: T.gold }} title={`Add a card to keep ${isXp ? "We-Draft X" : "We-Draft+"} for $${PLAN_PRICE[membership.plan] || 10}/month`}>
          {daysLeft(membership.trialEnd.toMillis())} days left in trial · no card
        </a>
      )}
      {membership?.source !== "trial" && membership?.stripe?.customerId && (
        <button type="button" className="st-btn st-btn-ghost" onClick={openMembership} title={membership.status === "trialing" && membership.trialEnd ? `Free trial until ${membership.trialEnd.toDate().toLocaleDateString()}` : "Manage your membership"}>
          {memberLabel(membership)}
        </button>
      )}
      <FullscreenButton on={fullscreen} toggle={toggleFullscreen} />
      <HomeLink />
    </div>
  );

  if (mode === "board") {
    return shell(
      <>
        {topBar}
        <div style={{ padding: mid ? "22px 24px 60px" : "16px 12px 60px" }}>
          <BoardMode uid={user.uid} owner={profile?.username?.trim() || ""} isAdmin={isAdmin} classes={BOARD_CLASSES} cls={boardCls} setCls={setBoardCls} myEvals={myEvals}
            onScout={(k) => { setParams({ p: k }); setTab("eval"); window.scrollTo(0, 0); }} onBoardChange={onBoardChange} listMenu={listMenu} />
        </div>
        {toast && <Toast toast={toast} />}
      </>
    );
  }

  if (mode === "film") {
    return shell(
      <>
        {topBar}
        <div style={{ padding: mid ? "22px 24px 60px" : "16px 12px 60px" }}>
          <FilmAssistant uid={user.uid} myEvals={myEvals} wide={width >= 1100} roomy={width >= 1400} keyForRosterRow={keyForRosterRow} rowFor={rowForPerson}
            onEval={onFilmEval} onScout={(k) => { setParams({ p: k }); setTab("games"); window.scrollTo(0, 0); }} />
        </div>
        {toast && <Toast toast={toast} />}
      </>
    );
  }

  if (isXp && (mode === "players" || mode === "teams")) {
    const toScout = (k) => { setParams({ p: k }); setTab("eval"); window.scrollTo(0, 0); };
    const fitsTab = { key: "fits", label: "Players who fit", render: (team) => <TeamFits x={x} team={team} ratings={ratings} onRate={(p, n) => rate(xKey(p), n)} onOpenPlayer={(p) => toScout(xKey(p))} /> };
    return shell(
      <>
        {topBar}
        <div style={{ padding: mid ? "22px 24px 60px" : "16px 12px 60px" }}>
          {mode === "players" && <XPlayersMode x={x} ratings={ratings} onRate={(p, n) => rate(xKey(p), n)} onOpen={(p) => toScout(xKey(p))} />}
          {mode === "teams" && !xTeam && <XNeedsMode x={x} onOpenTeam={(t) => { setXTeam(t.school); window.scrollTo(0, 0); }} />}
          {mode === "teams" && xTeam && (
            <>
              <button type="button" className="st-btn st-btn-ghost" style={{ marginBottom: 8 }} onClick={() => setXTeam("")}>← Team needs</button>
              <TeamView initialSchool={xTeam} initialTab="fits" myEvals={myEvals} keyForRosterRow={keyForRosterRow} onOpenPlayer={toScout}
                uid={user.uid} rowFor={rowForTeamRow} onEval={onFilmEval} x extraTab={fitsTab} ratings={ratings} onRate={rate} />
            </>
          )}
        </div>
        {toast && <Toast toast={toast} />}
      </>
    );
  }

  if (mode === "creator") {
    return shell(
      <>
        {topBar}
        <div style={{ padding: mid ? "22px 24px 60px" : "16px 12px 60px" }}>
          <GraphicsMode uid={user.uid} owner={profile?.username?.trim() || ""} rows={rows} byKey={byKey} myEvals={myEvals} lists={lists} theme={creatorThemeOf(profile)} creator={isCreator(profile)} isMobile={!mid} />
        </div>
        {toast && <Toast toast={toast} />}
      </>
    );
  }
  if (mode === "print") {
    return shell(
      <>
        {topBar}
        <div style={{ padding: mid ? "22px 24px 60px" : "12px 8px 60px" }}><PrintMode uid={user.uid} isMobile={!mid} /></div>
        {toast && <Toast toast={toast} />}
      </>
    );
  }
  if (mode === "settings") {
    return shell(
      <>
        {topBar}
        <PlusSettings uid={user.uid} settings={grading} onSaved={setGrading} flash={flash} />
        {toast && <Toast toast={toast} />}
      </>
    );
  }

  if (mode === "teams" || mode === "lists") {
    const toScout = (k) => { setParams({ p: k }); setTab("eval"); window.scrollTo(0, 0); };
    return shell(
      <>
        {topBar}
        <div style={{ padding: mid ? "22px 24px 60px" : "16px 12px 60px" }}>
          {mode === "teams"
            ? <TeamView initialSchool={player?.school || ""} myEvals={myEvals} keyForRosterRow={keyForRosterRow} onOpenPlayer={toScout}
                uid={user.uid} rowFor={rowForTeamRow} onEval={onFilmEval} />
            : <ListsMode lists={lists} myEvals={myEvals} onOpenPlayer={toScout} onSave={writeList} onDelete={removeList} onCreate={(name) => createList(name)} isMobile={!mid} />}
        </div>
        {toast && <Toast toast={toast} />}
      </>
    );
  }

  const list = (
    <aside style={{ width: mid ? 310 : "100%", flex: "0 0 auto", borderRight: mid ? `1px solid ${T.line}` : 0, display: "flex", flexDirection: "column", ...(mid ? { position: "sticky", top: NAV_H, height: stickyH } : { minHeight: 480 }) }}>
      <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <input ref={searchRef} value={text} onChange={(e) => setText(e.target.value)} placeholder={rows ? "Search any player or school" : "Loading players…"}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, results.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            else if (e.key === "Enter" && results[hi]) { e.preventDefault(); open(results[hi].key); }
            else if (e.key === "Escape") { setText(""); e.currentTarget.blur(); }
          }}
          style={{ width: "100%", padding: "11px 14px", fontSize: 14.5 }} />
        <div className="st-seg" style={{ display: "flex" }}>
          {SCOPES.filter(([s]) => !isXp || s !== "board").map(([s, l]) => <button key={s} type="button" className={scope === s ? "on" : ""} onClick={() => setScope(s)} style={{ flex: 1 }}>{l}</button>)}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <select value={pos} onChange={(e) => setPos(e.target.value)} style={{ flex: 1, padding: "8px 10px", fontSize: 13 }}>
            <option value="">All positions</option>
            {[...BOARD_POSITIONS, "K", "P", "LS"].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          {isXp ? (
            <select value={eligF} onChange={(e) => setEligF(e.target.value)} style={{ flex: 1, padding: "8px 10px", fontSize: 13 }}>
              <option value="">Any eligibility</option>
              {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{eligText(n, true)}</option>)}
            </select>
          ) : (
            <select value={cls} onChange={(e) => setCls(e.target.value)} style={{ flex: 1, padding: "8px 10px", fontSize: 13 }}>
              <option value="">All classes</option>
              {["2027", "2028", "2029", "2030", "2026"].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </div>
      </div>
      <div className="st-scroll" style={{ flex: 1, minHeight: 0, padding: "0 8px 12px" }}>
        {!rows && <div className="st-live" style={{ padding: 12, color: T.dim, fontSize: 13 }}>Loading every roster…</div>}
        {rows && results.length === 0 && (
          <div style={{ padding: "8px 10px", color: T.faint, fontSize: 13.5, lineHeight: 1.6 }}>
            {scope === "mine" ? "No evaluations yet." : scope === "board" ? "Nobody on this board yet." : text || pos || cls ? "No players match." : <>Search any FBS or FCS player by name or school.<br /><br />Players marked <b style={{ color: T.blue }}>New</b> aren't on We-Draft.com yet — your evaluation follows him onto his profile when he's added.</>}
          </div>
        )}
        {results.map((r, i) => {
          const on = r.key === selKey;
          return (
            <button key={r.key} type="button" onClick={() => open(r.key)} onMouseEnter={() => setHi(i)} className="st-row" style={{
              display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", padding: "9px 10px", border: 0, borderRadius: 10,
              background: on ? T.raised : i === hi && text ? "rgba(255,255,255,.04)" : "transparent", color: T.text, marginBottom: 2,
            }}>
              <GradePill grade={gradeOf(r.key)} size="sm" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.first} {r.last}</div>
                <div style={{ fontSize: 12.5, color: T.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.pos || "–"} · {r.school}{isXp ? (eligOf(x, r) != null ? ` · ${eligText(eligOf(x, r), true)}` : "") : r.cls ? ` · ${r.cls}` : ""}</div>
              </div>
              {isXp && ratings[r.key] != null && <span style={{ fontFamily: T.head, fontSize: 17, color: T.gold }}>{ratings[r.key]}</span>}
              {!r.wd && <span style={{ fontSize: 11, fontWeight: 700, color: T.blue, background: T.blueSoft, borderRadius: 999, padding: "2px 8px" }}>New</span>}
            </button>
          );
        })}
      </div>
    </aside>
  );

  const header = player && (
    <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "26px 0 8px", flexWrap: "wrap" }}>
      <div style={{ position: "relative", flex: "0 0 auto" }}>
        <Face src={player.headshot} logo={look.logo} name={playerName(player)} size={mid ? 96 : 76} bg={`linear-gradient(160deg, ${look.color || T.raised}55, ${T.panel})`} />
        {look.logo && <img src={look.logo.startsWith("http") ? look.logo : `https://${look.logo}`} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }}
          style={{ position: "absolute", right: -6, bottom: -4, width: 34, height: 34, objectFit: "contain", background: T.panel, borderRadius: 10, padding: 4 }} />}
      </div>
      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h1 style={{ fontFamily: T.head, fontSize: "clamp(34px, 3.6vw, 50px)", letterSpacing: ".02em", lineHeight: 0.95, margin: 0 }}>{playerName(player)}</h1>
          <GradePill grade={draft.grade} />
          {!player.wd && <span title="Your evaluation carries over to his profile when he's added." style={{ fontSize: 12, fontWeight: 700, color: T.blue, background: T.blueSoft, borderRadius: 999, padding: "3px 10px" }}>Not on We-Draft.com yet</span>}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, fontSize: 14, color: T.dim, alignItems: "center" }}>
          {[
            player.pos && <b key="p" style={{ color: T.text }}>{player.pos}</b>, player.school, player.no !== "" && player.no != null ? `#${player.no}` : null,
            isXp ? eligText(eligOf(x, player), true) || null : player.cls ? `${player.cls} class` : null, player.ht || null, player.wt ? `${player.wt} lbs` : null,
          ].filter(Boolean).map((v, i) => <React.Fragment key={i}>{i > 0 && <span style={{ color: T.faint }}>·</span>}<span>{v}</span></React.Fragment>)}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {isXp && <XRating value={ratings[player.key] ?? null} onSave={(n) => rate(player.key, n)} />}
          {listMenu(player.key, player)}
          {player.wd && <PrintMenu uid={user.uid} playerId={player.key} isMobile={!mid} />}
        </div>
        {evalDoc?.updatedAt && <span style={{ fontSize: 12.5, color: T.faint }}>Saved {fmtDateTime(tsMs(evalDoc.updatedAt))}</span>}
      </div>
    </div>
  );

  const rail = player && (
    <BoardRail player={player} board={board} grade={draft.grade} nameOf={nameOf} gradeOf={gradeOf}
      onPlace={handlePlace} onMarker={handleMarker} onOpen={open} busy={busy === "board"} locked={boardLocked}
      onOpenBoard={BOARD_CLASSES.includes(player.cls) ? () => { setBoardCls(player.cls); setMode("board"); } : null} />
  );

  const workspace = (
    <main style={{ flex: 1, minWidth: 0, padding: mid ? "0 32px 60px" : "0 14px 60px" }}>
      {!selKey ? (
        <ScoutHome rows={rows} myEvals={myEvals} onOpen={open} defaultClass={cls || "2027"} eligLabel={isXp ? (r) => eligText(eligOf(x, r), true) : null} />
      ) : playerErr ? (
        <div style={{ padding: 40, color: "#f48b89" }}>{playerErr}</div>
      ) : !player ? (
        <div className="st-live" style={{ padding: 40, color: T.dim }}>Loading player…</div>
      ) : (
        <>
          {header}
          <div style={{ borderBottom: `1px solid ${T.line}`, marginBottom: 22, display: "flex", flexWrap: "wrap", position: "sticky", top: NAV_H, background: T.bg, zIndex: 3 }}>
            {tabs.map(([k, l]) => (
              <button key={k} type="button" className={`st-tab${tab === k ? " st-tab-on" : ""}`} onClick={() => setTab(k)}>
                {l}
                {k === "games" && (evalDoc?.gameNotes || []).length > 0 && <span style={{ fontSize: 11.5, color: T.gold, marginLeft: 6 }}>{evalDoc.gameNotes.length}</span>}
                {k === "notes" && notes.length > 0 && <span style={{ fontSize: 11.5, color: T.gold, marginLeft: 6 }}>{notes.length}</span>}
                {k === "archive" && archives?.length > 0 && <span style={{ fontSize: 11.5, color: T.gold, marginLeft: 6 }}>{archives.length}</span>}
                {k === "eval" && dirty && <span style={{ color: T.gold, marginLeft: 6 }}>●</span>}
              </button>
            ))}
          </div>
          {savePrompt && <SaveArchivePrompt old={evalDoc} next={draft} isMobile={!mid}
            onArchiveSave={(n) => { setSavePrompt(false); doSave(n); }} onJustSave={() => { setSavePrompt(false); doSave(null); }} onCancel={() => setSavePrompt(false)} />}
          {tab === "eval" && <EvalPanel draft={draft} setDraft={setDraft} traits={traits} gradeLocked={gradeLocked} onSave={handleSave} onRemove={handleRemoveEval} saving={busy === "eval"} dirty={dirty} hasEval={!!evalDoc} wide={width >= 1100}
            plus={{ settings: grading, group: gradeGroupOf(player.pos || player.cfbdPos), pg, setPg }} onSettings={() => setMode("settings")} />}
          {tab === "games" && <GameNotesPanel games={games} gameNotes={evalDoc?.gameNotes || []} onSaveNote={handleSaveNote} onRemoveNote={handleRemoveNote} saving={busy === "games"} seasonStats={player.seasonStats} />}
          {tab === "notes" && <NotesPanel notes={notes} onChange={handleNotes} saving={busy === "notes"} />}
          {tab === "archive" && <ArchivePanel archives={archives} hasEval={!!evalDoc} current={evalDoc} onSnapshot={(n) => handleArchive(false, n)} onArchiveFresh={(n) => handleArchive(true, n)} onRestore={handleRestore} onDelete={handleDeleteArchive} onRename={handleRenameArchive} busy={busy === "archive"} />}
          {tab === "fits" && <PlayerFits x={x} xr={xRowFor(x, player)} onOpenTeam={(t) => { setXTeam(t.school); setMode("teams"); }} />}
          {tab === "info" && isXp && ig[player.slug] && (
            <a href={`https://www.instagram.com/${ig[player.slug]}/`} target="_blank" rel="noopener noreferrer" className="st-card st-row"
              style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, color: T.text, textDecoration: "none" }}>
              <span className="st-label">Instagram</span><span style={{ fontWeight: 700 }}>@{ig[player.slug]}</span><span style={{ marginLeft: "auto", color: T.faint }}>↗</span>
            </a>
          )}
          {tab === "info" && (player.wd ? <InfoPanel player={player} isAdmin={isAdmin} isMobile={!mid} /> : <ProspectInfo p={player} elig={isXp ? eligOf(x, player) : undefined} />)}
          {tab === "stats" && <StatsPanel espnId={player.espnId} />}
          {tab === "community" && (player.wd
            ? <CommunityPanel player={player} isClean={(t) => !containsProfanity(t)} showPageLink={!(String(player.cls) === "2030" && !isAdmin)} />
            : <div className="st-card" style={{ color: T.dim }}>He isn't on We-Draft.com yet, so there are no community evaluations. Yours carries over when he's added.</div>)}
          {tab === "board" && <div style={{ maxWidth: 460 }}>{rail}</div>}
        </>
      )}
    </main>
  );

  return shell(
    <>
      {topBar}
      <div style={{ display: "flex", alignItems: "flex-start" }}>
        {(mid || showList) && list}
        {(mid || !showList) && workspace}
        {wide && player && !isXp && (
          <aside className="st-scroll" style={{ width: 340, flex: "0 0 auto", borderLeft: `1px solid ${T.line}`, padding: 16, position: "sticky", top: NAV_H, maxHeight: stickyH }}>{rail}</aside>
        )}
      </div>
      {toast && <Toast toast={toast} />}
    </>
  );
}
