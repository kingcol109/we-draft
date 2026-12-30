// src/hoops/lib/simData.js — the Hoops draft on football's Draft Sim.
//
// The engine (utils/draftSim/engine.js), the broadcast and the results are
// football's; this turns the NBA's teams, the drawn order and the Hoops board
// into the `data` they read. `hoops: true` is what those components check for
// the few things that differ: no staffs or team needs (so no War Room), no
// ads, nothing saved or counted.
import { GROUPS, GROUP_NAMES, GROUP_POSITIONS, NBA_TEAMS, ORANGE, ageOf, gradeLook, heightText, mainGroup, matchesPosition, positionText } from "./constants";
import { mulberry32 } from "./draftOrder";
import { PICK_VALUES } from "./sim";
import { deskReact, gradeTake, openingPosts } from "./desk";
import { groupNbaRoster, loadNbaRoster } from "./nbaRoster";

export const SIM_ORANGE = ORANGE;
export const ABBRS = NBA_TEAMS.map((t) => t.abbr);
export const SIM_BRANDING = Object.fromEntries(NBA_TEAMS.map((t) => [t.abbr, {
  City: t.city, Team: t.name, Color1: t.color, Color2: t.color2, Logo1: t.logo, LogoDark: t.logoDark,
}]));
const LEAGUE = { name: "NBA", teams: ABBRS };
// Worth 0 on the chart is a hair over it here: the engine reads 0 as missing.
const CHART = Object.fromEntries(PICK_VALUES.map((v, i) => [i + 1, v || 0.1]));

// The badge in the sim's shape (components/draftSim/gradeOf.js).
const BADGES = {
  "First Overall": { short: "NO. 1", qualifier: null, unit: "OVERALL" },
  "Top 5": { short: "TOP 5", qualifier: null, unit: null },
  Lottery: { short: "LOTTERY", qualifier: null, unit: null },
  "Late First Round": { short: "1ST", qualifier: "LATE", unit: "RD" },
  "Second Round": { short: "2ND", qualifier: null, unit: "RD" },
  UDFA: { short: "UDFA", qualifier: null, unit: null },
  Watchlist: { short: "W", qualifier: null, unit: null },
};
export const badgeOf = (grade) => {
  const look = gradeLook(grade);
  return look && { label: grade, ...BADGES[grade], bg: look.bg, fg: look.fg || "#fff", border: look.border || "rgba(255,255,255,0.28)" };
};

const seasonText = (y) => (y ? `${y - 1}-${String(y).slice(2)}` : "");
const TILES = [["pts", "PTS"], ["reb", "REB"], ["ast", "AST"], ["stl", "STL"], ["blk", "BLK"], ["fg", "FG%"], ["tp", "3P%"], ["ft", "FT%"]];

// The Hoops board (lib/board.js rankPlayers) as the sim's prospects.
export function simBoard(ranked) {
  return ranked.map((p) => {
    const g = mainGroup(p);
    const s = p.Stats;
    const height = p.Height ? heightText(p.Height) : null;
    return {
      id: p.id, First: p.First, Last: p.Last, Position: positionText(p), Positions: p.Positions || [], PosGroup: p.PosGroup || "", group: g,
      School: p.School || "", Slug: p.Slug, logo: p.SchoolLogo || "", logoDark: p.SchoolLogoDark || p.SchoolLogo || "",
      rank: p.rank, positionRank: p.posRank || null, posRankText: p.posRank ? `${g}${p.posRank}` : null,
      avg: p.com.avg ?? null, count: p.com.count || 0, badge: badgeOf(p.com.grade), ...(p.mine ? { mine: true } : null), potential: p.com.potential || null, stats: null, line: s || null,
      height, weight: p.Weight || null,
      strengths: (p.com.strengths || []).map((t) => t.term), weaknesses: (p.com.weaknesses || []).map((t) => t.term),
      card: {
        colors: { Color1: p.Color1, Color2: p.Color2, LogoDark: p.SchoolLogoDark, Logo1: p.SchoolLogo },
        path: `/hoops/player/${p.Slug}`,
        season: s ? `${seasonText(s.season)} per game` : "",
        tiles: s ? TILES.filter(([k]) => s[k] != null).map(([k, l]) => [l, Number(s[k]).toFixed(1)]) : [],
        bio: [
          height || p.Weight ? ["Height / Weight", [height, p.Weight && `${p.Weight} lbs`].filter(Boolean).join(" · ")] : null,
          p.Wingspan ? ["Wingspan", heightText(p.Wingspan)] : null,
          ageOf(p.Birthday) ? ["Age", String(ageOf(p.Birthday))] : null,
          p.Class ? ["Class", p.Class] : null,
          p.Hometown ? ["Hometown", p.Hometown] : null,
          p.com.potential ? ["Potential", p.com.potential] : null,
        ].filter(Boolean),
      },
    };
  });
}

// CPU Trades, by the setup screen's key: teams have two picks each and no needs
// to chase, so they call sooner and more often than football's do (about 5
// trades a draft on Normal, 7 on Frequent; lib/hoops.test.js).
export const HOOPS_TRADES = {
  off: { rate: 0, threshold: 1, offers: 0.5 },
  normal: { rate: 4, threshold: 0.65, offers: 0.5 },
  frequent: { rate: 14, threshold: 0.55, offers: 0.5 },
};
const VARIANCE_SCALE = { none: 0, less: 0.5, normal: 1, more: 1.6 };
const CONSIDERED = 16;
const hash = (str) => [...str].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
const draftedGroups = (state, team) => state.picks.filter((p) => p.owner === team && p.selection).map((p) => state.byId[p.selection].group);

// How the CPU teams think, for one run (seed: the run's; the engine's own
// moves on with every pick).
export function hoopsMinds(seed) {
  const views = {};
  // A team on a player against the board, -1 (much higher on him) to 1. Two
  // rolls averaged: usually close, now and then a surprise. The same all
  // draft, so the player a team trades up for is the one it takes.
  const view = (team, id) => {
    const key = `${seed}|${team}|${id}`;
    if (views[key] == null) { const rng = mulberry32(hash(key)); views[key] = rng() + rng() - 1; }
    return views[key];
  };
  return {
    // How much a team wants a player, 0 to 1: the engine's read in trades.
    likes: (state, team, p) => Math.max(0, Math.min(1, -1.3 * view(team, p.id)) - (draftedGroups(state, team).includes(p.group) ? 0.2 : 0)),
    // A CPU team's pick: the board as that team sees it, straying further down
    // the board, a little away from a group it's already drafted. No team
    // needs yet. The user's own Sim Pick is the board as it stands.
    chooser: (state, pick) => {
      const team = pick.owner;
      const scale = state.userTeams.includes(team) ? 0 : VARIANCE_SCALE[state.variance] ?? 1;
      const drafted = draftedGroups(state, team);
      let best = null;
      state.board.filter((p) => !state.taken[p.id]).slice(0, CONSIDERED).forEach((p) => {
        // A team that just moved up did it for someone it's higher on.
        const score = p.rank + view(team, p.id) * (0.9 + p.rank * 0.32) * scale * (pick.tradeUp ? 1.5 : 1) + (drafted.includes(p.group) ? 1.5 : 0);
        if (!best || score < best.score) best = { p, score };
      });
      return best?.p || null;
    },
  };
}

const simOrder = (picks) => picks.map((p) => ({ Pick: p.overall, Round: p.round, Team: p.original, Traded: p.team !== p.original ? p.team : null }));

// board: ranked Hoops players; picks, next: buildPicks' rows for this draft and
// the following one (projected off today's records); seed: the run's.
export function hoopsSimData({ year, board, picks, next = [], seed }) {
  return {
    hoops: true, league: LEAGUE, year, season: null, branding: SIM_BRANDING, board: simBoard(board), chart: CHART,
    order: simOrder(picks), futureOrder: simOrder(next), futureYear: next.length ? String(Number(year) + 1) : null, staff: {}, needs: {}, stars: {}, history: null, qbTeams: null, posRules: null,
    ...hoopsMinds(seed), gradeByValue: true,
    positions: { groups: GROUPS, names: GROUP_NAMES, subs: GROUP_POSITIONS, match: matchesPosition },
    roster: { load: loadNbaRoster, group: groupNbaRoster },
    opening: openingPosts(year), react: deskReact, gradeTake,
  };
}
export const headshotsOf = (board) => Object.fromEntries(board.map((p) => [p.id, p.Headshot || ""]));
