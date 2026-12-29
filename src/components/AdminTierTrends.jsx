// src/components/AdminTierTrends.jsx
//
// Admin → Users: how many accounts were Stars, Active, Inactive and Dogs
// each day (utils/userTiers.js), as lines on one scale. A tier's chip shows
// its count, its change over the days shown, and turns its line off or on —
// the scale fits the lines left, so hiding Inactive and Dogs brings Stars
// and Active up close. Hover (or arrow keys) reads a day.
// series: [{ day, star, active, inactive, dog }], oldest first.
import { useLayoutEffect, useRef, useState } from "react";
import { TIERS } from "../utils/userTiers";

const RANGES = [[30, "30 days"], [90, "90 days"], [365, "1 year"]];
const H = 280;
const M = { top: 14, right: 92, bottom: 28, left: 40 };
const INK = "#33415a";
const MUTED = "#7a8597";
const fmtDay = (d, long) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(long ? { weekday: "short", year: "numeric" } : {}), timeZone: "UTC" });
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const pill = (on) => ({ border: "1px solid #d5dce6", borderRadius: 999, padding: "4px 12px", fontSize: 11, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", background: on ? "#0055a5" : "#fff", color: on ? "#fff" : INK });

// Round gridline values from 0 to at least max.
function ticksTo(max) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((s) => max / s <= 5) || Math.ceil(max / 5);
  const top = Math.max(step, Math.ceil(max / step) * step);
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

// Labels at the lines' ends, pushed apart so none overlap.
function spread(labels, gap, lo, hi) {
  const l = [...labels].sort((a, b) => a.y - b.y);
  l.forEach((x, i) => { x.y = Math.max(x.y, i ? l[i - 1].y + gap : lo); });
  for (let i = l.length - 1; i >= 0; i--) l[i].y = Math.min(l[i].y, i === l.length - 1 ? hi : l[i + 1].y - gap);
  return l;
}

export default function AdminTierTrends({ series, range, setRange }) {
  const box = useRef(null);
  const [width, setWidth] = useState(800);
  const [off, setOff] = useState({}); // tier id → hidden
  const [at, setAt] = useState(null); // the day read, by index
  const [table, setTable] = useState(false);

  // The chart is as wide as its box: measured before it's painted, then followed.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => setWidth(Math.max(280, el.clientWidth || 800));
    fit();
    window.addEventListener("resize", fit);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    ro?.observe(el);
    return () => { window.removeEventListener("resize", fit); ro?.disconnect(); };
  }, []);

  const n = series.length;
  if (!n) return null;
  const first = series[0];
  const last = series[n - 1];
  const shown = TIERS.filter((t) => !off[t.id]);
  const ticks = ticksTo(Math.max(1, ...series.flatMap((d) => shown.map((t) => d[t.id] || 0))));
  const top = ticks[ticks.length - 1];
  const pw = width - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const x = (i) => M.left + (n === 1 ? pw / 2 : (i / (n - 1)) * pw);
  const y = (v) => M.top + ph - (v / top) * ph;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 90))));
  const hover = at == null ? null : series[Math.min(at, n - 1)];
  const hx = hover ? x(Math.min(at, n - 1)) : 0;
  const ends = spread(shown.map((t) => ({ t, y: y(last[t.id]) })), 15, M.top + 4, M.top + ph);

  const read = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - M.left) / pw) * (n - 1)))));
  };
  const onKey = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    setAt((c) => Math.max(0, Math.min(n - 1, (c ?? n - 1) + step)));
  };

  return (
    <div style={{ border: "1px solid #d5dce6", borderRadius: 10, background: "#fff", padding: "12px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 900, color: "#13233f", marginRight: "auto" }}>
          Users over time
          <span style={{ fontWeight: 700, color: MUTED, marginLeft: 8, fontSize: 11 }}>{fmtDay(first.day)} – {fmtDay(last.day)}</span>
        </div>
        {RANGES.map(([d, l]) => <button key={d} type="button" aria-pressed={range === d} onClick={() => { setAt(null); setRange(d); }} style={pill(range === d)}>{l}</button>)}
        <button type="button" aria-pressed={table} onClick={() => setTable((v) => !v)} style={pill(table)}>Table</button>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        {TIERS.map((t) => (
          <button key={t.id} type="button" aria-pressed={!off[t.id]} title={off[t.id] ? `Show ${t.label}` : `Hide ${t.label}`}
            onClick={() => setOff((o) => ({ ...o, [t.id]: !o[t.id] }))}
            style={{ display: "inline-flex", alignItems: "center", gap: 7, border: "1px solid #d5dce6", borderRadius: 8, padding: "5px 10px", background: "#fff", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 800, color: INK, opacity: off[t.id] ? 0.45 : 1 }}>
            <span style={{ width: 14, height: 3, borderRadius: 2, background: t.color }} />
            <span style={{ textDecoration: off[t.id] ? "line-through" : "none" }}>{t.label}</span>
            <b style={{ fontWeight: 900, color: "#13233f" }}>{last[t.id]}</b>
            <span style={{ color: MUTED, fontWeight: 700 }}>{signed(last[t.id] - first[t.id])}</span>
          </button>
        ))}
      </div>

      <div ref={box} style={{ position: "relative" }}>
        <svg width={width} height={H} role="img" tabIndex={0} onKeyDown={onKey} onPointerMove={read} onPointerDown={read} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          aria-label={`Users in each tier by day, ${fmtDay(first.day)} to ${fmtDay(last.day)}. ${TIERS.map((t) => `${t.label}: ${first[t.id]} to ${last[t.id]}`).join(". ")}.`}
          style={{ display: "block", touchAction: "pan-y", maxWidth: "100%" }}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={M.left + pw} y1={y(v)} y2={y(v)} stroke={v ? "#edf0f4" : "#c3ccd8"} />
              <text x={M.left - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fontWeight="700" fill={MUTED}>{v}</text>
            </g>
          ))}
          {series.map((d, i) => ((n - 1 - i) % every === 0 ? (
            <text key={d.day} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fontWeight="700" fill={MUTED}>{fmtDay(d.day)}</text>
          ) : null))}
          {hover && <line x1={hx} x2={hx} y1={M.top} y2={M.top + ph} stroke="#9aa6b8" />}
          {shown.map((t) => (
            <g key={t.id}>
              <path d={series.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d[t.id]).toFixed(1)}`).join("")} fill="none" stroke={t.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={hover ? hx : x(n - 1)} cy={y((hover || last)[t.id])} r="4.5" fill={t.color} stroke="#fff" strokeWidth="2" />
            </g>
          ))}
          {ends.map(({ t, y: ly }) => <text key={t.id} x={M.left + pw + 10} y={ly + 4} fontSize="11.5" fontWeight="900" fill={INK}>{t.label} {last[t.id]}</text>)}
        </svg>
        {hover && (
          <div style={{ position: "absolute", top: 8, left: hx > width / 2 ? undefined : hx + 12, right: hx > width / 2 ? width - hx + 12 : undefined, pointerEvents: "none", background: "#fff", border: "1px solid #d5dce6", borderRadius: 8, boxShadow: "0 4px 14px rgba(19,35,63,0.14)", padding: "8px 10px", fontSize: 12, fontWeight: 700, color: INK, whiteSpace: "nowrap" }}>
            <div style={{ fontWeight: 900, color: "#13233f", marginBottom: 4 }}>{fmtDay(hover.day, true)}</div>
            {shown.map((t) => (
              <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <span style={{ width: 12, height: 3, borderRadius: 2, background: t.color }} />{t.label}
                <b style={{ marginLeft: "auto", paddingLeft: 14, fontWeight: 900 }}>{hover[t.id]}</b>
              </div>
            ))}
          </div>
        )}
      </div>

      {table && (
        <div style={{ maxHeight: 260, overflow: "auto", marginTop: 8, borderTop: "1px solid #edf0f4" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, fontWeight: 700, color: INK }}>
            <thead><tr>{["Day", ...TIERS.map((t) => t.label), "Total"].map((h, i) => <th key={h} style={{ position: "sticky", top: 0, background: "#fff", textAlign: i ? "right" : "left", padding: "6px 8px", fontWeight: 900 }}>{h}</th>)}</tr></thead>
            <tbody>{[...series].reverse().map((d) => (
              <tr key={d.day} style={{ borderTop: "1px solid #f0f2f6" }}>
                <td style={{ padding: "4px 8px" }}>{fmtDay(d.day, true)}</td>
                {TIERS.map((t) => <td key={t.id} style={{ padding: "4px 8px", textAlign: "right" }}>{d[t.id]}</td>)}
                <td style={{ padding: "4px 8px", textAlign: "right" }}>{TIERS.reduce((a, t) => a + d[t.id], 0)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
