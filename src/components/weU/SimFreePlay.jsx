// src/components/weU/SimFreePlay.jsx
//
// We-Draft U's Free Play (/u/play): the Football Sim Lab, playable, in U's
// look. Pick any formation, play, front and coverage, snap it and run it
// yourself — the same engine, renderer and controls as /sim's Lab mode
// (pages/SimPage.js; the controls list is components/SimHelp.js's). No
// drives, no lessons: just reps.
import { useEffect, useRef, useState } from "react";
import { SimEngine } from "../../sim/engine";
import { OFFENSE_PLAYS, COVERAGES, FORMATIONS, FRONTS, coveragesFor } from "../../sim/playbook";
import { TUNING } from "../../sim/config";
import { createCamera, updateCamera, renderFrame, toField } from "../../sim/render";
import { toCssPx } from "../../utils/pageZoom";
import { CONTROLS } from "../SimHelp";
import { T, Icon } from "./ui";

const MAX_STEPS = 8;
const GOLD = "#f6a21d";
const START = { formation: "spreadWeak", play: "smash", front: "4-3", coverage: "tampa2", readEnd: "random", variance: false };
const SPEEDS = [0.25, 0.5, 1];

export default function SimFreePlay() {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const maskRef = useRef(null);
  const engineRef = useRef(null);
  const camRef = useRef(createCamera());
  const [config, setConfig] = useState(START);
  const [ui, setUi] = useState({ paused: false, speed: 1, autoReset: true, mask: false, debug: false, showArt: false, showDefArt: false, selectedId: null });
  const uiRef = useRef(ui);
  uiRef.current = ui;
  if (!engineRef.current) engineRef.current = new SimEngine(START);
  const update = (patch) => setUi((u) => ({ ...u, ...patch }));

  useEffect(() => { engineRef.current.setConfig(config); }, [config]);
  useEffect(() => { engineRef.current.autoReset = ui.autoReset; }, [ui.autoReset]);

  // Canvas size follows the card's width (and the window's height).
  useEffect(() => {
    const wrap = wrapRef.current;
    const fit = () => {
      const w = wrap.clientWidth;
      const h = Math.round(Math.max(340, Math.min(window.innerHeight - 220, w * 0.66)));
      const dpr = window.devicePixelRatio || 1;
      for (const c of [canvasRef.current, maskRef.current]) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      canvasRef.current.style.width = `${w}px`;
      canvasRef.current.style.height = `${h}px`;
      Object.assign(camRef.current, { W: w, H: h, dpr });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, []);

  // The loop: fixed-step sim, render every frame.
  useEffect(() => {
    const e = engineRef.current;
    const ctx = canvasRef.current.getContext("2d");
    const mctx = maskRef.current.getContext("2d");
    let raf;
    let last = performance.now();
    let acc = 0;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const u = uiRef.current;
      const real = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!u.paused) {
        acc += real * u.speed;
        let n = 0;
        while (acc >= TUNING.dt && n < MAX_STEPS) { e.step(TUNING.dt); acc -= TUNING.dt; n++; }
        if (n === MAX_STEPS) acc = 0;
      }
      const cam = camRef.current;
      updateCamera(cam, e, cam.W, cam.H, cam.dpr);
      // Carrying the ball, the cursor is a joystick (as in /sim).
      if (e.runnerControlled() && e.input.screen) e.input.mouse = toField(cam, e.input.screen.x, e.input.screen.y);
      renderFrame(ctx, mctx, cam, e, u, now);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Keyboard — the same keys as /sim's Lab.
  useEffect(() => {
    const e = engineRef.current;
    const typing = (ev) => /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(ev.target.tagName);
    const down = (ev) => {
      if (typing(ev) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const k = ev.key.toLowerCase();
      if (["w", "a", "s", "d"].includes(k)) {
        if ((k === "a" || k === "d" || k === "w") && e.runnerControlled()) {
          if (!ev.repeat) {
            if (k === "w") e.burst();
            else e.hardCut(k === "a" ? 1 : -1);
          }
        } else e.input.keys.add(k);
      } else if (k === " ") {
        ev.preventDefault();
        e.spaceAction();
      } else if (k === "r") e.reset();
      else if (k === "p") setUi((u) => ({ ...u, paused: !u.paused }));
      else if (k === "b") setUi((u) => ({ ...u, debug: !u.debug }));
      else if (k === "v") setUi((u) => ({ ...u, mask: !u.mask }));
      else if (k === "." && uiRef.current.paused) e.step(TUNING.dt);
      else if (k === "z" && !uiRef.current.showArt) setUi((u) => ({ ...u, showArt: true }));
      else if (k === "x" && !uiRef.current.showDefArt) setUi((u) => ({ ...u, showDefArt: true }));
    };
    const up = (ev) => {
      const k = ev.key.toLowerCase();
      e.input.keys.delete(k);
      if (k === "z") setUi((u) => ({ ...u, showArt: false }));
      if (k === "x") setUi((u) => ({ ...u, showDefArt: false }));
    };
    const blur = () => {
      e.input.keys.clear();
      setUi((u) => ({ ...u, showArt: false, showDefArt: false }));
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // Mouse: the QB's eyes, the runner's track, the throw.
  const screenPoint = (ev) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: toCssPx(ev.clientX - r.left), y: toCssPx(ev.clientY - r.top) };
  };
  const onMove = (ev) => {
    const input = engineRef.current.input;
    const s = screenPoint(ev);
    if (input.screen) input.moveAccum = (input.moveAccum || 0) + Math.hypot(s.x - input.screen.x, s.y - input.screen.y);
    input.screen = s;
    input.mouse = toField(camRef.current, s.x, s.y);
  };
  const onDown = (ev) => {
    if (ev.button !== 0) return;
    const e = engineRef.current;
    const s = screenPoint(ev);
    const pt = toField(camRef.current, s.x, s.y);
    e.input.mouse = pt;
    // Debug view: clicking a player (when you can't be throwing) inspects him.
    if (uiRef.current.debug && !e.canThrow()) {
      let best = null;
      for (const p of e.players) {
        const d = Math.hypot(p.x - pt.x, p.y - pt.y);
        if (d < 1.2 && (!best || d < best.d)) best = { id: p.id, d };
      }
      update({ selectedId: best ? best.id : null });
      return;
    }
    e.beginThrow(performance.now());
  };
  const onUp = (ev) => {
    if (ev.button !== 0) return;
    engineRef.current.releaseThrow(performance.now());
  };

  const setFormation = (formation) => setConfig((c) => {
    // Keep the play if it runs from here, else the first one that does.
    const ok = OFFENSE_PLAYS[c.play].formations.includes(formation);
    const play = ok ? c.play : Object.keys(OFFENSE_PLAYS).find((k) => OFFENSE_PLAYS[k].formations.includes(formation));
    return { ...c, formation, play };
  });
  const setFront = (front) => setConfig((c) => {
    const calls = coveragesFor(front);
    return { ...c, front, coverage: calls.includes(c.coverage) ? c.coverage : calls[0] };
  });
  // Buttons let go of focus, so Space snaps instead of pressing them again.
  const tap = (fn) => (ev) => { fn(); ev.currentTarget.blur(); };

  const field = (label, value, onChange, options) => (
    <label style={{ display: "grid", gap: 5, minWidth: 0, flex: "1 1 160px" }}>
      <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: "#94a3b8" }}>{label}</span>
      <select value={value} onChange={(ev) => { onChange(ev.target.value); ev.target.blur(); }} style={{
        height: 38, padding: "0 10px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.12)", background: "#111a2e", color: "#f8fafc",
        fontFamily: T.sans, fontSize: 14, fontWeight: 500, minWidth: 0, cursor: "pointer",
      }}>
        {options.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  );
  const tool = (on) => ({
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, height: 34, padding: "0 12px", borderRadius: 9, cursor: "pointer",
    fontFamily: T.sans, fontSize: 13, fontWeight: 600,
    background: on ? "rgba(246,162,29,0.16)" : "rgba(255,255,255,0.06)", color: on ? GOLD : "#e2e8f0",
    border: `1px solid ${on ? "rgba(246,162,29,0.45)" : "rgba(255,255,255,0.08)"}`,
  });
  const play = OFFENSE_PLAYS[config.play];

  return (
    <>
      <figure style={{ margin: 0, background: "#0b1220", borderRadius: 18, overflow: "hidden", boxShadow: "0 1px 2px rgba(15,23,42,0.1), 0 24px 48px -24px rgba(6,11,22,0.55)", fontFamily: T.sans }}>
        {/* The call. */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", padding: "14px 16px 12px" }}>
          {field("Formation", config.formation, setFormation, Object.entries(FORMATIONS).map(([k, v]) => [k, v.label]))}
          {field("Play", config.play, (v) => setConfig((c) => ({ ...c, play: v })), Object.entries(OFFENSE_PLAYS).filter(([, v]) => v.formations.includes(config.formation)).map(([k, v]) => [k, v.label]))}
          {field("Front", config.front, setFront, Object.entries(FRONTS))}
          {field("Coverage", config.coverage, (v) => setConfig((c) => ({ ...c, coverage: v })), coveragesFor(config.front).map((k) => [k, COVERAGES[k]]))}
          {play?.read && field("Read end", config.readEnd, (v) => setConfig((c) => ({ ...c, readEnd: v })), [["random", "Random"], ["sit", "Sits"], ["crash", "Crashes"]])}
        </div>

        <div ref={wrapRef} style={{ position: "relative", cursor: "crosshair" }}>
          <canvas ref={canvasRef} style={{ display: "block" }} aria-label="Free play field" onMouseMove={onMove} onMouseDown={onDown} onMouseUp={onUp} onContextMenu={(ev) => ev.preventDefault()} />
          <canvas ref={maskRef} style={{ display: "none" }} />
        </div>

        {/* The controls. */}
        <figcaption style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", flexWrap: "wrap" }}>
          <button type="button" onClick={tap(() => engineRef.current.snap())} style={{ ...tool(false), background: GOLD, color: T.navy, border: "none", fontWeight: 700 }}>
            <Icon name="play" size={13} stroke={0} style={{ fill: "currentColor" }} />Snap <span style={{ opacity: 0.65, fontWeight: 600 }}>(Space)</span>
          </button>
          <button type="button" onClick={tap(() => engineRef.current.reset())} style={tool(false)}><Icon name="restart" size={14} />Reset <span style={{ opacity: 0.55 }}>(R)</span></button>
          <button type="button" onClick={tap(() => update({ paused: !ui.paused }))} style={{ ...tool(ui.paused), width: 34, padding: 0 }} aria-label={ui.paused ? "Play" : "Pause"} title={ui.paused ? "Play (P)" : "Pause (P)"}>
            <Icon name={ui.paused ? "play" : "pause"} size={14} stroke={ui.paused ? 0 : 2.5} style={ui.paused ? { fill: "currentColor" } : undefined} />
          </button>
          <span style={{ display: "inline-flex", padding: 3, gap: 2, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 9 }}>
            {SPEEDS.map((v) => (
              <button key={v} type="button" onClick={tap(() => update({ speed: v }))} style={{ height: 26, padding: "0 9px", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 12, fontWeight: 600, fontFamily: T.sans, background: ui.speed === v ? "#f8fafc" : "transparent", color: ui.speed === v ? "#0b1220" : "#94a3b8" }}>{v}×</button>
            ))}
          </span>
          <span style={{ flex: 1 }} />
          <button type="button" onClick={tap(() => setConfig((c) => ({ ...c, variance: !c.variance })))} style={tool(config.variance)}
            title="Off: every player is exactly average, so a play runs the same way every time. On: each rep every player gets his own form.">
            Variance {config.variance ? "on" : "off"}
          </button>
          <button type="button" onClick={tap(() => update({ autoReset: !ui.autoReset }))} style={tool(ui.autoReset)} title="Tee the play back up after each rep">Auto-reset</button>
          <button type="button" onClick={tap(() => update({ showArt: !ui.showArt }))} style={tool(ui.showArt)} title="The offense's play art, pre-snap (or hold Z)">Offense art</button>
          <button type="button" onClick={tap(() => update({ showDefArt: !ui.showDefArt }))} style={tool(ui.showDefArt)} title="The defense's play art, pre-snap (or hold X)">Defense art</button>
        </figcaption>
      </figure>

      {/* How to play — one control per row. */}
      <section style={{ marginTop: 28, background: T.surface, border: `1px solid ${T.line}`, borderRadius: T.radius, boxShadow: T.shadow, overflow: "hidden" }}>
        <div style={{ padding: "14px 20px", fontFamily: T.display, fontWeight: 700, fontSize: 17, letterSpacing: "-0.01em", borderBottom: `1px solid ${T.line}`, display: "flex", alignItems: "center", gap: 8 }}>
          <Icon name="key" size={16} style={{ color: T.goldInk }} />Controls
        </div>
        {CONTROLS.map(([k, v], i) => (
          <div key={k} style={{ display: "flex", gap: 16, padding: "11px 20px", borderTop: i ? `1px solid ${T.line}` : "none", fontSize: 14, lineHeight: 1.5 }}>
            <span style={{ flex: "0 0 170px", fontWeight: 600, color: T.ink }}>{k}</span>
            <span style={{ flex: 1, color: T.text }}>{v}</span>
          </div>
        ))}
      </section>
    </>
  );
}
