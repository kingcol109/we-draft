// src/utils/portalManualStore.js
//
// Manual Transfer Portal entries (config/portalManual — AdminPortalManual.jsx's): the writes, shared
// by the desktop manager and Admin → Go's portal job (user, 2026-12-01: "the portal manager in go
// needs to include non we-draft players"), so the two can't drift.
//
//   entry { pid (Portal Sim pool id) | —, wd (We-Draft id) | —, n, pos, sub, from, s (stars), e, ht, wt,
//           state, slug, st "u" | "c" | "w", d (entered, ms), to + cd (committed / withdrew, ms), at }
//   key   manualKey(entry) — the pool id, else "m:name|school".
import { deleteField, doc, FieldPath, getDoc, setDoc, Timestamp, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { activePortalSeason } from "./eligibility";
import { applyMove, enterPortal, removeFromPortal, resolvePortal, withdrawPortal } from "./portalMoves";
import { manualKey, manualStands, starsWithLocks } from "./portalData";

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

const SAID = { u: "uncommitted", c: "committed", w: "withdrew" };
/** A We-Draft player's own record, brought to what an entry says (the player editor's writes, dated from
 *  the entry). → { note: what happened, "" when his record already said so; id, player: his record after }. */
export async function mirrorEntry(e) {
  if (!e?.wd) return { note: "" };
  const ref = doc(db, "players", e.wd);
  const snap = await getDoc(ref);
  if (!snap.exists()) return { note: `${e.n}: no We-Draft record (${e.wd}).`, failed: true };
  const p = snap.data();
  const at = (ms) => (ms ? Timestamp.fromMillis(ms) : undefined);
  let move;
  const extra = {};
  if (e.st === "u") {
    if (p.InPortal) return { note: "" };
    if (p.PortalCommittedAt && p.School && p.School !== e.from) return { note: `${e.n}: his record has him committed to ${p.School} — undo that in the player editor.`, failed: true };
    move = enterPortal({ ...p, School: e.from || p.School });
    if (e.d) extra.PortalEnteredAt = at(e.d);
  } else if (e.st === "c") {
    if (!p.InPortal && p.School === e.to) return { note: "" };
    move = resolvePortal({ ...p, PortalOriginalSchool: p.PortalOriginalSchool || e.from || p.School }, e.to);
    if (e.cd) extra.PortalCommittedAt = at(e.cd);
    if (!p.PortalEnteredAt && e.d) extra.PortalEnteredAt = at(e.d);
    if (!p.PortalCycle) extra.PortalCycle = String(activePortalSeason());
  } else if (e.st === "w") {
    if (!p.InPortal && p.PortalWithdrawnAt) return { note: "" };
    move = withdrawPortal(p);
    if (e.cd) extra.PortalWithdrawnAt = at(e.cd);
    if (!p.PortalEnteredAt && e.d) extra.PortalEnteredAt = at(e.d);
  } else return { note: "" };
  await updateDoc(ref, { ...move.write, ...extra });
  return { note: `${e.n}: player page updated (${SAID[e.st]}${e.st === "c" ? ` · ${e.to}` : ""}).`, id: e.wd, player: { id: e.wd, ...applyMove(p, move), ...extra } };
}

/** Many entries at once (a pasted list, an approved report). We-Draft players move on their own record;
 *  everyone else goes in config/portalManual in one write, marked src "list" so they're cleared out again
 *  once CFBD says the same (the doc can't grow forever: about 1,200 entries).
 *  board: CFBD's entries (fetchPortalBoard). → { players: [records after], entries (now), notes, failed (n) } */
export async function saveMany(list, { board = [] } = {}) {
  const ours = list.filter((e) => e.wd);
  const rest = list.filter((e) => !e.wd);
  const players = [];
  const notes = [];
  let failed = 0;
  for (const e of ours) {
    try {
      const r = await mirrorEntry(e);
      if (r.player) players.push(r.player);
      if (r.failed) { failed += 1; notes.push(r.note); }
    } catch (err) { failed += 1; notes.push(`${e.n}: ${err.message}`); }
  }
  const before = await loadManual();
  const cfbd = new Map(board.filter((e) => e.id).map((e) => [String(e.id), e]));
  const fresh = Object.fromEntries(rest.map((e) => [manualKey(e), { ...e, src: "list" }]));
  const same = (e, c) => c && (!manualStands(e, c) || (c.st === e.st && (e.st !== "c" || c.to === e.to)));
  const done = Object.entries(before).filter(([k, e]) => e.src === "list" && e.pid && !fresh[k] && same(e, cfbd.get(String(e.pid)))).map(([k]) => k);
  const args = [...Object.entries(fresh).flatMap(([k, e]) => [new FieldPath("entries", k), e]), ...done.flatMap((k) => [new FieldPath("entries", k), deleteField()])];
  if (args.length) {
    if (!(await getDoc(MANUAL_REF())).exists()) await setDoc(MANUAL_REF(), { entries: {} });
    await updateDoc(MANUAL_REF(), ...args);
  }
  const entries = { ...before, ...fresh };
  done.forEach((k) => delete entries[k]);
  return { players, entries, notes, failed };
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
