// src/components/terminal/theme.js — the Scouting Terminal's look: dark and
// quiet. One sans-serif throughout (Bebas only for big names / titles),
// soft filled buttons, few lines.
import React from "react";
import BebasNeue from "../../assets/fonts/BebasNeue-Regular.ttf";
import PlusLogo from "../../assets/wedraft-plus.png";
import XLogo from "../../assets/wedraft-x.png";
import { gradeLook } from "../../utils/gradeScale";

export const T = {
  bg: "#0a0d14",
  panel: "#10141e",
  panel2: "#151a26",
  raised: "#1b2130",
  line: "rgba(255,255,255,0.07)",
  line2: "rgba(255,255,255,0.12)",
  text: "#f2f4f8",
  dim: "#9aa3b5",
  faint: "#646d80",
  gold: "#f6a21d",
  goldSoft: "rgba(246,162,29,0.12)",
  blue: "#4a8dff",
  blueSoft: "rgba(74,141,255,0.12)",
  green: "#34c27a",
  // Strengths / weaknesses: green and red (user, 2026-12-05 — We-Draft+ and X).
  str: "#4ade80",
  strSoft: "rgba(74,222,128,0.15)",
  weak: "#f87171",
  weakSoft: "rgba(248,113,113,0.15)",
  red: "#ef5350",
  // Numbers line up without a "terminal" font.
  mono: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  head: "'Terminal Bebas', 'Bebas Neue', Impact, sans-serif",
  body: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
};

export function TerminalStyles() {
  return (
    <style>{`
@font-face{font-family:'Terminal Bebas';src:url(${BebasNeue}) format('truetype');font-display:swap;}
.st-root{background:${T.bg};color:${T.text};font-family:${T.body};font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
.st-root *{box-sizing:border-box}
.st-root ::-webkit-scrollbar{width:8px;height:8px}
.st-root ::-webkit-scrollbar-track{background:transparent}
.st-root ::-webkit-scrollbar-thumb{background:rgba(255,255,255,.12);border-radius:8px}
.st-root input,.st-root select,.st-root textarea{background:${T.panel2};color:${T.text};border:1px solid ${T.line2};border-radius:10px;font-family:${T.body};outline:none}
.st-root input::placeholder,.st-root textarea::placeholder{color:${T.faint}}
.st-root input:focus,.st-root select:focus,.st-root textarea:focus{border-color:rgba(246,162,29,.6);box-shadow:0 0 0 3px ${T.goldSoft}}
.st-root textarea{line-height:1.65;resize:vertical}
.st-root button{font-family:${T.body};cursor:pointer}
.st-root button:disabled{cursor:not-allowed;opacity:.4}
.st-root a{color:inherit}
.st-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;background:rgba(255,255,255,.06);color:${T.text};border:0;border-radius:10px;padding:0 14px;font-size:13px;font-weight:600;transition:background .15s;text-decoration:none;white-space:nowrap}
.st-btn:hover:not(:disabled){background:rgba(255,255,255,.11)}
.st-btn-gold{background:${T.gold};color:#1a1100}
.st-btn-gold:hover:not(:disabled){background:#ffb444}
.st-btn-ghost{background:transparent;color:${T.dim}}
.st-btn-ghost:hover:not(:disabled){color:${T.text};background:rgba(255,255,255,.06)}
.st-btn-danger{background:transparent;color:#f48b89}
.st-btn-danger:hover:not(:disabled){background:rgba(239,83,80,.12)}
.st-label{font-size:12.5px;font-weight:600;color:${T.dim}}
.st-row{transition:background .12s}
.st-row:hover{background:rgba(255,255,255,.04)}
.st-card{background:${T.panel};border-radius:16px;padding:18px}
.st-chip{display:inline-flex;align-items:center;gap:6px;border:0;background:rgba(255,255,255,.06);color:${T.dim};border-radius:999px;padding:6px 12px;font-size:12.5px;font-weight:500;transition:all .12s}
.st-chip:hover:not(:disabled){color:${T.text};background:rgba(255,255,255,.1)}
.st-chip-on{color:#4ade80;background:rgba(74,222,128,.15);font-weight:600}
.st-chip-on:hover:not(:disabled){color:#86efac;background:rgba(74,222,128,.24)}
.st-chip-bad{color:#f87171;background:rgba(248,113,113,.15);font-weight:600}
.st-chip-bad:hover:not(:disabled){color:#fca5a5;background:rgba(248,113,113,.24)}
/* The whole page goes dark while the terminal is open (no light bands
   above or below it — ScoutingTerminal.jsx adds the body class). */
body.st-dark,body.st-dark .wd-main{background:${T.bg} !important}
body.st-dark{padding-top:0 !important}
.st-seg{display:inline-flex;background:rgba(255,255,255,.05);border-radius:12px;padding:4px;gap:2px}
.st-seg button{border:0;background:transparent;color:${T.dim};border-radius:9px;padding:7px 14px;font-size:13px;font-weight:600}
.st-seg button:hover{color:${T.text}}
.st-seg button.on{background:${T.raised};color:${T.text};box-shadow:0 1px 2px rgba(0,0,0,.4)}
/* The top bar's modes (SCOUT · BOARD · FILM …): Bebas, all caps. */
.st-seg button.st-mode{font-family:${T.head};font-size:22px;font-weight:400;letter-spacing:.08em;text-transform:uppercase;line-height:1;color:${T.dim}}
.st-seg button.st-mode:hover{color:${T.text}}
.st-seg button.st-mode.on{color:${T.gold};background:${T.raised}}
.st-tab{background:transparent;border:0;border-bottom:2px solid transparent;color:${T.dim};font-size:14px;font-weight:600;padding:12px 2px 11px;margin-right:24px}
.st-tab:hover{color:${T.text}}
.st-tab-on{color:${T.text};border-bottom-color:${T.gold}}
.st-kbd{font-size:10.5px;color:${T.faint};background:rgba(255,255,255,.06);border-radius:5px;padding:1px 6px;line-height:17px;display:inline-block}
.st-scroll{overflow-y:auto}
@keyframes stPulse{0%,100%{opacity:1}50%{opacity:.4}}
.st-live{animation:stPulse 1.6s ease-in-out infinite}
    `}</style>
  );
}

export function GradePill({ grade, size = "md" }) {
  const sm = size === "sm";
  if (!grade) return <span style={{ display: "inline-block", minWidth: sm ? 30 : 38, textAlign: "center", color: T.faint, fontSize: 12 }}>–</span>;
  const g = gradeLook(grade);
  return (
    <span title={grade} style={{
      display: "inline-flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flex: "0 0 auto",
      minWidth: sm ? 30 : 40, height: sm ? 22 : 30, padding: "0 6px", borderRadius: 7, background: g.bg, color: "#fff", lineHeight: 1,
    }}>
      {g.qualifier && <span style={{ fontSize: sm ? 6.5 : 7.5, fontWeight: 700, letterSpacing: ".05em", opacity: 0.85 }}>{g.qualifier}</span>}
      <span style={{ fontFamily: T.head, fontSize: sm ? 13 : 17, letterSpacing: ".03em" }}>{g.short}</span>
    </span>
  );
}

// The We-Draft+ wordmark.
export const PlusLogoImg = ({ height = 22, style }) => <img src={PlusLogo} alt="We-Draft+" style={{ height, width: "auto", display: "block", ...style }} />;
// We-Draft X (the professional terminal, /x).
export const XLogoImg = ({ height = 22, style }) => <img src={XLogo} alt="We-Draft X" style={{ height, width: "auto", display: "block", ...style }} />;
// Kept for small spots: a gold "PLUS" tag.
export const PlusBadge = () => <PlusLogoImg height={14} />;

// A player's face (We-Draft photo or ESPN headshot) filling its circle;
// with no photo (or a broken one), his team's logo, else his initials.
export function Face({ src, logo, name, size = 44, bg }) {
  const [bad, setBad] = React.useState(false);
  const [badLogo, setBadLogo] = React.useState(false);
  React.useEffect(() => { setBad(false); setBadLogo(false); }, [src, logo]);
  const initials = String(name || "").split(" ").map((w) => w[0]).filter(Boolean).slice(0, 2).join("");
  const logoSrc = logo ? (logo.startsWith("http") ? logo : `https://${logo}`) : "";
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", overflow: "hidden", background: bg || T.raised, flex: "0 0 auto", display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
      {src && !bad
        ? <img src={src} alt="" onError={() => setBad(true)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 15%" }} />
        : logoSrc && !badLogo
          ? <img src={logoSrc} alt="" onError={() => setBadLogo(true)} style={{ width: "62%", height: "62%", objectFit: "contain" }} />
          : <span style={{ fontWeight: 700, fontSize: size * 0.36, color: T.dim }}>{initials}</span>}
    </div>
  );
}

export const fmtDate = (ms, opts = { month: "short", day: "numeric" }) => (ms ? new Date(ms).toLocaleDateString("en-US", opts) : "");
export const fmtDateTime = (ms) => (ms ? new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
