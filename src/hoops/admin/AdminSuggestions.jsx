// src/hoops/admin/AdminSuggestions.jsx — /hoops/admin/suggestions: what's
// come in from the Suggestions button, newest first. An admin marks each one
// done; contributors see the list and what's been done.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { deleteSuggestion, fetchNames, fetchSuggestions, setSuggestionDone, useHoops } from "../lib/data";
import { SUGGESTION_KINDS, pageName } from "../lib/suggestions";
import LoadingSpinner from "../../components/LoadingSpinner";
import { BLUE, Empty, Notice, ORANGE } from "../kit";

const when = (s) => s.createdAt?.toDate?.().toLocaleDateString("en-US", { month: "short", day: "numeric" }) || "";
export default function AdminSuggestions() {
  const { isAdmin, players } = useHoops();
  const [list, setList] = useState(null);
  const [names, setNames] = useState({});
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [kind, setKind] = useState("");
  useEffect(() => {
    let live = true;
    fetchSuggestions().then((l) => {
      if (!live) return undefined;
      setList(l);
      return fetchNames(l.map((s) => s.uid)).then((n) => live && setNames(n));
    }).catch((e) => { console.error(e); if (live) setFailed(true); });
    return () => { live = false; };
  }, []);
  if (failed) return <div className="hp-card"><Empty title="Suggestions didn't load">Reload the page to try again.</Empty></div>;
  if (!list) return <LoadingSpinner size={36} minHeight="200px" />;

  const mark = async (s, done) => {
    setError("");
    try { await setSuggestionDone(s.id, done); setList((l) => l.map((x) => (x.id === s.id ? { ...x, done } : x))); }
    catch (e) { console.error(e); setError("That didn't save. Try again."); }
  };
  const remove = async (s) => {
    if (!window.confirm("Delete this suggestion?")) return;
    setError("");
    try { await deleteSuggestion(s.id); setList((l) => l.filter((x) => x.id !== s.id)); }
    catch (e) { console.error(e); setError("That didn't delete. Try again."); }
  };
  const ofKind = list.filter((s) => !kind || s.kind === kind);
  const shown = ofKind.filter((s) => s.done === showDone);
  const open = ofKind.filter((s) => !s.done).length;
  return (
    <>
      <div role="group" aria-label="Type" style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        {[["", "All"], ...Object.entries(SUGGESTION_KINDS)].map(([k, label]) => <button key={label} type="button" className={`hp-pill${kind === k ? " on" : ""}`} aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>)}
      </div>
      <Notice>{error}</Notice>
      <section className="hp-card">
        <div className="hp-cardhead"><h2 style={{ font: "inherit" }}>Suggestions</h2>
          <span role="group" aria-label="Show" style={{ display: "flex", gap: 14 }}>{[[false, `Open (${open})`], [true, `Done (${ofKind.length - open})`]].map(([k, l]) => <button key={String(k)} type="button" aria-pressed={showDone === k} onClick={() => setShowDone(k)} style={{ background: "none", border: 0, borderBottom: `2px solid ${showDone === k ? ORANGE : "transparent"}`, color: "#fff", font: "800 12px Arial, sans-serif", padding: "4px 0", cursor: "pointer" }}>{l}</button>)}</span>
        </div>
        {shown.map((s) => (
          <div key={s.id} className="hp-row" style={{ display: "flex", alignItems: "flex-start", gap: 14, padding: "14px 16px", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 260px", minWidth: 0 }}>
              <div style={{ fontSize: 13, color: "#5b6b84" }}><b style={{ color: s.kind === "layout" ? BLUE : "#a34d00" }}>{SUGGESTION_KINDS[s.kind]}</b> · <Link to={s.page} style={{ color: BLUE, fontWeight: 700 }}>{pageName(s.page, players)}</Link> · {[names[s.uid], when(s)].filter(Boolean).join(", ")}</div>
              <p style={{ margin: "6px 0 0", fontSize: 15, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{s.text}</p>
            </div>
            {isAdmin && <span style={{ display: "flex", gap: 8 }}><button type="button" className="hp-pill" onClick={() => mark(s, !s.done)}>{s.done ? "Reopen" : "Mark done"}</button><button type="button" className="hp-pill" onClick={() => remove(s)}>Delete</button></span>}
          </div>
        ))}
        {!shown.length && <Empty title={showDone ? "Nothing done yet" : "No open suggestions"}>Send one with the Suggestions button in the corner of any page.</Empty>}
      </section>
    </>
  );
}
