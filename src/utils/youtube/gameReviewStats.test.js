import { CMP_ATT, gameLine, grPosGroup } from "./gameReviewStats";

const game = { stats: { passing: { completions: "21", passingAttempts: "30" } } };
const opts = [
  { key: "passing.passingYards", label: "Pass Yds", value: "287" },
  { key: "passing.passingTouchdowns", label: "Pass TD", value: "3" },
  { key: "passing.interceptions", label: "INT Thrown", value: "1" },
  { key: "passing.completionPct", label: "Comp %", value: "70%" },
  { key: "rushing.rushingYards", label: "Rush Yds", value: "54" },
  { key: "rushing.rushingTouchdowns", label: "Rush TD", value: "1" },
];

test("a QB's line has his rushing yards, Comp/Att, yards lit", () => {
  const l = gameLine(game, opts, "QB");
  expect(l.map((s) => s.key)).toEqual([CMP_ATT, "passing.passingYards", "passing.passingTouchdowns", "passing.interceptions", "rushing.rushingYards", "rushing.rushingTouchdowns"]);
  expect(l[0].value).toBe("21/30");
  expect(l.filter((s) => s.hi).map((s) => s.key)).toEqual(["passing.passingYards", "rushing.rushingYards"]);
});

test("picked keys win, in their order; a missing one is skipped", () => {
  expect(gameLine(game, opts, "QB", ["rushing.rushingYards", "nope", "passing.completionPct"]).map((s) => s.label)).toEqual(["Rush Yds", "Comp %"]);
});

test("positions", () => {
  expect(grPosGroup("qb")).toBe("QB");
  expect(grPosGroup("TE")).toBe("WR");
  expect(grPosGroup("LB")).toBe("");
});
