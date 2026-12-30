// src/hoops/admin/AdminUpkeep.jsx — the lists we keep up, for admins and
// contributors alike. Every change saves as it's made.
import { useState } from "react";
import { editTraits, useHoops } from "../lib/data";
import { addTrait, deleteTrait, renameTrait } from "../lib/traits";
import { Empty, NAVY, Notice } from "../kit";

export default function AdminUpkeep() {
  return <TraitList />;
}

function TraitList() {
  const { traits, setTraits, evals } = useHoops();
  const [open, setOpen] = useState(traits[0].name);
  const [adding, setAdding] = useState("");
  const [editing, setEditing] = useState(null); // { id, name }
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const group = traits.find((g) => g.name === open) || traits[0];
  const uses = (id) => evals.filter((e) => e.strengths?.includes(id) || e.weaknesses?.includes(id)).length;
  const run = async (change, done) => {
    setBusy(true); setNote(null);
    let ok = false;
    try { setTraits(await editTraits(change)); setNote({ kind: "ok", text: done }); ok = true; }
    catch (e) { if (e.code) console.error(e); setNote({ kind: "error", text: e.code ? "That didn't save. Try again." : e.message }); }
    setBusy(false);
    return ok;
  };
  const add = async (e) => {
    e.preventDefault();
    if (await run((g) => addTrait(g, group.name, adding), `${adding.trim()} added to ${group.name}.`)) setAdding("");
  };
  const rename = async (e) => {
    e.preventDefault();
    const old = group.traits.find((t) => t.id === editing.id)?.name;
    if (editing.name.trim() === old) { setEditing(null); return; }
    if (await run((g) => renameTrait(g, group.name, editing.id, editing.name), `${old} is now ${editing.name.trim()}.`)) setEditing(null);
  };
  const remove = (t) => {
    const n = uses(t.id);
    if (window.confirm(`Delete ${t.name}?${n ? ` It's in ${n} ${n === 1 ? "evaluation" : "evaluations"} and will come off ${n === 1 ? "it" : "them"}.` : ""}`)) run((g) => deleteTrait(g, group.name, t.id), `${t.name} deleted.`);
  };
  return (
    <>
      <h2 style={{ fontSize: 18, color: NAVY }}>Traits</h2>
      <p style={{ margin: "6px 0 12px", fontSize: 14, color: "#5b6b84" }}>What evaluators pick from as strengths and weaknesses. Renaming one updates every evaluation that uses it.</p>
      <div role="group" aria-label="Trait group" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {traits.map((g) => <button type="button" key={g.name} className={`hp-pill${g === group ? " on" : ""}`} aria-pressed={g === group} onClick={() => { setOpen(g.name); setEditing(null); setNote(null); }}>{g.name} {g.traits.length}</button>)}
      </div>
      <form onSubmit={add} style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <input className="hp-input" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder={`Add to ${group.name}`} aria-label={`New ${group.name} trait`} maxLength={40} />
        <button className="hp-btn orange" disabled={busy || !adding.trim()}>Add</button>
      </form>
      <Notice kind={note?.kind}>{note?.text}</Notice>
      <section className="hp-card">
        <div className="hp-cardhead"><h3 style={{ font: "inherit" }}>{group.name}</h3></div>
        {group.traits.map((t) => (editing?.id === t.id ? (
          <form key={t.id} onSubmit={rename} className="hp-row" style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px" }}>
            <input className="hp-input" style={{ flex: 1, minWidth: 0 }} autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); }} aria-label={`New name for ${t.name}`} maxLength={40} />
            <button className="hp-pill on" disabled={busy || !editing.name.trim()}>Save</button>
            <button type="button" className="hp-pill" onClick={() => setEditing(null)}>Cancel</button>
          </form>
        ) : (
          <div key={t.id} className="hp-row" style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 14px" }}>
            <b style={{ flex: 1, minWidth: 0, fontSize: 15, overflowWrap: "anywhere" }}>{t.name}</b>
            <button type="button" className="hp-pill" disabled={busy} aria-label={`Rename ${t.name}`} onClick={() => { setEditing({ ...t }); setNote(null); }}>Rename</button>
            <button type="button" className="hp-pill" style={{ color: "#b3261e" }} disabled={busy} aria-label={`Delete ${t.name}`} onClick={() => remove(t)}>Delete</button>
          </div>
        )))}
        {!group.traits.length && <Empty title={`No ${group.name} traits`}>Add one above.</Empty>}
      </section>
    </>
  );
}
