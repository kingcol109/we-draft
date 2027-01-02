// server/portal/fanTargets.js
//
// Who users sign for each school in the Portal Sim (user, 2027-01-02: the
// Targets tab is the admin's hand-added players, then the top sim players).
// Every finished run is in portalSimResults (utils/portalSim/publicSims.js);
// Crazy runs don't count, as in Community → Insights.
//
// fanSignings(db, season) → { runs: { [slug]: n }, liveRuns (of those, on the
//   real portal), signed: { [slug]: { [poolId]: { n, live } } } }
//   n     runs that signed him    live  of those, runs on the real portal
// rankFans(signed, runs, liveRuns, starsOf) → [{ id, n, pct }] best first, by
//   the share of the school's runs that signed him — the number the page
//   shows. A real-portal run counts double (everyone signed there was there
//   to be signed). Ties: stars.
const MIN_SIGNINGS = 2;

async function fanSignings(db, season) {
  const snap = await db.collection("portalSimResults").where("season", "==", season).select("team", "live", "frequency", "signings").get();
  const runs = {};
  const liveRuns = {};
  const signed = {};
  snap.docs.forEach((d) => {
    const r = d.data();
    if (!r.team || r.frequency === "crazy") return;
    runs[r.team] = (runs[r.team] || 0) + 1;
    if (r.live) liveRuns[r.team] = (liveRuns[r.team] || 0) + 1;
    const team = (signed[r.team] = signed[r.team] || {});
    (r.signings || []).forEach((p) => {
      const e = (team[p.id] = team[p.id] || { n: 0, live: 0 });
      e.n += 1;
      if (r.live) e.live += 1;
    });
  });
  return { runs, liveRuns, signed };
}

function rankFans(signed, runs, liveRuns, starsOf) {
  const total = (runs || 0) + (liveRuns || 0) || 1;
  return Object.entries(signed || {})
    .filter(([, e]) => e.n >= MIN_SIGNINGS)
    .map(([id, e]) => ({ id, n: e.n, pct: Math.round((100 * (e.n + e.live)) / total) }))
    .sort((a, b) => b.pct - a.pct || (starsOf(b.id) || 2) - (starsOf(a.id) || 2) || b.n - a.n || String(a.id).localeCompare(String(b.id)));
}

module.exports = { fanSignings, rankFans };
