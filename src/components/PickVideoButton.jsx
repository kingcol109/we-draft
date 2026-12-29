// src/components/PickVideoButton.jsx
//
// The Weekly Mock's play buttons (user, 2026-12-29): every pick whose player
// has a Mediavine video gets one, on the full mock (ViewMock.js) and the team
// mocks (WeeklyTeamMock.jsx). A click plays his video: in the side column's
// player when it's up (sticky, so it's in view at any pick), else — phones,
// narrow windows — right under the button, inside his card. There is only
// ever one player on the page: the last one's target goes when the next
// comes (checked 2026-12-29: Mediavine takes its player down with it and
// fills the new one).
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import PlayerVideoPlayer from "./player/PlayerVideoPlayer";

// The bottom ad plus Mediavine's floating player, in px from the bottom.
const FLOAT_CLEAR = 270;

// What's playing: { key (the pick), video, n (counts clicks) } or null.
// inRail: the side column's player is up.
export function useVideoPlay(inRail) {
  const [playing, setPlaying] = useState(null);
  const tapped = useRef(null);
  const play = useCallback((key, video, el) => {
    tapped.current = el ? { el, top: el.getBoundingClientRect().top } : null;
    setPlaying((p) => ({ key, video, n: (p?.n || 0) + 1 }));
  }, []);
  const stop = useCallback(() => setPlaying(null), []);
  useLayoutEffect(() => {
    const t = tapped.current;
    tapped.current = null;
    if (!playing || !t) return;
    if (inRail) { document.querySelectorAll(".wd-sticky-fit").forEach((el) => { el.scrollTop = 0; }); return; }
    // The player left a spot above this one: keep the button where it was tapped…
    const moved = t.el.getBoundingClientRect().top - t.top;
    if (Math.abs(moved) > 1) window.scrollBy(0, moved);
    // …then bring the whole video into view, clear of the bottom ad and
    // Mediavine's floating player above it (up to just under the round tabs).
    const box = t.el.parentElement?.querySelector(".wd-player-video")?.getBoundingClientRect();
    const over = box ? box.bottom - (window.innerHeight - FLOAT_CLEAR) : 0;
    if (over > 0) window.scrollBy({ top: Math.min(over, Math.max(0, t.el.getBoundingClientRect().top - 130)), behavior: "smooth" });
  }, [playing, inRail]);
  return { playing, play, stop };
}

// video: { mediavineId, video (YouTube link), title, thumb }. on: his is the
// one playing. inline: the player opens here, under the button.
export default function PickVideoButton({ name, video, on, n = 0, inline, onPlay, color, gold, ink, isMobile }) {
  return (
    <div style={{ position: "relative", marginTop: 10 }}>
      <button type="button" onClick={(e) => onPlay(video, e.currentTarget)} aria-label={`Play ${name}'s video`} aria-pressed={on}
        style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: isMobile ? 40 : 34, padding: "4px 14px 4px 5px", borderRadius: 999, cursor: "pointer",
          border: `2px solid ${color}`, background: on ? color : "#fff", color: on ? ink : "#1a1f2b", fontFamily: "inherit", fontSize: 12, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase" }}>
        <span aria-hidden="true" style={{ width: isMobile ? 28 : 24, height: isMobile ? 28 : 24, borderRadius: "50%", display: "grid", placeItems: "center", background: on ? ink : color, color: on ? color : ink }}>
          <svg width="11" height="12" viewBox="0 0 11 12" fill="currentColor"><path d="M1.5 0.8v10.4L10.5 6z" /></svg>
        </span>
        {on ? "Now playing" : "Watch"}
      </button>
      {on && inline && (
        <div style={{ marginTop: 10, maxWidth: 600 }}>
          <PlayerVideoPlayer video={video} play={n} label="" color={color} gold={gold} ink={ink} isMobile={isMobile} />
        </div>
      )}
    </div>
  );
}
