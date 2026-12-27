// src/utils/instagram/portalRooms.js
//
// The writers' depth chart graphics (/press/portal — pages/PressPortal.jsx;
// user, 2026-12-27: "graphics of how current rooms stack up"), 1200 × 900
// for an article, drawn like the other posts: plain data in, SVG out.
//   roomsCard   one team: every position room's conference and national rank
//   ladderCard  one position (or the whole roster, or portal moves) across a
//               conference or the top of the country, this team marked
//   classCard   one room by class — an empty class stays empty
// Ranks only, never a rating or a player's stars (utils/portalPress.js).
import { kit, IG_FONT } from "./posts.js";
import { textOn, readableOn } from "../teamColors.js";

const { GOLD, NAVY, hex, up, text, fitLine, image, clipText } = kit;
export const ROOMS_W = 1200;
export const ROOMS_H = 900;
const W = ROOMS_W, H = ROOMS_H, PAD = 44, HEAD = 168, FOOT = 64;
const INK = "#0f1b2d", MUTED = "#67748a";

function frame(env, input, body) {
  const c1 = hex(input.color) || "#0055a5";
  const c2 = hex(input.color2) || GOLD;
  const on = textOn(c1);
  const accent = readableOn(c2, c1);
  const tx = input.logo ? PAD + 128 : PAD;
  const style = env.fontCss ? `<style>${env.fontCss}</style>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${style}</defs><rect width="${W}" height="${H}" fill="#f3f5f9"/>`
    + `<rect width="${W}" height="${HEAD}" fill="${c1}"/><rect y="${HEAD - 7}" width="${W}" height="7" fill="${accent}"/>`
    + (input.logo ? image(env, input.logo, PAD, 24, 110, 110) : "")
    + fitLine(env, tx, 58, up(input.kicker), 30, W - tx - PAD, accent, { spacing: 2 }).svg
    + fitLine(env, tx, 130, up(input.title), 72, W - tx - PAD, on).svg
    + body
    + `<rect y="${H - FOOT}" width="${W}" height="${FOOT}" fill="${NAVY}"/>${image(env, input.brandLogo, PAD, H - FOOT + 13, 230, 38, "xMinYMid meet")}`
    + fitLine(env, W - PAD, H - 21, up(input.source), 28, W - 340, "#ffffff", { anchor: "end", spacing: 1 }).svg
    + "</svg>";
}
const box = (x, y, w, h, fill, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${fill}"${extra}/>`;

// rows: [{ label, conf, nat, natOf }]; conf: the conference's name ("" none).
export function roomsCard(input, env) {
  const c1 = hex(input.color) || "#0055a5";
  const top = HEAD + 50, gap = 7, rh = (H - FOOT - top - 16 - gap * (input.rows.length - 1)) / input.rows.length;
  const cx = input.conf ? 590 : 0, nx = 760, bx = 890, bw = W - PAD - bx - 20;
  let s = (cx ? text(cx, HEAD + 38, up(input.conf), 26, MUTED, { anchor: "middle", spacing: 1 }) : "") + text(nx, HEAD + 38, "NATIONAL", 26, MUTED, { anchor: "middle", spacing: 1 });
  input.rows.forEach((r, i) => {
    const y = top + i * (rh + gap), mid = y + rh / 2;
    const share = 1 - (r.nat - 1) / Math.max(1, r.natOf - 1);
    s += box(PAD, y, W - PAD * 2, rh, "#ffffff") + `<rect x="${PAD}" y="${y}" width="8" height="${rh}" rx="4" fill="${c1}"/>`
      + text(PAD + 30, mid + 15, up(r.label), 42, INK)
      + (cx && r.conf ? text(cx, mid + 16, `#${r.conf}`, 46, c1, { anchor: "middle" }) : "")
      + text(nx, mid + 16, `#${r.nat}`, 46, INK, { anchor: "middle" })
      + `<rect x="${bx}" y="${mid - 9}" width="${bw}" height="18" rx="9" fill="#e6eaf1"/><rect x="${bx}" y="${mid - 9}" width="${Math.max(18, bw * share)}" height="18" rx="9" fill="${c1}"/>`;
  });
  return frame(env, input, s);
}

// rows: [{ rank, name, logo, value, share 0–1, color, mark }], up to 20, in two columns past 10.
export function ladderCard(input, env) {
  const n = input.rows.length;
  const cols = n > 10 ? 2 : 1;
  const per = Math.ceil(n / cols), gap = 7, top = HEAD + 18;
  const rh = Math.min(74, (H - FOOT - top - 14 - gap * (per - 1)) / per);
  const cw = (W - PAD * 2 - (cols - 1) * 20) / cols;
  const s = input.rows.map((r, i) => {
    const x = PAD + Math.floor(i / per) * (cw + 20), y = top + (i % per) * (rh + gap), mid = y + rh / 2;
    const c = hex(r.color) || "#0055a5";
    const ink = r.mark ? textOn(c) : INK;
    const lh = rh - 14, nameX = x + 74 + lh + 14;
    const right = r.value != null ? 120 : cols === 1 ? 420 : 130;
    return box(x, y, cw, rh, r.mark ? c : "#ffffff")
      + text(x + 40, mid + 14, r.rank, 38, r.mark ? ink : MUTED, { anchor: "middle" })
      + (r.mark ? `<circle cx="${x + 74 + lh / 2}" cy="${mid}" r="${lh / 2 + 3}" fill="#ffffff"/>` : "") + image(env, r.logo, x + 74 + (r.mark ? 5 : 0), y + 7 + (r.mark ? 5 : 0), lh - (r.mark ? 10 : 0), lh - (r.mark ? 10 : 0))
      + fitLine(env, nameX, mid + 13, up(r.name), 37, x + cw - right - nameX - 10, ink, { min: 24 }).svg
      + (r.value != null ? text(x + cw - 18, mid + 14, r.value, 38, ink, { anchor: "end" })
        : `<rect x="${x + cw - right}" y="${mid - 7}" width="${right - 18}" height="14" rx="7" fill="${r.mark ? "rgba(255,255,255,0.3)" : "#e6eaf1"}"/><rect x="${x + cw - right}" y="${mid - 7}" width="${Math.max(14, (right - 18) * r.share)}" height="14" rx="7" fill="${r.mark ? ink : c}"/>`);
  }).join("");
  return frame(env, input, s);
}

// cols: [{ label, sub, players: [{ name, tag }] }] — every class has its column.
export function classCard(input, env) {
  const c1 = hex(input.color) || "#0055a5";
  const n = input.cols.length, gap = 12, top = HEAD + 18, cw = (W - PAD * 2 - gap * (n - 1)) / n, bottom = H - FOOT - 16;
  const most = Math.max(1, ...input.cols.map((c) => c.players.length));
  const shown = Math.min(most, 9);
  const rh = Math.min(74, (bottom - top - 84) / shown);
  const s = input.cols.map((c, i) => {
    const x = PAD + i * (cw + gap);
    const extra = c.players.length - shown;
    const list = extra > 0 ? [...c.players.slice(0, shown - 1), { name: `+${extra + 1} more`, tag: "" }] : c.players;
    return box(x, top, cw, bottom - top, "#ffffff") + `<path d="M ${x} ${top + 74} V ${top + 10} a 10 10 0 0 1 10 -10 H ${x + cw - 10} a 10 10 0 0 1 10 10 V ${top + 74} Z" fill="${c1}"/>`
      + fitLine(env, x + cw / 2, top + 38, up(c.label), 32, cw - 20, textOn(c1), { anchor: "middle" }).svg
      + fitLine(env, x + cw / 2, top + 63, up(c.sub), 20, cw - 20, textOn(c1), { anchor: "middle", spacing: 1, opacity: 0.8 }).svg
      + list.map((p, k) => {
        const y = top + 84 + k * rh;
        return fitLine(env, x + cw / 2, y + rh / 2 + (p.tag ? 4 : 11), up(p.name), 31, cw - 20, INK, { anchor: "middle", min: 20 }).svg
          + (p.tag ? text(x + cw / 2, y + rh / 2 + 25, clipText(env, up(p.tag), 19, cw - 20), 19, c1, { anchor: "middle", spacing: 0.5 }) : "")
          + (k < list.length - 1 ? `<rect x="${x + 16}" y="${y + rh - 1}" width="${cw - 32}" height="1.5" fill="#e6eaf1"/>` : "");
      }).join("");
  }).join("");
  return frame(env, input, s);
}
export const roomsImageUrls = (input) => [...new Set([input.logo, input.brandLogo, ...(input.rows || []).map((r) => r.logo)].filter(Boolean))];
export { IG_FONT };
