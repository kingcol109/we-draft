// src/components/AdminDailyDraft.jsx — Admin → Mock Draft → Daily Draft
//
// Plan the Daily Draft (pages/DraftChallenge.jsx; model in
// utils/draftChallenge/challenges.js): the next three weeks as a calendar,
// one row a day, and an editor for a day — theme, title, story, class,
// teams, rounds, sim settings, rules, status — with Suggest (the generator,
// from the day's theme) to start from.
//
// Notes: the "Notes for Claude" box on each day is the admin's instructions
// — Claude reads the open ones (node -r dotenv/config scripts/draftChallenges.mjs
// --notes), makes the change, and marks them done with a reply that shows
// here. Status: draft (hidden) → scheduled (opens at midnight ET on its
// date) → closed (past; the leaderboard job closes days on its own).
import { useEffect, useMemo, useState } from "react";
import { collection, deleteDoc, doc, getDocs, orderBy, query, serverTimestamp, setDoc, Timestamp, where } from "firebase/firestore";
import { db } from "../firebase";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import { SIM_YEARS, REDRAFT_YEARS, ROUND_CAPS } from "../utils/draftSim/years";
import {
  THEMES, RULE_TYPES, SETTING_CHOICES, DEFAULT_SETTINGS, blankChallenge, suggestChallenge, themeForDate, etDate, etDayStart,
  addDays, prettyDate, twistChips, ruleText,
} from "../utils/draftChallenge/challenges";
import { BLUE } from "./MockDraftKit";

const DAYS_AHEAD = 21;
const DAYS_BACK = 7;
const card = { background: "#fff", border: "1px solid #e3e8ef", borderRadius: 12 };
const label = { display: "block", fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", color: "#5b6b84", textTransform: "uppercase", marginBottom: 4 };
const input = { width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 8, border: "1px solid #d8dee8", fontSize: 14, fontFamily: "inherit" };
const chip = (on) => ({ padding: "5px 10px", borderRadius: 999, border: `1px solid ${on ? BLUE : "#d8dee8"}`, background: on ? BLUE : "#fff", color: on ? "#fff" : "#33415a", fontSize: 12, fontWeight: 800, cursor: "pointer" });
const btn = (primary, danger) => ({ padding: "8px 16px", borderRadius: 8, border: `2px solid ${danger ? "#c0392b" : BLUE}`, background: primary ? BLUE : "#fff", color: primary ? "#fff" : danger ? "#c0392b" : BLUE, fontWeight: 900, fontSize: 12, cursor: "pointer", textTransform: "uppercase" });
const STATUS_HUE = { draft: "#8b96a8", scheduled: "#1f8a4c", closed: "#33415a" };

export default function AdminDailyDraft() {
  const today = etDate();
  const [docs, setDocs] = useState(null);
  const [open, setOpen] = useState(null); // the date being edited
  const [showPast, setShowPast] = useState(false);
  const load = () => getDocs(query(collection(db, "draftChallenges"), where("date", ">=", addDays(today, -60)), orderBy("date")))
    .then((snap) => setDocs(Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]))))
    .catch((e) => { console.error(e); setDocs({}); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const dates = useMemo(() => {
    const from = showPast ? -DAYS_BACK : 0;
    return Array.from({ length: DAYS_AHEAD - from }, (_, i) => addDays(today, from + i));
  }, [today, showPast]);
  const openNotes = Object.values(docs || {}).filter((c) => (c.notes || "").trim() && c.noteStatus !== "done").length;

  if (!docs) return <p>Loading…</p>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ ...card, padding: 14, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 260, fontSize: 13, color: "#33415a", lineHeight: 1.5 }}>
          <b>Daily Draft</b> — one challenge a day, same seed for everyone, one try. Plan days here; <b>Scheduled</b> days open at midnight ET.
          Write instructions in a day&apos;s <b>Notes for Claude</b> and ask Claude to read them. Page: <a href="/draftsim/daily" target="_blank" rel="noreferrer">/draftsim/daily</a> (admin-only until launch).
        </div>
        {openNotes > 0 && <span style={{ background: "#fff4e0", color: "#9a5b00", borderRadius: 999, padding: "6px 12px", fontWeight: 900, fontSize: 12 }}>{openNotes} open note{openNotes === 1 ? "" : "s"} for Claude</span>}
        <button type="button" style={chip(showPast)} onClick={() => setShowPast((v) => !v)}>Show last {DAYS_BACK} days</button>
      </div>
      <div style={card}>
        {dates.map((date) => {
          const c = docs[date];
          const isOpen = open === date;
          return (
            <div key={date} style={{ borderBottom: "1px solid #eef1f5" }}>
              <button type="button" onClick={() => setOpen(isOpen ? null : date)} style={{ display: "grid", gridTemplateColumns: "150px 130px 1fr auto", gap: 12, alignItems: "center", width: "100%", padding: "11px 14px", border: "none", background: date === today ? "#f3f8ff" : "#fff", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}>
                <span style={{ fontWeight: 900, color: "#1b2a44", fontSize: 13 }}>{prettyDate(date).replace(/, \w+ /, " ")}{date === today ? " · TODAY" : ""}</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#5b6b84" }}>{THEMES[c?.theme || themeForDate(date)].label}</span>
                <span style={{ fontSize: 13, color: c ? "#1b2a44" : "#a0a9b8", fontWeight: c ? 800 : 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {c ? `${c.title || "(untitled)"} — ${(c.teams || []).join(", ") || "no team"} · ${twistChips(c).join(" · ")}` : "Not set"}
                </span>
                <span style={{ display: "flex", gap: 6 }}>
                  {c && (c.notes || "").trim() && <span title={c.notes} style={{ fontSize: 11, fontWeight: 900, padding: "3px 8px", borderRadius: 999, background: c.noteStatus === "done" ? "#e6f5ec" : "#fff4e0", color: c.noteStatus === "done" ? "#1f8a4c" : "#9a5b00" }}>{c.noteStatus === "done" ? "NOTE DONE" : "NOTE OPEN"}</span>}
                  {c && <span style={{ fontSize: 11, fontWeight: 900, padding: "3px 8px", borderRadius: 999, background: "#f1f3f7", color: STATUS_HUE[c.status] || "#33415a" }}>{(c.status || "draft").toUpperCase()}</span>}
                </span>
              </button>
              {isOpen && <Editor key={date} date={date} saved={c || null} onSaved={() => { load(); }} onClose={() => setOpen(null)} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Editor({ date, saved, onSaved, onClose }) {
  const [c, setC] = useState(() => (saved ? { ...blankChallenge(date), ...saved, settings: { ...DEFAULT_SETTINGS, ...(saved.settings || {}) } } : blankChallenge(date)));
  const [state, setState] = useState("");
  const set = (patch) => setC((x) => ({ ...x, ...patch }));
  const setSetting = (k, v) => setC((x) => ({ ...x, settings: { ...x.settings, [k]: v } }));
  const redraft = REDRAFT_YEARS.includes(String(c.year));
  const roundCap = ROUND_CAPS[String(c.year)] || 7;
  const suggest = () => {
    const s = suggestChallenge(date, NFL_TEAM_ABBRS, Math.random, { theme: THEMES[c.theme]?.wild ? "wild" : c.theme, redraftYears: REDRAFT_YEARS.slice(0, 12), names: NFL_TEAMS });
    setC((x) => ({ ...s, notes: x.notes, noteStatus: x.noteStatus, noteReply: x.noteReply, status: x.status, seed: x.seed }));
  };
  const save = async () => {
    setState("Saving…");
    try {
      const rounds = Math.min(Number(c.rounds) || 1, roundCap);
      const { opensAt, updatedAt, ...rest } = c;
      await setDoc(doc(db, "draftChallenges", date), {
        ...rest, date, rounds, year: String(c.year), teams: c.teams, rules: c.rules || [],
        opensAt: Timestamp.fromDate(etDayStart(date)), updatedAt: serverTimestamp(),
        // A changed note is open again until Claude answers it.
        noteStatus: (c.notes || "") !== (saved?.notes || "") ? "open" : c.noteStatus || "open",
      });
      setState("Saved ✓");
      onSaved();
    } catch (e) {
      setState(`Save failed: ${e.message}`);
    }
  };
  const remove = async () => {
    if (!window.confirm(`Delete the ${date} challenge?`)) return;
    await deleteDoc(doc(db, "draftChallenges", date));
    onSaved();
    onClose();
  };
  const toggleTeam = (t) => set({ teams: c.teams.includes(t) ? c.teams.filter((x) => x !== t) : [...c.teams, t] });
  return (
    <div style={{ padding: "14px 16px 18px", background: "#fafbfd", borderTop: "1px solid #eef1f5", display: "grid", gap: 14 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" style={btn(false)} onClick={suggest}>🎲 Suggest from theme</button>
        <span style={{ fontSize: 12, color: "#5b6b84" }}>Standard: a team + one light requirement (or none). Wild: rolls one of the out-of-the-box themes. Reroll as often as you like, then edit.</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        <div>
          <span style={label}>Status</span>
          <select style={input} value={c.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="draft">Draft (hidden)</option>
            <option value="scheduled">Scheduled (opens midnight ET)</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        <div>
          <span style={label}>Theme</span>
          <select style={input} value={c.theme} onChange={(e) => set({ theme: e.target.value })}>
            {Object.entries(THEMES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
          </select>
        </div>
        <div>
          <span style={label}>Class</span>
          <select style={input} value={c.year} onChange={(e) => set({ year: e.target.value })}>
            {SIM_YEARS.map((y) => <option key={y} value={y}>{y} (upcoming)</option>)}
            {REDRAFT_YEARS.map((y) => <option key={y} value={y}>{y} re-draft</option>)}
          </select>
        </div>
        <div>
          <span style={label}>Rounds{roundCap < 7 ? ` (max ${roundCap})` : ""}</span>
          <select style={input} value={c.rounds} onChange={(e) => set({ rounds: Number(e.target.value) })}>
            {Array.from({ length: roundCap }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      </div>
      <div>
        <span style={label}>Title</span>
        <input style={input} value={c.title} onChange={(e) => set({ title: e.target.value })} placeholder="Constraint Day: No QBs for the Giants" />
      </div>
      <div>
        <span style={label}>Story (one or two lines on the card)</span>
        <textarea style={{ ...input, minHeight: 56 }} value={c.story} onChange={(e) => set({ story: e.target.value })} />
      </div>
      <div>
        <span style={label}>Teams ({c.teams.length})</span>
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          {NFL_TEAM_ABBRS.map((t) => <button key={t} type="button" style={chip(c.teams.includes(t))} onClick={() => toggleTeam(t)}>{t}</button>)}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        {Object.entries(SETTING_CHOICES).map(([k, choices]) => (
          <div key={k}>
            <span style={label}>{{ cpuTrades: "CPU trades", variance: "Variance", fanPull: "Fan influence", board: "Board", orderMode: "Draft order" }[k]}</span>
            <select style={input} value={c.settings[k]} disabled={redraft && (k === "cpuTrades" || k === "fanPull")} onChange={(e) => setSetting(k, e.target.value)}>
              {choices.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
        ))}
      </div>
      <Rules rules={c.rules || []} onChange={(rules) => set({ rules })} />
      <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12, color: "#5b6b84" }}>
        <span>Seed {c.seed} — the same CPU behavior for everyone.</span>
        <button type="button" style={chip(false)} onClick={() => set({ seed: Math.floor(Math.random() * 2 ** 31) })}>New seed</button>
      </div>
      <div style={{ ...card, padding: 12, borderColor: "#f0d9a8", background: "#fffaf0" }}>
        <span style={label}>Notes for Claude</span>
        <textarea style={{ ...input, minHeight: 70 }} value={c.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="e.g. make this harder — 2 teams and no first-round pick; rewrite the story to mention the Jets' QB situation" />
        <div style={{ fontSize: 12, color: "#7a6a4a", marginTop: 6 }}>
          {c.notes?.trim() ? (c.noteStatus === "done" ? "✓ Done" : "Open — ask Claude to read the Daily Draft notes.") : "Anything here becomes an instruction for Claude."}
        </div>
        {c.noteReply && <div style={{ marginTop: 8, padding: 10, borderRadius: 8, background: "#fff", border: "1px solid #eadfc8", fontSize: 13, color: "#33415a" }}><b>Claude:</b> {c.noteReply}</div>}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={btn(true)} onClick={save}>Save</button>
        <a href={`/draftsim/daily/${date}`} target="_blank" rel="noreferrer" style={{ ...btn(false), textDecoration: "none" }}>Preview</a>
        {saved && <button type="button" style={btn(false, true)} onClick={remove}>Delete</button>}
        <button type="button" style={btn(false)} onClick={onClose}>Close</button>
        <span style={{ fontSize: 12, fontWeight: 800, color: "#33415a" }}>{state}</span>
      </div>
    </div>
  );
}

function Rules({ rules, onChange }) {
  const [type, setType] = useState("noPositions");
  const [value, setValue] = useState("");
  const [round, setRound] = useState(1);
  const [count, setCount] = useState(1);
  const kind = RULE_TYPES[type].input;
  const add = () => {
    const v = kind === "requirement" ? { pos: value || "QB", round: Number(round), count: Number(count) }
      : kind === "number" ? Number(value) || 1 : value;
    onChange([...rules, kind ? { type, value: v } : { type }]);
    setValue("");
  };
  return (
    <div>
      <span style={label}>Rules ({rules.length})</span>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        {rules.length ? rules.map((r, i) => (
          <span key={`${r.type}-${i}`} style={{ display: "inline-flex", gap: 6, alignItems: "center", padding: "5px 10px", borderRadius: 999, background: "#eef3fa", color: BLUE, fontWeight: 800, fontSize: 12 }}>
            {ruleText(r)}
            <button type="button" onClick={() => onChange(rules.filter((_, j) => j !== i))} style={{ border: "none", background: "none", color: "#c0392b", cursor: "pointer", fontWeight: 900 }} aria-label="Remove rule">×</button>
          </span>
        )) : <span style={{ fontSize: 12, color: "#8b96a8" }}>No rules — a straight draft.</span>}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <select style={{ ...input, width: "auto" }} value={type} onChange={(e) => setType(e.target.value)}>
          {Object.entries(RULE_TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
        </select>
        {kind && <input style={{ ...input, width: 200 }} value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === "positions" || kind === "requirement" ? "QB  (or OL, DL, DB, DEFENSE…)" : kind === "schools" ? "Ohio State, Georgia" : "1"} />}
        {kind === "requirement" && (
          <>
            <select style={{ ...input, width: "auto" }} value={count} onChange={(e) => setCount(e.target.value)} aria-label="How many">
              {[1, 2, 3].map((n) => <option key={n} value={n}>{n} player{n > 1 ? "s" : ""}</option>)}
            </select>
            <select style={{ ...input, width: "auto" }} value={round} onChange={(e) => setRound(e.target.value)} aria-label="By round">
              {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n === 1 ? "in Round 1" : `by Round ${n}`}</option>)}
            </select>
          </>
        )}
        <button type="button" style={btn(false)} onClick={add}>Add rule</button>
      </div>
    </div>
  );
}
