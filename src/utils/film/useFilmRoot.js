// src/utils/film/useFilmRoot.js
//
// The film library's folder outside the Film Manager (Game Review — user,
// 2026-11-30): the same saved folder (utils/film/library.js), asked for again
// on the first click after a reload (Chrome forgets the permission), and a
// play's / game's / HS tape's File from it. The Film Manager keeps its own
// copy of this (it also scans and adds games).
import { useEffect, useRef, useState } from "react";
import { clipFile, gameFile, pickRoot, rootAccess, savedRoot, scanGames } from "./library";
import { hsFileOf } from "./hsFilm";

export default function useFilmRoot() {
  const [root, setRoot] = useState(null);
  const [access, setAccess] = useState("none");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    savedRoot().then(async (h) => { if (h) { setRoot(h); setAccess(await rootAccess(h).catch(() => "prompt")); } });
  }, []);
  // One permission request at a time (a second at once is turned down).
  const asking = useRef(null);
  const ask = (h = root) => {
    if (!h) return Promise.resolve("none");
    if (!asking.current) asking.current = rootAccess(h, true).catch(() => "prompt").then((a) => { asking.current = null; setAccess(a); return a; });
    return asking.current;
  };
  // The first click or key anywhere asks again (Chrome needs a gesture).
  useEffect(() => {
    if (!root || access !== "prompt") return undefined;
    const go = () => { ask(root); };
    window.addEventListener("pointerdown", go, true);
    window.addEventListener("keydown", go, true);
    return () => { window.removeEventListener("pointerdown", go, true); window.removeEventListener("keydown", go, true); };
  }, [root, access]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = async () => {
    try { const h = await pickRoot(); setRoot(h); setAccess("granted"); setMsg(""); } catch (e) { if (e.name !== "AbortError") setMsg(e.message); }
  };
  // The folder, usable — or null (and why).
  const ready = async () => {
    let h = root;
    let a = access;
    if (!h) { h = await savedRoot(); if (h) { setRoot(h); a = await rootAccess(h).catch(() => "prompt"); setAccess(a); } }
    if (!h) { setMsg("Connect the film folder first (C:\\KC Holdings\\KC Entertainment)."); return null; }
    if (a !== "granted") a = await ask(h);
    if (a !== "granted") { setMsg("Click anywhere to let Chrome open the film folder."); return null; }
    return h;
  };
  // A game file in a subfolder isn't at folder / file — the scan finds it (once).
  const scanned = useRef(null);
  const fileFor = async (g, play = null) => {
    const h = await ready();
    if (!h || !g) return null;
    let f = await gameFile(h, g, {}).catch(() => null);
    if (!f) {
      if (!scanned.current) scanned.current = scanGames(h).catch(() => []);
      const hit = (await scanned.current).find((x) => x.file === g.file && (!g.folder || x.folder === g.folder));
      f = hit ? await hit.handle.getFile().catch(() => null) : null;
    }
    if (!f && play?.clip) f = await clipFile(h, play.clip).catch(() => null);
    if (!f) setMsg(`Can't find ${g.file || g.id} in the film folder.`);
    else setMsg("");
    return f;
  };
  const hsFile = async (entry) => {
    const h = await ready();
    if (!h) return null;
    const f = await hsFileOf(h, entry).catch(() => null);
    setMsg(f ? "" : `Can't find HS Film/${entry?.path} — moved or renamed?`);
    return f;
  };
  const gate = !root ? { label: "Connect film folder", hint: "Pick C:\\KC Holdings\\KC Entertainment — it's remembered in this browser.", go: choose }
    : access !== "granted" ? { label: "Allow film folder", hint: `${root.name} — in Chrome's prompt pick “Allow on every visit”.`, go: () => ask(root) } : null;
  return { root, access, gate, msg, setMsg, choose, ask, fileFor, hsFile };
}
