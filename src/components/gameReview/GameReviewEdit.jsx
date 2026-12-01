// src/components/gameReview/GameReviewEdit.jsx
//
// The Game Review package's EDIT (user, 2026-11-30: "make sure the graphic
// editor is set up to easily plug and play this live footage"). Nothing to
// find or import: it opens his folder in Live Drop (utils/film/liveDrop.js),
// takes the edit the Live Editor saved there (takes it hasn't seen go on the
// end), and plays it in the Game Review frame (utils/youtube/gameReviewFrame.js
// — the Draft Breakdown look, his school's colors by default): the film take
// in the film window, the face cam take in the face cam window, the panel
// showing the play on screen, the tracker the sections (Pick & order's markers). Export = the finished MP4 (one
// encode, exportMp4 — the face cam's mic is the sound), and the plays as
// YouTube chapters, into the package's description.
//
// ✂ Live Editor opens the same pop-out the studio has — trims and the order
// are the same edit, saved to the same file.
import { useEffect, useMemo, useRef, useState } from "react";
import useFilmRoot from "../../utils/film/useFilmRoot";
import { GR_FACE, GR_VID, drawFrame, ensureFrameFonts, frameImages, frameStateAt } from "../../utils/youtube/gameReviewFrame";
import { chapters as chaptersOf, playMarks, readSections, sectionMap } from "../../utils/film/liveEdit";
import { drawCover, exportMp4 } from "../../utils/studio/exportMp4";
import { useSchools } from "../DraftArchiveList";
import useLiveDrop from "./useLiveDrop";
import useEditPlayback from "./useEditPlayback";
import LiveEditor from "./LiveEditor";

const W = 1920;
const H = 1080;
const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const VID = GR_VID;
const FACE = GR_FACE;
const clock = (s) => { const t = Math.max(0, s || 0); return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`; };
const btn = (on = false, color = BLUE) => ({ border: `2px solid ${color}`, background: on ? color : "#fff", color: on ? (color === GOLD ? "#00264d" : "#fff") : color, borderRadius: 8, padding: "7px 14px", fontWeight: 900, fontSize: 13, cursor: "pointer" });
const card = { background: "#fff", border: "1px solid #e3e8ef", borderRadius: 10, padding: 12, display: "grid", gap: 8 };
const label = { fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#5b6b84" };
const STORE = (id) => `wd.grEdit.${id}`;

/** props: player (a players doc), frame (gameReviewFrame input), fileBase, onClose, onChapters(text). */
export default function GameReviewEdit({ player, frame, fileBase, onClose, onChapters }) {
  const lib = useFilmRoot();
  const who = useMemo(() => ({ key: `wd_${player.id}`, name: `${player.First || ""} ${player.Last || ""}`.trim(), wd: player.id }), [player]);
  const drop = useLiveDrop(lib, who, { create: false });
  const clips = useMemo(() => drop.edit?.clips || [], [drop.edit]);
  const pb = useEditPlayback({ clips, file: drop.file });
  const [editorOn, setEditorOn] = useState(false);
  const [msg, setMsg] = useState("");

  // ── The frame: one drawing a play (its panel) / section (its tracker), kept for a few ──
  const markers = useMemo(() => readSections(who.key), [who.key, drop.edit]); // eslint-disable-line react-hooks/exhaustive-deps
  // The plays inside the clips (a recording is one clip; its marks say when each play came up).
  const pmarks = useMemo(() => playMarks(clips), [clips]);
  const secOf = useMemo(() => sectionMap(pmarks.map((m) => m.playId), markers), [pmarks, markers]);
  const brands = useSchools([...new Set(pmarks.map((m) => m.opp).filter(Boolean))]);
  const logoOf = (opp) => brands[opp]?.LogoDark || brands[opp]?.Logo1 || "";
  const [imgs, setImgs] = useState(null);
  const logoKey = pmarks.map((m) => logoOf(m.opp)).join("|");
  useEffect(() => {
    let c = false;
    Promise.all([ensureFrameFonts(), frameImages([frame.logo, frame.wdLogo, ...(frame.games || []).map((g) => g.logo), ...pmarks.map((m) => logoOf(m.opp))])]).then(([, im]) => { if (!c) setImgs(im); });
    return () => { c = true; };
  }, [frame, logoKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const frames = useRef(new Map());
  useEffect(() => { frames.current = new Map(); }, [imgs, frame, clips]);
  // The frame at video time t (the play on screen then).
  const frameAt = (t) => {
    if (!imgs) return null;
    const st = frameStateAt(clips, t, logoOf);
    const k = JSON.stringify(st);
    let cv = frames.current.get(k);
    if (!cv) {
      cv = document.createElement("canvas");
      cv.width = W;
      cv.height = H;
      drawFrame(cv, frame, st, imgs);
      if (frames.current.size > 12) frames.current.delete(frames.current.keys().next().value);
      frames.current.set(k, cv);
    }
    return cv;
  };
  const outline = imgs ? true : null;

  // ── The preview: the frame drawn live from the two videos ──
  const cvRef = useRef(null);
  const live = useRef({});
  live.current = { hit: pb.hit, frameAt, tRef: pb.tRef };
  useEffect(() => {
    let id = 0;
    const draw = () => {
      id = requestAnimationFrame(draw);
      const cv = cvRef.current;
      if (!cv) return;
      const ctx = cv.getContext("2d");
      const { hit, frameAt: fa, tRef } = live.current;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      const f = pb.filmV.current;
      if (f?.readyState >= 2) drawCover(ctx, f, VID);
      const fc = pb.faceV.current;
      if (hit?.clip?.face && fc?.readyState >= 2) drawCover(ctx, fc, FACE);
      const ov = fa(tRef.current || 0);
      if (ov) ctx.drawImage(ov, 0, 0, W, H);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Chapters: one a play, into the package's description ──
  const chapterText = useMemo(() => chaptersOf(clips, secOf), [clips, secOf]);
  useEffect(() => { onChapters?.(clips.length > 1 ? chapterText : ""); }, [chapterText]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Export ──
  const [job, setJob] = useState(null); // { i, n, status } | { done } | { error }
  const cancel = useRef(false);
  async function doExport() {
    if (!clips.length || !outline) return;
    let handle;
    try {
      handle = await window.showSaveFilePicker({ suggestedName: `${fileBase || "game-review"}.mp4`, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] });
    } catch (e) { if (e.name !== "AbortError") setMsg(e.message); return; }
    cancel.current = false;
    setJob({ i: 0, n: 1, status: "Opening the takes…" });
    try {
      const tl = pb.tl;
      const names = [...new Set(tl.flatMap((c) => [c.film, c.face]).filter(Boolean))];
      const loaded = await Promise.all(names.map((n) => drop.file(n)));
      const files = Object.fromEntries(names.map((n, i) => [n, loaded[i]]));
      const gone = names.filter((n) => !files[n]);
      if (gone.length) throw new Error(`missing in Live Drop: ${gone.join(", ")}`);
      const layout = tl.map((c) => ({ ...c, src: { path: c.film } }));
      // The sound (and the face): each clip's face cam take — its film take when there's none.
      const faceClips = tl.map((c) => ({ file: files[c.face || c.film], in: c.in, out: c.out }));
      const writable = await handle.createWritable();
      const idxAt = (t) => { const i = tl.findIndex((x) => t < x.end); return i < 0 ? tl.length - 1 : i; };
      await exportMp4(writable, {
        duration: pb.total, faceClips, files, layout,
        // A clip with no face cam: its film take stands in for the sound; the window stays the frame's.
        boxesAt: (t) => ({ VID, FACE: tl[idxAt(t)]?.face ? FACE : { x: -8, y: -8, w: 4, h: 4 } }),
        overlayAt: async (t) => frameAt(t),
        onProgress: (p) => setJob(p), isCancelled: () => cancel.current,
      });
      setJob({ done: true });
    } catch (e) {
      setJob({ error: e.message === "cancelled" ? "Cancelled." : `Couldn't export: ${e.message}` });
    }
  }

  const status = lib.access !== "granted" ? (lib.gate ? "Connect / allow the film folder first" : "Opening the film folder…")
    : drop.takes === null ? "Reading Live Drop…"
      : !drop.dir ? `Nothing in Live Drop for ${who.name} yet — RECORD a take first.`
        : `Live Drop \\ ${drop.dir.name} · ${drop.takes.length} take${drop.takes.length === 1 ? "" : "s"} · ${clips.length} clip${clips.length === 1 ? "" : "s"} · ${clock(pb.total)}`;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={btn()} onClick={onClose} disabled={!!job && !job.done && !job.error}>← Package</button>
        <span style={{ fontSize: 18, fontWeight: 900, color: "#1d2433" }}>EDIT · {who.name}</span>
        <span style={{ fontSize: 12, fontWeight: 800, color: "#5b6b84" }}>{status}</span>
        <span style={{ flex: 1 }} />
        {lib.gate && <button type="button" style={btn(true)} onClick={lib.gate.go} title={lib.gate.hint}>{lib.gate.label}</button>}
        {drop.dir && !drop.write && <button type="button" style={btn(true, GOLD)} onClick={() => drop.open(true)} title="So trims and order changes save back to Live Drop">Allow Live Drop</button>}
        <button type="button" style={btn()} onClick={async () => { const d = await drop.open(false); if (d) drop.refresh(d); }} title="Pick up new takes from Live Drop">⟳ Pull from Live Drop</button>
        <button type="button" style={btn(editorOn, GOLD)} onClick={() => setEditorOn((x) => !x)} disabled={!drop.dir}>✂ Live Editor</button>
      </div>
      {editorOn && <LiveEditor drop={drop} who={who} recording={false} onClose={(why) => { setEditorOn(false); if (why === "blocked") setMsg("The pop-up was blocked — allow pop-ups for this site."); }} />}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 320px", gap: 14, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 8 }}>
          <canvas ref={cvRef} width={W} height={H} onClick={pb.toggle} style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 10, background: "#000", cursor: "pointer", display: "block" }} />
          {[0, 1].map((k) => <video key={`f${k}`} ref={pb.filmRefs[k]} playsInline style={{ display: "none" }} />)}
          {[0, 1].map((k) => <video key={`c${k}`} ref={pb.faceRefs[k]} playsInline style={{ display: "none" }} />)}
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button type="button" style={btn(true, GOLD)} onClick={pb.toggle} disabled={!clips.length}>{pb.playing ? "❚❚ Pause" : "▶ Play"}</button>
            <span style={{ fontWeight: 900, fontVariantNumeric: "tabular-nums", width: 130 }}>{clock(pb.T)} / {clock(pb.total)}</span>
            <input type="range" min={0} max={Math.max(0.1, pb.total)} step={0.05} value={Math.min(pb.T, pb.total)} onChange={(e) => pb.seekTo(Number(e.target.value))} style={{ flex: 1 }} disabled={!clips.length} />
          </div>
          {/* The plays, as a strip — click one to go there */}
          {clips.length > 0 && (
            <div style={{ display: "flex", height: 30, borderRadius: 6, overflow: "hidden", border: "1px solid #d5dce6" }}>
              {pb.tl.map((c, i) => (
                <button key={c.id} type="button" onClick={() => pb.seekTo(c.start)} title={`${i + 1} · ${c.kind === "hs" ? "HS" : c.opp} ${c.year} · ${clock(c.end - c.start)}`}
                  style={{ flex: `${Math.max(0.01, c.end - c.start)} 0 0`, minWidth: 3, border: "none", borderRight: "1px solid #fff", background: pb.hit?.i === i ? GOLD : i % 2 ? "#3a73c9" : BLUE, color: "#fff", fontSize: 11, fontWeight: 900, cursor: "pointer", overflow: "hidden", whiteSpace: "nowrap" }}>{i + 1}</button>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "grid", gap: 12 }}>
          <div style={card}>
            <span style={label}>Export</span>
            <button type="button" style={btn(true)} onClick={doExport} disabled={!clips.length || !outline || (job && !job.done && !job.error)}>⬇ Export MP4 (1080p)</button>
            {job && !job.done && !job.error && (
              <>
                <div style={{ height: 8, background: "#e3e8ef", borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${Math.round((100 * job.i) / Math.max(1, job.n))}%`, height: "100%", background: BLUE }} /></div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, fontWeight: 800, color: "#5b6b84" }}>{job.status}<button type="button" style={{ ...btn(), padding: "2px 8px", marginLeft: "auto" }} onClick={() => { cancel.current = true; }}>Cancel</button></div>
              </>
            )}
            {job?.done && <div style={{ fontSize: 12, fontWeight: 800, color: "#15803d" }}>Exported ✓</div>}
            {job?.error && <div style={{ fontSize: 12, fontWeight: 800, color: "#c0392b" }}>{job.error}</div>}
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>The frame (his school&apos;s colors) + his film + your face cam, your mic as the sound — one encode at 16 Mbps.</div>
          </div>
          <div style={card}>
            <span style={{ ...label, display: "flex" }}>Chapters <button type="button" style={{ marginLeft: "auto", border: "none", background: "none", color: BLUE, fontWeight: 900, cursor: "pointer", fontSize: 11 }} onClick={() => navigator.clipboard.writeText(chapterText).catch(() => {})}>Copy</button></span>
            <pre style={{ margin: 0, fontSize: 12, fontWeight: 700, whiteSpace: "pre-wrap", color: "#33415a", maxHeight: 220, overflowY: "auto" }}>{chapterText || "—"}</pre>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Also in the package&apos;s YouTube description.</div>
          </div>
          {(msg || drop.msg || lib.msg) && <div style={{ fontSize: 12, fontWeight: 800, color: "#c0392b" }}>{msg || drop.msg || lib.msg}</div>}
        </div>
      </div>
    </div>
  );
}
