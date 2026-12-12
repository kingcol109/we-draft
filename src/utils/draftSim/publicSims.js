// src/utils/draftSim/publicSims.js
//
// User Drafts (/draftsim/recent, components/draftSim/RecentSims.jsx): every
// finished one-team Draft Sim, posted when its results come up — signed in
// or not — anonymous by default (user, 2026-12-12).
//
//   publicDraftSims/{id}  { year, rounds, team, grade, picks (share.js
//                           haulRecords' shape), next?, username, createdAt }
//                         username "" = anonymous. Never a uid: users/{uid}
//                         is world-readable, so a uid would name them.
//                         (Older posts, saved before anonymous posting, carry
//                         uid + username — those were posted public by name.)
//   draftSimOwners/{id}   { uid } — who posted it, readable only by them;
//                         created in the same batch as the post (signed in
//                         only). It's what lets them show their name, go
//                         back to anonymous, or hide it.
//   users/{uid}/draftSims/{id}  the user's own saved copy (Save to Profile),
//                         at the post's id; visibility "public" (by name) |
//                         "anonymous" | "hidden" ("private" on older saves =
//                         hidden).
//
// Multi-team sims are never posted — there's no one team to file them
// under. A carried-over pair (SimResults DoubleResults) is posted as its
// first year (when that year's results came up); the saved copy keeps both.
import { collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, startAfter, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "../../firebase";

// The Community tab (insights) and the User Drafts tab beside it.
export const COMMUNITY_PATH = "/draftsim/community";
export const RECENT_PATH = "/draftsim/recent";
const PUBLIC = "publicDraftSims";
const OWNERS = "draftSimOwners";
const mineRef = (uid, id) => doc(db, "users", uid, "draftSims", id);
const publicRef = (id) => doc(db, PUBLIC, id);
const ownerRef = (id) => doc(db, OWNERS, id);

export const VISIBILITIES = [
  ["public", "Public", "Shows on User Drafts with your username"],
  ["anonymous", "Anonymous", "Shows on User Drafts without your name"],
  ["hidden", "Hidden", "Only on your profile"],
];
// An older save's "private" is hidden.
export const visibilityOf = (sim) => (sim.visibility === "private" ? "hidden" : sim.visibility || "hidden");

// Posted to User Drafts: exactly one team.
export const listable = (sim) => (sim.teams || []).length === 1;
// rec: { year, rounds, teams, next? } → the post (no uid, ever).
const postOf = (rec, username = "") => {
  const team = rec.teams[0].team;
  const next = rec.next && (rec.next.teams || []).find((t) => t.team === team);
  return {
    year: String(rec.year), rounds: rec.rounds || null, team, grade: rec.teams[0].grade || "", picks: rec.teams[0].picks || [],
    ...(next ? { next: { year: String(rec.next.year), rounds: rec.next.rounds || null, grade: next.grade || "", picks: next.picks || [] } } : {}),
    username, createdAt: serverTimestamp(),
  };
};

// Post a finished run to User Drafts, anonymously → { id, owned } (owned:
// posted signed in, so they can change it later). rec: { year, rounds, teams }.
export async function postSim(rec, uid = null) {
  const ref = doc(collection(db, PUBLIC));
  if (!uid) {
    await setDoc(ref, postOf(rec));
    return { id: ref.id, owned: false };
  }
  const batch = writeBatch(db);
  batch.set(ref, postOf(rec));
  batch.set(ownerRef(ref.id), { uid });
  await batch.commit();
  return { id: ref.id, owned: true };
}

// Save to Profile → the saved copy's id: the post's (postId), so the two
// stay one draft, else a new one. visibility: what the post is now.
export async function saveSim(uid, rec, { postId = null, visibility = "hidden" } = {}) {
  const ref = postId ? mineRef(uid, postId) : doc(collection(db, "users", uid, "draftSims"));
  await setDoc(ref, { ...rec, visibility, createdAt: serverTimestamp() });
  return ref.id;
}

// Do they own the post (draftSimOwners)? Unreadable → no.
async function ownsPost(uid, id) {
  try {
    const s = await getDoc(ownerRef(id));
    return s.exists() && s.data().uid === uid;
  } catch (e) {
    return false;
  }
}

// Change a draft's post: public (by username), anonymous or hidden. sim:
// { id, year, rounds, teams, next? } — the saved copy, or the run's own
// record (saved: false — no saved copy to update).
export async function setPostVisibility(uid, username, sim, visibility, { saved = true } = {}) {
  const id = sim.id;
  const name = visibility === "public" ? username || "" : "";
  const pub = await getDoc(publicRef(id));
  const owned = await ownsPost(uid, id);
  if (pub.exists() && owned) {
    // Theirs: change the name on it, or take it down.
    if (visibility === "hidden") await deleteDoc(publicRef(id));
    else await updateDoc(publicRef(id), { username: name });
  } else {
    // An older post (uid on it) comes down first; the new one goes up with
    // its owner doc (or, already owned, on its own).
    if (pub.exists()) await deleteDoc(publicRef(id));
    if (visibility !== "hidden" && listable(sim)) {
      const batch = writeBatch(db);
      batch.set(publicRef(id), postOf(sim, name));
      if (!owned) batch.set(ownerRef(id), { uid });
      await batch.commit();
    }
  }
  if (saved) await updateDoc(mineRef(uid, id), { visibility });
}

export async function deleteSim(uid, id) {
  // Their saved copy, and the post when it's theirs (an older one by uid, or by owner doc).
  const batch = writeBatch(db);
  batch.delete(mineRef(uid, id));
  await batch.commit();
  try { await deleteDoc(publicRef(id)); } catch (e) { /* not theirs, or gone */ }
}

// Admins: take a post down.
export const removePost = (id) => deleteDoc(publicRef(id));

// The newest posts, all teams or one, a page at a time (after: the last
// page's cursor) → { sims, cursor }.
export async function loadRecentSims({ team = "", max = 30, after = null } = {}) {
  const parts = [collection(db, PUBLIC), ...(team ? [where("team", "==", team)] : []), orderBy("createdAt", "desc"), ...(after ? [startAfter(after)] : []), limit(max)];
  const snap = await getDocs(query(...parts));
  return { sims: snap.docs.map((d) => ({ id: d.id, ...d.data() })), cursor: snap.docs.length === max ? snap.docs[snap.docs.length - 1] : null };
}
