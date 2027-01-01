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
import { activePortalSeason } from "./eligibility";
import { removeFromPortal } from "./portalMoves";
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

/** Out of the portal as if he was never in it: his manual entry, his We-Draft record's portal fields,
 *  and CFBD's suggestion to move him in (dismissed, so Accept all can't put him back). Not for a
 *  committed player — his School has already moved. wd: his We-Draft id, key: his manual entry's;
 *  either or both. Returns the keys of the manual entries it removed. */
export async function removeCompletely({ wd = "", key = "" }) {
  if (wd) {
    const ref = doc(db, "players", wd);
    const p = (await getDoc(ref)).data();
    if (p?.PortalCommittedAt && !p.InPortal) throw new Error("he's committed to a new school — undo that in the player editor first");
    const tp = doc(db, "transferPortal", String(activePortalSeason()));
    const keys = ((await getDoc(tp)).data()?.matches || []).filter((m) => (m.playerIds || []).includes(wd)).map((m) => `${m.key}#${wd}`);
    if (keys.length) await updateDoc(tp, ...keys.flatMap((k) => [new FieldPath("dismissed", k), true]));
    if (p) await updateDoc(ref, removeFromPortal().write);
  }
  const gone = Object.entries(await loadManual()).filter(([k, e]) => k === key || (wd && e.wd === wd)).map(([k]) => k);
  for (const k of gone) await saveManual(k, null);
  return gone;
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
