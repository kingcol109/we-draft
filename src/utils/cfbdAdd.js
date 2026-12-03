// src/utils/cfbdAdd.js
//
// Find any college player (every CFBD roster — compSnapshots/_cfbdPeople,
// built by scripts/buildCfbdPeople.mjs) and give one who isn't on
// We-Draft.com a profile — the CFB Universe add itself
// (components/CfbUniverseSearch.js addRosterPlayer: players doc, high school
// link, cfbdPlayers mapping, roster row stamped with the slug). Used by
// Admin → Go → Events (components/GoEvents.jsx) to invite someone new.
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { getSiteSnapshot } from "./siteSnapshots";
import { decodeCfbdRow } from "./voice/cfbdRows";
import { stateName } from "./highSchoolMatch";

// The admin panel's slug (AdminPanel.js generateSlug): first-last-class-position.
export const playerSlug = (first, last, position, eligible) => `${first || ""}-${last || ""}-${eligible || ""}-${position || ""}`
  .replace(/['’`.]/g, "").replace(/[^a-zA-Z0-9\- ]/g, "").replace(/\s+/g, "-").toLowerCase().replace(/-+/g, "-");

// Every CFBD roster player, once a session:
// [{ cfbd, first, last, cfbdPos, teamId, school, onWeDraft }]. onWeDraft is
// as of the snapshot's last build — cfbdRosterRow reads the row fresh.
let peopleP = null;
export function loadCfbdPeople() {
  if (!peopleP) {
    peopleP = (async () => {
      const meta = await getSiteSnapshot("_cfbdPeople");
      if (!meta?.parts) return [];
      const parts = await Promise.all(Array.from({ length: meta.parts }, (_x, i) => getSiteSnapshot(`_cfbdPeople_${i}`)));
      return parts.flatMap((p) => String(p?.text || "").split("\n").filter(Boolean)).map((row) => decodeCfbdRow(row, meta.teams));
    })();
    peopleP.catch(() => { peopleP = null; });
  }
  return peopleP;
}

// His roster row now (with its school/team/teamId) and the roster doc, or null.
export async function cfbdRosterRow(teamId, cfbdId, school = "") {
  if (teamId == null) return null;
  const s = await getDoc(doc(db, "cfbRosters", String(teamId)));
  if (!s.exists()) return null;
  const roster = { id: s.id, ...s.data() };
  const row = (roster.players || []).find((x) => String(x.id) === String(cfbdId));
  if (!row) return null;
  return { row: { ...row, id: String(row.id), school: roster.school || school, team: roster.team, teamId: roster.teamId }, roster };
}

// The add's defaults for a roster row: { pos, recruitYear } (either may be "").
export async function cfbdAddDefaults(row) {
  const { POS_MAP, recruitYearFor } = await import("../components/CfbUniverseSearch");
  return { pos: POS_MAP[String(row.pos || "").toUpperCase()] || "", recruitYear: recruitYearFor(row) || "" };
}

// The We-Draft player a roster row is already linked to (its slug), or null.
export async function linkedPlayer(row) {
  if (!row?.slug) return null;
  const s = await getDocs(query(collection(db, "players"), where("Slug", "==", row.slug)));
  return s.empty ? null : { id: s.docs[0].id, ...s.docs[0].data() };
}

// New players doc from the roster row — returns the player ({ id, …fields }).
export async function createFromCfbd(row, roster, { pos, eligible, recruitYear, live = true }) {
  if (!pos) throw new Error("Pick his position");
  if (!/^\d{4}$/.test(String(recruitYear || ""))) throw new Error("Recruit year needed (his first college season)");
  const { addRosterPlayer } = await import("../components/CfbUniverseSearch");
  // Slugs already taken that his could collide with (the add de-dupes -1, -2…).
  const base = playerSlug(row.first, row.last, pos, eligible);
  const taken = await getDocs(query(collection(db, "players"), where("Slug", ">=", base), where("Slug", "<=", `${base}-~`)))
    .then((s) => s.docs.map((d) => ({ Slug: d.data().Slug })));
  const stateNames = new Proxy({}, { get: (_t, k) => (typeof k === "string" && k ? stateName(k) : "") });
  const { player } = await addRosterPlayer(row, roster, { pos, eligible: String(eligible), live, recruitYear: String(recruitYear) }, { allPlayers: taken, generateSlug: playerSlug, stateNames });
  return player;
}
