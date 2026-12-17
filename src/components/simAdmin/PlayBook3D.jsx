// src/components/simAdmin/PlayBook3D.jsx — the 3D drive sim's play call (user, 2026-12-16: "it should have a play
// selection menu and down and distance. plays can be picked different ways. the play view shows the play and then
// user can change formation from the play art. there is also a formation tab where you go formation by formation …
// closer to what we have in Draft Sim in terms of vibe").
//
//   Plays       every play in the book (filter runs / passes / play action, or search) → the Play view
//   Formations  formation by formation, that formation's plays → the Play view (or ⚡ to call it straight away)
//   Play view   the play's art, big; ◀ ▶ on the art (or the chips) switch the formation; CALL IT (Enter)
// Down & distance, the spot and the drive up top, the last play's result under it; defense + variance at the bottom.
// Cards are drawn by playArt.js drawArtCard (the 2D sim's routes and blocks, styled as play art). Draft Sim look: ink cards, Bebas, gold.
import { useEffect, useMemo, useRef, useState } from "react";
import { SimEngine } from "../../sim/engine";
import { OFFENSE_PLAYS, FORMATIONS, FRONTS, COVERAGES, coveragesFor } from "../../sim/playbook";
import { LOS } from "../../sim/field";
import { drawArtCard } from "./playArt";
import { fixCall, defenseLabel } from "./PlayCall";

export const GOLD = "#f6a21d", BLUE = "#0055a5", INK = "#0e1626", LINE = "#1d2a44", MUTED = "#8b9bb4", SOFT = "#c9d4e5";
export const BEBAS = "'Bebas Neue', 'Arial Black', Arial, sans-serif";
const BODY = "Arial, sans-serif";
export const SIM3D_CSS = `
@import url("https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap");
.pb3-card{background:#0a1120;border:1px solid ${LINE};border-radius:14px;padding:8px;cursor:pointer;text-align:left;color:#fff;transition:transform .12s,border-color .12s,box-shadow .12s;position:relative}
.pb3-card:hover{transform:translateY(-2px);border-color:${GOLD};box-shadow:0 10px 26px rgba(246,162,29,.18)}
.pb3-seg{display:inline-flex;background:#0a1120;border:1px solid ${LINE};border-radius:999px;padding:4px;gap:2px}
.pb3-seg button{border:0;background:none;color:${SOFT};font:900 12px ${BODY};letter-spacing:.08em;text-transform:uppercase;padding:8px 14px;border-radius:999px;cursor:pointer}
.pb3-seg button.on{background:${GOLD};color:#111}
.pb3-go{position:relative;overflow:hidden;border:0;cursor:pointer;font:900 18px ${BODY};letter-spacing:.08em;text-transform:uppercase;border-radius:14px;
  padding:14px 30px;background:linear-gradient(180deg,#ffc35a,${GOLD});color:#111;box-shadow:0 12px 30px rgba(246,162,29,.35),inset 0 1px 0 rgba(255,255,255,.4);
  animation:pb3Glow 2.4s ease-in-out infinite;transition:transform .15s}
.pb3-go:hover{transform:translateY(-2px) scale(1.02)}
.pb3-go::after{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.5) 50%,transparent 65%);transform:translateX(-120%);transition:transform .7s ease}
.pb3-go:hover::after{transform:translateX(120%)}
@keyframes pb3Glow{0%,100%{box-shadow:0 12px 30px rgba(246,162,29,.35),inset 0 1px 0 rgba(255,255,255,.4)}50%{box-shadow:0 16px 42px rgba(246,162,29,.6),inset 0 1px 0 rgba(255,255,255,.4)}}
.pb3-fade{animation:pb3In .25s ease both}
@keyframes pb3In{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.pb3-scroll{scrollbar-width:thin;scrollbar-color:rgba(245,166,35,.55) transparent}
.pb3-chip{border:1px solid ${LINE};background:#0a1120;color:${SOFT};border-radius:999px;padding:6px 12px;font:900 11px ${BODY};letter-spacing:.06em;text-transform:uppercase;cursor:pointer}
.pb3-chip.on{border-color:${GOLD};color:${GOLD};background:rgba(246,162,29,.12)}
.pb3-arrow{position:absolute;top:50%;transform:translateY(-50%);width:42px;height:42px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(10,17,32,.8);color:#fff;font:900 18px ${BODY};cursor:pointer}
.pb3-arrow:hover{border-color:${GOLD};color:${GOLD}}
`;

const TAG = (p) => (p.fake ? ["PLAY ACTION", "#f472b6"] : p.type === "run" ? ["RUN", "#4ade80"] : ["PASS", "#60a5fa"]);
const kind = (p) => (p.fake ? "pa" : p.type);

// One play card: the 2D sim's play art for that formation
function Art({ formation, play, W, H, style }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = W * dpr; c.height = H * dpr; c.style.width = `${W}px`; c.style.height = `${H}px`;
    try {
      const e = new SimEngine({ formation, play, front: "4-3", coverage: "cover3", ballOn: LOS, lineToGain: LOS + 10 });
      drawArtCard(c.getContext("2d"), e, W, H, dpr);
    } catch (err) { /* a play / formation pair the engine can't build */ }
  }, [formation, play, W, H]);
  return <canvas ref={ref} style={{ display: "block", borderRadius: 10, ...style }} />;
}

function Card({ formation, play, onOpen, onCall }) {
  const p = OFFENSE_PLAYS[play]; const [tag, color] = TAG(p);
  return (
    <div className="pb3-card pb3-fade" onClick={() => onOpen(play, formation)}>
      <Art formation={formation} play={play} W={196} H={124} />
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6 }}>
        <span style={{ fontFamily: BEBAS, fontSize: 22, letterSpacing: ".03em", lineHeight: 1 }}>{p.label}</span>
        <span style={{ font: `900 10px ${BODY}`, letterSpacing: ".1em", color, marginLeft: "auto" }}>{tag}</span>
      </div>
      <div style={{ font: `700 11px ${BODY}`, color: MUTED }}>{(FORMATIONS[formation] || {}).label || formation}</div>
      {onCall && <button title="Call it now" onClick={(ev) => { ev.stopPropagation(); onCall(play, formation); }}
        style={{ position: "absolute", top: 12, right: 12, border: 0, borderRadius: 999, background: GOLD, color: "#111", font: `900 11px ${BODY}`, padding: "4px 9px", cursor: "pointer", letterSpacing: ".06em" }}>⚡ CALL</button>}
    </div>
  );
}

export default function PlayBook3D({ call, onCall, onClose, drive, last, end, onSettings }) {
  const [tab, setTab] = useState("plays");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const forms = Object.keys(FORMATIONS);
  const [form, setForm] = useState(() => (forms.includes(call.formation) ? call.formation : forms[0]));
  const [view, setView] = useState(null);           // { play, formation } — the Play view
  const plays = useMemo(() => Object.keys(OFFENSE_PLAYS).filter((k) => {
    const p = OFFENSE_PLAYS[k];
    if (filter !== "all" && kind(p) !== filter) return false;
    return !q.trim() || p.label.toLowerCase().includes(q.trim().toLowerCase());
  }), [filter, q]);
  const call1 = (play, formation) => onCall(fixCall({ ...call, play, formation }));
  const open = (play, formation) => setView({ play, formation: OFFENSE_PLAYS[play].formations.includes(formation) ? formation : OFFENSE_PLAYS[play].formations[0] });
  const cycle = (d) => setView((v) => { const fs = OFFENSE_PLAYS[v.play].formations; const i = fs.indexOf(v.formation); return { ...v, formation: fs[(i + d + fs.length) % fs.length] }; });
  // keys: Enter calls the play on view, Esc backs out (or keeps the current call), ← → switch its formation
  const keyRef = useRef(null);
  keyRef.current = (ev) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test((ev.target && ev.target.tagName) || "")) return;
    if (ev.key === "Escape") { ev.preventDefault(); if (view) setView(null); else if (onClose) onClose(); }
    else if (view && ev.key === "Enter") { ev.preventDefault(); call1(view.play, view.formation); }
    else if (view && (ev.key === "ArrowLeft" || ev.key === "ArrowRight")) { ev.preventDefault(); cycle(ev.key === "ArrowLeft" ? -1 : 1); }
  };
  useEffect(() => { const h = (ev) => keyRef.current(ev); window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true); }, []);

  const head = (
    <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
      {drive ? (
        <>
          <div style={{ fontFamily: BEBAS, fontSize: 46, color: GOLD, lineHeight: 0.9, letterSpacing: ".02em" }}>{drive.down}</div>
          <div style={{ display: "grid", gap: 2 }}>
            <span style={{ font: `900 11px ${BODY}`, letterSpacing: ".16em", color: MUTED, textTransform: "uppercase" }}>Ball on</span>
            <span style={{ fontFamily: BEBAS, fontSize: 26, color: "#fff", lineHeight: 1 }}>{drive.spot}</span>
          </div>
          <div style={{ display: "grid", gap: 2 }}>
            <span style={{ font: `900 11px ${BODY}`, letterSpacing: ".16em", color: MUTED, textTransform: "uppercase" }}>Drive {drive.n}</span>
            <span style={{ fontFamily: BEBAS, fontSize: 26, color: "#fff", lineHeight: 1 }}>{drive.score ? `${drive.score.td} TD · ${drive.score.turnovers} TO` : ""}</span>
          </div>
        </>
      ) : <div style={{ fontFamily: BEBAS, fontSize: 40, color: GOLD, lineHeight: 0.9 }}>Free play</div>}
      <div style={{ flex: 1 }} />
      {onClose && <button className="pb3-chip" onClick={onClose}>Keep {OFFENSE_PLAYS[call.play].label} · Esc</button>}
    </div>
  );

  return (
    <div className="pb3-scroll" style={{ position: "absolute", inset: 0, zIndex: 6, overflowY: "auto", padding: "16px 20px", boxSizing: "border-box",
      background: "radial-gradient(ellipse at top, rgba(0,85,165,.35), rgba(5,10,22,.96) 60%)", backdropFilter: "blur(3px)", fontFamily: BODY, color: "#fff" }}>
      <style>{SIM3D_CSS}</style>
      {head}
      {end ? (
        <div className="pb3-fade" style={{ marginTop: 10, padding: "10px 14px", borderRadius: 12, background: end.kind === "td" ? "rgba(74,222,128,.14)" : "rgba(248,113,113,.12)", border: `1px solid ${end.kind === "td" ? "#4ade80" : "#f87171"}` }}>
          <span style={{ fontFamily: BEBAS, fontSize: 24, letterSpacing: ".03em" }}>Drive {end.n} over — {end.text}</span>
          <span style={{ color: SOFT, marginLeft: 10, fontSize: 13 }}>{end.summary} · new drive from your own 25</span>
        </div>
      ) : last ? (
        <div className="pb3-fade" style={{ marginTop: 8, fontSize: 13, color: SOFT }}>
          Last play: <b style={{ color: "#fff" }}>{last.call}</b>{last.def ? <> vs <b style={{ color: "#fff" }}>{last.def}</b></> : null} — <span style={{ color: GOLD, fontWeight: 900 }}>{last.text}</span>
          {last.throwNote && <span style={{ color: MUTED }}> · {last.throwNote}</span>}
        </div>
      ) : null}

      {view ? (
        <PlayView view={view} onBack={() => setView(null)} onCycle={cycle} onPick={(f) => setView((v) => ({ ...v, formation: f }))} onCall={() => call1(view.play, view.formation)} />
      ) : (
        <>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
            <div className="pb3-seg">
              <button className={tab === "plays" ? "on" : ""} onClick={() => setTab("plays")}>Plays</button>
              <button className={tab === "forms" ? "on" : ""} onClick={() => setTab("forms")}>Formations</button>
            </div>
            {tab === "plays" && (
              <>
                <div className="pb3-seg">
                  {[["all", "All"], ["run", "Runs"], ["pass", "Passes"], ["pa", "Play action"]].map(([k, l]) => <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>)}
                </div>
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search plays…" autoComplete="off"
                  style={{ background: "#0a1120", border: `1px solid ${LINE}`, borderRadius: 999, color: "#fff", padding: "9px 14px", font: `700 13px ${BODY}`, minWidth: 180 }} />
              </>
            )}
          </div>
          {tab === "plays" ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(214px, 1fr))", gap: 12, marginTop: 14 }}>
              {plays.map((k) => <Card key={k} play={k} formation={OFFENSE_PLAYS[k].formations.includes(call.formation) ? call.formation : OFFENSE_PLAYS[k].formations[0]} onOpen={open} />)}
              {!plays.length && <div style={{ color: MUTED }}>No play matches.</div>}
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "190px minmax(0,1fr)", gap: 14, marginTop: 14, alignItems: "start" }}>
              <div style={{ display: "grid", gap: 4, background: INK, border: `1px solid ${LINE}`, borderRadius: 14, padding: 8 }}>
                {forms.map((f) => {
                  const n = Object.values(OFFENSE_PLAYS).filter((p) => p.formations.includes(f)).length;
                  return (
                    <button key={f} onClick={() => setForm(f)} style={{ textAlign: "left", border: 0, borderRadius: 10, padding: "8px 10px", cursor: "pointer",
                      background: f === form ? "rgba(246,162,29,.14)" : "transparent", color: f === form ? GOLD : "#fff", display: "flex", alignItems: "center" }}>
                      <span style={{ fontFamily: BEBAS, fontSize: 20, letterSpacing: ".03em" }}>{FORMATIONS[f].label}</span>
                      <span style={{ marginLeft: "auto", font: `900 11px ${BODY}`, color: MUTED }}>{n}</span>
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(214px, 1fr))", gap: 12 }}>
                {Object.keys(OFFENSE_PLAYS).filter((k) => OFFENSE_PLAYS[k].formations.includes(form)).map((k) => <Card key={`${form}:${k}`} play={k} formation={form} onOpen={open} onCall={call1} />)}
              </div>
            </div>
          )}
        </>
      )}
      {onSettings && <DefenseBar call={call} onChange={onSettings} />}
    </div>
  );
}

function PlayView({ view, onBack, onCycle, onPick, onCall }) {
  const p = OFFENSE_PLAYS[view.play]; const [tag, color] = TAG(p);
  const fs = p.formations;
  return (
    <div className="pb3-fade" style={{ marginTop: 14, display: "grid", gap: 12, justifyItems: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, width: "min(760px, 100%)" }}>
        <button className="pb3-chip" onClick={onBack}>◀ Plays</button>
        <span style={{ fontFamily: BEBAS, fontSize: 40, lineHeight: 1, letterSpacing: ".02em" }}>{p.label}</span>
        <span style={{ font: `900 12px ${BODY}`, letterSpacing: ".12em", color }}>{tag}</span>
      </div>
      <div style={{ position: "relative", padding: 10, background: INK, border: `1px solid ${LINE}`, borderRadius: 18, boxShadow: "0 18px 50px rgba(0,0,0,.45)" }}>
        <Art formation={view.formation} play={view.play} W={720} H={380} style={{ borderRadius: 12 }} />
        <div style={{ position: "absolute", left: 0, right: 0, top: 18, textAlign: "center", pointerEvents: "none" }}>
          <span style={{ background: "rgba(10,17,32,.85)", border: `1px solid ${GOLD}`, borderRadius: 999, padding: "4px 14px", fontFamily: BEBAS, fontSize: 22, color: GOLD, letterSpacing: ".04em" }}>
            {(FORMATIONS[view.formation] || {}).label || view.formation}{fs.length > 1 ? `  ·  ${fs.indexOf(view.formation) + 1}/${fs.length}` : ""}
          </span>
        </div>
        {fs.length > 1 && <>
          <button className="pb3-arrow" style={{ left: 18 }} title="Previous formation (←)" onClick={() => onCycle(-1)}>◀</button>
          <button className="pb3-arrow" style={{ right: 18 }} title="Next formation (→)" onClick={() => onCycle(1)}>▶</button>
        </>}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
        {fs.map((f) => <button key={f} className={`pb3-chip${f === view.formation ? " on" : ""}`} onClick={() => onPick(f)}>{FORMATIONS[f].label}</button>)}
      </div>
      <button className="pb3-go" onClick={onCall}>Call it ▸ <span style={{ font: `700 11px ${BODY}`, opacity: 0.7, marginLeft: 6 }}>Enter</span></button>
    </div>
  );
}

function DefenseBar({ call, onChange }) {
  const set = (patch) => onChange(fixCall({ ...call, ...patch }));
  const sel = { background: "#0a1120", color: "#fff", border: `1px solid ${LINE}`, borderRadius: 999, padding: "6px 10px", font: `700 12px ${BODY}` };
  return (
    <div style={{ marginTop: 18, paddingTop: 12, borderTop: `1px solid ${LINE}`, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ font: `900 11px ${BODY}`, letterSpacing: ".16em", color: MUTED, textTransform: "uppercase" }}>Defense</span>
      <button className={`pb3-chip${call.defense === "random" ? " on" : ""}`} onClick={() => set({ defense: "random" })}>Random each snap</button>
      <button className={`pb3-chip${call.defense !== "random" ? " on" : ""}`} onClick={() => set({ defense: "pick" })}>Pick</button>
      {call.defense !== "random" && <>
        <select style={sel} value={call.front} onChange={(e) => set({ front: e.target.value })}>{Object.entries(FRONTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select style={sel} value={call.coverage} onChange={(e) => set({ coverage: e.target.value })}>{coveragesFor(call.front).map((k) => <option key={k} value={k}>{COVERAGES[k]}</option>)}</select>
      </>}
      {call.defense !== "random" && <span style={{ color: MUTED, fontSize: 12 }}>{defenseLabel(call)}</span>}
      <button className={`pb3-chip${call.variance ? " on" : ""}`} style={{ marginLeft: "auto" }} onClick={() => set({ variance: !call.variance })} title="Each player's form on the day">Variance {call.variance ? "on" : "off"}</button>
    </div>
  );
}
