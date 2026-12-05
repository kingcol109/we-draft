// src/utils/x.js
//
// We-Draft X — the professional terminal at /x (user, 2026-12-05: "dedicated
// to professionals, mostly agents"). Same terminal as We-Draft+ (/plus, for
// fans), plus: a 0–100 rating per player, eligibility in place of draft
// class, a needs finder by level, a player finder, and player ↔ school
// matching (utils/xMatch.mjs on xData, built by scripts/buildXData.js).
//
// Members: X_UIDS (the site's own account for now) or users/{uid}.xMember === true
// (not .x — that's the profile's X/Twitter handle)
// — set by an admin / the server only (firestore.rules, like `plus`).
// Keep the agent angle out of user-facing words that don't need it.
import { collection, doc, getDoc, getDocs, setDoc, deleteDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { unpackPlayer } from "./xMatch.mjs";
import { untilMs } from "./plus";

export const X_UIDS = [
  "pYSpX6IRyHdAlYpFP5NNbQ19ARI3", // King Cold Sports
];
export const isX = (uid, profile) => !!uid && (X_UIDS.includes(uid) || profile?.xMember === true || untilMs(profile?.xUntil) > Date.now());

// ── xData, once a visit ──
// → { meta, bands, teams, teamById, players, byCfbd, bySlug, byWd }
let xP = null;
export function loadXData() {
  if (!xP) {
    xP = (async () => {
      const meta = (await getDoc(doc(db, "xData", "meta"))).data() || {};
      const [teamsDoc, ...parts] = await Promise.all([
        getDoc(doc(db, "xData", "teams")),
        ...Array.from({ length: meta.parts || 0 }, (_, i) => getDoc(doc(db, "xData", `players_${i}`))),
      ]);
      const teams = (teamsDoc.data()?.teams || []).map((t) => ({
        ...t, room: Object.fromEntries(Object.entries(t.room || {}).map(([g, s]) => [g, s ? String(s).split(",").map(Number) : []])),
      }));
      const teamById = new Map(teams.map((t) => [t.id, t]));
      const players = parts.flatMap((d) => d.data()?.rows || []).map(unpackPlayer).map((p) => {
        const t = teamById.get(p.team);
        return { ...p, ct: t?.tier, school: t?.school || "", level: t?.level || "" };
      });
      const byCfbd = new Map(players.map((p) => [p.id, p]));
      const bySlug = new Map(players.filter((p) => p.slug).map((p) => [p.slug, p]));
      const byWd = new Map(players.filter((p) => p.wd).map((p) => [p.wd, p]));
      return { meta, bands: meta.bands, teams, teamById, players, byCfbd, bySlug, byWd };
    })();
    xP.catch(() => { xP = null; });
  }
  return xP;
}
// The xData row for a terminal player (universe row / loaded player).
export function xRowFor(x, p) {
  if (!x || !p) return null;
  return (p.cfbd && x.byCfbd.get(String(p.cfbd))) || (p.slug && x.bySlug.get(p.slug)) || (p.wd && p.key && x.byWd.get(p.key)) || null;
}

let igP = null;
export function loadXInstagram() {
  igP ||= getDoc(doc(db, "xData", "ig")).then((d) => d.data()?.bySlug || {}).catch(() => { igP = null; return {}; });
  return igP;
}

// Eligibility left after the 2026 season: xData's, else from the draft
// class (a 2027 prospect is in his last college season).
export function eligOf(x, p) {
  const r = xRowFor(x, p);
  if (r?.e != null) return r.e;
  const c = Number(p?.cls);
  return c > 2000 ? Math.max(0, c - 2027) : null;
}
// The terminal's key for an xData player (We-Draft id, else his CFBD key).
export const xKey = (p) => p.wd || `cfbd-${p.id}`;
export const eligText = (e, short = false) => (e == null ? "" : e === 0 ? (short ? "Final yr" : "Final season") : short ? `${e} yr${e === 1 ? "" : "s"} left` : `${e} season${e === 1 ? "" : "s"} of eligibility left`);

// ── Ratings (0–100, private to the member) ──
// users/{uid}/xRatings/{playerKey} { r, updatedAt }
export async function loadXRatings(uid) {
  const s = await getDocs(collection(db, "users", uid, "xRatings"));
  return Object.fromEntries(s.docs.map((d) => [d.id, d.data().r]));
}
export async function saveXRating(uid, key, r) {
  const ref = doc(db, "users", uid, "xRatings", key);
  if (r == null || r === "") { await deleteDoc(ref); return null; }
  const n = Math.max(0, Math.min(100, Math.round(Number(r))));
  await setDoc(ref, { r: n, updatedAt: serverTimestamp() });
  return n;
}
export const ratingColor = (r) => (r == null ? "#5b6477" : r >= 90 ? "#5ee0a0" : r >= 80 ? "#a7e06a" : r >= 70 ? "#f2d15c" : r >= 60 ? "#ffa94d" : "#ff7a6b");
