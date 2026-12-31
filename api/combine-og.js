// api/combine-og.js
//
// The Combine record pages' link-preview image (server/combineOgImage.mjs):
//   GET ?pos=QB&drill=40-yard-dash    a position's top three in a drill
//   GET ?drill=40-yard-dash           every position together
//   GET ?pos=QB                       the position's page
// Cached at the edge for an hour (results are entered live in Combine week).
module.exports = async function handler(req, res) {
  const pos = String(req.query?.pos || "").toUpperCase();
  const drill = String(req.query?.drill || "").toLowerCase();
  try {
    const { getFirestore } = require("../scripts/firebaseAdmin");
    const { combineOgPng } = await import("../server/combineOgImage.mjs");
    const png = await combineOgPng(getFirestore(), pos, drill);
    if (!png) {
      res.setHeader("X-Robots-Tag", "noindex");
      res.setHeader("Cache-Control", "public, max-age=3600");
      return res.status(404).json({ error: "no image" });
    }
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600, stale-while-revalidate=604800");
    return res.status(200).send(png);
  } catch (e) {
    console.error("combine-og:", e);
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json({ error: "render failed" });
  }
};
