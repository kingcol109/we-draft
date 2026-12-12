// src/utils/studio/exportMp4.js
//
// The Breakdown Studio's export: the finished video, rendered in the
// browser and written straight to a file the admin picks — nothing is
// uploaded, nothing costs anything (user, 2026-11-25).
//
// Mediabunny (npm "mediabunny", loaded only when exporting) reads the MP4s
// and writes the result over WebCodecs — the graphics card's H.264 encoder.
// Each frame: the face cam's frame and the play's frame (decoded from the
// full-game MP4 at exactly the play's source time — sequential decoding, so
// a play is decoded once), drawn into their windows, then the breakdown
// frame and any asset over them. Audio: the face cam's, re-encoded once to
// AAC. One encode from the originals, at a high bitrate — the same single
// generation a Premiere export makes.
import { filmAt } from "./timeline";
import { editOf, srcAt } from "./playFx";

import { getExportFps } from "./exportFps";

// fps: the default (the picked rate is getExportFps — 60 unless set to 30; opts.fps overrides).
export const EXPORT = { fps: 60, videoBitrate: 16_000_000, audioBitrate: 192_000, width: 1920, height: 1080 };

// The source rect that covers a box (center crop).
export function coverRect(sw, sh, box) {
  const s = Math.max(box.w / sw, box.h / sh);
  const w = box.w / s;
  const h = box.h / s;
  return [(sw - w) / 2, (sh - h) / 2, w, h];
}

// Draws a video frame (an HTMLVideoElement, or a mediabunny VideoSample) to cover a box.
export function drawCover(ctx, src, box) {
  if (!src) return;
  if (typeof src.draw === "function" && src.displayWidth) {
    const [sx, sy, sw, sh] = coverRect(src.displayWidth, src.displayHeight, box);
    src.draw(ctx, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
    return;
  }
  const vw = src.videoWidth || src.width;
  const vh = src.videoHeight || src.height;
  if (!vw || !vh) return;
  const [sx, sy, sw, sh] = coverRect(vw, vh, box);
  ctx.drawImage(src, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
}

/**
 * Renders the video to `writable` (a FileSystemWritableFileStream).
 * opts: { duration, faceFile — or faceClips: [{ file, in, out }] (played back to
 *   back; duration = their total), files: { path: File }, layout (filmLayout),
 *   boxesAt(t) → { VID, FACE, hold? } (the windows then; hold: no play on,
 *   keep the last film frame up), overlayAt(t) → Promise<CanvasImageSource|null> (the breakdown
 *   frame), assetAt(t) → Promise<CanvasImageSource|null>, cropAt(item, srcTime,
 *   width, height) → { sx, sy, sw, sh } | null (a washed play's view at that
 *   moment — null: the whole frame), tagAt(ctx, t) (draws the strength /
 *   weakness tag on top), onProgress({ i, n, status }), isCancelled() }
 * No face cam (Ice Cold Cut-Ups — straight film): faceClips: [] and, for the
 *   sound, music (a File: cut at the video's end, silence after it if short)
 *   with fadeOut (seconds, the music fades away at the end).
 * audioOnly: also the sound alone (user, 2026-12-08: "an audio only version"), the same
 *   cut, as a WAV — returned as { audio: Blob } (null with no sound).
 * faceOver: the face cam is drawn over the frame (Game Review's Film Breakdown
 *   Live frame paints the camera's spot), and a FACE box of w 0 hides it.
 */
export async function exportMp4(writable, opts) {
  const MB = await import("mediabunny");
  const { duration, faceFile, faceClips, music = null, fadeOut = 0, files, layout, boxesAt, overlayAt, assetAt = async () => null, cropAt = () => null, fxAt = null, emptyFilm = null, tagAt = null, faceOver = false, audioOnly = false, scale = 1, onProgress = () => {}, isCancelled = () => false } = opts;
  const { width, height } = EXPORT;
  const fps = opts.fps || getExportFps();
  const n = Math.max(1, Math.round(duration * fps));
  onProgress({ i: 0, n, status: "Opening the files…" });

  const open = (file) => new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
  // The face cam: one recording, or clips back to back (utils/studio/faceCam.js).
  const clips = (faceClips || [{ file: faceFile, in: 0, out: duration }]).map((c) => ({ ...c }));
  let at = 0;
  for (const c of clips) {
    const input = open(c.file);
    c.video = await input.getPrimaryVideoTrack(); // eslint-disable-line no-await-in-loop
    c.audio = await input.getPrimaryAudioTrack(); // eslint-disable-line no-await-in-loop
    if (!c.video) throw new Error(`the face cam clip ${c.file?.name || ""} has no video track`);
    c.start = at;
    at += c.out - c.in;
    c.end = at;
  }
  // The sound: the face cam's — or, with none, the music bed from 0 to the end.
  let aclips = clips;
  if (!clips.length && music) {
    const track = await open(music).getPrimaryAudioTrack();
    if (!track) throw new Error(`${music.name} has no sound in it`);
    aclips = [{ file: music, audio: track, in: 0, out: duration, start: 0, end: duration }];
  }
  const withAudio = aclips.find((c) => c.audio);

  // One reader a game file, opened when first needed.
  const sinks = {};
  const sinkFor = async (path) => {
    if (!sinks[path]) {
      const file = files[path];
      if (!file) throw new Error(`missing film: ${path.split(/[\\/]/).pop()}`);
      const track = await open(file).getPrimaryVideoTrack();
      if (!track) throw new Error(`no video in ${file.name}`);
      sinks[path] = new MB.VideoSampleSink(track);
    }
    return sinks[path];
  };

  // scale 2 = 4K (opts.scale): the frame is drawn in 1920×1080 units at twice the pixels, so the
  // graphics stay sharp (the overlays hand in canvases drawn at that scale too).
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingQuality = "high";
  const bitrate = scale > 1 ? (fps > 30 ? 60_000_000 : 45_000_000) : EXPORT.videoBitrate;
  if (MB.canEncodeVideo && !(await MB.canEncodeVideo("avc", { width: canvas.width, height: canvas.height, bitrate }))) {
    throw new Error(`this computer can't make a ${canvas.height}p H.264 video — try 1080`);
  }
  const output = new MB.Output({ format: new MB.Mp4OutputFormat(), target: new MB.StreamTarget(writable, { chunked: true }) });
  const video = new MB.CanvasSource(canvas, { codec: "avc", bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  let audio = null;
  if (withAudio) {
    audio = new MB.AudioBufferSource({ codec: "aac", bitrate: EXPORT.audioBitrate });
    output.addAudioTrack(audio);
  }
  // The sound alone: the same buffers into a WAV (lossless, in memory).
  let wavOut = null;
  let wav = null;
  if (audioOnly && withAudio) {
    wavOut = new MB.Output({ format: new MB.WavOutputFormat(), target: new MB.BufferTarget() });
    wav = new MB.AudioBufferSource({ codec: "pcm-s16" });
    wavOut.addAudioTrack(wav);
    await wavOut.start();
  }
  await output.start();

  // The face cam's frames: each clip's own iterator, from its in point.
  let faceClip = -1;
  let faceIt = null;
  const faceFrame = async (t) => {
    if (!clips.length) return null;
    let k = clips.findIndex((c) => t < c.end);
    if (k < 0) k = clips.length - 1;
    if (k !== faceClip) {
      await faceIt?.return?.();
      faceClip = k;
      const c = clips[k];
      const ts = [];
      for (let j = Math.ceil(c.start * fps - 1e-6); j / fps < c.end && j < n; j += 1) ts.push(c.in + Math.max(0, j / fps - c.start));
      if (!ts.length) ts.push(c.in);
      faceIt = new MB.VideoSampleSink(c.video).samplesAtTimestamps(ts);
    }
    return faceIt.next();
  };

  // Its audio: each clip's in → out, cut to the sample and laid end to end
  // (a clip with no sound: silence its length).
  const rate = withAudio ? withAudio.audio.sampleRate || 48000 : 48000;
  const odd = aclips.find((c) => c.audio && c.audio.sampleRate !== rate);
  if (odd) throw new Error(`the face cam clips' sound doesn't match (${odd.file?.name}: ${odd.audio.sampleRate} Hz, the others ${rate} Hz) — record them all on the same settings`);
  const chans = withAudio ? withAudio.audio.numberOfChannels || 2 : 2;
  const slice = (buf, from, to) => {
    const len = Math.max(0, to - from);
    const out = new AudioBuffer({ length: Math.max(1, len), numberOfChannels: chans, sampleRate: buf ? buf.sampleRate : rate });
    if (buf && len) for (let ch = 0; ch < chans; ch += 1) out.copyToChannel(buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1)).subarray(from, to), ch);
    return len ? out : null;
  };
  // The last fadeOut seconds of the video: the sound fades to nothing.
  const fade = (piece, end) => {
    if (!fadeOut || !piece) return piece;
    const from = end - piece.length / rate;
    if (end <= duration - fadeOut) return piece;
    for (let ch = 0; ch < piece.numberOfChannels; ch += 1) {
      const d = piece.getChannelData(ch);
      for (let i = 0; i < d.length; i += 1) {
        const left = duration - (from + i / rate);
        if (left < fadeOut) d[i] *= Math.max(0, left / fadeOut);
      }
    }
    return piece;
  };
  async function* audioBuffers() {
    for (const c of aclips) {
      const need = Math.round((c.out - c.in) * rate);
      let have = 0;
      if (c.audio) {
        // From a beat before the in point: a sound decoder started cold smears its first ~20 ms (the start of a word, cut).
        for await (const wb of new MB.AudioBufferSink(c.audio).buffers(Math.max(0, c.in - 0.05), c.out)) {
          const buf = wb.buffer;
          const sr = buf.sampleRate;
          if (wb.timestamp + wb.duration <= c.in) continue; // eslint-disable-line no-continue
          // The part of this buffer inside the clip.
          const from = Math.max(0, Math.round((c.in - wb.timestamp) * sr));
          const to = Math.min(buf.length, from + (need - have));
          const piece = slice(buf, from, to);
          if (piece) { have += piece.length; yield { buffer: fade(piece, c.start + have / rate), end: c.start + have / rate }; }
          if (have >= need) break;
        }
      }
      // Short (or silent): pad to its length, so the next clip stays in sync.
      while (have < need) {
        const len = Math.min(rate, need - have);
        have += len;
        yield { buffer: new AudioBuffer({ length: len, numberOfChannels: chans, sampleRate: rate }), end: c.start + have / rate };
      }
    }
  }
  const audioIt = withAudio ? audioBuffers() : null;
  let audioAt = 0;
  let audioDone = !audioIt;
  const pumpAudio = async (until) => {
    while (!audioDone && audioAt < until) {
      const r = await audioIt.next(); // eslint-disable-line no-await-in-loop
      if (r.done) { audioDone = true; break; }
      await audio.add(r.value.buffer); // eslint-disable-line no-await-in-loop
      if (wav) await wav.add(r.value.buffer); // eslint-disable-line no-await-in-loop
      audioAt = r.value.end;
    }
  };

  // The play on screen: its sample iterator, made when it starts.
  let cur = null;
  let last = null; // the last film frame, full size
  try {
    for (let i = 0; i < n; i += 1) {
      if (isCancelled()) throw new Error("cancelled");
      const t = i / fps;
      await pumpAudio(t + 1); // eslint-disable-line no-await-in-loop
      const hit = filmAt(layout, t);
      if (!hit || hit.item !== cur?.item) {
        if (cur) await cur.it.return?.(); // eslint-disable-line no-await-in-loop
        cur = null;
        if (hit) {
          // Every output frame inside this play → its source time.
          let j = i;
          const src = [];
          // A clip (condensed season): its File.offset is the game time of its 0.
          const off = files[hit.item.src.path]?.offset || 0;
          // (Its edits: pauses hold a frame, rewinds run back — playFx.srcAt.)
          const ed = editOf(hit.item);
          while (j < n && j / fps < hit.item.end) { src.push(Math.max(0, srcAt(hit.item, j / fps - hit.item.start, ed).src - off)); j += 1; }
          const sink = await sinkFor(hit.item.src.path); // eslint-disable-line no-await-in-loop
          cur = { item: hit.item, it: sink.samplesAtTimestamps(src), off };
        }
      }
      const [fr, pl, ov, as] = await Promise.all([ // eslint-disable-line no-await-in-loop
        faceFrame(t), cur ? cur.it.next() : null, overlayAt(t), assetAt(t),
      ]);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
      const playSample = pl?.value || null;
      const faceSample = fr?.value || null;
      const { VID, FACE, hold } = boxesAt(t);
      if (playSample) {
        // Kept (as the last film frame) for a hold — the zoom out of the intro.
        if (!last) { last = document.createElement("canvas"); last.width = canvas.width; last.height = canvas.height; }
        // Washed: its crop at this moment of the play, filling the frame.
        // At the film frame's OWN time (user, 2026-12-08: film choppy at 60 fps) — 30 fps film shows each
        // frame twice; a crop timed by the output clock kept panning between the two copies (a stutter).
        const crop = cropAt(cur.item, playSample.timestamp + cur.off, playSample.displayWidth, playSample.displayHeight);
        if (crop) playSample.draw(last.getContext("2d"), crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, last.width, last.height);
        else drawCover(last.getContext("2d"), playSample, { x: 0, y: 0, w: last.width, h: last.height });
        drawCover(ctx, last, VID);
      } else if (hold && last) drawCover(ctx, last, VID);
      else if (emptyFilm) emptyFilm(ctx, VID); // no film here: the quiet stand-in
      // A play's circles / drawings, over the film.
      if (fxAt && cur) await fxAt(ctx, cur.item, t - cur.item.start, VID); // eslint-disable-line no-await-in-loop
      if (faceSample && !faceOver) drawCover(ctx, faceSample, FACE);
      if (ov) ctx.drawImage(ov, 0, 0, width, height);
      // (Game Review: the face cam sits in a spot the frame paints over — on top.)
      if (faceSample && faceOver && FACE.w > 0) drawCover(ctx, faceSample, FACE);
      playSample?.close();
      faceSample?.close();
      if (as) ctx.drawImage(as, 0, 0, width, height);
      if (tagAt) tagAt(ctx, t);
      await video.add(t, 1 / fps); // eslint-disable-line no-await-in-loop
      if (i % 15 === 0) onProgress({ i, n, status: `Rendering… ${Math.floor((100 * (i + 1)) / n)}%` }); // (a percentage — user, 2026-12-01)
    }
    await pumpAudio(Infinity);
    onProgress({ i: n, n, status: "Finishing the file…" });
    await output.finalize();
    if (wavOut) {
      await wavOut.finalize();
      return { audio: new Blob([wavOut.target.buffer], { type: "audio/wav" }) };
    }
    return { audio: null };
  } catch (e) {
    await output.cancel().catch(() => {});
    if (wavOut) await wavOut.cancel().catch(() => {});
    throw e;
  } finally {
    if (cur) await cur.it.return?.().catch(() => {});
    await faceIt?.return?.().catch(() => {});
  }
}
