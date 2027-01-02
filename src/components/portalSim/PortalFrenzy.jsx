// src/components/portalSim/PortalFrenzy.jsx
//
// Portal Frenzy: the Transfer Portal Sim's default mode (user, 2027-01-02).
// The rules are in utils/portalSim/portalFrenzy.js. The whole game is played
// from the board: every row has his interest in your school (in words — the
// head start behind it stays hidden), who leads, where he stands, three
// offers at the price you'd really pay, an auto-bid and a visit.
// Clicking a player only adds detail (his bio, how his recruitment is
// going) — nothing needs it. Rows never change size or order while the
// clock runs. The longer game is pages/PortalSim.jsx's LiveSim ("Portal
// Period").
import { useEffect, useMemo, useRef, useState } from "react";
import TransferStars from "../TransferStars";
import PopLayer, { popMaxHeight } from "./PopLayer";
import { PlayerFace, SaveClassButton, ShareClass, gradeColor } from "./PortalCommunity";
import FrenzyStory, { FrenzyGraphic, HeadShot } from "./FrenzyStory";
import { STAT_COLS } from "../../utils/portalSim/stats";
import { money as shortMoney } from "../../utils/portalSim/data";
import { recordPortalResult } from "../../utils/portalSim/publicSims";
import { fetchPortalTeamPage } from "../../utils/portalData";
import { PORTAL_PUBLIC } from "../../utils/portalRelease";
import { countPortalSim } from "../../utils/portalSim/usage";
import {
  BOARD_MAX, INTEREST, KINDS, PERIOD_MS, TICK_MS, VISITS, VISIT_MAX, autoBlock, autoHeld, bid, boardCount, budgetLeft, clearAuto, finalClasses, finishPeriod, initFrenzy, interestOf, racesOf, rowOf, setAuto, star, startPeriod, suggestions, tick, visit,
} from "../../utils/portalSim/portalFrenzy";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const RED = "#ff6b6b";
const GREEN = "#3fb950";
const INK = "#eef2f8";
const SUB = "#8b9bb4";
const LINE = "#1f2b42";
const PANEL = { background: "#0e1626", border: `1px solid ${LINE}`, borderRadius: 16, overflow: "hidden" };
const POS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB", "K", "P"];
const PAGE = 50;
const KIND_LOOK = { low: ["LOW", "#1a2438"], market: ["MED", BLUE], high: ["HIGH", "#b06f00"] };
const ROLE_TEXT = { starter: "Would start", rotation: "Would play", depth: "Depth" };
const BLOCK_TEXT = { budget: "Over budget", full: "Class full", late: "Too late", own: "Your player", closed: "Closed" };
const VISIT_TEXT = { none: "No visits left", max: "Visited twice", own: "Your player", closed: "Visits open with the clock" };
const money = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : shortMoney(n));
const clockText = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const isLocal = () => ["localhost", "127.0.0.1"].includes(window.location.hostname);
const bestFirst = (a, b) => b.stars - a.stars || b.ask - a.ask;

function Logo({ b, size = 22 }) {
  const src = b?.LogoDark || b?.LogoBlack || b?.Logo1;
  return <span style={{ width: size, height: size, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{src && <img src={src} alt={b?.School || ""} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />}</span>;
}

export default function PortalFrenzy({ data, run, isMobile, tabs: doneTabs, onDone, onSettings, onRerun }) {
  const team = run.team;
  const brand = data.branding;
  const b = brand[team] || {};
  const c1 = b.Color1 || BLUE;
  const c2 = b.Color2 || GOLD;
  const [s, setS] = useState(() => initFrenzy(data, { userTeam: team, seed: run.seed, scratch: !!run.scratch }));
  const [view, setView] = useState("staff");
  const [card, setCard] = useState(null);
  // The school's 2027 high school class, for the depth chart.
  const [signees, setSignees] = useState([]);
  useEffect(() => { let on = true; fetchPortalTeamPage(team).then((d) => on && setSignees(d?.signees || [])).catch(() => {}); return () => { on = false; }; }, [team]);
  const live = s.phase === "p1" || s.phase === "p2";
  const done = s.phase === "done";

  useEffect(() => {
    if (!live) return undefined;
    const id = setInterval(() => setS((x) => tick(x)), TICK_MS);
    return () => clearInterval(id);
  }, [live]);
  const counted = useRef(false);
  const begin = () => {
    if (!counted.current) { counted.current = true; if (!isLocal()) countPortalSim("started", team); }
    setS((x) => startPeriod(x));
    if (s.board.length) setView("board");
  };
  useEffect(() => { if (s.phase === "half") setView("board"); if (s.phase === "done") { setCard(null); onDone?.(); } }, [s.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = { star: (id) => setS((x) => star(x, id)), bid: (id, k) => setS((x) => bid(x, id, k)), visit: (id) => setS((x) => visit(x, id)), auto: (id, max) => setS((x) => setAuto(x, id, max)), unauto: (id) => setS((x) => clearAuto(x, id)), block: (id, max) => autoBlock(s, id, max), open: setCard };
  // The staff's list only changes between periods, never under a click.
  const staff = useMemo(() => (done || live ? null : suggestions(s, BOARD_MAX - 5)), [s.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const staffKept = useRef([]);
  if (staff) staffKept.current = staff;
  const addAll = () => setS((x) => staffKept.current.reduce((y, t) => (y.board.includes(t.id) ? y : star(y, t.id)), x));

  if (done) return <>{doneTabs}<FinalView s={s} team={team} run={run} brand={brand} signees={signees} isMobile={isMobile} onRerun={onRerun} onSettings={onSettings} /></>;
  return (
    <div>
      <Stage s={s} team={team} b={b} c1={c1} c2={c2} isMobile={isMobile} onBegin={begin} onSkip={() => setS((x) => finishPeriod(x))} onSettings={onSettings} />
      <Console s={s} team={team} brand={brand} isMobile={isMobile} view={view} setView={setView} staff={staffKept.current} addAll={addAll} act={act} signees={signees} />
      {card && <PlayerPop s={s} id={card} team={team} brand={brand} isMobile={isMobile} act={act} onClose={() => setCard(null)} />}
    </div>
  );
}

// ── The stage: the clock, the money, the visits ──
function Stage({ s, team, b, c1, c2, isMobile, onBegin, onSkip, onSettings }) {
  const t = s.teams[team];
  const live = s.phase === "p1" || s.phase === "p2";
  const left = budgetLeft(s, team);
  const auto = autoHeld(s, team);
  const label = { board: isMobile ? "YOUR BOARD" : "SET YOUR BOARD", p1: "PERIOD 1", half: "HALFTIME", p2: "PERIOD 2" }[s.phase];
  const boardIds = s.board.map((id) => s.players[id]);
  const note = s.phase === "board" ? `${t.real?.length ? `${t.real.length} already signed for real, and paid for. ` : ""}Star who you're after. You can put opening offers in now.`
    : s.phase === "half" ? `You signed ${t.signed.length}. ${boardIds.filter((p) => p.status === "signed" && p.signed.slug !== team).length} from your board went elsewhere. Reset and get ready: everyone decides in Period 2.`
      : s.phase === "p1" ? "Players only sign now if it isn't close. Everyone else waits for Period 2." : "Decision time. At 0:00, everyone signs with their leader.";
  const ms = live ? PERIOD_MS - s.t : PERIOD_MS;
  const urgent = live && ms <= 15000;
  const pct = (n) => `${Math.max(0, Math.min(100, (100 * n) / t.budget))}%`;
  const big = { border: "none", borderRadius: 999, padding: isMobile ? "11px 18px" : "13px 26px", fontWeight: 900, fontSize: isMobile ? 14 : 16, cursor: "pointer", fontFamily: "inherit", background: GOLD, color: "#111", whiteSpace: "nowrap" };
  return (
    <div style={{ ...PANEL, position: "sticky", top: "var(--wd-nav-offset, 66px)", zIndex: 20, marginBottom: 10, background: `linear-gradient(115deg, ${c1}, color-mix(in srgb, ${c1} 60%, #0e1626) 60%, #0e1626)` }}>
      <div style={{ padding: isMobile ? "10px 12px" : "14px 18px", background: "rgba(0,0,0,0.28)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 18 }}>
          {!isMobile && <Logo b={b} size={56} />}
          <div style={{ width: isMobile ? 92 : 130, flexShrink: 0 }}>
            <div style={{ fontSize: isMobile ? 9 : 11, fontWeight: 900, letterSpacing: "0.12em", color: "#fff", whiteSpace: "nowrap" }}>{label}</div>
            <div role="timer" aria-label="Time left" style={{ fontSize: isMobile ? 34 : 50, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums", color: urgent ? RED : "#fff" }}>{clockText(ms)}</div>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, fontWeight: 900 }}>
              <span style={{ fontSize: isMobile ? 17 : 24, whiteSpace: "nowrap" }}>{money(left)} <span style={{ fontSize: isMobile ? 10 : 12, opacity: 0.85 }}>LEFT</span></span>
              <span style={{ fontSize: isMobile ? 11 : 13, whiteSpace: "nowrap" }}>{t.signed.length} signed · {t.leading} leading</span>
            </div>
            <div title={`${money(t.spent)} signed, ${money(t.lead)} in offers you lead, ${money(auto)} held for auto-bids`} style={{ display: "flex", height: 9, borderRadius: 6, background: "rgba(255,255,255,0.18)", overflow: "hidden", margin: "5px 0" }}>
              <span style={{ width: pct(t.spent), background: GREEN }} /><span style={{ width: pct(t.lead), background: GOLD }} /><span style={{ width: pct(auto), background: "#7fb4ee" }} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: isMobile ? 10 : 12, fontWeight: 900 }}>
              VISITS {Array.from({ length: VISITS }, (_, i) => <span key={i} style={{ width: 11, height: 11, borderRadius: "50%", background: i < (live ? t.visitsLeft : VISITS) ? GOLD : "transparent", border: `2px solid ${GOLD}` }} />)}
              {!isMobile && <span style={{ opacity: 0.8, fontWeight: 700 }}>use them this period or lose them</span>}
            </div>
          </div>
          {!isMobile && (live ? <button type="button" onClick={onSkip} style={{ ...big, background: "rgba(0,0,0,0.4)", color: "#fff", fontSize: 13 }}>{s.phase === "p1" ? "Skip to Period 2" : "Skip to results"}</button>
            : <button type="button" onClick={onBegin} style={big}>START</button>)}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
          <div style={{ flex: 1, minWidth: 0, minHeight: isMobile ? 30 : 18, fontSize: isMobile ? 11.5 : 13, fontWeight: 700, lineHeight: 1.3 }}>{note}</div>
          {isMobile && (live ? <button type="button" onClick={onSkip} style={{ ...big, padding: "8px 12px", fontSize: 11, background: "rgba(0,0,0,0.4)", color: "#fff" }}>{s.phase === "p1" ? "Skip to Period 2" : "Skip to results"}</button> : <button type="button" onClick={onBegin} style={big}>START</button>)}
          {s.phase === "board" && <button type="button" onClick={onSettings} style={{ border: "none", background: "none", color: "#fff", fontWeight: 900, fontSize: 12, cursor: "pointer", fontFamily: "inherit", textDecoration: "underline", whiteSpace: "nowrap" }}>{isMobile ? "Change" : "Change team"}</button>}
        </div>
      </div>
      <div style={{ height: 3, background: c2 }} />
    </div>
  );
}

// ── The console ──
function Console({ s, team, brand, isMobile, view, setView, staff, addAll, act, signees }) {
  const [pos, setPos] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [stats, setStats] = useState(false);
  const [sort, setSort] = useState(null);
  useEffect(() => { setLimit(PAGE); }, [view, pos, q]);
  // The search is Available's only: leaving the tab clears it.
  useEffect(() => { setQ(""); }, [view]);
  useEffect(() => { setSort(null); }, [pos]);
  const order = useMemo(() => Object.values(s.players).sort(bestFirst).map((p) => p.id), []); // eslint-disable-line react-hooks/exhaustive-deps
  const why = useMemo(() => new Map(staff.map((x) => [x.id, x])), [staff]);
  const mine = s.teams[team].signed;
  const open = useMemo(() => order.filter((id) => s.players[id].status === "open" && s.players[id].from !== team), [order, s.players, team]);
  const text = view === "open" ? q.trim().toLowerCase() : "";
  const pick = (ids) => ids.filter((id) => { const p = s.players[id]; return (!pos || p.pos === pos) && (!text || p.name.toLowerCase().includes(text) || (brand[p.from]?.School || "").toLowerCase().includes(text)); });
  // The board keeps its order while the clock runs; signed players drop to
  // their own section under it.
  const board = useMemo(() => [...s.board].sort((a, z) => bestFirst(s.players[a], s.players[z])), [s.board, s.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = colsOf(pos);
  const showStats = stats && !!cols;
  const found = pick(view === "board" ? board : view === "staff" ? staff.map((x) => x.id) : view === "mine" ? mine : open);
  const stat = (id, k) => s.base.players[id].stats?.[k] ?? null;
  const sorted = showStats && sort ? [...found].sort((a, z) => (stat(z, sort) ?? -Infinity) - (stat(a, sort) ?? -Infinity) || 0) : found;
  const ids = sorted.filter((id) => s.players[id].status !== "signed");
  const signed = sorted.filter((id) => s.players[id].status === "signed");
  // When a signing moves the rows up, a tap already on its way to the old
  // spot is ignored, so nobody bids on the wrong player.
  const shifted = useRef(0);
  const seen = useRef(signed.length);
  if (seen.current !== signed.length) { seen.current = signed.length; shifted.current = Date.now(); }
  const steady = (fn) => (...a) => { if (Date.now() - shifted.current > 350) fn(...a); };
  const rowAct = { ...act, star: steady(act.star), bid: steady(act.bid), visit: steady(act.visit), open: steady(act.open) };
  const tabs = [["board", "My Board", `${boardCount(s)}/${BOARD_MAX}`], ["staff", isMobile ? "Coaches" : "Coaches' Picks", staff.length], ["open", "Available", open.length], ["mine", "My Class", mine.length], ["depth", isMobile ? "Depth" : "Depth Chart", null], ["wire", "Signings", s.log.length]];
  const unstarred = staff.filter((x) => !s.board.includes(x.id) && s.players[x.id].status === "open").length;
  const list = view !== "wire" && view !== "depth";
  return (
    <div style={PANEL}>
      <div style={{ background: "#0b1322", borderBottom: `1px solid ${LINE}`, padding: 6 }}>
        <div role="tablist" className="wd-ps-tabs" style={isMobile ? { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 4 } : { display: "flex", gap: 4, overflowX: "auto" }}>
          {tabs.map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} style={{ border: "none", borderRadius: 8, padding: isMobile ? "8px 10px" : "8px 14px", background: view === k ? BLUE : "transparent", color: view === k ? "#fff" : SUB, fontWeight: 900, fontSize: isMobile ? 12 : 13, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>{label}{n != null && <span style={{ opacity: 0.75, marginLeft: 5 }}>{n}</span>}</button>
          ))}
        </div>
        {list && (<>
          <div className="wd-ps-tabs" style={{ display: "flex", gap: 2, overflowX: "auto", alignItems: "center", marginTop: 4 }}>
            {["", ...POS].map((p) => <button key={p} type="button" onClick={() => setPos(p)} aria-pressed={pos === p} style={{ border: "none", borderRadius: 999, padding: isMobile ? "10px 12px" : "5px 9px", background: pos === p ? LINE : "transparent", color: pos === p ? "#fff" : SUB, fontWeight: 900, fontSize: isMobile ? 13 : 11, cursor: "pointer", fontFamily: "inherit" }}>{p || "ALL"}</button>)}
            {view === "open" && !isMobile && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Player or school" aria-label="Search available players" style={{ marginLeft: "auto", minWidth: 130, border: `1px solid ${LINE}`, borderRadius: 8, background: "#0e1626", color: "#fff", padding: "6px 10px", fontSize: isMobile ? 16 : 12, fontFamily: "inherit" }} />}
          </div>
          {view === "open" && isMobile && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Player or school" aria-label="Search available players" style={{ display: "block", width: "100%", boxSizing: "border-box", minHeight: 42, marginTop: 4, border: `1px solid ${LINE}`, borderRadius: 8, background: "#0e1626", color: "#fff", padding: "0 12px", fontSize: 16, fontFamily: "inherit" }} />}
          {cols && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
              <div role="group" aria-label="What each row shows" style={{ display: "inline-flex", background: "#0e1626", border: `1px solid ${LINE}`, borderRadius: 999, padding: 2 }}>
                {[[false, "Bids"], [true, "Stats"]].map(([v, label]) => <button key={label} type="button" aria-pressed={stats === v} onClick={() => setStats(v)} style={{ border: "none", borderRadius: 999, padding: isMobile ? "8px 18px" : "6px 16px", background: stats === v ? GOLD : "transparent", color: stats === v ? "#111" : SUB, fontWeight: 900, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>{label}</button>)}
              </div>
              {showStats && <span style={{ fontSize: 11.5, fontWeight: 700, color: SUB }}>{s.base.season} season. Tap a stat to sort.</span>}
            </div>
          )}
        </>)}
      </div>
      {view === "staff" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "#111d33", borderBottom: `1px solid ${LINE}` }}>
          <div style={{ flex: 1, fontSize: 12.5, fontWeight: 700, color: "#c9d4e5", lineHeight: 1.35 }}>Your coaches&apos; list, biggest needs first. Take all of it, some of it or none of it.</div>
          {unstarred > 0 && <button type="button" onClick={addAll} style={{ border: "none", borderRadius: 999, padding: "9px 14px", background: GOLD, color: "#111", fontWeight: 900, fontSize: 12, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>★ Add all</button>}
        </div>
      )}
      {view === "mine" && s.teams[team].real?.length > 0 && (
        <div style={{ padding: "10px 14px", borderBottom: `1px solid ${LINE}`, background: "#111d33" }}>
          <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 4 }}>Already signed for real <span style={{ color: SUB }}>{s.teams[team].real.length}</span></div>
          {s.teams[team].real.map((id) => s.base.players[id]).sort((a, z) => z.stars - a.stars).map((p) => (
            <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 32, fontSize: 14, fontWeight: 800 }}>
              <Logo b={brand[p.team]} size={20} /><span style={{ flex: 1, minWidth: 0 }}>{p.name}</span><span style={{ color: SUB, fontSize: 12 }}>{p.sub || p.pos}</span><TransferStars stars={p.stars} size="sm" />
            </div>
          ))}
        </div>
      )}
      {view === "wire" ? <Wire s={s} brand={brand} team={team} max={60} /> : view === "depth" ? <Depth s={s} team={team} brand={brand} signees={signees} isMobile={isMobile} />
        : found.length === 0 ? <div style={{ padding: 28, textAlign: "center", color: SUB, fontWeight: 700, fontSize: 14 }}>{view === "board" ? "Your board is empty. Star players in Coaches' Picks or Available." : view === "mine" ? "Nobody's signed yet." : "Nobody here."}</div>
          : ids.slice(0, limit).map((id) => <Row key={id} s={s} id={id} team={team} brand={brand} isMobile={isMobile} act={rowAct} why={view === "staff" ? why.get(id) : null} stats={showStats ? <StatStrip cols={cols} stats={s.base.players[id].stats} sort={sort} onSort={setSort} /> : null} />)}
      {list && signed.length > 0 && view !== "mine" && <div style={{ padding: "10px 14px", background: "#16213a", borderBottom: `1px solid ${LINE}`, fontWeight: 900, fontSize: 13 }}>Signed <span style={{ color: SUB }}>{signed.length}</span></div>}
      {list && signed.map((id) => <SignedRow key={id} p={s.players[id]} team={team} brand={brand} isMobile={isMobile} onOpen={() => rowAct.open(id)} stats={showStats ? <StatStrip cols={cols} stats={s.base.players[id].stats} sort={sort} onSort={setSort} /> : null} />)}
      {list && ids.length > limit && <button type="button" onClick={() => setLimit((n) => n + PAGE)} style={{ width: "100%", border: "none", background: "transparent", color: GOLD, padding: 14, fontWeight: 900, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>SHOW MORE ({ids.length - limit})</button>}
    </div>
  );
}

// Where he stands, in words: [text, color].
function standText(r, s, team, brand) {
  const p = r.player;
  const to = (slug) => brand[slug]?.School || slug;
  if (r.key === "signed") return p.signed.slug === team ? [`Signed for ${money(p.signed.nil)}`, GREEN] : [`Signed with ${to(p.signed.slug)}`, SUB];
  if (r.key === "unsigned") return ["Unsigned", SUB];
  if (s.phase === "board") return r.leading ? ["Your opening offer is in", GREEN] : ["No offers yet", SUB];
  if (r.key === "none") return ["No offers yet", SUB];
  if (s.phase === "half") return ["Decides next", INK];
  if (r.key === "bigger") return ["Waiting for bigger", INK];
  if (r.key === "close") return ["Too close to call", GOLD];
  return [`Signs in ${Math.ceil(r.signIn / 1000)}s`, r.leading ? GREEN : RED];
}
const headText = (r, p) => [r.head.parts.want ? "Likes your school" : null, ROLE_TEXT[r.head.role], r.head.miles != null && r.head.miles <= 300 ? `${r.head.miles} mi from home` : null, r.visits ? `${r.visits} visit${r.visits > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ") || p.pos;

const INTEREST_COLOR = ["#9aa9c0", "#9fc3ff", GREEN, GOLD];
const KIND_WHY = { like: "He likes you", star: "A star", hole: "You need a starter", upgrade: "An upgrade", talent: "A step up", depth: "Depth", body: "Depth" };

// One player, everything you can do with him. Fixed heights: the bidding
// never moves a button out from under a tap.
function Row({ s, id, team, brand, isMobile, act, why, stats }) {
  const r = rowOf(s, id, team);
  const p = r.player;
  const on = s.board.includes(id);
  const open = p.status === "open";
  const [stand, standColor] = standText(r, s, team, brand);
  const accent = open && r.leading ? GREEN : open && r.mine != null ? RED : "transparent";
  const who = (
    <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 10, minWidth: 0 }}>
      <button type="button" onClick={() => act.star(id)} aria-pressed={on} aria-label={`${on ? "Take" : "Put"} ${p.name} ${on ? "off" : "on"} your board`} style={{ border: "none", background: "none", color: on ? GOLD : "#51607a", fontSize: 24, lineHeight: 1, width: 32, height: 40, padding: 0, cursor: "pointer", flexShrink: 0 }}>{on ? "★" : "☆"}</button>
      {!isMobile && <PlayerFace id={id} size={42} logo={brand[p.from]?.LogoDark || brand[p.from]?.Logo1} badge />}
      <div style={{ minWidth: 0 }}>
        <button type="button" onClick={() => act.open(id)} style={{ display: "block", maxWidth: "100%", border: "none", background: "none", padding: 0, color: "#fff", fontWeight: 900, fontSize: isMobile ? 15 : 16, cursor: "pointer", fontFamily: "inherit", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</button>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3, fontSize: 11.5, fontWeight: 800, color: SUB, whiteSpace: "nowrap", overflow: "hidden" }}>
          <TransferStars stars={p.stars} size="sm" /><span style={{ color: INK }}>{p.sub || p.pos}</span>{isMobile && <Logo b={brand[p.from]} size={16} />}{(why || !isMobile) && <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{why ? KIND_WHY[why.kind] : brand[p.from]?.School}</span>}
        </div>
      </div>
    </div>
  );
  const edge = (
    <div style={{ minWidth: 0, ...(isMobile ? { display: "flex", alignItems: "baseline", gap: 8 } : {}) }} title="How interested he is in you: playing time, distance from home, winning and your visits.">
      <div style={{ fontWeight: 900, fontSize: isMobile ? 13 : 15, color: INTEREST_COLOR[r.interest], whiteSpace: "nowrap" }}>{INTEREST[r.interest]}</div>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#c9d4e5", lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{headText(r, p)}</div>
    </div>
  );
  // A graphic, not a sentence (user, 2027-01-02): the leader's logo and his
  // number, green when it's you, red when you've been passed.
  const leadText = !r.leader ? "No offers yet" : r.leading ? `You lead at ${money(p.held)}` : `${brand[r.leader]?.School || r.leader} leads at ${money(p.held)}`;
  const race = (
    <div title={leadText} style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0, justifyContent: isMobile ? "flex-end" : "flex-start" }}>
      {r.leader && <Logo b={brand[r.leader]} size={36} />}
      <div style={{ minWidth: 0 }}>
        {r.leader && <div style={{ fontWeight: 900, fontSize: 20, lineHeight: 1.1, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: open && r.leading ? GREEN : open && r.mine != null ? RED : INK }}>{money(p.held)}</div>}
        <div style={{ fontSize: 11.5, fontWeight: 800, color: standColor, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontVariantNumeric: "tabular-nums" }}>{stand}</div>
      </div>
    </div>
  );
  return (
    <div data-row={id} style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr) minmax(0, 150px)" : "minmax(0, 1.15fr) minmax(0, 0.8fr) minmax(0, 0.8fr) 400px", alignItems: "center", gap: isMobile ? "6px 8px" : 12, padding: isMobile ? "8px 10px" : "8px 14px", borderBottom: "1px solid #1a2438", borderLeft: `4px solid ${accent}`, opacity: open || p.signed?.slug === team ? 1 : 0.5 }}>
      {who}
      {isMobile ? race : edge}
      {!isMobile && race}
      <div style={{ gridColumn: isMobile ? "1 / -1" : "auto" }}>{stats || (open ? <Buttons r={r} id={id} act={act} /> : <div style={{ height: 42 }} />)}</div>
      {isMobile && open && <div style={{ gridColumn: "1 / -1", marginTop: -2 }}>{edge}</div>}
    </div>
  );
}

// (The Portal Period has one K/P position; here they're two.)
const colsOf = (pos) => (pos === "K" || pos === "P" ? STAT_COLS["K/P"].filter(([k]) => k.startsWith("punt") === (pos === "P")) : STAT_COLS[pos] || null);
// Last season's numbers in the bid buttons' place; tap one to sort by it.
function StatStrip({ cols, stats, sort, onSort }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))`, gap: 2, height: 42 }}>
      {cols.map(([k, label, fmt]) => {
        const v = stats?.[k];
        return (
          <button key={k} type="button" aria-pressed={sort === k} onClick={() => onSort(sort === k ? null : k)} style={{ minWidth: 0, border: "none", borderRadius: 6, padding: 0, background: sort === k ? "#1f3350" : "transparent", color: v == null ? SUB : "#fff", fontFamily: "inherit", cursor: "pointer", lineHeight: 1.2, whiteSpace: "nowrap" }}>
            <span style={{ display: "block", fontSize: 10, fontWeight: 800, color: sort === k ? GOLD : SUB }}>{label}</span>
            <span style={{ fontSize: 13.5, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{v == null ? "–" : fmt ? fmt(v) : v}</span>
          </button>
        );
      })}
    </div>
  );
}

// A school's logo on its own color: the only color in a signed or ranked
// row (user, 2027-01-02: bands across the whole row looked weird).
function TeamTile({ b, width = 64, logo = 36 }) {
  return <span style={{ alignSelf: "stretch", width, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", background: b?.Color1 || BLUE, borderLeft: `3px solid ${b?.Color2 || GOLD}` }}><Logo b={b} size={logo} /></span>;
}

const teamFill = (b, deg = 100) => { const c = b?.Color1 || BLUE; return `linear-gradient(${deg}deg, color-mix(in srgb, ${c} 80%, #000), color-mix(in srgb, ${c} 35%, #0e1626))`; };
function SignedRow({ p, team, brand, isMobile, onOpen, stats = null }) {
  const to = brand[p.signed.slug] || {};
  const mine = p.signed.slug === team;
  return (
    <div data-signed={p.id} style={{ borderBottom: `1px solid ${LINE}` }}>
      <button type="button" onClick={onOpen} style={{ width: "100%", border: "none", background: "none", color: "#fff", fontFamily: "inherit", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: isMobile ? 8 : 12, minHeight: 58, padding: isMobile ? "0 0 0 10px" : "0 0 0 14px" }}>
        <PlayerFace id={p.id} size={40} logo={brand[p.from]?.LogoDark || brand[p.from]?.Logo1} badge />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontWeight: 900, fontSize: isMobile ? 15 : 16, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2, fontSize: 12, fontWeight: 800 }}><TransferStars stars={p.stars} size="sm" />{p.sub || p.pos}</span>
        </span>
        <span style={{ textAlign: "right" }}>
          <span style={{ display: "block", fontWeight: 900, fontSize: 17, fontVariantNumeric: "tabular-nums" }}>{money(p.signed.nil)}</span>
          <span style={{ fontSize: 11.5, fontWeight: 800, color: mine ? GREEN : SUB }}>{mine ? "Yours" : to.School || p.signed.slug}</span>
        </span>
        <TeamTile b={to} />
      </button>
      {stats && <div style={{ padding: "4px 10px 6px" }}>{stats}</div>}
    </div>
  );
}

const AUTO_TEXT = { min: "Under his minimum", low: "Not enough to lead", budget: "Over budget", full: "Class full", own: "Your player", closed: "Closed" };
// Low / Med / High at the NIL you'd really pay, an auto-bid, and a visit.
// Setting an auto-bid takes over the same strip, so the row never grows.
function Buttons({ r, id, act }) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState("");
  const cell = { height: 42, minWidth: 0, border: "none", borderRadius: 8, color: "#fff", fontFamily: "inherit", fontWeight: 900, lineHeight: 1.1, padding: "0 2px" };
  if (edit) {
    const max = Math.round(Number(text) || 0) * 1000;
    const block = act.block(id, max);
    const close = () => setEdit(false);
    return (
      <form onSubmit={(e) => { e.preventDefault(); if (!block) { act.auto(id, max); close(); } }} style={{ display: "flex", alignItems: "center", gap: 6, height: 42 }}>
        <label style={{ flex: 1, minWidth: 0, height: 42, boxSizing: "border-box", display: "flex", alignItems: "center", gap: 4, background: "#1a2438", borderRadius: 8, padding: "0 10px", fontWeight: 900, fontSize: 13, whiteSpace: "nowrap" }}>
          Max $<input autoFocus inputMode="numeric" value={text} onChange={(e) => setText(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }} aria-label="The most you'd pay, in thousands" style={{ width: "100%", minWidth: 30, border: "none", outline: "none", background: "transparent", color: "#fff", fontWeight: 900, fontSize: 16, fontFamily: "inherit" }} />K
        </label>
        <button type="submit" disabled={!!block} style={{ ...cell, width: 104, flexShrink: 0, fontSize: 11.5, background: block ? "#1a2438" : GREEN, color: block ? SUB : "#06210c", cursor: block ? "default" : "pointer" }}>{block ? AUTO_TEXT[block] : "Set auto-bid"}</button>
        {r.auto != null && <button type="button" onClick={() => { act.unauto(id); close(); }} style={{ ...cell, width: 54, flexShrink: 0, fontSize: 11.5, background: "#5a1f26", cursor: "pointer" }}>Turn off</button>}
        <button type="button" onClick={close} aria-label="Cancel" style={{ ...cell, width: 36, flexShrink: 0, background: "transparent", color: SUB, fontSize: 16, cursor: "pointer" }}>✕</button>
      </form>
    );
  }
  const openEdit = () => { setText(String(Math.round((r.auto ?? Math.max((r.maxed || 0) * 1.15, r.prices.high.nil, r.player.ask * 1.4)) / 1000))); setEdit(true); };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 5 }}>
      {KINDS.map((k) => {
        const { nil, block } = r.prices[k];
        return (
          <button key={k} type="button" disabled={!!block} onClick={() => act.bid(id, k)} title={block ? BLOCK_TEXT[block] : r.leading ? `Raise your offer to ${money(nil)}` : `Offer ${money(nil)} and take the lead`}
            style={{ ...cell, background: KIND_LOOK[k][1], opacity: block ? 0.35 : 1, cursor: block ? "default" : "pointer", boxShadow: k === "low" ? "inset 0 0 0 1px #34435f" : "none" }}>
            <span style={{ display: "block", fontSize: 9.5, letterSpacing: "0.08em", opacity: 0.9 }}>{KIND_LOOK[k][0]}</span>
            <span style={{ fontSize: 13, fontVariantNumeric: "tabular-nums" }}>{money(nil)}</span>
          </button>
        );
      })}
      <button type="button" onClick={openEdit} title={r.maxed ? `Your auto-bid stopped at ${money(r.maxed)}. Tap to go higher.` : r.auto != null ? `Auto-bidding up to ${money(r.auto)}. Tap to change it.` : "Auto-bid: set the most you'd pay and your staff keeps you in front"}
        style={{ ...cell, background: r.auto != null ? "#7fb4ee" : "transparent", color: r.auto != null ? "#06182e" : r.maxed ? RED : "#7fb4ee", boxShadow: `inset 0 0 0 2px ${r.maxed ? RED : "#7fb4ee"}`, cursor: "pointer" }}>
        <span style={{ display: "block", fontSize: r.auto != null || r.maxed ? 9.5 : 12 }}>{r.maxed ? "MAXED" : "AUTO"}</span>{(r.auto != null || r.maxed) && <span style={{ fontSize: 13 }}>{money(r.auto ?? r.maxed)}</span>}
      </button>
      <button type="button" disabled={!!r.visitBlock} onClick={() => act.visit(id)} title={r.visitBlock ? VISIT_TEXT[r.visitBlock] : "Use a visit: raises his interest, at no cost"}
        style={{ ...cell, background: "transparent", color: GOLD, boxShadow: `inset 0 0 0 2px ${GOLD}`, opacity: r.visitBlock ? 0.35 : 1, cursor: r.visitBlock ? "default" : "pointer" }}>
        <span style={{ display: "block", fontSize: 12 }}>VISIT</span>
        <span style={{ display: "inline-flex", gap: 3, marginTop: 2 }}>{Array.from({ length: VISIT_MAX }, (_, i) => <span key={i} style={{ width: 7, height: 7, borderRadius: "50%", boxSizing: "border-box", border: `1.5px solid ${GOLD}`, background: i < r.visits ? GOLD : "transparent" }} />)}</span>
      </button>
    </div>
  );
}

// Every signing, newest first.
function Wire({ s, brand, team, max }) {
  const rows = s.log.slice(-max).reverse();
  if (!rows.length) return <div style={{ padding: 18, color: SUB, fontSize: 13, fontWeight: 700 }}>Signings show here once the clock starts.</div>;
  return rows.map((l) => {
    const p = s.players[l.id];
    return (
      <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderBottom: "1px solid #1a2438", background: l.slug === team ? "rgba(63,185,80,0.14)" : "transparent" }}>
        <Logo b={brand[l.slug]} size={24} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 900, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
          <div style={{ fontSize: 11, fontWeight: 700, color: SUB }}>{p.stars}★ {p.sub || p.pos} · {money(l.nil)}</div>
        </div>
      </div>
    );
  });
}

// Your roster by position: who's back (best first) and who you've signed,
// the 2027 high school signees, then who's been lost to the portal and where
// they've landed. (Signees are shown, not counted in anyone's playing time.)
function Depth({ s, team, brand, signees, isMobile }) {
  const mine = new Set([...s.teams[team].signed, ...(s.teams[team].real || [])]);
  const lost = useMemo(() => Object.values(s.base.players).filter((p) => p.team === team && (p.live || s.players[p.id])), [s.base, team]); // eslint-disable-line react-hooks/exhaustive-deps
  const row = (key, name, sub, stars, style, right = null) => (
    <div key={key} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 10px", fontSize: 12.5, ...style }}>
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
      {right}<span style={{ color: SUB }}>{sub}</span><span style={{ minWidth: 22, textAlign: "right" }}>{stars ? `${stars}★` : ""}</span>
    </div>
  );
  const head = (text, color) => <div style={{ padding: "6px 10px 2px", borderTop: `1px solid ${LINE}`, fontSize: 10.5, fontWeight: 900, letterSpacing: "0.06em", color }}>{text}</div>;
  return (
    <div style={{ columnCount: isMobile ? 1 : 3, columnGap: 10, padding: 10 }}>
      {POS.map((pos) => {
        const room = [...(s.teams[team].rooms[pos] || [])].sort((a, z) => z.talent - a.talent);
        const n = s.base.cfg.starters[pos] || 1;
        const hs = signees.filter((x) => x.pos === pos);
        const gone = lost.filter((p) => p.pos === pos).sort((a, z) => z.stars - a.stars);
        return (
          <div key={pos} style={{ breakInside: "avoid", marginBottom: 10, border: `1px solid ${LINE}`, borderRadius: 10, overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 10px", background: "#16213a", fontWeight: 900, fontSize: 12 }}><span>{pos}</span><span style={{ color: SUB }}>{room.length + hs.length}</span></div>
            {room.length === 0 && <div style={{ padding: "8px 10px", color: RED, fontWeight: 800, fontSize: 12 }}>Nobody back</div>}
            {room.map((x, i) => row(x.id, s.base.players[x.id].name, x.sub, s.base.players[x.id].stars, { fontWeight: i < n ? 900 : 600, color: mine.has(x.id) ? GREEN : i < n ? "#fff" : "#aab7cc", borderTop: i === n ? `1px dashed ${LINE}` : "none" }))}
            {hs.length > 0 && head("2027 SIGNEES", "#9fc3ff")}
            {hs.map((x) => row(x.id, x.n, x.sub, x.rs, { color: "#c5dbf8", fontWeight: 700 }))}
            {gone.length > 0 && head("LOST TO THE PORTAL", RED)}
            {gone.map((p) => {
              const to = s.players[p.id]?.signed?.slug || p.realTo;
              return row(p.id, p.name, p.sub, p.stars, { color: "#c99ba0", fontWeight: 700 }, to && brand[to] ? <><span style={{ color: SUB }}>→</span><Logo b={brand[to]} size={17} /></> : null);
            })}
          </div>
        );
      })}
    </div>
  );
}

// Last season's numbers on his card (user, 2027-01-02).
function LastSeason({ pos, stats, season, title, tile, isMobile }) {
  const cols = (colsOf(pos) || []).filter(([k]) => stats?.[k] != null);
  return (
    <>
      {title(`${season} STATS`)}
      {cols.length ? (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? Math.min(4, cols.length) : cols.length}, minmax(0, 1fr))`, gap: 6 }}>
          {cols.map(([k, label, fmt]) => (
            <div key={k} style={{ background: tile, borderRadius: 8, padding: "7px 2px", textAlign: "center" }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: SUB }}>{label}</div>
              <div style={{ fontWeight: 900, fontSize: 15, fontVariantNumeric: "tabular-nums" }}>{fmt ? fmt(stats[k]) : stats[k]}</div>
            </div>
          ))}
        </div>
      ) : <div style={{ color: SUB, fontSize: 13, fontWeight: 700 }}>{pos === "OL" ? "Linemen don't have stats." : "No stats last season."}</div>}
    </>
  );
}

// ── His card: who he is and how his recruitment is going ──
function PlayerPop({ s, id, team, brand, isMobile, act, onClose }) {
  const r = rowOf(s, id, team);
  const p = r.player;
  const bio = s.base.players[id];
  const races = racesOf(s, id);
  const [stand, standColor] = standText(r, s, team, brand);
  const top = Math.max(1, ...races.map((x) => x.total || 0));
  useEffect(() => { const k = (e) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const h = bio.ht ? `${Math.floor(bio.ht / 12)}'${bio.ht % 12}"` : null;
  const facts = [["Height", h], ["Weight", bio.wt ? `${bio.wt} lbs` : null], ["Home", bio.state], ["Seasons left", bio.elig], ["Recruit", bio.rStars ? `${bio.rStars}★` : null], ["Asking", money(p.ask)]].filter(([, v]) => v != null && v !== "");
  const parts = [["Playing time", r.head.parts.play, ROLE_TEXT[r.head.role]], ["Home", r.head.parts.home, r.head.miles != null ? `${r.head.miles.toLocaleString("en-US")} miles away` : "Hometown unknown"], ["Winning", r.head.parts.win, "How your program's been doing"], ...(r.head.parts.want ? [["Early interest", r.head.parts.want, "Your school is one of his favorites"]] : []), ["Visits", r.head.parts.visit, `${r.visits} of ${VISIT_MAX} used on him`]];
  // Signed: the whole card is his new school's.
  const to = p.signed ? brand[p.signed.slug] || {} : null;
  const tint = (n) => (to ? `color-mix(in srgb, ${to.Color1 || BLUE} ${n}%, #0b1220)` : null);
  const title = (t) => <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.14em", color: GOLD, margin: "16px 0 6px" }}>{t}</div>;
  return (
    <PopLayer>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 20000, background: "rgba(3,7,14,0.7)", display: "flex", alignItems: isMobile ? "flex-end" : "center", justifyContent: "center", padding: isMobile ? 0 : 20, fontFamily: "Arial, sans-serif" }}>
        <div role="dialog" aria-modal="true" aria-label={p.name} onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 600, maxHeight: popMaxHeight(), overflowY: "auto", overscrollBehavior: "contain", background: tint(24) || "#0e1626", color: INK, border: `1px solid ${to?.Color2 || LINE}`, borderRadius: isMobile ? "16px 16px 0 0" : 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, padding: 16, background: to ? teamFill(to) : brand[p.from]?.Color1 || BLUE, borderBottom: to ? `4px solid ${to.Color2 || GOLD}` : "none" }}>
            <PlayerFace id={id} size={66} logo={brand[p.from]?.LogoDark || brand[p.from]?.Logo1} badge />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: isMobile ? 21 : 26, fontWeight: 900, lineHeight: 1.05, color: "#fff", textShadow: "0 1px 4px rgba(0,0,0,0.5)" }}>{p.name}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, fontWeight: 800, fontSize: 13, color: "#fff", textShadow: "0 1px 4px rgba(0,0,0,0.5)" }}><TransferStars stars={p.stars} size="sm" />{p.sub || p.pos} · {to ? `from ${brand[p.from]?.School || ""}` : brand[p.from]?.School}</div>
            </div>
            {to && <Logo b={to} size={isMobile ? 54 : 72} />}
            <button type="button" onClick={onClose} aria-label="Close" style={{ border: "none", background: "rgba(0,0,0,0.35)", color: "#fff", width: 38, height: 38, borderRadius: "50%", fontSize: 18, cursor: "pointer", flexShrink: 0 }}>✕</button>
          </div>
          <div style={{ padding: "12px 16px 18px" }}>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 3 : 6}, 1fr)`, gap: 6 }}>{facts.map(([k, v]) => <div key={k} style={{ background: tint(42) || "#141f35", borderRadius: 8, padding: "7px 4px", textAlign: "center" }}><div style={{ fontSize: 10, fontWeight: 800, color: SUB }}>{k}</div><div style={{ fontWeight: 900, fontSize: 14 }}>{v}</div></div>)}</div>
            <LastSeason pos={p.pos} stats={bio.stats} season={s.base.season} title={title} tile={tint(42) || "#141f35"} isMobile={isMobile} />
            {title("HIS RECRUITMENT")}
            <div style={{ fontWeight: 900, fontSize: to ? 18 : 15, color: to ? "#fff" : standColor, marginBottom: 6 }}>{stand}</div>
            {races.length === 0 && <div style={{ color: SUB, fontSize: 13, fontWeight: 700 }}>No school has made an offer yet.</div>}
            {races.map((x) => (
              <div key={x.slug} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0" }}>
                <Logo b={brand[x.slug]} size={28} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, fontWeight: 900, color: x.slug === team ? GREEN : INK }}><span>{x.slug === team ? "You" : brand[x.slug]?.School || x.slug}</span><span>{x.nil == null ? "Visited, no offer" : `${money(x.nil)} · ${INTEREST[interestOf(x.head, p.ask)]}`}</span></div>
                  <div style={{ display: "flex", height: 8, borderRadius: 5, background: "#1a2438", overflow: "hidden", marginTop: 3 }}>{x.nil != null && <><span style={{ width: `${(100 * x.nil) / top}%`, background: BLUE }} /><span style={{ width: `${(100 * x.head.total) / top}%`, background: "#9fe3b4" }} /></>}</div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: SUB, marginTop: 2 }}>{[ROLE_TEXT[x.head.role], x.head.miles != null ? `${x.head.miles.toLocaleString("en-US")} mi from home` : null, p.visits[x.slug] ? `${p.visits[x.slug]} visit${p.visits[x.slug] > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ")}</div>
                </div>
              </div>
            ))}
            {races.some((x) => x.nil != null) && <div style={{ fontSize: 11, fontWeight: 700, color: SUB, marginTop: 4 }}><b style={{ color: "#6aa9e8" }}>NIL offer</b> + <b style={{ color: "#9fe3b4" }}>interest</b>. Interest counts on top of the money, so the biggest offer doesn&apos;t always lead.</div>}
            {title("HIS INTEREST IN YOU")}
            <div style={{ fontWeight: 900, fontSize: 15, color: INTEREST_COLOR[r.interest], marginBottom: 4 }}>{INTEREST[r.interest]}</div>
            {parts.map(([k, v, note]) => <div key={k} style={{ display: "flex", gap: 10, padding: "5px 0", borderBottom: `1px solid ${LINE}`, fontSize: 13 }}><span style={{ width: 92, fontWeight: 900 }}>{k}</span><span style={{ flex: 1, color: SUB, fontWeight: 700 }}>{note}</span><span style={{ fontWeight: 900, color: v / p.ask >= 0.07 ? GREEN : v / p.ask >= 0.02 ? "#9fc3ff" : SUB }}>{v / p.ask >= 0.07 ? "Big plus" : v / p.ask >= 0.02 ? "Plus" : "No boost"}</span></div>)}
            {p.status === "open" && <div style={{ marginTop: 16 }}><Buttons r={r} id={id} act={act} /></div>}
          </div>
        </div>
      </div>
    </PopLayer>
  );
}

// ── The result ──
// The run's own story, from what happened: [label, player, line].
function storyOf(s, team, brand, signings, missed) {
  const school = (slug) => brand[slug]?.School || slug;
  const out = [];
  const used = new Set(signings.slice(0, 1).map((p) => p.id));
  const add = (label, p, text) => { if (p) { used.add(p.id); out.push([label, p, text]); } };
  const gap = (p) => p.top - p.second;
  const close = signings.filter((p) => p.second > 0 && !used.has(p.id)).sort((a, z) => gap(a) - gap(z))[0];
  const rival = close && racesOf(s, close.id).find((x) => x.slug !== team && x.nil != null);
  if (rival) add("Closest win", close, `You held off ${school(rival.slug)} at ${money(close.signed.nil)}`);
  const steal = signings.filter((p) => !used.has(p.id) && p.stars >= 3 && p.signed.nil < p.ask).sort((a, z) => a.signed.nil / a.ask - z.signed.nil / z.ask)[0];
  if (steal) add("Best value", steal, `${money(steal.signed.nil)}, asking ${money(steal.ask)}`);
  const hurt = missed.filter((p) => p.signed && p.offers[team] != null).sort(bestFirst)[0];
  if (hurt) add("The one that hurt", hurt, `${school(hurt.signed.slug)} got him for ${money(hurt.signed.nil)}`);
  return out;
}

const FINAL_TABS = [["class", "Your Class"], ["depth", "Depth Chart"], ["missed", "Got Away"], ["country", "Top Classes"], ["deals", "Biggest Deals"]];
function FinalView({ s, team, run, brand, signees, isMobile, onRerun, onSettings }) {
  const classes = useMemo(() => finalClasses(s), [s]);
  const [view, setView] = useState("class");
  const [card, setCard] = useState(null);
  const me = classes.find((c) => c.slug === team);
  const b = brand[team] || {};
  const c1 = b.Color1 || BLUE;
  const c2 = b.Color2 || GOLD;
  const t = s.teams[team];
  const signings = t.signed.map((id) => s.players[id]).sort((a, z) => z.stars - a.stars || z.signed.nil - a.signed.nil);
  const rec = {
    season: (s.base.season || new Date().getFullYear()) + 1, team, school: b.School || t.school, frequency: "frenzy", live: !run.scratch, grade: me.grade, rank: me.n ? me.rank : null, of: me.of, eff: null, spent: Math.round(t.spent), verdict: null, pct: 0,
    signings: signings.map((p) => ({ id: String(p.id), name: p.name, pos: p.sub || p.pos, stars: p.stars, from: p.from, fromSchool: brand[p.from]?.School || p.from, nil: Math.round(p.signed.nil), w: p.signed.period === "p1" ? 1 : 2 })),
  };
  // (Not from localhost: test runs stay out of the real totals.)
  useEffect(() => { if (isLocal()) return; if (!PORTAL_PUBLIC) { countPortalSim("finished", team); return; } recordPortalResult(`${team}-${run.seed}`, rec).catch((e) => console.error("Portal result record error:", e)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const missed = s.board.map((id) => s.players[id]).filter((p) => p.signed?.slug !== team).sort(bestFirst);
  const deals = Object.values(s.players).filter((p) => p.signed).sort((a, z) => z.signed.nil - a.signed.nil).slice(0, 15);
  const best = signings[0];
  const story = storyOf(s, team, brand, signings, missed);
  const pill = { border: "none", borderRadius: 999, padding: "11px 18px", fontWeight: 900, fontSize: 13, cursor: "pointer", fontFamily: "inherit" };
  const empty = (text) => <div style={{ padding: 28, textAlign: "center", color: SUB, fontWeight: 700, fontSize: 14 }}>{text}</div>;
  const signedRow = (p) => <SignedRow key={p.id} p={p} team={team} brand={brand} isMobile={isMobile} onOpen={() => setCard(p.id)} />;
  const shadow = "0 2px 8px rgba(0,0,0,0.55)";
  return (
    <div className="wd-sim-pop">
      {/* The reveal: the school, the grade and the best player it got. */}
      <div style={{ ...PANEL, position: "relative", marginBottom: 10, border: "none", borderBottom: `6px solid ${c2}`, background: `linear-gradient(115deg, color-mix(in srgb, ${c1} 90%, #000), color-mix(in srgb, ${c1} 45%, #05080f))` }}>
        <div aria-hidden="true" style={{ position: "absolute", right: isMobile ? -90 : 190, top: -120, width: isMobile ? 90 : 150, height: 700, background: c2, opacity: 0.2, transform: "rotate(18deg)" }} />
        <div aria-hidden="true" style={{ position: "absolute", left: -50, top: -40, opacity: 0.1 }}><Logo b={b} size={isMobile ? 260 : 400} /></div>
        <div style={{ position: "relative", display: "flex", alignItems: "stretch" }}>
          <div style={{ flex: 1, minWidth: 0, padding: isMobile ? "18px 14px" : "28px 30px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 12 : 20 }}>
              <Logo b={b} size={isMobile ? 60 : 96} />
              <div style={{ flex: 1, minWidth: 0, fontSize: isMobile ? 26 : 46, fontWeight: 900, lineHeight: 1, textShadow: shadow }}>{rec.school}</div>
              <div style={{ textAlign: "center", background: "rgba(0,0,0,0.5)", borderRadius: 14, padding: isMobile ? "8px 12px" : "12px 22px" }} title="Graded against schools with a budget like yours">
                <div style={{ fontSize: isMobile ? 42 : 72, fontWeight: 900, lineHeight: 1, color: gradeColor(me.grade || "") }}>{me.grade || "—"}</div>
                <div style={{ fontSize: 11, fontWeight: 900, marginTop: 3 }}>Class grade</div>
              </div>
            </div>
            <div style={{ fontSize: isMobile ? 15 : 20, fontWeight: 900, margin: "16px 0", textShadow: shadow }}>{me.n ? `No. ${me.rank} class in the country. ${me.n} signed for ${money(t.spent)}.` : "You didn't sign anyone this time."}</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={onRerun} style={{ ...pill, background: GOLD, color: "#111" }}>Run It Again</button>
              <button type="button" onClick={onSettings} style={{ ...pill, background: "rgba(0,0,0,0.45)", color: "#fff" }}>New Team</button>
              <SaveClassButton makeRec={() => rec} visibility={PORTAL_PUBLIC ? "public" : "private"} />
            </div>
          </div>
          {best && !isMobile && (
            <button type="button" onClick={() => setCard(best.id)} style={{ width: 330, flexShrink: 0, border: "none", padding: 0, background: "none", color: "#fff", fontFamily: "inherit", cursor: "pointer", position: "relative", display: "flex", alignItems: "flex-end", justifyContent: "center", overflow: "hidden" }}>
              <HeadShot id={best.id} logo={brand[best.from]?.LogoDark || brand[best.from]?.Logo1} width={330} height={240} />
              <span style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "34px 12px 12px", background: "linear-gradient(transparent, rgba(0,0,0,0.85))", textAlign: "center" }}>
                <span style={{ display: "block", fontSize: 21, fontWeight: 900 }}>{best.name}</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 900, marginTop: 3 }}><TransferStars stars={best.stars} size="sm" />{best.sub || best.pos}, {money(best.signed.nil)}</span>
              </span>
            </button>
          )}
        </div>
      </div>

      <div style={{ ...PANEL, border: `1px solid color-mix(in srgb, ${c1} 60%, ${LINE})` }}>
        <div role="tablist" className="wd-ps-tabs" style={{ display: "flex", gap: 4, overflowX: "auto", padding: 6, background: `color-mix(in srgb, ${c1} 35%, #0b1322)` }}>
          {FINAL_TABS.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} style={{ border: "none", borderRadius: 8, padding: isMobile ? "9px 11px" : "9px 16px", background: view === k ? "#fff" : "transparent", color: view === k ? "#111" : "#fff", fontWeight: 900, fontSize: 13, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>{label}</button>)}
        </div>
        {view === "class" && (
          <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: "flex-start" }}>
            <div style={{ flex: 1, minWidth: 0, width: "100%" }}>
              {story.map(([label, p, text]) => (
                <button key={label} type="button" onClick={() => setCard(p.id)} style={{ width: "100%", border: "none", borderBottom: `1px solid ${LINE}`, background: "#111c31", color: INK, fontFamily: "inherit", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: 12, padding: "10px 14px" }}>
                  <PlayerFace id={p.id} size={46} logo={brand[p.signed.slug]?.LogoDark || brand[p.signed.slug]?.Logo1} badge />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 12, fontWeight: 900, color: GOLD }}>{label}</span>
                    <span style={{ display: "block", fontSize: 16, fontWeight: 900 }}>{p.name}</span>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: "#c9d4e5" }}>{text}</span>
                  </span>
                </button>
              ))}
              {signings.length ? signings.map(signedRow) : empty("Nobody signed.")}
            </div>
            <div style={{ width: isMobile ? "100%" : 372, flexShrink: 0, boxSizing: "border-box", padding: 16, display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
              <FrenzyGraphic rec={rec} branding={brand} width={isMobile ? 310 : 340} />
              <ShareClass rec={rec} branding={brand} isMobile={isMobile} Story={FrenzyStory} />
            </div>
          </div>
        )}
        {view === "depth" && <Depth s={s} team={team} brand={brand} signees={signees} isMobile={isMobile} />}
        {view === "missed" && (missed.length ? missed.map((p) => (p.signed ? signedRow(p) : <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 14px", borderBottom: `1px solid ${LINE}` }}><PlayerFace id={p.id} size={40} logo={brand[p.from]?.LogoDark || brand[p.from]?.Logo1} badge /><span style={{ flex: 1, fontWeight: 900, fontSize: 15 }}>{p.name}</span><span style={{ fontWeight: 800, fontSize: 13, color: SUB }}>Unsigned</span></div>)) : empty("You got everyone on your board."))}
        {view === "country" && classes.slice(0, 25).map((c) => (
          <div key={c.slug} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 50, paddingRight: 14, borderBottom: `1px solid ${LINE}`, fontWeight: 900, background: c.slug === team ? "rgba(63,185,80,0.14)" : "transparent" }}>
            <span style={{ width: 40, fontSize: 18, textAlign: "right" }}>{c.rank}</span><TeamTile b={brand[c.slug]} logo={32} /><span style={{ flex: 1, minWidth: 0, fontSize: 16 }}>{c.school}</span><span style={{ fontSize: 13, whiteSpace: "nowrap" }}>{c.n} signed, {money(c.spent)}</span>
          </div>
        ))}
        {view === "deals" && deals.map(signedRow)}
      </div>
      {card && <PlayerPop s={s} id={card} team={team} brand={brand} isMobile={isMobile} act={{}} onClose={() => setCard(null)} />}
    </div>
  );
}
