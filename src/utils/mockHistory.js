// src/utils/mockHistory.js
//
// No imports, so scripts/buildMockHistory.mjs and the site share it.
// ── Per-class pick history (the player news pages) ──
// compSnapshots/weeklyMockHistory_{year} — every published week of a class
// and where each player went in it, so a player's page reads one small doc
// instead of every week's full mock. Rebuilt on every Publish / sync of a
// published week (AdminWeeklyMock.jsx) and by scripts/buildMockHistory.mjs.
//   { version, year, weeks: [{ id, mockId, ms }] oldest first,
//     players: { [playerId]: [{ w: weekIndex, o: overall, t: team }, …] } }
// (Objects, not [w, o, t] tuples — Firestore can't store arrays in arrays.)
export const mockHistoryDocId = (year) => `weeklyMockHistory_${year}`;
const msOf = (t) => (t?.toMillis ? t.toMillis() : t?._seconds ? t._seconds * 1000 : t?.seconds ? t.seconds * 1000 : 0);
export function buildMockHistory(weekDocs, year) {
  const weeks = (weekDocs || []).filter((w) => w.publishedAt && String(w.year) === String(year))
    .sort((a, b) => msOf(a.publishedAt) - msOf(b.publishedAt));
  const players = {};
  weeks.forEach((w, i) => (w.picks || []).forEach((p) => {
    if (!p.player?.id) return;
    (players[p.player.id] = players[p.player.id] || []).push({ w: i, o: p.overall, t: p.owner });
  }));
  return { year: String(year), weeks: weeks.map((w) => ({ id: w.id, mockId: w.mockId || "", ms: msOf(w.publishedAt) })), players };
}
