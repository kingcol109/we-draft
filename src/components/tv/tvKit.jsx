// src/components/tv/tvKit.jsx
//
// We-Draft TV's shared look (pages/TvPage.jsx, components/tv/TvDirectory.jsx):
// the dark palette, buttons, and the video row / tile.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { sanitizeUrl } from "../MarginAds";

export const BLUE = "#0055a5";
export const GOLD = "#f6a21d";
export const INK = "#e8edf5";
export const DIM = "#9aa7bb";
export const BG = "#0b1220";
export const CARD = "#111b2e";
export const LINE = "rgba(255,255,255,.09)";

export const thumbOf = (v) => (v?.thumb ? sanitizeUrl(v.thumb) : v?.yt ? `https://i.ytimg.com/vi/${v.yt}/hqdefault.jpg` : "");
export const dateText = (ms) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

export function useWidth() {
  const [w, setW] = useState(() => (typeof window === "undefined" ? 1400 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

export const btn = (bg, color, border = bg) => ({
  padding: "9px 16px", borderRadius: 8, background: bg, color, border: `2px solid ${border}`, fontWeight: 900, fontSize: 12,
  letterSpacing: ".08em", textTransform: "uppercase", cursor: "pointer", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
});

// Why a video is recommended (the /tv directory's list): its label + color.
export const REASONS = {
  new: { label: "Just uploaded", color: GOLD },
  site: { label: "Trending on We-Draft.com", color: "#ff7a45" },
  sim: { label: "Trending in the Draft Sim", color: "#2fbf71" },
};

// A video row: thumbnail left, title right (the Up Next list). reason: a
// REASONS key, shown over the title.
export function VideoRow({ v, active, compact, reason }) {
  const why = reason ? REASONS[reason] : null;
  return (
    <Link to={`/tv/${v.slug}`} state={{ autoplay: true }} className="wd-tv-row"
      style={{ display: "grid", gridTemplateColumns: compact ? "128px 1fr" : "140px 1fr", gap: 10, padding: 6, borderRadius: 8, textDecoration: "none", color: INK, background: active ? "rgba(246,162,29,.12)" : "transparent" }}>
      <div style={{ position: "relative", aspectRatio: "16 / 9", borderRadius: 6, overflow: "hidden", background: "#000" }}>
        <img src={thumbOf(v)} alt="" loading="lazy" referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      </div>
      <div style={{ minWidth: 0 }}>
        {why && <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: ".1em", textTransform: "uppercase", color: why.color, marginBottom: 3 }}>{why.label}</div>}
        <div style={{ fontWeight: 800, fontSize: 13, lineHeight: 1.25, display: "-webkit-box", WebkitLineClamp: why ? 2 : 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{v.title}</div>
        <div style={{ fontSize: 11, color: DIM, marginTop: 4, fontWeight: 700 }}>{dateText(v.date)}</div>
      </div>
    </Link>
  );
}

// A video tile: the grid under the player, the directory's shelves.
// badge: a chip over the thumbnail ("TRENDING #1"); sub: a line under the
// title in place of the date.
export function VideoTile({ v, badge = null, sub = null }) {
  return (
    <Link to={`/tv/${v.slug}`} state={{ autoplay: true }} className="wd-tv-row"
      style={{ display: "block", padding: 6, borderRadius: 10, textDecoration: "none", color: INK }}>
      <div style={{ position: "relative", aspectRatio: "16 / 9", borderRadius: 8, overflow: "hidden", background: "#000" }}>
        <img src={thumbOf(v)} alt="" loading="lazy" referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        {badge && (
          <span style={{ position: "absolute", top: 8, left: 8, padding: "3px 8px", borderRadius: 6, background: GOLD, color: "#111", fontSize: 10, fontWeight: 900, letterSpacing: ".1em", textTransform: "uppercase", boxShadow: "0 2px 8px rgba(0,0,0,.4)" }}>{badge}</span>
        )}
      </div>
      <div style={{ fontWeight: 800, fontSize: 14, lineHeight: 1.25, marginTop: 8, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{v.title}</div>
      <div style={{ fontSize: 11, color: DIM, marginTop: 4, fontWeight: 700 }}>{sub || dateText(v.date)}</div>
    </Link>
  );
}

