// src/components/film/HsFilmTab.jsx
//
// Film Manager → HS Film (user, 2026-11-30): high school tape, tied to its
// players (utils/film/hsFilm.js). The files live in the film library's
// "HS Film" folder (C:\KC Holdings\KC Entertainment\HS Film): put them there
// in Explorer and Rescan, or drop them here (they're copied in — the folder
// needs write permission once, a click). Each file: its players (search We-
// Draft players or anyone with film), the year and a label ("Senior
// highlights", "vs. Katy"), saved as you go; ▶ previews it. Unassigned files
// come first. A player's HS film shows in his Game Review beside his college plays.
import { useEffect, useMemo, useState } from "react";
import { askWrite, canWrite, copyIntoHs, HS_FOLDER, loadHs, removeHs, saveHs, scanHs } from "../../utils/film/hsFilm";
import { indexPeople, person } from "../../utils/film/data";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const panel = { display: "grid", gap: 8, padding: 12, border: "1px solid #263247", borderRadius: 10, background: "#141c2b", minWidth: 0 };
const field = { minWidth: 0, border: "1px solid #334058", borderRadius: 8, padding: "6px 9px", fontSize: 13, boxSizing: "border-box", background: "#0f1726", color: "#e8edf5", colorScheme: "dark" };
const chip = (on, color = BLUE) => ({ border: `1px solid ${on ? color : "#334058"}`, background: on ? color : "#1b2538", color: on ? "#fff" : "#e8edf5", borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 800, cursor: "pointer" });
const btn = (on) => ({ border: `1px solid ${on ? BLUE : "#334058"}`, background: on ? BLUE : "#1b2538", color: "#fff", borderRadius: 8, padding: "6px 12px", fontWeight: 800, fontSize: 13, cursor: "pointer" });
const mb = (n) => (n ? `${(n / 1048576).toFixed(n > 104857600 ? 0 : 1)} MB` : "");
const YEARS = Array.from({ length: 8 }, (_, i) => String(new Date().getFullYear() - i));

// A player search for one file: chips for who's on it, a box to add more.
function PlayerPicker({ players, pool, onChange }) {
  const [q, setQ] = useState("");
  const ql = q.trim().toLowerCase();
  const found = ql.length < 2 ? [] : pool.filter((p) => !players.some((x) => x.key === p.key) && `${p.name} ${p.team} ${p.pos}`.toLowerCase().includes(ql)).slice(0, 8);
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
        {players.map((p) => (
          <span key={p.key} style={{ ...chip(true, "#15803d"), cursor: "default", display: "inline-flex", gap: 6, alignItems: "center" }}>
            {p.name}<span style={{ opacity: 0.75, fontWeight: 700 }}>{[p.pos, p.team].filter(Boolean).join(" · ")}</span>
            <button type="button" onClick={() => onChange(players.filter((x) => x.key !== p.key))} aria-label={`Take ${p.name} off`} style={{ border: "none", background: "none", color: "#fff", cursor: "pointer", padding: 0, fontWeight: 900 }}>✕</button>
          </span>
        ))}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={players.length ? "+ another player…" : "Whose film is this? Search a player…"} style={{ ...field, width: 240 }} />
      </div>
      {found.length > 0 && (
        <div style={{ display: "grid", gap: 3, maxWidth: 420 }}>
          {found.map((p) => (
            <button key={p.key} type="button" onClick={() => { onChange([...players, p]); setQ(""); }} style={{ textAlign: "left", border: "1px solid #263247", background: "#0f1726", color: "#e8edf5", borderRadius: 8, padding: "5px 9px", cursor: "pointer", fontSize: 13, fontWeight: 800 }}>
              + {p.name} <span style={{ color: "#8494ad", fontWeight: 700 }}>{[p.pos, p.team].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function HsFilmTab({ root, access, onAllow, wdPeople = [], filmPool = [] }) {
  const [films, setFilms] = useState(null); // saved entries { [id]: entry }
  const [files, setFiles] = useState(null); // on disk (null: not scanned / no folder)
  const [noFolder, setNoFolder] = useState(false);
  const [msg, setMsg] = useState("");
  const [preview, setPreview] = useState(null); // { id, url }
  const [writable, setWritable] = useState(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const ok = !!root && access === "granted";

  useEffect(() => { loadHs().then(setFilms).catch((e) => { setFilms({}); setMsg(`Couldn't load HS film: ${e.message}`); }); }, []);
  const scan = async () => {
    if (!ok) return;
    const found = await scanHs(root).catch(() => null);
    setNoFolder(!found);
    setFiles(found || []);
    setWritable(await canWrite(root).catch(() => false));
  };
  useEffect(() => { scan(); }, [ok]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url); }, [preview]);

  const pool = useMemo(() => {
    const m = new Map();
    [...filmPool, ...wdPeople].forEach((p) => { if (p?.key && !m.has(p.key)) m.set(p.key, p); });
    return [...m.values()];
  }, [filmPool, wdPeople]);

  // Disk + saved: every file on disk (its entry or a fresh one), then saved
  // entries whose file is gone (flagged). Unassigned first.
  const rows = useMemo(() => {
    const saved = films || {};
    const onDisk = (files || []).map((f) => ({ ...(saved[f.id] || { id: f.id, file: f.file, path: f.path, players: [], year: "", label: "" }), size: f.size, handle: f.handle, onDisk: true }));
    const gone = Object.values(saved).filter((e) => !(files || []).some((f) => f.id === e.id)).map((e) => ({ ...e, onDisk: false }));
    return [...onDisk, ...gone].sort((a, b) => (a.players?.length ? 1 : 0) - (b.players?.length ? 1 : 0) || String(a.path).localeCompare(String(b.path)));
  }, [films, files]);

  const save = async (row, patch) => {
    const entry = { id: row.id, file: row.file, path: row.path, size: row.size || 0, players: row.players || [], year: row.year || "", label: row.label || "", ...patch };
    entry.players = entry.players.map(person);
    setFilms((f) => ({ ...f, [row.id]: entry }));
    try {
      await saveHs(entry);
      if (patch.players) await indexPeople(entry.players); // they're findable as having film now
      setMsg("");
    } catch (e) { setMsg(`Couldn't save: ${e.message}`); }
  };
  const forget = async (row) => {
    setFilms((f) => { const n = { ...f }; delete n[row.id]; return n; });
    await removeHs(row.id).catch((e) => setMsg(`Couldn't remove: ${e.message}`));
  };
  const play = async (row) => {
    if (preview?.id === row.id) { setPreview(null); return; }
    const f = await row.handle?.getFile().catch(() => null);
    if (f) setPreview({ id: row.id, url: URL.createObjectURL(f) });
  };

  // Drop: copy each video into HS Film (unless it's already there).
  const drop = async (e) => {
    e.preventDefault();
    setOver(false);
    if (!ok) { setMsg("Allow the film folder first."); return; }
    if (!writable) { setMsg(`Click “Allow copying into ${HS_FOLDER}” first, then drop again.`); return; }
    const list = [...(e.dataTransfer?.files || [])].filter((f) => /\.(mp4|m4v|mov)$/i.test(f.name));
    if (!list.length) { setMsg("Only MP4 / MOV / M4V video files."); return; }
    setBusy(true);
    try {
      for (const f of list) {
        const there = (files || []).find((x) => x.file.toLowerCase() === f.name.toLowerCase() && x.size === f.size);
        if (there) continue; // eslint-disable-line no-continue
        setMsg(`Copying ${f.name} (${mb(f.size)})…`);
        await copyIntoHs(root, f); // eslint-disable-line no-await-in-loop
      }
      setMsg(`${list.length} file${list.length === 1 ? "" : "s"} in ${HS_FOLDER} — tie each to its player below.`);
      await scan();
    } catch (err) { setMsg(`Couldn't copy: ${err.message}`); }
    setBusy(false);
  };
  const allowWrite = async () => {
    try { setWritable(await askWrite(root)); } catch (err) { setMsg(err.message); }
  };

  if (!ok) {
    return (
      <div style={{ ...panel, padding: 24, textAlign: "center", fontWeight: 800, color: "#9fb0c8" }}>
        {root ? <>The film folder needs permission. <button type="button" style={btn(true)} onClick={onAllow}>Allow film folder</button></> : "Choose the film folder above (KC Entertainment) first."}
      </div>
    );
  }
  const unassigned = rows.filter((r) => r.onDisk && !(r.players || []).length).length;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
        style={{ ...panel, border: `2px dashed ${over ? GOLD : "#334058"}`, background: over ? "#2a2410" : "#141c2b", padding: 18, gridTemplateColumns: "1fr auto", alignItems: "center" }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 900 }}>🏫 Drop high school film here</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#9fb0c8", marginTop: 3 }}>
            {busy ? "Copying…" : `Copied into ${root.name}\\${HS_FOLDER} — or put files there in Explorer and Rescan. Then tie each one to its player.`}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {!writable && !noFolder && <button type="button" style={btn(true)} onClick={allowWrite}>Allow copying into {HS_FOLDER}</button>}
          <button type="button" style={btn(false)} onClick={scan}>Rescan</button>
        </div>
      </div>
      {noFolder && <div style={{ fontSize: 13, fontWeight: 800, color: "#f6c66b" }}>No “{HS_FOLDER}” folder in {root.name} — make one there in Explorer, then Rescan.</div>}
      {msg && <div style={{ fontSize: 12, fontWeight: 700, color: msg.startsWith("Couldn't") ? "#ff9b8f" : "#9fb0c8" }}>{msg}</div>}
      <div style={{ fontSize: 12, fontWeight: 800, color: "#8494ad" }}>
        {files === null || films === null ? "Loading…" : `${rows.filter((r) => r.onDisk).length} file${rows.length === 1 ? "" : "s"}${unassigned ? ` · ${unassigned} not tied to a player yet` : ""}`}
      </div>
      {rows.map((r) => (
        <div key={r.id} style={{ ...panel, borderColor: !r.onDisk ? "#7a2e24" : (r.players || []).length ? "#263247" : GOLD }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 14, fontWeight: 900, wordBreak: "break-all" }}>{r.path}</span>
            <span style={{ fontSize: 11, fontWeight: 800, color: "#8494ad" }}>{mb(r.size)}</span>
            {!r.onDisk && <span style={{ fontSize: 11, fontWeight: 900, color: "#ff9b8f" }}>Not in {HS_FOLDER} anymore</span>}
            <span style={{ flex: 1 }} />
            {r.onDisk && <button type="button" style={chip(preview?.id === r.id)} onClick={() => play(r)}>{preview?.id === r.id ? "■ Close" : "▶ Preview"}</button>}
            {films?.[r.id] && <button type="button" style={chip(false)} onClick={() => forget(r)} title="Forget its players / label (the file stays)">Clear</button>}
          </div>
          {preview?.id === r.id && <video src={preview.url} controls autoPlay muted style={{ width: "min(640px, 100%)", borderRadius: 8, background: "#000" }} />}
          <PlayerPicker players={r.players || []} pool={pool} onChange={(players) => save(r, { players })} />
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <select value={r.year || ""} onChange={(e) => save(r, { year: e.target.value })} style={field}>
              <option value="">Year…</option>
              {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <input defaultValue={r.label || ""} key={`${r.id}:${r.label || ""}`} onBlur={(e) => { if (e.target.value.trim() !== (r.label || "")) save(r, { label: e.target.value.trim() }); }}
              placeholder="Label — “Senior highlights”, “vs. Katy”…" style={{ ...field, flex: 1, minWidth: 220 }} />
          </div>
        </div>
      ))}
    </div>
  );
}
