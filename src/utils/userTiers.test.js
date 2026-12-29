import { tierOf, visitStats, tierCounts, evalsInWindow, firstTierDay } from "./userTiers";

const today = "2026-12-31";
const day = (ago) => new Date(Date.parse(`${today}T12:00:00Z`) - ago * 864e5).toISOString().slice(0, 10);
const old = "2026-10-01"; // tracking long since started

test("no visit in 30 days is a dog", () => {
  expect(tierOf({ visitDays: [day(40)], today, trackedFrom: old }).tier).toBe("dog");
  expect(tierOf({ visitDays: [], today, trackedFrom: old }).tier).toBe("dog");
});

test("visits in 3 of the last 4 weeks is active; with 5 evaluations, a star", () => {
  const visits = [day(1), day(9), day(16)];
  expect(tierOf({ visitDays: visits, today, trackedFrom: old, evals30: 2 }).tier).toBe("active");
  expect(tierOf({ visitDays: visits, today, trackedFrom: old, evals30: 5 }).tier).toBe("star");
});

test("a visit or two this month is inactive", () => {
  expect(tierOf({ visitDays: [day(3), day(4)], today, trackedFrom: old, evals30: 9 }).tier).toBe("inactive");
});

test("lastActiveAt counts as a visit", () => {
  expect(tierOf({ visitDays: [], lastActiveDay: day(2), today, trackedFrom: old }).tier).toBe("inactive");
});

test("with only 10 days of tracking, weekly means both weeks so far", () => {
  const tracked = day(9);
  expect(visitStats([day(1), day(8)], today, tracked).weekly).toBe(true);
  expect(visitStats([day(1), day(2)], today, tracked).weekly).toBe(false);
});

test("a day's counts: only accounts that had joined, by that day's visits and evaluations", () => {
  const users = [
    { id: "star", joinedDay: day(90), lastActiveDay: day(0) },
    { id: "gone", joinedDay: day(90), lastActiveDay: day(45) },
    { id: "new", joinedDay: day(2), lastActiveDay: day(0) },
    { id: "undated", joinedDay: null, lastActiveDay: null },
  ];
  const visitDays = { star: [day(11), day(18), day(25)], new: [day(2)] };
  const evalDays = { star: [day(12), day(12), day(13), day(14), day(15), day(1)] };
  const at = (d) => tierCounts({ users, visitDays, evalDays, day: d, trackedFrom: old });
  expect(at(day(10))).toEqual({ star: 1, active: 0, inactive: 0, dog: 2 });
  // 20 days ago "gone" had visited 25 days before; "star" only once.
  expect(at(day(20))).toEqual({ star: 0, active: 0, inactive: 2, dog: 1 });
  expect(at(today)).toEqual({ star: 1, active: 0, inactive: 1, dog: 2 }); // the new account counts now
});

test("the evaluation window is 30 days, both ends in", () => {
  expect(evalsInWindow([day(0), day(29), day(30)], today)).toBe(2);
});

test("the trend starts a full window after tracking did", () => {
  expect(firstTierDay("2026-11-03")).toBe("2026-12-02");
});
