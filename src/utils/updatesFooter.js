// src/utils/updatesFooter.js
//
// The footer of the weekly site update to users, from updates@we-draft.com
// (user, 2026-12-30). Table rows and inline styles, to close the email's
// content table. For phones that table must be width="100%" with
// max-width:600px, inside an outer table with table-layout:fixed —
// pressEmail.js's fixed width="600" runs off a phone's screen.
// Pure: options in, { html, text, missing } out.
//
// `missing` lists what a real send still needs: a working unsubscribe link,
// the preferences link and the mailing address (US law requires the address
// and the unsubscribe). Whatever sends the update must refuse while it isn't
// empty; until then those lines show as plain-text placeholders.
const SITE = "https://we-draft.com";
const SOCIALS = [
  ["YouTube", "https://www.youtube.com/@kingcoldsports"],
  ["Instagram", "https://www.instagram.com/wedraftsite"],
  ["X", "https://x.com/WeDraftSite"],
];
const MAILING_ADDRESS = ""; // the user's PO box, once there is one
const REASON = "You're getting this because you signed up for weekly updates from We-Draft.com.";

const NAVY = "#00305c";
const GOLD = "#f2b632";
const PALE = "#cfd8e6";
const FONT = "Arial, Helvetica, sans-serif";
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function updatesFooter({ unsubscribeUrl = "", preferencesUrl = "", address = MAILING_ADDRESS } = {}) {
  const missing = [!unsubscribeUrl && "unsubscribe link", !preferencesUrl && "preferences link", !address.trim() && "mailing address"].filter(Boolean);
  const link = (url, label, color = PALE) => (url
    ? `<a href="${esc(url)}" style="color:${color};text-decoration:underline">${esc(label)}</a>`
    : `<span style="color:${color};text-decoration:underline">${esc(label)}</span>`);
  const dot = `<span style="color:#6f8bab">&nbsp;&nbsp;·&nbsp;&nbsp;</span>`;
  const row = (padding, inner) => `<tr><td align="center" style="background:${NAVY};padding:${padding};text-align:center;font:12px/1.7 ${FONT};color:${PALE}">${inner}</td></tr>`;

  const html = [
    `<tr><td style="background:${GOLD};height:4px;font-size:0;line-height:0">&nbsp;</td></tr>`,
    row("26px 28px 0", `<a href="${SITE}" style="text-decoration:none;color:#ffffff"><img src="${SITE}/wd-icon-512.png" width="52" height="52" alt="" style="display:block;margin:0 auto 10px;border:0"><span style="font:900 20px ${FONT};color:#ffffff">We-Draft.com</span></a>`),
    row("14px 28px 0", SOCIALS.map(([name, url]) => `<a href="${url}" style="display:inline-block;margin:0 3px 6px;padding:7px 15px;border:1px solid #5d7fa5;border-radius:999px;font:700 13px ${FONT};color:#ffffff;text-decoration:none">${name}</a>`).join("")),
    row("14px 28px 0", esc(REASON)),
    row("6px 28px 0", [link(unsubscribeUrl, "Unsubscribe", "#ffffff"), link(preferencesUrl, "Email preferences"), link(`${SITE}/privacy`, "Privacy Policy")].join(dot)),
    row("6px 28px 26px", address.trim() ? `We-Draft.com${dot}${esc(address.trim())}` : "[Mailing address]"),
  ].join("");

  const text = [
    "--", "We-Draft.com", SITE, "",
    ...SOCIALS.map(([name, url]) => `${name}: ${url}`), "",
    REASON,
    `Unsubscribe: ${unsubscribeUrl || "[link]"}`,
    `Email preferences: ${preferencesUrl || "[link]"}`,
    `Privacy Policy: ${SITE}/privacy`, "",
    address.trim() || "[Mailing address]",
  ].join("\n");
  return { html, text, missing };
}
