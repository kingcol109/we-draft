// src/components/weU/SimDemo.jsx
//
// We-Draft U's live sim demonstration — a `sim` block (utils/weU.js). The
// same engine and renderer as /sim's Learn mode, packaged as a card that
// runs itself: set the field up, play the overlay pre-snap, snap on
// autopilot, loop (rotating through `rotate` setups, one per rep).
//
//   mode "play"    — snaps and loops. Pass plays end the rep `cut` seconds
//                    after the snap (the autopilot doesn't throw yet, so the
//                    demo is the routes developing).
//   mode "diagram" — holds pre-snap: the alignment, with play art on.
//
// Each card has its own engine; it only runs while on screen. Every demo
// uses the same ball spot (the sim's line of scrimmage is a module-level
// value, set on every reset), so several cards on a page don't disagree.
import { useEffect, useRef, useState } from "react";
import { SimEngine } from "../../sim/engine";
import { OFFENSE_PLAYS, coveragesFor, FRONTS, COVERAGES } from "../../sim/playbook";
import { TUNING } from "../../sim/config";
import { createCamera, updateCamera, renderFrame, demoLength } from "../../sim/render";
import { T, Icon } from "./ui";

const SPOT = 85; // the far 25, as in /sim's Learn mode
const MAX_STEPS = 8;
const GOLD = "#f6a21d";

// A setup, made valid (a play only runs from its formations; a front only
// has some coverages) and pinned to the shared spot.
function fieldConfig(setup, juice) {
  const c = { readEnd: "random", ...setup, ballOn: SPOT, lineToGain: undefined, variance: false, juice: juice || undefined };
  delete c.run;
  const p = OFFENSE_PLAYS[c.play] || OFFENSE_PLAYS.insideZone;
  if (!OFFENSE_PLAYS[c.play]) c.play = "insideZone";
  if (!p.formations.includes(c.formation)) c.formation = p.formations[0];
  if (!FRONTS[c.front]) c.front = "over";
  const calls = coveragesFor(c.front);
  if (!calls.includes(c.coverage)) c.coverage = calls[0];
  if (c.seed === "" || c.seed == null) delete c.seed;
  else c.seed = Number(c.seed);
  return c;
}

export const describeSetup = (s = {}) => {
  const play = OFFENSE_PLAYS[s.play];
  return [play?.label, FRONTS[s.front], COVERAGES[s.coverage]].filter(Boolean).join(" · ");
};

export default function SimDemo({ spec, compact = false }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const maskRef = useRef(null);
  const engineRef = useRef(null);
  const camRef = useRef(createCamera());
  const specRef = useRef(spec);
  specRef.current = spec;
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(spec.speed || 0.5);
  const [visible, setVisible] = useState(false);
  const [rep, setRep] = useState(0);
  const runRef = useRef({ paused, speed, visible, restart: 0 });
  runRef.current.paused = paused;
  runRef.current.speed = speed;
  runRef.current.visible = visible;
  const rotation = Array.isArray(spec.rotate) && spec.rotate.length ? spec.rotate : null;
  const repCount = rotation ? rotation.length : 1;

  // (Re)build the field whenever the spec changes (the manager's preview).
  const specKey = JSON.stringify(spec);
  useEffect(() => {
    const s = specRef.current;
    const first = rotation ? rotation[0] : s.setup || {};
    const cfg = fieldConfig(first, s.juice);
    if (!engineRef.current) engineRef.current = new SimEngine(cfg);
    else engineRef.current.setConfig(cfg);
    const e = engineRef.current;
    e.autoReset = true;
    e.autopilot = s.mode === "diagram" ? null : { run: first.run || s.run || "read" };
    camRef.current.y = SPOT + 8;
    runRef.current.restart += 1;
    runRef.current.rep = 0;
    setRep(0);
    setSpeed(s.speed || 0.5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specKey]);

  // Canvas size follows the card's width.
  useEffect(() => {
    const wrap = wrapRef.current;
    const fit = () => {
      const w = wrap.clientWidth;
      const h = Math.round(Math.max(240, Math.min(compact ? 380 : 540, w * 0.62)));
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
    return () => ro.disconnect();
  }, [compact]);

  // Only run on screen.
  useEffect(() => {
    const io = new IntersectionObserver(([en]) => setVisible(en.isIntersecting), { threshold: 0.25 });
    io.observe(wrapRef.current);
    return () => io.disconnect();
  }, []);

  // The loop.
  useEffect(() => {
    const ctx = canvasRef.current.getContext("2d");
    const mctx = maskRef.current.getContext("2d");
    let raf;
    let last = performance.now();
    let acc = 0;
    let preT = 0; // seconds this rep has sat pre-snap
    let seenRestart = -1;
    let lastState = null;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const r = runRef.current;
      const e = engineRef.current;
      const s = specRef.current;
      if (!e) return;
      const real = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (seenRestart !== r.restart) { seenRestart = r.restart; preT = 0; lastState = e.state; }
      if (!r.visible) return;
      const diagram = s.mode === "diagram";
      const rot = Array.isArray(s.rotate) && s.rotate.length ? s.rotate : null;

      // A rep ended and teed back up: the next setup in the rotation.
      if (lastState === "PLAY_END" && e.state === "PRE_SNAP") {
        preT = 0;
        if (rot) {
          r.rep = ((r.rep || 0) + 1) % rot.length;
          setRep(r.rep);
          const next = rot[r.rep];
          e.setConfig(fieldConfig(next, s.juice));
          e.autopilot = { run: next.run || s.run || "read" };
        }
      }
      lastState = e.state;

      if (!r.paused) {
        if (e.state === "PRE_SNAP") preT += real;
        // Snap once the overlay has played (or after a beat with none) and
        // the players' pre-snap read has settled.
        const hold = s.overlay ? demoLength(s.overlay) + 0.5 : s.art && s.art !== "none" ? 2.6 : 1.2;
        if (!diagram && e.state === "PRE_SNAP" && preT > hold && e.t >= 2) {
          e.snap();
          preT = 0;
        }
        // Pass plays: the autopilot can't throw — end the rep once the
        // routes have shown.
        if (!diagram && e.playType === "pass" && e.state !== "PRE_SNAP" && e.state !== "PLAY_END" && e.sinceSnap > (Number(s.cut) || 3.2)) {
          e.reset();
          lastState = "PLAY_END"; // (counts as a finished rep for the rotation)
        }
        acc += real * r.speed;
        let n = 0;
        while (acc >= TUNING.dt && n < MAX_STEPS) { e.step(TUNING.dt); acc -= TUNING.dt; n++; }
        if (n === MAX_STEPS) acc = 0;
      }
      const cam = camRef.current;
      updateCamera(cam, e, cam.W, cam.H, cam.dpr);
      const art = s.art || "none";
      const ui = {
        // (The "watch" line sits under the card, readable at any width — not
        // also on the field, where it covers players on a phone.)
        demo: s.overlay || null, demoT: preT, demoKicker: s.kicker || "", demoWatch: null, demoFrontBar: true,
        showArt: art === "offense" || art === "both", showDefArt: art === "defense" || art === "both",
        paused: r.paused, speed: r.speed,
      };
      renderFrame(ctx, mctx, cam, e, ui, now);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const replay = () => {
    const e = engineRef.current;
    if (!e) return;
    const s = specRef.current;
    const first = rotation ? rotation[0] : s.setup || {};
    e.setConfig(fieldConfig(first, s.juice));
    e.autopilot = s.mode === "diagram" ? null : { run: first.run || s.run || "read" };
    runRef.current.rep = 0;
    runRef.current.restart += 1;
    setRep(0);
    setPaused(false);
  };

  const btn = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, height: 32, padding: "0 11px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", color: "#e2e8f0", borderRadius: 9, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: T.sans };
  const live = spec.mode !== "diagram";
  return (
    <figure className="wu-sim" style={{ margin: 0, background: "#0b1220", borderRadius: 18, overflow: "hidden", boxShadow: "0 1px 2px rgba(15,23,42,0.1), 0 24px 48px -24px rgba(6,11,22,0.55)", fontFamily: T.sans }}>
      <style>{`@keyframes wuPulse { 0% { box-shadow: 0 0 0 0 rgba(246,162,29,0.55); } 70% { box-shadow: 0 0 0 7px rgba(246,162,29,0); } 100% { box-shadow: 0 0 0 0 rgba(246,162,29,0); } }`}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 11.5, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: GOLD }}>
          <span style={{ width: 7, height: 7, borderRadius: 9, background: GOLD, animation: live && !paused && visible ? "wuPulse 1.8s infinite" : "none" }} />
          {live ? "Live sim" : "Diagram"}
        </span>
        <span style={{ color: "#f8fafc", fontWeight: 600, fontSize: 14, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {spec.label || describeSetup(rotation ? rotation[0] : spec.setup)}
        </span>
        {repCount > 1 && (
          <span style={{ display: "inline-flex", gap: 4 }} aria-label={`Rep ${rep + 1} of ${repCount}`}>
            {Array.from({ length: repCount }, (_, i) => (
              <span key={i} style={{ width: i === rep ? 16 : 6, height: 6, borderRadius: 9, background: i === rep ? GOLD : "rgba(255,255,255,0.2)", transition: "width .25s" }} />
            ))}
          </span>
        )}
      </div>
      <div ref={wrapRef} style={{ position: "relative" }}>
        <canvas ref={canvasRef} style={{ display: "block" }} aria-label={spec.watch || "Sim demonstration"} />
        <canvas ref={maskRef} style={{ display: "none" }} />
      </div>
      <figcaption style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", flexWrap: "wrap" }}>
        <button type="button" style={{ ...btn, width: 32, padding: 0 }} onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play" : "Pause"} title={paused ? "Play" : "Pause"}>
          <Icon name={paused ? "play" : "pause"} size={14} stroke={paused ? 0 : 2.5} style={paused ? { fill: "currentColor" } : undefined} />
        </button>
        <button type="button" style={{ ...btn, width: 32, padding: 0 }} onClick={replay} aria-label="Restart" title="Restart"><Icon name="restart" size={14} /></button>
        {live && (
          <span style={{ display: "inline-flex", padding: 3, gap: 2, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 9 }}>
            {[0.5, 1].map((v) => (
              <button key={v} type="button" onClick={() => setSpeed(v)} style={{ height: 24, padding: "0 9px", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 12, fontWeight: 600, fontFamily: T.sans, background: speed === v ? "#f8fafc" : "transparent", color: speed === v ? "#0b1220" : "#94a3b8" }}>{v}×</button>
            ))}
          </span>
        )}
        {spec.watch && (
          <span style={{ display: "flex", gap: 8, alignItems: "flex-start", color: "#cbd5e1", fontSize: 13.5, lineHeight: 1.5, flex: "1 1 240px", marginLeft: 6 }}>
            <Icon name="eye" size={15} style={{ color: GOLD, marginTop: 2 }} />
            {spec.watch}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
