// src/utils/studio/playTag.js
//
// The strength / weakness tag drawn bottom left of the film window (user,
// 2026-11-28) — the Breakdown Studio's preview and its MP4 export.
// tag: timeline.tagAt's { text, seg, in, out }. Green check for a strength,
// red cross for a weakness (the breakdown's own colors); it wipes in from
// the left and wipes back out.
const GREEN = "#1e9e57";
const RED = "#d23c3c";
const NAVY = "#00264d";
const DISP = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const ease = (x) => 1 - (1 - x) ** 3;

export const TAG_SEGS = ["strengths", "weaknesses"];

function mark(ctx, kind, cx, cy, r) {
  ctx.save();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(3, r * 0.3);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (kind === "check") {
    ctx.moveTo(cx - r * 0.5, cy + r * 0.02);
    ctx.lineTo(cx - r * 0.14, cy + r * 0.38);
    ctx.lineTo(cx + r * 0.52, cy - r * 0.36);
  } else {
    const d = r * 0.4;
    ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d);
    ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx - d, cy + d);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawPlayTag(ctx, box, tag) {
  if (!tag?.text) return;
  const show = ease(Math.min(tag.in ?? 1, tag.out ?? 1));
  if (show <= 0.001) return;
  const weak = tag.seg === "weaknesses";
  const color = weak ? RED : GREEN;
  const h = Math.round(Math.max(48, box.h * 0.085));
  const pad = Math.round(box.h * 0.035);
  const x = box.x + pad;
  const y = box.y + box.h - pad - h;
  const text = String(tag.text).toUpperCase();
  // The words fit in up to ~60% of the window.
  let size = Math.round(h * 0.68);
  const maxW = box.w * 0.6;
  ctx.save();
  ctx.font = `${size}px ${DISP}`;
  while (size > h * 0.4 && ctx.measureText(text).width > maxW) { size -= 1; ctx.font = `${size}px ${DISP}`; }
  const tw = Math.min(maxW, ctx.measureText(text).width);
  const w = h + Math.round(h * 0.34) * 2 + tw;
  // Wipe: the box opens left to right.
  ctx.beginPath();
  ctx.rect(x - 12, y - 12, (w + 24) * show, h + 24);
  ctx.clip();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 14;
  ctx.fillStyle = NAVY;
  ctx.fillRect(x, y, w, h);
  ctx.shadowBlur = 0;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, h, h);
  ctx.fillRect(x, y + h - Math.max(3, h * 0.06), w, Math.max(3, h * 0.06));
  mark(ctx, weak ? "cross" : "check", x + h / 2, y + h / 2, h * 0.32);
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + h + Math.round(h * 0.34), y + h / 2 + size * 0.04, maxW);
  ctx.restore();
}
