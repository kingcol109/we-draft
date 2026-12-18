// src/utils/draftSim/data.js
//
// Everything a Draft Sim needs, loaded once per page session: the draft
// order (components/UpcomingPicks.jsx fetchDraft), the class board with the
// official We-Draft.com ranks (compSnapshots/class_{year}_{Position} —
// prospects_{Position} / live players queries only as a fallback), community
// grades + traits (_grades), every prospect's staff fit for all 32 teams
// plus the staffers' names (nflFit_{Position}), CFBD season stats
// (cfbLeaders/current + tables), each prospect's best game (simGames), the trade chart (config/draftTradeChart),
// team needs (compSnapshots/_teamNeeds — the admin's labels), each team's
// stars (_teamStars — Elite / Difference Maker players), team branding and the
// draft history (draftHistory.json, Thad Murphy's). The Expanded Board
// (loadExpandedBoard) adds the class's players hidden on the site.
import { doc, getDoc, getDocs, collection, query, where, orderBy, limit } from "firebase/firestore";
import { db } from "../../firebase";
import { fetchDraft, UPCOMING_DRAFTS } from "../../components/UpcomingPicks";
import { fetchProspects, fetchNflBranding } from "../draftProfileData";
import { getSiteSnapshot } from "../siteSnapshots";
import { averageGradesFor, GRADE_SCALE } from "../communityGrades";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../coachHistory";
import { SIM_POSITIONS, SPECIALISTS, buildBoard, resolveNeeds, GRADE_SPREAD_CLASSES } from "./engine";
import { applyDeskLines, applyDeskAvatars, applyDeskLegends, applyPlayerTakes } from "./analysts";
import { bestGame } from "./bestGame.js";
import { decodeSimFits, simFitTeams } from "./simFit.js";
import { cfbStatsBySlug } from "./cfbStatsIndex.js";
import { simFanPullDoc, unpackFanPull } from "./insights.js";

// SIM_YEAR / SIM_YEARS (years.js): the class drafted by default, and every
// class it can draft. A thin class's board only fills a few rounds —
// maxRounds says how many.
import { SIM_YEAR, SIM_YEARS, ROUND_CAPS, REDRAFT_YEARS, WEDRAFT_BOARD_YEARS, udfaYear } from "./years";
export { SIM_YEAR, SIM_YEARS, REDRAFT_YEARS, WEDRAFT_BOARD_YEARS, udfaYear };

// A re-draft year's file (scripts/buildRedraft.mjs): { order, actual, needs,
// qbTeams, headshots, mix, locks, players? }, its own chunk.
export const isRedraft = (year) => REDRAFT_YEARS.includes(String(year));
// One before the classes we graded (2026 on): no We-Draft.com board, its
// players from `historical` (the file's players), and today's staffs and
// stars are someone else's — none.
const pastRedraft = (year) => isRedraft(year) && !WEDRAFT_BOARD_YEARS.includes(String(year));
const loadRedraft = (year) => once(`redraft:${year}`, () => import(`./redraft/${year}.json`).then((m) => m.default || m));
// Scored in bestGame.js (shared with the weekly snapshot build).
export { bestGame };
export const maxRounds = (board) => Math.max(1, Math.min(7, Math.floor(board.filter((p) => !SPECIALISTS.includes(p.Position)).length / 32)));
// A class's rounds: what its board fills, and never past its cap (ROUND_CAPS — 2028: three).
export const classRounds = (year, board) => Math.min(ROUND_CAPS[String(year)] || 7, maxRounds(board));

const cache = {};
const once = (key, load) => {
  if (!cache[key]) cache[key] = load().catch((e) => { delete cache[key]; throw e; });
  return cache[key];
};

// The class's NFL staff fits: the sim's own per-class docs
// (compSnapshots/simFit_{year}_{pos}, utils/draftSim/simFit.js), else the
// site-wide nflFit_{pos} (every class, ~3× the size) until they're built.
// → { rows: { [playerId]: [{ a, s, GM, … }] }, staff }
const SIM_FIT_TEAMS = simFitTeams(NFL_TEAM_ABBRS);
// year null: the site-wide docs (a re-draft's players aren't a sim class).
function loadFits(year) {
  return once(`fits:${year}`, async () => {
    const own = year ? await getSiteSnapshot(`simFit_${year}_QB`) : null;
    if (own?.rows) {
      const docs = await Promise.all(SIM_POSITIONS.map((pos) => (pos === "QB" ? own : getSiteSnapshot(`simFit_${year}_${pos}`))));
      const rows = {};
      docs.forEach((d) => Object.entries(d?.rows || {}).forEach(([id, str]) => { rows[id] = decodeSimFits(str, SIM_FIT_TEAMS); }));
      return { rows, staff: own.staff || {} };
    }
    const docs = await Promise.all(SIM_POSITIONS.map((pos) => getSiteSnapshot(`nflFit_${pos}`).catch(() => null)));
    const rows = {};
    const staff = {};
    docs.forEach((d) => {
      Object.assign(rows, d?.rows || {});
      Object.entries(d?.staff || {}).forEach(([team, slots]) => { staff[team] = { ...(staff[team] || {}), ...slots }; });
    });
    return { rows, staff };
  });
}
// Just the staff names (the setup screen): the class's QB fit doc has them.
const loadFitStaff = (year) => getSiteSnapshot(`simFit_${year}_QB`)
  .then((d) => d?.staff || getSiteSnapshot("nflFit_QB").then((q) => q?.staff || {}))
  .catch(() => ({}));

// Just what the setup screen shows: order + branding + staff names.
export function loadSimSetup(year = SIM_YEAR) {
  return once(`setup:${year}`, async () => {
    // A re-draft: the real order (no comp picks), and no next year's picks to trade.
    if (isRedraft(year)) {
      const [redraft, branding, staff] = await Promise.all([
        loadRedraft(year),
        fetchNflBranding().catch(() => ({})),
        pastRedraft(year) ? {} : loadFitStaff(SIM_YEAR),
        loadDeskLines(),
      ]);
      return { year, order: redraft.order, futureOrder: [], futureYear: null, branding, staff, redraft: true };
    }
    const next = UPCOMING_DRAFTS.find((d) => Number(d.year) === Number(year) + 1);
    // (The fourth result, the desk lines, applies itself — nothing to keep.)
    const [draft, branding, staff, , future] = await Promise.all([
      fetchDraft(UPCOMING_DRAFTS.find((d) => d.year === year) || UPCOMING_DRAFTS[0]),
      fetchNflBranding().catch(() => ({})),
      loadFitStaff(year),
      loadDeskLines(),
      // Next year's picks trade too (engine FUTURE_DISCOUNT).
      next ? fetchDraft(next).then((d) => d.picks || []).catch(() => []) : [],
    ]);
    // A class with no order out yet for the year after (2028 → 2029): each
    // team's own seven picks, projected from this year's first round.
    const order = draft.picks || [];
    const futureOrder = future.length ? future : projectedNextOrder(order);
    return { year, order, futureOrder, futureYear: futureOrder.length ? Number(year) + 1 : null, branding, staff };
  });
}

// The desk's admin-edited lines and profile pictures (config/
// draftSimDesk), applied over the built-ins in analysts.js. Missing or
// unreadable → the built-ins.
export function loadDeskLines() {
  return once("deskLines", () => getDoc(doc(db, "config", "draftSimDesk"))
    .then((snap) => {
      const d = snap.exists() ? snap.data() : {};
      applyDeskLines(d.lines || {});
      applyDeskAvatars(d.avatars || {});
      applyDeskLegends(d.legends, d.otherSchools);
    })
    .catch(() => {}));
}

// Kenneth Cold's written player takes (config/draftSimAnalysis.players),
// applied to the desk. Missing or unreadable → none (he stays quiet).
export function loadPlayerTakes() {
  return once("playerTakes", () => getDoc(doc(db, "config", "draftSimAnalysis"))
    .then((snap) => { applyPlayerTakes(snap.exists() ? snap.data().players || {} : {}); })
    .catch(() => {}));
}

// A players doc's Height ("6-2", "6'2") in inches.
const inches = (h) => { const m = String(h || "").match(/^(\d)['-](\d{1,2})/); return m ? Number(m[1]) * 12 + Number(m[2]) : null; };

// The class's prospects with their official class rank (cr), plus the
// kickers and punters (SPECIALISTS — their snapshots are optional). Each
// carries `hiddenOf`: the snapshot's not-Live players at that position
// ({ [id]: { cr, F, L, … } }), for the Expanded Board.
const fromRow = (r, pos) => ({
  id: r.i, First: r.F || "", Last: r.L || "", Position: pos, School: r.s || "", Slug: r.sl, logo: r.lg || "", logoDark: r.ld, cr: r.cr ?? null,
  subPosition: r.sp || null, roles: r.ro || [], height: r.ht ?? null, weight: r.wt ?? null,
});
async function classProspects(year) {
  const fromSnapshot = (d, pos) => d.rows.map((r) => fromRow(r, pos));
  const hiddenOf = (d, pos) => Object.entries(d?.hidden || {}).map(([i, h]) => ({ ...h, i, pos }));
  const [docs, specialistDocs] = await Promise.all([
    Promise.all(SIM_POSITIONS.map((pos) => getSiteSnapshot(`class_${year}_${pos}`))),
    Promise.all(SPECIALISTS.map((pos) => getSiteSnapshot(`class_${year}_${pos}`).catch(() => null))),
  ]);
  const specialists = specialistDocs.map((d, i) => (Array.isArray(d?.rows) ? fromSnapshot(d, SPECIALISTS[i]) : []));
  const hidden = [...docs.flatMap((d, i) => hiddenOf(d, SIM_POSITIONS[i])), ...specialistDocs.flatMap((d, i) => hiddenOf(d, SPECIALISTS[i]))];
  if (docs.every((d) => Array.isArray(d?.rows))) {
    const list = [...docs.flatMap((d, i) => fromSnapshot(d, SIM_POSITIONS[i])), ...specialists.flat()];
    list.hidden = hidden;
    return list;
  }
  const lists = await Promise.all(SIM_POSITIONS.map((pos) => fetchProspects(year, pos).catch(() => [])));
  return [...lists.flat().map((p) => ({
    ...p, subPosition: p.subPosition || p.SubPositionOverride || p.SubPosition || null, roles: p.roles || p.Roles || [],
    height: p.height ?? inches(p.Height), weight: p.weight ?? (parseFloat(p.Weight) || null),
  })), ...specialists.flat()];
}

// Every team's needs: { [team]: { [NEED_KEY]: { labels, note } } }. None
// (an empty map — no team leans any way) if they can't be read. One read:
// compSnapshots/_teamNeeds, all 32 teams, kept in step with nflTeamNeeds by
// the admin's save (AdminTeamNeeds.jsx) — the 32 team docs only if it's
// missing.
async function loadNeeds() {
  const combined = await getSiteSnapshot("_teamNeeds");
  if (combined?.needs) return Object.fromEntries(Object.entries(combined.needs).map(([team, needs]) => [team, resolveNeeds(needs)]));
  const snap = await getDocs(collection(db, "nflTeamNeeds"));
  return Object.fromEntries(snap.docs.map((d) => [d.id, resolveNeeds(d.data().needs)]));
}

// Every team's stars — its Elite / Difference Maker players
// (compSnapshots/_teamStars, published from Admin → Mock Draft → Team
// Needs): { [team]: [{ n, k, t, ro? }] } (stars.js). None if unread.
async function loadStars() {
  const d = await getSiteSnapshot("_teamStars");
  return d?.stars || {};
}

// Every prospect's logoDark — LogoBlack, else LogoDark, else Logo1 — set
// before the sim renders, so no logo swaps in late. A class snapshot with
// `ld` already has it; older ones (and the fallback queries) get it from
// the schools docs, 30 names per query.
async function withDarkLogos(prospects) {
  const missing = [...new Set(prospects.filter((p) => p.logoDark == null && p.School).map((p) => p.School))];
  const bySchool = {};
  const chunks = [];
  for (let i = 0; i < missing.length; i += 30) chunks.push(missing.slice(i, i + 30));
  await Promise.all(chunks.map((c) => getDocs(query(collection(db, "schools"), where("School", "in", c)))
    .then((snap) => snap.docs.forEach((d) => {
      const s = d.data();
      bySchool[s.School] = s.LogoBlack || s.LogoDark || s.Logo1 || "";
    }))
    .catch(() => {})));
  return prospects.map((p) => ({ ...p, logoDark: p.logoDark || bySchool[p.School] || p.logo || "" }));
}

// A player's standout game this season, for Isaac: { line: "4 sacks",
// opp: "Tennessee" } or null. From his linked CFBD player's game logs
// (cfbdPlayers where wedraftPlayerId, then its games — see
// components/PlayerStatsCard.js). Cached per player for the page session.
// Every class prospect's best game this season, precomputed weekly
// (compSnapshots/simGames, scripts/buildSimGamesSnapshot.mjs): one read a
// session instead of ~20 per pick. null when it's missing or another
// season's.
const simGames = (season) => getSiteSnapshot("simGames").then((d) => (d?.rows && d.season === Number(season) ? d.rows : null));

export function loadBestGame(playerId, season) {
  return once(`game:${playerId}`, async () => {
    const rows = await simGames(season);
    if (rows) return rows[playerId] || null;
    // No snapshot: the player's own game log (two queries).
    const snap = await getDocs(query(collection(db, "cfbdPlayers"), where("wedraftPlayerId", "==", playerId), limit(1)));
    const linked = snap.docs[0];
    if (!linked || !["verified", "suggested"].includes(linked.data().mappingStatus)) return null;
    const games = await getDocs(query(collection(db, "cfbdPlayers", linked.id, "games"), orderBy("startDate", "desc"), limit(20)));
    return bestGame(games.docs.map((d) => d.data()).filter((g) => !season || g.season === Number(season)));
  });
}

// CFBD season stats by player slug: { season, bySlug: { [slug]: {
//   leaders: [{ key, title, group, v, rank, tied }] — national top-50 spots,
//   lines: { passing|rushing|receiving|defensive|…: { STAT: value } } } } }.
// The sim prospects' part comes baked into compSnapshots/simGames (weekly,
// scripts/buildSimGamesSnapshot.mjs — the one doc the sim reads for best
// games anyway); both cfbLeaders docs (~470 KB) only until it's built.
export function loadCfbStats() {
  return once("cfbStats", async () => {
    const baked = await getSiteSnapshot("simGames").catch(() => null);
    if (baked?.stats && baked.season) return { season: baked.season, bySlug: baked.stats };
    const [cur, tables] = await Promise.all([
      getDoc(doc(db, "cfbLeaders", "current")).then((s) => s.data() || null).catch(() => null),
      getDoc(doc(db, "cfbLeaders", "tables")).then((s) => s.data() || null).catch(() => null),
    ]);
    return { season: cur?.season || tables?.season || null, bySlug: cfbStatsBySlug(cur, tables) };
  });
}

export function loadSimData(year = SIM_YEAR) {
  return once(`data:${year}`, async () => {
    // Fan Influence (engine FAN_PULL): one small doc, none for a re-draft.
    const fanP = isRedraft(year) ? Promise.resolve(null) : getSiteSnapshot(simFanPullDoc(year)).then(unpackFanPull).catch(() => null);
    const [setup, chart, gradesSnap, prospectList, fitData, cfb, needs, history, stars] = await Promise.all([
      loadSimSetup(year),
      getDoc(doc(db, "config", "draftTradeChart")).then((s) => (s.exists() ? s.data().values || {} : {})).catch(() => ({})),
      getSiteSnapshot("_grades").catch(() => null),
      // An older re-draft's board is its file's players (every drafted player).
      (pastRedraft(year) ? loadRedraft(year).then((r) => Object.assign(r.players.map((p) => ({ ...p, logo: "", logoDark: null, roles: [] })), { hidden: [] })) : classProspects(year))
        .then(async (list) => Object.assign((await withDarkLogos(list)).map((p) => (p.logo ? p : { ...p, logo: p.logoDark })), { hidden: list.hidden || [] })),
      // A re-draft's (2026) board players are in today's site-wide fits.
      loadFits(isRedraft(year) ? null : year),
      loadCfbStats().catch(() => ({ season: null, bySlug: {} })),
      // A re-draft's needs are the ones it had going in (its file's).
      // (2000–2016 files carry none: today's needs — those players are long gone.)
      isRedraft(year) ? loadRedraft(year).then((r) => (r.needs ? Object.fromEntries(Object.entries(r.needs).map(([team, n]) => [team, resolveNeeds(n)])) : loadNeeds().catch(() => ({})))) : loadNeeds().catch(() => ({})),
      // Every real draft pick since 2000, for Thad Murphy (its own chunk) —
      // only the drafts before a re-draft's, so the real one isn't history yet.
      import("./draftHistory.json").then((m) => m.default || m).then((h) => (isRedraft(year) && h
        ? { ...h, years: [h.years[0], Number(year) - 1], picks: h.picks.filter((p) => p[0] < Number(year)) } : h)).catch(() => null),
      loadStars().catch(() => ({})),
      loadDeskLines(),
      loadPlayerTakes(),
    ]);
    const prospects = prospectList.filter((p) => p.id && p.Slug);
    // Team boards scale by grade spread for these classes only (engine buildTeamBoards).
    const gradeSpread = GRADE_SPREAD_CLASSES.includes(String(year));
    let grades = gradesSnap?.rows || null;
    if (!grades) {
      const avgs = await averageGradesFor(prospects.map((p) => p.id));
      grades = Object.fromEntries(Object.entries(avgs).filter(([, v]) => v != null).map(([id, v]) => [id, [v, 0]]));
    }
    const fits = {};
    const staff = { ...setup.staff };
    if (!pastRedraft(year)) {
      Object.assign(fits, fitData.rows);
      Object.entries(fitData.staff).forEach(([team, slots]) => { staff[team] = { ...(staff[team] || {}), ...slots }; });
    }
    // Warm the best-games snapshot before the first pick needs it.
    simGames(cfb.season).catch(() => null);
    const redraft = isRedraft(year) ? await loadRedraft(year) : null;
    return {
      ...setup, staff, chart, needs, history, stars: pastRedraft(year) ? {} : stars,
      // The real draft, for the desk: { [slug]: { pick, round, team } }.
      actual: redraft?.actual || null,
      // Their current ESPN NFL headshots: { [player id]: ESPN id } (simHeadshots.js).
      headshots: redraft?.headshots || null,
      // The Fun board's order ([player id], best first — the real draft and
      // hindsight mixed), the Hindsight board's (older classes only), and no trades.
      mix: redraft?.mix || null,
      // A re-draft drafting for today's needs (2000–2016), for the desk.
      todaysNeeds: !!redraft && !redraft.needs,
      hindsight: redraft?.hindsight || null,
      noTrades: !!redraft,
      // Picks that always stand ({ [team]: [player id] }).
      locks: redraft?.locks || null,
      // What each team's fans draft ({ teams, surge }) — null with none yet.
      fanPull: await fanP,
      season: cfb.season, board: buildBoard(prospects, grades, fits, cfb.bySlug, { gradeSpread }),
      // What loadExpandedBoard rebuilds the board from.
      inputs: { prospects, hidden: prospectList.hidden || [], grades, fits, stats: cfb.bySlug, gradeSpread },
    };
  });
}

// The Expanded Board: the class board plus its players hidden on the site
// (players.Live === false), each at the class rank he'd hold with him added
// (the snapshot's `hidden` placement). Free once the class snapshots carry
// their names (snapshotBuilders.js); until a rebuild, one query for the
// class's hidden players.
export function loadExpandedBoard(year = SIM_YEAR) {
  return once(`expanded:${year}`, async () => {
    const { inputs } = await loadSimData(year);
    let extra = inputs.hidden.filter((h) => h.F && h.sl).map((h) => ({ ...fromRow(h, h.pos), hidden: true }));
    if (extra.length < inputs.hidden.length) {
      const placed = Object.fromEntries(inputs.hidden.map((h) => [h.i, h]));
      const snap = await getDocs(query(collection(db, "players"), where("Eligible", "==", String(year)), where("Live", "==", false)));
      extra = await withDarkLogos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .filter((p) => p.Slug && p.Position && (SIM_POSITIONS.includes(p.Position) || SPECIALISTS.includes(p.Position)))
        .map((p) => ({
          id: p.id, First: p.First || "", Last: p.Last || "", Position: p.Position, School: p.School || "", Slug: p.Slug,
          logo: placed[p.id]?.lg || "", cr: placed[p.id]?.cr ?? null, hidden: true,
          subPosition: p.SubPositionOverride || p.SubPosition || null, roles: p.Roles || [], height: inches(p.Height), weight: parseFloat(p.Weight) || null,
        })));
    }
    const ids = new Set(inputs.prospects.map((p) => p.id));
    const prospects = [...inputs.prospects, ...extra.filter((p) => !ids.has(p.id))];
    return buildBoard(prospects, inputs.grades, inputs.fits, inputs.stats, { gradeSpread: inputs.gradeSpread });
  });
}

// A signed-in user's own grades, for "My Board": { [playerId]: 1 … 10 }
// from their mirror (users/{uid}/evaluations — one query, every class; the
// board only uses its own players'). Watchlist and other non-round grades
// are left out, so those players keep the community grade. Not cached:
// a grade saved in another tab shows up on the next visit to setup.
export async function loadMyGrades(uid) {
  const snap = await getDocs(collection(db, "users", uid, "evaluations"));
  const out = {};
  snap.docs.forEach((d) => {
    const v = GRADE_SCALE[d.data().grade];
    if (v != null) out[d.data().playerId || d.id] = v;
  });
  return out;
}

// Display names, from branding when it's loaded.
export function teamNamer(branding = {}) {
  const teamName = (abbr) => {
    const b = branding[abbr];
    return b?.Team ? `${b.City || ""} ${b.Team}`.trim() : NFL_TEAMS[abbr] || abbr;
  };
  const nickname = (abbr) => branding[abbr]?.Team || (NFL_TEAMS[abbr] || abbr).split(" ").pop();
  const city = (abbr) => branding[abbr]?.City || (NFL_TEAMS[abbr] || "").split(" ").slice(0, -1).join(" ");
  return { teamName, nickname, city };
}

// The year after's draft, before there's an order for it: every team holds
// its own pick in each of seven rounds, in this year's first-round order
// (a team's first spot), numbered straight through — fetchDraft's shape
// ([{ Pick, Round, Team, Traded }]). For trading those picks (engine
// futureOrder); the numbers are only their place.
export const PROJECTED_ROUNDS = 7;
export function projectedNextOrder(order) {
  const teams = [];
  [...(order || [])].filter((p) => p.Round === 1).sort((a, b) => a.Pick - b.Pick).forEach((p) => { if (!teams.includes(p.Team)) teams.push(p.Team); });
  return Array.from({ length: PROJECTED_ROUNDS }, (_, r) => teams.map((Team, i) => ({ Pick: r * teams.length + i + 1, Round: r + 1, Team, Traded: null }))).flat();
}
