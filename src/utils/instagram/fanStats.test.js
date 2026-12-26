import { fanWindow, fanWeek, fanStatOptions, recommendStats, fanTotals } from "./fanStats";

const people = { a: { F: "Al", L: "Ace", pos: "QB", s: "Texas" }, b: { F: "Bo", L: "Bee", pos: "WR", s: "LSU" }, c: { F: "Cy", L: "Cee", pos: "DB", s: "Iowa" } };
const mock = [{ overall: 1, round: 1, owner: "NYJ", player: { id: "a" } }, { overall: 40, round: 2, owner: "DET", player: { id: "b" } }];

test("the window is the 7 days ending the day before it was published (Eastern), and the 7 before", () => {
  expect(fanWindow(new Date("2026-12-22T12:48:00Z"))).toEqual({ from: "2026-12-15", to: "2026-12-21", prevFrom: "2026-12-08", prevTo: "2026-12-14" });
});

test("stats read players by count and fan ADP, never by pick number", () => {
  const fw = fanWeek({
    year: "2027",
    picks: [
      { year: "2027", team: "NYJ", p: { "1_a": 30, "3_c": 5 } },
      { year: "2027", team: "DET", p: { "20_b": 20, "2_a": 10 } },
      { year: "2028", team: "DET", p: { "1_c": 99 } },
    ],
    prevPicks: [{ year: "2027", team: "DET", p: { "45_b": 20 } }],
    teams: [{ year: "2027", t: { DET: 9, NYJ: 4, WATCH: 50 } }],
    daily: [{ sims: 100, completed: 50, picks: 900 }], prevDaily: [{ sims: 80, completed: 40, picks: 700 }],
  });
  expect(fw.totals).toEqual({ sims: 100, completed: 50, picks: 900, classPicks: 65 });
  expect(fw.players.a).toEqual({ n: 40, adp: 1.3 });
  expect(fw.sims).toEqual({ DET: 9, NYJ: 4 });
  const opts = fanStatOptions(fw, { mock, people, branding: { DET: { City: "Detroit", Team: "Lions" } } });
  const by = Object.fromEntries(opts.map((o) => [o.key, o]));
  expect(by.drafted.item).toMatchObject({ id: "a", value: "40" });
  expect(by.team.item).toMatchObject({ team: "DET", name: "Detroit Lions", value: "9" });
  // Bee: fan ADP 45 → 20 (+25), and mocked at 40 against a fan ADP of 20.
  expect(by.riser.item).toMatchObject({ id: "b", value: "+25" });
  expect(by.higher.item).toMatchObject({ id: "b", value: "+20" });
  expect(by.consensus.item).toMatchObject({ id: "a", team: "", value: "86%" });
  // Most drafted names where he went most; no other player row carries a team.
  expect(by.drafted.item.team).toBe("NYJ");
  expect(by.riser.item.team).toBe("");
  // One stat a leader: Ace leads "most drafted", so his consensus waits.
  const rec = recommendStats(opts, 4);
  expect(rec.slice(0, 2)).toEqual(["team", "drafted"]);
  expect(rec).not.toContain("consensus");
  expect(fanTotals(fw)).toEqual([{ value: 100, unit: "SIMS RUN" }, { value: 65, unit: "2027 PICKS MADE" }]);
});
