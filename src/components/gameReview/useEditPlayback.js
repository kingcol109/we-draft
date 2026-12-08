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
// Gapless (user, 2026-12-08: "the videos have to flow seamless into each
// other with no pause between clips"; measured: ~100 ms frozen at every cut
// and the waiting pair re-loaded while still on screen — a wrong-frame flash).
// Now: play() takes a moment to get going, so the waiting pair is started
// (muted, underneath) that long BEFORE the cut — parked that far ahead of its
// in when it can be — and at the cut it's already moving: it comes on top and
// takes the sound at once. That lead is measured as it goes. The pair that
// went off is only re-used for the clip after once it's underneath.
// It also keeps going when the window's frames stop (a covered pop-out — the
// take used to play to its end and sit there): a timer runs the clock too.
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
  // The waiting pair started early: { k, id, t0, seen (it has drawn a playing frame) }.
  const preroll = useRef(null);
  // How long play() takes to get a frame up (s) — the head start the next clip gets.
  const lead = useRef(0.06);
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
  const cancelPreroll = () => {
    const p = preroll.current;
    if (!p) return;
    preroll.current = null;
    stopPair(p.k);
    parked.current[p.k] = null; // it moved on from where it was parked
  };
  // The next clip, waiting in the hidden pair.
  const prime = (i) => {
    const nx = tl[i + 1];
    const k = 1 - activeRef.current;
    if (!nx) return;
    const cur = tl[i];
    // Runs straight on from this one: nothing to wait.
    if (cur && nx.take === cur.take && Math.abs(nx.in - cur.out) < 0.05) return;
    if (parked.current[k]?.id === nx.id) return;
    // Parked a head start before its in (when there's film there) — started that early, it's on its in at the cut.
    park(k, nx, -Math.min(nx.in, lead.current + 0.03)).catch(() => {});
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
    cancelPreroll();
    try {
      const k = activeRef.current;
      await park(k, hit.clip, hit.local);
      if (gen !== seekGen.current) return; // a newer seek took over
      onClip.current = hit.clip.id;
      setShown(k);
      sound(k, hit.clip);
      stopPair(1 - k);
      if (keep && playingRef.current) {
        run(k, hit.clip);
        // The next clip loads once this one is moving (loading it at the same moment stalled the start).
        const id = hit.clip.id;
        win.setTimeout(() => { if (onClip.current === id) prime(hit.i); }, 700);
      } else prime(hit.i);
    } finally { seeking.current -= 1; }
  };
  const play = () => { if (!clips.length) return; if (tRef.current >= total - 0.05) tRef.current = 0; playingRef.current = true; setPlaying(true); seekTo(tRef.current, true); };
  const pause = () => { playingRef.current = false; setPlaying(false); cancelPreroll(); [0, 1].forEach(stopPair); };
  const toggle = () => (playingRef.current ? pause() : play());

  // The cut to the next clip (pair j, already playing or parked on it).
  const cutTo = (k, j, nx, i, warm) => {
    onClip.current = nx.id;
    sound(j, nx);
    if (!warm) run(j, nx);
    setActive(j);
    if (warm) setShown(j); else reveal(j); // moving already: on top now
    stopPair(k); // (cold: holds its last frame until the new pair is up)
    parked.current[k] = null;
    parked.current[j] = null;
    preroll.current = null;
    const fj = filmRefs[j].current;
    tRef.current = nx.start + (warm && fj ? Math.max(0, fj.currentTime - nx.in) : 0);
    setT(tRef.current);
    // The pair that went off gets the clip after — once it's underneath and the new one is going.
    const id = nx.id;
    win.setTimeout(() => { if (onClip.current === id && shownRef.current === j) prime(i + 1); }, warm ? 250 : 400);
  };
  // Start the waiting pair now, muted, underneath; note when it draws its first playing frame.
  const startPreroll = (j, nx) => {
    const fj = filmRefs[j].current;
    if (!fj) return;
    const p = { k: j, id: nx.id, t0: performance.now(), seen: false };
    preroll.current = p;
    run(j, nx);
    const seen = () => {
      if (preroll.current !== p) return;
      p.seen = true;
      const took = (performance.now() - p.t0) / 1000;
      lead.current = Math.max(0.02, Math.min(0.35, lead.current * 0.5 + took * 0.5));
    };
    if (fj.requestVideoFrameCallback) fj.requestVideoFrameCallback(seen); else win.setTimeout(seen, 120);
  };

  // While playing: the clock follows the film on screen; at a clip's out, the cut.
  useEffect(() => {
    if (!playing) return undefined;
    const step = () => {
      if (seeking.current || !playingRef.current) return;
      const k = activeRef.current;
      const f = filmRefs[k].current;
      if (!f || !tl.length) return;
      // The clip on screen, found by id: after an edit (moved, trimmed) the
      // clock follows the film where that clip now sits.
      const i = tl.findIndex((x) => x.id === onClip.current);
      if (i < 0) { seekTo(Math.min(tRef.current, total), true); return; }
      const c = tl[i];
      if (f.currentTime < c.in - 0.1 && !f.seeking) { seekTo(c.start, true); return; } // its in moved past the film
      const nx = tl[i + 1];
      const j = 1 - k;
      const straightOn = nx && nx.take === c.take && Math.abs(nx.in - c.out) < 0.05;
      const left = (c.out - f.currentTime) / (f.playbackRate || 1); // seconds of real time
      // The head start: the next clip's pair gets going this long before the cut.
      if (nx && !straightOn && !preroll.current && parked.current[j]?.id === nx.id && left <= lead.current + 0.02 && !f.paused) startPreroll(j, nx);
      // The cut, a frame early (a frame is on screen for a frame).
      if (left <= 0.02 || f.ended) {
        if (!nx) { pause(); tRef.current = total; setT(total); return; }
        // Runs straight on: keep playing, the clock moves into the next clip.
        if (straightOn && !f.ended) {
          onClip.current = nx.id;
          tRef.current = nx.start + Math.max(0, f.currentTime - nx.in);
          setT(tRef.current);
          prime(i + 1);
          return;
        }
        const pr = preroll.current;
        if (pr && pr.id === nx.id) {
          // Moving already: cut now. Not yet (play() slow this time): the old one plays on a moment longer.
          if (pr.seen || performance.now() - pr.t0 > 500) cutTo(k, j, nx, i, true);
          return;
        }
        if (parked.current[j]?.id === nx.id) { cutTo(k, j, nx, i, false); return; }
        seekTo(nx.start, true);
        return;
      }
      tRef.current = Math.min(c.end, c.start + Math.max(0, f.currentTime - c.in));
      setT(tRef.current);
      const fc = faceRefs[k].current;
      if (fc && c.face && Math.abs(fc.currentTime - f.currentTime) > 0.12) fc.currentTime = f.currentTime;
    };
    let id = 0;
    const tick = () => { id = win.requestAnimationFrame(tick); step(); };
    id = win.requestAnimationFrame(tick);
    // The window's frames stop when it's covered (a pop-out behind another window): a timer keeps the cuts going.
    const iv = win.setInterval(step, 40);
    // And the videos' own time / end (not slowed like a hidden window's timers).
    const vids = filmRefs.map((r) => r.current).filter(Boolean);
    vids.forEach((v) => { v.addEventListener("timeupdate", step); v.addEventListener("ended", step); });
    return () => {
      win.cancelAnimationFrame(id);
      win.clearInterval(iv);
      vids.forEach((v) => { v.removeEventListener("timeupdate", step); v.removeEventListener("ended", step); });
    };
  }, [playing, clips]); // eslint-disable-line react-hooks/exhaustive-deps
  // First look, and after an edit while stopped: the frame at the playhead (and the next one waiting).
  useEffect(() => { parked.current = [null, null]; if (!playingRef.current && clips.length) seekTo(Math.min(tRef.current, total), false); }, [clips]); // eslint-disable-line react-hooks/exhaustive-deps

  const hit = clipAt(clips, T);
  // For the videos' style: both opaque, stacked, the shown pair on top.
  const pairStyle = (k) => ({ position: k ? "absolute" : "relative", ...(k ? { inset: 0 } : null), zIndex: shown === k ? 2 : 1 });
  return { tl, total, filmV, faceV, filmRefs, faceRefs, active, shown, pairStyle, T, tRef, playing, seekTo, play, pause, toggle, hit };
}
