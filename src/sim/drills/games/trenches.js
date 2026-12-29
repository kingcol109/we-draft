// src/sim/drills/games/trenches.js — the trench games (OL / DL), mouse scheme. See positionDrills.js for the GAMES
// meta and the session API, kit.js for the shared pieces. User 2026-12-19:
//   "OL: pass pro game. Mouse controls body while clicking is hand punch. Run block game with same but mashing
//    left right arrows drives defender. DL: pass rush game. Left right arrow control chop or rips with single tap
//    being chop and double is rip. Clicking mouse works bull rush where user then mashes left right to collapse
//    pocket. Can also use mouse to do spin move or jab step etc. DL start inside while EDGE outside. Also have a
//    run defense game where clicking at right time engages and then holds with left right controlling disengage."
//
//   olPass  PASS PRO     the mouse is his feet; click = punch, timed on the rusher's move
//   olRun   RUN BLOCK    the mouse is his fit; click = punch to engage; mash ← → to drive him
//   dlRush  PASS RUSH    the mouse is his path; ← / → chop, double-tap rip, click bull (then mash), right-click
//                        spin, a quick sideways flick before contact is a jab step
//   dlRun   RUN DEFENSE  click as the blocker arrives (hands); ← / → toward the ball to shed; click to finish
//
// Who wins a move: his ratings against the man across from him (rel: 60 ≈ 0.81, 75 = 1, 95 ≈ 1.25; the CPU is
// s.level ± a little), plus the timing of the press. Tweak the numbers in the blocks marked TUNE.
import { LOS, CX, clamp, dist, angTo, UP, DOWN, prospectTraits, makePlayer, seek, hold } from "../kit.js";

// His rating (or the average of several) on a 1-centered scale.
const rel = (pr, keys) => {
  const vals = keys.map((k) => pr.ratings?.[k]).filter((v) => v != null);
  const r = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 75;
  return clamp(1 + (r - 75) / 80, 0.7, 1.35);
};
const cpuRel = (s) => s.level * (0.92 + s.rng() * 0.16);
// ← / → on screen → a field side (+1 = +x). The camera sits behind his man: the offense faces +y (right = +x),
// the defense faces −y (right = −x).
const sideX = (s, right) => (s.side === "O" ? (right ? 1 : -1) : (right ? -1 : 1));
const tapOf = (input) => (input?.tapL ? "L" : input?.tapR ? "R" : null);
const pressOf = (input) => !!(input && (input.click || input.action));
const engage = (ol, dl) => { ol.engagedWith = dl.id; dl.blockers = [ol.id]; };
const release = (ol, dl) => { ol.engagedWith = null; dl.blockers = []; };
// Keep two engaged men from walking through each other (a yard apart).
function spaceOut(a, b, gap = 0.95) {
  const d = dist(a, b);
  if (d >= gap || d === 0) return;
  const ang = angTo(a, b), push = (gap - d) / 2;
  a.x -= Math.cos(ang) * push; a.y -= Math.sin(ang) * push;
  b.x += Math.cos(ang) * push; b.y += Math.sin(ang) * push;
}
// How far a man is off the line from the rusher to the QB (yards) — the blocker's leverage.
function offLine(ol, dl, qb) {
  const ax = qb.x - dl.x, ay = qb.y - dl.y, L = Math.hypot(ax, ay) || 1;
  const px = ol.x - dl.x, py = ol.y - dl.y;
  const along = (px * ax + py * ay) / L;
  if (along < 0) return 3; // behind the rusher
  return Math.abs(px * ay - py * ax) / L;
}
// Alternating ← → presses (a mash): a press the other way from the last counts full, the same way half.
function mash(s, key, tap) {
  if (!tap) return 0;
  const full = s[key] !== tap;
  s[key] = tap;
  return full ? 1 : 0.5;
}
// The OL / DL pair for a position: tackles see a wide edge rusher, guards and centers an interior one.
function trenchPair(s, pr, wide, olUser) {
  const olId = pr.pos === "C" ? "C" : pr.pos === "OG" ? "LG" : "LT";
  const ol = makePlayer({ position: "OL", id: olUser ? olId : wide ? "LT" : "LG", role: "OL", team: "O", x: CX, y: LOS - 1, facing: UP }, olUser ? prospectTraits(pr, "OL") : null, olUser ? 1 : s.level);
  const dlPos = wide ? "DE" : "DT";
  const dl = makePlayer({ position: dlPos, id: wide ? "DE-L" : "DT-L", role: "DL", team: "D", x: CX + (wide ? 2.4 : 0.7), y: LOS + 0.9, facing: DOWN }, olUser ? null : prospectTraits(pr, dlPos), olUser ? s.level : 1);
  return { ol, dl };
}
const rb = (s, x) => {
  const p = makePlayer({ position: "RB", id: "RB", role: "RB", team: "O", x, y: LOS - 5, facing: UP }, null, 1);
  p.hasBall = true;
  return p;
};

// ── PASS PRO ──────────────────────────────────────────────────────────────────────────────────────────────────
function setupPassPro(s, pr) {
  const wide = pr.pos === "OT";
  const { ol, dl } = trenchPair(s, pr, wide, true);
  s.you = ol; s.ol = ol; s.dl = dl;
  s.players = [ol, dl];
  s.qb = { x: CX - 0.5, y: LOS - 7 };
  s.assign = { [ol.id]: { kind: "passPro" }, [dl.id]: { kind: "rush" } };
  s.ball = { x: s.qb.x, y: s.qb.y, z: 1.2, state: "held", carrierId: null };
  // TUNE: his pass pro (power vs bull, feet vs speed) and the rusher's
  s.tr_me = { power: rel(pr, ["passBlockPower", "strength"]), feet: rel(pr, ["passBlockFinesse", "saq"]), hands: rel(pr, ["handUse"]) };
  s.tr_cpu = cpuRel(s);
  // the rusher's plan: two moves at most, seeded
  const pick = () => { const r = s.rng(); return r < 0.4 ? "speed" : r < 0.72 ? "bull" : "counter"; };
  s.tr_moves = [pick(), pick()];
  s.tr_side = wide ? 1 : s.rng() < 0.5 ? -1 : 1; // the edge he works to
  s.marks = [{ x: s.qb.x, y: s.qb.y, r: 1.1, color: "rgba(255,255,255,.5)" }];
}
function tickPassPro(s, input, dt) {
  const { ol, dl, qb } = s;
  const t = s.t, since = s.sinceSnap;
  spaceOut(ol, dl);
  const d = dist(ol, dl);
  if (!s.tr_free && d < 1.2 && s.tr_engT == null) { s.tr_engT = t; engage(ol, dl); s.tr_moveT = t + 0.25 + s.rng() * 0.3; }
  // the CPU blocker (AUTO): between the rusher and the QB, a yard off him
  const block = () => { const a = angTo(qb, dl); seek(ol, { x: dl.x - Math.cos(a) * 1.05, y: Math.min(dl.y - Math.sin(a) * 1.05, LOS - 0.6) }, 0.9, angTo(ol, dl)); };
  s.drive(ol, input, block, angTo(ol, dl));
  // the rusher
  const move = s.tr_moves[s.tr_mi || 0];
  if (s.tr_free) seek(dl, qb, 1);
  else if (s.tr_engT == null) seek(dl, { x: ol.x + s.tr_side * 1.1, y: ol.y + 0.2 }, 1, angTo(dl, qb));
  else {
    // in the block: he leans where his move goes (slowed — he's in a man's hands)
    const lean = move === "bull" ? { x: ol.x, y: ol.y - 0.6 } : { x: ol.x + (move === "counter" ? -s.tr_side : s.tr_side) * 1.2, y: ol.y - 0.3 };
    seek(dl, lean, 0.35, angTo(dl, qb));
  }
  // the punch: his click, timed on the move (TUNE: the window)
  const tell = s.tr_moveT != null && !s.tr_free && t > s.tr_moveT - 0.35 && t < s.tr_moveT + 0.12;
  s.hint = tell && !s.tr_punched ? "PUNCH!" : s.tr_engT == null ? "Mirror him — stay between him and the QB." : "";
  if (pressOf(input) && s.tr_engT != null && !s.tr_free) {
    if (tell) s.tr_punchT = t;
    else s.tr_whiff = t; // a wild punch: off balance for a beat
  }
  if (!input && tell && s.tr_autoPunch == null) s.tr_autoPunch = s.rng() < clamp(0.3 + (s.tr_me.hands - s.tr_cpu) * 0.8, 0.08, 0.75) ? t : 0;
  // the move lands
  if (s.tr_moveT != null && !s.tr_free && t >= s.tr_moveT + 0.12) {
    const punched = (s.tr_punchT && s.tr_punchT >= s.tr_moveT - 0.35) || (s.tr_autoPunch && s.tr_autoPunch > 0);
    const lev = clamp(offLine(ol, dl, qb) - 0.6, 0, 1.5);
    const mine = move === "bull" ? s.tr_me.power : s.tr_me.feet;
    const whiff = s.tr_whiff && t - s.tr_whiff < 0.6 ? 0.18 : 0;
    // TUNE: the rusher's chance with this move
    const pWin = clamp(0.42 + (s.tr_cpu - mine) * 0.35 + lev * 0.35 + whiff + (move === "counter" && (s.tr_mi || 0) > 0 ? 0.08 : 0) - (punched ? 0.32 : 0), 0.04, 0.9);
    if (punched) { s.tr_punched = true; dl.stun = 0.45; s.pop("Great punch!"); }
    if (s.rng() < pWin) {
      s.tr_free = true; release(ol, dl); ol.stun = 0.45;
      s.pop(move === "bull" ? "Bull rush — walked you back!" : move === "counter" ? "Counter inside!" : "Beat you around the edge!");
    } else {
      if (!punched) s.pop(move === "bull" ? "Anchored!" : "Stayed square!");
      s.tr_mi = (s.tr_mi || 0) + 1;
      s.tr_autoPunch = null; s.tr_punchT = null;
      s.tr_moveT = s.tr_mi < s.tr_moves.length ? t + 0.8 : null;
    }
  }
  // bull: the pile moves back on him
  if (s.tr_engT != null && !s.tr_free && move === "bull") {
    const push = Math.max(0, (s.tr_cpu - s.tr_me.power) * 1.4 + 0.15) * dt;
    ol.y -= push; dl.y -= push;
  }
  // he ran right around a blocker who wasn't there
  if (!s.tr_free && s.tr_engT == null && dl.y < ol.y - 0.2) { s.tr_free = true; s.pop("Never touched him!"); }
  if (dist(dl, qb) < 1.1) { s.event("sack", { by: dl.id }); s.ball.state = "dead"; return s.endOff(false, true, "sack", "Sack."); }
  if (since > 3.5) {
    if (s.tr_free) return s.endOff(false, false, "beat", "Beat — the ball got out, barely.");
    return s.endOff(true, !!s.tr_punched, "held", s.tr_punched ? "Locked him up. Great hands." : "Held up for the full count.");
  }
  return undefined;
}

// ── RUN BLOCK ─────────────────────────────────────────────────────────────────────────────────────────────────
function setupRunBlock(s, pr) {
  const { ol, dl } = trenchPair(s, pr, false, true);
  dl.x = CX + 0.5;
  const back = rb(s, CX - 1.6);
  s.you = ol; s.ol = ol; s.dl = dl; s.rb = back;
  s.players = [ol, dl, back];
  s.playType = "run";
  s.ball = { x: back.x, y: back.y, z: 1, state: "carried", carrierId: "RB" };
  s.assign = { [ol.id]: { kind: "runBlock" }, [dl.id]: { kind: "runDef" }, RB: { kind: "carry" } };
  s.tr_me = { power: rel(pr, ["runBlock", "strength"]), hands: rel(pr, ["handUse"]) };
  s.tr_cpu = cpuRel(s);
  s.tr_drive = 0; s.tr_shed = 0;
  s.tr_start = { y: dl.y };
  s.meter = { label: "DRIVE", value: 0, color: "#4ade80" };
}
function tickRunBlock(s, input, dt) {
  const { ol, dl, rb: back } = s;
  const t = s.t, since = s.sinceSnap;
  if (!s.tr_free) spaceOut(ol, dl);
  // the back: to the hole, then up
  if (!s.tr_stopped) seek(back, back.y < LOS - 0.5 ? { x: CX - 1.6, y: LOS } : { x: CX - 1.8, y: back.y + 5 }, 0.75);
  const d = dist(ol, dl);
  // contact: the fit
  if (s.tr_engT == null && d < 1.15) {
    s.tr_engT = t; engage(ol, dl);
    const early = s.tr_punchT != null && t - s.tr_punchT < 0.3;
    s.tr_fit = input ? (early ? 1 : 0) : (s.rng() < clamp(0.35 + (s.tr_me.hands - s.tr_cpu) * 0.7, 0.1, 0.8) ? 1 : 0);
    s.pop(s.tr_fit ? "Great fit!" : "Late hands — he's under your pads.");
  }
  if (s.tr_engT == null) {
    s.hint = d < 2.2 ? "PUNCH!" : "Fire out at him.";
    const fire = () => seek(ol, { x: dl.x, y: dl.y - 0.4 }, 1, angTo(ol, dl));
    s.drive(ol, input, fire, angTo(ol, dl));
    seek(dl, { x: ol.x + 0.3, y: ol.y + 0.2 }, 0.8, angTo(dl, back));
    if (pressOf(input)) s.tr_punchT = t;
  } else if (!s.tr_free) {
    s.hint = "MASH ← →!";
    // TUNE: each alternating press drives him; he works to shed
    let m = mash(s, "tr_last", tapOf(input));
    if (!input) m = s.rng() < (4 + s.tr_me.power * 3) * dt ? 1 : 0;
    const per = 0.085 * Math.sqrt(s.tr_me.power / s.tr_cpu) * (s.tr_fit ? 1.2 : 0.85);
    s.tr_drive += m * per;
    s.tr_shed += dt * 0.4 * Math.sqrt(s.tr_cpu / s.tr_me.power) * (s.tr_fit ? 0.85 : 1.35) - m * 0.01;
    s.tr_shed = Math.max(0, s.tr_shed);
    const a = angTo(ol, dl);
    const want = { x: ol.x + Math.cos(a) * 0.95, y: s.tr_start.y + s.tr_drive };
    seek(dl, want, 0.5, angTo(dl, ol));
    s.drive(ol, input && input.mouse ? input : null, () => seek(ol, { x: dl.x, y: dl.y - 0.95 }, 0.6, UP), angTo(ol, dl));
    s.meter = { label: "DRIVE", value: clamp(s.tr_drive / 2, 0, 1), color: s.tr_shed > 0.7 ? "#f87171" : "#4ade80" };
    if (s.tr_shed >= 1) { s.tr_free = true; release(ol, dl); ol.stun = 0.5; s.pop("He shed you!"); }
  }
  if (s.tr_free) { seek(dl, back, 1); s.hint = ""; }
  if (s.tr_free && dist(dl, back) < 0.9 && !s.tr_stopped) {
    s.tr_stopped = true; s.ball.state = "dead";
    s.event("tackle", { by: dl.id, carrier: "RB" });
    return s.endOff(false, back.y < LOS + 1, "tackle", back.y < LOS ? "He shed and blew it up in the backfield." : "He shed and made the stop.");
  }
  if (s.tr_drive >= 2) return s.endOff(true, s.tr_drive >= 3, "drive", `Drove him ${s.tr_drive.toFixed(1)} yards. Pancake territory.`);
  if (since > 3.2 && !s.tr_free) return s.endOff(true, false, "sealed", "Sealed him — the back's through.");
  if (since > 6) return s.endOff(false, false, "stall", "The back went nowhere.");
  return undefined;
}

// ── PASS RUSH ─────────────────────────────────────────────────────────────────────────────────────────────────
function setupPassRush(s, pr) {
  const wide = pr.pos === "EDGE";
  const { ol, dl } = trenchPair(s, pr, wide, false);
  s.you = dl; s.ol = ol; s.dl = dl;
  s.players = [ol, dl];
  s.qb = { x: CX - 0.5, y: LOS - 7 };
  s.assign = { [ol.id]: { kind: "passPro" }, [dl.id]: { kind: "rush" } };
  s.ball = { x: s.qb.x, y: s.qb.y, z: 1.2, state: "held", carrierId: null };
  // TUNE: his rush (finesse: chop / rip / spin, power: bull) and the blocker
  s.tr_me = { speed: rel(pr, ["speedRush", "saq"]), power: rel(pr, ["powerRush", "strength"]), hands: rel(pr, ["handUse"]), bend: rel(pr, ["cod", "explosiveness"]) };
  s.tr_cpu = cpuRel(s);
  s.tr_tries = 0;
  s.marks = [{ x: s.qb.x, y: s.qb.y, r: 1.1, color: "rgba(246,162,29,.8)" }];
}
function tryMove(s, kind, sideSign) {
  const { ol, dl } = s;
  const t = s.t;
  if (s.tr_free || s.tr_result) return;
  if (s.tr_cool && t < s.tr_cool) return;
  // only at contact: engaged, or a yard and a half from him
  if (s.tr_engT == null && dist(ol, dl) > 1.6) { s.pop("Too early!"); s.tr_cool = t + 0.4; return; }
  s.tr_tries += 1;
  s.tr_cool = t + 0.6;
  const timing = s.tr_engT != null && t - s.tr_engT < 0.5 ? 0.1 : s.tr_engT == null ? 0.06 : 0; // first-contact moves are best
  const jab = s.tr_jabT && t - s.tr_jabT < 1.0 ? 0.15 : 0;
  const counter = s.tr_failed ? 0.1 : 0;
  // TUNE: each move's base and what it runs on
  const base = { chop: 0.27, rip: 0.31, spin: 0.25 }[kind];
  const mine = kind === "spin" ? s.tr_me.bend : kind === "rip" ? (s.tr_me.speed + s.tr_me.power) / 2 : (s.tr_me.speed + s.tr_me.hands) / 2;
  const p = clamp(base + (mine - s.tr_cpu) * 0.4 + timing + jab + (kind === "spin" ? counter : 0), 0.05, 0.9);
  if (s.rng() < p) {
    s.tr_free = true; s.tr_freeSide = sideSign; release(ol, dl); ol.stun = 0.5;
    s.pop({ chop: "Chop — he's by him!", rip: "Rip — under and through!", spin: "Spin move!" }[kind]);
  } else {
    s.tr_failed = true;
    s.pop({ chop: "Chop stuffed.", rip: "Rip stopped.", spin: "Spun into him." }[kind]);
    if (kind === "spin") s.tr_cool = t + 0.9;
  }
}
function tickPassRush(s, input, dt) {
  const { ol, dl, qb } = s;
  const t = s.t, since = s.sinceSnap;
  if (!s.tr_free) spaceOut(ol, dl);
  const d = dist(ol, dl);
  if (!s.tr_free && s.tr_engT == null && d < 1.15) { s.tr_engT = t; engage(ol, dl); }
  // the blocker mirrors (a jab step makes him overcommit a beat)
  const jabbed = s.tr_jabT && t - s.tr_jabT < 0.45;
  if (!s.tr_free && !s.tr_bull) {
    const a = angTo(qb, dl);
    const lag = jabbed ? s.tr_jabSide * 1.2 : 0;
    seek(ol, { x: dl.x - Math.cos(a) * 1.05 + lag, y: Math.min(dl.y - Math.sin(a) * 1.05, LOS - 0.6) }, 0.9 * s.tr_cpu, angTo(ol, dl));
  } else if (!s.tr_free) hold(ol, angTo(ol, dl));
  else seek(ol, qb, 0.6);
  // the rusher: the mouse (slowed in a block), or the CPU's path
  const cpuPath = () => (s.tr_free ? seek(dl, qb, 1) : seek(dl, { x: ol.x + (s.tr_cpuSide || 1) * 1.2, y: ol.y - 0.3 }, s.tr_engT == null ? 1 : 0.35, angTo(dl, qb)));
  if (s.tr_free) { if (input?.mouse) s.drive(dl, input, () => {}); else seek(dl, qb, 1); }
  else if (s.tr_bull) seek(dl, { x: ol.x, y: ol.y - 1 }, 0.3, angTo(dl, qb));
  else {
    s.drive(dl, input, cpuPath, angTo(dl, qb));
    if (input && s.tr_engT != null && dl.desired?.speed) dl.desired.speed *= 0.35;
  }
  // jab step: a quick sideways flick of the mouse before contact
  // (TUNE: 1.2 yards of pointer travel inside 0.15 s, within 3 yards of him)
  if (input?.mouse) {
    s.tr_mh = [...(s.tr_mh || []).filter((m) => t - m.t <= 0.15), { x: input.mouse.x, t }];
    const dx = input.mouse.x - s.tr_mh[0].x;
    if (!s.tr_free && s.tr_engT == null && d < 3.2 && !s.tr_jabT && Math.abs(dx) > 1.2) { s.tr_jabT = t; s.tr_jabSide = Math.sign(dx); s.pop("Jab step!"); }
  }
  // the moves
  if (input) {
    const tap = tapOf(input);
    if (s.tr_bull) {
      // bull rush: mash ← → to collapse the pocket (TUNE)
      const m = mash(s, "tr_last", tap);
      s.tr_collapse += m * 0.085 * (s.tr_me.power / s.tr_cpu);
      s.tr_collapse -= dt * 0.12 * s.tr_cpu;
      s.tr_collapse = Math.max(0, s.tr_collapse);
    } else if (tap) {
      const side = sideX(s, tap === "R");
      if (s.tr_pend && s.tr_pend.tap === tap && t - s.tr_pend.t < 0.28) { s.tr_pend = null; tryMove(s, "rip", side); }
      else { if (s.tr_pend) tryMove(s, "chop", sideX(s, s.tr_pend.tap === "R")); s.tr_pend = { tap, t }; }
    }
    if (s.tr_pend && t - s.tr_pend.t >= 0.28) { const p = s.tr_pend; s.tr_pend = null; tryMove(s, "chop", sideX(s, p.tap === "R")); }
    if (input.rclick) tryMove(s, "spin", s.tr_cpuSide || 1);
    if (pressOf(input) && !s.tr_free && !s.tr_bull) {
      if (s.tr_engT == null && d > 1.6) s.pop("Too early!");
      else { s.tr_bull = t; s.tr_collapse = 0; s.tr_tries += 1; s.pop("Bull rush!"); }
    }
  } else if (!s.tr_free) {
    // AUTO: the CPU rusher's moves, by his style
    if (s.tr_engT != null && !s.tr_bull && t - s.tr_engT > 0.3 + s.tr_tries * 0.8 && s.tr_tries < 3) {
      if (s.rng() < clamp(s.tr_me.power / (s.tr_me.power + s.tr_me.speed), 0.25, 0.75) * 0.6) { s.tr_bull = t; s.tr_collapse = 0; s.tr_tries += 1; }
      else tryMove(s, s.rng() < 0.5 ? "chop" : s.rng() < 0.6 ? "rip" : "spin", s.tr_cpuSide || 1);
    }
    if (s.tr_bull) { s.tr_collapse += (s.rng() < 6 * dt ? 1 : 0) * 0.085 * (s.tr_me.power / s.tr_cpu) - dt * 0.12 * s.tr_cpu; s.tr_collapse = Math.max(0, s.tr_collapse); }
  }
  if (s.tr_cpuSide == null) s.tr_cpuSide = s.rng() < 0.5 ? -1 : 1;
  // the bull rush: the pile goes back toward the QB as the pocket collapses
  if (s.tr_bull && !s.tr_free) {
    s.meter = { label: "COLLAPSE", value: clamp(s.tr_collapse, 0, 1), color: "#f6a21d" };
    s.hint = "MASH ← →!";
    const back = s.tr_collapse * 0.9 * dt * 4;
    ol.y -= back * 0.5; dl.y -= back * 0.5;
    if (s.tr_collapse >= 1) { s.tr_free = true; release(ol, dl); ol.stun = 0.8; s.pop("Walked him into the QB!"); }
    else if (t - s.tr_bull > 1.8) { s.tr_bull = null; s.tr_failed = true; s.meter = null; s.hint = ""; s.pop("He anchored."); }
  } else if (!s.tr_free) {
    s.meter = null;
    s.hint = s.tr_engT == null ? (d < 2.4 ? "NOW — chop / rip / bull / spin" : "Steer your rush with the mouse.") : "← / → chop · double-tap rip · click bull · right-click spin";
  } else { s.meter = null; s.hint = ""; }
  if (dist(dl, qb) < 1.1) { s.event("sack", { by: dl.id }); s.ball.state = "dead"; return s.endOff(false, true, "sack", "Sack!"); }
  if (since > 3.5) {
    if (s.tr_free) return s.endOff(false, false, "pressure", "Beat him — the QB got it out just in time.");
    return s.endOff(true, false, "held", "Held up — he rode you past the pocket.");
  }
  return undefined;
}

// ── RUN DEFENSE ───────────────────────────────────────────────────────────────────────────────────────────────
function setupRunDef(s, pr) {
  const wide = pr.pos === "EDGE";
  const { ol, dl } = trenchPair(s, pr, wide, false);
  ol.x = dl.x - 0.5;
  // the run: at his gap or away from it
  const sideSign = s.rng() < 0.5 ? -1 : 1;
  const back = rb(s, CX);
  s.you = dl; s.ol = ol; s.dl = dl; s.rb = back;
  s.players = [ol, dl, back];
  s.playType = "run";
  s.ball = { x: back.x, y: back.y, z: 1, state: "carried", carrierId: "RB" };
  s.assign = { [ol.id]: { kind: "runBlock" }, [dl.id]: { kind: "runDef" }, RB: { kind: "carry" } };
  s.tr_hole = dl.x + sideSign * 1.6;
  s.tr_me = { hands: rel(pr, ["handUse", "runDefense"]), power: rel(pr, ["strength", "runDefense"]), tackle: rel(pr, ["runDefense", "strength"]) };
  s.tr_cpu = cpuRel(s);
  s.tr_shed = 0;
}
function tickRunDef(s, input, dt) {
  const { ol, dl, rb: back } = s;
  const t = s.t, since = s.sinceSnap;
  if (!s.tr_free) spaceOut(ol, dl);
  const ballSide = Math.sign(back.x - dl.x) || 1;
  // the back: press the hole, cut away from a free man
  if (!s.tr_down) {
    const awayCut = s.tr_free && dist(dl, back) < 2.6 && back.y > LOS - 2 ? -Math.sign(dl.x - back.x) * 1.5 : 0;
    seek(back, back.y < LOS - 0.6 ? { x: s.tr_hole, y: LOS } : { x: s.tr_hole + awayCut, y: back.y + 5 }, back.y < LOS - 0.6 ? 0.6 : 0.8);
  }
  const d = dist(ol, dl);
  // the blocker fires out at him
  if (s.tr_engT == null) {
    seek(ol, { x: dl.x, y: dl.y + 0.3 }, 1, angTo(ol, dl));
    hold(dl, angTo(dl, ol));
    if (input?.mouse) s.drive(dl, { mouse: { x: clamp(input.mouse.x, dl.x - 1, dl.x + 1), y: Math.max(input.mouse.y, LOS + 0.4) } }, () => {});
    s.hint = d < 2 ? "HANDS — CLICK!" : "Read the blocker…";
    if (pressOf(input)) s.tr_punchT = t;
    if (d < 1.15) {
      s.tr_engT = t; engage(ol, dl);
      const good = input ? s.tr_punchT != null && t - s.tr_punchT < 0.3 : s.rng() < clamp(0.4 + (s.tr_me.hands - s.tr_cpu) * 0.7, 0.1, 0.85);
      s.tr_fit = good;
      if (!good) s.tr_drivenUntil = t + 0.6;
      s.pop(good ? "Great hands — you've got him!" : "Late — he's driving you back.");
    }
  } else if (!s.tr_free) {
    // stack him; work toward the ball to shed (TUNE)
    if (s.tr_drivenUntil && t < s.tr_drivenUntil) { dl.y += 1.4 * dt * (s.tr_cpu / s.tr_me.power); ol.y += 1.4 * dt * (s.tr_cpu / s.tr_me.power); }
    seek(ol, { x: dl.x, y: dl.y - 0.95 }, 0.4, angTo(ol, dl));
    hold(dl, angTo(dl, back));
    const committed = back.y > LOS - 2.2;
    let toward = 0, wrong = 0;
    if (input) {
      const tap = tapOf(input);
      if (tap) { const side = sideX(s, tap === "R"); if (side === ballSide) toward = 1; else wrong = 1; }
    } else if (s.rng() < (4 + s.tr_me.hands * 3) * dt) toward = 1;
    // shedding before the back commits lets him cut back (half credit)
    s.tr_shed += toward * 0.3 * Math.sqrt(s.tr_me.hands / s.tr_cpu) * (s.tr_fit ? 1.25 : 0.8) * (committed ? 1 : 0.5) - wrong * 0.08;
    s.tr_shed = Math.max(0, s.tr_shed);
    dl.x += toward * ballSide * 0.05;
    s.meter = { label: "SHED", value: clamp(s.tr_shed, 0, 1), color: "#4ade80" };
    s.hint = `${ballSide === sideX(s, true) ? "→" : "←"} toward the ball!`;
    if (s.tr_shed >= 1) { s.tr_free = true; s.tr_freeT = t; release(ol, dl); ol.stun = 0.6; s.pop("Shed him!"); s.meter = null; }
  }
  if (s.tr_free && !s.tr_down) {
    if (input?.mouse) s.drive(dl, input, () => {}, angTo(dl, back)); else seek(dl, back, 1);
    const close = dist(dl, back) < 1.5;
    s.hint = close ? "FINISH — CLICK!" : "Get to the ball.";
    if (close && s.tr_reachT == null) s.tr_reachT = t;
    const tryTackle = input ? pressOf(input) && close : close && t - s.tr_reachT > 0.15;
    if (tryTackle) {
      const timing = input ? clamp(1 - Math.abs(t - s.tr_reachT - 0.15) / 0.6, 0, 1) : 0.5;
      const p = clamp(0.58 + (s.tr_me.tackle - s.tr_cpu) * 0.3 + timing * 0.3, 0.1, 0.95);
      if (s.rng() < p) {
        s.tr_down = true; s.ball.state = "dead";
        s.event("tackle", { by: dl.id, carrier: "RB" });
        const gain = back.y - LOS;
        if (gain <= 2) return s.endOff(false, gain <= 0, "stop", gain <= 0 ? `Tackle for loss — ${Math.abs(gain).toFixed(0)} back.` : `Stopped him at ${gain.toFixed(0)}.`);
        return s.endOff(true, false, "gain", `Got him, but he got ${gain.toFixed(0)} yards.`);
      }
      s.tr_reachT = t + 0.3; s.pop("Missed!");
    } else if (input && close && t - s.tr_reachT > 0.8) { s.tr_reachT = t; s.pop("Too slow to finish!"); }
  }
  if (back.y > LOS + 4) return s.endOff(true, back.y > LOS + 7, "gain", s.tr_free ? "He got by you." : "Stuck on the block — the back's gone.");
  if (since > 7) return s.endOff(true, false, "stall", "Never got off the block.");
  return undefined;
}

export const TRENCH_GAMES = [
  { id: "olPass", title: "PASS PRO", pos: ["OT", "OG", "C"], side: "O", scheme: "mouse", risk: 1,
    how: "The mouse is your feet: stay between him and the QB. Click to punch — time it as he makes his move. Hold him 3.5 s.",
    touch: "Drag on the field to move. PUNCH as he makes his move. Hold him 3.5 s.",
    buttons: [{ label: "PUNCH", input: "click" }],
    train: ["passBlockPower", "passBlockFinesse", "handUse"], cam: { pitch: 34, dist: 11, yaw: 10, ahead: 0 },
    setup: setupPassPro, tick: tickPassPro },
  { id: "olRun", title: "RUN BLOCK", pos: ["OT", "OG", "C"], side: "O", scheme: "mouse", risk: 1,
    how: "The mouse is your fit. Click to punch as you hit him, then mash ← → to drive him. Two yards wins.",
    touch: "Drag to aim your fit. PUNCH on contact, then mash ◀ ▶.",
    buttons: [{ label: "◀", input: "tapL" }, { label: "PUNCH", input: "click" }, { label: "▶", input: "tapR" }],
    train: ["runBlock", "strength", "handUse"], cam: { pitch: 34, dist: 11, yaw: 10, ahead: 0 },
    setup: setupRunBlock, tick: tickRunBlock },
  { id: "dlRush", title: "PASS RUSH", pos: ["EDGE", "DL"], side: "D", scheme: "mouse", risk: 1,
    how: "The mouse steers your rush (flick it sideways before contact to jab). At contact: ← / → chop, double-tap rip, click bull rush then mash ← →, right-click spin.",
    touch: "Drag to steer. At contact: ◀ ▶ chop (double-tap rip), BULL then mash ◀ ▶, SPIN.",
    buttons: [{ label: "◀", input: "tapL" }, { label: "BULL", input: "click" }, { label: "▶", input: "tapR" }, { label: "SPIN", input: "rclick" }],
    train: ["speedRush", "powerRush", "handUse"], cam: { pitch: 34, dist: 11, yaw: 10, ahead: 0 },
    setup: setupPassRush, tick: tickPassRush },
  { id: "dlRun", title: "RUN DEFENSE", pos: ["EDGE", "DL"], side: "D", scheme: "mouse", risk: 1,
    how: "Click as the blocker hits you (hands). Then ← / → toward the ball to shed him, and click to finish the tackle. Stop him at 2 yards or less.",
    touch: "HANDS as he hits you, ◀ ▶ toward the ball to shed, HANDS again to tackle.",
    buttons: [{ label: "◀", input: "tapL" }, { label: "HANDS", input: "click" }, { label: "▶", input: "tapR" }],
    train: ["runDefense", "handUse", "strength"], cam: { pitch: 34, dist: 12, yaw: 10, ahead: 0 },
    setup: setupRunDef, tick: tickRunDef },
];
