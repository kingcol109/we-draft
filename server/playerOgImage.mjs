// server/playerOgImage.mjs
//
// A player page's search / link-preview image: a clean "scouting report"
// cover — his headshot cut-out, his name, a gold SCOUTING REPORT tag and
// his school's logo on We-Draft.com blue and gold. No stats on purpose:
// it has to read at thumbnail size and make someone want the report.
// The page itself keeps its own header; only og:image and the structured
// data point here. DRAFT — design still being worked on, not wired up yet.
//
// Three frames (Google's structured-data advice: 16:9, 4:3 and 1:1):
//   wide   1200 × 675   og:image — link previews, Discover
//   four3  1200 × 900
//   square 1200 × 1200  the small thumbnail beside a search result
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import { featureImage, plainImage } from "./firstPickImage.mjs";

const require = createRequire(import.meta.url);
const { renderPng, pngSize, measure } = require("./stream-manager/thumbnail");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FONT = "Bebas Neue";
const BLUE = "#0055a5";
const DEEP = "#002a57";
const GOLD = "#f6a21d";
export const FRAMES = { wide: [1200, 675], four3: [1200, 900], square: [1200, 1200] };

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// The largest size ≤ max at which text fits maxW.
const fit = (text, maxW, max) => Math.max(20, Math.min(max, Math.floor((maxW / Math.max(1, measure(text, 100))) * 100)));

// → { player, headshot, school } or null — by slug.
export async function playerOgOf(db, slug) {
  const snap = await db.collection("players").where("Slug", "==", slug).limit(1).get();
  if (snap.empty) return null;
  const pdoc = snap.docs[0];
  const player = pdoc.data();
  const ph = await db.collection("playerPhotos").doc(pdoc.id).get();
  const h = ph.exists ? ph.data().headshot : null;
  const headshot = typeof h === "string" ? h : h?.url;
  if (!headshot) return null;
  const sch = player.School ? await db.collection("schools").where("School", "==", player.School).limit(1).get() : null;
  return { player, headshot, school: sch?.docs[0]?.data() || {} };
}

const backdrop = (W, H) => `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${BLUE}"/><stop offset="0.6" stop-color="#00407f"/><stop offset="1" stop-color="${DEEP}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.30"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000" flood-opacity="0.45"/>
    </filter>
    <filter id="tshadow" x="-10%" y="-10%" width="120%" height="140%">
      <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000" flood-opacity="0.35"/>
    </filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>`;

// A gold stripe pair leaning right, behind him (cx: where it crosses mid-height).
const stripes = (cx, H) => {
  const lean = H * 0.33;
  const band = (x, w, o) => `<polygon points="${x - lean},${H} ${x + lean},0 ${x + lean + w},0 ${x - lean + w},${H}" fill="${GOLD}" opacity="${o}"/>`;
  return band(cx - 40, 70, 0.9) + band(cx + 150, 22, 0.45);
};

// The SCOUTING REPORT tag, athletic: a slanted gold block with slanted
// type, a white offset block behind it and three speed stripes trailing
// off the end. → { svg, w (stripes included), h }.
const tag = (x, y, size, text = "SCOUTING REPORT") => {
  // + its letter spacing, which measure() doesn't count.
  const tw = measure(text, size) + size * 0.05 * text.length;
  const h = size * 1.32, sl = h * 0.32, padX = size * 0.5;
  const bw = tw + padX * 2;
  const para = (px, py, w, fill, extra = "") => `<polygon points="${px + sl},${py} ${px + sl + w},${py} ${px + w},${py + h} ${px},${py + h}" fill="${fill}" ${extra}/>`;
  const off = Math.max(5, size * 0.11);
  let svg = para(x + off, y + off, bw, "#ffffff", 'opacity="0.95"') + para(x, y, bw, GOLD, 'filter="url(#tshadow)"');
  // Slanted type, sitting in the block.
  svg += `<g transform="translate(${x + sl * 0.55 + padX},${y + h * 0.79}) skewX(-14)"><text x="0" y="0" font-family="${FONT}" font-size="${size}" fill="${DEEP}" letter-spacing="${size * 0.05}">${esc(text)}</text></g>`;
  // Speed stripes, thinning out.
  let sx = x + bw + off + size * 0.32;
  [[0.34, 1], [0.22, 0.7], [0.12, 0.45]].forEach(([k, o]) => {
    const w = size * k;
    svg += `<polygon points="${sx + sl},${y} ${sx + sl + w},${y} ${sx + w},${y + h} ${sx},${y + h}" fill="${GOLD}" opacity="${o}"/>`;
    sx += w + size * 0.16;
  });
  return { svg, w: sx + sl - x, h: h + off };
};

// The school logo on a white badge (any logo reads on it, dark ones too).
const badge = (cx, cy, r, logo) => {
  if (!logo) return "";
  const k = Math.min((r * 1.25) / (logo.w || 1), (r * 1.25) / (logo.h || 1));
  const w = (logo.w || 1) * k, h = (logo.h || 1) * k;
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="${GOLD}" stroke-width="${r * 0.08}" filter="url(#tshadow)"/>`
    + `<image href="${logo.href}" x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}"/>`;
};

const photoAt = (photo, x, bottom, h) => {
  const w = Math.round((photo.w * h) / photo.h);
  return { svg: `<image href="${photo.href}" x="${x - w / 2}" y="${bottom - h}" width="${w}" height="${h}" preserveAspectRatio="none" filter="url(#shadow)"/>`, w };
};

const img = (im, x, y, w, extra = "") => im ? `<image href="${im.href}" x="${x}" y="${y}" width="${w}" height="${(w * im.h) / im.w}" ${extra}/>` : "";

// "QB  |  2027 / NFL DRAFT" — the position big in gold, the class stacked
// beside it in white, split by a gold rule. → { svg, w, h }.
const posBlock = (x, y, pos, year, size) => {
  const pw = measure(pos, size) + pos.length * size * 0.03;
  const small = Math.round(size * 0.42);
  const rx = x + pw + size * 0.22;
  const tx = rx + size * 0.22;
  const lines = [`${year}`, "NFL DRAFT"];
  const tw = Math.max(...lines.map((l) => measure(l, small) + l.length * 2));
  return {
    w: tx + tw - x, h: size,
    svg: `<text x="${x}" y="${y + size * 0.86}" font-family="${FONT}" font-size="${size}" fill="${GOLD}" letter-spacing="${size * 0.03}" filter="url(#tshadow)">${esc(pos)}</text>`
      + `<rect x="${rx}" y="${y + size * 0.1}" width="${Math.max(4, size * 0.05)}" height="${size * 0.76}" fill="${GOLD}"/>`
      + `<text x="${tx}" y="${y + size * 0.44}" font-family="${FONT}" font-size="${small}" fill="#fff" letter-spacing="2">${esc(lines[0])}</text>`
      + `<text x="${tx}" y="${y + size * 0.86}" font-family="${FONT}" font-size="${small}" fill="#fff" letter-spacing="2">${esc(lines[1])}</text>`,
  };
};

export function playerOgSvg(frame, { photo, wdLogo, schoolLogo, first, last, year, position }) {
  const [W, H] = FRAMES[frame];
  const bar = Math.round(H * 0.02);
  const pos = String(position || "").toUpperCase();
  let body = "";

  if (frame === "square") {
    // Him big and centered up top; name, info and tag in the bottom band.
    const bandY = H * 0.64;
    body += stripes(W * 0.5, H);
    body += `<ellipse cx="${W / 2}" cy="${H * 0.36}" rx="${W * 0.42}" ry="${H * 0.36}" fill="url(#glow)"/>`;
    body += photoAt(photo, W / 2, bandY, H * 0.6).svg;
    body += `<rect y="${bandY}" width="${W}" height="${H - bandY}" fill="${DEEP}" opacity="0.94"/>`;
    // School badge + QB | 2027 NFL DRAFT, straddling the band's top edge.
    const r = 44, gap = 24, ps = 92;
    const pb = posBlock(0, 0, pos, year, ps);
    const rowW = (schoolLogo ? r * 2 + gap : 0) + pb.w;
    const sx = (W - rowW) / 2, rowTop = bandY + 22;
    if (schoolLogo) body += badge(sx + r, rowTop + ps / 2, r, schoolLogo);
    body += `<g transform="translate(${sx + (schoolLogo ? r * 2 + gap : 0)},${rowTop})">${pb.svg}</g>`;
    const name = `${first} ${last}`.toUpperCase();
    const ns = fit(name, W - 120, 160);
    const nameY = rowTop + ps + ns * 0.92;
    body += `<text x="${W / 2}" y="${nameY}" text-anchor="middle" font-family="${FONT}" font-size="${ns}" fill="#fff" filter="url(#tshadow)">${esc(name)}</text>`;
    const t = tag(0, 0, 50);
    body += `<g transform="translate(${(W - t.w) / 2},${Math.min(H - bar - 26 - t.h, nameY + 26)})">${t.svg}</g>`;
    body += img(wdLogo, 40, 44, 340);
  } else {
    // The report on the left, him big on the right, head near the top.
    const ph = H * 0.95;
    const px = W * 0.76;
    body += stripes(px, H);
    body += `<ellipse cx="${px}" cy="${H * 0.45}" rx="${W * 0.27}" ry="${H * 0.55}" fill="url(#glow)"/>`;
    body += photoAt(photo, px, H - bar, ph).svg;
    const left = 52, maxW = W * 0.52, top = Math.round(H * 0.07);
    // Top: the tag.
    const t = tag(left, top, Math.round(H * 0.085));
    body += t.svg;
    // Bottom: school badge + QB | 2027 NFL DRAFT, then We-Draft.com, big.
    const ww = Math.round(W * 0.33);
    const wdH = (ww * (wdLogo?.h || 1)) / (wdLogo?.w || 1);
    const wdY = H - bar - 22 - wdH;
    const ps = Math.round(H * 0.14), r = Math.round(ps * 0.48);
    const rowTop = wdY - 22 - ps;
    if (schoolLogo) body += badge(left + r, rowTop + ps / 2, r, schoolLogo);
    body += posBlock(left + (schoolLogo ? r * 2 + 22 : 0), rowTop, pos, year, ps).svg;
    body += img(wdLogo, left, wdY, ww);
    // The name fills what's left between them, stacked.
    const nameTop = top + t.h + H * 0.02;
    const room = rowTop - 10 - nameTop;
    const ns = Math.min(fit(first.toUpperCase(), maxW, H * 0.3), fit(last.toUpperCase(), maxW, H * 0.3), room / 1.84);
    const nameY = nameTop + (room - ns * 1.84) / 2;
    body += `<text x="${left - ns * 0.02}" y="${nameY + ns * 0.9}" font-family="${FONT}" font-size="${ns}" fill="#fff" filter="url(#tshadow)">${esc(first.toUpperCase())}</text>`;
    body += `<text x="${left - ns * 0.02}" y="${nameY + ns * 1.8}" font-family="${FONT}" font-size="${ns}" fill="#fff" filter="url(#tshadow)">${esc(last.toUpperCase())}</text>`;
  }
  body += `<rect y="${H - bar}" width="${W}" height="${bar}" fill="${GOLD}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${backdrop(W, H)}${body}</svg>`;
}

// → { png, player } or null (no headshot, or it won't load).
export async function playerOgPng(db, slug, frame = "wide") {
  if (!FRAMES[frame]) return null;
  const found = await playerOgOf(db, slug);
  if (!found) return null;
  const photo = await featureImage(found.headshot);
  if (!photo) return null;
  const wd = fs.readFileSync(path.join(ROOT, "src", "assets", "Logo2.png"));
  const wdLogo = { href: `data:image/png;base64,${wd.toString("base64")}`, ...pngSize(wd) };
  const s = found.school;
  const logoUrl = s.Logo1 || s.Logo2 || "";
  const schoolLogo = logoUrl ? await plainImage(logoUrl) : null;
  const p = found.player;
  const svg = playerOgSvg(frame, { photo, wdLogo, schoolLogo, first: p.First || "", last: p.Last || "", year: p.Eligible || "", position: p.Position || "" });
  const { png } = renderPng(svg);
  return { png, player: p };
}
