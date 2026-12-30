// server/weeklyEmail/links.js
//
// Each person's own unsubscribe link: /api/unsubscribe?u={uid}&i={issue}&t=…
// t is signed, so nobody can unsubscribe someone else. The key lives in
// emailState/links (server only), made on first use — not in an env var, so
// links in old emails keep working through key changes and a new provider.
const { createHmac, randomBytes, timingSafeEqual } = require("crypto");

const SITE = "https://we-draft.com";
const TEST_ISSUE = "test"; // a test email's link: works, changes nothing

async function linkKey(db) {
  const ref = db.collection("emailState").doc("links");
  const saved = (await ref.get()).data()?.key;
  if (saved) return saved;
  const key = randomBytes(32).toString("hex");
  try { await ref.create({ key }); return key; } catch (e) {
    const other = (await ref.get()).data()?.key; // made by another run just now
    if (other) return other;
    throw e;
  }
}
const sign = (key, uid, issue) => createHmac("sha256", key).update(`${uid}\n${issue}`).digest("base64url");
const unsubscribeUrl = (key, uid, issue) => `${SITE}/api/unsubscribe?${new URLSearchParams({ u: uid, i: issue, t: sign(key, uid, issue) })}`;
function checkLink(key, { u, i, t }) {
  const want = Buffer.from(sign(key, String(u || ""), String(i || ""))), got = Buffer.from(String(t || ""));
  return !!u && !!i && want.length === got.length && timingSafeEqual(want, got);
}
module.exports = { TEST_ISSUE, linkKey, unsubscribeUrl, checkLink };
