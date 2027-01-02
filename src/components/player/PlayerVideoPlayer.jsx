// src/components/player/PlayerVideoPlayer.jsx
//
// The player page's fixed video player (user, 2026-12-25 — WIP, behind
// ?video=test: utils/mediavineVideo.js videoTestOn). Replaces the Videos
// dropdown with one player for his newest video: top of the right column on
// desktop, right under the hero on phones.
//
// A video with a MediavineId plays through Mediavine's player (ads in it):
// their embed is a bare target div the site-wide Mediavine script fills.
// Mediavine wants its targets on the page from the start and never
// re-created, so the div goes down on the first render whenever the network
// runs here (useAdsState().mount) and stays keyed to the video id.
// Members (ad-free — wd-no-ads keeps Mediavine out entirely), ad blockers, a
// video with no MediavineId, or a target Mediavine still hasn't filled after
// a few seconds all get the YouTube version in the same spot instead.
// Under it: his video's title, linked to it on YouTube, and one Subscribe
// button for the channel (user, 2027-01-02; it was "Watch on YouTube").
import { useEffect, useRef, useState } from "react";
import { useAdsState } from "../../ads/adRuntime";

// sub_confirmation: the channel opens with YouTube's own subscribe pop-up up.
const SUBSCRIBE_URL = "https://www.youtube.com/@kingcoldsports?sub_confirmation=1";
// Counted in Google Analytics: video_subscribe_click / video_title_click.
const count = (event, title) => { try { window.gtag?.("event", event, { video_title: title || "", page_path: window.location.pathname }); } catch { /* blocked */ } };

const FILL_WAIT_MS = 6000;
const PLAY_WAIT_MS = 30000;

function youTubeId(url) {
  const s = String(url || "");
  const m = /youtube\.com\/shorts\/([A-Za-z0-9_-]{6,})/.exec(s) || /youtube\.com\/embed\/([A-Za-z0-9_-]{6,})/.exec(s)
    || /[?&]v=([A-Za-z0-9_-]{6,})/.exec(s) || /youtu\.be\/([A-Za-z0-9_-]{6,})/.exec(s);
  return m ? m[1] : "";
}

// Thumbnail first, the YouTube iframe only once clicked (keeps the page light).
function YouTubeLite({ url, thumb, title, autoPlay = false }) {
  const id = youTubeId(url);
  const [play, setPlay] = useState(autoPlay);
  if (!id) return null;
  if (play) {
    return (
      <iframe title={title || "Video"} src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} />
    );
  }
  const img = thumb || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  return (
    <button type="button" onClick={() => setPlay(true)} aria-label={`Play ${title || "video"}`}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", padding: 0, border: 0, cursor: "pointer", background: "#000" }}>
      <img src={img} alt="" referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      <span style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: 58, height: 58, borderRadius: "50%",
        background: "rgba(0,0,0,.72)", border: "3px solid #fff", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 22, paddingLeft: 4 }}>▶</span>
    </button>
  );
}

// fallback: a YouTube video to show when `video` has none of its own (a
// Holder Video is Mediavine only — admin/HolderVideos.jsx) and Mediavine
// doesn't play (members, ad blockers). Nothing at all when neither plays.
// Mediavine's player ends in an "ad reporter" footer (its Report this ad
// link, blank between ads) — kept (an ad-quality feature), but it
// collapses to nothing between ads (the reporter is 0x0 then), so there's no
// empty band. Mediavine's own small title strip is hidden: ours stays under
// the video in the same style as before the player loads, so the card
// doesn't jump when it fills (user, 2026-12-26).
const MV_CSS = `.wd-player-video .mv-ad-reporter-footer { background: transparent !important; height: auto !important; min-height: 0 !important; padding: 0 8px !important; color: #4b5563 !important; }
.wd-player-video .mv-ad-reporter-footer a, .wd-player-video .mv-ad-reporter-footer button { color: #4b5563 !important; }
.wd-player-video .mv-title-container, .wd-player-video .mv-title-close-button { display: none !important; }
.wd-player-video .mv-video-target > div:not(.mv-ad-reporter-footer) { height: auto !important; min-height: 0 !important; aspect-ratio: 16 / 9; }
.wd-player-video .mv-component-container { height: auto !important; min-height: 0 !important; margin: 0 !important; }
.wd-player-video .mv-video-container { margin: 0 !important; }
.wd-player-video .mv-video-container, .wd-player-video .mv-video-container * { border-radius: 0 !important; }`;
// ink: the header's text color (a light team color takes dark text).
// play: above 0, the reader asked for this video (a pick's play button,
// components/PickVideoButton.jsx) — it starts by itself once it's in; a
// higher number starts it again.
// label: the header (a class video on a page with none of its own reads
// "2027 class film" — utils/video/classVideos.js); "" for none.
export default function PlayerVideoPlayer({ video: picked, fallback = null, color = "#0055a5", gold = "#f6a21d", ink = "#fff", isMobile = false, label = "Watch", play = 0 }) {
  const video = picked?.video ? picked : { ...picked, video: fallback?.video || "", thumb: fallback?.thumb || "", title: fallback?.title || picked?.title || "" };
  const { mount, live } = useAdsState();
  const mvId = video?.mediavineId || "";
  const useMv = !!mvId && mount;
  const targetRef = useRef(null);
  // "wait" until Mediavine fills the target (or gives up), then "mv" / "yt".
  const [state, setState] = useState(useMv ? "wait" : "yt");

  useEffect(() => {
    if (!useMv) { setState("yt"); return undefined; }
    if (!live) { setState("yt"); return undefined; } // member / before ads may run
    setState("wait");
    const started = Date.now();
    const iv = setInterval(() => {
      const el = targetRef.current;
      const filled = el && el.childElementCount > 0 && el.offsetHeight > 20;
      if (filled) {
        setState("mv");
        clearInterval(iv);
      }
      else if (Date.now() - started > FILL_WAIT_MS) { setState("yt"); clearInterval(iv); }
    }, 300);
    return () => clearInterval(iv);
  }, [useMv, live, mvId]);

  // Asked for: press Mediavine's own play button once it's up — a few
  // seconds in while the page is still loading. Stops if he's already playing.
  useEffect(() => {
    if (!play || state !== "mv") return undefined;
    const started = Date.now();
    const iv = setInterval(() => {
      const el = targetRef.current;
      const btn = el?.querySelector(".mv-ctp-play-button");
      const vid = el?.querySelector("video.mv-video-element");
      if ((vid && (!vid.paused || vid.currentTime > 0)) || Date.now() - started > PLAY_WAIT_MS) clearInterval(iv);
      else if (btn && btn.offsetWidth > 0) { btn.click(); clearInterval(iv); }
    }, 150);
    return () => clearInterval(iv);
  }, [play, state, mvId]);

  if (!video?.video && !mvId) return null;
  const showYt = state === "yt";
  if (showYt && !video.video) return null;

  return (
    <div className="wd-player-video" style={{ background: "#fff", borderRadius: isMobile ? 12 : 10, overflow: "hidden", border: `2px solid ${color}`, boxShadow: "0 6px 18px rgba(0,0,0,.08)" }}>
      <style>{MV_CSS}</style>
      {label && <div style={{ background: color, color: ink, padding: "8px 12px", display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: gold, flex: "none" }} />
        <span style={{ fontWeight: 900, fontSize: 13, letterSpacing: ".08em", textTransform: "uppercase" }}>{label}</span>
      </div>}
      {useMv && (
        // Mediavine's own target — always here once mounted; hidden (not
        // removed) while the YouTube version stands in.
        <div style={{ display: showYt ? "none" : "block", minHeight: state === "wait" ? (isMobile ? 190 : 170) : 0, background: state === "wait" ? "#0b1220" : "transparent" }}>
          <div key={mvId} ref={targetRef} className={`mv-video-target mv-video-id-${mvId}`} data-video-id={mvId} />
        </div>
      )}
      {showYt && (
        <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#000" }}>
          <YouTubeLite key={`${video.video}|${play}`} autoPlay={play > 0} url={video.video} thumb={video.thumb} title={video.title} />
        </div>
      )}
      <div style={{ padding: "10px 12px 12px" }}>
        {video.title && (
          <div style={{ fontWeight: 900, fontSize: 13, lineHeight: 1.25, color: "#111827", textTransform: "uppercase", letterSpacing: ".02em" }}>
            {video.video ? <a href={video.video} target="_blank" rel="noopener noreferrer" title="Watch on YouTube" onClick={() => count("video_title_click", video.title)} style={{ color: "inherit", textDecoration: "none" }}>{video.title}</a> : video.title}
          </div>
        )}
          <a href={SUBSCRIBE_URL} target="_blank" rel="noopener noreferrer" onClick={() => count("video_subscribe_click", video.title)}
            style={{ marginTop: video.title ? 10 : 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "9px 12px", borderRadius: 8,
              background: "#ff0033", color: "#fff", fontWeight: 900, fontSize: 12, letterSpacing: ".08em", textTransform: "uppercase", textDecoration: "none" }}>
            <svg width="18" height="13" viewBox="0 0 18 13" aria-hidden="true"><rect width="18" height="13" rx="3.5" fill="#fff" /><path d="M7 3.6v5.8L12 6.5z" fill="#ff0033" /></svg>
            Subscribe on YouTube
          </a>
      </div>
    </div>
  );
}
