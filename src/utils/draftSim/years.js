// src/utils/draftSim/years.js
//
// The class the sim drafts by default, and every class it can draft
// (/draftsim/2028). On their own (no imports) so the always-loaded SEO tags
// (components/draftSim/DraftSimMeta.jsx) don't pull in the sim's data code.
export const SIM_YEAR = "2027";
export const SIM_YEARS = ["2027", "2028"];
// The most rounds a class's sim drafts, whatever its board could fill —
// 2028's is three, as its Weekly Mock (weeklyMock.js WEEKLY_ROUNDS_BY_YEAR).
export const ROUND_CAPS = { 2028: 3 };
// The UDFA Frenzy only follows a full 7-round draft, so a class gets it
// only once it can draft 7 (user, 2026-12-14: 2028 never, until its cap
// lifts) — one of the sim's classes, not a re-draft.
export const udfaYear = (year) => SIM_YEARS.includes(String(year)) && (ROUND_CAPS[String(year)] || 7) >= 7;
// Past drafts the sim can re-draft (/draftsim/2026): the real order without
// comp picks, each team's needs going in and the real picks — redraft/{year}.json
// from scripts/buildRedraft.mjs. Public since 2026-12-26 (user); never
// counted, saved or posted (DraftSim.jsx `quiet`).
export const REDRAFT_YEARS = Array.from({ length: 2026 - 2000 + 1 }, (_, i) => String(2026 - i));
// Re-drafts with a We-Draft.com board to draft off (we graded the class):
// 2026 only. Older ones draft off Hindsight alone.
export const WEDRAFT_BOARD_YEARS = ["2026"];
