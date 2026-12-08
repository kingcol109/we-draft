// src/utils/studio/faceCam.js
//
// The face cam, made of clips (user, 2026-11-28): the admin records 30 s –
// 1 min takes, drops them in the EDIT studio's Face cam editor, trims each
// (in / out, split to cut a flub out of the middle) and orders them. Played
// back to back, they ARE the video's face cam — its clock and its audio —
// so everything else in the studio (sections, plays, export) runs on the
// joined timeline, the same as one long recording did.
//
//   clip: { id, fileId, name, in, out, dur }   (in/out: seconds in its file)
//   span: a clip on the timeline: { ...clip, start, end }
//
// Pure helpers first (tested in studio.test.js), then FaceDeck — the preview
// player that plays the clips back to back like one video element.

import GaplessPlayer from "../film/gaplessPlayer";

export const clipLen = (c) => Math.max(0, (c.out ?? c.dur ?? 0) - (c.in || 0));

// The clips on the timeline, back to back from 0.
export function faceSpans(clips) {
  let at = 0;
  return (clips || []).map((c) => {
    const len = clipLen(c);
    const s = { ...c, start: at, end: at + len };
    at += len;
    return s;
  });
}
export const faceTotal = (clips) => (clips || []).reduce((s, c) => s + clipLen(c), 0);

// Time t of the joined face cam → { i, span, local } (local: seconds in the clip's file).
export function faceAt(spans, t) {
  if (!spans.length) return null;
  let i = spans.findIndex((s) => t < s.end);
  if (i < 0) i = spans.length - 1;
  const span = spans[i];
  return { i, span, local: Math.min(span.out, span.in + Math.max(0, t - span.start)) };
}

// A moment of the joined timeline, held to its clip: { id, local }. Kept so a
// section mark stays on the same words when a clip before it is trimmed,
// moved or taken out.
export function anchorOf(spans, t) {
  const hit = faceAt(spans, t);
  return hit ? { id: hit.span.id, local: hit.local } : null;
}
// …and back to the timeline. A clip that's gone: the next clip still there (by the old order), else the end.
export function timeOf(spans, anchor, oldSpans = []) {
  if (!anchor) return 0;
  const s = spans.find((x) => x.id === anchor.id);
  if (s) return s.start + Math.min(Math.max(0, anchor.local - s.in), s.end - s.start);
  const oldI = oldSpans.findIndex((x) => x.id === anchor.id);
  const next = oldI >= 0 ? oldSpans.slice(oldI + 1).map((o) => spans.find((x) => x.id === o.id)).find(Boolean) : null;
  return next ? next.start : spans.length ? spans[spans.length - 1].end : 0;
}

// The section marks, carried from the old clips to the new ones (each mark
// held to its clip's moment). Marks stay in order and inside the total.
export function remapMarks(marks, oldClips, newClips) {
  if (!marks) return marks;
  const a = faceSpans(oldClips);
  const b = faceSpans(newClips);
  const total = faceTotal(newClips);
  const out = {};
  Object.entries(marks).forEach(([k, v]) => {
    out[k] = Math.round(Math.min(total, timeOf(b, anchorOf(a, v), a)) * 10) / 10;
  });
  return out;
}

// Split a clip at local (its file's seconds) into two — a flub in the middle
// is cut by splitting on both sides of it and taking the middle out.
export function splitClip(clips, id, local, newId) {
  const i = clips.findIndex((c) => c.id === id);
  if (i < 0) return clips;
  const c = clips[i];
  if (local <= c.in + 0.1 || local >= c.out - 0.1) return clips;
  return [...clips.slice(0, i), { ...c, out: local }, { ...c, id: newId, in: local }, ...clips.slice(i + 1)];
}

// The joined face cam for the export: [{ file, in, out }].
export const exportClips = (clips, files) => clips.map((c) => ({ file: files[c.fileId]?.file, in: c.in, out: c.out })).filter((c) => c.file && c.out > c.in);

/**
 * FaceDeck — plays the clips back to back, standing in for the one face cam
 * <video> the studio used to have: currentTime (joined), paused, play(),
 * pause(), readyState, and `video` (what to draw — a canvas with the frame).
 * (user, 2026-12-08: "hitches between the face camera footage … the very
 * beginning of the subsequent clip gets cut off, more noticeable in the
 * audio") — it used to swap <video> elements at each cut, and a <video>'s
 * sound takes a beat to start. Now it's the Live Editor's gapless player
 * (utils/film/gaplessPlayer.js): the takes decoded, their sound back to back
 * on one clock, the picture drawn on that clock. tick() is kept (the studios
 * call it every frame) — the player runs itself.
 */
export class FaceDeck {
  constructor() {
    this.spans = [];
    this.clips = [];
    this.sig = "";
    this.files = {}; // url → File (when the studio has it — else read from the url)
    this.playing = false;
    this.t = 0;
    this.player = null;
    this.canvas = null;
    // No takes yet (user, 2026-11-28 — a portal video prepped before he
    // commits): a plain clock this long, so the plays can be previewed
    // against the script's estimated sections.
    this.vdur = 0;
    this.vat = 0;
  }

  // The player (made when first needed — and again after a destroy: React's dev double mount).
  get gp() {
    if (this.player) return this.player;
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.readyState = 0; // (the studios check readyState on what they draw)
    this.canvas = c;
    this.player = new GaplessPlayer({
      file: async (url) => { if (!this.files[url]) this.files[url] = await (await fetch(url)).blob(); return this.files[url]; },
      onEnd: () => { this.playing = false; this.t = this.duration; },
      onFrame: () => { c.readyState = 2; },
      native: true,
    });
    this.player.setCanvases(c, null);
    this.player.setClips(this.clips);
    return this.player;
  }

  get virtual() { return !this.spans.length && this.vdur > 0; }
  setVirtual(d) {
    const was = this.virtual ? this.currentTime : this.t;
    this.vdur = Math.max(0, d || 0);
    this.t = Math.min(was, this.duration);
    this.vat = performance.now();
  }

  // clips: [{ id, url, in, out, file? }].
  setClips(clips) {
    (clips || []).forEach((c) => { if (c.file) this.files[c.url] = c.file; });
    const sig = JSON.stringify((clips || []).map((c) => [c.id, c.url, c.in, c.out]));
    if (sig === this.sig) return;
    this.sig = sig;
    const t = this.currentTime;
    this.clips = (clips || []).map((c) => ({ id: c.id, film: c.url, face: null, in: c.in, out: c.out }));
    this.spans = faceSpans(clips || []);
    const p = this.gp;
    if (!p) return;
    p.setClips(this.clips);
    const x = Math.min(t, this.duration);
    this.t = x;
    if (this.playing && this.spans.length) p.play(x); else if (this.spans.length) p.show(x);
  }

  get duration() { return this.spans.length ? this.spans[this.spans.length - 1].end : this.vdur; }
  get span() { return faceAt(this.spans, this.currentTime)?.span || null; }
  get video() { return this.spans.length ? (this.gp && this.canvas) : null; }
  get readyState() { return this.video?.readyState || 0; }
  get paused() { return !this.playing; }

  get currentTime() {
    if (this.virtual) return this.playing ? Math.min(this.vdur, this.t + (performance.now() - this.vat) / 1000) : this.t;
    if (this.playing && this.player) return Math.min(this.duration, this.player.now());
    return this.t;
  }
  set currentTime(t) { this.seek(t); }

  seek(t) {
    this.t = Math.max(0, Math.min(this.duration, t));
    this.vat = performance.now();
    if (!this.spans.length) return;
    const p = this.gp;
    if (!p) return;
    if (this.playing) p.play(this.t); else p.show(this.t);
  }

  play() {
    if (this.virtual) {
      if (this.currentTime >= this.duration - 0.05) this.t = 0;
      this.vat = performance.now();
      this.playing = true;
      return Promise.resolve();
    }
    if (!this.spans.length) return Promise.resolve();
    if (this.t >= this.duration - 0.05) this.t = 0;
    this.playing = true;
    this.gp?.play(this.t);
    return Promise.resolve();
  }

  pause() {
    if (this.virtual && this.playing) this.t = this.currentTime;
    if (!this.virtual && this.playing && this.player) this.t = Math.min(this.duration, this.player.pause());
    this.playing = false;
  }

  // The virtual clock's end (the player ends itself).
  tick() {
    if (this.virtual && this.playing && this.currentTime >= this.vdur) { this.pause(); this.t = this.vdur; }
  }

  destroy() {
    this.playing = false;
    this.player?.destroy();
    this.player = null;
    this.canvas = null;
    this.sig = "";
  }
}
