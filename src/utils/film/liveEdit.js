// src/utils/film/liveEdit.js
//
// Game Review's edit list (user, 2026-11-30): what the recorded takes turn
// into. Pure data, no files, so it can be tested (liveDrop.js does the files).
//
//   take   one REC → stop: "{stem}.mp4" (the film + mic), "{stem} facecam.mp4"
//          (the face + mic), "{stem}.json" (its log: t = ms into the take,
//          pauses already taken out; a "play" event each time a play came up).
//   clip   a piece of a take: { id, take (stem), film, face, in, out (seconds
//          into the take), playId, n, name, opp, year, kind (its first play),
//          marks: [{ t, playId, … }] — when each play came up }. A recording
//          is ONE clip (user, 2026-11-30); split it in the Live Editor if wanted.
//   edit   { v: 1, player, clips: [clip] } — the order they play in. The Live
//          Editor reorders, trims, splits and removes clips; a re-recorded
//          play's new take REPLACES that clip where it sits.
//
// The graphics package's EDIT (gameReview/GameReviewEdit.jsx) plays the clips
// back to back: clip.start / clip.end = its place on the video (timed()).

export const MIN_CLIP = 0.3; // seconds — anything shorter is a stray tap, dropped

// Take stems are unique in a player's folder (take 1, take 2, …), so stem + index is.
export const clipId = (stem, i) => `${stem}#${i}`;

const r3 = (x) => Math.round(x * 1000) / 1000;

/** A take's length in seconds (its log's stop, else the last event). */
export function takeLength(log) {
  const ev = log?.events || [];
  const stop = ev.find((e) => e.type === "stop");
  return r3(((stop ? stop.t : ev.reduce((m, e) => Math.max(m, e.t || 0), 0)) || 0) / 1000);
}

/** A take → ONE clip, the whole recording (user, 2026-11-30: "one recording
 *  should be one clip"). It keeps when each play came up (marks: t = seconds
 *  into the take) so the graphic and the chapters still know the play on
 *  screen. Its playId / opp / year are the first play's. */
export function clipsFromTake(take) {
  const log = take.log || {};
  const len = take.dur ?? takeLength(log);
  if (len < MIN_CLIP) return [];
  const playsById = Object.fromEntries((log.plays || []).map((p) => [p.id, p]));
  let marks = (log.events || []).filter((e) => e.type === "play").map((e) => {
    const p = { ...(playsById[e.id] || {}), ...e };
    return { t: r3((e.t || 0) / 1000), playId: p.id || null, n: p.n || null, name: p.name || "", opp: p.opp || "", year: p.year || "", kind: p.kind || "" };
  });
  // A re-record of one play: that play the whole way.
  if (log.only) {
    const p = marks.find((m) => m.playId === log.only) || { ...(playsById[log.only] || {}), playId: log.only };
    marks = [{ ...p, t: 0 }];
  }
  // The same play logged again (after a pause): once. The first play starts the take.
  marks = marks.filter((m, i) => !i || m.playId !== marks[i - 1].playId);
  if (marks.length) marks[0] = { ...marks[0], t: 0 };
  const first = marks[0] || {};
  return [{
    id: clipId(take.stem, 0), take: take.stem, film: take.film, face: take.face || null, in: 0, out: r3(len),
    playId: first.playId || null, n: first.n || null, name: first.name || "", opp: first.opp || "", year: first.year || "", kind: first.kind || "",
    marks,
  }];
}

/** Every play's moment on the video (edit time), in order — from the clips'
 *  marks (a clip without marks: its own play at its start). Consecutive
 *  repeats of a play are one. → [{ t, playId, opp, year, kind, name }]. */
export function playMarks(clips) {
  const out = [];
  timed(clips).forEach((c) => {
    const ms = c.marks?.length ? c.marks : [{ t: c.in, playId: c.playId, opp: c.opp, year: c.year, kind: c.kind, name: c.name }];
    const before = ms.filter((m) => m.t <= c.in);
    const startMark = before[before.length - 1] || ms[0];
    const inside = ms.filter((m) => m.t > c.in && m.t < c.out);
    [{ ...startMark, at: c.start }, ...inside.map((m) => ({ ...m, at: c.start + (m.t - c.in) }))].forEach((m) => {
      const last = out[out.length - 1];
      if (last && last.playId && last.playId === m.playId) return;
      out.push({ t: r3(m.at), playId: m.playId || null, opp: m.opp || "", year: m.year || "", kind: m.kind || "", name: m.name || "" });
    });
  });
  return out;
}

/** The play on screen at video time t: { ...mark, n, total } (n counts plays in the order they come up), or null. */
export function playAt(clips, t) {
  const pm = playMarks(clips);
  if (!pm.length) return null;
  let i = pm.findIndex((m) => m.t > t + 1e-6) - 1;
  if (i < -1) i = pm.length - 1;
  if (i < 0) i = 0;
  return { ...pm[i], n: i + 1, total: pm.length };
}

/** A new take into the edit: a re-record replaces its clip where it sits; anything else goes on the end. */
export function addTake(edit, take) {
  const clips = clipsFromTake(take);
  const cur = edit?.clips || [];
  const rep = take.log?.replace;
  const i = rep ? cur.findIndex((c) => c.id === rep) : -1;
  const next = i >= 0 ? [...cur.slice(0, i), ...clips, ...cur.slice(i + 1)] : [...cur, ...clips];
  return { ...(edit || { v: 1 }), clips: next };
}

/** Takes on disk that the edit has never seen (by stem) — the ones to add. */
export const unseenTakes = (edit, takes) => {
  const seen = new Set([...(edit?.clips || []).map((c) => c.take), ...(edit?.seen || [])]);
  return takes.filter((t) => !seen.has(t.stem));
};

/** Clips with their place on the video: start / end (seconds). */
export function timed(clips) {
  let t = 0;
  return (clips || []).map((c) => { const len = Math.max(0, c.out - c.in); const x = { ...c, start: r3(t), end: r3(t + len) }; t += len; return x; });
}
export const editLength = (clips) => r3((clips || []).reduce((s, c) => s + Math.max(0, c.out - c.in), 0));
/** The clip at video time t (and where in it). */
export function clipAt(clips, t) {
  const tl = timed(clips);
  const i = tl.findIndex((c) => t < c.end);
  const k = i < 0 ? tl.length - 1 : i;
  if (k < 0) return null;
  const c = tl[k];
  return { i: k, clip: c, local: Math.max(0, Math.min(c.end - c.start, t - c.start)) };
}

// ── Edits ──
/** Trim: a new in / out, kept inside the take (0 → its length) and at least MIN_CLIP long. */
export function trim(clips, id, { in: a, out: b }, takeLen = Infinity) {
  return clips.map((c) => {
    if (c.id !== id) return c;
    let i = a ?? c.in;
    let o = b ?? c.out;
    i = Math.max(0, Math.min(i, takeLen));
    o = Math.max(0, Math.min(o, takeLen));
    if (a != null) i = Math.min(i, o - MIN_CLIP);
    if (b != null) o = Math.max(o, i + MIN_CLIP);
    return { ...c, in: r3(Math.max(0, i)), out: r3(o) };
  });
}
/** Split a clip at `at` seconds into the take: two clips. */
export function split(clips, id, at) {
  const i = clips.findIndex((c) => c.id === id);
  if (i < 0) return clips;
  const c = clips[i];
  if (at - c.in < MIN_CLIP || c.out - at < MIN_CLIP) return clips;
  return [...clips.slice(0, i), { ...c, out: r3(at) }, { ...c, id: `${c.id}~${Math.round(at * 1000)}`, in: r3(at) }, ...clips.slice(i + 1)];
}
export const remove = (clips, id) => clips.filter((c) => c.id !== id);
/** Cut a stretch out of the edit (user, 2026-12-01): edit time a..b, across
 *  clips — what's before and after it stays (a clip cut in the middle becomes
 *  two), anything left shorter than MIN_CLIP goes. */
export function cutRange(clips, a, b) {
  const lo = Math.max(0, Math.min(a, b));
  const hi = Math.max(a, b);
  if (hi - lo < 0.01) return clips;
  const out = [];
  timed(clips).forEach(({ start, end, ...c }) => {
    if (end <= lo || start >= hi) { out.push(c); return; }
    const left = start < lo && lo - start >= MIN_CLIP;
    if (left) out.push({ ...c, out: r3(c.in + (lo - start)) });
    if (end > hi && end - hi >= MIN_CLIP) {
      const at = r3(c.in + (hi - start));
      out.push({ ...c, id: left ? `${c.id}~${Math.round(at * 1000)}` : c.id, in: at });
    }
  });
  return out;
}
/** Move clip `id` to position `to` (its index in the list after the move). */
export function move(clips, id, to) {
  const i = clips.findIndex((c) => c.id === id);
  if (i < 0) return clips;
  const rest = clips.filter((c) => c.id !== id);
  const k = Math.max(0, Math.min(rest.length, to));
  return [...rest.slice(0, k), clips[i], ...rest.slice(k)];
}

/** YouTube chapters, from the plays' moments: with sections (secOf: playId →
 *  number), one a section ("Section 2", before the first = "Intro"); without,
 *  one a game ("Play 1 · vs West Virginia '25"). "0:00" first. */
export function chapters(clips, secOf = null) {
  return chaptersText(chapterList(clips, secOf));
}
const chClock = (s) => { const t = Math.floor(s); const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const x = String(t % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
/** The chapters as a list: [{ t, id, label }], the first at 0. id stays put across edits (a
 *  section's number, else the play's id) so a renamed chapter keeps its name (names: { id: label }
 *  — user, 2026-12-01: "let the user edit the chapter names"). intro: an open's length — an
 *  "Intro" chapter at 0 and the rest from its end. */
// hidden: ids taken out; added: [{ id, t, label }] put in by hand (edit time) — user, 2026-12-01:
// "let user get rid of and add chapters". The first chapter always starts at 0 (YouTube's rule).
export function chapterList(clips, secOf = null, { intro = 0, names = {}, hidden = [], added = [] } = {}) {
  const pm = playMarks(clips);
  const useSec = secOf && Object.values(secOf).some((v) => v > 0);
  let out = [];
  pm.forEach((m, i) => {
    const what = m.kind === "hs" ? `High school${m.year ? ` ${m.year}` : ""}` : `${m.opp ? `vs ${m.opp}` : m.name || "Play"}${m.year ? ` '${String(m.year).slice(-2)}` : ""}`;
    const key = useSec ? (secOf[m.playId] ? `Section ${secOf[m.playId]}` : "Intro") : what;
    const label = useSec ? key : `Play ${i + 1} · ${what}`;
    if (!out.length || out[out.length - 1].key !== key) out.push({ t: m.t, key, id: useSec ? key : m.playId || `p${i}`, label });
  });
  if (intro > 0 && out.length) {
    const before = out.filter((x) => x.t < intro);
    const after = out.filter((x) => x.t >= intro);
    if (before.length && (!after.length || after[0].t > intro + 1)) after.unshift({ ...before[before.length - 1], t: intro });
    out = [{ t: 0, key: "intro", id: "intro", label: "Intro" }, ...after];
  } else if (out.length) out[0].t = 0;
  const gone = new Set(hidden);
  out = [...out.filter((x) => !gone.has(x.id)), ...(added || []).filter((x) => x && Number.isFinite(x.t)).map((x) => ({ t: x.t, id: x.id, label: x.label || "Chapter", added: true }))]
    .sort((a, b) => a.t - b.t);
  if (out.length) out[0] = { ...out[0], t: 0 };
  return out.map((x) => ({ t: x.t, id: x.id, label: String(names[x.id] ?? x.label), ...(x.added ? { added: true } : {}) }));
}
export const chaptersText = (list) => list.map((x) => `${chClock(x.t)} ${x.label}`).join("\n");
/** The chapter on at t (and its number): { ...chapter, n, total } or null. */
export function chapterAt(list, t) {
  let i = -1;
  list.forEach((x, k) => { if (x.t <= t + 1e-6) i = k; });
  return i < 0 ? null : { ...list[i], n: i + 1, total: list.length };
}

// ── The run: which plays the review shows, in what order (the studio's list) ──
/** items (the studio's, each with .id) + saved run (ids in order, or null = all as they are) → the run's items. */
export function runOf(items, run) {
  if (!Array.isArray(run)) return items;
  const by = new Map(items.map((x) => [x.id, x]));
  return run.map((id) => by.get(id)).filter(Boolean);
}
export const inRun = (run, id) => !Array.isArray(run) || run.includes(id);
/** Turn a play on (to the end of the run) / off. */
export function toggleRun(items, run, id) {
  const cur = Array.isArray(run) ? run : items.map((x) => x.id);
  return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
}
/** Move a play in the run to index `to`. */
export function moveRun(items, run, id, to) {
  const cur = Array.isArray(run) ? run : items.map((x) => x.id);
  const rest = cur.filter((x) => x !== id);
  if (rest.length === cur.length) return cur;
  const k = Math.max(0, Math.min(rest.length, to));
  return [...rest.slice(0, k), id, ...rest.slice(k)];
}

// ── Sections (user, 2026-11-30): numbers only — a marker dropped on the play
// a section starts at. markers = those plays' ids, in section order (1, 2, …).
export const SECTIONS_KEY = (k) => `wd.gameReview.sections.${k}`;
export function readSections(key) {
  try { const v = JSON.parse(localStorage.getItem(SECTIONS_KEY(key)) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
/** ids in play order → { id: section number } (0 before the first marker). */
export function sectionMap(ids, markers) {
  const out = {};
  let cur = 0;
  ids.forEach((id) => { const k = (markers || []).indexOf(id); if (k >= 0) cur = k + 1; out[id] = cur; });
  return out;
}
/** Markers kept in the order their plays come in the run (so they number 1, 2, … top down). */
export const orderMarkers = (runIds, markers) => [...new Set(markers)].filter((m) => runIds.includes(m)).sort((a, b) => runIds.indexOf(a) - runIds.indexOf(b));

/** Drop a play in the run (user, 2026-11-30: "dragging into another section
 *  should never swap it — it should just add it there"). ids: the run's ids in
 *  order; markers: section starts. dragId: the play moved (or added from
 *  outside the run); targetId: the row it was dropped on (null = the end).
 *  asStart: dropped on that play (true — it goes in that play's section, and
 *  on a section's first play it becomes the section's new first), or on the
 *  section's ⚑ bar (false — the end of the section before).
 *  The sections stay where they are: a moved section-first play hands its
 *  marker to the next play of its section. → { ids, markers }. */
export function dropInRun(ids, markers, dragId, targetId, asStart = true) {
  if (dragId === targetId) return { ids, markers };
  let mk = [...(markers || [])];
  // Out of its old spot: a section's first play leaves the marker to the next one in that section.
  const from = ids.indexOf(dragId);
  if (from >= 0 && mk.includes(dragId)) {
    const next = ids[from + 1];
    mk = next && !mk.includes(next) && next !== targetId ? mk.map((m) => (m === dragId ? next : m)) : mk.filter((m) => m !== dragId);
  }
  const rest = ids.filter((x) => x !== dragId);
  const k = targetId == null ? rest.length : rest.indexOf(targetId);
  const at = k < 0 ? rest.length : k;
  const out = [...rest.slice(0, at), dragId, ...rest.slice(at)];
  // Onto a section's first play: it's that section's new first.
  if (asStart && targetId != null && mk.includes(targetId)) mk = mk.map((m) => (m === targetId ? dragId : m));
  return { ids: out, markers: mk };
}
