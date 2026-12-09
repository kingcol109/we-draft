// src/utils/video/progressBar.js
//
// The videos' progress bar (user, 2026-12-01) — Game Review first, then
// Draft / Portal Breakdowns, Draft Reactions and Recruiting Wrap-Ups. Drawn
// over the frame every moment along the bottom (film-window width + panel):
//
//   left        a plate with the section on, its icon + name written out; a
//               new section slides in over the last one (REACH_S)
//   the bar     a game-style meter: a dark inset track, the fill in the
//               accent (glossy, diagonal stripes sliding along, a soft edge),
//               a notch at each chapter
//   milestones  a badge a chapter ON the bar at its start: reached = accent,
//               on now = bigger, ahead = dark with an accent ring. Reaching
//               one lights it up (pop, flash, a ring going out).
//   featured    the ONE section the video sells (user: "we are always going
//               to try to sell one specific section … in general it will be
//               the last one but user should be able to pick"): its stretch
//               of the track is tinted with a slow shimmer (you see it
//               coming), its badge is bigger with a pulsing second ring and
//               a crown over it; reaching it bursts sparkles, and the plate
//               wears a crown + a double rim while it's on.
//
// Icons (icons[id]): "vec:<name>" a drawn icon (VEC_ICONS — no emoji), "img:<url>"
// a logo on a white disc (images[url] loaded — data URLs, so exports stay
// clean), "scratch:<cover url>|<under url>" a scratch-off spot (full bleed): the
// cover until the playhead reaches the chapter, scratched away as it does, the
// under image after (Draft Lottery), anything else written as is (an emoji,
// "QB", "3"). None: the chapter's number.
export const REACH_S = 1.0;
const FEATURE_REACH_S = 1.6;
const W = 1920;
const DISP = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const EMOJI = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
const disp = (s) => `${s}px ${DISP}`;
export const BAR = { x: 36, plateW: 400, barX: 470, barW: 1414, cy: 1016, barH: 30 };

// ── Colour helpers ──
const norm = (h) => { const s = String(h || "#000000").replace("#", "").trim(); return `#${s.length === 3 ? s.split("").map((c) => c + c).join("") : s.padEnd(6, "0").slice(0, 6)}`; };
const rgbOf = (h) => { const n = parseInt(norm(h).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const alpha = (h, a) => { const [r, g, b] = rgbOf(h); return `rgba(${r},${g},${b},${a})`; };
const lum = (h) => rgbOf(h).map((v) => v / 255).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const darken = (h, k) => `#${rgbOf(h).map((v) => Math.round(v * (1 - k)).toString(16).padStart(2, "0")).join("")}`;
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
function fit(ctx, text, x, y, maxW, max, min = 12) {
  let size = max;
  ctx.font = disp(size);
  while (size > min && ctx.measureText(text).width > maxW) { size -= 1; ctx.font = disp(size); }
  ctx.fillText(text, x, y);
  return size;
}
const ease = (k) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

// ── The drawn icons (no emoji) ──
export const VEC_ICONS = [
  ["up", "Strength"], ["down", "Weakness"], ["check", "Check"], ["cross", "Cross"], ["star", "Star"], ["crown", "Crown"],
  ["play", "Play"], ["person", "Player"], ["people", "Community"], ["chart", "Stats"], ["target", "Target"],
  ["flag", "Flag"], ["film", "Film"], ["football", "Football"], ["pin", "Map pin"], ["hash", "Numbers"],
];
function path(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
/** A drawn icon centered on (cx, cy), fitting a circle of radius r. */
export function drawVec(ctx, name, cx, cy, r, color) {
  const s = r * 0.62; // the glyph's half size
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const lw = Math.max(2, r * 0.16);
  ctx.lineWidth = lw;
  switch (name) {
    case "up": path(ctx, [[cx, cy - s], [cx + s * 0.9, cy + s * 0.05], [cx + s * 0.34, cy + s * 0.05], [cx + s * 0.34, cy + s], [cx - s * 0.34, cy + s], [cx - s * 0.34, cy + s * 0.05], [cx - s * 0.9, cy + s * 0.05]]); ctx.fill(); break;
    case "down": path(ctx, [[cx, cy + s], [cx + s * 0.9, cy - s * 0.05], [cx + s * 0.34, cy - s * 0.05], [cx + s * 0.34, cy - s], [cx - s * 0.34, cy - s], [cx - s * 0.34, cy - s * 0.05], [cx - s * 0.9, cy - s * 0.05]]); ctx.fill(); break;
    case "check": ctx.lineWidth = lw * 1.4; ctx.beginPath(); ctx.moveTo(cx - s * 0.8, cy + s * 0.05); ctx.lineTo(cx - s * 0.2, cy + s * 0.65); ctx.lineTo(cx + s * 0.85, cy - s * 0.6); ctx.stroke(); break;
    case "cross": ctx.lineWidth = lw * 1.4; ctx.beginPath(); ctx.moveTo(cx - s * 0.65, cy - s * 0.65); ctx.lineTo(cx + s * 0.65, cy + s * 0.65); ctx.moveTo(cx + s * 0.65, cy - s * 0.65); ctx.lineTo(cx - s * 0.65, cy + s * 0.65); ctx.stroke(); break;
    case "star": {
      const pts = [];
      for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rad = i % 2 ? s * 0.45 : s * 1.05; pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad + s * 0.06]); }
      path(ctx, pts); ctx.fill(); break;
    }
    case "crown": path(ctx, [[cx - s, cy + s * 0.65], [cx - s, cy - s * 0.45], [cx - s * 0.45, cy + s * 0.05], [cx, cy - s * 0.75], [cx + s * 0.45, cy + s * 0.05], [cx + s, cy - s * 0.45], [cx + s, cy + s * 0.65]]); ctx.fill(); break;
    case "play": path(ctx, [[cx - s * 0.55, cy - s * 0.8], [cx + s * 0.85, cy], [cx - s * 0.55, cy + s * 0.8]]); ctx.fill(); break;
    case "person":
      ctx.beginPath(); ctx.arc(cx, cy - s * 0.38, s * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.75, s * 0.8, s * 0.55, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); break;
    case "people":
      [[-0.42, 0.8], [0.42, 0.8]].forEach(([dx, k]) => {
        ctx.beginPath(); ctx.arc(cx + dx * s, cy - s * 0.32, s * 0.3 * k, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(cx + dx * s, cy + s * 0.7, s * 0.5, s * 0.5, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
      }); break;
    case "chart": [[-0.7, 0.45], [-0.12, 0.95], [0.46, 1.45]].forEach(([dx, h]) => { ctx.fillRect(cx + dx * s, cy + s * 0.8 - h * s, s * 0.42, h * s); }); break;
    case "target":
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.9, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.48, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.14, 0, Math.PI * 2); ctx.fill(); break;
    case "flag":
      ctx.fillRect(cx - s * 0.7, cy - s * 0.9, lw, s * 1.8);
      path(ctx, [[cx - s * 0.6, cy - s * 0.9], [cx + s * 0.85, cy - s * 0.55], [cx - s * 0.6, cy - s * 0.15]]); ctx.fill(); break;
    case "film":
      rr(ctx, cx - s * 0.95, cy - s * 0.7, s * 1.9, s * 1.4, s * 0.18); ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      for (let i = 0; i < 4; i += 1) { ctx.fillRect(cx - s * 0.8 + i * s * 0.45, cy - s * 0.6, s * 0.2, s * 0.22); ctx.fillRect(cx - s * 0.8 + i * s * 0.45, cy + s * 0.38, s * 0.2, s * 0.22); }
      break;
    case "football":
      ctx.beginPath(); ctx.ellipse(cx, cy, s * 0.98, s * 0.6, -Math.PI / 5, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-Math.PI / 5); ctx.strokeStyle = "rgba(0,0,0,0.5)"; ctx.lineWidth = Math.max(1.5, r * 0.08);
      ctx.beginPath(); ctx.moveTo(-s * 0.35, 0); ctx.lineTo(s * 0.35, 0);
      [-0.2, 0, 0.2].forEach((k) => { ctx.moveTo(k * s, -s * 0.14); ctx.lineTo(k * s, s * 0.14); });
      ctx.stroke(); ctx.restore(); break;
    case "pin":
      ctx.beginPath(); ctx.arc(cx, cy - s * 0.25, s * 0.62, Math.PI, 0); ctx.lineTo(cx, cy + s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.beginPath(); ctx.arc(cx, cy - s * 0.25, s * 0.24, 0, Math.PI * 2); ctx.fill(); break;
    case "hash":
      ctx.lineWidth = lw * 1.1; ctx.beginPath();
      ctx.moveTo(cx - s * 0.3, cy - s * 0.85); ctx.lineTo(cx - s * 0.45, cy + s * 0.85);
      ctx.moveTo(cx + s * 0.4, cy - s * 0.85); ctx.lineTo(cx + s * 0.25, cy + s * 0.85);
      ctx.moveTo(cx - s * 0.85, cy - s * 0.3); ctx.lineTo(cx + s * 0.85, cy - s * 0.3);
      ctx.moveTo(cx - s * 0.85, cy + s * 0.32); ctx.lineTo(cx + s * 0.85, cy + s * 0.32);
      ctx.stroke(); break;
    default: break;
  }
  ctx.restore();
}

const imgOk = (im) => im && (im.naturalWidth || im.width);
// The scratch path over a spot (unit coords, -1…1): three strokes back and forth.
const ZIG = [[-1.2, -0.62], [1.2, -0.45], [-1.2, 0.05], [1.2, 0.2], [-1.2, 0.68], [1.2, 0.8]];
let scratchBuf = null;
function drawScratchBadge(ctx, cx, cy, r, s, ring, ringW, images, reveal) {
  const [coverUrl, underUrl] = s.slice(8).split("|");
  const cover = images[coverUrl];
  const under = images[underUrl];
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#c9ced6";
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  if (reveal > 0 && imgOk(under)) ctx.drawImage(under, cx - r, cy - r, r * 2, r * 2);
  if (reveal < 1 && imgOk(cover)) {
    if (reveal <= 0) ctx.drawImage(cover, cx - r, cy - r, r * 2, r * 2);
    else {
      // The cover with the scratch so far cut out of it.
      const z = Math.ceil(r * 4);
      if (!scratchBuf) scratchBuf = document.createElement("canvas");
      if (scratchBuf.width !== z) { scratchBuf.width = z; scratchBuf.height = z; }
      const b = scratchBuf.getContext("2d");
      b.globalCompositeOperation = "source-over";
      b.clearRect(0, 0, z, z);
      b.drawImage(cover, 0, 0, z, z);
      b.globalCompositeOperation = "destination-out";
      b.lineCap = "round";
      b.lineJoin = "round";
      b.lineWidth = z * 0.3;
      const pt = ([u, v]) => [z / 2 + (u * z) / 2, z / 2 + (v * z) / 2];
      const legs = ZIG.slice(1).map((q, i) => [ZIG[i], q]);
      const lens = legs.map(([a, c]) => Math.hypot(c[0] - a[0], c[1] - a[1]));
      let left = reveal * lens.reduce((x, y) => x + y, 0);
      b.beginPath();
      b.moveTo(...pt(ZIG[0]));
      legs.forEach(([a, c], i) => {
        if (left <= 0) return;
        const k = Math.min(1, left / lens[i]);
        left -= lens[i];
        b.lineTo(...pt([a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k]));
      });
      b.stroke();
      b.globalCompositeOperation = "source-over";
      ctx.drawImage(scratchBuf, cx - r, cy - r, r * 2, r * 2);
    }
  }
  ctx.restore();
  if (ring) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = ringW;
    ctx.strokeStyle = ring;
    ctx.stroke();
  }
}

/** A badge: a disc (fill, ring) with its icon. spec: "vec:…" | "img:…" | "scratch:…" | text.
 *  reveal (scratch spots): 0 covered … 1 scratched clean. */
export function drawBadge(ctx, cx, cy, r, spec, { fill, ring = null, ringW = 3, color = "#ffffff", images = {}, reveal = 1 } = {}) {
  const s = String(spec || "");
  if (s.startsWith("scratch:")) { drawScratchBadge(ctx, cx, cy, r, s, ring, ringW, images, Math.max(0, Math.min(1, reveal))); return; }
  const isImg = s.startsWith("img:");
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = isImg ? "#ffffff" : fill;
  ctx.fill();
  if (ring) { ctx.lineWidth = ringW; ctx.strokeStyle = ring; ctx.stroke(); }
  if (isImg) {
    const im = images[s.slice(4)];
    if (im && (im.naturalWidth || im.width)) {
      const iw = im.naturalWidth || im.width;
      const ih = im.naturalHeight || im.height;
      const k = Math.min((r * 1.42) / iw, (r * 1.42) / ih);
      ctx.drawImage(im, cx - (iw * k) / 2, cy - (ih * k) / 2, iw * k, ih * k);
    }
    return;
  }
  if (s.startsWith("vec:")) { drawVec(ctx, s.slice(4), cx, cy, r, color); return; }
  const pic = /\p{Extended_Pictographic}/u.test(s);
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = pic ? `${Math.round(r * 1.05)}px ${EMOJI}` : disp(Math.round(r * (s.length > 2 ? 0.8 : 1.15)));
  ctx.fillText(s.slice(0, 4), cx, cy + (pic ? 1 : 2));
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}
/** The logos the icons need loaded (images[url]). */
export const iconImageUrls = (icons) => [...new Set(Object.values(icons || {}).flatMap((s) => {
  const v = String(s || "");
  if (v.startsWith("img:")) return [v.slice(4)];
  if (v.startsWith("scratch:")) return v.slice(8).split("|").filter(Boolean);
  return [];
}))];

// A sparkle (four points).
function sparkle(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fillStyle = color;
  ctx.fill();
}

/** The bar. accent / dark: the frame's accent and its dark color.
 *  chapters [{ t, id, label }]; icons { id: spec }; featured: a chapter id (or null). */
export function drawProgressBar(ctx, { accent, dark, t = 0, total = 0, chapters = [], icons = {}, featured = null, images = {} }) {
  const GOLD = accent;
  const NAVY = dark;
  const light = lum(GOLD) > 0.6;
  const ink = light ? NAVY : "#ffffff";
  const { x, plateW, barX, barW, cy, barH } = BAR;
  const T = Math.max(0.001, total);
  const p = Math.min(1, Math.max(0, t / T));
  const px = (s) => barX + (Math.min(T, Math.max(0, s)) / T) * barW;
  const list = chapters.length ? chapters : [{ t: 0, id: "_all", label: "" }];
  const multi = chapters.length > 1;
  let cur = 0;
  list.forEach((c, i) => { if (c.t <= t + 1e-6) cur = i; });
  const fi = multi && featured ? list.findIndex((c) => c.id === featured) : -1;
  const onFeature = fi >= 0 && cur === fi;
  const top = cy - barH / 2;
  const iconOf = (i) => (multi ? (icons[list[i].id] || String(i + 1)) : "");
  const since = cur > 0 ? t - list[cur].t : Infinity;
  const reachS = onFeature ? FEATURE_REACH_S : REACH_S;
  const go = since < reachS ? Math.max(0, since) / reachS : 1; // 0 → 1 as a section comes in
  ctx.save();

  // A soft shade behind it all (the frame's ground shows through).
  rr(ctx, 22, 966, W - 44, 100, 26);
  ctx.fillStyle = alpha("#000000", 0.28);
  ctx.fill();

  // ── The plate: the section on, written out ──
  const plH = 58;
  rr(ctx, x, cy - plH / 2, plateW, plH, plH / 2);
  ctx.fillStyle = GOLD;
  ctx.fill();
  if (onFeature) {
    // The featured section: a double rim (white, then the accent outside it).
    rr(ctx, x - 5, cy - plH / 2 - 5, plateW + 10, plH + 10, plH / 2 + 5);
    ctx.lineWidth = 3;
    ctx.strokeStyle = GOLD;
    ctx.stroke();
  }
  rr(ctx, x, cy - plH / 2, plateW, plH, plH / 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  const crownW = onFeature ? 40 : 0;
  const nameRow = (i, dy, a) => {
    if (a <= 0 || i < 0) return;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.translate(0, dy);
    let lx = x + 22;
    const ic = iconOf(i);
    if (ic) { drawBadge(ctx, x + plH / 2 + 2, cy, plH / 2 - 8, ic, { fill: alpha(NAVY, 0.9), images }); lx = x + plH + 10; }
    ctx.fillStyle = ink;
    fit(ctx, String(list[i].label || "").toUpperCase(), lx, cy + 15, x + plateW - 22 - crownW - lx, 44, 18);
    ctx.restore();
  };
  ctx.save();
  rr(ctx, x, cy - plH / 2, plateW, plH, plH / 2);
  ctx.clip();
  if (go < 1) {
    const out = ease(go / 0.45);
    const inn = ease((go - 0.2) / 0.55);
    nameRow(cur - 1, -out * plH * 0.9, 1 - out);
    nameRow(cur, (1 - inn) * plH * 0.9, inn);
    const sx = x - 120 + (plateW + 240) * ease(go / 0.8);
    const sg = ctx.createLinearGradient(sx - 90, 0, sx + 90, 0);
    const pk = 0.35 * Math.sin(Math.PI * Math.min(1, go / 0.8));
    sg.addColorStop(0, alpha("#ffffff", 0));
    sg.addColorStop(0.5, alpha("#ffffff", pk));
    sg.addColorStop(1, alpha("#ffffff", 0));
    ctx.fillStyle = sg;
    ctx.fillRect(x, cy - plH / 2, plateW, plH);
  } else nameRow(cur, 0, 1);
  if (onFeature) {
    ctx.globalAlpha = ease((go - 0.3) / 0.4);
    drawVec(ctx, "crown", x + plateW - 30, cy - 1, 17, ink);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // ── The track ──
  rr(ctx, barX, top, barW, barH, barH / 2);
  ctx.fillStyle = alpha("#000000", 0.45);
  ctx.fill();
  ctx.save();
  rr(ctx, barX, top, barW, barH, barH / 2);
  ctx.clip();
  const inset = ctx.createLinearGradient(0, top, 0, top + barH);
  inset.addColorStop(0, alpha("#000000", 0.35));
  inset.addColorStop(0.4, alpha("#000000", 0));
  ctx.fillStyle = inset;
  ctx.fillRect(barX, top, barW, barH);
  // The featured stretch, ahead: tinted, a slow shimmer passing through it.
  if (fi >= 0) {
    const fa = px(list[fi].t);
    const fb = px(list[fi + 1]?.t ?? T);
    ctx.fillStyle = alpha(GOLD, 0.16);
    ctx.fillRect(fa, top, fb - fa, barH);
    const ph = ((t % 3.2) / 3.2);
    const sx = fa - 120 + (fb - fa + 240) * ph;
    const sh = ctx.createLinearGradient(sx - 80, 0, sx + 80, 0);
    sh.addColorStop(0, alpha(GOLD, 0));
    sh.addColorStop(0.5, alpha(GOLD, 0.22));
    sh.addColorStop(1, alpha(GOLD, 0));
    ctx.fillStyle = sh;
    ctx.fillRect(fa, top, fb - fa, barH);
  }
  // The fill.
  const fx = barX + p * barW;
  if (fx > barX + 1) {
    rr(ctx, barX, top, Math.max(barH, fx - barX), barH, barH / 2);
    const fg = ctx.createLinearGradient(0, top, 0, top + barH);
    fg.addColorStop(0, GOLD);
    fg.addColorStop(1, darken(GOLD, light ? 0.22 : 0.3));
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.save();
    rr(ctx, barX, top, Math.max(barH, fx - barX), barH, barH / 2);
    ctx.clip();
    ctx.fillStyle = light ? alpha(NAVY, 0.07) : alpha("#ffffff", 0.1);
    const step = 34;
    const off = (t * 40) % step;
    for (let sx = barX - barH * 2 + off; sx < fx + barH; sx += step) {
      ctx.beginPath();
      ctx.moveTo(sx, top + barH);
      ctx.lineTo(sx + 14, top + barH);
      ctx.lineTo(sx + 14 + barH, top);
      ctx.lineTo(sx + barH, top);
      ctx.closePath();
      ctx.fill();
    }
    const gl = ctx.createLinearGradient(0, top, 0, top + barH * 0.5);
    gl.addColorStop(0, alpha("#ffffff", 0.22));
    gl.addColorStop(1, alpha("#ffffff", 0));
    ctx.fillStyle = gl;
    ctx.fillRect(barX, top + 3, fx - barX, barH * 0.45);
    ctx.restore();
    const eg = ctx.createRadialGradient(fx, cy, 0, fx, cy, barH * 0.8);
    eg.addColorStop(0, alpha("#ffffff", 0.3));
    eg.addColorStop(1, alpha("#ffffff", 0));
    ctx.fillStyle = eg;
    ctx.fillRect(fx - barH * 0.8, top, barH * 1.6, barH);
  }
  list.forEach((c, i) => {
    if (!i) return;
    ctx.fillStyle = alpha("#000000", 0.45);
    ctx.fillRect(px(c.t) - 2, top, 4, barH);
  });
  ctx.restore();
  rr(ctx, barX, top, barW, barH, barH / 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  // ── The milestones ──
  if (multi) {
    // Ahead ones first, then the reached, then the one on (it's drawn on top).
    const order = list.map((c, i) => i).sort((a, b) => (a === cur) - (b === cur));
    order.forEach((i) => {
      const c = list[i];
      const bx = i ? Math.min(barX + barW - 26, px(c.t)) : barX + 22;
      const ic = iconOf(i);
      const feat = i === fi;
      const base = feat ? 25 : 21;
      if (feat && i > cur) {
        // The featured one, still ahead: a second ring breathing, a crown over it.
        const br = 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / 2.2);
        ctx.beginPath();
        ctx.arc(bx, cy, base + 7, 0, Math.PI * 2);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = alpha(GOLD, 0.35 + 0.35 * br);
        ctx.stroke();
      }
      if (i === cur) {
        const flash = go < 1 ? Math.sin(Math.PI * Math.min(1, go / 0.6)) : 0;
        const big = base + 6;
        const pop = go < 1 ? (go < 0.3 ? base + (big + 4 - base) * ease(go / 0.3) : big + 4 - 4 * ease((go - 0.3) / 0.4)) : big;
        const gg = ctx.createRadialGradient(bx, cy, 24, bx, cy, 36 + 14 * flash);
        gg.addColorStop(0, alpha(light ? "#ffffff" : GOLD, 0.25 + 0.3 * flash));
        gg.addColorStop(1, alpha(light ? "#ffffff" : GOLD, 0));
        ctx.fillStyle = gg;
        ctx.fillRect(bx - 52, cy - 52, 104, 104);
        if (go < 1) {
          ctx.beginPath();
          ctx.arc(bx, cy, big + 34 * ease(go), 0, Math.PI * 2);
          ctx.lineWidth = 3;
          ctx.strokeStyle = alpha("#ffffff", 0.6 * (1 - go));
          ctx.stroke();
        }
        if (feat) {
          ctx.beginPath();
          ctx.arc(bx, cy, pop + 7, 0, Math.PI * 2);
          ctx.lineWidth = 3;
          ctx.strokeStyle = GOLD;
          ctx.stroke();
          // Reaching the featured one: sparkles burst out.
          if (go < 1) {
            for (let k = 0; k < 10; k += 1) {
              const a = (k / 10) * Math.PI * 2 + 0.3;
              const d = big + 10 + 70 * ease(go);
              sparkle(ctx, bx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.45, (k % 2 ? 6 : 9) * (1 - go * 0.7), alpha(k % 2 ? "#ffffff" : GOLD, 1 - go));
            }
          }
        }
        drawBadge(ctx, bx, cy, pop, ic, { fill: GOLD, ring: "#ffffff", ringW: 4, color: ink, images, reveal: go });
        if (flash > 0) {
          ctx.beginPath();
          ctx.arc(bx, cy, pop, 0, Math.PI * 2);
          ctx.fillStyle = alpha("#ffffff", 0.45 * flash);
          ctx.fill();
        }
      } else if (i < cur) drawBadge(ctx, bx, cy, base, ic, { fill: GOLD, ring: "#ffffff", color: ink, images });
      else drawBadge(ctx, bx, cy, base, ic, { fill: NAVY, ring: GOLD, color: "#ffffff", images, reveal: 0 });
      // The crown over the featured badge (whatever its state).
      if (feat) drawVec(ctx, "crown", bx, cy - (i === cur ? base + 6 : base) - 15, 14, GOLD);
    });
  }
  ctx.restore();
}

/** The featured section by default: the one named (when it's there), else the last. */
export const defaultFeatured = (chapters, prefer = []) => (prefer.find((id) => chapters.some((c) => c.id === id)) || chapters[chapters.length - 1]?.id || null);
