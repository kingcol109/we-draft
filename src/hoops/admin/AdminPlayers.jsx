// src/hoops/admin/AdminPlayers.jsx — the player list: search, set positions
// in place, edit everything, refresh stats.
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { deletePlayer, hoopsApi, savePlayer, useHoops } from "../lib/data";
import { CLASSES } from "../lib/constants";
import { Empty, Notice, PlayerLink, SchoolLogo } from "../kit";
import PlayerForm, { PositionPicker } from "./PlayerForm";

export default function AdminPlayers() {
  const { all, isAdmin, patchPlayer, reload } = useHoops();
  const [params, setParams] = useSearchParams();
  const editing = params.get("edit");
  // From To Do: finishing (or cancelling) goes back to its list.
  const navigate = useNavigate();
  const leave = () => (params.get("from") === "todo" ? navigate(`/hoops/admin/todo?job=info&class=${params.get("class") || ""}`, { replace: true }) : setParams({}));
  const [q, setQ] = useState("");
  const [year, setYear] = useState("");
  const [show, setShow] = useState("");
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const list = all.filter((p) => (!year || p.Eligible === year) && (!q || `${p.First} ${p.Last} ${p.School || ""}`.toLowerCase().includes(q.toLowerCase()))
    && (!show || (show === "pos" ? !p.Positions?.length : show === "hidden" ? p.Live === false : p.International)))
    .sort((a, b) => a.Last.localeCompare(b.Last));
  const missing = all.filter((p) => !p.Positions?.length).length;
  const positions = async (p, Positions) => {
    patchPlayer(p.id, { Positions }); setNote(null);
    try { await savePlayer(p.id, { Positions }); } catch { patchPlayer(p.id, { Positions: p.Positions }); setNote({ kind: "error", text: `${p.Last}'s position didn't save.` }); }
  };
  const stats = async () => {
    setBusy(true); setNote(null);
    try { const r = await hoopsApi("stats"); await reload(); setNote({ kind: r.failed.length ? "error" : "ok", text: `Updated stats for ${r.updated} of ${r.checked} players.${r.failed.length ? ` Some teams failed: ${r.failed[0]}` : ""}` }); }
    catch (e) { setNote({ kind: "error", text: e.message }); }
    setBusy(false);
  };
  const remove = async (p) => {
    if (!window.confirm(`Delete ${p.First} ${p.Last} and every evaluation of this player? This can't be undone.`)) return;
    try { await deletePlayer(p.id); await reload(); setParams({}); } catch { setNote({ kind: "error", text: "That player didn't get deleted." }); }
  };
  if (editing) {
    const p = all.find((x) => x.id === editing);
    if (!p) return <div className="hp-card"><Empty title="Player not found"><Link to="/hoops/admin/players">All players</Link></Empty></div>;
    return (
      <section className="hp-card"><div className="hp-cardhead"><h2 style={{ font: "inherit" }}>{p.First} {p.Last}</h2><Link to={`/hoops/player/${p.Slug}`} style={{ color: "#fff", fontSize: 12 }}>View page</Link></div>
        <Notice kind={note?.kind}>{note?.text}</Notice>
        <PlayerForm key={p.id} player={p} onCancel={leave} onSave={async (f) => { await savePlayer(p.id, f); patchPlayer(p.id, f); leave(); setNote({ kind: "ok", text: `${f.First} ${f.Last} saved.` }); }}>
          {isAdmin && <button type="button" className="hp-btn danger" onClick={() => remove(p)}>Delete player</button>}
        </PlayerForm></section>
    );
  }
  return (
    <>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <input className="hp-input" style={{ flex: "1 1 200px", width: "auto" }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player or school" aria-label="Search players" />
        <select className="hp-input" style={{ width: "auto" }} value={year} onChange={(e) => setYear(e.target.value)} aria-label="Draft class"><option value="">All classes</option>{CLASSES.map((c) => <option key={c}>{c}</option>)}</select>
        <select className="hp-input" style={{ width: "auto" }} value={show} onChange={(e) => setShow(e.target.value)} aria-label="Show"><option value="">Everyone</option><option value="pos">Needs a position ({missing})</option><option value="intl">International</option><option value="hidden">Hidden from the board</option></select>
        <button type="button" className="hp-btn" disabled={busy || !all.length} onClick={stats}>{busy ? "Updating…" : "Update all stats"}</button>
      </div>
      <Notice kind={note?.kind}>{note?.text}</Notice>
      <section className="hp-card">
        <div className="hp-cardhead"><h2 style={{ font: "inherit" }}>Players</h2><span style={{ fontSize: 12 }}>{list.length}</span></div>
        {list.map((p) => (
          <div key={p.id} className="hp-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 14px", flexWrap: "wrap" }}>
            <SchoolLogo p={p} size={28} /><span style={{ flex: "1 1 180px", minWidth: 0 }}><PlayerLink p={p} style={{ fontSize: 15 }} /><span style={{ display: "block", fontSize: 12, color: "#5b6b84" }}>{p.Eligible} · {p.School || "No team"}{p.Live === false ? " · Hidden" : ""}{!p.Positions?.length ? ` · Listed as ${p.PosGroup || "no position"}` : ""}</span></span>
            <PositionPicker value={p.Positions || []} label={`${p.First} ${p.Last} positions`} onChange={(v) => positions(p, v)} />
            <button type="button" className="hp-pill" aria-label={`Edit ${p.First} ${p.Last}`} onClick={() => setParams({ edit: p.id })}>Edit</button>
          </div>
        ))}
        {!list.length && <Empty title={all.length ? "No players match" : "No players yet"}>{all.length ? "Change the search or filters." : <Link to="/hoops/admin/add">Add the first ones</Link>}</Empty>}
      </section>
    </>
  );
}
