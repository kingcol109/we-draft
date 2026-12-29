// src/utils/pressCollege.js
//
// The college counts for the press pages (pages/PressPortal.jsx, and the
// press home's panel): compSnapshots/_portal_press, written by the portal
// rebuild, with its ranks and averages worked out once per visit
// (utils/portalPress.js).
import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { getSiteSnapshot } from "./siteSnapshots";
import { fetchPortalBoard, fetchPortalManual, fetchPortalTeamPage } from "./portalData";
import { toMs } from "./portalCommits";
import { PRESS_DOC, buildPortalPress, countsOf, pressRanks, unpackPress } from "./portalPress";

const LOCAL = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
let loading = null;

// { press, ms, teams, conf, ranks }. Localhost, when the saved doc is missing
// or from before the counts (countsOf null): worked out here from the team pages.
export function loadPressCollege() {
  if (!loading) {
    loading = (async () => {
      const [snap, s] = await Promise.all([getSiteSnapshot("_cfbTeams"), getDoc(doc(db, "compSnapshots", PRESS_DOC))]);
      const teams = snap?.teams || {};
      const conf = Object.fromEntries(Object.entries(teams).map(([slug, t]) => [slug, t.Conference]));
      let press = s.exists() ? unpackPress(s.data()) : null;
      let ms = toMs(press?.builtAt);
      if (LOCAL && !(press && countsOf(Object.values(press.teams)[0]))) {
        const [docs, board, manual] = await Promise.all([Promise.all(Object.keys(teams).map((slug) => fetchPortalTeamPage(slug))), fetchPortalBoard(), fetchPortalManual()]);
        const have = docs.filter(Boolean);
        press = buildPortalPress(have, board.entries, manual);
        ms = Math.max(0, ...have.map((d) => toMs(d.builtAt)));
      }
      return press ? { press, ms, teams, conf, ranks: pressRanks(press, conf) } : { press: null, teams, conf };
    })().catch((e) => { loading = null; throw e; });
  }
  return loading;
}
export function usePress() {
  const [x, setX] = useState(null);
  useEffect(() => { let live = true; loadPressCollege().then((d) => { if (live) setX(d); }, () => { if (live) setX({ press: null, teams: {}, conf: {} }); }); return () => { live = false; }; }, []);
  return x;
}
