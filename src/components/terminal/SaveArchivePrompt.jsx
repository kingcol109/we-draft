// src/components/terminal/SaveArchivePrompt.jsx — saving over an existing
// evaluation in We-Draft+ first asks whether to archive the old one (user,
// 2026-12-05). "Archive & save" keeps the last save in the Archive tab
// (named, optional) and then saves; "Just save" overwrites; Cancel keeps
// editing. Enter = Archive & save, Escape = Cancel.
import React, { useEffect, useState } from "react";
import { T, GradePill } from "./theme";

export default function SaveArchivePrompt({ old, next, onArchiveSave, onJustSave, onCancel, isMobile }) {
  const [name, setName] = useState("");
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  const changed = (old?.grade || "") !== (next?.grade || "");
  return (
    <div onClick={onCancel} style={{ position: "fixed", inset: 0, zIndex: 2600, background: "rgba(3,5,10,.72)", display: "flex", alignItems: isMobile ? "flex-end" : "center", justifyContent: "center", padding: isMobile ? 0 : 20 }}>
      <div role="dialog" aria-label="Archive your old evaluation?" onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 460, background: T.panel, border: `1px solid ${T.line2}`, borderRadius: isMobile ? "18px 18px 0 0" : 18, padding: 20, color: T.text, fontFamily: T.body, boxShadow: "0 24px 60px rgba(0,0,0,.55)" }}>
        <div style={{ fontWeight: 800, fontSize: 18 }}>Archive your old evaluation?</div>
        <div style={{ fontSize: 13.5, color: T.dim, marginTop: 6, lineHeight: 1.45 }}>
          Saving replaces your current evaluation. Archive it first to keep a copy and see how your grade moves over time.
        </div>
        {(old?.grade || next?.grade) && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14, padding: "10px 12px", background: T.panel2, borderRadius: 12, fontSize: 13 }}>
            <span style={{ color: T.faint }}>Grade</span>
            <GradePill grade={old?.grade || "Watchlist"} size="sm" />
            {changed && <><span style={{ color: T.faint }}>→</span><GradePill grade={next?.grade || "Watchlist"} size="sm" /></>}
            <span style={{ color: T.dim }}>{changed ? "changing" : "unchanged"}</span>
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); onArchiveSave(name); }}>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60}
            placeholder="Name the archive (optional) — e.g. Preseason"
            style={{ width: "100%", boxSizing: "border-box", marginTop: 14, padding: "10px 12px", fontSize: 13.5 }} />
          <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <button type="button" className="st-btn st-btn-ghost" onClick={onCancel}>Cancel</button>
            <button type="button" className="st-btn" onClick={onJustSave}>Just save</button>
            <button type="submit" className="st-btn st-btn-gold">Archive &amp; save</button>
          </div>
        </form>
      </div>
    </div>
  );
}
