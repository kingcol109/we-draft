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
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { addTake, clipAt, cutRange, editLength, move, remove, split, timed, trim } from "../../utils/film/liveEdit";
import { peaksOf } from "../../utils/film/liveDrop";
import useGaplessPlayback from "./useGaplessPlayback";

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
const ZMIN = 0.2; // px a second — a long review in view
const ZMAX = 200; // frames

/** Opens the window. props: drop (useLiveDrop), who, recording (bool), onRerecord(clip), onClose,
 *  faceOnly (the EDIT studio's script takes — one camera file a take, no film; user, 2026-12-01),
 *  chapters (the EDIT studio's sections + timed graphics, user 2026-12-17 — see Chapters below):
 *    { offset, first: { label, color }, items: [{ id, label, at (studio time | null = not set),
 *      color, len (its graphic's coming-in seconds), reveal?, auto? }], move(id, at), unpin(id) }. */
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

function Editor({ drop, who, recording, onRerecord, win, faceOnly = false, chapters = null }) {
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

  // ── Playback: gapless (user, 2026-12-08) — the takes decoded, the sound back to back on one clock ──
  const [rate, setRate] = useState(1);
  const { filmCanvas, faceCanvas, T, tRef, playing, seekTo, pause, toggle, peek } = useGaplessPlayback({ clips, file: drop.file, win, rate });

  const hitNow = clipAt(clips, T);
  const curClip = hitNow?.clip || null;
  const srcNow = curClip ? curClip.in + hitNow.local : 0;
  // ── Chapters (user, 2026-12-17): the video's sections on this window's clock. A section's start is
  // where its graphic comes in, and its YouTube chapter. Click a flag = go there; drag it = move it. ──
  const chOff = chapters?.offset || 0;
  const chItems = useMemo(() => (chapters?.items || []).map((c) => ({ ...c, t: c.at == null ? null : c.at - chOff })), [chapters, chOff]);
  const chSecs = chItems.filter((c) => !c.reveal);
  const [chDrag, setChDrag] = useState(null); // { id, t } while a flag is dragged
  const chT = (c) => (chDrag?.id === c.id ? chDrag.t : c.t);
  const curChapter = (() => {
    let cur = chapters ? { label: chapters.first.label, color: chapters.first.color, t: 0 } : null;
    chSecs.forEach((c) => { if (c.t != null && T >= c.t - 0.001 && (!cur || c.t >= cur.t)) cur = c; });
    return cur;
  })();
  const moveCh = (id, t) => chapters?.move(id, Math.max(0, t) + chOff);
  // ⏮ / ⏭ (↑ / ↓) stop at every clip start AND every play's start inside a
  // recording (user, 2026-12-01 QoL: one recording = one long clip, so clip
  // starts alone were too far apart).
  const stops = useMemo(() => {
    const out = [];
    tl.forEach((c) => {
      out.push({ t: c.start, id: c.id });
      (c.marks || []).forEach((m) => { if (m.t > c.in + 0.05 && m.t < c.out - 0.05) out.push({ t: c.start + (m.t - c.in), id: c.id }); });
    });
    return out.sort((a, b) => a.t - b.t);
  }, [tl]);
  const goClip = (d) => {
    const now = tRef.current;
    // Back: just past a stop goes to the one before it (as a player's ⏮).
    const s = d > 0 ? stops.find((x) => x.t > now + 0.05) : [...stops].reverse().find((x) => x.t < now - 0.5);
    if (s) { setSel(s.id); seekTo(s.t); } else if (d < 0) seekTo(0);
  };
  // Speed (1× / 1.5× / 2×) — for going back over long takes (the sound plays faster, higher).
  const faster = () => setRate((r) => (r >= 2 ? 1 : r >= 1.5 ? 2 : 1.5));
  // Takes not in the edit (removed, or never added): back in at the end.
  const addBack = (t) => setClips((cs) => addTake({ clips: cs }, { ...t, log: { ...(t.log || {}), replace: null } }).clips);
  // A stretch to cut (user, 2026-12-01): X marks its start at the playhead, X
  // again its end; Delete (or ✂ Cut stretch) takes it out across clips; Esc clears.
  const [range, setRange] = useState(null); // { a, b? } edit time
  const markX = () => setRange((r) => (!r || r.b != null ? { a: tRef.current } : { a: Math.min(r.a, tRef.current), b: Math.max(r.a, tRef.current) }));
  const cutStretch = () => {
    if (!range || range.b == null) return;
    setClips((cs) => cutRange(cs, range.a, range.b));
    setRange(null);
    seekTo(range.a, false);
  };
  // 🔁 Loop: the marked stretch, else the selected clip, over and over.
  const [loop, setLoop] = useState(false);
  const loopSpan = range?.b != null ? { a: range.a, b: range.b } : (selClip || curClip) ? { a: (selClip || curClip).start, b: (selClip || curClip).end } : null;
  useEffect(() => {
    if (!loop || !playing || !loopSpan) return;
    if (T >= loopSpan.b - 0.06 || T < loopSpan.a - 0.25) seekTo(loopSpan.a, true);
  }, [T, loop, playing]); // eslint-disable-line react-hooks/exhaustive-deps
  // The takes list folds (Keisean's folder has ~150): just the unused ones, or all.
  const [allTakes, setAllTakes] = useState(() => { try { return localStorage.getItem("wd.liveEditor.allTakes") === "1"; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem("wd.liveEditor.allTakes", allTakes ? "1" : "0"); } catch { /* private window */ } }, [allTakes]);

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
    // Premiere's keys too: K stop, L play (again = faster), J back 5 s, Q / W = trim to the playhead.
    if (k === "k" || k === "K") { pause(); return; }
    if (k === "x" || k === "X") { markX(); return; }
    if (k === "=" || k === "+") { zoomRef.current(ppsRef.current * 1.5); return; }
    if (k === "-" || k === "_") { zoomRef.current(ppsRef.current / 1.5); return; }
    if (k === "\\") { fitRef.current(); return; }
    if (k === "Escape") { setRange(null); return; }
    if (chapters && (k === "[" || k === "]")) {
      // last / next chapter start
      const ts = [0, ...chSecs.map((c) => c.t).filter((x) => x != null)].sort((a, b) => a - b);
      const now = tRef.current;
      const to = k === "]" ? ts.find((x) => x > now + 0.05) : [...ts].reverse().find((x) => x < now - 0.5);
      if (to != null) seekTo(to);
      return;
    }
    if ((k === "Delete" || k === "Backspace") && range?.b != null) { cutStretch(); return; }
    if (k === "l" || k === "L") { if (playing) faster(); else toggle(); return; }
    if (k === "j" || k === "J") { seekTo(tRef.current - 5); return; }
    if (k === "q" || k === "Q") { setIn(); return; }
    if (k === "w" || k === "W") { setOut(); return; }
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
  // Moving a clip (user, 2026-12-01: "impossible to move a clip if it is
  // attached to another one"): it follows the pointer, drops by the clips as
  // they sit on screen (left of a clip's middle = before it), and the
  // timeline scrolls when the pointer nears its edge — a long take's
  // neighbor is often off screen.
  const ghostAt = (d, clientX) => {
    const t = xToT(clientX);
    const others = tl.filter((x) => x.id !== d.id);
    let to = others.findIndex((x) => t < (x.start + x.end) / 2);
    if (to < 0) to = others.length;
    setGhost({ id: d.id, to, at: to < others.length ? others[to].start : total, x: t - d.grab, len: d.out - d.in });
  };
  const scrollT = useRef(0);
  const stopScroll = () => { clearInterval(scrollT.current); scrollT.current = 0; };
  useEffect(() => stopScroll, []);
  const onBlockDown = (e, c, part) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setSel(c.id);
    drag.current = { id: c.id, part, x: e.clientX, lastX: e.clientX, moved: false, in: c.in, out: c.out, take: c.take, start: c.start, grab: xToT(e.clientX) - c.start };
  };
  const onBlockMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    d.lastX = e.clientX;
    if (!d.moved && Math.abs(dx) < 5) return;
    d.moved = true;
    if (d.part === "body") {
      ghostAt(d, e.clientX);
      if (!scrollT.current) {
        scrollT.current = setInterval(() => {
          const dd = drag.current;
          const el = trackRef.current;
          if (!dd || dd.part !== "body" || !el) { stopScroll(); return; }
          const r = el.getBoundingClientRect();
          const edge = 60;
          const v = dd.lastX < r.left + edge ? -Math.ceil((r.left + edge - dd.lastX) / 3) : dd.lastX > r.right - edge ? Math.ceil((dd.lastX - (r.right - edge)) / 3) : 0;
          if (v) { el.scrollLeft += v; ghostAt(dd, dd.lastX); }
        }, 30);
      }
      return;
    }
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
      const film = tl.find((x) => x.id === d.id)?.film;
      if (film && !playing) peek(film, d.part === "in" ? t1.in : Math.max(t1.in, t1.out - 0.04));
    }
  };
  const onBlockUp = (e, c) => {
    const d = drag.current;
    drag.current = null;
    stopScroll();
    if (!d) return;
    if (!d.moved) return; // a click on a clip selects it — the playhead stays (only the ruler moves it)
    if (d.part === "body" && ghost && ghost.to !== clips.findIndex((x) => x.id === d.id)) setClips((cs) => move(cs, d.id, ghost.to));
    setGhost(null);
    if ((d.part === "in" || d.part === "out") && tdrag?.id === d.id) {
      const nv = tdrag;
      setTdrag(null);
      setClips((cs) => cs.map((x) => (x.id === nv.id ? { ...x, in: nv.in, out: nv.out } : x)));
      if (d.part === "in") seekTo((tl.find((x) => x.id === d.id) || c).start, false);
    }
  };
  const chDown = (e, c) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = null;
    chRef.current = { id: c.id, x0: e.clientX, t0: c.t ?? tRef.current, moved: false };
  };
  const chRef = useRef(null);
  const chMove = (e) => {
    const d = chRef.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x0) < 4) return;
    d.moved = true;
    let t = Math.max(0, Math.min(total, d.t0 + (e.clientX - d.x0) / pps));
    // Magnetic: within 10 px of the playhead, it lands on it.
    if (Math.abs(t - tRef.current) * pps < 10) t = tRef.current;
    setChDrag({ id: d.id, t: Math.round(t * 10) / 10, snap: t === tRef.current });
  };
  const chUp = (e, c) => {
    const d = chRef.current;
    chRef.current = null;
    if (!d) return;
    if (!d.moved) { if (c.t != null) { pause(); seekTo(c.t, false); } return; }
    if (chDrag?.id === d.id) moveCh(d.id, chDrag.t);
    setChDrag(null);
  };
  // Ctrl + wheel: zoom.
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return undefined;
    // Timeline view (user, 2026-12-01: "the zoom function sucks… scroll should
    // move the view left and right"): the wheel scrolls sideways; Ctrl + wheel
    // (or a trackpad pinch) zooms, smoothly by how far it turned, keeping the
    // time under the pointer where it is.
    const on = (e) => {
      if (!e.ctrlKey) {
        const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        e.preventDefault();
        el.scrollLeft += d;
        userScroll.current = Date.now();
        return;
      }
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomRef.current(ppsRef.current * Math.exp(-e.deltaY * 0.0025), e.clientX - r.left);
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);
  // Zoom: to `np` px a second, holding the time at `off` px into the view
  // where it is (default: the playhead if it's in view, else the middle).
  const ppsRef = useRef(pps);
  const pendingScroll = useRef(null);
  const userScroll = useRef(0); // when the person last scrolled the view (playing doesn't drag it back for a bit)
  const zoomTo = (np, off = null) => {
    const el = trackRef.current;
    if (!el) return;
    const p = Math.max(ZMIN, Math.min(ZMAX, np));
    const cur = ppsRef.current;
    if (Math.abs(p - cur) < 1e-4) return;
    const left = pendingScroll.current ?? el.scrollLeft;
    const ph = tRef.current * cur - left;
    const o = off ?? (ph >= 0 && ph <= el.clientWidth ? ph : el.clientWidth / 2);
    const t = (left + o) / cur;
    ppsRef.current = p;
    pendingScroll.current = Math.max(0, t * p - o);
    setPps(p);
  };
  const zoomRef = useRef(zoomTo);
  zoomRef.current = zoomTo;
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (el && pendingScroll.current != null) el.scrollLeft = pendingScroll.current;
    pendingScroll.current = null;
  }, [pps]);
  const fit = () => {
    const el = trackRef.current;
    if (!el || total <= 0) return;
    const p = Math.max(ZMIN, Math.min(ZMAX, (el.clientWidth - 40) / total));
    ppsRef.current = p;
    pendingScroll.current = 0;
    setPps(p);
  };
  // The slider runs on a log scale: every step is the same feel, whole edit to frames.
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const toSlider = (p) => Math.round((Math.log(p / ZMIN) / Math.log(ZMAX / ZMIN)) * 1000);
  const fromSlider = (v) => ZMIN * (ZMAX / ZMIN) ** (v / 1000);
  // Scrub: drag along the ruler (only there) and the playhead follows.
  const scrubbing = useRef(false);
  const [hoverT, setHoverT] = useState(null);
  // Keep the playhead in view while playing — unless the view was just scrolled by hand.
  useEffect(() => {
    const el = trackRef.current;
    if (!el || !playing || Date.now() - userScroll.current < 4000) return;
    const x = T * pps;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, x - 80);
  }, [T, pps, playing]);

  // The sound: each take's peaks (face cam's, else the film's).
  // Keyed by the take itself, not just its name (user, 2026-12-11: face cam takes
  // showing the wrong sound): a redone / deleted take's number is used again by
  // the next one, and the old take's peaks stayed on it. A take still saving
  // (its file not readable yet) isn't marked "no sound" — it's read once saved.
  const [peaks, setPeaks] = useState({});
  const peakKey = (stem) => { const t = (drop.takes || []).find((x) => x.stem === stem); return `${stem}|${t?.startedAt || 0}`; };
  useEffect(() => {
    let c = false;
    [...new Set(clips.map((x) => x.take))].forEach(async (stem) => {
      const key = peakKey(stem);
      if (peaks[key] !== undefined) return;
      const x = clips.find((y) => y.take === stem);
      // Taken live while recording (recorder.js): no decoding.
      const lp = (drop.takes || []).find((t) => t.stem === stem)?.log?.peaks;
      if (lp?.data?.length) { setPeaks((p) => ({ ...p, [key]: { perSec: lp.perSec, peaks: Float32Array.from(lp.data) } })); return; }
      if ((drop.saving || []).includes(stem)) return;
      setPeaks((p) => ({ ...p, [key]: null }));
      const f = await drop.file(x.face || x.film);
      const pk = f ? await peaksOf(f, stem) : null;
      if (!c) setPeaks((p) => { const n = { ...p }; if (pk) n[key] = pk; else if (f) n[key] = false; else delete n[key]; return n; });
    });
    return () => { c = true; };
  }, [clips, drop.takes, drop.saving]); // eslint-disable-line react-hooks/exhaustive-deps

  const width = Math.max(600, total * pps + 200);
  const LANE = chapters ? 34 : 0; // the chapters lane, under the ruler
  const ticks = [];
  const step = pps >= 60 ? 1 : pps >= 20 ? 5 : pps >= 8 ? 10 : pps >= 3 ? 30 : pps >= 1 ? 60 : 300;
  for (let s = 0; s <= total + step; s += step) ticks.push(s);
  const vid = { width: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: 10, display: "block", objectFit: "contain" };

  return (
    <div style={{ display: "grid", gridTemplateRows: "auto auto auto 1fr", gap: 10, padding: 12, height: "100vh", boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 18, fontWeight: 900 }}>✂ Live Editor</span>
        <span style={{ fontSize: 18, fontWeight: 900, color: GOLD }}>{who?.name || ""}</span>
        <span style={{ fontSize: 13, fontWeight: 800, color: MUTED }}>{clips.length} clip{clips.length === 1 ? "" : "s"} · {clock(total)}</span>
        {recording && <span style={{ fontSize: 13, fontWeight: 900, color: "#ff6b5b" }}>● Recording in the studio…</span>}
        {!!drop.saving?.length && <span style={{ fontSize: 13, fontWeight: 900, color: "#f6c66b" }} title="Chrome is finishing the video files — you can order and trim it now; it plays once saved">⏳ Saving take {drop.saving.map((s) => s.replace(/^.* take (\d+)$/, "$1")).join(", ")}…</span>}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, fontWeight: 800, color: drop.msg ? "#ff9b8f" : drop.write ? "#4ade80" : "#f6c66b" }}>
          {drop.msg || (drop.write ? "Saved to Live Drop as you go" : "Read-only — Allow Live Drop in the studio to save")}
        </span>
        <button type="button" style={btn()} onClick={() => drop.refresh()} title="Pick up new takes from Live Drop">⟳ Refresh</button>
      </div>

      {/* The two cameras */}
      <div style={{ display: "grid", gridTemplateColumns: "1.6fr 1fr 300px", gap: 10, minHeight: 0 }}>
        <div style={{ display: "grid", gap: 4 }}>
          <span style={head}>{faceOnly ? "Camera" : "Film"} {curClip ? `· #${tl.indexOf(curClip) + 1} ${tagOf(curClip)}` : ""}</span>
          <div style={{ position: "relative" }}>
            <canvas ref={filmCanvas} onClick={toggle} style={vid} />
          </div>
        </div>
        <div style={{ display: "grid", gap: 4, alignContent: "start" }}>
          {!faceOnly && <span style={head}>Face cam {curClip && !curClip.face ? "· none on this take" : ""}</span>}
          <div style={{ position: "relative", ...(faceOnly ? { display: "none" } : {}) }}>
            <canvas ref={faceCanvas} onClick={toggle} style={vid} />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
            <button type="button" style={btn()} onClick={() => goClip(-1)} title="↑">⏮</button>
            <button type="button" style={btn()} onClick={() => seekTo(tRef.current - 1)} title="←">-1s</button>
            <button type="button" style={{ ...btn(true, GOLD), color: "#00264d", minWidth: 70 }} onClick={toggle} title="Space">{playing ? "❚❚" : "▶"}</button>
            <button type="button" style={btn()} onClick={() => seekTo(tRef.current + 1)} title="→">+1s</button>
            <button type="button" style={btn()} onClick={() => goClip(1)} title="↓">⏭</button>
            <span style={{ fontSize: 22, fontWeight: 900, fontVariantNumeric: "tabular-nums", alignSelf: "center", marginLeft: 6 }}>{clock(T)} <span style={{ color: MUTED, fontSize: 16 }}>/ {clock(total)}</span></span>
            {curChapter && <span style={{ alignSelf: "center", fontSize: 12, fontWeight: 900, color: "#fff", background: curChapter.color, borderRadius: 6, padding: "3px 8px" }}>{curChapter.label} · {clock(T - curChapter.t)} in</span>}
          </div>
          {chapters && (
            <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 10, padding: 10, display: "grid", gap: 5, marginTop: 6 }}>
              <span style={head}>Chapters · where each starts (and its graphic comes in) — [ / ] jump</span>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 800 }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: chapters.first.color }} />
                <span style={{ flex: 1 }}>{chapters.first.label}</span>
                <button type="button" style={{ ...btn(), padding: "2px 8px", fontSize: 12, fontVariantNumeric: "tabular-nums" }} onClick={() => { pause(); seekTo(0, false); }}>0:00.0</button>
              </div>
              {chItems.map((c) => (
                <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 13, fontWeight: 800 }}>
                  <span style={{ width: 10, height: 10, borderRadius: c.reveal ? 0 : 3, transform: c.reveal ? "rotate(45deg) scale(0.8)" : "none", background: c.color }} />
                  <span style={{ flex: 1, textTransform: "uppercase", color: c.reveal ? GOLD : "#e8edf5" }}>{c.label}{c.auto ? <span style={{ color: MUTED, fontSize: 10 }}> · AUTO</span> : null}</span>
                  {c.t == null ? <span style={{ color: MUTED, fontSize: 11 }}>not set</span> : (
                    <>
                      <button type="button" style={{ ...btn(), padding: "2px 6px", fontSize: 11 }} onClick={() => moveCh(c.id, c.t - 0.5)} title="½ s earlier">−½</button>
                      <button type="button" style={{ ...btn(), padding: "2px 8px", fontSize: 12, minWidth: 64, fontVariantNumeric: "tabular-nums" }} onClick={() => { pause(); seekTo(c.t, false); }} title="Go there">{clock(c.t)}</button>
                      <button type="button" style={{ ...btn(), padding: "2px 6px", fontSize: 11 }} onClick={() => moveCh(c.id, c.t + 0.5)} title="½ s later">+½</button>
                    </>
                  )}
                  <button type="button" style={{ ...btn(true, GOLD), color: "#1d2433", padding: "2px 7px", fontSize: 11 }} onClick={() => moveCh(c.id, tRef.current)} title="Start it at the playhead">Here</button>
                </div>
              ))}
            </div>
          )}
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
          <button type="button" onClick={() => setAllTakes((x) => !x)} style={{ ...head, background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left", color: "#9fb0c8" }}
            title={allTakes ? "Show only the takes not in the edit" : "Show every take"}>
            {allTakes ? "▾" : "▸"} Takes in Live Drop ({(drop.takes || []).length}{allTakes ? "" : ` · ${(drop.takes || []).filter((t) => !clips.some((c) => c.take === t.stem)).length} not in the edit`})
          </button>
          <div style={{ display: "grid", gap: 4, maxHeight: 150, overflowY: "auto" }}>
            {[...(drop.takes || [])].reverse().filter((t) => allTakes || !clips.some((c) => c.take === t.stem)).map((t) => {
              const used = clips.filter((c) => c.take === t.stem).length;
              return (
                <div key={t.stem} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800 }}>
                  <span style={{ flex: 1 }}>Take {t.n} <span style={{ color: MUTED }}>{clock(t.dur)}{t.face ? "" : " · no face cam"}{t.log?.replace ? " · redo" : ""}</span></span>
                  {used ? <span style={{ color: "#4ade80" }}>{used} in</span> : (
                    <button type="button" style={{ ...btn(true, "#15803d"), padding: "1px 7px", fontSize: 11 }} onClick={() => addBack(t)} disabled={!t.dur}
                      title="Not in the edit — put it back on the end (Ctrl+Z undoes)">+ Add</button>
                  )}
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
        <span style={{ fontSize: 11, color: MUTED, fontWeight: 700 }}
          title="Space play · K stop · L play (again = faster) · J back 5 s · ← → 1 s (Shift = a frame) · ↑ ↓ last / next play · I / Q trim start · O / W trim end · S split · X mark a stretch (Del cuts it, Esc clears) · Del remove · Ctrl+Z undo">
          click / drag the ruler = playhead{chapters ? " · chapter flag: click = go there, drag = move" : ""} · drag a clip = move · drag its ends = trim · wheel = scroll · Ctrl + wheel or − / = zoom · \ fit · <u>keys</u>
        </span>
        <span style={{ flex: 1 }} />
        <button type="button" style={btn(!!range, RED)} onClick={markX} title="X — mark the start of a stretch at the playhead, X again its end">
          {!range ? "✂ Mark stretch" : range.b == null ? `Start ${clock(range.a)} · X = end` : `${clock(range.a)}–${clock(range.b)}`}
        </button>
        {range?.b != null && <button type="button" style={btn(true, RED)} onClick={cutStretch} title="Delete — take this stretch out of the edit">✂ Cut stretch</button>}
        {range && <button type="button" style={btn()} onClick={() => setRange(null)} title="Esc">✕</button>}
        <button type="button" style={btn(loop, GOLD)} onClick={() => setLoop((x) => !x)} title={range?.b != null ? "Loop the marked stretch" : "Loop the selected clip"}>🔁 Loop</button>
        <button type="button" style={{ ...btn(), opacity: undoStack.current.length ? 1 : 0.4 }} onClick={undo} title="Ctrl+Z">↶ Undo</button>
        <button type="button" style={{ ...btn(), opacity: redoStack.current.length ? 1 : 0.4 }} onClick={redo} title="Ctrl+Shift+Z">↷ Redo</button>
        <button type="button" style={btn(rate !== 1, GOLD)} onClick={faster} title="Playback speed (L while playing)">{rate}×</button>
        <button type="button" style={btn()} onClick={fit} title="The whole edit in view">⤢ Fit</button>
        <span style={head}>Zoom</span>
        <button type="button" style={btn()} onClick={() => zoomTo(ppsRef.current / 1.5)} title="− (zoom out)">−</button>
        <input type="range" min={0} max={1000} value={toSlider(pps)} onChange={(e) => zoomTo(fromSlider(Number(e.target.value)))} style={{ width: 180 }} />
        <button type="button" style={btn()} onClick={() => zoomTo(ppsRef.current * 1.5)} title="= (zoom in)">+</button>
      </div>

      {/* The timeline */}
      <div ref={trackRef} style={{ overflowX: "auto", overflowY: "hidden", background: "#070c16", border: `1px solid ${LINE}`, borderRadius: 10, minHeight: 170 + LANE, position: "relative" }}
        onPointerDown={(e) => {
          // The playhead moves only from the ruler (user, 2026-12-01); elsewhere a click just lets go of the selection.
          if (!e.target.dataset.ruler) { if (e.target === e.currentTarget || e.target.dataset.lane) setSel(null); return; }
          e.currentTarget.setPointerCapture?.(e.pointerId);
          scrubbing.current = true;
          seekTo(xToT(e.clientX));
        }}
        onPointerMove={(e) => {
          if (!trackRef.current) return;
          const t = Math.max(0, Math.min(total, xToT(e.clientX)));
          if (scrubbing.current) seekTo(t); else if (!drag.current) setHoverT(t);
        }}
        onPointerUp={() => { scrubbing.current = false; }}
        onPointerCancel={() => { scrubbing.current = false; }}
        onPointerLeave={() => setHoverT(null)}>
        <div data-lane="1" style={{ position: "relative", width, height: "100%", minHeight: 168 + LANE }}>
          {/* ruler */}
          <div data-ruler="1" style={{ position: "absolute", left: 0, right: 0, top: 0, height: 22, borderBottom: `1px solid ${LINE}`, cursor: "col-resize", background: "#0c1424" }}>
            {ticks.map((s) => <span key={s} data-ruler="1" style={{ position: "absolute", left: s * pps, top: 3, fontSize: 10, fontWeight: 800, color: MUTED, borderLeft: `1px solid ${LINE}`, paddingLeft: 3 }}>{clock(s).replace(/\.\d$/, "")}</span>)}
          </div>
          {/* The chapters lane: each section a band from its flag to the next; the faint bar under a
              flag = its graphic coming in; ◆ = a timed graphic (accolades, the verdict's reveals). */}
          {chapters && (() => {
            const secs = [{ id: "_first", label: chapters.first.label, color: chapters.first.color, t: 0, fixed: true }, ...chSecs.filter((c) => c.t != null)]
              .map((c) => ({ ...c, t: c.fixed ? 0 : chT(c) })).sort((a, b) => a.t - b.t);
            return (
              <>
                {secs.map((c, i) => {
                  const end = i < secs.length - 1 ? secs[i + 1].t : total;
                  const dragging = chDrag?.id === c.id;
                  return (
                    <div key={c.id} style={{ position: "absolute", left: c.t * pps, width: Math.max(2, (end - c.t) * pps), top: 23, height: LANE - 3, background: `${c.color}33`, borderLeft: `3px solid ${c.color}`, boxSizing: "border-box", zIndex: dragging ? 4 : 1 }}>
                      {c.len > 0 && <div style={{ position: "absolute", left: 0, bottom: 0, width: c.len * pps, height: 4, background: "rgba(255,255,255,0.45)", pointerEvents: "none" }} title={`its graphic comes in over ${c.len.toFixed(1)}s`} />}
                      <div onPointerDown={c.fixed ? undefined : (e) => chDown(e, c)} onPointerMove={chMove} onPointerUp={(e) => chUp(e, c)}
                        onClick={c.fixed ? () => { pause(); seekTo(0, false); } : undefined}
                        title={c.fixed ? "The video starts here" : `${c.label} starts at ${clock(c.t)} — click: go there · drag: move it (snaps to the playhead) · its graphic comes in here`}
                        style={{ position: "absolute", left: -3, top: 0, height: LANE - 7, padding: "0 8px", display: "flex", alignItems: "center", gap: 6, background: c.color, color: "#fff", fontSize: 11, fontWeight: 900, whiteSpace: "nowrap", cursor: c.fixed ? "pointer" : "ew-resize", borderRadius: "0 7px 7px 0", touchAction: "none", outline: dragging ? `2px solid ${chDrag.snap ? "#ff3b30" : "#fff"}` : "none" }}>
                        {c.label}<span style={{ opacity: 0.85, fontVariantNumeric: "tabular-nums" }}>{clock(c.t)}</span>
                      </div>
                    </div>
                  );
                })}
                {chItems.filter((c) => c.reveal && c.t != null).map((c) => {
                  const t = chT(c);
                  return (
                    <div key={c.id} onPointerDown={(e) => chDown(e, c)} onPointerMove={chMove} onPointerUp={(e) => chUp(e, { ...c, t })}
                      title={`${c.label} at ${clock(t)}${c.auto ? " (auto)" : ""} — click: go there · drag: time it`}
                      style={{ position: "absolute", left: t * pps - 8, top: 25, height: LANE - 11, display: "flex", alignItems: "center", gap: 4, padding: "0 7px 0 4px", borderRadius: 10, cursor: "ew-resize", whiteSpace: "nowrap", fontSize: 10, fontWeight: 900, zIndex: 3, touchAction: "none",
                        background: c.auto ? "rgba(246,162,29,0.2)" : GOLD, color: c.auto ? GOLD : "#1d2433", border: `1px ${c.auto ? "dashed" : "solid"} ${GOLD}`, boxSizing: "border-box" }}>
                      ◆ {String(c.label).toUpperCase()}
                    </div>
                  );
                })}
              </>
            );
          })()}
          {/* where the pointer is (time) */}
          {hoverT != null && !scrubbing.current && (
            <div style={{ position: "absolute", left: hoverT * pps, top: 0, bottom: 0, width: 1, background: "rgba(255,255,255,0.35)", pointerEvents: "none", zIndex: 2 }}>
              <span style={{ position: "absolute", top: 3, left: 4, fontSize: 10, fontWeight: 900, color: "#e8edf5", background: "rgba(11,18,32,0.95)", borderRadius: 4, padding: "0 4px", whiteSpace: "nowrap" }}>{clock(hoverT)}</span>
            </div>
          )}
          {/* clips + their sound */}
          {tl.map((c0, i) => {
            const on = c0.id === target?.id;
            const moving = ghost?.id === c0.id;
            // Mid-trim: the dragged end moves, the other stays where it was.
            const td = tdrag?.id === c0.id ? tdrag : null;
            const c = td ? { ...c0, in: td.in, out: td.out, start: c0.start + (td.in - c0.in), end: c0.start + (td.out - c0.in) } : c0;
            return (
              <div key={c.id}
                onPointerDown={(e) => onBlockDown(e, c, "body")} onPointerMove={onBlockMove} onPointerUp={(e) => onBlockUp(e, c)} onPointerCancel={() => { drag.current = null; stopScroll(); setGhost(null); setTdrag(null); }}
                style={{ position: "absolute", left: c.start * pps, top: 26 + LANE, width: Math.max(4, (c.end - c.start) * pps - 2), height: 134, borderRadius: 8, overflow: "hidden", cursor: "grab", opacity: moving ? 0.5 : 1, outline: on ? `2px solid ${GOLD}` : "none", background: "#111a2b", touchAction: "none", userSelect: "none" }}>
                <div style={{ height: 30, background: colorOf(c), display: "flex", alignItems: "center", gap: 6, padding: "0 8px", fontSize: 12, fontWeight: 900, whiteSpace: "nowrap", overflow: "hidden" }}>
                  <span>{i + 1}</span><span style={{ opacity: 0.9 }}>{tagOf(c)}</span>
                </div>
                <Wave pk={peaks[peakKey(c.take)]} from={c.in} to={c.out} w={Math.max(4, (c.end - c.start) * pps - 2)} h={104} color={colorOf(c)} />
                {/* Where each play came up in the recording. */}
                {(c.marks || []).filter((m) => m.t > c.in + 0.05 && m.t < c.out - 0.05).map((m) => (
                  <div key={`${m.playId}-${m.t}`} title={playName(m)} style={{ position: "absolute", left: (m.t - c.in) * pps, top: 30, bottom: 0, width: 2, background: "rgba(255,255,255,0.55)", pointerEvents: "none" }}>
                    <span style={{ position: "absolute", top: 2, left: 4, fontSize: 10, fontWeight: 900, color: "#fff", whiteSpace: "nowrap", textShadow: "0 1px 2px #000", background: "rgba(0,0,0,0.35)", borderRadius: 4, padding: "0 4px" }}>{playName(m)}</span>
                  </div>
                ))}
                {/* trim handles (user, 2026-12-01: the big ends made it hard to use):
                    a slim bracket, its grab zone 7 px inside the clip, and none
                    on a clip too narrow to grab both its middle and its ends
                    (select it and zoom in, or use I / O). */}
                {((c.end - c.start) * pps >= 36 || on) && ["in", "out"].map((part) => {
                  const lit = on || td?.part === part;
                  const col = lit ? GOLD : "rgba(232,237,245,0.75)";
                  return (
                    <div key={part} title={part === "in" ? "Drag: trim the start (snaps to the playhead)" : "Drag: trim the end (snaps to the playhead)"}
                      onPointerDown={(e) => onBlockDown(e, c, part)} onPointerMove={onBlockMove} onPointerUp={(e) => onBlockUp(e, c)}
                      style={{ position: "absolute", top: 0, bottom: 0, [part === "in" ? "left" : "right"]: 0, width: 7, cursor: "ew-resize", zIndex: 1 }}>
                      <div style={{ position: "absolute", top: 0, bottom: 0, [part === "in" ? "left" : "right"]: 0, width: 5, boxSizing: "border-box",
                        borderTop: `3px solid ${col}`, borderBottom: `3px solid ${col}`, [part === "in" ? "borderLeft" : "borderRight"]: `3px solid ${col}`,
                        borderRadius: part === "in" ? "8px 0 0 8px" : "0 8px 8px 0", pointerEvents: "none" }} />
                    </div>
                  );
                })}
              </div>
            );
          })}
          {/* where a moved clip will land */}
          {/* the stretch marked to cut */}
          {range && (
            <div style={{ position: "absolute", left: range.a * pps, top: 20, bottom: 0, width: range.b != null ? Math.max(2, (range.b - range.a) * pps) : 2,
              background: range.b != null ? "rgba(255,59,48,0.22)" : "#ff3b30", borderLeft: "2px solid #ff3b30", borderRight: range.b != null ? "2px solid #ff3b30" : "none", pointerEvents: "none", zIndex: 2 }} />
          )}
          {ghost && <div style={{ position: "absolute", left: Math.max(0, ghost.at * pps) - 2, top: 22 + LANE, width: 4, height: 142, background: GOLD, borderRadius: 2, pointerEvents: "none", zIndex: 4 }} />}
          {/* the clip being moved, under the pointer */}
          {ghost && (
            <div style={{ position: "absolute", left: ghost.x * pps, top: 40 + LANE, width: Math.max(8, ghost.len * pps), height: 106, borderRadius: 8, border: `2px dashed ${GOLD}`, background: "rgba(246,162,29,0.18)", pointerEvents: "none", zIndex: 4 }} />
          )}
          {/* The cut, while an end is dragged: a bright line where it lands, and the time. */}
          {tdrag && (
            <div style={{ position: "absolute", left: tdrag.at * pps - 1, top: 0, bottom: 0, width: 3, background: tdrag.snap ? "#ff3b30" : "#4ade80", boxShadow: "0 0 10px rgba(74,222,128,0.8)", pointerEvents: "none", zIndex: 3 }}>
              <span style={{ position: "absolute", top: 2, left: 6, whiteSpace: "nowrap", fontSize: 12, fontWeight: 900, color: "#0b1220", background: tdrag.snap ? "#ff3b30" : "#4ade80", borderRadius: 6, padding: "1px 6px" }}>
                {tdrag.part === "in" ? "IN" : "OUT"} {clock(tdrag.part === "in" ? tdrag.in : tdrag.out)}{tdrag.snap ? " · ON PLAYHEAD" : ""}
              </span>
            </div>
          )}
          {/* playhead — with its time on it (user, 2026-12-17: "no way for me to tell what second the playhead is on") */}
          <div style={{ position: "absolute", left: T * pps, top: 0, bottom: 0, width: 2, background: "#ff3b30", pointerEvents: "none", zIndex: 5 }}>
            <span style={{ position: "absolute", top: 1, left: 4, fontSize: 11, fontWeight: 900, color: "#fff", background: "#ff3b30", borderRadius: 4, padding: "1px 5px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{clock(T)}</span>
          </div>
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
