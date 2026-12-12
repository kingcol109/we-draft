import { foldRollup, rollupAsDocs, ROLLUP_DAY, rollupPicksId } from "./simRollup";

const teams = [
  { year: "2027", day: "2026-11-01", t: { NYJ: 2, WATCH: 1 } },
  { year: "2027", day: "2026-11-02", t: { NYJ: 1, MIA: 3 } },
  { year: "2028", day: "2026-11-02", t: { NYJ: 4 } },
];
const picks = [
  { year: "2027", team: "NYJ", day: "2026-11-01", p: { "4_a": 2, "36_b": 1 } },
  { year: "2027", team: "NYJ", day: "2026-11-02", p: { "4_a": 1, "4_c": 1 } },
  { year: "2027", team: "MIA", day: "2026-11-02", p: { "2_d": 5 } },
];
const daily = [
  { day: "2026-11-01", sims: 3, completed: 1, picks: 3 },
  { day: "2026-11-02", sims: 5, completed: 2, picks: 7, combos: 1 },
];
const split = (list, day) => [list.filter((d) => d.day < day), list.filter((d) => d.day >= day)];

test("folds counters by class and team", () => {
  const r = foldRollup({ teams, picks, daily });
  expect(r.summary.daily).toEqual({ sims: 8, completed: 3, picks: 10, combos: 1 });
  expect(r.summary.teams).toEqual({ 2027: { NYJ: 3, WATCH: 1, MIA: 3 }, 2028: { NYJ: 4 } });
  expect(r.picks[rollupPicksId("2027", "NYJ")].p).toEqual({ "4_a": 3, "36_b": 1, "4_c": 1 });
  expect(r.picks[rollupPicksId("2027", "MIA")].p).toEqual({ "2_d": 5 });
});

test("folding in two steps equals folding once", () => {
  const [t1, t2] = split(teams, "2026-11-02");
  const [p1, p2] = split(picks, "2026-11-02");
  const [d1, d2] = split(daily, "2026-11-02");
  const once = foldRollup({ teams, picks, daily });
  const twice = foldRollup({ teams: t2, picks: p2, daily: d2 }, foldRollup({ teams: t1, picks: p1, daily: d1 }));
  expect(twice).toEqual(once);
});

test("a rollup reads back as counter docs dated before any window", () => {
  const docs = rollupAsDocs(foldRollup({ teams, picks, daily }));
  expect(docs.daily).toEqual([{ day: ROLLUP_DAY, sims: 8, completed: 3, picks: 10, combos: 1 }]);
  expect(docs.teams.every((d) => d.day === ROLLUP_DAY)).toBe(true);
  expect(docs.picks).toHaveLength(2);
  expect(rollupAsDocs(null)).toEqual({ teams: [], picks: [], daily: [] });
});

test("the previous rollup isn't changed by a fold", () => {
  const prev = foldRollup({ teams, picks, daily });
  const copy = JSON.parse(JSON.stringify(prev));
  foldRollup({ teams, picks, daily }, prev);
  expect(prev).toEqual(copy);
});
