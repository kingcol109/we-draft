// src/components/weU/draftCard.jsx
//
// We-Draft U: who a player is, at a glance (user, 2026-12-07) — his name and
// a mini draft card when he was drafted (NFL team, round + pick, college),
// else his college. Used on the film (bottom right) and in the film picker.
// The draft: the draft history (2000–2026), matched on name AND college,
// 2023+ picks only (a name alone matched the wrong AJ Green).
import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../firebase";
import { fetchNflBranding } from "../../utils/draftProfileData";

const GOLD = "#f6a21d";
export const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
let draftPromise = null;
let draftCache = null;
export const draftInfo = () => (draftPromise ||= Promise.all([
  import("../../utils/draftSim/draftHistory.json").then((m) => m.default || m),
  fetchNflBranding().catch(() => ({})),
  getDocs(collection(db, "schools")).then((sn) => sn.docs.map((d) => d.data())).catch(() => []),
]).then(([h, nfl, schools]) => {
  const byName = {};
  h.picks.forEach(([year, round, pick, t, pos, sc, name]) => { (byName[norm(name)] ||= []).push({ year, round, pick, team: h.teams[t] || "", pos, school: h.schools[sc] || "" }); });
  const school = {};
  schools.forEach((x) => { if (x.School) { school[norm(x.School)] = x; if (x.Short && !school[norm(x.Short)]) school[norm(x.Short)] = x; } });
  draftCache = { byName, nfl, school };
  return draftCache;
}).catch((e) => { draftPromise = null; throw e; }));
export function useDraftInfo() {
  const [d, setD] = useState(draftCache);
  useEffect(() => { if (!draftCache) draftInfo().then(setD).catch(() => setD({ byName: {}, nfl: {}, school: {} })); }, []);
  return d;
}
// p: { name, team (his college) } → { year, round, pick, team (NFL), school } | null
export const draftOf = (info, p) => (info?.byName?.[norm(p?.name)] || []).find((h) => norm(h.school) === norm(p.team) && h.year >= 2023) || null;

// The mini draft card (navy — dark logos), or his college when undrafted.
// dark: on a dark background (the film) — the college line goes light.
export function DraftMini({ info, p, dark = false, size = 1 }) {
  const d = draftOf(info, p);
  const sc = info?.school?.[norm(d?.school || p?.team)];
  const nfl = d ? info?.nfl?.[d.team] : null;
  const px = (n) => Math.round(n * size);
  if (d) {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: px(8), background: "#0b1a2e", color: "#fff", borderRadius: px(7), padding: `${px(4)}px ${px(10)}px`, flexShrink: 0, border: dark ? "1px solid rgba(255,255,255,0.14)" : "none" }}>
        {(nfl?.LogoDark || nfl?.Logo1) ? <img src={nfl.LogoDark || nfl.Logo1} alt={d.team} style={{ width: px(24), height: px(24), objectFit: "contain" }} /> : <span style={{ fontWeight: 900, fontSize: px(12) }}>{d.team}</span>}
        <span style={{ display: "grid", lineHeight: 1.1 }}>
          <span style={{ fontSize: px(9.5), fontWeight: 800, color: GOLD, letterSpacing: "0.06em" }}>{d.year} DRAFT</span>
          <span style={{ fontSize: px(12.5), fontWeight: 900 }}>Rd {d.round} · #{d.pick}</span>
        </span>
        <span style={{ width: 1, alignSelf: "stretch", background: "rgba(255,255,255,0.18)" }} />
        {(sc?.LogoBlack || sc?.LogoDark || sc?.Logo1) && <img src={sc.LogoBlack || sc.LogoDark || sc.Logo1} alt="" style={{ width: px(20), height: px(20), objectFit: "contain" }} />}
        <span style={{ fontSize: px(12), fontWeight: 700, color: "#cbd5e1" }}>{d.school || p.team}</span>
      </span>
    );
  }
  if (!p?.team) return null;
  const logo = dark ? sc?.LogoBlack || sc?.LogoDark || sc?.Logo1 : sc?.Logo1;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: px(6), flexShrink: 0, color: dark ? "#cbd5e1" : "#6b7686", fontSize: px(12), fontWeight: 700 }}>
      {logo && <img src={logo} alt="" style={{ width: px(18), height: px(18), objectFit: "contain" }} />}{p.team}
    </span>
  );
}
