// api/live-ingest.js
//
// Vercel Cron target for We-Draft Live (schedule in vercel.json). Runs two
// ingestion ticks ~30s apart — see server/live/ingest.js. This is the only
// production path that calls CFBD; pages never trigger it.
//
// Games only (user, 2026-12-01 — Vercel bills every second a function is
// up): the cron still fires every minute, but a call does nothing beyond two
// small Firestore reads unless a game is near —
//   in a game window   from 30 min before a kickoff (CONFIG.PRE_KICK_MS)
//                      until POSTGAME_WINDOW_MS after it (final box scores
//                      land 3.5 h+ after kickoff, retried hourly), and
//   a schedule check   every IDLE_CHECK_MS otherwise, so a new week's slate,
//                      moved kickoff times and the season sync still happen
//                      (that's how the slate learns when the next games are).
// The second tick (the 30 s wait) runs only while a game is actually on.
//
// Auth: Vercel Cron sends `Authorization: Bearer $CRON_SECRET` when the
// CRON_SECRET env var is set on the project. Anything else gets a 401, so
// the public can't make us spend CFBD calls. The response is a small run
// summary — never the API key or raw provider data.
//
// The ingester modules (firebase-admin etc.) are loaded only after the auth
// check, inside the try: a load failure then shows up as a logged error on
// an authorized call instead of crashing every request at startup.

const POSTGAME_WINDOW_MS = 10 * 3600 * 1000;
const IDLE_CHECK_MS = 3 * 3600 * 1000;

// Is now inside any game's window (pre-kick → postgame)? Exported for tests.
function inGameWindow(games, now, preKickMs) {
  return (games || []).some((g) => {
    const start = Date.parse(g.startDate);
    if (!Number.isFinite(start)) return g.status === "in_progress";
    return start - preKickMs <= now && now <= start + POSTGAME_WINDOW_MS;
  });
}

async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "unauthorized" });
  }
  try {
    const { getFirestore } = require("../scripts/firebaseAdmin");
    const { runTick, isOn, CONFIG } = require("../server/live/ingest");
    const db = getFirestore();
    const now = Date.now();
    const [metaSnap, slateSnap] = await Promise.all([
      db.collection("liveMeta").doc("ingest").get(),
      db.collection("liveSlate").doc("current").get(),
    ]);
    const games = slateSnap.data()?.games || [];
    const lastAt = metaSnap.data()?.lastTick?.at || 0;
    if (!inGameWindow(games, now, CONFIG.PRE_KICK_MS) && now - lastAt < IDLE_CHECK_MS) {
      return res.status(200).json({ idle: "no game window" });
    }
    // Vercel Cron fires at most once a minute; live data wants ~30s, so while
    // a game is on each call runs a second tick half a minute after the first.
    const started = Date.now();
    const first = await runTick(db);
    if (!games.some((g) => isOn(g, Date.now()))) return res.status(200).json({ ticks: [first] });
    await new Promise((r) => setTimeout(r, Math.max(0, CONFIG.TICK_INTERVAL_MS - (Date.now() - started))));
    const second = await runTick(db);
    return res.status(200).json({ ticks: [first, second] });
  } catch (e) {
    console.error("live-ingest failed:", e.stack || e.message);
    // Only an authorized caller gets here — the message helps diagnose a
    // misconfigured deploy (missing env var, module load failure).
    return res.status(500).json({ error: "ingest failed", detail: String(e.message || e).slice(0, 300) });
  }
}

module.exports = handler;
module.exports.inGameWindow = inGameWindow;
