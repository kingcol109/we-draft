// src/components/gameReview/useEditPlayback.js
//
// Plays Game Review's edit (utils/film/liveEdit.js) — its clips back to back —
// in two <video>s: the film take and the face cam take, kept together. The
// sound is the face cam's (the film's when a take has no face cam). Used by
// the Live Editor pop-out (win = its window, for the frame clock) and the
// package's EDIT preview.
import { useEffect, useMemo, useRef, useState } from "react";
import { clipAt, editLength, timed } from "../../utils/film/liveEdit";

export default function useEditPlayback({ clips, file, win = window }) {
  const tl = useMemo(() => timed(clips), [clips]);
  const total = editLength(clips);
  const filmV = useRef(null);
  const faceV = useRef(null);
  const [T, setT] = useState(0);
  const tRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  playingRef.current = playing;
  const loaded = useRef({ film: "", face: "" });
  const urls = useRef(new Map());
  useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); }, []);
  const urlOf = async (name) => {
    if (!name) return "";
    if (!urls.current.has(name)) { const f = await file(name); if (!f) return ""; urls.current.set(name, URL.createObjectURL(f)); }
    return urls.current.get(name);
  };
  const setSrc = async (v, which, name) => {
    if (!v || loaded.current[which] === name) return;
    loaded.current[which] = name;
    const u = await urlOf(name);
    if (loaded.current[which] !== name) return;
    if (u) v.src = u; else v.removeAttribute("src");
    await new Promise((res) => { if (!u || v.readyState >= 1) res(); else { v.addEventListener("loadedmetadata", res, { once: true }); v.addEventListener("error", res, { once: true }); } });
  };
  // Show video time t: the clip's takes at the right moment.
  const seekTo = async (t, keep = playingRef.current) => {
    const x = Math.max(0, Math.min(total, t));
    tRef.current = x;
    setT(x);
    const hit = clipAt(clips, x);
    if (!hit) return;
    const c = hit.clip;
    const f = filmV.current;
    const fc = faceV.current;
    await Promise.all([setSrc(f, "film", c.film), setSrc(fc, "face", c.face || "")]);
    const src = c.in + hit.local;
    if (f) { f.currentTime = src; f.muted = !!c.face; }
    if (fc) { if (c.face) fc.currentTime = src; fc.muted = !c.face; }
    if (keep) { f?.play().catch(() => {}); if (c.face) fc?.play().catch(() => {}); } else { f?.pause(); fc?.pause(); }
  };
  const play = () => { if (!clips.length) return; if (tRef.current >= total - 0.05) tRef.current = 0; setPlaying(true); seekTo(tRef.current, true); };
  const pause = () => { setPlaying(false); filmV.current?.pause(); faceV.current?.pause(); };
  const toggle = () => (playingRef.current ? pause() : play());
  // While playing: the clock follows the film; at a clip's out, on to the next.
  useEffect(() => {
    if (!playing) return undefined;
    let id = 0;
    let busy = false;
    const tick = () => {
      id = win.requestAnimationFrame(tick);
      const f = filmV.current;
      const hit = clipAt(clips, tRef.current);
      if (!f || !hit || busy) return;
      const c = hit.clip;
      if (f.currentTime >= c.out - 0.01 || f.ended) {
        if (hit.i + 1 >= tl.length) { pause(); tRef.current = total; setT(total); return; }
        busy = true;
        seekTo(tl[hit.i + 1].start, true).finally(() => { busy = false; });
        return;
      }
      tRef.current = c.start + Math.max(0, f.currentTime - c.in);
      setT(tRef.current);
      const fc = faceV.current;
      if (fc && c.face && Math.abs(fc.currentTime - f.currentTime) > 0.12) fc.currentTime = f.currentTime;
    };
    id = win.requestAnimationFrame(tick);
    return () => win.cancelAnimationFrame(id);
  }, [playing, clips]); // eslint-disable-line react-hooks/exhaustive-deps
  // First look, and after an edit while stopped: the frame at the playhead.
  useEffect(() => { if (!playingRef.current && clips.length) seekTo(Math.min(tRef.current, total), false); }, [clips]); // eslint-disable-line react-hooks/exhaustive-deps

  const hit = clipAt(clips, T);
  return { tl, total, filmV, faceV, T, tRef, playing, seekTo, play, pause, toggle, hit };
}
