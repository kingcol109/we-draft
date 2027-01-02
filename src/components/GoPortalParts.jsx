// src/components/GoPortalParts.jsx
//
// Shared by Admin → Go → Portal's Add a list, Interest and Inbox (and the
// desktop Manual Entries tab's Add a list): the sim's player pool with who's
// really in the portal, entries for saveMany, and a full-screen school picker
// made for thumbs.
import { useEffect, useMemo, useState } from "react";
import { loadPortalSim } from "../utils/portalSim/data";
import { fetchPortalBoard } from "../utils/portalData";
import { poolBase } from "../utils/portalManualStore";

export const BLUE = "#0055a5";
export const GOLD = "#f6a21d";
export const GREEN = "#15803d";
export const RED = "#c0392b";
export const INK = "#0b1a2e";
export const SUB = "#5f6b7a";
const BODY = "Arial, sans-serif";
export const POSITIONS = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB", "K", "P"];
export const card = { background: "#fff", borderRadius: 14, border: "1px solid #e3e8ef", padding: 14, display: "grid", gap: 10 };
export const big = (color, filled = true) => ({
  minHeight: 46, borderRadius: 10, border: `2px solid ${color}`, background: filled ? color : "#fff", color: filled ? "#fff" : color,
  fontFamily: BODY, fontSize: 15, fontWeight: 900, padding: "0 14px", cursor: "pointer",
});
export const field = { width: "100%", boxSizing: "border-box", border: "2px solid #d5dbe4", borderRadius: 10, padding: "12px", fontSize: 16, fontFamily: BODY };
export const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const Head = ({ text }) => <div style={{ fontSize: 13, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: SUB, marginTop: 6 }}>{text}</div>;
export const Note = ({ children, color = SUB }) => <div style={{ ...card, color, fontWeight: 800, fontSize: 14, lineHeight: 1.45 }}>{children}</div>;

// { pool, branding, board (CFBD's entries), schoolOf, byId } | null loading | false failed.
// pool players: live + realTo (a slug once committed) are the real portal's.
export function useGoPortal() {
  const [d, setD] = useState(null);
  useEffect(() => {
    let on = true;
    Promise.all([loadPortalSim(), fetchPortalBoard().catch(() => ({ entries: [] }))]).then(([sim, b]) => on && setD({
      pool: sim.pool, branding: sim.branding, interest: sim.interest, board: b.entries || [],
      schoolOf: Object.fromEntries(sim.pool.teams.map((t) => [t.slug, t.school])), byId: new Map(sim.pool.players.map((p) => [String(p.id), p])),
    })).catch((e) => { console.error("Go portal load:", e); if (on) setD(false); });
    return () => { on = false; };
  }, []);
  return d;
}
const noon = () => { const t = new Date(); t.setHours(12, 0, 0, 0); return t.getTime(); };
// A pool player's (or a hand-typed { n, pos, from }'s) entry. st: u | c | w; to: a school's name.
export function entryFor(d, { p = null, hand = null, st = "u", to = "" }) {
  const base = p ? { ...poolBase(p, { schoolOf: d.schoolOf, locks: {} }), s: p.stars || null } : { n: hand.n, pos: hand.pos, sub: "", from: hand.from };
  return { ...base, st, d: noon(), at: Date.now(), ...(st === "c" ? { to, cd: noon() } : st === "w" ? { to: base.from, cd: noon() } : {}) };
}
// Once saved: the pool (shared with this session's sims) says so too.
export function markMoved(d, p, st, toSlug = "") {
  p.live = st !== "w";
  p.realTo = st === "c" ? toSlug || null : null;
}

export function TeamLogo({ d, slug, size = 24 }) {
  const b = d.branding[slug];
  const name = d.schoolOf[slug] || b?.School || slug;
  return b?.Logo1 ? <img src={b.Logo1} alt={name} title={name} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />
    : <span title={name} style={{ width: size, fontSize: 10, fontWeight: 900, color: BLUE, textAlign: "center", flexShrink: 0 }}>{name.slice(0, 3).toUpperCase()}</span>;
}

const RECENT = "wd-go-schools";
const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT)) || []; } catch { return []; } };
// Pick up to max schools (1: a tap picks and closes). onSave([slugs]).
export function SchoolSheet({ d, title, value = [], max = 1, onSave, onClose }) {
  const [list, setList] = useState(value);
  const [q, setQ] = useState("");
  const [recent] = useState(readRecent);
  const teams = useMemo(() => d.pool.teams.filter((t) => !t.fcs).sort((a, b) => a.school.localeCompare(b.school)), [d]);
  const t = norm(q);
  const shown = t ? d.pool.teams.filter((x) => norm(x.school).includes(t)).sort((a, b) => Number(!norm(a.school).startsWith(t)) - Number(!norm(b.school).startsWith(t)) || a.school.localeCompare(b.school))
    : [...recent.map((s) => teams.find((x) => x.slug === s)).filter(Boolean), ...teams.filter((x) => !recent.includes(x.slug))];
  const done = (next) => {
    try { localStorage.setItem(RECENT, JSON.stringify([...new Set([...next, ...recent])].slice(0, 8))); } catch { /* private mode */ }
    onSave(next);
  };
  const tap = (slug) => {
    if (max === 1) { done([slug]); return; }
    setList((l) => (l.includes(slug) ? l.filter((x) => x !== slug) : l.length < max ? [...l, slug] : l));
    setQ("");
  };
  return (
    <div role="dialog" aria-modal="true" aria-label={title} style={{ position: "fixed", inset: 0, zIndex: 25000, background: "#f4f6f9", display: "flex", flexDirection: "column", fontFamily: BODY }}>
      <div style={{ padding: 12, background: "#fff", borderBottom: "1px solid #e3e8ef", display: "grid", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 900, color: INK }}>{title}</div>
          <button type="button" onClick={onClose} style={big("#7a8597", false)}>Cancel</button>
          {max > 1 && <button type="button" onClick={() => done(list)} style={big(GREEN)}>Save</button>}
        </div>
        {max > 1 && (
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${max}, 1fr)`, gap: 6 }}>
            {Array.from({ length: max }, (_, i) => (list[i]
              ? <button key={list[i]} type="button" aria-label={`Remove ${d.schoolOf[list[i]] || list[i]}`} onClick={() => tap(list[i])} style={{ position: "relative", height: 52, borderRadius: 10, border: `2px solid ${BLUE}`, background: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}><TeamLogo d={d} slug={list[i]} size={34} /><span aria-hidden="true" style={{ position: "absolute", top: 1, right: 5, fontSize: 12, fontWeight: 900, color: RED }}>✕</span></button>
              : <span key={`e${i}`} style={{ height: 52, borderRadius: 10, border: "2px dashed #cfd7e2", boxSizing: "border-box" }} />))}
          </div>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a school" aria-label="Find a school" style={field} />
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "grid", gap: 8, alignContent: "start", width: "100%", maxWidth: 700, boxSizing: "border-box", margin: "0 auto" }}>
        {shown.map((x) => {
          const on = list.includes(x.slug);
          const full = !on && max > 1 && list.length >= max;
          return (
            <button key={x.slug} type="button" aria-pressed={on} disabled={full} onClick={() => tap(x.slug)} style={{ ...big(on ? BLUE : INK, on), display: "flex", alignItems: "center", gap: 12, textAlign: "left", borderColor: on ? BLUE : "#dfe5ee", opacity: full ? 0.45 : 1 }}>
              <span style={{ width: 34, height: 34, borderRadius: 8, background: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><TeamLogo d={d} slug={x.slug} size={28} /></span>
              <span style={{ flex: 1 }}>{x.school}</span>{on && "✓"}
            </button>
          );
        })}
        {!shown.length && <Note>No school matches.</Note>}
      </div>
    </div>
  );
}
