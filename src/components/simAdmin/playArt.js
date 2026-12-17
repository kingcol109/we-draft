// src/components/simAdmin/playArt.js — the 3D sim's play art, drawn like play art and not like a diagram (user,
// 2026-12-16: "the play art looks too scientific, make it look more like art, both in the playbook and on the field").
//
// The routes, blocks and tracks are still the 2D sim's own (render.js drawPlayArt / drawDefenseArt: the same landmarks
// and blocking call the players run). They draw into a stand-in canvas context that restyles every stroke:
//   - every receiver his own route colour (the k-th route drawn = the k-th man with a route), his dot to match
//   - thick lines with a dark outline, rounded breaks, round ends; bold arrowheads; soft block "T"s
//   - zones as soft filled areas with a light edge
// map(x, y) → [sx, sy] | null decides where a sim point lands: through the 3D camera on the field (drawArt3D) or
// top-down on a playbook card (drawArtCard).
import { drawPlayArt, drawDefenseArt, ART } from "../../sim/render";
import { toScene } from "../../sim/anim/animator";
import { CX, LOS, FIELD } from "../../sim/field";

export const ROUTE_COLORS = ["#ffd23f", "#ff5d8f", "#3fd0ff", "#b38bff", "#7dff9c", "#ff9f40"];
const OUTLINE = "rgba(6,12,26,0.92)";
const lowerHex = (c) => String(c || "").toLowerCase();

// ctx: the real canvas; map: sim → screen; px: line width in px for the 2D renderer's 0.16-yd line; dashPx: px per yd
// of dash; corner: rounding radius (px) at a route's breaks
export function artContext(ctx, map, { px = 4, dashPx = 14, corner = 10, arrow = 1.5 } = {}) {
  let pts = [], subs = [], closed = false, isRect = false, dash = [], color = "#fff", fill = "#fff", lw = px;
  let routeN = 0, curRoute = null;
  const flush = () => { if (pts.length) subs.push({ pts, closed, rect: isRect }); pts = []; closed = false; isRect = false; };
  const screen = (list) => list.map(([x, y]) => map(x, y)).filter(Boolean);
  const roundedPath = (P, isClosed) => {
    ctx.beginPath();
    if (P.length < 3 || isClosed) { P.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); if (isClosed) ctx.closePath(); return; }
    ctx.moveTo(P[0][0], P[0][1]);
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1], b = P[i], c = P[i + 1];
      const r = Math.min(corner, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, Math.hypot(c[0] - b[0], c[1] - b[1]) / 2);
      ctx.arcTo(b[0], b[1], c[0], c[1], Math.max(0.1, r));
    }
    const z = P[P.length - 1]; ctx.lineTo(z[0], z[1]);
  };
  const strokeAll = () => {
    flush();
    const isRoute = lowerHex(color) === lowerHex(ART.route);
    let col = color;
    if (isRoute) { curRoute = ROUTE_COLORS[routeN % ROUTE_COLORS.length]; routeN++; col = curRoute; }
    for (const s of subs) {
      const P = screen(s.pts); if (P.length < 2) continue;
      ctx.save();
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.setLineDash(dash.map((d) => d * dashPx));
      roundedPath(P, s.closed); ctx.strokeStyle = OUTLINE; ctx.lineWidth = lw + 3.5; ctx.stroke();
      roundedPath(P, s.closed); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke();
      ctx.restore();
    }
    subs = [];
  };
  const fillAll = () => {
    flush();
    // an arrowhead (a small closed triangle right after a route) takes that route's colour, bigger and outlined
    const isArrowCol = lowerHex(fill) === lowerHex(ART.route);
    for (const s of subs) {
      if (s.rect) { zone(s.pts); continue; }
      let P = screen(s.pts); if (P.length < 3) continue;
      const small = s.pts.length <= 4;
      if (small) { const cx = P.reduce((a, q) => a + q[0], 0) / P.length, cy = P.reduce((a, q) => a + q[1], 0) / P.length; P = P.map((q) => [cx + (q[0] - cx) * arrow, cy + (q[1] - cy) * arrow]); }
      ctx.save();
      ctx.beginPath(); P.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath();
      ctx.fillStyle = small && isArrowCol && curRoute ? curRoute : fill; ctx.fill();
      if (small) { ctx.lineJoin = "round"; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.stroke(); }
      else { ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.restore();
    }
    subs = [];
  };
  // a zone: a soft rounded area in its colour, a light dashed edge
  const zone = (corners) => {
    const [a, , c] = corners; const x0 = Math.min(a[0], c[0]), x1 = Math.max(a[0], c[0]), y0 = Math.min(a[1], c[1]), y1 = Math.max(a[1], c[1]);
    const r = Math.min(2.5, (x1 - x0) / 3, (y1 - y0) / 3), n = 6, sim = [];
    const corner = (cx, cy, a0) => { for (let k = 0; k <= n; k++) { const t = a0 + (Math.PI / 2) * (k / n); sim.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); } };
    corner(x1 - r, y1 - r, 0); corner(x0 + r, y1 - r, Math.PI / 2); corner(x0 + r, y0 + r, Math.PI); corner(x1 - r, y0 + r, Math.PI * 1.5);
    const P = screen(sim); if (P.length < 3) return;
    const base = String(fill).match(/rgba?\(([^)]+)\)/); const rgb = base ? base[1].split(",").slice(0, 3).join(",") : "255,255,255";
    ctx.save();
    ctx.beginPath(); P.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath();
    ctx.fillStyle = `rgba(${rgb},0.17)`; ctx.fill();
    ctx.setLineDash([7, 6]); ctx.lineWidth = 2; ctx.strokeStyle = `rgba(${rgb},0.55)`; ctx.stroke();
    ctx.restore();
  };
  const ring = (x, y, rx, ry, a0 = 0, a1 = Math.PI * 2) => { flush(); const n = 28; for (let k = 0; k <= n; k++) { const a = a0 + ((a1 - a0) * k) / n; pts.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]); } };
  return {
    routes: () => routeN,
    set strokeStyle(v) { color = v; }, set fillStyle(v) { fill = v; }, set lineWidth(v) { lw = Math.max(2, (v / 0.16) * px); },
    set globalAlpha(v) { ctx.globalAlpha = v; }, set lineCap(v) {}, set lineJoin(v) {}, set font(v) {}, set textAlign(v) {}, set textBaseline(v) {},
    setLineDash(d) { dash = d || []; },
    save() {}, restore() {},
    beginPath() { pts = []; subs = []; closed = false; },
    moveTo(x, y) { flush(); pts.push([x, y]); },
    lineTo(x, y) { pts.push([x, y]); },
    closePath() { closed = true; },
    arc(x, y, r, a0, a1) { ring(x, y, r, r, a0, a1); },
    ellipse(x, y, rx, ry, rot, a0, a1) { ring(x, y, rx, ry, a0, a1); },
    rect(x, y, w, h) { flush(); pts.push([x, y], [x + w, y], [x + w, y + h], [x, y + h]); closed = true; isRect = true; },
    fillRect(x, y, w, h) { this.beginPath(); this.rect(x, y, w, h); this.fill(); },
    strokeRect(x, y, w, h) { this.beginPath(); this.rect(x, y, w, h); this.stroke(); },
    stroke() { strokeAll(); }, fill() { fillAll(); },
    fillText() {}, strokeText() {}, measureText() { return { width: 0 }; },
  };
}

// The men who run a route, in the order drawPlayArt draws them (→ their colour)
export function routeRunners(engine) {
  return engine.offense.filter((o) => o.assignment && o.assignment.kind === "route" && o.assignment.route).map((o) => o.id);
}

// On the 3D field, before the snap. which: "off" | "def"
export function drawArt3D(ctx, camera, engine, which) {
  if (!camera || !engine || engine.state !== "PRE_SNAP") return;
  const map = (x, y) => { const [X, Y] = toScene(x, y); const q = camera.project([X, Y, 0.05]); return q ? [q[0], q[1]] : null; };
  ctx.save();
  try { (which === "def" ? drawDefenseArt : drawPlayArt)(artContext(ctx, map, { px: 4.2, dashPx: 16, corner: 12 }), engine); } catch (e) { /* a play the art doesn't know */ }
  ctx.restore();
}

// A playbook card, top-down: a dark board, faint yard lines, the line of scrimmage, the art, then the men (receivers
// in their route colour, the line in white, the QB and back in gold).
export function drawArtCard(ctx, engine, W, H, dpr = 1) {
  const scale = Math.min(W / 42, (H * 0.7) / 22);       // 42 yd across, or ~22 yd of depth above the line
  const baseY = H * 0.74;
  const map = (x, y) => [W / 2 + (x - CX) * scale, baseY - (y - LOS) * scale];
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#0d1a33"); g.addColorStop(1, "#0a1428");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // faint turf lines every 5 yd, hashes
  ctx.strokeStyle = "rgba(255,255,255,0.07)"; ctx.lineWidth = 1;
  for (let d = -15; d <= 40; d += 5) { const y = baseY - d * scale; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  const hash = (FIELD.width / 2 - 20 + 0.5);
  [CX - hash, CX + hash].forEach((hx) => { const x = W / 2 + (hx - CX) * scale; for (let d = -10; d <= 40; d++) { const y = baseY - d * scale; ctx.beginPath(); ctx.moveTo(x - 3, y); ctx.lineTo(x + 3, y); ctx.stroke(); } });
  // line of scrimmage: a soft gold band
  ctx.fillStyle = "rgba(246,162,29,0.18)"; ctx.fillRect(0, baseY - 2, W, 4);
  ctx.fillStyle = "rgba(246,162,29,0.7)"; ctx.fillRect(0, baseY - 0.75, W, 1.5);
  try { drawPlayArt(artContext(ctx, map, { px: Math.max(3, scale * 0.3), dashPx: scale * 0.9, corner: Math.max(5, scale * 0.6), arrow: 2 }), engine); } catch (e) { /* skip the art */ }
  const runners = routeRunners(engine);
  for (const p of engine.offense) {
    const [x, y] = map(p.x, p.y);
    const ri = runners.indexOf(p.id);
    const col = ri >= 0 ? ROUTE_COLORS[ri % ROUTE_COLORS.length] : p.role === "OL" ? "#e8edf5" : "#f6a21d";
    const r = Math.max(4, 0.85 * scale);
    ctx.beginPath(); ctx.arc(x, y, r + 2, 0, Math.PI * 2); ctx.fillStyle = "rgba(6,12,26,0.95)"; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    if (p.role === "QB" && r > 6) { ctx.fillStyle = "#0a1428"; ctx.font = `900 ${Math.round(r * 1.1)}px Arial`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("QB", x, y + 0.5); }
  }
}
