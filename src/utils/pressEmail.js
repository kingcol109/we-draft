// src/utils/pressEmail.js
//
// The weekly writers' email (user, 2026-12-26): built in Admin → Content →
// Writer Email (components/AdminWriterEmail.jsx) from the same data and
// words as the press pages (utils/pressData.js), ready to drop into an email
// provider once one is set up. Plain data in, { subject, preheader, html,
// text } out; no React, no sending.
//
// Two kinds: for every writer (the week's mock, trends, movers), or for one
// team's writers (that team's picks, quotes and graphic first, then the
// rest). Links carry utm tags (email clicks show in GA4) and the press
// pages also get ?ref=email-{date}[-{team}] (their copy events carry it).
import { NFL_TEAMS } from "./coachHistory";
import {
  SITE, YEAR, mockUrl, pickUrl, fmt, nick, windowOf, weekDate, weekPublished,
  quoteParts, teamPicks, teamQuotes, teamChanges, trendsOf, trendQuotes,
} from "./pressData";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NAVY = "#00305c";
const BLUE = "#0b4f9c";
const GOLD = "#f2b632";
const INK = "#1d2430";
const MUTED = "#6b7585";
const FONT = "Arial, Helvetica, sans-serif";
// "Jets" → "Jets'", "Bears" → "Bears'", "Bills" → "Bills'"; anything else + 's.
const possessive = (w) => (/s$/i.test(w) ? `${w}'` : `${w}'s`);

export function writerEmail(state, { team = "", note = "", firstPickImage = null } = {}) {
  const { week, pulse } = state;
  const date = weekDate(week);
  const published = weekPublished(week);
  const win = windowOf(pulse);
  const campaign = `writers-${date}${team ? `-${team.toLowerCase()}` : ""}`;
  const tag = (url) => {
    const [base, hash = ""] = String(url).split("#");
    return `${base}${base.includes("?") ? "&" : "?"}utm_source=writers-email&utm_medium=email&utm_campaign=${campaign}${hash ? `#${hash}` : ""}`;
  };
  const pressUrl = (path) => tag(`${SITE}${path}${path.includes("?") ? "&" : "?"}ref=email-${date}${team ? `-${team.toLowerCase()}` : ""}`);
  const t = trendsOf(state);
  const tq = trendQuotes(state, t);
  const name = team ? NFL_TEAMS[team] : "";
  const picks = team ? teamPicks(week, team) : [];
  const changes = team ? teamChanges(state, team).slice(0, 3) : [];

  const subject = team
    ? `${nick(team)} in this week's ${YEAR} mock draft: ${picks[0] ? `${picks[0].player.First} ${picks[0].player.Last} at No. ${picks[0].overall}` : "your kit"}`
    : `This week's ${YEAR} NFL mock draft and trends (${published})`;
  const preheader = team
    ? `All ${picks.length} ${nick(team)} picks, what their fans drafted, and quotes ready to paste.`
    : `${fmt(t.tot.sims)} fan mock drafts, the biggest risers and the mock's movers, with quotes ready to paste.`;

  // ── HTML (tables and inline styles: what email clients read) ──
  const h2 = (s) => `<tr><td style="padding:22px 28px 8px;font:900 13px ${FONT};letter-spacing:1.5px;text-transform:uppercase;color:${BLUE}">${esc(s)}</td></tr>`;
  const para = (inner) => `<tr><td style="padding:0 28px 10px;font:15px/1.6 ${FONT};color:${INK}">${inner}</td></tr>`;
  const button = (url, label) => `<tr><td style="padding:6px 28px 14px"><a href="${esc(url)}" style="display:inline-block;background:${BLUE};color:#ffffff;font:900 15px ${FONT};text-decoration:none;padding:12px 22px;border-radius:999px">${esc(label)}</a></td></tr>`;
  // A quote, "We-Draft.com" linked to its link (or its source's), tagged.
  const quote = ([, text, link]) => {
    const src = /(https?:\/\/\S+)\)$/.exec(text);
    const q = quoteParts(text, tag(link || (src ? src[1] : mockUrl(date))));
    return `<tr><td style="padding:0 28px 10px"><div style="border-left:4px solid ${GOLD};background:#fff8ea;padding:10px 14px;font:14px/1.6 ${FONT};color:${INK}">${q.html}</div></td></tr>`;
  };
  const pickRows = (list, withTeam) => `<tr><td style="padding:0 28px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font:14px ${FONT};color:${INK}">${list.map((p) => `<tr>`
    + `<td style="padding:7px 8px;border-bottom:1px solid #eef1f5;font-weight:900;width:44px;color:${MUTED}">${p.overall}</td>`
    + (withTeam ? `<td style="padding:7px 8px;border-bottom:1px solid #eef1f5;font-weight:700;width:120px">${esc(nick(p.owner))}</td>` : `<td style="padding:7px 8px;border-bottom:1px solid #eef1f5;color:${MUTED};width:70px">Rd ${p.round}</td>`)
    + `<td style="padding:7px 8px;border-bottom:1px solid #eef1f5"><a href="${esc(tag(pickUrl(p.round, p.overall, date)))}" style="color:${INK};font-weight:900;text-decoration:none">${esc(`${p.player.First} ${p.player.Last}`)}</a> <span style="color:${MUTED}">${esc(`${p.player.Position} · ${p.player.School}`)}</span></td>`
    + (p.was ? `<td style="padding:7px 8px;border-bottom:1px solid #eef1f5;text-align:right;color:#1a7f37;font-weight:900;white-space:nowrap">from No. ${p.was}</td>` : "")
    + `</tr>`).join("")}</table></td></tr>`;

  const rows = [];
  rows.push(`<tr><td style="background:${NAVY};padding:22px 28px"><div style="font:900 12px ${FONT};letter-spacing:2px;text-transform:uppercase;color:${GOLD}">We-Draft.com for writers</div>`
    + `<div style="font:900 24px/1.2 ${FONT};color:#ffffff;margin-top:6px">${esc(team ? `${name}: this week's ${YEAR} mock` : `The ${YEAR} mock draft, ${published}`)}</div>`
    + `<div style="font:13px ${FONT};color:#cfd8e6;margin-top:6px">Built from ${fmt(t.tot.sims)} fan mock drafts in our Draft Sim, ${esc(win)}.</div></td></tr>`);
  if (note.trim()) note.trim().split(/\n{2,}/).forEach((pg) => rows.push(para(esc(pg).replace(/\n/g, "<br>"))));

  if (team) {
    rows.push(h2(`The ${possessive(nick(team))} picks`));
    if (firstPickImage && picks[0]) rows.push(`<tr><td style="padding:0 28px 12px"><a href="${esc(tag(pickUrl(picks[0].round, picks[0].overall, date)))}"><img src="${esc(firstPickImage)}" width="300" alt="${esc(`${picks[0].player.First} ${picks[0].player.Last} to the ${name} at No. ${picks[0].overall}`)}" style="display:block;width:300px;max-width:100%;border-radius:10px;border:0"></a></td></tr>`);
    rows.push(pickRows(picks, false));
    rows.push(button(pressUrl(`/press/${team.toLowerCase()}`), `Open the ${nick(team)} kit`));
    if (changes.length) { rows.push(h2("What changed this week")); changes.forEach((x) => rows.push(quote(x))); }
    const q = teamQuotes(state, team);
    if (q.length) { rows.push(h2("Ready to quote")); q.slice(0, 3).forEach((x) => rows.push(quote(x))); }
  } else {
    rows.push(h2("The top 10"));
    rows.push(pickRows((week.picks || []).filter((p) => p.player).sort((a, b) => a.overall - b.overall).slice(0, 10), true));
    rows.push(button(tag(mockUrl(date)), "See the full 7-round mock"));
  }
  if (tq.length) { rows.push(h2(team ? "Around the league" : "Ready to quote")); tq.slice(0, team ? 2 : 4).forEach((x) => rows.push(quote(x))); }
  if (t.climbers.length) { rows.push(h2("Mock movers")); rows.push(pickRows(t.climbers.slice(0, 5), true)); }
  rows.push(h2("Your kit"));
  rows.push(para(`Team-by-team picks, fan numbers, quotes and free graphics: <a href="${esc(pressUrl("/press"))}" style="color:${BLUE};font-weight:900">we-draft.com/press</a>. This week's trends: <a href="${esc(pressUrl("/press/trends"))}" style="color:${BLUE};font-weight:900">we-draft.com/press/trends</a>.`));
  rows.push(`<tr><td style="padding:16px 28px 22px;font:12px/1.6 ${FONT};color:${MUTED};border-top:1px solid #eef1f5">Free to quote and use. Please credit We-Draft.com and link to the mock: links here go to the ${esc(published)} version, which never changes. Graphics are free to use with the watermark on.</td></tr>`);

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>`
    + `<body style="margin:0;padding:0;background:#eef2f8"><div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f8"><tr><td align="center" style="padding:20px 10px">`
    + `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:12px;overflow:hidden">${rows.join("")}</table>`
    + `</td></tr></table></body></html>`;

  // ── Plain text ──
  const lines = [];
  lines.push(team ? `${name}: this week's ${YEAR} mock (${published})` : `The ${YEAR} mock draft, ${published}`, "");
  if (note.trim()) lines.push(note.trim(), "");
  const pickLine = (p) => `${p.overall}. ${team ? `Rd ${p.round}` : nick(p.owner)}: ${p.player.First} ${p.player.Last}, ${p.player.Position}, ${p.player.School}`;
  if (team) {
    lines.push(`THE ${possessive(nick(team)).toUpperCase()} PICKS`, ...picks.map(pickLine), "", `Kit: ${pressUrl(`/press/${team.toLowerCase()}`)}`, "");
    if (changes.length) { lines.push("WHAT CHANGED THIS WEEK"); changes.forEach((x) => lines.push(quoteParts(x[1], x[2]).plain, "")); }
    teamQuotes(state, team).slice(0, 3).forEach((x) => lines.push(quoteParts(x[1], x[2]).plain, ""));
  } else {
    lines.push("THE TOP 10", ...(week.picks || []).filter((p) => p.player).sort((a, b) => a.overall - b.overall).slice(0, 10).map(pickLine), "", `Full mock: ${tag(mockUrl(date))}`, "");
  }
  tq.slice(0, team ? 2 : 4).forEach((x) => lines.push(quoteParts(x[1], x[2]).plain, ""));
  if (t.climbers.length) lines.push("MOCK MOVERS", ...t.climbers.slice(0, 5).map((p) => `${pickLine(p)} (from No. ${p.was})`), "");
  lines.push(`Your kit: ${pressUrl("/press")}`, `Trends: ${pressUrl("/press/trends")}`, "", `Free to quote and use. Please credit We-Draft.com and link to the mock.`);
  return { subject, preheader, html, text: lines.join("\n") };
}
