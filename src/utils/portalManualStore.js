// src/utils/portalManualStore.js
//
// Manual Transfer Portal entries (config/portalManual — AdminPortalManual.jsx's): the writes, shared
// by the desktop manager and Admin → Go's portal job (user, 2026-12-01: "the portal manager in go
// needs to include non we-draft players"), so the two can't drift.
//
//   entry { pid (Portal Sim pool id) | —, wd (We-Draft id) | —, n, pos, sub, from, s (stars), e, ht, wt,
//           state, slug, st "u" | "c" | "w", d (entered, ms), to + cd (committed / withdrew, ms), at }
//   key   manualKey(entry) — the pool id, else "m:name|school".
import { deleteField, doc, FieldPath, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { manualKey, starsWithLocks } from "./portalData";

export const MANUAL_REF = () => doc(db, "config", "portalManual");

/** Every entry: { [key]: entry }. */
export async function loadManual() {
  const snap = await getDoc(MANUAL_REF());
  return snap.data()?.entries || {};
}

/** Writes one entry (null removes it). */
export async function saveManual(key, entry) {
  if (!(await getDoc(MANUAL_REF())).exists()) await setDoc(MANUAL_REF(), { entries: {} });
  await updateDoc(MANUAL_REF(), new FieldPath("entries", key), entry === null ? deleteField() : entry);
}

/** A Portal Sim pool player → an entry's player part. ctx: { schoolOf (team slug → school), locks, slugOfWd? }. */
export function poolBase(p, { schoolOf, locks, slugOfWd = null }) {
  return JSON.parse(JSON.stringify({
    pid: p.id, wd: p.wdId || undefined, n: p.name, pos: p.pos, sub: p.sub || "", from: schoolOf[p.team] || "",
    s: starsWithLocks(locks, { id: p.id, wdId: p.wdId, stars: p.stars }), e: p.elig ?? null, ht: p.ht || null, wt: p.wt || null,
    state: p.state || "", slug: (p.wdId && slugOfWd?.get(p.wdId)) || "",
  }));
}

const day = () => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.getTime(); };
/** The moves, as new entries: in (uncommitted, entered today), committed to a school, withdrew. */
export const manualEnter = (base) => ({ ...base, st: "u", d: day(), at: Date.now() });
export const manualCommit = (e, school) => ({ ...e, st: "c", to: school, cd: day(), at: Date.now() });
export const manualWithdraw = (e) => ({ ...e, st: "w", to: e.from, cd: day(), at: Date.now() });
export { manualKey };
