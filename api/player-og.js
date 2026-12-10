// api/player-og.js
//
// A player page's search / link-preview image (server/playerOgImage.mjs):
// his headshot cut-out on a We-Draft.com "scouting report" cover. The page
// itself keeps its own header — only its og:image and structured data point
// here (PlayerProfile.js), so Google and link previews get the designed
// cover instead of a sidebar video thumbnail.
//
//   GET ?player={slug}&frame=wide     1200 × 675   og:image (default)
//   GET ?player={slug}&frame=four3    1200 × 900
//   GET ?player={slug}&frame=square   1200 × 1200
// The page asks for it by a descriptive filename (api/player-og/[file].js:
// /api/player-og/austin-simmons-2027-qb-scouting-report.png), which lands here.
//
// No headshot (or an unreleased class): a 404 marked noindex. The cover
// only changes with his name / position / school / headshot, so it's cached
// at the edge for a day and served stale for a week while it redraws.
const FRAMES = ["wide", "four3", "square"];
// Must match src/utils/prospectYears.js UNRELEASED_YEARS (that file pulls in
// React and the client SDK, so it isn't imported here).
const UNRELEASED_YEARS = ["2030"];

function notFound(res, cache) {
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("Cache-Control", cache);
  return res.status(404).json({ error: "no image" });
}

module.exports = async function handler(req, res) {
  const slug = String(req.query?.player || "").trim().toLowerCase();
  const frame = FRAMES.includes(String(req.query?.frame || "")) ? String(req.query.frame) : "wide";
  if (!/^[a-z0-9-]{3,120}$/.test(slug)) return notFound(res, "public, max-age=86400");
  if (UNRELEASED_YEARS.some((y) => slug.includes(`-${y}`))) return notFound(res, "public, max-age=3600");
  try {
    const { getFirestore } = require("../scripts/firebaseAdmin");
    const { playerOgPng } = await import("../server/playerOgImage.mjs");
    const out = await playerOgPng(getFirestore(), slug, frame);
    if (!out || UNRELEASED_YEARS.includes(String(out.player?.Eligible))) return notFound(res, "public, max-age=300, s-maxage=3600");
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
    return res.status(200).send(out.png);
  } catch (e) {
    console.error("player-og:", e);
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json({ error: "render failed" });
  }
};
