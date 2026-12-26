// src/utils/video/holderVideo.js
//
// Holder Videos (user, 2026-12-25): a generated ~1:25 video for a player's
// page that plays (through Mediavine, ads included) until a real King Cold
// video ("KC Video") with a Mediavine id replaces it. Admin → Videos →
// Generate (components/admin/HolderVideos.jsx) renders it to an MP4 for
// the Mediavine upload.
//
// The Draft Breakdown's backbone, full screen, no voice, no film:
//   Title → Background (measurables, recruiting, season stats) → Community
//   (draft grade, board rank, strengths / weaknesses) → Position board (the
//   guys ahead of / behind him) → Draft Sim (the draft's feel: the clock,
//   the pick, the teams fans take him for) → Grade him yourself.
// Site look: blue and gold, school colors only as accents; Bebas Neue /
// Barlow Condensed / Montserrat (the On the Clock fonts). Every number is
// stamped with its month ("DECEMBER 2026") — an upload can't change later.
//
// Deterministic: drawHolder(ctx, hv, imgs, t) draws second t from nothing,
// so preview scrubbing and the export are the same frames.
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { getSiteSnapshot } from "../siteSnapshots";
import { fetchNflBranding } from "../draftProfileData";
import { communityAverage } from "../gradeWindow";
import { GRADE_SCALE, gradeLabel, gradeLook } from "../gradeScale";
import { teamNameFromAbbr } from "../../components/MarginAds";
import { defaultStats, espnIdFor, espnStats, loadImage, statOptions } from "../../components/AdminSideGraphics";
import WeDraftLogo from "../../assets/Logo2.png";

export const W = 1920;
export const H = 1080;
const BLUE = "#0055a5";
const NAVY = "#0a1f3d";
const DEEP = "#06142a";
const GOLD = "#f6a21d";
const GREEN = "#1e9e57";
const RED = "#d23c3c";
const DISP = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const BODY = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const HEAVY = '"Montserrat", "Arial Black", sans-serif';
const disp = (s) => `${s}px ${DISP}`;
const body = (s, w = 700) => `${w} ${s}px ${BODY}`;
const heavy = (s, it = false) => `${it ? "italic " : ""}900 ${s}px ${HEAVY}`;
const FONTS_CSS = "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700;800&family=Bebas+Neue&family=Montserrat:ital,wght@0,900;1,900&display=block";

// ── The timeline (seconds) ──
export const SCENES = [
  { key: "title", label: "Title", at: 0 },
  { key: "background", label: "Background", at: 6 },
  { key: "community", label: "Community", at: 22 },
  { key: "board", label: "Position board", at: 42 },
  { key: "sim", label: "Draft Sim", at: 56 },
  { key: "end", label: "Grade him yourself", at: 79 },
];
export const HOLDER_LEN = 86;
const WIPE = 0.9; // the gold wipe between scenes
export const DEFAULT_POS = { x: 1390, y: H + 40, s: 1 };
export const THUMB_AT = 4.5;

let fontsReady = null;
export function ensureHolderFonts() {
  if (fontsReady) return fontsReady;
  fontsReady = new Promise((resolve) => {
    const load = () => Promise.all([disp(40), body(30, 800), body(30, 700), body(30, 600), heavy(40), heavy(40, true)].map((f) => document.fonts.load(f))).then(resolve, resolve);
    if (document.querySelector(`link[href="${FONTS_CSS}"]`)) { load(); return; }
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = FONTS_CSS;
    link.onload = load;
    link.onerror = resolve;
    document.head.appendChild(link);
    setTimeout(resolve, 5000);
  });
  return fontsReady;
}

// "December 2026" for a date.
export const monthLabel = (d = new Date()) => d.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "America/New_York" });
export const monthKey = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit" }).format(d);

const heightText = (raw) => {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/'/.test(s)) return s.replace(/\s+/g, "");
  const n = Number(s);
  return n > 0 ? `${Math.floor(n / 12)}'${Math.round(n % 12)}"` : s;
};
const ageOf = (b) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b || ""))) return null;
  const [y, m, d] = b.split("-").map(Number);
  const now = new Date();
  let a = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) a -= 1;
  return a;
};

// The community's read on him (as the player page counts it; Draft Breakdowns' communityOf).
async function communityOf(p) {
  const snap = await getDocs(collection(db, "players", p.id, "evaluations")).catch(() => null);
  const evals = snap ? snap.docs.map((d) => d.data()) : [];
  const sC = {};
  const wC = {};
  evals.forEach((e) => {
    (e.strengths || []).forEach((t) => { sC[t] = (sC[t] || 0) + 1; });
    (e.weaknesses || []).forEach((t) => { wC[t] = (wC[t] || 0) + 1; });
  });
  const total = evals.filter((e) => e.grade !== "Watchlist" || (e.strengths?.length || 0) + (e.weaknesses?.length || 0) > 0).length || 1;
  const top = (c, other, strict, n) => Object.entries(c).filter(([t, k]) => (strict ? k > (other[t] ?? -1) : k >= (other[t] ?? -1)))
    .sort((a, b) => b[1] - a[1]).slice(0, n).map(([term, k]) => ({ term, pct: Math.round((k / total) * 100), share: k / total }));
  // Written public evaluations, newest first (We-Draft TV's player card shows a
  // couple; the caller screens them — pages/TvPage.jsx).
  const written = evals.filter((e) => e.visibility === "public" && String(e.evaluation || "").trim())
    .map((e) => ({ uid: e.uid || "", grade: e.grade || "", text: String(e.evaluation).trim(), at: e.updatedAt?.toMillis?.() || 0 }))
    .sort((a, b) => b.at - a.at);
  return { count: evals.length, avg: evals.length ? communityAverage(evals, p.Eligible, GRADE_SCALE) : null, strengths: top(sC, wC, false, 5), weaknesses: top(wC, sC, true, 3), written };
}

/**
 * Everything live for his video: { player, school, community, board, sim, stats, ... }.
 * settings: { photo, pos } (Admin's saved choice).
 */
export async function loadHolder(p) {
  const read = (ref) => getDoc(ref).then((x) => (x.exists() ? x.data() : null)).catch(() => null);
  const [schoolSnap, photos, community, classSnap, simSnap, nfl] = await Promise.all([
    getDocs(query(collection(db, "schools"), where("School", "==", p.School || ""), limit(1))).catch(() => null),
    read(doc(db, "playerPhotos", p.id)),
    communityOf(p),
    getSiteSnapshot(`class_${p.Eligible}_${p.Position}`),
    getSiteSnapshot(`simPlayers_${p.Eligible}`),
    fetchNflBranding().catch(() => ({})),
  ]);
  const s = schoolSnap?.docs?.[0]?.data() || {};
  const rows = classSnap?.rows || [];
  const i = rows.findIndex((r) => r.i === p.id);
  // Five rows of his position's board: him and the guys around him (two
  // ahead, two behind — top of the board: him first; bottom: him last).
  const from = i < 0 ? 0 : Math.max(0, Math.min(i - 2, rows.length - 5));
  const board = i < 0 ? null : {
    pr: i + 1, cr: rows[i].cr ?? null, of: rows.length,
    rows: rows.slice(from, from + 5).map((r, k) => ({ rank: from + k + 1, id: r.i, slug: r.sl || "", first: r.F, last: r.L, school: r.s, logo: r.lg || r.ld || "", cr: r.cr ?? null, me: r.i === p.id })),
  };
  const me = simSnap?.players?.[p.id] || null;
  const sim = me && me.n >= 5 ? {
    n: me.n, avg: me.avg, med: me.med, lo: me.lo, hi: me.hi,
    r1: me.r?.[0] ? Math.round((me.r[0] / me.n) * 100) : 0,
    teams: (me.t || []).slice(0, 3).map(({ t, n }) => {
      const b = nfl?.[t] || {};
      return { abbr: t, name: teamNameFromAbbr(t) || [b.City, b.Team].filter(Boolean).join(" ") || t, nick: b.Team || t, pct: Math.round((n / me.n) * 100), c1: b.Color1 || NAVY, c2: b.Color2 || GOLD, logo: b.Logo1 || b.LogoDark || "" };
    }),
  } : null;
  // Last season's stats (ESPN), as the breakdown's background card.
  let stats = [];
  let statsTitle = "";
  try {
    const ath = await espnIdFor(p, s.CFBDTeamId, photos);
    const espn = ath ? await espnStats("college-football", ath.id) : null;
    const season = espn?.years?.[espn.years.length - 1] || "";
    if (espn && season) {
      stats = defaultStats(statOptions(espn, season, null), p.Position).slice(0, 4).map(({ label, value }) => ({ label, value }));
      statsTitle = `${season} SEASON`;
    }
  } catch { /* no stats: the tiles just don't show */ }
  const grade = community.avg != null ? gradeLabel(community.avg) : null;
  return {
    id: p.id, slug: p.Slug || "", first: p.First || "", last: p.Last || "", pos: p.Position || "", school: p.School || "", cls: String(p.Eligible || ""),
    c1: s.Color1 || BLUE, c2: s.Color2 || GOLD, logo: s.LogoDark || s.Logo1 || "", logoLight: s.Logo1 || s.LogoDark || "",
    headshot: photos?.headshot?.url || "", actions: (photos?.action || []).map((a) => a.url).filter(Boolean),
    facts: {
      height: heightText(p.Height), weight: p.Weight ? `${p.Weight}` : "", age: ageOf(p.Birthday),
      stars: Number(p.RecruitStars) || 0, rank: p.RecruitRank || "", recruitYear: p.RecruitYear || "", hs: p.HighSchool || "", state: p.State || "",
    },
    stats, statsTitle, community: { ...community, grade }, board, sim,
  };
}

/** The pictures the frames use. photo: the action shot picked (else his first). */
export async function holderImages(hv, photo) {
  const nfl = hv.sim?.teams || [];
  const [cutout, logo, logoLight, headshot, wd, teamLogos, rowLogos] = await Promise.all([
    loadImage(photo || hv.actions[0] || hv.headshot), loadImage(hv.logo), loadImage(hv.logoLight), loadImage(hv.headshot), loadImage(WeDraftLogo),
    Promise.all(nfl.map((t) => loadImage(t.logo))), Promise.all((hv.board?.rows || []).map((r) => loadImage(r.logo))),
  ]);
  return { cutout, logo, logoLight, headshot, wd, teamLogos, rowLogos };
}

// ── Drawing helpers ──
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (p) => 1 - (1 - p) ** 3;
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const easeBack = (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
const ph = (t, a, b) => ease(clamp01((t - a) / (b - a)));
const pop = (t, a, b) => easeBack(clamp01((t - a) / (b - a)));
const alpha = (hex, a) => {
  const h = String(hex || "#000000").replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const lum = (hex) => {
  const h = String(hex || "#000000").replace("#", "");
  const n = parseInt(h, 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
// A school / team color that shows on navy (black → the other one, else gold).
const onNavy = (a, b) => [a, b].find((c) => c && lum(c) > 0.04 && lum(c) < 0.9) || GOLD;
function rr(ctx, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y); ctx.arcTo(x + w, y, x + w, y + h, k); ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k); ctx.arcTo(x, y, x + w, y, k); ctx.closePath();
}
function fitFont(ctx, text, maxW, size, min, f) {
  let s = size;
  ctx.font = f(s);
  while (s > min && ctx.measureText(text).width > maxW) { s -= 2; ctx.font = f(s); }
  return s;
}
function contain(ctx, img, x, y, w, h, a = 1) {
  if (!img) return;
  const k = Math.min(w / img.width, h / img.height);
  const dw = img.width * k;
  const dh = img.height * k;
  ctx.save(); ctx.globalAlpha *= a;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}
function withAlpha(ctx, a, fn) { if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; fn(); ctx.restore(); }
function slide(ctx, p, dx, dy, fn) { if (p <= 0) return; ctx.save(); ctx.globalAlpha *= clamp01(p * 1.4); ctx.translate(dx * (1 - p), dy * (1 - p)); fn(); ctx.restore(); }
function scaleAt(ctx, s, cx, cy, fn) { ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); fn(); ctx.restore(); }

// The site ground: navy → blue light, gold halftone, slow drifting light streaks.
function ground(ctx, t, tint = BLUE) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, DEEP); g.addColorStop(0.55, NAVY); g.addColorStop(1, alpha(tint, 0.9));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Halftone dots, bottom left → fading up.
  ctx.save();
  for (let y = H - 10; y > H - 420; y -= 22) {
    const k = (H - y) / 420;
    for (let x = 10 + ((y / 22) % 2) * 11; x < 900; x += 22) {
      const r = (1 - k) * 4.2 * (1 - x / 1100);
      if (r <= 0.3) continue;
      ctx.fillStyle = alpha(GOLD, 0.16);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  // Two light beams crossing slowly.
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  [[0.6, -0.35, 0.05], [1.4, 0.28, 0.035]].forEach(([x0, ang, a], i) => {
    const sx = W * x0 + Math.sin(t * 0.35 + i * 2) * 180;
    ctx.save(); ctx.translate(sx, -100); ctx.rotate(ang);
    const bg = ctx.createLinearGradient(-160, 0, 160, 0);
    bg.addColorStop(0, "rgba(255,255,255,0)"); bg.addColorStop(0.5, `rgba(255,255,255,${a})`); bg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = bg; ctx.fillRect(-160, 0, 320, 1800);
    ctx.restore();
  });
  ctx.restore();
}

// Bottom stamp: the month the numbers are from + the site.
function stamp(ctx, hv, month, a = 1) {
  withAlpha(ctx, a, () => {
    ctx.font = body(26, 800);
    const txt = `COMMUNITY DATA · ${String(month).toUpperCase()}`;
    const w = ctx.measureText(txt).width + 40;
    rr(ctx, 40, H - 74, w, 42, 21); ctx.fillStyle = "rgba(0,0,0,0.38)"; ctx.fill();
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(62, H - 53, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(txt, 76, H - 52);
  });
}
function wdMark(ctx, imgs, a = 1) { contain(ctx, imgs.wd, W - 250, H - 96, 210, 66, a * 0.95); }

// His action shot: placed (pos = bottom-center x/y + scale), drop shadow, a
// slow push in (k: 0 → 1 over the scene).
function drawCutout(ctx, img, pos, push = 0, a = 1) {
  if (!img || a <= 0) return;
  const h0 = 1000 * (pos.s || 1) * (1 + 0.035 * push);
  const w0 = (img.width / img.height) * h0;
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.shadowColor = "rgba(0,8,24,0.55)"; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18;
  ctx.drawImage(img, pos.x - w0 / 2, pos.y - h0, w0, h0);
  ctx.restore();
}

// A scene's own clock, and how far its exit wipe has gone.
const sceneAt = (key) => SCENES.find((s) => s.key === key).at;
const sceneStop = (key) => { const i = SCENES.findIndex((s) => s.key === key); return SCENES[i + 1]?.at ?? HOLDER_LEN; };

// ── Scenes ──
function sceneTitle(ctx, hv, imgs, t, pos, month) {
  // t: 0 → (background takes over at 6; the title's pieces stay into it).
  ground(ctx, t);
  // School logo watermark, huge, behind him.
  withAlpha(ctx, 0.1 * ph(t, 0.2, 1.4), () => contain(ctx, imgs.logo, 980, 60, 900, 900));
  // Gold slash.
  const sp = ph(t, 0.1, 0.9);
  ctx.save();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(1040 - 300 * (1 - sp), H); ctx.lineTo(1240 - 300 * (1 - sp), 0); ctx.lineTo(1262 - 300 * (1 - sp), 0); ctx.lineTo(1062 - 300 * (1 - sp), H); ctx.closePath();
  ctx.globalAlpha = 0.9 * sp; ctx.fill();
  ctx.restore();
  // Him: rises in.
  const cp = ph(t, 0.3, 1.5);
  drawCutout(ctx, imgs.cutout, { ...pos, y: pos.y + 140 * (1 - cp) }, clamp01(t / 20), cp);
  titleText(ctx, hv, imgs, t, month);
}
function titleText(ctx, hv, imgs, t, month, x0 = 110) {
  const eye = ph(t, 0.9, 1.5);
  slide(ctx, eye, -60, 0, () => {
    ctx.font = body(34, 800); ctx.fillStyle = GOLD; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillText(`${hv.cls} NFL DRAFT PROSPECT`, x0, 330);
    ctx.fillRect(x0, 346, 80 * eye, 5);
  });
  // FIRST slams, LAST slams after.
  const f = pop(t, 1.1, 1.6);
  const l = pop(t, 1.4, 1.95);
  const first = hv.first.toUpperCase();
  const last = hv.last.toUpperCase();
  ctx.textBaseline = "alphabetic";
  withAlpha(ctx, clamp01(f * 2), () => scaleAt(ctx, 1.4 - 0.4 * f, x0, 470, () => {
    const s = fitFont(ctx, first, 860, 150, 70, (k) => heavy(k));
    ctx.font = heavy(s); ctx.fillStyle = "#fff"; ctx.fillText(first, x0, 330 + 40 + s * 0.8);
  }));
  withAlpha(ctx, clamp01(l * 2), () => scaleAt(ctx, 1.4 - 0.4 * l, x0, 620, () => {
    const s = fitFont(ctx, last, 880, 190, 80, (k) => heavy(k));
    ctx.font = heavy(s); ctx.fillStyle = GOLD; ctx.fillText(last, x0, 330 + 40 + 150 * 0.8 + 18 + s * 0.8);
  }));
  // Flash on the slam.
  const fl = Math.max(0, 1 - Math.abs(t - 1.95) / 0.18);
  if (fl > 0) withAlpha(ctx, fl * 0.35, () => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); });
  // School chip + position.
  const cp = ph(t, 2.1, 2.7);
  slide(ctx, cp, -40, 0, () => {
    const y = 720;
    rr(ctx, x0, y, 112, 112, 56); ctx.fillStyle = "#fff"; ctx.fill();
    contain(ctx, imgs.logoLight || imgs.logo, x0 + 16, y + 16, 80, 80);
    ctx.font = disp(70); ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(`${hv.pos} · ${hv.school.toUpperCase()}`, x0 + 136, y + 60);
  });
  stamp(ctx, hv, month, ph(t, 2.6, 3.2));
  wdMark(ctx, imgs, ph(t, 2.6, 3.2));
}

function tile(ctx, x, y, w, h, label, value, p, accent = GOLD) {
  slide(ctx, p, 0, 40, () => {
    rr(ctx, x, y, w, h, 14); ctx.fillStyle = "rgba(255,255,255,0.08)"; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.16)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = accent; ctx.fillRect(x, y + 18, 6, h - 36);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.font = body(24, 800); ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.fillText(label.toUpperCase(), x + 26, y + 40);
    const s = fitFont(ctx, String(value), w - 44, 64, 30, disp);
    ctx.font = disp(s); ctx.fillStyle = "#fff"; ctx.fillText(String(value), x + 26, y + h - 22);
  });
}
function star(ctx, cx, cy, r, fill) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const k = i % 2 ? r * 0.45 : r;
    ctx.lineTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k);
  }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

function sceneBackground(ctx, hv, imgs, t, pos, month) {
  // t: seconds into the background (0 → 16). The title shrinks up to a header.
  ground(ctx, t + 6);
  withAlpha(ctx, 0.1, () => contain(ctx, imgs.logo, 980, 60, 900, 900));
  drawCutout(ctx, imgs.cutout, pos, clamp01((t + 6) / 20));
  // Left panel behind the facts.
  const pp = ph(t, 0, 0.8);
  ctx.save();
  const pg = ctx.createLinearGradient(0, 0, 1150, 0);
  pg.addColorStop(0, "rgba(4,14,32,0.88)"); pg.addColorStop(0.8, "rgba(4,14,32,0.6)"); pg.addColorStop(1, "rgba(4,14,32,0)");
  ctx.globalAlpha = pp; ctx.fillStyle = pg; ctx.fillRect(0, 0, 1150, H);
  ctx.restore();
  // Header: name small.
  const hp = ph(t, 0.1, 0.8);
  slide(ctx, hp, 0, -30, () => {
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.font = body(30, 800); ctx.fillStyle = GOLD; ctx.fillText("PLAYER BACKGROUND", 110, 120);
    ctx.font = heavy(78); ctx.fillStyle = "#fff";
    const first = `${hv.first.toUpperCase()} `;
    ctx.fillText(first, 110, 205);
    const fw = ctx.measureText(first).width;
    ctx.fillStyle = GOLD; ctx.fillText(hv.last.toUpperCase(), 110 + fw, 205);
    ctx.font = body(34, 700); ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText(`${hv.pos} · ${hv.school.toUpperCase()} · CLASS OF ${hv.cls}`, 110, 252);
  });
  // Measurables.
  const F = hv.facts;
  const tiles = [["Height", F.height], ["Weight", F.weight ? `${F.weight} LBS` : ""], ["Age", F.age ? `${F.age}` : ""], ["Draft class", hv.cls]].filter(([, v]) => v);
  tiles.forEach(([l, v], i) => tile(ctx, 110 + i * 232, 300, 212, 132, l, v, ph(t, 0.7 + i * 0.15, 1.3 + i * 0.15)));
  // Recruiting.
  let y = 480;
  if (F.stars || F.hs) {
    const rp = ph(t, 2.2, 2.9);
    slide(ctx, rp, -40, 0, () => {
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.font = body(26, 800); ctx.fillStyle = "rgba(255,255,255,0.65)"; ctx.fillText("RECRUITING", 110, y + 26);
      for (let i = 0; i < 5; i += 1) {
        const sp = pop(t, 2.5 + i * 0.12, 2.85 + i * 0.12);
        const sx = 132 + i * 50;
        const sy = y + 70;
        const fill = i < F.stars ? GOLD : "rgba(255,255,255,0.18)";
        if (sp > 0) scaleAt(ctx, sp, sx, sy, () => star(ctx, sx, sy, 22, fill));
      }
      ctx.font = disp(52); ctx.fillStyle = "#fff";
      const line = [F.rank ? `NO. ${F.rank} NATIONALLY` : "", F.recruitYear ? `(${F.recruitYear})` : ""].filter(Boolean).join(" ");
      ctx.fillText(line, 380, y + 88);
      if (F.hs) { ctx.font = body(30, 700); ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.fillText(`${F.hs}${F.state ? ` · ${F.state}` : ""} HIGH SCHOOL`.toUpperCase(), 110, y + 138); }
    });
    y += 190;
  }
  // Season stats.
  if (hv.stats.length) {
    const sp = ph(t, 4.2, 4.8);
    slide(ctx, sp, -40, 0, () => {
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.font = body(26, 800); ctx.fillStyle = "rgba(255,255,255,0.65)"; ctx.fillText(hv.statsTitle, 110, y + 26);
    });
    hv.stats.forEach((s, i) => tile(ctx, 110 + i * 232, y + 44, 212, 132, s.label, s.value, ph(t, 4.5 + i * 0.18, 5.1 + i * 0.18), onNavy(hv.c1, hv.c2)));
  }
  stamp(ctx, hv, month);
  wdMark(ctx, imgs);
}

// Grade badge: the round, as the player page colors it.
function gradeBadge(ctx, label, x, y, w, p) {
  const look = gradeLook(label) || { bg: "#5F5E5A", border: "#444441" };
  const parts = String(label || "").toUpperCase().split(" ");
  const q = /^(EARLY|MIDDLE|LATE)$/.test(parts[0]) ? parts.shift() : "";
  scaleAt(ctx, 0.6 + 0.4 * p, x + w / 2, y + 110, () => withAlpha(ctx, clamp01(p * 2), () => {
    rr(ctx, x, y, w, 220, 22); ctx.fillStyle = look.bg; ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = look.border; ctx.stroke();
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#fff";
    if (q) { ctx.font = body(36, 800); ctx.fillText(q, x + w / 2, y + 62); }
    const main = parts.join(" ");
    const s = fitFont(ctx, main, w - 40, 104, 50, disp);
    ctx.font = disp(s); ctx.fillText(main, x + w / 2, y + (q ? 168 : 140));
  }));
}
function traitList(ctx, title, list, color, x, y, w, t0, t) {
  const hp = ph(t, t0, t0 + 0.5);
  slide(ctx, hp, 0, -20, () => {
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.font = disp(56); ctx.fillStyle = color; ctx.fillText(title, x, y);
    ctx.fillRect(x, y + 12, w * hp, 4);
  });
  list.forEach((it, i) => {
    const p = ph(t, t0 + 0.4 + i * 0.28, t0 + 1 + i * 0.28);
    const ry = y + 40 + i * 96;
    slide(ctx, p, -50, 0, () => {
      rr(ctx, x, ry, w, 80, 12); ctx.fillStyle = "rgba(255,255,255,0.07)"; ctx.fill();
      // Share bar.
      const bw = (w - 6) * Math.min(1, it.pct / 100) * ph(t, t0 + 0.7 + i * 0.28, t0 + 1.8 + i * 0.28);
      rr(ctx, x + 3, ry + 3, Math.max(0, bw), 74, 10); ctx.fillStyle = alpha(color, 0.32); ctx.fill();
      ctx.fillStyle = color; ctx.fillRect(x, ry + 14, 6, 52);
      ctx.textBaseline = "middle"; ctx.textAlign = "left";
      const s = fitFont(ctx, it.term.toUpperCase(), w - 190, 50, 28, disp);
      ctx.font = disp(s); ctx.fillStyle = "#fff"; ctx.fillText(it.term.toUpperCase(), x + 28, ry + 43);
      ctx.textAlign = "right"; ctx.font = body(30, 800); ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillText(`${it.pct}%`, x + w - 24, ry + 42);
    });
  });
}
function sceneCommunity(ctx, hv, imgs, t, pos, month) {
  ground(ctx, t + 22);
  // Him, faded on the right edge.
  drawCutout(ctx, imgs.cutout, { x: 1700, y: H + 60, s: 0.92 * (pos.s || 1) }, 0, 0.16);
  const C = hv.community;
  const hp = ph(t, 0, 0.6);
  slide(ctx, hp, 0, -30, () => {
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.font = body(30, 800); ctx.fillStyle = GOLD; ctx.fillText("WE-DRAFT.COM COMMUNITY", 110, 120);
    ctx.font = heavy(72); ctx.fillStyle = "#fff"; ctx.fillText("WHAT THE SCOUTS SAY", 110, 200);
  });
  // Left: the draft grade, then the board rank.
  const gx = 110;
  slide(ctx, ph(t, 0.5, 1), 0, 20, () => {
    ctx.font = body(28, 800); ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.textAlign = "left"; ctx.fillText("COMMUNITY DRAFT GRADE", gx, 280);
  });
  if (C.grade) gradeBadge(ctx, C.grade, gx, 300, 520, pop(t, 0.8, 1.5));
  if (hv.board) {
    const bp = ph(t, 2, 2.6);
    slide(ctx, bp, 0, 30, () => {
      ctx.font = body(28, 800); ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.textAlign = "left"; ctx.fillText("COMMUNITY BIG BOARD", gx, 590);
      rr(ctx, gx, 610, 520, 200, 22); ctx.fillStyle = "rgba(255,255,255,0.08)"; ctx.fill();
      ctx.strokeStyle = alpha(GOLD, 0.7); ctx.lineWidth = 3; ctx.stroke();
      const n = hv.board.cr ? Math.round(hv.board.cr * ph(t, 2.2, 3.4)) : null;
      ctx.textAlign = "center";
      if (n) {
        ctx.font = disp(30); ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.fillText("OVERALL", gx + 130, 660);
        ctx.font = disp(120); ctx.fillStyle = "#fff"; ctx.fillText(`#${Math.max(1, n)}`, gx + 130, 780);
      }
      ctx.fillStyle = "rgba(255,255,255,0.2)"; ctx.fillRect(gx + 260, 640, 3, 140);
      ctx.font = disp(30); ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.fillText(hv.pos, gx + 390, 660);
      ctx.font = disp(120); ctx.fillStyle = GOLD; ctx.fillText(`#${hv.board.pr}`, gx + 390, 780);
    });
  }
  // Right: strengths, then weaknesses.
  const rx = 760;
  const rw = 560;
  traitList(ctx, "STRENGTHS", C.strengths.slice(0, 5), GREEN, rx, 290, rw, 3.6, t);
  if (C.weaknesses.length) traitList(ctx, "WEAKNESSES", C.weaknesses.slice(0, 3), RED, rx + rw + 40, 290, 440, 7.4, t);
  withAlpha(ctx, ph(t, 9, 10), () => {
    ctx.font = body(24, 700); ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.textAlign = "left";
    ctx.fillText("% OF COMMUNITY EVALUATIONS NAMING EACH TRAIT", rx, 900);
  });
  stamp(ctx, hv, month);
  wdMark(ctx, imgs);
}

function sceneBoard(ctx, hv, imgs, t, pos, month) {
  ground(ctx, t + 42);
  const B = hv.board;
  const hp = ph(t, 0, 0.6);
  slide(ctx, hp, 0, -30, () => {
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.font = body(30, 800); ctx.fillStyle = GOLD; ctx.fillText(`${hv.cls} ${hv.pos} BIG BOARD · COMMUNITY RANKINGS`, 110, 120);
    ctx.font = heavy(72); ctx.fillStyle = "#fff";
    ctx.fillText(B.pr === 1 ? `THE TOP ${hv.pos} IN THE CLASS` : `${hv.pos}${B.pr} IN THE CLASS`, 110, 200);
  });
  // Him, big, on the right.
  drawCutout(ctx, imgs.cutout, { ...pos, x: 1560, s: (pos.s || 1) * 0.95 }, clamp01(t / 14), ph(t, 0.2, 1.2));
  const x = 110;
  const w = 1100;
  const rows = B.rows;
  rows.forEach((r, i) => {
    const y = 260 + i * 130;
    // Others come in top-down; his row lands last with a flash.
    const order = r.me ? rows.length + 0.6 : i;
    const p = ph(t, 0.8 + order * 0.35, 1.4 + order * 0.35);
    slide(ctx, p, -80, 0, () => {
      const me = r.me;
      const glow = me ? 0.5 + 0.5 * Math.sin((t - 3) * 3) : 0;
      if (me) { ctx.save(); ctx.shadowColor = alpha(GOLD, 0.6 + 0.3 * glow); ctx.shadowBlur = 30; }
      rr(ctx, x, y, w, 112, 16); ctx.fillStyle = me ? GOLD : "rgba(255,255,255,0.08)"; ctx.fill();
      if (me) ctx.restore();
      ctx.textBaseline = "middle"; ctx.textAlign = "center";
      ctx.font = disp(76); ctx.fillStyle = me ? NAVY : "rgba(255,255,255,0.85)"; ctx.fillText(String(r.rank), x + 70, y + 60);
      rr(ctx, x + 132, y + 14, 84, 84, 42); ctx.fillStyle = me ? NAVY : "rgba(255,255,255,0.95)"; ctx.fill();
      contain(ctx, me ? imgs.logo : imgs.rowLogos[i], x + 144, y + 26, 60, 60);
      ctx.textAlign = "left";
      ctx.font = heavy(46); ctx.fillStyle = me ? NAVY : "#fff";
      const name = `${r.first} ${r.last}`.toUpperCase();
      const s = fitFont(ctx, name, 560, 46, 26, (k) => heavy(k));
      ctx.font = heavy(s); ctx.fillText(name, x + 244, y + 48);
      ctx.font = body(28, 700); ctx.fillStyle = me ? alpha(NAVY, 0.8) : "rgba(255,255,255,0.65)"; ctx.fillText(String(r.school || "").toUpperCase(), x + 244, y + 86);
      if (r.cr) {
        ctx.textAlign = "right";
        ctx.font = body(26, 800); ctx.fillStyle = me ? alpha(NAVY, 0.75) : "rgba(255,255,255,0.6)"; ctx.fillText("OVERALL", x + w - 30, y + 36);
        ctx.font = disp(60); ctx.fillStyle = me ? NAVY : "#fff"; ctx.fillText(`#${r.cr}`, x + w - 30, y + 78);
      }
    });
  });
  stamp(ctx, hv, month);
  wdMark(ctx, imgs);
}

// ── Draft Sim: the draft's feel, not the sim's screens ──
function stage(ctx, t) {
  // Dark arena, blue haze, sweeping spotlights.
  const g = ctx.createRadialGradient(W / 2, H * 0.15, 100, W / 2, H * 0.4, 1300);
  g.addColorStop(0, "#123a73"); g.addColorStop(0.5, "#071a38"); g.addColorStop(1, "#020812");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < 4; i += 1) {
    const base = i < 2 ? 260 + i * 260 : W - 260 - (i - 2) * 260;
    const ang = Math.sin(t * 0.7 + i * 1.7) * 0.32 + (i < 2 ? 0.18 : -0.18);
    ctx.save(); ctx.translate(base, -40); ctx.rotate(ang);
    const sg = ctx.createLinearGradient(0, 0, 0, 1300);
    sg.addColorStop(0, "rgba(190,215,255,0.22)"); sg.addColorStop(1, "rgba(190,215,255,0)");
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(18, 0); ctx.lineTo(230, 1300); ctx.lineTo(-230, 1300); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  // Stage floor glow.
  const fg = ctx.createLinearGradient(0, H - 260, 0, H);
  fg.addColorStop(0, "rgba(246,162,29,0)"); fg.addColorStop(1, "rgba(246,162,29,0.16)");
  ctx.fillStyle = fg; ctx.fillRect(0, H - 260, W, 260);
}
// Confetti from a seed (deterministic).
function confetti(ctx, t0, t, n = 140) {
  const dt = t - t0;
  if (dt < 0 || dt > 7) return;
  const cols = [GOLD, "#ffffff", BLUE, "#ffd88a"];
  for (let i = 0; i < n; i += 1) {
    const r1 = Math.sin(i * 12.9898) * 43758.5453 % 1;
    const r2 = Math.sin(i * 78.233) * 12543.123 % 1;
    const x = (Math.abs(r1) * W + Math.sin(dt * 2 + i) * 40);
    const y = -40 + dt * (260 + Math.abs(r2) * 260) - Math.abs(r2) * 300;
    if (y < -40 || y > H + 40) continue;
    ctx.save(); ctx.translate(x, y); ctx.rotate(dt * (3 + i % 5) + i);
    ctx.globalAlpha = clamp01(1.4 - dt / 5);
    ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(-7, -4, 14, 8);
    ctx.restore();
  }
}
function sceneSim(ctx, hv, imgs, t, pos, month) {
  const S = hv.sim;
  stage(ctx, t);
  // 0–3: THE DRAFT SIM title + who's on the clock.
  const tp = ph(t, 0, 0.6);
  withAlpha(ctx, 1 - ph(t, 3.6, 4.1), () => {
    scaleAt(ctx, 1.25 - 0.25 * tp, W / 2, 380, () => withAlpha(ctx, tp, () => {
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.font = body(40, 800); ctx.fillStyle = GOLD; ctx.fillText(`THE WE-DRAFT.COM ${hv.cls} DRAFT SIM`, W / 2, 300);
      ctx.font = heavy(120); ctx.fillStyle = "#fff"; ctx.fillText("WHERE DOES", W / 2, 440);
      ctx.fillStyle = GOLD; ctx.fillText(`${hv.last.toUpperCase()} GO?`, W / 2, 570);
    }));
    // The clock: 0:05 → 0:00.
    const cp = ph(t, 0.9, 1.4);
    withAlpha(ctx, cp, () => {
      const left = Math.max(0, Math.ceil(5 - (t - 1.2) * 2.2));
      rr(ctx, W / 2 - 230, 660, 460, 150, 20); ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fill();
      ctx.strokeStyle = left <= 2 ? RED : GOLD; ctx.lineWidth = 4; ctx.stroke();
      ctx.textAlign = "center"; ctx.font = body(30, 800); ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.fillText("ON THE CLOCK", W / 2, 705);
      ctx.font = disp(96); ctx.fillStyle = left <= 2 ? "#ff6b6b" : "#fff"; ctx.fillText(`0:0${left}`, W / 2, 790);
    });
  });
  // 2.9–3.5: THE PICK IS IN — a gold band slams across the stage.
  if (t > 2.85 && t < 3.6) {
    const bp = ph(t, 2.85, 3.05);
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.rotate(-0.05);
    ctx.fillStyle = GOLD; ctx.fillRect(-W * bp, -95, W * 2 * bp, 190);
    ctx.fillStyle = NAVY; ctx.fillRect(-W * bp, -95, W * 2 * bp, 10); ctx.fillRect(-W * bp, 85, W * 2 * bp, 10);
    scaleAt(ctx, 1.5 - 0.5 * pop(t, 2.95, 3.2), 0, 0, () => {
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = heavy(120, true); ctx.fillStyle = NAVY;
      ctx.globalAlpha = clamp01((t - 2.95) * 6);
      ctx.fillText("THE PICK IS IN", 0, 6);
    });
    ctx.restore();
  }
  // 3.4: THE PICK IS IN flash.
  const fl = Math.max(0, 1 - Math.abs(t - 3.5) / 0.25);
  if (fl > 0) withAlpha(ctx, fl * 0.7, () => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); });
  // 3.6+: the pick card — him, and where fans take him.
  if (t > 3.5) {
    const pp = pop(t, 3.6, 4.3);
    drawCutout(ctx, imgs.cutout, { x: 470, y: H + 30, s: (pos.s || 1) * 0.98 }, clamp01((t - 3.5) / 18), clamp01(pp));
    slide(ctx, ph(t, 3.8, 4.4), 0, -40, () => {
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.font = body(34, 800); ctx.fillStyle = GOLD; ctx.fillText("THE FANS HAVE SPOKEN", 900, 150);
      ctx.font = heavy(64); ctx.fillStyle = "#fff"; ctx.fillText(`${hv.first.toUpperCase()} ${hv.last.toUpperCase()}`, 900, 225);
    });
    // Average pick, huge.
    const ap = ph(t, 4.4, 5.4);
    slide(ctx, ap, 0, 40, () => {
      rr(ctx, 900, 262, 430, 230, 22); ctx.fillStyle = GOLD; ctx.fill();
      ctx.textAlign = "center"; ctx.fillStyle = NAVY;
      ctx.font = body(30, 800); ctx.fillText("AVERAGE PICK", 1115, 314);
      const v = (S.avg * ph(t, 4.5, 6)).toFixed(1);
      ctx.font = disp(150); ctx.fillText(v, 1115, 460);
      rr(ctx, 1355, 262, 430, 230, 22); ctx.fillStyle = "rgba(255,255,255,0.1)"; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = body(30, 800); ctx.fillText("USUAL RANGE", 1570, 314);
      ctx.font = disp(110); ctx.fillText(`${S.lo}–${S.hi}`, 1570, 430);
      ctx.font = body(28, 700); ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.fillText(`${S.r1}% IN ROUND 1`, 1570, 472);
    });
    // The teams that take him most: cards slam in, team colors.
    ctx.textAlign = "left";
    slide(ctx, ph(t, 6.6, 7.1), -30, 0, () => {
      ctx.font = body(32, 800); ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.fillText("MOST OFTEN DRAFTED BY", 900, 548);
    });
    S.teams.forEach((tm, i) => {
      const at = 7 + i * 1.1;
      const p = pop(t, at, at + 0.55);
      if (p <= 0) return;
      const y = 570 + i * 128;
      const x = 900;
      const w = 885;
      scaleAt(ctx, 1.15 - 0.15 * p, x + w / 2, y + 56, () => withAlpha(ctx, clamp01(p * 2), () => {
        ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 24;
        rr(ctx, x, y, w, 112, 16);
        const g = ctx.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, tm.c1); g.addColorStop(1, alpha(tm.c1, 0.75));
        ctx.fillStyle = g; ctx.fill(); ctx.restore();
        ctx.fillStyle = onNavy(tm.c2, GOLD); ctx.fillRect(x, y + 102, w, 10);
        rr(ctx, x + 14, y + 10, 92, 92, 46); ctx.fillStyle = "#fff"; ctx.fill();
        contain(ctx, imgs.teamLogos[i], x + 24, y + 20, 72, 72);
        ctx.textBaseline = "middle"; ctx.fillStyle = "#fff"; ctx.textAlign = "left";
        const s = fitFont(ctx, tm.name.toUpperCase(), 520, 54, 30, disp);
        ctx.font = disp(s); ctx.fillText(tm.name.toUpperCase(), x + 126, y + 54);
        ctx.textAlign = "right"; ctx.font = disp(70); ctx.fillText(`${Math.round(tm.pct * ph(t, at, at + 1))}%`, x + w - 28, y + 56);
      }));
      // Card slam flash.
      const f = Math.max(0, 1 - Math.abs(t - (at + 0.3)) / 0.15);
      if (f > 0) withAlpha(ctx, f * 0.12, () => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); });
    });
    // Mock drafts run so far.
    withAlpha(ctx, ph(t, 10.8, 11.5), () => {
      ctx.textAlign = "left"; ctx.font = body(30, 800); ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.fillText(`FROM ${Math.round(S.n * ph(t, 10.8, 12.5)).toLocaleString()} FAN PICKS IN THE DRAFT SIM`, 900, 990);
    });
    confetti(ctx, 3.6, t);
  }
  // 13.5+: run your own — the sell.
  if (t > 13.4) {
    const cp = ph(t, 13.4, 14.2);
    ctx.save();
    ctx.globalAlpha = cp * 0.86; ctx.fillStyle = "#030b1a"; ctx.fillRect(0, 0, W, H);
    ctx.restore();
    scaleAt(ctx, 0.9 + 0.1 * pop(t, 13.6, 14.4), W / 2, H / 2, () => withAlpha(ctx, cp, () => {
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.font = body(40, 800); ctx.fillStyle = GOLD; ctx.fillText("YOU'RE ON THE CLOCK", W / 2, 330);
      ctx.font = heavy(110); ctx.fillStyle = "#fff"; ctx.fillText("RUN THE DRAFT SIM", W / 2, 470);
      ctx.font = body(44, 700); ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.fillText("PICK FOR YOUR TEAM · TRADE UP · GRADE YOUR DRAFT", W / 2, 550);
      const bp = 1 + 0.04 * Math.sin((t - 14) * 4);
      scaleAt(ctx, bp, W / 2, 690, () => {
        rr(ctx, W / 2 - 360, 630, 720, 120, 60); ctx.fillStyle = GOLD; ctx.fill();
        ctx.font = disp(76); ctx.fillStyle = NAVY; ctx.fillText("WE-DRAFT.COM/DRAFTSIM", W / 2, 718);
      });
      // Shine across the button.
      const sh = ((t - 14.2) % 2.4) / 0.8;
      if (sh > 0 && sh < 1) {
        ctx.save(); rr(ctx, W / 2 - 360, 630, 720, 120, 60); ctx.clip();
        const sx = W / 2 - 420 + sh * 840;
        const g = ctx.createLinearGradient(sx - 60, 0, sx + 60, 0);
        g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g; ctx.fillRect(sx - 60, 620, 120, 140); ctx.restore();
      }
    }));
  }
  stamp(ctx, hv, month);
  wdMark(ctx, imgs);
}

function sceneEnd(ctx, hv, imgs, t, pos, month) {
  ground(ctx, t + 79);
  drawCutout(ctx, imgs.cutout, pos, 1, ph(t, 0, 0.8));
  const p = ph(t, 0.2, 1);
  slide(ctx, p, -60, 0, () => {
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.font = body(36, 800); ctx.fillStyle = GOLD; ctx.fillText("THINK YOU KNOW BETTER?", 110, 320);
    ctx.font = heavy(120); ctx.fillStyle = "#fff"; ctx.fillText("GRADE HIM", 110, 450);
    ctx.fillStyle = GOLD; ctx.fillText("YOURSELF", 110, 580);
    ctx.font = body(40, 700); ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText("YOUR GRADE · YOUR STRENGTHS & WEAKNESSES · YOUR BOARD", 110, 650);
  });
  const lp = pop(t, 0.9, 1.6);
  scaleAt(ctx, lp, 420, 800, () => contain(ctx, imgs.wd, 110, 720, 620, 160, clamp01(lp * 2)));
  withAlpha(ctx, ph(t, 1.6, 2.2), () => {
    ctx.textAlign = "left"; ctx.font = body(30, 800); ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(`we-draft.com/player/${hv.slug}`, 110, 930);
  });
  stamp(ctx, hv, month);
}

// The gold wipe between scenes (sweeps left → right over the cut at `at`).
function wipe(ctx, t, at) {
  const p = (t - (at - WIPE / 2)) / WIPE;
  if (p <= 0 || p >= 1) return;
  const e = easeInOut(p);
  const x = -400 + e * (W + 800);
  ctx.save();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(x - 260, 0); ctx.lineTo(x + 140, 0); ctx.lineTo(x - 60, H); ctx.lineTo(x - 460, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = BLUE;
  ctx.beginPath(); ctx.moveTo(x + 160, 0); ctx.lineTo(x + 210, 0); ctx.lineTo(x + 10, H); ctx.lineTo(x - 40, H); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** The scenes this player has (no board / sim data: those are skipped and the timeline closes up). */
export function scenesOf(hv) {
  const keep = SCENES.filter((s) => (s.key !== "board" || hv.board) && (s.key !== "sim" || hv.sim) && (s.key !== "community" || hv.community.count || hv.board));
  let at = 0;
  return keep.map((s) => {
    const len = sceneStop(s.key) - sceneAt(s.key);
    const out = { ...s, at, len };
    at += len;
    return out;
  });
}
export const lengthOf = (hv) => scenesOf(hv).reduce((t, s) => t + s.len, 0);

const DRAW = { title: sceneTitle, background: sceneBackground, community: sceneCommunity, board: sceneBoard, sim: sceneSim, end: sceneEnd };

/** Second t of his video. opts: { pos, month } */
export function drawHolder(ctx, hv, imgs, t, { pos = DEFAULT_POS, month = monthLabel() } = {}) {
  const list = scenesOf(hv);
  const s = [...list].reverse().find((x) => t >= x.at) || list[0];
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  // The background scene continues the title's clock (its pieces carry over).
  const local = t - s.at;
  if (s.key === "background") {
    sceneBackground(ctx, hv, imgs, local, pos, month);
  } else DRAW[s.key](ctx, hv, imgs, local, pos, month);
  // Fade the title → background hand-off (no wipe: the same shot).
  const bg = list.find((x) => x.key === "background");
  if (bg && t >= bg.at && t < bg.at + 0.6) {
    ctx.save(); ctx.globalAlpha = 1 - ph(t - bg.at, 0, 0.6);
    sceneTitle(ctx, hv, imgs, t, pos, month);
    ctx.restore();
  }
  list.forEach((x) => { if (x.at > 0 && x.key !== "background") wipe(ctx, t, x.at); });
  // Fade out the last half second.
  const total = lengthOf(hv);
  if (t > total - 0.6) { ctx.globalAlpha = ph(t, total - 0.6, total); ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
}

/** Mediavine form fields for his Holder Video. */
export function holderFields(hv, month = monthLabel()) {
  const name = `${hv.first} ${hv.last}`.trim();
  const C = hv.community;
  const bits = [
    C.grade ? `The We-Draft.com community grades ${name} as a ${C.grade.toLowerCase()} pick` : "",
    hv.board ? `${hv.board.cr ? `No. ${hv.board.cr} overall and ` : ""}${hv.pos}${hv.board.pr} on the community big board` : "",
  ].filter(Boolean).join(", ");
  const sim = hv.sim ? ` In the Draft Sim, fans take him at pick ${hv.sim.avg} on average${hv.sim.teams[0] ? `, most often to the ${hv.sim.teams[0].name}` : ""}.` : "";
  return {
    title: `${name} Scouting Report | ${hv.cls} NFL Draft`,
    description: `${name} (${hv.school} ${hv.pos}) ${hv.cls} NFL Draft profile from We-Draft.com. ${bits ? `${bits}.` : ""}${sim} Community data as of ${month}. Grade him yourself and run the Draft Sim at we-draft.com.`,
    permalink: hv.slug ? `https://we-draft.com/player/${hv.slug}` : "",
    keywords: [...new Set([name, `${name} scouting report`, hv.school, `${hv.pos} prospect`, `${hv.cls} NFL Draft`, `${hv.cls} NFL mock draft`, "NFL Draft", "Draft Sim", "We-Draft.com"])].join(", "),
  };
}
