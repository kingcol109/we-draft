// src/sim/drills/games/offense.js — offense position games (see positionDrills.js for the GAMES meta and the
// session API; kit.js for the pieces). User 2026-12-19: "Quarterback: … Pocket manipulation focused on sliding
// around in pocket. Running back: vision / patience which gives running plays where user has to hit right hole.
// Receivers: … RAC game which is basically oklahoma's".
//
//   qbPocket  QB · a five-man pocket vs two edges and a tackle who win at different times; slide / step up, throw
//             (pressure → accuracy; contact = sack). Three receivers vs man corners, a deep safety, a hook backer.
//   rbVision  RB · an inside run: one of six gaps opens, the rest close a beat later. Be patient, hit the right one,
//             then beat the backer for 4+.
//   wrRac     WR / TE · a quick slant comes out right away; after the catch it's Oklahoma in space vs two closing
//             tacklers. Make one miss: 5+ after the catch.
import {
  LOS, CX, clamp, dist, angTo, UP, DOWN, makePlayer, prospectTraits, seek, hold, tr, routePoints, runRoute,
} from "../kit.js";

const ringOf = (x, y, r, color) => ({ x, y, r, color });

// ── QB · pocket movement ────────────────────────────────────────────────────────────────────────────────────────
const POCKET_CONCEPTS = [
  { name: "Dagger", X: "curl", H: "seam", Z: "dig" },
  { name: "Slant-Seam", X: "slant", H: "seam", Z: "curl" },
  { name: "Drive", X: "post", H: "drag", Z: "hitch" },
  { name: "Corner-Stick", X: "corner", H: "stick", Z: "dig" },
];
const OL_X = [-4, -2, 0, 2, 4];
const OL_IDS = ["LT", "LG", "C", "RG", "RT"];

function setupPocket(s, pr) {
  const qb = makePlayer({ position: "QB", id: "QB", role: "QB", team: "O", x: CX, y: LOS - 1.2, facing: UP }, prospectTraits(pr, "QB"));
  qb.hasBall = true;
  s.arm = (pr.ratings?.armStrength ?? 75) / 100;
  s.acc = ((pr.ratings?.accShort ?? 72) + (pr.ratings?.accMid ?? 72) + (pr.ratings?.accDeep ?? 70)) / 300;
  s.onRun = (pr.ratings?.throwOnRun ?? 70) / 100;
  s.pressure = 0;
  const concept = POCKET_CONCEPTS[Math.floor(s.rng() * POCKET_CONCEPTS.length)];
  s.concept = concept.name;
  const spots = { X: CX - 18, H: CX - 9, Z: CX + 18 };
  s.rcv = ["X", "H", "Z"].map((id) => {
    const r = makePlayer({ position: "WR", id, role: "WR", team: "O", x: spots[id], y: LOS - 0.6, facing: UP }, null, 1);
    r.route = routePoints(concept[id], spots[id]);
    r.wpi = 0;
    return r;
  });
  s.pk_ol = OL_X.map((dx, i) => makePlayer({ position: "OL", id: OL_IDS[i], role: "OL", team: "O", x: CX + dx, y: LOS - 0.8, facing: UP }, null, 1));
  // the rush: two edges and a three-technique; each wins at its own moment (one may never)
  const at = (a, b) => a + s.rng() * (b - a);
  s.pk_rush = [
    { p: makePlayer({ position: "DE", id: "DE-L", role: "DL", team: "D", x: CX - 5.6, y: LOS + 1, facing: DOWN }, null, s.level), ol: 0, side: -1, winAt: at(1.3, 2.8), edge: true },
    { p: makePlayer({ position: "DE", id: "DE-R", role: "DL", team: "D", x: CX + 5.6, y: LOS + 1, facing: DOWN }, null, s.level), ol: 4, side: 1, winAt: at(1.7, 3.6), edge: true },
    { p: makePlayer({ position: "DT", id: "DT-R", role: "DL", team: "D", x: CX + 1.1, y: LOS + 0.9, facing: DOWN }, null, s.level), ol: 3, side: 0, winAt: at(2.0, 4.5), edge: false },
  ];
  // a better rush on a better level wins sooner
  s.pk_rush.forEach((r) => { r.winAt /= clamp(s.level, 0.8, 1.3); });
  s.defs = [
    makePlayer({ position: "CB", id: "CB-L", role: "CB", team: "D", x: CX - 18, y: LOS + 6, facing: DOWN }, null, s.level),
    makePlayer({ position: "CB", id: "CB-R", role: "CB", team: "D", x: CX + 18, y: LOS + 6, facing: DOWN }, null, s.level),
    makePlayer({ position: "FS", id: "FS", role: "S", team: "D", x: CX - 3, y: LOS + 14, facing: DOWN }, null, s.level),
    makePlayer({ position: "MLB", id: "MLB", role: "LB", team: "D", x: CX - 4, y: LOS + 5, facing: DOWN }, null, s.level),
  ];
  s.qb = qb;
  s.you = qb;
  s.clock = 5;
  s.players = [qb, ...s.pk_ol, ...s.pk_rush.map((r) => r.p), ...s.rcv, ...s.defs];
  s.ball = { x: qb.x, y: qb.y, z: 1.4, state: "carried", carrierId: "QB" };
  s.assign = Object.fromEntries([
    ...s.rcv.map((r) => [r.id, { kind: "route" }]), ...s.pk_ol.map((o) => [o.id, { kind: "passPro" }]), ...s.pk_rush.map((r) => [r.p.id, { kind: "rush" }]),
    ["CB-L", { kind: "man" }], ["CB-R", { kind: "man" }], ["FS", { kind: "zone" }], ["MLB", { kind: "zone" }],
  ]);
  s.pk_rush.forEach((r) => { const o = s.pk_ol[r.ol]; o.engagedWith = r.p.id; r.p.blockers = [o.id]; });
}

function tickPocket(s, input, dt) {
  const t = s.sinceSnap, qb = s.qb;
  // receivers and coverage (as in 7-on-7)
  s.rcv.forEach((r) => (s.flight && s.flight.intended === r.id ? seek(r, s.flight.to, 1) : runRoute(r, 0.95)));
  const [cl, cr, fs, lb] = s.defs;
  // the corners play off with a rush coming (a step slower than 7-on-7)
  const man = (d, r) => { const lag = 0.36 / tr(d, "reaction"); seek(d, { x: r.x + r.vx * lag, y: r.y + r.vy * lag + 0.95 }, 0.97, angTo(d, r)); };
  man(cl, s.rcv[0]); man(cr, s.rcv[2]);
  const ballAt = s.flight ? s.flight.to : null;
  seek(fs, ballAt && t > s.flight.t0 + 0.15 ? ballAt : { x: CX + (qb.x - CX) * 0.3, y: LOS + 14 }, 0.9, angTo(fs, qb));
  seek(lb, ballAt && t > s.flight.t0 + 0.2 ? ballAt : { x: CX + (qb.x - CX) * 0.5 - 2, y: LOS + 6 }, 0.8, angTo(lb, qb));

  // the rush: engaged rushers push along their lane (edges come around the corner at the QB's depth, the tackle
  // walks the pile back); a rusher who wins comes straight for the QB
  let pressure = 0;
  s.pk_rush.forEach((r) => {
    const p = r.p, o = s.pk_ol[r.ol];
    if (!r.won && t >= r.winAt && !s.flight) {
      r.won = true; o.engagedWith = null; p.blockers = []; o.stun = 0.6;
      s.pop(r.edge ? `${r.side < 0 ? "Left" : "Right"} edge is loose!` : "Up the middle!");
    }
    if (s.flight) { hold(p, angTo(p, qb)); hold(o, angTo(o, p)); return; }
    if (r.won) {
      const lead = 0.18;
      seek(p, { x: qb.x + qb.vx * lead, y: qb.y + qb.vy * lead }, 1, angTo(p, qb));
      seek(o, p, 0.7, angTo(o, p));
    } else {
      const lane = r.edge ? { x: CX + r.side * clamp(5.6 - t * 0.7, 3.4, 5.6), y: Math.max(qb.y - 0.6, LOS - 6.5 + (1 - t / 3) * 3) } : { x: qb.x + 0.6, y: qb.y + 1.6 };
      seek(p, lane, r.edge ? 0.55 : 0.22, angTo(p, qb));
      // his blocker stays between him and the QB, a yard off him
      const a = angTo(qb, p);
      seek(o, { x: p.x - Math.cos(a) * 1.0, y: p.y - Math.sin(a) * 1.0 }, 0.95, angTo(o, p));
    }
    const d = dist(p, qb);
    if (r.won || d < 1.6) pressure = Math.max(pressure, clamp((2.4 - d) / 1.6, 0, 1));
    // contact: a sack, unless he slips it (once a rusher)
    if (!s.flight && !s.result && p.stun <= 0 && d < 0.95) {
      const slip = clamp(0.12 + (tr(qb, "agility") - 0.95) * 1.4 + (tr(qb, "strength") - 0.9) * 0.3, 0.04, 0.45);
      if (!r.slipped && s.rng() < slip) { r.slipped = true; p.stun = 1.0; s.pop("Slipped the sack!"); }
      else { s.event("sack", { by: p.id }); s.ball.state = "dead"; s.end(false, true, "sack", "Sacked — the pocket caved in."); }
    }
  });
  // the unmatched linemen hold their spots in the pocket
  s.pk_ol.forEach((o, i) => { if (!s.pk_rush.some((r) => r.ol === i)) seek(o, { x: CX + OL_X[i] * 0.95, y: LOS - 1.6 }, 0.6, UP); });
  if (s.result) return;
  s.pressure = pressure;

  if (!s.flight) {
    s.meter = { label: "PRESSURE", value: pressure, color: pressure > 0.66 ? "#f87171" : pressure > 0.33 ? "#f6a21d" : "#4ade80" };
    s.hint = pressure > 0.5 ? "MOVE — SLIDE OR STEP UP!" : "";
    // the CPU QB: hold the spot, slide away from the nearest loose rusher (stepping up first), throw when it's hot
    const cpu = () => {
      const loose = s.pk_rush.filter((r) => r.won).map((r) => r.p).sort((a, b) => dist(a, qb) - dist(b, qb))[0];
      if (t < 0.9) return seek(qb, { x: CX, y: LOS - 6.5 }, 0.8, UP);
      if (loose && dist(loose, qb) < 4.5) {
        const away = angTo(loose, qb);
        const spot = { x: clamp(qb.x + Math.cos(away) * 2.2, CX - 3.5, CX + 3.5), y: clamp(qb.y + Math.max(0.6, Math.sin(away) * 2.2), LOS - 7.5, LOS - 2.6) };
        return seek(qb, spot, 0.75 * clamp(0.75 + (tr(qb, "agility") - 0.9), 0.6, 1.1), UP);
      }
      return hold(qb, UP);
    };
    s.drive(qb, input && { ...input, face: UP }, cpu, UP);
    // stay behind the line
    if (qb.y > LOS - 1.2) { qb.y = LOS - 1.2; if (qb.vy > 0) qb.vy = 0; }
    let to = null, intended = null;
    if (input?.throwTo || input?.aim) {
      const r = input.throwTo ? s.byId[input.throwTo] : null;
      if (r) { intended = r.id; to = s.lead(r); } else { to = input.aim; intended = s.rcv.slice().sort((a, b) => dist(a, to) - dist(b, to))[0].id; }
    } else if (!input && (t > 2.6 - (tr(qb, "reaction") - 1) * 1.5 || (t > 1.6 && pressure > 0.55))) {
      // a better reader finds the open man; a shaky one locks on
      const ranked = s.rcv.map((r) => ({ r, open: Math.min(...s.defs.map((d) => dist(d, r))) })).sort((a, b) => b.open - a.open);
      const best = s.rng() < clamp(0.66 + (tr(qb, "reaction") - 1) * 1.0, 0.4, 0.92) ? ranked[0] : ranked[1 + Math.floor(s.rng() * 2)];
      intended = best.r.id; to = s.lead(best.r);
    }
    if (to) { s.pk_pressureAtThrow = pressure; s.throwBall(to, intended); }
    if (!s.flight && t > s.clock) { s.event("sack", { by: "DE-L" }); s.ball.state = "dead"; s.end(false, true, "clock", "Held it too long — the 5-second clock hit zero."); }
    return;
  }
  // the ball's up
  s.meter = null; s.hint = "";
  hold(qb, UP);
  const u = clamp((t - s.flight.t0) / s.flight.air, 0, 1);
  s.ball.x = s.flight.from.x + (s.flight.to.x - s.flight.from.x) * u;
  s.ball.y = s.flight.from.y + (s.flight.to.y - s.flight.from.y) * u;
  s.ball.z = 1.8 + Math.sin(u * Math.PI) * Math.min(7, 1.5 + s.flight.len * 0.18);
  s.marks = [ringOf(s.flight.to.x, s.flight.to.y, 0.9, "rgba(246,162,29,.9)")];
  if (u >= 1) {
    const hot = s.pk_pressureAtThrow ?? 0;
    s.catchPoint(s.byId[s.flight.intended], s.defs, s.flight.to);
    // thrown with a man in his face: a good passer still drives it; a shaky one sails it
    // off-platform in a moving pocket: the accurate ones still put it on him
    if (s.result && s.result.type === "catch" && s.rng() > 0.68 + s.acc * 0.25) {
      s.result = { win: false, big: false, grade: 0.3, type: "incomplete", text: "Off target." };
    }
    if (s.result && s.result.type === "catch" && hot > 0.3 && s.rng() < hot * clamp(1.45 - s.acc * 1.25 - s.onRun * 0.3, 0.04, 0.8)) {
      s.result = { win: false, big: false, grade: 0.3, type: "incomplete", text: "Sailed it under pressure." };
    }
    if (s.result) s.result.text = `${s.result.text} ${s.concept}${hot > 0.5 ? ", under fire" : ""}, ${t.toFixed(1)} s.`;
  }
}

// ── RB · vision ─────────────────────────────────────────────────────────────────────────────────────────────────
// Six gaps, left to right: C, B, A | A, B, C.
const GAPS = [
  { id: "C-L", dx: -5 }, { id: "B-L", dx: -3 }, { id: "A-L", dx: -1 }, { id: "A-R", dx: 1 }, { id: "B-R", dx: 3 }, { id: "C-R", dx: 5 },
];
const DL_X = [-5.2, -1.2, 1.2, 5.2];

function setupVision(s, pr) {
  s.playType = "run";
  const rb = makePlayer({ position: "RB", id: "RB", role: "RB", team: "O", x: CX, y: LOS - 6, facing: UP }, prospectTraits(pr, "RB"));
  rb.hasBall = true;
  s.rb = rb; s.you = rb;
  s.rv_ol = OL_X.map((dx, i) => makePlayer({ position: "OL", id: OL_IDS[i], role: "OL", team: "O", x: CX + dx, y: LOS - 0.8, facing: UP }, null, 1));
  s.rv_dl = DL_X.map((dx, i) => makePlayer({ position: i === 0 || i === 3 ? "DE" : "DT", id: ["DE-L", "DT-L", "DT-R", "DE-R"][i], role: "DL", team: "D", x: CX + dx, y: LOS + 0.9, facing: DOWN }, null, s.level));
  s.rv_lb = [
    makePlayer({ position: "MLB", id: "MLB", role: "LB", team: "D", x: CX - 1.8, y: LOS + 4.6, facing: DOWN }, null, s.level),
    makePlayer({ position: "WLB", id: "WLB", role: "LB", team: "D", x: CX + 2.6, y: LOS + 4.8, facing: DOWN }, null, s.level),
  ];
  s.rv_open = Math.floor(s.rng() * GAPS.length);
  s.rv_openAt = 0.65 + s.rng() * 0.35;
  s.rv_closeAt = GAPS.map(() => s.rv_openAt + 0.15 + s.rng() * 0.35);
  // the CPU back's read: vision + instincts find the right hole; patience is part of it
  const read = clamp(0.6 + (tr(rb, "vision") - 1) * 0.8 + (tr(rb, "reaction") - 1) * 0.3, 0.38, 0.7);
  s.rv_cpuGap = s.rng() < read ? s.rv_open : clamp(s.rv_open + (s.rng() < 0.5 ? -1 : 1), 0, GAPS.length - 1);
  s.rv_cpuWait = s.rv_openAt + 0.05 + s.rng() * 0.35 - (tr(rb, "reaction") - 1) * 0.3;
  s.players = [rb, ...s.rv_ol, ...s.rv_dl, ...s.rv_lb];
  s.ball = { x: rb.x, y: rb.y, z: 1, state: "carried", carrierId: "RB" };
  s.assign = Object.fromEntries([["RB", { kind: "carry" }], ...s.rv_ol.map((o) => [o.id, { kind: "runBlock" }]), ...s.rv_dl.map((d) => [d.id, { kind: "rush" }]), ...s.rv_lb.map((l) => [l.id, { kind: "fill" }])]);
  // each tackle and guard on a lineman; the center climbs
  [[0, 0], [1, 1], [3, 2], [4, 3]].forEach(([o, d]) => { s.rv_ol[o].engagedWith = s.rv_dl[d].id; s.rv_dl[d].blockers = [s.rv_ol[o].id]; });
  s.marks = GAPS.map((g) => ringOf(CX + g.dx, LOS, 0.75, "rgba(255,255,255,.45)"));
  s.rv_free = null; // the backer the climbing center doesn't get
}
// How open a gap is at time t: 0 (shut) … 1 (a hole).
function openness(s, i, t) {
  if (i === s.rv_open) {
    if (t < s.rv_openAt) return 0.35;
    if (t < s.rv_openAt + 1.7) return clamp(0.35 + (t - s.rv_openAt) / 0.3 * 0.65, 0.35, 1);
    return clamp(1 - (t - s.rv_openAt - 1.7) / 0.5, 0.15, 1); // the backers scrape over it
  }
  const c = s.rv_closeAt[i];
  return t < c ? 0.45 : clamp(0.45 - (t - c) / 0.3 * 0.45, 0, 0.45);
}
function tickVision(s, input, dt) {
  const t = s.sinceSnap, rb = s.rb;
  const gx = CX + GAPS[s.rv_open].dx;
  const o = openness(s, s.rv_open, t);
  // the line: the open gap's defenders get moved out of it; the rest squeeze and the pile walks into the backfield
  s.rv_dl.forEach((d, i) => {
    const home = CX + DL_X[i];
    const away = Math.abs(home - gx) < 3.2 && t > s.rv_openAt ? Math.sign(home - gx || 1) * 1.7 * clamp((o - 0.35) / 0.65, 0, 1) : 0;
    const wash = Math.min(1.6, Math.max(0, t - 0.3) * 0.9) * (away ? 0.3 : 1);
    if (d.stun > 0 || d.rv_shed) return seek(d, rb, 0.9, angTo(d, rb));
    seek(d, { x: home + away, y: LOS + 0.6 - wash }, 0.55, angTo(d, rb));
    return undefined;
  });
  s.rv_ol.forEach((ol, i) => {
    const d = s.rv_dl.find((x) => x.id === ol.engagedWith);
    if (d) { const a = angTo(rb, d); seek(ol, { x: d.x - Math.cos(a) * 0.95, y: d.y - Math.sin(a) * 0.95 }, 0.8, angTo(ol, d)); return; }
    // the center climbs to the backer nearest the hole once it opens
    if (t > s.rv_openAt * 0.8) {
      if (!s.rv_climb) s.rv_climb = s.rv_lb.slice().sort((a, b) => Math.abs(a.x - gx) - Math.abs(b.x - gx))[0];
      const l = s.rv_climb;
      seek(ol, l, 0.9, angTo(ol, l));
      if (dist(ol, l) < 1.1 && !ol.engagedWith) { ol.engagedWith = l.id; l.blockers = [ol.id]; }
    } else hold(ol, UP);
  });
  const free = s.rv_lb.find((l) => l !== s.rv_climb) || s.rv_lb[1];
  // the climbed-on backer sheds a beat later and chases
  const climbed = s.rv_climb;
  if (climbed && climbed.blockers?.length && t > s.rv_openAt + 0.9 + 0.4 / tr(climbed, "shed")) {
    const ol = s.byId[climbed.blockers[0]]; if (ol) ol.engagedWith = null;
    climbed.blockers = []; climbed.rv_loose = true;
  }
  s.rv_lb.forEach((l) => {
    if (l.rv_loose) return seek(l, { x: rb.x + rb.vx * 0.3, y: rb.y + rb.vy * 0.3 }, 1, angTo(l, rb));
    if (l.blockers?.length && l !== free) { const ol = s.byId[l.blockers[0]]; seek(l, { x: rb.x, y: Math.max(LOS + 1, ol.y + 1) }, 0.25, angTo(l, rb)); return; }
    // read, scrape with the ball, downhill once he's through
    if (t < 0.25 / tr(l, "reaction")) return hold(l, angTo(l, rb));
    const past = rb.y > LOS - 0.5;
    const lead = past ? 0.35 : 0.15;
    seek(l, { x: rb.x + rb.vx * lead, y: past ? rb.y + rb.vy * lead + 0.4 : LOS + 2.8 }, past ? 1 : 0.8, angTo(l, rb));
    return undefined;
  });

  // the back: the user, or the CPU's read
  const cpu = () => {
    const g = CX + GAPS[s.rv_cpuGap].dx;
    if (rb.y < LOS - 0.6 && t < s.rv_cpuWait) return seek(rb, { x: CX + (g - CX) * 0.35, y: LOS - 3.2 }, 0.55);
    if (rb.y < LOS - 0.9 && Math.abs(rb.x - g) > 0.45) return seek(rb, { x: g, y: LOS - 1.3 }, 1); // get square to the hole
    if (rb.y < LOS + 0.4) return seek(rb, { x: g, y: LOS + 1 }, 1);
    const near = free && dist(free, rb) < 3.5;
    if (near && !s.rv_cut) s.rv_cut = s.t;
    return seek(rb, { x: rb.x + (near ? Math.sign(rb.x - free.x || 1) * 2.2 : 0), y: rb.y + 6 }, 1);
  };
  s.drive(rb, input, cpu);
  if (input?.action) s.rv_hit = s.t;

  // the hole he picked, when he gets to the line
  if (!s.rv_through && rb.y > LOS - 0.6) {
    const gi = GAPS.map((g, i) => ({ i, d: Math.abs(rb.x - (CX + g.dx)) })).sort((a, b) => a.d - b.d)[0].i;
    const op = openness(s, gi, t);
    s.rv_through = { gi, op };
    const right = gi === s.rv_open;
    // a closed or not-yet-open hole: the wash gets him at the line (balance and strength fight through it)
    const pStop = clamp(0.95 - op * 1.05 - (tr(rb, "balance") - 1) * 0.6 - (tr(rb, "strength") - 0.95) * 0.5, 0.05, 0.95);
    if (s.rng() < pStop) {
      s.event("tackle", { by: s.rv_dl[0].id, carrier: "RB" });
      s.ball.state = "dead";
      const early = right && t < s.rv_openAt;
      return s.end(false, op < 0.2, "wash", early ? "Too fast — pressed it before it opened." : right ? "Hit it late — it closed." : `Wrong hole (${GAPS[gi].id}). The ${GAPS[s.rv_open].id} opened.`);
    }
    s.pop(right && op > 0.8 ? `Hit the ${GAPS[gi].id}!` : "Fought through the wash!");
    if (!right || op < 0.8) s.rv_slowed = true;
    // the defenders he's past chase from behind
    s.rv_dl.forEach((d) => { if (Math.abs(d.x - rb.x) < 2.5 && s.rng() < 0.4) d.rv_shed = true; });
  }
  // once he's through: one shot each for the free backer (and anybody who shed)
  if (s.rv_through) {
    const yards = rb.y - LOS;
    const chasers = [free, ...s.rv_lb.filter((l) => l.rv_loose), ...s.rv_dl.filter((d) => d.rv_shed)];
    chasers.forEach((c) => {
      if (s.result || c.stun > 0 || c.rv_tried || dist(c, rb) > 0.85) return;
      c.rv_tried = true;
      const cut = (s.rv_hit && s.t - s.rv_hit < 0.45) || (s.rv_cut && s.t - s.rv_cut < 0.5 && !input);
      const p = clamp(0.7 + (tr(c, "tackling") - 1) * 0.6 + (tr(c, "strength") - tr(rb, "strength")) * 0.3 - (tr(rb, "agility") - 1) * 0.4 - (tr(rb, "balance") - 1) * 0.4 - (cut ? 0.16 : 0) + (s.rv_slowed ? 0.12 : 0) - (c.rv_shed ? 0.15 : 0), 0.1, 0.92);
      if (s.rng() < p) {
        s.event("tackle", { by: c.id, carrier: "RB" });
        s.ball.state = "dead";
        // falls forward: strength and balance finish runs
        const fall = clamp(2.2 + (tr(rb, "strength") - 0.9) * 1.2 + (tr(rb, "balance") - 1) * 0.6, 0.5, 2.8);
        const gained = rb.y - LOS + fall;
        s.end(gained >= 4, gained >= 8, "tackle", `${gained >= 0 ? Math.round(gained) : 0} yards — ${gained >= 4 ? "a good run" : "stopped short"}.`);
      } else {
        s.event("missedTackle", { by: c.id, carrier: "RB" });
        c.stun = 1.2;
        s.pop(cut ? "Made him miss!" : "Broke it!");
      }
    });
    if (!s.result && yards >= 10) { s.event("through", { by: "RB" }); s.end(true, true, "breakaway", `${Math.round(yards)}+ yards — into the secondary.`); }
  }
  if (!s.result && (rb.x < CX - 10 || rb.x > CX + 10)) s.end((rb.y - LOS) >= 4, false, "out", `Bounced it outside — ${Math.max(0, Math.round(rb.y - LOS))} yards.`);
  if (!s.result && !s.rv_through && t > 3.4) { s.ball.state = "dead"; s.event("tackle", { by: "DT-L", carrier: "RB" }); s.end(false, true, "tfl", "Danced in the backfield — dropped for a loss."); }
  if (!s.result && t > 7) s.end(rb.y - LOS >= 4, false, "stall", `${Math.max(0, Math.round(rb.y - LOS))} yards.`);
  // the gaps: neutral rings; the one that opens shows a faint green once it's really open
  s.marks = GAPS.map((g, i) => ringOf(CX + g.dx, LOS, 0.75, i === s.rv_open && openness(s, i, t) > 0.85 ? "rgba(120,230,150,.6)" : "rgba(255,255,255,.45)"));
  s.hint = !s.rv_through && t < s.rv_openAt ? "PATIENCE…" : "";
  return undefined;
}

// ── WR · run after catch ────────────────────────────────────────────────────────────────────────────────────────
function setupRac(s, pr) {
  const pos = pr.pos === "TE" ? "TE" : "WR";
  const x0 = CX - 11;
  const wr = makePlayer({ position: pos, id: pos === "TE" ? "Y" : "X", role: "WR", team: "O", x: x0, y: LOS - 0.6, facing: UP }, prospectTraits(pr, pos));
  s.wr = wr; s.you = wr;
  s.rc_route = s.rng() < 0.5 ? "slant" : "quickOut";
  wr.route = routePoints(s.rc_route, x0); wr.wpi = 0;
  s.rc_defs = [
    makePlayer({ position: "CB", id: "CB-L", role: "CB", team: "D", x: x0 + 0.5, y: LOS + 6.5, facing: DOWN }, null, s.level),
    makePlayer({ position: "SS", id: "SS", role: "S", team: "D", x: CX - 4, y: LOS + 13, facing: DOWN }, null, s.level),
  ];
  s.qbSpot = { x: CX, y: LOS - 4 };
  s.players = [wr, ...s.rc_defs];
  s.ball = { x: CX, y: LOS - 4, z: 1.6, state: "held", carrierId: null };
  s.assign = { [wr.id]: { kind: "route" }, "CB-L": { kind: "man" }, SS: { kind: "zone" } };
  s.rc_juke = s.rng() < 0.5 ? -1 : 1;
}
function tickRac(s, input, dt) {
  const t = s.sinceSnap, wr = s.wr;
  // the throw at 0.15 s, caught at ~0.6 s — it's all after the catch
  if (!s.flight && t >= 0.15) {
    const air = 0.45;
    const to = { x: wr.x + wr.vx * air + (s.rc_route === "slant" ? 0.4 : 0), y: wr.y + wr.vy * air + 0.3 };
    s.flight = { from: { ...s.qbSpot }, to, t0: t, air };
    s.ball.state = "air";
    s.event("throw", { intended: wr.id });
  }
  if (s.flight && !s.rc_caught) {
    const u = clamp((t - s.flight.t0) / s.flight.air, 0, 1);
    s.ball.x = s.flight.from.x + (s.flight.to.x - s.flight.from.x) * u;
    s.ball.y = s.flight.from.y + (s.flight.to.y - s.flight.from.y) * u;
    s.ball.z = 1.6 + Math.sin(u * Math.PI) * 1.2;
    s.marks = [ringOf(s.flight.to.x, s.flight.to.y, 0.8, "rgba(246,162,29,.9)")];
    seek(wr, s.flight.to, 1);
    if (u >= 1) {
      const drop = clamp(0.06 - (tr(wr, "hands") - 1) * 0.25, 0.01, 0.14);
      if (s.rng() < drop) { s.ball.state = "dead"; return s.end(false, true, "drop", "Dropped it — never got to run."); }
      s.rc_caught = { y: wr.y, t: s.t };
      s.ball.state = "carried"; s.ball.carrierId = wr.id; wr.hasBall = true;
      s.event("catch", { by: wr.id });
      s.marks = [];
    }
  }
  // the defenders: off coverage reads it and drives; the safety comes down on an angle
  s.rc_defs.forEach((d, i) => {
    if (d.stun > 0) return seek(d, wr, 0.5, angTo(d, wr));
    const lead = s.rc_caught ? 0.28 + i * 0.25 : 0.1;
    const start = i === 0 ? 0.2 / tr(d, "reaction") : 0.35;
    if (t < start) return hold(d, angTo(d, wr));
    return seek(d, { x: wr.x + wr.vx * lead, y: wr.y + wr.vy * lead + (s.rc_caught ? 0 : 1.2) }, 1, angTo(d, wr));
  });
  // the receiver: the route, then after the catch the user — or the CPU making one miss
  const cpu = () => {
    if (!s.rc_caught) return runRoute(wr, 1);
    const near = s.rc_defs.filter((d) => d.stun <= 0).sort((a, b) => dist(a, wr) - dist(b, wr))[0];
    const close = near && dist(near, wr) < 3;
    if (close && !s.rc_cut) { s.rc_cut = s.t; s.rc_juke = Math.sign(wr.x - near.x) || s.rc_juke; }
    return seek(wr, { x: clamp(wr.x + (close ? s.rc_juke * 2.4 : 0), 2, 51), y: wr.y + 6 }, 1);
  };
  if (!s.rc_caught && input) runRoute(wr, 1); // he's on his route until the ball's in his hands
  else s.drive(wr, input, cpu);
  if (input?.action && s.rc_caught) s.rc_hit = s.t;
  if (!s.rc_caught) return undefined;

  const yac = wr.y - s.rc_caught.y;
  s.rc_defs.forEach((d) => {
    if (s.result || d.stun > 0 || d.rc_tried || dist(d, wr) > 0.85) return;
    d.rc_tried = true;
    const move = (s.rc_hit && s.t - s.rc_hit < 0.45) || (!input && s.rc_cut && s.t - s.rc_cut < 0.6 && s.rng() < 0.55);
    const p = clamp(0.68 + (tr(d, "tackling") - 1) * 0.6 + (tr(d, "strength") - tr(wr, "strength")) * 0.25 - (tr(wr, "agility") - 1) * 0.3 - (tr(wr, "balance") - 1) * 0.3 - (move ? 0.17 : 0), 0.1, 0.92);
    if (s.rng() < p) {
      s.event("tackle", { by: d.id, carrier: wr.id });
      s.ball.state = "dead";
      s.end(yac >= 5, yac >= 10, "tackle", `${Math.max(0, Math.round(yac))} yards after the catch${yac >= 5 ? "." : " — wrapped up."}`);
    } else {
      s.event("missedTackle", { by: d.id, carrier: wr.id });
      d.stun = 1.2;
      s.pop(move ? "Made him miss!" : "Broke the tackle!");
    }
  });
  if (!s.result && yac >= 12) { s.event("through", { by: wr.id }); s.end(true, true, "breakaway", `${Math.round(yac)}+ after the catch — gone.`); }
  if (!s.result && (wr.x < 0.5 || wr.x > 52.8)) s.end(yac >= 5, false, "out", `Out of bounds — ${Math.max(0, Math.round(yac))} after the catch.`);
  if (!s.result && t > 7) s.end(yac >= 5, false, "stall", `${Math.max(0, Math.round(yac))} after the catch.`);
  s.hint = s.rc_defs.some((d) => d.stun <= 0 && !d.rc_tried && dist(d, wr) < 2.2) ? "MAKE HIM MISS!" : "";
  return undefined;
}

export const OFFENSE_GAMES = [
  { id: "qbPocket", title: "POCKET MOVEMENT", pos: ["QB"], side: "O", scheme: "keys", clickAims: true, risk: 1.1,
    how: "WASD / arrows: slide and step up away from the rush — contact is a sack, pressure hurts your accuracy. Click a spot or 1, 2, 3 to throw. Five seconds.",
    touch: "Slide with the pad, away from the rush. Tap a receiver button to throw.",
    train: ["saq", "throwOnRun", "instincts"], cam: { pitch: 40, dist: 21, yaw: 0, ahead: 5 },
    setup: setupPocket, tick: tickPocket },
  { id: "rbVision", title: "VISION", pos: ["RB"], side: "O", scheme: "keys", risk: 1,
    how: "WASD / arrows. Six holes — one opens, the rest close a beat later. Be patient, hit the right one, then beat the backer. Space: cut on him. 4+ yards wins.",
    touch: "Steer with the pad. Wait for the hole. CUT when the backer's on you.", buttons: [{ label: "CUT", input: "action" }],
    train: ["instincts", "saq", "contactBalance"], cam: { pitch: 26, dist: 14, yaw: 0, ahead: 3 },
    setup: setupVision, tick: tickVision },
  { id: "wrRac", title: "RUN AFTER CATCH", pos: ["WR", "TE"], side: "O", scheme: "keys", risk: 0.9,
    how: "The quick one's coming right away. After the catch: WASD / arrows, Space to juke / stiff-arm right as a tackler gets to you. 5+ yards after the catch wins.",
    touch: "Steer with the pad. MOVE as a tackler gets to you.", buttons: [{ label: "MOVE", input: "action" }],
    train: ["contactBalance", "saq", "explosiveness"], cam: { pitch: 24, dist: 13, yaw: 18, ahead: 3 },
    setup: setupRac, tick: tickRac },
];
