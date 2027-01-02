// server/portal/schedule.js
//
// When the scheduled portal sync (api/portal-sync.js) has something to do.
const { toMs } = require("./state");

// The season the open (or next) portal feeds: January 2027's is 2027
// (src/utils/eligibility.js activePortalSeason, in New York time).
function activeSeason(now = new Date()) {
  const [y, m] = now.toLocaleDateString("en-CA", { timeZone: "America/New_York" }).split("-").map(Number);
  return m >= 8 ? y + 1 : y;
}

// { builtAt: the team pages' last build, movedAt: the newest move the admin
// has made since (a manual entry, or a player's own record) } in ms.
async function lastChange(db) {
  const newest = (f) => db.collection("players").orderBy(f, "desc").limit(1).select(f).get().then((s) => toMs(s.docs[0]?.get(f)));
  const [board, manual, ...at] = await Promise.all([
    db.collection("compSnapshots").doc("_portal_board").get(), db.collection("config").doc("portalManual").get(),
    ...["PortalEnteredAt", "PortalCommittedAt", "PortalWithdrawnAt"].map(newest),
  ]);
  return { builtAt: toMs(board.get("builtAt")), movedAt: Math.max(toMs(manual.updateTime), ...at) };
}

module.exports = { activeSeason, lastChange };
