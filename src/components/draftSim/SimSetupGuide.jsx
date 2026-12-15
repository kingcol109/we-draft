// src/components/draftSim/SimSetupGuide.jsx
//
// Under the Draft Sim's setup screen (/draftsim, /draftsim/2028 — the New
// Draft tab): what fans draft, so the page has something to read and
// links to follow below the controls (2026-12-15 — the page was ~250
// words with no links to the 32 team pages; the team picker is buttons).
// Everything comes from the community insights doc the Community tab
// reads (compSnapshots/simInsights, utils/draftSim/insights.js — one
// cached read):
//   - the fans' first round (each slot, the player its team's fans take most)
//   - rising this week
//   - every team's sim page (/draftsim/{team}), by division: its first
//     pick and the player its fans take there
// Nothing here changes the setup controls above it. onReady: the doc's in
// (or failed), so the page can tell Prerender.io it's ready.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { SIM_YEAR } from "../../utils/draftSim/data";
import { INSIGHTS_DOC } from "../../utils/draftSim/insights";
import { NFL_DIVISIONS } from "../NFLTeamRail";
import { useSchoolLogos } from "./SimCommunity";
import {
  GOLD, LINE, MUTED, SOFT, BODY, KIT_CSS, pct, fmt, nameOf, Headshot, PlayerName, Meta, Rising, builtMs, updatedText,
} from "./simKit";

const WD_BLUE = "#0055a5";
const RISERS = 5;

export default function SimSetupGuide({ year, setup, names, isMobile, onReady }) {
  const [doc, setDoc] = useState(undefined);
  useEffect(() => {
    let live = true;
    getSiteSnapshot(INSIGHTS_DOC).then((d) => live && setDoc(d || null)).catch(() => live && setDoc(null));
    return () => { live = false; };
  }, []);
  useEffect(() => { if (doc !== undefined) onReady?.(); }, [doc, onReady]);
  // Older docs have no dark logos on their players: the schools', looked up.
  const schoolLogos = useSchoolLogos(doc?.players && !Object.values(doc.players).some((p) => p.lg) ? doc.players : null);
  const players = useMemo(() => Object.fromEntries(Object.entries(doc?.players || {}).map(([id, p]) => [id, { ...p, lg: p.lg || schoolLogos[p.s] || "" }])), [doc, schoolLogos]);

  const branding = setup?.branding || {};
  const yearPath = year === SIM_YEAR ? "" : `/${year}`;
  const hubPath = (t) => `/draftsim${yearPath}/${t.toLowerCase()}`;
  const logo = (t) => branding[t]?.LogoDark || branding[t]?.Logo1 || "";
  // This week's, else all time's (a quiet week for the 2028 class).
  const cls = doc?.years?.[year];
  const period = cls?.week?.firstRound?.length ? "week" : "all";
  const y = cls?.[period];
  const firstRound = y?.firstRound || [];
  const risers = (cls?.risers || []).slice(0, RISERS);
  // Each team's first pick in the setup's order (this class's).
  const firstPickOf = useMemo(() => {
    const out = {};
    (setup?.order || []).forEach((p) => { const t = p.Traded || p.Team; if (t && (!out[t] || p.Pick < out[t])) out[t] = p.Pick; });
    return out;
  }, [setup]);
  if (doc === undefined) return null;
  const updated = updatedText(builtMs(doc?.builtAt));

  return (
    <div style={{ fontFamily: BODY, color: "#fff", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: isMobile ? 14 : 18, marginTop: isMobile ? 22 : 30, paddingBottom: 30 }}>
      <style>{KIT_CSS}</style>

      {firstRound.length > 0 && (
        <section className="tsh-card">
          <div className="tsh-kick">What fans draft{period === "week" ? " this week" : ""}{updated ? ` · ${updated}` : ""}</div>
          <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 6 }}>The fans&apos; {year} first round</h2>
          <p style={{ color: SOFT, fontSize: 14, lineHeight: 1.5, margin: "0 0 10px" }}>
            Every mock draft run in the simulator, added up: at each pick, the player that team&apos;s fans take most.
          </p>
          {firstRound.map((p) => {
            const team = p.team;
            const pl = players[p.id];
            return (
              <div key={p.overall} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0, gap: isMobile ? 8 : 14 }}>
                <span style={{ width: isMobile ? 26 : 34, flexShrink: 0, fontFamily: "'Bebas Neue', 'Arial Black', Arial, sans-serif", fontSize: isMobile ? 24 : 30, lineHeight: 1, color: p.overall <= 10 ? GOLD : "#fff" }}>{p.overall}</span>
                {team && (logo(team)
                  ? <Link to={hubPath(team)} title={`${names.teamName(team)} mock draft simulator`} style={{ flexShrink: 0 }}><img src={logo(team)} alt={names.teamName(team)} style={{ width: isMobile ? 26 : 32, height: isMobile ? 26 : 32, objectFit: "contain", display: "block" }} /></Link>
                  : <span style={{ width: 32, flexShrink: 0 }} />)}
                <Headshot pl={pl} size={isMobile ? 44 : 52} />
                <div style={{ flex: 1, minWidth: 0 }}><PlayerName pl={pl} size={isMobile ? 14 : 15.5} /><Meta pl={pl} school={!isMobile} /></div>
                <div style={{ textAlign: "right", flexShrink: 0 }} title={team ? `${p.n} of the ${names.nickname(team)}' ${p.of} first-round picks` : `${p.n} of ${p.of} picks`}>
                  <div style={{ fontWeight: 900, fontSize: 15 }}>{pct(p.n, p.of)}%</div>
                  <div style={{ color: MUTED, fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap" }}>of their picks</div>
                </div>
              </div>
            );
          })}
          <Link to="/draftsim/community" style={{ display: "inline-block", marginTop: 12, color: GOLD, fontWeight: 900, fontSize: 13.5, textDecoration: "none" }}>See everything fans draft →</Link>
        </section>
      )}

      {risers.length > 0 && (
        <Rising risers={risers} players={players} sub="The players fans are taking more and more" accent={GOLD} c1={WD_BLUE}
          teamLogo={(r) => (r.t ? logo(r.t) : "")} />
      )}

      <section className="tsh-card">
        <div className="tsh-kick">32 team pages</div>
        <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 6 }}>{year} mock draft simulator by team</h2>
        <p style={{ color: SOFT, fontSize: 14, lineHeight: 1.5, margin: "0 0 6px" }}>
          Each team&apos;s page has what its fans draft: their pick at every slot, their 7-round mock and the positions they go after.
        </p>
        {NFL_DIVISIONS.map(([division, abbrs]) => (
          <div key={division}>
            <h3 style={{ margin: "14px 0 4px", fontSize: 10.5, fontWeight: 900, color: "#5d6c86", letterSpacing: ".14em", textTransform: "uppercase" }}>{division}</h3>
            {abbrs.map((t) => {
              const fans = (y?.teamMocks?.[t] || []).find((m) => m.id);
              const pl = fans ? players[fans.id] : null;
              const first = firstPickOf[t];
              return (
                <Link key={t} to={hubPath(t)} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0, gap: 12, textDecoration: "none", color: "#fff" }}>
                  {logo(t) ? <img src={logo(t)} alt="" style={{ width: 30, height: 30, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 30, flexShrink: 0, fontSize: 10, fontWeight: 900 }}>{t}</span>}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 900, fontSize: 14.5 }}>{names.teamName(t)} mock draft simulator</div>
                    <div style={{ color: MUTED, fontSize: 12.5, fontWeight: 700, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {[first ? `First pick No. ${first}` : null, pl ? `fans take ${nameOf(pl)} at No. ${fans.overall}` : null].filter(Boolean).join(" · ") || "No picks yet"}
                    </div>
                  </div>
                  <span style={{ color: GOLD, fontWeight: 900, flexShrink: 0 }} aria-hidden>›</span>
                </Link>
              );
            })}
          </div>
        ))}
        {doc?.totals?.week?.sims > 0 && (
          <div style={{ color: MUTED, fontSize: 11.5, fontWeight: 700, marginTop: 12 }}>{fmt(doc.totals.week.sims)} mock drafts run this week.</div>
        )}
      </section>
    </div>
  );
}
