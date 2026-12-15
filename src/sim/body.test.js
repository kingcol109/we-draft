// Bodies (body.js): combine-real sizes, and what length and height do.
import { SimEngine } from "./engine";
import { COMBINE, armFor, bodyFor, spotBody, catchReach, highPoint, reachEdge, engageReach, tackleReach, heightScale } from "./body";
import rosters from "./dynasty/defaultRosters.json";
import { offenseLineup, defenseLineup } from "./dynasty/lineup";

test("the average man at each spot is the combine's", () => {
  expect(spotBody("QB")).toMatchObject({ height: COMBINE.QB.h[0], weight: COMBINE.QB.w[0] });
  expect(spotBody("OT").height).toBeGreaterThan(spotBody("OC").height);
  expect(spotBody("OT").arm).toBeGreaterThan(spotBody("OC").arm); // tackles are longer
  // A lab player (no roster) is his spot's average, at scale 1.
  const lab = new SimEngine({ play: "smash", formation: "spreadWeak" });
  const lt = lab.byId.LT;
  expect(lt.body).toMatchObject(spotBody("OT"));
  expect(heightScale(lt)).toBe(1);
});

test("arms read off height reproduce the combine's spread", () => {
  // Heights drawn like the group's; arms from armFor with the per-player wobble.
  const c = COMBINE.WR;
  let s = 7;
  const g = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const n = () => Math.sqrt(-2 * Math.log(g())) * Math.cos(2 * Math.PI * g());
  const arms = Array.from({ length: 4000 }, () => armFor("WR", c.h[0] + c.h[1] * n(), n()));
  const mean = arms.reduce((a, b) => a + b, 0) / arms.length;
  const sd = Math.sqrt(arms.reduce((a, b) => a + (b - mean) ** 2, 0) / arms.length);
  expect(mean).toBeCloseTo(c.arm[0], 1);
  expect(Math.abs(sd - c.arm[1])).toBeLessThan(0.08);
  // Taller → longer, on average.
  expect(armFor("WR", 76)).toBeGreaterThan(armFor("WR", 70));
});

test("a dynasty player brings his own body, the same every time", () => {
  const team = rosters.teams.ARI;
  const o = offenseLineup(team);
  const cfg = { play: "smash", formation: "spreadWeak", lineup: { O: o, D: defenseLineup(rosters.teams.DAL, "4-3"), teams: {} } };
  const a = new SimEngine(cfg);
  const b = new SimEngine(cfg);
  const x = a.byId.X;
  expect(x.body.height).toBe(o.X.height);
  expect(x.body.weight).toBe(o.X.weight);
  expect(x.body.arm).toBeGreaterThan(28);
  expect(x.body.arm).toBeLessThan(36);
  expect(b.byId.X.body).toEqual(x.body);
  // A tight end at H keeps a tight end's arms (his group's line).
  const te = o.H;
  expect(bodyFor("WR", "H", te, te.id).arm).toBe(bodyFor("WR", "H", { ...te, pos: "TE" }, te.id).arm);
});

test("length and height do what they should", () => {
  const p = (height, arm, extra = {}) => ({ position: "WR", id: "X", body: { height, arm, weight: 200, spot: "WR", scale: height / 72.61 }, ...extra });
  const long = p(76, 34);
  const short = p(70, 30);
  // Catch radius and how high he can play it.
  expect(catchReach(long)).toBeGreaterThan(1.05);
  expect(catchReach(short)).toBeLessThan(0.95);
  expect(highPoint(long)).toBeGreaterThan(highPoint(short));
  // The hand fight: +4% an inch of reach, capped.
  expect(reachEdge(long, short)).toBeCloseTo(1.15, 5);
  expect(reachEdge(short, long)).toBeCloseTo(0.85, 5);
  expect(reachEdge(long, long)).toBe(1);
  // Hands on sooner, wrap up from farther.
  const lineman = (arm) => ({ position: "OL", id: "LT", body: { height: 77, arm, weight: 315, spot: "OT", scale: 1 } });
  expect(engageReach(lineman(35.5))).toBeGreaterThan(engageReach(lineman(32)));
  expect(tackleReach(long)).toBeGreaterThan(tackleReach(short));
  // Eyes: a tall QB sees from higher than a short one.
  expect(heightScale(p(78, 33))).toBeGreaterThan(heightScale(p(72, 31)));
});

test("the roster card shows the arms he plays with", () => {
  const { rosterArm, armLabel } = require("./body");
  const o = offenseLineup(rosters.teams.ARI);
  const e = new SimEngine({ play: "smash", formation: "spreadWeak", lineup: { O: o, D: defenseLineup(rosters.teams.DAL, "4-3"), teams: {} } });
  ["X", "Z", "LT", "C", "QB"].forEach((id) => expect(rosterArm(o[id])).toBe(e.byId[id].body.arm));
  expect(armLabel(32.375)).toBe('32⅜"');
  expect(armLabel(33)).toBe('33"');
});
