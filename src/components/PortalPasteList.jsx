// src/components/PortalPasteList.jsx
//
// Add a list (user, 2027-01-02: "i am sure a bunch of smaller players have
// not been entered who should have been"): paste names from anywhere, see
// who's new, add them all at once. Admin → Go → Portal and the desktop
// Manual Entries tab. Reading the list: utils/portalPaste.js; the writes:
// utils/portalManualStore.js saveMany (a We-Draft player moves on his own
// record). onDone(saveMany's result).
import { useMemo, useState } from "react";
import { parsePortalList } from "../utils/portalPaste";
import { loadManual, manualKey, saveMany } from "../utils/portalManualStore";
import { portalMovePages, recachePages } from "../utils/recachePage";
import { portalTeamSlug } from "../utils/portalTeams";
import { big, BLUE, card, entryFor, field, GOLD, GREEN, Head, INK, markMoved, Note, POSITIONS, RED, SchoolSheet, SUB, TeamLogo, useGoPortal } from "./GoPortalParts";

const SAYS = { u: ["IN THE PORTAL", GOLD], c: ["COMMITTED", GREEN], w: ["WITHDREW", "#8a5a00"] };

export default function PortalPasteList({ onDone }) {
  const d = useGoPortal();
  const [text, setText] = useState("");
  const [read, setRead] = useState(null); // parsePortalList's, with the manual entries as they are
  const [off, setOff] = useState({}); // rows left out
  const [who, setWho] = useState({}); // row key → the one meant (two with one name)
  const [hand, setHand] = useState({}); // unknown row → { on, pos, from }
  const [picking, setPicking] = useState(null); // unknown row choosing his old school
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const check = async () => {
    setBusy(true); setMsg("");
    try {
      const manual = await loadManual();
      const r = parsePortalList(text, { players: d.pool.players, teams: d.pool.teams });
      setRead({ ...r, typed: new Set(Object.values(manual).filter((e) => e.st !== "w").map((e) => `${e.n}|${portalTeamSlug(e.from)}`.toLowerCase())) });
      setOff({}); setWho({}); setHand({});
    } catch (e) { setMsg(`Couldn't read the list: ${e.message}`); } finally { setBusy(false); }
  };
  // What each line changes, against the portal as it stands.
  const rows = useMemo(() => (read?.found || []).map((r) => {
    const p = r.players.length === 1 ? r.players[0] : r.players.find((x) => x.id === who[r.key]) || null;
    if (!p) return { ...r, p: null, kind: "ask" };
    const same = r.st === "w" ? !p.live : r.st === "u" ? p.live : p.live && p.realTo === r.to;
    return { ...r, p, kind: r.st === "c" && r.to === p.team ? "same" : same ? "same" : "new" };
  }), [read, who]);
  const fresh = rows.filter((r) => r.kind === "new");
  const ask = rows.filter((r) => r.kind === "ask");
  const same = rows.filter((r) => r.kind === "same");
  const unknown = (read?.unknown || []).map((r, i) => ({ ...r, i, pos: hand[i]?.pos ?? r.pos, from: hand[i]?.from ?? r.from, on: hand[i]?.on ?? false }))
    .filter((r) => !read.typed.has(`${r.name}|${r.from}`.toLowerCase()));
  const go = fresh.filter((r) => !off[r.key]);
  const byHand = unknown.filter((r) => r.on && r.pos && r.from);
  const n = go.length + byHand.length;

  const add = async () => {
    setBusy(true); setMsg("");
    try {
      const entries = [
        ...go.map((r) => entryFor(d, { p: r.p, st: r.st, to: d.schoolOf[r.to] || "" })),
        ...byHand.map((r) => entryFor(d, { hand: { n: r.name, pos: r.pos, from: d.schoolOf[r.from] }, st: r.st, to: d.schoolOf[r.to] || "" })),
      ];
      const r = await saveMany(entries, { board: d.board });
      const ok = new Set(r.players.map((p) => p.id));
      go.forEach((x) => { if (!x.p.wdId || ok.has(x.p.wdId)) markMoved(d, x.p, x.st, x.to); });
      recachePages(entries.flatMap((e) => portalMovePages({ from: e.from, to: e.st === "c" ? e.to : "", pos: e.pos, news: !!e.wd })).slice(0, 30));
      setMsg(`Added ${entries.length - r.failed}.${r.notes.length ? ` ${r.notes.join(" ")}` : ""}`);
      setRead(null); setText("");
      onDone?.(r, entries.map(manualKey));
    } catch (e) { setMsg(`Couldn't save: ${e.message}`); } finally { setBusy(false); }
  };

  const line = (r, p, right) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <TeamLogo d={d} slug={p.team} size={30} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 900, color: INK }}>{p.name}</div>
        <div style={{ fontSize: 13, fontWeight: 700, color: SUB }}><span style={{ color: GOLD, fontWeight: 900 }}>{p.stars}★</span> {p.sub || p.pos} · {d.schoolOf[p.team]}</div>
      </div>
      {right}
    </div>
  );
  const says = (r) => <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 900, color: SAYS[r.st][1], whiteSpace: "nowrap" }}>{SAYS[r.st][0]}{r.to && <TeamLogo d={d} slug={r.to} size={24} />}</span>;
  return (
    <div style={{ display: "grid", gap: 10, marginBottom: 14, fontFamily: "Arial, sans-serif" }}>
      <div style={card}>
        <div style={{ fontSize: 17, fontWeight: 900, color: INK }}>Add a list</div>
        <div style={{ fontSize: 13, fontWeight: 700, color: SUB, lineHeight: 1.45 }}>Paste names from anywhere. Commitments (“to Texas”) and withdrawals are read too. Nothing is saved until you check it.</div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label="Paste a list of players" placeholder={"Alabama:\nJohn Smith, WR\nMike Jones, CB, committed to Texas"} style={{ ...field, resize: "vertical", lineHeight: 1.4 }} />
        <button type="button" disabled={!d || busy || !text.trim()} onClick={check} style={{ ...big(BLUE), opacity: !d || busy || !text.trim() ? 0.5 : 1 }}>{d === null ? "Loading rosters…" : busy && !read ? "Reading…" : "Check the list"}</button>
        {d === false && <div style={{ color: RED, fontWeight: 800 }}>Couldn&apos;t load the rosters. Reload the page.</div>}
        {msg && <div role="status" style={{ fontWeight: 800, color: msg.startsWith("Couldn't") ? RED : GREEN }}>{msg}</div>}
      </div>
      {read && (
        <>
          {ask.length > 0 && <Head text={`Which one? · ${ask.length}`} />}
          {ask.map((r) => (
            <div key={r.key} style={card}>
              <div style={{ fontSize: 13, fontWeight: 700, color: SUB }}>“{r.line}”</div>
              {r.players.map((p) => <button key={p.id} type="button" onClick={() => setWho((w) => ({ ...w, [r.key]: p.id }))} style={{ ...big("#dfe5ee", false), textAlign: "left", padding: "8px 12px" }}>{line(r, p, null)}</button>)}
            </div>
          ))}
          <Head text={`New · ${fresh.length}`} />
          {!fresh.length && <Note>Nobody new on this list.</Note>}
          {fresh.map((r) => (
            <label key={r.key} style={{ ...card, display: "flex", alignItems: "center", cursor: "pointer", opacity: off[r.key] ? 0.5 : 1 }}>
              <input type="checkbox" checked={!off[r.key]} onChange={() => setOff((o) => ({ ...o, [r.key]: !o[r.key] }))} style={{ width: 24, height: 24, flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>{line(r, r.p, says(r))}</div>
            </label>
          ))}
          {unknown.length > 0 && <Head text={`Not on a roster we have · ${unknown.length}`} />}
          {unknown.map((r) => (
            <div key={r.i} style={card}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}><span style={{ flex: 1, fontSize: 16, fontWeight: 900, color: INK }}>{r.name}</span>{says(r)}</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: SUB }}>“{r.line}”</div>
              <div style={{ display: "grid", gridTemplateColumns: "88px minmax(0, 1fr) 88px", gap: 8 }}>
                <select value={r.pos} aria-label={`${r.name}'s position`} onChange={(e) => setHand((h) => ({ ...h, [r.i]: { ...r, pos: e.target.value } }))} style={{ ...field, padding: "0 8px" }}><option value="">Pos</option>{POSITIONS.map((x) => <option key={x}>{x}</option>)}</select>
                <button type="button" onClick={() => setPicking(r)} style={{ ...big("#7a8597", false), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.from ? d.schoolOf[r.from] : "Old school…"}</button>
                <button type="button" aria-pressed={r.on} disabled={!r.pos || !r.from} onClick={() => setHand((h) => ({ ...h, [r.i]: { ...r, on: !r.on } }))} style={{ ...big(GREEN, r.on), padding: 0, opacity: !r.pos || !r.from ? 0.4 : 1 }}>{r.on ? "✓ Add" : "Add"}</button>
              </div>
            </div>
          ))}
          {same.length > 0 && <details style={{ ...card, display: "block" }}><summary style={{ fontWeight: 900, color: SUB, cursor: "pointer" }}>Already in · {same.length}</summary><div style={{ marginTop: 8, fontSize: 14, fontWeight: 700, color: SUB, lineHeight: 1.6 }}>{same.map((r) => r.p.name).join(", ")}</div></details>}
          <button type="button" disabled={!n || busy} onClick={add} style={{ ...big(GREEN), minHeight: 54, position: "sticky", bottom: 10, opacity: !n || busy ? 0.55 : 1 }}>{busy ? "Saving…" : `Add ${n} player${n === 1 ? "" : "s"}`}</button>
        </>
      )}
      {picking && <SchoolSheet d={d} title={`${picking.name} is leaving…`} onClose={() => setPicking(null)} onSave={([slug]) => { const r = picking; setPicking(null); setHand((h) => ({ ...h, [r.i]: { ...r, from: slug } })); }} />}
    </div>
  );
}
