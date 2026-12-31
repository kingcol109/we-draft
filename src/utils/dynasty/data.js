// src/utils/dynasty/data.js
//
// What the dynasty rankings read, shared by the pages (pages/
// DynastyRankings.jsx) and their admin (components/AdminDynasty.jsx).
//
// The admin's hand-ranked orders live in config/dynastyRanks, one per list
// (rankings.js listOfYear):
//   { "2027" | devy: { sf: [player ids, best first], "1qb": [...] } }
// A format with no order follows the formula (rankings.js).
import { deleteField, doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { getSiteSnapshot } from "../siteSnapshots";
import { latestWeeklyOrder } from "../dynastySim/weeklyOrder";
import { DEVY, DEVY_YEARS, DYNASTY_RANK_POSITIONS, MOCK_GRADE_YEARS, RECRUIT_GRADE_YEARS, mockGrade, pprPoints, recruitGrade } from "./rankings";
import STATS from "./stats.json";

const handDoc = () => doc(db, "config", "dynastyRanks");
export async function loadHandOrders(list) {
  const snap = await getDoc(handDoc());
  return (snap.exists() && snap.data()[list]) || {};
}
// changes: { [format]: [ids] or null (back to the formula) }.
export async function saveHandOrders(list, changes) {
  await setDoc(handDoc(), { [list]: Object.fromEntries(Object.entries(changes).map(([f, ids]) => [f, ids || deleteField()])) }, { merge: true });
  delete cache[list];
}

async function loadClass(year) {
  const [docs, mock] = await Promise.all([
    Promise.all(DYNASTY_RANK_POSITIONS.map((pos) => getSiteSnapshot(`class_${year}_${pos}`))),
    MOCK_GRADE_YEARS.includes(year) ? latestWeeklyOrder(year).catch(() => []) : [],
  ]);
  const pick = new Map(mock.map((id, i) => [id, i + 1]));
  const impliedOf = (r) => {
    if (pick.has(r.i)) return mockGrade(pick.get(r.i));
    return RECRUIT_GRADE_YEARS.includes(year) && STATS.hs[r.sl] ? recruitGrade(STATS.hs[r.sl]) : null;
  };
  return docs.flatMap((d, i) => (d?.rows || []).map((r) => {
    const stats = STATS.players[r.sl] || null;
    return {
      id: r.i, year, name: `${r.F || ""} ${r.L || ""}`.trim(), pos: DYNASTY_RANK_POSITIONS[i], school: r.s || "", slug: r.sl || "",
      logo: r.lg || "", logoDark: r.ld || r.lg || "", grade: r.g ?? null, implied: impliedOf(r), cr: r.cr ?? null, height: r.ht || null, weight: r.wt || null,
      stats, ppr: pprPoints(stats),
    };
  }));
}

// A list's players and saved orders, once a session: { players, hand }.
const cache = {};
export function loadDynastyList(list) {
  if (!cache[list]) {
    cache[list] = Promise.all([
      Promise.all((list === DEVY ? DEVY_YEARS : [list]).map(loadClass)),
      loadHandOrders(list).catch((e) => { console.error("Dynasty hand ranks load error:", e); return {}; }),
    ]).then(([classes, hand]) => {
      const players = classes.flat();
      if (!players.length) throw new Error("no players");
      return { players, hand };
    }).catch((e) => { delete cache[list]; throw e; });
  }
  return cache[list];
}
