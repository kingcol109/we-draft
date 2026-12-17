// src/components/simAdmin/throwAim.js — throwing in 3D (user, 2026-12-15: "the 3D throwing meter was built for 2D
// and the football goes way off screen. Clicking the 3D location is where the ball goes; holding it changes the
// trajectory").
//   press      the spot on the field under the cursor becomes the target (kept on the field, within his arm's
//              reach of sense: ≤ 65 yd) — his eyes lock on it while you hold
//   hold       how long = what kind of throw (the 2D sim's own throwProfile: Bullet → Firm → Touch → Lofted);
//              the arc it would fly right now is drawn in 3D, with the meter under it
//   release    the sim throws to that spot with that hold (engine.releaseThrow(now, true): a spot throw — chest
//              height to a receiver who'll be there, else it comes down on the grass at the ring; before, every throw
//              arrived at chest height and, with nobody there, carried 2–6 yd past the ring) — the sim's solveThrow
//              does the physics and the placement
//   Esc        let go of it without throwing
import { toScene, toSim } from "../../sim/anim/animator";
import { solveThrow, throwProfile, arrivalHeight } from "../../sim/systems/ball";
import { TUNING } from "../../sim/config";
import { FIELD } from "../../sim/field";

const MAX_AIM = 65;

// The field spot under a screen point (null above the horizon → along the ray as far as MAX_AIM)
export function aimPoint(camera, sx, sy, qb) {
  let g = camera.unproject(sx, sy);
  // above the horizon: the first spot on the field straight below it on the screen (then held to the max range)
  for (let yy = sy + 4; !g && yy < sy + 3000; yy += 6) g = camera.unproject(sx, yy);
  if (!g) return null;
  let p = toSim(g[0], g[1]);
  const dx = p.x - qb.x, dy = p.y - qb.y, d = Math.hypot(dx, dy);
  if (d > MAX_AIM) p = { x: qb.x + (dx / d) * MAX_AIM, y: qb.y + (dy / d) * MAX_AIM };
  const W = (FIELD && FIELD.width) || 53.333, Lg = (FIELD && FIELD.length) || 120;
  return { x: Math.max(0.5, Math.min(W - 0.5, p.x)), y: Math.max(0.5, Math.min(Lg - 0.5, p.y)) };
}

// The arc the ball would fly if he let go now: scene points [x, y, z] from his hand to the catch point (players:
// the engine's, to tell a throw to a man from a throw to the grass — the same call the release makes)
export function previewArc(qb, target, hold, players) {
  const B = TUNING.ball;
  const s = solveThrow(qb, target.x, target.y, hold, arrivalHeight(qb, target.x, target.y, hold, players));
  const pts = [];
  let x = qb.x + Math.cos(qb.facing) * 0.3, y = qb.y + Math.sin(qb.facing) * 0.3, z = B.releaseHeight;
  let vz = s.vz;
  const dt = 0.03;
  const total = Math.hypot(target.x - x, target.y - y);
  for (let i = 0; i < 400; i++) {
    const [X, Y] = toScene(x, y); pts.push([X, Y, z]);
    x += s.vx * dt; y += s.vy * dt; vz -= B.gravity * dt; z += vz * dt;
    const gone = Math.hypot(x - (qb.x + Math.cos(qb.facing) * 0.3), y - (qb.y + Math.sin(qb.facing) * 0.3));
    if (z <= 0.05 || (gone >= total && z <= s.arriveZ)) { const [X2, Y2] = toScene(x, y); pts.push([X2, Y2, Math.max(0, z)]); break; }
  }
  return { pts, type: s.type, u: s.u, short: s.short, speed: s.speed, angle: s.angle };
}

export const holdInfo = (hold) => { const p = throwProfile(hold); return { u: p.u, type: p.type, full: TUNING.ball.fullArcHold }; };

// Draw the target ring and the arc onto the 3D view (after drawWorld). aim: { target (sim), arc }
export function drawAim(ctx, camera, aim) {
  if (!aim || !camera) return;
  const [tx, ty] = toScene(aim.target.x, aim.target.y);
  // ring on the grass
  ctx.save();
  ctx.strokeStyle = "#f6a21d"; ctx.lineWidth = 2.5;
  for (const r of [0.6, 1.2]) {
    ctx.beginPath();
    for (let k = 0; k <= 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      const q = camera.project([tx + Math.cos(a) * r, ty + Math.sin(a) * r, 0.02]);
      if (!q) continue;
      if (k === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]);
    }
    ctx.stroke();
  }
  // the arc, dotted, brighter near the end
  if (aim.arc && aim.arc.pts.length > 1) {
    const n = aim.arc.pts.length;
    aim.arc.pts.forEach((p, i) => {
      if (i % 2) return;
      const q = camera.project(p); if (!q) return;
      const r = Math.max(1.5, (0.07 * camera.F) / q[2]);
      ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2);
      ctx.fillStyle = aim.arc.short ? "rgba(255,120,120,0.9)" : `rgba(255,255,255,${0.35 + 0.6 * (i / n)})`;
      ctx.fill();
      // its shadow on the grass: where it is over the field
      const g = camera.project([p[0], p[1], 0.02]);
      if (g && i % 6 === 0) { ctx.beginPath(); ctx.arc(g[0], g[1], 1.5, 0, Math.PI * 2); ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fill(); }
    });
    const top = aim.arc.pts.reduce((a, b) => (b[2] > a[2] ? b : a), aim.arc.pts[0]);
    const q = camera.project([top[0], top[1], top[2] + 0.6]);
    if (q) {
      ctx.font = "bold 13px system-ui, sans-serif"; ctx.textAlign = "center";
      const label = aim.arc.short ? "Can't get there" : aim.arc.type;
      ctx.fillStyle = "rgba(11,18,32,0.75)"; const w = ctx.measureText(label).width + 12; ctx.fillRect(q[0] - w / 2, q[1] - 16, w, 20);
      ctx.fillStyle = aim.arc.short ? "#ff8a8a" : "#f6a21d"; ctx.fillText(label, q[0], q[1]);
    }
  }
  ctx.restore();
}

// Camera help while the ball is in the air: frame the ball AND where it's going, pulled back by its height
export function flightFraming(ball, aimSim, base) {
  if (!aimSim) return null;
  const [ax, ay] = toScene(aimSim.x, aimSim.y);
  const gap = Math.hypot(ax - ball[0], ay - ball[1]);
  return {
    target: [(ball[0] + ax) / 2, (ball[1] + ay) / 2, Math.max(0.8, ball[2] * 0.45)],
    dist: base + ball[2] * 1.4 + gap * 0.35,
  };
}

// Where the man this throw is for will be when it gets there (user, 2026-12-16: "it throws to the wrong spot,
// especially deep"): the ball goes to the spot under the cursor, but a deep ball is in the air 2–3 s, so the receiver
// you clicked on is yards past it by then. The eligible whose run takes him closest to the spot (the same pick as the
// meter's throwFeedback) and where he'll be at arrival; drawAim shows him there so you lead him.
export function leadFor(engine, hold, aim) {
  const qb = engine.byId.QB;
  if (!qb || !aim) return null;
  const th = solveThrow(qb, aim.x, aim.y, hold);
  const T = Math.hypot(aim.x - qb.x, aim.y - qb.y) / Math.max(1, th.speed * Math.cos(th.angle));
  let best = null;
  for (const p of engine.offense) {
    if (p.role !== "WR" && p.role !== "RB") continue;
    const at = { x: p.x + p.vx * T, y: p.y + p.vy * T };
    const d = Math.hypot(aim.x - at.x, aim.y - at.y);
    if (!best || d < best.d) best = { id: p.id, from: { x: p.x, y: p.y }, at, d, T };
  }
  return best && best.d < 10 ? best : null;
}

// the receiver's run to where he'll be at arrival: a dashed line on the grass and a ghost ring there
export function drawLead(ctx, camera, lead) {
  if (!lead || !camera) return;
  const P = (q) => { const [X, Y] = toScene(q.x, q.y); return camera.project([X, Y, 0.03]); };
  const a = P(lead.from), b = P(lead.at);
  ctx.save();
  if (a && b) { ctx.setLineDash([6, 6]); ctx.strokeStyle = "rgba(120,200,255,0.9)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]); }
  const [X, Y] = toScene(lead.at.x, lead.at.y);
  ctx.strokeStyle = lead.d < 1.5 ? "#4ade80" : "rgba(120,200,255,0.95)"; ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let k = 0; k <= 28; k++) { const t = (k / 28) * Math.PI * 2; const q = camera.project([X + Math.cos(t) * 0.9, Y + Math.sin(t) * 0.9, 0.03]); if (q) { if (k === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); } }
  ctx.stroke();
  const top = camera.project([X, Y, 2.3]);
  if (top) {
    const label = `${lead.id} here${lead.d < 1.5 ? " ✓" : ` · ${lead.d.toFixed(0)} yd off`}`;
    ctx.font = "bold 12px system-ui, sans-serif"; ctx.textAlign = "center";
    const w = ctx.measureText(label).width + 10;
    ctx.fillStyle = "rgba(11,18,32,0.8)"; ctx.fillRect(top[0] - w / 2, top[1] - 15, w, 18);
    ctx.fillStyle = lead.d < 1.5 ? "#4ade80" : "#9fd4ff"; ctx.fillText(label, top[0], top[1] - 2);
  }
  ctx.restore();
}
