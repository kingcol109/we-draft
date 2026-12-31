// src/components/events/EventsHeader.jsx
//
// The top of every /events page, so the calendar and each event read as one
// group (user, 2026-12-31) in the site's own look (the boards' pills, the
// /portal pages' slim header):
//   EventsNav   — every page in the group, the current one marked
//   EventHero   — the slim header: logo, name, dates, a countdown
//   EventTabs   — one event's own tabs
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { eventPath } from "../../utils/events";
import { HERO_H } from "../../utils/portalWindow";
import { GENERIC_PRO_DAY } from "../../utils/proDayIcon";
import { BLUE, NAVY, GOLD, BODY_FONT, WEEKDAYS, MON, DAY_MS, ProDayBadge, startOfToday, useNow } from "./EventKit";

const LINE = "#e3e8ef";
export const FONT = "'Arial Black', Arial, sans-serif";

// An event in the site's colors (its own stay in EVENT_PAGES, for its teams).
export const siteColors = (ev) => ev && { ...ev, color: BLUE, dark: NAVY, accent: "#1d6fc0" };

// The boards' pill: outlined, gold when picked.
export const pillStyle = (on, isMobile) => ({
  flexShrink: 0, display: "inline-flex", alignItems: "center", padding: isMobile ? "7px 12px" : "7px 14px", borderRadius: 999, whiteSpace: "nowrap",
  background: on ? GOLD : "#fff", border: `1px solid ${on ? GOLD : LINE}`, color: on ? "#fff" : BLUE,
  fontFamily: "inherit", fontSize: isMobile ? 12 : 13, fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase", textDecoration: "none",
});

// In season order; the portal has its own pages.
const PAGES = [
  ["calendar", "Calendar", "/events"],
  ["declarations", "Declarations", eventPath("declarations")],
  ["senior-bowl", "Senior Bowl", eventPath("senior-bowl")],
  ["east-west-bowl", "East-West", eventPath("east-west-bowl")],
  ["combine", "Combine", eventPath("combine")],
  ["pro-days", "Pro Days", eventPath("pro-days")],
  ["portal", "Transfer Portal", "/portal"],
];

export function EventsNav({ current, isMobile, bottom = false }) {
  const row = useRef(null);
  // Phones: the row scrolls sideways; start with the current page in view.
  useEffect(() => {
    const el = row.current, on = el?.querySelector("[aria-current]");
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [current, isMobile]);
  return (
    <nav aria-label={bottom ? "More draft events" : "Draft events"} style={{ margin: bottom ? "34px 0 0" : `0 0 ${isMobile ? 10 : 14}px` }}>
      {!bottom && <style>{"body:has(.wd-events) { background: #f4f6f9; }"}</style>}
      <div ref={row} style={{
        position: "relative", display: "flex", gap: 6, justifyContent: isMobile ? "flex-start" : "center", flexWrap: isMobile ? "nowrap" : "wrap",
        ...(isMobile ? { overflowX: "auto", scrollbarWidth: "none", margin: "0 -10px", padding: "0 10px" } : {}),
      }}>
        {PAGES.map(([key, label, to]) => (
          <Link key={key} to={to} aria-current={key === current ? "page" : undefined} style={pillStyle(key === current, isMobile)}>{label}</Link>
        ))}
      </div>
    </nav>
  );
}

// title's last word is gold, as on the boards. start / end: the event's days.
export function EventHero({ ev, year, title, sub, line, start, end, startLabel, isMobile, titleAs: Tag = "h1" }) {
  const words = title.split(" ");
  const last = words.pop();
  const logo = isMobile ? 54 : 80;
  return (
    <div style={{
      position: "relative", overflow: "hidden", boxSizing: "border-box", minHeight: isMobile ? HERO_H.phone : HERO_H.desktop, display: "flex", alignItems: "center", gap: isMobile ? 12 : 18,
      borderRadius: 14, border: `2px solid ${GOLD}`, marginBottom: isMobile ? 10 : 14, padding: isMobile ? "10px 12px" : "8px 22px",
      background: `linear-gradient(120deg, ${NAVY} 0%, ${BLUE} 100%)`, boxShadow: "0 10px 28px rgba(0,0,0,0.22)",
    }}>
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "repeating-linear-gradient(115deg, rgba(255,255,255,0.05) 0px, rgba(255,255,255,0.05) 2px, transparent 2px, transparent 40px)" }} />
      <div style={{ position: "relative", width: logo, height: logo, flexShrink: 0, display: "grid", placeItems: "center", filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.45))" }}>
        {ev.logo ? <img src={ev.logo} alt={`${ev.name} logo`} style={{ width: logo, height: logo, objectFit: "contain" }} /> : <ProDayBadge badge={GENERIC_PRO_DAY} id="hero" size={logo} year={year} />}
      </div>
      <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
        <Tag style={{ margin: 0, fontSize: isMobile ? 18 : 30, fontWeight: 900, color: "#fff", lineHeight: 1.05, letterSpacing: "0.02em", textTransform: "uppercase", textShadow: "0 2px 8px rgba(0,0,0,0.4)" }}>
          {words.join(" ")} <span style={{ color: GOLD }}>{last}</span>
        </Tag>
        <div style={{ marginTop: 3, fontSize: isMobile ? 12 : 15, fontWeight: 900, color: "rgba(255,255,255,0.95)", lineHeight: 1.25 }}>{sub}</div>
        {line && <div style={{ marginTop: 3, fontSize: isMobile ? 11 : 12, fontWeight: 700, color: "rgba(255,255,255,0.85)", fontFamily: BODY_FONT }}>{line}</div>}
      </div>
      {start && <HeroClock start={start} end={end || start} label={startLabel} isMobile={isMobile} />}
    </div>
  );
}

// Its own ticking clock, so the page around it doesn't re-render every second.
function HeroClock({ start, end, label, isMobile }) {
  const now = useNow();
  const over = startOfToday() > end;
  const live = !over && now >= start;
  const ms = Math.max(0, start - now);
  const days = Math.floor(ms / DAY_MS);
  const box = (k, n) => (
    <div key={k} style={{ minWidth: isMobile ? 50 : 46, textAlign: "center", background: "rgba(0,0,0,0.28)", borderRadius: 8, padding: "6px 4px" }}>
      <div style={{ color: "#fff", fontSize: isMobile ? 22 : 20, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{n}</div>
      <div style={{ color: "rgba(255,255,255,0.75)", fontSize: 10, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", marginTop: 3 }}>{k}</div>
    </div>
  );
  const pad = (n) => String(n).padStart(2, "0");
  const head = over ? "Completed" : live ? "Happening now" : label || `Starts ${WEEKDAYS[start.getDay()]}, ${MON(start)} ${start.getDate()}`;
  // Phones: the days alone (the hours on the last day).
  const tiles = isMobile ? [days ? box(days === 1 ? "Day" : "Days", days) : box("Hrs", Math.floor(ms / 3600000))]
    : [box("Days", days), box("Hrs", pad(Math.floor((ms % DAY_MS) / 3600000))), box("Min", pad(Math.floor((ms % 3600000) / 60000))), box("Sec", pad(Math.floor((ms % 60000) / 1000)))];
  return (
    <div style={{ position: "relative", flexShrink: 0, maxWidth: isMobile ? 84 : "none", textAlign: "center" }}>
      {(!isMobile || over || live) && <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: GOLD, marginBottom: over || live ? 0 : 6 }}>{head}</div>}
      {!over && !live && <div style={{ display: "flex", gap: 5 }}>{tiles}</div>}
    </div>
  );
}

// tabs: [{ key, label, to, count? }] — the portal's segmented bar. Phones:
// equal cells across the screen, the count under its label.
export function EventTabs({ tabs, current, isMobile }) {
  return (
    <div style={{ display: "flex", justifyContent: "center", marginBottom: isMobile ? 14 : 18 }}>
      <div style={{
        boxSizing: "border-box", padding: 3, gap: 2, background: "#fff", border: `1px solid ${LINE}`, borderRadius: isMobile ? 14 : 999,
        ...(isMobile ? { display: "grid", width: "100%", gridTemplateColumns: tabs.map((t) => `minmax(max-content, ${t.label.length}fr)`).join(" ") } : { display: "inline-flex" }),
      }}>
        {tabs.map((t) => {
          const on = t.key === current;
          return (
            <Link key={t.key || "main"} to={t.to} aria-current={on ? "page" : undefined} style={{
              display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: "center", justifyContent: "center", gap: isMobile ? 0 : 6, lineHeight: 1.25, whiteSpace: "nowrap", textDecoration: "none",
              padding: isMobile ? "8px 3px" : "7px 18px", borderRadius: isMobile ? 11 : 999, background: on ? BLUE : "transparent", color: on ? "#fff" : BLUE,
              fontSize: isMobile ? 10.5 : 13, fontWeight: 900, letterSpacing: isMobile ? "0.01em" : "0.05em", textTransform: "uppercase",
            }}>{t.label}{t.count > 0 && <span style={{ fontSize: 11, opacity: 0.75 }}>{t.count}</span>}</Link>
          );
        })}
      </div>
    </div>
  );
}
