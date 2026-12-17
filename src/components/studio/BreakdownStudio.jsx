// src/components/studio/BreakdownStudio.jsx
//
// EDIT — the breakdown video editor (user, 2026-11-25; reworked 2026-11-27).
// The breakdown tab (Draft / Portal Breakdowns, Draft Reactions) is where
// the graphics are made; its EDIT button opens this, on the same player,
// to put the video together on the site in one sitting:
//
//   0. Script (user, 2026-11-28): the script, written by section, with his
//      stats beside it and the length at 150 words a minute (ScriptEditor).
//   1. Face cam: the admin's takes (30 s – 1 min MP4 clips, user 2026-11-28)
//      dropped in, trimmed / split and ordered — played back to back they
//      are the face cam (utils/studio/faceCam.js). Everything is pegged to
//      it — it's the video's clock and its audio. Sections are set right
//      there as the takes play (M), so the graphics change with them.
//   2. Sections: when each section starts in the recording (Now / ± / tap M
//      as it plays). Each section's graphic comes in there, and the YouTube
//      chapters come from them.
//   3. Plays: every play of his in the Film Manager (filmPlays — his cut of
//      each), all of them, each one's wash button saying Washed / Wash it. Add any of
//      them to a section; a section's plays fill its film window back to
//      back (looping if it runs longer). A washed play shows washed.
//   4. Wash: a play with no wash (or one to fix) is washed right here, on
//      the graphic — drag in the film window to pan, scroll to zoom; each
//      move is a keyframe at that moment of the play. The wash is saved to
//      the play itself (the Film Manager's wash — players.{key}.wash), so
//      the Viewer, the stream window and every later video use it too.
//   5. Export: the finished 1080p MP4, rendered in the browser and written
//      to a file the admin picks (utils/studio/exportMp4.js).
//
// The film comes from the Film Manager's library folder (the same saved
// folder — nothing is picked again). The recording is picked each time;
// the sections and the plays' layout are kept in this browser (per player).
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { assetAt, autoAssign, chaptersText, filmAt, fillMarks, filmLayout, markOrder, overlayViewAt, segmentAt, tagAt, ASSET_SECONDS } from "../../utils/studio/timeline";
import { drawPlayTag, TAG_SEGS } from "../../utils/studio/playTag";
import { drawCover, exportMp4, EXPORT } from "../../utils/studio/exportMp4";
import { FPS_CHOICES, getExportFps, getExportRes, RES_CHOICES, setExportFps, setExportRes } from "../../utils/studio/exportFps";
import { cleanWash, editTag, gamesByIds, groupPlaysForPicker, LABEL_COLORS, playsForPlayer, traitsFor } from "../../utils/film/data";
import { drawFilmFiller } from "../../utils/studio/filmFiller";
import { clipFile, gameFile, pickRoot, rootAccess, savedRoot, saveFileHandle, savedFileHandle } from "../../utils/film/library";
import { exportClips, FaceDeck, faceAt, faceSpans, faceTotal, remapMarks, splitClip } from "../../utils/studio/faceCam";
import ScriptEditor from "./ScriptEditor";
import { loadScript, scriptParts, scriptTotals } from "../../utils/studio/script";
import FaceRecorder from "./FaceRecorder";
import useScriptDrop from "./useScriptDrop";
import LiveEditor from "../gameReview/LiveEditor";
import { sectionStarts } from "../../utils/studio/scriptTakes";
import { draftToReaction, loadCloudEdits, loadEdits, saveCloudEdits } from "../../utils/studio/studioSave";
import ReferencePopout from "./ReferencePopout";
import EditPerformance from "../gameReview/EditPerformance";
import { breakdownEditLog } from "../../utils/studio/editLog";
import { doc as fsDoc, getDoc as fsGet, setDoc as fsSet } from "firebase/firestore";
import { db } from "../../firebase";
import { defaultFeatured, drawProgressBar } from "../../utils/video/progressBar";
import { FeatureStar, IconButton, IconPicker, useIconImages } from "../video/ChapterIcon";
import { draftLogo } from "../../utils/draftLogos";
import { CIRCLE_STYLES, cutsOf, drawMarks, keysAfterCut, editLen, editOf, FX_DEFAULTS, localOf, marksAt, srcAt } from "../../utils/studio/playFx";
import { cfbdTeam, filmName } from "../../utils/film/schedule";
import { cropOf, drawMark, washAt } from "../film/FilmPlayer";
import { DEFAULT_CARD, drawScoutCard } from "../videoAssets/scoutCard";
import { DEFAULT_RESULT, drawPlayResult, RESULT_PRESETS } from "../videoAssets/playResult";

const W = 1920;
const H = 1080;
const UI_BLUE = "#0055a5";
const UI_GOLD = "#f6a21d";
const WASHED = "#0055a5";
const UNWASHED = "#e8731f";
const SEG_COLORS = ["#0055a5", "#6d28d9", "#15803d", "#a52a1e", "#b7791f", "#0e7490", "#be185d"];
const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const btn = (primary) => ({
  border: `1px solid ${primary ? UI_BLUE : "#cfd7e3"}`, background: primary ? UI_BLUE : "#fff", color: primary ? "#fff" : "#1d2433",
  borderRadius: 8, padding: "6px 12px", fontWeight: 800, fontSize: 13, cursor: "pointer",
});
const mini = { ...btn(false), padding: "2px 7px", fontSize: 11 };
const field = { border: "1px solid #cfd7e3", borderRadius: 8, padding: "5px 8px", fontSize: 12 };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#5b6b84" };
const box = { display: "grid", gap: 8, padding: 12, border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" };
const OVERLAYS = [["none", "No graphic"], ["scoutcard", "Scouting Card"], ["playerid", "Player ID"], ["result", "Play Result"]];
const FULL = { x: 0.5, y: 0.5, z: 1 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// The film element's time in GAME seconds: a condensed season's play comes
// from its clip, which plays shifted by the clip's offset (fv.dataset.off).
const ft = (fv) => (fv?.currentTime || 0) + (Number(fv?.dataset.off) || 0);
const fseek = (fv, t) => { fv.currentTime = Math.max(0, t - (Number(fv.dataset.off) || 0)); };
// A play's place on the timeline (which one a film player holds).
const itemKey = (x) => `${x.src?.path}|${x.seg}|${x.index}|${x.pass || 0}|${Math.round((x.start || 0) * 1000)}`;
// A play's camera angles (the stretches between its ✂ cuts) are cut to like separate plays: the spare
// video waits on the next angle's first frame (user, 2026-12-17: "weird transition between the two cuts").
const inCut = (cuts, t) => cuts.some((k) => t >= k.at - 0.0005 && t < k.to);
const angleKey = (hit) => `${itemKey(hit.item)}#${cutsOf(hit.item).filter((k) => hit.srcTime >= k.to - 0.0005).length}`;
const setSrc = (fv, url, off) => { if (fv.dataset.src !== url) { fv.src = url; fv.dataset.src = url; } fv.dataset.off = String(off || 0); };

// The wash badge: clear at a glance which plays are washed.
// A take's sound wave on the timeline (user, 2026-11-28): its peaks (100 a
// second) from in to out, drawn to the take's width.
const WAVE_RATE = 100;
function Wave({ wave, from, to, width, height }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const w = Math.max(1, Math.round(width));
    c.width = w;
    c.height = height;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, w, height);
    if (!wave) return;
    const a = Math.floor(from * WAVE_RATE);
    const b = Math.min(wave.length, Math.ceil(to * WAVE_RATE));
    const n = Math.max(1, b - a);
    const mid = height / 2;
    ctx.fillStyle = "#7fe0c2";
    for (let x = 0; x < w; x += 1) {
      // The loudest peak in this pixel's slice.
      const i0 = a + Math.floor((x / w) * n);
      const i1 = Math.max(i0 + 1, a + Math.floor(((x + 1) / w) * n));
      let m = 0;
      for (let i = i0; i < i1 && i < b; i += 1) if (wave[i] > m) m = wave[i];
      const hh = Math.max(1, m * (height - 4));
      ctx.fillRect(x, mid - hh / 2, 1, hh);
    }
  }, [wave, from, to, width, height]);
  return <canvas ref={ref} style={{ display: "block", width, height }} />;
}
// A file's peaks: decoded once (Web Audio), the loudest sample per 1/100 s, scaled to the loudest.
async function wavePeaks(file) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC();
  try {
    const buf = await ac.decodeAudioData(await file.arrayBuffer());
    const ch = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(buf.sampleRate / WAVE_RATE));
    const out = new Float32Array(Math.ceil(ch.length / step));
    let top = 0;
    for (let i = 0; i < out.length; i += 1) {
      let m = 0;
      const end = Math.min(ch.length, (i + 1) * step);
      for (let j = i * step; j < end; j += 1) { const v = Math.abs(ch[j]); if (v > m) m = v; }
      out[i] = m;
      if (m > top) top = m;
    }
    if (top > 0) for (let i = 0; i < out.length; i += 1) out[i] /= top;
    return out;
  } finally { ac.close().catch(() => {}); }
}

// A play, shown cleanly (user, 2026-11-28): the opponent's logo and the
// year, his label (Good / Bad …) and the trait tags on it — not the file name.
export function PlayTag({ p, dark = false, compact = false, wrap = false }) {
  const logo = dark ? p.oppLogoDark || p.oppLogo : p.oppLogo || p.oppLogoDark;
  const ink = dark ? "#fff" : "#1d2433";
  const traits = compact ? p.traits.slice(0, 2) : p.traits;
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0, ...(wrap ? { flexWrap: "wrap", rowGap: 2 } : { overflow: "hidden", whiteSpace: "nowrap" }) }}>
      {logo ? <img src={logo} alt="" title={p.opp ? `vs ${p.opp}` : ""} style={{ width: compact ? 28 : 34, height: compact ? 28 : 34, objectFit: "contain", flexShrink: 0 }} />
        : <span style={{ fontSize: 10, fontWeight: 900, color: ink, flexShrink: 0 }}>{p.opp ? `vs ${p.opp}` : ""}</span>}
      {/* Its number in its game (Ice Cold Cut-Ups sets it): vs NMSU 1, 2, 3 … */}
      {p.gameNo != null && <span title={`Play ${p.gameNo} from this game`} style={{ flexShrink: 0, fontSize: 11, fontWeight: 900, color: dark ? "#1d2433" : "#fff", background: dark ? "#fff" : "#1d2433", borderRadius: 9, minWidth: 18, height: 18, lineHeight: "18px", textAlign: "center", padding: "0 4px", boxSizing: "border-box" }}>{p.gameNo}</span>}
      <span style={{ fontSize: 11, fontWeight: 900, color: ink, flexShrink: 0 }}>{p.year || ""}</span>
      {p.label && <span style={{ flexShrink: 0, fontSize: 9, fontWeight: 900, color: "#fff", background: LABEL_COLORS[p.label] || "#5f6b7a", borderRadius: 3, padding: "1px 5px", textTransform: "uppercase" }}>{p.label}</span>}
      {traits.map((tr) => <span key={tr} style={{ flexShrink: 0, fontSize: 9, fontWeight: 800, color: dark ? "#cfe0f5" : "#3d5a80", background: dark ? "rgba(255,255,255,0.14)" : "#e8eef7", borderRadius: 3, padding: "1px 5px" }}>{tr}</span>)}
      {compact && p.traits.length > 2 && <span style={{ fontSize: 9, fontWeight: 800, color: dark ? "#cfe0f5" : "#7a8597" }}>+{p.traits.length - 2}</span>}
    </span>
  );
}

// Who a circle is on (user, 2026-11-28: circle opponents too): any We-Draft
// player, or a typed name. null = the video's player.
function WhoPicker({ who, players, fallbackSchool, onPick }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const qq = q.trim().toLowerCase();
  const hits = qq.length < 2 ? [] : players.filter((p) => `${p.First} ${p.Last}`.toLowerCase().includes(qq)).slice(0, 8);
  const label = who ? `${who.first} ${who.last}`.trim() : "Him";
  return (
    <span style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>
      who
      <button type="button" onClick={() => setOpen((o) => !o)} style={{ border: "1px solid #cfd7e3", background: "#fff", borderRadius: 6, padding: "2px 7px", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>{label} ▾</button>
      {open && (
        <span style={{ position: "absolute", zIndex: 6, top: "100%", left: 0, width: 260, background: "#fff", border: "1px solid #cfd7e3", borderRadius: 8, boxShadow: "0 6px 18px rgba(0,0,0,0.15)", padding: 6, display: "grid", gap: 3 }}>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a player, or type a name…" style={{ border: "1px solid #cfd7e3", borderRadius: 6, padding: "4px 7px", fontSize: 12 }}
            onKeyDown={(e) => { if (e.key === "Enter" && q.trim()) { const [f, ...l] = q.trim().split(/\s+/); onPick({ first: f, last: l.join(" "), pos: "", school: fallbackSchool || "" }); setOpen(false); setQ(""); } }} />
          <button type="button" onClick={() => { onPick(null); setOpen(false); setQ(""); }} style={{ textAlign: "left", border: "none", background: "#f4f7fb", borderRadius: 4, padding: "4px 6px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>Him (the video's player)</button>
          {hits.map((p) => (
            <button key={p.id} type="button" onClick={() => { onPick({ id: p.id, first: p.First, last: p.Last, pos: p.Position || "", school: p.School || "" }); setOpen(false); setQ(""); }}
              style={{ textAlign: "left", border: "none", background: "none", padding: "4px 6px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>{p.First} {p.Last} <span style={{ color: "#7a8597" }}>· {p.Position} · {p.School}</span></button>
          ))}
          {qq.length >= 2 && <span style={{ fontSize: 10, color: "#7a8597", padding: "0 6px" }}>Enter = use “{q.trim()}” as typed</span>}
        </span>
      )}
    </span>
  );
}

// The wash button is the wash status (user, 2026-11-28): "Wash it" (orange)
// until it's washed, then "Washed" (blue) — still a click to fix the wash.
// A window of its own for part of the studio (rendered into it with a portal — it closes with the studio).
function PopWindow({ name, title, onWin, onClose, children }) {
  const [win, setWin] = useState(null);
  useEffect(() => {
    const w = window.open("", name, "width=1500,height=1050");
    if (!w) { onClose?.(); return undefined; }
    w.document.title = title;
    w.document.body.innerHTML = "";
    Object.assign(w.document.body.style, { margin: "0", background: "#f3f6fb", fontFamily: "'Barlow', 'Segoe UI', Arial, sans-serif", color: "#1d2433" });
    const root = w.document.createElement("div");
    w.document.body.appendChild(root);
    const gone = () => onClose?.();
    w.addEventListener("beforeunload", gone);
    const iv = setInterval(() => { if (w.closed) { clearInterval(iv); gone(); } }, 500); // (closed some other way)
    setWin({ w, root });
    onWin?.(w);
    return () => { clearInterval(iv); w.removeEventListener("beforeunload", gone); onWin?.(null); w.close(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!win) return null;
  return createPortal(children, win.root);
}

const WashButton = ({ washed, onClick }) => (
  <button type="button" onClick={onClick} title={washed ? "Washed — click to edit the wash (saved to the play)" : "Not washed — wash it here, on the graphic (saved to the play)"}
    style={{ ...mini, flexShrink: 0, fontWeight: 900, background: washed ? WASHED : UNWASHED, borderColor: washed ? WASHED : UNWASHED, color: "#fff" }}>{washed ? "Washed" : "Wash it"}</button>
);

// v2: plays are Film Manager play ids (v1 kept Premiere sequence indexes).
const storeKey = (bd) => `wd.studio2.${bd.playerId}.${bd.mode || "draft"}`;
const oldKey = (bd) => `wd.studio.${bd.playerId}.${bd.mode || "draft"}`;
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

/**
 * props: bd, draw(canvas, view) → the breakdown frame,
 * segs (segsOf), entries (sequenceOf), animSec(anim), boxes(view) → { VID, FACE, hold? }
 * (the windows for a view — the intro's and the zoom out of it are their own;
 * hold: keep the last film frame up), times (DEFAULT_TIMES)
 *
 * A video about several players (Draft Lottery, user 2026-12-04): owners =
 * { segKey: { key: "wd_{id}", playerId, first, last, pos, school, logo, headshot, height, weight, cls } }
 * — whose film each section shows. The plays bin then holds every owner's
 * plays (a filter per player, defaulting to the "Add to" section's), and a
 * play's trim / wash / marks / Player ID are its owner's. Without owners it's
 * the one player of bd, as before. Section flags: seg.sub (folded into the
 * chapter before it — chapters + progress bar), seg.film (always listed under
 * plays), seg.noFilm (a card covers the film window: not offered for plays).
 * scriptReference: the Script tab's reference column; fileBase: the MP4's name.
 */
// A W×H canvas drawn at sc× its pixels (sc 2 = 4K): the drawing still works in W×H units.
function hiCanvas(sc = 1, c = document.createElement("canvas")) {
  c.width = Math.round(W * sc);
  c.height = Math.round(H * sc);
  const x = c.getContext("2d");
  x.setTransform(sc, 0, 0, sc, 0, 0);
  x.imageSmoothingQuality = "high";
  return c;
}

export default function BreakdownStudio({ bd, branding = null, barLook = null, side = null, sidePanel = null, draw, segs, entries, animSec, boxes, times, onClose, startTab = "facecam", gradeText = "", statOpts = [], players = [], owners = null, scriptReference = null, fileBase = "" }) {
  const [tab, setTab] = useState(startTab); // script | facecam | plays
  // The reference pop-out window (Player / Team), open or not.
  const [refOpen, setRefOpen] = useState(false);
  const segKeys = useMemo(() => segs.map((s) => s.key), [segs]);
  // The timed reveals: the verdict's, or a package's own (entries flagged reveal —
  // the Draft Lottery's scratch, one a ticket: user, 2026-12-09, a preamble over
  // the covered card first). revealSegs[r]: the section reveal r is in.
  const revealSegs = useMemo(() => {
    const out = {};
    entries.filter((e) => e.kind === "mov" && e.step > 0 && (e.seg === "verdict" || e.reveal)).forEach((e) => { out[e.step] = e.seg; });
    return out;
  }, [entries]);
  // Their step numbers, in order — not always 1…n (a draft breakdown's Accolades step is 9,
  // after the verdict's 1–3: user, 2026-12-17). Each one's mark is reveal{step}.
  const revealSteps = useMemo(() => Object.keys(revealSegs).map(Number).sort((a, b) => a - b), [revealSegs]);
  const reveals = revealSteps.length;
  const revealSeg = (r) => revealSegs[r] || "verdict";
  const verdictSteps = revealSteps.filter((r) => revealSeg(r) === "verdict");
  const ownReveals = reveals > 0 && Object.values(revealSegs).some((k) => k !== "verdict");
  // Only a package's own (the Draft Lottery's scratches) — not a breakdown's Accolades beside its verdict.
  const scratchReveals = ownReveals && !verdictSteps.length && !revealSteps.some((r) => revealSeg(r) === "background");
  const order = useMemo(() => markOrder(segKeys, revealSteps, (r) => revealSegs[r] || "verdict"), [segKeys, revealSteps, revealSegs]);
  // The sections carry over from the first version (its play layout doesn't).
  const stored = useMemo(() => load(storeKey(bd)) || { marks: load(oldKey(bd))?.marks || null }, [bd.playerId, bd.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = `wd_${bd.playerId}`;

  // The face cam: its clips (kept) and their files (fileId → { file, url, dur, handle } | { handle, ask } | { lost }).
  const [clips, setClipsRaw] = useState(stored?.clips || []);
  const [faceFiles, setFaceFiles] = useState({});
  const [dropOver, setDropOver] = useState(false);
  // The timeline (user, 2026-11-28 — Premiere-like): the selected take, the
  // zoom (pixels a second), and a take's edge being dragged (its frame shows big).
  const [selClip, setSelClip] = useState(null);
  const [pps, setPps] = useState(12);
  const edgeRef = useRef(null);
  const trimRef = useRef(null); // the dragged edge's take, at that frame
  const tlRef = useRef(null);
  const tlScrub = useRef(false);
  // The plays timeline (user, 2026-11-28): the selected play { seg, index }, a drag (move / trim), where it would drop.
  const [selPlay, setSelPlay] = useState(null);
  const playDrag = useRef(null);
  const [dropAt, setDropAt] = useState(null); // { seg, j, x }
  const dropRef = useRef(null);
  // Editing a play's edits (pause / rewind / circle / drawing): { seg, index }; its own clock.
  const [fxEdit, setFxEdit] = useState(null);
  const [fxT, setFxT] = useState(0);
  const [fxPlaying, setFxPlaying] = useState(false);
  const [fxTool, setFxTool] = useState(null); // circle | draw | null
  const fxClock = useRef({ t: 0, playing: false, last: 0 });
  const fxDraft = useRef(null); // a circle / line being drawn on the preview
  // Trimming a play by dragging an end (user, 2026-12-08: "dragging one end or the
  // other should work to trim that side") — the edge's frame shows on the graphic.
  const fxEdge = useRef(null); // "in" | "out" — the play editor's trim bar
  const fxTrim = useRef(null); // { side, lo, hi, x0, v0, w }
  const [fxDom, setFxDom] = useState(null); // the trim bar's range, held while dragging
  const playEdge = useRef(null); // the plays timeline: { path, at, keys, seg, side }
  // Dragging a START edge (user, 2026-12-08: "it should feel like it is getting
  // clipped … how it feels like it shrinks is stupid"): the new start is held
  // in the drag (d.pending) and the block is drawn cut from the left — its end
  // stays put — then saved on let go (the takes / plays after it close up then).
  const [, setTrimTick] = useState(0);
  // A play's preview (user, 2026-12-08): ▶ Preview next to Wash plays it in the
  // preview, in its section's film window, once through. { id, seg }
  const [preview, setPreview] = useState(null);
  const [dragOverSeg, setDragOverSeg] = useState(null);
  // The timeline's tool, Premiere's keys (user, 2026-11-28): V selection, C razor (click a take to cut it there).
  const [tool, setTool] = useState("select");
  const [razorAt, setRazorAt] = useState(null); // seconds under the mouse, razor on
  // Each take file's sound wave (fileId → Float32Array peaks | null while decoding / no sound).
  const [waves, setWaves] = useState({});
  // Section pins (user, 2026-11-28): nothing is placed for you — each section
  // starts where it's pinned (Intro at 0); an unpinned one has no time yet.
  const [pins, setPins] = useState(stored?.pins || stored?.marks || {});
  // The section pins the recording last set (user, 2026-12-08: a section moved by hand —
  // Community on Austin Simmons — must stay put): the recording only moves a pin
  // still where it put it. null = saved before this (all treated as the recording's).
  const autoPinsRef = useRef(stored?.autoPins ?? null);
  const [autoTick, setAutoTick] = useState(0); // (saves it)
  const [assign, setAssign] = useState(stored?.assign || {});
  // Plays set aside per section (user, 2026-11-28): kicked out of the video, kept to bring back.
  const [aside, setAside] = useState(stored?.aside || {});
  const [loop, setLoop] = useState(stored?.loop ?? true);
  // The progress bar (user, 2026-12-01): on / off, each section’s icon, the featured section.
  const [barOn, setBarOn] = useState(stored?.barOn ?? true);
  const [barIcons, setBarIcons] = useState(stored?.barIcons || {});
  const [featuredPick, setFeaturedPick] = useState(stored?.featured || null);
  const [iconFor, setIconFor] = useState(null);
  const [cloud, setCloud] = useState(""); // "" | cloud | local — where the plays last saved
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [spotFor, setSpotFor] = useState(null); // { seg, index }
  const [prog, setProg] = useState(null);
  const [msg, setMsg] = useState("");
  const [av, setAv] = useState(null); // AdminVideoAssets (lookOf, drawPlayerId), loaded on open
  // His film: the Film Manager's plays, their games, the library folder.
  const [raw, setRaw] = useState(null);
  const [games, setGames] = useState({});
  const [root, setRoot] = useState(null);
  const [access, setAccess] = useState("none");
  const [files, setFiles] = useState({}); // gameId → File | null
  // "" = at the playhead (user, 2026-12-08: "when clicking add play default should be where the playhead is").
  const [addTo0, setAddTo] = useState("");
  const [binF, setBinF] = useState("all"); // all | washed | unwashed
  // A several-player video: whose plays the bin shows — "auto" (the Add to section's player, else all), "all", or an owner key.
  const [ownF, setOwnF] = useState("auto");
  // Washing a play: { id, seg } — the preview shows that play in that section's film window.
  const [washing, setWashing] = useState(null);
  const [washT, setWashT] = useState(0);
  const [washPlaying, setWashPlaying] = useState(false);
  const draftRef = useRef(null); // the framing being set (not yet a keyframe)
  const dragRef = useRef(null);
  const wheelTimer = useRef(null);
  const canvasRef = useRef(null);
  const deckRef = useRef(null);
  if (!deckRef.current) deckRef.current = new FaceDeck();
  const faceRef = deckRef; // the face cam "video": the takes back to back
  // The film: two players (user, 2026-12-08: "a weird pause in between plays
  // where it shows a random frame — it should be seamless"). The one on screen
  // (filmRef) and the spare, holding the NEXT play parked on its first frame;
  // at the cut they swap, so the next play is already there — no seek, no load.
  const rootRef = useRef(null);
  // The editor pop-out (user, 2026-12-08: "a popout that only shows the video timeline and film editor").
  const [popOpen, setPopOpen] = useState(false);
  const [popWin, setPopWin] = useState(null); // its window
  const popWinRef = useRef(null);
  popWinRef.current = popOpen ? popWin : null;
  // The studio spreads into the page's side margins (user, 2026-12-08: "use more of the
  // margins on either side so we have more space") — the page's width less 16 px a side.
  const [spread, setSpread] = useState(null); // { width, left } or null (no room to gain)
  useEffect(() => {
    const m = () => {
      const p = rootRef.current?.parentElement;
      if (!p) return;
      const r = p.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const w = vw - 32;
      const next = w > r.width + 8 ? { width: w, left: Math.round(16 - r.left) } : null;
      setSpread((o) => (o?.width === next?.width && o?.left === next?.left ? o : next));
    };
    m();
    window.addEventListener("resize", m);
    const iv = setInterval(m, 1500); // (the page's own layout can move it)
    return () => { window.removeEventListener("resize", m); clearInterval(iv); };
  }, []);
  const filmRef = useRef(null);
  const spareRef = useRef(null);
  const filmA = useRef(null);
  const filmB = useRef(null);
  if (!filmRef.current && filmA.current) { filmRef.current = filmA.current; spareRef.current = filmB.current; }
  useEffect(() => { if (!filmRef.current) { filmRef.current = filmA.current; spareRef.current = filmB.current; } }, []);
  const cancelRef = useRef(false);

  useEffect(() => { import("../AdminVideoAssets").then(setAv).catch(() => {}); }, []);
  // Kept per player in this browser, and the plays in the cloud (utils/studio/studioSave.js —
  // a portal video waits weeks for his commit; a draft video's plays go on to his Draft Reaction).
  // Saved only when something really changed (never an empty copy over the cloud's on open).
  const lastJson = useRef(JSON.stringify({ pins, assign, aside, loop, clips }));
  const stamp = useRef(stored?.updatedAt || 0);
  const fromCloud = useRef(false);
  const cloudTimer = useRef(null);
  const cloudNext = useRef(null);
  const pushCloud = () => {
    const v = cloudNext.current;
    cloudNext.current = null;
    clearTimeout(cloudTimer.current);
    if (v) saveCloudEdits(bd, v).then(setCloud);
  };
  useEffect(() => {
    const json = JSON.stringify({ pins, autoPins: autoPinsRef.current, assign, aside, loop, clips, barOn, barIcons, featuredPick });
    if (json === lastJson.current) return;
    lastJson.current = json;
    const came = fromCloud.current;
    fromCloud.current = false;
    if (!came) stamp.current = Date.now();
    save(storeKey(bd), { pins, autoPins: autoPinsRef.current, assign, aside, loop, clips, barOn, barIcons, featured: featuredPick, updatedAt: stamp.current });
    if (came) return;
    cloudNext.current = { pins, assign, aside, loop, hasFace: clips.length > 0, updatedAt: stamp.current };
    clearTimeout(cloudTimer.current);
    cloudTimer.current = setTimeout(pushCloud, 1500);
  }, [pins, autoTick, assign, aside, loop, clips, barOn, barIcons, featuredPick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => pushCloud(), []); // eslint-disable-line react-hooks/exhaustive-deps
  // On open: the cloud's plays when they're newer than this browser's (another computer, or weeks ago).
  useEffect(() => {
    let c = false;
    loadCloudEdits(bd.mode, bd.playerId).then((cl) => {
      if (c || !cl) return;
      setCloud("cloud");
      if ((cl.updatedAt || 0) <= (stored?.updatedAt || 0) || stamp.current > (stored?.updatedAt || 0)) return;
      fromCloud.current = true;
      stamp.current = cl.updatedAt;
      setAssign(cl.assign || {});
      setAside(cl.aside || {});
      setLoop(cl.loop ?? true);
      // Section pins belong to a recording: only when this computer has none.
      if (!Object.keys(pins || {}).length && cl.pins) setPins(cl.pins);
    });
    return () => { c = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The script (for the estimated sections before there's a face cam) — read again when leaving its tab.
  const [scriptTxt, setScriptTxt] = useState(null);
  useEffect(() => {
    if (tab === "script") return undefined;
    let c = false;
    loadScript(bd).then((r) => { if (!c) setScriptTxt(r.text || {}); }).catch(() => {});
    return () => { c = true; };
  }, [tab, bd.playerId, bd.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── His plays (every owner's, a several-player video) ──
  // The players whose film this video uses: key → { name, school, … } (one: bd's).
  const ownerByKey = useMemo(() => {
    if (!owners) return { [key]: { key, playerId: bd.playerId, first: bd.first, last: bd.last, school: bd.school } };
    const o = {};
    Object.values(owners).forEach((x) => { if (x?.key && !o[x.key]) o[x.key] = x; });
    return o;
  }, [owners, key, bd.playerId, bd.first, bd.last, bd.school]);
  const ownerKeys = Object.keys(ownerByKey).join("|");
  useEffect(() => {
    let c = false;
    const keys = ownerKeys.split("|").filter(Boolean);
    Promise.all(keys.map((k) => playsForPlayer(k).then((ps) => ps.map((p) => ({ ...p, _owner: k }))))).then(async (lists) => {
      const ps = lists.flat();
      const gs = await gamesByIds([...new Set(ps.map((p) => p.gameId))]).catch(() => []);
      if (c) return;
      setGames(Object.fromEntries(gs.map((g) => [g.id, g])));
      setRaw(ps);
    }).catch((e) => { if (!c) { setRaw([]); setMsg(`Couldn't load the plays: ${e.message}`); } });
    savedRoot().then(async (h) => { if (h && !c) { setRoot(h); setAccess(await rootAccess(h)); } });
    return () => { c = true; };
  }, [ownerKeys]);
  // (A play tagged on two of the video's players is in the bin once a player — same id: the first wins.)
  const plays = useMemo(() => [...new Map((raw || []).map((p) => [p.id, p])).values()].map((p) => {
    const ok = p._owner || key;
    const tg = p.players?.[ok] || {};
    const g = games[p.gameId];
    return {
      // path: where its film comes from — the full game, or (the game not on
      // this computer: a condensed season) its clip.
      id: p.id, gameId: p.gameId, path: files[p.gameId] === null && p.clip?.path ? `clip:${p.clip.path}` : p.gameId, file: g?.file || p.file || p.gameId, name: g ? filmName(g) : p.gameId, date: g?.date || String(g?.season || ""),
      in: tg.trim?.in ?? p.in, out: tg.trim?.out ?? p.out, label: tg.label || "", keys: tg.wash?.keys || [], keyed: !!tg.wash?.keyed, traits: tg.traits || [], raw: p, owner: ok,
      // The other team: the side of the film that isn't his.
      ...(() => {
        const mine = String(cfbdTeam(tg.team || ownerByKey[ok]?.school || bd.school || "")).toLowerCase();
        const off = g?.offense || "";
        const def = g?.defense || "";
        const opp = cfbdTeam(String(cfbdTeam(off)).toLowerCase() === mine ? def : String(cfbdTeam(def)).toLowerCase() === mine ? off : (g?.home && String(cfbdTeam(g.home)).toLowerCase() === mine ? g.away : g?.away && String(cfbdTeam(g.away)).toLowerCase() === mine ? g.home : def || off));
        const b = bd.brands?.[opp] || {};
        return { opp, oppLogo: b.Logo1 || "", oppLogoDark: b.LogoDark || "", year: g?.season || String(g?.date || "").slice(0, 4) };
      })(),
    };
  }).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.gameId).localeCompare(String(b.gameId)) || a.in - b.in), [raw, games, key, files, bd.brands, bd.school, ownerByKey]);
  const byId = useMemo(() => Object.fromEntries(plays.map((p) => [p.id, p])), [plays]);
  // A mark saved on a play in the Film Manager → a circle edit for this video:
  // the same look (circle / arrow), spot and size (through the play's wash), shown
  // as the Film Manager shows it — from the play's start until the moment it was set.
  // Draft Breakdowns: the Draft circle / arrow (user, 2026-12-11) — new marks
  // get it, and the generic ring / Film Manager marks already on plays draw that way.
  const markTheme = (bd.mode || "draft") === "draft" ? "draft" : null;
  // The NFL Draft logo inside the Draft circle (its class's, else 2027's) — wiped off as it comes on.
  const markLogo = useRef(null);
  useEffect(() => {
    if (markTheme !== "draft") { markLogo.current = null; return; }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => { markLogo.current = img; };
    img.src = draftLogo(bd.cls) || draftLogo(2027);
  }, [markTheme, bd.cls]);
  const fmFx = (pl, it, tg, who) => {
    const sp = tg.spot;
    const view = pl.keys.length ? washAt(pl.keys, sp.t) : { x: 0.5, y: 0.5, z: 1 };
    const r = cropOf(view, 1, 1);
    const kind = sp.kind || (tg.legacy?.mark === "arrow" ? "arrow" : "circle");
    const until = clamp(sp.t, it.in + 0.3, Math.max(it.in + 0.3, it.out));
    return {
      id: `fm-${pl.id}-${who ? who.id || who.first : "him"}`, kind: "circle", fm: true, at: Math.round(it.in * 100) / 100, until: Math.round(until * 100) / 100, look: "wd",
      style: markTheme === "draft" ? (kind === "arrow" ? "draftarrow" : "draftcircle") : kind === "arrow" ? "fmarrow" : "fmcircle", color: sp.color || "#f6a21d", who,
      x: Math.round(((sp.x - r.sx) / r.sw) * 1000) / 1000, y: Math.round(((sp.y - r.sy) / r.sh) * 1000) / 1000, r: Math.round(((sp.size || 0.06) / r.sh) * 1000) / 1000,
    };
  };
  // A play's edits before any are made here: his Film Manager mark, if he has one on it (user, 2026-11-28 — it shows up already).
  const defaultFx = (it) => {
    const pl = byId[it.play];
    const tg = pl?.raw.players?.[pl.owner || key];
    return pl && tg?.spot ? [fmFx(pl, it, tg, null)] : [];
  };
  // His circle shows on every play automatically (user, 2026-12-11) — also on a
  // play with edits of its own (made before the circle was set, or a pause /
  // rewind added since) — unless it was taken off that play here (item.fmOff).
  const withFx = (it) => {
    if (!it) return it;
    if (it.fx === undefined) return { ...it, fx: defaultFx(it) };
    const add = defaultFx(it).filter((d) => !it.fx.some((f) => f.id === d.id) && !(it.fmOff || []).includes(d.id));
    return add.length ? { ...it, fx: [...it.fx, ...add] } : it;
  };
  // The strength / weakness tag (user, 2026-11-28): plays in Strengths /
  // Weaknesses (draft, portal, and reactions — their plays come from the draft video). item.tag: undefined = his tagged
  // trait (the first of the play's Film Manager traits on that section's list,
  // else one not on the other list), "" = none, text = set here (this video only).
  const tagsOn = (seg) => TAG_SEGS.includes(seg);
  const norm = (x) => String(x || "").trim().toLowerCase();
  const tagList = (seg) => (bd[seg] || []).map((x) => String(x.title || "").trim()).filter(Boolean);
  const defaultTag = (seg, pl) => {
    if (!pl) return "";
    const list = tagList(seg);
    const hit = list.find((l) => pl.traits.some((tr) => norm(tr) === norm(l)));
    if (hit) return hit;
    const other = tagList(seg === "strengths" ? "weaknesses" : "strengths").map(norm);
    return pl.traits.find((tr) => !other.includes(norm(tr))) || "";
  };
  // The tag picker (the play editor + the timeline's selected play).
  // Any tag (user, 2026-12-11): type anything, or pick from his strengths /
  // weaknesses, the play's traits and every trait for his position.
  const [posTraits, setPosTraits] = useState([]);
  useEffect(() => { let c = false; traitsFor(bd.pos).then((t) => { if (!c) setPosTraits([...t.position, ...t.generic]); }).catch(() => {}); return () => { c = true; }; }, [bd.pos]);
  const tagPicker = (seg, index, it, pl) => {
    if (!tagsOn(seg) || !it) return null;
    const cur = it.tagText || "";
    const seen = new Set();
    const sugg = [...tagList(seg), ...(pl?.traits || []), ...tagList(seg === "strengths" ? "weaknesses" : "strengths"), ...posTraits]
      .map((x) => String(x || "").trim()).filter((x) => x && !seen.has(norm(x)) && seen.add(norm(x)));
    const color = seg === "weaknesses" ? "#d23c3c" : "#1e9e57";
    const set = (v) => editItem(seg, index, (x) => ({ ...x, tag: v }));
    const commit = (el) => { const v = el.value.trim(); if (v !== cur) set(v); };
    const listId = `bdtags-${seg}-${index}`;
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 900, color }} title="The tag bottom left of the film while this play runs — back-to-back plays with the same tag keep it up">
        {seg === "weaknesses" ? "✕" : "✓"} Tag
        <input key={`${listId}-${cur}`} defaultValue={cur} list={listId} placeholder="No tag — type or pick"
          style={{ ...field, padding: "2px 6px", fontSize: 11, borderColor: color, width: 200 }}
          onFocus={(e) => e.target.select()}
          onBlur={(e) => commit(e.target)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.target.blur(); if (e.key === "Escape") { e.target.value = cur; e.target.blur(); } }} />
        <datalist id={listId}>{sugg.map((l) => <option key={l} value={l} />)}</datalist>
        {cur && <button type="button" style={mini} onClick={() => set("")} title="No tag on this play">✕</button>}
        {it.tag === undefined
          ? <span style={{ fontSize: 10, fontWeight: 800, color: "#9aa5b5" }}>{cur ? "his tag" : "none tagged"}</span>
          : <button type="button" style={mini} onClick={() => set(undefined)} title="Back to the trait tagged on the play">↺</button>}
      </span>
    );
  };
  const tagTextOf = (seg, it) => (!tagsOn(seg) || !it ? "" : it.tag !== undefined ? String(it.tag || "").trim() : defaultTag(seg, byId[it.play]));
  const assignFx = useMemo(() => Object.fromEntries(Object.entries(assign).map(([k, l]) => [k, (l || []).map((it) => ({ ...withFx(it), tagText: tagTextOf(k, it) }))])), [assign, byId, bd]); // eslint-disable-line react-hooks/exhaustive-deps
  const playNo = useMemo(() => Object.fromEntries(plays.map((p, i) => [p.id, i + 1])), [plays]);
  // The play being edited (pause / rewind / circle / drawing).
  const fxItem = fxEdit ? (assignFx[fxEdit.seg] || [])[fxEdit.index] || null : null;
  const fxPlay = fxItem ? byId[fxItem.play] : null;
  const fxLen = fxItem ? editLen(fxItem) : 0;

  // The game files, from the library folder.
  const gameIds = useMemo(() => [...new Set(plays.map((p) => p.gameId))].join("|"), [plays]);
  useEffect(() => {
    if (access !== "granted" || !root || !gameIds) return undefined;
    let c = false;
    (async () => {
      const out = {};
      for (const gid of gameIds.split("|")) {
        const g = games[gid];
        out[gid] = g ? await gameFile(root, g).catch(() => null) : null; // eslint-disable-line no-await-in-loop
        // No full game: its plays' clips (File.offset = the game time of the clip's 0).
        if (!out[gid]) {
          for (const p of (raw || []).filter((x) => x.gameId === gid && x.clip?.path)) {
            const k = `clip:${p.clip.path}`;
            if (!(k in out)) out[k] = await clipFile(root, p.clip).catch(() => null); // eslint-disable-line no-await-in-loop
          }
        }
      }
      if (!c) setFiles(out);
    })();
    return () => { c = true; };
  }, [access, root, gameIds, games]); // eslint-disable-line react-hooks/exhaustive-deps
  const allowFolder = async () => {
    try {
      if (root) { setAccess(await rootAccess(root, true)); return; }
      const h = await pickRoot();
      setRoot(h);
      setAccess(await rootAccess(h, true));
    } catch (e) { if (e.name !== "AbortError") setMsg(e.message); }
  };
  const urls = useMemo(() => Object.fromEntries(Object.entries(files).filter(([, f]) => f).map(([p, f]) => [p, URL.createObjectURL(f)])), [files]);
  useEffect(() => () => Object.values(urls).forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const offs = useMemo(() => Object.fromEntries(Object.entries(files).filter(([, f]) => f).map(([p, f]) => [p, f.offset || 0])), [files]);

  // No face cam yet (user, 2026-11-28 — a portal video prepped before he
  // commits): the sections estimated from the script at 150 words a minute
  // (a section with no script yet: its usual length), on a plain clock.
  const est = clips.length === 0;
  const estSecs = useMemo(() => {
    const tot = scriptTotals(segs, bd, scriptTxt || {});
    const all = { ...times, ...(bd.times || {}) };
    return Object.fromEntries(segKeys.map((k) => {
      const sec = tot.sections.find((x) => x.key === k)?.sec || 0;
      return [k, { sec: Math.round((sec > 0.5 ? sec : all[k] || 30) * 10) / 10, scripted: sec > 0.5 }];
    }));
  }, [segs, bd, scriptTxt, times, segKeys]);
  const estPins = useMemo(() => {
    const out = {};
    let at = 0;
    segKeys.forEach((k) => { out[k] = Math.round(at * 10) / 10; at += estSecs[k].sec; });
    return out;
  }, [segKeys, estSecs]);
  const duration = est ? Math.round(segKeys.reduce((s0, k) => s0 + estSecs[k].sec, 0) * 10) / 10 : faceTotal(clips);
  // The section pins in use: the estimate's, else the admin's.
  // (Reveals timed before the face cam is in count on the estimate too.)
  const P = useMemo(() => (est ? { ...estPins, ...Object.fromEntries(Object.entries(pins || {}).filter(([k]) => k.startsWith("reveal"))) } : pins), [est, estPins, pins]);
  useEffect(() => { deckRef.current.setVirtual(est ? duration : 0); }, [est, duration]);
  // Every section's start for the timing math: its pin, else (not pinned) the next pinned one's — no time on screen.
  // The verdict's reveals (user, 2026-12-08: "choose when things like the verdict reveals happen"):
  // a pinned reveal where it's pinned; one not pinned spread evenly through the verdict, after
  // its coming-in clip — so they always happen. revealAuto: which ones are auto.
  const verdictIn = animSec("verdict") || 2;
  const { marks, revealAuto } = useMemo(() => {
    if (!duration) return { marks: null, revealAuto: {} };
    const m = fillMarks(segKeys, P, duration);
    const auto = {};
    const vi = segKeys.indexOf("verdict");
    const vn = verdictSteps.length;
    const vid = (i) => `reveal${verdictSteps[i - 1]}`; // the i-th verdict reveal's mark
    if (vi > 0 && vn) {
      const v = m.verdict;
      const end = vi < segKeys.length - 1 ? m[segKeys[vi + 1]] ?? duration : duration;
      const from = v + Math.min(verdictIn + 0.5, (end - v) * 0.4);
      // Runs of auto ones spread evenly between the timed ones around them.
      let i = 1;
      while (end - v >= 0.5 && i <= vn) {
        if (P[vid(i)] != null) { i += 1; continue; }
        let j = i;
        while (j < vn && P[vid(j + 1)] == null) j += 1;
        const len = j - i + 1;
        const n0 = j === vn ? end : P[vid(j + 1)];
        // Before the first timed one: from after the verdict comes in — or, timed earlier than that, from the verdict's start.
        const early = i === 1 && n0 < from + 0.3 * len;
        const p0 = i === 1 ? (early ? v : from) : P[vid(i - 1)];
        const off = i > 1 || early ? 1 : 0;
        for (let k = 0; k < len; k += 1) {
          m[vid(i + k)] = Math.round((p0 + ((n0 - p0) * (k + off)) / (len + off)) * 10) / 10;
          auto[vid(i + k)] = true;
        }
        i = j + 1;
      }
    }
    // A package's own reveals (not the verdict's): where pinned, else a
    // preamble into their section — up to 10 s, after it comes in.
    for (const r of revealSteps) {
      const k = revealSegs[r];
      if (!k || k === "verdict" || P[`reveal${r}`] != null || m[k] == null) continue;
      const i = segKeys.indexOf(k);
      const end = i < segKeys.length - 1 ? m[segKeys[i + 1]] ?? duration : duration;
      const inLen = animSec(entries.find((e) => e.kind === "mov" && e.seg === k && e.step === 0)?.anim) || 0;
      m[`reveal${r}`] = Math.round(Math.min(m[k] + inLen + 10, m[k] + Math.max(inLen, (end - m[k]) * 0.4)) * 10) / 10;
      auto[`reveal${r}`] = true;
    }
    return { marks: m, revealAuto: auto };
  }, [segKeys, P, duration, revealSteps, verdictIn, revealSegs]); // eslint-disable-line react-hooks/exhaustive-deps
  // r: the reveal's step number.
  const revealName = (r) => (entries.find((e) => e.kind === "png" && e.seg === revealSeg(r) && e.step === r)?.label || `Reveal ${r}`).replace(/^(Verdict|Background) /, "");
  const revealIds = revealSteps.map((r) => `reveal${r}`);
  const revealLen = (r) => animSec(entries.find((e) => e.kind === "mov" && e.seg === revealSeg(r) && e.step === r)?.anim || "reveal") || 0;
  // A reveal stays inside the verdict, in order with the other timed ones (auto ones make room).
  const setReveal = (id, at) => {
    if (!marks) return;
    const i = revealIds.indexOf(id);
    const sk = revealSeg(revealSteps[i]);
    const vi = segKeys.indexOf(sk);
    const same = (x) => revealSeg(revealSteps[revealIds.indexOf(x)]) === sk;
    const prev = revealIds.slice(0, i).reverse().find((x) => same(x) && P[x] != null);
    const next = revealIds.slice(i + 1).find((x) => same(x) && P[x] != null);
    const lo = prev ? Math.max(marks[sk], P[prev] + 0.3 * (i - revealIds.indexOf(prev))) : marks[sk] + (sk === "verdict" ? 0.3 * i : 0);
    const end = vi < segKeys.length - 1 ? marks[segKeys[vi + 1]] ?? duration : duration;
    const hi = next ? Math.min(end - 0.1, P[next] - 0.3) : end - 0.1;
    setPins((m) => ({ ...m, [id]: Math.round(clamp(at, lo, Math.max(lo, hi)) * 10) / 10 }));
  };
  const revDrag = useRef(null);
  const onRevDown = (e, id) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    revDrag.current = { id, x0: e.clientX, at0: marks[id] ?? 0, moved: false };
  };
  const onRevMove = (e) => {
    const d = revDrag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
    d.moved = true;
    setReveal(d.id, d.at0 + (e.clientX - d.x0) / pps);
  };
  const onRevUp = () => {
    const d = revDrag.current;
    revDrag.current = null;
    if (d && !d.moved) seek(marks?.[d.id] ?? 0);
  };
  const faceReady = clips.length > 0 && clips.every((c) => faceFiles[c.fileId]?.url);
  const face = faceReady ? { duration } : null;
  const canPlay = faceReady || (est && duration > 0);
  const layout = useMemo(() => (marks && duration ? filmLayout({ segKeys, marks, duration, assign: assignFx, plays: byId, loop }) : []), [segKeys, marks, duration, assignFx, byId, loop]);
  const missing = [...new Set(layout.map((x) => x.src.path))].filter((g) => !files[g]);
  const spans = useMemo(() => faceSpans(clips), [clips]);

  // ── 1 · Face cam: the takes ──
  // A change to the takes carries the section marks with their words.
  const setClips = (fn) => setClipsRaw((old) => {
    const next = typeof fn === "function" ? fn(old) : fn;
    const total = faceTotal(next);
    if (old.length && total) setPins((m) => remapMarks(m, old, next));
    return next;
  });
  // The deck follows the takes (and their files).
  useEffect(() => {
    deckRef.current.setClips(clips.filter((c) => faceFiles[c.fileId]?.url).map((c) => ({ id: c.id, url: faceFiles[c.fileId].url, file: faceFiles[c.fileId].file, in: c.in, out: c.out })));
  }, [clips, faceFiles]);
  useEffect(() => () => deckRef.current?.destroy(), []);
  // The sound waves: each file decoded once, one at a time.
  useEffect(() => {
    const todo = Object.entries(faceFiles).filter(([id, f]) => f.file && !(id in waves));
    if (!todo.length) return undefined;
    let c = false;
    (async () => {
      for (const [id, f] of todo) {
        if (c) return;
        setWaves((w) => ({ ...w, [id]: null }));
        const peaks = await wavePeaks(f.file).catch(() => null); // eslint-disable-line no-await-in-loop
        if (!c) setWaves((w) => ({ ...w, [id]: peaks }));
      }
    })();
    return () => { c = true; };
  }, [faceFiles]); // eslint-disable-line react-hooks/exhaustive-deps
  const metaOf = (file) => new Promise((res) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => res({ url, dur: v.duration || 0 });
    v.onerror = () => { URL.revokeObjectURL(url); res(null); };
    v.src = url;
  });
  const uid = () => Math.random().toString(36).slice(2, 10);
  // New takes: in name order (cameras name them by time), after the takes already in.
  const addTakes = async (items) => {
    const list = [...items].filter((x) => x.file && /^video\/|\.(mp4|m4v|mov)$/i.test(x.file.type || x.file.name))
      .sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }));
    if (!list.length) { setMsg("Drop MP4 video files."); return; }
    const added = [];
    const filesNew = {};
    for (const { file, handle } of list) {
      const m = await metaOf(file); // eslint-disable-line no-await-in-loop
      if (!m) { setMsg(`${file.name} won't play here — it needs to be an MP4 (H.264).`); continue; } // eslint-disable-line no-continue
      const fileId = uid();
      if (handle) saveFileHandle(`facecam:${fileId}`, handle);
      filesNew[fileId] = { file, url: m.url, dur: m.dur, handle };
      added.push({ id: uid(), fileId, name: file.name, in: 0, out: Math.floor(m.dur * 100) / 100, dur: m.dur });
    }
    if (!added.length) return;
    setFaceFiles((f) => ({ ...f, ...filesNew }));
    setClips((c) => [...c, ...added]);
    setMsg(`${added.length} take${added.length > 1 ? "s" : ""} added. Trim each one (Trim, then I / O), then set when each section starts.`);
  };
  const pickTakes = async () => {
    if (!window.showOpenFilePicker) { document.getElementById("wd-facecam-input")?.click(); return; }
    try {
      const hs = await window.showOpenFilePicker({ id: "wd-facecam", multiple: true, types: [{ description: "Face cam", accept: { "video/*": [".mp4", ".m4v", ".mov"] } }] });
      addTakes(await Promise.all(hs.map(async (h) => ({ file: await h.getFile(), handle: h }))));
    } catch (e) { if (e.name !== "AbortError") setMsg(e.message); }
  };
  const onDrop = async (e) => {
    e.preventDefault();
    setDropOver(false);
    const items = [...(e.dataTransfer.items || [])].filter((it) => it.kind === "file");
    const plain = [...(e.dataTransfer.files || [])];
    // The file's handle when the browser gives one (Chrome / Edge), so it opens again next time.
    const got = await Promise.all(items.map(async (it, i) => {
      const h = it.getAsFileSystemHandle ? await it.getAsFileSystemHandle().catch(() => null) : null;
      const file = h?.kind === "file" ? await h.getFile() : it.getAsFile() || plain[i];
      return { file, handle: h?.kind === "file" ? h : null };
    }));
    addTakes(got.length ? got : plain.map((file) => ({ file, handle: null })));
  };
  // Last time's takes: their saved handles (one click grants any that need it).
  useEffect(() => {
    let c = false;
    (async () => {
      for (const cl of stored?.clips || []) {
        const h = await savedFileHandle(`facecam:${cl.fileId}`); // eslint-disable-line no-await-in-loop
        if (c) return;
        if (!h) { setFaceFiles((f) => ({ ...f, [cl.fileId]: f[cl.fileId] || { lost: true } })); continue; } // eslint-disable-line no-continue
        const perm = await h.queryPermission?.({ mode: "read" }); // eslint-disable-line no-await-in-loop
        if (perm === "granted") {
          const file = await h.getFile().catch(() => null); // eslint-disable-line no-await-in-loop
          const m = file ? await metaOf(file) : null; // eslint-disable-line no-await-in-loop
          if (!c) setFaceFiles((f) => ({ ...f, [cl.fileId]: m ? { file, url: m.url, dur: m.dur, handle: h } : { handle: h, lost: true } }));
        } else setFaceFiles((f) => ({ ...f, [cl.fileId]: { handle: h, ask: true } }));
      }
    })();
    return () => { c = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const askCount = Object.values(faceFiles).filter((x) => x.ask).length;
  const reopenTakes = async () => {
    for (const [fileId, x] of Object.entries(faceFiles)) {
      if (!x.ask) continue; // eslint-disable-line no-continue
      try {
        if ((await x.handle.requestPermission({ mode: "read" })) !== "granted") continue; // eslint-disable-line no-await-in-loop, no-continue
        const file = await x.handle.getFile(); // eslint-disable-line no-await-in-loop
        const m = await metaOf(file); // eslint-disable-line no-await-in-loop
        setFaceFiles((f) => ({ ...f, [fileId]: m ? { file, url: m.url, dur: m.dur, handle: x.handle } : { handle: x.handle, lost: true } }));
      } catch { /* skipped */ }
    }
  };
  // A take whose file is gone: pick it again (same take, same trims).
  const relinkTake = async (fileId) => {
    if (!window.showOpenFilePicker) { setMsg("Relinking needs Chrome or Edge."); return; }
    try {
      const [handle] = await window.showOpenFilePicker({ id: "wd-facecam", types: [{ description: "Face cam", accept: { "video/*": [".mp4", ".m4v", ".mov"] } }] });
      const file = await handle.getFile();
      const m = await metaOf(file);
      if (!m) { setMsg("That file won't play here."); return; }
      saveFileHandle(`facecam:${fileId}`, handle);
      setFaceFiles((f) => ({ ...f, [fileId]: { file, url: m.url, dur: m.dur, handle } }));
    } catch (e) { if (e.name !== "AbortError") setMsg(e.message); }
  };
  const editClip = (id, patch) => setClips((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const moveClip = (id, d) => setClips((cs) => {
    const i = cs.findIndex((c) => c.id === id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= cs.length) return cs;
    const l = [...cs];
    [l[i], l[j]] = [l[j], l[i]];
    return l;
  });
  const removeClip = (id) => { if (selClip === id) setSelClip(null); setClips((cs) => cs.filter((c) => c.id !== id)); };

  // ── Record page + Live Editor (user, 2026-12-01) ──
  // Record (its own tab): the script on screen, one part at a time, and the
  // camera (FaceRecorder). Takes go into Live Drop\{Player}\{folder} and into
  // the Live Editor pop-out (Game Review's) in SCRIPT ORDER (useScriptDrop).
  // The face cam here FOLLOWS the Live Editor: its clips are the recorded
  // takes (clip.live), and each section is pinned where its first part starts.
  const scriptPartsList = useMemo(() => segs.flatMap((seg) => scriptParts(seg, bd, scriptTxt || {}).map((p) => ({ id: p.id, seg: seg.key, segLabel: seg.label, label: p.label }))), [segs, bd, scriptTxt]);
  const partOrder = useMemo(() => scriptPartsList.map((p) => p.id), [scriptPartsList]);
  const partSeg = useMemo(() => Object.fromEntries(scriptPartsList.map((p) => [p.id, p.seg])), [scriptPartsList]);
  const who = useMemo(() => ({ key: `wd_${bd.playerId}`, name: `${bd.first || ""} ${bd.last || ""}`.trim() || "Player" }), [bd.playerId, bd.first, bd.last]);
  const scriptDrop = useScriptDrop({ root, access, who, mode: bd.mode, order: partOrder });
  const [recSeen, setRecSeen] = useState(startTab === "record"); // the Record page stays mounted once opened (camera warm, a take keeps going)
  const [recOn, setRecOn] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [redoReq, setRedoReq] = useState(null);
  const rerecord = (clip) => { setRedoReq({ part: clip.part ?? clip.playId, clipId: clip.id, at: Date.now() }); setRecSeen(true); setTab("record"); window.focus(); };
  const clipsRef = useRef(clips);
  clipsRef.current = clips;
  const faceFilesRef = useRef(faceFiles);
  faceFilesRef.current = faceFiles;
  const liveSig = useRef("");
  const [resyncTick, setResyncTick] = useState(0);
  useEffect(() => {
    const live = scriptDrop.edit?.clips;
    if (!live || !scriptDrop.dir) return undefined;
    let c = false;
    (async () => {
      const add = {};
      for (const lc of live) {
        const fid = `live:${lc.take}`;
        if (faceFilesRef.current[fid]?.url || add[fid]) continue; // eslint-disable-line no-continue
        const file = await scriptDrop.file(lc.film); // eslint-disable-line no-await-in-loop
        if (!file) continue; // eslint-disable-line no-continue
        const m = await metaOf(file); // eslint-disable-line no-await-in-loop
        if (!m) continue; // eslint-disable-line no-continue
        const handle = await scriptDrop.dir.getFileHandle(lc.film).catch(() => null); // eslint-disable-line no-await-in-loop
        if (handle) saveFileHandle(`facecam:${fid}`, handle);
        add[fid] = { file, url: m.url, dur: m.dur, handle };
      }
      if (c) return;
      if (Object.keys(add).length) setFaceFiles((f) => ({ ...f, ...add }));
      const known = { ...faceFilesRef.current, ...add };
      const mapped = live.map((lc) => ({
        id: lc.id, fileId: `live:${lc.take}`, name: lc.name || lc.take, in: lc.in, out: lc.out,
        dur: known[`live:${lc.take}`]?.dur || lc.out, part: lc.part ?? lc.playId, take: lc.take, live: true,
      }));
      const sig = JSON.stringify(mapped.map((x) => [x.id, x.in, x.out]));
      if (sig === liveSig.current && clipsRef.current.some((x) => x.live)) return;
      liveSig.current = sig;
      const old = clipsRef.current;
      const first = old.findIndex((x) => x.live);
      const rest = old.filter((x) => !x.live);
      const at = first < 0 ? rest.length : old.slice(0, first).filter((x) => !x.live).length;
      const next = [...rest.slice(0, at), ...mapped, ...rest.slice(at)];
      // (Not setClips: its remap carried the pins on top of the re-timing below —
      // user, 2026-12-11, Dylan Stewart: Background thrown to 0:00 and then held
      // there as if moved by hand. Only a pin really moved by hand is carried.)
      setClipsRaw(next);
      // Sections follow the script: each starts where its first recorded part does.
      const offset = faceSpans(next).find((s) => s.live)?.start || 0;
      const starts = sectionStarts(mapped, partSeg);
      setPins((pm) => {
        const out = { ...pm };
        const was = autoPinsRef.current;
        const auto = { ...(was || {}) };
        order.forEach((o) => {
          if (o.reveal || starts[o.seg] == null || o.seg === segKeys[0]) return;
          const v = Math.round((offset + starts[o.seg]) * 10) / 10;
          const byHand = was && pm[o.id] != null && (was[o.id] == null || Math.abs(was[o.id] - pm[o.id]) > 0.05);
          if (!byHand) out[o.id] = v;
          else if (old.length) out[o.id] = remapMarks({ x: pm[o.id] }, old, next).x;
          auto[o.id] = v;
        });
        autoPinsRef.current = auto;
        return out;
      });
      setAutoTick((n) => n + 1);
    })();
    return () => { c = true; };
  }, [scriptDrop.edit, scriptDrop.dir, scriptDrop.saving.length, resyncTick]); // eslint-disable-line react-hooks/exhaustive-deps
  // ↺ Every section back where the script's takes put it (hand moves dropped).
  const resyncSections = () => { autoPinsRef.current = null; liveSig.current = ""; setResyncTick((n) => n + 1); };
  // A section starts at the top of this take.
  const startSectionAt = (id, clipId) => {
    const sp = spans.find((x) => x.id === clipId);
    if (!sp || !id) return;
    const at = Math.round(sp.start * 10) / 10;
    // Kept in order: sections before it start no later, sections after it no earlier.
    const pos = order.findIndex((o) => o.id === id);
    setPins((m) => {
      const next = { ...(m || {}), [id]: at };
      order.forEach((o, j) => {
        if (j < pos && next[o.id] != null && next[o.id] > at) next[o.id] = at;
        if (j > pos && next[o.id] != null && next[o.id] < at) next[o.id] = at;
      });
      return next;
    });
  };
  const sectionsIn = (sp, i) => [
    ...(i === 0 ? [segKeys[0]] : []),
    ...order.filter((o) => !o.reveal && pins[o.id] != null && pins[o.id] >= sp.start - 0.05 && pins[o.id] < sp.end - 0.05).map((o) => o.seg),
  ];

  // ── The timeline's edits (Premiere's keys) ──
  // Ctrl+K: cut the take under the playhead there. Q / W: ripple trim — the
  // take's start (Q) or end (W) to the playhead. Delete: take the selected take out.
  const cutAt = (at) => {
    const hit = faceAt(spans, at);
    if (!hit) return;
    const next = splitClip(clips, hit.span.id, Math.round(hit.local * 100) / 100, uid());
    if (next === clips) { setMsg("Too close to the take's edge to cut."); return; }
    setClips(next);
  };
  const cutAtPlayhead = () => {
    const hit = faceAt(spans, faceRef.current.currentTime);
    if (!hit) return;
    const next = splitClip(clips, hit.span.id, Math.round(hit.local * 100) / 100, uid());
    if (next === clips) { setMsg("Too close to the take's edge to cut."); return; }
    setClips(next);
    setSelClip(next[hit.i + 1]?.id || null);
  };
  const rippleTrim = (side) => {
    const now = faceRef.current.currentTime;
    const hit = faceAt(spans, now);
    if (!hit) return;
    const c = hit.span;
    if (side === "start") {
      if (hit.local >= c.out - 0.2) return;
      editClip(c.id, { in: Math.round(hit.local * 100) / 100 });
      setTimeout(() => seek(c.start), 0); // the take now starts at the playhead's words
    } else {
      if (hit.local <= c.in + 0.2) return;
      editClip(c.id, { out: Math.round(hit.local * 100) / 100 });
    }
  };
  const stepFrames = (n) => { faceRef.current.pause(); setPlaying(false); seek(faceRef.current.currentTime + n / 30); };
  // Dragging a take's edge: its in / out follows (ripple — the takes after it move up or back).
  const showEdge = (url, at) => {
    const v = trimRef.current;
    if (!v || !url) return;
    if (v.dataset.src !== url) { v.src = url; v.dataset.src = url; }
    v.currentTime = at;
  };
  const onEdgeDown = (e, c, side) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    faceRef.current.pause();
    setPlaying(false);
    setSelClip(c.id);
    const url = faceFiles[c.fileId]?.url;
    edgeRef.current = { id: c.id, side, x0: e.clientX, in0: c.in, out0: c.out, dur: c.dur, url };
    showEdge(url, side === "in" ? c.in : c.out - 0.03);
  };
  const onEdgeMove = (e) => {
    const d = edgeRef.current;
    if (!d) return;
    const ds = (e.clientX - d.x0) / pps;
    if (d.side === "in") {
      const v = clamp(Math.round((d.in0 + ds) * 100) / 100, 0, d.out0 - 0.2);
      d.pending = v;
      setTrimTick((n) => n + 1);
      showEdge(d.url, v);
    } else {
      const v = clamp(Math.round((d.out0 + ds) * 100) / 100, d.in0 + 0.2, d.dur);
      editClip(d.id, { out: v });
      showEdge(d.url, Math.max(d.in0, v - 0.03));
    }
  };
  const onEdgeUp = () => {
    const d = edgeRef.current;
    edgeRef.current = null;
    if (d && d.side === "in" && d.pending != null && d.pending !== d.in0) editClip(d.id, { in: d.pending });
    else setTrimTick((n) => n + 1);
  };
  // Dragging a section's pin along the timeline.
  const pinDrag = useRef(null);
  // (user, 2026-12-17 — the Plays & export pop-out: "click on chapters and adjust when they start"):
  // a click on a flag goes there; a drag moves it, kept between the sections either side (½ s apart),
  // snapping to the playhead within 8 px.
  const pinBounds = (id) => {
    const secs = order.filter((o) => !o.reveal && o.seg !== segKeys[0]);
    const i = secs.findIndex((o) => o.id === id);
    const prev = secs.slice(0, i).reverse().find((o) => pins[o.id] != null);
    const next = secs.slice(i + 1).find((o) => pins[o.id] != null);
    const lo = prev ? pins[prev.id] + 0.5 : 0.5;
    return [lo, Math.max(lo, next ? pins[next.id] - 0.5 : duration - 0.5)];
  };
  const moveSection = (id, at) => { const [lo, hi] = pinBounds(id); setMark(id, clamp(at, lo, hi)); };
  const onPinDown = (e, id) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pinDrag.current = { id, x0: e.clientX, at0: pins[id] ?? 0, moved: false };
  };
  const onPinMove = (e) => {
    const d = pinDrag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x0) < 4) return;
    d.moved = true;
    let at = d.at0 + (e.clientX - d.x0) / pps;
    const ph = faceRef.current?.currentTime ?? t;
    if (Math.abs(at - ph) * pps < 8) at = ph;
    const [lo, hi] = pinBounds(d.id);
    at = clamp(Math.round(at * 10) / 10, lo, hi);
    setPins((m) => ({ ...m, [d.id]: at }));
  };
  const onPinUp = () => {
    const d = pinDrag.current;
    pinDrag.current = null;
    if (d && !d.moved && pins[d.id] != null) { faceRef.current?.pause(); setPlaying(false); seek(pins[d.id]); }
  };
  // The timeline follows the playhead while it plays.
  useEffect(() => {
    const el = tlRef.current;
    if (!el || !playing) return;
    const x = t * pps;
    if (x < el.scrollLeft + 40 || x > el.scrollLeft + el.clientWidth - 80) el.scrollLeft = Math.max(0, x - 80);
  }, [t, playing, pps]);

  // How long each section runs in the recording (for the script's "recorded").
  const recorded = useMemo(() => (marks && duration ? Object.fromEntries(segKeys.map((k, i) => {
    const from = i === 0 ? 0 : marks[k] ?? 0;
    const to = i < segKeys.length - 1 ? marks[segKeys[i + 1]] ?? duration : duration;
    return [k, Math.max(0, Math.min(duration, to) - from)];
  }).filter(([k], i) => i === 0 || pins[k] != null)) : null), [marks, pins, duration, segKeys]);

  // ── 2 · Sections ──
  const setMark = (id, v) => setPins((m) => ({ ...m, [id]: Math.max(0, Math.min(duration, Math.round(v * 10) / 10)) }));
  const unpin = (id) => setPins((m) => { const n = { ...m }; delete n[id]; return n; });
  // The Live Editor's chapters (user, 2026-12-17: "click on chapters and adjust when they start … start
  // the background graphic earlier"): the sections and the timed graphics (◆), on the Live Editor's own
  // clock — the takes' time, which here starts where the first recorded take does (offset).
  const liveOffset = spans.find((x) => x.live)?.start || 0;
  const liveChapters = marks ? {
    offset: liveOffset,
    items: order.filter((o) => o.reveal || o.seg !== segKeys[0]).map((o) => {
      const si = segKeys.indexOf(o.seg);
      return o.reveal
        ? { id: o.id, reveal: true, label: revealName(o.reveal), at: marks[o.id], auto: !!revealAuto[o.id], color: UI_GOLD, len: revealLen(o.reveal) }
        : { id: o.id, label: segs[si]?.label || o.seg, at: pins[o.id] != null ? marks[o.id] : null, color: SEG_COLORS[si % SEG_COLORS.length],
          len: animSec(entries.find((e) => e.kind === "mov" && e.seg === o.seg && e.step === 0)?.anim) || 0 };
    }),
    first: { label: segs[0]?.label || "INTRO", color: SEG_COLORS[0] },
    // Move one: a section stays between its neighbours (½ s apart); a ◆ inside its section.
    move: (id, at) => {
      if (/^reveal/.test(id)) { setReveal(id, at); return; }
      const secs = order.filter((o) => !o.reveal && o.seg !== segKeys[0]);
      const i = secs.findIndex((o) => o.id === id);
      const prev = secs.slice(0, i).reverse().find((o) => pins[o.id] != null);
      const next = secs.slice(i + 1).find((o) => pins[o.id] != null);
      const lo = prev ? pins[prev.id] + 0.5 : 0.5;
      const hi = next ? pins[next.id] - 0.5 : duration - 0.5;
      setMark(id, clamp(at, lo, Math.max(lo, hi)));
    },
    unpin: (id) => unpin(id),
  } : null;
  // M: the next section starts now (the first mark after the playhead).
  const markNow = () => {
    if (!duration || est) return;
    const now = faceRef.current?.currentTime ?? t;
    // The next section not yet started by now (unpinned, or pinned later).
    // (Not the verdict's reveals — they're timed in the Graphics lane.)
    const next = order.find((o) => !o.reveal && (pins[o.id] ?? Infinity) > now + 0.05);
    if (next) setMark(next.id, now);
  };

  // ── Playback ──
  const toggle = () => {
    if (washing) { toggleWash(); return; }
    if (preview) { stopPreview(); return; }
    const v = faceRef.current;
    if (!v || !canPlay) return;
    if (v.paused) { v.play().then(() => setPlaying(true)).catch(() => {}); } else { v.pause(); setPlaying(false); }
  };
  // The video's own Play (under the preview): leaves a play's editor / wash / preview first.
  const mainPlay = () => {
    if (!fxEdit && !washing && !preview) { toggle(); return; }
    setFxEdit(null);
    setWashing(null);
    setPreview(null);
    const v = faceRef.current;
    if (v && canPlay) v.play().then(() => setPlaying(true)).catch(() => {});
  };
  const seek = (s) => {
    const v = faceRef.current;
    if (v) v.currentTime = Math.max(0, Math.min(duration, s));
    setT(Math.max(0, Math.min(duration, s)));
  };
  useEffect(() => {
    const onKey = (e) => {
      if (["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
      if (tab === "script") return;
      if (tab === "record") return; // the Record page has its own keys
      if (washing && (e.key === "q" || e.key === "Q") && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); if (!e.repeat) keyHere(); return; }
      if (washing && washItem && (e.key === "x" || e.key === "X") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const fv = filmRef.current;
        if (e.repeat || !fv) return;
        if (cutFrom == null) { fv.pause(); setWashPlaying(false); setCutFrom(Math.round(ft(fv) * 100) / 100); } else addCut(cutFrom, ft(fv));
        return;
      }
      if (washing && cutFrom != null && e.key === "Escape") { setCutFrom(null); return; }
      if ((tab === "plays" || tab === "facecam") && !washing && marks && (e.key === "[" || e.key === "]") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // last / next section start
        e.preventDefault();
        const ts = [0, ...segKeys.slice(1).filter((k) => P[k] != null).map((k) => marks[k])].sort((a, b) => a - b);
        const now = faceRef.current?.currentTime ?? t;
        const to = e.key === "]" ? ts.find((x) => x > now + 0.05) : [...ts].reverse().find((x) => x < now - 0.5);
        if (to != null) seek(to);
        return;
      }
      if (tab === "plays" && !washing && selPlay && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); remove(selPlay.seg, selPlay.index); setSelPlay(null); return; }
      if (tab === "facecam" && !washing && clips.length) {
        const k = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && k === "k") { e.preventDefault(); cutAtPlayhead(); return; }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (k === "c") { e.preventDefault(); setTool("razor"); return; }
        if (k === "v") { e.preventDefault(); setTool("select"); setRazorAt(null); return; }
        if (e.key === "Escape" && tool === "razor") { setTool("select"); setRazorAt(null); return; }
        if (k === "q") { e.preventDefault(); rippleTrim("start"); return; }
        if (k === "w") { e.preventDefault(); rippleTrim("end"); return; }
        if ((e.key === "Delete" || e.key === "Backspace") && selClip) { e.preventDefault(); removeClip(selClip); return; }
        if (e.key === "ArrowLeft") { e.preventDefault(); stepFrames(e.shiftKey ? -5 : -1); return; }
        if (e.key === "ArrowRight") { e.preventDefault(); stepFrames(e.shiftKey ? 5 : 1); return; }
      }
      if (!washing && (e.key === "m" || e.key === "M")) { e.preventDefault(); markNow(); }
      if (fxEdit) {
        if (e.key === " ") { e.preventDefault(); fxToggle(); }
        if (e.key === "Escape") { if (fxTool) setFxTool(null); else setFxEdit(null); }
        return;
      }
      if (e.key === " ") { e.preventDefault(); toggle(); }
      if (washing && e.key === "Escape") setWashing(null);
      if (preview && e.key === "Escape") stopPreview();
    };
    window.addEventListener("keydown", onKey);
    const pw = popWinRef.current;
    pw?.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); pw?.removeEventListener("keydown", onKey); };
  });

  // ── 4 · Wash, on the graphic ──
  const washPlay = washing ? byId[washing.id] : null;
  // Opened from a play in this video: the wash runs over that use of it — its reach included —
  // and can cut (user, 2026-12-17: "reach back so i can … find the other angle but there is no
  // way to cut out the space in between … should be a wash feature"). Cuts are this video's,
  // like the reach; the zoom / pan still saves to the play.
  const washItem = washing?.back ? (assignFx[washing.back.seg] || [])[washing.back.index] || null : null;
  const washR = washItem ? { in: Number(washItem.in) || 0, out: Number(washItem.out) || 0 } : washPlay ? { in: washPlay.in, out: washPlay.out } : null;
  const washCuts = washItem ? cutsOf(washItem) : [];
  // Each angle (the stretch between cuts) is framed on its own (user, 2026-12-17: "the area after the
  // cut needs to be default zoom and pan that i can then edit"): a new angle starts full frame.
  const angleOf = (tm) => washCuts.filter((k) => tm >= k.to - 0.0005).length;
  const kf = (tm, v) => ({ t: Math.round(tm * 100) / 100, x: v.x, y: v.y, z: v.z || 1 });
  // One framing → keyframes: this angle framed v (held start to end), every other angle full.
  const framedAngle = (tm, v) => {
    const starts = [washR.in, ...washCuts.map((k) => k.to)];
    const ends = [...washCuts.map((k) => k.at), washR.out];
    const me = angleOf(tm);
    return starts.flatMap((a, i) => [kf(a, i === me ? v : FULL), kf(ends[i], i === me ? v : FULL)]);
  };
  const [cutFrom, setCutFrom] = useState(null);
  const addCut = (a, b) => {
    if (!washing?.back) return;
    const at = Math.round(Math.min(a, b) * 100) / 100;
    const to = Math.round(Math.max(a, b) * 100) / 100;
    if (to - at < 0.1) { flashKey("MOVE TO THE OTHER ANGLE FIRST — THE CUT IS EMPTY"); return; }
    const kept = (washR.out - washR.in) - washCuts.reduce((x, k) => x + (k.to - k.at), 0) - (to - at);
    if (kept < 0.3) { flashKey("THAT WOULD CUT THE WHOLE PLAY"); return; }
    editItem(washing.back.seg, washing.back.index, (it) => ({ ...it, fx: [...withFx(it).fx, { id: fxId(), kind: "cut", at, to }] }));
    flashKey(`✂ CUT · ${(to - at).toFixed(1)} S OUT · NEW ANGLE FULL FRAME`);
    // The first angle keeps its framing up to the cut; the new one starts full frame (its old
    // keyframes — from when it was one shot — go); later angles keep theirs.
    if (washPlay.keys.length) saveWash(washPlay, keysAfterCut({ keys: washPlay.keys, keyed: washPlay.keyed, start: washR.in, cuts: washCuts, at, to, washAt }), true);
    setCutFrom(null);
    const fv = filmRef.current;
    if (fv) fseek(fv, to);
  };
  // + 5 s of film either side (user, 2026-12-17) — this video's reach, like the play editor's Start / End.
  const REACH_MAX = 60;
  const washMore = (side, secs = 5) => {
    if (!washing?.back || !washPlay || !washR) return;
    const r2 = (x) => Math.round(x * 100) / 100;
    const fv = filmRef.current;
    if (side === "in") {
      const v = r2(Math.max(0, washPlay.in - REACH_MAX, washR.in - secs));
      if (v >= washR.in - 0.01) { flashKey(v <= 0 ? "THAT'S THE START OF THE GAME FILE" : `THAT'S AS FAR AS IT REACHES (${REACH_MAX} S)`); return; }
      editItem(washing.back.seg, washing.back.index, (it) => ({ ...it, in: v }));
      flashKey(`+${(washR.in - v).toFixed(1)} S BEFORE`);
      if (fv) { fv.pause(); setWashPlaying(false); fseek(fv, v); }
    } else {
      const fileEnd = fv?.duration && fv.dataset.src === urls[washPlay.path] ? (Number(fv.dataset.off) || 0) + fv.duration - 0.05 : Infinity;
      const v = r2(Math.min(washPlay.out + REACH_MAX, fileEnd, washR.out + secs));
      if (v <= washR.out + 0.01) { flashKey(v >= fileEnd - 0.01 ? "THAT'S THE END OF THE GAME FILE" : `THAT'S AS FAR AS IT REACHES (${REACH_MAX} S)`); return; }
      editItem(washing.back.seg, washing.back.index, (it) => ({ ...it, out: v }));
      flashKey(`+${(v - washR.out).toFixed(1)} S AFTER`);
      if (fv) { fv.pause(); setWashPlaying(false); fseek(fv, washR.out); }
    }
  };
  const dropCut = (id) => { if (washing?.back) editItem(washing.back.seg, washing.back.index, (it) => ({ ...it, fx: withFx(it).fx.filter((f) => f.id !== id) })); };
  // back: the play editor it was opened from (Done goes back to it). The play
  // editor closes while washing — its pointer handling took the pan (user, 2026-12-08).
  const startWash = (id, seg, back = null) => {
    const p = byId[id];
    if (!p) return;
    if (!urls[p.path]) { setMsg(access === "granted" ? `Can't find ${p.file} in the film folder.` : "Allow the film folder first."); return; }
    faceRef.current?.pause();
    setPlaying(false);
    setSpotFor(null);
    draftRef.current = null;
    setPreview(null);
    setFxEdit(null);
    setFxTool(null);
    fxDrag.current = null;
    fxDraft.current = null;
    setWashing({ id, seg: seg || addTo, back });
    setWashPlaying(false);
    setCutFrom(null);
    const it = back ? (assignFx[back.seg] || [])[back.index] : null;
    const at0 = it ? Number(it.in) || 0 : p.in;
    setWashT(at0);
    const fv = filmRef.current;
    if (fv) { setSrc(fv, urls[p.path], offs[p.path]); fv.pause(); fseek(fv, at0); }
  };
  const previewPlay = preview ? byId[preview.id] : null;
  const startPreview = (id, seg, range = null) => {
    const p = byId[id];
    if (!p) return;
    if (!urls[p.path]) { setMsg(access === "granted" ? `Can't find ${p.file} in the film folder.` : "Allow the film folder first."); return; }
    faceRef.current?.pause();
    setPlaying(false);
    setWashing(null);
    setFxEdit(null);
    setSpotFor(null);
    const r = range || { in: p.in, out: p.out };
    setPreview({ id, seg: seg || addTo, in: r.in, out: r.out });
    const fv = filmRef.current;
    if (fv) { setSrc(fv, urls[p.path], offs[p.path]); fseek(fv, r.in); fv.play().catch(() => {}); }
  };
  const stopPreview = () => { filmRef.current?.pause(); setPreview(null); };
  const toggleWash = () => {
    const fv = filmRef.current;
    if (!fv || !washPlay) return;
    if (fv.paused) { if (ft(fv) >= washR.out - 0.05) fseek(fv, washR.in); fv.play().then(() => setWashPlaying(true)).catch(() => {}); } else { fv.pause(); setWashPlaying(false); }
  };
  const washSeek = (s) => { const fv = filmRef.current; if (fv && washPlay) fseek(fv, clamp(s, washR.in, washR.out - 0.04)); };
  // Saved straight to the play (the Film Manager's wash): the local copy first, so the preview follows at once.
  const saveWash = async (p, keys, keyed = p.keyed) => {
    // Only a zoomed framing is a wash (user, 2026-11-29).
    const wash = cleanWash(keys.length ? { keys, ...(keyed ? { keyed: true } : {}) } : null);
    const k = p.owner || key;
    setRaw((rs) => (rs || []).map((r) => (r.id === p.id ? { ...r, players: { ...r.players, [k]: { ...(r.players?.[k] || {}), wash } } } : r)));
    try { await editTag(p.raw, k, { wash }); } catch (e) { setMsg(`Couldn't save the wash: ${e.message}`); }
  };
  const viewNow = () => {
    const fv = filmRef.current;
    return draftRef.current || (washPlay?.keys.length ? washAt(washPlay.keys, ft(fv)) : FULL);
  };
  // Premiere's way (user, 2026-12-08: "clicking q sets the key frame the same
  // way it works in premier pro" — the Film Manager's wash, its C). Before Q:
  // a zoom / pan is ONE framing for the whole play. Q: keyframing on, a
  // keyframe at the playhead from what's on screen. From then on a zoom / pan
  // makes a keyframe at the playhead (or changes the one it's on) — and the
  // view moves smoothly from one keyframe to the next.
  const keyFlash = useRef(null); // { text, until } — shown on the film window
  const flashKey = (text) => { keyFlash.current = { text, until: performance.now() + 1300 }; };
  const commitKey = () => {
    const v = draftRef.current;
    const fv = filmRef.current;
    if (!v || !fv || !washPlay) return;
    const tm = Math.round(ft(fv) * 100) / 100;
    draftRef.current = null;
    if (!washPlay.keyed && washCuts.length) { saveWash(washPlay, framedAngle(tm, v), true); flashKey(`THIS ANGLE · ${v.z.toFixed(2)}×`); return; }
    if (!washPlay.keyed) { saveWash(washPlay, [{ t: tm, x: v.x, y: v.y, z: v.z }], false); return; }
    // (A keyframe near the playhead is changed — never one across a cut.)
    const near = (k) => Math.abs(k.t - tm) <= 0.1 && angleOf(k.t) === angleOf(tm);
    const had = washPlay.keys.some(near);
    const keys = [...washPlay.keys.filter((k) => !near(k)), { t: tm, x: v.x, y: v.y, z: v.z }].sort((a, b) => a.t - b.t);
    saveWash(washPlay, keys, true);
    flashKey(`${had ? "KEYFRAME CHANGED" : "KEYFRAME"} · ${clock(Math.max(0, tm - washPlay.in))} · ${v.z.toFixed(2)}×`);
  };
  // Q: a keyframe at the playhead (keyframing on).
  const keyHere = () => {
    const fv = filmRef.current;
    if (!fv || !washPlay) return;
    clearTimeout(wheelTimer.current);
    const tm = Math.round(ft(fv) * 100) / 100;
    const v = draftRef.current || (washPlay.keys.length ? washAt(washPlay.keys, tm) : FULL);
    if ((v.z || 1) <= 1.001 && !washPlay.keyed) { flashKey("SCROLL TO ZOOM IN FIRST — A WASH STARTS WITH A ZOOM"); return; }
    draftRef.current = null;
    const near = (k) => Math.abs(k.t - tm) <= 0.1 && angleOf(k.t) === angleOf(tm);
    const had = washPlay.keyed && washPlay.keys.some(near);
    const from = washPlay.keyed ? washPlay.keys : washCuts.length ? framedAngle(tm, v) : [];
    const keys = [...from.filter((k) => !near(k)), { t: tm, x: v.x, y: v.y, z: v.z || 1 }].sort((a, b) => a.t - b.t);
    saveWash(washPlay, keys, true);
    flashKey(`${had ? "KEYFRAME CHANGED" : "KEYFRAME"} · ${clock(Math.max(0, tm - washPlay.in))} · ${(v.z || 1).toFixed(2)}×`);
  };
  const canvasPt = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const washBox = () => boxes({ seg: washing?.seg || "intro", step: 0 }).VID;
  const inBox = (pt, b) => pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h;
  const fxPt = (e) => { const b = fxBox(); const pt = canvasPt(e); return b && inBox(pt, b) ? { x: (pt.x - b.x) / b.w, y: (pt.y - b.y) / b.h } : null; };
  // The circles showing now in the play editor, under the pointer.
  const fxHit = (e) => {
    if (!fxEdit || !fxItem) return null;
    const b = fxBox();
    const pt = canvasPt(e);
    const ms = marksAt(fxItem, fxClock.current.t).filter((m) => m.fx.kind === "circle");
    for (const m of ms) {
      const tb = m.fx.style === "playerid" ? pidBoxes.current[m.fx.id] : null;
      if (tb && pt.x >= tb.x && pt.x <= tb.x + tb.w && pt.y >= tb.y && pt.y <= tb.y + tb.h) return { f: m.fx, part: "tag", pt };
    }
    let best = null;
    ms.forEach((m) => {
      const cx = b.x + m.fx.x * b.w;
      const cy = b.y + m.fx.y * b.h;
      const d = Math.hypot(pt.x - cx, pt.y - cy);
      if (d <= Math.max(30, (m.fx.r || 0.12) * b.h) + 30 && (!best || d < best.d)) best = { f: m.fx, part: "circle", pt, d };
    });
    return best;
  };
  const fxDrag = useRef(null);
  const onDown = (e) => {
    if (washing) {
      const pt = canvasPt(e);
      if (!inBox(pt, washBox())) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      dragRef.current = { ...pt, view: viewNow() };
      return;
    }
    if (fxEdit && !fxTool) {
      const h = fxHit(e);
      if (!h) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      fxClock.current.playing = false;
      setFxPlaying(false);
      fxDrag.current = { id: h.f.id, part: h.part, x0: h.pt.x, y0: h.pt.y, fx: h.f.x, fy: h.f.y, dx: h.f.tagDx || 0, dy: h.f.tagDy || 0 };
      return;
    }
    if (fxEdit && fxTool) {
      const q = fxPt(e);
      if (!q) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      fxClock.current.playing = false;
      setFxPlaying(false);
      fxDraft.current = fxTool === "circle" ? { kind: "circle", x: q.x, y: q.y, r: 0 } : { kind: "draw", pts: [[q.x, q.y]], color: FX_DEFAULTS.draw.color };
      return;
    }
  };
  const onMove = (e) => {
    const g = fxDrag.current;
    if (g) {
      const b = fxBox();
      const pt = canvasPt(e);
      if (g.part === "tag") editFx(g.id, { tagDx: Math.round(g.dx + pt.x - g.x0), tagDy: Math.round(g.dy + pt.y - g.y0) });
      else editFx(g.id, { x: Math.round(clamp(g.fx + (pt.x - g.x0) / b.w, 0, 1) * 1000) / 1000, y: Math.round(clamp(g.fy + (pt.y - g.y0) / b.h, 0, 1) * 1000) / 1000 });
      return;
    }
    if (fxDraft.current) {
      const q = fxPt(e);
      if (!q) return;
      const d = fxDraft.current;
      const b = fxBox();
      if (d.kind === "circle") d.r = Math.hypot((q.x - d.x) * b.w, (q.y - d.y) * b.h) / b.h;
      else { const l = d.pts[d.pts.length - 1]; if (Math.hypot((q.x - l[0]) * b.w, (q.y - l[1]) * b.h) > 6) d.pts.push([Math.round(q.x * 1000) / 1000, Math.round(q.y * 1000) / 1000]); }
      return;
    }
    const d = dragRef.current;
    if (!d || !washing) return;
    const pt = canvasPt(e);
    const b = washBox();
    const z = d.view.z || 1;
    // At normal zoom there's nothing to pan (a wash starts with a scroll).
    if (z <= 1.001) return;
    draftRef.current = { x: clamp(d.view.x - (pt.x - d.x) / b.w / z, 0.5 / z, 1 - 0.5 / z), y: clamp(d.view.y - (pt.y - d.y) / b.h / z, 0.5 / z, 1 - 0.5 / z), z };
  };
  const onUp = () => {
    if (fxDrag.current) { fxDrag.current = null; return; }
    const d = fxDraft.current;
    if (d) {
      fxDraft.current = null;
      if (d.kind === "circle") addFx("circle", { x: Math.round(d.x * 1000) / 1000, y: Math.round(d.y * 1000) / 1000, r: Math.round(Math.max(0.04, d.r || FX_DEFAULTS.circle.r) * 1000) / 1000 });
      else if (d.pts.length > 1) addFx("draw", { pts: d.pts, color: d.color });
      setFxTool(null);
      return;
    }
    if (!dragRef.current) return;
    dragRef.current = null;
    commitKey();
  };
  // The wheel zooms (a keyframe once it settles). Not passive — the page mustn't scroll.
  const liveWash = useRef({});
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return undefined;
    const onWheel = (e) => {
      const L = liveWash.current;
      // The play editor: scrolling over a circle sizes it.
      const h = L.fxHit?.(e);
      if (h && h.part === "circle") {
        e.preventDefault();
        L.editFx(h.f.id, { r: Math.round(clamp((h.f.r || 0.12) * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 0.02, 0.6) * 1000) / 1000 });
        return;
      }
      if (!L.washing || !inBox(L.canvasPt(e), L.washBox())) return;
      e.preventDefault();
      const v = L.viewNow();
      const z = clamp((v.z || 1) * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 1, 5);
      draftRef.current = { x: clamp(v.x, 0.5 / z, 1 - 0.5 / z), y: clamp(v.y, 0.5 / z, 1 - 0.5 / z), z };
      clearTimeout(wheelTimer.current);
      wheelTimer.current = setTimeout(() => liveWash.current.commitKey(), 350);
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => { c.removeEventListener("wheel", onWheel); clearTimeout(wheelTimer.current); };
  }, [popOpen, popWin, tab]);

  // ── Graphics on plays ──
  const assetBase = useMemo(() => ({
    playerId: bd.playerId, first: bd.first, last: bd.last, pos: bd.pos, school: bd.school, cls: bd.cls,
    height: bd.facts?.height || "", weight: String(bd.facts?.weight || "").replace(/\s*lbs?\.?$/i, ""),
    headshot: bd.headshot || "", schoolLogo: bd.logo || "", stats: [], rank: null, recruit: null,
  }), [bd]);
  // A several-player video: the play's owner (else its section's) is "him" on its graphics.
  const assetFor = (item) => {
    if (!owners || !item) return assetBase;
    const o = ownerByKey[byId[item.play]?.owner] || owners[item.seg];
    if (!o) return assetBase;
    return {
      ...assetBase, playerId: o.playerId || "", first: o.first || "", last: o.last || "", pos: o.pos || "", school: o.school || "", cls: o.cls || "",
      height: o.height || "", weight: String(o.weight || "").replace(/\s*lbs?\.?$/i, ""), headshot: o.headshot || "", schoolLogo: o.logo || "",
    };
  };
  // Player ID circles (Video Assets' Player Identification) on a play: the
  // named player (who), else the video's player; the We-Draft look.
  const pidBase = (who, item) => (who ? {
    ...assetBase, playerId: who.id || "", first: who.first || "", last: who.last || "", pos: who.pos || "", school: who.school || "", cls: "", height: "", weight: "",
    headshot: "", schoolLogo: (bd.brands?.[who.school]?.LogoDark || bd.brands?.[who.school]?.Logo1 || ""), stats: [], rank: null, recruit: null,
  } : assetFor(item));
  // sc: the scale it is drawn at (2 = a 4K export; out is sized to match).
  const drawPids = async (out, list, box, item = null, sc = 1) => {
    if (!av) return false;
    const tmp = hiCanvas(sc);
    const one = hiCanvas(sc);
    for (const m of list) {
      const f = m.fx;
      const teamish = f.look === "team" || f.look === "next";
      const look = av.lookOf(teamish ? "team" : "wd", teamish ? teamLook(f) : null, "");
      const secs = Math.max(0.5, m.p > 0 ? m.age / m.p : Number(f.dur) || 2);
      // eslint-disable-next-line no-await-in-loop
      await av.drawPlayerId(one, { ...pidBase(f.who, item), look, seconds: secs, place: { cx: box.x + f.x * box.w, cy: box.y + f.y * box.h, size: Math.max(20, (f.r || 0.12) * box.h), tag: "auto", dx: f.tagDx || 0, dy: f.tagDy || 0 }, fadeOut: true }, Math.min(0.999, m.p));
      if (one.tagBox) pidBoxes.current[f.id] = one.tagBox;
      tmp.getContext("2d").drawImage(one, 0, 0, W, H);
    }
    const o = out.getContext("2d");
    o.clearRect(0, 0, W, H);
    o.drawImage(tmp, 0, 0, W, H);
    return true;
  };
  const isPid = (m) => m.fx.kind === "circle" && m.fx.style === "playerid";
  // The team look: the circled player's school, else his team in the film
  // (a portal video: the school he left). Next team (user, 2026-11-28 — look
  // "next", on him): a portal video, his current school until he commits,
  // then the new one's; a draft video, his school — and in the Draft
  // Reaction (its plays come from the draft video), the NFL team's.
  const schoolLook = (school) => {
    const b = bd.brands?.[school] || {};
    return { Color1: b.Color1, Color2: b.Color2, logo: b.LogoDark || b.Logo1 || "" };
  };
  const teamLook = (f) => {
    if (f.look === "next" && !f.who) {
      const nfl = bd.mode === "reaction" && bd.nflTeam ? branding?.[bd.nflTeam] : null;
      if (nfl) return { Color1: nfl.Color1, Color2: nfl.Color2, logo: nfl.LogoDark || nfl.Logo1 || "" };
      if (bd.mode === "portal") return schoolLook(bd.toSchool || bd.fromSchool || bd.school);
      return schoolLook(bd.school);
    }
    return schoolLook(f.who?.school || (bd.mode === "portal" ? bd.fromSchool || bd.school : bd.school));
  };
  const nextLabel = bd.mode === "portal" ? (bd.toSchool ? `Next team (${bd.toSchool})` : "Next team (his new school once he commits)")
    : bd.mode === "reaction" ? `Next team (${bd.nflTeam || "his NFL team"})` : "Next team (his NFL team in the Draft Reaction)";
  const pidBoxes = useRef({}); // fx id → where its name tag landed (to drag it)

  const drawAsset = async (canvas, hit) => {
    if (!hit || !av) return false;
    const ov = hit.item.overlay || {};
    const { VID } = boxes({ seg: hit.item.seg });
    const spot = ov.spot || { x: VID.x + VID.w / 2, y: VID.y + VID.h / 2 };
    const look = av.lookOf("wd", null, "");
    const base = { ...assetFor(hit.item), look, seconds: hit.seconds };
    if (hit.kind === "scoutcard") await drawScoutCard(canvas, { ...base, card: { ...DEFAULT_CARD, cx: spot.x, cy: spot.y } }, hit.p);
    else if (hit.kind === "playerid") await av.drawPlayerId(canvas, { ...base, place: { cx: spot.x, cy: spot.y, size: 100, tag: "auto", dx: 0, dy: 0 }, fadeOut: true }, hit.p);
    else if (hit.kind === "result") await drawPlayResult(canvas, { ...base, result: { ...DEFAULT_RESULT, preset: ov.preset || "TOUCHDOWN", x: VID.x + VID.w / 2, y: VID.y + VID.h - 130, s: 0.8 } }, hit.p);
    else return false;
    return true;
  };

  // The breakdown frame: stills cached per view, clips drawn as they go.
  const cache = useRef({});
  useEffect(() => { cache.current = {}; }, [bd]);
  // The progress bar on: the frame leaves the bottom clear (no tracker / logo) — view.scrub.
  const barRef = useRef(barOn);
  barRef.current = barOn;
  // The side panel's ads (user, 2026-12-07): drawn live over the frame like the bar (side() →
  // a synchronous drawer at seconds into their rotation), so they turn over on the video's own time.
  const [sideFn, setSideFn] = useState(null);
  useEffect(() => {
    let on = true;
    if (side) side().then((f) => { if (on) setSideFn(() => f); }).catch(() => {});
    else setSideFn(null);
    return () => { on = false; };
  }, [bd]); // eslint-disable-line react-hooks/exhaustive-deps
  const sideRef = useRef(null);
  sideRef.current = sideFn;
  const overlayCanvas = async (view0, into, sc = 1) => {
    let view = barRef.current ? { ...view0, scrub: true } : view0;
    if (sideRef.current) view = { ...view, noSide: true };
    const k = view.anim ? null : `${view.seg}|${view.step}|${view.scrub ? 1 : 0}|${view.noSide ? 1 : 0}|${sc}`;
    if (k && cache.current[k]) return cache.current[k];
    const c = hiCanvas(sc, into);
    await draw(c, view);
    if (k) {
      const copy = document.createElement("canvas");
      copy.width = c.width;
      copy.height = c.height;
      copy.getContext("2d").drawImage(c, 0, 0);
      cache.current[k] = copy;
      return copy;
    }
    return c;
  };
  const viewAt = (s) => {
    const v = marks && duration ? overlayViewAt({ segKeys, marks, duration, entries, animSec }, s) : { seg: segKeys[0], step: 0 };
    // A clip (the zoom out draws the side in the frame) — the side ads at this moment, on these sections.
    return v.anim ? { ...v, sideAt: s, sideStarts: marks || undefined } : v;
  };

  // A play's frame in a window — washed when it has a wash (or the framing being set).
  const drawFilm = (ctx, fv, b, keys, srcT, draft) => {
    // fv: the film element, or the last good frame of it (a canvas).
    const vw = fv.videoWidth || fv.width;
    const vh = fv.videoHeight || fv.height;
    if (!vw) return;
    const view = draft || (keys?.length ? washAt(keys, srcT) : null);
    if (!view) { drawCover(ctx, fv, b); return; }
    const r = cropOf(view, vw, vh);
    ctx.drawImage(fv, r.sx, r.sy, r.sw, r.sh, b.x, b.y, b.w, b.h);
  };

  // ── The preview loop ──
  const live = useRef({});
  // ── The progress bar (user, 2026-12-01: utils/video/progressBar.js) ──
  // Its chapters: the pinned sections (Intro from 0), named as the tracker names them.
  const barChapters = useMemo(() => (marks && duration ? segs.filter((s, i) => i === 0 || (pins[s.key] != null && !s.sub)).map((s, i) => ({ t: i === 0 ? 0 : marks[s.key] ?? 0, id: s.key, label: s.label })) : []), [segs, pins, marks, duration]);
  // Each section's icon by default (the same as the package's own frames — barLook.defaults).
  const defIcon = (k) => barLook?.defaults?.[k] || "";
  const barIconMap = Object.fromEntries(segs.map((s) => [s.key, barIcons[s.key] ?? defIcon(s.key)]).filter(([, v]) => v));
  const barImgs = useIconImages(barIconMap);
  const featured = barChapters.some((c) => c.id === featuredPick) ? featuredPick : defaultFeatured(barChapters, barLook?.featured || ["verdict", "pickgrade"]);
  // Only on the frames with the film window in its place (not the title / the cold open / a zoom).
  const barShows = (view) => {
    if (!view || view.seg === "title") return false;
    const b = boxes(view).VID;
    return Math.abs(b.x - 36) < 2 && Math.abs(b.w - 1440) < 2;
  };
  const drawBar = (ctx, view, s) => {
    if (!barShows(view) || !barLook) return;
    drawProgressBar(ctx, { accent: barLook.accent, dark: barLook.dark, t: s, total: duration, chapters: barChapters, icons: barIconMap, featured, images: barImgs });
  };
  useEffect(() => { cache.current = {}; }, [barOn, sideFn]);
  // The side, live — wherever the bar would show (the film window in its place).
  const drawSideLive = (ctx, view, s) => {
    if (!sideFn || !barShows(view)) return;
    sideFn(ctx, s, marks || {});
  };
  live.current = { drawPids, fxItem, fxPlay, fxEdit, tab, segs, spans, face, marks, layout, urls, offs, playing, spotFor, av, duration, viewAt, overlayCanvas, drawAsset, boxes, washing, washPlay, washR, washCuts, preview, previewPlay, drawFilm, barOn: barOn && !!barLook, drawBar, drawSideLive };
  useEffect(() => {
    let raf = 0;
    let stop = false;
    let ovBusy = false;
    let ovImg = null;
    let ovKey = "";
    let asBusy = false;
    let asImg = null;
    const pipC = Object.assign(document.createElement("canvas"), { width: W, height: H }); // the Face cam tab's small graphic, with the bar
    const asCanvas = document.createElement("canvas");
    asCanvas.width = W;
    asCanvas.height = H;
    let lastUi = 0;
    // Player ID circles: drawn async into pidC, shown when ready.
    const pidC = document.createElement("canvas");
    pidC.width = W;
    pidC.height = H;
    let pidBusy = false;
    let pidOn = false;
    const pidLayer = (ctx, ms, box, L, item = null) => {
      const list = ms.filter(isPid);
      if (!list.length) { pidOn = false; return; }
      if (!pidBusy) {
        pidBusy = true;
        L.drawPids(pidC, list, box, item).then((ok) => { pidOn = ok; }).catch(() => {}).finally(() => { pidBusy = false; });
      }
      if (pidOn) ctx.drawImage(pidC, 0, 0);
    };
    // The film's last good frame (user, 2026-11-28: it blacked out while
    // seeking — on a pause, a rewind, a jump). Shown until the next is ready.
    const buf = document.createElement("canvas");
    let bufOk = false;
    const grab = (fv) => {
      if (!fv) return null;
      if (fv.readyState >= 2 && !fv.seeking && fv.videoWidth) {
        if (buf.width !== fv.videoWidth || buf.height !== fv.videoHeight) { buf.width = fv.videoWidth; buf.height = fv.videoHeight; }
        buf.getContext("2d").drawImage(fv, 0, 0);
        bufOk = true;
      }
      return bufOk ? buf : null;
    };
    // Never a frame from inside a cut (the film runs a beat past it before the jump lands) — the last good one.
    const grabOut = (fv, cuts) => (fv && cuts?.length && inCut(cuts, ft(fv)) ? (bufOk ? buf : null) : grab(fv));
    let washLastT = 0;
    let lastTick = 0;
    let once = false; // a tick from the timer: no new frame asked for
    let rafW = window; // the window the frame was asked of
    const tick = () => {
      if (stop) return;
      lastTick = performance.now();
      const L = live.current;
      const c = canvasRef.current;
      // The cut to the next play: the spare's been holding it — it goes on screen.
      if (!L.fxEdit && !L.washing && !L.preview && !playEdge.current && L.marks && L.duration && L.tab !== "facecam") {
        const h0 = filmAt(L.layout, faceRef.current.currentTime);
        const sp = spareRef.current;
        const cur = filmRef.current;
        const k0 = h0 ? angleKey(h0) : "";
        if (h0 && sp && cur && sp.dataset.for === k0 && cur.dataset.for !== k0 && sp.readyState >= 2 && !sp.seeking) {
          filmRef.current = sp;
          spareRef.current = cur;
          cur.pause();
        }
      }
      const fv = filmRef.current;
      const deck = faceRef.current;
      deck.tick();
      const v = deck.video ? deck : null;
      const tv = trimRef.current;
      if (c) {
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        let view;
        let a = null;
        let tg = null; // the strength / weakness tag on the film
        // Face cam tab (user, 2026-11-28): the face BIG, the section's graphic small top right.
        const big = L.tab === "facecam" && !L.washing;
        if (L.fxItem && L.fxPlay && L.fxEdit) {
          // Editing a play: it, with its edits, looping in its section's film window.
          const it = L.fxItem;
          const pl = L.fxPlay;
          const C = fxClock.current;
          const nowMs = performance.now();
          const len = editLen(it);
          if (C.playing) {
            // Running forward, the film sets the time (no seeking to keep up — that stalled it);
            // a pause or a rewind runs on the clock.
            const dt = C.last ? (nowMs - C.last) / 1000 : 0;
            const ed = editOf(it);
            const seg = ed.segs.find((x) => C.t < x.start + x.len) || ed.segs[ed.segs.length - 1];
            const vt = fv ? ft(fv) : 0;
            if (seg && seg.kind === "fwd" && fv && !fv.paused && !fv.seeking && fv.readyState >= 2 && Math.abs(vt - (seg.from + (C.t - seg.start))) < 0.6) {
              C.t = Math.min(seg.start + seg.len, seg.start + Math.max(0, vt - seg.from));
              if (vt >= seg.to - 0.01) C.t = seg.start + seg.len; // into the next segment
            } else {
              // Wait for the film while it loads / seeks — unless the play runs past the end of the file.
              const past = fv && fv.duration && (Number(fv.dataset.off) || 0) + fv.duration - 0.1 <= (seg ? srcAt(it, C.t).src : 0);
              if (past || !(seg && seg.kind === "fwd" && fv && (fv.seeking || fv.readyState < 2))) C.t += dt;
            }
            if (C.t >= len - 0.001) C.t = 0;
          }
          if (fxEdge.current) C.t = fxEdge.current === "in" ? 0 : Math.max(0, len - 0.04);
          C.last = nowMs;
          const sNow = srcAt(it, C.t);
          view = { seg: L.fxEdit.seg, step: 0 };
          const bx = L.boxes(view);
          if (fv) {
            const url = L.urls[pl.path];
            if (url) setSrc(fv, url, L.offs[pl.path]);
            if (url && fv.readyState >= 1) {
              const run = C.playing && sNow.mode === "fwd";
              if (Math.abs(ft(fv) - sNow.src) > (run ? 0.3 : 0.04) && !fv.seeking) fseek(fv, sNow.src);
              if (run && fv.paused) fv.play().catch(() => {});
              if (!run && !fv.paused) fv.pause();
            }
            const fr = grabOut(fv, cutsOf(it));
            if (fr) L.drawFilm(ctx, fr, bx.VID, pl.keys, sNow.src, null);
            else drawFilmFiller(ctx, bx.VID);
          }
          const msFx = marksAt(it, C.t);
          drawMarks(ctx, bx.VID, msFx, { drawFm: drawMark, theme: markTheme, logo: markLogo.current });
          pidLayer(ctx, msFx, bx.VID, L, it);
          // Grab handles: drag a circle (or its name tag) to move it, scroll to size it.
          if (!C.playing) {
            msFx.filter((m) => m.fx.kind === "circle").forEach((m) => {
              const cx = bx.VID.x + m.fx.x * bx.VID.w;
              const cy = bx.VID.y + m.fx.y * bx.VID.h;
              const rr = Math.max(30, (m.fx.r || 0.12) * bx.VID.h) + 14;
              ctx.save();
              ctx.setLineDash([10, 8]);
              ctx.lineWidth = 2;
              ctx.strokeStyle = "rgba(255,255,255,0.8)";
              ctx.beginPath();
              ctx.arc(cx, cy, rr, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            });
          }
          // What's being drawn now.
          const d = fxDraft.current;
          if (d?.kind === "circle" && d.r > 0) drawMarks(ctx, bx.VID, [{ fx: { kind: "circle", x: d.x, y: d.y, r: d.r, dur: 99, style: "ring" }, age: 1, p: 0.5 }], { drawFm: drawMark });
          if (d?.kind === "draw" && d.pts.length > 1) drawMarks(ctx, bx.VID, [{ fx: { kind: "draw", pts: d.pts, dur: 99, color: d.color }, age: 99, p: 0.5 }]);
          if (v && v.readyState >= 2) drawCover(ctx, v.video, bx.FACE);
          if (it.tagText) tg = { text: it.tagText, seg: L.fxEdit.seg, in: 1, out: 1, box: bx.VID };
        } else if (big) {
          const now = deck.currentTime;
          view = L.marks && L.duration ? L.viewAt(now) : L.viewAt(0);
          if (fv && !fv.paused) fv.pause();
          const src = edgeRef.current && tv && tv.readyState >= 2 ? tv : v && v.readyState >= 2 ? v.video : null;
          if (src) drawCover(ctx, src, { x: 0, y: 0, w: W, h: H });
        } else if (L.washing && L.washPlay) {
          // Washing: this play, looping, in its section's film window.
          const p = L.washPlay;
          view = { seg: L.washing.seg, step: 0 };
          const bx = L.boxes(view);
          const R = L.washR || p;
          if (fv && fv.readyState >= 1 && !fv.seeking && (ft(fv) >= R.out - 0.03 || ft(fv) < R.in - 0.2)) fseek(fv, R.in);
          // Playing into a cut: on to the other angle.
          if (fv && !fv.paused && !fv.seeking) { const k = (L.washCuts || []).find((x) => ft(fv) >= x.at - 0.02 && ft(fv) < x.to); if (k) fseek(fv, k.to); }
          // (In a cut: the last good frame, framed as it was — not the zoom between the two angles.)
          // (Paused, a scrub into a cut shows it — to check what's cut.)
          const cutNow = fv && !fv.paused && (L.washCuts || []).length && inCut(L.washCuts, ft(fv));
          const fr = grabOut(fv, fv && !fv.paused ? L.washCuts : null);
          if (fr) L.drawFilm(ctx, fr, bx.VID, p.keys, cutNow ? washLastT : ft(fv), draftRef.current);
          if (fv && !cutNow) washLastT = ft(fv);
          if (v && v.readyState >= 2) drawCover(ctx, v.video, bx.FACE);
        } else if (L.preview && L.previewPlay && L.urls[L.previewPlay.path]) {
          // ▶ Preview: the play once through, in its section's film window (washed if it is).
          const p = { ...L.previewPlay, in: L.preview.in, out: L.preview.out };
          view = { seg: L.preview.seg, step: 0 };
          const bx = L.boxes(view);
          if (fv) {
            setSrc(fv, L.urls[p.path], L.offs[p.path]);
            if (fv.readyState >= 1 && !fv.seeking && ft(fv) < p.in - 0.3) fseek(fv, p.in);
            if (fv.readyState >= 2 && fv.paused && ft(fv) < p.out - 0.05) fv.play().catch(() => {});
            if (ft(fv) >= p.out - 0.03 && !fv.seeking) { fv.pause(); setPreview((x) => (x && x.id === p.id ? null : x)); }
          }
          const fr = grab(fv);
          if (fr) L.drawFilm(ctx, fr, bx.VID, p.keys, fv ? ft(fv) : p.in, null);
          if (v && v.readyState >= 2) drawCover(ctx, v.video, bx.FACE);
        } else if (playEdge.current && L.urls[playEdge.current.path]) {
          // A play's end being dragged on the plays timeline: that frame, in its section's film window.
          const pe = playEdge.current;
          view = { seg: pe.seg, step: 0 };
          const bx = L.boxes(view);
          if (fv) {
            setSrc(fv, L.urls[pe.path], L.offs[pe.path]);
            if (!fv.paused) fv.pause();
            if (fv.readyState >= 1 && !fv.seeking && Math.abs(ft(fv) - pe.at) > 0.02) fseek(fv, pe.at);
          }
          const fr = grab(fv);
          if (fr) L.drawFilm(ctx, fr, bx.VID, pe.keys, pe.at, null);
          if (v && v.readyState >= 2) drawCover(ctx, v.video, bx.FACE);
        } else if (L.marks && L.duration) {
          const now = deck.currentTime;
          // The film: the play at now, at its source time.
          const hit = filmAt(L.layout, now);
          if (fv) {
            const url = hit ? L.urls[hit.item.src.path] : "";
            if (url) setSrc(fv, url, L.offs[hit.item.src.path]);
            if (hit && url && fv.readyState >= 1) {
              // A pause holds the frame; a rewind steps back frame by frame; forward plays.
              const fwd = hit.mode === "fwd";
              const off = Math.abs(ft(fv) - hit.srcTime);
              if (off > (L.playing && fwd ? 0.35 : 0.04) && !fv.seeking) fseek(fv, hit.srcTime);
              if (L.playing && fwd && fv.paused) fv.play().catch(() => {});
              if (!fwd && !fv.paused) fv.pause();
              fv.dataset.for = angleKey(hit);
              // Running into a cut: straight on to the other angle (the spare usually has it already).
              if (fwd && !fv.seeking && inCut(cutsOf(hit.item), ft(fv))) fseek(fv, hit.srcTime);
            }
            if (!L.playing && !fv.paused) fv.pause();
            // The next play — or this play's next angle — parked in the spare on its first frame (from 4 s before).
            const sp = spareRef.current;
            let nh = null;
            if (hit) {
              const k = cutsOf(hit.item).find((c2) => c2.at >= hit.srcTime - 0.0005);
              const reach = k ? localOf(hit.item, k.at) : null;
              if (k && reach != null && hit.item.start + reach - now < 4) nh = filmAt(L.layout, hit.item.start + reach + 0.0005);
            }
            if (!nh) {
              const after = hit ? hit.item.end - 0.0005 : now;
              const nx = L.layout.filter((x) => x.start >= after && x.start - now < 4).sort((a2, b2) => a2.start - b2.start)[0];
              if (nx) nh = filmAt(L.layout, nx.start + 0.0005);
            }
            const nurl = nh ? L.urls[nh.item.src.path] : "";
            if (sp && nh && nurl) {
              setSrc(sp, nurl, L.offs[nh.item.src.path]);
              sp.dataset.for = angleKey(nh);
              if (!sp.paused) sp.pause();
              if (sp.readyState >= 1 && !sp.seeking && Math.abs(ft(sp) - nh.srcTime) > 0.04) fseek(sp, nh.srcTime);
            }
          }
          view = L.viewAt(now);
          const bx = L.boxes(view);
          if (fv && !hit && !fv.paused) fv.pause();
          const fr = fv && fv.dataset.src && (hit ? L.urls[hit.item.src.path] : bx.hold) ? grabOut(fv, hit ? cutsOf(hit.item) : null) : null;
          if (fr) L.drawFilm(ctx, fr, bx.VID, hit?.item.src.keys, hit ? hit.srcTime : ft(fv), null);
          else drawFilmFiller(ctx, bx.VID);
          if (hit) { const msMain = marksAt(hit.item, hit.local); drawMarks(ctx, bx.VID, msMain, { drawFm: drawMark, theme: markTheme, logo: markLogo.current }); pidLayer(ctx, msMain, bx.VID, L, hit.item); }
          if (v && v.readyState >= 2) drawCover(ctx, v.video, bx.FACE);
          a = assetAt(L.layout, now);
          const tagNow = tagAt(L.layout, now);
          if (tagNow) tg = { ...tagNow, box: L.boxes({ seg: tagNow.seg, step: 0 }).VID };
        } else view = L.viewAt(0); // no recording yet: the first section's graphic
        if (view) {
          // The breakdown frame (redrawn when it changes; one draw at a time).
          const k = JSON.stringify(view);
          if (k !== ovKey && !ovBusy) {
            ovBusy = true;
            L.overlayCanvas(view).then((img) => { ovImg = img; ovKey = k; }).catch(() => {}).finally(() => { ovBusy = false; });
          }
          if (big) {
            // The graphic, small: the frame with the face in its window.
            const P = { x: W - 520, y: 24, w: 496, h: 279 };
            const k2 = P.w / W;
            ctx.save();
            ctx.shadowColor = "rgba(0,0,0,0.5)";
            ctx.shadowBlur = 20;
            ctx.fillStyle = "#0b1426";
            ctx.fillRect(P.x, P.y, P.w, P.h);
            ctx.restore();
            // (The progress bar plays here too — user, 2026-12-01: it wasn't showing in the Face cam tab.)
            if (ovImg) {
              const pc = pipC.getContext("2d");
              pc.clearRect(0, 0, W, H);
              pc.drawImage(ovImg, 0, 0);
              if (L.barOn) L.drawBar(pc, view, deck.currentTime);
              L.drawSideLive(pc, view, deck.currentTime);
              ctx.drawImage(pipC, P.x, P.y, P.w, P.h);
            }
            const F = L.boxes(view).FACE;
            const fsrc = v && v.readyState >= 2 ? v.video : null;
            if (fsrc && !edgeRef.current) drawCover(ctx, fsrc, { x: P.x + F.x * k2, y: P.y + F.y * k2, w: F.w * k2, h: F.h * k2 });
            ctx.strokeStyle = "rgba(255,255,255,0.85)";
            ctx.lineWidth = 3;
            ctx.strokeRect(P.x, P.y, P.w, P.h);
            // The section, big enough to read at a glance.
            const segLbl = (L.segs.find((x) => x.key === view.seg)?.label || "").toUpperCase();
            ctx.font = "900 44px Arial";
            const tw = ctx.measureText(segLbl).width;
            ctx.fillStyle = "rgba(0,0,0,0.6)";
            ctx.fillRect(24, 24, tw + 40, 70);
            ctx.fillStyle = UI_GOLD;
            ctx.fillText(segLbl, 44, 76);
            if (edgeRef.current) {
              ctx.font = "800 32px Arial";
              ctx.fillStyle = "rgba(0,0,0,0.6)";
              ctx.fillRect(24, H - 90, 520, 60);
              ctx.fillStyle = "#fff";
              ctx.fillText(edgeRef.current.side === "in" ? "TRIMMING THE START" : "TRIMMING THE END", 44, H - 48);
            }
          } else if (ovImg) ctx.drawImage(ovImg, 0, 0);
          if (!big && L.barOn) L.drawBar(ctx, view, deck.currentTime);
          if (!big) L.drawSideLive(ctx, view, deck.currentTime);
          // A graphic on the play.
          if (a && !asBusy && !big) {
            asBusy = true;
            L.drawAsset(asCanvas, a).then((ok) => { asImg = ok ? asCanvas : null; }).catch(() => {}).finally(() => { asBusy = false; });
          }
          if (!a) asImg = null;
          if (asImg) ctx.drawImage(asImg, 0, 0);
        }
        if (tg && !big) drawPlayTag(ctx, tg.box, tg);
        const edgeSide = (L.fxEdit && fxEdge.current) || playEdge.current?.side;
        if (edgeSide && view) {
          const { VID } = L.boxes({ seg: L.fxEdit ? L.fxEdit.seg : playEdge.current.seg, step: 0 });
          ctx.save();
          ctx.fillStyle = "rgba(0,0,0,0.65)";
          ctx.fillRect(VID.x, VID.y + VID.h - 64, 440, 64);
          ctx.fillStyle = "#fff";
          ctx.font = "800 30px Arial";
          ctx.fillText(edgeSide === "in" ? "TRIMMING THE START" : "TRIMMING THE END", VID.x + 18, VID.y + VID.h - 22);
          ctx.restore();
        }
        if (L.washing && L.washPlay) {
          // The wash's hints on the film window.
          const { VID } = L.boxes({ seg: L.washing.seg, step: 0 });
          const z = (draftRef.current || (L.washPlay.keys.length && fv ? washAt(L.washPlay.keys, ft(fv)) : FULL)).z || 1;
          ctx.save();
          ctx.strokeStyle = UI_GOLD;
          ctx.lineWidth = 6;
          ctx.strokeRect(VID.x + 3, VID.y + 3, VID.w - 6, VID.h - 6);
          ctx.fillStyle = "rgba(0,0,0,0.6)";
          ctx.fillRect(VID.x, VID.y, 790, 50);
          ctx.fillStyle = UI_GOLD;
          ctx.font = "800 26px Arial";
          ctx.fillText(`WASHING · ${z.toFixed(2)}× · drag = pan · scroll = zoom · Q = keyframe`, VID.x + 14, VID.y + 34);
          const kf = keyFlash.current;
          if (kf && performance.now() < kf.until) {
            ctx.font = "900 34px Arial";
            const kw = ctx.measureText(kf.text).width;
            ctx.fillStyle = "rgba(0,0,0,0.72)";
            ctx.fillRect(VID.x + VID.w / 2 - kw / 2 - 22, VID.y + VID.h - 96, kw + 44, 62);
            ctx.fillStyle = UI_GOLD;
            ctx.fillText(kf.text, VID.x + VID.w / 2 - kw / 2, VID.y + VID.h - 52);
          }
          ctx.restore();
        } else if (L.spotFor) {
          // Placing a graphic: a hint.
          ctx.fillStyle = "rgba(246,162,29,0.9)";
          ctx.font = "800 40px Arial";
          const { VID } = L.boxes({ seg: L.spotFor.seg });
          ctx.fillText("CLICK THE PLAYER", VID.x + 30, VID.y + 60);
        }
        const tnow = performance.now();
        if (tnow - lastUi > 120) {
          lastUi = tnow;
          if (L.fxEdit) { setFxT(fxClock.current.t); } else if (L.washing) { if (fv) { setWashT(ft(fv)); if (fv.paused) setWashPlaying(false); } } else if (v || deck.virtual) { setT(deck.currentTime); if (deck.paused && L.playing) setPlaying(false); }
        }
      }
      if (!once) schedule();
    };
    const rafWin = () => (popWinRef.current && !popWinRef.current.closed ? popWinRef.current : window);
    function schedule() { rafW = rafWin(); raf = rafW.requestAnimationFrame(tick); }
    schedule();
    // (A covered window's frames stop — a slow timer keeps the preview going either way.)
    const iv = setInterval(() => {
      if (stop || performance.now() - lastTick <= 120) return;
      try { rafW.cancelAnimationFrame(raf); } catch { /* gone */ }
      once = true;
      tick();
      once = false;
      schedule();
    }, 100);
    return () => { stop = true; try { rafW.cancelAnimationFrame(raf); } catch { /* gone */ } clearInterval(iv); };
  }, [av]); // eslint-disable-line react-hooks/exhaustive-deps

  // A click on the preview: put the waiting graphic on the player.
  const onCanvasClick = (e) => {
    if (!spotFor || washing) return;
    const pt = canvasPt(e);
    editItem(spotFor.seg, spotFor.index, (it) => ({ ...it, overlay: { ...(it.overlay || {}), spot: { x: Math.round(pt.x), y: Math.round(pt.y) } } }));
    setSpotFor(null);
    setMsg("Spot set.");
  };

  // ── 3 · Plays in sections ──
  const editItem = (seg, index, fn) => setAssign((a) => ({ ...a, [seg]: (a[seg] || []).map((it, i) => (i === index ? fn(it) : it)) }));
  const move = (seg, index, d) => setAssign((a) => {
    const list = [...(a[seg] || [])];
    const j = index + d;
    if (j < 0 || j >= list.length) return a;
    [list[index], list[j]] = [list[j], list[index]];
    return { ...a, [seg]: list };
  });
  const remove = (seg, index) => setAssign((a) => ({ ...a, [seg]: (a[seg] || []).filter((_, i) => i !== index) }));
  const addPlay = (seg, id) => {
    const p = byId[id];
    if (!p) return;
    setAssign((a) => ({ ...a, [seg]: [...(a[seg] || []), { play: id, in: p.in, out: p.out, overlay: { kind: "none" } }] }));
    setMsg(`Play ${playNo[id]} added to ${segs.find((s) => s.key === seg)?.label || seg}.`);
  };
  const autoFill = () => {
    if (!marks || !plays.length) return;
    if (Object.values(assign).some((l) => l?.length) && !window.confirm("Replace the plays already placed?")) return;
    if (owners) {
      // Each film section its player's plays (newest first); the intro one of each player's.
      const item = (p) => ({ play: p.id, in: p.in, out: p.out, overlay: { kind: "none" } });
      const next = {};
      segs.forEach((sg) => {
        const o = owners[sg.key];
        if (!sg.film || !o) return;
        next[sg.key] = plays.filter((p) => p.owner === o.key).map(item);
      });
      if (segKeys.includes("intro")) next.intro = Object.keys(ownerByKey).map((k) => plays.find((p) => p.owner === k)).filter(Boolean).map(item);
      setAssign(next);
      return;
    }
    setAssign(autoAssign(segKeys, marks, duration, plays));
  };
  const jumpToItem = (seg, index) => {
    const x = layout.find((l) => l.seg === seg && l.index === index && l.pass === 0);
    if (x) seek(x.start + Math.min(0.5, (x.end - x.start) / 3));
  };
  // ── A play's edits (user, 2026-11-28): pause, rewind & replay, circles, drawings ──
  const openFx = (seg, index) => {
    const it = (assign[seg] || [])[index];
    const pl = it && byId[it.play];
    if (!pl) return;
    if (!urls[pl.path]) { setMsg(access === "granted" ? `Can't find ${pl.file} in the film folder.` : "Allow the film folder first."); return; }
    faceRef.current?.pause();
    setPlaying(false);
    setWashing(null);
    setPreview(null);
    setFxEdit({ seg, index });
    setFxTool(null);
    fxClock.current = { t: 0, playing: false, last: 0 };
    setFxT(0);
    setFxPlaying(false);
  };
  const fxSeek = (v) => { fxClock.current.t = clamp(v, 0, Math.max(0, fxLen - 0.01)); setFxT(fxClock.current.t); };
  const fxToggle = () => { fxClock.current.playing = !fxClock.current.playing; fxClock.current.last = 0; if (fxClock.current.playing && fxClock.current.t >= fxLen - 0.05) fxClock.current.t = 0; setFxPlaying(fxClock.current.playing); };
  const fxNow = () => (fxItem ? srcAt(fxItem, fxClock.current.t) : null);
  const fxId = () => Math.random().toString(36).slice(2, 9);
  // (The first change makes the edits this play's own — starting from what it showed.)
  const setFx = (fn) => editItem(fxEdit.seg, fxEdit.index, (it) => ({ ...it, fx: fn(withFx(it).fx) }));
  const addFx = (kind, extra = {}) => {
    const now = fxNow();
    if (!now) return;
    if ((kind === "pause" || kind === "rewind") && now.mode !== "fwd") { setMsg("Move to a moment where the play is running forward."); return; }
    const at = Math.round(now.src * 100) / 100;
    if (kind === "rewind" && at - fxItem.in < 0.3) { setMsg("Too close to the start of the play to rewind."); return; }
    const when = kind === "circle" ? { at: Math.round(fxItem.in * 100) / 100, until: Math.max(at, Math.round((fxItem.in + 0.3) * 100) / 100) } : { at };
    setFx((list) => [...list, { id: fxId(), kind, ...when, ...FX_DEFAULTS[kind], ...(kind === "circle" && markTheme === "draft" ? { style: "draftcircle" } : {}), ...(kind === "rewind" ? { back: Math.min(FX_DEFAULTS.rewind.back, Math.round((at - fxItem.in) * 10) / 10) } : {}), ...extra }]);
    fxClock.current.playing = false;
    setFxPlaying(false);
  };
  const editFx = (id, patch) => setFx((list) => list.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  // (Taking his Film Manager circle off a play keeps it off — it isn't added back.)
  const dropFx = (id) => editItem(fxEdit.seg, fxEdit.index, (it) => {
    const list = withFx(it).fx;
    const fm = list.find((f) => f.id === id)?.fm;
    return { ...it, fx: list.filter((f) => f.id !== id), ...(fm ? { fmOff: [...new Set([...(it.fmOff || []), id])] } : {}) };
  });
  // Jump to an edit: where the play reaches it.
  const fxJump = (f) => { const ed = editOf(fxItem); const seg = ed.segs.find((x) => x.kind === "fwd" && !x.replay && f.at >= x.from - 0.001 && f.at <= x.to + 0.001); if (seg) { fxClock.current.playing = false; setFxPlaying(false); fxSeek(seg.start + Math.max(0, f.at - seg.from)); } };
  const fxBox = () => (fxEdit ? boxes({ seg: fxEdit.seg, step: 0 }).VID : null);
  // Reach back / forward past the play's cut, or crop it tighter (user, 2026-11-28) — this video only.
  const reach = (side, v) => editItem(fxEdit.seg, fxEdit.index, (it) => {
    const r2 = (x) => Math.round(x * 100) / 100;
    if (side === "in") return { ...it, in: r2(clamp(v, Math.max(0, fxPlay.in - 60), it.out - 0.3)) };
    // (Never past the end of the game file.)
    const fv = filmRef.current;
    const fileEnd = fv?.duration && fv.dataset.src === urls[fxPlay.path] ? (Number(fv.dataset.off) || 0) + fv.duration - 0.05 : Infinity;
    return { ...it, out: r2(clamp(v, it.in + 0.3, Math.min(fxPlay.out + 60, fileEnd))) };
  });
  const reachHere = (side) => { const now = fxNow(); if (now) reach(side, now.src); };
  const fxRange = () => (fxDom || [Math.max(0, Math.min(fxPlay.in, fxItem.in) - 5), Math.max(fxPlay.out, fxItem.out) + 5]);
  const onFxTrimDown = (e, side) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const bar = e.currentTarget.parentElement.getBoundingClientRect();
    const [lo, hi] = fxRange();
    fxTrim.current = { side, lo, hi, x0: e.clientX, v0: fxItem[side], w: bar.width };
    setFxDom([lo, hi]);
    fxClock.current.playing = false;
    setFxPlaying(false);
    fxEdge.current = side;
  };
  const onFxTrimMove = (e) => {
    const d = fxTrim.current;
    if (!d) return;
    reach(d.side, clamp(d.v0 + ((e.clientX - d.x0) / Math.max(1, d.w)) * (d.hi - d.lo), d.lo, d.hi));
  };
  const onFxTrimUp = () => {
    const d = fxTrim.current;
    fxTrim.current = null;
    fxEdge.current = null;
    setFxDom(null);
    if (d) fxSeek(d.side === "in" ? 0 : Math.max(0, fxLen - 1.5)); // the start / the last moment and a half, to watch it
  };
  // The marks saved on this play in the Film Manager (his, and anyone else tagged on it) — to bring in.
  const fmMarks = fxPlay ? Object.entries(fxPlay.raw.players || {}).filter(([, tg]) => tg?.spot).map(([k, tg]) => {
    const [first, ...rest] = String(tg.name || "").split(" ");
    const me = fxPlay.owner || key;
    return { key: k, tg, mine: k === me, who: k === me ? null : { id: tg.wd || "", first, last: rest.join(" "), pos: tg.pos || "", school: tg.team || "" } };
  }) : [];
  const addFmMark = (m) => {
    const mk = fmFx(fxPlay, fxItem, m.tg, m.who);
    editItem(fxEdit.seg, fxEdit.index, (it) => ({ ...it, fx: [...withFx(it).fx.filter((f) => f.id !== mk.id), mk], fmOff: (it.fmOff || []).filter((x) => x !== mk.id) }));
  };
  // (The wheel handler reads these — set after the play editor's helpers exist.)
  liveWash.current = { washing, washBox, viewNow, commitKey, canvasPt, fxHit, editFx };


  // ── The plays timeline: drag to move (any section), drag an end to trim this use of it ──
  const tlX = (e) => { const el = e.currentTarget.closest?.("[data-tl]") || e.target.closest?.("[data-tl]"); const r = el.getBoundingClientRect(); return clamp((e.clientX - r.left) / pps, 0, duration); };
  const moveItem = (seg, i, seg2, j) => setAssign((a) => {
    const item = (a[seg] || [])[i];
    if (!item) return a;
    const from = (a[seg] || []).filter((_, k) => k !== i);
    const to = seg === seg2 ? from : [...(a[seg2] || [])];
    to.splice(Math.max(0, Math.min(j, to.length)), 0, item);
    return { ...a, [seg]: seg === seg2 ? to : from, [seg2]: to };
  });
  const onPlayDown = (e, x, mode) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    faceRef.current.pause();
    setPlaying(false);
    setSelPlay({ seg: x.seg, index: x.index });
    playDrag.current = { seg: x.seg, index: x.index, mode, x0: e.clientX, in0: x.in, out0: x.out, src: x.src, start: x.start, moved: false };
    if (mode !== "move") playEdge.current = { path: x.src.path, keys: x.src.keys, seg: x.seg, side: mode, at: mode === "in" ? x.in : x.out - 0.04 };
  };
  // The section a timeline spot belongs to: a play running over from the section before stays that section's.
  const segUnder = (tt) => layout.find((l) => l.pass === 0 && tt >= l.start && tt < l.end)?.seg || segmentAt(segKeys, marks, duration, tt).key;
  const onPlayMove = (e) => {
    const d = playDrag.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    if (!d.moved && Math.abs(dx) < 4) return;
    d.moved = true;
    const r2 = (v) => Math.round(v * 100) / 100;
    if (d.mode === "in") {
      const v = clamp(r2(d.in0 + dx / pps), Math.max(0, d.src.in - 30), d.out0 - 0.3);
      d.pending = v;
      if (playEdge.current) playEdge.current.at = v;
      setTrimTick((n) => n + 1);
    } else if (d.mode === "out") {
      editItem(d.seg, d.index, (it) => {
        const v = clamp(r2(d.out0 + dx / pps), it.in + 0.3, d.src.out + 30);
        if (playEdge.current) playEdge.current.at = Math.max(it.in, v - 0.04);
        return { ...it, out: v };
      });
    }
    else {
      // Where it would land: the section under the mouse, between its plays.
      const tt = tlX(e);
      const seg = segUnder(tt);
      const items = layout.filter((l) => l.seg === seg && l.pass === 0 && !(seg === d.seg && l.index === d.index));
      const j = items.filter((l) => (l.start + l.end) / 2 < tt).length;
      const segStart = seg === segKeys[0] ? 0 : marks[seg];
      const x = j < items.length ? items[j].start : items.length ? items[items.length - 1].end : segStart;
      dropRef.current = { seg, j, x };
      setDropAt(dropRef.current);
    }
  };
  const onPlayUp = () => {
    const d = playDrag.current;
    playDrag.current = null;
    playEdge.current = null;
    const drop = dropRef.current;
    dropRef.current = null;
    setDropAt(null);
    if (!d) return;
    if (d.mode === "in" && d.pending != null && d.pending !== d.in0) { editItem(d.seg, d.index, (it) => ({ ...it, in: d.pending })); return; }
    if (d.mode === "in") setTrimTick((n) => n + 1);
    if (d.mode === "move" && d.moved && drop) { moveItem(d.seg, d.index, drop.seg, drop.j); setSelPlay({ seg: drop.seg, index: drop.j }); return; }
    if (!d.moved) { seek(d.start + 0.05); if (d.mode === "move") openFx(d.seg, d.index); }
  };

  // Drag & drop from the lists (user, 2026-11-28: easier to get plays into sections):
  // a play from his plays, or a play already in a section → a section in the list, or a spot on the timeline.
  // Set aside (user, 2026-11-28): out of the video, kept under its section to bring back.
  const setAsidePlay = (seg, index) => {
    const item = (assign[seg] || [])[index];
    if (!item) return;
    setAssign((a) => ({ ...a, [seg]: (a[seg] || []).filter((_, i) => i !== index) }));
    setAside((a) => ({ ...a, [seg]: [...(a[seg] || []), item] }));
    setSelPlay(null);
    if (fxEdit?.seg === seg) setFxEdit(null);
    setMsg(`Play ${playNo[item.play] || ""} set aside — it's under ${segLabel(seg)} to bring back.`);
  };
  const bringBack = (seg, index, seg2 = seg, j = null) => {
    const item = (aside[seg] || [])[index];
    if (!item) return;
    setAside((a) => ({ ...a, [seg]: (a[seg] || []).filter((_, i) => i !== index) }));
    setAssign((a) => { const l = [...(a[seg2] || [])]; l.splice(j == null ? l.length : Math.min(j, l.length), 0, item); return { ...a, [seg2]: l }; });
  };
  const dropAside = (seg, index) => setAside((a) => ({ ...a, [seg]: (a[seg] || []).filter((_, i) => i !== index) }));
  // A Draft Reaction's plays from his Draft Breakdown (user, 2026-11-28): its own copy.
  const importDraft = async () => {
    const src = await loadEdits("draft", bd.playerId);
    const n = Object.values(src?.assign || {}).reduce((s0, l) => s0 + (l?.length || 0), 0);
    if (!n) { setMsg("No plays saved on his Draft Breakdown yet."); return; }
    if (Object.values(assign).some((l) => l?.length) && !window.confirm("Replace the plays here with his Draft Breakdown's?")) return;
    const r = draftToReaction(src, segKeys);
    setAssign(r.assign);
    setAside(r.aside);
    setLoop(r.loop);
    setMsg(`${n} play${n === 1 ? "" : "s"} brought over from his Draft Breakdown (with their edits and tags) — this video's own copy now.`);
  };
  const dragPayload = useRef(null); // { play } | { seg, index } | { aside, seg, index }
  const startDrag = (e, payload) => { dragPayload.current = payload; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", payload.play || `${payload.seg}:${payload.index}`); };
  const endDrag = () => { dragPayload.current = null; setDragOverSeg(null); setDropAt(null); };
  const dropPayload = (seg, j = null) => {
    const d = dragPayload.current;
    dragPayload.current = null;
    setDragOverSeg(null);
    if (!d) return;
    if (d.aside) {
      bringBack(d.seg, d.index, seg, j);
    } else if (d.play) {
      const pl = byId[d.play];
      if (!pl) return;
      const item = { play: d.play, in: pl.in, out: pl.out, overlay: { kind: "none" } };
      setAssign((a) => { const l = [...(a[seg] || [])]; l.splice(j == null ? l.length : Math.min(j, l.length), 0, item); return { ...a, [seg]: l }; });
      setMsg(`Added to ${segLabel(seg)}.`);
    } else {
      const to = j == null ? ((assign[seg] || []).length - (d.seg === seg ? 1 : 0)) : j;
      moveItem(d.seg, d.index, seg, to);
    }
  };
  const segDrop = (k) => ({
    onDragOver: (e) => { if (dragPayload.current) { e.preventDefault(); setDragOverSeg(k); } },
    onDragLeave: () => setDragOverSeg((x) => (x === k ? null : x)),
    onDrop: (e) => { e.preventDefault(); dropPayload(k); },
  });

  const used = useMemo(() => {
    const m = {};
    Object.values(assign).forEach((l) => (l || []).forEach((it) => { m[it.play] = (m[it.play] || 0) + 1; }));
    return m;
  }, [assign]);
  // Each section's film against its time (user, 2026-11-28): every play laid
  // out, what runs over shaded, the section "+Xs over" / "Xs short".
  const secEnd = (k) => { const i = segKeys.indexOf(k); return i >= 0 && i < segKeys.length - 1 ? marks?.[segKeys[i + 1]] ?? duration : duration; };
  const fitOf = useMemo(() => {
    const out = {};
    if (!marks) return out;
    segKeys.forEach((k) => {
      const items = layout.filter((l) => l.seg === k && l.pass === 0);
      if (!items.length) return;
      out[k] = { over: items[items.length - 1].end - secEnd(k), end: secEnd(k) };
    });
    return out;
  }, [layout, marks, duration, segKeys]); // eslint-disable-line react-hooks/exhaustive-deps
  const fitText = (k) => {
    const f = fitOf[k];
    if (!f) return null;
    if (f.over > 0.05) return [`+${f.over.toFixed(1)}s over`, "#ff6b5b"];
    if (f.over < -0.05) return [loop ? `loops ${(-f.over).toFixed(1)}s` : `${(-f.over).toFixed(1)}s short`, loop ? "#c6cfdc" : "#f6a21d"];
    return ["fits", "#4ade80"];
  };
  const segFilled = (k) => {
    const list = (assign[k] || []).filter((it) => byId[it.play]);
    const len = list.reduce((s, it) => s + Math.max(0, editLen(it)), 0);
    const seg = marks ? segmentAt(segKeys, marks, duration, k === segKeys[0] ? 0 : marks[k]) : null;
    return { len, span: seg ? seg.end - seg.start : 0 };
  };

  // ── 5 · Export ──
  // The frame rate (user, 2026-12-08: 60 by default; 30 to go faster) — kept on this computer, the camera follows it.
  const [fps, setFps] = useState(getExportFps);
  const [res, setRes] = useState(getExportRes);
  // ── The edit's log (user, 2026-12-09: the edit tied to the video's retention + CTR) ──
  // videoSaves/{mode}_{playerId}: the same doc as his thumbnail and the linked
  // YouTube video. Saved with each export, from the studio by hand, and — once,
  // on open — when he has none yet (an edit exported before this existed).
  const saveId = `${bd.mode || "draft"}_${bd.playerId}`;
  const liveLog = useMemo(() => (marks && duration && clips.length ? breakdownEditLog({
    kind: bd.mode || "draft", segs, marks, duration, spans, layout, reveals: revealIds,
    revealName: (i) => revealName(revealSteps[i - 1]), extra: { barOn, featured: featuredPick, fps, res },
  }) : null), [marks, duration, clips.length, segs, spans, layout, revealIds.length, barOn, featuredPick, fps, res]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveEditLog = async (more = {}) => {
    if (!liveLog) return null;
    const ref = fsDoc(db, "videoSaves", saveId);
    const cur = await fsGet(ref).then((d) => d.data() || {}).catch(() => ({}));
    // The thumbnail as designed (Packages → the title card): its layout, hook words, second element, looks.
    const thumbDesign = { mode: bd.thumbMode || "name", hook: bd.thumbHook || "", element: bd.thumbEl || "", glow: !!bd.thumbGlow, outline: !!bd.thumbOutline, flip: !!bd.thumbFlip, corner: bd.thumbCorner || null };
    const L = { ...liveLog, open: { ...liveLog.open, thumb: !!cur.thumb }, thumbSavedAt: cur.thumb ? cur.updatedAt || null : null, thumbDesign: JSON.parse(JSON.stringify(thumbDesign)), savedAt: Date.now(), ...more };
    await fsSet(ref, { kind: bd.mode || "draft", playerId: bd.playerId, first: bd.first || "", last: bd.last || "", editLog: L }, { merge: true });
    return L;
  };
  const autoLogged = useRef(false);
  useEffect(() => {
    if (autoLogged.current || !liveLog) return;
    autoLogged.current = true;
    fsGet(fsDoc(db, "videoSaves", saveId)).then((d) => { if (!d.data()?.editLog) saveEditLog({ from: "studio" }).catch(() => {}); }).catch(() => {});
  }, [liveLog]); // eslint-disable-line react-hooks/exhaustive-deps

  const doExport = async () => {
    if (!faceReady || !marks) return;
    if (missing.length) { setMsg(`${missing.length} game file${missing.length > 1 ? "s" : ""} not found in the film folder.`); return; }
    if (!window.showSaveFilePicker) { setMsg("Export needs Chrome or Edge."); return; }
    let handle;
    try {
      handle = await window.showSaveFilePicker({ suggestedName: (fileBase ? `${fileBase}.mp4` : `${bd.first}-${bd.last}-Breakdown.mp4`).replace(/\s+/g, "-"), types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] });
    } catch { return; }
    faceRef.current?.pause();
    setPlaying(false);
    setWashing(null);
    cancelRef.current = false;
    const started = Date.now();
    setProg({ i: 0, n: 1, status: "Starting…" });
    // 4K (user, 2026-12-08: "ultra hdef"): every graphic drawn at 2×, not stretched.
    const sc = res === "4K" ? 2 : 1;
    const ovC = document.createElement("canvas");
    const barC = hiCanvas(sc);
    const pidC = hiCanvas(sc);
    const asC = hiCanvas(sc);
    try {
      const writable = await handle.createWritable();
      const res = await exportMp4(writable, {
        audioOnly: true,
        fps,
        scale: sc,
        duration, faceClips: exportClips(clips, faceFiles), files, layout,
        boxesAt: (s) => boxes(viewAt(s)),
        // The frame, then the progress bar over it (every moment).
        overlayAt: async (s) => {
          const view = viewAt(s);
          const o = await overlayCanvas(view, ovC, sc);
          if (!barShows(view) || (!barOn && !sideFn)) return o;
          const bc = barC.getContext("2d");
          bc.clearRect(0, 0, W, H);
          bc.drawImage(o, 0, 0, W, H);
          if (barOn) drawBar(bc, view, s);
          drawSideLive(bc, view, s);
          return barC;
        },
        assetAt: async (s) => { const a = assetAt(layout, s); return a && (await drawAsset(asC, a)) ? asC : null; },
        // The strength / weakness tag, on top.
        tagAt: (ctx2, s) => { const tg = tagAt(layout, s); if (tg) drawPlayTag(ctx2, boxes({ seg: tg.seg, step: 0 }).VID, tg); },
        // A washed play's crop at that moment of it.
        cropAt: (item, srcT, vw, vh) => (item.src?.keys?.length ? cropOf(washAt(item.src.keys, srcT), vw, vh) : null),
        emptyFilm: drawFilmFiller,
        fxAt: async (ctx2, item, local, box2) => {
          const ms = marksAt(item, local);
          drawMarks(ctx2, box2, ms, { drawFm: drawMark, theme: markTheme, logo: markLogo.current });
          const pids = ms.filter(isPid);
          if (pids.length && (await drawPids(pidC, pids, box2, item, sc))) ctx2.drawImage(pidC, 0, 0, W, H);
        },
        onProgress: (p) => setProg(p),
        isCancelled: () => cancelRef.current,
      });
      // The audio-only version (user, 2026-12-08): downloaded beside it, same name + "-Audio.wav".
      let audioName = "";
      if (res?.audio) {
        audioName = handle.name.replace(/.mp4$/i, "") + "-Audio.wav";
        const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(res.audio), download: audioName });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      }
      setMsg(`Exported ${handle.name}${audioName ? ` + ${audioName} (in Downloads)` : ""} in ${Math.round((Date.now() - started) / 1000)} s.`);
      // The edit, as exported, onto his video's doc (its retention + CTR later).
      saveEditLog({ exportedAt: Date.now(), file: handle?.name || "", from: "export" }).catch(() => {});
    } catch (e) {
      setMsg(e.message === "cancelled" ? "Export cancelled." : `Export failed: ${e.message}`);
    }
    setProg(null);
  };

  const segOf = (k) => segs.find((s) => s.key === k) || {};
  // The section under the playhead (one that takes film), and where in it a play would go.
  const filmSeg = (k) => !!k && segKeys.includes(k) && !segOf(k).noFilm;
  const headSeg = (() => {
    let k = null;
    try { k = duration && marks ? segUnder(t) : null; } catch { k = null; }
    return filmSeg(k) ? k : segKeys.find(filmSeg) || segKeys[0];
  })();
  const addTo = segKeys.includes(addTo0) ? addTo0 : headSeg;
  const addHere = (id) => {
    if (addTo0) { addPlay(addTo0, id); return; }
    const p = byId[id];
    if (!p) return;
    const seg = headSeg;
    const j = layout.filter((l) => l.seg === seg && l.pass === 0 && (l.start + l.end) / 2 < t).length;
    setAssign((a) => { const l = [...(a[seg] || [])]; l.splice(j, 0, { play: id, in: p.in, out: p.out, overlay: { kind: "none" } }); return { ...a, [seg]: l }; });
    setMsg(`Play ${playNo[id]} added at the playhead — ${segLabel(seg)}, play ${j + 1}.`);
  };
  const filmSegs = segKeys.filter((k, i) => !segOf(k).noFilm && (i === 0 || P[k] != null || (assign[k] || []).length || segOf(k).film || ["intro", "strengths", "weaknesses"].includes(k)));
  const cur = marks && duration ? segmentAt(segKeys, marks, duration, t) : null;
  const washedCount = plays.filter((p) => p.keys.length).length;
  const ownSel = !owners ? "all" : ownF === "auto" ? owners[addTo]?.key || "all" : ownF;
  const ownPlays = ownSel === "all" ? plays : plays.filter((p) => p.owner === ownSel);
  const bin = ownPlays.filter((p) => binF === "all" || (binF === "unused" ? !used[p.id] : binF === "washed" ? p.keys.length : !p.keys.length));
  // Grouped (user, 2026-12-09): Great/Good/Okay by trait, then Neutral, Bad, Untagged (utils/film/data.js).
  const binGroups = groupPlaysForPicker(bin);
  const playLine = (p) => `${p.name.replace(/^\d{4} · /, "")}`;
  const segLabel = (k) => segs.find((s) => s.key === k)?.label || k;
  // Which sections each play is in (the left list: in the video yet or not).
  const usedIn = {};
  Object.entries(assign).forEach(([k, l]) => (l || []).forEach((it) => { usedIn[it.play] = [...(usedIn[it.play] || []), segLabel(k)]; }));

  const TABS = [["script", "Script"], ["record", "● Record"], ["facecam", "Face cam"], ...(sidePanel ? [["side", "Side panel"]] : []), ["plays", "Plays & export"]];
  // The side panel's sections on the video's real times (every section, pinned or filled in).
  const sideChapters = marks && duration ? segs.filter((x) => !x.sub).map((x, i) => ({ id: x.key, label: x.label, t: i === 0 ? 0 : marks[x.key] ?? 0 })) : null;
  // His plays (user, 2026-12-08) — always the left column of the Plays tab.
  const hisPlaysBox = (
    <>
            {/* Every play of his — washed or not, in the video yet or not (user, 2026-12-08: in the left margin). */}
            <div style={box}>
              <div style={head}>{owners ? "Their plays" : "His plays"} · {plays.length}</div>
              {owners && (
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                  {[["auto", `${segLabel(addTo)}'s`], ["all", "Everyone"], ...Object.values(ownerByKey).map((o) => [o.key, `${o.first || ""} ${o.last || ""}`.trim() || o.key])].map(([k, l]) => {
                    const n = k === "auto" ? null : k === "all" ? plays.length : plays.filter((p) => p.owner === k).length;
                    const on = ownF === k;
                    if (k === "auto" && !owners[addTo]) return null;
                    return <button key={k} type="button" onClick={() => setOwnF(k)} title={k === "auto" ? "Follows the Add to section's player" : undefined}
                      style={{ ...mini, ...(on ? { background: "#1d2433", borderColor: "transparent", color: "#fff" } : {}) }}>{l}{n != null ? ` ${n}` : ""}</button>;
                  })}
                </div>
              )}
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                {[["all", `All ${ownPlays.length}`], ["unused", `Not used ${ownPlays.filter((p) => !used[p.id]).length}`], ["washed", `Washed ${ownPlays.filter((p) => p.keys.length).length}`], ["unwashed", `Not washed ${ownPlays.filter((p) => !p.keys.length).length}`]].map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setBinF(k)}
                    style={{ ...mini, ...(binF === k ? { background: k === "unwashed" ? UNWASHED : k === "washed" ? WASHED : "#1d2433", borderColor: "transparent", color: "#fff" } : {}) }}>{l}</button>
                ))}
                <span style={{ flex: 1 }} />
                <span style={{ fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>Add to</span>
                <select value={addTo0} onChange={(e) => setAddTo(e.target.value)} style={{ ...field, padding: "2px 5px", fontSize: 11 }}>
                  <option value="">At the playhead ({segLabel(headSeg)})</option>
                  {segKeys.filter((k) => !segOf(k).noFilm).map((k) => <option key={k} value={k}>{segLabel(k)}</option>)}
                </select>
              </div>
              <div style={{ display: "grid", gap: 4, maxHeight: "calc(100vh - 220px)", overflowY: "auto" }}>
                {binGroups.map((g) => [
                  <div key={g.key} style={{ position: "sticky", top: 0, zIndex: 1, display: "flex", alignItems: "center", gap: 6, padding: "5px 4px 3px", background: "#fff", borderBottom: "1px solid #e3e8ef", fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", color: "#1d2433" }}>
                    {g.kind === "label"
                      ? <span style={{ width: 8, height: 8, borderRadius: 2, background: g.label ? LABEL_COLORS[g.label] : "#c3cad6" }} />
                      : <span style={{ fontSize: 9, fontWeight: 900, color: "#fff", background: "#3d5a80", borderRadius: 3, padding: "1px 5px" }}>TRAIT</span>}
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.title}</span>
                    <span style={{ color: "#7a8597" }}>{g.plays.length}</span>
                  </div>,
                  ...g.plays.map((p) => {
                  const washed = p.keys.length > 0;
                  return (
                    // Two lines (user, 2026-12-08: "so they fit everything"): no. + the play's tag, then length · used · buttons.
                    <div key={p.id} draggable onDragStart={(e) => startDrag(e, { play: p.id })} onDragEnd={endDrag} title="Drag into a section (or onto the timeline)"
                      style={{ cursor: "grab", display: "grid", gap: 4, padding: "5px 6px", borderRadius: 6, background: washing?.id === p.id ? "#fff8ea" : "#f6f8fb", borderLeft: `4px solid ${washed ? WASHED : UNWASHED}`, opacity: used[p.id] ? 0.78 : 1 }}>
                      <div style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}>
                        <span style={{ fontSize: 11, fontWeight: 900, color: "#7a8597", width: 22, flexShrink: 0, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{playNo[p.id]}</span>
                        <span title={p.name} style={{ flex: 1, minWidth: 0 }}><PlayTag p={p} wrap /></span>
                      </div>
                      <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap", paddingLeft: 28, fontSize: 10, fontWeight: 700, color: "#7a8597" }}>
                        <span style={{ fontVariantNumeric: "tabular-nums" }}>{(p.out - p.in).toFixed(1)}s</span>
                        {usedIn[p.id]
                              ? <span title="Already in this video" style={{ fontSize: 9, fontWeight: 900, color: "#fff", background: "#15803d", borderRadius: 3, padding: "1px 5px" }}>✓ IN VIDEO · {usedIn[p.id].join(", ")}</span>
                              : <span title="Not in this video yet" style={{ fontSize: 9, fontWeight: 900, color: "#5b6b84", background: "#e6ebf3", borderRadius: 3, padding: "1px 5px" }}>NOT USED YET</span>}
                        <span style={{ flex: 1 }} />
                        <WashButton washed={washed} onClick={() => startWash(p.id, addTo)} />
                        <button type="button" style={{ ...mini, flexShrink: 0, fontWeight: 900, ...(preview?.id === p.id ? { background: UI_BLUE, borderColor: UI_BLUE, color: "#fff" } : {}) }} onClick={() => (preview?.id === p.id ? stopPreview() : startPreview(p.id, addTo))} title="Play it in the preview, in the section's film window">{preview?.id === p.id ? "■ Stop" : "▶ Preview"}</button>
                        <button type="button" style={{ ...mini, background: UI_BLUE, borderColor: UI_BLUE, color: "#fff" }} onClick={() => addHere(p.id)} title={addTo0 ? `Add to ${segLabel(addTo)}` : `Add at the playhead (${segLabel(addTo)})`}>+ Add</button>
                      </div>
                    </div>
                  );
                  }),
                ])}
                {raw !== null && !bin.length && <div style={{ fontSize: 12, fontWeight: 700, color: "#9aa5b5" }}>{plays.length ? "None here." : "No plays yet."}</div>}
              </div>
            </div>
    </>
  );
  // The preview, the play editor (wash / circles / edits) and the timeline — here, or in the pop-out.
  const editBlock = (
    <>
          <canvas ref={canvasRef} width={W} height={H} onClick={onCanvasClick}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            style={{ ...(popOpen && tab === "plays" ? { maxHeight: (fxEdit && fxItem) || (washing && washPlay) ? "40vh" : "52vh", maxWidth: "100%", justifySelf: "center" } : { width: "100%" }), aspectRatio: "16 / 9", borderRadius: 10, background: "#0b1426", cursor: fxEdit && fxTool ? "crosshair" : fxEdit ? "grab" : washing ? "grab" : spotFor ? "crosshair" : "default", touchAction: "none" }} />

          {/* The transport + timeline stay up; a play's editor opens under them (user, 2026-12-08). */}
            <>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <button type="button" style={btn(true)} onClick={mainPlay} disabled={!canPlay}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
                <button type="button" style={btn(false)} onClick={markNow} disabled={!face} title="Pin the next section here (key: M)">Pin next section (M)</button>
                <span style={{ fontSize: 20, fontWeight: 900, color: "#1d2433", fontVariantNumeric: "tabular-nums" }}>{clock(t)} <span style={{ fontSize: 14, color: "#7a8597" }}>/ {clock(duration)}</span></span>
                {cur && <span style={{ fontSize: 12, fontWeight: 900, color: "#fff", background: SEG_COLORS[cur.index % SEG_COLORS.length], borderRadius: 6, padding: "3px 8px", textTransform: "uppercase", fontVariantNumeric: "tabular-nums" }}>{segs[cur.index]?.label} · {clock(Math.max(0, t - cur.start))} in</span>}
                <span style={{ flex: 1 }} />
                <span style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>{!face ? (clips.length ? "Open the takes to play" : est && duration ? "No face cam yet — playing the script's estimated timing" : "Add your face cam takes first")
                  : tab === "side" ? "Space: play/pause · click the side timeline to jump there · drag an ad to move it, its right edge to change its length"
                  : tab === "facecam" ? "Space play · C razor / V select · Ctrl+K cut at playhead · Q / W trim to playhead · Delete take out · ← → frame · M pin the next section" : "Space: play/pause · M: pin the next section here"}</span>
              </div>
              {/* Side panel (user, 2026-12-08): its own tab — the ads on the video's timeline, the playhead the gold line. */}
              {tab === "side" && sidePanel && (sideChapters
                ? sidePanel({ chapters: sideChapters, total: duration, scrub: t, setScrub: (s) => seek(s) })
                : <div style={{ ...box, fontSize: 12, fontWeight: 800, color: "#5b6b84" }}>Add your face cam takes (or write the script) to lay the side ads on the video's timeline.</div>)}
              {tab === "facecam" && duration > 0 && (
                /* The face cam timeline (user, 2026-11-28 — like Premiere): the takes end to end;
                   drag either end of a take to trim it; section pins above, dragged to move. */
                <div style={{ ...box, padding: 8, gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>
                    {[["select", "↖ Selection (V)"], ["razor", "✂ Razor (C)"]].map(([k, l]) => (
                      <button key={k} type="button" onClick={() => { setTool(k); setRazorAt(null); }} title={k === "razor" ? "Click a take to cut it there" : "Click to select, drag an end to trim"}
                        style={{ ...mini, ...(tool === k ? { background: "#1d2433", border: "1px solid #1d2433", color: "#fff" } : {}) }}>{l}</button>
                    ))}
                    <span style={{ width: 8 }} />
                    <span>Zoom</span>
                    <input type="range" min={3} max={100} value={pps} onChange={(e) => setPps(Number(e.target.value))} style={{ width: 140 }} />
                    <button type="button" style={mini} onClick={() => setPps(Math.max(3, Math.min(100, ((tlRef.current?.clientWidth || 1000) - 60) / Math.max(1, duration))))}>Fit</button>
                    <span style={{ flex: 1 }} />
                    {(() => {
                      const i = clips.findIndex((c) => c.id === selClip);
                      if (i < 0) return <span style={{ color: "#9aa5b5" }}>Click a take to select it · drag its ends to trim</span>;
                      const c = clips[i];
                      return (
                        <>
                          <span style={{ color: "#1d2433" }}>Take {i + 1} · {c.name} · {clock(c.out - c.in)} of {clock(c.dur)}</span>
                          <button type="button" style={mini} onClick={() => moveClip(c.id, -1)} disabled={i === 0} title="Move it earlier">◀</button>
                          <button type="button" style={mini} onClick={() => moveClip(c.id, 1)} disabled={i === clips.length - 1} title="Move it later">▶</button>
                          <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => removeClip(c.id)} title="Take it out (Delete)">✕</button>
                        </>
                      );
                    })()}
                  </div>
                  <div ref={tlRef} style={{ overflowX: "auto", overflowY: "hidden", borderRadius: 8, background: "#1b2230" }}>
                    {(() => {
                      const tw = Math.max(duration * pps + 60, 200);
                      const stepS = pps >= 40 ? 1 : pps >= 15 ? 5 : pps >= 6 ? 10 : 30;
                      const ticks = [];
                      for (let x = 0; x <= duration; x += stepS) ticks.push(x);
                      const xOf = (e) => { const r = e.currentTarget.closest("[data-tl]").getBoundingClientRect(); return clamp((e.clientX - r.left) / pps, 0, duration); };
                      return (
                        <div data-tl="" style={{ position: "relative", width: tw, height: 176, userSelect: "none", touchAction: "none" }}
                          onPointerMove={(e) => { onEdgeMove(e); onPinMove(e); if (tlScrub.current) seek(xOf(e)); if (tool === "razor") setRazorAt(xOf(e)); }}
                          onPointerLeave={() => setRazorAt(null)}
                          onPointerUp={() => { onEdgeUp(); onPinUp(); tlScrub.current = false; }} onPointerCancel={() => { onEdgeUp(); onPinUp(); tlScrub.current = false; }}>
                          {/* The ruler: click / drag to move the playhead. */}
                          <div style={{ position: "absolute", left: 0, top: 0, width: tw, height: 22, background: "#232c3d", cursor: "pointer" }}
                            onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); tlScrub.current = true; faceRef.current.pause(); setPlaying(false); seek(xOf(e)); }}>
                            {ticks.map((x) => (
                              <div key={x} style={{ position: "absolute", left: x * pps, top: 0, height: 22, borderLeft: "1px solid #4a566b", paddingLeft: 3, fontSize: 10, fontWeight: 800, color: "#9aa5b5", whiteSpace: "nowrap" }}>{clock(x).replace(/\.\d$/, "")}</div>
                            ))}
                          </div>
                          {/* Sections: a band from each pin; the pin is the flag at its start. */}
                          {segKeys.map((k, i) => {
                            // Nothing until a section's pinned (user, 2026-11-28); then Intro runs to the first pin, the last pin to the end.
                            if (!segKeys.some((k2, j) => j > 0 && pins[k2] != null)) return null;
                            if (i > 0 && pins[k] == null) return null;
                            const st = marks[k] ?? 0;
                            const nx = segKeys.slice(i + 1).find((k2) => pins[k2] != null);
                            const en = nx ? marks[nx] : duration;
                            const col = SEG_COLORS[i % SEG_COLORS.length];
                            return (
                              <div key={k} style={{ position: "absolute", left: st * pps, width: Math.max(2, (en - st) * pps), top: 24, height: 26, background: `${col}55`, borderLeft: `3px solid ${col}`, boxSizing: "border-box" }}>
                                <div onPointerDown={i > 0 ? (e) => onPinDown(e, k) : undefined} title={i > 0 ? "Drag to move where this section starts" : "The video starts here"}
                                  style={{ position: "absolute", left: -3, top: 0, height: 26, padding: "0 8px", display: "flex", alignItems: "center", gap: 4, background: col, color: "#fff", fontSize: 10, fontWeight: 900, whiteSpace: "nowrap", cursor: i > 0 ? "ew-resize" : "default", borderRadius: "0 6px 6px 0" }}>
                                  {i > 0 ? "📍 " : ""}{segs[i].label}
                                </div>
                              </div>
                            );
                          })}
                          {/* The takes. */}
                          {spans.map((c, i) => {
                            const f = faceFiles[c.fileId];
                            const on = selClip === c.id;
                            const ed = edgeRef.current;
                            const sh = ed && ed.id === c.id && ed.side === "in" && ed.pending != null ? ed.pending - ed.in0 : 0; // cut from the left while dragging
                            const wpx = (c.end - c.start - sh) * pps;
                            const handle = (side) => (
                              <div onPointerDown={(e) => onEdgeDown(e, c, side)} title={side === "in" ? "Drag to trim the start" : "Drag to trim the end"}
                                style={{ position: "absolute", top: 0, bottom: 0, [side === "in" ? "left" : "right"]: 0, width: Math.min(12, Math.max(6, wpx / 4)), cursor: "ew-resize", background: on ? UI_GOLD : "rgba(255,255,255,0.35)", borderRadius: side === "in" ? "6px 0 0 6px" : "0 6px 6px 0" }} />
                            );
                            return (
                              <div key={c.id} onPointerDown={(e) => { if (tool === "razor") { cutAt(xOf(e)); return; } setSelClip(c.id); faceRef.current.pause(); setPlaying(false); seek(xOf(e)); }}
                                style={{ position: "absolute", left: (c.start + sh) * pps, width: Math.max(4, wpx - 2), top: 56, height: 64, borderRadius: 6, overflow: "hidden", cursor: tool === "razor" ? `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><text x="2" y="19" font-size="18">✂</text></svg>')}") 6 12, crosshair` : "pointer",
                                  background: !f?.url ? "#a5483f" : i % 2 ? "#0e7490" : "#14a3c2", boxShadow: on ? `0 0 0 2px ${UI_GOLD} inset` : "none" }}>
                                <div style={{ padding: "6px 14px", color: "#fff", fontSize: 11, fontWeight: 900, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{i + 1} · {c.name}</div>
                                <div style={{ padding: "0 14px", color: "rgba(255,255,255,0.8)", fontSize: 10, fontWeight: 800, whiteSpace: "nowrap" }}>{clock(c.end - c.start - sh)}{c.in > 0.05 || c.out < c.dur - 0.05 || sh ? " · trimmed" : ""}</div>
                                {tool !== "razor" && handle("in")}
                                {tool !== "razor" && handle("out")}
                              </div>
                            );
                          })}
                          {/* The sound, under each take. */}
                          {spans.map((c) => (
                            <div key={`w-${c.id}`} onPointerDown={(e) => { if (tool === "razor") { cutAt(xOf(e)); return; } setSelClip(c.id); faceRef.current.pause(); setPlaying(false); seek(xOf(e)); }}
                              style={{ position: "absolute", left: c.start * pps, width: Math.max(4, (c.end - c.start) * pps - 2), top: 124, height: 46, borderRadius: 6, overflow: "hidden", background: "#123a35", cursor: tool === "razor" ? `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><text x="2" y="19" font-size="18">✂</text></svg>')}") 6 12, crosshair` : "pointer" }}>
                              {waves[c.fileId] ? <Wave wave={waves[c.fileId]} from={c.in} to={c.out} width={Math.max(4, (c.end - c.start) * pps - 2)} height={46} />
                                : <div style={{ padding: "14px 8px", fontSize: 10, fontWeight: 800, color: "#5e8f86", whiteSpace: "nowrap" }}>{c.fileId in waves && waves[c.fileId] === null && faceFiles[c.fileId]?.file ? "reading the sound…" : ""}</div>}
                            </div>
                          ))}
                          {/* The razor's line: where a click cuts. */}
                          {tool === "razor" && razorAt != null && (
                            <div style={{ position: "absolute", left: razorAt * pps, top: 54, height: 118, width: 0, borderLeft: "2px dashed #ffd166", pointerEvents: "none" }} />
                          )}
                          {/* The playhead. */}
                          <div style={{ position: "absolute", left: t * pps - 1, top: 0, height: 176, width: 2, background: "#ff5a4f", pointerEvents: "none" }}>
                            <div style={{ position: "absolute", top: 0, left: -6, width: 14, height: 10, background: "#ff5a4f", clipPath: "polygon(0 0, 100% 0, 50% 100%)" }} />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
              {tab === "plays" && marks && duration > 0 && (
                /* The plays timeline (user, 2026-11-28 — like the face cam's): drag a play to move it
                   (to any section), drag either end to trim it for this video; Delete takes the selected one out. */
                <div style={{ ...box, padding: 8, gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>
                    <span>Zoom</span>
                    <input type="range" min={3} max={100} value={pps} onChange={(e) => setPps(Number(e.target.value))} style={{ width: 140 }} />
                    <button type="button" style={mini} onClick={() => setPps(Math.max(3, Math.min(100, ((tlRef.current?.clientWidth || 1000) - 60) / Math.max(1, duration))))}>Fit</button>
                    <span style={{ flex: 1 }} />
                    {(() => {
                      const it = selPlay && (assignFx[selPlay.seg] || [])[selPlay.index];
                      const p = it && byId[it.play];
                      if (!p) return <span style={{ color: "#9aa5b5" }}>Drag a play to move it · drag its ends to trim · Delete takes it out</span>;
                      return (
                        <>
                          <PlayTag p={p} />
                          <span style={{ color: "#1d2433" }}>{editLen(it).toFixed(1)}s in {segLabel(selPlay.seg)}</span>
                          {tagPicker(selPlay.seg, selPlay.index, it, p)}
                          <button type="button" style={mini} onClick={() => setAsidePlay(selPlay.seg, selPlay.index)} title="Out of the video — kept under its section to bring back">Set aside</button>
                          <button type="button" style={{ ...mini, background: "#6d28d9", border: "1px solid #6d28d9", color: "#fff" }} onClick={() => openFx(selPlay.seg, selPlay.index)} title="Pause, rewind & replay, circles, drawings">✎ Edit play{(it.fx || []).length ? ` (${it.fx.length})` : ""}</button>
                          {(Math.abs(it.in - p.in) > 0.01 || Math.abs(it.out - p.out) > 0.01) && <button type="button" style={mini} onClick={() => editItem(selPlay.seg, selPlay.index, (x) => ({ ...x, in: p.in, out: p.out }))} title="Back to the play's own cut">Reset trim</button>}
                          <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => { remove(selPlay.seg, selPlay.index); setSelPlay(null); }} title="Take it out (Delete)">✕</button>
                        </>
                      );
                    })()}
                  </div>
                  {/* Chapters (user, 2026-12-17): each section's start (= where its graphic comes in, and its
                      YouTube chapter) — click the time to go there, nudge it, or start it at the playhead. [ / ] jump. */}
                  {!est && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 11, fontWeight: 900 }}>
                      <span style={{ color: "#5b6b84" }}>CHAPTERS</span>
                      {segKeys.map((k, i) => {
                        const col = SEG_COLORS[i % SEG_COLORS.length];
                        const at = i === 0 ? 0 : P[k] != null ? marks[k] : null;
                        return (
                          <span key={`ch-${k}`} style={{ display: "inline-flex", alignItems: "center", gap: 3, border: `1px solid ${col}`, borderRadius: 7, padding: "2px 4px 2px 7px", background: cur?.key === k ? `${col}22` : "#fff" }}>
                            <span style={{ color: col }}>{segs[i].label}</span>
                            {at == null ? <span style={{ color: "#9aa5b5", padding: "0 3px" }}>not set</span> : (
                              <button type="button" style={{ ...mini, padding: "0 5px", fontVariantNumeric: "tabular-nums" }} onClick={() => { faceRef.current.pause(); setPlaying(false); seek(at); }} title="Go there">{clock(at)}</button>
                            )}
                            {i > 0 && at != null && <button type="button" style={{ ...mini, padding: "0 4px" }} onClick={() => moveSection(k, at - 0.5)} title="½ s earlier">−½</button>}
                            {i > 0 && at != null && <button type="button" style={{ ...mini, padding: "0 4px" }} onClick={() => moveSection(k, at + 0.5)} title="½ s later">+½</button>}
                            {i > 0 && <button type="button" style={{ ...mini, padding: "0 5px", background: UI_GOLD, borderColor: UI_GOLD }} onClick={() => moveSection(k, faceRef.current?.currentTime ?? t)} title="Start it at the playhead">Here</button>}
                          </span>
                        );
                      })}
                    </div>
                  )}
                  <div ref={tlRef} style={{ overflowX: "auto", overflowY: "hidden", borderRadius: 8, background: "#1b2230" }}>
                    {(() => {
                      const tw = Math.max(duration * pps + 60, 200);
                      const stepS = pps >= 40 ? 1 : pps >= 15 ? 5 : pps >= 6 ? 10 : 30;
                      const ticks = [];
                      for (let x = 0; x <= duration; x += stepS) ticks.push(x);
                      return (
                        <div data-tl="" style={{ position: "relative", width: tw, height: 178, userSelect: "none", touchAction: "none" }}
                          onDragOver={(e) => { if (!dragPayload.current) return; e.preventDefault(); const tt = tlX(e); const seg = segUnder(tt); const items = layout.filter((l) => l.seg === seg && l.pass === 0 && !(!dragPayload.current.aside && dragPayload.current.seg === seg && l.index === dragPayload.current.index)); const j = items.filter((l) => (l.start + l.end) / 2 < tt).length; const x0 = j < items.length ? items[j].start : items.length ? items[items.length - 1].end : (seg === segKeys[0] ? 0 : marks[seg]); dropRef.current = { seg, j, x: x0 }; setDropAt(dropRef.current); }}
                          onDragLeave={() => { setDropAt(null); }}
                          onDrop={(e) => { e.preventDefault(); const d = dropRef.current; dropRef.current = null; setDropAt(null); if (d) dropPayload(d.seg, d.j); }}
                          onPointerMove={(e) => { onPlayMove(e); onRevMove(e); onPinMove(e); if (tlScrub.current) seek(tlX(e)); }}
                          onPointerUp={() => { onPlayUp(); onRevUp(); onPinUp(); tlScrub.current = false; }} onPointerCancel={() => { onPlayUp(); onRevUp(); pinDrag.current = null; tlScrub.current = false; }}>
                          <div style={{ position: "absolute", left: 0, top: 0, width: tw, height: 22, background: "#232c3d", cursor: "pointer" }}
                            onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); tlScrub.current = true; faceRef.current.pause(); setPlaying(false); seek(tlX(e)); }}>
                            {ticks.map((x) => (
                              <div key={x} style={{ position: "absolute", left: x * pps, top: 0, height: 22, borderLeft: "1px solid #4a566b", paddingLeft: 3, fontSize: 10, fontWeight: 800, color: "#9aa5b5", whiteSpace: "nowrap" }}>{clock(x).replace(/\.\d$/, "")}</div>
                            ))}
                          </div>
                          {/* Sections (pinned ones). */}
                          {segKeys.map((k, i) => {
                            if (!segKeys.some((k2, j) => j > 0 && P[k2] != null)) return null;
                            if (i > 0 && P[k] == null) return null;
                            const st = marks[k] ?? 0;
                            const nx = segKeys.slice(i + 1).find((k2) => P[k2] != null);
                            const en = nx ? marks[nx] : duration;
                            const col = SEG_COLORS[i % SEG_COLORS.length];
                            const fit2 = fitText(k);
                            return (
                              <div key={k} style={{ position: "absolute", left: st * pps, width: Math.max(2, (en - st) * pps), top: 24, height: 24, background: `${col}55`, borderLeft: `3px solid ${col}`, boxSizing: "border-box" }}>
                                <span onPointerDown={i > 0 && !est ? (e) => onPinDown(e, k) : (e) => { e.stopPropagation(); faceRef.current.pause(); setPlaying(false); seek(st); }}
                                  title={i > 0 && !est ? `${segs[i].label} starts at ${clock(st)} (its graphic comes in here) — click: go there · drag: move it (snaps to the playhead)` : `${segs[i].label} — click: go there`}
                                  style={{ position: "absolute", left: 0, top: 0, height: 24, padding: "0 8px", display: "flex", alignItems: "center", gap: 6, background: col, color: "#fff", fontSize: 10, fontWeight: 900, whiteSpace: "nowrap", borderRadius: "0 6px 6px 0", cursor: i > 0 && !est ? "ew-resize" : "pointer", touchAction: "none", zIndex: 1 }}>
                                  {segs[i].label}<span style={{ opacity: 0.85, fontVariantNumeric: "tabular-nums" }}>{clock(st)}</span>{est ? " · est." : ""}
                                  {fit2 && <span style={{ color: fit2[1], background: "rgba(0,0,0,0.45)", borderRadius: 3, padding: "0 4px" }}>{fit2[0]}</span>}
                                </span>
                              </div>
                            );
                          })}
                          {/* Graphics (user, 2026-12-08: timed right): each section's coming-in clip from its
                              start, and the verdict's reveals — drag one to time it, double-click = back to auto. */}
                          <div style={{ position: "absolute", left: 0, top: 50, width: tw, height: 24, background: "#141a25" }} />
                          {segKeys.map((k, i) => {
                            if (i > 0 && P[k] == null) return null;
                            const len = animSec(entries.find((e) => e.kind === "mov" && e.seg === k && e.step === 0)?.anim) || 0;
                            if (!len) return null;
                            const st = marks[k] ?? 0;
                            const canDrag = i > 0 && !est;
                            return <div key={`g-${k}`} onPointerDown={canDrag ? (e) => onPinDown(e, k) : undefined}
                              title={`${segLabel(k)} graphic comes in at ${clock(st)} · ${len.toFixed(1)}s${canDrag ? " — drag to start it earlier / later (moves the section with it) · click: go there" : ""}`}
                              style={{ position: "absolute", left: st * pps, width: Math.max(6, len * pps), top: 56, height: 12, borderRadius: 3, background: "rgba(255,255,255,0.22)", borderLeft: `2px solid ${SEG_COLORS[i % SEG_COLORS.length]}`, cursor: canDrag ? "ew-resize" : "default", pointerEvents: canDrag ? "auto" : "none", touchAction: "none" }} />;
                          })}
                          {revealIds.map((id, i) => {
                            const at = marks[id];
                            if (at == null) return null;
                            const auto = !!revealAuto[id];
                            const len = revealLen(revealSteps[i]);
                            return (
                              <div key={id}>
                                {len > 0 && <div style={{ position: "absolute", left: at * pps, width: Math.max(2, len * pps), top: 56, height: 12, borderRadius: 3, background: "rgba(246,162,29,0.28)", pointerEvents: "none" }} />}
                                <div onPointerDown={(e) => onRevDown(e, id)} onDoubleClick={() => unpin(id)}
                                  title={`${revealName(revealSteps[i])} at ${clock(at)}${auto ? " (auto)" : ""} — drag to time it · click to jump there · double-click: back to auto`}
                                  style={{ position: "absolute", left: at * pps - 7, top: 52, height: 20, display: "flex", alignItems: "center", gap: 4, padding: "0 7px 0 4px", borderRadius: 10, cursor: "ew-resize", whiteSpace: "nowrap", fontSize: 10, fontWeight: 900,
                                    background: auto ? "rgba(246,162,29,0.18)" : UI_GOLD, color: auto ? UI_GOLD : "#1d2433", border: `1px ${auto ? "dashed" : "solid"} ${UI_GOLD}`, boxSizing: "border-box", zIndex: 2 }}>
                                  <span>◆</span>{revealName(revealSteps[i]).toUpperCase()}{auto ? " · AUTO" : ""}
                                </div>
                              </div>
                            );
                          })}
                          {/* The plays. */}
                          {layout.map((x, i) => {
                            const p = x.src;
                            const loop = x.pass > 0;
                            const on = !loop && selPlay?.seg === x.seg && selPlay?.index === x.index;
                            const dragging = playDrag.current?.moved && playDrag.current.mode === "move" && playDrag.current.seg === x.seg && playDrag.current.index === x.index && !loop;
                            const pd = playDrag.current;
                            const sh = !loop && pd && pd.mode === "in" && pd.pending != null && pd.seg === x.seg && pd.index === x.index ? pd.pending - pd.in0 : 0; // cut from the left while dragging
                            const wpx = (x.end - x.start - sh) * pps;
                            const handle = (side) => (
                              <div onPointerDown={(e) => onPlayDown(e, x, side)} title={side === "in" ? "Drag to trim its start" : "Drag to trim its end"}
                                style={{ position: "absolute", top: 0, bottom: 0, [side === "in" ? "left" : "right"]: 0, width: Math.min(10, Math.max(5, wpx / 5)), cursor: "ew-resize", background: on ? UI_GOLD : "rgba(255,255,255,0.3)" }} />
                            );
                            return (
                              <div key={i} onPointerDown={loop ? (e) => { faceRef.current.pause(); setPlaying(false); seek(tlX(e)); } : (e) => onPlayDown(e, x, "move")} onDoubleClick={loop ? undefined : () => openFx(x.seg, x.index)}
                                title={loop ? "A loop of the section's plays" : `${p.opp ? `vs ${p.opp} ` : ""}${p.year || ""}${p.label ? ` · ${p.label}` : ""}${p.traits.length ? ` · ${p.traits.join(", ")}` : ""} · ${p.keys.length ? "washed" : "not washed"}`}
                                style={{ position: "absolute", left: (x.start + sh) * pps, width: Math.max(4, wpx - 2), top: 78, height: 72, borderRadius: 6, overflow: "hidden", cursor: loop ? "pointer" : "grab", opacity: loop ? 0.4 : dragging ? 0.5 : 1,
                                  background: !files[p.path] ? "#5a2a26" : "#2b3a55", borderTop: `4px solid ${loop ? "#8a97ab" : p.keys.length ? "#4f9bff" : UNWASHED}`, boxShadow: on ? `0 0 0 2px ${UI_GOLD} inset` : "none", boxSizing: "border-box" }}>
                                {!loop && (
                                  <div style={{ padding: "5px 10px", display: "grid", gap: 3 }}>
                                    <PlayTag p={{ ...p, traits: [] }} dark compact />
                                    {x.tagText && wpx > 40 && <span style={{ alignSelf: "start", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 9, fontWeight: 900, color: "#fff", background: x.seg === "weaknesses" ? "#d23c3c" : "#1e9e57", borderRadius: 3, padding: "1px 5px" }}>{x.seg === "weaknesses" ? "✕" : "✓"} {x.tagText.toUpperCase()}</span>}
                                    {p.traits.length > 0 && wpx > 60 && (
                                      <span style={{ display: "flex", gap: 3, overflow: "hidden", whiteSpace: "nowrap" }}>
                                        {p.traits.map((tr) => <span key={tr} style={{ flexShrink: 0, fontSize: 9, fontWeight: 800, color: "#cfe0f5", background: "rgba(255,255,255,0.14)", borderRadius: 3, padding: "1px 5px" }}>{tr}</span>)}
                                      </span>
                                    )}
                                    <span style={{ fontSize: 9, fontWeight: 800, color: "rgba(255,255,255,0.55)" }}>{(x.end - x.start - sh).toFixed(1)}s{x.overlay?.kind && x.overlay.kind !== "none" ? " · ●" : ""}{(x.fx || []).length ? ` · ✎${x.fx.length}` : ""}</span>
                                  </div>
                                )}
                                {!loop && x.end > secEnd(x.seg) + 0.01 && (
                                  <div title={`Runs ${(x.end - Math.max(x.start, secEnd(x.seg))).toFixed(1)}s into the next section`}
                                    style={{ position: "absolute", top: 0, bottom: 0, right: 0, left: Math.max(0, (secEnd(x.seg) - x.start) * pps), pointerEvents: "none", borderLeft: "2px solid #ff6b5b",
                                      background: "repeating-linear-gradient(135deg, rgba(255,90,79,0.42) 0 6px, rgba(255,90,79,0.14) 6px 12px)" }} />
                                )}
                                {!loop && handle("in")}
                                {!loop && handle("out")}
                              </div>
                            );
                          })}
                          {/* The face cam, thin, for context. */}
                          {spans.map((c, i) => (
                            <div key={`f-${c.id}`} style={{ position: "absolute", left: c.start * pps, width: Math.max(2, (c.end - c.start) * pps - 2), top: 156, height: 12, borderRadius: 3, background: i % 2 ? "#0e7490" : "#14a3c2", opacity: 0.7, pointerEvents: "none" }} />
                          ))}
                          {/* Where a dragged play lands. */}
                          {dropAt && <div style={{ position: "absolute", left: dropAt.x * pps - 2, top: 76, height: 80, width: 4, borderRadius: 2, background: UI_GOLD, pointerEvents: "none" }} />}
                          <div style={{ position: "absolute", left: t * pps - 1, top: 0, height: 178, width: 2, background: "#ff5a4f", pointerEvents: "none", zIndex: 3 }}>
                            <span style={{ position: "absolute", top: 2, left: 4, fontSize: 11, fontWeight: 900, color: "#fff", background: "#ff5a4f", borderRadius: 4, padding: "1px 5px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{clock(t)}</span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </>
          {fxEdit && fxItem && fxPlay ? (
            /* Editing a play's edits (user, 2026-11-28). */
            <div style={{ ...box, borderColor: "#6d28d9", background: "#faf7ff" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ ...head, color: "#6d28d9" }}>Editing the play · {segLabel(fxEdit.seg)}</div>
                <PlayTag p={fxPlay} />
                {tagPicker(fxEdit.seg, fxEdit.index, fxItem, fxPlay)}
                <span style={{ flex: 1 }} />
                <span style={{ fontSize: 12, fontWeight: 900, color: "#6d28d9" }}>{fxLen.toFixed(1)}s with edits</span>
                {/* Wash it from here (user, 2026-12-08); Done in the wash comes back. */}
                <WashButton washed={fxPlay.keys.length > 0} onClick={() => startWash(fxPlay.id, fxEdit.seg, { seg: fxEdit.seg, index: fxEdit.index })} />
                <button type="button" style={btn(true)} onClick={() => { setFxEdit(null); setFxTool(null); }}>Done</button>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <button type="button" style={btn(true)} onClick={fxToggle}>{fxPlaying ? "❚❚ Pause" : "▶ Play"}</button>
                <input type="range" min={0} max={Math.max(0.01, fxLen)} step={0.01} value={Math.min(fxT, fxLen)} onChange={(e) => { fxClock.current.playing = false; setFxPlaying(false); fxSeek(Number(e.target.value)); }} style={{ flex: 1 }} />
                <span style={{ fontSize: 12, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{clock(fxT)} / {clock(fxLen)}</span>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <button type="button" style={btn(false)} onClick={() => addFx("pause")} title="Freeze on this frame">⏸ Pause here</button>
                <button type="button" style={btn(false)} onClick={() => addFx("rewind")} title="Run back a couple of seconds from here, then play it forward again">⏪ Rewind &amp; replay here</button>
                <button type="button" style={{ ...btn(fxTool === "circle"), ...(fxTool === "circle" ? { background: "#6d28d9", borderColor: "#6d28d9" } : {}) }} onClick={() => setFxTool(fxTool === "circle" ? null : "circle")} title="Click the player on the film, drag out to size it">◯ Circle</button>
                <button type="button" style={{ ...btn(fxTool === "draw"), ...(fxTool === "draw" ? { background: "#6d28d9", borderColor: "#6d28d9" } : {}) }} onClick={() => setFxTool(fxTool === "draw" ? null : "draw")} title="Draw on the film — it animates on (add an arrowhead in its row)">✎ Draw</button>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#5b6b84" }}>{fxTool === "circle" ? "Stop where it should disappear, then click the player and drag out to size it — it shows from the play's start until here (like the Film Manager)." : fxTool === "draw" ? "Drag on the film window to draw the route — it animates on. Tick Arrow on it for an arrowhead." : "Stop on a moment, then add an edit there. Circles: drag one (or its name tag) to move it, scroll over it to size it — any time before it disappears. Space: play/pause · Esc: done."}</span>
              </div>
              {(() => {
                /* The trim bar: drag the left end to trim the start, the right end to trim the end. */
                const [lo, hi] = fxRange();
                const pc = (x) => `${clamp((x - lo) / Math.max(0.01, hi - lo), 0, 1) * 100}%`;
                const nowSrc = fxNow()?.src;
                const handle = (side) => (
                  <div key={side} onPointerDown={(e) => onFxTrimDown(e, side)} onPointerMove={onFxTrimMove} onPointerUp={onFxTrimUp} onPointerCancel={onFxTrimUp}
                    title={side === "in" ? "Drag to trim the start" : "Drag to trim the end"}
                    style={{ position: "absolute", top: 0, bottom: 0, left: `calc(${pc(fxItem[side])} - 7px)`, width: 14, borderRadius: 4, background: "#fff", border: "2px solid #6d28d9", boxSizing: "border-box", cursor: "ew-resize", touchAction: "none", zIndex: 2 }} />
                );
                return (
                  <div style={{ display: "grid", gap: 3 }}>
                    <div style={{ position: "relative", height: 36, borderRadius: 6, background: "#241c38", userSelect: "none" }}>
                      <div title="The play's own cut" style={{ position: "absolute", bottom: 3, height: 4, left: pc(fxPlay.in), width: `calc(${pc(fxPlay.out)} - ${pc(fxPlay.in)})`, background: "rgba(255,255,255,0.4)", borderRadius: 2 }} />
                      <div style={{ position: "absolute", top: 4, bottom: 10, left: pc(fxItem.in), width: `calc(${pc(fxItem.out)} - ${pc(fxItem.in)})`, background: "#6d28d9", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 10, fontWeight: 900, overflow: "hidden", whiteSpace: "nowrap" }}>
                        {(fxItem.out - fxItem.in - cutsOf(fxItem).reduce((x, k) => x + k.to - k.at, 0)).toFixed(1)}s
                      </div>
                      {cutsOf(fxItem).map((k) => <div key={`cut-${k.id}`} title={`✂ cut out (${(k.to - k.at).toFixed(1)}s)`} style={{ position: "absolute", top: 4, bottom: 10, left: pc(k.at), width: `calc(${pc(k.to)} - ${pc(k.at)})`, background: "repeating-linear-gradient(135deg, #241c38 0 4px, #a52a1e 4px 8px)", pointerEvents: "none" }} />)}
                      {nowSrc != null && !fxTrim.current && <div style={{ position: "absolute", top: 0, bottom: 0, left: pc(nowSrc), width: 2, background: UI_GOLD, pointerEvents: "none" }} />}
                      {handle("in")}
                      {handle("out")}
                    </div>
                    <div style={{ fontSize: 10, fontWeight: 700, color: "#9aa5b5" }}>Drag the left end to trim the start, the right end to trim the end — the frame shows on the graphic. The thin line is the play's own cut.</div>
                  </div>
                );
              })()}
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", padding: "6px 8px", borderRadius: 6, background: "#fff", border: "1px solid #e6dcfb" }}>
                {[["in", "Start", fxItem.in - fxPlay.in], ["out", "End", fxItem.out - fxPlay.out]].map(([side, l, d]) => (
                  <span key={side} style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>
                    <span style={{ color: "#1d2433", fontWeight: 900 }}>{l}</span>
                    {[-1, -0.5, 0.5, 1].map((n) => <button key={n} type="button" style={mini} onClick={() => reach(side, fxItem[side] + n)}>{n > 0 ? `+${n}` : n}</button>)}
                    <button type="button" style={mini} onClick={() => reachHere(side)} title={side === "in" ? "Start the play at this frame" : "End the play at this frame"}>Here</button>
                    <span style={{ minWidth: 92, color: Math.abs(d) > 0.01 ? "#6d28d9" : "#9aa5b5" }}>{Math.abs(d) < 0.01 ? "as cut" : `${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(2)}s ${side === "in" ? (d < 0 ? "earlier" : "later") : (d > 0 ? "longer" : "shorter")}`}</span>
                  </span>
                ))}
                <span style={{ fontSize: 10, fontWeight: 700, color: "#9aa5b5" }}>Reach up to 60 s past the cut or crop it tighter — for this video only.</span>
              </div>
              {fmMarks.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>
                  From the Film Manager:
                  {fmMarks.map((m) => (
                    <button key={m.key} type="button" style={mini} onClick={() => addFmMark(m)} title="Its saved circle / arrow, at its spot and timing">{(fxItem.fx || []).some((f) => f.fm && f.id === fmFx(fxPlay, fxItem, m.tg, m.who).id) ? "✓" : "+"} {m.mine ? "his" : m.tg.name || "player"} {m.tg.spot.kind === "arrow" ? "arrow" : "circle"}</button>
                  ))}
                </div>
              )}
              <div style={{ display: "grid", gap: 4 }}>
                {[...(fxItem.fx || [])].sort((x, y) => x.at - y.at).map((f) => {
                  const num = (k, step, min, max, title) => (
                    <label key={k} title={title} style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>
                      {title}
                      <input type="number" step={step} min={min} max={max} value={f[k] ?? ""} onChange={(e) => editFx(f.id, { [k]: Number(e.target.value) })} style={{ ...field, width: 58, padding: "2px 5px" }} />
                    </label>
                  );
                  return (
                    <div key={f.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "4px 8px", borderRadius: 6, background: "#fff", border: "1px solid #e6dcfb" }}>
                      <span style={{ fontSize: 12, fontWeight: 900, minWidth: 120 }}>{{ pause: "⏸ Pause", rewind: "⏪ Rewind & replay", circle: "◯ Circle", draw: "✎ Drawing", cut: "✂ Cut (angles)" }[f.kind]}{f.fm && <span title="Set in the Film Manager — managed here for this video" style={{ marginLeft: 6, fontSize: 9, fontWeight: 900, color: "#fff", background: "#1d2433", borderRadius: 3, padding: "1px 5px" }}>FILM MANAGER</span>}</span>
                      {f.kind === "cut" ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, fontWeight: 800, color: "#5b6b84", fontVariantNumeric: "tabular-nums" }}>
                          <button type="button" style={mini} onClick={() => fxJump({ at: f.at })} title="Go to it">{clock(Math.max(0, f.at - fxItem.in))} → {clock(Math.max(0, f.to - fxItem.in))}</button>
                          {Math.abs(f.to - f.at).toFixed(1)}s cut out · set in the wash
                        </span>
                      ) : f.kind === "circle" && f.until != null ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>
                          from <button type="button" style={mini} onClick={() => fxJump({ at: f.at })}>{f.at <= fxItem.in + 0.005 ? "start" : clock(f.at - fxItem.in)}</button>
                          <button type="button" style={mini} title="Start showing at this frame" onClick={() => { const n = fxNow(); if (n) editFx(f.id, { at: Math.round(Math.min(n.src, f.until - 0.1) * 100) / 100 }); }}>Here</button>
                          {f.at > fxItem.in + 0.005 && <button type="button" style={mini} title="From the play's start" onClick={() => editFx(f.id, { at: Math.round(fxItem.in * 100) / 100 })}>↺</button>}
                          until <button type="button" style={mini} onClick={() => fxJump({ at: f.until })} title="Where it disappears">{clock(Math.max(0, f.until - fxItem.in))}</button>
                          <button type="button" style={mini} title="Disappear at this frame" onClick={() => { const n = fxNow(); if (n) editFx(f.id, { until: Math.round(Math.max(n.src, f.at + 0.1) * 100) / 100 }); }}>Here</button>
                        </span>
                      ) : <button type="button" style={mini} onClick={() => fxJump(f)} title="Go to it">at {clock(Math.max(0, f.at - fxItem.in))}</button>}
                      {f.kind === "pause" && num("dur", 0.25, 0.25, 10, "hold s")}
                      {f.kind === "rewind" && <>{num("back", 0.25, 0.25, 10, "back s")}{num("speed", 0.5, 0.5, 4, "speed ×")}</>}
                      {(f.kind === "draw" || (f.kind === "circle" && f.until == null)) && num("dur", 0.25, 0.5, 10, "show s")}
                      {f.kind === "circle" && num("r", 0.01, 0.03, 0.5, "size")}
                      {f.kind === "circle" && (
                        <select value={f.style || "ring"} onChange={(e) => editFx(f.id, { style: e.target.value })} title="Swap the look — it keeps its spot, size and time" style={{ ...field, padding: "2px 5px", fontSize: 11 }}>
                          {CIRCLE_STYLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      )}
                      {f.kind === "circle" && f.style === "playerid" && (
                        <select value={f.look || "wd"} onChange={(e) => editFx(f.id, { look: e.target.value })} title="The name tag's look" style={{ ...field, padding: "2px 5px", fontSize: 11 }}>
                          <option value="wd">We-Draft (generic)</option>
                          <option value="team">Team branded{f.who ? "" : " (his team in the film)"}</option>
                          {!f.who && <option value="next">{nextLabel}</option>}
                        </select>
                      )}
                      {f.kind === "circle" && f.style === "playerid" && (f.tagDx || f.tagDy) ? <button type="button" style={mini} onClick={() => editFx(f.id, { tagDx: 0, tagDy: 0 })} title="Put the name tag back under the circle">Tag ↺</button> : null}
                      {f.kind === "circle" && <WhoPicker who={f.who || null} players={players} fallbackSchool={fxPlay.opp} onPick={(w) => editFx(f.id, { who: w })} />}
                      {f.kind === "draw" && (
                        <select value={f.color || FX_DEFAULTS.draw.color} onChange={(e) => editFx(f.id, { color: e.target.value })} style={{ ...field, padding: "2px 5px", fontSize: 11 }}>
                          {[["#f6a21d", "Gold"], ["#ffffff", "White"], ["#e23b3b", "Red"], ["#3fb4ff", "Blue"]].map(([c, l]) => <option key={c} value={c}>{l}</option>)}
                        </select>
                      )}
                      {f.kind === "draw" && (
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>
                          <input type="checkbox" checked={!!f.arrow} onChange={(e) => editFx(f.id, { arrow: e.target.checked })} /> Arrow
                        </label>
                      )}
                      {f.kind === "circle" && (
                        <select value={f.color || FX_DEFAULTS.draw.color} onChange={(e) => editFx(f.id, { color: e.target.value })} style={{ ...field, padding: "2px 5px", fontSize: 11 }}>
                          {[["#f6a21d", "Gold"], ["#ffffff", "White"], ["#e23b3b", "Red"], ["#3fb4ff", "Blue"]].map(([c, l]) => <option key={c} value={c}>{l}</option>)}
                        </select>
                      )}
                      <span style={{ flex: 1 }} />
                      <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => dropFx(f.id)}>✕</button>
                    </div>
                  );
                })}
                {!(fxItem.fx || []).length && <div style={{ fontSize: 12, fontWeight: 700, color: "#9aa5b5" }}>No edits yet. They're for this video only — the play in the Film Manager stays as it is.</div>}
              </div>
            </div>
          ) : washing && washPlay ? (
            /* Washing: this play's own transport. */
            <div style={{ ...box, borderColor: UI_GOLD, background: "#fffaf0" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ ...head, color: "#8a5a00", flex: 1 }}>4 · Washing play {playNo[washPlay.id]} on the {segLabel(washing.seg)} graphic</div>
                <button type="button" style={btn(true)} onClick={() => { const back = washing.back; draftRef.current = null; setWashing(null); setMsg(washPlay.keys.length ? `Play ${playNo[washPlay.id]} washed — saved to the play.` : ""); if (back) openFx(back.seg, back.index); }}>{washing.back ? "Done · back to the play" : "Done"}</button>
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>{playLine(washPlay)}{washPlay.label ? ` · ${washPlay.label}` : ""}</div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <button type="button" style={btn(true)} onClick={toggleWash}>{washPlaying ? "❚❚ Pause" : "▶ Play"}</button>
                <button type="button" style={btn(false)} onClick={() => washSeek(washR.in)}>↺ Start</button>
                {washItem && <button type="button" style={mini} onClick={() => washMore("in")} title="Add the 5 seconds of film before it (this video only)">◀ +5 s</button>}
                <div style={{ position: "relative", flex: 1, display: "flex", alignItems: "center" }}>
                  <input type="range" min={washR.in} max={washR.out} step={0.01} value={clamp(washT, washR.in, washR.out)} onChange={(e) => washSeek(Number(e.target.value))} style={{ flex: 1 }} />
                  {/* The cuts (and one being marked), shaded on the play's timeline. */}
                  {[...washCuts, ...(cutFrom != null ? [{ id: "draft", at: Math.min(cutFrom, washT), to: Math.max(cutFrom, washT) }] : [])].map((k) => (
                    <div key={`cut-${k.id}`} style={{ position: "absolute", left: `${clamp((k.at - washR.in) / Math.max(0.01, washR.out - washR.in), 0, 1) * 100}%`, width: `${clamp((k.to - k.at) / Math.max(0.01, washR.out - washR.in), 0, 1) * 100}%`, top: 2, bottom: 2, background: k.id === "draft" ? "rgba(165,42,30,0.25)" : "repeating-linear-gradient(135deg, rgba(165,42,30,0.55) 0 4px, rgba(165,42,30,0.2) 4px 8px)", borderRadius: 3, pointerEvents: "none" }} />
                  ))}
                  {/* The keyframes on the play's timeline (click one to go to it). */}
                  {washPlay.keyed && washPlay.keys.map((k, i) => (
                    <button key={i} type="button" title={`Keyframe · ${clock(Math.max(0, k.t - washR.in))} · ${k.z.toFixed(2)}×`} onClick={() => washSeek(k.t)}
                      style={{ position: "absolute", left: `calc(${(clamp((k.t - washR.in) / Math.max(0.01, washR.out - washR.in), 0, 1)) * 100}% - 6px)`, top: -12, width: 12, height: 12, padding: 0, border: "none", background: Math.abs(k.t - washT) <= 0.1 ? UI_GOLD : "#8a5a00", transform: "rotate(45deg)", cursor: "pointer" }} />
                  ))}
                </div>
                {washItem && <button type="button" style={mini} onClick={() => washMore("out")} title="Add the 5 seconds of film after it (this video only)">+5 s ▶</button>}
                <span style={{ fontSize: 12, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{clock(Math.max(0, washT - washR.in))} / {clock(washR.out - washR.in)}</span>
                <button type="button" style={btn(false)} onClick={keyHere} title="A keyframe at the playhead from what's on screen (key: Q)">◆ Keyframe (Q)</button>
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
                {washPlay.keyed
                  ? "Keyframing on: move the playhead, then zoom / pan — a keyframe lands there by itself (on a keyframe, it changes that one), or press Q to key what's on screen. The view moves smoothly between keyframes."
                  : "Scroll to zoom, drag to pan — that framing holds the whole play. Want it to move? Press Q to start keyframing here, then move the playhead and reframe (like Premiere)."}
                {" "}Saved to the play itself: the Film Manager, the Viewer and every later video use it.
              </div>
              {/* ✂ Cut — combine camera angles (this video only). */}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", padding: "6px 8px", borderRadius: 6, background: "#fff", border: "1px solid #e3d3b0" }}>
                <span style={{ fontSize: 12, fontWeight: 900, color: "#a52a1e" }}>✂ Cut</span>
                {!washItem ? (
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Cuts are for one video: open the play from the timeline (its editor → Wash) to cut between angles.</span>
                ) : cutFrom == null ? (
                  <>
                    <button type="button" style={{ ...mini, color: "#a52a1e", borderColor: "#e8b4ad" }} onClick={() => { const fv = filmRef.current; if (fv) { fv.pause(); setWashPlaying(false); setCutFrom(Math.round(ft(fv) * 100) / 100); } }} title="Where the first angle ends (key: X)">Cut from here (X)</button>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Combine angles: stop where the first angle should end, Cut from here, move to where the other angle starts, …to here. Need more film? ◀ +5 s / +5 s ▶ add the next 5 seconds either side.</span>
                  </>
                ) : (
                  <>
                    <span style={{ fontSize: 11, fontWeight: 800, color: "#5b6b84", fontVariantNumeric: "tabular-nums" }}>from {clock(Math.max(0, cutFrom - washR.in))} — now move to where the other angle starts</span>
                    <button type="button" style={{ ...mini, background: "#a52a1e", borderColor: "#a52a1e", color: "#fff" }} onClick={() => { const fv = filmRef.current; if (fv) addCut(cutFrom, ft(fv)); }} title="Cut out everything between (key: X)">…to here ✂ (X)</button>
                    <button type="button" style={mini} onClick={() => setCutFrom(null)}>Cancel</button>
                  </>
                )}
                {washCuts.map((k) => (
                  <span key={k.id} style={{ display: "inline-flex", gap: 4, alignItems: "center", border: "1px solid #e8b4ad", borderRadius: 999, padding: "1px 8px", fontSize: 11, fontWeight: 800, background: "#fff6f5", fontVariantNumeric: "tabular-nums" }}>
                    <button type="button" style={{ border: "none", background: "none", cursor: "pointer", fontWeight: 800, padding: 0 }} onClick={() => washSeek(Math.max(washR.in, k.at - 1))} title="Watch it from just before the cut">✂ {clock(Math.max(0, k.at - washR.in))} → {clock(Math.max(0, k.to - washR.in))} · {(k.to - k.at).toFixed(1)}s out</button>
                    <button type="button" style={{ border: "none", background: "none", cursor: "pointer", color: "#a52a1e", padding: 0 }} onClick={() => dropCut(k.id)} title="Take the cut out">✕</button>
                  </span>
                ))}
              </div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                {washPlay.keys.map((k, i) => (
                  <span key={i} style={{ display: "inline-flex", gap: 4, alignItems: "center", border: "1px solid #e3d3b0", borderRadius: 999, padding: "1px 8px", fontSize: 11, fontWeight: 800, background: "#fff" }}>
                    <button type="button" style={{ border: "none", background: "none", cursor: "pointer", fontWeight: 800, padding: 0 }} onClick={() => washSeek(k.t)}>{washPlay.keyed ? `◆ ${clock(Math.max(0, k.t - washPlay.in))}` : "Whole play"} · {k.z.toFixed(2)}×</button>
                    <button type="button" style={{ border: "none", background: "none", cursor: "pointer", color: "#a52a1e", padding: 0 }} onClick={() => saveWash(washPlay, washPlay.keys.filter((_, j) => j !== i))}>✕</button>
                  </span>
                ))}
                {!washPlay.keys.length && <span style={{ fontSize: 11, fontWeight: 800, color: UNWASHED }}>No keyframes yet — full size.</span>}
                {washPlay.keys.length > 0 && <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => { if (window.confirm("Clear this play's wash (for every video)?")) saveWash(washPlay, []); }}>Clear the wash</button>}
              </div>
            </div>
          ) : null}
    </>
  );
  return (
    <div ref={rootRef} style={{ display: "grid", gap: 12, position: "relative", ...(spread ? { width: spread.width, marginLeft: spread.left } : null) }}>
      {popOpen && tab === "plays" && (
        <PopWindow name="wd-breakdown-edit" title={`${bd.first} ${bd.last} · Edit`} onWin={setPopWin} onClose={() => setPopOpen(false)}>
          <div style={{ display: "grid", gap: 8, padding: 10 }}>{editBlock}</div>
        </PopWindow>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontSize: 18, fontWeight: 900, color: "#1d2433" }}>Edit · {bd.first} {bd.last}</div>
        <div style={{ display: "flex", gap: 4, padding: 3, borderRadius: 10, background: "#eef2f7" }}>
          {TABS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => { if (k === "script" || k === "record") { faceRef.current?.pause(); setPlaying(false); } if (k === "record") setRecSeen(true); setTab(k); }}
              style={{ border: "none", borderRadius: 8, padding: "6px 14px", fontWeight: 900, fontSize: 13, cursor: "pointer", background: tab === k ? UI_BLUE : "transparent", color: tab === k ? "#fff" : "#1d2433" }}>{l}</button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        {tab === "plays" && <button type="button" style={btn(popOpen)} onClick={() => setPopOpen((x) => !x)} title="The preview, the play editor and the timeline in their own window">{popOpen ? "Close the pop-out" : "Editor pop-out ↗"}</button>}
        <button type="button" style={btn(refOpen)} onClick={() => setRefOpen((o) => !o)} title="His stats and his team in their own window — keep it beside the script">{refOpen ? "Close pop-out" : "Stats pop-out ↗"}</button>
        {onClose && <button type="button" style={btn(false)} onClick={onClose}>Back to the graphics</button>}
        {refOpen && <ReferencePopout bd={bd} statOpts={statOpts} players={players} onClose={(why) => { setRefOpen(false); if (why === "blocked") setMsg("The browser blocked the pop-out — allow pop-ups for this site."); }} />}
      </div>

      {tab === "script" && <ScriptEditor onPopout={() => setRefOpen(true)} popoutOpen={refOpen} bd={bd} segs={segs} times={{ ...times, ...(bd.times || {}) }} recorded={clips.length ? recorded : null} gradeText={gradeText} reference={scriptReference} />}

      {/* Record: its own page (kept mounted once opened — the camera stays warm, a take keeps going). */}
      {recSeen && (
        <div style={{ display: tab === "record" ? "block" : "none" }}>
          <FaceRecorder bd={bd} drop={scriptDrop} access={access} onAllowFolder={allowFolder} parts={scriptPartsList} text={scriptTxt || {}}
            active={tab === "record"} redoReq={redoReq} onRecording={setRecOn} liveOpen={liveOpen} onOpenEditor={() => setLiveOpen(true)} />
        </div>
      )}
      {liveOpen && (
        <LiveEditor faceOnly drop={scriptDrop} who={who} recording={recOn} onRerecord={rerecord} chapters={liveChapters}
          onClose={(why) => { setLiveOpen(false); if (why === "blocked") setMsg("The pop-up was blocked — allow pop-ups for this site, then ✂ Live Editor again."); }} />
      )}

      <div style={{ display: tab === "script" || tab === "record" ? "none" : "grid", gap: 12 }}>
      {tab === "plays" && (
        <div style={box}>
          <div style={head}>Film · his plays from the Film Manager</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
            {raw === null ? "Loading his plays…" : !plays.length ? "No plays of his in the Film Manager yet — cut or import them there (Import from Premiere)."
              : <>{plays.length} plays · <b style={{ color: WASHED }}>{washedCount} washed</b> · <b style={{ color: UNWASHED }}>{plays.length - washedCount} not washed</b></>}
          </div>
          {est && (
            <div style={{ fontSize: 12, fontWeight: 800, color: "#6d28d9", background: "#f5f0ff", border: "1px solid #e6dcfb", borderRadius: 8, padding: "6px 10px" }}>
              No face cam yet — the sections are timed from the script ({clock(duration).replace(/\.\d$/, "")} at 150 words a minute{segKeys.some((k) => !estSecs[k].scripted) ? `; ${segKeys.filter((k) => !estSecs[k].scripted).map(segLabel).join(", ")} not scripted yet, so their usual length` : ""}).
              Put in as many plays as you like — what runs over is shaded. Once the face cam is in, set the sections and the plays fall in place.
            </div>
          )}
          {cloud && <div style={{ fontSize: 11, fontWeight: 700, color: cloud === "cloud" ? "#15803d" : "#b7791f" }}>{cloud === "cloud" ? "Plays saved to the cloud — they'll be here on any computer." : "Plays saved on this computer only — the cloud refused (deploy the Firestore rules)."}</div>}
          {access !== "granted" ? (
            <button type="button" style={{ ...btn(true), justifySelf: "start" }} onClick={allowFolder}>{root ? `Allow the film folder (${root.name})` : "Choose the film folder"}</button>
          ) : (
            <div style={{ fontSize: 12, fontWeight: 700, color: missing.length ? "#a52a1e" : "#15803d" }}>
              Film folder: {root?.name} · {Object.values(files).filter(Boolean).length} of {gameIds ? gameIds.split("|").length : 0} games found{missing.length ? ` · ${missing.length} used here not found` : ""}
            </div>
          )}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: tab === "plays" ? "minmax(300px, 380px) minmax(0, 1fr) 380px" : "minmax(0, 1fr) 380px", gap: 12, alignItems: "start" }}>
        {/* His plays: the left column (user, 2026-12-08: "it is supposed to be on the left"). */}
        {tab === "plays" && (
          <div style={{ position: "sticky", top: 8, maxHeight: "calc(100vh - 16px)", overflowY: "auto", display: "grid", gap: 8, alignContent: "start" }}>{hisPlaysBox}</div>
        )}
        {/* Preview + transport + timeline */}
        <div style={{ display: "grid", gap: 8 }}>
          <video ref={trimRef} muted playsInline preload="auto" style={{ display: "none" }} />
          <video ref={filmA} muted playsInline preload="auto" style={{ display: "none" }} />
          <video ref={filmB} muted playsInline preload="auto" style={{ display: "none" }} />
          {popOpen && tab === "plays" ? (
            <div style={{ ...box, fontSize: 13, fontWeight: 800, color: "#5b6b84" }}>
              The preview, the play editor and the timeline are in the pop-out window.
              <button type="button" style={{ ...btn(false), justifySelf: "start" }} onClick={() => { setPopOpen(false); }}>Bring them back here</button>
            </div>
          ) : editBlock}

          {/* Export */}
          <div style={{ ...box, gridTemplateColumns: "1fr auto", alignItems: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
              {prog ? `${prog.status}` : `5 · Export: ${res === "4K" ? "4K (2160p)" : "1080p"} · ${fps} fps · H.264 ${res === "4K" ? (fps > 30 ? 60 : 45) : EXPORT.videoBitrate / 1e6} Mbps + AAC, rendered on this computer and saved where you choose. Washed plays export washed.`}
              {prog && <div style={{ height: 6, background: "#eef2f7", borderRadius: 3, marginTop: 6 }}><div style={{ height: 6, width: `${(prog.i / prog.n) * 100}%`, background: UI_BLUE, borderRadius: 3 }} /></div>}
            </div>
            {prog ? <button type="button" style={btn(false)} onClick={() => { cancelRef.current = true; }}>Cancel</button>
              : (
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <div style={{ display: "flex", gap: 2, padding: 2, borderRadius: 8, background: "#eef2f7" }} title="4K: the graphics drawn at twice the detail (sharp on YouTube, which also gives 4K uploads its better encode). Takes longer and makes a bigger file. 1080 is quicker.">
                    {RES_CHOICES.map((r) => (
                      <button key={r} type="button" onClick={() => { setExportRes(r); setRes(r); }}
                        style={{ border: "none", borderRadius: 6, padding: "5px 9px", fontSize: 11, fontWeight: 900, cursor: "pointer", background: res === r ? UI_BLUE : "transparent", color: res === r ? "#fff" : "#5b6b84" }}>{r === "4K" ? "4K" : "1080p"}</button>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 2, padding: 2, borderRadius: 8, background: "#eef2f7" }} title="Frames a second — 60 is smoother (the graphics, 60 fps film); 30 exports about twice as fast. The Record page's camera asks for the same.">
                    {FPS_CHOICES.map((f) => (
                      <button key={f} type="button" onClick={() => { setExportFps(f); setFps(f); }}
                        style={{ border: "none", borderRadius: 6, padding: "5px 9px", fontSize: 11, fontWeight: 900, cursor: "pointer", background: fps === f ? UI_BLUE : "transparent", color: fps === f ? "#fff" : "#5b6b84" }}>{f} fps</button>
                    ))}
                  </div>
                  <button type="button" style={btn(true)} onClick={doExport} disabled={!faceReady || !marks} title={faceReady ? "" : "Record the face cam first"}>Export MP4</button>
                </div>
              )}
          </div>
          {msg && <div style={{ fontSize: 13, fontWeight: 800, color: "#1d2433" }}>{msg}</div>}
          {tab === "plays" && (
            <EditPerformance draftId={saveId} who={`${bd.first || ""} ${bd.last || ""}`.trim()} liveLog={liveLog} onSeek={(s2) => seek(s2)}
              kind={bd.mode || "draft"} kindLabel={(bd.mode || "draft") === "draft" ? "Draft Breakdowns" : "videos like this"} onSaveLog={() => saveEditLog({ from: "studio" })} />
          )}
        </div>

        {/* Face cam tab: the takes, the sections. Plays tab: plays in sections, his plays.
            Its own scroll (user, 2026-12-08: "the right section needs to be scrollable"). */}
        <div style={{ display: "grid", gap: 10, alignContent: "start", position: "sticky", top: 8, maxHeight: "calc(100vh - 16px)", overflowY: "auto", paddingRight: 4 }}>
          {tab === "facecam" && (
          <div style={{ ...box, border: dropOver ? "1px dashed #0e7490" : "1px solid #e3e8ef", background: dropOver ? "#f0fafc" : "#fff" }}
            onDragOver={(e) => { e.preventDefault(); setDropOver(true); }} onDragLeave={() => setDropOver(false)} onDrop={onDrop}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ ...head, flex: 1 }}>1 · Face cam takes · {clock(duration)}</div>
              <button type="button" style={{ ...mini, background: "#0e7490", borderColor: "#0e7490", color: "#fff" }} onClick={() => setLiveOpen(true)} title="The Live Editor pop-out — the takes recorded on the Record page (trim, split, order)">✂ Live Editor</button>
              <button type="button" style={{ ...mini, background: UI_BLUE, borderColor: UI_BLUE, color: "#fff" }} onClick={pickTakes}>+ Add takes</button>
              <input id="wd-facecam-input" type="file" multiple accept="video/mp4,video/*" style={{ display: "none" }}
                onChange={(e) => { addTakes([...(e.target.files || [])].map((file) => ({ file, handle: null }))); e.target.value = ""; }} />
            </div>
            {!clips.length && (
              <div style={{ padding: "22px 10px", textAlign: "center", border: "2px dashed #cfd7e3", borderRadius: 10, fontSize: 13, fontWeight: 800, color: "#5b6b84" }}>
                Drop your face cam takes here (MP4s)<div style={{ fontSize: 11, fontWeight: 700, color: "#9aa5b5", marginTop: 4 }}>They play back to back in name order — drag the order with ↑ ↓, trim each one.</div>
              </div>
            )}
            {askCount > 0 && <button type="button" style={{ ...btn(true), justifySelf: "start" }} onClick={reopenTakes}>Open last time's takes ({askCount})</button>}
            {spans.map((c, i) => {
              const f = faceFiles[c.fileId];
              const starts = sectionsIn(c, i);
              return (
                <div key={c.id} onClick={() => setSelClip(c.id)} style={{ cursor: "pointer", display: "grid", gap: 4, padding: 6, borderRadius: 6, background: selClip === c.id ? "#fff6e3" : "#f6f8fb", borderLeft: `4px solid ${!f?.url ? "#e8a39c" : i % 2 ? "#0e7490" : "#14a3c2"}` }}>
                  <div style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 800 }}>
                    <button type="button" style={{ ...mini, border: "none", background: "none", color: UI_BLUE }} onClick={() => seek(c.start)} title="Jump to it">▶</button>
                    <span style={{ fontWeight: 900, color: "#7a8597" }}>{i + 1}</span>
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={c.name}>{c.name}</span>
                    <span style={{ color: "#5b6b84", fontVariantNumeric: "tabular-nums" }}>{clock(c.end - c.start)}</span>
                    <button type="button" style={mini} onClick={() => moveClip(c.id, -1)}>↑</button>
                    <button type="button" style={mini} onClick={() => moveClip(c.id, 1)}>↓</button>
                    <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => removeClip(c.id)} title="Take it out">✕</button>
                  </div>
                  <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap", fontSize: 10, fontWeight: 800, color: "#7a8597" }}>
                    {f?.url ? (
                      <span style={{ color: "#15803d" }}>ready</span>
                    ) : f?.ask ? <span style={{ color: "#b7791f" }}>needs a click to open ↑</span>
                      : <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => relinkTake(c.fileId)}>File not found — find it</button>}
                    <span style={{ fontVariantNumeric: "tabular-nums" }}>{clock(c.in)}–{clock(c.out)}{c.in > 0.05 || c.out < c.dur - 0.05 ? " (trimmed)" : ""}</span>
                    <span style={{ flex: 1 }} />
                    {starts.map((k) => <span key={k} style={{ color: "#fff", background: SEG_COLORS[segKeys.indexOf(k) % SEG_COLORS.length], borderRadius: 3, padding: "0 5px", textTransform: "uppercase" }}>{segLabel(k)}</span>)}
                    {i > 0 && marks && (
                      <select value="" style={{ ...field, padding: "1px 4px", fontSize: 10 }} onChange={(e) => startSectionAt(e.target.value, c.id)} title="A section starts at the top of this take">
                        <option value="">Starts…</option>
                        {order.filter((o) => !o.reveal).map((o) => <option key={o.id} value={o.id}>{segLabel(o.seg)}</option>)}
                      </select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          )}
          {tab === "facecam" && (
          <div style={box}>
            <div style={head}>2 · Sections — when each starts</div>
            {(!marks || est) && <div style={{ fontSize: 12, color: "#7a8597", fontWeight: 700 }}>Add your face cam takes first.{est ? " (Until then the Plays tab times the sections from the script.)" : ""}</div>}
            {marks && !est && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 800 }}><span style={{ textTransform: "uppercase" }}>{segs[0].label}</span><span>0:00.0</span></div>
                {order.map((o) => (
                  <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 800, paddingLeft: o.reveal ? 14 : 0, color: o.reveal ? "#5b6b84" : "#1d2433" }}>
                    <span style={{ flex: 1, textTransform: "uppercase" }}>{o.reveal ? `↳ Reveal ${o.reveal}` : segLabel(o.seg)}</span>
                    {pins[o.id] == null ? (
                      <>
                        <span style={{ fontSize: 11, fontWeight: 800, color: "#9aa5b5" }}>{o.reveal && marks?.[o.id] != null ? `auto ${clock(marks[o.id])}` : "not pinned"}</span>
                        <button type="button" style={{ ...mini, background: UI_BLUE, border: `1px solid ${UI_BLUE}`, color: "#fff" }} onClick={() => setMark(o.id, faceRef.current?.currentTime ?? t)} title="This section starts at the playhead">📍 Pin here</button>
                      </>
                    ) : (
                      <>
                        <button type="button" style={mini} onClick={() => setMark(o.id, pins[o.id] - 0.5)}>−½</button>
                        <button type="button" style={{ ...mini, minWidth: 56, fontVariantNumeric: "tabular-nums" }} onClick={() => seek(pins[o.id])} title="Jump here">{clock(pins[o.id])}</button>
                        <button type="button" style={mini} onClick={() => setMark(o.id, pins[o.id] + 0.5)}>+½</button>
                        <button type="button" style={mini} onClick={() => setMark(o.id, faceRef.current?.currentTime ?? t)} title="Move it to the playhead">Here</button>
                        <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => unpin(o.id)} title="Unpin">✕</button>
                      </>
                    )}
                  </div>
                ))}
                <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Nothing is placed for you: play it and tap M (or 📍 Pin here) where each section begins — the graphic changes right there. Drag a pin on the timeline to move it, or start a section at a take (Starts… on the take). Unpinned sections aren't in the video.</div>
                {clips.some((c) => c.live) && <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={() => { if (window.confirm("Put every section back where its recorded parts start? Sections moved by hand go back too.")) resyncSections(); }} title="Each section starts where its first recorded part does (the Live Editor's order)">↺ Sections from the takes</button>}
                <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={() => navigator.clipboard?.writeText(chaptersText(segs.filter((x, i) => i === 0 || (pins[x.key] != null && !x.sub)), marks)).then(() => setMsg("YouTube chapters copied."))}>Copy YouTube chapters</button>
              </>
            )}
          </div>
          )}
          {tab === "facecam" && barLook && (
          <div style={box}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ ...head, flex: 1 }}>3 · Progress bar</div>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 800, color: "#33415a" }} title="A game-style progress bar along the bottom (in place of the tracker and the logo)">
                <input type="checkbox" checked={barOn} onChange={(e) => setBarOn(e.target.checked)} /> On
              </label>
            </div>
            {barOn && segs.map((s, i) => {
              const inBar = barChapters.some((c) => c.id === s.key);
              const extras = [
                ...(barLook.logos || []).map((l) => ({ spec: `img:${l.url}`, label: l.label })),
              ];
              return (
                <div key={s.key} style={{ display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, opacity: inBar ? 1 : 0.5 }}>
                    <FeatureStar on={featured === s.key} onClick={() => setFeaturedPick(s.key)} />
                    <IconButton spec={barIconMap[s.key] || ""} fallback={String(i + 1)} open={iconFor === s.key} onClick={() => setIconFor((x) => (x === s.key ? null : s.key))} />
                    <span style={{ flex: 1, fontSize: 12, fontWeight: 900, color: "#1d2433", textTransform: "uppercase" }}>{s.label}</span>
                    {!inBar && <span style={{ fontSize: 10, fontWeight: 800, color: "#9aa5b5" }}>not pinned</span>}
                    {featured === s.key && <span style={{ fontSize: 10, fontWeight: 900, color: "#b7791f" }}>FEATURED</span>}
                  </div>
                  {iconFor === s.key && (
                    <IconPicker value={barIcons[s.key]} extras={extras} onClose={() => setIconFor(null)}
                      onPick={(v) => setBarIcons((m) => { const x = { ...m }; if (v == null) delete x[s.key]; else x[s.key] = v; return x; })} />
                  )}
                </div>
              );
            })}
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>★ = the featured section — the one this video sells: its stretch of the bar shimmers ahead of time, its badge wears a crown, and reaching it bursts. {bd.mode === "portal" ? "The new school's logo is in the icons." : bd.mode === "reaction" ? "The NFL team's logo is in the icons." : "Strength / weakness icons are drawn (no emoji)."}</div>
          </div>
          )}
          {tab === "plays" && (<>
          {reveals > 0 && marks && (
            <div style={box}>
              <div style={head}>{scratchReveals ? "Graphics · when each one is scratched" : verdictSteps.length < reveals ? "Graphics · accolades + the verdict's reveals" : "Graphics · the verdict's reveals"}</div>
              {revealIds.map((id, i) => (
                <div key={id} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 800 }}>
                  <span style={{ color: UI_GOLD }}>◆</span>
                  <span style={{ flex: 1, textTransform: "uppercase" }}>{revealName(revealSteps[i])}</span>
                  {revealAuto[id] && <span style={{ fontSize: 10, fontWeight: 900, color: "#9aa5b5" }}>AUTO</span>}
                  <button type="button" style={mini} onClick={() => setReveal(id, marks[id] - 0.5)}>−½</button>
                  <button type="button" style={{ ...mini, minWidth: 56, fontVariantNumeric: "tabular-nums" }} onClick={() => seek(marks[id])} title="Jump here">{clock(marks[id])}</button>
                  <button type="button" style={mini} onClick={() => setReveal(id, marks[id] + 0.5)}>+½</button>
                  <button type="button" style={mini} onClick={() => setReveal(id, faceRef.current?.currentTime ?? t)} title="Reveal it at the playhead">Here</button>
                  {!revealAuto[id] && <button type="button" style={mini} onClick={() => unpin(id)} title={revealSeg(revealSteps[i]) !== "verdict" ? "Back to auto (10 s into its section)" : "Back to auto (spread through the verdict)"}>Auto</button>}
                </div>
              ))}
              {scratchReveals ? <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Until its ◆ the card sits covered (talk over it — the preamble); at the ◆ it's scratched off. Not timed = AUTO: 10 s into its section. Drag a ◆ on the timeline, or play to the moment and press Here.</div>
              : <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Not timed = AUTO: spread through the verdict after it comes in. Drag a ◆ on the timeline (or Here at the playhead) to set it; each stays inside the verdict, in order. Faint bars = how long each graphic takes to come in.{verdictSteps.length < reveals ? " Accolades: the background card turns into his accolades at its ◆ — not timed = AUTO, 10 s into the background." : ""}</div>}
            </div>
          )}

          <div style={box}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ ...head, flex: 1 }}>3 · Plays in each section</div>
              {bd.mode === "reaction" && <button type="button" style={{ ...mini, background: UI_BLUE, borderColor: UI_BLUE, color: "#fff" }} onClick={importDraft} title="His Draft Breakdown's plays, edits and tags — in place, with this video's branding">Use plays from his Draft Breakdown</button>}
              <button type="button" style={mini} onClick={autoFill} disabled={!plays.length || !marks}>Auto-fill</button>
            </div>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800 }}>
              <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> Loop plays when a section runs long
            </label>
            {filmSegs.map((k) => {
              const list = assign[k] || [];
              const f = segFilled(k);
              return (
                <div key={k} {...segDrop(k)} style={{ display: "grid", gap: 4, paddingTop: 6, borderTop: "1px solid #edf0f5", borderRadius: 8, outline: dragOverSeg === k ? `2px dashed ${UI_BLUE}` : "none", background: dragOverSeg === k ? "#eef5ff" : "transparent" }}>
                  <div style={{ display: "flex", fontSize: 12, fontWeight: 900, color: "#1d2433", gap: 6, alignItems: "center" }}>
                    <span style={{ flex: 1, textTransform: "uppercase" }}>{segLabel(k)}</span>
                    {marks && <span style={{ color: fitOf[k]?.over > 0.05 ? "#a52a1e" : f.len >= f.span || loop ? "#5b6b84" : "#b7791f" }}>{Math.round(f.len)}s of film / {Math.round(f.span)}s{est ? " est." : ""}{fitOf[k]?.over > 0.05 ? ` · +${fitOf[k].over.toFixed(1)}s over` : ""}</span>}
                  </div>
                  {!list.length && <div style={{ fontSize: 11, fontWeight: 700, color: "#9aa5b5" }}>No plays — add from his plays.</div>}
                  {tagsOn(k) && list.length > 0 && (() => {
                    // The tags this section shows, in order (back-to-back plays with the same one keep it up).
                    const runs = (assignFx[k] || []).map((x) => x.tagText).filter((t, j, a) => t && t !== a[j - 1]);
                    const none = (assignFx[k] || []).filter((x) => !x.tagText).length;
                    return (
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center", fontSize: 10, fontWeight: 900 }}>
                        <span style={{ color: "#7a8597" }}>ON THE FILM</span>
                        {runs.map((t, j) => <span key={j} style={{ color: "#fff", background: k === "weaknesses" ? "#d23c3c" : "#1e9e57", borderRadius: 3, padding: "1px 6px" }}>{k === "weaknesses" ? "✕" : "✓"} {t.toUpperCase()}</span>)}
                        {none > 0 && <span style={{ color: "#b7791f" }}>{none} play{none === 1 ? "" : "s"} untagged</span>}
                      </div>
                    );
                  })()}
                  {list.map((it, i) => {
                    const p = byId[it.play];
                    const ov = it.overlay || { kind: "none" };
                    if (!p) {
                      return (
                        <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11, fontWeight: 800, color: "#a52a1e", padding: 6, borderRadius: 6, background: "#fdf0ee" }}>
                          <span style={{ flex: 1 }}>{raw === null ? "Loading…" : "A play that's no longer in the Film Manager"}</span>
                          <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => remove(k, i)}>✕</button>
                        </div>
                      );
                    }
                    const washed = p.keys.length > 0;
                    return (
                      <div key={i} draggable onDragStart={(e) => startDrag(e, { seg: k, index: i })} onDragEnd={endDrag} title="Drag to another section (or onto the timeline)"
                        style={{ cursor: "grab", display: "grid", gap: 3, padding: 6, borderRadius: 6, background: spotFor?.seg === k && spotFor?.index === i ? "#fff8ea" : "#f6f8fb", borderLeft: `4px solid ${washed ? WASHED : UNWASHED}` }}>
                        <div style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 800 }}>
                          <button type="button" style={{ ...mini, border: "none", background: "none", color: UI_BLUE }} onClick={() => jumpToItem(k, i)} title="Jump to it">▶</button>
                          <span style={{ flex: 1, minWidth: 0 }} title={p.name}><PlayTag p={p} /></span>
                          <span style={{ color: "#7a8597" }}>{editLen(it).toFixed(1)}s{(it.fx || []).length ? ` · ✎${it.fx.length}` : ""}</span>
                          <button type="button" style={mini} onClick={() => move(k, i, -1)}>↑</button>
                          <button type="button" style={mini} onClick={() => move(k, i, 1)}>↓</button>
                          <button type="button" style={mini} onClick={() => setAsidePlay(k, i)} title="Out of the video — kept below to bring back">Set aside</button>
                          <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => remove(k, i)}>✕</button>
                        </div>
                        <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
                          <WashButton washed={washed} onClick={() => startWash(p.id, k)} />
                          <button type="button" style={{ ...mini, flexShrink: 0, fontWeight: 900, ...(preview?.id === p.id ? { background: UI_BLUE, borderColor: UI_BLUE, color: "#fff" } : {}) }} onClick={() => (preview?.id === p.id ? stopPreview() : startPreview(p.id, k, { in: it.in, out: it.out }))} title="Play it in the preview, in the section's film window">{preview?.id === p.id ? "■ Stop" : "▶ Preview"}</button>
                          <select value={ov.kind} style={{ ...field, padding: "2px 5px", fontSize: 11 }} onChange={(e) => editItem(k, i, (x) => ({ ...x, overlay: { ...(x.overlay || {}), kind: e.target.value } }))}>
                            {OVERLAYS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                          </select>
                          {ov.kind === "result" && (
                            <select value={ov.preset || "TOUCHDOWN"} style={{ ...field, padding: "2px 5px", fontSize: 11 }} onChange={(e) => editItem(k, i, (x) => ({ ...x, overlay: { ...x.overlay, preset: e.target.value } }))}>
                              {RESULT_PRESETS.map(([g, l]) => <optgroup key={g} label={g}>{l.map((r) => <option key={r} value={r}>{r}</option>)}</optgroup>)}
                            </select>
                          )}
                          {(ov.kind === "scoutcard" || ov.kind === "playerid") && (
                            <button type="button" style={{ ...mini, color: ov.spot ? "#15803d" : UI_GOLD }} title="Click the player on the preview"
                              onClick={() => { jumpToItem(k, i); faceRef.current?.pause(); setPlaying(false); setSpotFor({ seg: k, index: i }); }}>{ov.spot ? "Spot ✓" : "Spot"}</button>
                          )}
                          {ov.kind !== "none" && <span style={{ fontSize: 10, color: "#7a8597", fontWeight: 700 }}>{ov.kind === "result" ? "at its end" : "at its start"} · {ASSET_SECONDS[ov.kind]}s</span>}
                        </div>
                        {/* The strength / weakness on the film, bottom left, while it runs (user, 2026-12-07: they're
                            off the side panel now — set and managed right here, play by play). */}
                        {tagsOn(k) && <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>{tagPicker(k, i, (assignFx[k] || [])[i], p)}</div>}
                      </div>
                    );
                  })}
                  {(aside[k] || []).length > 0 && (
                    /* Set aside: out of the video, kept here to bring back (drag one back in, or ↩). */
                    <div style={{ display: "grid", gap: 3, padding: 6, borderRadius: 6, border: "1px dashed #cfd7e3", background: "#fafbfd" }}>
                      <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: 0.4, color: "#7a8597", textTransform: "uppercase" }}>Set aside · {aside[k].length}</div>
                      {aside[k].map((it, i) => {
                        const p = byId[it.play];
                        return (
                          <div key={i} draggable={!!p} onDragStart={(e) => startDrag(e, { aside: true, seg: k, index: i })} onDragEnd={endDrag} title="Drag back into a section or onto the timeline"
                            style={{ cursor: p ? "grab" : "default", display: "flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 800, opacity: 0.8 }}>
                            <span style={{ flex: 1, minWidth: 0 }}>{p ? <PlayTag p={p} /> : <span style={{ color: "#a52a1e" }}>{raw === null ? "Loading…" : "No longer in the Film Manager"}</span>}</span>
                            {p && <span style={{ color: "#7a8597" }}>{editLen(it).toFixed(1)}s</span>}
                            {p && <button type="button" style={mini} onClick={() => bringBack(k, i)} title="Back in, at the end of the section">↩ Bring back</button>}
                            <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => dropAside(k, i)} title="Drop it for good">✕</button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            <select value="" style={{ ...field, fontSize: 11 }} onChange={(e) => { if (e.target.value) setAssign((a) => ({ ...a, [e.target.value]: a[e.target.value] || [] })); }}>
              <option value="">Film in another section…</option>
              {segKeys.filter((k) => !filmSegs.includes(k) && !segOf(k).noFilm).map((k) => <option key={k} value={k}>{segLabel(k)}</option>)}
            </select>
          </div>

          </>)}
        </div>
      </div>
      </div>
    </div>
  );
}
