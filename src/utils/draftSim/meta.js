// src/utils/draftSim/meta.js
//
// The Draft Sim pages' title, description, canonical URL and preview image —
// /draftsim, /draftsim/{team}, /draftsim/2028 and /draftsim/2028/{team}.
// Shared by the page's Helmet tags (components/draftSim/DraftSimMeta.jsx) and
// the static copies of each page that link previews read before any
// JavaScript runs (scripts/buildDraftSimPreviewPages.mjs). No React here, so
// the build script can import it (hence the .js on its imports).
//
// Images (user, 2026-12-11): api/sim-og/[file].js — a team's colors, logo
// and name, or the main page's wall of logos (no players) — in the
// three frames the player pages' covers use (simImages: wide 1200 × 675 is
// og:image; all three go in the structured data). The older static cards
// (public/draftsim-og, scripts/buildDraftSimPreviewImages.mjs) aren't used.
import { NFL_TEAMS } from "../coachHistory.js";
import { SIM_YEAR, SIM_YEARS, ROUND_CAPS } from "./years.js";

const SITE = "https://we-draft.com";

// The page's team and year from its route params, read the same way
// DraftSim.jsx reads them.
export function simPage(params) {
  const pathYear = params.year || (SIM_YEARS.includes(params.team) ? params.team : null);
  const teamParam = pathYear && !params.year ? null : params.team;
  const team = teamParam && NFL_TEAMS[teamParam.toUpperCase()] ? teamParam.toUpperCase() : null;
  const year = SIM_YEARS.includes(pathYear) ? pathYear : SIM_YEAR;
  return { team, year };
}

// The page's images, by descriptive filename (api/sim-og/[file].js).
const slugOf = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export function simImages({ team, year }) {
  const base = `${SITE}/api/sim-og/${team && NFL_TEAMS[team] ? `${slugOf(NFL_TEAMS[team])}-` : ""}${year}-mock-draft-simulator`;
  return { wide: `${base}.png`, four3: `${base}-4x3.png`, square: `${base}-1x1.png` };
}
export const SIM_IMAGE_SIZE = [1200, 675];

// The page's path (/draftsim/2028/tb).
export const simPath = ({ team, year }) => `/draftsim${year === SIM_YEAR ? "" : `/${year}`}${team ? `/${team.toLowerCase()}` : ""}`;

// The main page's name (user, 2026-12-21 SEO pass, Ahrefs): the current
// class says "NFL Mock Draft Simulator {year}", the next class leads with
// its year ("2028 NFL Mock Draft Simulator") — the searches each matches.
export const simHeadline = (year) => (year === SIM_YEAR ? `NFL Mock Draft Simulator ${year}` : `${year} NFL Mock Draft Simulator`);

export function simMeta({ team, year }) {
  const teamName = team ? NFL_TEAMS[team] : null;
  return {
    title: teamName ? `${teamName} ${year} Mock Draft Simulator` : `${simHeadline(year)}: Free, With Trades & Grades | We-Draft.com`,
    description: teamName
      ? `Who ${teamName} fans draft in the ${year} mock draft simulator: the fans' first-round pick, their 7-round mock, the positions they target and the players they reach for. Then draft as the ${teamName.split(" ").pop()} yourself.`
      : `Free NFL mock draft simulator for the ${year} draft: pick for one team or all 32 through ${(ROUND_CAPS[year] || 7) === 7 ? "all 7 rounds" : `${ROUND_CAPS[year]} rounds`}, make trades, and get live analyst reactions and a grade for every pick.`,
    url: `${SITE}${simPath({ team, year })}`,
    image: simImages({ team: teamName ? team : null, year }).wide,
    images: simImages({ team: teamName ? team : null, year }),
    imageAlt: teamName ? `${teamName} Mock Draft Simulator on We-Draft.com` : "We-Draft.com Mock Draft Simulator",
  };
}
