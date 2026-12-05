// src/components/profileHub/PlusSlides.jsx
//
// Profile → Plus: We-Draft+ as a slideable presentation (user, 2026-12-05:
// "less of a list and more of a slideable presentation that demonstrates
// features"). Each slide: a small drawn demo of the feature + a headline and
// a line or two. Swipe / drag, the arrows, the dots or ← → move between them.
// The demos are illustrations (CSS, placeholder bars), not real players.
import { useCallback, useEffect, useRef, useState } from "react";

const NAVY = "#0b2545";
const INK = "#0f1b2d";
const GOLD = "#f6a21d";
const GREEN = "#4ade80";
const RED = "#f87171";
const DIM = "rgba(255,255,255,.55)";
const BODY = "Arial, sans-serif";

// ── Demo pieces ──
const Bar = ({ w = "60%", h = 8, c = "rgba(255,255,255,.18)", style }) => <div style={{ width: w, height: h, borderRadius: 4, background: c, ...style }} />;
const Pill = ({ children, bg = GOLD, fg = NAVY, style }) => (
  <span style={{ display: "inline-flex", alignItems: "center", padding: "3px 9px", borderRadius: 999, background: bg, color: fg, fontSize: 11, fontWeight: 900, letterSpacing: ".04em", whiteSpace: "nowrap", fontFamily: BODY, ...style }}>{children}</span>
);
const Panel = ({ children, style }) => <div style={{ background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 10, padding: 10, ...style }}>{children}</div>;
const Face = ({ size = 26, c = "rgba(255,255,255,.22)" }) => <div style={{ width: size, height: size, borderRadius: "50%", background: c, flexShrink: 0 }} />;
const Row = ({ children, on, style }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 7, background: on ? "rgba(246,162,29,.16)" : "transparent", border: on ? `1px solid ${GOLD}` : "1px solid transparent", ...style }}>{children}</div>
);
const Label = ({ children, c = DIM }) => <span style={{ fontFamily: BODY, fontSize: 10.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: c }}>{children}</span>;

function DemoTerminal() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "0.9fr 1.4fr 0.9fr", gap: 8, height: "100%" }}>
      <Panel style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <Label>Players</Label>
        {[0, 1, 2, 3, 4].map((i) => <Row key={i} on={i === 1}><Face size={18} /><Bar w={`${70 - i * 6}%`} h={6} /></Row>)}
      </Panel>
      <Panel style={{ display: "flex", flexDirection: "column", gap: 9 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}><Face size={40} c="rgba(246,162,29,.5)" /><div style={{ flex: 1 }}><Bar w="70%" h={10} c="#fff" /><Bar w="45%" h={6} style={{ marginTop: 6 }} /></div><Pill>1st</Pill></div>
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}><Pill bg="rgba(74,222,128,.18)" fg={GREEN}>+ Hands</Pill><Pill bg="rgba(74,222,128,.18)" fg={GREEN}>+ Release</Pill><Pill bg="rgba(248,113,113,.18)" fg={RED}>− Blocking</Pill></div>
        {[92, 80, 86, 54].map((w, i) => <Bar key={i} w={`${w}%`} h={6} />)}
      </Panel>
      <Panel style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <Label>Board</Label>
        {[1, 2, 3, 4, 5].map((n) => <Row key={n} on={n === 3}><span style={{ fontFamily: BODY, fontSize: 11, fontWeight: 900, color: n === 3 ? GOLD : DIM, width: 12 }}>{n}</span><Bar w="65%" h={6} /></Row>)}
      </Panel>
    </div>
  );
}
function DemoSearch() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, height: "100%", justifyContent: "center", maxWidth: 420, margin: "0 auto", width: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#fff", borderRadius: 10, padding: "10px 14px", fontFamily: BODY, fontSize: 14, color: "#556" }}>
        <span style={{ fontSize: 16 }}>⌕</span>Search any FBS or FCS player<span style={{ width: 2, height: 16, background: GOLD, marginLeft: -6 }} />
      </div>
      {[["FBS", true], ["FCS", false], ["FCS", false]].map(([lvl, wd], i) => (
        <Panel key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px" }}>
          <Face size={28} /><div style={{ flex: 1 }}><Bar w={`${60 - i * 8}%`} h={8} c="rgba(255,255,255,.5)" /><Bar w="35%" h={6} style={{ marginTop: 5 }} /></div>
          <Pill bg="rgba(255,255,255,.12)" fg="#fff">{lvl}</Pill>{!wd && <Pill bg="transparent" fg={GOLD} style={{ border: `1px solid ${GOLD}` }}>New</Pill>}
        </Panel>
      ))}
    </div>
  );
}
function DemoGameNotes() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", justifyContent: "center" }}>
      {[["Week 9", true], ["Week 8", false]].map(([wk, open]) => (
        <Panel key={wk} style={{ padding: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Pill bg={open ? GOLD : "rgba(255,255,255,.12)"} fg={open ? NAVY : "#fff"}>{wk}</Pill>
            <div style={{ display: "flex", gap: 14, fontFamily: BODY, fontSize: 12, color: "#fff" }}>
              {[["REC", "7"], ["YDS", "112"], ["TD", "2"]].map(([k, v]) => <span key={k}><span style={{ color: DIM, fontSize: 10 }}>{k} </span><b>{v}</b></span>)}
            </div>
          </div>
          {open && (
            <div style={{ marginTop: 10, background: "rgba(255,255,255,.95)", borderRadius: 8, padding: "10px 12px", fontFamily: BODY, fontSize: 13, lineHeight: 1.5, color: INK }}>
              Won on a slant against press in the 2nd quarter. Tracked the deep ball well — late hands on both TDs.<span style={{ display: "inline-block", width: 2, height: 14, background: GOLD, marginLeft: 2, verticalAlign: "middle" }} />
              <div style={{ textAlign: "right", fontSize: 10.5, color: "#889", marginTop: 4 }}>31 / 500 words</div>
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}
function DemoFilm() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 10, height: "100%" }}>
      <div style={{ borderRadius: 10, background: "linear-gradient(160deg, #1d5a2e, #12401f)", position: "relative", overflow: "hidden" }}>
        {[20, 40, 60, 80].map((x) => <div key={x} style={{ position: "absolute", left: `${x}%`, top: 0, bottom: 0, width: 1, background: "rgba(255,255,255,.25)" }} />)}
        <div style={{ position: "absolute", left: 12, bottom: 10, display: "flex", alignItems: "center", gap: 6 }}><span style={{ color: "#fff", fontSize: 13 }}>▶</span><Bar w={110} h={4} c="rgba(255,255,255,.4)" /></div>
      </div>
      <Panel style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 22, height: 22, borderRadius: "50%", background: GOLD, color: NAVY, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12 }}>🎙</span>
          <Label c={GOLD}>Listening</Label>
        </div>
        <div style={{ fontFamily: BODY, fontSize: 12.5, fontStyle: "italic", color: "#fff", lineHeight: 1.45 }}>“Number seven — strength, route running.”</div>
        <Pill bg="rgba(74,222,128,.18)" fg={GREEN} style={{ alignSelf: "flex-start" }}>✓ Saved: + Route running</Pill>
        <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 3 }}>
          {[7, 11, 22].map((n) => <Row key={n} on={n === 7}><span style={{ fontFamily: BODY, fontSize: 11, fontWeight: 900, color: n === 7 ? GOLD : DIM, width: 18 }}>#{n}</span><Bar w="60%" h={6} /></Row>)}
        </div>
      </Panel>
    </div>
  );
}
function DemoBoard() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, height: "100%" }}>
      <Panel style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <Label>2027 board</Label>
        {[1, 2, 3, 4, 5].map((n) => (
          <Row key={n} on={n === 2} style={n === 2 ? { transform: "translateX(8px) rotate(-1.5deg)", boxShadow: "0 8px 18px rgba(0,0,0,.4)", background: "#16345e" } : undefined}>
            <span style={{ fontFamily: BODY, fontSize: 11, fontWeight: 900, color: n === 2 ? GOLD : DIM, width: 12 }}>{n}</span><Face size={18} /><Bar w="55%" h={6} />{n === 2 && <span style={{ marginLeft: "auto", color: DIM, fontSize: 12 }}>⠿</span>}
          </Row>
        ))}
      </Panel>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {[["Sleepers", 12], ["Day 2 corners", 8], ["Small-school stars", 15]].map(([l, n]) => (
          <Panel key={l} style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px" }}>
            <span style={{ fontFamily: BODY, fontSize: 13, fontWeight: 700, color: "#fff", flex: 1 }}>{l}</span><Pill bg="rgba(255,255,255,.12)" fg="#fff">{n}</Pill>
          </Panel>
        ))}
        <Panel style={{ padding: "9px 12px", borderStyle: "dashed", fontFamily: BODY, fontSize: 13, color: GOLD, fontWeight: 700 }}>+ New list</Panel>
      </div>
    </div>
  );
}
function DemoPrint() {
  const head = (t) => (
    <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 4 }}>
      <span style={{ width: 3, height: 9, background: "#c8102e" }} />
      <span style={{ fontFamily: BODY, fontSize: 8, fontWeight: 900, letterSpacing: ".06em", color: INK }}>{t}</span>
    </div>
  );
  const line = (k, v) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontFamily: BODY, fontSize: 6.5, color: "#667", borderBottom: "1px solid #eef1f5", padding: "2px 0" }}>
      <span>{k}</span><b style={{ color: INK }}>{v}</b>
    </div>
  );
  const stop = (fill, label, sub, star) => (
    <div style={{ display: "flex", gap: 5, alignItems: "flex-start", marginBottom: 5 }}>
      <span style={{ width: 15, height: 15, borderRadius: "50%", flexShrink: 0, background: fill, boxShadow: `0 0 0 1.5px ${fill === "#fff" ? "#c9d1dd" : GOLD}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ width: 7, height: 7, borderRadius: 2, background: fill === "#fff" ? "#c9d1dd" : "rgba(255,255,255,.85)" }} />
      </span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontFamily: BODY, fontSize: 6.5, fontWeight: 900, color: INK }}>{label}</div>
        <div style={{ fontFamily: BODY, fontSize: 5.5, fontWeight: 800, color: "#8a5a00" }}>{star} {sub}</div>
      </div>
    </div>
  );
  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%" }}>
      <div style={{ width: 300, maxWidth: "100%", height: "100%", maxHeight: 250, background: "#fff", borderRadius: 4, boxShadow: "0 12px 30px rgba(0,0,0,.45)", display: "grid", gridTemplateColumns: "0.85fr 1.4fr", gap: 10, padding: 12, boxSizing: "border-box", overflow: "hidden" }}>
        <div>
          {head("MEASURABLES")}{line("HEIGHT", "6'3\"")}{line("WEIGHT", "223 lbs")}
          <div style={{ height: 6 }} />
          {head("BIO")}{line("CLASS", "2027")}{line("AGE", "21")}
          <div style={{ height: 6 }} />
          {head("CAREER PATH")}
          {stop("#bb0000", "STATE U", "National Champion", "🏆")}
          {stop("#fff", "HIGH SCHOOL", "5-Star Recruit", "⭐")}
        </div>
        <div style={{ minWidth: 0 }}>
          {head("STATS")}
          {[0, 1, 2].map((r) => (
            <div key={r} style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 3, padding: "2px 0", borderBottom: "1px solid #eef1f5" }}>
              {[0, 1, 2, 3, 4].map((c) => <Bar key={c} w="80%" h={4} c={r === 2 ? "#c8102e" : "#dde3ec"} />)}
            </div>
          ))}
          <div style={{ height: 8 }} />
          {head("MY EVALUATION")}
          <div style={{ fontFamily: "Georgia, serif", fontSize: 6.8, lineHeight: 1.45, color: "#262b33" }}>
            Bullies defensive backs with the force his size and explosiveness generate. Corners can't cope with it, and he wins without ever needing separation. Very sudden working vertically — any hesitation from a safety turns into six points.
          </div>
          <div style={{ fontFamily: BODY, fontSize: 5.5, fontWeight: 900, color: "#889", marginTop: 5, letterSpacing: ".06em" }}>— SCOUTED BY YOU</div>
        </div>
      </div>
    </div>
  );
}

// Traits-based grading: each trait rated 1–10 under its weight → a grade out of 100.
function DemoTraits() {
  const rows = [["Frame", 15, 8], ["Arm Strength", 20, 9], ["Arm Talent", 20, 8], ["Athleticism", 15, 7], ["Instincts", 15, 9], ["Processing", 15, 8]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 14, height: "100%", alignItems: "center" }}>
      <Panel style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}><Label c="#fff">Traits · Quarterback</Label><Label>Weight</Label></div>
        {rows.map(([n, wt, r]) => (
          <div key={n} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontFamily: BODY, fontSize: 11, fontWeight: 700, color: "#fff", width: 82, whiteSpace: "nowrap" }}>{n}</span>
            <div style={{ display: "flex", gap: 2, flex: 1 }}>
              {Array.from({ length: 10 }, (_, i) => (
                <span key={i} style={{ flex: 1, height: 12, borderRadius: 3, background: i + 1 === r ? GOLD : i < r ? "rgba(246,162,29,.35)" : "rgba(255,255,255,.08)" }} />
              ))}
            </div>
            <span style={{ fontFamily: BODY, fontSize: 10.5, color: DIM, width: 26, textAlign: "right" }}>{wt}%</span>
          </div>
        ))}
      </Panel>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 58, fontWeight: 900, lineHeight: 0.9, color: GREEN }}>82</div>
        <div style={{ fontFamily: BODY, fontSize: 11, color: DIM, marginTop: 4 }}>out of 100</div>
        <Pill style={{ marginTop: 10 }}>Late 1st</Pill>
      </div>
    </div>
  );
}

// His grade over time, stock-chart style, with named archives.
function DemoGradeChart() {
  const pts = [[0, 4, "Preseason"], [32, 4, ""], [58, 3, "Midseason"], [82, 2, "Combine"], [100, 1, "Now"]];
  const X = (v) => 30 + v * 3.2; const Y = (g) => 30 + (g - 1) * 34;
  const d = pts.map(([v, g], i) => (i === 0 ? `M${X(v)},${Y(g)}` : `H${X(v)}V${Y(g)}`)).join("");
  return (
    <Panel style={{ height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Label c="#fff">My grade over time</Label>
        <span style={{ fontFamily: BODY, fontSize: 12, fontWeight: 800, color: GREEN }}>▲ Up 3 spots</span>
      </div>
      <svg viewBox="0 0 370 150" style={{ width: "100%", flex: 1, marginTop: 6 }} aria-hidden="true">
        <defs><linearGradient id="wdDemoArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={GREEN} stopOpacity=".25" /><stop offset="100%" stopColor={GREEN} stopOpacity="0" /></linearGradient></defs>
        {[1, 2, 3, 4].map((g) => <line key={g} x1="30" x2="350" y1={Y(g)} y2={Y(g)} stroke="rgba(255,255,255,.08)" />)}
        <path d={`${d}V${Y(4) + 10}H${X(0)}Z`} fill="url(#wdDemoArea)" />
        <path d={d} fill="none" stroke={GREEN} strokeWidth="2.5" />
        {pts.filter((p) => p[2]).map(([v, g, n]) => (
          <g key={n}>
            <circle cx={X(v)} cy={Y(g)} r={n === "Now" ? 6 : 4.5} fill={n === "Now" ? GREEN : "#13325c"} stroke={GREEN} strokeWidth="2" />
            <text x={X(v)} y={Y(g) - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff" fontFamily={BODY}>{n}</text>
          </g>
        ))}
      </svg>
    </Panel>
  );
}

const SLIDES = [
  { kicker: "Your Whiteboard", title: "Built around your whiteboard.", text: "We-Draft Plus is built around your whiteboard, making it easier to manage your evaluations as you watch more film.", Demo: DemoBoard },
  { kicker: "Custom grading", title: "Grade your way.", text: "Stick with We-Draft Classic, or rate each position's key traits from 1 to 10 under weights you set and get a grade out of 100 — or just give every player a score. Build your own system for any position, keep your round grade, strengths and weaknesses, and pick up to five NFL fits.", Demo: DemoTraits },
  { kicker: "The Scouting Terminal", title: "Your whole operation on one screen.", text: "Your players on the left, your evaluation in the middle and your board on the right. Search, grade and move players without ever leaving the page.", Demo: DemoTerminal },
  { kicker: "Every college player", title: "Scout anyone. Not just the names everyone knows.", text: "Search every FBS and FCS player. Evaluate a player before he's on the radar, and when he's added to We-Draft.com your evaluation goes with him.", Demo: DemoSearch },
  { kicker: "Game-by-game notes", title: "Write it down while it's fresh.", text: "Up to 500 words on every game, with his box score right next to your note. By December you'll have a whole season's worth of notes on him.", Demo: DemoGameNotes },
  { kicker: "The Film Assistant", title: "Keep your eyes on the film.", text: "Film Assistant lets you evaluate players while you are watching film. Use the voice feature so you never have to take your eyes off of film.", Demo: DemoFilm },
  { kicker: "Print your evaluations", title: "Your scouting report, on paper.", text: "Print any player as a full page: measurables, bio, career path, his stats and your evaluation. Edit the page before it prints, print one player or a whole binder, or save it as a PDF.", Demo: DemoPrint },
  { kicker: "Archives", title: "Watch your opinion change.", text: "Archive your evaluation as often as you like and name each one — Preseason, Midseason, After the combine. A chart shows how your grade on him moved, right up to where it stands now.", Demo: DemoGradeChart },
];

export default function PlusSlides({ isMobile }) {
  const [i, setI] = useState(0);
  const [drag, setDrag] = useState(0);
  const start = useRef(null);
  const wrap = useRef(null);
  const n = SLIDES.length;
  const go = useCallback((k) => setI(Math.max(0, Math.min(n - 1, k))), [n]);

  useEffect(() => {
    const el = wrap.current;
    const onKey = (e) => {
      if (!el || !el.contains(document.activeElement)) return;
      if (e.key === "ArrowRight") go(i + 1);
      if (e.key === "ArrowLeft") go(i - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, go]);

  const down = (e) => { start.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; };
  const move = (e) => {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY - start.current.y)) {
      e.currentTarget.setPointerCapture?.(start.current.id);
      setDrag(dx);
    }
  };
  const up = () => {
    if (start.current && Math.abs(drag) > 60) go(i + (drag < 0 ? 1 : -1));
    start.current = null; setDrag(0);
  };

  const arrow = (dir) => {
    const off = dir < 0 ? i === 0 : i === n - 1;
    return (
      <button type="button" aria-label={dir < 0 ? "Previous" : "Next"} disabled={off} onClick={() => go(i + dir)}
        style={{ width: 40, height: 40, borderRadius: "50%", border: `2px solid ${off ? "rgba(11,37,69,.15)" : NAVY}`, background: off ? "transparent" : NAVY, color: off ? "rgba(11,37,69,.3)" : "#fff", fontSize: 18, fontWeight: 900, cursor: off ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {dir < 0 ? "‹" : "›"}
      </button>
    );
  };

  return (
    <div ref={wrap} tabIndex={0} aria-roledescription="carousel" aria-label="What's in We-Draft+" style={{ outline: "none" }}>
      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ overflow: "hidden", borderRadius: 18, touchAction: "pan-y", userSelect: drag ? "none" : undefined, cursor: drag ? "grabbing" : "grab", boxShadow: "0 10px 30px rgba(11,37,69,.2)" }}>
        <div style={{ display: "flex", transform: `translateX(calc(${-i * 100}% + ${drag}px))`, transition: drag ? "none" : "transform .45s cubic-bezier(.2,.8,.2,1)" }}>
          {SLIDES.map(({ kicker, title, text, Demo }, k) => (
            <div key={kicker} role="group" aria-roledescription="slide" aria-label={`${k + 1} of ${n}`} aria-hidden={k !== i}
              style={{ flex: "0 0 100%", boxSizing: "border-box", background: `linear-gradient(140deg, ${INK} 0%, #13325c 100%)`, color: "#fff",
                display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1.15fr", gap: isMobile ? 18 : 30, padding: isMobile ? "22px 18px 24px" : "34px 36px", minHeight: isMobile ? 470 : 330, alignItems: "center" }}>
              <div style={{ order: isMobile ? 2 : 1 }}>
                <div style={{ fontFamily: BODY, fontSize: 12, fontWeight: 900, letterSpacing: ".14em", textTransform: "uppercase", color: GOLD }}>{String(k + 1).padStart(2, "0")} · {kicker}</div>
                <div style={{ fontSize: isMobile ? 25 : 31, fontWeight: 900, lineHeight: 1.08, marginTop: 10 }}>{title}</div>
                <div style={{ fontFamily: BODY, fontSize: isMobile ? 14.5 : 15.5, lineHeight: 1.6, color: "rgba(255,255,255,.78)", marginTop: 12 }}>{text}</div>
              </div>
              <div style={{ order: isMobile ? 1 : 2, height: isMobile ? 210 : 250, pointerEvents: "none" }}><Demo /></div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14 }}>
        {arrow(-1)}
        <div style={{ flex: 1, display: "flex", justifyContent: "center", gap: 7 }}>
          {SLIDES.map((s, k) => (
            <button key={s.kicker} type="button" aria-label={`Slide ${k + 1}: ${s.kicker}`} onClick={() => go(k)}
              style={{ width: k === i ? 26 : 9, height: 9, borderRadius: 999, border: "none", padding: 0, background: k === i ? GOLD : "rgba(11,37,69,.2)", cursor: "pointer", transition: "width .3s" }} />
          ))}
        </div>
        {arrow(1)}
      </div>
    </div>
  );
}
