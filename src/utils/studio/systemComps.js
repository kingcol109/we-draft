// src/utils/studio/systemComps.js
//
// The Draft Breakdowns' player comp picker (user, 2026-12-28: "pull from
// those in the system, however i want to be able to select this myself").
// The players are the Comparison page's: every drafted player at his
// position with graded strengths and weaknesses (compSnapshots/{Position}),
// scored with its math (pages/Comparison.js, utils/historicalStats.js).
// Nothing is chosen here — the picker lists, the admin picks.
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "../../firebase";
import { NFL_TEAM_ABBRS, teamNameFromAbbr } from "../../components/MarginAds";
import {
  STAT_METRICS, readMetric, computePositionStats, findComps, communityTraits, decodeCompSnapshotRows, isGraded,
  COMP_SNAPSHOT_VERSION, recommendedCompWindow, inRecommendedWindow, doubleExtendedFor, TRAIT_WEIGHT,
} from "../historicalStats";
import { communityAverage } from "../gradeWindow";
import { GRADE_SCALE } from "../gradeScale";

const TOP = 8;
// Historical records spell the team out; the graphics go by abbreviation.
const MOVED = { "Oakland Raiders": "LV", "San Diego Chargers": "LAC", "St. Louis Rams": "LAR", "Washington Redskins": "WAS", "Washington Football Team": "WAS" };
export function teamAbbr(team) {
  const t = String(team || "").trim();
  if (!t || NFL_TEAM_ABBRS.includes(t)) return t;
  return MOVED[t] || NFL_TEAM_ABBRS.find((a) => teamNameFromAbbr(a) === t) || "";
}

// A record as the breakdown saves a comp: { name, year, round, pick, team, pos, school }.
export const compOf = (r) => ({
  name: String(r.Player || `${r.First || ""} ${r.Last || ""}`).trim(), year: Number(r.Year) || "", round: Number(r.Round) || "", pick: Number(r.Pick) || "",
  team: teamAbbr(r["NFL Team"]), pos: r.Position || "", school: r.School || "",
});
export const sameComp = (a, b) => !!a && !!b && a.name === b.name && String(a.year) === String(b.year);

// pool: decoded snapshot rows. → { top: his closest matches as the Comparison
// page ranks them, all: every one he can be compared to, closest first }; each
// { comp, match (0–100, null when nothing could be scored), select }.
export function rankSystemComps(player, evals, pool, select = null) {
  const before = parseInt(player.Eligible, 10);
  const older = Number.isFinite(before) ? pool.filter((r) => Number(r.Year) < before) : pool;
  const traits = communityTraits(evals);
  const avg = communityAverage(evals, player.Eligible, GRADE_SCALE);
  // The grade scale's round (1–3 are the first round), as the Comparison page takes it.
  const g = avg == null ? null : Math.round(avg);
  const round = g == null ? null : g <= 3 ? 1 : g <= 9 ? g - 2 : null;
  const values = {};
  STAT_METRICS.forEach((m) => { const { value } = readMetric(player, m); if (value != null) values[m.key] = Number(value); });
  const input = { position: player.Position, values, strengths: traits.strengths, weaknesses: traits.weaknesses, traitCounts: traits.counts };
  const stats = computePositionStats(older);
  const win = recommendedCompWindow(pool, Number.isFinite(before) ? before : null);
  const inWindow = older.filter((r) => inRecommendedWindow(r, win, { allowDoubleExtended: doubleExtendedFor(round) }));
  const row = (r) => ({ comp: compOf(r.record), match: Math.round(r.similarity), select: false });
  let top = findComps(input, inWindow, stats, { heightWindowSd: 1, traitWeight: TRAIT_WEIGHT, limit: TOP, subjectRound: round }).map(row);
  const graded = older.filter(isGraded);
  const scored = findComps(input, graded, stats, { heightWindowSd: null, traitWeight: TRAIT_WEIGHT, limit: Infinity, subjectRound: round, allowSelectOnly: true });
  const seen = new Set(scored.map((r) => r.record.id));
  const rest = graded.filter((r) => !seen.has(r.id)).map((r) => ({ comp: compOf(r), match: null, select: false }));
  const all = [...scored.map(row), ...rest];
  // The We-Draft.com Select (hand-picked on his player record) leads.
  if (select) {
    const comp = compOf({ Position: player.Position, ...select });
    top = [{ comp, match: null, select: true }, ...top.filter((x) => !sameComp(x.comp, comp))].slice(0, TOP);
    if (!all.some((x) => sameComp(x.comp, comp))) all.unshift(top[0]);
  }
  return { top, all };
}

export async function loadSystemComps(player) {
  if (!player?.id || !player.Position) return { top: [], all: [] };
  const [snap, evals, select] = await Promise.all([
    getDoc(doc(db, "compSnapshots", player.Position)),
    getDocs(collection(db, "players", player.id, "evaluations")),
    player.WeDraftSelect?.id ? getDoc(doc(db, "historical", player.WeDraftSelect.id)).catch(() => null) : null,
  ]);
  const data = snap.exists() ? snap.data() : null;
  if (!data || data.version !== COMP_SNAPSHOT_VERSION) return { top: [], all: [] };
  return rankSystemComps(player, evals.docs.map((d) => d.data()), decodeCompSnapshotRows(data.rows, player.Position), select?.exists?.() ? select.data() : null);
}
