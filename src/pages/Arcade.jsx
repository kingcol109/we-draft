// src/pages/Arcade.jsx — /arcade (ADMIN ONLY for now): every Prospect Sim minigame on its own, to play and tune
// (user 2026-12-19: "we are going to offer these games as standalone products on /arcade. set it up so i can play
// them here now and work through mechanics. we will also use these to tweak actual football sim gameplay").
//
// Two kinds: the athletic tests (Minigames.jsx — the 40, the 3-cone, the shuttle, the bench) and the position games
// in the 3D sim (src/sim/drills: GAMES — one entry each, grouped by position). Pick a game, set his rating and the
// other side's level, play rep after rep; the rep log keeps the win rate, and SIM 50 runs fifty AUTO reps at the
// current settings for a quick balance read.
import { useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useIsMobile } from "../components/MockDraftKit";
import { BG, CSS, H, label, GOLD, GOOD, BAD, MUTED, SOFT, LINE, BODY, BEBAS, Panel, Btn, MobileCtx } from "../components/prospectSim/ui";
import { FieldDrill } from "../components/prospectSim/FieldDrill";
import { StrideGame, CutsGame, BenchGame } from "../components/prospectSim/Minigames";
import { GAMES, sideOf, autoRep } from "../sim/drills/positionDrills";
import { newRun, POSITIONS } from "../utils/prospectSim/core";

const ATHLETIC = [
  { id: "forty", title: "40-YARD DASH", blurb: "Alternate ← → (or the pads) on the beat. Every stride counts.", pos: ["WR"], test: true },
  { id: "cone", title: "3-CONE DRILL", blurb: "Time the cut at every cone.", pos: ["WR"], test: true },
  { id: "shuttle", title: "SHORT SHUTTLE", blurb: "Two cuts. Plant and go.", pos: ["WR"], test: true },
  { id: "bench", title: "BENCH PRESS", blurb: "225 pounds. How many?", pos: ["WR"], test: true },
];
const GROUPS = [
  { key: "QB", label: "Quarterbacks", pos: ["QB"] },
  { key: "RB", label: "Running Backs", pos: ["RB"] },
  { key: "WR", label: "Receivers", pos: ["WR", "TE"] },
  { key: "OL", label: "Offensive Line", pos: ["OT", "OG", "C"] },
  { key: "DL", label: "Defensive Line", pos: ["EDGE", "DL"] },
  { key: "LB", label: "Linebackers", pos: ["LB"] },
  { key: "DB", label: "Defensive Backs", pos: ["CB", "S"] },
];
const gamesOfGroup = (g) => Object.values(GAMES).filter((x) => x.arcade !== false && x.pos.some((p) => g.pos.includes(p)));

// A Prospect Sim run (the athletic games take one): every rating at `v`.
function fakeRun(pos, v, seed) {
  const p = POSITIONS[pos];
  const run = newRun({ seed, player: { first: "Arcade", last: "Player", pos, school: "We-Draft U", height: Math.round((p.height[0] + p.height[1]) / 2), weight: Math.round((p.weight[0] + p.weight[1]) / 2) }, storyline: "steady" });
  return { ...run, ratings: Object.fromEntries(Object.keys(run.ratings).map((k) => [k, v])) };
}

export default function Arcade() {
  const isMobile = useIsMobile();
  const [pick, setPick] = useState(null); // { game, athletic }
  return (
    <MobileCtx.Provider value={isMobile}>
      <Helmet><title>Arcade | We-Draft.com</title><meta name="robots" content="noindex" /></Helmet>
      <style>{CSS}</style>
      <div style={{ minHeight: "100vh", background: BG, color: "#fff", fontFamily: BODY, padding: isMobile ? "14px 12px 60px" : "26px 24px 80px" }}>
        <div style={{ maxWidth: 980, margin: "0 auto" }}>
          {pick ? <Play pick={pick} onBack={() => setPick(null)} /> : <Lobby onPick={setPick} />}
        </div>
      </div>
    </MobileCtx.Provider>
  );
}

function Lobby({ onPick }) {
  const m = useIsMobile();
  const [open, setOpen] = useState("ATHLETIC");
  const row = (key, title, blurb, tags, onClick) => (
    <button key={key} type="button" className="ps-choice" onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", padding: "12px 14px", borderRadius: 14, border: `1px solid ${LINE}`, background: "#0b1426", color: "#fff", cursor: "pointer", fontFamily: BODY }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ ...H, fontSize: 22 }}>{title}</div>
        <div style={{ color: MUTED, fontSize: 13, fontWeight: 700, marginTop: 2 }}>{blurb}</div>
      </div>
      {!m && <div style={{ color: SOFT, fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", whiteSpace: "nowrap" }}>{tags}</div>}
      <span style={{ fontFamily: BEBAS, fontSize: 20, color: GOLD }}>PLAY ▶</span>
    </button>
  );
  const section = (key, title, count, body) => (
    <Panel key={key} style={{ padding: 0, overflow: "hidden" }}>
      <button type="button" onClick={() => setOpen(open === key ? null : key)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", padding: "14px 16px", background: "transparent", border: 0, color: "#fff", cursor: "pointer", fontFamily: BODY }}>
        <span style={{ ...H, fontSize: 26 }}>{title} <span style={{ color: MUTED, fontSize: 18 }}>· {count}</span></span>
        <span style={{ fontFamily: BEBAS, fontSize: 22, color: GOLD }}>{open === key ? "−" : "+"}</span>
      </button>
      {open === key && <div style={{ display: "grid", gap: 8, padding: "0 12px 12px" }}>{body}</div>}
    </Panel>
  );
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div>
        <div style={{ ...label, color: GOLD }}>WE-DRAFT.COM · ADMIN PREVIEW</div>
        <h1 style={{ ...H, fontSize: m ? 44 : 60, lineHeight: 1 }}>ARCADE</h1>
        <div style={{ color: SOFT, fontWeight: 700, marginTop: 4 }}>Every Prospect Sim minigame on its own. Set the rating, play rep after rep, tune the feel. The position games run on the 3D Football Sim.</div>
      </div>
      {section("ATHLETIC", "Athletic testing", ATHLETIC.length, ATHLETIC.map((a) => row(a.id, a.title, a.blurb, "COMBINE", () => onPick({ athletic: a }))))}
      {GROUPS.map((g) => {
        const list = gamesOfGroup(g);
        return section(g.key, g.label, list.length, list.length ? list.map((x) => row(x.id, x.title, x.how, `${x.pos.filter((p) => g.pos.includes(p)).join(" · ")} · ${x.scheme === "mouse" ? "MOUSE" : "KEYS"}`, () => onPick({ game: x, pos: x.pos.find((p) => g.pos.includes(p)) }))) : <div style={{ color: MUTED, fontWeight: 700, padding: 8 }}>Coming soon.</div>);
      })}
    </div>
  );
}

function Play({ pick, onBack }) {
  const m = useIsMobile();
  const g = pick.game;
  const [pos, setPos] = useState(pick.pos || "WR");
  const [rating, setRating] = useState(80);
  const [level, setLevel] = useState(1);
  const [rep, setRep] = useState(1);
  const [log, setLog] = useState([]);
  const [sim, setSim] = useState(null);
  const prospect = useMemo(() => ({ pos, weight: (POSITIONS[pos]?.weight || [200, 220]).reduce((a, b) => a + b) / 2, ratings: fakeRun(pos, rating, 1).ratings }), [pos, rating]);
  const athleticRun = useMemo(() => (pick.athletic ? fakeRun(pos, rating, rep * 7 + 1) : null), [pick.athletic, pos, rating, rep]);
  const record = (r) => setLog((l) => [{ n: rep, ...r }, ...l].slice(0, 40));
  const again = () => setRep((n) => n + 1);
  const sim50 = () => {
    let w = 0, big = 0;
    const types = {};
    for (let i = 0; i < 50; i++) { const r = autoRep({ prospect, game: g.id, seed: 9000 + i, level }); if (r.win) w++; if (r.big) big++; types[r.type] = (types[r.type] || 0) + 1; }
    setSim({ w, big, types, rating, level });
  };
  const wins = log.filter((x) => x.win).length;
  const title = g ? g.title : pick.athletic.title;
  const slider = (name, value, set, min, max, step, fmt) => (
    <label style={{ display: "grid", gap: 4, minWidth: 150, flex: 1 }}>
      <span style={{ ...label, fontSize: 10 }}>{name}: <span style={{ color: "#fff" }}>{fmt(value)}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} />
    </label>
  );
  const positions = g ? g.pos : Object.keys(POSITIONS);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <Btn primary={false} onClick={onBack} style={{ width: "auto", minHeight: 38, padding: "0 14px" }}>← ARCADE</Btn>
        <h1 style={{ ...H, fontSize: m ? 32 : 40, margin: 0 }}>{title}</h1>
        {g && <span style={{ ...label, fontSize: 10 }}>{g.scheme === "mouse" ? "MOUSE GAME" : "KEYBOARD GAME"} · RISK ×{g.risk ?? 1}</span>}
      </div>
      <Panel style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ ...label, fontSize: 10 }}>POSITION</span>
          <select value={pos} onChange={(e) => setPos(e.target.value)} style={{ minHeight: 36, borderRadius: 10, background: "#0b1426", color: "#fff", border: `1px solid ${LINE}`, padding: "0 10px", fontSize: 16 }}>
            {positions.map((p) => <option key={p} value={p}>{p}{g ? ` (${sideOf(g, p) === "O" ? "offense" : "defense"})` : ""}</option>)}
          </select>
        </label>
        {slider("HIS RATINGS", rating, setRating, 50, 99, 1, (v) => v)}
        {g && slider("THE OTHER SIDE", level, setLevel, 0.8, 1.25, 0.05, (v) => `${v.toFixed(2)}× starter`)}
        {g && <Btn primary={false} onClick={sim50} style={{ width: "auto", minHeight: 38, padding: "0 14px" }}>SIM 50</Btn>}
      </Panel>
      {sim && <div style={{ color: SOFT, fontWeight: 800, fontSize: 13 }}>SIM 50 at {sim.rating} / {sim.level.toFixed(2)}×: won {sim.w} ({sim.big} big) · {Object.entries(sim.types).map(([k, v]) => `${k} ${v}`).join(" · ")}</div>}
      <Panel>
        {g ? (
          <FieldDrill key={`${g.id}-${pos}-${rep}-${rating}-${level}`} prospect={prospect} game={g.id} seed={rep * 101 + 7} level={level} label={`REP ${rep}`} doneDelay={null} onDone={record} />
        ) : (
          <div key={`${pick.athletic.id}-${rep}`}>
            {pick.athletic.id === "forty" && <StrideGame game={athleticRun} onDone={(r) => record({ win: (r.exec ?? 0) >= 0.6, text: r.note || "" })} />}
            {(pick.athletic.id === "cone" || pick.athletic.id === "shuttle") && <CutsGame game={athleticRun} course={pick.athletic.id} onDone={(r) => record({ win: (r.exec ?? 0) >= 0.6, text: r.note || "" })} />}
            {pick.athletic.id === "bench" && <BenchGame game={athleticRun} onDone={(r) => record({ win: (r.exec ?? 0) >= 0.6, text: r.note || "" })} />}
          </div>
        )}
        <Btn style={{ marginTop: 12 }} onClick={again}>AGAIN ↻</Btn>
      </Panel>
      {log.length > 0 && (
        <Panel>
          <div style={{ ...label, marginBottom: 6 }}>REP LOG · {wins} OF {log.length} WON</div>
          {log.map((x) => (
            <div key={x.n} style={{ display: "flex", gap: 10, padding: "6px 0", borderTop: `1px solid ${LINE}`, fontWeight: 800, fontSize: 14 }}>
              <span style={{ color: MUTED, width: 54 }}>REP {x.n}</span>
              <span style={{ color: x.win ? GOOD : BAD, width: 44 }}>{x.win ? "WON" : "LOST"}</span>
              <span style={{ color: SOFT }}>{x.text}</span>
            </div>
          ))}
        </Panel>
      )}
    </div>
  );
}
