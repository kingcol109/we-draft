// src/hoops/HoopsSim.jsx — /hoops/draftsim, on football's Draft Sim.
//
// Set up → the lottery, drawn live → the draft on the same broadcast football
// uses (pages/DraftSim.jsx LiveSim), fed by lib/simData.js. Nothing's saved.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { fetchOrderConfig, fetchStandings, myBoardOrder, useHoops } from "./lib/data";
import { GRADE_SCALE, MAIN_CLASS, NBA_TEAMS, NEXT_CLASS, TEAM } from "./lib/constants";
import { orderPlayers, rankPlayers } from "./lib/board";
import { buildPicks, drawLottery, lotteryField, mulberry32, pickKey, slotsOf } from "./lib/draftOrder";
import { settled2027 } from "./lib/pickRules";
import { HOOPS_TRADES, SIM_ORANGE, headshotsOf, hoopsSimData } from "./lib/simData";
import { Column, LiveSim, SimFrame } from "../pages/DraftSim";
import { DEFAULT_SPEED, SPEEDS } from "../components/draftSim/useDraftSim";
import { setHeadshotUrls } from "../components/draftSim/simHeadshots";
import { CPU_TRADES, DEFAULT_VARIANCE, VARIANCE } from "../utils/draftSim/engine";
import { textOn } from "../utils/teamColors";
import LoadingSpinner from "../components/LoadingSpinner";
import { useIsMobile } from "../components/MockDraftKit";

const FONT = "'Arial Black', Arial, sans-serif";
const BODY = "Arial, sans-serif";
const MUTED = "#8b9bb4";
const PANEL = { background: "#0e1626", border: "1px solid #1f2b42", borderRadius: 16 };
const ACCENT = { "--wd-sim-accent": SIM_ORANGE, "--wd-sim-accent-rgb": "255, 126, 0" };
const newSeed = () => (Date.now() ^ Math.floor(Math.random() * 1e9)) | 0;
const START = { teams: [], rounds: 2, speed: DEFAULT_SPEED, order: "lottery", board: "community", cpuTrades: "normal", variance: DEFAULT_VARIANCE };
const VARIANCE_NOTES = {
  none: "Every CPU team drafts straight off the board.",
  less: "Teams mostly agree with the board, with fewer surprises.",
  normal: "Teams agree at the top and disagree more further down, like a real draft.",
  more: "Every team has its own board. Expect plenty of surprises.",
};

export default function HoopsSim() {
  const { boardFor, evalsByPlayer, uid } = useHoops();
  const isMobile = useIsMobile();
  const contentRef = useRef(null);
  const board = useMemo(() => boardFor(MAIN_CLASS), [boardFor]);
  const [order, setOrder] = useState({ status: "loading" });
  const [myOrder, setMyOrder] = useState([]);
  const [setup, setSetup] = useState(START);
  const [run, setRun] = useState(null); // { stage: "lottery" | "draft", field, lottery, owners, data, config }

  useEffect(() => {
    document.documentElement.classList.add("wd-sim-dark");
    return () => document.documentElement.classList.remove("wd-sim-dark");
  }, []);
  const load = useCallback(() => {
    setOrder({ status: "loading" });
    Promise.all([fetchStandings(), fetchOrderConfig(MAIN_CLASS), fetchOrderConfig(NEXT_CLASS)])
      .then(([standings, config, nextConfig]) => setOrder({ status: "ready", standings, config, nextConfig }))
      .catch((e) => setOrder({ status: "error", error: e.message }));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (uid) myBoardOrder(uid, MAIN_CLASS).then(setMyOrder).catch(() => {}); }, [uid]);

  // My Board: your grades over the community's, in your own order; anyone you
  // haven't graded slots in by his community grade.
  const graded = useMemo(() => Object.fromEntries(board.map((p) => [p.id, (evalsByPlayer[p.id] || []).find((e) => e.uid === uid && GRADE_SCALE[e.grade])]).filter(([, e]) => e)), [board, evalsByPlayer, uid]);
  const myCount = Object.keys(graded).length;
  const mineBoard = useMemo(() => rankPlayers(orderPlayers(board.map((p) => (graded[p.id]
    ? { ...p, mine: true, com: { ...p.com, avg: GRADE_SCALE[graded[p.id].grade], grade: graded[p.id].grade } } : p)), myOrder)), [board, graded, myOrder]);

  const start = () => {
    const seed = newSeed();
    const rng = mulberry32(seed);
    const byRecord = setup.order === "record";
    const field = lotteryField(order.standings, byRecord ? null : rng);
    const lottery = byRecord ? field.lottery.map((t) => t.abbr) : drawLottery(field.lottery, rng, order.config);
    const picks = buildPicks(lottery, field.playoffs.map((t) => t.abbr), order.config);
    const next = buildPicks(field.lottery.map((t) => t.abbr), field.playoffs.map((t) => t.abbr), { ...order.nextConfig, settled: settled2027(slotsOf(picks)) });
    setHeadshotUrls(headshotsOf(board));
    setRun({
      stage: byRecord ? "draft" : "lottery", field, lottery, owners: Object.fromEntries(picks.map((p) => [pickKey(p.round, p.original), p.team])),
      data: hoopsSimData({ year: MAIN_CLASS, board: setup.board === "mine" && myCount ? mineBoard : board, picks, next, seed }),
      config: { mode: "sim", teams: setup.teams, rounds: setup.rounds, baseRounds: setup.rounds, speed: setup.speed, chatter: "mine", board: "community", seed, cpuTrades: HOOPS_TRADES[setup.cpuTrades], variance: setup.variance, fanPull: "off" },
    });
    window.scrollTo(0, 0);
  };
  const backToSetup = () => { setRun(null); window.scrollTo(0, 0); };

  let body;
  if (!board.length) body = <Message title="The draft needs players"><Link to="/hoops/admin/add" style={{ color: SIM_ORANGE, fontWeight: 800 }}>Add {MAIN_CLASS} players</Link> to the board first.</Message>;
  else if (order.status === "loading") body = <LoadingSpinner label="Loading the draft" size={40} minHeight="50vh" />;
  else if (order.status === "error") body = <Message title="The draft order didn't load">{order.error}<br /><button type="button" onClick={load} style={{ ...chip(true), marginTop: 14 }}>Try again</button></Message>;
  else if (!run) body = <Setup setup={setup} onSetup={setSetup} onStart={start} boardSize={board.length} myCount={myCount} isMobile={isMobile} />;
  else if (run.stage === "lottery") body = <Lottery run={run} isMobile={isMobile} onSettings={backToSetup} onDone={() => { setRun({ ...run, stage: "draft" }); window.scrollTo(0, 0); }} />;

  return (
    <div style={ACCENT}>
      <SimFrame isMobile={isMobile}>
        <div data-sim-fs="" style={ACCENT}>
          {run?.stage === "draft"
            ? <LiveSim key={run.config.seed} data={run.data} config={run.config} myGrades={null} isMobile={isMobile} contentRef={contentRef}
              onRerun={start} onSettings={backToSetup} onPickTeam={backToSetup} onDone={() => {}} tabs={null}
              carryYear={null} carrying={false} prepareCarry={async () => null} onBegin={() => {}} />
            : <Column isMobile={isMobile} contentRef={contentRef} wide={run?.stage === "lottery"}>{body}</Column>}
        </div>
      </SimFrame>
    </div>
  );
}

const Message = ({ title, children }) => (
  <div style={{ ...PANEL, padding: "48px 20px", textAlign: "center", color: "#c9d4e5", fontFamily: BODY, fontSize: 14, lineHeight: 1.6 }}>
    <div style={{ color: "#fff", fontFamily: FONT, fontWeight: 900, fontSize: 20, marginBottom: 8 }}>{title}</div>{children}
  </div>
);

// ── Setup ──
const chip = (on) => ({
  border: `2px solid ${on ? SIM_ORANGE : "#24324d"}`, background: on ? SIM_ORANGE : "#0e1626", color: on ? "#fff" : "#c9d4e5",
  borderRadius: 999, padding: "7px 14px", cursor: "pointer", fontFamily: FONT, fontWeight: 900, fontSize: 12, letterSpacing: "0.05em",
});
const labelStyle = { color: "#fff", fontFamily: FONT, fontWeight: 900, fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase" };
function Choice({ label, note, options, value, onChange }) {
  return (
    <div role="group" aria-label={label}>
      <div style={{ ...labelStyle, marginBottom: 8 }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {options.map(([k, text, off]) => <button key={k} type="button" disabled={off} aria-pressed={value === k} onClick={() => onChange(k)} style={{ ...chip(value === k), opacity: off ? 0.35 : 1, cursor: off ? "not-allowed" : "pointer" }}>{text}</button>)}
      </div>
      {note && <div style={{ marginTop: 6, color: MUTED, fontSize: 12, lineHeight: 1.5, fontFamily: BODY }}>{note}</div>}
    </div>
  );
}

const SORTED = [...NBA_TEAMS].sort((a, b) => a.full.localeCompare(b.full));
function Setup({ setup, onSetup, onStart, boardSize, myCount, isMobile }) {
  const set = (k) => (v) => onSetup({ ...setup, [k]: v });
  const { teams } = setup;
  const toggle = (t) => set("teams")(teams.includes(t) ? teams.filter((x) => x !== t) : [...teams, t]);
  const mine = setup.board === "mine" && myCount > 0;
  const changed = [
    setup.order === "record" && "Order by record",
    setup.cpuTrades !== START.cpuTrades && `CPU trades ${CPU_TRADES[setup.cpuTrades].label.toLowerCase()}`,
    mine && "My Board",
    setup.variance !== START.variance && `Variance: ${VARIANCE[setup.variance].label}`,
  ].filter(Boolean);
  const [more, setMore] = useState(changed.length > 0);
  const grid = { display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 18 };
  const first = setup.order === "record" ? "" : " · Lottery First";
  return (
    <div className="wd-sim-in">
      <div style={{ textAlign: "center", margin: isMobile ? "6px 0 14px" : "14px 0 18px", color: "#fff" }}>
        <h1 style={{ fontFamily: FONT, fontSize: isMobile ? 28 : 44, lineHeight: 1.05, margin: "6px 0", textTransform: "uppercase" }}>{MAIN_CLASS} NBA Draft Simulator</h1>
        <div style={{ color: "#c9d4e5", fontSize: 14, maxWidth: 600, margin: "0 auto", lineHeight: 1.5, fontFamily: BODY }}>Draw the 16-team lottery off today&apos;s standings, then run the draft live for your team.</div>
      </div>
      <div style={{ ...PANEL, padding: isMobile ? 14 : 22 }}>
        <div style={grid}>
          <Choice label="Rounds" options={[[1, "1"], [2, "2"]]} value={setup.rounds} onChange={set("rounds")} />
          <Choice label="Speed" note={SPEEDS[setup.speed].note} options={Object.entries(SPEEDS).map(([k, v]) => [k, v.label])} value={setup.speed} onChange={set("speed")} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", margin: "18px 0 10px" }}>
          <span style={labelStyle}>Pick Your Teams</span>
          <span style={{ color: MUTED, fontSize: 12, fontFamily: BODY }}>{teams.length > 3 ? `${teams.length} teams` : teams.length ? teams.map((t) => TEAM[t].name).join(", ") : "None, so the CPU drafts for everyone"}</span>
          <span style={{ flex: 1 }} />
          <button type="button" onClick={() => set("teams")(NBA_TEAMS.map((t) => t.abbr))} style={{ ...chip(false), padding: "5px 12px", fontSize: 11 }}>All 30</button>
          <button type="button" onClick={() => set("teams")([])} style={{ ...chip(false), padding: "5px 12px", fontSize: 11 }}>Clear</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 5 : 10}, minmax(0, 1fr))`, gap: 6 }}>
          {SORTED.map((t) => {
            const on = teams.includes(t.abbr);
            return (
              <button key={t.abbr} type="button" onClick={() => toggle(t.abbr)} aria-pressed={on} aria-label={t.full} title={t.full} style={{
                display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "8px 2px", borderRadius: 12, cursor: "pointer", fontFamily: FONT,
                border: `2px solid ${on ? SIM_ORANGE : "#1f2b42"}`, background: on ? `linear-gradient(160deg, ${t.color}, #0e1626 130%)` : "#0b1322",
              }}>
                <img src={t.logoDark} alt="" style={{ width: isMobile ? 34 : 42, height: isMobile ? 34 : 42, objectFit: "contain", filter: on ? "none" : "grayscale(0.4)", opacity: on ? 1 : 0.8 }} />
                <span style={{ color: on ? "#fff" : MUTED, fontSize: 10, fontWeight: 900, letterSpacing: "0.04em" }}>{t.abbr}</span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", marginTop: 18, padding: "10px 0 0", border: "none", borderTop: "1px solid #1f2b42", background: "none", cursor: "pointer", textAlign: "left" }}>
          <span style={labelStyle}>More Options</span>
          {!more && changed.length > 0 && <span style={{ color: SIM_ORANGE, fontSize: 12, fontWeight: 800, fontFamily: BODY }}>{changed.join(" · ")}</span>}
          <span aria-hidden="true" style={{ marginLeft: "auto", color: MUTED, fontSize: 14, transform: more ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}>▾</span>
        </button>
        {more && (
          <div style={{ ...grid, marginTop: 14 }}>
            <Choice label="Draft Order" note={setup.order === "record" ? "Worst record first, with no lottery." : "A new lottery every run, off today's standings."} options={[["lottery", "Lottery"], ["record", "By Record"]]} value={setup.order} onChange={set("order")} />
            <Choice label="CPU Trades" note={{ off: "No trades between CPU teams. Offers to you still come in.", normal: "CPU teams trade now and then.", frequent: "Teams are on the phones, so expect a lot more movement." }[setup.cpuTrades]}
              options={Object.entries(CPU_TRADES).filter(([, v]) => !v.hidden).map(([k, v]) => [k, v.label])} value={setup.cpuTrades} onChange={set("cpuTrades")} />
            <Choice label="Board" note={mine ? `Your grades replace the community's. You've graded ${myCount} of ${boardSize}; everyone else uses the community grade.` : myCount ? "Every team drafts off the We-Draft.com board." : "Every team drafts off the We-Draft.com board. Grade a player to use My Board."}
              options={[["community", "We-Draft Board"], ["mine", "My Board", !myCount]]} value={mine ? "mine" : "community"} onChange={set("board")} />
            <Choice label="Board Variance" note={VARIANCE_NOTES[setup.variance]} options={Object.entries(VARIANCE).map(([k, v]) => [k, v.label])} value={setup.variance} onChange={set("variance")} />
          </div>
        )}
        {boardSize < setup.rounds * 30 && <p style={{ margin: "14px 0 0", fontSize: 13, color: "#ffcf9e", fontFamily: BODY }}>The board has {boardSize} {boardSize === 1 ? "player" : "players"}, so this draft stops after pick {boardSize}.</p>}
        <button type="button" onClick={onStart} style={{ marginTop: 20, width: "100%", border: "none", borderRadius: 14, padding: isMobile ? "15px 18px" : "18px 22px", cursor: "pointer", background: `linear-gradient(90deg, #d96500, ${SIM_ORANGE})`, color: "#fff", fontFamily: FONT, fontWeight: 900, fontSize: isMobile ? 16 : 20, letterSpacing: "0.08em", textTransform: "uppercase", boxShadow: "0 10px 30px rgba(255,126,0,0.25)" }}>
          {teams.length === 0 ? "Watch the CPU Draft" : teams.length === 1 ? `Start the ${TEAM[teams[0]].name} Draft` : `Start Draft · ${teams.length} Teams`}{isMobile ? "" : first} →
        </button>
      </div>
    </div>
  );
}

// ── The lottery ── No. 16 up to No. 1 on the sim's stage, the board filling
// in under it. Slower for the top five.
const barBtn = { border: "none", borderRadius: 999, padding: "8px 14px", cursor: "pointer", fontFamily: FONT, fontSize: 11, fontWeight: 900, letterSpacing: "0.04em", background: "#1a2438", color: "#fff", whiteSpace: "nowrap" };
const Box = ({ label, value }) => (
  <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", minWidth: 54, padding: "5px 10px", borderRadius: 8, background: "rgba(0,0,0,0.3)", color: "#fff" }}>
    <span style={{ fontSize: 9, letterSpacing: "0.14em", opacity: 0.75 }}>{label}</span><span style={{ fontSize: 17, lineHeight: 1.15 }}>{value}</span>
  </span>
);
function Lottery({ run, isMobile, onDone, onSettings }) {
  const size = run.lottery.length;
  const [shown, setShown] = useState(0);
  const done = shown >= size;
  useEffect(() => {
    if (done) return undefined;
    const t = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 1200 : shown >= size - 5 ? 2400 : 1000);
    return () => clearTimeout(t);
  }, [shown, done, size]);
  const byRecord = run.field.lottery.map((t) => t.abbr);
  const info = Object.fromEntries(run.field.lottery.map((t) => [t.abbr, t]));
  const mine = run.config.teams;
  const pick = size - shown + 1;
  const abbr = shown ? run.lottery[pick - 1] : null;
  const team = abbr && TEAM[abbr];
  const holder = abbr && run.owners[`1_${abbr}`] !== abbr ? run.owners[`1_${abbr}`] : null;
  const move = abbr ? byRecord.indexOf(abbr) - (pick - 1) : 0;
  const ink = team ? textOn(team.color, team.color2) : "#fff";
  return (
    <div className="wd-sim-in" style={{ fontFamily: FONT, fontWeight: 900 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 14px", background: "#070d18", borderRadius: 14, border: "1px solid #1f2b42", marginBottom: 12 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "#c8102e", color: "#fff", borderRadius: 6, padding: "3px 9px", fontSize: 11, letterSpacing: "0.14em" }}><span className="wd-sim-live-dot" style={{ background: "#fff" }} /> LIVE</span>
        <h1 style={{ color: "#fff", fontSize: isMobile ? 13 : 15, letterSpacing: "0.08em", flex: isMobile ? "1 1 60%" : 1 }}>{run.data.year} NBA DRAFT LOTTERY</h1>
        <button type="button" onClick={onSettings} style={barBtn}>Settings</button>
        {!done && <button type="button" onClick={() => setShown(size)} style={barBtn}>Show All</button>}
        <button type="button" onClick={onDone} style={{ ...barBtn, background: SIM_ORANGE }}>{done ? "Go to the Draft ▶" : "Skip to the Draft"}</button>
      </div>
      <section aria-live="polite" style={{ position: "relative", overflow: "hidden", height: isMobile ? 176 : 250, borderRadius: 16, backgroundColor: team?.color || "#0d2f5c", color: ink, transition: "background-color .6s ease, color .6s ease" }}>
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, backgroundColor: team?.color2 || "#0055a5", WebkitMaskImage: "linear-gradient(115deg, transparent 48%, #000 135%)", maskImage: "linear-gradient(115deg, transparent 48%, #000 135%)", transition: "background-color .6s ease" }} />
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(115deg, rgba(255,255,255,0.035) 0 2px, transparent 2px 22px)" }} />
        {team && <div key={`sweep-${pick}`} aria-hidden="true" className="wd-sim-sweep" />}
        <div key={pick} className="wd-sim-flip" style={{ position: "relative", height: "100%", boxSizing: "border-box", display: "flex", alignItems: "center", gap: isMobile ? 14 : 30, padding: isMobile ? 14 : "20px 34px" }}>
          {team ? (
            <>
              <img src={team.logoDark} alt="" style={{ width: isMobile ? 92 : 180, height: isMobile ? 92 : 180, objectFit: "contain", flexShrink: 0, filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.35))" }} />
              <div style={{ minWidth: 0 }}>
                <span style={{ display: "inline-block", background: "rgba(0,0,0,0.3)", color: "#fff", borderRadius: 6, padding: "3px 10px", fontSize: isMobile ? 11 : 13, letterSpacing: "0.16em" }}>{pick === 1 ? "THE FIRST PICK" : `PICK ${pick}`}</span>
                <div style={{ fontSize: isMobile ? 26 : 56, lineHeight: 1.05, textTransform: "uppercase", margin: isMobile ? "6px 0 8px" : "8px 0 12px" }}>{team.name}</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <Box label="RECORD" value={`${info[abbr].wins}-${info[abbr].losses}`} /><Box label="BALLS" value={info[abbr].balls} />
                  {move !== 0 && <Box label={move > 0 ? "UP" : "DOWN"} value={Math.abs(move)} />}
                  {holder && <Box label="PICK GOES TO" value={TEAM[holder].name} />}
                </div>
              </div>
            </>
          ) : (
            <div><div style={{ fontSize: isMobile ? 26 : 50, lineHeight: 1.05, textTransform: "uppercase" }}>16 teams, 37 balls</div><div style={{ marginTop: 8, fontFamily: BODY, fontWeight: 700, fontSize: isMobile ? 13 : 15 }}>The three worst records get two balls each but can&apos;t fall past No. 12.</div></div>
          )}
        </div>
      </section>
      <ol style={{ ...PANEL, listStyle: "none", margin: "12px 0 0", padding: 10, display: "grid", gap: 6, gridAutoFlow: "column", gridTemplateColumns: `repeat(${isMobile ? 2 : 4}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.ceil(size / (isMobile ? 2 : 4))}, ${isMobile ? 44 : 58}px)` }}>
        {run.lottery.map((a, i) => {
          const open = i >= size - shown;
          const to = run.owners[`1_${a}`] || a;
          const up = byRecord.indexOf(a) - i;
          const now = open && i === size - shown;
          return (
            <li key={a} style={{ display: "flex", alignItems: "center", gap: isMobile ? 7 : 11, padding: isMobile ? "0 8px" : "0 12px", borderRadius: 10, minWidth: 0, background: open ? "#121c2f" : "#0b1322", border: `1px solid ${now || (open && mine.includes(to)) ? SIM_ORANGE : "#1a2640"}` }}>
              <span style={{ width: 20, textAlign: "right", color: open ? "#fff" : "#6f7f99", fontSize: isMobile ? 12 : 15, flexShrink: 0 }}>{i + 1}</span>
              {open && (
                <>
                  <img src={TEAM[a].logoDark} alt="" className="wd-sim-pop" style={{ width: isMobile ? 26 : 38, height: isMobile ? 26 : 38, objectFit: "contain", flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0, color: "#fff", fontSize: isMobile ? 11 : 14, lineHeight: 1.15 }}>{TEAM[a].name}{to !== a && <span style={{ display: "block", color: SIM_ORANGE, fontSize: 10 }}>to {to}</span>}</span>
                  {up !== 0 && <span title={up > 0 ? `Up ${up} from their record` : `Down ${-up} from their record`} style={{ fontSize: 11, flexShrink: 0, color: up > 0 ? "#4ade80" : "#ff8a9a" }}>{up > 0 ? "▲" : "▼"}{Math.abs(up)}</span>}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
