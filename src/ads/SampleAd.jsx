// src/ads/SampleAd.jsx
//
// Made-up ad creatives for ?ads=sample (user, 2026-12-16: see the site the
// way it would look with ads). Fake brands only — loud colors, a product line
// and a button, like the display ads a network would actually fill — so the
// layout can be judged with real-looking clutter instead of dashed boxes.
// Nothing here loads from a network; it's local review only.
import { useMarginAdsOn } from "./marginState";

const ADS = [
  { brand: "SUMMIT AUTO", line: "0% APR on every '27 truck", cta: "Find a dealer", bg: "linear-gradient(135deg,#0d2f6b,#1b5fd1)", fg: "#fff", accent: "#ffd23f" },
  { brand: "BRISK", line: "The sports drink built for overtime", cta: "Shop now", bg: "linear-gradient(135deg,#ff6a00,#ffb000)", fg: "#1a1a1a", accent: "#1a1a1a" },
  { brand: "Northline Insurance", line: "Switch in 10 minutes. Save up to $612.", cta: "Get a quote", bg: "#ffffff", fg: "#12305c", accent: "#e23b3b", border: "#d5dbe6" },
  { brand: "PLAYMAKER", line: "Bet $5, get $200 in bonus bets*", cta: "Claim offer", bg: "linear-gradient(135deg,#0b3b24,#14824a)", fg: "#fff", accent: "#b8ff3c" },
  { brand: "Hearth & Co.", line: "Holiday sale: 40% off sitewide", cta: "Shop the sale", bg: "linear-gradient(135deg,#7a1020,#c7243a)", fg: "#fff", accent: "#ffe3a3" },
  { brand: "STREAMLY", line: "Every game. One app. $9.99/mo", cta: "Start free trial", bg: "linear-gradient(135deg,#1c0b3d,#5a2bd6)", fg: "#fff", accent: "#53f0ff" },
  { brand: "Fieldhouse", line: "New cleats just dropped", cta: "Shop men's", bg: "#f4f1ea", fg: "#111", accent: "#111", border: "#e0dacb" },
  { brand: "Apex Wireless", line: "Unlimited for $25/line", cta: "See plans", bg: "linear-gradient(135deg,#e6007a,#ff4fa3)", fg: "#fff", accent: "#fff" },
];

const pick = (seed) => { let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ADS[h % ADS.length]; };

export default function SampleAd({ w, h, seed = "" }) {
  const a = pick(seed);
  const wide = w / h > 3;      // 728×90 banner
  const tall = h / w > 1.5;    // 300×600
  return (
    <div style={{
      width: w, maxWidth: "100%", height: h, boxSizing: "border-box", position: "relative", overflow: "hidden",
      background: a.bg, color: a.fg, border: a.border ? `1px solid ${a.border}` : "none", fontFamily: "Arial, Helvetica, sans-serif",
      display: "flex", flexDirection: wide ? "row" : "column", alignItems: wide ? "center" : "flex-start",
      justifyContent: wide ? "space-between" : "space-between", padding: wide ? "0 18px" : tall ? "28px 22px" : "18px 18px 16px", gap: 10,
    }}>
      <div style={{ fontWeight: 900, fontSize: wide ? 22 : tall ? 30 : 22, letterSpacing: "-.01em", color: a.accent === "#fff" ? a.fg : a.accent }}>{a.brand}</div>
      <div style={{ fontWeight: 700, fontSize: wide ? 15 : tall ? 26 : 19, lineHeight: 1.2, flex: wide ? 1 : "none", paddingLeft: wide ? 14 : 0 }}>{a.line}</div>
      {tall && <div style={{ flex: 1, width: "100%", borderRadius: 10, background: "rgba(255,255,255,0.16)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, opacity: 0.8 }}>product image</div>}
      <div style={{ background: a.accent, color: a.accent === "#fff" || a.accent === "#ffd23f" || a.accent === "#b8ff3c" || a.accent === "#53f0ff" || a.accent === "#ffe3a3" ? "#111" : "#fff", fontWeight: 800, fontSize: 13, padding: "8px 14px", borderRadius: 4, whiteSpace: "nowrap" }}>{a.cta} ›</div>
      <div style={{ position: "absolute", top: 3, right: 4, fontSize: 9, opacity: 0.6, border: "1px solid currentColor", borderRadius: 2, padding: "0 3px" }}>i ✕</div>
    </div>
  );
}

// The sticky footer ("anchor") a network adds at the bottom of the screen.
// data-wd-fake-anchor so anchorWatch lifts our own docks above it.
// Stands down while the desktop margin ads show (MarginSlots footer swap).
export function SampleAnchor({ h }) {
  const a = ADS[5];
  if (useMarginAdsOn()) return null;
  return (
    <div data-wd-fake-anchor="" style={{
      position: "fixed", left: 0, right: 0, bottom: 0, height: h, zIndex: 2147483000, background: "#f7f8fa",
      borderTop: "1px solid #c5ccd8", boxShadow: "0 -2px 8px rgba(0,0,0,0.12)", display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      <div style={{ position: "relative", height: h - 10, width: Math.min(728, window.innerWidth - 16), background: a.bg, color: a.fg, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 14px", boxSizing: "border-box", fontFamily: "Arial, sans-serif", gap: 10 }}>
        <span style={{ fontWeight: 900, fontSize: h > 60 ? 20 : 15, color: a.accent }}>{a.brand}</span>
        <span style={{ fontWeight: 700, fontSize: h > 60 ? 15 : 12, flex: 1 }}>{a.line}</span>
        <span style={{ background: a.accent, color: "#111", fontWeight: 800, fontSize: 12, padding: "6px 10px", borderRadius: 4, whiteSpace: "nowrap" }}>{a.cta} ›</span>
      </div>
      <span style={{ position: "absolute", top: -18, right: 10, background: "#f7f8fa", border: "1px solid #c5ccd8", borderBottom: "none", borderRadius: "6px 6px 0 0", padding: "0 8px", font: "700 11px Arial", color: "#56627a", height: 18, lineHeight: "18px" }}>✕</span>
    </div>
  );
}
