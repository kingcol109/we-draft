// src/utils/portalSim/interest.js
//
// The schools a player in the portal is known to like (user, 2027-01-02: "add
// up to 5 'interest' schools… a little nudge to the sim"). The admin sets them
// in Admin → Go → Portal → Interest (components/GoPortalInterest.jsx):
//   config/portalInterest { players: { [pool id]: { s: [school slugs], n: name, at } } }
//
// What they do in the sims: he starts out more interested in those schools,
// whoever runs them; a CPU school puts him on its board, as one of its
// options there (it still fills the spots it has: two quarterbacks who like
// it are a first choice and a fallback); your school's staff recommends him.
// No money, nothing promised: he still signs with whoever leads.
export const MAX_INTEREST = 5;
export const INTEREST_DOC = ["config", "portalInterest"];

// The doc → { [pool id]: [slugs] }.
export const interestOfDoc = (d) => Object.fromEntries(Object.entries(d?.players || {})
  .map(([id, x]) => [String(id), (x?.s || []).slice(0, MAX_INTEREST)]).filter(([, l]) => l.length));
// { [pool id]: [slugs] } → { [slug]: { [pool id]: 1 } }.
export function interestBySchool(interest) {
  const out = {};
  Object.entries(interest || {}).forEach(([id, slugs]) => slugs.forEach((s) => { (out[s] = out[s] || {})[id] = 1; }));
  return out;
}
