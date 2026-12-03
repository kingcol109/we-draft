// src/components/AdminCalendar.jsx
//
// Admin → Print → Calendar: the printed We-Draft.com Draft Calendar
// (utils/printCalendar.js, pages in components/print/CalendarPages.jsx).
// Pick a prospect (and an optional line) for each month, add day notes for
// the months the draft events don't cover, and preview any page — month
// pages show as they hang (feature above, grid below). "Print / Save PDF"
// prints all 26 pages at true size (11.25 × 8.75 in with bleed): the file
// Lulu prints from. Saves to config/printCalendar.
import { useEffect, useMemo, useRef, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import PrintRoot, { printAs } from "./print/PrintRoot";
import { CalendarPage } from "./print/CalendarPages";
import {
  CAL_H, CAL_PAGE, CAL_W, MONTH_NAMES, NOTE_COLORS, calendarPages, loadCalendar, loadCalendarEvents, loadCalendarPlayer,
  normalizeCalendar, saveCalendar,
} from "../utils/printCalendar";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const INK = "#0b1a2e";
const BODY = "Arial, sans-serif";
const card = { background: "#fff", border: "1px solid #e3e8ef", borderRadius: 12 };
const input = { border: "1px solid #d5dbe4", borderRadius: 6, padding: "7px 9px", fontSize: 13, fontFamily: BODY, boxSizing: "border-box", width: "100%" };
const label = { fontSize: 10, fontWeight: 900, color: "#6b7686", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4, display: "block" };
const btn = (color, filled = false) => ({
  padding: "6px 12px", fontWeight: 900, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em",
  border: `2px solid ${color}`, borderRadius: 7, cursor: "pointer", background: filled ? color : "#fff", color: filled ? "#fff" : color, fontFamily: BODY,
});

export default function AdminCalendar() {
  const [cal, setCal] = useState(null);
  const [savedJson, setSavedJson] = useState("");
  const [players, setPlayers] = useState(null); // the class, from /players
  const [cache, setCache] = useState({}); // id → loadCalendarPlayer() | "loading" | "error"
  const [events, setEvents] = useState({});
  const [sel, setSel] = useState("m0"); // "cover" | "back" | "m{i}"
  const [guides, setGuides] = useState(true);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [width, setWidth] = useState(900);
  const stageRef = useRef(null);

  useEffect(() => {
    loadCalendar().then((c) => { setCal(c); setSavedJson(JSON.stringify(c)); })
      .catch((e) => { console.error("Calendar load error:", e); const c = normalizeCalendar(null); setCal(c); setSavedJson(JSON.stringify(c)); });
    getDocs(collection(db, "players"))
      .then((snap) => setPlayers(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.First || p.Last)))
      .catch((e) => { console.error("Calendar players load error:", e); setPlayers([]); });
  }, []);

  const byId = useMemo(() => new Map((players || []).map((p) => [p.id, p])), [players]);

  // Each picked prospect's page data, once.
  const picked = cal ? cal.months.map((m) => m.playerId).filter(Boolean).join(",") : "";
  useEffect(() => {
    if (!cal || !players) return;
    cal.months.forEach(({ playerId: id }) => {
      if (!id || cache[id] || !byId.get(id)) return;
      setCache((c) => ({ ...c, [id]: "loading" }));
      loadCalendarPlayer(byId.get(id))
        .then((d) => setCache((c) => ({ ...c, [id]: d })))
        .catch((e) => { console.error("Calendar player load error:", e); setCache((c) => ({ ...c, [id]: "error" })); });
    });
  }, [picked, players]); // eslint-disable-line react-hooks/exhaustive-deps

  // The grid pages' events (draft events + pro days + notes).
  const notesKey = cal ? JSON.stringify([cal.year, cal.notes]) : "";
  useEffect(() => {
    if (!cal) return;
    loadCalendarEvents(cal).then(setEvents).catch((e) => console.error("Calendar events load error:", e));
  }, [notesKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [cal]);

  if (!cal) return <div style={{ fontFamily: BODY }}>Loading the calendar…</div>;

  const dirty = JSON.stringify(cal) !== savedJson;
  const set = (patch) => setCal((c) => ({ ...c, ...patch }));
  const setMonth = (i, patch) => setCal((c) => ({ ...c, months: c.months.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));
  const pages = calendarPages(cal);
  const scale = Math.min(1, Math.max(0.2, (width - 2) / CAL_W));
  const missing = cal.months.filter((m) => !m.playerId).length;

  async function save() {
    setBusy(true); setMsg("");
    try {
      await saveCalendar(cal);
      const c = normalizeCalendar(cal);
      setCal(c); setSavedJson(JSON.stringify(c));
      setMsg("Saved.");
    } catch (e) { setMsg(`Save failed: ${e.message}`); } finally { setBusy(false); }
  }

  const preview = (page) => (
    <div style={{ width: CAL_W * scale, height: CAL_H * scale, boxShadow: "0 6px 24px rgba(11,26,46,0.18)", borderRadius: 2, overflow: "hidden", flexShrink: 0 }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: CAL_W, height: CAL_H }}>
        <CalendarPage page={page} cal={cal} players={cache} events={events} guides={guides} />
      </div>
    </div>
  );
  const selMonth = sel.startsWith("m") ? Number(sel.slice(1)) : null;

  return (
    <div style={{ fontFamily: BODY }}>
      {/* bar */}
      <div style={{ ...card, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <b style={{ fontSize: 15, color: INK }}>Draft Calendar {cal.year}</b>
        <span style={{ fontSize: 12, color: dirty ? "#b3261e" : "#1e7d32", fontWeight: 700 }}>{dirty ? "Unsaved changes" : "Saved"}</span>
        {missing > 0 && <span style={{ fontSize: 12, color: "#8a5300", fontWeight: 700 }}>{missing} month{missing === 1 ? "" : "s"} without a prospect</span>}
        {msg && <span style={{ fontSize: 12, color: "#555" }}>{msg}</span>}
        <span style={{ flex: 1 }} />
        <label style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
          <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} /> Guides
        </label>
        <button type="button" onClick={() => printAs(`We-Draft.com ${cal.year} Draft Calendar`)} style={btn(BLUE)}>Print / Save PDF</button>
        <button type="button" disabled={busy || !dirty} onClick={save} style={{ ...btn(GOLD, true), opacity: busy || !dirty ? 0.5 : 1 }}>{busy ? "Saving…" : "Save"}</button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(320px, 400px) 1fr", gap: 16, alignItems: "start" }}>
        {/* ── left: settings ── */}
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ ...card, padding: 14, display: "grid", gap: 10 }}>
            <div style={{ display: "grid", gridTemplateColumns: "90px 1fr", gap: 10 }}>
              <div><span style={label}>Year</span><input type="number" value={cal.year} onChange={(e) => set({ year: Number(e.target.value) || cal.year })} style={input} /></div>
              <div><span style={label}>Title</span><input value={cal.title} onChange={(e) => set({ title: e.target.value })} style={input} /></div>
            </div>
            <div><span style={label}>Cover subtitle</span><input value={cal.subtitle} onChange={(e) => set({ subtitle: e.target.value })} style={input} /></div>
            <div>
              <span style={label}>Lulu product (pod_package_id)</span>
              <input value={cal.luluPackage} onChange={(e) => set({ luluPackage: e.target.value.trim() })} placeholder="1100X0850.FC.PRE.WO.100CW200.GXX (Lulu's calendar)" style={input} />
            </div>
            <label style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "flex-start", cursor: "pointer", lineHeight: 1.4 }}>
              <input type="checkbox" checked={cal.rotateFeatures} onChange={(e) => set({ rotateFeatures: e.target.checked })} />
              <span>Turn feature pages upside down in the PDF <span style={{ color: "#6b7686" }}>(only if Lulu&apos;s template prints the backs head-to-foot)</span></span>
            </label>
          </div>

          <div style={{ ...card, padding: 14 }}>
            <span style={label}>Prospect of the month</span>
            <div style={{ display: "grid", gap: 6 }}>
              {cal.months.map((m, i) => (
                <MonthRow key={i} i={i} m={m} player={byId.get(m.playerId)} players={players} year={cal.year}
                  active={selMonth === i} onSelect={() => setSel(`m${i}`)} onChange={(patch) => setMonth(i, patch)} />
              ))}
            </div>
          </div>

          <Notes cal={cal} set={set} />
        </div>

        {/* ── right: preview ── */}
        <div style={{ position: "sticky", top: 80, minWidth: 0 }}>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 10 }}>
            <PageTab on={sel === "cover"} onClick={() => setSel("cover")}>Cover</PageTab>
            {MONTH_NAMES.map((n, i) => <PageTab key={n} on={sel === `m${i}`} onClick={() => setSel(`m${i}`)}>{n.slice(0, 3)}</PageTab>)}
            <PageTab on={sel === "back"} onClick={() => setSel("back")}>Back</PageTab>
          </div>
          <div ref={stageRef} style={{ display: "grid", gap: 0, justifyItems: "start" }}>
            {sel === "cover" && preview(pages[0])}
            {sel === "back" && preview(pages[pages.length - 1])}
            {selMonth != null && (
              <>
                {preview(pages.find((p) => p.kind === "feature" && p.month === selMonth))}
                <div style={{ width: CAL_W * scale, height: 10, background: "repeating-linear-gradient(90deg, #9aa5b4 0 3px, transparent 3px 9px)", opacity: 0.8 }} title="wire-o" />
                {preview(pages.find((p) => p.kind === "grid" && p.month === selMonth))}
              </>
            )}
          </div>
          <div style={{ fontSize: 12, color: "#6b7686", marginTop: 10, lineHeight: 1.5 }}>
            {selMonth != null ? `Pages ${selMonth * 2 + 2}–${selMonth * 2 + 3} of ${pages.length}, as it hangs.` : `Page ${sel === "cover" ? 1 : pages.length} of ${pages.length}.`}
            {" "}Guides: red = bleed and trim, blue stripes = wire-o strip, dashed blue = safe area. Draft events and pro days come from Admin → Events.
          </div>
        </div>
      </div>

      <PrintRoot pageSize={CAL_PAGE}>
        {pages.map((p) => <CalendarPage key={p.key} page={p} cal={cal} players={cache} events={events} guides={false} />)}
      </PrintRoot>
    </div>
  );
}

function PageTab({ on, onClick, children }) {
  return (
    <button type="button" onClick={onClick} style={{
      padding: "5px 10px", fontWeight: 900, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", fontFamily: BODY,
      border: `2px solid ${on ? INK : "#d5dbe4"}`, borderRadius: 999, cursor: "pointer", background: on ? INK : "#fff", color: on ? "#fff" : "#4a5668",
    }}>{children}</button>
  );
}

// One month: the prospect (search to change) and an optional line.
function MonthRow({ i, m, player, players, year, active, onSelect, onChange }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!players || s.length < 2) return [];
    return players
      .filter((p) => `${p.First} ${p.Last} ${p.School || ""} ${p.Position || ""}`.toLowerCase().includes(s))
      .sort((a, b) => (String(b.Eligible) === String(year)) - (String(a.Eligible) === String(year)))
      .slice(0, 8);
  }, [players, q, year]);
  return (
    <div onClick={onSelect} style={{ border: `1.5px solid ${active ? BLUE : "#e3e8ef"}`, borderRadius: 9, padding: "8px 10px", background: active ? "#f3f8fe" : "#fff", cursor: "pointer" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <b style={{ width: 34, fontSize: 12, color: GOLD, letterSpacing: "0.05em" }}>{MONTH_NAMES[i].slice(0, 3).toUpperCase()}</b>
        <div style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
          {player ? (
            <span><b>{player.First} {player.Last}</b> <span style={{ color: "#6b7686" }}>{[player.Position, player.School, player.Eligible].filter(Boolean).join(" · ")}</span></span>
          ) : <span style={{ color: "#99a3b2" }}>No prospect yet</span>}
        </div>
        {player && <button type="button" onClick={(e) => { e.stopPropagation(); onChange({ playerId: "" }); }} style={{ border: "none", background: "none", color: "#b3261e", cursor: "pointer", fontSize: 12, fontWeight: 900 }}>✕</button>}
      </div>
      {active && (
        <div style={{ marginTop: 8, display: "grid", gap: 6 }} onClick={(e) => e.stopPropagation()}>
          <div style={{ position: "relative" }}>
            <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={players ? "Search players to feature…" : "Loading players…"} style={input} />
            {open && matches.length > 0 && (
              <div style={{ position: "absolute", left: 0, right: 0, top: "100%", zIndex: 5, background: "#fff", border: "1px solid #d5dbe4", borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,0.12)", marginTop: 2 }}>
                {matches.map((p) => (
                  <button key={p.id} type="button" onClick={() => { onChange({ playerId: p.id }); setQ(""); setOpen(false); }}
                    style={{ display: "block", width: "100%", textAlign: "left", padding: "7px 10px", border: "none", borderBottom: "1px solid #eef1f5", background: "#fff", cursor: "pointer", fontSize: 13, fontFamily: BODY }}>
                    <b>{p.First} {p.Last}</b> <span style={{ color: "#6b7686" }}>{[p.Position, p.School, p.Eligible].filter(Boolean).join(" · ")}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <textarea value={m.caption} onChange={(e) => onChange({ caption: e.target.value })} rows={2} maxLength={200} placeholder="Optional line under the name (200 characters)" style={{ ...input, resize: "vertical" }} />
        </div>
      )}
    </div>
  );
}

// Day notes — for the months the draft events don't fill (the season,
// signing day, the NFL year…).
function Notes({ cal, set }) {
  const [date, setDate] = useState(`${cal.year}-08-28`);
  const [text, setText] = useState("");
  const [kind, setKind] = useState("season");
  const add = () => {
    if (!text.trim() || !date) return;
    set({ notes: [...cal.notes, { id: `n${Date.now().toString(36)}`, date, label: text.trim(), kind }].sort((a, b) => a.date.localeCompare(b.date)) });
    setText("");
  };
  return (
    <div style={{ ...card, padding: 14 }}>
      <span style={label}>Day notes</span>
      <div style={{ fontSize: 12, color: "#6b7686", marginBottom: 8, lineHeight: 1.4 }}>
        Draft events (Jan–May) and pro days fill in on their own. Add the rest here: season kickoff, rivalry week, signing day, bowl games…
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: 6 }}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={input} />
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} maxLength={40} placeholder="Label (short — it fits a day box)" style={input} />
        <select value={kind} onChange={(e) => setKind(e.target.value)} style={input}>
          {Object.entries(NOTE_COLORS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <button type="button" onClick={add} disabled={!text.trim()} style={{ ...btn(BLUE, true), opacity: text.trim() ? 1 : 0.5 }}>Add note</button>
      </div>
      {cal.notes.length > 0 && (
        <div style={{ marginTop: 10, display: "grid", gap: 4 }}>
          {cal.notes.map((n) => (
            <div key={n.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, padding: "5px 8px", borderRadius: 6, background: "#f6f8fb" }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: NOTE_COLORS[n.kind]?.color }} />
              <span style={{ width: 84, color: "#4a5668", fontVariantNumeric: "tabular-nums" }}>{n.date}</span>
              <span style={{ flex: 1 }}>{n.label}</span>
              <button type="button" onClick={() => set({ notes: cal.notes.filter((x) => x.id !== n.id) })} style={{ border: "none", background: "none", color: "#b3261e", cursor: "pointer", fontWeight: 900 }}>✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
