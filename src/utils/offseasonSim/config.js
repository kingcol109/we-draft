// src/utils/offseasonSim/config.js
//
// Every knob the NFL Offseason Sim runs on (engine.js, cpu.js, value.js,
// frenzy.js) — money in $M. ADMIN ONLY until We-Draft.com licenses the
// contract data (user, 2026-12-12).

export const POSITIONS = ["QB", "RB", "WR", "TE", "OT", "IOL", "IDL", "EDGE", "LB", "CB", "S", "K", "P", "LS"];
export const POS_LABEL = {
  QB: "Quarterback", RB: "Running Back", WR: "Wide Receiver", TE: "Tight End", OT: "Offensive Tackle", IOL: "Interior OL",
  IDL: "Interior DL", EDGE: "Edge Rusher", LB: "Linebacker", CB: "Cornerback", S: "Safety", K: "Kicker", P: "Punter", LS: "Long Snapper",
};
export const SPECIALISTS = ["K", "P", "LS"];

export const DEFAULT_CONFIG = {
  // The 2027 salary cap (projection — the league sets it in late February).
  // A pool for another league year brings its own cap (data.cap), and the
  // dollar knobs below (minimums, cushions, room wanted, depth pay, rookie
  // pool) scale with it — they're set for a $320M cap (capBase).
  cap: 320,
  capBase: 320,
  // Kept back for the season (injury replacements, in-season moves).
  cushion: { min: 4, max: 12 },
  // The ask model — fit against the 2024–26 offseasons (node
  // scripts/backtestNflOffseason.mjs --fit; re-fit when the pool changes):
  // a player's worth = the free-agent market (deals free agents signed the
  // last three league years, as cap shares × this year's cap) at his
  // percentile in this year's class ^ marketCurve × marketHeat (free-agent
  // money is top-heavy: the class's median gets little), blended with his
  // current deal (anchor of the weight), less ageDecay a year past his
  // position's decline age (small: the aged rating covers most of it).
  marketHeat: 1.15,
  marketCurve: 3.75,
  anchor: 0.6,
  ageDecay: 0.03,

  // Restricted (3 accrued seasons) and exclusive-rights (2 or fewer) free
  // agents: their club keeps them by tendering a one-year deal — the
  // minimum for an ERFA, an RFA tender level (data.tenders: right of first
  // refusal, 2nd-round, 1st-round) for an RFA — or lets them go
  // unrestricted. (Offer sheets aren't simulated: a tendered player stays.)
  // CPU tender calls by the club's own rating of him.
  tender: { erfaMin: 55, rfaMin: 60, second: 72, first: 80 },
  // Camp bodies: after the market, CPU clubs fill their offseason roster
  // (90-man, before the draft class lands) with minimum one-year deals —
  // their own players first. Outside the top 51, so no cap hit. Bodies per
  // position = depth × campDepth (specialists: one).
  campDepth: 1.8,
  // How far a club favors its own camp bodies (rating points — 100: its own
  // first, the futures deals of January).
  campOwn: 100,
  // × every club's price ceiling for its own expiring players (the ones a
  // club really wanted were extended before they got here).
  keepScale: 0.85,

  // Starters a team fields, and the bodies it wants under contract at each
  // position before the draft.
  starters: { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, IOL: 3, IDL: 2, EDGE: 2, LB: 2, CB: 3, S: 2, K: 1, P: 1, LS: 1 },
  depth: { QB: 2, RB: 3, WR: 5, TE: 3, OT: 4, IOL: 5, IDL: 4, EDGE: 4, LB: 4, CB: 5, S: 4, K: 1, P: 1, LS: 1 },
  // How much a position matters, for priorities and pay.
  posValue: { QB: 1.6, EDGE: 1.25, OT: 1.2, CB: 1.1, IDL: 1.05, WR: 1.05, IOL: 0.95, S: 0.9, LB: 0.85, TE: 0.85, RB: 0.75, K: 0.4, P: 0.35, LS: 0.25 },

  // Aging: decline starts at `decline` (years); `peak` = still improving before it.
  decline: { QB: 34, RB: 28, WR: 30, TE: 30, OT: 32, IOL: 32, IDL: 31, EDGE: 30, LB: 30, CB: 29, S: 30, K: 37, P: 37, LS: 38 },
  ageRate: 1.15,
  youngBump: 3,
  // Retirement (expiring players only): from this age, rising per year,
  // less for good players.
  retire: { from: 35, base: 0.14, perYear: 0.13, specialistShift: 4 },

  // Veteran minimum by accrued seasons (0, 1, 2, 3, 4–6, 7+).
  minSalary: [0.885, 1.06, 1.14, 1.21, 1.32, 1.46],
  // First-year cap hit of a new deal, × APY, by length (1–5+ years).
  firstYearHit: [1, 0.85, 0.72, 0.66, 0.62],
  // Contract length by rating band × age (under 27, 27–29, 30–32, 33+):
  // the average real free-agent deal, 2024–26 (scripts/backtestNflOffseason.mjs).
  years: [
    [85, [2.7, 2.4, 2.2, 1.5]],
    [78, [2.1, 1.9, 1.6, 1.2]],
    [70, [1.6, 1.4, 1.3, 1.3]],
    [62, [1.4, 1.1, 1.2, 1.2]],
    [0, [1.1, 1.1, 1.1, 1.1]],
  ],
  // Guarantees a player expects (share of the deal), by rating band — the
  // real averages, 2024–26.
  gtdExpect: [[85, 0.57], [78, 0.55], [70, 0.42], [62, 0.25], [0, 0.08]],

  // The clubs (style draws by contention): spend = share of usable space
  // they mean to use, ageCap = oldest they'll give a multi-year deal,
  // star = pull toward the best players, pay = what they pay ×their worth.
  styles: {
    allin: { label: "All-In", spend: [0.85, 1], ageCap: 33, star: 0.35, pay: 1.08, standard: 80, keep: 1.08 },
    contend: { label: "Contend", spend: [0.7, 0.9], ageCap: 32, star: 0.2, pay: 1.02, standard: 78, keep: 1.02 },
    balanced: { label: "Balanced", spend: [0.55, 0.8], ageCap: 31, star: 0.1, pay: 0.98, standard: 76, keep: 0.98 },
    retool: { label: "Retool", spend: [0.6, 0.85], ageCap: 29, star: 0.25, pay: 1.04, standard: 76, keep: 0.92 },
    rebuild: { label: "Rebuild", spend: [0.45, 0.75], ageCap: 28, star: 0, pay: 0.92, standard: 72, keep: 0.85 },
  },
  // Team opinion: around the consensus rating (sd), plus a per-team taste
  // for each position (sd) — "every team has its own board".
  opinionSd: 3.2,
  posTasteSd: 1.6,

  // Players: personality weights drawn per run (money / winning / role /
  // loyalty), and how they weigh years and guarantees.
  personality: { money: [0.75, 1.25], win: [0, 0.35], role: [0, 0.3], loyal: [0, 0.12] },
  // Top players test the market instead of re-signing (rating ≥ 80: chance
  // × (rating − 76) / 20).
  testMarket: 0.55,

  // Periodic: the windows, and how much a player's bar (his ask × this)
  // falls each one — the market softens.
  windows: ["Legal Tampering", "Day 1", "Day 2", "Week 1", "Week 2", "Pre-Draft"],
  bar: [1.04, 0.98, 0.93, 0.87, 0.8, 0.6],
  // An unsigned player's ask falls this much a window after the first two.
  soften: 0.92,
  // The best players wait for a market to form: offers needed in window 1.
  patience: { stars: 82, shop: 74, offers: 2 },

  // Frenzy: live bidding (UDFA-style).
  frenzy: { clockMs: 180000, tickMs: 1000, quietMs: 15000, maxCpuBids: 10, bids: { low: [0.85, 0.05], market: [1, 0.1], high: [1.15, 0.2] } },

  // When the market closes: good players still unsigned (proj ≥ bargainMin)
  // take one-year prove-it deals at their softened ask × bargain; then
  // teams fill depth at the minimum from whoever's left.
  bargainMin: 66,
  bargain: 0.85,
  fillDepth: true,
  // Users: how many expiring players around the league they can star.
  boardMax: 40,
};

// Rookie pool cap hits: the first-year hit of the pick (≈ 2026 scale; ×
// the cap's scale for another year).
export const rookieHit = (pick, scale = 1) => scale * (0.85 + 6 * Math.exp(-(pick - 1) / 12) + 1.75 * Math.exp(-(pick - 1) / 55));
// Default RFA tenders for a $320M cap (2026's, grown with the cap).
export const DEFAULT_TENDERS = [3.74, 6.13, 8.55];
