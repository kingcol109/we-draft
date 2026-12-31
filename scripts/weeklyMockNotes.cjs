// Weekly mock pick notes, written by Claude (workflow since 2026-12-22):
// the user generates + publishes the weekly mock, then asks Claude to write
// the notes. This script gathers the facts, checks the written notes, and
// puts them on the mock. Picks the user wrote (by default 1-6) are never
// touched.
//
//   node -r dotenv/config scripts/weeklyMockNotes.cjs facts --year=2027 [--week=<id>] [--from=7] [--out=<dir>]
//       Facts for every pick from --from on → <out>/<weekId>.facts.jsonl
//       (default week = newest published of the class; out = scripts/.tmp/weeklyNotes).
//       Includes last week's mock of the class, PFF for OL (150+ snaps),
//       Draft Sim fan pulls, and — for a class after another one — what the
//       team did in the newest mock of the class before it, plus that mock's
//       trades that moved this class's picks.
//   node -r dotenv/config scripts/weeklyMockNotes.cjs check --week=<id> --notes=<file.json> [--out=<dir>]
//       Runs every note through cleanNote (the AI write-up filters) and
//       lists anything it would cut. Writes nothing.
//   node -r dotenv/config scripts/weeklyMockNotes.cjs apply --week=<id> --notes=<file.json> [--from=7] [--out=<dir>]
//       Backs up the mock to <out>/<mockId>.before-notes.json, then sets
//       `note` on each pick whose slot is in the notes file (only picks
//       >= --from), and copies every note to the weekly doc the team pages
//       (/mocks/{team}) read — what "Update team pages" does.
//
//   node -r dotenv/config scripts/weeklyMockNotes.cjs dump --week=<id> [--out=<dir>]
//       The mock's current notes (after the user's Mock Studio edits) →
//       <out>/<weekId>.current.notes.json, to patch and apply again.
//
//   node -r dotenv/config scripts/weeklyMockNotes.cjs intros --week=<id> --file=<intros.json>
//       The week's intros (see intros() below).
//
//   node -r dotenv/config scripts/weeklyMockNotes.cjs recapFacts --year=2027 [--week=<id>]
//       Per team: its picks + its Draft Sim page's "This Week" → <weekId>.recap.jsonl.
//   node -r dotenv/config scripts/weeklyMockNotes.cjs recache
//       After notes + intros: re-render the mock pages for crawlers now.
//
// Notes file: { "<slot>": "note text", ... } — slot like "1-ARI-1".
const fs = require("fs");
const path = require("path");
const db = require("./firebaseAdmin").getFirestore();
const { Timestamp } = require("firebase-admin/firestore");
const { pickLines, cleanNote } = require("../server/ai/weeklyWriteups");
const { withContext, TEAM_NAMES } = require("../server/ai/weeklyContext");

const [cmd, ...rest] = process.argv.slice(2);
const arg = Object.fromEntries(rest.filter((a) => a.startsWith("--")).map((a) => { const [k, ...v] = a.slice(2).split("="); return [k, v.join("=") || true]; }));
const OUT = path.resolve(arg.out || path.join(__dirname, ".tmp", "weeklyNotes"));
const FROM = Number(arg.from || 7);
const OL = /^(T|G|C|OT|OG|IOL|OL|LT|RT|LG|RG)$/;
const name = (t) => TEAM_NAMES?.[t] || t;
// Fewer fan picks than this and a share means nothing (one pick is 5%+).
const THIN = 20;
// Draft Sim write-ups talk in percentages, never counts (user, 2026-12-31).
// A number in a recap's sim part that isn't a percentage, pick number, round,
// day, year or team name → the sentences it's in.
const simCounts = (text) => (String(text).split(/^---$/m)[1] || "").split(/(?<=[.!?])\s+(?=[A-Z])/).filter((s) => {
  const t = s.replace(/\b49ers\b|\b20\d\d\b|\bNo\. \d+|\b(Round|Day)s? \d( and \d)?|\d+(\.\d+)?( to \d+(\.\d+)?)?(%| percent)/gi, "");
  return /\b(\d+|once|twice|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i.test(t);
}).map((s) => s.trim());

async function weeksOf(year) {
  const s = await db.collection("weeklyMocks").where("year", "==", String(year)).get();
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((w) => w.publishedAt)
    .sort((a, b) => b.publishedAt.toMillis() - a.publishedAt.toMillis());
}
const mockOf = async (w) => (w?.mockId ? (await db.collection("mockDrafts").doc(String(w.mockId)).get()).data() : null);

// What the team did in the newest mock of the class before this one, and
// that mock's trades involving this class's picks.
function priorClassFacts(p, prior) {
  if (!prior) return null;
  const { lines, trades, label } = prior;
  const mine = lines.filter((q) => q.team === p.team).slice(0, 4).map((q) => `No. ${q.pick} ${q.player} (${q.pos})`);
  const samePos = lines.filter((q) => q.team === p.team && q.pos === p.pos && q.round <= 3).map((q) => `No. ${q.pick} ${q.player}`);
  const moved = [];
  for (const t of trades) {
    const at = lines.find((q) => q.pick === t.at);
    const deal = `${name(t.up)} moved up with ${name(t.down)} to No. ${t.at}${at ? ` for ${at.player}` : ""}`;
    for (const [side, got] of [["down", t.downGot], ["up", t.upGot]]) {
      for (const g of got || []) {
        if (String(g.year) !== String(p.year)) continue;
        const receiver = side === "down" ? t.down : t.up;
        const thisPick = g.round === p.round && g.original === (p.via || p.originalTeam || p.team);
        // The 2028 generator carries these trades into ownership (carryTrades),
        // so "THIS pick" means the team holds it because of that deal.
        if (thisPick || (g.round === p.round && (receiver === p.team || g.original === p.team)))
          moved.push(`${deal}; ${name(receiver)} got ${name(g.original)}'s ${p.year} round-${g.round} pick${thisPick ? " (THIS pick)" : ""}`);
      }
    }
  }
  const out = { mock: label, teamPicks: mine };
  if (samePos.length) out.teamTookSamePositionEarly = samePos;
  if (moved.length) out.tradesThatMovedThisClassPicks = [...new Set(moved)];
  return out;
}

async function facts() {
  const year = String(arg.year || "");
  const weeks = await weeksOf(year);
  const week = arg.week ? { id: arg.week, ...(await db.collection("weeklyMocks").doc(arg.week).get()).data() } : weeks[0];
  if (!week?.mockId) throw new Error("no published week found");
  const y = String(week.year);
  // A draft week (--week=<id>, not published yet) counts as published now.
  const at = week.publishedAt?.toMillis?.() || Date.now();
  const prevWeek = (y === year ? weeks : await weeksOf(y)).find((w) => w.id !== week.id && w.publishedAt.toMillis() < at);
  const mock = await mockOf(week), lastMock = await mockOf(prevWeek);
  const lines = pickLines(mock), lastL = lastMock ? pickLines(lastMock) : [];
  const all = await withContext(db, y, lines, mock.trades || week.trades || [], lastL);

  // Newest mock of the class before (2028 → 2027), published on or before this week.
  const pw = (await weeksOf(Number(y) - 1)).find((w) => w.publishedAt.toMillis() <= at + 864e5);
  const pm = await mockOf(pw);
  const prior = pm ? { lines: pickLines(pm), trades: pm.trades || pw.trades || [], year: Number(y) - 1, label: pw.name } : null;

  const ids = lines.map((l) => l.id).filter(Boolean), cfbdTo = {};
  for (let i = 0; i < ids.length; i += 30) {
    const s = await db.collection("cfbdPlayers").where("wedraftPlayerId", "in", ids.slice(i, i + 30)).get();
    s.docs.forEach((d) => { if (["verified", "suggested"].includes(d.data().mappingStatus)) cfbdTo[d.id] = d.data().wedraftPlayerId; });
  }
  const pff = {};
  (await db.collection("pffGrades").get()).docs.forEach((d) => Object.entries(d.data().players || {}).forEach(([id, r]) => {
    const who = cfbdTo[id];
    if (!who || !OL.test(r.pos || "") || (pff[who] && (pff[who].sn || 0) >= (r.sn || 0))) return;
    pff[who] = { season: d.data().season, ...r };
  }));
  const fp = (await db.collection("compSnapshots").doc(`weeklyFanPulse_${week.id}`).get()).data();
  if (!fp) console.warn(`! no weeklyFanPulse_${week.id} — run scripts/buildWeeklyFanPulse.js --week=${week.id}`);
  // Transfer portal (players.InPortal, utils/portalMoves.js): mention it near
  // the end of the note (user, 2026-12-22 — "Atkinson is in the transfer portal").
  const portal = {};
  for (let i = 0; i < ids.length; i += 30) {
    const s = await db.collection("players").where("__name__", "in", ids.slice(i, i + 30)).get();
    s.docs.forEach((d) => { const x = d.data(); if (x.InPortal) portal[d.id] = { inPortal: true, leaving: x.PortalOriginalSchool || x.School || "", entered: x.PortalEnteredAt?.toDate?.().toISOString().slice(0, 10) || null }; });
  }
  const raw = Object.fromEntries(Object.values(mock.picks || {}).map((p) => [p.pickNumber, p]));

  const out = all.filter((p) => p.pick >= FROM).map((p) => {
    const l = lines.find((x) => x.slot === p.slot);
    const c = { ...p.context }; delete c.angle; delete c.oneWeaknessToMention;
    const him = lastL.find((q) => q.id === l.id);
    c.lastWeek = lastL.length ? (him ? `No. ${him.pick} to ${him.team}` : "not in last week's mock") : null;
    const pf = pff[l.id];
    if (pf && pf.sn >= 150) c.pffOL = { season: pf.season, pos: pf.pos, grade: pf.g, snaps: pf.sn, rank: pf.rk ? `${pf.rk} of ${pf.of}` : null, sacksAllowed: pf.st?.sacks_allowed, pressuresAllowed: pf.st?.pressures_allowed };
    const f = fp?.mock?.[p.pick], pl = f && fp.players[f.id];
    if (pl) c.fans = { timesDraftedNeverQuote: pl.n, fanADP: pl.adp, teamFansTookHimThisRound: f.tOf ? `${Math.round((f.tn / f.tOf) * 100)}% of their picks this round${f.tOf < THIN ? " (THIN sample — leave it out)" : ""}` : null, teamFansTopPick: f.tRank === 1 };
    const pc = priorClassFacts({ ...l, year: y, originalTeam: raw[p.pick]?.originalTeam }, prior);
    if (pc) c.priorClassMock = pc;
    if (portal[l.id]) c.transferPortal = portal[l.id];
    // "earlier than fans usually take him" lines are out (user, 2026-12-22);
    // only a real value (lasted past where fans take him) is worth a line.
    if (c.valueRead && !/^value/.test(c.valueRead)) delete c.valueRead;
    const { id, slug, ...keep } = p;
    return { ...keep, context: c };
  });
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${week.id}.facts.jsonl`);
  fs.writeFileSync(file, out.map((o) => JSON.stringify(o)).join("\n"));
  console.log(`${week.name} (${week.id}), last week ${prevWeek?.id || "none"}, prior class ${pw?.id || "none"}`);
  console.log(`${out.length} picks (from No. ${FROM}); OL with PFF: ${out.filter((o) => o.context.pffOL).length}; fan pulls: ${out.filter((o) => o.context.fans).length}; in the portal: ${out.filter((o) => o.context.transferPortal).map((o) => `No. ${o.pick}`).join(", ") || "none"}`);
  console.log("→", file);
}

function loadNotes() {
  if (!arg.notes) throw new Error("--notes=<file.json> required");
  return JSON.parse(fs.readFileSync(path.resolve(arg.notes), "utf8"));
}

async function check() {
  const notes = loadNotes();
  const factsFile = path.join(OUT, `${arg.week}.facts.jsonl`);
  const facts = fs.readFileSync(factsFile, "utf8").split("\n").filter(Boolean).map(JSON.parse);
  const missing = facts.filter((f) => !notes[f.slot]).map((f) => f.slot);
  const extra = Object.keys(notes).filter((k) => !facts.some((f) => f.slot === k));
  let flagged = 0;
  for (const f of facts) {
    const n = notes[f.slot]; if (!n) continue;
    const c = cleanNote(n, { allowValue: true, weaknesses: f.context.communityWeaknesses || [], positionOrder: f.context.draftSoFar?.positionOrder });
    if (c !== n) { flagged++; console.log(`\nCUT ${f.slot}\n  was: ${n}\n  now: ${c}`); }
    if (/earlier than (fans|the community|expected|usual)|tend to go early/i.test(n)) { flagged++; console.log(`\nEARLIER-THAN LINE ${f.slot}: ${n}`); }
    if (f.context.transferPortal && !/portal/i.test(n)) { flagged++; console.log(`\nPORTAL NOT MENTIONED ${f.slot}: ${n}`); }
  }
  const pffCount = Object.values(notes).filter((n) => /PFF/.test(n)).length;
  const words = Object.values(notes).map((n) => n.split(/\s+/).length);
  console.log(`\nnotes ${Object.keys(notes).length} / picks ${facts.length}; missing ${missing.join(",") || "none"}; extra ${extra.join(",") || "none"}`);
  console.log(`flagged ${flagged}; notes citing PFF ${pffCount}; avg words ${Math.round(words.reduce((a, b) => a + b, 0) / (words.length || 1))}`);
}

async function dump() {
  const w = (await db.collection("weeklyMocks").doc(String(arg.week)).get()).data();
  const m = (await db.collection("mockDrafts").doc(String(w.mockId)).get()).data();
  const notes = {};
  Object.values(m.picks || {}).sort((a, b) => a.pickNumber - b.pickNumber).forEach((p) => { if (p.note) notes[p.slot || String(p.pickNumber)] = p.note; });
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${arg.week}.current.notes.json`);
  fs.writeFileSync(file, JSON.stringify(notes, null, 1));
  console.log(`${Object.keys(notes).length} notes → ${file}`);
}

// Intros file: { "main": "…", "teams": { "NYJ": "…", … } } — the full
// mock's header dek (mockDrafts.weeklyIntro) and each team page's
// (weeklyMocks.teamIntros). Same editor in Admin → Weekly Mock → Intros.
async function intros() {
  if (!arg.file) throw new Error("--file=<intros.json> required");
  const f = JSON.parse(fs.readFileSync(path.resolve(arg.file), "utf8"));
  const counts = Object.entries(f.recaps || {}).flatMap(([t, x]) => simCounts(x).map((s) => `${t}: ${s}`));
  if (counts.length && !arg["counts-ok"]) throw new Error(`Not saved. Draft Sim counts instead of percentages (--counts-ok if none of these is a count of picks):\n${counts.join("\n")}`);
  const w = (await db.collection("weeklyMocks").doc(String(arg.week)).get()).data();
  if (f.main != null) await db.collection("mockDrafts").doc(String(w.mockId)).update({ weeklyIntro: String(f.main).trim(), updatedAt: Timestamp.now() });
  if (f.teams) await db.collection("weeklyMocks").doc(String(arg.week)).update({ teamIntros: f.teams });
  // recaps: { TEAM: "paragraph\n\nparagraph…" } — the class recap's text (weeklyMocks.teamRecaps).
  if (f.recaps) await db.collection("weeklyMocks").doc(String(arg.week)).update({ teamRecaps: f.recaps });
  // recapCards: the graphic's tiles, straight from recapFacts (<weekId>.recapCards.json).
  if (f.recapCards) await db.collection("weeklyMocks").doc(String(arg.week)).update({ teamRecapCards: f.recapCards });
  console.log(`${w.name}: main intro ${f.main ? "set" : "unchanged"}; team intros ${Object.keys(f.teams || {}).length}; recaps ${Object.keys(f.recaps || {}).length}`);
}

// Re-render the Weekly Mock pages for crawlers and link previews now
// (api/recache-mocks.js, ?force=1): its Tuesday 8am ET cron can run before
// the notes and intros are on (user, 2026-12-22). Last step of the week.
async function recache() {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error("CRON_SECRET missing from .env");
  const r = await fetch("https://we-draft.com/api/recache-mocks?force=1", { headers: { Authorization: `Bearer ${secret}` } });
  console.log(`recache-mocks: HTTP ${r.status}`, (await r.text()).slice(0, 400));
}

// The class recap at the end of each team page (user, 2026-12-22): the
// mock's results (names allowed — it's after the picks), then what stands out
// on the team's Draft Sim page (/draftsim/{team} or /draftsim/2028/{team}:
// compSnapshots/simTeam_{year}_{TEAM} "This Week", rolling, rebuilt every 3
// hours), ending with copy that sends readers there. Facts per team →
// <out>/<weekId>.recap.jsonl; the text goes in an intros file's "recaps".
async function recapFacts() {
  const year = String(arg.year || "");
  const week = arg.week ? { id: arg.week, ...(await db.collection("weeklyMocks").doc(arg.week).get()).data() } : (await weeksOf(year))[0];
  const y = String(week.year);
  const mock = await mockOf(week);
  const lines = pickLines(mock);
  const roundAt = Object.fromEntries(lines.map((l) => [l.pick, l.round]));
  const lastPick = Math.max(...lines.map((l) => l.pick));
  const rounds = Math.max(...lines.map((l) => l.round));
  const roundOf = (o) => roundAt[o] || (o > lastPick ? null : Math.ceil(o / 32));
  // "Day 3" is Round 4 on; a 3-round class's late round is its third.
  const dayOf = (r) => (r === 1 ? 1 : rounds <= 3 ? (r === 2 ? 2 : 3) : r <= 3 ? 2 : 3);
  // Last week = the fan stats' window (weeklyFanPulse from–to), so the recap
  // reads like a snapshot of last week's sims; the week before, for risers.
  const pulse = (await db.collection("compSnapshots").doc(`weeklyFanPulse_${week.id}`).get()).data();
  if (!pulse) throw new Error(`weeklyFanPulse_${week.id} missing — run scripts/buildWeeklyFanPulse.js --week=${week.id}`);
  const shift = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const prevFrom = shift(pulse.from, -7);
  const snap = await db.collection("draftSimPicks").where("day", ">=", prevFrom).where("day", "<=", pulse.to).get();
  const T = {};
  const of = (t) => T[t] || (T[t] = { cur: { total: 0, ids: {}, day: { 1: { of: 0, ids: {} }, 2: { of: 0, ids: {} }, 3: { of: 0, ids: {} } } }, prev: { total: 0, ids: {} } });
  snap.docs.forEach((d) => {
    const x = d.data();
    if (String(x.year) !== y || !x.team) return;
    const side = x.day >= pulse.from ? "cur" : "prev";
    const t = of(x.team)[side];
    Object.entries(x.p || {}).forEach(([key, n]) => {
      const cut = key.indexOf("_"); const overall = Number(key.slice(0, cut)); const id = key.slice(cut + 1);
      if (!id || !(overall >= 1) || !(n > 0)) return;
      t.total += n;
      const e = t.ids[id] || (t.ids[id] = { n: 0, sum: 0 });
      e.n += n; e.sum += overall * n;
      if (side === "cur") { const r = roundOf(overall); if (r) { const dd = t.day[dayOf(r)]; dd.of += n; dd.ids[id] = (dd.ids[id] || 0) + n; } }
    });
  });
  // Names and headshots for everyone we'll mention.
  const want = new Set();
  const top = (ids, k) => Object.entries(ids).map(([id, v]) => [id, typeof v === "number" ? v : v.n]).sort((p, q) => q[1] - p[1]).slice(0, k);
  Object.values(T).forEach(({ cur, prev }) => {
    top(cur.ids, 6).forEach(([id]) => want.add(id));
    [1, 2, 3].forEach((dd) => top(cur.day[dd].ids, 3).forEach(([id]) => want.add(id)));
    top(prev.ids, 6).forEach(([id]) => want.add(id));
  });
  const ids = [...want];
  const P = {}, H = {};
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    (await db.getAll(...part.map((id) => db.collection("players").doc(id)))).forEach((d) => { if (d.exists) P[d.id] = d.data(); });
    (await db.getAll(...part.map((id) => db.collection("playerPhotos").doc(id)))).forEach((d) => { if (d.exists) H[d.id] = d.data()?.headshot?.url || ""; });
  }
  const nm = (id) => (P[id] ? `${P[id].First} ${P[id].Last}` : id);
  const who = (id) => (P[id] ? `${nm(id)} (${P[id].Position}, ${P[id].School})` : id);
  const card = (id, extra) => ({ id, name: nm(id), pos: P[id]?.Position || "", school: P[id]?.School || "", slug: P[id]?.Slug || "", h: H[id] || "", ...extra });
  const out = [], cards = {};
  for (const team of Object.keys(TEAM_NAMES).sort()) {
    const t = T[team] || { cur: { total: 0, ids: {}, day: { 1: { of: 0, ids: {} }, 2: { of: 0, ids: {} }, 3: { of: 0, ids: {} } } }, prev: { total: 0, ids: {} } };
    const { cur, prev } = t;
    const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
    const most = top(cur.ids, 6).map(([id, n]) => ({ id, n, share: pct(n, cur.total), avg: Math.round(cur.ids[id].sum / n) }));
    const risers = Object.entries(cur.ids).filter(([, v]) => v.n >= 5)
      .map(([id, v]) => ({ id, n: v.n, now: pct(v.n, cur.total), before: pct(prev.ids[id]?.n || 0, prev.total) }))
      .map((r) => ({ ...r, delta: r.now - r.before })).filter((r) => r.delta >= 1).sort((p, q) => q.delta - p.delta).slice(0, 3);
    const days = Object.fromEntries([1, 2, 3].map((dd) => [dd, top(cur.day[dd].ids, 3).map(([id, n]) => ({ id, n, of: cur.day[dd].of }))]));
    const dayShare = (x, dd) => `${who(x.id)}: ${pct(x.n, x.of)}% of their Day ${dd} picks${x.of < THIN || x.n < 5 ? " (THIN — don't call him a favorite)" : ""}`;
    // The late-round tile: the top Day 3 name not already on another tile.
    const riserPick = risers.find((x) => x.id !== most[0]?.id);
    const late = days[3].find((x) => x.id !== most[0]?.id && x.id !== riserPick?.id);
    out.push({
      team, teamName: TEAM_NAMES[team],
      simPage: y === "2027" ? `/draftsim/${team.toLowerCase()}` : `/draftsim/${y}/${team.toLowerCase()}`,
      mockPicks: lines.filter((l) => l.team === team).map((l) => `No. ${l.pick} (R${l.round}) ${l.player}, ${l.pos}, ${l.school}${l.via ? ` (via ${l.via})` : ""}`),
      lastWeek: {
        window: `${pulse.from} to ${pulse.to}`, sims: pulse.teams?.[team]?.sims || 0, picks: cur.total,
        // Shares only, never counts (user, 2026-12-31: "the Day 3 favorite
        // with three" read silly). A share of a thin sample says so.
        thin: cur.total < THIN ? "THIN week — say it was quiet, name no favorites" : null,
        mostPicked: most.map((m) => `${who(m.id)}: ${m.share}% of the team's fan picks, avg pick ${m.avg}`),
        surge: most.length > 1 ? `top player ${Math.round((most[0].n / (most[1].n || 1)) * 10) / 10}x the next` : null,
        day1: days[1].map((x) => dayShare(x, 1)),
        day2: days[2].map((x) => dayShare(x, 2)),
        day3: days[3].map((x) => dayShare(x, 3)),
        risers: risers.map((r) => `${who(r.id)}: ${r.now}% of picks last week vs ${r.before}% the week before`),
      },
    });
    // The graphic's three tiles (most picked, riser, late-round favorite).
    cards[team] = {
      from: pulse.from, to: pulse.to,
      // A most-picked player who also surged carries his jump on his own tile;
      // the riser tile then goes to the next riser, never the same face twice.
      ...(most[0] ? { most: card(most[0].id, { n: most[0].n, share: most[0].share, ...(risers.find((r) => r.id === most[0].id) ? { before: risers.find((r) => r.id === most[0].id).before } : {}) }) } : {}),
      ...(riserPick ? { riser: card(riserPick.id, { now: riserPick.now, before: riserPick.before }) } : {}),
      ...(late && late.n >= 5 && late.of >= THIN ? { late: card(late.id, { n: late.n, share: pct(late.n, late.of), label: rounds <= 3 ? "Round 3" : "Day 3" }) } : {}),
    };
  }
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${week.id}.recap.jsonl`);
  fs.writeFileSync(file, out.map((o) => JSON.stringify(o)).join("\n"));
  fs.writeFileSync(path.join(OUT, `${week.id}.recapCards.json`), JSON.stringify(cards));
  console.log(`${week.name}: ${out.length} teams (${pulse.from} – ${pulse.to}) → ${file} (+ recapCards.json)`);
}

async function apply() {
  const notes = loadNotes();
  const w = (await db.collection("weeklyMocks").doc(String(arg.week)).get()).data();
  const ref = db.collection("mockDrafts").doc(String(w.mockId));
  const m = (await ref.get()).data();
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `${w.mockId}.before-notes.json`), JSON.stringify(m));
  const picks = { ...m.picks }; let n = 0;
  for (const [k, p] of Object.entries(picks)) {
    const t = notes[p.slot || String(p.pickNumber)];
    if (t && p.pickNumber >= FROM) { picks[k] = { ...p, note: t }; n++; }
  }
  await ref.update({ picks, updatedAt: Timestamp.now() });
  // The team pages (/mocks/{team}, WeeklyTeamMock.jsx) read the weekly doc's
  // own copy of the picks — what "Update team pages" (copyPicks) refreshes.
  // Notes are the only change, and the summary + history snapshots carry no
  // notes, so only each weekly pick's `note` is set (by overall).
  const byOverall = Object.fromEntries(Object.values(picks).map((p) => [p.pickNumber, (p.note || "").trim()]));
  // A draft week has no picks of its own yet: publishing copies them, notes included.
  if (!w.picks?.length) { console.log(`wrote ${n} notes to ${w.name} (draft: its team pages get them when it's published); backup in ${OUT}.`); return; }
  const wPicks = w.picks.map((p) => (p.overall in byOverall ? { ...p, note: byOverall[p.overall] } : p));
  await db.collection("weeklyMocks").doc(String(arg.week)).update({ picks: wPicks, syncedAt: Timestamp.now() });
  const same = wPicks.filter((p) => p.note === byOverall[p.overall]).length;
  console.log(`wrote ${n} notes to ${w.name} and synced the team pages (${same}/${wPicks.length} weekly picks match); backup in ${OUT}.`);
}

({ facts, check, dump, apply, intros, recache, recapFacts }[cmd] || (async () => { console.log("usage: facts | check | apply (see top of file)"); }))()
  .then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
