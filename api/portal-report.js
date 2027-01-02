// api/portal-report.js
//
// "Missing someone?" on a team's Targets page (components/portal/
// TeamTargets.jsx):
//   POST { name, team, status, other, link, website }
//     status  in (entered from team) | to (committed to team, other: from) |
//             left (team's player committed to other) | stay (withdrew)
// → portalReports/{day-name-team-status} { …, count, state: "open", createdAt, lastAt }. Nothing
// here is public: the admin approves or dismisses each one in Admin → Go →
// Portal. The same report twice only raises its count. Written only here, so
// the collection stays closed. website is a trap field people never see.
// Limits: PER_PERSON a day from one address (kept only as a hash salted with
// the day), PER_DAY in all.
const crypto = require("crypto");

const PER_PERSON = 10;
const PER_DAY = 300;
const STATUS = ["in", "to", "left", "stay"];
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
const slug = (s) => s.normalize("NFD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "POST only" }); }
  const b = req.body && typeof req.body === "object" ? req.body : {};
  if (clean(b.website, 10)) return res.status(200).json({ ok: true });
  const link = clean(b.link, 300);
  const x = {
    name: clean(b.name, 80), team: clean(b.team, 80), status: STATUS.includes(b.status) ? b.status : "in", other: clean(b.other, 80),
    link: /^https?:\/\/[^\s]+$/i.test(link) ? link : "",
  };
  if (!slug(x.name) || !slug(x.team)) return res.status(400).json({ error: "Add the player's name." });
  try {
    const db = require("../scripts/firebaseAdmin").getFirestore();
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    // x-real-ip is set by Vercel; the forwarded list's first entry can be the sender's own.
    const ip = String(req.headers["x-real-ip"] || String(req.headers["x-forwarded-for"] || "").split(",").pop() || "").trim();
    const who = crypto.createHash("sha256").update(`${day}|${process.env.GOOGLE_SERVICE_ACCOUNT_KEY || ""}|${ip}`).digest("hex").slice(0, 24);
    const limits = db.collection("portalReportLimits").doc(day);
    const ref = db.collection("portalReports").doc(`${day}-${slug(x.name)}-${slug(x.team)}-${x.status}`.slice(0, 200));
    const ok = await db.runTransaction(async (t) => {
      const [lim, old] = [await t.get(limits), await t.get(ref)];
      const cur = lim.data() || {};
      const mine = cur.by?.[who] || 0;
      if (mine >= PER_PERSON || (cur.total || 0) >= PER_DAY) return false;
      t.set(limits, { total: (cur.total || 0) + 1, by: { ...(cur.by || {}), [who]: mine + 1 } });
      if (old.exists) t.update(ref, { count: (old.data().count || 1) + 1, lastAt: now });
      else t.create(ref, { ...x, count: 1, state: "open", createdAt: now, lastAt: now });
      return true;
    });
    if (!ok) return res.status(429).json({ error: "That's the limit for today. Thanks for the help." });
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("portal-report:", e);
    return res.status(500).json({ error: "That didn't send. Please try again." });
  }
};
