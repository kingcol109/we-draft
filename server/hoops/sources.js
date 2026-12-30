// server/hoops/sources.js — where We-Draft Hoops players come from.
//
// Every source comes back in one shape (a "candidate": the fields a
// hoopsPlayers doc holds), so the admin's Add Players screen treats them alike:
//   ncaa  ESPN men's college rosters (headshots, class) + CBBD recruiting
//         (exact position, stars) — CBBD is collegefootballdata's sister API,
//         same key and same monthly pool of calls as football
//   nbl   ESPN's Australian NBL rosters
//   E, U  EuroLeague and EuroCup (their own public feed; metric heights)
// Anyone else (Spain, France, Germany…) is added by hand.
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball";
const CBBD = "https://api.collegebasketballdata.com";
const EURO = "https://api-live.euroleague.net";
const LEAGUES = { ncaa: "mens-college-basketball", nbl: "nbl" };
const EURO_NAMES = { E: "EuroLeague", U: "EuroCup" };

// The season by the year it ends in (2026-27 = 2027).
const seasonNow = (d = new Date()) => d.getUTCFullYear() + (d.getUTCMonth() >= 6 ? 1 : 0);

function publicError(status, message) {
  const e = new Error(message);
  e.status = status; e.publicMessage = message;
  return e;
}
async function getJson(url, headers) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { headers, signal: ctl.signal });
    if (!r.ok) throw new Error(`${r.status} from ${new URL(url).hostname}${new URL(url).pathname}`);
    return await r.json();
  } catch (e) {
    console.error("hoops source:", e.message);
    throw publicError(502, `Couldn't reach ${new URL(url).hostname}. Try again in a minute.`);
  } finally { clearTimeout(t); }
}
const cbbd = (path) => getJson(CBBD + path, { Authorization: `Bearer ${process.env.CFBD_API_KEY}` });

// Lists that don't change within a day, kept while the function is warm.
const memo = new Map();
function cached(key, ms, load) {
  const hit = memo.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = load();
  memo.set(key, { until: Date.now() + ms, value });
  value.catch(() => memo.delete(key));
  return value;
}
const HOUR = 3600e3;

const POSITION_MAP = { PG: ["PG"], SG: ["SG"], CG: ["PG", "SG"], SF: ["SF"], PF: ["PF"], C: ["C"], WF: ["SG", "SF"] };
const positionsFrom = (abbr) => POSITION_MAP[String(abbr || "").toUpperCase()] || [];
const groupFrom = (p) => { const c = String(p || "").trim()[0]?.toUpperCase(); return ["G", "F", "C"].includes(c) ? c : ""; };
const hex = (c) => (/^[0-9a-f]{6}$/i.test(c || "") ? `#${c}` : "");
const nameKey = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");
const cmToIn = (cm) => (cm > 100 ? Math.round((cm / 2.54) * 2) / 2 : null);
const kgToLb = (kg) => (kg > 40 ? Math.round(kg * 2.20462) : null);
// "NDIAYE, ELI" → { First: "Eli", Last: "Ndiaye" }
const titleCase = (s) => String(s || "").toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
function euroName(name) {
  const [last, first = ""] = String(name || "").split(",").map((x) => titleCase(x.trim()));
  return { First: first, Last: last };
}

const espnTeam = (t) => ({
  id: String(t.id), name: t.location || t.displayName, full: t.displayName,
  logo: t.logos?.[0]?.href || t.logo || "", logoDark: t.logos?.find((l) => l.rel?.includes("dark"))?.href || "",
  color1: hex(t.color), color2: hex(t.alternateColor),
});

// Teams of one source: [{ id, name, full, logo, logoDark, color1, color2, country? }]
function teams(source) {
  if (LEAGUES[source]) {
    return cached(`teams_${source}`, 12 * HOUR, async () => {
      const j = await getJson(`${ESPN}/${LEAGUES[source]}/teams?limit=500`);
      return j.sports[0].leagues[0].teams.map((x) => espnTeam(x.team))
        .map((t) => (source === "ncaa" ? t : { ...t, name: t.full })).sort((a, b) => a.name.localeCompare(b.name));
    });
  }
  if (EURO_NAMES[source]) {
    return cached(`teams_${source}`, 12 * HOUR, async () => {
      const j = await getJson(`${EURO}/v2/competitions/${source}/seasons/${source}${seasonNow() - 1}/clubs`);
      return j.data.map((c) => ({ id: c.code, name: c.clubPermanentName || c.name, full: c.name, logo: c.images?.crest || "", logoDark: "", color1: "", color2: "", country: c.country?.name || "" }))
        .sort((a, b) => a.name.localeCompare(b.name));
    });
  }
  return Promise.reject(publicError(400, "Unknown league."));
}

const teamFields = (t) => ({ School: t.name, SchoolLogo: t.logo, SchoolLogoDark: t.logoDark, Color1: t.color1, Color2: t.color2, TeamId: t.id });

async function espnRoster(source, team) {
  const [j, recruits] = await Promise.all([
    getJson(`${ESPN}/${LEAGUES[source]}/teams/${encodeURIComponent(team.id)}/roster`),
    source === "ncaa" ? cbbdName(team.id).then((n) => (n ? cbbd(`/recruiting/players?team=${encodeURIComponent(n)}`) : [])).catch(() => []) : [],
  ]);
  const byName = Object.fromEntries(recruits.map((r) => [nameKey(r.name), r]));
  return (j.athletes || []).map((a) => {
    const r = byName[nameKey(a.displayName)];
    return {
      Source: source, SourceId: String(a.id), EspnId: String(a.id),
      First: a.firstName || "", Last: a.lastName || "",
      Positions: r ? positionsFrom(r.position) : positionsFrom(a.position?.abbreviation),
      PosGroup: groupFrom(a.position?.abbreviation),
      Height: a.height || null, Weight: a.weight || null, Jersey: a.jersey || "",
      Class: source === "ncaa" ? a.experience?.displayValue || "" : "",
      Birthday: a.dateOfBirth ? a.dateOfBirth.slice(0, 10) : "",
      Hometown: [a.birthPlace?.city, a.birthPlace?.state].filter(Boolean).join(", "), Country: a.birthPlace?.country || "",
      Headshot: a.headshot?.href || "",
      League: source === "ncaa" ? "NCAA" : "NBL", International: source !== "ncaa",
      RecruitRank: r?.ranking || null, RecruitStars: r?.stars || null, RecruitYear: r?.year || null,
      HighSchool: r?.school || "",
      ...teamFields(team),
    };
  });
}

async function euroRoster(source, team) {
  const j = await getJson(`${EURO}/v2/competitions/${source}/seasons/${source}${seasonNow() - 1}/clubs/${encodeURIComponent(team.id)}/people?personType=J`);
  const rows = Array.isArray(j) ? j : j.data || [];
  const seen = new Set();
  return rows.filter((x) => x.active && !seen.has(x.person.code) && seen.add(x.person.code)).map((x) => ({
    Source: source, SourceId: x.person.code, EuroCode: x.person.code,
    ...euroName(x.person.name),
    Positions: positionsFrom(x.positionName === "Center" ? "C" : ""), PosGroup: groupFrom(x.positionName),
    Height: cmToIn(x.person.height), Weight: kgToLb(x.person.weight), Jersey: x.dorsal || "",
    Class: "", Birthday: x.person.birthDate ? x.person.birthDate.slice(0, 10) : "",
    Hometown: "", Country: x.person.country?.name || "",
    Headshot: x.images?.headshot || "", League: EURO_NAMES[source], International: true,
    ...teamFields(team),
  }));
}

async function roster(source, teamId) {
  const team = (await teams(source)).find((t) => t.id === String(teamId));
  if (!team) throw publicError(404, "That team isn't in this league.");
  const players = LEAGUES[source] ? await espnRoster(source, team) : await euroRoster(source, team);
  return { team, players: players.sort((a, b) => a.Last.localeCompare(b.Last)) };
}

// ESPN team id → CBBD's name for the school (what its queries take).
const cbbdTeams = () => cached("cbbdTeams", 24 * HOUR, () => cbbd(`/teams?season=${seasonNow()}`));
const cbbdName = async (espnId) => (await cbbdTeams()).find((t) => String(t.sourceId) === String(espnId))?.school || "";

// A recruiting class's top players, matched to the roster of the college
// each signed with once one is added (enrich).
async function recruits(year) {
  const [rows, all, espn] = await Promise.all([
    cached(`recruits_${year}`, 6 * HOUR, () => cbbd(`/recruiting/players?year=${year}`)), cbbdTeams(), teams("ncaa"),
  ]);
  return rows.filter((r) => r.ranking).sort((a, b) => a.ranking - b.ranking).slice(0, 150).map((r) => {
    const [First, ...rest] = String(r.name || "").split(" ");
    const espnId = all.find((t) => t.id === r.committedTo?.id)?.sourceId;
    const team = espn.find((t) => t.id === String(espnId));
    return {
      Source: "recruit", SourceId: String(r.id), First, Last: rest.join(" "),
      Positions: positionsFrom(r.position), PosGroup: groupFrom(r.position) || (/F$/.test(r.position || "") ? "F" : /G$/.test(r.position || "") ? "G" : ""),
      Height: r.heightInches || null, Weight: r.weightPounds || null, Jersey: "", Class: "",
      Birthday: "", Hometown: [r.hometown?.city, r.hometown?.state].filter(Boolean).join(", "), Country: r.hometown?.country || "",
      Headshot: "", League: "NCAA", International: false, HighSchool: r.school || "",
      RecruitRank: r.ranking, RecruitStars: r.stars || null, RecruitYear: r.year,
      ...(team ? teamFields(team) : { School: r.committedTo?.name || "", SchoolLogo: "", SchoolLogoDark: "", Color1: "", Color2: "", TeamId: "" }),
    };
  });
}

// A recruit about to be added: his roster entry when his college has him
// (headshot, class, ids — what stats need), with the recruiting facts kept.
async function enrich(c) {
  if (c.Source !== "recruit" || !c.TeamId) return c;
  const { players } = await roster("ncaa", c.TeamId);
  const hit = players.find((p) => nameKey(p.First + p.Last) === nameKey(c.First + c.Last));
  if (!hit) return c;
  const known = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== "" && v != null && !(Array.isArray(v) && !v.length)));
  return { ...hit, ...known, Source: hit.Source, SourceId: hit.SourceId, Height: hit.Height || c.Height, Weight: hit.Weight || c.Weight };
}

// Every college player by name.
async function search(term) {
  const [rows, all, espn] = await Promise.all([
    cbbd(`/player/search?searchTerm=${encodeURIComponent(term)}&season=${seasonNow()}`), cbbdTeams(), teams("ncaa"),
  ]);
  return rows.slice(0, 40).map((r) => {
    const espnId = all.find((t) => t.id === r.teamId || t.school === r.team)?.sourceId;
    return { id: String(r.sourceId || r.id), name: r.name, position: r.position || "", team: espn.find((t) => t.id === String(espnId)) || null, school: r.team || "" };
  }).filter((r) => r.team);
}

// ── Season stats, per game ──
const r1 = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : null);
const pct = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? r1(n) : null; };
function cbbdStats(s) {
  const g = s.games || 0;
  if (!g) return null;
  const per = (n) => r1((n || 0) / g);
  return {
    season: s.season, league: "NCAA", team: s.team, games: g, starts: s.starts ?? null, min: per(s.minutes), pts: per(s.points),
    reb: per(s.rebounds?.total), ast: per(s.assists), stl: per(s.steals), blk: per(s.blocks), to: per(s.turnovers),
    fg: pct(s.fieldGoals?.pct), tp: pct(s.threePointFieldGoals?.pct), ft: pct(s.freeThrows?.pct), tpa: per(s.threePointFieldGoals?.attempted),
    efg: pct(s.effectiveFieldGoalPct), ts: s.trueShootingPct != null ? r1(s.trueShootingPct * (s.trueShootingPct <= 2 ? 100 : 1)) : null, usg: pct(s.usage),
    ortg: pct(s.offensiveRating), drtg: pct(s.defensiveRating), ws: s.winShares?.total ?? null,
  };
}
function euroStats(s, source) {
  if (!s.gamesPlayed) return null;
  return {
    season: seasonNow(), league: EURO_NAMES[source], team: s.player.team?.name || "", games: s.gamesPlayed, starts: s.gamesStarted ?? null,
    min: r1(s.minutesPlayed), pts: r1(s.pointsScored), reb: r1(s.totalRebounds), ast: r1(s.assists), stl: r1(s.steals), blk: r1(s.blocks), to: r1(s.turnovers),
    fg: s.twoPointersAttempted + s.threePointersAttempted > 0 ? r1(((s.twoPointersMade + s.threePointersMade) / (s.twoPointersAttempted + s.threePointersAttempted)) * 100) : null,
    tp: pct(s.threePointersPercentage), ft: pct(s.freeThrowsPercentage), tpa: r1(s.threePointersAttempted), pir: r1(s.pir),
  };
}
// { [playerDocId]: stats } for hoopsPlayers rows; one call per college team,
// one per European league. NBL and hand-added players have no stats source.
async function statsFor(players) {
  const out = {};
  const failed = [];
  const byTeam = {};
  players.filter((p) => p.Source === "ncaa" && p.EspnId && p.TeamId).forEach((p) => { (byTeam[p.TeamId] ||= []).push(p); });
  const jobs = Object.entries(byTeam).map(([teamId, list]) => async () => {
    const name = await cbbdName(teamId);
    if (!name) return;
    const rows = await cbbd(`/stats/player/season?season=${seasonNow()}&team=${encodeURIComponent(name)}`);
    list.forEach((p) => {
      const row = rows.find((r) => String(r.athleteSourceId) === p.EspnId);
      const s = row && cbbdStats(row);
      if (s) out[p.id] = s;
    });
  });
  ["E", "U"].forEach((src) => {
    const list = players.filter((p) => p.Source === src && p.EuroCode);
    if (list.length) jobs.push(async () => {
      const j = await getJson(`${EURO}/v3/competitions/${src}/statistics/players/traditional?SeasonMode=Single&SeasonCode=${src}${seasonNow() - 1}&limit=600`);
      list.forEach((p) => {
        const row = (j.players || []).find((r) => r.player?.code === p.EuroCode);
        const s = row && euroStats(row, src);
        if (s) out[p.id] = s;
      });
    });
  });
  // Four at a time: quick, without leaning on anyone's API.
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job().catch((e) => failed.push(e.publicMessage || e.message));
  }));
  return { stats: out, failed };
}

// The NBA standings (ESPN doesn't let browsers read them directly).
const standings = () => cached("standings", HOUR / 6, async () => {
  const j = await getJson("https://site.api.espn.com/apis/v2/sports/basketball/nba/standings");
  const rows = (j.children || []).flatMap((c) => (c.standings?.entries || []).map((e) => {
    const stat = (n) => e.stats?.find((s) => s.name === n || s.type === n)?.value;
    return { abbr: e.team.abbreviation, conf: c.abbreviation, wins: stat("wins") || 0, losses: stat("losses") || 0, pct: stat("winPercent") || 0, seed: stat("playoffSeed") || 15 };
  }));
  if (rows.length !== 30) throw publicError(502, "The NBA standings came back incomplete. Try again in a minute.");
  return rows;
});

// A team's finished games, newest first (the evaluation form's Game Notes).
async function games(source, teamId) {
  if (!LEAGUES[source]) return [];
  const j = await getJson(`${ESPN}/${LEAGUES[source]}/teams/${encodeURIComponent(teamId)}/schedule`);
  return (j.events || []).filter((e) => e.competitions?.[0]?.status?.type?.completed).map((e) => {
    const opp = e.competitions[0].competitors.find((c) => String(c.team?.id || c.id) !== String(teamId));
    return { id: String(e.id), opponent: opp?.team?.location || opp?.team?.displayName || "Opponent", dateMs: Date.parse(e.date) || 0 };
  }).sort((a, b) => b.dateMs - a.dateMs);
}

module.exports = { teams, roster, recruits, enrich, search, statsFor, standings, games, seasonNow, publicError, nameKey, positionsFrom, groupFrom, euroName, cmToIn, cbbdStats, euroStats };
