// src/hoops/lib/data.js — We-Draft Hoops' Firestore data and API calls.
//
//   hoopsPlayers/{id}                 every prospect
//   hoopsEvaluations/{playerId}_{uid} one evaluation (what others may see)
//   users/{uid}/hoopsEvaluations/{playerId}  the author's full copy
//   hoopsBoards/{year}                { order: [playerId] } — the hand order
//   users/{uid}/hoopsBoards/{year}    My Board's own order
//   hoopsMocks/{id}                   weekly mocks (draft | published)
//   hoopsConfig/traits · hoopsConfig/order_{year}
//   hoopsSuggestions/{id}             { uid, kind, text, page, done } — the Suggestions button
//   hoopsContributors/{uid}           who gets in, besides admins
//
// Its own collections: nothing here reads or writes football's.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { auth, db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { canonicalEvalData } from "../../utils/evaluationCopies";
import { community, slugify } from "./constants";
import { traitGroups, traitNames, withTraitNames } from "./traits";
import { orderPlayers, rankPlayers } from "./board";
import { DEFAULT_LIMITS } from "./draftOrder";

export async function hoopsApi(action, body = {}) {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch("/api/hoops", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...body }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Something went wrong. Please try again.");
  return j;
}

// ── Everything the pages share, loaded once ──
const HoopsData = createContext(null);
export const useHoops = () => useContext(HoopsData);
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

export function HoopsProvider({ access, children }) {
  const { user } = useAuth();
  const [state, setState] = useState({ status: "loading", players: [], evals: [], boards: {}, traits: [] });
  const load = useCallback(async () => {
    try {
      const [players, evals, boards, traits] = await Promise.all([
        getDocs(collection(db, "hoopsPlayers")), getDocs(collection(db, "hoopsEvaluations")),
        getDocs(collection(db, "hoopsBoards")), getDoc(doc(db, "hoopsConfig", "traits")),
      ]);
      setState({ status: "ready", players: rows(players), evals: rows(evals), boards: Object.fromEntries(rows(boards).map((b) => [b.id, b])), traits: traitGroups(traits.data()?.groups) });
    } catch (e) {
      console.error("Hoops data:", e);
      setState((s) => ({ ...s, status: s.status === "ready" ? "ready" : "error" }));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // For showing: their traits by name (the evals themselves hold trait ids).
  const evalsByPlayer = useMemo(() => {
    const m = {};
    const names = traitNames(state.traits);
    state.evals.forEach((e) => { (m[e.playerId] ||= []).push(withTraitNames(e, names)); });
    return m;
  }, [state.evals, state.traits]);
  const all = useMemo(() => state.players.map((p) => ({ ...p, com: community(evalsByPlayer[p.id] || []) })), [state.players, evalsByPlayer]);
  const boardFor = useCallback((year) => rankPlayers(orderPlayers(all.filter((p) => p.Eligible === year && p.Live !== false), state.boards[year]?.order)), [all, state.boards]);
  const value = useMemo(() => ({
    ...state, ...access, all, evalsByPlayer, boardFor, reload: load, uid: user?.uid,
    patchPlayer: (id, fields) => setState((s) => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, ...fields } : p)) })),
    setTraits: (traits) => setState((s) => ({ ...s, traits })),
    putEval: (e) => setState((s) => ({ ...s, evals: [...s.evals.filter((x) => x.id !== e.id), e] })),
    dropEval: (id) => setState((s) => ({ ...s, evals: s.evals.filter((x) => x.id !== id) })),
    putBoard: (year, order) => setState((s) => ({ ...s, boards: { ...s.boards, [year]: { ...s.boards[year], order } } })),
  }), [state, access, all, evalsByPlayer, boardFor, load, user?.uid]);
  return <HoopsData.Provider value={value}>{children}</HoopsData.Provider>;
}

// ── Players ──
export const PLAYER_FIELDS = ["First", "Last", "Positions", "PosGroup", "Eligible", "Live", "Height", "Weight", "Wingspan", "Birthday", "Jersey", "Class", "Hometown", "Country",
  "HighSchool", "Headshot", "League", "International", "School", "SchoolLogo", "SchoolLogoDark", "Color1", "Color2", "TeamId",
  "Source", "SourceId", "EspnId", "EuroCode", "RecruitRank", "RecruitStars", "RecruitYear"];
const pickFields = (p) => Object.fromEntries(PLAYER_FIELDS.filter((f) => p[f] !== undefined).map((f) => [f, p[f]]));
// Already on a board? By source id, else by name.
export const findExisting = (players, c) => players.find((p) => (c.SourceId && p.Source === c.Source && p.SourceId === c.SourceId)
  || slugify(`${p.First} ${p.Last}`) === slugify(`${c.First} ${c.Last}`));
export async function addPlayer(c, players) {
  const base = slugify(`${c.First} ${c.Last} ${c.Eligible}`);
  const taken = new Set(players.map((p) => p.Slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  const ref = doc(collection(db, "hoopsPlayers"));
  const data = { Live: true, ...pickFields(c), Slug: slug, createdBy: auth.currentUser.uid };
  await setDoc(ref, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return { id: ref.id, ...data };
}
export const savePlayer = (id, fields) => updateDoc(doc(db, "hoopsPlayers", id), { ...pickFields(fields), updatedAt: serverTimestamp(), updatedBy: auth.currentUser.uid });
// The player and everyone's evaluations of him.
export async function deletePlayer(id) {
  const evals = await getDocs(query(collection(db, "hoopsEvaluations"), where("playerId", "==", id)));
  const batch = writeBatch(db);
  evals.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, "hoopsPlayers", id));
  await batch.commit();
}

// ── Evaluations ── both copies in one write (utils/evaluationCopies.js: a
// private one's text and game notes stay on the author's copy).
const evalId = (playerId, uid) => `${playerId}_${uid}`;
export const myEvaluation = (uid, playerId) => getDoc(doc(db, "users", uid, "hoopsEvaluations", playerId)).then((s) => (s.exists() ? s.data() : null));
// All of one person's own, by player: Admin → To Do.
export const fetchMyEvaluations = async (uid) => Object.fromEntries(rows(await getDocs(collection(db, "users", uid, "hoopsEvaluations"))).map((e) => [e.id, e]));
export async function saveEvaluation(uid, playerId, fields, prev) {
  const now = Date.now();
  const data = { uid, playerId, ...fields, firstEvaluatedMs: prev?.firstEvaluatedMs || now, updatedMs: now };
  const shared = canonicalEvalData(data);
  const batch = writeBatch(db);
  batch.set(doc(db, "hoopsEvaluations", evalId(playerId, uid)), shared);
  batch.set(doc(db, "users", uid, "hoopsEvaluations", playerId), data);
  await batch.commit();
  return { mine: data, shared: { id: evalId(playerId, uid), ...shared } };
}
export async function removeEvaluation(uid, playerId) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "hoopsEvaluations", evalId(playerId, uid)));
  batch.delete(doc(db, "users", uid, "hoopsEvaluations", playerId));
  await batch.commit();
  return evalId(playerId, uid);
}

// ── Boards ── order null = back to grade order.
export const saveBoard = (year, order) => setDoc(doc(db, "hoopsBoards", year), { order: order || [], updatedAt: serverTimestamp(), updatedBy: auth.currentUser.uid });
export const myBoardOrder = (uid, year) => getDoc(doc(db, "users", uid, "hoopsBoards", year)).then((s) => s.data()?.order || []);
export const saveMyBoard = (uid, year, order) => setDoc(doc(db, "users", uid, "hoopsBoards", year), { order, updatedAt: serverTimestamp() });

// ── Draft order ──
export const fetchStandings = () => hoopsApi("standings").then((r) => r.standings);
export const fetchOrderConfig = (year) => getDoc(doc(db, "hoopsConfig", `order_${year}`)).then((s) => ({ owners: {}, forfeited: [], ...DEFAULT_LIMITS, ...s.data(), year }));
export const saveOrderConfig = (year, c) => setDoc(doc(db, "hoopsConfig", `order_${year}`), { owners: c.owners, forfeited: c.forfeited, noFirst: c.noFirst, noTop5: c.noTop5, updatedAt: serverTimestamp() });
// Changes the trait list as it stands in the database now, so two people
// editing at once keep each other's changes. Resolves to the new groups.
export const editTraits = (change) => runTransaction(db, async (tx) => {
  const ref = doc(db, "hoopsConfig", "traits");
  const groups = change(traitGroups((await tx.get(ref)).data()?.groups));
  tx.set(ref, { groups, updatedAt: serverTimestamp(), updatedBy: auth.currentUser.uid });
  return groups;
});

// ── Weekly mocks ── contributors write drafts, admins publish (rules).
export async function fetchMocks(drafts = false) {
  const col = collection(db, "hoopsMocks");
  const list = rows(await getDocs(drafts ? col : query(col, where("status", "==", "published"))));
  return list.sort((a, b) => (b.publishedMs || b.updatedMs || 0) - (a.publishedMs || a.updatedMs || 0));
}
export async function saveMock(mock) {
  const { id, ...data } = mock;
  const ref = id ? doc(db, "hoopsMocks", id) : doc(collection(db, "hoopsMocks"));
  await setDoc(ref, { ...data, updatedMs: Date.now() });
  return ref.id;
}
export const deleteMock = (id) => deleteDoc(doc(db, "hoopsMocks", id));

// ── Suggestions ── anyone in Hoops sends them, an admin checks them off.
export const addSuggestion = (uid, { kind, text, page }) => addDoc(collection(db, "hoopsSuggestions"), { uid, kind, text, page: page.slice(0, 300), done: false, createdAt: serverTimestamp() });
export const fetchSuggestions = async () => rows(await getDocs(collection(db, "hoopsSuggestions"))).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
export const setSuggestionDone = (id, done) => updateDoc(doc(db, "hoopsSuggestions", id), { done });
export const deleteSuggestion = (id) => deleteDoc(doc(db, "hoopsSuggestions", id));

// ── Contributors ── (admins)
export const fetchContributors = async () => rows(await getDocs(collection(db, "hoopsContributors")));
export async function addContributor(email) {
  const hits = await getDocs(query(collection(db, "accountEmails"), where("email", "==", email.trim().toLowerCase())));
  if (hits.empty) throw new Error("No account uses that email. They need to sign in to We-Draft.com once first.");
  const uid = hits.docs[0].id;
  const name = (await getDoc(doc(db, "users", uid))).data()?.username || "";
  await setDoc(doc(db, "hoopsContributors", uid), { name, role: "contributor", addedAt: serverTimestamp() });
  return { id: uid, name, role: "contributor" };
}
export const removeContributor = (uid) => deleteDoc(doc(db, "hoopsContributors", uid));
export async function fetchNames(uids) {
  const list = [...new Set(uids)];
  const snaps = await Promise.all(list.map((u) => getDoc(doc(db, "users", u)).catch(() => null)));
  return Object.fromEntries(list.map((u, i) => [u, snaps[i]?.data()?.username?.trim() || "Anonymous Scout"]));
}
