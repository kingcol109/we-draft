// src/components/gameReview/useLiveDrop.js
//
// A player's Live Drop folder (utils/film/liveDrop.js) for Game Review: his
// takes, his edit (saved back to the folder a moment after each change), and
// the takes' Files. Shared by the studio (+ its Live Editor pop-out) and the
// graphics package's EDIT.
import { useCallback, useEffect, useRef, useState } from "react";
import { askWrite, canWrite, deleteTake, fileIn, listTakes, playerDir, readEdit, writeEdit } from "../../utils/film/liveDrop";
import { addTake, unseenTakes } from "../../utils/film/liveEdit";

export default function useLiveDrop(lib, who, { create = true } = {}) {
  const [dir, setDir] = useState(null);
  const [write, setWrite] = useState(false);
  const [takes, setTakes] = useState(null); // null: not read yet
  const [edit, setEditState] = useState(null);
  const [msg, setMsg] = useState("");
  const editRef = useRef(null);
  editRef.current = edit;
  const whoKey = who?.key || "";

  // The folder: his, in Live Drop (made when there's write; read-only finds an existing one).
  const open = useCallback(async (ask = false) => {
    if (!who) return null;
    const root = lib.root;
    if (!root || lib.access !== "granted") return null;
    let ok = await canWrite(root).catch(() => false);
    if (!ok && ask) ok = await askWrite(root).catch(() => false);
    setWrite(ok);
    const d = await playerDir(root, who, ok && create).catch(() => null);
    setDir(d);
    return d;
  }, [lib.root, lib.access, whoKey, create]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useCallback(async (d = dir) => {
    if (!d) { setTakes([]); return; }
    const [ts, ed] = await Promise.all([listTakes(d).catch(() => []), readEdit(d, who).catch(() => null)]);
    // Takes the edit hasn't seen go on the end (or replace their clip).
    let e = ed || { v: 1, clips: [] };
    const fresh = unseenTakes(e, ts);
    fresh.forEach((t) => { e = addTake(e, t); });
    e = { ...e, seen: ts.map((t) => t.stem) };
    setTakes(ts);
    setEditState(e);
    if (fresh.length && write) writeEdit(d, who, e).catch(() => {});
  }, [dir, write, whoKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setDir(null); setTakes(null); setEditState(null); if (who) open(false); }, [whoKey, lib.access]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (dir) refresh(dir); }, [dir]); // eslint-disable-line react-hooks/exhaustive-deps

  // Changing the edit saves it (a moment later, one write for a burst of changes).
  const saveT = useRef(null);
  const setEdit = useCallback((fn) => {
    setEditState((cur) => {
      const next = typeof fn === "function" ? fn(cur || { v: 1, clips: [] }) : fn;
      clearTimeout(saveT.current);
      saveT.current = setTimeout(() => {
        if (!dir) return;
        if (!write) { setMsg("Live Drop is read-only — click Allow Live Drop to save the edit."); return; }
        writeEdit(dir, who, next).then(() => setMsg("")).catch((e) => setMsg(`Couldn't save the edit: ${e.message}`));
      }, 600);
      return next;
    });
  }, [dir, write, whoKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(saveT.current), []);

  // Files, cached (a take's film / face cam).
  const files = useRef(new Map());
  useEffect(() => { files.current = new Map(); }, [dir]);
  const file = useCallback(async (name) => {
    if (!name) return null;
    if (!files.current.has(name)) files.current.set(name, fileIn(dir, name).catch(() => null));
    const f = await files.current.get(name);
    if (!f) files.current.delete(name);
    return f;
  }, [dir]);

  const removeTake = async (t) => {
    if (!dir || !write) return;
    await deleteTake(dir, t);
    files.current.delete(t.film);
    files.current.delete(t.face);
    setEdit((e) => ({ ...e, clips: (e.clips || []).filter((c) => c.take !== t.stem), seen: (e.seen || []).filter((s) => s !== t.stem) }));
    setTakes((ts) => (ts || []).filter((x) => x.stem !== t.stem));
  };

  return { dir, write, takes, edit, setEdit, msg, setMsg, open, refresh, file, removeTake };
}
