// api/player-og/[file].js
//
// A player page's cover image at a descriptive filename — what the page's
// og:image and structured data (PlayerProfile.js playerOgUrl) point at:
//
//   /api/player-og/austin-simmons-2027-qb-scouting-report.png       1200 × 675
//   /api/player-og/austin-simmons-2027-qb-scouting-report-4x3.png   1200 × 900
//   /api/player-og/austin-simmons-2027-qb-scouting-report-1x1.png   1200 × 1200
//
// Handed to api/player-og.js (the drawing, the 404s, the caching) as
// ?player=&frame=.
const handler = require("../player-og.js");

const FILE = /^([a-z0-9-]{3,120})-scouting-report(-4x3|-1x1)?\.png$/;
const FRAME = { "": "wide", "-4x3": "four3", "-1x1": "square" };

module.exports = function playerOgFile(req, res) {
  const m = FILE.exec(String(req.query?.file || "").toLowerCase());
  if (!m) {
    res.setHeader("X-Robots-Tag", "noindex");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.status(404).json({ error: "no image" });
  }
  req.query = { ...req.query, player: m[1], frame: FRAME[m[2] || ""] };
  return handler(req, res);
};
