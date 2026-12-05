// src/utils/terminalTeams.js
//
// Pure helpers for the Scouting Terminal's Teams mode
// (components/terminal/TeamView.jsx). No Firebase here — the view does the
// reads:
//   schools (whole collection, ~250 docs, once a session)  the team picker
//   cfbRosters/{CFBDTeamId}                                the roster + season stats
//   compSnapshots/_portal_{slug} (FBS only)                each player's 2027
//       fate (r returning, a added, p in portal, t transferred, n NFL Draft,
//       x out of eligibility — server/portal/public.js), his role, years of
//       eligibility left, the 2027 signees, and the Portal Sim's needs (0..3)
//   schedule26 (Home == / Away == school)                  results + record
//   cfbLeaders/teams (one doc, FBS)                        team stat ranks
//
// Roster Outlook (per position group): bodies, who's leaving (and why),
// starters back, production back (share of the group's season production
// from players who stay), who's coming in (transfers + signees) and an
// opening level — the Portal Sim's need when the team has one, else a
// heuristic from production leaving and returning numbers.

// ── Teams ──
export const darkLogo = (s) => s?.LogoDark || s?.LogoBlack || s?.Logo1 || "";

// The picker's conference: an FBS school's Conference (Independent when
// blank); anything else by its division (FCS, D2, JUCO…).
export function confLabel(s) {
  if (s?.Division === "FBS") return s.Conference || "Independent";
  return s?.Division || "Other";
}

export const CONF_ORDER = ["ACC", "Big 10", "Big 12", "SEC", "Pac 12", "Independent", "AAC", "CUSA", "MAC", "Mountain West", "Sun Belt", "FCS"];
const confRank = (c) => { const i = CONF_ORDER.indexOf(c); return i < 0 ? CONF_ORDER.length : i; };

// schools docs → picker teams (only those with a CFBD roster id), by name.
export function teamsFromSchools(docs) {
  return (docs || [])
    .filter((s) => s && s.School && s.CFBDTeamId != null && s.CFBDTeamId !== "")
    .map((s) => ({
      school: s.School, conf: confLabel(s), fbs: s.Division === "FBS", teamId: String(s.CFBDTeamId),
      logo: darkLogo(s), c1: s.Color1 || "", c2: s.Color2 || "", mascot: s.Mascot || "", state: s.State || "", city: s.City || "",
    }))
    .sort((a, b) => a.school.localeCompare(b.school));
}

export const conferencesOf = (teams) => [...new Set((teams || []).map((t) => t.conf))].sort((a, b) => confRank(a) - confRank(b) || a.localeCompare(b));

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
export function searchTeams(teams, text, conf = "") {
  const q = norm(text);
  return (teams || []).filter((t) => (!conf || t.conf === conf) && (!q || norm(t.school).includes(q) || norm(t.mascot).includes(q)))
    .sort((a, b) => (q ? (norm(b.school).startsWith(q) - norm(a.school).startsWith(q)) : 0) || a.school.localeCompare(b.school));
}

// ── Players ──
// CFBD class year: 1-4 (5+ = grad), or a recruiting-class year for a
// newly added freshman.
export const classOf = (yr) => (yr == null || yr === "" ? "" : yr > 1000 ? "FR" : ["", "FR", "SO", "JR", "SR"][yr] || "GR");
export const classRank = (yr) => (yr == null || yr === "" ? 99 : yr > 1000 ? 0.5 : Number(yr));
export const heightOf = (ht) => (ht ? `${Math.floor(ht / 12)}-${ht % 12}` : "");

// ── Eligibility (user, 2026-12-05: five seasons, not four) ──
// A player gets five seasons — his recruiting class through class + 4 — so
// he's out after SEASON when this is his fifth (or later). Seasons played
// count the larger of CFBD's class year and the years since his recruiting
// class (rc), so a redshirt CFBD still lists as a junior counts right.
export const ELIG_SEASONS = 5;
export const SEASON = 2026;
export function seasonsPlayed(row, season = SEASON) {
  const yr = Number(row?.yr);
  const rc = Number(row?.rc) || (yr > 1000 ? yr : 0);
  const byYr = yr > 0 && yr < 1000 ? yr : yr > 1000 ? season - yr + 1 : 0;
  const byRc = rc ? season - rc + 1 : 0;
  const n = Math.max(byYr, byRc);
  return n > 0 ? n : null;
}
// Seasons left after this one (0 = out of eligibility) | null when unknown.
export const eligLeft = (row, season = SEASON) => { const n = seasonsPlayed(row, season); return n == null ? null : Math.max(0, ELIG_SEASONS - n); };
export const outOfElig = (row, season = SEASON) => eligLeft(row, season) === 0;

// ── Live portal ──
// The team's _portal_{slug} doc is a snapshot from the last rebuild; the
// live sources say who's in the portal now:
//   config/portalManual entries  { pid (CFBD id), n, from, to, st u|c|w }
//   _portal_board entries        { id (CFBD id, often ""), n, from, to, st }
//   players with InPortal        We-Draft players (PortalOriginalSchool, Slug)
// → Map(roster row id → { f: "p" | "t" | "r", o }) for this roster: "p" in
// the portal, "t" committed elsewhere (o = where), "r" withdrew.
const keyName = (s) => norm(String(s || "").replace(/[.,]/g, " ").replace(/\s+(jr|sr|ii|iii|iv|v)\s*$/i, ""));
const sameSchool = (a, b) => { const x = norm(a); const y = norm(b); return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x)); };
export function liveFates(rows, school, { manual, board, wdInPortal } = {}) {
  const out = new Map();
  const byId = new Map(); const byName = new Map(); const bySlug = new Map();
  (rows || []).forEach((r) => {
    byId.set(String(r.id), r);
    if (r.slug) bySlug.set(r.slug, r);
    const k = keyName(`${r.first || ""} ${r.last || ""}`);
    if (k) byName.set(k, byName.has(k) ? null : r); // two of a name: no name match
  });
  const fateOf = (e) => {
    if (e.st === "w") return { f: "r", o: "" };
    if (e.st === "c" && e.to) return sameSchool(e.to, school) ? null : { f: "t", o: e.to };
    return { f: "p", o: "" };
  };
  const find = (e) => (e.pid && byId.get(String(e.pid))) || (e.id && byId.get(String(e.id)))
    || (sameSchool(e.from, school) ? byName.get(keyName(e.n)) || null : null);
  // Lowest precedence first; later sources overwrite.
  (board || []).forEach((e) => { const r = find(e); const f = r && fateOf(e); if (f) out.set(String(r.id), f); });
  Object.values(manual || {}).forEach((e) => {
    const r = find(e);
    if (!r) return;
    const had = out.get(String(r.id));
    if (had?.f === "t" && e.st === "u") return; // the board already has him committed
    const f = fateOf(e);
    if (f) out.set(String(r.id), f);
  });
  (wdInPortal || []).forEach((p) => {
    if (!sameSchool(p.PortalOriginalSchool || p.School, school)) return;
    const r = (p.Slug && bySlug.get(p.Slug)) || byName.get(keyName(`${p.First || ""} ${p.Last || ""}`));
    if (!r) return;
    const had = out.get(String(r.id));
    if (had?.f !== "t") out.set(String(r.id), { f: "p", o: "" });
  });
  return out;
}
// A row's fate after the live portal: it moves r / p / t (never x or n —
// out of eligibility and declared stay put).
export const withLive = (fate, lv) => (lv && (!fate || ["r", "p", "t"].includes(fate)) ? lv.f : fate || "r");

// Position groups, in display order.
export const GROUPS = [
  ["QB", "Quarterbacks"], ["RB", "Running Backs"], ["WR", "Wide Receivers"], ["TE", "Tight Ends"], ["OL", "Offensive Line"],
  ["DL", "Defensive Line"], ["EDGE", "Edge"], ["LB", "Linebackers"], ["DB", "Defensive Backs"], ["ST", "Specialists"], ["ATH", "Athletes"],
];
export const GROUP_KEYS = GROUPS.map(([k]) => k);
export const OFFENSE = ["QB", "RB", "WR", "TE", "OL"];
export const DEFENSE = ["DL", "EDGE", "LB", "DB"];

const POS_GROUP = {
  QB: "QB", RB: "RB", FB: "RB", HB: "RB", WR: "WR", TE: "TE",
  OL: "OL", OT: "OL", OG: "OL", G: "OL", T: "OL", C: "OL", IOL: "OL",
  DL: "DL", DT: "DL", NT: "DL", IDL: "DL", DE: "EDGE", EDGE: "EDGE",
  LB: "LB", OLB: "LB", ILB: "LB", MLB: "LB",
  DB: "DB", CB: "DB", S: "DB", FS: "DB", SS: "DB", SAF: "DB",
  K: "ST", PK: "ST", P: "ST", LS: "ST",
};
export const groupOfPos = (pos) => POS_GROUP[String(pos || "").toUpperCase()] || "ATH";

// A roster row's group — the Portal Sim's position (it splits CFBD's "DL"
// into DL / EDGE) when there is one, else CFBD's.
export const groupOfRow = (row, portalRow) => groupOfPos(portalRow?.pos || row?.pos);

// Fates (server/portal/public.js).
export const LEAVING = ["x", "n", "p", "t"];
export const FATE_LABEL = { x: "Out of eligibility", n: "NFL Draft", p: "In the portal", t: "Transferred", a: "Transfer in", r: "" };
export const FATE_SHORT = { x: "Final year", n: "Declared", p: "Portal", t: "Transferred", a: "New", r: "" };

const num = (v) => Number(v) || 0;
// One number for a player's season production in his group — what
// "production back" shares are made of.
export function productionOf(group, s) {
  if (!s) return 0;
  const ps = s.passing || {}; const ru = s.rushing || {}; const re = s.receiving || {};
  const d = s.defensive || {}; const it = s.interceptions || {};
  switch (group) {
    case "QB": return num(ps.YDS) + num(ru.YDS) + 20 * (num(ps.TD) + num(ru.TD));
    case "RB": case "WR": case "TE": case "ATH":
      return num(ru.YDS) + num(re.YDS) + 20 * (num(ru.TD) + num(re.TD));
    case "DL": case "EDGE": case "LB": case "DB":
      return num(d.TOT) + 2 * num(d.TFL) + 3 * num(d.SACKS) + 4 * num(it.INT) + 2 * num(d.PD);
    case "ST": return num(s.kicking?.PTS) + num(s.punting?.NO);
    default: return 0; // OL: no individual stats
  }
}

// Sorts for the roster list.
export const ROSTER_SORTS = {
  no: (a, b) => (a.no ?? 999) - (b.no ?? 999) || a.last.localeCompare(b.last),
  name: (a, b) => String(a.last).localeCompare(String(b.last)) || String(a.first).localeCompare(String(b.first)),
  yr: (a, b) => classRank(b.yr) - classRank(a.yr) || String(a.last).localeCompare(String(b.last)),
  stars: (a, b) => (b.stars || 0) - (a.stars || 0) || (b.rating || 0) - (a.rating || 0),
  prod: (a, b) => (b._prod || 0) - (a._prod || 0) || (b.stars || 0) - (a.stars || 0),
};

// ── Roster Outlook ──
// Typical room sizes (scholarship-era two-deep plus development).
export const ROOM_SIZE = { QB: 4, RB: 5, WR: 9, TE: 5, OL: 15, DL: 8, EDGE: 6, LB: 8, DB: 14, ST: 3 };
// Opening levels, 3 (most room) … 0.
export const OPENING = [
  [3, "Thin", "#ff7a6b"],
  [2, "Light", "#ffa94d"],
  [1, "Some depth", "#f2d15c"],
  [0, "Deep", "#5ee0a0"],
];
export const openingOf = (v) => OPENING.find(([n]) => (v || 0) >= n - 0.5) || OPENING[3];

// Heuristic level when the Portal Sim has no read on the team (FCS).
export function heuristicOpening({ prodLeaving, returning, group }) {
  const room = ROOM_SIZE[group];
  if (!room) return 0;
  let lvl = prodLeaving == null ? 0 : prodLeaving >= 0.5 ? 3 : prodLeaving >= 0.3 ? 2 : prodLeaving >= 0.15 ? 1 : 0;
  const depth = returning / room;
  if (depth < 0.6) lvl = Math.max(lvl, 2);
  else if (depth < 0.85) lvl = Math.max(lvl, 1);
  return lvl;
}

// rows: cfbRosters players; portal: compSnapshots/_portal_{slug} data or null.
// → [{ group, label, total, leaving: { x, n, p, t, all }, seniors,
//      starters, startersBack, prodShareBack (0..1 | null), arrivals: [...],
//      signees: [...], need (0..3), needSource: "sim" | "roster", wants }]
// live: liveFates(...) (optional) — today's portal moves over the snapshot.
export function buildOutlook(rows, portal, live) {
  const byId = new Map((portal?.roster || []).map((r) => [String(r.id), r]));
  const seen = new Set();
  const out = Object.fromEntries(GROUP_KEYS.map((g) => [g, {
    group: g, label: GROUPS.find(([k]) => k === g)[1], total: 0, leaving: { x: 0, n: 0, p: 0, t: 0, all: 0 }, seniors: 0,
    starters: 0, startersBack: 0, prodAll: 0, prodBack: 0, arrivals: [], signees: [], need: 0, needSource: portal ? "sim" : "roster", wants: [],
  }]));
  (rows || []).forEach((row) => {
    const pr = byId.get(String(row.id));
    seen.add(String(row.id));
    const g = out[groupOfRow(row, pr)];
    g.total += 1;
    const last = outOfElig(row);
    if (last) g.seniors += 1;
    // Leaving: the portal doc's fate (else, no doc, out of eligibility after
    // this season), then today's portal.
    const fate = withLive(pr?.f || (portal ? "r" : last ? "x" : "r"), live?.get(String(row.id)));
    const leaves = LEAVING.includes(fate);
    if (leaves) { g.leaving[fate] += 1; g.leaving.all += 1; }
    if (pr?.role === "starter") { g.starters += 1; if (!leaves) g.startersBack += 1; }
    const p = productionOf(g.group, row.s);
    g.prodAll += p;
    if (!leaves) g.prodBack += p;
  });
  // Portal rows not on the CFBD roster: departures CFBD already dropped,
  // and transfers in.
  (portal?.roster || []).forEach((pr) => {
    if (seen.has(String(pr.id))) return;
    const g = out[groupOfPos(pr.pos)];
    if (pr.f === "a") { g.arrivals.push(pr); return; }
    if (LEAVING.includes(pr.f)) { g.total += 1; g.leaving[pr.f] += 1; g.leaving.all += 1; if (pr.role === "starter") g.starters += 1; }
  });
  // Arrivals already on the CFBD roster (synced after the move).
  (portal?.roster || []).forEach((pr) => { if (pr.f === "a" && seen.has(String(pr.id))) out[groupOfPos(pr.pos)].arrivals.push(pr); });
  (portal?.signees || []).forEach((s) => { out[groupOfPos(s.pos)].signees.push(s); });
  (portal?.wants || []).forEach((w) => { const g = out[groupOfPos(w.pos)]; if (g) g.wants.push(w); });
  return GROUP_KEYS.map((k) => out[k]).filter((g) => g.total || g.arrivals.length || g.signees.length).map((g) => {
    const prodShareBack = g.prodAll > 0 ? g.prodBack / g.prodAll : null;
    const returning = g.total - g.leaving.all;
    const simNeed = portal?.needs && portal.needs[g.group === "ST" ? "K" : g.group];
    const need = portal && simNeed != null && g.group !== "ST"
      ? Number(simNeed) || 0
      : heuristicOpening({ prodLeaving: prodShareBack == null ? null : 1 - prodShareBack, returning, group: g.group });
    const { prodAll, prodBack, ...rest } = g;
    return { ...rest, returning, prodShareBack, need, needSource: portal && simNeed != null && g.group !== "ST" ? "sim" : "roster" };
  });
}

// ── Schedule ──
const gameMs = (g) => {
  if (g?.Date?.toDate) return g.Date.toDate().getTime();
  if (g?.Date) { const t = new Date(g.Date).getTime(); if (!Number.isNaN(t)) return t; }
  return 0;
};
export const hasScore = (g) => g && g.HomeScore != null && g.AwayScore != null && g.HomeScore !== "" && g.AwayScore !== "";

// schedule26 docs (both queries, may overlap) → sorted, de-duplicated games
// from the school's side.
export function teamGames(docs, school) {
  const seen = new Set();
  return (docs || []).filter((g) => { const k = g.id || g.Slug; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((g) => {
      const home = g.Home === school;
      const scored = hasScore(g);
      const pts = scored ? Number(home ? g.HomeScore : g.AwayScore) : null;
      const opp = scored ? Number(home ? g.AwayScore : g.HomeScore) : null;
      return {
        id: g.id || g.Slug, week: g.Week || "", ms: gameMs(g), home, neutral: !!g.Neutral, opponent: home ? g.Away : g.Home,
        oppRank: (home ? g.AwayRank : g.HomeRank) || null, pts, opp, result: !scored ? "" : pts > opp ? "W" : pts < opp ? "L" : "T",
        time: g.Time || "", channel: g.Channel || "",
      };
    })
    .sort((a, b) => a.ms - b.ms);
}

export function recordOf(games) {
  let w = 0; let l = 0; let t = 0;
  (games || []).forEach((g) => { if (g.result === "W") w += 1; else if (g.result === "L") l += 1; else if (g.result === "T") t += 1; });
  if (!w && !l && !t) return "";
  return t ? `${w}-${l}-${t}` : `${w}-${l}`;
}
