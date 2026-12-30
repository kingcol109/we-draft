// src/hoops/admin/AdminMocks.jsx — write the weekly mock: the order (from the
// standings, a lottery run, or dragged), a player and note per pick.
// Contributors write drafts and mark them ready; an admin publishes.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { deleteMock, fetchMocks, fetchOrderConfig, fetchStandings, saveMock, useHoops } from "../lib/data";
import { MAIN_CLASS, TEAM, positionText } from "../lib/constants";
import { buildPicks, drawLottery, lotteryField } from "../lib/draftOrder";
import { createSim, cpuChoice, isDone, makePick } from "../lib/sim";
import LoadingSpinner from "../../components/LoadingSpinner";
import { Empty, Notice, SortableList, TeamLogo } from "../kit";

const newSeed = () => Math.floor(Math.random() * 2 ** 31);
const today = () => new Date().toLocaleDateString("en-US", { month: "long", day: "numeric" });
// Kept on the pick so an old mock still reads right if a player's later edited or deleted.
const snapshot = (p) => Object.fromEntries(["First", "Last", "Positions", "PosGroup", "School", "SchoolLogo", "SchoolLogoDark", "Headshot"].map((k) => [k, p[k] ?? ""]));

export default function AdminMocks() {
  const { boardFor, isAdmin } = useHoops();
  const board = useMemo(() => boardFor(MAIN_CLASS), [boardFor]);
  const [mocks, setMocks] = useState(null);
  const [mock, setMock] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => fetchMocks(true).then(setMocks).catch(() => { setMocks([]); setNote({ kind: "error", text: "The mocks didn't load." }); }), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const edit = (fields) => { setMock((m) => ({ ...m, ...fields })); setDirty(true); setNote(null); };

  const start = async () => {
    setBusy(true); setNote(null);
    try {
      const [standings, config] = await Promise.all([fetchStandings(), fetchOrderConfig(MAIN_CLASS)]);
      const f = lotteryField(standings);
      const lottery = f.lottery.map((t) => t.abbr);
      const rest = f.playoffs.map((t) => t.abbr);
      const { owners, forfeited, noFirst, noTop5 } = config;
      setMock({ year: MAIN_CLASS, title: `${MAIN_CLASS} NBA Mock Draft, ${today()}`, intro: "", status: "draft", lottery, field: f.lottery, rest, owners, forfeited, noFirst, noTop5, picks: buildPicks(lottery, rest, config).map((p) => ({ ...p, playerId: "", note: "" })) });
      setDirty(true);
    } catch (e) { setNote({ kind: "error", text: e.message }); }
    setBusy(false);
  };
  // A new order keeps each slot's player; the note goes, since it was about the old team.
  const reorder = (lottery) => {
    const old = Object.fromEntries(mock.picks.map((p) => [p.overall, p]));
    edit({ lottery, picks: buildPicks(lottery, mock.rest, mock).map((p) => { const o = old[p.overall]; return { ...p, playerId: o?.playerId || "", ...(o?.player ? { player: o.player } : {}), note: o?.team === p.team ? o.note : "" }; }) });
  };
  const written = mock?.picks.some((p) => p.note);
  const okToReorder = () => !written || window.confirm("Changing the order clears the notes on picks that change teams. Continue?");
  const setPick = (overall, fields) => edit({ picks: mock.picks.map((p) => (p.overall === overall ? { ...p, ...fields } : p)) });
  const choose = (overall, id) => { const p = board.find((x) => x.id === id); setPick(overall, { playerId: id, player: p ? snapshot(p) : null }); };
  const fill = () => {
    let s = createSim({ picks: mock.picks, board, seed: newSeed() });
    while (!isDone(s)) s = makePick(s, cpuChoice(s));
    edit({ picks: mock.picks.map((p, i) => { const id = s.picks[i]?.playerId; return id ? { ...p, playerId: id, player: snapshot(s.byId[id]), note: id === p.playerId ? p.note : "" } : p; }) });
  };
  const save = async (fields = {}) => {
    setBusy(true); setNote(null);
    try {
      const next = { ...mock, ...fields };
      const id = await saveMock(next);
      setMock({ ...next, id }); setDirty(false); await load();
      setNote({ kind: "ok", text: fields.status === "published" ? "Published." : fields.status === "draft" ? "Unpublished." : fields.ready ? "Saved and marked ready to publish." : fields.ready === false ? "Back to a work in progress." : "Saved." });
    } catch (e) { console.error(e); setNote({ kind: "error", text: "The mock didn't save. Try again." }); }
    setBusy(false);
  };
  const publish = () => {
    const empty = mock.picks.filter((p) => p.round === 1 && !p.playerId).length;
    if (window.confirm(`${empty ? `${empty} first-round picks have no player. ` : ""}Publish this mock to everyone with Hoops access?`)) save({ status: "published", ready: false, publishedMs: mock.publishedMs || Date.now() });
  };
  const remove = async (m) => { if (!window.confirm(`Delete "${m.title}"?`)) return; try { await deleteMock(m.id); await load(); } catch { setNote({ kind: "error", text: "That mock didn't get deleted." }); } };

  if (!mocks) return <LoadingSpinner size={36} minHeight="200px" />;
  if (!mock) return (
    <>
      <button type="button" className="hp-btn orange" disabled={busy || !board.length} onClick={start}>{busy ? "Loading the order…" : "New weekly mock"}</button>
      {!board.length && <p style={{ fontSize: 14, color: "#5b6b84" }}>Add {MAIN_CLASS} players before writing a mock.</p>}
      <Notice kind={note?.kind}>{note?.text}</Notice>
      <section className="hp-card" style={{ marginTop: 14 }}>
        {mocks.map((m) => <div key={m.id} className="hp-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 14px", flexWrap: "wrap" }}><span style={{ flex: "1 1 220px", fontWeight: 800 }}>{m.title}<span style={{ display: "block", fontSize: 12, color: "#5b6b84" }}>{m.status === "published" ? "Published" : m.ready ? <b style={{ color: "#1a6b34" }}>Ready to publish</b> : "Draft"}</span></span><Link className="hp-pill" to={`/hoops/mocks/${m.id}`}>View</Link>{(isAdmin || m.status !== "published") && <button type="button" className="hp-pill" onClick={() => { setMock(m); setDirty(false); setNote(null); }}>Edit</button>}{isAdmin && <button type="button" className="hp-btn danger" onClick={() => remove(m)}>Delete</button>}</div>)}
        {!mocks.length && <Empty title="No mocks yet">Start one and it'll save here as a draft.</Empty>}
      </section>
    </>
  );
  const used = new Set(mock.picks.map((p) => p.playerId).filter(Boolean));
  return (
    <>
      <div style={{ position: "sticky", top: 66, zIndex: 20, background: "#f4f6f9", padding: "10px 0", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" className="hp-btn ghost" onClick={() => { if (!dirty || window.confirm("Leave without saving?")) { setMock(null); setDirty(false); setNote(null); } }}>All mocks</button>
        <span style={{ flex: 1, fontSize: 14, color: "#5b6b84" }}>{dirty ? "Unsaved changes" : mock.status === "published" ? "Published" : mock.ready ? "Ready to publish" : "Saved draft"}</span>
        <button type="button" className="hp-btn" disabled={busy || !dirty} onClick={() => save()}>Save</button>
        {!isAdmin ? <button type="button" className={`hp-btn ${mock.ready ? "ghost" : "orange"}`} disabled={busy} onClick={() => save({ ready: !mock.ready })}>{mock.ready ? "Not ready yet" : "Ready to publish"}</button>
          : mock.status === "published" ? <button type="button" className="hp-btn ghost" disabled={busy} onClick={() => save({ status: "draft" })}>Unpublish</button> : <button type="button" className="hp-btn orange" disabled={busy} onClick={publish}>Publish</button>}
      </div>
      <Notice kind={note?.kind}>{note?.text}</Notice>
      <section className="hp-card" style={{ padding: 16, display: "grid", gap: 12, marginBottom: 14 }}>
        <label><span className="hp-label">Title</span><input className="hp-input" value={mock.title} onChange={(e) => edit({ title: e.target.value })} /></label>
        <label><span className="hp-label">Intro</span><textarea className="hp-input" rows={4} value={mock.intro} onChange={(e) => edit({ intro: e.target.value })} /></label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button type="button" className="hp-btn ghost" onClick={() => { if (okToReorder()) reorder(drawLottery(mock.field, Math.random, mock)); }}>Run the lottery</button><button type="button" className="hp-btn ghost" onClick={() => { if (!used.size || window.confirm("Replace the players already picked?")) fill(); }}>Fill with the sim</button></div>
        <details><summary style={{ cursor: "pointer", fontWeight: 800, color: "#0055a5" }}>Lottery order (picks 1–16)</summary><p style={{ fontSize: 13, color: "#5b6b84" }}>Starts by record, worst first. Round 2 follows it in reverse.</p><SortableList items={mock.lottery.map((id) => ({ id }))} label="team" onOrder={(ids) => { if (okToReorder()) reorder(ids); }} render={(t) => <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700 }}><TeamLogo abbr={t.id} size={26} />{TEAM[t.id].full}</span>} /></details>
      </section>
      {[1, 2].map((r) => <section key={r} className="hp-card" style={{ marginBottom: 14 }}><div className="hp-cardhead"><h2 style={{ font: "inherit" }}>Round {r}</h2></div>
        {mock.picks.filter((p) => p.round === r).map((p) => (
          <div key={p.overall} className="hp-row" style={{ display: "grid", gridTemplateColumns: "30px 36px minmax(0, 1fr)", gap: 10, padding: "11px 14px", alignItems: "start" }}>
            <b style={{ paddingTop: 10 }}>{p.overall}</b><TeamLogo abbr={p.team} size={34} />
            <div style={{ display: "grid", gap: 8 }}>
              <select className="hp-input" aria-label={`Pick ${p.overall}, ${TEAM[p.team].full}`} value={p.playerId} onChange={(e) => choose(p.overall, e.target.value)}><option value="">{TEAM[p.team].name}: select a player</option>{p.playerId && !board.some((x) => x.id === p.playerId) && <option value={p.playerId}>{p.player?.First} {p.player?.Last}</option>}{board.filter((x) => x.id === p.playerId || !used.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.rank}. {x.First} {x.Last}, {positionText(x)}{x.School ? `, ${x.School}` : ""}</option>)}</select>
              {p.playerId && <textarea className="hp-input" rows={r === 1 ? 3 : 2} aria-label={`Note for pick ${p.overall}`} placeholder={r === 1 ? "Why this pick?" : "Note (optional)"} value={p.note} onChange={(e) => setPick(p.overall, { note: e.target.value })} />}
            </div>
          </div>
        ))}</section>)}
    </>
  );
}
