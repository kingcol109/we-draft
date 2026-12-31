// src/hoops/Suggest.jsx — the Suggestions button in the bottom right corner
// of every Hoops page (user, 2026-12-31): Matthew picks Layout or Content,
// types, sends. The page he's on goes with it. They're read and checked off
// in Admin → Suggestions (admin/AdminSuggestions.jsx).
//
// Out of the way while a draft is running, when its own controls are there.
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { addSuggestion, useHoops } from "./lib/data";
import { SUGGESTION_KINDS, SUGGESTION_MAX, pageName } from "./lib/suggestions";
import { HEAD, NAVY, Notice, ORANGE } from "./kit";

export default function Suggest() {
  const { uid, players } = useHoops();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("layout");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [drafting, setDrafting] = useState(false);
  const box = useRef(null);
  const button = useRef(null);
  useEffect(() => {
    const on = (e) => setDrafting(!!e.detail);
    window.addEventListener("wd-nav-tuck", on);
    return () => window.removeEventListener("wd-nav-tuck", on);
  }, []);
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  const close = () => { setOpen(false); setNote(null); button.current?.focus(); };
  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setNote(null);
    try {
      await addSuggestion(uid, { kind, text: text.trim(), page: pathname + search });
      setText(""); setNote({ kind: "ok", text: "Sent. Thank you!" });
      box.current?.focus();
    } catch (err) {
      console.error("Suggestion:", err);
      setNote({ kind: "error", text: "That didn't send. Try again." });
    }
    setBusy(false);
  };
  if (drafting) return null;
  return (
    <div className="hp" style={{ position: "fixed", right: 16, bottom: "calc(16px + env(safe-area-inset-bottom, 0px))", zIndex: 90, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
      {open && (
        <form onSubmit={send} role="dialog" aria-label="Send a suggestion" onKeyDown={(e) => { if (e.key === "Escape") close(); }}
          style={{ width: "min(350px, calc(100vw - 32px))", boxSizing: "border-box", background: "#fff", border: "1px solid var(--line)", borderTop: `4px solid ${ORANGE}`, borderRadius: 14, padding: 16, boxShadow: "0 14px 40px rgba(11,37,69,.28)" }}>
          <h2 style={{ font: `900 16px ${HEAD}`, color: NAVY }}>Suggest a change</h2>
          <div style={{ margin: "4px 0 12px", fontSize: 13, color: "var(--ink3)" }}>About this page: {pageName(pathname, players)}</div>
          <div role="group" aria-label="What it's about" style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            {Object.entries(SUGGESTION_KINDS).map(([k, label]) => <button key={k} type="button" className={`hp-pill${kind === k ? " on" : ""}`} aria-pressed={kind === k} onClick={() => setKind(k)} style={{ flex: 1 }}>{label}</button>)}
          </div>
          <textarea ref={box} className="hp-input" rows={5} maxLength={SUGGESTION_MAX} value={text} onChange={(e) => { setText(e.target.value); if (note) setNote(null); }} aria-label="Your suggestion"
            placeholder={kind === "layout" ? "What should look or work differently?" : "What should we add, fix or remove?"} style={{ resize: "vertical", fontSize: 16, fontWeight: 400, lineHeight: 1.45, display: "block" }} />
          <Notice kind={note?.kind}>{note?.text}</Notice>
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}><button className="hp-btn orange" disabled={busy || !text.trim()}>{busy ? "Sending…" : "Send"}</button></div>
        </form>
      )}
      <button ref={button} type="button" className="hp-btn orange" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} style={{ boxShadow: "0 6px 18px rgba(11,37,69,.3)" }}>{open ? "Close" : "Suggestions"}</button>
    </div>
  );
}
