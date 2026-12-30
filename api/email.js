// api/email.js
//
// Admin → Email: send from our Workspace addresses (server/gmail.js).
// Admins only (Authorization: Bearer <Firebase ID token>).
//
// GET   → { hasKey, senders: [{ name, email }], recent: [last 25 emails] }
// POST  { id, from, to, cc, bcc, subject, text } → { ok, id }
//   id: made by the page, one per email — a double click or a retry with the
//   same id never sends twice.
//
// Every send is logged in emailLog/{id} (server only — no client rule):
// status sending | sent | failed | unknown (no answer from Google: it may
// have gone out, so it isn't retried).

const { FieldValue } = require("firebase-admin/firestore");
const { getFirestore } = require("../scripts/firebaseAdmin");
const { requireAdmin } = require("../server/shop/auth");
const { checkEmail, setupStatus, sendEmail } = require("../server/gmail");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const db = getFirestore();
    const admin = await requireAdmin(req, db);
    const log = db.collection("emailLog");

    if (req.method === "GET") {
      const snap = await log.orderBy("createdAt", "desc").limit(25).get();
      const recent = snap.docs.map((d) => {
        const { from, to, cc, bcc, subject, status, error, createdAt } = d.data();
        return { id: d.id, from, to, cc, bcc, subject, status, error: error || "", at: createdAt?.toMillis?.() || null };
      });
      return res.status(200).json({ ...setupStatus(), recent });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "GET or POST only." });

    if (!setupStatus().hasKey) return res.status(503).json({ error: "Email isn't set up yet: GMAIL_SERVICE_ACCOUNT_KEY is missing." });
    const id = String(req.body?.id || "");
    if (!/^[\w-]{16,64}$/.test(id)) return res.status(400).json({ error: "Missing email id." });
    const mail = checkEmail(req.body);

    const ref = log.doc(id);
    try {
      await ref.create({
        from: mail.from.email, to: mail.to, cc: mail.cc, bcc: mail.bcc, subject: mail.subject, text: mail.text,
        status: "sending", by: admin.uid, createdAt: FieldValue.serverTimestamp(),
      });
    } catch (e) {
      if (e.code === 6) return res.status(409).json({ error: "This email was already submitted. Check Recent emails below." });
      throw e;
    }

    let sent;
    try {
      sent = await sendEmail(mail);
    } catch (e) {
      const status = e.unsent ? "failed" : "unknown";
      const error = e.unsent ? e.message : "No clear answer from Gmail. Check your Sent folder before sending it again.";
      await ref.update({ status, error }).catch((err) => console.error("[email] log", err));
      return res.status(502).json({ error, status });
    }
    // It's out: a log problem must not look like a failed send.
    await ref.update({ status: "sent", gmailId: sent.id, threadId: sent.threadId, sentAt: FieldValue.serverTimestamp() })
      .catch((err) => console.error("[email] log", err));
    return res.status(200).json({ ok: true, id });
  } catch (e) {
    if (!e.status) console.error("[email]", e);
    return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong." });
  }
};
