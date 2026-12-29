// scripts/weeklyMockCaption.mjs
//
// The Weekly Mock's Instagram caption, written by Claude (user, 2026-12-26 —
// the same workflow as the pick notes, scripts/weeklyMockNotes.cjs): this
// gathers the facts, Claude writes the caption, and it's saved on the week
// (weeklyMocks/{weekId}.igCaption), where Admin → Content → Instagram →
// Weekly Mock carousel opens with it (the user can still edit it there).
//
//   node -r dotenv/config scripts/weeklyMockCaption.mjs facts --year=2027 [--week=<id>]
//       → scripts/.tmp/weeklyNotes/<weekId>.caption-facts.json: the fans'
//       week (the carousel's stats slide — fanStats.js, every stat on
//       offer, recommended first), the mock's round 1 (positions, schools,
//       trades, QBs), how often round 1 matched what each team's fans
//       picked, and the biggest gaps between the mock and fan ADP.
//   node -r dotenv/config scripts/weeklyMockCaption.mjs save --week=<id> --file=<caption.txt>
//       Saves it (refuses one over Instagram's 2,200 characters).
//
// The caption (user, 2026-12-26): open with last week's sims and that
// those sims built this week's mock; how the mock works; points of
// interest (the mock and last week's sim, with more context than the
// stats slide, and things that didn't make it); end promoting the Draft
// Sim — a reason to come back every week or join in. No round 1 list.
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fanWindow, fanWeek, fanStatOptions, recommendStats, fanTotals } from "../src/utils/instagram/fanStats.js";

const require = createRequire(import.meta.url);
const { getFirestore } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (k) => (args.find((a) => a.startsWith(`--${k}=`)) || "").split("=").slice(1).join("=");
const OUT = path.resolve("scripts/.tmp/weeklyNotes");
const POSITIONS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
const MAX = 2200;

async function newestWeek(db, year) {
  const snap = await db.collection("weeklyMocks").where("year", "==", String(year)).get();
  const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((w) => w.publishedAt && w.picks?.length)
    .sort((a, b) => b.publishedAt.toMillis() - a.publishedAt.toMillis());
  return list;
}

async function facts(db) {
  const year = opt("year") || "2027";
  const weeks = await newestWeek(db, year);
  let week = opt("week") ? weeks.find((w) => w.id === opt("week")) : weeks[0];
  // A draft week (--week=<id>, not published yet) counts as published now,
  // with the picks publishing will copy from its mock.
  if (!week && opt("week")) {
    const d = (await db.collection("weeklyMocks").doc(opt("week")).get()).data();
    const m = d?.mockId ? (await db.collection("mockDrafts").doc(d.mockId).get()).data() : null;
    if (d && !d.publishedAt && m) {
      week = {
        ...d, id: opt("week"), publishedAt: { toDate: () => new Date(), toMillis: () => Date.now() },
        picks: Object.values(m.picks || {}).filter((p) => p.selection).sort((x, y) => x.pickNumber - y.pickNumber).map((p) => ({ overall: p.pickNumber, round: p.round, original: p.originalTeam, owner: p.currentTeam, player: p.selection })),
      };
      weeks.unshift(week);
    }
  }
  if (!week) throw new Error(`No published ${year} week${opt("week") ? ` ${opt("week")}` : ""}.`);
  const prevWeek = weeks[weeks.indexOf(week) + 1] || null;
  const w = fanWindow(week.publishedAt.toDate());
  const range = (col, field, a, b) => (field ? db.collection(col).where(field, ">=", a).where(field, "<=", b) : db.collection(col).where("__name__", ">=", a).where("__name__", "<=", b)).get().then((q) => q.docs.map((d) => d.data()));
  const [picks, prevPicks, teams, daily, prevDaily, rowsSnaps, brandSnap, pulseSnap] = await Promise.all([
    range("draftSimPicks", "day", w.from, w.to), range("draftSimPicks", "day", w.prevFrom, w.prevTo),
    range("draftSimTeams", "day", w.from, w.to), range("draftSimDaily", "", w.from, w.to), range("draftSimDaily", "", w.prevFrom, w.prevTo),
    db.getAll(...POSITIONS.map((p) => db.collection("compSnapshots").doc(`class_${year}_${p}`))),
    db.collection("compSnapshots").doc("_nflBranding").get(),
    db.collection("compSnapshots").doc(`weeklyFanPulse_${week.id}`).get(),
  ]);
  const people = {};
  rowsSnaps.forEach((s, k) => (s.exists ? s.data().rows || [] : []).forEach((r) => { people[r.i] = { ...r, pos: POSITIONS[k] }; }));
  const branding = brandSnap.data()?.teams || {};
  const nick = (t) => branding[t]?.Team || t;
  const fw = fanWeek({ year, picks, prevPicks, teams, daily, prevDaily, from: w.from, to: w.to });
  const options = fanStatOptions(fw, { mock: week.picks, people, branding });
  const rec = recommendStats(options);

  const r1 = week.picks.filter((p) => p.round === 1 && p.player).sort((a, b) => a.overall - b.overall);
  const name = (p) => `${p.player.First} ${p.player.Last}`.replace(/\s+/g, " ").trim();
  const count = (list, key) => Object.entries(list.reduce((a, p) => ({ ...a, [key(p)]: (a[key(p)] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  // Round 1 against each team's fans: was the pick their fans' top round-1 player?
  const pulse = pulseSnap.exists ? pulseSnap.data() : null;
  const matched = pulse ? r1.filter((p) => pulse.mock?.[p.overall]?.tRank === 1).map((p) => `${p.overall}. ${nick(p.owner)}: ${name(p)}`) : null;
  const gaps = r1.map((p) => ({ pick: p.overall, team: nick(p.owner), player: name(p), fanAdp: fw.players[p.player.id]?.adp ?? null, n: fw.players[p.player.id]?.n || 0 }))
    .filter((g) => g.fanAdp != null && g.n >= 12).map((g) => ({ ...g, gap: Math.round(g.pick - g.fanAdp) }))
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 6);
  const lastR1 = prevWeek ? Object.fromEntries(prevWeek.picks.filter((p) => p.round === 1 && p.player).map((p) => [p.player.id, p.overall])) : {};

  const out = {
    weekId: week.id, year, published: week.publishedAt.toDate().toISOString().slice(0, 10), window: `${w.from} → ${w.to}`,
    totals: fw.totals, prevTotals: fw.prevTotals, slideTotals: fanTotals(fw),
    recommended: rec, stats: options.map((o) => ({ key: o.key, label: o.label, detail: o.item.detail, also: o.item.also })),
    teamsBySims: Object.entries(fw.sims).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, n]) => `${nick(t)} ${n}`),
    round1: r1.map((p) => `${p.overall}. ${nick(p.owner)}${p.original && p.original !== p.owner ? ` (via ${nick(p.original)})` : ""}: ${name(p)}, ${p.player.Position}, ${p.player.School}${lastR1[p.player.id] ? ` (last week ${lastR1[p.player.id]})` : prevWeek ? " (not in last week's round 1)" : ""}`),
    round1Positions: count(r1, (p) => p.player.Position), round1Schools: count(r1, (p) => p.player.School).filter(([, n]) => n > 1),
    qbs: week.picks.filter((p) => p.player?.Position === "QB").sort((a, b) => a.overall - b.overall).slice(0, 8).map((p) => `${p.overall}. ${nick(p.owner)}: ${name(p)}`),
    simTrades: (week.trades || []).length,
    round1MatchedFansTopPick: matched, round1FanGaps: gaps,
    currentCaption: week.igCaption || "",
  };
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${week.id}.caption-facts.json`);
  fs.writeFileSync(file, JSON.stringify(out, null, 1));
  console.log(`${year} week ${week.id} (published ${out.published}; fans' week ${out.window}) → ${file}`);
}

async function save(db) {
  const weekId = opt("week");
  const text = fs.readFileSync(opt("file"), "utf8").replace(/\r\n/g, "\n").trim();
  if (!weekId || !text) throw new Error("--week and --file are needed.");
  if (text.length > MAX) throw new Error(`${text.length} characters; Instagram takes ${MAX}.`);
  const ref = db.collection("weeklyMocks").doc(weekId);
  if (!(await ref.get()).exists) throw new Error(`No weeklyMocks/${weekId}.`);
  await ref.update({ igCaption: text, igCaptionAt: FieldValue.serverTimestamp() });
  console.log(`Saved (${text.length} characters) on weeklyMocks/${weekId}.`);
}

const db = getFirestore();
(cmd === "facts" ? facts(db) : cmd === "save" ? save(db) : Promise.reject(new Error("facts | save"))).then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
