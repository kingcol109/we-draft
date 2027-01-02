// server/portal/fans.js
//
// A team page's fan data (the Targets tab, pages/TransferPortal.jsx →
// components/portal/TeamTargets.jsx), written on compSnapshots/_portal_{slug}
// as `fans`. Money isn't on it: the sim's prices aren't real ones (user,
// 2027-01-02).
//
//   runs     finished runs as this school
//   list     who its users sign most, in the portal and uncommitted now:
//            player row + sims (runs that signed him), pct (of its runs),
//            mv (places up or down since yesterday), nw (new since then)
//   more     each position's top three who aren't on the list
//   fits     the sim's own matches, a few a position: they fill a thin list
//   results  targets who've committed: { id, n, pos, sub, from, s, slug, to,
//            ms, sims, rank, got } — rank: his place on the list, got: he
//            picked this school
//   mock     { [player id]: [school, %, [[school, %]] up to 3, toss-up] } —
//            the mock portal's word on this team's targets and departures
//   away     its own players in the portal: [{ id, n, pos, sub, s, slug }],
//            best first (where they go is in mock)
//
// Yesterday's order comes from offseason/portalFanHistory { days: { [day]:
// "{slug:[ids]}" } } (admin only), a week of it.
const { rankFans } = require("./fanTargets");

const LIST = 20;
const RESULTS = 12;
const RESULT_RANK = 12; // a target worth a result: this high on the list
const KEEP_DAYS = 8;
const HISTORY = ["offseason", "portalFanHistory"];
const dayOf = (ms = Date.now()) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

// → (slug, { scored, toRow, row, adminIds, fitIds }) => fans
function fansBuilder({ state, fanRuns, mock, before }) {
  const { byId, outlook, bySlug, slugOfSchool } = state;
  const mockOf = new Map((mock?.players || []).map((p) => [String(p.id), [p.to || "", p.pct || 0, p.odds || [], p.toss ? 1 : 0]]));
  const pick = (ids) => Object.fromEntries([...new Set(ids)].filter((id) => mockOf.has(id)).map((id) => [id, mockOf.get(id)]));
  const wanted = {}; // player → runs that signed him, every school
  Object.values(fanRuns.signed).forEach((t) => Object.entries(t).forEach(([id, e]) => { wanted[id] = (wanted[id] || 0) + e.n; }));
  const away = {};
  byId.forEach((p, id) => { if (outlook(id)?.st === "u") (away[p.team] = away[p.team] || []).push(p); });

  return (slug, { scored, toRow, fits, adminIds = [] }) => {
    const runs = fanRuns.runs[slug] || 0;
    const wantOf = new Map(scored.map((t) => [t.id, t]));
    // Everyone they've signed who was ever really in the portal, committed
    // players in their place, so a result can say how high he was.
    const ranked = rankFans(fanRuns.signed[slug], runs, fanRuns.liveRuns[slug], (id) => byId.get(id)?.stars)
      .filter(({ id }) => byId.has(id) && byId.get(id).team !== slug && ["u", "c"].includes(outlook(id)?.st));
    const all = ranked.filter(({ id }) => outlook(id).st === "u");
    const open = all.slice(0, LIST);
    // Each position's favorites who didn't make the list, for the needs.
    const at = {};
    const more = all.filter(({ id }, i) => { const pos = byId.get(id).pos; at[pos] = (at[pos] || 0) + 1; return i >= LIST && at[pos] <= 3; })
      .map(({ id, n, pct }) => { const { score, ...row } = toRow(wantOf.get(id) || { id, score: 0 }); return { ...row, sims: n, pct }; });
    const was = before?.[slug];
    const list = open.map(({ id, n, pct }, i) => {
      const { score, ...row } = toRow(wantOf.get(id) || { id, score: 0 });
      const at = was ? was.indexOf(id) : -1;
      return { ...row, sims: n, pct, ...(was ? (at < 0 ? { nw: 1 } : at !== i ? { mv: at - i } : {}) : {}) };
    });
    const place = new Map(ranked.map(({ id, n }, i) => [id, { rank: i + 1, sims: n }]));
    const results = [...new Set([...ranked.slice(0, RESULT_RANK).map((r) => r.id), ...adminIds])]
      .filter((id) => byId.has(id) && outlook(id)?.st === "c" && byId.get(id).team !== slug)
      .map((id) => {
        const { score, ...row } = toRow({ id, score: 0 });
        const o = outlook(id);
        return { ...row, to: o.to || "", ms: o.ms || 0, got: slugOfSchool(o.to) === slug ? 1 : 0, ...(place.get(id) || {}), ...(adminIds.includes(id) ? { ours: 1 } : {}) };
      })
      .sort((a, b) => b.ms - a.ms || (a.rank || 99) - (b.rank || 99)).slice(0, RESULTS);
    const mine = (away[slug] || []).sort((a, b) => (b.stars || 0) - (a.stars || 0) || (wanted[b.id] || 0) - (wanted[a.id] || 0)).slice(0, 25)
      .map((p) => { const { score, from, live, ...row } = toRow({ id: p.id, score: 0 }); return row; });
    return JSON.parse(JSON.stringify({
      runs, list, more, fits, results, away: mine, updated: Date.now(),
      mock: pick([...list.map((t) => t.id), ...fits.map((t) => t.id), ...more.map((t) => t.id), ...adminIds, ...mine.map((t) => t.id)]),
      mockAt: mock?.at || null, school: bySlug[slug].school,
    }));
  };
}

// The order each school's list had before today (the newest earlier day).
async function readBefore(db) {
  const days = (await db.collection(HISTORY[0]).doc(HISTORY[1]).get()).data()?.days || {};
  const last = Object.keys(days).filter((d) => d < dayOf()).sort().pop();
  return { days, before: last ? JSON.parse(days[last]) : null };
}
// Today's, once a day's last build: it's overwritten until midnight.
async function saveToday(db, days, orders) {
  const next = { ...days, [dayOf()]: JSON.stringify(orders) };
  Object.keys(next).sort().slice(0, -KEEP_DAYS).forEach((d) => delete next[d]);
  await db.collection(HISTORY[0]).doc(HISTORY[1]).set({ days: next });
}

module.exports = { fansBuilder, readBefore, saveToday };
