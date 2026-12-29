import { DrillSession, autoRep } from "../positionDrills";

const KEYS = ["explosiveness", "longSpeed", "cod", "saq", "strength", "instincts", "passBlockPower", "passBlockFinesse", "runBlock", "handUse", "speedRush", "powerRush", "runDefense", "tackling"];
const ratings = (v) => Object.fromEntries(KEYS.map((k) => [k, v]));
const GAMES = [["olPass", "OT", 315], ["olPass", "OG", 315], ["olRun", "OG", 315], ["dlRush", "EDGE", 260], ["dlRush", "DL", 305], ["dlRun", "EDGE", 260], ["dlRun", "DL", 305]];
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

test("every trench game resolves, and better players win more", () => {
  const table = [];
  GAMES.forEach(([game, pos, weight]) => {
    const [a, b, c] = [60, 80, 95].map((v) => wins(game, pos, weight, v));
    table.push(`${game} ${pos}: ${a}/${b}/${c} of ${N}`);
    expect(c).toBeGreaterThanOrEqual(a);
  });
  // eslint-disable-next-line no-console
  if (process.env.BAL) console.log(table.join("\n"));
});

// A user-driven rep: frames of input until the rep ends.
const play = (game, pos, weight, frame) => {
  const s = new DrillSession({ prospect: { pos, ratings: ratings(85), weight }, game, seed: 7 });
  for (let i = 0; i < 60 * 9 && !s.result; i++) s.step(frame(s, i), 1 / 60);
  return s;
};
test("user input drives the trench games", () => {
  // nothing until he moves
  const idle = new DrillSession({ prospect: { pos: "OT", ratings: ratings(85), weight: 315 }, game: "olPass", seed: 2 });
  for (let i = 0; i < 30; i++) idle.step({ mouse: { x: 26, y: 58 } }, 1 / 60);
  expect(idle.startedAt).toBe(null);
  // pass pro: click to start, follow the rusher, punch on the tell
  const pp = play("olPass", "OT", 315, (s, i) => ({ click: i === 0 || s.hint === "PUNCH!", mouse: { x: s.dl.x - 0.4, y: s.dl.y - 1.1 } }));
  expect(pp.result).toBeTruthy();
  // run block: punch, then mash
  const rb = play("olRun", "OG", 315, (s, i) => ({ click: i % 20 === 0, tapL: i % 4 === 1, tapR: i % 4 === 3, mouse: { x: s.dl.x, y: s.dl.y } }));
  expect(rb.result).toBeTruthy();
  expect(rb.tr_engT).not.toBe(undefined);
  // pass rush: steer at him, bull, mash
  const pr = play("dlRush", "EDGE", 260, (s, i) => ({ tapL: s.tr_bull ? i % 4 === 1 : false, tapR: s.tr_bull ? i % 4 === 3 : false, click: i === 0 || (s.tr_engT != null && !s.tr_bull), mouse: { x: s.ol.x, y: s.ol.y - 2 } }));
  expect(pr.result).toBeTruthy();
  expect(pr.tr_tries).toBeGreaterThan(0);
  // chop vs rip: a single tap resolves as a chop after the window, a double tap is a rip
  const s = new DrillSession({ prospect: { pos: "DL", ratings: ratings(85), weight: 305 }, game: "dlRush", seed: 4 });
  s.step({ click: false, tapL: true, mouse: { x: s.dl.x, y: s.dl.y } }, 1 / 60); // too early: still counts as starting the rep
  expect(s.startedAt).not.toBe(null);
  // run defense: hands as he arrives, taps toward the ball, finish
  const rd = play("dlRun", "DL", 305, (s2, i) => {
    const toward = Math.sign(s2.rb.x - s2.dl.x) === -1; // defense: screen right = −x
    return { click: i === 0 || /CLICK/.test(s2.hint), tapR: toward && i % 3 === 0, tapL: !toward && i % 3 === 0, mouse: { x: s2.dl.x, y: s2.dl.y } };
  });
  expect(rd.result).toBeTruthy();
});
