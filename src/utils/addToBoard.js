// src/utils/addToBoard.js
//
// "Add to Board" outside the boards (We-Draft TV's player card): the same two
// writes CommunityBoard.js handleAddToBoard makes — a Watchlist eval in his
// evaluations (the canonical copy) and in the user's own — with an archived
// eval's first date kept.
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { canonicalEvalData } from "./evaluationCopies";

// → his grade on the user's board ("Watchlist", "Second Round", …) or null.
export async function boardGradeOf(uid, playerId) {
  if (!uid || !playerId) return null;
  const snap = await getDoc(doc(db, "users", uid, "evaluations", playerId)).catch(() => null);
  return snap?.exists() ? snap.data().grade || "Watchlist" : null;
}

// p: { id, First, Last }. Only for a player not on the board yet.
export async function addPlayerToBoard(user, p) {
  const archived = await getDoc(doc(db, "users", user.uid, "archivedEvaluations", p.id)).catch(() => null);
  const a = archived?.exists() ? archived.data() : null;
  const evalData = {
    uid: user.uid,
    playerId: p.id,
    playerName: `${p.First || ""} ${p.Last || ""}`,
    grade: "Watchlist", strengths: [], weaknesses: [],
    nflFit: "", evaluation: "", visibility: "private",
    firstEvaluatedAt: a?.firstEvaluatedAt || a?.updatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, "players", p.id, "evaluations", user.uid), canonicalEvalData(evalData));
  await setDoc(doc(db, "users", user.uid, "evaluations", p.id), evalData);
  return "Watchlist";
}
