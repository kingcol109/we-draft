// api/hoops.js — We-Draft Hoops (src/hoops, server/hoops/sources.js).
//
// POST { action, ... } with Authorization: Bearer <Firebase ID token>. Closed
// to the public: every action needs an admin or a Hoops contributor
// (hoopsContributors/{uid}, the same check as firestore.rules isHoops()).
//   teams    { source }          leagues: ncaa, nbl, E (EuroLeague), U (EuroCup)
//   roster   { source, team }    a team's players, ready to add
//   search   { term }            college players by name
//   recruits { year }            a recruiting class's top 150
//   enrich   { player }          a recruit matched to his college roster
//   standings                    the NBA standings, for the draft order
//   games    { source, team }    finished games, for Game Notes
//   stats    { ids? }            refresh season stats on hoopsPlayers
//
// GET with Authorization: Bearer $CRON_SECRET: Vercel Cron (vercel.json), the
// same stats refresh for everyone, each morning of the season.
const crypto = require("crypto");
const { getFirestore } = require("../scripts/firebaseAdmin");
const { requireUser } = require("../server/shop/auth");
const { rateLimit } = require("../server/shop/rateLimit");
const { sendError } = require("../server/shop/http");
const src = require("../server/hoops/sources");

async function requireHoops(req, db) {
  const u = await requireUser(req);
  const [me, contributor] = await Promise.all([db.doc(`users/${u.uid}`).get(), db.doc(`hoopsContributors/${u.uid}`).get()]);
  if (me.data()?.role !== "admin" && !contributor.exists) throw src.publicError(403, "We-Draft Hoops isn't open yet.");
  return u;
}

function cronAuthorized(header, secret) {
  if (!secret) return false;
  const h = (s) => crypto.createHash("sha256").update(String(s)).digest();
  return crypto.timingSafeEqual(h(header || ""), h(`Bearer ${secret}`));
}

// A player with no line this season (or whose source failed) keeps what he has.
async function refreshStats(db, ids) {
  const snap = await db.collection("hoopsPlayers").get();
  const players = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !ids || ids.has(p.id));
  const { stats, failed } = await src.statsFor(players);
  const at = new Date().toISOString();
  const entries = Object.entries(stats);
  for (let i = 0; i < entries.length; i += 400) {
    const batch = db.batch();
    entries.slice(i, i + 400).forEach(([id, Stats]) => batch.update(db.doc(`hoopsPlayers/${id}`), { Stats, StatsAt: at }));
    await batch.commit();
  }
  return { updated: entries.length, checked: players.length, stats, at, failed };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (req.method === "GET") {
    if (!cronAuthorized(req.headers.authorization, process.env.CRON_SECRET)) return res.status(401).json({ error: "unauthorized" });
    try {
      const { updated, checked, failed } = await refreshStats(getFirestore());
      if (failed.length) console.error("hoops stats:", failed.join(" | "));
      return res.status(failed.length ? 502 : 200).json({ updated, checked, failed });
    } catch (e) { return sendError(res, e, "hoops"); }
  }
  if (req.method !== "POST") return res.status(405).json({ error: "POST only." });
  const db = getFirestore();
  const b = req.body && typeof req.body === "object" ? req.body : {};
  try {
    await requireHoops(req, db);
    await rateLimit(db, req, "hoops", 200, 600);
    switch (b.action) {
      case "teams": return res.status(200).json({ teams: await src.teams(b.source) });
      case "roster": return res.status(200).json(await src.roster(b.source, b.team));
      case "standings": return res.status(200).json({ standings: await src.standings() });
      case "games": return res.status(200).json({ games: await src.games(b.source, String(b.team || "")) });
      case "search": {
        const term = String(b.term || "").trim().slice(0, 60);
        if (term.length < 3) throw src.publicError(400, "Type at least three letters.");
        return res.status(200).json({ players: await src.search(term) });
      }
      case "recruits": {
        if (!/^20[2-3]\d$/.test(String(b.year))) throw src.publicError(400, "Pick a recruiting class.");
        return res.status(200).json({ players: await src.recruits(b.year) });
      }
      case "enrich": return res.status(200).json({ player: await src.enrich(b.player && typeof b.player === "object" ? b.player : {}) });
      case "stats": return res.status(200).json(await refreshStats(db, Array.isArray(b.ids) ? new Set(b.ids) : null));
      default: throw src.publicError(400, "Unknown action.");
    }
  } catch (e) {
    return sendError(res, e, "hoops");
  }
};
