// api/unsubscribe.js
//
// The weekly email's Unsubscribe link (server/weeklyEmail/links.js) — no
// sign-in needed. Opening it only asks: mail scanners open every link in an
// email, so a GET never unsubscribes anyone. The button's POST does, and so
// does Gmail's own Unsubscribe button (RFC 8058, a POST to the same address).
const { getFirestore } = require("../scripts/firebaseAdmin");
const { TEST_ISSUE, checkLink, linkKey } = require("../server/weeklyEmail/links");
const { unsubscribe } = require("../server/weeklyEmail");

const SETTINGS = "https://we-draft.com/profile?tab=settings";
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>${title} | We-Draft.com</title>
<style>body{margin:0;background:#eef1f5;font:16px/1.5 Arial,Helvetica,sans-serif;color:#1b2533}header{background:#00305c;border-bottom:4px solid #f2b632;padding:16px 20px}header a{color:#fff;font-weight:900;font-size:22px;text-decoration:none}main{max-width:460px;margin:48px auto;padding:32px 24px;background:#fff;border-radius:14px;text-align:center}h1{margin:0 0 10px;font-size:24px;color:#00305c}p{margin:0 0 20px}button{padding:13px 28px;border:0;border-radius:8px;background:#0055a5;color:#fff;font:700 16px Arial,sans-serif;cursor:pointer}main a{color:#0055a5}@media(max-width:500px){main{margin:16px 12px}}</style></head>
<body><header><a href="https://we-draft.com">We-Draft.com</a></header><main><h1>${title}</h1>${body}</main></body></html>`;

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  const say = (status, title, body) => res.status(status).send(page(title, body));
  try {
    if (!["GET", "HEAD", "POST"].includes(req.method)) return say(405, "That didn't work", "<p>Open the link from your email again.</p>");
    const db = getFirestore();
    const q = { u: String(req.query?.u || ""), i: String(req.query?.i || ""), t: String(req.query?.t || "") };
    if (!/^[\w-]{1,128}$/.test(q.u) || !/^[\w-]{1,64}$/.test(q.i) || !checkLink(await linkKey(db), q)) {
      return say(400, "This link isn't complete", `<p>Open it from the email again, or turn the weekly email off in <a href="${SETTINGS}">your settings</a>.</p>`);
    }
    const test = q.i === TEST_ISSUE;
    if (req.method !== "POST") return say(200, "Stop the weekly email?", `<p>You won't get weekly updates from We-Draft.com any more. Your account stays as it is.</p><form method="post"><button type="submit">Unsubscribe</button></form>${test ? "<p style=\"margin:18px 0 0\">This came from a test email, so nothing will change.</p>" : ""}`);
    if (!test) await unsubscribe(db, q.u, q.i);
    return say(200, "You're unsubscribed", `<p>${test ? "This came from a test email, so nothing changed." : "You won't get the weekly email any more."}</p><p style="margin:0">Changed your mind? Turn it back on in <a href="${SETTINGS}">your settings</a>.</p>`);
  } catch (e) {
    console.error("[unsubscribe]", e);
    return say(500, "That didn't work", `<p>Try again in a minute, or turn the weekly email off in <a href="${SETTINGS}">your settings</a>.</p>`);
  }
};
