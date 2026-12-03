// src/components/weU/FilmClip.jsx
//
// We-Draft U's "film" block: a play from the Film Manager, cut and edited
// for the article (user, 2026-12-03). For now the film plays from the
// admin's LOCAL film folder (utils/film/useFilmRoot — the same folder the
// Film Manager uses); later the clips move to Firebase Storage.
//
// The play is { in, out, fx } — the Breakdown Studio's model
// (utils/studio/playFx.js): pauses, rewind & replay, circles and drawings,
// laid out on the play's own clock. It's drawn to a canvas each frame: the
// game file's frame at srcAt(local) (the washed view when block.view is
// "wash" and he has one), then the marks.
//
// props:
//   block    the film block
//   play     optional — the filmPlays doc, when the caller already has it
//   editor   optional (the admin's editor): { apiRef, onTick(t, len, playing),
//            onPointer(kind: "down" | "move" | "up", x, y) (0–1 of the frame),
//            draftRef → { kind: "circle" | "draw", ... } drawn live, cursor }
import { useEffect, useMemo, useRef, useState } from "react";
import { gamesByIds, getPlay } from "../../utils/film/data";
import useFilmRoot from "../../utils/film/useFilmRoot";
import { editOf, srcAt, marksAt, drawMarks } from "../../utils/studio/playFx";
import { washAt, cropOf, drawMark } from "../film/FilmPlayer";
import { T, Icon } from "./ui";

const CW = 1280;
const CH = 720;

// One read per play / game per page view.
const playCache = {};
const gameCache = {};
const loadPlay = (id) => (playCache[id] ||= getPlay(id).catch((e) => { delete playCache[id]; throw e; }));
const loadGame = (id) => (gameCache[id] ||= gamesByIds([id]).then((g) => g[0] || null).catch((e) => { delete gameCache[id]; throw e; }));

// The article's cut of the play: the block's, else his trim, else the play's.
export function itemOf(block, play) {
  const tag = play?.players?.[block.key] || null;
  const a = block.in ?? tag?.trim?.in ?? play?.in ?? 0;
  const b = block.out ?? tag?.trim?.out ?? play?.out ?? a;
  return { in: Number(a) || 0, out: Number(b) || 0, fx: block.fx || [] };
}

export default function FilmClip({ block, play: givenPlay = null, editor = null }) {
  const film = useFilmRoot();
  const [play, setPlay] = useState(givenPlay);
  const [game, setGame] = useState(null);
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const wrapRef = useRef(null);
  const clock = useRef({ t: 0, playing: false, last: 0 });

  // The play and its game.
  useEffect(() => {
    let live = true;
    setErr("");
    if (!block.playId) { setPlay(null); setGame(null); return undefined; }
    (givenPlay?.id === block.playId ? Promise.resolve(givenPlay) : loadPlay(block.playId))
      .then(async (p) => {
        if (!live) return;
        if (!p) { setErr("That play isn't in the Film Manager anymore."); return; }
        setPlay(p);
        const g = await loadGame(p.gameId);
        if (live) setGame(g || { id: p.gameId, file: p.file });
      })
      .catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [block.playId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The game file, from the local film folder (needs the folder's permission).
  useEffect(() => {
    let live = true;
    if (!game || !play || film.access !== "granted") return undefined;
    film.fileFor(game, play).then((f) => { if (live && f) setFile(f); });
    return () => { live = false; };
  }, [game, play, film.access]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!file) return undefined;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const item = useMemo(() => itemOf(block, play), [block, play]);
  const ed = useMemo(() => editOf(item), [item]);
  const tag = play?.players?.[block.key] || null;
  const washKeys = block.view === "wash" ? tag?.wash?.keys || [] : [];

  // Refs the frame loop reads (so it never restarts).
  const live = useRef({});
  live.current = { item, ed, washKeys, speed, file, editor };

  const setPlay2 = (on) => {
    const c = clock.current;
    c.playing = on;
    c.last = 0;
    if (on && c.t >= live.current.ed.len - 0.03) c.t = 0;
    setPlaying(on);
  };
  const seek = (t) => { clock.current.t = Math.max(0, Math.min(live.current.ed.len, t)); };

  // The admin editor drives it through this.
  useEffect(() => {
    if (!editor?.apiRef) return;
    editor.apiRef.current = {
      time: () => clock.current.t,
      len: () => live.current.ed.len,
      src: () => srcAt(live.current.item, clock.current.t, live.current.ed),
      playing: () => clock.current.playing,
      play: () => setPlay2(true),
      pause: () => setPlay2(false),
      toggle: () => setPlay2(!clock.current.playing),
      seek,
      seekSrc: (src) => {
        const s = live.current.ed.segs.find((x) => x.kind === "fwd" && !x.replay && src >= x.from - 0.001 && src <= x.to + 0.001);
        if (s) seek(s.start + (src - s.from));
      },
    };
  });

  // The frame loop.
  useEffect(() => {
    if (!url) return undefined;
    let raf = 0;
    let lastTick = 0;
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      const v = videoRef.current;
      const cv = canvasRef.current;
      if (!v || !cv) return;
      const L = live.current;
      const c = clock.current;
      if (c.playing) {
        if (c.last) c.t += ((now - c.last) / 1000) * L.speed;
        c.last = now;
        if (c.t >= L.ed.len) {
          if (L.editor) { c.t = L.ed.len; c.playing = false; setPlaying(false); } else c.t = 0; // loops for readers
        }
      }
      const s = srcAt(L.item, c.t, L.ed);
      const off = Number(L.file?.offset) || 0;
      const want = s.src - off;
      if (v.readyState >= 1) {
        if (c.playing && s.mode === "fwd") {
          if (v.paused) { if (Math.abs(v.currentTime - want) > 0.05) v.currentTime = want; v.playbackRate = L.speed; v.play().catch(() => {}); }
          else if (Math.abs(v.currentTime - want) > 0.3) v.currentTime = want;
          if (v.playbackRate !== L.speed) v.playbackRate = L.speed;
        } else {
          if (!v.paused) v.pause();
          if (!v.seeking && Math.abs(v.currentTime - want) > 0.02) v.currentTime = want;
        }
      }
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, CW, CH);
      if (v.readyState >= 2 && v.videoWidth) {
        const vw = v.videoWidth;
        const vh = v.videoHeight;
        if (L.washKeys.length) {
          const r = cropOf(washAt(L.washKeys, s.src), vw, vh);
          ctx.drawImage(v, r.sx, r.sy, r.sw, r.sh, 0, 0, CW, CH);
        } else {
          const k = Math.min(CW / vw, CH / vh);
          ctx.drawImage(v, (CW - vw * k) / 2, (CH - vh * k) / 2, vw * k, vh * k);
        }
      }
      const box = { x: 0, y: 0, w: CW, h: CH };
      drawMarks(ctx, box, marksAt(L.item, c.t, L.ed), { drawFm: (cx, kind, px, py, r, color) => drawMark(cx, kind, px, py, r, color) });
      // The editor's mark being placed / line being drawn.
      const d = L.editor?.draftRef?.current;
      if (d) drawMarks(ctx, box, [{ fx: d, age: 10, p: 0.5 }], { drawFm: (cx, kind, px, py, r, color) => drawMark(cx, kind, px, py, r, color) });
      if (L.editor?.onTick && now - lastTick > 100) { lastTick = now; L.editor.onTick(c.t, L.ed.len, c.playing); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [url]);

  // Readers: plays when it's on screen, stops when it leaves.
  useEffect(() => {
    if (editor || !url || !wrapRef.current || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(([e]) => setPlay2(e.isIntersecting), { threshold: 0.4 });
    io.observe(wrapRef.current);
    return () => io.disconnect();
  }, [url, editor]); // eslint-disable-line react-hooks/exhaustive-deps

  const pointer = (kind) => (e) => {
    if (!editor?.onPointer) return;
    const r = canvasRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    if (kind === "down") e.currentTarget.setPointerCapture?.(e.pointerId);
    editor.onPointer(kind, x, y, e);
  };

  // ── What shows ──
  const label = [block.who || tag?.name, block.game || game?.name || ""].filter(Boolean).join(" · ");
  const frame = (inner) => (
    <figure style={{ margin: "12px 0 32px" }}>
      <div ref={wrapRef} style={{ position: "relative", aspectRatio: "16 / 9", borderRadius: T.radius, overflow: "hidden", background: "linear-gradient(135deg, #0b1220, #1e293b)", boxShadow: T.shadow }}>{inner}</div>
      {block.caption && <figcaption style={{ fontSize: 15, color: T.muted, marginTop: 10, lineHeight: 1.5 }}>{block.caption}</figcaption>}
    </figure>
  );
  const notice = (title, sub, action) => frame(
    <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#cbd5e1", textAlign: "center", padding: 20 }}>
      <div>
        <span style={{ width: 56, height: 56, borderRadius: 999, border: "1.5px solid rgba(255,255,255,0.2)", display: "inline-grid", placeItems: "center", marginBottom: 12 }}>
          <Icon name="play" size={20} stroke={0} style={{ fill: "currentColor", marginLeft: 3 }} />
        </span>
        <div style={{ fontSize: 15, fontWeight: 600, color: "#fff" }}>{title}</div>
        {sub && <div style={{ fontSize: 13, marginTop: 4 }}>{sub}</div>}
        {action}
      </div>
    </div>,
  );

  if (!block.playId) return notice("Film clip", editor ? "Pick a play below." : "Coming soon");
  if (err) return notice("Film clip unavailable", err);
  if (film.gate) {
    return notice(label || "Film clip", film.gate.hint, (
      <button type="button" onClick={film.gate.go} style={{ marginTop: 14, border: "none", borderRadius: 10, padding: "9px 16px", background: T.gold, color: T.navy, fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: T.sans }}>{film.gate.label}</button>
    ));
  }
  if (!url) return notice(label || "Loading film…", film.msg || (play ? "Opening the game file…" : ""));

  return frame(
    <>
      <video ref={videoRef} src={url} muted playsInline preload="auto" style={{ display: "none" }} />
      <canvas
        ref={canvasRef}
        width={CW}
        height={CH}
        onPointerDown={editor ? pointer("down") : undefined}
        onPointerMove={editor ? pointer("move") : undefined}
        onPointerUp={editor ? pointer("up") : undefined}
        onClick={editor ? undefined : () => setPlay2(!clock.current.playing)}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", cursor: editor?.cursor || "pointer", touchAction: "none" }}
      />
      {!editor && (
        <div style={{ position: "absolute", left: 12, right: 12, bottom: 12, display: "flex", alignItems: "center", gap: 8, pointerEvents: "none" }}>
          <button type="button" onClick={() => setPlay2(!clock.current.playing)} aria-label={playing ? "Pause" : "Play"} style={{ pointerEvents: "auto", width: 38, height: 38, borderRadius: 999, border: "none", background: "rgba(11,18,32,0.72)", color: "#fff", display: "grid", placeItems: "center", cursor: "pointer" }}>
            <Icon name={playing ? "pause" : "play"} size={15} stroke={playing ? 2.5 : 0} style={playing ? undefined : { fill: "currentColor", marginLeft: 2 }} />
          </button>
          <button type="button" onClick={() => { seek(0); setPlay2(true); }} aria-label="Replay" style={{ pointerEvents: "auto", width: 38, height: 38, borderRadius: 999, border: "none", background: "rgba(11,18,32,0.72)", color: "#fff", display: "grid", placeItems: "center", cursor: "pointer" }}>
            <Icon name="restart" size={15} />
          </button>
          <button type="button" onClick={() => setSpeed((s) => (s === 1 ? 0.5 : 1))} style={{ pointerEvents: "auto", height: 38, padding: "0 12px", borderRadius: 999, border: "none", background: "rgba(11,18,32,0.72)", color: "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: T.sans }}>{speed === 1 ? "1×" : "½×"}</button>
          {label && <span style={{ marginLeft: "auto", fontSize: 12.5, fontWeight: 600, color: "#fff", background: "rgba(11,18,32,0.72)", padding: "6px 10px", borderRadius: 999 }}>{label}</span>}
        </div>
      )}
    </>,
  );
}
