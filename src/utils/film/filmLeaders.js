// src/utils/film/filmLeaders.js
//
// Who has the most film in a season (user, 2026-11-29 — Ice Cold Cut-Ups
// recommends players with lots of 2026 film, AdminYouTubeGraphics.jsx):
// per We-Draft player, the plays tagged to him in that season's games, their
// total length (his trim) and how many opponents they come from.
import { allPlays, listGames, playsForGames } from "./data";
import { cfbdTeam } from "./schedule";

export const seasonOfGame = (g) => String(g?.season || String(g?.date || "").slice(0, 4) || "");

// Pure: plays + games (by id) → { [playerId]: { plays, secs, opps, games, seasons: { [season]: plays } } }.
// A play's opponent: the side of its game that isn't his team (tag.team);
// not knowable → the matchup itself counts as one.
export function tallyFilm(plays, gamesById) {
  const acc = {};
  plays.forEach((p) => {
    const g = gamesById[p.gameId];
    Object.entries(p.players || {}).forEach(([key, tg]) => {
      if (!key.startsWith("wd_")) return;
      const id = key.slice(3);
      const a = acc[id] || (acc[id] = { plays: 0, secs: 0, oppSet: new Set(), gameSet: new Set(), seasons: {} });
      const season = seasonOfGame(g) || "?";
      a.seasons[season] = (a.seasons[season] || 0) + 1;
      a.gameSet.add(String(g?.cfbdGameId || p.gameId));
      const inT = tg?.trim?.in ?? p.in;
      const outT = tg?.trim?.out ?? p.out;
      a.plays += 1;
      a.secs += Math.max(0, (Number(outT) || 0) - (Number(inT) || 0));
      const mine = String(cfbdTeam(tg?.team || "")).toLowerCase();
      const o = cfbdTeam(g?.offense || "");
      const d = cfbdTeam(g?.defense || "");
      const opp = mine && String(o).toLowerCase() === mine ? d : mine && String(d).toLowerCase() === mine ? o : "";
      a.oppSet.add(String(opp || `game:${g?.cfbdGameId || p.gameId}`).toLowerCase());
    });
  });
  return Object.fromEntries(Object.entries(acc).map(([id, a]) => [id, { plays: a.plays, secs: a.secs, opps: a.oppSet.size, games: a.gameSet.size, seasons: a.seasons }]));
}

// Every play in the library, read once per visit (the Film Manager's Progress tab).
export async function allFilm() {
  const [games, plays] = await Promise.all([listGames(), allPlays()]);
  return { games, plays, tally: tallyFilm(plays, Object.fromEntries(games.map((g) => [g.id, g]))) };
}
let allCache = null;
export const allFilmOnce = (fresh = false) => {
  if (!allCache || fresh) allCache = allFilm().catch((e) => { allCache = null; throw e; });
  return allCache;
};

// The season's tallies, read once per visit (all its games' plays).
const cache = {};
export function filmLeaders(season) {
  if (!cache[season]) {
    cache[season] = (async () => {
      const games = (await listGames()).filter((g) => seasonOfGame(g) === String(season));
      const plays = games.length ? await playsForGames(games.map((g) => g.id)) : [];
      return tallyFilm(plays, Object.fromEntries(games.map((g) => [g.id, g])));
    })().catch((e) => { delete cache[season]; throw e; });
  }
  return cache[season];
}
