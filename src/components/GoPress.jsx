// src/components/GoPress.jsx
//
// Admin → Go → Press (user, 2026-12-29): writers to message on X, from a
// phone. Opens on who hasn't been reached; pick a team, tap a writer, copy
// the message (this week's numbers and their own link already in it), open
// their X profile, tag them "Reached out". The same list, saves and wording
// as Admin → Content → Press (utils/pressWriters.js, utils/pressOutreach.js).
import { useEffect, useMemo, useState } from "react";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import { loadPressWeek } from "../utils/pressData";
import { TEMPLATES, DEFAULT_SIGNATURE, fillTemplate, templateFor } from "../utils/pressOutreach";
import { OUTCOMES, addWriter, byTeam, filterWriters, findOnX, loadWriters, reachedOut, removeWriter, saveWriter, sentDay, setReached, setStatus, setVerified, teamLabel, xUrl } from "../utils/pressWriters";

const BLUE = "#0055a5";
const GREEN = "#15803d";
const RED = "#c0392b";
const INK = "#0b1a2e";
const MUTED = "#5f6b7a";
const BODY = "Arial, sans-serif";
const PAGE = 30;
const TEAMS = [...NFL_TEAM_ABBRS].sort((a, b) => NFL_TEAMS[a].localeCompare(NFL_TEAMS[b]));
const card = { background: "#fff", borderRadius: 14, border: "1px solid #e3e8ef", padding: 14, display: "grid", gap: 10, minWidth: 0 };
const big = (color, filled = true) => ({
  minHeight: 46, borderRadius: 10, border: `2px solid ${color}`, background: filled ? color : "#fff", color: filled ? "#fff" : color, boxSizing: "border-box",
  fontFamily: BODY, fontSize: 15, fontWeight: 900, padding: "0 12px", cursor: "pointer", textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", textAlign: "center",
});
const field = { width: "100%", boxSizing: "border-box", border: "2px solid #d5dbe4", borderRadius: 10, padding: "12px", fontSize: 16, fontFamily: BODY, background: "#fff", color: INK };
const two = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 };
const textBtn = (color = BLUE) => ({ border: 0, background: "none", color, fontWeight: 900, fontSize: 14, padding: "8px 0", cursor: "pointer", fontFamily: BODY });

const TeamOptions = () => TEAMS.map((t) => <option key={t} value={t}>{NFL_TEAMS[t]}</option>);

function EditForm({ w, onSave, onCancel, onRemove }) {
  const [v, setV] = useState({ name: "", outlet: "", team: "", handle: "", notes: "", ...w });
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <input style={field} value={v.name} onChange={set("name")} placeholder="Name" aria-label="Name" />
      <input style={field} value={v.handle} onChange={set("handle")} placeholder="X handle or link" aria-label="X handle" autoCapitalize="none" autoCorrect="off" />
      <input style={field} value={v.outlet} onChange={set("outlet")} placeholder="Outlet" aria-label="Outlet" />
      <select style={field} value={v.team} onChange={set("team")} aria-label="Team"><option value="">National (no team)</option><TeamOptions /></select>
      <textarea style={{ ...field, resize: "vertical" }} rows={2} value={v.notes} onChange={set("notes")} placeholder="Notes" aria-label="Notes" />
      <div style={two}>
        <button type="button" style={big("#94a3b8", false)} onClick={onCancel}>Cancel</button>
        <button type="button" style={{ ...big(GREEN), opacity: v.name.trim() ? 1 : 0.45 }} disabled={!v.name.trim()} onClick={() => onSave(v)}>Save</button>
      </div>
      {onRemove && <button type="button" style={textBtn(RED)} onClick={onRemove}>Remove from the list</button>}
    </div>
  );
}

// One writer, opened: the message, then copy → X → tag.
function Outreach({ w, week, settings, change, onEdit, saveSignature }) {
  const [kind, setKind] = useState("");
  const key = kind || templateFor(w);
  const signature = settings.signature || DEFAULT_SIGNATURE;
  const filled = useMemo(() => fillTemplate({ ...TEMPLATES[key], ...(settings.templates?.[key] || {}) }, w, week, signature).body, [key, settings, w, week, signature]);
  const [text, setText] = useState(filled);
  useEffect(() => { setText(filled); }, [filled]);
  const [copied, setCopied] = useState("");
  const [name, setName] = useState("");
  const x = xUrl(w);
  if (!week) return <div style={{ color: MUTED, fontWeight: 800 }}>Loading this week&rsquo;s numbers…</div>;
  if (text.includes("[Your name]")) {
    return (
      <div style={{ display: "grid", gap: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 800 }}>What name goes at the end of your messages? You only set this once.</div>
        <input style={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" />
        <button type="button" style={{ ...big(GREEN), opacity: name.trim() ? 1 : 0.45 }} disabled={!name.trim()} onClick={() => saveSignature(signature.replace("[Your name]", name.trim()))}>Save name</button>
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <select style={field} value={key} onChange={(e) => setKind(e.target.value)} aria-label="Message">
        {Object.entries(TEMPLATES).filter(([k]) => (w.team ? k !== "league" : k !== "team")).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
      </select>
      <textarea style={{ ...field, resize: "vertical", lineHeight: 1.45, fontSize: 16 }} rows={9} value={text} onChange={(e) => setText(e.target.value)} aria-label="The message" />
      <div style={two}>
        <button type="button" style={big(copied === text ? GREEN : BLUE)} onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(text), () => setCopied(""))}>{copied === text ? "✓ Copied" : "1. Copy message"}</button>
        <a style={big(BLUE, false)} href={x || findOnX(w)} target="_blank" rel="noopener noreferrer">{x ? "2. Open on X" : "2. Find on X"}</a>
      </div>
      {!x && <button type="button" style={textBtn()} onClick={onEdit}>Found it? Add their X handle</button>}
      {reachedOut(w) && (
        <select style={field} value={w.status} onChange={(e) => { const v = e.target.value; change(() => setStatus(db, w, v), "Saved"); }} aria-label="What came of it">
          {OUTCOMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      )}
    </div>
  );
}

export default function GoPress({ flash }) {
  const [writers, setWriters] = useState(null);
  const [settings, setSettings] = useState({});
  const [week, setWeek] = useState(null);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false); // false = to contact
  const [team, setTeam] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(""); // a writer's id, or "add"
  const [editing, setEditing] = useState("");
  const [more, setMore] = useState(1);

  useEffect(() => {
    loadWriters(db).then(setWriters, (e) => { setWriters([]); setErr(e.message); });
    getDoc(doc(db, "pressSettings", "outreach")).then((s) => setSettings(s.exists() ? s.data() : {}), () => {});
    loadPressWeek(db).then(setWeek, () => setWeek({ week: null }));
  }, []);

  const put = (w) => setWriters((ws) => (w.gone ? ws.filter((x) => x.id !== w.id) : ws.some((x) => x.id === w.id) ? ws.map((x) => (x.id === w.id ? w : x)) : [...ws, w].sort(byTeam)));
  const change = async (fn, text, undo) => {
    try { put(await fn()); if (text) flash(text, undo); return true; } catch (e) { flash(`Couldn't save: ${e.message}`); return false; }
  };
  const tagReached = (w) => change(() => setReached(db, w, true), `${w.name}: reached out`, () => change(() => setReached(db, w, false)));
  const untag = (w) => {
    if (!["sent"].includes(w.status) && !window.confirm(`Put ${w.name} back to not reached out?`)) return;
    change(() => setReached(db, w, false), `${w.name}: back to not reached out`, () => change(() => setStatus(db, w, w.status)));
  };
  const saveSignature = async (signature) => {
    try { await setDoc(doc(db, "pressSettings", "outreach"), { signature, updatedAt: serverTimestamp() }, { merge: true }); setSettings((s) => ({ ...s, signature })); flash("Name saved"); } catch (e) { flash(`Couldn't save: ${e.message}`); }
  };

  if (!writers) return <div style={{ ...card, color: MUTED, fontWeight: 800 }}>Loading writers…</div>;
  const inTeam = filterWriters(writers, { team });
  // Searching looks through everyone, whichever side they're on.
  const list = q.trim() ? filterWriters(writers, { team, q }) : inTeam.filter((w) => reachedOut(w) === done);
  const reset = (fn) => { fn(); setMore(1); setOpen(""); setEditing(""); };
  return (
    <div style={{ display: "grid", gap: 12, fontFamily: BODY, color: INK, minWidth: 0 }}>
      {err && <div role="alert" style={{ ...card, color: RED, fontWeight: 800 }}>Couldn&rsquo;t load the writers: {err}</div>}
      <div style={two}>
        {[[false, "To contact"], [true, "Reached out"]].map(([v, l]) => (
          <button key={l} type="button" aria-pressed={done === v} style={big(BLUE, done === v)} onClick={() => reset(() => setDone(v))}>{l} ({inTeam.filter((w) => reachedOut(w) === v).length})</button>
        ))}
      </div>
      <select style={field} value={team} onChange={(e) => { const v = e.target.value; reset(() => setTeam(v)); }} aria-label="Team"><option value="">Every team</option><option value="national">National writers</option><TeamOptions /></select>
      <input style={field} value={q} onChange={(e) => { const v = e.target.value; reset(() => setQ(v)); }} placeholder="Find a name, outlet or handle" aria-label="Find a writer" />
      {open === "add"
        ? <div style={card}><b>Add a writer</b><EditForm w={{ team: NFL_TEAMS[team] ? team : "" }} onCancel={() => setOpen("")} onSave={(v) => change(() => addWriter(db, { ...v, verified: true }), `Added ${v.name.trim()}`).then((ok) => { if (ok) setOpen(""); })} /></div>
        : <button type="button" style={big(BLUE, false)} onClick={() => setOpen("add")}>+ Add a writer</button>}

      {list.slice(0, more * PAGE).map((w) => {
        const isOpen = open === w.id;
        const reached = reachedOut(w);
        return (
          <div key={w.id} style={{ ...card, borderColor: isOpen ? BLUE : "#e3e8ef" }}>
            <button type="button" aria-expanded={isOpen} onClick={() => { setOpen(isOpen ? "" : w.id); setEditing(""); }} style={{ border: 0, background: "none", padding: 0, textAlign: "left", cursor: "pointer", fontFamily: BODY, color: INK, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 17, fontWeight: 900 }}>{w.name}</span>
              <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: MUTED, marginTop: 2 }}>{[teamLabel(w), w.outlet].filter(Boolean).join(" · ")}</span>
              <span style={{ display: "block", fontSize: 13, fontWeight: 800, color: w.handle ? BLUE : RED, marginTop: 2 }}>{w.handle || "No X handle yet"}{reached && w.sentAt ? <span style={{ color: MUTED }}> · {sentDay(w)}</span> : null}</span>
            </button>
            <div style={two}>
              <button type="button" style={big(BLUE, !isOpen)} onClick={() => { setOpen(isOpen ? "" : w.id); setEditing(""); }}>{isOpen ? "Close" : "Message"}</button>
              <button type="button" aria-pressed={reached} style={big(reached ? "#b7791f" : GREEN, reached)} onClick={() => (reached ? untag(w) : tagReached(w))}>{reached ? "✓ Reached out" : "Reached out"}</button>
            </div>
            {isOpen && (editing === w.id
              ? <EditForm w={w} onCancel={() => setEditing("")} onSave={(v) => change(() => saveWriter(db, v), "Saved").then((ok) => { if (ok) setEditing(""); })}
                onRemove={() => { if (window.confirm(`Remove ${w.name} from the list?`)) change(async () => { await removeWriter(db, w); return { id: w.id, gone: true }; }, `${w.name} removed`); }} />
              : (
                <>
                  <Outreach w={w} week={week} settings={settings} change={change} saveSignature={saveSignature} onEdit={() => setEditing(w.id)} />
                  {w.notes && <div style={{ fontSize: 13, color: MUTED, overflowWrap: "anywhere" }}>{w.notes}</div>}
                  <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center" }}>
                    <button type="button" aria-pressed={!!w.verified} style={textBtn(w.verified ? GREEN : BLUE)} onClick={() => change(() => setVerified(db, w, !w.verified))}>{w.verified ? "✓ Verified" : "Mark verified"}</button>
                    <button type="button" style={textBtn()} onClick={() => setEditing(w.id)}>Edit</button>
                    {/^https?:\/\//.test(w.source || "") && <a href={w.source} target="_blank" rel="noopener noreferrer" style={{ ...textBtn(), textDecoration: "none" }}>Where they were found ↗</a>}
                  </div>
                </>
              ))}
          </div>
        );
      })}
      {list.length > more * PAGE && <button type="button" style={big(BLUE, false)} onClick={() => setMore(more + 1)}>Show more ({list.length - more * PAGE})</button>}
      {!list.length && !err && <div style={{ ...card, color: MUTED, fontWeight: 800 }}>{!writers.length ? "No writers on the list yet." : q.trim() ? "No writer matches." : done ? "Nobody reached out to yet." : "Everyone here has been reached."}</div>}
    </div>
  );
}
