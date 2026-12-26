// src/utils/pressData.js
//
// The writers' kits' data and words, shared by the pages (pages/PressKit.jsx,
// pages/PressTrends.jsx) and the weekly writers' email (Admin → Content →
// Writer Email, components/AdminWriterEmail.jsx), so a quote reads the same
// on the page and in the inbox. No React here.
//
// Links (user, 2026-12-26): to this week's dated mock page
// (/mocks/2027/{YYYY-MM-DD}, ?round=n, #pick-N), which never changes, so a
// writer's link matches the article. The dated pages name /mocks/2027 as
// their canonical. Fan numbers are by player, team, round and position,
// never "at pick N" (user, 2026-12-21).
import { doc, getDoc } from "firebase/firestore";
import { NFL_TEAMS } from "./coachHistory";
import { loadWeeklyMockSummary, weeklyRoundHref, weeklyMockDate, weeklyWeekHref, weekDateOf } from "./weeklyMockNews";

export const SITE = "https://we-draft.com";
export const YEAR = "2027";
export const MAIN = `${SITE}${weeklyRoundHref(YEAR, 1)}`;
export const MAIN_SHORT = `we-draft.com${weeklyRoundHref(YEAR, 1)}`;
// date: the week's (weekDateOf its publishedAt) → its dated page; without one, the main mock.
export const mockUrl = (date, round = 1) => `${SITE}${date ? weeklyWeekHref(YEAR, date, round) : weeklyRoundHref(YEAR, round)}`;
export const pickUrl = (round, overall, date) => `${mockUrl(date, round)}#pick-${overall}`;
export const fmt = (n) => Number(n || 0).toLocaleString("en-US");
export const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0);
export const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export const shortDay = (day) => (day ? new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "");
export const nick = (t) => (NFL_TEAMS[t] || t).split(" ").pop();
export const POS_NAMES = { QB: "quarterbacks", RB: "running backs", WR: "wide receivers", TE: "tight ends", OL: "offensive linemen", DL: "defensive linemen", EDGE: "edge rushers", LB: "linebackers", DB: "defensive backs" };
// "Dec 15–21", or "Dec 29–Jan 4" across months.
export const windowOf = (pulse) => {
  if (!pulse) return "";
  const a = shortDay(pulse.from), b = shortDay(pulse.to);
  return a.split(" ")[0] === b.split(" ")[0] ? `${a}–${b.split(" ")[1]}` : `${a}–${b}`;
};
export const weekDate = (week) => (week?.publishedAt ? weekDateOf(week.publishedAt) : "");
export const weekPublished = (week) => (week?.publishedAt ? weeklyMockDate(week.publishedAt) : "");
const change = (cur, prev) => (prev ? Math.round(((cur - prev) / prev) * 100) : null);

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const SOURCE_RE = / \(Source: [^)]*?(https?:\/\/\S+)\)$/;

// A quote as the page shows it, and both ways it copies: plain (the source
// line and link written out) and html (the source line dropped, the first
// "We-Draft.com" linked — so it lands as a link in a CMS or an email).
export function quoteParts(text, link = "") {
  const m = SOURCE_RE.exec(text);
  const shown = m ? text.slice(0, m.index) : text;
  const target = link || (m ? m[1] : MAIN);
  const plain = link ? `${text} ${link}` : text;
  const i = shown.indexOf("We-Draft.com");
  const html = i < 0
    ? `${esc(shown)} (<a href="${esc(target)}">We-Draft.com</a>)`
    : `${esc(shown.slice(0, i))}<a href="${esc(target)}">We-Draft.com</a>${esc(shown.slice(i + 12))}`;
  return { shown, plain, html };
}

// The credit line, both ways.
export function creditOf(week) {
  const date = weekDate(week);
  const shown = weekPublished(week);
  const label = `We-Draft.com ${YEAR} NFL mock draft${shown ? `, ${shown}` : ""}`;
  return { plain: `Source: ${label} (${mockUrl(date)})`, html: `Source: <a href="${esc(mockUrl(date))}">${esc(label)}</a>` };
}

// A graphic's caption and alt text.
export function captionOf(pick, team, week) {
  const date = weekDate(week);
  const url = pickUrl(pick.round, pick.overall, date);
  const p = pick.player;
  return {
    plain: `Graphic: We-Draft.com ${YEAR} NFL mock draft (${url})`,
    html: `Graphic: <a href="${esc(url)}">We-Draft.com ${YEAR} NFL mock draft</a>`,
    alt: `${p.First} ${p.Last}, ${p.Position}, ${p.School}, to the ${NFL_TEAMS[team] || team} at No. ${pick.overall} in We-Draft.com's ${YEAR} NFL mock draft`,
  };
}

// Picks as a table: tab-separated (pastes into a sheet) and HTML (pastes as
// a table into a CMS or doc), each player linked to his dated pick.
// extra: more columns at the end, [{ head, cell(pick) }].
export function picksTable(picks, week, { teamCol = false, extra = [] } = {}) {
  const date = weekDate(week);
  const head = ["Pick", "Round", ...(teamCol ? ["Team"] : []), "Player", "Pos", "School", ...extra.map((c) => c.head)];
  const rows = picks.map((p) => [String(p.overall), String(p.round), ...(teamCol ? [NFL_TEAMS[p.owner] || p.owner] : []), `${p.player.First} ${p.player.Last}`, p.player.Position || "", p.player.School || "", ...extra.map((c) => String(c.cell(p) ?? ""))]);
  const credit = creditOf(week);
  const plain = [head, ...rows].map((r) => r.join("\t")).join("\n") + `\n\n${credit.plain}`;
  const nameAt = head.indexOf("Player");
  const td = 'style="border:1px solid #d8dee8;padding:4px 8px;text-align:left"';
  const html = `<table style="border-collapse:collapse"><thead><tr>${head.map((h) => `<th ${td}>${esc(h)}</th>`).join("")}</tr></thead><tbody>`
    + rows.map((r, i) => `<tr>${r.map((c, k) => `<td ${td}>${k === nameAt ? `<a href="${esc(pickUrl(picks[i].round, picks[i].overall, date))}">${esc(c)}</a>` : esc(c)}</td>`).join("")}</tr>`).join("")
    + `</tbody></table><p>${credit.html}</p>`;
  return { plain, html };
}

// Copies text, with an HTML version when given and the browser allows it.
export async function copyRich(plain, html) {
  if (html && typeof window !== "undefined" && window.ClipboardItem && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new window.ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([plain], { type: "text/plain" }),
      })]);
      return;
    } catch { /* fall back to plain */ }
  }
  await navigator.clipboard.writeText(plain);
}

// This week's data: { summary, week, prevWeek, pulse, prevPulse } (null parts when missing).
export async function loadPressWeek(db) {
  const summary = await loadWeeklyMockSummary(YEAR);
  if (!summary?.weekId) return { summary: null, week: null };
  const get = (id) => (id ? getDoc(doc(db, ...id)).then((x) => (x.exists() ? x.data() : null)).catch(() => null) : null);
  const [week, prevWeek, pulse, prevPulse] = await Promise.all([
    get(["weeklyMocks", summary.weekId]),
    summary.prevWeekId ? get(["weeklyMocks", summary.prevWeekId]) : null,
    get(["compSnapshots", `weeklyFanPulse_${summary.weekId}`]),
    summary.prevWeekId ? get(["compSnapshots", `weeklyFanPulse_${summary.prevWeekId}`]) : null,
  ]);
  return { summary, week, prevWeek, pulse, prevPulse };
}

// ── A team's kit ──

export const teamPicks = (week, team) => (week?.picks || []).filter((p) => p.owner === team && p.player).sort((a, b) => a.overall - b.overall);

// Ready-to-quote lines for a team: [[kind, text, link?]] (text may end in its source line).
export function teamQuotes({ week, pulse, prevPulse }, team) {
  const out = [];
  const date = weekDate(week);
  const published = weekPublished(week);
  const name = NFL_TEAMS[team];
  const players = pulse?.players || {};
  const who = (id) => players[id] || null;
  const label = (id) => { const p = who(id); return p ? `${p.name} (${p.pos}, ${p.school})` : ""; };
  const tp = pulse?.teams?.[team] || null;
  const win = windowOf(pulse);
  const src = ` (Source: We-Draft.com, whose weekly mock draft is built from fans' Draft Sim picks: ${mockUrl(date)})`;
  const first = teamPicks(week, team)[0];
  if (first) out.push(["mock", `We-Draft.com's ${YEAR} NFL mock draft${published ? ` (${published})` : ""} has the ${name} taking ${first.player.First} ${first.player.Last} (${first.player.Position}, ${first.player.School}) at No. ${first.overall}.`, pickUrl(first.round, first.overall, date)]);
  if (tp?.sims) {
    const prev = prevPulse?.teams?.[team]?.sims;
    const ch = prev ? (tp.sims > prev ? `, up from ${fmt(prev)} the week before` : tp.sims < prev ? `, down from ${fmt(prev)} the week before` : "") : "";
    out.push(["sims", `${nick(team)} fans ran ${fmt(tp.sims)} mock drafts in We-Draft.com's Draft Sim the week of ${win}${tp.rank ? `, the ${ordinal(tp.rank)}-most of any NFL team` : ""}${ch}.${src}`]);
  }
  if (tp?.top && who(tp.top[0])) out.push(["top", `${label(tp.top[0])} was the player ${nick(team)} fans drafted most in We-Draft.com's Draft Sim the week of ${win}, ${fmt(tp.top[1])} times.${src}`]);
  if (tp?.r1?.of >= 20 && tp.r1.top?.length) {
    const [a, ...rest] = tp.r1.top.filter(([id]) => who(id));
    if (a) out.push(["r1", `In the first round, ${nick(team)} fans took ${who(a[0]).name} most often (${pct(a[1], tp.r1.of)}% of their first-round picks)${rest.length ? `, ahead of ${rest.map(([id]) => who(id).name).join(" and ")}` : ""}.${src}`]);
  }
  if (tp?.pos && tp.picks) {
    const [pos, n] = Object.entries(tp.pos).filter(([k]) => POS_NAMES[k]).sort((x, y) => y[1] - x[1])[0] || [];
    if (pos) out.push(["pos", `${pct(n, tp.picks)}% of the picks ${nick(team)} fans made in We-Draft.com's Draft Sim the week of ${win} were ${POS_NAMES[pos]}, more than any other position.${src}`]);
  }
  return out;
}

// ── Site-wide trends ──

// A player's fan ADP counts as a trend only when fans drafted him at least
// this often in both weeks, and only when it moved at least MIN_MOVE picks.
export const MIN_DRAFTED = 15;
const MIN_MOVE = 1;
const SHOW = 8;
// Mock moves only count when they touch the top 100 either week.
export const TOP_MOVES = 100;

export function trendsOf({ week, prevWeek, pulse, prevPulse }) {
  const players = pulse?.players || {};
  const prevPlayers = prevPulse?.players || {};
  const moves = Object.entries(players)
    .filter(([id, x]) => x.n >= MIN_DRAFTED && x.adp && prevPlayers[id]?.n >= MIN_DRAFTED && prevPlayers[id]?.adp)
    .map(([id, x]) => ({ id, ...x, was: prevPlayers[id].adp, move: Math.round((prevPlayers[id].adp - x.adp) * 10) / 10 }))
    .filter((x) => Math.abs(x.move) >= MIN_MOVE);
  const risers = moves.filter((x) => x.move > 0).sort((a, b) => b.move - a.move).slice(0, SHOW);
  const fallers = moves.filter((x) => x.move < 0).sort((a, b) => a.move - b.move).slice(0, SHOW);
  const most = Object.entries(players).map(([id, x]) => ({ id, ...x, wasN: prevPlayers[id]?.n || 0 })).sort((a, b) => b.n - a.n).slice(0, 10);

  const cur = (week?.picks || []).filter((x) => x.player?.id);
  const prevBy = new Map((prevWeek?.picks || []).filter((x) => x.player?.id).map((x) => [x.player.id, x]));
  const curBy = new Map(cur.map((x) => [x.player.id, x]));
  const moved = cur.filter((x) => prevBy.has(x.player.id) && Math.min(x.overall, prevBy.get(x.player.id).overall) <= TOP_MOVES)
    .map((x) => ({ ...x, was: prevBy.get(x.player.id).overall, move: prevBy.get(x.player.id).overall - x.overall }));
  const climbers = moved.filter((x) => x.move > 0).sort((a, b) => b.move - a.move).slice(0, SHOW);
  const drops = moved.filter((x) => x.move < 0).sort((a, b) => a.move - b.move).slice(0, SHOW);
  const intoR1 = prevWeek ? cur.filter((x) => x.round === 1 && prevBy.get(x.player.id)?.round !== 1).map((x) => ({ ...x, was: prevBy.get(x.player.id)?.overall || null })) : [];
  const outOfR1 = prevWeek ? (prevWeek.picks || []).filter((x) => x.round === 1 && x.player?.id && curBy.get(x.player.id)?.round !== 1).map((x) => ({ ...x, now: curBy.get(x.player.id)?.overall || null })) : [];

  const r1Pos = (picks) => (picks || []).filter((x) => x.round === 1 && x.player).reduce((m, x) => ({ ...m, [x.player.Position]: (m[x.player.Position] || 0) + 1 }), {});
  const r1Now = r1Pos(week?.picks), r1Was = prevWeek ? r1Pos(prevWeek.picks) : null;
  const fanPos = {};
  Object.values(pulse?.teams || {}).forEach((tm) => Object.entries(tm.pos || {}).forEach(([k, n]) => { fanPos[k] = (fanPos[k] || 0) + n; }));
  const fanTotal = Object.values(fanPos).reduce((a, b) => a + b, 0);

  const rankOf = (teams) => Object.entries(teams || {}).filter(([, x]) => x.sims).sort((a, b) => b[1].sims - a[1].sims).map(([k]) => k);
  const prevRank = rankOf(prevPulse?.teams);
  const teams = rankOf(pulse?.teams).slice(0, 10).map((k, i) => ({ team: k, sims: pulse.teams[k].sims, was: prevRank.indexOf(k) + 1 || null, rank: i + 1, wasSims: prevPulse?.teams?.[k]?.sims || 0 }));

  const tot = pulse?.totals || {};
  const prevTot = prevPulse?.totals || {};
  return { risers, fallers, most, climbers, drops, intoR1, outOfR1, r1Now, r1Was, fanPos, fanTotal, teams, tot, simsChange: change(tot.sims, prevTot.sims), picksChange: change(tot.picks, prevTot.picks) };
}
export const pctChange = change;

export function trendQuotes(state, t) {
  const { week, pulse } = state;
  const date = weekDate(week);
  const published = weekPublished(week);
  const win = windowOf(pulse);
  const src = ` (Source: We-Draft.com, whose weekly mock draft is built from fans' Draft Sim picks: ${mockUrl(date)})`;
  const who = (x) => `${x.name} (${x.pos}, ${x.school})`;
  const out = [];
  if (t.tot.sims) out.push(["volume", `Fans ran ${fmt(t.tot.sims)} mock drafts in We-Draft.com's Draft Sim the week of ${win}${t.simsChange ? `, ${t.simsChange > 0 ? "up" : "down"} ${Math.abs(t.simsChange)}% from the week before` : ""}, making ${fmt(t.tot.picks)} picks.${src}`]);
  if (t.most[0]) out.push(["most", `${who(t.most[0])} was the most-drafted prospect in We-Draft.com's Draft Sim the week of ${win}, taken ${fmt(t.most[0].n)} times${t.most[0].adp ? ` at an average of pick ${Math.round(t.most[0].adp)}` : ""}.${src}`]);
  if (t.risers[0]) out.push(["riser", `${who(t.risers[0])} was the biggest riser among fans in We-Draft.com's Draft Sim the week of ${win}: his average draft position moved from ${t.risers[0].was} to ${t.risers[0].adp}.${src}`]);
  if (t.climbers[0]) {
    const c = t.climbers[0];
    out.push(["climber", `${c.player.First} ${c.player.Last} (${c.player.Position}, ${c.player.School}) jumped from No. ${c.was} to No. ${c.overall} in We-Draft.com's ${YEAR} NFL mock draft (${published}), going to the ${NFL_TEAMS[c.owner] || c.owner}.`, pickUrl(c.round, c.overall, date)]);
  }
  const qbs = t.r1Now.QB || 0;
  const word = qbs === 1 ? "quarterback" : "quarterbacks";
  if (t.r1Was) out.push(["qbs", `We-Draft.com's ${YEAR} NFL mock draft (${published}) has ${qbs} ${word} in the first round${(t.r1Was.QB || 0) !== qbs ? `, ${qbs > (t.r1Was.QB || 0) ? "up" : "down"} from ${t.r1Was.QB || 0} the week before` : ", the same as the week before"}.`, mockUrl(date)]);
  if (t.teams[0]) out.push(["team", `${NFL_TEAMS[t.teams[0].team]} fans ran more Draft Sim mocks on We-Draft.com than any other team's the week of ${win} (${fmt(t.teams[0].sims)}).${src}`]);
  return out;
}
