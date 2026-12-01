// src/utils/youtube/gameReviewFrame.js
//
// The Game Review frame (user, 2026-11-30: "match the vibe of the new draft
// videos … default should be school colors"). The Draft Breakdown frame's
// look (AdminDraftBreakdowns.jsx) — Bebas Neue + Barlow Condensed, a striped
// gradient ground, accent-edged windows, a panel under the face cam, a bar
// along the bottom, the We-Draft logo bottom right — in his school's colors
// by default (palette "site" = the site's blue and gold).
//
//   film window  1440×810 at (36, 150)  — 1080p footage at 75%
//   face cam      384×216 at (1500, 36) — 1080p webcam at 20%
//   header       his school's logo, his name, POS · SCHOOL · CLASS, a GAME REVIEW pill
//   panel        THE GAMES: a card a game picked (up to 3 — default his last 2):
//                the opponent's logo on a white disc, @ / VS NAME, the date, a W / L
//                score pill, his line as tiles (six, three across; yards lit)
//   bottom bar   the play on screen: its opponent, the year, PLAY n OF N.
//                No section numbers in the graphic (user, 2026-11-30).
//
// Both windows are cut out (transparent): the film and face cam go under it.
// drawFrame(canvas, input, state, images) is synchronous once the images are
// loaded (frameImages); the fonts via ensureFrameFonts().
//   input  { first, last, pos, school, cls, colors: { Color1, Color2 }, palette, logo, wdLogo,
//            season, games: [{ opp, at, date, result, score, logo, logoLight, stats: [{ label, value, hi }] }] }
//   state  { play: { n, total, opp, year, kind, logo } | null }
import { loadDataImage } from "../../components/SocialMakerKit";
import { playAt } from "../film/liveEdit";
import { drawProgressBar } from "../video/progressBar";

export const GR_VID = { x: 36, y: 150, w: 1440, h: 810 };
export const GR_FACE = { x: 1500, y: 36, w: 384, h: 216 };
export const PANEL = { x: 1500, y: 276, w: 384, h: 684 };
const TRACK = { x: 36, y: 980, w: 1440, h: 64 };
const W = 1920;
const H = 1080;
const SITE = { BLUE: "#0055a5", NAVY: "#00264d", DEEP: "#001833", GOLD: "#f6a21d" };
const FONTS_CSS = "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700;800&family=Bebas+Neue&family=Montserrat:wght@900&display=block";
const DISP = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const BODY = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const disp = (s) => `${s}px ${DISP}`;
const body = (s, w = 800) => `${w} ${s}px ${BODY}`;

let fontsReady = null;
export function ensureFrameFonts() {
  if (fontsReady) return fontsReady;
  fontsReady = new Promise((resolve) => {
    const load = () => Promise.all([disp(40), body(30, 800), body(30, 700)].map((f) => document.fonts.load(f))).then(resolve, resolve);
    let link = document.querySelector(`link[href="${FONTS_CSS}"]`);
    if (link) { load(); return; }
    link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = FONTS_CSS;
    link.onload = load;
    link.onerror = resolve;
    document.head.appendChild(link);
    setTimeout(resolve, 5000);
  });
  return fontsReady;
}

const isHex = (h) => /^#?[0-9a-f]{6}$/i.test(String(h || "").trim());
const norm = (h) => `#${String(h).trim().replace("#", "").toLowerCase()}`;
const lum = (hex) => { const n = parseInt(norm(hex).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); };
const darken = (hex, k) => { const n = parseInt(norm(hex).slice(1), 16); const ch = (v) => Math.round(v * (1 - k)).toString(16).padStart(2, "0"); return `#${ch(n >> 16)}${ch((n >> 8) & 255)}${ch(n & 255)}`; };
const alpha = (hex, a) => { const n = parseInt(norm(hex).slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

/** The theme: his school's (the darker color the ground, the lighter the accent — white if none), or the site's. */
export function frameTheme(colors, palette = "school") {
  if (palette === "site") return SITE;
  const c1 = isHex(colors?.Color1) ? norm(colors.Color1) : "";
  const c2 = isHex(colors?.Color2) ? norm(colors.Color2) : "";
  const primary = [c1, c2].find((c) => c && lum(c) < 0.5);
  if (!primary) return SITE;
  const other = primary === c1 ? c2 : c1;
  const accent = other && lum(other) >= 0.45 ? other : "#ffffff";
  return { BLUE: primary, NAVY: darken(primary, 0.5), DEEP: darken(primary, 0.72), GOLD: accent };
}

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
function contain(ctx, img, x, y, w, h, a = 1) {
  if (!img?.width) return;
  const s = Math.min(w / img.width, h / img.height);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s);
  ctx.restore();
}
function frameBox(ctx, box, color, bw, r) {
  rr(ctx, box.x - bw, box.y - bw, box.w + bw * 2, box.h + bw * 2, r + bw);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.save();
  rr(ctx, box.x, box.y, box.w, box.h, r);
  ctx.clip();
  ctx.clearRect(box.x, box.y, box.w, box.h);
  ctx.restore();
}
// The thumbnail's halftone (gamereview.js — user, 2026-12-01: "change the background of this video
// from diagonal stripes to the dots similar to the thumb"): a grid of dots, biggest up and right of
// the middle, shrinking away toward the bottom left. a: their opacity; gap: the grid's pitch.
function halftoneGround(ctx, x, y, w, h, color, a = 0.45, gap = 34) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.globalAlpha *= a;
  for (let row = 0; row * gap * 0.866 < h + gap; row += 1) {
    const py = y + row * gap * 0.866;
    for (let col = 0; col * gap < w + gap; col += 1) {
      const px = x + col * gap + (row % 2 ? gap / 2 : 0);
      const dx = (px - (x + w * 0.6)) / w;
      const dy = (py - (y + h * 0.3)) / h;
      const f = Math.max(0, 1 - Math.sqrt(dx * dx * 1.1 + dy * dy * 1.6) * 1.15);
      const r = gap * 0.42 * (0.25 + 0.75 * f);
      if (r < 1.2) continue; // eslint-disable-line no-continue
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Loads the images a frame needs: { [url]: HTMLImageElement } (a miss is left out).
 *  Read as data (loadDataImage), so the canvas stays clean for the MP4 export. */
const imgCache = new Map();
export function loadFrameImage(url) {
  if (!url) return Promise.resolve(null);
  if (!imgCache.has(url)) {
    imgCache.set(url, loadDataImage(url).then((d) => (!d?.href ? null : new Promise((res) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = d.href;
    }))).catch(() => null));
  }
  return imgCache.get(url);
}
export async function frameImages(urls) {
  const list = [...new Set(urls.filter(Boolean))];
  const got = await Promise.all(list.map(loadFrameImage));
  return Object.fromEntries(list.map((u, i) => [u, got[i]]).filter(([, v]) => v));
}

// The side panel's plugs (drawn over the panel, inside its clip):
//   wedraft  the We-Draft logo, GRADE HIM YOURSELF, the grade letters (A lit), what's there
//            (scouting report · film · stats) and WE-DRAFT.COM on the accent at the foot
//   youtube  a play button, SUBSCRIBE, NEW GAME REVIEWS EVERY WEEK, the channel, LIKE ·
//            COMMENT · TURN ON THE BELL and a red SUBSCRIBE button at the foot
function panelPlug(ctx, kind, input, images, th, ink) {
  const { x, y, w, h } = PANEL;
  const { NAVY, DEEP, GOLD } = th;
  const pg = ctx.createLinearGradient(x, y, x, y + h);
  pg.addColorStop(0, NAVY);
  pg.addColorStop(1, DEEP);
  ctx.fillStyle = pg;
  ctx.fillRect(x, y, w, h);
  const cx = x + w / 2;
  const pill = (text, py, bg, fg, ph2 = 70) => {
    rr(ctx, x + 22, py, w - 44, ph2, ph2 / 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.fillStyle = fg;
    fit(ctx, text, cx, py + ph2 / 2 + 14, w - 80, 42, 18, "center");
  };
  if (kind === "wedraft") {
    contain(ctx, images[input.wdLogo], x + 30, y + 34, w - 60, 86);
    ctx.fillStyle = "#ffffff";
    fit(ctx, "GRADE", x + 30, y + 214, w - 60, 98, 40);
    fit(ctx, "HIM", x + 30, y + 304, w - 60, 98, 40);
    ctx.fillStyle = GOLD;
    fit(ctx, "YOURSELF", x + 30, y + 394, w - 60, 98, 40);
    // The grades, A lit.
    const letters = ["A", "B", "C", "D", "F"];
    const gw = (w - 60 - 4 * 10) / 5;
    letters.forEach((l, i) => {
      const gx = x + 30 + i * (gw + 10);
      rr(ctx, gx, y + 428, gw, gw, 10);
      ctx.fillStyle = i ? alpha("#ffffff", 0.1) : GOLD;
      ctx.fill();
      ctx.fillStyle = i ? alpha("#ffffff", 0.75) : ink;
      fit(ctx, l, gx + gw / 2, y + 428 + gw * 0.72, gw - 10, gw * 0.7, 14, "center");
    });
    ctx.fillStyle = alpha("#ffffff", 0.8);
    ctx.letterSpacing = "1.5px";
    fit(ctx, "SCOUTING REPORT · FILM · STATS", cx, y + 428 + gw + 44, w - 50, 24, 12, "center", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
    pill("WE-DRAFT.COM", y + h - 96, GOLD, ink);
  } else {
    // The play button.
    const bw = 150;
    const bh = 104;
    rr(ctx, cx - bw / 2, y + 40, bw, bh, 28);
    ctx.fillStyle = "#ff0033";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 20, y + 40 + bh / 2 - 26);
    ctx.lineTo(cx + 30, y + 40 + bh / 2);
    ctx.lineTo(cx - 20, y + 40 + bh / 2 + 26);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    fit(ctx, "SUBSCRIBE", cx, y + 240, w - 50, 92, 40, "center");
    ctx.fillStyle = GOLD;
    fit(ctx, "NEW GAME REVIEWS", cx, y + 300, w - 50, 46, 20, "center");
    fit(ctx, "EVERY WEEK", cx, y + 346, w - 50, 46, 20, "center");
    ctx.fillStyle = alpha("#ffffff", 0.85);
    ctx.letterSpacing = "2px";
    fit(ctx, String(input.channel || "KING COLD SPORTS").toUpperCase(), cx, y + 410, w - 50, 26, 12, "center", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
    ["LIKE", "COMMENT", "TURN ON THE BELL"].forEach((l, i) => {
      const ly = y + 446 + i * 50;
      rr(ctx, x + 40, ly, w - 80, 40, 20);
      ctx.fillStyle = alpha("#ffffff", 0.1);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      fit(ctx, l, cx, ly + 30, w - 110, 28, 12, "center");
    });
    pill("SUBSCRIBE", y + h - 96, "#ff0033", "#ffffff");
  }
}

// The film window's YouTube end screen (user, 2026-12-01: "the youtube screen plug should feel
// better at the end it just takes up space right now"): laid out for YouTube's own end-screen
// elements — THANKS FOR WATCHING / SUBSCRIBE FOR NEW GAME REVIEWS EVERY WEEK up top, two video
// slots (WATCH NEXT · MORE GAME REVIEWS — drop YouTube's video elements on them in Studio), a
// subscribe circle for the channel button, and the We-Draft line at the foot. A circle opens
// from the middle onto it, the words drop in, the slots rise in one after the other with a light
// sweeping across them, the circle pops with a ring pulsing out of it, then the We-Draft line.
function windowPlug(ctx, input, images, th, ink, { p = 1, tt = 9 }) {
  const { x, y, w, h } = GR_VID;
  const { NAVY, DEEP, GOLD } = th;
  ctx.save();
  rr(ctx, x, y, w, h, 12);
  ctx.clip();
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, Math.hypot(w, h) * 0.55 * ease(p * 1.4), 0, Math.PI * 2);
  ctx.clip();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, NAVY);
  g.addColorStop(1, DEEP);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  const glow = ctx.createRadialGradient(x + w / 2, y + h * 0.55, 0, x + w / 2, y + h * 0.55, w * 0.6);
  glow.addColorStop(0, alpha(GOLD, 0.16));
  glow.addColorStop(1, alpha(GOLD, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  const on = (a, d = 0.45) => ease((tt - a) / d);
  const cx = x + w / 2;
  // The words.
  {
    const q = on(0.2);
    if (q > 0) {
      ctx.save();
      ctx.globalAlpha = q;
      ctx.translate(0, -30 * (1 - q));
      ctx.fillStyle = GOLD;
      ctx.letterSpacing = "6px";
      fit(ctx, "THANKS FOR WATCHING", cx, y + 92, w - 200, 34, 16, "center", (s) => body(s, 800));
      ctx.letterSpacing = "0px";
      ctx.fillStyle = "#ffffff";
      fit(ctx, "SUBSCRIBE FOR NEW GAME REVIEWS EVERY WEEK", cx, y + 162, w - 160, 66, 30, "center");
      ctx.restore();
    }
  }
  // The two video slots and the subscribe circle.
  const sw = 470;
  const sh = (sw * 9) / 16;
  const sy = y + 230;
  const slots = [{ sx: x + 70, label: "WATCH NEXT", a: 0.45 }, { sx: x + 70 + sw + 40, label: "MORE GAME REVIEWS", a: 0.6 }];
  slots.forEach(({ sx, label, a }) => {
    const q = on(a, 0.5);
    if (q <= 0) return;
    ctx.save();
    ctx.globalAlpha = q;
    ctx.translate(0, 60 * (1 - q));
    rr(ctx, sx, sy, sw, sh, 18);
    ctx.fillStyle = alpha("#000000", 0.28);
    ctx.fill();
    ctx.setLineDash([14, 10]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = alpha("#ffffff", 0.45);
    ctx.stroke();
    ctx.setLineDash([]);
    // A light across it, once.
    const lq = clamp01((tt - a - 0.35) / 0.6);
    if (lq > 0 && lq < 1) {
      ctx.save();
      rr(ctx, sx, sy, sw, sh, 18);
      ctx.clip();
      const lxp = sx - 200 + (sw + 400) * lq;
      const lg = ctx.createLinearGradient(lxp - 120, 0, lxp + 120, 0);
      lg.addColorStop(0, "rgba(255,255,255,0)");
      lg.addColorStop(0.5, "rgba(255,255,255,0.18)");
      lg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = lg;
      ctx.fillRect(sx, sy, sw, sh);
      ctx.restore();
    }
    // A play mark in the middle, the label under it.
    ctx.beginPath();
    ctx.arc(sx + sw / 2, sy + sh / 2 - 16, 38, 0, Math.PI * 2);
    ctx.fillStyle = alpha("#ffffff", 0.14);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sx + sw / 2 - 12, sy + sh / 2 - 36);
    ctx.lineTo(sx + sw / 2 + 20, sy + sh / 2 - 16);
    ctx.lineTo(sx + sw / 2 - 12, sy + sh / 2 + 4);
    ctx.closePath();
    ctx.fillStyle = alpha("#ffffff", 0.8);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    fit(ctx, label, sx + sw / 2, sy + sh / 2 + 66, sw - 40, 40, 18, "center");
    ctx.restore();
  });
  {
    const ccx = x + 70 + sw * 2 + 40 + (w - 70 - (70 + sw * 2 + 40)) / 2;
    const ccy = sy + sh / 2 - 10;
    const R = 112;
    const bp = clamp01((tt - 0.8) / 0.45);
    if (bp > 0) {
      const c = 2.2;
      const q = bp - 1;
      const pop = 1 + (c + 1) * q * q * q + c * q * q;
      // The ring pulsing out of it.
      const ring = ((Math.max(0, tt - 1.25)) % 1.6) / 1.6;
      if (tt > 1.25) {
        ctx.beginPath();
        ctx.arc(ccx, ccy, R * (1 + 0.45 * ring), 0, Math.PI * 2);
        ctx.lineWidth = 6 * (1 - ring);
        ctx.strokeStyle = alpha("#ff0033", 0.8 * (1 - ring));
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(ccx, ccy);
      ctx.scale(pop, pop);
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fillStyle = alpha("#000000", 0.3);
      ctx.fill();
      ctx.setLineDash([12, 9]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = alpha("#ffffff", 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      rr(ctx, -52, -36, 104, 72, 20);
      ctx.fillStyle = "#ff0033";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-14, -18);
      ctx.lineTo(22, 0);
      ctx.lineTo(-14, 18);
      ctx.closePath();
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = clamp01(bp * 1.5);
      ctx.fillStyle = "#ffffff";
      fit(ctx, "SUBSCRIBE", ccx, ccy + R + 56, 280, 46, 20, "center");
      ctx.fillStyle = alpha("#ffffff", 0.75);
      ctx.letterSpacing = "2px";
      fit(ctx, String(input.channel || "KING COLD SPORTS").toUpperCase(), ccx, ccy + R + 88, 280, 22, 12, "center", (s) => body(s, 800));
      ctx.letterSpacing = "0px";
      ctx.restore();
    }
  }
  // The We-Draft line.
  {
    const q = on(1.15, 0.5);
    if (q > 0) {
      ctx.save();
      ctx.globalAlpha = q;
      const pw = 900 * (0.6 + 0.4 * q);
      rr(ctx, cx - pw / 2, y + h - 104, pw, 62, 31);
      ctx.fillStyle = GOLD;
      ctx.fill();
      ctx.fillStyle = ink;
      fit(ctx, `GRADE ${String(input.first || "HIM").toUpperCase()} YOURSELF ON WE-DRAFT.COM`, cx, y + h - 60, pw - 50, 36, 14, "center");
      ctx.restore();
    }
  }
  ctx.restore();
}

export function drawFrame(canvas, input, state = {}, images = {}) {
  const ctx = canvas.getContext("2d");
  const th = frameTheme(input.colors, input.palette);
  const { BLUE, NAVY, DEEP, GOLD } = th;
  const ink = lum(GOLD) > 0.6 ? NAVY : "#ffffff"; // words on the accent
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  // The ground.
  const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
  g.addColorStop(0, BLUE);
  g.addColorStop(1, NAVY);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  halftoneGround(ctx, 0, 0, W, H, GOLD, 0.45);

  // The header: logo, name, line, the pill.
  const logo = images[input.logo];
  if (logo && !state.hideName) contain(ctx, logo, 36, 24, 104, 104);
  const x0 = logo ? 160 : GR_VID.x;
  ctx.font = disp(36);
  const badge = "GAME REVIEW";
  const bw = ctx.measureText(badge).width + 60;
  const bx = GR_VID.x + GR_VID.w - bw;
  rr(ctx, bx, 50, bw, 58, 29);
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.fillStyle = ink;
  fit(ctx, badge, bx + bw / 2, 92, bw - 30, 36, 18, "center");
  if (!state.hideName) {
    ctx.fillStyle = "#ffffff";
    fit(ctx, `${input.first || ""} ${input.last || ""}`.trim().toUpperCase() || "PLAYER NAME", x0, 98, bx - x0 - 30, 96, 40);
    ctx.fillStyle = GOLD;
    ctx.letterSpacing = "1px";
    fit(ctx, [input.pos, input.school, input.cls && `${input.cls} DRAFT CLASS`].filter(Boolean).join("  ·  ").toUpperCase(), x0 + 2, 133, bx - x0 - 30, 26, 14, "left", (s) => body(s));
    ctx.letterSpacing = "0px";
  }

  // The film window.
  frameBox(ctx, GR_VID, GOLD, 6, 12);
  // The wrap-up's YouTube plug in the film window (user, 2026-12-01: "the wrap-up chapter should
  // have a youtube plug where the film is"): state.window { p (its coming in, 0–1), tt (seconds on) }.
  if (state.window) windowPlug(ctx, input, images, th, ink, state.window);

  // The panel: THE GAMES — one card a game picked (user, 2026-11-30: "show
  // rushing yards, make the side graphic look a lot better"): a header strip
  // (the opponent's logo on a white disc, @ / VS NAME, the date, a W / L
  // score pill), then his line as tiles — six, three across; the big ones
  // (yards) lit in the accent.
  const { x, y, w, h } = PANEL;
  // On top of the dotted ground, not part of it (user, 2026-12-01): plain inside, a soft shadow under it.
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  rr(ctx, x - 5, y - 5, w + 10, h + 10, 20);
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 15);
  ctx.save();
  ctx.clip();
  const pg = ctx.createLinearGradient(x, y, x, y + h);
  pg.addColorStop(0, NAVY);
  pg.addColorStop(1, DEEP);
  ctx.fillStyle = pg;
  ctx.fillRect(x, y, w, h);
  const games = (input.games || []).slice(0, 3);
  // The ribbon: THE GAMES + the season.
  const RH = 76;
  ctx.fillStyle = GOLD;
  ctx.fillRect(x, y, w, RH);
  ctx.fillStyle = ink;
  const title = games.length === 1 ? "THE GAME" : "THE GAMES";
  const tsz = fit(ctx, title, x + 24, y + RH / 2 + 20, w - 150, 56, 24);
  if (input.season) {
    ctx.font = disp(tsz);
    ctx.globalAlpha = 0.55;
    fit(ctx, String(input.season), x + w - 24, y + RH / 2 + 20, 110, 44, 20, "right");
    ctx.globalAlpha = 1;
  }
  const cx = x + w / 2;
  if (!games.length) {
    ctx.fillStyle = alpha("#ffffff", 0.5);
    fit(ctx, "PICK HIS GAMES", cx, y + 330, w - 60, 40, 16, "center");
  } else {
    const pad = 14;
    const gap = 12;
    const top = y + RH + pad;
    const ch = (h - RH - pad * 2 - gap * (games.length - 1)) / games.length;
    games.forEach((gm, gi) => {
      const gx = x + pad;
      const gw = w - pad * 2;
      const gy = top + gi * (ch + gap);
      // The card.
      rr(ctx, gx, gy, gw, ch, 14);
      ctx.fillStyle = alpha("#ffffff", 0.07);
      ctx.fill();
      ctx.strokeStyle = alpha("#ffffff", 0.14);
      ctx.lineWidth = 2;
      ctx.stroke();
      // Its header: logo disc, name + date, result.
      const hh = games.length === 3 ? 58 : 70;
      const d = hh - 14;
      const dx = gx + 10 + d / 2;
      const dy = gy + hh / 2;
      ctx.beginPath();
      ctx.arc(dx, dy, d / 2, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      const ol = images[gm.logoLight || gm.logo];
      if (ol) contain(ctx, ol, dx - d * 0.36, dy - d * 0.36, d * 0.72, d * 0.72);
      else { ctx.fillStyle = NAVY; fit(ctx, String(gm.opp || "?").slice(0, 3).toUpperCase(), dx, dy + d * 0.16, d - 8, d * 0.42, 10, "center"); }
      const res = [gm.result, gm.score].filter(Boolean).join(" ");
      ctx.font = disp(28);
      const rw = res ? ctx.measureText(res).width + 26 : 0;
      if (res) {
        rr(ctx, gx + gw - 10 - rw, dy - 18, rw, 36, 18);
        ctx.fillStyle = gm.result === "W" ? "#1e9e57" : gm.result === "L" ? "#c0392b" : alpha("#ffffff", 0.2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        fit(ctx, res, gx + gw - 10 - rw / 2, dy + 10, rw - 12, 28, 14, "center");
      }
      const nx = dx + d / 2 + 12;
      const nw = gx + gw - 10 - rw - 10 - nx;
      ctx.fillStyle = "#ffffff";
      fit(ctx, `${gm.at === "@" ? "@" : "VS"} ${String(gm.opp || "").toUpperCase()}`, nx, dy + (gm.date ? 4 : 12), nw, games.length === 3 ? 30 : 36, 16);
      if (gm.date) {
        ctx.fillStyle = alpha("#ffffff", 0.6);
        ctx.letterSpacing = "1px";
        fit(ctx, String(gm.date).toUpperCase(), nx, dy + 26, nw, 18, 10, "left", (s) => body(s, 700));
        ctx.letterSpacing = "0px";
      }
      // His line: tiles, three across.
      const stats = (gm.stats || []).slice(0, 6);
      if (!stats.length) {
        ctx.fillStyle = alpha("#ffffff", 0.45);
        fit(ctx, "NO STATS", gx + gw / 2, gy + hh + (ch - hh) / 2 + 10, gw - 20, 26, 12, "center");
        return;
      }
      const cols = stats.length <= 4 ? 2 : 3;
      const rows = Math.ceil(stats.length / cols);
      const tg = 8;
      const ax = gx + 10;
      const aw = gw - 20;
      const ay = gy + hh;
      const ah = ch - hh - 10;
      const tw = (aw - tg * (cols - 1)) / cols;
      const th2 = (ah - tg * (rows - 1)) / rows;
      stats.forEach((st, si) => {
        const tx = ax + (si % cols) * (tw + tg);
        const ty = ay + Math.floor(si / cols) * (th2 + tg);
        rr(ctx, tx, ty, tw, th2, 10);
        ctx.fillStyle = st.hi ? alpha(GOLD, 0.95) : alpha("#000000", 0.28);
        ctx.fill();
        const vsz = Math.max(22, Math.min(54, Math.round(th2 * 0.52)));
        ctx.fillStyle = st.hi ? ink : "#ffffff";
        fit(ctx, String(st.value), tx + tw / 2, ty + th2 * 0.56, tw - 12, vsz, 16, "center");
        ctx.fillStyle = st.hi ? ink : GOLD;
        ctx.globalAlpha = st.hi ? 0.85 : 1;
        ctx.letterSpacing = "1px";
        fit(ctx, String(st.label).toUpperCase(), tx + tw / 2, ty + th2 * 0.56 + Math.max(15, th2 * 0.28), tw - 10, Math.max(12, Math.min(18, Math.round(th2 * 0.19))), 9, "center", (s) => body(s));
        ctx.letterSpacing = "0px";
        ctx.globalAlpha = 1;
      });
    });
  }
  // A plug instead of THE GAMES (state.panel — user, 2026-12-01: "options for we-draft plugs and youtube plugs").
  if (state.panel === "wedraft" || state.panel === "youtube") panelPlug(ctx, state.panel, input, images, th, ink);
  ctx.restore();

  // The YouTube-style progress bar takes the whole bottom (state.scrub — drawScrubber, drawn live
  // over this frame each moment): no chapter bar, no We-Draft logo here then.
  if (state.scrub) { frameBox(ctx, GR_FACE, GOLD, 5, 14); return; }
  // The bar along the bottom: the play on screen (no sections in the graphic — user, 2026-11-30).
  const play = state.play;
  rr(ctx, TRACK.x, TRACK.y, TRACK.w, TRACK.h, TRACK.h / 2);
  ctx.fillStyle = alpha("#000000", 0.22);
  ctx.fill();
  ctx.strokeStyle = alpha("#ffffff", 0.3);
  ctx.lineWidth = 3;
  ctx.stroke();
  // The chapter on (user, 2026-12-01: the chapter names "will be displayed in bottom part of the
  // screen instead of plays"): its name, and CHAPTER n on the accent at the right end.
  if (state.chapter) {
    const ch = state.chapter;
    ctx.font = disp(38);
    const ct = ch.total > 1 ? `CHAPTER ${ch.n}` : "GAME REVIEW";
    const cw = ctx.measureText(ct).width + 56;
    rr(ctx, TRACK.x + TRACK.w - cw, TRACK.y, cw, TRACK.h, TRACK.h / 2);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = ink;
    fit(ctx, ct, TRACK.x + TRACK.w - cw / 2, TRACK.y + TRACK.h / 2 + 13, cw - 24, 38, 16, "center");
    ctx.fillStyle = GOLD;
    rr(ctx, TRACK.x + 26, TRACK.y + 16, 8, TRACK.h - 32, 4);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    fit(ctx, String(ch.label || "").toUpperCase(), TRACK.x + 50, TRACK.y + TRACK.h / 2 + 14, TRACK.w - cw - 80, 42, 18);
  } else if (play) {
    const pl = images[play.logo];
    let tx = TRACK.x + 28;
    if (pl) { contain(ctx, pl, tx, TRACK.y + 8, 48, 48); tx += 62; }
    const opp = play.kind === "hs" ? "HIGH SCHOOL FILM" : `VS ${String(play.opp || "").toUpperCase()}`;
    ctx.fillStyle = "#ffffff";
    const sz = fit(ctx, opp, tx, TRACK.y + TRACK.h / 2 + 13, TRACK.w * 0.55, 40, 18);
    ctx.font = disp(sz);
    const ow = Math.min(ctx.measureText(opp).width, TRACK.w * 0.55);
    if (play.year) { ctx.fillStyle = GOLD; fit(ctx, String(play.year), tx + ow + 16, TRACK.y + TRACK.h / 2 + 13, 120, sz, 18); }
    // PLAY n OF N, on the accent at the right end.
    const pt = `PLAY ${play.n}${play.total ? ` OF ${play.total}` : ""}`;
    ctx.font = disp(38);
    const pw = ctx.measureText(pt).width + 56;
    rr(ctx, TRACK.x + TRACK.w - pw, TRACK.y, pw, TRACK.h, TRACK.h / 2);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = ink;
    fit(ctx, pt, TRACK.x + TRACK.w - pw / 2, TRACK.y + TRACK.h / 2 + 13, pw - 24, 38, 16, "center");
  } else {
    ctx.fillStyle = alpha("#ffffff", 0.75);
    fit(ctx, "GAME REVIEW", TRACK.x + TRACK.w / 2, TRACK.y + TRACK.h / 2 + 12, TRACK.w - 60, 34, 16, "center");
  }
  contain(ctx, images[input.wdLogo], PANEL.x, TRACK.y, PANEL.w, TRACK.h);

  // The face cam window last (its edge over everything).
  frameBox(ctx, GR_FACE, GOLD, 5, 14);
}

// ── The progress bar (user, 2026-12-01) — the shared one (utils/video/progressBar.js) in his
// theme. Drawn over this frame every moment (state.scrub leaves the bottom clear for it).
//   opts { t, total, chapters: [{ t, id, label }], icons, featured, images }
export function drawScrubber(ctx, input, opts = {}) {
  const th = frameTheme(input.colors, input.palette);
  drawProgressBar(ctx, { accent: th.GOLD, dark: th.NAVY, ...opts });
}

/** The frame's state at video time t: the play on screen (from the clips'
 *  marks — one recording is one clip, its plays inside it), n of total. */
export function frameStateAt(clips, t, logoOf = () => "") {
  const p = playAt(clips, t);
  if (!p) return { play: null };
  return { play: { n: p.n, total: p.total, opp: p.opp, year: p.year, kind: p.kind, logo: logoOf(p.opp) } };
}

// ── The open (user, 2026-12-01: "more graphic based rather than stats …
// capture the excitement, then we will play his high school film. this should
// last 30 seconds then transition better into the rest of the video"). The
// video's first `dur` seconds (30 by default), in three acts:
//
//   1. THE HYPE (0 – OPEN_S)   a full-screen graphic, no film: a white flash,
//      light rays, his cutout slamming in with a trail, his number huge behind
//      him, FIRST / LAST slammed in (each hit shakes the screen and flashes),
//      the recruiting stars stamped one by one + a NO. 1 IN THE NATION ribbon,
//      his school's logo stamped, then the whole thing splits on a diagonal
//      and flies apart — the film is under it.
//   2. THE TAPE (OPEN_S – dur − ZOOM_S)   his film FULL SCREEN (what was
//      playing in the studio: his high school film), a HIGH SCHOOL TAPE tag
//      up top, and lower thirds taking turns: his name · position · size, his
//      recruiting, where he's from, where he is now.
//   3. THE ZOOM (last ZOOM_S)   the full-screen film shrinks into the frame's
//      film window while the whole frame zooms in around it — the review is on.
// The face cam window stays the whole time (he's talking over it).
//   input.card  { photo, number, ht, wt, stars, rank, recruitYear, hs, state }
//   images[card.photo] — his cutout (loadCardPhoto)
export const OPEN_S = 4.6;
export const ZOOM_S = 1.6;
// The hype's face cam (user, 2026-12-01: "make the face cam smaller and the
// thumb background bigger so face fits without interfering with player in
// thumb"): a smaller window tucked in the top right corner while the
// thumbnail's ground fills the screen and its pieces (words, him, logo) sit
// a little smaller toward the bottom left (HYPE_K) — then, as it splits,
// the window grows back into the frame's.
export const HYPE_FACE = { x: 1622, y: 22, w: 276, h: 155 };
const HYPE_K = 0.82;
// The hype's layout (user, 2026-12-01: "give me an editor so i can design layout of this image"):
// layout = { name, headline, logo, photo: { dx, dy, s }, face: { x, y, w } } — each piece moved
// (dx, dy px) and sized (s) from where the open puts it (HYPE_K about its anchor).
const HYPE_ANCHOR = { name: [0, 0], headline: [0, 0], badge: [0, 0], logo: [0, H], photo: [0, H] };
export const HYPE_PIECES = ["face", "name", "headline", "badge", "logo", "photo"];
export function hypeFace(layout) {
  const f = layout?.face;
  if (!f?.w) return HYPE_FACE;
  const w = Math.max(120, Math.min(900, f.w));
  return { x: f.x, y: f.y, w, h: (w * 9) / 16 };
}
const pieceXf = (layout, k) => {
  const [ax, ay] = HYPE_ANCHOR[k];
  const u = layout?.[k] || {};
  return { ax, ay, s: HYPE_K * (Number(u.s) || 1), dx: Number(u.dx) || 0, dy: Number(u.dy) || 0 };
};
/** Each piece's box on screen (the editor's picking): { name: [x, y, w, h], … }. */
export function hypeBoxes(lay, layout) {
  const { L } = lay;
  const raw = { name: L.name.box, headline: L.headline.box, ...(lay.badge && L.badge ? { badge: L.badge.box } : {}), logo: [L.logo.x, L.logo.y, L.logo.w, L.logo.h], photo: L.photo.box };
  const out = {};
  Object.entries(raw).forEach(([k, b]) => {
    const { ax, ay, s, dx, dy } = pieceXf(layout, k);
    out[k] = [ax + dx + (b[0] - ax) * s, ay + dy + (b[1] - ay) * s, b[2] * s, b[3] * s];
  });
  const f = hypeFace(layout);
  out.face = [f.x, f.y, f.w, f.h];
  return out;
}
/** The face cam window at t of the open: the hype's size and spot through the whole HS intro
 *  (user, 2026-12-01: "face cam can stay small size for whole HS intro"), growing into the
 *  frame's with the zoom at the end. */
export function introFaceBox(t, layout = null, dur = INTRO_DEFAULT) {
  const hf = hypeFace(layout);
  if (t >= dur) return GR_FACE;
  const z = (t - (dur - ZOOM_S)) / ZOOM_S;
  return z <= 0 ? hf : lerpBox(hf, GR_FACE, easeIO(z));
}
export const INTRO_DEFAULT = 30;
const FULL = { x: 0, y: 0, w: W, h: H };
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => 1 - (1 - clamp01(x)) ** 3;
const easeIO = (x) => { const p = clamp01(x); return p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2; };
const ph = (t, a, b) => ease((t - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
const lerpBox = (a, b, k) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), w: lerp(a.w, b.w, k), h: lerp(a.h, b.h, k) });

/** The film window at t (full screen in the open, shrinking into the frame's at the end). */
export function introVidBox(t, dur = INTRO_DEFAULT) {
  if (t >= dur) return GR_VID;
  const z = (t - (dur - ZOOM_S)) / ZOOM_S;
  if (z > 0) return lerpBox(FULL, GR_VID, easeIO(z));
  // As the graphic dissolves the film is already moving: it settles from a little big (a push through).
  const a = OPEN_S - 0.75;
  if (t >= a && t < OPEN_S + 0.6) {
    const k = lerp(1.14, 1, ease((t - a) / 1.35));
    return { x: (W - W * k) / 2, y: (H - H * k) / 2, w: W * k, h: H * k };
  }
  return FULL;
}

/** The open's cutout (the package thumbnail's photo, backdrop out). loadFeature = SocialMakerKit's loadFeatureImage. */
export async function loadCardPhoto(url, loadFeature) {
  if (!url) return null;
  const d = await loadFeature(url, true).catch(() => null);
  if (!d?.href) return loadFrameImage(url);
  return new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = d.href; });
}

function star(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr2 = i % 2 ? r * 0.45 : r;
    ctx.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2);
  }
  ctx.closePath();
}
// A slam: the thing drawn from `big` times its size down to 1 over `len` s, landing at `at`.
function slam(ctx, t, at, cx, cy, fn, { len = 0.2, big = 2.6, rot = 0 } = {}) {
  const p = clamp01((t - (at - len)) / len);
  if (p <= 0) return;
  const k = lerp(big, 1, ease(p)) * (p >= 1 ? 1 + 0.06 * Math.max(0, 1 - (t - at) / 0.18) : 1);
  ctx.save();
  ctx.globalAlpha *= clamp01(p * 1.6);
  ctx.translate(cx, cy);
  ctx.rotate(rot * (1 - ease(p)));
  ctx.scale(k, k);
  ctx.translate(-cx, -cy);
  fn();
  ctx.restore();
}

// Act 1: the hype graphic (drawn whole on ctx; the caller splits it at the end).
function drawHype(ctx, input, images, t, th) {
  const { BLUE, NAVY, DEEP, GOLD } = th;
  const ink = lum(GOLD) > 0.6 ? NAVY : "#ffffff";
  const card = input.card || {};
  const hits = [0.55, 0.85, ...(card.stars > 0 ? [1.25, 1.35, 1.45, 1.55, 1.65].slice(0, card.stars) : []), 2.45];
  // The screen shakes on each hit.
  const shake = hits.reduce((s, h) => { const d = t - h; return d >= 0 && d < 0.25 ? s + (1 - d / 0.25) * 16 : s; }, 0);
  ctx.save();
  ctx.translate(Math.sin(t * 91) * shake, Math.cos(t * 77) * shake * 0.6);
  // The ground + rays turning behind him.
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, BLUE);
  g.addColorStop(0.6, NAVY);
  g.addColorStop(1, DEEP);
  ctx.fillStyle = g;
  ctx.fillRect(-40, -40, W + 80, H + 80);
  ctx.save();
  ctx.translate(520, 560);
  ctx.rotate(t * 0.12);
  ctx.globalAlpha = 0.09 * ph(t, 0, 0.6);
  ctx.fillStyle = GOLD;
  for (let i = 0; i < 16; i += 1) {
    ctx.rotate((Math.PI * 2) / 16);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1800, -120);
    ctx.lineTo(1800, 120);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  halftoneGround(ctx, 0, 0, W, H, GOLD, 0.3);
  // His number, huge and outlined, punching in.
  if (card.number) {
    slam(ctx, t, 0.45, 520, 600, () => {
      ctx.globalAlpha *= 0.2;
      ctx.font = disp(900);
      ctx.textAlign = "center";
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 8;
      ctx.strokeText(String(card.number).replace(/^#/, ""), 520, 980);
      ctx.textAlign = "left";
    }, { len: 0.35, big: 1.8 });
  }
  // Him: slammed in from the right with a trail.
  const photo = images[card.photo];
  if (photo?.width) {
    const box = { x: 40, y: 60, w: 960, h: 1020 };
    const s = Math.min(box.w / photo.width, box.h / photo.height);
    const pw = photo.width * s;
    const phh = photo.height * s;
    const px = box.x + (box.w - pw) / 2;
    const p = ease((t - 0.12) / 0.4);
    if (p > 0) {
      const at = (q, a) => { ctx.save(); ctx.globalAlpha = a; ctx.drawImage(photo, px + (1 - q) * 520, H - phh + (1 - q) * 40, pw, phh); ctx.restore(); };
      if (p < 1) [0.55, 0.75, 0.9].forEach((q) => at(p * q, 0.18));
      at(p, clamp01(p * 1.5));
    }
  }
  const fl = ctx.createLinearGradient(0, H - 220, 0, H);
  fl.addColorStop(0, alpha(DEEP, 0));
  fl.addColorStop(1, alpha(DEEP, 0.9));
  ctx.fillStyle = fl;
  ctx.fillRect(-40, H - 220, W + 80, 260);

  const x0 = 1010;
  const cw = 860;
  // GAME REVIEW.
  ctx.font = disp(42);
  const pill = "GAME REVIEW";
  const pw = ctx.measureText(pill).width + 64;
  slam(ctx, t, 0.35, x0 + pw / 2, 300, () => {
    rr(ctx, x0, 266, pw, 68, 34);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = ink;
    fit(ctx, pill, x0 + pw / 2, 315, pw - 30, 42, 20, "center");
  }, { big: 1.8 });
  // The name, slammed.
  slam(ctx, t, 0.55, x0 + cw / 2, 420, () => { ctx.fillStyle = "#ffffff"; fit(ctx, String(input.first || "").toUpperCase(), x0, 470, cw, 150, 60); });
  slam(ctx, t, 0.85, x0 + cw / 2, 560, () => { ctx.fillStyle = GOLD; fit(ctx, String(input.last || "").toUpperCase(), x0 - 4, 650, cw, 210, 80); }, { big: 3 });
  // The stars, stamped one by one, then the ribbon.
  if (card.stars > 0) {
    const n = Math.min(5, card.stars);
    const r = 46;
    for (let i = 0; i < n; i += 1) {
      const cx = x0 + r + i * (r * 2 + 18);
      slam(ctx, t, 1.25 + i * 0.1, cx, 740, () => {
        star(ctx, cx, 740, r);
        ctx.fillStyle = GOLD;
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = alpha("#ffffff", 0.9);
        ctx.stroke();
      }, { len: 0.12, big: 3.2, rot: -0.8 });
    }
  }
  const ribbon = card.rank ? `NO. ${card.rank} PLAYER IN THE NATION` : card.stars > 0 ? `${card.stars}-STAR RECRUIT` : "";
  if (ribbon) {
    const p = ph(t, 1.85, 2.2);
    if (p > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0 - 10, 800, (cw + 20) * p, 90);
      ctx.clip();
      ctx.save();
      ctx.translate(x0, 845);
      ctx.transform(1, 0, -0.18, 1, 0, 0);
      rr(ctx, 0, -40, cw, 80, 6);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = NAVY;
      fit(ctx, ribbon + (card.recruitYear ? ` · CLASS OF ${card.recruitYear}` : ""), x0 + 26, 868, cw - 52, 58, 24);
      ctx.restore();
    }
  }
  // His school, stamped.
  const logo = images[input.logo];
  slam(ctx, t, 2.45, x0 + 60, 970, () => {
    if (logo) contain(ctx, logo, x0, 912, 120, 120);
    ctx.fillStyle = "#ffffff";
    ctx.letterSpacing = "2px";
    fit(ctx, [input.pos, input.school].filter(Boolean).join("  ·  ").toUpperCase(), x0 + (logo ? 140 : 0), 990, cw - 140, 64, 26, "left", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
  }, { big: 2.4, rot: -0.35 });
  contain(ctx, images[input.wdLogo], 40, H - 96, 260, 64, ph(t, 0.8, 1.4));
  ctx.restore();
  // The flash: in at the start, and on each hit.
  const flash = Math.max(1 - t / 0.3, ...hits.map((h) => { const d = t - h; return d >= 0 && d < 0.16 ? 0.38 * (1 - d / 0.16) : 0; }));
  if (flash > 0) { ctx.fillStyle = alpha("#ffffff", clamp01(flash)); ctx.fillRect(0, 0, W, H); }
}

// Act 1 from his saved thumbnail (thumbOpen.js layers — user, 2026-12-01:
// "make the graphic an animated version of the thumb we have saved for him"):
// the thumbnail builds itself — its ground punches in under a white flash,
// he flies in from the right with a trail and lands (a hit), his name slams
// in a line at a time, the headline slams a line at a time (each a hit: the
// screen shakes and flashes), the We-Draft logo wipes in; then it holds,
// pushing in slowly, a shine sweeps across, and it splits (drawIntro).
// The halftone, drawn live (gamereview.js halftone's grid and falloff): each hit sends a ring out
// from where it landed — the dots it passes swell and brighten, then settle (user, 2026-12-01:
// "instead of the flashes … make the dots feel like a wave is going through").
function waveDots(ctx, spec, waves, t) {
  const { gap, strength, color } = spec;
  ctx.fillStyle = color;
  for (let row = 0; row * gap * 0.866 < H + gap; row += 1) {
    const y = row * gap * 0.866;
    for (let col = 0; col * gap < W + gap; col += 1) {
      const x = col * gap + (row % 2 ? gap / 2 : 0);
      const dx = (x - W * 0.6) / W;
      const dy = (y - H * 0.3) / H;
      const f = Math.max(0, 1 - Math.sqrt(dx * dx * 1.1 + dy * dy * 1.6) * 1.15);
      let r = gap * 0.42 * strength * (0.25 + 0.75 * f);
      let lift = 0;
      for (let i = 0; i < waves.length; i += 1) {
        const w = waves[i];
        const age = t - w.at;
        if (age < 0 || age > 1.6) continue; // eslint-disable-line no-continue
        const front = age * 1900;
        const d = Math.hypot(x - w.x, y - w.y);
        const e = (d - front) / 110;
        lift += Math.exp(-e * e) * (1 - age / 1.6) * w.amp;
      }
      // (Gentle: the dots swell and lift, never into each other.)
      r = Math.min(gap * 0.47, r * (1 + 0.55 * lift) + gap * 0.07 * lift);
      if (r < 1.2) continue; // eslint-disable-line no-continue
      ctx.globalAlpha = Math.min(0.85, 0.55 + 0.25 * lift);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawThumbHype(ctx, lay, t, layout = null, still = false) {
  const { L } = lay;
  const nN = lay.name.length;
  const nameAt = (i) => 0.8 + i * 0.14;
  const headAt = (i) => 1.1 + nN * 0.14 + i * 0.32;
  const logoAt = headAt(lay.headline.length) + 0.1;
  const hits = [0.55, ...lay.name.map((_, i) => nameAt(i)), ...lay.headline.map((_, i) => headAt(i))];
  const shake = hits.reduce((acc, h) => { const d = t - h; return d >= 0 && d < 0.25 ? acc + (1 - d / 0.25) * 18 : acc; }, 0);
  ctx.save();
  ctx.translate(Math.sin(t * 91) * shake, Math.cos(t * 77) * shake * 0.6);
  // Everything pushes in slowly once it's built.
  const push = still ? 1 : 1 + 0.035 * clamp01((t - 1) / 3.6);
  ctx.translate(W / 2, H / 2);
  ctx.scale(push, push);
  ctx.translate(-W / 2, -H / 2);
  // The ground punches in — its dots drawn live, a wave running out from each hit.
  {
    const k = lerp(1.3, 1, ease(t / 0.45));
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(k, k);
    ctx.translate(-W / 2, -H / 2);
    if (lay.dots && lay.base) {
      ctx.drawImage(lay.base, -20, -20, W + 40, H + 40);
      const bx = hypeBoxes(lay, layout);
      const mid = (b, i = 0, n = 1) => ({ x: b[0] + Math.min(b[2], W) / 2, y: b[1] + ((i + 0.5) * b[3]) / n });
      const waves = [
        { at: 0.55, amp: 0.9, ...mid([bx.photo[0], Math.max(0, bx.photo[1]), Math.min(bx.photo[2], W - bx.photo[0]), Math.min(bx.photo[3], H)]) },
        ...lay.name.map((_, i) => ({ at: nameAt(i), amp: 0.7, ...mid(bx.name, i, lay.name.length) })),
        ...lay.headline.map((_, i) => ({ at: headAt(i), amp: 1, ...mid(bx.headline, i, lay.headline.length) })),
      ];
      waveDots(ctx, lay.dots, still ? [] : waves, t);
      if (lay.vig) ctx.drawImage(lay.vig, -20, -20, W + 40, H + 40);
    } else ctx.drawImage(lay.ground, -20, -20, W + 40, H + 40);
    ctx.restore();
  }
  const names = () => {
    lay.name.forEach((im, i) => {
      if (!im) return;
      const cx = L.name.box[0] + L.name.box[2] / 2;
      const cy = L.name.base + i * L.name.step - L.name.size * 0.35;
      slam(ctx, t, nameAt(i), cx, cy, () => ctx.drawImage(im, 0, 0), { len: 0.18, big: 2.2 });
    });
  };
  const heads = () => {
    lay.headline.forEach((im, i) => {
      if (!im) return;
      const cx = L.headline.center ? L.headline.x : L.headline.box[0] + L.headline.box[2] / 2;
      const cy = L.headline.base + i * L.headline.step - L.headline.size * 0.35;
      slam(ctx, t, headAt(i), cx, cy, () => ctx.drawImage(im, 0, 0), { len: 0.2, big: 3, rot: i % 2 ? 0.12 : -0.12 });
    });
  };
  const logo = () => {
    if (lay.logo) {
      const p = ph(t, logoAt, logoAt + 0.45);
      if (p > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, L.logo.y - 40, L.logo.x + (L.logo.w + 60) * p, L.logo.h + 80);
        ctx.clip();
        ctx.drawImage(lay.logo, 0, 0);
        ctx.restore();
      }
    }
  };
  const him = () => {
    if (!lay.photo) return;
    const p = ease((t - 0.12) / 0.43);
    if (p <= 0) return;
    const at = (q, a) => { ctx.save(); ctx.globalAlpha = a; ctx.drawImage(lay.photo, (1 - q) * 760, (lay.photoTop || 0) + (1 - q) * 30); ctx.restore(); };
    if (p < 1) [0.5, 0.7, 0.86].forEach((q) => at(p * q, 0.2));
    at(p, clamp01(p * 1.6));
  };
  // The thumbnail's pieces a little smaller, clear of the face cam (HYPE_FACE): him and the
  // logo toward the bottom left, the name + headline up toward the top left (user: "move up the text").
  // (Each piece where the layout puts it.)
  const xf = (k, fn) => { const { ax, ay, s, dx, dy } = pieceXf(layout, k); ctx.save(); ctx.translate(ax + dx, ay + dy); ctx.scale(s, s); ctx.translate(-ax, -ay); fn(); ctx.restore(); };
  // The GAME REVIEW tag: wiped in from the left just after the headline lands.
  const tagIn = () => {
    if (!lay.badge || !L.badge) return;
    const a = headAt(lay.headline.length - 1) + 0.25;
    const q = ph(t, a, a + 0.4);
    if (q <= 0) return;
    ctx.save();
    ctx.globalAlpha *= clamp01(q * 1.5);
    ctx.beginPath();
    ctx.rect(L.badge.x - 20, L.badge.y - 20, (L.badge.w + 40) * q, L.badge.h + 40);
    ctx.clip();
    ctx.drawImage(lay.badge, 0, 0);
    ctx.restore();
  };
  const words = () => { xf("name", names); xf("headline", heads); xf("badge", tagIn); xf("logo", logo); };
  const person = () => xf("photo", him);
  if (lay.photoBehind) { person(); words(); } else { words(); person(); }
  // The shine, sweeping across before it splits.
  const sp = clamp01((t - (OPEN_S - 1.55)) / 0.7);
  if (!still && sp > 0 && sp < 1) {
    const x = lerp(-600, W + 600, sp);
    const g = ctx.createLinearGradient(x - 220, 0, x + 220, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, "rgba(255,255,255,0.28)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.transform(1, 0, -0.35, 1, 0, 0);
    ctx.fillStyle = g;
    ctx.fillRect(x - 220 - 400, 0, 1240, H);
    ctx.restore();
  }
  ctx.restore();
  // Only the opening flash — the drops ripple the dots instead (no flash; hits still shake).
  const flash = still ? 0 : 1 - t / 0.3;
  if (flash > 0) { ctx.fillStyle = alpha("#ffffff", clamp01(flash)); ctx.fillRect(0, 0, W, H); }
}

// The tape's player card: pops in once (slides in from the left, its stripe wiping across) and
// stays. Bottom left, a slanted plate in his thumbnail's colors (else the frame's): his school's
// logo on a disc · HIGH SCHOOL TAPE + his high school · his name · position, size, the stars and
// his national rank.
// Less in the way (user, 2026-12-01: "make it less intrusive"): smaller (CARD_K) and its glow
// lower. In the end zoom (z 0→1) it grows into the frame's ground: the glow swells out of the
// corner across the screen and fades as the frame (the same red) takes over, the words going first.
const CARD_K = 0.78;
function playerCard(ctx, input, images, t, a, th, z = 0, hole = null) {
  const card = input.card || {};
  const p = clamp01((t - a) / 0.55);
  if (p <= 0) return;
  const lay = images.__thumb;
  const RED = lay?.color && /^#[0-9a-f]{6}$/i.test(lay.color) ? lay.color : th.BLUE;
  const ACC = lay?.accent && /^#[0-9a-f]{6}$/i.test(lay.accent) ? lay.accent : th.GOLD;
  const onAcc = lum(ACC) > 0.6 ? RED : "#ffffff";
  const x = 40;
  const w = 1290;
  const h = 236;
  const y = H - h - 40;
  // No plate (user, 2026-12-01: "the hs tag that overlays the film should feel like it is morphing
  // into the background"): his color rises out of the bottom left corner as a glow, solid behind
  // the words and thinning out into the film, its edge breaking up into halftone dots (the
  // thumbnail's) that shrink away to nothing. It grows out of the corner as it comes in.
  const grow = ease(p);
  const zg = ease(z);
  const base = ctx.globalAlpha * clamp01(p * 1.6);
  // A wide, low glow (an ellipse: SX times as wide as it is tall) — it hugs the bottom, the picture
  // stays clear. In the end zoom it keeps growing (user, 2026-12-01: "the splash behind the name over
  // HS film should grow into the background"): around the shrinking film it swells into the frame's
  // ground and only then fades as the frame takes over; over the film it thins out through the zoom.
  const SX = 1.75;
  const R = 600 * (0.35 + 0.65 * grow) * (1 + 3.2 * zg);
  const splash = (ga) => {
    if (ga <= 0.003) return;
    ctx.save();
    ctx.globalAlpha = ga;
    ctx.translate(0, H + 60);
    ctx.scale(SX, 1);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    glow.addColorStop(0, alpha(darken(RED, 0.25), 0.97));
    glow.addColorStop(0.5, alpha(RED, 0.9));
    glow.addColorStop(0.7, alpha(RED, 0.45));
    glow.addColorStop(0.84, alpha(RED, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, -R, R, R);
    ctx.restore();
    // The dots: past the glow's solid part, each a little smaller the farther out, gone by its edge.
    const gap = 26;
    ctx.save();
    ctx.fillStyle = RED;
    for (let row = 0; row * gap * 0.866 < R; row += 1) {
      const yy = H + 20 - row * gap * 0.866;
      if (yy < -gap) break;
      for (let col = 0; col * gap < Math.min(R * SX, W + gap); col += 1) {
        const xx = col * gap + (row % 2 ? gap / 2 : 0);
        const d = Math.hypot(xx / SX, H + 60 - yy) / R; // 0 at the corner, 1 at the glow's reach
        const k = 1 - clamp01((d - 0.55) / 0.38);
        if (k <= 0 || d < 0.55) continue; // eslint-disable-line no-continue
        const rr2 = gap * 0.46 * k;
        if (rr2 < 0.8) continue; // eslint-disable-line no-continue
        ctx.globalAlpha = ga * 0.7 * k;
        ctx.beginPath();
        ctx.arc(xx, yy, rr2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  };
  if (z > 0 && hole) {
    // Around the film: growing into the ground, fading only near the end.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.rect(hole.x, hole.y, hole.w, hole.h);
    ctx.clip("evenodd");
    splash(base * (1 - zg * zg * zg));
    ctx.restore();
    // Over the film: thinning out through the zoom.
    ctx.save();
    ctx.beginPath();
    ctx.rect(hole.x, hole.y, hole.w, hole.h);
    ctx.clip();
    splash(base * (1 - zg));
    ctx.restore();
  } else splash(base);
  const fly = z > 0 && !!hole;
  ctx.save();
  ctx.globalAlpha *= clamp01(p * 1.6) * (1 - clamp01(z * 2.5));
  ctx.translate(-120 * (1 - ease(p)), 30 * (1 - ease(p)));
  // (Smaller: the whole card scaled about the bottom left corner.)
  ctx.translate(x, H - 40);
  ctx.scale(CARD_K, CARD_K);
  ctx.translate(-x, -(H - 40));
  // (The words carry a soft shadow where the glow thins out over the film.)
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 12;
  // His school's logo on a disc.
  const logo = images[input.logo];
  const cx = x + 132;
  const cy = y + h / 2 + 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 88, 0, Math.PI * 2);
  ctx.fillStyle = alpha("#000000", 0.18);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = alpha(ACC, 0.9);
  ctx.stroke();
  if (logo && !fly) contain(ctx, logo, cx - 66, cy - 66, 132, 132);
  const lx = x + 250;
  const rw = w - 250 - 90;
  // HIGH SCHOOL TAPE + his high school.
  ctx.font = disp(30);
  const tag = card.hs ? "HIGH SCHOOL TAPE" : "THE TAPE";
  const tw = ctx.measureText(tag).width + 40;
  rr(ctx, lx, y + 26, tw, 44, 22);
  ctx.fillStyle = ACC;
  ctx.fill();
  ctx.fillStyle = onAcc;
  fit(ctx, tag, lx + tw / 2, y + 58, tw - 18, 30, 16, "center");
  if (card.hs) {
    ctx.fillStyle = alpha("#ffffff", 0.9);
    ctx.letterSpacing = "1px";
    fit(ctx, `${card.hs}${card.state ? ` · ${card.state}` : ""}`.toUpperCase(), lx + tw + 16, y + 59, rw - tw - 16, 28, 14, "left", (s) => body(s, 800));
    ctx.letterSpacing = "0px";
  }
  // His name.
  ctx.fillStyle = "#ffffff";
  if (!fly) fit(ctx, `${input.first || ""} ${input.last || ""}`.trim().toUpperCase(), lx - 2, y + 150, rw, 96, 44);
  // The line: POS · HT · WT  |  ★★★★★ NO. 1 NATIONALLY · CLASS OF 2026
  let fx = lx;
  const fy = y + 204;
  ctx.fillStyle = ACC;
  ctx.letterSpacing = "1.5px";
  const facts = [input.pos, card.ht, card.wt && `${card.wt} LBS`].filter(Boolean).join("  ·  ").toUpperCase();
  ctx.font = body(31, 800);
  ctx.fillText(facts, fx, fy);
  fx += ctx.measureText(facts).width + 26;
  ctx.letterSpacing = "0px";
  if (card.stars > 0 || card.rank) {
    ctx.fillStyle = alpha("#ffffff", 0.4);
    ctx.fillRect(fx, fy - 30, 3, 36);
    fx += 24;
    for (let i = 0; i < Math.min(5, card.stars || 0); i += 1) {
      star(ctx, fx + 14, fy - 11, 14);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      fx += 31;
    }
    const rk = [card.rank && `NO. ${card.rank} NATIONALLY`, card.recruitYear && `CLASS OF ${card.recruitYear}`].filter(Boolean).join(" · ");
    if (rk) { ctx.fillStyle = "#ffffff"; ctx.letterSpacing = "1px"; fit(ctx, rk, fx + 8, fy, x + w - 70 - fx, 31, 14, "left", (s) => body(s, 800)); ctx.letterSpacing = "0px"; }
  }
  ctx.restore();
  if (fly) flyToHeader(ctx, input, images, z, hole, { x, y, w, h, GOLD: th.GOLD });
}

// The card into the frame's header (user, 2026-12-01: the card "should grow into the new
// background", not disappear): over the end zoom his school's logo and his name travel from the
// card to the header's logo and name — where the zooming frame (drawn without them, hideName)
// has them at that moment — growing or shrinking to their size, and the header's line
// (POS · SCHOOL · CLASS) fades in under the name as they land. At the zoom's end the frame takes
// over with its own, in the same spots.
const sizeToFit = (ctx, text, maxW, max, min, f = disp) => { let s = max; ctx.font = f(s); while (s > min && ctx.measureText(text).width > maxW) { s -= 1; ctx.font = f(s); } return s; };
function flyToHeader(ctx, input, images, z, hole, m) {
  const e = easeIO(z);
  const k = hole.w / GR_VID.w;
  const tx = hole.x - GR_VID.x * k;
  const ty = hole.y - GR_VID.y * k;
  const S = (px, py) => [tx + px * k, ty + py * k]; // the frame's spot, on screen now
  const ax = m.x;
  const ay = H - 40;
  const C = (px, py) => [ax + (px - ax) * CARD_K, ay + (py - ay) * CARD_K]; // the card's spot, on screen
  const logo = images[input.logo];
  const name = `${input.first || ""} ${input.last || ""}`.trim().toUpperCase();
  // The header's numbers (drawFrame's).
  const x0 = logo ? 160 : GR_VID.x;
  ctx.font = disp(36);
  const bw = ctx.measureText("GAME REVIEW").width + 60;
  const bx = GR_VID.x + GR_VID.w - bw;
  const sN = sizeToFit(ctx, name || "PLAYER NAME", bx - x0 - 30, 96, 40);
  const lx = m.x + 250;
  const sC = sizeToFit(ctx, name, m.w - 340, 96, 44);
  ctx.save();
  ctx.textAlign = "left";
  ctx.shadowColor = `rgba(0,0,0,${0.55 * (1 - e)})`;
  ctx.shadowBlur = 12 * (1 - e);
  if (logo) {
    const [a1, b1] = C(m.x + 132 - 66, m.y + m.h / 2 + 2 - 66);
    const [a2, b2] = S(36, 24);
    const sz = lerp(132 * CARD_K, 104 * k, e);
    contain(ctx, logo, lerp(a1, a2, e), lerp(b1, b2, e), sz, sz);
  }
  const [n1x, n1y] = C(lx - 2, m.y + 150);
  const [n2x, n2y] = S(x0, 98);
  ctx.fillStyle = "#ffffff";
  ctx.font = disp(lerp(sC * CARD_K, sN * k, e));
  ctx.fillText(name, lerp(n1x, n2x, e), lerp(n1y, n2y, e));
  // The header's line, fading in under the name as it lands.
  const inA = clamp01((z - 0.45) / 0.5);
  if (inA > 0) {
    const line = [input.pos, input.school, input.cls && `${input.cls} DRAFT CLASS`].filter(Boolean).join("  ·  ").toUpperCase();
    ctx.letterSpacing = "1px";
    const sL = sizeToFit(ctx, line, bx - x0 - 30, 26, 14, (s) => body(s));
    const [l2x, l2y] = S(x0 + 2, 133);
    ctx.globalAlpha *= inA;
    ctx.fillStyle = m.GOLD;
    ctx.letterSpacing = `${k}px`;
    ctx.font = body(sL * k);
    ctx.fillText(line, l2x, l2y);
    ctx.letterSpacing = "0px";
  }
  ctx.restore();
}

/** Draws the open at t (dur seconds long). base: the frame canvas for the zoom. → false once it's over.
 *  images.__thumb: his thumbnail's layers (thumbOpen.js); __hype: the hype's layout; __still: no push / shine (the editor). */
export function drawIntro(canvas, input, images = {}, t = 0, dur = INTRO_DEFAULT, base = null) {
  const ctx = canvas.getContext("2d");
  const th = frameTheme(input.colors, input.palette);
  const { GOLD } = th;
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  if (t >= dur) return false;
  const zoomAt = dur - ZOOM_S;

  // Act 3: the frame zooms in around the shrinking film.
  if (t >= zoomAt && base) {
    const box = introVidBox(t, dur);
    const k = box.w / GR_VID.w;
    const tx = box.x - GR_VID.x * k;
    const ty = box.y - GR_VID.y * k;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, tx, ty);
    ctx.drawImage(base, 0, 0);
    // (The frame's own face cam hole, while it's still away from the real one: filled.)
    ctx.fillStyle = th.NAVY;
    rr(ctx, GR_FACE.x, GR_FACE.y, GR_FACE.w, GR_FACE.h, 14);
    ctx.fill();
    ctx.restore();
  }

  // Act 2: over the film — a vignette, the tag, the lower thirds.
  if (t >= OPEN_S - 0.6 && t < dur) {
    const z = clamp01((t - zoomAt) / ZOOM_S);
    ctx.save();
    ctx.globalAlpha = 1 - ease(z * 2);
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.5)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    // One player card (user, 2026-12-01: "dont change the overlay after it pops in just use one
    // player card that fits the important information"), in his thumbnail's colors (Houston's red and white).
    ctx.globalAlpha = 1;
    playerCard(ctx, input, images, t, OPEN_S + 0.3, th, z, introVidBox(t, dur));
    ctx.restore();
  }

  // Act 1: the hype graphic — at its end it dissolves into the film through a halftone (user,
  // 2026-12-01: "a weird gap between graphic and film"): a sweep of dots opens holes in it from
  // the left, growing until it's gone, while it keeps pushing in and the film, under it, settles
  // from a little big — one move through, no gap.
  if (t < OPEN_S) {
    const a = OPEN_S - 0.75;
    const hype = (c) => (images.__thumb ? drawThumbHype(c, images.__thumb, t, images.__hype, !!images.__still) : drawHype(c, input, images, t, th));
    if (t < a) hype(ctx);
    else {
      const p = clamp01((t - a) / 0.75);
      const tmp = drawIntro.tmp || (drawIntro.tmp = Object.assign(document.createElement("canvas"), { width: W, height: H }));
      const tc = tmp.getContext("2d");
      tc.clearRect(0, 0, W, H);
      hype(tc);
      tc.save();
      tc.globalCompositeOperation = "destination-out";
      tc.fillStyle = "#000";
      const gap = 46;
      for (let row = 0; row * gap * 0.866 < H + gap; row += 1) {
        const y = row * gap * 0.866;
        for (let col = -1; col * gap < W + gap; col += 1) {
          const x = col * gap + (row % 2 ? gap / 2 : 0);
          // The sweep: left to right (a little diagonal), each hole growing from nothing to past touching.
          const q = clamp01(p * 2.1 - ((x / W) * 0.8 + (1 - y / H) * 0.3));
          if (q <= 0) continue; // eslint-disable-line no-continue
          tc.beginPath();
          tc.arc(x, y, ease(q) * gap * 0.78, 0, Math.PI * 2);
          tc.fill();
        }
      }
      tc.restore();
      const k = 1 + 0.1 * ease(p);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(k, k);
      ctx.translate(-W / 2, -H / 2);
      ctx.drawImage(tmp, 0, 0);
      ctx.restore();
    }
  }

  // The face cam window, the whole time (user, 2026-12-01: "face should still be on") —
  // where the layout puts it during the hype, growing into the frame's as it splits.
  frameBox(ctx, introFaceBox(t, images.__hype, dur), images.__thumb?.accent || GOLD, t < dur - ZOOM_S ? 4 : 5, 14);
  return true;
}
