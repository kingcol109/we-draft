// src/utils/mediavineVideo.js
//
// Mediavine-hosted videos (user, 2026-12-25 — the Jeremiah Smith test). A
// video in our `videos` collection can carry MediavineId: the id Mediavine
// gives the same video once it's uploaded there by hand (Mediavine has no
// upload API). With it, the player page plays the video through Mediavine's
// player — pre-roll/mid-roll ads included — instead of only linking out to
// YouTube. Their embed is just a target div; the site-wide Mediavine script
// finds it and builds the player:
//   <div class="mv-video-target mv-video-id-{id}" data-video-id="{id}"></div>

// Whatever was pasted (the whole embed snippet, a data-video-id, or the bare
// id) → the id alone, else "".
export function mediavineIdFrom(input) {
  const s = String(input || "").trim();
  if (!s) return "";
  const m = /data-video-id=["']?([A-Za-z0-9_-]{8,})/.exec(s) || /mv-video-id-([A-Za-z0-9_-]{8,})/.exec(s);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{8,40}$/.test(s) ? s : "";
}

// The test switch: the Mediavine player only shows with ?video=test in the
// URL (kept for the tab's session, so moving around the site keeps it on)
// until the layout is settled. ?video=off ends it.
const KEY = "wdVideoTest";
export function videoTestOn() {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(window.location.search).get("video");
    if (q === "test") sessionStorage.setItem(KEY, "1");
    if (q === "off") sessionStorage.removeItem(KEY);
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
