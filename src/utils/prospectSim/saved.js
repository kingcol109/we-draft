// src/utils/prospectSim/saved.js — Prospect Sim runs saved to the user's
// account (users/{uid}/prospectSims), from the final screen. A small
// summary, not the whole run: who he was, where he went, the score.
import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp } from "firebase/firestore";
import { db } from "../../firebase";
import { runScore } from "./draft.js";
import { ovrOf } from "./core.js";
import { gradeValue } from "./draft.js";

export function runRecord(game) {
  const landed = game.draft?.landed || null;
  const p = game.player;
  return {
    v: 1, seed: game.seed, storyline: game.storyline,
    player: { first: p.first, last: p.last, pos: p.pos, school: p.school, height: p.height || null, weight: p.weight || null },
    ovr: ovrOf(game), start: game.stock.start, finalRank: game.stock.rank, grade: gradeValue(game.stock.rank),
    landed: landed ? { pick: landed.pick, round: landed.round, team: landed.team } : null,
    score: runScore(game, landed).total, combine: game.results?.combine || {},
  };
}
export async function saveRun(uid, game) {
  const ref = await addDoc(collection(db, "users", uid, "prospectSims"), { ...runRecord(game), createdAt: serverTimestamp() });
  return ref.id;
}
export async function loadRuns(uid, max = 20) {
  const snap = await getDocs(query(collection(db, "users", uid, "prospectSims"), orderBy("createdAt", "desc"), limit(max)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
