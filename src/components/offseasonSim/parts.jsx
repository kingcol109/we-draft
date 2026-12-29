// src/components/offseasonSim/parts.jsx
//
// The NFL Offseason Sim's shared pieces: team look-ups, player rows, chips,
// the needs strip. Dark sim look (draftSim/simKit.jsx colors).
import { GOLD, INK, LINE, MUTED, SOFT, BEBAS, lum, rgba, Headshot } from "../draftSim/simKit";
import { money } from "../../utils/offseasonSim/value";
import { POSITIONS, SPECIALISTS } from "../../utils/offseasonSim/config";
import { NEED_LEVELS } from "../../utils/offseasonSim/roster";
import { TENDER_LEVELS } from "../../utils/offseasonSim/cpu";
import { headshotOf } from "../../utils/offseasonSim/data";

export { GOLD, INK, LINE, MUTED, SOFT, BEBAS, rgba, money };
export const PANEL = "#111b2e";

// A club's look: colors (a readable accent), logos, names.
export function teamLook(branding, abbr) {
  const b = branding?.[abbr] || {};
  const c1 = b.Color1 || "#1d2a44";
  const c2 = b.Color2 || GOLD;
  const accent = [c2, c1].find((c) => lum(c) > 0.12 && lum(c) < 0.9) || GOLD;
  return {
    abbr, c1, c2, accent,
    logo: b.LogoDark || b.Logo1 || "",
    name: b.Team ? `${b.City || ""} ${b.Team}`.trim() : abbr,
    nick: b.Team || abbr,
  };
}

export function TeamLogo({ branding, abbr, size = 22, title }) {
  const t = teamLook(branding, abbr);
  if (!abbr) return null;
  return t.logo
    ? <img src={t.logo} alt={title ?? t.nick} title={title ?? t.name} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />
    : <span style={{ width: size, fontSize: size * 0.42, fontWeight: 900, color: SOFT, flexShrink: 0, textAlign: "center" }}>{abbr}</span>;
}

// Ratings as a word too (the sim's consensus, 40–99).
export const tierOf = (r) => (r >= 88 ? "Elite" : r >= 82 ? "Pro Bowl" : r >= 76 ? "Starter" : r >= 68 ? "Rotation" : r >= 60 ? "Depth" : "Fringe");
export function Ovr({ r, size = 13 }) {
  const color = r >= 88 ? "#2fbf71" : r >= 82 ? "#7fd08a" : r >= 76 ? "#5aa7ff" : r >= 68 ? "#e3c23d" : r >= 60 ? "#c9a36b" : "#8b9bb4";
  return (
    <span title={tierOf(r)} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: size * 2.4, padding: "2px 6px", borderRadius: 6, fontWeight: 900, fontSize: size, color: "#0b1220", background: color }}>
      {r}
    </span>
  );
}

export function Chip({ children, color = SOFT, bg, title }) {
  return (
    <span title={title} style={{ display: "inline-block", padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 900, letterSpacing: ".03em", color, background: bg || rgba(color, 0.14), border: `1px solid ${rgba(color, 0.35)}`, whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}

// ERFA / RFA tenders.
export const tenderLabel = (lvl) => (lvl === "erfa" ? "ERFA tender" : TENDER_LEVELS.find((l) => l.key === lvl)?.label || "Tender");
// How a player stayed or went, in a word or two.
export const dealWord = (p) => (p.deal?.tag ? "tagged" : p.deal?.tender ? "tendered" : p.status === "resigned" ? "re-signed" : p.late ? "late deal" : "new");
export const contractText = (apy, yrs) => (apy == null ? "—" : `${money(apy)}${yrs ? ` × ${yrs} yr${yrs > 1 ? "s" : ""}` : ""}`);

// One player, full width (one item per row): face, name + meta, the middle
// (whatever the list needs), actions on the right.
export function PlayerRow({ p, branding, onOpen, middle, actions, accent = GOLD, dim = false, star, onStar }) {
  const look = teamLook(branding, p.from || p.team);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderBottom: `1px solid ${LINE}`, opacity: dim ? 0.55 : 1 }}>
      {onStar && (
        <button type="button" onClick={onStar} aria-label={star ? "Remove from Board" : "Add to Board"} title={star ? "On your Board" : "Add to Board"}
          style={{ background: "none", border: 0, cursor: "pointer", fontSize: 18, color: star ? GOLD : "#41506b", padding: 0, width: 20 }}>{star ? "★" : "☆"}</button>
      )}
      <Headshot pl={{ h: headshotOf(p), lg: look.logo }} size={44} />
      <div style={{ minWidth: 0, flex: "1 1 180px" }}>
        <button type="button" onClick={onOpen} style={{ background: "none", border: 0, padding: 0, cursor: "pointer", color: "#fff", fontWeight: 900, fontSize: 15, textAlign: "left" }}>{p.n}</button>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3, color: MUTED, fontSize: 12, fontWeight: 700, flexWrap: "wrap" }}>
          <span style={{ color: accent, fontWeight: 900 }}>{p.pos}</span>
          <span>·</span><span>{p.age != null ? `${Math.floor(p.age)} yrs` : "—"}</span>
          <span>·</span><TeamLogo branding={branding} abbr={p.from || p.team} size={16} /><span>{look.nick}</span>
        </div>
      </div>
      <Ovr r={p.proj} />
      {middle && <div style={{ flex: "1 1 200px", minWidth: 0, fontSize: 12.5, color: SOFT }}>{middle}</div>}
      {actions && <div style={{ display: "flex", gap: 6, flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>{actions}</div>}
    </div>
  );
}

export function Btn({ children, onClick, tone = "ghost", accent = GOLD, disabled, title, small }) {
  const ink = lum(accent) > 0.45 ? "#0b1220" : "#fff";
  const s = tone === "solid"
    ? { background: accent, color: ink, border: `1px solid ${accent}` }
    : tone === "danger"
      ? { background: "transparent", color: "#ff7b7b", border: "1px solid #5a2a33" }
      : { background: "transparent", color: SOFT, border: `1px solid ${LINE}` };
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title}
      style={{ ...s, padding: small ? "5px 10px" : "8px 14px", borderRadius: 8, fontWeight: 900, fontSize: small ? 12 : 13, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.45 : 1, whiteSpace: "nowrap" }}>
      {children}
    </button>
  );
}

// Position chips with each one's need level (color).
export function NeedStrip({ levels, value, onPick, counts }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {onPick && (
        <button type="button" onClick={() => onPick(null)} style={pillStyle(!value, GOLD)}>All</button>
      )}
      {POSITIONS.map((pos) => {
        const lv = NEED_LEVELS[levels?.[pos] ?? 0];
        return (
          <button key={pos} type="button" onClick={onPick ? () => onPick(pos === value ? null : pos) : undefined} title={lv.label}
            style={{ ...pillStyle(value === pos, lv.color), cursor: onPick ? "pointer" : "default" }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: lv.color, display: "inline-block", marginRight: 6 }} />
            {pos}{counts ? <span style={{ color: MUTED, marginLeft: 5 }}>{counts[pos] || 0}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
const pillStyle = (on, color) => ({
  display: "inline-flex", alignItems: "center", padding: "5px 10px", borderRadius: 999, fontSize: 12, fontWeight: 900,
  background: on ? rgba(color, 0.22) : INK, color: on ? "#fff" : SOFT, border: `1px solid ${on ? color : LINE}`, cursor: "pointer",
});

export function Section({ title, kicker, children, right }) {
  return (
    <section style={{ background: PANEL, border: `1px solid ${LINE}`, borderRadius: 12, marginBottom: 14, overflow: "hidden" }}>
      {(title || right) && (
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10, padding: "12px 14px 8px", borderBottom: `1px solid ${LINE}` }}>
          <div>
            {kicker && <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: ".14em", textTransform: "uppercase" }}>{kicker}</div>}
            {title && <div style={{ fontFamily: BEBAS, fontSize: 22, color: "#fff", letterSpacing: ".02em" }}>{title}</div>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export const Empty = ({ children }) => <div style={{ padding: "18px 14px", color: MUTED, fontSize: 13 }}>{children}</div>;

// Sort a list of players: position order, then rating.
export const byPosThenRating = (a, b) => POSITIONS.indexOf(a.pos) - POSITIONS.indexOf(b.pos) || b.proj - a.proj;
export const isSpecialist = (p) => SPECIALISTS.includes(p.pos);
