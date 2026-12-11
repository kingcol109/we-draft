// server/creatorOgImage.mjs
//
// A creator page's link-preview image (/creator/{profileId} → og:image,
// api/creator-og.js): their page's look in their own colors — the
// WE-DRAFT.COM CREATOR tag, their picture in a white ring, their name and
// tagline, and three of their Spotlight players as circle headshots.
// 1200 × 630. Text is all Bebas Neue (the only font the renderer bundles).
//
// Data (all existing, read with the Admin SDK):
//   creatorProfiles/{id}         uid, page { on, tagline, spotlights }
//   users/{uid}                  username, avatar, creatorTheme, creator, creatorPage
//   users/{uid}/evaluations      public ones (visibility == "public"), when
//                                they haven't picked Spotlights
//   players/{id}, playerPhotos/{id}  names + headshots
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { renderPng, pngSize, measure } = require("./stream-manager/thumbnail");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FONT = "Bebas Neue";
export const W = 1200;
export const H = 630;
const WD = { base: "#0a3a6e", corner: "#f6a21d" };
const HEX = /^#[0-9a-f]{6}$/i;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fit = (text, maxW, max) => Math.max(18, Math.min(max, Math.floor((maxW / Math.max(1, measure(text, 100))) * 100)));

// utils/creators.js creatorThemeOf, server side.
export const themeOf = (u) => {
  const t = u?.creatorTheme;
  return t && HEX.test(t.base || "") && HEX.test(t.corner || "") ? t : WD;
};
// utils/teamColors.js textOn, roughly: white unless the color is light.
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const textOn = (bg) => ((1.05) / (lum(bg) + 0.05) >= 3 ? "#ffffff" : "#111111");

// ── Images ──
const fileImage = (rel) => {
  try {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    return { href: `data:image/png;base64,${buf.toString("base64")}`, ...pngSize(buf) };
  } catch { return null; }
};
async function urlImage(url) {
  const u = String(url || "").trim();
  if (!u) return null;
  if (u.startsWith("data:image/")) return { href: u };
  if (u.startsWith("/")) return fileImage(path.join("public", u));
  try {
    const r = await fetch(u.replace(/^http:/, "https:"), { redirect: "follow", signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const data = Buffer.from(await r.arrayBuffer());
    const mime = (r.headers.get("content-type") || "image/png").split(";")[0];
    if (!/^image\/(png|jpe?g|gif|webp)$/.test(mime)) return null;
    return { href: `data:${mime};base64,${data.toString("base64")}` };
  } catch { return null; }
}

// Their profile picture (components/UserAvatar.jsx resolveAvatar, server
// side) → { img, bg, pad } or null (→ initials).
async function avatarOf(db, avatar) {
  if (!avatar?.kind) return null;
  if (avatar.kind === "wd") { const img = fileImage("src/assets/wd-badge.png"); return img && { img, bg: "#fff", pad: 0 }; }
  if (avatar.kind === "kc") { const img = fileImage("src/assets/avatar-king-cold.png"); return img && { img, bg: "#0055a5", pad: 0 }; }
  if (avatar.kind === "draft") { const img = fileImage("public/logos/nfl-draft-2027.png"); return img && { img, bg: "#fff", pad: 0.16 }; }
  if (avatar.kind === "creator") {
    const p = await db.collection("creatorProfiles").doc(String(avatar.id || "x")).get();
    const img = await urlImage(p.exists ? p.data().photo : "");
    return img && { img, bg: "#fff", pad: 0 };
  }
  if (avatar.kind !== "nfl" && avatar.kind !== "cfb") return null;
  const snap = await db.collection("compSnapshots").doc(avatar.kind === "nfl" ? "_nflBranding" : "_cfbTeams").get();
  const teams = snap.exists ? snap.data().teams || {} : {};
  const t = avatar.kind === "nfl" ? teams[avatar.id] : Object.values(teams).find((x) => x.School === avatar.id);
  if (!t) return null;
  let src = t.Logo1, bg = "#fff";
  if (avatar.alt && t.Logo2) { src = t.Logo2; bg = avatar.dark ? t.Color1 || "#0055a5" : "#fff"; }
  else if (avatar.dark) { src = (avatar.kind === "cfb" ? t.LogoBlack || t.LogoDark : t.LogoDark) || t.Logo1; bg = t.Color1 || "#0055a5"; }
  const img = await urlImage(src);
  return img && { img, bg, pad: 0.14 };
}

// Their Spotlights: the ones they picked, else their newest public
// evaluations → [{ name, headshot }] (3 at most, headshots where we have one).
async function spotlightsOf(db, uid, page) {
  let ids = (Array.isArray(page?.spotlights) ? page.spotlights : []).map(String).filter(Boolean);
  const evSnap = await db.collection("users").doc(uid).collection("evaluations").where("visibility", "==", "public").limit(500).get().catch(() => null);
  const pub = (evSnap?.docs || []).map((d) => ({ id: d.id, at: d.data().updatedAt?.toMillis?.() || 0, ok: !!(d.data().grade || String(d.data().evaluation || "").trim()) }))
    .filter((e) => e.ok).sort((a, b) => b.at - a.at);
  const have = new Set(pub.map((e) => e.id));
  ids = ids.filter((id) => have.has(id));
  if (!ids.length) ids = pub.map((e) => e.id);
  const out = [];
  for (const id of ids.slice(0, 8)) {
    if (out.length >= 3) break;
    const [p, ph] = await Promise.all([db.collection("players").doc(id).get(), db.collection("playerPhotos").doc(id).get()]);
    if (!p.exists) continue;
    const h = ph.exists ? ph.data().headshot : null;
    const img = await urlImage(typeof h === "string" ? h : h?.url);
    if (!img) continue;
    const d = p.data();
    out.push({ first: d.First || "", last: d.Last || "", pos: d.Position || "", img });
  }
  return out;
}

// → { profile, user, page } or null (no such creator).
export async function creatorOgOf(db, profileId) {
  const prof = await db.collection("creatorProfiles").doc(String(profileId)).get();
  if (!prof.exists || !prof.data().uid) return null;
  const profile = prof.data();
  const u = await db.collection("users").doc(profile.uid).get();
  if (!u.exists) return null;
  return { profile, user: u.data(), page: profile.page || {} };
}
// Public: the page is on and they're still a creator.
export const isPublicPage = (x) => !!x && x.page?.on === true && x.user?.creatorPage === true && x.user?.creator === true;

// Words → lines no wider than maxW (at most `max` lines; the last gets "…").
function wrap(text, size, maxW, max) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (measure(next, size) <= maxW || !cur) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > max) {
    const keep = lines.slice(0, max);
    let last = keep[max - 1];
    while (last.length > 1 && measure(`${last}…`, size) > maxW) last = last.slice(0, -1).trimEnd();
    keep[max - 1] = `${last}…`;
    return keep;
  }
  return lines;
}

export function creatorOgSvg({ name, tagline, theme, avatar, spots, wdLogo }) {
  const t = theme || WD;
  const onCorner = textOn(t.corner);
  const bar = 14;
  let s = `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.base}"/><stop offset="1" stop-color="${t.base}"/></linearGradient>
    <radialGradient id="glow" cx="1" cy="0" r="1"><stop offset="0" stop-color="${t.corner}" stop-opacity="0.78"/><stop offset="0.55" stop-color="${t.corner}" stop-opacity="0"/></radialGradient>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.28"/></linearGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="9" flood-color="#000" flood-opacity="0.4"/></filter>
    <filter id="tsh" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000" flood-opacity="0.35"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <rect width="${W}" height="${H}" fill="url(#shade)"/>`;

  // Top: the tag.
  const L = 64;
  const tagSize = 30, tagText = "WE-DRAFT.COM CREATOR";
  const tagW = measure(tagText, tagSize) + tagText.length * 3 + 36;
  s += `<rect x="${L}" y="52" width="${tagW}" height="46" rx="23" fill="${t.corner}"/>`;
  s += `<text x="${L + 18}" y="${52 + 34}" font-family="${FONT}" font-size="${tagSize}" letter-spacing="3" fill="${onCorner}">${tagText}</text>`;

  // Their picture + name + tagline.
  const r = 92, cx = L + r, cy = 128 + r + 8;
  s += `<circle cx="${cx}" cy="${cy}" r="${r + 7}" fill="#fff" filter="url(#sh)"/>`;
  s += `<clipPath id="av"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>`;
  if (avatar?.img) {
    const pad = (avatar.pad || 0) * r * 2;
    s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${avatar.bg || "#fff"}"/>`;
    s += `<image href="${avatar.img.href}" x="${cx - r + pad}" y="${cy - r + pad}" width="${r * 2 - pad * 2}" height="${r * 2 - pad * 2}" preserveAspectRatio="${avatar.pad ? "xMidYMid meet" : "xMidYMid slice"}" clip-path="url(#av)"/>`;
  } else {
    s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${t.corner}"/>`;
    const ini = String(name || "?").trim().charAt(0).toUpperCase() || "?";
    s += `<text x="${cx}" y="${cy + 40}" text-anchor="middle" font-family="${FONT}" font-size="118" fill="${onCorner}">${esc(ini)}</text>`;
  }
  const nx = cx + r + 40, nMax = W - nx - 60;
  const nm = String(name || "Creator").toUpperCase();
  const ns = fit(nm, nMax, 124);
  const lines = tagline ? wrap(tagline, 38, nMax, 2) : [];
  const blockH = ns * 0.86 + (lines.length ? 16 + lines.length * 42 : 0);
  let y = cy - blockH / 2 + ns * 0.86;
  s += `<text x="${nx}" y="${y}" font-family="${FONT}" font-size="${ns}" fill="#fff" letter-spacing="1" filter="url(#tsh)">${esc(nm)}</text>`;
  y += 16;
  lines.forEach((ln) => { y += 42; s += `<text x="${nx}" y="${y - 6}" font-family="${FONT}" font-size="38" letter-spacing="1" fill="#ffffff" fill-opacity="0.86">${esc(ln)}</text>`; });

  // Bottom: Spotlights, then We-Draft.com.
  const rowTop = 392;
  if (spots.length) {
    s += `<text x="${L}" y="${rowTop - 14}" font-family="${FONT}" font-size="26" letter-spacing="4" fill="${t.corner}">SPOTLIGHTS</text>`;
    s += `<rect x="${L + measure("SPOTLIGHTS", 26) + 52}" y="${rowTop - 26}" width="${W - L * 2 - measure("SPOTLIGHTS", 26) - 52}" height="3" rx="1.5" fill="${t.corner}" opacity="0.7"/>`;
    const pr = 62, cell = 292;
    spots.forEach((p, i) => {
      const px = L + pr + i * cell, py = rowTop + 14 + pr;
      s += `<circle cx="${px}" cy="${py}" r="${pr + 5}" fill="${t.corner}" filter="url(#sh)"/>`;
      s += `<circle cx="${px}" cy="${py}" r="${pr}" fill="#e8edf4"/>`;
      s += `<clipPath id="p${i}"><circle cx="${px}" cy="${py}" r="${pr}"/></clipPath>`;
      s += `<image href="${p.img.href}" x="${px - pr * 1.15}" y="${py - pr * 0.95}" width="${pr * 2.3}" height="${pr * 2.3}" preserveAspectRatio="xMidYMin slice" clip-path="url(#p${i})"/>`;
      const tx = px + pr + 18, maxT = cell - pr * 2 - 40;
      const last = String(p.last || "").toUpperCase(), first = String(p.first || "").toUpperCase();
      const ls = fit(last, maxT, 44);
      s += `<text x="${tx}" y="${py - 10}" font-family="${FONT}" font-size="${Math.min(28, fit(first, maxT, 28))}" fill="#fff" fill-opacity="0.8" letter-spacing="1">${esc(first)}</text>`;
      s += `<text x="${tx}" y="${py - 10 + ls * 0.95}" font-family="${FONT}" font-size="${ls}" fill="#fff" letter-spacing="1">${esc(last)}</text>`;
      if (p.pos) s += `<text x="${tx}" y="${py - 10 + ls * 0.95 + 30}" font-family="${FONT}" font-size="24" fill="${t.corner}" letter-spacing="2">${esc(String(p.pos).toUpperCase())}</text>`;
    });
  } else {
    s += `<text x="${L}" y="${rowTop + 70}" font-family="${FONT}" font-size="44" fill="#fff" fill-opacity="0.9" letter-spacing="1">EVALUATIONS · RANKINGS · MOCK DRAFTS</text>`;
  }
  if (wdLogo) {
    const ww = 250, wh = (ww * (wdLogo.h || 1)) / (wdLogo.w || 1);
    s += `<image href="${wdLogo.href}" x="${W - 56 - ww}" y="${H - bar - 34 - wh}" width="${ww}" height="${wh}"/>`;
  }
  s += `<rect y="${H - bar}" width="${W}" height="${bar}" fill="${t.corner}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${s}</svg>`;
}

// → { png, found } or null (no such creator). `override` (local tests
// only): { name, avatar: null } to draw a stand-in.
export async function creatorOgPng(db, profileId, override = null) {
  const found = await creatorOgOf(db, profileId);
  if (!found) return null;
  const { user, page } = found;
  const name = override?.name ?? user.username ?? "Creator";
  const [avatar, spots] = await Promise.all([
    override && "avatar" in override ? Promise.resolve(override.avatar) : avatarOf(db, user.avatar).catch(() => null),
    spotlightsOf(db, found.profile.uid, page).catch(() => []),
  ]);
  const svg = creatorOgSvg({ name, tagline: override?.tagline ?? String(page.tagline || "").slice(0, 140), theme: themeOf(user), avatar, spots, wdLogo: fileImage("src/assets/Logo2.png") });
  const { png } = renderPng(svg);
  return { png, found };
}

