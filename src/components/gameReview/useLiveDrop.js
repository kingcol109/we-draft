// src/components/gameReview/useLiveDrop.js
//
// A player's Live Drop folder (utils/film/liveDrop.js) for Game Review: his
// takes, his edit (saved back to the folder a moment after each change), and
// the takes' Files. Shared by the studio (+ its Live Editor pop-out) and the
// graphics package's EDIT.
import { useCallback, useEffect, useRef, useState } from "react";
import { askWrite, canWrite, deleteTake, fileIn, listTakes, playerDir, readEdit, writeEdit } from "../../utils/film/liveDrop";
import { addTake, unseenTakes } from "../../utils/film/liveEdit";
import { fitToMedia } from "../../utils/film/gaplessPlayer";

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

  // Takes still being saved (stopped, files not closed yet): already in the
  // edit and the takes, but their files aren't readable until saved().
  const pending = useRef(new Map()); // stem → take
  const busy = useRef(new Set()); // file names not readable yet
  const [saving, setSaving] = useState([]);

  const refresh = useCallback(async (d = dir) => {
    if (!d) { setTakes([]); return; }
    const [disk, ed] = await Promise.all([listTakes(d).catch(() => []), readEdit(d, who).catch(() => null)]);
    const ts = [...disk, ...[...pending.current.values()].filter((p) => !disk.some((t) => t.stem === p.stem))];
    // Takes the edit hasn't seen go on the end (or replace their clip).
    let e = ed || { v: 1, clips: [] };
    const fresh = unseenTakes(e, ts);
    fresh.forEach((t) => { e = addTake(e, t); });
    e = { ...e, seen: ts.map((t) => t.stem) };
    setTakes(ts);
    setEditState(e);
    if (fresh.length && write) writeEdit(d, who, e).catch(() => {});
    // Each take's real length (the files, not the stopwatch): clips at a take's end end where it does.
    const saved = ts.filter((t) => !pending.current.has(t.stem));
    const fit = await fitToMedia({ clips: e.clips, takes: saved, file: (n) => fileIn(d, n) }).catch(() => null);
    if (!fit) return;
    const real = Object.fromEntries(fit.takes.map((t) => [t.stem, t.dur]));
    setTakes((cur) => (cur || []).map((t) => (real[t.stem] != null ? { ...t, dur: real[t.stem] } : t)));
    if (fit.changed) {
      setEditState((cur) => {
        const next = { ...cur, clips: (cur?.clips || []).map((c) => (c.take && real[c.take] != null && c.out > real[c.take] + 0.002 && real[c.take] - c.in >= 0.1 ? { ...c, out: real[c.take] } : c)) };
        if (write) writeEdit(d, who, next).catch(() => {});
        return next;
      });
    }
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
    if (!name || busy.current.has(name)) return null;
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

  // The studio's Stop: the take (recorder's take.final) goes into the edit
  // and the takes now; saved() lets its files be read once they're closed.
  const addPending = (t) => {
    if (!t?.stem) return;
    pending.current.set(t.stem, t);
    [t.film, t.face].filter(Boolean).forEach((n) => { busy.current.add(n); files.current.delete(n); });
    setSaving((s) => [...s.filter((x) => x !== t.stem), t.stem]);
    setTakes((ts) => [...(ts || []).filter((x) => x.stem !== t.stem), t]);
    setEdit((e) => {
      if (!unseenTakes(e, [t]).length) return e;
      const next = addTake(e, t);
      return { ...next, seen: [...new Set([...(e.seen || []), t.stem])] };
    });
  };
  const saved = (t, ok = true) => {
    if (!t?.stem) return;
    pending.current.delete(t.stem);
    [t.film, t.face].filter(Boolean).forEach((n) => { busy.current.delete(n); files.current.delete(n); });
    setSaving((s) => s.filter((x) => x !== t.stem));
    if (!ok) setEdit((e) => ({ ...e, clips: (e.clips || []).filter((c) => c.take !== t.stem) }));
    refresh();
  };

  return { dir, write, takes, edit, setEdit, msg, setMsg, open, refresh, file, removeTake, saving, addPending, saved };
}
