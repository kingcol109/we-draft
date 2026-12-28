// src/components/draftSim/RedraftGuide.jsx
//
// Under a re-draft's setup screen (/draftsim/2015): how it works and the real
// first round of that draft, from the re-draft's own file (utils/draftSim/
// data.js) — no extra reads. Links to the years either side, so the past
// drafts link to each other. Public since 2026-12-26 (user).
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { REDRAFT_YEARS, SIM_YEAR } from "../../utils/draftSim/years";
import { simHeadline } from "../../utils/draftSim/meta";
import { GOLD, LINE, MUTED, SOFT, BODY, KIT_CSS } from "./simKit";

// The real first round, in order: [{ pick, team, player }].
export function realFirstRound(data) {
  const bySlug = Object.fromEntries((data?.board || []).map((p) => [p.Slug, p]));
  return Object.entries(data?.actual || {})
    .filter(([, a]) => a.round === 1)
    .map(([slug, a]) => ({ pick: a.pick, team: a.team, player: bySlug[slug] || null }))
    .filter((r) => r.player)
    .sort((a, b) => a.pick - b.pick);
}

// The other re-drafts, every one a link (the setup screen's year chips are buttons).
export function RedraftLinks({ year = null }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {REDRAFT_YEARS.filter((y) => y !== year).map((y) => (
        <Link key={y} to={`/draftsim/${y}`} style={{ color: GOLD, fontWeight: 800, fontSize: 13.5, textDecoration: "none", border: `1px solid ${LINE}`, borderRadius: 8, padding: "6px 10px" }}>{y} re-draft</Link>
      ))}
    </div>
  );
}

export default function RedraftGuide({ year, data, branding, names, isMobile }) {
  const rows = useMemo(() => realFirstRound(data), [data]);
  const logo = (t) => branding?.[t]?.LogoDark || branding?.[t]?.Logo1 || "";
  const p = { color: SOFT, fontSize: 14, lineHeight: 1.6, margin: "0 0 10px" };
  return (
    <div style={{ fontFamily: BODY, color: "#fff", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: isMobile ? 14 : 18, marginTop: isMobile ? 22 : 30, paddingBottom: 30 }}>
      <style>{KIT_CSS}</style>
      <section className="tsh-card">
        <div className="tsh-kick">How it works</div>
        <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 8 }}>About the {simHeadline(year)}</h2>
        <p style={p}>
          Redo the {year} NFL Draft with the real order and the real class, free and with no account needed. Draft for one team, several or all 32.
          {data?.todaysNeeds ? " Every other team drafts for what it needs today." : ` Every other team drafts for the needs it had going into the ${year} draft.`}
          {" "}Each pick is checked against where the player really went, and your class gets a grade at the end.
        </p>
        <p style={{ ...p, margin: 0 }}>
          There are no trades and no compensatory picks in a re-draft. For the next draft, try the <Link to="/draftsim" style={{ color: GOLD, fontWeight: 800, textDecoration: "none" }}>{simHeadline(SIM_YEAR)}</Link>.
        </p>
      </section>
      {rows.length > 0 && (
        <section className="tsh-card">
          <div className="tsh-kick">What really happened</div>
          <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 6 }}>The real {year} first round</h2>
          {rows.map((r) => (
            <div key={r.pick} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0, gap: isMobile ? 8 : 14 }}>
              <span style={{ width: isMobile ? 26 : 34, flexShrink: 0, fontFamily: "'Bebas Neue', 'Arial Black', Arial, sans-serif", fontSize: isMobile ? 24 : 30, lineHeight: 1, color: r.pick <= 10 ? GOLD : "#fff" }}>{r.pick}</span>
              {logo(r.team) ? <img src={logo(r.team)} alt={names.teamName(r.team)} loading="lazy" style={{ width: 30, height: 30, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 30, flexShrink: 0, fontSize: 10, fontWeight: 900 }}>{r.team}</span>}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: isMobile ? 14 : 15.5 }}>{r.player.First} {r.player.Last}</div>
                <div style={{ color: MUTED, fontSize: 12.5, fontWeight: 700, marginTop: 2 }}>{[r.player.Position, r.player.School].filter(Boolean).join(" · ")}</div>
              </div>
            </div>
          ))}
        </section>
      )}
      <section className="tsh-card">
        <div className="tsh-kick">Every draft since {REDRAFT_YEARS[REDRAFT_YEARS.length - 1]}</div>
        <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 10 }}>Re-draft another year</h2>
        <RedraftLinks year={year} />
      </section>
    </div>
  );
}
