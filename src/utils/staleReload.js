// src/utils/staleReload.js — a tab left open across a deploy.
//
// Each deploy replaces the page files, so an older tab that opens a page it
// hasn't loaded yet asks for one that's gone; React then takes the whole site
// down to a blank screen. Reload onto the new version instead: only once the
// screen really is blank (a page still showing is never interrupted), and at
// most once every 30 seconds, so a file that's truly missing can't loop.
const KEY = "wdStaleReload";
const isChunkError = (e) => e?.name === "ChunkLoadError" || /Loading (CSS )?chunk .+ failed/i.test(e?.message || "");

export function installStaleReload() {
  window.addEventListener("error", (ev) => {
    if (!isChunkError(ev.error) && !isChunkError(ev)) return;
    setTimeout(() => {
      if (document.getElementById("root")?.childElementCount) return;
      try {
        if (Date.now() - Number(sessionStorage.getItem(KEY) || 0) < 30000) return;
        sessionStorage.setItem(KEY, String(Date.now()));
      } catch { return; } // no storage, no way to stop a loop
      window.location.reload();
    }, 50);
  });
}
