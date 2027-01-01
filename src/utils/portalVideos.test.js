import { filmKeysOf, pickKeyOf, portalRows, portalVideoOf, videoScore, videosByPlayer } from "./portalVideos";

jest.mock("./portalData", () => ({
  manualStands: (m, c) => !(c && c.st === "c" && m.st === "u"),
  starsWithLocks: (locks, { id, wdId, stars }) => locks[id] || locks[`wd:${wdId}`] || stars || null,
}));

const board = {
  stars: { a: ["1", 4] },
  entries: [
    { k: "a", id: "1", n: "Al A", st: "u", s: 4 }, { k: "b", id: "2", n: "Bo B", from: "Utah", to: "", st: "u", s: 3, d: 5 },
    { k: "c", id: "3", n: "Cy C", st: "w" }, { k: "d", id: "4", n: "Di D", st: "u", x: 1 }, { k: "e", id: "5", n: "Ed E", from: "Rice", to: "Iowa", st: "c", s: 2 },
  ],
};
const players = [
  { id: "a", First: "Al", Last: "A", Position: "QB", School: "Ohio", InPortal: true },
  { id: "w", First: "Wi", Last: "W", PortalCycle: "2027", PortalWithdrawnAt: 9, InPortal: false },
  { id: "t", First: "To", Last: "T", PortalCycle: "2027", PriorSchool: "Duke", School: "Navy", InPortal: false },
  { id: "z", First: "Not", Last: "In" },
];

test("one row a player; withdrawn and unrated FCS left out", () => {
  const rows = portalRows({ players, board, manual: { 2: { pid: "2", n: "Bo B", from: "Utah", to: "LSU", st: "c", s: 3 }, 5: { pid: "5", n: "Ed E", st: "u" } }, locks: { 2: 5 }, season: 2027 });
  expect(rows.map((r) => r.n).sort()).toEqual(["Al A", "Bo B", "Ed E", "To T"]);
  expect(rows.find((r) => r.n === "Bo B")).toMatchObject({ key: "cfbd_2", to: "LSU", committed: true, stars: 5 });
  expect(rows.find((r) => r.n === "To T")).toMatchObject({ from: "Duke", to: "Navy", committed: true });
  expect(rows.find((r) => r.n === "Ed E").to).toBe("Iowa"); // CFBD is further along than the manual entry
  expect(filmKeysOf(rows.find((r) => r.n === "Al A"))).toEqual(["wd_a", "cfbd_1"]);
});
test("a manual withdrawal hides CFBD's row too", () => {
  expect(portalRows({ board, manual: { 2: { pid: "2", n: "Bo B", st: "w" } }, season: 2027 }).some((r) => r.n === "Bo B")).toBe(false);
});
test("a pick survives him being added to We-Draft", () => {
  expect(pickKeyOf({ cfbd_7: { pid: "7" } }, { key: "wd_x", wd: "x", pid: "7" })).toBe("cfbd_7");
  expect(pickKeyOf({ cfbd_7: { pid: "7", wd: "" } }, { key: "k_q", wd: "", pid: "" })).toBe("");
});
test("only a full video since he entered counts as his portal video", () => {
  const D = 86400000;
  const v = videosByPlayer([{ id: "1", Date: 10 * D, playerIds: ["a"] }, { id: "2", Date: 30 * D, Short: true, items: [{ playerId: "a", title: "S" }] }]);
  expect(v.get("a").map((x) => x.id)).toEqual(["2", "1"]);
  expect(portalVideoOf({ entered: 20 * D }, v.get("a"))).toBeNull();
  expect(portalVideoOf({ entered: 9 * D }, v.get("a")).id).toBe("1");
});
test("film lifts a player; a finished video drops him", () => {
  const r = { stars: 4, pos: "WR", from: "Clemson", to: "" };
  expect(videoScore(r, { plays: 25 }).score).toBeGreaterThan(videoScore(r, { plays: 0 }).score);
  expect(videoScore(r, { plays: 25, done: true }).score).toBeLessThan(videoScore(r, {}).score);
});
