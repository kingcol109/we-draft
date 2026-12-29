// src/utils/pressWriters.js
//
// The writers' list (pressWriters, admins only): its reads and writes, shared
// by Admin → Content → Press and Admin → Go → Press so the two can't drift.
// Each change hands back the writer as it now stands, so a list can be tapped
// through quickly without loading it all again.
//   status   new → sent (reached out) → replied / linked / passed
//   handle   an X username, saved as "@name"
//   verified the admin has checked who they are and what they cover
//   source   the page they were found on (researched entries)
import { addDoc, collection, deleteDoc, doc, getDocs, serverTimestamp, updateDoc } from "firebase/firestore";
import { NFL_TEAMS } from "./coachHistory";

export const OUTCOMES = [["sent", "No reply yet"], ["replied", "Replied"], ["linked", "Linked to us"], ["passed", "Not interested"]];
export const FIELDS = ["name", "outlet", "team", "role", "handle", "email", "notes", "link"];

// "x.com/Name", "https://twitter.com/Name?s=20", "@Name", "Name" → "@Name"; not a username → "".
export function cleanHandle(v) {
  const s = String(v || "").trim().replace(/^(https?:\/\/)?(www\.|mobile\.)?(x|twitter)\.com\//i, "").replace(/^@/, "").split(/[/?#\s]/)[0];
  return /^\w{1,15}$/.test(s) ? `@${s}` : "";
}
export const xUrl = (w) => { const h = cleanHandle(w?.handle); return h ? `https://x.com/${h.slice(1)}` : ""; };
export const findOnX = (w) => `https://www.google.com/search?q=${encodeURIComponent([w.name, w.outlet, NFL_TEAMS[w.team] || "NFL Draft", "X Twitter"].filter(Boolean).join(" "))}`;

export const reachedOut = (w) => !!w.status && w.status !== "new";
export const teamLabel = (w) => NFL_TEAMS[w.team] || "National";
// By team (national last), then name.
export const byTeam = (a, b) => (NFL_TEAMS[a.team] ? 0 : 1) - (NFL_TEAMS[b.team] ? 0 : 1) || teamLabel(a).localeCompare(teamLabel(b)) || String(a.name).localeCompare(String(b.name));

// f: { q, team ("" everyone, "national", or a team), show ("" | "todo" | "reached" | "unverified" | "nohandle" | an outcome) }
export const SHOWS = [["", "Everyone"], ["todo", "Not reached out"], ["reached", "Reached out"], ...OUTCOMES.slice(1), ["unverified", "Not verified"], ["nohandle", "No X handle"]];
const showing = (w, show) => !show || (show === "todo" ? !reachedOut(w) : show === "reached" ? reachedOut(w) : show === "unverified" ? !w.verified : show === "nohandle" ? !w.handle : w.status === show);
export function filterWriters(writers, { q = "", team = "", show = "" }) {
  const needle = q.trim().toLowerCase();
  return writers.filter((w) => showing(w, show) && (!team || (team === "national" ? !NFL_TEAMS[w.team] : w.team === team))
    && (!needle || `${w.name} ${w.outlet} ${w.handle} ${teamLabel(w)}`.toLowerCase().includes(needle)));
}

export const loadWriters = async (db) => (await getDocs(collection(db, "pressWriters"))).docs.map((d) => ({ id: d.id, ...d.data() })).sort(byTeam);

const fieldsOf = (w) => {
  const out = Object.fromEntries(FIELDS.map((k) => [k, String(w[k] || "").trim()]));
  if (out.handle) {
    const h = cleanHandle(out.handle);
    if (!h) throw new Error(`"${out.handle}" isn't an X username.`);
    out.handle = h;
  }
  return out;
};
const patch = async (db, w, change) => {
  await updateDoc(doc(db, "pressWriters", w.id), { ...change, updatedAt: serverTimestamp() });
  return { ...w, ...change };
};

export async function addWriter(db, w, more = {}) {
  const row = { ...fieldsOf(w), verified: !!w.verified, status: "new", ...more };
  const ref = await addDoc(collection(db, "pressWriters"), { ...row, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return { id: ref.id, ...row };
}
export const saveWriter = async (db, w) => patch(db, w, fieldsOf(w));
export const setVerified = (db, w, on) => patch(db, w, { verified: on });
export const setStatus = (db, w, status) => patch(db, w, { status, ...(status === "new" ? { sentAt: null } : w.sentAt ? {} : { sentAt: new Date() }) });
// The "Reached out" tag. Off puts them back to not contacted.
export const setReached = (db, w, on) => setStatus(db, w, on ? (reachedOut(w) ? w.status : "sent") : "new");
export const removeWriter = (db, w) => deleteDoc(doc(db, "pressWriters", w.id));

export const sentDay = (w) => { const d = w.sentAt?.toDate ? w.sentAt.toDate() : w.sentAt; return d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""; };
