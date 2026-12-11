// src/utils/plus.js
//
// We-Draft Plus — the paid tier; members see no ads (utils/adFree.js) ($10/month after a 30-day free
// trial; server/shop/memberships.js). A member is on PLUS_UIDS (the site's
// own account) or has users/{uid}.plus === true — or .xMember === true (We-Draft X,
// $25/month, includes Plus). firestore.rules protects both flags like
// role/verified: only an admin or the Stripe webhook sets them.
//
// What Plus unlocks: no ads (utils/adFree.js), Profile → My Binder (utils/printLayouts.js) and the
// Scouting Terminal (/plus, pages/ScoutingTerminal.jsx).
export const PLUS_UIDS = [
  "pYSpX6IRyHdAlYpFP5NNbQ19ARI3", // King Cold Sports
];

// A card-free trial's end (users/{uid}.plusUntil / .xUntil): a Firestore
// Timestamp, or ms right after "Start my free trial" (patched locally).
export const untilMs = (v) => (v == null ? 0 : typeof v === "number" ? v : v.toMillis ? v.toMillis() : v.seconds ? v.seconds * 1000 : 0);
// A membership of their own: paid, comp'd by flag, or a trial still running
// (not the site's own account's standing access).
// Creators (users.creator, server/creators.js) keep We-Draft+ for as long as
// they're creators — no end date, and none is shown (user, 2026-12-11).
export const ownPlus = (profile) => profile?.plus === true || profile?.xMember === true || profile?.creator === true || untilMs(profile?.plusUntil) > Date.now();
export const isPlus = (uid, profile) => !!uid && (PLUS_UIDS.includes(uid) || ownPlus(profile));
