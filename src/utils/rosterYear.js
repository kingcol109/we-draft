// src/utils/rosterYear.js
//
// The depth chart one season ahead (/portal/{team}/roster/2028 — user,
// 2026-12-30): everyone ages a year, players in their last season graduate,
// and this year's signees come back as sophomores. No new signing class.
// Pure: no React, no Firebase — tested in rosterYear.test.js.
import { gradeLabel } from "./gradeScale.js";
import { classOf } from "./portalPress.js";

// Kickers, punters and long snappers share one tab (user, 2026-12-30).
export const SPC = "SPC";
const SPECIALISTS = ["K", "P", "LS"];
// A roster group's key for a position, and for an old ?pos= link (?pos=k).
export const groupKey = (pos) => (SPECIALISTS.includes(pos) ? SPC : pos);
// portalData's ROSTER_GROUPS with the three folded into one, last.
export const withSpecialists = (groups) => [...groups.filter(([k]) => !SPECIALISTS.includes(k)), [SPC, "Special Teams"]];

// staying: this season's roster rows; signees: its high school class.
// likelyPro(row): true for a player expected to be in the NFL by then — he
// goes to pros instead, even from his last season.
// → { players, graduates, pros }. e = seasons left. A row keeps the one it came
// from (base) for his card, whose facts are as of today. A player whose
// first season isn't on file has no known class (classOf), so he can't be
// aged: he stays, still with no class.
export function nextYearRoster(staying = [], signees = [], likelyPro = () => false) {
  const players = [];
  const graduates = [];
  const pros = [];
  staying.forEach((r) => {
    const left = classOf(r);
    if (likelyPro(r)) pros.push({ ...r, f: "n", base: r });
    else if (left == null) players.push({ ...r, base: r });
    else if (left <= 1) graduates.push({ ...r, f: "x", e: 0, fs: true, base: r });
    else players.push({ ...r, e: left - 1, fs: true, base: r });
  });
  signees.forEach((r) => players.push({ ...r, f: "r", role: "", e: 4, fs: true, base: r, signee: true }));
  return { players, graduates, pros };
}

// The roster's prospects in one draft class, by page slug
// ("jeremiah-smith-2027-wr") — whose community grades to look up.
export const classSlugs = (rows, year) => [...new Set(rows.map((r) => r.slug).filter((s) => s && s.includes(`-${year}-`)))];
// A community average (utils/gradeScale.js: 1 = Early First … 10 = UDFA)
// that reads as a first-round grade.
export const isFirstRound = (avg) => /First Round$/.test(gradeLabel(avg) || "");

// Juniors and up can enter the draft: three seasons left or fewer.
export const draftEligible = (left) => left != null && left <= 3;

// The rival whose roster a fan is likeliest to open next (portal slugs —
// utils/portalTeams.js). Anyone else gets the next school in the conference.
const PAIRS = [
  ["ohio-state", "michigan"], ["alabama", "auburn"], ["texas", "oklahoma"], ["florida-state", "florida"], ["usc", "ucla"], ["ole-miss", "mississippi-state"],
  ["oregon", "washington"], ["indiana", "purdue"], ["virginia", "virginia-tech"], ["clemson", "south-carolina"], ["georgia", "georgia-tech"], ["north-carolina", "nc-state"],
  ["kansas", "kansas-state"], ["utah", "byu"], ["california", "stanford"], ["arizona", "arizona-state"], ["wisconsin", "minnesota"], ["iowa", "nebraska"], ["army", "navy"],
  ["pittsburgh", "west-virginia"], ["kentucky", "louisville"], ["oregon-state", "washington-state"], ["miami-oh", "ohio"], ["appalachian-state", "marshall"],
  ["southern-miss", "south-alabama"], ["georgia-southern", "georgia-state"], ["north-texas", "utsa"], ["central-michigan", "western-michigan"], ["toledo", "bowling-green"], ["texas-tech", "baylor"], ["louisiana", "louisiana-monroe"],
];
// Schools whose rival is already paired above.
const ONE_WAY = { "michigan-state": "michigan", "penn-state": "ohio-state", "texas-am": "texas", lsu: "alabama", tennessee: "alabama", miami: "florida-state", "notre-dame": "usc", "oklahoma-state": "oklahoma", missouri: "kansas", tcu: "baylor", "iowa-state": "iowa", cincinnati: "louisville" };
const RIVAL = { ...Object.fromEntries(PAIRS.flatMap(([a, b]) => [[a, b], [b, a]])), ...ONE_WAY };
export function nextSchool(slug, teams) {
  const rival = RIVAL[slug];
  if (rival && teams?.[rival]) return { slug: rival, rival: true };
  const conf = teams?.[slug]?.Conference;
  const list = Object.keys(teams || {}).filter((k) => teams[k].Conference === conf).sort((a, b) => teams[a].School.localeCompare(teams[b].School));
  return list.length > 1 ? { slug: list[(list.indexOf(slug) + 1) % list.length], rival: false } : null;
}
