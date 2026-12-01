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
import { FeatureStar, IconButton, IconPicker } from "../video/ChapterIcon";
import { defaultFeatured } from "../../utils/video/progressBar";
import { GR_FACE, GR_VID, INTRO_DEFAULT, OPEN_S, ZOOM_S, drawFrame, drawIntro, drawScrubber, ensureFrameFonts, frameImages, frameStateAt, HYPE_PIECES, PANEL, hypeBoxes, hypeFace, introFaceBox, introVidBox, loadCardPhoto } from "../../utils/youtube/gameReviewFrame";
import { loadDataImage, loadFeatureImage } from "../SocialMakerKit";
import { savedReviewThumb, thumbLayers } from "../../utils/youtube/thumbOpen";
import { hsFileOf, hsFor, loadHs } from "../../utils/film/hsFilm";
import { localFontCss } from "../../utils/youtube/localFonts";
import { LocalFontsNotice } from "../GameReviewControls";
import { chapterAt, chapterList, chaptersText, playMarks, readSections, sectionMap } from "../../utils/film/liveEdit";
import { drawCover, exportMp4 } from "../../utils/studio/exportMp4";
import { useSchools } from "../DraftArchiveList";
import useLiveDrop from "./useLiveDrop";
import useEditPlayback from "./useEditPlayback";
import LiveEditor from "./LiveEditor";
import EditPerformance from "./EditPerformance";
import { doc as fsDoc, setDoc as fsSet } from "firebase/firestore";
import { db } from "../../firebase";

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
// His HS tape, read frame by frame for the export (mediabunny). at(h) — h = hsAt(t): { key, a, b, ft }
// (the piece of the file being played, a..b, and the moment in it) → that frame. A new piece opens its own run.
async function hsReader(file) {
  const MB = await import("mediabunny");
  const input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) return null;
  const sink = new MB.CanvasSink(track, { poolSize: 3 });
  let key = null;
  let it = null;
  let cur = null;
  let nxt = null;
  let done = false;
  const pull = async () => { const r = await it.next(); if (r.done) { done = true; nxt = null; } else nxt = r.value; };
  return {
    async at(h) {
      if (h.key !== key) { await it?.return?.().catch(() => {}); key = h.key; it = sink.canvases(h.a, h.b); cur = null; nxt = null; done = false; }
      if (!nxt && !done) await pull();
      while (nxt && nxt.timestamp <= h.ft) { cur = nxt; await pull(); } // eslint-disable-line no-await-in-loop
      return cur?.canvas || nxt?.canvas || null;
    },
    close: () => it?.return?.().catch(() => {}),
  };
}

// The side panel's switch on at t: { panel, prev (the one before, while it's sliding over), p (0–1) }.
const SWAP_S = 0.8;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
function sideAt(sides, t) {
  const list = [...(sides || [])].sort((a, b) => a.t - b.t);
  let i = -1;
  list.forEach((s, k) => { if (s.t <= t + 1e-6) i = k; });
  if (i < 0) return { panel: list[0]?.panel || "games", prev: null, p: 1 };
  const p = i > 0 ? clamp01((t - list[i].t) / SWAP_S) : 1;
  const prev = i > 0 && list[i - 1].panel !== list[i].panel ? list[i - 1].panel : null;
  return { panel: list[i].panel, prev, p: Math.round(p * 30) / 30 };
}

// The HS tape cutter (user, 2026-12-01: "let me make cuts to the high school film"): play his
// tape, [ In / Out ] marks a cut, the cuts play in order under the open (looping if they run short).
const mmss = (s) => { const t = Math.max(0, s || 0); return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`; };
function HsCutter({ url, cuts, setCuts, tapeLen, onFit }) {
  const v = useRef(null);
  const [now, setNow] = useState(0);
  const [mark, setMark] = useState(null); // the In waiting for its Out
  const total = cuts.reduce((s, c) => s + (c.out - c.in), 0);
  const addOut = () => {
    const out = v.current?.currentTime || 0;
    if (mark == null || out - mark < 0.3) return;
    setCuts([...cuts, { in: Math.round(mark * 10) / 10, out: Math.round(out * 10) / 10 }]);
    setMark(null);
  };
  const go = (c) => { const x = v.current; if (!x) return; x.currentTime = c.in; x.play().catch(() => {}); };
  const mv = (i, d) => { const j = i + d; if (j < 0 || j >= cuts.length) return; const n = [...cuts]; [n[i], n[j]] = [n[j], n[i]]; setCuts(n); };
  useEffect(() => {
    const x = v.current;
    if (!x) return undefined;
    const on = () => setNow(x.currentTime);
    x.addEventListener("timeupdate", on);
    return () => x.removeEventListener("timeupdate", on);
  }, [url]);
  // Keys while the cutter has the pointer's attention: I / O.
  const onKey = (e) => {
    if (e.key === "i" || e.key === "I") { e.preventDefault(); setMark(v.current?.currentTime || 0); }
    if (e.key === "o" || e.key === "O") { e.preventDefault(); addOut(); }
  };
  return (
    <div style={{ ...card, gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)", alignItems: "start" }} onKeyDown={onKey} tabIndex={-1}>
      <div style={{ display: "grid", gap: 6 }}>
        <span style={label}>✂ Cut his HS tape</span>
        <video ref={v} src={url} controls muted playsInline style={{ width: "100%", borderRadius: 8, background: "#000" }} />
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" style={btn(mark != null, GOLD)} onClick={() => setMark(v.current?.currentTime || 0)} title="I">[ In {mark != null ? mmss(mark) : ""}</button>
          <button type="button" style={btn(true)} onClick={addOut} disabled={mark == null || now - mark < 0.3} title="O">Out ] + add cut</button>
          {mark != null && <button type="button" style={{ ...btn(), padding: "6px 10px" }} onClick={() => setMark(null)}>✕</button>}
          <span style={{ fontSize: 12, fontWeight: 800, color: "#5b6b84", fontVariantNumeric: "tabular-nums" }}>{mmss(now)}</span>
        </div>
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        <span style={label}>Cuts, in order ({cuts.length})</span>
        {!cuts.length && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>No cuts yet — the open plays the tape straight from &ldquo;Tape starts at&rdquo;. Play it, hit [ In at a play&apos;s start and Out ] at its end.</div>}
        <div style={{ display: "grid", gap: 4, maxHeight: 260, overflowY: "auto" }}>
          {cuts.map((c, i) => (
            <div key={`${c.in}-${c.out}-${i}`} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800, color: "#33415a", border: "1px solid #e3e8ef", borderRadius: 7, padding: "4px 6px" }}>
              <span style={{ width: 18, color: "#7a8597" }}>{i + 1}</span>
              <button type="button" onClick={() => go(c)} style={{ border: "none", background: "none", color: BLUE, fontWeight: 900, cursor: "pointer", padding: 0 }} title="Play this cut">▶ {mmss(c.in)} – {mmss(c.out)}</button>
              <span style={{ color: "#7a8597" }}>{(c.out - c.in).toFixed(1)} s</span>
              <span style={{ flex: 1 }} />
              <button type="button" style={{ ...btn(), padding: "1px 6px" }} disabled={!i} onClick={() => mv(i, -1)}>↑</button>
              <button type="button" style={{ ...btn(), padding: "1px 6px" }} disabled={i === cuts.length - 1} onClick={() => mv(i, 1)}>↓</button>
              <button type="button" style={{ ...btn(), padding: "1px 6px", borderColor: "#c0392b", color: "#c0392b" }} onClick={() => setCuts(cuts.filter((_, k) => k !== i))}>✕</button>
            </div>
          ))}
        </div>
        {cuts.length > 0 && (
          <div style={{ fontSize: 12, fontWeight: 800, color: Math.abs(total - tapeLen) < 0.5 ? "#15803d" : "#b45309" }}>
            Cuts: {total.toFixed(1)} s · the open&apos;s tape part: {tapeLen.toFixed(1)} s{total < tapeLen - 0.5 ? " (the cuts loop to fill it)" : total > tapeLen + 0.5 ? " (the last cuts won't show)" : " ✓"}
            {Math.abs(total - tapeLen) >= 0.5 && <button type="button" style={{ ...btn(), padding: "2px 8px", marginLeft: 8 }} onClick={onFit}>Fit the open to the cuts</button>}
          </div>
        )}
      </div>
    </div>
  );
}

// The hype's layout editor (user, 2026-12-01: "give me an editor so i can design layout of this
// image"): the built hype, still; click a piece (face cam, name, headline, logo, him) or drag it,
// size it with the slider. layout → the open's images.__hype (gameReviewFrame hypeBoxes / drawThumbHype).
const PIECE_LABEL = { face: "Face cam", name: "Name", headline: "Headline", badge: "Game Review tag", logo: "We-Draft logo", photo: "Him" };
function HypeDesigner({ frame, imgs, lay, layout, setLayout, faceV }) {
  const cv = useRef(null);
  const [sel, setSel] = useState("face");
  const drag = useRef(null);
  const ov = useRef(null);
  const draw = () => {
    const c = cv.current;
    if (!c || !imgs || !lay) return;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const fb = hypeFace(layout);
    if (faceV?.readyState >= 2) drawCover(ctx, faceV, fb);
    else { ctx.fillStyle = "#3a4560"; ctx.fillRect(fb.x, fb.y, fb.w, fb.h); }
    if (!ov.current) ov.current = Object.assign(document.createElement("canvas"), { width: W, height: H });
    drawIntro(ov.current, frame, { ...imgs, __thumb: lay, __hype: layout, __still: true }, 3.2, 30, null);
    ctx.drawImage(ov.current, 0, 0);
    const b = hypeBoxes(lay, layout)[sel];
    if (b) {
      ctx.save();
      ctx.setLineDash([18, 10]);
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#00e5ff";
      ctx.strokeRect(Math.max(4, b[0] - 6), Math.max(4, b[1] - 6), Math.min(W - 8, b[2] + 12), Math.min(H - 8, b[3] + 12));
      ctx.restore();
    }
  };
  useEffect(draw); // after every render (the layout, the pick)
  useEffect(() => { const id = setInterval(draw, 400); return () => clearInterval(id); }); // the face cam's frame
  const at = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
  const down = (e) => {
    if (!lay) return;
    const [x, y] = at(e);
    const boxes = hypeBoxes(lay, layout);
    const inBox = (k) => { const b = boxes[k]; return b && x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]; };
    const k = HYPE_PIECES.find(inBox) || sel;
    setSel(k);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const cur = k === "face" ? hypeFace(layout) : layout?.[k] || {};
    drag.current = { k, x, y, start: { ...cur } };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = at(e);
    const dx = Math.round(x - d.x);
    const dy = Math.round(y - d.y);
    if (d.k === "face") setLayout((l) => ({ ...(l || {}), face: { x: Math.round(d.start.x + dx), y: Math.round(d.start.y + dy), w: d.start.w } }));
    else setLayout((l) => ({ ...(l || {}), [d.k]: { ...(l?.[d.k] || {}), dx: (Number(d.start.dx) || 0) + dx, dy: (Number(d.start.dy) || 0) + dy } }));
  };
  const size = sel === "face" ? hypeFace(layout).w : Math.round((Number(layout?.[sel]?.s) || 1) * 100);
  const setSize = (v) => {
    if (sel === "face") { const f = hypeFace(layout); setLayout((l) => ({ ...(l || {}), face: { x: Math.round(f.x + (f.w - v)), y: f.y, w: v } })); } // grows toward the left (it sits on the right)
    else setLayout((l) => ({ ...(l || {}), [sel]: { ...(l?.[sel] || {}), s: v / 100 } }));
  };
  const resetOne = () => setLayout((l) => { const n = { ...(l || {}) }; delete n[sel]; return n; });
  if (!lay) return <div style={{ ...card, fontSize: 12, fontWeight: 800, color: "#7a8597" }}>The layout editor needs his thumbnail drawn (see The open).</div>;
  return (
    <div style={card}>
      <span style={{ ...label, display: "flex", gap: 8, alignItems: "center" }}>🎨 Design the hype <span style={{ textTransform: "none", fontWeight: 700, color: "#7a8597" }}>— click a piece or drag it; the slider sizes it</span></span>
      <canvas ref={cv} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 8, cursor: "move", touchAction: "none", display: "block" }} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {HYPE_PIECES.filter((k) => k !== "badge" || lay.badge).map((k) => <button key={k} type="button" style={{ ...btn(sel === k), padding: "5px 10px" }} onClick={() => setSel(k)}>{PIECE_LABEL[k]}</button>)}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, fontWeight: 800, color: "#5b6b84" }}>{sel === "face" ? "Width" : "Size"}</span>
        <input type="range" min={sel === "face" ? 160 : 40} max={sel === "face" ? 700 : 200} value={size} onChange={(e) => setSize(Number(e.target.value))} style={{ width: 180 }} />
        <span style={{ fontSize: 12, fontWeight: 800, color: "#5b6b84", width: 52 }}>{sel === "face" ? `${size}px` : `${size}%`}</span>
        <button type="button" style={{ ...btn(), padding: "5px 10px" }} onClick={resetOne}>Reset {PIECE_LABEL[sel]}</button>
        <button type="button" style={{ ...btn(), padding: "5px 10px" }} onClick={() => setLayout({})}>Reset all</button>
      </div>
    </div>
  );
}

/** props: player (a players doc), frame (gameReviewFrame input), fileBase, onClose, onChapters(text),
 *  fonts / setFonts (the package's Black Lives / Milker state — localFonts.js). */
export default function GameReviewEdit({ player, frame, fileBase, onClose, onChapters, fonts: fontsIn, setFonts: setFontsIn, thumbId = null }) {
  const [fontsOwn, setFontsOwn] = useState({ css: "", missing: [] });
  useEffect(() => { if (!fontsIn) localFontCss().then(setFontsOwn).catch(() => {}); }, [fontsIn]);
  const fonts = fontsIn || fontsOwn;
  const setFonts = setFontsIn || setFontsOwn;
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
    Promise.all([
      ensureFrameFonts(),
      frameImages([frame.logo, frame.wdLogo, ...(frame.games || []).map((g) => g.logo), ...pmarks.map((m) => logoOf(m.opp))]),
      loadCardPhoto(frame.card?.photo, loadFeatureImage).catch(() => null),
    ]).then(([, im, ph]) => { if (!c) setImgs(ph ? { ...im, [frame.card.photo]: ph } : im); });
    return () => { c = true; };
  }, [frame, logoKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // The open (user, 2026-12-01): the hype graphic → his film full screen with
  // lower thirds → the zoom into the frame. On / off and how long, per player.
  const cardKey = `wd.grEdit.open.${player.id}`;
  const [cardSet, setCardSet] = useState(() => { try { return { on: true, dur: INTRO_DEFAULT, ...JSON.parse(localStorage.getItem(cardKey) || "{}") }; } catch { return { on: true, dur: INTRO_DEFAULT }; } });
  useEffect(() => { try { localStorage.setItem(cardKey, JSON.stringify(cardSet)); } catch { /* private window */ } }, [cardSet]); // eslint-disable-line react-hooks/exhaustive-deps
  const cardRef = useRef(cardSet);
  cardRef.current = cardSet;
  // The hype graphic: his saved thumbnail, animated (user, 2026-12-01).
  const [thumb, setThumb] = useState(null); // { layers, name } | { none: reason } | null (loading)
  useEffect(() => {
    let c = false;
    setThumb(null);
    savedReviewThumb(player.id, thumbId)
      .then(async (saved) => {
        if (!saved) return { none: "No saved Game Review thumbnail for him — make one in Graphics → Thumbnail (Game Review) and save it." };
        const layers = await thumbLayers(saved, frame.wdLogo, { loadFeatureImage, loadDataImage }, fonts);
        if (layers?.needFonts) return { none: "His thumbnail needs Black Lives and Milker in this browser — load them below (once) and it animates.", fonts: true };
        return layers ? { layers, name: saved.headline || saved.name } : { none: "Couldn't draw his thumbnail." };
      })
      .catch((e) => ({ none: `Couldn't load his thumbnail: ${e.message}` }))
      .then((x) => { if (!c) setThumb(x); });
    return () => { c = true; };
  }, [player.id, thumbId, fonts.css]); // eslint-disable-line react-hooks/exhaustive-deps
  const thumbRef = useRef(null);
  const [designOn, setDesignOn] = useState(false);
  thumbRef.current = cardSet.thumb !== false ? thumb?.layers || null : null;
  // The tape: his high school film from HS Film (user, 2026-12-01: "we have actual high school film saved for him").
  const [hsList, setHsList] = useState(null);
  useEffect(() => {
    let c = false;
    loadHs().then((films) => { if (!c) setHsList(hsFor(films, who.key)); }).catch(() => { if (!c) setHsList([]); });
    return () => { c = true; };
  }, [who.key]);
  const hsEntry = (hsList || []).find((f) => f.id === cardSet.hs) || (hsList || [])[0] || null;
  const [hsFile, setHsFile] = useState(null);
  const [hsUrl, setHsUrl] = useState("");
  useEffect(() => {
    let c = false;
    setHsFile(null);
    if (!hsEntry || lib.access !== "granted" || !lib.root) return undefined;
    hsFileOf(lib.root, hsEntry).then((f) => { if (!c) setHsFile(f || null); }).catch(() => {});
    return () => { c = true; };
  }, [hsEntry?.id, lib.access, lib.root]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!hsFile) { setHsUrl(""); return undefined; }
    const u = URL.createObjectURL(hsFile);
    setHsUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [hsFile]);
  const hsRef = useRef(null);
  const hsLast = useRef(null); // the tape's last good frame (preview)
  const exporting = useRef(false);
  const HS_FROM = OPEN_S - 0.75; // the tape starts as the graphic splits open
  // The tape at video time t: { key, a, b, ft } — the piece of his file playing (a..b) and the moment in it
  // (ft) — or null outside the open's tape part. With cuts they play in order, looping if short.
  const hsAt = (t) => {
    const cs = cardRef.current;
    if (!cs.on || cs.tape === false || !hsFileRef.current || t < HS_FROM || t >= cs.dur) return null;
    const into = t - HS_FROM;
    const cuts = (cs.cuts || []).filter((c) => c.out - c.in >= 0.3);
    if (!cuts.length) { const a = Number(cs.hsStart) || 0; return { key: "run", a, b: a + cs.dur, ft: a + into }; }
    const total = cuts.reduce((s, c) => s + (c.out - c.in), 0);
    const lap = Math.floor(into / total);
    let x = into - lap * total;
    for (let i = 0; i < cuts.length; i += 1) {
      const len = cuts[i].out - cuts[i].in;
      if (x < len || i === cuts.length - 1) return { key: `${lap}:${i}`, a: cuts[i].in, b: cuts[i].out, ft: cuts[i].in + Math.min(x, len) };
      x -= len;
    }
    return null;
  };
  const hsTime = (t) => hsAt(t)?.ft ?? null;
  const tapeLen = Math.max(0, cardSet.dur - HS_FROM);
  const hsFileRef = useRef(null);
  hsFileRef.current = hsFile;
  const cardCv = useRef(null);
  // The film window at t: full screen in the open, then the frame's.
  const vidAt = (t) => (cardRef.current.on && t < cardRef.current.dur ? introVidBox(t, cardRef.current.dur) : VID);
  // The face cam window: always on (user, 2026-12-01: "face should still be on").
  const faceAt = (t) => (cardRef.current.on && t < cardRef.current.dur ? introFaceBox(t, thumbRef.current ? cardRef.current.hype : null, cardRef.current.dur) : FACE);
  const frames = useRef(new Map());
  useEffect(() => { frames.current = new Map(); }, [imgs, frame, clips]);
  // The frame at video time t (the play on screen then).
  const frameAt = (t) => {
    if (!imgs) return null;
    const cs = cardRef.current;
    if (cs.on && t < cs.dur) {
      // The open: its own drawing (the frame only comes in at its zoom).
      if (!cardCv.current) { cardCv.current = document.createElement("canvas"); cardCv.current.width = W; cardCv.current.height = H; }
      // (Its zoom gets the frame without the header's name / logo / line — the card's fly into those spots.)
      drawIntro(cardCv.current, frame, thumbRef.current ? { ...imgs, __thumb: thumbRef.current, __hype: cs.hype } : imgs, t, cs.dur, frameAt.base(t, { hideName: true }));
      return cardCv.current;
    }
    return frameAt.base(t);
  };
  const frameOf = (st) => {
    const k = JSON.stringify(st);
    let cv = frames.current.get(k);
    if (!cv) {
      cv = document.createElement("canvas");
      cv.width = W;
      cv.height = H;
      drawFrame(cv, frame, st, imgs);
      if (frames.current.size > 48) frames.current.delete(frames.current.keys().next().value);
      frames.current.set(k, cv);
    }
    return cv;
  };
  const swapCv = useRef(null);
  // The YouTube-style progress bar (user, 2026-12-01), drawn live over the frame (the frame itself
  // is cached a state at a time; the bar moves every moment).
  const scrubCv = useRef(null);
  frameAt.base = (t, extra = null) => {
    const b = frameAt.base0(t, extra);
    if (!b || !scrubRef.current) return b;
    if (!scrubCv.current) scrubCv.current = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const c = scrubCv.current.getContext("2d");
    c.clearRect(0, 0, W, H);
    c.drawImage(b, 0, 0);
    drawScrubber(c, frame, { t, total: totalRef.current, chapters: chRef.current, icons: iconRef.current, featured: featRef.current });
    return scrubCv.current;
  };
  frameAt.base0 = (t, extra = null) => {
    if (!imgs) return null;
    const ch = chapterAt(chRef.current, t);
    const sd = sideAt(sideRef.current, t);
    // The film window's plug (its chapter's choice): coming in over 0.7 s, then a slow pulse (frames on a 1/15 s step).
    const wplug = ch && (winRef.current[ch.id] || (/wrap/i.test(ch.label) ? "youtube" : "film")) === "youtube";
    const since = ch ? t - ch.t : 0;
    const win = wplug ? { p: Math.round(clamp01(since / 0.7) * 30) / 30, tt: since < 2.2 ? Math.round(since * 30) / 30 : 2.2 + (Math.round(((since - 2.2) % 1.6) * 15) / 15) } : null;
    const st = { ...(ch ? { chapter: { label: ch.label, n: ch.n, total: ch.total }, panel: sd.panel, window: win } : frameStateAt(clips, t, logoOf)), ...(scrubRef.current ? { scrub: true } : {}), ...(extra || {}) };
    const cv = frameOf(st);
    if (!ch || !sd.prev || sd.p >= 1) return cv;
    // The side panel's swap (user, 2026-12-01: "side elements transitions should be animated" → "instead
    // of the scroll transition can you do a cool cross fade"): the old one eases back and fades while the
    // new one settles in from a touch big, a soft sheen sweeping across the panel as they cross.
    const old = frameOf({ ...st, panel: sd.prev });
    if (!swapCv.current) swapCv.current = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const c = swapCv.current.getContext("2d");
    c.clearRect(0, 0, W, H);
    c.drawImage(cv, 0, 0);
    const e = sd.p < 0.5 ? 4 * sd.p ** 3 : 1 - (-2 * sd.p + 2) ** 3 / 2;
    const pcx = PANEL.x + PANEL.w / 2;
    const pcy = PANEL.y + PANEL.h / 2;
    const scaled = (img, k, a) => {
      c.save();
      c.globalAlpha = a;
      c.translate(pcx, pcy);
      c.scale(k, k);
      c.translate(-pcx, -pcy);
      c.drawImage(img, 0, 0);
      c.restore();
    };
    c.save();
    c.beginPath();
    c.rect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
    c.clip();
    c.clearRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
    scaled(old, 1 - 0.05 * e, 1);
    scaled(cv, 1.06 - 0.06 * e, e);
    // The sheen: a soft diagonal band of light across the panel, brightest mid-swap.
    const sx = PANEL.x - 200 + (PANEL.w + 400) * e;
    const sg = c.createLinearGradient(sx - 140, PANEL.y, sx + 140, PANEL.y + 120);
    const peak = 0.35 * Math.sin(Math.PI * e);
    sg.addColorStop(0, "rgba(255,255,255,0)");
    sg.addColorStop(0.5, `rgba(255,255,255,${peak.toFixed(3)})`);
    sg.addColorStop(1, "rgba(255,255,255,0)");
    c.globalCompositeOperation = "lighter";
    c.fillStyle = sg;
    c.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
    c.restore();
    return swapCv.current;
  };
  const outline = imgs ? true : null;

  // ── The preview: the frame drawn live from the two videos ──
  const cvRef = useRef(null);
  const live = useRef({});
  live.current = { hit: pb.hit, frameAt, tRef: pb.tRef, vidAt, faceAt, hsTime, playing: pb.playing };
  useEffect(() => {
    let id = 0;
    const draw = () => {
      id = requestAnimationFrame(draw);
      if (exporting.current) return; // (it would redraw the canvases the export is reading)
      const cv = cvRef.current;
      if (!cv) return;
      const ctx = cv.getContext("2d");
      const { hit, frameAt: fa, tRef, vidAt: va, faceAt: fca, hsTime: hsT, playing } = live.current;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      const t = tRef.current || 0;
      const f = pb.filmV.current;
      if (f?.readyState >= 2) drawCover(ctx, f, va(t));
      // The open's tape part: his HS film in the window instead (kept in step with the edit).
      const hv = hsRef.current;
      const ht = hsT(t);
      // Before the tape: parked on its first frame, ready for the changeover.
      if (hv && ht == null && hv.readyState >= 1 && t < HS_FROM) {
        const first = hsTime(HS_FROM + 0.001);
        if (first != null && !hv.seeking && Math.abs(hv.currentTime - first) > 0.1) hv.currentTime = first;
      }
      if (hv && ht != null) {
        if (playing) {
          if (hv.paused) hv.play().catch(() => {});
          if (Math.abs(hv.currentTime - ht) > 0.25) hv.currentTime = ht; // a new cut: jump to it
        } else {
          if (!hv.paused) hv.pause();
          if (Math.abs(hv.currentTime - ht) > 0.06 && !hv.seeking) hv.currentTime = ht;
        }
        // (A seek still on its way shows the last good frame, never the file's start.)
        if (hv.readyState >= 2 && !hv.seeking && Math.abs(hv.currentTime - ht) < 0.6) {
          drawCover(ctx, hv, va(t));
          const lc = hsLast.current || (hsLast.current = Object.assign(document.createElement("canvas"), { width: 960, height: 540 }));
          drawCover(lc.getContext("2d"), hv, { x: 0, y: 0, w: 960, h: 540 });
          hsLast.ok = true;
        } else if (hsLast.ok) drawCover(ctx, hsLast.current, va(t));
      } else if (hv && !hv.paused) hv.pause();
      const fc = pb.faceV.current;
      if (hit?.clip?.face && fc?.readyState >= 2) drawCover(ctx, fc, fca(t));
      const ov = fa(tRef.current || 0);
      if (ov) ctx.drawImage(ov, 0, 0, W, H);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Chapters: one a play / section (an Intro first with the open), renamable — the names
  // are the frame's bottom bar and the package's description (user, 2026-12-01) ──
  const chKey = `wd.grEdit.chapters.${player.id}`;
  const [chNames, setChNames] = useState(() => { try { return JSON.parse(localStorage.getItem(chKey) || "{}"); } catch { return {}; } });
  useEffect(() => { try { localStorage.setItem(chKey, JSON.stringify(chNames)); } catch { /* private window */ } }, [chNames]); // eslint-disable-line react-hooks/exhaustive-deps
  // Taken out / added by hand (user, 2026-12-01): kept with the names, per player.
  const chEditKey = `wd.grEdit.chapterEdits.${player.id}`;
  const [chEdits, setChEdits] = useState(() => { try { return { hidden: [], added: [], ...JSON.parse(localStorage.getItem(chEditKey) || "{}") }; } catch { return { hidden: [], added: [] }; } });
  useEffect(() => { try { localStorage.setItem(chEditKey, JSON.stringify(chEdits)); } catch { /* private window */ } }, [chEdits]); // eslint-disable-line react-hooks/exhaustive-deps
  const chList = useMemo(() => chapterList(clips, secOf, { intro: cardSet.on ? cardSet.dur : 0, names: chNames, hidden: chEdits.hidden, added: chEdits.added }), [clips, secOf, cardSet.on, cardSet.dur, chNames, chEdits]);
  const addChapter = () => {
    const t = Math.round((pb.tRef.current || 0) * 10) / 10;
    if (chList.some((c) => Math.abs(c.t - t) < 1)) { setMsg("There's already a chapter there — move the playhead."); return; }
    setChEdits((e) => ({ ...e, added: [...(e.added || []), { id: `x${Date.now().toString(36)}`, t, label: "New chapter" }] }));
  };
  const removeChapter = (c) => setChEdits((e) => (c.added
    ? { ...e, added: (e.added || []).filter((x) => x.id !== c.id) }
    : { ...e, hidden: [...new Set([...(e.hidden || []), c.id])] }));
  const chRef = useRef(chList);
  chRef.current = chList;
  // The progress bar (on by default) and each chapter's icon on it (user, 2026-12-01).
  const [scrubOn, setScrubOn] = useState(() => { try { return localStorage.getItem("wd.grEdit.scrub") !== "0"; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem("wd.grEdit.scrub", scrubOn ? "1" : "0"); } catch { /* private window */ } }, [scrubOn]);
  const iconKey = `wd.grEdit.chapterIcons.${player.id}`;
  const [chIcons, setChIcons] = useState(() => { try { return JSON.parse(localStorage.getItem(iconKey) || "{}"); } catch { return {}; } });
  useEffect(() => { try { localStorage.setItem(iconKey, JSON.stringify(chIcons)); } catch { /* private window */ } }, [chIcons]); // eslint-disable-line react-hooks/exhaustive-deps
  const [iconFor, setIconFor] = useState(null); // the chapter whose icon picker is open
  // Default icons by name: an intro, a wrap-up; else the chapter's number.
  const iconOf = (c) => chIcons[c.id] ?? (c.id === "intro" ? "vec:play" : /wrap/i.test(c.label) ? "vec:flag" : "");
  // The featured chapter — the one this video sells (★ in the list; the last one by default).
  const featKey = `wd.grEdit.featured.${player.id}`;
  const [featuredPick, setFeaturedPick] = useState(() => { try { return localStorage.getItem(featKey) || null; } catch { return null; } });
  useEffect(() => { try { if (featuredPick) localStorage.setItem(featKey, featuredPick); } catch { /* private window */ } }, [featuredPick]); // eslint-disable-line react-hooks/exhaustive-deps
  const featured = chList.some((c) => c.id === featuredPick) ? featuredPick : defaultFeatured(chList);
  const featRef = useRef(featured);
  featRef.current = featured;
  const iconMap = useMemo(() => Object.fromEntries(chList.map((c) => [c.id, iconOf(c)]).filter(([, v]) => v)), [chList, chIcons]); // eslint-disable-line react-hooks/exhaustive-deps
  const scrubRef = useRef(scrubOn);
  scrubRef.current = scrubOn;
  const iconRef = useRef(iconMap);
  iconRef.current = iconMap;
  const totalRef = useRef(0);
  totalRef.current = pb.total;
  useEffect(() => { frames.current = new Map(); }, [scrubOn]);
  // The side panel: its own timeline, not the chapters' (user, 2026-12-01: "the side editor should
  // not be tied to chapters") — switches [{ id, t, panel: "games" | "wedraft" | "youtube" }], the
  // first at 0 (The games, the default).
  const sideKey = `wd.grEdit.side.${player.id}`;
  const [sides, setSides] = useState(() => { try { const v = JSON.parse(localStorage.getItem(sideKey) || "null"); return Array.isArray(v) && v.length ? v : [{ id: "s0", t: 0, panel: "games" }]; } catch { return [{ id: "s0", t: 0, panel: "games" }]; } });
  useEffect(() => { try { localStorage.setItem(sideKey, JSON.stringify(sides)); } catch { /* private window */ } }, [sides]); // eslint-disable-line react-hooks/exhaustive-deps
  const sideRef = useRef(sides);
  sideRef.current = sides;
  // The film window, a chapter at a time: "film" or "youtube" (a chapter called Wrap-up: the YouTube plug by default).
  const winKey = `wd.grEdit.chapterWindow.${player.id}`;
  const [chWin, setChWin] = useState(() => { try { return JSON.parse(localStorage.getItem(winKey) || "{}"); } catch { return {}; } });
  useEffect(() => { try { localStorage.setItem(winKey, JSON.stringify(chWin)); } catch { /* private window */ } }, [chWin]); // eslint-disable-line react-hooks/exhaustive-deps
  const winRef = useRef(chWin);
  winRef.current = chWin;
  useEffect(() => { frames.current = new Map(); }, [sides, chWin]);
  const addSide = () => {
    const t = Math.round((pb.tRef.current || 0) * 10) / 10;
    if (sides.some((s) => Math.abs(s.t - t) < 0.5)) { setMsg("There's already a switch there — move the playhead."); return; }
    const cur = sideAt(sides, t).panel;
    setSides((ss) => [...ss, { id: `s${Date.now().toString(36)}`, t, panel: cur === "games" ? "youtube" : "games" }].sort((a, b) => a.t - b.t));
  };
  useEffect(() => { frames.current = new Map(); }, [chList]);
  const chapterText = useMemo(() => chaptersText(chList), [chList]);
  useEffect(() => { onChapters?.(clips.length > 1 ? chapterText : ""); }, [chapterText]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The edit's log (user, 2026-12-01: edit metadata → video performance): every moment the edit
  // makes — the open's parts, each cut between clips, each play coming up, chapters, side panel
  // switches, the end screen — and the counts, saved onto the draft with each export
  // (videoSaves/{draft}.editLog) for EditPerformance to line up with the video's retention. ──
  const editLog = () => {
    const cs = cardRef.current;
    const total = pb.total;
    const events = [];
    if (cs.on) {
      events.push({ t: 0, kind: "open", label: thumbRef.current ? "Hype (his thumbnail)" : "Hype" });
      events.push({ t: HS_FROM, kind: "open", label: cs.tape !== false && hsFile ? "HS tape" : "Tape" });
      events.push({ t: Math.max(0, cs.dur - ZOOM_S), kind: "open", label: "Zoom into the frame" });
    }
    pb.tl.forEach((c, i) => { if (i) events.push({ t: c.start, kind: "cut", label: "Cut" }); });
    playMarks(clips).forEach((m, i) => { if (!cs.on || m.t >= cs.dur) events.push({ t: m.t, kind: "play", label: `Play ${i + 1}${m.opp ? ` · vs ${m.opp}` : m.kind === "hs" ? " · HS" : ""}` }); });
    chList.forEach((c) => {
      events.push({ t: c.t, kind: "chapter", label: c.label });
      if ((chWin[c.id] || (/wrap/i.test(c.label) ? "youtube" : "film")) === "youtube") events.push({ t: c.t, kind: "plug", label: "YouTube end screen" });
    });
    sides.forEach((s, i) => { if (i) events.push({ t: s.t, kind: "side", label: { games: "The games", wedraft: "We-Draft plug", youtube: "YouTube plug" }[s.panel] || s.panel }); });
    events.sort((a, b) => a.t - b.t);
    const cuts = Math.max(0, pb.tl.length - 1);
    const tapeCuts = (cs.cuts || []).filter((c) => c.out - c.in >= 0.3);
    return {
      v: 1, kind: "gamereview", duration: Math.round(total * 10) / 10,
      open: { on: !!cs.on, dur: cs.on ? cs.dur : 0, thumb: !!thumbRef.current, tape: cs.on && cs.tape !== false && !!hsFile, tapeCuts: tapeCuts.length, tapeSecs: Math.round(tapeCuts.reduce((s, c) => s + c.out - c.in, 0) * 10) / 10 },
      counts: { clips: pb.tl.length, cuts, chapters: chList.length, sides: Math.max(0, sides.length - 1), plays: playMarks(clips).length },
      cutsPerMin: total > 0 ? Math.round((cuts / (total / 60)) * 10) / 10 : 0,
      avgClipSecs: pb.tl.length ? Math.round((total / pb.tl.length) * 10) / 10 : 0,
      chapters: chList.map((c) => ({ t: c.t, label: c.label })),
      events,
    };
  };

  // ── Export ──
  const [job, setJob] = useState(null); // { i, n, status } | { done } | { error }
  exporting.current = !!job && !job.done && !job.error;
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
      // His HS tape for the open (frame by frame).
      const cs0 = cardRef.current;
      const hsRd = cs0.on && cs0.tape !== false && hsFile ? await hsReader(hsFile).catch(() => null) : null;
      const comp = Object.assign(document.createElement("canvas"), { width: W, height: H });
      const writable = await handle.createWritable();
      const idxAt = (t) => { const i = tl.findIndex((x) => t < x.end); return i < 0 ? tl.length - 1 : i; };
      await exportMp4(writable, {
        duration: pb.total, faceClips, files, layout,
        // A clip with no face cam: its film take stands in for the sound; the window stays the frame's.
        boxesAt: (t) => ({ VID: vidAt(t), FACE: tl[idxAt(t)]?.face ? faceAt(t) : { x: -8, y: -8, w: 4, h: 4 } }),
        overlayAt: async (t) => {
          // The tape's frame first (the only wait); then, with nothing in between, the overlay drawn and
          // copied into the export's own canvas — the preview shares the open's canvases, and a redraw of
          // them during a wait put the preview's moment into the MP4 (user, 2026-12-01: a film frame at the
          // start, the thumbnail → tape changeover rendered wrong).
          const h = hsRd ? hsAt(t) : null;
          const fr = h ? await hsRd.at(h) : null;
          const ov = frameAt(t);
          if (!ov) return null;
          const cx = comp.getContext("2d");
          cx.clearRect(0, 0, W, H);
          if (h) {
            // The tape under the open's graphics (over the take's film), the face cam's spot left open.
            if (fr) drawCover(cx, fr, vidAt(t));
            const fb = faceAt(t);
            if (fb.w > 10) cx.clearRect(fb.x, fb.y, fb.w, fb.h);
          }
          cx.drawImage(ov, 0, 0);
          return comp;
        },
        onProgress: (p) => setJob(p), isCancelled: () => cancel.current,
      });
      setJob({ done: true });
      // The edit, as exported, onto the draft (for its retention later).
      fsSet(fsDoc(db, "videoSaves", `gamereview_${player.id}`), { editLog: { ...editLog(), exportedAt: Date.now(), file: handle?.name || "" } }, { merge: true }).catch(() => {});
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
          <video ref={hsRef} src={hsUrl || undefined} muted playsInline preload="auto" style={{ display: "none" }} />
          <EditPerformance draftId={`gamereview_${player.id}`} who={who.name} liveLog={clips.length ? editLog() : null} onSeek={(t) => pb.seekTo(t)} />
          {designOn && cardSet.on && (
            <HypeDesigner frame={frame} imgs={imgs} lay={thumb?.layers || null} layout={cardSet.hype || {}} faceV={pb.faceV.current}
              setLayout={(fn) => setCardSet((x) => ({ ...x, hype: typeof fn === "function" ? fn(x.hype || {}) : fn }))} />
          )}
          {cardSet.on && cardSet.tape !== false && hsUrl && (
            <HsCutter url={hsUrl} cuts={cardSet.cuts || []} setCuts={(cuts) => setCardSet((x) => ({ ...x, cuts }))} tapeLen={tapeLen}
              onFit={() => setCardSet((x) => ({ ...x, dur: Math.round((HS_FROM + (x.cuts || []).reduce((s, c) => s + (c.out - c.in), 0)) * 10) / 10 }))} />
          )}
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button type="button" style={btn(true, GOLD)} onClick={pb.toggle} disabled={!clips.length}>{pb.playing ? "❚❚ Pause" : "▶ Play"}</button>
            <span style={{ fontWeight: 900, fontVariantNumeric: "tabular-nums", width: 130 }}>{clock(pb.T)} / {clock(pb.total)}</span>
            <input type="range" min={0} max={Math.max(0.1, pb.total)} step={0.05} value={Math.min(pb.T, pb.total)} onChange={(e) => pb.seekTo(Number(e.target.value))} style={{ flex: 1 }} disabled={!clips.length} />
          </div>
        </div>

        <div style={{ display: "grid", gap: 12 }}>
          <div style={card}>
            <span style={label}>The open</span>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 800, color: "#33415a" }}>
              <input type="checkbox" checked={cardSet.on} onChange={(e) => setCardSet((x) => ({ ...x, on: e.target.checked }))} />
              Open on {who.name.split(" ")[0] || "his"}&apos;s hype intro (full screen)
            </label>
            {cardSet.on && (
              <>
                <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, fontWeight: 800, color: "#5b6b84" }}>
                  Up for
                  <input type="range" min={15} max={45} step={1} value={cardSet.dur} onChange={(e) => setCardSet((x) => ({ ...x, dur: Number(e.target.value) }))} style={{ flex: 1 }} />
                  <span style={{ width: 42, fontVariantNumeric: "tabular-nums" }}>{cardSet.dur}s</span>
                </div>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, fontWeight: 800, color: "#33415a" }}>
                  <input type="checkbox" checked={cardSet.thumb !== false} disabled={!thumb?.layers} onChange={(e) => setCardSet((x) => ({ ...x, thumb: e.target.checked }))} />
                  {thumb === null ? "Loading his saved thumbnail…" : thumb.layers ? `The graphic = his thumbnail, animated (“${String(thumb.name || "").replace(/\n/g, " ")}”)` : "The built-in graphic"}
                </label>
                {thumb?.none && <div style={{ fontSize: 11, fontWeight: 700, color: "#b45309" }}>{thumb.none}</div>}
                {thumb?.fonts && <LocalFontsNotice fonts={fonts.missing?.length ? fonts : { ...fonts, missing: ["Black Lives", "Milker"] }} setFonts={setFonts} setMsg={setMsg} />}
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, fontWeight: 800, color: "#33415a" }}>
                  <input type="checkbox" checked={cardSet.tape !== false} disabled={!hsFile} onChange={(e) => setCardSet((x) => ({ ...x, tape: e.target.checked }))} />
                  {hsList === null ? "Looking for his HS film…" : !hsEntry ? "No HS film tied to him (Film Manager → HS Film) — the open shows your take" : !hsFile ? `HS film: ${hsEntry.file} — connect the film folder to use it` : `His HS film under the open (${hsEntry.label || hsEntry.file})`}
                </label>
                {hsFile && cardSet.tape !== false && (
                  <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, fontWeight: 800, color: "#5b6b84", flexWrap: "wrap" }}>
                    {(hsList || []).length > 1 && (
                      <select value={hsEntry?.id || ""} onChange={(e) => setCardSet((x) => ({ ...x, hs: e.target.value }))} style={{ maxWidth: 170 }}>
                        {hsList.map((f) => <option key={f.id} value={f.id}>{f.label || f.file}{f.year ? ` (${f.year})` : ""}</option>)}
                      </select>
                    )}
                    {(cardSet.cuts || []).length ? `${cardSet.cuts.length} cut${cardSet.cuts.length === 1 ? "" : "s"} (under the preview)` : (
                      <>
                        Tape starts at
                        <input type="number" min={0} step={1} value={cardSet.hsStart || 0} onChange={(e) => setCardSet((x) => ({ ...x, hsStart: Math.max(0, Number(e.target.value) || 0) }))} style={{ width: 70 }} />
                        s — or cut it below
                      </>
                    )}
                  </div>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" style={btn()} onClick={() => { pb.seekTo(0, false); pb.play(); }} disabled={!clips.length}>▶ Watch the open</button>
                  <button type="button" style={btn(designOn, GOLD)} onClick={() => setDesignOn((x) => !x)} disabled={!thumb?.layers}>🎨 Design the hype</button>
                </div>
              </>
            )}
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>~4.5 s hype graphic (his saved thumbnail building itself) → splits open onto his HS film full screen with lower thirds → the last 1.6 s zoom into the frame. Your voice + face cam the whole way; the tape is muted.</div>
          </div>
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
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ ...label, flex: 1 }}>Chapter names</span>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 800, color: "#33415a" }} title="A YouTube-style bar along the bottom: the progress, the section on, an icon for each section">
                <input type="checkbox" checked={scrubOn} onChange={(e) => setScrubOn(e.target.checked)} /> Progress bar
              </label>
            </div>
            {chList.map((c, ci) => (
              <div key={c.id} style={{ display: "grid", gap: 4 }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <FeatureStar on={featured === c.id} onClick={() => setFeaturedPick(c.id)} />
                <IconButton spec={iconOf(c)} fallback={String(ci + 1)} open={iconFor === c.id} onClick={() => setIconFor((x) => (x === c.id ? null : c.id))} />
                <button type="button" onClick={() => pb.seekTo(c.t)} style={{ border: "none", background: "none", color: BLUE, fontWeight: 900, cursor: "pointer", fontSize: 12, fontVariantNumeric: "tabular-nums", width: 44, textAlign: "left", padding: 0 }} title="Go there">{clock(c.t).replace(/\.\d$/, "")}</button>
                <input value={c.label} onChange={(e) => { const v = e.target.value; setChNames((n) => ({ ...n, [c.id]: v })); }} style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 800, padding: "4px 6px", border: "1px solid #d5dce6", borderRadius: 6 }} />
                {chNames[c.id] != null && !c.added && <button type="button" onClick={() => setChNames((n) => { const x = { ...n }; delete x[c.id]; return x; })} style={{ border: "none", background: "none", color: "#7a8597", cursor: "pointer", fontWeight: 900 }} title="Back to the default name">↺</button>}
                <select value={chWin[c.id] || (/wrap/i.test(c.label) ? "youtube" : "film")} onChange={(e) => { const v = e.target.value; setChWin((s) => ({ ...s, [c.id]: v })); }} title="What the film window shows in this chapter"
                  style={{ fontSize: 11, fontWeight: 800, padding: "3px 2px", border: "1px solid #d5dce6", borderRadius: 6, maxWidth: 92 }}>
                  <option value="film">Film</option>
                  <option value="youtube">YouTube plug</option>
                </select>
                <button type="button" onClick={() => removeChapter(c)} style={{ border: "none", background: "none", color: "#c0392b", cursor: "pointer", fontWeight: 900 }} title="Take this chapter out (the one before it runs on)">✕</button>
              </div>
              {iconFor === c.id && (
                <IconPicker value={chIcons[c.id]} emoji onClose={() => setIconFor(null)}
                  onPick={(v) => setChIcons((m) => { const x = { ...m }; if (v == null) delete x[c.id]; else x[c.id] = v; return x; })} />
              )}
              </div>
            ))}
            {!chList.length && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>No takes yet.</div>}
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" style={{ ...btn(), padding: "4px 10px" }} onClick={addChapter} disabled={!clips.length}>+ Chapter at {clock(pb.T).replace(/\.\d$/, "")}</button>
              {(chEdits.hidden?.length > 0 || chEdits.added?.length > 0) && (
                <button type="button" style={{ border: "none", background: "none", color: "#7a8597", cursor: "pointer", fontWeight: 900, fontSize: 12 }} onClick={() => setChEdits({ hidden: [], added: [] })}>Undo all adds / removals</button>
              )}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Shown on the frame&apos;s progress bar (its icon marks where it starts) and in the YouTube chapters below. The menu: the film, or the YouTube plug in the film window (a chapter named Wrap-up gets the plug).</div>
          </div>
          <div style={card}>
            <span style={label}>Side panel</span>
            {sides.map((s, i) => (
              <div key={s.id} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <button type="button" onClick={() => pb.seekTo(s.t)} style={{ border: "none", background: "none", color: BLUE, fontWeight: 900, cursor: "pointer", fontSize: 12, fontVariantNumeric: "tabular-nums", width: 44, textAlign: "left", padding: 0 }} title="Go there">{clock(s.t).replace(/\.\d$/, "")}</button>
                <select value={s.panel} onChange={(e) => { const v = e.target.value; setSides((ss) => ss.map((x) => (x.id === s.id ? { ...x, panel: v } : x))); }} style={{ flex: 1, fontSize: 13, fontWeight: 800, padding: "4px 6px", border: "1px solid #d5dce6", borderRadius: 6 }}>
                  <option value="games">The games</option>
                  <option value="wedraft">We-Draft plug</option>
                  <option value="youtube">YouTube plug</option>
                </select>
                {i > 0 && <button type="button" onClick={() => setSides((ss) => ss.filter((x) => x.id !== s.id))} style={{ border: "none", background: "none", color: "#c0392b", cursor: "pointer", fontWeight: 900 }} title="Take this switch out">✕</button>}
              </div>
            ))}
            <button type="button" style={{ ...btn(), padding: "4px 10px", justifySelf: "start" }} onClick={addSide} disabled={!clips.length}>+ Switch at {clock(pb.T).replace(/\.\d$/, "")}</button>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>What the panel under the face cam shows, from each time on — it crossfades to the new one.</div>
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
