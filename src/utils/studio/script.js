// src/utils/studio/script.js
//
// Video scripts (user, 2026-11-28): written in the EDIT studio's Script tab,
// one per video (player + package: draft / portal / reaction), laid out by
// the video's sections — strengths and weaknesses open with their own box, then the
// sections the user adds and names under them (2026-12-08). The
// length is estimated at 150 words a minute: each part, each section's
// subtotal, and the whole video.
//
// Saved to Firestore videoScripts/{mode}_{playerId} (admin-only) and kept in
// this browser too (so nothing is lost before the rules are deployed, or
// offline); whichever copy is newer wins on open.
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../../firebase";

export const WPM = 150;

export const wordCount = (s) => (String(s || "").match(/[A-Za-z0-9][\w'’.-]*/g) || []).length;
export const secondsOf = (words) => (words / WPM) * 60;
export const mmss = (sec) => {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// Strengths and weaknesses (user, 2026-12-08: "instead of automatically adding all the strengths and
// weaknesses, keep the intro to each but let user add sections under each after and let him be able
// to name those sections"): the section's own box, then the sections added in the Script tab —
// kept in the script as text["parts:{seg}"] = [{ id, label }] (their words under text[id]).
export const SUB_SEGS = ["strengths", "weaknesses"];
export const subKey = (segKey) => `parts:${segKey}`;
// The added sections of a strengths / weaknesses box. Before any are added, an older script's
// per-trait boxes that have words in them carry over.
export function subParts(segKey, text) {
  const own = text?.[subKey(segKey)];
  if (Array.isArray(own)) return own;
  return Object.keys(text || {}).filter((k) => k.startsWith(`${segKey}:`) && typeof text[k] === "string" && text[k].trim())
    .map((k) => ({ id: k, label: k.slice(segKey.length + 1) }));
}

// The parts of a section's script: the section's own box (its open / lead-in), then strengths' and
// weaknesses' added sections (text: the script). → [{ id, label, key?, sub? }]
// A section can bring its own parts (seg.parts: [{ id, label }] — NFL
// Drafthouse's targets, a box per player).
export function scriptParts(seg, bd, text) {
  const parts = [{ id: seg.key, label: null }];
  if (Array.isArray(seg.parts)) seg.parts.forEach((x) => parts.push({ id: x.id, label: x.label, key: !!x.key }));
  if (SUB_SEGS.includes(seg.key)) subParts(seg.key, text).forEach((x) => parts.push({ id: x.id, label: String(x.label || "").trim() || "Untitled section", sub: true }));
  return parts;
}

// A part's margin notes (user, 2026-11-28): beside its script, saved with it,
// never in the word count, the time or the copied script.
export const noteId = (partId) => `note:${partId}`;

// Words and seconds: each part, each section, the whole video.
export function scriptTotals(segs, bd, text) {
  const sections = segs.map((seg) => {
    const parts = scriptParts(seg, bd, text).map((p) => ({ ...p, words: wordCount(text?.[p.id]) }));
    const words = parts.reduce((s, p) => s + p.words, 0);
    return { key: seg.key, parts, words, sec: secondsOf(words) };
  });
  const words = sections.reduce((s, x) => s + x.words, 0);
  return { sections, words, sec: secondsOf(words) };
}

// The whole script as plain text (copy / teleprompter): section titles, trait titles, the words.
export function scriptText(segs, bd, text) {
  return segs.map((seg) => {
    const parts = scriptParts(seg, bd, text).map((p) => {
      const t = String(text?.[p.id] || "").trim();
      if (!p.label) return t;
      return t ? `${p.label.toUpperCase()}\n${t}` : "";
    }).filter(Boolean);
    return parts.length ? `${seg.label}\n\n${parts.join("\n\n")}` : "";
  }).filter(Boolean).join("\n\n\n");
}

// ── Saving ──
export const scriptId = (bd) => `${bd.mode || "draft"}_${bd.playerId}`;
const localKey = (id) => `wd.script.${id}`;
const readLocal = (id) => { try { return JSON.parse(localStorage.getItem(localKey(id)) || "null"); } catch { return null; } };

// → { text, updatedAt, where: "cloud" | "local" | null }
export async function loadScript(bd) {
  const id = scriptId(bd);
  const local = readLocal(id);
  const cloud = await getDoc(doc(db, "videoScripts", id)).then((s) => (s.exists() ? s.data() : null)).catch(() => null);
  const best = (cloud?.updatedAt || 0) >= (local?.updatedAt || 0) ? cloud : local;
  return { text: best?.text || {}, updatedAt: best?.updatedAt || 0, where: best ? (best === cloud ? "cloud" : "local") : null };
}

// → "cloud" (saved to Firestore) or "local" (this browser only — Firestore refused).
export async function saveScript(bd, text) {
  const id = scriptId(bd);
  const value = { playerId: bd.playerId, mode: bd.mode || "draft", first: bd.first || "", last: bd.last || "", text, updatedAt: Date.now() };
  try { localStorage.setItem(localKey(id), JSON.stringify(value)); } catch { /* private window */ }
  try {
    await setDoc(doc(db, "videoScripts", id), value);
    return "cloud";
  } catch {
    return "local";
  }
}
