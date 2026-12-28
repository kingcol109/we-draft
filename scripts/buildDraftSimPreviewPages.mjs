// scripts/buildDraftSimPreviewPages.mjs
//
// After `react-scripts build`: a static copy of build/index.html for every
// Draft Sim page — /draftsim, /draftsim/{team}, /draftsim/2028 and
// /draftsim/2028/{team} — with that page's own title, description,
// canonical URL and preview image already in its <head>. Link previews
// (iMessage, X, Discord, Slack…) read the raw HTML and never run the app,
// so without these every team link previews as the generic site.
//
// Written as build/draftsim/nyj.html etc.; firebase.json's cleanUrls serves
// /draftsim/nyj from it ahead of the catch-all rewrite. Each copy is still
// the full app — it boots exactly like index.html, and the tags carry
// data-rh so the page's own Helmet (DraftSimMeta.jsx) takes them over
// instead of doubling them. Tags: utils/draftSim/meta.js, the same ones
// Helmet sets. No network, no Firestore.
// Usage (run by `npm run build`):
//   node scripts/buildDraftSimPreviewPages.mjs
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { dirname } from "path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { simMeta, simPath, SIM_IMAGE_SIZE } from "../src/utils/draftSim/meta.js";
import { dynastyMeta, dynastyPath, DYNASTY_META_YEARS } from "../src/utils/dynastySim/meta.js";
import { SIM_YEARS, REDRAFT_YEARS } from "../src/utils/draftSim/years.js";
import { SimShell } from "../src/components/draftSim/simHero.js";
import { NFL_TEAM_ABBRS } from "../src/utils/coachHistory.js";

const BUILD = "build";
const html = readFileSync(`${BUILD}/index.html`, "utf8");
if (!/<title>[^<]*<\/title>/.test(html)) throw new Error("build/index.html has no <title> to replace");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// The setup screens (/draftsim, /draftsim/2028, /draftsim/2015 …) also start
// with their heading and intro in the page itself (simHero.js SimShell), so
// they show before the app has loaded; React swaps in the real page. The
// script is utils/pageZoom.js targetZoom, so a laptop's page doesn't resize
// when the app starts — keep them in step. The bar is the navbar's room.
// vercel.json rewrites send visitors to these files.
const ROOT = '<div id="root"></div>';
if (!html.includes(ROOT)) throw new Error("build/index.html has no empty #root to fill");
const ZOOM = '<script>(function(){try{var w=innerWidth;if(matchMedia("(hover: hover) and (pointer: fine)").matches&&w>=1024&&w<1600)document.documentElement.style.zoom=String(Math.max(.8,Math.round(w/1600*100)/100))}catch(e){}})()</script>';
const NAV = '<div style="position:fixed;top:0;left:0;right:0;height:66px;background:#0055a5;z-index:1"></div>';
const withShell = (page, year) => page.replace(ROOT, () => `<div id="root">${ZOOM}${NAV}<div class="wd-main">${renderToStaticMarkup(createElement(SimShell, { year }))}</div></div>`);

function pageFor(page, meta = simMeta) {
  const m = meta(page);
  const tag = (attr, key, content) => `<meta data-rh="true" ${attr}="${key}" content="${esc(content)}"/>`;
  const tags = [
    tag("name", "description", m.description),
    `<link data-rh="true" rel="canonical" href="${esc(m.url)}"/>`,
    tag("property", "og:type", "website"),
    tag("property", "og:title", m.title),
    tag("property", "og:description", m.description),
    tag("property", "og:url", m.url),
    tag("property", "og:image", m.image),
    tag("property", "og:image:width", String(m.images ? SIM_IMAGE_SIZE[0] : 1200)),
    tag("property", "og:image:height", String(m.images ? SIM_IMAGE_SIZE[1] : 630)),
    tag("property", "og:image:alt", m.imageAlt),
    tag("property", "og:site_name", "We-Draft.com"),
    tag("name", "twitter:card", "summary_large_image"),
    tag("name", "twitter:title", m.title),
    tag("name", "twitter:description", m.description),
    tag("name", "twitter:image", m.image),
  ].join("");
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(m.title)}</title>`)
    .replace("</head>", `${tags}</head>`);
}

let n = 0;
SIM_YEARS.forEach((year) => {
  [null, ...NFL_TEAM_ABBRS].forEach((team) => {
    const file = `${BUILD}${simPath({ team, year })}.html`;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, team ? pageFor({ team, year }) : withShell(pageFor({ team, year }), year));
    n += 1;
  });
});
// Re-drafts of past classes (/draftsim/2015).
REDRAFT_YEARS.forEach((year) => {
  writeFileSync(`${BUILD}${simPath({ team: null, year })}.html`, withShell(pageFor({ team: null, year }), year));
  n += 1;
});
// The Dynasty Draft Sim's classes (/draftsim/dynasty/2027 …).
DYNASTY_META_YEARS.forEach((year) => {
  const file = `${BUILD}${dynastyPath(year)}.html`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, pageFor(year, dynastyMeta));
  n += 1;
});
console.log(`Draft Sim preview pages: wrote ${n} (${SIM_YEARS.join(", ")} × setup + ${NFL_TEAM_ABBRS.length} teams)`);
