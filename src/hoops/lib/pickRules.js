// src/hoops/lib/pickRules.js — who gets each traded pick once the order's set:
// the protections and swaps on the 2027 and 2028 drafts, from RealGM's future
// picks by team (the user's copy, 2026-12-30). A new trade means editing these,
// or overriding the pick in Hoops Admin → Draft Order.
//
// Each year's rules take at, the slot every team's own pick landed in
// ({ "1_ATL": 20, "2_ATL": 51 }), and return the picks that change hands
// ({ "1_ATL": "SA" }). A pick that isn't in there stays with its own team.
// "More favorable" is the earlier pick.

// deal: hands out one round's picks. give(team, to); sort(teams) — best first.
function deal(round, at) {
  const owners = {};
  return {
    owners, slot: (t) => at[`${round}_${t}`],
    give: (t, to) => { owners[`${round}_${t}`] = to; },
    sort: (...teams) => teams.flat().filter(Boolean).sort((a, b) => at[`${round}_${a}`] - at[`${round}_${b}`]),
  };
}

function rules2027(at) {
  const { owners: first, slot, give, sort } = deal(1, at);
  give("ATL", "SA");
  // New Orleans: the better of Milwaukee's and its own; the other goes to
  // Atlanta unless it's top four too.
  const [np, other] = sort("MIL", "NO");
  give(np, "NO"); give(other, slot(other) >= 5 ? "ATL" : "NO");
  // Houston can swap with Brooklyn.
  const [hb, bh] = sort("HOU", "BKN");
  give(hb, "HOU"); give(bh, "BKN");
  give("PHX", "HOU");
  give("NY", slot("NY") <= 16 ? "BKN" : "NO");
  if (slot("DAL") >= 3) give("DAL", "CHA");
  if (slot("MIA") >= 15) give("MIA", "CHA");
  const [best, mid, last] = sort("CLE", "MIN", "UTAH");
  give(best, "MEM"); give(mid, "UTAH"); give(last, "PHX");
  // Oklahoma City: the best of its own, the Clippers' and Denver's (6–30), all
  // but one. The Clippers can swap that one for Toronto's.
  const pool = sort("OKC", "LAC", slot("DEN") >= 6 && "DEN");
  pool.slice(0, -1).forEach((t) => give(t, "OKC"));
  const [lac, tor] = sort(pool[pool.length - 1], "TOR");
  give(lac, "LAC"); give(tor, "TOR");
  if (slot("LAL") >= 5) give("LAL", "MEM");
  give("SA", slot("SA") <= 16 ? "SAC" : "OKC");

  const two = deal(2, at);
  if (two.slot("ATL") >= 56) two.give("ATL", "DAL");
  const [bo, ob] = two.sort("BOS", "ORL");
  two.give(bo, "UTAH"); two.give(ob, "PHX");
  const [bd, db] = two.sort("BKN", "DAL");
  two.give(bd, "WSH"); two.give(db, "MIL");
  if (slot("SA") <= 16) { two.give("CHA", "OKC"); two.give("SAC", "OKC"); } else two.give("CHA", "SAC");
  two.give("MEM", "CHA");
  const [pn, xp] = two.sort("POR", "NO");
  two.give(pn, "CHA"); two.give(xp, two.slot(xp) >= 56 ? "HOU" : "POR");
  two.give("CHI", "OKC"); two.give("CLE", "CHI"); two.give("DEN", "UTAH"); two.give("LAC", "UTAH");
  two.give("UTAH", "IND"); two.give("MIN", "POR"); two.give("WSH", "NY");
  two.give("LAL", slot("LAL") >= 5 ? "NO" : "MEM");
  const four = two.sort("OKC", "HOU", "IND", "MIA");
  two.give(four[1], "NO"); two.give(four[2], "NY");
  const [sa, mia] = two.sort("SA", four[3]);
  two.give(sa, "SA"); two.give(mia, "MIA");
  const [gp, pg] = two.sort("GS", "PHX");
  two.give(pg, "WSH");
  // Philadelphia's three; the second best goes on to Washington.
  const phi = two.sort("PHI", gp, four[0]);
  phi.forEach((t, i) => two.give(t, i === 1 ? "WSH" : "PHI"));
  return { ...first, ...two.owners };
}

// What the 2027 draft settled, for 2028's conditions.
export const settled2027 = (at) => ({ DAL: at["1_DAL"] >= 3, MIA: at["1_MIA"] >= 15, DEN: at["1_DEN"] >= 6 });

function rules2028(at, settled) {
  const { owners: first, slot, give, sort } = deal(1, at);
  // Utah, Cleveland, the Lakers and Atlanta.
  const [uc, cu] = sort("UTAH", "CLE");
  const [ut, la] = sort(uc, "LAL");
  give(ut, "UTAH"); give(la, "LAL");
  const [at1, cl] = sort(cu, "ATL");
  give(at1, "ATL"); give(cl, "CLE");
  // San Antonio can swap for Boston's 2–30; then Boston has what's left, and
  // either gets the Clippers' 17–30 or can swap into Philadelphia's picks.
  const [sa, bos] = slot("BOS") === 1 ? ["SA", "BOS"] : sort("BOS", "SA");
  give(sa, "SA");
  const phiKept = slot("PHI") <= 8;
  if (slot("LAC") >= 17) { give("LAC", "BOS"); give(bos, "BOS"); if (phiKept) give("PHI", "PHI"); }
  else sort(bos, "LAC", phiKept && "PHI").forEach((t, i) => give(t, i ? "PHI" : "BOS"));
  // Brooklyn, New York, Phoenix and Philadelphia's 9–30.
  const three = sort("BKN", "PHX", "NY");
  const four = sort(three, !phiKept && "PHI");
  const phiLast = !phiKept && four.indexOf("PHI") > Math.max(four.indexOf("BKN"), four.indexOf("PHX"));
  const ny = three[2] === "NY" || phiLast ? three[2] : three[1];
  const rest = sort("BKN", "PHX", !phiKept && "PHI").pop();
  four.forEach((t) => { if (t !== ny && t !== rest) give(t, "BKN"); });
  give(ny, "NY");
  // Washington can swap for the one left, then for the worse of Milwaukee's
  // and Portland's.
  const [w, phx] = sort("WSH", rest);
  give(phx, "PHX");
  const [por, mil] = sort("MIL", "POR");
  give(por, "POR");
  const [wsh, left] = sort(w, mil);
  give(wsh, "WSH"); give(left, "MIL");
  const [cm, mc] = sort("CHA", "MIN");
  give(cm, "CHA"); give(mc, "MIN");
  const [od, dO] = sort("OKC", "DAL");
  give(od, "OKC"); give(dO, "DAL");
  if (!settled.MIA) give("MIA", "CHA");
  if (!settled.DEN && slot("DEN") >= 6) give("DEN", "OKC");
  give("ORL", "POR");

  const two = deal(2, at);
  two.give("ATL", "BKN"); two.give("BKN", "NO"); two.give("MEM", "BKN");
  if (two.slot("BOS") >= 46) two.give("BOS", "NY"); else if (slot("BOS") === 1) two.give("BOS", "SA");
  two.sort("GS", "MIL", "OKC").forEach((t, i) => two.give(t, i ? "PHI" : "BOS"));
  if (phiKept) two.give("PHI", "BKN");
  two.give("HOU", "CHA"); two.give("ORL", "CHA");
  // Detroit's four; the worst goes on to Utah.
  const [cha, det] = two.sort("CHA", "LAC");
  two.give(cha, "CHA");
  if (two.slot("DET") >= 56) two.give("DET", "PHI");
  if (!settled.DAL) two.give("MIA", "CHA");
  two.sort(det, "NY", two.slot("DET") < 56 && "DET", settled.DAL && "MIA").forEach((t, i, all) => two.give(t, i === all.length - 1 ? "UTAH" : "DET"));
  const [ip, pi] = two.sort("IND", "PHX");
  two.give(pi, "NY");
  const [chi, ind] = two.sort(ip, "CHI");
  two.give(chi, "CHI"); two.give(ind, "IND");
  two.give("CLE", "UTAH"); two.give("UTAH", "SAC"); two.give("SAC", "POR"); two.give("DAL", "LAC"); two.give("MIN", "DEN"); two.give("NO", "SA");
  if (two.slot("DEN") >= 34) two.give("DEN", "WSH");
  const [lw, wl] = two.sort("LAL", "WSH");
  two.give(lw, "ORL"); two.give(wl, "WSH");
  return { ...first, ...two.owners };
}

const RULES = { 2027: rules2027, 2028: rules2028 };
export const hasRules = (year) => !!RULES[year];
// settled: settled2027(at) from the 2027 order (2028 only).
export const rulesFor = (year, at, settled) => RULES[year]?.(at, settled || { DAL: true, MIA: true, DEN: true }) || {};
