// src/utils/portalMock.js
//
// The mock portal on the site (/portal/mock — pages/PortalMock.jsx — and
// Portal News's top three): the published doc (utils/portalSim/mockDoc.js),
// with the admin's moves since it was built laid over it. CFBD's are folded
// in by every portal sync (server/portal/mock.js settleMock).
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { MOCK_DOC, applyMoves, unpackMock } from "./portalSim/mockDoc";
import { mockWeekDoc } from "./portalSim/mockWeek";
import { fetchPortalManual } from "./portalData";
import { portalTeamSlug } from "./portalTeams";
import { moveOfManual, moveOfPlayer } from "./portalCommits";

export { THIN_RUNS, TOSS_UP } from "./portalSim/mockDoc";
export const MOCK_PATH = "/portal/mock";
const ST = { entered: "u", committed: "c", withdrawn: "w" };
const moveRow = (m) => m && { st: ST[m.status], to: m.to ? portalTeamSlug(m.to) : "", toName: m.to || "", ms: m.ms };

/** A past Monday's edition, as it was; null when there wasn't one. */
export const fetchMockWeek = (date) => getDoc(doc(db, "compSnapshots", mockWeekDoc(date))).then((s) => unpackMock(s.data()));

let once = null;
/** The mock with today's moves, byId added; null before there is one. */
export function fetchPortalMock() {
  if (!once) {
    once = (async () => {
      const mock = unpackMock((await getDoc(doc(db, "compSnapshots", MOCK_DOC))).data());
      if (!mock) return null;
      const since = new Date(mock.at);
      const col = collection(db, "players");
      const [manual, ...recent] = await Promise.all([
        fetchPortalManual(),
        ...["PortalCommittedAt", "PortalWithdrawnAt"].map((f) => getDocs(query(col, where(f, ">", since))).catch(() => ({ docs: [] }))),
      ]);
      const byWd = new Map(recent.flatMap((s) => s.docs).map((d) => [d.id, moveRow(moveOfPlayer(d.data()))]));
      const byPid = new Map(Object.values(manual || {}).filter((m) => m.pid && m.st !== "u").map((m) => [String(m.pid), moveRow(moveOfManual(m))]));
      const live = applyMoves(mock, (id, wd) => (wd && byWd.get(wd)) || byPid.get(id) || null);
      // Signed since, in the same list as the rest.
      const known = new Set((mock.signed || []).map((p) => String(p.id)));
      const signed = [...live.done.filter((d) => !known.has(String(d.id))), ...(mock.signed || [])].sort((a, b) => b.ms - a.ms);
      return { ...live, signed, byId: new Map(live.players.map((p) => [String(p.id), p])), byWd: new Map(live.players.filter((p) => p.wd).map((p) => [p.wd, p])) };
    })().catch((e) => { once = null; throw e; });
  }
  return once;
}
