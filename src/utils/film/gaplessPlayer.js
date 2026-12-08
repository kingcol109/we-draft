// src/utils/film/gaplessPlayer.js
//
// The Live Editor's player (user, 2026-12-08: "the transitions between clips
// is not seamless and there is a hitch"). Two <video> elements swapped at
// each cut can't be seamless — the next one's play() starts on its own clock,
// a frame or two late, its sound a beat after. So no <video> at all:
// Mediabunny (WebCodecs) decodes the takes and
//   · the SOUND is scheduled on one AudioContext, clip after clip, each piece
//     at its exact place on the edit's clock — no gap, no overlap (a 4 ms fade
//     at each cut so a cut mid-word doesn't click). That clock is the master.
//   · the PICTURE: each clip's frames are decoded ahead (the next clip's from
//     1.5 s before its cut) and drawn on one canvas when the clock reaches them.
//     A trimmed in point is frame-exact (decoded from the keyframe before it).
// Stopped: the frame at the playhead (getCanvas). Speed (1.5× / 2×) plays the
// sound faster (higher pitch) with the picture on the same clock.
//
// new GaplessPlayer({ file: async name → File|null, win, onTime(t), onEnd() })
//   .setCanvases(film, face) · .setClips(clips) · .play(t, rate) · .pause()
//   .show(t) (the still at t) · .peek(name, srcTime) (a take's frame — trimming)
//   .now() · .destroy()
import { clipAt, editLength, timed } from "./liveEdit";

const LOOKAHEAD = 1.5; // seconds of sound scheduled ahead; the next clip's frames start decoding this early
const START_DELAY = 0.12; // a moment for the first sound + frames to decode before the clock runs
const FADE = 0.004; // at each cut
const FILM_W = 1280;
const FACE_W = 640;

let MB = null;
const mb = async () => { if (!MB) MB = await import("mediabunny"); return MB; };

// Draws a frame into a canvas, letterboxed (contain).
function drawContain(dst, src, native = false) {
  if (!dst || !src) return;
  // native: the canvas takes the frame's own size (FaceDeck — the studios crop it themselves).
  if (native && (dst.width !== src.width || dst.height !== src.height)) { dst.width = src.width; dst.height = src.height; }
  const ctx = dst.getContext("2d");
  const sw = src.width;
  const sh = src.height;
  const s = Math.min(dst.width / sw, dst.height / sh);
  const w = sw * s;
  const h = sh * s;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, dst.width, dst.height);
  ctx.drawImage(src, (dst.width - w) / 2, (dst.height - h) / 2, w, h);
}
const blank = (dst) => { if (dst) { const ctx = dst.getContext("2d"); ctx.fillStyle = "#000"; ctx.fillRect(0, 0, dst.width, dst.height); } };

// One clip's frames, decoded a few ahead.
class FrameStream {
  constructor(sink, from, to) {
    this.it = sink.canvases(Math.max(0, from), to);
    this.queue = [];
    this.done = false;
    this.closed = false;
    this.filling = false;
    this.fill();
  }

  async fill() {
    if (this.filling) return;
    this.filling = true;
    try {
      while (!this.closed && !this.done && this.queue.length < 4) {
        const r = await this.it.next(); // eslint-disable-line no-await-in-loop
        if (this.closed) break;
        if (r.done) { this.done = true; break; }
        this.queue.push(r.value);
      }
    } catch { this.done = true; }
    this.filling = false;
  }

  // The last frame at or before src time (null: none due yet).
  take(src) {
    let f = null;
    while (this.queue.length && this.queue[0].timestamp <= src + 0.004) f = this.queue.shift();
    if (!this.done && this.queue.length < 4) this.fill();
    return f;
  }

  close() { this.closed = true; this.queue = []; this.it.return?.().catch?.(() => {}); }
}

export default class GaplessPlayer {
  constructor({ file, win = window, onTime = () => {}, onEnd = () => {}, onFrame = () => {}, native = false }) {
    this.onFrame = onFrame;
    this.native = native;
    this.file = file;
    this.win = win;
    this.onTime = onTime;
    this.onEnd = onEnd;
    this.tl = [];
    this.total = 0;
    this.playing = false;
    this.rate = 1;
    this.t0 = 0;
    this.c0 = 0;
    this.gen = 0;
    this.sources = new Map(); // file name → { key, input, video, audio, still }
    this.nodes = new Set();
    this.cur = null; // { id, film: FrameStream, face: FrameStream|null }
    this.next = null;
    this.film = null;
    this.face = null;
    this.ctx = null;
    this.debug = null;
    this.clips = [];
    this.showGen = 0; // (tests) { audio: [{ at, dur }], frames: [{ t, src }] }
    this.loop = this.loop.bind(this);
  }

  setCanvases(film, face) {
    this.film = film;
    this.face = face;
    if (film && !this.native && film.width !== FILM_W) { film.width = FILM_W; film.height = Math.round(FILM_W * 9 / 16); blank(film); }
    if (face && face.width !== FACE_W) { face.width = FACE_W; face.height = Math.round(FACE_W * 9 / 16); blank(face); }
  }

  setClips(clips) {
    this.clips = clips || [];
    this.tl = timed(this.clips);
    this.total = editLength(this.clips);
  }

  audio() {
    if (!this.ctx) {
      const AC = this.win.AudioContext || this.win.webkitAudioContext || window.AudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  // A take's decoders. Re-opened when its file changed (a take that was still saving).
  async source(name) {
    if (!name) return null;
    let f = null;
    try { f = await this.file(name); } catch { f = null; }
    if (!f) return null;
    const key = `${f.size}|${f.lastModified}`;
    const had = this.sources.get(name);
    if (had && had.key === key) return had.ready;
    if (had) { try { had.input?.dispose?.(); } catch { /* gone */ } }
    const entry = { key };
    entry.ready = (async () => {
      const M = await mb();
      const input = new M.Input({ formats: M.ALL_FORMATS, source: new M.BlobSource(f) });
      entry.input = input;
      const [v, a] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
      const canDecodeV = v ? await v.canDecode().catch(() => false) : false;
      const canDecodeA = a ? await a.canDecode().catch(() => false) : false;
      entry.vtrack = canDecodeV ? v : null;
      entry.audio = canDecodeA ? new M.AudioBufferSink(a) : null;
      entry.still = entry.vtrack ? new M.CanvasSink(entry.vtrack, { width: FILM_W, poolSize: 2 }) : null;
      entry.frames = (w) => (entry.vtrack ? new M.CanvasSink(entry.vtrack, { width: w, poolSize: 8 }) : null);
      return entry;
    })().catch(() => { this.sources.delete(name); return null; });
    this.sources.set(name, entry);
    return entry.ready;
  }

  now() {
    if (!this.playing) return this.t0;
    return this.t0 + Math.max(0, this.ctx.currentTime - this.c0) * this.rate;
  }

  ctxAt(t) { return this.c0 + (t - this.t0) / this.rate; }

  play(t = 0, rate = this.rate) {
    this.stopAll();
    const ctx = this.audio();
    ctx.resume?.().catch?.(() => {});
    this.rate = rate || 1;
    this.t0 = Math.max(0, Math.min(this.total, t));
    if (this.t0 >= this.total - 0.02) this.t0 = 0;
    this.c0 = ctx.currentTime + START_DELAY;
    this.playing = true;
    const gen = ++this.gen;
    this.scheduleAudio(gen);
    this.loopId = this.win.requestAnimationFrame(this.loop);
    // The window's frames stop when it's covered: a timer keeps the picture (and the end) going.
    this.iv = this.win.setInterval(() => this.step(), 40);
  }

  pause() {
    const t = this.now();
    this.stopAll();
    this.t0 = t;
    return t;
  }

  stopAll() {
    this.gen += 1;
    this.playing = false;
    this.win.cancelAnimationFrame?.(this.loopId);
    if (this.iv) this.win.clearInterval(this.iv);
    this.iv = 0;
    this.nodes.forEach((n) => { try { n.stop(); } catch { /* not started */ } try { n.disconnect(); } catch { /* gone */ } });
    this.nodes.clear();
    this.cur?.film?.close(); this.cur?.face?.close();
    this.next?.film?.close(); this.next?.face?.close();
    this.cur = null;
    this.next = null;
  }

  destroy() {
    this.stopAll();
    this.sources.forEach((s) => { try { s.input?.dispose?.(); } catch { /* gone */ } });
    this.sources.clear();
    this.ctx?.close?.().catch?.(() => {});
  }

  // ── Sound: every clip's pieces, back to back on the edit's clock ──
  async scheduleAudio(gen) {
    const ctx = this.ctx;
    const first = clipAt(this.clips, this.t0);
    if (!first) return;
    for (let i = first.i; i < this.tl.length; i += 1) {
      if (gen !== this.gen) return;
      const c = this.tl[i];
      const from = i === first.i ? c.in + (this.t0 - c.start) : c.in;
      // eslint-disable-next-line no-await-in-loop
      const src = await this.source(c.face || c.film);
      if (gen !== this.gen) return;
      if (!src?.audio) continue; // eslint-disable-line no-continue
      // Its own gain: a short fade in and out at the cuts.
      const g = ctx.createGain();
      g.connect(this.master);
      const a = Math.max(ctx.currentTime, this.ctxAt(c.start + (from - c.in)));
      const b = this.ctxAt(c.end);
      g.gain.setValueAtTime(0, a);
      g.gain.linearRampToValueAtTime(1, a + FADE);
      g.gain.setValueAtTime(1, Math.max(a + FADE, b - FADE));
      g.gain.linearRampToValueAtTime(0, b);
      try {
        // eslint-disable-next-line no-restricted-syntax
        for await (const wb of src.audio.buffers(Math.max(0, from - 0.05), c.out)) {
          if (gen !== this.gen) return;
          const s = Math.max(wb.timestamp, from);
          const e = Math.min(wb.timestamp + wb.duration, c.out);
          if (e <= s) continue; // eslint-disable-line no-continue
          let when = this.ctxAt(c.start + (s - c.in));
          let offset = s - wb.timestamp;
          let dur = e - s;
          // Don't run far ahead of the clock.
          while (when - ctx.currentTime > LOOKAHEAD) {
            await new Promise((r) => { this.win.setTimeout(r, 120); }); // eslint-disable-line no-await-in-loop
            if (gen !== this.gen) return;
          }
          const late = ctx.currentTime - when;
          if (late > 0) { offset += late * this.rate; dur -= late * this.rate; when = ctx.currentTime; }
          if (dur <= 0.0005) continue; // eslint-disable-line no-continue
          const n = ctx.createBufferSource();
          n.buffer = wb.buffer;
          n.playbackRate.value = this.rate;
          n.connect(g);
          n.start(when, offset, dur);
          n.onended = () => { this.nodes.delete(n); };
          this.nodes.add(n);
          if (this.debug) this.debug.audio.push({ at: when, dur: dur / this.rate, clip: i, src: wb.timestamp + offset, late: Math.max(0, late), now: ctx.currentTime });
        }
      } catch { /* a take that can't be read: silence there */ }
    }
  }

  // ── Picture ──
  async openStreams(i, src) {
    const c = this.tl[i];
    const v = { id: c.id, i, film: null, face: null };
    const [fs, cs] = await Promise.all([this.source(c.film), c.face ? this.source(c.face) : null]);
    const fsink = fs?.frames?.(FILM_W);
    const csink = cs?.frames?.(FACE_W);
    v.film = fsink ? new FrameStream(fsink, src, c.out) : null;
    v.face = csink ? new FrameStream(csink, src, c.out) : null;
    return v;
  }

  loop() {
    if (!this.playing) return;
    this.loopId = this.win.requestAnimationFrame(this.loop);
    this.step();
  }

  step() {
    if (!this.playing) return;
    const t = this.now();
    if (t >= this.total) {
      this.pause();
      this.t0 = this.total;
      this.onTime(this.total);
      this.onEnd();
      return;
    }
    this.onTime(t);
    const i = this.tl.findIndex((c) => t < c.end);
    if (i < 0) return;
    const c = this.tl[i];
    // This clip's frames: the ones decoded ahead, or opened now (a seek / the first clip).
    if (!this.cur || this.cur.id !== c.id) {
      const old = this.cur;
      if (this.next && this.next.id === c.id && !this.next.pending) { this.cur = this.next; this.next = null; } else if (!this.cur?.pending || this.cur.id !== c.id) {
        const gen = this.gen;
        const p = { id: c.id, pending: true };
        this.cur = p;
        this.openStreams(i, c.in + Math.max(0, t - c.start)).then((v) => { if (gen === this.gen && this.cur === p) this.cur = v; else { v.film?.close(); v.face?.close(); } });
      }
      if (old && old !== this.cur && !old.pending) { old.film?.close(); old.face?.close(); }
    }
    // The next clip's, from a little before the cut.
    const nx = this.tl[i + 1];
    if (nx && !this.next && c.end - t < LOOKAHEAD) {
      const gen = this.gen;
      const p = { id: nx.id, pending: true };
      this.next = p;
      this.openStreams(i + 1, nx.in).then((v) => { if (gen === this.gen && this.next === p) this.next = v; else { v.film?.close(); v.face?.close(); } });
    }
    const cur = this.cur;
    if (!cur || cur.pending) return; // (the last frame stays up a moment)
    const src = c.in + (t - c.start);
    const f = cur.film?.take(src);
    if (f) { drawContain(this.film, f.canvas, this.native); this.onFrame(); if (this.debug) this.debug.frames.push({ t, src: f.timestamp, clip: i }); }
    if (!c.face) { if (this.faceBlank !== c.id) { blank(this.face); this.faceBlank = c.id; } } else {
      this.faceBlank = null;
      const g = cur.face?.take(src);
      if (g) drawContain(this.face, g.canvas);
    }
  }

  // ── Stopped: the frame at t ──
  async show(t) {
    this.t0 = Math.max(0, Math.min(this.total, t));
    const want = ++this.showGen;
    const hit = clipAt(this.clips, this.t0);
    if (!hit) { blank(this.film); blank(this.face); return; }
    const c = hit.clip;
    const src = Math.min(c.out - 0.001, c.in + hit.local);
    const [fs, cs] = await Promise.all([this.source(c.film), c.face ? this.source(c.face) : null]);
    if (want !== this.showGen || this.playing) return;
    const [fw, cw] = await Promise.all([fs?.still?.getCanvas(src).catch(() => null), cs?.still?.getCanvas(src).catch(() => null)]);
    if (want !== this.showGen || this.playing) return;
    if (fw) { drawContain(this.film, fw.canvas, this.native); this.onFrame(); }
    if (c.face) { if (cw) drawContain(this.face, cw.canvas); } else blank(this.face);
  }

  // A take's frame (trimming an end while stopped).
  async peek(name, srcTime) {
    if (this.playing) return;
    const want = ++this.showGen;
    const s = await this.source(name);
    const w = await s?.still?.getCanvas(Math.max(0, srcTime)).catch(() => null);
    if (want === this.showGen && !this.playing && w) { drawContain(this.film, w.canvas, this.native); this.onFrame(); }
  }
}

// ── Takes' real lengths ──
// A take's length in its log is the stopwatch (REC → Stop); what the recorder
// actually wrote ends a little sooner — measured 46–80 ms for the sound
// (user, 2026-12-08: the hitch at every cut was that silence + a held frame).
// So a clip running to its take's end ends where the sound and picture do.
const ends = new Map(); // "name|size|modified" → seconds
export async function mediaEnd(file) {
  if (!file) return null;
  const key = `${file.name}|${file.size}|${file.lastModified}`;
  if (ends.has(key)) return ends.get(key);
  let end = null;
  try {
    const M = await mb();
    const input = new M.Input({ formats: M.ALL_FORMATS, source: new M.BlobSource(file) });
    const [v, a] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
    const xs = await Promise.all([v?.computeDuration(), a?.computeDuration()].filter(Boolean));
    if (xs.length) end = Math.min(...xs);
    input.dispose?.();
  } catch { end = null; }
  if (end != null && end > 0) ends.set(key, end);
  return end;
}

/** Clips that run past their take's real end, ended there (never lengthened); takes' dur set to it.
 *  file(name) → File. → { clips, takes, changed } */
export async function fitToMedia({ clips, takes, file }) {
  const byStem = new Map((takes || []).map((t) => [t.stem, t]));
  const stems = [...new Set([...(clips || []).map((c) => c.take), ...byStem.keys()])].filter(Boolean);
  const real = {};
  await Promise.all(stems.map(async (stem) => {
    const t = byStem.get(stem);
    const c = (clips || []).find((x) => x.take === stem);
    const names = [t?.film || c?.film, t?.face || c?.face].filter(Boolean);
    const es = (await Promise.all(names.map(async (n) => mediaEnd(await file(n).catch(() => null))))).filter((x) => x != null);
    if (es.length) real[stem] = Math.round(Math.min(...es) * 1000) / 1000;
  }));
  let changed = false;
  const nextClips = (clips || []).map((c) => {
    const e = real[c.take];
    if (e == null || c.out <= e + 0.002 || e - c.in < 0.1) return c;
    changed = true;
    return { ...c, out: e };
  });
  const nextTakes = (takes || []).map((t) => (real[t.stem] != null && real[t.stem] < t.dur ? { ...t, dur: real[t.stem] } : t));
  return { clips: nextClips, takes: nextTakes, changed };
}
