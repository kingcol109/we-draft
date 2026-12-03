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

/** A take into the edit, in script order. order = the script's part ids, in order. */
export function addPartTake(edit, take, order = []) {
  const clip = partClip(take);
  const cur = edit?.clips || [];
  if (!clip) return edit || { v: 1, clips: [] };
  const idx = (p) => { const i = order.indexOf(p); return i < 0 ? Infinity : i; };
  const rep = take.log?.replace;
  let next;
  let i = rep ? cur.findIndex((c) => c.id === rep) : -1;
  if (i >= 0) {
    next = [...cur.slice(0, i), clip, ...cur.slice(i + 1)];
  } else if (cur.some((c) => c.take === clip.take)) {
    return edit; // already in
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
