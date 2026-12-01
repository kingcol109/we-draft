// src/components/gameReview/LiveEditor.jsx
//
// Game Review's Live Editor (user, 2026-11-30): a pop-out window beside the
// studio to manage what was recorded — the plays and their order — with
// both cameras, the sound and a timeline, and easy trims. Everything here is
// the edit (utils/film/liveEdit.js), saved into Live Drop\{player} as it
// changes; the graphics package's EDIT plays exactly this.
//
//   Top      the film take and the face cam take, side by side, in sync —
//            the sound is the face cam's (the film's when there's no face cam).
//   Timeline every clip (one per play) back to back, with its sound under
//            it. Click = go there. Drag a clip = move it. Drag its ends = trim.
//            Zoom with the slider (or Ctrl + wheel).
//   Clip     I / O = in / out at the playhead, S = split, Del = remove,
//            ↻ Re-record = record that play again (the studio jumps to it and
//            records; the new take replaces this clip where it sits).
//   Side     the clips as a list (↑ ↓, the order), and the takes (delete one).
//
// Round 2 (user, 2026-11-30): Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y) undo / redo
// every change; a trim end is a solid bracket, and while it's dragged a cut
// line shows exactly where (with the time) and snaps to the playhead; back
// to back clips cut with no flash (useEditPlayback's two pairs).
//
// Keys (in this window): Space play / pause · ← / → 1 s (Shift: a frame) ·
// ↑ / ↓ last / next clip · I · O · S · Delete.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clipAt, editLength, move, remove, split, timed, trim } from "../../utils/film/liveEdit";
import { peaksOf } from "../../utils/film/liveDrop";
import useEditPlayback from "./useEditPlayback";

const BG = "#0b1220";
const CARD = "#141c2b";
const LINE = "#263247";
const MUTED = "#8494ad";
const GOLD = "#f6a21d";
const BLUE = "#0055a5";
const RED = "#c0262d";
const FONT = "Arial, sans-serif";
const PALETTE = ["#2f6fd6", "#16a34a", "#c2410c", "#7c3aed", "#0891b2", "#be185d", "#4d7c0f", "#b45309"];
const colorOf = (c) => { const k = c.kind === "hs" ? "hs" : `${c.opp}|${c.year}`; let h = 0; for (let i = 0; i < k.length; i += 1) h = (h * 31 + k.charCodeAt(i)) >>> 0; return c.kind === "hs" ? "#8a6a1c" : PALETTE[h % PALETTE.length]; };
const clock = (s) => { const t = Math.max(0, s || 0); const m = Math.floor(t / 60); return `${m}:${(t % 60).toFixed(1).padStart(4, "0")}`; };
const yy = (y) => (y ? `'${String(y).slice(-2)}` : "");
// A clip is a recording (its plays inside it — marks): "Take 3 · 12 plays", else the play.
const playName = (c) => (c.kind === "hs" ? `HS ${yy(c.year)}` : `${c.opp || c.name || "Play"} ${yy(c.year)}`.trim());
const tagOf = (c) => {
  const n = (c.marks || []).filter((m) => m.t >= (c.in || 0) - 0.001 && m.t < c.out).length;
  const take = String(c.take || "").replace(/^.* take (\d+)$/, "Take $1");
  return c.marks?.length > 1 ? `${take} · ${Math.max(1, n)} play${n === 1 ? "" : "s"}` : playName(c);
};
const btn = (on = false, color = BLUE) => ({ border: `1px solid ${on ? color : "#334058"}`, background: on ? color : "#1b2538", color: "#fff", borderRadius: 8, padding: "6px 11px", fontSize: 13, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" });
const head = { fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.6, color: "#9fb0c8" };
const FRAME = 1 / 30;

/** Opens the window. props: drop (useLiveDrop), who, recording (bool), onRerecord(clip), onClose. */
export default function LiveEditor(props) {
  const [win, setWin] = useState(null);
  useEffect(() => {
    const w = window.open("", "wd-live-editor", "width=1500,height=940");
    if (!w) { props.onClose?.("blocked"); return undefined; }
    w.document.title = "Live Editor";
    w.document.body.innerHTML = "";
    Object.assign(w.document.body.style, { margin: "0", background: BG, color: "#e8edf5", fontFamily: FONT, colorScheme: "dark" });
    const root = w.document.createElement("div");
    w.document.body.appendChild(root);
    const gone = () => props.onClose?.();
    w.addEventListener("beforeunload", gone);
    setWin({ w, root });
    return () => { w.removeEventListener("beforeunload", gone); w.close(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (win) win.w.document.title = `${props.who?.name || "Game Review"} · Live Editor`; }, [win, props.who?.name]);
  if (!win) return null;
  return createPortal(<Editor {...props} win={win.w} />, win.root);
}

function Editor({ drop, who, recording, onRerecord, win }) {
  const clips = useMemo(() => drop.edit?.clips || [], [drop.edit]);
  const tl = useMemo(() => timed(clips), [clips]);
  const total = editLength(clips);
  const takeLen = useMemo(() => Object.fromEntries((drop.takes || []).map((t) => [t.stem, t.dur])), [drop.takes]);
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const [, bumpHist] = useState(0);
  const setClips = (fn) => drop.setEdit((e) => {
    const before = e.clips || [];
    const after = fn(before);
    if (after !== before) { undoStack.current = [...undoStack.current.slice(-99), before]; redoStack.current = []; bumpHist((x) => x + 1); }
    return { ...e, clips: after };
  });
  const undo = () => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    drop.setEdit((e) => { redoStack.current = [...redoStack.current, e.clips || []]; return { ...e, clips: prev }; });
    bumpHist((x) => x + 1);
  };
  const redo = () => {
    const next = redoStack.current.pop();
    if (!next) return;
    drop.setEdit((e) => { undoStack.current = [...undoStack.current, e.clips || []]; return { ...e, clips: next }; });
    bumpHist((x) => x + 1);
  };
  const [sel, setSel] = useState(null);
  const selClip = tl.find((c) => c.id === sel) || null;

  // ── Playback: both takes in two videos, kept together ──
  const { filmV, filmRefs, faceRefs, active, T, tRef, playing, seekTo, pause, toggle } = useEditPlayback({ clips, file: drop.file, win });

  const hitNow = clipAt(clips, T);
  const curClip = hitNow?.clip || null;
  const srcNow = curClip ? curClip.in + hitNow.local : 0;
  const goClip = (d) => { const i = hitNow ? hitNow.i : 0; const c = tl[Math.max(0, Math.min(tl.length - 1, i + d))]; if (c) { setSel(c.id); seekTo(c.start); } };

  // ── Clip tools ──
  const target = selClip || curClip;
  const setIn = () => { if (target && target.id === curClip?.id) setClips((cs) => trim(cs, target.id, { in: srcNow }, takeLen[target.take])); };
  const setOut = () => { if (target && target.id === curClip?.id) setClips((cs) => trim(cs, target.id, { out: srcNow }, takeLen[target.take])); };
  const doSplit = () => { if (curClip) setClips((cs) => split(cs, curClip.id, srcNow)); };
  const doRemove = () => { if (!target) return; setClips((cs) => remove(cs, target.id)); setSel(null); };
  const nudge = (end, d) => { if (target) setClips((cs) => trim(cs, target.id, { [end]: target[end] + d }, takeLen[target.take])); };
  const shift = (d) => { if (!target) return; const i = clips.findIndex((c) => c.id === target.id); setClips((cs) => move(cs, target.id, i + d)); };

  // ── Keys (this window's) ──
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "Z")) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if ((e.ctrlKey || e.metaKey) && (k === "y" || k === "Y")) { e.preventDefault(); redo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === " ") { e.preventDefault(); toggle(); } else if (k === "ArrowRight") { e.preventDefault(); seekTo(tRef.current + (e.shiftKey ? FRAME : 1)); } else if (k === "ArrowLeft") { e.preventDefault(); seekTo(tRef.current - (e.shiftKey ? FRAME : 1)); } else if (k === "ArrowDown") { e.preventDefault(); goClip(1); } else if (k === "ArrowUp") { e.preventDefault(); goClip(-1); } else if (k === "i" || k === "I") setIn(); else if (k === "o" || k === "O") setOut(); else if (k === "s" || k === "S") doSplit(); else if (k === "Delete" || k === "Backspace") doRemove();
  };
  useEffect(() => { const on = (e) => keyRef.current?.(e); win.addEventListener("keydown", on); return () => win.removeEventListener("keydown", on); }, [win]);

  // ── The timeline ──
  const [pps, setPps] = useState(24); // pixels a second
  const trackRef = useRef(null);
  const drag = useRef(null);
  const [ghost, setGhost] = useState(null); // { id, to } while moving a clip
  // Trimming (user, 2026-11-30: "dragging one end should trim it that way"):
  // while an end is dragged, only that end moves on screen — the other end and
  // every other clip stay put — and the trim lands when it's let go.
  const [tdrag, setTdrag] = useState(null); // { id, in, out } — the clip's new in / out while dragging
  const xToT = (x) => { const r = trackRef.current.getBoundingClientRect(); return (x - r.left + trackRef.current.scrollLeft) / pps; };
  const onBlockDown = (e, c, part) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setSel(c.id);
    drag.current = { id: c.id, part, x: e.clientX, moved: false, in: c.in, out: c.out, take: c.take, start: c.start };
  };
  const onBlockMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 5) return;
    d.moved = true;
    if (d.part === "in" || d.part === "out") {
      const c0 = { id: d.id, in: d.in, out: d.out };
      let v = d[d.part] + dx / pps;
      // Magnetic: within 12 px of the playhead, the end lands on it.
      const edgeAt = d.start + (v - d.in); // where the end sits on the timeline
      const snap = Math.abs(edgeAt - tRef.current) * pps < 12;
      if (snap) v = d.in + (tRef.current - d.start);
      const [t1] = trim([c0], d.id, { [d.part]: v }, takeLen[d.take]);
      setTdrag({ id: d.id, part: d.part, in: t1.in, out: t1.out, snap, at: d.start + ((d.part === "in" ? t1.in : t1.out) - d.in) });
      // The film shows the frame at the end being dragged.
      const f = filmV.current;
      if (f && f.paused) f.currentTime = d.part === "in" ? t1.in : Math.max(t1.in, t1.out - 0.04);
    } else {
      // Where it would land: before the first clip whose middle is right of the pointer.
      const t = xToT(e.clientX);
      const others = timed(clips.filter((x) => x.id !== d.id));
      let to = others.findIndex((x) => t < (x.start + x.end) / 2);
      if (to < 0) to = others.length;
      setGhost({ id: d.id, to, at: to < others.length ? others[to].start : editLength(others) });
    }
  };
  const onBlockUp = (e, c) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) { seekTo(c.start + Math.max(0, Math.min(c.end - c.start - 0.01, xToT(e.clientX) - c.start))); return; }
    if (d.part === "body" && ghost) setClips((cs) => move(cs, d.id, ghost.to));
    setGhost(null);
    if ((d.part === "in" || d.part === "out") && tdrag?.id === d.id) {
      const nv = tdrag;
      setTdrag(null);
      setClips((cs) => cs.map((x) => (x.id === nv.id ? { ...x, in: nv.in, out: nv.out } : x)));
      if (d.part === "in") seekTo((tl.find((x) => x.id === d.id) || c).start, false);
    }
  };
  // Ctrl + wheel: zoom.
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return undefined;
    const on = (e) => { if (!e.ctrlKey) return; e.preventDefault(); setPps((p) => Math.max(2, Math.min(200, p * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))); };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);
  // Keep the playhead in view while playing.
  useEffect(() => {
    const el = trackRef.current;
    if (!el || !playing) return;
    const x = T * pps;
    if (x < el.scrollLeft + 40 || x > el.scrollLeft + el.clientWidth - 80) el.scrollLeft = Math.max(0, x - 120);
  }, [T, pps, playing]);

  // The sound: each take's peaks (face cam's, else the film's).
  const [peaks, setPeaks] = useState({});
  useEffect(() => {
    let c = false;
    [...new Set(clips.map((x) => x.take))].forEach(async (stem) => {
      if (peaks[stem] !== undefined) return;
      const x = clips.find((y) => y.take === stem);
      setPeaks((p) => ({ ...p, [stem]: null }));
      const f = await drop.file(x.face || x.film);
      const pk = await peaksOf(f, stem);
      if (!c) setPeaks((p) => ({ ...p, [stem]: pk || false }));
    });
    return () => { c = true; };
  }, [clips]); // eslint-disable-line react-hooks/exhaustive-deps

  const width = Math.max(600, total * pps + 200);
  const ticks = [];
  const step = pps >= 60 ? 1 : pps >= 20 ? 5 : pps >= 8 ? 10 : pps >= 3 ? 30 : 60;
  for (let s = 0; s <= total + step; s += step) ticks.push(s);
  const vid = { width: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: 10, display: "block", objectFit: "contain" };

  return (
    <div style={{ display: "grid", gridTemplateRows: "auto auto auto 1fr", gap: 10, padding: 12, height: "100vh", boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 18, fontWeight: 900 }}>✂ Live Editor</span>
        <span style={{ fontSize: 18, fontWeight: 900, color: GOLD }}>{who?.name || ""}</span>
        <span style={{ fontSize: 13, fontWeight: 800, color: MUTED }}>{clips.length} clip{clips.length === 1 ? "" : "s"} · {clock(total)}</span>
        {recording && <span style={{ fontSize: 13, fontWeight: 900, color: "#ff6b5b" }}>● Recording in the studio…</span>}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, fontWeight: 800, color: drop.msg ? "#ff9b8f" : drop.write ? "#4ade80" : "#f6c66b" }}>
          {drop.msg || (drop.write ? "Saved to Live Drop as you go" : "Read-only — Allow Live Drop in the studio to save")}
        </span>
        <button type="button" style={btn()} onClick={() => drop.refresh()} title="Pick up new takes from Live Drop">⟳ Refresh</button>
      </div>

      {/* The two cameras */}
      <div style={{ display: "grid", gridTemplateColumns: "1.6fr 1fr 300px", gap: 10, minHeight: 0 }}>
        <div style={{ display: "grid", gap: 4 }}>
          <span style={head}>Film {curClip ? `· #${tl.indexOf(curClip) + 1} ${tagOf(curClip)}` : ""}</span>
          <div style={{ position: "relative" }}>
            {[0, 1].map((k) => <video key={k} ref={filmRefs[k]} playsInline onClick={toggle} style={{ ...vid, ...(k ? { position: "absolute", inset: 0 } : null), opacity: active === k ? 1 : 0 }} />)}
          </div>
        </div>
        <div style={{ display: "grid", gap: 4, alignContent: "start" }}>
          <span style={head}>Face cam {curClip && !curClip.face ? "· none on this take" : ""}</span>
          <div style={{ position: "relative" }}>
            {[0, 1].map((k) => <video key={k} ref={faceRefs[k]} playsInline onClick={toggle} style={{ ...vid, ...(k ? { position: "absolute", inset: 0 } : null), opacity: active === k ? 1 : 0 }} />)}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
            <button type="button" style={btn()} onClick={() => goClip(-1)} title="↑">⏮</button>
            <button type="button" style={btn()} onClick={() => seekTo(tRef.current - 1)} title="←">-1s</button>
            <button type="button" style={{ ...btn(true, GOLD), color: "#00264d", minWidth: 70 }} onClick={toggle} title="Space">{playing ? "❚❚" : "▶"}</button>
            <button type="button" style={btn()} onClick={() => seekTo(tRef.current + 1)} title="→">+1s</button>
            <button type="button" style={btn()} onClick={() => goClip(1)} title="↓">⏭</button>
            <span style={{ fontSize: 18, fontWeight: 900, fontVariantNumeric: "tabular-nums", alignSelf: "center", marginLeft: 6 }}>{clock(T)} <span style={{ color: MUTED }}>/ {clock(total)}</span></span>
          </div>
          {/* The clip */}
          <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 10, padding: 10, display: "grid", gap: 8, marginTop: 6 }}>
            {!target ? <span style={{ color: MUTED, fontWeight: 800, fontSize: 13 }}>Click a clip on the timeline.</span> : (
              <>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ width: 12, height: 12, borderRadius: 3, background: colorOf(target) }} />
                  <span style={{ fontWeight: 900 }}>#{tl.findIndex((c) => c.id === target.id) + 1} {tagOf(target)}</span>
                  <span style={{ fontSize: 12, color: MUTED, fontWeight: 800 }}>{clock(target.out - target.in)} · {target.take.replace(/^.* (take \d+)$/, "$1")} {clock(target.in)}–{clock(target.out)}</span>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={head}>In</span>
                  <button type="button" style={btn()} onClick={() => nudge("in", -0.1)}>-0.1</button>
                  <button type="button" style={btn()} onClick={() => nudge("in", 0.1)}>+0.1</button>
                  <button type="button" style={btn()} onClick={setIn} disabled={target.id !== curClip?.id} title="I — the playhead must be on this clip">[ Here</button>
                  <span style={{ ...head, marginLeft: 8 }}>Out</span>
                  <button type="button" style={btn()} onClick={() => nudge("out", -0.1)}>-0.1</button>
                  <button type="button" style={btn()} onClick={() => nudge("out", 0.1)}>+0.1</button>
                  <button type="button" style={btn()} onClick={setOut} disabled={target.id !== curClip?.id} title="O — the playhead must be on this clip">Here ]</button>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button type="button" style={btn()} onClick={doSplit} title="S — at the playhead">✂ Split</button>
                  <button type="button" style={btn()} onClick={() => shift(-1)}>← Earlier</button>
                  <button type="button" style={btn()} onClick={() => shift(1)}>Later →</button>
                  <button type="button" style={btn(true, RED)} onClick={doRemove} title="Delete">🗑 Remove</button>
                  <button type="button" style={btn(true, "#b45309")} onClick={() => { pause(); onRerecord?.(target); }} disabled={recording || !target.playId}
                    title={target.playId ? "Record this play again — the studio jumps to it and starts REC; the new take takes this clip's place" : "No play on this clip"}>↻ Re-record</button>
                </div>
              </>
            )}
          </div>
        </div>
        {/* The order, as a list, and the takes */}
        <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 10, padding: 10, display: "grid", gridTemplateRows: "auto 1fr auto auto", gap: 8, minHeight: 0, maxHeight: "58vh" }}>
          <span style={head}>Order</span>
          <div style={{ overflowY: "auto", display: "grid", gap: 4, alignContent: "start" }}>
            {!clips.length && <span style={{ color: MUTED, fontSize: 13, fontWeight: 800 }}>{drop.takes === null ? "Reading Live Drop…" : "Nothing recorded yet — REC in the studio."}</span>}
            {tl.map((c, i) => (
              <div key={c.id} onClick={() => { setSel(c.id); seekTo(c.start); }} role="button" tabIndex={-1}
                style={{ display: "flex", gap: 6, alignItems: "center", padding: "4px 6px", borderRadius: 7, cursor: "pointer", background: c.id === target?.id ? "#2a2410" : "#0f1726", border: `1px solid ${c.id === target?.id ? GOLD : LINE}` }}>
                <span style={{ width: 22, fontWeight: 900, color: MUTED, fontSize: 12 }}>{i + 1}</span>
                <span style={{ width: 8, height: 22, borderRadius: 3, background: colorOf(c) }} />
                <span style={{ flex: 1, fontSize: 13, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tagOf(c)}</span>
                <span style={{ fontSize: 11, color: MUTED, fontWeight: 800 }}>{clock(c.end - c.start)}</span>
                <button type="button" style={{ ...btn(), padding: "1px 6px", fontSize: 11 }} disabled={i === 0} onClick={(e) => { e.stopPropagation(); setClips((cs) => move(cs, c.id, i - 1)); }}>↑</button>
                <button type="button" style={{ ...btn(), padding: "1px 6px", fontSize: 11 }} disabled={i === tl.length - 1} onClick={(e) => { e.stopPropagation(); setClips((cs) => move(cs, c.id, i + 1)); }}>↓</button>
              </div>
            ))}
          </div>
          <span style={head}>Takes in Live Drop</span>
          <div style={{ display: "grid", gap: 4, maxHeight: 150, overflowY: "auto" }}>
            {(drop.takes || []).map((t) => {
              const used = clips.filter((c) => c.take === t.stem).length;
              return (
                <div key={t.stem} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800 }}>
                  <span style={{ flex: 1 }}>Take {t.n} <span style={{ color: MUTED }}>{clock(t.dur)}{t.face ? "" : " · no face cam"}{t.log?.replace ? " · redo" : ""}</span></span>
                  <span style={{ color: used ? "#4ade80" : MUTED }}>{used ? `${used} in` : "unused"}</span>
                  <button type="button" style={{ ...btn(), padding: "1px 6px", fontSize: 11 }} disabled={!drop.write}
                    onClick={() => { if (win.confirm(`Delete take ${t.n} from Live Drop? Its files are removed.`)) drop.removeTake(t); }}>🗑</button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Zoom */}
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <span style={head}>Timeline</span>
        <span style={{ fontSize: 11, color: MUTED, fontWeight: 700 }}>click = go there · drag a clip = move it · drag its ends = trim · Ctrl + wheel = zoom</span>
        <span style={{ flex: 1 }} />
        <span style={head}>Zoom</span>
        <input type="range" min={2} max={200} value={pps} onChange={(e) => setPps(Number(e.target.value))} style={{ width: 200 }} />
      </div>

      {/* The timeline */}
      <div ref={trackRef} style={{ overflowX: "auto", overflowY: "hidden", background: "#070c16", border: `1px solid ${LINE}`, borderRadius: 10, minHeight: 170, position: "relative" }}
        onPointerDown={(e) => { if (e.target === e.currentTarget || e.target.dataset.ruler) seekTo(xToT(e.clientX)); }}>
        <div style={{ position: "relative", width, height: "100%", minHeight: 168 }}>
          {/* ruler */}
          <div data-ruler="1" style={{ position: "absolute", left: 0, right: 0, top: 0, height: 20, borderBottom: `1px solid ${LINE}` }}>
            {ticks.map((s) => <span key={s} data-ruler="1" style={{ position: "absolute", left: s * pps, top: 3, fontSize: 10, fontWeight: 800, color: MUTED, borderLeft: `1px solid ${LINE}`, paddingLeft: 3 }}>{clock(s).replace(/\.\d$/, "")}</span>)}
          </div>
          {/* clips + their sound */}
          {tl.map((c0, i) => {
            const on = c0.id === target?.id;
            const moving = ghost?.id === c0.id;
            // Mid-trim: the dragged end moves, the other stays where it was.
            const td = tdrag?.id === c0.id ? tdrag : null;
            const c = td ? { ...c0, in: td.in, out: td.out, start: c0.start + (td.in - c0.in), end: c0.start + (td.out - c0.in) } : c0;
            return (
              <div key={c.id}
                onPointerDown={(e) => onBlockDown(e, c, "body")} onPointerMove={onBlockMove} onPointerUp={(e) => onBlockUp(e, c)} onPointerCancel={() => { drag.current = null; setGhost(null); setTdrag(null); }}
                style={{ position: "absolute", left: c.start * pps, top: 26, width: Math.max(4, (c.end - c.start) * pps - 2), height: 134, borderRadius: 8, overflow: "hidden", cursor: "grab", opacity: moving ? 0.5 : 1, outline: on ? `2px solid ${GOLD}` : "none", background: "#111a2b", touchAction: "none", userSelect: "none" }}>
                <div style={{ height: 30, background: colorOf(c), display: "flex", alignItems: "center", gap: 6, padding: "0 8px", fontSize: 12, fontWeight: 900, whiteSpace: "nowrap", overflow: "hidden" }}>
                  <span>{i + 1}</span><span style={{ opacity: 0.9 }}>{tagOf(c)}</span>
                </div>
                <Wave pk={peaks[c.take]} from={c.in} to={c.out} w={Math.max(4, (c.end - c.start) * pps - 2)} h={104} color={colorOf(c)} />
                {/* Where each play came up in the recording. */}
                {(c.marks || []).filter((m) => m.t > c.in + 0.05 && m.t < c.out - 0.05).map((m) => (
                  <div key={`${m.playId}-${m.t}`} title={playName(m)} style={{ position: "absolute", left: (m.t - c.in) * pps, top: 30, bottom: 0, width: 2, background: "rgba(255,255,255,0.55)", pointerEvents: "none" }}>
                    <span style={{ position: "absolute", top: 2, left: 4, fontSize: 10, fontWeight: 900, color: "#fff", whiteSpace: "nowrap", textShadow: "0 1px 2px #000" }}>{playName(m)}</span>
                  </div>
                ))}
                {/* trim handles */}
                {["in", "out"].map((part) => {
                  const lit = on || td?.part === part;
                  return (
                    <div key={part} title={part === "in" ? "Drag: trim the start (snaps to the playhead)" : "Drag: trim the end (snaps to the playhead)"}
                      onPointerDown={(e) => onBlockDown(e, c, part)} onPointerMove={onBlockMove} onPointerUp={(e) => onBlockUp(e, c)}
                      style={{ position: "absolute", top: 0, bottom: 0, [part === "in" ? "left" : "right"]: 0, width: 14, cursor: "ew-resize", display: "grid", placeItems: "center",
                        background: lit ? GOLD : "#e8edf5", borderRadius: part === "in" ? "8px 0 0 8px" : "0 8px 8px 0", boxShadow: part === "in" ? "inset -2px 0 0 rgba(0,0,0,0.35)" : "inset 2px 0 0 rgba(0,0,0,0.35)" }}>
                      <span style={{ fontSize: 13, fontWeight: 900, color: "#0b1220", lineHeight: 1 }}>{part === "in" ? "[" : "]"}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {/* where a moved clip will land */}
          {ghost && <div style={{ position: "absolute", left: Math.max(0, ghost.at * pps) - 2, top: 22, width: 4, height: 142, background: GOLD, borderRadius: 2, pointerEvents: "none" }} />}
          {/* The cut, while an end is dragged: a bright line where it lands, and the time. */}
          {tdrag && (
            <div style={{ position: "absolute", left: tdrag.at * pps - 1, top: 0, bottom: 0, width: 3, background: tdrag.snap ? "#ff3b30" : "#4ade80", boxShadow: "0 0 10px rgba(74,222,128,0.8)", pointerEvents: "none", zIndex: 3 }}>
              <span style={{ position: "absolute", top: 2, left: 6, whiteSpace: "nowrap", fontSize: 12, fontWeight: 900, color: "#0b1220", background: tdrag.snap ? "#ff3b30" : "#4ade80", borderRadius: 6, padding: "1px 6px" }}>
                {tdrag.part === "in" ? "IN" : "OUT"} {clock(tdrag.part === "in" ? tdrag.in : tdrag.out)}{tdrag.snap ? " · ON PLAYHEAD" : ""}
              </span>
            </div>
          )}
          {/* playhead */}
          <div style={{ position: "absolute", left: T * pps, top: 0, bottom: 0, width: 2, background: "#ff3b30", pointerEvents: "none" }} />
        </div>
      </div>
    </div>
  );
}

// A clip's sound: its slice of the take's peaks.
function Wave({ pk, from, to, w, h, color }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const W = Math.max(1, Math.min(8000, Math.round(w)));
    cv.width = W;
    cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, W, h);
    if (!pk) return;
    const a = Math.floor(from * pk.perSec);
    const b = Math.max(a + 1, Math.ceil(to * pk.perSec));
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.85;
    const mid = h / 2;
    for (let x = 0; x < W; x += 1) {
      const i0 = a + Math.floor(((b - a) * x) / W);
      const i1 = Math.max(i0 + 1, a + Math.floor(((b - a) * (x + 1)) / W));
      let m = 0;
      for (let i = i0; i < i1 && i < pk.peaks.length; i += 1) m = Math.max(m, pk.peaks[i]);
      const v = Math.max(1, Math.sqrt(m) * (h / 2 - 4));
      ctx.fillRect(x, mid - v, 1, v * 2);
    }
  }, [pk, from, to, w, h, color]);
  return (
    <div style={{ position: "relative", height: h }}>
      <canvas ref={ref} style={{ width: "100%", height: h, display: "block" }} />
      {pk === null && <span style={{ position: "absolute", left: 8, top: 8, fontSize: 10, color: MUTED, fontWeight: 800 }}>reading the sound…</span>}
    </div>
  );
}
