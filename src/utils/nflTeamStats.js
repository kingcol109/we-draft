// src/utils/nflTeamStats.js
//
// An NFL team's season from ESPN, for the Draft Sim's Roster → Stats view
// (components/draftSim/TeamStatsPanel.jsx). Two public requests per team,
// cached for the session; nothing is read from or written to Firestore.
//   …/teams/{id}/athletes/statistics  every player's stats by category, the
//                                     team's totals with league ranks, record
//   …/teams/{id}/statistics           the opponents' totals (Team vs. Opp)
// The current season; before it has games (the spring, draft season) the
// last one.
import { ESPN_TEAM_IDS } from "./nflRoster";

const SITE = "https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/teams";

const getJson = (url) => fetch(url).then((r) => {
  if (!r.ok) throw new Error(`ESPN ${r.status}`);
  return r.json();
});

// { "category.stat": { v, d, rank } } from ESPN's categories list.
export function flatStats(categories) {
  const out = {};
  (categories || []).forEach((c) => (c.stats || []).forEach((s) => {
    const key = `${c.name}.${s.name}`;
    if (!out[key]) out[key] = { v: s.value, d: s.displayValue, rank: s.rankDisplayValue || null };
  }));
  return out;
}

// ── Player tables: one a tab. Columns are [label, "category.stat", digits?].
export const STAT_TABS = [
  { key: "passing", label: "Passing", from: "passing", sort: "passing.passingYards", cols: [
    ["GP", "general.gamesPlayed"], ["CMP", "passing.completions"], ["ATT", "passing.passingAttempts"], ["CMP%", "passing.completionPct", 1],
    ["YDS", "passing.passingYards"], ["AVG", "passing.yardsPerPassAttempt", 1], ["YDS/G", "passing.passingYardsPerGame", 1], ["LNG", "passing.longPassing"],
    ["TD", "passing.passingTouchdowns"], ["INT", "passing.interceptions"], ["SACK", "passing.sacks"], ["RTG", "passing.QBRating", 1],
  ] },
  { key: "rushing", label: "Rushing", from: "rushing", sort: "rushing.rushingYards", cols: [
    ["GP", "general.gamesPlayed"], ["CAR", "rushing.rushingAttempts"], ["YDS", "rushing.rushingYards"], ["AVG", "rushing.yardsPerRushAttempt", 1],
    ["YDS/G", "rushing.rushingYardsPerGame", 1], ["LNG", "rushing.longRushing"], ["20+", "rushing.rushingBigPlays"], ["TD", "rushing.rushingTouchdowns"],
    ["FD", "rushing.rushingFirstDowns"], ["FUM", "rushing.rushingFumbles"], ["LST", "rushing.rushingFumblesLost"],
  ] },
  { key: "receiving", label: "Receiving", from: "receiving", sort: "receiving.receivingYards", cols: [
    ["GP", "general.gamesPlayed"], ["REC", "receiving.receptions"], ["TGTS", "receiving.receivingTargets"], ["YDS", "receiving.receivingYards"],
    ["AVG", "receiving.yardsPerReception", 1], ["YDS/G", "receiving.receivingYardsPerGame", 1], ["LNG", "receiving.longReception"], ["20+", "receiving.receivingBigPlays"],
    ["TD", "receiving.receivingTouchdowns"], ["YAC", "receiving.receivingYardsAfterCatch"], ["FD", "receiving.receivingFirstDowns"], ["FUM", "receiving.receivingFumbles"],
  ] },
  { key: "defense", label: "Defense", from: "defensive", sort: "defensive.totalTackles", cols: [
    ["GP", "general.gamesPlayed"], ["TOT", "defensive.totalTackles"], ["SOLO", "defensive.soloTackles"], ["AST", "defensive.assistTackles"],
    ["SACK", "defensive.sacks", 1], ["TFL", "defensive.tacklesForLoss"], ["STF", "defensive.stuffs", 1], ["PD", "defensive.passesDefended"],
    ["INT", "defensiveInterceptions.interceptions"], ["INT YDS", "defensiveInterceptions.interceptionYards"], ["INT TD", "defensiveInterceptions.interceptionTouchdowns"],
    ["FF", "general.fumblesForced"], ["FR", "general.fumblesRecovered"],
  ] },
  { key: "kicking", label: "Kicking", from: "kicking", sort: "kicking.fieldGoalsMade", cols: [
    ["GP", "general.gamesPlayed"], ["FGM", "kicking.fieldGoalsMade"], ["FGA", "kicking.fieldGoalAttempts"], ["FG%", "kicking.fieldGoalPct", 1],
    ["LNG", "kicking.longFieldGoalMade"], ["1-39", null], ["40-49", null], ["50+", null],
    ["XPM", "kicking.extraPointsMade"], ["XPA", "kicking.extraPointAttempts"], ["XP%", "kicking.extraPointPct", 1], ["PTS", "kicking.totalKickingPoints"],
  ] },
  { key: "punting", label: "Punting", from: "punting", sort: "punting.puntYards", cols: [
    ["GP", "general.gamesPlayed"], ["PUNTS", "punting.punts"], ["YDS", "punting.puntYards"], ["AVG", "punting.grossAvgPuntYards", 1],
    ["NET", "punting.netAvgPuntYards", 1], ["LNG", "punting.longPunt"], ["IN20", "punting.puntsInside20"], ["TB", "punting.touchbacks"],
    ["FC", "punting.fairCatches"], ["BLK", "punting.puntsBlocked"],
  ] },
  { key: "returns", label: "Returns", from: "returning", sort: "returning.kickReturnYards", cols: [
    ["GP", "general.gamesPlayed"], ["KR", "returning.kickReturns"], ["KR YDS", "returning.kickReturnYards"], ["KR AVG", "returning.yardsPerKickReturn", 1],
    ["KR LNG", "returning.longKickReturn"], ["KR TD", "returning.kickReturnTouchdowns"], ["PR", "returning.puntReturns"], ["PR YDS", "returning.puntReturnYards"],
    ["PR AVG", "returning.yardsPerPuntReturn", 1], ["PR LNG", "returning.longPuntReturn"], ["PR TD", "returning.puntReturnTouchdowns"], ["FC", "returning.puntReturnFairCatches"],
  ] },
];
// Field goals by distance, made-attempted, for the Kicking tab.
const FG_RANGES = { "1-39": [["1_19", "20_29", "30_39"]], "40-49": [["40_49"]], "50+": [["50"]] };
function fgCell(s, label) {
  const keys = FG_RANGES[label]?.[0];
  if (!keys) return null;
  const made = keys.reduce((n, k) => n + (s[`kicking.fieldGoalsMade${k}`]?.v || 0), 0);
  const att = keys.reduce((n, k) => n + (s[`kicking.fieldGoalAttempts${k}`]?.v || 0), 0);
  return { v: made, d: `${made}-${att}` };
}

// The value a cell shows, or null (an empty cell).
export function cellOf(s, [label, key, digits]) {
  if (!key) return fgCell(s, label);
  const x = s[key];
  if (x?.v == null) return null;
  return { v: x.v, d: digits ? Number(x.v).toFixed(digits) : Math.round(x.v).toLocaleString(), rank: x.rank };
}

// [{ id, name, pos, stats }] for a tab, most first (its sort stat).
export function playersFor(results, tab) {
  const cat = (results || []).find((r) => r.name === tab.from);
  return (cat?.leaders || []).map((l) => ({
    id: l.athlete?.id,
    name: l.athlete?.displayName || "—",
    pos: l.athlete?.position?.abbreviation || "",
    stats: flatStats(l.statistics),
  })).sort((a, b) => (b.stats[tab.sort]?.v || 0) - (a.stats[tab.sort]?.v || 0));
}

// ── Team vs. Opponents, ESPN's team stat page groups. Rows are
// [label, value(stats) → { v, d, rank? }].
const at = (key, digits) => (s) => {
  const x = s[key];
  return x?.v == null ? null : { v: x.v, d: digits != null ? Number(x.v).toFixed(digits) : Math.round(x.v).toLocaleString(), rank: x.rank };
};
const pair = (a, b, rankOf = a) => (s) => (s[a]?.v == null ? null : { d: `${Math.round(s[a].v)}-${Math.round(s[b]?.v || 0).toLocaleString()}`, rank: s[rankOf]?.rank });
const pctOf = (key) => (s) => (s[key]?.v == null ? null : { d: `${Number(s[key].v).toFixed(1)}%`, rank: s[key].rank });
const top = (s) => {
  const sec = s["miscellaneous.possessionTimeSeconds"]?.v;
  const g = s["general.gamesPlayed"]?.v;
  if (!sec || !g) return null;
  const per = Math.round(sec / g);
  return { d: `${Math.floor(per / 60)}:${String(per % 60).padStart(2, "0")}`, rank: s["miscellaneous.possessionTimeSeconds"].rank };
};
export const TEAM_GROUPS = [
  ["Scoring", [
    ["Points per game", at("scoring.totalPointsPerGame", 1)],
    ["Total points", at("scoring.totalPoints")],
    ["Touchdowns", at("scoring.totalTouchdowns")],
    ["Field goals", at("scoring.fieldGoals")],
  ]],
  ["Total offense", [
    ["Yards per game", at("passing.yardsPerGame", 1)],
    ["Total yards", at("rushing.totalYards")],
    ["Plays", at("rushing.totalOffensivePlays")],
    ["Yards per play", (s) => (s["rushing.totalYards"]?.v && s["rushing.totalOffensivePlays"]?.v ? { d: (s["rushing.totalYards"].v / s["rushing.totalOffensivePlays"].v).toFixed(1) } : null)],
  ]],
  ["Passing", [
    ["Net yards per game", at("passing.netPassingYardsPerGame", 1)],
    ["Completions-attempts", pair("passing.completions", "passing.passingAttempts")],
    ["Completion %", pctOf("passing.completionPct")],
    ["Yards per attempt", at("passing.yardsPerPassAttempt", 1)],
    ["Touchdowns", at("passing.passingTouchdowns")],
    ["Interceptions thrown", at("passing.interceptions")],
    ["Sacked-yards lost", pair("passing.sacks", "passing.sackYardsLost")],
    ["Passer rating", at("passing.QBRating", 1)],
  ]],
  ["Rushing", [
    ["Yards per game", at("rushing.rushingYardsPerGame", 1)],
    ["Attempts", at("rushing.rushingAttempts")],
    ["Yards per carry", at("rushing.yardsPerRushAttempt", 1)],
    ["Touchdowns", at("rushing.rushingTouchdowns")],
  ]],
  ["Downs", [
    ["First downs", at("miscellaneous.firstDowns")],
    ["Third down", (s) => (s["miscellaneous.thirdDownConvs"]?.v == null ? null : { d: `${Math.round(s["miscellaneous.thirdDownConvs"].v)}-${Math.round(s["miscellaneous.thirdDownAttempts"]?.v || 0)} (${Number(s["miscellaneous.thirdDownConvPct"]?.v || 0).toFixed(1)}%)`, rank: s["miscellaneous.thirdDownConvPct"]?.rank })],
    ["Fourth down", (s) => (s["miscellaneous.fourthDownConvs"]?.v == null ? null : { d: `${Math.round(s["miscellaneous.fourthDownConvs"].v)}-${Math.round(s["miscellaneous.fourthDownAttempts"]?.v || 0)}`, rank: s["miscellaneous.fourthDownConvPct"]?.rank })],
    ["Red zone TD %", pctOf("miscellaneous.redzoneTouchdownPct")],
  ]],
  ["Defense", [
    ["Sacks", at("defensive.sacks", 1)],
    ["Tackles for loss", at("defensive.tacklesForLoss")],
    ["Interceptions", at("defensiveInterceptions.interceptions")],
    ["Passes defended", at("defensive.passesDefended")],
    ["Forced fumbles", at("general.fumblesForced")],
  ]],
  ["Turnovers & penalties", [
    ["Takeaways", at("miscellaneous.totalTakeaways")],
    ["Giveaways", at("miscellaneous.totalGiveaways")],
    ["Turnover margin", (s) => (s["miscellaneous.turnOverDifferential"]?.v == null ? null : { d: `${s["miscellaneous.turnOverDifferential"].v > 0 ? "+" : ""}${s["miscellaneous.turnOverDifferential"].v}`, rank: s["miscellaneous.turnOverDifferential"].rank })],
    ["Penalties-yards", pair("miscellaneous.totalPenalties", "miscellaneous.totalPenaltyYards")],
    ["Time of possession", top],
  ]],
];

const cache = {};
async function load(id, season) {
  const q = season ? `?season=${season}` : "";
  const [players, totals] = await Promise.all([
    getJson(`${SITE}/${id}/athletes/statistics${q}`),
    getJson(`${SITE}/${id}/statistics${q}`).catch(() => null),
  ]);
  return { players, totals };
}
// → { season, record, standing, team, opp, results } (throws when ESPN fails).
export function fetchTeamSeason(abbr) {
  const id = ESPN_TEAM_IDS[abbr];
  if (!id) return Promise.reject(new Error("Unknown team"));
  if (cache[abbr]) return cache[abbr];
  cache[abbr] = (async () => {
    let { players, totals } = await load(id);
    let season = players?.season?.year || null;
    const games = (p) => flatStats(p?.teamTotals)["general.gamesPlayed"]?.v || 0;
    // No games yet this season — show the last one.
    if (!games(players) && season) {
      season -= 1;
      ({ players, totals } = await load(id, season));
    }
    const o = totals?.results?.opponent;
    return {
      season,
      record: players?.team?.recordSummary || null,
      standing: players?.team?.standingSummary || null,
      games: games(players),
      team: flatStats(players?.teamTotals),
      opp: flatStats(Array.isArray(o) ? o : o?.categories),
      results: Object.values(players?.results || {}),
    };
  })().catch((e) => { delete cache[abbr]; throw e; });
  return cache[abbr];
}
