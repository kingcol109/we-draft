// src/sim/ai/qb.js
// ── The computer QB. Same body and the same honesty rule as everyone else:
// he decides only from what he can see (his perception memory of the
// defense) plus what he knows — his own receivers' routes and the concept's
// read card (ai/qbReads.js).
//
//   Pre-snap   — the shell (how many deep safeties), the side to work, each
//                receiver's leverage; a leverage alert can jump the line.
//   Drop       — the card's timing; his eyes go to the first read on the way.
//   Read       — one receiver at a time. He throws when the window holds: the
//                ball, solved like any real throw, gets to the catch point
//                (and past every defender's lane) before a defender can.
//                Leverage is in that sum, not bolted on: a defender whose hips
//                are on the wrong side of the break has to turn first.
//   Processing — how long each read takes, and how early he trusts the break:
//                a fast processor throws before the receiver turns (the ball
//                arrives as he comes out of it); a slow one waits to see him
//                open, and the window has started closing.
//   Pocket presence — feeling rushers he can't see, and what he does about
//                it: climb, slide, reset and keep his eyes downfield (good) —
//                or drift back into the edge rush, drop his eyes, bail out of
//                a clean pocket, hold it into the sack (poor).
//   Risk       — how tight a window he'll throw into (gunslinger ↔ game manager).
//
// Every decision is written to world.qbPlan.trace (and the play log) — the
// We-Draft U overlay and the tuning both read it. ──

import { TUNING } from "../config.js";
import { CX, LOS, FIELD, OL_SPLIT } from "../field.js";
import { angDiff, clamp, fmt } from "../math.js";
import { physOf } from "../player.js";
import { ROUTES, FORMATIONS } from "../playbook.js";
import { solveThrow } from "../systems/ball.js";
import { cardFor } from "./qbReads.js";

const DEFAULTS = { processing: 70, pocketPresence: 70, risk: 50 };
const DEF_TOP = 8.2; // yd/s a defender closes at (a hair under the league's top speed: he's turning)
const DEF_ACC = 6.5;
const REACH = 1.5; // yd: close enough at the catch to contest it (catching.js contests inside 1.8)
const LANE_REACH = 0.7;
const HANDS_UP = 2.8; // yd: a ball under this height can be tipped/picked in the lane

export function qbRatings(world) {
  const r = { ...DEFAULTS, ...(world.config.qb || {}) };
  return { processing: clamp(r.processing / 100, 0, 1), presence: clamp(r.pocketPresence / 100, 0, 1), risk: clamp(r.risk / 100, 0, 1) };
}

// ── Time to cover d yards from speed v0 (accelerating to top). ──
function cover(d, v0, top = DEF_TOP, acc = DEF_ACC) {
  if (d <= 0) return 0;
  v0 = clamp(v0, 0, top);
  const t1 = (top - v0) / acc;
  const d1 = v0 * t1 + 0.5 * acc * t1 * t1;
  if (d <= d1) return (-v0 + Math.sqrt(v0 * v0 + 2 * acc * d)) / acc;
  return t1 + (d - d1) / top;
}

// How long a defender (as the QB perceives him) needs to get a hand on point P.
// He has to see it, turn his hips if they're the wrong way, then run.
function reachTime(m, P, react, reach = REACH) {
  const d = Math.hypot(P.x - m.x, P.y - m.y) - reach;
  if (d <= 0) return 0;
  const sp = Math.hypot(m.vx, m.vy);
  const dir = Math.atan2(P.y - m.y, P.x - m.x);
  const heading = sp > 1 ? Math.atan2(m.vy, m.vx) : m.facing;
  const off = Math.abs(angDiff(dir, heading));
  const along = sp > 1 ? Math.max(0, Math.cos(off)) * sp : 0;
  const turn = (off / Math.PI) * (sp > 1 ? 0.55 : 0.3); // flipping the hips at speed costs more than turning from a stand
  return react + turn + cover(d, along);
}

// ── Where a receiver's route takes him: waypoints from where he is through
// the rest of his landmarks (the same legs ai/routes.js runs). ──
function routePath(p, world) {
  const legs = ROUTES[p.assignment.route] || [];
  const r = p.route || { idx: 0, breakPt: { x: p.home.x, y: p.home.y }, legStart: world.t };
  const side = Math.sign(p.home.x - CX) || 1;
  const qb = world.byId.QB;
  let bp = { x: r.breakPt.x, y: r.breakPt.y };
  let cur = { x: p.x, y: p.y };
  const pts = [{ x: cur.x, y: cur.y, pause: 0, brk: false }];
  for (let i = r.idx; i < legs.length; i++) {
    const leg = legs[i];
    let end = null;
    let pause = 0;
    let brk = true;
    switch (leg.type) {
      case "stem":
        end = { x: leg.fromBreak ? bp.x : p.home.x, y: Math.max(cur.y, LOS + leg.depth) };
        pause = leg.sink ? 0.18 : 0.04;
        brk = false;
        break;
      case "angle": {
        const a = (leg.deg * Math.PI) / 180;
        const toward = leg.boot ? -(world.fakeSide || 1) : leg.dir === "in" ? -side : side;
        end = { x: clamp(bp.x + toward * Math.sin(a) * leg.length, 1.5, FIELD.width - 1.5), y: bp.y + Math.cos(a) * leg.length };
        break;
      }
      case "comeback": {
        const g = Math.atan2(qb.y - bp.y, qb.x - bp.x);
        end = { x: bp.x + Math.cos(g) * leg.dist, y: bp.y + Math.sin(g) * leg.dist };
        pause = 0.2;
        break;
      }
      case "settle":
        pts.push({ x: cur.x, y: cur.y, pause: 99, brk: false });
        return pts;
      case "vertical":
        end = { x: leg.fromBreak ? bp.x : clamp(p.home.x - side * (leg.inset || 0), 2, FIELD.width - 2), y: cur.y + 40 };
        brk = !!leg.fromBreak;
        break;
      case "spot":
        end = { x: clamp(p.home.x + side * leg.dx, 1.5, FIELD.width - 1.5), y: LOS + leg.dy };
        break;
      case "wait":
      case "kickFake":
        end = { ...cur };
        pause = Math.max(0, leg.dur - (i === r.idx ? world.t - r.legStart : 0));
        brk = false;
        break;
      default:
        end = { x: cur.x, y: cur.y + 10 };
    }
    pts.push({ ...end, pause, brk });
    bp = end;
    cur = end;
  }
  // Past the last landmark: keep going the way he's going.
  const sp = Math.hypot(p.vx, p.vy);
  if (pts.length === 1 && sp > 0.5) pts.push({ x: p.x + (p.vx / sp) * 30, y: p.y + (p.vy / sp) * 30, pause: 0, brk: false });
  return pts;
}

// Position along the path at time t, and when he comes into his first real
// break. Real kinematics: he's at his current speed now, accelerates toward
// top speed, and gives speed back at each break (a 90° cut keeps about a
// third of it; a hitch is a stop).
function makeProjector(p, world) {
  const pts = routePath(p, world);
  const ph = physOf(p);
  const top = ph.top;
  const acc = Math.max(3, ph.accel);
  let v = Math.hypot(p.vx, p.vy);
  const seg = [];
  let t = 0;
  let breakAt = null;
  let prevDir = Math.hypot(p.vx, p.vy) > 0.5 ? Math.atan2(p.vy, p.vx) : Math.PI / 2;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > 0.05) {
      const dir = Math.atan2(b.y - a.y, b.x - a.x);
      const turn = Math.abs(angDiff(dir, prevDir));
      if (turn > 0.5) v *= clamp(Math.cos(turn) * 0.7 + 0.35, 0.15, 1);
      prevDir = dir;
      if (b.brk && breakAt === null) breakAt = t;
      // time to run len from v, accelerating to top
      const t1 = (top - v) / acc;
      const d1 = v * t1 + 0.5 * acc * t1 * t1;
      const dt = len <= d1 ? (-v + Math.sqrt(v * v + 2 * acc * len)) / acc : t1 + (len - d1) / top;
      seg.push({ a, b, t0: t, t1: t + dt, v0: v, len });
      t += dt;
      v = Math.min(top, v + acc * dt);
    }
    if (b.pause) {
      seg.push({ a: b, b, t0: t, t1: t + b.pause, v0: 0, len: 0 });
      t += b.pause;
      v = b.pause > 0.1 ? 0.5 : v;
    }
  }
  const at = (tt) => {
    for (const s of seg) {
      if (tt <= s.t1) {
        if (!s.len) return { x: s.a.x, y: s.a.y };
        const tau = tt - s.t0;
        const t1 = (top - s.v0) / acc;
        const d = tau <= t1 ? s.v0 * tau + 0.5 * acc * tau * tau : s.v0 * t1 + 0.5 * acc * t1 * t1 + top * (tau - t1);
        const u = clamp(d / s.len, 0, 1);
        return { x: s.a.x + (s.b.x - s.a.x) * u, y: s.a.y + (s.b.y - s.a.y) * u };
      }
    }
    const last = pts[pts.length - 1];
    return { x: last.x, y: last.y };
  };
  return { at, breakAt: breakAt ?? 0 };
}

const BREAK_KIND = (route) => {
  const legs = ROUTES[route] || [];
  for (const l of legs) {
    if (l.type === "comeback" || l.type === "settle") return "back";
    if (l.type === "angle") return l.dir === "in" ? "in" : "out";
    if (l.type === "vertical") return "vertical";
    if (l.type === "spot") return l.dx < 0 ? "in" : "out";
  }
  return "vertical";
};

// The defender over a receiver, as the QB sees him, and his leverage.
function leverageOf(qb, r) {
  const side = Math.sign(r.home.x - CX) || 1;
  let best = null;
  for (const [id, m] of Object.entries(qb.perception.memory)) {
    if (m.conf < 0.3) continue;
    const dy = m.y - r.y;
    if (dy < -1 || dy > 13) continue;
    const dx = (m.x - r.x) * side; // + = outside him
    const d = Math.hypot(dx, dy * 0.6);
    if (Math.abs(dx) < 4.5 && (!best || d < best.d)) best = { id, d, dx, cushion: dy };
  }
  if (!best) return { lev: "none", cushion: 99, id: null };
  const lev = best.dx > 0.45 ? "outside" : best.dx < -0.45 ? "inside" : "head-up";
  return { lev, cushion: best.cushion, id: best.id, press: best.cushion < 2.5 };
}

const favorable = (kind, L, shell) =>
  (kind === "in" && L.lev === "outside") ||
  (kind === "out" && L.lev === "inside") ||
  (kind === "back" && L.cushion > 6) ||
  (kind === "vertical" && L.press && shell < 2) ||
  L.lev === "none";

// ── The plan, made once at the snap from what he saw pre-snap. ──
function makePlan(qb, world) {
  const card = cardFor(world.config.play);
  const R = qbRatings(world);
  const strong = (FORMATIONS[world.config.formation] || {}).strong || 1;
  const sideOf = (p) => ((Math.sign(p.home.x - CX) || 1) === strong ? "strong" : "weak");
  const eligible = world.offense.filter((p) => p.assignment.kind === "route");
  // Shell: deep safeties he can see (9+ yd off, between the numbers).
  let shell = 0;
  for (const m of Object.values(qb.perception.memory)) if (m.conf > 0.3 && m.y > LOS + 9 && Math.abs(m.x - CX) < 14) shell++;
  shell = Math.min(2, shell);
  const plan = { card, R, shell, trace: [], idx: 0, readStart: null, reads: [], cycle: 0, evade: null, thrown: false, eyesDown: false };
  const say = (text) => {
    plan.trace.push({ t: +(world.sinceSnap || 0).toFixed(2), text });
    world.log(qb, "QB read", text);
  };
  plan.say = say;
  say(`Pre-snap: ${shell === 0 ? "no deep safety (zero)" : shell === 1 ? "one-high shell" : "two-high shell"}`);

  if (!card) {
    // No card for this play: read every receiver, deepest-breaking last.
    plan.reads = eligible.map((p) => ({ id: p.id, route: p.assignment.route, rule: "open?" }));
    return plan;
  }
  // Which side to work.
  let side = card.side === "weak" ? "weak" : "strong";
  if (card.side === "best") {
    const score = {};
    for (const s of ["strong", "weak"]) {
      const mine = eligible.filter((p) => sideOf(p) === s);
      let under = 0;
      for (const m of Object.values(qb.perception.memory)) {
        if (m.conf < 0.3 || m.y < LOS || m.y > LOS + 10) continue;
        const sx = (Math.sign(m.x - CX) || 1) === strong ? "strong" : "weak";
        if (sx === s && Math.abs(m.x - CX) > 4) under++;
      }
      score[s] = mine.length - under + 0.3 * mine.filter((p) => favorable(BREAK_KIND(p.assignment.route), leverageOf(qb, p), shell)).length;
    }
    side = score.weak > score.strong ? "weak" : "strong";
    say(`Working the ${side} side (numbers ${fmt(score.strong, 1)} strong vs ${fmt(score.weak, 1)} weak)`);
  }
  const other = side === "strong" ? "weak" : "strong";
  const find = (route, s) => eligible.find((p) => p.assignment.route === route && sideOf(p) === s) || eligible.find((p) => p.assignment.route === route);
  for (const r of card.reads) {
    const p = find(r.route, r.side === "other" ? other : side);
    if (p && !plan.reads.some((q) => q.id === p.id)) plan.reads.push({ id: p.id, route: r.route, rule: r.rule });
  }
  // A leverage alert jumps the line.
  if (card.alert) {
    const p = find(card.alert.route, card.alert.side === "other" ? other : side);
    if (p) {
      const L = leverageOf(qb, p);
      // ...and nobody else sitting in the window the route breaks into.
      const pSide = Math.sign(p.home.x - CX) || 1;
      const help = Object.entries(qb.perception.memory).some(([id, m]) => {
        if (id === L.id || m.conf < 0.3) return false;
        const dx = (m.x - p.x) * pSide; // − = inside him
        const dy = m.y - LOS;
        return dx < -1.5 && dx > -9 && dy > 1 && dy < 9;
      });
      const lev = card.alert.when === "outside" ? L.lev === "outside" : card.alert.when === "press" ? L.press && shell < 2 : favorable(BREAK_KIND(p.assignment.route), L, shell);
      const ok = lev && !help;
      if (ok) {
        plan.reads = [{ id: p.id, route: card.alert.route, rule: card.alert.rule, alert: true }, ...plan.reads.filter((q) => q.id !== p.id)];
        say(`Alert: ${p.id} ${card.alert.route} — ${L.lev} leverage${L.press ? ", press" : ""}`);
      }
    }
  }
  const rb = world.byId.RB;
  if (card.checkdown === "RB" && rb && rb.assignment.kind === "route" && !plan.reads.some((q) => q.id === "RB"))
    plan.reads.push({ id: "RB", route: rb.assignment.route, rule: "Checkdown", checkdown: true });
  // Leverage notes for every read (the overlay draws these).
  for (const q of plan.reads) {
    const p = world.byId[q.id];
    q.kind = BREAK_KIND(q.route);
    q.lev = leverageOf(qb, p);
    q.favorable = favorable(q.kind, q.lev, shell);
  }
  say(`Progression: ${plan.reads.map((q) => `${q.id} ${q.route}${q.favorable ? " (leverage)" : ""}`).join(" → ")}`);
  // Poor pocket presence sometimes feels pressure that isn't there.
  plan.phantomAt = world.rng() < (1 - R.presence) * 0.45 ? 1.2 + world.rng() * 1.0 : null;
  return plan;
}

// ── The throw window for one receiver right now: seconds the ball beats the
// best defender to the catch point or the lane (negative = he gets there
// first). Also the aim and the hold that would do it. ──
function windowFor(qb, world, rcv, R) {
  const proj = makeProjector(rcv, world);
  // How early he trusts the break: a fast processor throws it before the turn.
  const antic = Math.max(0, 0.5 * R.processing - 0.08);
  if (proj.breakAt > antic) return { margin: -9, why: `waiting on the break (${fmt(proj.breakAt, 2)}s)`, early: true };
  // Try the throw a few ways — on a line, firm, with touch over the
  // underneath — and keep whichever wins its window by the most.
  let best = null;
  for (const extra of [0, 0.14, 0.3]) {
    const w = tryThrow(qb, world, proj, extra);
    if (w && (!best || w.margin > best.margin)) best = w;
  }
  return best || { margin: -9, why: "beyond his arm" };
}

function tryThrow(qb, world, proj, extra) {
  let T = 0.6;
  let aim = proj.at(T);
  let sol = null;
  let hold = 0.2;
  for (let k = 0; k < 4; k++) {
    const Rr = Math.hypot(aim.x - qb.x, aim.y - qb.y);
    const u = Math.min(0.85, (Rr < 8 ? 0.04 : Rr < 15 ? 0.14 : Rr < 24 ? 0.3 : 0.48) + extra);
    hold = u * TUNING.ball.fullArcHold;
    sol = solveThrow(qb, aim.x, aim.y, hold);
    T = Rr / Math.max(1, sol.speed * Math.cos(sol.angle)); // the release is instant (engine.throwBall)
    aim = proj.at(T);
    aim = { x: clamp(aim.x, 2.5, FIELD.width - 2.5), y: aim.y }; // lead him to the field, not out of it
  }
  const Rr = Math.hypot(aim.x - qb.x, aim.y - qb.y);
  if (sol.short) return null;
  const g = TUNING.ball.gravity;
  const vc = sol.speed * Math.cos(sol.angle);
  const zAt = (x) => TUNING.ball.releaseHeight + Math.tan(sol.angle) * x - (g * x * x) / (2 * vc * vc);
  let margin = 9;
  let by = null;
  for (const [id, m] of Object.entries(qb.perception.memory)) {
    if (m.conf < 0.25) continue;
    // At the catch point: he reacts to the break / the throw.
    const mc = reachTime(m, aim, 0.22) - T;
    if (mc < margin) { margin = mc; by = { id, where: "catch" }; }
    // In the lane — all the way from the line of scrimmage — wherever the
    // ball is low enough to get a hand on.
    for (let f = 0.06; f < 0.92; f += 0.08) {
      if (zAt(f * Rr) > HANDS_UP) continue;
      const P = { x: qb.x + (aim.x - qb.x) * f, y: qb.y + (aim.y - qb.y) * f };
      const ml = reachTime(m, P, 0.12, LANE_REACH) - T * f;
      if (ml < margin) { margin = ml; by = { id, where: "lane" }; }
    }
  }
  return { margin, aim, hold, T, by, dist: Rr };
}

// ── Pressure: the clock in his head. Rushers he sees come from his eyes;
// the ones he doesn't (the blindside) he feels — late and blurry with poor
// pocket presence, early and sharp with good. ──
function pressureClock(qb, world, plan, at = qb) {
  const R = plan.R;
  const lag = 0.55 - 0.45 * R.presence;
  let clock = 9;
  let who = null;
  for (const d of world.defense) {
    const m = qb.perception.memory[d.id];
    const seen = m && m.vis > 0.3;
    const x = seen ? m.x : d.x - d.vx * lag;
    const y = seen ? m.y : d.y - d.vy * lag;
    const vx = seen ? m.vx : d.vx;
    const vy = seen ? m.vy : d.vy;
    const engaged = seen ? m.engaged : !!d.engagedWith || d.blockers.length > 0;
    if (!seen && R.presence < 0.35 && Math.hypot(d.x - qb.x, d.y - qb.y) > 2.5) continue; // doesn't feel the blindside at all until it's on him
    const dist = Math.hypot(x - at.x, y - at.y);
    if (dist > 12) continue;
    const toward = -((vx * (x - at.x) + vy * (y - at.y)) / Math.max(0.1, dist));
    // One of his linemen standing between them: he has to beat that block first.
    let walled = false;
    if (!engaged)
      for (const o of world.offense) {
        if (o.role !== "OL" && o.id !== "RB") continue;
        const ux = (at.x - x) / Math.max(0.1, dist);
        const uy = (at.y - y) / Math.max(0.1, dist);
        const along = (o.x - x) * ux + (o.y - y) * uy;
        const across = Math.abs((o.x - x) * uy - (o.y - y) * ux);
        if (along > 0.2 && along < dist - 0.4 && across < 1.1) { walled = true; break; }
      }
    let t = engaged || walled ? (dist < 1.9 ? 0.45 + dist * 0.25 : 9) : cover(Math.max(0, dist - 0.9), Math.max(0, toward), 7.8, 6);
    if (t < clock) { clock = t; who = d.id; }
  }
  if (plan.phantomAt && world.sinceSnap > plan.phantomAt && world.sinceSnap < plan.phantomAt + 0.6 && clock > 0.6) { clock = 0.55; who = "phantom"; }
  return { clock, who };
}

function moveTo(p, pt, speedK, face) {
  const ph = physOf(p);
  const d = Math.hypot(pt.x - p.x, pt.y - p.y);
  if (d < 0.15) return { dir: null, speed: 0, face };
  return { dir: Math.atan2(pt.y - p.y, pt.x - p.x), speed: Math.min(ph.top * speedK, 1.2 + 3.2 * d), face };
}

// ── Each step. ──
export function thinkQB(p, world) {
  if (!world.qbPlan) world.qbPlan = makePlan(p, world);
  const plan = world.qbPlan;
  const R = plan.R;
  const card = plan.card || { drop: { time: 1.2, depth: 1.5 } };
  const t = world.sinceSnap;
  const say = plan.say;
  const cur = plan.reads[plan.idx] && world.byId[plan.reads[plan.idx].id];
  const faceRead = cur ? Math.atan2(cur.y - p.y, cur.x - p.x) : Math.PI / 2;

  // 1. Feet: the drop, then the pocket (and pocket presence when it closes).
  const spot = plan.spot || (plan.spot = { x: p.home.x, y: p.home.y - card.drop.depth });
  const pr = pressureClock(p, world, plan);
  const hurry = clamp((1.5 - pr.clock) / 1.1, 0, 1);
  let face = faceRead;
  plan.eyesDown = false;
  if (pr.clock < 0.95 && t > 0.4) {
    // Re-pick the escape every 0.35 s.
    if (!plan.evade || world.t - plan.evade.at > 0.35) {
      const box = 2 * OL_SPLIT + 1.2;
      const cand = [
        { k: "hold", dx: 0, dy: 0 },
        { k: "climb", dx: 0, dy: 1.7 },
        { k: "slide left", dx: -1.9, dy: 0.2 },
        { k: "slide right", dx: 1.9, dy: 0.2 },
        { k: "drift back", dx: 0, dy: -2.0 },
        { k: "escape left", dx: -box - 2.5 - (p.x - CX), dy: -0.4, out: true },
        { k: "escape right", dx: box + 2.5 - (p.x - CX), dy: -0.4, out: true },
      ];
      let best = null;
      for (const c of cand) {
        const at = { x: p.x + c.dx, y: Math.min(p.y + c.dy, LOS - 1.2) };
        let s = pressureClock(p, world, plan, at).clock - Math.hypot(c.dx, c.dy) / 7;
        if (c.k === "drift back") s -= 0.35 * R.presence - 0.15 * (1 - R.presence); // poor feel drifts into the edge rush
        if (c.out && pr.clock > 0.45) s -= 0.5 * R.presence; // good QBs stay in a pocket that's still there
        s += (world.rng() - 0.5) * 0.9 * (1 - R.presence); // poor feel: a guess
        if (!best || s > best.s) best = { ...c, s, at };
      }
      if (!plan.evade || plan.evade.k !== best.k) say(`Pressure (${pr.who}, ${fmt(pr.clock, 2)}s) — ${best.k}`);
      plan.evade = { ...best, at: world.t };
      if (best.out) plan.outside = true;
    }
    // Poor presence drops his eyes to the rush: the progression stops.
    if (R.presence < 0.55) {
      plan.eyesDown = true;
      const d = world.byId[pr.who];
      if (d) face = Math.atan2(d.y - p.y, d.x - p.x);
    }
    const e = plan.evade;
    p.desired = moveTo(p, e.at, 0.85, face);
  } else {
    plan.evade = null;
    // Climb half a yard as he works to his next read (rhythm, and away from the edge).
    const target = { x: spot.x, y: spot.y + Math.min(plan.idx, 2) * 0.5 };
    p.desired = moveTo(p, t < card.drop.time ? spot : target, t < card.drop.time ? 0.95 : 0.6, face);
  }
  if (plan.eyesDown) p.gaze = face;
  p.intent = { key: "cpuQB", label: plan.eyesDown ? "Eyes on the rush" : cur ? `Reading ${cur.id}` : "QB", reason: plan.evade ? plan.evade.k : "in rhythm", since: 0 };

  // 2. Eyes and the throw.
  if (plan.thrown || !world.canThrow() || plan.eyesDown) return;
  const tFirst = card.drop.time * (1 - 0.25 * R.processing);
  if (t < tFirst) return;
  const perRead = 0.8 - 0.45 * R.processing;
  if (plan.readStart == null) plan.readStart = world.t;
  const need = 0.32 - 0.3 * R.risk - 0.14 * hurry - 0.08 * plan.cycle;

  if (cur) {
    // Can he see his man at all? (His eyes have to be on him.)
    const facingOk = Math.abs(angDiff(faceRead, p.facing)) < 0.6;
    const w = facingOk ? windowFor(p, world, cur, R) : { margin: -9, why: "eyes getting there" };
    // Still waiting on his break: stay on him (that's the rhythm of the
    // concept) — unless it's taking far too long.
    if (w.early && world.t - plan.readStart < 1.1) {
      plan.waiting = true;
      return;
    }
    if (plan.waiting) { plan.waiting = false; plan.readStart = world.t; }
    // Set his feet before he lets it go — unless the rush won't give him the time.
    if (w.margin >= need && Math.hypot(p.vx, p.vy) > 1.4 && pr.clock > 0.7 && w.margin > need + 0.12) {
      p.desired = { dir: null, speed: 0, face };
      plan.setting = true;
      return;
    }
    plan.setting = false;
    if (w.margin >= need) return throwIt(p, world, plan, cur, w, `${cur.id} ${plan.reads[plan.idx].route}: window ${fmt(w.margin, 2)}s${w.early ? "" : ""}${plan.reads[plan.idx].alert ? " (alert)" : ""}`);
    if (world.t - plan.readStart > perRead) {
      plan.lastMargin = w.margin;
      say(`${cur.id} covered (${w.by ? `${w.by.id} in the ${w.by.where}` : w.why || "no window"}) → next`);
      plan.idx++;
      plan.readStart = world.t;
      if (plan.idx >= plan.reads.length) {
        plan.idx = 0;
        plan.cycle++;
        say("Progression done — back to the first read");
      }
    }
  }

  // 3. Out of time: throw it away, force it, or eat it.
  if (pr.clock < 0.32 || t > 4.2) {
    let best = null;
    for (const q of plan.reads) {
      const w = windowFor(p, world, world.byId[q.id], R);
      if (!best || w.margin > best.w.margin) best = { q, w };
    }
    if (best && best.w.margin > need - 0.2 && best.w.aim) return throwIt(p, world, plan, world.byId[best.q.id], best.w, `Under pressure — forcing ${best.q.id}`);
    const outside = Math.abs(p.x - CX) > 2 * OL_SPLIT + 1.5;
    if (outside || R.presence > 0.6) {
      plan.thrown = true;
      say(outside ? "Throw it away — out of bounds" : "Throw it away — at a receiver's feet");
      const tx = outside ? (p.x > CX ? FIELD.width + 4 : -4) : CX + Math.sign(p.x - CX || 1) * 14;
      world.throwBall(0.2 * TUNING.ball.fullArcHold, tx, LOS + 9);
    } else if (!plan.ateIt) {
      plan.ateIt = true;
      say("Holds it — nothing there");
    }
  }
}

function throwIt(p, world, plan, rcv, w, why) {
  plan.thrown = true;
  plan.say(`Throw → ${why}`);
  plan.throwAt = world.sinceSnap;
  world.throwBall(w.hold, w.aim.x, w.aim.y);
}
export const _projector = (p, world) => makeProjector(p, world);
