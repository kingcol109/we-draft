// api/creator-og.js
//
// A creator page's link-preview image (server/creatorOgImage.mjs): their
// picture, name, tagline and three Spotlight players in their own colors.
// /creator/{profileId} points its og:image here.
//
//   GET /api/creator-og?id={profileId}     1200 × 630 PNG
//
// Only for a public page (page.on, users.creatorPage, users.creator) —
// otherwise a 404 marked noindex. Locally (no VERCEL env) &preview=1 draws
// a private page too, for testing. Cached at the edge for an hour, served
// stale for a day while it redraws (their Spotlights change more often
// than a player's cover).
function notFound(res, cache) {
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("Cache-Control", cache);
  return res.status(404).json({ error: "no image" });
}

module.exports = async function handler(req, res) {
  const id = String(req.query?.id || "").trim().replace(/\.png$/i, "");
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return notFound(res, "public, max-age=86400");
  const preview = !process.env.VERCEL && String(req.query?.preview || "") === "1";
  try {
    const { getFirestore } = require("../scripts/firebaseAdmin");
    const { creatorOgOf, creatorOgPng, isPublicPage } = await import("../server/creatorOgImage.mjs");
    const db = getFirestore();
    const found = await creatorOgOf(db, id);
    if (!found || (!preview && !isPublicPage(found))) return notFound(res, "public, max-age=300, s-maxage=600");
    const out = await creatorOgPng(db, id);
    if (!out) return notFound(res, "public, max-age=300, s-maxage=600");
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", preview ? "no-store" : "public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).send(out.png);
  } catch (e) {
    console.error("creator-og:", e);
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json({ error: "render failed" });
  }
};
