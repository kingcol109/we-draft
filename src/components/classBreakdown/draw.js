// src/components/classBreakdown/draw.js
//
// Recruiting Wrap-Up (user, 2026-11-27 — built as "Class Breakdowns"):
// videos breaking down a college team's 2027 recruiting class, one side of
// the ball per video (10–15 players), themed in the team's colors, with a
// VERY light Christmas touch (user): a little snow, a gift bow on the card,
// and a gift-box thumbnail. Drawn on a 1920 × 1080 canvas:
//
//   thumb  the thumbnail: the class as a gift — a box in the team's colors,
//          lid off, light pouring out, the logo rising out of it;
//          RECRUITING WRAP-UP, 2027 CLASS · DEFENSE.
//   title  the class map (in the video): every commit on this side flying
//          in to campus on the map, the team's logo, 2027 RECRUITING WRAP-UP.
//   intro  each player's little intro (INTRO_SECONDS, a clip), inside the
//          film box with the frame up around it: the map opens on the
//          school's home city, flies over the country to where he's from,
//          drops a pin there, his name and card come in — then the map dives
//          into his hometown and fades, his HS film fading in under it. It
//          ends exactly on his film frame, so it feeds right into film.
//   film   his film frame (a still): the film window and face cam window
//          cut out (transparent), his name across the top, his card at the
//          side (position, stars, measurements, hometown, high school, his
//          state with the pin), which player of the class this is.
//
// The windows match the Draft Breakdowns (AdminDraftBreakdowns.jsx VID /
// FACE / PANEL), so a class video cuts like the player videos.
// The map: us-atlas's Albers USA states (utils/usStatesGeo.js), points
// through utils/albersUsa.js — the frame the /map and /hs pages use.
import { usStates, straightPoint } from "../../utils/usStatesGeo";
import { albersUsa } from "../../utils/albersUsa";

export const W = 1920;
export const H = 1080;
export const VID = { x: 36, y: 150, w: 1440, h: 810 };
export const FACE = { x: 1500, y: 36, w: 384, h: 216 };
export const PANEL = { x: 1500, y: 276, w: 384, h: 684 };
export const INTRO_SECONDS = 6;
export const HOLD_SECONDS = 0.5;
const DISP = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const BODY = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const disp = (s) => `${s}px ${DISP}`;
const body = (s, w = 700) => `${w} ${s}px ${BODY}`;

// ── The intro's beats (seconds) ──
const T_FLY0 = 0.7; // the flight leaves campus
const T_FLY1 = 3.1; // … lands
const T_CARD = 3.35; // his name + card come in
const T_FRAME = 4.9; // the frame forms, the film window opens
const MAP_W = 975;
const MAP_H = 610;
const S0 = Math.min(W / MAP_W, H / MAP_H); // the whole country on screen
const Z_NEAR = 4.2; // a region's worth of map: his city with the states around it

// ── Color ──
const isHex = (h) => /^#?[0-9a-f]{6}$/i.test(String(h || "").trim());
const hex = (h) => `#${String(h).trim().replace("#", "").toLowerCase()}`;
const rgb = (h) => { const n = parseInt(hex(h).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const alpha = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
const lum = (h) => rgb(h).map((v) => v / 255).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const darken = (h, k) => `#${rgb(h).map((v) => Math.round(v * (1 - k)).toString(16).padStart(2, "0")).join("")}`;
const SITE = { BLUE: "#0055a5", NAVY: "#002b54", DEEP: "#00182f", GOLD: "#f6a21d", INK: "#001428", C2: "#f6a21d" };
// The school's colors as the video's theme (as the breakdowns' teamTheme):
// its darker color the ground, its lighter one the accent — white when it
// has no light one.
export function teamTheme(brand) {
  const c1 = isHex(brand?.Color1) ? hex(brand.Color1) : "";
  const c2 = isHex(brand?.Color2) ? hex(brand.Color2) : "";
  const primary = [c1, c2].find((c) => c && lum(c) < 0.5);
  if (!primary) return SITE;
  const other = primary === c1 ? c2 : c1;
  const accent = other && lum(other) >= 0.45 ? other : "#ffffff";
  // C2: the school's Color2 itself (the film box's outline) — its accent when Color2 is too dark to show.
  const C2 = c2 && lum(c2) >= 0.25 ? c2 : accent;
  return { BLUE: primary, NAVY: darken(primary, 0.5), DEEP: darken(primary, 0.72), GOLD: accent, INK: darken(primary, 0.8), C2 };
}

// ── Little helpers ──
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const easeOut = (p) => 1 - (1 - p) ** 3;
const easeBack = (p) => { const c1 = 1.70158; const c3 = c1 + 1; return 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2; };
const lerp = (a, b, p) => a + (b - a) * p;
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
function fitText(ctx, text, x, y, maxW, max, min, f = disp, align = "left") {
  let size = max;
  ctx.font = f(size);
  while (size > min && ctx.measureText(text).width > maxW) { size -= 1; ctx.font = f(size); }
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.textAlign = "left";
  return size;
}
function star(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.45 : r;
    ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  ctx.closePath();
}
function stars(ctx, n, x, y, r, gap, on, off) {
  for (let i = 0; i < 5; i += 1) {
    star(ctx, x + i * (r * 2 + gap) + r, y, r);
    ctx.fillStyle = i < n ? on : off;
    ctx.fill();
  }
}

// ── A light Christmas touch ──
// A seeded random (the snow lands the same on every frame).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// A six-armed snowflake.
function flake(ctx, x, y, r, a) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = `rgba(255,255,255,${a})`;
  ctx.lineWidth = Math.max(1.2, r * 0.11);
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i += 1) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 0.22, -r * 0.75);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.22, -r * 0.75);
    ctx.stroke();
  }
  ctx.restore();
}
// Snow: soft dots and a few flakes. drift: how far it has fallen (px) — the
// intro lets it fall; stills hold it.
function snow(ctx, { n = 40, seed = 7, a = 0.5, flakes = 5, drift = 0, area = { x: 0, y: 0, w: W, h: H } } = {}) {
  const r = rng(seed);
  for (let i = 0; i < n; i += 1) {
    const sw = r() * 6.28; // each flake sways a little as it falls
    const x = area.x + r() * area.w + Math.sin(drift / 70 + sw) * 10;
    const y = area.y + ((r() * area.h + drift * (0.6 + r() * 0.8)) % area.h);
    const s0 = 1.6 + r() * 3.6;
    const g = ctx.createRadialGradient(x, y, 0, x, y, s0 * 1.8);
    g.addColorStop(0, `rgba(255,255,255,${a * (0.5 + r() * 0.5)})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - s0 * 2, y - s0 * 2, s0 * 4, s0 * 4);
  }
  for (let i = 0; i < flakes; i += 1) {
    const sw = r() * 6.28;
    const x = area.x + r() * area.w + Math.sin(drift / 90 + sw) * 14;
    const y = area.y + ((r() * area.h + drift * 0.5) % area.h);
    flake(ctx, x, y, 9 + r() * 16, a * (0.45 + r() * 0.4));
  }
}
// A normal ribbon bow (user, 2026-12-03: "make the bow look normal"): two rounded
// loops with their inside folds, a knot, two tails with notched ends. (x, y) = the knot.
function classicBow(ctx, color, x, y, s) {
  const dark = shade(color, 0.3);
  const deep = shade(color, 0.5);
  const tail = (k) => {
    ctx.beginPath();
    ctx.moveTo(x - k * s * 0.06, y + s * 0.05);
    ctx.quadraticCurveTo(x + k * s * 0.22, y + s * 0.5, x + k * s * 0.5, y + s * 0.98);
    ctx.lineTo(x + k * s * 0.34, y + s * 0.88);
    ctx.lineTo(x + k * s * 0.26, y + s * 1.05);
    ctx.quadraticCurveTo(x + k * s * 0.02, y + s * 0.55, x - k * s * 0.16, y + s * 0.12);
    ctx.closePath();
    ctx.fillStyle = dark;
    ctx.fill();
  };
  tail(-1);
  tail(1);
  const loop = (k) => {
    const g = ctx.createLinearGradient(x, y, x + k * s, y - s * 0.6);
    g.addColorStop(0, dark);
    g.addColorStop(0.55, color);
    g.addColorStop(1, color);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + k * s * 0.55, y - s * 0.95, x + k * s * 1.25, y - s * 0.55, x + k * s * 1.02, y - s * 0.02);
    ctx.bezierCurveTo(x + k * s * 0.85, y + s * 0.36, x + k * s * 0.35, y + s * 0.22, x, y);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, s * 0.025);
    ctx.strokeStyle = deep;
    ctx.stroke();
    // The fold inside the loop.
    ctx.beginPath();
    ctx.moveTo(x + k * s * 0.08, y - s * 0.02);
    ctx.bezierCurveTo(x + k * s * 0.42, y - s * 0.42, x + k * s * 0.8, y - s * 0.28, x + k * s * 0.74, y - s * 0.02);
    ctx.bezierCurveTo(x + k * s * 0.6, y + s * 0.12, x + k * s * 0.3, y + s * 0.08, x + k * s * 0.08, y - s * 0.02);
    ctx.closePath();
    ctx.fillStyle = alpha(deep, 0.75);
    ctx.fill();
    // A soft shine along the top of the loop.
    ctx.beginPath();
    ctx.moveTo(x + k * s * 0.3, y - s * 0.42);
    ctx.quadraticCurveTo(x + k * s * 0.7, y - s * 0.66, x + k * s * 0.95, y - s * 0.36);
    ctx.lineWidth = Math.max(2, s * 0.05);
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.stroke();
  };
  loop(-1);
  loop(1);
  // The knot.
  const kw = s * 0.34;
  const kh = s * 0.36;
  rr(ctx, x - kw / 2, y - kh / 2, kw, kh, kw * 0.3);
  const kg = ctx.createLinearGradient(x, y - kh / 2, x, y + kh / 2);
  kg.addColorStop(0, color);
  kg.addColorStop(1, dark);
  ctx.fillStyle = kg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, s * 0.025);
  ctx.strokeStyle = deep;
  ctx.stroke();
}
// A four-point sparkle — straight edges.
function sparkle(ctx, x, y, r, color) {
  const q = r * 0.22;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + q, y - q);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x + q, y + q);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - q, y + q);
  ctx.lineTo(x - r, y);
  ctx.lineTo(x - q, y - q);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}
const shade = (h, k) => (lum(h) > 0.85 ? darken(h, k * 0.6) : darken(h, k));
const tri = (ctx, pts, color) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fillStyle = color; ctx.fill(); };
// A gift bow, geometric and simple (user, 2026-11-27: "a little more
// geometric", then "still too much detail"): each loop one flat shape with
// one fold, the tails one tone with notched ends. Knot at x, y; s = how far a
// loop reaches. knot: { r, fill, ring, logo } — a disc in the middle (the
// thumbnail's logo); else a small diamond.
// The side cards' bow (user, 2026-11-27: the geometric one was "too much
// detail"): just a triangle each side, the knot in the middle, and two
// ribbon ends draping down from it over the card. Flat, no outlines.
export function cardBow(ctx, color, x, y, s) {
  const dark = shade(color, 0.28);
  const k = s * 0.14;
  ctx.save();
  // The ribbon ends, draping down from the knot.
  [-1, 1].forEach((d) => {
    const w = s * 0.17;
    const x0 = x + d * k * 0.15;
    const len = s * 0.55; // clear of the name below
    const x1 = x + d * s * 0.3;
    tri(ctx, [
      [x0, y],
      [x0 + d * w, y],
      [x1 + d * w, y + len],
      [x1 + d * w * 0.5, y + len - w * 0.55],
      [x1, y + len],
    ], dark);
  });
  // The two triangles.
  [-1, 1].forEach((d) => {
    tri(ctx, [[x + d * k * 0.6, y], [x + d * s, y - s * 0.56], [x + d * s, y + s * 0.44]], color);
  });
  // The knot.
  tri(ctx, [[x - k, y - k * 1.05], [x + k, y - k * 1.05], [x + k, y + k * 1.05], [x - k, y + k * 1.05]], dark);
  ctx.restore();
}

export function bow(ctx, color, x, y, s, knot = null, opts = {}) {
  // Geometric (user, 2026-11-27: "more geometric", then "even more"): pure
  // triangles with crisp outlines — each loop a two-tone triangle with a
  // smaller triangle inside it, a two-tone diamond knot, angular tails.
  // opts.tails: tail length (1 = full, 0 = none).
  const dark = shade(color, 0.3);
  const deep = shade(color, 0.52);
  const tl = opts.tails ?? 1;
  const k = s * 0.15;
  ctx.save();
  ctx.lineJoin = "miter";
  ctx.lineWidth = Math.max(1.2, s * 0.018);
  ctx.strokeStyle = deep;
  const shape = (pts, fill) => { tri(ctx, pts, fill); ctx.stroke(); };
  // Tails.
  if (tl > 0) {
    [-1, 1].forEach((d) => {
      shape([
        [x + d * k * 0.2, y + k * 0.5],
        [x + d * (k + s * 0.14), y + k * 0.2],
        [x + d * (s * 0.62 + s * 0.12) * tl, y + s * 0.98 * tl],
        [x + d * s * 0.52 * tl, y + s * 0.84 * tl],
        [x + d * s * 0.4 * tl, y + s * 1.06 * tl],
      ], dark);
    });
  }
  // Loops: a two-tone triangle, a smaller one inside.
  [-1, 1].forEach((d) => {
    const kn = [x + d * k * 0.6, y];
    const top = [x + d * s, y - s * 0.6];
    const mid = [x + d * s, y - s * 0.04];
    const bot = [x + d * s, y + s * 0.52];
    shape([kn, top, mid], color);
    shape([kn, mid, bot], dark);
    const cx = (kn[0] + top[0] + bot[0]) / 3;
    const cy = (kn[1] + top[1] + bot[1]) / 3;
    const inner = [kn, top, bot].map(([px, py]) => [cx + (px - cx) * 0.36 + d * s * 0.1, cy + (py - cy) * 0.36]);
    tri(ctx, inner, dark);
  });
  // The knot.
  if (knot) {
    ctx.beginPath();
    ctx.arc(x, y, knot.r + (knot.ring || 0), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, knot.r, 0, Math.PI * 2);
    ctx.fillStyle = knot.fill || dark;
    ctx.fill();
    if (knot.logo) {
      const sz = knot.r * 1.5;
      const kk = Math.min(sz / knot.logo.width, sz / knot.logo.height);
      ctx.drawImage(knot.logo, x - (knot.logo.width * kk) / 2, y - (knot.logo.height * kk) / 2, knot.logo.width * kk, knot.logo.height * kk);
    }
  } else {
    const q = k * 1.3;
    shape([[x, y - q], [x + q, y], [x - q, y]], color);
    shape([[x - q, y], [x + q, y], [x, y + q]], dark);
  }
  ctx.restore();
}

// Wrapping paper (user, 2026-11-27: the thumbnail's triangle facets, now
// the whole video's ground — in place of the diagonal stripes): rows of
// triangles, some lit, some shaded. strength scales it; fade(x) → 0…1 per cell.
function wrapPaper(ctx, th, { strength = 1, seed = 31, cell = 135, fade = () => 1, area = { x: 0, y: 0, w: W, h: H } } = {}) {
  const r = rng(seed);
  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.w, area.h);
  ctx.clip();
  for (let gy = -1; gy < area.h / cell + 1; gy += 1) {
    for (let gx = -1; gx < area.w / cell + 1; gx += 1) {
      const x = area.x + gx * cell + (gy % 2 ? cell / 2 : 0);
      const y = area.y + gy * cell;
      const f = fade(x) * strength;
      tri(ctx, [[x, y], [x + cell, y], [x + cell / 2, y + cell]], alpha(r() > 0.5 ? "#ffffff" : th.GOLD, (0.015 + r() * 0.05) * f));
      tri(ctx, [[x + cell / 2, y + cell], [x + cell, y], [x + cell * 1.5, y + cell]], alpha("#000000", (0.03 + r() * 0.06) * f));
    }
  }
  ctx.restore();
}
// A flat ribbon band from (x0, y0) to (x1, y1), w wide: the color, darker
// edges, a stitch line down the middle. notch: cut the start end in a V.
function ribbon(ctx, color, x0, y0, x1, y1, w, notch = false) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
  const h = w / 2;
  const n = notch ? w * 0.45 : 0;
  ctx.beginPath();
  ctx.moveTo(0, -h);
  ctx.lineTo(len, -h);
  ctx.lineTo(len, h);
  ctx.lineTo(0, h);
  ctx.lineTo(n, 0);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = shade(color, 0.25);
  ctx.fillRect(n * 0.4, -h, len, w * 0.08);
  ctx.fillRect(n * 0.4, h - w * 0.08, len, w * 0.08);
  ctx.setLineDash([w * 0.16, w * 0.12]);
  ctx.lineWidth = Math.max(1.5, w * 0.025);
  ctx.strokeStyle = alpha(shade(color, 0.35), 0.8);
  ctx.beginPath();
  ctx.moveTo(n + w * 0.2, 0);
  ctx.lineTo(len, 0);
  ctx.stroke();
  ctx.restore();
}

export const POS_NAMES = {
  QB: "QUARTERBACK", RB: "RUNNING BACK", WR: "WIDE RECEIVER", TE: "TIGHT END", OL: "OFFENSIVE LINE", OT: "OFFENSIVE TACKLE", IOL: "INTERIOR OL", OG: "GUARD", C: "CENTER",
  DL: "DEFENSIVE LINE", DT: "DEFENSIVE TACKLE", EDGE: "EDGE", DE: "DEFENSIVE END", LB: "LINEBACKER", CB: "CORNERBACK", S: "SAFETY", DB: "DEFENSIVE BACK",
  ATH: "ATHLETE", K: "KICKER", P: "PUNTER", LS: "LONG SNAPPER",
};
export const OFFENSE = ["QB", "RB", "WR", "TE", "OL", "OT", "IOL", "OG", "C", "FB", "APB"];
export const DEFENSE = ["DL", "DT", "EDGE", "DE", "LB", "CB", "S", "DB", "SAF"];

// Miles between two lat / lng points.
export function miles(a, b) {
  const R = 3958.8;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// ── The map ──
let PATHS = null;
const statePaths = () => {
  if (!PATHS) PATHS = Object.values(usStates()).map((s) => ({ abbr: s.abbr, p: new Path2D(s.d) }));
  return PATHS;
};
const pt = (p) => albersUsa(p.lat, p.lng, p.st) || [MAP_W / 2, MAP_H / 2];
// cam: { x, y (map units), z (zoom) } → screen.
const toScreen = (cam, [x, y]) => { const k = S0 * cam.z; return [W / 2 + (x - cam.x) * k, H / 2 + (y - cam.y) * k]; };
// The quadratic arc of a flight (bowed to the north-west of the line).
function arcCtrl(a, b) {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len;
  let ny = dx / len;
  if (ny > 0) { nx = -nx; ny = -ny; } // bow up the screen
  return [mx + nx * len * 0.28, my + ny * len * 0.28];
}
const bez = (a, c, b, u) => [(1 - u) ** 2 * a[0] + 2 * (1 - u) * u * c[0] + u * u * b[0], (1 - u) ** 2 * a[1] + 2 * (1 - u) * u * c[1] + u * u * b[1]];

function drawMap(ctx, th, cam, { lit = [], dots = [] } = {}) {
  // The ground: the team's dark, a soft light from the top.
  const g = ctx.createRadialGradient(W * 0.45, H * 0.2, 80, W / 2, H / 2, W * 0.8);
  g.addColorStop(0, th.NAVY);
  g.addColorStop(1, th.INK);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const k = S0 * cam.z;
  ctx.save();
  ctx.setTransform(k, 0, 0, k, W / 2 - cam.x * k, H / 2 - cam.y * k);
  statePaths().forEach(({ abbr, p }) => {
    const on = lit.includes(abbr);
    // Lit: the team color — a gold tint when it is too dark to show on the map (Notre Dame navy).
    ctx.fillStyle = on ? (lum(th.BLUE) < 0.18 ? alpha(th.GOLD, 0.3) : th.BLUE) : alpha("#ffffff", 0.07);
    ctx.fill(p);
    ctx.lineWidth = (on ? 2.4 : 1.4) / k;
    ctx.strokeStyle = on ? th.GOLD : alpha(th.GOLD, 0.32);
    ctx.stroke(p);
  });
  ctx.restore();
  // The rest of the class: small dots.
  dots.forEach((d) => {
    const [x, y] = toScreen(cam, d);
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = alpha(th.GOLD, 0.45);
    ctx.fill();
  });
  // Texture, a little snow, edges.
  // No wrapping paper on the map (user) — just snow, falling through the intro.
  snow(ctx, { n: 60, seed: 11, a: 0.45, flakes: 7, drift: cam.drift || 0 });
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

// A logo in a disc (the campus pin, the flight's head).
function logoDisc(ctx, th, logo, x, y, r, ring = 6) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.arc(x, y, r + ring, 0, Math.PI * 2);
  ctx.fillStyle = th.GOLD;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = th.NAVY;
  ctx.fill();
  if (logo) {
    const s = r * 1.45;
    const k = Math.min(s / logo.width, s / logo.height);
    ctx.drawImage(logo, x - (logo.width * k) / 2, y - (logo.height * k) / 2, logo.width * k, logo.height * k);
  }
}
// A label on the map: CITY, ST on a dark pill, gold edge.
function mapLabel(ctx, th, text, x, y, a = 1, sub = "") {
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = disp(46);
  const w = Math.max(ctx.measureText(text).width, sub ? (ctx.font = body(24, 800), ctx.measureText(sub).width) : 0) + 44;
  const h = sub ? 92 : 64;
  rr(ctx, x - w / 2, y, w, h, 12);
  ctx.fillStyle = alpha(th.INK, 0.88);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = th.GOLD;
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.font = disp(46);
  ctx.textAlign = "center";
  ctx.fillText(text, x, y + 50);
  if (sub) { ctx.fillStyle = th.GOLD; ctx.font = body(24, 800); ctx.fillText(sub, x, y + 80); }
  ctx.restore();
}
// A map pin, dropping in (p 0…1) — the head a gold disc, his hometown.
function pin(ctx, th, x, y, p) {
  if (p <= 0) return;
  const s = easeBack(clamp01(p));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-18, -26, -30, -40, -30, -62);
  ctx.arc(0, -62, 30, Math.PI, 0);
  ctx.bezierCurveTo(30, -40, 18, -26, 0, 0);
  ctx.fillStyle = th.GOLD;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(0, -62, 12, 0, Math.PI * 2);
  ctx.fillStyle = th.INK;
  ctx.fill();
  ctx.restore();
}
// Rings pulsing out from a point.
function pulse(ctx, th, x, y, t) {
  for (let i = 0; i < 2; i += 1) {
    const q = (t * 0.9 + i * 0.5) % 1;
    ctx.beginPath();
    ctx.arc(x, y, 14 + q * 90, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = alpha(th.GOLD, (1 - q) * 0.8);
    ctx.stroke();
  }
}

// ── The film frame's pieces ──
const posName = (p) => POS_NAMES[p.pos] || p.pos || "";
const place = (p) => [p.city, p.st].filter(Boolean).join(", ").toUpperCase();
const hsName = (p) => (p.hs ? (/(high|academy|school|prep|institute|christian|catholic)/i.test(p.hs) ? p.hs : `${p.hs} HS`) : "");

// The background around the windows (the windows cut out).
function frameGround(ctx, th) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, th.BLUE);
  g.addColorStop(1, th.DEEP);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  wrapPaper(ctx, th, { seed: 23 });
  snow(ctx, { n: 26, seed: 3, a: 0.28, flakes: 4 });
}
// The header: his name over the film window.
function header(ctx, th, cb, p, a = 1, dy = 0) {
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(0, dy);
  if (cb.logoImg) {
    const s = 104;
    const k = Math.min(s / cb.logoImg.width, s / cb.logoImg.height);
    ctx.drawImage(cb.logoImg, 36 + (s - cb.logoImg.width * k) / 2, 24 + (s - cb.logoImg.height * k) / 2, cb.logoImg.width * k, cb.logoImg.height * k);
  }
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "top";
  fitText(ctx, String(p.name || "").toUpperCase(), 160, 18, VID.x + VID.w - 160 - 200, 96, 56);
  ctx.fillStyle = th.GOLD;
  ctx.font = body(28, 800);
  const sub = p.sub ?? [posName(p), hsName(p).toUpperCase(), place(p)].filter(Boolean).join("  ·  ");
  ctx.fillText(sub, 162, 108);
  ctx.textBaseline = "alphabetic";
  // The class tag, top right of the header.
  ctx.font = disp(34);
  const tag = `${cb.year} WRAP-UP`;
  const tw = ctx.measureText(tag).width + 36;
  rr(ctx, VID.x + VID.w - tw, 40, tw, 50, 10);
  ctx.fillStyle = th.GOLD;
  ctx.fill();
  ctx.fillStyle = th.INK;
  ctx.textAlign = "center";
  ctx.fillText(tag, VID.x + VID.w - tw / 2, 78);
  ctx.textAlign = "left";
  ctx.font = body(22, 800);
  ctx.fillStyle = alpha("#ffffff", 0.8);
  ctx.textAlign = "right";
  ctx.fillText(sideTag(cb) ? `${sideTag(cb)} · ${String(cb.school).toUpperCase()}` : String(cb.school).toUpperCase(), VID.x + VID.w, 122);
  ctx.textAlign = "left";
  ctx.restore();
}
// His card, in the side panel (it slides in from the right: dx) — a
// present (user, 2026-11-27): wrapping paper in the team's color, a gold
// ribbon crossed over it and a big bow, both faded so the words sit on top;
// his name at the top, then what he is.
// The card: the panel, shortened at the top so its bow sits fully above it (user).
export const CARD = { x: PANEL.x, y: PANEL.y + 58, w: PANEL.w, h: PANEL.h - 58 };
function card(ctx, th, cb, p, i, a = 1, dx = 0) {
  if (a <= 0) return;
  const b = CARD;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(dx, 0);
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 30;
  rr(ctx, b.x - 5, b.y - 5, b.w + 10, b.h + 10, 20);
  ctx.fillStyle = th.GOLD;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.save();
  rr(ctx, b.x, b.y, b.w, b.h, 15);
  ctx.clip();
  // The paper.
  const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
  g.addColorStop(0, th.BLUE);
  g.addColorStop(1, th.NAVY);
  ctx.fillStyle = g;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  const oy = 6; // (the card itself is shorter — the bow sits above it)
  // His name.
  const parts = String(p.name || "").toUpperCase().split(/\s+/);
  const last = parts.length > 1 ? parts.slice(1).join(" ") : parts[0];
  const first = parts.length > 1 ? parts[0] : "";
  ctx.textAlign = "center";
  ctx.fillStyle = th.GOLD;
  ctx.font = disp(40);
  if (first) ctx.fillText(first, b.x + b.w / 2, b.y + 78 + oy);
  ctx.fillStyle = "#fff";
  fitText(ctx, last, b.x + b.w / 2, b.y + 148 + oy, b.w - 40, 76, 40, disp, "center");
  ctx.textAlign = "center"; // (fitText leaves it left)
  // Position and stars.
  ctx.font = body(24, 800);
  ctx.fillStyle = th.GOLD;
  ctx.fillText([p.pos, posName(p) !== p.pos ? posName(p) : ""].filter(Boolean).join(" · "), b.x + b.w / 2, b.y + 190 + oy);
  if (p.stars) stars(ctx, p.stars, b.x + b.w / 2 - (5 * 30 + 4 * 5) / 2, b.y + 222 + oy, 15, 5, th.GOLD, alpha("#ffffff", 0.2));
  ctx.font = body(20, 800);
  ctx.fillStyle = alpha("#ffffff", 0.75);
  const rk = [p.rank ? `#${p.rank} NATIONAL` : "", p.rating ? `${(p.rating * 100).toFixed(0)} RATING` : ""].filter(Boolean).join("  ·  ");
  if (rk) ctx.fillText(rk, b.x + b.w / 2, b.y + 266 + oy);
  ctx.textAlign = "left";
  // The rest.
  const rows = [
    ["HEIGHT / WEIGHT", [p.ht, p.wt ? `${p.wt} LBS` : ""].filter(Boolean).join("  ·  ") || "—"],
    ["HIGH SCHOOL", hsName(p).toUpperCase() || "—"],
    ["HOMETOWN", place(p) || "—"],
    ["FROM CAMPUS", p.miles != null ? `${Math.round(p.miles).toLocaleString()} MILES` : "—"],
  ];
  let y = b.y + 300 + oy;
  rows.forEach(([k, v]) => {
    ctx.fillStyle = alpha("#ffffff", 0.14);
    ctx.fillRect(b.x + 24, y - 6, b.w - 48, 1.5);
    ctx.fillStyle = th.GOLD;
    ctx.font = body(17, 800);
    ctx.fillText(k, b.x + 24, y + 16);
    ctx.fillStyle = "#fff";
    fitText(ctx, v, b.x + 24, y + 48, b.w - 48, 32, 18);
    y += 62;
  });
  // His state, north up, with the pin (small, bottom right of the rows).
  const st = usStates()[p.st];
  const box = { x: b.x + b.w - 24 - 110, y: b.y + b.h - 24 - 112, w: 110, h: 100 }; // no COMMIT i OF n band under it (user, 2026-12-03)
  if (st) {
    const [x0, y0, x1, y1] = st.bboxS;
    const k = Math.min(box.w / (x1 - x0), box.h / (y1 - y0));
    const ox = box.x + (box.w - (x1 - x0) * k) / 2 - x0 * k;
    const oy = box.y + (box.h - (y1 - y0) * k) / 2 - y0 * k;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, ox + dx, oy);
    const path = new Path2D(st.ds);
    ctx.fillStyle = alpha("#ffffff", 0.14);
    ctx.fill(path);
    ctx.lineWidth = 2.5 / k;
    ctx.strokeStyle = th.GOLD;
    ctx.stroke(path);
    ctx.restore();
    const a0 = albersUsa(p.lat, p.lng, p.st);
    if (a0) {
      const [sx, sy] = straightPoint(st, a0[0], a0[1]);
      ctx.beginPath();
      ctx.arc(ox + sx * k, oy + sy * k, 8, 0, Math.PI * 2);
      ctx.fillStyle = th.GOLD;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
    }
  }
  ctx.restore();
  // The bow, solid, on the card's top edge — out past the panel, like a bow on a present.
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  cardBow(ctx, th.GOLD, b.x + b.w / 2, b.y + 2, 92);
  ctx.restore();
  ctx.restore();
}
// The windows: a shadow, then cut out (transparent).
// The face cam window: a ring, cut out.
function faceWindow(ctx, th, a = 1) {
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a;
  rr(ctx, FACE.x - 5, FACE.y - 5, FACE.w + 10, FACE.h + 10, 20);
  ctx.fillStyle = th.GOLD;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  rr(ctx, FACE.x, FACE.y, FACE.w, FACE.h, 15);
  ctx.fillStyle = `rgba(0,0,0,${a})`;
  ctx.fill();
  ctx.restore();
}
// The film box's outline, in the school's Color 2 (user, 2026-11-27) — just outside the window.
function vidOutline(ctx, th) {
  ctx.save();
  ctx.lineWidth = 6;
  ctx.strokeStyle = th.C2 || th.GOLD;
  ctx.strokeRect(VID.x - 3, VID.y - 3, VID.w + 6, VID.h + 6);
  ctx.restore();
}
// The film window's shadow (under where it sits).
function vidShadow(ctx) {
  ctx.save();
  ctx.shadowColor = "rgba(0,10,30,0.5)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = "#000";
  ctx.fillRect(VID.x, VID.y, VID.w, VID.h);
  ctx.restore();
}
// The windows: a shadow, then cut out (transparent), the film box outlined.
function cutWindows(ctx, th) {
  vidShadow(ctx);
  faceWindow(ctx, th);
  ctx.clearRect(VID.x, VID.y, VID.w, VID.h);
  vidOutline(ctx, th);
}
function siteLogo(ctx, cb, a = 1) {
  if (!cb.siteLogo || a <= 0) return;
  const img = cb.siteLogo;
  const k = Math.min(PANEL.w / img.width, 76 / img.height);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.drawImage(img, PANEL.x + (PANEL.w - img.width * k) / 2, 974 + (76 - img.height * k) / 2, img.width * k, img.height * k);
  ctx.restore();
}

// ── Frames ──
export function drawFilm(ctx, cb, i) {
  const th = cb.theme;
  const p = cb.players[i];
  ctx.clearRect(0, 0, W, H);
  frameGround(ctx, th);
  header(ctx, th, cb, p); // his name (user, 2026-12-03: not position by position any more)
  card(ctx, th, cb, p, i);
  siteLogo(ctx, cb);
  cutWindows(ctx, th);
}

// His intro at t seconds (0 … INTRO_SECONDS; past it, held on the film frame).
// It plays INSIDE the film box (user, 2026-11-27): the frame — header, face
// cam, his card, the logo — is up the whole time; the map flies in the film
// window, and at the end the window opens out of his pin onto his film.
export function drawIntro(ctx, cb, i, t) {
  if (t >= INTRO_SECONDS) { drawFilm(ctx, cb, i); return; }
  const th = cb.theme;
  const p = cb.players[i];
  const home = pt(p);
  const campus = pt(cb);
  const ctrl = arcCtrl(campus, home);
  // The camera: on campus, then up and over (zooming out as far as the
  // trip needs), down onto his hometown, then easing in.
  const dx = Math.abs(home[0] - campus[0]);
  const dy = Math.abs(home[1] - campus[1]);
  const zFit = Math.min(Z_NEAR, (W * 0.5) / (S0 * Math.max(dx, 0.01)), (H * 0.42) / (S0 * Math.max(dy, 0.01)));
  const dip = Math.log(Z_NEAR / Math.max(1, zFit));
  const fl = seg(t, T_FLY0, T_FLY1);
  const u = easeIO(seg(fl, 0.12, 0.92)); // along the way
  const up = easeIO(seg(fl, 0, 0.38)) * (1 - easeIO(seg(fl, 0.62, 1))); // how far out
  const push = 1 + 0.18 * easeOut(seg(t, T_FLY1, T_FRAME)) + 0.08 * (1 - easeOut(seg(t, 0, T_FLY0)));
  // Then the map dives into his hometown (user, 2026-11-27: "zooming into the
  // player's location and then the HS film fades in") — from just after his
  // card lands, ~16× deeper by the end, gathering speed.
  const dive = Math.exp(Math.log(16) * seg(t, T_CARD + 0.7, INTRO_SECONDS) ** 1.6);
  const z = Math.exp(Math.log(Z_NEAR) - dip * up) * push * dive;
  const cam = { x: lerp(campus[0], home[0], u), y: lerp(campus[1], home[1], u), z, drift: t * 120 }; // snow falling ~120 px a second
  const others = cb.players.filter((q, j) => j !== i).map(pt);

  // The map scene, drawn full size on its own canvas, then into the film window.
  const m = document.createElement("canvas");
  m.width = W;
  m.height = H;
  const mc = m.getContext("2d");
  drawMap(mc, th, cam, { lit: [...new Set([cb.st, p.st])], dots: others });
  const head = bez(campus, ctrl, home, u);
  const [cx, cy] = toScreen(cam, campus);
  const [hx, hy] = toScreen(cam, home);
  if (u > 0) {
    mc.save();
    mc.beginPath();
    const steps = 60;
    for (let k = 0; k <= steps; k += 1) {
      const q = bez(campus, ctrl, home, (u * k) / steps);
      const [x, y] = toScreen(cam, q);
      if (k) mc.lineTo(x, y); else mc.moveTo(x, y);
    }
    mc.lineCap = "round";
    mc.shadowColor = th.GOLD;
    mc.shadowBlur = 22;
    mc.lineWidth = 8;
    mc.strokeStyle = th.GOLD;
    mc.setLineDash([2, 18]);
    mc.stroke();
    mc.setLineDash([]);
    mc.restore();
  }
  mc.save();
  mc.globalAlpha = 1 - seg(t, T_FLY0 + 0.6, T_FLY0 + 1.1) * 0.35;
  logoDisc(mc, th, cb.logoImg, cx, cy, 46);
  mc.restore();
  mapLabel(mc, th, `${String(cb.city || "").toUpperCase()}, ${cb.st}`, cx, cy + 64, seg(t, 0.05, 0.4) * (1 - seg(t, T_FLY0 + 0.2, T_FLY0 + 0.6)), String(cb.school).toUpperCase());
  if (u > 0 && u < 1) {
    const [x, y] = toScreen(cam, head);
    logoDisc(mc, th, cb.logoImg, x, y, 30, 5);
  }
  if (p.miles != null && t > T_FLY0) {
    const mi = Math.round(p.miles * u);
    const a = seg(t, T_FLY0, T_FLY0 + 0.3) * (1 - seg(t, T_CARD, T_CARD + 0.4));
    if (a > 0) {
      mc.save();
      mc.globalAlpha = a;
      mc.textAlign = "center";
      mc.fillStyle = "#fff";
      mc.font = disp(120);
      mc.fillText(mi.toLocaleString(), W / 2, H - 120);
      mc.fillStyle = th.GOLD;
      mc.font = disp(40);
      mc.fillText(`MILES FROM ${String(cb.city || cb.school).toUpperCase()}`, W / 2, H - 72);
      mc.restore();
    }
  }
  if (t >= T_FLY1 - 0.1) {
    mc.save();
    mc.globalAlpha = 1 - seg(t, T_CARD + 0.9, T_CARD + 1.5);
    pulse(mc, th, hx, hy, t - T_FLY1);
    pin(mc, th, hx, hy, seg(t, T_FLY1 - 0.1, T_FLY1 + 0.35));
    mc.restore();
    mapLabel(mc, th, place(p), hx, hy + 22, seg(t, T_FLY1 + 0.1, T_FLY1 + 0.4) * (1 - seg(t, T_CARD + 0.9, T_CARD + 1.5)), hsName(p).toUpperCase());
  }

  // The frame, up the whole time.
  ctx.clearRect(0, 0, W, H);
  frameGround(ctx, th);
  siteLogo(ctx, cb);
  vidShadow(ctx);
  ctx.clearRect(VID.x, VID.y, VID.w, VID.h);
  // The map, fading out at the end of the dive — his film (under the window) fades in.
  ctx.save();
  ctx.globalAlpha = 1 - easeIO(seg(t, INTRO_SECONDS - 0.6, INTRO_SECONDS - 0.05));
  ctx.drawImage(m, VID.x, VID.y, VID.w, VID.h);
  ctx.restore();
  vidOutline(ctx, th);
  faceWindow(ctx, th);
  // His name and card come in as he lands.
  header(ctx, th, cb, p); // his name, up the whole time
  const cA = easeOut(seg(t, T_CARD + 0.1, T_CARD + 0.6));
  card(ctx, th, cb, p, i, cA, (1 - cA) * 460);
}

// The title card: every commit on this side flying in to campus.
export function drawTitle(ctx, cb) {
  const th = cb.theme;
  ctx.clearRect(0, 0, W, H);
  const campus = pt(cb);
  const homes = classOf(cb).map(pt);
  // The map, framed on the class (campus + hometowns), to the right.
  const xs = [campus[0], ...homes.map((h) => h[0])];
  const ys = [campus[1], ...homes.map((h) => h[1])];
  const bw = Math.max(60, Math.max(...xs) - Math.min(...xs));
  const bh = Math.max(40, Math.max(...ys) - Math.min(...ys));
  const z = Math.min(5, (W * 0.48) / (S0 * bw), (H * 0.6) / (S0 * bh));
  const cam = { x: (Math.max(...xs) + Math.min(...xs)) / 2 - (W * 0.2) / (S0 * z), y: (Math.max(...ys) + Math.min(...ys)) / 2 - (H * 0.02) / (S0 * z), z };
  drawMap(ctx, th, cam, { lit: [cb.st] });
  // A fade on the left for the words.
  const g = ctx.createLinearGradient(0, 0, W * 0.62, 0);
  g.addColorStop(0, alpha(th.INK, 0.96));
  g.addColorStop(0.7, alpha(th.INK, 0.75));
  g.addColorStop(1, alpha(th.INK, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const [cx, cy] = toScreen(cam, campus);
  homes.forEach((h) => {
    const [hx, hy] = toScreen(cam, h);
    const c = toScreen(cam, arcCtrl(h, campus));
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo(c[0], c[1], cx, cy);
    ctx.lineWidth = 4;
    ctx.strokeStyle = alpha(th.GOLD, 0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(hx, hy, 9, 0, Math.PI * 2);
    ctx.fillStyle = th.GOLD;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
  });
  logoDisc(ctx, th, cb.logoImg, cx, cy, 52);
  // The words.
  const x = 110;
  if (cb.logoImg) {
    const s = 200;
    const k = Math.min(s / cb.logoImg.width, s / cb.logoImg.height);
    ctx.drawImage(cb.logoImg, x, 110, cb.logoImg.width * k, cb.logoImg.height * k);
  }
  ctx.fillStyle = "#fff";
  ctx.font = disp(66);
  ctx.fillText(String(cb.school).toUpperCase(), x, 400);
  ctx.save();
  ctx.font = disp(300);
  ctx.lineWidth = 6;
  ctx.strokeStyle = th.GOLD;
  ctx.strokeText(String(cb.year), x - 6, 680);
  ctx.restore();
  ctx.fillStyle = "#fff";
  ctx.font = disp(88);
  ctx.fillText("RECRUITING WRAP-UP", x, 780);
  ctx.font = disp(60);
  const tag = sideTag(cb) || `${cb.year} CLASS`;
  const tw = ctx.measureText(tag).width + 50;
  rr(ctx, x, 812, tw, 80, 12);
  ctx.fillStyle = th.GOLD;
  ctx.fill();
  ctx.fillStyle = th.INK;
  ctx.fillText(tag, x + 25, 872);
  bow(ctx, "#ffffff", x + tw - 6, 816, 22);
  // The class in numbers.
  const n4 = classOf(cb).filter((p) => p.stars >= 4).length;
  const states = new Set(classOf(cb).map((p) => p.st)).size;
  ctx.font = body(34, 800);
  ctx.fillStyle = alpha("#ffffff", 0.9);
  ctx.fillText([`${classOf(cb).length} SIGNEE${classOf(cb).length === 1 ? "" : "S"}`, n4 ? `${n4} FOUR-STAR${n4 > 1 ? "S" : ""}` : "", `${states} STATE${states > 1 ? "S" : ""}`].filter(Boolean).join("   ·   "), x, 950);
  if (cb.siteLogo) {
    const img = cb.siteLogo;
    const k = 80 / img.height;
    ctx.drawImage(img, W - 60 - img.width * k, H - 60 - 80, img.width * k, 80);
  }
}

// ── The class, closing the video (user, 2026-12-03): ONE section in the
// usual frame — the class map fit INTO the film window's outline, held
// CLASS_MAP_SECONDS, then the window cross-fades to By the Numbers
// (CLASS_SWAP_SECONDS). t: seconds into the section.
export const CLASS_MAP_SECONDS = 10;
export const CLASS_SWAP_SECONDS = 1;
export function drawClassSection(ctx, cb, t) {
  drawNumbers(ctx, cb, 1 - easeIO(seg(t, CLASS_MAP_SECONDS, CLASS_MAP_SECONDS + CLASS_SWAP_SECONDS)));
}

// ── By the Numbers (user, 2026-11-27): the whole class — how many at each
// position, QB through DB, and where they're from, most first. ──
export const POS_GROUPS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
const GROUP_OF = { OT: "OL", IOL: "OL", OG: "OL", C: "OL", G: "OL", T: "OL", DT: "DL", NT: "DL", DE: "EDGE", OLB: "LB", ILB: "LB", MLB: "LB", CB: "DB", S: "DB", SAF: "DB", FS: "DB", SS: "DB", APB: "RB", FB: "RB" };
export const groupOf = (pos) => { const p0 = String(pos || "").toUpperCase(); return GROUP_OF[p0] || p0; };
// The videos go position by position (user, 2026-11-27): the header names the
// group (the player is on his card).
export const GROUP_LABELS = {
  QB: "QUARTERBACKS", RB: "RUNNING BACKS", WR: "WIDE RECEIVERS", TE: "TIGHT ENDS", OL: "OFFENSIVE LINE",
  DL: "DEFENSIVE LINE", EDGE: "EDGE RUSHERS", LB: "LINEBACKERS", DB: "DEFENSIVE BACKS", ATH: "ATHLETES", K: "SPECIALISTS", P: "SPECIALISTS", LS: "SPECIALISTS",
};
// The group's rank in a video (QB … DB, then the rest).
export const groupRank = (pos) => { const g = groupOf(pos); const i = POS_GROUPS.indexOf(g); return i < 0 ? POS_GROUPS.length + (g === "ATH" ? 0 : 1) : i; };
// mapA (0–1): the class map over the numbers in the window (the closing section's first 10 s).
export function drawNumbers(ctx, cb, mapA = 0) {
  // In the film window (user, 2026-11-27), on a plain team color — no
  // wrapping paper behind the numbers; the frame around it as on his film
  // frames, a class summary in the side card's place.
  const th = cb.theme;
  const all = cb.classAll || cb.players;
  // The numbers, laid out on their own 1920 × 1080 canvas, then into the window.
  const m = document.createElement("canvas");
  m.width = W;
  m.height = H;
  const c = m.getContext("2d");
  const g = c.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, th.NAVY);
  g.addColorStop(1, th.INK);
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  // Positions: QB … DB, a tile each.
  const counts = {};
  all.forEach((p) => { const k0 = groupOf(p.pos); counts[k0] = (counts[k0] || 0) + 1; });
  const gx = 90;
  const gy = 150;
  c.fillStyle = th.GOLD;
  c.font = disp(56);
  c.fillText("POSITIONS", gx, gy - 30);
  const tw = 340;
  const th0 = 250;
  const gap = 26;
  POS_GROUPS.forEach((k0, i) => {
    const tx = gx + (i % 3) * (tw + gap);
    const ty = gy + Math.floor(i / 3) * (th0 + gap);
    const n = counts[k0] || 0;
    c.save();
    rr(c, tx, ty, tw, th0, 16);
    c.fillStyle = n ? alpha("#ffffff", 0.08) : alpha("#ffffff", 0.03);
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = n ? alpha(th.GOLD, 0.75) : alpha("#ffffff", 0.1);
    c.stroke();
    c.restore();
    if (n) tri(c, [[tx + tw - 54, ty], [tx + tw, ty], [tx + tw, ty + 54]], th.GOLD);
    c.textAlign = "center";
    c.fillStyle = n ? th.GOLD : alpha("#ffffff", 0.2);
    c.font = `900 140px "Montserrat", Impact, sans-serif`;
    c.fillText(String(n), tx + tw / 2, ty + 158);
    c.fillStyle = n ? "#fff" : alpha("#ffffff", 0.32);
    c.font = disp(56);
    c.fillText(k0, tx + tw / 2, ty + 222);
    c.textAlign = "left";
  });
  const extra = Object.entries(counts).filter(([k0]) => !POS_GROUPS.includes(k0));
  if (extra.length) {
    c.fillStyle = alpha("#ffffff", 0.8);
    c.font = body(38, 800);
    c.fillText(`PLUS ${extra.map(([k0, n]) => `${n} ${k0}`).join("  ·  ")}`, gx, gy + 3 * (th0 + gap) + 40);
  }
  // States, most first.
  const byState = {};
  all.forEach((p) => { if (p.st) byState[p.st] = (byState[p.st] || 0) + 1; });
  const rows = Object.entries(byState).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 8);
  const sx = 1200;
  const sw = W - 90 - sx;
  c.fillStyle = th.GOLD;
  c.font = disp(56);
  c.fillText("STATES", sx, gy - 30);
  const rh = Math.min(118, (H - 80 - gy) / Math.max(1, rows.length));
  const max = rows[0]?.[1] || 1;
  const states = usStates();
  rows.forEach(([st, n], i) => {
    const y = gy + i * rh;
    c.save();
    rr(c, sx, y, sw, rh - 14, 14);
    c.fillStyle = alpha("#ffffff", i === 0 ? 0.1 : 0.05);
    c.fill();
    c.restore();
    const S = states[st];
    const bx = { x: sx + 16, y: y + 10, w: 86, h: rh - 34 };
    if (S) {
      const [a0, b0, a1, b1] = S.bboxS;
      const k = Math.min(bx.w / (a1 - a0), bx.h / (b1 - b0));
      c.save();
      c.setTransform(k, 0, 0, k, bx.x + (bx.w - (a1 - a0) * k) / 2 - a0 * k, bx.y + (bx.h - (b1 - b0) * k) / 2 - b0 * k);
      const path = new Path2D(S.ds);
      c.fillStyle = i === 0 ? th.GOLD : alpha("#ffffff", 0.2);
      c.fill(path);
      c.lineWidth = 2 / k;
      c.strokeStyle = th.GOLD;
      c.stroke(path);
      c.restore();
    }
    c.fillStyle = "#fff";
    fitText(c, String(S?.name || st).toUpperCase(), sx + 122, y + rh * 0.42, 330, 50, 26);
    const barX = sx + 122;
    const barW = sw - 122 - 130;
    c.fillStyle = alpha("#ffffff", 0.1);
    c.fillRect(barX, y + rh * 0.55, barW, 14);
    c.fillStyle = th.GOLD;
    c.fillRect(barX, y + rh * 0.55, barW * (n / max), 14);
    c.textAlign = "right";
    c.fillStyle = i === 0 ? th.GOLD : "#fff";
    c.font = `900 ${Math.round(rh * 0.58)}px "Montserrat", Impact, sans-serif`;
    c.fillText(String(n), sx + sw - 20, y + rh * 0.64);
    c.textAlign = "left";
  });
  const more = Object.keys(byState).length - rows.length;
  if (more > 0) {
    c.fillStyle = alpha("#ffffff", 0.7);
    c.font = body(32, 800);
    c.fillText(`+${more} MORE STATE${more > 1 ? "S" : ""}`, sx, gy + rows.length * rh + 30);
  }

  // The frame.
  ctx.clearRect(0, 0, W, H);
  frameGround(ctx, th);
  siteLogo(ctx, cb);
  vidShadow(ctx);
  ctx.drawImage(m, VID.x, VID.y, VID.w, VID.h);
  if (mapA > 0) {
    // The class map, fit into the window (no We-Draft.com logo inside it).
    const mc = document.createElement("canvas");
    mc.width = W;
    mc.height = H;
    drawTitle(mc.getContext("2d"), { ...cb, siteLogo: null });
    ctx.save();
    ctx.globalAlpha = mapA;
    ctx.drawImage(mc, VID.x, VID.y, VID.w, VID.h);
    ctx.restore();
  }
  vidOutline(ctx, th);
  faceWindow(ctx, th);
  header(ctx, th, cb, { name: mapA >= 0.5 ? "The Class Map" : "By the Numbers", sub: `${String(cb.school).toUpperCase()}  ·  ${cb.year} RECRUITING CLASS` });
  classCard(ctx, th, cb, all);
}

// The class, summed up, in the side card's place (with its bow on top).
function classCard(ctx, th, cb, all) {
  const b = CARD;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 30;
  rr(ctx, b.x - 5, b.y - 5, b.w + 10, b.h + 10, 20);
  ctx.fillStyle = th.GOLD;
  ctx.fill();
  ctx.restore();
  ctx.save();
  rr(ctx, b.x, b.y, b.w, b.h, 15);
  ctx.clip();
  const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
  g.addColorStop(0, th.BLUE);
  g.addColorStop(1, th.NAVY);
  ctx.fillStyle = g;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  const cx = b.x + b.w / 2;
  ctx.textAlign = "center";
  ctx.fillStyle = th.GOLD;
  ctx.font = disp(42);
  ctx.fillText(`THE ${cb.year} CLASS`, cx, b.y + 84);
  ctx.fillStyle = "#fff";
  ctx.font = `900 124px "Montserrat", Impact, sans-serif`;
  ctx.fillText(String(all.length), cx, b.y + 210);
  ctx.fillStyle = th.GOLD;
  ctx.font = disp(44);
  ctx.fillText("SIGNEES", cx, b.y + 256); // (user, 2026-12-03: "signees", not "commits")
  ctx.textAlign = "left";
  const n4 = all.filter((p) => p.stars >= 4).length;
  const nSt = new Set(all.map((p) => p.st).filter(Boolean)).size;
  const off = all.filter((p) => p.side === "offense").length;
  const def = all.filter((p) => p.side === "defense").length;
  const rows = [["FOUR-STARS", n4], ["STATES", nSt], ...(off || def ? [["OFFENSE", off], ["DEFENSE", def]] : [])];
  let y = b.y + 282;
  rows.forEach(([k, v]) => {
    ctx.fillStyle = alpha("#ffffff", 0.14);
    ctx.fillRect(b.x + 24, y, b.w - 48, 1.5);
    ctx.fillStyle = "#fff";
    ctx.font = disp(38);
    ctx.fillText(k, b.x + 28, y + 50);
    ctx.textAlign = "right";
    ctx.fillStyle = th.GOLD;
    ctx.font = `900 40px "Montserrat", Impact, sans-serif`;
    ctx.fillText(String(v), b.x + b.w - 28, y + 52);
    ctx.textAlign = "left";
    y += 62;
  });
  ctx.fillStyle = alpha(th.INK, 0.75);
  ctx.fillRect(b.x, b.y + b.h - 56, b.w, 56);
  ctx.fillStyle = "#fff";
  ctx.font = disp(30);
  ctx.textAlign = "center";
  ctx.fillText(`${cb.year} RECRUITING WRAP-UP`, cx, b.y + b.h - 18);
  ctx.textAlign = "left";
  ctx.restore();
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  cardBow(ctx, th.GOLD, b.x + b.w / 2, b.y + 2, 92);
  ctx.restore();
}

// ── The intro: the cold open (user, 2026-11-27 montage; 2026-12-03 "an intro
// edit the same way the other videos do", recruiting / light Christmas) — like
// the Draft Breakdowns' cold open: the clips FULL SCREEN, a soft vignette, the
// face cam small top right (a thin ring), light snow falling, the opening
// words (hook) flashed over the first ~2.2 s — the last line set on a gold
// ribbon like the thumbnail's WRAP-UP — then a gift tag on each clip (his
// name, position, stars). The series chip sits top left after the hook.
export const FACE_MONTAGE = { x: W - 36 - 320, y: 36, w: 320, h: 180 };
export const HOOK_SECONDS = 2.2;
export const hookDefaults = (cb) => [String(cb.school || "").toUpperCase(), `${cb.year} RECRUITING`, "WRAP-UP"];
const pop = (t, a, b) => easeBack(clamp01((t - a) / (b - a)));
function hookWords(ctx, th, lines, t) {
  const [l1, l2, l3] = lines;
  const inP = (k) => clamp01(pop(t, 0.05 + k * 0.12, 0.4 + k * 0.12));
  const out = 1 - easeIO(seg(t, HOOK_SECONDS - 0.35, HOOK_SECONDS));
  if (out <= 0) return;
  ctx.save();
  ctx.globalAlpha = out;
  ctx.textAlign = "center";
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 10;
  const cx = W / 2;
  // Line 1: the school, gold, smaller.
  if (l1) {
    const p = inP(0);
    ctx.save();
    ctx.globalAlpha *= clamp01(p * 2);
    ctx.translate(cx, 330);
    ctx.scale(0.85 + 0.15 * p, 0.85 + 0.15 * p);
    ctx.fillStyle = th.GOLD;
    ctx.font = MONT(84);
    let sz = 84;
    while (sz > 40 && ctx.measureText(l1).width > 1500) { sz -= 4; ctx.font = MONT(sz); }
    ctx.fillText(l1, 0, 0);
    ctx.restore();
  }
  // Line 2: big white.
  if (l2) {
    const p = inP(1);
    ctx.save();
    ctx.globalAlpha *= clamp01(p * 2);
    ctx.translate(cx, 530);
    ctx.scale(0.85 + 0.15 * p, 0.85 + 0.15 * p);
    ctx.fillStyle = "#fff";
    let sz = 190;
    ctx.font = MONT(sz);
    while (sz > 60 && ctx.measureText(l2).width > 1700) { sz -= 6; ctx.font = MONT(sz); }
    ctx.fillText(l2, 0, 0);
    ctx.restore();
  }
  // Line 3: INK on a slanted gold ribbon, its ends notched — sliding in.
  if (l3) {
    const p = inP(2);
    ctx.save();
    ctx.globalAlpha *= clamp01(p * 2);
    let sz = 170;
    ctx.font = MONT(sz);
    while (sz > 60 && ctx.measureText(l3).width > 1400) { sz -= 6; ctx.font = MONT(sz); }
    const tw = ctx.measureText(l3).width;
    const bw = tw + 160;
    const bh = sz * 1.05;
    const by = 600;
    ctx.translate(cx + (1 - p) * -260, by + bh / 2);
    ctx.rotate(-0.035);
    const x0 = -bw / 2;
    const y0 = -bh / 2;
    ctx.beginPath();
    ctx.moveTo(x0 - 30, y0);
    ctx.lineTo(x0 + bw + 30, y0);
    ctx.lineTo(x0 + bw, y0 + bh / 2);
    ctx.lineTo(x0 + bw + 30, y0 + bh);
    ctx.lineTo(x0 - 30, y0 + bh);
    ctx.lineTo(x0, y0 + bh / 2);
    ctx.closePath();
    ctx.fillStyle = th.GOLD;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = alpha("#ffffff", 0.22);
    ctx.fillRect(x0 - 10, y0, bw + 20, 6);
    ctx.fillStyle = th.INK;
    ctx.textBaseline = "middle";
    ctx.fillText(l3, 0, bh * 0.04);
    ctx.restore();
  }
  ctx.restore();
}
// opts: tagIn (0 → 1, the gift tag sliding in), t (seconds into the intro: the
// snow falls, the hook flashes; undefined = a still), hook (the lines, [] = none).
export function drawMontage(ctx, cb, p, { tagIn = 1, t, hook } = {}) {
  const th = cb.theme;
  ctx.clearRect(0, 0, W, H);
  // A soft vignette (the film shows through the middle).
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.72);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  // Light snow, falling.
  snow(ctx, { n: 34, seed: 41, a: 0.38, flakes: 5, drift: (t || 0) * 110 });
  const hk = t != null && t < HOOK_SECONDS ? (hook || hookDefaults(cb)).filter((x) => String(x || "").trim()) : [];
  if (hk.length) {
    // The hook darkens the film a little more so the words read.
    ctx.fillStyle = `rgba(0,0,0,${0.35 * (1 - easeIO(seg(t, HOOK_SECONDS - 0.35, HOOK_SECONDS)))})`;
    ctx.fillRect(0, 0, W, H);
  }
  // The face cam: small, top right, a thin ring.
  const f = FACE_MONTAGE;
  ctx.save();
  rr(ctx, f.x - 4, f.y - 4, f.w + 8, f.h + 8, 16);
  ctx.fillStyle = th.C2 || th.GOLD;
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  rr(ctx, f.x, f.y, f.w, f.h, 12);
  ctx.fillStyle = "#000";
  ctx.fill();
  ctx.restore();
  if (hk.length) hookWords(ctx, th, (hook || hookDefaults(cb)).map((x) => String(x || "").trim().toUpperCase()), t);
  // The series chip, top left (after the hook).
  const chipA = t == null ? 1 : seg(t, HOOK_SECONDS - 0.2, HOOK_SECONDS + 0.3);
  if (chipA > 0) {
    ctx.save();
    ctx.globalAlpha = chipA;
    let cx = 40;
    if (cb.logoImg) {
      const s0 = 66;
      const k = Math.min(s0 / cb.logoImg.width, s0 / cb.logoImg.height);
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 14;
      ctx.drawImage(cb.logoImg, cx, 36 + (s0 - cb.logoImg.height * k) / 2, cb.logoImg.width * k, cb.logoImg.height * k);
      ctx.restore();
      cx += cb.logoImg.width * k + 14;
    }
    ctx.font = disp(34);
    const chip = `${cb.year} RECRUITING WRAP-UP`;
    const cw = ctx.measureText(chip).width + 32;
    rr(ctx, cx, 47, cw, 46, 8);
    ctx.fillStyle = alpha(th.INK, 0.8);
    ctx.fill();
    ctx.fillStyle = th.GOLD;
    ctx.fillText(chip, cx + 16, 82);
    ctx.restore();
  }
  // The gift tag, bottom left (slides in: tagIn 0 → 1).
  if (p && tagIn > 0) {
    const e = easeBack(clamp01(tagIn));
    ctx.save();
    ctx.globalAlpha = clamp01(tagIn * 2);
    ctx.translate((1 - e) * -420, 0);
    giftTag(ctx, th, p, 40, H - 40 - 160);
    ctx.restore();
  }
}
// The zoom out of the cold open into the first player's frame (like the Draft
// Breakdowns' zoom out of theirs): the full-screen window shrinks into the
// film window (z 0 → 1) as his frame comes in around it, the face cam easing
// into its spot; his map fades in over the held last clip at the end.
export const ZOOM_SECONDS = 0.8;
const lerpBox = (a, b, z) => ({ x: lerp(a.x, b.x, z), y: lerp(a.y, b.y, z), w: lerp(a.w, b.w, z), h: lerp(a.h, b.h, z) });
export const zoomBoxes = (z) => ({ VID: lerpBox({ x: 0, y: 0, w: W, h: H }, VID, z), FACE: lerpBox(FACE_MONTAGE, FACE, z) });
export function drawIntroZoom(ctx, cb, i, t, z) {
  const th = cb.theme;
  const full = document.createElement("canvas");
  full.width = W;
  full.height = H;
  drawIntro(full.getContext("2d"), cb, i, t);
  const { VID: vb, FACE: fb } = zoomBoxes(z);
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(full, 0, 0);
  // The face cam's spot: the ground, then the shrinking-in window.
  ctx.save();
  ctx.beginPath();
  ctx.rect(FACE.x - 6, FACE.y - 6, FACE.w + 12, FACE.h + 12);
  ctx.clip();
  frameGround(ctx, th);
  ctx.restore();
  ctx.save();
  rr(ctx, fb.x - 5, fb.y - 5, fb.w + 10, fb.h + 10, 18);
  ctx.fillStyle = th.GOLD;
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  rr(ctx, fb.x, fb.y, fb.w, fb.h, 14);
  ctx.fill();
  ctx.restore();
  // The film window, still bigger than its spot: cut out, ringed.
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillRect(vb.x, vb.y, vb.w, vb.h);
  ctx.restore();
  ctx.save();
  ctx.lineWidth = 6;
  ctx.strokeStyle = th.C2 || th.GOLD;
  ctx.globalAlpha = z;
  ctx.strokeRect(vb.x - 3, vb.y - 3, vb.w + 6, vb.h + 6);
  ctx.restore();
  // His map coming up in the window over the held clip.
  // (in the shrinking window itself, so nothing shows outside it).
  const a = easeIO(seg(z, 0.6, 1));
  if (a > 0) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.drawImage(full, VID.x, VID.y, VID.w, VID.h, vb.x, vb.y, vb.w, vb.h);
    ctx.restore();
  }
}
// A gift tag: a pointed end with a punched hole and a bit of gold string,
// the team's color, gold edge; first name, LAST NAME, position, stars.
function giftTag(ctx, th, p, x, y) {
  const parts = String(p.name || "").toUpperCase().split(/\s+/);
  const last = parts.length > 1 ? parts.slice(1).join(" ") : parts[0] || "";
  const first = parts.length > 1 ? parts[0] : "";
  const h = 160;
  ctx.font = disp(84);
  const lw = Math.min(560, Math.max(300, ctx.measureText(last).width));
  const w = 96 + lw + 210;
  const shape = (c) => {
    c.beginPath();
    c.moveTo(x, y + h / 2);
    c.lineTo(x + 66, y);
    c.lineTo(x + w, y);
    c.lineTo(x + w, y + h);
    c.lineTo(x + 66, y + h);
    c.closePath();
  };
  // The string, out of the hole and off the corner.
  ctx.save();
  ctx.strokeStyle = th.GOLD;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + 44, y + h / 2);
  ctx.bezierCurveTo(x + 10, y + h / 2 - 40, x - 10, y - 30, x + 30, y - 46);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  shape(ctx);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, th.BLUE);
  g.addColorStop(1, th.NAVY);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  shape(ctx);
  ctx.lineWidth = 4;
  ctx.strokeStyle = th.GOLD;
  ctx.stroke();
  // The punched hole.
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(x + 44, y + h / 2, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x + 44, y + h / 2, 11, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = th.GOLD;
  ctx.stroke();
  // Name.
  const nx = x + 96;
  ctx.fillStyle = th.GOLD;
  ctx.font = disp(38);
  if (first) ctx.fillText(first, nx, y + 56);
  ctx.fillStyle = "#fff";
  fitText(ctx, last, nx, y + 136, lw, 84, 44);
  // Position and stars, on the right.
  const rx = x + w - 30;
  ctx.textAlign = "right";
  ctx.fillStyle = th.GOLD;
  ctx.font = `900 54px "Montserrat", Impact, sans-serif`;
  ctx.fillText(p.pos || "", rx, y + 74);
  ctx.textAlign = "left";
  if (p.stars) stars(ctx, p.stars, rx - (5 * 30 + 4 * 5), y + 114, 15, 5, th.GOLD, alpha("#ffffff", 0.22));
  ctx.fillStyle = alpha("#ffffff", 0.75);
  ctx.font = body(20, 800);
  ctx.textAlign = "right";
  const hs = [p.city, p.st].filter(Boolean).join(", ").toUpperCase();
  if (hs) ctx.fillText(hs, rx, y + 148);
  ctx.textAlign = "left";
}

// One video for the whole class (user, 2026-12-03 — no more offense /
// defense videos): cb.side is unset; an old side still reads as before.
function sideTag(cb) { return cb.side === "offense" ? "OFFENSE" : cb.side === "defense" ? "DEFENSE" : ""; }
const classOf = (cb) => (cb.side ? cb.players : cb.classAll || cb.players);
export const fileBase = (cb) => `${String(cb.school).replace(/[^A-Za-z0-9]+/g, "-")}-${cb.year}-Recruiting-Wrap-Up${sideTag(cb) ? `-${sideTag(cb) === "OFFENSE" ? "Offense" : "Defense"}` : ""}`;

// A cut-out photo trimmed to the player (its see-through margin dropped) —
// so every shot sizes by the player, not the file. → a canvas, or the image
// when it can't be read.
export function trimImage(img) {
  try {
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width; let y0 = c.height; let x1 = -1; let y1 = -1;
    for (let y = 0; y < c.height; y += 2) {
      for (let xx = 0; xx < c.width; xx += 2) {
        if (d[(y * c.width + xx) * 4 + 3] > 24) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    if (x1 < 0) return img;
    const out = document.createElement("canvas");
    out.width = x1 - x0 + 2;
    out.height = y1 - y0 + 2;
    out.getContext("2d").drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  } catch { return img; }
}

// ── The thumbnail: the class as a gift ──
const MONT = (sz) => `900 ${sz}px "Montserrat", Impact, sans-serif`;
// ── The thumbnail's edits (user, 2026-11-27: "all like the other ones",
// plus upload cutouts and change the player's name) — cb.thumb, kept per
// school + side in the admin:
//   pos     { x, y, s }  the player: where (drag on the preview), how big
//   layout  { [piece]: { dx, dy, s } }  each text piece moved / sized
//   text    { [key]: string }  the words (blank = the default)
//   hide    { bow, sparkles, flakes, logo, site, label }
//   outline / glow  the cutout's white sticker outline / gold glow
// drawThumb returns where each piece landed ({ k, x, y, w, h }, the player
// last) so the preview can drag them.
export const THUMB_PIECES = { school: "School", title: "Recruiting Wrap-Up", tag: "Class tag", count: "Present", site: "We-Draft.com logo", label: "Player name tag" };
export const THUMB_TEXT = [
  ["school", "School"], ["title1", "Line 1"], ["title2", "Line 2 (the ribbon)"], ["tag", "Class tag"],
];
export const DEFAULT_CUT_POS = { x: 1590, y: -70, s: 1 };
export const thumbDefaults = (cb) => ({
  school: String(cb.school || "").toUpperCase(), title1: "RECRUITING", title2: "WRAP-UP",
  tag: sideTag(cb) ? `${cb.year} CLASS · ${sideTag(cb)}` : `${cb.year} CLASS`,
  countN: String(classOf(cb)?.length || 0), count1: "SIGNEES", count2: "UNWRAPPED",
});
function silhouette(img, w, h, color, pad) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w + pad * 2);
  c.height = Math.ceil(h + pad * 2);
  const x = c.getContext("2d");
  x.drawImage(img, pad, pad, w, h);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

export function drawThumb(ctx, cb) {
  const th = cb.theme;
  const T = cb.thumb || {};
  const hide = T.hide || {};
  const D = thumbDefaults(cb);
  const word = (k) => { const v = String(T.text?.[k] ?? "").trim(); return (v || D[k]).toUpperCase(); };
  const hits = [];
  // One piece of the words: moved (dx, dy) and sized (s) about its middle.
  const piece = (k, box, fn) => {
    const L = { dx: 0, dy: 0, s: 1, ...(T.layout?.[k] || {}) };
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    ctx.save();
    ctx.translate(cx + L.dx, cy + L.dy);
    ctx.scale(L.s, L.s);
    ctx.translate(-cx, -cy);
    fn();
    ctx.restore();
    hits.push({ k, x: cx + L.dx - (box.w * L.s) / 2, y: cy + L.dy - (box.h * L.s) / 2, w: box.w * L.s, h: box.h * L.s });
  };
  ctx.clearRect(0, 0, W, H);
  // The ground: the team's color, and faint triangle facets (wrapping paper).
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, th.INK);
  bg.addColorStop(0.55, th.NAVY);
  bg.addColorStop(1, darken(th.BLUE, 0.15));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // Visible all the way across (user, 2026-12-03: "the wrapping paper … not visible at all"), a little stronger to the right.
  wrapPaper(ctx, th, { strength: 2.4, fade: (x) => 0.6 + 0.4 * Math.min(1, Math.max(0, (x - 500) / 900)) });
  // Wrapped: a band down, a band across, the bow where they cross. With a
  // player cut out (user, 2026-11-27: "fit player way bigger … fade bow into
  // background, viewable over shoulder in top right") he fills the right
  // side and the wrap sits behind him, faded, the bow peeking over his
  // shoulder at the top right.
  const cut = cb.cutout?.img ? cb.cutout : null;
  const bx = cut ? 1810 : 1400;
  const by = cut ? 150 : 455;
  const bs = cut ? 220 : 440;
  const knot = { r: cut ? 76 : 132, ring: cut ? 8 : 12, fill: th.INK, logo: cb.logoImg };
  const wrapA = cut ? 0.5 : 1; // faded into the background behind him
  if (!hide.bow && !cut) { // with a player: no ribbon or bow at all (user, 2026-12-03)
    ctx.save();
    ctx.globalAlpha = wrapA;
    if (!cut) ribbon(ctx, th.GOLD, bx, -10, bx, H + 10, 128); // with a player: no band down the right (user, 2026-12-03)
    // The cross band runs LEFT from the bow (user), behind the words — faded
    // there so they read.
    const band = document.createElement("canvas");
    band.width = W;
    band.height = H;
    const bc = band.getContext("2d");
    ribbon(bc, th.GOLD, -10, by + 40, bx + 10, by + 40, 112);
    bc.globalCompositeOperation = "destination-in";
    const bm = bc.createLinearGradient(0, 0, bx, 0);
    bm.addColorStop(0, "rgba(0,0,0,0.28)");
    bm.addColorStop(0.62, "rgba(0,0,0,0.32)");
    bm.addColorStop(0.8, "rgba(0,0,0,1)");
    bc.fillStyle = bm;
    bc.fillRect(0, 0, W, H);
    ctx.drawImage(band, 0, 0);
    if (!cut) {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 14;
      bow(ctx, th.GOLD, bx, by, bs, knot);
      ctx.restore();
    }
    // The bow (the logo crisp over the shadowed pass) — not with a player (user, 2026-12-03: no bow top right).
    if (!cut) bow(ctx, th.GOLD, bx, by, bs, knot);
    ctx.restore();
  }
  // Sparkles, straight-edged.
  if (!hide.sparkles) {
    (cut ? [[1880, 470, 18], [1040, 900, 16], [1890, 760, 14]] : [[bx - 470, 140, 26], [bx + 430, 110, 20], [bx + 470, 760, 30], [bx - 300, 860, 18], [bx + 160, 980, 14]])
      .forEach(([x, y, s0]) => sparkle(ctx, x, y, s0, alpha("#fff6d8", 0.95)));
  }
  // A few crisp snowflakes (the bow's side — never on the words, never on the logo).
  if (!hide.flakes) {
    const rs = rng(9);
    for (let i = 0, n = 0; i < 60 && n < 12; i += 1) {
      const fx = 1010 + rs() * (W - 1050);
      const fy = 30 + rs() * (H - 60);
      const fr = 10 + rs() * 18;
      const fa = 0.35 + rs() * 0.35;
      if (Math.hypot(fx - bx, fy - by) < 190) continue; // eslint-disable-line no-continue
      flake(ctx, fx, fy, fr, fa);
      n += 1;
    }
  }
  // A shade on the left for the words.
  const fade = ctx.createLinearGradient(0, 0, 1100, 0);
  fade.addColorStop(0, alpha(th.INK, 0.7));
  fade.addColorStop(1, alpha(th.INK, 0));
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 1100, H);
  // The player, over the snow, behind the words — huge (user, 2026-11-27:
  // "bigger, top of helmet can be cut out"): ~1.75× the frame's height,
  // his helmet's top off the top edge, the rest off the bottom. Moved and
  // sized in the editor (T.pos), outlined / glowing when asked.
  let playerHit = null;
  if (cut) {
    const img = cut.img;
    const P = { ...DEFAULT_CUT_POS, ...(T.pos || {}) };
    const k = Math.min((1900 * P.s) / img.height, (1350 * P.s) / img.width);
    const w0 = img.width * k;
    const h0 = img.height * k;
    ctx.save();
    ctx.translate(P.x, P.y);
    if (cut.flip) ctx.scale(-1, 1);
    const pad = 8;
    if (T.glow) {
      const sil = silhouette(img, w0, h0, th.GOLD, pad);
      ctx.save();
      ctx.shadowColor = th.GOLD;
      [90, 40].forEach((blur) => { ctx.shadowBlur = blur; ctx.drawImage(sil, -w0 / 2 - pad, -pad); });
      ctx.restore();
    }
    if (T.outline) {
      const ring = (sil, r) => { for (let i = 0; i < 24; i += 1) { const a = (i / 24) * Math.PI * 2; ctx.drawImage(sil, -w0 / 2 - pad + Math.cos(a) * r, -pad + Math.sin(a) * r); } };
      ring(silhouette(img, w0, h0, "rgba(0,10,30,0.45)", pad), 16);
      ring(silhouette(img, w0, h0, "#ffffff", pad), 12);
    }
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 60;
    ctx.shadowOffsetX = cut.flip ? 14 : -14;
    ctx.drawImage(img, -w0 / 2, 0, w0, h0);
    ctx.restore();
    ctx.restore();
    playerHit = { k: "player", x: P.x - w0 / 2, y: P.y, w: w0, h: h0 };
  }

  // The words, on the left — way bigger (user), over him where they meet.
  const tx = 80;
  const big = !!cut;
  ctx.textBaseline = "alphabetic";
  if (big) {
    // Energy without going over the top (user, 2026-11-27): the title leaning forward, WRAP-UP on a slanted gold
    // ribbon with folded ends, the school with its logo, a big gold count.
    // The school, its logo before it.
    piece("school", { x: tx, y: 40, w: 1100, h: 120 }, () => {
      let ex = tx;
      if (cb.logoImg && !hide.logo) {
        const s0 = 120;
        const k = Math.min(s0 / cb.logoImg.width, s0 / cb.logoImg.height);
        ctx.drawImage(cb.logoImg, tx, 40 + (s0 - cb.logoImg.height * k) / 2, cb.logoImg.width * k, cb.logoImg.height * k);
        ex = tx + cb.logoImg.width * k + 24;
      }
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 20;
      ctx.fillStyle = th.GOLD;
      fitText(ctx, word("school"), ex, 132, 1180 - ex, 86, 50, MONT);
      ctx.restore();
    });
    // The ribbon's size first (the tag sits under it).
    const t2 = word("title2");
    ctx.save();
    ctx.letterSpacing = "-6px";
    let ws = 290;
    ctx.font = MONT(ws);
    while (ws > 120 && ctx.measureText(t2).width > 1060) { ws -= 4; ctx.font = MONT(ws); }
    const tw0 = ctx.measureText(t2).width;
    ctx.restore();
    const x0 = tx - 60;
    const x1 = tx + tw0 + 70;
    const y0 = 412;
    const y1 = 412 + ws * 0.86;
    const ym = (y0 + y1) / 2;
    piece("title", { x: x0, y: 172, w: Math.max(1240, x1 - x0), h: y1 + 30 - 172 }, () => {
      // The title, leaning forward (sheared about y 520).
      const SK = -0.13;
      ctx.save();
      ctx.transform(1, 0, SK, 1, -SK * 520, 0);
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#fff";
      ctx.letterSpacing = "-6px";
      fitText(ctx, word("title1"), tx - 6, 372, 1180, 240, 100, MONT);
      ctx.restore();
      // WRAP-UP on a ribbon.
      ctx.letterSpacing = "-6px";
      // Folded ends (behind the band).
      tri(ctx, [[x0 + 70, y1], [x0 + 120, y1 + 30], [x0 + 120, y1]], shade(th.GOLD, 0.45));
      tri(ctx, [[x1 - 110, y0], [x1 - 60, y0 - 30], [x1 - 60, y0]], shade(th.GOLD, 0.45));
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 10;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y0);
      ctx.lineTo(x1 - 34, ym);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x0, y1);
      ctx.lineTo(x0 + 34, ym);
      ctx.closePath();
      const gb = ctx.createLinearGradient(0, y0, 0, y1);
      gb.addColorStop(0, th.GOLD);
      gb.addColorStop(1, shade(th.GOLD, 0.16));
      ctx.fillStyle = gb;
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = alpha("#ffffff", 0.25);
      ctx.fillRect(x0 + 34, y0 + 8, x1 - x0 - 68, 4);
      ctx.fillStyle = th.INK;
      ctx.font = MONT(ws);
      ctx.fillText(t2, tx + 4, ym + ws * 0.36);
      ctx.letterSpacing = "0px";
      ctx.restore();
    });
    // The class as a PRESENT (user, 2026-12-03: "make this a graphic — a present";
    // then "make it look better, the box should say '27"): a 3D box (front, side, the
    // open top glowing), a gold ribbon wrapped round it, the lid floating off tilted
    // with the bow on it, light + sparkles out of the box. Then (user): a normal bow,
    // the school's logo on the front (’27 without one), no commit count (not every
    // commit is covered), the class tag back as a white gift tag on a string. (Pieces
    // "count" = the present, "tag" = the gift tag.)
    const fw = 320; // the front face
    const fh = 214;
    const dx = 74; // the box's depth, drawn up and to the right
    const dy = 46;
    const bx = tx + 6;
    const by = 980 - fh; // the front's top edge (clear of the logo at the bottom)
    const yr = `’${String(cb.year).slice(-2)}`;
    const poly = (pts, fill) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
    const G = th.GOLD;
    const Gd = shade(G, 0.28);
    const Gdd = shade(G, 0.45);
    piece("count", { x: bx - 30, y: by - 250, w: fw + dx + 60, h: fh + 250 }, () => {
      // Shadow on the ground.
      ctx.save();
      const sg = ctx.createRadialGradient(bx + fw / 2 + 30, by + fh + 4, 10, bx + fw / 2 + 30, by + fh + 4, fw * 0.8);
      sg.addColorStop(0, "rgba(0,0,0,0.5)");
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(bx - fw * 0.4, by + fh - 30, fw * 1.8, 60);
      ctx.restore();
      // The light out of the open top: soft glow + rays fanning up.
      const ox = bx + (fw + dx) / 2;
      const oy = by - dy / 2;
      ctx.save();
      const glow = ctx.createRadialGradient(ox, oy - 30, 10, ox, oy - 30, 200);
      glow.addColorStop(0, alpha(G, 0.5));
      glow.addColorStop(1, alpha(G, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(ox - 280, oy - 320, 560, 340);
      ctx.globalCompositeOperation = "lighter";
      [-0.55, -0.28, 0, 0.26, 0.52].forEach((ang, i) => {
        const len = 200 + (i % 2) * 40;
        const w0 = 0.07 + (i % 2) * 0.03;
        const rg = ctx.createLinearGradient(ox, oy, ox + Math.sin(ang) * len, oy - Math.cos(ang) * len);
        rg.addColorStop(0, "rgba(255,255,255,0.55)");
        rg.addColorStop(0.3, alpha(G, 0.4));
        rg.addColorStop(1, alpha(G, 0));
        ctx.beginPath();
        ctx.moveTo(ox + Math.sin(ang - w0 * 0.3) * 20, oy - Math.cos(ang - w0 * 0.3) * 20);
        ctx.lineTo(ox + Math.sin(ang - w0) * len, oy - Math.cos(ang - w0) * len);
        ctx.lineTo(ox + Math.sin(ang + w0) * len, oy - Math.cos(ang + w0) * len);
        ctx.closePath();
        ctx.fillStyle = rg;
        ctx.fill();
      });
      ctx.restore();
      // The open top: the box's inside, lit.
      const top = [[bx, by], [bx + fw, by], [bx + fw + dx, by - dy], [bx + dx, by - dy]];
      poly(top, shade(th.BLUE, 0.72));
      ctx.save();
      ctx.beginPath();
      top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.clip();
      const inG = ctx.createRadialGradient(ox, oy, 4, ox, oy, fw * 0.6);
      inG.addColorStop(0, "rgba(255,255,255,0.9)");
      inG.addColorStop(0.35, alpha(G, 0.75));
      inG.addColorStop(1, alpha(G, 0));
      ctx.fillStyle = inG;
      ctx.fillRect(bx, by - dy, fw + dx, dy);
      ctx.restore();
      // The side face, then the front.
      poly([[bx + fw, by], [bx + fw + dx, by - dy], [bx + fw + dx, by + fh - dy], [bx + fw, by + fh]], shade(th.BLUE, 0.42));
      const fg = ctx.createLinearGradient(bx, by, bx + fw, by + fh);
      fg.addColorStop(0, th.BLUE);
      fg.addColorStop(1, shade(th.BLUE, 0.22));
      poly([[bx, by], [bx + fw, by], [bx + fw, by + fh], [bx, by + fh]], fg);
      // A flat facet on the front, like the wrapping paper.
      poly([[bx, by], [bx + fw * 0.46, by], [bx, by + fh * 0.58]], alpha("#ffffff", 0.07));
      // The ribbon: round the bottom of the front and the side, and up the side.
      const rb = by + fh - 64; // the band's top on the front
      const rh = 34;
      poly([[bx, rb], [bx + fw, rb], [bx + fw, rb + rh], [bx, rb + rh]], G);
      poly([[bx, rb + rh - 7], [bx + fw, rb + rh - 7], [bx + fw, rb + rh], [bx, rb + rh]], Gd);
      poly([[bx + fw, rb], [bx + fw + dx, rb - dy], [bx + fw + dx, rb - dy + rh], [bx + fw, rb + rh]], Gd);
      const sx0 = bx + fw + dx * 0.36;
      const sx1 = bx + fw + dx * 0.64;
      const sy = (x) => by - ((x - bx - fw) / dx) * dy;
      poly([[sx0, sy(sx0)], [sx1, sy(sx1)], [sx1, sy(sx1) + fh], [sx0, sy(sx0) + fh]], Gd);
      // Edges: a gold rim on the box's top edges, a thin line down the near corner.
      ctx.save();
      ctx.lineJoin = "round";
      ctx.strokeStyle = G;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + fw, by);
      ctx.lineTo(bx + fw + dx, by - dy);
      ctx.stroke();
      ctx.strokeStyle = alpha(G, 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx + fw, by);
      ctx.lineTo(bx + fw, by + fh);
      ctx.stroke();
      ctx.restore();
      // The school's logo on the front, above the ribbon (’27 without one).
      ctx.save();
      if (cb.logoImg) {
        const aw = fw - 70;
        const ah = rb - by - 36;
        const k = Math.min(aw / cb.logoImg.width, ah / cb.logoImg.height);
        const lw0 = cb.logoImg.width * k;
        const lh0 = cb.logoImg.height * k;
        ctx.shadowColor = "rgba(0,0,0,0.45)";
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 5;
        ctx.drawImage(cb.logoImg, bx + (fw - lw0) / 2, by + 18 + (ah - lh0) / 2, lw0, lh0);
        ctx.restore();
      } else {
      let ys = 150;
      ctx.font = MONT(ys);
      while (ys > 60 && ctx.measureText(yr).width > fw - 80) { ys -= 6; ctx.font = MONT(ys); }
      ctx.textAlign = "center";
      ctx.letterSpacing = "-4px";
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = "#fff";
      ctx.fillText(yr, bx + fw / 2, rb - 26);
      ctx.restore();
      }
      // The lid, floating off: a slab (front + side + top), tilted, with the bow.
      ctx.save();
      ctx.translate(bx - 30, by - 62);
      ctx.rotate(-0.13);
      const lw = fw + 24;
      const lh = 44;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 14;
      poly([[0, 0], [lw, 0], [lw, lh], [0, lh]], th.BLUE);
      ctx.restore();
      poly([[0, 0], [lw, 0], [lw + dx, -dy], [dx, -dy]], shade(th.BLUE, 0.12));
      poly([[lw, 0], [lw + dx, -dy], [lw + dx, lh - dy], [lw, lh]], shade(th.BLUE, 0.42));
      poly([[0, 0], [lw, 0], [lw, lh], [0, lh]], th.BLUE);
      // The ribbon over the lid: across the top (front to back) and down its front + side.
      const lx0 = lw * 0.46;
      const lx1 = lx0 + 40;
      poly([[lx0, 0], [lx1, 0], [lx1 + dx, -dy], [lx0 + dx, -dy]], G);
      poly([[lx0, 0], [lx1, 0], [lx1, lh], [lx0, lh]], Gd);
      poly([[lw, lh * 0.32], [lw + dx, lh * 0.32 - dy], [lw + dx, lh * 0.32 - dy + 18], [lw, lh * 0.32 + 18]], Gdd);
      ctx.strokeStyle = G;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(lw, 0);
      ctx.lineTo(lw + dx, -dy);
      ctx.stroke();
      // The bow, sitting on the middle of the lid's top.
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 5;
      classicBow(ctx, G, lx0 + 20 + dx / 2, -dy / 2 - 2, 78);
      ctx.restore();
      ctx.restore();
      // Sparkles round the box.
      [[bx - 34, by - 150, 16], [bx + fw + dx + 10, by - 170, 22], [bx + fw + 30, by - 60, 11], [bx + 40, by - 220, 10], [bx + fw / 2 + 60, by - 250, 13]].forEach(([x, y, r]) => sparkle(ctx, x, y, r, "#fff"));
    });
    // The class tag: a white gift tag on a gold string from the box's top corner —
    // bigger, the words stacked (user, 2026-12-03): "2027" over "CLASS".
    const tagWords = word("tag").split(/\s+/).filter(Boolean);
    const tagLines = tagWords.length > 1 ? [tagWords.slice(0, -1).join(" "), tagWords[tagWords.length - 1]] : tagWords;
    const tfs = 66;
    ctx.font = MONT(tfs);
    const tgw = Math.max(...tagLines.map((l) => ctx.measureText(l).width), 60) + 108;
    const tgh = tagLines.length > 1 ? 168 : 100;
    const tgx = bx + fw + dx + 46;
    const tgy = by - 40;
    piece("tag", { x: tgx - 30, y: tgy - 50, w: tgw + 30, h: tgh + 60 }, () => {
      ctx.save();
      ctx.strokeStyle = G;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bx + fw + dx - 4, by - dy + 14);
      ctx.bezierCurveTo(tgx - 30, tgy - 30, tgx - 10, tgy + tgh / 2 + 20, tgx + 32, tgy + tgh / 2);
      ctx.stroke();
      ctx.translate(tgx, tgy + tgh / 2);
      ctx.rotate(0.05);
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = 20;
      ctx.shadowOffsetY = 7;
      ctx.beginPath();
      ctx.moveTo(0, -tgh / 2 + 34);
      ctx.lineTo(34, -tgh / 2);
      ctx.lineTo(tgw, -tgh / 2);
      ctx.lineTo(tgw, tgh / 2);
      ctx.lineTo(34, tgh / 2);
      ctx.lineTo(0, tgh / 2 - 34);
      ctx.closePath();
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.beginPath();
      ctx.arc(32, 0, 11, 0, Math.PI * 2);
      ctx.fillStyle = th.INK;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = G;
      ctx.stroke();
      ctx.fillStyle = th.INK;
      ctx.font = MONT(tfs);
      const lx = 70;
      if (tagLines.length > 1) {
        ctx.fillText(tagLines[0], lx, -8);
        ctx.fillText(tagLines[1], lx, tfs - 4);
      } else ctx.fillText(tagLines[0] || "", lx, tfs * 0.36);
      ctx.restore();
    });
  } else {
    piece("school", { x: tx, y: 175, w: 880, h: 70 }, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = th.GOLD;
      fitText(ctx, word("school"), tx + 4, 230, 880, 58, 30, MONT);
      ctx.restore();
    });
    piece("title", { x: tx, y: 250, w: 880, h: 360 }, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#fff";
      ctx.letterSpacing = "-4px";
      fitText(ctx, word("title1"), tx - 6, 400, 880, 168, 100, MONT);
      ctx.fillStyle = th.GOLD;
      fitText(ctx, word("title2"), tx - 8, 590, 880, 210, 120, MONT);
      ctx.letterSpacing = "0px";
      ctx.restore();
    });
    // The tag: 2027 CLASS · DEFENSE.
    const ty = 640;
    ctx.font = MONT(52);
    const tag = word("tag");
    const tw = ctx.measureText(tag).width + 70;
    const th0 = 92;
    piece("tag", { x: tx, y: ty, w: tw, h: th0 }, () => {
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + tw, ty);
      ctx.lineTo(tx + tw - 22, ty + th0);
      ctx.lineTo(tx, ty + th0);
      ctx.closePath();
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.fillStyle = th.INK;
      ctx.font = MONT(52);
      ctx.fillText(tag, tx + 35, ty + th0 * 0.71);
    });
    // (no commit count — not every commit is covered; user, 2026-12-03)
  }
  if (cb.siteLogo && !hide.site) {
    const img = cb.siteLogo;
    const lh = big ? 58 : 84; // smaller with a player (user)
    const k = lh / img.height;
    const ly = H - (big ? 22 : 56) - lh; // with a player: right at the bottom
    piece("site", { x: tx, y: ly, w: img.width * k, h: lh }, () => ctx.drawImage(img, tx, ly, img.width * k, lh));
  }
  // Who's pictured: a small label, bottom right (user, 2026-11-27).
  if (cut?.label && !hide.label) {
    ctx.font = body(36, 800);
    const t = String(cut.label).toUpperCase();
    const w0 = ctx.measureText(t).width + 52;
    const lh = 60;
    const lx = W - 36 - w0;
    const ly = H - 36 - lh;
    piece("label", { x: lx, y: ly, w: w0, h: lh }, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = 16;
      ctx.fillStyle = alpha(th.INK, 0.85);
      ctx.fillRect(lx, ly, w0, lh);
      ctx.restore();
      ctx.fillStyle = th.GOLD;
      ctx.fillRect(lx, ly, 8, lh);
      ctx.fillStyle = "#fff";
      ctx.font = body(36, 800);
      ctx.fillText(t, lx + 28, ly + 43);
    });
  }
  if (playerHit) hits.push(playerHit);
  return hits;
}
