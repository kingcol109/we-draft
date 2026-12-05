import {
  levelOf, playerValue, bandsFrom, projectedLevel, roomNeed, fit, schoolsFor, playersFor, packPlayer, unpackPlayer, eligLeft, DEFAULT_BANDS, fitTier, statsFor,
} from "./xMatch.mjs";

const team = (id, tier, room, need = {}, loc = [30, -90], st = "LA") => ({ id, tier, room, need, loc, st, level: tier === 6 ? "FCS" : tier <= 3 ? "P4" : "G5" });

test("levels", () => {
  expect(levelOf({ Division: "FBS", Conference: "SEC" })).toBe("P4");
  expect(levelOf({ Division: "FBS", Conference: "Independent", School: "Notre Dame" })).toBe("P4");
  expect(levelOf({ Division: "FBS", Conference: "Sun Belt" })).toBe("G5");
  expect(levelOf({ Division: "FCS" })).toBe("FCS");
  expect(levelOf({ Division: "D2" })).toBeNull();
});

test("value: level-adjusted performance, pedigree fades, prior pulls nobodies down", () => {
  const sec = playerValue({ tier: 2, pff: { g: 70, sn: 400, cat: "receiving" }, prodPct: 0.6, produced: true, seasons: 3 });
  const sbc = playerValue({ tier: 5, pff: { g: 70, sn: 400, cat: "receiving" }, prodPct: 0.6, produced: true, seasons: 3 });
  expect(sec.v).toBeGreaterThan(sbc.v);
  const fresh = playerValue({ tier: 2, rating: 0.99, seasons: 1 });
  const old = playerValue({ tier: 2, rating: 0.99, seasons: 4 });
  expect(fresh.v).toBeGreaterThan(old.v);
  expect(playerValue({ tier: 5 }).v).toBe(45);
  expect(playerValue({ tier: 5 }).conf).toBe(0);
  expect(playerValue({ tier: 5, ts: 6, tsEarned: true }).v).toBeGreaterThanOrEqual(86);
  expect(playerValue({ tier: 5, ts: 5, tsEarned: false }).v).toBe(45); // recruiting floor isn't earned
  // A bad SEC season on real snaps beats pedigree.
  expect(playerValue({ tier: 2, pff: { g: 52, sn: 500, cat: "receiving" }, prodPct: 0.2, produced: true, stars: 4, seasons: 3 }).v).toBeLessThan(DEFAULT_BANDS[4].s);
});

test("bands from starters never invert; projected level", () => {
  const b = bandsFrom({ 1: Array(50).fill(80), 2: Array(50).fill(81) });
  expect(b[2].s).toBeLessThan(b[1].s);
  expect(b[6]).toEqual(expect.objectContaining({ s: expect.any(Number) }));
  expect(projectedLevel(90, DEFAULT_BANDS).tier).toBe(1);
  expect(projectedLevel(57, DEFAULT_BANDS).label).toBe("FCS starter");
});

test("room need: empty starting spots and weak starters", () => {
  expect(roomNeed([80], 1, 74)).toBe(0);
  expect(roomNeed([], 1, 74)).toBe(3);
  expect(roomNeed([70, 50, 40], 3, 74)).toBeGreaterThan(roomNeed([76, 75, 74], 3, 74));
});

test("fit is realistic: no reaches, no slumming, home and room count", () => {
  const elite = { id: "1", g: "WR", v: 90, c: 1, team: "X", ct: 1, homeLoc: [30, -90], st: "LA" };
  const top = team("A", 1, { WR: [70, 68, 60] }, { WR: 2 });
  const fcs = team("F", 6, { WR: [50, 48] }, { WR: 3 });
  expect(fit(elite, top).score).toBeGreaterThan(fit(elite, fcs).score);
  expect(fit(elite, fcs).score).toBeLessThan(50);
  const weak = { id: "2", g: "WR", v: 55, c: 1, team: "X", ct: 2, homeLoc: [30, -90], st: "LA" };
  expect(fitTier(fit(weak, top).score)).toBeNull(); // didn't play well at his level: no top program
  expect(fit(weak, fcs).score).toBeGreaterThan(70);
  const near = team("N", 6, { WR: [50] }, { WR: 1 }, [30.1, -90.1], "LA");
  const far = team("Far", 6, { WR: [50] }, { WR: 1 }, [45, -120], "OR");
  expect(fit(weak, near).score).toBeGreaterThan(fit(weak, far).score);
  const crowded = team("C", 6, { WR: [70, 70, 70, 70, 70, 70, 70] }, { WR: 1 });
  expect(fit(weak, crowded).slot).toBe("buried");
  // A 5–6★ transfer starts anywhere — no competing.
  const packed = team("P", 1, { WR: [95, 94, 93, 92] }, { WR: 0 });
  expect(fit({ ...elite, ts: 6 }, packed)).toMatchObject({ slot: "start", reasons: expect.arrayContaining(["Would start"]) });
  expect(fit(elite, packed).slot).not.toBe("start");
  expect(schoolsFor(weak, [top, fcs, near, far], DEFAULT_BANDS).map((x) => x.t.id).slice(0, 2).sort()).toEqual(["F", "N"]);
  expect(playersFor(fcs, [{ ...weak, e: 1 }, { ...elite, e: 2 }, { ...weak, id: "3", e: 0 }], DEFAULT_BANDS, { group: "WR" }).map((x) => x.p.id)).toEqual(["2"]);
});

test("packing round trip and eligibility", () => {
  const p = { id: "9", n: "A | B", pos: "CB", g: "DB", team: "61", e: 2, v: 70, c: 0.5, home: "Miami, FL", homeLoc: [25.7, -80.2], rs: 4, role: "starter", f: "p", slug: "s", wd: "w", ts: 5, stats: "800,6,15.2,9,44" };
  const u = unpackPlayer(packPlayer(p));
  expect(u).toMatchObject({ id: "9", n: "A / B", g: "DB", e: 2, v: 70, st: "FL", homeLoc: [25.7, -80.2], rs: 4, f: "p", ts: 5, stats: [800, 6, 15.2, 9, 44] });
  expect(statsFor("WR", { receiving: { REC: 50, YDS: 700, YPR: 14, TD: 6, LONG: 60 } })).toBe("50,700,14,6,60");
  expect(statsFor("OL", { receiving: { REC: 1 } })).toBe("");
  expect(eligLeft({ yr: 4, rc: 2022 })).toBe(0);
});
