// src/components/studio/LiveDropWipe.jsx
//
// Admin → Videos → Wipe Live Drop (user, 2026-12-04): clear out Live Drop
// (C:\KC Holdings\KC Entertainment\Live Drop — utils/film/liveDrop.js).
// Every video in it, in every folder (a player's Game Review takes, a team's
// NFL Drafthouse takes, a school's Recruiting Wrap-Up takes …), listed with a
// checkbox, all checked to start; uncheck the ones to keep.
//
// Deleting: each checked video; a take's log (its "… take N.json") once none
// of that take's videos are left; then every folder with no video left
// anywhere under it goes whole (edits, logs and all). A kept video keeps its
// folder and everything beside it.
import { useEffect, useMemo, useState } from "react";
import useFilmRoot from "../../utils/film/useFilmRoot";
import { askWrite, liveDropDir } from "../../utils/film/liveDrop";

const VIDEO = /\.(mp4|webm|mov|mkv|m4v)$/i;
const UI_BLUE = "#0055a5";
const RED = "#b91c1c";
const mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${Math.max(0.1, n / 1e6).toFixed(1)} MB`);
const day = (ms) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
const stemOf = (name) => name.match(/^(.* take \d+)(?: facecam)?\.[^.]+$/)?.[1] || null;

// Every video under Live Drop: { id, dir, name, path ("Player\\Package"), top, size, at }.
async function scan(top) {
  const out = [];
  const walk = async (dir, path) => {
    // eslint-disable-next-line no-restricted-syntax
    for await (const [name, h] of dir.entries()) {
      if (h.kind === "directory") await walk(h, [...path, name]); // eslint-disable-line no-await-in-loop
      else if (VIDEO.test(name)) {
        const f = await h.getFile().catch(() => null); // eslint-disable-line no-await-in-loop
        out.push({ id: [...path, name].join("\\"), dir, name, path: path.join("\\"), top: path[0] || "(Live Drop)", size: f?.size || 0, at: f?.lastModified || 0 });
      }
    }
  };
  await walk(top, []);
  return out.sort((a, b) => a.top.localeCompare(b.top) || a.path.localeCompare(b.path) || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

// Has a video anywhere under it?
async function hasVideo(dir) {
  // eslint-disable-next-line no-restricted-syntax
  for await (const [name, h] of dir.entries()) {
    if (h.kind === "file" ? VIDEO.test(name) : await hasVideo(h)) return true; // eslint-disable-line no-await-in-loop
  }
  return false;
}

export default function LiveDropWipe({ onClose }) {
  const lib = useFilmRoot();
  const [items, setItems] = useState(null); // null = loading
  const [checked, setChecked] = useState(() => new Set());
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  // The film folder, usable — or null (the gate above asks for it).
  const folder = async () => {
    if (!lib.root) return null;
    const a = lib.access === "granted" ? "granted" : await lib.ask(lib.root);
    return a === "granted" ? lib.root : null;
  };
  const load = async () => {
    setItems(null);
    const root = await folder();
    if (!root) { setItems([]); return; }
    const top = await liveDropDir(root, false);
    if (!top) { setItems([]); setMsg("There's no Live Drop folder yet."); return; }
    const list = await scan(top).catch((e) => { setMsg(e.message); return []; });
    setItems(list);
    setChecked(new Set(list.map((x) => x.id)));
  };
  useEffect(() => { if (lib.root && lib.access === "granted") load(); }, [lib.root, lib.access]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const m = new Map();
    (items || []).forEach((x) => { if (!m.has(x.top)) m.set(x.top, []); m.get(x.top).push(x); });
    return [...m.entries()];
  }, [items]);
  const pick = (items || []).filter((x) => checked.has(x.id));
  const bytes = pick.reduce((s, x) => s + x.size, 0);
  const toggle = (ids, on) => setChecked((prev) => { const n = new Set(prev); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });

  const wipe = async () => {
    if (!pick.length) return;
    const keep = (items || []).length - pick.length;
    if (!window.confirm(`Delete ${pick.length} video${pick.length === 1 ? "" : "s"} (${mb(bytes)}) from Live Drop${keep ? ` and keep ${keep}` : ""}?\n\nTheir take logs and edits go with them. This can't be undone.`)) return;
    const root = await folder();
    if (!root || !(await askWrite(root))) { setMsg("Chrome didn't allow deleting in Live Drop — try again and click Allow."); return; }
    setBusy("Deleting…");
    let gone = 0;
    const failed = [];
    for (const x of pick) {
      try { await x.dir.removeEntry(x.name); gone += 1; } catch (e) { failed.push(x.id); } // eslint-disable-line no-await-in-loop
    }
    // A take's log, once none of that take's videos are left beside it.
    const left = new Set((items || []).filter((x) => !checked.has(x.id) || failed.includes(x.id)).map((x) => `${x.path}|${stemOf(x.name)}`));
    const logs = new Map();
    pick.forEach((x) => { const s = stemOf(x.name); if (s && !left.has(`${x.path}|${s}`)) logs.set(`${x.path}|${s}`, { dir: x.dir, name: `${s}.json` }); });
    for (const l of logs.values()) await l.dir.removeEntry(l.name).catch(() => {}); // eslint-disable-line no-await-in-loop
    // Folders with no video left anywhere under them go whole.
    const top = await liveDropDir(root, false);
    let folders = 0;
    const prune = async (dir) => {
      const subs = [];
      // eslint-disable-next-line no-restricted-syntax
      for await (const [name, h] of dir.entries()) if (h.kind === "directory") subs.push([name, h]);
      for (const [name, h] of subs) {
        if (await hasVideo(h)) { await prune(h); continue; } // eslint-disable-line no-await-in-loop, no-continue
        try { await dir.removeEntry(name, { recursive: true }); folders += 1; } catch { /* in use — leave it */ } // eslint-disable-line no-await-in-loop
      }
    };
    if (top) await prune(top);
    setBusy("");
    setMsg(`Deleted ${gone} video${gone === 1 ? "" : "s"}${folders ? ` and ${folders} emptied folder${folders === 1 ? "" : "s"}` : ""}.${failed.length ? ` ${failed.length} couldn't be deleted (open in another tab?).` : ""}`);
    await load();
  };

  const btn = (bg, fg = "#fff") => ({ border: `2px solid ${bg}`, background: bg, color: fg, borderRadius: 8, padding: "7px 14px", fontWeight: 900, fontSize: 13, cursor: "pointer" });
  return (
    <div role="dialog" aria-label="Wipe Live Drop" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(8,14,26,0.55)", display: "grid", placeItems: "center", padding: 16 }}>
      <div style={{ width: "min(760px, 100%)", maxHeight: "88vh", display: "grid", gridTemplateRows: "auto minmax(0, 1fr) auto", background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <div style={{ padding: "14px 18px", borderBottom: "1px solid #e3e8ef", display: "grid", gap: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ flex: 1, fontSize: 18, fontWeight: 900, color: "#1c2330" }}>🗑 Wipe Live Drop</div>
            <button type="button" onClick={onClose} disabled={!!busy} style={{ ...btn("#fff", "#3a4352"), borderColor: "#cfd7e3" }}>Close</button>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#5a6475" }}>Every video in C:\KC Holdings\KC Entertainment\Live Drop. Uncheck any you want to keep — the rest are deleted with their take logs and edits.</div>
        </div>

        <div style={{ overflowY: "auto", padding: "10px 18px" }}>
          {lib.gate ? (
            <div style={{ padding: 20, textAlign: "center", display: "grid", gap: 8, justifyItems: "center" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#5a6475" }}>{lib.gate.hint}</div>
              <button type="button" onClick={lib.gate.go} style={btn(UI_BLUE)}>{lib.gate.label}</button>
            </div>
          ) : items === null ? (
            <div style={{ padding: 20, textAlign: "center", color: "#8a94a6", fontWeight: 800 }}>Reading Live Drop…</div>
          ) : !items.length ? (
            <div style={{ padding: 20, textAlign: "center", color: "#5a6475", fontWeight: 800 }}>Live Drop has no videos. 🎉</div>
          ) : groups.map(([top, list]) => {
            const ids = list.map((x) => x.id);
            const on = ids.filter((id) => checked.has(id)).length;
            return (
              <div key={top} style={{ marginBottom: 12, border: "1px solid #e3e8ef", borderRadius: 10, overflow: "hidden" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: "#f4f7fb", cursor: "pointer", fontWeight: 900, fontSize: 14, color: "#1c2330" }}>
                  <input type="checkbox" checked={on === ids.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < ids.length; }} onChange={(e) => toggle(ids, e.target.checked)} />
                  <span style={{ flex: 1 }}>📁 {top}</span>
                  <span style={{ fontSize: 12, color: "#5a6475" }}>{on}/{ids.length} · {mb(list.reduce((s, x) => s + x.size, 0))}</span>
                </label>
                {list.map((x) => (
                  <label key={x.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 12px 6px 32px", borderTop: "1px solid #eef1f5", cursor: "pointer", fontSize: 13, background: checked.has(x.id) ? "#fff" : "#f0fdf4" }}>
                    <input type="checkbox" checked={checked.has(x.id)} onChange={(e) => toggle([x.id], e.target.checked)} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontWeight: 800, color: "#1c2330", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={x.id}>{x.name}</span>
                      {x.path !== top && <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#8a94a6" }}>{x.path.split("\\").slice(1).join(" \\ ")}</span>}
                    </span>
                    {!checked.has(x.id) && <span style={{ fontSize: 11, fontWeight: 900, color: "#15803d" }}>KEEP</span>}
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#5a6475", whiteSpace: "nowrap" }}>{day(x.at)}</span>
                    <span style={{ fontSize: 12, fontWeight: 800, color: "#3a4352", minWidth: 64, textAlign: "right", whiteSpace: "nowrap" }}>{mb(x.size)}</span>
                  </label>
                ))}
              </div>
            );
          })}
        </div>

        <div style={{ padding: "12px 18px", borderTop: "1px solid #e3e8ef", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {items?.length > 0 && (
            <>
              <button type="button" onClick={() => toggle(items.map((x) => x.id), true)} style={{ ...btn("#fff", UI_BLUE), borderColor: UI_BLUE, padding: "5px 10px", fontSize: 12 }}>Check all</button>
              <button type="button" onClick={() => toggle(items.map((x) => x.id), false)} style={{ ...btn("#fff", UI_BLUE), borderColor: UI_BLUE, padding: "5px 10px", fontSize: 12 }}>Uncheck all</button>
            </>
          )}
          <span style={{ flex: 1, fontSize: 12, fontWeight: 800, color: msg ? "#15803d" : "#5a6475" }}>{busy || msg || lib.msg}</span>
          <button type="button" onClick={wipe} disabled={!pick.length || !!busy} style={{ ...btn(RED), opacity: !pick.length || busy ? 0.45 : 1, cursor: !pick.length || busy ? "default" : "pointer" }}>
            Delete {pick.length} video{pick.length === 1 ? "" : "s"}{pick.length ? ` · ${mb(bytes)}` : ""}
          </button>
        </div>
      </div>
    </div>
  );
}
