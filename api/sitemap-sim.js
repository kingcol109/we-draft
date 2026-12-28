// api/sitemap-sim.js — /sitemap-sim.xml (vercel.json rewrite)
//
// The Draft Sim's main pages, dated by when their class's Weekly Mock last
// went up (user, 2026-12-26: "every time the weekly mock is updated"). Its
// own small sitemap, read live, because the rest (scripts/generate-sitemap.js)
// are files written at build time — their dates only move when we deploy.
// Listed in sitemap.xml, which leaves these two pages out. The page shows
// the same date (DraftSim.jsx) and has it in its structured data.
//
// Cached an hour at the edge. If the date can't be read it's a 503, which
// Google retries — never a made-up date.

const SITE = "https://we-draft.com";
// { path, doc: the class's Weekly Mock summary (weeklyMockNews.js summaryDocId) }
const PAGES = [
  { path: "/draftsim", doc: "weeklyMock", priority: 0.8 },
  { path: "/draftsim/2028", doc: "weeklyMock2028", priority: 0.65 },
];

// dates: a Date (or null: no Weekly Mock yet → no lastmod) per page.
function simSitemap(dates) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map((p, i) => `  <url>
    <loc>${SITE}${p.path}</loc>${dates[i] ? `
    <lastmod>${dates[i].toISOString()}</lastmod>` : ""}
    <priority>${p.priority}</priority>
  </url>`).join("\n")}
</urlset>
`;
}

module.exports = async function handler(req, res) {
  try {
    const { getFirestore } = require("../scripts/firebaseAdmin");
    const db = getFirestore();
    const docs = await db.getAll(...PAGES.map((p) => db.collection("config").doc(p.doc)));
    const xml = simSitemap(docs.map((d) => d.data()?.publishedAt?.toDate?.() || null));
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=3600");
    return res.status(200).send(xml);
  } catch (e) {
    console.error("sitemap-sim failed:", e.message);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Retry-After", "3600");
    return res.status(503).send("sitemap unavailable");
  }
};
module.exports.simSitemap = simSitemap;
