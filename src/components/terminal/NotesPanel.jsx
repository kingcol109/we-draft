// src/components/terminal/NotesPanel.jsx — the Scouting Terminal's Notes
// tab: free-form, timestamped notes on a player, always private
// (users/{uid}/scoutNotes/{key}, utils/scoutTerminal.js). Separate from the
// evaluation, so nothing here ever reaches a public copy.
import React, { useState } from "react";
import { T, fmtDateTime } from "./theme";
import { GENERAL_NOTE_MAX_WORDS, wordCount } from "../../utils/scoutTerminal";

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export default function NotesPanel({ notes, onChange, saving }) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(null); // { id, text }
  const words = wordCount(text);

  const add = async () => {
    const t = text.trim();
    if (!t || words > GENERAL_NOTE_MAX_WORDS) return;
    await onChange([{ id: newId(), text: t, atMs: Date.now() }, ...(notes || [])]);
    setText("");
  };
  const saveEdit = async () => {
    const t = editing.text.trim();
    if (!t || wordCount(t) > GENERAL_NOTE_MAX_WORDS) return;
    await onChange(notes.map((n) => (n.id === editing.id ? { ...n, text: t, editedMs: Date.now() } : n)));
    setEditing(null);
  };
  const remove = (id) => { if (window.confirm("Delete this note?")) onChange(notes.filter((n) => n.id !== id)); };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ background: T.panel, borderRadius: 16, padding: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
          <span className="st-label">New note · private</span>
          <span style={{ fontSize: 12.5, color: words > GENERAL_NOTE_MAX_WORDS ? T.red : T.faint }}>{words}/{GENERAL_NOTE_MAX_WORDS}</span>
        </div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } }}
          placeholder="Anything — background, interview notes, a trait to keep watching, a comp…"
          style={{ width: "100%", padding: "12px 14px", fontSize: 14 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
          <button type="button" className="st-btn st-btn-gold" disabled={saving || !text.trim() || words > GENERAL_NOTE_MAX_WORDS} onClick={add}>{saving ? "Saving…" : "Add note"}</button>
          <span className="st-kbd">Ctrl Enter</span>
        </div>
      </div>

      {(notes || []).length === 0 && <div style={{ color: T.faint, fontSize: 13, padding: "4px 2px" }}>No notes on him yet.</div>}
      {(notes || []).map((n) => (
        <div key={n.id} style={{ background: T.panel, borderRadius: 16, padding: "12px 14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <span style={{ fontSize: 12.5, color: T.faint }}>{fmtDateTime(n.atMs)}{n.editedMs ? " · edited" : ""}</span>
            <div style={{ flex: 1 }} />
            {editing?.id !== n.id && <button type="button" className="st-btn st-btn-ghost" onClick={() => setEditing({ id: n.id, text: n.text })}>Edit</button>}
            <button type="button" className="st-btn st-btn-ghost" onClick={() => remove(n.id)}>Delete</button>
          </div>
          {editing?.id === n.id ? (
            <>
              <textarea value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} rows={5} style={{ width: "100%", padding: "10px 12px", fontSize: 14 }} />
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button type="button" className="st-btn st-btn-gold" disabled={saving} onClick={saveEdit}>Save</button>
                <button type="button" className="st-btn" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            </>
          ) : (
            <div style={{ fontSize: 14, color: T.text, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{n.text}</div>
          )}
        </div>
      ))}
    </div>
  );
}
