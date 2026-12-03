// src/utils/youtube/outline.js
//
// The YouTube video's rundown card (Admin → Videos → Graphics → Outline,
// AdminYouTubeOutline.jsx): 1920×1080, the video's segments in order, like a
// table of contents. Shown whole at the start, or between segments with one
// segment lit (`current`) — the ones before it checked off, the ones after it
// dimmed. Drawn like the Instagram posts: plain data in, SVG out, same kit.
import { kit, IG_FONT } from "../instagram/posts.js";

const { GOLD, NAVY, hex, up, r1, fitSize, text, fitLine, image } = kit;

export const YT_W = 1920;
export const YT_H = 1080;
export const OUTLINE_MAX = 10;
const PAD = 110;
const shade = (h, f) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * f))).toString(16).padStart(2, "0")).join("")}`;

// The card's input. segments: [{ title, note }] (blank titles dropped);
// current: a segment's index to light, or -1 for none.
export function outlineInput({ kicker = "", title = "", segments = [], current = -1, color = "", brandLogo = "" }) {
  const segs = segments.map((s) => ({ title: String(s?.title || "").trim(), note: String(s?.note || "").trim() })).filter((s) => s.title).slice(0, OUTLINE_MAX);
  return { kicker: kicker.trim(), title: title.trim(), segments: segs, current: current >= 0 && current < segs.length ? current : -1, color: hex(color) || "#0055a5", brandLogo };
}

export function outlineCard(input, env) {
  const bg = input.color;
  const deep = shade(bg, 0.22);
  const fontStyle = env.fontCss ? `<style>${env.fontCss}</style>` : "";
  const defs = `${fontStyle}<linearGradient id="olWash" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${NAVY}"/><stop offset="0.6" stop-color="${deep}"/><stop offset="1" stop-color="${shade(bg, 0.55)}"/></linearGradient>`;
  let body = `<rect width="${YT_W}" height="${YT_H}" fill="url(#olWash)"/>`
    + Array.from({ length: 11 }, (_, k) => `<rect x="${k * 230 + 80}" y="-160" width="46" height="1400" fill="#ffffff" fill-opacity="0.03" transform="skewX(-22)"/>`).join("");

  // The head: the kicker pill, the title, the logo at the right.
  const im = env.images?.[input.brandLogo];
  const bh = 84;
  const bw = im?.w && im?.h ? (im.w / im.h) * bh : 0;
  if (bw) body += image(env, input.brandLogo, YT_W - PAD - bw, 74, bw, bh, "xMaxYMid meet");
  const headW = YT_W - PAD * 2 - (bw ? bw + 40 : 0);
  let y = 150;
  const kicker = up(input.kicker || "In This Video");
  const ks = fitSize(env, kicker, 44, headW - 56, 22, 3);
  const kw = kit.widthOf(env, kicker, ks, 3) + 56;
  body += `<rect x="${PAD}" y="${y - 50}" width="${r1(kw)}" height="72" rx="36" fill="${GOLD}"/>` + text(PAD + 28, y - 14 + ks * 0.18, kicker, ks, NAVY, { spacing: 3 });
  if (input.title) {
    y += 128;
    body += fitLine(env, PAD - 4, y, up(input.title), 130, YT_W - PAD * 2, "#ffffff", { spacing: 2, min: 54 }).svg;
  }
  const top = y + 50;
  body += `<rect x="${PAD}" y="${top}" width="${YT_W - PAD * 2}" height="5" fill="${GOLD}" fill-opacity="0.85"/>`;

  // The segments: one column up to five, two after that (down the left, then the right).
  const segs = input.segments;
  const cols = segs.length > 5 ? 2 : 1;
  const perCol = Math.ceil(segs.length / cols) || 1;
  const gapX = 60;
  const colW = (YT_W - PAD * 2 - gapX * (cols - 1)) / cols;
  const areaTop = top + 40;
  const areaH = YT_H - 90 - areaTop;
  const rowH = Math.min(150, areaH / perCol);
  const lit = input.current;
  segs.forEach((s, i) => {
    const c = Math.floor(i / perCol);
    const r = i % perCol;
    const x = PAD + c * (colW + gapX);
    const ry = areaTop + r * rowH;
    const h = rowH - 18;
    const on = lit === i;
    const done = lit >= 0 && i < lit;
    const dim = lit >= 0 && i > lit;
    const op = dim ? 0.45 : done ? 0.65 : 1;
    body += `<g opacity="${op}">`;
    body += `<rect x="${r1(x)}" y="${r1(ry)}" width="${r1(colW)}" height="${r1(h)}" rx="18" fill="${on ? GOLD : "#000000"}" fill-opacity="${on ? 1 : 0.32}"/>`;
    if (!on) body += `<rect x="${r1(x)}" y="${r1(ry)}" width="8" height="${r1(h)}" rx="4" fill="${GOLD}"/>`;
    // The number in its badge (a check once it's done).
    const bd = Math.min(h - 26, 92);
    const bx = x + 26;
    const by = ry + (h - bd) / 2;
    const ink = on ? NAVY : "#ffffff";
    body += `<rect x="${r1(bx)}" y="${r1(by)}" width="${r1(bd)}" height="${r1(bd)}" rx="${r1(bd / 2)}" fill="${on ? NAVY : GOLD}"/>`;
    body += done
      ? `<path d="M${r1(bx + bd * 0.27)} ${r1(by + bd * 0.52)} L${r1(bx + bd * 0.44)} ${r1(by + bd * 0.69)} L${r1(bx + bd * 0.74)} ${r1(by + bd * 0.34)}" fill="none" stroke="${NAVY}" stroke-width="${r1(bd * 0.11)}" stroke-linecap="round" stroke-linejoin="round"/>`
      : text(bx + bd / 2, by + bd * 0.5 + bd * 0.24, String(i + 1), bd * 0.66, on ? GOLD : NAVY, { anchor: "middle" });
    // The title, and the note under it.
    const tx = bx + bd + 30;
    const tw = x + colW - 30 - tx;
    const ts = Math.min(h * (s.note ? 0.5 : 0.62), cols === 1 ? 88 : 70);
    if (s.note) {
      const t = fitLine(env, tx, ry + h * 0.52, up(s.title), ts, tw, ink, { spacing: 1.5, min: 24 });
      body += t.svg + fitLine(env, tx, ry + h * 0.52 + Math.min(h * 0.32, 44), up(s.note), Math.min(h * 0.27, 40), tw, ink, { spacing: 1.5, min: 16, opacity: on ? 0.85 : 0.72 }).svg;
    } else {
      body += fitLine(env, tx, ry + h / 2 + ts * 0.36, up(s.title), ts, tw, ink, { spacing: 1.5, min: 24 }).svg;
    }
    body += "</g>";
  });

  body += `<rect x="0" y="${YT_H - 8}" width="${YT_W}" height="8" fill="${GOLD}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${YT_W}" height="${YT_H}" viewBox="0 0 ${YT_W} ${YT_H}" font-family="${IG_FONT}"><defs>${defs}</defs>${body}</svg>`;
}

export const outlineImageUrls = (input) => (input.brandLogo ? [input.brandLogo] : []);
