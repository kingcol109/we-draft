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
 * pause(), readyState, and `video` (the clip element on now, to draw).
 * tick() is called every frame by the studio's preview loop: it moves on to
 * the next clip at a clip's out point.
 */
export class FaceDeck {
  constructor() {
    this.spans = [];
    this.els = {}; // clip id → <video>
    this.i = 0;
    this.playing = false;
    this.t = 0;
    // No takes yet (user, 2026-11-28 — a portal video prepped before he
    // commits): a plain clock this long, so the plays can be previewed
    // against the script's estimated sections.
    this.vdur = 0;
    this.vat = 0;
  }

  get virtual() { return !this.spans.length && this.vdur > 0; }
  setVirtual(d) {
    const was = this.virtual ? this.currentTime : this.t;
    this.vdur = Math.max(0, d || 0);
    this.t = Math.min(was, this.duration);
    this.vat = performance.now();
  }

  // clips: [{ id, url, in, out }] — elements reused by clip id (and remade when its file changes).
  setClips(clips) {
    const keep = {};
    clips.forEach((c) => {
      let el = this.els[c.id];
      if (!el || el.dataset.url !== c.url) {
        el?.pause();
        el = document.createElement("video");
        el.preload = "auto";
        el.playsInline = true;
        el.dataset.url = c.url;
        el.src = c.url;
      }
      keep[c.id] = el;
    });
    Object.entries(this.els).forEach(([id, el]) => { if (!keep[id]) { el.pause(); el.removeAttribute("src"); el.load(); } });
    this.els = keep;
    const t = this.currentTime;
    this.spans = faceSpans(clips);
    this.seek(Math.min(t, this.duration));
  }

  get duration() { return this.spans.length ? this.spans[this.spans.length - 1].end : this.vdur; }
  get span() { return this.spans[this.i] || null; }
  get video() { return this.span ? this.els[this.span.id] : null; }
  get readyState() { return this.video?.readyState || 0; }
  get paused() { return !this.playing; }

  get currentTime() {
    const s = this.span;
    const v = this.video;
    if (this.virtual) return this.playing ? Math.min(this.vdur, this.t + (performance.now() - this.vat) / 1000) : this.t;
    if (!s || !v) return this.t;
    return Math.min(s.end, s.start + Math.max(0, v.currentTime - s.in));
  }
  set currentTime(t) { this.seek(t); }

  seek(t) {
    const hit = faceAt(this.spans, Math.max(0, t));
    this.t = Math.max(0, Math.min(this.duration, t));
    this.vat = performance.now();
    if (!hit) return;
    const was = this.video;
    this.i = hit.i;
    const v = this.video;
    if (was && was !== v) was.pause();
    if (v) {
      v.currentTime = hit.local;
      if (this.playing) v.play().catch(() => {});
    }
    // The next clip ready at its in point, so the cut is quick.
    const n = this.spans[this.i + 1];
    if (n && this.els[n.id] && Math.abs(this.els[n.id].currentTime - n.in) > 0.05) this.els[n.id].currentTime = n.in;
  }

  play() {
    if (this.virtual) {
      if (this.currentTime >= this.duration - 0.05) this.t = 0;
      this.vat = performance.now();
      this.playing = true;
      return Promise.resolve();
    }
    if (!this.spans.length) return Promise.resolve();
    if (this.currentTime >= this.duration - 0.05) this.seek(0);
    this.playing = true;
    return (this.video?.play() || Promise.resolve()).catch((e) => { this.playing = false; throw e; });
  }

  pause() {
    if (this.virtual && this.playing) this.t = this.currentTime;
    this.playing = false;
    Object.values(this.els).forEach((el) => el.pause());
  }

  // At a clip's out: the next clip, or the end.
  tick() {
    if (this.virtual) { if (this.playing && this.currentTime >= this.vdur) { this.pause(); this.t = this.vdur; } return; }
    const s = this.span;
    const v = this.video;
    if (!this.playing || !s || !v) return;
    if (v.currentTime >= s.out - 0.02 || v.ended) {
      if (this.i >= this.spans.length - 1) { this.pause(); this.t = this.duration; return; }
      v.pause();
      this.seek(this.spans[this.i + 1].start);
    }
  }

  destroy() {
    this.pause();
    Object.values(this.els).forEach((el) => { el.removeAttribute("src"); el.load(); });
    this.els = {};
    this.spans = [];
  }
}
