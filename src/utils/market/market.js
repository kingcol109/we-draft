// src/utils/market/market.js
//
// The Prospect Market (user, 2026-12-26): a play-money stock market on
// draft prospects at /market (pages/Market.jsx). No cash and no prizes: a
// social-credit game. Shares list at an IPO price from our data
// (scripts/buildMarketIpo.mjs → ipo{year}.json) and, when trading opens,
// settle on draft night at the price of the pick he actually went at
// (priceForPick), so a prospect priced too high or too low is a real
// opportunity: mispricing is part of the game (user's call).
//
// Plain functions, no React; the build script uses them too.

// A pick → its share price: ~$500 for No. 1, ~$290 for No. 32, ~$90 for
// No. 100, ~$12 at the end of the draft. Past the draft (a projection
// beyond pick 262): a penny stock, falling toward $0.25. Cents kept.
export const LAST_PICK = 262;
export function priceForPick(pick) {
  const p = Math.max(1, Number(pick) || LAST_PICK + 60);
  const v = p <= LAST_PICK
    ? 8 + 492 * Math.exp(-(p - 1) / 55)
    : Math.max(0.25, 8 * Math.exp(-(p - LAST_PICK) / 120));
  return Math.round(v * 100) / 100;
}
// A price → the pick it implies (the curve, inverted); null past the draft.
export function pickForPrice(price) {
  const v = Number(price);
  if (!(v > 8)) return null;
  return Math.max(1, Math.round((1 - 55 * Math.log((v - 8) / 492)) * 10) / 10);
}
// Community Grade (1 Early First … 10 UDFA) → the pick a grade usually means.
export const GRADE_PICK = [null, 8, 17, 27, 48, 80, 115, 150, 185, 220, 290];

// The draft round a pick falls in ("R1" … "R7", "UDFA").
export const roundOf = (pick) => (pick == null || pick > LAST_PICK ? "UDFA" : `R${Math.min(7, Math.ceil(pick / 32))}`);

// Tickers: first initial + last name, 4 letters (Jeremiah Smith → JSMI),
// then other spellings when taken; best-priced prospect claims first.
export function makeTickers(players) {
  const used = new Set();
  const out = new Map();
  const clean = (s) => String(s || "").toUpperCase().replace(/[^A-Z]/g, "");
  players.forEach((x) => {
    const f = clean(x.F) || "X", l = clean(x.L) || "X";
    const tries = [
      f[0] + l.slice(0, 3), f[0] + l.slice(0, 2) + l.slice(-1), f.slice(0, 2) + l.slice(0, 2), f[0] + l.slice(0, 4),
      f.slice(0, 2) + l.slice(0, 3), f[0] + l[0] + l.slice(-2),
    ].map((t) => t.padEnd(3, "X"));
    let t = tries.find((c) => !used.has(c));
    for (let n = 2; !t; n++) { const c = `${f[0]}${l.slice(0, 2)}${n}`; if (!used.has(c)) t = c; }
    used.add(t);
    out.set(x.i, t);
  });
  return out;
}

// Positions as the market's sectors.
export const SECTORS = {
  QB: "Quarterbacks", RB: "Running Backs", WR: "Wide Receivers", TE: "Tight Ends", OL: "Offensive Line",
  DL: "Defensive Line", EDGE: "Edge Rushers", LB: "Linebackers", DB: "Secondary",
};

// The market's index, the WD100: its 100 priciest listings at IPO, scaled
// to 1,000.00 on IPO day (the divisor keeps it there until prices move).
export function indexOf(players, prices = null) {
  const top = players.slice(0, 100);
  const base = top.reduce((a, x) => a + x.p, 0) || 1;
  const now = top.reduce((a, x) => a + (prices?.[x.i] ?? x.p), 0);
  return Math.round((now / base) * 100000) / 100;
}

// The play money a new portfolio opens with.
export const STARTING_CASH = 100000;

export const money = (v, { cents = true } = {}) => (v == null ? "—" : `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`);
// A shares-outstanding figure for the "market cap" flavor: 1,000,000 a listing.
export const SHARES_OUT = 1000000;
export const compact = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : money(v, { cents: false }));
