// src/components/weU/ui.jsx
//
// We-Draft U's design kit: tokens, the type (Inter / Inter Tight, loaded on
// U pages only), line icons, and the progress ring. Shared by the pages
// (pages/WeDraftU.jsx), the blocks (Blocks.jsx) and the sim card (SimDemo.jsx).
import { Helmet } from "react-helmet-async";

export const T = {
  bg: "#f7f8fa",
  surface: "#ffffff",
  ink: "#0b1220",
  text: "#0b1220", // body copy is black (was slate #334155)
  muted: "#64748b",
  faint: "#94a3b8",
  line: "rgba(15, 23, 42, 0.08)",
  lineStrong: "rgba(15, 23, 42, 0.14)",
  gold: "#f6a21d",
  goldInk: "#a15c00",
  goldSoft: "#fff6e5",
  navy: "#060b16",
  blue: "#2563eb",
  green: "#16a34a",
  greenSoft: "#ecfdf3",
  red: "#dc2626",
  radius: 16,
  sans: "'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif",
  display: "'Inter Tight', 'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif",
  shadow: "0 1px 2px rgba(15,23,42,0.04), 0 8px 24px -12px rgba(15,23,42,0.12)",
  shadowHover: "0 1px 2px rgba(15,23,42,0.06), 0 16px 32px -12px rgba(15,23,42,0.18)",
};

export function UFonts() {
  return (
    <Helmet>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700;800&display=swap" rel="stylesheet" />
    </Helmet>
  );
}

// Line icons (24×24, stroke = currentColor).
const PATHS = {
  check: "M20 6 9 17l-5-5",
  chevronRight: "m9 18 6-6-6-6",
  chevronDown: "m6 9 6 6 6-6",
  arrowRight: "M5 12h14M13 5l7 7-7 7",
  arrowLeft: "M19 12H5M11 19l-7-7 7-7",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  play: "M7 4.5v15a.5.5 0 0 0 .77.42l11.5-7.5a.5.5 0 0 0 0-.84L7.77 4.08A.5.5 0 0 0 7 4.5Z",
  pause: "M8 5v14M16 5v14",
  restart: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5",
  menu: "M4 6h16M4 12h16M4 18h16",
  book: "M4 19.5V5a2 2 0 0 1 2-2h13v16H6.5A2.5 2.5 0 0 0 4 21.5v-2ZM8 7h7",
  layers: "m12 3 9 5-9 5-9-5 9-5ZM3 13l9 5 9-5",
  key: "M15 7a4 4 0 1 1-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0 1 15 7Zm1.5 2.5h.01",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z",
  alert: "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  sim: "M3 5h18v14H3zM3 12h18M12 5v14",
  sparkle: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
};
export function Icon({ name, size = 16, stroke = 2, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, ...style }}>
      <path d={PATHS[name] || ""} />
    </svg>
  );
}

export function Ring({ value = 0, size = 36, stroke = 3.5, track = "rgba(15,23,42,0.08)", color = T.gold, label }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value));
  return (
    <span style={{ position: "relative", width: size, height: size, display: "inline-grid", placeItems: "center", flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)", position: "absolute", inset: 0 }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: "stroke-dashoffset 0.5s ease" }} />
      </svg>
      {label != null && <span style={{ position: "relative", fontSize: size * 0.28, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{label}</span>}
    </span>
  );
}

export function Chip({ children, tone = "neutral", style }) {
  const tones = {
    neutral: { background: "rgba(15,23,42,0.05)", color: T.text },
    gold: { background: T.goldSoft, color: T.goldInk },
    green: { background: T.greenSoft, color: T.green },
    dark: { background: "rgba(255,255,255,0.08)", color: "#cbd5e1", border: "1px solid rgba(255,255,255,0.1)" },
  };
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, padding: "5px 10px", borderRadius: 999, whiteSpace: "nowrap", ...tones[tone], ...style }}>
      {children}
    </span>
  );
}

export const DraftTag = () => (
  <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: T.goldInk, background: T.goldSoft, borderRadius: 6, padding: "2px 6px", marginLeft: 10, verticalAlign: "middle", fontFamily: T.sans, lineHeight: 1.4 }}>Draft</span>
);
