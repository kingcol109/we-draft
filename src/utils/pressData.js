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
// A share as text; a small one is never "0%".
export const share = (n, of) => (n > 0 && of && n / of < 0.01 ? "<1%" : `${pct(n, of)}%`);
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

// A prospect's own card (no team): its caption and alt text, to his page.
export function playerCaptionOf(p) {
  const url = `${SITE}/player/${p.Slug}`;
  return {
    plain: `Graphic: We-Draft.com (${url})`,
    html: `Graphic: <a href="${esc(url)}">We-Draft.com</a>`,
    alt: `${p.First} ${p.Last}, ${p.Position}, ${p.School}: ${p.Eligible} NFL Draft prospect profile from We-Draft.com`,
  };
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
  const [week, prevWeek, pulse, prevPulse, trend] = await Promise.all([
    get(["weeklyMocks", summary.weekId]),
    summary.prevWeekId ? get(["weeklyMocks", summary.prevWeekId]) : null,
    get(["compSnapshots", `weeklyFanPulse_${summary.weekId}`]),
    summary.prevWeekId ? get(["compSnapshots", `weeklyFanPulse_${summary.prevWeekId}`]) : null,
    get(["compSnapshots", `pressTrend_${YEAR}`]),
  ]);
  return { summary, week, prevWeek, pulse, prevPulse, trend };
}

// Every Draft Sim pick of a class since the counting began (compSnapshots/
// simPlayers_{year}, rebuilt every 3 hours by buildSimInsights.mjs): { picks,
// players: { [id]: { n, avg, r: [by round], t: [{ t, n }] … } } }, or null.
export const SIM_SINCE_TEXT = "October 25, 2026"; // the counters' first day of picks
export const loadSimPlayers = (db, year = YEAR) => getDoc(doc(db, "compSnapshots", `simPlayers_${year}`)).then((s) => (s.exists() ? s.data() : null)).catch(() => null);
// Where a player's count stands among everyone's ({ [id]: { n } }): 1 = most.
export const rankByCount = (players, id) => (players?.[id]?.n ? 1 + Object.values(players).filter((x) => x.n > players[id].n).length : null);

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
  if (first) out.push(["mock", `We-Draft.com's fan-driven ${YEAR} NFL mock draft${published ? ` (${published})` : ""} has the ${name} taking ${first.player.First} ${first.player.Last} (${first.player.Position}, ${first.player.School}) at No. ${first.overall}.`, pickUrl(first.round, first.overall, date)]);
  if (tp?.sims) {
    const prev = prevPulse?.teams?.[team]?.sims;
    const ch = prev ? (tp.sims > prev ? `, up from ${fmt(prev)} the week before` : tp.sims < prev ? `, down from ${fmt(prev)} the week before` : "") : "";
    out.push(["sims", `${nick(team)} fans ran ${fmt(tp.sims)} mock drafts in We-Draft.com's Draft Sim the week of ${win}${tp.rank ? `, the ${ordinal(tp.rank)}-most of any NFL team` : ""}${ch}.${src}`]);
  }
  // Shares, not counts (user, 2026-12-27): of the mocks fans ran as the team.
  if (tp?.top && tp.sims && who(tp.top[0])) out.push(["top", `${label(tp.top[0])} was the player ${nick(team)} fans drafted most in We-Draft.com's Draft Sim the week of ${win}, in ${share(tp.top[1], tp.sims)} of the mocks they ran.${src}`]);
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

// ── A team, week to week (compSnapshots/pressTrend_2027, scripts/buildPressTrend.js) ──

// Fan shares are compared only when fans ran this many mocks as the team both weeks.
const CHANGE_MIN_SIMS = 30;
const CHANGE_MIN_PTS = 3;
// …and a player leads or moves only with this many mocks behind him.
const CHANGE_MIN_N = 10;
const CHANGE_ROUNDS = 3;

// The team's weeks, oldest first, this week's picks as the mock has them now:
// [{ date, fan, picks: [{ o, r, id }], sims, rank, fans: [{ id, n }] }].
function teamWeeks({ summary, week, trend }, team) {
  const list = (trend?.weeks || []).map((w) => ({ weekId: w.weekId, date: w.date, from: w.from, to: w.to, fan: w.fan, ...(w.teams?.[team] || {}), picks: w.teams?.[team]?.p || [], fans: w.teams?.[team]?.fans || [] }));
  const cur = list[list.length - 1];
  if (!cur || !summary || cur.weekId !== summary.weekId) return [];
  cur.picks = teamPicks(week, team).map((p) => ({ o: p.overall, r: p.round, id: p.player.id }));
  return list;
}
const trendPlayers = ({ week, trend }) => ({
  ...(trend?.players || {}),
  ...Object.fromEntries((week?.picks || []).filter((p) => p.player?.id).map((p) => [p.player.id, { name: `${p.player.First} ${p.player.Last}`, pos: p.player.Position, school: p.player.School, slug: p.player.Slug, logo: p.player.logo }])),
});

// The team week by week, newest first: [{ date, fan, pick: { o, r, ...player }, fav: { share, ...player } }].
export function teamTimeline(state, team) {
  const pl = trendPlayers(state);
  return teamWeeks(state, team).map((w) => ({
    date: w.date, fan: w.fan, sims: w.sims || 0,
    pick: w.picks[0] && pl[w.picks[0].id] ? { ...pl[w.picks[0].id], ...w.picks[0] } : null,
    fav: w.fans[0] && w.sims >= CHANGE_MIN_SIMS && pl[w.fans[0].id] ? { ...pl[w.fans[0].id], share: share(w.fans[0].n, w.sims) } : null,
  })).reverse();
}

// What changed since last week's mock, as sentences ready to quote:
// [[kind, text, link?]] — [] without a week to compare to.
export function teamChanges(state, team) {
  const weeks = teamWeeks(state, team);
  const cur = weeks[weeks.length - 1], prev = weeks[weeks.length - 2];
  if (!cur || !prev) return [];
  const pl = trendPlayers(state);
  const who = (id) => { const p = pl[id]; return p ? `${p.name} (${p.pos}, ${p.school})` : ""; };
  const n = nick(team), full = NFL_TEAMS[team];
  const date = weekDate(state.week);
  // The fan week's dates, so a quote still reads right later on.
  const win = windowOf(cur);
  const mock = `We-Draft.com's fan-driven ${YEAR} NFL mock draft (${weekPublished(state.week)})`;
  const src = ` (Source: We-Draft.com, whose weekly mock draft is built from fans' Draft Sim picks: ${mockUrl(date)})`;
  const out = [];

  const a = cur.picks[0], b = prev.picks[0];
  if (a && b && who(a.id) && who(b.id)) {
    const link = pickUrl(a.r, a.o, date);
    if (a.id !== b.id) out.push(["first", `${mock} has a new first pick for the ${full}: ${who(a.id)} at No. ${a.o}. Last week it was ${who(b.id)} at No. ${b.o}.`, link]);
    else {
      let streak = 0;
      for (let i = weeks.length - 1; i >= 0 && weeks[i].picks[0]?.id === a.id; i--) streak++;
      out.push(["first", `${who(a.id)} is the ${full}' first pick in ${mock} for the ${ordinal(streak)} week in a row, ${a.o === b.o ? `again at No. ${a.o}` : `now at No. ${a.o} after No. ${b.o} last week`}.`, link]);
    }
  }
  // The rest of the first three rounds: who's new, who's gone (and where to).
  const early = (w) => w.picks.filter((p) => p.r <= CHANGE_ROUNDS);
  const had = new Set(prev.picks.map((p) => p.id)), has = new Set(cur.picks.map((p) => p.id));
  const added = early(cur).filter((p) => !had.has(p.id) && p !== a && who(p.id));
  const gone = early(prev).filter((p) => !has.has(p.id) && p !== b && who(p.id));
  if (added.length) out.push(["added", `New to the ${full} in the first three rounds of ${mock}: ${added.map((p) => `${who(p.id)} at No. ${p.o}`).join("; ")}.`, pickUrl(added[0].r, added[0].o, date)]);
  if (gone.length) {
    const now = new Map((state.week?.picks || []).filter((p) => p.player?.id).map((p) => [p.player.id, p]));
    out.push(["gone", `No longer going to the ${full} in ${mock}: ${gone.map((p) => { const x = now.get(p.id); return `${who(p.id)}${x ? `, now No. ${x.overall} to the ${NFL_TEAMS[x.owner] || x.owner}` : ", now not picked"}`; }).join("; ")}.`, mockUrl(date)]);
  }

  if (cur.sims >= CHANGE_MIN_SIMS && prev.sims >= CHANGE_MIN_SIMS) {
    const of = (w, id) => { const f = w.fans.find((x) => x.id === id); return f ? (f.n / w.sims) * 100 : null; };
    const text = (v) => `${Math.round(v)}%`;
    const top = cur.fans[0], was = prev.fans[0];
    if (top?.n >= CHANGE_MIN_N && was && who(top.id) && who(was.id)) {
      const s = of(cur, top.id), p = of(prev, top.id);
      out.push(["favorite", top.id !== was.id
        ? `${n} fans have a new favorite: ${who(top.id)} was the player they drafted most in We-Draft.com's Draft Sim the week of ${win}, in ${text(s)} of the mocks they ran, passing ${who(was.id)}.${src}`
        : `${who(top.id)} was the player ${n} fans drafted most in We-Draft.com's Draft Sim the week of ${win}, for the second week in a row: in ${text(s)} of the mocks they ran (${Math.round(p) === Math.round(s) ? "the same as" : "it was " + text(p)} the week before).${src}`]);
    }
    // The biggest mover either way among the rest; someone outside a week's
    // saved list has no number there, so he isn't measured.
    const moved = cur.fans.map((f) => ({ id: f.id, now: of(cur, f.id), was: of(prev, f.id) }))
      .filter((x) => x.id !== top?.id && Math.max(x.now * cur.sims, x.was * prev.sims) / 100 >= CHANGE_MIN_N && x.was !== null && who(x.id) && Math.abs(Math.round(x.now) - Math.round(x.was)) >= CHANGE_MIN_PTS)
      .sort((x, y) => Math.abs(y.now - y.was) - Math.abs(x.now - x.was))[0];
    if (moved) out.push(["mover", `${n} fans are drafting ${who(moved.id)} ${moved.now > moved.was ? "more" : "less"} in We-Draft.com's Draft Sim: in ${text(moved.now)} of their mocks the week of ${win}, ${moved.now > moved.was ? "up" : "down"} from ${text(moved.was)} the week before.${src}`]);
  }
  if (cur.sims && prev.sims && cur.rank && prev.rank && cur.rank !== prev.rank) {
    out.push(["rank", `The ${full} moved from ${ordinal(prev.rank)} to ${ordinal(cur.rank)} among NFL teams in mock drafts run by fans on We-Draft.com the week of ${win} (${fmt(cur.sims)}, ${cur.sims >= prev.sims ? "up" : "down"} from ${fmt(prev.sims)}).${src}`]);
  }
  return out;
}

// ── One player's quotes in a team's kit (user, 2026-12-27) ──

// A player's fan numbers lead a quote only with this much behind them.
const QUOTE_MIN_PICKS = 5;   // his picks by the team's fans in the round
const QUOTE_MIN_OF = 20;     // that round's picks they made
const QUOTE_MIN_DRAFTED = 15; // times every team's fans drafted him

// The team's facts doc (scripts/buildPressQuotes.mjs), or null.
export const loadPressQuotes = (db, weekId, team) => getDoc(doc(db, "compSnapshots", `pressQuotes_${weekId}_${team}`)).then((s) => (s.exists() ? s.data() : null)).catch(() => null);

// What fans' scouting evaluations say of him, or null. row: his row in the
// _grades snapshot ([grade, …, strengths, weaknesses], each "A|B|C").
export const traitsOf = (row) => { const split = (v) => (v ? String(v).split("|").filter(Boolean) : []); return { strengths: split(row?.[2]), weaknesses: split(row?.[3]) }; };
export function traitsQuote(name, slug, row) {
  const { strengths, weaknesses } = traitsOf(row);
  if (!slug || !strengths.length || !weaknesses.length) return null;
  const list = (a) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`).toLowerCase();
  return ["traits", `In their scouting evaluations on We-Draft.com, fans rate ${list(strengths)} as ${name}'s top strengths, and flag ${list(weaknesses)} as the areas he needs to improve.`, `${SITE}/player/${slug}`, "Traits"];
}

// Everything to quote about one player: [[kind, text, link, label]], the
// write-up first. him: { id, name, pos, school, slug }; grades: the _grades
// snapshot's rows, for his traits; pick: the team's pick of
// him in the mock, or null (one of its fans' most-drafted players).
export function playerQuotes({ week, pulse }, team, him, pick, facts, grades = null) {
  const date = weekDate(week);
  const n = nick(team), full = NFL_TEAMS[team];
  const mock = `We-Draft.com's fan-driven ${YEAR} NFL mock draft`;
  const win = windowOf(pulse);
  const f = facts?.players?.[him.id] || {};
  const link = pick ? pickUrl(pick.round, pick.overall, date) : mockUrl(date);
  const at = pick ? `No. ${pick.overall}` : "";
  const tp = pulse?.teams?.[team];
  const listed = (tp?.list || []).find(([id]) => id === him.id);
  const ofMocks = listed && tp.sims ? share(listed[1], tp.sims) : "";
  const out = [];
  const add = (kind, label, text, to = link) => out.push([kind, text, to, label]);

  if (pick?.note) add("writeup", "Write-up", `${pick.note} (Source: We-Draft.com, ${link})`, "");
  if (pick) add("mock", "Mock draft", `${mock} (${weekPublished(week)}) has the ${full} taking ${him.name} (${him.pos}, ${him.school}) at ${at}.`);
  else {
    const other = (week?.picks || []).find((p) => p.player?.id === him.id);
    if (other) add("mock", "Mock draft", `${mock} (${weekPublished(week)}) has ${him.name} (${him.pos}, ${him.school}) going No. ${other.overall} to the ${NFL_TEAMS[other.owner] || other.owner}.`, pickUrl(other.round, other.overall, date));
  }

  const traits = traitsQuote(him.name, him.slug, grades?.[him.id]);
  if (traits) out.push(traits);

  // The Draft Sim: his team's fans, then everyone's.
  const m = pick && pulse?.mock?.[pick.overall];
  if (m && m.id === him.id && m.team === team && m.tn >= QUOTE_MIN_PICKS && m.tOf >= QUOTE_MIN_OF) {
    add("sim-team", "Draft Sim", `${n} fans took ${him.name} with ${share(m.tn, m.tOf)} of their ${pick.round === 1 ? "first-round" : `round-${pick.round}`} picks in We-Draft.com's Draft Sim the week of ${win}${m.tRank === 1 ? ", and took no one more often" : ""}.`);
  } else if (ofMocks && listed[1] >= QUOTE_MIN_PICKS) {
    add("sim-team", "Draft Sim", `${n} fans drafted ${him.name} (${him.pos}, ${him.school}) in ${ofMocks} of the mocks they ran in We-Draft.com's Draft Sim the week of ${win}.`);
  }
  const pl = pulse?.players?.[him.id];
  if (pl?.n >= QUOTE_MIN_DRAFTED && pl.adp) {
    const most = pl.t?.[0]?.[0];
    add("sim-adp", "Draft Sim", `Fans of all 32 teams drafted ${him.name} at an average of pick ${Math.round(pl.adp)} in We-Draft.com's Draft Sim the week of ${win}${most ? `, most often for the ${NFL_TEAMS[most] || most}` : ""}.`);
  }

  const fan = ofMocks ? `${n} fans drafted him in ${ofMocks} of the mocks they ran on We-Draft.com the week of ${win}.` : "";
  if (f.season) add("season", "2026 season", pick ? `${him.name}, the ${n}' pick at ${at} in ${mock}, ${f.season}.` : `${him.name} (${him.pos}, ${him.school}) ${f.season}. ${fan}`);
  if (f.career) add("career", "Career", pick ? `${him.name} ${f.career}. ${mock} sends him to the ${full} at ${at}.` : `${him.name} (${him.pos}, ${him.school}) ${f.career}. ${fan}`);
  if (f.awards) add("awards", "Awards", pick ? `${him.name}, who ${f.awards}, goes to the ${full} at ${at} in ${mock}.` : `${him.name} (${him.pos}, ${him.school}) ${f.awards}. ${fan}`);
  // Worked out for one pick: an edited mock's old ones are left out.
  (f.history || []).filter((h) => (pick ? h.o === pick.overall && h.r === pick.round : !h.o)).forEach((h) => {
    add(`history-${h.k}`, "Draft history", pick ? `At ${at} in ${mock}, ${him.name} ${h.text}.` : `${n} fans keep drafting ${him.name} on We-Draft.com. He ${h.text}.`);
  });
  return out;
}

// ── The box for a writer's article (api/press-embed.js) ──

export const EMBEDS = [["picks", "This week's picks", 560], ["fans", "Who fans are drafting", 370]];
export const embedUrl = (team, show, ref = "") => `${SITE}/api/press-embed?team=${team.toLowerCase()}&show=${show}${ref ? `&ref=${encodeURIComponent(ref)}` : ""}`;
// The credit link sits outside the frame: a link inside one isn't the
// article's own, so readers' browsers show it but search doesn't count it.
export function embedCode(team, show, ref = "") {
  const [, label, height] = EMBEDS.find(([k]) => k === show);
  return `<iframe src="${esc(embedUrl(team, show, ref))}" title="${esc(`${NFL_TEAMS[team]}: ${label}`)}" width="100%" height="${height}" style="border:0;max-width:640px" loading="lazy"></iframe>\n<p>Source: <a href="${MAIN}">We-Draft.com</a></p>`;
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
