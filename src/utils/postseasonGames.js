// src/utils/postseasonGames.js
//
// Games watched (user, 2026-12-13): the pickers list a player's finished
// games from our schedule (schedule26), which stops at the regular season. A
// conference title game, bowl or playoff game is added from
// compSnapshots/_postseason_{season} (scripts/buildFilmSchedule.js, daily) —
// the late-season games schedule26 doesn't have — once it's been played.
// Its note id is "cfbd-<game id>", the same as the Scouting Terminal's
// (utils/scoutTerminal.js gameNoteId), so a note is one game on both.
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { teamKey } from "./film/schedule";

// The college season being played (Aug–Dec) or just finished (Jan–Jul).
export const cfbSeason = (now = new Date()) => (now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1);

const cache = {};
const load = (season) => {
  if (!cache[season]) {
    cache[season] = getDoc(doc(db, "compSnapshots", `_postseason_${season}`)).then((s) => (s.exists() ? s.data().games || [] : [])).catch(() => []);
  }
  return cache[season];
};

// A school's played late-season games (school = our School name; CFBD's
// spellings matched by teamKey) → [{ id: "<cfbd id>", cfbdGameId, opponent,
// home, dateMs, pts, opp, week, postseason }], oldest first. skipIds: CFBD
// ids already listed (from schedule26).
export function playedLateGames(rows, school, skipIds = new Set()) {
  const me = teamKey(school);
  if (!me) return [];
  return (rows || [])
    .filter((g) => g.hp != null && g.ap != null && !skipIds.has(Number(g.id)) && (teamKey(g.h) === me || teamKey(g.a) === me))
    .map((g) => {
      const home = teamKey(g.h) === me;
      return {
        id: String(g.id), cfbdGameId: Number(g.id), opponent: home ? g.a : g.h, home: home && !g.n,
        dateMs: Date.parse(g.d) || 0, pts: home ? g.hp : g.ap, opp: home ? g.ap : g.hp, week: g.w ?? null, postseason: g.t === "p",
      };
    })
    .sort((a, b) => a.dateMs - b.dateMs);
}

export async function lateGamesFor(school, skipIds, season = cfbSeason()) {
  return playedLateGames(await load(season), school, skipIds);
}
