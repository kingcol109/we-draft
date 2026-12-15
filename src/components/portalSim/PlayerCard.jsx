// src/components/portalSim/PlayerCard.jsx
//
// The Portal Sim's player card (pages/PortalSim.jsx) — opens from Offer (or
// a player's name): a mini player profile with the recruitment built in.
//   header    his name (biggest, on top), old school → ? (or → his new one),
//             stars / position / status, headshot (ESPN's college headshot —
//             CFBD player ids are ESPN athlete ids), star-to-board
//   bio       height / weight, hometown, high school, recruiting stars,
//             seasons left, last season's role, a link to his We-Draft profile
//   grade     the We-Draft draft grade (community), his class, strengths and
//             weaknesses — when he has one
//   stats     last season (cfbRosters players[].s — one read per team,
//             cached: cfbRosters where school ==); hidden when there are none
//   interest  every school that's offered or has him on its board
//             ("Contacted", graded at what it would likely offer — how the
//             interest is landing, user 2026-11-15); your offer's factor
//             bars only once it's SENT (the slider never previews them;
//             top 5 shown, the rest behind an expand): NIL,
//             where he'd fit in that room, and how interested he is — his grade
//             of the offer plus what it's built by standing (offering early
//             helps), the leader marked, the bar he needs to commit
//   sent      sending an offer (portal or retention) pops a small toast
//             (user, 2026-11-18 — the old full-header sweep read like a
//             commitment): your logo, "Offer sent", the amount.
//   career    his career path (user, 2026-11-18), the player page's
//             (PlayerEligibilityInfo useCareerPath) — high school, college
//             stops (his team-page row: utils/portalData.js), then where the
//             sim has taken him: the portal, his new school, the NFL.
//   staff     (user, 2026-11-18) your staff's recommendation (who said it,
//             why) up top (until he's on your board — then just the chip); your
//             coaches on him (assigned by dragging on My Board) and the interest they've built; each school's coaches
//             on him in the interest list.
//   NFL       a player gone to the draft wears an NFL header — navy and red,
//             the shield behind him.
//   offer     NIL only — players judge the room, not promised roles (user,
//             2026-11-14): where he'd fit in yours and how he sees your offer
//             — each factor with his interest letter (A's first, F last) and
//             the recruiting process (happiness + interest built). What an
//             offer does to his happiness is never previewed — it just
//             happens. A big enough offer commits him on the spot (engine
//             instantAmount) — never shown to the user either.
//   keep      an opening window's Retain (pages/PortalSim.jsx) opens here
//             for one of yours deciding (status considering): a retention
//             NIL offer, his odds (NFL: chance he leaves; transfer: chance he
//             stays) and how he sees staying, factor by factor (user,
//             2026-11-14).
// Branding: a player who's committed / transferred wears his NEW school in
// the header; an on-the-spot commit plays a celebration (the new colors
// wipe in, the logo pops with a COMMITTED stamp, confetti).
import { useEffect, useMemo, useRef, useState } from "react";
import DepartureIcon, { GRAD_ICON, NFL_ICON } from "../DepartureIcon";
import { CareerStop, useCareerPath } from "../PlayerEligibilityInfo";
import { CoachTags, CoachButtons, RecQuote, RecChip } from "./StaffParts";
import PopLayer, { popMaxHeight } from "./PopLayer";
import { lockScroll } from "../../utils/scrollLock";
import { fetchPortalTeamPage } from "../../utils/portalData";
import { currentDraftClass } from "../../utils/eligibility";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import TransferStars from "../TransferStars";
import { gradeOffer, fitAt, offeredThisWindow, happinessOf, retainOdds, homeScores, likelyOffer } from "../../utils/portalSim/engine";
import { byLetter, commitBar, letterOf } from "../../utils/portalSim/models";
import { money } from "../../utils/portalSim/data";
import { gradeLabel, gradeLook } from "../../utils/gradeScale";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const INK = "#eef2f8";
const SUB = "#8b9bb4";
const LINE = "#1f2b42";
const GREEN = "#7ee2a8";
const RED = "#ff8a7a";
const ROLE_LABEL = { starter: "Starter", rotation: "Rotation", reserve: "Reserve", none: "Didn't play" };
const FIT_LABEL = { starter: "Starter", rotation: "Rotation", depth: "Depth" };
const FIT_COLOR = { starter: GREEN, rotation: GOLD, depth: RED };
const CELEBRATE_CSS = `
  .wdc-range { touch-action: none; height: 34px; margin: 0; cursor: pointer; }
  @keyframes wdcWipe { from { clip-path: circle(0% at 82% 60%); } to { clip-path: circle(150% at 82% 60%); } }
  @keyframes wdcPop { 0% { transform: scale(0) rotate(-12deg); opacity: 0; } 55% { transform: scale(1.25) rotate(4deg); opacity: 1; } 75% { transform: scale(0.95) rotate(0); } 100% { transform: scale(1); opacity: 1; } }
  @keyframes wdcStamp { 0% { transform: scale(2.4) rotate(-14deg); opacity: 0; } 60% { transform: scale(0.92) rotate(-8deg); opacity: 1; } 100% { transform: scale(1) rotate(-8deg); opacity: 1; } }
  @keyframes wdcFall { 0% { transform: translate3d(0,-20px,0) rotate(0); opacity: 1; } 100% { transform: translate3d(var(--dx), var(--dy), 0) rotate(var(--rot)); opacity: 0; } }
  @keyframes wdcOut { 0%, 75% { opacity: 1; } 100% { opacity: 0; } }
  /* The new school's watermark on a commit: pops in bold, holds, then eases down to its resting fade (0.12) — no jump when the celebration ends. */
  @keyframes wdcMark { 0% { transform: scale(0) rotate(-12deg); opacity: 0; } 12% { transform: scale(1.2) rotate(4deg); opacity: 0.9; } 18% { transform: scale(1) rotate(0); opacity: 0.9; } 55% { opacity: 0.9; } 100% { transform: scale(1); opacity: 0.12; } }
  @keyframes wdcBand { 0% { transform: translateX(-105%); } 18%, 82% { transform: translateX(0); } 100% { transform: translateX(105%); } }
  @keyframes wdcShine { from { transform: translateX(-120%) skewX(-20deg); } to { transform: translateX(380%) skewX(-20deg); } }
  @keyframes wdcToast { 0% { opacity: 0; transform: translate(-50%, 12px) scale(.96); } 12%, 82% { opacity: 1; transform: translate(-50%, 0) scale(1); } 100% { opacity: 0; transform: translate(-50%, -4px) scale(.98); } }
  @media (prefers-reduced-motion: reduce) { .wdc-anim { animation-duration: 1ms !important; animation-delay: 0s !important; } }
`;
// Phones: the header's fixed height, and the name's size to fit one line
// in the space beside the headshot (Arial Black-ish caps run ~0.68em).
const HEADER_H = 172;
const nameSize = (name) => Math.max(16, Math.min(28, Math.floor(262 / (Math.max(String(name || "").length, 1) * 0.68))));
const VALUE_LABEL = { tier: "Program", nil: "NIL", loc: "Close to home", pt: "Playing time", success: "Winning", dev: "Development" };
const WANTS_LABEL = { level: "Wants a bigger stage", snaps: "Wants snaps", money: "Wants a bigger NIL deal", home: "Wants to be closer to home", winning: "Wants to win", development: "Wants to develop", roster: "Cut for roster space", released: "Released" };
// The NFL header (a player gone to the draft).
const NFL_BRAND = { Color1: "#013369", Color2: "#D50A0A", School: "NFL" };
const pctOf = (x) => `${Math.round((x || 0) * 100)}%`;
// His interest letters (how much a factor matters to him).
export const LETTER_COLOR = { A: "#7ee2a8", B: "#9fc3ff", C: "#f6a21d", F: "#ff8a7a" };
export const Letter = ({ l, size = 22 }) => (
  <span title={`${l} interest`} style={{ width: size, height: size, borderRadius: 6, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: size * 0.58, color: "#0e1626", background: LETTER_COLOR[l] || "#8b9bb4" }}>{l}</span>
);

// One cfbRosters doc per school, fetched once a session.
const rosterCache = new Map();
function rosterRow(school, id) {
  if (!rosterCache.has(school)) {
    rosterCache.set(school, getDocs(query(collection(db, "cfbRosters"), where("school", "==", school), limit(1)))
      .then((snap) => new Map((snap.docs[0]?.data()?.players || []).map((r) => [String(r.id), r])))
      .catch(() => new Map()));
  }
  return rosterCache.get(school).then((m) => m.get(String(id)) || null);
}

const ft = (inches) => (inches ? `${Math.floor(inches / 12)}'${inches % 12}"` : null);
const pctTxt = (v) => (v == null ? null : `${(Number(v) * (Number(v) <= 1 ? 100 : 1)).toFixed(1)}%`);
const num = (v) => (v == null ? null : Number(v).toLocaleString());

// The stat tiles for his position group — only what's there. (Draft Sim's
// ProspectCard.jsx uses them too: same CFBD stat groups.)
export function statTiles(pos, s) {
  if (!s) return [];
  const g = (c, k) => s[c]?.[k];
  const t = (label, v) => (v == null ? null : [label, v]);
  const out = {
    QB: [t("Pass Yds", num(g("passing", "YDS"))), t("Pass TD", g("passing", "TD")), t("INT", g("passing", "INT")), t("Comp %", pctTxt(g("passing", "PCT"))), t("Yds/Att", g("passing", "YPA")), t("Rush Yds", num(g("rushing", "YDS"))), t("Rush TD", g("rushing", "TD"))],
    RB: [t("Carries", g("rushing", "CAR")), t("Rush Yds", num(g("rushing", "YDS"))), t("Yds/Car", g("rushing", "YPC")), t("Rush TD", g("rushing", "TD")), t("Rec", g("receiving", "REC")), t("Rec Yds", num(g("receiving", "YDS"))), t("Rec TD", g("receiving", "TD"))],
    WR: [t("Rec", g("receiving", "REC")), t("Rec Yds", num(g("receiving", "YDS"))), t("Yds/Rec", g("receiving", "YPR")), t("Rec TD", g("receiving", "TD")), t("Long", g("receiving", "LONG")), t("Rush Yds", num(g("rushing", "YDS")))],
    K: [t("FG", g("kicking", "FGM") != null ? `${g("kicking", "FGM")}/${g("kicking", "FGA")}` : null), t("FG %", pctTxt(g("kicking", "PCT"))), t("Long", g("kicking", "LONG")), t("XP", g("kicking", "XPM") != null ? `${g("kicking", "XPM")}/${g("kicking", "XPA")}` : null), t("Points", g("kicking", "PTS"))],
    P: [t("Punts", g("punting", "NO")), t("Yds/Punt", g("punting", "YPP")), t("Inside 20", g("punting", "In 20")), t("Long", g("punting", "LONG")), t("Touchbacks", g("punting", "TB"))],
    DEF: [t("Tackles", g("defensive", "TOT")), t("Solo", g("defensive", "SOLO")), t("TFL", g("defensive", "TFL")), t("Sacks", g("defensive", "SACKS")), t("QB Hurries", g("defensive", "QB HUR")), t("PD", g("defensive", "PD")), t("INT", g("interceptions", "INT"))],
  };
  const key = pos === "TE" ? "WR" : ["QB", "RB", "WR", "K", "P"].includes(pos) ? pos : pos === "OL" ? null : "DEF";
  return key ? out[key].filter(Boolean) : [];
}

const pill = (on, color = BLUE) => ({
  border: `1px solid ${on ? color : LINE}`, background: on ? color : "transparent", color: on ? "#fff" : INK,
  borderRadius: 999, padding: "7px 13px", fontWeight: 900, fontSize: 12, letterSpacing: "0.04em", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
});
const H = ({ children, right }) => (
  <div style={{ display: "flex", alignItems: "baseline", gap: 8, margin: "18px 0 8px", flexWrap: "wrap" }}>
    <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", color: SUB, textTransform: "uppercase" }}>{children}</div>
    <span style={{ flex: 1, height: 1, background: LINE, minWidth: 20 }} />
    {right}
  </div>
);
// Dark panels: LogoBlack first; onColor (a team-color fill) skips it.
const Logo = ({ b, size = 26, onColor = false }) => {
  const src = (onColor ? null : b?.LogoBlack) || b?.LogoDark || b?.Logo1;
  return <span style={{ width: size, height: size, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{src ? <img src={src} alt={b?.School || ""} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} /> : null}</span>;
};
// A small tag beside a school's name (You / Not sent / Leader).
const Tag = ({ color, children }) => (
  <span style={{ flexShrink: 0, fontSize: 9, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color, border: `1px solid ${color}`, borderRadius: 999, padding: "2px 6px", lineHeight: 1.2 }}>{children}</span>
);
const Box = ({ label, children }) => (
  <div style={{ background: "#111a2b", border: `1px solid ${LINE}`, borderRadius: 10, padding: "8px 10px" }}>
    <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", color: SUB, textTransform: "uppercase" }}>{label}</div>
    <div style={{ fontSize: 13, fontWeight: 900, marginTop: 2 }}>{children}</div>
  </div>
);

export default function PlayerCard({ pid, sim, team, brand, isMobile, onClose }) {
  const { state, view } = sim;
  const p = state.players[pid];
  const [row, setRow] = useState(undefined); // undefined loading, null none
  const mine = p?.offers?.[team];
  // One of yours deciding (opening windows): his retention offer starts at
  // what's out there, or what it takes to keep him.
  const keeping = p?.status === "considering";
  const [nil, setNil] = useState(() => (keeping ? p.retain?.nil ?? (p.considering === "demand" ? p.demand.nil : Math.round(retainOdds(state, p, null).ask / 1000) * 1000) : mine?.nil ?? p?.ask ?? 0));
  const [shot, setShot] = useState(true);
  // Phones: swipe the header down to close (user, 2026-11-22). The card
  // follows the finger once it's scrolled to the top; let go past SWIPE_CLOSE
  // and it closes, short of it and it springs back.
  const sheetRef = useRef(null);
  const swipe = useRef(null);
  const [dragY, setDragY] = useState(0);
  const SWIPE_CLOSE = 90;
  const swipeStart = (e) => {
    if (!isMobile || e.touches.length !== 1) return;
    swipe.current = { y: e.touches[0].clientY, atTop: (sheetRef.current?.scrollTop || 0) <= 0 };
  };
  const swipeMove = (e) => {
    const s = swipe.current;
    if (!s || !s.atTop) return;
    const dy = e.touches[0].clientY - s.y;
    setDragY(dy > 0 ? dy : 0);
  };
  const swipeEnd = () => {
    if (!swipe.current) return;
    swipe.current = null;
    if (dragY > SWIPE_CLOSE) onClose();
    else setDragY(0);
  };
  // Commit celebration: plays when he goes portal → committed while open.
  const [celebrate, setCelebrate] = useState(0);
  const prevStatus = useRef(p?.status);
  useEffect(() => {
    if (prevStatus.current === "portal" && p?.status === "committed") setCelebrate(Date.now());
    prevStatus.current = p?.status;
  }, [p?.status]);
  useEffect(() => {
    if (!celebrate) return undefined;
    const t = setTimeout(() => setCelebrate(0), 3600);
    return () => clearTimeout(t);
  }, [celebrate]);
  // Offer sent: plays when your offer (or retention offer) on him changes.
  const [sent, setSent] = useState(null); // { at, nil, keep }
  const sentKey = p?.status === "considering" ? (p.retain ? `k${p.retain.nil}` : null) : p?.offers?.[team] ? `o${p.offers[team].nil}|${p.offers[team].window}` : null;
  const prevSent = useRef(sentKey);
  useEffect(() => {
    if (sentKey && sentKey !== prevSent.current) setSent({ at: Date.now(), nil: p.status === "considering" ? p.retain.nil : p.offers[team].nil, keep: p.status === "considering" });
    prevSent.current = sentKey;
  }, [sentKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!sent) return undefined;
    const t = setTimeout(() => setSent(null), 2300);
    return () => clearTimeout(t);
  }, [sent]);
  const confetti = useMemo(() => Array.from({ length: celebrate ? 70 : 0 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.5, dur: 1.4 + Math.random() * 1.2, dx: `${(Math.random() - 0.5) * 220}px`,
    dy: `${260 + Math.random() * 380}px`, rot: `${(Math.random() - 0.5) * 900}deg`, w: 6 + Math.random() * 7, i,
  })), [celebrate]);

  const home = state.teams[p?.team];
  useEffect(() => { if (home) rosterRow(home.school, pid).then(setRow); }, [home, pid]);
  // His team-page row (college stops, high school, recruiting) — for the
  // career path. undefined while loading.
  const [tp, setTp] = useState(undefined);
  useEffect(() => {
    let c = false;
    setTp(undefined);
    if (!p?.team) return undefined;
    fetchPortalTeamPage(p.team).then((d) => { if (!c) setTp((d?.roster || []).find((r) => String(r.id) === String(pid)) || null); }).catch(() => { if (!c) setTp(null); });
    return () => { c = true; };
  }, [p?.team, pid]);
  // His career, moved along by the sim: a new school once he's committed,
  // the portal while he's in it, the draft once he's gone.
  const newSchool = p?.status === "committed" && p.to !== p.team ? state.teams[p.to]?.school || "" : "";
  const careerPlayer = useMemo(() => {
    if (!p || tp === undefined || row === undefined) return null;
    const cp = tp?.cp || [];
    return {
      id: p.wdId || undefined, School: newSchool || home?.school || "",
      CareerStops: cp.map(([From, To, School]) => ({ School, From, To })),
      HighSchool: tp?.hs?.[0] || row?.hs || "", State: tp?.hs?.[2] || row?.hss || "",
      RecruitStars: tp?.rs ?? row?.stars, RecruitRank: tp?.rr ?? row?.rank,
      RecruitYear: cp[0]?.[0] ? String(cp[0][0]) : "", InPortal: p.status === "portal",
      Eligible: String(Number(currentDraftClass()) + (p.status === "declared" ? -1 : 1)),
    };
  }, [p, tp, row, newSchool, home]);
  const career = useCareerPath(careerPlayer, p ? String(p.id) : "", null);
  // Esc closes; the page behind doesn't scroll.
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    // html and body both (iOS ignores a body-only lock) — utils/scrollLock.js.
    const unlock = lockScroll();
    return () => { window.removeEventListener("keydown", k); unlock(); };
  }, [onClose]);

  // A school he's cut from his list can't offer again.
  const cutYou = p?.cut?.[team] || null;
  // The evaluation period (portal window 1): boards only, no offers.
  const evalPeriod = sim.board.evalPeriod;
  const onBoard = sim.starred.has(pid);
  // Market Watch: only your own players leaving the roster can get an offer
  // (user, 2026-11-18) — engine userOffer.
  const market = sim.stage === "market";
  const canOffer = sim.phase === "window" && p?.status === "portal" && !cutYou && !evalPeriod && (!market || p?.team === team);
  // The NIL area stays up for anyone in the portal (user, 2026-11-18) —
  // locked, with when it opens, while an offer isn't possible.
  const showOffer = sim.phase === "window" && p?.status === "portal";
  const split = state.cfg.split?.at ?? 0;
  const lockNote = canOffer ? null
    : cutYou ? "He cut you from his list — you can't offer him again."
      : evalPeriod ? `Evaluation period: offers open in portal window ${(state.cfg.board?.evalWindow ?? 1) + 1}. Contact him now and interest starts building.`
        : market ? `Market Watch: offers reopen when portal window ${split + 1} opens. Only your own players leaving the roster can get an offer right now.`
          : "Offers open when the portal opens.";
  const canRetain = sim.phase === "window" && keeping && p?.team === team;
  // His interest in every offer — yours as you're building it (it keeps the
  // interest it's built if you're raising an offer that's out there).
  // His interest in every offer that's out there — yours only once it's
  // sent, at what you sent (the slider never previews it).
  // Schools evaluating him (on their boards, no offer yet) are in it too,
  // graded at what they'd likely offer — how the interest is landing.
  const interest = useMemo(() => {
    if (!p) return [];
    const slugs = [...new Set([...Object.keys(p.offers), ...(p.status === "portal" ? Object.keys(p.evals || {}) : [])])].filter((slug) => state.teams[slug]);
    const list = slugs.map((slug) => {
      const o = p.offers[slug] || null;
      return { slug, o, evaluating: !o, ...gradeOffer(state, slug, p, o || likelyOffer(state, slug, p)), fit: fitAt(state, slug, p).fit, yours: slug === team };
    });
    return list.sort((a, b) => b.grade - a.grade);
  }, [p, state, team]);
  const [allOffers, setAllOffers] = useState(false);
  const TOP_OFFERS = 5;
  if (!p) return null;

  const max = view.available + (mine?.nil || 0);
  const b = brand(p.team) || {};
  // The header wears his new school once he's committed / transferred —
  // or the NFL once he's gone to the draft.
  const drafted = p.status === "declared" && p.reason !== "exhausted";
  const nb = p.status === "committed" ? brand(p.to) || b : null;
  const hb = drafted ? NFL_BRAND : nb || b;
  const c1 = hb.Color1 || BLUE;
  const c2 = hb.Color2 || GOLD;
  const o1 = b.Color1 || BLUE;
  const o2 = b.Color2 || GOLD;
  const yours = interest.find((x) => x.yours && !x.evaluating); // your sent offer (not just evaluating)
  const bar = commitBar(p, state.window || 1, state.windows, state.cfg, home?.tier);
  const top = interest[0];
  const room = fitAt(state, team, p);
  // One move per player per window; going lower than before upsets him.
  const moved = offeredThisWindow(state, team, p);
  // His happiness with you (it moves when you act — never previewed).
  const happy = happinessOf(p, team);
  const happyColor = (h) => (h >= 80 ? GREEN : h >= 50 ? GOLD : RED);
  const pts = (v) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}`;
  const order = byLetter(p);
  const tiles = statTiles(p.pos, row?.s);
  const label = p.dg != null ? gradeLabel(p.dg) : null;
  const look = label ? gradeLook(label) : null;
  const draftClass = row?.slug?.match(/-(\d{4})-[a-z]+$/)?.[1] || null;
  const slideMax = Math.max(Math.round((p.ask * 2.5) / 1000) * 1000, 10000);
  const to = p.status === "committed" ? p.to : null;
  // Moving: in the portal, signed somewhere, or unsigned — the → ? and the
  // recruitment only show then (a player still on a roster has neither).
  const moving = ["portal", "committed", "unsigned"].includes(p.status);
  // Gone to the NFL, or out of eligibility: the shield / the cap (white —
  // team-color header) where a new school would go.
  const gone = p.status === "declared" ? (p.reason === "exhausted" ? "grad" : "nfl") : null;
  const status = keeping ? (p.considering === "nfl" ? ["Deciding on the NFL", GOLD] : p.considering === "demand" ? [`Wants ${money(p.demand.nil)}`, GOLD] : [WANTS_LABEL[p.reason] || "Wants to leave", RED])
    : p.status === "portal" ? ["In the portal", GOLD] : p.status === "committed" ? [`Committed to ${state.teams[p.to]?.school}`, GREEN] : p.status === "unsigned" ? ["Unsigned", SUB] : ["", SUB];
  const bio = [
    row?.ht || row?.wt ? ["Height / Weight", [ft(row?.ht), row?.wt ? `${row.wt} lbs` : null].filter(Boolean).join(" · ")] : null,
    row?.hs ? ["High school", [row.hs, row.hss].filter(Boolean).join(", ")] : null,
    row?.home ? ["Hometown", row.home] : null,
    row?.stars ? ["Recruit", `${row.stars}★${row.rank ? ` · #${row.rank} nationally` : ""}${row.rc ? ` · ${row.rc} class` : ""}`] : null,
    ["Eligibility", `${p.elig} season${p.elig === 1 ? "" : "s"} left`],
    ["Last season", ROLE_LABEL[p.role] || "—"],
  ].filter(Boolean);

  return (
    <PopLayer>
    {/* Over the page (PopLayer) and scrolling inside the card itself —
        user, 2026-11-22: the popups didn't scroll. */}
    <div onClick={onClose} style={{ position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 20000, background: "rgba(3,7,14,0.72)", display: "flex", alignItems: isMobile ? "stretch" : "center", justifyContent: "center", padding: isMobile ? 0 : 20, overscrollBehavior: "contain", fontFamily: "Arial, sans-serif" }}>
      <div ref={sheetRef} role="dialog" aria-label={p.name} onClick={(e) => e.stopPropagation()} className="wd-sim-pop wd-sim-scroll" style={{
        position: "relative", width: "100%", maxWidth: 860, background: "#0e1626", border: isMobile ? "none" : `1px solid ${LINE}`, borderRadius: isMobile ? 0 : 18, overflow: "hidden", color: INK,
        maxHeight: isMobile ? "100%" : popMaxHeight(40), overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain", boxShadow: "0 20px 60px rgba(0,0,0,0.6)",
        ...(isMobile ? { transform: dragY ? `translateY(${dragY}px)` : undefined, transition: swipe.current ? "none" : "transform .2s ease", opacity: dragY ? Math.max(0.5, 1 - dragY / 500) : 1 } : {}),
      }}>
        <style>{CELEBRATE_CSS}</style>
        {/* Header, in his school's colors (his new one once he's committed):
            name on top, old school → ? (or → the new one). */}
        <div onTouchStart={swipeStart} onTouchMove={swipeMove} onTouchEnd={swipeEnd} onTouchCancel={swipeEnd} style={{ position: "relative", overflow: "hidden", background: celebrate ? `linear-gradient(115deg, ${o1} 0%, ${o1} 50%, color-mix(in srgb, ${o2} 70%, ${o1}) 100%)` : `linear-gradient(115deg, ${c1} 0%, ${c1} 50%, color-mix(in srgb, ${c2} 70%, ${c1}) 100%)` }}>
          {/* Phones: the grab handle — swipe down to close. */}
          {isMobile && <div aria-hidden="true" style={{ position: "absolute", top: 5, left: "50%", marginLeft: -18, width: 36, height: 4, borderRadius: 2, background: "rgba(255,255,255,0.55)", zIndex: 3, pointerEvents: "none" }} />}
          {/* On a commit: the new school's colors wipe in over the old. */}
          {celebrate ? <div key={celebrate} className="wdc-anim" style={{ position: "absolute", inset: 0, background: `linear-gradient(115deg, ${c1} 0%, ${c1} 50%, color-mix(in srgb, ${c2} 70%, ${c1}) 100%)`, animation: "wdcWipe .9s cubic-bezier(.6,0,.2,1) both" }} /> : null}
          <div style={{ position: "absolute", inset: 0, background: "radial-gradient(circle at 85% 120%, rgba(0,0,0,0.05), rgba(0,0,0,0.55) 70%)" }} />
          {/* No headshot: the faint logo sits on the right on its own. */}
          {!shot && (drafted ? NFL_ICON : hb.LogoDark || hb.Logo1) && <img key={hb.School} src={drafted ? NFL_ICON : hb.LogoDark || hb.Logo1} alt="" aria-hidden="true" className="wdc-anim" style={{ position: "absolute", right: isMobile ? 10 : 24, top: "50%", marginTop: isMobile ? -55 : -75, height: isMobile ? 110 : 150, width: "auto", opacity: 0.16, pointerEvents: "none", animation: celebrate ? "wdcMark 3.2s .4s ease-out both" : undefined }} />}
          {celebrate ? <div key={`s${celebrate}`} className="wdc-anim" style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: "30%", background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent)", animation: "wdcShine 1.1s .5s ease-out both", pointerEvents: "none" }} /> : null}
          <div style={{ position: "relative", display: "flex", alignItems: "flex-end", gap: isMobile ? 8 : 18, padding: isMobile ? "12px 12px 0" : "18px 22px 0", ...(isMobile ? { height: HEADER_H, boxSizing: "border-box" } : {}) }}>
            <div style={{ flex: 1, minWidth: 0, paddingBottom: isMobile ? 12 : 18, alignSelf: isMobile ? "stretch" : undefined, display: isMobile ? "flex" : undefined, flexDirection: "column", justifyContent: "space-between", position: "relative", zIndex: 1 }}>
              {/* Phones: one line, sized to fit beside the buttons (user, 2026-11-18). */}
              <div style={{ fontSize: isMobile ? nameSize(p.name) : 48, fontWeight: 900, textTransform: "uppercase", lineHeight: isMobile ? 1.05 : 0.95, letterSpacing: "-0.01em", paddingRight: isMobile ? 0 : 150, textShadow: "0 2px 12px rgba(0,0,0,0.35)", ...(isMobile ? { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingRight: 92, paddingTop: 4 } : {}) }}>{p.name}</div>
              <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 6 : 10, marginTop: isMobile ? 8 : 14, minWidth: 0, ...(isMobile ? { maxWidth: "56%" } : {}) }}>
                <Logo onColor b={b} size={isMobile ? 28 : 44} />
                {(moving || gone) && <span style={{ fontSize: isMobile ? 16 : 26, fontWeight: 900, opacity: 0.85 }}>→</span>}
                {gone && <DepartureIcon kind={gone} dark size={isMobile ? 28 : 44} />}
                {!moving ? null : to ? <span key={celebrate || "to"} className="wdc-anim" style={{ display: "inline-flex", animation: celebrate ? "wdcPop .7s .35s cubic-bezier(.2,.8,.2,1) both" : undefined }}><Logo onColor b={brand(to)} size={isMobile ? 28 : 44} /></span>
                  : <span aria-label="Undecided" style={{ width: isMobile ? 28 : 44, height: isMobile ? 28 : 44, flexShrink: 0, borderRadius: "50%", border: "2px dashed rgba(255,255,255,0.6)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: isMobile ? 15 : 22, fontWeight: 900 }}>?</span>}
                <div style={{ minWidth: 0, marginLeft: 2, flex: 1 }}>
                  {/* Phones: the school's name wraps to a second line rather than cut off. */}
                  <div style={{ fontSize: isMobile ? 11 : 14, fontWeight: 900, lineHeight: 1.2, ...(isMobile ? { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" } : { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }) }}>{home?.school}{to ? ` → ${state.teams[to]?.school}` : ""}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                    <TransferStars stars={p.stars} size="sm" />
                    <span style={{ fontSize: 11, fontWeight: 900, background: "rgba(0,0,0,0.35)", borderRadius: 6, padding: "3px 7px" }}>{p.pos}</span>
                    {status[0] && <span style={{ fontSize: 11, fontWeight: 900, color: status[1] }}>{status[0]}</span>}
                    {p.team === team && <span style={{ fontSize: 11, fontWeight: 900, color: RED }}>Your player</span>}
                    {sim.recs?.[p.id] && p.status === "portal" && <RecChip state={state} pid={p.id} rec={sim.recs[p.id]} />}
                  </div>
                </div>
              </div>
            </div>
            {/* The headshot over his school's faint logo, centered behind
                him (the NFL shield once he's gone to the draft). */}
            {shot && (
              <div style={isMobile ? { position: "absolute", right: 2, bottom: 0, display: "flex", zIndex: 0 } : { position: "relative", flexShrink: 0, alignSelf: "flex-end", display: "flex" }}>
                {(drafted ? NFL_ICON : hb.LogoDark || hb.Logo1) && (
                  <div aria-hidden="true" style={{ position: "absolute", left: "50%", top: "46%", transform: "translate(-50%, -50%)", width: isMobile ? 150 : 200, height: isMobile ? 150 : 200, pointerEvents: "none" }}>
                    <img key={hb.School} src={drafted ? NFL_ICON : hb.LogoDark || hb.Logo1} alt="" className="wdc-anim" style={{ width: "100%", height: "100%", objectFit: "contain", opacity: 0.18, animation: celebrate ? "wdcMark 3.2s .4s ease-out both" : undefined }} />
                  </div>
                )}
                <img src={`https://a.espncdn.com/i/headshots/college-football/players/full/${p.id}.png`} alt="" onError={() => setShot(false)}
                  style={{ position: "relative", height: isMobile ? 132 : 160, width: "auto", objectFit: "contain", objectPosition: "bottom", filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.45))" }} />
              </div>
            )}
          </div>
          {/* Offer sent: a small toast — never mistaken for a commitment. */}
          {sent && !celebrate ? (
            <div key={`s${sent.at}`} role="status" aria-live="polite" className="wdc-anim" style={{
              position: "absolute", left: "50%", bottom: 12, zIndex: 4, pointerEvents: "none", animation: "wdcToast 2.3s ease both",
              display: "flex", alignItems: "center", gap: 10, padding: "8px 14px 8px 10px", borderRadius: 999, background: "rgba(8,14,26,0.92)", border: `1px solid ${LINE}`, boxShadow: "0 8px 24px rgba(0,0,0,0.45)", whiteSpace: "nowrap",
            }}>
              <Logo b={brand(team)} size={22} />
              <span style={{ fontSize: 13, fontWeight: 900 }}>{sent.keep ? "Offer to stay sent" : "Offer sent"}</span>
              <span style={{ fontSize: 13, fontWeight: 900, color: GOLD }}>{money(sent.nil)}</span>
            </div>
          ) : null}
          {celebrate ? (
            <div key={`c${celebrate}`} aria-live="polite" style={{ position: "absolute", inset: 0, pointerEvents: "none", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div className="wdc-anim" style={{ animation: "wdcOut 3.6s both" }}>
                <div className="wdc-anim" style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 16, background: "rgba(0,0,0,0.6)", border: "3px solid #fff", borderRadius: 14, padding: isMobile ? "8px 14px" : "10px 22px", animation: "wdcStamp .55s .7s cubic-bezier(.2,.8,.2,1) both", boxShadow: "0 10px 40px rgba(0,0,0,0.5)" }}>
                  <Logo b={nb} size={isMobile ? 40 : 60} />
                  <div>
                    <div style={{ fontSize: isMobile ? 22 : 34, fontWeight: 900, letterSpacing: "0.08em", lineHeight: 1 }}>COMMITTED</div>
                    <div style={{ fontSize: isMobile ? 11 : 13, fontWeight: 900, letterSpacing: "0.14em", opacity: 0.9, marginTop: 3 }}>{(state.teams[p.to]?.school || "").toUpperCase()}</div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
          {/* Above the name block (zIndex 1 — on phones it spans the header
              and was swallowing taps on these). */}
          <div style={{ position: "absolute", top: 10, right: 10, display: "flex", gap: 6, zIndex: 6 }}>
            <button type="button" onClick={() => sim.toggleStar(p.id)} aria-label={sim.starred.has(p.id) ? "Unstar" : "Star"} style={{ ...pill(sim.starred.has(p.id), GOLD), background: sim.starred.has(p.id) ? GOLD : "rgba(0,0,0,0.4)", borderColor: "transparent" }}>{sim.starred.has(p.id) ? "★" : "☆"}{isMobile ? "" : sim.starred.has(p.id) ? " On your board" : " Star"}</button>
            <button type="button" onClick={onClose} aria-label="Close" style={{ ...pill(false), background: "rgba(0,0,0,0.4)", borderColor: "transparent", padding: "7px 11px" }}>✕</button>
          </div>
        </div>

        {celebrate ? (
          <div key={`f${celebrate}`} aria-hidden="true" style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none", zIndex: 5 }}>
            {confetti.map((c) => (
              <span key={c.i} className="wdc-anim" style={{
                position: "absolute", left: `${c.left}%`, top: 0, width: c.w, height: c.w * 0.45, borderRadius: 2,
                background: [c1, c2, "#ffffff", GOLD][c.i % 4], "--dx": c.dx, "--dy": c.dy, "--rot": c.rot,
                animation: `wdcFall ${c.dur}s ${0.75 + c.delay}s cubic-bezier(.2,.6,.4,1) both`,
              }} />
            ))}
          </div>
        ) : null}
        <div style={{ padding: isMobile ? "4px 14px 20px" : "6px 22px 22px" }}>
          {/* Your staff's word on him. */}
          {/* (Not once he's on your board — the chip in the header says it.) */}
          {sim.recs?.[p.id] && p.status === "portal" && !onBoard && <div style={{ marginTop: 14 }}><RecQuote state={state} pid={p.id} rec={sim.recs[p.id]} /></div>}
          {/* Bio. */}
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 2 : 3}, minmax(0, 1fr))`, gap: 8, marginTop: 14 }}>
            {bio.map(([k, v]) => <Box key={k} label={k}>{v}</Box>)}
          </div>
          {row?.slug && <a href={`/player/${row.slug}`} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 10, fontSize: 12, fontWeight: 900, color: GOLD }}>Full We-Draft profile ↗</a>}

          {/* College interest — the recruitment. */}
          {moving && <H right={to ? null : <span style={{ fontSize: 11, fontWeight: 800, color: SUB }}>{p.list ? `Down to his top ${p.list} · ` : ""}Commits at {Math.round(bar * 100)}+ · offers land the window after they're made</span>}>{to ? "Commitment" : "College interest"}</H>}
          {!moving ? null : to ? (
            // Signed: the deal he took, then the rest of the mix.
            <>
            <div style={{ display: "flex", alignItems: "center", gap: 12, background: "rgba(126,226,168,0.08)", border: "1px solid rgba(126,226,168,0.45)", borderRadius: 10, padding: "10px 12px" }}>
              <Logo b={brand(to)} size={34} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: 14 }}>Committed to {state.teams[to]?.school}{to === team ? " — your signing" : ""}</div>
                <div style={{ fontSize: 12, fontWeight: 800, color: SUB }}>{p.deal?.window ? `Portal window ${p.deal.window}` : ""}</div>
              </div>
              <div style={{ fontSize: 18, fontWeight: 900, color: GREEN }}>{money(p.deal?.nil || 0)}</div>
            </div>
            {/* The rest of the mix when he committed — who else was on him. */}
            {(p.mix || []).filter((x) => x.slug !== to && state.teams[x.slug]).map((x) => (
              <div key={x.slug} style={{ display: "grid", gridTemplateColumns: "26px minmax(0,1fr) auto 36px", alignItems: "center", gap: 10, background: x.slug === team ? "rgba(246,162,29,0.08)" : "#111a2b", border: `1px solid ${x.slug === team ? "rgba(246,162,29,0.45)" : LINE}`, borderRadius: 10, padding: "6px 10px", marginTop: 6 }}>
                <Logo b={brand(x.slug)} size={22} />
                <span style={{ fontWeight: 900, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{state.teams[x.slug].school}{x.slug === team ? " (you)" : ""}</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: x.nil != null ? SUB : "#9fc3ff" }}>{x.nil != null ? money(x.nil) : "Contacted"}</span>
                <span style={{ fontSize: 15, fontWeight: 900, color: "#9fc3ff", textAlign: "right" }}>{Math.round(x.g * 100)}</span>
              </div>
            ))}
            </>
          ) : interest.length === 0 ? <div style={{ fontSize: 13, color: SUB, fontWeight: 700 }}>No schools on him yet.</div> : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {/* Top 5 (yours pinned under them if it's further down), the rest behind the expand. */}
              {(allOffers ? interest : interest.filter((x, j) => j < TOP_OFFERS || x.yours)).map((x) => {
                const i = interest.indexOf(x);
                const g = Math.round(x.grade * 100);
                const color = x.yours ? GOLD : i === 0 ? GREEN : "#9fc3ff";
                // NIL, where he'd fit, interest built, how he feels about
                // them, and their portal reputation.
                const meta = (
                  <>
                    {x.evaluating ? <span style={{ color: "#9fc3ff" }}>Contacted</span> : money(x.o.nil)} · <span style={{ color: FIT_COLOR[x.fit] }}>{FIT_LABEL[x.fit]}</span>
                    {x.held > 0 ? <span style={{ color: GREEN }}> · {pts(x.held)} built</span> : null}
                    {x.happy < 100 ? <span style={{ color: happyColor(x.happy) }}> · happiness {x.happy}</span> : null}
                    {/* He sees them chasing others at his position. */}
                    {x.snub > 0 ? <span style={{ color: RED }} title={`They're chasing other ${p.pos}s`}> · {pts(-x.snub)} chasing others</span> : null}
                    {x.coach > 0 ? <span style={{ color: GOLD }} title="Interest their coaches have built"> · {pts(x.coach)} coaches</span> : null}
                  </>
                );
                return (
                  <div key={x.slug} style={{ display: "grid", gridTemplateColumns: isMobile ? "28px minmax(0,1fr) 40px" : "30px 250px minmax(120px,1fr) 230px 44px", alignItems: "center", gap: 10, background: x.yours ? "rgba(246,162,29,0.08)" : "#111a2b", border: `1px solid ${x.yours ? "rgba(246,162,29,0.45)" : LINE}`, borderRadius: 10, padding: "8px 10px" }}>
                    <Logo b={brand(x.slug)} size={26} />
                    <div style={{ minWidth: 0 }}>
                      {/* The school, then small tags — the name never loses room to them. */}
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <span style={{ fontWeight: 900, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{state.teams[x.slug]?.school}</span>
                                {x.yours && <Tag color={GOLD}>{i >= TOP_OFFERS ? `You · #${i + 1}` : "You"}</Tag>}
                        {i === 0 && <Tag color={GREEN}>Leader</Tag>}
                        <CoachTags state={state} slug={x.slug} pid={p.id} />
                      </div>
                      {isMobile && <div style={{ fontSize: 11, fontWeight: 800, color: SUB }}>{meta}</div>}
                      {isMobile && <div style={{ height: 6, borderRadius: 3, background: "#1a2438", marginTop: 4, overflow: "hidden" }}><div style={{ width: `${Math.min(100, g)}%`, height: "100%", background: color }} /></div>}
                    </div>
                    {!isMobile && (
                      <div style={{ position: "relative", height: 10, borderRadius: 5, background: "#1a2438", overflow: "hidden" }}>
                        <div style={{ width: `${Math.min(100, g)}%`, height: "100%", background: color, borderRadius: 5 }} />
                        <div title="Commit line" style={{ position: "absolute", top: -2, bottom: -2, left: `${Math.min(100, bar * 100)}%`, width: 2, background: "#fff", opacity: 0.6 }} />
                      </div>
                    )}
                    {!isMobile && <div style={{ fontSize: 12, fontWeight: 800, color: SUB, textAlign: "right" }}>{meta}</div>}
                    <div style={{ fontSize: 18, fontWeight: 900, color, textAlign: "right" }}>{g}</div>
                  </div>
                );
              })}
              {interest.length > TOP_OFFERS && (
                <button type="button" onClick={() => setAllOffers((v) => !v)} style={{ alignSelf: "center", marginTop: 2, background: "none", border: `1px solid ${LINE}`, borderRadius: 999, color: GOLD, fontWeight: 900, fontSize: 12, padding: "6px 14px", cursor: "pointer", fontFamily: "inherit" }}>
                  {(() => {
                    const hidden = interest.filter((x, j) => j >= TOP_OFFERS && !x.yours).length;
                    return allOffers ? "Show top 5" : `Show ${hidden} more school${hidden === 1 ? "" : "s"}`;
                  })()}
                </button>
              )}
            </div>
          )}

          {cutYou && p.status === "portal" && (
            <div style={{ marginTop: 12, padding: "10px 14px", background: "#3a1219", color: "#ffb3a8", fontWeight: 800, fontSize: 13, borderRadius: 10 }}>
              He cut you from his list after portal window {cutYou}. You can't offer him again.
            </div>
          )}
          {/* Contact him: puts him on your board, and interest starts building
              (the evaluation period's whole move). Removing him is at the
              bottom, by the offer buttons. */}
          {p.status === "portal" && !cutYou && sim.phase === "window" && (
            <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 14px", borderRadius: 10, background: onBoard ? "rgba(126,226,168,0.08)" : "#111a2b", border: `1px solid ${onBoard ? "rgba(126,226,168,0.45)" : LINE}` }}>
              <div style={{ flex: "1 1 220px", fontSize: 12, fontWeight: 700, color: SUB, lineHeight: 1.45 }}>
                {onBoard ? <><b style={{ color: GREEN }}>Contacted</b> {p.evals[team] === (state.cfg.board?.evalWindow ?? 1) ? "in the evaluation period" : `in window ${p.evals[team]}`} — interest building.</>
                  : evalPeriod ? <><b style={{ color: GOLD }}>Evaluation period:</b> no offers yet. Contact him and interest starts building now.</>
                    : <>Not contacted. An offer counts as a contact — or contact him first to start building interest.</>}
                <span> Contacts {sim.board.count}/{sim.board.limit}.</span>
                {onBoard && (p.coach?.[team] || 0) > 0 && <span style={{ color: GOLD }}> Your coaches have built +{Math.round(p.coach[team] * 100)}.</span>}
              </div>
              {/* Your coaches: tap one to put him on this player (user,
                  2026-11-18 — no dragging needed). */}
              {onBoard && (
                <div style={{ flexBasis: "100%" }}>
                  <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", color: SUB, marginBottom: 6 }}>YOUR COACHES · TAP TO PUT ONE ON HIM</div>
                  <CoachButtons sim={sim} pid={p.id} />
                </div>
              )}
              {!onBoard && (
                <button type="button" disabled={sim.board.full} onClick={() => sim.toggleStar(p.id)} style={{ ...pill(true, GOLD), opacity: sim.board.full ? 0.5 : 1 }}>
                  {sim.board.full ? "No contacts left" : "Contact"}
                </button>
              )}
            </div>
          )}
          {/* The evaluation period has no offer buttons — Remove sits alone. */}
          {!canOffer && onBoard && p.status === "portal" && sim.phase === "window" && (
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" style={{ ...pill(false), color: RED }} onClick={() => sim.toggleStar(p.id)}>Drop</button>
            </div>
          )}
          {/* Keep him: a retention offer (opening windows). */}
          {canRetain && (p.considering === "demand" ? <Demand p={p} sim={sim} /> : <Retain p={p} sim={sim} team={team} nil={nil} setNil={setNil} isMobile={isMobile} />)}

          {/* The offer: NIL. He judges your room himself. Locked (dimmed, with
              when it opens) while an offer isn't possible. */}
          {showOffer && (
            <>
              <H right={<span style={{ fontSize: 11, fontWeight: 800, color: SUB }}>{money(max)} available</span>}>{mine ? "Your offer" : market && p.team === team ? "Offer to bring him back" : "Make an offer"}</H>
              {lockNote && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, padding: "10px 14px", borderRadius: 10, background: "rgba(246,162,29,0.1)", border: "1px solid rgba(246,162,29,0.45)", fontSize: 13, fontWeight: 800, lineHeight: 1.45 }}>
                  <span aria-hidden="true" style={{ fontSize: 16 }}>🔒</span>
                  <span>{lockNote}</span>
                </div>
              )}
              <div aria-disabled={!canOffer || undefined} style={canOffer ? undefined : { opacity: 0.45, pointerEvents: "none", userSelect: "none" }}>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0,1.1fr) minmax(0,1fr)", gap: 14 }}>
                <div style={{ background: "#111a2b", border: `1px solid ${LINE}`, borderRadius: 12, padding: 14 }}>
                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", color: SUB }}>NIL</span>
                    <span style={{ fontSize: 11, fontWeight: 800, color: SUB }}>Asking about <b style={{ color: INK }}>{money(p.ask)}</b></span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
                    <span style={{ fontSize: 28, fontWeight: 900, color: nil > max ? RED : INK, minWidth: 96 }}>{money(nil)}</span>
                    <input type="range" className="wdc-range" min={0} max={slideMax} step={Math.max(1000, Math.round(p.ask / 100 / 1000) * 1000)} value={Math.min(nil, slideMax)} onChange={(e) => setNil(Number(e.target.value))} onInput={(e) => setNil(Number(e.target.value))} aria-label="NIL offer" style={{ flex: 1, minWidth: 0, accentColor: GOLD }} />
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                    {[0.5, 0.8, 1, 1.25, 1.5, 2].map((m) => <button key={m} type="button" style={pill(Math.round(p.ask * m / 1000) * 1000 === nil, BLUE)} onClick={() => setNil(Math.round((p.ask * m) / 1000) * 1000)}>{m === 1 ? "Ask" : `${Math.round(m * 100)}%`}</button>)}
                    <input type="number" min={0} step={10000} value={nil} onChange={(e) => setNil(Math.max(0, Number(e.target.value) || 0))} aria-label="NIL amount" style={{ width: 110, background: "#0b1322", color: INK, border: `1px solid ${LINE}`, borderRadius: 999, padding: "6px 10px", fontWeight: 800, fontSize: 12 }} />
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: SUB, marginTop: 12, lineHeight: 1.45 }}>
                    In your {p.pos} room he'd fit as <b style={{ color: FIT_COLOR[room.fit] }}>{FIT_LABEL[room.fit]}</b>
                    {room.better.length ? <> — {room.better.length} better player{room.better.length === 1 ? "" : "s"} ({room.better.slice(0, 3).map((x) => x.name.split(" ").slice(-1)[0]).join(", ")}{room.better.length > 3 ? "…" : ""})</> : <> — no one better there</>}, you start {room.starters}.
                    {room.chasing.length ? <> He sees you're also chasing {room.chasing.length} other {p.pos}{room.chasing.length === 1 ? "" : "s"} ({room.chasing.slice(0, 3).map((x) => x.name.split(" ").slice(-1)[0]).join(", ")}).</> : null}
                    {!mine && !moved && state.window < state.windows ? " Offer now: interest builds every window your offer stands." : ""}
                  </div>
                  {/* Make / New / Pull / Drop — right under the NIL (user, 2026-11-18). */}
              {moved ? (
                <div style={{ marginTop: 10, padding: "8px 12px", background: "#13233f", color: "#9fc3ff", fontWeight: 800, fontSize: 13, borderRadius: 8 }}>
                  You've made your move on him this window. You can offer again next window.
                </div>
              ) : null}
              {sim.error && <div style={{ marginTop: 10, padding: "8px 12px", background: "#3a1219", color: "#ffb3a8", fontWeight: 800, fontSize: 13, borderRadius: 8 }}>{sim.error}</div>}
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12, flexWrap: "wrap" }}>
                {/* Drop: off your board — pulling your offer too, if one's out. */}
                {onBoard && canOffer && <button type="button" title={mine ? "Drop him — pulls your offer" : "Drop him from your board"} style={{ ...pill(false), color: RED }} onClick={() => sim.toggleStar(p.id)}>Drop</button>}
                {mine && !moved && <button type="button" style={pill(false)} onClick={() => sim.retract(p.id)}>Pull Offer</button>}
                <button type="button" disabled={!canOffer || nil > max || moved} style={{ ...pill(true, "#2e7d32"), padding: "11px 22px", fontSize: 14, opacity: nil > max || moved ? 0.5 : 1 }} onClick={() => sim.offer(p.id, { nil })}>{mine ? "New Offer" : "Make Offer"}</button>
              </div>
                </div>
                {/* How he sees it. */}
                <div style={{ background: "#111a2b", border: `1px solid ${LINE}`, borderRadius: 12, padding: 14 }}>
                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", color: SUB }}>HOW HE SEES YOUR OFFER</span>
                    <span style={{ fontSize: 22, fontWeight: 900, color: yours && top && yours.slug === top.slug ? GREEN : GOLD }}>{yours ? Math.round(yours.grade * 100) : "—"}</span>
                  </div>
                  {/* His letters always; how you score on each only once
                      you've sent an offer. */}
                  {order.map((k) => {
                    const v = yours ? yours.scores[k] || 0 : null;
                    return (
                      <div key={k} style={{ display: "grid", gridTemplateColumns: "22px 96px minmax(0,1fr)", alignItems: "center", gap: 8, marginTop: 7 }}>
                        <Letter l={letterOf(p, k, state.cfg)} />
                        <span style={{ fontSize: 12, fontWeight: 800 }}>{VALUE_LABEL[k]}</span>
                        {v == null ? <span /> : <div style={{ height: 8, borderRadius: 4, background: "#1a2438", overflow: "hidden" }}><div style={{ width: `${Math.round(v * 100)}%`, height: "100%", background: v >= 0.66 ? GREEN : v >= 0.33 ? GOLD : RED }} /></div>}
                      </div>
                    );
                  })}
                  {!yours && <div style={{ fontSize: 12, fontWeight: 800, color: SUB, marginTop: 10 }}>Make an offer to see how he sees it.</div>}
                  {/* The recruiting process — happiness with you and interest built. */}
                  {yours && (
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${LINE}` }}>
                      <div style={{ display: "grid", gridTemplateColumns: "118px minmax(0,1fr) 34px", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 12, fontWeight: 800 }}>Process</span>
                        <div style={{ height: 8, borderRadius: 4, background: "#1a2438", overflow: "hidden" }}><div style={{ width: `${Math.round((yours.process || 0) * 100)}%`, height: "100%", background: happyColor(happy) }} /></div>
                        <span style={{ fontSize: 12, fontWeight: 900, textAlign: "right", color: happyColor(happy) }}>{Math.round((yours.process || 0) * 100)}</span>
                      </div>
                      <div style={{ fontSize: 11, fontWeight: 800, color: SUB, marginTop: 5 }}>
                        Happiness with you <b style={{ color: happyColor(happy) }}>{happy}</b>{yours.held > 0 ? <> · <span style={{ color: GREEN }}>{pts(yours.held)} interest built</span></> : null}
                      </div>
                    </div>
                  )}
                  <div style={{ fontSize: 11, fontWeight: 700, color: SUB, marginTop: 8 }}>{yours ? "Bars: how your school scores with the offer you sent. " : ""}Letters: how much he cares (A's first). The factors count 3× the process.</div>
                </div>
              </div>
              </div>
            </>
          )}
          {/* The draft grade and last season's stats — below the recruitment
              (user, 2026-11-18: college interest sits right under the bio). */}
          {/* The We-Draft draft grade. */}
          {look && (
            <>
              <H right={<span style={{ fontSize: 11, fontWeight: 800, color: SUB }}>Community grade on We-Draft.com</span>}>We-Draft draft grade</H>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ alignSelf: "flex-start", minWidth: 150, background: "#111a2b", border: `1px solid ${LINE}`, borderRadius: 10, padding: "10px 14px", display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ background: look.bg, border: `2px solid ${look.border}`, borderRadius: 10, padding: "6px 12px", fontWeight: 900, fontSize: 22, lineHeight: 1, textAlign: "center" }}>
                    {look.qualifier && <div style={{ fontSize: 9, letterSpacing: "0.12em", marginBottom: 3 }}>{look.qualifier}</div>}{look.short}
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 900 }}>{label}</div>
                    <div style={{ fontSize: 12, fontWeight: 800, color: SUB }}>{draftClass ? `${draftClass} draft class` : "Draft class"}</div>
                  </div>
                </div>
                {[["Strengths", p.str, GREEN], ["Weaknesses", p.weak, RED]].map(([k, list, color]) => list?.length ? (
                  <div key={k} style={{ background: "#111a2b", border: `1px solid ${LINE}`, borderRadius: 10, padding: "8px 12px" }}>
                    <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", color, textTransform: "uppercase" }}>{k}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                      {list.map((x) => <span key={x} style={{ fontSize: 12, fontWeight: 900, borderRadius: 999, padding: "4px 10px", border: `1px solid ${color}55`, color }}>{x}</span>)}
                    </div>
                  </div>
                ) : null)}
              </div>
            </>
          )}

          {/* Last season's stats — only when there are some. */}
          {tiles.length > 0 && (
            <>
              <H>Last season</H>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${isMobile ? 92 : 104}px, 1fr))`, gap: 8 }}>
                {tiles.map(([k, v]) => (
                  <div key={k} style={{ background: "#111a2b", border: `1px solid ${LINE}`, borderRadius: 10, padding: "8px 10px", textAlign: "center" }}>
                    <div style={{ fontSize: 20, fontWeight: 900 }}>{v}</div>
                    <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.1em", color: SUB, textTransform: "uppercase" }}>{k}</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Career path — moved along by the sim; at the very bottom, dark
              (only the high school keeps a light circle). */}
          {careerPlayer && (() => {
            const statusRows = drafted ? [{ key: "nfl", name: `${(state.season || 0) + 1} NFL Draft`, brand: { Logo1: NFL_ICON }, span: "Declared", accolades: [] }]
              : p.status === "declared" ? [{ key: "grad", name: "Out of Eligibility", brand: { Logo1: GRAD_ICON.light }, span: `Final season ${state.season || ""}`, accolades: [] }] : [];
            const rows = [...statusRows, ...career.rows];
            if (!rows.length) return null;
            return (
              <>
                <H>Career path</H>
                <div style={{ background: "#111a2b", border: `1px solid ${LINE}`, borderRadius: 12, padding: isMobile ? "12px" : "14px 16px" }}>
                  {rows.map(({ key, ...x }, i) => <CareerStop key={key} {...x} to={undefined} dark isMobile last={i === rows.length - 1} />)}
                </div>
              </>
            );
          })()}

        </div>
      </div>
    </div>
    </PopLayer>
  );
}

// ── Market Watch: one of yours wants the market rate ──
// Pay what he's asking (nothing less), or let him enter the portal.
function Demand({ p, sim }) {
  const { state, view } = sim;
  const comp = state.players[p.demand.comp];
  const paying = p.retain && p.retain.nil >= p.demand.nil;
  const short = !paying && view.available < p.demand.nil;
  return (
    <>
      <H right={<span style={{ fontSize: 11, fontWeight: 800, color: SUB }}>{money(view.available)} available</span>}>He wants the market rate</H>
      <div style={{ background: "#111a2b", border: `1px solid ${LINE}`, borderRadius: 12, padding: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: SUB, lineHeight: 1.5 }}>
          {comp ? <>He watched <b style={{ color: INK }}>{comp.name}</b> ({comp.stars}★ {comp.pos}) sign with {state.teams[comp.to]?.school} for <b style={{ color: INK }}>{money(comp.deal?.nil || 0)}</b>. </> : null}
          Now he wants <b style={{ color: GOLD }}>{money(p.demand.nil)}</b> — or he enters the portal.
        </div>
        {sim.error && <div style={{ marginTop: 10, padding: "8px 12px", background: "#3a1219", color: "#ffb3a8", fontWeight: 800, fontSize: 13, borderRadius: 8 }}>{sim.error}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12, flexWrap: "wrap" }}>
          <button type="button" style={{ ...pill(!paying, "#c0392b") }} onClick={() => sim.unretain(p.id)}>{paying ? "Let him go" : "Letting him go"}</button>
          <button type="button" disabled={short} style={{ ...pill(paying, "#2e7d32"), padding: "11px 22px", fontSize: 14, opacity: short ? 0.5 : 1 }} onClick={() => sim.retain(p.id, { nil: p.demand.nil })}>{paying ? `Paying ${money(p.demand.nil)} ✓` : `Pay ${money(p.demand.nil)}`}</button>
        </div>
      </div>
    </>
  );
}

// ── Keep him: one of yours deciding in an opening window ──
// NFL: his chance of leaving, before → with your offer. Transfer: his chance
// of staying with it, and how he sees staying, factor by factor (A's first).
function Retain({ p, sim, team, nil, setNil, isMobile }) {
  const { state, view } = sim;
  const nfl = p.considering === "nfl";
  const base = retainOdds(state, p, null);
  const odds = retainOdds(state, p, { nil });
  const max = view.available + (p.retain?.nil || 0);
  const room = fitAt(state, team, p);
  const scores = nfl ? null : homeScores(state, p, { nil });
  const slideMax = Math.max(Math.round((base.ask * 2.5) / 1000) * 1000, 10000);
  const good = (c) => (c >= 0.6 ? GREEN : c >= 0.35 ? GOLD : RED);
  return (
    <>
      <H right={<span style={{ fontSize: 11, fontWeight: 800, color: SUB }}>{money(max)} available</span>}>{p.retain ? "Your offer to keep him" : "Keep him"}</H>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0,1.1fr) minmax(0,1fr)", gap: 14 }}>
        <div style={{ background: "#111a2b", border: `1px solid ${LINE}`, borderRadius: 12, padding: 14 }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", color: SUB }}>NIL</span>
            <span style={{ fontSize: 11, fontWeight: 800, color: SUB }}>{nfl ? "To stay out of the draft" : "To stay"}: about <b style={{ color: INK }}>{money(base.ask)}</b></span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
            <span style={{ fontSize: 28, fontWeight: 900, color: nil > max ? RED : INK, minWidth: 96 }}>{money(nil)}</span>
            <input type="range" className="wdc-range" min={0} max={slideMax} step={Math.max(1000, Math.round(base.ask / 100 / 1000) * 1000)} value={Math.min(nil, slideMax)} onChange={(e) => setNil(Number(e.target.value))} onInput={(e) => setNil(Number(e.target.value))} aria-label="Retention NIL" style={{ flex: 1, minWidth: 0, accentColor: GOLD }} />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
            {[0.5, 0.8, 1, 1.25, 1.5].map((m) => <button key={m} type="button" style={pill(Math.round(base.ask * m / 1000) * 1000 === nil, BLUE)} onClick={() => setNil(Math.round((base.ask * m) / 1000) * 1000)}>{m === 1 ? "Ask" : `${Math.round(m * 100)}%`}</button>)}
            <input type="number" min={0} step={10000} value={nil} onChange={(e) => setNil(Math.max(0, Number(e.target.value) || 0))} aria-label="Retention NIL amount" style={{ width: 110, background: "#0b1322", color: INK, border: `1px solid ${LINE}`, borderRadius: 999, padding: "6px 10px", fontWeight: 800, fontSize: 12 }} />
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: SUB, marginTop: 12, lineHeight: 1.45 }}>
            Coming back, he'd fit as <b style={{ color: FIT_COLOR[room.fit] }}>{FIT_LABEL[room.fit]}</b> in your {p.pos} room
            {room.better.length ? <> — {room.better.length} better player{room.better.length === 1 ? "" : "s"} ({room.better.slice(0, 3).map((x) => x.name.split(" ").slice(-1)[0]).join(", ")}{room.better.length > 3 ? "…" : ""})</> : <> — no one better there</>}.
          </div>
        </div>
        <div style={{ background: "#111a2b", border: `1px solid ${LINE}`, borderRadius: 12, padding: 14 }}>
          {nfl ? (
            <>
              <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", color: SUB }}>CHANCE HE LEAVES FOR THE NFL</span>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 8 }}>
                <span style={{ fontSize: 22, fontWeight: 900, color: SUB }}>{pctOf(base.chance)}</span>
                <span style={{ fontSize: 18, fontWeight: 900, color: SUB }}>→</span>
                <span style={{ fontSize: 34, fontWeight: 900, color: good(1 - odds.chance) }}>{pctOf(odds.chance)}</span>
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: SUB, marginTop: 8, lineHeight: 1.45 }}>The better his draft grade, the less money moves him.</div>
            </>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", color: SUB }}>CHANCE HE STAYS</span>
                <span style={{ fontSize: 26, fontWeight: 900, color: good(odds.chance) }}>{pctOf(odds.chance)}</span>
              </div>
              <div style={{ fontSize: 11, fontWeight: 800, color: SUB, marginTop: 6 }}>How he sees staying</div>
              {byLetter(p).map((k) => {
                const v = scores[k] || 0;
                return (
                  <div key={k} style={{ display: "grid", gridTemplateColumns: "22px 96px minmax(0,1fr)", alignItems: "center", gap: 8, marginTop: 7 }}>
                    <Letter l={letterOf(p, k, state.cfg)} />
                    <span style={{ fontSize: 12, fontWeight: 800 }}>{VALUE_LABEL[k]}</span>
                    <div style={{ height: 8, borderRadius: 4, background: "#1a2438", overflow: "hidden" }}><div style={{ width: `${Math.round(v * 100)}%`, height: "100%", background: v >= 0.66 ? GREEN : v >= 0.33 ? GOLD : RED }} /></div>
                  </div>
                );
              })}
              <div style={{ fontSize: 11, fontWeight: 700, color: SUB, marginTop: 8 }}>Bars: how your school scores with this offer. Letters: how much he cares.</div>
            </>
          )}
        </div>
      </div>
      {sim.error && <div style={{ marginTop: 10, padding: "8px 12px", background: "#3a1219", color: "#ffb3a8", fontWeight: 800, fontSize: 13, borderRadius: 8 }}>{sim.error}</div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12, flexWrap: "wrap" }}>
        {p.retain && <button type="button" style={pill(false)} onClick={() => sim.unretain(p.id)}>Pull Offer</button>}
        <button type="button" disabled={nil > max} style={{ ...pill(true, "#2e7d32"), padding: "11px 22px", fontSize: 14, opacity: nil > max ? 0.5 : 1 }} onClick={() => sim.retain(p.id, { nil })}>{p.retain ? "Update Offer" : "Make Offer"}</button>
      </div>
    </>
  );
}
