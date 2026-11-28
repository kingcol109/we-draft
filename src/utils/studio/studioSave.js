// src/utils/studio/studioSave.js
//
// The EDIT studio's play work, kept in the cloud (user, 2026-11-28): a
// portal video is prepped weeks before he commits, and a draft video's plays
// get reused for his Draft Reaction — so the work can't live in one browser.
//
// videoEdits/{mode}_{playerId} (admin-only): the plays in each section
// (assign — trims, pauses, rewinds, circles, drawings, tags), the plays set
// aside per section, loop, the section pins, and whether a face cam is in
// (hasFace). The face cam files themselves stay on the computer that has them.
// The browser copy (localStorage wd.studio2.{playerId}.{mode}) holds the same
// plus the takes; whichever is newer wins on open.
import { collection, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";
import { db } from "../../firebase";

export const editsId = (mode, playerId) => `${mode || "draft"}_${playerId}`;
export const localEditsKey = (mode, playerId) => `wd.studio2.${playerId}.${mode || "draft"}`;

// Firestore takes no undefined values (an item's tag: undefined = his default).
const clean = (v) => JSON.parse(JSON.stringify(v ?? null));

export async function loadCloudEdits(mode, playerId) {
  return getDoc(doc(db, "videoEdits", editsId(mode, playerId))).then((s) => (s.exists() ? s.data() : null)).catch(() => null);
}
export function loadLocalEdits(mode, playerId) {
  try { return JSON.parse(localStorage.getItem(localEditsKey(mode, playerId)) || "null"); } catch { return null; }
}
// The newer of the two (the cloud's, else this browser's).
export async function loadEdits(mode, playerId) {
  const local = loadLocalEdits(mode, playerId);
  const cloud = await loadCloudEdits(mode, playerId);
  if (!cloud) return local;
  return (cloud.updatedAt || 0) >= (local?.updatedAt || 0) ? cloud : local;
}

// → "cloud" or "local" (Firestore refused — e.g. its rules not deployed yet).
export async function saveCloudEdits(bd, value) {
  const data = clean({
    playerId: bd.playerId, mode: bd.mode || "draft", first: bd.first || "", last: bd.last || "",
    assign: value.assign || {}, aside: value.aside || {}, loop: value.loop ?? true, pins: value.pins || {},
    hasFace: !!value.hasFace, plays: Object.values(value.assign || {}).reduce((s, l) => s + (l?.length || 0), 0),
    updatedAt: value.updatedAt || Date.now(),
  });
  try {
    await setDoc(doc(db, "videoEdits", editsId(bd.mode, bd.playerId)), data);
    return "cloud";
  } catch {
    return "local";
  }
}

// Every saved play set of a package (Saved videos): playerId → the doc.
export async function listEdits(mode) {
  return getDocs(query(collection(db, "videoEdits"), where("mode", "==", mode || "draft")))
    .then((s) => Object.fromEntries(s.docs.map((d) => [d.data().playerId, d.data()])))
    .catch(() => ({}));
}

// A draft video's plays → a Draft Reaction's (user, 2026-11-28): same
// sections (the Verdict is the Pick Grade), the reaction's own copy. Circles
// on him in his team's look become Next team — the NFL team's.
export const DRAFT_TO_REACTION = { verdict: "pickgrade" };
export function draftToReaction(src, segKeys) {
  const mapSeg = (k) => DRAFT_TO_REACTION[k] || k;
  const fxOf = (it) => (it.fx === undefined ? undefined : (it.fx || []).map((f) => (f.kind === "circle" && f.look === "team" && !f.who ? { ...f, look: "next" } : f)));
  const carry = (lists) => {
    const out = {};
    Object.entries(lists || {}).forEach(([k, l]) => {
      const k2 = mapSeg(k);
      if (!segKeys.includes(k2) || !l?.length) return;
      out[k2] = [...(out[k2] || []), ...l.map((it) => {
        const x = { ...it };
        const fx = fxOf(it);
        if (fx !== undefined) x.fx = fx;
        return x;
      })];
    });
    return out;
  };
  return { assign: carry(src?.assign), aside: carry(src?.aside), loop: src?.loop ?? true };
}
