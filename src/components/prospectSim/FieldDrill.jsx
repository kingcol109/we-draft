// src/components/prospectSim/FieldDrill.jsx — one rep of a position game (src/sim/drills: GAMES) in the 3D Football
// Sim view. Used by /arcade and by Prospect Sim (all-star practice, pro day, football training weeks). The game
// is the sim's bodies; this draws it the way the sim's 3D view draws a play — grabFrame → LiveStates → Animator →
// drawWorld — with the animation library, tuning and mocap the Motion Lab uses, so improvements there land here.
// (Off the local Motion Lab API — the live site — the library is empty and the bodies are built from the sim's own
// motion; no WebGL → mannequins.)
//
// Controls come from the game (meta.scheme):
//   keys   WASD / arrows move him (relative to the camera), Space = the action, a field click = the action — or,
//          for the QB games, a spot to throw to (1 / 2 / 3 = a receiver).
//   mouse  the pointer on the field steers his body, click = the press (punch, engage, tackle…), ← / → (or A / D)
//          are taps (chop, rip, mash), right-click = the spin. Space = click.
// Phones: keys games get a pad; mouse games steer by dragging on the field (a tap = click); the game's buttons.
import { useEffect, useMemo, useRef, useState } from "react";
import { makeLibrary, grabFrame, LiveStates, Animator, eventInfo, toScene, toSim, DT } from "../../sim/anim/animator";
import { bodiesOf } from "../../sim/anim/style";
import { applyTuning } from "../../sim/anim/tuning";
import { prepareMocap } from "../../sim/anim/mocap";
import { drawWorld, releaseCanvas } from "../simAdmin/sim3dDraw";
import { DrillSession, autoRep } from "../../sim/drills/positionDrills";
import { GOLD, LINE, SOFT, BEBAS, H, label, GOOD, BAD, useMobile } from "./ui";

// The animation library, loaded once (null pieces → the sim's own motion).
let libPromise = null;
const get = (url) => { try { return Promise.resolve(typeof fetch === "function" ? fetch(url) : null).then((r) => (r && r.ok ? r.json() : null)).catch(() => null); } catch { return Promise.resolve(null); } };
export function loadSimLibrary() {
  if (!libPromise) {
    libPromise = Promise.all(["/api/motion/clips", "/api/motion/anim", "/api/motion/animations", "/api/motion/anim-tuning", "/api/motion/mocap"].map(get))
      .then(([c, p, a, tu, mc]) => {
        if (tu?.values) applyTuning(tu.values);
        return makeLibrary(c, p || { off: [] }, a, { mocap: mc ? prepareMocap(mc) : null });
      })
      .catch(() => { try { return makeLibrary(null, { off: [] }, null, {}); } catch { return null; } });
  }
  return libPromise;
}

// A Prospect Sim game's player as the drill sees him: position, ratings, size.
export const prospectOf = (g) => ({ pos: g.player.pos, ratings: g.ratings, weight: g.player.weight, height: g.player.height });

const MOVE_KEYS = { w: "f", arrowup: "f", s: "b", arrowdown: "b", a: "l", arrowleft: "l", d: "r", arrowright: "r" };
const TAP_KEYS = { arrowleft: "tapL", a: "tapL", arrowright: "tapR", d: "tapR" };

// prospect: { pos, ratings, weight, height }; game: a GAMES id (default: his position's); level: the other side
// (1 = an average starter); onDone(result) after the result shows (doneDelay ms; null = never — the parent
// re-keys it for another rep).
export function FieldDrill({ prospect, game = null, seed = 1, level = 1, onDone, label: repLabel, doneDelay = 1500, height }) {
  const m = useMobile();
  const canvasRef = useRef(null);
  const S = useRef(null);
  const [lib, setLib] = useState(null);
  const [hud, setHud] = useState({ t: -1, pop: "", meter: null, hint: "" });
  const [result, setResult] = useState(null);
  const session = useMemo(() => new DrillSession({ prospect, game, seed, level }), [seed, game]); // eslint-disable-line react-hooks/exhaustive-deps
  const meta = session.meta;
  const mouse = meta.scheme === "mouse";
  useEffect(() => { let on = true; loadSimLibrary().then((l) => { if (on) setLib(l || false); }); return () => { on = false; }; }, []);
  // the canvas's 3D context goes with it
  useEffect(() => { const cv = canvasRef.current; return () => releaseCanvas(cv); }, []);

  const finish = (r) => {
    if (S.current?.done) return;
    if (S.current) S.current.done = true;
    setResult(r);
    if (doneDelay != null) setTimeout(() => onDone && onDone(r), doneDelay);
    else if (onDone) onDone(r);
  };
  // AUTO REP: his ratings play it out.
  const auto = () => finish(autoRep({ prospect, game: meta.id, seed, level }));

  useEffect(() => {
    if (lib === null) return undefined;
    const e = session;
    const s = { keys: new Set(), press: {}, aim: null, throwTo: null, pointer: null, live: new LiveStates(), anim: null, clock: 0, camera: null, target: null, done: false, tail: 0 };
    S.current = s;
    const youTeam = e.you.team;
    const cam0 = { pitch: 22, dist: 12, yaw: 18, ahead: mouse ? 0 : 2, ...(meta.cam || {}) };
    const pointerOnField = () => {
      if (!s.pointer || !s.camera?.unproject) return null;
      const g = s.camera.unproject(s.pointer[0], s.pointer[1]);
      return g ? toSim(g[0], g[1]) : null;
    };
    const inputOf = () => {
      const k = s.keys;
      let dir = null;
      if (!mouse) {
        const fx = (k.has("f") ? 1 : 0) - (k.has("b") ? 1 : 0), rx = (k.has("r") ? 1 : 0) - (k.has("l") ? 1 : 0);
        if (fx || rx) {
          // relative to the camera: forward = into the screen
          const F = s.camera ? (() => { const c = [s.camera.target[0] - s.camera.eye[0], s.camera.target[1] - s.camera.eye[1]]; const l = Math.hypot(c[0], c[1]) || 1; return [c[0] / l, c[1] / l]; })() : [youTeam === "D" ? -1 : 1, 0];
          const R = [F[1], -F[0]];
          const v = [F[0] * fx + R[0] * rx, F[1] * fx + R[1] * rx];
          dir = Math.atan2(v[0], -v[1]);
        }
      }
      const out = { dir, half: k.has("shift"), aim: s.aim, throwTo: s.throwTo, mouse: mouse ? pointerOnField() : null, ...s.press };
      s.press = {}; s.aim = null; s.throwTo = null;
      return out;
    };
    let raf, last = performance.now(), acc = 0, lastHud = 0;
    const ring = (c, cm, x, y, r, color) => {
      const g = toScene(x, y);
      const a = cm.project([g[0], g[1], 0.02]), b = cm.project([g[0] + r, g[1], 0.02]);
      if (!a) return;
      const rr = b ? Math.max(4, Math.hypot(b[0] - a[0], b[1] - a[1])) : 9;
      c.beginPath(); c.arc(a[0], a[1], rr, 0, Math.PI * 2); c.strokeStyle = color; c.lineWidth = 2; c.stroke();
    };
    const poly = (c, cm, pts, color) => {
      const ps = pts.map((p) => { const g = toScene(p.x, p.y); return cm.project([g[0], g[1], 0.02]); });
      if (ps.some((p) => !p)) return;
      c.beginPath(); ps.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath();
      c.strokeStyle = color; c.lineWidth = 2; c.setLineDash([6, 5]); c.stroke(); c.setLineDash([]);
      c.fillStyle = color.replace(/[\d.]+\)$/, "0.08)"); c.fill();
    };
    const tick = (now) => {
      acc += Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
      let n = 0;
      while (acc >= DT && n < 8 && !s.done) {
        acc -= DT; n++;
        e.step(inputOf(), DT);
        const t = e.startedAt == null ? -1 : e.sinceSnap;
        const fr = grabFrame(e, t);
        if (!s.anim && lib) s.anim = new Animator(lib, { first: fr, seed: e.seed, bodies: bodiesOf(e) });
        s.clock += DT;
        const evs = e.timeline;
        const states = s.live.update(fr, { t, isRun: e.playType === "run", assign: e.assign, ev: eventInfo(evs, false, t), endT: e.result ? e.endAt - e.startedAt : Infinity, throwing: false, lookahead: false });
        s.frame = fr;
        s.out = s.anim ? s.anim.frame(fr, states, { t, clock: s.clock, events: evs, toKey: 0.25, throwing: false }) : null;
        if (e.result) { s.tail += DT; if (s.tail > 1.1) finish(e.result); }
      }
      const cv = canvasRef.current;
      if (cv && s.frame && !s.done) {
        const you = s.frame.players.find((p) => p.id === e.you.id) || s.frame.players[0];
        const yr = toScene(you.x, you.y);
        const ahead = (cam0.ahead ?? 2) * (youTeam === "D" ? -1 : 1);
        const tgt = [yr[0] + ahead, yr[1], 0.9];
        s.target = s.target ? s.target.map((x, i) => x + (tgt[i] - x) * 0.1) : tgt;
        const camState = { yaw: (youTeam === "D" ? 0 : 180) + (cam0.yaw || 0), pitch: cam0.pitch, dist: cam0.dist, target: s.target };
        const ball = s.out ? s.out.ball : [toScene(e.ball.x, e.ball.y)[0], toScene(e.ball.x, e.ball.y)[1], e.ball.z || 0];
        const poses = s.out ? s.out.poses : null;
        if (poses) {
          const { camera } = drawWorld(cv, camState, {
            frame: s.frame, poses, ball, highlight: you.id,
            overlay: (c, cm) => {
              (e.marks || []).forEach((mk) => (mk.poly ? poly(c, cm, mk.poly, mk.color || "rgba(255,255,255,.5)") : ring(c, cm, mk.x, mk.y, mk.r || 0.9, mk.color || "rgba(246,162,29,.9)")));
              // the receivers' numbers for the QB games
              if (meta.clickAims && e.rcv && !e.flight) {
                e.rcv.forEach((r, i) => {
                  const g = toScene(r.x, r.y); const a = cm.project([g[0], g[1], 2.3]);
                  if (a) { c.font = "bold 14px Arial"; c.fillStyle = "#f6a21d"; c.textAlign = "center"; c.fillText(String(i + 1), a[0], a[1]); }
                });
              }
              // mouse games: where the pointer is steering him
              const pt = mouse && pointerOnField();
              if (pt && !e.result) ring(c, cm, pt.x, pt.y, 0.45, "rgba(255,255,255,.55)");
            },
          });
          s.camera = camera ? { ...camera, target: camState.target } : null;
        }
      }
      if (now - lastHud > 100) { lastHud = now; setHud({ t: e.startedAt == null ? -1 : e.sinceSnap, pop: e.popups.length && e.t - e.popups[e.popups.length - 1].t < 1.6 ? e.popups[e.popups.length - 1].text : "", meter: e.meter ? { ...e.meter } : null, hint: e.hint || "" }); }
      if (!s.done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const typing = (ev) => /^(INPUT|SELECT|TEXTAREA)$/.test(ev.target?.tagName || "");
    const down = (ev) => {
      if (typing(ev)) return;
      const k = ev.key.toLowerCase();
      if (k === "shift") { s.keys.add("shift"); return; }
      if (k === " ") { ev.preventDefault(); if (!ev.repeat) { s.press.action = true; if (mouse) s.press.click = true; } return; }
      if (mouse) {
        if (TAP_KEYS[k]) { ev.preventDefault(); if (!ev.repeat) s.press[TAP_KEYS[k]] = true; }
        if (k === "s" || k === "arrowdown") { ev.preventDefault(); if (!ev.repeat) s.press.rclick = true; }
        return;
      }
      if (MOVE_KEYS[k]) { ev.preventDefault(); s.keys.add(MOVE_KEYS[k]); return; }
      if (meta.clickAims && e.rcv && ["1", "2", "3"].includes(k)) s.throwTo = e.rcv[Number(k) - 1]?.id;
    };
    const up = (ev) => { const k = ev.key.toLowerCase(); s.keys.delete(MOVE_KEYS[k] || k); };
    const blur = () => s.keys.clear();
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    return () => { s.done = true; cancelAnimationFrame(raf); window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, [lib, session]); // eslint-disable-line react-hooks/exhaustive-deps

  // The field: the pointer steers (mouse games), a click is the press — or a throw spot (QB games).
  const at = (ev) => { const r = canvasRef.current.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  const onMove = (ev) => {
    const s = S.current; if (!s) return;
    if (ev.pointerType === "mouse" || ev.buttons) s.pointer = at(ev);
  };
  const onDown = (ev) => {
    const s = S.current; if (!s) return;
    ev.preventDefault();
    s.pointer = at(ev);
    if (ev.button === 2) { s.press.rclick = true; return; }
    if (meta.clickAims) {
      if (s.camera?.unproject) { const g = s.camera.unproject(s.pointer[0], s.pointer[1]); if (g) s.aim = toSim(g[0], g[1]); }
      return;
    }
    // touch on a mouse game: a drag steers, only a quick tap is the press
    if (mouse && ev.pointerType !== "mouse") { s.touch = { t: performance.now(), at: s.pointer }; return; }
    s.press.click = true;
    s.press.action = true;
  };
  const onUp = (ev) => {
    const s = S.current; if (!s || !s.touch) return;
    const p = at(ev);
    if (performance.now() - s.touch.t < 220 && Math.hypot(p[0] - s.touch.at[0], p[1] - s.touch.at[1]) < 14) { s.press.click = true; s.press.action = true; }
    s.touch = null;
  };
  const hold = (k) => ({
    onPointerDown: (ev) => { ev.preventDefault(); S.current?.keys.add(k); },
    onPointerUp: () => S.current?.keys.delete(k), onPointerLeave: () => S.current?.keys.delete(k), onPointerCancel: () => S.current?.keys.delete(k),
  });
  const tap = (fn) => ({ onPointerDown: (ev) => { ev.preventDefault(); fn(); }, onClick: (ev) => { if (ev.detail === 0) fn(); } });
  const press = (k) => () => { const s = S.current; if (!s) return; s.press[k] = true; if (k === "click") s.press.action = true; if (k === "action" && mouse) s.press.click = true; };
  const pad = { width: 54, height: 54, borderRadius: 14, border: `1px solid ${LINE}`, background: "rgba(11,20,38,.85)", color: "#fff", fontSize: 20, touchAction: "none", userSelect: "none", cursor: "pointer" };
  const buttons = meta.buttons || (meta.clickAims ? [] : [{ label: "GO", input: "action" }]);
  const clock = hud.t < 0 ? "SET" : `${hud.t.toFixed(1)}s`;
  const canvasH = height || (m ? "44vh" : "min(52vh, 460px)");
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div style={{ ...H, fontSize: m ? 22 : 26 }}>{meta.title}{repLabel ? <span style={{ color: SOFT, fontSize: m ? 15 : 17 }}> · {repLabel}</span> : null}{session.concept ? <span style={{ color: GOLD, fontSize: m ? 15 : 17 }}> · {session.concept.toUpperCase()}</span> : null}</div>
        <div style={{ fontFamily: BEBAS, fontSize: 22, color: "#fff" }}>{clock}</div>
      </div>
      <div style={{ color: SOFT, fontSize: 13, fontWeight: 700 }}>{m ? meta.touch : meta.how} {hud.t < 0 && (mouse ? "Your first click or key starts the rep." : "First move starts the rep.")}</div>
      <div style={{ position: "relative", borderRadius: 14, overflow: "hidden", border: `1px solid ${LINE}`, background: "#0e2a18" }}>
        <canvas ref={canvasRef} onPointerMove={onMove} onPointerDown={onDown} onPointerUp={onUp} onContextMenu={(ev) => ev.preventDefault()}
          style={{ width: "100%", height: canvasH, display: "block", touchAction: "none", cursor: mouse ? "crosshair" : meta.clickAims ? "crosshair" : "default" }} />
        {lib === null && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: SOFT, fontWeight: 800 }}>Loading the field…</div>}
        {hud.meter && !result && (
          <div style={{ position: "absolute", left: 12, top: 12, width: m ? 130 : 180 }}>
            <div style={{ ...label, fontSize: 9, color: "#fff" }}>{hud.meter.label}</div>
            <div style={{ height: 8, borderRadius: 99, background: "rgba(7,13,24,.7)", overflow: "hidden", marginTop: 3 }}>
              <div style={{ width: `${Math.round(Math.max(0, Math.min(1, hud.meter.value)) * 100)}%`, height: "100%", background: hud.meter.color || GOLD, transition: "width .1s" }} />
            </div>
          </div>
        )}
        {hud.hint && !result && !hud.pop && (
          <div style={{ position: "absolute", left: 0, right: 0, bottom: m ? 76 : 14, textAlign: "center", pointerEvents: "none" }}>
            <span className="ps-pop" style={{ ...H, fontSize: m ? 20 : 24, color: GOLD, padding: "3px 12px", borderRadius: 10, background: "rgba(7,13,24,.7)" }}>{hud.hint}</span>
          </div>
        )}
        {(hud.pop || result) && (
          <div className="ps-pop" style={{ position: "absolute", left: 0, right: 0, top: 12, textAlign: "center", pointerEvents: "none" }}>
            <div style={{ display: "inline-block", maxWidth: "88%", padding: "6px 16px", borderRadius: 12, background: "rgba(7,13,24,.8)" }}>
              <div style={{ ...H, fontSize: m ? 24 : 30, color: result ? (result.win ? GOOD : BAD) : GOLD }}>{result ? (result.win ? "WON THE REP" : "LOST THE REP") : hud.pop}</div>
              {result && <div style={{ color: "#fff", fontWeight: 800, fontSize: m ? 13 : 15 }}>{result.text}</div>}
            </div>
          </div>
        )}
        {m && !result && !mouse && (
          <div style={{ position: "absolute", left: 10, bottom: 10, display: "grid", gridTemplateColumns: "54px 54px 54px", gap: 4 }}>
            <span /><button aria-label="Forward" style={pad} {...hold("f")}>▲</button><span />
            <button aria-label="Left" style={pad} {...hold("l")}>◀</button><button aria-label="Back" style={pad} {...hold("b")}>▼</button><button aria-label="Right" style={pad} {...hold("r")}>▶</button>
          </div>
        )}
        {m && !result && (
          <div style={{ position: "absolute", right: 10, bottom: 10, display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: mouse ? "100%" : "52%" }}>
            {meta.clickAims && session.rcv
              ? session.rcv.map((r, i) => <button key={r.id} style={{ ...pad, width: 58, fontFamily: BEBAS, fontSize: 18, borderColor: GOLD }} {...tap(() => { if (S.current) S.current.throwTo = r.id; })}>{i + 1}</button>)
              : buttons.map((b) => <button key={b.label} style={{ ...pad, width: b.label.length > 2 ? 86 : 58, height: 58, fontFamily: BEBAS, fontSize: 17, borderColor: GOLD }} {...tap(press(b.input))}>{b.label}</button>)}
          </div>
        )}
      </div>
      {!result && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ ...label, fontSize: 10 }}>{session.side === "O" ? "YOU'RE ON OFFENSE" : "YOU'RE ON DEFENSE"} · THE OTHER SIDE IS A CPU STARTER</span>
          <button onClick={auto} style={{ minHeight: 40, padding: "0 16px", borderRadius: 999, border: `1px solid ${LINE}`, background: "transparent", color: SOFT, fontFamily: BEBAS, fontSize: 17, letterSpacing: "0.05em", cursor: "pointer" }}>AUTO REP</button>
        </div>
      )}
    </div>
  );
}
