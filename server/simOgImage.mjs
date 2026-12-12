// server/simOgImage.mjs
//
// The Draft Sim pages' search / link-preview images (user, 2026-12-11:
// "build images for all nfl team draft sims as well as the main that will
// really stick out on google … use all the sizes the way we did for player
// profiles"). The same frames as the scouting report covers
// (server/playerOgImage.mjs):
//   wide   1200 × 675   og:image — link previews, Discover
//   four3  1200 × 900
//   square 1200 × 1200  the small thumbnail beside a search result
//
// No players on them (user, 2026-12-11: "lets not use players on the sim
// images") — teams and type only:
// A team (/draftsim/{team}): its colors, its logo big, the slanted MOCK
// DRAFT SIMULATOR tag, its city and nickname, "DRAFT AS THE {NICK}".
// The main page (/draftsim, /draftsim/2028): We-Draft.com blue and gold,
// the tag, "{year} NFL DRAFT", over a wall of the 32 teams' logos.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import { plainImage } from "./firstPickImage.mjs";

const require = createRequire(import.meta.url);
const { renderPng, pngSize, measure } = require("./stream-manager/thumbnail");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FONT = "Bebas Neue";
const BLUE = "#0055a5";
const DEEP = "#002a57";
const GOLD = "#f6a21d";
export const FRAMES = { wide: [1200, 675], four3: [1200, 900], square: [1200, 1200] };

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fit = (text, maxW, max) => Math.max(20, Math.min(max, Math.floor((maxW / Math.max(1, measure(text, 100))) * 100)));

// Colors: luminance, and a team color bright enough to read on its dark
// backdrop (else gold) — as components/draftSim/simKit.jsx brightOf.
function lum(hex) {
  const m = String(hex || "").replace("#", "").match(/^([0-9a-f]{6})$/i);
  if (!m) return 0;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const hexOk = (c) => /^#?[0-9a-f]{6}$/i.test(String(c || ""));
const hex = (c, fb) => (hexOk(c) ? (String(c).startsWith("#") ? c : `#${c}`) : fb);
// A team with no light enough color (the Jets: green and black) gets white —
// gold would read as someone else's colors. A light accent's type takes the base.
// Never the backdrop's own color (base).
const brightOf = (base, ...cs) => cs.map((c) => hex(c, "")).find((c) => c && c.toLowerCase() !== String(base).toLowerCase() && lum(c) > 0.06) || "#ffffff";
// Its first color, dark enough for white type on it.
const baseOf = (c1, c2) => [hex(c1, ""), hex(c2, "")].find((c) => c && lum(c) < 0.25) || DEEP;
const inkOn = (c) => (lum(c) > 0.42 ? "#0b1220" : "#ffffff");

const defs = (base) => `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${base}"/><stop offset="0.62" stop-color="${base}" stop-opacity="0.82"/><stop offset="1" stop-color="#050b16"/>
    </linearGradient>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.32"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000" flood-opacity="0.5"/>
    </filter>
    <linearGradient id="fadeX" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.2" stop-color="#fff" stop-opacity="1"/>
      <stop offset="0.8" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <mask id="fade" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#fadeX)"/></mask>
    <filter id="tshadow" x="-10%" y="-10%" width="120%" height="140%">
      <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000" flood-opacity="0.4"/>
    </filter>
  </defs>`;

// The backdrop: the base color into near-black, fine diagonal hatching, and
// two accent stripes leaning right behind the cut-out (cx: where they cross
// mid-height).
function backdrop(W, H, base, accent, cx) {
  const lean = H * 0.33;
  const band = (x, w, o) => `<polygon points="${x - lean},${H} ${x + lean},0 ${x + lean + w},0 ${x - lean + w},${H}" fill="${accent}" opacity="${o}"/>`;
  let hatch = "";
  for (let x = -H; x < W + H; x += 26) hatch += `<line x1="${x}" y1="${H}" x2="${x + H}" y2="0" stroke="#fff" stroke-opacity="0.035" stroke-width="3"/>`;
  return `<rect width="${W}" height="${H}" fill="url(#bg)"/>${hatch}${band(cx - 40, 70, 0.85)}${band(cx + 150, 22, 0.4)}`;
}

// MOCK DRAFT SIMULATOR, athletic: a slanted block (fill) with slanted type,
// a white offset block behind it and speed stripes off the end → { svg, w, h }.
function tag(x, y, size, fill, text = "MOCK DRAFT SIMULATOR", ink = DEEP) {
  const tw = measure(text, size) + size * 0.05 * text.length;
  const h = size * 1.32, sl = h * 0.32, padX = size * 0.5;
  const bw = tw + padX * 2;
  const para = (px, py, w, f, extra = "") => `<polygon points="${px + sl},${py} ${px + sl + w},${py} ${px + w},${py + h} ${px},${py + h}" fill="${f}" ${extra}/>`;
  const off = Math.max(5, size * 0.11);
  const back = lum(fill) > 0.8 ? "#0b1220" : "#ffffff";
  let svg = para(x + off, y + off, bw, back, 'opacity="0.95"') + para(x, y, bw, fill, 'filter="url(#tshadow)"');
  svg += `<g transform="translate(${x + sl * 0.55 + padX},${y + h * 0.79}) skewX(-14)"><text x="0" y="0" font-family="${FONT}" font-size="${size}" fill="${inkOn(fill) === "#ffffff" ? "#ffffff" : ink}" letter-spacing="${size * 0.05}">${esc(text)}</text></g>`;
  let sx = x + bw + off + size * 0.32;
  [[0.34, 1], [0.22, 0.7], [0.12, 0.45]].forEach(([k, o]) => {
    const w = size * k;
    svg += `<polygon points="${sx + sl},${y} ${sx + sl + w},${y} ${sx + w},${y + h} ${sx},${y + h}" fill="${fill}" opacity="${o}"/>`;
    sx += w + size * 0.16;
  });
  return { svg, w: sx + sl - x, h: h + off };
}

// An image, fit into a w × h box (centered), or by height at a bottom edge.
const box = (im, x, y, w, h, extra = "") => {
  if (!im) return "";
  const iw = im.w || 1, ih = im.h || 1;
  const k = Math.min(w / iw, h / ih);
  return `<image href="${im.href}" x="${x + (w - iw * k) / 2}" y="${y + (h - ih * k) / 2}" width="${iw * k}" height="${ih * k}" ${extra}/>`;
};
const text = (x, y, size, fill, str, extra = "") => `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" fill="${fill}" ${extra}>${esc(str)}</text>`;

// ── A team ──
export function teamOgSvg(frame, { year, city, nick, base, accent, logo, wdLogo }) {
  const [W, H] = FRAMES[frame];
  const bar = Math.round(H * 0.022);
  const nickU = String(nick || "").toUpperCase();
  const cityU = String(city || "").toUpperCase();
  let body = "";
  if (frame === "square") {
    // The logo big up top; nickname and the tag in the band below.
    const cx = W * 0.5;
    body += backdrop(W, H, base, accent, cx);
    body += box(wdLogo, 44, 40, 300, 90);
    body += `<ellipse cx="${cx}" cy="${H * 0.38}" rx="${W * 0.42}" ry="${H * 0.3}" fill="url(#glow)"/>`;
    body += box(logo, W * 0.2, H * 0.12, W * 0.6, H * 0.46, 'filter="url(#shadow)"');
    const bandY = H * 0.63;
    body += `<rect y="${bandY}" width="${W}" height="${H - bandY}" fill="#050b16" opacity="0.9"/>`;
    body += `<rect y="${bandY}" width="${W}" height="6" fill="${accent}"/>`;
    const cs = 54;
    body += text(W / 2, bandY + 30 + cs * 0.86, cs, accent, cityU, `text-anchor="middle" letter-spacing="4"`);
    const ns = fit(nickU, W - 140, 200);
    const ny = bandY + 30 + cs + 6 + ns * 0.86;
    body += text(W / 2, ny, ns, "#ffffff", nickU, 'text-anchor="middle" filter="url(#tshadow)"');
    const t = tag(0, 0, 58, accent, `${year} MOCK DRAFT SIMULATOR`, base);
    body += `<g transform="translate(${(W - t.w) / 2},${Math.min(H - bar - 30 - t.h, ny + 30)})">${t.svg}</g>`;
  } else {
    // The page on the left, the logo big on the right.
    const px = W * 0.76;
    body += backdrop(W, H, base, accent, px);
    body += `<ellipse cx="${px}" cy="${H * 0.5}" rx="${W * 0.27}" ry="${H * 0.5}" fill="url(#glow)"/>`;
    body += box(logo, W * 0.56, H * 0.13, W * 0.4, H * 0.7, 'filter="url(#shadow)"');
    const left = 54, maxW = W * 0.52, top = Math.round(H * 0.08);
    const t = tag(left, top, Math.round(H * (frame === "four3" ? 0.062 : 0.072)), accent, "MOCK DRAFT SIMULATOR", base);
    body += t.svg;
    const cs = Math.round(H * 0.075);
    const cy = top + t.h + H * 0.06;
    body += text(left, cy + cs * 0.86, cs, accent, cityU, `letter-spacing="4" filter="url(#tshadow)"`);
    const ns = fit(nickU, maxW, H * 0.3);
    const ny = cy + cs + ns * 0.88;
    body += text(left - ns * 0.02, ny, ns, "#ffffff", nickU, 'filter="url(#tshadow)"');
    const ys = Math.round(H * 0.065);
    const yy = ny + H * 0.03;
    body += text(left, yy + ys * 0.86, ys, "#ffffff", `${year} NFL DRAFT`, `letter-spacing="3" opacity="0.92"`);
    const ss = Math.round(H * 0.048);
    body += text(left, yy + ys + ss * 1.3, ss, "#dbe4f0", `DRAFT AS THE ${nickU} · TRADES · LIVE GRADES`, `letter-spacing="2" opacity="0.9"`);
    const wdW = Math.round(W * 0.24);
    const wdH = (wdW * (wdLogo?.h || 1)) / (wdLogo?.w || 1);
    body += box(wdLogo, left, H - bar - 24 - wdH, wdW, wdH);
  }
  body += `<rect y="${H - bar}" width="${W}" height="${bar}" fill="${accent}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs(base)}${body}</svg>`;
}

// ── The main page ──
// A wall of the 32 logos, tilted, filling (x, y, w, h).
function logoWall(logos, x, y, w, h, cols, opacity) {
  const rows = Math.ceil(logos.length / cols);
  const cw = w / cols, ch = h / rows;
  let svg = "";
  logos.forEach((lg, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const shift = r % 2 ? cw / 2 : 0;
    svg += box(lg, x + c * cw + shift + cw * 0.14, y + r * ch + ch * 0.14, cw * 0.72, ch * 0.72);
  });
  return `<g opacity="${opacity}">${svg}</g>`;
}
export function mainOgSvg(frame, { year, wdLogo, logos }) {
  const [W, H] = FRAMES[frame];
  const bar = Math.round(H * 0.022);
  let body = "";
  if (frame === "square") {
    body += backdrop(W, H, BLUE, GOLD, W * 0.5);
    body += `<g transform="rotate(-10 ${W / 2} ${H / 2})">${logoWall(logos, -W * 0.15, -H * 0.1, W * 1.3, H * 1.2, 6, 0.22)}</g>`;
    body += `<rect width="${W}" height="${H}" fill="${DEEP}" opacity="0.35"/>`;
    const t = tag(0, 0, 70, GOLD);
    body += `<g transform="translate(${(W - t.w) / 2},${H * 0.16})">${t.svg}</g>`;
    const s1 = fit(String(year), W - 200, 330);
    body += text(W / 2, H * 0.3 + s1 * 0.86, s1, GOLD, String(year), 'text-anchor="middle" filter="url(#tshadow)"');
    const s2 = fit("NFL DRAFT", W - 160, 230);
    body += text(W / 2, H * 0.3 + s1 * 0.86 + s2 * 0.95, s2, "#ffffff", "NFL DRAFT", 'text-anchor="middle" filter="url(#tshadow)"');
    body += box(wdLogo, (W - 460) / 2, H - bar - 70 - 130, 460, 130);
  } else {
    body += backdrop(W, H, BLUE, GOLD, W * 0.74);
    body += `<g transform="rotate(-10 ${W * 0.75} ${H / 2})">${logoWall(logos, W * 0.44, -H * 0.2, W * 0.66, H * 1.4, 5, 0.9)}</g>`;
    // Fade the wall into the text side.
    body += `<defs><linearGradient id="wallfade" x1="0" y1="0" x2="1" y2="0"><stop offset="0.38" stop-color="${BLUE}" stop-opacity="1"/><stop offset="0.62" stop-color="${BLUE}" stop-opacity="0"/></linearGradient></defs>`;
    body += `<rect width="${W}" height="${H}" fill="url(#wallfade)"/>`;
    const left = 54, maxW = W * 0.5, top = Math.round(H * 0.08);
    const t = tag(left, top, Math.round(H * (frame === "four3" ? 0.062 : 0.072)), GOLD);
    body += t.svg;
    const y1 = top + t.h + H * 0.05;
    const s1 = fit(String(year), maxW, H * 0.3);
    body += text(left, y1 + s1 * 0.86, s1, GOLD, String(year), 'filter="url(#tshadow)"');
    const s2 = fit("NFL DRAFT", maxW, H * 0.2);
    body += text(left, y1 + s1 * 0.86 + s2 * 0.95, s2, "#ffffff", "NFL DRAFT", 'filter="url(#tshadow)"');
    const s3 = Math.round(H * 0.05);
    body += text(left, y1 + s1 * 0.86 + s2 * 0.95 + s3 * 1.5, s3, "#dbe4f0", "ALL 32 TEAMS · TRADES · LIVE GRADES", 'letter-spacing="2"');
    const wdW = Math.round(W * 0.26);
    const wdH = (wdW * (wdLogo?.h || 1)) / (wdLogo?.w || 1);
    body += box(wdLogo, left, H - bar - 26 - wdH, wdW, wdH);
  }
  body += `<rect y="${H - bar}" width="${W}" height="${bar}" fill="${GOLD}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs(BLUE)}${body}</svg>`;
}

const wdLogoImage = () => {
  const wd = fs.readFileSync(path.join(ROOT, "src", "assets", "Logo2.png"));
  return { href: `data:image/png;base64,${wd.toString("base64")}`, ...pngSize(wd) };
};
// A logo, sized (a square guess when its size can't be read).
const logoImage = async (url) => {
  if (!url) return null;
  const im = await plainImage(url).catch(() => null);
  return im ? { ...im, w: im.w || 512, h: im.h || 512 } : null;
};

// → png or null. team: "NYJ"; year: "2027".
export async function teamOgPng(db, team, year, frame = "wide") {
  if (!FRAMES[frame]) return null;
  const t = (await db.collection("nfl").doc(team).get()).data();
  if (!t) return null;
  const base = baseOf(t.Color1, t.Color2);
  const svg = teamOgSvg(frame, {
    year, city: t.City || "", nick: t.Team || team, base, accent: brightOf(base, t.Color2, t.Color1, t.Color3),
    logo: await logoImage(t.LogoDark || t.Logo1), wdLogo: wdLogoImage(),
  });
  return renderPng(svg).png;
}

export async function mainOgPng(db, year, frame = "wide") {
  if (!FRAMES[frame]) return null;
  const teams = (await db.collection("nfl").get()).docs.map((d) => d.data()).sort((a, b) => String(a.Team).localeCompare(String(b.Team)));
  const logos = (await Promise.all(teams.map((t) => logoImage(t.LogoDark || t.Logo1)))).filter(Boolean);
  return renderPng(mainOgSvg(frame, { year, wdLogo: wdLogoImage(), logos })).png;
}
