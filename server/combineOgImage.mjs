// server/combineOgImage.mjs
//
// The Combine record pages' link-preview image (1200 × 675): the list's name
// and its top three in their schools' colors, as the page's leaderboard shows
// them. A position with no drill (/events/combine/qb) shows its 40 times.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import { plainImage } from "./firstPickImage.mjs";
import { combineOverall, withLiveResults, formatCombine, isProDayYear, COMBINE_EVENT_YEAR } from "../src/utils/combineData.js";
import { toNumber } from "../src/utils/historicalStats.js";

const require = createRequire(import.meta.url);
const { renderPng, pngSize, measure } = require("./stream-manager/thumbnail");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const [W, H] = [1200, 675];
const NAVY = "#002a57", GOLD = "#f6a21d";
const MEDAL = [["#f6c945", "#3d2c00"], ["#d5dbe3", "#2b3440"], ["#d9985f", "#3a1d06"]];
const WHO = { QB: "Quarterback", RB: "Running Back", WR: "Wide Receiver", TE: "Tight End", OL: "Offensive Lineman", EDGE: "Edge Rusher", DL: "Defensive Lineman", LB: "Linebacker", DB: "Defensive Back" };
const DRILL = {
  "40-yard-dash": ["forty", "Fastest", "40 Yard Dash Times"], "vertical-jump": ["vertical", "Highest", "Vertical Jumps"], "broad-jump": ["broad", "Longest", "Broad Jumps"],
  "bench-press": ["bench", "Most", "Bench Press Reps"], "3-cone-drill": ["threeCone", "Fastest", "3 Cone Drill Times"], "20-yard-shuttle": ["shuttle", "Fastest", "20 Yard Shuttle Times"],
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fit = (t, maxW, max) => Math.max(18, Math.min(max, Math.floor((maxW / Math.max(1, measure(t, 100))) * 100)));
const text = (x, y, size, fill, str, extra = "") => `<text x="${x}" y="${y}" font-family="Bebas Neue" font-size="${size}" fill="${fill}" ${extra}>${esc(str)}</text>`;
const box = (im, x, y, w, h) => {
  if (!im) return "";
  const k = Math.min(w / im.w, h / im.h);
  return `<image href="${im.href}" x="${x + (w - im.w * k) / 2}" y="${y + (h - im.h * k) / 2}" width="${im.w * k}" height="${im.h * k}"/>`;
};
// A school color dark enough for white type.
function lum(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || ""));
  if (!m) return 1;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const fill = (...cs) => { const c = cs.find((x) => lum(x) < 0.3); return c ? (String(c).startsWith("#") ? c : `#${c}`) : "#1d2b40"; };

export function combineOgSvg({ title, rows, wdLogo }) {
  let b = `<rect width="${W}" height="${H}" fill="${NAVY}"/>`;
  const ts = fit(title.toUpperCase(), W - 100, 84);
  b += text(50, 44 + ts * 0.82, ts, "#ffffff", title.toUpperCase());
  b += text(50, 156, 32, GOLD, "NFL COMBINE HISTORY · ALL-TIME TOP 3", 'letter-spacing="2"');
  rows.forEach((r, i) => {
    const y = 180 + i * 132, h = 122;
    const val = r.value;
    const vs = 84, vw = measure(val, vs);
    b += `<rect x="50" y="${y}" width="${W - 100}" height="${h}" rx="14" fill="${r.color}"/><rect x="50" y="${y}" width="${W - 100}" height="${h}" rx="14" fill="#000" opacity="0.12"/>`;
    b += `<circle cx="104" cy="${y + h / 2}" r="29" fill="${MEDAL[i][0]}"/>${text(104, y + h / 2 + 14, 40, MEDAL[i][1], String(i + 1), 'text-anchor="middle"')}`;
    b += box(r.logo, 152, y + 14, 110, h - 28);
    const maxW = W - 50 - 30 - vw - 30 - 284;
    b += text(284, y + 68, fit(r.name.toUpperCase(), maxW, 62), "#ffffff", r.name.toUpperCase());
    b += text(284, y + 103, fit(r.sub.toUpperCase(), maxW, 29), "#e6ecf4", r.sub.toUpperCase(), 'letter-spacing="1"');
    b += text(W - 80, y + h / 2 + vs * 0.35, vs, "#ffffff", val, 'text-anchor="end"');
  });
  b += box(wdLogo, W - 50 - 210, 594, 210, 62) + `<rect y="${H - 10}" width="${W}" height="10" fill="${GOLD}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${b}</svg>`;
}

// This year's results typed in so far, as the page folds them in.
async function liveProfiles(db, index) {
  if (index.years?.[COMBINE_EVENT_YEAR]) return index.profiles;
  const p = (await db.collection("events").doc(String(COMBINE_EVENT_YEAR)).get()).data()?.combine?.p || {};
  // Participants carry their own name, position and school (utils/events.js).
  const people = Object.entries(p).map(([id, x]) => ({ ...x, id, results: Object.fromEntries(Object.entries(x?.results || {}).filter(([, v]) => v !== "" && v != null).map(([k, v]) => [k, toNumber(v)])) }));
  return withLiveResults(index.profiles, people, COMBINE_EVENT_YEAR);
}

// → png or null. pos: "QB" or ""; drill: a DRILL slug or "".
export async function combineOgPng(db, pos, drill) {
  if ((pos && !WHO[pos]) || (drill && !DRILL[drill]) || (!pos && !drill)) return null;
  const [key, word, thing] = DRILL[drill || "40-yard-dash"];
  const index = (await db.collection("compSnapshots").doc("_combineIndex").get()).data();
  if (!index?.profiles) return null;
  const profiles = await liveProfiles(db, index);
  const top = ((pos ? profiles[pos]?.[key] : combineOverall(profiles)[key])?.top || []).slice(0, 3);
  if (!top.length) return null;
  const names = [...new Set(top.map((t) => t.school).filter(Boolean))];
  const brands = names.length ? Object.fromEntries((await db.collection("schools").where("School", "in", names).get()).docs.map((d) => [d.data().School, d.data()])) : {};
  const rows = await Promise.all(top.map(async (t) => {
    const s = brands[t.school] || {};
    const url = s.LogoDark || s.Logo1;
    const im = url ? await plainImage(url).catch(() => null) : null;
    return {
      name: t.name, value: formatCombine(key, t.value), color: fill(s.Color1, s.Color2), logo: im && { ...im, w: im.w || 512, h: im.h || 512 },
      sub: [pos ? "" : t.position, t.school, t.year, isProDayYear(t.year) ? "Pro day" : ""].filter(Boolean).join(" · "),
    };
  }));
  const wd = fs.readFileSync(path.join(ROOT, "src", "assets", "Logo2.png"));
  return renderPng(combineOgSvg({ title: `${word} ${pos ? `${WHO[pos]} ` : ""}${thing}`, rows, wdLogo: { href: `data:image/png;base64,${wd.toString("base64")}`, ...pngSize(wd) } })).png;
}
