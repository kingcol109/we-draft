// src/utils/film/liveDrop.js
//
// Live Drop (user, 2026-11-30): C:\KC Holdings\KC Entertainment\Live Drop —
// where Game Review's takes land on their own (no folder to pick) and where
// the graphics package's EDIT pulls them from. It sits in the film library's
// folder (useFilmRoot), so it's the same saved folder handle; writing needs
// one "Allow" click a session (Chrome asks for write separately from read).
//
//   Live Drop\{Player Name}\
//     {Player Name} Game Review take {n}.mp4           the film + mic
//     {Player Name} Game Review take {n} facecam.mp4   the face + mic
//     {Player Name} Game Review take {n}.json          the take's log (recorder.js)
//     {Player Name} Game Review edit.json              the edit (liveEdit.js) — the
//                                                     Live Editor's, read by EDIT
export const LIVE_DROP = "Live Drop";
const EDIT_SUFFIX = " Game Review edit.json";

const safe = (s) => String(s || "Player").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Player";
export const folderName = (who) => safe(who?.name);
export const editFileName = (who) => `${folderName(who)}${EDIT_SUFFIX}`;

/** Live Drop itself (made if it isn't there — needs write). */
export async function liveDropDir(root, create = true) {
  if (!root) return null;
  return root.getDirectoryHandle(LIVE_DROP, { create }).catch(() => null);
}
export async function canWrite(root) {
  const d = await liveDropDir(root, false);
  const h = d || root;
  return !!h && (await h.queryPermission?.({ mode: "readwrite" })) === "granted";
}
/** Ask for write (needs a click). Asks on Live Drop if it's there, else on the film folder (to make it). */
export async function askWrite(root) {
  const d = await liveDropDir(root, false);
  const h = d || root;
  if (!h) return false;
  return (await h.requestPermission({ mode: "readwrite" })) === "granted";
}

/** A player's folder in Live Drop: by name, else one whose edit / takes are his (by key). */
export async function playerDir(root, who, create = false) {
  const top = await liveDropDir(root, create);
  if (!top) return null;
  const named = await top.getDirectoryHandle(folderName(who), { create }).catch(() => null);
  if (named || !who?.key) return named;
  // eslint-disable-next-line no-restricted-syntax
  for await (const h of top.values()) {
    if (h.kind !== "directory") continue; // eslint-disable-line no-continue
    // eslint-disable-next-line no-restricted-syntax
    for await (const [fn, fh] of h.entries()) {
      if (fh.kind !== "file" || !fn.endsWith(".json")) continue; // eslint-disable-line no-continue
      const j = await readJson(fh); // eslint-disable-line no-await-in-loop
      if (j?.player?.key === who.key) return h;
      break; // one log tells whose folder it is
    }
  }
  return null;
}

async function readJson(fh) {
  try { return JSON.parse(await (await fh.getFile()).text()); } catch { return null; }
}

/** The takes in a player's folder, oldest first: { stem, n, film, face, log, dur, size }. */
export async function listTakes(dir) {
  if (!dir) return [];
  const names = new Map();
  // eslint-disable-next-line no-restricted-syntax
  for await (const [name, h] of dir.entries()) if (h.kind === "file") names.set(name, h);
  const out = [];
  for (const [name, h] of names) {
    const m = name.match(/^(.* take (\d+))\.json$/);
    if (!m) continue; // eslint-disable-line no-continue
    const stem = m[1];
    const log = await readJson(h); // eslint-disable-line no-await-in-loop
    if (!log) continue; // eslint-disable-line no-continue
    const film = [...names.keys()].find((n) => n.startsWith(`${stem}.`) && !n.endsWith(".json")) || null;
    const face = [...names.keys()].find((n) => n.startsWith(`${stem} facecam.`)) || null;
    if (!film) continue; // eslint-disable-line no-continue
    const ev = log.events || [];
    const stop = ev.find((e) => e.type === "stop");
    out.push({ stem, n: Number(m[2]), film, face, log, dur: Math.round(((stop?.t ?? ev.reduce((x, e) => Math.max(x, e.t || 0), 0)) || 0)) / 1000, startedAt: log.startedAt || 0 });
  }
  return out.sort((a, b) => a.n - b.n);
}

export async function fileIn(dir, name) {
  if (!dir || !name) return null;
  const h = await dir.getFileHandle(name).catch(() => null);
  return h ? h.getFile() : null;
}

export async function readEdit(dir, who) {
  const h = await dir?.getFileHandle(editFileName(who)).catch(() => null);
  return h ? readJson(h) : null;
}
export async function writeEdit(dir, who, edit) {
  const h = await dir.getFileHandle(editFileName(who), { create: true });
  const w = await h.createWritable();
  await w.write(JSON.stringify({ ...edit, v: 1, player: who, updatedAt: Date.now() }, null, 1));
  await w.close();
}

/** Delete a take's files (and nothing else). */
export async function deleteTake(dir, take) {
  for (const n of [take.film, take.face, `${take.stem}.json`].filter(Boolean)) {
    await dir.removeEntry(n).catch(() => {}); // eslint-disable-line no-await-in-loop
  }
}

/** The take's sound as peaks (max |sample| per slice, `perSec` a second) for the
 *  waveform — streamed (mediabunny), so an hour-long take never sits in memory. */
const peakCache = new Map();
export function peaksOf(file, key, perSec = 40) {
  if (!file) return Promise.resolve(null);
  const k = `${key}|${file.size}|${file.lastModified}`;
  if (!peakCache.has(k)) {
    peakCache.set(k, (async () => {
      const MB = await import("mediabunny");
      const input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
      const track = await input.getPrimaryAudioTrack();
      if (!track) return null;
      const out = [];
      let acc = 0;
      let cnt = 0;
      let per = 0;
      // eslint-disable-next-line no-restricted-syntax
      for await (const wb of new MB.AudioBufferSink(track).buffers()) {
        const b = wb.buffer;
        if (!per) per = Math.max(1, Math.round(b.sampleRate / perSec));
        const d = b.getChannelData(0);
        for (let i = 0; i < d.length; i += 1) {
          const v = Math.abs(d[i]);
          if (v > acc) acc = v;
          cnt += 1;
          if (cnt >= per) { out.push(Math.min(1, acc)); acc = 0; cnt = 0; }
        }
      }
      if (cnt) out.push(Math.min(1, acc));
      return { perSec, peaks: Float32Array.from(out) };
    })().catch(() => null));
  }
  return peakCache.get(k);
}
