import { buildBoard, initSim, stepCpu, makePick, isUserOnClock, available } from "./engine";
import { createVideoLog, simEvents, logPicks } from "./videoLog";

const TEAMS = ["AAA", "BBB", "CCC", "DDD"];
const POS = ["QB", "WR", "EDGE", "OL", "DB", "RB", "LB", "DL", "TE"];
const order = [1, 2, 3].flatMap((round) => TEAMS.map((t, i) => ({ Pick: (round - 1) * 4 + i + 1, Round: round, Team: t })));
const prospects = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, First: "F", Last: `L${i}`, Position: POS[i % POS.length], School: "S", Slug: `s${i}` }));
const grades = Object.fromEntries(prospects.map((p, i) => [p.id, [1 + i * 0.2, 5]]));
const board = buildBoard(prospects, grades, {});

test("log: no-op before REC, times events from the SYNC, stops", () => {
  const log = createVideoLog({ config: { year: "2027" } });
  log.add("tab", { tab: "board" }, 500);
  expect(log.count).toBe(0);
  log.start(1000);
  log.add("tab", { tab: "board" }, 1600);
  log.stop(5000);
  log.add("tab", { tab: "draft" }, 6000);
  const j = log.toJSON([]);
  expect(j.events).toEqual([{ t: 0, type: "rec", state: "start" }, { t: 600, type: "tab", tab: "board" }, { t: 4000, type: "rec", state: "stop" }]);
  expect(j.config.year).toBe("2027");
});

test("simEvents: every pick once, the clock, rounds; logPicks marks the user's", () => {
  let s = initSim({ order, board, seed: 7, rounds: 3, userTeams: ["CCC"], cpuTrades: "off" });
  const all = [];
  let prev = null;
  for (let guard = 0; guard < 50 && !s.done; guard += 1) {
    all.push(...simEvents(prev, s));
    prev = s;
    s = isUserOnClock(s) ? makePick(s, available(s)[0].id).state : stepCpu(s).state;
  }
  all.push(...simEvents(prev, s));
  const picks = all.filter((e) => e.type === "pick");
  expect(picks.map((e) => e.o)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  expect(picks.filter((e) => e.user).map((e) => e.o)).toEqual([3, 7, 11]);
  expect(all.filter((e) => e.type === "round").map((e) => e.round)).toEqual([1, 2, 3]);
  expect(all.filter((e) => e.type === "clock" && e.user).map((e) => e.o)).toEqual([3, 7, 11]);
  const rows = logPicks(s);
  expect(rows).toHaveLength(12);
  expect(rows[2]).toMatchObject({ o: 3, r: 1, team: "CCC", user: true, name: expect.stringMatching(/^F L/) });
});
