// src/components/simAdmin/Sim3D.jsx
//
// Admin → Football Sim → 3D (user, 2026-12-15): the first 3D proof of concept. "Watch a rep" (below) or
// "Play it" yourself with the 2D sim's controls (Sim3DPlay.jsx). The 2D sim plays the rep
// (Smash out of Spread or Inside Zone Read, vs a 4-2-5 Tampa 2) and decides where everyone goes; every player is
// a plain mannequin (own art, utils/motion/scene.js) moved by the Motion Lab's tagged clips (src/sim/anim).
// The point is to see what the tags already cover and pinpoint what looks wrong: every player shows which
// clip he's in, whether it's his own position's tag, borrowed from another position, or a stand-in, and the
// "Not tagged yet" list ranks the gaps by screen time.
//
// LOCAL ONLY: the clips come from this PC's tag library through scripts/motion-lab/api.cjs (npm start).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildRep, makeLibrary, ballAt, candidatesFor, LOS_X } from "../../sim/anim/animator";
import { applyTuning } from "../../sim/anim/tuning";
import { PROFILES, PROFILE_ORDER, profileKeyOf } from "../../sim/anim/profiles";
import { drawWorld, useBodies, BodiesSwitch, AnimSwitches, useAnimPrefs } from "./sim3dDraw";
import { prepareMocap } from "../../sim/anim/mocap";
import Sim3DPlay from "./Sim3DPlay";
import PlayCall, { DEFAULT_CALL, defenseFor, defenseLabel } from "./PlayCall";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const btn = (primary) => ({ border: `1px solid ${primary ? BLUE : "#334058"}`, background: primary ? BLUE : "#1b2538", color: primary ? "#fff" : "#e8edf5", borderRadius: 8, padding: "6px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer" });
const mini = { ...btn(false), padding: "2px 8px", fontSize: 11 };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#9fb0c8" };
const panel = { display: "grid", gap: 8, padding: 12, border: "1px solid #263247", borderRadius: 10, background: "#141c2b", minWidth: 0 };
const chip = (on, color = BLUE) => ({ border: `1px solid ${on ? color : "#334058"}`, background: on ? color : "#1b2538", color: on ? "#fff" : "#e8edf5", borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" });
const SOURCE = {
  own: { label: "His position's tag", color: "#2f9e5a" },
  edge: { label: "DL tag with an edge note", color: "#2f7d9e" },
  borrowed: { label: "Borrowed from another position", color: "#c9861a" },
  generic: { label: "Generic animation", color: "#7a5ab8" },
  "stand-in": { label: "Stand-in (nothing fits)", color: "#c0392b" },
  stance: { label: "Stance", color: "#2f9e5a" },
  procedural: { label: "Built from the sim (no clip)", color: "#3a7bd5" },
};
// a rep's random defense comes from its seed, so "Rep 7" is always the same look
const seededRand = (seed) => { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const RATES = [0.1, 0.25, 0.5, 1];
const VIEWS = {
  broadcast: { label: "Broadcast", yaw: -90, pitch: 24, dist: 46 },
  endzone: { label: "Behind the offense", yaw: 180, pitch: 14, dist: 26 },
  defense: { label: "Behind the defense", yaw: 0, pitch: 14, dist: 26 },
  top: { label: "All-22 top", yaw: -90, pitch: 80, dist: 70 },
  close: { label: "Close", yaw: -125, pitch: 10, dist: 12 },
};
const STATE_LABEL = {
  stance: "Stance", passSet: "Pass set", passProEngaged: "Pass pro (engaged)", zoneStep: "Zone step", driveBlock: "Run block (engaged)",
  climb: "Climb to 2nd level", snapCatch: "Catching the snap", drop: "Dropback", pocket: "In the pocket (scanning)", stepUp: "Stepping up / sliding", throw: "Throw", afterThrow: "After the throw", mesh: "Mesh", carryOut: "Carry-out fake", qbRun: "QB run",
  passPro: "Pass protection", fake: "Fake (no ball)", carry: "Ball carrier", cut: "Cut", route: "Route", release: "Release",
  "route:hitch": "Hitch route", "route:corner": "Corner route", catch: "Catch", rac: "Run after catch", stalk: "Stalk block",
  getOff: "Get-off", rush: "Pass rush", rushEngaged: "Pass rush (engaged)", runFit: "Run fit / take on block", pursuit: "Pursuit",
  readStep: "Read step", zoneDrop: "Zone drop", tampaRun: "Tampa: run the deep middle", fill: "Fill", breakOnBall: "Break on the ball",
  flatSink: "Flat: sink / re-route", blockShed: "Fight off a block", tackle: "Tackle", tackled: "Being tackled", after: "After the whistle",
};
const stateLabel = (s) => STATE_LABEL[s] || s;
const api = async (url) => { const r = await fetch(url); const j = await r.json().catch(() => null); if (!r.ok || !j) throw new Error((j && j.error) || `HTTP ${r.status}`); return j; };
const playLink = (c) => `${(c.game || "").replace(/^2026w10_/, "")} · play ${c.play} · track ${c.pid}`;

export default function Sim3D() {
  const [clipsDoc, setClipsDoc] = useState(null);
  const [mocap, setMocap] = useState(null);           // the Mixamo running body (mocap.js), null until / unless it loads
  const animPrefs = useAnimPrefs();
  const [prefs, setPrefs] = useState(null);
  const [err, setErr] = useState(null);
  const [call, setCall] = useState(DEFAULT_CALL);       // the play call (PlayCall.jsx): the whole playbook
  const [seed, setSeed] = useState(7);
  const [built, setBuilt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fi, setFi] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.5);
  const [cam, setCam] = useState({ ...VIEWS.broadcast, target: [LOS_X + 4, 26.7, 0] });
  const [follow, setFollow] = useState(false);
  const [sel, setSel] = useState(null);
  const [labels, setLabels] = useState(true);
  const [foot, setFoot] = useState(false);
  const [showProfiles, setShowProfiles] = useState(false);
  const [mode, setMode] = useState("watch");               // "watch" a recorded rep | "play" it yourself
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const hitsRef = useRef([]);
  const dragRef = useRef(null);
  const fiRef = useRef(0);
  fiRef.current = fi;

  const loadClips = useCallback((force) => {
    setErr(null);
    Promise.all([api(`/api/motion/clips${force ? "?force=1" : ""}`), api("/api/motion/anim").catch(() => ({ off: [] })), api("/api/motion/animations").catch(() => null), api("/api/motion/anim-tuning").catch(() => null), api(`/api/motion/mocap${force ? "?force=1" : ""}`).catch(() => null)])
      .then(([c, p, a, tu, mc]) => { if (tu) applyTuning(tu.values); setPrefs({ ...p, animDoc: a }); setMocap(prepareMocap(mc)); setClipsDoc(c); }).catch((e) => setErr(e.message));
  }, []);
  useEffect(() => { loadClips(false); }, [loadClips]);
  const lib = useMemo(() => (clipsDoc ? makeLibrary(clipsDoc, prefs, prefs && prefs.animDoc, { filmDrafts: animPrefs.film === "drafts", mocap: animPrefs.run === "mocap" ? mocap : null }) : null), [clipsDoc, prefs, mocap, animPrefs.film, animPrefs.run]);

  // run the rep (the sim + every pose, ~0.5 s)
  useEffect(() => {
    if (!lib || mode === "play") return undefined;   // (Play mode runs its own engine: no demo rep behind it)
    setBusy(true);
    const h = setTimeout(() => {
      try {
        const d = defenseFor(call, seededRand(seed));
        const b = buildRep({ play: call.play, formation: call.formation, front: d.front, coverage: d.coverage, variance: call.variance, seed }, lib);
        setBuilt(b); setFi(0); setPlaying(true);
      } catch (e) { setErr(`The sim run failed: ${e.message}`); }
      setBusy(false);
    }, 30);
    return () => clearTimeout(h);
  }, [lib, call, seed, mode]);

  const N = built ? built.rep.frames.length : 0;
  // playback
  useEffect(() => {
    if (!playing || !N) return undefined;
    let raf, last = performance.now(), acc = 0;
    const tick = (now) => {
      // (the first frame's timestamp can be a hair before the effect's performance.now(): never step back)
      acc += Math.max(0, ((now - last) / 1000) * rate * 60); last = now;
      const steps = Math.floor(acc); acc -= steps;
      if (steps > 0) setFi((f) => { const n = Math.max(0, f + steps); if (n >= N - 1) { setPlaying(false); return N - 1; } return n; });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, rate, N]);

  // keys: space play / pause, A D step, W S 10 frames
  useEffect(() => {
    if (mode === "play") return undefined;           // Play mode has the 2D sim's own keys
    const onKey = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "")) return;
      const k = e.key.toLowerCase();
      const step = (d) => { e.preventDefault(); setPlaying(false); setFi((f) => Math.max(0, Math.min(N - 1, f + d))); };
      if (k === " ") { e.preventDefault(); setPlaying((p) => !p); }
      else if (k === "d" || k === "arrowright") step(1);
      else if (k === "a" || k === "arrowleft") step(-1);
      else if (k === "w") step(10);
      else if (k === "s") step(-10);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [N, mode]);

  const [bodies] = useBodies();
  // draw
  useEffect(() => {
    const cv = canvasRef.current; if (!cv || !built) return;
    const { rep, posed } = built;
    const f = Math.max(0, Math.min(Math.round(fi) || 0, N - 1));
    const ball = ballAt(rep, posed, f);
    const camState = follow ? { ...cam, target: [ball[0], ball[1], 0] } : cam;
    const { hits } = drawWorld(cv, camState, { frame: rep.frames[f], poses: posed.poses.map((P) => P[f]), ball, sel, labels, foot, bodies, los: rep.losSim, ltg: rep.ltgSim });
    hitsRef.current = hits;
  }, [built, fi, cam, follow, sel, labels, foot, N, bodies]);

  // mouse: drag to orbit, wheel to zoom, click a player to pick him
  const onDown = (e) => { dragRef.current = { x: e.clientX, y: e.clientY, cam, moved: false }; };
  const onMove = (e) => {
    const d = dragRef.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (d.moved) setCam({ ...d.cam, yaw: d.cam.yaw - dx * 0.3, pitch: Math.max(3, Math.min(88, d.cam.pitch + dy * 0.25)) });
  };
  const onUp = (e) => {
    const d = dragRef.current; dragRef.current = null;
    if (!d || d.moved) return;
    const r = canvasRef.current.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 40;
    hitsRef.current.forEach((h) => {
      if (!h.foot || !h.top) return;
      const cx = h.foot[0], cy = (h.foot[1] + h.top[1]) / 2;
      const dd = Math.hypot(mx - cx, my - cy); if (dd < bd) { bd = dd; best = h.id; }
    });
    setSel(best);
  };
  useEffect(() => {
    const el = canvasRef.current; if (!el) return undefined;
    const onWheel = (e) => { e.preventDefault(); setCam((c) => ({ ...c, dist: Math.max(5, Math.min(120, c.dist * (e.deltaY > 0 ? 1.1 : 0.9))) })); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [built]);

  if (err && !clipsDoc) {
    return (
      <div style={{ ...panel, color: "#ffb3b3" }}>
        The 3D view needs the Motion Lab's clips, which only load when the site runs locally (npm start). ({err})
      </div>
    );
  }
  if (!clipsDoc || !built) return <div style={{ color: "#9fb0c8" }}>{busy ? "Running the sim and posing every player…" : "Loading the tagged clips…"}</div>;

  const { rep, states, posed } = built;
  const f = Math.max(0, Math.min(Math.round(fi) || 0, N - 1));
  const t = rep.frames[f].t;
  const selIdx = sel ? posed.ids.indexOf(sel) : -1;
  const selFrame = selIdx >= 0 ? rep.frames[f].players[selIdx] : null;
  const selUse = selIdx >= 0 ? posed.using[selIdx][f] : null;
  const selClip = selUse ? lib.byId.get(selUse.clip) : null;
  const selKey = selFrame ? profileKeyOf(selFrame) : null;
  const evMarks = rep.events.filter((x) => ["snap", "handoff", "throw", "catch", "tackle", "missedTackle", "touchdown", "end", "keep"].includes(x.type));

  // gaps: every (position, state) on screen this rep that isn't using his own position's tag for that exact action
  const gaps = posed.usage.map((u) => {
    const { spec } = candidatesFor(lib, u.key, u.state);
    const wanted = spec ? spec.own[0] : null;
    const usedActions = [...new Set(u.clips.map((id) => { const c = lib.byId.get(id); return c ? `${c.pos} · ${c.action}` : "?"; }))];
    const exact = wanted && usedActions.includes(`${u.key} · ${wanted}`);
    const mainSource = Object.entries(u.sources).sort((a, b) => b[1] - a[1])[0][0];
    return { ...u, wanted, usedActions, exact, mainSource };
  }).filter((g) => g.state !== "after" && (!g.exact || g.mainSource !== "own")).sort((a, b) => b.secs - a.secs);

  const result = rep.result ? `${rep.result.type}${Number.isFinite(rep.result.yards) ? ` · ${rep.result.yards >= 0 ? "+" : ""}${rep.result.yards.toFixed(1)} yd` : ""}` : "";
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ ...panel, gridTemplateColumns: "1fr", gap: 10 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span style={head}>3D proof of concept</span>
          <button style={chip(mode === "watch", "#2f7d4a")} onClick={(e) => { setMode("watch"); e.currentTarget.blur(); }}>Watch a rep</button>
          <button style={chip(mode === "play", "#2f7d4a")} onClick={(e) => { setMode("play"); setPlaying(false); e.currentTarget.blur(); }}>▶ Play it</button>
          {mode === "watch" && <span style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center" }}>
            <button style={mini} onClick={() => setSeed((s) => Math.max(1, s - 1))}>◀</button>
            <span style={{ fontSize: 12, color: "#e8edf5", minWidth: 54, textAlign: "center" }}>Rep {seed}</span>
            <button style={mini} onClick={() => setSeed((s) => s + 1)}>▶</button>
            <button style={mini} onClick={() => setSeed(1 + Math.floor(Math.random() * 999))}>New rep</button>
          </span>}
        </div>
        {mode === "watch" && <PlayCall call={call} onChange={(c) => { setCall(c); setSel(null); }} chip={chip} />}
        {mode === "watch" && <div style={{ fontSize: 12, color: "#9fb0c8" }}>
          {rep.label} vs {defenseLabel(rep)}{result ? ` — ${result}` : ""}{rep.target ? ` · demo throw to ${rep.target}` : ""} · {lib.clips.length} tagged clips
          {clipsDoc.skipped && clipsDoc.skipped.length ? ` (${clipsDoc.skipped.length} couldn't be used)` : ""}
          <button style={{ ...mini, marginLeft: 8 }} onClick={() => loadClips(true)}>Rebuild clips from tags</button>
        </div>}
      </div>

      {mode === "play" ? <Sim3DPlay lib={lib} call={call} onCall={setCall} /> : (
      <div ref={wrapRef} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 340px", gap: 12, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
          <div style={{ position: "relative", height: 560, borderRadius: 10, overflow: "hidden", border: "1px solid #263247", userSelect: "none" }}>
            <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", cursor: "grab" }}
              onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={() => { dragRef.current = null; }} />
            <div style={{ position: "absolute", left: 10, top: 8, fontSize: 12, color: "#e8edf5", background: "rgba(11,18,32,0.7)", padding: "3px 8px", borderRadius: 6 }}>
              {t < 0 ? `${t.toFixed(2)} s before the snap` : `+${t.toFixed(2)} s from the snap`}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", userSelect: "none" }}>
            <button style={btn(true)} onClick={() => { if (f >= N - 1) setFi(0); setPlaying((p) => !p); }}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
            <button style={mini} onClick={() => { setPlaying(false); setFi(0); }}>⏮</button>
            {RATES.map((r) => <button key={r} style={chip(rate === r)} onClick={() => setRate(r)}>{r}x</button>)}
            <span style={{ width: 10 }} />
            {Object.entries(VIEWS).map(([k, v]) => <button key={k} style={chip(false)} onClick={() => setCam({ ...v, target: cam.target })}>{v.label}</button>)}
            <button style={chip(follow)} onClick={() => setFollow((x) => !x)}>Follow the ball</button>
            <button style={chip(labels)} onClick={() => setLabels((x) => !x)}>Labels</button>
            <BodiesSwitch chip={chip} />
            <AnimSwitches chip={chip} mocap={mocap} />
            <button style={chip(foot)} onClick={() => setFoot((x) => !x)}>2D sim spots</button>
          </div>
          <div style={{ position: "relative", height: 26 }}>
            <input type="range" min={0} max={N - 1} value={f} onChange={(e) => { setPlaying(false); setFi(+e.target.value); }} style={{ width: "100%" }} />
            {evMarks.map((x, i) => {
              const k = rep.frames.findIndex((q) => q.t >= x.t);
              if (k < 0) return null;
              return <span key={i} title={`${x.type} ${x.by || x.to || ""} at +${x.t.toFixed(2)} s`} style={{ position: "absolute", left: `${(k / (N - 1)) * 100}%`, top: 18, fontSize: 10, color: GOLD, transform: "translateX(-50%)", pointerEvents: "none" }}>{x.type === "missedTackle" ? "miss" : x.type}</span>;
            })}
          </div>
          <div style={{ fontSize: 11, color: "#6f819c" }}>Drag to orbit · wheel to zoom · click a player · Space play / pause · A D one frame · W S ten frames</div>
        </div>

        <div style={{ display: "grid", gap: 10, minWidth: 0 }}>
          <div style={panel}>
            <span style={head}>{sel ? `${sel} · ${PROFILES[selKey] ? PROFILES[selKey].label : selKey}` : "Click a player"}</span>
            {selUse && (
              <>
                <div style={{ fontSize: 14, fontWeight: 800 }}>{stateLabel(selUse.state)}</div>
                {selClip && (
                  <div style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <div>{selClip.num != null && <b style={{ color: "#f6a21d", fontFamily: "ui-monospace, Consolas, monospace" }}>#{String(selClip.num).padStart(3, "0")} </b>}<b>{selClip.num != null ? selClip.name : `${selClip.pos} · ${selClip.action}`}</b>{selUse.mirror ? " (mirrored)" : ""}</div>
                    <div style={{ color: "#9fb0c8" }}>{playLink(selClip)}{selClip.who && selClip.who.name ? ` · ${selClip.who.name}` : ""}</div>
                    {selClip.note && <div style={{ fontStyle: "italic" }}>"{selClip.note}"</div>}
                    <span style={{ justifySelf: "start", fontSize: 11, fontWeight: 800, color: "#fff", background: SOURCE[selUse.source].color, borderRadius: 999, padding: "2px 8px" }}>{SOURCE[selUse.source].label}</span>
                  </div>
                )}
                {selFrame && <div style={{ fontSize: 11, color: "#6f819c" }}>sim: {selFrame.speed.toFixed(1)} yd/s{selFrame.engagedWith ? ` · engaged with ${selFrame.engagedWith}` : ""}{selFrame.blockers.length ? ` · blocked by ${selFrame.blockers.join(", ")}` : ""}</div>}
                <StateStrip states={states[sel]} frames={rep.frames} f={f} onSeek={(k) => { setPlaying(false); setFi(k); }} />
              </>
            )}
          </div>
          {selKey && PROFILES[selKey] && <ProfileCard k={selKey} />}
          <div style={panel}>
            <span style={head}>Not tagged yet — this rep</span>
            <div style={{ fontSize: 11, color: "#6f819c" }}>What each position did on screen without a tag of its own for it, longest first.</div>
            {gaps.length === 0 && <div style={{ fontSize: 12 }}>Everything on screen used its own tags.</div>}
            {gaps.map((g) => (
              <div key={`${g.key}|${g.state}`} style={{ display: "grid", gap: 2, padding: "6px 8px", borderRadius: 8, background: "#0f1726", borderLeft: `4px solid ${SOURCE[g.mainSource].color}` }}>
                <div style={{ fontSize: 12, fontWeight: 800 }}>{g.key} · {stateLabel(g.state)} <span style={{ fontWeight: 400, color: "#9fb0c8" }}>{g.secs.toFixed(1)} s</span></div>
                <div style={{ fontSize: 11, color: "#9fb0c8" }}>{g.wanted ? `Wants ${g.key} · ${g.wanted}` : "No profile entry"} — using {g.usedActions.join(", ")}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      )}

      <div style={panel}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={head}>Animation / AI profiles — every position</span>
          <button style={{ ...mini, marginLeft: "auto" }} onClick={() => setShowProfiles((x) => !x)}>{showProfiles ? "Hide" : "Show all"}</button>
        </div>
        <div style={{ fontSize: 12, color: "#9fb0c8" }}>Built from your Motion Lab notes. "Sim" = the 2D sim already does it; "To do" = the film shows it and the sim doesn't yet. Lives in src/sim/anim/profiles.js.</div>
        {showProfiles && PROFILE_ORDER.map((k) => <ProfileCard key={k} k={k} lib={lib} />)}
      </div>
    </div>
  );
}

// the selected player's states across the rep, click to jump
function StateStrip({ states, frames, f, onSeek }) {
  const runs = [];
  states.forEach((s, i) => { if (!runs.length || runs[runs.length - 1].s !== s) runs.push({ s, a: i, b: i }); else runs[runs.length - 1].b = i; });
  return (
    <div style={{ display: "grid", gap: 3 }}>
      {runs.map((r) => (
        <button key={r.a} onClick={() => onSeek(r.a)} style={{ textAlign: "left", border: "1px solid #263247", background: f >= r.a && f <= r.b ? "#1f3354" : "#0f1726", color: "#e8edf5", borderRadius: 6, padding: "3px 8px", fontSize: 11, cursor: "pointer" }}>
          {stateLabel(r.s)} <span style={{ color: "#6f819c" }}>{frames[r.a].t.toFixed(2)} → {frames[r.b].t.toFixed(2)} s</span>
        </button>
      ))}
    </div>
  );
}

function ProfileCard({ k, lib }) {
  const p = PROFILES[k];
  const states = Object.keys(p.anim);
  return (
    <div style={{ ...panel, background: "#0f1726" }}>
      <span style={head}>{k} · {p.label}</span>
      <div style={{ display: "grid", gap: 3 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: "#9fb0c8" }}>Your film notes</span>
        {p.film.map((n, i) => <div key={i} style={{ fontSize: 12 }}>• {n}</div>)}
      </div>
      <div style={{ display: "grid", gap: 3 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: "#9fb0c8" }}>AI</span>
        {p.ai.map(([st, n], i) => (
          <div key={i} style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "baseline" }}>
            <span style={{ flex: "none", fontSize: 10, fontWeight: 800, color: "#fff", background: st === "sim" ? "#2f9e5a" : "#c9861a", borderRadius: 999, padding: "1px 6px" }}>{st === "sim" ? "Sim" : "To do"}</span>
            <span>{n}</span>
          </div>
        ))}
      </div>
      {lib && (
        <div style={{ display: "grid", gap: 3 }}>
          <span style={{ fontSize: 11, fontWeight: 800, color: "#9fb0c8" }}>Animation states</span>
          {states.map((s) => {
            const { list } = candidatesFor(lib, k, s);
            const src = list[0] ? list[0].source : "stand-in";
            return (
              <div key={s} style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "baseline" }}>
                <span style={{ flex: "none", width: 8, height: 8, borderRadius: 4, background: SOURCE[src].color }} />
                <span><b>{stateLabel(s)}</b> — {list.length} clip{list.length === 1 ? "" : "s"} ({SOURCE[src].label.toLowerCase()})</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
