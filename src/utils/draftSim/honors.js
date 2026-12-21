// src/utils/draftSim/honors.js
//
// A Draft Sim prospect's awards and honors, for the desk (Walter Donaldson
// mostly, and a We-Draft.com fact under the pick). Baked weekly into
// compSnapshots/simGames (scripts/buildSimGamesSnapshot.mjs) as each
// prospect's stats entry's `honors`, so it rides along to the board as
// p.stats.honors:
//   [[season, name, kind], …]
//   kind "a" — a national award (ESPN, awards/_byAthlete: "Heisman Trophy")
//   kind "h" — an All-America or all-conference team (honors/_byCfbd +
//              _byPlayer, scripts/importHonors.js: "First-Team All-SEC")
// No imports — the build (Node) and the app share it.

// Awards that aren't about playing football (coaches, scholars, service,
// contributions) — never baked.
export const SKIP_AWARDS = new Set([
  "Frank Broyles Award", "Buddy Teevens Award", "Eddie Robinson Award", "The Home Depot Award",
  "NCFAA Contributions Award", "Campbell Trophy", "Disney Spirit Award", "Wuerffel Trophy",
]);
// ESPN's names → how people say them.
const AWARD_NAME = { "Heisman Memorial Trophy": "Heisman Trophy" };
export const awardName = (n) => AWARD_NAME[n] || n;
// The bigger the award, the likelier it's the one talked about.
const AWARD_RANK = { "Heisman Trophy": 10, "Maxwell Award": 8, "Walter Camp Award": 8 };
const awardRank = (n) => AWARD_RANK[n] || 6;

const NOTE = { "Return Specialist": "return specialist", "All-Purpose": "all-purpose player" };
// "First-Team All-SEC (Return Specialist)" → "First-Team All-SEC return specialist".
const honorText = (label) => String(label).replace(/ \((.+)\)$/, (_, n) => (NOTE[n] ? ` ${NOTE[n]}` : ""));
// How much an honor says: All-America over all-conference, first team over
// the rest, a returner / all-purpose spot under his own position's. 0 = not
// worth a line (third team, honorable mention).
function honorRank(label) {
  const noted = / \(.+\)$/.test(label) ? 2 : 0;
  if (/All-America/i.test(label)) return (/^First-Team /.test(label) ? 10 : /^(Second|Third)-Team |^Honorable/.test(label) ? 7 : 8) - noted;
  if (/^First-Team All-/.test(label)) return 5 - noted;
  if (/^Second-Team All-/.test(label)) return 2 - noted;
  return 0;
}

const TIMES = ["", "", "two-time", "three-time", "four-time", "five-time"];
const listOf = (xs) => (xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const article = (w) => (/^[aeiou]/i.test(w) ? "an" : "a");

// p.stats.honors → { award, allAmerican, allConf } — each null or its
// variables for the desk's lines:
//   award        { award, awardYear, awardTimes, awards, awardCount, rank }
//                (awards: every award he won that season, "the Heisman
//                Trophy and the Maxwell Award"; awardCount: how many)
//   allAmerican / allConf  { honor, aHonor, honorYear, honorTimes, rank }
export function honorsOf(stats) {
  const rows = stats?.honors || [];
  if (!rows.length) return { award: null, allAmerican: null, allConf: null };

  // Awards: the biggest (latest on a tie), with every other one that season.
  const won = {};
  rows.filter((r) => r[2] === "a").forEach(([season, name]) => { (won[name] ||= new Set()).add(season); });
  const best = Object.keys(won).sort((a, b) => awardRank(b) - awardRank(a) || Math.max(...won[b]) - Math.max(...won[a]))[0];
  let award = null;
  if (best) {
    const year = Math.max(...won[best]);
    const sameYear = Object.keys(won).filter((n) => won[n].has(year)).sort((a, b) => awardRank(b) - awardRank(a));
    award = {
      award: best, awardYear: String(year), awardTimes: TIMES[won[best].size] || "",
      awards: listOf(sameYear.map((n) => `the ${n}`)), awardCount: sameYear.length, rank: awardRank(best),
    };
  }

  // Teams: the best All-America line, and the best all-conference one.
  const teams = {};
  rows.filter((r) => r[2] === "h" && honorRank(r[1]) > 0).forEach(([season, label]) => { (teams[label] ||= new Set()).add(season); });
  const pick = (aa) => {
    const label = Object.keys(teams).filter((l) => /All-America/i.test(l) === aa)
      .sort((a, b) => honorRank(b) - honorRank(a) || Math.max(...teams[b]) - Math.max(...teams[a]))[0];
    if (!label) return null;
    const text = honorText(label);
    const seasons = [...teams[label]].sort();
    return {
      honor: text, aHonor: `${article(text)} ${text}`, honorYear: listOf(seasons.map(String)),
      honorTimes: TIMES[seasons.length] || "", rank: honorRank(label),
    };
  };
  return { award, allAmerican: pick(true), allConf: pick(false) };
}

// The build's side: one prospect's rows, deduped and sorted (oldest first).
//   awards: [[season, name, desc], …] (awards/_byAthlete)
//   teams:  [[season, label, school], …] (honors/_byCfbd / _byPlayer)
export function bakeHonors(awards = [], teams = []) {
  const out = [];
  const seen = new Set();
  const add = (season, name, kind) => {
    const k = `${season}|${name}|${kind}`;
    if (!season || !name || seen.has(k)) return;
    seen.add(k);
    out.push([Number(season), name, kind]);
  };
  awards.forEach(([season, name]) => { if (!SKIP_AWARDS.has(name)) add(season, awardName(name), "a"); });
  teams.forEach(([season, label]) => { if (honorRank(label) > 0) add(season, label, "h"); });
  return out.sort((a, b) => a[0] - b[0]);
}
