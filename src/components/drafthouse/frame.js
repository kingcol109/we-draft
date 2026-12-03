// src/components/drafthouse/frame.js
//
// NFL Drafthouse's frame (user, 2026-12-03), drawn on a 1920×1080 canvas —
// the package's previews, the Edit tab and the MP4 export all draw this.
// It's the other videos' outline (user: "the same format outline as other
// videos with the progress bar in the bottom"): the film window VID, the
// face cam FACE top right, the side PANEL under it, the header over VID and
// the progress bar (utils/video/progressBar.js) along the bottom — the
// windows of the Draft Breakdowns / Game Review / Recruiting Wrap-Ups.
//
//   Intro     the face cam fills VID; the team's logo in the face window;
//             the panel: the picks they hold.
//   Needs     the needs board in VID.
//   Targets   the targets board in VID. A focus on a target: his row grows
//             out of the board into his own graphic filling VID (look.focus),
//             and back.
//   Mock      VID turns into the mock's screen: across the top, the pick he's
//             on (round · pick, on the clock / up next / pick made, his next
//             picks); the sim in the smaller film window under it; beside it
//             the needs still open and the targets still on the board. The
//             panel: the haul.
//             A pick: the whole screen goes to the pick (look.takeover), then back.
//
// The camera and the sim aren't drawn here — boxesAt says where they go (the
// sim's window is left clear; the face cam is drawn over the frame).
import { FOCUS_IN, MOCK_IN } from "../../utils/drafthouse/video";
import { lum } from "../../utils/drafthouse/colors";
import { drawProgressBar } from "../../utils/video/progressBar";
import { gradeLabel, gradeLook } from "../../utils/gradeScale";

export const W = 1920;
export const H = 1080;
// The other videos' windows (AdminDraftBreakdowns / gameReviewFrame / classBreakdown/draw).
export const VID = { x: 36, y: 150, w: 1440, h: 810 };
export const FACE = { x: 1500, y: 36, w: 384, h: 216 };
export const PANEL = { x: 1500, y: 276, w: 384, h: 684 };
// The mock's screen inside VID.
export const MOCK = {
  CLOCK: { x: VID.x, y: VID.y, w: VID.w, h: 150 },
  FILM: { x: VID.x + 14, y: VID.y + 164, w: 1120, h: 630 },
  SIDE: { x: VID.x + 1148, y: VID.y + 164, w: VID.w - 1162, h: 630 },
};
const NONE = { x: 0, y: 0, w: 0, h: 0 };

const BODY = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const BEBAS = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const disp = (look, s) => (look.font === "barlow" ? `800 ${s}px ${BODY}` : `${s}px ${BEBAS}`);
const body = (s, w = 700) => `${w} ${s}px ${BODY}`;

// ── Motion ──
const clamp01 = (u) => Math.max(0, Math.min(1, u));
const easeOut = (u) => 1 - (1 - clamp01(u)) ** 3;
const easeInOut = (u) => { const x = clamp01(u); return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2; };
const lerp = (a, b, u) => a + (b - a) * u;
const lerpBox = (a, b, u) => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), w: lerp(a.w, b.w, u), h: lerp(a.h, b.h, u) });

// ── Drawing helpers ──
function rr(ctx, x, y, w, h, r) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}
function fit(ctx, text, max, size, font) {
  let s = size;
  ctx.font = font(s);
  while (s > 12 && ctx.measureText(text).width > max) { s -= 2; ctx.font = font(s); }
  return s;
}
function wrap(ctx, text, maxW, maxLines) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  words.forEach((w) => {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) { lines.push(cur); cur = w; } else cur = next;
  });
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { const out = lines.slice(0, maxLines); out[maxLines - 1] = `${out[maxLines - 1].replace(/[,.;:]?$/, "")}…`; return out; }
  return lines;
}
// An image (or canvas) drawn to cover a box / fit inside a box.
function cover(ctx, img, b, anchorY = 0.5) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const s = Math.max(b.w / iw, b.h / ih);
  const w = b.w / s;
  const h = b.h / s;
  ctx.drawImage(img, (iw - w) / 2, (ih - h) * anchorY, w, h, b.x, b.y, b.w, b.h);
}
function contain(ctx, img, b, alignY = 0.5) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const s = Math.min(b.w / iw, b.h / ih);
  const w = iw * s;
  const h = ih * s;
  ctx.drawImage(img, b.x + (b.w - w) / 2, b.y + (b.h - h) * alignY, w, h);
}
const ink = (bg) => (lum(bg) > 0.55 ? "#0b1220" : "#ffffff");
// The bar's dark color: the team's main color when it's dark enough, else near-black.
const darkOf = (look) => (lum(look.c1) < 0.3 ? look.c1 : "#0b1220");

// ── The ground (the background around the windows) ──
function background(ctx, look, logo, t = 0) {
  const { c1 } = look;
  ctx.fillStyle = "#050a14";
  ctx.fillRect(0, 0, W, H);
  if (look.bg === "gradient") {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, c1); g.addColorStop(1, "#050a14");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else if (look.bg === "field") {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, c1); g.addColorStop(1, "#04080f");
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.07;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    for (let i = -6; i <= 6; i += 1) { ctx.beginPath(); ctx.moveTo(W / 2 + i * 60, 0); ctx.lineTo(W / 2 + i * 260, H); ctx.stroke(); }
    for (let y = 120; y < H; y += 110) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.globalAlpha = 1;
  } else {
    // Stadium lights: beams from above, tinted, slowly sweeping.
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, c1); g.addColorStop(0.65, "#060b16");
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    [0.16, 0.42, 0.68, 0.9].forEach((x, i) => {
      const sway = Math.sin(t * 0.35 + i * 1.7) * 0.08;
      const bx = W * x;
      const gr = ctx.createLinearGradient(bx, 0, bx + W * sway, H);
      gr.addColorStop(0, "rgba(255,255,255,0.16)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(bx - 20, -10); ctx.lineTo(bx + 20, -10);
      ctx.lineTo(bx + W * sway + 260, H); ctx.lineTo(bx + W * sway - 260, H);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }
  if (look.watermark && logo) {
    ctx.globalAlpha = 0.06;
    contain(ctx, logo, { x: W - 820, y: H - 640, w: 900, h: 720 });
    ctx.globalAlpha = 1;
  }
}

function glass(ctx, b, r = 16, a = 0.82) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 28;
  ctx.fillStyle = `rgba(6,11,22,${a})`;
  rr(ctx, b.x, b.y, b.w, b.h, r);
  ctx.fill();
  ctx.restore();
}
// VID as a drawn screen (the boards, the mock's screen): a shadow under it, a dark team-tinted fill.
function screen(ctx, look) {
  ctx.save();
  ctx.shadowColor = "rgba(0,10,30,0.5)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = "#070d19";
  ctx.fillRect(VID.x, VID.y, VID.w, VID.h);
  ctx.restore();
  const g = ctx.createRadialGradient(VID.x + VID.w * 0.2, VID.y, 20, VID.x + VID.w * 0.2, VID.y, VID.w * 0.9);
  g.addColorStop(0, look.c1); g.addColorStop(1, "rgba(7,13,25,0)");
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = g;
  ctx.fillRect(VID.x, VID.y, VID.w, VID.h);
  ctx.globalAlpha = 1;
}
// The film box's outline — just outside the window, like the other videos'.
function vidOutline(ctx, look) {
  ctx.save();
  ctx.lineWidth = 6;
  ctx.strokeStyle = look.accent;
  ctx.strokeRect(VID.x - 3, VID.y - 3, VID.w + 6, VID.h + 6);
  ctx.restore();
}
// A window's ring (the camera goes in after, over it).
function ring(ctx, b, look, r = 14) {
  if (!b || b.w <= 0) return;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 24;
  rr(ctx, b.x - 5, b.y - 5, b.w + 10, b.h + 10, r);
  ctx.fillStyle = look.accent;
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#000";
  ctx.fillRect(b.x, b.y, b.w, b.h);
}
// A clear window for the sim (drawn before the overlay).
function hole(ctx, b) {
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000";
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.restore();
}

// ── The header over VID (the Breakdowns' layout): logo, title, a line under it, the pill ──
function header(ctx, st, title, sub) {
  const { look, team } = st;
  if (team.logo) contain(ctx, team.logo, { x: 36, y: 24, w: 104, h: 104 });
  ctx.font = disp(look, 34);
  const tag = "NFL DRAFTHOUSE";
  const tw = ctx.measureText(tag).width + 36;
  rr(ctx, VID.x + VID.w - tw, 40, tw, 50, 10);
  ctx.fillStyle = look.accent;
  ctx.fill();
  ctx.fillStyle = ink(look.accent);
  ctx.textAlign = "center";
  ctx.fillText(tag, VID.x + VID.w - tw / 2, 78);
  ctx.textAlign = "left";
  ctx.fillStyle = "#fff";
  fit(ctx, String(title || "").toUpperCase(), VID.x + VID.w - 160 - tw - 30, 96, (z) => disp(look, z));
  ctx.fillText(String(title || "").toUpperCase(), 160, 96);
  if (sub) {
    ctx.fillStyle = look.accent;
    fit(ctx, sub, VID.w - 130, 28, (z) => body(z, 800));
    ctx.fillText(sub, 162, 134);
  }
}
// The team's logo in the face cam's window (the intro — the camera is in VID then).
function faceLogo(ctx, st) {
  const { look } = st;
  ring(ctx, FACE, look);
  const g = ctx.createLinearGradient(FACE.x, FACE.y, FACE.x + FACE.w, FACE.y + FACE.h);
  g.addColorStop(0, look.c1); g.addColorStop(1, "#070d19");
  ctx.fillStyle = g;
  ctx.fillRect(FACE.x, FACE.y, FACE.w, FACE.h);
  if (st.team.logo) contain(ctx, st.team.logo, { x: FACE.x + 40, y: FACE.y + 20, w: FACE.w - 80, h: FACE.h - 40 });
}
// Under the panel when the progress bar is off: the We-Draft.com logo.
function siteLogo(ctx, img) {
  if (!img) return;
  const k = Math.min(PANEL.w / img.width, 76 / img.height);
  ctx.drawImage(img, PANEL.x + (PANEL.w - img.width * k) / 2, 974 + (76 - img.height * k) / 2, img.width * k, img.height * k);
}

const pickName = (p) => `${p.r}.${String(p.n ?? p.o).padStart(2, "0")}`;

// ── The panel: a band with its title, rows under it ──
function panelBand(ctx, b, look, title) {
  glass(ctx, b, 16, 0.86);
  ctx.save();
  rr(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.clip();
  ctx.fillStyle = look.c1;
  ctx.fillRect(b.x, b.y, b.w, 66);
  ctx.fillStyle = look.accent;
  ctx.fillRect(b.x, b.y + 62, b.w, 4);
  ctx.restore();
  ctx.strokeStyle = look.accent;
  ctx.lineWidth = 3;
  rr(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.stroke();
  ctx.fillStyle = ink(look.c1);
  fit(ctx, title, b.w - 44, 46, (z) => disp(look, z));
  ctx.fillText(title, b.x + 22, b.y + 50);
}
function picksPanel(ctx, b, st) {
  const { look } = st;
  panelBand(ctx, b, look, `${st.year} PICKS`);
  const picks = (st.picksHeld || []).slice(0, 11);
  const rowH = Math.min(70, (b.h - 90) / Math.max(1, picks.length));
  picks.forEach((p, i) => {
    const y = b.y + 80 + i * rowH;
    if (i) { ctx.fillStyle = "rgba(255,255,255,0.1)"; ctx.fillRect(b.x + 20, y, b.w - 40, 1.5); }
    ctx.fillStyle = "#fff";
    ctx.font = disp(look, Math.min(40, rowH * 0.62));
    ctx.fillText(`ROUND ${p.r}`, b.x + 22, y + rowH * 0.68);
    ctx.textAlign = "right";
    ctx.fillStyle = look.accent;
    ctx.font = body(Math.min(28, rowH * 0.46), 800);
    ctx.fillText(`#${p.o}`, b.x + b.w - 22, y + rowH * 0.62);
    if (p.via) {
      const pw = ctx.measureText(`#${p.o}`).width;
      ctx.fillStyle = "#c9d4e5";
      ctx.font = body(Math.min(20, rowH * 0.34), 700);
      ctx.fillText(`via ${p.via}`, b.x + b.w - 30 - pw, y + rowH * 0.62);
    }
    ctx.textAlign = "left";
  });
  if (!picks.length) { ctx.fillStyle = "#8b9bb4"; ctx.font = body(24); ctx.fillText("No picks in this draft", b.x + 22, b.y + 110); }
}
function haulPanel(ctx, b, st) {
  const { look } = st;
  panelBand(ctx, b, look, "THE HAUL");
  const list = st.haul || [];
  const rowH = Math.min(84, (b.h - 90) / Math.max(7, list.length));
  list.forEach((p, i) => {
    const y = b.y + 80 + i * rowH;
    const fresh = p.fresh ?? 1;
    if (i) { ctx.fillStyle = "rgba(255,255,255,0.1)"; ctx.fillRect(b.x + 20, y, b.w - 40, 1.5); }
    ctx.globalAlpha = 0.4 + 0.6 * fresh;
    ctx.fillStyle = look.accent;
    ctx.font = disp(look, rowH * 0.36);
    ctx.fillText(pickName(p), b.x + 22, y + rowH * 0.4);
    ctx.textAlign = "right";
    ctx.fillStyle = "#c9d4e5";
    ctx.font = body(rowH * 0.28, 800);
    ctx.fillText(p.pos || "", b.x + b.w - 22, y + rowH * 0.4);
    ctx.textAlign = "left";
    ctx.fillStyle = "#fff";
    const nm = String(p.name || "").toUpperCase();
    fit(ctx, nm, b.w - 44, rowH * 0.46, (z) => disp(look, z));
    ctx.fillText(nm, b.x + 22, y + rowH * 0.86);
    ctx.globalAlpha = 1;
  });
  if (!list.length) { ctx.fillStyle = "#8b9bb4"; ctx.font = body(24); ctx.fillText("Picks land here.", b.x + 22, b.y + 112); }
}

// ── Needs board (fills VID; the header carries its title) ──
const NEED_COLORS = { "Upgrade Needed": "#ff8a9a", "Expiring Contract": "#ffa94d", "Aging Talent": "#b197fc", "Upgrade Wanted": "#f6c453", "Depth Needed": "#74c0fc", "Crowded Room": "#63e6be" };
const URGENCY = ["Upgrade Needed", "Expiring Contract", "Aging Talent", "Upgrade Wanted", "Depth Needed"];
function needsBoard(ctx, b, st) {
  const { look } = st;
  const list = (st.needs || []).filter((n) => n.on !== false).slice(0, 9);
  if (!list.length) { ctx.fillStyle = "#8b9bb4"; ctx.font = body(30); ctx.fillText("No needs listed yet — Graphics tab.", b.x + 36, b.y + 70); return; }
  const top = b.y + 28;
  const rowH = Math.min(96, (b.h - 48) / list.length);
  list.forEach((n, i) => {
    const y = top + i * rowH;
    const col = NEED_COLORS[n.label] || "#8b9bb4";
    ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.06)";
    rr(ctx, b.x + 24, y, b.w - 48, rowH - 8, 10);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.fillRect(b.x + 24, y, 8, rowH - 8);
    ctx.fillStyle = "#5d6e8a";
    ctx.font = disp(look, rowH * 0.6);
    ctx.fillText(String(i + 1), b.x + 52, y + rowH * 0.66);
    ctx.fillStyle = "#fff";
    ctx.font = disp(look, rowH * 0.6);
    const name = String(n.name || "").toUpperCase();
    ctx.fillText(name, b.x + 110, y + rowH * 0.66);
    if (look.needs === "bars") {
      const u = 1 - Math.max(0, URGENCY.indexOf(n.label)) / URGENCY.length;
      const bx = b.x + 560;
      const bw = b.w - 560 - 300;
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      rr(ctx, bx, y + rowH * 0.3, bw, rowH * 0.3, 6); ctx.fill();
      ctx.fillStyle = col;
      rr(ctx, bx, y + rowH * 0.3, bw * Math.max(0.12, u), rowH * 0.3, 6); ctx.fill();
      ctx.font = body(Math.min(24, rowH * 0.34), 800);
      ctx.fillText(String(n.label || "").toUpperCase(), b.x + b.w - 280, y + rowH * 0.6);
    } else {
      const nw = ctx.measureText(name).width;
      ctx.font = body(Math.min(22, rowH * 0.3), 800);
      const lab = String(n.label || "").toUpperCase();
      const lw = ctx.measureText(lab).width + 24;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      rr(ctx, b.x + 130 + nw, y + rowH * 0.2, lw, rowH * 0.36, 99); ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillText(lab, b.x + 142 + nw, y + rowH * 0.46);
      if (n.note) {
        ctx.fillStyle = "#c9d4e5";
        ctx.font = body(Math.min(26, rowH * 0.34), 600);
        const x = b.x + 160 + nw + lw;
        const [line] = wrap(ctx, n.note, b.x + b.w - 50 - x, 1);
        ctx.fillText(line || "", x, y + rowH * 0.6);
      }
    }
  });
}

// ── Targets board: one row each (featured bigger) — row boxes for the focus ──
export function targetRows(st, b = VID) {
  const list = (st.targets || []).filter((p) => p.on !== false).slice(0, 10);
  const top = b.y + 28;
  const room = b.h - 48;
  const feat = list.filter((p) => p.featured).length;
  const unit = room / Math.max(1, feat * 1.45 + (list.length - feat));
  const rows = [];
  let y = top;
  list.forEach((p) => {
    const h = Math.min(p.featured ? 140 : 100, unit * (p.featured ? 1.45 : 1));
    rows.push({ p, box: { x: b.x + 24, y, w: b.w - 48, h: h - 8 } });
    y += h;
  });
  return rows;
}
function targetsBoard(ctx, b, st, focusPid = null, fade = 1) {
  ctx.save();
  ctx.globalAlpha = fade;
  const rows = targetRows(st, b);
  if (!rows.length) { ctx.fillStyle = "#8b9bb4"; ctx.font = body(30); ctx.fillText("No targets yet — Graphics tab.", b.x + 36, b.y + 70); }
  rows.forEach(({ p, box }) => {
    if (p.id === focusPid) return;
    targetRow(ctx, box, p, st);
  });
  ctx.restore();
}
function targetRow(ctx, box, p, st) {
  const { look } = st;
  const img = st.imgs?.[p.id] || {};
  ctx.fillStyle = p.featured ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.04)";
  rr(ctx, box.x, box.y, box.w, box.h, 12);
  ctx.fill();
  if (p.featured) { ctx.strokeStyle = look.accent; ctx.lineWidth = 2; rr(ctx, box.x, box.y, box.w, box.h, 12); ctx.stroke(); }
  let x = box.x + 20;
  const photo = look.targets !== "names" ? img.head || img.school : null;
  if (photo) {
    const d = box.h - 16;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + d / 2, box.y + box.h / 2, d / 2, 0, Math.PI * 2);
    ctx.fillStyle = look.c1;
    ctx.fill();
    ctx.clip();
    if (img.head) cover(ctx, img.head, { x, y: box.y + 8, w: d, h: d }, 0);
    else contain(ctx, img.school, { x: x + d * 0.15, y: box.y + 8 + d * 0.15, w: d * 0.7, h: d * 0.7 });
    ctx.restore();
    x += d + 22;
  }
  const big = Math.min(p.featured ? 62 : 44, box.h * 0.62);
  ctx.fillStyle = "#fff";
  ctx.font = disp(look, big);
  const name = `${p.first} ${p.last}`.toUpperCase();
  ctx.fillText(name, x, box.y + box.h / 2 + big * 0.36);
  const nw = ctx.measureText(name).width;
  ctx.fillStyle = look.accent;
  ctx.font = body(Math.min(30, big * 0.55), 800);
  ctx.fillText(`${p.pos || ""}`, x + nw + 18, box.y + box.h / 2 + big * 0.3);
  const pw = ctx.measureText(`${p.pos || ""}`).width;
  ctx.fillStyle = "#c9d4e5";
  ctx.font = body(Math.min(28, big * 0.5), 700);
  ctx.fillText(p.school || "", x + nw + 34 + pw, box.y + box.h / 2 + big * 0.3);
  if (p.day) {
    ctx.textAlign = "right";
    ctx.fillStyle = "#c9d4e5";
    ctx.font = body(24, 800);
    ctx.fillText(`DAY ${p.day}`, box.x + box.w - 24, box.y + box.h / 2 + 9);
    ctx.textAlign = "left";
  }
}

// His action shot in an art box: fit, then his size (p.shotScale) and his
// move (p.shotX / p.shotY, px at full size × s), standing on the box's bottom.
export function drawShot(ctx, img, art, p = {}, s = 1) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const k = Math.min(art.w / iw, art.h / ih) * (p.shotScale || 1);
  const w = iw * k;
  const h = ih * k;
  ctx.drawImage(img, art.x + (art.w - w) / 2 + (p.shotX || 0) * s, art.y + art.h - h + (p.shotY || 0) * s, w, h);
}
const GOOD = "#5cd18a";
const BAD = "#ff7a7a";
const ft = (inches) => (inches ? `${Math.floor(inches / 12)}'${inches % 12}"` : null);
function pill(ctx, x, y, h, text, { fill = null, stroke = null, color = "#fff", font }) {
  ctx.font = font;
  const w = ctx.measureText(text).width + h * 0.9;
  rr(ctx, x, y, w, h, h / 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  ctx.fillStyle = color;
  ctx.fillText(text, x + h * 0.45, y + h * 0.72);
  return w;
}
// ── A target's own graphic (look.focus), drawn into box with content alpha a ──
// No write-up on it (user, 2026-12-03: "i will talk over the draft targets so
// never show the text with a player") — his shot, who he is, his We-Draft.com
// grades (the grade, his ranks, strengths / weaknesses).
function focusGraphic(ctx, box, p, st, a) {
  const { look } = st;
  const img = st.imgs?.[p.id] || {};
  const s = box.w / VID.w;
  ctx.save();
  rr(ctx, box.x, box.y, box.w, box.h, 16 * (1 - clamp01((box.w - 1300) / 140)));
  ctx.clip();
  // The ground.
  if (look.focus === "split") {
    ctx.fillStyle = look.c1;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.fillStyle = look.c2;
    ctx.beginPath();
    ctx.moveTo(box.x, box.y); ctx.lineTo(box.x + box.w * 0.5, box.y); ctx.lineTo(box.x + box.w * 0.36, box.y + box.h); ctx.lineTo(box.x, box.y + box.h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(4,8,16,0.55)";
    ctx.fillRect(box.x + box.w * 0.46, box.y, box.w * 0.54, box.h);
  } else {
    ctx.fillStyle = "#070d19";
    ctx.fillRect(box.x, box.y, box.w, box.h);
    const g = ctx.createRadialGradient(box.x + box.w * 0.24, box.y + box.h * 0.55, 10, box.x + box.w * 0.24, box.y + box.h * 0.55, box.w * 0.55);
    g.addColorStop(0, look.c1); g.addColorStop(1, "rgba(7,13,25,0)");
    ctx.fillStyle = g;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    // Slanted light streaks in the accent.
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = look.accent;
    [0.05, 0.19, 0.31].forEach((x, i) => {
      const bx = box.x + box.w * x;
      ctx.beginPath();
      ctx.moveTo(bx + 180 * s, box.y); ctx.lineTo(bx + (240 + i * 30) * s, box.y); ctx.lineTo(bx + (60 + i * 30) * s, box.y + box.h); ctx.lineTo(bx, box.y + box.h);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }
  ctx.globalAlpha = a;
  // His last name, huge and faint, behind him.
  ctx.save();
  ctx.globalAlpha = a * 0.07;
  ctx.fillStyle = "#fff";
  fit(ctx, String(p.last || "").toUpperCase(), box.w * 0.96, 330 * s, (z) => disp(look, z));
  ctx.fillText(String(p.last || "").toUpperCase(), box.x + 24 * s, box.y + box.h - 30 * s);
  ctx.restore();
  // His shot (or the draft card).
  const art = { x: box.x, y: box.y + box.h * 0.03, w: box.w * 0.46, h: box.h * 0.97 };
  if (look.focus === "card" && img.card) contain(ctx, img.card, { x: art.x + 30 * s, y: box.y + 30 * s, w: art.w - 40 * s, h: box.h - 60 * s });
  else if (img.photo || img.head) drawShot(ctx, img.photo || img.head, art, p, s);
  else if (img.school) contain(ctx, img.school, { x: art.x + art.w * 0.15, y: art.y + art.h * 0.25, w: art.w * 0.7, h: art.h * 0.5 });

  // Who he is.
  const tx = box.x + box.w * 0.49;
  const tw = box.w * 0.47;
  let y = box.y + 58 * s;
  let x = tx;
  x += pill(ctx, x, y, 40 * s, `DRAFT TARGET${p.rank ? ` #${p.rank}` : ""}`, { fill: look.accent, color: ink(look.accent), font: body(24 * s, 800) }) + 10 * s;
  if (p.day) pill(ctx, x, y, 40 * s, `DAY ${p.day}`, { stroke: "#fff", font: body(24 * s, 800) });
  if (img.school) contain(ctx, img.school, { x: box.x + box.w - 120 * s, y: box.y + 34 * s, w: 92 * s, h: 92 * s });
  y += 40 * s;
  ctx.fillStyle = look.focus === "split" ? "#fff" : look.accent;
  ctx.font = disp(look, 60 * s);
  ctx.fillText(String(p.first || "").toUpperCase(), tx, y + 62 * s);
  ctx.fillStyle = "#fff";
  const last = String(p.last || "").toUpperCase();
  const ls = fit(ctx, last, tw - 10 * s, 150 * s, (z) => disp(look, z));
  ctx.fillText(last, tx, y + 62 * s + ls * 0.95);
  y += 62 * s + ls * 0.95 + 46 * s;
  ctx.fillStyle = "#e3e9f2";
  const line = [p.pos, p.school].filter(Boolean).join("  ·  ").toUpperCase();
  fit(ctx, line, tw, 38 * s, (z) => body(z, 800));
  ctx.fillText(line, tx, y);
  const meas = [ft(p.height), p.weight ? `${p.weight} LBS` : null].filter(Boolean).join("  ·  ");
  if (meas) { y += 36 * s; ctx.fillStyle = "#8b9bb4"; ctx.font = body(26 * s, 800); ctx.fillText(meas, tx, y); }
  y += 30 * s;

  // His We-Draft.com grade.
  const label = gradeLabel(p.grade);
  if (label) {
    const gl = gradeLook(label);
    const gh = 104 * s;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    rr(ctx, tx, y, tw, gh, 14 * s); ctx.fill();
    rr(ctx, tx + 12 * s, y + 12 * s, gh - 24 * s + 20 * s, gh - 24 * s, 10 * s);
    ctx.fillStyle = gl.bg; ctx.fill();
    ctx.strokeStyle = gl.border; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    const bx = tx + 12 * s + (gh + -4 * s) / 2;
    if (gl.qualifier) { ctx.font = body(15 * s, 800); ctx.fillText(gl.qualifier, bx, y + 36 * s); }
    ctx.font = disp(look, (gl.qualifier ? 40 : 50) * s);
    ctx.fillText(gl.short, bx, y + (gl.qualifier ? 76 : 70) * s);
    ctx.textAlign = "left";
    const lx = tx + gh + 24 * s;
    ctx.fillStyle = look.accent;
    ctx.font = body(20 * s, 800);
    ctx.fillText("WE-DRAFT.COM GRADE", lx, y + 38 * s);
    ctx.fillStyle = "#fff";
    fit(ctx, label.toUpperCase(), tx + tw - lx - 16 * s, 50 * s, (z) => disp(look, z));
    ctx.fillText(label.toUpperCase(), lx, y + 86 * s);
    y += gh + 14 * s;
  }
  // His ranks.
  const ranks = [["BOARD", p.boardRank ? `#${p.boardRank}` : null], [`${p.pos || "POS"} RANK`, p.posRank ? `#${p.posRank}` : null], ["CLASS RANK", p.classRank != null ? `#${p.classRank}` : null]].filter(([, v]) => v);
  if (ranks.length) {
    const gap = 12 * s;
    const rw = (tw - gap * (ranks.length - 1)) / ranks.length;
    const rh = 84 * s;
    ranks.forEach(([k, v], i) => {
      const rx = tx + i * (rw + gap);
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      rr(ctx, rx, y, rw, rh, 12 * s); ctx.fill();
      ctx.fillStyle = look.accent;
      ctx.fillRect(rx, y + rh - 4 * s, rw, 4 * s);
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff";
      ctx.font = disp(look, 46 * s);
      ctx.fillText(v, rx + rw / 2, y + 48 * s);
      ctx.fillStyle = "#8b9bb4";
      ctx.font = body(17 * s, 800);
      ctx.fillText(k, rx + rw / 2, y + 72 * s);
      ctx.textAlign = "left";
    });
    y += rh + 18 * s;
  }
  // Strengths / weaknesses: two columns of chips.
  const cols = [["STRENGTHS", (p.strengths || []).slice(0, 3), GOOD], ["WEAKNESSES", (p.weaknesses || []).slice(0, 3), BAD]].filter(([, l]) => l.length);
  const cw = (tw - 16 * s) / 2;
  cols.forEach(([k, list, col], i) => {
    const cx = tx + i * (cw + 16 * s);
    let cy = y;
    ctx.fillStyle = col;
    ctx.font = body(18 * s, 800);
    ctx.fillText(k, cx, cy + 16 * s);
    cy += 26 * s;
    list.forEach((t) => {
      if (cy + 36 * s > box.y + box.h - 14 * s) return;
      ctx.font = body(21 * s, 800);
      const txt = String(t).toUpperCase();
      let fs = 21 * s;
      while (fs > 12 && ctx.measureText(txt).width > cw - 24 * s) { fs -= 1; ctx.font = body(fs, 800); }
      rr(ctx, cx, cy, cw, 34 * s, 17 * s);
      ctx.strokeStyle = `${col}88`; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillText(txt, cx + 12 * s, cy + 24 * s);
      cy += 42 * s;
    });
  });
  ctx.restore();
}

// ── Mock: the strip across the top of VID (the pick he's on) + the side column ──
function clockStrip(ctx, b, st) {
  const { look, clock } = st;
  const mk = clock?.pick;
  const g = ctx.createLinearGradient(b.x, 0, b.x + 760, 0);
  g.addColorStop(0, look.c1); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = look.accent;
  ctx.fillRect(b.x, b.y + b.h - 4, b.w, 4);
  if (st.team.logo) contain(ctx, st.team.logo, { x: b.x + 22, y: b.y + 17, w: 112, h: 112 });
  const x = b.x + 156;
  if (mk) {
    const live = clock.onClock && !clock.made;
    ctx.fillStyle = live ? "#ff5a5f" : look.accent;
    ctx.font = body(26, 800);
    const lab = live ? "ON THE CLOCK" : clock.made ? "PICK MADE" : "UP NEXT";
    if (live) { const pulse = 0.55 + 0.45 * Math.sin((st.t || 0) * 6); ctx.globalAlpha = pulse; ctx.beginPath(); ctx.arc(x + 9, b.y + 34, 9, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.fillText(lab, x + (live ? 28 : 0), b.y + 43);
    const t1 = `ROUND ${mk.r}`;
    const t2 = ` · PICK ${mk.n ?? mk.o}`;
    fit(ctx, t1 + t2, 640, 86, (z) => disp(look, z));
    ctx.fillStyle = "#fff";
    ctx.fillText(t1, x, b.y + 118);
    const rw = ctx.measureText(t1).width;
    ctx.fillStyle = look.accent;
    ctx.fillText(t2, x + rw, b.y + 118);
    const tw = ctx.measureText(t1 + t2).width;
    ctx.fillStyle = "#c9d4e5";
    ctx.font = body(26, 700);
    ctx.fillText(`No. ${mk.o} overall${mk.via ? ` · via ${mk.via}` : ""}`, x + tw + 24, b.y + 114);
  } else {
    ctx.fillStyle = "#fff";
    ctx.font = disp(look, 84);
    ctx.fillText("THE MOCK DRAFT", x, b.y + 108);
  }
  // Right: his picks still to come.
  const made = new Set((st.haul || []).map((p) => p.o));
  const next = (st.picksHeld || []).filter((p) => !made.has(p.o) && (!mk || p.o > mk.o)).slice(0, 4);
  if (next.length) {
    const rx = b.x + b.w - 24;
    ctx.textAlign = "right";
    ctx.fillStyle = "#8b9bb4";
    ctx.font = body(20, 800);
    ctx.fillText("STILL TO COME", rx, b.y + 44);
    let cx = rx;
    [...next].reverse().forEach((p) => {
      ctx.font = disp(look, 40);
      const w = ctx.measureText(pickName(p)).width + 26;
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      rr(ctx, cx - w, b.y + 62, w, 52, 10); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.fillText(pickName(p), cx - w / 2, b.y + 103);
      cx -= w + 10;
    });
    ctx.textAlign = "left";
  }
}
function mockSide(ctx, b, st) {
  const { look } = st;
  glass(ctx, b, 12, 0.6);
  let y = b.y + 40;
  ctx.fillStyle = "#8b9bb4";
  ctx.font = body(22, 800);
  ctx.fillText("NEEDS LEFT", b.x + 18, y);
  y += 16;
  const needs = (st.needsLeft || []).slice(0, 6);
  needs.forEach((n) => {
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    rr(ctx, b.x + 14, y, b.w - 28, 44, 8); ctx.fill();
    ctx.fillStyle = look.accent;
    ctx.fillRect(b.x + 14, y, 5, 44);
    ctx.fillStyle = "#fff";
    fit(ctx, String(n).toUpperCase(), b.w - 56, 30, (z) => disp(look, z));
    ctx.fillText(String(n).toUpperCase(), b.x + 32, y + 33);
    y += 52;
  });
  if (!needs.length) { ctx.fillStyle = "#c9d4e5"; ctx.font = body(24, 700); ctx.fillText("All filled", b.x + 18, y + 30); y += 44; }
  y += 30;
  ctx.fillStyle = "#8b9bb4";
  ctx.font = body(22, 800);
  ctx.fillText("ON THE BOARD", b.x + 18, y);
  y += 12;
  const room = Math.max(0, Math.floor((b.y + b.h - 12 - y) / 52));
  const left = (st.targetsLeft || []).slice(0, room);
  left.forEach((p) => {
    const img = st.imgs?.[p.id] || {};
    let x = b.x + 18;
    if (img.head && look.targets !== "names") {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x + 20, y + 26, 20, 0, Math.PI * 2);
      ctx.fillStyle = look.c1;
      ctx.fill();
      ctx.clip();
      cover(ctx, img.head, { x, y: y + 6, w: 40, h: 40 }, 0);
      ctx.restore();
      x += 50;
    }
    ctx.fillStyle = "#fff";
    const nm = `${p.first?.[0] || ""}. ${p.last}`.toUpperCase();
    fit(ctx, nm, b.x + b.w - 70 - x, 28, (z) => disp(look, z));
    ctx.fillText(nm, x, y + 36);
    ctx.textAlign = "right";
    ctx.fillStyle = look.accent;
    ctx.font = body(20, 800);
    ctx.fillText(p.pos || "", b.x + b.w - 16, y + 34);
    ctx.textAlign = "left";
    y += 52;
  });
  if (!left.length && room) { ctx.fillStyle = "#c9d4e5"; ctx.font = body(24, 700); ctx.fillText("—", b.x + 18, y + 34); }
}

// ── The pick takeover (the whole screen) ──
const TK_IN = 0.55;
const TK_OUT = 0.5;
function bars(ctx, look, u, dir = 1) {
  // Three slanted bars sweeping across: c1, accent, c2.
  [look.c1, look.accent, look.c2].forEach((c, i) => {
    const k = easeInOut(clamp01(u * 1.25 - i * 0.12));
    const x = dir > 0 ? lerp(-W * 1.3, W * 1.3, k) : lerp(W * 1.3, -W * 1.3, k);
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x - 200, 0); ctx.lineTo(x + W * 0.9, 0); ctx.lineTo(x + W * 0.9 - 400, H); ctx.lineTo(x - 600, H);
    ctx.closePath();
    ctx.fill();
  });
}
function takeoverGraphic(ctx, st, k) {
  const { look } = st;
  const p = st.takeover.pick || {};
  const img = st.imgs?.[p.pid] || {};
  const style = look.takeover;
  // The page under it.
  if (style === "split") {
    ctx.fillStyle = look.c1;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = look.c2;
    ctx.beginPath();
    ctx.moveTo(W * 0.58, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H); ctx.lineTo(W * 0.42, H);
    ctx.closePath();
    ctx.fill();
  } else {
    background(ctx, { ...look, bg: "stadium", watermark: false }, null, (st.t || 0) * 2);
    const g = ctx.createRadialGradient(W * 0.62, H * 0.55, 20, W * 0.62, H * 0.55, 820);
    g.addColorStop(0, `${look.c1}`); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  if (st.team.logo) { ctx.globalAlpha = 0.12; contain(ctx, st.team.logo, { x: W * 0.4, y: 40, w: W * 0.6, h: H - 80 }); ctx.globalAlpha = 1; }
  // The art (left of the face cam's window): his photo slides up, or the draft card turns in.
  const pu = easeOut((k - 0.3) / 0.7);
  if (style === "card" && img.card) {
    ctx.save();
    ctx.translate(1180, H * 0.52 + (1 - pu) * 260);
    ctx.rotate((-6 + (1 - pu) * -14) * (Math.PI / 180));
    ctx.globalAlpha = pu;
    contain(ctx, img.card, { x: -320, y: -400, w: 640, h: 800 });
    ctx.restore();
  } else {
    const art = img.photo || img.head;
    const tg = (st.targets || []).find((x) => x.id === p.pid) || {}; // his shot's size / move, as set for his focus
    ctx.globalAlpha = pu;
    if (art) drawShot(ctx, art, { x: 880 + (1 - pu) * 160, y: 80, w: 620, h: H - 80 }, tg, (H - 80) / (VID.h * 0.97));
    else if (img.school) contain(ctx, img.school, { x: 960, y: H * 0.22, w: 520, h: H * 0.56 });
    ctx.globalAlpha = 1;
  }
  // The words, one after another.
  const step = (i) => easeOut((k - 0.5 - i * 0.16) / 0.5);
  const lx = 110;
  const txt = style === "split" ? ink(look.c1) : "#fff";
  ctx.save();
  let a = step(0);
  ctx.globalAlpha = a;
  ctx.fillStyle = style === "split" ? txt : look.accent;
  ctx.font = body(44, 800);
  ctx.fillText(String(look.kicker || "THE PICK IS IN").toUpperCase(), lx - (1 - a) * 80, 250);
  a = step(1);
  ctx.globalAlpha = a;
  ctx.fillStyle = txt;
  fit(ctx, `ROUND ${p.r ?? "?"} · PICK ${p.n ?? p.o ?? "?"}`, 860, 120, (z) => disp(look, z));
  ctx.fillText(`ROUND ${p.r ?? "?"} · PICK ${p.n ?? p.o ?? "?"}`, lx - (1 - a) * 80, 380);
  a = step(2);
  ctx.globalAlpha = a;
  const n1 = String(p.first || (p.name || "").split(" ")[0] || "").toUpperCase();
  const n2 = String(p.last || (p.name || "").split(" ").slice(1).join(" ") || "").toUpperCase();
  fit(ctx, n2.length > n1.length ? n2 : n1, 860, 220, (z) => disp(look, z));
  const lh = parseFloat(ctx.font) || 200;
  ctx.fillText(n1, lx - (1 - a) * 120, 380 + lh * 0.95);
  ctx.fillText(n2, lx - (1 - a) * 120, 380 + lh * 1.82);
  a = step(3);
  ctx.globalAlpha = a;
  ctx.fillStyle = style === "split" ? txt : look.accent;
  fit(ctx, [p.pos, p.school].filter(Boolean).join("  ·  ").toUpperCase(), 760, 54, (z) => body(z, 800));
  const line = [p.pos, p.school].filter(Boolean).join("  ·  ").toUpperCase();
  ctx.fillText(line, lx, 380 + lh * 1.82 + 90);
  if (img.school) contain(ctx, img.school, { x: lx + ctx.measureText(line).width + 24, y: 380 + lh * 1.82 + 36, w: 70, h: 70 });
  ctx.restore();
  if (st.team.logo) contain(ctx, st.team.logo, { x: 110, y: 60, w: 110, h: 110 });
  // A flash as it lands.
  if (look.flash) {
    const f = 1 - Math.abs((k - TK_IN) / 0.18);
    if (f > 0) { ctx.globalAlpha = f * 0.75; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  }
}
const takeoverFull = (tk) => !!tk && tk.k > TK_IN * 0.6 && tk.k < tk.dur - TK_OUT * 0.4;

// ── Where the camera and the sim go at t ──
export function boxesAt(st) {
  const { section, since = 0, look, takeover } = st;
  if (takeoverFull(takeover)) return { FACE: look.takeoverFace === "hidden" ? NONE : FACE, FILM: null };
  if (section === "mock") return { FACE, FILM: lerpBox(VID, MOCK.FILM, easeInOut(since / MOCK_IN)) };
  if (section === "intro") return { FACE: VID, FILM: null };
  // From the intro's big face cam (VID) to its window.
  const u = st.fromIntro ? easeInOut(since / 0.8) : 1;
  return { FACE: lerpBox(VID, FACE, u), FILM: null };
}

// The progress bar (the other videos'): st.bar = { on, total, chapters, icons, featured, images }.
function progressBar(ctx, st) {
  const b = st.bar;
  if (!b || !b.on || !b.chapters?.length || st.section === "intro") return false;
  drawProgressBar(ctx, { accent: st.look.accent, dark: darkOf(st.look), t: st.t || 0, total: b.total, chapters: b.chapters, icons: b.icons || {}, featured: b.featured || null, images: b.images || {} });
  return true;
}

/**
 * The frame at one moment. st: { t, section, since (s into it), fromIntro (the section before was the intro),
 *   look, team: { name, logo }, year, needs, targets, imgs, picksHeld, siteLogo (the We-Draft.com logo),
 *   bar: { on, total, chapters, icons, featured, images } (the progress bar),
 *   focus (focusAt) — the target: focusTarget, clock: { pick, onClock, made }, haul, needsLeft, targetsLeft,
 *   takeover: { pick, k, dur } }
 * Leaves the sim's window clear; draws the face cam's ring (the camera goes in after).
 */
export function drawFrame(ctx, st) {
  const { look, section } = st;
  ctx.clearRect(0, 0, W, H);
  const boxes = boxesAt(st);
  const tk = st.takeover;
  const tkFull = takeoverFull(tk);
  const year = st.year;
  const teamName = String(st.team.name || "").toUpperCase();

  if (!tkFull) {
    background(ctx, look, st.team.logo, st.t || 0);
    if (section === "mock") {
      header(ctx, st, "THE MOCK DRAFT", `${teamName}  ·  ${year} NFL DRAFT  ·  7 ROUNDS`);
      haulPanel(ctx, PANEL, st);
      screen(ctx, look);
      const u = easeInOut((st.since || 0) / MOCK_IN);
      ctx.globalAlpha = u;
      clockStrip(ctx, MOCK.CLOCK, st);
      mockSide(ctx, MOCK.SIDE, st);
      ctx.globalAlpha = 1;
      if (boxes.FILM) {
        ctx.strokeStyle = look.accent;
        ctx.lineWidth = 4;
        ctx.strokeRect(boxes.FILM.x - 2, boxes.FILM.y - 2, boxes.FILM.w + 4, boxes.FILM.h + 4);
        hole(ctx, boxes.FILM);
      }
      vidOutline(ctx, look);
      // The mock's open: its title swept across VID.
      if ((st.since || 0) < MOCK_IN + 1.6) {
        const k = st.since || 0;
        const a = Math.min(easeOut(k / 0.4), 1 - easeOut((k - MOCK_IN - 1.1) / 0.5));
        if (a > 0) {
          const cy = VID.y + VID.h / 2;
          ctx.save();
          ctx.globalAlpha = a;
          ctx.fillStyle = look.c1;
          ctx.fillRect(VID.x, cy - 90, VID.w, 180);
          ctx.fillStyle = look.accent;
          ctx.fillRect(VID.x, cy + 84, VID.w, 6);
          ctx.fillStyle = ink(look.c1);
          ctx.font = disp(look, 150);
          ctx.textAlign = "center";
          ctx.fillText("THE MOCK DRAFT", VID.x + VID.w / 2 + (1 - a) * 200, cy + 54);
          ctx.restore();
        }
      }
    } else {
      const nNeeds = (st.needs || []).filter((n) => n.on !== false).length;
      const nTargets = (st.targets || []).filter((p) => p.on !== false).length;
      if (section === "intro") header(ctx, st, teamName, `${year} NFL DRAFT  ·  NEEDS  ·  TARGETS  ·  7-ROUND MOCK`);
      else if (section === "needs") header(ctx, st, "TEAM NEEDS", `${teamName}  ·  ${nNeeds} SPOTS TO FILL`);
      else header(ctx, st, "DRAFT TARGETS", `${teamName}  ·  ${nTargets} PLAYERS TO WATCH`);
      picksPanel(ctx, PANEL, st);
      if (section === "intro") faceLogo(ctx, st);
      else {
        screen(ctx, look);
        if (section === "needs") needsBoard(ctx, VID, st);
        if (section === "targets") {
          const fo = st.focus;
          if (fo && st.focusTarget) {
            // His row → all of VID, and back.
            const rows = targetRows(st);
            const from = rows.find((r) => r.p.id === st.focusTarget.id)?.box || { x: VID.x + 200, y: VID.y + 300, w: VID.w - 400, h: 100 };
            const grow = easeInOut(fo.u) * (1 - easeInOut(fo.v));
            targetsBoard(ctx, VID, st, grow > 0.02 ? st.focusTarget.id : null, 1 - grow);
            if (grow < 0.05) targetRow(ctx, from, st.focusTarget, st);
            else focusGraphic(ctx, lerpBox(from, VID, grow), st.focusTarget, st, clamp01((grow - 0.45) / 0.55));
          } else targetsBoard(ctx, VID, st);
        }
        if (st.fromIntro && (st.since || 0) < 0.8) faceLogo(ctx, st); // (the face cam flies back up over it)
      }
      vidOutline(ctx, look);
    }
    if (!progressBar(ctx, st)) siteLogo(ctx, st.siteLogo);
    if (boxes.FACE.w > 0 && boxes.FACE !== VID) ring(ctx, boxes.FACE, look);
  }

  if (tk) {
    const { k, dur } = tk;
    if (tkFull) {
      takeoverGraphic(ctx, st, k);
      if (boxes.FACE.w > 0) ring(ctx, boxes.FACE, look);
    }
    // In: the bars sweep over; out: they sweep back off.
    if (k < TK_IN) bars(ctx, look, k / TK_IN, 1);
    else if (k > dur - TK_OUT) bars(ctx, look, (k - (dur - TK_OUT)) / TK_OUT, -1);
  }
  return boxes;
}

export { FOCUS_IN };
