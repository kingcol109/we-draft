// src/components/portalSim/FrenzyStory.jsx
//
// Portal Frenzy's share graphic (user, 2027-01-02): the finished class in
// the school's colors, 720 × 900 (4:5). Shown on the final screen
// (FrenzyGraphic) and captured by ShareClass (PortalCommunity.jsx).
import { forwardRef } from "react";
import { gradeColor } from "./PortalCommunity";

export const STORY_W = 720;
export const STORY_H = 900;
const GOLD = "#f6a21d";
const HEAVY = "'Arial Black', Arial, sans-serif";
const MAX = 7;
const money = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round((n || 0) / 1e3)}K`);
const darkLogo = (b) => b?.LogoDark || b?.LogoBlack || b?.Logo1 || "";
const stars = (n) => "★".repeat(Math.max(0, Math.min(6, n || 0)));

// His headshot standing on the bottom edge; his old school's logo shows
// through when ESPN has none.
export function HeadShot({ id, logo, width, height }) {
  return (
    <span style={{ position: "relative", width, height, flexShrink: 0, overflow: "hidden", display: "inline-flex", alignItems: "flex-end", justifyContent: "center" }}>
      {logo && <img src={logo} alt="" style={{ position: "absolute", left: "15%", top: "15%", width: "70%", height: "70%", objectFit: "contain", opacity: 0.25 }} />}
      <img src={`https://a.espncdn.com/i/headshots/college-football/players/full/${id}.png`} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} style={{ position: "relative", height: "100%", width: "auto", maxWidth: "none" }} />
    </span>
  );
}

const FrenzyStory = forwardRef(function FrenzyStory({ rec, branding }, ref) {
  const b = branding[rec.team] || {};
  const c1 = b.Color1 || "#0055a5";
  const c2 = b.Color2 || GOLD;
  const [best, ...rest] = rec.signings || [];
  const shown = rest.slice(0, MAX);
  const more = rest.length - shown.length;
  // Fewer signings, bigger rows: the class fills the card.
  const rowH = Math.min(96, Math.floor(400 / Math.max(1, shown.length)) - 6);
  const big = rowH >= 70;
  const name = String(rec.school || b.School || "").toUpperCase();
  const nameSize = Math.max(34, Math.min(76, Math.floor(520 / (Math.max(name.length, 1) * 0.74))));
  const shadow = "3px 3px 0 rgba(0,0,0,0.4)";
  return (
    <div ref={ref} style={{ width: STORY_W, height: STORY_H, position: "relative", overflow: "hidden", fontFamily: "Arial, Helvetica, sans-serif", color: "#fff", background: `linear-gradient(165deg, color-mix(in srgb, ${c1} 88%, #000) 0%, color-mix(in srgb, ${c1} 60%, #000) 60%, color-mix(in srgb, ${c1} 25%, #05080f) 100%)` }}>
      <div style={{ position: "absolute", right: -120, top: -250, width: 300, height: 1500, background: c2, opacity: 0.22, transform: "rotate(18deg)" }} />
      <div style={{ position: "absolute", right: 205, top: -250, width: 26, height: 1500, background: c2, opacity: 0.45, transform: "rotate(18deg)" }} />
      {darkLogo(b) && <img src={darkLogo(b)} alt="" style={{ position: "absolute", left: -110, top: 250, width: 520, height: 520, objectFit: "contain", opacity: 0.08 }} />}

      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 18, padding: "28px 32px 0" }}>
        {darkLogo(b) && <img src={darkLogo(b)} alt="" style={{ width: 104, height: 104, objectFit: "contain" }} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 900, fontSize: 17, textShadow: shadow }}>{`My ${rec.season} Transfer Portal class`}</div>
          <div style={{ fontFamily: HEAVY, fontSize: nameSize, lineHeight: 1.05, whiteSpace: "nowrap", textShadow: shadow }}>{name}</div>
        </div>
      </div>

      <div style={{ position: "relative", display: "flex", alignItems: "stretch", height: 236, margin: "18px 32px 0", background: "rgba(0,0,0,0.42)", borderBottom: `6px solid ${c2}`, overflow: "hidden" }}>
        {best ? (
          <>
            <HeadShot id={best.id} logo={darkLogo(branding[best.from])} width={270} height={236} />
            <div style={{ flex: 1, minWidth: 0, padding: "24px 8px 0 4px" }}>
              <div style={{ color: GOLD, fontSize: 24, letterSpacing: "-1px" }}>{stars(best.stars)}</div>
              <div style={{ fontFamily: HEAVY, fontSize: best.name.length > 15 ? 25 : 31, lineHeight: 1.08, marginTop: 4 }}>{best.name}</div>
              <div style={{ fontWeight: 900, fontSize: 18, marginTop: 8 }}>{best.pos}, {money(best.nil)}</div>
              <div style={{ fontWeight: 700, fontSize: 15, marginTop: 3, opacity: 0.85 }}>from {best.fromSchool}</div>
            </div>
          </>
        ) : <div style={{ flex: 1, alignSelf: "center", textAlign: "center", fontFamily: HEAVY, fontSize: 26 }}>Ran it back. No signings.</div>}
        <div style={{ width: 150, flexShrink: 0, background: "rgba(0,0,0,0.45)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <div style={{ fontFamily: HEAVY, fontSize: 84, lineHeight: 1, color: gradeColor(rec.grade || "") }}>{rec.grade || "—"}</div>
          <div style={{ fontWeight: 900, fontSize: 14, marginTop: 6 }}>{rec.rank ? `No. ${rec.rank} class` : "Class grade"}</div>
        </div>
      </div>

      <div style={{ position: "relative", margin: "12px 32px 0" }}>
        {shown.map((p) => (
          <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 12, height: rowH, marginBottom: 6, paddingRight: 16, background: "rgba(0,0,0,0.4)", borderLeft: `6px solid ${c2}` }}>
            <HeadShot id={p.id} logo={darkLogo(branding[p.from])} width={big ? 104 : 62} height={rowH - 2} />
            <span style={{ width: 84, color: GOLD, fontSize: 17, letterSpacing: "-1px", flexShrink: 0 }}>{stars(p.stars)}</span>
            <span style={{ width: 50, flexShrink: 0, fontWeight: 900, fontSize: 16 }}>{p.pos}</span>
            <span style={{ flex: 1, minWidth: 0, fontWeight: 900, fontSize: Math.min(big ? 26 : 21, Math.floor((big ? 360 : 400) / p.name.length)), whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</span>
            {darkLogo(branding[p.from]) && <img src={darkLogo(branding[p.from])} alt="" style={{ width: 30, height: 30, objectFit: "contain", flexShrink: 0 }} />}
            <span style={{ width: 74, textAlign: "right", fontWeight: 900, fontSize: 17, flexShrink: 0 }}>{money(p.nil)}</span>
          </div>
        ))}
      </div>

      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 66, boxSizing: "border-box", background: "#05080f", borderTop: `5px solid ${c2}`, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 32px" }}>
        <span style={{ fontWeight: 900, fontSize: 17 }}>{rec.signings.length} signed, {money(rec.spent)}{more > 0 ? ` (+${more} more)` : ""}</span>
        <span style={{ fontFamily: HEAVY, fontSize: 19, color: GOLD }}>We-Draft.com/portalsim</span>
      </div>
    </div>
  );
});
export default FrenzyStory;

// The same graphic on the page, scaled to `width`.
export function FrenzyGraphic({ rec, branding, width }) {
  const k = width / STORY_W;
  return <div style={{ width, height: STORY_H * k, overflow: "hidden", borderRadius: 12 }}><div style={{ width: STORY_W, height: STORY_H, transform: `scale(${k})`, transformOrigin: "0 0" }}><FrenzyStory rec={rec} branding={branding} /></div></div>;
}
