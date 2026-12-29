// src/utils/pressOutreach.js
//
// The first messages to writers (Admin → Content → Press, user, 2026-12-27):
// templates with {placeholders}, filled with a writer's name and this week's
// numbers for their team. The admin's edits are saved in pressSettings/outreach;
// these are the starting ones. Plain data and strings, no React.
import { NFL_TEAMS } from "./coachHistory";
import { SITE, YEAR, MAIN, nick, quoteParts, teamQuotes, trendsOf, trendQuotes } from "./pressData";

// A team's fans' numbers lead a message only with this many mocks behind them.
const HOOK_MIN_SIMS = 50;

export const TEMPLATES = {
  team: {
    label: "Team writer: first message",
    subject: "Free {nick} draft numbers for your stories",
    body: `Hi {first},

I run We-Draft.com, where fans run mock drafts as their favorite team. Every Tuesday we use those picks to build a 7-round {year} mock draft, and I've put the {nick} numbers on one page for writers:

{kit}

One from this week: {hook}

The page has the {nick} picks in our mock, who fans are drafting, what changed since last week, and quotes and graphics ready to drop into a story. It's all free to use. I only ask for a credit and a link to our mock draft: {mock}

If you ever need a number that isn't there (like how many fans traded up, statistics from our 2028 mock, etc) feel free to get back to me here or through the prompt on the press page.

{signature}`,
  },
  league: {
    label: "National writer: first message",
    subject: "Free NFL Draft trends from fan mock drafts",
    body: `Hi {first},

I run We-Draft.com, where fans run mock drafts as their favorite team. Every Tuesday we use those picks to build a 7-round {year} mock draft, and I've put the week's trends on one page for writers:

{kit}

One from this week: {hook}

The page has the biggest risers and fallers, the most-drafted prospects and how our mock moved, with quotes ready to drop into a story. There's a page like it for all 32 teams too. It's all free to use. I only ask for a credit and a link to our mock draft: {mock}

If you ever need a number that isn't there (like how many fans traded up, statistics from our 2028 mock, etc) feel free to get back to me here or through the prompt on the press page.

{signature}`,
  },
  dm: {
    label: "Short first message",
    subject: "",
    body: `Hi {first}, I run We-Draft.com. Fans run mock drafts on our site, and I put this week's {nick} numbers on one page for writers: {kit}

It's free to use. I only ask for a credit and a link to our mock draft: {mock}

If you ever need a number that isn't there (like how many fans traded up, statistics from our 2028 mock, etc) feel free to get back to me here or through the prompt on the press page.`,
  },
  followup: {
    label: "Follow-up (a week later)",
    subject: "This week's {nick} draft numbers",
    body: `Hi {first},

The {nick} page is updated for this week: {kit}

{hook}

If something else would help with what you're writing, let me know and I'll look it up.

{signature}`,
  },
};
export const DEFAULT_SIGNATURE = `[Your name]
We-Draft.com
@WeDraftSite on X`;
export const PLACEHOLDERS = ["{first}", "{outlet}", "{team}", "{nick}", "{year}", "{kit}", "{hook}", "{mock}", "{signature}"];

// ?ref= for a writer: their name and outlet, so visits and copies show whose they are.
export const refOf = (w) => [w?.name, w?.outlet].filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
export const kitUrl = (w) => {
  const ref = refOf(w);
  return `${SITE}/press/${w?.team ? w.team.toLowerCase() : "trends"}${ref ? `?ref=${ref}` : ""}`;
};
export const templateFor = (w) => (w?.team ? "team" : "league");

// This week's one line: who the team's fans drafted most (or the mock's pick
// for a team with few mocks); league-wide, the week's top trend.
export function hookOf(state, team) {
  if (!state?.week) return "";
  const list = team ? teamQuotes(state, team) : trendQuotes(state, trendsOf(state));
  const enough = !team || (state.pulse?.teams?.[team]?.sims || 0) >= HOOK_MIN_SIMS;
  const q = (enough && list.find(([k]) => k === (team ? "top" : "most"))) || list.find(([k]) => k === (team ? "mock" : "volume")) || list[0];
  return q ? quoteParts(q[1], q[2]).shown : "";
}

export function fillTemplate({ subject = "", body = "" }, w, state, signature = DEFAULT_SIGNATURE) {
  const team = w?.team || "";
  const values = {
    first: String(w?.name || "").trim().split(/\s+/)[0] || "there", outlet: w?.outlet || "", team: team ? NFL_TEAMS[team] : "NFL Draft", nick: team ? nick(team) : "NFL Draft",
    year: YEAR, kit: kitUrl(w), hook: hookOf(state, team), mock: MAIN, signature,
  };
  const fill = (s) => String(s || "").replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));
  return { subject: fill(subject), body: fill(body).replace(/\n{3,}/g, "\n\n").trim() };
}
