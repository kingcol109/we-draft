import { circles, needs, needsByPos, sideOf, teamNeeds, workQueue } from "./filmProgress";

const board = [
  { id: "a", name: "QB One", pos: "QB", cls: "2027", school: "Louisville", g: 2, cr: 10 },
  { id: "b", name: "OL One", pos: "OL", cls: "2027", school: "Louisville", g: 3.5, cr: 40 },
  { id: "c", name: "DL One", pos: "DL", cls: "2027", school: "Louisville", g: 3, cr: 30 },
  { id: "d", name: "WR Lots", pos: "WR", cls: "2027", school: "Miami", g: 1.5, cr: 2 },
  { id: "e", name: "No Grade", pos: "RB", cls: "2027", school: "Miami", g: null },
  { id: "f", name: "Young QB", pos: "QB", cls: "2028", school: "Oregon", g: 2.5, cr: 3 },
];
const tally = { a: { plays: 4 }, b: { plays: 0 }, c: { plays: 12 }, d: { plays: 60 } };

test("needs: graded, little film, best grade first; class filter", () => {
  expect(needs(board, tally, { maxPlays: 20 }).map((p) => p.id)).toEqual(["a", "f", "c", "b"]);
  expect(needs(board, tally, { maxPlays: 20, cls: "2028" }).map((p) => p.id)).toEqual(["f"]);
  expect(needs(board, tally, { maxPlays: 5 }).map((p) => p.id)).toEqual(["a", "f", "b"]);
});

test("needsByPos keeps the order, n a position", () => {
  const by = needsByPos(needs(board, tally), 1);
  expect(by.QB.map((p) => p.id)).toEqual(["a"]);
  expect(by.WR).toEqual([]);
});

test("teamNeeds groups a team's side of the ball (QB + OL, not DL) with the library's games", () => {
  expect(sideOf("OL")).toBe("offense");
  expect(sideOf("EDGE")).toBe("defense");
  const games = [
    { offense: "Louisville", defense: "Miami", plays: 3 },
    { offense: "Louisville", defense: "Clemson", plays: 0 },
    { offense: "Clemson", defense: "Louisville", plays: 0 },
  ];
  const t = teamNeeds(needs(board, tally), games);
  expect(t[0]).toMatchObject({ school: "Louisville", side: "offense", best: 2, library: { games: 2, cut: 1 } });
  expect(t[0].players.map((p) => p.id)).toEqual(["a", "b"]);
  const ld = t.find((x) => x.school === "Louisville" && x.side === "defense");
  expect(ld.players.map((p) => p.id)).toEqual(["c"]);
  expect(ld.library).toEqual({ games: 1, cut: 0 });
});

test("workQueue: untagged (no label) and uncircled (no spot) — QBs and RBs only untagged", () => {
  const plays = [
    { players: { wd_q: { name: "Q", pos: "QB" }, wd_w: { name: "W", pos: "WR", label: "Good" } } },
    { players: { wd_q: { name: "Q", pos: "QB", label: "Great" }, wd_w: { name: "W", pos: "WR", spot: { t: 1 } } } },
    { players: { wd_w: { name: "W", pos: "WR", wash: { keys: [{ t: 0 }] } }, wd_d: { name: "D", pos: "DB", label: "Good", spot: { t: 2 }, wash: { keys: [{ t: 0 }] } } } },
  ];
  const q = workQueue(plays);
  // W: untagged 2 (plays 2, 3), uncircled 2 (plays 1, 3), unwashed 2 (plays 1, 2) → 6;
  // Q: untagged 1, unwashed 2, circles not counted → 3; D: done.
  expect(q.map((x) => [x.name, x.untagged, x.uncircled, x.unwashed, x.work])).toEqual([["W", 2, 2, 2, 6], ["Q", 1, null, 2, 3]]);
  expect(q[0].wd).toBe("w");
});
