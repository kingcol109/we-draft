// src/utils/mockHub.js
//
// /mocks' list of written mocks, without downloading every mock whole (each
// carries all its picks and notes — ~50 KB). compSnapshots/_mockHub holds a
// card's worth of each public mock, rebuilt every 3 hours
// (scripts/buildMockHub.mjs, in .github/workflows/build-sim-insights.yml):
//   { version, asOf: Timestamp (when the build read the mocks),
//     rows: [card], authors: { [uid]: username } }
// The page (pages/MockDraftHub.jsx) reads it, then only the public mocks
// changed since asOf, whole, and makes cards of those the same way. No
// imports — the build (Node) and the app share it.

export const MOCK_HUB_DOC = "_mockHub";
// The picks a card shows after the lead one.
const TOP = 4;

const millis = (t) => (t?.toMillis ? t.toMillis() : typeof t === "number" ? t : t?._seconds ? t._seconds * 1000 : null);

// A mock doc → the card's fields:
// { id, name, description, rounds, draftClass, unlisted, source, official,
//   ownerId, updatedAt (ms), made, notes,
//   lead: { pickNumber, currentTeam, Last } | null,
//   top: [{ pickNumber, currentTeam, Last }] }
export function mockCardOf(id, m) {
  const picks = Object.values(m.picks || {}).sort((a, b) => a.pickNumber - b.pickNumber);
  const made = picks.filter((p) => p.selection);
  const slim = (p) => (p ? { pickNumber: p.pickNumber, currentTeam: p.currentTeam || "", Last: p.selection?.Last || "" } : null);
  return {
    id,
    name: m.name || "",
    description: m.description || "",
    rounds: m.rounds || 1,
    draftClass: m.draftClass || "2026",
    unlisted: !!m.unlisted,
    source: m.source || "",
    official: !!m.official,
    ownerId: m.ownerId || "",
    updatedAt: millis(m.updatedAt),
    made: made.length,
    notes: picks.filter((p) => p.note?.trim()).length,
    lead: slim(made[0] || picks[0]),
    top: made.slice(1, 1 + TOP).map(slim),
  };
}

// The snapshot's cards with the changed mocks' cards laid over them, newest first.
export function mergeCards(rows, fresh) {
  const byId = new Map((rows || []).map((r) => [r.id, r]));
  (fresh || []).forEach((r) => byId.set(r.id, r));
  return [...byId.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
