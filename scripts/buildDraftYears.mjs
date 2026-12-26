// scripts/buildDraftYears.mjs
//
// The /draft/{year} reference pages' data (user, 2026-12-26): every pick of
// every draft 2000–2026, comp picks included, with each player's career in
// plain facts — seasons started, Pro Bowls, All-Pros, games, the stat line
// his position is judged by — and, where the site has one, his pre-draft
// profile (combine numbers, strengths and weaknesses from `historical`).
//
// Sources: nflverse draft_picks + players (public CSVs) and Firestore
// `historical` (read only). PFR's Approximate Value is in the file but is
// never shipped: our own "career value" (starts + Pro Bowls + All-Pros +
// Hall of Fame) ranks the steals.
//
// Writes src/utils/draftHistory/{year}.json (lazy-loaded by the page) and
// src/utils/draftHistory/index.json (the /draft hub). Nothing is written to
// Firestore.
//
//   node scripts/buildDraftYears.mjs                 # every year
//   node scripts/buildDraftYears.mjs --year 2020     # one year
//   node scripts/buildDraftYears.mjs --cache DIR     # read/keep nflverse files in DIR
//   node scripts/buildDraftYears.mjs --no-firestore  # skip `historical`
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const OUT = path.join(ROOT, "src/utils/draftHistory");
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const FIRST_YEAR = 2000, LATEST = 2026;
const YEARS = arg("--year") ? [Number(arg("--year"))] : Array.from({ length: LATEST - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
const CACHE = arg("--cache");
const NFLVERSE = "https://github.com/nflverse/nflverse-data/releases/download";
// A class needs this many seasons before "steals" mean anything.
const STEALS_AFTER = 3;

// .env for the Firestore service account (same as the other admin scripts).
const envFile = path.join(ROOT, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

async function nflverse(file) {
  const local = CACHE && path.join(CACHE, path.basename(file));
  if (local && fs.existsSync(local)) return parseCsv(fs.readFileSync(local, "utf8"));
  const res = await fetch(`${NFLVERSE}/${file}`);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const text = await res.text();
  if (local) fs.writeFileSync(local, text);
  return parseCsv(text);
}

// PFR team codes → the site's (today's franchise), and the name it drafted under.
const CODE = { GNB: "GB", KAN: "KC", NOR: "NO", NWE: "NE", SFO: "SF", TAM: "TB", OAK: "LV", LVR: "LV", SDG: "LAC", STL: "LAR" };
const NAMES = {
  ARI: "Arizona Cardinals", ATL: "Atlanta Falcons", BAL: "Baltimore Ravens", BUF: "Buffalo Bills",
  CAR: "Carolina Panthers", CHI: "Chicago Bears", CIN: "Cincinnati Bengals", CLE: "Cleveland Browns",
  DAL: "Dallas Cowboys", DEN: "Denver Broncos", DET: "Detroit Lions", GB: "Green Bay Packers",
  HOU: "Houston Texans", IND: "Indianapolis Colts", JAX: "Jacksonville Jaguars", KC: "Kansas City Chiefs",
  LV: "Las Vegas Raiders", LAC: "Los Angeles Chargers", LAR: "Los Angeles Rams", MIA: "Miami Dolphins",
  MIN: "Minnesota Vikings", NE: "New England Patriots", NO: "New Orleans Saints", NYG: "New York Giants",
  NYJ: "New York Jets", PHI: "Philadelphia Eagles", PIT: "Pittsburgh Steelers", SF: "San Francisco 49ers",
  SEA: "Seattle Seahawks", TB: "Tampa Bay Buccaneers", TEN: "Tennessee Titans", WAS: "Washington Commanders",
};
function nameThen(code, year) {
  if (code === "OAK") return "Oakland Raiders";
  if (code === "SDG") return "San Diego Chargers";
  if (code === "STL") return "St. Louis Rams";
  if (code === "WAS") return year <= 2019 ? "Washington Redskins" : year <= 2021 ? "Washington Football Team" : "Washington Commanders";
  return NAMES[CODE[code] || code];
}
const site = (code) => CODE[code] || code;

// Where each draft was held.
const LOCATION = (y) => (y <= 2004 ? "Madison Square Garden, New York" : y === 2005 ? "Javits Center, New York" : y <= 2014 ? "Radio City Music Hall, New York"
  : y <= 2016 ? "Auditorium Theatre, Chicago" : ({ 2017: "Philadelphia", 2018: "AT&T Stadium, Arlington, Texas", 2019: "Nashville",
    2020: "Held virtually", 2021: "Cleveland", 2022: "Las Vegas", 2023: "Kansas City", 2024: "Detroit", 2025: "Green Bay", 2026: "Pittsburgh" })[y]);

// Position → filter group.
const GROUP = { QB: "QB", RB: "RB", FB: "RB", WR: "WR", TE: "TE", T: "OL", OT: "OL", G: "OL", OG: "OL", C: "OL", OL: "OL",
  DE: "DL", DT: "DL", NT: "DL", DL: "DL", OLB: "LB", ILB: "LB", LB: "LB", CB: "DB", S: "DB", SAF: "DB", FS: "DB", SS: "DB", DB: "DB", K: "ST", P: "ST", LS: "ST" };
const num = (v) => (v === "" || v == null || Number.isNaN(Number(v)) ? 0 : Number(v));
const fmt = (n) => Math.round(n).toLocaleString("en-US");

// The stat line a position is judged by (career).
function statLine(r, grp) {
  const s = [];
  const add = (v, label) => { if (num(v) > 0) s.push(`${fmt(num(v))} ${label}`); };
  if (grp === "QB") { add(r.pass_yards, "pass yds"); add(r.pass_tds, "pass TD"); add(r.pass_ints, "INT"); add(r.rush_yards, "rush yds"); }
  else if (grp === "RB") { add(r.rush_yards, "rush yds"); add(r.rush_tds, "rush TD"); add(r.receptions, "rec"); add(r.rec_yards, "rec yds"); }
  else if (grp === "WR" || grp === "TE") { add(r.receptions, "rec"); add(r.rec_yards, "rec yds"); add(r.rec_tds, "rec TD"); }
  else if (["DL", "LB", "DB"].includes(grp)) { add(r.def_solo_tackles, "solo tkl"); add(r.def_sacks, "sacks"); add(r.def_ints, "INT"); }
  return s.slice(0, 3).join(" · ");
}
// Our career value: seasons as a starter, plus Pro Bowls, All-Pros, the Hall.
const careerValue = (r) => num(r.seasons_started) + 3 * num(r.probowls) + 6 * num(r.allpro) + (r.hof === "TRUE" ? 10 : 0);

async function historicalByPick() {
  if (process.argv.includes("--no-firestore")) return {};
  const { getFirestore } = require(path.join(ROOT, "scripts/firebaseAdmin.js"));
  const snap = await getFirestore().collection("historical").get();
  const out = {};
  snap.docs.forEach((d) => { const h = d.data(); if (h.Year && Number(h.Pick) > 0) out[`${h.Year}_${Number(h.Pick)}`] = h; });
  return out;
}

// The pre-draft profile we show: combine numbers + strengths/weaknesses.
const COMBINE = { "40 Yard ": "40", "Arm Length": "arm", "Hand Size": "hand", Vertical: "vert", Broad: "broad", Bench: "bench", "3-Cone": "cone", Shuttle: "shuttle" };
function profileOf(h) {
  if (!h) return null;
  const c = {};
  Object.entries(COMBINE).forEach(([k, short]) => { if (h[k] != null && h[k] !== "" && h[k] !== "--") c[short] = String(h[k]); });
  const p = {};
  if (Number(h.Height) > 0) p.ht = Number(h.Height);
  if (Number(h.Weight) > 0) p.wt = Number(h.Weight);
  if (Object.keys(c).length) p.c = c;
  if (Array.isArray(h.Strengths) && h.Strengths.length) p.sw = h.Strengths;
  if (Array.isArray(h.Weaknesses) && h.Weaknesses.length) p.ww = h.Weaknesses;
  return Object.keys(p).length ? p : null;
}

async function main() {
  const [picks, players, hist] = await Promise.all([nflverse("draft_picks/draft_picks.csv"), nflverse("players/players.csv"), historicalByPick()]);
  const byGsis = {}, byPfr = {};
  players.forEach((p) => { if (p.gsis_id) byGsis[p.gsis_id] = p; if (p.pfr_id) byPfr[p.pfr_id] = p; });
  // 2026: the class with player pages on the site — link each pick to it.
  const slugAt = {};
  try {
    const r26 = JSON.parse(fs.readFileSync(path.join(ROOT, "src/utils/draftSim/redraft/2026.json"), "utf8"));
    Object.entries(r26.actual || {}).forEach(([slug, a]) => { slugAt[a.pick] = slug; });
  } catch { /* no 2026 links */ }

  // What a pick usually becomes: mean career value at each overall spot
  // (±6 picks), from classes whose careers are mostly done.
  const done = picks.filter((r) => num(r.season) >= 2000 && num(r.season) <= 2016);
  const expected = (o) => {
    const near = done.filter((r) => Math.abs(num(r.pick) - o) <= 6);
    return near.length ? near.reduce((s, r) => s + careerValue(r), 0) / near.length : 0;
  };
  const expCache = {};
  const expAt = (o) => (expCache[o] ??= expected(o));

  fs.mkdirSync(OUT, { recursive: true });
  const index = [];
  const allYears = Array.from({ length: LATEST - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
  for (const year of allYears) {
    const rows = picks.filter((r) => num(r.season) === year).sort((a, b) => num(a.pick) - num(b.pick));
    if (!rows.length) continue;
    const firstOfRound = {};
    rows.forEach((r) => { const rd = num(r.round); if (!(rd in firstOfRound)) firstOfRound[rd] = num(r.pick); });
    const out = rows.map((r) => {
      const o = num(r.pick), rd = num(r.round);
      const h = hist[`${year}_${o}`];
      const pl = byGsis[r.gsis_id] || byPfr[r.pfr_player_id];
      const pos = r.position === "SAF" ? "S" : r.position === "OG" ? "G" : r.position;
      const grp = GROUP[pos] || GROUP[r.category] || "ST";
      const name = h?.First && h?.Last ? `${h.First} ${h.Last}`.trim() : r.pfr_player_name;
      const pick = {
        o, r: rd, rp: o - firstOfRound[rd] + 1, t: site(r.team), tn: nameThen(r.team, year),
        n: name, pos, g: grp, col: h?.School || r.college || "", age: num(r.age) || null,
        to: num(r.to) || null, st: num(r.seasons_started), pb: num(r.probowls), ap: num(r.allpro), hof: r.hof === "TRUE" ? 1 : 0,
        gp: num(r.games), s: statLine(r, grp), v: careerValue(r),
      };
      if (pl?.espn_id) pick.e = String(pl.espn_id);
      if (pl?.status === "ACT") { pick.act = 1; if (pl.latest_team && site(pl.latest_team) !== pick.t) pick.now = site(pl.latest_team); }
      if (year === 2026 && slugAt[o]) pick.slug = slugAt[o];
      const prof = profileOf(h);
      if (prof) pick.p = prof;
      if (year <= LATEST - STEALS_AFTER) pick.x = Math.round((pick.v - expAt(o)) * 10) / 10;
      return pick;
    });

    // The quick answers.
    const count = (key) => { const c = {}; out.forEach((p) => { c[p[key]] = (c[p[key]] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1]); };
    const teams = count("t");
    const schools = count("col").filter(([s]) => s);
    const r1 = out.filter((p) => p.r === 1);
    const summary = {
      location: LOCATION(year), picks: out.length, rounds: Math.max(...out.map((p) => p.r)),
      first: 1, last: out[out.length - 1].o,
      qbR1: r1.filter((p) => p.g === "QB").map((p) => p.o),
      mostPicks: teams.filter(([, n]) => n === teams[0][1]).map(([t]) => t), mostPicksN: teams[0][1],
      topSchool: schools.filter(([, n]) => n === schools[0][1]).map(([s]) => s).slice(0, 3), topSchoolN: schools[0]?.[1] || 0,
      r1Groups: Object.fromEntries(count("g").map(([g]) => [g, r1.filter((p) => p.g === g).length]).filter(([, n]) => n)),
      proBowlers: out.filter((p) => p.pb > 0).length, allPros: out.filter((p) => p.ap > 0).length, hof: out.filter((p) => p.hof).map((p) => p.o),
      best: [...out].filter((p) => p.v > 0).sort((a, b) => b.v - a.v || a.o - b.o).slice(0, 6).map((p) => p.o),
      steals: year <= LATEST - STEALS_AFTER ? [...out].filter((p) => p.r >= 2 && p.x > 0).sort((a, b) => b.x - a.x).slice(0, 5).map((p) => p.o) : [],
    };
    const file = { year, built: new Date().toISOString().slice(0, 10), summary, picks: out };
    if (YEARS.includes(year)) fs.writeFileSync(path.join(OUT, `${year}.json`), JSON.stringify(file));
    index.push({ year, picks: out.length, location: summary.location, first: { n: out[0].n, pos: out[0].pos, t: out[0].t, col: out[0].col, e: out[0].e || null },
      best: summary.best.slice(0, 3).map((o) => out.find((p) => p.o === o).n) });
    console.log(year, out.length, "picks;", out.filter((p) => p.p).length, "profiles;", out.filter((p) => p.e).length, "headshot ids");
  }
  fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index.reverse()));
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
