// src/utils/draftSim/simFit.js
//
// The Draft Sim's own copy of the NFL staff fits — compSnapshots/
// simFit_{year}_{Position}, built next to nflFit_{Position} by
// utils/snapshotBuilders.js and read by utils/draftSim/data.js. Same
// numbers as nflFit_{Position}, sized for the sim:
//   • one class per doc (a 2027 sim doesn't download 2028's players), and
//   • each player's fits as one string, every team in a fixed order
//     (SIM_FIT_TEAMS — the 32 abbreviations sorted), each team
//     "s,GM,HC,OC,DC" (blank for a score that isn't there, the whole team
//     blank for no fit), teams joined by "|". About a third of the
//     [{ a, s, GM, HC, OC, DC }] objects' size.
//   { version, year, position, rows: { [playerId]: "46,46,45,,44|…" },
//     staff? (in the QB doc only: { [team]: { [slot]: { n, id } } }) }
// No imports, so the snapshot build (Node) and the app share it.

export const SIM_FIT_KEYS = ["s", "GM", "HC", "OC", "DC"];

// The team order — passed in (the 32 abbreviations), sorted so the build
// and the app always agree.
export const simFitTeams = (abbrs) => [...abbrs].sort();

// [{ a, s, GM, … }] → "s,GM,HC,OC,DC|…" in team order.
export function encodeSimFits(list, teams) {
  const byTeam = Object.fromEntries((list || []).map((f) => [f.a, f]));
  return teams.map((t) => {
    const f = byTeam[t];
    if (!f) return "";
    return SIM_FIT_KEYS.map((k) => (f[k] == null ? "" : f[k])).join(",").replace(/,+$/, "");
  }).join("|");
}

// "s,GM,HC,OC,DC|…" → [{ a, s, GM, … }] (teams with a fit only).
export function decodeSimFits(str, teams) {
  if (typeof str !== "string") return [];
  const out = [];
  str.split("|").forEach((cell, i) => {
    if (!cell || !teams[i]) return;
    const f = { a: teams[i] };
    cell.split(",").forEach((v, k) => {
      if (v !== "" && SIM_FIT_KEYS[k]) f[SIM_FIT_KEYS[k]] = Number(v);
    });
    out.push(f);
  });
  return out;
}

// Build-side: the simFit docs for each class, from the per-position fits.
// fitsByPos: { [pos]: [{ id, Eligible, fits: [{ a, s, … }] }] }.
// → [{ id: "simFit_{year}_{pos}", data }]
export function buildSimFitDocs({ version, years, fitsByPos, staff, teams }) {
  const order = simFitTeams(teams);
  const docs = [];
  years.map(String).forEach((year) => {
    Object.entries(fitsByPos).forEach(([pos, players]) => {
      const rows = {};
      players.forEach((p) => { if (String(p.Eligible) === year && p.fits?.length) rows[p.id] = encodeSimFits(p.fits, order); });
      // Every class gets a QB doc (it carries the staff names), even empty.
      if (!Object.keys(rows).length && pos !== "QB") return;
      docs.push({ id: `simFit_${year}_${pos}`, data: { version, year, position: pos, rows, ...(pos === "QB" ? { staff } : {}) } });
    });
  });
  return docs;
}
