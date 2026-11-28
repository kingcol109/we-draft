// src/utils/youtube/portalthumb.js
//
// The Transfer Portal YouTube thumbnail (Admin → Videos → Graphics →
// Thumbnail, template "Transfer Portal"), 1920×1080, plain data in, SVG out
// — the Instagram portal posts' two looks (utils/instagram/transfer.js) laid
// out for YouTube:
//   portal    he's entered: black, rings of gold and his school's color
//             swirling round him on the right, hazard tape across the top,
//             ENTERED THE / TRANSFER PORTAL down the left, his name, and his
//             school's logo driving at an empty "?" slot.
//   transfer  he's picked (user, 2026-11-27): the graphic tells the story,
//             no words like "transferring to". Mirrored: HIM on the left
//             (input.flip mirrors him — off by default: it mirrors numbers), the OLD
//             school's logo big and faded into the top-left of the ground, a
//             faint wash of its color down his side; a trail of chevrons runs right from it, behind him, into
//             the new school's logo + name. One column right of him (X0): the
//             new school, his name under it (first name in its second color,
//             LAST NAME white, a slanted bar exactly under it), the We-Draft
//             logo; everything but the box in the new school's color.
// The words stay on the left, clear of him. Bebas Neue (bundled — env.fontCss
// embeds it; env.measure(text, size) measures in it).
//
// Every element can be moved, sized and spaced, as Game Review's
// (gamereview.js): input.layout = { kicker, headline, name, schools, logo:
// { dx, dy, scale, spacing, lh } }; the photo has its own adjust.
// portalThumbBoxes gives each element's box, for clicking it on the preview.
import { kit, IG_FONT } from "../instagram/posts.js";

const { GOLD, esc, r1 } = kit;

export const PT_W = 1920;
export const PT_H = 1080;
export const PT_ELEMENTS = ["kicker", "headline", "name", "schools", "oldLogo", "logo", "photo"];
export const PT_LABELS = { kicker: "Kicker", headline: "Headline", name: "Name", schools: "Schools", oldLogo: "Old school logo", logo: "We-Draft logo", photo: "Player" };
export const PT_KINDS = { portal: "Entered the portal", transfer: "Transferred" };
const VOID = "#05070c";
const WHITE = "#ffffff";

const hex = (v, fb) => (/^#?[0-9a-f]{6}$/i.test(String(v || "").trim()) ? `#${String(v).trim().replace("#", "").toLowerCase()}` : fb);
const shade = (h, f) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * f))).toString(16).padStart(2, "0")).join("")}`;
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const clamp = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb; };
const lay = (input, k) => {
  const l = input.layout?.[k] || {};
  return { dx: Number(l.dx) || 0, dy: Number(l.dy) || 0, scale: clamp(l.scale, 0.2, 4, 1), spacing: clamp(l.spacing, -40, 120, 0), lh: clamp(l.lh, 0.5, 2, 1) };
};
const lines = (s) => String(s || "").toUpperCase().split(/\n/).map((x) => x.trim()).filter(Boolean);
const widthOf = (env, t, size, spacing) => env.measure(String(t), size) + spacing * Math.max(0, String(t).length - 1);
const fitTo = (env, t, max, maxW, spacing) => { const w = widthOf(env, t, max, spacing); return w <= maxW ? max : Math.max(40, (max * maxW) / Math.max(1, w)); };
const txt = (x, y, value, size, fill, spacing, extra = "") => `<text x="${r1(x)}" y="${r1(y)}" font-family="${IG_FONT}" font-size="${r1(size)}" fill="${fill}"${spacing ? ` letter-spacing="${r1(spacing)}"` : ""}${extra}>${esc(value)}</text>`;

// The text column: left, clear of him.
const L = 72;
const COL = 1000;

// The defaults for a kind: { kicker, headline }.
export function portalDefaults(kind, toName = "") {
  return kind === "transfer"
    ? { kicker: "", headline: toName || "His new school" }
    : { kicker: "Entered the", headline: "Transfer\nPortal" };
}

// Where everything goes: { kicker, headline, name, schools, logo, photo: { ..., box } }.
export function portalThumbLayout(input, env) {
  if (input.kind === "transfer") return transferLayout(input, env);
  const out = {};
  let y = 120;
  const k = lay(input, "kicker");
  const kick = String(input.kicker || "").toUpperCase().trim();
  const ks = fitTo(env, kick, 96, COL, 4 + k.spacing) * k.scale;
  const kx = L + k.dx;
  out.kicker = { text: kick, x: kx, base: y + ks * 0.82 + k.dy, size: ks, spacing: 4 + k.spacing, box: kick ? [kx, y + k.dy, widthOf(env, kick, ks, 4 + k.spacing), ks * 0.86] : [kx, y, 0, 0] };
  if (kick) y += ks * 0.9 + 6;

  const h = lay(input, "headline");
  const hl = lines(input.headline);
  // As big as fits its width and the room left above the name, the schools and the logo.
  const name0 = `${input.first || ""} ${input.last || ""}`.trim();
  const below = (name0 ? 112 * 0.9 + 34 : 0) + 168 + 30 + 150;
  const room = PT_H - 44 - below - y - 28;
  const tall = hl.length ? room / (0.86 + 0.88 * (hl.length - 1)) : 0;
  const base = hl.length ? Math.max(60, Math.min(268, tall, ...hl.map((t) => fitTo(env, t, 268, COL, 2 + h.spacing)))) : 0;
  const hs = base * h.scale;
  const step = hs * 0.88 * h.lh;
  const hx = L + h.dx;
  const htop = y + h.dy;
  out.headline = { lines: hl, x: hx, base: htop + hs * 0.82, size: hs, step, spacing: 2 + h.spacing, box: [hx, htop, hl.length ? Math.max(...hl.map((t) => widthOf(env, t, hs, 2 + h.spacing))) : 0, hl.length ? hs * 0.86 + step * (hl.length - 1) : 0] };
  y += hl.length ? hs * 0.86 + step * (hl.length - 1) + 28 : 0;

  const n = lay(input, "name");
  const name = `${input.first || ""} ${input.last || ""}`.trim().toUpperCase();
  const ns = fitTo(env, name, 112, COL, 3 + n.spacing) * n.scale;
  const nx = L + n.dx;
  out.name = { text: name, x: nx, base: y + ns * 0.82 + n.dy, size: ns, spacing: 3 + n.spacing, box: name ? [nx, y + n.dy, widthOf(env, name, ns, 3 + n.spacing), ns * 0.86] : [nx, y, 0, 0] };
  if (name) y += ns * 0.9 + 34;

  const s = lay(input, "schools");
  const lg = 168 * s.scale;
  const gap = 34 * s.scale;
  const chev = 150 * s.scale;
  const sx = L + s.dx;
  const sy = y + s.dy;
  out.schools = { x: sx, y: sy, logo: lg, gap, chev, box: [sx, sy, lg * 2 + gap * 2 + chev, lg] };

  const g = lay(input, "logo");
  const im = env.images?.[input.brandLogo];
  const lw = 520 * g.scale;
  const lh = im?.w && im?.h ? (lw * im.h) / im.w : lw / 5;
  const lx = L + g.dx;
  const ly = PT_H - 44 - lh + g.dy;
  out.logo = { x: lx, y: ly, w: lw, h: lh, box: [lx, ly, lw, lh] };

  // His cutout, big on the right, pinned to the top and cropped at the waist or so.
  const P = [940, 0, 1100, 1800];
  const sc = clamp(input.adjust?.scale, 0.5, 2.5, 1);
  const ax = P[0] + P[2] / 2 + (Number(input.adjust?.x) || 0);
  const ay = P[1] + P[3] + (Number(input.adjust?.y) || 0);
  out.photo = { P, box: [ax - (P[2] / 2) * sc, ay - P[3] * sc, P[2] * sc, P[3] * sc] };
  out.oldLogo = { box: [0, 0, 0, 0] };
  return out;
}

// Transferred, mirrored: old box top left, trail ->, new name + logo top right; his name under, right-aligned.
const RX = PT_W - 72;
const X0 = 900; // the words' column, just right of him: everything starts here
function transferLayout(input, env) {
  const out = {};
  // The old school: its logo, big and faded, top left (behind him).
  const o = lay(input, "oldLogo");
  const od = 380 * o.scale;
  const pad = 24;
  const ox = pad + o.dx;
  const oy = pad + o.dy;
  out.oldLogo = { x: ox, y: oy, d: od, box: input.from?.logo ? [ox, oy, od, od] : [ox, oy, 0, 0] };

  // The new school, top of the column: its logo, its name beside it.
  const s = lay(input, "schools");
  const lg = 160 * s.scale;
  const cy = lg / 2 + 44;
  const lx = X0 + s.dx;
  const sy = cy - lg / 2 + s.dy;
  out.schools = { x: lx, y: sy, logo: lg, box: [lx, sy, lg, lg] };
  const h = lay(input, "headline");
  let hl = lines(input.headline);
  const hx = X0 + lg + 34 + h.dx;
  const hw = Math.max(200, RX - hx);
  const sizeOf = (ls) => Math.min(...ls.map((t) => fitTo(env, t, 170, hw, 2 + h.spacing)), (lg * 1.0) / (0.86 + 0.88 * (ls.length - 1)));
  // A long one-line name goes on two lines when that's bigger (FLORIDA / STATE).
  if (hl.length === 1 && hl[0].includes(" ")) {
    const w = hl[0].split(" ");
    let best = null;
    for (let i = 1; i < w.length; i += 1) {
      const two = [w.slice(0, i).join(" "), w.slice(i).join(" ")];
      const z = sizeOf(two);
      if (!best || z > best.z) best = { two, z };
    }
    if (best && best.z > sizeOf(hl) * 1.15) hl = best.two;
  }
  const hs = hl.length ? sizeOf(hl) * h.scale : 0;
  const step = hs * 0.88 * h.lh;
  const hh = hl.length ? hs * 0.86 + step * (hl.length - 1) : 0;
  const htop = cy - hh / 2 + h.dy;
  const hwid = hl.length ? Math.max(...hl.map((t) => widthOf(env, t, hs, 2 + h.spacing))) : 0;
  out.headline = { lines: hl, x: hx, base: htop + hs * 0.82, size: hs, step, spacing: 2 + h.spacing, box: [hx, htop, hwid, hh] };
  // The trail: chevrons pointing right, from the old box into the new school's logo.
  out.trail = { x0: ox + od * 0.8, x1: lx - 24, cy, h: lg * 0.56 };

  // His name, right under it in the same column.
  const rowEnd = Math.max(sy + lg, htop + hh);
  const n = lay(input, "name");
  const first = String(input.first || "").toUpperCase().trim();
  const last = String(input.last || "").toUpperCase().trim();
  const sp = 3 + n.spacing;
  const NW = RX - X0;
  const fs = first ? fitTo(env, first, 170, NW, sp) * n.scale : 0;
  const ls = last ? fitTo(env, last, 250, NW, sp) * n.scale : 0;
  const BAR = last ? 34 : 0;
  const nh = (first ? fs * 0.9 + 2 : 0) + (last ? ls * 0.86 + 22 + BAR : 0);
  const g = lay(input, "logo");
  const im = env.images?.[input.brandLogo];
  const lw = 440 * g.scale;
  const lh = im?.w && im?.h ? (lw * im.h) / im.w : lw / 5;
  const blx = RX - lw + g.dx; // bottom-right corner, clear of his legs
  const bly = PT_H - 44 - lh + g.dy;
  out.logo = { x: blx, y: bly, w: lw, h: lh, box: [blx, bly, lw, lh] };
  let y = rowEnd + 70; // right under the new school
  const nx = X0 + n.dx;
  const ny = y + n.dy;
  const lTop = ny + (first ? fs * 0.9 + 2 : 0);
  const fw = first ? widthOf(env, first, fs, sp) : 0;
  const lw0 = last ? widthOf(env, last, ls, sp) : 0;
  out.name = { text: `${first} ${last}`.trim(), first, last, x: nx, fBase: ny + fs * 0.82, fs, lBase: lTop + ls * 0.82, ls, spacing: sp,
    bar: last ? { y: lTop + ls * 0.86 + 22, h: BAR, w: lw0 } : null,
    box: first || last ? [nx, ny, Math.max(fw, lw0), nh] : [nx, ny, 0, 0] };
  y += nh + 30;

  // A kicker only if one's typed (none by default -- the graphic tells it).
  const k = lay(input, "kicker");
  const kick = String(input.kicker || "").toUpperCase().trim();
  const ks = fitTo(env, kick, 72, COL - 60, 4 + k.spacing) * k.scale;
  const kw = kick ? widthOf(env, kick, ks, 4 + k.spacing) : 0;
  const kx = X0 + 22 + k.dx;
  out.kicker = { text: kick, x: kx, base: y + ks * 0.82 + k.dy, size: ks, spacing: 4 + k.spacing, box: kick ? [kx, y + k.dy, kw, ks * 0.86] : [kx, y, 0, 0] };

  // Him: big, on the left (legs off the bottom).
  const P = [-70, -380, 1360, 2420];
  const sc = clamp(input.adjust?.scale, 0.5, 2.5, 1);
  const ax = P[0] + P[2] / 2 + (Number(input.adjust?.x) || 0);
  const ay = P[1] + P[3] + (Number(input.adjust?.y) || 0);
  out.photo = { P, box: [ax - (P[2] / 2) * sc, ay - P[3] * sc, P[2] * sc, P[3] * sc] };
  return out;
}
export const portalThumbBoxes = (input, env) => Object.fromEntries(Object.entries(portalThumbLayout(input, env)).map(([k, v]) => [k, v.box]));

// The portal's rings, round him.
function rings(cx, cy, accent) {
  const R = [
    { rx: 640, ry: 520, w: 5, gold: false, dash: "520 80 200 60", spin: 8, o: 0.5 },
    { rx: 590, ry: 478, w: 16, gold: true, dash: "700 90 300 70", spin: -6, o: 0.95 },
    { rx: 540, ry: 436, w: 7, gold: false, dash: "380 54 140 44", spin: 12, o: 0.9 },
    { rx: 492, ry: 396, w: 22, gold: false, dash: "820 70 220 50", spin: -14, o: 0.85 },
    { rx: 440, ry: 354, w: 6, gold: true, dash: "280 50 90 36", spin: 18, o: 0.9 },
    { rx: 394, ry: 316, w: 12, gold: true, dash: "600 70 150 50", spin: -20, o: 0.6 },
  ];
  return R.map((r) => `<ellipse cx="${cx}" cy="${cy}" rx="${r.rx}" ry="${r.ry}" fill="none" stroke="${r.gold ? GOLD : accent}" stroke-width="${r.w}" stroke-opacity="${r.o}" stroke-dasharray="${r.dash}" stroke-linecap="round" transform="rotate(${r.spin} ${cx} ${cy})"/>`).join("");
}
// A school's logo in a disc, or an empty "?" slot.
function badge(env, url, x, y, d, ring, empty = false) {
  const c = `<circle cx="${r1(x + d / 2)}" cy="${r1(y + d / 2)}" r="${r1(d / 2)}" fill="#000" fill-opacity="${empty ? 0.25 : 0.35}" stroke="${ring}" stroke-width="${r1(d * 0.035)}"${empty ? ` stroke-dasharray="${r1(d * 0.12)} ${r1(d * 0.08)}"` : ""}/>`;
  if (empty) return c + txt(x + d / 2, y + d * 0.7, "?", d * 0.62, ring, 0, ' text-anchor="middle"');
  const im = url && env.images?.[url];
  return c + (im?.href ? `<image x="${r1(x + d * 0.14)}" y="${r1(y + d * 0.14)}" width="${r1(d * 0.72)}" height="${r1(d * 0.72)}" preserveAspectRatio="xMidYMid meet" href="${im.href}"/>` : "");
}
function chevrons(x, y, w, h, color) {
  const n = 3;
  const cw = w / n;
  let out = "";
  for (let i = 0; i < n; i += 1) {
    const cx = x + i * cw;
    out += `<path d="M${r1(cx + cw * 0.12)} ${r1(y + h * 0.22)} L${r1(cx + cw * 0.72)} ${r1(y + h / 2)} L${r1(cx + cw * 0.12)} ${r1(y + h * 0.78)}" fill="none" stroke="${color}" stroke-width="${r1(h * 0.11)}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${r1(0.45 + i * 0.27)}"/>`;
  }
  return out;
}

// input: { kind, first, last, kicker, headline (a line a line), from / to:
// { name, color, color2, logo }, photo, adjust, brandLogo, layout, selected }.
export function portalThumb(input, env) {
  const kind = input.kind === "transfer" ? "transfer" : "portal";
  const from = input.from || {};
  const to = input.to || {};
  const L2 = portalThumbLayout(input, env);
  const fromColor = hex(from.color, "#0055a5");
  const toColor = hex(to.color, "#0055a5");
  // The words' accent: gold, or the school's second color on the transfer.
  // (Gold unless the new school's second color is bright and a real color — not a gray, not its first color.)
  const c2 = hex(to.color2, GOLD);
  const accent = kind === "transfer" && c2 !== toColor && lum(c2) > 0.3 ? c2 : GOLD;
  const defs = (env.fontCss ? `<style>${env.fontCss}</style>` : "")
    + `<radialGradient id="ptCore" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${fromColor}" stop-opacity="0.95"/><stop offset="0.45" stop-color="${fromColor}" stop-opacity="0.35"/><stop offset="1" stop-color="${fromColor}" stop-opacity="0"/></radialGradient>`
    + `<linearGradient id="ptGround" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(toColor, 0.35)}"/><stop offset="0.6" stop-color="${shade(toColor, 0.75)}"/><stop offset="1" stop-color="${toColor}"/></linearGradient>`
    + `<pattern id="ptTape" width="90" height="90" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="45" height="90" fill="${GOLD}"/><rect x="45" width="45" height="90" fill="#111"/></pattern>`
    + `<linearGradient id="ptFade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="0.55" stop-color="#000" stop-opacity="0.15"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>`
    + `<filter id="ptPhoto" x="-10%" y="-10%" width="125%" height="125%"><feDropShadow dx="-16" dy="16" stdDeviation="18" flood-color="#000" flood-opacity="0.6"/></filter>`
    + `<filter id="ptText" x="-5%" y="-10%" width="115%" height="130%"><feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#000" flood-opacity="0.45"/></filter>`
    + `<filter id="ptPhotoR" x="-10%" y="-10%" width="125%" height="125%"><feDropShadow dx="16" dy="16" stdDeviation="18" flood-color="#000" flood-opacity="0.6"/></filter>`
    + `<linearGradient id="ptOldSide" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${fromColor}" stop-opacity="0.42"/><stop offset="0.3" stop-color="${fromColor}" stop-opacity="0.2"/><stop offset="0.52" stop-color="${fromColor}" stop-opacity="0"/></linearGradient>`
    + `<filter id="ptWhite"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>`;

  let body = "";
  const cx = 1420;
  const cy = 560;
  if (kind === "portal") {
    body += `<rect width="${PT_W}" height="${PT_H}" fill="${VOID}"/>`
      + `<ellipse cx="${cx}" cy="${cy}" rx="720" ry="600" fill="url(#ptCore)"/>`
      + rings(cx, cy, fromColor)
      + `<rect width="${PT_W}" height="${PT_H}" fill="url(#ptFade)"/>`
      + `<g transform="rotate(-2 960 40)"><rect x="-40" y="10" width="${PT_W + 80}" height="58" fill="url(#ptTape)"/></g>`;
  } else {
    const oldLogo = from.logo && env.images?.[from.logo];
    // Dark on his side (left); big arrowheads across the ground, all pointing to the new school.
    const arrows = Array.from({ length: 9 }, (_, i) => {
      const x = i * 250 - 420;
      return `<path d="M${x} -60 L${x + 60} -60 L${x + 500} 540 L${x + 60} 1140 L${x} 1140 L${x + 440} 540 Z"/>`;
    }).join("");
    body += `<rect width="${PT_W}" height="${PT_H}" fill="url(#ptGround)"/>`
      + `<g fill="${WHITE}" fill-opacity="0.04">${arrows}</g>`
      + `<rect width="${PT_W}" height="${PT_H}" fill="url(#ptFade)"/>`
      // His side (left) carries a faint wash of the old school's color, gone by mid-frame.
      + `<rect width="${PT_W}" height="${PT_H}" fill="url(#ptOldSide)"/>`;
    // The trail: chevrons pointing right, from the old school to the new, brightening as they go.
    const T = L2.trail;
    if (T && T.x1 - T.x0 > 60) {
      const cw = T.h * 0.62;
      const n = Math.max(1, Math.floor((T.x1 - T.x0) / cw));
      let tr = "";
      for (let i = 0; i < n; i += 1) {
        const cx = T.x0 + i * cw;
        const op = 0.25 + (i / Math.max(1, n - 1)) * 0.75;
        tr += `<path d="M${r1(cx + cw * 0.2)} ${r1(T.cy - T.h / 2)} L${r1(cx + cw * 0.78)} ${r1(T.cy)} L${r1(cx + cw * 0.2)} ${r1(T.cy + T.h / 2)}" fill="none" stroke="${accent}" stroke-width="${r1(T.h * 0.13)}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${r1(op)}"/>`;
      }
      body += `<g filter="url(#ptText)">${tr}</g>`;
    }
    // His old school's logo, big and faded into the top-left of the ground, behind him.
    const O = L2.oldLogo;
    if (oldLogo?.href) body += `<image x="${r1(O.x)}" y="${r1(O.y)}" width="${r1(O.d)}" height="${r1(O.d)}" preserveAspectRatio="xMidYMid meet" opacity="0.22" href="${oldLogo.href}"/>`;
  }

  // The words.
  let words = "";
  if (L2.kicker.text) {
    if (kind === "transfer") {
      // On a slanted gold banner.
      const [bx, by, bw, bh] = L2.kicker.box;
      words += `<path d="M${r1(bx - 22)} ${r1(by - 8)} H${r1(bx + bw + 40)} L${r1(bx + bw + 18)} ${r1(by + bh + 14)} H${r1(bx - 44)} Z" fill="${accent}"/>`
        + txt(L2.kicker.x, L2.kicker.base, L2.kicker.text, L2.kicker.size, lum(accent) > 0.5 ? "#0b1426" : WHITE, L2.kicker.spacing);
    } else {
      words += txt(L2.kicker.x, L2.kicker.base, L2.kicker.text, L2.kicker.size, GOLD, L2.kicker.spacing, ' filter="url(#ptText)"');
    }
  }
  const endA = L2.headline.end ? ' text-anchor="end"' : "";
  L2.headline.lines.forEach((t, i) => { words += txt(L2.headline.x, L2.headline.base + i * L2.headline.step, t, L2.headline.size, WHITE, L2.headline.spacing, ` filter="url(#ptText)"${endA}`); });
  const S = L2.schools;
  if (kind === "transfer") {
    // His name first: first name in the new school's second color, LAST NAME white.
    const N = L2.name;
    if (N.first) words += txt(N.x, N.fBase, N.first, N.fs, accent, N.spacing, ' filter="url(#ptText)"');
    if (N.last) words += txt(N.x, N.lBase, N.last, N.ls, WHITE, N.spacing, ' filter="url(#ptText)"');
    if (N.bar) {
      // Slanted, exactly under his last name.
      const { y: yb, h: hb, w: wb } = N.bar;
      words += `<path d="M${r1(N.x + hb * 0.6)} ${r1(yb)} H${r1(N.x + wb)} L${r1(N.x + wb - hb * 0.6)} ${r1(yb + hb)} H${r1(N.x)} Z" fill="${accent}" filter="url(#ptText)"/>`;
    }
    // The new school's logo (no disc), heading the column.
    const nl = to.logo && env.images?.[to.logo];
    if (nl?.href) words += `<image x="${r1(S.x)}" y="${r1(S.y)}" width="${r1(S.logo)}" height="${r1(S.logo)}" preserveAspectRatio="xMidYMid meet" href="${nl.href}" filter="url(#ptText)"/>`;
  } else {
    if (L2.name.text) words += txt(L2.name.x, L2.name.base, L2.name.text, L2.name.size, accent, L2.name.spacing, ' filter="url(#ptText)"');
    // Old school -> chevrons -> the "?" slot.
    words += `<g filter="url(#ptText)">${badge(env, from.logo, S.x, S.y, S.logo, WHITE)}`
      + chevrons(S.x + S.logo + S.gap, S.y + S.logo * 0.1, S.chev, S.logo * 0.8, GOLD)
      + badge(env, to.logo, S.x + S.logo + S.gap * 2 + S.chev, S.y, S.logo, GOLD, true) + "</g>";
  }
  const im = env.images?.[input.brandLogo];
  const brand = im?.href ? `<image x="${r1(L2.logo.x)}" y="${r1(L2.logo.y)}" width="${r1(L2.logo.w)}" height="${r1(L2.logo.h)}" preserveAspectRatio="${kind === "transfer" ? "xMaxYMid" : "xMinYMid"} meet" href="${im.href}" filter="url(#ptWhite)"/>` : "";

  let photo = "";
  const shot = env.images?.[input.photo];
  if (shot?.href) {
    const [px, py, pw, ph] = L2.photo.P;
    let one = `<image x="${px}" y="${py}" width="${pw}" height="${ph}" preserveAspectRatio="xMidYMin meet" href="${shot.href}"/>`;
    if (kind === "transfer" && input.flip === true) one = `<g transform="matrix(-1 0 0 1 ${r1(2 * px + pw)} 0)">${one}</g>`;
    photo = `<g filter="url(${kind === "transfer" ? "#ptPhotoR" : "#ptPhoto"})">${kit.placed(one, px, py, pw, ph, input.adjust)}</g>`;
  }
  body += photo + words + brand;

  const sel = input.selected && L2[input.selected]?.box;
  if (sel && sel[2] > 0 && sel[3] > 0) body += `<rect x="${r1(sel[0] - 8)}" y="${r1(sel[1] - 8)}" width="${r1(sel[2] + 16)}" height="${r1(sel[3] + 16)}" fill="none" stroke="#00e5ff" stroke-width="4" stroke-dasharray="16 10"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PT_W}" height="${PT_H}" viewBox="0 0 ${PT_W} ${PT_H}"><defs>${defs}</defs>${body}</svg>`;
}
export const portalThumbImageUrls = (input) => [...new Set([input.photo, input.brandLogo, input.from?.logo, input.to?.logo].filter(Boolean))];
