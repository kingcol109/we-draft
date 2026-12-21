// src/components/simAdmin/sim3dDraw.js — draws one moment of the 3D view (shared by the rep viewer, live play and the
// Animation Tester): the field, the players, the ball with its shadow, and optionally the 2D sim's own spots under
// everyone.
//
// Players are MODELS by default (sim3dModels.js: Blender-built bodies in three.js, drawn on their own WebGL canvas
// and copied in between the field and the labels), or the plain MANNEQUINS (front-only jersey numbers) — the
// "Players" switch, remembered on this computer. Until the model has loaded (or if it can't: no WebGL, the local
// Motion Lab API isn't running, no model built yet) the mannequins draw.
import { useEffect, useState } from "react";
import { drawScene, makeCamera } from "../../utils/motion/scene";
import { toScene, dirToScene, losScene } from "../../sim/anim/animator";
import { JERSEYS } from "../../sim/anim/profiles";
import badgeSrc from "../../assets/wd-badge.png";
import wordmarkSrc from "../../assets/Logo2.png";

// the logos painted on the field (user, 2026-12-16: "use actual logos on the field"): the WD badge at midfield, the
// We-Draft.com wordmark (white, gold outline) in both end zones
const FIELD_ART = {};
if (typeof Image !== "undefined") {
  const load = (k, src) => { const im = new Image(); im.onload = () => { FIELD_ART[k] = im; }; im.src = src; };
  load("mid", badgeSrc); load("ez", wordmarkSrc);
}

export const OFF_COLORS = { body: "#f6a21d", trim: "#7a4a00", skin: "#c9a27e", number: "#ffffff" };
export const DEF_COLORS = { body: "#dfe7f5", trim: "#0055a5", skin: "#c9a27e", number: "#0055a5" };
// the models' uniforms
export const OFF_UNIFORM = { jersey: "#f6a21d", pants: "#f2f2f2", socks: "#f6a21d", helmet: "#7a4a00", mask: "#2a2d33", number: "#ffffff", numberOutline: "#7a4a00" };
export const DEF_UNIFORM = { jersey: "#eef2f8", pants: "#0055a5", socks: "#0055a5", helmet: "#0055a5", mask: "#c9ced6", number: "#0055a5", numberOutline: "#ffffff" };

// ---------------------------------------------------------------------------------------------- Models / Mannequins
const PREF = "sim3d.bodies";
const listeners = new Set();
export function getBodies() {
  try { return window.localStorage.getItem(PREF) === "mannequins" ? "mannequins" : "models"; } catch { return "models"; }
}
export function setBodies(v) {
  try { window.localStorage.setItem(PREF, v); } catch { /* private mode */ }
  listeners.forEach((f) => f(v));
}
// React: [bodies, setBodies] for a "Players: Models | Mannequins" switch
export function useBodies() {
  const [v, setV] = useState(getBodies);
  useEffect(() => { listeners.add(setV); return () => { listeners.delete(setV); }; }, []);
  return [v, setBodies];
}

// ---------------------------------------------------------------------------------------------- Running / Film
// (user, 2026-12-16) Running: "mocap" (Mixamo, mocap.js — default) | "old" (the hand-built body, to compare).
// Film: "approved" (default — only Approved library animations play) | "drafts" (every switched-on one, as before).
const ANIM_PREFS = { run: { key: "sim3d.run", def: "mocap", vals: ["mocap", "old"] }, film: { key: "sim3d.film", def: "approved", vals: ["approved", "drafts"] } };
const animListeners = new Set();
export function getAnimPref(name) {
  const p = ANIM_PREFS[name];
  try { const v = window.localStorage.getItem(p.key); return p.vals.includes(v) ? v : p.def; } catch { return p.def; }
}
export function setAnimPref(name, v) {
  try { window.localStorage.setItem(ANIM_PREFS[name].key, v); } catch { /* private mode */ }
  animListeners.forEach((f) => f());
}
// React: { run, film } — re-renders when either switch changes
export function useAnimPrefs() {
  const read = () => ({ run: getAnimPref("run"), film: getAnimPref("film") });
  const [v, setV] = useState(read);
  useEffect(() => { const f = () => setV(read()); animListeners.add(f); return () => { animListeners.delete(f); }; }, []);
  return v;
}
// mocap: whether the Mixamo clips loaded (null = not there — the switch says so)
export function AnimSwitches({ chip, mocap }) {
  const { run } = useAnimPrefs(); // (re-renders the chips when a switch changes)
  const btn = (name, val, label) => <button style={chip(getAnimPref(name) === val)} onClick={(e) => { setAnimPref(name, val); e.currentTarget.blur(); }}>{label}</button>;
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ fontSize: 11, color: "#9fb0c8" }}>Running</span>
      {btn("run", "mocap", "Mocap")}{btn("run", "old", "Old")}
      {run === "mocap" && !mocap && <span style={{ fontSize: 11, color: "#c9a227" }}>(no Mixamo clips — library/mixamo)</span>}
      <span style={{ fontSize: 11, color: "#9fb0c8", marginLeft: 8 }}>Film</span>
      {btn("film", "approved", "Approved only")}{btn("film", "drafts", "All drafts")}
    </span>
  );
}

// one model layer per canvas; the model loads once (status: null → "loading" → "ready" | "failed")
const layers = new WeakMap();
const lastArgs = new WeakMap();
let modelsMod = null, status = null, failure = "";
export const modelStatus = () => ({ status, failure });
function webglOk() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}
function ensureModels(cv) {
  if (status === "ready") return true;
  if (status === null) {
    if (!webglOk()) { status = "failed"; failure = "no WebGL"; return false; }
    status = "loading";
    const extra = {};
    import("./sim3dModels").then((m) => m.loadTemplates((build, t) => {
      // a bigger build (big / line) came in: every layer swaps its players of that build
      extra[build] = t;
      if (!modelsMod) return;
      modelsMod.tpls[build] = t;
      allLayers.forEach((L) => L.setTemplate(t, build));
      redrawAll(true);
    }).then((tpls) => {
      modelsMod = { ...m, tpls: { ...extra, ...tpls } };
      status = "ready";
      redrawAll();
    })).catch((e) => { status = "failed"; failure = e && e.message ? e.message : String(e); console.warn("[3D] player models unavailable — mannequins:", failure); redrawAll(); });
  }
  if (status === "loading") pending.add(cv);
  return false;
}
const pending = new Set();
const statusListeners = new Set();
const drawn = new Set(); // canvases drawn with models (redrawn when a build arrives)
const allLayers = new Set();
function redrawAll(all) {
  statusListeners.forEach((f) => f(status));
  const redo = (cv) => { const a = lastArgs.get(cv); if (a && cv.isConnected) drawWorld(cv, a[0], a[1]); };
  pending.forEach(redo); pending.clear();
  if (all) drawn.forEach((cv) => { if (cv.isConnected) redo(cv); else drawn.delete(cv); });
}
function layerFor(cv) {
  let L = layers.get(cv);
  if (!L) {
    L = new modelsMod.ModelLayer();
    Object.entries(modelsMod.tpls).forEach(([b, t]) => L.setTemplate(t, b));
    layers.set(cv, L); allLayers.add(L);
  }
  drawn.add(cv);
  return L;
}

// A canvas that's going away (a drill rep closing): free its model layer's WebGL context — every canvas gets its own
// renderer, and a page that mounts rep after rep (/arcade, Prospect Sim) runs out of memory otherwise.
export function releaseCanvas(cv) {
  if (!cv) return;
  const L = layers.get(cv);
  if (L) {
    if (L.renderer) { try { L.renderer.dispose(); } catch { /* already gone */ } L.renderer = null; }
    allLayers.delete(L);
    layers.delete(cv);
  }
  drawn.delete(cv); pending.delete(cv); lastArgs.delete(cv);
}

// frame: grabFrame() data; poses: one 17-joint pose per frame.players; ball: [x, y, z]; bodies: "models" |
// "mannequins" (default: the saved switch)
export function drawWorld(cv, camState, opts) {
  const { frame, poses, ball, sel, labels, foot, highlight, overlay } = opts;
  lastArgs.set(cv, [camState, opts]);
  const w = cv.clientWidth, h = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const ctx = cv.getContext("2d"); if (!ctx) return { hits: [], camera: null };
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const useModels = (opts.bodies || getBodies()) === "models" && ensureModels(cv);
  const players = frame.players.map((fr, pi) => ({
    p: { id: fr.id, joints: [poses[pi]], ground: [toScene(fr.x, fr.y)], flag: [null], pos: labels ? fr.id : "", number: fr.jersey ?? JERSEYS[fr.id] ?? null },
    idx: 0,
    colors: fr.team === "O" ? OFF_COLORS : DEF_COLORS,
    selected: sel === fr.id || (highlight && highlight === fr.id),
  }));
  let models = null;
  if (useModels) {
    models = (c2, cam) => {
      const L = layerFor(cv), t0 = performance.now();
      const img = L.render(w, h, dpr, { eye: cam.eye, target: camState.target, fov: camState.fov || 40 },
        frame.players.map((fr, pi) => ({ id: fr.id, uniform: fr.team === "O" ? OFF_UNIFORM : DEF_UNIFORM, number: fr.jersey ?? JERSEYS[fr.id] ?? null, J: poses[pi] })), ball || null);
      c2.save(); c2.setTransform(1, 0, 0, 1, 0, 0); c2.drawImage(img, 0, 0, cv.width, cv.height); c2.restore();
      L.watch(performance.now() - t0); // the copy waits on the GPU, so this is the layer's real cost
    };
  }
  // (los / ltg: sim y of the line of scrimmage / the line to gain; default: where the sim has the ball now)
  const hits = drawScene(ctx, w, h, camState, { players, los: losScene(opts.los), ltg: opts.ltg != null ? losScene(opts.ltg) : null, labels: labels ? "all" : (sel ? "selected" : false), models, fieldArt: FIELD_ART }) || [];
  const camera = makeCamera(camState, w, h);
  if (foot) {
    frame.players.forEach((p) => {
      const [x, y] = toScene(p.x, p.y); const d = dirToScene(p.facing);
      const a = camera.project([x, y, 0.02]), b = camera.project([x + d[0] * 0.8, y + d[1] * 0.8, 0.02]);
      if (!a || !b) return;
      ctx.strokeStyle = p.team === "O" ? "rgba(246,162,29,0.9)" : "rgba(120,180,255,0.9)"; ctx.lineWidth = 2;
      ctx.strokeRect(a[0] - 3, a[1] - 3, 6, 6); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    });
  }
  const bp = ball && camera.project(ball);
  if (bp) {
    const r = Math.max(2.5, (0.13 * camera.F) / bp[2]);
    const g = camera.project([ball[0], ball[1], 0]);
    // (the models cast the ball's real shadow)
    if (g && ball[2] > 0.6 && !useModels) { ctx.beginPath(); ctx.ellipse(g[0], g[1], r, r * 0.4, 0, 0, Math.PI * 2); ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fill(); }
    if (!useModels) { // (the models draw the ball themselves, so hands and bodies can be in front of it)
      ctx.beginPath(); ctx.ellipse(bp[0], bp[1], r * 1.4, r, 0, 0, Math.PI * 2); ctx.fillStyle = "#7a3e12"; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = "#f5e6d0"; ctx.stroke();
    }
  }
  if (overlay) overlay(ctx, camera);
  return { hits, camera, models: useModels };
}

// the "Players" switch (a row of two chips) for a toolbar; chip: the caller's chip style (on) => style
export function BodiesSwitch({ chip }) {
  const [bodies, set] = useBodies();
  const [, setTick] = useState(0);
  useEffect(() => { const f = () => setTick((x) => x + 1); statusListeners.add(f); return () => { statusListeners.delete(f); }; }, []);
  const st = modelStatus();
  const note = bodies === "models" && st.status === "failed" ? ` (models unavailable: ${st.failure} — showing mannequins)` : bodies === "models" && st.status === "loading" ? " (loading…)" : "";
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      <span style={{ fontSize: 11, color: "#9fb0c8" }}>Players</span>
      <button style={chip(bodies === "models")} onClick={(e) => { set("models"); e.currentTarget.blur(); }}>Models</button>
      <button style={chip(bodies === "mannequins")} onClick={(e) => { set("mannequins"); e.currentTarget.blur(); }}>Mannequins</button>
      {note && <span style={{ fontSize: 11, color: "#c9a227" }}>{note}</span>}
    </span>
  );
}
