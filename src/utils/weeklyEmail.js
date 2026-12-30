// src/utils/weeklyEmail.js
//
// The weekly email to users (user, 2026-12-30: every Tuesday, managed in
// Admin → Email): an issue's fields, checks and the finished message. Shared
// by the admin's preview (components/AdminWeeklyEmail.jsx) and the sender
// (server/weeklyEmail), so what's previewed is what goes out.
// Pure: no React, no Firebase, nothing about who sends it.
//
// Issue: { subject, preheader, blocks: [{ id, type, off, … }] }, blocks top
// to bottom. BLOCKS says what each type holds; a new kind of content (this
// week's mock, portal moves) is one more entry there and in `render`.
import { updatesFooter } from "./updatesFooter.js";

export const SITE = "https://we-draft.com";
const NAVY = "#00305c", BLUE = "#0055a5", INK = "#1b2533", GOLD = "#f2b632";
const FONT = "Arial, Helvetica, sans-serif";

// type: [label, { field: [label, longest, kind] }]
export const BLOCKS = {
  heading: ["Heading", { text: ["Heading", 120] }],
  text: ["Text", { text: ["Text. A blank line starts a new paragraph; [words](https://…) makes a link.", 5000, "long"] }],
  image: ["Image", { url: ["Image address (https://…)", 1000, "url"], alt: ["What it shows, for people who can't see it", 200], link: ["Opens when clicked (optional)", 1000, "url"] }],
  button: ["Button", { label: ["Button words", 60], url: ["Opens", 1000, "url"] }],
  divider: ["Line", {}],
};
const MAX_BLOCKS = 40;
export const isUrl = (u) => /^https:\/\/[^\s<>"'\\]+\.[^\s<>"'\\]+$/i.test(u);

// Whatever came in → an issue with only known fields, at most their lengths.
export function cleanIssue(input) {
  const str = (v, n) => String(v ?? "").replace(/\r\n?/g, "\n").slice(0, n);
  const line = (v, n) => str(v, n).replace(/\s+/g, " ");
  return {
    subject: line(input?.subject, 150),
    preheader: line(input?.preheader, 200),
    blocks: (Array.isArray(input?.blocks) ? input.blocks : []).filter((b) => BLOCKS[b?.type]).slice(0, MAX_BLOCKS).map((b, i) => ({
      id: str(b.id, 40).replace(/[^\w-]/g, "") || `b${i}`, type: b.type, off: !!b.off,
      ...Object.fromEntries(Object.entries(BLOCKS[b.type][1]).map(([k, [, max, kind]]) => [k, kind === "long" ? str(b[k], max) : kind === "url" ? line(b[k], max).trim() : line(b[k], max)])),
    })),
  };
}

const LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
// What has to be fixed before an issue can go out.
export function issueProblems(issue) {
  const on = issue.blocks.filter((b) => !b.off);
  const out = [];
  if (!issue.subject.trim()) out.push("Add a subject.");
  if (!on.some((b) => b.type !== "divider")) out.push("Add some content.");
  on.forEach((b) => {
    if (b.type === "heading" && !b.text.trim()) out.push("A heading is empty.");
    if (b.type === "text") {
      if (!b.text.trim()) out.push("A text block is empty.");
      [...b.text.matchAll(LINK)].filter((m) => !isUrl(m[2])).forEach((m) => out.push(`The link on "${m[1].slice(0, 40)}" isn't a full https:// address.`));
    }
    if (b.type === "image") {
      if (!isUrl(b.url)) out.push("An image needs a full https:// address.");
      if (!b.alt.trim()) out.push("An image needs its description.");
      if (b.link && !isUrl(b.link)) out.push("An image's link isn't a full https:// address.");
    }
    if (b.type === "button" && (!b.label.trim() || !isUrl(b.url))) out.push("A button needs words and a full https:// address.");
  });
  return [...new Set(out)];
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Our own links say they came from this issue (Google Analytics: source
// weekly_email); anyone else's are left alone.
export function tagged(url, campaign) {
  if (!campaign || !/^https:\/\/(www\.)?we-draft\.com(?=[/?#]|$)/i.test(url)) return url;
  const u = new URL(url);
  if (!u.searchParams.has("utm_source")) Object.entries({ utm_source: "weekly_email", utm_medium: "email", utm_campaign: campaign }).forEach(([k, v]) => u.searchParams.set(k, v));
  return u.toString();
}

// → { subject, html, text, missing }. missing: what the footer still needs
// (updatesFooter.js); a real send must refuse while it isn't empty.
export function renderWeekly(issue, { unsubscribeUrl = "", preferencesUrl = `${SITE}/profile?tab=settings`, address = "", campaign = "" } = {}) {
  const go = (u) => (isUrl(u) ? tagged(u, campaign) : "");
  const a = (u, inner, style) => (go(u) ? `<a href="${esc(go(u))}" style="${style}">${inner}</a>` : inner);
  const row = (padding, inner, align = "left") => `<tr><td align="${align}" style="padding:${padding};text-align:${align};font-family:${FONT};color:${INK}">${inner}</td></tr>`;
  const para = (t) => {
    let out = "", at = 0;
    for (const m of t.matchAll(LINK)) { out += esc(t.slice(at, m.index)) + a(m[2], esc(m[1]), `color:${BLUE};text-decoration:underline`); at = m.index + m[0].length; }
    return (out + esc(t.slice(at))).replace(/\n/g, "<br>");
  };
  const render = {
    heading: (b) => [row("26px 28px 0", `<h2 style="margin:0;font:900 22px/1.25 ${FONT};color:${NAVY}">${esc(b.text)}</h2>`), b.text.toUpperCase()],
    text: (b) => [
      row("12px 28px 0", b.text.trim().split(/\n{2,}/).map((p, i) => `<p style="margin:${i ? 12 : 0}px 0 0;font:16px/1.55 ${FONT};color:${INK}">${para(p)}</p>`).join("")),
      b.text.trim().replace(LINK, (_, words, u) => `${words} (${go(u) || u})`),
    ],
    image: (b) => [row("20px 28px 0", a(b.link, `<img src="${esc(isUrl(b.url) ? b.url : "")}" alt="${esc(b.alt)}" width="544" style="display:block;width:100%;max-width:544px;height:auto;border:0;border-radius:10px">`, "text-decoration:none"), "center"), [b.alt, go(b.link)].filter(Boolean).join("\n")],
    button: (b) => [row("20px 28px 0", a(b.url, esc(b.label), `display:inline-block;padding:13px 28px;border-radius:8px;background:${BLUE};color:#ffffff;font:700 16px ${FONT};text-decoration:none`)), `${b.label}: ${go(b.url)}`],
    divider: () => [row("26px 28px 0", `<div style="height:1px;background:#dfe5ee;font-size:0;line-height:0">&nbsp;</div>`), "----------"],
  };
  const parts = issue.blocks.filter((b) => !b.off && render[b.type]).map((b) => render[b.type](b));
  const footer = updatesFooter({ unsubscribeUrl, preferencesUrl, address });
  const html = [
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(issue.subject)}</title></head>`,
    `<body style="margin:0;padding:0;background:#eef1f5">`,
    // The line inboxes show after the subject; the padding keeps body text out of it.
    issue.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(issue.preheader)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>` : "",
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;background:#eef1f5"><tr><td align="center" style="padding:16px 8px">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff">`,
    `<tr><td style="background:${NAVY};padding:16px 28px;border-bottom:4px solid ${GOLD}"><a href="${esc(tagged(SITE, campaign))}" style="font:900 22px ${FONT};color:#ffffff;text-decoration:none">We-Draft.com</a></td></tr>`,
    ...parts.map(([h]) => h),
    `<tr><td style="height:30px;font-size:0;line-height:0">&nbsp;</td></tr>`,
    footer.html,
    `</table></td></tr></table></body></html>`,
  ].join("\n");
  return { subject: issue.subject.trim(), html, text: `${["We-Draft.com", ...parts.map(([, t]) => t)].join("\n\n")}\n\n${footer.text}`, missing: footer.missing };
}

// ── Tuesdays, Eastern time ──
const part = (ms, o) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...o }).format(ms);
export const isTuesday = (ms) => part(ms, { weekday: "long" }) === "Tuesday";
export const easternDate = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(ms); // 2027-01-05
// "2027-01-05", "10:00" in New York → ms.
export function easternMs(date, time) {
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(asUtc)) return null;
  const hour = (ms) => { const [h, m] = part(ms, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number); return Date.parse(`${easternDate(ms)}T00:00:00Z`) + (h * 60 + m) * 60000; };
  const guess = asUtc + 5 * 3600000;
  return guess + (asUtc - hour(guess));
}
// The next n Tuesdays, today's included.
export function nextTuesdays(now, n = 5) {
  const out = [];
  for (let d = Date.parse(`${easternDate(now)}T12:00:00Z`); out.length < n; d += 86400000) if (new Date(d).getUTCDay() === 2) out.push(new Date(d).toISOString().slice(0, 10));
  return out;
}
