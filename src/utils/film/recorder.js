// src/utils/film/recorder.js
//
// The Game Review recorder (user, 2026-11-30: "I record in OBS — is there
// any way we can set up an interface to do it here?"). The Film Manager
// Viewer's YouTube frame is the video; this records it in the browser, with
// no OBS:
//
//   the frame   Chrome's tab capture, cut down to the frame element
//               (Element Capture — RestrictionTarget, Chrome 132+: just
//               that element, nothing that floats over it; else Region
//               Capture — CropTarget: that rectangle of the tab). No cursor.
//               Its size is the frame's size on screen, so full screen
//               (F / ⛶) on a 1080p monitor = a 1920×1080 recording.
//   the voice   the mic (getUserMedia), into the recording.
//   the face    the webcam — shown live in the frame's face cam window (so
//               it's in the frame's recording), and also recorded on its own
//               with the mic (the "face cam" file), to move or re-size later.
//
// Files go straight into a folder the admin picks once a session (File System
// Access, written as they record — an hour-long take never sits in memory):
//   "{name} take {n}.mp4"           the frame + mic
//   "{name} take {n} facecam.mp4"   the webcam + mic
//   "{name} take {n}.json"          the log: what happened when (t = ms
//                                   into the take, pauses taken out) — each
//                                   review play's start, for chapters
// MP4 where Chrome can (Chrome 126+ records H.264 / AAC MP4, which Premiere
// opens); else WebM.
//
// Chrome asks once to share the tab ("Arm"): after that, REC / pause / stop
// can come from the iPad (no click needed on the PC).
//
// Stop is instant for the Live Editor (user, 2026-12-01 — "weird lag" after
// stopping from the iPad): Chrome only finishes a written file on close —
// it hashes / scans the whole multi-GB recording and moves it into place —
// so the files take a while. take.final (set the moment stop() is called)
// is everything the edit needs, the waveform included: the mic's peaks are
// taken live while recording (an AudioWorklet), so nothing is decoded after.
import { getExportFps } from "../studio/exportFps";

const VIDEO_BPS = 16_000_000;
const CAM_BPS = 8_000_000;
const AUDIO_BPS = 192_000;
const SLICE_MS = 1000;
const TYPES = [
  ["video/mp4;codecs=avc1.640028,mp4a.40.2", "mp4"],
  ["video/mp4;codecs=avc1.4d0028,mp4a.40.2", "mp4"],
  ["video/mp4;codecs=avc1,mp4a.40.2", "mp4"],
  ["video/mp4", "mp4"],
  ["video/webm;codecs=vp9,opus", "webm"],
  ["video/webm;codecs=vp8,opus", "webm"],
  ["video/webm", "webm"],
];

/** What this browser can do. */
export function recordSupport() {
  const MR = typeof window !== "undefined" ? window.MediaRecorder : null;
  const type = MR ? TYPES.find(([t]) => MR.isTypeSupported(t)) || null : null;
  return {
    screen: !!navigator.mediaDevices?.getDisplayMedia,
    element: typeof window !== "undefined" && "RestrictionTarget" in window,
    crop: typeof window !== "undefined" && "CropTarget" in window,
    folder: typeof window !== "undefined" && !!window.showDirectoryPicker,
    type: type?.[0] || "", ext: type?.[1] || "", mp4: type?.[1] === "mp4",
    ok: !!(MR && type && navigator.mediaDevices?.getDisplayMedia && window.showDirectoryPicker),
  };
}

/** Cameras and mics (labels show once the camera's been allowed). */
export async function listDevices() {
  const all = await navigator.mediaDevices.enumerateDevices();
  return { cams: all.filter((d) => d.kind === "videoinput"), mics: all.filter((d) => d.kind === "audioinput") };
}

/** The webcam + mic, one stream. The mic is raw, like OBS (user, 2026-12-01:
 *  "copy OBS" — its mic sources have no filters): Chrome's call processing is
 *  all off. Auto gain made the room noise swell in every pause and the voice
 *  level ride up and down; noise suppression gated the background in and out. */
export function openCamera({ camId = "", micId = "" } = {}) {
  return navigator.mediaDevices.getUserMedia({
    video: { ...(camId ? { deviceId: { exact: camId } } : {}), width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: getExportFps() } },
    audio: {
      ...(micId ? { deviceId: { exact: micId } } : {}),
      echoCancellation: false, noiseSuppression: false, autoGainControl: false, voiceIsolation: false,
      channelCount: 1, sampleRate: { ideal: 48000 },
    },
  });
}
export const stopStream = (s) => s?.getTracks().forEach((t) => t.stop());

/** Share this tab, cut down to `el` → the video track (ends if the share is stopped). */
export async function captureElement(el, { fps = 30 } = {}) {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: "browser", frameRate: { ideal: fps, max: 60 }, cursor: "never" },
    audio: false,
    preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude", monitorTypeSurfaces: "exclude",
  });
  const [track] = stream.getVideoTracks();
  try {
    if ("RestrictionTarget" in window && track.restrictTo) await track.restrictTo(await window.RestrictionTarget.fromElement(el));
    else if ("CropTarget" in window && track.cropTo) await track.cropTo(await window.CropTarget.fromElement(el));
  } catch (e) {
    console.error("Recorder: couldn't cut the capture to the frame", e);
  }
  return track;
}

// The mic's loudness while recording: max |sample| per 1/perSec s, pauses out.
const PEAK_WORKLET = `class P extends AudioWorkletProcessor {
  constructor(o) { super(); this.per = o.processorOptions.per; this.acc = 0; this.n = 0; this.on = true; this.port.onmessage = (e) => { this.on = !!e.data.on; }; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && this.on) for (let i = 0; i < ch.length; i += 1) {
      const v = Math.abs(ch[i]); if (v > this.acc) this.acc = v;
      this.n += 1; if (this.n >= this.per) { this.port.postMessage(this.acc); this.acc = 0; this.n = 0; }
    }
    return true;
  }
}
registerProcessor("wd-peaks", P);`;
async function livePeaks(track, perSec = 40) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!track || !AC) return null;
  const ctx = new AC();
  const url = URL.createObjectURL(new Blob([PEAK_WORKLET], { type: "text/javascript" }));
  try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
  const src = ctx.createMediaStreamSource(new MediaStream([track]));
  const node = new AudioWorkletNode(ctx, "wd-peaks", { processorOptions: { per: Math.max(1, Math.round(ctx.sampleRate / perSec)) } });
  const mute = ctx.createGain();
  mute.gain.value = 0;
  src.connect(node).connect(mute).connect(ctx.destination);
  const data = [];
  node.port.onmessage = (e) => data.push(Math.round(Math.min(1, e.data) * 1000) / 1000);
  ctx.resume().catch(() => {});
  return {
    set: (on) => node.port.postMessage({ on }),
    stop(ms) {
      try { src.disconnect(); node.disconnect(); } catch { /* gone */ }
      ctx.close().catch(() => {});
      // Missed most of it (the audio never started)? No peaks — the editor reads the file instead.
      return data.length >= (ms / 1000) * perSec * 0.8 ? { perSec, data } : null;
    },
  };
}

/** Pick the folder the takes go in (asks once a session). */
export const pickFolder = () => window.showDirectoryPicker({ id: "wd-review-takes", mode: "readwrite", startIn: "videos" });

// A file name Windows takes.
const safeName = (s) => String(s || "Game Review").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
// The next free take number in the folder for this name.
async function nextTake(dir, base) {
  let n = 1;
  // eslint-disable-next-line no-restricted-syntax
  for await (const name of dir.keys()) {
    const m = name.startsWith(`${base} take `) && name.slice(base.length + 6).match(/^(\d+)/);
    if (m) n = Math.max(n, Number(m[1]) + 1);
  }
  return n;
}

// One MediaRecorder writing to one file as it goes. The recorder starts at
// once; the file opens behind it (user, 2026-12-01: REC from the iPad took a
// while — opening two files came first) and the first second's data waits
// for it. A keyframe every second (Chrome's default is ~3–7 s apart), so the
// Live Editor's seeks land without decoding seconds of video.
function fileRecorder(dir, fileName, stream, type, bps) {
  const out = dir.getFileHandle(fileName, { create: true }).then((fh) => fh.createWritable());
  let chain = out.then(() => {});
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bps, audioBitsPerSecond: AUDIO_BPS, videoKeyFrameIntervalDuration: 1000 });
  rec.ondataavailable = (e) => { if (e.data?.size) chain = chain.then(async () => (await out).write(e.data)); };
  const stopped = new Promise((res) => { rec.onstop = res; });
  return {
    rec,
    opened: out.then(() => fileName),
    start: () => rec.start(SLICE_MS),
    pause: () => { if (rec.state === "recording") rec.pause(); },
    resume: () => { if (rec.state === "paused") rec.resume(); },
    async stop() {
      if (rec.state !== "inactive") rec.stop();
      await stopped;
      await chain;
      await (await out).close();
      return fileName;
    },
  };
}

/** A take: the frame (+ mic) and, with iso, the face cam (+ mic) — started
 *  together. log(type, data) notes a moment (t = ms into the take, pauses
 *  out). stop() → { files: [names] }. */
export async function startTake({ dir, name, frameTrack, camStream, iso = true, meta = {} }) {
  const sup = recordSupport();
  if (!sup.type) throw new Error("This browser can't record video — use Chrome.");
  const base = safeName(name);
  const n = await nextTake(dir, base);
  const stem = `${base} take ${n}`;
  const mic = camStream?.getAudioTracks()[0] || null;
  const cam = camStream?.getVideoTracks()[0] || null;
  const parts = [];
  parts.push(fileRecorder(dir, `${stem}.${sup.ext}`, new MediaStream([frameTrack, ...(mic ? [mic] : [])]), sup.type, VIDEO_BPS));
  if (iso && cam) parts.push(fileRecorder(dir, `${stem} facecam.${sup.ext}`, new MediaStream([cam, ...(mic ? [mic] : [])]), sup.type, CAM_BPS));
  let peaks = null;
  let peaksAt = 0; // ms into the take the peaks start (padded at the stop)
  const events = [];
  let began = 0;
  let pausedAt = null;
  let pausedMs = 0;
  const elapsed = () => (began ? (pausedAt ?? Date.now()) - began - pausedMs : 0);
  const take = {
    n, stem, type: sup.type,
    get paused() { return pausedAt != null; },
    elapsed,
    log(type, data = {}) { events.push({ t: elapsed(), type, ...data }); },
    pause() { if (pausedAt != null) return; parts.forEach((p) => p.pause()); peaks?.set(false); pausedAt = Date.now(); take.log("pause"); },
    resume() { if (pausedAt == null) return; pausedMs += Date.now() - pausedAt; pausedAt = null; parts.forEach((p) => p.resume()); peaks?.set(true); take.log("resume"); },
    /** take.final is set as soon as this is called (the take as listTakes
     *  would read it); the promise settles once the files are closed. */
    stop() {
      if (pausedAt != null) take.resume();
      take.log("stop");
      const ms = elapsed();
      let pk = peaks?.stop(ms - peaksAt) || null;
      if (pk && peaksAt > 0) pk = { ...pk, data: [...new Array(Math.round((peaksAt / 1000) * pk.perSec)).fill(0), ...pk.data] };
      const log = { v: 1, take: n, name: base, startedAt: began, type: sup.type, ...meta, events, ...(pk ? { peaks: pk } : {}) };
      const film = `${stem}.${sup.ext}`;
      const face = parts.length > 1 ? `${stem} facecam.${sup.ext}` : null;
      take.final = { stem, n, film, face, log, dur: Math.round(ms) / 1000, startedAt: began };
      const t0 = Date.now();
      return (async () => {
        const files = await Promise.all(parts.map((p) => p.stop()));
        const json = await dir.getFileHandle(`${stem}.json`, { create: true }).then((h) => h.createWritable());
        await json.write(JSON.stringify(log, null, 1));
        await json.close();
        return { files: [...files, `${stem}.json`], ms: Date.now() - t0 };
      })();
    },
  };
  parts.forEach((p) => p.start());
  began = Date.now();
  take.log("start");
  // Recording already; now make sure the files opened (else stop and say so).
  try {
    await Promise.all(parts.map((p) => p.opened));
  } catch (e) {
    parts.forEach((p) => { try { p.rec.stop(); } catch { /* stopped */ } });
    throw e;
  }
  peaks = await livePeaks(mic).catch(() => null);
  peaksAt = elapsed();
  if (pausedAt != null) peaks?.set(false);
  return take;
}
