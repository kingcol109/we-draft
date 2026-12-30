// src/components/draftSim/gradeOf.js
//
// A prospect's grade badge in the sim: { label, short, qualifier, unit, bg,
// border, fg? (lettering; white unless given) }, or null when he has no grade. Football's comes from his community
// average; a sim with its own grade scale (We-Draft Hoops) puts a ready-made
// `badge` on each prospect.
import { gradeLabel, gradeLook } from "../../utils/communityGrades";

export function gradeOf(p) {
  if (p?.badge !== undefined) return p.badge;
  const label = gradeLabel(p?.avg);
  return label ? { label, unit: "RD", ...gradeLook(label) } : null;
}
// "EDGE3", or the prospect's own wording ("G3": a guard listed PG/SG).
export const posRankOf = (p) => p.posRankText || (p.positionRank ? `${p.Position}${p.positionRank}` : null);
