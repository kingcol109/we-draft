// src/utils/plusGrading.js
//
// We-Draft+ grading systems (user, 2026-12-05). Built ON TOP of the
// evaluation — strengths, weaknesses and the round grade stay as they are:
//   classic  We-Draft Classic: the round grade only (what everyone has)
//   traits   Traits-based: rate each of the position's traits 1–10; their
//            weights turn that into a grade out of 100
//   score    pick a number out of 100
// The type is picked in the terminal's Settings tab. What a member enters
// for each type is kept even when they switch.
//
// Firestore (owner only, firestore.rules):
//   users/{uid}/plusSettings/grading  { mode, systems: { QB: [{ name, weight }], … }, updatedAt }
//     systems holds only the positions they've customized; the rest use DEFAULTS.
//   users/{uid}/plusGrades/{playerKey}  { ratings: { Frame: 8, … }, score, nflFits: [team…], updatedAt }
//     Its own doc, not a field on the evaluation: the player page, Community
//     Board and voice saves overwrite the evaluation doc whole.
import { doc, getDoc, getDocs, collection, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";

export const MODES = [
  ["classic", "We-Draft Classic", "Your round grade, strengths and weaknesses — the way every We-Draft.com evaluation works."],
  ["traits", "Traits-based", "Rate the position's key traits from 1 to 10. Each trait has a weight, and together they make a grade out of 100."],
  ["score", "Score out of 100", "Give every player one number out of 100, on top of your round grade."],
];
export const MAX_NFL_FITS = 5;

// The defaults (user's sheet, 2026-12-05). Weights total 100.
const t = (list) => list.map(([name, weight]) => ({ name, weight }));
export const DEFAULTS = {
  QB: t([["Frame", 15], ["Arm Strength", 20], ["Arm Talent", 20], ["Athleticism", 15], ["Instincts", 15], ["Processing", 15]]),
  RB: t([["Frame", 15], ["Explosiveness", 20], ["Agility", 20], ["Instincts", 20], ["Contact Balance", 15], ["Long Speed", 10]]),
  WR: t([["Frame", 15], ["Explosiveness", 20], ["Long Speed", 15], ["Change of Direction", 20], ["Instincts", 15], ["Technique", 15]]),
  TE: t([["Frame", 20], ["Explosiveness", 15], ["Change of Direction", 15], ["Strength", 20], ["Instincts", 15], ["Technique", 15]]),
  OL: t([["Frame", 20], ["Explosiveness", 15], ["Agility", 15], ["Strength", 15], ["Instincts", 15], ["Technique", 20]]),
  DL: t([["Frame", 20], ["Explosiveness", 20], ["SAQ", 15], ["Strength", 15], ["Instincts", 15], ["Technique", 15]]),
  EDGE: t([["Frame", 20], ["Explosiveness", 20], ["Bend", 15], ["Strength", 15], ["Instincts", 15], ["Technique", 15]]),
  LB: t([["Frame", 15], ["Explosiveness", 15], ["S2S", 20], ["Strength", 20], ["Instincts", 15], ["Technique", 15]]),
  DB: t([["Frame", 10], ["Explosiveness", 20], ["Fluidity", 20], ["Long Speed", 20], ["Instincts", 15], ["Technique", 15]]),
};
export const GRADE_POSITIONS = Object.keys(DEFAULTS);
export const POSITION_NAMES = { QB: "Quarterback", RB: "Running back", WR: "Wide receiver", TE: "Tight end", OL: "Offensive line", DL: "Defensive line", EDGE: "Edge", LB: "Linebacker", DB: "Defensive back" };

// A player's position → its grading group (null: no traits system, e.g. K / P).
const GROUP = {
  QB: "QB", RB: "RB", HB: "RB", FB: "RB", WR: "WR", ATH: "WR", TE: "TE",
  OL: "OL", OT: "OL", T: "OL", OG: "OL", G: "OL", C: "OL", IOL: "OL", LT: "OL", RT: "OL", LG: "OL", RG: "OL",
  DL: "DL", DT: "DL", NT: "DL", IDL: "DL", DI: "DL",
  EDGE: "EDGE", DE: "EDGE", OLB: "EDGE", "EDGE/LB": "EDGE",
  LB: "LB", ILB: "LB", MLB: "LB", WLB: "LB", SLB: "LB",
  DB: "DB", CB: "DB", S: "DB", FS: "DB", SS: "DB", NB: "DB", SAF: "DB",
};
export const gradeGroupOf = (pos) => GROUP[String(pos || "").toUpperCase().trim()] || null;

export const systemFor = (settings, group) => (group && (settings?.systems?.[group]?.length ? settings.systems[group] : DEFAULTS[group])) || [];
export const isCustom = (settings, group) => !!settings?.systems?.[group]?.length;

// Ratings → a grade out of 100 (weights normalized, so they needn't total
// exactly 100). → { score, rated, total } — score is over the rated traits
// (null with none rated); rated < total means it's still provisional.
export function traitScore(system, ratings = {}) {
  let sumW = 0; let sum = 0; let rated = 0;
  system.forEach(({ name, weight }) => {
    const r = Number(ratings[name]);
    const w = Math.max(0, Number(weight) || 0);
    if (r >= 1 && r <= 10) { sum += (r / 10) * w; sumW += w; rated++; }
  });
  return { score: sumW ? Math.round((sum / sumW) * 100) : null, rated, total: system.length };
}
// The member's grade out of 100 for a player under their current type.
export function plusScore(settings, group, pg) {
  if (settings?.mode === "score") return pg?.score != null && pg.score !== "" ? Number(pg.score) : null;
  if (settings?.mode === "traits") return traitScore(systemFor(settings, group), pg?.ratings).score;
  return null;
}
export const scoreColor = (s) => (s == null ? "#5b6477" : s >= 90 ? "#5ee0a0" : s >= 80 ? "#a7e06a" : s >= 70 ? "#f2d15c" : s >= 60 ? "#ffa94d" : "#ff7a6b");

// ── Settings ──
const settingsRef = (uid) => doc(db, "users", uid, "plusSettings", "grading");
export async function loadGradingSettings(uid) {
  const d = (await getDoc(settingsRef(uid)).catch(() => null))?.data();
  return { mode: d?.mode || "classic", systems: d?.systems || {} };
}
export async function saveGradingSettings(uid, s) {
  const systems = Object.fromEntries(Object.entries(s.systems || {})
    .filter(([g, list]) => DEFAULTS[g] && Array.isArray(list) && list.length)
    .map(([g, list]) => [g, list.map((x) => ({ name: String(x.name).trim().slice(0, 40), weight: Math.max(0, Math.min(100, Math.round(Number(x.weight) || 0))) })).filter((x) => x.name)]));
  await setDoc(settingsRef(uid), { mode: s.mode || "classic", systems, updatedAt: serverTimestamp() });
  return { mode: s.mode || "classic", systems };
}

// ── A player's Plus grade ──
const gradeRef = (uid, key) => doc(db, "users", uid, "plusGrades", key);
export const EMPTY_PLUS_GRADE = { ratings: {}, score: null, nflFits: [] };
export async function loadPlusGrade(uid, key) {
  const d = (await getDoc(gradeRef(uid, key)).catch(() => null))?.data();
  return d ? { ratings: d.ratings || {}, score: d.score ?? null, nflFits: d.nflFits || [] } : { ...EMPTY_PLUS_GRADE };
}
export async function loadAllPlusGrades(uid) {
  const s = await getDocs(collection(db, "users", uid, "plusGrades")).catch(() => null);
  return Object.fromEntries((s?.docs || []).map((d) => [d.id, d.data()]));
}
export async function savePlusGrade(uid, key, pg) {
  const ratings = Object.fromEntries(Object.entries(pg.ratings || {}).filter(([, v]) => Number(v) >= 1 && Number(v) <= 10).map(([k, v]) => [k, Math.round(Number(v))]));
  const score = pg.score === "" || pg.score == null ? null : Math.max(0, Math.min(100, Math.round(Number(pg.score))));
  const data = { ratings, score, nflFits: (pg.nflFits || []).slice(0, MAX_NFL_FITS), updatedAt: serverTimestamp() };
  await setDoc(gradeRef(uid, key), data);
  return { ratings, score, nflFits: data.nflFits };
}
export const samePlusGrade = (a, b) => JSON.stringify([a?.ratings || {}, a?.score ?? null, a?.nflFits || []]) === JSON.stringify([b?.ratings || {}, b?.score ?? null, b?.nflFits || []]);
