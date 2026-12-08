// src/components/gameReview/useGaplessPlayback.js
//
// The Live Editor's playback (user, 2026-12-08: seamless, no hitch between
// clips) — utils/film/gaplessPlayer.js: decoded takes, the sound back to back
// on one audio clock, the picture drawn on a canvas. Same shape the editor
// used from useEditPlayback (T, tRef, playing, seekTo, play, pause, toggle),
// with canvases in place of the two <video> pairs.
//
// → { filmCanvas, faceCanvas (refs for <canvas>), T, tRef, playing, seekTo(t, keep),
//     play, pause, toggle, peek(name, srcTime), tl, total }
import { useEffect, useMemo, useRef, useState } from "react";
import GaplessPlayer from "../../utils/film/gaplessPlayer";
import { editLength, timed } from "../../utils/film/liveEdit";

export default function useGaplessPlayback({ clips, file, win = window, rate = 1 }) {
  const tl = useMemo(() => timed(clips), [clips]);
  const total = editLength(clips);
  const filmCanvas = useRef(null);
  const faceCanvas = useRef(null);
  const [T, setT] = useState(0);
  const tRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  const fileRef = useRef(file);
  fileRef.current = file;
  const player = useMemo(() => new GaplessPlayer({
    file: (name) => fileRef.current(name),
    win,
    onTime: (t) => { tRef.current = t; setT(t); },
    onEnd: () => { playingRef.current = false; setPlaying(false); },
  }), [win]);
  useEffect(() => () => player.destroy(), [player]);
  useEffect(() => { player.setCanvases(filmCanvas.current, faceCanvas.current); });

  const play = (from = tRef.current) => {
    if (!clips.length) return;
    player.setClips(clips);
    playingRef.current = true;
    setPlaying(true);
    player.play(from >= total - 0.05 ? 0 : from, rate);
  };
  const pause = () => {
    if (!playingRef.current) return;
    const t = player.pause();
    playingRef.current = false;
    setPlaying(false);
    tRef.current = t;
    setT(t);
  };
  const toggle = () => (playingRef.current ? pause() : play());
  // Show time t (and play on from there when keep).
  const seekTo = (t, keep = playingRef.current) => {
    const x = Math.max(0, Math.min(total, t));
    tRef.current = x;
    setT(x);
    if (keep && playingRef.current) { player.play(x, rate); return; }
    if (playingRef.current) { player.pause(); playingRef.current = false; setPlaying(false); }
    player.setClips(clips);
    player.show(x);
  };
  const peek = (name, srcTime) => player.peek(name, srcTime);

  // An edit (or a new take) while playing: on from the same moment with the new cut; stopped: the frame at the playhead.
  useEffect(() => {
    player.setClips(clips);
    const x = Math.min(tRef.current, editLength(clips));
    if (playingRef.current) player.play(player.now(), rate); else player.show(x);
  }, [clips]); // eslint-disable-line react-hooks/exhaustive-deps
  // Speed: on from here at the new rate.
  useEffect(() => { if (playingRef.current) player.play(player.now(), rate); }, [rate]); // eslint-disable-line react-hooks/exhaustive-deps

  return { filmCanvas, faceCanvas, T, tRef, playing, seekTo, play, pause, toggle, peek, tl, total, player };
}
