// src/utils/dynasty/rankings.js
//
// The dynasty rookie rankings (/dynasty/{year} — pages/DynastyRankings.jsx):
// a class's QBs, RBs, WRs and TEs in fantasy order. Pure — no React, no
// Firestore.
//
// The formula (user, 2026-12-31: "come up with weights for each position and
// have that factor in with their community grade"):
//   grade points = 110 − 10 × community grade  (1 early first … 10 UDFA → 100 … 10)
//   value        = grade points × the position's weight (WEIGHTS)
// Same value: the better class rank first. To tune it, change WEIGHTS.
//
// No community grade: 2029 reads one off his spot in the latest Weekly Mock
// (mockGrade), 2030 — still in high school — off his recruiting rank
// (recruitGrade); data.js puts it in `implied`. Anyone else is left
// unranked, listed after everybody.
//
// Two lists are ranked: 2027's rookies, and devy, the underclassmen of
// 2028–2030 together (user, 2026-12-31). Each of those classes' own pages is
// the devy list with the other classes taken out.
//
// order: the admin's hand-ranked ids (Admin → Content → WX → Dynasty —
// config/dynastyRanks), which replace the formula's order. Someone graded
// since goes right behind the player just ahead of him in the formula
// (isNew); an ungraded player the admin ranked is ranked.
export const DYNASTY_RANK_YEARS = ["2027", "2028", "2029", "2030"];
export const DEVY = "devy";
export const DEVY_YEARS = ["2028", "2029", "2030"];
// The list a page is ranked in.
export const listOfYear = (year) => (DEVY_YEARS.includes(year) ? DEVY : year);
export const DYNASTY_RANK_POSITIONS = ["QB", "RB", "WR", "TE"];
export const FORMATS = [{ key: "sf", label: "Superflex" }, { key: "1qb", label: "1QB" }];
// Superflex starts two quarterbacks, so a QB holds his draft value; with one
// starting spot he drops about a round. Tight ends take longest to pay off.
export const WEIGHTS = {
  sf: { QB: 1.0, RB: 1.03, WR: 1.03, TE: 0.94 },
  "1qb": { QB: 0.86, RB: 1.05, WR: 1.04, TE: 0.93 },
};
export const MOCK_GRADE_YEARS = ["2029"];
// Pick 1 → 1.0, 16 → 1.9, 32 → 2.9.
export const mockGrade = (pick) => 1 + (pick - 1) / 16;
export const RECRUIT_GRADE_YEARS = ["2030"];
// The No. 1 recruit → 2.0, 51st → 3.0, 101st → 4.0.
export const recruitGrade = (rank) => Math.min(10, 2 + (rank - 1) / 50);

export const gradePoints = (grade) => Math.max(0, 110 - 10 * grade);
export const dynastyValue = (grade, pos, format) => gradePoints(grade) * (WEIGHTS[format]?.[pos] ?? 1);

// players: [{ id, year, pos, grade (1–10 or null), implied, cr (class rank) }] → { ranked: [player & { rank, posRank, value }], unranked }
export function dynastyRankings(players, { format = "sf", order = null } = {}) {
  const byClass = (a, b) => String(a.year || "").localeCompare(String(b.year || "")) || (a.cr ?? Infinity) - (b.cr ?? Infinity) || String(a.id).localeCompare(String(b.id));
  const graded = [];
  const unranked = [];
  players.filter((p) => DYNASTY_RANK_POSITIONS.includes(p.pos)).forEach((p) => {
    const grade = p.grade ?? p.implied ?? null;
    if (grade == null) unranked.push(p);
    else graded.push({ ...p, value: dynastyValue(grade, p.pos, format) });
  });
  graded.sort((a, b) => b.value - a.value || byClass(a, b));
  const list = order ? handOrder(graded, unranked, order) : graded;
  const placed = new Set(list.map((p) => p.id));
  return { ranked: numbered(list), unranked: unranked.filter((p) => !placed.has(p.id)).sort(byClass) };
}
function numbered(list) {
  const seen = {};
  return list.map((p, i) => ({ ...p, rank: i + 1, posRank: (seen[p.pos] = (seen[p.pos] || 0) + 1) }));
}
// A loaded list's rankings (data.js loadDynastyList), in the admin's saved
// order unless another is given (null = the formula's).
export const rankingsOf = (data, format, order = data.hand[format]) => dynastyRankings(data.players, { format, order });
// One class out of the devy list: same order, its own ranks (devyRank: his
// rank in the whole list).
export function classOf({ ranked, unranked }, year) {
  return {
    ranked: numbered(ranked.filter((p) => p.year === year).map((p) => ({ ...p, devyRank: p.rank }))),
    unranked: unranked.filter((p) => p.year === year),
  };
}
function handOrder(graded, unranked, order) {
  const byId = new Map([...graded, ...unranked].map((p) => [p.id, p]));
  const list = [...new Set(order)].map((id) => byId.get(id)).filter(Boolean);
  const has = new Set(list.map((p) => p.id));
  graded.forEach((p, i) => {
    if (has.has(p.id)) return;
    list.splice(i ? list.findIndex((x) => x.id === graded[i - 1].id) + 1 : 0, 0, { ...p, isNew: true });
  });
  return list;
}

// ── Hand-ranking (components/AdminDynasty.jsx) ──
// ids with one moved to a spot (0 = first).
export function moveId(ids, id, to) {
  const from = ids.indexOf(id);
  const spot = Math.max(0, Math.min(ids.length - 1, to));
  if (from < 0 || from === spot) return ids;
  const next = ids.filter((x) => x !== id);
  next.splice(spot, 0, id);
  return next;
}
// ids with each position's spots kept but filled in `from`'s order; anyone
// not in `from` goes last at his position.
export function matchPositions(ids, from, posOf) {
  const at = new Map(from.map((id, i) => [id, i]));
  const queues = {};
  ids.forEach((id) => { (queues[posOf(id)] = queues[posOf(id)] || []).push(id); });
  Object.values(queues).forEach((q) => q.sort((a, b) => (at.get(a) ?? 1e9) - (at.get(b) ?? 1e9)));
  return ids.map((id) => queues[posOf(id)].shift());
}

// ── Season stats (stats.json — scripts/buildDynastyStats.cjs) ──
// PPR points off season totals: 4 a passing TD, −2 an interception, a point
// a catch. Fumbles and two-point plays aren't in the data.
export function pprPoints(s) {
  if (!s) return null;
  const v = (k) => s[k] || 0;
  return Math.round(v("py") / 25 + 4 * v("ptd") - 2 * v("int") + (v("ry") + v("cy")) / 10 + 6 * (v("rtd") + v("ctd")) + v("rec"));
}
const per = (a, b) => (b ? Math.round((10 * a) / b) / 10 : null);
const col = (key, label, title, get, low = false) => ({ key, label, title, get, low });
const PASS_CATCHER = [
  col("rec", "Rec", "Receptions", (s) => s.rec || 0),
  col("cy", "Yds", "Receiving yards", (s) => s.cy || 0),
  col("ypr", "Y/R", "Yards per catch", (s) => per(s.cy || 0, s.rec)),
  col("ctd", "TD", "Receiving touchdowns", (s) => s.ctd || 0),
];
// Each position's columns.
export const STAT_COLS = {
  QB: [
    col("py", "Pass Yds", "Passing yards", (s) => s.py || 0),
    col("ptd", "Pass TD", "Passing touchdowns", (s) => s.ptd || 0),
    col("int", "INT", "Interceptions", (s) => s.int || 0, true),
    col("ry", "Rush Yds", "Rushing yards", (s) => s.ry || 0),
    col("rtd", "Rush TD", "Rushing touchdowns", (s) => s.rtd || 0),
  ],
  RB: [
    col("ry", "Rush Yds", "Rushing yards", (s) => s.ry || 0),
    col("ypc", "Y/C", "Yards per carry", (s) => per(s.ry || 0, s.ra)),
    col("rtd", "Rush TD", "Rushing touchdowns", (s) => s.rtd || 0),
    col("rec", "Rec", "Receptions", (s) => s.rec || 0),
    col("cy", "Rec Yds", "Receiving yards", (s) => s.cy || 0),
  ],
  WR: PASS_CATCHER,
  TE: PASS_CATCHER,
};
export const statText = (v) => (v == null ? "—" : Number(v).toLocaleString("en-US"));
