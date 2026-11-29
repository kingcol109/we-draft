import { chaptersText, defaultOrder, groupPlays, parseOrder, timedSections } from "./iceOrder";

const P = (id, traits, label, date = "2026-09-01", inT = 0) => ({ id, traits, label, date, in: inT, out: inT + 5 });

test("parseOrder joins traits on a line", () => {
  expect(parseOrder("Vision + Patience\n\n Contact balance \nPass pro, Blitz pickup")).toEqual([
    { label: "Vision & Patience", traits: ["vision", "patience"], at: null },
    { label: "Contact balance", traits: ["contact balance"], at: null },
    { label: "Pass pro & Blitz pickup", traits: ["pass pro", "blitz pickup"], at: null },
  ]);
});

test("a line starting with a time is a section", () => {
  const p = parseOrder("00:00 Contact Balance\n1:39 Test\n1:02:03 Late\nBurst");
  expect(p.map((x) => [x.label, x.at])).toEqual([["Contact Balance", 0], ["Test", 99], ["Late", 3723], ["Burst", null]]);
  expect(timedSections(p, 258)).toEqual([{ label: "Contact Balance", start: 0 }, { label: "Test", start: 99 }]);
  // The first section always starts the video.
  expect(timedSections(parseOrder("0:05 A\n0:30 B"))[0].start).toBe(0);
});

test("defaultOrder: most plays first, ties A–Z", () => {
  const plays = [P("a", ["Vision"]), P("b", ["Vision", "Burst"]), P("c", ["Balance"]), P("d", ["Burst"]), P("e", ["Vision"])];
  expect(defaultOrder(plays)).toBe("Vision\nBurst\nBalance");
});

test("groupPlays: first matching line, then level, then date; the rest in Other", () => {
  const plays = [
    P("bad", ["Patience"], "Bad"),
    P("great", ["Vision"], "Great", "2026-10-01"),
    P("good", ["Vision"], "Good"),
    P("none", [], ""),
    P("great2", ["Vision", "Burst"], "Great", "2026-09-05"),
    P("burst", ["Burst"], "Okay"),
  ];
  const g = groupPlays(plays, parseOrder("Vision + Patience\nBurst"));
  expect(g.map((x) => x.label)).toEqual(["Vision & Patience", "Burst", "Other"]);
  expect(g[0].plays.map((p) => p.id)).toEqual(["great2", "great", "good", "bad"]);
  expect(g[1].plays.map((p) => p.id)).toEqual(["burst"]);
  expect(g[2].plays.map((p) => p.id)).toEqual(["none"]);
  // A nudge inside a group wins.
  const n = groupPlays(plays, parseOrder("Vision + Patience\nBurst"), { [g[0].key]: ["bad", "good"] });
  expect(n[0].plays.map((p) => p.id)).toEqual(["bad", "good", "great2", "great"]);
});

test("chaptersText starts at 0:00", () => {
  expect(chaptersText([{ label: "Vision & Patience", start: 0.4 }, { label: "Burst", start: 75.9 }])).toBe("0:00 Vision & Patience\n1:15 Burst");
});
