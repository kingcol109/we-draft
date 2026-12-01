// src/utils/instagram/filmClip.js
//
// Film Manager plays → an Instagram video slide (user, 2026-11-28). The
// admin picks a player's plays (the Film Manager's filmPlays) into a clip's
// outline, fits each one inside the post's video window (keyframes, like the
// Film Manager's wash), and the browser renders the clip: the film placed
// where it was fitted, the post's frame (spotlight.js spotlightFrame /
// transfer.js transferFrame) over it, 1080×1350 H.264.
//
// Two files come out of one render:
//   final  the film with the frame on it — the slide Instagram gets
//   clean  the same film placement with NO frame, black outside the film
// The clean one is kept (ig-videos, listed on the post) so the frame can be
// swapped later without the film: a Transfer Portal post saved generic
// (We-Draft blue / gold) gets the new school's frame when he commits —
// from the PC (re-rendered from the film) or from a phone (brandClip:
// the clean clip + the new frame).
//
// A clip item: { playId, gameId, in, out (game seconds), keys: [{ t, x, y, w }],
//   label, game (its name), ar (the film's width / height), spot (his Film
//   Manager mark { t, x, y, kind, size } | null), marks (false: leave it off) }
// A key places the WHOLE film frame on the 1080×1350 post: its center at
// (x, y), w wide (its height from the film's shape), at game time t. Between
// keys it eases (smoothstep, as the wash); before the first / after the last
// it holds. No keys: the film covers the window.

import { drawMark, MARK_SIZES } from "../../components/film/FilmPlayer";

export const CLIP_W = 1080;
export const CLIP_H = 1350;
export const CLIP_FPS = 30;
export const CLIP_BITRATE = 8_000_000;
export const DEFAULT_AR = 16 / 9;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The film covering the window, centered on it.
export function coverFit(win, ar = DEFAULT_AR) {
  const w = Math.max(win.w, win.h * ar);
  return { x: win.x + win.w / 2, y: win.y + win.h / 2, w };
}

// The Film Manager's washed view ({ x, y, z } — center normalized to the
// frame, zoom) → a placement that shows that same part of the film filling
// the window.
export function washToFit(view, win, ar = DEFAULT_AR) {
  const z = Math.max(1, view?.z || 1);
  // In film units: the frame is ar × 1; the view is (ar / z) × (1 / z).
  const vw = ar / z;
  const vh = 1 / z;
  const cx = clamp((view?.x ?? 0.5) * ar, vw / 2, ar - vw / 2);
  const cy = clamp(view?.y ?? 0.5, vh / 2, 1 - vh / 2);
  // Post px per film unit, so the view covers the window.
  const s = Math.max(win.w / vw, win.h / vh);
  return { x: win.x + win.w / 2 + (ar / 2 - cx) * s, y: win.y + win.h / 2 + (0.5 - cy) * s, w: ar * s };
}
// His wash keys → fit keys (same times).
export const washKeysToFit = (keys, win, ar) => (keys || []).map((k) => ({ t: k.t, ...washToFit(k, win, ar) }));

// The placement at game time t.
export function fitAt(keys, t, win, ar = DEFAULT_AR) {
  const k = (keys || []).slice().sort((a, b) => a.t - b.t);
  if (!k.length) return coverFit(win, ar);
  if (t <= k[0].t) return k[0];
  if (t >= k[k.length - 1].t) return k[k.length - 1];
  const i = k.findIndex((x) => x.t > t);
  const a = k[i - 1];
  const b = k[i];
  const p = (t - a.t) / (b.t - a.t || 1);
  const e = p * p * (3 - 2 * p);
  return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, w: a.w + (b.w - a.w) * e };
}
// A key set at t (one within 1/10 s is replaced).
export function setKey(keys, key) {
  const rest = (keys || []).filter((k) => Math.abs(k.t - key.t) > 0.1);
  return [...rest, key].sort((a, b) => a.t - b.t);
}
// The draw rect of a placement.
export const fitRect = (f, ar = DEFAULT_AR) => ({ x: f.x - f.w / 2, y: f.y - f.w / ar / 2, w: f.w, h: f.w / ar });

export const itemLen = (it) => Math.max(0, (Number(it.out) || 0) - (Number(it.in) || 0));
export const clipLen = (items) => (items || []).reduce((n, it) => n + itemLen(it), 0);

// His Film Manager mark on a play (tag.spot — a circle or an arrow,
// normalized to the film; an imported one's kind from the Premiere mark).
export const markOf = (tg) => (tg?.spot ? { ...tg.spot, kind: tg.spot.kind || (tg.legacy?.mark === "arrow" ? "arrow" : "circle") } : null);
// Is it up at game time t? As the Film Manager shows it: from the play's
// start until the moment it was put down.
export const spotShowing = (it, t) => !!it?.spot && it.marks !== false && t >= it.in - 0.05 && t <= it.spot.t + 0.05;
// Draws it on the film where the film lands (r: the film's rect).
export function drawSpot(ctx, it, t, r) {
  if (!spotShowing(it, t)) return;
  const s = it.spot;
  const kind = s.kind || "circle";
  drawMark(ctx, kind, r.x + s.x * r.w, r.y + s.y * r.h, (s.size || MARK_SIZES[kind] || MARK_SIZES.circle) * r.h, s.color || "#f6a21d");
}

// A play (filmPlays doc) as an item for this player (his trim, his wash, his mark).
export function playItem(play, key, game, win, ar = DEFAULT_AR) {
  const tag = play.players?.[key] || {};
  const inPt = Number(tag.trim?.in ?? play.in) || 0;
  const outPt = Number(tag.trim?.out ?? play.out) || inPt;
  return {
    playId: play.id, gameId: play.gameId, in: inPt, out: outPt, label: tag.label || "", game: game?.name || play.file || play.gameId,
    ar, keys: tag.wash?.keys?.length ? washKeysToFit(tag.wash.keys, win, ar) : [], fromWash: !!tag.wash?.keys?.length,
    spot: markOf(tag), fmSpot: markOf(tag),
    // His cut (trim reaches from here — up to 30 s past it, this video only).
    cutIn: inPt, cutOut: outPt,
    // The game file's own name (a clip of a condensed season: its path).
    clip: play.clip || null,
  };
}

// An SVG (the frame) → a canvas at the clip's size.
export async function svgCanvas(svg, w = CLIP_W, h = CLIP_H) {
  if (!svg) return null;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error("couldn't draw the frame")); i.src = url; });
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d").drawImage(img, 0, 0, w, h);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const canvasOf = () => { const c = document.createElement("canvas"); c.width = CLIP_W; c.height = CLIP_H; return c; };
async function newOutput(MB, canvas) {
  const target = new MB.BufferTarget();
  const output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const source = new MB.CanvasSource(canvas, { codec: "avc", bitrate: CLIP_BITRATE, keyFrameInterval: 1 });
  output.addVideoTrack(source, { frameRate: CLIP_FPS });
  await output.start();
  return { output, source, target };
}
const blobOf = (o) => new Blob([o.target.buffer], { type: "video/mp4" });

/**
 * Renders a clip from the film on this computer.
 * items: clip items; files: { [gameId]: File } (a clip File's .offset = the
 * game time of its 0); frame: the frame canvas (svgCanvas) or null;
 * win: the window (where the film shows with no keys).
 * → { final: Blob, clean: Blob, duration }
 */
export async function renderFilmClip({ items, files, frame, win, onProgress = () => {}, isCancelled = () => false }) {
  const MB = await import("mediabunny");
  const n = Math.max(1, Math.round(clipLen(items) * CLIP_FPS));
  const clean = canvasOf();
  const final = canvasOf();
  const cctx = clean.getContext("2d");
  const fctx = final.getContext("2d");
  const outs = [await newOutput(MB, final), await newOutput(MB, clean)];
  const sinks = {};
  const sinkFor = async (gid) => {
    if (!sinks[gid]) {
      const file = files[gid];
      if (!file) throw new Error(`the film for ${gid} isn't on this computer`);
      const track = await new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS }).getPrimaryVideoTrack();
      if (!track) throw new Error(`no video in ${file.name}`);
      sinks[gid] = new MB.VideoSampleSink(track);
    }
    return sinks[gid];
  };
  let i = 0;
  try {
    for (const it of items) {
      const off = files[it.gameId]?.offset || 0;
      const frames = Math.max(1, Math.round(itemLen(it) * CLIP_FPS));
      const ts = Array.from({ length: frames }, (_, j) => Math.max(0, it.in + j / CLIP_FPS - off));
      const it2 = (await sinkFor(it.gameId)).samplesAtTimestamps(ts); // eslint-disable-line no-await-in-loop
      for (let j = 0; j < frames; j += 1) {
        if (isCancelled()) throw new Error("cancelled");
        const { value: s } = await it2.next(); // eslint-disable-line no-await-in-loop
        cctx.fillStyle = "#000";
        cctx.fillRect(0, 0, CLIP_W, CLIP_H);
        if (s) {
          const ar = s.displayWidth / s.displayHeight || it.ar || DEFAULT_AR;
          const gt = it.in + j / CLIP_FPS;
          const r = fitRect(fitAt(it.keys, gt, win, ar), ar);
          s.draw(cctx, r.x, r.y, r.w, r.h);
          // His mark, as the Film Manager shows it (on the clean copy too:
          // it's part of the film, not the frame).
          drawSpot(cctx, it, gt, r);
          s.close();
        }
        fctx.drawImage(clean, 0, 0);
        if (frame) fctx.drawImage(frame, 0, 0);
        const t = i / CLIP_FPS;
        await Promise.all(outs.map((o) => o.source.add(t, 1 / CLIP_FPS))); // eslint-disable-line no-await-in-loop
        i += 1;
        if (i % 10 === 0) onProgress({ i, n, status: `Rendering… ${Math.floor((100 * i) / n)}%` });
      }
      await it2.return?.(); // eslint-disable-line no-await-in-loop
    }
    onProgress({ i: n, n, status: "Finishing…" });
    await Promise.all(outs.map((o) => o.output.finalize()));
  } catch (e) {
    await Promise.all(outs.map((o) => o.output.cancel().catch(() => {})));
    throw e;
  }
  return { final: blobOf(outs[0]), clean: blobOf(outs[1]), duration: i / CLIP_FPS };
}

/**
 * A clean clip (a URL or a Blob) with a new frame on it → the final Blob.
 * Works on a phone: no film needed, only the clean clip. A URL has to answer
 * with CORS (the bucket's CORS rule — server/instagram/README.md).
 */
export async function brandClip({ src, frame, onProgress = () => {}, isCancelled = () => false }) {
  const MB = await import("mediabunny");
  const source = typeof src === "string" ? new MB.UrlSource(src) : new MB.BlobSource(src);
  const input = new MB.Input({ source, formats: MB.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("the clean clip has no video");
  const dur = await input.computeDuration().catch(() => 0);
  const canvas = canvasOf();
  const ctx = canvas.getContext("2d");
  const o = await newOutput(MB, canvas);
  const n = Math.max(1, Math.round(dur * CLIP_FPS));
  let i = 0;
  try {
    for await (const s of new MB.VideoSampleSink(track).samples()) {
      if (isCancelled()) { s.close(); throw new Error("cancelled"); }
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, CLIP_W, CLIP_H);
      s.draw(ctx, 0, 0, CLIP_W, CLIP_H);
      const t = s.timestamp;
      const d = s.duration || 1 / CLIP_FPS;
      s.close();
      if (frame) ctx.drawImage(frame, 0, 0);
      await o.source.add(t, d); // eslint-disable-line no-await-in-loop
      i += 1;
      if (i % 10 === 0) onProgress({ i, n, status: `Rendering… ${Math.floor((100 * i) / n)}%` });
    }
    onProgress({ i: n, n, status: "Finishing…" });
    await o.output.finalize();
  } catch (e) {
    await o.output.cancel().catch(() => {});
    throw e;
  }
  return blobOf(o);
}

// What a post's videos need for a look: { brand } is the look a film video
// was rendered in (the new school's name, "" = generic). → the ones out of date.
export const staleVideos = (videos, brand) => (videos || []).filter((v) => v.film && (v.brand || "") !== (brand || ""));
