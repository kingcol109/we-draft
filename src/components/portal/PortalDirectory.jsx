// src/components/portal/PortalDirectory.jsx
//
// Every FBS team's portal page, by conference (user, 2026-12-27: a team
// directory on the team pages), at the foot of each one — what the 32-team
// grid is to the mocks (MockDraftKit TeamMocksRail). A link keeps the tab
// you're on: from one depth chart to another's. Real links, all on the page,
// so search engines reach every team from any of them.
import { Link } from "react-router-dom";

const INK = "#0f1b2d";
const ORDER = ["SEC", "Big 10", "Big 12", "ACC", "Pac 12", "AAC", "Mountain West", "Sun Belt", "MAC", "CUSA", "Independent"];
const LABEL = { "Big 10": "Big Ten", "Pac 12": "Pac-12", AAC: "American", CUSA: "Conference USA", Independent: "Independents" };

export default function PortalDirectory({ teams, current = "", tab = "", base = "/portal", search = "", color = "#0055a5", isMobile, title = "Every Team's Transfer Portal", mine = "", id, style }) {
  const by = {};
  Object.entries(teams || {}).forEach(([slug, t]) => { (by[t.Conference] = by[t.Conference] || []).push([slug, t]); });
  // This team's conference first.
  const confs = [...ORDER.filter((c) => c === mine), ...ORDER.filter((c) => c !== mine)].filter((c) => by[c]);
  if (!confs.length) return null;
  return (
    <nav id={id} aria-label={title} style={{ marginTop: 18, background: "#fff", borderRadius: 14, boxShadow: "0 1px 3px rgba(0,0,0,0.07), 0 0 0 1px #e6ebf2", padding: isMobile ? "14px 12px" : "18px 20px", ...style }}>
      <h2 style={{ margin: 0, fontSize: isMobile ? 16 : 20, fontWeight: 900, color: INK, textTransform: "uppercase", letterSpacing: "0.02em" }}>{title}</h2>
      {confs.map((c) => (
        <div key={c} style={{ marginTop: 14 }}>
          <h3 style={{ margin: "0 0 6px", paddingBottom: 5, borderBottom: "2px solid #eef1f5", fontSize: 12, fontWeight: 900, color, textTransform: "uppercase", letterSpacing: "0.12em" }}>{LABEL[c] || c}</h3>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${isMobile ? 104 : 138}px, 1fr))`, gap: 4 }}>
            {by[c].sort((a, b) => a[1].School.localeCompare(b[1].School)).map(([slug, t]) => {
              const on = slug === current;
              return (
                <Link key={slug} to={`${base}/${slug}${tab ? `/${tab}` : ""}${search}`} aria-current={on ? "page" : undefined} title={t.School} style={{
                  display: "flex", alignItems: "center", gap: isMobile ? 5 : 7, minWidth: 0, minHeight: 36, padding: isMobile ? "4px 2px" : "4px 6px", borderRadius: 8, textDecoration: "none", color: INK, background: on ? "#eef3fa" : "transparent", outline: on ? `2px solid ${color}` : "none",
                }}>
                  {t.Logo1 ? <img loading="lazy" src={t.Logo1} alt="" style={{ width: 24, height: 24, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 24 }} />}
                  <span style={{ fontFamily: "Arial, sans-serif", fontSize: isMobile ? 11.5 : 13, fontWeight: 800, lineHeight: 1.15, minWidth: 0 }}>{t.School}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
