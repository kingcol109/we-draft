// src/sim/drills/games/defense.js — the back seven's games (see positionDrills.js for the GAMES meta and the
// session API; dbMan, man coverage, lives there).
//
//   lbZone   LB · ZONE DROPS (keys): his hook / curl zone, three receivers on a concept, a CPU QB who throws to
//            whoever's open. Space / click breaks on the ball. A throw into his zone is his to defend; a throw
//            elsewhere is graded on how well he played his zone.
//   lbRun    LB · RUN FIT (mouse): the pointer is his body. A guard climbs to him — click as he arrives to engage,
//            ← / → to get off him (tap = chop, double-tap = rip; the RB's side is the right side), then break
//            down: the tackle is a timing click as the back arrives.
//   dbZone   CB / S · ZONE COVERAGE (keys): deep third (corner) / deep half (safety). A vertical and a second
//            route stress it; stay deeper than the deepest man in your zone, Space / click to break on the ball.
import {
  LOS, CX, clamp, dist, angTo, UP, DOWN, prospectTraits, makePlayer, seek, hold, tr, routePoints, runRoute,
} from "../kit.js";

// ── Shared: zones, the CPU QB, the flight.
const inRect = (p, r, pad = 0) => p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.y >= r.y0 - pad && p.y <= r.y1 + pad;
const rectPoly = (r) => [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }];
const center = (r) => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
// Where a receiver was a beat ago (a defender's read lags by his reaction).
const stale = (r, lag) => ({ x: r.x - (r.vx || 0) * lag, y: r.y - (r.vy || 0) * lag });
// A zone defender: underneath (hook) sits between the threat and the QB; deep stays over the top of the deepest.
function zoneSpot(d, rect, recs, qb, lag, deep) {
  const mine = recs.filter((r) => inRect(r, rect, 2));
  if (!mine.length) return deep ? { x: center(rect).x, y: rect.y0 + (rect.y1 - rect.y0) * 0.45 } : center(rect);
  if (deep) {
    const top = mine.slice().sort((a, b) => b.y - a.y)[0];
    const s = stale(top, lag);
    return { x: clamp(s.x, rect.x0, rect.x1), y: Math.max(s.y + 3 + Math.max(0, top.vy || 0) * 0.35, rect.y0 + 4) };
  }
  const near = mine.slice().sort((a, b) => dist(a, center(rect)) - dist(b, center(rect)))[0];
  const s = stale(near, lag);
  const a = angTo(s, qb);
  return { x: clamp(s.x + Math.cos(a) * 1.2, rect.x0 - 1, rect.x1 + 1), y: clamp(s.y + Math.sin(a) * 1.2, rect.y0 - 1, rect.y1 + 1) };
}
const lagOf = (p) => clamp(0.45 / Math.pow(tr(p, "reaction") * Math.sqrt(tr(p, "recognition")) * tr(p, "zone"), 1.6), 0.12, 0.9);
// The QB's read: the most open receiver (min distance to any defender), with a bonus where `bias` says so.
function readQB(s, recs, defs, bias = () => 0) {
  return recs.map((r) => ({ r, open: Math.min(...defs.map((d) => dist(d, r))) + bias(r) + s.rng() * 0.8 }))
    .sort((a, b) => b.open - a.open)[0].r;
}
function throwTo(s, r) {
  const qb = s.df_qb;
  const d = dist(qb, r);
  const air = d / 21 + 0.25;
  const err = (0.35 + d * 0.04) * (0.4 + s.rng() * 1.2), a = s.rng() * Math.PI * 2;
  const to = { x: clamp(r.x + (r.vx || 0) * air + Math.cos(a) * err, 1, 52.3), y: r.y + (r.vy || 0) * air + Math.sin(a) * err };
  const sn = s.sinceSnap;
  s.flight = { from: { ...qb }, to, t0: sn, air, at: sn + air, len: d, intended: r.id };
  s.ball.state = "air"; s.ball.carrierId = null;
  s.event("throw", { intended: r.id });
}
function flyBall(s) {
  const f = s.flight;
  const u = clamp((s.sinceSnap - f.t0) / f.air, 0, 1);
  s.ball.x = f.from.x + (f.to.x - f.from.x) * u;
  s.ball.y = f.from.y + (f.to.y - f.from.y) * u;
  s.ball.z = 1.8 + Math.sin(u * Math.PI) * Math.min(6, 1.5 + f.len * 0.16);
  return u >= 1;
}
// CPU defenders break on a ball near them after a reaction beat.
function breakOn(s, d, reach = 9) {
  const f = s.flight;
  if (!f || dist(d, f.to) > reach) return false;
  if (s.sinceSnap < f.t0 + 0.22 / tr(d, "reaction")) return false;
  seek(d, f.to, 1);
  return true;
}
// The receivers.
function receivers(s, specs) {
  return specs.map(([id, pos, x, route]) => {
    const r = makePlayer({ position: pos, id, role: pos === "TE" ? "TE" : "WR", team: "O", x, y: LOS - 0.6, facing: UP }, null, s.level);
    r.route = routePoints(route, x); r.wpi = 0;
    return r;
  });
}
const runRecs = (s) => s.df_recs.forEach((r) => (s.flight && s.flight.intended === r.id ? seek(r, s.flight.to, 1) : runRoute(r, 0.95)));
// A ball thrown his way: the session's catch point, then a chance to rally and tackle short.
function contest(s, rcv, defs) {
  s.catchPoint(rcv, defs, s.flight.to);
  const r = s.result;
  if (r && !r.win && r.type === "catch" && dist(s.you, rcv) < 1.7 && s.rng() < 0.28 * tr(s.you, "tackling") * (s.df_tackleK || 1)) {
    s.result = null;
    s.ball.state = "dead";
    s.event("tackle", { by: s.you.id, carrier: rcv.id });
    s.end(true, false, "tackle", `Rallied and made the tackle — ${Math.max(0, Math.round(rcv.y - LOS))} yards.`);
  }
}
// A throw elsewhere: graded on his zone play (q, 0–1 — how well he stayed where he belonged).
function elsewhere(s, q, what) {
  const good = q >= 0.5 + s.rng() * 0.4;
  s.end(good, false, "elsewhere", good ? `Took away his zone — ${what}.` : `Out of position — the QB had him too. ${what[0].toUpperCase()}${what.slice(1)}.`);
  if (s.result) s.result.grade = good ? 0.6 : 0.35;
}

// ── LB · ZONE DROPS
const LB_CONCEPTS = [
  { name: "Slant-Drag", X: "slant", H: "quickOut", Y: "drag" },
  { name: "Dig", X: "go", H: "dig", Y: "curl" },
  { name: "Stick", X: "curl", H: "stick", Y: "seam" },
  { name: "Mesh", X: "hitch", H: "drag", Y: "drag" },
];
function setupLbZone(s, pr) {
  const lb = makePlayer({ position: "MLB", id: "MLB", role: "LB", team: "D", x: CX - 2, y: LOS + 4.5, facing: DOWN }, prospectTraits(pr, "MLB"));
  const c = LB_CONCEPTS[Math.floor(s.rng() * LB_CONCEPTS.length)];
  s.df_concept = c.name;
  s.df_recs = receivers(s, [["X", "WR", CX - 15, c.X], ["H", "WR", CX - 8, c.H], ["Y", "TE", CX + 5, c.Y]]);
  s.df_zone = { x0: CX - 9, x1: CX + 2, y0: LOS + 3, y1: LOS + 11 };
  const cpu = [
    [makePlayer({ position: "CB", id: "CB-L", role: "CB", team: "D", x: CX - 15, y: LOS + 7, facing: DOWN }, null, s.level), { x0: 1, x1: CX - 9, y0: LOS + 2, y1: LOS + 30 }, true],
    [makePlayer({ position: "WLB", id: "WLB", role: "LB", team: "D", x: CX + 6, y: LOS + 4.5, facing: DOWN }, null, s.level), { x0: CX + 2, x1: CX + 13, y0: LOS + 3, y1: LOS + 11 }, false],
    [makePlayer({ position: "FS", id: "FS", role: "S", team: "D", x: CX - 2, y: LOS + 15, facing: DOWN }, null, s.level), { x0: CX - 10, x1: CX + 10, y0: LOS + 12, y1: LOS + 32 }, true],
  ];
  s.df_cpu = cpu;
  s.df_qb = { x: CX, y: LOS - 6 };
  s.df_readAt = 1.8 + s.rng() * 0.8;
  s.df_q = 0; s.df_qn = 0;
  s.you = lb;
  s.players = [lb, ...s.df_recs, ...cpu.map((x) => x[0])];
  s.assign = Object.fromEntries([...s.df_recs.map((r) => [r.id, { kind: "route" }]), [lb.id, { kind: "zone" }], ...cpu.map(([d]) => [d.id, { kind: "zone" }])]);
  s.ball = { x: CX, y: LOS - 6, z: 1.6, state: "held", carrierId: null };
  s.marks = [{ poly: rectPoly(s.df_zone), color: "rgba(246,162,29,.55)" }];
  s.df_tackleK = 1;
}
function tickLbZone(s, input) {
  const lb = s.you, zone = s.df_zone, qb = s.df_qb, sn = s.sinceSnap;
  runRecs(s);
  s.df_cpu.forEach(([d, rect, deep]) => { if (!breakOn(s, d)) seek(d, zoneSpot(d, rect, s.df_recs, qb, lagOf(d), deep), 0.95, angTo(d, qb)); });
  const plan = () => {
    if (s.flight && dist(lb, s.flight.to) < 8 && sn > s.flight.t0 + 0.3 / tr(lb, "reaction")) { seek(lb, s.flight.to, 1); if (!s.playBall && sn > s.flight.at - 0.3) s.playBall = s.t; return; }
    seek(lb, zoneSpot(lb, zone, s.df_recs, qb, lagOf(lb), false), 1, angTo(lb, qb));
  };
  if (input?.action && s.flight && !s.df_break) { s.df_break = true; s.playBall = s.t; }
  if (s.df_break && input) seek(lb, s.flight.to, 1); else s.drive(lb, input, plan, angTo(lb, qb));
  // how well he plays his zone before the throw: on the threat in it, or home in it when it's empty
  if (!s.flight) {
    const threats = s.df_recs.filter((r) => inRect(r, zone, 1.5));
    let q;
    if (threats.length) {
      const ideal = zoneSpot(lb, zone, s.df_recs, qb, 0, false);
      q = clamp(1 - (dist(lb, ideal) - 1.5) / 5, 0, 1);
    } else q = inRect(lb, zone, 1) ? 1 : clamp(1 - dist(lb, center(zone)) / 8, 0, 1);
    s.df_q += q; s.df_qn += 1;
    s.meter = { label: "IN YOUR ZONE", value: q, color: q > 0.66 ? "#4ade80" : q > 0.33 ? "#f6a21d" : "#f87171" };
    if (sn >= s.df_readAt) {
      // the QB reads his zone first (it's the drill): a man open in it gets the ball; covered, he looks
      // elsewhere half a second later
      const defs = [lb, ...s.df_cpu.map((x) => x[0])];
      const openOf = (r) => Math.min(...defs.map((d) => dist(d, r)));
      const mine = s.df_recs.filter((r) => inRect(r, zone, 1.5)).sort((x, y) => openOf(y) - openOf(x))[0];
      if (s.df_need == null) s.df_need = 0.6 + s.rng() * 1.0;
      if (mine && openOf(mine) > s.df_need) throwTo(s, mine);
      else if (sn >= s.df_readAt + 0.5) throwTo(s, readQB(s, s.df_recs, defs));
      s.hint = "";
    }
  } else {
    s.meter = null;
    if (!s.df_break && !s.result) s.hint = "BREAK ON THE BALL!";
    s.marks = [{ poly: rectPoly(zone), color: "rgba(246,162,29,.55)" }, { x: s.flight.to.x, y: s.flight.to.y, r: 0.9, color: "rgba(246,162,29,.9)" }];
    if (flyBall(s)) {
      const rcv = s.byId[s.flight.intended];
      const defs = [lb, ...s.df_cpu.map((x) => x[0])];
      const nearest = defs.slice().sort((a, b) => dist(a, s.flight.to) - dist(b, s.flight.to))[0];
      if (inRect(s.flight.to, zone, 1.5) || nearest === lb) contest(s, rcv, defs);
      else {
        // thrown elsewhere: did the rest of the zones hold? either way he's graded on his own
        const q = s.df_q / Math.max(1, s.df_qn);
        elsewhere(s, q, `the ball went to ${rcv.id === "Y" ? "the tight end" : "the outside"}`);
      }
      if (s.result) s.result.text = `${s.result.text} ${s.df_concept}.`;
    }
  }
  if (!s.result && sn > 7) s.end(false, false, "stall", "Nothing happened.");
}

// ── LB · RUN FIT
function setupLbRun(s, pr) {
  s.playType = "run";
  const lb = makePlayer({ position: "MLB", id: "MLB", role: "LB", team: "D", x: CX, y: LOS + 4.5, facing: DOWN }, prospectTraits(pr, "MLB"));
  const gs = s.rng() < 0.5 ? -1 : 1; // the guard comes from this side
  const og = makePlayer({ position: "OL", id: gs < 0 ? "LG" : "RG", role: "OL", team: "O", x: CX + gs * 2.2, y: LOS - 1, facing: UP }, null, s.level);
  const rb = makePlayer({ position: "RB", id: "RB", role: "RB", team: "O", x: CX, y: LOS - 6, facing: UP }, null, s.level);
  rb.hasBall = true;
  s.df_gap = s.rng() < 0.5 ? -1 : 1; // the play's called gap
  s.df_og = og; s.df_rb = rb;
  s.df_phase = "fit"; // fit → engaged → free
  s.you = lb;
  s.players = [lb, og, rb];
  s.assign = { MLB: { kind: "fill" }, [og.id]: { kind: "runBlock" }, RB: { kind: "carry" } };
  s.ball = { x: rb.x, y: rb.y, z: 1, state: "carried", carrierId: "RB" };
  s.df_taps = [];
  s.marks = [-1, 1].map((g) => ({ x: CX + g * 2.5, y: LOS + 0.5, r: 1.1, color: "rgba(255,255,255,.35)" }));
}
function tickLbRun(s, input, dt) {
  const lb = s.you, og = s.df_og, rb = s.df_rb, sn = s.sinceSnap, t = s.t;
  const press = !!(input && (input.click || input.action));
  // the back: press the called gap, cut back if the backer's sitting in it
  const gapX = CX + s.df_gap * 2.5;
  if (!s.df_cut && sn > 0.6 && rb.y > LOS - 3 && Math.abs(lb.x - gapX) < 1.6 && dist(lb, rb) < 5 && s.rng() < 0.05 * tr(rb, "vision") * 3) { s.df_cut = true; s.df_gap = -s.df_gap; s.pop("He cut it back!"); }
  if (rb.y < LOS) seek(rb, { x: CX + s.df_gap * 2.5, y: LOS + 0.5 }, sn < 0.35 ? 0.5 : 1);
  else seek(rb, { x: rb.x + (rb.x - lb.x > 0 ? 1 : -1) * 0.8, y: rb.y + 6 }, 1);
  // the guard climbs to him
  const engaged = s.df_phase === "engaged";
  if (s.df_phase === "fit") seek(og, { x: lb.x, y: lb.y - 0.9 }, sn < 0.25 ? 0.4 : 0.95, angTo(og, lb));
  const dOG = dist(og, lb);

  if (s.df_phase === "fit") {
    s.drive(lb, input, () => seek(lb, { x: clamp(rb.x, CX - 3, CX + 3), y: LOS + 2.4 }, 0.85, angTo(lb, rb)), angTo(lb, rb));
    const open = dOG < 2.0;
    s.hint = open ? "ENGAGE! (click)" : "Fit your gap";
    // auto: engage at a time his reaction allows
    let tried = press;
    if (!input && open && !s.df_autoEng) { s.df_autoEng = t + (0.02 + s.rng() * 0.28) / tr(lb, "reaction"); }
    if (!input && s.df_autoEng && t >= s.df_autoEng) tried = true;
    if (tried && dOG > 2.0) { s.df_earlyT = t; s.pop("Too early!"); }
    if ((tried && open) || dOG < 1.0) {
      const good = tried && open && !(s.df_earlyT && t - s.df_earlyT < 0.4);
      s.df_phase = "engaged"; s.df_engT = t; s.df_engGood = good;
      og.engagedWith = lb.id; lb.blockers = [og.id];
      if (good) { og.stun = 0.3; s.pop("Stood him up!"); } else { s.pop("He got into your chest."); s.df_drive = 0.6; }
    }
  } else if (engaged) {
    // locked up: hold the fit (or get driven back), work ← / → to get off him
    const a = angTo(og, lb);
    hold(lb, angTo(lb, rb)); hold(og, angTo(og, lb));
    if (s.df_drive > 0) { const d = Math.min(s.df_drive, 2.5 * dt); s.df_drive -= d; lb.x += Math.cos(a) * d; lb.y += Math.sin(a) * d; og.x += Math.cos(a) * d; og.y += Math.sin(a) * d; }
    const rbSide = Math.sign(rb.x - lb.x) || s.df_gap;
    s.hint = `GET OFF HIM — ${rbSide < 0 ? "←" : "→"} (double-tap = rip)`;
    if (input) {
      if (input.tapL) s.df_taps.push({ side: -1, t });
      if (input.tapR) s.df_taps.push({ side: 1, t });
    } else if (!s.df_autoMove && t > (s.df_cool || s.df_engT) + 0.25 + s.rng() * 0.35 / tr(lb, "reaction")) {
      s.df_autoMove = true;
      const right = s.rng() < clamp(0.55 + (tr(lb, "recognition") - 1) * 1.2, 0.3, 0.92);
      const side = right ? rbSide : -rbSide;
      s.df_taps.push({ side, t });
      if (s.rng() < 0.5) s.df_taps.push({ side, t: t + 0.1 });
    }
    // resolve: a double tap (same side, within 0.28 s) is a rip now; a lone tap is a chop once the window passes
    const taps = s.df_taps;
    let move = null;
    if (taps.length >= 2 && taps[taps.length - 1].side === taps[taps.length - 2].side && taps[taps.length - 1].t - taps[taps.length - 2].t <= 0.28) move = { kind: "rip", side: taps[taps.length - 1].side };
    else if (taps.length && t - taps[taps.length - 1].t > 0.28) move = { kind: "chop", side: taps[taps.length - 1].side };
    if (move && (!s.df_cool || t > s.df_cool)) {
      s.df_taps = [];
      const right = move.side === rbSide;
      const p = clamp((move.kind === "rip" ? 0.72 : 0.64) + (tr(lb, "shed") - 1) * 1.0 + (tr(lb, "strength") - tr(og, "strength")) * 0.25
        + (s.df_engGood ? 0.15 : -0.12) - (right ? 0 : 0.28) - (s.df_fails || 0) * 0.05, 0.08, 0.9);
      if (s.rng() < p) {
        s.df_phase = "free"; s.df_freeT = t;
        og.engagedWith = null; lb.blockers = [];
        og.stun = 0.6;
        lb.x += move.side * 0.7;
        s.pop(move.kind === "rip" ? "Ripped through!" : "Chopped his hands!");
        if (!right) s.pop("Wrong shoulder…");
      } else {
        s.df_fails = (s.df_fails || 0) + 1;
        s.df_cool = t + 0.35;
        s.df_autoMove = false;
        s.df_drive = (s.df_drive || 0) + 0.4;
        s.pop("He's still on you.");
      }
    } else if (move) s.df_taps = [];
    // the back goes by while he's blocked
    if (rb.y > lb.y + 1.5) { s.event("through", { by: "RB" }); s.end(false, rb.y - LOS > 6, "blocked", `Washed out — he ran right by you. ${Math.round(rb.y - LOS)} yards.`); return; }
  }
  if (s.df_phase === "free") {
    // break down: pursue, and time the tackle
    const lead = 0.35;
    s.drive(lb, input, () => seek(lb, { x: rb.x + rb.vx * lead, y: rb.y + rb.vy * lead }, dist(lb, rb) < 2 ? 0.8 : 1, angTo(lb, rb)), angTo(lb, rb));
    if (s.df_og.engagedWith == null) seek(og, { x: lb.x, y: lb.y - 0.9 }, 0.6, angTo(og, lb));
    const d = dist(lb, rb);
    const lunging = lb.stun > 0;
    if (d < 3 && !lunging) {
      s.meter = { label: "TACKLE", value: clamp((d - 0.7) / 2.3, 0, 1), color: d <= 1.5 && d >= 0.7 ? "#4ade80" : "#f6a21d" };
      s.hint = "BREAK DOWN — click when he's in the ring!";
    } else { s.meter = null; s.hint = ""; }
    let tried = press;
    if (!input && !lunging && d < 2.2 && !s.df_autoTk) s.df_autoTk = 0.7 + s.rng() * clamp(1.6 / tr(lb, "reaction"), 0.6, 2.4);
    if (!input && s.df_autoTk && d <= s.df_autoTk && !lunging) { tried = true; s.df_autoTk = null; }
    if ((tried && !lunging) || (d < 0.7 && !lunging)) {
      const sweet = tried && d <= 1.5 && d >= 0.6;
      const early = tried && d > 1.6;
      const p = early ? 0.08 : clamp((sweet ? 0.8 : 0.42) + (tr(lb, "tackling") - 1) * 1.1 + (tr(lb, "strength") - tr(rb, "strength")) * 0.3 + (tr(lb, "angle", 1) - 1) * 0.4, 0.1, 0.95);
      if (s.rng() < p) {
        s.event("tackle", { by: lb.id, carrier: "RB" });
        s.ball.state = "dead";
        const yd = rb.y - LOS;
        s.end(yd <= 3, yd <= 1, "tackle", yd <= 1 ? `Stuffed him — ${yd < 0 ? "a loss" : `${Math.max(0, yd).toFixed(0)} yards`}.` : yd <= 3 ? `Made the tackle — ${Math.round(yd)} yards.` : `Tackle, but ${Math.round(yd)} yards downfield.`);
        if (s.result && !s.result.win) s.result.grade = 0.4;
        return;
      }
      s.event("missedTackle", { by: lb.id, carrier: "RB" });
      lb.stun = 0.8;
      s.pop(early ? "Lunged — whiffed!" : "Bounced off!");
    }
    if (rb.y > lb.y + 2.5 && d > 2.5) { s.end(false, true, "missed", `He's gone — ${Math.round(rb.y - LOS)} yards.`); return; }
  }
  if (!s.result && (rb.y > LOS + 12 || sn > 7.5)) s.end(false, rb.y > LOS + 12, "missed", "He got to the second level and kept going.");
}

// ── CB / S · ZONE COVERAGE
const DB_CONCEPTS = [
  { name: "Smash", X: "hitch", H: "corner" },
  { name: "Verticals", X: "go", H: "seam" },
  { name: "Sail", X: "go", H: "out" },
  { name: "Post-Wheel", X: "post", H: "corner" },
  { name: "Sluggo", X: "fade", H: "dblMove" },
];
function setupDbZone(s, pr) {
  const safety = s.pos === "S";
  const db = makePlayer({ position: safety ? "FS" : "CB", id: safety ? "FS" : "CB-L", role: safety ? "S" : "CB", team: "D", x: safety ? CX - 8 : CX - 19, y: LOS + (safety ? 13 : 7), facing: DOWN }, prospectTraits(pr, safety ? "FS" : "CB"));
  const c = DB_CONCEPTS[Math.floor(s.rng() * DB_CONCEPTS.length)];
  s.df_concept = c.name;
  s.df_recs = receivers(s, [["X", "WR", CX - 19, c.X], ["H", "WR", CX - 10, c.H]]);
  s.df_zone = safety ? { x0: 1, x1: CX, y0: LOS + 10, y1: LOS + 34 } : { x0: 1, x1: CX - 9, y0: LOS + 7, y1: LOS + 34 };
  const under = makePlayer({ position: "NB", id: "NB", role: "CB", team: "D", x: CX - 14, y: LOS + 4, facing: DOWN }, null, s.level);
  const other = safety
    ? [makePlayer({ position: "CB", id: "CB-L", role: "CB", team: "D", x: CX - 19, y: LOS + 5, facing: DOWN }, null, s.level), { x0: 1, x1: CX - 14, y0: LOS, y1: LOS + 9 }, false]
    : [makePlayer({ position: "FS", id: "FS", role: "S", team: "D", x: CX, y: LOS + 14, facing: DOWN }, null, s.level), { x0: CX - 9, x1: CX + 9, y0: LOS + 10, y1: LOS + 34 }, true];
  s.df_cpu = [[under, { x0: 1, x1: CX - 6, y0: LOS + 1, y1: LOS + 8 }, false], other];
  s.df_qb = { x: CX, y: LOS - 6 };
  s.df_readAt = 2.2 + s.rng() * 0.6;
  s.df_q = 0; s.df_qn = 0;
  s.df_tackleK = 0.8;
  s.you = db;
  s.players = [db, ...s.df_recs, ...s.df_cpu.map((x) => x[0])];
  s.assign = Object.fromEntries([...s.df_recs.map((r) => [r.id, { kind: "route" }]), [db.id, { kind: "zone" }], ...s.df_cpu.map(([d]) => [d.id, { kind: "zone" }])]);
  s.ball = { x: CX, y: LOS - 6, z: 1.6, state: "held", carrierId: null };
  s.marks = [{ poly: rectPoly(s.df_zone), color: "rgba(246,162,29,.45)" }];
}
function tickDbZone(s, input) {
  const db = s.you, zone = s.df_zone, qb = s.df_qb, sn = s.sinceSnap;
  runRecs(s);
  s.df_cpu.forEach(([d, rect, deep]) => { if (!breakOn(s, d)) { const sp = zoneSpot(d, rect, s.df_recs, qb, lagOf(d), deep); seek(d, sp, 0.95, deep && sp.y - d.y > 2.5 ? null : angTo(d, qb)); } });
  const plan = () => {
    if (s.flight && dist(db, s.flight.to) < 14 && sn > s.flight.t0 + 0.28 / tr(db, "reaction")) { seek(db, s.flight.to, 1); if (!s.playBall && sn > s.flight.at - 0.3) s.playBall = s.t; return; }
    const spot = zoneSpot(db, zone, s.df_recs, qb, lagOf(db), true);
    seek(db, spot, 1, spot.y - db.y > 2.5 ? null : angTo(db, qb)); // bail and run when he's got ground to make up
  };
  if (input?.action && s.flight && !s.df_break) { s.df_break = true; s.playBall = s.t; }
  if (s.df_break && input) seek(db, s.flight.to, 1); else s.drive(db, input, plan, angTo(db, qb));
  if (!s.flight) {
    // in position: in his zone and deeper than the deepest man in it
    const inZone = s.df_recs.filter((r) => inRect(r, zone, 1.5));
    const deepest = inZone.length ? Math.max(...inZone.map((r) => r.y)) : null;
    let q = inRect(db, zone, 1.5) ? 1 : clamp(1 - dist(db, center(zone)) / 14, 0, 1);
    if (deepest != null) q *= clamp(1 - Math.max(0, deepest + 0.5 - db.y) / 3, 0, 1);
    s.df_q += q; s.df_qn += 1;
    s.meter = { label: "OVER THE TOP", value: q, color: q > 0.66 ? "#4ade80" : q > 0.33 ? "#f6a21d" : "#f87171" };
    if (sn >= s.df_readAt) {
      // the QB takes the shot when the deep man in this zone is behind him
      const r = readQB(s, s.df_recs, [db, ...s.df_cpu.map((x) => x[0])], (x) => (inRect(x, zone, 1.5) && x.y > db.y + 0.3 ? 2.0 : 0) + (x.y - LOS > 14 ? 0.4 : 0));
      throwTo(s, r);
    }
  } else {
    s.meter = null;
    if (!s.df_break && !s.result) s.hint = "BREAK ON THE BALL!";
    s.marks = [{ poly: rectPoly(zone), color: "rgba(246,162,29,.45)" }, { x: s.flight.to.x, y: s.flight.to.y, r: 0.9, color: "rgba(246,162,29,.9)" }];
    if (flyBall(s)) {
      const rcv = s.byId[s.flight.intended];
      const defs = [db, ...s.df_cpu.map((x) => x[0])];
      const nearest = defs.slice().sort((a, b) => dist(a, s.flight.to) - dist(b, s.flight.to))[0];
      if (inRect(s.flight.to, zone, 1) || nearest === db) contest(s, rcv, defs);
      else elsewhere(s, s.df_q / Math.max(1, s.df_qn), "the ball went underneath");
      if (s.result) s.result.text = `${s.result.text} ${s.df_concept}.`;
    }
  }
  if (!s.result && sn > 7) s.end(false, false, "stall", "Nothing happened.");
}

export const DEFENSE_GAMES = [
  { id: "lbZone", title: "ZONE DROPS", pos: ["LB"], side: "D", scheme: "keys", risk: 1,
    how: "WASD / arrows: get to your zone (gold) and sit on whoever comes into it. Space / click breaks on the ball.",
    touch: "Move with the pad to your zone. BREAK when the ball's out.", buttons: [{ label: "BREAK", input: "action" }],
    train: ["zone", "instincts", "ballTracking"], cam: { pitch: 30, dist: 18, yaw: 0 },
    setup: setupLbZone, tick: tickLbZone },
  { id: "lbRun", title: "RUN FIT", pos: ["LB"], side: "D", scheme: "mouse", risk: 1,
    how: "The mouse is your body — fill your gap. Click as the guard arrives to engage, ← / → to get off him (tap = chop, double-tap = rip; go to the back's side), then click to tackle when he's in the ring.",
    touch: "Drag to move. ENGAGE as the guard arrives, ◀ ▶ to shed (double-tap = rip), TACKLE in the ring.",
    buttons: [{ label: "◀", input: "tapL" }, { label: "ENGAGE / TACKLE", input: "click" }, { label: "▶", input: "tapR" }],
    train: ["tackling", "strength", "instincts"], cam: { pitch: 34, dist: 12, yaw: 0, ahead: 0 },
    setup: setupLbRun, tick: tickLbRun },
  { id: "dbZone", title: "ZONE COVERAGE", pos: ["CB", "S"], side: "D", scheme: "keys", risk: 1,
    how: "WASD / arrows: stay deeper than the deepest man in your zone (gold). Space / click breaks on the ball — right at the catch is best.",
    touch: "Move with the pad — stay on top. BREAK when the ball's out.", buttons: [{ label: "BREAK", input: "action" }],
    train: ["zone", "ballTracking", "longSpeed"], cam: { pitch: 32, dist: 22, yaw: 0 },
    setup: setupDbZone, tick: tickDbZone },
];
