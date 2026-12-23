// src/components/draftSim/UdfaFrenzy.jsx
//
// The UDFA Frenzy (Draft Sim → Rounds "7 + UDFA"; 7 alone is the default):
// the live screen after a full draft, the broadcast morphed for bidding.
// The stage stays still (user, 2026-12-12 — a rotating bidding war was too
// hectic): the 3:00 clock, the user's own board (starred / leading /
// outbid / signed) and their budget. The console lists everyone in the
// class nobody drafted, each with Bid Low / Bid Medium / Bid High and a ★
// — before the clock starts the user stars the players they're after (the
// Starred list shows only those) and can already make offers, which go out
// at 3:00. The War Room (the first list) is the team's staff board: who the
// CPU would go after for them (udfa.js warRoomTargets). The Wire (a console
// tab on phones) calls the signings only. Engine: utils/draftSim/udfa.js. onDone(summary) — the
// user's UDFA class for the results (UdfaClassCard).
import { useEffect, useMemo, useRef, useState } from "react";
import { needFor, needName, SIM_POSITIONS, SPECIALISTS } from "../../utils/draftSim/engine";
import { initUdfa, tickUdfa, userBid, finishUdfa, bidBlock, bidAmount, budgetLeft, decideIn, udfaSummary, warRoomTargets, udfaClass, biggestDeals, money, worthOf, setAutoBid, clearAutoBid, withdrawOffer, autoBlock, autoHeld, BIDS, AUTO_STEP, UDFA_BUDGET, UDFA_TICK_MS, QUIET_MS, MAX_SIGNINGS } from "../../utils/draftSim/udfa";
import { NFL_TEAM_ABBRS } from "../../utils/coachHistory";
import { textOn } from "../../utils/teamColors";
import { ProspectCardProvider, PlayerLink } from "./ProspectCard";
import { FullscreenButton, RosterTab } from "./SimBroadcast";
import { useHeadshot } from "./simHeadshots";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const RED = "#ff5c5c";
const GREEN = "#3fb950";
const PANEL = { background: "#0e1626", border: "1px solid #1f2b42", borderRadius: 16, overflow: "hidden" };
const BODY = "Arial, sans-serif";
const KINDS = ["low", "market", "high"];
const POSITIONS = [...SIM_POSITIONS, ...SPECIALISTS];
// Most players on the user's Board.
const BOARD_MAX = 25;
// Rows shown at a time (the whole undrafted class can run to hundreds).
const PAGE = 60;
const KIND_LOOK = { low: { bg: "#1a2438", fg: "#fff" }, market: { bg: BLUE, fg: "#fff" }, high: { bg: GOLD, fg: "#fff" } };

const brandOf = (data, team) => data.branding?.[team] || {};
const nameOf = (p) => `${p?.First || ""} ${p?.Last || ""}`.trim();
const clockText = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function Logo({ brand, team, size }) {
  const src = brand.LogoDark || brand.Logo1;
  return src
    ? <img src={src} alt={team} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />
    : <span style={{ width: size, height: size, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: Math.max(9, size * 0.32), color: "#fff", flexShrink: 0 }}>{team}</span>;
}

export default function UdfaFrenzy(props) {
  return (
    <ProspectCardProvider sim={props.sim} data={props.data} isMobile={props.isMobile}>
      <Frenzy {...props} />
    </ProspectCardProvider>
  );
}

// No team of their own (user, 2026-12-13: "7 + UDFA" for a whole-league
// sim): they watch — no budget, buttons, Board or War Room. onRan: the
// frenzy reached 0:00 (Admin → Sim Stats counts it).
function Frenzy({ sim, data, seed, isMobile, onDone, onRan }) {
  const userTeams = sim.userTeams;
  const watching = !userTeams.length;
  const [u, setU] = useState(() => initUdfa(sim, { teams: NFL_TEAM_ABBRS, userTeams, seed: (seed | 0) + 17 }));
  const [running, setRunning] = useState(false);
  const [team, setTeam] = useState(userTeams[0]);
  // The user's Board: the players they've starred (ids), BOARD_MAX at most.
  const [stars, setStars] = useState(() => new Set());
  // A player they're leading on (or auto-bidding for) stays on the Board
  // (user, 2026-12-13) — once the clock's running. Before it, unstarring
  // him takes the offer back (user, 2026-12-20: udfa.js withdrawOffer).
  const inOn = (id) => u.players[id]?.status === "open" && (u.players[id].leader === team || !!u.auto?.[team]?.[id]);
  const starLocked = (id) => running && inOn(id);
  const toggleStar = (id) => {
    if (stars.has(id) && starLocked(id)) return;
    if (stars.has(id) && !running && inOn(id)) setU((x) => withdrawOffer(x, team, id));
    setStars((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else if (next.size < BOARD_MAX) next.add(id);
      return next;
    });
  };
  // The console's list and the phone's tab live up here, so nothing a tab
  // switch remounts can reset them. The clock starting opens their Board
  // (once — never again after that).
  const [view, setView] = useState(watching ? "open" : "warroom");
  const [mobileTab, setMobileTab] = useState("board");
  const opened = useRef(false);
  const start = () => {
    setRunning(true);
    if (!opened.current && stars.size) setView("board");
    opened.current = true;
  };
  useEffect(() => {
    if (!running || u.done) return undefined;
    const id = setInterval(() => setU((x) => tickUdfa(x)), UDFA_TICK_MS);
    return () => clearInterval(id);
  }, [running, u.done]);
  // An offer puts him on their Board too.
  const bid = (id, kind) => {
    setU((x) => userBid(x, team, id, kind));
    setStars((prev) => (prev.has(id) || prev.size >= BOARD_MAX ? prev : new Set([...prev, id])));
  };
  // Auto-bid (desktop): max in dollars; it goes on their Board too.
  const auto = (id, max) => {
    setU((x) => setAutoBid(x, team, id, max));
    setStars((prev) => (prev.has(id) || prev.size >= BOARD_MAX ? prev : new Set([...prev, id])));
  };
  const unAuto = (id) => setU((x) => clearAutoBid(x, team, id));
  const simToEnd = () => { setRunning(true); opened.current = true; setU((x) => finishUdfa(x)); };
  const ran = useRef(false);
  useEffect(() => { if (u.done && !ran.current) { ran.current = true; onRan?.(); } }, [u.done]); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = () => onDone(udfaSummary(u));
  // Every team's signings so far, for the Roster tab.
  const classes = useMemo(() => Object.fromEntries(u.teams.map((t) => [t, udfaClass(u, t)])), [u.signed]); // eslint-disable-line react-hooks/exhaustive-deps

  const stage = <FrenzyStage u={u} stars={stars} data={data} team={team} setTeam={setTeam} userTeams={userTeams} watching={watching} running={running} isMobile={isMobile}
    onStart={start} onSimToEnd={simToEnd} onFinish={finish} />;
  const board = u.done
    ? <EndView u={u} sim={sim} data={data} team={team} watching={watching} isMobile={isMobile} classes={classes} />
    : <BidBoard u={u} sim={sim} data={data} team={team} watching={watching} isMobile={isMobile} onBid={bid} onAuto={auto} onUnAuto={unAuto} stars={stars} onStar={toggleStar} view={view} setView={setView} classes={classes} />;
  const desk = <Desk u={u} sim={sim} data={data} userTeams={userTeams} isMobile={isMobile} />;
  if (isMobile) {
    return (
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        {stage}
        <MobileConsole board={board} desk={desk} tab={mobileTab} setTab={setMobileTab} done={u.done} />
      </div>
    );
  }
  return (
    <div style={{ height: "100%", display: "grid", gridTemplateColumns: "minmax(0, 1fr) 270px", gridTemplateRows: "minmax(0, 1fr)", gap: 10 }}>
      <div style={{ minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        {stage}
        <div style={{ ...PANEL, flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>{board}</div>
      </div>
      <div style={{ ...PANEL, minHeight: 0, display: "flex", flexDirection: "column" }}>{desk}</div>
    </div>
  );
}

function MobileConsole({ board, desk, tab, setTab, done }) {
  return (
    <div style={{ ...PANEL, flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", gap: 4, padding: 6, borderBottom: "1px solid #1f2b42", background: "#0b1322" }}>
        {[["board", done ? "Signings" : "Players"], ["desk", "The Wire"]].map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} style={{ border: "none", borderRadius: 8, padding: "7px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 900, letterSpacing: "0.06em", background: tab === k ? "#1f2b42" : "transparent", color: tab === k ? "#fff" : "#8b9bb4" }}>{label.toUpperCase()}</button>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>{tab === "board" ? board : desk}</div>
    </div>
  );
}

// A row of list tabs: one line, scrolling sideways on a phone.
function ListTabs({ tabs, active, onChange, isMobile }) {
  return (
    <div className="wd-sim-scroll" style={{ display: "flex", gap: 4, overflowX: "auto", flexWrap: isMobile ? "nowrap" : "wrap", maxWidth: "100%" }}>
      {tabs.map(([k, label, count]) => (
        <button key={k} onClick={() => onChange(k)} aria-pressed={active === k} style={{ flexShrink: 0, border: "none", borderRadius: 999, padding: "6px 11px", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 900, letterSpacing: "0.06em", whiteSpace: "nowrap", background: active === k ? "#1f2b42" : "transparent", color: active === k ? "#fff" : "#8b9bb4" }}>
          {label.toUpperCase()}{count != null && <span style={{ color: "#6f7f99" }}> {count}</span>}
        </button>
      ))}
    </div>
  );
}

// ── The stage (still): the clock | the user's board | the user's money ──
function FrenzyStage({ u, stars, data, team, setTeam, userTeams, watching, running, isMobile, onStart, onSimToEnd, onFinish }) {
  if (watching) return <WatchStage u={u} running={running} isMobile={isMobile} onStart={onStart} onSimToEnd={onSimToEnd} onFinish={onFinish} />;
  const b = brandOf(data, team);
  const c1 = b.Color1 || "#0d2f5c";
  const left = u.clock - u.t;
  const late = running && !u.done && left <= 30000;
  const mySigned = u.signed[team] || [];
  const btn = { border: "none", borderRadius: 999, padding: isMobile ? "8px 14px" : "8px 16px", cursor: "pointer", fontFamily: "inherit", fontWeight: 900, fontSize: isMobile ? 12 : 13, letterSpacing: "0.08em" };
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 16, flexShrink: 0, background: `linear-gradient(115deg, #0a1324 0%, #0a1324 46%, ${c1} 120%)`, color: "#fff", border: "1px solid #1f2b42" }}>
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(115deg, rgba(255,255,255,0.035) 0 2px, transparent 2px 22px)", pointerEvents: "none" }} />
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: isMobile ? "auto minmax(0, 1fr)" : "150px minmax(0, 1fr) minmax(290px, 350px)", alignItems: "stretch" }}>
        {/* The clock. */}
        <div style={{ padding: isMobile ? "10px 12px" : "10px 16px", borderRight: "1px solid rgba(255,255,255,0.08)", display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ color: GOLD, fontSize: isMobile ? 10 : 11, fontWeight: 900, letterSpacing: isMobile ? "0.18em" : "0.12em", whiteSpace: "nowrap" }}>UDFA FRENZY</div>
          <div aria-live="off" style={{ fontSize: isMobile ? 38 : 52, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums", color: late ? RED : "#fff", transition: "color .3s" }}>{clockText(left)}</div>
          <div style={{ color: "#8b9bb4", fontSize: isMobile ? 10 : 12, fontWeight: 800, fontFamily: BODY, marginTop: 2 }}>
            {u.done ? "Signing period's over" : running ? `${u.pool.filter((id) => u.players[id].status === "open").length} still unsigned` : "Undrafted free agency"}
          </div>
        </div>
        {/* The start, the user's board, the end. */}
        {!isMobile && (
          <div style={{ padding: "10px 16px", minWidth: 0, display: "flex", alignItems: "center" }}>
            {!running
              ? <StartPanel onStart={onStart} onSimToEnd={onSimToEnd} btn={btn} />
              : u.done
                ? <EndPanel u={u} team={team} onFinish={onFinish} btn={btn} isMobile={false} />
                : <MyBoard u={u} stars={stars} team={team} isMobile={false} />}
          </div>
        )}
        {/* The user's money — the biggest thing on the stage (user, 2026-12-13). */}
        <div style={{ padding: isMobile ? "10px 12px" : "10px 16px", borderLeft: isMobile ? "none" : "1px solid rgba(255,255,255,0.08)", display: "flex", flexDirection: "column", justifyContent: "center", gap: 6, minWidth: 0 }}>
          <BudgetMeter u={u} team={team} b={b} isMobile={isMobile} />
          {userTeams.length > 1 && (
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {userTeams.map((t) => (
                <button key={t} onClick={() => setTeam(t)} aria-pressed={t === team} style={{ border: "none", borderRadius: 999, padding: "3px 8px", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 900, background: t === team ? GOLD : "rgba(0,0,0,0.35)", color: "#fff" }}>{t}</button>
              ))}
            </div>
          )}
          {!isMobile && <div style={{ position: "absolute", top: 8, right: 8 }}><FullscreenButton /></div>}
          {running && !u.done && <button onClick={onSimToEnd} style={{ alignSelf: "flex-start", border: "1px solid rgba(255,255,255,0.25)", borderRadius: 999, padding: "4px 10px", background: "rgba(0,0,0,0.25)", color: "#c9d4e5", fontFamily: "inherit", fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", cursor: "pointer" }}>SIM TO THE END ⏭</button>}
        </div>
      </div>
      {/* Phones: the user's board across the bottom. */}
      {isMobile && running && !u.done && <div style={{ position: "relative", borderTop: "1px solid rgba(255,255,255,0.08)", padding: "8px 12px" }}><MyBoard u={u} stars={stars} team={team} isMobile /></div>}
      {isMobile && !running && (
        <div style={{ position: "relative", borderTop: "1px solid rgba(255,255,255,0.08)", padding: "8px 12px", fontSize: 12, color: "#c9d4e5", fontFamily: BODY, lineHeight: 1.35 }}>
          {START_COPY}
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <button onClick={onStart} style={{ ...btn, flex: 1, background: `linear-gradient(90deg, ${GOLD}, #ffcc66)`, color: "#fff" }}>START THE CLOCK →</button>
            <button onClick={onSimToEnd} style={{ ...btn, background: "rgba(0,0,0,0.35)", color: "#c9d4e5" }}>SKIP IT</button>
          </div>
        </div>
      )}
      {isMobile && u.done && (
        <div style={{ position: "relative", borderTop: "1px solid rgba(255,255,255,0.08)", padding: "8px 12px", display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ flex: 1, fontSize: 12, color: "#c9d4e5", fontFamily: BODY, fontWeight: 700 }}>{mySigned.length ? `${mySigned.length} signed for ${money(u.spent[team])}.` : "No UDFAs signed."}</span>
          <button onClick={onFinish} style={{ ...btn, background: `linear-gradient(90deg, ${GOLD}, #ffcc66)`, color: "#fff" }}>SEE THE RESULTS →</button>
        </div>
      )}
    </div>
  );
}

// The stage with no team of their own: the clock and the league's numbers.
function WatchStage({ u, running, isMobile, onStart, onSimToEnd, onFinish }) {
  const left = u.clock - u.t;
  const late = running && !u.done && left <= 30000;
  const all = u.pool.map((id) => u.players[id]);
  const open = all.filter((pl) => pl.status === "open");
  const signed = all.filter((pl) => pl.status === "signed");
  const spent = signed.reduce((n, pl) => n + pl.top, 0);
  const top = signed.reduce((m, pl) => Math.max(m, pl.top), 0);
  const btn = { border: "none", borderRadius: 999, padding: isMobile ? "8px 14px" : "8px 16px", cursor: "pointer", fontFamily: "inherit", fontWeight: 900, fontSize: isMobile ? 12 : 13, letterSpacing: "0.08em" };
  const tiles = [
    ["ON THE BOARD", `${open.length}`, "unsigned", GOLD],
    ["LIVE OFFERS", `${open.filter((pl) => pl.leader).length}`, "players with one", BLUE],
    ["SIGNED", `${signed.length}`, money(spent), GREEN],
    ["BIGGEST DEAL", top ? money(top) : "—", "so far", "#fff"],
  ];
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 16, flexShrink: 0, background: "linear-gradient(115deg, #0a1324 0%, #0a1324 46%, #0d2f5c 120%)", color: "#fff", border: "1px solid #1f2b42" }}>
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: isMobile ? "1fr" : "170px minmax(0, 1fr)", alignItems: "stretch" }}>
        <div style={{ padding: isMobile ? "10px 12px" : "10px 16px", borderRight: isMobile ? "none" : "1px solid rgba(255,255,255,0.08)" }}>
          <div style={{ color: GOLD, fontSize: isMobile ? 10 : 12, fontWeight: 900, letterSpacing: "0.18em" }}>UDFA FRENZY · LEAGUE</div>
          <div style={{ fontSize: isMobile ? 38 : 52, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums", color: late ? RED : "#fff" }}>{clockText(left)}</div>
          <div style={{ color: "#8b9bb4", fontSize: isMobile ? 10 : 12, fontWeight: 800, fontFamily: BODY, marginTop: 2 }}>{u.done ? "Signing period's over" : "32 teams · $1M each"}</div>
        </div>
        <div style={{ padding: isMobile ? "8px 12px 12px" : "10px 16px", minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: 8 }}>
          {!running ? (
            <>
              <div style={{ fontSize: isMobile ? 13 : 15, color: "#c9d4e5", fontFamily: BODY, lineHeight: 1.4 }}>Watch all 32 teams spend {money(UDFA_BUDGET)} each on the players nobody drafted — 3:00 on the clock. A player signs once nobody tops his offer for {QUIET_MS / 1000} seconds.</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={onStart} style={{ ...btn, background: `linear-gradient(90deg, ${GOLD}, #ffcc66)`, color: "#fff" }}>START THE CLOCK →</button>
                <button onClick={onSimToEnd} style={{ ...btn, background: "rgba(0,0,0,0.35)", color: "#c9d4e5" }}>SKIP IT</button>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: isMobile ? 6 : 10 }}>
                {tiles.map(([label, value, sub, color]) => (
                  <div key={label} style={{ background: "rgba(0,0,0,0.28)", borderRadius: 10, padding: isMobile ? "6px 8px" : "10px 12px", borderTop: `3px solid ${color}` }}>
                    <div style={{ fontSize: isMobile ? 9 : 10, fontWeight: 900, letterSpacing: "0.14em", color: "#c9d4e5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</div>
                    <div style={{ fontSize: isMobile ? 18 : 30, fontWeight: 900, lineHeight: 1.05, fontVariantNumeric: "tabular-nums", color }}>{value}</div>
                    {!isMobile && <div style={{ fontSize: 11, color: "#8b9bb4", fontFamily: BODY, fontWeight: 700, whiteSpace: "nowrap" }}>{sub}</div>}
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {u.done
                  ? <button onClick={onFinish} style={{ ...btn, background: `linear-gradient(90deg, ${GOLD}, #ffcc66)`, color: "#fff" }}>SEE THE RESULTS →</button>
                  : <button onClick={onSimToEnd} style={{ ...btn, padding: "4px 10px", fontSize: 11, border: "1px solid rgba(255,255,255,0.25)", background: "rgba(0,0,0,0.25)", color: "#c9d4e5" }}>SIM TO THE END ⏭</button>}
              </div>
            </>
          )}
        </div>
      </div>
      {!isMobile && <div style={{ position: "absolute", top: 8, right: 8 }}><FullscreenButton /></div>}
    </div>
  );
}

const START_COPY = `Every team has ${money(UDFA_BUDGET)} and 3:00 to sign the players nobody drafted. Check the War Room, star (★) who you're after and make your opening offers now — they go out when the clock starts. A player signs once nobody tops his offer for ${QUIET_MS / 1000} seconds.`;

function StartPanel({ onStart, onSimToEnd, btn }) {
  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.05, textTransform: "uppercase" }}>The draft's over. The frenzy starts now.</div>
      <div style={{ color: "#c9d4e5", fontSize: 13, fontFamily: BODY, lineHeight: 1.35, margin: "5px 0 9px" }}>{START_COPY}</div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={onStart} style={{ ...btn, background: `linear-gradient(90deg, ${GOLD}, #ffcc66)`, color: "#fff" }}>START THE CLOCK →</button>
        <button onClick={onSimToEnd} style={{ ...btn, background: "rgba(0,0,0,0.35)", color: "#c9d4e5" }}>SKIP IT</button>
      </div>
    </div>
  );
}

function EndPanel({ u, team, onFinish, btn }) {
  const mine = u.signed[team] || [];
  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.05, textTransform: "uppercase" }}>That's the whistle.</div>
      <div style={{ color: "#c9d4e5", fontSize: 13, fontFamily: BODY, margin: "5px 0 9px" }}>
        {mine.length ? `${mine.length} undrafted free agent${mine.length === 1 ? "" : "s"} signed for ${money(u.spent[team])}.` : "No undrafted free agents signed."}
      </div>
      <button onClick={onFinish} style={{ ...btn, background: `linear-gradient(90deg, ${GOLD}, #ffcc66)`, color: "#fff" }}>SEE THE RESULTS →</button>
    </div>
  );
}

// The budget, as a picture (user, 2026-12-13): what's left, big, over one
// bar of the $1M split into signed / live bids / auto-bids / left, and a
// legend with each amount (and how many players).
function BudgetMeter({ u, team, b, isMobile }) {
  const open = u.pool.map((id) => u.players[id]).filter((pl) => pl.status === "open");
  const parts = [
    { key: "signed", label: "SIGNED", n: (u.signed[team] || []).length, amount: u.spent[team] || 0, color: "#ffffff" },
    { key: "bids", label: "LIVE BIDS", n: open.filter((pl) => pl.leader === team).length, amount: u.lead[team] || 0, color: GREEN },
    { key: "auto", label: "AUTO-BIDS", n: Object.keys(u.auto?.[team] || {}).length, amount: autoHeld(u, team), color: GOLD },
  ];
  const left = budgetLeft(u, team);
  const pct = (x) => `${Math.max(0, Math.min(100, (x / UDFA_BUDGET) * 100))}%`;
  const stripes = "repeating-linear-gradient(135deg, rgba(0,0,0,0.22) 0 4px, transparent 4px 8px)";
  return (
    <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 10 }}>
        <Logo brand={b} team={team} size={isMobile ? 34 : 40} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: isMobile ? 9 : 11, fontWeight: 900, letterSpacing: "0.16em", color: "#c9d4e5" }}>BUDGET LEFT</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <span style={{ fontSize: isMobile ? 26 : 34, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums", color: left < 100000 ? RED : "#fff" }}>{money(left)}</span>
            <span style={{ fontSize: isMobile ? 10 : 12, color: "#8b9bb4", fontFamily: BODY, fontWeight: 700 }}>of {money(UDFA_BUDGET)}</span>
          </div>
        </div>
      </div>
      {/* One bar: signed | live bids | auto-bids | left. */}
      <div role="img" aria-label={`${money(left)} left: ${parts.map((p) => `${money(p.amount)} ${p.label.toLowerCase()}`).join(", ")}`}
        style={{ display: "flex", height: isMobile ? 10 : 12, borderRadius: 999, overflow: "hidden", background: "rgba(255,255,255,0.1)", boxShadow: "inset 0 1px 3px rgba(0,0,0,0.5)" }}>
        {parts.map((p) => (
          <div key={p.key} style={{ width: pct(p.amount), background: p.key === "auto" ? `${stripes}, ${p.color}` : p.color, transition: "width .45s ease", borderRight: p.amount ? "1px solid rgba(0,0,0,0.35)" : "none" }} />
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: isMobile ? 4 : 8 }}>
        {parts.map((p) => (
          <div key={p.key} style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: isMobile ? 8 : 10, fontWeight: 900, letterSpacing: "0.1em", color: "#c9d4e5", whiteSpace: "nowrap" }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, flexShrink: 0, background: p.key === "auto" ? `${stripes}, ${p.color}` : p.color }} />{p.label}
            </div>
            <div style={{ fontSize: isMobile ? 13 : 15, fontWeight: 900, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
              {money(p.amount)}<span style={{ fontSize: isMobile ? 9 : 11, color: "#8b9bb4", fontWeight: 800 }}> · {p.n}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// The user's own picture, as numbers in fixed boxes: nothing moves but the counts.
function MyBoard({ u, stars, team, isMobile }) {
  const open = u.pool.map((id) => u.players[id]).filter((pl) => pl.status === "open");
  const leading = open.filter((pl) => pl.leader === team).length;
  const outbid = open.filter((pl) => pl.leader !== team && pl.bidders.includes(team)).length;
  const starredOpen = [...stars].filter((id) => u.players[id]?.status === "open").length;
  const tiles = [
    ["BOARD", `${starredOpen}`, starredOpen === stars.size ? "still open" : `of ${stars.size}`, GOLD],
    ["LEADING", `${leading}`, "on top", GREEN],
    ["OUTBID", `${outbid}`, "topped", RED],
    ["SIGNED", `${(u.signed[team] || []).length}`, `${money(u.spent[team])}`, "#fff"],
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: isMobile ? 6 : 8, width: "100%" }}>
      {tiles.map(([label, value, sub, color]) => (
        <div key={label} style={{ background: "rgba(0,0,0,0.28)", borderRadius: 10, padding: isMobile ? "5px 8px" : "6px 9px", borderTop: `3px solid ${color}` }}>
          <div style={{ fontSize: isMobile ? 9 : 10, fontWeight: 900, letterSpacing: "0.12em", color: "#c9d4e5" }}>{label}</div>
          <div style={{ fontSize: isMobile ? 18 : 22, fontWeight: 900, lineHeight: 1.05, fontVariantNumeric: "tabular-nums", color }}>{value}</div>
          {!isMobile && <div style={{ fontSize: 10, color: "#8b9bb4", fontFamily: BODY, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</div>}
        </div>
      ))}
    </div>
  );
}

// Time until he decides: full right after an offer, empty when he signs.
function DecideBar({ u, pl, thin = false }) {
  const ms = decideIn(u, pl);
  if (ms == null) return null;
  const share = ms / QUIET_MS;
  return (
    <div title={`Signs in ${Math.ceil(ms / 1000)}s unless someone tops it`} style={{ height: thin ? 3 : 5, borderRadius: 3, background: "rgba(255,255,255,0.12)", overflow: "hidden", marginTop: thin ? 4 : 6, maxWidth: thin ? "none" : 340 }}>
      <div style={{ height: "100%", width: `${share * 100}%`, background: share < 0.3 ? RED : GOLD, transition: `width ${UDFA_TICK_MS}ms linear` }} />
    </div>
  );
}

// ── The console: every player, three buttons each ──
function BidBoard({ u, sim, data, team, watching, isMobile, onBid, onAuto, onUnAuto, stars, onStar, view, setView, classes }) {
  // The staff's board for this team, as it stands (the next ones up as targets sign elsewhere).
  const targets = useMemo(() => (watching ? [] : warRoomTargets(u, team)), [u, team, watching]);
  const plan = useMemo(() => new Map(targets.map((e) => [e.id, e])), [targets]);
  const [pos, setPos] = useState("");
  const [limit, setLimit] = useState(PAGE);
  // A new tab or position starts at the top of the list (user, 2026-12-13).
  const scroller = useRef(null);
  useEffect(() => { setLimit(PAGE); if (scroller.current) scroller.current.scrollTop = 0; }, [view, pos]);
  const players = u.pool.map((id) => u.players[id]);
  const counts = { warroom: targets.length, board: stars.size, open: players.filter((p) => p.status === "open").length, signed: players.filter((p) => p.status === "signed").length };
  // (No "My Offers" tab — the Board tracks it all; user, 2026-12-13.)
  const inView = (pl) => (view === "warroom" ? plan.has(pl.id) : view === "board" ? stars.has(pl.id) : view === "open" ? pl.status === "open" : pl.status !== "open");
  // The Board's order (user, 2026-12-13): players they're bidding on, then
  // the rest still open, then their signings, then players signed elsewhere
  // (then any who went unsigned) — each group by board rank.
  const boardGroup = (pl) => {
    if (pl.status === "open") return pl.bidders.includes(team) || u.auto?.[team]?.[pl.id] ? 0 : 1;
    if (pl.status === "signed") return pl.leader === team ? 2 : 3;
    return 4;
  };
  const rankOf = (pl) => sim.byId[pl.id]?.rank ?? 9999;
  const matched = view === "warroom"
    ? targets.map((e) => u.players[e.id]).filter((pl) => !pos || pl.pos === pos)
    : view === "board"
      ? players.filter((pl) => inView(pl) && (!pos || pl.pos === pos)).sort((a, b) => boardGroup(a) - boardGroup(b) || rankOf(a) - rankOf(b))
      : players.filter((pl) => inView(pl) && (!pos || pl.pos === pos));
  const shown = matched.slice(0, limit);
  const needs = useMemo(() => (watching ? {} : Object.fromEntries(u.pool.map((id) => [id, needFor(sim, team, sim.byId[id])?.label || null]))), [u.pool, sim, team, watching]);
  const chip = (on) => ({ border: "none", borderRadius: 999, padding: "4px 9px", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 900, background: on ? "#1f2b42" : "transparent", color: on ? "#fff" : "#8b9bb4" });
  const full = !watching && (u.signed[team] || []).length + players.filter((pl) => pl.status === "open" && pl.leader === team).length >= MAX_SIGNINGS;
  const tabs = watching
    ? [["open", "Available", counts.open], ["signed", "Signed", counts.signed], ["roster", "Roster"]]
    : [["warroom", "War Room", counts.warroom], ["board", "★ Board", `${counts.board}/${BOARD_MAX}`], ["open", "Available", counts.open], ["signed", "Signed", counts.signed], ["roster", "Roster"]];
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: 6, borderBottom: "1px solid #1f2b42", background: "#0b1322" }}>
        <ListTabs isMobile={isMobile} active={view} onChange={setView} tabs={tabs} />
        {view !== "roster" && <div className="wd-sim-scroll" style={{ display: "flex", gap: 2, overflowX: "auto", maxWidth: "100%" }}>
          <button onClick={() => setPos("")} style={chip(!pos)}>ALL</button>
          {POSITIONS.map((p) => <button key={p} onClick={() => setPos(pos === p ? "" : p)} style={chip(pos === p)}>{p}</button>)}
        </div>}
      </div>
      {full && <div style={{ padding: "6px 12px", background: "rgba(246,162,29,0.1)", color: GOLD, fontSize: 12, fontWeight: 800, fontFamily: BODY }}>Your class is full: {MAX_SIGNINGS} signed or winning. Lose an offer to make another.</div>}
      {view === "board" && stars.size >= BOARD_MAX && <div style={{ padding: "6px 12px", background: "rgba(246,162,29,0.1)", color: GOLD, fontSize: 12, fontWeight: 800, fontFamily: BODY }}>Your Board is full ({BOARD_MAX}). Take someone off to add another.</div>}
      <div ref={scroller} className="wd-sim-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" }}>
        {view === "roster" ? <RosterTab s={{ sim, quick: false }} data={data} isMobile={isMobile} udfa={classes} cols={isMobile ? 1 : 3} /> : view === "warroom" ? (
          <WarRoom u={u} sim={sim} data={data} team={team} targets={targets.filter((e) => !pos || u.players[e.id].pos === pos)} isMobile={isMobile} onBid={onBid} onAuto={onAuto} onUnAuto={onUnAuto} stars={stars} onStar={onStar} needs={needs} />
        ) : <>
        {shown.length === 0 && <div style={{ padding: 20, color: "#6f7f99", fontSize: 13, fontFamily: BODY }}>{view === "board" ? "Your Board is empty — tap ★ next to a player to add him here." : "Nobody here."}</div>}
        {shown.map((pl) => <BidRow key={pl.id} u={u} pl={pl} p={sim.byId[pl.id]} data={data} team={team} watching={watching} need={needs[pl.id]} isMobile={isMobile} onBid={onBid} onAuto={onAuto} onUnAuto={onUnAuto} starred={stars.has(pl.id)} onStar={onStar} />)}
        {matched.length > shown.length && (
          <button onClick={() => setLimit((l) => l + PAGE)} style={{ display: "block", width: "100%", border: "none", borderTop: "1px solid #1a2438", padding: "12px 0", background: "transparent", color: GOLD, fontFamily: "inherit", fontWeight: 900, fontSize: 12, letterSpacing: "0.08em", cursor: "pointer" }}>
            SHOW MORE · {matched.length - shown.length} LEFT
          </button>
        )}
        </>}
      </div>
    </>
  );
}

// Every row is the same size whatever the bidding does (user, 2026-12-13):
// fixed columns, the offer's status line and decision bar always take their
// room, the buttons are one fixed-height strip.
function BidRow({ u, pl, p, data, team, watching = false, need, isMobile, onBid, onAuto, onUnAuto, starred, onStar, target = null }) {
  const mine = !watching && pl.leader === team;
  const outbid = !watching && !mine && pl.status === "open" && pl.bidders.includes(team);
  const lb = pl.leader ? brandOf(data, pl.leader) : null;
  const signed = pl.status === "signed";
  const accent = mine ? GREEN : outbid ? RED : "transparent";
  const cols = isMobile ? "minmax(0, 1fr) 104px" : watching ? "34px minmax(0, 1fr) 160px 90px" : "34px minmax(0, 1fr) 150px auto";
  return (
    <div style={{ display: "grid", gridTemplateColumns: cols, alignItems: "center", gap: isMobile ? "6px 10px" : 12, padding: isMobile ? "9px 10px" : "9px 14px", borderBottom: "1px solid #1a2438", borderLeft: `3px solid ${accent}`, opacity: pl.status === "unsigned" ? 0.5 : 1 }}>
      {!isMobile && <div style={{ color: "#6f7f99", fontWeight: 900, fontSize: 13, textAlign: "right" }}>{p.rank}</div>}
      <div style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 8 }}>
        {!watching && <button onClick={() => onStar(pl.id)} aria-pressed={starred} aria-label={starred ? `Unstar ${nameOf(p)}` : `Star ${nameOf(p)}`} title={starred && pl.status === "open" && (mine || !!u.auto?.[team]?.[pl.id]) ? (u.t > 0 ? "You're in on him — he stays on your Board" : "Unstar to take your offer back") : undefined} style={{ all: "unset", cursor: starred && pl.status === "open" && u.t > 0 && (mine || !!u.auto?.[team]?.[pl.id]) ? "default" : "pointer", flexShrink: 0, fontSize: isMobile ? 20 : 22, lineHeight: 1, color: starred ? GOLD : "#3a4a66", padding: "2px 2px" }}>{starred ? "★" : "☆"}</button>}
        <div style={{ minWidth: 0, flex: 1 }}>
        <PlayerLink p={p} style={{ display: "block", color: "#fff", fontWeight: 900, fontSize: isMobile ? 14 : 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nameOf(p)}</PlayerLink>
        <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#8b9bb4", fontSize: 11, fontFamily: BODY, fontWeight: 700, minWidth: 0 }}>
          <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{isMobile ? `#${p.rank} · ` : ""}{p.Position} · {p.School}</span>
          {target && <span style={{ flexShrink: 0, background: target.tier === "top" ? "rgba(200,16,46,0.25)" : "rgba(0,85,165,0.3)", color: "#fff", borderRadius: 4, padding: "0 5px", fontSize: 10, fontWeight: 900 }}>{target.tier === "top" ? "TOP TARGET" : "DEPTH"} · UP TO {money(target.ceiling)}</span>}
          {need && !target && <span style={{ flexShrink: 0, background: "rgba(246,162,29,0.15)", color: GOLD, borderRadius: 4, padding: "0 5px", fontSize: 10, fontWeight: 900 }}>NEED</span>}
          {pl.bidders.length > 1 && pl.status === "open" && <span style={{ flexShrink: 0, color: "#c9d4e5", fontSize: 10, fontWeight: 900 }}>{pl.bidders.length} TEAMS</span>}
        </div>
        </div>
      </div>
      {/* The top offer + who has it. */}
      <div style={{ textAlign: isMobile ? "right" : "left", minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, height: 22, justifyContent: isMobile ? "flex-end" : "flex-start" }}>
          {pl.leader ? <Logo brand={lb} team={pl.leader} size={22} /> : <span style={{ width: 22, flexShrink: 0 }} />}
          <span style={{ color: pl.top ? "#fff" : "#6f7f99", fontWeight: 900, fontSize: 15, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{pl.top ? money(pl.top) : "No offers"}</span>
        </div>
        <div style={{ height: 13, fontSize: 10, fontWeight: 900, letterSpacing: "0.08em", whiteSpace: "nowrap", overflow: "hidden", color: signed ? (mine ? GREEN : "#8b9bb4") : mine ? GREEN : outbid ? RED : "#6f7f99" }}>
          {signed ? `SIGNED · ${pl.leader}` : pl.status === "unsigned" ? "UNSIGNED" : mine ? "YOU LEAD" : outbid ? "OUTBID" : pl.leader ? "LEADER" : ""}
        </div>
        <div style={{ height: 7 }}>{pl.status === "open" && <DecideBar u={u} pl={pl} thin />}</div>
      </div>
      {/* His worth (watching: the only number), or the buttons. */}
      {watching
        ? !isMobile && <Worth pl={pl} />
        : <div style={{ gridColumn: isMobile ? "1 / -1" : "auto" }}><BidButtons u={u} pl={pl} team={team} onBid={onBid} onAuto={onAuto} onUnAuto={onUnAuto} isMobile={isMobile} /></div>}
    </div>
  );
}

// ── The War Room: the staff's plan for the user's team ──
// The class the staff would sign, fit to the budget (udfa.js warRoomTargets):
// the priority targets as big cards with the staff's case for each, then
// the depth they'd fill needs with — every one with the bid buttons.
const pickLine = (lines, id) => lines[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % lines.length];
function staffLine(e, p) {
  const spot = e.needKey ? needName(e.needKey).toLowerCase() : (p.Position || "").toLowerCase();
  if (e.tier === "top") {
    if (e.need && e.need !== "Depth Needed") return pickLine([`We've got a real hole at ${spot}. He walks in and competes for the job day one.`, `${spot[0].toUpperCase()}${spot.slice(1)} is the need and he's the best one left. Don't let him leave the building.`, `Can't believe nobody took him. He fixes ${spot} for us — pay the man.`], p.id);
    if (e.grade > 0.05) return pickLine(["Our board had him going in the draft. Thirty-one teams just let him walk.", "We graded him a lot higher than this. That's a draftable player."], p.id);
    return pickLine(["Best player left on our board. Worth the money.", "Pure talent play — the rest of the league's going to want him too."], p.id);
  }
  return e.need ? `Depth at ${spot}.` : "Our board likes him more than the market does.";
}

function WarRoom({ u, sim, data, team, targets, isMobile, onBid, onAuto, onUnAuto, stars, onStar, needs }) {
  const b = brandOf(data, team);
  const c1 = b.Color1 || BLUE;
  const c2 = b.Color2 || GOLD;
  const ink = textOn(c1, c2);
  const signedN = (u.signed[team] || []).length;
  const cost = targets.reduce((sum, e) => sum + e.ceiling, 0);
  const top = targets.filter((e) => e.tier === "top");
  const depth = targets.filter((e) => e.tier === "depth");
  const spots = [...new Set(depth.map((e) => e.needKey).filter(Boolean))].slice(0, 3).map((k) => needName(k));
  const unstarred = targets.filter((e) => !stars.has(e.id));
  const heading = (label, sub) => (
    <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "12px 14px 6px" }}>
      <span style={{ color: "#fff", fontSize: 12, fontWeight: 900, letterSpacing: "0.16em" }}>{label}</span>
      <span style={{ color: "#6f7f99", fontSize: 11, fontFamily: BODY, fontWeight: 700 }}>{sub}</span>
    </div>
  );
  return (
    <div>
      <div style={{ position: "relative", overflow: "hidden", padding: isMobile ? "10px 12px" : "12px 16px", background: `linear-gradient(115deg, ${c1}, ${c1} 55%, ${c2} 150%)`, color: ink }}>
        {b.LogoDark || b.Logo1 ? <img src={b.LogoDark || b.Logo1} alt="" aria-hidden="true" style={{ position: "absolute", right: -20, top: "50%", transform: "translateY(-50%)", height: "170%", opacity: 0.14, pointerEvents: "none" }} /> : null}
        <div style={{ position: "relative", display: "flex", alignItems: isMobile ? "flex-start" : "center", gap: isMobile ? 8 : 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: isMobile ? 10 : 11, fontWeight: 900, letterSpacing: "0.2em", opacity: 0.85 }}>UDFA WAR ROOM</div>
            <div style={{ fontSize: isMobile ? 17 : 22, fontWeight: 900, lineHeight: 1.05, textTransform: "uppercase" }}>The {b.Team || team} staff&apos;s plan</div>
            <div style={{ fontSize: isMobile ? 11.5 : 13, fontFamily: BODY, fontWeight: 700, marginTop: 3, opacity: 0.92, lineHeight: 1.3 }}>
              {MAX_SIGNINGS}-man class{signedN ? ` (${signedN} signed)` : ""}: {top.length} priority target{top.length === 1 ? "" : "s"}, then depth{spots.length ? ` at ${spots.join(", ")}` : ""} — {money(cost)} at what the staff would pay, inside the budget.
            </div>
          </div>
          {unstarred.length > 0 && stars.size < BOARD_MAX && <button onClick={() => unstarred.forEach((e) => onStar(e.id))} style={{ flexShrink: 0, border: "none", borderRadius: 999, padding: isMobile ? "6px 9px" : "8px 14px", background: "rgba(0,0,0,0.35)", color: "#fff", fontFamily: "inherit", fontWeight: 900, fontSize: isMobile ? 10 : 11, letterSpacing: "0.06em", whiteSpace: "nowrap", cursor: "pointer" }}>{isMobile ? "★ ADD ALL" : "★ ADD ALL TO BOARD"}</button>}
        </div>
      </div>
      {top.length > 0 && heading("PRIORITY TARGETS", "the bidding wars — go get them")}
      {top.map((e, i) => <TargetCard key={e.id} e={e} n={i + 1} u={u} p={sim.byId[e.id]} data={data} team={team} c1={c1} isMobile={isMobile} onBid={onBid} onAuto={onAuto} onUnAuto={onUnAuto} starred={stars.has(e.id)} onStar={onStar} />)}
      {depth.length > 0 && heading("DEPTH", "fill out the class — cheaper, but teams will counter")}
      {depth.map((e) => <BidRow key={e.id} u={u} pl={u.players[e.id]} p={sim.byId[e.id]} data={data} team={team} need={needs[e.id]} isMobile={isMobile} onBid={onBid} onAuto={onAuto} onUnAuto={onUnAuto} starred={stars.has(e.id)} onStar={onStar} target={e} />)}
      {!targets.length && <div style={{ padding: 20, color: "#6f7f99", fontSize: 13, fontFamily: BODY }}>The staff&apos;s board is empty — every target&apos;s signed.</div>}
    </div>
  );
}

function TargetCard({ e, n, u, p, data, team, c1, isMobile, onBid, onAuto, onUnAuto, starred, onStar }) {
  const pl = u.players[e.id];
  const headshot = useHeadshot(e.id);
  const lb = pl.leader ? brandOf(data, pl.leader) : null;
  const mine = pl.leader === team;
  // What the staff would pay, and where the bidding stands — beside the
  // player on desktop, a line under him on a phone (room for the name).
  const offer = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 900, color: mine ? GREEN : "#fff" }}>
      {pl.leader && <Logo brand={lb} team={pl.leader} size={16} />}{pl.top ? `${money(pl.top)}${mine ? " · YOU" : ""}` : "No offers"}
    </span>
  );
  const price = isMobile ? (
    <div style={{ display: "flex", alignItems: "center", gap: 8, background: "rgba(0,0,0,0.25)", borderRadius: 8, padding: "6px 10px" }}>
      <span style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.14em", color: "#8b9bb4" }}>STAFF WOULD PAY</span>
      <span style={{ fontSize: 16, fontWeight: 900, color: GOLD }}>{money(e.ceiling)}</span>
      <span style={{ marginLeft: "auto" }}>{offer}</span>
    </div>
  ) : (
    <div style={{ textAlign: "right", flexShrink: 0 }}>
      <div style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.14em", color: "#8b9bb4" }}>STAFF WOULD PAY</div>
      <div style={{ fontSize: 22, fontWeight: 900, color: GOLD, lineHeight: 1.1 }}>{money(e.ceiling)}</div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 2 }}>{offer}</div>
    </div>
  );
  return (
    <div style={{ margin: isMobile ? "0 8px 8px" : "0 12px 10px", borderRadius: 12, overflow: "hidden", border: `1px solid ${mine ? GREEN : "#24324d"}`, background: `linear-gradient(100deg, ${c1}33, #0b1322 55%)` }}>
      <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 14, padding: isMobile ? "10px" : "12px 14px" }}>
        <div style={{ position: "relative", flexShrink: 0 }}>
          <div style={{ width: isMobile ? 54 : 70, height: isMobile ? 54 : 70, borderRadius: "50%", overflow: "hidden", background: "#0a0f1c", border: `2px solid ${c1}` }}>
            {headshot ? <img src={headshot} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} /> : (p.logoDark || p.logo) && <img src={p.logoDark || p.logo} alt="" style={{ width: "64%", height: "64%", margin: "18%", objectFit: "contain" }} />}
          </div>
          <span style={{ position: "absolute", left: -4, top: -4, background: GOLD, color: "#111", borderRadius: 999, fontSize: 10, fontWeight: 900, padding: "1px 6px" }}>#{n}</span>
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button onClick={() => onStar(e.id)} aria-pressed={starred} aria-label={starred ? `Take ${nameOf(p)} off your Board` : `Add ${nameOf(p)} to your Board`} title={starred && pl.status === "open" && (pl.leader === team || !!u.auto?.[team]?.[e.id]) ? (u.t > 0 ? "You're in on him — he stays on your Board" : "Take him off your Board to take your offer back") : undefined} style={{ all: "unset", cursor: starred && pl.status === "open" && u.t > 0 && (pl.leader === team || !!u.auto?.[team]?.[e.id]) ? "default" : "pointer", fontSize: 20, lineHeight: 1, color: starred ? GOLD : "#3a4a66" }}>{starred ? "★" : "☆"}</button>
            <PlayerLink p={p} style={{ display: "block", color: "#fff", fontWeight: 900, fontSize: isMobile ? 16 : 19, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nameOf(p)}</PlayerLink>
          </div>
          <div style={{ color: "#c9d4e5", fontSize: 11, fontFamily: BODY, fontWeight: 700 }}>{p.Position} · {p.School} · No. {p.rank} on the board{e.need ? ` · ${e.need}` : ""}</div>
          <div style={{ color: "#dbe4f0", fontSize: isMobile ? 12 : 13, fontFamily: BODY, fontStyle: "italic", marginTop: 4, lineHeight: 1.35 }}>&ldquo;{staffLine(e, p)}&rdquo;</div>
        </div>
        {!isMobile && price}
      </div>
      {isMobile && <div style={{ padding: "0 10px 8px" }}>{price}</div>}
      <div style={{ padding: isMobile ? "0 10px 10px" : "0 14px 12px" }}><BidButtons u={u} pl={pl} team={team} onBid={onBid} onAuto={onAuto} onUnAuto={onUnAuto} isMobile={isMobile} /></div>
    </div>
  );
}

// One height for every cell in the strip, so nothing in a row moves.
const STRIP_H = 38;
const cellBox = { height: STRIP_H, boxSizing: "border-box", borderRadius: 8, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1.1, minWidth: 0 };

// His worth (user, 2026-12-13): a guide only — the CPU never looks at it.
function Worth({ pl }) {
  return (
    <div title="What he's worth on the market — a guide only. Go under it or over it; the other teams don't use it." style={{ ...cellBox, border: "1px dashed #3a4a66", color: "#c9d4e5" }}>
      <div style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.1em", color: "#8b9bb4" }}>WORTH</div>
      <div style={{ fontSize: 13, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>~{money(worthOf(pl))}</div>
    </div>
  );
}

const AUTO_HELP = `Auto-bid: type the most you'll pay for him (in thousands — 200 = $200K) and set it. Whenever another team tops your offer, you automatically bid ${money(AUTO_STEP)} over the top offer, until your max. Your whole max comes out of your budget while the auto-bid is live; when he signs, whatever you didn't use comes back. Lose him past your max and it all comes back.`;

// Auto-bid (desktop only — user, 2026-12-13): a max, or the live one with a ✕.
function AutoBid({ u, pl, team, onAuto, onUnAuto }) {
  const live = u.auto?.[team]?.[pl.id];
  const [text, setText] = useState("");
  const n = Number(text.replace(/[^0-9.]/g, ""));
  const max = !text ? 0 : n < 5000 ? Math.round(n) * 1000 : Math.round(n / 1000) * 1000;
  const block = text ? autoBlock(u, team, pl.id, max) : "empty";
  const why = { min: `At least ${money(BIDS.low.open)}`, low: "Has to beat the top offer", budget: "Not enough budget left for that max", full: "Your class is full", closed: "Bidding's closed" }[block];
  // The header across the top, ⓘ beside it (user, 2026-12-13); the max (or the live one) under it.
  const header = (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, width: "100%", fontSize: 9, fontWeight: 900, letterSpacing: "0.1em", color: live ? GOLD : "#8b9bb4" }}>
      AUTO-BID
      <span title={AUTO_HELP} aria-label={AUTO_HELP} style={{ cursor: "help", fontSize: 11, lineHeight: 1 }}>ⓘ</span>
    </div>
  );
  const set = () => { if (!block) { onAuto(pl.id, max); setText(""); } };
  return (
    <div style={{ ...cellBox, gap: 2, padding: "2px 6px", border: `1px solid ${live ? GOLD : "#24324d"}`, background: "#0b1322" }}>
      {header}
      {live ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, height: 20 }}>
          <span style={{ fontSize: 13, fontWeight: 900, fontVariantNumeric: "tabular-nums", color: "#fff" }}>up to {money(live)}</span>
          <button onClick={() => onUnAuto(pl.id)} title="Stop the auto-bid" aria-label="Stop the auto-bid" style={{ all: "unset", cursor: "pointer", color: "#c9d4e5", fontSize: 12, fontWeight: 900 }}>✕</button>
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 4, height: 20, width: "100%" }}>
          <input value={text} onChange={(e) => setText(e.target.value.replace(/[^0-9.]/g, "").slice(0, 7))} onKeyDown={(e) => { if (e.key === "Enter") set(); }}
            inputMode="numeric" placeholder="max" aria-label="Auto-bid max, in thousands" title={why || "Your max, in thousands (200 = $200K)"}
            style={{ flex: 1, minWidth: 0, height: 20, boxSizing: "border-box", border: `1px solid ${text && block ? RED : "#3a4a66"}`, borderRadius: 5, background: "#060b16", color: "#fff", fontFamily: "inherit", fontWeight: 900, fontSize: 12, padding: "0 5px" }} />
          <button onClick={set} disabled={!!block} title={why} style={{ height: 20, border: "none", borderRadius: 5, padding: "0 8px", fontFamily: "inherit", fontWeight: 900, fontSize: 10, letterSpacing: "0.06em", background: block ? "#1a2438" : GOLD, color: block ? "#6f7f99" : "#111", cursor: block ? "not-allowed" : "pointer" }}>SET</button>
        </div>
      )}
    </div>
  );
}

// Worth | Low · Medium · High (or "your offer leads") | auto-bid (desktop).
// The same strip in every row, open or not — so a row never changes size.
function BidButtons({ u, pl, team, onBid, onAuto, onUnAuto, isMobile }) {
  const open = pl.status === "open";
  const cols = isMobile ? "64px repeat(3, minmax(0, 1fr))" : "72px repeat(3, 76px) 178px";
  const leads = pl.leader === team;
  return (
    <div style={{ display: "grid", gridTemplateColumns: cols, gap: 5, height: STRIP_H, visibility: open ? "visible" : "hidden" }}>
      <Worth pl={pl} />
      {leads
        ? <div style={{ ...cellBox, gridColumn: "span 3", border: `1px solid ${GREEN}`, color: GREEN, fontWeight: 900, fontSize: 12, letterSpacing: "0.08em" }}>YOUR OFFER LEADS</div>
        : KINDS.map((k) => {
          // Before the clock too: the offer goes out when it starts.
          const block = open ? bidBlock(u, team, pl.id, k) : "closed";
          const look = KIND_LOOK[k];
          return (
            <button key={k} onClick={() => onBid(pl.id, k)} disabled={!!block} title={block === "budget" ? "Not enough budget left" : undefined}
              style={{ ...cellBox, border: "none", padding: 0, cursor: block ? "not-allowed" : "pointer", fontFamily: "inherit", background: look.bg, color: look.fg, opacity: block ? 0.35 : 1 }}>
              <div style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.1em", opacity: 0.85 }}>{BIDS[k].label.replace("Bid ", "").toUpperCase()}</div>
              <div style={{ fontSize: 13, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{money(bidAmount(pl, k))}</div>
            </button>
          );
        })}
      {!isMobile && (open ? <AutoBid u={u} pl={pl} team={team} onAuto={onAuto} onUnAuto={onUnAuto} /> : <div />)}
    </div>
  );
}

// ── 0:00: the user's class, the league's biggest deals, the rosters ──
function EndView({ u, sim, data, team, watching, isMobile, classes }) {
  const [tab, setTab] = useState(watching ? "deals" : "mine");
  // A new tab starts at the top (user, 2026-12-13).
  const scroller = useRef(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [tab]);
  const mine = udfaClass(u, team);
  const deals = useMemo(() => biggestDeals(u, 25), [u]);
  const b = brandOf(data, team);
  const row = (key, left, p, right, sub, highlight = false) => (
    <div key={key} style={{ display: "flex", alignItems: "center", gap: 10, padding: isMobile ? "9px 10px" : "10px 16px", borderBottom: "1px solid #1a2438", background: highlight ? "rgba(63,185,80,0.08)" : "transparent" }}>
      {left}
      <div style={{ minWidth: 0, flex: 1 }}>
        <PlayerLink p={p} style={{ display: "block", color: "#fff", fontWeight: 900, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nameOf(p)}</PlayerLink>
        <div style={{ color: "#8b9bb4", fontSize: 11, fontFamily: BODY, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</div>
      </div>
      {right}
    </div>
  );
  return (
    <>
      <div style={{ padding: 6, borderBottom: "1px solid #1f2b42", background: "#0b1322" }}>
        <ListTabs isMobile={isMobile} active={tab} onChange={setTab} tabs={[...(watching ? [] : [["mine", `${b.Team || team} Signings`, mine.length]]), ["deals", "UDFA Wrap-Up"], ["roster", "Roster"]]} />
      </div>
      <div ref={scroller} className="wd-sim-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" }}>
        {tab === "roster" && <RosterTab s={{ sim, quick: false }} data={data} isMobile={isMobile} udfa={classes} cols={isMobile ? 1 : 3} />}
        {tab === "mine" && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: isMobile ? "12px" : "14px 16px", background: `linear-gradient(115deg, ${b.Color1 || BLUE}, ${b.Color1 || BLUE} 60%, ${b.Color2 || GOLD} 160%)`, color: textOn(b.Color1 || BLUE, b.Color2 || GOLD) }}>
              <Logo brand={b} team={team} size={isMobile ? 36 : 46} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", opacity: 0.85 }}>UDFA CLASS</div>
                <div style={{ fontSize: isMobile ? 18 : 24, fontWeight: 900, textTransform: "uppercase", lineHeight: 1.05 }}>{mine.length} signed · {money(u.spent[team])} spent</div>
              </div>
            </div>
            {!mine.length && <div style={{ padding: 20, color: "#8b9bb4", fontSize: 13, fontFamily: BODY }}>No undrafted free agents signed.</div>}
            <div style={{ display: "grid", gap: 8, padding: isMobile ? 8 : 12 }}>
              {mine.map(({ id, amount }, i) => <SigningCard key={id} n={i + 1} p={sim.byId[id]} pl={u.players[id]} amount={amount} team={team} data={data} isMobile={isMobile} />)}
            </div>
          </>
        )}
        {tab === "deals" && deals.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, minmax(0, 1fr))", gap: 10, padding: isMobile ? 10 : 14 }}>
            {deals.slice(0, 3).map((d, i) => <DealCard key={d.id} d={d} n={i + 1} p={sim.byId[d.id]} data={data} mine={u.user.includes(d.team)} isMobile={isMobile} />)}
          </div>
        )}
        {tab === "deals" && deals.length > 3 && (
          <div style={{ padding: "4px 16px 6px", color: "#8b9bb4", fontSize: 11, fontWeight: 900, letterSpacing: "0.16em" }}>THE REST OF THE TOP {deals.length}</div>
        )}
        {tab === "deals" && deals.slice(3).map((d, j) => {
          const i = j + 3;
          const p = sim.byId[d.id];
          const db = brandOf(data, d.team);
          return row(d.id, (
            <span style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <span style={{ width: 22, textAlign: "right", color: i < 3 ? GOLD : "#6f7f99", fontWeight: 900, fontSize: 13 }}>{i + 1}</span>
              <Logo brand={db} team={d.team} size={26} />
            </span>
          ), p, (
            <div style={{ textAlign: "right", flexShrink: 0, width: 92 }}>
              <div style={{ color: "#fff", fontWeight: 900, fontSize: 15, fontVariantNumeric: "tabular-nums" }}>{money(d.amount)}</div>
              <div style={{ color: "#6f7f99", fontSize: 10, fontWeight: 900 }}>{d.bidders} TEAM{d.bidders === 1 ? "" : "S"} BID</div>
            </div>
          ), `${p.Position} · ${p.School} · to the ${db.Team || d.team}`, u.user.includes(d.team));
        })}
      </div>
    </>
  );
}

// One of the user's signings, branded like a draft pick: his new team's
// colors and logo, his headshot, the deal.
function SigningCard({ n, p, pl, amount, team, data, isMobile }) {
  const b = brandOf(data, team);
  const c1 = b.Color1 || BLUE;
  const c2 = b.Color2 || GOLD;
  const ink = textOn(c1, c2);
  const headshot = useHeadshot(p.id);
  const beat = pl.bidders.length - 1;
  return (
    <div className="wd-sim-in" style={{ position: "relative", overflow: "hidden", display: "flex", alignItems: "stretch", borderRadius: 12, background: `linear-gradient(110deg, ${c1}, ${c1} 50%, ${c2} 150%)`, color: ink, minHeight: isMobile ? 76 : 86 }}>
      {(b.LogoDark || b.Logo1) && <img src={b.LogoDark || b.Logo1} alt="" aria-hidden="true" style={{ position: "absolute", right: isMobile ? 70 : 140, top: "50%", transform: "translateY(-50%)", height: "150%", opacity: 0.13, pointerEvents: "none" }} />}
      <div style={{ position: "relative", flexShrink: 0, width: isMobile ? 64 : 84, display: "flex", alignItems: "flex-end", justifyContent: "center", background: "rgba(0,0,0,0.2)" }}>
        {headshot
          ? <img src={headshot} alt="" style={{ width: "100%", height: isMobile ? 72 : 84, objectFit: "cover", objectPosition: "top" }} />
          : (p.logoDark || p.logo) && <img src={p.logoDark || p.logo} alt="" style={{ width: "60%", margin: "auto", objectFit: "contain" }} />}
        <span style={{ position: "absolute", left: 4, top: 4, background: "rgba(0,0,0,0.55)", color: "#fff", borderRadius: 6, padding: "0 5px", fontSize: 10, fontWeight: 900 }}>{n}</span>
      </div>
      <div style={{ position: "relative", flex: 1, minWidth: 0, padding: isMobile ? "8px 10px" : "10px 14px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, fontWeight: 900, letterSpacing: "0.14em", opacity: 0.85 }}>
          <Logo brand={b} team={team} size={16} />UDFA SIGNING
        </div>
        <PlayerLink p={p} style={{ display: "block", color: ink, fontWeight: 900, fontSize: isMobile ? 16 : 20, lineHeight: 1.05, textTransform: "uppercase", ...(isMobile ? { overflowWrap: "anywhere" } : { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }) }}>{nameOf(p)}</PlayerLink>
        <div style={{ fontSize: 11, fontFamily: BODY, fontWeight: 700, opacity: 0.85, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.Position} · {p.School}{isMobile ? ` · #${p.rank}` : ` · No. ${p.rank} on the board`}</div>
      </div>
      {/* One width on every card (user, 2026-12-13: the edge moved with the number). */}
      <div style={{ position: "relative", flexShrink: 0, width: isMobile ? 96 : 128, boxSizing: "border-box", padding: isMobile ? "8px 10px" : "10px 16px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-end", background: "rgba(0,0,0,0.25)" }}>
        <div style={{ fontSize: isMobile ? 20 : 26, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums", color: "#fff" }}>{money(amount)}</div>
        <div style={{ fontSize: 9, fontWeight: 900, letterSpacing: "0.1em", color: "#fff", opacity: 0.8, marginTop: 3, whiteSpace: "nowrap" }}>{beat > 0 ? `BEAT ${beat} TEAM${beat === 1 ? "" : "S"}` : "UNCONTESTED"}</div>
      </div>
    </div>
  );
}

// One of the three biggest deals: the team's colors, his headshot, the money.
const MEDALS = ["#f6c945", "#c9d4e5", "#d08b4c"];
function DealCard({ d, n, p, data, mine, isMobile }) {
  const b = brandOf(data, d.team);
  const c1 = b.Color1 || BLUE;
  const c2 = b.Color2 || GOLD;
  const ink = textOn(c1, c2);
  const headshot = useHeadshot(d.id);
  const size = isMobile ? 84 : 116;
  // A round headshot in the team's ring, the deal under it — centered on
  // desktop (three across), beside it on a phone (one a row).
  const face = (
    <div style={{ position: "relative", flexShrink: 0, width: size, height: size }}>
      <div style={{ width: size, height: size, borderRadius: "50%", overflow: "hidden", background: "rgba(0,0,0,0.3)", border: `4px solid ${MEDALS[n - 1]}`, boxSizing: "border-box", boxShadow: "0 6px 18px rgba(0,0,0,0.35)" }}>
        {headshot
          ? <img src={headshot} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 15%" }} />
          : (p.logoDark || p.logo) && <img src={p.logoDark || p.logo} alt="" style={{ width: "62%", height: "62%", margin: "19%", objectFit: "contain" }} />}
      </div>
      <span style={{ position: "absolute", right: -4, bottom: -2, width: isMobile ? 30 : 36, height: isMobile ? 30 : 36, borderRadius: "50%", background: "#0b1322", border: `2px solid ${MEDALS[n - 1]}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Logo brand={b} team={d.team} size={isMobile ? 20 : 24} />
      </span>
    </div>
  );
  return (
    <div className="wd-sim-in" style={{ position: "relative", overflow: "hidden", borderRadius: 14, background: `linear-gradient(160deg, ${c1}, ${c1} 55%, ${c2} 150%)`, color: ink, border: `2px solid ${mine ? GREEN : MEDALS[n - 1]}`,
      display: "flex", flexDirection: isMobile ? "row" : "column", alignItems: "center", gap: isMobile ? 12 : 8, padding: isMobile ? "12px 14px" : "18px 14px 16px", textAlign: isMobile ? "left" : "center" }}>
      {(b.LogoDark || b.Logo1) && <img src={b.LogoDark || b.Logo1} alt="" aria-hidden="true" style={{ position: "absolute", right: -24, top: -16, width: isMobile ? 120 : 160, opacity: 0.13, pointerEvents: "none" }} />}
      <span style={{ position: "absolute", left: 10, top: 10, background: MEDALS[n - 1], color: "#111", borderRadius: 999, padding: "2px 9px", fontSize: 12, fontWeight: 900 }}>#{n}</span>
      <div style={{ position: "relative", marginTop: isMobile ? 14 : 0 }}>{face}</div>
      <div style={{ position: "relative", minWidth: 0, width: isMobile ? "auto" : "100%", flex: isMobile ? 1 : "none" }}>
        <PlayerLink p={p} style={{ display: "block", color: ink, fontWeight: 900, fontSize: isMobile ? 17 : 19, lineHeight: 1.05, textTransform: "uppercase", overflowWrap: "anywhere" }}>{nameOf(p)}</PlayerLink>
        <div style={{ fontSize: 11, fontFamily: BODY, fontWeight: 700, opacity: 0.85, marginTop: 2 }}>{p.Position} · {p.School}</div>
        <div style={{ fontSize: isMobile ? 26 : 34, fontWeight: 900, lineHeight: 1, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>{money(d.amount)}</div>
        <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.1em", opacity: 0.85, marginTop: 4 }}>{(b.Team || d.team).toUpperCase()} · {d.bidders} TEAM{d.bidders === 1 ? "" : "S"} BID</div>
      </div>
    </div>
  );
}

// ── The desk: every offer and signing, newest first ──
function Desk({ u, sim, data, userTeams, isMobile }) {
  const ref = useRef(null);
  const items = useMemo(() => {
    const out = [];
    for (let i = u.log.length - 1; i >= 0 && out.length < 80; i -= 1) {
      const e = u.log[i];
      if (e.type === "end") { out.push({ key: i, e }); continue; }
      // Signings only (user, 2026-12-12) — offers show on the players' rows.
      if (e.type === "sign") out.push({ key: i, e });
    }
    return out;
  }, [u.log]);
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0; }, [items.length]);
  return (
    <>
      <div style={{ padding: "10px 14px", borderBottom: "1px solid #1f2b42", background: "#0b1322", display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: u.done ? "#6f7f99" : "#c8102e" }} className={u.done ? undefined : "wd-sim-live-dot"} />
        <span style={{ color: "#fff", fontWeight: 900, fontSize: 13, letterSpacing: "0.1em" }}>THE WIRE</span>
        <span style={{ color: "#6f7f99", fontSize: 11, fontFamily: BODY, fontWeight: 700 }}>signings</span>
      </div>
      <div ref={ref} className="wd-sim-scroll" style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" }}>
        {!items.length && <div style={{ padding: 20, color: "#6f7f99", fontSize: 13, fontFamily: BODY }}>Signings land here once the clock starts.</div>}
        {items.map(({ key, e, mine }) => <WireItem key={key} e={e} mine={mine} u={u} sim={sim} data={data} userTeams={userTeams} isMobile={isMobile} />)}
      </div>
    </>
  );
}

function WireItem({ e, mine, u, sim, data, userTeams }) {
  if (e.type === "end") {
    const signed = u.pool.filter((id) => u.players[id].status === "signed").length;
    return <div style={{ padding: "10px 14px", borderBottom: "1px solid #1a2438", color: GOLD, fontWeight: 900, fontSize: 13, fontFamily: BODY }}>⏱ 0:00 — the signing period's over. {signed} of {u.pool.length} signed.</div>;
  }
  const p = sim.byId[e.id];
  const b = brandOf(data, e.team);
  const sign = e.type === "sign";
  const overMe = !userTeams.includes(e.team) && userTeams.includes(e.prev);
  const c1 = b.Color1 || BLUE;
  return (
    <div className="wd-sim-in" style={{ display: "flex", gap: 10, alignItems: "center", padding: "9px 14px", borderBottom: "1px solid #1a2438", background: sign ? `linear-gradient(90deg, ${c1}33, transparent 70%)` : overMe ? "rgba(255,92,92,0.08)" : mine ? "rgba(63,185,80,0.06)" : "transparent" }}>
      <Logo brand={b} team={e.team} size={28} />
      <div style={{ minWidth: 0, flex: 1, fontFamily: BODY, fontSize: 13, lineHeight: 1.35, color: "#dbe4f0" }}>
        {sign ? (
          <><span style={{ color: sign && userTeams.includes(e.team) ? GREEN : GOLD, fontWeight: 900 }}>SIGNED</span> · <b style={{ color: "#fff" }}>{nameOf(p)}</b> ({p.Position}) to the {b.Team || e.team} for <b style={{ color: "#fff" }}>{money(e.amount)}</b>{e.bidders > 1 ? ` — ${e.bidders} teams bid` : ""}</>
        ) : (
          <>{overMe && <span style={{ color: RED, fontWeight: 900 }}>OUTBID · </span>}<b style={{ color: "#fff" }}>{e.team}</b> {e.kind === "high" ? "jumps to" : "offers"} <b style={{ color: "#fff" }}>{money(e.amount)}</b> for {nameOf(p)} ({p.Position})</>
        )}
      </div>
      <span style={{ color: "#6f7f99", fontSize: 11, fontWeight: 800, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{clockText(u.clock - e.t)}</span>
    </div>
  );
}

// ── The results: a user team's UDFA class ──
export function UdfaClassCard({ team, summary, sim, data, isMobile }) {
  const b = brandOf(data, team);
  const c1 = b.Color1 || BLUE;
  const c2 = b.Color2 || GOLD;
  const rows = summary?.class || [];
  return (
    <div style={PANEL}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: isMobile ? "10px 12px" : "12px 18px", background: `linear-gradient(115deg, ${c1}, ${c1} 60%, ${c2} 160%)`, color: textOn(c1, c2) }}>
        <Logo brand={b} team={team} size={isMobile ? 36 : 44} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", opacity: 0.85 }}>UDFA CLASS</div>
          <div style={{ fontSize: isMobile ? 18 : 22, fontWeight: 900, textTransform: "uppercase", lineHeight: 1.05 }}>{rows.length} signed · {money(summary?.spent || 0)} of {money(UDFA_BUDGET)}</div>
        </div>
      </div>
      {!rows.length && <div style={{ padding: 16, color: "#8b9bb4", fontSize: 13, fontFamily: BODY }}>No undrafted free agents signed.</div>}
      {rows.map(({ id, amount }) => {
        const p = sim.byId[id];
        return (
          <div key={id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 16px", borderTop: "1px solid #1a2438" }}>
            {(p.logoDark || p.logo) && <img src={p.logoDark || p.logo} alt="" style={{ width: 24, height: 24, objectFit: "contain", flexShrink: 0 }} />}
            <div style={{ minWidth: 0, flex: 1 }}>
              <PlayerLink p={p} style={{ display: "block", color: "#fff", fontWeight: 900, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nameOf(p)}</PlayerLink>
              <div style={{ color: "#8b9bb4", fontSize: 11, fontFamily: BODY, fontWeight: 700 }}>{p.Position} · {p.School} · No. {p.rank} on the board</div>
            </div>
            <span style={{ color: "#fff", fontWeight: 900, fontSize: 15, fontVariantNumeric: "tabular-nums" }}>{money(amount)}</span>
          </div>
        );
      })}
    </div>
  );
}
