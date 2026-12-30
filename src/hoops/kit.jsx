// src/hoops/kit.jsx — We-Draft Hoops' shared look: We-Draft's blue with a
// basketball orange where football has gold.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GROUPS, GROUP_NAMES, GROUP_POSITIONS, ORANGE, TEAM, gradeLook, positionText, potentialColor } from "./lib/constants";

export const BLUE = "#0055a5";
export { ORANGE };
export const NAVY = "#0b2545";
export const HEAD = "'Arial Black', Arial, sans-serif";

export function useIsMobile(max = 767) {
  const [m, setM] = useState(() => window.innerWidth <= max);
  useEffect(() => {
    const on = () => setM(window.innerWidth <= max);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [max]);
  return m;
}

// White text sits on this: a light team color (Golden State's yellow) is
// darkened until it can carry it.
export function deep(hex, fallback = BLUE) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return fallback;
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  const lum = () => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  while (lum() > 0.42) { r *= 0.9; g *= 0.9; b *= 0.9; }
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

export const HoopsCss = () => (
  <style>{`
    body:has(.hp) { background: #f4f6f9; }
    .hp { --ink: #0f1b2d; --ink2: #33415a; --ink3: #5b6b84; --line: #e3e8ef; --soft: #f7f9fc; color: var(--ink); font-family: Arial, sans-serif; }
    .hp h1, .hp h2, .hp h3 { font-family: ${HEAD}; margin: 0; }
    .hp-card { background: #fff; border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
    .hp-cardhead { background: ${BLUE}; color: #fff; padding: 11px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; font: 900 14px ${HEAD}; letter-spacing: .08em; text-transform: uppercase; }
    .hp .hp-eyebrow { font: 900 12px ${HEAD}; letter-spacing: .14em; text-transform: uppercase; color: ${BLUE}; margin-bottom: 10px; }
    .hp-pill { border: 1px solid var(--line); background: #fff; color: ${BLUE}; border-radius: 999px; padding: 8px 16px; font: 800 13px Arial, sans-serif; cursor: pointer; white-space: nowrap; text-decoration: none; display: inline-block; }
    .hp-pill:hover { border-color: ${ORANGE}; }
    .hp-pill.on { background: ${ORANGE}; border-color: ${ORANGE}; color: #fff; }
    .hp-btn { border: 0; background: ${BLUE}; color: #fff; border-radius: 999px; padding: 10px 20px; font: 900 13px ${HEAD}; letter-spacing: .04em; cursor: pointer; text-decoration: none; display: inline-block; text-align: center; }
    .hp-btn.orange { background: ${ORANGE}; }
    .hp-btn.ghost { background: #fff; color: var(--ink2); box-shadow: inset 0 0 0 1px #ccd5e1; }
    .hp-btn.danger { background: #fff; color: #b3261e; box-shadow: inset 0 0 0 1px #e6b8b5; }
    .hp-btn:disabled { opacity: .5; cursor: default; }
    .hp-input { width: 100%; box-sizing: border-box; border: 1px solid #cfd8e4; border-radius: 10px; padding: 9px 12px; font: 600 14px Arial, sans-serif; color: var(--ink); background: #fff; }
    .hp-input:focus, .hp button:focus-visible, .hp a:focus-visible { outline: 3px solid rgba(255,126,0,.35); outline-offset: 1px; }
    .hp-label { display: block; font: 800 12px Arial, sans-serif; color: var(--ink3); margin-bottom: 5px; }
    .hp-row { border-bottom: 1px solid #eef1f5; } .hp-row:last-child { border-bottom: 0; }
    .hp a.hp-name { color: ${BLUE}; text-decoration: none; font-family: ${HEAD}; font-weight: 900; } .hp a.hp-name:hover { text-decoration: underline; }
    .wd-navbar-wrap { transition: transform .25s ease; } html.wd-nav-tucked .wd-navbar-wrap { transform: translateY(-100%); }
    .hp-scroll { overflow-x: auto; scrollbar-width: none; } .hp-scroll::-webkit-scrollbar { display: none; }
  `}</style>
);

export const Page = ({ children, max = 1180 }) => <div style={{ maxWidth: max, margin: "0 auto", padding: "0 14px 60px" }}>{children}</div>;

export const Banner = ({ title, accent, sub, children }) => (
  <header style={{ background: `linear-gradient(115deg, #062a55 0%, ${BLUE} 75%, #1f74c8 100%)`, color: "#fff", borderRadius: 16, padding: "22px 24px", borderBottom: `4px solid ${ORANGE}`, marginBottom: 18 }}>
    <h1 style={{ fontSize: "clamp(22px, 4vw, 34px)", lineHeight: 1.1, textTransform: "uppercase" }}>{title} {accent && <span style={{ color: ORANGE }}>{accent}</span>}</h1>
    {sub && <p style={{ margin: "8px 0 0", fontSize: 14, color: "rgba(255,255,255,.85)", lineHeight: 1.5 }}>{sub}</p>}
    {children}
  </header>
);

export const Empty = ({ title, children }) => (
  <div style={{ padding: "44px 20px", textAlign: "center" }}>
    <div style={{ font: `900 17px ${HEAD}`, color: NAVY }}>{title}</div>
    <div style={{ marginTop: 8, fontSize: 14, color: "#5b6b84", lineHeight: 1.5 }}>{children}</div>
  </div>
);
export const Notice = ({ kind = "error", children }) => (children ? (
  <div role={kind === "error" ? "alert" : "status"} style={{ margin: "10px 0", padding: "10px 14px", borderRadius: 10, fontSize: 14, fontWeight: 700, background: kind === "error" ? "#fdeceb" : "#e8f5ec", color: kind === "error" ? "#a1221a" : "#1a6b34" }}>{children}</div>
) : null);

export function GradeBadge({ grade, size = "md" }) {
  const look = gradeLook(grade);
  const [w, h, big, small] = { sm: [54, 38, 12, 8], md: [68, 50, 15, 9], lg: [118, 82, 26, 12] }[size];
  if (!look) return <span style={{ display: "inline-flex", width: w, height: h, alignItems: "center", justifyContent: "center", borderRadius: 10, border: "1px solid #dde3ec", color: "#a3aebf", fontWeight: 900 }}>—</span>;
  return (
    <span title={grade} style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, width: w, height: h, borderRadius: 10, background: look.bg, color: look.fg || "#fff", flexShrink: 0, fontFamily: HEAD, fontWeight: 900, lineHeight: 1 }}>
      <span style={{ fontSize: big, whiteSpace: "nowrap" }}>{look.short}</span>
      <span style={{ fontSize: small, textTransform: "uppercase", letterSpacing: ".04em", whiteSpace: "nowrap" }}>{look.sub}</span>
    </span>
  );
}
export function PotentialBadge({ potential, size = "md" }) {
  const [w, h, f] = { sm: [36, 38, 15], md: [46, 50, 19], lg: [82, 82, 34] }[size];
  return potential
    ? <span title={`Potential ${potential}`} style={{ display: "inline-flex", width: w, height: h, alignItems: "center", justifyContent: "center", borderRadius: 10, border: `2px solid ${potentialColor(potential)}`, color: potentialColor(potential), background: "#fff", font: `900 ${f}px ${HEAD}`, flexShrink: 0, boxSizing: "border-box" }}>{potential}</span>
    : <span style={{ display: "inline-flex", width: w, height: h, alignItems: "center", justifyContent: "center", borderRadius: 10, border: "1px solid #dde3ec", color: "#a3aebf", fontWeight: 900, flexShrink: 0, boxSizing: "border-box" }}>—</span>;
}

export const PosTag = ({ p }) => <span style={{ display: "inline-block", minWidth: 44, textAlign: "center", background: "#eaf2fb", color: BLUE, borderRadius: 6, padding: "6px 8px", font: `900 12px ${HEAD}`, whiteSpace: "nowrap" }}>{positionText(p)}</span>;
export function SchoolLogo({ p, size = 32, dark = false }) {
  const src = (dark && p?.SchoolLogoDark) || p?.SchoolLogo;
  return src ? <img src={src} alt={p.School || ""} title={p.School || ""} width={size} height={size} loading="lazy" style={{ objectFit: "contain", width: size, height: size, flexShrink: 0 }} /> : <span style={{ width: size, height: size, flexShrink: 0, display: "inline-block" }} />;
}
export function TeamLogo({ abbr, size = 36, dark = false }) {
  const t = TEAM[abbr];
  return t ? <img src={dark ? t.logoDark : t.logo} alt={t.full} title={t.full} width={size} height={size} loading="lazy" style={{ objectFit: "contain", width: size, height: size, flexShrink: 0 }} /> : null;
}
export function Headshot({ p, size = 72, bg = "#e9eef5" }) {
  const [bad, setBad] = useState(null);
  const ok = p?.Headshot && bad !== p.Headshot;
  return (
    <span style={{ width: size, height: size, borderRadius: "50%", overflow: "hidden", background: bg, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      {ok ? <img src={p.Headshot} alt="" onError={() => setBad(p.Headshot)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
        : <span style={{ font: `900 ${size * 0.34}px ${HEAD}`, color: "#7b8aa1" }}>{`${p?.First?.[0] || ""}${p?.Last?.[0] || ""}`}</span>}
    </span>
  );
}
export const PlayerLink = ({ p, children, style }) => <Link className="hp-name" to={`/hoops/player/${p.Slug}`} style={style}>{children || `${p.First} ${p.Last}`}</Link>;

// Guards / Forwards / Centers, then the open group's own positions.
export function PositionFilter({ value, onChange }) {
  const group = GROUPS.find((g) => g === value || GROUP_POSITIONS[g].includes(value)) || "";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
      <div role="group" aria-label="Position group" style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <button type="button" className={`hp-pill${!value ? " on" : ""}`} aria-pressed={!value} onClick={() => onChange("")}>All</button>
        {GROUPS.map((g) => <button type="button" key={g} className={`hp-pill${group === g ? " on" : ""}`} aria-pressed={group === g} onClick={() => onChange(value === g ? "" : g)}>{GROUP_NAMES[g]}</button>)}
      </div>
      {group && GROUP_POSITIONS[group].length > 1 && (
        <div role="group" aria-label={`${GROUP_NAMES[group]} by position`} style={{ display: "flex", gap: 8 }}>
          {GROUP_POSITIONS[group].map((p) => <button type="button" key={p} className={`hp-pill${value === p ? " on" : ""}`} aria-pressed={value === p} style={{ padding: "5px 14px" }} onClick={() => onChange(value === p ? group : p)}>{p}</button>)}
        </div>
      )}
    </div>
  );
}

// A drag-to-order list: grab the handle, or type a number to jump there.
export function SortableList({ items, onOrder, render, label = "item" }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const ids = useMemo(() => items.map((x) => x.id), [items]);
  const moveTo = (from, to) => { const t = Math.max(0, Math.min(ids.length - 1, to)); if (t !== from) onOrder(arrayMove(ids, from, t)); };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => { if (over && active.id !== over.id) moveTo(ids.indexOf(active.id), ids.indexOf(over.id)); }}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {items.map((x, i) => <SortRow key={x.id} id={x.id} index={i} label={label} onMove={(to) => moveTo(i, to)}>{render(x, i)}</SortRow>)}
      </SortableContext>
    </DndContext>
  );
}
function SortRow({ id, index, onMove, label, children }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const [text, setText] = useState(null);
  const commit = () => { const n = parseInt(text, 10); setText(null); if (n > 0) onMove(n - 1); };
  return (
    <div ref={setNodeRef} className="hp-row" style={{ transform: CSS.Transform.toString(transform), transition, display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: isDragging ? "#fff4ec" : "#fff", position: "relative", zIndex: isDragging ? 2 : "auto" }}>
      <button type="button" {...attributes} {...listeners} aria-label={`Drag ${label} ${index + 1}`} style={{ border: 0, background: "none", cursor: "grab", touchAction: "none", color: "#8a97ab", fontSize: 18, padding: "6px 4px", lineHeight: 1 }}>⠿</button>
      <input className="hp-input" inputMode="numeric" aria-label={`Move ${label} ${index + 1} to`} value={text ?? index + 1} onFocus={(e) => { setText(String(index + 1)); e.target.select(); }} onChange={(e) => setText(e.target.value.replace(/\D/g, ""))}
        onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} style={{ width: 52, padding: "6px", textAlign: "center", fontWeight: 900 }} />
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}
