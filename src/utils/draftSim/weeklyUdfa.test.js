import { buildBoard } from "./engine";
import { runWeeklyMock, weeklyFromSim } from "./weeklyMock";
import { runWeeklyUdfa, teamUdfaClass, udfaPicksKey, WEEKLY_UDFA_CAPS } from "./weeklyUdfa";
import { UDFA_BUDGET, MAX_SIGNINGS } from "./udfa";

const TEAMS = Array.from({ length: 32 }, (_, i) => `T${String(i).padStart(2, "0")}`);
const POS = ["QB", "WR", "EDGE", "OL", "DB", "RB", "LB", "DL", "TE", "OL", "DB", "WR"];
const order = [1, 2, 3, 4, 5, 6, 7].flatMap((round) => TEAMS.map((t, i) => ({ Pick: (round - 1) * 32 + i + 1, Round: round, Team: t })));
const prospects = Array.from({ length: 600 }, (_, i) => ({ id: `p${String(i).padStart(3, "0")}`, First: "F", Last: `L${i}`, Position: POS[i % POS.length], School: "S", Slug: `s${i}`, logoDark: "dark.png" }));
const grades = Object.fromEntries(prospects.map((p, i) => [p.id, [1 + i * 0.015, 5]]));
const data = { year: "2027", order, board: buildBoard(prospects, grades), needs: Object.fromEntries(TEAMS.map((t) => [t, { WR: { labels: ["Upgrade Needed"] } }])) };
const picks = weeklyFromSim(runWeeklyMock(data, { seed: 5, rounds: 7, trades: "off" }), "2027").picks;

test("UDFA classes from a week's picks: nobody drafted, nobody twice, inside the budget", () => {
  // An edit after the sim: two teams swap first-rounders, and a pick is a player the CPU passed on.
  const left = prospects.find((p) => !picks.some((x) => x.player.id === p.id));
  const edited = picks.map((p) => (p.overall === 1 ? { ...p, owner: "T05" } : p.overall === 200 ? { ...p, player: left } : p));
  const out = runWeeklyUdfa(data, edited, { seed: 9, teams: TEAMS });
  const drafted = new Set(edited.map((p) => p.player.id));
  const all = TEAMS.flatMap((t) => out.teams[t]);
  expect(all.length).toBeGreaterThan(280);
  expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
  expect(all.some((p) => drafted.has(p.id))).toBe(false);
  TEAMS.forEach((t) => {
    const mine = out.teams[t];
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.length).toBeLessThanOrEqual(MAX_SIGNINGS);
    Object.entries(WEEKLY_UDFA_CAPS).forEach(([pos, cap]) => expect(mine.filter((p) => p.Position === pos).length).toBeLessThanOrEqual(cap));
    expect(mine.reduce((n, p) => n + p.amount, 0)).toBeLessThanOrEqual(UDFA_BUDGET);
    expect(mine.map((p) => p.amount)).toEqual([...mine.map((p) => p.amount)].sort((a, b) => b - a));
  });
  // The same seed and picks: the same classes. Nothing Firestore would refuse.
  expect(runWeeklyUdfa(data, edited, { seed: 9, teams: TEAMS })).toEqual(out);
  expect(JSON.parse(JSON.stringify(out))).toEqual(out);
});

test("the key changes with a pick's team or player, not its note", () => {
  const key = udfaPicksKey(picks);
  expect(udfaPicksKey(picks.map((p) => ({ ...p, note: "new" })))).toBe(key);
  expect(udfaPicksKey(picks.map((p, i) => (i ? p : { ...p, owner: "T31" })))).not.toBe(key);
  expect(udfaPicksKey(picks.map((p, i) => (i ? p : { ...p, player: { id: "zz" } })))).not.toBe(key);
});

test("a page shows none for another class or an older week, and drops a player since drafted", () => {
  const udfa = { teams: { NYJ: [{ id: "a" }, { id: "b" }] } };
  expect(teamUdfaClass({ year: "2027", picks: [{ player: { id: "a" } }], udfa }, "NYJ")).toEqual([{ id: "b" }]);
  expect(teamUdfaClass({ year: "2028", picks: [], udfa }, "NYJ")).toEqual([]);
  expect(teamUdfaClass({ year: "2027", picks: [] }, "NYJ")).toEqual([]);
  expect(teamUdfaClass(null, "NYJ")).toEqual([]);
});
