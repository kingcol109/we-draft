// src/components/portal/FanBits.jsx
//
// Small pieces the fan pages share: a team's Targets (TeamTargets.jsx), the
// mock portal (pages/PortalMock.jsx) and Portal News's top three.
// brand: a school's branding ({ School, Logo1, LogoDark, Color1, Color2 }).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { isUnreleasedSlug, useIsAdmin } from "../../utils/prospectYears";
import { useHeadshot } from "../draftSim/simHeadshots";

export const BLUE = "#0055a5";
export const GOLD = "#f6a21d";
export const INK = "#0f1b2d";
export const GREY = "#5b6b84";
export const BODY = "Arial, sans-serif";
export const HEAD = "'Arial Black', Arial, sans-serif";
export const CARD = { background: "#fff", borderRadius: 14, boxShadow: "0 1px 3px rgba(0,0,0,0.07), 0 0 0 1px #e6ebf2" };
export const colorOf = (hex, fallback = BLUE) => (/^#?[0-9a-f]{6}$/i.test(String(hex || "")) ? `#${String(hex).replace("#", "")}` : fallback);
// "ohio-state" → "Ohio State", for a school with no branding here (FCS).
export const nameOfSlug = (slug) => String(slug || "").replace(/^fcs-/, "").split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
export const schoolName = (teams, slug, fallback = "") => teams?.[slug]?.School || fallback || nameOfSlug(slug);

export function SchoolLogo({ brand, name, size = 28, dark = false }) {
  const src = dark ? brand?.LogoDark || brand?.Logo1 : brand?.Logo1 || brand?.LogoDark;
  return src
    ? <img loading="lazy" src={src} alt={name || ""} title={name} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />
    : <span title={name} style={{ minWidth: size, flexShrink: 0, textAlign: "center", fontFamily: BODY, fontSize: Math.max(9, size * 0.34), fontWeight: 900, color: dark ? "#fff" : GREY }}>{String(name || "").slice(0, 4).toUpperCase()}</span>;
}

// His name, linked to his page when he has one.
export function PlayerName({ p, style }) {
  const isAdmin = useIsAdmin();
  const page = p.slug && (isAdmin || !isUnreleasedSlug(p.slug)) ? `/player/${p.slug}` : "";
  return page ? <Link to={page} style={{ color: "inherit", textDecoration: "none", ...style }}>{p.n}</Link> : <span style={style}>{p.n}</span>;
}

// His headshot: ESPN's (a pool id is his ESPN id), else his school's logo.
// ours: We-Draft's own first — a read each, so not in a long list.
const espnShot = (id, px) => `https://a.espncdn.com/combiner/i?img=/i/headshots/college-football/players/full/${id}.png&w=${px}&h=${Math.round(px * 0.727)}`;
export function Headshot({ p, brand, size = 52, height = size, round = true, dark = false, ours: own = false }) {
  const ours = useHeadshot(own ? p.wd || "" : "");
  const [bad, setBad] = useState(0);
  useEffect(() => setBad(0), [p.id, ours]);
  const list = [ours, /^\d+$/.test(String(p.id)) ? espnShot(p.id, size > 100 ? 600 : 160) : ""].filter(Boolean);
  const c = colorOf(brand?.Color1);
  return (
    <span aria-hidden="true" style={{
      position: "relative", width: size, height, flexShrink: 0, overflow: "hidden", display: "inline-flex", alignItems: "flex-end", justifyContent: "center",
      ...(round ? { borderRadius: "50%", background: `radial-gradient(circle at 50% 35%, color-mix(in srgb, ${c} 30%, #fff), color-mix(in srgb, ${c} 75%, #fff))` } : {}),
    }}>
      {list[bad] ? <img src={list[bad]} alt="" loading="lazy" decoding="async" onError={() => setBad((n) => n + 1)} style={{ width: "100%", height: "100%", objectFit: round ? "cover" : "contain", objectPosition: round ? "top" : "bottom" }} />
        : <span style={{ alignSelf: "center" }}><SchoolLogo brand={brand} name="" size={Math.round(size * 0.6)} dark={dark || round} /></span>}
    </span>
  );
}

// Up to three schools and how often he lands there.
// odds: [[slug, %]]; here: the school whose page this is; to: slug → path.
export function OddsRow({ odds, teams, here = "", to = (s) => `/portal/mock/${s}`, dark = false, size = 22 }) {
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "4px 10px" }}>
      {odds.map(([slug, pct]) => {
        const name = schoolName(teams, slug);
        return (
          <Link key={slug} to={to(slug)} title={`${name}: ${pct}%`} style={{ display: "inline-flex", alignItems: "center", gap: 5, textDecoration: "none", fontFamily: BODY, fontSize: 13, fontWeight: 900, color: dark ? "#fff" : slug === here ? INK : GREY, fontVariantNumeric: "tabular-nums" }}>
            <SchoolLogo brand={teams?.[slug]} name={name} size={size} dark={dark} />{pct}%
          </Link>
        );
      })}
    </span>
  );
}

// Three schools as tiles, the favorite first: Portal News's rows.
export function OddsTiles({ odds, teams, title = "Where fans send him", isMobile, foot = null }) {
  const top = odds[0]?.[1] || 1;
  return (
    <div>
      <div style={{ fontFamily: BODY, fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: "#7a8597", marginBottom: 6 }}>{title}</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${odds.length}, minmax(0, 1fr))`, gap: isMobile ? 6 : 8 }}>
        {odds.map(([slug, pct], i) => {
          const name = schoolName(teams, slug);
          const c = colorOf(teams?.[slug]?.Color1, GREY);
          return (
            <Link key={slug} to={`/portal/mock/${slug}`} title={`${name}'s mock portal class`} style={{
              position: "relative", overflow: "hidden", display: "flex", flexDirection: "column", alignItems: "center", gap: 4, textAlign: "center", textDecoration: "none", padding: isMobile ? "9px 4px 11px" : "9px 8px 11px",
              borderRadius: 12, background: i ? "#f6f8fb" : "#fff", border: `1px solid ${i ? "#e2e7ef" : c}`,
            }}>
              <SchoolLogo brand={teams?.[slug]} name={name} size={32} />
              <span style={{ fontFamily: HEAD, fontSize: isMobile ? 17 : 20, fontWeight: 900, lineHeight: 1, color: INK, fontVariantNumeric: "tabular-nums" }}>{pct}%</span>
              <span style={{ fontFamily: BODY, fontSize: 11, fontWeight: 800, lineHeight: 1.15, color: GREY }}>{name}</span>
              <span aria-hidden="true" style={{ position: "absolute", left: 0, bottom: 0, height: 4, width: `${Math.round((100 * pct) / top)}%`, background: c }} />
            </Link>
          );
        })}
      </div>
      {foot}
    </div>
  );
}

export function Tag({ children, color = GREY, bg = "#eef1f5", title }) {
  return <span title={title} style={{ display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 999, padding: "2px 8px", fontFamily: BODY, fontSize: 11, fontWeight: 900, color, background: bg, whiteSpace: "nowrap" }}>{children}</span>;
}

// A section's heading.
export function FanHead({ children, sub, isMobile, id }) {
  return (
    <div style={{ margin: isMobile ? "0 2px 10px" : "0 0 12px" }}>
      <h2 id={id} style={{ margin: 0, fontFamily: HEAD, fontSize: isMobile ? 19 : 25, fontWeight: 900, lineHeight: 1.05, letterSpacing: "-0.01em", textTransform: "uppercase", color: INK, scrollMarginTop: 90 }}>{children}</h2>
      {sub && <div style={{ marginTop: 5, fontFamily: BODY, fontSize: isMobile ? 13 : 14, fontWeight: 600, lineHeight: 1.45, color: GREY }}>{sub}</div>}
    </div>
  );
}

// "Updated 12 minutes ago".
export function ago(ms, now = Date.now()) {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}
