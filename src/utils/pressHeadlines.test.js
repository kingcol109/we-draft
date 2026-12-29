import { teamHeadlines } from "./pressHeadlines";

const at = { toDate: () => new Date("2026-12-29T17:00:00Z") };
const pick = (overall, id, First, Position, round = 1, owner = "NYJ") => ({ overall, round, owner, player: { id, First, Last: "Player", Position, School: "State" } });
const week = (picks) => ({ publishedAt: at, picks });
const quiet = { week: week([pick(4, "a", "Al", "OL")]), prevWeek: week([pick(4, "a", "Al", "OL")]) };
const kinds = (l) => l.map(([k]) => k);

test("nothing newsworthy, no headlines", () => {
  expect(teamHeadlines(quiet, "NYJ", null)).toEqual([]);
  expect(teamHeadlines({ week: null }, "NYJ", null)).toEqual([]);
});
test("draft history leads, for the pick it was worked out for only", () => {
  const facts = (o) => ({ players: { a: { history: [{ k: "team-round", text: "would be the first offensive lineman the Jets have drafted in the first round since Joe Doe in 2006", r: 1, o }] } } });
  const [h] = teamHeadlines(quiet, "NYJ", facts(4));
  expect(h[1]).toMatch(/^Al Player \(OL, State\) would be the first .* since Joe Doe in 2006\. We-Draft\.com's .*\(December 29, 2026\) .* at No\. 4\.$/);
  expect(teamHeadlines(quiet, "NYJ", facts(9))).toEqual([]);
});
test("a recent or later-round first isn't news", () => {
  const h = (r, year) => ({ players: { a: { history: [{ k: "team-round", text: `would be the first offensive lineman since Joe Doe in ${year}`, r, o: 4 }] } } });
  expect(teamHeadlines(quiet, "NYJ", h(1, 2024))).toEqual([]);
  expect(teamHeadlines({ week: week([pick(4, "a", "Al", "OL", 2)]) }, "NYJ", h(2, 2001))).toEqual([]);
});
test("a new first pick is news for a quarterback or a top-16 pick", () => {
  const swap = (p) => kinds(teamHeadlines({ week: week([p]), prevWeek: week([pick(30, "z", "Zed", "WR")]) }, "NYJ", null));
  expect(swap(pick(9, "b", "Bo", "OL"))).toEqual(["first"]);
  expect(swap(pick(28, "b", "Bo", "QB"))).toEqual(["first"]);
  expect(swap(pick(28, "b", "Bo", "OL"))).toEqual([]);
});
test("at most three, one a player, named once each", () => {
  const picks = [pick(1, "a", "Al", "QB"), pick(8, "b", "Bo", "OL"), pick(20, "c", "Cy", "OL")];
  const old = (o) => [{ k: "team-round", text: "would be the first there since Joe Doe in 2001", r: 1, o }];
  const facts = { players: { a: { awards: "won the 2026 Heisman Trophy", history: old(1) }, b: { history: old(8) }, c: { history: old(20) } } };
  const list = teamHeadlines({ week: week(picks), prevWeek: week([pick(3, "z", "Zed", "WR")]) }, "NYJ", facts);
  expect(list).toHaveLength(3);
  expect(list.filter(([, t]) => t.includes("Al Player"))).toHaveLength(1);
  expect(kinds(list).filter((k) => k.startsWith("history")).length).toBeLessThanOrEqual(2);
});
test("fan storylines need enough mocks behind them", () => {
  const pulse = (sims, n) => ({ from: "2026-12-22", to: "2026-12-28", players: { a: { name: "Al Player", pos: "OL", school: "State" } }, teams: { NYJ: { sims, picks: 0, rank: 9, list: [["a", n]], r1: { of: sims, top: [["a", n]] } } } });
  expect(teamHeadlines({ ...quiet, pulse: pulse(20, 15) }, "NYJ", null)).toEqual([]);
  expect(kinds(teamHeadlines({ ...quiet, pulse: pulse(100, 60), prevPulse: pulse(100, 30) }, "NYJ", null))).toEqual(["surge-a"]); // the consensus is about him too: one a player
  expect(kinds(teamHeadlines({ ...quiet, pulse: pulse(100, 60) }, "NYJ", null))).toEqual(["r1"]);
});
