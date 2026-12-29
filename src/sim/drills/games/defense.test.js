import { DrillSession, autoRep } from "../positionDrills";

const KEYS = ["explosiveness", "longSpeed", "cod", "saq", "strength", "instincts", "zone", "man", "ballTracking", "tackling", "angleTackling"];
const ratings = (v) => Object.fromEntries(KEYS.map((k) => [k, v]));
const CASES = [["lbZone", "LB", 240], ["lbRun", "LB", 240], ["dbZone", "CB", 195], ["dbZone", "S", 205]];
const N = 60;
const wins = (game, pos, weight, v) => {
  let w = 0;
  for (let seed = 1; seed <= N; seed++) {
    const r = autoRep({ prospect: { pos, ratings: ratings(v), weight }, game, seed });
    expect(r).toBeTruthy();
    expect(r.grade).toBeGreaterThanOrEqual(0);
    expect(r.grade).toBeLessThanOrEqual(1);
    expect(typeof r.text).toBe("string");
    if (r.win) w += 1;
  }
  return w;
};

test("the defense games resolve, and better players win more", () => {
  const table = [];
  CASES.forEach(([game, pos, weight]) => {
    const [a, b, c] = [60, 80, 95].map((v) => wins(game, pos, weight, v));
    table.push(`${game} ${pos}: 60:${a}/${N} 80:${b}/${N} 95:${c}/${N}`);
    expect(c).toBeGreaterThanOrEqual(a);
  });
  // eslint-disable-next-line no-console
  console.log(table.join("\n"));
});

test("a user-driven rep works (keys and mouse)", () => {
  // zone drops: drift to the zone, break on the ball
  const z = new DrillSession({ prospect: { pos: "LB", ratings: ratings(85), weight: 240 }, game: "lbZone", seed: 4 });
  for (let i = 0; i < 20; i++) z.step({ dir: null }, 1 / 60);
  expect(z.startedAt).toBe(null);
  for (let i = 0; i < 60 * 8 && !z.result; i++) z.step({ dir: i < 30 ? Math.PI / 2 : null, action: !!z.flight }, 1 / 60);
  expect(z.result).toBeTruthy();
  // run fit: the mouse steers; engage, shed toward the back, tackle in the ring
  const r = new DrillSession({ prospect: { pos: "LB", ratings: ratings(85), weight: 240 }, game: "lbRun", seed: 2 });
  let tapped = 0;
  for (let i = 0; i < 60 * 8 && !r.result; i++) {
    const rb = r.byId.RB, lb = r.you;
    const inp = { mouse: { x: rb.x, y: Math.max(rb.y + 1, 61) } };
    if (i === 0) inp.click = true;
    if (r.df_phase === "fit" && Math.hypot(r.df_og.x - lb.x, r.df_og.y - lb.y) < 1.8) inp.click = true;
    if (r.df_phase === "engaged" && tapped++ % 30 === 0) inp[rb.x > lb.x ? "tapR" : "tapL"] = true;
    if (r.df_phase === "free" && Math.hypot(rb.x - lb.x, rb.y - lb.y) < 1.3) inp.click = true;
    r.step(inp, 1 / 60);
  }
  expect(r.result).toBeTruthy();
  expect(["fit", "engaged", "free"]).toContain(r.df_phase);
  // zone coverage
  const d = new DrillSession({ prospect: { pos: "CB", ratings: ratings(85), weight: 195 }, game: "dbZone", seed: 5 });
  for (let i = 0; i < 60 * 8 && !d.result; i++) d.step({ dir: i < 60 ? Math.PI / 2 : null, action: !!d.flight }, 1 / 60);
  expect(d.result).toBeTruthy();
});
