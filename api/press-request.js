// api/press-request.js
//
// "Need a number we don't show?" on the writers' kits (user, 2026-12-27):
//   POST { name, outlet, email, question, team, page, ref, website }
// → pressRequests/{id} { …, status: "open", createdAt }, read and answered in
// Admin → Content → Press. Written only here, so the collection stays closed
// to the public. website is a trap field people never see: a bot that fills
// it gets a yes and nothing is saved. Limits: PER_PERSON a day from one
// address (kept only as a hash salted with the day), PER_DAY in all.
const crypto = require("crypto");

const PER_PERSON = 5;
const PER_DAY = 100;
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max);

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "POST only" }); }
  const b = req.body && typeof req.body === "object" ? req.body : {};
  if (clean(b.website, 10)) return res.status(200).json({ ok: true });
  const x = {
    name: clean(b.name, 80), outlet: clean(b.outlet, 120), email: clean(b.email, 160), question: clean(b.question, 1500),
    team: /^[A-Za-z]{2,3}$/.test(String(b.team || "")) ? String(b.team).toUpperCase() : "", page: clean(b.page, 120), ref: clean(b.ref, 60),
  };
  if (!x.name || !x.question) return res.status(400).json({ error: "Please add your name and your question." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email)) return res.status(400).json({ error: "Please add an email we can answer." });
  try {
    const db = require("../scripts/firebaseAdmin").getFirestore();
    const day = new Date().toISOString().slice(0, 10);
    // x-real-ip is set by Vercel; the forwarded list's first entry can be the sender's own.
    const ip = String(req.headers["x-real-ip"] || String(req.headers["x-forwarded-for"] || "").split(",").pop() || "").trim();
    const who = crypto.createHash("sha256").update(`${day}|${process.env.GOOGLE_SERVICE_ACCOUNT_KEY || ""}|${ip}`).digest("hex").slice(0, 24);
    const limits = db.collection("pressRequestLimits").doc(day);
    const ok = await db.runTransaction(async (t) => {
      const cur = (await t.get(limits)).data() || {};
      const mine = cur.by?.[who] || 0;
      if (mine >= PER_PERSON || (cur.total || 0) >= PER_DAY) return false;
      t.set(limits, { total: (cur.total || 0) + 1, by: { ...(cur.by || {}), [who]: mine + 1 } });
      t.create(db.collection("pressRequests").doc(), { ...x, status: "open", createdAt: new Date() });
      return true;
    });
    if (!ok) return res.status(429).json({ error: "That's the limit for today. Please message us on X at @WeDraftSite." });
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("press-request:", e);
    return res.status(500).json({ error: "It didn't send. Please try again." });
  }
};
