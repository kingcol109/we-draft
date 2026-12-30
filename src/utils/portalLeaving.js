// src/utils/portalLeaving.js
//
// How many players each FBS school is losing, and where that ranks (user,
// 2026-12-30: the roster pages' written part). Confirmed departures only: in
// the portal or already moved, declared for the draft, out of eligibility —
// never our own "Likely in the NFL" projection.
//   compSnapshots/_portal_leaving  { season, builtAt, json: { [slug]:
//     [portal, nfl, eligibility] } } — server/portal/public.js, every portal
//     rebuild; small, since every roster page reads it.
// Pure: no React, no Firebase.
import { mostText, rankTeams } from "./portalPress.js";

export const LEAVING_DOC = "_portal_leaving";
// press: buildPortalPress's result.
export const packLeaving = ({ season, teams }) => ({ season, json: JSON.stringify(Object.fromEntries(Object.entries(teams).map(([slug, t]) => [slug, [t.out, t.nf, t.el]]))) });
export const unpackLeaving = (d) => (d?.json ? JSON.parse(d.json) : null);

const sum = (c) => c.reduce((a, n) => a + n, 0);
// "the eighth-most in the Big Ten and 40th-most in the country" — counted
// from the bottom ("fewest") for a school in the lower half nationally.
function place(teams, confOf, slug, metric) {
  const most = rankTeams({ teams }, confOf, metric)[slug];
  const few = rankTeams({ teams }, confOf, metric, { low: true })[slug];
  return most.nat <= few.nat ? mostText(most) : mostText(few, "fewest");
}

// own: the school's counts as its page shows them now, over the saved ones.
// → two sentences, or just the count while the saved counts aren't there.
export function leavingText({ school, slug, own, saved, confOf }) {
  const [portal, nfl, elig] = own;
  const total = sum(own);
  const teams = saved && { ...saved, [slug]: own };
  const why = [portal && `${portal} to the transfer portal`, nfl && `${nfl} to the NFL Draft`, elig && `${elig} out of eligibility`].filter(Boolean);
  const list = why.length > 2 ? `${why.slice(0, -1).join(", ")} and ${why[why.length - 1]}` : why.join(" and ");
  if (!total) return `${school} has no confirmed departures so far.`;
  const lead = `${total} ${total === 1 ? "player is" : "players are"} leaving ${school}`;
  if (!teams) return `${lead}: ${list}.`;
  return [
    `${lead}, ${place(teams, confOf, slug, sum)}: ${list}.`,
    portal > 0 && portal < total && `The ${portal === 1 ? "one portal loss is" : `${portal} portal losses are`} ${place(teams, confOf, slug, (c) => c[0])}.`,
  ].filter(Boolean).join(" ");
}
