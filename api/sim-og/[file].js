// api/sim-og/[file].js
//
// The Draft Sim pages' images at descriptive filenames — what their og:image
// and structured data (src/utils/draftSim/meta.js simImages) point at:
//
//   /api/sim-og/new-york-jets-2027-mock-draft-simulator.png       1200 × 675
//   /api/sim-og/new-york-jets-2027-mock-draft-simulator-4x3.png   1200 × 900
//   /api/sim-og/new-york-jets-2027-mock-draft-simulator-1x1.png   1200 × 1200
//   /api/sim-og/2027-mock-draft-simulator.png                     the main page
//
// Handed to api/sim-og.js as ?team=&year=&frame=. The team's name → its
// abbreviation from the same names the pages use (coachHistory NFL_TEAMS).
const handler = require("../sim-og.js");

const FILE = /^(?:([a-z0-9-]+)-)?(20\d\d)-mock-draft-simulator(-4x3|-1x1)?\.png$/;
const FRAME = { "": "wide", "-4x3": "four3", "-1x1": "square" };
const slugOf = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

module.exports = async function simOgFile(req, res) {
  const m = FILE.exec(String(req.query?.file || "").toLowerCase());
  let team = m && !m[1] ? "MAIN" : null;
  if (m && m[1]) {
    const { NFL_TEAMS } = await import("../../src/utils/coachHistory.js");
    team = Object.keys(NFL_TEAMS).find((abbr) => slugOf(NFL_TEAMS[abbr]) === m[1]) || null;
  }
  if (!team) {
    res.setHeader("X-Robots-Tag", "noindex");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.status(404).json({ error: "no image" });
  }
  req.query = { ...req.query, team, year: m[2], frame: FRAME[m[3] || ""] };
  return handler(req, res);
};
