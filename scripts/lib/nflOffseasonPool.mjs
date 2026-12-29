// scripts/lib/nflOffseasonPool.mjs
//
// The NFL Offseason Sim's player pool for any offseason, built from nflverse
// (Over The Cap's contracts + rosters + snap counts). Shared by
// scripts/buildNflOffseasonPool.mjs (this year's pool → Firestore) and
// scripts/backtestNflOffseason.mjs (past offseasons, scored against what
// really happened). ADMIN ONLY data — see the builder's header.
//
// buildPool(src, { season }) → { doc, players } for the offseason after
// `season`:
//   - each rostered player's contract IN FORCE at the end of `season`
//     (the current season: OTC's active deals; a past one: the latest deal
//     signed by then, preferring his team at the time),
//   - accrued seasons (acc) → exclusive-rights (≤2) / restricted (3) FAs,
//   - the market: veteran deals SIGNED in the last three league years, as a
//     share of that year's cap, × the offseason's cap — so old deals signed
//     under a smaller cap don't drag asks down,
//   - the franchise tag the CBA way: the top five cap numbers at the
//     position in each of the last five league years, as cap shares,
//     averaged, × the offseason's cap,
//   - RFA tender amounts (OTC's one-year RFA deals that offseason, or the
//     latest scaled by cap growth).
// outcomesOf(src, players, season) → what each expiring player really did.
import fs from "node:fs";
import path from "node:path";
import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";

const NFLVERSE = "https://github.com/nflverse/nflverse-data/releases/download";

// ── Downloads (cached for 12 hours) ────────────────────────────────────
export function makeLoader(cache) {
  fs.mkdirSync(cache, { recursive: true });
  const download = async (url, file) => {
    const dest = path.join(cache, file);
    if (fs.existsSync(dest) && Date.now() - fs.statSync(dest).mtimeMs < 12 * 3600e3) return dest;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
    return dest;
  };
  const big = (_, v) => (typeof v === "bigint" ? Number(v) : v);
  const parquet = async (release, file) => {
    const f = await download(`${NFLVERSE}/${release}/${file}`, file);
    return JSON.parse(JSON.stringify(await parquetReadObjects({ file: await asyncBufferFromFile(f), compressors }), big));
  };
  const memo = new Map();
  const once = (k, fn) => { if (!memo.has(k)) memo.set(k, fn()); return memo.get(k); };
  return {
    contracts: () => once("contracts", () => parquet("contracts", "historical_contracts.parquet")),
    roster: (s) => once(`roster${s}`, () => parquet("rosters", `roster_${s}.parquet`)),
    snaps: (s) => once(`snaps${s}`, () => parquet("snap_counts", `snap_counts_${s}.parquet`).catch(() => [])),
    draftPicks: () => once("draftPicks", () => parquet("draft_picks", "draft_picks.parquet").catch(() => [])),
    games: () => once("games", () => download("https://github.com/nflverse/nfldata/raw/master/data/games.csv", "games.csv").then((f) => fs.readFileSync(f, "utf8"))),
  };
}
// Everything one season's pool needs.
export async function loadSources(loader, season) {
  const [contracts, roster, snapsNow, snapsPrev, gamesCsv] = await Promise.all([
    loader.contracts(), loader.roster(season), loader.snaps(season), loader.snaps(season - 1), loader.games(),
  ]);
  return { contracts, roster, snapsNow, snapsPrev, gamesCsv };
}

// ── Teams, positions ───────────────────────────────────────────────────
const TEAM = { LA: "LAR", OAK: "LV", SD: "LAC", STL: "LAR", JAC: "JAX" };
export const teamOf = (t) => TEAM[t] || t;
// OTC writes teams as nicknames ("Eagles") or codes ("PIT/MIA" after a trade).
const NICK = {
  Cardinals: "ARI", Falcons: "ATL", Ravens: "BAL", Bills: "BUF", Panthers: "CAR", Bears: "CHI", Bengals: "CIN", Browns: "CLE",
  Cowboys: "DAL", Broncos: "DEN", Lions: "DET", Packers: "GB", Texans: "HOU", Colts: "IND", Jaguars: "JAX", Chiefs: "KC",
  Raiders: "LV", Chargers: "LAC", Rams: "LAR", Dolphins: "MIA", Vikings: "MIN", Patriots: "NE", Saints: "NO", Giants: "NYG",
  Jets: "NYJ", Eagles: "PHI", Steelers: "PIT", "49ers": "SF", Seahawks: "SEA", Buccaneers: "TB", Titans: "TEN",
  Commanders: "WAS", Redskins: "WAS", "Football Team": "WAS",
};
export const otcTeam = (t) => { const s = String(t || "").split("/")[0].trim(); return NICK[s] || teamOf(s); };
export const POS = {
  QB: "QB", RB: "RB", FB: "RB", HB: "RB", WR: "WR", TE: "TE",
  LT: "OT", RT: "OT", T: "OT", OT: "OT", LG: "IOL", RG: "IOL", C: "IOL", G: "IOL", OG: "IOL", OL: "IOL",
  IDL: "IDL", DT: "IDL", NT: "IDL", DL: "IDL", ED: "EDGE", DE: "EDGE", EDGE: "EDGE", OLB: "EDGE",
  LB: "LB", ILB: "LB", MLB: "LB", CB: "CB", DB: "CB", S: "S", FS: "S", SS: "S", SAF: "S",
  K: "K", PK: "K", P: "P", LS: "LS",
};
const SPEC = new Set(["K", "P", "LS"]);
const SATURATED = new Set(["OT", "IOL", "LB", "S"]);
const ON_ROSTER = new Set(["ACT", "RES", "INA", "EXE", "DEV", "TRC", "TRT", "TRD"]);
// The deals that make the free-agent market: what players signed AS free
// agents (OTC's "UFA" — with a new club or back with their own once the
// market opened — and the tags), not extensions signed while under
// contract, rookie deals, practice squad, in-season street signings or
// RFA/ERFA tenders. The sim ranks each free agent against his own class,
// so the two line up: the class's best gets what classes' best got.
const MARKET_TYPES = new Set(["UFA", "Franchise", "Transition"]);
export const nameKey = (n) => String(n || "").toLowerCase().replace(/[^a-z\s]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, "").replace(/\s+/g, " ").trim();
const r1 = (n) => Math.round(n * 10) / 10;
const r3 = (n) => Math.round(n * 1000) / 1000;

// The league's cap by year (announced), else read off OTC's APY ÷ cap share.
const CAP = { 2018: 177.2, 2019: 188.2, 2020: 198.2, 2021: 182.5, 2022: 208.2, 2023: 224.8, 2024: 255.4, 2025: 279.2 };
// RFA tender amounts by league year: right of first refusal, 2nd-round,
// 1st-round ($M). (2026's 1st-round: the usual 2.29× the ROFR.)
const TENDERS = { 2023: [2.627, 4.304, 6.005], 2024: [2.985, 4.89, 6.791], 2025: [3.263, 5.346, 7.458], 2026: [3.52, 5.767, 8.047] };
export function capByYear(contracts) {
  const by = {};
  contracts.forEach((c) => { if (c.apy > 2 && c.apy_cap_pct > 0) (by[c.year_signed] ||= []).push(c.apy / c.apy_cap_pct); });
  const out = { ...CAP };
  Object.entries(by).forEach(([y, l]) => { if (!out[y] && l.length >= 50) { l.sort((a, b) => a - b); out[y] = r1(l[l.length >> 1]); } });
  return out;
}

function csvRows(text) {
  const [head, ...lines] = text.trim().split(/\r?\n/);
  const cols = head.split(",");
  return lines.map((l) => { const v = l.split(","); return Object.fromEntries(cols.map((c, i) => [c, v[i]])); });
}
function snapRoles(rows) {
  const by = {};
  const teamGames = {};
  rows.forEach((r) => {
    if (r.game_type !== "REG") return;
    const t = teamOf(r.team);
    (teamGames[t] ||= new Set()).add(r.game_id);
    const pct = Math.max(r.offense_pct || 0, r.defense_pct || 0);
    const o = (by[r.pfr_player_id] ||= { g: 0, sum: 0, st: 0, team: t });
    if (pct > 0) { o.g += 1; o.sum += pct; }
    if ((r.st_snaps || 0) > 0) o.st += 1;
    o.team = t;
  });
  return { by, teamGames: Object.fromEntries(Object.entries(teamGames).map(([t, s]) => [t, s.size])) };
}

// One history per player, deduped (a traded deal shows once per club).
function historyOf(c) {
  const seen = new Set();
  return (c.contract_history || []).filter((h) => {
    const k = `${h.year_signed}|${h.yrs}|${Math.round((h.total || 0) * 100)}|${h.contract_type}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
// A contract row's type, from the player's history.
const typeOfRow = (c) => (c.contract_history || []).find((h) => h.year_signed === c.year_signed && h.yrs === c.years && Math.abs((h.total || 0) - (c.value || 0)) < 0.02)?.contract_type
  || (c.draft_year && c.year_signed === c.draft_year ? "Drafted" : "Other");

// ── The pool ───────────────────────────────────────────────────────────
// season = the season just played; current = it's today's (use OTC's active
// flags); grades = { "namekey|TEAM": "Elite" | … } (We-Draft's admin grades,
// today's pool only); capNext = the coming league year's cap (projection
// for a future one).
export const COLS = ["id", "n", "pos", "team", "age", "r", "role", "g", "apy", "yrs", "end", "cap", "dead", "base", "left", "gtd", "rk", "dr", "exp", "espn", "st", "acc", "sh"];
export function buildPool(src, { season, current = false, grades = {}, capNext = null }) {
  const OFFSEASON = season + 1;
  const caps = capByYear(src.contracts);
  const capO = capNext || caps[OFFSEASON];
  if (!capO) throw new Error(`no cap for ${OFFSEASON} — pass capNext`);

  // Records.
  const teams = {};
  csvRows(src.gamesCsv).forEach((g) => {
    if (Number(g.season) !== season || g.game_type !== "REG" || g.result === "" || g.result == null) return;
    const res = Number(g.result);
    const home = teamOf(g.home_team), away = teamOf(g.away_team);
    [home, away].forEach((t) => { teams[t] ||= { w: 0, l: 0, t: 0 }; });
    if (res > 0) { teams[home].w += 1; teams[away].l += 1; } else if (res < 0) { teams[away].w += 1; teams[home].l += 1; } else { teams[home].t += 1; teams[away].t += 1; }
  });

  // Roster at season's end (latest row per player).
  const onTeam = new Map();
  src.roster.forEach((r) => {
    if (!r.gsis_id) return;
    const o = onTeam.get(r.gsis_id);
    if (!o || (r.week || 0) >= (o.week || 0)) onTeam.set(r.gsis_id, r);
  });
  const byName = new Map();
  onTeam.forEach((r) => { const k = nameKey(r.full_name); byName.set(k, byName.has(k) ? null : r); });

  // Contracts, grouped by player.
  const groups = new Map();
  src.contracts.forEach((c) => { const k = c.gsis_id || `otc:${c.otc_id}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); });

  // ── The market: veteran deals signed in the last three league years, by
  //    position, as cap shares.
  const shares = {};
  const histories = new Map();
  groups.forEach((list) => {
    const c = list[0];
    const pos = POS[c.position];
    const h = historyOf(c);
    histories.set(c.otc_id, h);
    if (!pos) return;
    h.forEach((e) => {
      const y = Number(e.year_signed);
      if (y < season - 2 || y > season || !caps[y] || !(e.apy > 0)) return;
      if (!MARKET_TYPES.has(e.contract_type)) return;
      (shares[pos] ||= []).push(e.apy / caps[y]);
    });
  });
  const market = {};
  Object.entries(shares).forEach(([pos, l]) => {
    const s = l.sort((a, b) => a - b);
    market[pos] = Array.from({ length: 21 }, (_, i) => r3(capO * s[Math.min(s.length - 1, Math.round((i / 20) * (s.length - 1)))]));
  });

  // ── The franchise tag: top-5 cap numbers at the position, five years.
  //    (Tackles and guards share the offensive-line tag.)
  const tagPos = (p) => (p === "OT" || p === "IOL" ? "OL" : p);
  const capNums = {}; // year → tagPos → [cap numbers]
  groups.forEach((list) => {
    const pos = POS[list[0].position];
    if (!pos) return;
    // Each year, the cap number of the deal in force then (the latest signed
    // by that year that covers it — not a superseded deal's old schedule).
    const sorted = list.slice().sort((a, b) => b.year_signed - a.year_signed);
    for (let y = season - 4; y <= season; y += 1) {
      for (const c of sorted) {
        if (Number(c.year_signed) > y) continue;
        const sh = (c.season_history || []).find((s) => Number(s.year) === y);
        if (sh) { if (sh.cap_number > 0) ((capNums[y] ||= {})[tagPos(pos)] ||= []).push(sh.cap_number); break; }
      }
    }
  });
  const tags = {};
  ["QB", "RB", "WR", "TE", "OT", "IOL", "IDL", "EDGE", "LB", "CB", "S", "K", "P", "LS"].forEach((pos) => {
    const tp = tagPos(pos);
    const yrs = Object.keys(capNums).filter((y) => caps[y] && capNums[y][tp]?.length >= 5);
    if (!yrs.length) return;
    const avg = yrs.reduce((n, y) => {
      const top = capNums[y][tp].sort((a, b) => b - a).slice(0, 5);
      return n + top.reduce((a, b) => a + b, 0) / 5 / caps[y];
    }, 0) / yrs.length;
    tags[pos] = r3(avg * capO);
  });
  // K and P share one tag.
  if (tags.K && tags.P) tags.K = tags.P = Math.max(tags.K, tags.P);

  // ── RFA tenders: [right of first refusal, 2nd-round, 1st-round] — the
  //    league's amounts (too few one-year RFA deals in OTC's data to read
  //    them off), the latest grown with the cap for a year not set yet.
  const known = Object.keys(TENDERS).map(Number).filter((y) => y <= OFFSEASON).sort((a, b) => b - a)[0];
  const tenders = TENDERS[OFFSEASON] || TENDERS[known].map((v) => r3((v * capO) / (caps[known] || capO)));

  // ── Each rostered player's contract at season's end.
  const nowRoles = snapRoles(src.snapsNow);
  const prevRoles = snapRoles(src.snapsPrev);
  const roleOf = (roles, pfr, team) => {
    const o = roles.by[pfr];
    if (!o) return null;
    const tg = roles.teamGames[o.team] || roles.teamGames[team] || 17;
    return { share: o.g ? o.sum / o.g : 0, g: o.g, st: o.st, avail: Math.min(1, o.g / Math.max(1, tg)) };
  };
  const chosen = [];
  groups.forEach((list) => {
    const c0 = list[0];
    const r = (c0.gsis_id && onTeam.get(c0.gsis_id)) || byName.get(nameKey(c0.player));
    if (!r || !ON_ROSTER.has(r.status)) return;
    const team = teamOf(r.team);
    let cands = list.filter((c) => Number(c.year_signed) <= season && Number(c.year_signed) + Number(c.years) - 1 >= season);
    if (current) { const act = cands.filter((c) => c.is_active); if (act.length) cands = act; }
    if (!cands.length) return;
    cands.sort((a, b) => (otcTeam(b.team) === team) - (otcTeam(a.team) === team) || b.year_signed - a.year_signed || (b.value || 0) - (a.value || 0));
    chosen.push({ c: cands[0], r, team });
  });
  // The market's view of each deal: its cap share against the position's.
  const vetShares = {};
  chosen.forEach(({ c }) => {
    const pos = POS[c.position];
    if (!pos || typeOfRow(c) === "Drafted" || !(c.apy > 0) || !caps[c.year_signed]) return;
    (vetShares[pos] ||= []).push(c.apy / caps[c.year_signed]);
  });
  const pctile = {};
  Object.entries(vetShares).forEach(([pos, l]) => {
    const s = l.sort((a, b) => a - b);
    pctile[pos] = (share) => { let lo = 0; while (lo < s.length && s[lo] < share) lo += 1; return s.length > 1 ? lo / (s.length - 1) : 0.5; };
  });
  // (Veterans are graded by role; rookies by stars.)
  const ADMIN_RATING = {
    Elite: 95, "Difference Maker": 89, "Quality Starter": 82, "Average Starter": 74, "Quality Depth": 64, Depth: 55,
    "5-Star": 80, "4-Star": 72, "3-Star": 64, "2-Star": 56, "Practice Squad": 50,
  };

  const rows = [];
  const players = [];
  const unknownGrades = new Set();
  chosen.forEach(({ c, r, team }) => {
    const pos = POS[c.position] || POS[r.depth_chart_position] || POS[r.position];
    if (!pos) return;
    let end = Number(c.year_signed) + Number(c.years) - 1;
    // season_history is the player's whole CAREER (every deal), not this
    // contract's: next year's row is this deal's only for today's pool. For
    // a past season it's what really happened after — his next deal — so
    // it's used only where it can't be a new contract.
    const career = (c.season_history || []).filter((s) => /^\d+$/.test(s.year));
    const nextRow = career.find((s) => Number(s.year) === OFFSEASON && otcTeam(s.team) === team);
    const newDeals = (histories.get(c.otc_id) || []).filter((e) => Number(e.year_signed) === OFFSEASON);
    // A first-rounder's fifth-year option: his rookie deal ends this season
    // but his club holds next year (OTC shows it only as next year's cap
    // row) — not a free agent. (A past one extended or tagged instead: an
    // extension still means the option was in hand; a tag or new deal, not.)
    const rookie = typeOfRow(c) === "Drafted";
    const option = rookie && Number(c.draft_round) === 1 && Number(c.years) === 4 && end === season && nextRow
      && (current || !newDeals.some((e) => e.contract_type !== "Extension"));
    if (option) end = OFFSEASON;
    let next, dead, left;
    if (current) {
      const hist = career.filter((s) => Number(s.year) >= OFFSEASON && Number(s.year) <= Math.max(end, OFFSEASON + 5) && otcTeam(s.team) === team);
      next = nextRow;
      dead = next ? hist.reduce((s, h) => s + (h.prorated_bonus || 0), 0) + (next.guaranteed_salary || 0) : 0;
      left = hist.length;
    } else {
      // A past season: next year's row only while this deal still runs (or
      // void years on an expiring one he didn't re-sign); dead money from
      // next year's proration × the years left.
      const stillHis = end > season && nextRow && !newDeals.some((e) => otcTeam(e.team) === team && e.contract_type !== "Practice");
      const voids = end === season && nextRow && !newDeals.some((e) => otcTeam(e.team) === team);
      next = stillHis || voids || option ? nextRow : end > season ? { cap_number: c.apy || 0, base_salary: c.apy || 0 } : null;
      dead = next && end > season ? (next.prorated_bonus || 0) * (end - season) + (next.guaranteed_salary || 0) : 0;
      left = Math.max(0, end - season);
    }
    const birth = r.birth_date || c.date_of_birth;
    const age = birth ? r1((new Date(`${OFFSEASON}-09-01`) - new Date(birth)) / (365.25 * 864e5)) : null;

    const now = roleOf(nowRoles, r.pfr_id, team);
    const prev = roleOf(prevRoles, r.pfr_id, team);
    let role = now ? now.share * Math.min(1, now.avail + 0.15) : 0;
    let g = now?.g || 0;
    if ((r.status === "RES" || !now || now.avail < 0.65) && prev && 0.9 * prev.share * Math.min(1, prev.avail + 0.15) > role) {
      role = 0.9 * prev.share * Math.min(1, prev.avail + 0.15);
      g = Math.max(g, prev.g);
    }
    if (SPEC.has(pos)) role = now && now.st >= 3 ? 1 : prev && prev.st >= 6 ? 0.8 : 0;

    const share = caps[c.year_signed] ? (c.apy || 0) / caps[c.year_signed] : 0;
    const dr = Number(c.draft_round) || 0, dOverall = Number(c.draft_overall) || 0;
    const pedigree = !dr ? 48 : dr === 1 ? (dOverall <= 10 ? 82 : 76) : dr === 2 ? 70 : dr === 3 ? 64 : dr <= 5 ? 57 : 52;
    const roleScore = 45 + 50 * Math.min(1, role);
    let rating;
    if (SPEC.has(pos)) rating = 50 + 40 * (pctile[pos] ? pctile[pos](share) : 0.5) * (role ? 1 : 0.7);
    else if (rookie) rating = 0.65 * roleScore + 0.35 * pedigree;
    else {
      const mw = SATURATED.has(pos) ? 0.68 : 0.5;
      rating = (1 - mw) * roleScore + mw * (45 + 50 * (pctile[pos] ? pctile[pos](share) : 0.5));
    }
    const admin = grades[`${nameKey(r.full_name).replace(/\s/g, "")}|${team}`];
    if (ADMIN_RATING[admin] != null) rating = 0.7 * ADMIN_RATING[admin] + 0.3 * rating;
    else if (admin) unknownGrades.add(admin);

    const exp = Number(r.years_exp) || 0;
    const row = [
      r.gsis_id, r.full_name, pos, team, age, Math.round(rating), r3(Math.min(1, role)), g,
      r3(c.apy || 0), c.years, end,
      r3(next?.cap_number || 0), r3(dead), r3(next?.base_salary || 0),
      left, r3(c.guaranteed || 0), rookie ? 1 : 0, dr ? dOverall || dr * 32 : 0,
      exp, r.espn_id ? Number(r.espn_id) : null, r.status,
      // Accrued seasons once this one's done (years_exp counts the ones before it).
      exp + 1,
      // His deal's share of the cap the year it was signed.
      Math.round(share * 1e5) / 1e5,
    ];
    rows.push(row);
    players.push({ row, otc: c.otc_id, option: !!option });
  });

  if (unknownGrades.size) console.warn(`unmapped We-Draft grades (ignored): ${[...unknownGrades].join(", ")}`);
  const bad = rows.filter((row) => !Number.isFinite(row[COLS.indexOf("r")]));
  if (bad.length) throw new Error(`${bad.length} players without a rating (e.g. ${bad[0][1]}) — not writing a broken pool`);
  const doc = {
    season: OFFSEASON, played: season, asOf: new Date().toISOString().slice(0, 10),
    cap: capO, cols: COLS, rows, teams, market, tags, tenders,
  };
  return { doc, players, histories, caps };
}

// ── What really happened ───────────────────────────────────────────────
// For every player whose deal ran out with `season`: his first deal of the
// next league year (practice-squad deals aside), or none (unsigned/retired).
// { [gsis]: { type, team, apy, yrs, gtd (share), same } }
export function outcomesOf(pool) {
  const { doc, players, histories } = pool;
  const OFF = doc.played + 1;
  const iEnd = COLS.indexOf("end"), iTeam = COLS.indexOf("team"), iId = COLS.indexOf("id");
  const out = {};
  players.forEach(({ row, otc }) => {
    if (row[iEnd] !== doc.played) return;
    const h = (histories.get(otc) || []).filter((e) => Number(e.year_signed) === OFF && e.contract_type !== "Practice");
    const e = h[0];
    if (!e) { out[row[iId]] = { type: "none" }; return; }
    const team = otcTeam(e.team);
    out[row[iId]] = { type: e.contract_type, team, apy: e.apy, yrs: e.yrs, gtd: e.total ? Math.min(1, (e.guarantees || 0) / e.total) : 0, same: team === row[iTeam] };
  });
  return out;
}
