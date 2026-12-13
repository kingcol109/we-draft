import { chaptersText, defaultOrder, groupKey, groupPlays, orderLines, parseOrder, timedSections, writeLines } from "./iceOrder";

const P = (id, traits, label, date = "2026-09-01", inT = 0) => ({ id, traits, label, date, in: inT, out: inT + 5 });

test("parseOrder joins traits on a line", () => {
  expect(parseOrder("Vision + Patience\n\n Contact balance \nPass pro, Blitz pickup")).toEqual([
    { label: "Vision & Patience", traits: ["vision", "patience"], at: null, name: "" },
    { label: "Contact balance", traits: ["contact balance"], at: null, name: "" },
    { label: "Pass pro & Blitz pickup", traits: ["pass pro", "blitz pickup"], at: null, name: "" },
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

test("groupPlays: Great→Good→Okay by trait; Neutral then Bad/Very bad in Other; no level not shown", () => {
  const plays = [
    P("bad", ["Patience"], "Bad"),
    P("great", ["Vision"], "Great", "2026-10-01"),
    P("good", ["Vision"], "Good"),
    P("okay", ["Patience"], "Okay"),
    P("neutral", ["Vision"], "Neutral"),
    P("none", ["Vision"], ""),
    P("great2", ["Vision", "Burst"], "Great", "2026-09-05"),
    P("burst", ["Burst"], "Okay"),
    P("stray", ["Hands"], "Good"),
    P("vbad", ["Burst"], "Very bad"),
  ];
  const order = parseOrder("Vision + Patience\nBurst");
  const g = groupPlays(plays, order);
  expect(g.map((x) => x.label)).toEqual(["Vision & Patience", "Burst", "Other", "Not shown"]);
  expect(g[0].plays.map((p) => p.id)).toEqual(["great2", "great", "good", "okay"]);
  expect(g[1].plays.map((p) => p.id)).toEqual(["burst"]);
  expect(g[2].plays.map((p) => p.id)).toEqual(["neutral", "bad", "vbad"]);
  expect(g[3].hidden).toBe(true);
  expect(g[3].plays.map((p) => p.id)).toEqual(["stray", "none"]);
  // Other is listed even with nothing in it (a place to drop plays).
  const e = groupPlays([P("only", ["Vision"], "Good")], order);
  expect(e.map((x) => x.key)).toEqual([g[0].key, "other"]);
  expect(e[1].plays).toEqual([]);
  // A nudge inside a group wins.
  const n = groupPlays(plays, order, { [g[0].key]: ["okay", "good"] });
  expect(n[0].plays.map((p) => p.id)).toEqual(["okay", "good", "great2", "great"]);
  // Moved by hand: into another group, out of hiding; a stale key falls back.
  const m = groupPlays(plays, order, {}, { bad: groupKey(order[1]), neutral: groupKey(order[0]), okay: "t:gone" });
  expect(m[1].plays.map((p) => p.id)).toEqual(["burst", "bad"]);
  expect(m[0].plays.map((p) => p.id)).toContain("neutral");
  expect(m[0].plays.map((p) => p.id)).toContain("okay");
});

test("orderLines / writeLines round-trip, times kept", () => {
  const l = orderLines("1:39 Vision + Patience\n\nBurst");
  expect(l).toEqual([{ time: "1:39 ", name: "", traits: ["Vision", "Patience"] }, { time: "", name: "", traits: ["Burst"] }]);
  expect(writeLines([{ ...l[0], traits: [...l[0].traits, "Burst"] }, { time: "", traits: [] }])).toBe("1:39 Vision + Patience + Burst");
});

test("named groups and buckets", () => {
  const o = parseOrder("Big Plays = Vision + Burst\n1:10 Highlights =\nPatience");
  expect(o.map((x) => [x.label, x.traits, x.at])).toEqual([["Big Plays", ["vision", "burst"], null], ["Highlights", [], 70], ["Patience", ["patience"], null]]);
  // A rename keeps the key (moves stick); a bucket is keyed by its name.
  expect(groupKey(o[0])).toBe(groupKey(parseOrder("Vision + Burst")[0]));
  expect(groupKey(o[1])).toBe("n:highlights");
  const plays = [P("a", ["Vision"], "Good"), P("b", ["Patience"], "Great")];
  const g = groupPlays(plays, o, {}, { b: "n:highlights" });
  expect(g.map((x) => [x.label, x.plays.map((p) => p.id)])).toEqual([["Big Plays", ["a"]], ["Highlights", ["b"]], ["Other", []]]);
  const l = orderLines("Big Plays = Vision + Burst\n1:10 Highlights =");
  expect(l).toEqual([{ time: "", name: "Big Plays", traits: ["Vision", "Burst"] }, { time: "1:10 ", name: "Highlights", traits: [] }]);
  expect(writeLines(l)).toBe("Big Plays = Vision + Burst\n1:10 Highlights =");
});

test("chaptersText starts at 0:00", () => {
  expect(chaptersText([{ label: "Vision & Patience", start: 0.4 }, { label: "Burst", start: 75.9 }])).toBe("0:00 Vision & Patience\n1:15 Burst");
});
