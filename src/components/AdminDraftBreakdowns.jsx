// src/components/AdminDraftBreakdowns.jsx
//
// Admin → Videos → Graphics → Draft Breakdowns: the ~4-minute YouTube player
// breakdowns' frames, 1920×1080 PNGs for Premiere, in the site's blue and
// gold (a school's colors only as an accent — the background card's photo
// tile, the title card's stripe). Bebas Neue + Barlow Condensed, the On the
// Clock broadcast's fonts (Google Fonts).
//
// Standard windows, so footage drops in at a round scale:
//   film window  1440×810 at (36, 150)  — 1080p footage at 75%
//   face cam      384×216 at (1500, 36) — 1080p webcam at 20%
// both transparent. Under the face, the segment's panel; along the bottom,
// the tracker and the We-Draft.com logo.
//
// The show, and its frames (numbered so Premiere sorts them):
//   00 title       a full card on an action shot — the cold open
//   01 intro       top plays, the film big and centered, the face cam
//                  inset (no panel, no tracker); a portal's has the move
//   02 background  no film: a card over the window — photo, hometown, high
//                  school, recruiting, measurements, career stats, career
//                  path; the panel has his season's four stats
//   03 strengths   the list, then one frame a strength (lit in the panel,
//                  named in a lower third over the film)
//   04 weaknesses  the same, in red
//   05 verdict     a card revealing what's included (grade, comp, sim —
//                  all by default); the panel recaps his key traits
//   06 community   the We-Draft community's grade and top traits, and a
//                  call to grade him yourself
// Cutting from one step's PNG to the next is the "animation".
//
// Live data, kept live: a player opens from King Cold's evaluation, his
// player doc, his photos, his ESPN stats, his career path (the player page's
// own useCareerPath) and his community evaluations — read fresh every time.
// Only what's edited here is saved (config/draftBreakdowns.players.{id}
// .edits), layered on top; a note on a trait follows the trait. "Back to
// live" drops the edits.
//
// Comps are picked by hand from the graded drafted players in the system —
// the Comparison page's, closest first (utils/studio/systemComps.js).
import { useEffect, useMemo, useRef, useState } from "react";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { collection, deleteField, doc, FieldPath, getDoc, getDocs, limit, query, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import { NFL_TEAM_ABBRS, teamNameFromAbbr } from "./MarginAds";
import { fetchNflBranding } from "../utils/draftProfileData";
import { ORDER_YEAR, picksFromOrder } from "../utils/draftOrder";
import { GRADE_SCALE, gradeLabel, gradeLook } from "../utils/gradeScale";
import { communityAverage } from "../utils/gradeWindow";
import { careerGroups, careerTable, defaultStats, espnIdFor, espnStats, loadImage, statOptions } from "./AdminSideGraphics";
import { useCareerPath } from "./PlayerEligibilityInfo";
import { draftLogo } from "../utils/draftLogos";
import { activePortalSeason, currentDraftClass } from "../utils/eligibility";
import { encodeMov } from "../utils/movEncoder";
import KingColdLogo from "../assets/KingColdSports.png";
import WeDraftLogo from "../assets/Logo2.png";
// The community card's gold bar: the outlined blue We-Draft.com (user, 2026-11-24).
import WeDraftOutline from "../assets/LogoOutlineBlue.png";
import { fetchPortalManual, ROSTER_GROUPS } from "../utils/portalData";
import { classOf, groupOfPos, normName, teamRoom } from "../utils/studio/teamRoom";
import { GRAD_ICON, NFL_ICON } from "./DepartureIcon";
import { SILHOUETTE, BAND } from "../utils/proDayIcon";
import BreakdownStudio from "./studio/BreakdownStudio";
import { loadEdits } from "../utils/studio/studioSave";
import { loadSystemComps, sameComp } from "../utils/studio/systemComps";
import { defaultFeatured, drawProgressBar, iconImageUrls } from "../utils/video/progressBar";
import StreamWindow from "./studio/StreamWindow";
import SavedVideos from "./studio/SavedVideos";

// The portal's arrows, white (for the dark thumbnail).
const PORTAL_LOGO_WHITE = "/logos/transfer-portal-white.svg";
// The site's blue and gold. A frame draws in the theme's colors (the five
// below, set per draw by setTheme): the site's, or — a transfer portal
// breakdown, user 2026-11-24 — the new school's (teamTheme). The editor's
// own UI stays site blue / gold (UI_BLUE, UI_GOLD).
const SITE = { BLUE: "#0055a5", NAVY: "#00264d", DEEP: "#001833", GOLD: "#f6a21d", INK: "#0b1f3a" };
const UI_BLUE = SITE.BLUE;
const UI_GOLD = SITE.GOLD;
let BLUE = SITE.BLUE;
let NAVY = SITE.NAVY;
let DEEP = SITE.DEEP;
let GOLD = SITE.GOLD;
let INK = SITE.INK;
function setTheme(th) { ({ BLUE, NAVY, DEEP, GOLD, INK } = th); }
const GREEN = "#1e9e57";
const RED = "#d23c3c";
const W = 1920;
const H = 1080;
const KINGCOLD_UID = "pYSpX6IRyHdAlYpFP5NNbQ19ARI3"; // King Cold Sports — the admin's own evaluations (as AdminGo.jsx)
const BD_DOC = doc(db, "config", "draftBreakdowns");
// The player last opened in a breakdown tab: { id, team: { nfl } | { school } | null }.
export const VIDEO_PLAYER_KEY = "wd.videoPlayer";
const FONTS_CSS = "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700;800&family=Bebas+Neue&family=Montserrat:ital,wght@0,900;1,900&display=block";
const DISP = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const BODY = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const disp = (s) => `${s}px ${DISP}`;
const body = (s, w = 700) => `${w} ${s}px ${BODY}`;
const MAX_TRAITS = 5;
const MAX_FITS = 3;
const STAT_COUNT = 4;

export const VID = { x: 36, y: 150, w: 1440, h: 810 };
export const FACE = { x: 1500, y: 36, w: 384, h: 216 };
const PANEL = { x: 1500, y: 276, w: 384, h: 684 };
// The intro (not a portal's) is the cold open, built for retention: the best
// clip full screen (1080p at 100%), nothing on it but a soft vignette, the
// face cam (1080p at ~17%) in the top-right corner with a thin gold ring, a
// name tag that pops in and away, and the thumbnail's hook words flashed
// first. Then the Background clip zooms out of it: the full-screen window
// shrinks into the normal film window as the header, panel and tracker come
// in around it (ZOOM_S), the face cam easing into its usual spot.
export const VID_INTRO = { x: 0, y: 0, w: W, h: H };
export const FACE_INTRO = { x: W - 36 - 320, y: 36, w: 320, h: 180 };
export const ZOOM_S = 0.8; // a portal's zoom out of its open
// Everyone else's (user, 2026-12-08: "show the player tag in the intro at the
// top and have it grow into the frame after. the text is already placed while
// the chip around it grows into the entire frame"): the name chip, up top from
// ~1 s of the intro, its text exactly where the header's is; the Background
// clip opens with the chip growing over the whole screen (CHIP_GROW_S), then
// the frame's pieces animate in around the middle — no film again (user,
// 2026-12-08: "instead of show the film again just have the new stuff animate
// into the middle after the chip grows"): the window rises in already filled,
// the card builds in it, the badge / side panel / progress bar slide in.
export const CHIP_GROW_S = 0.6;
const CHIP_S = CHIP_GROW_S;
const INTRO_WIDE_S = 6;
// A portal intro too (user, 2026-12-02): full-screen highlights under the transfer open.
const introWide = (bd, seg) => seg === "intro";
const lerpBox = (a, b, z) => ({ x: a.x + (b.x - a.x) * z, y: a.y + (b.y - a.y) * z, w: a.w + (b.w - a.w) * z, h: a.h + (b.h - a.h) * z });
// The background clip's zoom-out: z (0 → 1) at the clip's time, and the
// time left for the rest of its animation (rt, 0 → 1). null when none.
function zoomOf(bd, view) {
  if (view.seg !== "background" || view.anim !== "background" || view.t == null) return null;
  const total = animSeconds(bd, "background");
  const sec = view.t * total;
  if (bd.mode !== "portal") {
    if (sec >= CHIP_S) return { chip: true, g: 1, o: 1, z: 1, rt: clamp01((sec - CHIP_S) / (total - CHIP_S)) };
    return { chip: true, g: ease(clamp01(sec / CHIP_GROW_S)), o: 0, z: 1, rt: 0 };
  }
  return { z: ease(clamp01(sec / ZOOM_S)), rt: clamp01((sec - ZOOM_S) / (total - ZOOM_S)) };
}
// The film and face cam windows for a view ({ seg, anim?, t? }) — the intro's
// own, the zoom's in-between, else the usual. hold: keep the last film frame
// up (the intro's clip, shrinking with the zoom, until the card covers it).
export const boxesFor = (bd, view) => {
  const v = typeof view === "string" ? { seg: view } : view;
  if (introWide(bd, v.seg)) return { VID: VID_INTRO, FACE: FACE_INTRO };
  const zo = zoomOf(bd, v);
  if (zo?.chip) {
    if (zo.o >= 1) return { VID, FACE };
    // The intro's last frame stays up full screen under the growing chip.
    return { VID: VID_INTRO, FACE: lerpBox(FACE_INTRO, FACE, zo.g), hold: true };
  }
  if (zo) return { VID: lerpBox(VID_INTRO, VID, zo.z), FACE: lerpBox(FACE_INTRO, FACE, zo.z), hold: true };
  return { VID, FACE };
};
const TRACK = { x: 36, y: 980, w: 1440, h: 64 };
// New Team Fit breaks out of the film window (user, 2026-11-28): no name
// header — the card runs from the top down to the tracker, left of the panel.
const FIT_BOX = { x: 36, y: 36, w: 1440, h: 924 };
const RIBBON_H = 64;

const SEGMENTS = [
  { key: "intro", label: "INTRO", chapter: "Intro" },
  { key: "background", label: "BACKGROUND", chapter: "Player Background" },
  { key: "strengths", label: "STRENGTHS", chapter: "Strengths" },
  { key: "weaknesses", label: "WEAKNESSES", chapter: "Weaknesses" },
  { key: "verdict", label: "VERDICT", chapter: "Grade, Draft Sim & Player Comp" },
  { key: "community", label: "COMMUNITY", chapter: "We-Draft Community Grade" },
];
// A draft reaction's verdict is its Pick Grade.
const reactionMode = (bd) => bd?.mode === "reaction";
export const segsOf = (bd) => (reactionMode(bd) ? SEGMENTS.map((s) => (s.key === "verdict" ? { key: "pickgrade", label: "PICK GRADE", chapter: "Pick Grade" } : s))
  : bd?.mode === "portal" ? SEGMENTS.map((s) => (s.key === "verdict" ? fitSeg(bd) : s)) : SEGMENTS);
// The portal's verdict in the tracker: the new school's short name + FIT ("FSU FIT"); still in the portal: NEW TEAM FIT.
const fitSeg = (bd) => {
  const short = bd?.toSchool ? String(bd.toBrand?.Short || bd.toSchool).trim() : "";
  return short ? { key: "verdict", label: `${short.toUpperCase()} FIT`, chapter: `${short} Fit` } : { key: "verdict", label: "NEW TEAM FIT", chapter: "New Team Fit" };
};
export const DEFAULT_TIMES = { intro: 15, background: 30, strengths: 80, weaknesses: 55, verdict: 45, pickgrade: 40, community: 15 };
// A portal breakdown's verdict is no grade / comp / fits — it's New Team Fit
// (user, 2026-11-28): his new school's room at his position, labeled
// "{Short} Fit" (fitSeg below).
const VERDICT_ITEMS = [["grade", "Draft grade"], ["comp", "Player comp"], ["fits", "Draft Sim"]];
// The "fits" chip is the Draft Sim (user, 2026-12-28): the teams fans draft
// him to. The key stays "fits" so saved videos keep their choices and reveal
// times. A player the sim has little on (SIM_MIN_PICKS) keeps Team Fits.
const SIM_MIN_PICKS = 10;
const simOn = (bd) => (bd?.sim?.teams || []).length > 0;
const fitTeams = (bd) => (simOn(bd) ? bd.sim.teams.map((x) => x.t) : (bd?.fits || []).filter(Boolean)).slice(0, MAX_FITS);

// ── Fonts: the stylesheet once, then each face loaded before drawing ──
let fontsReady = null;
export function ensureFonts() {
  if (fontsReady) return fontsReady;
  fontsReady = new Promise((resolve) => {
    const load = () => Promise.all([disp(40), body(30, 800), body(30, 700), body(30, 600), '900 40px "Montserrat"', 'italic 900 40px "Montserrat"'].map((f) => document.fonts.load(f))).then(resolve, resolve);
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

// ── Drawing helpers ──
const alpha = (hex, a) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const lum = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
};
const isHex = (hex) => /^#?[0-9a-f]{6}$/i.test(String(hex || "").trim());
// hex blended toward black by k (0…1).
const darken = (hex, k) => {
  const n = parseInt(String(hex).trim().replace("#", ""), 16);
  const ch = (v) => Math.round(v * (1 - k)).toString(16).padStart(2, "0");
  return `#${ch(n >> 16)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
};
// A school's colors as a frame theme: its darker color the ground, its
// lighter one the accent (frames, ribbons, gold text) — white when it has
// no light one. Too little to go on → the site's.
function teamTheme(brand) {
  const c1 = isHex(brand?.Color1) ? `#${brand.Color1.trim().replace("#", "")}` : "";
  const c2 = isHex(brand?.Color2) ? `#${brand.Color2.trim().replace("#", "")}` : "";
  const primary = [c1, c2].find((c) => c && lum(c) < 0.5);
  if (!primary) return SITE;
  const other = primary === c1 ? c2 : c1;
  // Light enough to read dark words on, and to stand out (a mid gray doesn't).
  const accent = other && lum(other) >= 0.6 ? other : "#ffffff";
  return { BLUE: primary, NAVY: darken(primary, 0.5), DEEP: darken(primary, 0.72), GOLD: accent, INK: darken(primary, 0.78) };
}
// An NFL team's colors as a draft reaction's theme (user, 2026-11-24):
// the site's blue becomes its Color1, the gold its Color2 — white only when
// it has no usable second color. (A light Color1 trades places with a dark
// Color2, so the ground stays dark.)
function nflTheme(brand) {
  const h = (c) => (isHex(c) ? `#${String(c).trim().replace("#", "")}`.toLowerCase() : "");
  let c1 = h(brand?.Color1);
  let c2 = h(brand?.Color2);
  if (!c1) return SITE;
  if (lum(c1) >= 0.6 && c2 && lum(c2) < 0.6) [c1, c2] = [c2, c1];
  const accent = c2 && c2 !== c1 && lum(c2) >= 0.25 ? c2 : "#ffffff";
  return { BLUE: c1, NAVY: darken(c1, 0.5), DEEP: darken(c1, 0.72), GOLD: accent, INK: darken(c1, 0.78) };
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
// Text at the biggest size from max down to min that fits maxW. → the size.
function fit(ctx, text, x, y, maxW, max, min = 12, align = "left", f = disp) {
  let size = max;
  ctx.font = f(size);
  while (size > min && ctx.measureText(text).width > maxW) { size -= 1; ctx.font = f(size); }
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.textAlign = "left";
  return size;
}
// Text broken into at most maxLines lines; the last ends in "…" when some was left over.
function wrapLines(ctx, text, maxW, size, maxLines, f = disp) {
  ctx.font = f(size);
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  let i = 0;
  for (; i < words.length; i += 1) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= maxW || !line) { line = next; continue; }
    lines.push(line);
    line = words[i];
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) { lines.push(line); i = words.length; }
  if (i < words.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last.includes(" ") && ctx.measureText(`${last}…`).width > maxW) last = last.replace(/\s*\S+$/, "");
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}
// The biggest size from max to min whose wrap fits maxLines without cutting.
function wrapFit(ctx, text, maxW, max, min, maxLines, f = disp) {
  for (let s = max; s >= min; s -= 2) {
    const lines = wrapLines(ctx, text, maxW, s, maxLines, f);
    ctx.font = f(s);
    // A word too long for the line on its own also shrinks it.
    if ((!lines.some((l) => l.endsWith("…")) && lines.every((l) => ctx.measureText(l).width <= maxW)) || s - 2 < min) return { size: s, lines };
  }
  return { size: min, lines: wrapLines(ctx, text, maxW, min, maxLines, f) };
}
// Lines drawn from a top edge (each line's height lh), centered or not. → the bottom.
function drawLines(ctx, lines, x, top, size, lh, align = "left", f = disp) {
  ctx.font = f(size);
  ctx.textAlign = align;
  lines.forEach((l, i) => ctx.fillText(l, x, top + size * 0.8 + i * lh));
  ctx.textAlign = "left";
  return top + lines.length * lh;
}
function contain(ctx, img, x, y, w, h, a = 1, middle = true) {
  if (!img) return;
  const s = Math.min(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  ctx.save();
  // Times the fade it's drawn under (user, 2026-12-07: the name tag's logo hung on after the rest faded).
  ctx.globalAlpha *= a;
  ctx.drawImage(img, x + (w - dw) / 2, middle ? y + (h - dh) / 2 : y + h - dh, dw, dh);
  ctx.restore();
}
// A box's border, the box itself cut out (transparent) or left for a card.
function frameBox(ctx, box, color, bw, r, hole) {
  rr(ctx, box.x - bw, box.y - bw, box.w + bw * 2, box.h + bw * 2, r + bw);
  ctx.fillStyle = color;
  ctx.fill();
  if (!hole) return;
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
function backdrop(ctx, x, y, w, h, from = BLUE, to = NAVY) {
  const g = ctx.createLinearGradient(x, y, x + w * 0.6, y + h);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  stripes(ctx, x, y, w, h);
}
// A check or a cross (kind), on a disc of bg when bg is given.
function mark(ctx, kind, cx, cy, r, color, bg) {
  if (bg) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = bg; ctx.fill(); }
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, r * 0.26);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (kind === "check") {
    ctx.moveTo(cx - r * 0.42, cy + r * 0.02);
    ctx.lineTo(cx - r * 0.12, cy + r * 0.32);
    ctx.lineTo(cx + r * 0.44, cy - r * 0.3);
  } else {
    const d = r * 0.34;
    ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d);
    ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx - d, cy + d);
  }
  ctx.stroke();
  ctx.restore();
}
// A section heading on a card: gold words, a rule out to the right.
function heading(ctx, text, x, y, w, size = 34) {
  ctx.fillStyle = GOLD;
  ctx.font = disp(size);
  ctx.fillText(text, x, y);
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = alpha("#ffffff", 0.18);
  ctx.fillRect(x + tw + 16, y - size * 0.32, Math.max(0, w - tw - 16), 3);
}

// ── Animation ──
// Every frame can be drawn at a moment t (0…1) of its animation; no t is
// the finished frame — its PNG — so every clip lands exactly on its PNG.
const ease = (p) => 1 - (1 - p) ** 3;
// An overshoot, for things that pop in.
const easeBack = (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
// How far along (0…1) a piece is whose move runs from a to b.
const phase = (t, a, b) => (t == null ? 1 : ease(clamp01((t - a) / (b - a))));
const pop = (t, a, b) => (t == null ? 1 : easeBack(clamp01((t - a) / (b - a))));
// A bump 0 → 1 → 0 across a…b (always 0 on the finished frame).
const pulse = (t, a, b) => (t == null || t < a || t > b ? 0 : Math.sin(Math.PI * ((t - a) / (b - a))));
// The i-th of n, staggered across a…b, each taking `span` of it.
const stagger = (t, i, n, a, b, span = 0.4) => {
  const len = b - a;
  const each = n > 1 ? len * span : len;
  const gap = n > 1 ? (len - each) / (n - 1) : 0;
  return phase(t, a + i * gap, a + i * gap + each);
};
// fn drawn faded in by p and slid in from (dx, dy) away.
function animIn(ctx, p, dx, dy, fn) {
  if (p <= 0) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, p);
  ctx.translate(dx * (1 - p), dy * (1 - p));
  fn();
  ctx.restore();
}
// fn drawn scaled by s about (cx, cy).
function scaled(ctx, s, cx, cy, fn) {
  if (s <= 0) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
  fn();
  ctx.restore();
}
// A white shine sweeping across a box (p 0…1; nothing at either end).
function shine(ctx, box, p) {
  if (p <= 0 || p >= 1) return;
  const sx = box.x - 160 + (box.w + 320) * p;
  ctx.save();
  rr(ctx, box.x, box.y, box.w, box.h, box.r || 0);
  ctx.clip();
  const g = ctx.createLinearGradient(sx - 80, 0, sx + 80, 0);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.5, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(sx - 80, box.y, 160, box.h);
  ctx.restore();
}
// Each animation's length (s); a clip then holds its last frame ANIM_HOLD more.
export const ANIM_SECONDS = { intro: 3.2, background: 2.6, accolades: 2.4, list: 1.6, swap: 2.2, verdict: 1.8, reveal: 1.5, community: 3, teamfit: 3.6, pickgrade: 2.4 };
// A portal background runs longer: the new school lands on the career path last.
// A reaction's background opens on the draft moment first.
// Everyone else's intro is the cold open (its name tag and hook), and their
// background clip opens with the zoom out of it (ZOOM_S more).
export const animSeconds = (bd, anim) => {
  if (bd.mode === "portal") return anim === "intro" ? PORTAL_OPEN_S : anim === "background" ? 4.6 + ZOOM_S : ANIM_SECONDS[anim];
  if (anim === "intro") return INTRO_WIDE_S;
  if (anim === "background") return (bd.mode === "reaction" ? 6.4 : ANIM_SECONDS.background) + CHIP_S;
  return ANIM_SECONDS[anim];
};
export const ANIM_HOLD = 0.5;

const fullName = (bd) => `${bd.first || ""} ${bd.last || ""}`.trim().toUpperCase();
const verdictShown = (bd) => VERDICT_ITEMS.map(([k]) => k).filter((k) => bd.verdict?.[k] !== false);
// The comp's college, from the schools (bd.brands), by its name or CFBD's.
const compSchool = (bd) => {
  const name = String(bd.comp?.school || "").replace(/–/g, "-");
  const all = bd.brands || {};
  return all[bd.comp?.school] || all[name] || Object.values(all).find((b) => b.CFBDName === name) || null;
};
const compLine = (c) => (c?.year ? `${c.year} DRAFT · ${c.round ? `RD ${c.round}, PICK ${c.pick}` : "UNDRAFTED"}` : "");
const playerUrl = (bd) => (bd.slug ? `we-draft.com/player/${bd.slug}` : "we-draft.com");

// ── The frame ──
// view: { seg, step, anim?, t? }. A list's step 0 is the whole list, 1…n
// lights one trait; the verdict's step is how many of its items are
// revealed (0 = the empty card). anim: the clip being drawn — "intro",
// "background", "list", "verdict", "community" (the segment coming in) or
// "reveal" (the verdict's step-th item flipping open) — at t.
// The EDIT studio's progress bar (user, 2026-12-01): the video's colors (as the frame's) and the
// logos it can use as icons — a portal's new (and old) school, a reaction's NFL team, else his school.
export function barLook(bd, branding) {
  const portalOn = portalMode(bd);
  const reaction = reactionMode(bd);
  const th = portalOn && bd.toSchool ? teamTheme(bd.toBrand) : reaction ? nflTheme(branding?.[bd.nflTeam]) : SITE;
  const nfl = reaction && bd.nflTeam ? branding?.[bd.nflTeam] : null;
  const logos = [
    portalOn && bd.toSchool ? { url: schoolLogo(bd.toBrand), label: `${bd.toSchool} (new school)`, key: "new" } : null,
    portalOn && bd.fromSchool ? { url: schoolLogo(bd.fromBrand), label: `${bd.fromSchool} (old school)`, key: "old" } : null,
    nfl ? { url: nfl.Logo1 || nfl.LogoDark, label: teamNameFromAbbr(bd.nflTeam) || bd.nflTeam, key: "nfl" } : null,
    !portalOn && bd.logo ? { url: bd.logo, label: bd.school || "His school", key: "school" } : null,
  ].filter((x) => x && x.url);
  const by = Object.fromEntries(logos.map((l) => [l.key, l.url]));
  // Each section's icon by default: drawn ones (no emoji); the new school / NFL team on the verdict.
  const defaults = {
    intro: "vec:play", background: "vec:person", strengths: "vec:up", weaknesses: "vec:down", community: "vec:people",
    verdict: by.new ? `img:${by.new}` : "vec:star", pickgrade: by.nfl ? `img:${by.nfl}` : "vec:star",
  };
  return { accent: th.GOLD, dark: th.NAVY, logos, defaults };
}
// The bar on the package's own frames (user, 2026-12-01: "why isn't the new one playing here" —
// the graphics, not just EDIT): sections laid out by their times (the script's estimate), the
// icons + featured section as set in EDIT (wd.studio2.{id}.{mode}), else the defaults.
export function barSetup(bd, branding) {
  const look = barLook(bd, branding);
  let st = {};
  try { st = JSON.parse(localStorage.getItem(`wd.studio2.${bd.playerId}.${bd.mode || "draft"}`) || "null") || {}; } catch { st = {}; }
  const times = { ...DEFAULT_TIMES, ...(bd.times || {}) };
  let at = 0;
  const chapters = segsOf(bd).map((s) => { const c = { t: at, id: s.key, label: s.label }; at += Math.max(1, times[s.key] || 30); return c; });
  const icons = Object.fromEntries(chapters.map((c) => [c.id, st.barIcons?.[c.id] ?? look.defaults[c.id] ?? ""]).filter(([, v]) => v));
  const featured = chapters.some((c) => c.id === st.featured) ? st.featured : defaultFeatured(chapters, ["verdict", "pickgrade"]);
  return { on: st.barOn ?? true, chapters, icons, featured, total: at, times, accent: look.accent, dark: look.dark };
}

// The Draft Sim ad's picks 1–4 (user, 2026-12-08: "show the draft order"): the upcoming draft's
// first four picks (draftOrders/{ORDER_YEAR}, trades applied), each team's logo. Once a session.
let simPicksP = null;
function simTopPicks() {
  if (!simPicksP) {
    simPicksP = (async () => {
      const [snap, brands] = await Promise.all([getDoc(doc(db, "draftOrders", ORDER_YEAR)), fetchNflBranding().catch(() => ({}))]);
      const picks = picksFromOrder(snap.exists() ? snap.data() : null, 1).slice(0, 4);
      return Promise.all(picks.map(async (pk) => {
        const abbr = pk.Traded || pk.Team;
        const b = brands?.[abbr] || {};
        return { abbr, logo: await loadImage(b.Logo1 || b.LogoDark).catch(() => null) };
      }));
    })().catch(() => { simPicksP = null; return []; });
  }
  return simPicksP;
}
export async function drawBreakdown(canvas, bd, view, branding) {
  await ensureFonts();
  const ctx = canvas.getContext("2d");
  const nflLogo = (a) => (a ? loadImage(branding[a]?.LogoDark || branding[a]?.Logo1) : null);
  const career = careerOf(bd, branding);
  const table = bd.careerTables?.[bd.careerCat] || null;
  const portalOn = portalMode(bd);
  const reaction = reactionMode(bd);
  // The progress bar's setup and its logo icons.
  const bar = barSetup(bd, branding);
  const barImgs = Object.fromEntries(await Promise.all(iconImageUrls(bar.icons).map(async (u) => [u, await loadImage(u).catch(() => null)])));
  const [compCut, logo, headshot, cutout, draft, wd, kcs, fitLogos, compLogo, compSchoolLogo, careerLogos, tableLogos, commFitLogos, portal, fromLogo, toLogo, fromLogoDark, toLogoDark, wdOutline, states, pickLogo] = await Promise.all([
    // The comp's cutout (user, 2026-12-10) — only the verdict (and the community clip over it) shows it.
    bd.compPhoto && (view.seg === "verdict" || view.seg === "community") ? loadImage(bd.compPhoto) : null,
    loadImage(bd.logo), loadImage(bd.headshot),
    view.seg === "title" || (portalOn && (view.seg === "verdict" || view.seg === "intro")) ? loadImage(bd.photo || bd.headshot) : view.seg === "background" || (view.seg === "strengths" && view.anim === "list") ? loadImage(bd.bgPhoto || bd.photo || bd.headshot) : null,
    view.seg === "title" || (reaction && view.seg === "background") ? loadImage(draftLogo(bd.cls)) : null,
    loadImage(WeDraftLogo), loadImage(KingColdLogo),
    Promise.all(fitTeams(bd).map(nflLogo)),
    nflLogo(bd.comp?.team),
    bd.comp?.school ? loadImage(schoolLogo(compSchool(bd), true)) : null,
    Promise.all(career.map((r) => loadImage(r.logo))),
    // On the navy: ESPN's dark-background logo, else the regular one (user, 2026-12-17).
    Promise.all((table?.rows || []).map(async (r) => (/\/500\//.test(r.logo || "") ? await loadImage(r.logo.replace("/500/", "/500-dark/")) : null) || loadImage(r.logo))),
    Promise.all((bd.community?.fits || []).map(nflLogo)),
    portalOn ? loadImage(PORTAL_LOGO_WHITE) : null,
    portalOn ? loadImage(schoolLogo(bd.fromBrand)) : null, portalOn ? loadImage(schoolLogo(bd.toBrand)) : null,
    portalOn ? loadImage(schoolLogo(bd.fromBrand, true)) : null, portalOn ? loadImage(schoolLogo(bd.toBrand, true)) : null,
    view.seg === "community" ? loadImage(WeDraftOutline) : null,
    view.seg === "background" && career.some((r) => r.state && !r.logo) ? stateOutlines() : null,
    reaction ? nflLogo(bd.nflTeam) : null,
  ]);
  // A portal breakdown's background tile watermark: the new school's.
  const tileLogo = portalOn && bd.toSchool ? toLogoDark || logo : reaction ? pickLogo || logo : logo;
  // New Team Fit: his new school's room (Transfer Portal team page data).
  // (The community clip opens over the verdict's card — it needs the verdict's pieces too.)
  const intoCommunity = view.seg === "community" && view.anim === "community";
  const teamFit = portalOn && (view.seg === "verdict" || intoCommunity) ? await teamFitOf(bd).catch(() => null) : null;
  // The Draft Stage badge's stand-in when his class has no draft logo file.
  const shield = (view.seg === "title" && bd.thumbEl === "card" && !draft) || view.seg === "verdict" || intoCommunity ? await loadImage("/logos/nfl-shield.png") : null;
  const simPicks = !portalOn && placedAds(bd).some(isSimAd) ? await simTopPicks() : [];
  // The Background's Accolades view: each accolade's icon and its school's logo.
  const bgCard = (view.seg === "background" && view.step === ACC_STEP) || (view.seg === "strengths" && view.anim === "list");
  const accolades = bgCard && accoladesOn(bd)
    ? await Promise.all(accoladesOf(bd).map(async (a) => ({ ...a, iconImg: a.icon ? await loadImage(a.icon).catch(() => null) : null, logoImg: a.logo ? await loadImage(a.logo).catch(() => null) : null })))
    : null;
  const img = { accolades, simPicks, shield, teamFit, logo, tileLogo, headshot, cutout, draft, wd, wdOutline, kcs, fitLogos, compLogo, compSchoolLogo, compCut, careerLogos, tableLogos, commFitLogos, career, table, branding, portal, fromLogo, toLogo, fromLogoDark, toLogoDark, states, pickLogo };
  // Everything loaded — from here the drawing is synchronous, so the theme
  // can't leak into another frame being drawn at the same time.
  // A reaction's thumbnail is in the NFL team's colors.
  // A reaction is in the drafting team's colors, every frame.
  setTheme(portalOn && bd.toSchool ? teamTheme(bd.toBrand) : reaction ? nflTheme(branding?.[bd.nflTeam]) : SITE);
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  if (view.seg === "title") {
    // Portal: always the Transferred layout (user, 2026-11-28) — still in the
    // portal, the new school's spot holds the portal mark + TRANSFER PORTAL,
    // so picking his new school later is all it takes.
    if (portalOn) drawTitlePortalMove(ctx, bd, img);
    else drawTitle(ctx, bd, reaction ? { ...img, logo: pickLogo || logo } : img);
    return;
  }
  if (introWide(bd, view.seg)) {
    if (portalOn) drawPortalOpen(ctx, bd, img, view.anim === "intro" ? view.t : undefined);
    else drawColdOpen(ctx, bd, img, view.anim === "intro" ? view.t : undefined, reaction);
    return;
  }
  // The background clip's zoom out of the cold open: the whole frame drawn
  // scaled so the film window is the zoom's window, the face cam on its own.
  const zo = zoomOf(bd, view);
  const headLogo = reaction ? pickLogo || logo : logo;
  if (zo?.chip && zo.o <= 0) { drawChipGrow(ctx, bd, headLogo, zo.g); return; }
  // The segment's own coming-in time (a verdict reveal leaves the rest still);
  // after a zoom, what's left of the clip.
  const tin = zo ? zo.rt : view.anim && view.anim !== "reveal" ? view.t : undefined;
  const faceBox = zo?.chip ? FACE : zo ? lerpBox(FACE_INTRO, FACE, zo.z) : FACE;
  // After the chip's grown: the frame's pieces coming in (0 → 1), else null.
  const ent = zo?.chip && zo.rt < 1 ? zo.rt : null;
  ctx.save();
  if (zo && !zo.chip && zo.z < 1) {
    const box = lerpBox(VID_INTRO, VID, zo.z);
    const k = box.w / VID.w;
    ctx.translate(box.x - VID.x * k, box.y - VID.y * k);
    ctx.scale(k, k);
  }

  backdrop(ctx, 0, 0, W, H);
  // Portal: the header's logo is the new school's — in the intro's clip it
  // swaps over from the old one as the move lands.
  const fitView = portalOn && view.seg === "verdict";
  if (fitView) { /* New Team Fit: no name header — the card takes the room */ } else if (portalOn) {
    const swapP = view.anim === "intro" ? phase(view.t, 0.5, 0.7) : 1;
    const oldL = fromLogoDark || logo;
    const newL = bd.toSchool ? toLogoDark || logo : oldL;
    drawHeader(ctx, bd, swapP >= 1 ? newL : oldL, swapP > 0 && swapP < 1 ? { logo: newL, p: swapP } : null);
  } else drawHeader(ctx, bd, reaction ? pickLogo || logo : logo, null, VID, ent == null ? 1 : phase(ent, 0.08, 0.32));
  // The film window is always cut out; a card fills it in over the footage.
  // Coming out of the chip: the window rises in already filled (no film), the card builds in it.
  if (ent != null) {
    const a = phase(ent, 0, 0.28);
    scaled(ctx, 0.88 + 0.12 * a, VID.x + VID.w / 2, VID.y + VID.h / 2, () => animIn(ctx, a, 0, 0, () => {
      frameBox(ctx, VID, GOLD, 6, 12, false);
      ctx.save();
      rr(ctx, VID.x, VID.y, VID.w, VID.h, 12);
      ctx.clip();
      const g2 = ctx.createLinearGradient(VID.x, VID.y, VID.x, VID.y + VID.h);
      g2.addColorStop(0, DEEP);
      g2.addColorStop(1, NAVY);
      ctx.fillStyle = g2;
      ctx.fillRect(VID.x, VID.y, VID.w, VID.h);
      ctx.restore();
    }));
  } else frameBox(ctx, fitView ? FIT_BOX : VID, GOLD, 6, 12, true);
  // A reaction's background clip: the draft moment, then it slides off and
  // the background card fills in (on its own time, bt).
  const moment = reaction && view.seg === "background" && tin != null;
  const bt = moment ? (tin < 0.46 ? 0 : (tin - 0.46) / 0.54) : tin;
  if (view.seg === "background" && view.step === ACC_STEP && img.accolades?.length) cardAccolades(ctx, bd, img, view.anim === "accolades" ? view.t : undefined);
  else if (view.seg === "background") cardBackground(ctx, bd, { ...img, accolades: null }, bt);
  if (moment && tin < 0.62) cardDraftMoment(ctx, bd, img, Math.min(1, tin / 0.46), phase(tin, 0.5, 0.62));
  if (view.seg === "pickgrade") cardPickGrade(ctx, bd, img, tin);
  if (view.seg === "verdict") { if (portalOn) cardTeamFit(ctx, bd, img, tin); else cardVerdict(ctx, bd, view, img, tin); }
  if (view.seg === "community") {
    // Verdict → Community (user, 2026-12-08: "clunky" — the verdict card blinked off and the
    // community card faded up out of nothing): the finished verdict card holds a beat, then a gold
    // bar sweeps across the window — the community card (its backing already solid) behind it,
    // the verdict ahead of it, pushed a little as it goes.
    const sec = view.anim === "community" && view.t != null ? view.t * animSeconds(bd, "community") : Infinity;
    const wp = phase(sec, 0.15, 0.85);
    if (wp < 1) {
      const wx = VID.x + VID.w * wp;
      // A solid backing under both (nothing of the film window shows through as they move).
      ctx.save();
      rr(ctx, VID.x, VID.y, VID.w, VID.h, 12);
      const g0 = ctx.createLinearGradient(VID.x, VID.y, VID.x, VID.y + VID.h);
      g0.addColorStop(0, DEEP);
      g0.addColorStop(1, NAVY);
      ctx.fillStyle = g0;
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(wx, VID.y, VID.x + VID.w - wx, VID.h);
      ctx.clip();
      ctx.translate(-80 * wp, 0);
      if (reaction) cardPickGrade(ctx, bd, img, undefined);
      else if (portalOn) cardTeamFit(ctx, bd, img, undefined);
      else cardVerdict(ctx, bd, { seg: "verdict", step: verdictShown(bd).length }, img, undefined);
      ctx.restore();
      if (wp > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(VID.x, VID.y, wx - VID.x, VID.h);
        ctx.clip();
        rr(ctx, VID.x, VID.y, VID.w, VID.h, 12);
        const g2 = ctx.createLinearGradient(VID.x, VID.y, VID.x, VID.y + VID.h);
        g2.addColorStop(0, DEEP);
        g2.addColorStop(1, NAVY);
        ctx.fillStyle = g2;
        ctx.fill();
        cardCommunity(ctx, bd, img, tin);
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(VID.x, VID.y, VID.w, VID.h);
        ctx.clip();
        ctx.shadowColor = alpha(GOLD, 0.8);
        ctx.shadowBlur = 30;
        ctx.fillStyle = GOLD;
        ctx.fillRect(wx - 5, VID.y, 10, VID.h);
        ctx.restore();
      }
    } else cardCommunity(ctx, bd, img, tin);
  }
  // Background → Strengths (user, 2026-12-08: "the film feels like it just comes out of no where"):
  // the background card holds a beat, then the film window opens through it from the middle — a
  // gold-edged opening growing to the full window, the card pushed out around it.
  if (view.seg === "strengths" && view.anim === "list" && view.t != null) {
    const sec = view.t * animSeconds(bd, "list");
    const o = phase(sec, 0.12, 0.95);
    if (o < 1) {
      const iw = VID.w * o;
      const ih = VID.h * o;
      const ix = VID.x + (VID.w - iw) / 2;
      const iy = VID.y + (VID.h - ih) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(VID.x, VID.y, VID.w, VID.h);
      if (o > 0) ctx.rect(ix, iy, iw, ih);
      ctx.clip("evenodd");
      // The card, a touch bigger as it's pushed out (and fading at the end).
      ctx.globalAlpha *= 1 - phase(sec, 0.55, 0.95);
      scaled(ctx, 1 + 0.06 * o, VID.x + VID.w / 2, VID.y + VID.h / 2, () => (img.accolades?.length ? cardAccolades(ctx, bd, img, undefined) : cardBackground(ctx, bd, { ...img, accolades: null }, undefined)));
      ctx.restore();
      if (o > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(VID.x, VID.y, VID.w, VID.h);
        ctx.clip();
        ctx.shadowColor = alpha(GOLD, 0.7);
        ctx.shadowBlur = 24;
        ctx.lineWidth = 6;
        ctx.strokeStyle = alpha(GOLD, 1 - phase(sec, 0.75, 0.95));
        ctx.strokeRect(ix, iy, iw, ih);
        ctx.restore();
      }
    }
  }
  if (portalOn) drawPanel(ctx, bd, view, img, bt);
  else if (!view.noSide || zo) {
    // The side ads at this moment: view.sideAt / sideStarts from the EDIT studio (its own sections'
    // times), else where the section sits by its estimated times. view.noSide: the studio draws them
    // live over the frame (sideLayer) — except in the zoom, where they ride the frame.
    const starts = view.sideStarts || Object.fromEntries(bar.chapters.map((c) => [c.id, c.t]));
    let at = view.sideAt;
    if (at == null) {
      const start = starts[view.seg] ?? 0;
      const len = bar.times[view.seg] || 30;
      at = start + (view.anim && view.t != null ? view.t * animSeconds(bd, view.anim) : Math.min(len - 0.5, 1.2 + (view.step || 0) * (len / 6)));
    }
    animIn(ctx, ent == null ? 1 : phase(ent, 0.14, 0.42), 110, 0, () => drawSide(ctx, bd, img, at, starts, view.sideAt == null && !view.anim));
  }
  // The bottom: the progress bar (its own here; the EDIT studio draws it live — view.scrub — over a
  // clear bottom), else the old tracker + logo (the bar turned off in EDIT).
  if (!view.scrub) {
    if (bar.on) {
      const ch = bar.chapters.find((c) => c.id === view.seg);
      const start = ch?.t ?? 0;
      const len = bar.times[view.seg] || 30;
      // A clip plays the section coming in; a still sits a little into it (each step a little further).
      const at = tin != null ? start + tin * animSeconds(bd, view.anim) : start + Math.min(len - 0.5, 1.2 + (view.step || 0) * (len / 6));
      animIn(ctx, ent == null ? 1 : phase(ent, 0.2, 0.48), 0, 80, () => drawProgressBar(ctx, { accent: bar.accent, dark: bar.dark, t: at, total: bar.total, chapters: bar.chapters, icons: bar.icons, featured: bar.featured, images: barImgs }));
    } else {
      drawTracker(ctx, view.seg, phase(tin, 0, 0.4), segsOf(bd));
      contain(ctx, wd, PANEL.x, TRACK.y, PANEL.w, TRACK.h);
    }
  }
  ctx.restore();
  // A portal: the open's overlay (its move bar, its tag) fading away as the frame zooms in around the film.
  if (portalOn && zo && zo.z < 1) {
    const oc = drawBreakdown.overlay || (drawBreakdown.overlay = Object.assign(document.createElement("canvas"), { width: W, height: H }));
    const ox = oc.getContext("2d");
    ox.clearRect(0, 0, W, H);
    ox.textBaseline = "alphabetic";
    portalOverlay(ox, bd, img, Infinity);
    // It rides the film down into its window (it's on the footage), fading as it goes.
    const fb = lerpBox(VID_INTRO, VID, zo.z);
    ctx.save();
    ctx.globalAlpha = 1 - zo.z;
    ctx.drawImage(oc, fb.x, fb.y, fb.w, fb.h);
    ctx.restore();
  }
  frameBox(ctx, faceBox, GOLD, zo ? 4 + zo.z : 5, 14, true);
}

// The name chip (the cold open's, up top) — its rect, around exactly where the header's name sits.
function chipRect(ctx, bd) {
  const L = headerLayout(ctx, bd, true);
  ctx.font = disp(96);
  const nw = Math.min(ctx.measureText(fullName(bd) || "PLAYER NAME").width, L.maxW);
  ctx.font = body(26, 800);
  ctx.letterSpacing = "1px";
  const sw = Math.min(ctx.measureText(L.sub).width, L.maxW);
  ctx.letterSpacing = "0px";
  const x = 18;
  return { x, y: 14, w: L.x0 + Math.max(nw, sw) + 36 - x, h: 136 };
}
// The chip growing over the whole screen (g 0 → 1), its text staying put; the face cam's window kept open.
function drawChipGrow(ctx, bd, logo, g) {
  ctx.clearRect(0, 0, W, H);
  const c = chipRect(ctx, bd);
  const r = lerpBox(c, { x: 0, y: 0, w: W, h: H }, g);
  const rad = 18 * (1 - g);
  ctx.save();
  ctx.shadowColor = `rgba(0,10,30,${0.55 * (1 - g)})`;
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  rr(ctx, r.x, r.y, r.w, r.h, rad);
  ctx.fillStyle = NAVY;
  ctx.fill();
  ctx.restore();
  ctx.save();
  rr(ctx, r.x, r.y, r.w, r.h, rad);
  ctx.clip();
  backdrop(ctx, 0, 0, W, H);
  ctx.globalAlpha = 1 - g;
  ctx.fillStyle = GOLD;
  ctx.fillRect(r.x, r.y + r.h - 6, r.w, 6);
  ctx.restore();
  const fb = lerpBox(FACE_INTRO, FACE, g);
  ctx.clearRect(fb.x, fb.y, fb.w, fb.h);
  frameBox(ctx, fb, GOLD, 4 + g, 14, true);
  drawHeaderLeft(ctx, bd, logo);
}

// The cold open (the intro, not a portal's): transparent over the full-screen
// clip — a soft vignette pulling the eye in, the face cam's thin gold ring,
// then a name tag sliding in at ~1 s and away by ~5 s (no hook words). t: the clip's time (0–1 over
// INTRO_WIDE_S); undefined is the still — just the vignette and the ring.
function drawColdOpen(ctx, bd, { logo, pickLogo }, t, reaction) {
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.62);
  v.addColorStop(0, "rgba(0,10,30,0)");
  v.addColorStop(1, "rgba(0,10,30,0.5)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  // The face cam: a thin ring, a soft shadow so it sits on any footage.
  ctx.save();
  ctx.shadowColor = "rgba(0,10,30,0.5)";
  ctx.shadowBlur = 24;
  frameBox(ctx, FACE_INTRO, GOLD, 4, 14, false);
  ctx.restore();
  frameBox(ctx, FACE_INTRO, GOLD, 4, 14, true);
  const sec = t == null ? Infinity : t * INTRO_WIDE_S;
  const at = (a, b) => (t == null ? 1 : ease(clamp01((sec - a) / (b - a))));
  // (No hook words over the cold open — user, 2026-12-07.)
  // The name chip, up top (user, 2026-12-08): in at 1 s and held — the Background clip grows it into the frame.
  const p = at(1, 1.45);
  if (p <= 0) return;
  const tl = reaction ? pickLogo || logo : logo;
  const c = chipRect(ctx, bd);
  animIn(ctx, p, 0, -60, () => {
    ctx.save();
    ctx.shadowColor = "rgba(0,10,30,0.55)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 10;
    rr(ctx, c.x, c.y, c.w, c.h, 18);
    ctx.fillStyle = NAVY;
    ctx.fill();
    ctx.restore();
    ctx.save();
    rr(ctx, c.x, c.y, c.w, c.h, 18);
    ctx.clip();
    backdrop(ctx, 0, 0, W, H);
    ctx.fillStyle = GOLD;
    ctx.fillRect(c.x, c.y + c.h - 6, c.w, 6);
    ctx.restore();
    drawHeaderLeft(ctx, bd, tl);
  });
}

// swapTo: { logo, p } — a second logo fading in over the first (the portal's move).
// box: the film window the badge lines up with.
// The header's badge and name block — where things go (the cold open's chip uses the same spots).
function headerLayout(ctx, bd, hasLogo, box = VID) {
  const x0 = hasLogo ? 160 : box.x;
  ctx.font = disp(36);
  const badge = portalMode(bd) ? "TRANSFER PORTAL BREAKDOWN" : `${bd.cls ? `${bd.cls} ` : ""}DRAFT ${reactionMode(bd) ? "REACTION" : "BREAKDOWN"}`;
  const bw = ctx.measureText(badge).width + 60;
  const bx = box.x + box.w - bw;
  const sub = (portalMode(bd)
    ? [bd.pos, bd.toSchool ? `${bd.fromSchool || "?"} → ${bd.toSchool}` : `${bd.fromSchool || bd.school} · IN THE PORTAL`]
    : reactionMode(bd) ? [bd.pos, bd.school, pickLine(bd), bd.nflTeam && (teamNameFromAbbr(bd.nflTeam) || bd.nflTeam)]
    : [bd.pos, bd.school, bd.cls && `${bd.cls} DRAFT CLASS`]).filter(Boolean).join("  ·  ").toUpperCase();
  return { x0, badge, bw, bx, sub, maxW: bx - x0 - 30 };
}
// The logo, name and line under it.
function drawHeaderLeft(ctx, bd, logo, swapTo = null, box = VID) {
  if (swapTo) {
    contain(ctx, logo, 36, 24, 104, 104, 1 - swapTo.p);
    scaled(ctx, 0.7 + 0.3 * swapTo.p, 88, 76, () => contain(ctx, swapTo.logo, 36, 24, 104, 104, swapTo.p));
  } else contain(ctx, logo, 36, 24, 104, 104);
  const L = headerLayout(ctx, bd, !!(logo || swapTo), box);
  ctx.fillStyle = "#ffffff";
  fit(ctx, fullName(bd) || "PLAYER NAME", L.x0, 98, L.maxW, 96, 40);
  ctx.fillStyle = GOLD;
  ctx.letterSpacing = "1px";
  fit(ctx, L.sub, L.x0 + 2, 133, L.maxW, 26, 14, "left", (s) => body(s, 800));
  ctx.letterSpacing = "0px";
}
function drawHeader(ctx, bd, logo, swapTo, box = VID, badgeP = 1) {
  const L = headerLayout(ctx, bd, !!(logo || swapTo), box);
  animIn(ctx, badgeP, 120, 0, () => {
    rr(ctx, L.bx, 50, L.bw, 58, 29);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = NAVY;
    fit(ctx, L.badge, L.bx + L.bw / 2, 92, L.bw - 30, 36, 18, "center");
  });
  drawHeaderLeft(ctx, bd, logo, swapTo, box);
}

// The tracker. p: the gold highlight sliding over from the last segment
// (growing in on the first) — the last one closes as the new one opens.
function drawTracker(ctx, seg, p = 1, SEGS = SEGMENTS) {
  const cur = SEGS.findIndex((s) => s.key === seg);
  const gap = 10;
  const pw = (TRACK.w - gap * (SEGS.length - 1)) / SEGS.length;
  const pillX = (i) => TRACK.x + i * (pw + gap);
  const label = (i, color) => {
    const done = i < cur;
    ctx.font = disp(32);
    const tw = Math.min(ctx.measureText(SEGS[i].label).width, pw - 50);
    const cx = pillX(i) + pw / 2 + (done ? 14 : 0);
    if (done) mark(ctx, "check", cx - tw / 2 - 18, TRACK.y + TRACK.h / 2, 11, color === NAVY ? NAVY : GOLD);
    ctx.fillStyle = color;
    fit(ctx, SEGS[i].label, cx, TRACK.y + TRACK.h / 2 + 11, pw - 50, 32, 16, "center");
  };
  SEGS.forEach((s, i) => {
    rr(ctx, pillX(i), TRACK.y, pw, TRACK.h, TRACK.h / 2);
    if (i < cur) { ctx.fillStyle = alpha("#ffffff", 0.14); ctx.fill(); label(i, "#ffffff"); }
    else if (i > cur || p < 1) { ctx.strokeStyle = alpha("#ffffff", 0.3); ctx.lineWidth = 3; ctx.stroke(); label(i, alpha("#ffffff", 0.55)); }
  });
  const hw = cur > 0 ? pw : pw * p;
  if (hw < 2) return;
  const hx = cur > 0 ? pillX(cur - 1) + (pillX(cur) - pillX(cur - 1)) * p : pillX(cur) + (pw - hw) / 2;
  rr(ctx, hx, TRACK.y, hw, TRACK.h, TRACK.h / 2);
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.save();
  rr(ctx, hx, TRACK.y, hw, TRACK.h, TRACK.h / 2);
  ctx.clip();
  [cur - 1, cur].filter((i) => i >= 0).forEach((i) => label(i, NAVY));
  ctx.restore();
}

// ── The panel under the face cam ──
// pRib: the ribbon dropping in.
// The accent for a fill on a white panel, and its ink: a white accent (a
// school with no light color) would vanish there, so its main color stands in.
const accentOnWhite = () => (lum(GOLD) > 0.85 ? [BLUE, "#ffffff"] : [GOLD, NAVY]);
function panelShell(ctx, title, ribbon = GOLD, ribbonInk = NAVY, fill = "#ffffff", rh = RIBBON_H, size = 40, pRib = 1) {
  const { x, y, w, h } = PANEL;
  if (fill === "#ffffff" && ribbon === GOLD) [ribbon, ribbonInk] = accentOnWhite();
  rr(ctx, x - 5, y - 5, w + 10, h + 10, 20);
  ctx.fillStyle = GOLD;
  ctx.fill();
  rr(ctx, x, y, w, h, 15);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  if (title) {
    animIn(ctx, pRib, 0, -rh, () => {
      ctx.fillStyle = ribbon;
      ctx.fillRect(x, y, w, rh);
      ctx.fillStyle = ribbonInk;
      fit(ctx, title, x + w / 2, y + rh / 2 + size * 0.35, w - 40, size, 18, "center");
    });
  }
  return { x, y: y + (title ? rh : 0), w, h: h - (title ? rh : 0) };
}
function drawPanel(ctx, bd, view, img, t) {
  // (Every intro is full screen now — no panel.) A portal's panel is its plugs per section;
  // everyone else's is the side ads (drawSide).
  panelPortal(ctx, bd, view, img, t);
  ctx.restore();
}

// ── The side panel's ads (user, 2026-12-07: "we are no longer showing stats or anything on the
// sidebar — that will be for ads for things like We-Draft and the YouTube channel") ──
// Individual ads placed on the video (user, 2026-12-08: "easy to add individual ads rather than some
// pattern. some will be 30 seconds some longer"), the same for every player of the tab
// (config/draftBreakdowns.sideAds.{draft|reaction}). Each ad: { id, kind, name, secs, seg, at, on, …text }
// — up from `at` seconds into section `seg` for `secs`, so it keeps its place in the section whatever
// the section's real time in EDIT. Between ads the panel is quiet (the logo, faint). An ad wipes
// down over what was there and builds in (SIDE_ANIM_S).
export const SIDE_ANIM_S = 2.4;
const SIDE_WIPE_S = 0.4;
export const SIDE_KINDS = [["board", "Make your own board"], ["sim", "Draft Sim"], ["subscribe", "YouTube · Subscribe"], ["site", "We-Draft.com plug"], ["yourturn", "Grade him yourself"]];
// A color per kind (the side timeline's blocks).
export const SIDE_COLORS = { board: "#f6a21d", sim: "#0e7490", subscribe: "#e02424", site: "#0055a5", yourturn: "#1e9e57" };
export const SIDE_PRESETS = [
  { name: "YouTube channel", kind: "subscribe", secs: 30, title: "", line: "" },
  { name: "Make your own board", kind: "board", secs: 30, url: "WE-DRAFT.COM" },
  { name: "Draft Sim", kind: "sim", secs: 30, url: "WE-DRAFT.COM/DRAFTSIM" },
  { name: "We-Draft+", kind: "site", secs: 30, lines: ["GET", "WE-DRAFT", "PLUS"], small: "SCOUTING TERMINAL · YOUR OWN GRADES", url: "WE-DRAFT.COM/PLUS" },
  { name: "Grade him yourself", kind: "yourturn", secs: 30 },
];
export const DEFAULT_SIDE_ADS = [{ ...SIDE_PRESETS[0], id: "yt" }, { ...SIDE_PRESETS[1], id: "board" }];
const isSimAd = (ad) => ad.kind === "sim" || (ad.kind === "site" && /DRAFTSIM/i.test(ad.url || ""));
// The first section with a side panel (the intro is full screen).
const sideFirstSeg = (bd) => segsOf(bd)[1]?.key || "background";
// Every ad with its place. Older ones (no seg — the loop's) line up back to back from the first section.
export function placedAds(bd) {
  const list = Array.isArray(bd?.sideAds) ? bd.sideAds : DEFAULT_SIDE_ADS;
  const fs = sideFirstSeg(bd);
  let chain = 0;
  return list.filter((a) => a && Number(a.secs) > 0).map((a) => {
    if (a.seg) return a;
    const out = { ...a, seg: fs, at: chain };
    chain += Number(a.secs);
    return out;
  });
}
// The ads that are on, where they fall given each section's start (starts: { seg: seconds }).
export function adSpans(bd, starts) {
  const fs = sideFirstSeg(bd);
  return placedAds(bd).filter((a) => a.on !== false).map((a) => {
    const st = (starts?.[a.seg] ?? starts?.[fs] ?? 0) + Number(a.at || 0);
    return { ad: a, start: st, end: st + Number(a.secs) };
  }).sort((x, y) => x.start - y.start);
}
// The ad up at s → { ad, prev (what it wipes over, null = the quiet panel), local } | null; an overlap: the later start.
function sideHit(spans, s) {
  let hit = null;
  spans.forEach((sp) => { if (s >= sp.start && s < sp.end) hit = sp; });
  if (!hit) return null;
  const before = spans.filter((sp) => sp !== hit && sp.start < hit.start && sp.end >= hit.start - 0.05);
  return { ad: hit.ad, prev: before.length ? before[before.length - 1].ad : null, local: s - hit.start };
}
// Between ads: the panel quiet — the We-Draft.com logo, faint. (Leaves its clip on, as the ads do.)
function sideQuiet(ctx, { wd }) {
  const b = panelShell(ctx, null, GOLD, NAVY, DEEP);
  stripes(ctx, b.x, b.y, b.w, b.h, 0.04);
  contain(ctx, wd, b.x + 60, b.y + b.h / 2 - 40, b.w - 120, 80, 0.22);
}
// One ad in the panel; t: its build (0–1), undefined = built; up: seconds it's been up (its idle
// motion), undefined = a still. (Each panel leaves its clip on — closed here.)
function sideAd(ctx, bd, img, ad, t, up) {
  if (ad.kind === "board") panelBoard(ctx, bd, img, ad, t, up);
  // (The Draft Sim plug saved before it had its own panel — a site plug to WE-DRAFT.COM/DRAFTSIM — gets it too.)
  else if (isSimAd(ad)) panelSim(ctx, bd, img, ad, t, up);
  else if (ad.kind === "subscribe") panelSubscribe(ctx, { ...bd, subTitle: ad.title || bd.subTitle, subLine: ad.line || bd.subLine }, img, t);
  else if (ad.kind === "yourturn") panelYourTurn(ctx, bd, t);
  else panelSitePlug(ctx, img, t, (ad.lines || []).filter((l) => String(l || "").trim()).map((l) => String(l).toUpperCase()), String(ad.small || "").toUpperCase(), String(ad.url || "WE-DRAFT.COM").toUpperCase());
  ctx.restore();
}
// The side at s seconds into the video (starts: each section's start). still: the ad built (a PNG —
// no wipe, no build).
function drawSide(ctx, bd, img, s, starts, still = false) {
  const spans = adSpans(bd, starts);
  const hit = sideHit(spans, s);
  const one = (ad, t, up) => { if (ad) sideAd(ctx, bd, img, ad, t, up); else { sideQuiet(ctx, img); ctx.restore(); } };
  if (!hit) {
    // An ad just ended into a gap: the quiet panel wipes down over it.
    const ended = still ? null : spans.filter((sp) => sp.end <= s && s - sp.end < SIDE_WIPE_S).pop();
    if (!ended) { one(null); return; }
    one(ended.ad, undefined, Number(ended.ad.secs));
    ctx.save();
    ctx.beginPath();
    ctx.rect(PANEL.x - 8, PANEL.y - 8, PANEL.w + 16, (PANEL.h + 16) * ease((s - ended.end) / SIDE_WIPE_S));
    ctx.clip();
    one(null);
    ctx.restore();
    return;
  }
  if (still) { one(hit.ad, undefined); return; }
  const w = hit.local < SIDE_WIPE_S ? ease(hit.local / SIDE_WIPE_S) : 1;
  if (w < 1) one(hit.prev, undefined, hit.prev ? Number(hit.prev.secs) : undefined);
  ctx.save();
  if (w < 1) { ctx.beginPath(); ctx.rect(PANEL.x - 8, PANEL.y - 8, PANEL.w + 16, (PANEL.h + 16) * w); ctx.clip(); }
  one(hit.ad, Math.min(1, hit.local / SIDE_ANIM_S), hit.local);
  ctx.restore();
}
// The side drawn live over a frame (the EDIT studio's preview + export — the frame itself is drawn
// with view.noSide): loads what it needs, then draws synchronously at (ctx, seconds, section starts).
export async function sideLayer(bd, branding) {
  await ensureFonts();
  const [wd, kcs, simPicks] = await Promise.all([loadImage(WeDraftLogo), loadImage(KingColdLogo), placedAds(bd).some(isSimAd) ? simTopPicks() : []]);
  const th = reactionMode(bd) ? nflTheme(branding?.[bd.nflTeam]) : SITE;
  return (ctx, s, starts) => {
    setTheme(th);
    ctx.save();
    ctx.textBaseline = "alphabetic";
    drawSide(ctx, bd, { wd, kcs, simPicks }, s, starts);
    ctx.restore();
  };
}

// A portal breakdown's side panel is only plugs (user, 2026-12-02: "we wont use the sides for
// stats they will only be website / channel plugs"): the channel beside the background and the
// new team fit, We-Draft.com's portal page beside the strengths, the Portal Sim beside the
// weaknesses, YOUR TURN (grade him on the site) beside the community grade.
function panelPortal(ctx, bd, view, img, t) {
  const seg = view.seg;
  if (seg === "background" || seg === "verdict") panelSubscribe(ctx, bd, img, t);
  else if (seg === "strengths") panelSitePlug(ctx, img, t, ["EVERY", "TRANSFER", "TRACKED"], "MOVES · RANKINGS · TEAM NEEDS", "WE-DRAFT.COM/PORTAL");
  else if (seg === "weaknesses") panelSitePlug(ctx, img, t, ["PLAY THE", "PORTAL", "SIM"], "BUILD YOUR ROSTER · LAND TRANSFERS", "WE-DRAFT.COM/PORTALSIM");
  else panelYourTurn(ctx, bd, t);
}
// MAKE YOUR OWN BOARD (user, 2026-12-07: "make it say make your own board … make it look actually
// enticing"): the site's pitch shown, not told — a mini big board on the panel where HIS row (this
// video's player) gets picked up and dragged to No. 1, a cursor on it, a gold glow; the headline
// over it and a pulsing WE-DRAFT.COM · FREE pill under. Built in over t; the drag plays ONCE as it
// comes in (user, 2026-12-08), then he stays at No. 1 (up: seconds up; undefined = the still).
function panelBoard(ctx, bd, img, ad, t, up) {
  const b = panelShell(ctx, null, GOLD, NAVY, DEEP);
  const cx = b.x + b.w / 2;
  // A gold glow from the top and a soft one behind the board.
  const glow = ctx.createRadialGradient(cx, b.y - 40, 10, cx, b.y - 40, b.h * 0.75);
  glow.addColorStop(0, alpha(GOLD, 0.32));
  glow.addColorStop(1, alpha(GOLD, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  // The headline (no We-Draft.com logo over it — user, 2026-12-07; the pill says it).
  const hy = b.y + 30;
  scaled(ctx, pop(t, 0.05, 0.3), cx, hy + 40, () => { ctx.fillStyle = "#ffffff"; fit(ctx, "MAKE YOUR", cx, hy + 66, b.w - 40, 78, 30, "center"); });
  scaled(ctx, pop(t, 0.14, 0.4), cx, hy + 130, () => {
    ctx.save();
    ctx.shadowColor = alpha(GOLD, 0.55);
    ctx.shadowBlur = 26;
    ctx.fillStyle = GOLD;
    fit(ctx, "OWN BOARD", cx, hy + 168, b.w - 30, 112, 40, "center");
    ctx.restore();
  });
  // The board: five rows; his is the 4th, dragged up to the top.
  const rows = 5;
  const rh = 56;
  const gap = 9;
  const top = b.y + 226;
  const rx = b.x + 22;
  const rw = b.w - 44;
  const me = 3;
  // The drag's progress (0 = his row at No. 4, 1 = at No. 1).
  let d = 1;
  const ba = 1;
  if (up != null && up < SIDE_ANIM_S) d = phase(up / SIDE_ANIM_S, 0.55, 0.95);
  const lift = up == null ? 0 : Math.sin(Math.PI * Math.min(1, Math.max(0, d)));
  // Where each row sits: the others step down as he passes them.
  const slotOf = (i) => (i === me ? me - me * d : i < me ? i + Math.min(1, Math.max(0, d * me - (me - 1 - i))) : i);
  const rowY = (slot) => top + slot * (rh + gap);
  const drawRow = (i, slot, hot) => {
    const y = rowY(slot);
    ctx.save();
    if (hot) { ctx.shadowColor = alpha(GOLD, 0.8); ctx.shadowBlur = 22 + 14 * lift; ctx.shadowOffsetY = 6 + 8 * lift; }
    else { ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3; }
    const grow = hot ? 1 + 0.05 * lift : 1;
    scaled(ctx, grow, rx + rw / 2, y + rh / 2, () => {
      rr(ctx, rx, y, rw, rh, 10);
      ctx.fillStyle = hot ? "#ffffff" : "#e9eef6";
      ctx.fill();
    });
    ctx.restore();
    scaled(ctx, grow, rx + rw / 2, y + rh / 2, () => {
      // The rank.
      const rank = Math.round(slot) + 1;
      rr(ctx, rx + 8, y + 8, 40, rh - 16, 7);
      ctx.fillStyle = hot ? GOLD : NAVY;
      ctx.fill();
      ctx.fillStyle = hot ? NAVY : "#ffffff";
      fit(ctx, String(rank), rx + 28, y + rh / 2 + 11, 34, 32, 16, "center");
      if (hot) {
        ctx.fillStyle = NAVY;
        fit(ctx, (bd.last || "HIM").toUpperCase(), rx + 60, y + rh / 2 + 12, rw - 140, 34, 16, "left");
        ctx.fillStyle = alpha(NAVY, 0.6);
        fit(ctx, String(bd.pos || "").toUpperCase(), rx + rw - 14, y + rh / 2 + 9, 70, 24, 12, "right", (z) => body(z, 800));
      } else {
        ctx.fillStyle = "rgba(11,31,58,0.22)";
        rr(ctx, rx + 60, y + rh / 2 - 9, rw * (0.42 + ((i * 37) % 20) / 100), 9, 4); ctx.fill();
        ctx.fillStyle = "rgba(11,31,58,0.12)";
        rr(ctx, rx + 60, y + rh / 2 + 5, rw * 0.26, 7, 3); ctx.fill();
      }
    });
  };
  ctx.save();
  ctx.globalAlpha *= ba;
  for (let i = 0; i < rows; i += 1) {
    if (i === me) continue;
    animIn(ctx, stagger(t, i, rows, 0.25, 0.55), 40, 0, () => drawRow(i, slotOf(i), false));
  }
  animIn(ctx, stagger(t, me, rows, 0.25, 0.55), 40, 0, () => {
    drawRow(me, slotOf(me), true);
    // The cursor on his row while it moves.
    if (up != null && d > 0.02 && d < 0.98) {
      const y = rowY(slotOf(me)) + rh * 0.62;
      const px = rx + rw - 64;
      ctx.save();
      ctx.translate(px, y);
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(0, 30); ctx.lineTo(8, 23); ctx.lineTo(14, 36); ctx.lineTo(19, 34); ctx.lineTo(13, 21); ctx.lineTo(23, 21); ctx.closePath();
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#0b1f3a";
      ctx.lineWidth = 2.5;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  });
  ctx.restore();
  // The pill: WE-DRAFT.COM, FREE on a tag; it pops, then pulses.
  const ph = 72;
  const py = b.y + b.h - ph - 26;
  const beat = up != null && up > SIDE_ANIM_S ? 0.5 + 0.5 * Math.sin(up * 3) : 0;
  scaled(ctx, pop(t, 0.6, 0.8) * (1 + 0.03 * beat), cx, py + ph / 2, () => {
    ctx.save();
    ctx.shadowColor = alpha(GOLD, 0.45 + 0.35 * beat);
    ctx.shadowBlur = 18 + 18 * beat;
    rr(ctx, b.x + 22, py, b.w - 44, ph, ph / 2);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = NAVY;
    fit(ctx, String(ad.url || "WE-DRAFT.COM").toUpperCase(), cx, py + ph / 2 + 13, b.w - 90, 40, 16, "center");
    shine(ctx, { x: b.x + 22, y: py, w: b.w - 44, h: ph, r: ph / 2 }, up != null ? ((up % 4) / 1.2) : phase(t, 0.8, 1));
  });
  // The FREE tag, tipped on the pill's corner.
  scaled(ctx, pop(t, 0.75, 0.92), b.x + b.w - 56, py - 6, () => {
    ctx.save();
    ctx.translate(b.x + b.w - 56, py - 6);
    ctx.rotate(0.12);
    rr(ctx, -44, -20, 88, 40, 8);
    ctx.fillStyle = "#e02424";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    fit(ctx, "FREE", 0, 11, 76, 32, 14, "center");
    ctx.restore();
  });
}

// RUN THE DRAFT SIM (user, 2026-12-08: "make the draft sim side graphic look better i liked the board
// one should be similar but represent the mock drafts"): the board ad's look — gold glow, big headline,
// five white rows, the pulsing address pill + FREE tag — as a mock draft. Picks 1–4 go off the board
// one by one, YOUR PICK is on the clock (the clock running), a cursor clicks DRAFT and HE lands
// there, gold. Plays once as it comes in, then holds (up: seconds up; undefined = the still, drafted).
// Team-neutral: no team on it (the same ad runs in every player's video).
function panelSim(ctx, bd, img, ad, t, up) {
  const b = panelShell(ctx, null, GOLD, NAVY, DEEP);
  const cx = b.x + b.w / 2;
  const glow = ctx.createRadialGradient(cx, b.y - 40, 10, cx, b.y - 40, b.h * 0.75);
  glow.addColorStop(0, alpha(GOLD, 0.32));
  glow.addColorStop(1, alpha(GOLD, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  const hy = b.y + 30;
  scaled(ctx, pop(t, 0.05, 0.3), cx, hy + 40, () => { ctx.fillStyle = "#ffffff"; fit(ctx, "RUN THE", cx, hy + 66, b.w - 40, 78, 30, "center"); });
  scaled(ctx, pop(t, 0.14, 0.4), cx, hy + 130, () => {
    ctx.save();
    ctx.shadowColor = alpha(GOLD, 0.55);
    ctx.shadowBlur = 26;
    ctx.fillStyle = GOLD;
    fit(ctx, "DRAFT SIM", cx, hy + 168, b.w - 30, 112, 40, "center");
    ctx.restore();
  });
  const rows = 5;
  const rh = 56;
  const gap = 9;
  const top = b.y + 226;
  const rx = b.x + 22;
  const rw = b.w - 44;
  const me = rows - 1;
  // The moments (seconds up): picks 1–4 off the board, the clock, the click, him in.
  const T0 = 1.1;
  const made = (k) => (up == null ? 1 : phase(up, T0 + 0.42 * k, T0 + 0.42 * k + 0.3));
  const CLICK = T0 + 0.42 * me + 1.5;
  const dp = up == null ? 1 : phase(up, CLICK + 0.05, CLICK + 0.45);
  const land = up == null ? 0 : pulse(up, CLICK + 0.05, CLICK + 0.9);
  const rowY = (k) => top + k * (rh + gap);
  const chip = (k, hot) => {
    const y = rowY(k);
    rr(ctx, rx + 8, y + 8, 40, rh - 16, 7);
    ctx.fillStyle = hot ? GOLD : NAVY;
    ctx.fill();
    ctx.fillStyle = hot ? NAVY : "#ffffff";
    fit(ctx, String(k + 1), rx + 28, y + rh / 2 + 11, 34, 32, 16, "center");
  };
  const drawPick = (k) => {
      const y = rowY(k);
      const hot = k === me;
      ctx.save();
      if (hot) { ctx.shadowColor = alpha(GOLD, 0.5 + 0.4 * dp); ctx.shadowBlur = 16 + 20 * dp + 14 * land; ctx.shadowOffsetY = 4; }
      else { ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3; }
      scaled(ctx, hot ? 1 + 0.05 * land : 1, rx + rw / 2, y + rh / 2, () => {
        rr(ctx, rx, y, rw, rh, 10);
        ctx.fillStyle = hot ? (dp > 0 ? "#ffffff" : "#fff8e8") : "#e9eef6";
        ctx.fill();
        if (hot && dp <= 0) { ctx.lineWidth = 3; ctx.strokeStyle = GOLD; ctx.stroke(); }
      });
      ctx.restore();
      scaled(ctx, hot ? 1 + 0.05 * land : 1, rx + rw / 2, y + rh / 2, () => {
        chip(k, hot);
        if (!hot) {
          // The team picking (the draft order — its logo + abbreviation), then the pick: a dashed
          // slot while it's waiting, the pick's bars sliding in once it's made.
          const tm = (img.simPicks || [])[k];
          const tx0 = tm ? rx + 156 : rx + 60;
          if (tm) {
            if (tm.logo) contain(ctx, tm.logo, rx + 56, y + 7, rh - 14, rh - 14);
            ctx.fillStyle = NAVY;
            fit(ctx, tm.abbr, rx + 104, y + rh / 2 + 10, 50, 28, 14, "left");
          }
          const m = made(k);
          if (m < 1) {
            ctx.save();
            ctx.globalAlpha *= 1 - m;
            ctx.setLineDash([7, 6]);
            ctx.lineWidth = 2;
            ctx.strokeStyle = "rgba(11,31,58,0.28)";
            rr(ctx, tx0, y + 12, rx + rw - 16 - tx0, rh - 24, 6);
            ctx.stroke();
            ctx.restore();
          }
          if (m > 0) {
            ctx.save();
            ctx.globalAlpha *= m;
            ctx.translate(30 * (1 - m), 0);
            const bw = rx + rw - 16 - tx0;
            ctx.fillStyle = "rgba(11,31,58,0.22)";
            rr(ctx, tx0, y + rh / 2 - 9, bw * (0.55 + ((k * 37) % 30) / 100), 9, 4); ctx.fill();
            ctx.fillStyle = "rgba(11,31,58,0.12)";
            rr(ctx, tx0, y + rh / 2 + 5, bw * 0.38, 7, 3); ctx.fill();
            ctx.restore();
          }
          return;
        }
        // Who's picking at 5: you — a question mark where the team's logo goes.
        const qx = rx + 56 + (rh - 14) / 2;
        ctx.beginPath();
        ctx.arc(qx, y + rh / 2, (rh - 14) / 2, 0, Math.PI * 2);
        ctx.fillStyle = NAVY;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = GOLD;
        ctx.stroke();
        ctx.fillStyle = GOLD;
        fit(ctx, "?", qx, y + rh / 2 + 11, 30, 32, 16, "center");
        if (dp < 1) {
          // YOUR PICK, on the clock: the clock runs once pick 4 is in; DRAFT to the right.
          ctx.save();
          ctx.globalAlpha *= 1 - dp;
          ctx.fillStyle = NAVY;
          fit(ctx, "YOUR PICK", rx + 104, y + rh / 2 + 3, rw - 226, 30, 14, "left");
          const onClock = up == null ? 0 : Math.max(0, up - (T0 + 0.42 * (me - 1) + 0.3));
          const blink = up != null && made(me - 1) >= 1 ? 0.55 + 0.45 * Math.sin(up * 9) : 1;
          ctx.fillStyle = alpha("#d23c3c", blink);
          fit(ctx, `ON THE CLOCK · 0:${String(Math.max(0, 30 - Math.floor(onClock * 6))).padStart(2, "0")}`, rx + 104, y + rh / 2 + 21, rw - 226, 16, 10, "left", (z) => body(z, 800));
          const bx = rx + rw - 112;
          const press = up == null ? 0 : pulse(up, CLICK - 0.12, CLICK + 0.12);
          scaled(ctx, 1 - 0.12 * press, bx + 48, y + rh / 2, () => {
            rr(ctx, bx, y + 11, 96, rh - 22, (rh - 22) / 2);
            ctx.fillStyle = GOLD;
            ctx.fill();
            ctx.fillStyle = NAVY;
            fit(ctx, "DRAFT", bx + 48, y + rh / 2 + 8, 80, 24, 12, "center");
          });
          ctx.restore();
        }
        if (dp > 0) {
          ctx.save();
          ctx.globalAlpha *= dp;
          scaled(ctx, 0.7 + 0.3 * dp, rx + 104, y + rh / 2, () => {
            ctx.fillStyle = NAVY;
            fit(ctx, (bd.last || "HIM").toUpperCase(), rx + 104, y + rh / 2 + 12, rw - 200, 34, 16, "left");
          });
          ctx.fillStyle = alpha(NAVY, 0.6);
          fit(ctx, String(bd.pos || "").toUpperCase(), rx + rw - 14, y + rh / 2 + 9, 70, 24, 12, "right", (z) => body(z, 800));
          ctx.restore();
        }
      });
  };
  for (let k = 0; k < rows; k += 1) animIn(ctx, stagger(t, k, rows, 0.25, 0.55), 40, 0, () => drawPick(k));
  // The cursor: up from the corner to DRAFT, a click, gone once he's in.
  if (up != null && up > CLICK - 1.1 && up < CLICK + 0.6) {
    const m = phase(up, CLICK - 1.1, CLICK - 0.15);
    const tx = rx + rw - 64;
    const ty = rowY(me) + rh * 0.62;
    const px = tx + (1 - m) * 60;
    const py = ty + (1 - m) * 170;
    const press = pulse(up, CLICK - 0.12, CLICK + 0.12);
    ctx.save();
    ctx.globalAlpha *= up > CLICK + 0.3 ? 1 - (up - CLICK - 0.3) / 0.3 : 1;
    ctx.translate(px, py);
    ctx.scale(1 - 0.15 * press, 1 - 0.15 * press);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(0, 30); ctx.lineTo(8, 23); ctx.lineTo(14, 36); ctx.lineTo(19, 34); ctx.lineTo(13, 21); ctx.lineTo(23, 21); ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#0b1f3a";
    ctx.lineWidth = 2.5;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // The pill + FREE tag (the board ad's).
  const ph = 72;
  const py = b.y + b.h - ph - 26;
  const beat = up != null && up > SIDE_ANIM_S ? 0.5 + 0.5 * Math.sin(up * 3) : 0;
  scaled(ctx, pop(t, 0.6, 0.8) * (1 + 0.03 * beat), cx, py + ph / 2, () => {
    ctx.save();
    ctx.shadowColor = alpha(GOLD, 0.45 + 0.35 * beat);
    ctx.shadowBlur = 18 + 18 * beat;
    rr(ctx, b.x + 22, py, b.w - 44, ph, ph / 2);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = NAVY;
    fit(ctx, String(ad.url || "WE-DRAFT.COM/DRAFTSIM").toUpperCase(), cx, py + ph / 2 + 13, b.w - 90, 40, 16, "center");
    shine(ctx, { x: b.x + 22, y: py, w: b.w - 44, h: ph, r: ph / 2 }, up != null ? ((up % 4) / 1.2) : phase(t, 0.8, 1));
  });
  scaled(ctx, pop(t, 0.75, 0.92), b.x + b.w - 56, py - 6, () => {
    ctx.save();
    ctx.translate(b.x + b.w - 56, py - 6);
    ctx.rotate(0.12);
    rr(ctx, -44, -20, 88, 40, 8);
    ctx.fillStyle = "#e02424";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    fit(ctx, "FREE", 0, 11, 76, 32, 14, "center");
    ctx.restore();
  });
}

// A We-Draft.com plug: the logo, three big lines (the last two in the accent), a small line, the
// address on an accent pill at the foot. Animated: the lines pop in, the pill pops and shines.
function panelSitePlug(ctx, { wd }, t, lines, small, url) {
  const b = panelShell(ctx, null, GOLD, NAVY, DEEP);
  stripes(ctx, b.x, b.y, b.w, b.h, 0.05);
  const cx = b.x + b.w / 2;
  animIn(ctx, phase(t, 0, 0.2), 0, -20, () => contain(ctx, wd, b.x + 34, b.y + 36, b.w - 68, 84));
  const sizes = [84, 128, 128];
  let y = b.y + 170;
  lines.forEach((l, i) => {
    const sz = sizes[i] || 100;
    const ly = y;
    scaled(ctx, pop(t, 0.1 + i * 0.1, 0.34 + i * 0.1), cx, ly + sz * 0.4, () => {
      ctx.fillStyle = i ? GOLD : "#ffffff";
      fit(ctx, l, cx, ly + sz * 0.8, b.w - 44, sz, 30, "center");
    });
    y += sz * 0.92;
  });
  const sy = y + 26;
  animIn(ctx, phase(t, 0.45, 0.65), 0, 16, () => {
    ctx.fillStyle = alpha("#ffffff", 0.8);
    ctx.letterSpacing = "1.5px";
    fit(ctx, small, cx, sy, b.w - 50, 24, 12, "center", (z) => body(z, 800));
    ctx.letterSpacing = "0px";
  });
  const [pill, ink] = lum(GOLD) > 0.85 ? [BLUE, "#ffffff"] : [GOLD, NAVY];
  const ph = 74;
  const py = b.y + b.h - ph - 28;
  scaled(ctx, pop(t, 0.6, 0.8), cx, py + ph / 2, () => {
    rr(ctx, b.x + 22, py, b.w - 44, ph, ph / 2);
    ctx.fillStyle = pill;
    ctx.fill();
    ctx.fillStyle = ink;
    fit(ctx, url, cx, py + ph / 2 + 13, b.w - 80, 38, 16, "center");
    shine(ctx, { x: b.x + 22, y: py, w: b.w - 44, h: ph, r: ph / 2 }, phase(t, 0.8, 1));
  });
}
// Background (beside the card): the pitch to subscribe — MORE DRAFT BREAKDOWNS / ALL WEEK, the
// button, the King Cold Sports logo under it. Animated: the words pop in
// line by line, ALL WEEK slides in over its underline, the button pops,
// pulses twice with a shine across it.
function panelSubscribe(ctx, bd, { kcs }, t) {
  const b = panelShell(ctx, null, GOLD, NAVY, DEEP);
  stripes(ctx, b.x, b.y, b.w, b.h, 0.05);
  const cx = b.x + b.w / 2;
  const head = wrapFit(ctx, String(bd.subTitle || "").toUpperCase(), b.w - 40, 124, 40, 3);
  const lh = head.size * 0.88;
  const subSize = 116;
  const bh = 124;
  const kh = 76;
  const total = head.lines.length * lh + 18 + subSize * 0.8 + 52 + bh + 30 + kh + 36 + 24;
  let y = b.y + Math.max(26, (b.h - total) / 2);
  head.lines.forEach((l, i) => {
    const s = pop(t, 0.04 + i * 0.09, 0.3 + i * 0.09);
    const ly = y;
    scaled(ctx, s, cx, ly + i * lh + head.size * 0.45, () => {
      ctx.fillStyle = "#ffffff";
      ctx.font = disp(head.size);
      ctx.textAlign = "center";
      ctx.fillText(l, cx, ly + head.size * 0.8 + i * lh);
      ctx.textAlign = "left";
    });
  });
  y += head.lines.length * lh + 18;
  const sy = y;
  animIn(ctx, phase(t, 0.28, 0.5), -70, 0, () => {
    const text = String(bd.subLine || "").toUpperCase();
    ctx.fillStyle = GOLD;
    const sz = fit(ctx, text, cx, sy + subSize * 0.8, b.w - 40, subSize, 30, "center");
    ctx.font = disp(sz);
    const tw = ctx.measureText(text).width;
    ctx.fillRect(cx - tw / 2, sy + subSize * 0.8 + 12, tw * phase(t, 0.36, 0.6), 6);
  });
  y += subSize * 0.8 + 52;
  // The button: YouTube red, a play mark, SUBSCRIBE.
  const bw = b.w - 56;
  const bx = b.x + 28;
  const by = y;
  const beat = pulse(t, 0.62, 0.76) + pulse(t, 0.8, 0.94);
  scaled(ctx, pop(t, 0.42, 0.58) * (1 + 0.07 * beat), cx, by + bh / 2, () => {
    ctx.save();
    ctx.shadowColor = `rgba(255,0,0,${0.35 + 0.45 * beat})`;
    ctx.shadowBlur = 22 + 30 * beat;
    ctx.shadowOffsetY = 6;
    rr(ctx, bx, by, bw, bh, 16);
    ctx.fillStyle = "#ff0000";
    ctx.fill();
    ctx.restore();
    const px = bx + 54;
    rr(ctx, px - 30, by + bh / 2 - 22, 60, 44, 12);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(px - 8, by + bh / 2 - 12);
    ctx.lineTo(px + 13, by + bh / 2);
    ctx.lineTo(px - 8, by + bh / 2 + 12);
    ctx.closePath();
    ctx.fillStyle = "#ff0000";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    fit(ctx, "SUBSCRIBE", px + 46, by + bh / 2 + 24, bw - 110, 70, 24);
    shine(ctx, { x: bx, y: by, w: bw, h: bh, r: 16 }, phase(t, 0.62, 0.9));
  });
  y += bh + 30;
  const ky = y;
  animIn(ctx, phase(t, 0.5, 0.68), 0, 24, () => contain(ctx, kcs, b.x + 24, ky, b.w - 48, kh));
  y += kh + 36;
  const ny = y;
  animIn(ctx, phase(t, 0.6, 0.78), 0, 16, () => {
    ctx.fillStyle = alpha("#ffffff", 0.65);
    ctx.letterSpacing = "2px";
    fit(ctx, "TURN ON NOTIFICATIONS", cx, ny, b.w - 60, 22, 12, "center", (sz) => body(sz, 800));
    ctx.letterSpacing = "0px";
  });
}

// Community: how to grade him yourself.
function panelYourTurn(ctx, bd, t) {
  const b = panelShell(ctx, "YOUR TURN", GOLD, NAVY, "#ffffff", RIBBON_H, 40, phase(t, 0.08, 0.3));
  const steps = ["GO TO WE-DRAFT.COM", `SEARCH ${String(bd.last || "HIM").toUpperCase()}`, "HIT EVALUATE"];
  const rowH = 116;
  let y = b.y + 28;
  steps.forEach((s, i) => {
    const cy = y + rowH / 2;
    animIn(ctx, stagger(t, i, steps.length, 0.25, 0.7), 60, 0, () => {
      ctx.beginPath();
      ctx.arc(b.x + 54, cy, 28, 0, Math.PI * 2);
      ctx.fillStyle = BLUE;
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      fit(ctx, String(i + 1), b.x + 54, cy + 14, 40, 40, 20, "center");
      ctx.fillStyle = INK;
      fit(ctx, s, b.x + 100, cy + 15, b.w - 124, 44, 22);
      if (i < steps.length - 1) { ctx.fillStyle = "#dbe3ee"; ctx.fillRect(b.x + 52, cy + 32, 4, rowH - 64); }
    });
    y += rowH;
  });
  const ty = y;
  animIn(ctx, phase(t, 0.6, 0.8), 0, 20, () => {
    ctx.fillStyle = "#4a5565";
    const lines = wrapLines(ctx, "Grade him, pick his strengths and weaknesses, and see how your call stacks up with the community.", b.w - 56, 26, 5, (s) => body(s, 600));
    drawLines(ctx, lines, b.x + b.w / 2, ty + 10, 26, 33, "center", (s) => body(s, 600));
  });
  scaled(ctx, pop(t, 0.72, 0.92), b.x + b.w / 2, b.y + b.h - 60, () => {
    rr(ctx, b.x + 28, b.y + b.h - 92, b.w - 56, 64, 32);
    const [pill, ink] = accentOnWhite();
    ctx.fillStyle = pill;
    ctx.fill();
    ctx.fillStyle = ink;
    fit(ctx, "IT'S FREE", b.x + b.w / 2, b.y + b.h - 47, b.w - 90, 38, 18, "center");
  });
}

// ── Cards over the film window ──
// The card's ground, faded in by p over the footage (it "fills in"). Leaves
// the window's clip on (closed by the card's last restore).
function cardShell(ctx, p = 1) {
  const { x, y, w, h } = VID;
  ctx.save();
  rr(ctx, x, y, w, h, 12);
  ctx.clip();
  if (p <= 0) return;
  ctx.save();
  ctx.globalAlpha *= p;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, DEEP);
  g.addColorStop(1, NAVY);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  stripes(ctx, x, y, w, h, 0.035);
  ctx.restore();
}
function cardTitle(ctx, text, y, p = 1) {
  animIn(ctx, p, 0, -40, () => {
    ctx.fillStyle = "#ffffff";
    fit(ctx, text, VID.x + VID.w / 2, y, VID.w - 200, 76, 30, "center");
    ctx.fillStyle = GOLD;
    ctx.fillRect(VID.x + VID.w / 2 - 80 * p, y + 18, 160 * p, 6);
  });
}

// Background: his cutout on a tile in his school's colors (moved and sized
// in the editor), measurements, career stats, career path. Animated, kept
// simple: the card fills in and everything on it fades up together. A portal's
// new school / a reaction's NFL team still lands on the career path last.
export const BG_TILE = { x: VID.x + 32, y: VID.y + 32, w: 520, h: VID.h - 64 };
export const DEFAULT_BG_POS = { x: BG_TILE.x + BG_TILE.w / 2, y: BG_TILE.y + BG_TILE.h, s: 1 };
// His accolades for the Background's Accolades view: every stop's (the player
// page's Career Path lines), minus the ones the admin hid, biggest first —
// Heisman, national titles, national awards, All-America, all-conference,
// then the recruiting line — newest first within each.
// The Accolades step's number: not 1–3 (the verdict's reveals), so the EDIT studio's ◆ timings never collide.
export const ACC_STEP = 9;
const accoladesOn = (bd) => bd.bgView === "accolades" && accoladesOf(bd).length > 0;
// Background → Accolades: the card stays (his tile holds), and a gold bar sweeps the right side —
// measurements / stats / career path pushed off ahead of it, the accolades behind it, then filling in.
function cardAccolades(ctx, bd, img, tin) {
  const sec = tin == null ? Infinity : tin * ANIM_SECONDS.accolades;
  // the bar crosses in ~0.9 s (ease in-out, so the old side is seen going); the list builds behind it
  const w0 = clamp01((sec - 0.1) / 0.9);
  const wp = w0 * w0 * (3 - 2 * w0);
  const rowsT = tin == null ? undefined : clamp01((sec - 0.1) / (ANIM_SECONDS.accolades - 0.1));
  const rx = BG_TILE.x + BG_TILE.w + 20;
  const rEnd = VID.x + VID.w;
  const wx = rx + (rEnd - rx) * wp;
  const side = (x0, x1, fn) => { ctx.save(); ctx.beginPath(); ctx.rect(x0, VID.y, x1 - x0, VID.h); ctx.clip(); fn(); ctx.restore(); };
  cardShell(ctx, 1);
  // his tile, as it was
  side(VID.x, rx, () => cardBackgroundBody(ctx, bd, { ...img, logo: img.tileLogo, accolades: null }, undefined, undefined));
  // the old right side, pushed ahead of the bar
  if (wp < 1) side(wx, rEnd, () => { ctx.translate(-70 * wp, 0); ctx.globalAlpha *= 1 - 0.6 * wp; cardBackgroundBody(ctx, bd, { ...img, logo: img.tileLogo, accolades: null }, undefined, undefined); });
  // the accolades behind it
  if (wp > 0) side(rx, wx, () => cardBackgroundBody(ctx, bd, { ...img, logo: img.tileLogo }, rowsT, undefined, true));
  if (wp > 0 && wp < 1) {
    ctx.save();
    ctx.shadowColor = alpha(GOLD, 0.8);
    ctx.shadowBlur = 30;
    ctx.fillStyle = GOLD;
    ctx.fillRect(wx - 5, VID.y, 10, VID.h);
    ctx.restore();
  }
  ctx.restore();
}

function accoladesOf(bd) {
  const out = [];
  (bd.career || []).forEach((r) => (r.accAll || []).forEach((a) => {
    if ((bd.hideAcc || {})[`${r.key}|${a.key}`]) return;
    const [season, ...rest] = String(a.text).split(" · ");
    const dated = /^\d{4}$/.test(season);
    out.push({
      id: `${r.key}|${a.key}`, rank: a.rank, icon: a.icon, logo: r.logoDark || r.logo, school: r.name,
      season: dated ? season : "", name: dated ? rest.join(" · ") : season, sub: dated ? "" : rest.join(" · "),
    });
  }));
  return out.sort((a, b) => a.rank - b.rank || (Number(b.season) || 0) - (Number(a.season) || 0));
}
// The list: one row each (two columns past 7), the icon on a white disc
// (the school's logo when it has none), the season in gold, the honor in
// white, the school's logo at the end. Past what fits: "+ N MORE".
const ACC_MAX = 14;
function drawAccolades(ctx, list, rx, ry, rw, room, t) {
  animIn(ctx, phase(t, 0.22, 0.38), -40, 0, () => heading(ctx, "ACCOLADES", rx, ry, rw));
  const shown = list.slice(0, ACC_MAX);
  const more = list.length - shown.length;
  const cols = shown.length > 7 ? 2 : 1;
  const perCol = Math.ceil(shown.length / cols);
  const top = ry + 26;
  const avail = room - 26 - (more > 0 ? 40 : 0);
  const gap = 12;
  // a short list gets bigger rows, so it fills the side instead of hugging the top
  const rowH = Math.min(cols === 2 ? 84 : shown.length <= 4 ? 128 : 92, (avail - gap * (perCol - 1)) / perCol);
  const colGap = 18;
  const cw = (rw - colGap * (cols - 1)) / cols;
  const d = rowH - 18;
  shown.forEach((a, i) => {
    const col = Math.floor(i / perCol);
    const row = i % perCol;
    const ax = rx + col * (cw + colGap);
    const ay = top + row * (rowH + gap);
    const p = stagger(t, i, shown.length, 0.3, 0.9, 0.3);
    animIn(ctx, p, 60, 0, () => {
      rr(ctx, ax, ay, cw, rowH, 12);
      ctx.fillStyle = a.rank <= 1 ? alpha(GOLD, 0.16) : alpha("#ffffff", i % 2 ? 0.05 : 0.09);
      ctx.fill();
      if (a.rank <= 1) { rr(ctx, ax, ay, cw, rowH, 12); ctx.strokeStyle = alpha(GOLD, 0.7); ctx.lineWidth = 2; ctx.stroke(); }
      // the icon disc
      const cx = ax + 10 + d / 2;
      const cy = ay + rowH / 2;
      scaled(ctx, pop(t, 0.3 + i * 0.03, 0.5 + i * 0.03), cx, cy, () => {
        ctx.beginPath();
        ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        const im = a.iconImg || a.logoImg;
        if (im) contain(ctx, im, cx - d * 0.33, cy - d * 0.33, d * 0.66, d * 0.66);
        else { ctx.fillStyle = GOLD; fit(ctx, "★", cx, cy + d * 0.18, d, Math.round(d * 0.55), 14, "center"); }
      });
      // words
      const lw = a.logoImg && a.iconImg ? Math.min(44, rowH - 30) : 0;
      const tx = ax + 10 + d + 16;
      const tw = ax + cw - tx - (lw ? lw + 22 : 14);
      const small = Math.round(Math.min(rowH > 100 ? 30 : 24, rowH * 0.3));
      const big = Math.round(Math.min(cols === 1 ? (rowH > 100 ? 54 : 40) : 32, rowH * 0.44));
      const sub = a.season || a.sub;
      // the gold line over the honor, the pair centred in the row (cap heights ~0.72 of the size)
      const gapY = Math.round(rowH * 0.1);
      const block = (sub ? small * 0.72 + gapY : 0) + big * 0.72;
      const subY = cy - block / 2 + small * 0.72;
      ctx.fillStyle = GOLD;
      if (sub) fit(ctx, String(a.season ? `${a.season} · ${a.school}` : a.sub).toUpperCase(), tx, subY, tw, small, 11, "left", (sz) => body(sz, 800));
      ctx.fillStyle = "#ffffff";
      fit(ctx, String(a.name).toUpperCase(), tx, cy + block / 2, tw, big, 14);
      if (lw) contain(ctx, a.logoImg, ax + cw - lw - 16, cy - lw / 2, lw, lw, 0.9);
    });
  });
  if (more > 0) {
    const my = top + perCol * (rowH + gap) + 26;
    animIn(ctx, phase(t, 0.85, 0.95), 0, 0, () => { ctx.fillStyle = alpha("#ffffff", 0.6); fit(ctx, `+ ${more} MORE`, rx, my, rw, 26, 14, "left", (sz) => body(sz, 800)); });
  }
}

function cardBackground(ctx, bd, { tileLogo: logo, cutout, career, careerLogos, table, tableLogos, states, accolades }, tin) {
  cardShell(ctx, phase(tin, 0, 0.25));
  // One fade-up for the whole card's contents; inside it, everything is
  // drawn finished (t undefined) — except the new stop's landing (tl).
  const landing = portalMode(bd) || reactionMode(bd);
  const tl = landing ? tin : undefined;
  animIn(ctx, phase(tin, 0.12, 0.5), 0, 30, () => cardBackgroundBody(ctx, bd, { logo, cutout, career, careerLogos, table, tableLogos, states, accolades }, undefined, tl));
  ctx.restore();
}
function cardBackgroundBody(ctx, bd, { logo, cutout, career, careerLogos, table, tableLogos, states, accolades }, t, tl, rightOnly = false) {
  const { x, y, h } = VID;
  const pad = 32;
  const tile = BG_TILE;
  // A portal breakdown's tile is in the new school's colors (the theme).
  const school = (portalMode(bd) && bd.toSchool) || reactionMode(bd) ? BLUE : bd.c1 && lum(bd.c1) < 0.75 ? bd.c1 : BLUE;
  if (!rightOnly) animIn(ctx, phase(t, 0.1, 0.4), -90, 0, () => {
    ctx.save();
    rr(ctx, tile.x, tile.y, tile.w, tile.h, 20);
    ctx.clip();
    const g = ctx.createLinearGradient(tile.x, tile.y, tile.x, tile.y + tile.h);
    g.addColorStop(0, school);
    g.addColorStop(1, DEEP);
    ctx.fillStyle = g;
    ctx.fillRect(tile.x, tile.y, tile.w, tile.h);
    stripes(ctx, tile.x, tile.y, tile.w, tile.h, 0.06);
    contain(ctx, logo, tile.x + 40, tile.y + 40, tile.w - 80, 380, 0.2);
    animIn(ctx, phase(t, 0.22, 0.6), 0, 140, () => placeCutout(ctx, cutout, { ...DEFAULT_BG_POS, ...(bd.bgPos || {}) }, tile.h - 30));
    ctx.restore();
    rr(ctx, tile.x, tile.y, tile.w, tile.h, 20);
    ctx.strokeStyle = alpha(GOLD, 0.9);
    ctx.lineWidth = 4;
    ctx.stroke();
  });

  // The right side.
  const rx = tile.x + tile.w + 36;
  const rw = x + VID.w - pad - rx;
  let ry = y + pad + 30;
  // The Accolades view (user, 2026-12-17): the whole right side is his honors.
  if (accolades?.length) {
    drawAccolades(ctx, accolades, rx, ry, rw, y + h - pad - ry, t);
    return;
  }
  const measures = (bd.measures || []).filter((m) => m.value).slice(0, 8);
  if (measures.length) {
    const hy = ry;
    animIn(ctx, phase(t, 0.22, 0.38), -40, 0, () => heading(ctx, "MEASUREMENTS", rx, hy, rw));
    ry += 20;
    const perRow = Math.min(4, measures.length);
    const gap = 14;
    const mw = (rw - gap * (perRow - 1)) / perRow;
    const mh = 92;
    measures.forEach((m, i) => {
      const mx = rx + (i % perRow) * (mw + gap);
      const my = ry + Math.floor(i / perRow) * (mh + gap);
      const p = stagger(t, i, measures.length, 0.26, 0.62, 0.3);
      animIn(ctx, p, 0, 0, () => scaled(ctx, 0.7 + 0.3 * p, mx + mw / 2, my + mh / 2, () => {
        rr(ctx, mx, my, mw, mh, 12);
        ctx.fillStyle = alpha("#ffffff", 0.08);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        fit(ctx, String(m.value), mx + mw / 2, my + 56, mw - 24, 54, 22, "center");
        ctx.fillStyle = GOLD;
        ctx.letterSpacing = "1.5px";
        fit(ctx, String(m.label).toUpperCase(), mx + mw / 2, my + 81, mw - 20, 19, 11, "center", (s) => body(s, 800));
        ctx.letterSpacing = "0px";
      }));
    });
    ry += Math.ceil(measures.length / perRow) * (mh + gap) + 34;
  }
  const rows = table?.rows?.slice(-3) || [];
  if (rows.length) {
    const hy = ry;
    animIn(ctx, phase(t, 0.44, 0.58), -40, 0, () => heading(ctx, `CAREER ${table.title}`, rx, hy, rw));
    ry += 14;
    const rowH = 44;
    const yearW = 160;
    const cw = (rw - yearW) / table.cols.length;
    const cy0 = ry;
    animIn(ctx, phase(t, 0.46, 0.6), 0, 0, () => {
      ctx.fillStyle = alpha("#ffffff", 0.55);
      table.cols.forEach((c, j) => fit(ctx, c, rx + yearW + cw * j + cw / 2, cy0 + 24, cw - 10, 22, 12, "center", (s) => body(s, 800)));
    });
    ry += 34;
    const logoOf = (r) => tableLogos[table.rows.indexOf(r)];
    const all = [...rows, { year: "CAREER", vals: table.total, total: true }];
    const r0 = ry;
    all.forEach((r, i) => {
      const yy = r0 + i * rowH;
      animIn(ctx, stagger(t, i, all.length, 0.48, 0.78), 90, 0, () => {
        rr(ctx, rx, yy, rw, rowH - 6, 8);
        ctx.fillStyle = r.total ? alpha(GOLD, 0.95) : alpha("#ffffff", i % 2 ? 0.05 : 0.09);
        ctx.fill();
        if (!r.total) contain(ctx, logoOf(r), rx + 12, yy + 5, 28, 28);
        ctx.fillStyle = r.total ? NAVY : "#ffffff";
        fit(ctx, String(r.year), rx + (r.total ? 18 : 52), yy + 30, yearW - 56, 30, 16);
        r.vals.forEach((v, j) => fit(ctx, String(v || "—"), rx + yearW + cw * j + cw / 2, yy + 30, cw - 10, 30, 14, "center"));
      });
    });
    ry += all.length * rowH + 30;
  }
  // Career path, oldest on the left: teams' main logos (Logo1) on white
  // discs; the fewer the stops, the bigger each one. A stop's honors are
  // lines of their own (a high school's stars and national rank each get one).
  // A high school with no logo: its state's silhouette, as on the player
  // page (StateShape). A portal breakdown's new school (r.isNew) lands last
  // with a burst, and the ring passes to it from the old school (r.wasCurrent).
  const stops = career.slice(0, 4).map((r, i) => [r, careerLogos[i]]).reverse();
  const room = y + h - pad - ry;
  // A new stop lands last: the portal's new school, a reaction's NFL team.
  const portalOn = portalMode(bd) || reactionMode(bd);
  const newAt = portalOn ? phase(tl, 0.84, 0.9) : 1; // the ring's handover
  const disc = (cx, cy, d, r) => {
    ctx.beginPath();
    ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    const ring = r.current && !r.wasCurrent ? 1 : r.wasCurrent ? 1 - newAt : 0;
    if (ring > 0) { ctx.save(); ctx.globalAlpha *= ring; ctx.lineWidth = 6; ctx.strokeStyle = GOLD; ctx.stroke(); ctx.restore(); }
  };
  const discFill = (r, l, cx, cy, d) => {
    const st = !l && r.state && states?.[r.state];
    if (l) contain(ctx, l, cx - d * 0.34, cy - d * 0.34, d * 0.68, d * 0.68);
    else if (st) drawState(ctx, st, cx, cy, d * 0.66);
    else if (r.unknown) { ctx.fillStyle = NAVY; fit(ctx, "?", cx, cy + d * 0.2, d, Math.round(d * 0.6), 20, "center"); }
    else { ctx.fillStyle = NAVY; fit(ctx, String(r.fallback || r.name || "").slice(0, 3).toUpperCase(), cx, cy + d * 0.14, d - 20, Math.round(d * 0.38), 14, "center"); }
  };
  // The new school's gold burst, rings running out as it lands.
  const burst = (cx, cy, d) => {
    const b = tl == null ? 0 : clamp01((tl - 0.86) / 0.14);
    if (b <= 0 || b >= 1) return;
    ctx.save();
    ctx.globalAlpha *= 1 - b;
    ctx.strokeStyle = GOLD;
    [0, 0.35].forEach((lag) => {
      const q = clamp01(b * 1.35 - lag);
      if (q <= 0) return;
      ctx.lineWidth = 10 * (1 - q) + 2;
      ctx.beginPath();
      ctx.arc(cx, cy, d / 2 + d * 0.7 * q, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();
  };
  if (stops.length && room > 170) {
    const hy = ry;
    animIn(ctx, phase(t, 0.6, 0.72), -40, 0, () => heading(ctx, "CAREER PATH", rx, hy, rw));
    const top = ry + 22;
    const nw = rw / stops.length;
    const accN = Math.max(0, ...stops.map(([r]) => (r.acc || []).length));
    // The old stops come in through 0.82; the new school after them.
    const isNew = (i) => portalOn && stops[i]?.[0].isNew;
    const olds = stops.filter(([r]) => !(portalOn && r.isNew)).length;
    const nodeP = (i) => (isNew(i) ? phase(tl, 0.84, 0.96) : stagger(t, i, olds, 0.64, portalOn ? 0.82 : 0.98, 0.45));
    const nodePop = (i) => (isNew(i) ? pop(tl, 0.84, 0.98) : nodeP(i) > 0 ? pop(t, 0.64 + i * (portalOn ? 0.05 : 0.08), 0.78 + i * (portalOn ? 0.05 : 0.08)) : 0);
    if (stops.length <= 2) {
      // One or two stops: a big logo with its words beside it, a gold chevron between.
      const d = Math.min(room - 40, 150);
      stops.forEach(([r, l], i) => {
        const nx = rx + nw * i + (i ? 34 : 0);
        const cy = top + (room - 22) / 2;
        if (isNew(i)) burst(nx + d / 2, cy, d);
        scaled(ctx, nodePop(i), nx + d / 2, cy, () => { disc(nx + d / 2, cy, d, r); discFill(r, l, nx + d / 2, cy, d); });
        animIn(ctx, nodeP(i), -30, 0, () => {
          const tx = nx + d + 22;
          const tw = rx + nw * (i + 1) - tx - (i ? 0 : 40);
          const nm = wrapFit(ctx, String(r.name).toUpperCase(), tw, 50, 24, 2);
          const acc = r.acc || [];
          let ty = cy - (nm.lines.length * nm.size * 0.95 + 36 + acc.length * 30) / 2;
          ctx.fillStyle = "#ffffff";
          ty = drawLines(ctx, nm.lines, tx, ty, nm.size, nm.size * 0.95);
          ctx.fillStyle = GOLD;
          fit(ctx, String(r.span || r.label || "").toUpperCase(), tx, ty + 30, tw, 28, 14, "left", (sz) => body(sz, 800));
          ty += 36;
          acc.forEach((a, j) => { ctx.fillStyle = "#ffffff"; fit(ctx, String(a).toUpperCase(), tx, ty + 26 + j * 30, tw, 25, 13, "left", (sz) => body(sz, 700)); });
        });
        if (i === 0 && stops.length === 2) {
          animIn(ctx, nodeP(1), -20, 0, () => {
            const ax = rx + nw + 4;
            ctx.strokeStyle = GOLD;
            ctx.lineWidth = 6;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(ax - 8, cy - 18); ctx.lineTo(ax + 8, cy); ctx.lineTo(ax - 8, cy + 18);
            ctx.stroke();
          });
        }
      });
    } else {
      // k scales a stop: logo 96·k, name 36·k (two lines), span 24·k, each honor 24·k.
      const needed = (k) => 22 + 96 * k + 8 + 2 * 36 * k * 0.95 + 32 * k + accN * 28 * k;
      let k = Math.min(1.8, nw / 205);
      while (k > 0.7 && needed(k) > room) k -= 0.05;
      const d = 96 * k;
      // The line draws across as the stops pop in (a portal's last leg —
      // over to the new school — runs out as it lands).
      if (stops.length > 1) {
        ctx.fillStyle = alpha(GOLD, 0.55);
        const last = isNew(stops.length - 1);
        const span = rw - nw - (last ? nw : 0);
        ctx.fillRect(rx + nw / 2, top + d / 2 - 3, span, 6);
        if (last) {
          ctx.fillStyle = GOLD;
          ctx.fillRect(rx + nw / 2 + span, top + d / 2 - 4, nw * phase(tl, 0.8, 0.88), 8);
        }
      }
      stops.forEach(([r, l], i) => {
        const cx = rx + nw * i + nw / 2;
        if (isNew(i)) burst(cx, top + d / 2, d);
        scaled(ctx, nodePop(i), cx, top + d / 2, () => { disc(cx, top + d / 2, d, r); discFill(r, l, cx, top + d / 2, d); });
        animIn(ctx, nodeP(i), 0, 24, () => {
          ctx.fillStyle = "#ffffff";
          const nm = wrapFit(ctx, String(r.name).toUpperCase(), nw - 18, Math.round(36 * k), 20, 2);
          let ty = drawLines(ctx, nm.lines, cx, top + d + 8 * k, nm.size, nm.size * 0.95, "center");
          ctx.fillStyle = GOLD;
          fit(ctx, String(r.span || r.label || "").toUpperCase(), cx, ty + 26 * k, nw - 16, Math.round(24 * k), 13, "center", (sz) => body(sz, 800));
          ty += 32 * k;
          (r.acc || []).forEach((a, j) => {
            ctx.fillStyle = "#ffffff";
            fit(ctx, String(a).toUpperCase(), cx, ty + 24 * k + j * 28 * k, nw - 14, Math.round(24 * k), 13, "center", (sz) => body(sz, 700));
          });
        });
      });
    }
  }
}

// The verdict: three chips (those included). step = how many are revealed;
// 0 is the empty card. Animated: coming in (tin) the card fills in and the
// empty chips rise in turn; a reveal (view.anim "reveal", at view.t) flips
// the step-th chip open and builds what's on it.
function cardVerdict(ctx, bd, view, { fitLogos, compLogo, compSchoolLogo, compCut, branding, shield }, tin) {
  cardShell(ctx, phase(tin, 0, 0.25));
  const { x, y, w, h } = VID;
  cardTitle(ctx, "THE VERDICT", y + 96, phase(tin, 0.1, 0.35));
  const items = verdictShown(bd);
  const step = view.step || 0;
  const rt = view.anim === "reveal" ? view.t : undefined;
  const revealing = view.anim === "reveal" ? step - 1 : -1;
  const pad = 44;
  const gap = 30;
  const n = Math.max(items.length, 1);
  const cw = Math.min(560, (w - pad * 2 - gap * (n - 1)) / n);
  const left = x + (w - (cw * n + gap * (n - 1))) / 2;
  const top = y + 156;
  const ch = h - 156 - pad;
  const imgs = { fitLogos, compLogo, compSchoolLogo, compCut, branding, shield };
  items.forEach((key, i) => {
    const cx = left + i * (cw + gap);
    const mid = cx + cw / 2;
    const geo = { cx, mid, top, cw, ch };
    animIn(ctx, stagger(tin, i, items.length, 0.25, 0.8), 0, 70, () => {
      if (i !== revealing || rt == null) {
        drawVerdictChip(ctx, bd, key, i < step, geo, imgs, undefined);
        return;
      }
      // The reveal (user, 2026-12-08: "should feel like a reveal where it morphs
      // into what is under it"): the open chip is already there underneath — a
      // ring opens out of the emblem's middle and wipes the closed face away
      // while the emblem swells and fades into what's on it, then that builds.
      const wp = phase(rt, 0.04, 0.42);
      drawVerdictChip(ctx, bd, key, true, geo, imgs, rt, pulse(rt, 0.3, 0.9));
      if (wp < 1) {
        const ey = emblemY(geo);
        const R = Math.max(Math.hypot(cw / 2, ey - top), Math.hypot(cw / 2, top + ch - ey)) * wp; // to the farthest corner
        ctx.save();
        ctx.beginPath();
        ctx.rect(cx - 20, top - 20, cw + 40, ch + 40);
        ctx.arc(mid, ey, Math.max(0.1, R), 0, Math.PI * 2, true);
        ctx.clip("evenodd");
        drawVerdictChip(ctx, bd, key, false, geo, imgs, undefined, 0, false);
        ctx.restore();
        // The ring's bright edge.
        ctx.save();
        rr(ctx, cx, top, cw, ch, 22);
        ctx.clip();
        ctx.beginPath();
        ctx.arc(mid, ey, Math.max(0.1, R), 0, Math.PI * 2);
        ctx.strokeStyle = alpha(GOLD, 0.9 * (1 - wp));
        ctx.lineWidth = 14;
        ctx.shadowColor = GOLD;
        ctx.shadowBlur = 30;
        ctx.stroke();
        ctx.restore();
        ctx.save();
        rr(ctx, cx, top, cw, ch, 22);
        ctx.clip();
        drawVerdictEmblem(ctx, bd, key, geo, imgs, 1 + 0.8 * wp, 1 - wp);
        ctx.restore();
      }
    });
  });
  ctx.restore();
}
// One verdict chip, open (revealed) or not. it: the reveal's time (its
// contents build from 0.45 on); glow: the gold flash around it.
// Firestore won't take undefined anywhere in a value (a reset field, an ad
// with no section): dropped from objects and arrays, all the way down.
export function noUndefined(v) {
  if (Array.isArray(v)) return v.filter((x) => x !== undefined).map(noUndefined);
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, noUndefined(x)]));
  }
  return v;
}

const HEAD_H = 84; // verdict chip header band
// The comp's cutout: { s: size, x / y: nudges as a share of the area's width / height }.
export const DEFAULT_COMP_POS = { s: 1, x: 0, y: 0 };
// Drawn on its own layer the size of the area (so he stays inside the chip),
// and the bottom fades out so his feet melt into the chip (no team logo
// behind him — user, 2026-12-28). Sharp at 4K: the layer matches the canvas scale.
function drawCompCutout(ctx, img, { cx, cw, mid, top, h }, pos) {
  if (!img) return;
  const k = Math.max(1, ctx.getTransform ? ctx.getTransform().a : 1);
  const layer = document.createElement("canvas");
  layer.width = Math.ceil(cw * k);
  layer.height = Math.ceil(h * k);
  const g = layer.getContext("2d");
  g.scale(k, k);
  const lx = mid - cx;
  const ph = h * 0.96 * (pos.s || 1);
  const pw = (img.width / img.height) * ph;
  const px = lx + (pos.x || 0) * cw;
  const feet = h + (pos.y || 0) * h;
  g.save();
  g.shadowColor = "rgba(0,0,0,0.45)";
  g.shadowBlur = 22;
  g.shadowOffsetY = 8;
  g.drawImage(img, px - pw / 2, feet - ph, pw, ph);
  g.restore();
  // The fade at the bottom.
  g.globalCompositeOperation = "destination-in";
  const f = g.createLinearGradient(0, 0, 0, h);
  f.addColorStop(0, "rgba(0,0,0,1)");
  f.addColorStop(0.72, "rgba(0,0,0,1)");
  f.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = f;
  g.fillRect(0, 0, cw, h);
  ctx.drawImage(layer, cx, top, cw, h);
}
// Where a closed chip's emblem sits (its middle).
const emblemY = ({ top, ch }) => top + HEAD_H + (ch - HEAD_H) * 0.44;
// A closed chip's emblem (user, 2026-12-08: "the entire chips in the verdict
// should be stylized before the reveal. so nfl fits has nfl logo etc."): the
// grade a seal, the comp a player's outline, the fits the NFL shield — each
// with its question under it. s: its size (the reveal swells it), a: its alpha.
function drawVerdictEmblem(ctx, bd, key, geo, { shield }, s = 1, a = 1) {
  if (a <= 0) return;
  const { mid, cw } = geo;
  const ey = emblemY(geo);
  const R = Math.min(cw * 0.3, 150);
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(mid, ey);
  ctx.scale(s, s);
  ctx.translate(-mid, -ey);
  // A soft gold glow behind it.
  const gl = ctx.createRadialGradient(mid, ey, 0, mid, ey, R * 1.9);
  gl.addColorStop(0, alpha(GOLD, 0.2));
  gl.addColorStop(1, alpha(GOLD, 0));
  ctx.fillStyle = gl;
  ctx.fillRect(mid - R * 2, ey - R * 2, R * 4, R * 4);
  const ring = (r, w, c) => { ctx.beginPath(); ctx.arc(mid, ey, r, 0, Math.PI * 2); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); };
  if (key === "grade") {
    // A seal: two rings, a star at the top, GRADE and a big ?.
    ctx.beginPath(); ctx.arc(mid, ey, R, 0, Math.PI * 2); ctx.fillStyle = alpha(GOLD, 0.1); ctx.fill();
    ring(R, 8, GOLD);
    ring(R - 18, 2, alpha(GOLD, 0.6));
    ctx.fillStyle = GOLD;
    ctx.letterSpacing = "6px";
    fit(ctx, "GRADE", mid + 3, ey - R * 0.42, R * 1.2, 34, 16, "center");
    ctx.letterSpacing = "0px";
    ctx.fillStyle = "#ffffff";
    fit(ctx, "?", mid, ey + R * 0.55, R * 1.4, Math.round(R * 1.15), 40, "center");
  } else if (key === "comp") {
    // A player's outline in a ring.
    ctx.beginPath(); ctx.arc(mid, ey, R, 0, Math.PI * 2); ctx.fillStyle = alpha("#ffffff", 0.06); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(mid, ey, R - 6, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = alpha("#ffffff", 0.32);
    ctx.beginPath(); ctx.arc(mid, ey - R * 0.22, R * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(mid, ey + R * 0.78, R * 0.7, R * 0.6, 0, Math.PI, 0); ctx.fill();
    ctx.restore();
    ring(R, 8, GOLD);
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(mid + R * 0.7, ey - R * 0.7, R * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = NAVY;
    fit(ctx, "?", mid + R * 0.7, ey - R * 0.7 + R * 0.16, R * 0.4, Math.round(R * 0.44), 14, "center");
  } else if (key === "fits") {
    // The NFL shield.
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    if (shield) contain(ctx, shield, mid - R, ey - R * 1.05, R * 2, R * 2.1);
    else { ring(R, 8, GOLD); ctx.fillStyle = "#ffffff"; fit(ctx, "NFL", mid, ey + R * 0.25, R * 1.4, Math.round(R * 0.7), 20, "center"); }
    ctx.restore();
  }
  const q = { grade: "WHERE DOES HE GO?", comp: "WHO DOES HE PLAY LIKE?", fits: simOn(bd) ? "WHERE DO FANS DRAFT HIM?" : "WHERE DOES HE FIT?" }[key];
  ctx.fillStyle = alpha("#ffffff", 0.8);
  ctx.letterSpacing = "2px";
  fit(ctx, q, mid + 1, ey + R + 74, cw - 60, 34, 16, "center", (sz) => body(sz, 800));
  ctx.letterSpacing = "0px";
  ctx.restore();
}
function drawVerdictChip(ctx, bd, key, open, { cx, mid, top, cw, ch }, { fitLogos, compLogo, compSchoolLogo, compCut, branding, shield }, it, glow = 0, emblem = true) {
  const titles = { grade: "DRAFT GRADE", comp: "PLAYER COMP", fits: simOn(bd) ? "DRAFT SIM" : "TEAM FITS" };
  const look = key === "grade" && bd.grade ? gradeLook(bd.grade) : null;
  const compTeam = key === "comp" && bd.comp?.team ? branding[bd.comp.team] || {} : null;
  ctx.save();
  rr(ctx, cx, top, cw, ch, 22);
  ctx.clip();
  if (open && look) {
    const g = ctx.createLinearGradient(cx, top, cx, top + ch);
    g.addColorStop(0, look.bg);
    g.addColorStop(1, look.border);
    ctx.fillStyle = g;
  } else if (open && compTeam?.Color1) {
    const g = ctx.createLinearGradient(cx, top, cx, top + ch);
    g.addColorStop(0, compTeam.Color1);
    g.addColorStop(1, DEEP);
    ctx.fillStyle = g;
  } else {
    // Solid, so the card's stripes don't show through (user, 2026-12-07: no diagonals — cleaner).
    ctx.fillStyle = DEEP;
    ctx.fillRect(cx, top, cw, ch);
    ctx.fillStyle = alpha("#ffffff", 0.06);
  }
  ctx.fillRect(cx, top, cw, ch);
  // (No diagonal stripes on the chips — user, 2026-12-07: cleaner.)
  // Header band: a darker tab across the top with a rule under it
  // (user, 2026-12-08: better-styled headers).
  const onColor = open && (look || compTeam);
  ctx.fillStyle = onColor ? "rgba(0,0,0,0.3)" : open ? alpha(GOLD, 0.16) : alpha("#ffffff", 0.04);
  ctx.fillRect(cx, top, cw, HEAD_H);
  const rule = ctx.createLinearGradient(cx, 0, cx + cw, 0);
  const rc = onColor ? "#ffffff" : GOLD;
  rule.addColorStop(0, alpha(rc, 0));
  rule.addColorStop(0.5, alpha(rc, open ? 0.9 : 0.35));
  rule.addColorStop(1, alpha(rc, 0));
  ctx.fillStyle = rule;
  ctx.fillRect(cx, top + HEAD_H - 3, cw, 3);
  ctx.restore();
  ctx.save();
  if (glow > 0) { ctx.shadowColor = GOLD; ctx.shadowBlur = 50 * glow; }
  rr(ctx, cx, top, cw, ch, 22);
  ctx.strokeStyle = open ? GOLD : alpha("#ffffff", 0.14);
  ctx.lineWidth = 4 + 4 * glow;
  ctx.stroke();
  ctx.restore();
  // Title, spaced out, between two small diamonds.
  ctx.save();
  ctx.letterSpacing = "5px";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = onColor ? "#ffffff" : open ? GOLD : alpha(GOLD, 0.75);
  fit(ctx, titles[key], mid + 2.5, top + HEAD_H / 2 + 16, cw - 110, 44, 20, "center");
  const tw = ctx.measureText(titles[key]).width;
  ctx.shadowColor = "transparent";
  ctx.fillStyle = onColor ? alpha("#ffffff", 0.85) : open ? GOLD : alpha(GOLD, 0.5);
  [-1, 1].forEach((sd) => {
    const dx = mid + sd * (tw / 2 + 24), dy = top + HEAD_H / 2;
    ctx.beginPath();
    ctx.moveTo(dx, dy - 7); ctx.lineTo(dx + 7, dy); ctx.lineTo(dx, dy + 7); ctx.lineTo(dx - 7, dy);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
  if (!open) {
    if (emblem) drawVerdictEmblem(ctx, bd, key, { cx, mid, top, cw, ch }, { shield });
    return;
  }
  if (key === "grade" && look) {
    // The round, as big as the chip takes: EARLY / 1ST / FIRST ROUND.
    const round = String(bd.grade).replace(/^(Early|Middle|Late)\s+/i, "").toUpperCase();
    let yy = top + 90 + (ch - 130) * 0.08;
    if (look.qualifier) {
      const qy = yy;
      animIn(ctx, phase(it, 0.5, 0.7), 0, -30, () => { ctx.fillStyle = alpha("#ffffff", 0.9); fit(ctx, look.qualifier, mid, qy + 70, cw - 60, 84, 30, "center"); });
      yy += 80;
    }
    const by = yy + (look.qualifier ? 250 : 290);
    scaled(ctx, pop(it, 0.45, 0.75), mid, by - 100, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.3)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = "#ffffff";
      fit(ctx, look.short.toUpperCase(), mid, by, cw - 50, look.qualifier ? 280 : 330, 80, "center");
      ctx.restore();
    });
    animIn(ctx, phase(it, 0.65, 0.9), 0, 40, () => {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      rr(ctx, cx + 30, top + ch - 104, cw - 60, 70, 35);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      fit(ctx, round, mid, top + ch - 53, cw - 100, 50, 22, "center");
    });
  } else if (key === "comp" && bd.comp?.name) {
    // His name is the headline, then where he went in the draft (the year, then
    // round and pick, a line each), then his NFL team | his college, then why
    // (user, 2026-12-28). With a cutout the
    // name block is smaller and he fills what's left of the chip under it.
    const parts = String(bd.comp.name).toUpperCase().split(/\s+/);
    const first = parts.length > 1 ? parts.slice(0, -1).join(" ") : "";
    const last = parts[parts.length - 1];
    const T = compCut
      ? { first: 40, last: 84, lastMin: 32, logo: 62, line: 30, note: 20, noteH: 25, gap: 11 }
      : bd.compNote ? { first: 66, last: 138, lastMin: 48, logo: 86, line: 42, note: 26, noteH: 31, gap: 17 }
      : { first: 72, last: 150, lastMin: 48, logo: 124, line: 52, note: 28, noteH: 35, gap: 28 };
    const note = bd.compNote ? wrapLines(ctx, bd.compNote, cw - 64, T.note, compCut ? 2 : 3, (s) => body(s, 600)) : [];
    const noteH = note.length * T.noteH;
    let yy = top + HEAD_H + (compCut ? 12 : 22);
    if (first) {
      const fy = yy + T.first * 0.78;
      animIn(ctx, phase(it, 0.42, 0.66), 0, 40, () => { ctx.fillStyle = "#ffffff"; fit(ctx, first, mid, fy, cw - 50, T.first, 16, "center"); });
      yy += T.first * 0.78 + (compCut ? 8 : 14);
    }
    // The last name's size, worked out up front (it sets where the rest goes).
    ctx.font = disp(T.last);
    const lastW = ctx.measureText(last).width;
    const ls = lastW > cw - 44 ? Math.max(T.lastMin, Math.floor(T.last * ((cw - 44) / lastW))) : T.last;
    const ly = yy + ls * 0.76;
    animIn(ctx, phase(it, 0.48, 0.74), 0, 50, () => { ctx.fillStyle = GOLD; fit(ctx, last, mid, ly, cw - 40, ls, T.lastMin, "center"); });
    yy = ly + T.gap;
    // The draft: "2011 DRAFT", then "ROUND 1 · PICK 6". The college is spelled
    // out only when it has no logo.
    const { year, round, pick, school } = bd.comp;
    const info = [
      year ? [`${year} DRAFT`, "#ffffff", 1] : null,
      year ? [round ? `ROUND ${round} · PICK ${pick}` : "UNDRAFTED", "#ffffff", 1] : null,
      !compSchoolLogo && school ? [String(school).toUpperCase(), alpha("#ffffff", 0.7), 0.7] : null,
    ].filter(Boolean);
    info.forEach(([w, color, k], i) => {
      const size = T.line * k;
      const by = yy + size * 0.78;
      animIn(ctx, phase(it, 0.54 + i * 0.05, 0.78 + i * 0.05), 0, 24, () => { ctx.fillStyle = color; fit(ctx, w, mid, by, cw - 50, size, 14, "center"); });
      yy = by + size * 0.24;
    });
    if (info.length) yy += T.gap - T.line * 0.12;
    // The logos shrink to what's left above the chip's edge (or the note).
    if (!compCut) T.logo = Math.max(56, Math.min(T.logo, top + ch - (noteH ? noteH + 34 : 36) - yy));
    // NFL team | college. One missing: the other alone, in the middle.
    const marks = [compLogo, compSchoolLogo].filter(Boolean);
    if (marks.length) {
      const my = yy;
      const lw = Math.min(T.logo * 1.25, (cw - 110) / 2);
      const off = lw / 2 + (compCut ? 22 : 30);
      marks.forEach((m, i) => {
        const lx = marks.length === 1 ? mid : mid + (i ? off : -off);
        scaled(ctx, pop(it, 0.66 + i * 0.08, 0.86 + i * 0.08), lx, my + T.logo / 2, () => contain(ctx, m, lx - lw / 2, my, lw, T.logo));
      });
      if (marks.length === 2) animIn(ctx, phase(it, 0.72, 0.88), 0, 0, () => { ctx.fillStyle = alpha("#ffffff", 0.55); ctx.fillRect(mid - 2, my + T.logo * 0.1, 4, T.logo * 0.8); });
      yy += T.logo + T.gap;
    }
    const noteY = compCut ? top + ch - 18 - noteH : Math.max(yy - 6, top + ch - 22 - noteH);
    if (compCut) {
      const ay = yy + 4;
      const ah = Math.max(140, (note.length ? noteY - 4 : top + ch - 4) - ay);
      animIn(ctx, phase(it, 0.5, 0.8), 0, 50, () => drawCompCutout(ctx, compCut, { cx, cw, mid, top: ay, h: ah }, { ...DEFAULT_COMP_POS, ...(bd.compPhotoPos || {}) }));
    }
    if (note.length) animIn(ctx, phase(it, 0.74, 0.95), 0, 20, () => { ctx.fillStyle = alpha("#ffffff", 0.9); drawLines(ctx, note, mid, noteY, T.note, T.noteH, "center", (s) => body(s, 600)); });
  } else if (key === "fits" && simOn(bd)) {
    // The Draft Sim: his top teams, each with its share of his picks and a
    // bar, then his average pick along the bottom.
    const { teams, avg, n } = bd.sim;
    const footH = 118;
    const rowsTop = top + HEAD_H + 6;
    const rowH = Math.min(150, (ch - HEAD_H - 6 - footH - 14) / teams.length);
    const most = Math.max(...teams.map((x) => x.pct), 1);
    teams.forEach(({ t: abbr, pct }, j) => {
      const ry = rowsTop + j * rowH;
      const p = stagger(it, j, teams.length, 0.45, 0.95);
      animIn(ctx, p, 60, 0, () => {
        if (j) { ctx.fillStyle = alpha("#ffffff", 0.12); ctx.fillRect(cx + 26, ry, cw - 52, 2); }
        const ls = Math.min(92, rowH - 40);
        contain(ctx, fitLogos[j], cx + 24, ry + (rowH - ls) / 2, ls, ls);
        const b = branding[abbr] || {};
        const tx = cx + 24 + ls + 18;
        const right = cx + cw - 26;
        const my = ry + rowH / 2;
        const share = `${pct}%`;
        ctx.font = disp(56);
        const sw = ctx.measureText(share).width;
        ctx.fillStyle = j ? "#ffffff" : GOLD;
        fit(ctx, share, right, my + 14, sw + 4, 56, 24, "right");
        ctx.fillStyle = "#ffffff";
        fit(ctx, String(b.Team || teamNameFromAbbr(abbr).split(" ").pop()).toUpperCase(), tx, my + 12, right - sw - 16 - tx, 50, 18);
        // The bar: the top team's fills it, the others against it.
        const bw = right - tx;
        rr(ctx, tx, my + 28, bw, 10, 5);
        ctx.fillStyle = alpha("#ffffff", 0.14);
        ctx.fill();
        rr(ctx, tx, my + 28, Math.max(10, bw * (pct / most) * p), 10, 5);
        ctx.fillStyle = j ? alpha(GOLD, 0.6) : GOLD;
        ctx.fill();
      });
    });
    animIn(ctx, phase(it, 0.75, 0.98), 0, 0, () => {
      const fy = top + ch - footH;
      ctx.save();
      rr(ctx, cx, top, cw, ch, 22);
      ctx.clip();
      ctx.fillStyle = alpha(GOLD, 0.16);
      ctx.fillRect(cx, fy, cw, footH);
      ctx.restore();
      ctx.font = disp(92);
      const nw = ctx.measureText(String(avg)).width;
      ctx.font = disp(38);
      const lw = Math.min(cw - 80 - nw, ctx.measureText("AVERAGE PICK").width);
      const lx = mid - (nw + 18 + lw) / 2;
      ctx.fillStyle = GOLD;
      fit(ctx, String(avg), lx, fy + 90, nw + 4, 92, 40);
      ctx.fillStyle = "#ffffff";
      fit(ctx, "AVERAGE PICK", lx + nw + 18, fy + 57, lw + 2, 38, 16);
      ctx.fillStyle = alpha("#ffffff", 0.7);
      fit(ctx, `${n.toLocaleString()} FAN PICKS`, lx + nw + 18, fy + 88, lw + 2, 24, 12, "left", (s) => body(s, 800));
    });
  } else if (key === "fits") {
    const fits = (bd.fits || []).filter(Boolean).slice(0, MAX_FITS);
    const rowH = Math.min(170, (ch - 100) / Math.max(fits.length, 1));
    fits.forEach((abbr, j) => {
      const ry = top + 96 + j * rowH;
      animIn(ctx, stagger(it, j, fits.length, 0.45, 0.95), 60, 0, () => {
        if (j) { ctx.fillStyle = alpha("#ffffff", 0.12); ctx.fillRect(cx + 30, ry, cw - 60, 2); }
        const ls = rowH - 34;
        contain(ctx, fitLogos[j], cx + 28, ry + 17, ls, ls);
        const b = branding[abbr] || {};
        const tx = cx + 28 + ls + 22;
        ctx.fillStyle = alpha("#ffffff", 0.65);
        fit(ctx, String(b.City || teamNameFromAbbr(abbr).replace(/\s+\S+$/, "")).toUpperCase(), tx, ry + rowH / 2 - 10, cx + cw - tx - 20, 26, 12, "left", (s) => body(s, 800));
        ctx.fillStyle = "#ffffff";
        fit(ctx, String(b.Team || teamNameFromAbbr(abbr).split(" ").pop()).toUpperCase(), tx, ry + rowH / 2 + 40, cx + cw - tx - 20, 60, 20);
      });
    });
  }
}

// The community's grade and top traits, and the call to grade him — GRADE
// HIM YOURSELF and the We-Draft.com logo filling a gold bar. Animated: the
// card fills in, the grade pops, the bars fill, the gold bar rises and the
// logo pops, pulses and shines.
function cardCommunity(ctx, bd, { commFitLogos, wdOutline: wd }, t) {
  cardShell(ctx, phase(t, 0, 0.25));
  const { x, y, w, h } = VID;
  cardTitle(ctx, "WE-DRAFT.COM COMMUNITY GRADE", y + 96, phase(t, 0.1, 0.35));
  const c = bd.community || {};
  const pad = 44;
  const ctaH = 156;
  const top = y + 150;
  const bottom = y + h - pad - ctaH - 24;
  if (!c.count) {
    animIn(ctx, phase(t, 0.25, 0.5), 0, 30, () => {
      ctx.fillStyle = "#ffffff";
      fit(ctx, "NO COMMUNITY GRADES YET", x + w / 2, top + (bottom - top) / 2, w - 200, 80, 30, "center");
      ctx.fillStyle = GOLD;
      fit(ctx, "BE THE FIRST TO GRADE HIM", x + w / 2, top + (bottom - top) / 2 + 70, w - 200, 50, 24, "center");
    });
  } else {
    // The grade.
    const gw = 380;
    const label = gradeLabel(c.avg) || "";
    const look = gradeLook(label);
    const s = 196;
    const gx = x + pad + (gw - s) / 2;
    const ty = top + 14;
    scaled(ctx, pop(t, 0.2, 0.45), gx + s / 2, ty + s / 2, () => {
      rr(ctx, gx, ty, s, s, 26);
      ctx.fillStyle = look.bg;
      ctx.fill();
      ctx.strokeStyle = look.border;
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      if (look.qualifier) fit(ctx, look.qualifier, gx + s / 2, ty + 52, s - 30, 38, 16, "center");
      fit(ctx, look.short.toUpperCase(), gx + s / 2, ty + (look.qualifier ? 164 : 142), s - 30, 120, 40, "center");
    });
    animIn(ctx, phase(t, 0.35, 0.5), 0, 20, () => { ctx.fillStyle = "#ffffff"; fit(ctx, label.toUpperCase(), x + pad + gw / 2, ty + s + 46, gw - 20, 42, 20, "center"); });
    // His spots on the community board, under the grade: overall and at his position (user, 2026-12-28).
    const ranks = [["BIG BOARD", bd.boardRank?.cr], [`${String(bd.pos || "").toUpperCase()} RANK`, bd.boardRank?.pr]].filter(([, v]) => v);
    const ry0 = ty + s + 62;
    const rh = 92;
    ranks.forEach(([title, v], i) => {
      const rw = (gw - 16) / 2;
      const rx = x + pad + (ranks.length === 1 ? (gw - rw) / 2 : i * (rw + 16));
      animIn(ctx, phase(t, 0.4 + i * 0.05, 0.55 + i * 0.05), 0, 24, () => {
        rr(ctx, rx, ry0, rw, rh, 14);
        ctx.fillStyle = alpha("#ffffff", 0.07);
        ctx.fill();
        ctx.strokeStyle = alpha(GOLD, 0.7);
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = GOLD;
        fit(ctx, `#${v}`, rx + rw / 2, ry0 + 52, rw - 20, 56, 24, "center");
        ctx.fillStyle = "#ffffff";
        fit(ctx, title, rx + rw / 2, ry0 + 80, rw - 20, 22, 12, "center", (z) => body(z, 800));
      });
    });
    const fy0 = ranks.length ? ry0 + rh + 14 : ry0 + 14;
    const fl = commFitLogos.filter(Boolean);
    if (fl.length) {
      const ls = 54;
      const fx = x + pad + gw / 2 - (fl.length * (ls + 14) - 14) / 2;
      fl.forEach((l, i) => scaled(ctx, pop(t, 0.42 + i * 0.05, 0.58 + i * 0.05), fx + i * (ls + 14) + ls / 2, fy0 + ls / 2, () => contain(ctx, l, fx + i * (ls + 14), fy0, ls, ls)));
    }
    // The traits, as bars.
    const colX = x + pad + gw + 40;
    const colW = (x + w - pad - colX - 40) / 2;
    [["TOP STRENGTHS", c.strengths || [], GREEN], ["TOP WEAKNESSES", c.weaknesses || [], RED]].forEach(([title, list, color], k) => {
      const cx = colX + k * (colW + 40);
      animIn(ctx, phase(t, 0.28 + k * 0.05, 0.42 + k * 0.05), -30, 0, () => heading(ctx, title, cx, top + 50, colW, 36));
      // The player page's rules (user, 2026-12-11): its top 5, its bars skewed fuller
      // (PlayerProfile's barPct, exponent 0.3), and no raw percentages.
      const rows = list.slice(0, 5);
      const rowH = Math.min(96, (bottom - top - 80) / Math.max(rows.length, 1));
      rows.forEach((r, i) => {
        const ry = top + 80 + i * rowH;
        const p = stagger(t, i, rows.length, 0.34 + k * 0.05, 0.8 + k * 0.05);
        animIn(ctx, Math.min(1, p * 2), 0, 0, () => {
          ctx.fillStyle = "#ffffff";
          fit(ctx, String(r.term).toUpperCase(), cx, ry + 36, colW, 36, 18);
          rr(ctx, cx, ry + 50, colW, 14, 7);
          ctx.fillStyle = alpha("#ffffff", 0.12);
          ctx.fill();
          rr(ctx, cx, ry + 50, Math.max(14, colW * Math.min(1, (Math.max(0, r.pct) / 100) ** 0.3) * p), 14, 7);
          ctx.fillStyle = color;
          ctx.fill();
        });
      });
    });
  }
  // The call to action: GRADE HIM YOURSELF, the logo filling the rest —
  // the outlined blue We-Draft.com, on the site's own gold whatever the
  // theme (it's We-Draft.com's box).
  const bar = { x: x + pad, y: y + h - pad - ctaH, w: w - pad * 2, h: ctaH, r: 24 };
  animIn(ctx, phase(t, 0.55, 0.75), 0, 80, () => {
    rr(ctx, bar.x, bar.y, bar.w, bar.h, bar.r);
    ctx.fillStyle = SITE.GOLD;
    ctx.fill();
    const inner = 40;
    const lh = Math.min(96, bar.h - 56);
    const lw = wd ? Math.min((wd.width / wd.height) * lh, bar.w * 0.55) : 0;
    const tw = bar.w - inner * 3 - lw;
    ctx.fillStyle = SITE.NAVY;
    const words = wrapFit(ctx, String(bd.cta || "GRADE HIM YOURSELF").toUpperCase(), tw, 72, 30, 2);
    const blockH = words.lines.length * words.size * 0.92;
    drawLines(ctx, words.lines, bar.x + inner, bar.y + (bar.h - blockH) / 2 - words.size * 0.06, words.size, words.size * 0.92);
    if (wd) {
      const lh2 = (wd.height / wd.width) * lw;
      const lx = bar.x + bar.w - inner - lw;
      const ly = bar.y + (bar.h - lh2) / 2;
      const s = pop(t, 0.68, 0.84) * (1 + 0.06 * (pulse(t, 0.84, 0.92) + pulse(t, 0.92, 1)));
      scaled(ctx, s, lx + lw / 2, ly + lh2 / 2, () => contain(ctx, wd, lx, ly, lw, lh2));
    }
    shine(ctx, bar, phase(t, 0.82, 1));
  });
  ctx.restore();
}

// A cutout placed by { x (its center), y (its feet), s (size) }; h0 is its height at size 1.
function placeCutout(ctx, img, pos, h0) {
  if (!img) return;
  const h = h0 * (pos.s || 1);
  const w = (img.width / img.height) * h;
  ctx.drawImage(img, pos.x - w / 2, pos.y - h, w, h);
}
// The thumbnail's cutout, made to pop: a gold glow behind him (fx.glow) and a
// white sticker outline with a faint dark edge (fx.outline) — both on unless
// turned off in the editor (bd.thumbGlow / bd.thumbOutline === false).
const OUTLINE = 12;
function silhouette(img, w, h, color, pad) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w + pad * 2);
  c.height = Math.ceil(h + pad * 2);
  const x = c.getContext("2d");
  x.drawImage(img, pad, pad, w, h);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}
function placeCutoutFx(ctx, img, pos, h0, fx) {
  if (!img) return;
  const h = h0 * (pos.s || 1);
  const w = (img.width / img.height) * h;
  const x0 = pos.x - w / 2;
  const y0 = pos.y - h;
  const pad = 8;
  // Stamped around a circle: a solid ring of the silhouette r px out.
  const ring = (sil, r) => {
    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * Math.PI * 2;
      ctx.drawImage(sil, x0 - pad + Math.cos(a) * r, y0 - pad + Math.sin(a) * r);
    }
  };
  if (fx.glow) {
    const sil = silhouette(img, w, h, GOLD, pad);
    ctx.save();
    ctx.shadowColor = GOLD;
    [90, 40].forEach((blur) => { ctx.shadowBlur = blur; ctx.drawImage(sil, x0 - pad, y0 - pad); });
    ctx.restore();
  }
  if (fx.outline) {
    ring(silhouette(img, w, h, "rgba(0,10,30,0.45)", pad), OUTLINE + 4);
    ring(silhouette(img, w, h, "#ffffff", pad), OUTLINE);
  }
  ctx.drawImage(img, x0, y0, w, h);
}
const thumbFx = (bd) => ({ glow: bd.thumbGlow !== false, outline: bd.thumbOutline !== false });
// The thumbnail's drawing pieces, for other thumbnails in the same look (the playlist thumbnails —
// components/playlistThumbs). siteTheme(): back to the site's blue + gold (a reaction's frame leaves
// its team's colors set).
export const thumbKit = {
  W, H, THUMB_H: 1000, placeCutoutFx, stripes, contain, heavy: (sz) => heavy(sz),
  siteTheme: () => setTheme(SITE), colors: () => ({ BLUE, NAVY, DEEP, GOLD }),
};
export const DEFAULT_THUMB_POS = { x: 1390, y: H, s: 1 };
const THUMB_H = 1000;

// The Draft Breakdown badge: the pro day badge's Combine-style shape
// (utils/proDayIcon.js SILHOUETTE) in navy with a white sticker edge — DRAFT
// in the dome, BREAKDOWN (REACTION) on the gold band, the class year in the
// point. At (ox, oy) — the shape's own (0, 0) — scaled by k. Used on the
// thumbnail and as the videos' top-right corner bug (its own PNG).
function drawDraftBadge(ctx, bd, ox, oy, k) {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(k, k);
  const shape = new Path2D(SILHOUETTE);
  // White sticker edge with a soft drop shadow.
  ctx.save();
  ctx.shadowColor = "rgba(0,10,30,0.5)";
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 18;
  ctx.lineJoin = "round";
  ctx.lineWidth = 40;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke(shape);
  ctx.fillStyle = "#ffffff";
  ctx.fill(shape);
  ctx.restore();
  const sg = ctx.createLinearGradient(0, 145, 0, 862);
  sg.addColorStop(0, BLUE);
  sg.addColorStop(1, DEEP);
  ctx.fillStyle = sg;
  ctx.fill(shape);
  // The band: gold, white rules above and below, kept inside the shape.
  ctx.save();
  ctx.clip(shape);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, BAND.ruleTop, 1000, BAND.ruleBottom - BAND.ruleTop);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, BAND.top, 1000, BAND.bottom - BAND.top);
  ctx.restore();
  ctx.fillStyle = NAVY;
  ctx.letterSpacing = "6px";
  fit(ctx, reactionMode(bd) ? "REACTION" : "BREAKDOWN", 500, 583, 790, 200, 80, "center");
  // The dome: DRAFT (no draft logo — the badge doubles as the videos' corner
  // bug), big and popping up out of the top of the shape the way the draft
  // logo did: a navy edge and a drop shadow so it lifts off the white rim.
  ctx.save();
  let ds = 330;
  ctx.font = disp(ds);
  while (ds > 120 && ctx.measureText("DRAFT").width > 700) { ds -= 2; ctx.font = disp(ds); }
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(0,10,30,0.55)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 12;
  ctx.lineWidth = 22;
  ctx.strokeStyle = NAVY;
  ctx.strokeText("DRAFT", 500, 392);
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#ffffff";
  ctx.fillText("DRAFT", 500, 392);
  ctx.restore();
  // The point: the class.
  if (bd.cls) { ctx.fillStyle = GOLD; fit(ctx, String(bd.cls), 500, 770, 380, 140, 60, "center"); }
  ctx.letterSpacing = "0px";
  ctx.restore();
}
// The videos' corner bug: the badge alone on transparent, room for its edge and shadow.
export const BADGE_PNG_K = 0.5;
export async function drawBadgePng(canvas, bd, branding) {
  await ensureFonts();
  const k = BADGE_PNG_K;
  const m = 60;
  canvas.width = Math.ceil((913 - 87) * k + m * 2);
  canvas.height = Math.ceil((862 - 145) * k + m * 2);
  const ctx = canvas.getContext("2d");
  setTheme(portalMode(bd) && bd.toSchool ? teamTheme(bd.toBrand) : reactionMode(bd) ? nflTheme(branding?.[bd.nflTeam]) : SITE);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = "alphabetic";
  drawDraftBadge(ctx, bd, m - 87 * k, m - 145 * k, k);
}

// The title card — the video's thumbnail (a still), built to hit at eye
// level (user, 2026-11-24, after a "HE'S HOW OLD?!" reference): site blue
// with the frames' diagonal lines (no school logo behind), a gold bar down the left edge, his cutout on
// the right, We-Draft.com big and anchored to the bottom. Heavy type
// (Montserrat Black). Two layouts (bd.thumbMode):
//   "name" (default)  his name, big — first gold, last white; under it his
//                     position and school LOGO (not its name); under that
//                     (the NFL Draft logo top right)
//   "hook"            2–3 typed words (bd.thumbHook), huge, white, one line
//                     a word (or the lines as typed); his name a gold eyebrow
// The thumbnail's highlight words (first name, eyebrow): the accent, or —
// when the accent is white (a team with no light color) — a light tint of
// the main color, so they still differ from the white words.
const lighten = (hex, k) => {
  const n = parseInt(String(hex).trim().replace("#", ""), 16);
  const ch = (v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, "0");
  return `#${ch(n >> 16)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
};
const highlight = () => (lum(GOLD) > 0.85 ? lighten(BLUE, 0.55) : GOLD);
const HEAVY = '"Montserrat", "Arial Black", Impact, sans-serif';
const heavy = (s) => `900 ${s}px ${HEAVY}`;
// Words at the biggest size from max down that fits maxW.
function heavyFit(ctx, text, x, y, maxW, max, min = 40) {
  let s = max;
  ctx.font = heavy(s);
  while (s > min && ctx.measureText(text).width > maxW) { s -= 2; ctx.font = heavy(s); }
  ctx.fillText(text, x, y);
  return s;
}
const hookLines = (text) => {
  const t = String(text || "").toUpperCase().trim();
  if (!t) return [];
  return (t.includes("\n") ? t.split("\n") : t.split(/\s+/)).map((l) => l.trim()).filter(Boolean).slice(0, 4);
};
// The thumbnail's text pieces, each moved (dx, dy) and sized (s) by the
// admin — dragged on the preview, sized in the editor (bd.thumbLayout).
// By default they all fit the left half: he takes up the right.
export const THUMB_PIECES = {
  name: "Player name", info: "School logo + position", element: "Second element", eyebrow: "Name eyebrow", hook: "Hook words", graphic: "Draft Breakdown graphic", draft: "NFL Draft logo",
  oldLogo: "Old school logo", school: "New school", wd: "We-Draft.com logo", swap: "Logo swap", from: "From line", arrow: "Arrow + TRANSFER", newLogo: "New school logo",
};
const TEXT_W = 860;

// ── The thumbnail's second element (user, 2026-12-04) ──
// Under the hook (or his name), in place of the logo | position line: one
// piece that sells after the hook — school, position, the NFL Draft — in one
// of two looks (bd.thumbEl). Each draws at (x, y) and returns { w, h }.
export const THUMB_ELEMENTS = [
  { key: "", label: "None", tip: "The base thumbnail: school logo | position under the words" },
  { key: "plate", label: "ID Plate", tip: "A PROSPECT BREAKDOWN plate: school logo, position (rank) + school, the NFL Draft logo" },
  { key: "card", label: "Draft Stage", tip: "A big NFL Draft logo badge on a pick bar: ★ DRAFT BREAKDOWN ★ over the school logo and position" },
];
const hexOr = (c, fb) => (isHex(c) ? `#${String(c).trim().replace("#", "")}` : fb);
// "WR4" when he's on the community board, else "WR".
const posRankText = (bd) => `${String(bd.pos || "").toUpperCase()}${bd.boardRank?.pr ? bd.boardRank.pr : ""}`;
const schoolColor = (bd) => {
  const c1 = hexOr(bd.c1, BLUE);
  const c2 = hexOr(bd.c2, NAVY);
  // The darker of the two, so the dark logo shows on it.
  return lum(c1) <= lum(c2) ? c1 : c2;
};
const dropShadow = (ctx, blur = 30, y = 12, a = 0.5) => { ctx.shadowColor = `rgba(0,10,30,${a})`; ctx.shadowBlur = blur; ctx.shadowOffsetY = y; };

// The header both elements carry.
const EL_HEADER = "PROSPECT BREAKDOWN";
// The school's logo in a round chip of its color, a gold ring around it.
function logoChip(ctx, bd, logo, cx, cy, r) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = schoolColor(bd);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  ctx.restore();
  if (logo) contain(ctx, logo, cx - r * 0.68, cy - r * 0.68, r * 1.36, r * 1.36);
}

// 1. ID Plate: a gold PROSPECT BREAKDOWN strip over one navy row — his
// school's logo chip, position (rank) in gold and the school beside it, the
// NFL Draft logo at the end.
function drawIdPlate(ctx, bd, x, y, { logo, draft }) {
  const w = 840;
  const hh = 46;
  const bh = 128;
  const h = hh + bh;
  ctx.save();
  dropShadow(ctx);
  rr(ctx, x, y, w, h, 16);
  ctx.fillStyle = NAVY;
  ctx.fill();
  ctx.restore();
  ctx.save();
  rr(ctx, x, y, w, h, 16);
  ctx.clip();
  const g = ctx.createLinearGradient(0, y + hh, 0, y + h);
  g.addColorStop(0, BLUE);
  g.addColorStop(1, DEEP);
  ctx.fillStyle = g;
  ctx.fillRect(x, y + hh, w, bh);
  ctx.fillStyle = GOLD;
  ctx.fillRect(x, y, w, hh);
  ctx.restore();
  ctx.fillStyle = lum(GOLD) > 0.5 ? NAVY : "#ffffff";
  ctx.letterSpacing = "6px";
  fit(ctx, EL_HEADER, x + 28, y + hh - 10, w - 56, 34, 18, "left", disp);
  ctx.letterSpacing = "0px";
  // The row.
  const midY = y + hh + bh / 2;
  const r = 44;
  logoChip(ctx, bd, logo, x + 28 + r, midY, r);
  const dw = draft ? 150 : 0;
  if (draft) {
    ctx.save();
    dropShadow(ctx, 14, 5, 0.4);
    contain(ctx, draft, x + w - dw - 18, y + hh + 10, dw, bh - 20);
    ctx.restore();
  }
  const tx = x + 28 + r * 2 + 26;
  const right = x + w - dw - 34;
  const pr = posRankText(bd) || "POS";
  ctx.fillStyle = highlight();
  const s = heavyFit(ctx, pr, tx, midY + 28, Math.min(300, right - tx), 78, 40);
  ctx.font = heavy(s);
  const pw = ctx.measureText(pr).width;
  // A thin divider, then the school.
  const sx = tx + pw + 22;
  ctx.fillStyle = alpha("#ffffff", 0.35);
  ctx.fillRect(sx, midY - 30, 4, 60);
  ctx.fillStyle = "#ffffff";
  fit(ctx, String(bd.school || "").toUpperCase(), sx + 24, midY + 24, Math.max(60, right - sx - 24), 68, 28, "left", disp);
  // A thin gold edge.
  ctx.save();
  rr(ctx, x, y, w, h, 16);
  ctx.lineWidth = 3;
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  ctx.restore();
  return { w, h };
}

// 2. Draft Stage (user, 2026-12-07 — replaced the Scouting Card: "something that graphically has
// draft vibes while also showing school and position. dont show any kind of ranks"; then: no
// spotlights, no school name — the logo is enough, the draft logo bigger, "DRAFT BREAKDOWN" on
// the strip): a big NFL Draft logo badge breaking out of a short pick bar — a gold
// "★ DRAFT BREAKDOWN ★" strip over his school's logo chip and the position.
function drawDraftStageEl(ctx, bd, x, y0, { draft, logo, shield }) {
  const over = 34; // the badge's reach above and below the bar
  const y = y0 + over;
  const h = 176;
  const sh = 50;
  const bw = 250;
  const bh = h + over * 2;
  const bx = x + bw - 40;
  // How wide the bar runs: the strip's words, or the chip + position, whichever needs more.
  const r = 46;
  const pos = String(bd.pos || "POS").toUpperCase();
  const ps = 86;
  ctx.font = heavy(ps);
  const pw = Math.min(ctx.measureText(pos).width, 300);
  ctx.font = disp(34);
  ctx.letterSpacing = "6px";
  const label = "★  DRAFT BREAKDOWN  ★";
  const lw = ctx.measureText(label).width;
  ctx.letterSpacing = "0px";
  const cx0 = x + bw + 24;
  const w = Math.max(cx0 + r * 2 + 24 + pw + 34, cx0 + lw + 30) - x;
  const bar = x + w - bx;
  // The bar: a white sticker edge and a heavy shadow, so it lifts off the blue (user, 2026-12-07).
  const EDGE = 7;
  ctx.save();
  dropShadow(ctx, 40, 16, 0.65);
  rr(ctx, bx - EDGE, y - EDGE, bar + EDGE * 2, h + EDGE * 2, 16 + EDGE);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
  ctx.save();
  rr(ctx, bx, y, bar, h, 16);
  ctx.clip();
  const g = ctx.createLinearGradient(0, y + sh, 0, y + h);
  g.addColorStop(0, NAVY);
  g.addColorStop(1, "#000d1f");
  ctx.fillStyle = g;
  ctx.fillRect(bx, y + sh, bar, h - sh);
  ctx.fillStyle = GOLD;
  ctx.fillRect(bx, y, bar, sh);
  ctx.restore();
  ctx.fillStyle = lum(GOLD) > 0.5 ? NAVY : "#ffffff";
  ctx.letterSpacing = "6px";
  fit(ctx, label, cx0, y + sh - 12, x + w - cx0 - 20, 34, 18, "left", disp);
  ctx.letterSpacing = "0px";
  // His school's logo chip, then the position.
  const midY = y + sh + (h - sh) / 2;
  logoChip(ctx, bd, logo, cx0 + r, midY, r);
  ctx.fillStyle = highlight();
  heavyFit(ctx, pos, cx0 + r * 2 + 24, midY + ps * 0.36, 300, ps, 40);
  ctx.save();
  rr(ctx, bx, y, bar, h, 16);
  ctx.lineWidth = 3;
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  ctx.restore();
  // The draft badge, big, breaking out top and bottom — on its own white edge.
  ctx.save();
  dropShadow(ctx, 44, 18, 0.7);
  rr(ctx, x - EDGE, y0 - EDGE, bw + EDGE * 2, bh + EDGE * 2, 24 + EDGE);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y0, bw, bh, 24);
  ctx.fillStyle = NAVY;
  ctx.fill();
  ctx.save();
  rr(ctx, x, y0, bw, bh, 24);
  ctx.clip();
  const rg = ctx.createRadialGradient(x + bw / 2, y0 + bh * 0.45, 10, x + bw / 2, y0 + bh * 0.45, bh * 0.7);
  rg.addColorStop(0, alpha(BLUE, 0.9));
  rg.addColorStop(1, alpha(DEEP, 0));
  ctx.fillStyle = rg;
  ctx.fillRect(x, y0, bw, bh);
  ctx.restore();
  ctx.save();
  rr(ctx, x, y0, bw, bh, 24);
  ctx.lineWidth = 7;
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  ctx.restore();
  if (draft) contain(ctx, draft, x + 16, y0 + 16, bw - 32, bh - 32);
  else {
    // No logo file for his class (public/logos has nfl-draft-2027 only): the NFL shield, DRAFT, the year.
    const cxb = x + bw / 2;
    if (shield) contain(ctx, shield, cxb - 46, y0 + 26, 92, 92);
    ctx.fillStyle = "#ffffff";
    fit(ctx, "DRAFT", cxb, y0 + 196, bw - 36, 92, 40, "center", disp);
    if (bd.cls) { ctx.fillStyle = GOLD; ctx.letterSpacing = "4px"; fit(ctx, String(bd.cls), cxb, y0 + 230, bw - 60, 34, 18, "center", disp); ctx.letterSpacing = "0px"; }
  }
  return { w, h: bh };
}
const ELEMENT_DRAW = { plate: drawIdPlate, card: drawDraftStageEl };
const ELEMENT_H = { plate: 174, card: 244 };
// The corner NFL Draft logo: hidden while an element carries it, unless asked for.
const cornerDraftOn = (bd) => (bd.thumbCorner != null ? bd.thumbCorner : !ELEMENT_DRAW[bd.thumbEl]);

function drawTitle(ctx, bd, { logo, cutout, draft, wd, shield }) {
  const g = ctx.createLinearGradient(0, 0, W * 0.7, H);
  g.addColorStop(0, BLUE);
  g.addColorStop(1, DEEP);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // The diagonal lines the other frames use (no school logo behind him).
  stripes(ctx, 0, 0, W, H);
  placeCutoutFx(ctx, cutout, { ...DEFAULT_THUMB_POS, ...(bd.thumbPos || {}) }, THUMB_H, thumbFx(bd));
  // The gold bar.
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 0, 26, H);
  const x = 80;
  const maxW = TEXT_W;
  // A soft shadow under the words, so they lift off the dots.
  const shadowed = (fn) => {
    ctx.save();
    ctx.shadowColor = "rgba(0,10,30,0.55)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    fn();
    ctx.restore();
  };
  // A piece drawn at its default place (box: x, y, h), then moved and
  // sized about its top-left corner; fn returns its drawn width. Its box
  // (where it ended up) is kept on the canvas for dragging.
  const boxes = {};
  const piece = (key, box, fn) => {
    const L = { dx: 0, dy: 0, s: 1, ...(bd.thumbLayout?.[key] || {}) };
    ctx.save();
    ctx.translate(box.x + L.dx, box.y + L.dy);
    ctx.scale(L.s, L.s);
    ctx.translate(-box.x, -box.y);
    const w = fn() || maxW;
    ctx.restore();
    boxes[key] = { x: box.x + L.dx, y: box.y + L.dy, w: w * L.s, h: box.h * L.s };
  };
  // (No Draft Breakdown badge on the thumbnail since 2026-11-26 — the NFL
  // Draft logo in the top-right corner stands in; the badge is the videos'
  // corner bug, its own download.)
  // Position and the school's logo (its dark-background version) — under
  // his name, or under the hook words.
  const info = (iy, ih) => piece("info", { x, y: iy, h: ih }, () => {
    let ix = x;
    if (logo) {
      const lw = Math.min((logo.width / logo.height) * ih, 400);
      shadowed(() => contain(ctx, logo, ix, iy, lw, ih));
      ix += lw + 30;
    }
    // A reaction: the NFL team's logo and where he went.
    const line = (reactionMode(bd) ? [bd.pos, bd.pick && `PICK ${bd.pick}`] : [bd.pos]).filter(Boolean).join(" · ").toUpperCase();
    if (line) {
      if (logo) { ctx.fillStyle = alpha("#ffffff", 0.35); ctx.fillRect(ix - 16, iy + 16, 5, ih - 32); ix += 14; }
      let fs = 78;
      ctx.font = heavy(fs);
      while (fs > 36 && ctx.measureText(line).width > maxW - (ix - x)) { fs -= 2; ctx.font = heavy(fs); }
      ctx.fillStyle = highlight();
      ctx.fillText(line, ix, iy + ih / 2 + fs * 0.36);
      ix += ctx.measureText(line).width;
    }
    return ix - x;
  });
  // The second element (bd.thumbEl), when there is one, in the info line's place.
  const el = ELEMENT_DRAW[bd.thumbEl];
  const under = (iy, ih) => {
    if (!el) { info(iy, ih); return; }
    const ey = iy + 10;
    piece("element", { x, y: ey, h: ELEMENT_H[bd.thumbEl] }, () => el(ctx, bd, x, ey, { logo, draft, shield }).w);
  };
  const hook = bd.thumbMode === "hook" ? hookLines(bd.thumbHook) : [];
  if (hook.length) {
    // The eyebrow: his name, gold.
    piece("eyebrow", { x, y: 60, h: 100 }, () => {
      let w = 0;
      shadowed(() => { ctx.fillStyle = highlight(); const s = heavyFit(ctx, fullName(bd) || "PLAYER NAME", x, 146, maxW, 96, 36); ctx.font = heavy(s); w = ctx.measureText(fullName(bd) || "PLAYER NAME").width; });
      return w;
    });
    // The words: one size for all, as big as the longest line and the room allow.
    const top = 180;
    const bottom = 700;
    let s = Math.min(250, Math.floor((bottom - top) / (hook.length * 0.96)));
    ctx.font = heavy(s);
    while (s > 60 && hook.some((l) => ctx.measureText(l).width > maxW)) { s -= 4; ctx.font = heavy(s); }
    const lh = s * 0.96;
    piece("hook", { x, y: top, h: hook.length * lh }, () => {
      ctx.font = heavy(s);
      const w = Math.max(...hook.map((l) => ctx.measureText(l).width));
      shadowed(() => {
        ctx.fillStyle = "#ffffff";
        ctx.font = heavy(s);
        hook.forEach((l, i) => ctx.fillText(l, x - s * 0.03, top + s * 0.76 + i * lh));
      });
      return w;
    });
    const iy = top + hook.length * lh + 26;
    const ih = 100;
    under(iy, ih);
  } else {
    // His name, big and tight: the last name right under the first (cap
    // heights, not font boxes, set the gap), a touch of negative tracking.
    const first = String(bd.first || "FIRST").toUpperCase();
    const last = String(bd.last || "LAST").toUpperCase();
    const CAP = 0.72;
    ctx.letterSpacing = "-3px";
    const sizeFor = (text, max, min) => { let s = max; ctx.font = heavy(s); while (s > min && ctx.measureText(text).width > maxW) { s -= 2; ctx.font = heavy(s); } return s; };
    const s1 = sizeFor(first, 180, 60);
    const s2 = sizeFor(last, 260, 80);
    ctx.letterSpacing = "0px";
    const top = 84;
    const b1 = top + CAP * s1;
    const b2 = b1 + 20 + CAP * s2;
    piece("name", { x, y: top, h: b2 - top }, () => {
      let w = 0;
      shadowed(() => {
        ctx.letterSpacing = "-3px";
        ctx.fillStyle = highlight();
        ctx.font = heavy(s1);
        ctx.fillText(first, x - 4, b1);
        w = ctx.measureText(first).width;
        ctx.fillStyle = "#ffffff";
        ctx.font = heavy(s2);
        ctx.fillText(last, x - 8, b2);
        w = Math.max(w, ctx.measureText(last).width);
        ctx.letterSpacing = "0px";
      });
      return w;
    });
    const iy = b2 + 34;
    const ih = 120;
    under(iy, ih);
  }
  // The class's NFL Draft logo, in the top-right corner (movable and sizable
  // like the words).
  if (draft && cornerDraftOn(bd)) {
    const dh = 230;
    const dw = Math.min((draft.width / draft.height) * dh, 380);
    const dx = W - 44 - dw;
    piece("draft", { x: dx, y: 40, h: dh }, () => { shadowed(() => contain(ctx, draft, dx, 40, dw, dh)); return dw; });
  }
  // We-Draft.com, anchored to the bottom-left corner (kept small — the
  // player and the words carry the thumbnail), close to the bottom edge.
  if (wd) {
    const lw = Math.round(TEXT_W * 0.6);
    const lh = (wd.height / wd.width) * lw;
    shadowed(() => ctx.drawImage(wd, x - 6, H - 14 - lh, lw, lh));
  }
  ctx.canvas.titleBoxes = boxes;
}

// ── Transfer portal ──
// The move as it stands: from his old school to his new one ("" while he's
// still in the portal).
const portalMode = (bd) => bd.mode === "portal";
const schoolLogo = (brand, dark) => (brand ? (dark ? brand.LogoDark || brand.Logo1 : brand.Logo1 || brand.LogoDark) : "") || "";
// The portal thumbnail (its own vibe — user, 2026-11-24): he's changing
// teams. The top-left corner is the old school — its colors, its logo —
// cut off by a diagonal in the new school's accent with the portal's arrows
// on it; everything else is the new school (the theme): its colors, its
// logo behind him. TRANSFER PORTAL BREAKDOWN, the name, the move, We-Draft.com.
// He's landed (user, 2026-11-27: the Graphics → Thumbnail "Transferred"
// look — utils/youtube/portalthumb.js — brought here so the two match):
// HIM on the left, his old school's logo big and faded into the top-left of
// the ground with a faint wash of its color down his side; a trail of
// chevrons runs right from it, behind him, into the new school's logo + name
// heading one column just right of him; his name under it (first name in the
// accent, LAST NAME white, a slanted bar exactly under it); We-Draft.com
// bottom right. Everything but his side is the new school (the theme).
// Pieces (bd.thumbLayout): oldLogo, school, name, wd — dragged on the
// preview, sized in the editor. He's placed by bd.portalThumbPos (his own
// key: a draft-style thumbPos put him on the right), flipped by bd.thumbFlip.
export const PORTAL_THUMB_POS = { x: 560, y: 1500, s: 1.45 }; // helmet near the top, legs off the bottom
const PT_X0 = 900;
const PT_RX = W - 72;
function drawPortalLanded(ctx, bd, { cutout, wd, portal, fromLogoDark, fromLogo, toLogoDark, toLogo }) {
  const boxes = {};
  // A piece drawn at its place, then moved and sized about its top-left corner.
  const piece = (key, box, fn) => {
    const L = { dx: 0, dy: 0, s: 1, ...(bd.thumbLayout?.[key] || {}) };
    ctx.save();
    ctx.translate(box.x + L.dx, box.y + L.dy);
    ctx.scale(L.s, L.s);
    ctx.translate(-box.x, -box.y);
    fn();
    ctx.restore();
    boxes[key] = { x: box.x + L.dx, y: box.y + L.dy, w: box.w * L.s, h: box.h * L.s };
  };
  const shadowed = (fn, blur = 16, oy = 6) => { ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = blur; ctx.shadowOffsetY = oy; fn(); ctx.restore(); };
  // The old school's color (the wash down his side).
  const c1 = bd.fromBrand?.Color1;
  const c2 = bd.fromBrand?.Color2;
  const fc = isHex(c1) ? `#${String(c1).trim().replace("#", "")}` : isHex(c2) ? `#${String(c2).trim().replace("#", "")}` : "#3a4556";

  // The ground: the new school, dark on his side (left).
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, darken(BLUE, 0.65));
  g.addColorStop(0.6, darken(BLUE, 0.25));
  g.addColorStop(1, BLUE);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Big faint arrowheads across it, all pointing to the new school.
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  for (let i = 0; i < 9; i += 1) {
    const x = i * 250 - 420;
    ctx.beginPath();
    ctx.moveTo(x, -60); ctx.lineTo(x + 60, -60); ctx.lineTo(x + 500, 540); ctx.lineTo(x + 60, 1140); ctx.lineTo(x, 1140); ctx.lineTo(x + 440, 540);
    ctx.closePath();
    ctx.fill();
  }
  const shade = ctx.createLinearGradient(0, 0, W, 0);
  shade.addColorStop(0, "rgba(0,0,0,0.55)");
  shade.addColorStop(0.55, "rgba(0,0,0,0.15)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  // His side: a faint wash of the old school's color, gone by mid-frame.
  const wash = ctx.createLinearGradient(0, 0, W, 0);
  wash.addColorStop(0, alpha(fc, 0.42));
  wash.addColorStop(0.3, alpha(fc, 0.2));
  wash.addColorStop(0.52, alpha(fc, 0));
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, W, H);

  // The old school's logo, big and faded into the top-left (behind him).
  const od = 380;
  const old = fromLogoDark || fromLogo;
  if (old) piece("oldLogo", { x: 24, y: 24, w: od, h: od }, () => contain(ctx, old, 24, 24, od, od, 0.22));
  const OL = { dx: 0, dy: 0, s: 1, ...(bd.thumbLayout?.oldLogo || {}) };

  // The new school heading the column: its logo, its name beside it.
  const lg = 160;
  const cy = lg / 2 + 44;
  const SL = { dx: 0, dy: 0, s: 1, ...(bd.thumbLayout?.school || {}) };
  const sx = PT_X0 + SL.dx;
  const scy = 44 + SL.dy + (lg * SL.s) / 2; // where the row's middle ends up
  // The trail: chevrons pointing right, from the old logo into the new one, brightening as they go.
  const tx0 = 24 + OL.dx + od * OL.s * 0.8;
  const tx1 = sx - 24;
  const th = lg * 0.56;
  if (tx1 - tx0 > 60) {
    const cw = th * 0.62;
    const n = Math.max(1, Math.floor((tx1 - tx0) / cw));
    shadowed(() => {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = th * 0.13;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 0; i < n; i += 1) {
        const x = tx0 + i * cw;
        ctx.globalAlpha = 0.25 + (i / Math.max(1, n - 1)) * 0.75;
        ctx.beginPath();
        ctx.moveTo(x + cw * 0.2, scy - th / 2);
        ctx.lineTo(x + cw * 0.78, scy);
        ctx.lineTo(x + cw * 0.2, scy + th / 2);
        ctx.stroke();
      }
    });
  }

  // Him, big on the left (legs off the bottom), over the trail, under the words.
  const pos = { ...PORTAL_THUMB_POS, ...(bd.portalThumbPos || {}) };
  ctx.save();
  if (bd.thumbFlip) { ctx.translate(pos.x, 0); ctx.scale(-1, 1); ctx.translate(-pos.x, 0); }
  placeCutoutFx(ctx, cutout, pos, THUMB_H, thumbFx(bd));
  ctx.restore();

  // The new school's row.
  // Not landed yet: TRANSFER PORTAL (and the portal mark for the logo), same spot.
  const name = String(bd.toSchool || "TRANSFER PORTAL").toUpperCase();
  ctx.letterSpacing = "2px";
  const hx = PT_X0 + lg + 34;
  const hw = Math.max(200, PT_RX - hx);
  const fitSize = (t) => { let s = 170; ctx.font = disp(s); while (s > 30 && ctx.measureText(t).width > hw) { s -= 2; ctx.font = disp(s); } return s; };
  const sizeOf = (ls) => Math.min(...ls.map(fitSize), lg / (0.86 + 0.88 * (ls.length - 1)));
  let hl = name ? [name] : [];
  // A long one-line name goes on two lines when that's bigger (FLORIDA / STATE).
  if (hl.length === 1 && name.includes(" ")) {
    const w = name.split(" ");
    let best = null;
    for (let i = 1; i < w.length; i += 1) {
      const two = [w.slice(0, i).join(" "), w.slice(i).join(" ")];
      const z = sizeOf(two);
      if (!best || z > best.z) best = { two, z };
    }
    if (best && best.z > sizeOf(hl) * 1.15) hl = best.two;
  }
  const hs = hl.length ? sizeOf(hl) : 0;
  const step = hs * 0.88;
  const hh = hl.length ? hs * 0.86 + step * (hl.length - 1) : 0;
  const htop = cy - hh / 2;
  ctx.font = disp(hs);
  const hwid = hl.length ? Math.max(...hl.map((t) => ctx.measureText(t).width)) : 0;
  piece("school", { x: PT_X0, y: 44, w: hx + hwid - PT_X0, h: Math.max(lg, hh) }, () => {
    const nl = bd.toSchool ? toLogoDark || toLogo : portal;
    if (nl) shadowed(() => contain(ctx, nl, PT_X0, cy - lg / 2, lg, lg));
    shadowed(() => {
      ctx.fillStyle = "#ffffff";
      ctx.font = disp(hs);
      ctx.letterSpacing = "2px";
      hl.forEach((t, i) => ctx.fillText(t, hx, htop + hs * 0.82 + i * step));
    });
  });
  ctx.letterSpacing = "0px";

  // His name, right under it in the same column.
  const rowEnd = 44 + Math.max(lg, hh);
  const first = String(bd.first || "FIRST").toUpperCase().trim();
  const last = String(bd.last || "LAST").toUpperCase().trim();
  const NW = PT_RX - PT_X0;
  ctx.letterSpacing = "3px";
  const fitN = (t, max) => { let s = max; ctx.font = disp(s); while (s > 40 && ctx.measureText(t).width > NW) { s -= 2; ctx.font = disp(s); } return s; };
  const fs = fitN(first, 170);
  const ls = fitN(last, 250);
  ctx.font = disp(fs);
  const fw = ctx.measureText(first).width;
  ctx.font = disp(ls);
  const lw0 = ctx.measureText(last).width;
  ctx.letterSpacing = "0px";
  const BAR = 34;
  const ny = rowEnd + 70;
  const lTop = ny + fs * 0.9 + 2;
  const nh = fs * 0.9 + 2 + ls * 0.86 + 22 + BAR;
  piece("name", { x: PT_X0, y: ny, w: Math.max(fw, lw0), h: nh }, () => {
    shadowed(() => {
      ctx.letterSpacing = "3px";
      ctx.fillStyle = GOLD;
      ctx.font = disp(fs);
      ctx.fillText(first, PT_X0, ny + fs * 0.82);
      ctx.fillStyle = "#ffffff";
      ctx.font = disp(ls);
      ctx.fillText(last, PT_X0, lTop + ls * 0.82);
      ctx.letterSpacing = "0px";
      // Slanted, exactly under his last name.
      const yb = lTop + ls * 0.86 + 22;
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.moveTo(PT_X0 + BAR * 0.6, yb); ctx.lineTo(PT_X0 + lw0, yb); ctx.lineTo(PT_X0 + lw0 - BAR * 0.6, yb + BAR); ctx.lineTo(PT_X0, yb + BAR);
      ctx.closePath();
      ctx.fill();
    });
  });

  // We-Draft.com, bottom right (clear of his legs).
  if (wd) {
    const lw = 440;
    const lh = (wd.height / wd.width) * lw;
    const lx = PT_RX - lw;
    const ly = H - 44 - lh;
    piece("wd", { x: lx, y: ly, w: lw, h: lh }, () => shadowed(() => ctx.drawImage(wd, lx, ly, lw, lh)));
  }
  ctx.canvas.titleBoxes = boxes;
}

// ── Portal thumbnail styles (user, 2026-12-02: "the current one is ok, but
// want to see other ideas" — excitement around the move, nothing too busy).
// bd.portalThumbStyle picks the look; "landed" (drawPortalLanded) is the
// default. Each style's pieces are dragged / sized under their own keys in
// bd.thumbLayout ("split.name" …) and he's placed per style
// (bd.portalThumbPosBy[style]; Landed keeps bd.portalThumbPos), so trying
// one never moves another.
export const PT_STYLES = [
  { key: "landed", label: "Landed", tip: "Him on the left, his old logo faded behind him, a chevron trail into the new school", pos: PORTAL_THUMB_POS, pieces: ["name", "school", "oldLogo", "wd"] },
  { key: "transfer", label: "Transfer", tip: "Split down a gold seam, a curved arrow into the new logo, a TRANSFER ribbon, his name big in italic over the new school", pos: { x: 470, y: 1500, s: 1.45 }, pieces: ["transfer.name", "transfer.newLogo", "transfer.arrow", "transfer.oldLogo", "transfer.wd"] },
  { key: "split", label: "Split", tip: "The old school's color on the left, a glowing seam, him stepping across it", pos: { x: 700, y: 1500, s: 1.45 }, pieces: ["split.school", "split.name", "split.wd"] },
  { key: "swap", label: "Logo swap", tip: "Old logo (gray) → arrow → new logo, big — reads at any size", pos: { x: 480, y: 1500, s: 1.45 }, pieces: ["swap.swap", "swap.name", "swap.wd"] },
  { key: "headline", label: "Headline", tip: "The new school's name huge across the frame, him in front of it", pos: { x: 1010, y: 1440, s: 1.42 }, pieces: ["headline.from", "headline.school", "headline.name", "headline.wd"] },
  { key: "motion", label: "On the move", tip: "Him moving right, a trail of himself in the old school's color behind him", pos: { x: 800, y: 1500, s: 1.45 }, pieces: ["motion.school", "motion.name", "motion.wd"] },
  { key: "portal", label: "Portal", tip: "Him stepping out of a glowing portal, the old school on the other side", pos: { x: 600, y: 1500, s: 1.45 }, pieces: ["portal.school", "portal.name", "portal.wd"] },
];
export const ptStyleOf = (bd) => PT_STYLES.find((s) => s.key === bd?.portalThumbStyle) || PT_STYLES[0];
// Where he is on the style's thumbnail.
export const ptPosOf = (bd) => {
  const st = ptStyleOf(bd);
  return st.key === "landed" ? { ...PORTAL_THUMB_POS, ...(bd.portalThumbPos || {}) } : { ...st.pos, ...(bd.portalThumbPosBy?.[st.key] || {}) };
};
// The old school's color (its first, else second, else a slate).
const ptFromColor = (bd) => {
  const c1 = bd.fromBrand?.Color1;
  const c2 = bd.fromBrand?.Color2;
  return isHex(c1) ? `#${String(c1).trim().replace("#", "")}` : isHex(c2) ? `#${String(c2).trim().replace("#", "")}` : "#3a4556";
};
function ptKit(ctx, bd, prefix) {
  const boxes = {};
  const lay = (k) => ({ dx: 0, dy: 0, s: 1, ...(bd.thumbLayout?.[`${prefix}.${k}`] || {}) });
  const piece = (k, box, fn) => {
    const L = lay(k);
    ctx.save();
    ctx.translate(box.x + L.dx, box.y + L.dy);
    ctx.scale(L.s, L.s);
    ctx.translate(-box.x, -box.y);
    fn();
    ctx.restore();
    boxes[`${prefix}.${k}`] = { x: box.x + L.dx, y: box.y + L.dy, w: box.w * L.s, h: box.h * L.s };
  };
  const shadowed = (fn, blur = 16, oy = 6) => { ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = blur; ctx.shadowOffsetY = oy; fn(); ctx.restore(); };
  return { boxes, piece, shadowed, lay };
}
// The new school's ground (as Landed's): dark on the left, its color on the right.
function ptGround(ctx, k = 0.25) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, darken(BLUE, 0.65));
  g.addColorStop(0.6, darken(BLUE, k));
  g.addColorStop(1, BLUE);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}
function ptHim(ctx, bd, cutout, pos) {
  ctx.save();
  if (bd.thumbFlip) { ctx.translate(pos.x, 0); ctx.scale(-1, 1); ctx.translate(-pos.x, 0); }
  placeCutoutFx(ctx, cutout, pos, THUMB_H, thumbFx(bd));
  ctx.restore();
}
// His name: first in the accent over LAST in white, a slanted bar under it.
const PT_BAR = 30;
function ptNameLayout(ctx, bd, maxW, fMax, lMax) {
  const first = String(bd.first || "FIRST").toUpperCase().trim();
  const last = String(bd.last || "LAST").toUpperCase().trim();
  ctx.letterSpacing = "3px";
  const fitN = (t, max) => { let s = max; ctx.font = disp(s); while (s > 36 && ctx.measureText(t).width > maxW) { s -= 2; ctx.font = disp(s); } return s; };
  const fs = fitN(first, fMax);
  const ls = fitN(last, lMax);
  ctx.font = disp(fs);
  const fw = ctx.measureText(first).width;
  ctx.font = disp(ls);
  const lw = ctx.measureText(last).width;
  ctx.letterSpacing = "0px";
  return { first, last, fs, ls, fw, lw, w: Math.max(fw, lw), h: fs * 0.9 + 2 + ls * 0.86 + 20 + PT_BAR };
}
function ptNameDraw(ctx, L, x, y, center = false) {
  const ox = (lineW) => (center ? x + (L.w - lineW) / 2 : x);
  const lTop = y + L.fs * 0.9 + 2;
  ctx.letterSpacing = "3px";
  ctx.fillStyle = GOLD;
  ctx.font = disp(L.fs);
  ctx.fillText(L.first, ox(L.fw), y + L.fs * 0.82);
  ctx.fillStyle = "#ffffff";
  ctx.font = disp(L.ls);
  ctx.fillText(L.last, ox(L.lw), lTop + L.ls * 0.82);
  ctx.letterSpacing = "0px";
  const yb = lTop + L.ls * 0.86 + 20;
  const bx = ox(L.lw);
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(bx + PT_BAR * 0.6, yb); ctx.lineTo(bx + L.lw, yb); ctx.lineTo(bx + L.lw - PT_BAR * 0.6, yb + PT_BAR); ctx.lineTo(bx, yb + PT_BAR);
  ctx.closePath();
  ctx.fill();
}
// The school's name on one line or two, whichever is bigger, fit to w × h. → { lines, size }
function ptSchoolLines(ctx, name, w, h, max = 170) {
  const fitSize = (t) => { let s = max; ctx.font = disp(s); while (s > 30 && ctx.measureText(t).width > w) { s -= 2; ctx.font = disp(s); } return s; };
  const sizeOf = (ls) => Math.min(...ls.map(fitSize), h / (0.86 + 0.88 * (ls.length - 1)));
  let lines = [name];
  if (name.includes(" ")) {
    const ws = name.split(" ");
    let best = null;
    for (let i = 1; i < ws.length; i += 1) {
      const two = [ws.slice(0, i).join(" "), ws.slice(i).join(" ")];
      const z = sizeOf(two);
      if (!best || z > best.z) best = { two, z };
    }
    if (best && best.z > sizeOf(lines) * 1.15) lines = best.two;
  }
  return { lines, size: sizeOf(lines) };
}
// The right-hand column (Split, On the move, Portal): the new school's logo
// and name heading it, his name under it, We-Draft.com bottom right.
function ptColumn(ctx, kit, bd, x0, { newLogo, wd }) {
  const x1 = W - 72;
  const lg = 150;
  const top = 50;
  const cy = top + lg / 2;
  const name = String(bd.toSchool || "TRANSFER PORTAL").toUpperCase();
  const hx = x0 + lg + 30;
  ctx.letterSpacing = "2px";
  const { lines, size } = ptSchoolLines(ctx, name, Math.max(200, x1 - hx), lg);
  const step = size * 0.88;
  const hh = size * 0.86 + step * (lines.length - 1);
  ctx.font = disp(size);
  const hw = Math.max(...lines.map((t) => ctx.measureText(t).width));
  ctx.letterSpacing = "0px";
  kit.piece("school", { x: x0, y: top, w: hx + hw - x0, h: Math.max(lg, hh) }, () => {
    if (newLogo) kit.shadowed(() => contain(ctx, newLogo, x0, cy - lg / 2, lg, lg));
    kit.shadowed(() => {
      ctx.fillStyle = "#ffffff";
      ctx.font = disp(size);
      ctx.letterSpacing = "2px";
      lines.forEach((t, i) => ctx.fillText(t, hx, cy - hh / 2 + size * 0.82 + i * step));
      ctx.letterSpacing = "0px";
    });
  });
  const L = ptNameLayout(ctx, bd, x1 - x0, 160, 240);
  const ny = top + Math.max(lg, hh) + 70;
  kit.piece("name", { x: x0, y: ny, w: L.w, h: L.h }, () => kit.shadowed(() => ptNameDraw(ctx, L, x0, ny)));
  ptWd(ctx, kit, wd, x1);
}
function ptWd(ctx, kit, wd, x1, lw = 420) {
  if (!wd) return;
  const lh = (wd.height / wd.width) * lw;
  const lx = x1 - lw;
  const ly = H - 44 - lh;
  kit.piece("wd", { x: lx, y: ly, w: lw, h: lh }, () => kit.shadowed(() => ctx.drawImage(wd, lx, ly, lw, lh)));
}

// Split: the old school's side cut off by a glowing diagonal seam; he's
// stepping across it into the new school.
function drawPortalSplit(ctx, bd, img, newLogo, oldLogo) {
  const kit = ptKit(ctx, bd, "split");
  const fc = ptFromColor(bd);
  const pos = ptPosOf(bd);
  ptGround(ctx);
  // The seam runs through him: top a little right of him, bottom a little left.
  const sx0 = pos.x + 170;
  const sx1 = pos.x - 130;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-10, -10); ctx.lineTo(sx0, -10); ctx.lineTo(sx1, H + 10); ctx.lineTo(-10, H + 10);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, darken(fc, 0.25));
  g.addColorStop(1, darken(fc, 0.65));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.clip();
  if (oldLogo) {
    ctx.save();
    ctx.filter = "grayscale(0.6)";
    contain(ctx, oldLogo, 30, 60, Math.max(200, sx1 - 10), 520, 0.28);
    ctx.restore();
  }
  ctx.restore();
  // The seam, glowing in the new school's accent.
  ctx.save();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 14;
  ctx.shadowColor = GOLD;
  [50, 18].forEach((b) => { ctx.shadowBlur = b; ctx.beginPath(); ctx.moveTo(sx0, -20); ctx.lineTo(sx1, H + 20); ctx.stroke(); });
  ctx.restore();
  ptHim(ctx, bd, img.cutout, pos);
  ptColumn(ctx, kit, bd, 1040, { newLogo, wd: img.wd });
  return kit.boxes;
}

// Logo swap: old logo (gray, small) → a big arrow → the new logo, huge and
// glowing, over his name. The move in one glance, even tiny on a phone.
function drawPortalSwap(ctx, bd, img, newLogo, oldLogo) {
  const kit = ptKit(ctx, bd, "swap");
  const fc = ptFromColor(bd);
  const pos = ptPosOf(bd);
  ptGround(ctx);
  // A faint wash of the old school down his side.
  const wash = ctx.createLinearGradient(0, 0, W, 0);
  wash.addColorStop(0, alpha(fc, 0.38));
  wash.addColorStop(0.4, alpha(fc, 0));
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, W, H);
  ptHim(ctx, bd, img.cutout, pos);
  const x0 = 950;
  const x1 = W - 60;
  const cy = 250;
  const ob = 210;
  const nb = 400;
  const ax0 = x0 + ob + 30;
  const nx = x1 - nb;
  kit.piece("swap", { x: x0, y: cy - nb / 2, w: x1 - x0, h: nb }, () => {
    if (oldLogo) {
      ctx.save();
      ctx.filter = "grayscale(1)";
      contain(ctx, oldLogo, x0, cy - ob / 2, ob, ob, 0.55);
      ctx.restore();
    }
    // The arrow: a short shaft, a big head.
    const ax1 = nx - 20;
    const hw = 70;
    kit.shadowed(() => {
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.moveTo(ax0, cy - 20); ctx.lineTo(ax1 - hw, cy - 20); ctx.lineTo(ax1 - hw, cy - 62); ctx.lineTo(ax1, cy);
      ctx.lineTo(ax1 - hw, cy + 62); ctx.lineTo(ax1 - hw, cy + 20); ctx.lineTo(ax0, cy + 20);
      ctx.closePath();
      ctx.fill();
    });
    // The new logo, glowing.
    const rg = ctx.createRadialGradient(nx + nb / 2, cy, 0, nx + nb / 2, cy, nb * 0.62);
    rg.addColorStop(0, alpha(GOLD, 0.45));
    rg.addColorStop(1, alpha(GOLD, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(nx - nb * 0.2, cy - nb * 0.7, nb * 1.4, nb * 1.4);
    if (newLogo) kit.shadowed(() => contain(ctx, newLogo, nx, cy - nb / 2, nb, nb), 24, 8);
  });
  const L = ptNameLayout(ctx, bd, x1 - x0, 150, 230);
  const ny = cy + nb / 2 + 50;
  const nxC = x0 + (x1 - x0 - L.w) / 2;
  kit.piece("name", { x: nxC, y: ny, w: L.w, h: L.h }, () => kit.shadowed(() => ptNameDraw(ctx, L, nxC, ny, true)));
  ptWd(ctx, kit, img.wd, x1, 360);
  return kit.boxes;
}

// Headline: the new school's name huge across the frame — he stands in
// front of it — "FROM MEMPHIS" over it, his name bottom left.
function drawPortalHeadline(ctx, bd, img, newLogo, oldLogo) {
  const kit = ptKit(ctx, bd, "headline");
  const pos = ptPosOf(bd);
  ptGround(ctx, 0.35);
  const spot = ctx.createRadialGradient(pos.x, 480, 0, pos.x, 480, 900);
  spot.addColorStop(0, "rgba(255,255,255,0.16)");
  spot.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, W, H);
  // FROM MEMPHIS (its logo first), top center.
  const from = `FROM ${String(bd.fromSchool || "THE PORTAL").toUpperCase()}`;
  const fsz = 70;
  const lg = 92;
  ctx.font = disp(fsz);
  ctx.letterSpacing = "4px";
  const tw = ctx.measureText(from).width;
  ctx.letterSpacing = "0px";
  const fw = (oldLogo ? lg + 18 : 0) + tw;
  const fx = (W - fw) / 2;
  const fy = 44;
  kit.piece("from", { x: fx, y: fy, w: fw, h: lg }, () => kit.shadowed(() => {
    if (oldLogo) contain(ctx, oldLogo, fx, fy, lg, lg);
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = disp(fsz);
    ctx.letterSpacing = "4px";
    ctx.fillText(from, fx + (oldLogo ? lg + 18 : 0), fy + lg / 2 + fsz * 0.34);
    ctx.letterSpacing = "0px";
  }));
  // The new school, as big as the frame allows (one line, or two if bigger).
  const name = String(bd.toSchool || "TRANSFER PORTAL").toUpperCase();
  ctx.letterSpacing = "6px";
  const { lines, size } = ptSchoolLines(ctx, name, W - 120, 560, 420);
  const step = size * 0.9;
  const hh = size * 0.86 + step * (lines.length - 1);
  const top = 170;
  ctx.font = disp(size);
  const hw = Math.max(...lines.map((t) => ctx.measureText(t).width));
  ctx.letterSpacing = "0px";
  kit.piece("school", { x: (W - hw) / 2, y: top, w: hw, h: hh }, () => kit.shadowed(() => {
    ctx.fillStyle = GOLD;
    ctx.font = disp(size);
    ctx.letterSpacing = "6px";
    ctx.textAlign = "center";
    lines.forEach((t, i) => ctx.fillText(t, W / 2, top + size * 0.82 + i * step));
    ctx.textAlign = "left";
    ctx.letterSpacing = "0px";
  }, 30, 10));
  ptHim(ctx, bd, img.cutout, pos);
  // The new logo, bottom right above We-Draft.com; his name bottom left.
  if (newLogo) kit.shadowed(() => contain(ctx, newLogo, W - 72 - 190, H - 44 - 90 - 210, 190, 190));
  const L = ptNameLayout(ctx, bd, 560, 120, 190);
  const nx = 64;
  const ny = H - 50 - L.h;
  kit.piece("name", { x: nx, y: ny, w: L.w, h: L.h }, () => kit.shadowed(() => ptNameDraw(ctx, L, nx, ny), 24, 8));
  ptWd(ctx, kit, img.wd, W - 72, 380);
  return kit.boxes;
}

// On the move: him heading right, a trail of himself in the old school's
// color fading out behind him, speed lines on the left.
function drawPortalMotion(ctx, bd, img, newLogo, oldLogo) {
  const kit = ptKit(ctx, bd, "motion");
  const fc = ptFromColor(bd);
  const pos = ptPosOf(bd);
  ptGround(ctx);
  const wash = ctx.createLinearGradient(0, 0, W, 0);
  wash.addColorStop(0, alpha(fc, 0.5));
  wash.addColorStop(0.3, alpha(fc, 0.2));
  wash.addColorStop(0.5, alpha(fc, 0));
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, W, H);
  if (oldLogo) contain(ctx, oldLogo, 24, 24, 300, 300, 0.2);
  // Speed lines.
  ctx.save();
  ctx.lineCap = "round";
  [[150, 6, 0.16], [260, 3, 0.1], [380, 8, 0.12], [520, 4, 0.16], [640, 10, 0.1], [760, 3, 0.14], [880, 6, 0.12], [980, 4, 0.1]].forEach(([y, w, a], i) => {
    ctx.strokeStyle = `rgba(255,255,255,${a})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(-10 + (i % 3) * 60, y);
    ctx.lineTo(pos.x - 160 - (i % 4) * 70, y);
    ctx.stroke();
  });
  ctx.restore();
  // The trail: him, solid in the old school's color, stepping back and fading.
  if (img.cutout) {
    const h = THUMB_H * (pos.s || 1);
    const w = (img.cutout.width / img.cutout.height) * h;
    const sil = silhouette(img.cutout, w, h, fc, 8);
    const lit = silhouette(img.cutout, w, h, "#ffffff", 8);
    [[-480, 0.14], [-320, 0.26], [-160, 0.42]].forEach(([dx, a]) => {
      ctx.save();
      if (bd.thumbFlip) { ctx.translate(pos.x + dx, 0); ctx.scale(-1, 1); ctx.translate(-(pos.x + dx), 0); }
      ctx.globalAlpha = a;
      ctx.drawImage(sil, pos.x + dx - w / 2 - 8, pos.y - h - 8);
      ctx.globalAlpha = a * 0.25;
      ctx.drawImage(lit, pos.x + dx - w / 2 - 8, pos.y - h - 8);
      ctx.restore();
    });
  }
  ptHim(ctx, bd, img.cutout, pos);
  ptColumn(ctx, kit, bd, 1120, { newLogo, wd: img.wd });
  return kit.boxes;
}

// Portal: a glowing ring behind him in the new school's accent — the old
// school (its color, its logo) on the other side — and he's stepping out.
function drawPortalRing(ctx, bd, img, newLogo, oldLogo) {
  const kit = ptKit(ctx, bd, "portal");
  const fc = ptFromColor(bd);
  const pos = ptPosOf(bd);
  ptGround(ctx, 0.4);
  const cx = pos.x;
  const cy = 520;
  const rx = 330 * Math.min(1.4, Math.max(0.7, pos.s / 1.45));
  const ry = 480 * Math.min(1.4, Math.max(0.7, pos.s / 1.45));
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, ry);
  rg.addColorStop(0, alpha(fc, 0.95));
  rg.addColorStop(0.7, alpha(darken(fc, 0.4), 0.9));
  rg.addColorStop(1, alpha(darken(fc, 0.7), 0.85));
  ctx.fillStyle = rg;
  ctx.fill();
  ctx.clip();
  if (oldLogo) contain(ctx, oldLogo, cx - rx * 0.8, cy - ry * 0.75, rx * 1.6, rx * 1.6, 0.3);
  ctx.restore();
  // The ring: glowing accent, a thin white edge inside it.
  ctx.save();
  ctx.strokeStyle = GOLD;
  ctx.shadowColor = GOLD;
  ctx.lineWidth = 22;
  [70, 30].forEach((b) => { ctx.shadowBlur = b; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke(); });
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(cx, cy, rx - 22, ry - 22, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ptHim(ctx, bd, img.cutout, pos);
  ptColumn(ctx, kit, bd, 1080, { newLogo, wd: img.wd });
  return kit.boxes;
}

// Transfer (user, 2026-12-02 — their mock): the old school's side (its color,
// diagonal stripes, its logo big top-left) cut off by a diagonal gold-edged
// seam; him on it. A curved gold arrow runs from him to the new school's
// logo, big, top right, a gold TRANSFER ribbon under the arrow; his name in
// heavy italic (first in gold, LAST in white, huge), a gold rule, the new
// school under it; We-Draft.com bottom right.
const heavyI = (s) => `italic 900 ${s}px ${HEAVY}`;
function ptStripes(ctx, x0, x1, a) {
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${a})`;
  ctx.lineWidth = 26;
  for (let x = x0 - H * 2; x < x1 + H; x += 110) {
    ctx.beginPath();
    // Carried on up past the top (the portal open draws it smaller, anchored bottom left).
    ctx.moveTo(x, H + 20);
    ctx.lineTo(x + (H + 620) * 0.75, -600);
    ctx.stroke();
  }
  ctx.restore();
}
// s: seconds into the portal open's hype (drawPortalOpen) — the pieces build
// in one after another; undefined is the thumbnail, all of it at once.
function drawPortalTransfer(ctx, bd, img, newLogo, oldLogo, s) {
  const kit = ptKit(ctx, bd, "transfer");
  const fc = ptFromColor(bd);
  const pos = ptPosOf(bd);
  const T = (a, b) => (s == null ? 1 : ease(clamp01((s - a) / (b - a))));
  // A slam: drawn from big down to its size, landing at `at`.
  const slamIn = (at, cx, cy, fn) => {
    if (s == null) { fn(); return; }
    const p = clamp01((s - (at - 0.22)) / 0.22);
    if (p <= 0) return;
    const k = (2.2 + (1 - 2.2) * ease(p)) * (p >= 1 ? 1 + 0.05 * Math.max(0, 1 - (s - at) / 0.18) : 1);
    ctx.save();
    ctx.globalAlpha *= clamp01(p * 1.6);
    ctx.translate(cx, cy);
    ctx.scale(k, k);
    ctx.translate(-cx, -cy);
    fn();
    ctx.restore();
  };
  // The new school's side.
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, darken(BLUE, 0.35));
  g.addColorStop(1, darken(BLUE, 0.1));
  ctx.fillStyle = g;
  ctx.fillRect(0, -600, W * 1.3, H + 600);
  ptStripes(ctx, 0, W * 1.3, 0.035);
  // The old school's side, cut off by the seam (sliding in from the left in the open).
  const sx0 = 1000;
  const sx1 = 860;
  const so = -1100 * (1 - T(0, 0.4));
  ctx.save();
  ctx.translate(so, 0);
  ctx.beginPath();
  const sxTop = sx0 + ((sx0 - sx1) * 600) / H; // the seam carried on up to y = -600
  ctx.moveTo(-1200, -600); ctx.lineTo(sxTop, -600); ctx.lineTo(sx1, H + 10); ctx.lineTo(-1200, H + 10);
  ctx.closePath();
  const og = ctx.createLinearGradient(0, 0, 0, H);
  og.addColorStop(0, darken(fc, 0.3));
  og.addColorStop(1, darken(fc, 0.6));
  ctx.fillStyle = og;
  ctx.fill();
  ctx.clip();
  ptStripes(ctx, -1200, sx0, 0.04);
  ctx.restore();
  if (oldLogo) {
    kit.piece("oldLogo", { x: 10, y: 40, w: 380, h: 380 }, () => contain(ctx, oldLogo, 10, 40, 380, 380, 0.6 * T(0.45, 0.85)));
  }
  // The seam's gold edge.
  ctx.save();
  ctx.translate(so, 0);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 8;
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 20;
  ctx.beginPath(); ctx.moveTo(sxTop, -600); ctx.lineTo(sx1, H + 20); ctx.stroke();
  ctx.restore();

  animIn(ctx, T(0.15, 0.6), -520, 0, () => ptHim(ctx, bd, img.cutout, pos));

  // The arrow (from him, arcing up into the new logo) and the TRANSFER ribbon under it.
  const ax0 = 820;
  const ay0 = 300;
  const ax1 = 1185;
  const ay1 = 215;
  const qx = 930;
  const qy = 110;
  kit.piece("arrow", { x: ax0, y: qy, w: 1310 - ax0, h: 410 - qy }, () => {
    const draw = T(0.7, 1.05);
    if (draw > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(ax0 - 40, 0, (ax1 - ax0 + 120) * draw, 420);
      ctx.clip();
      kit.shadowed(() => {
        const ag = ctx.createLinearGradient(ax0, 0, ax1, 0);
        ag.addColorStop(0, alpha(GOLD, 0));
        ag.addColorStop(0.35, alpha(GOLD, 0.9));
        ag.addColorStop(1, GOLD);
        ctx.strokeStyle = ag;
        ctx.lineCap = "round";
        ctx.lineWidth = 30;
        // Stop the line short of the head.
        const t = 0.88;
        const ex = (1 - t) ** 2 * ax0 + 2 * (1 - t) * t * qx + t * t * ax1;
        const ey = (1 - t) ** 2 * ay0 + 2 * (1 - t) * t * qy + t * t * ay1;
        const mx = (1 - t) * ax0 + t * qx;
        const my = (1 - t) * ay0 + t * qy;
        ctx.beginPath();
        ctx.moveTo(ax0, ay0);
        ctx.quadraticCurveTo(mx, my, ex, ey);
        ctx.stroke();
        // The head, along the curve's end.
        const ang = Math.atan2(ay1 - qy, ax1 - qx);
        const hl = 80;
        const hw = 62;
        ctx.fillStyle = GOLD;
        ctx.save();
        ctx.translate(ax1, ay1);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(-hl, -hw); ctx.lineTo(-hl * 0.78, 0); ctx.lineTo(-hl, hw);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }, 14, 5);
      ctx.restore();
    }
    // TRANSFER, on a slanted gold ribbon.
    const rx = 950;
    const ry = 318;
    const rw = 350;
    const rh = 82;
    slamIn(1.4, rx + rw / 2, ry + rh / 2, () => ptRibbon(ctx, kit, rx, ry, rw, rh, 60));
  });

  // The new school's logo, big, top right.
  const lb = 380;
  const lx = 1330;
  const ly = 16;
  if (newLogo) kit.piece("newLogo", { x: lx, y: ly, w: lb, h: lb }, () => slamIn(1.12, lx + lb / 2, ly + lb / 2, () => kit.shadowed(() => contain(ctx, newLogo, lx, ly, lb, lb), 26, 10)));

  // His name, the rule, the school.
  const cx = 1420;
  const maxW = 880;
  const first = String(bd.first || "FIRST").toUpperCase().trim();
  const last = String(bd.last || "LAST").toUpperCase().trim();
  const school = String(bd.toSchool || "TRANSFER PORTAL").toUpperCase();
  const fitS = (t, max, f) => { let z = max; ctx.font = f(z); while (z > 30 && ctx.measureText(t).width > maxW) { z -= 2; ctx.font = f(z); } return z; };
  const fs = fitS(first, 150, heavyI);
  const ls = fitS(last, 250, heavyI);
  const ss = fitS(school, 104, heavyI);
  const top = 462;
  const fy = top + fs * 0.74;
  const ly2 = fy + 18 + ls * 0.74;
  const ry2 = ly2 + 34;
  const sy = ry2 + 26 + ss * 0.74;
  ctx.font = heavyI(ls);
  const lw = Math.min(maxW, ctx.measureText(last).width);
  kit.piece("name", { x: cx - maxW / 2, y: top, w: maxW, h: sy + 20 - top }, () => {
    ctx.textAlign = "center";
    slamIn(1.62, cx, fy - fs * 0.37, () => kit.shadowed(() => {
      const gg = ctx.createLinearGradient(0, fy - fs * 0.74, 0, fy);
      gg.addColorStop(0, "#ffffff");
      gg.addColorStop(0.3, GOLD);
      gg.addColorStop(1, darken(GOLD, 0.15));
      ctx.fillStyle = gg;
      ctx.font = heavyI(fs);
      ctx.fillText(first, cx, fy);
    }, 22, 8));
    slamIn(1.84, cx, ly2 - ls * 0.37, () => kit.shadowed(() => {
      ctx.fillStyle = "#ffffff";
      ctx.font = heavyI(ls);
      ctx.fillText(last, cx, ly2);
    }, 22, 8));
    const rp = T(2.0, 2.3);
    kit.shadowed(() => {
      ctx.fillStyle = GOLD;
      ctx.fillRect(cx - (lw / 2 + 20) * rp, ry2, (lw + 40) * rp, 9);
    });
    animIn(ctx, T(2.1, 2.4), 0, 30, () => kit.shadowed(() => {
      ctx.fillStyle = "#ffffff";
      ctx.font = heavyI(ss);
      ctx.fillText(school, cx, sy);
    }));
    ctx.textAlign = "left";
  });
  ctx.save();
  ctx.globalAlpha *= T(2.2, 2.5);
  ptWd(ctx, kit, img.wd, W - 60, 400);
  ctx.restore();
  return kit.boxes;
}
// The slanted gold TRANSFER ribbon (the thumbnail's, the open's name bar).
function ptRibbon(ctx, kit, rx, ry, rw, rh, size, text = "TRANSFER") {
  const sk = rh * 0.27;
  kit.shadowed(() => {
    const rg = ctx.createLinearGradient(rx, ry, rx, ry + rh);
    rg.addColorStop(0, "#ffffff");
    rg.addColorStop(0.25, GOLD);
    rg.addColorStop(1, darken(GOLD, 0.2));
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(rx + sk, ry); ctx.lineTo(rx + rw, ry); ctx.lineTo(rx + rw - sk, ry + rh); ctx.lineTo(rx, ry + rh);
    ctx.closePath();
    ctx.fill();
  }, 12, 4);
  ctx.fillStyle = darken(BLUE, 0.35);
  fit(ctx, text, rx + rw / 2, ry + rh / 2 + size * 0.35, rw - rh, size, 14, "center", heavyI);
  ctx.textAlign = "left";
}

// ── The portal open (user, 2026-12-02: "change the intro so it is full screen
// highlights with a graphic overlay the way game reviews works but use its
// own transfer theme … transition into the background animated well") ──
// Over his full-screen highlights (VID_INTRO), PORTAL_OPEN_S long:
//   1. the hype: the Transfer thumbnail building itself (old school slides
//      in, he does, the arrow draws, the new logo, the ribbon, his name slam
//      in — done by ~2.5 s), held (user: "the graphic can hang a bit longer
//      before fading into film"), then dissolved into the film by a sweep of
//      transfer chevrons (user: "use the same dot animation that game review
//      does it should be something transfer related") — Game Review's halftone
//      open, its dots turned into ">" arrows running left to right, a gold
//      edge flashing along the front — pushing in as it goes.
//   2. the overlay (from ~5 s, then held for the rest of the intro — its
//      PNG): a soft vignette, a TRANSFER PORTAL BREAKDOWN tag top left, and
//      his name bar lower left — the new school's logo on a tile in its
//      colors, his name in heavy italic on a slanted plate, POS · FROM
//      {old school} in the accent, the gold TRANSFER ribbon on its top edge
//      (no old school logo — user, 2026-12-02).
// The face cam's thin ring (FACE_INTRO) the whole time. The Background clip
// then zooms out of it (zoomOf) as the overlay rides the film into its window.
export const PORTAL_OPEN_S = 8;
const PO_DISSOLVE = 4.3;
const PO_END = 5.2;
const PO_K = 0.84;
const PO_IN = 4.95; // the overlay starts coming in
// A ">" chevron centered on (x, y), r its half-height.
function chevronPath(c, x, y, r) {
  c.beginPath();
  c.moveTo(x - 0.6 * r, y - r);
  c.lineTo(x, y - r);
  c.lineTo(x + 0.9 * r, y);
  c.lineTo(x, y + r);
  c.lineTo(x - 0.6 * r, y + r);
  c.lineTo(x + 0.3 * r, y);
  c.closePath();
}
function drawPortalOpen(ctx, bd, img, t) {
  const sec = t == null ? Infinity : t * PORTAL_OPEN_S;
  portalOverlay(ctx, bd, img, sec);
  if (sec < PO_END) {
    const newLogo = bd.toSchool ? img.toLogoDark || img.toLogo : img.portal;
    const oldLogo = img.fromLogoDark || img.fromLogo;
    const tb = { ...bd, portalThumbStyle: "transfer" };
    const hype = (c) => {
      c.textBaseline = "alphabetic";
      const g = c.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, darken(BLUE, 0.35));
      g.addColorStop(1, darken(BLUE, 0.1));
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      c.save();
      c.translate(0, H);
      c.scale(PO_K, PO_K);
      c.translate(0, -H);
      drawPortalTransfer(c, tb, img, newLogo, oldLogo, sec);
      c.restore();
    };
    const tmp = drawPortalOpen.tmp || (drawPortalOpen.tmp = Object.assign(document.createElement("canvas"), { width: W, height: H }));
    const tc = tmp.getContext("2d");
    tc.clearRect(0, 0, W, H);
    hype(tc);
    const p = clamp01((sec - PO_DISSOLVE) / (PO_END - PO_DISSOLVE));
    // The chevrons: a grid of ">" (every other row nudged over), each opening a
    // hole that grows past its neighbors; the sweep runs left to right.
    const gapX = 84;
    const gapY = 76;
    const holes = [];
    if (p > 0) {
      for (let row = -1; row * gapY < H + gapY; row += 1) {
        const y = row * gapY;
        for (let col = -1; col * gapX < W + gapX; col += 1) {
          const x = col * gapX + (row % 2 ? gapX / 2 : 0);
          const q = clamp01(p * 2.3 - ((x / W) * 1.15 + Math.abs(y / H - 0.5) * 0.25));
          if (q > 0) holes.push([x, y, q]);
        }
      }
      tc.save();
      tc.globalCompositeOperation = "destination-out";
      tc.fillStyle = "#000";
      holes.forEach(([x, y, q]) => { chevronPath(tc, x, y, ease(q) * gapX * 1.9); tc.fill(); });
      tc.restore();
    }
    // A slow push the whole time, quicker as it dissolves.
    const k = 1 + 0.03 * clamp01(sec / PO_DISSOLVE) + 0.08 * ease(p);
    scaled(ctx, k, W / 2, H / 2, () => {
      ctx.drawImage(tmp, 0, 0);
      // The front of the sweep: the new holes' edges flash in the accent.
      ctx.save();
      ctx.strokeStyle = GOLD;
      ctx.lineJoin = "round";
      holes.forEach(([x, y, q]) => {
        if (q >= 0.3) return;
        ctx.globalAlpha = 0.85 * (1 - q / 0.3);
        ctx.lineWidth = 4;
        chevronPath(ctx, x, y, ease(q) * gapX * 1.9);
        ctx.stroke();
      });
      ctx.restore();
    });
  }
  // The face cam: a thin ring, a soft shadow so it sits on any footage.
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 24;
  frameBox(ctx, FACE_INTRO, GOLD, 4, 14, false);
  ctx.restore();
  frameBox(ctx, FACE_INTRO, GOLD, 4, 14, true);
}
// The open's overlay at sec (Infinity = all in — the PNG, and what the
// Background clip carries into the film window as it zooms).
function portalOverlay(ctx, bd, img, sec) {
  const at = (s) => PO_IN + s;
  const T = (a, b) => (sec === Infinity ? 1 : ease(clamp01((sec - at(a)) / (b - a))));
  const P = (a, b) => (sec === Infinity ? 1 : easeBack(clamp01((sec - at(a)) / (b - a))));
  if (sec < at(-0.1)) return;
  const kit = ptKit(ctx, bd, "open");
  // The vignette, a low shade under the name bar.
  ctx.save();
  ctx.globalAlpha *= T(-0.1, 0.4);
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.62);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  const sh = ctx.createLinearGradient(0, H - 420, 0, H);
  sh.addColorStop(0, "rgba(0,0,0,0)");
  sh.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = sh;
  ctx.fillRect(0, H - 420, W, 420);
  ctx.restore();

  // TRANSFER PORTAL BREAKDOWN, top left.
  const tag = "TRANSFER PORTAL BREAKDOWN";
  ctx.font = disp(40);
  ctx.letterSpacing = "2px";
  const tw = ctx.measureText(tag).width;
  ctx.letterSpacing = "0px";
  const pm = img.portal ? 46 : 0;
  const tgw = tw + 56 + (pm ? pm + 14 : 0);
  animIn(ctx, T(0.5, 0.85), -60, 0, () => {
    kit.shadowed(() => {
      rr(ctx, 48, 44, tgw, 66, 33);
      ctx.fillStyle = alpha(darken(BLUE, 0.4), 0.92);
      ctx.fill();
    }, 20, 6);
    rr(ctx, 48, 44, tgw, 66, 33);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.stroke();
    if (img.portal) contain(ctx, img.portal, 48 + 26, 44 + 10, pm, pm);
    ctx.fillStyle = "#ffffff";
    ctx.font = disp(40);
    ctx.letterSpacing = "2px";
    ctx.fillText(tag, 48 + 28 + (pm ? pm + 14 : 0), 44 + 47);
    ctx.letterSpacing = "0px";
  });

  // His name bar, lower left: the new school's tile, then the plate.
  const ts = 184;
  const tx = 60;
  const ty = H - 66 - ts;
  const ph = 136;
  const px = tx + ts - 14;
  const py = ty + ts - ph - 8;
  const sk = 34; // the plate's slanted right end
  const name = fullName(bd) || "PLAYER NAME";
  const sub = [bd.pos, bd.toSchool ? (bd.fromSchool || bd.school ? `FROM ${bd.fromSchool || bd.school}` : "") : "IN THE PORTAL"].filter(Boolean).join("  ·  ").toUpperCase();
  const nameS = (() => { let z = 80; ctx.font = heavyI(z); while (z > 40 && ctx.measureText(name).width > 1060) { z -= 2; ctx.font = heavyI(z); } return z; })();
  const nw = ctx.measureText(name).width;
  ctx.font = body(34, 800);
  ctx.letterSpacing = "2px";
  const sw = Math.min(1060, ctx.measureText(sub).width);
  ctx.letterSpacing = "0px";
  const pw = 14 + 44 + Math.max(nw, sw) + 56 + sk;
  // The plate, sliding out from behind the tile.
  const wipe = T(0.25, 0.7);
  if (wipe > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py - 70, pw * wipe + 10, ph + 90);
    ctx.clip();
    const plate = () => {
      ctx.beginPath();
      ctx.moveTo(px, py); ctx.lineTo(px + pw, py); ctx.lineTo(px + pw - sk, py + ph); ctx.lineTo(px, py + ph);
      ctx.closePath();
    };
    kit.shadowed(() => {
      plate();
      const pg = ctx.createLinearGradient(px, py, px + pw, py + ph);
      pg.addColorStop(0, alpha(darken(BLUE, 0.6), 0.96));
      pg.addColorStop(1, alpha(darken(BLUE, 0.3), 0.96));
      ctx.fillStyle = pg;
      ctx.fill();
    }, 30, 10);
    ctx.save();
    plate();
    ctx.clip();
    stripes(ctx, px, py, pw, ph, 0.05);
    ctx.fillStyle = GOLD;
    ctx.fillRect(px, py + ph - 7, pw, 7);
    ctx.restore();
    const x0 = px + 14 + 40;
    animIn(ctx, T(0.4, 0.75), 60, 0, () => kit.shadowed(() => {
      ctx.fillStyle = "#ffffff";
      ctx.font = heavyI(nameS);
      ctx.fillText(name, x0, py + 76);
    }, 10, 3));
    animIn(ctx, T(0.55, 0.85), 40, 0, () => {
      ctx.fillStyle = GOLD;
      ctx.letterSpacing = "2px";
      fit(ctx, sub, x0 + 2, py + 116, 1060, 34, 16, "left", (z) => body(z, 800));
      ctx.letterSpacing = "0px";
    });
    // One shine across it once it's in.
    if (sec !== Infinity) {
      const s = clamp01((sec - at(1.0)) / 0.6);
      if (s > 0 && s < 1) {
        ctx.save();
        plate();
        ctx.clip();
        const sx = px - 200 + (pw + 400) * s;
        const sg = ctx.createLinearGradient(sx - 120, 0, sx + 120, 0);
        sg.addColorStop(0, "rgba(255,255,255,0)");
        sg.addColorStop(0.5, "rgba(255,255,255,0.22)");
        sg.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = sg;
        ctx.fillRect(px, py, pw, ph);
        ctx.restore();
      }
    }
    ctx.restore();
  }
  // The TRANSFER ribbon on the plate's top edge.
  scaled(ctx, P(0.65, 0.95), px + 44 + 115, py - 20, () => ptRibbon(ctx, kit, px + 44, py - 42, 230, 46, 32));
  // The tile: the new school's colors and stripes, a gold edge, its logo.
  const newL = bd.toSchool ? img.toLogoDark || img.toLogo : img.portal;
  scaled(ctx, P(0, 0.35), tx + ts / 2, ty + ts / 2, () => {
    kit.shadowed(() => {
      rr(ctx, tx, ty, ts, ts, 20);
      const tg = ctx.createLinearGradient(tx, ty, tx + ts, ty + ts);
      tg.addColorStop(0, BLUE);
      tg.addColorStop(1, darken(BLUE, 0.45));
      ctx.fillStyle = tg;
      ctx.fill();
    }, 30, 10);
    ctx.save();
    rr(ctx, tx, ty, ts, ts, 20);
    ctx.clip();
    stripes(ctx, tx, ty, ts, ts, 0.06);
    ctx.restore();
    rr(ctx, tx, ty, ts, ts, 20);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 5;
    ctx.stroke();
    if (newL) kit.shadowed(() => contain(ctx, newL, tx + 18, ty + 18, ts - 36, ts - 36), 14, 4);
  });
}

const PT_DRAW = { transfer: drawPortalTransfer, split: drawPortalSplit, swap: drawPortalSwap, headline: drawPortalHeadline, motion: drawPortalMotion, portal: drawPortalRing };
// The portal thumbnail, in its style.
export function drawTitlePortalMove(ctx, bd, img) {
  const st = ptStyleOf(bd);
  const fn = PT_DRAW[st.key];
  if (!fn) { drawPortalLanded(ctx, bd, img); return; }
  const newLogo = bd.toSchool ? img.toLogoDark || img.toLogo : img.portal;
  const oldLogo = img.fromLogoDark || img.fromLogo;
  ctx.textBaseline = "alphabetic";
  ctx.canvas.titleBoxes = fn(ctx, bd, img, newLogo, oldLogo);
}

// The career path a portal breakdown shows: the new school (or "?" while
// he's still in the portal) is his newest stop, the old one no longer
// current. A draft breakdown's is the player page's as is.
function careerOf(bd, branding = {}) {
  const rows = (bd.career || []).filter((r) => !(bd.hideCareer || {})[r.key]).map((r) => ({ ...r }));
  // A reaction: the team that drafted him is his newest stop (user, 2026-11-24).
  if (reactionMode(bd)) {
    if (!bd.nflTeam) return rows;
    const b = branding?.[bd.nflTeam] || {};
    rows.forEach((r) => { if (r.current) { r.current = false; r.wasCurrent = true; } });
    return [{
      key: "nfl", name: nflTeamName(bd, branding), span: pickLine(bd) || `${bd.cls || ""} NFL DRAFT`.trim(), isNew: true, current: true, acc: [],
      logo: b.Logo1 || b.LogoDark || "",
    }, ...rows];
  }
  if (!portalMode(bd)) return rows;
  const to = bd.toSchool;
  const from = rows.find((r) => r.name === bd.fromSchool) || rows.find((r) => r.current) || null;
  if (from && from.name !== to) { from.current = false; from.wasCurrent = true; }
  if (to && rows[0]?.name === to) {
    rows[0] = { ...rows[0], isNew: true, current: true, span: "COMMITTED", acc: [] };
    return rows;
  }
  return [{
    key: "portal-to", name: to || "Transfer Portal", span: to ? "COMMITTED" : "NEXT STOP", isNew: true, current: true, acc: [],
    logo: to ? schoolLogo(bd.toBrand) : "", unknown: !to,
  }, ...rows];
}

// The states' outlines (utils/usStatesGeo — StateShape's), loaded once.
let statesP = null;
const stateOutlines = () => {
  statesP ||= import("../utils/usStatesGeo").then((m) => m.usStates()).catch(() => { statesP = null; return null; });
  return statesP;
};
// A state's silhouette, north up (its straightened outline), size across
// its long side, centered on (cx, cy) — StateShape's blue gradient, white edge.
function drawState(ctx, st, cx, cy, size) {
  const [x0, y0, x1, y1] = st.bboxS;
  const w = x1 - x0;
  const h = y1 - y0;
  const k = size / Math.max(w, h);
  ctx.save();
  ctx.translate(cx - (w * k) / 2, cy - (h * k) / 2);
  ctx.scale(k, k);
  ctx.translate(-x0, -y0);
  const path = new Path2D(st.ds);
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, "#5b9be6");
  g.addColorStop(1, "#0055a5");
  ctx.fillStyle = g;
  ctx.fill(path);
  ctx.lineWidth = Math.max(w, h) / 60;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke(path);
  ctx.restore();
}

// ── New Team Fit (user, 2026-11-28) ──
// A portal breakdown's last-but-one screen (it replaces the "welcome"
// celebration): the new school's room at HIS position group only — its
// 2027 roster (returning, portal additions marked NEW with the school they
// came from, high school signees), him highlighted, and who left (grad cap:
// out of eligibility; NFL shield: the draft; → and the school: transferred;
// the portal mark: still in it). Both lists ordered by year (most
// experienced first). Data: the Transfer Portal team page's built roster
// (compSnapshots/_portal_{slug}) with the admin's manual entries laid over
// it, the same as /portal/{team}/roster.
export const FIT_GROUPS = ROSTER_GROUPS;
export const fitGroup = (bd) => bd.fitPos || groupOfPos(bd.pos);
const classLabel = (it) => classOf(it.e, it.kind === "hs");
const fitCache = {};
export function teamFitOf(bd) {
  const T = bd.toSchool;
  if (!T) return Promise.resolve(null);
  const group = fitGroup(bd);
  const key = `${T}|${group}|${bd.playerId}|${bd.fromSchool}|${bd.first} ${bd.last}`;
  if (fitCache[key]) return fitCache[key];
  fitCache[key] = (async () => {
    // The new school's room (utils/studio/teamRoom.js — the roster pages' data).
    const [room, fromRoom] = await Promise.all([teamRoom(T), bd.fromSchool ? teamRoom(bd.fromSchool) : null]);
    if (!room) { delete fitCache[key]; return { group, missing: true }; }
    const me = normName(`${bd.first} ${bd.last}`);
    const isMe = (r) => (r.wd && r.wd === bd.playerId) || normName(r.n) === me;
    const rows = room.rows.map((r) => ({ ...r }));
    const page = { signees: room.signees };
    const fromPage = { roster: fromRoom?.rows || [] };
    const inGroup = rows.filter((r) => r.pos === group);
    // Him: on the roster as an addition — put there when the build hasn't caught up.
    let mine = inGroup.find(isMe);
    if (!mine) {
      const old = (fromPage?.roster || []).find(isMe);
      mine = { id: bd.playerId, n: `${bd.first} ${bd.last}`, pos: group, e: old?.e ?? null, f: "a", o: bd.fromSchool || "" };
      inGroup.push(mine);
    } else { mine.f = "a"; mine.o = mine.o || bd.fromSchool || ""; }
    mine.me = true;
    const yr = (it) => (it.kind === "hs" ? 5 : it.e ?? 4.5);
    const roster = [
      ...inGroup.filter((r) => r.f === "r" || r.f === "a").map((r) => ({ n: r.n, e: r.e, kind: r.f === "a" ? "add" : "ret", o: r.o || "", s: r.s || 0, me: !!r.me })),
      ...(page.signees || []).filter((r) => r.pos === group).map((r) => ({ n: r.n, e: null, kind: "hs", s: r.rs || 0 })),
    ].sort((a, b) => yr(a) - yr(b) || (b.s || 0) - (a.s || 0) || String(a.n).localeCompare(String(b.n)));
    const gone = inGroup.filter((r) => ["p", "t", "n", "x"].includes(r.f)).map((r) => ({ n: r.n, e: r.e, f: r.f, o: r.o || "" }))
      .sort((a, b) => (a.e ?? 4.5) - (b.e ?? 4.5) || String(a.n).localeCompare(String(b.n)));
    // Logos: where transfers out went (dark versions — dark ground). Additions show the transfer icon.
    const names = [...new Set(gone.filter((r) => r.f === "t").map((r) => r.o).filter(Boolean))];
    const brands = bd.brands || {};
    const imgs = await Promise.all(names.map((n) => loadImage(schoolLogo(brands[n], true)).catch(() => null)));
    const [grad, nfl] = await Promise.all([loadImage(GRAD_ICON.dark).catch(() => null), loadImage(NFL_ICON).catch(() => null)]);
    return { group, roster, gone, logos: Object.fromEntries(names.map((n, i) => [n, imgs[i]])), grad, nfl };
  })();
  return fitCache[key];
}

function cardTeamFit(ctx, bd, { toLogoDark, toLogo, portal, teamFit: F }, t) {
  const { x, y, w, h } = FIT_BOX;
  const landed = !!bd.toSchool;
  const group = fitGroup(bd);
  const label = (ROSTER_GROUPS.find(([k]) => k === group)?.[1] || group).toUpperCase();
  ctx.save();
  rr(ctx, x, y, w, h, 12);
  ctx.clip();
  animIn(ctx, phase(t, 0, 0.12), 0, 0, () => backdrop(ctx, x, y, w, h, BLUE, DEEP));
  const nl = toLogoDark || toLogo;
  if (nl) contain(ctx, nl, x + w - 600, y + h - 560, 640, 640, 0.07 * phase(t, 0.05, 0.3));
  // The header: the new school's logo, NEW TEAM FIT, the room.
  const hx = x + 36;
  const hy = y + 26;
  animIn(ctx, phase(t, 0.04, 0.22), -40, 0, () => {
    if (landed && nl) contain(ctx, nl, hx, hy, 104, 104);
    else if (!landed && portal) contain(ctx, portal, hx + 12, hy + 12, 80, 80);
    ctx.fillStyle = GOLD;
    ctx.letterSpacing = "4px";
    fit(ctx, "NEW TEAM FIT", hx + 128, hy + 34, 500, 28, 14, "left", (sz) => body(sz, 900));
    ctx.letterSpacing = "1px";
    ctx.fillStyle = "#ffffff";
    fit(ctx, landed ? `${String(bd.toSchool).toUpperCase()} ${label}` : `${label} · WHERE WILL HE LAND?`, hx + 128, hy + 98, w - 128 - 36 - 470, 66, 28);
    ctx.letterSpacing = "0px";
  });
  if (!landed || !F || F.missing) {
    animIn(ctx, phase(t, 0.2, 0.4), 0, 30, () => {
      ctx.fillStyle = alpha("#ffffff", 0.85);
      ctx.textAlign = "center";
      ctx.font = disp(64);
      ctx.fillText(!landed ? "STILL IN THE PORTAL" : F?.missing ? "ROSTER NOT BUILT YET" : "LOADING THE ROSTER…", x + w / 2, y + h / 2 + 20);
      ctx.font = body(26, 700);
      ctx.fillStyle = alpha("#ffffff", 0.6);
      ctx.fillText(!landed ? "Pick his new school and his new room shows here." : F?.missing ? `Rebuild the Transfer Portal team pages for ${bd.toSchool}.` : "", x + w / 2, y + h / 2 + 70);
      ctx.textAlign = "left";
    });
    ctx.restore();
    return;
  }
  // The counts, top right.
  const added = F.roster.filter((r) => r.kind !== "ret").length;
  const counts = [["RETURNING", F.roster.length - added, "#ffffff"], ["ADDED", added, GOLD], ["DEPARTED", F.gone.length, alpha("#ffffff", 0.7)]];
  counts.forEach(([k, n, c], i) => {
    const cx = x + w - 36 - (2 - i) * 150 - 75;
    animIn(ctx, phase(t, 0.1 + i * 0.04, 0.3 + i * 0.04), 0, -20, () => {
      ctx.textAlign = "center";
      ctx.fillStyle = c;
      ctx.font = disp(64);
      ctx.fillText(String(n), cx, hy + 66);
      ctx.font = body(17, 900);
      ctx.letterSpacing = "2px";
      ctx.fillStyle = alpha("#ffffff", 0.75);
      ctx.fillText(k, cx, hy + 96);
      ctx.letterSpacing = "0px";
      ctx.textAlign = "left";
    });
  });
  // Two lists: the 2027 room (wide), departures.
  const top = y + 168;
  const bottom = y + h - 26;
  const gap = 28;
  const lw = Math.round((w - 72 - gap) * 0.63);
  const rx = x + 36 + lw + gap;
  const rwid = w - 72 - lw - gap;
  const colHead = (txt, n, cx0, cw) => {
    ctx.fillStyle = GOLD;
    ctx.letterSpacing = "3px";
    fit(ctx, `${txt} · ${n}`, cx0, top - 14, cw, 24, 14, "left", (sz) => body(sz, 900));
    ctx.letterSpacing = "0px";
    ctx.fillStyle = alpha(GOLD, 0.5);
    ctx.fillRect(cx0, top - 4, cw, 3);
  };
  animIn(ctx, phase(t, 0.16, 0.3), 0, 0, () => { colHead(`2027 ${label}`, F.roster.length, x + 36, lw); colHead("DEPARTURES", F.gone.length, rx, rwid); });
  const availH = bottom - (top + 10);
  // Rows: one column while they fit at 34 px, else two.
  const layoutOf = (n, width) => {
    const cols = n * 36 > availH && width > 600 ? 2 : 1;
    const per = Math.ceil(n / cols) || 1;
    const rh = Math.max(26, Math.min(64, availH / per));
    return { cols, per, rh, cw: (width - (cols - 1) * 14) / cols };
  };
  const row = (it, bx, by, bw, bh, gone, p) => {
    const ry = by + 2;
    const rh2 = bh - 4;
    animIn(ctx, p, -30, 0, () => {
      rr(ctx, bx, ry, bw, rh2, 6);
      ctx.fillStyle = it.me ? GOLD : alpha("#ffffff", gone ? 0.05 : 0.09);
      ctx.fill();
      if (it.me) {
        // His row: a glow that pulses as it lands.
        ctx.save();
        ctx.shadowColor = GOLD;
        ctx.shadowBlur = 26 + 18 * Math.sin(Math.PI * clamp01(((t ?? 1) - 0.7) / 0.3));
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        rr(ctx, bx, ry, bw, rh2, 6);
        ctx.stroke();
        ctx.restore();
      }
      const ink = it.me ? NAVY : gone ? alpha("#ffffff", 0.62) : "#ffffff";
      const ph = Math.round(rh2 * 0.56);
      // The class.
      ctx.font = body(Math.round(rh2 * 0.4), 900);
      const cls = classLabel(it);
      const cw = Math.round(rh2 * 1.25);
      rr(ctx, bx + 6, ry + (rh2 - ph) / 2, cw, ph, ph * 0.25);
      ctx.fillStyle = it.me ? NAVY : alpha("#ffffff", 0.14);
      ctx.fill();
      ctx.fillStyle = it.me ? GOLD : "#ffffff";
      ctx.textAlign = "center";
      fit(ctx, cls, bx + 6 + cw / 2, ry + (rh2 - ph) / 2 + ph * 0.74, cw - 8, Math.round(ph * 0.62), 9, "center", (sz) => body(sz, 900));
      ctx.textAlign = "left";
      // The right side: where he came from / went.
      let right = bx + bw - 8;
      const mark = rh2 - 8;
      if (gone) {
        const icon = it.f === "x" ? F.grad : it.f === "n" ? F.nfl : it.f === "t" ? F.logos[it.o] : portal;
        if (icon) { contain(ctx, icon, right - mark, ry + 4, mark, mark); right -= mark + 8; }
        if (it.f === "t") {
          ctx.fillStyle = alpha("#ffffff", 0.55);
          ctx.font = body(Math.round(rh2 * 0.5), 900);
          ctx.fillText("→", right - 20, ry + rh2 * 0.68);
          right -= 30;
          if (!F.logos[it.o]) { ctx.font = body(Math.round(rh2 * 0.36), 800); const tw = Math.min(160, ctx.measureText(it.o.toUpperCase()).width); fit(ctx, it.o.toUpperCase(), right - tw, ry + rh2 * 0.64, tw, Math.round(rh2 * 0.36), 9, "left", (sz) => body(sz, 800)); right -= tw + 8; }
        }
      } else if (it.kind === "add") {
        // A transfer in (user, 2026-11-28): just the transfer icon — on his gold row, on a dark disc.
        if (portal) {
          const d = mark;
          if (it.me) {
            ctx.beginPath();
            ctx.arc(right - d / 2, ry + rh2 / 2, d / 2, 0, Math.PI * 2);
            ctx.fillStyle = NAVY;
            ctx.fill();
            contain(ctx, portal, right - d + d * 0.18, ry + rh2 / 2 - d * 0.32, d * 0.64, d * 0.64);
          } else contain(ctx, portal, right - d, ry + 4, d, d);
          right -= d + 8;
        }
      } else if (it.kind === "hs") {
        // A signee: just his recruit stars (user, 2026-11-28 — they say it).
        if (it.s) {
          ctx.fillStyle = GOLD;
          ctx.font = body(Math.round(rh2 * 0.42), 900);
          const st = "★".repeat(it.s);
          const sw = ctx.measureText(st).width;
          ctx.fillText(st, right - sw, ry + rh2 * 0.66);
          right -= sw + 8;
        }
      }
      // The name.
      ctx.fillStyle = ink;
      const nx = bx + 6 + cw + 12;
      fit(ctx, String(it.n || "").toUpperCase(), nx, ry + rh2 * 0.7, Math.max(40, right - nx - 4), Math.round(rh2 * 0.56), 10, "left", (sz) => body(sz, it.me ? 900 : 800));
    });
  };
  const list = (items, cx0, width, gone, t0) => {
    if (!items.length) {
      ctx.fillStyle = alpha("#ffffff", 0.5);
      ctx.font = body(22, 800);
      ctx.fillText(gone ? "Nobody left." : "Nobody yet.", cx0, top + 40);
      return;
    }
    const L = layoutOf(items.length, width);
    items.forEach((it, i) => {
      const c = Math.floor(i / L.per);
      const k = i % L.per;
      const d = Math.min(0.4, i * 0.018);
      row(it, cx0 + c * (L.cw + 14), top + 10 + k * L.rh, L.cw, L.rh, gone, phase(t, t0 + d, t0 + d + 0.14));
    });
  };
  list(F.roster, x + 36, lw, false, 0.22);
  list(F.gone, rx, rwid, true, 0.3);
  ctx.restore();
}

// Confetti (a reaction's draft moment).
const CONFETTI = Array.from({ length: 90 }, (_, i) => {
  const r = (k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  return { x: r(1), y0: -0.15 - r(2) * 0.5, v: 0.75 + r(3) * 0.6, w: 10 + r(4) * 14, h: 6 + r(5) * 8, spin: (r(6) - 0.5) * 9, drift: (r(7) - 0.5) * 0.08, c: Math.floor(r(8) * 3) };
});
// ── Draft reaction ──
// After he's drafted (user, 2026-11-24): the same show, but the verdict is
// a Pick Grade, the thumbnail is in the NFL team's colors, and the
// background's clip opens on the pick itself — the draft moment.
const ordinal = (n) => {
  const v = Number(n);
  if (!v) return "";
  const s = ["TH", "ST", "ND", "RD"];
  const m = v % 100;
  return `${v}${s[(m - 20) % 10] || s[m] || s[0]}`;
};
const nflTeamName = (bd, branding) => {
  const b = branding?.[bd.nflTeam] || {};
  return b.City && b.Team ? `${b.City} ${b.Team}` : teamNameFromAbbr(bd.nflTeam) || bd.nflTeam || "";
};
const pickLine = (bd) => (bd.pick ? `${bd.round ? `RD ${bd.round} · ` : ""}PICK ${bd.pick}` : "");
export const PICK_GRADES = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F"];
const pickGradeColor = (g) => ({ A: "#1e9e57", B: "#2f86d6", C: "#e0a100", D: "#e8731f", F: RED }[String(g || "").charAt(0)] || "#5f6b7a");

// The draft moment: WITH THE 12TH PICK IN THE 2027 NFL DRAFT / THE NEW
// YORK JETS SELECT, spotlights sweeping, the team's logo bursting in, his
// name slamming down with a flash, confetti — in the team's colors. p: its
// own time (0…1); exit: it sliding off to the left (0…1) to show the
// background card under it.
function cardDraftMoment(ctx, bd, { pickLogo, draft, branding }, p, exit = 0) {
  const { x, y, w, h } = VID;
  const th = nflTheme(branding?.[bd.nflTeam]);
  const cx = x + w / 2;
  ctx.save();
  rr(ctx, x, y, w, h, 12);
  ctx.clip();
  ctx.translate(-w * exit, 0);
  // The ground.
  animIn(ctx, phase(p, 0, 0.1), 0, 0, () => backdrop(ctx, x, y, w, h, th.BLUE, th.DEEP));
  // Spotlights sweeping up from the floor.
  const sweep = Math.sin(p * Math.PI * 2.2) * 0.3;
  const beam = (bx, ang) => {
    ctx.save();
    ctx.translate(bx, y + h + 20);
    ctx.rotate(ang);
    const gr = ctx.createLinearGradient(0, 0, 0, -h * 1.4);
    gr.addColorStop(0, "rgba(255,255,255,0.3)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(-180, -h * 1.4);
    ctx.lineTo(180, -h * 1.4);
    ctx.lineTo(16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  animIn(ctx, phase(p, 0.04, 0.24), 0, 0, () => { beam(x + w * 0.1, 0.5 + sweep); beam(x + w * 0.9, -0.5 - sweep); beam(cx, sweep * 0.5); });
  // The draft's logo, top left.
  animIn(ctx, phase(p, 0.06, 0.18), -30, 0, () => contain(ctx, draft, x + 28, y + 22, 130, 130));
  // The call.
  animIn(ctx, phase(p, 0.08, 0.2), 0, -30, () => {
    ctx.fillStyle = th.GOLD;
    ctx.letterSpacing = "4px";
    fit(ctx, `${bd.pick ? `WITH THE ${ordinal(bd.pick)} PICK ` : ""}IN THE ${bd.cls || ""} NFL DRAFT`.replace(/\s+/g, " "), cx, y + 92, w - 360, 46, 22, "center");
    ctx.letterSpacing = "0px";
  });
  animIn(ctx, phase(p, 0.18, 0.3), 0, -30, () => {
    ctx.fillStyle = "#ffffff";
    fit(ctx, `THE ${nflTeamName(bd, branding).toUpperCase()} SELECT`, cx, y + 168, w - 300, 66, 28, "center");
  });
  // The team's logo, with rings.
  const ly = y + 395;
  const ring = clamp01((p - 0.34) / 0.4);
  if (ring > 0 && ring < 1) {
    ctx.save();
    ctx.globalAlpha *= 1 - ring;
    ctx.strokeStyle = th.GOLD;
    [0, 0.3].forEach((lag) => {
      const q = clamp01(ring * 1.3 - lag);
      if (q <= 0) return;
      ctx.lineWidth = 14 * (1 - q) + 3;
      ctx.beginPath();
      ctx.arc(cx, ly, 150 + 360 * q, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();
  }
  scaled(ctx, pop(p, 0.3, 0.48), cx, ly, () => {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.4)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 10;
    contain(ctx, pickLogo, cx - 170, ly - 150, 340, 300);
    ctx.restore();
  });
  // His name, slamming down — and a flash as it lands.
  const slam = phase(p, 0.5, 0.62);
  if (slam > 0) {
    scaled(ctx, 1 + 0.9 * (1 - slam), cx, y + 620, () => {
      ctx.save();
      ctx.globalAlpha *= Math.min(1, slam * 3);
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#ffffff";
      fit(ctx, fullName(bd) || "PLAYER NAME", cx, y + 672, w - 160, 160, 60, "center");
      ctx.restore();
    });
  }
  const flash = pulse(p, 0.6, 0.72);
  if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${0.35 * flash})`; ctx.fillRect(x, y, w, h); }
  animIn(ctx, phase(p, 0.64, 0.76), 0, 24, () => {
    ctx.fillStyle = th.GOLD;
    ctx.letterSpacing = "3px";
    fit(ctx, [bd.pos, bd.school].filter(Boolean).join("  ·  ").toUpperCase(), cx, y + 738, w - 300, 40, 18, "center", (sz) => body(sz, 800));
    ctx.letterSpacing = "0px";
  });
  // Confetti.
  const ct = p < 0.55 ? 0 : (p - 0.55) / 0.45;
  if (ct > 0) {
    const colors = [th.GOLD, "#ffffff", th.BLUE === th.DEEP ? th.GOLD : "#ffffff"];
    CONFETTI.forEach((c) => {
      const py = y + (c.y0 + c.v * ct * 1.15) * h;
      if (py < y - 30 || py > y + h + 30) return;
      const px = x + (c.x + c.drift * ct) * w;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(c.spin * ct);
      ctx.scale(1, Math.max(0.15, Math.abs(Math.cos(c.spin * ct * 1.7))));
      ctx.fillStyle = colors[c.c];
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    });
  }
  // The edge it slides off on.
  if (exit > 0) { ctx.fillStyle = th.GOLD; ctx.fillRect(x + w - 12, y, 12, h); }
  ctx.restore();
}

// The Pick Grade: the team's card (logo, name, round and pick) beside the
// grade, which stamps down; the why under it. Animated: the card fills in,
// the team slides in, the grade stamps, glows, the note fades up.
function cardPickGrade(ctx, bd, { pickLogo, branding }, t) {
  cardShell(ctx, phase(t, 0, 0.2));
  const { x, y, w, h } = VID;
  cardTitle(ctx, "PICK GRADE", y + 96, phase(t, 0.08, 0.3));
  const th = nflTheme(branding?.[bd.nflTeam]);
  const pad = 44;
  const top = y + 150;
  const ch = h - 150 - pad;
  const lw = 620;
  const lx = x + pad;
  animIn(ctx, phase(t, 0.15, 0.42), -120, 0, () => {
    ctx.save();
    rr(ctx, lx, top, lw, ch, 22);
    ctx.clip();
    const g = ctx.createLinearGradient(lx, top, lx, top + ch);
    g.addColorStop(0, th.BLUE);
    g.addColorStop(1, th.DEEP);
    ctx.fillStyle = g;
    ctx.fillRect(lx, top, lw, ch);
    stripes(ctx, lx, top, lw, ch, 0.06);
    ctx.restore();
    rr(ctx, lx, top, lw, ch, 22);
    ctx.strokeStyle = th.GOLD;
    ctx.lineWidth = 4;
    ctx.stroke();
    contain(ctx, pickLogo, lx + lw / 2 - 160, top + 40, 320, 270);
    ctx.fillStyle = "#ffffff";
    fit(ctx, nflTeamName(bd, branding).toUpperCase() || "NFL TEAM", lx + lw / 2, top + 390, lw - 60, 74, 30, "center");
    ctx.fillStyle = th.GOLD;
    fit(ctx, bd.pick ? `ROUND ${bd.round || "?"}  ·  PICK ${bd.pick}` : "ROUND ? · PICK ?", lx + lw / 2, top + 460, lw - 60, 56, 24, "center");
    ctx.fillStyle = alpha("#ffffff", 0.7);
    ctx.letterSpacing = "3px";
    fit(ctx, `${bd.cls || ""} NFL DRAFT`.trim(), lx + lw / 2, top + 512, lw - 60, 28, 14, "center", (sz) => body(sz, 800));
    ctx.letterSpacing = "0px";
  });
  // The grade.
  const gx = lx + lw + 40;
  const gw = x + w - pad - gx;
  const mid = gx + gw / 2;
  animIn(ctx, phase(t, 0.28, 0.45), 0, 60, () => {
    rr(ctx, gx, top, gw, ch, 22);
    ctx.fillStyle = alpha("#ffffff", 0.06);
    ctx.fill();
    ctx.strokeStyle = alpha("#ffffff", 0.14);
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.letterSpacing = "2px";
    fit(ctx, "THE GRADE", mid, top + 64, gw - 40, 42, 18, "center");
    ctx.letterSpacing = "0px";
  });
  const grade = String(bd.pickGrade || "").trim();
  const note = bd.pickNote ? wrapLines(ctx, bd.pickNote, gw - 80, 30, 3, (s) => body(s, 600)) : [];
  const size = 320;
  const sy = top + 96 + (note.length ? 0 : 30);
  const sp = phase(t, 0.45, 0.6);
  if (sp > 0) {
    const color = grade ? pickGradeColor(grade) : alpha("#ffffff", 0.12);
    const glow = pulse(t, 0.6, 0.85);
    ctx.save();
    ctx.globalAlpha *= Math.min(1, sp * 3);
    ctx.translate(mid, sy + size / 2);
    ctx.rotate(-0.05 - 0.1 * (1 - sp));
    ctx.scale(1.9 - 0.9 * sp, 1.9 - 0.9 * sp);
    ctx.translate(-mid, -(sy + size / 2));
    ctx.save();
    ctx.shadowColor = grade ? color : "rgba(0,0,0,0)";
    ctx.shadowBlur = 30 + 50 * glow;
    rr(ctx, mid - size / 2, sy, size, size, 34);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
    rr(ctx, mid - size / 2, sy, size, size, 34);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    fit(ctx, grade || "?", mid, sy + size * 0.8, size - 40, 290, 80, "center");
    ctx.restore();
  }
  if (note.length) {
    animIn(ctx, phase(t, 0.7, 0.9), 0, 20, () => {
      ctx.fillStyle = alpha("#ffffff", 0.9);
      drawLines(ctx, note, mid, sy + size + 34, 30, 38, "center", (s) => body(s, 600));
    });
  }
  ctx.restore();
}

// Where he went, from the draft order (draftOrder — Selection is his slug),
// else the draft history (2000–2026) by name and class. → { team, round, pick, src }
async function pickRecordOf(p) {
  if (p.Slug) {
    const snap = await getDocs(query(collection(db, "draftOrder"), where("Selection", "==", p.Slug), limit(1))).catch(() => null);
    const d = snap?.docs?.[0]?.data();
    if (d) return { team: d.Team || "", round: String(d.Round || ""), pick: String(d.Pick || ""), src: "the draft order" };
  }
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "");
  const name = norm(`${p.First} ${p.Last}`);
  const hits = (await draftHistory().catch(() => [])).filter((h) => norm(h.name) === name);
  const h = hits.find((x) => String(x.year) === String(p.Eligible)) || (hits.length === 1 ? hits[0] : null);
  if (h) return { team: h.team, round: String(h.round || ""), pick: String(h.pick || ""), src: `the ${h.year} draft history` };
  return { team: "", round: "", pick: "", src: "no pick found — set it below" };
}

// ── The files, in show order ──
// Each entry is a still (png) or a clip (mov — the animation into the
// still right after it, ending exactly on it). Numbered in this order, one
// number a file: Ousmane-Kromah-01-Intro-Animated.mov, -02-Intro.png… The
// title card is the thumbnail, downloaded on its own (…-Thumbnail.png).
const THUMB = { kind: "png", seg: "title", step: 0, label: "Thumbnail", thumb: true, id: "thumb" };
export function sequenceOf(bd) {
  const out = [];
  const png = (seg, step, label) => out.push({ kind: "png", seg, step, label });
  const mov = (seg, step, anim, label) => out.push({ kind: "mov", seg, step, anim, label: `${label} Animated` });
  mov("intro", 0, "intro", portalMode(bd) ? "Intro The Move" : "Intro Cold Open");
  png("intro", 0, portalMode(bd) ? "Intro The Move" : "Intro");
  mov("background", 0, "background", reactionMode(bd) ? "Background The Pick" : "Background");
  png("background", 0, "Background");
  // Accolades (user, 2026-12-17): the background card turns into his accolades — a step of the
  // Background (no tracker icon of its own), timed in EDIT like a reveal (its ◆).
  if (accoladesOn(bd)) {
    out.push({ kind: "mov", seg: "background", step: ACC_STEP, anim: "accolades", reveal: true, label: "Background Accolades Animated" });
    png("background", ACC_STEP, "Background Accolades");
  }
  mov("strengths", 0, "list", "Strengths");
  png("strengths", 0, "Strengths");
  mov("weaknesses", 0, "swap", "Weaknesses");
  png("weaknesses", 0, "Weaknesses");
  if (reactionMode(bd)) {
    // A reaction: the Pick Grade in the verdict's place.
    mov("pickgrade", 0, "pickgrade", "Pick Grade");
    png("pickgrade", 0, "Pick Grade");
  } else if (portalMode(bd)) {
    // The portal's verdict: New Team Fit — his new room, no reveals.
    mov("verdict", 0, "teamfit", "New Team Fit");
    png("verdict", 0, "New Team Fit");
  } else mov("verdict", 0, "verdict", "Verdict");
  const draftMode = !portalMode(bd) && !reactionMode(bd);
  if (draftMode) png("verdict", 0, "Verdict");
  if (draftMode) verdictShown(bd).forEach((k, i) => {
    const name = { grade: "Grade", comp: "Player Comp", fits: simOn(bd) ? "Draft Sim" : "Team Fits" }[k];
    mov("verdict", i + 1, "reveal", `Verdict ${name}`);
    png("verdict", i + 1, `Verdict ${name}`);
  });
  mov("community", 0, "community", "Community Grade");
  png("community", 0, "Community Grade");
  return out.map((e, i) => ({ ...e, n: i + 1, id: `${e.kind}-${e.seg}-${e.step}` }));
}
const fileSafe = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const fileName = (bd, e) => `${fileSafe(bd.first)}-${fileSafe(bd.last)}-${e.thumb ? `${portalMode(bd) ? "Portal-" : reactionMode(bd) ? "Reaction-" : ""}Thumbnail` : `${String(e.n).padStart(2, "0")}-${fileSafe(e.label)}`}.${e.kind}`;

// ── Run sheet ──
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
// The chapters (user, 2026-12-17: "based off of the actual recording and then my edits to each
// section. traits dont get a chapter"): each section's start as set in the EDIT studio (pins — from
// the face cam, then moved there) — the same as its Copy YouTube chapters. A section not set there
// has no chapter. No studio work yet: estimated from the run sheet's times.
const ytClock = (s) => { const x = Math.max(0, Math.floor(s)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`; };
function chaptersOf(bd, pins = null) {
  const segs = segsOf(bd);
  const times = { ...DEFAULT_TIMES, ...(bd.times || {}) };
  const total = segs.reduce((x, s) => x + (Number(times[s.key]) || 0), 0);
  if (pins && segs.slice(1).some((s) => Number.isFinite(pins[s.key]))) {
    const list = [{ t: 0, s: segs[0] }, ...segs.slice(1).filter((s) => Number.isFinite(pins[s.key])).map((s) => ({ t: pins[s.key], s }))].sort((a, b) => a.t - b.t);
    return { text: list.map((c) => `${ytClock(c.t)} ${c.s.chapter}`).join("\n"), total, recorded: true, missing: segs.slice(1).filter((s) => !Number.isFinite(pins[s.key])).map((s) => s.label) };
  }
  const lines = [];
  let at = 0;
  segs.forEach((s) => { lines.push(`${clock(at)} ${s.chapter}`); at += Number(times[s.key]) || 0; });
  return { text: lines.join("\n"), total, recorded: false, missing: [] };
}

// ── Live data ──
const NFL_BY_NAME = Object.fromEntries(NFL_TEAM_ABBRS.map((a) => [teamNameFromAbbr(a), a]));
const EIGHTHS = ["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"];
const inchParts = (n) => {
  let whole = Math.floor(n);
  let e = Math.round((n - whole) * 8);
  if (e === 8) { whole += 1; e = 0; }
  return `${whole}${EIGHTHS[e]}`;
};
// Height: stored as 6'4" (or a bulk import's 6'2.5"), now and then as plain inches.
export function heightText(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const m = s.match(/^(\d+)'\s*(\d+(?:\.\d+)?)/);
  if (m) return `${m[1]}'${inchParts(parseFloat(m[2]))}"`;
  const n = parseFloat(s);
  if (n > 48 && n < 96) return `${Math.floor(n / 12)}'${inchParts(n - Math.floor(n / 12) * 12)}"`;
  return s;
}
const inchText = (raw) => {
  const s = String(raw ?? "").trim();
  if (!s || /["/]/.test(s)) return s;
  const n = parseFloat(s);
  return Number.isNaN(n) ? s : `${inchParts(n)}"`;
};
const broadText = (raw) => {
  const s = String(raw ?? "").trim();
  if (!s || s.includes("'")) return s;
  const n = parseFloat(s);
  return Number.isNaN(n) ? s : `${Math.floor(n / 12)}'${Math.round(n % 12)}"`;
};
const plain = (raw) => String(raw ?? "").trim();
// Size, then the Combine's numbers — the ones he has.
const measuresOf = (p) => [
  ["Height", heightText(p.Height)], ["Weight", p.Weight ? `${plain(p.Weight)} lbs` : ""],
  ["Arm", inchText(p["Arm Length"])], ["Hand", inchText(p["Hand Size"])], ["Wingspan", inchText(p.Wingspan)],
  ["40-Yard", plain(p["40 Yard"])], ["Vertical", p.Vertical ? `${plain(p.Vertical).replace(/"$/, "")}"` : ""], ["Broad", broadText(p.Broad)],
  ["3-Cone", plain(p["3-Cone"])], ["Shuttle", plain(p.Shuttle)], ["Bench", plain(p.Bench)],
].filter(([, v]) => v).map(([label, value]) => ({ label, value }));

// His place on the class's community board (compSnapshots/class_{class}_{pos}):
// { pr (position rank), cr (overall) } — or null when he isn't on it.
async function boardRankOf(p) {
  if (!p?.Eligible || !p?.Position) return null;
  const sd = await getSiteSnapshot(`class_${p.Eligible}_${p.Position}`).catch(() => null);
  const i = (sd?.rows || []).findIndex((r) => r.i === p.id);
  return i >= 0 ? { pr: i + 1, cr: sd.rows[i].cr ?? null } : null;
}

// Where fans draft him in the Draft Sim (compSnapshots/simPlayers_{class}),
// figured as the player page's sim card does (draftSim/SimAdCard.jsx): the
// teams with a pick in his usual range today, each a share of those teams'
// picks of him, and his average pick → { teams: [{ t, pct }], avg, n }.
async function simOf(p) {
  if (!p?.Eligible) return null;
  const me = (await getSiteSnapshot(`simPlayers_${p.Eligible}`).catch(() => null))?.players?.[p.id];
  if (!me || me.n < SIM_MIN_PICKS) return null;
  const held = me.tn?.length > 0 && me.tnN > 0;
  const base = held ? me.tnN : me.n;
  return {
    teams: (held ? me.tn : me.t || []).slice(0, MAX_FITS).map(({ t, n }) => ({ t, pct: Math.round((100 * n) / base) })),
    avg: Math.max(1, Math.round(me.avg ?? me.med)), n: me.n,
  };
}

// The community's evaluations, as the player page counts them.
async function communityOf(p) {
  const snap = await getDocs(collection(db, "players", p.id, "evaluations")).catch(() => null);
  const evals = snap ? snap.docs.map((d) => d.data()) : [];
  if (!evals.length) return { count: 0, avg: null, strengths: [], weaknesses: [], fits: [] };
  const sC = {};
  const wC = {};
  const fC = {};
  evals.forEach((e) => {
    (e.strengths || []).forEach((t) => { sC[t] = (sC[t] || 0) + 1; });
    (e.weaknesses || []).forEach((t) => { wC[t] = (wC[t] || 0) + 1; });
    if (e.nflFit && NFL_BY_NAME[e.nflFit]) fC[NFL_BY_NAME[e.nflFit]] = (fC[NFL_BY_NAME[e.nflFit]] || 0) + 1;
  });
  const total = evals.filter((e) => e.grade !== "Watchlist" || (e.strengths?.length || 0) + (e.weaknesses?.length || 0) > 0).length || 1;
  const top = (c, other, strict) => Object.entries(c).filter(([t, n]) => (strict ? n > (other[t] ?? -1) : n >= (other[t] ?? -1)))
    .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([term, n]) => ({ term, pct: (n / total) * 100 }));
  return {
    count: evals.length, avg: communityAverage(evals, p.Eligible, GRADE_SCALE),
    strengths: top(sC, wC, false), weaknesses: top(wC, sC, true),
    fits: Object.entries(fC).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([a]) => a),
  };
}

// The draft history's picks, once: [{ name, year, round, pick, team, pos, school }].
let historyP = null;
const draftHistory = () => {
  historyP ||= import("../utils/draftSim/draftHistory.json").then((m) => {
    const h = m.default || m;
    return h.picks.map(([year, round, pick, t, pos, s, name]) => ({ name, year, round, pick, team: h.teams[t] || "", pos, school: h.schools[s] || "" }));
  });
  return historyP;
};

const DEFAULTS = {
  verdict: { grade: true, comp: true, fits: true }, lowerThirds: true, traitChapters: true, times: { ...DEFAULT_TIMES },
  subTitle: "MORE DRAFT BREAKDOWNS", subLine: "ALL WEEK", cta: "GRADE HIM YOURSELF",
  comp: null, compNote: "", celebrateTitle: "WELCOME TO",
};
// What edits may set outright (the rest: facts, verdict merge; lists by title).
const EDIT_KEYS = ["mode", "fromSchool", "toSchool", "first", "last", "pos", "school", "cls", "photo", "bgPhoto", "thumbPos", "bgPos", "statsTitle", "stats", "measures", "careerCat", "grade", "comp", "compNote", "compPhoto", "compPhotoPos", "fits",
  "lowerThirds", "traitChapters", "times", "subTitle", "subLine", "cta", "celebrateTitle", "thumbMode", "thumbHook", "thumbEl", "thumbCorner", "thumbLayout", "thumbGlow", "thumbOutline", "portalThumbPos", "portalThumbPosBy", "portalThumbStyle", "thumbFlip", "nflTeam", "round", "pick", "pickGrade", "pickNote", "fitPos", "bgView"];

// The breakdown: live data, then the edits on top. A trait list is its
// titles (the edited list, else the live one), each with its note and key
// flag. The mode is the tab's (Draft Breakdowns / Portal Breakdowns).
function mergeBreakdown(live, e = {}, mode = "draft") {
  if (!live) return null;
  const out = { ...DEFAULTS, ...live };
  if (mode === "reaction") out.subTitle = "MORE DRAFT REACTIONS";
  if (mode === "portal") out.subTitle = "MORE PORTAL BREAKDOWNS";
  EDIT_KEYS.forEach((k) => { if (e[k] !== undefined) out[k] = e[k]; });
  out.mode = mode;
  out.facts = { ...live.facts, ...(e.facts || {}) };
  out.verdict = { ...DEFAULTS.verdict, ...(e.verdict || {}) };
  out.hideCareer = e.hideCareer || {};
  out.hideAcc = e.hideAcc || {};
  ["strengths", "weaknesses"].forEach((seg) => {
    const titles = e[seg] || live[seg] || [];
    const keyCount = seg === "strengths" ? 3 : 2;
    out[seg] = titles.map((title, i) => ({
      title, note: e.notes?.[title] || "", key: e.keys?.[title] ?? i < keyCount,
    }));
  });
  return out;
}

// A stop's years, never "Present": his current school runs to the last
// season played (the season before the class being drafted next) —
// "2024–2026", or just "2026" when it started then.
const yearsOnly = (span) => {
  const last = String(Number(currentDraftClass()) - 1);
  if (span === "Present") return last;
  return String(span).replace(/^(\d{4})–Present$/, (m, from) => (from === last ? from : `${from}–${last}`));
};

// Mounted for the open player: his Career Path rows (the player page's), handed up.
function CareerFeed({ player, espnId, onRows }) {
  const { rows } = useCareerPath(player, espnId, null);
  const mapped = rows
    .filter((r) => !String(r.key).startsWith("event-") && !String(r.key).startsWith("commit-") && r.key !== "portal")
    .map((r) => ({
      key: String(r.key), name: r.name, span: yearsOnly(r.span || r.label || ""), current: !!r.current,
      // White discs, so a team's main logo (Logo1), not its dark-background one.
      logo: r.brand?.Logo1 || r.brand?.LogoDark || "", fallback: r.fallback || "",
      // On the navy (the Accolades list): the team's dark-background logo when it has one (user, 2026-12-17).
      logoDark: r.brand?.LogoDark || "",
      // A high school with no logo: its state (drawn as the silhouette).
      state: r.state || "",
      // His top honor at the stop; a high school's recruiting line split in
      // two ("3-Star Recruit" / "No. 123 Nationally").
      acc: ((t) => (!t ? [] : r.key === "hs" ? t.split(" · ") : [t]))((r.accolades || []).map((a) => a.text).find(Boolean) || ""),
      // Every accolade at the stop, for the Background's Accolades view (user, 2026-12-17).
      accAll: (r.accolades || []).filter((a) => a.text).map((a) => ({ key: String(a.key || a.text), text: a.text, icon: a.icon || "", rank: a.rank ?? 3 })),
    }));
  const key = JSON.stringify(mapped);
  useEffect(() => { onRows(mapped); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

// The move, from the portal records (user, 2026-11-24): the old school
// always; the new one when a record has him committed. First the player's
// own record (utils/portalMoves.js — PortalOriginalSchool while he's in,
// PriorSchool → School once resolved), then the admin's manual entry
// (config/portalManual), then the CFBD sync's match (transferPortal/{year}
// — this cycle's, then last). → { from, to, src }
async function portalRecordOf(p) {
  const committed = !!p.PortalCommittedAt && !p.InPortal;
  let from = p.InPortal ? p.PortalOriginalSchool || p.School || "" : committed ? p.PriorSchool || "" : "";
  let to = committed ? p.School || "" : "";
  let src = committed ? "his player record (committed)" : p.InPortal ? "his player record (in the portal)" : "";
  if (!to) {
    const manual = await fetchPortalManual({ fresh: true }).catch(() => ({}));
    const m = Object.values(manual || {}).find((e) => e.wd === p.id);
    if (m) {
      from ||= m.from || "";
      if (m.st === "c" && m.to) { to = m.to; src = "a manual portal entry"; } else src ||= "a manual portal entry (uncommitted)";
    }
  }
  if (!to) {
    const season = activePortalSeason();
    for (const year of [season, season - 1]) {
      // eslint-disable-next-line no-await-in-loop
      const meta = await getDoc(doc(db, "transferPortal", String(year))).then((x) => (x.exists() ? x.data() : null)).catch(() => null);
      const hit = (meta?.matches || []).find((x) => (x.playerIds || []).includes(p.id));
      if (!hit) continue;
      // eslint-disable-next-line no-await-in-loop
      const chunks = await Promise.all(Array.from({ length: meta.chunks || 0 }, (_, n) => getDoc(doc(db, "transferPortal", `${year}_${n}`)).then((x) => x.data()?.entries || []).catch(() => [])));
      const e = chunks.flat().find((x) => x.key === hit.key);
      if (!e) continue;
      from ||= e.originSchool || "";
      if (e.destSchool) { to = e.destSchool; src = `CFBD's ${year} portal`; } else src ||= `CFBD's ${year} portal (uncommitted)`;
      break;
    }
  }
  return { from: from || p.School || "", to, src: src || "no portal record — his current school" };
}

// ── The editor ──
const field = { padding: "6px 9px", border: "1px solid #d5dce6", borderRadius: "6px", fontSize: "13px", fontWeight: 700, width: "100%", boxSizing: "border-box" };
// The side panel's timeline (user, 2026-12-07: "easy to view the timeline"; 2026-12-08: "easy to add
// individual ads rather than some pattern. some will be 30 seconds some longer"): the video laid out by
// its sections (their estimated times) and every ad as its own block where it's placed — drag a block to
// move it, drag its right edge to make it longer or shorter, Add drops a new one at the playhead (or after
// the last one). Overlapping ads go on a second row. Click the lanes to see that moment on the preview.
// Saved for every player of the tab; each ad keeps its spot inside its section.
// chapters / total: the real sections and length (EDIT — the face cam's own
// times); left out, the script's estimate.
export function SideTimeline({ bd, branding, isDefault, onChange, scrub, setScrub, chapters = null, total: realTotal = null }) {
  const bar = chapters ? { chapters, total: realTotal || 0 } : barSetup(bd, branding);
  const total = Math.max(bar.total, 30);
  const starts = Object.fromEntries(bar.chapters.map((c) => [c.id, c.t]));
  const first = bar.chapters[1]?.t ?? 0;
  const laneRef = useRef(null);
  const drag = useRef(null);
  const [sel, setSel] = useState(null);
  const list = placedAds(bd);
  const fs = bar.chapters[1]?.id || "background";
  const startOf = (a) => (starts[a.seg] ?? starts[fs] ?? first) + Number(a.at || 0);
  // Where an absolute time lands: its section (never the intro) and the seconds into it.
  const placeAt = (t) => {
    const tt = Math.max(first, Math.round(t));
    const ch = [...bar.chapters].slice(1).reverse().find((c) => c.t <= tt) || bar.chapters[1] || { id: fs, t: first };
    return { seg: ch.id, at: Math.max(0, tt - ch.t) };
  };
  const pct = (t) => `${(Math.max(0, Math.min(total, t)) / total) * 100}%`;
  const secAt = (clientX) => { const r = laneRef.current.getBoundingClientRect(); return ((clientX - r.left) / r.width) * total; };
  // Rows: an ad that overlaps one already on a row goes on the next.
  const rowsEnd = [];
  const blocks = list.map((a, i) => ({ a, i, start: startOf(a), end: startOf(a) + Number(a.secs) })).sort((x, y) => x.start - y.start).map((b) => {
    let r = rowsEnd.findIndex((e) => e <= b.start + 0.01);
    if (r < 0) { r = rowsEnd.length; rowsEnd.push(0); }
    rowsEnd[r] = b.end;
    return { ...b, row: r };
  });
  const rows = Math.max(1, rowsEnd.length);
  const overlaps = (b) => blocks.some((o) => o !== b && o.a.on !== false && b.a.on !== false && o.start < b.end - 0.01 && b.start < o.end - 0.01);
  const set = (i, patch) => onChange(() => list.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const showAd = (i) => { const st = startOf(list[i]); setScrub(st + Math.min(Number(list[i].secs) - 0.1, SIDE_ANIM_S + 0.6)); };
  const add = (k) => {
    const pr = SIDE_PRESETS[k];
    // At the playhead when it's on open ground, else right after the last ad.
    const lastEnd = blocks.reduce((m, b) => Math.max(m, b.end), first);
    const free = scrub != null && scrub >= first && !blocks.some((b) => scrub >= b.start && scrub < b.end);
    const at = placeAt(free ? scrub : lastEnd);
    const ad = { ...pr, lines: pr.lines ? [...pr.lines] : undefined, id: `ad${Date.now().toString(36)}`, ...at };
    onChange(() => [...list, ad]);
    setSel(list.length);
    setScrub(startOf(ad) + SIDE_ANIM_S + 0.6);
  };
  const down = (e, i, part) => {
    e.stopPropagation();
    setSel(i);
    drag.current = { i, part, x0: e.clientX, start0: startOf(list[i]), secs0: Number(list[i].secs), moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    const g = drag.current;
    if (!g) return;
    const ds = secAt(e.clientX) - secAt(g.x0);
    if (Math.abs(e.clientX - g.x0) > 3) g.moved = true;
    if (!g.moved) return;
    if (g.part === "edge") set(g.i, { secs: Math.max(3, Math.min(600, Math.round(g.secs0 + ds))) });
    else set(g.i, placeAt(Math.min(total - 3, g.start0 + ds)));
  };
  const up = () => { const g = drag.current; drag.current = null; if (g && !g.moved) showAd(g.i); };
  const a = sel != null ? list[sel] : null;
  const lab = (x) => x.name || SIDE_KINDS.find(([k]) => k === x.kind)?.[1] || x.kind;
  const segLab = (k) => bar.chapters.find((c) => c.id === k)?.label || k;
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const ROW_H = 46;
  return (
    <div style={{ ...section, gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={head}>Side panel ads</div>
        <span style={{ fontSize: 11, fontWeight: 800, color: "#5f6b7a" }}>{list.length} ad{list.length === 1 ? "" : "s"}{isDefault ? " · defaults" : ""} · every player's video</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 11, fontWeight: 800, color: "#5f6b7a" }}>+ Add</span>
        {SIDE_PRESETS.map((p, k) => (
          <button key={k} type="button" onClick={() => add(k)} title={scrub != null ? "At the gold line (or after the last ad if one's there)" : "After the last ad"}
            style={{ border: `1px solid ${SIDE_COLORS[p.kind]}`, borderRadius: 999, background: "#fff", color: "#1b2230", fontSize: 11, fontWeight: 800, padding: "3px 9px", cursor: "pointer" }}>
            <span style={{ color: SIDE_COLORS[p.kind] }}>●</span> {p.name}
          </button>
        ))}
      </div>
      <div ref={laneRef} style={{ position: "relative", userSelect: "none", borderRadius: 8, background: "#1b2230", padding: "4px 0 6px", cursor: "pointer" }}
        onPointerDown={(e) => { if (!drag.current) { setSel(null); setScrub(secAt(e.clientX)); } }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {/* The sections. */}
        <div style={{ position: "relative", height: 22 }}>
          {bar.chapters.map((c, k) => {
            const end = bar.chapters[k + 1]?.t ?? total;
            return (
              <div key={c.id} style={{ position: "absolute", left: pct(c.t), width: `calc(${pct(end - c.t)} - 2px)`, top: 0, bottom: 0, borderRadius: 4, background: k % 2 ? "#2a3446" : "#323e54", color: "#cfd8e6", fontSize: 10, fontWeight: 900, letterSpacing: 0.4, padding: "4px 6px", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                {String(c.label).toUpperCase()}
              </div>
            );
          })}
        </div>
        {/* The ads. */}
        <div style={{ position: "relative", height: rows * (ROW_H + 4), marginTop: 4 }}>
          {first > 0 && <div style={{ position: "absolute", left: 0, width: pct(first), top: 0, bottom: 0, display: "grid", placeItems: "center", color: "#6b778c", fontSize: 10, fontWeight: 800 }}>no side (intro)</div>}
          {!list.length && <div style={{ position: "absolute", left: pct(first), right: 0, top: 0, bottom: 0, display: "grid", placeItems: "center", color: "#8a96ab", fontSize: 11, fontWeight: 800 }}>No ads — click the timeline, then + Add one</div>}
          {blocks.map((b) => {
            const c = SIDE_COLORS[b.a.kind] || "#888";
            const picked = b.i === sel;
            const off = b.a.on === false;
            const clash = overlaps(b);
            return (
              <div key={b.a.id || b.i} onPointerDown={(e) => down(e, b.i, "move")} title={`${lab(b.a)} · ${b.a.secs}s from ${mmss(b.start)} — drag to move, drag the right edge to change its length${clash ? " · overlaps another ad (the later one shows)" : ""}`}
                style={{ position: "absolute", left: pct(b.start), width: `calc(${pct(b.end - b.start)} - 2px)`, top: b.row * (ROW_H + 4), height: ROW_H, borderRadius: 6, background: c, opacity: off ? 0.35 : 1,
                  outline: picked ? "2px solid #fff" : clash ? "2px dashed #ff8a8a" : "none", outlineOffset: -2, color: "#fff", fontSize: 11, fontWeight: 900, padding: "5px 8px", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", cursor: "grab", boxSizing: "border-box" }}>
                {lab(b.a)}<div style={{ fontSize: 10, fontWeight: 800, opacity: 0.85 }}>{b.a.secs}s · {mmss(b.start)}</div>
                <div onPointerDown={(e) => down(e, b.i, "edge")} title="Drag to make it longer or shorter" style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 9, cursor: "ew-resize", background: "rgba(255,255,255,0.35)" }} />
              </div>
            );
          })}
        </div>
        {scrub != null && <div style={{ position: "absolute", left: pct(scrub), top: 0, bottom: 0, width: 2, background: UI_GOLD, pointerEvents: "none" }} />}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, fontWeight: 800, color: "#7a8597" }}>
        <span>0:00</span>
        <span>{chapters ? "Click the timeline to jump there · each ad keeps its spot in its section" : "Click the timeline to see that moment · times are the script's estimate — each ad keeps its spot in its section in EDIT"}</span>
        <span>{mmss(total)}</span>
      </div>
      {/* The picked ad. */}
      {a && (
        <div style={{ display: "grid", gap: 6, padding: 10, borderRadius: 8, background: "#f6f8fb", borderLeft: `5px solid ${SIDE_COLORS[a.kind] || "#888"}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <input value={a.name || ""} placeholder="Name" onChange={(e) => set(sel, { name: e.target.value })} style={{ ...field, width: 180, padding: "4px 8px" }} />
            <select value={a.kind} onChange={(e) => set(sel, { kind: e.target.value })} style={{ ...field, width: "auto", padding: "4px 8px" }}>
              {SIDE_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <span style={{ fontSize: 12, fontWeight: 800, color: "#5f6b7a" }}>Starts</span>
            <input type="number" min={0} value={a.at || 0} onChange={(e) => set(sel, { at: Math.max(0, Number(e.target.value) || 0) })} style={{ ...field, width: 64, padding: "4px 8px" }} />
            <span style={{ fontSize: 12, fontWeight: 800, color: "#5f6b7a" }}>s into</span>
            <select value={a.seg} onChange={(e) => set(sel, { seg: e.target.value, at: 0 })} style={{ ...field, width: "auto", padding: "4px 8px" }}>
              {bar.chapters.slice(1).map((c) => <option key={c.id} value={c.id}>{segLab(c.id)}</option>)}
            </select>
            <span style={{ fontSize: 12, fontWeight: 800, color: "#5f6b7a" }}>for</span>
            <input type="number" min={3} max={600} value={a.secs} onChange={(e) => set(sel, { secs: Math.max(1, Math.min(600, Number(e.target.value) || 1)) })} style={{ ...field, width: 64, padding: "4px 8px" }} />
            <span style={{ fontSize: 12, fontWeight: 800, color: "#5f6b7a" }}>s</span>
            {[30, 45, 60, 90].map((n) => <button key={n} type="button" style={{ ...mini, fontSize: 11, border: "1px solid #d5dce6", borderRadius: 999, padding: "1px 7px", background: Number(a.secs) === n ? UI_BLUE : "#fff", color: Number(a.secs) === n ? "#fff" : UI_BLUE }} onClick={() => set(sel, { secs: n })}>{n}s</button>)}
            <label style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 12, fontWeight: 800 }}>
              <input type="checkbox" checked={a.on !== false} onChange={(e) => set(sel, { on: e.target.checked ? undefined : false })} /> On
            </label>
            <span style={{ flex: 1 }} />
            <button type="button" style={mini} onClick={() => showAd(sel)}>Show it</button>
            <button type="button" style={mini} onClick={() => { const st = startOf(a) + Number(a.secs); onChange(() => [...list, { ...a, id: `ad${Date.now().toString(36)}`, ...placeAt(st) }]); setSel(list.length); }}>Duplicate after</button>
            <button type="button" style={{ ...mini, color: RED }} onClick={() => { onChange(() => list.filter((_, j) => j !== sel)); setSel(null); }}>Remove</button>
          </div>
          {a.kind === "site" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1.6fr 1.2fr", gap: 4 }}>
              {[0, 1, 2].map((j) => (
                <input key={j} value={(a.lines || [])[j] || ""} placeholder={j ? "Gold line" : "White line"} style={{ ...field, padding: "4px 8px" }}
                  onChange={(e) => { const lines = [...(a.lines || ["", "", ""])]; lines[j] = e.target.value; set(sel, { lines }); }} />
              ))}
              <input value={a.small || ""} placeholder="Small line" onChange={(e) => set(sel, { small: e.target.value })} style={{ ...field, padding: "4px 8px" }} />
              <input value={a.url || ""} placeholder="WE-DRAFT.COM/…" onChange={(e) => set(sel, { url: e.target.value })} style={{ ...field, padding: "4px 8px" }} />
            </div>
          )}
          {(a.kind === "board" || a.kind === "sim") && (
            <input value={a.url || ""} placeholder="WE-DRAFT.COM" onChange={(e) => set(sel, { url: e.target.value })} style={{ ...field, maxWidth: 320, padding: "4px 8px" }} />
          )}
          {a.kind === "subscribe" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
              <input value={a.title || ""} placeholder={bd.subTitle || "Headline"} onChange={(e) => set(sel, { title: e.target.value })} style={{ ...field, padding: "4px 8px" }} />
              <input value={a.line || ""} placeholder={bd.subLine || "Gold line"} onChange={(e) => set(sel, { line: e.target.value })} style={{ ...field, padding: "4px 8px" }} />
            </div>
          )}
        </div>
      )}
      {!a && list.length > 0 && <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Click an ad to edit it.</div>}
    </div>
  );
}

const lbl = { fontSize: "10px", fontWeight: 900, color: "#7a8597", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "3px" };
const btn = (primary) => ({
  padding: "7px 14px", fontWeight: 900, fontSize: "12px", borderRadius: "8px", cursor: "pointer",
  border: `2px solid ${UI_BLUE}`, background: primary ? UI_BLUE : "#fff", color: primary ? "#fff" : UI_BLUE,
});
const mini = { border: "none", background: "none", color: UI_BLUE, fontWeight: 900, fontSize: "13px", cursor: "pointer", padding: "0 4px" };
const section = { border: "1px solid #e3e8ef", borderRadius: "10px", padding: "12px", display: "grid", gap: "8px", background: "#fff" };
const head = { fontSize: "12px", fontWeight: 900, color: "#1b2230", letterSpacing: "0.06em", textTransform: "uppercase" };
const editedDot = <span title="Edited here — not live" style={{ color: UI_GOLD, fontWeight: 900 }}> •</span>;

// kind: "draft" (Videos → Graphics → Draft Breakdowns) or "portal" (its
// own tab, Portal Breakdowns — user, 2026-11-24). Each keeps its own saved
// edits: config/draftBreakdowns.players / .portal.
// startId: a player to open on (Videos → Portal Videos).
export default function AdminDraftBreakdowns({ kind = "draft", startId = null }) {
  const portalTab = kind === "portal";
  const reactionTab = kind === "reaction";
  const SAVE_KEY = portalTab ? "portal" : reactionTab ? "reaction" : "players";
  const [live, setLive] = useState(null);
  const [edits, setEdits] = useState({});
  const [player, setPlayer] = useState(null);
  const [espnId, setEspnId] = useState("");
  const [statOpts, setStatOpts] = useState([]);
  const [players, setPlayers] = useState(null);
  const [saved, setSaved] = useState({});
  const [traitWords, setTraitWords] = useState([]);
  const [search, setSearch] = useState("");
  const [compSearch, setCompSearch] = useState("");
  // The comps in the system for him (utils/studio/systemComps.js): { top, all } — null while loading.
  const [sysComps, setSysComps] = useState(null);
  const [branding, setBranding] = useState({});
  const [view, setView] = useState({ seg: "title", step: 0 });
  const [msg, setMsg] = useState("");
  // The side panel's ads (user, 2026-12-07) — one playlist for the tab, every player
  // (config/draftBreakdowns.sideAds.{draft|reaction}); null = the defaults. A portal keeps its plugs.
  const SIDE_KEY = portalTab ? null : reactionTab ? "reaction" : "draft";
  const [sideAds, setSideAds] = useState(null);
  // A moment of the video (seconds, estimated) shown on the preview, picked on the side timeline.
  const [sideScrub, setSideScrub] = useState(null);
  const sideTimer = useRef(null);
  const [busy, setBusy] = useState("");
  // Every college's branding by name (the portal's from / to schools).
  const [schools, setSchools] = useState({});
  // The download running: { i, n, name, status }.
  const [prog, setProg] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [fontsOk, setFontsOk] = useState(false);
  // Animated clips: frame rate, whether Download all makes them too, and the
  // preview playing one.
  const [fps, setFps] = useState(30);
  const [playing, setPlaying] = useState(false);
  // The thumbnail text piece last grabbed (its size slider is shown first).
  const [thumbPiece, setThumbPiece] = useState(null);
  // The Breakdown Studio open on this player (components/studio/BreakdownStudio.jsx).
  // false, or the tab it opens on ("facecam" from EDIT, "script" from SCRIPT).
  const [studio, setStudio] = useState(false);
  // Create (the graphics) or Saved videos (user, 2026-11-28 — like Instagram's Saved posts).
  const [page, setPage] = useState("create");
  const [savedVer, setSavedVer] = useState(0);
  const [thumbIds, setThumbIds] = useState(null);
  // The stream window: this frame with his film in the film window (components/studio/StreamWindow.jsx).
  const [streamWin, setStreamWin] = useState(false);
  const canvasRef = useRef(null);
  const dragRef = useRef(null);

  // The breakdown, with the portal's two schools' branding put on it.
  const bd = useMemo(() => {
    const m = mergeBreakdown(live, edits, kind);
    return m && { ...m, fromBrand: schools[m.fromSchool] || null, toBrand: schools[m.toSchool] || null, brands: schools, sideAds: sideAds || undefined };
  }, [live, edits, schools, kind, sideAds]);

  useEffect(() => {
    ensureFonts().then(() => setFontsOk(true));
    fetchNflBranding().then(setBranding).catch(() => {});
    getDocs(collection(db, "schools")).then((snap) => setSchools(Object.fromEntries(snap.docs.map((d) => d.data()).filter((x) => x.School)
      .map((x) => [x.School, { Logo1: x.Logo1 || "", LogoDark: x.LogoDark || "", Color1: x.Color1 || "", Color2: x.Color2 || "", Short: x.Short || "", CFBDTeamId: x.CFBDTeamId || null }])))).catch(() => {});
    getDoc(BD_DOC).then((s) => {
      setSaved((s.exists() && s.data()[SAVE_KEY]) || {});
      const ads = SIDE_KEY && s.exists() ? s.data().sideAds?.[SIDE_KEY] : null;
      setSideAds(Array.isArray(ads) ? ads : null);
    }).catch(() => {});
    // Which saved videos have their thumbnail as a card picture (cloud or this computer's copy).
    const localThumbs = () => { const pre = `wd.vthumb.${kind}_`; const ids = []; try { for (let i = 0; i < localStorage.length; i += 1) { const k = localStorage.key(i) || ""; if (k.startsWith(pre)) ids.push(k.slice(pre.length)); } } catch { /* none */ } return ids; };
    getDocs(query(collection(db, "videoSaves"), where("kind", "==", kind))).then((x) => setThumbIds(new Set([...x.docs.map((d) => d.data().playerId), ...localThumbs()]))).catch(() => setThumbIds(new Set(localThumbs())));
    getDocs(collection(db, "players")).then((snap) => setPlayers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((p) => p.First && p.Last).sort((a, b) => a.Last.localeCompare(b.Last) || a.First.localeCompare(b.First))))
      .catch((e) => setMsg(`Couldn't load players: ${e.message}`));
  }, [SAVE_KEY, SIDE_KEY, kind]);

  // Redraw on every change (off screen, then swapped in, so it never flickers).
  useEffect(() => {
    if (!bd || playing) return undefined;
    let live2 = true;
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    // A moment picked on the side timeline: its section, the side ads as they are then.
    let v = view;
    if (sideScrub != null && SIDE_KEY) {
      const bar = barSetup(bd, branding);
      const ch = [...bar.chapters].reverse().find((c) => c.t <= sideScrub) || bar.chapters[0];
      v = { seg: ch?.id || "background", step: 0, sideAt: sideScrub };
    }
    drawBreakdown(off, bd, v, branding).then(() => {
      if (!live2 || !canvasRef.current) return;
      const ctx = canvasRef.current.getContext("2d");
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(off, 0, 0);
      // The thumbnail's text pieces, where they landed (for dragging them).
      canvasRef.current.titleBoxes = off.titleBoxes || null;
    });
    return () => { live2 = false; };
  }, [bd, view, branding, fontsOk, playing, sideScrub]); // eslint-disable-line react-hooks/exhaustive-deps

  // Picking a section (a chip) leaves the side timeline's moment.
  useEffect(() => { setSideScrub(null); }, [view]);

  // Side ads: saved for the whole tab as they change (a beat after the last change).
  const editSide = (fn) => {
    setSideAds((cur) => {
      const next = fn(cur || DEFAULT_SIDE_ADS);
      clearTimeout(sideTimer.current);
      sideTimer.current = setTimeout(() => {
        const clean = noUndefined(next);
        updateDoc(BD_DOC, new FieldPath("sideAds", SIDE_KEY), clean)
          .catch(() => setDoc(BD_DOC, { sideAds: { [SIDE_KEY]: clean } }, { merge: true }))
          .then(() => setMsg("Side panel saved (every player)."))
          .catch((e) => setMsg(`Couldn't save the side panel: ${e.message}`));
      }, 700);
      return next;
    });
  };

  const seq = useMemo(() => (bd ? sequenceOf(bd) : []), [bd]);
  // The section starts saved by the EDIT studio (reloaded when it closes).
  const [studioPins, setStudioPins] = useState(null);
  useEffect(() => {
    if (!bd?.playerId) { setStudioPins(null); return undefined; }
    let live = true;
    loadEdits(bd.mode, bd.playerId).then((e) => { if (live) setStudioPins(e?.pins || null); }).catch(() => {});
    return () => { live = false; };
  }, [bd?.playerId, bd?.mode, savedVer]); // eslint-disable-line react-hooks/exhaustive-deps
  const chapters = useMemo(() => (bd ? chaptersOf(bd, studioPins) : { text: "", total: 0 }), [bd, studioPins]);
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !players) return [];
    return players.filter((p) => `${p.First} ${p.Last}`.toLowerCase().includes(q)).slice(0, 12);
  }, [players, search]);
  // The picker's rows: his closest matches, or a search of everyone at his position.
  const compRows = useMemo(() => {
    const q = compSearch.trim().toLowerCase();
    if (!sysComps) return [];
    return q ? sysComps.all.filter((x) => `${x.comp.name} ${x.comp.school} ${x.comp.year}`.toLowerCase().includes(q)).slice(0, 20) : sysComps.top;
  }, [sysComps, compSearch]);
  useEffect(() => {
    setSysComps(null);
    setCompSearch("");
    if (kind !== "draft" || !player) return undefined;
    let on = true;
    loadSystemComps(player).then((r) => { if (on) setSysComps(r); }).catch(() => { if (on) setSysComps({ top: [], all: [], failed: true }); });
    return () => { on = false; };
  }, [kind, player]);
  const savedList = useMemo(() => Object.entries(saved).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0)), [saved]);

  const edit = (patch) => { setEdits((e) => ({ ...e, ...(typeof patch === "function" ? patch(e) : patch) })); setDirty(true); };
  const editFact = (k, v) => edit((e) => ({ facts: { ...(e.facts || {}), [k]: v } }));
  const isEdited = (k) => edits[k] !== undefined;

  // Everything live for a player, read fresh.
  const loadLive = async (p) => {
    const read = (ref) => getDoc(ref).then((x) => (x.exists() ? x.data() : null)).catch(() => null);
    const [schoolSnap, photo, mine, traitPos, traitGen, community, cfbd, move, drafted] = await Promise.all([
      getDocs(query(collection(db, "schools"), where("School", "==", p.School || ""), limit(1))),
      read(doc(db, "playerPhotos", p.id)),
      read(doc(db, "users", KINGCOLD_UID, "evaluations", p.id)),
      read(doc(db, "traits", p.Position || "_")), read(doc(db, "traits", "Generic")),
      communityOf(p),
      getDocs(query(collection(db, "cfbdPlayers"), where("wedraftPlayerId", "==", p.id), limit(1))).catch(() => null),
      portalTab ? portalRecordOf(p) : null,
      reactionTab ? pickRecordOf(p) : null,
    ]);
    const ev = mine || (await read(doc(db, "players", p.id, "evaluations", KINGCOLD_UID))) || {};
    const s = schoolSnap.docs[0]?.data() || {};
    const ath = await espnIdFor(p, s.CFBDTeamId, photo).catch(() => null);
    const espn = ath ? await espnStats("college-football", ath.id).catch(() => null) : null;
    const season = espn?.years?.[espn.years.length - 1] || "";
    // His national ranks that season (CFBD's), on the stats that have one.
    const ranks = cfbd?.docs?.[0]?.data().seasonRanks?.[season] || null;
    const options = espn ? statOptions(espn, season, ranks) : [];
    const groups = careerGroups(espn, p.Position);
    const actions = (photo?.action || []).map((a) => a.url).filter(Boolean);
    setStatOpts(options);
    setEspnId(ath?.id ? String(ath.id) : "");
    setTraitWords([...new Set([...(traitPos?.traits || []), ...(traitGen?.traits || [])])].sort());
    return {
      ev,
      live: {
        // Portal: the move from the portal records (portalRecordOf).
        fromSchool: move?.from || "", toSchool: move?.to || "", portalSrc: move?.src || "",
        // Reaction: where he went (pickRecordOf).
        nflTeam: drafted?.team || "", round: drafted?.round || "", pick: drafted?.pick || "", pickSrc: drafted?.src || "",
        playerId: p.id, slug: p.Slug || "", first: p.First, last: p.Last, pos: p.Position || "", school: p.School || "", cls: String(p.Eligible || ""),
        c1: s.Color1 || UI_BLUE, c2: s.Color2 || UI_GOLD, logo: s.LogoDark || s.Logo1 || "", logoLight: s.Logo1 || s.LogoDark || "", headshot: photo?.headshot?.url || ath?.headshot || "",
        actions, photo: actions[0] || "",
        facts: {
          height: heightText(p.Height), weight: p.Weight ? `${plain(p.Weight)} lbs` : "", hometown: p.Hometown || "",
          hs: p.HighSchool || "", stars: Number(p.RecruitStars) || 0, rank: p.RecruitRank || "",
        },
        measures: measuresOf(p),
        boardRank: await boardRankOf(p),
        sim: await simOf(p),
        statsTitle: season ? `${season} SEASON` : "THE SEASON",
        stats: defaultStats(options, p.Position).slice(0, STAT_COUNT).map(({ label, value, rank }) => ({ label, value, rank: rank || "" })),
        careerTables: Object.fromEntries(groups.map((g) => [g, careerTable(espn, g, p.Position)])), careerGroups: groups, careerCat: groups[0] || "",
        career: [],
        strengths: (ev.strengths || []).slice(0, MAX_TRAITS), weaknesses: (ev.weaknesses || []).slice(0, MAX_TRAITS),
        grade: GRADE_SCALE[ev.grade] ? ev.grade : "",
        fits: ev.nflFit && NFL_BY_NAME[ev.nflFit] ? [NFL_BY_NAME[ev.nflFit]] : [],
        community,
      },
    };
  };

  const pick = async (p) => {
    if (dirty && bd && !window.confirm("Leave this breakdown without saving your edits?")) return;
    setSearch("");
    setMsg("Loading…");
    try {
      const [{ ev, live: l }, fresh] = await Promise.all([loadLive(p), getDoc(BD_DOC).then((x) => (x.exists() ? x.data()[SAVE_KEY] || {} : {})).catch(() => saved)]);
      setSaved(fresh);
      setPlayer(p);
      setLive(l);
      // The video's player (and its team: the drafting NFL team, the new
      // school) — Videos → Graphics → Assets starts on him (AdminVideoAssets.jsx).
      const team = reactionTab && l.nflTeam ? { nfl: l.nflTeam } : portalTab && l.toSchool ? { school: l.toSchool } : null;
      try { localStorage.setItem(VIDEO_PLAYER_KEY, JSON.stringify({ id: p.id, team, at: Date.now() })); } catch { /* private window */ }
      setEdits(fresh[p.id]?.edits || {});
      setDirty(false);
      setView({ seg: "title", step: 0 });
      setMsg(fresh[p.id]?.edits ? "Opened with your saved edits over live data." : Object.keys(ev).length ? "Live from King Cold's evaluation." : "No King Cold evaluation for him yet — add traits by hand, or grade him on his page and hit Refresh.");
    } catch (e) {
      setMsg(`Couldn't load him: ${e.message}`);
    }
  };
  const started = useRef(false);
  useEffect(() => {
    if (!startId || !players || started.current) return;
    started.current = true;
    const p = players.find((x) => x.id === startId);
    if (p) pick(p);
  }, [startId, players]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = async () => {
    if (!player) return;
    setMsg("Refreshing…");
    const fresh = players?.find((x) => x.id === player.id);
    const p = (await getDoc(doc(db, "players", player.id)).then((x) => (x.exists() ? { id: x.id, ...x.data() } : null)).catch(() => null)) || fresh || player;
    const { live: l } = await loadLive(p);
    setPlayer(p);
    setLive((old) => ({ ...l, career: old?.career || [] }));
    setMsg("Live data refreshed.");
  };

  // The saved video's card picture: its title card (the thumbnail), small (videoSaves/{kind}_{playerId}).
  const saveThumb = async (b) => {
    try {
      const big = document.createElement("canvas");
      big.width = W;
      big.height = H;
      await drawBreakdown(big, b, { seg: "title", step: 0 }, branding);
      const sm = document.createElement("canvas");
      sm.width = 384;
      sm.height = 216;
      sm.getContext("2d").drawImage(big, 0, 0, 384, 216);
      const thumb = sm.toDataURL("image/jpeg", 0.72);
      // Kept on this computer too, so the card has its picture even before the rules are deployed.
      try { localStorage.setItem(`wd.vthumb.${kind}_${b.playerId}`, thumb); } catch { /* full / private */ }
      setThumbIds((t) => new Set([...(t || []), b.playerId]));
      setSavedVer((v) => v + 1);
      // merge: the doc also holds the edit log + the linked YouTube video (studio/BreakdownStudio.jsx).
      await setDoc(doc(db, "videoSaves", `${kind}_${b.playerId}`), { kind, playerId: b.playerId, first: b.first, last: b.last, thumb, updatedAt: Date.now() }, { merge: true });
      setSavedVer((v) => v + 1);
    } catch { /* Firestore refused (rules not deployed): the local copy stands */ }
  };
  // A saved video with no card picture yet: made once it's open.
  useEffect(() => {
    if (!bd || !fontsOk || !thumbIds || thumbIds.has(bd.playerId) || !saved[bd.playerId]) return undefined;
    const tm = setTimeout(() => saveThumb(bd), 2500);
    return () => clearTimeout(tm);
  }, [bd?.playerId, fontsOk, thumbIds, saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const setStatus = async (id, status) => {
    setSaved((s) => ({ ...s, [id]: { ...s[id], status } }));
    try { await updateDoc(BD_DOC, new FieldPath(SAVE_KEY, id, "status"), status); } catch (e) { setMsg(`Couldn't set the status: ${e.message}`); }
  };
  const removeSaved = async (id, name) => {
    if (!window.confirm(`Delete the saved graphics edits for ${name}? (His script and live data stay.)`)) return;
    try {
      await updateDoc(BD_DOC, new FieldPath(SAVE_KEY, id), deleteField());
      setSaved((s) => { const n = { ...s }; delete n[id]; return n; });
      setSavedVer((v) => v + 1);
    } catch (e) { setMsg(`Couldn't delete it: ${e.message}`); }
  };
  const openSaved = async (p, to) => {
    if (bd?.playerId !== p.id) await pick(p);
    setPage("create");
    setStudio(to === "script" ? "script" : to === "edit" ? "facecam" : false);
  };

  const save = async () => {
    if (!bd) return;
    setBusy("save");
    // A reset field is undefined in edits — Firestore won't take that, so it's left out.
    const kept = noUndefined(edits);
    const value = { edits: kept, first: bd.first, last: bd.last, updatedAt: Date.now(), status: saved[bd.playerId]?.status || "draft" };
    try {
      // The player's whole entry replaced (a dropped edit stays dropped).
      await updateDoc(BD_DOC, new FieldPath(SAVE_KEY, bd.playerId), value)
        .catch(() => setDoc(BD_DOC, { [SAVE_KEY]: { [bd.playerId]: value } }, { merge: true }));
      setSaved((s) => ({ ...s, [bd.playerId]: value }));
      setDirty(false);
      setMsg("Saved.");
      saveThumb(bd);
    } catch (e) {
      setMsg(`Couldn't save: ${e.message}`);
    }
    setBusy("");
  };
  const backToLive = () => {
    if (!Object.keys(edits).length || !window.confirm("Drop every edit and go back to live data? (Save after to make it stick.)")) return;
    setEdits({});
    setDirty(true);
  };

  const save$ = (blob, name) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  // A still: its finished frame.
  const exportPng = async (e) => {
    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    await drawBreakdown(out, bd, { seg: e.seg, step: e.step }, branding);
    const blob = await new Promise((resolve) => out.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("an image blocked the export");
    save$(blob, fileName(bd, e));
  };
  // A clip: its animation, then its last frame held, as a transparent
  // ProRes 4444 .mov — it ends exactly on the still after it.
  const exportMov = async (e) => {
    const animFrames = Math.round(animSeconds(bd, e.anim) * fps);
    const count = animFrames + Math.round(ANIM_HOLD * fps);
    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    const blob = await encodeMov({
      count, fps, onStatus: (status) => setProg((pr) => (pr ? { ...pr, status } : pr)),
      frameAt: async (i) => {
        await drawBreakdown(out, bd, { seg: e.seg, step: e.step, anim: e.anim, t: i >= animFrames ? undefined : i / animFrames }, branding);
        return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error("an image blocked the export"))), "image/png"));
      },
    });
    save$(blob, fileName(bd, e));
  };
  const downloadBadge = async () => {
    const out = document.createElement("canvas");
    await drawBadgePng(out, bd, branding);
    const blob = await new Promise((resolve) => out.toBlob(resolve, "image/png"));
    if (!blob) { setMsg("Couldn't export the badge."); return; }
    const name = `${bd.cls ? `${bd.cls}-` : ""}Draft-${reactionMode(bd) ? "Reaction" : "Breakdown"}-Badge.png`;
    save$(blob, name);
    setMsg(`Downloaded ${name} — the videos' corner badge.`);
  };
  const exportEntry = (e) => (e.kind === "mov" ? exportMov(e) : exportPng(e));
  // The entry on the preview: the picked one, else the still for its frame.
  const chips = seq.length ? [THUMB, ...seq] : [];
  const current = () => (view.seg === "title" ? THUMB : seq.find((e) => e.seg === view.seg && e.step === view.step && e.kind === (view.kind || "png"))
    || seq.find((e) => e.seg === view.seg && e.step === view.step) || seq[0]);
  const downloadOne = async (e = current()) => {
    if (!e) return;
    setBusy("one");
    setMsg("");
    setProg({ i: 1, n: 1, name: fileName(bd, e), status: "" });
    try { await exportEntry(e); setMsg(`Downloaded ${fileName(bd, e)}.`); } catch (err) { setMsg(`Couldn't export: ${err.message}`); }
    setProg(null);
    setBusy("");
  };
  // A clip's animation played on the preview, in real time.
  const play = async () => {
    const e = current();
    if (e?.kind !== "mov" || playing) return;
    setPlaying(true);
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    const start = performance.now();
    const dur = animSeconds(bd, e.anim) * 1000;
    let t = 0;
    while (t < 1 && canvasRef.current) {
      t = Math.min(1, (performance.now() - start) / dur);
      await drawBreakdown(off, bd, { seg: e.seg, step: e.step, anim: e.anim, t: t >= 1 ? undefined : t }, branding); // eslint-disable-line no-await-in-loop
      const ctx = canvasRef.current?.getContext("2d");
      if (ctx) { ctx.clearRect(0, 0, W, H); ctx.drawImage(off, 0, 0); }
      await new Promise((r) => requestAnimationFrame(r)); // eslint-disable-line no-await-in-loop
    }
    setPlaying(false);
  };
  // Every file, in show order (stills and clips), numbered.
  const downloadAll = async () => {
    setBusy("all");
    setMsg("");
    try {
      for (let i = 0; i < seq.length; i += 1) {
        const e = seq[i];
        setProg({ i: i + 1, n: seq.length, name: fileName(bd, e), status: e.kind === "mov" ? "Starting the clip…" : "" });
        await exportEntry(e).catch((err) => { throw new Error(`${fileName(bd, e)}: ${err.message}`); }); // eslint-disable-line no-await-in-loop
        await new Promise((r) => setTimeout(r, 450)); // eslint-disable-line no-await-in-loop
      }
      setMsg(`Downloaded all ${seq.length} files (the thumbnail is its own download).`);
    } catch (err) {
      setMsg(`Couldn't export: ${err.message}`);
    }
    setProg(null);
    setBusy("");
  };
  const copy = (text, what) => navigator.clipboard?.writeText(text).then(() => setMsg(`${what} copied.`));

  // A trait list's editor. Renaming, adding, removing or reordering makes
  // the list an edit; a note or ★ alone leaves it following the evaluation.
  const traitEditor = (seg, color) => {
    const items = bd[seg] || [];
    const titles = items.map((x) => x.title);
    const setTitles = (fn) => edit({ [seg]: fn([...titles]) });
    const per = items.length ? Math.round(((bd.times?.[seg]) || DEFAULT_TIMES[seg]) / items.length) : 0;
    return (
      <div style={section}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ ...head, color, flex: 1 }}>{seg === "strengths" ? "Strengths" : "Weaknesses"}{isEdited(seg) && editedDot}</div>
          {per > 0 && <span style={{ fontSize: 11, fontWeight: 800, color: "#7a8597" }}>~{per}s each</span>}
        </div>
        {items.map((it, i) => (
          <div key={`${it.title}-${i}`} style={{ display: "grid", gap: 4, paddingBottom: 8, borderBottom: "1px solid #edf0f5" }}>
            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <button type="button" title={it.key ? "Key trait (on the Verdict) — click to drop" : "Make it a key trait (on the Verdict)"} style={{ ...mini, color: it.key ? UI_GOLD : "#c3cad4", fontSize: 16 }}
                onClick={() => edit((e) => ({ keys: { ...(e.keys || {}), [it.title]: !it.key } }))}>★</button>
              <input value={it.title} list="bd-traits" placeholder="Trait" style={field}
                onChange={(e) => { const v = e.target.value; edit((ed) => ({ [seg]: titles.map((t, j) => (j === i ? v : t)), notes: it.note ? { ...(ed.notes || {}), [v]: it.note } : ed.notes })); }} />
              <button type="button" style={mini} disabled={!i} title="Up" onClick={() => setTitles((l) => { [l[i - 1], l[i]] = [l[i], l[i - 1]]; return l; })}>↑</button>
              <button type="button" style={mini} disabled={i === items.length - 1} title="Down" onClick={() => setTitles((l) => { [l[i + 1], l[i]] = [l[i], l[i + 1]]; return l; })}>↓</button>
              <button type="button" style={{ ...mini, color: RED }} title="Remove" onClick={() => setTitles((l) => l.filter((_, j) => j !== i))}>✕</button>
            </div>
          </div>
        ))}
        {items.length < MAX_TRAITS && <button type="button" style={{ ...btn(false), justifySelf: "start", padding: "4px 10px" }} onClick={() => setTitles((l) => [...l, ""])}>+ Add</button>}
      </div>
    );
  };

  const teamSelect = (value, onChange, blank = "—") => (
    <select value={value || ""} onChange={(e) => onChange(e.target.value)} style={field}>
      <option value="">{blank}</option>
      {NFL_TEAM_ABBRS.map((a) => <option key={a} value={a}>{teamNameFromAbbr(a)}</option>)}
    </select>
  );
  const viewerCopy = bd ? `Think we got ${bd.first} ${bd.last} wrong? Make your own scouting report — grade him, pick his strengths and weaknesses, and see how you stack up with the community:\nhttps://${playerUrl(bd)}` : "";
  const times = { ...DEFAULT_TIMES, ...(bd?.times || {}) };

  // Dragging the cutout on the preview: the title card's or the background's.
  const dragSeg = bd && (view.seg === "title" || view.seg === "background") ? view.seg : null;
  // A portal player who's landed: the new transfer thumbnail (drawTitlePortalMove), him placed on his own key.
  // Portal thumbnails all use the Transferred layout now (landed or not).
  const portalMove = !!(bd && portalMode(bd));
  const toCanvas = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
  };
  // On the thumbnail, a text piece under the pointer is dragged (its
  // thumbLayout offset); anywhere else, the player.
  const pieceAt = (at) => {
    const boxes = (view.seg === "title" && canvasRef.current?.titleBoxes) || {};
    return Object.keys(boxes).reverse().find((k) => { const b = boxes[k]; return at.x >= b.x - 10 && at.x <= b.x + b.w + 10 && at.y >= b.y - 10 && at.y <= b.y + b.h + 10; }) || null;
  };
  const dragStart = (e) => {
    if (!dragSeg) return;
    const from = toCanvas(e);
    const key = dragSeg === "title" ? pieceAt(from) : null;
    if (key) {
      dragRef.current = { piece: key, from, pos: { dx: 0, dy: 0, s: 1, ...(bd.thumbLayout?.[key] || {}) } };
      setThumbPiece(key);
    } else if (dragSeg === "title" && portalMove && ptStyleOf(bd).key !== "landed") {
      // A portal style other than Landed: him placed on that style's own spot.
      dragRef.current = { posBy: ptStyleOf(bd).key, from, pos: ptPosOf(bd) };
    } else {
      const [posKey, def] = dragSeg === "title" ? (portalMove ? ["portalThumbPos", PORTAL_THUMB_POS] : ["thumbPos", DEFAULT_THUMB_POS]) : ["bgPos", DEFAULT_BG_POS];
      dragRef.current = { posKey, from, pos: { ...def, ...(bd[posKey] || {}) } };
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const dragMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const at = toCanvas(e);
    if (d.piece) {
      const next = { ...d.pos, dx: Math.round(d.pos.dx + at.x - d.from.x), dy: Math.round(d.pos.dy + at.y - d.from.y) };
      edit((ed) => ({ thumbLayout: { ...(ed.thumbLayout || bd.thumbLayout || {}), [d.piece]: next } }));
      return;
    }
    const moved = { ...d.pos, x: Math.round(d.pos.x + at.x - d.from.x), y: Math.round(d.pos.y + at.y - d.from.y) };
    if (d.posBy) { edit((ed) => ({ portalThumbPosBy: { ...(ed.portalThumbPosBy || bd.portalThumbPosBy || {}), [d.posBy]: moved } })); return; }
    edit({ [d.posKey]: moved });
  };
  const dragEnd = () => { dragRef.current = null; };

  // The studio: the whole video edited here, the frames drawn live (user, 2026-11-25).
  if (streamWin && bd) {
    return (
      <>
        {player && <CareerFeed player={player} espnId={espnId} onRows={(rows) => setLive((l) => (l ? { ...l, career: rows } : l))} />}
        <StreamWindow bd={bd} draw={(c, v) => drawBreakdown(c, bd, v, branding)} segs={segsOf(bd)} boxes={(view) => boxesFor(bd, view)} onClose={() => setStreamWin(false)} />
      </>
    );
  }
  if (studio && bd) {
    return (
      <>
        {player && <CareerFeed player={player} espnId={espnId} onRows={(rows) => setLive((l) => (l ? { ...l, career: rows } : l))} />}
        <BreakdownStudio key={`${bd.playerId}-${studio}`} bd={bd} branding={branding} barLook={barLook(bd, branding)} side={portalTab ? null : () => sideLayer(bd, branding)}
          sidePanel={portalTab ? null : (p) => <SideTimeline bd={bd} branding={branding} isDefault={!sideAds} onChange={editSide} {...p} />} draw={(c, v) => drawBreakdown(c, bd, v, branding)} segs={segsOf(bd)} entries={seq}
          animSec={(a) => animSeconds(bd, a)} boxes={(view) => boxesFor(bd, view)} times={DEFAULT_TIMES} statOpts={statOpts} players={players || []} startTab={studio === true ? "facecam" : studio} onClose={() => { setStudio(false); setSavedVer((v) => v + 1); }} />
      </>
    );
  }

  const pageTabs = (
    <div style={{ display: "flex", gap: 4, borderBottom: "2px solid #e3e8ef", gridColumn: "1 / -1" }}>
      {[["create", "Create"], ["saved", "Saved videos"]].map(([v, t]) => (
        <button key={v} type="button" onClick={() => setPage(v)} style={{
          border: "none", background: "none", padding: "8px 16px", marginBottom: -2, cursor: "pointer", fontWeight: 900, fontSize: 13,
          color: page === v ? UI_BLUE : "#7a8597", borderBottom: `3px solid ${page === v ? UI_BLUE : "transparent"}`,
        }}>{t}</button>
      ))}
    </div>
  );
  if (page === "saved") {
    return (
      <div style={{ display: "grid", gap: 14 }}>
        {pageTabs}
        <SavedVideos kind={kind} saved={saved} players={players} version={savedVer} onOpen={openSaved} onStatus={setStatus} onDelete={removeSaved} />
        {msg && <div style={{ fontSize: 13, fontWeight: 800 }}>{msg}</div>}
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "420px 1fr", gap: 18, alignItems: "start" }}>
      {pageTabs}
      <datalist id="bd-traits">{traitWords.map((t) => <option key={t} value={t} />)}</datalist>
      {player && <CareerFeed player={player} espnId={espnId} onRows={(rows) => setLive((l) => (l ? { ...l, career: rows } : l))} />}
      {/* ── Editor ── */}
      <div style={{ display: "grid", gap: 10 }}>
        <div style={section}>
          <div style={head}>{portalTab ? "Portal Breakdowns" : reactionTab ? "Draft Reactions" : "Draft Breakdowns"}</div>
          <div style={{ position: "relative" }}>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={players ? "Search a prospect…" : "Loading players…"} style={field} />
            {matches.length > 0 && (
              <div style={{ position: "absolute", zIndex: 5, top: "100%", left: 0, right: 0, background: "#fff", border: "1px solid #d5dce6", borderRadius: 8, boxShadow: "0 6px 18px rgba(0,0,0,0.12)", maxHeight: 300, overflowY: "auto" }}>
                {matches.map((p) => (
                  <button key={p.id} type="button" onClick={() => pick(p)} style={{ display: "block", width: "100%", textAlign: "left", padding: "7px 10px", border: "none", background: "none", cursor: "pointer", fontWeight: 800, fontSize: 13 }}>
                    {p.First} {p.Last} <span style={{ color: "#7a8597", fontWeight: 700 }}>· {p.Position} · {p.School} {portalTab && p.InPortal ? "· in the portal" : portalTab && p.PortalCommittedAt ? "· transferred" : ""} {saved[p.id] ? "· saved" : ""}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {savedList.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
              {savedList.slice(0, 14).map(([id, s]) => {
                const p = players?.find((x) => x.id === id);
                return (
                  <button key={id} type="button" disabled={!p} onClick={() => p && pick(p)} style={{ fontSize: 11, fontWeight: 800, borderRadius: 999, padding: "3px 9px", border: "1px solid #d5dce6", background: id === bd?.playerId ? "#eaf2fb" : "#f6f8fb", cursor: p ? "pointer" : "default" }}>
                    {s.first} {s.last}
                  </button>
                );
              })}
            </div>
          )}
          {bd && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" onClick={refresh} style={{ ...btn(false), padding: "4px 10px" }} title="Re-read his evaluation, player doc, photos, stats and community grades">↻ Refresh live data</button>
              <button type="button" onClick={backToLive} disabled={!Object.keys(edits).length} style={{ ...btn(false), padding: "4px 10px", opacity: Object.keys(edits).length ? 1 : 0.5 }}>Back to live</button>
            </div>
          )}
          {bd && <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Everything follows the live data unless you change it here — changed fields get a <span style={{ color: UI_GOLD, fontWeight: 900 }}>•</span>.</div>}
        </div>

        {bd && (
          <>
            {portalTab && (
            <div style={section}>
              <div style={head}>The move</div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>From {live?.portalSrc || "—"}. The whole video is themed in the new school's colors.</div>
              {(
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  {[["fromSchool", "From (old school)"], ["toSchool", "To (new school)"]].map(([k, l]) => (
                    <div key={k}>
                      <div style={lbl}>{l}{isEdited(k) && editedDot}</div>
                      <input value={bd[k] || ""} list="bd-schools" placeholder={k === "toSchool" ? "Blank = still in the portal" : "School"} onChange={(e) => edit({ [k]: e.target.value })}
                        style={{ ...field, borderColor: bd[k] && !schools[bd[k]] ? "#e0a100" : "#d5dce6" }} />
                    </div>
                  ))}
                  <datalist id="bd-schools">{Object.keys(schools).sort().map((n) => <option key={n} value={n} />)}</datalist>
                  {[bd.fromSchool, bd.toSchool].some((n) => n && !schools[n]) && <div style={{ gridColumn: "1 / -1", fontSize: 11, fontWeight: 700, color: "#b45309" }}>A school name doesn't match one we have — pick it from the list for its logo.</div>}
                </div>
              )}
              <div>
                <div style={lbl}>New Team Fit · position group{isEdited("fitPos") && editedDot}</div>
                <select value={fitGroup(bd)} onChange={(e) => { edit({ fitPos: e.target.value === fitGroup({ ...bd, fitPos: "" }) ? undefined : e.target.value }); setView({ seg: "verdict", step: 0 }); }} style={field}>
                  {ROSTER_GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597", marginTop: 3 }}>His new school's room at this position: the 2027 roster by year (him highlighted, additions marked NEW), and departures. From the Transfer Portal team page — rebuild it there if it's out of date.</div>
              </div>
            </div>
            )}

            {(!portalTab || portalMove) && (
            <div style={section}>
              <div style={head}>Thumbnail{(isEdited("thumbMode") || isEdited("thumbHook") || isEdited("portalThumbStyle")) && editedDot}</div>
              {portalMove && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {PT_STYLES.map((st) => (
                    <button key={st.key} type="button" title={st.tip} onClick={() => { edit({ portalThumbStyle: st.key === "landed" ? undefined : st.key }); setView({ seg: "title", step: 0 }); }}
                      style={{ ...btn(ptStyleOf(bd).key === st.key), padding: "5px 12px" }}>{st.label}</button>
                  ))}
                </div>
              )}
              {!portalTab && (
              <div style={{ display: "flex", gap: 6 }}>
                {[["name", "Player name"], ["hook", "Hook words"]].map(([k, l]) => (
                  <button key={k} type="button" onClick={() => { edit({ thumbMode: k }); setView({ seg: "title", step: 0 }); }}
                    style={{ ...btn((bd.thumbMode || "name") === k), padding: "5px 12px" }}>{l}</button>
                ))}
              </div>
              )}
              {!portalTab && bd.thumbMode === "hook" && (
                <div>
                  <div style={lbl}>2–3 words (one line each; Enter to set your own lines) — his name goes above as the eyebrow</div>
                  <textarea value={bd.thumbHook || ""} rows={3} placeholder={"HE'S HOW OLD?!"} onChange={(e) => { edit({ thumbHook: e.target.value }); if (view.seg !== "title") setView({ seg: "title", step: 0 }); }}
                    style={{ ...field, resize: "vertical", textTransform: "uppercase" }} />
                </div>
              )}
              {!portalTab && (
                <div>
                  <div style={lbl}>Second element{(isEdited("thumbEl") || isEdited("thumbCorner")) && editedDot} — under the words, in place of the logo | position line</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    {THUMB_ELEMENTS.map((t) => (
                      <button key={t.key || "none"} type="button" title={t.tip} onClick={() => { edit({ thumbEl: t.key || undefined, thumbCorner: undefined }); setView({ seg: "title", step: 0 }); }}
                        style={{ ...btn((bd.thumbEl || "") === t.key), padding: "5px 12px" }}>{t.label}</button>
                    ))}
                    {bd.thumbEl && (
                      <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800, marginLeft: 6 }} title="The element carries the draft logo, so the corner one is off unless you want both">
                        <input type="checkbox" checked={cornerDraftOn(bd)} onChange={(e) => { edit({ thumbCorner: e.target.checked }); setView({ seg: "title", step: 0 }); }} />
                        Corner draft logo too
                      </label>
                    )}
                  </div>
                </div>
              )}
              <div style={{ display: "flex", gap: 14 }}>
                {[["thumbOutline", "White outline"], ["thumbGlow", "Gold glow"]].map(([k, l]) => (
                  <label key={k} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800 }}>
                    <input type="checkbox" checked={bd[k] !== false} onChange={(e) => { edit({ [k]: e.target.checked ? undefined : false }); setView({ seg: "title", step: 0 }); }} />
                    {l}{isEdited(k) && editedDot}
                  </label>
                ))}
                {portalMove && (
                  <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800 }} title="Mirrors his jersey number too">
                    <input type="checkbox" checked={bd.thumbFlip === true} onChange={(e) => { edit({ thumbFlip: e.target.checked ? true : undefined }); setView({ seg: "title", step: 0 }); }} />
                    Flip him{isEdited("thumbFlip") && editedDot}
                  </label>
                )}
              </div>
              <div style={lbl}>Sizes{isEdited("thumbLayout") && editedDot} — drag any of them on the preview to move it</div>
              {(portalMove ? ptStyleOf(bd).pieces : (bd.thumbMode === "hook" ? ["eyebrow", "hook", "info", "draft"] : ["name", "info", "draft"]).map((k) => (k === "info" && ELEMENT_DRAW[bd.thumbEl] ? "element" : k)).filter((k) => k !== "draft" || cornerDraftOn(bd))).map((k) => {
                const L = { dx: 0, dy: 0, s: 1, ...(bd.thumbLayout?.[k] || {}) };
                const setL = (patch) => { edit((ed) => ({ thumbLayout: { ...(ed.thumbLayout || bd.thumbLayout || {}), [k]: { ...L, ...patch } } })); if (view.seg !== "title") setView({ seg: "title", step: 0 }); };
                return (
                  <div key={k} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: thumbPiece === k ? UI_BLUE : "#5f6b7a", width: 150 }}>{THUMB_PIECES[k.split(".").pop()]}</span>
                    <input type="range" min={0.4} max={2} step={0.02} value={L.s} style={{ flex: 1 }} onChange={(e) => setL({ s: Number(e.target.value) })} />
                    <span style={{ fontSize: 12, fontWeight: 800, width: 40 }}>{Math.round(L.s * 100)}%</span>
                    <button type="button" style={mini} onClick={() => edit((ed) => { const next = { ...(ed.thumbLayout || bd.thumbLayout || {}) }; delete next[k]; return { thumbLayout: Object.keys(next).length ? next : undefined }; })}>Reset</button>
                  </div>
                );
              })}
            </div>
            )}

            <div style={section}>
              <div style={head}>Player cutouts</div>
              {!bd.actions?.length && <div style={{ fontSize: 12, fontWeight: 700, color: "#b45309" }}>No action shots for him — add some in Content → Photos. Using his headshot.</div>}
              {[["photo", portalMove ? "portalThumbPos" : "thumbPos", "Thumbnail", "title", portalMove ? PORTAL_THUMB_POS : DEFAULT_THUMB_POS], ["bgPhoto", "bgPos", "Background", "background", DEFAULT_BG_POS]].map(([key, posKey, title, seg, def]) => {
                const current = bd[key] || (key === "bgPhoto" ? bd.photo : "") || bd.headshot;
                // A portal style other than Landed keeps him on its own spot (portalThumbPosBy).
                const by = key === "photo" && portalMove && ptStyleOf(bd).key !== "landed" ? ptStyleOf(bd).key : null;
                const pos = by ? ptPosOf(bd) : { ...def, ...(bd[posKey] || {}) };
                const setPos = (v) => {
                  if (!by) { edit({ [posKey]: v }); return; }
                  edit((ed) => { const next = { ...(ed.portalThumbPosBy || bd.portalThumbPosBy || {}) }; if (v) next[by] = v; else delete next[by]; return { portalThumbPosBy: Object.keys(next).length ? next : undefined }; });
                };
                return (
                  <div key={key} style={{ display: "grid", gap: 6 }}>
                    <div style={lbl}>{title}{(isEdited(key) || isEdited(posKey)) && editedDot}</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {[...(bd.actions || []), ...(bd.headshot ? [bd.headshot] : [])].map((u) => (
                        <button key={u} type="button" title={u === bd.headshot ? "Headshot" : "Action shot"} onClick={() => { edit({ [key]: u }); setView({ seg, step: 0 }); }}
                          style={{ padding: 0, border: `3px solid ${current === u ? UI_GOLD : "transparent"}`, borderRadius: 8, cursor: "pointer", background: "repeating-conic-gradient(#e9edf2 0% 25%, #fff 0% 50%) 50% / 12px 12px" }}>
                          <img src={u} alt="" style={{ width: 64, height: 64, objectFit: "contain", display: "block" }} />
                        </button>
                      ))}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 800, color: "#5f6b7a", width: 34 }}>Size</span>
                      <input type="range" min={0.4} max={5} step={0.02} value={pos.s} style={{ flex: 1 }}
                        onChange={(e) => { setPos({ ...pos, s: Number(e.target.value) }); if (view.seg !== seg) setView({ seg, step: 0 }); }} />
                      <span style={{ fontSize: 12, fontWeight: 800, width: 40 }}>{Math.round(pos.s * 100)}%</span>
                      <button type="button" style={mini} onClick={() => setPos(undefined)}>Reset</button>
                    </div>
                  </div>
                );
              })}
              <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Drag the player on the preview (Thumbnail or Background) to move him.</div>
            </div>

            {portalTab && (
            <div style={section}>
              <div style={head}>Subscribe panel (background, team fit)</div>
              {[["subTitle", "Headline"], ["subLine", "Gold line"]].map(([k, l]) => (
                <div key={k}><div style={lbl}>{l}{isEdited(k) && editedDot}</div><input value={bd[k] || ""} onChange={(e) => edit({ [k]: e.target.value })} style={field} /></div>
              ))}
            </div>
            )}

            <div style={section}>
              <div style={head}>Background</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {[["first", "First"], ["last", "Last"], ["pos", "Position"], ["school", "School"], ["cls", "Draft class"]].map(([k, l]) => (
                  <div key={k}><div style={lbl}>{l}{isEdited(k) && editedDot}</div><input value={bd[k] || ""} onChange={(e) => edit({ [k]: e.target.value })} style={field} /></div>
                ))}
                {[["hometown", "Hometown"], ["hs", "High school"]].map(([k, l]) => (
                  <div key={k}><div style={lbl}>{l}{edits.facts?.[k] !== undefined && editedDot}</div><input value={bd.facts[k] || ""} onChange={(e) => editFact(k, e.target.value)} style={field} /></div>
                ))}
                <div><div style={lbl}>Recruit stars{edits.facts?.stars !== undefined && editedDot}</div>
                  <select value={bd.facts.stars || 0} onChange={(e) => editFact("stars", Number(e.target.value))} style={field}>
                    {[0, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n ? `${n}★` : "Hide"}</option>)}
                  </select>
                </div>
              </div>
              <div style={lbl}>Measurements{isEdited("measures") && editedDot}</div>
              {(bd.measures || []).map((m, i) => (
                <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 24px", gap: 4 }}>
                  <input value={m.label} onChange={(e) => edit({ measures: bd.measures.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} style={field} />
                  <input value={m.value} onChange={(e) => edit({ measures: bd.measures.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} style={field} />
                  <button type="button" style={{ ...mini, color: RED }} onClick={() => edit({ measures: bd.measures.filter((_, j) => j !== i) })}>✕</button>
                </div>
              ))}
              {(bd.measures || []).length < 8 && <button type="button" style={{ ...btn(false), justifySelf: "start", padding: "4px 10px" }} onClick={() => edit({ measures: [...(bd.measures || []), { label: "", value: "" }] })}>+ Measurement</button>}
              {bd.careerGroups?.length > 1 && (
                <div><div style={lbl}>Career stats{isEdited("careerCat") && editedDot}</div>
                  <select value={bd.careerCat} onChange={(e) => edit({ careerCat: e.target.value })} style={field}>
                    {bd.careerGroups.map((g) => <option key={g} value={g}>{bd.careerTables[g]?.title || g}</option>)}
                  </select>
                </div>
              )}
              <div style={lbl}>Career path (oldest → newest on screen, up to 5)</div>
              {(bd.career || []).length === 0 && <div style={{ fontSize: 12, fontWeight: 700, color: "#9aa4b2" }}>Loading his career path…</div>}
              {(bd.career || []).map((r) => (
                <label key={r.key} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 700 }}>
                  <input type="checkbox" checked={!bd.hideCareer[r.key]} onChange={(e) => edit((ed) => ({ hideCareer: { ...(ed.hideCareer || {}), [r.key]: !e.target.checked } }))} />
                  {r.name} <span style={{ color: "#7a8597" }}>{r.span}</span>
                </label>
              ))}
              <div style={lbl}>View{isEdited("bgView") && editedDot}</div>
              <div style={{ display: "flex", gap: 6 }}>
                {[["", "Standard"], ["accolades", "Accolades"]].map(([v, l]) => (
                  <button key={l} type="button" style={{ ...btn((bd.bgView || "") === v), padding: "4px 12px" }} onClick={() => edit({ bgView: v || undefined })}>{l}</button>
                ))}
              </div>
              {bd.bgView === "accolades" && (() => {
                const all = accoladesOf({ ...bd, hideAcc: {} });
                return (
                  <>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>After the standard card, the Background turns into this: his tile stays and the right side becomes his accolades (up to {ACC_MAX}, biggest first). No new tracker icon — time it in EDIT with its ◆ (auto: 10 s in). None → no accolades step.</div>
                    {all.length === 0 && <div style={{ fontSize: 12, fontWeight: 700, color: "#9aa4b2" }}>{(bd.career || []).length ? "No accolades on his career path." : "Loading his accolades…"}</div>}
                    {all.map((a) => (
                      <label key={a.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 700 }}>
                        <input type="checkbox" checked={!bd.hideAcc[a.id]} onChange={(e) => edit((ed) => ({ hideAcc: { ...(ed.hideAcc || {}), [a.id]: !e.target.checked } }))} />
                        {a.season ? `${a.season} · ` : ""}{a.name}{a.sub ? ` · ${a.sub}` : ""} <span style={{ color: "#7a8597" }}>{a.school}</span>
                      </label>
                    ))}
                  </>
                );
              })()}
            </div>

            {traitEditor("strengths", GREEN)}
            {traitEditor("weaknesses", RED)}

            {reactionTab && (
            <div style={section}>
              <div style={head}>The pick</div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>From {live?.pickSrc || "—"}. The thumbnail is in the team's colors; the background clip opens on the pick.</div>
              <div><div style={lbl}>NFL team{isEdited("nflTeam") && editedDot}</div>{teamSelect(bd.nflTeam, (v) => edit({ nflTeam: v }), "—")}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {[["round", "Round"], ["pick", "Pick (overall)"]].map(([k, l]) => (
                  <div key={k}><div style={lbl}>{l}{isEdited(k) && editedDot}</div><input value={bd[k] || ""} inputMode="numeric" onChange={(e) => edit({ [k]: e.target.value.replace(/[^0-9]/g, "") })} style={field} /></div>
                ))}
              </div>
              <div><div style={lbl}>Pick grade{isEdited("pickGrade") && editedDot}</div>
                <select value={bd.pickGrade || ""} onChange={(e) => { edit({ pickGrade: e.target.value }); setView({ seg: "pickgrade", step: 0 }); }} style={field}>
                  <option value="">—</option>
                  {PICK_GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div><div style={lbl}>Why (optional, under the grade){isEdited("pickNote") && editedDot}</div><input value={bd.pickNote || ""} onChange={(e) => edit({ pickNote: e.target.value })} style={field} /></div>
            </div>
            )}

            {kind === "draft" && (<div style={section}>
              <div style={head}>The Verdict</div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {VERDICT_ITEMS.map(([k, l]) => (
                  <label key={k} style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 13, fontWeight: 800 }}>
                    <input type="checkbox" checked={bd.verdict[k] !== false} onChange={(e) => edit((ed) => ({ verdict: { ...(ed.verdict || {}), [k]: e.target.checked } }))} /> {l}
                  </label>
                ))}
              </div>
              <div><div style={lbl}>Draft grade{isEdited("grade") && editedDot}</div>
                <select value={bd.grade} onChange={(e) => edit({ grade: e.target.value })} style={field}>
                  <option value="">—</option>
                  {Object.keys(GRADE_SCALE).map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div style={lbl}>Player comp (your pick)</div>
              {bd.comp?.name && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 800 }}>
                  <span style={{ flex: 1 }}>{bd.comp.name} <span style={{ color: "#7a8597", fontWeight: 700 }}>· {bd.comp.pos} · {compLine(bd.comp).toLowerCase()} · {bd.comp.team}</span></span>
                  <button type="button" style={{ ...mini, color: RED }} onClick={() => edit({ comp: null, compPhoto: "", compPhotoPos: undefined })}>✕</button>
                </div>
              )}
              <input value={compSearch} onChange={(e) => setCompSearch(e.target.value)} placeholder={sysComps?.all.length ? `Search all ${sysComps.all.length} ${player?.Position || ""} comps in the system…` : "Search comps in the system…"} style={field} />
              <div style={{ border: "1px solid #d5dce6", borderRadius: 8, maxHeight: 300, overflowY: "auto" }}>
                <div style={{ ...lbl, padding: "7px 10px 3px" }}>{compSearch.trim() ? "Search results" : "Closest matches (Comparison page)"}</div>
                {compRows.map(({ comp: h, match, select }) => {
                  const on = sameComp(bd.comp, h);
                  return (
                    <button key={`${h.year}-${h.pick}-${h.name}`} type="button" aria-pressed={on} onClick={() => { edit({ comp: h, ...(on ? {} : { compPhoto: "", compPhotoPos: undefined }) }); setCompSearch(""); }}
                      style={{ display: "flex", gap: 8, alignItems: "baseline", width: "100%", textAlign: "left", padding: "7px 10px", border: "none", borderTop: "1px solid #eef1f5", background: on ? "#fff4dd" : "none", cursor: "pointer", fontWeight: 800, fontSize: 13 }}>
                      <span style={{ flex: 1, minWidth: 0 }}>{h.name} <span style={{ color: "#7a8597", fontWeight: 700 }}>· {h.year} Rd {h.round} #{h.pick} · {h.team} · {h.school}</span></span>
                      <span style={{ color: UI_BLUE, whiteSpace: "nowrap" }}>{on ? "✓ " : ""}{select ? "★ Select" : match != null ? `${match}%` : ""}</span>
                    </button>
                  );
                })}
                {!compRows.length && <div style={{ padding: "7px 10px", fontSize: 13, fontWeight: 700, color: "#7a8597" }}>
                  {!sysComps ? "Loading…" : sysComps.failed ? "Couldn't load the comps. ↻ to try again." : compSearch.trim() ? "Nobody in the system by that name at his position." : "No matches yet. Search to pick one."}
                </div>}
              </div>
              {bd.comp?.name && (() => {
                // His cutout on the comp chip (user, 2026-12-10): a PNG with the background removed, pasted as a link (imgur, like Content → Photos).
                const pos = { ...DEFAULT_COMP_POS, ...(bd.compPhotoPos || {}) };
                const showComp = () => { if (view.seg !== "verdict") setView({ seg: "verdict", step: verdictShown(bd).length }); };
                const setPos = (v) => { edit({ compPhotoPos: v }); showComp(); };
                return (
                  <div style={{ display: "grid", gap: 6 }}>
                    <div style={lbl}>Comp cutout (PNG link, background removed){(isEdited("compPhoto") || isEdited("compPhotoPos")) && editedDot}</div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      {bd.compPhoto && <img src={bd.compPhoto} alt="" style={{ width: 44, height: 44, objectFit: "contain", borderRadius: 6, background: "repeating-conic-gradient(#e9edf2 0% 25%, #fff 0% 50%) 50% / 10px 10px" }} />}
                      <input value={bd.compPhoto || ""} onChange={(e) => { edit({ compPhoto: e.target.value.trim() }); showComp(); }} placeholder="https://i.imgur.com/xxxx.png" style={{ ...field, flex: 1 }} />
                      {bd.compPhoto && <button type="button" style={{ ...mini, color: RED }} onClick={() => edit({ compPhoto: "", compPhotoPos: undefined })}>✕</button>}
                    </div>
                    {bd.compPhoto && [["s", "Size", 0.5, 3, (v) => `${Math.round(v * 100)}%`], ["x", "Left / right", -0.8, 0.8, (v) => `${Math.round(v * 100)}`], ["y", "Up / down", -0.5, 2, (v) => `${Math.round(v * 100)}`]].map(([k, l, min, max, show]) => (
                      <div key={k} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: "#5f6b7a", width: 78 }}>{l}</span>
                        <input type="range" min={min} max={max} step={0.01} value={pos[k]} style={{ flex: 1 }} onChange={(e) => setPos({ ...pos, [k]: Number(e.target.value) })} />
                        <span style={{ fontSize: 12, fontWeight: 800, width: 40 }}>{show(pos[k])}</span>
                      </div>
                    ))}
                    {bd.compPhoto && <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={() => setPos(undefined)}>Reset position</button>}
                  </div>
                );
              })()}
              <div><div style={lbl}>Why the comp (optional)</div><input value={bd.compNote || ""} onChange={(e) => edit({ compNote: e.target.value })} style={field} /></div>
              {simOn(bd) ? (<>
                <div style={lbl}>Draft Sim · where fans draft him (live — ↻ to update)</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a" }}>
                  {bd.sim.teams.map((x) => `${teamNameFromAbbr(x.t)} ${x.pct}%`).join(" · ")}<br />Average pick {bd.sim.avg} · {bd.sim.n.toLocaleString()} fan picks
                </div>
              </>) : (<>
              <div style={lbl}>Team fits (not enough Draft Sim picks for him yet){isEdited("fits") && editedDot}</div>
              {Array.from({ length: MAX_FITS }, (_, i) => (
                <div key={i}>{teamSelect(bd.fits[i], (v) => { const l = [...(bd.fits || [])]; l[i] = v; edit({ fits: l.filter((x, j) => x || j < i) }); }, `Fit ${i + 1}`)}</div>
              ))}
              </>)}
            </div>)}

            <div style={section}>
              <div style={head}>Community</div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#5f6b7a" }}>
                {bd.community?.count ? `${bd.community.count} evaluations · ${gradeLabel(bd.community.avg) || "no grade"} (live — ↻ to update)` : "No community evaluations yet — the card asks viewers to be first."}
              </div>
              <div><div style={lbl}>Call to action{isEdited("cta") && editedDot}</div><input value={bd.cta || ""} onChange={(e) => edit({ cta: e.target.value })} style={field} /></div>
              <div style={lbl}>Viewer copy (description / pinned comment)</div>
              <textarea readOnly value={viewerCopy} rows={3} style={{ ...field, fontWeight: 600, resize: "vertical" }} />
              <button type="button" style={{ ...btn(false), justifySelf: "start", padding: "4px 10px" }} onClick={() => copy(viewerCopy, "Viewer copy")}>Copy viewer copy</button>
            </div>

            <div style={section}>
              <div style={head}>Run sheet · {clock(chapters.total)}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                {segsOf(bd).map((s) => (
                  <div key={s.key}><div style={lbl}>{s.label.toLowerCase()} (s)</div>
                    <input type="number" min={0} value={times[s.key]} onChange={(e) => edit({ times: { ...times, [s.key]: Number(e.target.value) || 0 } })} style={field} />
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 12, fontWeight: 800, color: chapters.recorded ? "#1f7a3a" : "#8a5a00" }}>
                {chapters.recorded
                  ? `Chapters from your recording and your edits (EDIT → the section starts).${chapters.missing.length ? ` Not set there yet: ${chapters.missing.join(", ")}.` : ""}`
                  : "Estimated from the times above — once the face cam is in and the sections are set in EDIT, these are the real starts."}
              </div>
              <textarea readOnly value={chapters.text} rows={Math.min(14, chapters.text.split("\n").length + 1)} style={{ ...field, fontFamily: "monospace", fontWeight: 600, resize: "vertical" }} />
              <button type="button" style={{ ...btn(false), justifySelf: "start", padding: "4px 10px" }} onClick={() => copy(chapters.text, "Chapters")}>Copy chapters</button>
            </div>
          </>
        )}
      </div>

      {/* ── Preview ── */}
      <div style={{ display: "grid", gap: 10, position: "sticky", top: 12 }}>
        {!bd && <div style={{ ...section, color: "#7a8597", fontWeight: 800, fontSize: 14 }}>Search a prospect to start his breakdown.</div>}
        {bd && (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
              {chips.map((e) => {
                const on = e === current();
                const tint = e.seg === "strengths" ? GREEN : e.seg === "weaknesses" ? RED : "#1b2230";
                return (
                  <button key={`${e.n}-${e.id}`} type="button" onClick={() => setView({ seg: e.seg, step: e.step, kind: e.kind })} title={fileName(bd, e)}
                    style={{ fontSize: 11, fontWeight: 800, borderRadius: 999, padding: "4px 10px", cursor: "pointer", maxWidth: 210, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                      border: `1px solid ${on ? UI_BLUE : e.kind === "mov" ? UI_GOLD : "#d5dce6"}`, background: on ? UI_BLUE : e.kind === "mov" ? "#fff8ea" : "#fff", color: on ? "#fff" : tint }}>
                    {e.thumb ? "★ Thumbnail" : <>{String(e.n).padStart(2, "0")} {e.kind === "mov" ? "▶ " : ""}{e.label}</>}
                  </button>
                );
              })}
            </div>
            {/* A checkerboard behind, so the transparent windows show as such. */}
            <div style={{ borderRadius: 10, overflow: "hidden", border: "1px solid #d5dce6", background: "repeating-conic-gradient(#e9edf2 0% 25%, #fff 0% 50%) 50% / 24px 24px" }}>
              <canvas ref={canvasRef} width={W} height={H} onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd}
                style={{ width: "100%", display: "block", cursor: dragSeg ? "move" : "default", touchAction: dragSeg ? "none" : "auto" }} />
            </div>
            {/* The side ads are managed in EDIT → Side panel (user, 2026-12-08), on the video's real times. */}
            {!portalTab && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12, fontWeight: 800, color: "#5f6b7a" }}>
                <span style={head}>Side panel ads</span>
                <span>{placedAds(bd).length} ad{placedAds(bd).length === 1 ? "" : "s"}{!sideAds ? " · defaults" : ""} · every player's video</span>
                <button type="button" style={{ ...mini, fontSize: 12 }} onClick={() => setStudio("side")}>Manage in EDIT → Side panel</button>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" onClick={save} disabled={!!busy} style={btn(true)}>{busy === "save" ? "Saving…" : dirty ? "Save edits •" : "Save edits"}</button>
              {current()?.kind === "mov" && <button type="button" onClick={play} disabled={playing || !!busy} style={btn(false)}>▶ Play</button>}
              <button type="button" onClick={downloadOne} disabled={!!busy} style={btn(false)}>{busy === "one" ? "Making it…" : `Download ${current()?.kind === "mov" ? "this clip" : "this still"}`}</button>
              <button type="button" onClick={downloadAll} disabled={!!busy} style={btn(false)}>Download all {seq.length} files</button>
              <button type="button" onClick={() => downloadOne(THUMB)} disabled={!!busy} style={btn(false)}>Download thumbnail</button>
              {!portalMode(bd) && <button type="button" onClick={downloadBadge} disabled={!!busy} style={btn(false)} title="The DRAFT BREAKDOWN badge alone, transparent — for the videos' corner">Download corner badge</button>}
              <button type="button" onClick={() => setStudio("script")} disabled={!!busy} style={btn(false)} title="Write the video's script by section — his stats beside it, the length at 150 words a minute">SCRIPT</button>
              <button type="button" onClick={() => setStudio("facecam")} disabled={!!busy} style={{ ...btn(true), background: UI_GOLD, borderColor: UI_GOLD, color: "#00264d" }} title="Edit the video: drop in your face cam takes and trim them, set when each section starts, add his plays (wash any that aren't), export an MP4">EDIT</button>
              <button type="button" onClick={() => setStreamWin(true)} disabled={!!busy} style={btn(false)} title="A 1920×1080 stream window: this frame with his film (washed) in the film window — pop it out for OBS">📺 Stream window</button>
              <select value={fps} onChange={(e) => setFps(Number(e.target.value))} style={{ ...field, width: "auto" }} title="The clips' frame rate">
                {[30, 60].map((n) => <option key={n} value={n}>{n} fps</option>)}
              </select>
              {msg && <span style={{ fontSize: 12, fontWeight: 800, color: "#5f6b7a" }}>{msg}</span>}
            </div>
            {prog && (
              <div style={{ border: `2px solid ${UI_BLUE}`, borderRadius: 10, padding: "10px 12px", background: "#f4f8fd", display: "grid", gap: 6 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 14, fontWeight: 900, color: UI_BLUE }}>Downloading item {prog.i}/{prog.n}</span>
                  <span style={{ fontSize: 13, fontWeight: 800, color: "#1b2230" }}>{prog.name}</span>
                  {prog.status && <span style={{ fontSize: 12, fontWeight: 700, color: "#5f6b7a" }}>{prog.status}</span>}
                </div>
                <div style={{ height: 8, borderRadius: 4, background: "#dbe5f1", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${((prog.i - 1) / prog.n) * 100}%`, background: UI_BLUE, transition: "width 0.3s" }} />
                </div>
              </div>
            )}
            <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597", lineHeight: 1.5 }}>
              {current() && <>This file: <b style={{ color: "#1b2230" }}>{fileName(bd, current())}</b>. </>}
              Files are numbered in show order — drop them into Premiere in that order. Each ▶ clip (.mov, ProRes 4444 with transparency) animates in and ends exactly on the still after it, which holds while you talk. Film window 1440×810 at x 36, y 150 (1080p footage at 75%); face cam 384×216 at x 1500, y 36 (a 1080p webcam at 20%).
            </div>
          </>
        )}
      </div>
    </div>
  );
}
