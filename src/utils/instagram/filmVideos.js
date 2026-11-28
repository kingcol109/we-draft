// src/utils/instagram/filmVideos.js
//
// A post's film videos (utils/instagram/filmClip.js) in Storage: rendered
// and uploaded, and re-branded when the post's look changes (a generic
// transfer post → the school he committed to).
//
// A film video on a post (state.videos[]):
//   { path (the final clip, ig-videos/…), cleanPath (the same film, no frame),
//     name, bytes, duration, w, h, brand (the look it was rendered in: the new
//     school's name, "" = generic / not a transfer), film: { items, win } }
import { igApi, uploadVideo } from "./api";
import { gamesByIds } from "../film/data";
import { gameFile, rootAccess, savedRoot } from "../film/library";
import { renderFilmClip, brandClip, svgCanvas, clipLen, CLIP_W, CLIP_H } from "./filmClip";

// A play's clip of a condensed season (clip.path under the film root): the
// File, its .offset the game time of its 0 — as library.js clipFile.
async function clipFile(root, clip) {
  if (!root || !clip?.path) return null;
  const parts = String(clip.path).split("/").filter(Boolean);
  let dir = root;
  for (const d of parts.slice(0, -1)) {
    dir = await dir.getDirectoryHandle(d).catch(() => null); // eslint-disable-line no-await-in-loop
    if (!dir) return null;
  }
  const fh = await dir.getFileHandle(parts[parts.length - 1]).catch(() => null);
  if (!fh) return null;
  const f = await fh.getFile();
  f.offset = Number(clip.start) || 0;
  return f;
}

const asFile = (blob, name) => new File([blob], name, { type: "video/mp4" });

// The film files for some items, from the Film Manager's library folder on
// this computer → { files: { [gameId]: File }, missing: [game names] }.
// ask: may prompt for the folder's permission (a click started it).
export async function filmFilesFor(items, ask = false) {
  const root = await savedRoot();
  const access = root ? await rootAccess(root, ask).catch(() => "denied") : "none";
  if (access !== "granted") return { files: {}, missing: [], access };
  const games = Object.fromEntries((await gamesByIds(items.map((it) => it.gameId)).catch(() => [])).map((g) => [g.id, g]));
  const files = {};
  const missing = [];
  for (const it of items) {
    if (it.gameId in files) continue;
    const g = games[it.gameId];
    let f = g ? await gameFile(root, g).catch(() => null) : null; // eslint-disable-line no-await-in-loop
    if (!f && it.clip?.path) f = await clipFile(root, it.clip).catch(() => null); // eslint-disable-line no-await-in-loop
    files[it.gameId] = f;
    if (!f) missing.push(it.game || it.gameId);
  }
  return { files, missing, access };
}

// Render a clip from the film, upload both copies → the video entry.
export async function renderAndUpload({ items, win, frameSvg, brand = "", name, onPhase = () => {}, isCancelled }) {
  const { files, missing, access } = await filmFilesFor(items, true);
  if (access !== "granted") throw new Error("the Film Manager's folder isn't open on this computer — allow it in Admin → Film Manager");
  if (missing.length) throw new Error(`no film on this computer for ${missing.join(", ")}`);
  const frame = await svgCanvas(frameSvg);
  const { final, clean, duration } = await renderFilmClip({ items, files, frame, win, isCancelled, onProgress: (p) => onPhase(`Rendering · ${p.status}`) });
  onPhase("Uploading the video…");
  const up = await uploadVideo(asFile(final, `${name}.mp4`), (pct) => onPhase(`Uploading the video… ${Math.round(pct * 100)}%`));
  onPhase("Uploading the clean copy…");
  const cl = await uploadVideo(asFile(clean, `${name}-clean.mp4`), (pct) => onPhase(`Uploading the clean copy… ${Math.round(pct * 100)}%`));
  return {
    path: up.path, cleanPath: cl.path, name, bytes: up.bytes, duration: Math.round((duration || clipLen(items)) * 10) / 10, w: CLIP_W, h: CLIP_H,
    brand, film: { items, win },
    // A local preview until the upload's own link is asked for.
    previewBlob: final,
  };
}

// One film video in a new look: from its clean copy (works anywhere the
// bucket answers with CORS — a phone too), else re-rendered from the film
// (the PC with the Film Manager's folder). → the updated entry.
export async function rebrandVideo(v, { frameSvg, brand, onPhase = () => {} }) {
  const frame = await svgCanvas(frameSvg);
  let final = null;
  let viaClean = "";
  if (v.cleanPath) {
    try {
      const { url } = await igApi("video-url", { path: v.cleanPath });
      final = await brandClip({ src: url, frame, onProgress: (p) => onPhase(`New look · ${p.status}`) });
    } catch (e) {
      viaClean = e.message;
    }
  }
  if (!final) {
    const { files, missing, access } = await filmFilesFor(v.film?.items || []);
    if (access !== "granted" || missing.length || !v.film?.items?.length) {
      throw new Error(`couldn't put "${v.name}" in the new look here${viaClean ? ` (the clean copy wouldn't load: ${viaClean})` : ""} — open the post on the PC with the film, or set the bucket's CORS rule (server/instagram/README.md)`);
    }
    final = (await renderFilmClip({ items: v.film.items, files, frame, win: v.film.win, onProgress: (p) => onPhase(`Re-rendering · ${p.status}`) })).final;
  }
  onPhase("Uploading…");
  const up = await uploadVideo(asFile(final, `${v.name}.mp4`), (pct) => onPhase(`Uploading… ${Math.round(pct * 100)}%`));
  return { ...v, path: up.path, bytes: up.bytes, brand: brand || "", previewBlob: final };
}

// Every out-of-date film video in the new look, one at a time. → the new list.
export async function rebrandVideos(videos, { frameSvg, brand, onPhase = () => {} }) {
  const out = [];
  const todo = (videos || []).filter((v) => v.film && (v.brand || "") !== (brand || "")).length;
  let k = 0;
  for (const v of videos || []) {
    if (v.film && (v.brand || "") !== (brand || "")) {
      k += 1;
      const at = k;
      out.push(await rebrandVideo(v, { frameSvg, brand, onPhase: (s) => onPhase(`Video ${at} of ${todo}: ${s}`) })); // eslint-disable-line no-await-in-loop
    } else out.push(v);
  }
  return out;
}

// What a saved post keeps of a video (no blobs).
export const savedVideo = ({ previewBlob, ...v }) => v;
