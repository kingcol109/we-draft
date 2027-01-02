// src/utils/portalSim/publicSims.js
//
// Saved Transfer Portal Sim classes and the public ones — the Draft Sim's
// (utils/draftSim/publicSims.js), for the portal (user, 2026-11-18). Saving
// from the Final screen writes the user's own copy, users/{uid}/portalSims/
// {id}, public by default, and a public copy at the same id,
// publicPortalSims/{id} (+ uid, username). Every portal run is one team, so
// every class can be public. Making one private takes the public copy down;
// public again puts it back. Community (components/portalSim/PortalCommunity.jsx)
// lists the public ones (Recent Classes). Insights come from EVERY finished
// run, shared or not (portalSimResults, below).
//
// A class (classRecord):
//   { season, team (slug), school, frequency, live,
//     grade, rank, of (classes ranked), eff (money-efficiency grade), spent,
//     verdict, pct (roster strength change, %), lost, toNfl, kept,
//     signings: [{ id, name, pos, stars, from (slug), fromSchool, nil, w }] }
import { addDoc, collection, count, doc, getAggregateFromServer, getDoc, getDocs, limit, orderBy, query, serverTimestamp, sum, Timestamp, where, writeBatch } from "firebase/firestore";
import { db } from "../../firebase";
import { INSIGHTS_DOC } from "./insights.js";
import { countPortalSim } from "./usage";

export const SIM_PATH = "/portalsim";
export const CLASSES_PATH = "/portalsim/classes";
export const COMMUNITY_PATH = "/portalsim/community";
export const RECENT_PATH = "/portalsim/recent";
const PUBLIC = "publicPortalSims";
const MINE = "portalSims";
const mineRef = (uid, id) => doc(db, "users", uid, MINE, id);
const publicRef = (id) => doc(db, PUBLIC, id);

// The fields a class keeps — no more than these reach Firestore.
const KEYS = ["season", "team", "school", "frequency", "live", "grade", "rank", "of", "eff", "spent", "verdict", "pct", "lost", "toNfl", "kept", "signings"];
const pickRec = (rec) => Object.fromEntries(KEYS.filter((k) => rec[k] !== undefined).map((k) => [k, rec[k]]));
const publicCopy = (uid, username, sim) => ({ ...pickRec(sim), uid, username: username || "", createdAt: sim.createdAt || serverTimestamp() });

// rec: classRecord's shape → the new class's id.
export async function savePortalSim(uid, username, rec, visibility = "public") {
  const ref = doc(collection(db, "users", uid, MINE));
  const sim = { ...pickRec(rec), visibility, createdAt: serverTimestamp() };
  const batch = writeBatch(db);
  batch.set(ref, sim);
  if (visibility === "public") batch.set(publicRef(ref.id), publicCopy(uid, username, sim));
  await batch.commit();
  return ref.id;
}

export async function setPortalSimVisibility(uid, username, sim, visibility) {
  const batch = writeBatch(db);
  batch.update(mineRef(uid, sim.id), { visibility });
  if (visibility === "public") batch.set(publicRef(sim.id), publicCopy(uid, username, sim));
  else batch.delete(publicRef(sim.id));
  await batch.commit();
}

export async function deletePortalSim(uid, id) {
  const batch = writeBatch(db);
  batch.delete(mineRef(uid, id));
  batch.delete(publicRef(id));
  await batch.commit();
}

export async function loadMyPortalSims(uid) {
  const snap = await getDocs(query(collection(db, "users", uid, MINE), orderBy("createdAt", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// The newest public classes, every school or one.
export async function loadRecentPortalSims({ team = "", max = 60 } = {}) {
  const q = team
    ? query(collection(db, PUBLIC), where("team", "==", team), orderBy("createdAt", "desc"), limit(max))
    : query(collection(db, PUBLIC), orderBy("createdAt", "desc"), limit(max));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ── Results: EVERY finished run (user, 2026-11-18: "every user transfer
// class is used for these stats regardless if they share the class") —
// portalSimResults/{auto id}, written once as the portal closes (signed in
// or not, saved or not). No user on them: { season, team, school, live,
// frequency, grade, verdict, pct, n (signings), spent, signings, createdAt }.
// Community → Insights reads them: totals by server-side count / sum, the
// lists from the newest INSIGHTS_SAMPLE.
const RESULTS = "portalSimResults";
// Class grades best → worst, for sorting (My Classes' best class).
const GRADE_ORDER = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D", "F"];
export const gradeIndex = (g) => { const i = GRADE_ORDER.indexOf(g); return i < 0 ? GRADE_ORDER.length : i; };
export const INSIGHTS_SAMPLE = 500;
export const WEEK_MS = 7 * 86400000;
const recorded = new Set(); // runs already recorded this session (key: team-seed)
const isCrazy = (r) => r?.frequency === "crazy";
export async function recordPortalResult(key, rec) {
  if (recorded.has(key)) return;
  recorded.add(key);
  countPortalSim("finished", String(rec.team || "")); // the day's counter (utils/portalSim/usage.js)
  // Crazy runs never reach Community → Insights (user, 2026-11-22) — the
  // usage counter above still counts them.
  if (isCrazy(rec)) return;
  const signings = (rec.signings || []).slice(0, 80).map((p) => ({
    id: String(p.id), name: String(p.name || ""), pos: String(p.pos || ""), stars: Number(p.stars) || 0,
    from: String(p.from || ""), fromSchool: String(p.fromSchool || ""), nil: Math.round(Number(p.nil) || 0),
  }));
  await addDoc(collection(db, RESULTS), {
    season: Number(rec.season) || 0, team: String(rec.team), school: String(rec.school || ""), live: !!rec.live, frequency: String(rec.frequency || "default"),
    grade: rec.grade || null, verdict: rec.verdict || null, pct: Number(rec.pct) || 0,
    n: signings.length, spent: Math.round(Number(rec.spent) || 0), signings, createdAt: serverTimestamp(),
  }).catch((e) => { recorded.delete(key); throw e; });
}

// Totals over every run (since: ms, or 0 for all time): runs finished,
// transfers signed, NIL spent.
export async function portalTotals(since = 0) {
  const base = collection(db, RESULTS);
  const q = since ? query(base, where("createdAt", ">=", Timestamp.fromMillis(since))) : base;
  // The count needs no index; the two sums do (firestore.indexes.json:
  // portalSimResults n + spent). Without them, signings / spent come back
  // null and the page adds up the runs it loaded instead.
  // Crazy runs recorded before they were kept out (recordPortalResult) —
  // a fixed handful, read directly (one equality filter, no index) and
  // taken back out of the totals.
  const [c, sums, crazy] = await Promise.all([
    getAggregateFromServer(q, { runs: count() }),
    getAggregateFromServer(q, { signings: sum("n"), spent: sum("spent") }).catch((e) => { console.warn("Portal insights sums:", e?.code || e); return null; }),
    getDocs(query(base, where("frequency", "==", "crazy"))).then((s) => s.docs.map((x) => x.data())).catch(() => []),
  ]);
  const out = crazy.filter((r) => !since || (r.createdAt?.toMillis?.() || 0) >= since);
  const less = (k) => out.reduce((t, r) => t + (Number(r[k]) || 0), 0);
  const d = sums ? sums.data() : null;
  return {
    runs: Math.max(0, (c.data().runs || 0) - out.length),
    signings: d ? Math.max(0, (d.signings || 0) - less("n")) : null,
    spent: d ? Math.max(0, (d.spent || 0) - less("spent")) : null,
  };
}
// The newest runs, for the lists — minus any Crazy run recorded before
// they were kept out (recordPortalResult).
export async function loadPortalResults({ since = 0, max = INSIGHTS_SAMPLE } = {}) {
  const base = collection(db, RESULTS);
  const q = since
    ? query(base, where("createdAt", ">=", Timestamp.fromMillis(since)), orderBy("createdAt", "desc"), limit(max))
    : query(base, orderBy("createdAt", "desc"), limit(max));
  return (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => !isCrazy(r));
}

// The lists themselves: insights.js. Published every few hours from EVERY
// run (scripts/buildPortalInsights.mjs, user 2027-01-02: this week and all
// time showed the same runs, the newest 500): { week, all }, each { totals,
// ins }, or null when there isn't a recent one.
export { portalInsights, POS_ORDER } from "./insights.js";
const INSIGHTS_FRESH = 12 * 3600000;
export async function loadPublishedInsights() {
  const d = (await getDoc(doc(db, "compSnapshots", INSIGHTS_DOC))).data();
  return d?.data && Date.now() - d.at < INSIGHTS_FRESH ? JSON.parse(d.data) : null;
}
