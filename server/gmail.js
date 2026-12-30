// server/gmail.js
//
// Sending email from our Google Workspace addresses through the Gmail API
// (user, 2026-12-30). A service account of its own — not the site's
// GOOGLE_SERVICE_ACCOUNT_KEY — with domain-wide delegation for gmail.send
// only, so it can send but never read mail.
//
// Env (Vercel and .env):
//   GMAIL_SERVICE_ACCOUNT_KEY  that account's JSON key, on one line
//   GMAIL_SENDERS              addresses we may send as, comma separated:
//                              We-Draft.com <hello@we-draft.com>, press@we-draft.com
//                              Delegation covers the whole Workspace; this
//                              list is what keeps us to our own addresses.
//                              Each must be a real Workspace user, or an
//                              alias with the user it belongs to after "via":
//                              We-Draft.com <updates@we-draft.com> via will@we-draft.com
//                              (add the alias in that user's Gmail settings,
//                              "Send mail as", or Gmail shows their address).

const { randomBytes } = require("crypto");
const { JWT } = require("google-auth-library");
const { loadServiceAccount } = require("../scripts/googleAuth");

const SCOPE = "https://www.googleapis.com/auth/gmail.send";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const MAX_RECIPIENTS = 20;
const MAX_SUBJECT = 250;
const MAX_BODY = 100000;
const ADDRESS = /^[^\s@<>(),;:"\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

const fail = (status, message) => Object.assign(new Error(message), { status });

// "Name <a@b.com>, c@d.com via e@d.com" → [{ name, email, via? }]
function parseSenders(raw = process.env.GMAIL_SENDERS || "") {
  return raw.split(",").map((s) => {
    const [who, via] = s.trim().split(/\s+via\s+/i);
    const m = who.trim().match(/^(.*?)\s*<([^<>]+)>$/);
    const email = (m ? m[2] : who).trim().toLowerCase();
    return { name: m ? m[1].replace(/^"|"$/g, "").trim() : "", email, ...(via ? { via: via.trim().toLowerCase() } : {}) };
  }).filter((s) => ADDRESS.test(s.email) && (!s.via || ADDRESS.test(s.via)));
}

function parseRecipients(value) {
  const list = (Array.isArray(value) ? value : String(value || "").split(/[,;\n]/)).map((s) => String(s).trim()).filter(Boolean);
  const bad = list.find((s) => !ADDRESS.test(s));
  if (bad) throw fail(400, `"${bad.slice(0, 80)}" isn't an email address.`);
  const seen = new Set();
  return list.filter((s) => { const k = s.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

// A header's text: no line breaks (they'd start a new header), and anything
// past plain ASCII as RFC 2047 encoded words (each at most 75 characters).
function headerText(value) {
  // eslint-disable-next-line no-control-regex
  const s = String(value || "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  const words = [];
  let cur = "";
  for (const ch of s) {
    if (Buffer.byteLength(cur + ch) > 42) { words.push(cur); cur = ""; }
    cur += ch;
  }
  if (cur) words.push(cur);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w).toString("base64")}?=`).join("\r\n ");
}
function fromHeader({ name, email }) {
  const n = headerText(name);
  if (!n) return email;
  return n.startsWith("=?") ? `${n} <${email}>` : `"${n.replace(/["\\]/g, "\\$&")}" <${email}>`;
}

const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Plain text → simple HTML: line breaks kept, links clickable.
function textToHtml(text) {
  const body = text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]])/g)
    .map((part, i) => (i % 2 ? `<a href="${escapeHtml(part)}">${escapeHtml(part)}</a>` : escapeHtml(part)))
    .join("").replace(/\n/g, "<br>\r\n");
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#222">${body}</div>`;
}

const b64Lines = (s) => Buffer.from(s).toString("base64").replace(/.{76}(?=.)/g, "$&\r\n");
// html: its own HTML (the weekly email); without it, the text's. headers: extra ones.
function buildMessage({ from, to, cc = [], bcc = [], subject, text, html, headers = {} }) {
  const boundary = `wd_${randomBytes(12).toString("hex")}`;
  const part = (type, content) => [`--${boundary}`, `Content-Type: ${type}; charset="UTF-8"`, "Content-Transfer-Encoding: base64", "", b64Lines(content)];
  return [
    `From: ${fromHeader(from)}`,
    `To: ${to.join(",\r\n ")}`,
    ...(cc.length ? [`Cc: ${cc.join(",\r\n ")}`] : []),
    ...(bcc.length ? [`Bcc: ${bcc.join(",\r\n ")}`] : []),
    `Subject: ${headerText(subject)}`,
    ...Object.entries(headers).map(([k, v]) => `${k}: ${headerText(v)}`),
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    ...part("text/plain", text),
    ...part("text/html", html || textToHtml(text)),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

// Checks a request's fields → what buildMessage takes. Throws { status: 400 }.
function checkEmail(input, senders = parseSenders()) {
  const from = senders.find((s) => s.email === String(input?.from || "").trim().toLowerCase());
  if (!from) throw fail(400, "That isn't one of our sending addresses.");
  const to = parseRecipients(input.to), cc = parseRecipients(input.cc), bcc = parseRecipients(input.bcc);
  if (!to.length) throw fail(400, "Add someone to send it to.");
  if (to.length + cc.length + bcc.length > MAX_RECIPIENTS) throw fail(400, `At most ${MAX_RECIPIENTS} people per email.`);
  const subject = String(input.subject || "").trim();
  const text = String(input.text || "").replace(/\r\n?/g, "\n").trim();
  if (!subject) throw fail(400, "Add a subject.");
  if (!text) throw fail(400, "Write a message.");
  if (subject.length > MAX_SUBJECT) throw fail(400, "The subject is too long.");
  if (text.length > MAX_BODY) throw fail(400, "The message is too long.");
  return { from, to, cc, bcc, subject, text };
}

const setupStatus = () => ({ hasKey: !!process.env.GMAIL_SERVICE_ACCOUNT_KEY, senders: parseSenders() });

// Google's setup errors, in words that say what to fix.
function explain(message, from) {
  const m = String(message || "");
  if (/unauthorized_client/i.test(m)) return "Google hasn't approved this service account to send yet. Check Domain-wide delegation in Google Workspace Admin (it can take a while to start working after you add it).";
  if (/invalid_grant|Invalid email or User ID/i.test(m)) return `Google couldn't sign in as ${from}. It has to be a real Workspace user, not an alias or group.`;
  if (/has not been used|is disabled|accessNotConfigured/i.test(m)) return "The Gmail API isn't turned on in the service account's Google Cloud project.";
  return `Gmail: ${m.slice(0, 300) || "the email couldn't be sent."}`;
}

// A sign-in lasts an hour; the weekly email sends many on one.
const tokens = {};
async function tokenFor(user) {
  if (tokens[user]?.until > Date.now()) return tokens[user].token;
  const key = loadServiceAccount("GMAIL_SERVICE_ACCOUNT_KEY");
  const jwt = new JWT({ email: key.client_email, key: key.private_key, scopes: [SCOPE], subject: user });
  const token = (await jwt.authorize()).access_token;
  tokens[user] = { token, until: Date.now() + 40 * 60000 };
  return token;
}

// Sends one checked email. Errors carry `unsent: true` when Google definitely
// didn't take it; without that (a timeout, a 5xx) it may have gone out.
// `busy: true`: a sending limit — later is fine.
async function sendEmail(mail) {
  let token;
  try {
    token = await tokenFor(mail.from.via || mail.from.email);
  } catch (e) {
    const d = e.response?.data;
    throw Object.assign(fail(502, explain(d ? `${d.error} ${d.error_description || ""}` : e.message, mail.from.email)), { unsent: true });
  }
  const r = await fetch(SEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: Buffer.from(buildMessage(mail)).toString("base64url") }),
    signal: AbortSignal.timeout(20000),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(fail(502, explain(body.error?.message, mail.from.email)), {
    unsent: r.status < 500,
    busy: r.status === 429 || (r.status === 403 && /limit|quota/i.test(`${body.error?.message} ${body.error?.errors?.[0]?.reason}`)),
  });
  return { id: body.id || "", threadId: body.threadId || "" };
}

module.exports = { parseSenders, parseRecipients, headerText, textToHtml, buildMessage, checkEmail, setupStatus, explain, sendEmail };
