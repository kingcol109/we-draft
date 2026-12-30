import { leavingText, packLeaving, unpackLeaving } from "./portalLeaving";

const saved = { a: [10, 1, 5], b: [4, 0, 5], c: [2, 0, 2], d: [1, 0, 0] };
const confOf = { a: "Big 10", b: "Big 10", c: "SEC", d: "Independent" };
const say = (slug, own, s = saved) => leavingText({ school: "State", slug, own, saved: s, confOf });

test("packs what a press build counts", () => {
  expect(unpackLeaving(packLeaving({ season: 2027, teams: { a: { out: 3, nf: 1, el: 2, rooms: {} } } }))).toEqual({ a: [3, 1, 2] });
  expect(unpackLeaving(null)).toBe(null);
});
test("counts and ranks", () => {
  expect(say("a", saved.a)).toBe("16 players are leaving State, the most in the Big Ten and the most in the country: 10 to the transfer portal, 1 to the NFL Draft and 5 out of eligibility. The 10 portal losses are the most in the Big Ten and the most in the country.");
  expect(say("c", saved.c)).toContain("4 players are leaving State, the fewest in the SEC and the second-fewest in the country");
});
test("today's count beats the saved one", () => expect(say("b", [20, 0, 5])).toContain("25 players are leaving State, the most in the Big Ten"));
test("independents have no conference rank; portal-only isn't said twice", () => expect(say("d", saved.d)).toBe("1 player is leaving State, the fewest in the country: 1 to the transfer portal."));
test("no saved counts: no ranks", () => expect(say("a", [1, 0, 1], null)).toBe("2 players are leaving State: 1 to the transfer portal and 1 out of eligibility."));
test("nobody", () => expect(say("a", [0, 0, 0])).toBe("State has no confirmed departures so far."));
