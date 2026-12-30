// api/weekly-email.js
//
// The weekly email (server/weeklyEmail): Admin → Email's issues, and the
// Vercel cron that sends a scheduled one (vercel.json: every 10 minutes,
// Tuesday to Thursday UTC — Tuesday in New York, and any carry-over).
//
// GET with Authorization: Bearer $CRON_SECRET → send what's due
// GET (admin)            → { provider, settings, audience, usage, issues }
// GET ?issue=id (admin)  → { issue, blockers }
// POST { action, … } (admin): settings · create · save · delete · test ·
//   schedule · unschedule · send · continue · stop
const crypto = require("crypto");
const { getFirestore } = require("../scripts/firebaseAdmin");
const { requireAdmin } = require("../server/shop/auth");
const { activeProvider } = require("../server/weeklyEmail/provider");
const W = require("../server/weeklyEmail");

function isCron(header, secret) {
  if (!secret) return false;
  const h = (s) => crypto.createHash("sha256").update(String(s)).digest();
  return crypto.timingSafeEqual(h(header || ""), h(`Bearer ${secret}`));
}

const ACTIONS = {
  settings: (db, b) => W.saveSettings(db, b),
  create: async (db, b) => ({ id: await W.createIssue(db, b.copyOf) }),
  save: async (db, b) => ({ rev: await W.saveIssue(db, b.id, b.issue, b.rev) }),
  delete: (db, b) => W.deleteIssue(db, b.id),
  test: (db, b, admin) => W.sendTest(db, b.id, b.to, admin.uid),
  schedule: (db, b) => W.scheduleIssue(db, b.id, Number(b.at), b.rev),
  unschedule: (db, b) => W.unschedule(db, b.id),
  send: async (db, b) => { await W.startNow(db, b.id, b.rev); await W.runIssue(db, b.id); },
  continue: (db, b) => W.runIssue(db, b.id),
  stop: (db, b) => W.stopIssue(db, b.id),
};

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const db = getFirestore();
    if (req.method === "GET" && isCron(req.headers.authorization, process.env.CRON_SECRET)) return res.status(200).json(await W.runDue(db));
    const admin = await requireAdmin(req, db);

    if (req.method === "GET" && req.query?.issue) {
      const issue = await W.readIssue(db, String(req.query.issue));
      return res.status(200).json({ issue, blockers: await W.blockers(db, issue) });
    }
    if (req.method === "GET") {
      const p = activeProvider();
      const [settings, people, used, snap] = await Promise.all([W.settings(db, p), W.audience(db), W.usage(db, Date.now()), db.collection("emailIssues").orderBy("createdAt", "desc").limit(30).get()]);
      const issues = snap.docs.map((d) => { const { blocks, ...rest } = d.data(); return { id: d.id, ...rest }; });
      return res.status(200).json({ provider: { name: p.name, dailyLimit: p.dailyLimit, problem: p.ready() }, settings, audience: people.length, usedToday: used.total, issues });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "GET or POST only." });
    const act = Object.prototype.hasOwnProperty.call(ACTIONS, req.body?.action) && ACTIONS[req.body.action];
    if (!act) return res.status(400).json({ error: "Unknown action." });
    return res.status(200).json({ ok: true, ...(await act(db, req.body, admin)) });
  } catch (e) {
    if (!e.status) console.error("[weekly-email]", e);
    return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong." });
  }
};
