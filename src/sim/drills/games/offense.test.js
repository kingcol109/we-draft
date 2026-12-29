import { autoRep, DrillSession, GAMES } from "../positionDrills";

const KEYS = ["explosiveness", "longSpeed", "cod", "saq", "strength", "instincts", "armStrength", "accShort", "accMid", "accDeep", "throwOnRun",
  "hands", "contactBalance", "ballTracking", "contestedCatch", "routeShort", "routeMid", "routeDeep", "tackling"];
const ratings = (v) => Object.fromEntries(KEYS.map((k) => [k, v]));
const CASES = [["qbPocket", "QB", 220], ["rbVision", "RB", 210], ["wrRac", "WR", 200], ["wrRac", "TE", 250]];
const N = 60;
const wins = (game, pos, weight, v) => {
  let w = 0;
  for (let seed = 1; seed <= N; seed++) {
    const r = autoRep({ prospect: { pos, ratings: ratings(v), weight }, game, seed });
    expect(r.grade).toBeGreaterThanOrEqual(0);
    expect(r.grade).toBeLessThanOrEqual(1);
    if (r.win) w++;
  }
  return w;
};

test("offense games are registered", () => {
  ["qbPocket", "rbVision", "wrRac"].forEach((id) => expect(GAMES[id]).toBeTruthy());
});

test("every rep resolves; better players win more", () => {
  const table = {};
  CASES.forEach(([game, pos, weight]) => {
    const [a, b, c] = [60, 80, 95].map((v) => wins(game, pos, weight, v));
    table[`${game}/${pos}`] = `${a} ${b} ${c}`;
    expect(c).toBeGreaterThanOrEqual(a);
  });
  console.log(JSON.stringify(table)); // eslint-disable-line no-console
});

test("rbVision: patience — pressing the line at once runs into the wash", () => {
  let stopped = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = new DrillSession({ prospect: { pos: "RB", ratings: ratings(85), weight: 210 }, game: "rbVision", seed });
    for (let i = 0; i < 600 && !s.result; i++) s.step({ dir: Math.PI / 2 }, 1 / 60);
    if (s.result && !s.result.win) stopped++;
  }
  expect(stopped).toBeGreaterThanOrEqual(12);
});

test("qbPocket: the user throws where he's told and every rep ends inside 8 s", () => {
  const s = new DrillSession({ prospect: { pos: "QB", ratings: ratings(85), weight: 220 }, game: "qbPocket", seed: 4 });
  for (let i = 0; i < 70; i++) s.step({ dir: -Math.PI / 2 }, 1 / 60);
  s.step({ throwTo: "H" }, 1 / 60);
  expect(s.flight.intended).toBe("H");
  for (let i = 0; i < 400 && !s.result; i++) s.step({}, 1 / 60);
  expect(s.result).toBeTruthy();
  expect(s.endAt - s.startedAt).toBeLessThan(8);
});
