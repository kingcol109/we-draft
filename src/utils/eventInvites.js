// src/utils/eventInvites.js
//
// The writes for draft-season event invites (events/{year} — utils/events.js
// has the doc's shape), shared by Admin → Events (components/AdminEvents.jsx,
// desktop) and Admin → Go → Events (components/GoEvents.jsx, the phone) so
// the two can't drift.
import { deleteField, doc, FieldPath, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { forgetEventYear } from "./events";
import { portalTeamSlug } from "./portalTeams";

const slugify = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const fullName = (p) => `${p.First || ""} ${p.Last || ""}`.trim();

// The id of someone added by hand (not a We-Draft player).
export const manualId = (name, school) => `m-${slugify(name)}-${slugify(school)}`;

// A participant entry for a players doc. addedAt dates the player page's In
// The News item (events.js eventNewsItems). Pro days: his school's day, when
// it's on the schedule.
export function participantEntry(p, eventKey, data, extra = {}) {
  const entry = { name: fullName(p), position: p.Position || "", school: p.School || "", slug: p.Slug || "", playerId: p.id, addedAt: new Date().toISOString(), ...extra };
  if (eventKey === "proDays" && !entry.day) {
    const k = portalTeamSlug(p.School);
    if (data?.proDays?.s?.[k]) entry.day = k;
  }
  return entry;
}

// Merge a patch into the year's doc.
export async function saveEventPatch(year, patch) {
  await setDoc(doc(db, "events", String(year)), patch, { merge: true });
  forgetEventYear(year);
}

// Delete one field (e.g. ["seniorBowl", "p", id]).
export async function removeEventPath(year, path) {
  await updateDoc(doc(db, "events", String(year)), new FieldPath(...path), deleteField());
  forgetEventYear(year);
}

// The same changes made to a local copy of the doc.
export function mergeLocal(a, b) {
  const out = { ...(a || {}) };
  Object.entries(b).forEach(([k, v]) => { out[k] = v && typeof v === "object" && !Array.isArray(v) ? mergeLocal(out[k], v) : v; });
  return out;
}
export function removeLocal(d, path) {
  const copy = JSON.parse(JSON.stringify(d || {}));
  let o = copy;
  path.slice(0, -1).forEach((k) => { o = o?.[k]; });
  if (o) delete o[path[path.length - 1]];
  return copy;
}
