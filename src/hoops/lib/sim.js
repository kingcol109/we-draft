// src/hoops/lib/sim.js — a plain run of the draft off the board: the weekly
// mock's auto-fill (admin/AdminMocks.jsx). The Draft Sim itself runs on
// football's engine (lib/simData.js), with PICK_VALUES as its trade chart.
//
// CPU picks: the best "effective rank" among the next names on the board —
// board rank + seeded noise that grows down the board, plus a small push away
// from a position group the team's already drafted. No team needs yet.
import { mulberry32 } from "./draftOrder";
import { mainGroup } from "./constants";

// The NBA Draft Value Chart (user, 2026-12-30): what each pick is worth in a
// trade, No. 1 to No. 60.
export const PICK_VALUES = [
  1000, 684, 336, 276, 234, 205, 170, 155, 135, 121, 107, 94, 86, 82, 71,
  66, 59, 52, 48, 44, 41, 35, 31, 28, 25, 22, 19, 17, 15, 13,
  12, 10, 9, 8, 7, 6, 5, 4, 3, 3, 2, 2, 2, 1, 1,
  1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
];
const CONSIDERED = 14;

// picks: buildPicks' rows; board: ranked players, best first.
export function createSim({ picks, board, seed }) {
  return {
    picks: picks.slice(0, board.length).map((p) => ({ ...p, playerId: null })),
    byId: Object.fromEntries(board.map((p) => [p.id, p])),
    available: board.map((p) => p.id), at: 0, seed,
  };
}
export const isDone = (s) => s.at >= s.picks.length;
export const onClock = (s) => s.picks[s.at] || null;

export function cpuChoice(s) {
  const pick = onClock(s);
  const rng = mulberry32(s.seed + pick.overall * 7919);
  const drafted = s.picks.filter((p) => p.playerId && p.team === pick.team).map((p) => mainGroup(s.byId[p.playerId]));
  let best = null;
  s.available.slice(0, CONSIDERED).forEach((id) => {
    const p = s.byId[id];
    // Two rolls averaged: usually close to the board, now and then a surprise.
    const noise = (rng() + rng() - 1) * (0.9 + p.rank * 0.32);
    const score = p.rank + noise + (drafted.includes(mainGroup(p)) ? 1.5 : 0);
    if (!best || score < best.score) best = { id, score };
  });
  return best?.id || null;
}
export function makePick(s, playerId) {
  if (isDone(s) || !s.available.includes(playerId)) return s;
  return { ...s, picks: s.picks.map((p, i) => (i === s.at ? { ...p, playerId } : p)), available: s.available.filter((id) => id !== playerId), at: s.at + 1 };
}
