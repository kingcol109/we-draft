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

export const GR_VID = { x: 36, y: 150, w: 1440, h: 810 };
export const GR_FACE = { x: 1500, y: 36, w: 384, h: 216 };
const PANEL = { x: 1500, y: 276, w: 384, h: 684 };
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
  stripes(ctx, 0, 0, W, H);

  // The header: logo, name, line, the pill.
  const logo = images[input.logo];
  if (logo) contain(ctx, logo, 36, 24, 104, 104);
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
  ctx.fillStyle = "#ffffff";
  fit(ctx, `${input.first || ""} ${input.last || ""}`.trim().toUpperCase() || "PLAYER NAME", x0, 98, bx - x0 - 30, 96, 40);
  ctx.fillStyle = GOLD;
  ctx.letterSpacing = "1px";
  fit(ctx, [input.pos, input.school, input.cls && `${input.cls} DRAFT CLASS`].filter(Boolean).join("  ·  ").toUpperCase(), x0 + 2, 133, bx - x0 - 30, 26, 14, "left", (s) => body(s));
  ctx.letterSpacing = "0px";

  // The film window.
  frameBox(ctx, GR_VID, GOLD, 6, 12);

  // The panel: THE GAMES — one card a game picked (user, 2026-11-30: "show
  // rushing yards, make the side graphic look a lot better"): a header strip
  // (the opponent's logo on a white disc, @ / VS NAME, the date, a W / L
  // score pill), then his line as tiles — six, three across; the big ones
  // (yards) lit in the accent.
  const { x, y, w, h } = PANEL;
  rr(ctx, x - 5, y - 5, w + 10, h + 10, 20);
  ctx.fillStyle = GOLD;
  ctx.fill();
  rr(ctx, x, y, w, h, 15);
  ctx.save();
  ctx.clip();
  const pg = ctx.createLinearGradient(x, y, x, y + h);
  pg.addColorStop(0, NAVY);
  pg.addColorStop(1, DEEP);
  ctx.fillStyle = pg;
  ctx.fillRect(x, y, w, h);
  stripes(ctx, x, y, w, h, 0.04);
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
  ctx.restore();

  // The bar along the bottom: the play on screen (no sections in the graphic — user, 2026-11-30).
  const play = state.play;
  rr(ctx, TRACK.x, TRACK.y, TRACK.w, TRACK.h, TRACK.h / 2);
  ctx.fillStyle = alpha("#000000", 0.22);
  ctx.fill();
  ctx.strokeStyle = alpha("#ffffff", 0.3);
  ctx.lineWidth = 3;
  ctx.stroke();
  if (play) {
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

/** The frame's state at a clip: its play (n of the plays in the edit, a split play counted once). */
export function frameStateOf(clips, i, logoOf = () => "") {
  const c = clips[i];
  if (!c) return { play: null };
  const order = [];
  clips.forEach((x) => { const k = x.playId || x.id; if (order[order.length - 1] !== k) order.push(k); });
  let n = 0;
  for (let j = 0, last = null; j <= i; j += 1) { const k = clips[j].playId || clips[j].id; if (k !== last) { n += 1; last = k; } }
  return { play: { n, total: order.length, opp: c.opp, year: c.year, kind: c.kind, logo: logoOf(c.opp) } };
}
