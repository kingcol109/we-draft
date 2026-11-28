// src/utils/studio/teamRoom.js
//
// A school's 2027 room, as the Transfer Portal's roster pages show it
// (pages/TransferPortal.jsx): the built team page (compSnapshots/_portal_{slug},
// server/portal/public.js) with the admin's manual portal entries laid over
// it (config/portalManual). Used by the portal breakdown's New Team Fit
// screen and the script's reference pop-out (Team view).
//
// rows: { id, n, pos, sub, s, e, f, o, wd? } — f: r returning, a added
// (transfer in), p in the portal, t transferred out (o = where), n NFL
// draft, x out of eligibility; e = seasons left in 2027.
// signees: { id, n, pos, rs, rr, hs, st } — the 2027 high school class.
import { fetchPortalManual, fetchPortalTeamPage } from "../portalData";
import { portalTeamSlug } from "../portalTeams";

// A position → its roster group (the roster pages' groups: utils/portalData ROSTER_GROUPS).
const FIT_POS = {
  QB: "QB", RB: "RB", HB: "RB", FB: "RB", WR: "WR", TE: "TE",
  OL: "OL", OT: "OL", T: "OL", OG: "OL", G: "OL", C: "OL", IOL: "OL", OC: "OL",
  EDGE: "EDGE", ED: "EDGE", DE: "EDGE", DL: "DL", DT: "DL", NT: "DL", IDL: "DL",
  LB: "LB", ILB: "LB", MLB: "LB", OLB: "LB", WLB: "LB", SLB: "LB",
  DB: "DB", CB: "DB", S: "DB", FS: "DB", SS: "DB", NB: "DB", SAF: "DB",
  ATH: "ATH", K: "K", P: "P", LS: "LS",
};
export const groupOfPos = (pos) => FIT_POS[String(pos || "").toUpperCase().trim()] || String(pos || "").toUpperCase().trim();
export const normName = (s) => String(s || "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");

// Years left in 2027 → his class, short (a super senior is SR*).
const CLASS_OF = { 0: "SR", 1: "SR*", 2: "SR", 3: "JR", 4: "SO" };
export const classOf = (e, signee = false) => (signee ? "FR" : e == null ? "—" : CLASS_OF[e] || "FR");

const cache = {};
/** → { rows, signees } or null (no team page built for that school). */
export function teamRoom(school) {
  if (!school) return Promise.resolve(null);
  if (cache[school]) return cache[school];
  cache[school] = (async () => {
    const [page, manual] = await Promise.all([
      fetchPortalTeamPage(portalTeamSlug(school)).catch(() => null),
      fetchPortalManual().catch(() => ({})),
    ]);
    if (!page) { delete cache[school]; return null; }
    const rows = (page.roster || []).map((r) => ({ ...r, pos: groupOfPos(r.pos) }));
    Object.values(manual || {}).forEach((m) => {
      const hit = m.pid ? rows.find((r) => String(r.id) === String(m.pid)) : null;
      if (hit && hit.f !== "a") {
        if (m.st === "u") hit.f = "p";
        else if (m.st === "c" && m.to !== school) { hit.f = "t"; hit.o = m.to; }
      } else if (m.st === "c" && m.to === school && m.from !== school && !rows.some((r) => (m.pid && String(r.id) === String(m.pid)) || normName(r.n) === normName(m.n))) {
        rows.push({ id: m.pid || m.n, n: m.n, pos: groupOfPos(m.pos), e: m.e ?? null, s: m.s || null, f: "a", o: m.from });
      } else if (!m.pid && m.from === school && m.st !== "w") {
        rows.push({ id: m.n, n: m.n, pos: groupOfPos(m.pos), e: m.e ?? null, f: m.st === "c" ? "t" : "p", o: m.st === "c" ? m.to : "" });
      }
    });
    const signees = (page.signees || []).map((r) => ({ ...r, pos: groupOfPos(r.pos) }));
    return { rows, signees };
  })();
  return cache[school];
}
