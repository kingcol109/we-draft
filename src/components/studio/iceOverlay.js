// src/components/studio/iceOverlay.js
//
// The Ice Cold Cut-Up's graphics on the film (components/studio/IceStudio.jsx;
// user, 2026-11-29) — kept light, in the outline's ice look:
//   drawSpot     his Film Manager circle / arrow on the play, from the play's
//                start until the moment it was put down (as the Film Manager shows it)
//   drawChip     the game, top left of the film window, as each play starts:
//                the opponent's logo and the year (the name only without a logo)
//   drawSection  the section's label, bottom right of the film window —
//                frosted, see-through, a few flakes
// and the left panel's turn: cardAt(cards, t) → { a, b, mix }.
// Canvas-drawn, the same in the preview and the export.
import { drawMark, MARK_SIZES } from "../film/FilmPlayer";
import { ICE_NAVY, ICE_BLUE } from "../../utils/youtube/icecold";

const FONT = (size, w = 600) => `${w} ${size}px "Franklin Gothic", "Franklin Gothic Demi", Arial, sans-serif`;
const ease = (x) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3;

function round(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
// A six-armed flake.
function flake(ctx, x, y, s, alpha = 1, spin = 0) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (spin) { ctx.translate(x, y); ctx.rotate(spin); ctx.translate(-x, -y); }
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = Math.max(1.5, s * 0.14);
  ctx.lineCap = "round";
  for (let k = 0; k < 3; k += 1) {
    const a = (Math.PI / 3) * k;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s);
    ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
    ctx.stroke();
  }
  ctx.restore();
}

// His mark on a play. spot: { t, x, y, kind, size, color } (x / y 0–1 of the
// frame, size of its height, t game time); srcT: the play's game time now.
export function drawSpot(ctx, box, spot, playIn, srcT) {
  if (!spot || srcT < playIn - 0.05 || srcT > spot.t + 0.05) return;
  const kind = spot.kind || "circle";
  const size = (spot.size || MARK_SIZES[kind] || MARK_SIZES.circle) * box.h;
  drawMark(ctx, kind, box.x + spot.x * box.w, box.y + spot.y * box.h, size, spot.color || "#f6a21d");
}

// The game chip (user, 2026-11-29): up the whole video, top left of the film
// window. play: { opp, year }; logo: an image (or null); local: seconds into
// the play; prev / prevLogo: the play before it. The first play: it slides in
// as its icicles grow. A play from another game: the chip FREEZES into the
// next — frost creeps in from both ends over the old game, the chip resizes
// under the ice, the new game shows through as it thaws. Same game: it stays as is.
const CHIP_H = 64;
const sameGame = (a, b) => !!a && !!b && a.opp === b.opp && String(a.year || "") === String(b.year || "");
// Just the opponent's logo and the year (user, 2026-12-13: no "VS TCU") — the
// name only when there's no logo to show.
function chipSize(ctx, play, logo) {
  const name = logo ? "" : `VS ${String(play.opp).toUpperCase()}`;
  const year = String(play.year || "");
  ctx.font = FONT(30);
  const nw = name ? ctx.measureText(name).width + 14 : 0;
  ctx.font = FONT(20);
  const yw = year ? ctx.measureText(year).width + 22 : 0;
  const ls = logo ? 48 : 0;
  return { name, year, nw, yw, ls, w: 20 + (ls ? ls + (yw ? 12 : 0) : 0) + nw + yw + 20 };
}
function chipContent(ctx, x, y, m, logo, alpha, w = m.w) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const h = CHIP_H;
  // Kept inside the chip (it resizes under the ice).
  round(ctx, x, y, w, h, 16);
  ctx.clip();
  let cx = x + 20;
  if (logo) { ctx.drawImage(logo, cx, y + (h - m.ls) / 2, m.ls, m.ls); cx += m.ls + 12; }
  ctx.textBaseline = "middle";
  if (m.name) {
    ctx.fillStyle = ICE_NAVY;
    ctx.font = FONT(30);
    ctx.fillText(m.name, cx, y + h / 2 + 1);
  }
  cx += m.nw;
  if (m.year) {
    round(ctx, cx, y + 17, m.yw, 30, 15);
    ctx.fillStyle = ICE_NAVY;
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = FONT(20);
    ctx.fillText(m.year, cx + 11, y + h / 2 + 1);
  }
  ctx.restore();
}
// Frost over the chip: creeping in from both ends (cover 0–1), then as a sheet (alpha).
const FERNS = [[0.08, 0.2, 0.55], [0.14, 0.7, 0.4], [0.22, 0.35, 0.7], [0.3, 0.85, 0.45], [0.38, 0.15, 0.5], [0.45, 0.6, 0.6]];
function frost(ctx, x, y, w, h, cover, alpha, radius = 16) {
  if (alpha <= 0 || cover <= 0) return;
  ctx.save();
  round(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.globalAlpha *= alpha;
  const reach = (w / 2) * cover + 18;
  [[x, 1], [x + w, -1]].forEach(([ex, dir]) => {
    const g = ctx.createLinearGradient(ex, 0, ex + dir * reach, 0);
    g.addColorStop(0, "rgba(240,248,255,0.98)");
    g.addColorStop(Math.max(0, 1 - 36 / reach), "rgba(226,241,254,0.95)");
    g.addColorStop(1, "rgba(226,241,254,0)");
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(ex, ex + dir * reach), y, reach, h);
    // Crystal ferns in the frost.
    ctx.strokeStyle = "rgba(136,194,243,0.85)";
    ctx.lineWidth = 1.4;
    ctx.lineCap = "round";
    FERNS.forEach(([fx, fy, fl]) => {
      const d = fx * w;
      if (d > reach - 20) return;
      const sx = ex + dir * d;
      const sy = y + fy * h;
      const len = fl * 26;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dir * len, sy - len * 0.35);
      for (let k = 1; k <= 3; k += 1) {
        const bx = sx + dir * len * (k / 4);
        const by = sy - len * 0.35 * (k / 4);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + dir * 6, by - 7);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + dir * 6, by + 5);
      }
      ctx.stroke();
    });
  });
  ctx.restore();
}
const FREEZE = { cover: 0.42, swap: 0.5, thaw: 0.95 };
export function drawChip(ctx, box, play, logo, local, prev = null, prevLogo = null) {
  if (!play?.opp || local < 0) return;
  const m = chipSize(ctx, play, logo);
  const x = box.x + 24;
  const y = box.y + 24;
  const h = CHIP_H;
  const changing = prev?.opp && !sameGame(prev, play) && local < FREEZE.thaw;
  const first = !prev?.opp;
  const pm = changing ? chipSize(ctx, prev, prevLogo) : null;
  // Its width: the old game's, eased to the new one's under the ice.
  const morph = changing ? ease((local - 0.3) / 0.35) : 1;
  const w = changing ? pm.w + (m.w - pm.w) * morph : m.w;
  const inP = first ? ease(local / 0.3) : 1;
  ctx.save();
  ctx.globalAlpha = inP;
  const cx0 = x - (1 - inP) * 40;
  ctx.shadowColor = "rgba(0,40,90,0.35)";
  ctx.shadowBlur = 14;
  round(ctx, cx0, y, w, h, 16);
  ctx.fillStyle = "rgba(255,255,255,0.86)";
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 3;
  ctx.strokeStyle = ICE_BLUE;
  ctx.stroke();
  // Icicles: grown in on the first play, always there after (a drop now and then).
  icicles(ctx, cx0, y + h, w, first ? ease((local - 0.12) / 0.5) : 1, local);
  if (changing) {
    // Old game under the creeping frost, then the new one as it thaws.
    const cover = ease(local / FREEZE.cover);
    const thaw = ease((local - FREEZE.swap) / (FREEZE.thaw - FREEZE.swap));
    if (local < FREEZE.swap) chipContent(ctx, cx0, y, pm, prevLogo, 1, w);
    else chipContent(ctx, cx0, y, m, logo, thaw, w);
    frost(ctx, cx0, y, w, h, cover, local < FREEZE.swap ? 1 : 1 - thaw);
    // A glint as it thaws.
    if (local > FREEZE.swap && thaw < 1) {
      ctx.save();
      ctx.globalAlpha *= 1 - thaw;
      ctx.fillStyle = "#fff";
      sparkle(ctx, cx0 + w - 16, y + 10, 7);
      sparkle(ctx, cx0 + 14, y + h - 8, 5);
      ctx.restore();
    }
  } else chipContent(ctx, cx0, y, m, logo, 1);
  ctx.restore();
}

// Icicles hanging from a bottom edge (x … x + w at y): grow 0–1; t for the drip.
const ICICLES = [14, 26, 11, 32, 17, 22, 9, 28, 15, 20];
function icicles(ctx, x, y, w, grow, t) {
  if (grow <= 0) return;
  ctx.save();
  const step = 30;
  const n = Math.max(2, Math.floor((w - 28) / step));
  const x0 = x + (w - (n - 1) * step) / 2;
  let longest = null;
  for (let i = 0; i < n; i += 1) {
    const len = ICICLES[i % ICICLES.length] * grow;
    const wd = 9 + (i % 3);
    const ix = x0 + i * step + ((i * 7) % 5) - 2;
    const g = ctx.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, "rgba(255,255,255,0.96)");
    g.addColorStop(0.55, "rgba(214,236,253,0.9)");
    g.addColorStop(1, "rgba(136,194,243,0.75)");
    ctx.beginPath();
    ctx.moveTo(ix - wd / 2, y - 2);
    ctx.quadraticCurveTo(ix - wd * 0.3, y + len * 0.55, ix + 0.5, y + len);
    ctx.quadraticCurveTo(ix + wd * 0.3, y + len * 0.55, ix + wd / 2, y - 2);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(136,194,243,0.9)";
    ctx.stroke();
    // A glint down one side.
    ctx.beginPath();
    ctx.moveTo(ix - wd * 0.18, y + 2);
    ctx.lineTo(ix - wd * 0.05, y + len * 0.6);
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (!longest || len > longest.len) longest = { ix, len };
  }
  // One drop forms at the longest tip and falls.
  const d = (t - 1.0) / 0.9;
  if (longest && grow >= 1 && d > 0 && d < 1) {
    const form = Math.min(1, d / 0.45);
    const fall = Math.max(0, (d - 0.45) / 0.55);
    ctx.globalAlpha *= 1 - fall;
    ctx.beginPath();
    ctx.arc(longest.ix + 0.5, y + longest.len + 3 + fall * fall * 40, 2.6 * form, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(214,236,253,0.95)";
    ctx.fill();
  }
  ctx.restore();
}

// The section's label: see-through frost, bottom right. local: seconds into
// the section; prev: the label before it. The first one pops in (a shine
// across it, the flake spins, sparkles); after that each change MORPHS
// (user, 2026-11-29): the label freezes over, the pill resizes under the
// ice (staying in the corner), the next label thaws through — like the game chip.
const SEC_H = 52;
const backOut = (x) => { const c1 = 1.70158; const c3 = c1 + 1; const p = Math.max(0, Math.min(1, x)) - 1; return 1 + c3 * p ** 3 + c1 * p ** 2; };
const secWidth = (ctx, text) => { ctx.font = FONT(28); return ctx.measureText(text).width + 76; };
// The pill at width w (its right edge in the film's corner), its words at textAlpha.
function sectionPill(ctx, box, text, { w = secWidth(ctx, text), textAlpha = 1, alpha = 1, scale = 1, spin = 0, gleam = -1, after = null } = {}) {
  ctx.save();
  const h = SEC_H;
  const x = box.x + box.w - 22 - w;
  const y = box.y + box.h - 22 - h;
  // Scaled about its bottom-right corner (it sits in the film's corner).
  ctx.translate(x + w, y + h);
  ctx.scale(scale, scale);
  ctx.translate(-(x + w), -(y + h));
  ctx.globalAlpha = 0.92 * alpha;
  round(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = "rgba(136,194,243,0.34)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.stroke();
  // The shine: a bright band sweeping left to right, inside the pill.
  if (gleam >= 0 && gleam <= 1) {
    ctx.save();
    round(ctx, x, y, w, h, h / 2);
    ctx.clip();
    const gx = x - 60 + gleam * (w + 120);
    const g = ctx.createLinearGradient(gx - 40, 0, gx + 40, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(gx - 40, y, 80, h);
    ctx.restore();
  }
  // A little snow on the frost.
  [[0.18, 0.3, 2.2], [0.42, 0.78, 1.6], [0.66, 0.22, 1.8], [0.86, 0.7, 2.4], [0.93, 0.32, 1.4]].forEach(([fx, fy, r]) => {
    ctx.beginPath();
    ctx.arc(x + fx * w, y + fy * h, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fill();
  });
  flake(ctx, x + 28, y + h / 2, 11, 0.95, spin);
  if (textAlpha > 0) {
    ctx.save();
    round(ctx, x, y, w, h, h / 2);
    ctx.clip();
    ctx.globalAlpha *= textAlpha;
    ctx.font = FONT(28);
    ctx.fillStyle = "#fff";
    ctx.shadowColor = "rgba(0,40,90,0.7)";
    ctx.shadowBlur = 6;
    ctx.textBaseline = "middle";
    ctx.fillText(text, x + 50, y + h / 2 + 1);
    ctx.restore();
  }
  if (after) after(x, y, w, h);
  ctx.restore();
  return { x, y, w, h };
}
function sparkle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}
export function drawSection(ctx, box, label, local, prev = null) {
  if (!label || local < 0) return;
  const text = String(label).toUpperCase();
  // A change: freeze over, resize under the ice, thaw into the new one.
  if (prev && local < FREEZE.thaw) {
    const old = String(prev).toUpperCase();
    const wOld = secWidth(ctx, old);
    const wNew = secWidth(ctx, text);
    const w = wOld + (wNew - wOld) * ease((local - 0.3) / 0.35);
    const cover = ease(local / FREEZE.cover);
    const thaw = ease((local - FREEZE.swap) / (FREEZE.thaw - FREEZE.swap));
    const before = local < FREEZE.swap;
    sectionPill(ctx, box, before ? old : text, {
      w, textAlpha: before ? 1 : thaw, spin: ease(local / FREEZE.thaw) * Math.PI,
      after: (x, y, pw, ph) => {
        frost(ctx, x, y, pw, ph, cover, (before ? 1 : 1 - thaw) * 0.9, ph / 2);
        if (!before && thaw < 1) {
          ctx.save();
          ctx.globalAlpha *= 1 - thaw;
          ctx.fillStyle = "#fff";
          sparkle(ctx, x + 18, y + 8, 7);
          sparkle(ctx, x + pw - 22, y + ph - 6, 5);
          ctx.restore();
        }
      },
    });
    return;
  }
  // The first section: pops in.
  if (!prev && local < 1) {
    const pop = backOut(local / 0.45);
    const r = sectionPill(ctx, box, text, {
      alpha: Math.min(1, local / 0.18), scale: 0.6 + 0.4 * pop, spin: (1 - ease(local / 0.9)) * Math.PI * 1.5, gleam: (local - 0.25) / 0.6,
    });
    // Sparkles bursting off it.
    const b = (local - 0.08) / 0.8;
    if (b > 0 && b < 1) {
      ctx.save();
      ctx.globalAlpha = (1 - b) * 0.95;
      ctx.fillStyle = "#fff";
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      [[-0.95, -1, 7], [-0.35, -1.25, 5], [0.3, -1.2, 6], [0.9, -1, 5], [-1.1, -0.1, 4], [1.1, -0.2, 4]].forEach(([dx, dy, sz]) => {
        const d = ease(b) * 34;
        sparkle(ctx, cx + dx * (r.w / 2 + d * 0.6), cy + dy * (r.h / 2 + d), sz * (1 - b * 0.5));
      });
      ctx.restore();
    }
    return;
  }
  sectionPill(ctx, box, text);
}

// The left panel's turn. cards: [{ key, secs }] in order (looping);
// → { a (key), b (the next, while fading), mix 0–1 }.
export const PANEL_FADE = 0.8;
export function cardAt(cards, t) {
  if (!cards.length) return { a: null, b: null, mix: 0 };
  const total = cards.reduce((s, c) => s + c.secs, 0);
  let pos = ((t % total) + total) % total;
  for (let i = 0; i < cards.length; i += 1) {
    const c = cards[i];
    if (pos < c.secs) {
      const next = cards[(i + 1) % cards.length];
      const fadeFrom = c.secs - PANEL_FADE;
      if (cards.length > 1 && pos > fadeFrom) return { a: c.key, b: next.key, mix: (pos - fadeFrom) / PANEL_FADE };
      return { a: c.key, b: null, mix: 0 };
    }
    pos -= c.secs;
  }
  return { a: cards[0].key, b: null, mix: 0 };
}

// What the cards say. report: utils/instagram/spotlight.js scoutingReport's.
export function reportPanel(report, player) {
  if (!report) return null;
  const strengths = (report.strengths || []).slice(0, 3).map((x) => x.term);
  const weaknesses = (report.weaknesses || []).slice(0, 2).map((x) => x.term);
  const graded = report.evals > 0 && report.grade?.label && report.grade.label !== "Watchlist";
  if (!graded && !strengths.length && !weaknesses.length) return null;
  const ranks = [
    report.posRank ? `#${report.posRank} ${String(player.Position || "").toUpperCase()}` : "",
    report.classRank ? `#${report.classRank} OVERALL` : "",
  ].filter(Boolean);
  return {
    kind: "report", title: "We-Draft Scouting Report",
    grade: graded ? { label: report.grade.label, bg: report.grade.bg } : null,
    ranks, strengths, weaknesses,
  };
}
const OL = new Set(["OL", "OT", "OG", "IOL", "C", "G", "T"]);
export const isLineman = (pos) => OL.has(String(pos || "").toUpperCase());
