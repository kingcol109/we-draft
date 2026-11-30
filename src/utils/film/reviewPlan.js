// src/utils/film/reviewPlan.js
//
// A Game Review's plan (user, 2026-11-30): which plays it shows, in what
// order (run — play ids, or null = all in game order), and the section
// markers (sections — the plays sections start at). Kept on the video's draft,
// videoSaves/gamereview_{playerId}.design.{run, sections, planAt} (admin
// only), so it follows across computers and can be set up from the back end;
// this browser keeps a copy (wd.gameReview.run / .sections / .planAt) and the
// newer of the two wins.
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../../firebase";

const ref = (playerId) => doc(db, "videoSaves", `gamereview_${playerId}`);
export const PLAN_AT_KEY = (k) => `wd.gameReview.planAt.${k}`;

/** → { run, sections, at } | null */
export async function loadPlan(playerId) {
  if (!playerId) return null;
  const s = await getDoc(ref(playerId)).catch(() => null);
  const d = s?.exists() ? s.data().design || {} : null;
  if (!d || !d.planAt) return null;
  return { run: Array.isArray(d.run) ? d.run : null, sections: Array.isArray(d.sections) ? d.sections : [], at: d.planAt };
}

/** Saves the plan onto his draft (made if there's none). */
export function savePlan(who, { run, sections }) {
  if (!who?.wd) return Promise.resolve();
  const [first, ...rest] = String(who.name || "").split(" ");
  const at = Date.now();
  return setDoc(ref(who.wd), {
    kind: "gamereview", playerId: who.wd, first: first || "", last: rest.join(" "), updatedAt: at,
    design: { run: run ?? null, sections: sections || [], planAt: at },
  }, { merge: true });
}
