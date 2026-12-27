// src/utils/firstSeason.js
//
// A player's first college season, worked out when CFBD has no recruiting
// class for him (3 in 10 FBS players: walk-ons, junior college and Division II
// transfers). Each source caps how late he can have started, so the earliest
// cap is the answer:
//   seen    the first season he's on any CFBD roster (same player id)
//   espn    his listed class on ESPN's roster ("Junior": two seasons before
//           this one at the latest; a redshirt isn't marked)
//   listed  our spring roster file's class, with its redshirt mark
// Sure: his first roster season is the earliest cap and a listed class backs it
// up, or he was on a roster five seasons ago or more (out of eligibility
// whatever else is true). When a listed class says he started before we ever
// saw him (junior college, Division II), or nothing lists a class, it's a guess.
// Checked 2026-12-27 on players whose class is known: scripts/buildFirstSeasons.js.
//
// Pure: no React, no Firebase — the server and the tests use it too.
const CLASS_YEAR = { freshman: 1, sophomore: 2, junior: 3, senior: 4 };
export const classYear = (label) => CLASS_YEAR[String(label || "").trim().toLowerCase()] || null;

// → { first, sure } or null when there's nothing to go on.
export function firstSeason({ season, seen = null, espn = null, listed = null, redshirt = false }) {
  const e = classYear(espn), l = classYear(listed);
  const caps = [seen || null, e ? season - e + 1 : null, l ? season - l + 1 - (redshirt ? 1 : 0) : null].filter(Boolean);
  if (!caps.length) return null;
  const first = Math.min(...caps);
  return { first, sure: seen === first && (!!e || !!l || seen <= season - 4) };
}
