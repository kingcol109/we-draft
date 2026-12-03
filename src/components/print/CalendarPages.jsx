// src/components/print/CalendarPages.jsx
//
// The printed Draft Calendar's pages (utils/printCalendar.js has the
// geometry, page order and data): front cover, each month's feature page
// (one prospect, in his school's colors) and grid page (draft events, pro
// days and notes), and the back cover. Every page is 1080 × 840 px — 11 × 8.5
// in landscape plus a 0.125 in bleed — and fills its bleed with its own
// background. Guides (screen only): bleed tint, trim line, safe area, and
// the wire-o strip along the top.
import { useDisplayFont } from "./EvaluationPage";
import {
  CAL_BLEED, CAL_H, CAL_SAFE, CAL_TRIM_H, CAL_TRIM_W, CAL_W, MONTH_NAMES, WEEKDAYS, dayKey, monthWeeks,
} from "../../utils/printCalendar";

const DISPLAY = "'WD Bebas', 'Bebas Neue', Impact, 'Arial Narrow', sans-serif";
const BODY = "Arial, Helvetica, sans-serif";
const BLUE = "#0055a5";
const NAVY = "#0a1f3d";
const DEEP = "#040b18";
const GOLD = "#f6a21d";
const INK = "#0b1a2e";

const S = { // the safe box, in page px
  left: CAL_BLEED + CAL_SAFE.side,
  right: CAL_W - CAL_BLEED - CAL_SAFE.side,
  top: CAL_BLEED + CAL_SAFE.top,
  bottom: CAL_H - CAL_BLEED - CAL_SAFE.bottom,
};

// ── Shared ──────────────────────────────────────────────────────────────
function Page({ children, bg = "#fff", rotate = false, guides }) {
  return (
    <div className="wd-print-page" style={{ position: "relative", width: CAL_W, height: CAL_H, overflow: "hidden", background: bg, fontFamily: BODY }}>
      <div style={{ position: "absolute", inset: 0, transform: rotate ? "rotate(180deg)" : undefined }}>
        {children}
      </div>
      {guides && <Guides />}
    </div>
  );
}

function Guides() {
  const b = CAL_BLEED;
  return (
    <div className="wd-print-screen-only" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {/* bleed */}
      <div style={{ position: "absolute", inset: 0, boxShadow: `inset 0 0 0 ${b}px rgba(255,0,80,0.18)` }} />
      {/* trim */}
      <div style={{ position: "absolute", left: b, top: b, width: CAL_TRIM_W, height: CAL_TRIM_H, outline: "1px solid rgba(255,0,80,0.7)" }} />
      {/* wire-o strip */}
      <div style={{ position: "absolute", left: b, top: b, width: CAL_TRIM_W, height: CAL_SAFE.top, background: "repeating-linear-gradient(90deg, rgba(0,150,255,0.22) 0 10px, transparent 10px 22px)" }} />
      {/* safe area */}
      <div style={{ position: "absolute", left: S.left, top: S.top, width: S.right - S.left, height: S.bottom - S.top, outline: "1px dashed rgba(0,150,255,0.8)" }} />
    </div>
  );
}

function Wordmark({ color = "#fff", size = 22 }) {
  return (
    <span style={{ fontFamily: DISPLAY, fontSize: size, letterSpacing: "0.04em", color, lineHeight: 1 }}>
      WE-DRAFT<span style={{ color: GOLD }}>.</span>COM
    </span>
  );
}

const lum = (hex) => {
  const m = String(hex || "").replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return 0.3;
  const [r, g, bl] = m.slice(1).map((x) => parseInt(x, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
};
// A school color dark enough to carry white type; else We-Draft blue.
const deepColor = (c1, c2) => (lum(c1) < 0.45 ? c1 : lum(c2) < 0.45 ? c2 : BLUE);
// The other school color as an accent when it's bright and saturated
// (not white, gray or black); else We-Draft gold.
const sat = (hex) => {
  const m = String(hex || "").replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return 0;
  const v = m.slice(1).map((x) => parseInt(x, 16) / 255);
  const mx = Math.max(...v); const mn = Math.min(...v);
  return mx === 0 ? 0 : (mx - mn) / mx;
};
const accentColor = (c1, c2, base) => {
  const other = base === c1 ? c2 : c1;
  return other && lum(other) > 0.3 && sat(other) > 0.35 && other.toLowerCase() !== base.toLowerCase() ? other : GOLD;
};

// ── Front cover ─────────────────────────────────────────────────────────
export function CalendarCover({ cal, players, guides }) {
  useDisplayFont();
  return (
    <Page bg={DEEP} guides={guides}>
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(circle at 78% 20%, #0b3a78 0%, transparent 55%), radial-gradient(circle at 10% 100%, #102a52 0%, transparent 50%), ${DEEP}` }} />
      {/* yard lines */}
      <div style={{ position: "absolute", inset: 0, opacity: 0.08, background: "repeating-linear-gradient(90deg, #fff 0 2px, transparent 2px 90px)" }} />
      <div style={{ position: "absolute", left: S.left, top: S.top + 10, right: CAL_W - S.right }}>
        <Wordmark size={30} />
        <div style={{ fontFamily: DISPLAY, color: GOLD, fontSize: 250, lineHeight: 0.82, marginTop: 40, letterSpacing: "0.01em" }}>{cal.year}</div>
        <div style={{ fontFamily: DISPLAY, color: "#fff", fontSize: 100, lineHeight: 0.92, letterSpacing: "0.01em", maxWidth: 600 }}>{cal.title || "Draft Calendar"}</div>
        {cal.subtitle && <div style={{ color: "#b9c7dc", fontSize: 22, marginTop: 14, fontWeight: 700, maxWidth: 560 }}>{cal.subtitle}</div>}
      </div>
      {/* the twelve, in a 3 × 4 column of headshots down the right side */}
      <div style={{ position: "absolute", right: CAL_W - S.right, top: S.top + 4, display: "grid", gridTemplateColumns: "repeat(3, 108px)", gap: 10 }}>
        {cal.months.map((m, i) => {
          const p = players[m.playerId];
          const ok = p && p !== "loading" && p !== "error";
          const base = ok ? deepColor(p.color1, p.color2) : "#16325c";
          return (
            <div key={i} style={{ width: 108, height: 160, borderRadius: 12, overflow: "hidden", position: "relative", background: `linear-gradient(165deg, ${base}, ${DEEP} 120%)`, border: "1px solid rgba(255,255,255,0.12)" }}>
              <div style={{ position: "absolute", left: 8, top: 6, fontFamily: DISPLAY, fontSize: 18, color: "#fff", letterSpacing: "0.06em", zIndex: 1 }}>{MONTH_NAMES[i].slice(0, 3)}</div>
              {ok && p.headshot && <img src={p.headshot} alt="" crossOrigin="anonymous" style={{ position: "absolute", left: "50%", bottom: 24, transform: "translateX(-50%)", height: 112, objectFit: "contain" }} />}
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, background: "rgba(4,11,24,0.88)", color: GOLD, fontFamily: DISPLAY, fontSize: 16, textAlign: "center", padding: "4px 6px 3px", letterSpacing: "0.05em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {ok ? p.last : " "}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: S.left, bottom: CAL_H - S.bottom, color: "#8ea3c2", fontSize: 15, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>
        Draft events · Pro days · The class of {cal.year}
      </div>
    </Page>
  );
}

// ── Month feature (the top page when it hangs) ─────────────────────────
export function MonthFeature({ cal, month, player, guides }) {
  useDisplayFont();
  const m = cal.months[month] || {};
  const p = player && player !== "loading" && player !== "error" ? player : null;
  const base = p ? deepColor(p.color1, p.color2) : NAVY;
  const accent = p ? accentColor(p.color1, p.color2, base) : GOLD;
  const lastSize = p ? Math.min(170, Math.floor(560 / Math.max(4, p.last.length * 0.5))) : 120;
  const facts = p ? [
    p.position && ["Position", p.position],
    p.height && ["Height", p.height],
    p.weight && ["Weight", p.weight],
    p.hometown && ["Hometown", p.hometown],
  ].filter(Boolean) : [];
  return (
    <Page bg={base} rotate={cal.rotateFeatures} guides={guides}>
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(115deg, ${base} 0%, ${base} 45%, ${DEEP} 130%)` }} />
      {p?.logoDark && (
        <img src={p.logoDark} alt="" crossOrigin="anonymous" style={{ position: "absolute", right: -60, top: 40, width: 640, height: 640, objectFit: "contain", opacity: 0.12 }} />
      )}
      {/* month, big and quiet */}
      <div style={{ position: "absolute", left: S.left - 4, top: S.top - 6, fontFamily: DISPLAY, fontSize: 64, lineHeight: 1, color: "rgba(255,255,255,0.95)", letterSpacing: "0.03em" }}>
        {MONTH_NAMES[month]} <span style={{ color: accent }}>{cal.year}</span>
      </div>
      {p?.headshot && (
        <img src={p.headshot} alt="" crossOrigin="anonymous" style={{ position: "absolute", right: 40, bottom: 0, height: 640, maxWidth: 620, objectFit: "contain", objectPosition: "bottom", filter: "drop-shadow(0 20px 40px rgba(0,0,0,0.45))" }} />
      )}
      {p ? (
        <div style={{ position: "absolute", left: S.left, bottom: CAL_H - S.bottom + 34, width: 520, color: "#fff" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
            {p.logo && <img src={p.logo} alt="" crossOrigin="anonymous" style={{ width: 54, height: 54, objectFit: "contain", background: "#fff", borderRadius: 12, padding: 6 }} />}
            <div style={{ fontSize: 18, fontWeight: 900, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.85)" }}>
              {cal.year} Draft Prospect
              <div style={{ fontSize: 15, letterSpacing: "0.04em", color: accent, marginTop: 3 }}>{p.school}{p.jersey ? ` · #${p.jersey}` : ""}</div>
            </div>
          </div>
          <div style={{ fontFamily: DISPLAY, fontSize: 64, lineHeight: 0.9, letterSpacing: "0.02em" }}>{p.first}</div>
          <div style={{ fontFamily: DISPLAY, fontSize: lastSize, lineHeight: 0.86, letterSpacing: "0.01em", whiteSpace: "nowrap" }}>{p.last}</div>
          {(p.classRank || p.positionRank) && (
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              {p.classRank && <Badge accent={accent} big={`#${p.classRank}`} small="Overall" />}
              {p.positionRank && <Badge accent={accent} big={`#${p.positionRank}`} small={p.position || "Position"} />}
            </div>
          )}
          <div style={{ display: "flex", gap: 22, marginTop: 16, flexWrap: "wrap" }}>
            {facts.map(([k, v]) => (
              <div key={k}>
                <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.6)" }}>{k}</div>
                <div style={{ fontSize: 19, fontWeight: 700, marginTop: 2 }}>{v}</div>
              </div>
            ))}
          </div>
          {m.caption && <div style={{ marginTop: 16, fontSize: 17, lineHeight: 1.45, color: "rgba(255,255,255,0.9)", maxWidth: 500 }}>{m.caption}</div>}
        </div>
      ) : (
        <div style={{ position: "absolute", left: S.left, top: 330, color: "rgba(255,255,255,0.55)", fontSize: 22, fontWeight: 700 }}>
          {player === "loading" ? "Loading prospect…" : "No prospect picked for this month"}
        </div>
      )}
      <div style={{ position: "absolute", right: CAL_W - S.right, top: S.top + 6 }}><Wordmark size={24} /></div>
    </Page>
  );
}

function Badge({ big, small, accent }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 8, background: "rgba(0,0,0,0.28)", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 10, padding: "6px 12px 4px" }}>
      <span style={{ fontFamily: DISPLAY, fontSize: 34, lineHeight: 1, color: accent }}>{big}</span>
      <span style={{ fontSize: 12, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.8)" }}>{small}</span>
    </div>
  );
}

// ── Month grid (the bottom page) ───────────────────────────────────────
function MiniMonth({ year, month }) {
  const y = month < 0 ? year - 1 : month > 11 ? year + 1 : year;
  const mo = (month + 12) % 12;
  const weeks = monthWeeks(y, mo);
  return (
    <div style={{ width: 150 }}>
      <div style={{ fontFamily: DISPLAY, fontSize: 17, color: INK, letterSpacing: "0.05em", marginBottom: 3 }}>{MONTH_NAMES[mo]} {y}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", fontSize: 9, lineHeight: "12px", textAlign: "center", color: "#5a6778" }}>
        {WEEKDAYS.map((d) => <span key={d} style={{ fontWeight: 900, color: "#98a3b3" }}>{d[0]}</span>)}
        {weeks.flat().map((d, i) => <span key={i}>{d ? d.getDate() : ""}</span>)}
      </div>
    </div>
  );
}

export function MonthGrid({ cal, month, events, guides }) {
  useDisplayFont();
  const weeks = monthWeeks(cal.year, month);
  const headerH = 118;
  const gridTop = S.top + headerH;
  const footerH = 30;
  const gridH = S.bottom - footerH - gridTop;
  const colW = (S.right - S.left) / 7;
  const headRow = 24;
  const cellH = (gridH - headRow) / weeks.length;
  const maxItems = Math.max(1, Math.floor((cellH - 30) / 26));
  // Legend: each kind of item this month, once, in first-seen order.
  const legendMap = new Map();
  weeks.flat().forEach((d) => d && (events[dayKey(d)] || []).forEach((e) => {
    if (e.legend && !legendMap.has(e.legend)) legendMap.set(e.legend, e.color);
  }));
  const legend = [...legendMap.entries()].map(([l, c]) => [c, l]);
  return (
    <Page bg="#fff" guides={guides}>
      {/* header */}
      <div style={{ position: "absolute", left: S.left, top: S.top, right: CAL_W - S.right, height: headerH - 12, display: "flex", alignItems: "flex-end", gap: 24 }}>
        <div style={{ flex: 1, display: "flex", alignItems: "baseline", gap: 14 }}>
          <span style={{ fontFamily: DISPLAY, fontSize: 78, lineHeight: 0.85, color: INK, letterSpacing: "0.02em" }}>{MONTH_NAMES[month]}</span>
          <span style={{ fontFamily: DISPLAY, fontSize: 44, lineHeight: 0.85, color: GOLD }}>{cal.year}</span>
        </div>
        <div style={{ alignSelf: "flex-start", display: "flex", gap: 24 }}>
          <MiniMonth year={cal.year} month={month - 1} />
          <MiniMonth year={cal.year} month={month + 1} />
        </div>
      </div>
      {/* grid */}
      <div style={{ position: "absolute", left: S.left, top: gridTop, width: S.right - S.left, height: gridH, display: "grid", gridTemplateColumns: `repeat(7, ${colW}px)`, gridTemplateRows: `${headRow}px repeat(${weeks.length}, 1fr)`, border: `2px solid ${INK}`, borderRadius: 4, overflow: "hidden", boxSizing: "border-box" }}>
        {WEEKDAYS.map((d, i) => (
          <div key={d} style={{ background: INK, color: "#fff", fontSize: 12, fontWeight: 900, letterSpacing: "0.14em", textTransform: "uppercase", display: "grid", placeItems: "center", borderLeft: i ? "1px solid rgba(255,255,255,0.15)" : "none" }}>{d}</div>
        ))}
        {weeks.flat().map((d, i) => {
          const col = i % 7;
          const evs = d ? events[dayKey(d)] || [] : [];
          const draft = evs.some((e) => e.strong);
          const shown = evs.slice(0, evs.length > maxItems ? maxItems - 1 : maxItems);
          const extra = evs.length - shown.length;
          return (
            <div key={i} style={{
              position: "relative", borderTop: "1px solid #d7dde6", borderLeft: col ? "1px solid #d7dde6" : "none",
              background: !d ? "#f4f6f9" : draft ? "#fff6e5" : col === 0 || col === 6 ? "#fbfcfd" : "#fff", padding: "5px 6px", minWidth: 0, overflow: "hidden",
            }}>
              {d && <div style={{ fontFamily: DISPLAY, fontSize: 24, lineHeight: 1, color: draft ? "#a15c00" : INK }}>{d.getDate()}</div>}
              <div style={{ marginTop: 3, display: "grid", gap: 3 }}>
                {shown.map((e, j) => (
                  <div key={j} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10.5, lineHeight: 1.15, fontWeight: e.strong ? 900 : 700, color: INK, borderLeft: `3px solid ${e.color}`, paddingLeft: 4, minWidth: 0 }}>
                    {e.logo && <img src={e.logo} alt="" crossOrigin="anonymous" style={{ width: 14, height: 14, objectFit: "contain", flexShrink: 0 }} />}
                    <span style={{ overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", wordBreak: "break-word" }}>{e.label}</span>
                  </div>
                ))}
                {extra > 0 && <div style={{ fontSize: 9.5, fontWeight: 700, color: "#6b7686", paddingLeft: 7 }}>+{extra} more</div>}
              </div>
            </div>
          );
        })}
      </div>
      {/* footer */}
      <div style={{ position: "absolute", left: S.left, right: CAL_W - S.right, top: S.bottom - footerH + 8, display: "flex", alignItems: "center", gap: 16 }}>
        <div style={{ flex: 1, display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11, fontWeight: 700, color: "#4a5668" }}>
          {legend.map(([c, l]) => <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: c }} />{l}</span>)}
        </div>
        <Wordmark color={INK} size={20} />
      </div>
    </Page>
  );
}
// ── Back cover ──────────────────────────────────────────────────────────
export function CalendarBack({ cal, players, guides }) {
  useDisplayFont();
  return (
    <Page bg={DEEP} guides={guides}>
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(circle at 20% 0%, #0b3a78 0%, transparent 55%), ${DEEP}` }} />
      <div style={{ position: "absolute", left: S.left, top: S.top + 6, right: CAL_W - S.right, color: "#fff" }}>
        <div style={{ fontFamily: DISPLAY, fontSize: 54, lineHeight: 1, letterSpacing: "0.02em" }}>
          The <span style={{ color: GOLD }}>{cal.year}</span> Class, Month by Month
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gridAutoFlow: "column", gridTemplateRows: "repeat(6, auto)", columnGap: 40, marginTop: 26 }}>
          {cal.months.map((m, i) => {
            const p = players[m.playerId];
            const ok = p && p !== "loading" && p !== "error";
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 14, padding: "11px 0", borderTop: "1px solid rgba(255,255,255,0.12)" }}>
                <span style={{ fontFamily: DISPLAY, fontSize: 24, color: GOLD, width: 50, letterSpacing: "0.05em" }}>{MONTH_NAMES[i].slice(0, 3)}</span>
                {ok && p.logoDark && <img src={p.logoDark} alt="" crossOrigin="anonymous" style={{ width: 30, height: 30, objectFit: "contain" }} />}
                <span style={{ fontSize: 19, fontWeight: 900 }}>{ok ? `${p.first} ${p.last}` : "—"}</span>
                {ok && <span style={{ fontSize: 14, color: "#9fb1cc", fontWeight: 700 }}>{[p.position, p.school].filter(Boolean).join(" · ")}</span>}
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ position: "absolute", left: S.left, right: CAL_W - S.right, bottom: CAL_H - S.bottom, display: "flex", alignItems: "flex-end", gap: 20 }}>
        <div style={{ flex: 1, color: "#9fb1cc", fontSize: 15, lineHeight: 1.5, maxWidth: 560 }}>
          Rankings, evaluations, mock drafts and the full draft calendar — all year long at <span style={{ whiteSpace: "nowrap" }}>We-Draft.com</span>.
        </div>
        <Wordmark size={40} />
      </div>
    </Page>
  );
}

// One page by its descriptor (utils/printCalendar.js calendarPages).
export function CalendarPage({ page, cal, players, events, guides }) {
  if (page.kind === "cover") return <CalendarCover cal={cal} players={players} guides={guides} />;
  if (page.kind === "back") return <CalendarBack cal={cal} players={players} guides={guides} />;
  if (page.kind === "feature") return <MonthFeature cal={cal} month={page.month} player={players[cal.months[page.month]?.playerId]} guides={guides} />;
  return <MonthGrid cal={cal} month={page.month} events={events} guides={guides} />;
}
