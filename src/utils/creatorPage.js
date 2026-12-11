// src/utils/creatorPage.js — a creator's page (/creator/{profileId},
// pages/CreatorPage.jsx — user, 2026-12-11). Opt-in: private until they open
// it to the public in We-Draft+ → Creator → Settings (server/creators.js
// saveOwnProfile → creatorProfiles/{id}.page + users/{uid}.creatorPage); they
// can work on it (My Page) and see it before then. Verified users who aren't
// creators never get one.
//
// What it shows, all read live:
//   • evaluations — users/{uid}/evaluations where visibility == "public"
//     (firestore.rules' collection-group evaluations rule): Recent, the
//     Spotlights, the player search
//   • rankings — their Whiteboard (whiteboards/{uid}_{cls}, the same board
//     /whiteboard and We-Draft+ → Board edit), readable by anyone while
//     users/{uid}.creatorPage is true
//   • mock drafts — their public saved Draft Sims (publicDraftSims) and
//     public written mocks (mockDrafts, the /mocks/create editor — the
//     Weekly Mock is one of King Cold's); they pick which (page.mockSel)
//   • takes — their posts, users/{uid}/takes (managed in My Page); one can
//     be pinned to the top of the page (page.pin)
//   • followers — creatorProfiles/{id}/followers/{uid} { at } (a signed-in
//     visitor follows / unfollows themself; the page shows the count)
import { addDoc, collection, deleteDoc, doc, getCountFromServer, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import { BOARD_POSITIONS, BOARD_ROUNDS, loadBoard, roundOrder } from "./scoutTerminal";
import { loadPhotosDoc, loadPlayerDoc } from "./photoDocs";
import { creatorThemeOf } from "./creators";
import { getSiteSnapshot } from "./siteSnapshots";

export const PAGE_CLASSES = ["2027", "2028", "2029"];
export const PAGE_DEPTHS = [3, 5, 10, 0]; // 0 = all
export const SPOTLIGHT_MAX = 10;
export const MOCK_MAX = 8; // mocks they can put on the Mock Drafts tab
export const pageUrl = (profileId) => `/creator/${profileId}`;
export const SITE = "https://we-draft.com";
// The page's settings, with defaults (keep in step with server/creators.js pageOf).
export const pageOf = (p) => {
  const x = p || {};
  return {
    on: x.on === true, evals: x.evals !== false, ranks: x.ranks !== false, mocks: x.mocks !== false, takes: x.takes !== false,
    cls: PAGE_CLASSES.includes(String(x.cls)) ? String(x.cls) : PAGE_CLASSES[0],
    depth: PAGE_DEPTHS.includes(Number(x.depth)) ? Number(x.depth) : 5,
    rankGrades: x.rankGrades === true, search: x.search === true,
    spotlights: (Array.isArray(x.spotlights) ? x.spotlights : []).map(String).filter(Boolean).slice(0, SPOTLIGHT_MAX),
    // "s:{id}" a saved Draft Sim, "m:{id}" a written mock; [] = their newest.
    mockSel: (Array.isArray(x.mockSel) ? x.mockSel : []).map(String).filter((v) => /^[sm]:[A-Za-z0-9_-]{1,80}$/.test(v)).slice(0, MOCK_MAX),
    tagline: String(x.tagline || "").slice(0, 140),
    pin: /^[A-Za-z0-9_-]{1,60}$/.test(String(x.pin || "")) ? String(x.pin) : "", // a pinned Take's id
  };
};
export const tsMs = (v) => (v?.toMillis ? v.toMillis() : v?.seconds ? v.seconds * 1000 : typeof v === "number" ? v : 0);
export const teamSlugOf = (school) => String(school || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9\s]/g, "").trim().replace(/\s+/g, "-");

// → { uid, page, user: { username, avatar, theme, socials }, private } or
// null when there's no page (not a creator, or it's off). viewerUid: the
// signed-in visitor — the creator themself sees their page while it's off
// (private: true), to work on it before opening it to the public.
export async function loadCreatorPage(profileId, viewerUid = null) {
  const prof = await getDoc(doc(db, "creatorProfiles", String(profileId || "x"))).then((s) => (s.exists() ? s.data() : null)).catch(() => null);
  const page = pageOf(prof?.page);
  if (!prof?.uid) return null;
  const own = !!viewerUid && viewerUid === prof.uid;
  if (!page.on && !own) return null;
  const u = await getDoc(doc(db, "users", prof.uid)).then((s) => (s.exists() ? s.data() : null)).catch(() => null);
  if (!u || u.creator !== true) return null;
  const isPublic = page.on && u.creatorPage === true;
  if (!isPublic && !own) return null;
  return {
    uid: prof.uid, profileId: String(profileId), page, private: !isPublic,
    user: {
      username: u.username || "Creator", avatar: u.avatar || null, theme: creatorThemeOf(u),
      socials: { youtube: u.youtube || "", x: u.x || "", instagram: u.instagram || "", tiktok: u.tiktok || "", twitch: u.twitch || "" },
    },
  };
}

// ── Who's who: the site's player index (one snapshot) ──
// Map id → { id, name, pos, school, cls, slug }.
let indexP = null;
export function loadPlayerIndex() {
  if (!indexP) {
    indexP = getSiteSnapshot("_search").then((s) => new Map((s?.rows || []).map((r) => [r.i, {
      id: r.i, name: `${r.F || ""} ${r.L || ""}`.trim(), pos: r.P || "", school: r.S || "", cls: String(r.E || ""), slug: r.sl || "",
    }]))).catch(() => new Map());
    indexP.then((m) => { if (!m.size) indexP = null; });
  }
  return indexP;
}
// Players and schools to tag in a Take: [{ kind, id, name, sub, slug }].
export async function loadTagOptions() {
  const idx = await loadPlayerIndex();
  const players = [...idx.values()].filter((p) => p.name).map((p) => ({ kind: "player", id: p.id, name: p.name, sub: [p.pos, p.school, p.cls].filter(Boolean).join(" · "), slug: p.slug }));
  const schools = [...new Set([...idx.values()].map((p) => p.school).filter(Boolean))].sort()
    .map((s) => ({ kind: "team", id: teamSlugOf(s), name: s, sub: "College team", slug: teamSlugOf(s) }));
  return [...schools, ...players];
}
// A tag's page.
export const tagHref = (t) => (t.kind === "team" ? `/team/${t.slug || teamSlugOf(t.name)}` : t.slug ? `/player/${t.slug}` : "");

// Full details for a few players (the cards that show): their doc + headshot.
const detailCache = new Map();
export function loadPlayerDetails(id) {
  if (!detailCache.has(id)) {
    detailCache.set(id, Promise.all([loadPlayerDoc(id).catch(() => null), loadPhotosDoc(id).catch(() => null)]).then(([p, ph]) => (p ? {
      id, name: `${p.First || ""} ${p.Last || ""}`.trim(), pos: p.Position || "", school: p.School || "", cls: String(p.Eligible || ""), slug: p.Slug || "",
      headshot: ph?.headshot?.url || "",
    } : null)));
  }
  return detailCache.get(id);
}

// College logos for a list of schools (schools/{…} docs where School in …,
// batched by 10, cached for the session; a miss caches as null).
const schoolCache = new Map();
export async function loadSchoolLogos(names) {
  const want = [...new Set((names || []).filter(Boolean))].filter((n) => !schoolCache.has(n));
  for (let i = 0; i < want.length; i += 10) {
    const chunk = want.slice(i, i + 10);
    const p = getDocs(query(collection(db, "schools"), where("School", "in", chunk))).then((snap) => {
      const found = new Map(snap.docs.map((d) => d.data()).filter((x) => x.School).map((x) => [x.School, x.Logo1 || x.LogoDark || null]));
      return found;
    }).catch(() => new Map());
    chunk.forEach((n) => schoolCache.set(n, p.then((m) => m.get(n) || null)));
  }
  const all = [...new Set((names || []).filter(Boolean))];
  const vals = await Promise.all(all.map((n) => schoolCache.get(n)));
  return Object.fromEntries(all.map((n, i) => [n, vals[i]]));
}

// ── Evaluations ──
// Every public evaluation of theirs, newest first: [{ id, grade, evaluation,
// strengths, weaknesses, at, name }] (name from the eval; details separately).
export async function loadPublicEvals(uid) {
  const snap = await getDocs(query(collection(db, "users", uid, "evaluations"), where("visibility", "==", "public"), limit(500))).catch(() => null);
  return (snap?.docs || []).map((d) => {
    const e = d.data();
    return { id: d.id, grade: e.grade || "", evaluation: String(e.evaluation || ""), strengths: e.strengths || [], weaknesses: e.weaknesses || [], at: tsMs(e.updatedAt), name: e.playerName || "" };
  }).filter((e) => e.grade || e.evaluation.trim() || e.strengths.length || e.weaknesses.length).sort((a, b) => b.at - a.at);
}

// ── Rankings (their Whiteboard) ──
// → { overall: [ids], byPos: { QB: [ids], … }, names: Map id → { name, school, slug, pos } } or null.
export async function loadBoardRanks(uid, cls) {
  const b = await loadBoard(uid, cls).catch(() => null);
  if (!b?.exists) return null;
  const overall = BOARD_ROUNDS.flatMap((r) => roundOrder(b, r));
  if (!overall.length) return null;
  const byPos = Object.fromEntries(BOARD_POSITIONS.map((pos) => [pos, BOARD_ROUNDS.flatMap((r) => b.board[r][pos] || [])]));
  // Each player's Whiteboard round ("ROUND 1" … "UDFA") for the dividers.
  const roundOf = new Map(BOARD_ROUNDS.flatMap((r) => roundOrder(b, r).map((id) => [id, r])));
  const posOf = new Map(Object.entries(byPos).flatMap(([pos, ids]) => ids.map((id) => [id, pos])));
  const idx = await loadPlayerIndex();
  const names = new Map();
  const missing = [];
  overall.forEach((id) => {
    const x = b.prospects?.[id];
    const p = idx.get(id);
    if (x) names.set(id, { name: `${x.First || ""} ${x.Last || ""}`.trim(), school: x.School || "", slug: "", pos: posOf.get(id) });
    else if (p) names.set(id, { name: p.name, school: p.school, slug: p.slug, pos: posOf.get(id) });
    else missing.push(id);
  });
  // Not in the index (a later class): their docs.
  const docs = await Promise.all(missing.map((id) => loadPlayerDoc(id).catch(() => null)));
  missing.forEach((id, i) => { const p = docs[i]; if (p) names.set(id, { name: `${p.First || ""} ${p.Last || ""}`.trim(), school: p.School || "", slug: p.Slug || "", pos: posOf.get(id) }); });
  const known = (id) => names.get(id)?.name;
  return { overall: overall.filter(known), byPos: Object.fromEntries(Object.entries(byPos).map(([k, v]) => [k, v.filter(known)])), names, roundOf, at: b.at || 0 };
}

// The Spotlights: what they picked, else their top 5 — the highest on their
// board they've publicly evaluated, topped up with their newest evaluations.
export function spotlightIds(page, evals, ranks) {
  const have = new Set(evals.map((e) => e.id));
  const picked = page.spotlights.filter((id) => have.has(id));
  if (picked.length) return picked;
  const out = (ranks?.overall || []).filter((id) => have.has(id)).slice(0, 5);
  evals.forEach((e) => { if (out.length < 5 && !out.includes(e.id)) out.push(e.id); });
  return out;
}

// ── Mock drafts ──
// Every mock of theirs, newest first, in one shape:
//   { key: "s:{id}" | "m:{id}", kind: "sim" | "written", id, name, year, at,
//     rounds, grade, teams: [{ team, grade }], full, official, private, intro,
//     picks: [{ overall, round, team, via, id, slug, name, pos, school, grade, note }] }
// Sims: publicDraftSims (their saved, public Draft Sims — the teams they
// drafted for). Written: mockDrafts (the mock editor) — public ones, or with
// own, their private ones too (flagged; only public ones reach the page).
// full: a whole draft (every team) → the 4×8 board; else the teams' hauls.
const nameOf = (f, l) => `${f || ""} ${l || ""}`.trim();
function simMock(d) {
  const s = d.data();
  const teams = Array.isArray(s.teams) && s.teams.length ? s.teams : [{ team: s.team, grade: s.grade, picks: s.picks || [] }];
  const picks = teams.flatMap((tm) => (tm.picks || []).map((p) => ({
    overall: Number(p.overall) || 0, round: Number(p.round) || 0, team: tm.team, via: p.via || null,
    id: p.id || "", slug: p.slug || "", name: nameOf(p.first, p.last), pos: p.pos || "", school: p.school || "", grade: p.grade || "", note: "",
  }))).filter((p) => p.name).sort((a, b) => a.overall - b.overall);
  return {
    key: `s:${d.id}`, kind: "sim", id: d.id, year: String(s.year || ""), at: tsMs(s.createdAt), rounds: Number(s.rounds) || 0,
    grade: teams.length === 1 ? teams[0].grade || "" : "", teams: teams.map((tm) => ({ team: tm.team, grade: tm.grade || "" })),
    name: "", full: new Set(teams.map((tm) => tm.team)).size >= 32, official: false, private: false, intro: "", picks,
  };
}
function writtenMock(d) {
  const m = d.data();
  const picks = Object.values(m.picks || {}).filter((p) => p?.selection).map((p) => ({
    overall: Number(p.pickNumber) || 0, round: Number(p.round) || 0, team: p.currentTeam || p.originalTeam || "", via: p.tradedFrom || null,
    id: p.selection.id || "", slug: p.selection.Slug || "", name: nameOf(p.selection.First, p.selection.Last),
    pos: p.selection.Position || "", school: p.selection.School || "", grade: "", note: String(p.note || ""),
  })).sort((a, b) => a.overall - b.overall);
  const teams = new Set(picks.map((p) => p.team));
  return {
    key: `m:${d.id}`, kind: "written", id: d.id, year: String(m.draftClass || ""), at: tsMs(m.updatedAt) || tsMs(m.createdAt), rounds: Number(m.rounds) || 0,
    grade: "", teams: [...teams].map((team) => ({ team, grade: "" })), name: String(m.name || "Mock draft"),
    full: teams.size >= 24, official: m.official === true, private: m.visibility !== "public", intro: String(m.description || ""), picks,
  };
}
export async function loadCreatorMocks(uid, { own = false } = {}) {
  const pubWritten = () => getDocs(query(collection(db, "mockDrafts"), where("ownerId", "==", uid), where("visibility", "==", "public"), limit(60))).catch(() => null);
  const [sims, written] = await Promise.all([
    getDocs(query(collection(db, "publicDraftSims"), where("uid", "==", uid), limit(60))).catch(() => null),
    own ? getDocs(query(collection(db, "mockDrafts"), where("ownerId", "==", uid), limit(60))).catch(pubWritten) : pubWritten(),
  ]);
  return [...(sims?.docs || []).map(simMock), ...(written?.docs || []).map(writtenMock)]
    .filter((m) => m.picks.length)
    .sort((a, b) => b.at - a.at);
}
// What the tab shows: the ones they picked (in their order), else the newest public one.
export function selectedMocks(page, mocks) {
  const pub = (mocks || []).filter((m) => !m.private);
  const byKey = new Map(pub.map((m) => [m.key, m]));
  const picked = (page.mockSel || []).map((k) => byKey.get(k)).filter(Boolean);
  return picked.length ? picked : pub.slice(0, 1);
}

// ── Takes (their blog) ── users/{uid}/takes/{id} { text, tags: [{ kind,
// id, name, slug }], createdAt, updatedAt } (firestore.rules: they write;
// anyone reads while the page is public).
const takesCol = (uid) => collection(db, "users", uid, "takes");
const cleanTags = (tags) => (tags || []).slice(0, 12).map((t) => ({ kind: t.kind === "team" ? "team" : "player", id: String(t.id || ""), name: String(t.name || "").slice(0, 80), slug: String(t.slug || "") }));
export async function loadTakes(uid, max = 50) {
  const snap = await getDocs(query(takesCol(uid), orderBy("createdAt", "desc"), limit(max))).catch(() => null);
  return (snap?.docs || []).map((d) => ({ id: d.id, ...d.data(), at: tsMs(d.data().createdAt) || Date.now(), edited: tsMs(d.data().updatedAt) }));
}
export const addTake = (uid, text, tags) => addDoc(takesCol(uid), { text: String(text).trim().slice(0, 3000), tags: cleanTags(tags), createdAt: serverTimestamp(), updatedAt: null });
export const editTake = (uid, id, text, tags) => updateDoc(doc(db, "users", uid, "takes", id), { text: String(text).trim().slice(0, 3000), tags: cleanTags(tags), updatedAt: serverTimestamp() });
export const removeTake = (uid, id) => deleteDoc(doc(db, "users", uid, "takes", id));

// ── Followers ──
const followersCol = (profileId) => collection(db, "creatorProfiles", profileId, "followers");
export const followerCount = (profileId) => getCountFromServer(followersCol(profileId)).then((s) => s.data().count).catch(() => null);
export const isFollowing = (profileId, uid) => getDoc(doc(followersCol(profileId), uid)).then((s) => s.exists()).catch(() => false);
export const setFollowing = (profileId, uid, on) => (on
  ? setDoc(doc(followersCol(profileId), uid), { at: serverTimestamp() })
  : deleteDoc(doc(followersCol(profileId), uid)));

// "today", "yesterday", "3 days ago" … then the date.
export function agoText(ms) {
  if (!ms) return "";
  const d = Math.floor((Date.now() - ms) / 86400000);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 30) return `${d} days ago`;
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// Names in a Take's text that could be tagged (the composer's suggestions):
// players by full name, schools by name — not ones already tagged.
export function suggestTags(text, options, tagged = []) {
  const t = ` ${String(text || "").toLowerCase().replace(/[^a-z0-9&.' ]+/g, " ")} `;
  if (t.trim().length < 4) return [];
  const have = new Set(tagged.map((x) => `${x.kind}:${x.id}`));
  // Longest names first, so "Ohio State" wins and "Ohio" inside it isn't offered.
  const found = [];
  for (const o of options) {
    if (have.has(`${o.kind}:${o.id}`)) continue;
    const n = o.name.toLowerCase();
    if (n.length >= 4 && t.includes(` ${n} `)) found.push({ o, n });
  }
  found.sort((a, b) => b.n.length - a.n.length);
  const out = [];
  for (const f of found) {
    if (out.length >= 6) break;
    if (out.some((x) => x.n.includes(f.n))) continue;
    out.push(f);
  }
  return out.map((f) => f.o);
}
