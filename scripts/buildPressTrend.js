// scripts/buildPressTrend.js
//
// Every week of the 2027 Weekly Mock, by team, for the writers' kits
// (/press/{team}: "What changed this week" and "Week by week" — user,
// 2026-12-27) → compSnapshots/pressTrend_2027:
//   { year, weeks: [ oldest first
//       { weekId, date, from, to, fan,      fan: published once fan picks
//                                           drove the mock (FAN_LAUNCH_MS)
//         teams: { [abbr]: {
//           p: [{ o, r, id }],   its picks (the last two weeks: all of
//                                them; older weeks: its first)
//           sims, rank,          mocks fans ran as the team in the week
//                                before it was published, its rank of 32
//           fans: [{ id, n }]    who they drafted most (15; older: 1)
//         } } } ],
//     players: { [id]: { name, pos, school, slug, logo } } }
// The kit page read this one doc instead of every week's whole mock.
//
// Run by buildWeeklyFanPulse.js (the 3-hourly workflow) when the current
// week isn't in it yet. Weeks already in it are kept as they are, except the
// last two, which are read again (picks can be edited after publishing).
//   node -r dotenv/config scripts/buildPressTrend.js          write
//   node -r dotenv/config scripts/buildPressTrend.js --dry    report only
//   --all: every week from scratch
const { getFirestore } = require("./firebaseAdmin");

const YEAR = "2027";
const DOC = `pressTrend_${YEAR}`;
const FULL_WEEKS = 2;
const FANS_FULL = 15;
const WINDOW_DAYS = 7;
// Keep in step with buildWeeklyFanPulse.js.
const FAN_LAUNCH_MS = Date.parse("2026-12-21T00:00:00-05:00");
// The first whole day of the fan counters: a window reaching before it has no fan side.
const COUNTERS_FROM = "2026-10-26";

const dayOf = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// One week's fan side: { [team]: { sims, ids: { [playerId]: n } } }.
async function fansOf(db, from, to) {
  const teams = {};
  if (from < COUNTERS_FROM) return teams;
  const [picks, sims] = await Promise.all(["draftSimPicks", "draftSimTeams"].map((c) => db.collection(c).where("day", ">=", from).where("day", "<=", to).get()));
  const at = (t) => teams[t] || (teams[t] = { sims: 0, ids: {} });
  sims.docs.forEach((d) => {
    const x = d.data();
    if (String(x.year) !== YEAR) return;
    Object.entries(x.t || {}).forEach(([t, n]) => { if (/^[A-Z]{2,3}$/.test(t) && n > 0) at(t).sims += n; });
  });
  picks.docs.forEach((d) => {
    const x = d.data();
    if (String(x.year) !== YEAR || !x.team) return;
    Object.entries(x.p || {}).forEach(([key, n]) => {
      const id = key.slice(key.indexOf("_") + 1);
      if (id && n > 0) at(x.team).ids[id] = (at(x.team).ids[id] || 0) + n;
    });
  });
  return teams;
}

async function buildPressTrend(db, { dry = false, all = false } = {}) {
  const ref = db.collection("compSnapshots").doc(DOC);
  const [listSnap, oldSnap] = await Promise.all([
    db.collection("weeklyMocks").where("year", "in", [YEAR, Number(YEAR)]).select("publishedAt").get(),
    ref.get(),
  ]);
  const list = listSnap.docs.filter((d) => d.data().publishedAt?.toMillis).sort((a, b) => a.data().publishedAt.toMillis() - b.data().publishedAt.toMillis());
  const old = !all && oldSnap.exists ? oldSnap.data() : { weeks: [], players: {} };
  const kept = new Map(old.weeks.map((w) => [w.weekId, w]));
  const players = {};
  const weeks = await Promise.all(list.map(async (d, i) => {
    const full = i >= list.length - FULL_WEEKS;
    if (!full && kept.has(d.id)) return kept.get(d.id);
    const ms = d.data().publishedAt.toMillis();
    const date = dayOf(new Date(ms));
    const to = addDays(date, -1);
    const from = addDays(to, -(WINDOW_DAYS - 1));
    const [snap, fans] = await Promise.all([d.ref.get(), fansOf(db, from, to)]);
    const teams = {};
    const at = (t) => teams[t] || (teams[t] = { p: [], sims: 0, rank: null, fans: [] });
    (snap.data().picks || []).filter((p) => p.player?.id).sort((a, b) => a.overall - b.overall).forEach((p) => {
      at(p.owner).p.push({ o: p.overall, r: p.round, id: p.player.id });
      players[p.player.id] = { name: `${p.player.First} ${p.player.Last}`, pos: p.player.Position || "", school: p.player.School || "", slug: p.player.Slug || "", logo: p.player.logo || "" };
    });
    const bySims = Object.entries(fans).filter(([, v]) => v.sims > 0).sort((a, b) => b[1].sims - a[1].sims || a[0].localeCompare(b[0])).map(([t]) => t);
    Object.entries(fans).forEach(([t, v]) => {
      const x = at(t);
      x.sims = v.sims;
      x.rank = bySims.indexOf(t) + 1 || null;
      x.fans = Object.entries(v.ids).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, FANS_FULL).map(([id, n]) => ({ id, n }));
    });
    return { weekId: d.id, date, from, to, fan: ms >= FAN_LAUNCH_MS, teams };
  }));
  // Older weeks are only shown by their first pick and fan favorite.
  weeks.slice(0, -FULL_WEEKS).forEach((w) => Object.values(w.teams).forEach((t) => { t.p = t.p.slice(0, 1); t.fans = t.fans.slice(0, 1); }));

  const used = new Set();
  weeks.forEach((w) => Object.values(w.teams).forEach((t) => { t.p.forEach((p) => used.add(p.id)); t.fans.forEach((f) => used.add(f.id)); }));
  const missing = [...used].filter((id) => !players[id] && !old.players[id]);
  const docs = missing.length ? await db.getAll(...missing.map((id) => db.collection("players").doc(id)), { fieldMask: ["First", "Last", "Position", "School", "Slug"] }) : [];
  docs.forEach((d) => { const x = d.data() || {}; players[d.id] = { name: `${x.First || ""} ${x.Last || ""}`.trim(), pos: x.Position || "", school: x.School || "", slug: x.Slug || "", logo: "" }; });
  // logo: only what a mock pick carried; a fan favorite never mocked has none.
  const out = { year: YEAR, weeks, players: Object.fromEntries([...used].map((id) => [id, players[id] || old.players[id]]).filter(([, v]) => v?.name)) };
  console.log(`pressTrend: ${weeks.length} weeks (${weeks.map((w) => w.date).join(", ")}), ${Object.keys(out.players).length} players, ${Math.round(Buffer.byteLength(JSON.stringify(out)) / 1024)} KB`);
  if (!dry) { await ref.set({ ...out, builtAt: new Date() }); console.log(`  wrote compSnapshots/${DOC}`); }
  return out;
}

// Built only when the class's current week isn't in it yet.
async function pressTrendIfNew(db) {
  const [sum, cur] = await db.getAll(db.collection("config").doc("weeklyMock"), db.collection("compSnapshots").doc(DOC));
  const weekId = sum.data()?.weekId;
  if (!weekId || (cur.exists && (cur.data().weeks || []).some((w) => w.weekId === weekId))) return;
  await buildPressTrend(db);
}

module.exports = { buildPressTrend, pressTrendIfNew };

if (require.main === module) {
  buildPressTrend(getFirestore(), { dry: process.argv.includes("--dry"), all: process.argv.includes("--all") })
    .then(() => process.exit(0), (e) => { console.error(e.stack || e); process.exit(1); });
}
