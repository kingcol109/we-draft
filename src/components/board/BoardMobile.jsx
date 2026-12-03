// src/components/board/BoardMobile.jsx
//
// The phone-first community board (/community/:year(/:pos) on phones, opt-in
// with ?mobile=new — utils/mobileV2.js), the same treatment the player page
// got (components/player/PlayerMobileLayout.jsx). Design over density: the
// desktop columns (height, weight, the MY/COMM headers) are traded for big
// readable rows. Laid out for a thumb:
//
//   BoardHero        full-bleed site-blue poster: the board's name, player
//                    count, the draft years as chips
//   BoardToolbar     sticky under the navbar: position chips (one scrolling
//                    row), then search + Sort + Filters
//   BoardRow         one player per full-width row: class rank, school logo, name, position · school,
//                    community grade + my grade (tap + to add)
//   BoardFilterSheet bottom sheet: sort, school, grades, board links, reset
//
// Every piece is presentational — CommunityBoard.js owns the state.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { gradeDisplay } from "../boardKit";
import { MobileSheet } from "../player/PlayerMobileLayout";

const BLUE = "#0055a5";
const NAVY = "#003a75";
const GOLD = "#f6a21d";
const NAV_H = 66; // the fixed navbar on phones
const INK = "#0f1b2d";
const MUTED = "#5b6b84";

// ── Hero ──
export function BoardHero({ kicker, title, accent, sub, years, year, yearHref }) {
  return (
    <div style={{ position: "relative", overflow: "hidden", margin: "-4px -10px 0", padding: "18px 16px 14px",
      background: `radial-gradient(circle 240px at 88% 0%, ${GOLD}55, transparent 100%), linear-gradient(160deg, ${BLUE} 0%, ${NAVY} 100%)` }}>
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none",
        background: "repeating-linear-gradient(115deg, rgba(255,255,255,0.05) 0px, rgba(255,255,255,0.05) 2px, transparent 2px, transparent 28px)" }} />
      <div style={{ position: "relative" }}>
        <div style={{ color: GOLD, fontWeight: 900, fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase" }}>{kicker}</div>
        <h1 style={{ margin: "4px 0 0", color: "#fff", fontWeight: 900, textTransform: "uppercase", lineHeight: 1, fontSize: "clamp(26px, 8.6vw, 36px)", letterSpacing: "0.01em" }}>
          {title} <span style={{ color: GOLD }}>{accent}</span>
        </h1>
        {sub && <div style={{ marginTop: 6, color: "rgba(255,255,255,0.82)", fontWeight: 800, fontSize: 12.5, letterSpacing: "0.03em" }}>{sub}</div>}
        {years.length > 1 && (
          <div className="wdbm-scroll" style={{ display: "flex", gap: 6, marginTop: 12, overflowX: "auto", scrollbarWidth: "none" }}>
            {years.map(([y, label]) => {
              const on = y === year;
              return (
                <Link key={y} to={yearHref(y)} aria-current={on ? "page" : undefined} style={{
                  flexShrink: 0, padding: "6px 14px", borderRadius: 999, fontWeight: 900, fontSize: 12.5, letterSpacing: "0.04em", textDecoration: "none",
                  background: on ? "#fff" : "rgba(255,255,255,0.12)", color: on ? BLUE : "#fff", border: `1.5px solid ${on ? "#fff" : "rgba(255,255,255,0.3)"}`,
                }}>{label}</Link>
              );
            })}
          </div>
        )}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, background: GOLD }} />
    </div>
  );
}

// ── Sticky toolbar ──
const chip = (on) => ({
  flexShrink: 0, padding: "7px 13px", borderRadius: 999, fontWeight: 900, fontSize: 12.5, letterSpacing: "0.04em", textDecoration: "none",
  cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
  background: on ? BLUE : "#fff", color: on ? "#fff" : "#33415a", border: `1.5px solid ${on ? BLUE : "#d9e0ea"}`,
  boxShadow: on ? "0 3px 10px rgba(0,85,165,0.25)" : "none",
});
export function BoardToolbar({ positions, selected, onPosition, posHref, subChips, search, onSearch, sortLabel, onSort, filterCount, onFilters }) {
  const iconBtn = (on) => ({
    flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 6, height: 40, padding: "0 12px", borderRadius: 12, cursor: "pointer",
    fontFamily: "inherit", fontWeight: 900, fontSize: 12, letterSpacing: "0.04em", textTransform: "uppercase",
    background: on ? BLUE : "#fff", color: on ? "#fff" : BLUE, border: `1.5px solid ${on ? BLUE : "#d9e0ea"}`,
  });
  return (
    <div style={{ position: "sticky", top: NAV_H, zIndex: 20, margin: "0 -10px", padding: "10px 10px 8px", background: "rgba(244,246,249,0.94)",
      backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", borderBottom: "1px solid #e3e8ef" }}>
      <style>{".wdbm-scroll::-webkit-scrollbar { display: none; }"}</style>
      <div className="wdbm-scroll" style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", margin: "0 -10px", padding: "0 10px 2px" }}>
        <button type="button" onClick={() => onPosition("")} aria-pressed={!selected} style={chip(!selected)}>All</button>
        {positions.map((pos) => (
          <Link key={pos} to={posHref(pos)} aria-pressed={selected === pos} style={chip(selected === pos)}
            onClick={(e) => { if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); onPosition(selected === pos ? "" : pos); }}>
            {pos}
          </Link>
        ))}
      </div>
      {subChips}
      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
        <label style={{ flex: 1, minWidth: 0, position: "relative", display: "flex", alignItems: "center" }}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8a97ab" strokeWidth="2.6" strokeLinecap="round" style={{ position: "absolute", left: 12 }}>
            <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
          </svg>
          <input type="search" value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search" aria-label="Search players"
            style={{ width: "100%", height: 40, boxSizing: "border-box", borderRadius: 12, border: "1.5px solid #d9e0ea", background: "#fff",
              padding: "0 12px 0 36px", fontSize: 16, fontWeight: 700, color: INK, outline: "none", fontFamily: "inherit" }} />
        </label>
        <button type="button" onClick={onSort} aria-label={`Sort: ${sortLabel}`} style={iconBtn(false)}>
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" /></svg>
          Sort
        </button>
        <button type="button" onClick={onFilters} aria-label={`Filters${filterCount ? ` (${filterCount} on)` : ""}`} style={iconBtn(filterCount > 0)}>
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
          {filterCount > 0 ? filterCount : "Filter"}
        </button>
      </div>
    </div>
  );
}

// Sub-position chips (OL → OT / IOL…), a smaller row under the positions.
export function BoardSubChips({ tabs, selected, onSelect }) {
  return (
    <div className="wdbm-scroll" style={{ display: "flex", gap: 5, overflowX: "auto", scrollbarWidth: "none", marginTop: 7 }}>
      {[["", "All"], ...tabs].map(([k, label]) => (
        <button key={k || "all"} type="button" onClick={() => onSelect(k)} aria-pressed={selected === k}
          style={{ ...chip(selected === k), padding: "5px 11px", fontSize: 11.5 }}>{label}</button>
      ))}
    </div>
  );
}

// ── Grades ──
// The community grade as a compact tile ("1st" + EARLY/MID/LATE or ROUND).
function GradeTile({ grade, size = 46 }) {
  const gd = gradeDisplay(grade);
  if (!gd) return <div style={{ width: size, height: size, borderRadius: 10, border: "2px dashed #d5dce6", display: "grid", placeItems: "center", color: "#b4bfcd", fontWeight: 900 }}>—</div>;
  const q = /First Round/.test(grade) ? grade.replace(" First Round", "").replace("Middle", "Mid").toUpperCase() : grade === "Watchlist" ? "LIST" : "RD";
  return (
    <div style={{ width: size, height: size, borderRadius: 10, background: gd.bg, boxShadow: `inset 0 0 0 2px ${gd.border}`, display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", color: "#fff", flexShrink: 0 }}>
      <span style={{ fontSize: size * 0.36, fontWeight: 900, lineHeight: 1, letterSpacing: "-0.02em" }}>{gd.short}</span>
      <span style={{ fontSize: 7.5, fontWeight: 900, letterSpacing: "0.08em", opacity: 0.9, marginTop: 2 }}>{q}</span>
    </div>
  );
}
// My grade: a small round chip — "+" (add to my board) until I grade him.
function MyGrade({ grade, onAdd, busy, name }) {
  const gd = grade !== undefined ? gradeDisplay(grade) : null;
  const base = { width: 34, height: 34, borderRadius: "50%", display: "grid", placeItems: "center", flexShrink: 0, fontWeight: 900, fontFamily: "inherit" };
  if (busy) return <div style={{ ...base, border: `2px solid ${BLUE}`, opacity: 0.35 }} />;
  if (gd) return <div title={`My grade: ${grade}`} style={{ ...base, background: gd.bg, color: "#fff", fontSize: 11.5 }}>{gd.short}</div>;
  if (grade !== undefined) return <div title="On my board" style={{ ...base, background: "#eef2f7", color: MUTED, fontSize: 13 }}>✓</div>;
  return (
    <button type="button" onClick={onAdd} aria-label={`Add ${name} to your board`}
      style={{ ...base, border: `2px solid ${BLUE}`, background: "#fff", color: BLUE, fontSize: 19, lineHeight: 1, cursor: "pointer", padding: 0 }}>+</button>
  );
}

// ── A player row ──
export function BoardRow({ p, href, rank, logo, myGrade, onAdd, adding, draft, showMy = true }) {
  const name = `${p.First || ""} ${p.Last || ""}`.trim();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", background: "#fff", borderBottom: "1px solid #eef1f5" }}>
      <Link to={href} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "inherit" }}>
        {/* Rank (or, for a drafted class, the pick) */}
        <div style={{ width: 38, flexShrink: 0, textAlign: "center" }}>
          {draft ? (
            <>
              <div style={{ fontSize: 9, fontWeight: 900, color: MUTED, letterSpacing: "0.06em" }}>RD {draft.round}</div>
              <div style={{ fontSize: 20, fontWeight: 900, color: INK, lineHeight: 1 }}>{draft.pick}</div>
            </>
          ) : (
            <>
              <div style={{ fontSize: rank >= 100 ? 17 : 21, fontWeight: 900, color: INK, lineHeight: 1, letterSpacing: "-0.02em" }}>{rank || "—"}</div>
            </>
          )}
        </div>
        <div style={{ width: 36, height: 36, flexShrink: 0, display: "grid", placeItems: "center" }}>
          {logo ? <img src={logo} alt="" loading="lazy" style={{ maxWidth: 36, maxHeight: 36, objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} /> : null}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 900, color: INK, lineHeight: 1.15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</div>
          <div style={{ marginTop: 3, fontSize: 12.5, fontWeight: 700, color: MUTED, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            <span style={{ color: BLUE, fontWeight: 900 }}>{p.Position || "—"}</span> · {p.School || "—"}
          </div>
        </div>
      </Link>
      {showMy && <MyGrade grade={myGrade} onAdd={onAdd} busy={adding} name={name} />}
      <GradeTile grade={p._commGrade} />
    </div>
  );
}

// ── Filters sheet ──
export function BoardFilterSheet({
  open, onClose, focus, sorts, sortValue, onSort, schools, selectedSchools, setSelectedSchools,
  myGrades, selectedMyGrades, setSelectedMyGrades, commGrades, selectedCommGrades, setSelectedCommGrades,
  extras, onReset, resultCount,
}) {
  const [schoolQ, setSchoolQ] = useState("");
  const toggle = (set, v) => set((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));
  const schoolList = useMemo(() => {
    const q = schoolQ.trim().toLowerCase();
    const hits = schools.filter((s) => !q || s.toLowerCase().includes(q));
    return [...selectedSchools.filter((s) => !hits.includes(s)), ...hits].slice(0, q ? 40 : 24);
  }, [schools, schoolQ, selectedSchools]);
  const head = (t) => <div style={{ padding: "14px 18px 8px", fontSize: 11, fontWeight: 900, color: MUTED, letterSpacing: "0.14em", textTransform: "uppercase" }}>{t}</div>;
  const wrap = { display: "flex", flexWrap: "wrap", gap: 6, padding: "0 18px" };
  const gradeChip = (g, on, onClick) => {
    const gd = gradeDisplay(g);
    return (
      <button key={g} type="button" onClick={onClick} aria-pressed={on} style={{ ...chip(on), padding: "6px 11px",
        ...(on && gd ? { background: gd.bg, borderColor: gd.bg, boxShadow: "none" } : {}) }}>{g.replace("Middle", "Mid")}</button>
    );
  };
  return (
    <MobileSheet open={open} onClose={onClose} title={focus === "sort" ? "Sort" : "Filters"} color={BLUE}>
      <div style={{ paddingBottom: 90 }}>
        {head("Sort by")}
        <div style={wrap}>
          {sorts.map((s) => <button key={s.value} type="button" onClick={() => { onSort(s.value); if (focus === "sort") onClose(); }} aria-pressed={sortValue === s.value} style={chip(sortValue === s.value)}>{s.label}</button>)}
        </div>
        {focus !== "sort" && (
          <>
            {head("Community grade")}
            <div style={wrap}>{commGrades.map((g) => gradeChip(g, selectedCommGrades.includes(g), () => toggle(setSelectedCommGrades, g)))}</div>
            {head("My grade")}
            <div style={wrap}>{myGrades.map((g) => gradeChip(g, selectedMyGrades.includes(g), () => toggle(setSelectedMyGrades, g)))}</div>
            {head(`School${selectedSchools.length ? ` (${selectedSchools.length})` : ""}`)}
            <div style={{ padding: "0 18px 8px" }}>
              <input type="search" value={schoolQ} onChange={(e) => setSchoolQ(e.target.value)} placeholder="Find a school" aria-label="Find a school"
                style={{ width: "100%", boxSizing: "border-box", height: 40, borderRadius: 12, border: "1.5px solid #d9e0ea", padding: "0 12px", fontSize: 16, fontWeight: 700, color: INK, outline: "none", fontFamily: "inherit" }} />
            </div>
            <div style={wrap}>{schoolList.map((s) => <button key={s} type="button" onClick={() => toggle(setSelectedSchools, s)} aria-pressed={selectedSchools.includes(s)} style={{ ...chip(selectedSchools.includes(s)), padding: "6px 11px" }}>{s}</button>)}</div>
            {extras && <>{head("More")}<div style={wrap}>{extras}</div></>}
          </>
        )}
      </div>
      {focus !== "sort" && (
        <div style={{ position: "sticky", bottom: 0, display: "flex", gap: 8, padding: "12px 18px", background: "#fff", borderTop: "1px solid #eef0f3" }}>
          <button type="button" onClick={onReset} style={{ flex: "0 0 auto", height: 46, padding: "0 18px", borderRadius: 14, border: "1.5px solid #d9e0ea", background: "#fff",
            color: MUTED, fontWeight: 900, fontSize: 13, letterSpacing: "0.04em", textTransform: "uppercase", cursor: "pointer", fontFamily: "inherit" }}>Reset</button>
          <button type="button" onClick={onClose} style={{ flex: 1, height: 46, borderRadius: 14, border: "none", background: BLUE, color: "#fff",
            fontWeight: 900, fontSize: 14, letterSpacing: "0.04em", textTransform: "uppercase", cursor: "pointer", fontFamily: "inherit" }}>
            Show {resultCount} player{resultCount === 1 ? "" : "s"}
          </button>
        </div>
      )}
    </MobileSheet>
  );
}

// A chip-styled link/button for the sheet's "More" row.
export const sheetChip = chip;
