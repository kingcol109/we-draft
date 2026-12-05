// src/components/draftLottery/draw.js
//
// Draft Lottery (user, 2026-12-04): a video a position — three (up to five)
// prospects picked as "lottery tickets", revealed one at a time. The site's
// blue + gold breakdown frame (same windows as Draft Breakdowns, so the EDIT
// studio's film formula runs on it unchanged); the tickets themselves are loud,
// campy scratch-offs (user, 2026-12-05): each ticket its own hot-color "game",
// sunbursts, bubbly outlined type, printed latex — and no coin anywhere.
//
// The show (segments — lotterySegs):
//   intro      the cold open: film full screen, the face cam small top right,
//              a DRAFT LOTTERY scratcher banner, its latex scratched off, then it flies
//              into a small series chip top left
//   t{n}       ticket n: a scratch-off drops into the film window, the latex
//              comes off his action shot + name (the default), then that morphs
//              into his card — the still behind the talk (measurements, season
//              stats, We-Draft.com grade; the stub: the odds + "if he hits",
//              each scratched in turn). lv.revealStyle "card": the latex comes
//              straight off the card. The header swaps TICKET #n for his name.
//              The panel: a plug.
//   t{n}f      his film: the ticket tears in two and falls away; the panel
//              becomes his ticket stub. (sub — folded into ticket n's chapter)
//   closer     WHICH TICKET HITS? — the tickets side by side, comment 1, 2 or 3
//
// Every frame is a pure function of (lv, view): view { seg, step, anim?, t? }
// (t 0…1 through the clip; none = the still), so the preview, the EDIT
// studio and the MP4 export all draw the same thing. Scratch paths, flakes
// and sparkles come from seeded randoms.
import { ensureFonts } from "../AdminDraftBreakdowns";
import { loadImage } from "../AdminSideGraphics";
import { gradeLabel, gradeLook } from "../../utils/gradeScale";
import { drawProgressBar } from "../../utils/video/progressBar";
import WeDraftLogo from "../../assets/Logo2.png";
import KingColdLogo from "../../assets/KingColdSports.png";

export const W = 1920;
export const H = 1080;
export const VID = { x: 36, y: 150, w: 1440, h: 810 };
export const FACE = { x: 1500, y: 36, w: 384, h: 216 };
export const PANEL = { x: 1500, y: 276, w: 384, h: 684 };
export const VID_INTRO = { x: 0, y: 0, w: W, h: H };
export const FACE_INTRO = { x: W - 36 - 320, y: 36, w: 320, h: 180 };
export const ZOOM_S = 0.8;
export const INTRO_S = 6;
export const REVEAL_S = 6.4;
export const TEAR_S = 1.4;
export const CLOSER_S = 3.2;

const BLUE = "#0055a5";
const NAVY = "#00264d";
const DEEP = "#001833";
const GOLD = "#f6a21d";
const GOLD_HI = "#ffe08a";
const INK = "#0b1f3a";
const DISP = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const BODY = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const HEAVY = '"Montserrat", "Arial Black", Impact, sans-serif';
const disp = (s) => `${s}px ${DISP}`;
const body = (s, w = 700) => `${w} ${s}px ${BODY}`;
const heavy = (s, it = false) => `${it ? "italic " : ""}900 ${s}px ${HEAVY}`;

// ── Timing ──
const ease = (p) => 1 - (1 - p) ** 3;
const easeIn = (p) => p * p * p;
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const easeBack = (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
// Seconds-based: how far along (0…1) a move from a to b is at sec (sec undefined = done).
const ph = (sec, a, b) => (sec == null ? 1 : ease(clamp01((sec - a) / (b - a))));
const pop = (sec, a, b) => (sec == null ? 1 : easeBack(clamp01((sec - a) / (b - a))));
const lerp = (a, b, k) => a + (b - a) * k;
const lerpBox = (a, b, z) => ({ x: lerp(a.x, b.x, z), y: lerp(a.y, b.y, z), w: lerp(a.w, b.w, z), h: lerp(a.h, b.h, z) });

// A seeded random (mulberry32) — the same flakes every time the frame is drawn.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Drawing helpers ──
const alpha = (hex, a) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const isHex = (hex) => /^#?[0-9a-f]{6}$/i.test(String(hex || "").trim());
const hex = (c, fb) => (isHex(c) ? `#${String(c).trim().replace("#", "")}` : fb);
const lum = (c) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || "").trim());
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
};
const darken = (c, k) => {
  const n = parseInt(String(c).trim().replace("#", ""), 16);
  const ch = (v) => Math.round(v * (1 - k)).toString(16).padStart(2, "0");
  return `#${ch(n >> 16)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
};
function rr(ctx, x, y, w, h, r) {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
}
function fit(ctx, text, x, y, maxW, max, min = 12, align = "left", f = disp) {
  let size = max;
  ctx.font = f(size);
  while (size > min && ctx.measureText(text).width > maxW) { size -= 1; ctx.font = f(size); }
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.textAlign = "left";
  return size;
}
function fitSize(ctx, text, maxW, max, min, f = disp) {
  let size = max;
  ctx.font = f(size);
  while (size > min && ctx.measureText(text).width > maxW) { size -= 1; ctx.font = f(size); }
  return size;
}
function wrapLines(ctx, text, maxW, size, maxLines, f = disp) {
  ctx.font = f(size);
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  let i = 0;
  for (; i < words.length; i += 1) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= maxW || !line) { line = next; continue; }
    lines.push(line);
    line = words[i];
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) { lines.push(line); i = words.length; }
  if (i < words.length && lines.length) lines[lines.length - 1] = `${lines[lines.length - 1]}…`;
  return lines;
}
function wrapFit(ctx, text, maxW, max, min, maxLines, f = disp) {
  for (let s = max; s >= min; s -= 2) {
    const lines = wrapLines(ctx, text, maxW, s, maxLines, f);
    ctx.font = f(s);
    if ((!lines.some((l) => l.endsWith("…")) && lines.every((l) => ctx.measureText(l).width <= maxW)) || s - 2 < min) return { size: s, lines };
  }
  return { size: min, lines: wrapLines(ctx, text, maxW, min, maxLines, f) };
}
function contain(ctx, img, x, y, w, h, a = 1) {
  if (!img) return;
  const s = Math.min(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}
function frameBox(ctx, box, color, bw, r, hole) {
  rr(ctx, box.x - bw, box.y - bw, box.w + bw * 2, box.h + bw * 2, r + bw);
  ctx.fillStyle = color;
  ctx.fill();
  if (!hole) return;
  ctx.save();
  rr(ctx, box.x, box.y, box.w, box.h, r);
  ctx.clip();
  ctx.clearRect(box.x, box.y, box.w, box.h);
  ctx.restore();
}
function stripes(ctx, x, y, w, h, a = 0.045) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.globalAlpha = a;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 34;
  for (let sx = x - h; sx < x + w; sx += 124) { ctx.beginPath(); ctx.moveTo(sx, y + h); ctx.lineTo(sx + h, y); ctx.stroke(); }
  ctx.restore();
}
// A four-point sparkle.
function sparkle(ctx, x, y, r, color = "#ffffff") {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fillStyle = color;
  ctx.fill();
}
function scaled(ctx, s, cx, cy, fn) {
  if (s <= 0) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
  fn();
  ctx.restore();
}
function animIn(ctx, p, dx, dy, fn) {
  if (p <= 0) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, p);
  ctx.translate(dx * (1 - p), dy * (1 - p));
  fn();
  ctx.restore();
}
function shine(ctx, box, p, r = 0, a = 0.5) {
  if (p <= 0 || p >= 1) return;
  const sx = box.x - 220 + (box.w + 440) * p;
  ctx.save();
  rr(ctx, box.x, box.y, box.w, box.h, r);
  ctx.clip();
  ctx.translate(sx, box.y + box.h / 2);
  ctx.rotate(0.35);
  const g = ctx.createLinearGradient(-110, 0, 110, 0);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.5, `rgba(255,255,255,${a})`);
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(-110, -box.h * 1.5, 220, box.h * 3);
  ctx.restore();
}
const offscreen = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.ceil(w), height: Math.ceil(h) });
// Gold foil fill for big words (top light, bottom deep) — y0/y1 the text's top/bottom.
function foil(ctx, y0, y1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, GOLD_HI);
  g.addColorStop(0.45, GOLD);
  g.addColorStop(0.55, "#e08a0c");
  g.addColorStop(1, "#ffcf5a");
  return g;
}


// ── The scratcher look: what real scratch-offs do — hot colors, sunbursts,
// starbursts, fat bubbly type (a 3D drop, an ink outline, a white rim),
// confetti, latex printed over with the game's art. No coin anywhere: the
// latex just scratches away. ──
// Each ticket is its own "game" (its colors), the way a store's tickets differ.
const GAMES = [
  { a: "#ff2d87", b: "#ff7a00", c: "#ffe11a", d: "#7b2ff7", ink: "#2a0638", lite: "#fff7dc" }, // pink + orange
  { a: "#00a8ff", b: "#00d26a", c: "#ffe11a", d: "#ff2d87", ink: "#04203d", lite: "#eafbff" }, // blue + green
  { a: "#8b2cff", b: "#ff3b30", c: "#ffd60a", d: "#00a8ff", ink: "#1d0636", lite: "#f5eeff" }, // purple + red
  { a: "#ff7a00", b: "#ff2d87", c: "#ffe11a", d: "#00a8ff", ink: "#3a1200", lite: "#fff3e2" }, // orange + pink
  { a: "#00c46a", b: "#00a8ff", c: "#ffe11a", d: "#ff2d87", ink: "#002a18", lite: "#ecfff4" }, // green + blue
];
const gameOf = (n) => GAMES[(Math.max(1, Number(n) || 1) - 1) % GAMES.length];
const CANDY = ["#fffbd0", "#ffe11a", "#ff9d00"]; // the yellow candy fill, top → bottom
// Rays out of (cx, cy): c1 the ground, c2 every other ray.
function sunburst(ctx, cx, cy, R, rays, c1, c2, rot = 0) {
  ctx.fillStyle = c1;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c2;
  for (let i = 0; i < rays; i += 1) {
    const a0 = rot + (i / rays) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, a0, a0 + Math.PI / rays);
    ctx.closePath();
    ctx.fill();
  }
}
// A jagged starburst badge (the path).
function burstPath(ctx, cx, cy, ro, ri, pts, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < pts * 2; i += 1) {
    const a = rot + (i * Math.PI) / pts;
    const r = i % 2 ? ri : ro;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
}
const starPath = (ctx, cx, cy, ro, ri = ro * 0.45, rot = -Math.PI / 2) => burstPath(ctx, cx, cy, ro, ri, 5, rot);
// Bubbly scratcher type. glyphs: [{ t, x, y, rot? }] — one per letter (an arch) or one string.
// o: { font, fill (a color or [top … bottom]), ink, rim (null = none), depth, inkW, rimW, align, shadow }
function bubbleGlyphs(ctx, glyphs, size, o = {}) {
  const font = o.font || ((s) => heavy(s));
  const ink = o.ink || "#1d0636";
  const depth = o.depth ?? size * 0.08;
  const inkW = o.inkW ?? Math.max(4, size * 0.24);
  const rimW = o.rimW ?? Math.max(2, size * 0.1);
  const each = (fn) => glyphs.forEach((g) => {
    ctx.save();
    ctx.translate(g.x, g.y);
    if (g.rot) ctx.rotate(g.rot);
    fn(g.t);
    ctx.restore();
  });
  ctx.save();
  ctx.font = font(size);
  ctx.textAlign = o.align || "left";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (o.spacing) ctx.letterSpacing = o.spacing;
  // The 3D drop (under a soft shadow), then the ink outline stepping up to the letters.
  if (o.shadow !== false) {
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = size * 0.12;
    ctx.shadowOffsetY = size * 0.06;
  }
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineWidth = inkW;
  each((t) => { ctx.strokeText(t, depth * 0.4, depth); ctx.fillText(t, depth * 0.4, depth); });
  ctx.shadowColor = "transparent";
  const steps = Math.max(1, Math.round(depth / 3));
  for (let s = steps - 1; s >= 0; s -= 1) {
    const d = (depth * s) / steps;
    each((t) => ctx.strokeText(t, d * 0.4, d));
  }
  if (o.rim !== null) {
    ctx.strokeStyle = o.rim || "#ffffff";
    ctx.lineWidth = rimW;
    each((t) => ctx.strokeText(t, 0, 0));
  }
  const f = o.fill || CANDY;
  if (Array.isArray(f)) {
    const g = ctx.createLinearGradient(0, -size * 0.74, 0, size * 0.02);
    f.forEach((c, i) => g.addColorStop(i / Math.max(1, f.length - 1), c));
    ctx.fillStyle = g;
  } else ctx.fillStyle = f;
  each((t) => ctx.fillText(t, 0, 0));
  ctx.restore();
}
const bubble = (ctx, text, x, y, size, o) => bubbleGlyphs(ctx, [{ t: text, x, y }], size, o);
// The biggest bubbly size (≤ max) whose text, outline and all, fits maxW.
function bubbleSize(ctx, text, maxW, max, min, font = (s) => heavy(s)) {
  let s = max;
  for (; s > min; s -= 2) {
    ctx.font = font(s);
    if (ctx.measureText(text).width + s * 0.3 <= maxW) break;
  }
  return s;
}
// Letters on an arch (a rainbow): centered on cx, the middle letter's baseline at y; R the bend.
function archGlyphs(ctx, text, cx, y, size, R, font = (s) => heavy(s)) {
  ctx.font = font(size);
  const chars = [...text];
  const ws = chars.map((c) => ctx.measureText(c).width);
  const total = ws.reduce((s, w) => s + w, 0);
  let at = -total / 2;
  return chars.map((c, i) => {
    const mid = at + ws[i] / 2;
    at += ws[i];
    const th = mid / R;
    return { t: c, x: cx + Math.sin(th) * R, y: y + R - Math.cos(th) * R, rot: th };
  });
}
// Small words with an ink edge (fine print, labels on loud grounds).
function outlined(ctx, text, x, y, maxW, max, min, align, f, fill = "#ffffff", ink = "#1d0636", lw = 4) {
  const size = fitSize(ctx, text, maxW, max, min, f);
  ctx.save();
  ctx.font = f(size);
  ctx.textAlign = align;
  ctx.lineJoin = "round";
  ctx.strokeStyle = ink;
  ctx.lineWidth = lw;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
  return size;
}
// Halftone dots, fading out from a point (ox, oy) over reach.
function halftone(ctx, x, y, w, h, ox, oy, reach, color, step = 22, max = 7) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = color;
  for (let yy = y, row = 0; yy < y + h + step; yy += step, row += 1) {
    for (let xx = x + (row % 2 ? step / 2 : 0); xx < x + w + step; xx += step) {
      const k = 1 - Math.hypot(xx - ox, yy - oy) / reach;
      if (k <= 0) continue;
      ctx.beginPath();
      ctx.arc(xx, yy, 0.6 + max * k, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
// Confetti lying in a box: little strips and stars (seeded).
function confetti(ctx, box, count, seed, colors) {
  const r = rng(seed);
  for (let i = 0; i < count; i += 1) {
    const x = box.x + r() * box.w;
    const y = box.y + r() * box.h;
    const s = 6 + r() * 12;
    const c = colors[Math.floor(r() * colors.length)];
    const star = r() > 0.7;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(r() * Math.PI);
    ctx.fillStyle = c;
    if (star) { starPath(ctx, 0, 0, s * 0.8); ctx.fill(); } else ctx.fillRect(-s / 2, -s * 0.22, s, s * 0.44);
    ctx.restore();
  }
}
// Confetti thrown out of (cx, cy) at t0, falling (sec: the clip's seconds).
function confettiBurst(ctx, cx, cy, sec, t0, seed, colors, count = 46, power = 520) {
  if (sec == null || sec < t0 || sec > t0 + 1.8) return;
  const r = rng(seed);
  const age = sec - t0;
  for (let i = 0; i < count; i += 1) {
    const ang = r() * Math.PI * 2;
    const v = 240 + r() * power;
    const life = 1.0 + r() * 0.7;
    const s = 8 + r() * 14;
    const c = colors[Math.floor(r() * colors.length)];
    const star = r() > 0.72;
    const spin = (r() - 0.5) * 14;
    if (age > life) continue;
    const drag = 1 - Math.min(0.6, age * 0.5);
    const x = cx + Math.cos(ang) * v * age * drag;
    const y = cy + (Math.sin(ang) * v - 280) * age * drag + 0.5 * 1300 * age * age;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, (life - age) / 0.35);
    ctx.translate(x, y);
    ctx.rotate(spin * age);
    ctx.fillStyle = c;
    if (star) { starPath(ctx, 0, 0, s * 0.7); ctx.fill(); } else ctx.fillRect(-s / 2, -s * 0.2, s, s * 0.4 * Math.abs(Math.cos(spin * age)) + 2);
    ctx.restore();
  }
}
// A football (printed on the latex).
function football(ctx, x, y, s, rot, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.ellipse(0, 0, s, s * 0.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = Math.max(1.5, s * 0.1);
  ctx.beginPath();
  ctx.moveTo(-s * 0.4, 0);
  ctx.lineTo(s * 0.4, 0);
  for (let i = -2; i <= 2; i += 1) { ctx.moveTo(i * s * 0.14, -s * 0.16); ctx.lineTo(i * s * 0.14, s * 0.16); }
  ctx.stroke();
  ctx.restore();
}
// Metallic silver: a diagonal sheen, a fine grain.
function silverFill(ctx, x, y, w, h, seed) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, "#dfe3e8");
  g.addColorStop(0.3, "#b3b9c2");
  g.addColorStop(0.5, "#eef0f3");
  g.addColorStop(0.72, "#a9afb8");
  g.addColorStop(1, "#d5d9de");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  const r = rng(seed);
  for (let i = 0; i < (w * h) / 90; i += 1) {
    ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${0.15 + r() * 0.25})` : `rgba(60,66,78,${0.08 + r() * 0.14})`;
    ctx.fillRect(x + r() * w, y + r() * h, 1 + r() * 1.6, 1 + r() * 1.6);
  }
}
// Scratch-off latex (w × h, at 0,0): silver, printed over with the game's stars and footballs.
function latex(ctx, w, h, seed, G, icon = 34) {
  silverFill(ctx, 0, 0, w, h, seed);
  const r = rng(seed * 7 + 1);
  const cols = [G.a, G.d, G.b];
  ctx.save();
  ctx.globalAlpha = 0.42;
  const dy = icon * 2.1;
  for (let y = icon * 0.8, row = 0; y < h + icon; y += dy, row += 1) {
    for (let x = (row % 2 ? icon * 1.1 : 0) + icon * 0.6; x < w + icon; x += icon * 2.2) {
      const c = cols[Math.floor(r() * cols.length)];
      if (r() > 0.5) { starPath(ctx, x, y, icon * 0.5, icon * 0.22, -Math.PI / 2 + (r() - 0.5) * 0.6); ctx.fillStyle = c; ctx.fill(); } else football(ctx, x, y, icon * 0.46, (r() - 0.5) * 1.2, c);
    }
  }
  ctx.restore();
}
// The latex's bevel: light top-left, dark bottom-right.
function bevel(ctx, w, h, k = 6) {
  ctx.lineWidth = k;
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.beginPath();
  ctx.moveTo(k * 0.7, h - 18);
  ctx.lineTo(k * 0.7, k * 0.7);
  ctx.lineTo(w - 18, k * 0.7);
  ctx.stroke();
  ctx.strokeStyle = "rgba(40,46,58,0.35)";
  ctx.beginPath();
  ctx.moveTo(w - k * 0.7, 18);
  ctx.lineTo(w - k * 0.7, h - k * 0.7);
  ctx.lineTo(18, h - k * 0.7);
  ctx.stroke();
}
// A sticker: the cutout with a fat white edge (cached per image + size).
const stickerCache = new Map();
function sticker(img, w, h, thick) {
  const k = `${idOf(img)}|${Math.round(w)}|${Math.round(h)}|${thick}`;
  if (stickerCache.has(k)) return stickerCache.get(k);
  const pad = Math.ceil(thick * 1.5);
  const sil = offscreen(w + pad * 2, h + pad * 2);
  const s = sil.getContext("2d");
  s.drawImage(img, pad, pad, w, h);
  s.globalCompositeOperation = "source-in";
  s.fillStyle = "#ffffff";
  s.fillRect(0, 0, sil.width, sil.height);
  const c = offscreen(w + pad * 2, h + pad * 2);
  const g = c.getContext("2d");
  for (let i = 0; i < 20; i += 1) {
    const a = (i / 20) * Math.PI * 2;
    g.drawImage(sil, Math.cos(a) * thick, Math.sin(a) * thick);
  }
  g.drawImage(img, pad, pad, w, h);
  const out = { c, pad };
  stickerCache.set(k, out);
  if (stickerCache.size > 6) stickerCache.delete(stickerCache.keys().next().value);
  return out;
}

// ── The images every frame uses ──
let siteImgs = null;
const site = () => {
  siteImgs ||= Promise.all([loadImage(WeDraftLogo), loadImage(KingColdLogo)]).then(([wd, kcs]) => ({ wd, kcs }));
  return siteImgs;
};
// An id per image (cache keys).
const imgIds = new WeakMap();
let imgN = 0;
const idOf = (im) => {
  if (!im) return 0;
  if (!imgIds.has(im)) { imgN += 1; imgIds.set(im, imgN); }
  return imgIds.get(im);
};

// ── The show's sections, clips and windows ──
export const ticketKey = (n) => `t${n}`;
export const filmKey = (n) => `t${n}f`;
const nameOf = (t) => `${t?.first || ""} ${t?.last || ""}`.trim();
export function lotterySegs(lv) {
  const out = [{ key: "intro", label: "INTRO", chapter: "Intro" }];
  (lv.tickets || []).forEach((t, i) => {
    const n = i + 1;
    const nm = nameOf(t);
    out.push({ key: ticketKey(n), label: `TICKET ${n}`, chapter: nm ? `Ticket ${n}: ${nm}` : `Ticket ${n}`, noFilm: true, ticket: n });
    out.push({ key: filmKey(n), label: `TICKET ${n} FILM`, chapter: nm ? `${nm} film` : `Ticket ${n} film`, sub: true, film: true, ticket: n });
  });
  out.push({ key: "closer", label: "WHICH TICKET HITS?", chapter: "Which Ticket Hits?", noFilm: true });
  return out;
}
// The usual length of each (s) — the script's estimate before there's one.
export function lotteryTimes(lv) {
  const out = { intro: 15, closer: 15 };
  (lv.tickets || []).forEach((_, i) => { out[ticketKey(i + 1)] = 25; out[filmKey(i + 1)] = 45; });
  return out;
}
// The clips (kind mov carries its anim) and stills, in show order.
export function lotteryEntries(lv) {
  const out = [];
  const mov = (seg, anim, label) => out.push({ kind: "mov", seg, step: 0, anim, label: `${label} Animated` });
  const png = (seg, label) => out.push({ kind: "png", seg, step: 0, label });
  mov("intro", "intro", "Intro Cold Open");
  png("intro", "Intro");
  (lv.tickets || []).forEach((_, i) => {
    const n = i + 1;
    mov(ticketKey(n), i === 0 ? "revealz" : "reveal", `Ticket ${n} Scratch`);
    png(ticketKey(n), `Ticket ${n}`);
    mov(filmKey(n), "tofilm", `Ticket ${n} To Film`);
    png(filmKey(n), `Ticket ${n} Film`);
  });
  mov("closer", "closer", "Which Ticket Hits");
  png("closer", "Which Ticket Hits");
  return out.map((e, i) => ({ ...e, n: i + 1, id: `${e.kind}-${e.seg}-${e.step}` }));
}
export const lotteryAnimSec = (anim) => ({ intro: INTRO_S, revealz: ZOOM_S + REVEAL_S, reveal: REVEAL_S, tofilm: TEAR_S, closer: CLOSER_S }[anim] || 0);
// The film + face cam windows for a view. The first ticket's clip zooms out of
// the full-screen intro first; a ticket landing keeps the last film frame up under it.
export function lotteryBoxes(view) {
  const v = typeof view === "string" ? { seg: view } : view;
  if (v.seg === "intro") return { VID: VID_INTRO, FACE: FACE_INTRO };
  if ((v.anim === "revealz" || v.anim === "reveal") && v.t != null) {
    const sec = v.t * lotteryAnimSec(v.anim);
    if (v.anim === "revealz" && sec < ZOOM_S) {
      const z = ease(sec / ZOOM_S);
      return { VID: lerpBox(VID_INTRO, VID, z), FACE: lerpBox(FACE_INTRO, FACE, z), hold: true };
    }
    return { VID, FACE, hold: true };
  }
  return { VID, FACE };
}
// Which ticket a section is: { n, i, film } or null.
const ticketOfSeg = (seg) => {
  const m = /^t(\d+)(f?)$/.exec(seg || "");
  return m ? { n: Number(m[1]), i: Number(m[1]) - 1, film: m[2] === "f" } : null;
};

// ── The progress bar on the package's own previews (EDIT draws its own) ──
export function lotteryBar(lv) {
  const segs = lotterySegs(lv).filter((s) => !s.sub);
  const times = { ...lotteryTimes(lv), ...(lv.times || {}) };
  let at = 0;
  const chapters = [];
  lotterySegs(lv).forEach((s) => {
    if (!s.sub) chapters.push({ t: at, id: s.key, label: s.label });
    at += Math.max(1, times[s.key] || 20);
  });
  const icons = Object.fromEntries(segs.map((s) => [s.key, lv.barIcons?.[s.key] ?? defaultIcon(s)]).filter(([, v]) => v));
  const last = segs.filter((s) => s.ticket).pop();
  const starts = {};
  let x = 0;
  lotterySegs(lv).forEach((s) => { starts[s.key] = x; x += Math.max(1, times[s.key] || 20); });
  return { chapters, icons, featured: lv.featured && chapters.some((c) => c.id === lv.featured) ? lv.featured : last?.key || null, total: at, times, starts };
}
// Each section's bar icon: the ticket's number (no school logos — they'd give the tickets away).
export const defaultIcon = (s) => (s.key === "intro" ? "vec:play" : s.key === "closer" ? "vec:people" : s.ticket ? String(s.ticket) : "");

// ══════════════════════════════════════════════════════════════════════
// The frame
// ══════════════════════════════════════════════════════════════════════
export async function drawLottery(canvas, lv, view) {
  await ensureFonts();
  const imgs = await site();
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = "0px";
  if (view.seg === "title") { drawThumb(ctx, lv, imgs); return; }
  if (view.seg === "intro") { drawIntro(ctx, lv, view.anim === "intro" ? view.t * INTRO_S : undefined); return; }

  const tk = ticketOfSeg(view.seg);
  const ticket = tk ? lv.tickets?.[tk.i] : null;
  const len = view.anim ? lotteryAnimSec(view.anim) : 0;
  const sec0 = view.anim && view.t != null ? view.t * len : undefined;
  // The first ticket's clip opens with the zoom out of the intro.
  const zoom = view.anim === "revealz" && sec0 != null && sec0 < ZOOM_S ? ease(sec0 / ZOOM_S) : null;
  const sec = view.anim === "revealz" && sec0 != null ? sec0 - ZOOM_S : sec0;

  ctx.save();
  if (zoom != null) {
    const box = lerpBox(VID_INTRO, VID, zoom);
    const k = box.w / VID.w;
    ctx.translate(box.x - VID.x * k, box.y - VID.y * k);
    ctx.scale(k, k);
  }
  backdrop(ctx);

  // The header: TICKET #n until he's scratched off, then his name.
  if (view.seg === "closer") headerCloser(ctx, lv, sec);
  else if (tk) {
    const named = tk.film ? 1 : sec == null ? 1 : zoom != null ? 0 : ph(sec, lotteryReveal(lv).b + 0.1, lotteryReveal(lv).b + 0.7);
    header(ctx, lv, ticket, tk.n, named);
  }
  frameBox(ctx, VID, GOLD, 6, 12, true);

  // The film window's card.
  if (tk && !tk.film) cardTicket(ctx, lv, ticket, tk, zoom != null ? -1 : sec, imgs);
  if (tk && tk.film && sec != null) cardTear(ctx, lv, ticket, tk, sec, imgs);
  if (view.seg === "closer") cardCloser(ctx, lv, sec);

  // The panel under the face cam.
  if (tk && !tk.film) panelPlug(ctx, lv, tk.n, zoom != null ? 0 : sec == null ? undefined : sec / 1.6, imgs);
  else if (tk && tk.film) {
    if (sec != null && sec < 1.1) {
      // The plug lifts away as his stub comes up.
      const k = ph(sec, 0.1, 0.7);
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.translate(0, -60 * k);
      panelPlug(ctx, lv, tk.n, undefined, imgs);
      ctx.restore();
    }
    panelStub(ctx, lv, ticket, tk.n, sec == null ? undefined : (sec - 0.35) / 0.9);
  } else if (view.seg === "closer") panelYourTurn(ctx, lv, sec == null ? undefined : (sec - 0.4) / 1.6);

  // The bottom: the progress bar (EDIT draws it live over a clear bottom — view.scrub).
  if (!view.scrub && lv.barOn !== false) {
    const bar = lotteryBar(lv);
    const start = bar.starts[view.seg] ?? 0;
    const at = start + (sec != null ? Math.max(0, sec) : Math.min((bar.times[view.seg] || 20) - 0.5, 1.2));
    drawProgressBar(ctx, { accent: GOLD, dark: NAVY, t: at, total: bar.total, chapters: bar.chapters, icons: bar.icons, featured: bar.featured, images: {} });
  } else if (!view.scrub) contain(ctx, imgs.wd, PANEL.x, 980, PANEL.w, 64);
  ctx.restore();
  // The face cam's frame (easing into its spot through the zoom).
  frameBox(ctx, zoom != null ? lerpBox(FACE_INTRO, FACE, zoom) : FACE, GOLD, zoom != null ? 4 + zoom : 5, 14, true);
}

// The ground: the breakdowns' blue, its stripes, and a few faint gold sparkles (the light lottery touch).
function backdrop(ctx) {
  const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
  g.addColorStop(0, BLUE);
  g.addColorStop(1, NAVY);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  stripes(ctx, 0, 0, W, H);
  const r = rng(77);
  ctx.save();
  for (let i = 0; i < 26; i += 1) {
    const x = r() * W;
    const y = r() * H;
    const s = 5 + r() * 9;
    ctx.globalAlpha = 0.1 + r() * 0.12;
    sparkle(ctx, x, y, s, GOLD_HI);
  }
  ctx.restore();
}

// A small lottery ticket mark (the header pill, the chip): notched both ends.
function ticketIcon(ctx, x, y, w, h, fill, notch = h * 0.22) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h / 2 - notch);
  ctx.arc(x + w, y + h / 2, notch, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h / 2 + notch);
  ctx.arc(x, y + h / 2, notch, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

const posLabel = (lv) => String(lv.posLabel || lv.pos || "").toUpperCase();
const badgeText = (lv) => `${lv.year ? `${lv.year} ` : ""}DRAFT LOTTERY`;
function headerBadge(ctx, lv) {
  ctx.font = disp(36);
  const text = badgeText(lv);
  const bw = ctx.measureText(text).width + 104;
  const bx = VID.x + VID.w - bw;
  rr(ctx, bx, 50, bw, 58, 29);
  ctx.fillStyle = GOLD;
  ctx.fill();
  ticketIcon(ctx, bx + 24, 64, 44, 30, NAVY, 6);
  ctx.fillStyle = GOLD;
  ctx.font = body(20, 800);
  ctx.textAlign = "center";
  ctx.fillText("★", bx + 46, 86);
  ctx.textAlign = "left";
  ctx.fillStyle = NAVY;
  fit(ctx, text, bx + 80, 92, bw - 100, 36, 18);
  return bx;
}
// named: 0 = TICKET #n (still covered), 1 = his name; between, the swap.
function header(ctx, lv, t, n, named) {
  const bx = headerBadge(ctx, lv);
  const logo = t?.img?.school || null;
  const x1 = logo ? 160 : VID.x;
  // TICKET #n going up and out.
  if (named < 1) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, bx - 20, 146);
    ctx.clip();
    ctx.globalAlpha = 1 - named;
    ctx.translate(0, -50 * named);
    ctx.fillStyle = "#ffffff";
    ctx.font = disp(96);
    ctx.fillText(`TICKET #${n}`, VID.x, 98);
    const tw = ctx.measureText(`TICKET #${n}`).width;
    ctx.fillStyle = GOLD;
    ctx.letterSpacing = "1px";
    fit(ctx, `SCRATCH TO REVEAL  ·  ${posLabel(lv)}`, VID.x + 2, 133, bx - VID.x - 30, 26, 14, "left", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
    // A couple of sparkles by the words.
    sparkle(ctx, VID.x + tw + 26, 52, 12, GOLD_HI);
    sparkle(ctx, VID.x + tw + 48, 80, 7, "#ffffff");
    ctx.restore();
  }
  if (named > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, bx - 20, 146);
    ctx.clip();
    ctx.globalAlpha = named;
    ctx.translate(0, 50 * (1 - named));
    if (logo) scaled(ctx, 0.6 + 0.4 * named, 88, 76, () => contain(ctx, logo, 36, 24, 104, 104));
    ctx.fillStyle = "#ffffff";
    fit(ctx, nameOf(t).toUpperCase() || `TICKET #${n}`, x1, 98, bx - x1 - 30, 96, 40);
    ctx.fillStyle = GOLD;
    ctx.letterSpacing = "1px";
    const sub = [t?.pos, t?.school, lv.year && `${lv.year} DRAFT CLASS`, `TICKET ${n} OF ${(lv.tickets || []).length}`];
    fit(ctx, sub.filter(Boolean).join("  ·  ").toUpperCase(), x1 + 2, 133, bx - x1 - 30, 26, 14, "left", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
    ctx.restore();
  }
}
function headerCloser(ctx, lv, sec) {
  const bx = headerBadge(ctx, lv);
  animIn(ctx, ph(sec, 0, 0.4), 0, -30, () => {
    ctx.fillStyle = "#ffffff";
    fit(ctx, "WHICH TICKET HITS?", VID.x, 98, bx - VID.x - 30, 96, 40);
    ctx.fillStyle = GOLD;
    ctx.letterSpacing = "1px";
    fit(ctx, `${posLabel(lv)}  ·  ${lv.year || ""} DRAFT LOTTERY`, VID.x + 2, 133, bx - VID.x - 30, 26, 14, "left", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
  });
}

// ══════════════════════════════════════════════════════════════════════
// The ticket (in film-window coordinates: 0…1440 × 0…810)
// ══════════════════════════════════════════════════════════════════════
const TR = { x: 18, y: 18, w: 1404, h: 774 }; // the ticket
const PX = 1086; // the perforation (the stub to its right)
const SA = { x: 50, y: 150, w: 1010, h: 540 }; // the scratch area
const TILE = { x: SA.x, y: SA.y, w: 430, h: SA.h }; // his photo tile, inside it
const PAY = { x: PX + 28, y: 520, w: TR.x + TR.w - PX - 56, h: 128 }; // the stub's "if he hits" box
const NOTCH = 26;
function ticketPath(ctx, b = TR, px = PX, notch = NOTCH, r = 22) {
  const { x, y, w, h } = b;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  if (px) { ctx.lineTo(px - notch, y); ctx.arc(px, y, notch, Math.PI, 0, true); }
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  if (px) { ctx.lineTo(px + notch, y + h); ctx.arc(px, y + h, notch, 0, Math.PI, true); }
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}
// Fine wavy security lines (a real ticket's guilloche), gold, faint.
function guilloche(ctx, b, a = 0.07, seed = 3) {
  const r = rng(seed);
  ctx.save();
  ctx.strokeStyle = alpha(GOLD, a);
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 16; i += 1) {
    const amp = 18 + r() * 26;
    const per = 160 + r() * 140;
    const off = r() * 1000;
    const y0 = b.y + (b.h * (i + 0.5)) / 16;
    ctx.beginPath();
    for (let x = b.x; x <= b.x + b.w; x += 8) {
      const y = y0 + Math.sin((x + off) / per * Math.PI * 2) * amp;
      if (x === b.x) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}
const serialOf = (lv, n) => `No. ${lv.year || "2027"}-${String(lv.pos || "XX").toUpperCase()}-${String(n).padStart(4, "0")}`;
const schoolColors = (t) => {
  const c1 = hex(t?.c1, BLUE);
  const c2 = hex(t?.c2, GOLD);
  const dark = [c1, c2].find((c) => lum(c) < 0.45) || BLUE;
  return { dark, deep: darken(dark, 0.55) };
};
// The stat lines on his card: his ranks only if top 50 (as Draft Breakdowns).
const rankText = (rank) => {
  const n = Number(String(rank || "").replace(/[^0-9]/g, ""));
  return n && n <= 50 ? `#${n} NATL` : "";
};
const oddsOf = (t) => {
  if (t?.odds) return { big: String(t.odds).toUpperCase(), small: "" };
  const big = t?.posRank ? `#${t.posRank} ${t.pos || ""}`.trim() : "LONG SHOT";
  const small = t?.boardRank ? `#${t.boardRank} OVERALL` : "ON THE WE-DRAFT BOARD";
  return { big, small };
};

// ── The ticket's faces (in film-window coordinates), cached ──
//   chrome   the ticket without its scratch area's insides: the game's sunburst,
//            DRAFT LOTTERY arched over the top, the badges, the fine print, the stub
//   prize    under the latex (the default): his action shot big, his name on a ribbon
//   card     what the prize morphs into (and the still behind the talk): his tile,
//            name, measurements, season, grade — on the game's light ground
const ODDS = { x: PAY.x, y: 330, w: PAY.w, h: 166 }; // the stub's odds box
const SA_R = 18;
const PRIZE_K = 1.16; // his shot on the prize, against the card's
const faceCache = new Map();
function cached(key, make) {
  const hit = faceCache.get(key);
  if (hit) return hit;
  const c = make();
  faceCache.set(key, c);
  if (faceCache.size > 40) faceCache.delete(faceCache.keys().next().value);
  return c;
}
const ticketKeyOf = (lv, t, n) => JSON.stringify([n, (lv.tickets || []).length, lv.year, lv.pos, lv.posLabel, t?.id, t?.first, t?.last, t?.pos, t?.school, t?.height, t?.weight, t?.cls, t?.stats, t?.statsTitle,
  t?.grade, t?.posRank, t?.boardRank, t?.odds, t?.comp, t?.shotX, t?.shotY, t?.shotScale, t?.flip, t?.c1, t?.c2, idOf(t?.img?.photo), idOf(t?.img?.head), idOf(t?.img?.school)]);
function barcode(ctx, x, y, w, h, seed, color = "#ffffff") {
  const r = rng(seed);
  let cx = x;
  ctx.fillStyle = color;
  while (cx < x + w) {
    const bw = 1 + Math.floor(r() * 4);
    if (r() > 0.42) ctx.fillRect(cx, y, Math.min(bw, x + w - cx), h);
    cx += bw + 1 + Math.floor(r() * 2);
  }
}

function ticketChrome(lv, t, n) {
  return cached(`chrome|${ticketKeyOf(lv, t, n)}`, () => {
    const G = gameOf(n);
    const c = offscreen(VID.w, VID.h);
    const ctx = c.getContext("2d");
    ctx.textBaseline = "alphabetic";
    const cx = SA.x + SA.w / 2;
    const cy = SA.y + SA.h / 2;
    ctx.save();
    ticketPath(ctx);
    ctx.clip();
    // The main part: the game's sunburst, hot in the middle, dots in the corners, confetti.
    sunburst(ctx, cx, cy, 1500, 30, G.a, G.b, 0.05 * n);
    const gl = ctx.createRadialGradient(cx, cy, 80, cx, cy, 760);
    gl.addColorStop(0, alpha(G.c, 0.8));
    gl.addColorStop(1, alpha(G.c, 0));
    ctx.fillStyle = gl;
    ctx.fillRect(TR.x, TR.y, PX - TR.x, TR.h);
    halftone(ctx, TR.x, TR.y, PX - TR.x, TR.h, TR.x, TR.y + TR.h, 560, "rgba(255,255,255,0.4)");
    halftone(ctx, TR.x, TR.y, PX - TR.x, TR.h, PX, TR.y, 460, "rgba(255,255,255,0.32)");
    confetti(ctx, { x: TR.x + 20, y: SA.y + SA.h + 14, w: PX - TR.x - 40, h: 80 }, 24, 300 + n, ["#ffffff", G.c, G.d]);
    // The stub: the game's yellow, its own dots.
    ctx.fillStyle = G.c;
    ctx.fillRect(PX, TR.y, TR.x + TR.w - PX, TR.h);
    halftone(ctx, PX, TR.y, TR.x + TR.w - PX, TR.h, TR.x + TR.w, TR.y + TR.h, 640, alpha(G.b, 0.38), 20, 6);
    ctx.restore();

    // DRAFT LOTTERY, arched over the top.
    const title = "DRAFT LOTTERY";
    const tsz = bubbleSize(ctx, title, SA.w - 270, 80, 40);
    bubbleGlyphs(ctx, archGlyphs(ctx, title, cx, 108, tsz, 2400), tsz, { ink: G.ink, fill: CANDY, align: "center", depth: 7 });
    // The class (a white seal, left) and the position (a starburst, right).
    const lx = SA.x + 50;
    ctx.beginPath();
    ctx.arc(lx, 80, 52, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = G.ink;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(lx, 80, 42, 0, Math.PI * 2);
    ctx.setLineDash([4, 5]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = G.a;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = G.a;
    ctx.letterSpacing = "2px";
    fit(ctx, "CLASS", lx, 70, 70, 16, 10, "center", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
    ctx.fillStyle = G.ink;
    fit(ctx, String(lv.year || "2027"), lx, 104, 78, 34, 16, "center", (s) => heavy(s));
    const bxp = SA.x + SA.w - 46;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5;
    burstPath(ctx, bxp, 80, 66, 50, 16, 0.1);
    ctx.fillStyle = G.d;
    ctx.fill();
    ctx.restore();
    burstPath(ctx, bxp, 80, 66, 50, 16, 0.1);
    ctx.lineWidth = 5;
    ctx.strokeStyle = G.ink;
    ctx.stroke();
    const pos = String(t?.pos || lv.pos || "").toUpperCase();
    ctx.save();
    ctx.translate(bxp, 80);
    ctx.rotate(0.14);
    bubble(ctx, pos, 0, 16, bubbleSize(ctx, pos, 92, 44, 18), { align: "center", fill: "#ffffff", ink: G.ink, rim: null, depth: 3 });
    ctx.restore();

    // The scratch area's well (a drop shadow under it).
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;
    rr(ctx, SA.x - 7, SA.y - 7, SA.w + 14, SA.h + 14, SA_R + 7);
    ctx.fillStyle = G.ink;
    ctx.fill();
    ctx.restore();

    // The fine print.
    ctx.letterSpacing = "1px";
    outlined(ctx, "ODDS OF HITTING VARY BY PLAYER. NOT A GUARANTEE OF NFL SUCCESS. GRADE THEM YOURSELF AT WE-DRAFT.COM.", SA.x, SA.y + SA.h + 42, SA.w, 17, 10, "left", (s) => body(s, 700), "#ffffff", G.ink, 4);
    outlined(ctx, serialOf(lv, n), SA.x, SA.y + SA.h + 72, 400, 19, 10, "left", (s) => body(s, 800), G.c, G.ink, 4);
    ctx.letterSpacing = "0px";

    // The stub: TICKET n OF N, the odds, if he hits, a barcode.
    ctx.save();
    ctx.strokeStyle = G.ink;
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(PX, TR.y + NOTCH + 8);
    ctx.lineTo(PX, TR.y + TR.h - NOTCH - 8);
    ctx.stroke();
    ctx.restore();
    const sx = (PX + TR.x + TR.w) / 2;
    const sw = TR.x + TR.w - PX - 56;
    ctx.fillStyle = G.ink;
    ctx.letterSpacing = "6px";
    fit(ctx, "TICKET", sx + 3, 86, sw, 30, 14, "center", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
    bubble(ctx, String(n), sx, 238, 160, { align: "center", ink: G.ink, fill: ["#ffffff", G.a, darken(G.a, 0.25)], depth: 12 });
    ctx.fillStyle = G.ink;
    ctx.letterSpacing = "3px";
    fit(ctx, `OF ${(lv.tickets || []).length || 3}`, sx, 310, sw, 30, 14, "center", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
    const odds = oddsOf(t);
    rr(ctx, ODDS.x, ODDS.y, ODDS.w, ODDS.h, 16);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = G.ink;
    ctx.stroke();
    ctx.fillStyle = G.a;
    ctx.letterSpacing = "3px";
    fit(ctx, "THE ODDS", sx, ODDS.y + 38, ODDS.w - 30, 24, 12, "center", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
    ctx.fillStyle = G.ink;
    fit(ctx, odds.big, sx, ODDS.y + 108, ODDS.w - 30, 70, 26, "center");
    if (odds.small) { ctx.fillStyle = alpha(G.ink, 0.7); fit(ctx, odds.small, sx, ODDS.y + 144, ODDS.w - 30, 22, 12, "center", (s) => body(s, 800)); }
    rr(ctx, PAY.x, PAY.y, PAY.w, PAY.h, 16);
    ctx.fillStyle = G.a;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = G.ink;
    ctx.stroke();
    ctx.letterSpacing = "3px";
    outlined(ctx, t?.comp ? "IF HE HITS" : "THE PRIZE", sx, PAY.y + 34, PAY.w - 30, 22, 12, "center", (s) => body(s, 800), G.c, G.ink, 4);
    ctx.letterSpacing = "0px";
    const text = String(t?.comp || "A STARTER ON DAY 3 VALUE").toUpperCase();
    const { size, lines } = wrapFit(ctx, text, PAY.w - 34, 50, 22, 2);
    const lh = size * 0.92;
    const top = PAY.y + 44 + (PAY.h - 52 - lines.length * lh) / 2;
    lines.forEach((l, i) => outlined(ctx, l, sx, top + size * 0.82 + i * lh, PAY.w - 30, size, size, "center", disp, "#ffffff", G.ink, 6));
    barcode(ctx, PAY.x + 6, 680, PAY.w - 12, 56, 1000 + n * 17 + String(lv.pos || "").length, G.ink);
    ctx.fillStyle = G.ink;
    ctx.letterSpacing = "2px";
    fit(ctx, serialOf(lv, n).replace("No. ", ""), sx, 762, PAY.w, 18, 10, "center", (s) => body(s, 800));
    ctx.letterSpacing = "0px";

    // The edge: ink, and a white rim inside it.
    ticketPath(ctx);
    ctx.strokeStyle = G.ink;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.save();
    ctx.translate(TR.x + TR.w / 2, TR.y + TR.h / 2);
    ctx.scale((TR.w - 26) / TR.w, (TR.h - 26) / TR.h);
    ctx.translate(-(TR.x + TR.w / 2), -(TR.y + TR.h / 2));
    ticketPath(ctx);
    ctx.restore();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.stroke();
    return c;
  });
}
// The scratch area's frame (over its insides): white, ink outside it.
function saFrame(ctx, n) {
  const G = gameOf(n);
  rr(ctx, SA.x - 5, SA.y - 5, SA.w + 10, SA.h + 10, SA_R + 5);
  ctx.strokeStyle = G.ink;
  ctx.lineWidth = 5;
  ctx.stroke();
  rr(ctx, SA.x - 1, SA.y - 1, SA.w + 2, SA.h + 2, SA_R + 1);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 6;
  ctx.stroke();
}
// His shot: centered on ox, standing on `floor` (k: its size against the card's).
function placeShot(ctx, t, ox, floor, k = 1) {
  const photo = t?.img?.photo || t?.img?.head || null;
  if (!photo) return false;
  const action = photo === t?.img?.photo;
  const hgt = (action ? 600 : 420) * (t.shotScale || 1) * k;
  const wid = (photo.width / photo.height) * hgt;
  const cx = ox + (t.shotX || 0) * k;
  const bottom = floor + (action ? 40 : 0) * k + (t.shotY || 0) * k;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 24;
  if (t.flip) { ctx.translate(cx, 0); ctx.scale(-1, 1); ctx.translate(-cx, 0); }
  ctx.drawImage(photo, cx - wid / 2, bottom - hgt, wid, hgt);
  ctx.restore();
  return true;
}

// The prize (under the latex): a hot burst, his shot big, his name on a ribbon.
function prizeGround(ctx, t, n) {
  const G = gameOf(n);
  ctx.save();
  rr(ctx, SA.x, SA.y, SA.w, SA.h, SA_R);
  ctx.clip();
  const cx = SA.x + SA.w / 2;
  const cy = SA.y + SA.h * 0.45;
  sunburst(ctx, cx, cy, 1100, 26, G.c, "#fff6a8", 0.02 * n);
  const v = ctx.createRadialGradient(cx, cy, 160, cx, cy, 720);
  v.addColorStop(0, "rgba(255,255,255,0)");
  v.addColorStop(1, alpha(G.b, 0.55));
  ctx.fillStyle = v;
  ctx.fillRect(SA.x, SA.y, SA.w, SA.h);
  halftone(ctx, SA.x, SA.y, SA.w, SA.h, SA.x, SA.y, 420, alpha(G.a, 0.35), 20, 6);
  halftone(ctx, SA.x, SA.y, SA.w, SA.h, SA.x + SA.w, SA.y + SA.h, 420, alpha(G.a, 0.35), 20, 6);
  // His school's logo, big and faint behind him.
  if (t?.img?.school) contain(ctx, t.img.school, cx - 230, cy - 230, 460, 460, 0.22);
  if (!(t?.img?.photo || t?.img?.head)) {
    ctx.fillStyle = alpha(G.ink, 0.45);
    fit(ctx, t?.id ? "NO PHOTO" : "PICK A PLAYER", cx, cy + 20, SA.w - 200, 60, 24, "center");
  }
  ctx.restore();
}
function prizeName(ctx, t, n, a = 1, dy = 0) {
  if (a <= 0) return;
  const G = gameOf(n);
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(0, dy);
  const rx = SA.x + 34;
  const rw = SA.w - 68;
  const ry = SA.y + SA.h - 124;
  const rh = 100;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ticketIcon(ctx, rx, ry, rw, rh, G.ink, 22);
  ctx.restore();
  ticketIcon(ctx, rx, ry, rw, rh, G.ink, 22);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5;
  ctx.stroke();
  const name = (nameOf(t) || `TICKET ${n}`).toUpperCase();
  const size = bubbleSize(ctx, name, rw - 120, 86, 36);
  bubble(ctx, name, SA.x + SA.w / 2, ry + rh / 2 + size * 0.36, size, { align: "center", ink: G.ink, fill: CANDY, depth: 0, shadow: false });
  // His position + school on a tab over the ribbon.
  const tag = [t?.pos, t?.school].filter(Boolean).join("  ·  ").toUpperCase();
  if (tag) {
    ctx.font = body(26, 800);
    ctx.letterSpacing = "2px";
    const tw = Math.min(rw - 200, ctx.measureText(tag).width + 50);
    rr(ctx, SA.x + SA.w / 2 - tw / 2, ry - 30, tw, 40, 20);
    ctx.fillStyle = G.a;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = G.ink;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    fit(ctx, tag, SA.x + SA.w / 2, ry - 1, tw - 30, 26, 12, "center", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
  }
  ctx.restore();
}
function prizeShot(ctx, t, k = PRIZE_K) {
  ctx.save();
  rr(ctx, SA.x, SA.y, SA.w, SA.h, SA_R);
  ctx.clip();
  placeShot(ctx, t, SA.x + SA.w / 2, SA.y + SA.h, k);
  ctx.restore();
}

// The card: his tile on the left, his facts on the game's light ground.
function cardGround(ctx, lv, t, n) {
  const G = gameOf(n);
  ctx.save();
  rr(ctx, SA.x, SA.y, SA.w, SA.h, SA_R);
  ctx.clip();
  ctx.fillStyle = G.lite;
  ctx.fillRect(SA.x, SA.y, SA.w, SA.h);
  halftone(ctx, SA.x, SA.y, SA.w, SA.h, SA.x + SA.w, SA.y, 640, alpha(G.a, 0.13), 20, 6);
  // His tile: school color, rays from behind him, the logo faint.
  const sc = schoolColors(t);
  const tg = ctx.createLinearGradient(TILE.x, TILE.y, TILE.x, TILE.y + TILE.h);
  tg.addColorStop(0, sc.dark);
  tg.addColorStop(1, sc.deep);
  ctx.fillStyle = tg;
  ctx.fillRect(TILE.x, TILE.y, TILE.w, TILE.h);
  const ox = TILE.x + TILE.w / 2;
  const oy = TILE.y + TILE.h * 0.42;
  ctx.save();
  ctx.beginPath();
  ctx.rect(TILE.x, TILE.y, TILE.w, TILE.h);
  ctx.clip();
  for (let i = 0; i < 18; i += 1) {
    const a0 = (i / 18) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, 900, a0, a0 + Math.PI / 36);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fill();
  }
  if (t?.img?.school) contain(ctx, t.img.school, TILE.x + 40, TILE.y + 60, TILE.w - 80, TILE.w - 80, 0.18);
  if (!(t?.img?.photo || t?.img?.head)) {
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    fit(ctx, t?.id ? "NO PHOTO" : "PICK A PLAYER", ox, oy + 20, TILE.w - 60, 48, 20, "center");
  }
  ctx.restore();
  ctx.restore();
  cardInfo(ctx, lv, t, n);
}
function tileEdge(ctx, n) {
  const G = gameOf(n);
  ctx.fillStyle = G.ink;
  ctx.fillRect(TILE.x + TILE.w - 6, TILE.y, 6, TILE.h);
}
function cardShot(ctx, t, n) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(TILE.x, TILE.y, TILE.w, TILE.h);
  ctx.clip();
  placeShot(ctx, t, TILE.x + TILE.w / 2, TILE.y + TILE.h, 1);
  ctx.restore();
  tileEdge(ctx, n);
}
const INFO_X = TILE.x + TILE.w + 36;
const INFO_W = SA.x + SA.w - 30 - INFO_X;
function cardName(ctx, t, n) {
  const G = gameOf(n);
  const ix = INFO_X;
  const iw = INFO_W;
  let y = SA.y + 74;
  ctx.fillStyle = G.ink;
  fit(ctx, String(t?.first || "").toUpperCase() || "TICKET", ix, y, iw, 64, 30);
  y += 104;
  const last = String(t?.last || "").toUpperCase() || `#${n}`;
  bubble(ctx, last, ix + 6, y, fitSize(ctx, last, iw - 30, 118, 46), { font: disp, fill: [G.a, G.a, darken(G.a, 0.2)], ink: G.ink, depth: 6, inkW: 12, rimW: 5 });
  y += 50;
  if (t?.img?.school) contain(ctx, t.img.school, ix, y - 36, 50, 50);
  ctx.fillStyle = G.ink;
  ctx.letterSpacing = "1px";
  fit(ctx, [t?.pos, t?.school].filter(Boolean).join("  ·  ").toUpperCase(), ix + (t?.img?.school ? 62 : 0), y, iw - 62, 32, 16, "left", (s) => body(s, 800));
  ctx.letterSpacing = "0px";
}
function cardInfo(ctx, lv, t, n) {
  const G = gameOf(n);
  const ix = INFO_X;
  const iw = INFO_W;
  ctx.save();
  rr(ctx, SA.x, SA.y, SA.w, SA.h, SA_R);
  ctx.clip();
  // Measurements as chips.
  let y = SA.y + 250;
  const chips = [["HT", t?.height], ["WT", t?.weight ? `${String(t.weight).replace(/\s*lbs?\.?$/i, "")}` : ""], ["CLASS", t?.cls || lv.year]].filter(([, v]) => v);
  let cx0 = ix;
  chips.forEach(([k, v]) => {
    ctx.font = body(18, 800);
    const kw = ctx.measureText(k).width;
    ctx.font = disp(36);
    const vw = ctx.measureText(String(v)).width;
    const w = kw + vw + 40;
    rr(ctx, cx0, y, w, 50, 25);
    ctx.fillStyle = G.d;
    ctx.fill();
    ctx.strokeStyle = G.ink;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = G.c;
    ctx.font = body(18, 800);
    ctx.fillText(k, cx0 + 16, y + 32);
    ctx.fillStyle = "#ffffff";
    ctx.font = disp(36);
    ctx.fillText(String(v), cx0 + 24 + kw, y + 38);
    cx0 += w + 10;
  });
  y += 84;
  // The season's four stats.
  const stats = (t?.stats || []).filter((s) => s && s.label).slice(0, 4);
  ctx.fillStyle = G.ink;
  ctx.font = disp(30);
  const head = String(t?.statsTitle || "THE SEASON").toUpperCase();
  ctx.fillText(head, ix, y);
  const hw = ctx.measureText(head).width;
  ctx.fillStyle = alpha(G.ink, 0.25);
  ctx.fillRect(ix + hw + 14, y - 10, Math.max(0, iw - hw - 14), 3);
  y += 14;
  const th = 112;
  if (stats.length) {
    const gap = 10;
    const tw = (iw - gap * (stats.length - 1)) / stats.length;
    stats.forEach((s, i) => {
      const x = ix + i * (tw + gap);
      rr(ctx, x, y, tw, th, 12);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = G.ink;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = G.a;
      ctx.fillRect(x + 12, y + th - 9, tw - 24, 5);
      ctx.fillStyle = G.ink;
      fit(ctx, String(s.value), x + tw / 2, y + 58, tw - 16, 58, 26, "center");
      ctx.fillStyle = G.a;
      fit(ctx, String(s.label).toUpperCase(), x + tw / 2, y + 82, tw - 14, 20, 11, "center", (z) => body(z, 800));
      const rk = rankText(s.rank);
      if (rk) { ctx.fillStyle = alpha(G.ink, 0.7); fit(ctx, rk, x + tw / 2, y + 99, tw - 14, 16, 10, "center", (z) => body(z, 800)); }
    });
  } else {
    ctx.fillStyle = alpha(G.ink, 0.5);
    fit(ctx, "NO SEASON STATS PICKED", ix + iw / 2, y + 66, iw - 40, 34, 16, "center");
  }
  y += th + 18;
  // His We-Draft.com grade.
  const label = gradeLabel(t?.grade);
  const gh = SA.y + SA.h - 20 - y;
  if (gh > 40) {
    rr(ctx, ix, y, iw, gh, 14);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = G.ink;
    ctx.lineWidth = 3;
    ctx.stroke();
    if (label) {
      const gl2 = gradeLook(label);
      const bs = gh - 16;
      rr(ctx, ix + 8, y + 8, bs * 1.25, bs, 10);
      ctx.fillStyle = gl2.bg;
      ctx.fill();
      ctx.strokeStyle = gl2.border;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      fit(ctx, gl2.short, ix + 8 + (bs * 1.25) / 2, y + 8 + bs * 0.72, bs * 1.1, bs * 0.7, 14, "center");
      const lx = ix + 8 + bs * 1.25 + 16;
      if (gh >= 76) {
        ctx.fillStyle = G.a;
        ctx.font = body(18, 800);
        ctx.fillText("WE-DRAFT.COM GRADE", lx, y + 26);
        ctx.fillStyle = G.ink;
        fit(ctx, label.toUpperCase(), lx, y + gh - 12, ix + iw - lx - 14, 40, 18);
      } else {
        ctx.fillStyle = G.a;
        ctx.font = body(15, 800);
        ctx.textAlign = "right";
        ctx.fillText("WE-DRAFT.COM GRADE", ix + iw - 14, y + gh / 2 + 6);
        const tagW = ctx.measureText("WE-DRAFT.COM GRADE").width;
        ctx.textAlign = "left";
        ctx.fillStyle = G.ink;
        fit(ctx, label.toUpperCase(), lx, y + gh / 2 + Math.min(32, gh - 14) * 0.36, ix + iw - lx - tagW - 34, Math.min(32, gh - 14), 16);
      }
    } else {
      ctx.fillStyle = G.a;
      fit(ctx, "GRADE HIM YOURSELF ON WE-DRAFT.COM", ix + iw / 2, y + gh / 2 + 12, iw - 30, 34, 16, "center");
    }
  }
  ctx.restore();
}

// The faces, whole (cached).
function revealedTicket(lv, t, n) {
  return cached(`card|${ticketKeyOf(lv, t, n)}`, () => {
    const c = offscreen(VID.w, VID.h);
    const ctx = c.getContext("2d");
    ctx.textBaseline = "alphabetic";
    ctx.drawImage(ticketChrome(lv, t, n), 0, 0);
    cardGround(ctx, lv, t, n);
    ctx.save();
    rr(ctx, SA.x, SA.y, SA.w, SA.h, SA_R);
    ctx.clip();
    cardShot(ctx, t, n);
    cardName(ctx, t, n);
    ctx.restore();
    saFrame(ctx, n);
    return c;
  });
}
function prizeTicket(lv, t, n) {
  return cached(`prize|${ticketKeyOf(lv, t, n)}`, () => {
    const c = offscreen(VID.w, VID.h);
    const ctx = c.getContext("2d");
    ctx.textBaseline = "alphabetic";
    ctx.drawImage(ticketChrome(lv, t, n), 0, 0);
    prizeGround(ctx, t, n);
    prizeShot(ctx, t);
    prizeName(ctx, t, n);
    saFrame(ctx, n);
    return c;
  });
}
// The grounds alone (for the morph), cached.
const layerOf = (kind, lv, t, n, draw) => cached(`${kind}|${ticketKeyOf(lv, t, n)}`, () => {
  const c = offscreen(VID.w, VID.h);
  const ctx = c.getContext("2d");
  ctx.textBaseline = "alphabetic";
  draw(ctx);
  return c;
});
// The prize becoming the card (k 0…1): the card's ground wipes in from the
// right behind a bright edge, he slides from the middle into his tile, the
// ribbon drops away and his name lands beside him.
function morphTicket(ctx, lv, t, n, k) {
  const G = gameOf(n);
  ctx.drawImage(ticketChrome(lv, t, n), 0, 0);
  ctx.save();
  rr(ctx, SA.x, SA.y, SA.w, SA.h, SA_R);
  ctx.clip();
  ctx.drawImage(layerOf("pground", lv, t, n, (c) => prizeGround(c, t, n)), 0, 0);
  const wx = SA.x + SA.w * (1 - k);
  ctx.save();
  ctx.beginPath();
  ctx.rect(wx, SA.y, SA.x + SA.w - wx + 2, SA.h);
  ctx.clip();
  ctx.drawImage(layerOf("cground", lv, t, n, (c) => cardGround(c, lv, t, n)), 0, 0);
  ctx.restore();
  if (k > 0 && k < 1) {
    ctx.fillStyle = G.ink;
    ctx.fillRect(wx - 13, SA.y, 26, SA.h);
    ctx.fillStyle = G.c;
    ctx.fillRect(wx - 8, SA.y, 16, SA.h);
    for (let i = 0; i < 4; i += 1) sparkle(ctx, wx, SA.y + 70 + i * 135 + Math.sin(k * 9 + i) * 20, 16 + 8 * Math.sin(k * 12 + i * 2), "#ffffff");
  }
  // Him.
  const box = lerpBox(SA, TILE, k);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  placeShot(ctx, t, lerp(SA.x + SA.w / 2, TILE.x + TILE.w / 2, k), SA.y + SA.h, lerp(PRIZE_K, 1, k));
  ctx.restore();
  if (k > 0.6) { ctx.save(); ctx.globalAlpha = clamp01((k - 0.6) / 0.4); tileEdge(ctx, n); ctx.restore(); }
  // His name.
  if (k < 0.5) prizeName(ctx, t, n, 1 - k / 0.5, 90 * ease(k / 0.5));
  const nk = ease(clamp01((k - 0.45) / 0.55));
  if (nk > 0) {
    ctx.save();
    ctx.globalAlpha *= nk;
    ctx.translate(80 * (1 - nk), 0);
    cardName(ctx, t, n);
    ctx.restore();
  }
  ctx.restore();
  saFrame(ctx, n);
}

// The latex over the scratch area (cached): printed art, the logo, SCRATCH HERE!
const coatCache = new Map();
function coating(lv, n, wd) {
  const k = `${n}|${posLabel(lv)}|${idOf(wd)}`;
  if (coatCache.has(k)) return coatCache.get(k);
  const G = gameOf(n);
  const c = offscreen(SA.w, SA.h);
  const ctx = c.getContext("2d");
  ctx.textBaseline = "alphabetic";
  rr(ctx, 0, 0, SA.w, SA.h, SA_R);
  ctx.clip();
  latex(ctx, SA.w, SA.h, 40 + n, G);
  // A silver band behind the words, so they read over the print.
  const band = ctx.createLinearGradient(0, 170, 0, 430);
  band.addColorStop(0, "rgba(226,229,234,0)");
  band.addColorStop(0.2, "rgba(226,229,234,0.88)");
  band.addColorStop(0.8, "rgba(226,229,234,0.88)");
  band.addColorStop(1, "rgba(226,229,234,0)");
  ctx.fillStyle = band;
  ctx.fillRect(0, 170, SA.w, 260);
  if (wd) {
    const lw = 300;
    const lh = (wd.height / wd.width) * lw;
    ctx.save();
    ctx.shadowColor = "rgba(30,36,48,0.55)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 3;
    ctx.drawImage(wd, SA.w / 2 - lw / 2, 110 - lh / 2, lw, lh);
    ctx.restore();
  }
  const words = "SCRATCH HERE!";
  bubble(ctx, words, SA.w / 2, 318, bubbleSize(ctx, words, SA.w - 120, 104, 48), { align: "center", ink: G.ink, fill: CANDY, depth: 9 });
  ctx.letterSpacing = "4px";
  bubble(ctx, `TICKET #${n}  ·  ${posLabel(lv)}`, SA.w / 2, 392, 32, { align: "center", ink: G.ink, fill: "#ffffff", rim: null, depth: 3, inkW: 8, font: (s) => body(s, 800) });
  ctx.letterSpacing = "0px";
  [G.a, G.c, G.d].forEach((col, i) => {
    starPath(ctx, SA.w / 2 + (i - 1) * 70, 458, 26, 11);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = G.ink;
    ctx.stroke();
  });
  bevel(ctx, SA.w, SA.h);
  coatCache.set(k, c);
  return c;
}
// The stub's small latex boxes (the odds, the prize).
function boxCoat(b, n, label) {
  const k = `box|${b.w}|${b.h}|${n}|${label}`;
  if (coatCache.has(k)) return coatCache.get(k);
  const G = gameOf(n);
  const c = offscreen(b.w, b.h);
  const ctx = c.getContext("2d");
  ctx.textBaseline = "alphabetic";
  rr(ctx, 0, 0, b.w, b.h, 16);
  ctx.clip();
  latex(ctx, b.w, b.h, 7 + b.h + n, G, 22);
  bubble(ctx, label, b.w / 2, b.h / 2 + 4, bubbleSize(ctx, label, b.w - 40, 38, 18), { align: "center", ink: G.ink, fill: CANDY, depth: 4 });
  ctx.letterSpacing = "4px";
  outlined(ctx, "SCRATCH", b.w / 2, b.h / 2 + 40, b.w - 40, 22, 12, "center", (s) => body(s, 800), "#ffffff", G.ink, 5);
  ctx.letterSpacing = "0px";
  bevel(ctx, b.w, b.h, 5);
  coatCache.set(k, c);
  return c;
}

// ── The scratch: strokes back and forth across an area (w × h), seconds a…b ──
// → { samples [{x, y, t, r, sat}], pos(t), flakes [...], specks [...] } (cached).
const pathCache = new Map();
export function scratchPlan(w, h, a, b, { rows = 6, seed = 5, over = 70 } = {}) {
  const k = [w, h, a, b, rows, seed, over].join("|");
  if (pathCache.has(k)) return pathCache.get(k);
  const r = rng(seed);
  const gap = h / rows;
  const rad = gap * 0.69;
  // Stroke lengths: the first slower, then quicker (a real scratch speeds up).
  const weights = Array.from({ length: rows }, (_, i) => (i === 0 ? 1.35 : i === 1 ? 1.1 : 1 - Math.min(0.2, i * 0.035)));
  const turn = 0.05;
  const span = b - a - turn * (rows - 1);
  const sumW = weights.reduce((s, x) => s + x, 0);
  const legs = [];
  let t = a;
  for (let i = 0; i < rows; i += 1) {
    const y = gap * (i + 0.5);
    const right = i % 2 === 0; // the first stroke runs right → left
    const x0 = right ? w + over : -over;
    const x1 = right ? -over : w + over;
    const dur = (span * weights[i]) / sumW;
    legs.push({ x0, y0: y - 6, x1, y1: y + 6, t0: t, t1: t + dur, stroke: true });
    t += dur;
    if (i < rows - 1) { legs.push({ x0: x1, y0: y + 6, x1, y1: gap * (i + 1.5) - 6, t0: t, t1: t + turn, stroke: false }); t += turn; }
  }
  const samples = [];
  const flakes = [];
  const specks = [];
  legs.forEach((L) => {
    const n = L.stroke ? 170 : 6;
    for (let j = 0; j <= n; j += 1) {
      const u = j / n;
      const e = L.stroke ? easeIO(u) : u;
      const x = lerp(L.x0, L.x1, e) + (L.stroke ? Math.sin(u * Math.PI * 3 + L.t0 * 7) * 8 : 0);
      const y = lerp(L.y0, L.y1, e) + (L.stroke ? Math.sin(u * Math.PI * 2.2 + L.t0 * 5) * 7 : 0);
      const st = lerp(L.t0, L.t1, u);
      const sat = [0, 1].map(() => ({ a: r() * Math.PI * 2, d: rad * (0.78 + r() * 0.2), r: rad * (0.12 + r() * 0.16) }));
      samples.push({ x, y, t: st, r: rad * (0.9 + r() * 0.14), sat, stroke: L.stroke });
      // Flakes kicked up where the scratch is on the coating.
      if (L.stroke && j % 3 === 0 && x > 0 && x < w) {
        const dir = L.x1 > L.x0 ? 1 : -1;
        const m = 1 + Math.floor(r() * 2);
        for (let q = 0; q < m; q += 1) {
          flakes.push({
            t: st, x: x + (r() - 0.5) * rad, y: y + (r() - 0.5) * rad * 1.2,
            vx: dir * (120 + r() * 380) * (r() > 0.25 ? 1 : -0.6), vy: -(140 + r() * 420), life: 0.55 + r() * 0.6,
            s: 3 + r() * 7, rot: r() * Math.PI, vr: (r() - 0.5) * 18, shade: r(),
          });
        }
      }
      // A crumb left behind at a stroke's edge now and then.
      if (L.stroke && j % 11 === 0 && x > 10 && x < w - 10) {
        const side = r() > 0.5 ? 1 : -1;
        specks.push({ t: st, x: x + (r() - 0.5) * 30, y: y + side * rad * (0.86 + r() * 0.18), s: 2 + r() * 5 });
      }
    }
  });
  const pos = (tt) => {
    const L = legs.find((x) => tt <= x.t1) || legs[legs.length - 1];
    const u = clamp01((tt - L.t0) / (L.t1 - L.t0));
    const e = L.stroke ? easeIO(u) : u;
    return {
      x: lerp(L.x0, L.x1, e) + (L.stroke ? Math.sin(u * Math.PI * 3 + L.t0 * 7) * 8 : 0),
      y: lerp(L.y0, L.y1, e) + (L.stroke ? Math.sin(u * Math.PI * 2.2 + L.t0 * 5) * 7 : 0),
      dir: L.x1 >= L.x0 ? 1 : -1,
    };
  };
  const plan = { samples, flakes, specks, pos, rad, a, b };
  pathCache.set(k, plan);
  return plan;
}
// The coating with the scratch taken out of it by `sec` (into a scratch canvas).
const work = {};
function scratched(coat, plan, sec, key = "main", clean = 1) {
  const c = work[key] && work[key].width === coat.width && work[key].height === coat.height ? work[key] : (work[key] = offscreen(coat.width, coat.height));
  const ctx = c.getContext("2d");
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.globalAlpha = clean;
  ctx.drawImage(coat, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000";
  for (const s of plan.samples) {
    if (s.t > sec) break;
    if (!s.stroke) continue;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    for (const q of s.sat) {
      ctx.beginPath();
      ctx.arc(s.x + Math.cos(q.a) * q.d, s.y + Math.sin(q.a) * q.d, q.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = "source-over";
  // Crumbs at the stroke edges (they go with the last of the coating).
  ctx.globalAlpha = clean;
  for (const p of plan.specks) {
    if (p.t > sec) break;
    ctx.fillStyle = "#c2c7ce";
    ctx.fillRect(p.x, p.y, p.s, p.s * 0.7);
  }
  ctx.globalAlpha = 1;
  return c;
}
function drawFlakes(ctx, plan, sec, ox, oy) {
  const G = 1500;
  for (const f of plan.flakes) {
    if (f.t > sec) break;
    const age = sec - f.t;
    if (age > f.life) continue;
    const x = ox + f.x + f.vx * age;
    const y = oy + f.y + f.vy * age + 0.5 * G * age * age;
    const a = 1 - age / f.life;
    ctx.save();
    ctx.globalAlpha = Math.max(0, a);
    ctx.translate(x, y);
    ctx.rotate(f.rot + f.vr * age);
    const c = Math.round(150 + f.shade * 90);
    ctx.fillStyle = `rgb(${c},${c + 4},${c + 10})`;
    ctx.fillRect(-f.s / 2, -f.s * 0.35, f.s, f.s * 0.7);
    ctx.restore();
  }
}
// The scratch's timing: { a, b } the latex, morph [m0, m1] (prize only), the
// stub's two boxes, the shine. "card" (an option): the latex comes off the card itself.
export const lotteryReveal = (lv) => (lv?.revealStyle === "card"
  ? { prize: false, a: 0.62, b: 3.3, m0: null, m1: null, odds: 3.7, shine: 4.5 }
  : { prize: true, a: 0.62, b: 2.7, m0: 4.0, m1: 5.0, odds: 5.05, shine: 5.75 });

// The ticket in the film window. sec: the reveal's seconds (undefined = the
// finished ticket — the card; -1 = the zoom out of the intro, before it lands).
function cardTicket(ctx, lv, t, tk, sec, imgs) {
  if (sec === -1) return;
  const S = sec == null ? Infinity : sec;
  const R = lotteryReveal(lv);
  const G = gameOf(tk.n);
  const { x, y, w, h } = VID;
  ctx.save();
  rr(ctx, x, y, w, h, 12);
  ctx.clip();
  // The card's ground comes up over the last film frame.
  ctx.save();
  ctx.globalAlpha = ph(sec, 0, 0.3);
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, DEEP);
  g.addColorStop(1, NAVY);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  stripes(ctx, x, y, w, h, 0.035);
  ctx.restore();
  // The ticket drops in, a little bounce and a shake as it lands.
  const land = pop(sec, 0.08, 0.55);
  const shake = sec != null && S > 0.5 && S < 0.72 ? Math.sin((S - 0.5) * 70) * 5 * (1 - (S - 0.5) / 0.22) : 0;
  const fade = ph(sec, 0.06, 0.3);
  if (fade > 0) {
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(x + w / 2 + shake, y + h / 2);
    ctx.scale(1.14 - 0.14 * land, 1.14 - 0.14 * land);
    ctx.rotate(-0.03 * (1 - land));
    ctx.translate(-w / 2, -h / 2);
    // Its shadow.
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 18;
    ticketPath(ctx);
    ctx.fillStyle = G.ink;
    ctx.fill();
    ctx.restore();
    // Its face: the prize, the morph, the card.
    const morph = !R.prize || sec == null ? 1 : ease(clamp01((S - R.m0) / (R.m1 - R.m0)));
    if (morph >= 1) ctx.drawImage(revealedTicket(lv, t, tk.n), 0, 0);
    else if (morph <= 0) ctx.drawImage(prizeTicket(lv, t, tk.n), 0, 0);
    else morphTicket(ctx, lv, t, tk.n, morph);
    // The latex, scratched as far as it's gone (no coin — it just comes off).
    const plan = scratchPlan(SA.w, SA.h, R.a, R.b, { seed: 5 + tk.n * 13 });
    const clean = sec == null ? 0 : 1 - ph(sec, R.b - 0.05, R.b + 0.35);
    if (clean > 0) ctx.drawImage(scratched(coating(lv, tk.n, imgs.wd), plan, S, "main", clean), SA.x, SA.y);
    if (sec != null) drawFlakes(ctx, plan, S, SA.x, SA.y);
    // The stub's boxes: the odds, then the prize — each its own quick scratch.
    [{ b: ODDS, at: R.odds, key: "odds", label: "THE ODDS", seed: 61 }, { b: PAY, at: R.odds + 0.4, key: "pay", label: t?.comp ? "IF HE HITS" : "THE PRIZE", seed: 91 }].forEach((bx) => {
      const pp = scratchPlan(bx.b.w, bx.b.h, bx.at, bx.at + 0.42, { rows: 3, seed: bx.seed + tk.n, over: 30 });
      if (sec != null && S < bx.at + 0.75) {
        const pc = 1 - clamp01((S - bx.at - 0.4) / 0.3);
        ctx.drawImage(scratched(boxCoat(bx.b, tk.n, bx.label), pp, S, bx.key, pc), bx.b.x, bx.b.y);
      }
      if (sec != null && S >= bx.at) drawFlakes(ctx, pp, S, bx.b.x, bx.b.y);
    });
    if (sec != null) {
      // The reveal: a white pop, confetti and sparkles out of him.
      const flash = S > R.b && S < R.b + 0.4 ? 1 - (S - R.b) / 0.4 : 0;
      if (flash > 0) {
        ctx.save();
        rr(ctx, SA.x, SA.y, SA.w, SA.h, SA_R);
        ctx.clip();
        ctx.fillStyle = `rgba(255,255,255,${0.6 * flash})`;
        ctx.fillRect(SA.x, SA.y, SA.w, SA.h);
        ctx.restore();
      }
      const ox = R.prize ? SA.x + SA.w / 2 : TILE.x + TILE.w / 2;
      const oy = SA.y + SA.h * 0.42;
      confettiBurst(ctx, ox, oy, S, R.b + 0.02, 500 + tk.n, ["#ffffff", G.a, G.c, G.d, G.b], 64, 640);
      if (S > R.b && S < R.b + 1.4) {
        const r = rng(400 + tk.n);
        for (let i = 0; i < 16; i += 1) {
          const a0 = R.b + r() * 0.6;
          const k = clamp01((S - a0) / 0.7);
          const ang = r() * Math.PI * 2;
          const dist = 140 + r() * 300;
          const sz = 10 + r() * 18;
          const col = r() > 0.4 ? G.c : "#ffffff";
          if (k <= 0 || k >= 1) continue;
          ctx.save();
          ctx.globalAlpha = Math.sin(Math.PI * k);
          sparkle(ctx, ox + Math.cos(ang) * dist * ease(k), oy + Math.sin(ang) * dist * ease(k) * 0.8, sz, col);
          ctx.restore();
        }
      }
      shine(ctx, { x: TR.x, y: TR.y, w: TR.w, h: TR.h }, clamp01((S - R.shine) / 0.85), 22, 0.4);
      // The flash on the edge as it lands.
      const edge = S > 0.48 && S < 0.9 ? 1 - (S - 0.48) / 0.42 : 0;
      if (edge > 0) {
        ticketPath(ctx);
        ctx.strokeStyle = `rgba(255,255,255,${edge})`;
        ctx.lineWidth = 6 + 10 * edge;
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

// Into his film: the ticket lifts, tears in two along a jagged line, and the
// halves fall away (the card's ground going with them) — his film underneath.
function cardTear(ctx, lv, t, tk, sec, imgs) {
  void imgs;
  if (sec >= TEAR_S) return;
  const { x, y, w, h } = VID;
  const tc = revealedTicket(lv, t, tk.n);
  const lift = ph(sec, 0, 0.18);
  const k = easeIn(clamp01((sec - 0.18) / (TEAR_S - 0.3)));
  const fadeAll = 1 - clamp01((sec - (TEAR_S - 0.35)) / 0.35);
  ctx.save();
  rr(ctx, x, y, w, h, 12);
  ctx.clip();
  // The ground, going.
  ctx.save();
  ctx.globalAlpha = 1 - ph(sec, 0.16, 0.55);
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, DEEP);
  g.addColorStop(1, NAVY);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  // The tear line (deterministic jags) down through the ticket.
  const r = rng(777 + tk.n);
  const pts = [];
  for (let yy = -20; yy <= h + 20; yy += 22) pts.push({ x: 742 + (r() - 0.5) * 46 + Math.sin(yy / 60) * 18, y: yy });
  const half = (side) => {
    ctx.save();
    const dx = side * (520 * k + 30 * k);
    const dy = 420 * k * k + 60 * k;
    const rot = side * 0.22 * k;
    ctx.globalAlpha = fadeAll;
    ctx.translate(x + w / 2 + dx, y + h / 2 + dy);
    ctx.rotate(rot);
    const s = 1 + 0.018 * lift;
    ctx.scale(s, s);
    ctx.translate(-w / 2, -h / 2);
    // This half's outline.
    ctx.beginPath();
    if (side < 0) { ctx.moveTo(-40, -40); pts.forEach((p) => ctx.lineTo(p.x, p.y)); ctx.lineTo(-40, h + 40); } else { ctx.moveTo(w + 40, -40); pts.forEach((p) => ctx.lineTo(p.x, p.y)); ctx.lineTo(w + 40, h + 40); }
    ctx.closePath();
    ctx.save();
    ctx.clip();
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 30 + 30 * k;
    ctx.shadowOffsetY = 14 + 20 * k;
    ticketPath(ctx);
    ctx.fillStyle = NAVY;
    ctx.fill();
    ctx.restore();
    ctx.drawImage(tc, 0, 0);
    ctx.restore();
    // The torn paper edge: white fibers along the jag (only once it's torn).
    if (k > 0) {
      ctx.save();
      ticketPath(ctx);
      ctx.clip();
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = "rgba(240,236,222,0.9)";
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 11;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };
  half(-1);
  half(1);
  ctx.restore();
}

// ══════════════════════════════════════════════════════════════════════
// The closer: WHICH TICKET HITS?
// ══════════════════════════════════════════════════════════════════════
const miniCache = new Map();
function miniTicket(lv, t, n, mw, mh) {
  const k = JSON.stringify([n, mw, mh, t?.id, t?.first, t?.last, t?.pos, t?.school, t?.posRank, t?.boardRank, t?.odds, t?.shotX, t?.shotY, t?.shotScale, t?.flip, t?.c1, t?.c2, idOf(t?.img?.photo), idOf(t?.img?.school)]);
  if (miniCache.has(k)) return miniCache.get(k);
  const G = gameOf(n);
  const c = offscreen(mw, mh);
  const ctx = c.getContext("2d");
  ctx.textBaseline = "alphabetic";
  const b = { x: 6, y: 6, w: mw - 12, h: mh - 12 };
  const perf = b.y + 100;
  // A vertical ticket: the notches at its perforation (across, under the number).
  const path = () => {
    const r = 18;
    const no = 18;
    ctx.beginPath();
    ctx.moveTo(b.x + r, b.y);
    ctx.lineTo(b.x + b.w - r, b.y);
    ctx.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + r, r);
    ctx.lineTo(b.x + b.w, perf - no);
    ctx.arc(b.x + b.w, perf, no, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(b.x + b.w, b.y + b.h - r);
    ctx.arcTo(b.x + b.w, b.y + b.h, b.x + b.w - r, b.y + b.h, r);
    ctx.lineTo(b.x + r, b.y + b.h);
    ctx.arcTo(b.x, b.y + b.h, b.x, b.y + b.h - r, r);
    ctx.lineTo(b.x, perf + no);
    ctx.arc(b.x, perf, no, Math.PI / 2, -Math.PI / 2, true);
    ctx.lineTo(b.x, b.y + r);
    ctx.arcTo(b.x, b.y, b.x + r, b.y, r);
    ctx.closePath();
  };
  ctx.save();
  path();
  ctx.clip();
  sunburst(ctx, b.x + b.w / 2, b.y + b.h * 0.42, 900, 24, G.a, G.b, 0.05 * n);
  halftone(ctx, b.x, b.y, b.w, b.h, b.x + b.w, b.y + b.h, 420, "rgba(255,255,255,0.35)", 18, 5);
  // The number band: the game's yellow.
  ctx.fillStyle = G.c;
  ctx.fillRect(b.x, b.y, b.w, perf - b.y);
  ctx.restore();
  bubble(ctx, String(n), b.x + 24, b.y + 84, 82, { ink: G.ink, fill: ["#ffffff", G.a, darken(G.a, 0.25)], depth: 6 });
  ctx.font = heavy(82);
  const nw = ctx.measureText(String(n)).width;
  ctx.fillStyle = G.ink;
  ctx.letterSpacing = "3px";
  fit(ctx, "TICKET", b.x + 54 + nw, b.y + 50, b.w - nw - 80, 24, 12, "left", (s) => body(s, 800));
  fit(ctx, `OF ${(lv.tickets || []).length}`, b.x + 54 + nw, b.y + 80, b.w - nw - 80, 24, 12, "left", (s) => body(s, 800));
  ctx.letterSpacing = "0px";
  ctx.save();
  ctx.strokeStyle = G.ink;
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 8]);
  ctx.beginPath();
  ctx.moveTo(b.x + 24, perf);
  ctx.lineTo(b.x + b.w - 24, perf);
  ctx.stroke();
  ctx.restore();
  // His tile.
  const tile = { x: b.x + 18, y: perf + 20, w: b.w - 36, h: b.h - (perf - b.y) - 226 };
  const sc = schoolColors(t);
  ctx.save();
  rr(ctx, tile.x - 4, tile.y - 4, tile.w + 8, tile.h + 8, 15);
  ctx.fillStyle = G.ink;
  ctx.fill();
  rr(ctx, tile.x, tile.y, tile.w, tile.h, 12);
  ctx.clip();
  const tg = ctx.createLinearGradient(0, tile.y, 0, tile.y + tile.h);
  tg.addColorStop(0, sc.dark);
  tg.addColorStop(1, sc.deep);
  ctx.fillStyle = tg;
  ctx.fillRect(tile.x, tile.y, tile.w, tile.h);
  const ox = tile.x + tile.w / 2;
  const oy = tile.y + tile.h * 0.45;
  for (let i = 0; i < 16; i += 1) {
    const a0 = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, 600, a0, a0 + Math.PI / 32);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fill();
  }
  if (t?.img?.school) contain(ctx, t.img.school, tile.x + 30, tile.y + 30, tile.w - 60, tile.w - 60, 0.18);
  const photo = t?.img?.photo || t?.img?.head || null;
  if (photo) {
    const hgt = tile.h * (photo === t?.img?.photo ? 1.12 : 0.85) * (t.shotScale || 1);
    const wid = (photo.width / photo.height) * hgt;
    const cx = ox + (t.shotX || 0) * (tile.h / 540);
    ctx.save();
    if (t.flip) { ctx.translate(cx, 0); ctx.scale(-1, 1); ctx.translate(-cx, 0); }
    ctx.drawImage(photo, cx - wid / 2, tile.y + tile.h + (photo === t?.img?.photo ? tile.h * 0.08 : 0) - hgt, wid, hgt);
    ctx.restore();
  }
  ctx.restore();
  // His name, school, odds — on a white plate.
  const py = tile.y + tile.h + 14;
  const plate = { x: b.x + 14, y: py, w: b.w - 28, h: b.y + b.h - 14 - py };
  rr(ctx, plate.x, plate.y, plate.w, plate.h, 14);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = G.ink;
  ctx.stroke();
  const mx = b.x + b.w / 2;
  let y = plate.y + 40;
  ctx.fillStyle = G.ink;
  fit(ctx, String(t?.first || "").toUpperCase(), mx, y, plate.w - 30, 34, 16, "center");
  y += 56;
  const last = String(t?.last || "").toUpperCase() || `TICKET ${n}`;
  bubble(ctx, last, mx, y, fitSize(ctx, last, plate.w - 40, 60, 24), { font: disp, align: "center", fill: [G.a, G.a, darken(G.a, 0.2)], ink: G.ink, depth: 4, inkW: 9, rimW: 4 });
  y += 32;
  ctx.fillStyle = alpha(G.ink, 0.85);
  ctx.letterSpacing = "1px";
  fit(ctx, [t?.pos, t?.school].filter(Boolean).join(" · ").toUpperCase(), mx, y, plate.w - 30, 22, 12, "center", (s) => body(s, 800));
  ctx.letterSpacing = "0px";
  y += 40;
  const odds = oddsOf(t);
  ctx.font = disp(30);
  const ow = Math.min(plate.w - 30, ctx.measureText(`ODDS  ${odds.big}`).width + 40);
  rr(ctx, mx - ow / 2, y - 32, ow, 44, 22);
  ctx.fillStyle = G.a;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = G.ink;
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  fit(ctx, `ODDS  ${odds.big}`, mx, y - 2, ow - 24, 30, 14, "center");
  path();
  ctx.strokeStyle = G.ink;
  ctx.lineWidth = 6;
  ctx.stroke();
  miniCache.set(k, c);
  if (miniCache.size > 24) miniCache.delete(miniCache.keys().next().value);
  return c;
}
function cardCloser(ctx, lv, sec) {
  const { x, y, w, h } = VID;
  ctx.save();
  rr(ctx, x, y, w, h, 12);
  ctx.clip();
  ctx.save();
  ctx.globalAlpha = ph(sec, 0, 0.3);
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, DEEP);
  g.addColorStop(1, NAVY);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  stripes(ctx, x, y, w, h, 0.035);
  // Rays from the middle.
  const cx = x + w / 2;
  const cy = y + h * 0.55;
  const spin = sec == null ? 0 : sec * 0.05;
  for (let i = 0; i < 24; i += 1) {
    const a0 = (i / 24) * Math.PI * 2 + spin;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 1400, a0, a0 + Math.PI / 48);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.035)";
    ctx.fill();
  }
  ctx.restore();
  const list = lv.tickets || [];
  const n = Math.max(1, list.length);
  const gap = n > 3 ? 22 : 40;
  const mh = 640;
  const mw = Math.min(400, (w - 80 - gap * (n - 1)) / n);
  const total = mw * n + gap * (n - 1);
  const x0 = x + (w - total) / 2;
  const top = y + 70;
  list.forEach((t, i) => {
    const a = 0.3 + i * 0.32;
    const p = pop(sec, a, a + 0.6);
    const rot = (i - (n - 1) / 2) * 0.035;
    if (p <= 0) return;
    const mc = miniTicket(lv, t, i + 1, mw, mh);
    const cx0 = x0 + i * (mw + gap) + mw / 2;
    ctx.save();
    ctx.translate(cx0, top + mh / 2 + (1 - Math.min(1, p)) * 500);
    ctx.rotate(rot + (1 - Math.min(1, p)) * (i % 2 ? 0.3 : -0.3));
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 14;
    ctx.drawImage(mc, -mw / 2, -mh / 2);
    ctx.restore();
  });
  // COMMENT 1, 2 OR 3.
  const nums = list.map((_, i) => i + 1);
  const words = nums.length > 1 ? `COMMENT ${nums.slice(0, -1).join(", ")} OR ${nums[nums.length - 1]}` : "COMMENT BELOW";
  const pw = 640;
  const py = y + h - 64;
  scaled(ctx, pop(sec, 1.6 + 0.1 * n, 2.1 + 0.1 * n), x + w / 2, py, () => {
    rr(ctx, x + w / 2 - pw / 2, py - 36, pw, 72, 36);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = NAVY;
    fit(ctx, words, x + w / 2, py + 17, pw - 60, 50, 20, "center");
    shine(ctx, { x: x + w / 2 - pw / 2, y: py - 36, w: pw, h: 72 }, sec == null ? 0 : clamp01((sec - 2.3 - 0.1 * n) / 0.7), 36);
  });
  ctx.restore();
}

// ══════════════════════════════════════════════════════════════════════
// The panel under the face cam
// ══════════════════════════════════════════════════════════════════════
function panelShell(ctx, fill = DEEP) {
  const { x, y, w, h } = PANEL;
  rr(ctx, x - 5, y - 5, w + 10, h + 10, 20);
  ctx.fillStyle = GOLD;
  ctx.fill();
  rr(ctx, x, y, w, h, 15);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.save();
  rr(ctx, x, y, w, h, 15);
  ctx.clip();
  stripes(ctx, x, y, w, h, 0.05);
  ctx.restore();
}
// Beside a ticket: a plug (odd tickets the channel, even ones the site). t 0…1.
function panelPlug(ctx, lv, n, t, imgs) {
  const T = (a, b) => (t == null ? 1 : ease(clamp01((t - a) / (b - a))));
  const P = (a, b) => (t == null ? 1 : easeBack(clamp01((t - a) / (b - a))));
  panelShell(ctx);
  const b = PANEL;
  const cx = b.x + b.w / 2;
  if (n % 2 === 1) {
    // MORE DRAFT LOTTERIES / EVERY POSITION, SUBSCRIBE, King Cold Sports.
    const lines = String(lv.subTitle || "MORE DRAFT LOTTERIES").toUpperCase();
    const head = wrapFit(ctx, lines, b.w - 40, 100, 40, 3);
    const lh = head.size * 0.88;
    let y = b.y + 40;
    head.lines.forEach((l, i) => {
      const ly = y + i * lh;
      scaled(ctx, P(0.04 + i * 0.09, 0.3 + i * 0.09), cx, ly + head.size * 0.45, () => {
        ctx.fillStyle = "#ffffff";
        ctx.font = disp(head.size);
        ctx.textAlign = "center";
        ctx.fillText(l, cx, ly + head.size * 0.8);
        ctx.textAlign = "left";
      });
    });
    y += head.lines.length * lh + 16;
    const sy = y;
    animIn(ctx, T(0.28, 0.5), -70, 0, () => {
      ctx.fillStyle = GOLD;
      const sz = fit(ctx, String(lv.subLine || "EVERY POSITION").toUpperCase(), cx, sy + 70, b.w - 40, 88, 30, "center");
      ctx.font = disp(sz);
      const tw = ctx.measureText(String(lv.subLine || "EVERY POSITION").toUpperCase()).width;
      ctx.fillRect(cx - tw / 2, sy + 82, tw * T(0.36, 0.6), 6);
    });
    y += 120;
    const bh = 108;
    const bw = b.w - 56;
    const bx = b.x + 28;
    const by = y;
    const beat = t == null ? 0 : Math.max(0, Math.sin(Math.PI * clamp01((t - 0.62) / 0.16))) + Math.max(0, Math.sin(Math.PI * clamp01((t - 0.8) / 0.16)));
    scaled(ctx, P(0.42, 0.58) * (1 + 0.07 * beat), cx, by + bh / 2, () => {
      ctx.save();
      ctx.shadowColor = `rgba(255,0,0,${0.35 + 0.45 * beat})`;
      ctx.shadowBlur = 22 + 30 * beat;
      rr(ctx, bx, by, bw, bh, 16);
      ctx.fillStyle = "#ff0000";
      ctx.fill();
      ctx.restore();
      const px = bx + 54;
      rr(ctx, px - 30, by + bh / 2 - 22, 60, 44, 12);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(px - 8, by + bh / 2 - 12);
      ctx.lineTo(px + 13, by + bh / 2);
      ctx.lineTo(px - 8, by + bh / 2 + 12);
      ctx.closePath();
      ctx.fillStyle = "#ff0000";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      fit(ctx, "SUBSCRIBE", px + 46, by + bh / 2 + 24, bw - 110, 68, 24);
      shine(ctx, { x: bx, y: by, w: bw, h: bh }, T(0.62, 0.9), 16);
    });
    y += bh + 22;
    const ky = y;
    animIn(ctx, T(0.5, 0.68), 0, 24, () => contain(ctx, imgs.kcs, b.x + 24, ky, b.w - 48, 60));
    y += 60 + 30;
    const ny = y;
    if (ny < b.y + b.h - 16) animIn(ctx, T(0.6, 0.78), 0, 16, () => {
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.letterSpacing = "2px";
      fit(ctx, "TURN ON NOTIFICATIONS", cx, ny, b.w - 60, 22, 12, "center", (sz) => body(sz, 800));
      ctx.letterSpacing = "0px";
    });
    return;
  }
  // GRADE / THEM / YOURSELF on We-Draft.com.
  animIn(ctx, T(0, 0.2), 0, -20, () => contain(ctx, imgs.wd, b.x + 34, b.y + 40, b.w - 68, 84));
  const lines = ["GRADE", "THEM", "YOURSELF"];
  const sizes = [96, 132, 110];
  let y = b.y + 170;
  lines.forEach((l, i) => {
    const sz = sizes[i];
    const ly = y;
    scaled(ctx, P(0.1 + i * 0.1, 0.34 + i * 0.1), cx, ly + sz * 0.4, () => {
      ctx.fillStyle = i ? GOLD : "#ffffff";
      fit(ctx, l, cx, ly + sz * 0.8, b.w - 44, sz, 30, "center");
    });
    y += sz * 0.92;
  });
  const sy = y + 30;
  animIn(ctx, T(0.45, 0.65), 0, 16, () => {
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.letterSpacing = "1.5px";
    fit(ctx, "EVERY PROSPECT · IT'S FREE", cx, sy, b.w - 50, 24, 12, "center", (z) => body(z, 800));
    ctx.letterSpacing = "0px";
  });
  const phh = 74;
  const py = b.y + b.h - phh - 30;
  scaled(ctx, P(0.6, 0.8), cx, py + phh / 2, () => {
    rr(ctx, b.x + 22, py, b.w - 44, phh, phh / 2);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = NAVY;
    fit(ctx, "WE-DRAFT.COM", cx, py + phh / 2 + 13, b.w - 80, 40, 16, "center");
    shine(ctx, { x: b.x + 22, y: py, w: b.w - 44, h: phh }, T(0.8, 1), phh / 2);
  });
}
// Beside his film: his ticket stub — the number, him, his line, the odds.
function panelStub(ctx, lv, t, n, tt) {
  const T = (a, b) => (tt == null ? 1 : ease(clamp01((tt - a) / (b - a))));
  if (T(0, 0.35) <= 0) return;
  const b = PANEL;
  ctx.save();
  ctx.globalAlpha *= T(0, 0.35);
  ctx.translate(0, 80 * (1 - T(0, 0.5)));
  rr(ctx, b.x - 5, b.y - 5, b.w + 10, b.h + 10, 20);
  ctx.fillStyle = GOLD;
  ctx.fill();
  const perf = b.y + 132;
  const path = () => {
    const r = 15;
    const no = 16;
    ctx.beginPath();
    ctx.moveTo(b.x + r, b.y);
    ctx.lineTo(b.x + b.w - r, b.y);
    ctx.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + r, r);
    ctx.lineTo(b.x + b.w, perf - no);
    ctx.arc(b.x + b.w, perf, no, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(b.x + b.w, b.y + b.h - r);
    ctx.arcTo(b.x + b.w, b.y + b.h, b.x + b.w - r, b.y + b.h, r);
    ctx.lineTo(b.x + r, b.y + b.h);
    ctx.arcTo(b.x, b.y + b.h, b.x, b.y + b.h - r, r);
    ctx.lineTo(b.x, perf + no);
    ctx.arc(b.x, perf, no, Math.PI / 2, -Math.PI / 2, true);
    ctx.lineTo(b.x, b.y + r);
    ctx.arcTo(b.x, b.y, b.x + r, b.y, r);
    ctx.closePath();
  };
  path();
  const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  g.addColorStop(0, "#0a2d5c");
  g.addColorStop(1, DEEP);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  path();
  ctx.clip();
  guilloche(ctx, b, 0.07, 70 + n);
  // TICKET n OF N.
  ctx.save();
  ctx.font = heavy(96);
  ctx.fillStyle = foil(ctx, b.y + 20, b.y + 110);
  ctx.fillText(String(n), b.x + 28, b.y + 110);
  const nw = ctx.measureText(String(n)).width;
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.letterSpacing = "4px";
  fit(ctx, "TICKET", b.x + 46 + nw, b.y + 62, b.w - nw - 70, 28, 14, "left", (s) => body(s, 800));
  ctx.fillStyle = "#ffffff";
  fit(ctx, `OF ${(lv.tickets || []).length}`, b.x + 46 + nw, b.y + 98, b.w - nw - 70, 28, 14, "left", (s) => body(s, 800));
  ctx.letterSpacing = "0px";
  ctx.save();
  ctx.strokeStyle = alpha(GOLD, 0.75);
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 9]);
  ctx.beginPath();
  ctx.moveTo(b.x + 26, perf);
  ctx.lineTo(b.x + b.w - 26, perf);
  ctx.stroke();
  ctx.restore();
  // Him: headshot on a school-color disc, name, school.
  const sc = schoolColors(t);
  const hy = perf + 30;
  const hr = 66;
  const hx = b.x + 34 + hr;
  animIn(ctx, T(0.15, 0.45), -30, 0, () => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(hx, hy + hr, hr, 0, Math.PI * 2);
    ctx.fillStyle = sc.dark;
    ctx.fill();
    ctx.clip();
    const head = t?.img?.head || null;
    if (head) {
      const s = (hr * 2.1) / head.width;
      ctx.drawImage(head, hx - (head.width * s) / 2, hy + hr * 2 - head.height * s + 4, head.width * s, head.height * s);
    } else if (t?.img?.school) contain(ctx, t.img.school, hx - hr * 0.7, hy + hr * 0.3, hr * 1.4, hr * 1.4);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(hx, hy + hr, hr, 0, Math.PI * 2);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 4;
    ctx.stroke();
    const tx = hx + hr + 20;
    const tw = b.x + b.w - 22 - tx;
    ctx.fillStyle = "#ffffff";
    fit(ctx, String(t?.first || "").toUpperCase(), tx, hy + 46, tw, 40, 18);
    ctx.fillStyle = GOLD;
    fit(ctx, String(t?.last || "").toUpperCase() || `#${n}`, tx, hy + 106, tw, 66, 26);
    if (t?.img?.school) contain(ctx, t.img.school, tx, hy + 116, 30, 30);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    fit(ctx, [t?.pos, t?.school].filter(Boolean).join(" · ").toUpperCase(), tx + (t?.img?.school ? 38 : 0), hy + 140, tw - 38, 22, 12, "left", (s) => body(s, 800));
  });
  // His line.
  const stats = (t?.stats || []).filter((s) => s && s.label).slice(0, 4);
  let y = hy + hr * 2 + 44;
  ctx.fillStyle = GOLD;
  ctx.font = disp(28);
  ctx.fillText(String(t?.statsTitle || "THE SEASON").toUpperCase(), b.x + 26, y);
  y += 12;
  const rowH = 56;
  stats.forEach((s, i) => {
    const ry = y + i * rowH;
    animIn(ctx, T(0.3 + i * 0.08, 0.6 + i * 0.08), 40, 0, () => {
      if (i) { ctx.fillStyle = "rgba(255,255,255,0.1)"; ctx.fillRect(b.x + 26, ry, b.w - 52, 2); }
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      fit(ctx, String(s.label).toUpperCase(), b.x + 26, ry + 38, b.w - 170, 24, 12, "left", (z) => body(z, 800));
      ctx.fillStyle = "#ffffff";
      fit(ctx, String(s.value), b.x + b.w - 26, ry + 42, 130, 44, 20, "right");
    });
  });
  // The odds.
  const odds = oddsOf(t);
  const oy = b.y + b.h - 92;
  scaled(ctx, tt == null ? 1 : easeBack(clamp01((tt - 0.6) / 0.3)), b.x + b.w / 2, oy + 32, () => {
    rr(ctx, b.x + 22, oy, b.w - 44, 66, 33);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = NAVY;
    ctx.letterSpacing = "2px";
    fit(ctx, "ODDS", b.x + 48, oy + 42, 70, 24, 12, "left", (z) => body(z, 800));
    ctx.letterSpacing = "0px";
    fit(ctx, odds.big, b.x + b.w - 44, oy + 47, b.w - 170, 44, 18, "right");
  });
  ctx.restore();
  path();
  ctx.strokeStyle = alpha(GOLD, 0.35);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}
function panelYourTurn(ctx, lv, t) {
  const T = (a, b) => (t == null ? 1 : ease(clamp01((t - a) / (b - a))));
  const { x, y, w, h } = PANEL;
  rr(ctx, x - 5, y - 5, w + 10, h + 10, 20);
  ctx.fillStyle = GOLD;
  ctx.fill();
  rr(ctx, x, y, w, h, 15);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.save();
  rr(ctx, x, y, w, h, 15);
  ctx.clip();
  animIn(ctx, T(0.05, 0.25), 0, -64, () => {
    ctx.fillStyle = GOLD;
    ctx.fillRect(x, y, w, 64);
    ctx.fillStyle = NAVY;
    fit(ctx, "YOUR TURN", x + w / 2, y + 46, w - 40, 40, 18, "center");
  });
  const steps = ["GO TO WE-DRAFT.COM", `SEARCH ${(lv.tickets || []).length > 1 ? "ALL " + (lv.tickets || []).length : "HIM"}`, "GRADE THEM"];
  let yy = y + 92;
  steps.forEach((s, i) => {
    const cy = yy + 58;
    animIn(ctx, T(0.25 + i * 0.12, 0.5 + i * 0.12), 60, 0, () => {
      ctx.beginPath();
      ctx.arc(x + 54, cy, 28, 0, Math.PI * 2);
      ctx.fillStyle = BLUE;
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      fit(ctx, String(i + 1), x + 54, cy + 14, 40, 40, 20, "center");
      ctx.fillStyle = INK;
      fit(ctx, s, x + 100, cy + 15, w - 124, 44, 22);
      if (i < steps.length - 1) { ctx.fillStyle = "#dbe3ee"; ctx.fillRect(x + 52, cy + 32, 4, 52); }
    });
    yy += 116;
  });
  animIn(ctx, T(0.6, 0.8), 0, 20, () => {
    ctx.fillStyle = "#4a5565";
    const lines = wrapLines(ctx, "Grade every ticket, pick their strengths and weaknesses, and see who the community thinks hits.", w - 56, 26, 4, (s) => body(s, 600));
    ctx.font = body(26, 600);
    ctx.textAlign = "center";
    lines.forEach((l, i) => ctx.fillText(l, x + w / 2, yy + 30 + i * 33));
    ctx.textAlign = "left";
  });
  scaled(ctx, t == null ? 1 : easeBack(clamp01((t - 0.72) / 0.2)), x + w / 2, y + h - 60, () => {
    rr(ctx, x + 28, y + h - 92, w - 56, 64, 32);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = NAVY;
    fit(ctx, "IT'S FREE", x + w / 2, y + h - 47, w - 90, 38, 18, "center");
  });
  ctx.restore();
}

// ══════════════════════════════════════════════════════════════════════
// The cold open (over the full-screen film)
// ══════════════════════════════════════════════════════════════════════
const BANNER = { w: 1240, h: 330 };
const STRIP = { w: 1120, h: 200 };
const G1 = GAMES[0];
let bannerCoatC = null;
function bannerCoat() {
  if (bannerCoatC) return bannerCoatC;
  const c = offscreen(STRIP.w, STRIP.h);
  const ctx = c.getContext("2d");
  ctx.textBaseline = "alphabetic";
  rr(ctx, 0, 0, STRIP.w, STRIP.h, 16);
  ctx.clip();
  latex(ctx, STRIP.w, STRIP.h, 21, G1, 30);
  const words = "SCRATCH TO PLAY!";
  const s = bubbleSize(ctx, words, STRIP.w - 140, 92, 40);
  bubble(ctx, words, STRIP.w / 2, STRIP.h / 2 + s * 0.36, s, { align: "center", ink: G1.ink, fill: CANDY, depth: 8 });
  bevel(ctx, STRIP.w, STRIP.h);
  bannerCoatC = c;
  return c;
}
// The banner ticket, centered on (cx, cy) at scale s.
function introBanner(ctx, lv, sec, cx, cy, s) {
  const S = sec == null ? Infinity : sec;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  // A little wobble as it lands, settling.
  ctx.rotate(-0.022 + (sec == null ? 0 : Math.sin(sec * 9) * 0.03 * Math.max(0, 1 - sec / 0.9)));
  const b = { x: -BANNER.w / 2, y: -BANNER.h / 2, w: BANNER.w, h: BANNER.h };
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 18;
  ticketPath(ctx, b, 0, 0, 24);
  ctx.fillStyle = G1.ink;
  ctx.fill();
  ctx.restore();
  // The body: the game's sunburst (turning slowly), notched ends.
  ctx.save();
  ctx.beginPath();
  ctx.rect(b.x - 10, b.y - 10, b.w + 20, b.h + 20);
  ctx.moveTo(b.x + 34, 0);
  ctx.arc(b.x, 0, 34, 0, Math.PI * 2, true);
  ctx.moveTo(b.x + b.w + 34, 0);
  ctx.arc(b.x + b.w, 0, 34, 0, Math.PI * 2, true);
  ctx.clip("evenodd");
  rr(ctx, b.x, b.y, b.w, b.h, 24);
  ctx.save();
  ctx.clip();
  sunburst(ctx, 0, 0, 900, 30, G1.a, G1.b, sec == null ? 0 : sec * 0.12);
  const gl = ctx.createRadialGradient(0, 0, 40, 0, 0, 640);
  gl.addColorStop(0, alpha(G1.c, 0.75));
  gl.addColorStop(1, alpha(G1.c, 0));
  ctx.fillStyle = gl;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  halftone(ctx, b.x, b.y, b.w, b.h, b.x, b.y + b.h, 420, "rgba(255,255,255,0.4)");
  halftone(ctx, b.x, b.y, b.w, b.h, b.x + b.w, b.y, 420, "rgba(255,255,255,0.4)");
  ctx.restore();
  rr(ctx, b.x, b.y, b.w, b.h, 24);
  ctx.strokeStyle = G1.ink;
  ctx.lineWidth = 9;
  ctx.stroke();
  rr(ctx, b.x + 12, b.y + 12, b.w - 24, b.h - 24, 16);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();
  // Under the strip: the hook, big and bubbly, on the game's ink.
  const sx = -STRIP.w / 2;
  const sy = b.y + 34;
  ctx.save();
  rr(ctx, sx, sy, STRIP.w, STRIP.h, 16);
  ctx.clip();
  sunburst(ctx, 0, sy + STRIP.h / 2, 900, 24, G1.ink, darken(G1.d, 0.35), 0.1);
  const hook = String(lv.hook || "DRAFT LOTTERY").toUpperCase();
  const size = bubbleSize(ctx, hook, STRIP.w - 90, 140, 50, (z) => heavy(z, true));
  bubble(ctx, hook, 0, sy + STRIP.h / 2 + size * 0.36, size, { align: "center", font: (z) => heavy(z, true), ink: "#000000", fill: CANDY, depth: 8 });
  ctx.restore();
  rr(ctx, sx - 4, sy - 4, STRIP.w + 8, STRIP.h + 8, 19);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 6;
  ctx.stroke();
  rr(ctx, sx - 8, sy - 8, STRIP.w + 16, STRIP.h + 16, 22);
  ctx.strokeStyle = G1.ink;
  ctx.lineWidth = 4;
  ctx.stroke();
  // The latex, scratched off (no coin).
  const plan = scratchPlan(STRIP.w, STRIP.h, 0.5, 1.5, { rows: 2, seed: 33, over: 60 });
  const clean = sec == null ? 0 : 1 - ph(sec, 1.45, 1.75);
  if (clean > 0) ctx.drawImage(scratched(bannerCoat(), plan, S, "banner", clean), sx, sy);
  if (sec != null) {
    drawFlakes(ctx, plan, S, sx, sy);
    shine(ctx, { x: sx, y: sy, w: STRIP.w, h: STRIP.h }, clamp01((S - 1.6) / 0.7), 16, 0.5);
  }
  // The position and the ticket count, under the strip.
  const ty = b.y + b.h - 34;
  const pp = sec == null ? 1 : pop(sec, 1.55, 1.95);
  scaled(ctx, pp, 0, ty - 14, () => {
    const line = `${posLabel(lv)}  ·  ${(lv.tickets || []).length || 3} TICKETS`;
    ctx.letterSpacing = "3px";
    bubble(ctx, line, 0, ty, bubbleSize(ctx, line, 900, 44, 20, (z) => body(z, 800)), { align: "center", font: (z) => body(z, 800), fill: "#ffffff", ink: G1.ink, rim: null, depth: 3, inkW: 9 });
    ctx.letterSpacing = "0px";
  });
  // The year on a starburst, hanging off the corner.
  const bp = sec == null ? 1 : pop(sec, 0.25, 0.6);
  scaled(ctx, bp, b.x + b.w - 30, b.y + 10, () => {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    burstPath(ctx, b.x + b.w - 30, b.y + 10, 84, 64, 18, sec == null ? 0 : sec * 0.4);
    ctx.fillStyle = G1.c;
    ctx.fill();
    ctx.restore();
    burstPath(ctx, b.x + b.w - 30, b.y + 10, 84, 64, 18, sec == null ? 0 : sec * 0.4);
    ctx.lineWidth = 6;
    ctx.strokeStyle = G1.ink;
    ctx.stroke();
    ctx.save();
    ctx.translate(b.x + b.w - 30, b.y + 10);
    ctx.rotate(0.18);
    ctx.fillStyle = G1.ink;
    fit(ctx, String(lv.year || "2027"), 0, 14, 110, 44, 20, "center", (z) => heavy(z));
    ctx.restore();
  });
  ctx.restore();
}
// The series chip (top left) the banner becomes.
const CHIP = { x: 36, y: 36, w: 420, h: 84 };
function seriesChip(ctx, lv, a = 1) {
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 6;
  ticketIcon(ctx, CHIP.x, CHIP.y, CHIP.w, CHIP.h, G1.ink, 14);
  ctx.restore();
  ctx.save();
  ticketIcon(ctx, CHIP.x, CHIP.y, CHIP.w, CHIP.h, G1.a, 14);
  ctx.clip();
  sunburst(ctx, CHIP.x + CHIP.w / 2, CHIP.y + CHIP.h / 2, 500, 22, G1.a, G1.b);
  ctx.restore();
  ticketIcon(ctx, CHIP.x, CHIP.y, CHIP.w, CHIP.h, "rgba(0,0,0,0)", 14);
  ctx.lineWidth = 5;
  ctx.strokeStyle = G1.ink;
  ctx.stroke();
  bubble(ctx, "DRAFT LOTTERY", CHIP.x + 30, CHIP.y + 50, bubbleSize(ctx, "DRAFT LOTTERY", CHIP.w - 60, 36, 18), { ink: G1.ink, fill: CANDY, depth: 3 });
  ctx.letterSpacing = "3px";
  outlined(ctx, `${lv.year || ""} · ${posLabel(lv)}`, CHIP.x + 32, CHIP.y + 76, CHIP.w - 64, 17, 10, "left", (s) => body(s, 800), "#ffffff", G1.ink, 4);
  ctx.letterSpacing = "0px";
  ctx.restore();
}
function drawIntro(ctx, lv, sec) {
  // A soft vignette over the film.
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.62);
  v.addColorStop(0, "rgba(0,10,30,0)");
  v.addColorStop(1, "rgba(0,10,30,0.5)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  // The face cam's thin gold ring.
  ctx.save();
  ctx.shadowColor = "rgba(0,10,30,0.5)";
  ctx.shadowBlur = 24;
  frameBox(ctx, FACE_INTRO, GOLD, 4, 14, false);
  ctx.restore();
  frameBox(ctx, FACE_INTRO, GOLD, 4, 14, true);
  if (sec == null) { seriesChip(ctx, lv); return; }
  // The banner: pops in, gets scratched, then flies into the chip.
  const fly = ease(clamp01((sec - 2.7) / 0.55));
  if (fly < 1) {
    const s0 = pop(sec, 0, 0.4) * 0.85 + 0.15;
    const cx = lerp(W / 2, CHIP.x + CHIP.w / 2, fly);
    const cy = lerp(H / 2 + 20, CHIP.y + CHIP.h / 2, fly);
    const s = lerp(s0, CHIP.w / BANNER.w, fly);
    ctx.save();
    ctx.globalAlpha = sec < 0.1 ? sec / 0.1 : 1 - clamp01((fly - 0.75) / 0.25);
    introBanner(ctx, lv, sec, cx, cy, s);
    ctx.restore();
    // The opening flash.
    if (sec < 0.35) {
      ctx.fillStyle = `rgba(255,236,190,${0.35 * (1 - sec / 0.35)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  // Confetti when the words come out.
  confettiBurst(ctx, W / 2, H / 2 - 20, sec, 1.5, 9, ["#ffffff", G1.a, G1.c, G1.d, "#00a8ff", "#00d26a"], 90, 820);
  seriesChip(ctx, lv, clamp01((fly - 0.6) / 0.4));
}

// ══════════════════════════════════════════════════════════════════════
// The thumbnail
// ══════════════════════════════════════════════════════════════════════
export const THUMB_DEFAULT = { x: 1430, y: -40, s: 1 };
export function thumbPlayer(lv) {
  const i = Math.min(Math.max(0, Number(lv.thumb?.ticket) || 0), Math.max(0, (lv.tickets || []).length - 1));
  return { t: lv.tickets?.[i] || null, i };
}
// Where his cutout lands on the thumbnail: { x, y, w, h } (for dragging him).
export function thumbCutBox(lv) {
  const { t } = thumbPlayer(lv);
  const photo = t?.img?.photo;
  if (!photo) return null;
  const th = lv.thumb || {};
  const s = th.s ?? THUMB_DEFAULT.s;
  const h = 1240 * s;
  const w = Math.min(1300 * s, (photo.width / photo.height) * h);
  const cx = th.x ?? THUMB_DEFAULT.x;
  const top = th.y ?? THUMB_DEFAULT.y;
  return { x: cx - w / 2, y: top, w, h: (photo.height / photo.width) * w };
}
function drawThumb(ctx, lv, imgs) {
  const th = lv.thumb || {};
  const { t } = thumbPlayer(lv);
  const G = G1;
  // The ground: a scratcher's sunburst — hot yellow and orange behind him,
  // pink then purple out to the edges.
  ctx.fillStyle = G.d;
  ctx.fillRect(0, 0, W, H);
  sunburst(ctx, 1380, 560, 2400, 32, "#ffc400", "#ff8a00", 0.02);
  const v = ctx.createRadialGradient(1380, 560, 120, 1380, 560, 1500);
  v.addColorStop(0, "rgba(255,246,160,0.9)");
  v.addColorStop(0.22, "rgba(255,220,60,0)");
  v.addColorStop(0.55, alpha(G.a, 0.6));
  v.addColorStop(1, alpha(G.d, 0.97));
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  halftone(ctx, 0, 0, W, H, 0, H, 900, "rgba(255,255,255,0.3)", 26, 8);
  halftone(ctx, 0, 0, W, H, W, 0, 600, "rgba(255,255,255,0.25)", 26, 8);
  confetti(ctx, { x: 960, y: 20, w: 940, h: 560 }, 34, 808, ["#ffffff", G.c, G.a, "#00a8ff", "#00d26a"]);
  const r = rng(809);
  for (let i = 0; i < 12; i += 1) {
    const x = 980 + r() * 900;
    const y = 40 + r() * 560;
    const sz = 8 + r() * 20;
    sparkle(ctx, x, y, sz, "#ffffff");
  }
  // Him: a sticker — a fat white edge, an ink drop shadow.
  const cb = thumbCutBox(lv);
  if (cb && t?.img?.photo) {
    const st = sticker(t.img.photo, cb.w, cb.h, 14);
    const cx = cb.x + cb.w / 2;
    ctx.save();
    if (th.flip) { ctx.translate(cx, 0); ctx.scale(-1, 1); ctx.translate(-cx, 0); }
    ctx.shadowColor = alpha(G.ink, 0.7);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 14;
    ctx.shadowOffsetY = 16;
    ctx.drawImage(st.c, cb.x - st.pad, cb.y - st.pad);
    ctx.restore();
  }
  // The ticket, tilted, in front of him: three scratch spots.
  thumbTicket(ctx, lv, t, th);
  // The words (left half), leaning.
  const lean = -0.12;
  ctx.save();
  ctx.translate(0, 470);
  ctx.transform(1, 0, lean, 1, 0, 0);
  ctx.translate(0, -470);
  const words = String(th.title1 || "DRAFT").toUpperCase();
  const words2 = String(th.title2 || "LOTTERY").toUpperCase();
  const s1 = bubbleSize(ctx, words, 880, 230, 80);
  const s2 = bubbleSize(ctx, words2, 920, 250, 80);
  ctx.letterSpacing = "-4px";
  bubble(ctx, words, 100, 76 + s1 * 0.76, s1, { ink: G.ink, fill: ["#ffffff", "#ffffff", "#ffd1e6"], depth: s1 * 0.09, inkW: s1 * 0.2, rimW: s1 * 0.06, rim: G.a });
  bubble(ctx, words2, 96, 76 + s1 * 0.86 + s2 * 0.78, s2, { ink: G.ink, fill: CANDY, depth: s2 * 0.09, inkW: s2 * 0.2, rimW: s2 * 0.07 });
  ctx.letterSpacing = "0px";
  ctx.restore();
  // The position: a pink ribbon, white words.
  const tagY = 76 + s1 * 0.86 + s2 * 0.78 + 60;
  const tagText = String(th.posText || posLabel(lv) || "POSITION").toUpperCase();
  const tagSize = bubbleSize(ctx, tagText, 680, 72, 30);
  ctx.font = heavy(tagSize);
  const tw = ctx.measureText(tagText).width + 120;
  const tagH = tagSize + 50;
  ctx.save();
  ctx.translate(84 + tw / 2, tagY + tagH / 2);
  ctx.rotate(-0.03);
  ctx.translate(-(84 + tw / 2), -(tagY + tagH / 2));
  ctx.save();
  ctx.shadowColor = alpha(G.ink, 0.8);
  ctx.shadowOffsetX = 10;
  ctx.shadowOffsetY = 12;
  ticketIcon(ctx, 84, tagY, tw, tagH, G.a, 20);
  ctx.restore();
  ticketIcon(ctx, 84, tagY, tw, tagH, G.a, 20);
  ctx.lineWidth = 7;
  ctx.strokeStyle = G.ink;
  ctx.stroke();
  bubble(ctx, tagText, 84 + tw / 2, tagY + tagH / 2 + tagSize * 0.36, tagSize, { align: "center", ink: G.ink, fill: "#ffffff", rim: null, depth: 4, inkW: tagSize * 0.18 });
  ctx.restore();
  // The hook line on a starburst-yellow shout.
  const hook = String(th.hook ?? "WHO HITS?").toUpperCase();
  if (hook) {
    const hs = bubbleSize(ctx, hook, 820, 110, 40, (z) => heavy(z, true));
    ctx.save();
    ctx.translate(96, tagY + tagH + 40 + hs * 0.8);
    ctx.rotate(-0.04);
    bubble(ctx, hook, 0, 0, hs, { font: (z) => heavy(z, true), ink: G.ink, fill: CANDY, depth: hs * 0.08 });
    ctx.restore();
  }
  // We-Draft.com, bottom left.
  if (imgs.wd) {
    const lh = 72;
    const lw = (imgs.wd.width / imgs.wd.height) * lh;
    ctx.save();
    ctx.shadowColor = alpha(G.ink, 0.8);
    ctx.shadowBlur = 12;
    ctx.drawImage(imgs.wd, 92, H - 32 - lh, lw, lh);
    ctx.restore();
  }
}
// The thumbnail's ticket: three spots — the first scratched (his school),
// the second half done, the third untouched.
let spotCoatC = null;
function thumbTicket(ctx, lv, t, th) {
  const G = G1;
  const tw = 900;
  const tht = 340;
  ctx.save();
  ctx.translate(th.tx ?? 1420, th.ty ?? 860);
  ctx.rotate(-0.08);
  const b = { x: -tw / 2, y: -tht / 2, w: tw, h: tht };
  ctx.save();
  ctx.shadowColor = alpha(G.ink, 0.8);
  ctx.shadowOffsetX = 14;
  ctx.shadowOffsetY = 18;
  ctx.shadowBlur = 10;
  ticketPath(ctx, b, 0, 0, 26);
  ctx.fillStyle = G.ink;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(b.x - 10, b.y - 10, b.w + 20, b.h + 20);
  ctx.moveTo(b.x + 30, 0);
  ctx.arc(b.x, 0, 30, 0, Math.PI * 2, true);
  ctx.moveTo(b.x + b.w + 30, 0);
  ctx.arc(b.x + b.w, 0, 30, 0, Math.PI * 2, true);
  ctx.clip("evenodd");
  rr(ctx, b.x, b.y, b.w, b.h, 26);
  ctx.save();
  ctx.clip();
  sunburst(ctx, 0, 30, 700, 26, G.a, G.b, 0.1);
  const gl = ctx.createRadialGradient(0, 30, 30, 0, 30, 460);
  gl.addColorStop(0, alpha(G.c, 0.7));
  gl.addColorStop(1, alpha(G.c, 0));
  ctx.fillStyle = gl;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  halftone(ctx, b.x, b.y, b.w, b.h, b.x, b.y + b.h, 380, "rgba(255,255,255,0.4)", 18, 6);
  ctx.restore();
  rr(ctx, b.x, b.y, b.w, b.h, 26);
  ctx.strokeStyle = G.ink;
  ctx.lineWidth = 9;
  ctx.stroke();
  rr(ctx, b.x + 12, b.y + 12, b.w - 24, b.h - 24, 18);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();
  // The title, arched; the position on a starburst.
  const ts = bubbleSize(ctx, "DRAFT LOTTERY", b.w - 280, 58, 30);
  bubbleGlyphs(ctx, archGlyphs(ctx, "DRAFT LOTTERY", -30, b.y + 80, ts, 1800), ts, { align: "center", ink: G.ink, fill: CANDY, depth: 5 });
  const bx = b.x + b.w - 74;
  const by = b.y + 62;
  burstPath(ctx, bx, by, 56, 43, 16, 0.2);
  ctx.fillStyle = G.d;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = G.ink;
  ctx.stroke();
  const pos = String(lv.pos || "").toUpperCase();
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(0.12);
  bubble(ctx, pos, 0, 13, bubbleSize(ctx, pos, 78, 38, 16), { align: "center", fill: "#ffffff", ink: G.ink, rim: null, depth: 3 });
  ctx.restore();
  // The spots.
  const n = Math.min(3, Math.max(1, (lv.tickets || []).length));
  const R = 84;
  const spots = Array.from({ length: n }, (_, i) => ({ x: b.x + b.w * ((i + 0.5) / n), y: b.y + 218 }));
  if (!spotCoatC) {
    spotCoatC = offscreen(R * 2, R * 2);
    const sc = spotCoatC.getContext("2d");
    sc.textBaseline = "alphabetic";
    latex(sc, R * 2, R * 2, 60, G, 20);
    bubble(sc, "?", R, R + 40, 112, { align: "center", ink: G.ink, fill: CANDY, depth: 6 });
  }
  spots.forEach((s, i) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(s.x, s.y, R, 0, Math.PI * 2);
    ctx.clip();
    // Under: the game's yellow burst.
    sunburst(ctx, s.x, s.y, R * 1.5, 14, "#fff3a0", G.c, 0.2 * i);
    if (i === 0) {
      if (t?.img?.school) contain(ctx, t.img.school, s.x - R * 0.7, s.y - R * 0.7, R * 1.4, R * 1.4);
      else bubble(ctx, "1", s.x, s.y + 40, 110, { align: "center", ink: G.ink, fill: [G.a, G.a, darken(G.a, 0.2)], depth: 5 });
      // A few silver crumbs at its rim.
      const r0 = rng(12);
      for (let q = 0; q < 18; q += 1) {
        const a = r0() * Math.PI * 2;
        const d = R - 6 - r0() * 8;
        const w = 4 + r0() * 6;
        const h = 3 + r0() * 4;
        ctx.fillStyle = "#c4c9d0";
        ctx.fillRect(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, w, h);
      }
    } else {
      bubble(ctx, "?", s.x, s.y + 40, 112, { align: "center", ink: G.ink, fill: [G.a, G.a, darken(G.a, 0.2)], depth: 6 });
      // Spot 2 half scratched (real scratch strokes), spot 3 untouched.
      const plan = scratchPlan(R * 2, R * 2, 0, 1, { rows: 4, seed: 17, over: 20 });
      ctx.drawImage(i === 1 ? scratched(spotCoatC, plan, 0.5, "thumbspot", 1) : spotCoatC, s.x - R, s.y - R);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(s.x, s.y, R + 3, 0, Math.PI * 2);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s.x, s.y, R + 8, 0, Math.PI * 2);
    ctx.strokeStyle = G.ink;
    ctx.lineWidth = 4;
    ctx.stroke();
  });
  // Silver flakes kicked up off the second spot.
  const c2 = spots[1] || spots[0];
  const fr = rng(31);
  for (let q = 0; q < 24; q += 1) {
    const a = -Math.PI * (0.05 + fr() * 0.9);
    const d = 70 + fr() * 170;
    const c = Math.round(170 + fr() * 70);
    const rot = fr() * 3;
    const sz = 5 + fr() * 10;
    ctx.save();
    ctx.translate(c2.x + 40 + Math.cos(a) * d, c2.y - 50 + Math.sin(a) * d);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${c},${c + 4},${c + 10})`;
    ctx.fillRect(-sz / 2, -sz * 0.35, sz, sz * 0.7);
    ctx.restore();
  }
  ctx.restore();
}
