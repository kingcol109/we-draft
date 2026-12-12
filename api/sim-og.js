// api/sim-og.js
//
// The Draft Sim pages' search / link-preview images (server/simOgImage.mjs):
// a team's (its colors, logo and name) or the main page's (We-Draft.com blue
// and gold over the 32 teams' logos). No players on them. The pages point og:image and their structured data here, by a
// descriptive filename (api/sim-og/[file].js).
//
//   GET ?team=NYJ&year=2027&frame=wide     1200 × 675   og:image (default)
//   GET ?team=NYJ&year=2027&frame=four3    1200 × 900
//   GET ?team=NYJ&year=2027&frame=square   1200 × 1200
//   GET ?team=main&year=2027…              the main page's
//
// They only change with a team's branding: cached at the edge for a day and
// served stale for a week while they redraw.
const FRAMES = ["wide", "four3", "square"];
const YEARS = ["2027", "2028"];

function notFound(res) {
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("Cache-Control", "public, max-age=86400");
  return res.status(404).json({ error: "no image" });
}

module.exports = async function handler(req, res) {
  const team = String(req.query?.team || "").trim().toUpperCase();
  const year = String(req.query?.year || "2027");
  const frame = FRAMES.includes(String(req.query?.frame || "")) ? String(req.query.frame) : "wide";
  if (!YEARS.includes(year) || !/^(MAIN|[A-Z]{2,3})$/.test(team)) return notFound(res);
  try {
    const { getFirestore } = require("../scripts/firebaseAdmin");
    const { teamOgPng, mainOgPng } = await import("../server/simOgImage.mjs");
    const db = getFirestore();
    const png = team === "MAIN" ? await mainOgPng(db, year, frame) : await teamOgPng(db, team, year, frame);
    if (!png) return notFound(res);
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
    return res.status(200).send(png);
  } catch (e) {
    console.error("sim-og:", e);
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json({ error: "render failed" });
  }
};
