// scripts/buildWeeklyFanPulse.js
//
// The fan side of a Weekly Mock (user, 2026-12-21: the mock's pick logic
// now leans on what Draft Sim users pick, so the page shows it): for one
// weeklyMocks/{weekId}, the Draft Sim's week before it was published —
// the 7 days ending the day before (Eastern time) — read from the raw,
// admin-only counters (draftSimDaily, draftSimPicks), written to a public
// snapshot the page reads (pages/ViewMock.js fan preview):
//
//   compSnapshots/weeklyFanPulse_{weekId}
//     { weekId, year, from, to,                      the window, YYYY-MM-DD
//       totals: { sims, completed, picks, classPicks },
//         sims / completed / picks: every class (draftSimDaily);
//         classPicks: user picks in this class's sims (draftSimPicks)
//       teams: { [team]: { sims, picks, top: [id, n], rank, list, r1, pos } }
//         each team's week (user, 2026-12-21 — its own page's header):
//         sims users started as that team (draftSimTeams), the picks they
//         made for it, and its fans' most-drafted player; for the writers'
//         kits (/press/{team}, user 2026-12-26): rank (its sims among the
//         32), list [[id, n], …] its fans' five most-drafted players, r1
//         { of, top: [[id, n], …] } its fans' round-1 picks and the three
//         they took most, pos { [position]: n } every pick by position
//       players: { [id]: { n, adp, name, pos, school, slug, t } }
//         every player the page names, and every player users drafted at
//         least PLAYER_MIN times (the writers' prospect pages, /press/
//         player/{slug}): how often users drafted him that week, his
//         average pick (adp), and t [[team, n], …] the three teams whose
//         fans took him most
//       mock: { [overall]: { id, team, round, tn, tOf, tRank, near } }
//         the mock's own pick — tn of his team's fans' picks in that
//         round (tOf) were him, tRank where that ranks among them; near:
//         [[id, n], …] the most-drafted players whose fan ADP is around
//         this pick (NEAR) }
// Nothing here is by pick number (user, 2026-12-21): the draft order
// changes week to week, so fans' picks are read by player (ADP), by team
// and round, and by ADP range — never "who went at No. X last week".
//
// Usage (reads prod; writes one compSnapshots doc):
//   node -r dotenv/config scripts/buildWeeklyFanPulse.js --week=<weekId>        write
//   node -r dotenv/config scripts/buildWeeklyFanPulse.js --week=<weekId> --dry  report only
//   --week omitted: the current week of every class (config/weeklyMock*)
//   --preview=2027: the preview run (compSnapshots/weeklyMockPreview_{year},
//   /mocks-preview) against the 7 days ending yesterday →
//   compSnapshots/weeklyFanPulse_preview_{year}

const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

const NEAR_N = 3;
const PLAYER_MIN = 3;
const NEAR_MIN = 3;
// The ADP window around a pick: ±3 in round 1, ±6 in round 2, ±10 after.
const nearOf = (round) => (round === 1 ? 3 : round === 2 ? 6 : 10);
const WINDOW_DAYS = 7;
// Weeks published before this keep the old page (src/components/
// WeeklyFanPulse.jsx FAN_LAUNCH_MS — keep in step): the default run (no
// --week, the 3-hourly workflow) skips them, and any week whose snapshot
// is already built (its window is fixed). --force rebuilds.
const FAN_LAUNCH_MS = Date.parse("2026-12-21T00:00:00-05:00");
const FORCE = process.argv.includes("--force");
const DRY = process.argv.includes("--dry");
const weekArg = (process.argv.find((a) => a.startsWith("--week=")) || "").slice(7);
const previewArg = (process.argv.find((a) => a.startsWith("--preview=")) || "").slice(10);

const dayOf = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

async function buildOne(db, weekId, preview = "") {
  const week = preview
    ? (await db.collection("compSnapshots").doc(`weeklyMockPreview_${preview}`).get()).data()
    : (await db.collection("weeklyMocks").doc(weekId).get()).data();
  if (!week) throw new Error(preview ? `compSnapshots/weeklyMockPreview_${preview} not found` : `weeklyMocks/${weekId} not found`);
  const year = String(week.year);
  const published = preview ? new Date() : week.publishedAt?.toDate?.() || new Date();
  const to = addDays(dayOf(published), -1);
  const from = addDays(to, -(WINDOW_DAYS - 1));

  const [dailySnap, picksSnap, mockSnap, teamsSnap] = await Promise.all([
    db.collection("draftSimDaily").where("__name__", ">=", from).where("__name__", "<=", to).get(),
    db.collection("draftSimPicks").where("day", ">=", from).where("day", "<=", to).get(),
    preview ? Promise.resolve({ data: () => week.mock }) : db.collection("mockDrafts").doc(week.mockId).get(),
    db.collection("draftSimTeams").where("day", ">=", from).where("day", "<=", to).get(),
  ]);
  const teams = {};
  const teamOf = (t) => teams[t] || (teams[t] = { sims: 0, picks: 0, ids: {} });
  teamsSnap.docs.forEach((d) => {
    const x = d.data();
    if (String(x.year) !== year) return;
    Object.entries(x.t || {}).forEach(([t, n]) => { if (/^[A-Z]{2,3}$/.test(t) && t !== "WATCH") teamOf(t).sims += n || 0; });
  });
  const totals = { sims: 0, completed: 0, picks: 0, classPicks: 0 };
  dailySnap.docs.forEach((d) => { const x = d.data(); totals.sims += x.sims || 0; totals.completed += x.completed || 0; totals.picks += x.picks || 0; });

  // The mock's rounds by pick number — a fan pick's round (the order
  // moves a few spots a week, the round boundaries hardly at all).
  const mockPicks = Object.values(mockSnap.data()?.picks || {});
  const roundAt = Object.fromEntries(mockPicks.map((p) => [p.pickNumber, p.round]));
  const lastPick = Math.max(0, ...mockPicks.map((p) => p.pickNumber));
  const roundOf = (o) => roundAt[o] || (o > lastPick ? null : Math.ceil(o / 32));
  // Every pick of each player (his count and average), and each team's
  // fans' picks by round: { [team]: { [round]: { of, ids: { id: n } } } }.
  const byPlayer = {};
  const byTeam = {};
  picksSnap.docs.forEach((d) => {
    const x = d.data();
    if (String(x.year) !== year) return;
    Object.entries(x.p || {}).forEach(([key, n]) => {
      const cut = key.indexOf("_");
      const overall = Number(key.slice(0, cut));
      const id = key.slice(cut + 1);
      if (!id || !(overall >= 1) || !(n > 0)) return;
      totals.classPicks += n;
      if (x.team) { const tm = teamOf(x.team); tm.picks += n; tm.ids[id] = (tm.ids[id] || 0) + n; }
      const p = byPlayer[id] || (byPlayer[id] = { n: 0, sum: 0, t: {} });
      p.n += n;
      p.sum += overall * n;
      if (x.team) p.t[x.team] = (p.t[x.team] || 0) + n;
      const r = roundOf(overall);
      if (!r || !x.team) return;
      const t = ((byTeam[x.team] || (byTeam[x.team] = {}))[r] || (byTeam[x.team][r] = { of: 0, ids: {} }));
      t.of += n;
      t.ids[id] = (t.ids[id] || 0) + n;
    });
  });
  const adpOf = (id) => (byPlayer[id]?.n ? byPlayer[id].sum / byPlayer[id].n : null);

  const ids = new Set();
  const mock = {};
  mockPicks.forEach((p) => {
    const id = p.selection?.id;
    if (!id) return;
    ids.add(id);
    const team = p.currentTeam;
    const t = byTeam[team]?.[p.round] || { of: 0, ids: {} };
    const tn = t.ids[id] || 0;
    const tRank = tn ? 1 + Object.values(t.ids).filter((c) => c > tn).length : 0;
    const w = nearOf(p.round);
    const near = Object.entries(byPlayer)
      .filter(([pid, b]) => pid !== id && b.n >= NEAR_MIN && Math.abs(adpOf(pid) - p.pickNumber) <= w)
      .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
      .slice(0, NEAR_N)
      .map(([pid, b]) => [pid, b.n]);
    near.forEach(([pid]) => ids.add(pid));
    mock[p.pickNumber] = { id, team, round: p.round, tn, tOf: t.of, tRank, near };
  });

  // Every drafted player's position (the kits' position mix).
  const allIds = Object.keys(byPlayer);
  const posOf = {};
  const info = {};
  for (let i = 0; i < allIds.length; i += 300) {
    const chunk = await db.getAll(...allIds.slice(i, i + 300).map((id) => db.collection("players").doc(id)), { fieldMask: ["Position", "First", "Last", "School", "Slug"] });
    chunk.forEach((d) => { if (d.exists) { posOf[d.id] = d.data().Position || "Other"; info[d.id] = d.data(); } });
  }
  const bySims = Object.entries(teams).filter(([, v]) => v.sims > 0).sort((a, b) => b[1].sims - a[1].sims || a[0].localeCompare(b[0])).map(([t]) => t);
  const most = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
  const teamStats = Object.fromEntries(Object.entries(teams).map(([t, v]) => {
    const top = most(v.ids, 1)[0] || null;
    if (top) ids.add(top[0]);
    const list = most(v.ids, 5);
    const r1src = byTeam[t]?.[1] || { of: 0, ids: {} };
    const r1 = { of: r1src.of, top: most(r1src.ids, 3) };
    [...list, ...r1.top].forEach(([id]) => ids.add(id));
    const pos = {};
    Object.entries(v.ids).forEach(([id, n]) => { const k = posOf[id] || "Other"; pos[k] = (pos[k] || 0) + n; });
    return [t, { sims: v.sims, picks: v.picks, top, rank: bySims.indexOf(t) + 1 || null, list, r1, pos }];
  }));
  Object.entries(byPlayer).forEach(([id, b]) => { if (b.n >= PLAYER_MIN) ids.add(id); });
  const missing = [...ids].filter((id) => !info[id]);
  const docs = missing.length ? await db.getAll(...missing.map((id) => db.collection("players").doc(id))) : [];
  docs.forEach((d) => { info[d.id] = d.exists ? d.data() : {}; });
  const players = {};
  [...ids].forEach((id) => {
    const x = info[id] || {};
    const b = byPlayer[id] || { n: 0, sum: 0, t: {} };
    players[id] = {
      n: b.n, adp: b.n ? Math.round((b.sum / b.n) * 10) / 10 : null,
      name: `${x.First || ""} ${x.Last || ""}`.trim() || id, pos: x.Position || "", school: x.School || "", slug: x.Slug || "",
      t: most(b.t, 3),
    };
  });

  const out = { weekId, year, mockId: week.mockId || "", from, to, totals, teams: teamStats, players, mock };
  const kb = Math.round(Buffer.byteLength(JSON.stringify(out)) / 1024);
  console.log(`${weekId} (${year}, published ${dayOf(published)}): ${from} → ${to}; ${totals.sims} sims, ${totals.completed} completed, ${totals.picks} picks (${totals.classPicks} in ${year}); ${Object.keys(players).length} players, ${kb} KB`);
  const m = Object.values(mock);
  console.log(`  of ${m.length} mock picks: drafted by users ${m.filter((x) => players[x.id]?.n).length}; by his team's fans that round ${m.filter((x) => x.tn).length} (their top pick ${m.filter((x) => x.tRank === 1).length}); with nearby picks ${m.filter((x) => x.near.length).length}`);
  // --dry --team=NYJ: print one team's week.
  const teamArg = (process.argv.find((x) => x.startsWith("--team=")) || "").slice(7);
  if (teamArg) console.log(JSON.stringify(teamStats[teamArg]), (teamStats[teamArg]?.list || []).map(([id]) => players[id]?.name).join(", "));
  if (!DRY) {
    await db.collection("compSnapshots").doc(`weeklyFanPulse_${weekId}`).set({ ...out, builtAt: FieldValue.serverTimestamp() });
    console.log(`  wrote compSnapshots/weeklyFanPulse_${weekId}`);
  }
}

(async () => {
  const db = getFirestore();
  if (previewArg) { await buildOne(db, `preview_${previewArg}`, previewArg); process.exit(0); }
  let weeks = weekArg ? [weekArg] : [];
  if (!weeks.length) {
    const sums = await db.getAll(...["weeklyMock", "weeklyMock2028", "weeklyMock2029"].map((id) => db.collection("config").doc(id)));
    weeks = sums.map((s) => s.data()?.weekId).filter(Boolean);
  }
  for (const w of weeks) {
    if (!weekArg && !FORCE) {
      const [wk, done] = await Promise.all([db.collection("weeklyMocks").doc(w).get(), db.collection("compSnapshots").doc(`weeklyFanPulse_${w}`).get()]);
      const ms = wk.data()?.publishedAt?.toMillis?.() || 0;
      if (ms < FAN_LAUNCH_MS) { console.log(`${w}: published before the fan launch — skipped`); continue; }
      if (done.exists) { console.log(`${w}: snapshot already built — skipped`); continue; }
    }
    await buildOne(db, w);
  }
  // The writers' kits' week-by-week history, once the new week is up.
  // …and what there is to say about each player they name.
  if (!weekArg && !DRY) {
    await require("./buildPressTrend").pressTrendIfNew(db);
    await (await import("./buildPressQuotes.mjs")).pressQuotesIfNew(db);
  }
  process.exit(0);
})().catch((e) => { console.error(e.stack || e.message || e); process.exit(1); });
