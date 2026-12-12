// src/utils/studio/filmFiller.js
//
// The film window with no film in it (user, 2026-12-11): a quiet stand-in —
// dark navy, faint yard lines and hashes, a soft play mark in the middle — so
// an empty window reads as "video goes here", never as a broken black hole.
export function drawFilmFiller(ctx, box) {
  if (!box || box.w <= 0 || box.h <= 0) return;
  const { x, y, w, h } = box;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, "#0d1a2e");
  g.addColorStop(1, "#070e1a");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // Yard lines and hash marks, barely there.
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth = Math.max(1, h * 0.003);
  const n = 8;
  for (let i = 1; i < n; i += 1) {
    const lx = x + (w * i) / n;
    ctx.beginPath(); ctx.moveTo(lx, y); ctx.lineTo(lx, y + h); ctx.stroke();
    for (const hy of [0.36, 0.64]) {
      for (let k = 1; k < 5; k += 1) {
        const hx = lx + (w / n) * (k / 5);
        ctx.beginPath(); ctx.moveTo(hx, y + h * hy - h * 0.012); ctx.lineTo(hx, y + h * hy + h * 0.012); ctx.stroke();
      }
    }
  }
  // A soft light in the middle and a faint play mark.
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.55);
  rg.addColorStop(0, "rgba(120,150,200,0.07)");
  rg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = rg;
  ctx.fillRect(x, y, w, h);
  const r = h * 0.075;
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.lineWidth = Math.max(1.5, h * 0.004);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.09)";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.3, cy - r * 0.42);
  ctx.lineTo(cx + r * 0.46, cy);
  ctx.lineTo(cx - r * 0.3, cy + r * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
