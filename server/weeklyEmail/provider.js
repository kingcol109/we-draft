// server/weeklyEmail/provider.js
//
// Who carries the weekly email. Google Workspace for now; the plan is to
// move to an email service (user, 2026-12-30). That move is one more entry
// here with the same shape, then EMAIL_PROVIDER=<its key> in Vercel —
// issues, the list, unsubscribes and the admin screen don't change.
//
//   name        shown in Admin → Email
//   dailyLimit  most weekly emails in any 24 hours (EMAIL_DAILY_LIMIT wins).
//               Google stops a Workspace user at 2,000 and may allow new
//               accounts fewer; 1,500 leaves room for ordinary mail.
//   senders()   [{ name, email }] it may send as
//   ready()     "" or what's missing
//   send({ from, to, subject, html, text, headers }) → { id }, one person.
//               Its errors carry `unsent: true` when the email surely didn't
//               go, and `busy: true` when it's a limit (stop, try later).
const gmail = require("../gmail");

const PROVIDERS = {
  gmail: {
    name: "Google Workspace",
    dailyLimit: 1500,
    senders: () => gmail.parseSenders(),
    ready: () => (gmail.setupStatus().hasKey ? "" : "GMAIL_SERVICE_ACCOUNT_KEY is missing."),
    send: (mail) => gmail.sendEmail({ ...mail, to: [mail.to] }),
  },
};

function activeProvider(env = process.env) {
  const p = PROVIDERS[env.EMAIL_PROVIDER || "gmail"];
  if (!p) throw new Error(`EMAIL_PROVIDER "${env.EMAIL_PROVIDER}" isn't one we have.`);
  const limit = Number(env.EMAIL_DAILY_LIMIT);
  return { ...p, dailyLimit: limit > 0 ? limit : p.dailyLimit };
}

module.exports = { activeProvider };
