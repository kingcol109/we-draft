// api/ai-writeups.js — AI write-ups (server/ai/weeklyWriteups.js).
// POST { action: "status" | "preview" | "run", weekId, force } with the
// admin's Firebase ID token; admins only (checked here, server-side).
// Made once a week from Admin → Mock Draft → Weekly Mock — never on a sim.

const { getFirestore } = require("../scripts/firebaseAdmin");
const { requireAdmin } = require("../server/shop/auth");
const { sendError } = require("../server/shop/http");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only." });
  try {
    const db = getFirestore();
    const admin = await requireAdmin(req, db);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { handle } = require("../server/ai/weeklyWriteups");
    return res.status(200).json(await handle(db, String(body.action || "status"), { weekId: body.weekId || null, force: !!body.force }, admin.uid));
  } catch (e) {
    return sendError(res, e, "ai-writeups");
  }
};
