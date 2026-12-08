// src/utils/studio/exportFps.js
//
// The frame rate videos are made at (user, 2026-12-08: "make 60 the default"):
// the exports (utils/studio/exportMp4.js) and the camera the Record pages ask
// for (utils/film/recorder.js openCamera). 30 or 60, kept on this computer.
const KEY = "wd.export.fps";
export const FPS_CHOICES = [60, 30];
export function getExportFps() {
  try { return Number(localStorage.getItem(KEY)) === 30 ? 30 : 60; } catch { return 60; }
}
export function setExportFps(v) {
  try { localStorage.setItem(KEY, String(Number(v) === 30 ? 30 : 60)); } catch { /* private window */ }
}

// The size (user, 2026-12-08: graphics fuzzy — "ultra hdef"): 4K draws the graphics at twice the
// scale (sharp, not stretched) and YouTube gives a 4K upload its better encode. 1080 is quicker.
const RES_KEY = "wd.export.res";
export const RES_CHOICES = ["4K", "1080"];
export function getExportRes() {
  try { return localStorage.getItem(RES_KEY) === "1080" ? "1080" : "4K"; } catch { return "4K"; }
}
export function setExportRes(v) {
  try { localStorage.setItem(RES_KEY, v === "1080" ? "1080" : "4K"); } catch { /* private window */ }
}
