// src/utils/studio/scriptTakes.js
//
// Face cam takes recorded against the script (user, 2026-12-01 — the EDIT
// studio's Record page + the Game Review Live Editor). Each take is read for
// one script part (its log: { part, partLabel }); in the edit it's ONE clip
// (liveEdit's clip shape, so the Live Editor edits it as is) — playId = the
// part, name = the part's label — placed in SCRIPT ORDER:
//   · a re-record (log.replace = a clip id) takes that clip's place;
//   · else a part already in the edit: the new take goes RIGHT AFTER that
//     part's last clip (user, 2026-12-03: "every section is going to take
//     multiple recordings … starting a new one should not wipe the previous
//     unless it is replacing that take, it should just drop right after it");
//   · else it goes after the parts before it in the script.
//   A take already in the edit isn't added again.
import { clipsFromTake } from "../film/liveEdit";

/** A take → its clip (or null when too short). */
export function partClip(take) {
  const [c] = clipsFromTake({ ...take, log: { ...(take.log || {}), only: null, replace: null } });
  if (!c) return null;
  const log = take.log || {};
  // keepFace: a take with its own face cam file beside the main one (NFL
  // Drafthouse's mock — the sim + mic, and the camera) keeps it for the Live Editor.
  return { ...c, playId: log.part || null, part: log.part || null, name: log.partLabel || take.stem, opp: "", year: "", kind: "", n: null, face: log.keepFace ? c.face : null, marks: [] };
}

/** A take's parts (user, 2026-12-08: a roll-on mid-sentence lost the words
 *  between two files — Austin Simmons 3:14): rolling on now keeps the SAME take
 *  recording and logs { type: "part", part, partLabel } at the moment. → one
 *  clip per part, back to back in the one file (no gap, nothing lost). */
export function partClips(take) {
  const base = partClip(take);
  if (!base) return [];
  const log = take.log || {};
  const rolls = (log.events || []).filter((e) => e.type === "part" && e.part);
  if (!rolls.length) return [base];
  const cuts = [{ t: 0, part: log.part, partLabel: log.partLabel }, ...rolls.map((e) => ({ t: Math.round(e.t) / 1000, part: e.part, partLabel: e.partLabel }))];
  return cuts.map((c, k) => {
    const a = Math.max(base.in, c.t);
    const b = k < cuts.length - 1 ? Math.min(base.out, cuts[k + 1].t) : base.out;
    return { ...base, id: k ? `${base.id}p${k}` : base.id, in: Math.round(a * 1000) / 1000, out: Math.round(b * 1000) / 1000, part: c.part || null, playId: c.part || null, name: c.partLabel || base.name };
  }).filter((c) => c.out - c.in >= 0.1);
}

/** A take into the edit, in script order. order = the script's part ids, in order.
 *  (A rolled-on take: each of its parts in its own place.) */
export function addPartTake(edit, take, order = []) {
  const clips = partClips(take);
  if (!clips.length) return edit || { v: 1, clips: [] };
  if ((edit?.clips || []).some((c) => c.take === clips[0].take)) return edit; // already in
  return clips.reduce((e, clip, k) => addClip(e, clip, order, k ? null : take.log?.replace), edit);
}
function addClip(edit, clip, order, rep) {
  const cur = edit?.clips || [];
  const idx = (p) => { const i = order.indexOf(p); return i < 0 ? Infinity : i; };
  let next;
  let i = rep ? cur.findIndex((c) => c.id === rep) : -1;
  if (i >= 0) {
    next = [...cur.slice(0, i), clip, ...cur.slice(i + 1)];
  } else if (cur.some((c) => (c.part ?? c.playId) === clip.part)) {
    let last = -1;
    cur.forEach((c, j) => { if ((c.part ?? c.playId) === clip.part) last = j; });
    next = [...cur.slice(0, last + 1), clip, ...cur.slice(last + 1)];
  } else {
    let j = cur.findIndex((c) => idx(c.part ?? c.playId) > idx(clip.part));
    if (j < 0) j = cur.length;
    next = [...cur.slice(0, j), clip, ...cur.slice(j)];
  }
  return { ...(edit || { v: 1 }), clips: next };
}

/** Each section's start in the edit: where its first part's clip starts.
 *  partSeg: { partId: segKey }. → { segKey: seconds } */
export function sectionStarts(clips, partSeg) {
  const out = {};
  let t = 0;
  (clips || []).forEach((c) => {
    const seg = partSeg[c.part ?? c.playId];
    if (seg && out[seg] == null) out[seg] = Math.round(t * 10) / 10;
    t += Math.max(0, c.out - c.in);
  });
  return out;
}
