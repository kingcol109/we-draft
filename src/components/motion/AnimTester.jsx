// src/components/motion/AnimTester.jsx — Admin → Motion Lab → Animation tester (user, 2026-12-15).
// Drive one player through a drill with the 2D controls — the sim's AI / physics move him (acceleration, plants,
// cuts, hitches, backpedal limits), the 3D body is today's animation code. When the rep ends it replays: slow it
// down, scrub it, turn the camera, see which body drew him (the run, the QB body, a film clip) and what state the
// sim had him in. Save the take with notes; takes are what the SIM did, so loading one later re-animates it with
// whatever the animation code is by then — the same rep, before and after a change. Changes discussed off a take
// are made animation-wide (locomotion.js LOCO, qbPasser.js …), not to that one rep.
//
// Drills (src/sim/anim/takes.js): RB read & explode (inside zone), QB dropback (Smash), DB backpedal & break,
// LB read steps & fill, WR release & route, open field run for any position. Play drills are seeded: the same
// seed is the same rep of the defense.
//
// Player build: the player you drive can be given ratings (speed / burst / agility) and a height / weight — they
// change what the sim lets him do and, through style.js, how he moves. Tuning: every animation-wide number
// (src/sim/anim/tuning.js), grouped by what it's about and by rating, as sliders; a change re-animates the
// replay; Save writes library/motion-anim-tuning.json (the 3D tab loads it too). Health (src/sim/anim/health.js):
// foot slide, pops, limb stretch, hip height, ball in hand, for the replay — jump to the worst frame.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { makeLibrary, grabFrame, toScene, toSim, DT } from "../../sim/anim/animator";
import { DRILLS, OPEN_PLAYERS, OpenDrill, TakeRunner, poseTake, playEngine, takeMeta, packTake, applyBuild, buildOf } from "../../sim/anim/takes";
import { bodiesOf } from "../../sim/anim/style";
import { TUNE_GROUPS, DEFAULTS, setTune, tuneValue, tuningValues, applyTuning } from "../../sim/anim/tuning";
import { motionHealth } from "../../sim/anim/health";
import { drawWorld, useBodies, BodiesSwitch, AnimSwitches, useAnimPrefs, getAnimPref } from "../simAdmin/sim3dDraw";
import { prepareMocap } from "../../sim/anim/mocap";
import { aimPoint, previewArc, holdInfo, drawAim, flightFraming } from "../simAdmin/throwAim";

const BLUE = "#0055a5";
const btn = (primary) => ({ border: `1px solid ${primary ? BLUE : "#334058"}`, background: primary ? BLUE : "#1b2538", color: primary ? "#fff" : "#e8edf5", borderRadius: 8, padding: "6px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer" });
const mini = { ...btn(false), padding: "2px 8px", fontSize: 11 };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#9fb0c8" };
const panel = { display: "grid", gap: 8, padding: 12, border: "1px solid #263247", borderRadius: 10, background: "#141c2b", minWidth: 0 };
const chip = (on) => ({ border: `1px solid ${on ? BLUE : "#334058"}`, background: on ? BLUE : "#1b2538", color: on ? "#fff" : "#e8edf5", borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" });
const input = { background: "#0f1726", color: "#e8edf5", border: "1px solid #334058", borderRadius: 6, padding: "5px 8px", fontSize: 13, minWidth: 0 };
const api = async (url, opts) => { const r = await fetch(url, opts); const j = await r.json().catch(() => null); if (!r.ok || !j) throw new Error((j && j.error) || `HTTP ${r.status}`); return j; };
const postTakes = (body) => api("/api/motion/takes", { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

// cameras: behind = behind the player you drive (his team's side), the rest fixed to the field
const VIEWS = {
  behind: { label: "Behind him", pitch: 14, dist: 11 },
  side: { label: "Side", yaw: -90, pitch: 12, dist: 12 },
  front: { label: "In front", pitch: 12, dist: 10 },
  high: { label: "High", yaw: 200, pitch: 50, dist: 22 },
  wide: { label: "Wide", yaw: 180, pitch: 22, dist: 30 },
};
const camYaw = (v, team) => (v === "behind" ? (team === "D" ? 0 : 180) : v === "front" ? (team === "D" ? 180 : 0) : VIEWS[v].yaw);
const MAX_OPEN = 20;      // s an open-field take can run
const TAIL = 1.0;         // s kept after the whistle

export default function AnimTester() {
  const [src, setSrc] = useState(null);       // { c: clips, p: prefs, a: animation library, mocap }
  const animPrefs = useAnimPrefs();           // Running: Mocap | Old · Film: Approved only | All drafts
  const lib = useMemo(() => (src ? makeLibrary(src.c, src.p, src.a, { filmDrafts: animPrefs.film === "drafts", mocap: animPrefs.run === "mocap" ? src.mocap : null }) : null), [src, animPrefs.film, animPrefs.run]);
  const [err, setErr] = useState(null);
  const [drillKey, setDrillKey] = useState("rbZone");
  const [openPos, setOpenPos] = useState("RB");
  const [eyes, setEyes] = useState(DRILLS.rbZone.eyes ?? false);
  const [carry, setCarry] = useState(false);
  const [seed, setSeed] = useState(7);
  const [run, setRun] = useState(0);          // bump = a fresh live rep
  const [take, setTake] = useState(null);     // finished / loaded take → replay
  const [takes, setTakes] = useState([]);
  const [msg, setMsg] = useState("");
  const [builds, setBuilds] = useState({});   // pos → { speed, accel, agility, height, weight } (missing = his position's average)
  const [savedTune, setSavedTune] = useState({});
  const [tuneVer, setTuneVer] = useState(0);  // bumped (debounced) after a slider moves: the replay re-animates
  const tuneTimer = useRef(null);
  const tuned = useCallback(() => { clearTimeout(tuneTimer.current); tuneTimer.current = setTimeout(() => setTuneVer((v) => v + 1), 180); }, []);

  useEffect(() => {
    Promise.all([api("/api/motion/clips"), api("/api/motion/anim").catch(() => ({ off: [] })), api("/api/motion/animations").catch(() => null), api("/api/motion/anim-tuning").catch(() => null), api("/api/motion/mocap").catch(() => null)])
      .then(([c, p, a, tu, mc]) => { const v = (tu && tu.values) || {}; applyTuning(v); setSavedTune(v); setSrc({ c, p, a, mocap: prepareMocap(mc) }); }).catch((e) => setErr(e.message));
    api("/api/motion/takes").then((r) => setTakes(r.takes)).catch(() => {});
  }, []);
  const drill = DRILLS[drillKey];
  const pickDrill = (k) => { setDrillKey(k); setEyes(!!DRILLS[k].eyes); setTake(null); setRun((x) => x + 1); };
  const again = (newSeed) => { if (newSeed) setSeed(Math.floor(Math.random() * 99999) + 1); setTake(null); setRun((x) => x + 1); };
  const refreshTakes = () => api("/api/motion/takes").then((r) => setTakes(r.takes)).catch(() => {});

  if (err) return <div style={{ ...panel, color: "#ffb3b3" }}>The tester only loads with the site running locally (npm start). ({err})</div>;
  if (!lib) return <div style={{ color: "#9fb0c8" }}>Loading the animation library…</div>;
  const pos = drill.kind === "open" ? drill.pos || openPos : drill.you;
  const build = builds[pos] || null;
  const setBuild = (b) => setBuilds((m) => ({ ...m, [pos]: b }));
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ ...panel, gap: 10 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {Object.entries(DRILLS).map(([k, d]) => <button key={k} style={chip(drillKey === k)} onClick={() => pickDrill(k)}>{d.label}</button>)}
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
          {drill.kind === "open" && !drill.pos && (
            <label style={{ display: "flex", gap: 4, alignItems: "center" }}>Position
              <select value={openPos} onChange={(e) => { setOpenPos(e.target.value); setTake(null); setRun((x) => x + 1); }} style={input}>
                {Object.keys(OPEN_PLAYERS).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
          )}
          {drill.kind === "open" && <label style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={eyes} onChange={(e) => setEyes(e.target.checked)} /> Eyes on the mouse</label>}
          {drill.kind === "open" && <label style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={carry} onChange={(e) => { setCarry(e.target.checked); setTake(null); setRun((x) => x + 1); }} /> Carrying the ball</label>}
          {drill.kind === "play" && (
            <label style={{ display: "flex", gap: 4, alignItems: "center" }}>Seed
              <input type="number" value={seed} onChange={(e) => setSeed(Math.max(1, +e.target.value || 1))} style={{ ...input, width: 90 }} />
            </label>
          )}
          <button style={btn(true)} onClick={() => again(false)}>{take ? "Again" : "Restart"}{drill.kind === "play" ? " (same seed)" : ""}</button>
          {drill.kind === "play" && <button style={btn(false)} onClick={() => again(true)}>New seed</button>}
          <span style={{ color: "#9fb0c8" }}>{drill.how}</span>
        </div>
        <BuildPanel pos={pos} build={build} setBuild={setBuild} replaying={!!take} />
      </div>

      {take
        ? <TakeReplay key={take.made} lib={lib} take={take} tuneVer={tuneVer} onSaved={(t) => { setTake(t); refreshTakes(); }} setMsg={setMsg} />
        : <LiveDrill key={`${drillKey}|${run}|${pos}|${carry}|${JSON.stringify(build)}|${animPrefs.run}|${animPrefs.film}`} lib={lib} drillKey={drillKey} drill={drill} pos={pos} seed={seed} eyes={eyes} carry={carry} build={build} onDone={setTake} />}

      <TunePanel saved={savedTune} setSaved={setSavedTune} onChange={tuned} setMsg={setMsg} />

      <div style={{ ...panel, gap: 6 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span style={head}>Saved takes</span>
          <span style={{ fontSize: 12, color: "#9fb0c8" }}>{msg}</span>
        </div>
        {!takes.length && <div style={{ fontSize: 12, color: "#6f819c" }}>None yet. Play a drill, then save the take with a note on what looks wrong.</div>}
        {takes.map((t) => (
          <div key={t.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 8px", borderRadius: 8, background: "#0f1726", border: "1px solid #263247" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 800 }}>{t.name} <span style={{ fontSize: 11, fontWeight: 400, color: "#9fb0c8" }}>{(DRILLS[t.drill] || { label: t.drill }).label} · {t.pos}{t.seed ? ` · seed ${t.seed}` : ""} · {(t.frames / 60).toFixed(1)} s · {String(t.made || "").slice(0, 16).replace("T", " ")} · {t.id}</span></div>
              {t.notes && <div style={{ fontSize: 12, color: "#c8d3e3", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.notes}</div>}
            </div>
            <button style={mini} onClick={() => api(`/api/motion/takes/${t.id}`).then((full) => { setTake(full); setMsg(`Loaded "${full.name}" — re-animated with today's code`); }).catch((e) => setMsg(e.message))}>Load</button>
            <DeleteTake id={t.id} onDone={() => { refreshTakes(); setMsg("Deleted"); }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function DeleteTake({ id, onDone }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button style={mini} onClick={() => setSure(true)}>Delete</button>;
  return <><button style={{ ...mini, background: "#8a3030" }} onClick={() => postTakes({ op: "delete", id }).then(onDone)}>Delete for good</button><button style={mini} onClick={() => setSure(false)}>Keep</button></>;
}

// ------------------------------------------------------------------------------------------- live
function LiveDrill({ lib, drillKey, drill, pos, seed, eyes, carry, build, onDone }) {
  const canvasRef = useRef(null);
  const meterRef = useRef(null);
  const S = useRef(null);
  const [view, setView] = useState("behind");
  const viewRef = useRef(view); viewRef.current = view;
  const eyesRef = useRef(eyes); eyesRef.current = eyes;
  const [hud, setHud] = useState("");

  useEffect(() => {
    const play = drill.kind === "play";
    const e = play ? playEngine(drill, seed) : new OpenDrill({ pos, x: drill.x, y: drill.y, facing: drill.facing, carry, build });
    if (play && build && e.byId && e.byId[drill.you]) applyBuild(e.byId[drill.you], build);
    const take = { kind: drill.kind, drill: drillKey, pos, seed: play ? seed : null, you: play ? drill.you : e.p.id, frames: [], events: [], made: new Date().toISOString(), bodies: bodiesOf(e), build: build || null };
    const s = {
      e, take, runner: new TakeRunner(lib, take), pre: [], out: null, frame: null, camera: null, orbit: { yaw: 0, pitch: 0, zoom: 1 },
      keys: new Set(), mouse: null, screen: null, aim: null, tAfter: 0, done: false, target: null, dist: null,
    };
    S.current = s;
    const youTeam = play ? "O" : OPEN_PLAYERS[pos].team;
    const finish = () => {
      if (s.done) return; s.done = true;
      if (play) { take.events = s.e.timeline.map((x) => ({ ...x })); take.result = s.e.result ? { type: s.e.result.type, yards: s.e.result.yards } : null; }
      if (!take.frames.length) take.frames = s.pre.slice();
      const c = take.frames[0].fr.players.find((p) => p.id === "C");
      take.ballX0 = c ? c.x : undefined;
      onDone(take);
    };
    // one sim step + its pose
    const stepOnce = () => {
      let rec;
      if (play) {
        const before = e.state;
        if (s.screen && s.camera && e.runnerControlled()) { const g = s.camera.unproject(s.screen.x, s.screen.y); if (g) e.input.mouse = toSim(g[0], g[1]); }
        e.step(DT);
        if (before === "PRE_SNAP" && e.state !== "PRE_SNAP") Object.assign(take, takeMeta(e));
        let t;
        if (e.state === "PRE_SNAP") t = -1;
        else if (e.state === "PLAY_END") { s.tAfter += DT; t = (e.endAt - e.snapAt) + s.tAfter; }
        else t = e.sinceSnap;
        rec = { fr: grabFrame(e, t), throwing: !!e.throwCharging, endT: e.state === "PLAY_END" ? e.endAt - e.snapAt : Infinity };
        if (e.state === "PRE_SNAP") { s.pre.push(rec); if (s.pre.length > 60) s.pre.shift(); } else { if (!take.frames.length) take.frames.push(...s.pre); take.frames.push(rec); }
        s.out = s.runner.step(rec, e.timeline);
        if (e.state === "PLAY_END" && s.tAfter > TAIL) finish();
      } else {
        // WASD relative to the camera
        let dir = null;
        const k = s.keys;
        const fx = (k.has("w") ? 1 : 0) - (k.has("s") ? 1 : 0), rx = (k.has("d") ? 1 : 0) - (k.has("a") ? 1 : 0);
        if ((fx || rx) && s.camera) {
          const cf = [s.camera.target[0] - s.camera.eye[0], s.camera.target[1] - s.camera.eye[1]];
          const l = Math.hypot(cf[0], cf[1]) || 1; const F = [cf[0] / l, cf[1] / l]; const R = [F[1], -F[0]];
          const v = [F[0] * fx + R[0] * rx, F[1] * fx + R[1] * rx];
          dir = Math.atan2(v[0], -v[1]); // scene → sim direction
        }
        e.step({ dir, half: k.has("shift"), eyes: eyesRef.current ? s.mouse : null }, DT);
        rec = { fr: e.frame(), throwing: false, endT: Infinity };
        if (e.startedAt == null) { s.pre.push(rec); if (s.pre.length > 60) s.pre.shift(); } else { if (!take.frames.length) take.frames.push(...s.pre); take.frames.push(rec); }
        s.out = s.runner.step(rec, []);
        if (e.startedAt != null && e.sinceSnap > MAX_OPEN) finish();
      }
      s.frame = rec.fr;
    };

    let raf, last = performance.now(), acc = 0, lastHud = 0;
    const tick = (now) => {
      acc += Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
      let n = 0;
      while (acc >= DT && n < 8 && !s.done) { acc -= DT; n++; stepOnce(); }
      const cv = canvasRef.current;
      if (cv && s.frame && s.out && !s.done) {
        const v = VIEWS[viewRef.current];
        const you = s.frame.players.find((p) => p.id === (play ? (e.controlledId ? e.controlledId() : drill.you) : e.p.id)) || s.frame.players[0];
        const yr = toScene(you.x, you.y);
        const ball = s.out.ball;
        const fl = play && s.frame.ball.state === "air" && e.throwInfo ? flightFraming(ball, e.throwInfo.target || e.throwInfo.aim, v.dist) : null;
        const tgt = fl ? fl.target : play && e.state === "PRE_SNAP" ? [yr[0] + 3, yr[1], 0.9] : [yr[0], yr[1], 0.9];
        s.target = s.target ? s.target.map((x, i) => x + (tgt[i] - x) * 0.1) : tgt;
        s.dist = s.dist ? s.dist + ((fl ? fl.dist : v.dist) - s.dist) * 0.06 : v.dist;
        const cam = { yaw: camYaw(viewRef.current, youTeam) + s.orbit.yaw, pitch: Math.max(4, Math.min(85, v.pitch + s.orbit.pitch)), dist: s.dist * s.orbit.zoom, target: s.target };
        if (s.aim && !(play && e.throwCharging)) s.aim = null;
        if (s.aim) {
          const hold = (now - s.aim.start) / 1000;
          s.aim.arc = previewArc(e.byId.QB, s.aim.target, hold, e.players);
          const hi = holdInfo(hold);
          if (meterRef.current) { meterRef.current.style.display = "block"; meterRef.current.firstChild.style.width = `${Math.round(hi.u * 100)}%`; meterRef.current.lastChild.textContent = `${hi.type} — release to throw · Esc to let go`; }
        } else if (meterRef.current) meterRef.current.style.display = "none";
        const { camera } = drawWorld(cv, cam, { frame: s.frame, poses: s.out.poses, ball, highlight: you.id, overlay: (c, cm) => drawAim(c, cm, s.aim) });
        s.camera = camera ? { ...camera, target: cam.target } : null;
        if (now - lastHud > 150) {
          lastHud = now;
          const i = s.frame.players.indexOf(you);
          const u = s.out.using[i] || {};
          const tt = s.frame.t;
          setHud(`${tt < 0 ? (play ? "Before the snap — Space snaps" : "Set — any move key starts him") : `${tt.toFixed(1)} s`} · ${you.id}: ${s.out.states[you.id] || "?"}${u.mode ? ` (${u.mode})` : ""} · ${you.speed.toFixed(1)} yd/s${play && e.popups && e.popups.length ? ` · ${e.popups[e.popups.length - 1].text}` : ""}`);
        }
      }
      if (!s.done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const typing = (ev) => /^(INPUT|SELECT|TEXTAREA)$/.test((ev.target && ev.target.tagName) || "");
    const down = (ev) => {
      if (typing(ev)) return;
      const k = ev.key.toLowerCase();
      if (k === "shift") { s.keys.add("shift"); return; }
      if (["w", "a", "s", "d"].includes(k)) {
        ev.preventDefault();
        if (play && (k === "a" || k === "d" || k === "w") && e.runnerControlled()) { if (!ev.repeat) { if (k === "w") e.burst(); else e.hardCut(k === "a" ? 1 : -1); } }
        else if (play) e.input.keys.add(k);
        else s.keys.add(k);
      } else if (k === " ") {
        ev.preventDefault();
        if (play) e.spaceAction(); else if (e.startedAt != null) finish();
      } else if (k === "escape" && s.aim) { e.throwCharging = false; s.aim = null; }
    };
    const up = (ev) => { const k = ev.key.toLowerCase(); s.keys.delete(k); if (play) e.input.keys.delete(k); };
    const blur = () => { s.keys.clear(); if (play) e.input.keys.clear(); };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    const cv = canvasRef.current;
    const onWheel = (ev) => { ev.preventDefault(); s.orbit.zoom = Math.max(0.3, Math.min(3, s.orbit.zoom * (ev.deltaY > 0 ? 1.1 : 0.9))); };
    if (cv) cv.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      s.done = true; cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur);
      if (cv) cv.removeEventListener("wheel", onWheel);
    };
  }, [lib, drill, drillKey, pos, seed, carry, build, onDone]);

  const pt = (ev) => { const r = canvasRef.current.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const onMove = (ev) => {
    const s = S.current; if (!s) return;
    const p = pt(ev);
    if (s.drag) { s.orbit.yaw = s.drag.yaw - (p.x - s.drag.x) * 0.3; s.orbit.pitch = s.drag.pitch + (p.y - s.drag.y) * 0.2; return; }
    if (s.screen && s.e.input) s.e.input.moveAccum = (s.e.input.moveAccum || 0) + Math.hypot(p.x - s.screen.x, p.y - s.screen.y);
    s.screen = p;
    const g = s.camera && s.camera.unproject(p.x, p.y);
    if (!g) return;
    s.mouse = toSim(g[0], g[1]);
    if (s.e.input && !s.aim) { s.e.input.mouse = s.mouse; s.e.input.screen = p; }
  };
  const onDown = (ev) => {
    const s = S.current; if (!s) return;
    const p = pt(ev);
    if (ev.button === 2) { s.drag = { x: p.x, y: p.y, yaw: s.orbit.yaw, pitch: s.orbit.pitch }; return; }
    if (ev.button !== 0 || !s.e.canThrow) return;
    onMove(ev);
    if (s.e.canThrow() && s.camera) {
      const target = aimPoint(s.camera, p.x, p.y, s.e.byId.QB);
      if (!target) return;
      s.e.input.mouse = target;
      s.e.beginThrow(performance.now());
      if (s.e.throwCharging) s.aim = { target, start: performance.now(), arc: null };
    }
  };
  const onUp = (ev) => {
    const s = S.current; if (!s) return;
    if (ev.button === 2) { s.drag = null; return; }
    if (ev.button === 0 && s.aim) { s.e.input.mouse = s.aim.target; s.e.releaseThrow(performance.now(), true); s.aim = null; }
  };
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ position: "relative", height: 560, borderRadius: 10, overflow: "hidden", border: "1px solid #263247", userSelect: "none" }}>
        <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", cursor: "crosshair" }}
          onMouseMove={onMove} onMouseDown={onDown} onMouseUp={onUp} onContextMenu={(ev) => ev.preventDefault()}
          onMouseLeave={() => { if (S.current) S.current.drag = null; }} />
        <div style={{ position: "absolute", left: 10, top: 8, fontSize: 13, fontWeight: 800, color: "#fff", background: "rgba(11,18,32,0.75)", padding: "4px 10px", borderRadius: 6 }}>
          <span style={{ color: "#ff6b6b" }}>● REC</span> {hud}
        </div>
        <div ref={meterRef} style={{ display: "none", position: "absolute", left: "50%", bottom: 16, transform: "translateX(-50%)", width: 260, background: "rgba(11,18,32,0.8)", borderRadius: 8, padding: 6 }}>
          <div style={{ height: 10, width: "0%", borderRadius: 5, background: "linear-gradient(90deg, #f6a21d, #ffd27a)" }} />
          <div style={{ fontSize: 12, fontWeight: 800, color: "#fff", textAlign: "center", marginTop: 4 }} />
        </div>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        {Object.entries(VIEWS).map(([k, v]) => <button key={k} style={chip(view === k)} onClick={(ev) => { setView(k); if (S.current) S.current.orbit = { yaw: 0, pitch: 0, zoom: 1 }; ev.currentTarget.blur(); }}>{v.label}</button>)}
        <BodiesSwitch chip={chip} />
        <AnimSwitches chip={chip} mocap={lib && lib.mocap ? lib.mocap : getAnimPref("run") === "old" ? true : null} />
        <span style={{ fontSize: 11, color: "#6f819c" }}>Right-drag turns the camera · wheel zooms · the take replays by itself when the rep ends{drill.kind === "open" ? " (Space)" : ""}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------- replay
const RATES = [0.1, 0.25, 0.5, 1];
function TakeReplay({ lib, take, tuneVer, onSaved, setMsg }) {
  const [bodies] = useBodies();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const posed = useMemo(() => poseTake(lib, take), [lib, take, tuneVer]);
  const health = useMemo(() => motionHealth(posed, take.frames), [posed, take]);
  const N = take.frames.length;
  const canvasRef = useRef(null);
  const [fi, setFi] = useState(() => Math.max(0, take.frames.findIndex((r) => r.fr.t >= -0.3)));
  const [playing, setPlaying] = useState(true);
  const [rate, setRate] = useState(0.5);
  const [view, setView] = useState("side");
  const [orbit, setOrbit] = useState({ yaw: 0, pitch: 0, zoom: 1 });
  const [foot, setFoot] = useState(false);
  const youId = take.you;
  const [follow, setFollow] = useState(youId);
  const [name, setName] = useState(take.name || "");
  const [notes, setNotes] = useState(take.notes || "");
  const dragRef = useRef(null);
  const youIdx = Math.max(0, posed.ids.indexOf(follow));
  const team = take.frames[0].fr.players[youIdx].team;

  useEffect(() => {
    if (!playing) return undefined;
    let raf, last = performance.now(), acc = 0;
    const tick = (now) => {
      acc += Math.min(0.1, (now - last) / 1000) * rate; last = now;
      const steps = Math.floor(acc / DT); acc -= steps * DT;
      if (steps) setFi((f) => { const n = f + steps; if (n >= N - 1) { setPlaying(false); return N - 1; } return n; });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, rate, N]);

  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    const fr = take.frames[fi].fr;
    const p = fr.players[youIdx];
    const [x, y] = toScene(p.x, p.y);
    const v = VIEWS[view];
    const ball = posed.balls[fi];
    const fl = fr.ball.state === "air" && youId === "QB" ? flightFraming(ball, { x: fr.ball.x, y: fr.ball.y }, v.dist) : null;
    const cam = { yaw: camYaw(view, team) + orbit.yaw, pitch: Math.max(4, Math.min(85, v.pitch + orbit.pitch)), dist: (fl ? fl.dist : v.dist) * orbit.zoom, target: fl ? fl.target : [x, y, 0.9] };
    drawWorld(cv, cam, { frame: fr, poses: posed.poses[fi], ball, highlight: follow, foot, bodies });
  }, [fi, view, orbit, foot, follow, posed, take, youIdx, team, youId, bodies]);

  useEffect(() => {
    const el = canvasRef.current; if (!el) return undefined;
    const onWheel = (e) => { e.preventDefault(); setOrbit((o) => ({ ...o, zoom: Math.max(0.3, Math.min(3, o.zoom * (e.deltaY > 0 ? 1.1 : 0.9))) })); };
    el.addEventListener("wheel", onWheel, { passive: false });
    const key = (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || "")) return;
      if (e.key === " ") { e.preventDefault(); setPlaying((p) => !p); }
      else if (e.key === "ArrowRight") { setPlaying(false); setFi((f) => Math.min(N - 1, f + (e.shiftKey ? 10 : 1))); }
      else if (e.key === "ArrowLeft") { setPlaying(false); setFi((f) => Math.max(0, f - (e.shiftKey ? 10 : 1))); }
    };
    window.addEventListener("keydown", key);
    return () => { el.removeEventListener("wheel", onWheel); window.removeEventListener("keydown", key); };
  }, [N]);

  // the followed player's states over the take: a strip to click along
  const strip = useMemo(() => {
    const out = [];
    posed.states.forEach((st, i) => {
      const u = posed.using[i][youIdx] || {};
      const lab = `${st[follow] || "?"}${u.mode ? ` · ${u.mode}` : ""}`;
      if (!out.length || out[out.length - 1].lab !== lab) out.push({ lab, from: i, src: u.source, to: i }); else out[out.length - 1].to = i;
    });
    return out;
  }, [posed, follow, youIdx]);
  const fr = take.frames[fi].fr;
  const me = fr.players[youIdx];
  const u = posed.using[fi][youIdx] || {};
  const save = useCallback(async () => {
    try {
      const doc = await postTakes({ op: "save", take: JSON.parse(packTake({ ...take, name: name || "Untitled take", notes })) });
      setMsg(`Saved as "${doc.name}" (${doc.id})`);
      onSaved({ ...take, id: doc.id, name: doc.name, notes });
    } catch (e) { setMsg(`NOT saved: ${e.message}`); }
  }, [take, name, notes, onSaved, setMsg]);
  const SRC = { procedural: "built from the sim", stance: "stance", own: "film clip", borrowed: "film clip (borrowed)", edge: "film clip (edge)", generic: "generic clip", "stand-in": "stand-in clip" };
  const pal = ["#2f5d9e", "#7a5ab8", "#2f9e5a", "#c9861a", "#2f7d9e", "#9e2f5d", "#5a7a1f"];
  const colorOf = (lab) => pal[Math.abs([...lab].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % pal.length];
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ position: "relative", height: 560, borderRadius: 10, overflow: "hidden", border: "1px solid #263247", userSelect: "none" }}>
        <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", cursor: "grab" }}
          onMouseDown={(e) => { dragRef.current = { x: e.clientX, y: e.clientY, o: orbit }; }}
          onMouseMove={(e) => { const d = dragRef.current; if (!d) return; setOrbit({ ...d.o, yaw: d.o.yaw - (e.clientX - d.x) * 0.3, pitch: d.o.pitch + (e.clientY - d.y) * 0.2 }); }}
          onMouseUp={() => { dragRef.current = null; }} onMouseLeave={() => { dragRef.current = null; }} />
        <div style={{ position: "absolute", left: 10, top: 8, fontSize: 13, fontWeight: 800, color: "#fff", background: "rgba(11,18,32,0.75)", padding: "4px 10px", borderRadius: 6 }}>
          REPLAY · {fr.t < 0 ? "before the snap" : `${fr.t.toFixed(2)} s`} · frame {fi} · {follow}: {posed.states[fi][follow]}{u.mode ? ` (${u.mode})` : ""} · {me.speed.toFixed(1)} yd/s · {SRC[u.source] || u.source}
        </div>
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button style={btn(true)} onClick={() => { if (fi >= N - 1) setFi(0); setPlaying((p) => !p); }}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
        <button style={mini} onClick={() => { setPlaying(false); setFi(0); }}>⏮</button>
        {RATES.map((r) => <button key={r} style={chip(rate === r)} onClick={() => setRate(r)}>{r}x</button>)}
        <span style={{ width: 8 }} />
        {Object.entries(VIEWS).map(([k, v]) => <button key={k} style={chip(view === k)} onClick={() => { setView(k); setOrbit({ yaw: 0, pitch: 0, zoom: 1 }); }}>{v.label}</button>)}
        <button style={chip(foot)} onClick={() => setFoot((f) => !f)}>Sim spots</button>
        <BodiesSwitch chip={chip} />
        <AnimSwitches chip={chip} mocap={lib && lib.mocap ? lib.mocap : getAnimPref("run") === "old" ? true : null} />
        {posed.ids.length > 1 && (
          <select value={follow} onChange={(e) => setFollow(e.target.value)} style={input}>
            {posed.ids.map((id) => <option key={id} value={id}>{id === youId ? `${id} (you)` : id}</option>)}
          </select>
        )}
      </div>
      <input type="range" min={0} max={N - 1} value={fi} onChange={(e) => { setPlaying(false); setFi(+e.target.value); }} style={{ width: "100%" }} />
      <div style={{ display: "flex", height: 22, borderRadius: 6, overflow: "hidden", border: "1px solid #263247" }}>
        {strip.map((g) => (
          <div key={g.from} title={`${g.lab} — ${SRC[g.src] || g.src}`} onClick={() => { setPlaying(false); setFi(g.from); }}
            style={{ flex: g.to - g.from + 1, background: colorOf(g.lab), outline: fi >= g.from && fi <= g.to ? "2px solid #fff" : "none", outlineOffset: -2, cursor: "pointer", fontSize: 10, color: "#fff", overflow: "hidden", whiteSpace: "nowrap", padding: "3px 4px" }}>{g.lab}</div>
        ))}
      </div>
      <div style={{ fontSize: 11, color: "#6f819c" }}>Space play / pause · ← → step a frame (Shift = 10) · drag to turn the camera · the strip is what the sim had {follow} doing (and which body drew him) — click to jump.</div>
      <HealthPanel health={health} follow={follow} take={take} onGo={(f) => { setPlaying(false); setFi(f); }} onFollow={setFollow} />
      <div style={panel}>
        <span style={head}>Save this take</span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (e.g. RB plant looks floaty)" style={{ ...input, flex: 1, minWidth: 240 }} />
          <button style={btn(true)} onClick={save}>{take.id ? "Save changes" : "Save take"}</button>
        </div>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="What looks wrong, and when (the time / frame above helps)…" style={{ ...input, resize: "vertical", fontFamily: "inherit" }} />
        <div style={{ fontSize: 11, color: "#6f819c" }}>{take.result ? `Result: ${take.result.type}${Number.isFinite(take.result.yards) ? ` ${take.result.yards >= 0 ? "+" : ""}${take.result.yards.toFixed(1)} yd` : ""} · ` : ""}{N} frames ({(N / 60).toFixed(1)} s){take.seed ? ` · seed ${take.seed}` : ""}. Saved on this PC (library/anim-takes) — tell Claude the take's name or id to go over it.</div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------- player build
// The player you drive: ratings (1 = league average; they change the sim's body — top speed, burst, cuts — and how
// he moves) and his size. Missing = his position's average man.
const BUILD_SLIDERS = [
  ["speed", "Speed", 0.75, 1.25, 0.01, (v) => `${v.toFixed(2)} · top ${(8.8 * v).toFixed(1)} yd/s`],
  ["accel", "Burst", 0.75, 1.25, 0.01, (v) => v.toFixed(2)],
  ["agility", "Agility", 0.7, 1.25, 0.01, (v) => v.toFixed(2)],
  ["height", "Height", 66, 80, 0.5, (v) => `${Math.floor(v / 12)}'${(v % 12).toFixed(v % 1 ? 1 : 0)}"`],
  ["weight", "Weight", 165, 340, 1, (v) => `${Math.round(v)} lb`],
];
const PRESETS = {
  "Fast & agile": (b) => ({ speed: b.speed + 0.09, accel: b.accel + 0.07, agility: b.agility + 0.12, height: b.height - 2, weight: b.weight - 18 }),
  "Slow & stiff": (b) => ({ speed: b.speed - 0.1, accel: b.accel - 0.05, agility: b.agility - 0.15, height: b.height + 2, weight: b.weight + 30 }),
};
function BuildPanel({ pos, build, setBuild, replaying }) {
  const base = useMemo(() => buildOf(new OpenDrill({ pos }).p), [pos]);
  const [open, setOpen] = useState(false);
  const v = { ...base, ...(build || {}) };
  const custom = !!build;
  return (
    <div style={{ display: "grid", gap: 6, borderTop: "1px solid #263247", paddingTop: 8 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
        <button style={mini} onClick={() => setOpen((o) => !o)}>{open ? "▾" : "▸"} Player build</button>
        <span style={{ color: custom ? "#ffd27a" : "#9fb0c8" }}>
          {pos}: {custom ? "custom" : "position average"} · speed {v.speed.toFixed(2)} · burst {v.accel.toFixed(2)} · agility {v.agility.toFixed(2)} · {BUILD_SLIDERS[3][5](v.height)} {Math.round(v.weight)} lb
        </span>
        <button style={chip(!custom)} onClick={() => setBuild(null)}>Position average</button>
        {Object.entries(PRESETS).map(([k, f]) => <button key={k} style={chip(false)} onClick={() => setBuild(f(base))}>{k}</button>)}
        {replaying && <span style={{ color: "#6f819c" }}>(the next rep — Again — uses it)</span>}
      </div>
      {open && BUILD_SLIDERS.map(([k, label, lo, hi, step, fmt]) => (
        <div key={k} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12 }}>
          <span style={{ width: 70, color: "#c8d3e3" }}>{label}</span>
          <input type="range" min={lo} max={hi} step={step} value={v[k]} onChange={(e) => setBuild({ ...v, [k]: +e.target.value })} style={{ flex: 1, maxWidth: 360 }} />
          <span style={{ width: 150, color: Math.abs(v[k] - base[k]) > 1e-9 ? "#ffd27a" : "#9fb0c8" }}>{fmt(v[k])}</span>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------------------------------- tuning
// Animation-wide sliders (src/sim/anim/tuning.js). A change is live right away (the replay re-animates); Save keeps
// it for the tester and the 3D tab. Gold = differs from the code's default.
function TunePanel({ saved, setSaved, onChange, setMsg }) {
  const [, force] = useState(0);
  const [openG, setOpenG] = useState(null);
  const bump = () => { force((x) => x + 1); onChange(); };
  const cur = tuningValues();
  const changed = Object.keys(cur).length;
  const key = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, +o[k].toFixed(6)]));
  const dirty = key(cur) !== key(saved);
  const save = () => api("/api/motion/anim-tuning", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ values: cur }) })
    .then((d) => { setSaved(d.values); setMsg(`Tuning saved (${Object.keys(d.values).length} changed from the code) — the 3D tab uses it too`); force((x) => x + 1); })
    .catch((e) => setMsg(`Tuning NOT saved: ${e.message}`));
  const fmt = (x) => (Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(3).replace(/0+$/, "").replace(/\.$/, ""));
  return (
    <div style={{ ...panel, gap: 6 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={head}>Tune (animation-wide)</span>
        <span style={{ fontSize: 12, color: "#9fb0c8" }}>{changed ? `${changed} changed from the code` : "the code's defaults"}{dirty ? " · not saved" : ""}</span>
        <span style={{ flex: 1 }} />
        <button style={btn(dirty)} onClick={save} disabled={!dirty}>Save tuning</button>
        <button style={mini} onClick={() => { applyTuning(saved); bump(); }} disabled={!dirty}>Back to saved</button>
        <button style={mini} onClick={() => { applyTuning({}); bump(); }} disabled={!changed}>Code defaults</button>
      </div>
      <div style={{ fontSize: 11, color: "#6f819c" }}>Every player, every rep — not this one. The replay above re-animates as you slide. Ratings groups scale with each man's own ratings (Player build above to try a different man).</div>
      {TUNE_GROUPS.map((g) => {
        const n = g.sliders.filter(([p]) => Math.abs(tuneValue(p) - DEFAULTS[p]) > 1e-9).length;
        const isOpen = openG === g.key;
        return (
          <div key={g.key} style={{ border: "1px solid #263247", borderRadius: 8, background: "#0f1726" }}>
            <div onClick={() => setOpenG(isOpen ? null : g.key)} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 10px", cursor: "pointer" }}>
              <span style={{ fontSize: 13, fontWeight: 800 }}>{isOpen ? "▾" : "▸"} {g.label}</span>
              {n > 0 && <span style={{ fontSize: 11, color: "#ffd27a" }}>{n} changed</span>}
              <span style={{ fontSize: 11, color: "#6f819c", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.note}</span>
            </div>
            {isOpen && (
              <div style={{ display: "grid", gap: 4, padding: "0 10px 8px" }}>
                {g.sliders.map(([p, label, lo, hi, step]) => {
                  const val = tuneValue(p), def = DEFAULTS[p], off = Math.abs(val - def) > 1e-9;
                  return (
                    <div key={p} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12 }}>
                      <span style={{ width: 230, color: off ? "#ffd27a" : "#c8d3e3" }} title={p}>{label}</span>
                      <input type="range" min={lo} max={hi} step={step} value={val} onChange={(e) => { setTune(p, +e.target.value); bump(); }} style={{ flex: 1, maxWidth: 380 }} />
                      <span style={{ width: 56, textAlign: "right", color: off ? "#ffd27a" : "#9fb0c8" }}>{fmt(val)}</span>
                      <button style={{ ...mini, visibility: off ? "visible" : "hidden" }} title={`code default ${fmt(def)}`} onClick={() => { setTune(p, def); bump(); }}>↺ {fmt(def)}</button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------------------------------- health
// The motion health check on this replay (src/sim/anim/health.js): what broke, not whether it looks right.
const HEALTH_FMT = { slide: (v) => `${v.toFixed(2)} yd/s`, pop: (v) => `${v.toFixed(2)} yd`, stretch: (v) => `${(v * 100).toFixed(0)}%`, hips: (v) => `${v.toFixed(2)} yd`, ball: (v) => `${v.toFixed(2)} yd`, nan: (v) => `${v}` };
function HealthPanel({ health, follow, take, onGo, onFollow }) {
  const me = health.find((r) => r.id === follow) || health[0];
  const others = health.filter((r) => r.id !== me.id && !r.ok);
  const tOf = (f) => { const r = take.frames[f]; return r ? `${r.fr.t.toFixed(2)} s` : ""; };
  return (
    <div style={{ ...panel, gap: 4 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <span style={head}>Health · {me.id}</span>
        <span style={{ fontSize: 12, fontWeight: 800, color: me.ok ? "#7fd49a" : "#ff8a8a" }}>{me.ok ? "✓ nothing broke" : `✗ ${me.checks.filter((c) => !c.ok).length} problem(s)`}</span>
        <span style={{ fontSize: 11, color: "#6f819c" }}>numbers for what broke (feet sliding, joints jumping, limbs stretching) — not whether it looks right</span>
      </div>
      {me.checks.map((c) => (
        <div key={c.key} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, padding: "2px 0" }}>
          <span style={{ width: 16, color: c.ok ? "#7fd49a" : "#ff8a8a" }}>{c.ok ? "✓" : "✗"}</span>
          <span style={{ width: 170, color: "#c8d3e3" }}>{c.label}</span>
          <span style={{ width: 90, color: c.ok ? "#9fb0c8" : "#ff8a8a" }}>{c.value == null ? "—" : HEALTH_FMT[c.key](c.value)}</span>
          <span style={{ width: 110, color: "#6f819c" }}>{c.key === "hips" ? "at least" : "limit"} {c.key === "stretch" ? `${Math.round(c.limit * 100)}%` : c.limit}</span>
          {c.frame >= 0 && c.value ? <button style={mini} onClick={() => onGo(c.frame)}>worst: frame {c.frame} ({tOf(c.frame)})</button> : null}
        </div>
      ))}
      {others.length > 0 && (
        <div style={{ fontSize: 11, color: "#9fb0c8", display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
          Others with problems (mostly film clips — blocks, tackles):
          {others.map((r) => <button key={r.id} style={mini} onClick={() => onFollow(r.id)}>{r.id}</button>)}
        </div>
      )}
    </div>
  );
}
