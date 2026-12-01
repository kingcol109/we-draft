// src/utils/youtube/gamereview.js
//
// The Game Review YouTube thumbnail (Admin → Videos → Graphics → Thumbnail,
// template "Game Review"), 1920×1080, plain data in, SVG out: his school's
// color with a halftone of dots, his name across the top (Black Lives, in the
// school's second color), a big headline down the left (Milker, white —
// "HE'S / HOW / OLD?!"), the We-Draft logo bottom left, and his cutout big
// on the right, in front of the words.
//
// Every element can be moved, sized and spaced: input.layout = { name,
// headline, logo: { dx, dy (pixels), scale (1 = as laid out), spacing
// (letter spacing, px), lh (headline line height, 1 = as laid out) } }; the
// photo has its own adjust ({ x, y, scale }). gameReviewBoxes gives each
// element's box, for picking and dragging it on the preview.
//
// Fonts: Black Lives and Milker are this computer's own (licensed, never put
// in the repo or uploaded). env.fontCss embeds them (the editor reads them
// from this computer — AdminYouTubeGraphics.jsx); env.measure(text, size,
// which) measures in them, which = "name" | "headline".
import { kit } from "../instagram/posts.js";

const { esc, r1 } = kit;

export const GR_W = 1920;
export const GR_H = 1080;
export const GR_NAME_FONT = "WD Black Lives";
export const GR_HEAD_FONT = "WD Milker";
const NAME_CSS = `'${GR_NAME_FONT}', 'Black Lives', 'a Black Lives', 'Arial Black', sans-serif`;
const HEAD_CSS = `'${GR_HEAD_FONT}', 'Milker', 'Arial Black', sans-serif`;
export const GR_ELEMENTS = ["name", "headline", "badge", "logo", "photo"];
export const GR_LABELS = { name: "Name", headline: "Headline", badge: "Game Review tag", logo: "We-Draft logo", photo: "Player" };
// The GAME REVIEW tag under the headline (user, 2026-12-01: "some kind of game review icon to put
// below the title, make it look good but dont draw attention away from the title"): a thin white
// outlined pill — a film frame with a play mark, GAME REVIEW in the name's font — small and
// see-through. Game Review only (input.badge !== false; never Film Breakdown Live's featureName).
const BADGE_TEXT = "GAME REVIEW";
export const showBadge = (input) => input.badge !== false && !input.featureName;

const hex = (v, fb) => (/^#?[0-9a-f]{6}$/i.test(String(v || "").trim()) ? `#${String(v).trim().replace("#", "").toLowerCase()}` : fb);
const shade = (h, f) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * f))).toString(16).padStart(2, "0")).join("")}`;
const clamp = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb; };
const lay = (input, k) => {
  const l = input.layout?.[k] || {};
  return { dx: Number(l.dx) || 0, dy: Number(l.dy) || 0, scale: clamp(l.scale, 0.2, 4, 1), spacing: clamp(l.spacing, -40, 120, 0), lh: clamp(l.lh, 0.5, 2, 1) };
};
const lines = (s) => String(s || "").toUpperCase().split(/\n/).map((x) => x.trim()).filter(Boolean);
// Width with letter spacing.
const widthOf = (env, t, size, which, spacing) => env.measure(String(t), size, which) + spacing * Math.max(0, String(t).length - 1);

// As laid out (before the admin's moves): the reference thumbnail.
const BASE = {
  name: { x: 48, top: 52, size: 112 },
  headline: { x: 40, top: 200, size: 238, lh: 0.94 },
  logo: { x: 58, bottom: GR_H - 30, w: 900 },
  // Wide and tall past the bottom, pinned to the top: a full-body shot fills it by its width and is cropped
  // at the waist or so, big, as the reference thumbnail.
  photo: [860, -10, 1160, 1900],
};
// Film Breakdown Live (input.featureName): his name is the feature, big, a
// line for his first name and one for the rest (shrunk to fit maxW), and the
// headline smaller under it, a word a line, centered under the name (beside him).
// The name is white (input.nameColor) with a stroke in the accent.
const FEATURE = {
  name: { x: 44, top: 56, size: 220, lh: 0.92, maxW: 1180 },
  headline: { top: 580, size: 104, lh: 0.96, center: true },
};

// Where everything goes: { name, headline, logo: { ...its numbers, box: [x, y, w, h] }, photo: { box } }.
export function gameReviewLayout(input, env) {
  const out = {};
  const B = input.featureName ? { ...BASE, ...FEATURE } : BASE;
  const n = lay(input, "name");
  const full = String(input.name || "").toUpperCase().trim().replace(/\s+/g, " ");
  const sp = full.indexOf(" ");
  const nl = !full ? [] : input.featureName && sp > 0 ? [full.slice(0, sp), full.slice(sp + 1)] : [full];
  const nwAt = (size) => (nl.length ? Math.max(...nl.map((t) => widthOf(env, t, size, "name", n.spacing))) : 0);
  // The feature's size fits its widest line in maxW (before the admin's scale).
  const fitted = B.name.maxW ? Math.min(B.name.size, (B.name.size * B.name.maxW) / Math.max(1, nwAt(B.name.size))) : B.name.size;
  const ns = fitted * n.scale;
  const nstep = ns * (B.name.lh || 1) * n.lh;
  const nx = B.name.x + n.dx;
  const ntop = B.name.top + n.dy;
  const nw = nwAt(ns);
  out.name = { text: full, lines: nl, x: nx, base: ntop + ns * 0.8, size: ns, step: nstep, spacing: n.spacing, box: [nx, ntop, nw, nl.length ? ns * 0.9 + nstep * (nl.length - 1) : 0] };

  const h = lay(input, "headline");
  const hl = lines(input.headline);
  const hs = B.headline.size * h.scale;
  const step = hs * B.headline.lh * h.lh;
  // Featured: centered under the name as laid out (its own moves on top).
  const hx = (B.headline.center ? B.name.x + nwAt(ns) / 2 : B.headline.x) + h.dx;
  // Under the featured name (as sized, before it's dragged), so a long name that shrinks doesn't leave a gap.
  const htop = (input.featureName && nl.length ? B.name.top + ns * 0.9 + nstep * (nl.length - 1) + 48 : B.headline.top) + h.dy;
  const hw = hl.length ? Math.max(...hl.map((t) => widthOf(env, t, hs, "headline", h.spacing))) : 0;
  const center = !!B.headline.center;
  out.headline = { lines: hl, x: hx, center, base: htop + hs * 0.8, size: hs, step, spacing: h.spacing, box: [center ? hx - hw / 2 : hx, htop, hw, hl.length ? hs * 0.86 + step * (hl.length - 1) : 0] };

  // The tag: under the headline, lined up with it.
  const bg = lay(input, "badge");
  const bs = bg.scale * 1.25;
  const bsz = 32 * bs;
  const bsp = 5 * bs + bg.spacing;
  const bh = 66 * bs;
  const bw = 24 * bs + 56 * bs + 16 * bs + widthOf(env, BADGE_TEXT, bsz, "name", bsp) + 30 * bs;
  const hb = out.headline.box;
  const bx = hb[0] + 6 + bg.dx;
  const by = hb[1] + hb[3] + 44 + bg.dy;
  out.badge = { x: bx, y: by, w: bw, h: bh, s: bs, size: bsz, spacing: bsp, box: [bx, by, bw, bh] };

  const g = lay(input, "logo");
  const im = env.images?.[input.brandLogo];
  const lw = BASE.logo.w * g.scale;
  const lh = im?.w && im?.h ? (lw * im.h) / im.w : lw / 5;
  const lx = BASE.logo.x + g.dx;
  const ly = BASE.logo.bottom - lh + g.dy;
  out.logo = { x: lx, y: ly, w: lw, h: lh, box: [lx, ly, lw, lh] };

  // The photo's box as placed (kit.placed scales about the foot of the box).
  const [px, py, pw, ph] = BASE.photo;
  const s = clamp(input.adjust?.scale, 0.5, 2.5, 1);
  const ax = px + pw / 2 + (Number(input.adjust?.x) || 0);
  const ay = py + ph + (Number(input.adjust?.y) || 0);
  out.photo = { box: [ax - (pw / 2) * s, ay - ph * s, pw * s, ph * s] };
  return out;
}
export const gameReviewBoxes = (input, env) => Object.fromEntries(Object.entries(gameReviewLayout(input, env)).map(([k, v]) => [k, v.box]));

// The halftone: a grid of dots, biggest up and right of center, fading out to the bottom left.
function halftone(color, strength) {
  if (strength <= 0) return "";
  const gap = 34;
  let out = "";
  for (let row = 0; row * gap * 0.866 < GR_H + gap; row += 1) {
    const y = row * gap * 0.866;
    for (let col = 0; col * gap < GR_W + gap; col += 1) {
      const x = col * gap + (row % 2 ? gap / 2 : 0);
      const dx = (x - GR_W * 0.6) / GR_W;
      const dy = (y - GR_H * 0.3) / GR_H;
      const f = Math.max(0, 1 - Math.sqrt(dx * dx * 1.1 + dy * dy * 1.6) * 1.15);
      const r = gap * 0.42 * strength * (0.25 + 0.75 * f);
      if (r < 1.2) continue;
      out += `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"/>`;
    }
  }
  return `<g fill="${color}" fill-opacity="0.55">${out}</g>`;
}

// Jersey mesh (Film Breakdown Live): the ground's own color knitted with rows
// of holes, staggered, each with a shadow up top and a catch of light under
// it, a slow ripple of folds across it, and a little grain. strength (0–1.5)
// sizes the holes; gap (px) is the knit's pitch. Its defs and its body, with
// ids prefixed by id so two on a page don't clash.
export function jerseyMesh(ground, strength = 1, { id = "mesh", w = GR_W, h = GR_H, gap = 30, x = 0, y = 0 } = {}) {
  if (strength <= 0) return { defs: "", body: "" };
  const th = gap * Math.sqrt(3);
  const rx = gap * 0.27 * strength;
  const ry = gap * 0.22 * strength;
  const hole = shade(ground, 0.42);
  const lit = shade(ground, 1.45);
  const one = (cx, cy) => `<ellipse cx="${r1(cx)}" cy="${r1(cy + ry * 0.28)}" rx="${r1(rx * 1.04)}" ry="${r1(ry * 1.05)}" fill="${lit}" fill-opacity="0.35"/>`
    + `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(rx)}" ry="${r1(ry)}" fill="${hole}"/>`;
  const holes = one(gap / 2, th / 4) + one(0, (th * 3) / 4) + one(gap, (th * 3) / 4) + one(gap / 2, th / 4 + th) + one(gap / 2, th / 4 - th);
  const defs = `<pattern id="${id}K" width="${r1(gap)}" height="${r1(th)}" patternUnits="userSpaceOnUse" x="${x}" y="${y}">${holes}</pattern>`
    // The folds: a slow, stretched turbulence turned into light and shade.
    + `<filter id="${id}F" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.0016 0.0045" numOctaves="2" seed="4"/>`
    + `<feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.4 0 0 0 -1.15"/></filter>`
    + `<filter id="${id}S" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.0016 0.0045" numOctaves="2" seed="4"/>`
    + `<feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.4 0 0 0 1.25"/></filter>`
    + `<filter id="${id}G" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="2"/><feColorMatrix type="saturate" values="0"/>`
    + `<feComponentTransfer><feFuncA type="linear" slope="0" intercept="0.06"/></feComponentTransfer></filter>`;
  const r = `x="${x}" y="${y}" width="${w}" height="${h}"`;
  const body = `<rect ${r} fill="url(#${id}K)"/>`
    + `<rect ${r} filter="url(#${id}F)" opacity="0.22"/>`
    + `<rect ${r} filter="url(#${id}S)" opacity="0.4"/>`
    + `<rect ${r} filter="url(#${id}G)"/>`;
  return { defs, body };
}

function txt(x, y, value, size, fill, css, spacing, extra = "") {
  return `<text x="${r1(x)}" y="${r1(y)}" font-family="${css}" font-size="${r1(size)}" fill="${fill}"${spacing ? ` letter-spacing="${r1(spacing)}"` : ""}${extra}>${esc(value)}</text>`;
}

// input: { name, headline (a line a line), color (the ground — his school's
// Color1), accent (the name — Color2), headColor, dotColor ("" = the accent, Color2; drawn at 55%,
// two), dots (0–1.5, 0 = none), texture ("dots" | "mesh": jersey mesh in the
// ground's color, Film Breakdown Live), mesh (0–1.5, the holes' size), photo, adjust, brandLogo, logoWhite,
// photoBehind (the player behind the words), layout, selected (an element's
// box drawn dashed — the editor's preview only) }.
export function gameReview(input, env) {
  const ground = hex(input.color, "#990000");
  const accent = hex(input.accent, "#ffc72c");
  const head = hex(input.headColor, "#ffffff");
  // The dots: his school's second color (or the picked one), part see-through over the ground.
  const dot = hex(input.dotColor, accent);
  const L = gameReviewLayout(input, env);
  const mesh = input.texture === "mesh" ? jerseyMesh(ground, clamp(input.mesh, 0, 1.5, 1), { id: "grMesh" }) : null;
  const defs = (mesh?.defs || "") + (env.fontCss ? `<style>${env.fontCss}</style>` : "")
    + `<radialGradient id="grVig" cx="0.55" cy="0.42" r="0.85"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.35"/></radialGradient>`
    + `<filter id="grPhoto" x="-10%" y="-10%" width="125%" height="125%"><feDropShadow dx="-16" dy="14" stdDeviation="16" flood-color="${shade(ground, 0.25)}" flood-opacity="0.6"/></filter>`
    + `<filter id="grText" x="-5%" y="-10%" width="115%" height="130%"><feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#000" flood-opacity="0.25"/></filter>`
    + `<filter id="grWhite"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>`;
  const groundSvg = `<rect width="${GR_W}" height="${GR_H}" fill="${ground}"/>`
    + (mesh ? mesh.body : halftone(dot, clamp(input.dots, 0, 1.5, 1)))
    + `<rect width="${GR_W}" height="${GR_H}" fill="url(#grVig)"/>`;
  let body = groundSvg;

  let words = "";
  const pieces = { ground: groundSvg, base: `<rect width="${GR_W}" height="${GR_H}" fill="${ground}"/>`, vig: `<rect width="${GR_W}" height="${GR_H}" fill="url(#grVig)"/>` };
  // Featured (Film Breakdown Live): white, stroked in the accent; else in the accent.
  const nameFill = input.featureName ? hex(input.nameColor, "#ffffff") : accent;
  const nameStroke = input.featureName ? ` stroke="${accent}" stroke-width="${r1(L.name.size * 0.045)}" stroke-linejoin="round" paint-order="stroke"` : "";
  L.name.lines.forEach((t, i) => { const w = txt(L.name.x, L.name.base + i * L.name.step, t, L.name.size, nameFill, NAME_CSS, L.name.spacing, `${nameStroke} filter="url(#grText)"`); words += w; pieces[`name:${i}`] = w; });
  L.headline.lines.forEach((t, i) => { const w = txt(L.headline.x, L.headline.base + i * L.headline.step, t, L.headline.size, head, HEAD_CSS, L.headline.spacing, `${L.headline.center ? ' text-anchor="middle"' : ""} filter="url(#grText)"`); words += w; pieces[`headline:${i}`] = w; });
  if (showBadge(input)) {
    const B = L.badge;
    const s = B.s;
    const ix = B.x + 24 * s;
    const iy = B.y + (B.h - 40 * s) / 2;
    let holes = "";
    for (let i = 0; i < 4; i += 1) {
      holes += `<rect x="${r1(ix + 7 * s + i * 12 * s)}" y="${r1(iy + 5 * s)}" width="${r1(6 * s)}" height="${r1(4.5 * s)}" rx="${r1(1 * s)}" fill="#ffffff"/>`;
      holes += `<rect x="${r1(ix + 7 * s + i * 12 * s)}" y="${r1(iy + 30.5 * s)}" width="${r1(6 * s)}" height="${r1(4.5 * s)}" rx="${r1(1 * s)}" fill="#ffffff"/>`;
    }
    const tag = `<g opacity="0.92" filter="url(#grText)">`
      + `<rect x="${r1(B.x)}" y="${r1(B.y)}" width="${r1(B.w)}" height="${r1(B.h)}" rx="${r1(B.h / 2)}" fill="${shade(ground, 0.5)}" fill-opacity="0.45" stroke="#ffffff" stroke-width="${r1(3.5 * s)}"/>`
      + `<rect x="${r1(ix)}" y="${r1(iy)}" width="${r1(56 * s)}" height="${r1(40 * s)}" rx="${r1(7 * s)}" fill="none" stroke="#ffffff" stroke-width="${r1(3.5 * s)}"/>`
      + holes
      + `<path d="M${r1(ix + 23 * s)} ${r1(iy + 13 * s)} L${r1(ix + 36 * s)} ${r1(iy + 20 * s)} L${r1(ix + 23 * s)} ${r1(iy + 27 * s)} Z" fill="#ffffff"/>`
      + txt(ix + 72 * s, B.y + B.h / 2 + B.size * 0.36, BADGE_TEXT, B.size, "#ffffff", NAME_CSS, B.spacing)
      + `</g>`;
    words += tag;
    pieces.badge = tag;
  }
  const im = env.images?.[input.brandLogo];
  const logo = im?.href ? `<image x="${r1(L.logo.x)}" y="${r1(L.logo.y)}" width="${r1(L.logo.w)}" height="${r1(L.logo.h)}" preserveAspectRatio="xMinYMid meet" href="${im.href}"${input.logoWhite !== false ? ' filter="url(#grWhite)"' : ""}/>` : "";
  let photo = "";
  const shot = env.images?.[input.photo];
  if (shot?.href) {
    const [px, py, pw, ph] = BASE.photo;
    const one = `<image x="${px}" y="${py}" width="${pw}" height="${ph}" preserveAspectRatio="xMidYMin meet" href="${shot.href}"/>`;
    photo = `<g filter="url(#grPhoto)">${kit.placed(one, px, py, pw, ph, input.adjust)}</g>`;
  }
  body += input.photoBehind ? photo + words + logo : words + logo + photo;
  // One piece alone (input.only — the Game Review open animates the thumbnail
  // a piece at a time: "ground", "photo", "logo", "name:i", "headline:i").
  if (input.only) {
    Object.assign(pieces, { photo, logo });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${GR_W}" height="${GR_H}" viewBox="0 0 ${GR_W} ${GR_H}"><defs>${defs}</defs>${pieces[input.only] || ""}</svg>`;
  }

  const sel = input.selected && L[input.selected]?.box;
  if (sel && sel[2] > 0 && sel[3] > 0) {
    body += `<rect x="${r1(sel[0] - 8)}" y="${r1(sel[1] - 8)}" width="${r1(sel[2] + 16)}" height="${r1(sel[3] + 16)}" fill="none" stroke="#00e5ff" stroke-width="4" stroke-dasharray="16 10"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${GR_W}" height="${GR_H}" viewBox="0 0 ${GR_W} ${GR_H}"><defs>${defs}</defs>${body}</svg>`;
}
/** The halftone's recipe (the Game Review open draws the dots itself, a wave running through
 *  them — gameReviewFrame.js): { color, strength, gap } or null (mesh / no dots). */
export function halftoneSpec(input) {
  if (input.texture === "mesh") return null;
  const strength = clamp(input.dots, 0, 1.5, 1);
  if (strength <= 0) return null;
  return { color: hex(input.dotColor, hex(input.accent, "#ffc72c")), strength, gap: 34 };
}
export const gameReviewImageUrls = (input) => [...new Set([input.photo, input.brandLogo].filter(Boolean))];

// The settings a saved thumbnail keeps (and the metadata the analytics
// group by): everything but the images' data.
export const GR_DEFAULTS = { headline: "HE’S\nHOW\nOLD?!", dots: 1, logoWhite: true, photoBehind: false, layout: {} };
// Film Breakdown Live: Game Review's thumbnail on jersey mesh.
export const FL_DEFAULTS = { ...GR_DEFAULTS, headline: "FILM\nBREAKDOWN\nLIVE", texture: "mesh", mesh: 1, featureName: true, nameColor: "#ffffff", palette: "site" };
// The site's colors (Film Breakdown Live's default): blue mesh, gold.
export const SITE_COLORS = { color: "#0055a5", accent: "#f6a21d" };
