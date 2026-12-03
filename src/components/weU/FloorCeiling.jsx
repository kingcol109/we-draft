// src/components/weU/FloorCeiling.jsx
//
// We-Draft U's "spots" block: the Floor & Ceiling bar from the Scouting
// introduction. One bar of 20 squares, filled left to right:
//   blue  — hard spots (0–10)
//   gold  — soft spots (0–10)        → blue + gold = the FLOOR (current ability)
//   green — room to improve (10 − soft) → floor + green = the CEILING (hard + 10)
//   gray  — out of reach athletically (10 − hard)
// A 10 + 10 is the "perfect player": floor = ceiling = 20.
// The reader switches between the block's saved views (Perfect player,
// Low floor / high upside, …) or builds their own with two sliders.
import { useState } from "react";
import { T } from "./ui";

const HARD = "#0a56a5";
const SOFT = "#f5a21f";
const GROW = "#16a34a";
const NONE = "rgba(15,23,42,0.08)";
const MAX = 10;

const CSS = `
.wufc-seg { transition: background .35s ease; }
.wufc-mark { transition: left .35s ease; }
.wufc-chip { transition: background .15s, color .15s, border-color .15s; }
.wufc-chip:hover { border-color: ${T.ink} !important; }
.wufc-range { width: 100%; accent-color: var(--c); }
@media (max-width: 640px) {
  .wufc-legend { grid-template-columns: 1fr !important; grid-template-rows: none !important; grid-auto-flow: row !important; }
  .wufc-seg { height: 30px !important; }
}
`;

const clamp = (v) => Math.max(0, Math.min(MAX, Math.round(Number(v) || 0)));

// A label pinned to a spot on the bar (as a share of 20), above or below it.
function Marker({ at, label, value, color, below }) {
  const pct = (at / 20) * 100;
  // Keep the label inside the card near the ends.
  const shift = pct < 16 ? "0%" : pct > 84 ? "-100%" : "-50%";
  return (
    <div className="wufc-mark" style={{ position: "absolute", left: `${pct}%`, [below ? "top" : "bottom"]: 0, height: "100%", pointerEvents: "none" }}>
      <span style={{ position: "absolute", left: -1, width: 2, background: color, [below ? "top" : "bottom"]: 0, height: 14 }} />
      <span style={{
        position: "absolute", [below ? "top" : "bottom"]: 15, transform: `translateX(${shift})`, whiteSpace: "nowrap",
        fontFamily: T.display, fontWeight: 800, fontSize: 20, letterSpacing: "0.05em", color,
      }}>
        {label} <span style={{ fontVariantNumeric: "tabular-nums" }}>{value}</span>
      </span>
    </div>
  );
}

export default function FloorCeiling({ block }) {
  const views = (block.views || []).filter((v) => v && v.label);
  const [pick, setPick] = useState(Math.min(Number(block.start) || 0, Math.max(0, views.length - 1)));
  const [own, setOwn] = useState({ hard: 7, soft: 5 });
  const custom = pick === views.length;
  const view = custom ? { ...own, note: "" } : views[pick] || { hard: 0, soft: 0 };
  const hard = clamp(view.hard);
  const soft = clamp(view.soft);
  const floor = hard + soft;
  const grow = MAX - soft;
  const ceiling = hard + MAX;
  const out = MAX - hard;
  const segColor = (i) => (i < hard ? HARD : i < floor ? SOFT : i < ceiling ? GROW : NONE);

  return (
    <div style={{ border: `1px solid ${T.line}`, borderRadius: T.radius, background: T.surface, boxShadow: T.shadow, padding: "22px 22px 20px", margin: "12px 0 32px" }}>
      <style>{CSS}</style>
      {block.title && <div style={{ fontFamily: T.display, fontSize: 19, fontWeight: 700, color: T.ink, letterSpacing: "-0.01em", marginBottom: 14 }}>{block.title}</div>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 26 }}>
        {[...views.map((v) => v.label), "Build your own"].map((l, i) => {
          const on = i === pick;
          return (
            <button key={i} type="button" className="wufc-chip" onClick={() => setPick(i)} style={{
              padding: "8px 14px", borderRadius: 999, fontSize: 14, fontWeight: 600, fontFamily: T.sans, cursor: "pointer",
              border: `1.5px solid ${on ? T.ink : T.line}`, background: on ? T.ink : "#fff", color: on ? "#fff" : T.text,
            }}>{l}</button>
          );
        })}
      </div>

      {/* The bar: Floor marked above, Ceiling below. */}
      <div style={{ position: "relative", height: 46 }}>
        <Marker at={ceiling} label="CEILING" value={ceiling} color={GROW} />
      </div>
      <div role="img" aria-label={`Hard spots ${hard}, soft spots ${soft}: floor ${floor} of 20, ceiling ${ceiling} of 20`} style={{ display: "grid", gridTemplateColumns: "repeat(20, 1fr)", gap: 3 }}>
        {Array.from({ length: 20 }, (_, i) => (
          <span key={i} className="wufc-seg" style={{ height: 40, borderRadius: 4, background: segColor(i) }} />
        ))}
      </div>
      <div style={{ position: "relative", height: 46 }}>
        <Marker at={floor} label="FLOOR" value={floor} color={T.ink} below />
      </div>

      {/* The breakdown */}
      <div className="wufc-legend" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "auto auto", gridAutoFlow: "column", gap: "10px 28px", marginTop: 14 }}>
        <Legend color={HARD} name="Hard spots" sub="Athletic traits" value={hard} />
        <Legend color={SOFT} name="Soft spots" sub="Technique & feel" value={soft} />
        <Legend color={GROW} name="Room to improve" sub="10 − soft spots" value={grow} />
        <Legend color={NONE} name="Out of reach" sub="Limited by athletic ability" value={out} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 18 }}>
        <Total name="Floor" sub="Hard + soft spots" value={floor} />
        <Total name="Ceiling" sub="Hard spots + 10" value={ceiling} color={GROW} />
      </div>

      {custom ? (
        <div style={{ display: "grid", gap: 14, marginTop: 18 }}>
          <Slider color={HARD} label="Hard spots" value={own.hard} onChange={(v) => setOwn((o) => ({ ...o, hard: v }))} />
          <Slider color={SOFT} label="Soft spots" value={own.soft} onChange={(v) => setOwn((o) => ({ ...o, soft: v }))} />
        </div>
      ) : view.note ? (
        <p style={{ margin: "18px 0 0", fontSize: 17.5, lineHeight: 1.65, color: T.text }}>{view.note}</p>
      ) : null}

      {block.caption && <div style={{ fontSize: 13.5, color: T.muted, marginTop: 18, lineHeight: 1.5 }}>{block.caption}</div>}
    </div>
  );
}

function Legend({ color, name, sub, value }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span style={{ width: 14, height: 14, borderRadius: 4, background: color, flexShrink: 0, boxShadow: color === NONE ? `inset 0 0 0 1px ${T.lineStrong}` : "none" }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14.5, fontWeight: 600, color: T.ink }}>{name}</span>
        <span style={{ display: "block", fontSize: 12.5, color: T.muted }}>{sub}</span>
      </span>
      <span style={{ fontFamily: T.display, fontSize: 20, fontWeight: 800, color: T.ink, fontVariantNumeric: "tabular-nums" }}>{value}<span style={{ fontSize: 12.5, color: T.faint, fontWeight: 700 }}>/10</span></span>
    </div>
  );
}

function Total({ name, sub, value, color = T.ink }) {
  return (
    <div style={{ borderRadius: 12, background: "#f8fafc", border: `1px solid ${T.line}`, padding: "12px 14px", display: "flex", alignItems: "center", gap: 10 }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14.5, fontWeight: 700, color }}>{name}</span>
        <span style={{ display: "block", fontSize: 12.5, color: T.muted }}>{sub}</span>
      </span>
      <span style={{ fontFamily: T.display, fontSize: 28, fontWeight: 800, color, fontVariantNumeric: "tabular-nums" }}>{value}<span style={{ fontSize: 15, color: T.faint, fontWeight: 700 }}>/20</span></span>
    </div>
  );
}

function Slider({ color, label, value, onChange }) {
  return (
    <label style={{ display: "block", fontSize: 13.5, fontWeight: 600, color: T.ink, "--c": color }}>
      <span style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>{label}<span style={{ color: T.muted, fontVariantNumeric: "tabular-nums" }}>{value}</span></span>
      <input className="wufc-range" type="range" min={0} max={MAX} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
