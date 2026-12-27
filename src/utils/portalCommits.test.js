import { adAfter, commitNote, graphicStamp, incomingOrder, liveEntries, liveEntry, moveOfManual, moveOfPlayer, noteOpening, teamPortalSummary } from "./portalCommits";
import { activePortalSeason } from "./eligibility";
import { newestVideo } from "../components/portal/PortalVideo";
import { commitRows } from "../components/AdminPortalCommits";

jest.mock("../firebase", () => ({ db: {}, auth: {} }));
const cycle = String(activePortalSeason());
const at = new Date("2027-01-06T17:00:00Z");
const saved = { id: "p1", slug: "a-b", first: "A", last: "B", pos: "QB", status: "entered", from: "Texas", to: "", date: "2027-01-04", note: "Could land at Oregon.", destinations: ["Oregon"], prediction: "Oregon" };
const landed = { id: "p1", First: "A", Last: "B", Position: "QB", School: "Utah", PriorSchool: "Texas", PortalCycle: cycle, PortalCommittedAt: at };

test("a commitment flips his entry: school, date, no more prediction or old note, a new graphic", () => {
  const e = liveEntry(saved, landed);
  expect(e).toMatchObject({ status: "committed", from: "Texas", to: "Utah", date: "2027-01-06", note: "", portalNote: "Could land at Oregon.", destinations: [], prediction: "", landed: true });
  expect(graphicStamp(e)).not.toBe(graphicStamp(saved));
  expect(graphicStamp({ ...saved, note: "x" })).toBe(graphicStamp(saved));
});
test("withdrawn: off the page; no news: unchanged; an old cycle's transfer isn't a move", () => {
  expect(liveEntries([saved], { p1: { School: "Texas", PortalCycle: cycle, PortalWithdrawnAt: at } }, {})).toEqual([]);
  expect(liveEntry(saved, { InPortal: true, School: "Texas" })).toBe(saved);
  expect(moveOfPlayer({ ...landed, PortalCycle: "2020" })).toBeNull();
});
test("the manual entry's outcome beats a record that still says in the portal", () => {
  const e = liveEntries([saved], { p1: { InPortal: true, School: "Texas" } }, { 9: { wd: "p1", st: "c", from: "Texas", to: "Iowa", cd: at.getTime() } })[0];
  expect(e.to).toBe("Iowa");
  expect(moveOfManual({ st: "c", from: "Iowa", to: "Iowa" }).status).toBe("entered");
});
test("incoming order: action shots first, each by stars; an ad after every 5th but not the last", () => {
  const list = [{ Last: "H5", stars: 5 }, { Last: "S3", stars: 3, s: 1 }, { Last: "H2", stars: 2 }, { Last: "S4", stars: 4, s: 1 }];
  expect(incomingOrder(list, (x) => x.s).map((x) => x.Last)).toEqual(["S4", "S3", "H5", "H2"]);
  const ads = (n) => [...Array(n).keys()].filter((i) => adAfter(i, n)).map((i) => i + 1);
  expect([ads(4), ads(5), ads(6), ads(12)]).toEqual([[], [], [5], [5, 10]]);
});
test("a write-up: found by either id; its opening is whole sentences, marked cut", () => {
  expect(commitNote({ notes: { c55: { note: "Hi" } } }, { wd: "p1", pid: "55" })).toBe("Hi");
  expect(noteOpening("Short one.")).toEqual({ text: "Short one.", cut: false });
  expect(noteOpening(`One is here. ${"Two goes on and on. ".repeat(20)}`, 40)).toEqual({ text: "One is here. Two goes on and on.", cut: true });
});
test("the summary's sentences", () => {
  const p = (First, stars) => ({ First, Last: "X", stars, Position: "QB", from: "Texas" });
  expect(teamPortalSummary({ school: "Utah", season: 2027, incoming: [p("A", 4)], leaving: [p("Q", 3)], needs: ["edge rusher"] }))
    .toBe("Utah has added 1 player from the 2027 transfer portal: A X (4-star QB, from Texas). 1 Utah player has entered the portal, including Q X. The biggest remaining needs on the 2027 roster: edge rusher.");
  expect(teamPortalSummary({ school: "Utah", season: 2027 })).toBe("Utah doesn't have a commitment from the 2027 transfer portal yet.");
});
test("admin's commit list: one row a player, most stars first, withdrawn out", () => {
  const rows = commitRows({
    players: [landed], locks: {}, board: { stars: { p1: ["55", 3] }, entries: [{ id: 55, n: "A B", st: "c", from: "Texas", to: "Utah", s: 3 }, { id: 60, n: "C D", st: "c", from: "LSU", to: "Iowa", s: 5 }, { id: 61, n: "E F", st: "u", from: "LSU", s: 6 }] },
    manual: { 70: { pid: 70, n: "G H", st: "w", from: "LSU", to: "LSU" } },
  });
  expect(rows.map((r) => [r.name, r.to, r.stars])).toEqual([["C D", "Iowa", 5], ["A B", "Utah", 3]]);
});
test("no video about anyone here: no player", () => {
  expect(newestVideo([], ["p1"])).toBeNull();
});
