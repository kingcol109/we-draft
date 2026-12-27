// scripts/buildPressQuotes.mjs
//
// What there is to say about each player a team's kit names (/press/{team},
// "Quotes" — user, 2026-12-27): its picks in this week's mock and the players
// its fans drafted most. One small doc a team →
// compSnapshots/pressQuotes_{weekId}_{TEAM}:
//   { weekId, team, players: { [id]: {
//       season  "had 82 catches for 1,332 yards …" — 2026, only when notable
//       career  "has 4,130 receiving yards …"      — only when notable
//       awards  "won the 2026 Heisman Trophy …"
//       history [{ k, text, r, o }]  draft history (utils/pressHistory.js);
//               r, o: the round and pick it was worked out for (null for a
//               player who isn't the team's pick) } } }
// Each is the end of a sentence about him; the page writes the start, with
// the mock or the Draft Sim in it (utils/pressData.js playerQuotes). Sim
// numbers and the write-up aren't here — the page has them.
//
// Sources: season lines and national ranks compSnapshots/simGames (weekly);
// career totals ESPN, by the ESPN id on his headshot, and only when ESPN's
// 2026 line agrees with ours (so it's surely him); awards and honors
// awards/_byAthlete, honors/_byCfbd, honors/_byPlayer. Never PFF.
//
// Run by buildWeeklyFanPulse.js for a new week. By hand (after editing the
// mock's picks, or new stats):
//   node -r dotenv/config scripts/buildPressQuotes.mjs [--dry] [--team=NYJ]
import { createRequire } from "module";
import { pathToFileURL } from "url";
import { NFL_TEAMS } from "../src/utils/coachHistory.js";
import { historyFacts } from "../src/utils/pressHistory.js";
import { SKIP_AWARDS, awardName } from "../src/utils/draftSim/honors.js";

const require = createRequire(import.meta.url);
const books = require("../src/utils/draftSim/draftHistory.json");
const SEASON = 2026;
const TOP = 25; // a national rank worth naming
const fmt = (n) => Number(n).toLocaleString("en-US");
const and = (a) => (a.length <= 2 ? a.join(" and ") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const WORDS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
const ord = (n) => WORDS[n] || n + (["th", "st", "nd", "rd"][(n % 100 - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th");
const n1 = (n, one, many) => `${fmt(n)} ${Number(n) === 1 ? one : many}`;
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// ── This season ──
const RANK_WORDS = {
  passYds: "passing yards", passTd: "passing touchdowns", rushYds: "rushing yards", rushTd: "rushing touchdowns", rec: "catches", recYds: "receiving yards", recTd: "receiving touchdowns",
};
export function seasonText(pos, st) {
  const l = st?.lines || {};
  const v = (g, k) => Number(l[g]?.[k]) || 0;
  const ranks = (st?.leaders || []).filter((r) => Number(r.rank) <= TOP).sort((a, b) => a.rank - b.rank);
  let text = "", notable = false;
  const D = { tot: v("defensive", "TOT"), tfl: v("defensive", "TFL"), sk: v("defensive", "SACKS"), pd: v("defensive", "PD"), int: v("interceptions", "INT") };
  if (pos === "QB") {
    const [y, t, i, ry, rt] = [v("passing", "YDS"), v("passing", "TD"), v("passing", "INT"), v("rushing", "YDS"), v("rushing", "TD")];
    notable = y >= 2800 || t >= 22 || ry >= 600;
    if (y) text = `threw for ${fmt(y)} yards with ${n1(t, "touchdown", "touchdowns")} and ${n1(i, "interception", "interceptions")}${ry >= 300 || rt >= 5 ? `, and ran for ${fmt(ry)} yards and ${n1(rt, "touchdown", "touchdowns")}` : ""}`;
  } else if (pos === "RB") {
    const [y, t, r, ry] = [v("rushing", "YDS"), v("rushing", "TD"), v("receiving", "REC"), v("receiving", "YDS")];
    notable = y >= 1000 || t >= 12;
    if (y) text = `ran for ${fmt(y)} yards and ${n1(t, "touchdown", "touchdowns")}${r >= 25 ? `, and caught ${n1(r, "pass", "passes")} for ${fmt(ry)} yards` : ""}`;
  } else if (pos === "WR" || pos === "TE") {
    const [r, y, t] = [v("receiving", "REC"), v("receiving", "YDS"), v("receiving", "TD")];
    notable = pos === "WR" ? y >= 900 || t >= 9 : y >= 550 || t >= 7;
    if (r) text = `had ${n1(r, "catch", "catches")} for ${fmt(y)} yards and ${n1(t, "touchdown", "touchdowns")}`;
  } else if (["DL", "EDGE", "LB", "DB"].includes(pos)) {
    notable = pos === "DL" ? D.sk >= 5 || D.tfl >= 9 : pos === "EDGE" ? D.sk >= 7 || D.tfl >= 11 : pos === "LB" ? D.tot >= 85 || D.tfl >= 9 || D.sk >= 5 : D.int >= 3 || D.pd >= 8;
    const parts = pos === "DB"
      ? [D.int && n1(D.int, "interception", "interceptions"), D.pd && n1(D.pd, "pass breakup", "pass breakups"), D.tot && n1(D.tot, "tackle", "tackles")]
      : [D.tot && n1(D.tot, "tackle", "tackles"), D.tfl && `${D.tfl} for loss`, D.sk >= 1 && `${D.sk} ${D.sk === 1 ? "sack" : "sacks"}`, D.int >= 2 && n1(D.int, "interception", "interceptions")];
    const list = parts.filter(Boolean);
    // "for loss" needs the tackles before it.
    if (list.length >= 2 && (pos === "DB" || D.tot)) text = `had ${and(list)}`;
  } else if (pos === "K") {
    const [m, a, long] = [v("kicking", "FGM"), v("kicking", "FGA"), v("kicking", "LONG")];
    if (a) text = `made ${m} of ${a} field goals with a long of ${long}`;
  }
  // The best rank among the numbers the sentence names.
  const said = ranks.filter((r) => RANK_WORDS[r.key] && !(pos === "QB" && !/^pass/.test(r.key)) && !(pos === "RB" && !/^rush/.test(r.key)) && !(["WR", "TE"].includes(pos) && !/^rec/.test(r.key)));
  if (!text || (!notable && !said.length && !ranks.length)) return "";
  const r = said[0];
  return `${text} in ${SEASON}${r ? `, ${r.tied ? "tied for " : ""}${ord(Number(r.rank))} in the nation in ${RANK_WORDS[r.key]}` : ""}`;
}

// ── His career (ESPN) ──
const espnNum = (s) => Number(String(s ?? "").replace(/,/g, "")) || 0;
export function careerText(pos, espn, st) {
  const cat = (name) => {
    const c = (espn?.categories || []).find((x) => x.name === name);
    if (!c) return null;
    const at = (row, k) => espnNum(row?.[c.names.indexOf(k)]);
    const rows = c.statistics || [];
    return { total: (k) => at(c.totals, k), now: (k) => rows.filter((r) => r.season?.year === SEASON).reduce((n, r) => n + at(r.stats, k), 0), seasons: new Set(rows.filter((r) => r.stats.some((x) => espnNum(x) > 0)).map((r) => r.season?.year)).size };
  };
  const ours = (g, k) => Number(st?.lines?.[g]?.[k]) || 0;
  // ESPN's season must be our season (a game newer is fine), or it isn't used.
  const same = (a, b) => b > 0 && a >= b && a <= b * 1.35;
  const p = cat("passing"), ru = cat("rushing"), re = cat("receiving"), d = cat("defensive");
  if (pos === "QB" && p?.seasons >= 2 && same(p.now("passingYards"), ours("passing", "YDS"))) {
    const y = p.total("passingYards"), t = p.total("passingTouchdowns");
    if (y >= 7000 || t >= 60) return `has thrown for ${fmt(y)} yards and ${t} touchdowns in his college career`;
  } else if (pos === "RB" && ru?.seasons >= 2 && same(ru.now("rushingYards"), ours("rushing", "YDS"))) {
    const y = ru.total("rushingYards"), t = ru.total("rushingTouchdowns");
    if (y >= 2500 || t >= 30) return `has run for ${fmt(y)} yards and ${t} touchdowns in his college career`;
  } else if (["WR", "TE"].includes(pos) && re?.seasons >= 2 && same(re.now("receivingYards"), ours("receiving", "YDS"))) {
    const y = re.total("receivingYards"), t = re.total("receivingTouchdowns"), r = re.total("receptions");
    if (pos === "WR" ? y >= 2000 || t >= 20 : y >= 1200 || t >= 12) return `has ${r} catches for ${fmt(y)} yards and ${t} touchdowns in his college career`;
  } else if (["DL", "EDGE", "LB", "DB"].includes(pos) && d?.seasons >= 2 && same(d.now("totalTackles"), ours("defensive", "TOT"))) {
    const k = d.total("totalTackles"), s = d.total("sacks"), i = d.total("interceptions"), b = d.total("passesDefended");
    if (pos === "DB" && (i >= 7 || b >= 25)) return `has ${and([i && n1(i, "interception", "interceptions"), b && n1(b, "pass breakup", "pass breakups")].filter(Boolean))} in his college career`;
    if (pos === "LB" && (k >= 200 || s >= 12)) return `has ${fmt(k)} tackles${s >= 3 ? ` and ${s} sacks` : ""} in his college career`;
    if (["DL", "EDGE"].includes(pos) && s >= 15) return `has ${s} sacks in his college career`;
  }
  return "";
}

// ── Awards: national ones, then his best all-star team of each season ──
export function awardsText(national, teams) {
  const seen = new Set();
  const won = national.filter(([y, n]) => { const k = `${y}${n}`; if (seen.has(k) || SKIP_AWARDS.has(n)) return false; seen.add(k); return true; }).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([y, n]) => `${y} ${awardName(n)}`);
  const rank = (l) => (/All-America/i.test(l) && !/^(Second|Third)-Team|^Honorable/.test(l) ? 3 : /^First-Team All-/.test(l) ? 2 : 0);
  const best = {};
  teams.filter(([, l]) => rank(l) && !/\(/.test(l)).forEach(([y, l]) => { if (!best[y] || rank(l) > rank(best[y])) best[y] = l; });
  const honors = Object.entries(best).sort((a, b) => b[0] - a[0]);
  // The same team more than once: "First-Team All-SEC in 2025 and 2026".
  const byLabel = {};
  honors.forEach(([y, l]) => (byLabel[l] ||= []).unshift(y));
  const made = Object.entries(byLabel).slice(0, 2).map(([l, ys]) => `${l} honors in ${and(ys)}`);
  return [won.length ? `won the ${and(won)}` : "", made.length ? `earned ${and(made)}` : ""].filter(Boolean).join(" and ");
}

export async function buildPressQuotes(db, { dry = false, only = "" } = {}) {
  const get = (path) => db.doc(path).get().then((d) => d.data() || null);
  const weekId = (await get("config/weeklyMock"))?.weekId;
  const [week, pulse, games, awards, byCfbd, byPlayer] = await Promise.all([
    get(`weeklyMocks/${weekId}`), get(`compSnapshots/weeklyFanPulse_${weekId}`), get("compSnapshots/simGames"), get("awards/_byAthlete"), get("honors/_byCfbd"), get("honors/_byPlayer"),
  ]);
  const year = Number(week.year);
  const picks = (week.picks || []).filter((p) => p.player?.id).sort((a, b) => a.overall - b.overall);
  const teams = Object.keys(NFL_TEAMS).filter((t) => !only || t === only);

  // Who each team's kit names.
  const people = {};
  const named = Object.fromEntries(teams.map((t) => {
    const ids = new Set();
    picks.filter((p) => p.owner === t).forEach((p) => { ids.add(p.player.id); people[p.player.id] = { pos: p.player.Position, school: p.player.School, slug: p.player.Slug }; });
    (pulse?.teams?.[t]?.list || []).forEach(([id]) => { const x = pulse.players?.[id]; if (x) { ids.add(id); people[id] ||= { pos: x.pos, school: x.school, slug: x.slug }; } });
    return [t, [...ids]];
  }));
  const ids = Object.keys(people);
  const [photos, links] = await Promise.all([
    db.getAll(...ids.map((id) => db.doc(`playerPhotos/${id}`)), { fieldMask: ["headshot"] }),
    Promise.all(chunks(ids, 30).map((c) => db.collection("cfbdPlayers").where("wedraftPlayerId", "in", c).select("wedraftPlayerId", "mappingStatus").get())),
  ]);
  const espnId = Object.fromEntries(photos.map((d) => [d.id, d.data()?.headshot?.espnId]).filter(([, e]) => e));
  const cfbd = {};
  links.flatMap((s) => s.docs).forEach((d) => { if (["verified", "suggested"].includes(d.data().mappingStatus)) (cfbd[d.data().wedraftPlayerId] ||= []).push(d.id); });

  const facts = {};
  const queue = [...ids];
  let espnMissed = 0;
  await Promise.all(Array.from({ length: 10 }, async () => {
    while (queue.length) {
      const id = queue.shift();
      const p = people[id];
      const st = games?.stats?.[p.slug] || null;
      let espn = null;
      if (espnId[id] && st) {
        espn = await fetch(`https://site.web.api.espn.com/apis/common/v3/sports/football/college-football/athletes/${encodeURIComponent(espnId[id])}/stats`, { signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (!espn) espnMissed += 1;
      }
      const national = (awards?.rows?.[String(espnId[id])] || []).map(([y, n]) => [Number(y), n]);
      const honors = [...(cfbd[id] || []).flatMap((c) => byCfbd?.rows?.[c] || []), ...(byPlayer?.rows?.[id] || [])].map(([y, l]) => [Number(y), l]);
      facts[id] = { season: seasonText(p.pos, st), career: careerText(p.pos, espn, st), awards: awardsText(national, honors) };
    }
  }));

  const mock = picks.map((p) => ({ team: p.owner, pos: p.player.Position, school: p.player.School, round: p.round, overall: p.overall, id: p.player.id }));
  const docs = teams.map((t) => {
    const players = {};
    named[t].forEach((id) => {
      const at = mock.find((m) => m.id === id && m.team === t);
      const him = { team: t, nick: NFL_TEAMS[t].split(" ").pop(), pos: people[id].pos, school: people[id].school, ...(at ? { round: at.round, overall: at.overall } : {}) };
      const history = historyFacts(books, him, at ? mock.filter((m) => m.overall < at.overall) : [], year).map(({ k, text }) => ({ k, text, r: at?.round || null, o: at?.overall || null }));
      const x = Object.fromEntries(Object.entries({ ...facts[id], history }).filter(([, v]) => v.length));
      if (Object.keys(x).length) players[id] = x;
    });
    return { id: `pressQuotes_${weekId}_${t}`, data: { weekId, team: t, players } };
  });
  const count = (k) => ids.filter((id) => facts[id][k]).length;
  console.log(`pressQuotes ${weekId}: ${ids.length} players; season ${count("season")}, career ${count("career")}, awards ${count("awards")}; ESPN missed ${espnMissed}`);
  if (!dry) {
    const batch = db.batch();
    docs.forEach((d) => batch.set(db.collection("compSnapshots").doc(d.id), { ...d.data, builtAt: new Date() }));
    await batch.commit();
    console.log(`  wrote ${docs.length} compSnapshots/pressQuotes_${weekId}_*`);
  }
  return { docs, people, week, pulse };
}

// Only when the current week has none yet (and its fan numbers are in).
export async function pressQuotesIfNew(db) {
  const weekId = (await db.doc("config/weeklyMock").get()).data()?.weekId;
  if (!weekId) return;
  const [pulse, done] = await db.getAll(db.doc(`compSnapshots/weeklyFanPulse_${weekId}`), db.doc(`compSnapshots/pressQuotes_${weekId}_WAS`));
  if (pulse.exists && !done.exists) await buildPressQuotes(db);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = (process.argv.find((a) => a.startsWith("--team=")) || "").slice(7).toUpperCase();
  const dry = process.argv.includes("--dry");
  buildPressQuotes(require("./firebaseAdmin").getFirestore(), { dry, only }).then(({ docs, people }) => {
    if (dry) docs.forEach((d) => { console.log(`## ${d.data.team}`); Object.entries(d.data.players).forEach(([id, x]) => console.log(` ${people[id].slug}\n   ${[x.season, x.career, x.awards, ...(x.history || []).map((h) => `${h.o ? `#${h.o}` : "fan"} ${h.k}: ${h.text}`)].filter(Boolean).join("\n   ")}`)); });
    process.exit(0);
  }, (e) => { console.error(e.stack || e); process.exit(1); });
}
