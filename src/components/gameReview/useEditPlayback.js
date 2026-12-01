// src/components/gameReview/useEditPlayback.js
//
// Plays Game Review's edit (utils/film/liveEdit.js) — its clips back to back —
// the film take and the face cam take kept together. The sound is the face
// cam's (the film's when a take has no face cam). Used by the Live Editor
// pop-out (win = its window, for the frame clock) and the package's EDIT.
//
// No flash between clips (user, 2026-11-30): two pairs of videos. The next
// clip waits in the hidden pair, already on its first frame; at the cut the
// hidden pair starts and is shown, the other stops — no reload, no seek on
// screen. A clip that runs straight on from the last (same take, its in =
// the last one's out) just keeps playing.
//
// Seamless (user, 2026-12-01: "still a weird flash in between clips"): both
// pairs stay opaque and stacked — the one on screen on top (shown / pairStyle)
// — so the waiting pair's frame is really painted (an opacity-0 video can
// come up black for a frame). At the cut the new pair starts a frame early
// and only comes on top once it has drawn a playing frame
// (requestVideoFrameCallback); until then the old pair holds its last frame.
//
// → { filmV, faceV (the pair on screen — .current), filmRefs, faceRefs (both
// pairs, to render), active (0 / 1: which pair is up), T, tl, total, … }.
import { useEffect, useMemo, useRef, useState } from "react";
import { clipAt, editLength, timed } from "../../utils/film/liveEdit";

const ready = (v) => new Promise((res) => {
  if (!v) { res(); return; }
  if (!v.seeking && v.readyState >= 2) { res(); return; }
  const done = () => { v.removeEventListener("seeked", done); v.removeEventListener("loadeddata", done); res(); };
  v.addEventListener("seeked", done);
  v.addEventListener("loadeddata", done);
  setTimeout(done, 1500);
});

export default function useEditPlayback({ clips, file, win = window }) {
  const tl = useMemo(() => timed(clips), [clips]);
  const total = editLength(clips);
  const filmRefs = [useRef(null), useRef(null)];
  const faceRefs = [useRef(null), useRef(null)];
  const [active, setActiveState] = useState(0);
  const activeRef = useRef(0);
  const setActive = (k) => { activeRef.current = k; setActiveState(k); };
  // Which pair is on top (can trail `active` by a frame at a cut).
  const [shown, setShownState] = useState(0);
  const shownRef = useRef(0);
  const setShown = (k) => {
    if (shownRef.current === k) return;
    shownRef.current = k;
    [filmRefs, faceRefs].forEach((rs) => rs.forEach((r, j) => { if (r.current) r.current.style.zIndex = j === k ? "2" : "1"; }));
    setShownState(k);
  };
  // On top once it has drawn a frame (or 150 ms, whichever first).
  const reveal = (k) => {
    const v = filmRefs[k].current;
    if (!v?.requestVideoFrameCallback) { setShown(k); return; }
    let done = false;
    const go = () => { if (done) return; done = true; if (activeRef.current === k) setShown(k); };
    v.requestVideoFrameCallback(go);
    setTimeout(go, 150);
  };
  // The pair on screen, as refs (filmV.current = the shown film video).
  const filmV = useMemo(() => ({ get current() { return filmRefs[activeRef.current].current; } }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const faceV = useMemo(() => ({ get current() { return faceRefs[activeRef.current].current; } }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [T, setT] = useState(0);
  const tRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  playingRef.current = playing;
  // The clip the pair on screen is showing (by id — survives edits), and the
  // seeks in flight: the clock leaves the playhead alone while one is, and an
  // older seek that finishes late does nothing (user, 2026-12-01: the
  // playhead froze / jumped while editing).
  const onClip = useRef(null);
  const seekGen = useRef(0);
  const seeking = useRef(0);
  // What each pair has loaded: { film, face } file names, and the clip it's parked on.
  const loaded = useRef([{ film: "", face: "" }, { film: "", face: "" }]);
  const parked = useRef([null, null]);
  const urls = useRef(new Map());
  useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); }, []);
  const urlOf = async (name) => {
    if (!name) return "";
    if (!urls.current.has(name)) { const f = await file(name); if (!f) return ""; urls.current.set(name, URL.createObjectURL(f)); }
    return urls.current.get(name);
  };
  const setSrc = async (k, which, name) => {
    const v = (which === "film" ? filmRefs : faceRefs)[k].current;
    if (!v || loaded.current[k][which] === name) return;
    loaded.current[k][which] = name;
    const u = await urlOf(name);
    if (loaded.current[k][which] !== name) return;
    if (!u) loaded.current[k][which] = ""; // still saving / missing: load it next time
    if (u) v.src = u; else v.removeAttribute("src");
    await new Promise((res) => { if (!u || v.readyState >= 1) res(); else { v.addEventListener("loadedmetadata", res, { once: true }); v.addEventListener("error", res, { once: true }); } });
  };
  // Pair k on clip c at `local` seconds in, paused, its sound set for when it's up.
  const park = async (k, c, local = 0) => {
    parked.current[k] = null;
    await Promise.all([setSrc(k, "film", c.film), setSrc(k, "face", c.face || "")]);
    const f = filmRefs[k].current;
    const fc = faceRefs[k].current;
    const src = c.in + local;
    if (f) { f.pause(); f.currentTime = src; }
    if (fc && c.face) { fc.pause(); fc.currentTime = src; }
    await Promise.all([ready(f), c.face ? ready(fc) : null]);
    parked.current[k] = { id: c.id, local };
  };
  const sound = (k, c) => {
    [0, 1].forEach((j) => {
      const f = filmRefs[j].current;
      const fc = faceRefs[j].current;
      if (f) f.muted = j !== k || !!c?.face;
      if (fc) fc.muted = j !== k || !c?.face;
    });
  };
  const run = (k, c) => {
    const f = filmRefs[k].current;
    const fc = faceRefs[k].current;
    f?.play().catch(() => {});
    if (c.face) fc?.play().catch(() => {});
  };
  const stopPair = (k) => { filmRefs[k].current?.pause(); faceRefs[k].current?.pause(); };
  // The next clip, waiting in the hidden pair.
  const prime = (i) => {
    const nx = tl[i + 1];
    const k = 1 - activeRef.current;
    if (!nx) return;
    const cur = tl[i];
    // Runs straight on from this one: nothing to wait.
    if (cur && nx.take === cur.take && Math.abs(nx.in - cur.out) < 0.05) return;
    if (parked.current[k]?.id === nx.id) return;
    park(k, nx, 0).catch(() => {});
  };

  // Show video time t (and play on from there when keep).
  const seekTo = async (t, keep = playingRef.current) => {
    const x = Math.max(0, Math.min(total, t));
    tRef.current = x;
    setT(x);
    // Parked without playing = stopped (it used to stay "playing" on a still frame).
    if (!keep && playingRef.current) { playingRef.current = false; setPlaying(false); }
    const hit = clipAt(clips, x);
    if (!hit) return;
    const gen = ++seekGen.current;
    seeking.current += 1;
    try {
      const k = activeRef.current;
      await park(k, hit.clip, hit.local);
      if (gen !== seekGen.current) return; // a newer seek took over
      onClip.current = hit.clip.id;
      setShown(k);
      sound(k, hit.clip);
      stopPair(1 - k);
      if (keep && playingRef.current) run(k, hit.clip);
      prime(hit.i);
    } finally { seeking.current -= 1; }
  };
  const play = () => { if (!clips.length) return; if (tRef.current >= total - 0.05) tRef.current = 0; playingRef.current = true; setPlaying(true); seekTo(tRef.current, true); };
  const pause = () => { playingRef.current = false; setPlaying(false); [0, 1].forEach(stopPair); };
  const toggle = () => (playingRef.current ? pause() : play());

  // While playing: the clock follows the film on screen; at a clip's out, the cut.
  useEffect(() => {
    if (!playing) return undefined;
    let id = 0;
    const tick = () => {
      id = win.requestAnimationFrame(tick);
      if (seeking.current) return;
      const k = activeRef.current;
      const f = filmRefs[k].current;
      if (!f || !tl.length) return;
      // The clip on screen, found by id: after an edit (moved, trimmed) the
      // clock follows the film where that clip now sits.
      const i = tl.findIndex((x) => x.id === onClip.current);
      if (i < 0) { seekTo(Math.min(tRef.current, total), true); return; }
      const c = tl[i];
      const hit = { i, clip: c };
      if (f.currentTime < c.in - 0.1) { seekTo(c.start, true); return; } // its in moved past the film
      // A frame and a half early: play() takes a moment to get going.
      if (f.currentTime >= c.out - 0.05 || f.ended) {
        const nx = tl[hit.i + 1];
        if (!nx) { pause(); tRef.current = total; setT(total); return; }
        // Runs straight on: keep playing, the clock moves into the next clip.
        if (nx.take === c.take && Math.abs(nx.in - c.out) < 0.05 && !f.ended) {
          onClip.current = nx.id;
          tRef.current = nx.start + Math.max(0, f.currentTime - nx.in);
          setT(tRef.current);
          prime(hit.i + 1);
          return;
        }
        const j = 1 - k;
        if (parked.current[j]?.id === nx.id) {
          // The cut: the waiting pair starts and comes up; this one stops.
          onClip.current = nx.id;
          sound(j, nx);
          run(j, nx);
          setActive(j);
          reveal(j);
          stopPair(k); // holds its last frame until the new pair is up
          parked.current[k] = null;
          tRef.current = nx.start;
          setT(nx.start);
          prime(hit.i + 1);
          return;
        }
        seekTo(nx.start, true);
        return;
      }
      tRef.current = c.start + Math.max(0, f.currentTime - c.in);
      setT(tRef.current);
      const fc = faceRefs[k].current;
      if (fc && c.face && Math.abs(fc.currentTime - f.currentTime) > 0.12) fc.currentTime = f.currentTime;
    };
    id = win.requestAnimationFrame(tick);
    return () => win.cancelAnimationFrame(id);
  }, [playing, clips]); // eslint-disable-line react-hooks/exhaustive-deps
  // First look, and after an edit while stopped: the frame at the playhead (and the next one waiting).
  useEffect(() => { parked.current = [null, null]; if (!playingRef.current && clips.length) seekTo(Math.min(tRef.current, total), false); }, [clips]); // eslint-disable-line react-hooks/exhaustive-deps

  const hit = clipAt(clips, T);
  // For the videos' style: both opaque, stacked, the shown pair on top.
  const pairStyle = (k) => ({ position: k ? "absolute" : "relative", ...(k ? { inset: 0 } : null), zIndex: shown === k ? 2 : 1 });
  return { tl, total, filmV, faceV, filmRefs, faceRefs, active, shown, pairStyle, T, tRef, playing, seekTo, play, pause, toggle, hit };
}
