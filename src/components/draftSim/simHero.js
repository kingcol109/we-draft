// src/components/draftSim/simHero.js
//
// The Draft Sim setup screen's first screen: SimHero (the page's heading and
// intro) and SimShell (the dark stage, the tabs and that hero, before
// anything has loaded). One set of markup in three places, so it never jumps
// (2026-12-26 — phones waited ~17 s for the intro, which came last):
//   - the static page, before any JavaScript (scripts/buildDraftSimPreviewPages.mjs)
//   - App.js, while the sim's code downloads
//   - pages/DraftSim.jsx, from its first render
// No JSX, no hooks, no app imports: the build script runs this in plain Node.
// Phone / desktop sizes are media queries for the same reason (767px, as useIsMobile).
import { createElement as h } from "react";
import { simHeadline } from "../../utils/draftSim/meta.js";
import { SIM_YEARS, REDRAFT_YEARS } from "../../utils/draftSim/years.js";

const FONT = "'Arial Black', Arial, sans-serif";
const BODY = "Arial, sans-serif";

export const SIM_HERO_CSS = `
  .wd-simh { position: relative; overflow: hidden; border-radius: 18px; border: 1px solid #1f2b42; padding: 36px 34px; background: linear-gradient(120deg, #00305c 0%, #0055a5 55%, #0b1220 120%); font-family: ${FONT}; }
  .wd-simh-year { position: absolute; right: -20px; top: 50%; transform: translateY(-50%); font-size: 190px; font-weight: 900; color: rgba(255,255,255,0.06); line-height: 1; }
  .wd-simh-in { position: relative; }
  .wd-simh-badge { display: inline-flex; align-items: center; gap: 7px; background: #c8102e; color: #fff; border-radius: 6px; padding: 3px 9px; font-weight: 900; font-size: 11px; line-height: 1.5; letter-spacing: 0.14em; }
  .wd-simh-dot { width: 9px; height: 9px; border-radius: 50%; background: #fff; display: inline-block; flex-shrink: 0; }
  .wd-simh h1 { margin: 10px 0; color: #fff; font-size: 52px; font-weight: 900; line-height: 1; text-transform: uppercase; }
  .wd-simh p { margin: 0; max-width: 680px; color: rgba(255,255,255,0.88); font-size: 16px; line-height: 1.55; font-family: ${BODY}; font-weight: 600; }
  .wd-simh .wd-simh-date { margin-top: 10px; min-height: 20px; font-size: 13px; line-height: 20px; font-weight: 700; color: rgba(255,255,255,0.78); }
  .wd-simh-date a { color: #ffcc66; font-weight: 800; }
  @media (max-width: 767px) {
    .wd-simh { padding: 22px 16px; }
    .wd-simh-year { font-size: 90px; }
    .wd-simh h1 { font-size: 30px; }
    .wd-simh p { font-size: 14px; }
    .wd-simh .wd-simh-date { min-height: 18px; font-size: 12px; line-height: 18px; }
  }`;

const isRedraftYear = (year) => REDRAFT_YEARS.includes(String(year));

export const simIntro = (year) => (isRedraftYear(year)
  ? `Run the ${year} NFL Draft again. Pick for one team or several, knowing how it all turned out, and see every pick next to what really happened.`
  : "Take the war room for one team or several. Every other team drafts the way its front office actually drafts — community board, positional value and each staff's own pick history — and the desk reacts live to every card.");

// updated: the "Updated …" line's content once it's known — its room is held
// from the start, so it doesn't push the page down. Re-drafts have none.
export function SimHero({ year, updated = null }) {
  return h("div", { className: "wd-simh" },
    h("style", { dangerouslySetInnerHTML: { __html: SIM_HERO_CSS } }),
    h("div", { className: "wd-simh-year", "aria-hidden": "true" }, String(year)),
    h("div", { className: "wd-simh-in" },
      h("span", { className: "wd-simh-badge" }, h("span", { className: "wd-simh-dot" }), isRedraftYear(year) ? "RE-DRAFT" : "DRAFT SIM"),
      h("h1", null, simHeadline(String(year))),
      h("p", null, simIntro(year)),
      isRedraftYear(year) ? null : h("p", { className: "wd-simh-date" }, updated)));
}

// The setup screens it stands in for: /draftsim, /draftsim/2028, /draftsim/2015 … → the year, else null.
export function shellYear(pathname) {
  const m = /^\/draftsim(?:\/(\d{4}))?\/?$/.exec(pathname || "");
  if (!m) return null;
  if (!m[1]) return SIM_YEARS[0];
  return SIM_YEARS.includes(m[1]) || isRedraftYear(m[1]) ? m[1] : null;
}

// The page around it, as pages/DraftSim.jsx lays it out (its stage, SetupTabs
// and Column) — keep the numbers in step with it.
const SHELL_CSS = `
  html, body { background: #070d18; }
  .wd-sims { background: radial-gradient(1200px 500px at 50% -10%, #12305c 0%, #070d18 60%), #070d18; margin-top: -10px; min-height: calc(100vh / var(--pz, 1) - 35px); }
  .wd-sims-top { max-width: 1640px; margin: 0 auto; padding: 18px 20px 0; font-family: ${FONT}; }
  .wd-sims-tabs { display: flex; gap: 18px; justify-content: center; border-bottom: 1px solid #1f2b42; margin-bottom: 14px; overflow: hidden; }
  .wd-sims-tabs span { padding: 8px 4px; border-bottom: 3px solid transparent; color: #8b9bb4; font-weight: 900; font-size: 13px; line-height: 1.5; letter-spacing: 0.1em; text-transform: uppercase; white-space: nowrap; flex-shrink: 0; }
  .wd-sims-tabs span:first-child { color: #fff; border-bottom-color: #f6a21d; }
  .wd-sims-col { max-width: 1100px; margin: 0 auto; padding: 0 20px 60px; }
  .wd-sims-load { color: #8b9bb4; font: 700 14px/1.5 ${BODY}; text-align: center; padding: 60px 0; }
  @media (max-width: 767px) {
    .wd-sims { margin-top: -8px; min-height: calc(100svh - 66px); }
    .wd-sims-top { padding: 12px 10px 0; }
    .wd-sims-tabs { gap: 12px; justify-content: flex-start; }
    .wd-sims-tabs span { font-size: 11px; letter-spacing: 0.05em; }
    .wd-sims-col { padding: 0 10px 60px; }
  }`;
const TABS = [["New Draft", "New"], ["Sim Profile", "Profile"], ["Community", "Community"], ["User Drafts", "Drafts"]];
const TAB_CSS = `
  .wd-sims-tabs span b { font-weight: inherit; } .wd-sims-tabs span i { font-style: normal; display: none; }
  @media (max-width: 767px) { .wd-sims-tabs span b { display: none; } .wd-sims-tabs span i { display: inline; } }`;

export function SimShell({ year }) {
  return h("div", { className: "wd-sims" },
    h("style", { dangerouslySetInnerHTML: { __html: SHELL_CSS + TAB_CSS } }),
    h("div", { className: "wd-sims-top" },
      h("div", { className: "wd-sims-tabs", "aria-hidden": "true" }, TABS.map(([long, short]) => h("span", { key: long }, h("b", null, long), h("i", null, short))))),
    h("div", { className: "wd-sims-col" },
      h(SimHero, { year }),
      h("div", { className: "wd-sims-load" }, "Loading the draft…")));
}
