// src/utils/pressHeadlines.js
//
// Up to three headlines for an NFL team's kit (/press/{team} — user,
// 2026-12-29: "the most news worthy statistics or storylines … in quote form.
// if none exist dont include them"). Every storyline we can back up gets a
// score for how much news it is; only those past ENOUGH count, best first, one
// per player and at most two of a type. A quiet week has fewer, or none.
//
// What can be one: draft history for a first-round pick ("the first
// quarterback the Jets have drafted in the first round since …"), a major
// award winner, a new first pick in the mock or a long run of the same one,
// two first-rounders at one position, and what the team's fans are doing in
// the Draft Sim (a consensus, a player surging, a position they take more than
// any other team's fans, a jump in mocks). Never fans against the mock (user
// turned that down, 2026-12-27), and never "at pick N" for fan numbers.
//
// Same shape and words as the other quotes: [[kind, text, link, label]]. A
// kind shared with teamQuotes / teamChanges means it says the same thing, so
// the page leaves that one out. Pure.
import { NFL_TEAMS } from "./coachHistory";
import { YEAR, POS_NAMES, fmt, mockUrl, nick, ordinal, pct, pickUrl, share, teamPicks, teamTimeline, weekDate, weekPublished, windowOf } from "./pressData";

export const MAX_HEADLINES = 3;
const ENOUGH = 5.5;
const PER_TYPE = 2;
// Fan numbers need this many behind them.
const MIN_MOCKS = 50;
const MIN_R1 = 40;
const MIN_PICKS = 150;
const BIG_AWARD = /(?:Heisman|Maxwell|Walter Camp|Davey O'Brien|Doak Walker|Biletnikoff|John Mackey|Outland|Lombardi|Nagurski|Bednarik|Butkus|Jim Thorpe|Unitas|Rimington|Ted Hendricks)/;

// How much news a draft-history line about a first-rounder is.
function historyScore(k, years, pos) {
  if (k === "first-overall") return 9;
  if (k === "team-round") return years >= 5 ? 5.2 + Math.min(3, years / 5) + (pos === "QB" ? 1.5 : 0) : 0;
  if (k === "school-highest") return 5.8;
  if (k === "school-round") return years >= 12 ? 5 + Math.min(2.5, years / 14) : 0;
  if (k === "team-school-pos" || k === "team-school") return years >= 15 ? 5 + Math.min(1.5, years / 25) : 0;
  return 0;
}

export function teamHeadlines(state, team, facts) {
  const { week, prevWeek, pulse, prevPulse } = state || {};
  if (!week || !NFL_TEAMS[team]) return [];
  const full = NFL_TEAMS[team], n = nick(team);
  const date = weekDate(week);
  const mock = `We-Draft.com's fan-driven ${YEAR} NFL mock draft (${weekPublished(week)})`;
  const win = windowOf(pulse);
  const picks = teamPicks(week, team);
  const first = picks[0];
  const nameOf = (p) => `${p.player.First} ${p.player.Last}`;
  const who = (p) => `${nameOf(p)} (${p.player.Position}, ${p.player.School})`;
  const found = [];
  const add = (score, type, about, kind, label, text, link) => { if (score >= ENOUGH) found.push({ score, type, about, quote: [kind, text, link, label] }); };
  const fanLink = mockUrl(date);

  // ── The mock's first-rounders ──
  const r1 = picks.filter((p) => p.round === 1);
  r1.forEach((p) => {
    const f = facts?.players?.[p.player.id] || {};
    const link = pickUrl(p.round, p.overall, date);
    // (Worked out for one pick: after an edit to the mock the old ones don't count.)
    (f.history || []).filter((h) => h.o === p.overall && h.r === p.round).forEach((h) => {
      const since = Number((/ in (\d{4})$/.exec(h.text) || [])[1]);
      add(historyScore(h.k, since ? Number(YEAR) - since : 0, p.player.Position), "history", p.player.id, `history-${h.k}-${p.overall}`, "Draft history",
        `${who(p)} ${h.text}. ${mock} has the ${full} taking him at No. ${p.overall}.`, link);
    });
    const award = BIG_AWARD.exec(/^won ([^,]*?)(?: and earned .*)?$/.exec(f.awards || "")?.[1] || "");
    if (award) add(award[0] === "Heisman" ? 8.5 : 6, "award", p.player.id, `award-${p.overall}`, "Award winner", `${who(p)}, who ${f.awards}, goes to the ${full} at No. ${p.overall} in ${mock}.`, link);
  });
  const samePos = r1.map((p) => [p, r1.find((q) => q.overall > p.overall && q.player.Position === p.player.Position)]).find(([, q]) => q);
  if (samePos && POS_NAMES[samePos[0].player.Position]) {
    const [a, b] = samePos;
    add(6.4, "mock", "", "double", "First round", `${mock} has the ${full} taking two ${POS_NAMES[a.player.Position]} in the first round: ${nameOf(a)} (${a.player.School}) at No. ${a.overall} and ${nameOf(b)} (${b.player.School}) at No. ${b.overall}.`, pickUrl(1, a.overall, date));
  }

  // ── The first pick, week to week ──
  const before = teamPicks(prevWeek, team)[0];
  if (first && before && first.player.id !== before.player.id) {
    // (A swap late in round 1 or after isn't much: "What changed" has it.)
    const qb = first.round === 1 && first.player.Position === "QB";
    add(qb ? 7.2 : first.overall <= 16 ? 6.2 : 0, "mock", first.player.id, "first", "New this week",
      `${mock} has a new first pick for the ${full}: ${who(first)} at No. ${first.overall}. Last week it was ${who(before)} at No. ${before.overall}.`, pickUrl(first.round, first.overall, date));
  } else if (first) {
    const weeks = teamTimeline(state, team);
    let streak = 0;
    while (weeks[streak]?.pick?.id === first.player.id) streak += 1;
    if (streak >= 4) add(5.3 + streak / 10, "mock", first.player.id, "first", "Week to week", `${who(first)} is the ${full}' first pick in ${mock} for the ${ordinal(streak)} week in a row.`, pickUrl(first.round, first.overall, date));
  }

  // ── The team's fans, in the Draft Sim ──
  const tp = pulse?.teams?.[team], was = prevPulse?.teams?.[team];
  const person = (id) => { const p = pulse?.players?.[id]; return p?.name ? `${p.name} (${p.pos}, ${p.school})` : ""; };
  const lead = tp?.r1?.top?.[0];
  if (lead && tp.r1.of >= MIN_R1 && person(lead[0])) {
    const s = lead[1] / tp.r1.of;
    if (s >= 0.4) add(5.5 + (s - 0.4) * 6, "fans", lead[0], "r1", "Fan consensus", `${n} fans used ${pct(lead[1], tp.r1.of)}% of their first-round picks on ${person(lead[0])} in We-Draft.com's Draft Sim the week of ${win}.`, fanLink);
  }
  if (tp?.sims >= MIN_MOCKS && was?.sims >= MIN_MOCKS) {
    const old = Object.fromEntries(was.list || []);
    (tp.list || []).forEach(([id, k]) => {
      const up = old[id] ? (100 * k) / tp.sims - (100 * old[id]) / was.sims : 0;
      if (up >= 8 && person(id)) add(5.2 + up / 12, "fans", id, `surge-${id}`, "Rising with fans", `${n} fans drafted ${person(id)} in ${share(k, tp.sims)} of the mocks they ran on We-Draft.com the week of ${win}, up from ${share(old[id], was.sims)} the week before.`, fanLink);
    });
    const jump = tp.sims / was.sims - 1;
    if (jump >= 0.4) add(5.5 + Math.min(1.5, jump), "fans", "", "sims", "Fan interest", `${n} fans ran ${fmt(tp.sims)} mock drafts on We-Draft.com the week of ${win}, up ${Math.round(jump * 100)}% from the week before${tp.rank && tp.rank <= 10 ? ` and the ${tp.rank === 1 ? "" : `${ordinal(tp.rank)}-`}most of any NFL team` : ""}.`, fanLink);
  }
  if (tp?.rank === 1 && tp.sims >= MIN_MOCKS) add(5.8, "fans", "", "sims", "Fan interest", `${n} fans ran more mock drafts on We-Draft.com than any other NFL team's the week of ${win}: ${fmt(tp.sims)}.`, fanLink);

  // A position they take more than any other team's fans, and well past the usual.
  if (tp?.picks >= MIN_PICKS) {
    const all = Object.entries(pulse.teams).filter(([, t]) => t.picks >= MIN_PICKS && t.pos);
    const total = all.reduce((a, [, t]) => a + t.picks, 0);
    Object.keys(POS_NAMES).forEach((pos) => {
      const mine = (tp.pos?.[pos] || 0) / tp.picks;
      const usual = all.reduce((a, [, t]) => a + (t.pos[pos] || 0), 0) / total;
      if (all.length >= 20 && mine >= 0.15 && mine >= usual * 1.5 && all.every(([t, x]) => t === team || (x.pos[pos] || 0) / x.picks < mine)) {
        add(5.2 + Math.min(2, mine / usual - 1), "fans", "", "pos", "What fans want", `${n} fans used ${Math.round(mine * 100)}% of their picks on ${POS_NAMES[pos]} in We-Draft.com's Draft Sim the week of ${win}, the largest share of any NFL team's fans. The average team's fans used ${Math.round(usual * 100)}%.`, fanLink);
      }
    });
  }

  // The best, one per player and per kind, at most two of a type.
  const out = [];
  found.sort((a, b) => b.score - a.score).forEach((h) => {
    if (out.length >= MAX_HEADLINES || (h.about && out.some((o) => o.about === h.about)) || out.some((o) => o.quote[0] === h.quote[0]) || out.filter((o) => o.type === h.type).length >= PER_TYPE) return;
    out.push(h);
  });
  return out.map((h) => h.quote);
}
