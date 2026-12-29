// src/utils/draftSim/weeklyUdfa.js
//
// The Weekly Mock's UDFA classes (user, 2026-12-29): once a week's mock is
// published, the Draft Sim's UDFA Frenzy (udfa.js) runs on it with every
// team on the CPU, and each team's signings go on its own mock page
// (/mocks/{team}, pages/WeeklyTeamMock.jsx) as one graphic. The 2027 mock
// only: it's the one that drafts all seven rounds. Saved on the week:
// weeklyMocks/{id}.udfa = { seed, picksKey, teams: { [TEAM]: [{ id, First,
// Last, Position, School, Slug, logo (for dark backgrounds), amount }] } },
// biggest deal first. Made by AdminWeeklyMock.jsx on publish, and again by
// "Update team pages" when a pick changed teams or players (picksKey).
import { initSim, makePick } from "./engine";
import { initUdfa, finishUdfa, udfaClass } from "./udfa";
import { WEEKLY_VARIANCE } from "./weeklyMock";

export const WEEKLY_UDFA_YEARS = ["2027"];
export const hasWeeklyUdfa = (year) => WEEKLY_UDFA_YEARS.includes(String(year));

// The most one team signs at a position, so a published class reads like a
// real one (the CPU alone gave a team 11 linebackers).
export const WEEKLY_UDFA_CAPS = { QB: 1, RB: 2, WR: 3, TE: 2, OL: 4, DL: 3, EDGE: 3, LB: 3, DB: 4, K: 1, P: 1 };

// Who each pick was and who made it, as one short string: a week whose key
// still matches keeps its classes (a note edit doesn't redraw them).
export function udfaPicksKey(picks) {
  const text = [...(picks || [])].sort((a, b) => a.overall - b.overall).map((p) => `${p.overall}:${p.owner}:${p.player?.id || ""}`).join("|");
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// data: loadSimData's; picks: the week's picks as published (weeklyMocks
// picks). The draft is replayed pick by pick, so each team bids with the
// needs its own class left it, then the frenzy runs start to finish.
export function runWeeklyUdfa(data, picks, { seed = Date.now(), teams } = {}) {
  const at = Object.fromEntries((picks || []).map((p) => [p.overall, p]));
  const rounds = Math.max(1, ...(picks || []).map((p) => p.round || 1));
  let s = initSim({
    order: data.order, board: data.board, chart: data.chart, staff: data.staff, needs: data.needs, userTeams: [], rounds, seed,
    variance: WEEKLY_VARIANCE, noTrades: true,
  });
  s = { ...s, picks: s.picks.map((p) => ({ ...p, owner: at[p.overall]?.owner || p.owner })) };
  s.picks.forEach((p, i) => {
    const id = at[p.overall]?.player?.id;
    const r = id && s.byId[id] && !s.taken[id] ? makePick({ ...s, idx: i }, id) : null;
    if (r?.event) s = r.state;
  });
  // Every drafted player is off the board, even one whose pick number isn't in today's order.
  s = { ...s, done: true, taken: { ...s.taken, ...Object.fromEntries((picks || []).filter((p) => p.player?.id).map((p) => [p.player.id, true])) } };
  const end = finishUdfa(initUdfa(s, { teams, userTeams: [], seed: (seed | 0) + 17, posCaps: WEEKLY_UDFA_CAPS }));
  return {
    seed: seed | 0,
    picksKey: udfaPicksKey(picks),
    teams: Object.fromEntries(teams.map((team) => [team, udfaClass(end, team).map(({ id, amount }) => {
      const p = s.byId[id];
      return { id, First: p.First || "", Last: p.Last || "", Position: p.Position || "", School: p.School || "", Slug: p.Slug || "", logo: p.logoDark || p.logo || "", amount };
    })])),
  };
}

// One team's class for its page; never a player the week's mock drafted
// (the picks can be a moment ahead of the classes after an edit).
export function teamUdfaClass(week, team) {
  if (!hasWeeklyUdfa(week?.year)) return [];
  const drafted = new Set((week.picks || []).map((p) => p.player?.id).filter(Boolean));
  return (week.udfa?.teams?.[team] || []).filter((p) => !drafted.has(p.id));
}
