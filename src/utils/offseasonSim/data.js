// src/utils/offseasonSim/data.js
//
// Everything the NFL Offseason Sim loads: the player pool (offseason/
// nflFaPool — admin-only, scripts/buildNflOffseasonPool.mjs), the 2027
// draft order (for each club's rookie-pool reserve) and NFL branding.
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { fetchDraft, UPCOMING_DRAFTS } from "../../components/UpcomingPicks";
import { fetchNflBranding } from "../draftProfileData";

let cached = null;
export function loadOffseasonData() {
  if (cached) return cached;
  cached = (async () => {
    const [snap, branding, draft] = await Promise.all([
      getDoc(doc(db, "offseason", "nflFaPool")),
      fetchNflBranding().catch(() => ({})),
      fetchDraft(UPCOMING_DRAFTS[0]).catch(() => ({ picks: [] })),
    ]);
    if (!snap.exists()) throw new Error("No offseason pool yet — run scripts/buildNflOffseasonPool.mjs --write.");
    const d = snap.data();
    // Firestore can't hold nested arrays: each row is a JSON string.
    const rows = d.rows.map((r) => {
      const v = typeof r === "string" ? JSON.parse(r) : r;
      return Object.fromEntries(d.cols.map((c, i) => [c, v[i]]));
    });
    return {
      season: d.season, played: d.played, asOf: d.asOf, cap: d.cap, tenders: d.tenders, rows, teams: d.teams || {}, market: d.market, tags: d.tags || {},
      order: (draft.picks || []).map((p) => ({ Pick: p.Pick, Round: p.Round, Team: p.Team })),
      branding,
    };
  })().catch((e) => { cached = null; throw e; });
  return cached;
}

// ESPN headshot for a pool row (espn id), as the sim kit's Headshot wants it.
export const headshotOf = (p) => (p?.espn ? `https://a.espncdn.com/i/headshots/nfl/players/full/${p.espn}.png` : null);
