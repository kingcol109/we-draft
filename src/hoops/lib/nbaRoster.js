// src/hoops/lib/nbaRoster.js — an NBA team's roster for the sim's Roster tab
// (ESPN, read in the browser), by position group. ESPN only gives the broad
// position (G / F / C).
import { GROUPS, GROUP_NAMES } from "./constants";

const cache = {};
// → [players, depth order]: the shape the Roster tab loads. ESPN has no
// depth chart to order by, so the second is always empty.
export const loadNbaRoster = (abbr) => (cache[abbr] ||= fetch(`https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${abbr.toLowerCase()}/roster`)
  .then((r) => { if (!r.ok) throw new Error(`Roster ${r.status}`); return r.json(); })
  .then((j) => [(j.athletes || []).map((a) => ({
    id: a.id, fullName: a.fullName, position: a.position?.abbreviation || "", jersey: a.jersey || "", experience: a.experience?.years ?? null, rosterStatus: "active",
  })), []])
  .catch((e) => { delete cache[abbr]; throw e; }));

// Veterans first in each group; this draft's picks (rookie) lead it.
const groupOf = (p) => p.prospect?.group || (/C$/.test(p.position) && !/F/.test(p.position) ? "C" : /F/.test(p.position) ? "F" : "G");
const years = (p) => (p.rookie ? Infinity : p.experience ?? 0);
export function groupNbaRoster(players) {
  if (!players.length) return {};
  return Object.fromEntries(GROUPS.map((g) => [GROUP_NAMES[g], players.filter((p) => groupOf(p) === g).sort((a, b) => years(b) - years(a) || a.fullName.localeCompare(b.fullName))]).filter(([, list]) => list.length));
}
