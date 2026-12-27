// src/utils/instagram/pickCard.js
//
// The Pick Card (user, 2026-12-26): the First Pick graphic's sibling for a
// pick with no action shot — any pick, any round. Same size (1080×1350) and
// team look (its color, its wordmark faint across the top), but the player
// is his headshot, and the graphic carries his profile: school, position,
// height, weight, the community's grade, class and position ranks, and the
// fans' top strengths and weaknesses. No write-up (user, 2026-12-26). Plain data in, SVG out (posts.js kit),
// drawn on the server by server/firstPickImage.mjs (api/first-pick.js
// &style=card) — the writers' kits (/press) offer it for every pick.
// brand: true (user, 2026-12-27) is the prospect's own card, for his /press
// page: We-Draft's colors and logo, no team and no pick (api/first-pick.js
// ?player=).
import { kit } from "./posts.js";
import { heightText } from "./spotlight.js";
import { textOn, readableOn, contrastRatio } from "../teamColors.js";

const { GOLD, NAVY, PAD, hex, up, r1, fitSize, text, fitLine, image, hasImage, svgDoc } = kit;
const W = 1080;
const H = 1350;
const W2 = W - PAD * 2;
// The top: the team's, with his headshot standing on its foot — at least
// this tall, and up to EXTRA more when the profile leaves room.
const HERO_MIN = 560;
const HERO_EXTRA = 420;
// His headshot (trimmed to him by the server): his head's top sits this far
// down, his face over this x, and he's never wider than this — shoulders may
// run off the right edge and behind his name.
const HEAD_TOP = 112;
const HEAD_X = 752;
const SHOT_MAX_W = 960;
const ROW = 108;
const ROW_MAX = 150;
const ROW_GAP = 14;
const FOOT_H = 74;
// The strengths and weaknesses: two panels, one trait a line.
const TRAIT_TOP = 70;
const TRAIT_LINE = 58;
const TRAIT_PAD = 22;
const shade = (h, f) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * f))).toString(16).padStart(2, "0")).join("")}`;
const lightColor = (c) => !!hex(c) && (contrastRatio("#ffffff", hex(c)) ?? 21) < 3;

const BRAND_BLUE = "#0b4a8f";

// player: players doc or the pick's player (First, Last, Position, School,
// Height, Weight); school: its schools doc; team: the nfl doc; abbr; pick
// { overall, round }; year; headshot: his headshot's URL; grade: { label, cr, posRank, posOf, strengths[], weaknesses[] }
// (community; any part may be missing); brandLogo; address.
export function pickCardInput({ player, school = {}, team = {}, abbr = "", pick = {}, year = "", headshot = "", grade = null, brandLogo = "", address = "", brand = false }) {
  return {
    brand,
    first: player?.First || "", last: player?.Last || "", pos: player?.Position || "", school: player?.School || "",
    height: heightText(player?.Height), weight: player?.Weight ? String(player.Weight) : "",
    collegeLogo: school.LogoDark || school.Logo1 || "",
    color: brand ? BRAND_BLUE : hex(team.Color1) || NAVY, color2: brand ? GOLD : hex(team.Color2) || GOLD,
    teamLogo: team.LogoDark || team.Logo1 || "",
    wordmark: (lightColor(team.Color1) ? team.Wordmark || team.WordmarkDark : team.WordmarkDark || team.Wordmark) || "",
    teamName: up([team.City, team.Team].filter(Boolean).join(" ") || abbr),
    overall: pick.overall ?? "", round: pick.round ?? 1, year: String(year || player?.Eligible || ""),
    headshot: headshot || "",
    grade: grade || null,
    brandLogo, address: address || "WE-DRAFT.COM",
  };
}

export function pickCardImageUrls(input) {
  return [...new Set([input.headshot, input.wordmark, input.teamLogo, input.collegeLogo, input.brandLogo].filter(Boolean))];
}

// One strip of labeled cells (the First Pick graphic's): { label, value, logo?, wide? }.
function strip(env, cells, y, h, bar) {
  const gap = 12;
  const units = cells.reduce((n, c) => n + (c.wide ? 1.9 : 1), 0);
  const unitW = (W2 - gap * (cells.length - 1)) / Math.max(1, units);
  let cx = PAD;
  let out = "";
  cells.forEach((c) => {
    const cw = unitW * (c.wide ? 1.9 : 1);
    const lg = c.logo && hasImage(env, c.logo) ? 60 : 0;
    const tx = cx + 22 + (lg ? lg + 14 : 0);
    const tw = cw - 44 - (lg ? lg + 14 : 0);
    out += `<rect x="${r1(cx)}" y="${y}" width="${r1(cw)}" height="${h}" rx="18" fill="#ffffff" fill-opacity="0.07"/>`
      + `<rect x="${r1(cx)}" y="${y}" width="${r1(cw)}" height="6" rx="3" fill="${bar}"/>`
      + (lg ? image(env, c.logo, cx + 20, y + (h - lg) / 2 + 3, lg, lg) : "")
      + text(tx, y + 42, c.label, 24, "#ffffff", { spacing: 2, opacity: 0.7 })
      + fitLine(env, tx, y + h - 20, c.value, 46, tw, "#ffffff", { spacing: 1, min: 22 }).svg;
    cx += cw + gap;
  });
  return out;
}

export function pickCardSvg(input, env) {
  const c1 = hex(input.color) || NAVY;
  const c2 = hex(input.color2) || GOLD;
  const deep = shade(c1, 0.2);
  const hi = readableOn(c2, deep, 2.2);
  // The bottom first: its rows and the traits' panels; what's left over
  // goes to the top.
  const g = input.grade || {};
  const rows = [
    [
      { label: "SCHOOL", value: up(input.school), logo: input.collegeLogo, wide: true },
      { label: "POSITION", value: up(input.pos) },
      input.height && { label: "HEIGHT", value: input.height },
      input.weight && { label: "WEIGHT", value: `${input.weight} LBS` },
    ],
    [
      g.label && { label: "COMMUNITY GRADE", value: up(g.label), wide: true },
      g.cr && !input.brand && { label: `${input.year} CLASS RANK`, value: `NO. ${g.cr}` },
      g.posRank && { label: `${up(input.pos)} RANK`, value: g.posOf ? `NO. ${g.posRank} OF ${g.posOf}` : `NO. ${g.posRank}` },
    ],
  ].map((r) => r.filter((c) => c && c.value)).filter((r) => r.length);
  const panelBottom = H - FOOT_H - 12;
  const traits = [
    g.strengths?.length && { label: "FANS' TOP STRENGTHS", items: g.strengths.slice(0, 3) },
    g.weaknesses?.length && { label: "FANS' TOP WEAKNESSES", items: g.weaknesses.slice(0, 3) },
  ].filter(Boolean);
  const traitH = traits.length ? TRAIT_TOP + Math.max(...traits.map((t) => t.items.length)) * TRAIT_LINE + TRAIT_PAD : 0;
  const room = panelBottom - (HERO_MIN + 18 + rows.length * (ROW + ROW_GAP)) - traitH;
  const extra = Math.max(0, Math.min(HERO_EXTRA, room));
  // The top is only as tall as his headshot can fill (no empty band over
  // his head); the rows take what's left.
  const hs = hasImage(env, input.headshot) ? env.images[input.headshot] : null;
  const ratio = hs?.w && hs?.h ? hs.w / hs.h : 1.3;
  const fill = Math.max(HERO_MIN, Math.min(HERO_MIN + extra, HEAD_TOP + SHOT_MAX_W / ratio));
  const rowH = traits.length || !rows.length ? ROW : Math.min(ROW_MAX, ROW + (HERO_MIN + room - fill) / rows.length);
  const heroH = Math.round(traits.length ? fill : Math.max(fill, HERO_MIN + room - rows.length * (rowH - ROW)));
  const shotW = Math.min(SHOT_MAX_W, (heroH - HEAD_TOP) * ratio);
  const shotH = shotW / ratio;
  const SHOT = { x: HEAD_X - shotW / 2, y: heroH - shotH, w: shotW, h: shotH };
  const fallbackLogo = input.brand ? input.collegeLogo : input.teamLogo;
  const LOGO_BOX = { x: 560, y: 160, w: 410, h: heroH - 240 };

  const mark = [input.brand ? input.brandLogo : input.wordmark, input.teamLogo].find((u) => hasImage(env, u)) || "";
  const mi = mark ? env.images[mark] : null;
  const markW = W + 40;
  const markY = input.brand ? 124 : 30; // branded: clear of the kicker
  const markH = mi?.w && mi?.h ? Math.min(380, (markW * mi.h) / mi.w) : 300;
  const defs = `<linearGradient id="pcBase" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(c1, 1.1)}"/><stop offset="0.7" stop-color="${shade(c1, 0.65)}"/><stop offset="1" stop-color="${shade(c1, 0.35)}"/></linearGradient>`
    + '<radialGradient id="pcSpot" cx="0.72" cy="0.55" r="0.5"><stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>'
    + `<linearGradient id="pcFoot" gradientUnits="userSpaceOnUse" x1="0" y1="${heroH - 160}" x2="0" y2="${heroH}"><stop offset="0" stop-color="${deep}" stop-opacity="0"/><stop offset="1" stop-color="${deep}" stop-opacity="1"/></linearGradient>`
    + `<linearGradient id="pcMarkGrad" gradientUnits="userSpaceOnUse" x1="0" y1="${markY}" x2="0" y2="${markY + markH}"><stop offset="0" stop-color="#ffffff" stop-opacity="0.3"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.04"/></linearGradient>`
    + `<mask id="pcMarkFade" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${heroH}"><rect width="${W}" height="${heroH}" fill="url(#pcMarkGrad)"/></mask>`
    + '<filter id="pcShadow" x="-20%" y="-10%" width="140%" height="130%"><feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#000000" flood-opacity="0.5"/></filter>';

  // ── The top: the team's color, its wordmark faint, his headshot ──
  let body = `<rect width="${W}" height="${heroH}" fill="url(#pcBase)"/><rect width="${W}" height="${heroH}" fill="url(#pcSpot)"/>`
    + (mark ? `<g mask="url(#pcMarkFade)">${image(env, mark, (W - markW) / 2, markY, markW, markH, "xMidYMin meet")}</g>` : "");
  if (hasImage(env, input.headshot)) body += `<g filter="url(#pcShadow)">${image(env, input.headshot, SHOT.x, SHOT.y, SHOT.w, SHOT.h, "xMidYMax meet")}</g>`;
  else if (hasImage(env, fallbackLogo)) body += image(env, fallbackLogo, LOGO_BOX.x, LOGO_BOX.y, LOGO_BOX.w, LOGO_BOX.h, "xMidYMid meet", 0.9);
  body += `<rect y="${heroH - 160}" width="${W}" height="161" fill="url(#pcFoot)"/>`;

  // The kicker, then the pick block and his name down the left.
  body += fitLine(env, PAD, 96, input.brand ? `${input.year} NFL DRAFT PROSPECT` : `${input.year} MOCK DRAFT · ${input.teamName}`, 38, 560, "#ffffff", { spacing: 2, opacity: 0.9 }).svg;
  const blockBg = (contrastRatio(c1, deep) ?? 21) < 1.5 && (contrastRatio(c2, deep) ?? 0) > 1.5 ? c2 : c1;
  const blockInk = textOn(blockBg, blockBg === c1 ? c2 : c1);
  // The name sits at the top's foot; the pick's block over it.
  const bs = 180;
  const bx = PAD, by = heroH - 54 - 196 - bs;
  // Branded: his class rank (his position when he has none) where the pick goes.
  const blockTop = !input.brand ? `ROUND ${input.round || 1}` : g.cr ? "CLASS RANK" : "POSITION";
  body += `<rect x="${bx}" y="${by}" width="${bs}" height="${bs}" rx="22" fill="${blockBg}" stroke="${hi}" stroke-width="5"/>`
    + text(bx + bs / 2, by + 46, blockTop, 30, blockInk, { anchor: "middle", spacing: 2, opacity: 0.85 });
  const num = input.brand ? (g.cr ? `#${g.cr}` : up(input.pos)) : input.overall !== "" ? `#${input.overall}` : "";
  if (num) body += text(bx + bs / 2, by + bs - 26, num, fitSize(env, num, 124, bs - 26, 50, 1), blockInk, { anchor: "middle", spacing: 1 });
  const nameW = 430;
  body += fitLine(env, PAD, by + bs + 76, up(input.first), 64, nameW, "#ffffff", { spacing: 3, opacity: 0.9 }).svg;
  const last = up(input.last);
  body += text(PAD - 3, by + bs + 196, last, fitSize(env, last, 130, nameW, 56, 2), "#ffffff", { spacing: 2 });

  // ── The profile: school, position, size; then the community's grade and ranks ──
  let y = heroH + 18;
  rows.forEach((r) => { body += strip(env, r, y, rowH, hi); y += rowH + ROW_GAP; });

  // ── The fans' strengths and weaknesses: side by side, one a line ──
  if (traits.length) {
    const ph = panelBottom - y;
    const gap = 12;
    const pw = (W2 - gap * (traits.length - 1)) / traits.length;
    traits.forEach((t, i) => {
      const px = PAD + i * (pw + gap);
      body += `<rect x="${r1(px)}" y="${y}" width="${r1(pw)}" height="${ph}" rx="18" fill="#ffffff" fill-opacity="0.07"/>`
        + `<rect x="${r1(px)}" y="${y}" width="${r1(pw)}" height="6" rx="3" fill="${hi}"/>`
        + text(px + 26, y + 46, t.label, 26, hi, { spacing: 2 });
      t.items.forEach((it, k) => {
        const ly = y + TRAIT_TOP + 42 + k * TRAIT_LINE;
        body += `<circle cx="${r1(px + 34)}" cy="${r1(ly - 15)}" r="6" fill="#ffffff" fill-opacity="0.6"/>`
          + fitLine(env, px + 56, ly, up(it), 46, pw - 82, "#ffffff", { spacing: 1, min: 24 }).svg;
      });
    });
  }

  // ── The foot: We-Draft's logo left, the address right ──
  const footH = FOOT_H;
  const fy = H - footH;
  const im = env.images?.[input.brandLogo];
  const lh = 46;
  const lw = im?.w && im?.h ? (im.w / im.h) * lh : lh * 3;
  body += image(env, input.brandLogo, PAD, fy + (footH - lh) / 2 - 6, lw, lh, "xMinYMid meet")
    + fitLine(env, W - PAD, fy + footH / 2 + 6, up(input.address), 32, W2 - lw - 30, "#ffffff", { anchor: "end", spacing: 1, opacity: 0.75, min: 20 }).svg;

  return svgDoc(env, defs, body, deep);
}
