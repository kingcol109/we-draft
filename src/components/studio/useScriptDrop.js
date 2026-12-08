// src/components/studio/useScriptDrop.js
//
// The EDIT studio's recorded face cam takes (user, 2026-12-01), the same
// shape as Game Review's useLiveDrop so its Live Editor pop-out works on them
// unchanged: { dir, write, takes, edit, setEdit, msg, open, refresh, file,
// removeTake, saving, addPending, saved }.
//
// Differences: the folder is Live Drop\{Player}\{Portal Breakdown | Draft
// Breakdown | Draft Reaction} (so Game Review never sees these takes), the
// edit is "{Player} {folder} edit.json" in it, and a take goes into the edit
// in SCRIPT ORDER for its part (utils/studio/scriptTakes.js) instead of on
// the end.
import { useCallback, useEffect, useRef, useState } from "react";
import { askWrite, canWrite, deleteTake, fileIn, listTakes, playerDir } from "../../utils/film/liveDrop";
import { unseenTakes } from "../../utils/film/liveEdit";
import { addPartTake } from "../../utils/studio/scriptTakes";
import { fitToMedia } from "../../utils/film/gaplessPlayer";

const MODE_FOLDER = { draft: "Draft Breakdown", portal: "Portal Breakdown", reaction: "Draft Reaction", wrapup: "Recruiting Wrap-Up", drafthouse: "NFL Drafthouse", drafthousemock: "NFL Drafthouse Mock", lottery: "Draft Lottery" };
export const modeFolder = (mode) => MODE_FOLDER[mode] || MODE_FOLDER.draft;

async function readJson(dir, name) {
  try { return JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text()); } catch { return null; }
}

/** root / access: the film library folder (Live Drop is inside it). order: the script's part ids. */
export default function useScriptDrop({ root, access, who, mode, order }) {
  const folder = modeFolder(mode);
  const editName = `${who.name} ${folder} edit.json`;
  const [dir, setDir] = useState(null);
  const [write, setWrite] = useState(false);
  const [takes, setTakes] = useState(null);
  const [edit, setEditState] = useState(null);
  const [msg, setMsg] = useState("");
  const orderRef = useRef(order);
  orderRef.current = order;

  const open = useCallback(async (ask = false) => {
    if (!root || access !== "granted") return null;
    let ok = await canWrite(root).catch(() => false);
    if (!ok && ask) ok = await askWrite(root).catch(() => false);
    setWrite(ok);
    const pd = await playerDir(root, who, ok).catch(() => null);
    const d = pd ? await pd.getDirectoryHandle(folder, { create: ok }).catch(() => null) : null;
    setDir(d);
    return d;
  }, [root, access, who.key, who.name, folder]); // eslint-disable-line react-hooks/exhaustive-deps

  const pending = useRef(new Map());
  const busy = useRef(new Set());
  const [saving, setSaving] = useState([]);
  const writeEdit = (d, e) => d.getFileHandle(editName, { create: true })
    .then((h) => h.createWritable())
    .then(async (w) => { await w.write(JSON.stringify({ ...e, v: 1, player: who, folder, updatedAt: Date.now() }, null, 1)); await w.close(); });

  const refresh = useCallback(async (d = dir) => {
    if (!d) { setTakes([]); return; }
    const [disk, ed] = await Promise.all([listTakes(d).catch(() => []), readJson(d, editName)]);
    const ts = [...disk, ...[...pending.current.values()].filter((p) => !disk.some((t) => t.stem === p.stem))];
    let e = ed || { v: 1, clips: [] };
    const fresh = unseenTakes(e, ts);
    fresh.forEach((t) => { e = addPartTake(e, t, orderRef.current); });
    e = { ...e, seen: ts.map((t) => t.stem) };
    setTakes(ts);
    setEditState(e);
    if (fresh.length && write) writeEdit(d, e).catch(() => {});
    // Each take's real length (the files, not the stopwatch): clips at a take's end end where it does.
    const saved = ts.filter((t) => !pending.current.has(t.stem));
    const fit = await fitToMedia({ clips: e.clips, takes: saved, file: (n) => fileIn(d, n) }).catch(() => null);
    if (!fit) return;
    const real = Object.fromEntries(fit.takes.map((t) => [t.stem, t.dur]));
    setTakes((cur) => (cur || []).map((t) => (real[t.stem] != null ? { ...t, dur: real[t.stem] } : t)));
    if (fit.changed) {
      setEditState((cur) => {
        const next = { ...cur, clips: (cur?.clips || []).map((c) => (c.take && real[c.take] != null && c.out > real[c.take] + 0.002 && real[c.take] - c.in >= 0.1 ? { ...c, out: real[c.take] } : c)) };
        if (write) writeEdit(d, next).catch(() => {});
        return next;
      });
    }
  }, [dir, write, editName]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setDir(null); setTakes(null); setEditState(null); open(false); }, [who.key, access, folder]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (dir) refresh(dir); }, [dir]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveT = useRef(null);
  const setEdit = useCallback((fn) => {
    setEditState((cur) => {
      const next = typeof fn === "function" ? fn(cur || { v: 1, clips: [] }) : fn;
      clearTimeout(saveT.current);
      saveT.current = setTimeout(() => {
        if (!dir) return;
        if (!write) { setMsg("Live Drop is read-only — click Allow Live Drop to save the edit."); return; }
        writeEdit(dir, next).then(() => setMsg("")).catch((er) => setMsg(`Couldn't save the edit: ${er.message}`));
      }, 600);
      return next;
    });
  }, [dir, write, editName]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(saveT.current), []);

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
    setEdit((e) => ({ ...e, clips: (e.clips || []).filter((c) => c.take !== t.stem), seen: (e.seen || []).filter((s) => s !== t.stem) }));
    setTakes((ts) => (ts || []).filter((x) => x.stem !== t.stem));
  };

  // Stop: the take is in the edit at once; its file reads once it's closed (saved()).
  const addPending = (t) => {
    if (!t?.stem) return;
    pending.current.set(t.stem, t);
    [t.film, t.face].filter(Boolean).forEach((n) => { busy.current.add(n); files.current.delete(n); });
    setSaving((s) => [...s.filter((x) => x !== t.stem), t.stem]);
    setTakes((ts) => [...(ts || []).filter((x) => x.stem !== t.stem), t]);
    setEdit((e) => ({ ...addPartTake(e, t, orderRef.current), seen: [...new Set([...(e.seen || []), t.stem])] }));
  };
  const saved = (t, ok = true) => {
    if (!t?.stem) return;
    pending.current.delete(t.stem);
    [t.film, t.face].filter(Boolean).forEach((n) => { busy.current.delete(n); files.current.delete(n); });
    setSaving((s) => s.filter((x) => x !== t.stem));
    if (!ok) setEdit((e) => ({ ...e, clips: (e.clips || []).filter((c) => c.take !== t.stem) }));
    refresh();
  };
  // A take from the folder put in the video for its part (Use this take).
  const useForPart = (t) => setEdit((e) => addPartTake(e, t, orderRef.current));

  return { dir, write, folder, takes, edit, setEdit, msg, setMsg, open, refresh, file, removeTake, saving, addPending, saved, useForPart };
}
