// src/hoops/lib/board.js — the order of a class.
//
// By grade until someone hand-orders it (hoopsBoards/{year}.order). Players
// missing from a hand order (added since) slot in by grade: ahead of the
// first listed player graded below them, or at the end.
import { mainGroup } from "./constants";

const BIG = 99;
export const byGrade = (a, b) => (a.com.avg ?? BIG) - (b.com.avg ?? BIG) || (a.com.pot ?? BIG) - (b.com.pot ?? BIG)
  || `${a.Last} ${a.First}`.localeCompare(`${b.Last} ${b.First}`);

export function orderPlayers(players, order = null) {
  const graded = [...players].sort(byGrade);
  if (!order?.length) return graded;
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const out = [...new Set(order)].map((id) => byId[id]).filter(Boolean);
  const listed = new Set(out.map((p) => p.id));
  graded.filter((p) => !listed.has(p.id)).forEach((p) => {
    const at = p.com.avg == null ? -1 : out.findIndex((x) => (x.com.avg ?? BIG) > p.com.avg);
    if (at < 0) out.push(p); else out.splice(at, 0, p);
  });
  return out;
}
// Adds rank (class) and posRank (within his main group) to an ordered class.
export function rankPlayers(ordered) {
  const n = {};
  return ordered.map((p, i) => {
    const g = mainGroup(p);
    if (g) n[g] = (n[g] || 0) + 1;
    return { ...p, rank: i + 1, posRank: g ? n[g] : null };
  });
}
export const move = (list, from, to) => {
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, x);
  return next;
};
