// src/components/classBreakdown/ClassStudio.jsx
//
// EDIT for Recruiting Wrap-Up videos (user, 2026-11-27): the whole video put
// together on the site, like the Draft Breakdowns' EDIT — but the film comes
// from each player's HIGHLIGHT TAPE (an MP4 the admin has, 4–10 minutes), not
// the Film Manager library, cut down to ~1:00–1:30 a player.
//
// ONE video a school (user, 2026-12-03 — no more offense / defense videos),
// about the players picked in the tab. Tabs like the other packages' studio:
//   Script     a box per section (components/studio/ScriptEditor), the class
//              for reference beside it.
//   ● Record   the teleprompter + camera (components/studio/FaceRecorder):
//              takes go to Live Drop\{School} {year}\Recruiting Wrap-Up and into
//              the Live Editor pop-out in script order (useScriptDrop).
//   Edit       the video:
//   1. Face cam: the Live Editor's takes back to back (FaceDeck) — the
//      video's clock and its audio. An uploaded recording still works.
//   2. Sections: Intro (15 s, like the other packages) → each player (in the
//      tab's order) → Class map → By the Numbers (moved to the end — user,
//      2026-12-03). Each starts where its first recorded take does; Now / ± / M
//      move one. The intro is the cold open (like the other packages'): the
//      clips picked for it (any keeper: + Intro; by default each player's
//      first keeper) full screen, the opening words flashed first, light snow,
//      a gift tag on each clip, the face cam small top right (drawMontage) —
//      then it zooms out into the first player's frame (drawIntroZoom).
//   3. Each player's tape: opened from this computer (nothing is uploaded;
//      the file is remembered in this browser). Cut the fat: I where a keeper
//      starts, O where it ends — a keeper can hold several plays. 1× / 2× / 4×.
//      The kept clips play back to back in his film window (looping if his
//      section runs long), starting as his map intro fades into film.
//   4. Export: the finished 1080p MP4 (utils/studio/exportMp4.js).
//   College film (user, 2026-12-03): Film Manager plays (CollegeFilm.jsx —
//   the school's games or any player) dropped at the playhead or dragged onto
//   the timeline; each takes the film window for its length there (the tape
//   under it steps aside; over a map intro / the class map the window opens).
//
// Kept in this browser: the sections' times and every player's cuts (per
// school + side), and each tape's file handle (IndexedDB).
import { useEffect, useMemo, useRef, useState } from "react";
import { filmAt } from "../../utils/studio/timeline";
import { drawCover, exportMp4 } from "../../utils/studio/exportMp4";
import { getExportFps } from "../../utils/studio/exportFps";
import { pickRoot, rootAccess, savedRoot, saveFileHandle, savedFileHandle } from "../../utils/film/library";
import { exportClips, FaceDeck } from "../../utils/studio/faceCam";
import { loadScript, scriptParts } from "../../utils/studio/script";
import { sectionStarts } from "../../utils/studio/scriptTakes";
import ScriptEditor from "../studio/ScriptEditor";
import FaceRecorder from "../studio/FaceRecorder";
import useScriptDrop from "../studio/useScriptDrop";
import LiveEditor from "../gameReview/LiveEditor";
import { CLASS_MAP_SECONDS, CLASS_SWAP_SECONDS, drawClassSection, drawFilm, drawIntro, drawIntroZoom, drawMontage, FACE, FACE_MONTAGE, H, HOOK_SECONDS, hookDefaults, INTRO_SECONDS, POS_GROUPS, VID, W, ZOOM_SECONDS, zoomBoxes } from "./draw";
import { defaultFeatured, drawProgressBar } from "../../utils/video/progressBar";
import { FeatureStar, IconButton, IconPicker } from "../video/ChapterIcon";
import { clipFile, gameFile } from "../../utils/film/library";
import { filmName } from "../../utils/film/schedule";
import CollegeFilm, { PLAY_MIME } from "./CollegeFilm";

const UI_BLUE = "#0055a5";
const UI_GOLD = "#f6a21d";
const SEG_COLORS = ["#0055a5", "#6d28d9", "#15803d", "#a52a1e", "#b7791f", "#0e7490", "#be185d"];
const TARGET = [60, 90]; // a player's film: 1:00 – 1:30
const FADE_IN = 0.6; // his film starts this long before his intro ends (the map fades into it)
const OPEN_SECONDS = 15; // the video's intro (user, 2026-12-03: "a 15 second introduction the way other videos do")
const MONTAGE_SLOT = [2.5, 5]; // each player's moment in the intro montage, seconds
const FULL = { x: 0, y: 0, w: W, h: H };
const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${(Math.max(0, s) % 60).toFixed(1).padStart(4, "0")}`;
const btn = (primary) => ({ border: `1px solid ${primary ? UI_BLUE : "#cfd7e3"}`, background: primary ? UI_BLUE : "#fff", color: primary ? "#fff" : "#1d2433", borderRadius: 8, padding: "6px 12px", fontWeight: 800, fontSize: 13, cursor: "pointer" });
const mini = { ...btn(false), padding: "2px 7px", fontSize: 11 };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#5b6b84" };
const box = { display: "grid", gap: 8, padding: 12, border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" };
const slug = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

const TABS = [["script", "Script"], ["record", "● Record"], ["edit", "Edit"]];

// The Script tab's right column: the class (the video's players first).
function ClassReference({ cb }) {
  const inVideo = new Set(cb.players.map((p) => p.name));
  const rest = (cb.classAll || []).filter((p) => !inVideo.has(p.name));
  const row = (p, on) => (
    <div key={p.name} style={{ display: "grid", gap: 2, padding: "6px 8px", borderRadius: 6, background: on ? "#eef4fc" : "#f6f8fb" }}>
      <div style={{ display: "flex", gap: 6, fontSize: 13, fontWeight: 900, color: "#1d2433" }}>
        <span style={{ flex: 1, minWidth: 0 }}>{p.name}</span>
        <span style={{ color: UI_BLUE }}>{p.pos}</span>
        <span style={{ color: UI_GOLD }}>{"★".repeat(p.stars || 0)}</span>
      </div>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#5b6b84" }}>
        {[p.rank ? `#${p.rank} nationally` : "", p.ht && p.wt ? `${p.ht} · ${p.wt}` : "", p.hs, [p.city, p.st].filter(Boolean).join(", "), p.miles ? `${Math.round(p.miles)} mi` : ""].filter(Boolean).join(" · ")}
      </div>
    </div>
  );
  const n4 = (cb.classAll || []).filter((p) => p.stars >= 4).length;
  return (
    <div style={{ display: "grid", gap: 8, padding: 12, border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" }}>
      <div style={head}>{cb.school} · {cb.year} class</div>
      <div style={{ fontSize: 12, fontWeight: 800, color: "#1d2433" }}>{(cb.classAll || []).length} commits · {n4} four-star+ · {new Set((cb.classAll || []).map((p) => p.st)).size} states</div>
      <div style={{ ...head, color: UI_BLUE }}>In this video ({cb.players.length})</div>
      {cb.players.map((p) => row(p, true))}
      {rest.length > 0 && <div style={head}>Rest of the class ({rest.length})</div>}
      {rest.map((p) => row(p, false))}
    </div>
  );
}

/** props: cb (the tab's class: school, players (the video's), theme, images, classAll), onClose */
export default function ClassStudio({ cb, onClose }) {
  const storeKey = `wd.classstudio.${slug(cb.school)}${cb.side ? `.${cb.side}` : ""}`;
  const tapeId = (name) => `classtape:${slug(cb.school)}:${slug(name)}`;
  const sections = useMemo(() => [
    { key: "intro", label: "Intro" },
    ...cb.players.map((p, i) => ({ key: `p:${p.name}`, label: p.name, i })),
    // The class closes the video — ONE section (user, 2026-12-03): the map 10 s, then By the Numbers.
    { key: "map", label: "Class Map + Numbers" },
  ], [cb.players]);
  const stored = useMemo(() => load(storeKey) || {}, [storeKey]);

  const [tab, setTab] = useState("script");
  const [face, setFace] = useState(null); // an uploaded recording: { file, url, duration } (else the Live Editor's takes)
  const [marks, setMarks] = useState(stored.marks || null); // { sectionKey: seconds }
  const [cuts, setCuts] = useState(stored.cuts || {}); // { playerName: [{ in, out }] }
  // The intro's clips, in order: [{ name, in, out }] from the players' tapes (null = each player's first keeper).
  const [introClips, setIntroClips] = useState(stored.introClips || null);
  const [hook, setHook] = useState(stored.hook || null); // the opening words, 3 lines (null = the defaults)
  // College film dropped in: [{ id, gameId, game: { id, file, folder }, clip, in, out, at, label }].
  const [drops, setDrops] = useState(stored.drops || []);
  const [tapes, setTapes] = useState({}); // playerName → { file, url, duration } | { handle, ask: true }
  const [sel, setSel] = useState(0); // the player being cut
  // The progress bar (user, 2026-12-01): on / off, each section’s icon (a player’s: his position), the featured section.
  const [barOn, setBarOn] = useState(stored.barOn ?? true);
  const [barIcons, setBarIcons] = useState(stored.barIcons || {});
  const [featuredPick, setFeaturedPick] = useState(stored.featured || null);
  const [iconFor, setIconFor] = useState(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [prog, setProg] = useState(null);
  const [msg, setMsg] = useState("");
  const canvasRef = useRef(null);
  const deckRef = useRef(null);
  if (!deckRef.current) deckRef.current = new FaceDeck();
  const faceRef = deckRef; // the face cam "video": the takes back to back
  useEffect(() => () => deckRef.current.destroy(), []);
  const filmRef = useRef(null);
  const tapeRef = useRef(null);
  const cancelRef = useRef(false);
  useEffect(() => { save(storeKey, { marks, cuts, introClips, hook, drops, barOn, barIcons, featured: featuredPick }); }, [marks, cuts, introClips, hook, drops, barOn, barIcons, featuredPick]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The tapes: remembered handles, opened again (a click grants the rest). ──
  const openFile = async (name, file, handle) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    await new Promise((res) => { v.onloadedmetadata = res; v.onerror = res; v.src = url; });
    setTapes((x) => { if (x[name]?.url) URL.revokeObjectURL(x[name].url); return { ...x, [name]: { file, url, duration: v.duration || 0, handle } }; });
  };
  useEffect(() => {
    let c = false;
    (async () => {
      for (const p of cb.players) {
        const h = await savedFileHandle(tapeId(p.name)); // eslint-disable-line no-await-in-loop
        if (!h || c) continue; // eslint-disable-line no-continue
        const perm = await h.queryPermission?.({ mode: "read" }); // eslint-disable-line no-await-in-loop
        if (perm === "granted") { try { await openFile(p.name, await h.getFile(), h); } catch { /* moved */ } } // eslint-disable-line no-await-in-loop
        else setTapes((x) => ({ ...x, [p.name]: { handle: h, ask: true } }));
      }
    })();
    return () => { c = true; };
  }, [cb.players]); // eslint-disable-line react-hooks/exhaustive-deps
  const reopenAll = async () => {
    for (const [name, x] of Object.entries(tapes)) {
      if (!x.ask) continue; // eslint-disable-line no-continue
      try { if ((await x.handle.requestPermission({ mode: "read" })) === "granted") await openFile(name, await x.handle.getFile(), x.handle); } catch { /* skipped */ } // eslint-disable-line no-await-in-loop
    }
  };
  const pickTape = async (name) => {
    try {
      if (window.showOpenFilePicker) {
        const [h] = await window.showOpenFilePicker({ id: "wd-class-tapes", types: [{ description: "Video", accept: { "video/*": [".mp4", ".m4v", ".mov"] } }] });
        await saveFileHandle(tapeId(name), h);
        await openFile(name, await h.getFile(), h);
      } else {
        // No file picker (not Chrome / Edge): a plain file input — not remembered.
        const inp = document.createElement("input");
        inp.type = "file";
        inp.accept = "video/*";
        inp.style.display = "none";
        inp.onchange = () => { const f = inp.files?.[0]; if (f) openFile(name, f, null); inp.remove(); };
        document.body.appendChild(inp);
        inp.click();
      }
    } catch (e) { if (e.name !== "AbortError") setMsg(e.message); }
  };

  // ── Script + Record (user, 2026-12-03): the same pieces as the other packages' studio ──
  const bd = useMemo(() => ({ playerId: `${slug(cb.school)}-${cb.year}`, mode: "wrapup", first: cb.school, last: String(cb.year) }), [cb.school, cb.year]);
  const segs = sections; // { key, label } — one script box each
  const parts = useMemo(() => segs.flatMap((seg) => scriptParts(seg, bd).map((x) => ({ id: x.id, seg: seg.key, segLabel: seg.label, label: x.label }))), [segs, bd]);
  const partOrder = useMemo(() => parts.map((x) => x.id), [parts]);
  const partSeg = useMemo(() => Object.fromEntries(parts.map((x) => [x.id, x.seg])), [parts]);
  const who = useMemo(() => ({ key: `wd_${bd.playerId}`, name: `${bd.first} ${bd.last}` }), [bd]);
  const [scriptTxt, setScriptTxt] = useState(null);
  useEffect(() => {
    if (tab === "script") return undefined;
    let c = false;
    loadScript(bd).then((r) => { if (!c) setScriptTxt(r.text || {}); }).catch(() => {});
    return () => { c = true; };
  }, [tab, bd]);
  // The film folder (Live Drop is inside it) — the Film Manager's, remembered in this browser.
  const [root, setRoot] = useState(null);
  const [access, setAccess] = useState("none");
  useEffect(() => {
    let c = false;
    savedRoot().then(async (h) => { if (h && !c) { setRoot(h); setAccess(await rootAccess(h)); } });
    return () => { c = true; };
  }, []);
  const allowFolder = async () => {
    try {
      if (root) { setAccess(await rootAccess(root, true)); return; }
      const h = await pickRoot();
      setRoot(h);
      setAccess(await rootAccess(h, true));
    } catch (e) { if (e.name !== "AbortError") setMsg(e.message); }
  };
  const drop = useScriptDrop({ root, access, who, mode: bd.mode, order: partOrder });
  const [recSeen, setRecSeen] = useState(false); // the Record page stays mounted once opened (camera warm)
  const [recOn, setRecOn] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [redoReq, setRedoReq] = useState(null);
  const rerecord = (clip) => { setRedoReq({ part: clip.part ?? clip.playId, clipId: clip.id, at: Date.now() }); setRecSeen(true); setTab("record"); window.focus(); };

  // ── 1 · Face cam: the Live Editor's takes, back to back ──
  const [liveFiles, setLiveFiles] = useState({}); // "live:{take}" → { file, url, dur }
  useEffect(() => {
    const live = drop.edit?.clips;
    if (!live || !drop.dir) return undefined;
    let c = false;
    (async () => {
      const add = {};
      for (const lc of live) {
        const fid = `live:${lc.take}`;
        if (liveFiles[fid] || add[fid]) continue; // eslint-disable-line no-continue
        const file = await drop.file(lc.film); // eslint-disable-line no-await-in-loop
        if (!file) continue; // eslint-disable-line no-continue
        const url = URL.createObjectURL(file);
        const dur = await new Promise((res) => { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => res(v.duration || 0); v.onerror = () => res(0); v.src = url; }); // eslint-disable-line no-await-in-loop
        add[fid] = { file, url, dur };
      }
      if (!c && Object.keys(add).length) setLiveFiles((f) => ({ ...f, ...add }));
    })();
    return () => { c = true; };
  }, [drop.edit, drop.dir, drop.saving.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveClips = useMemo(() => (drop.edit?.clips || []).filter((lc) => liveFiles[`live:${lc.take}`]?.url && lc.out > lc.in)
    .map((lc) => ({ id: lc.id, fileId: `live:${lc.take}`, in: lc.in, out: lc.out, part: lc.part ?? lc.playId })), [drop.edit, liveFiles]);
  // An uploaded recording wins over the takes (the old way still works).
  const clips = useMemo(() => (face ? [{ id: "upload", fileId: "upload", in: 0, out: face.duration, part: null }] : liveClips), [face, liveClips]);
  const faceFiles = useMemo(() => (face ? { upload: { file: face.file, url: face.url } } : liveFiles), [face, liveFiles]);
  useEffect(() => {
    deckRef.current.setClips(clips.map((x) => ({ id: x.id, url: faceFiles[x.fileId].url, in: x.in, out: x.out })));
  }, [clips, faceFiles]);
  const duration = clips.reduce((sum, x) => sum + (x.out - x.in), 0);
  // Sections follow the takes: each starts where its first recorded take does
  // (one not recorded yet runs zero long). The marks set by hand win until the takes change.
  const liveSig = useMemo(() => JSON.stringify(liveClips.map((x) => [x.id, x.in, x.out])), [liveClips]);
  useEffect(() => {
    if (face || !liveClips.length) return;
    const starts = sectionStarts(liveClips, partSeg);
    const out = { [sections[0].key]: 0 };
    let next = duration;
    [...sections].reverse().forEach((sct, j) => { if (j === sections.length - 1) return; if (starts[sct.key] != null) next = starts[sct.key]; out[sct.key] = next; });
    setMarks(out);
  }, [liveSig, face]); // eslint-disable-line react-hooks/exhaustive-deps
  const openFace = (file) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      const d = v.duration || 0;
      setFace((old) => { if (old?.url) URL.revokeObjectURL(old.url); return { file, url, duration: d }; });
      setMarks((m) => {
        if (m && sections.every((sct) => m[sct.key] != null && m[sct.key] <= d)) return m;
        // Default: the intro 15 s, the players split the middle, then the class (map + numbers) ~35 s at the end.
        const r1 = (x) => Math.round(x * 10) / 10;
        const start = Math.min(OPEN_SECONDS, d * 0.06);
        const map = r1(d - Math.min(35, d * 0.14));
        const out = { intro: 0, map };
        const n = Math.max(1, cb.players.length);
        cb.players.forEach((pl, i) => { out[`p:${pl.name}`] = r1(start + ((map - start) * i) / n); });
        return out;
      });
      setMsg(`Face cam: ${file.name} (${clock(d)}).`);
    };
    v.onerror = () => setMsg("That file won't play here — it needs to be an MP4 (H.264).");
    v.src = url;
  };
  const dropUpload = () => { setFace((old) => { if (old?.url) URL.revokeObjectURL(old.url); return null; }); setMarks(null); };
  const hasFace = clips.length > 0;

  // ── 2 · Sections ──
  const startOf = (k) => (k === sections[0].key ? 0 : marks?.[k] ?? 0);
  const endOf = (k) => { const i = sections.findIndex((s) => s.key === k); return i < sections.length - 1 ? startOf(sections[i + 1].key) : duration; };
  // No face cam yet: everything starts at 0 — the preview stays on the intro (not the last section).
  const secAt = (s) => { if (!marks || !duration) return sections[0]; let at = sections[0]; sections.forEach((x) => { if (startOf(x.key) <= s) at = x; }); return at; };
  const setMark = (k, v) => setMarks((m) => ({ ...m, [k]: Math.max(0, Math.min(duration, Math.round(v * 10) / 10)) }));
  const markNow = () => {
    if (!marks) return;
    const now = faceRef.current?.currentTime ?? t;
    const next = sections.slice(1).find((s) => (marks[s.key] ?? Infinity) > now + 0.05);
    if (next) setMark(next.key, now);
  };

  // ── College film: the drops' files (the game from the film folder, else its season clip) ──
  const [filmFiles, setFilmFiles] = useState({}); // path → File (clip Files carry .offset)
  const [filmPaths, setFilmPaths] = useState({}); // drop id → path
  const dropSig = drops.map((d) => d.id).join("|");
  useEffect(() => {
    if (access !== "granted" || !root || !drops.length) return undefined;
    let c = false;
    (async () => {
      const files = { ...filmFiles };
      const paths = {};
      for (const d of drops) {
        const gk = `film:${d.gameId}`;
        if (!(gk in files)) files[gk] = d.game ? await gameFile(root, d.game).catch(() => null) : null; // eslint-disable-line no-await-in-loop
        if (files[gk]) { paths[d.id] = gk; continue; } // eslint-disable-line no-continue
        const ck = d.clip?.path ? `filmclip:${d.clip.path}` : "";
        if (ck && !(ck in files)) files[ck] = await clipFile(root, d.clip).catch(() => null); // eslint-disable-line no-await-in-loop
        if (ck && files[ck]) paths[d.id] = ck;
      }
      if (!c) { setFilmFiles(files); setFilmPaths(paths); }
    })();
    return () => { c = true; };
  }, [access, root, dropSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const addDrop = ({ play, game }, at) => {
    if (!duration) { setMsg("Record or upload the face cam first — film drops onto its timeline."); return; }
    const id = `d${Date.now().toString(36)}`;
    const g = game ? { id: game.id, file: game.file, folder: game.folder } : null;
    setDrops((x) => [...x, { id, gameId: play.gameId, game: g, clip: play.clip || null, in: play.in, out: play.out, at: Math.max(0, Math.min(duration - 0.5, at)), label: game ? filmName(game) : play.gameId }].sort((a, b) => a.at - b.at));
    setMsg(`College film dropped at ${clock(at)}.`);
  };
  const editDrop = (id, patch) => setDrops((x) => x.map((d) => (d.id === id ? { ...d, ...patch } : d)).sort((a, b) => a.at - b.at));

  // ── The film, laid out: each player's kept clips from his intro's fade on. ──
  const cutsOf = (name) => (cuts[name] || []).filter((c) => c.out - c.in > 0.05);
  const layout = useMemo(() => {
    if (!marks || !duration) return [];
    const out = [];
    // The intro: the clips picked for it, back to back (looping if it runs
    // long); none picked → each player's first keeper, a slot each.
    const end = endOf("intro");
    const idx = Object.fromEntries(cb.players.map((p, i) => [p.name, i]));
    const picked = (introClips || []).filter((c) => idx[c.name] != null && c.out - c.in > 0.05);
    const auto = cb.players.map((p) => ({ name: p.name, c: cutsOf(p.name)[0] })).filter((x) => x.c);
    const slot = Math.max(MONTAGE_SLOT[0], Math.min(MONTAGE_SLOT[1], end / Math.max(1, auto.length)));
    const list = introClips ? picked : auto.map((x) => ({ name: x.name, in: x.c.in, out: Math.min(x.c.out, x.c.in + slot) }));
    if (list.length) {
      let at = 0;
      for (let k = 0; at < end - 0.01 && k < 200; k += 1) {
        const c = list[k % list.length];
        const len = Math.min(c.out - c.in, end - at);
        out.push({ seg: "intro", index: k, pass: k >= list.length ? 1 : 0, montage: idx[c.name], start: at, end: at + len, in: c.in, out: c.in + len, src: { path: c.name } });
        at += len;
      }
    }
    sections.forEach((s) => {
      if (s.i == null) return;
      const name = cb.players[s.i].name;
      const list = cutsOf(name);
      if (!list.length) return;
      const end = endOf(s.key);
      let at = startOf(s.key) + INTRO_SECONDS - FADE_IN;
      let pass = 0;
      while (at < end - 0.01) {
        for (let j = 0; j < list.length && at < end - 0.01; j += 1) {
          const len = Math.min(list[j].out - list[j].in, end - at);
          out.push({ seg: s.key, index: j, pass, start: at, end: at + len, in: list[j].in, out: list[j].in + len, src: { path: name } });
          at += len;
        }
        pass += 1;
      }
    });
    // College film dropped in: each takes its stretch (what was under it steps aside).
    let lay = out;
    drops.forEach((d) => {
      const path = filmPaths[d.id];
      if (!path) return;
      const a = d.at;
      const b = Math.min(duration, d.at + (d.out - d.in));
      if (b - a < 0.05) return;
      const next = [];
      lay.forEach((it) => {
        if (it.end <= a || it.start >= b) { next.push(it); return; }
        if (it.start < a) next.push({ ...it, end: a, out: it.in + (a - it.start) });
        if (it.end > b) next.push({ ...it, start: b, in: it.in + (b - it.start) });
      });
      next.push({ seg: "film", index: 0, pass: 0, drop: d.id, start: a, end: b, in: d.in, out: d.in + (b - a), src: { path } });
      lay = next.sort((x, y) => x.start - y.start);
    });
    return lay;
  }, [marks, duration, cuts, sections, introClips, drops, filmPaths]); // eslint-disable-line react-hooks/exhaustive-deps
  const dropAt = (s) => drops.find((d) => s >= d.at && s < d.at + (d.out - d.in));

  // ── The frame at a moment ──
  const cache = useRef({});
  useEffect(() => { cache.current = {}; }, [cb, barOn]);
  // The bar on: no We-Draft.com logo under the panel (the bar runs there).
  const fcb = useMemo(() => (barOn ? { ...cb, siteLogo: null } : cb), [cb, barOn]);
  const stillOf = (k, fn) => {
    if (!cache.current[k]) { const c = document.createElement("canvas"); c.width = W; c.height = H; fn(c.getContext("2d")); cache.current[k] = c; }
    return cache.current[k];
  };
  const introC = useRef(null);
  const openC = useRef(null);
  // The windows: the intro's film is full screen with the face cam small top right.
  // Then the zoom out of it: the first ZOOM_SECONDS of the section after it (the first player), holding the last clip.
  const zoomAt = (s) => {
    const sec = secAt(s);
    if (sec.i == null || sections[1]?.key !== sec.key || !layout.some((x) => x.seg === "intro")) return null;
    const local = s - startOf(sec.key);
    return local < ZOOM_SECONDS ? { sec, local, z: local / ZOOM_SECONDS } : null;
  };
  const boxesAt = (s) => {
    if (secAt(s).key === "intro") return { VID: FULL, FACE: FACE_MONTAGE };
    const zm = zoomAt(s);
    if (zm) { const e = zm.z < 0.5 ? 4 * zm.z ** 3 : 1 - (-2 * zm.z + 2) ** 3 / 2; return { ...zoomBoxes(e), hold: true }; }
    return { VID, FACE };
  };
  const hookLines = hook || hookDefaults(cb);
  const overlayAt = (s, into) => {
    const sec = secAt(s);
    if (sec.key === "intro") {
      const c = into || openC.current || (openC.current = Object.assign(document.createElement("canvas"), { width: W, height: H }));
      const hit = filmAt(layout, s);
      const p = hit?.item.montage != null ? cb.players[hit.item.montage] : null;
      const from = Math.max(hit?.item.start ?? 0, HOOK_SECONDS - 0.1); // the tag waits for the hook
      drawMontage(c.getContext("2d"), cb, p, { t: s, hook: hookLines, tagIn: p ? (s - from) / 0.6 : 0 });
      return c;
    }
    const zm = zoomAt(s);
    if (zm) {
      const c = into || introC.current || (introC.current = Object.assign(document.createElement("canvas"), { width: W, height: H }));
      const e = zm.z < 0.5 ? 4 * zm.z ** 3 : 1 - (-2 * zm.z + 2) ** 3 / 2;
      drawIntroZoom(c.getContext("2d"), fcb, zm.sec.i, zm.local, e);
      return c;
    }
    const dropOn = !!dropAt(s);
    if (sec.key === "map") {
      // The class map in the window for 10 s, then the cross-fade to By the Numbers.
      const local = s - startOf(sec.key);
      // College film on: the class frame with its window open.
      if (dropOn) {
        const ph = local < CLASS_MAP_SECONDS ? 0 : 99;
        return stillOf(`classwin${ph}`, (c) => { drawClassSection(c, fcb, ph); c.clearRect(VID.x, VID.y, VID.w, VID.h); });
      }
      if (local < CLASS_MAP_SECONDS) return stillOf("map", (c) => drawClassSection(c, fcb, 0));
      if (local >= CLASS_MAP_SECONDS + CLASS_SWAP_SECONDS) return stillOf("numbers", (c) => drawClassSection(c, fcb, local));
      const c = into || introC.current || (introC.current = Object.assign(document.createElement("canvas"), { width: W, height: H }));
      drawClassSection(c.getContext("2d"), fcb, local);
      return c;
    }
    const local = s - startOf(sec.key);
    if (local < INTRO_SECONDS && !dropOn) {
      const c = into || introC.current || (introC.current = Object.assign(document.createElement("canvas"), { width: W, height: H }));
      drawIntro(c.getContext("2d"), fcb, sec.i, local);
      return c;
    }
    return stillOf(`film${sec.i}`, (c) => drawFilm(c, fcb, sec.i));
  };

  // ── Playback ──
  const toggle = () => {
    const v = faceRef.current;
    if (!v || !hasFace) return;
    if (v.paused) v.play().then(() => setPlaying(true)).catch(() => {}); else { v.pause(); setPlaying(false); }
  };
  const seek = (s) => { const v = faceRef.current; if (v) v.currentTime = Math.max(0, Math.min(duration, s)); setT(Math.max(0, Math.min(duration, s))); };
  const filmUrls = useMemo(() => Object.fromEntries(Object.entries(filmFiles).filter(([, f]) => f).map(([k, f]) => [k, URL.createObjectURL(f)])), [filmFiles]);
  useEffect(() => () => Object.values(filmUrls).forEach((u) => URL.revokeObjectURL(u)), [filmUrls]);
  const urls = useMemo(() => ({ ...Object.fromEntries(Object.entries(tapes).filter(([, x]) => x.url).map(([n, x]) => [n, x.url])), ...filmUrls }), [tapes, filmUrls]);
  const offs = useMemo(() => Object.fromEntries(Object.entries(filmFiles).filter(([, f]) => f).map(([k, f]) => [k, f.offset || 0])), [filmFiles]);
  const live = useRef({});
  // ── The progress bar: every section but the class map (a full-screen map) ──
  const barChapters = marks && duration ? sections.map((s) => ({ t: startOf(s.key), id: s.key, label: s.label })) : [];
  const posOf = (s) => (s.i != null ? String(cb.players[s.i]?.pos || "").toUpperCase().slice(0, 4) : "");
  const defIcon = (s) => (s.key === "intro" ? "vec:play" : s.key === "map" ? "vec:pin" : posOf(s) || "vec:person");
  const barIconMap = Object.fromEntries(sections.map((s) => [s.key, barIcons[s.key] ?? defIcon(s)]).filter(([, v]) => v));
  const featured = barChapters.some((c) => c.id === featuredPick) ? featuredPick : defaultFeatured(barChapters, [...sections].reverse().filter((x) => x.i != null).map((x) => x.key)); // the last player (the map + numbers close the video now)
  const drawBar = (ctx, s) => {
    if (!barOn || !barChapters.length || secAt(s).key === "intro" || zoomAt(s)) return;
    drawProgressBar(ctx, { accent: cb.theme.GOLD, dark: cb.theme.NAVY, t: s, total: duration, chapters: barChapters, icons: barIconMap, featured });
  };
  live.current = { marks, duration, layout, urls, offs, playing, overlayAt, drawBar, boxesAt };
  useEffect(() => {
    let raf = 0;
    let lastUi = 0;
    const tick = () => {
      const L = live.current;
      const c = canvasRef.current;
      const fv = filmRef.current;
      const deck = faceRef.current;
      deck.tick();
      const v = deck.video;
      if (c) {
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        const now = deck.currentTime;
        if (L.marks && L.duration) {
          const hit = filmAt(L.layout, now);
          const bx = L.boxesAt(now);
          if (fv) {
            const url = hit ? L.urls[hit.item.src.path] : "";
            if (url && fv.dataset.src !== url) { fv.src = url; fv.dataset.src = url; }
            if (hit && url && fv.readyState >= 1) {
              const st = hit.srcTime - (L.offs[hit.item.src.path] || 0); // a season clip starts at its play's game time
              if (Math.abs(fv.currentTime - st) > (L.playing ? 0.35 : 0.04) && !fv.seeking) fv.currentTime = st;
              if (L.playing && fv.paused) fv.play().catch(() => {});
            }
            if ((!L.playing || !hit) && !fv.paused) fv.pause();
            if ((hit && url) || bx.hold) { if (fv.readyState >= 2 && fv.dataset.src) drawCover(ctx, fv, bx.VID); }
          }
          if (v && v.readyState >= 2) drawCover(ctx, v, bx.FACE);
          ctx.drawImage(L.overlayAt(now), 0, 0);
          L.drawBar(ctx, now);
        } else {
          ctx.drawImage(L.overlayAt(0), 0, 0);
        }
        const tn = performance.now();
        if (tn - lastUi > 120) { lastUi = tn; setT(deck.currentTime); if (deck.paused && L.playing) setPlaying(false); }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 3 · Cutting the selected player's tape ──
  const selP = cb.players[sel];
  const tape = selP ? tapes[selP.name] : null;
  const [inPt, setInPt] = useState(null);
  const [tapeT, setTapeT] = useState(0);
  const [rate, setRate] = useState(1);
  useEffect(() => { setInPt(null); }, [sel]);
  useEffect(() => { if (tapeRef.current) tapeRef.current.playbackRate = rate; }, [rate, tape?.url]);
  const now2 = () => Math.round((tapeRef.current?.currentTime || 0) * 10) / 10;
  const keepStart = () => setInPt(now2());
  const keepEnd = () => {
    if (inPt == null || !selP) return;
    const o = now2();
    if (o - inPt < 0.3) { setMsg("A keeper needs to be longer than that."); return; }
    setCuts((x) => ({ ...x, [selP.name]: [...(x[selP.name] || []), { in: inPt, out: o }].sort((a, b) => a.in - b.in) }));
    setInPt(null);
  };
  const editCut = (j, patch) => setCuts((x) => ({ ...x, [selP.name]: (x[selP.name] || []).map((c, k) => (k === j ? { ...c, ...patch } : c)) }));
  const dropCut = (j) => setCuts((x) => ({ ...x, [selP.name]: (x[selP.name] || []).filter((_, k) => k !== j) }));
  const playCut = (c) => { const v = tapeRef.current; if (!v) return; v.currentTime = c.in; v.play().catch(() => {}); const stop = () => { if (v.currentTime >= c.out) { v.pause(); v.removeEventListener("timeupdate", stop); } }; v.addEventListener("timeupdate", stop); };
  const kept = (name) => cutsOf(name).reduce((s, c) => s + (c.out - c.in), 0);
  // ── The intro's clips ──
  const introNow = () => (introClips || []);
  const addToIntro = (name, c) => setIntroClips((x) => [...(x || []), { name, in: c.in, out: Math.min(c.out, c.in + 4) }]);
  const editIntro = (j, patch) => setIntroClips((x) => (x || []).map((c, k) => (k === j ? { ...c, ...patch } : c)));
  const moveIntro = (j, d) => setIntroClips((x) => { const a = [...(x || [])]; const k = j + d; if (k < 0 || k >= a.length) return a; [a[j], a[k]] = [a[k], a[j]]; return a; });
  const dropIntro = (j) => setIntroClips((x) => { const a = (x || []).filter((_, k) => k !== j); return a.length ? a : null; });
  const introLen = introNow().reduce((s0, c) => s0 + Math.max(0, c.out - c.in), 0);
  const previewIntro = () => { setTab("edit"); seek(0); };
  useEffect(() => {
    const onKey = (e) => {
      if (tab !== "edit") return; // Script types; Record has its own keys
      if (["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === "i") { e.preventDefault(); keepStart(); }
      else if (k === "o") { e.preventDefault(); keepEnd(); }
      else if (k === "k") { e.preventDefault(); const v = tapeRef.current; if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); } }
      else if (k === "m") { e.preventDefault(); markNow(); }
      else if (e.key === " ") { e.preventDefault(); toggle(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── 4 · Export ──
  const missing = [...new Set(layout.map((x) => x.src.path))].filter((n) => !tapes[n]?.file && !filmFiles[n]);
  const doExport = async () => {
    if (!hasFace || !marks) return;
    if (missing.length) { setMsg(`Open these tapes first: ${missing.join(", ")}.`); return; }
    if (!window.showSaveFilePicker) { setMsg("Export needs Chrome or Edge."); return; }
    let handle;
    try { handle = await window.showSaveFilePicker({ suggestedName: `${slug(cb.school)}-${cb.year}-recruiting-wrap-up${cb.side ? `-${cb.side}` : ""}.mp4`, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); } catch { return; }
    faceRef.current?.pause();
    setPlaying(false);
    cancelRef.current = false;
    const started = Date.now();
    setProg({ i: 0, n: 1, status: "Starting…" });
    const ovC = document.createElement("canvas");
    const barC = Object.assign(document.createElement("canvas"), { width: W, height: H });
    ovC.width = W;
    ovC.height = H;
    try {
      const writable = await handle.createWritable();
      await exportMp4(writable, {
        duration, faceClips: exportClips(clips, faceFiles), layout,
        files: { ...Object.fromEntries(Object.entries(tapes).filter(([, x]) => x.file).map(([n, x]) => [n, x.file])), ...Object.fromEntries(Object.entries(filmFiles).filter(([, f]) => f)) },
        boxesAt,
        overlayAt: async (s) => {
          const o = overlayAt(s, ovC);
          if (!barOn || secAt(s).key === "intro" || zoomAt(s)) return o;
          const bc = barC.getContext("2d");
          bc.clearRect(0, 0, W, H);
          bc.drawImage(o, 0, 0);
          drawBar(bc, s);
          return barC;
        },
        assetAt: async () => null,
        onProgress: (p) => setProg(p),
        isCancelled: () => cancelRef.current,
      });
      setMsg(`Exported ${handle.name} in ${Math.round((Date.now() - started) / 1000)} s.`);
    } catch (e) {
      setMsg(e.message === "cancelled" ? "Export cancelled." : `Export failed: ${e.message}`);
    }
    setProg(null);
  };

  const cur = marks && duration ? secAt(t) : null;
  const chapters = () => sections.map((s) => `${Math.floor(startOf(s.key) / 60)}:${String(Math.floor(startOf(s.key) % 60)).padStart(2, "0")} ${s.label}`).join("\n");
  const asking = Object.values(tapes).some((x) => x.ask);

  const recordedBySeg = marks && duration ? Object.fromEntries(sections.map((sct) => [sct.key, Math.max(0, endOf(sct.key) - startOf(sct.key))])) : null;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontSize: 18, fontWeight: 900, color: "#1d2433", flex: 1 }}>{cb.school} {cb.year} Recruiting Wrap-Up{cb.side ? ` · ${cb.side === "offense" ? "Offense" : "Defense"}` : ""} · {cb.players.length} players</div>
        <div style={{ display: "inline-flex", padding: 3, borderRadius: 10, background: "#eef2f7", gap: 2 }}>
          {TABS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => { if (k !== "edit") { faceRef.current.pause(); setPlaying(false); } if (k === "record") setRecSeen(true); setTab(k); }}
              style={{ border: "none", borderRadius: 8, padding: "6px 16px", fontWeight: 900, fontSize: 13, cursor: "pointer", background: tab === k ? (k === "record" ? "#d92d20" : UI_BLUE) : "transparent", color: tab === k ? "#fff" : "#1d2433" }}>{l}</button>
          ))}
        </div>
        <button type="button" style={{ ...btn(false), background: "#0e7490", borderColor: "#0e7490", color: "#fff" }} onClick={() => setLiveOpen(true)} disabled={liveOpen}
          title="The Live Editor pop-out — the takes recorded on the Record page (trim, split, order, re-record)">{liveOpen ? "Live Editor open" : "✂ Live Editor"}</button>
        {onClose && <button type="button" style={btn(false)} onClick={onClose}>Back to the graphics</button>}
      </div>
      {!cb.players.length && <div style={{ ...box, fontSize: 13, fontWeight: 800, color: "#b45309" }}>No players picked for this video — tick them under “In the video” in the graphics.</div>}

      {tab === "script" && <ScriptEditor bd={bd} segs={segs} times={{ intro: OPEN_SECONDS }} recorded={recordedBySeg} reference={<ClassReference cb={cb} />} />}
      {recSeen && (
        <div style={{ display: tab === "record" ? "block" : "none" }}>
          <FaceRecorder bd={bd} drop={drop} access={access} onAllowFolder={allowFolder} parts={parts} text={scriptTxt || {}}
            active={tab === "record"} redoReq={redoReq} onRecording={setRecOn} liveOpen={liveOpen} onOpenEditor={() => setLiveOpen(true)} />
        </div>
      )}
      {liveOpen && (
        <LiveEditor faceOnly drop={drop} who={who} recording={recOn} onRerecord={rerecord}
          onClose={(why) => { setLiveOpen(false); if (why === "blocked") setMsg("The pop-up was blocked — allow pop-ups for this site, then ✂ Live Editor again."); }} />
      )}

      <div style={{ display: tab === "edit" ? "grid" : "none", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
        <div style={box}>
          <div style={head}>1 · Face cam — everything is pegged to it</div>
          {face ? (
            <>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>Uploaded: {face.file.name} · {clock(face.duration)}</div>
              <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={dropUpload}>Use the recorded takes instead</button>
            </>
          ) : access !== "granted" ? (
            <button type="button" style={{ ...btn(true), justifySelf: "start" }} onClick={allowFolder}>{root ? `Allow the film folder (${root.name})` : "Choose the film folder"}</button>
          ) : (
            <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
              {liveClips.length ? `${liveClips.length} take${liveClips.length === 1 ? "" : "s"} from the Live Editor · ${clock(duration)}` : "No takes yet — record them on ● Record (or upload one recording below)."}
              {drop.msg ? <div style={{ color: "#b45309" }}>{drop.msg}</div> : null}
            </div>
          )}
          {!face && (
            <label style={{ ...mini, justifySelf: "start", cursor: "pointer" }}>Upload one recording instead (MP4)
              <input type="file" accept="video/mp4,video/*" style={{ display: "none" }} onChange={(e) => openFace(e.target.files?.[0])} />
            </label>
          )}
        </div>
        <div style={box}>
          <div style={head}>Highlight tapes</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
            {cb.players.filter((p) => tapes[p.name]?.file).length} of {cb.players.length} open · {cb.players.filter((p) => kept(p.name) > 0).length} cut
          </div>
          {asking && <button type="button" style={{ ...btn(true), justifySelf: "start" }} onClick={reopenAll}>Reopen last time's tapes</button>}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 420px", gap: 12, alignItems: "start" }}>
        {/* Preview */}
        <div style={{ display: "grid", gap: 8 }}>
          <canvas ref={canvasRef} width={W} height={H} style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 10, background: "#0b1426" }} />
                    <video ref={filmRef} muted playsInline style={{ display: "none" }} />
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button type="button" style={btn(true)} onClick={toggle} disabled={!hasFace}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
            <button type="button" style={btn(false)} onClick={markNow} disabled={!hasFace} title="The next section starts now (M)">Next section now (M)</button>
            <span style={{ fontSize: 13, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{clock(t)} / {clock(duration)}</span>
            {cur && <span style={{ fontSize: 12, fontWeight: 900, color: UI_BLUE, textTransform: "uppercase" }}>{cur.label}</span>}
          </div>
          {marks && duration > 0 && (
            <div style={{ position: "relative", height: 54, borderRadius: 8, overflow: "hidden", background: "#eef2f7", cursor: "pointer" }}
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * duration); }}
              onDragOver={(e) => { if ([...e.dataTransfer.types].includes(PLAY_MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
              onDrop={(e) => { const raw = e.dataTransfer.getData(PLAY_MIME); if (!raw) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); try { addDrop(JSON.parse(raw), ((e.clientX - r.left) / r.width) * duration); } catch { /* bad drag */ } }}>
              {sections.map((s, i) => (
                <div key={s.key} title={s.label} style={{ position: "absolute", left: `${(startOf(s.key) / duration) * 100}%`, width: `${((endOf(s.key) - startOf(s.key)) / duration) * 100}%`, top: 0, height: 26,
                  background: SEG_COLORS[i % SEG_COLORS.length], color: "#fff", fontSize: 10, fontWeight: 900, padding: "6px 4px", boxSizing: "border-box", overflow: "hidden", whiteSpace: "nowrap", borderRight: "2px solid #fff" }}>{s.label}</div>
              ))}
              {layout.map((x, i) => (
                <div key={i} title={x.drop ? "College film" : undefined} style={{ position: "absolute", left: `${(x.start / duration) * 100}%`, width: `${((x.end - x.start) / duration) * 100}%`, top: 30, height: 20, background: x.drop ? UI_GOLD : x.pass ? "#c3cad4" : tapes[x.src.path]?.file ? "#5b6b84" : "#e8a39c", borderRight: "1px solid #fff", boxSizing: "border-box" }} />
              ))}
              <div style={{ position: "absolute", left: `${(t / duration) * 100}%`, top: 0, bottom: 0, width: 2, background: "#1d2433" }} />
            </div>
          )}
          <div style={{ ...box, gridTemplateColumns: "1fr auto", alignItems: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
              {prog ? prog.status : `4 · Export: 1080p · ${getExportFps()} fps · H.264 + AAC, rendered on this computer and saved where you choose.`}
              {prog && <div style={{ height: 6, background: "#eef2f7", borderRadius: 3, marginTop: 6 }}><div style={{ height: 6, width: `${(prog.i / prog.n) * 100}%`, background: UI_BLUE, borderRadius: 3 }} /></div>}
            </div>
            {prog ? <button type="button" style={btn(false)} onClick={() => { cancelRef.current = true; }}>Cancel</button>
              : <button type="button" style={btn(true)} onClick={doExport} disabled={!hasFace || !marks}>Export MP4</button>}
          </div>
          {msg && <div style={{ fontSize: 13, fontWeight: 800 }}>{msg}</div>}
        </div>

        <div style={{ display: "grid", gap: 10 }}>
          {/* Sections */}
          <div style={box}>
            <div style={head}>2 · Sections — when each starts</div>
            {!marks && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>Record takes (● Record) or upload a face cam first — each section then starts where its first take does.</div>}
            {marks && sections.map((s, i) => {
              const len = endOf(s.key) - startOf(s.key);
              const k = s.i != null ? kept(cb.players[s.i].name) : null;
              return (
                <div key={s.key} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 800 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: SEG_COLORS[i % SEG_COLORS.length] }} />
                  <button type="button" onClick={() => s.i != null && setSel(s.i)} style={{ flex: 1, minWidth: 0, textAlign: "left", border: "none", background: "none", padding: 0, cursor: s.i != null ? "pointer" : "default", fontWeight: 800, fontSize: 12, color: s.i === sel ? UI_BLUE : "#1d2433", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {s.label}{k != null ? <span style={{ color: k ? (k >= len - INTRO_SECONDS ? "#15803d" : "#b7791f") : "#a52a1e", fontWeight: 700 }}> · {Math.round(k)}s film / {Math.round(Math.max(0, len - INTRO_SECONDS))}s</span> : ""}
                  </button>
                  {i > 0 && (
                    <>
                      <button type="button" style={mini} onClick={() => setMark(s.key, startOf(s.key) - 0.5)}>−½</button>
                      <button type="button" style={{ ...mini, minWidth: 56, fontVariantNumeric: "tabular-nums" }} onClick={() => seek(startOf(s.key))}>{clock(startOf(s.key))}</button>
                      <button type="button" style={mini} onClick={() => setMark(s.key, startOf(s.key) + 0.5)}>+½</button>
                      <button type="button" style={mini} onClick={() => setMark(s.key, faceRef.current?.currentTime ?? t)}>Now</button>
                    </>
                  )}
                  {i === 0 && <span style={{ ...mini, border: "none" }}>0:00.0</span>}
                </div>
              );
            })}
            {marks && <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={() => navigator.clipboard?.writeText(chapters()).then(() => setMsg("YouTube chapters copied."))}>Copy YouTube chapters</button>}
          </div>

          {/* College film (user, 2026-12-03): Film Manager plays, dropped at the playhead or dragged onto the timeline. */}
          <CollegeFilm school={cb.school} root={root} access={access} onAllowFolder={allowFolder} canDrop={!!(marks && duration)} playhead={t}
            onDrop={(x) => addDrop(x, faceRef.current?.currentTime ?? t)} />
          {drops.length > 0 && (
            <div style={box}>
              <div style={head}>College film in the video ({drops.length})</div>
              {drops.map((d) => {
                const len = d.out - d.in;
                const ok = !!filmPaths[d.id];
                return (
                  <div key={d.id} style={{ display: "grid", gap: 3, padding: "5px 7px", borderRadius: 6, background: "#f6f8fb", borderLeft: `4px solid ${ok ? UI_GOLD : "#e8a39c"}` }}>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11, fontWeight: 800 }}>
                      <button type="button" style={{ ...mini, minWidth: 54, fontVariantNumeric: "tabular-nums" }} onClick={() => seek(d.at)} title="Go there">{clock(d.at)}</button>
                      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.label}</span>
                      <span style={{ color: "#7a8597" }}>{len.toFixed(1)}s</span>
                      <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => setDrops((x) => x.filter((y) => y.id !== d.id))}>✕</button>
                    </div>
                    <div style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>
                      Move <button type="button" style={mini} onClick={() => editDrop(d.id, { at: Math.max(0, d.at - 0.5) })}>−½</button>
                      <button type="button" style={mini} onClick={() => editDrop(d.id, { at: d.at + 0.5 })}>+½</button>
                      <button type="button" style={mini} onClick={() => editDrop(d.id, { at: faceRef.current?.currentTime ?? t })}>Now</button>
                      <span style={{ marginLeft: 8 }}>Start</span>
                      <button type="button" style={mini} onClick={() => editDrop(d.id, { in: Math.max(0, d.in - 0.5) })}>−</button>
                      <button type="button" style={mini} onClick={() => editDrop(d.id, { in: Math.min(d.out - 0.5, d.in + 0.5) })}>+</button>
                      <span style={{ marginLeft: 8 }}>End</span>
                      <button type="button" style={mini} onClick={() => editDrop(d.id, { out: Math.max(d.in + 0.5, d.out - 0.5) })}>−</button>
                      <button type="button" style={mini} onClick={() => editDrop(d.id, { out: d.out + 0.5 })}>+</button>
                    </div>
                    {!ok && <div style={{ fontSize: 11, fontWeight: 800, color: "#b45309" }}>{access === "granted" ? "Its game isn't in the film folder on this computer." : "Allow the film folder to play it."}</div>}
                  </div>
                );
              })}
            </div>
          )}

          {/* The intro (user, 2026-12-03): the cold open, edited like the other packages'. */}
          <div style={box}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ ...head, flex: 1 }}>Intro — the cold open (~{OPEN_SECONDS} s)</div>
              <button type="button" style={mini} onClick={previewIntro} disabled={!hasFace}>▶ From the top</button>
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Film full screen, face cam small top right, light snow. The opening words flash over the first {HOOK_SECONDS} s, then each clip gets his gift tag. It zooms out into {cb.players[0]?.name || "the first player"}'s frame.</div>
            <div style={{ ...head, fontSize: 11 }}>Opening words</div>
            {[0, 1, 2].map((k) => (
              <input key={k} value={hookLines[k] || ""} placeholder={["School", "Big line", "On the gold ribbon"][k]}
                onChange={(e) => setHook(() => { const a = [...hookLines]; a[k] = e.target.value; return a; })}
                style={{ border: "1px solid #cfd7e3", borderRadius: 6, padding: "4px 8px", fontSize: 12, fontWeight: 800 }} />
            ))}
            {hook && <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={() => setHook(null)}>Default words</button>}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ ...head, fontSize: 11, flex: 1 }}>Clips{introClips ? ` · ${introLen.toFixed(1)} s` : ""}</div>
              {introClips && <button type="button" style={mini} onClick={() => setIntroClips(null)}>Auto</button>}
            </div>
            {!introClips && <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>Auto: each player's first keeper, a few seconds each. Pick your own with <b>+ Intro</b> on any keeper (3 · Cut his tape).</div>}
            {introNow().map((c, j) => (
              <div key={j} style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 800, padding: "4px 6px", borderRadius: 6, background: "#f6f8fb", borderLeft: "4px solid #0e7490" }}>
                <span style={{ width: 16, color: "#7a8597" }}>{j + 1}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
                <button type="button" style={mini} onClick={() => editIntro(j, { in: Math.max(0, c.in - 0.5) })}>−</button>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{clock(c.in)}</span>
                <button type="button" style={mini} onClick={() => editIntro(j, { in: Math.min(c.out - 0.3, c.in + 0.5) })}>+</button>
                <span style={{ color: "#7a8597" }}>→</span>
                <button type="button" style={mini} onClick={() => editIntro(j, { out: Math.max(c.in + 0.3, c.out - 0.5) })}>−</button>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{clock(c.out)}</span>
                <button type="button" style={mini} onClick={() => editIntro(j, { out: c.out + 0.5 })}>+</button>
                <span style={{ width: 34, textAlign: "right", color: "#7a8597" }}>{(c.out - c.in).toFixed(1)}s</span>
                <button type="button" style={mini} onClick={() => moveIntro(j, -1)}>↑</button>
                <button type="button" style={mini} onClick={() => moveIntro(j, 1)}>↓</button>
                <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => dropIntro(j)}>✕</button>
              </div>
            ))}
          </div>

          {/* The progress bar (user, 2026-12-01): a player's icon is his position by default. */}
          <div style={box}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ ...head, flex: 1 }}>Progress bar</div>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 800, color: "#33415a" }} title="A game-style progress bar along the bottom (in place of the We-Draft.com logo)">
                <input type="checkbox" checked={barOn} onChange={(e) => setBarOn(e.target.checked)} /> On
              </label>
            </div>
            {barOn && sections.map((s, i) => {
              const pos = posOf(s);
              const extras = [...new Set([pos, ...POS_GROUPS].filter(Boolean))].map((x) => ({ spec: x, label: x }));
              return (
                <div key={s.key} style={{ display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <FeatureStar on={featured === s.key} onClick={() => setFeaturedPick(s.key)} />
                    <IconButton spec={barIconMap[s.key] || ""} fallback={String(i + 1)} open={iconFor === s.key} onClick={() => setIconFor((x) => (x === s.key ? null : s.key))} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 800, color: "#1d2433", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.label}</span>
                    {s.key === "intro" && <span style={{ fontSize: 10, fontWeight: 800, color: "#9aa5b5" }}>bar hidden in the cold open</span>}
                    {featured === s.key && <span style={{ fontSize: 10, fontWeight: 900, color: "#b7791f" }}>FEATURED</span>}
                  </div>
                  {iconFor === s.key && (
                    <IconPicker value={barIcons[s.key]} extras={extras} onClose={() => setIconFor(null)}
                      onPick={(v) => setBarIcons((m) => { const x = { ...m }; if (v == null) delete x[s.key]; else x[s.key] = v; return x; })} />
                  )}
                </div>
              );
            })}
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>★ = the featured section (the last player by default) — the one this video sells. Position labels (QB, WR …) are in each icon list.</div>
          </div>

          {/* Cutting a tape */}
          <div style={box}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ ...head, flex: 1 }}>3 · Cut his tape</div>
              <select value={sel} onChange={(e) => setSel(Number(e.target.value))} style={{ border: "1px solid #cfd7e3", borderRadius: 8, padding: "4px 6px", fontSize: 12 }}>
                {cb.players.map((p, i) => <option key={p.name} value={i}>{p.pos} · {p.name}{kept(p.name) ? ` (${Math.round(kept(p.name))}s)` : ""}</option>)}
              </select>
            </div>
            {selP && !tape?.file && (
              <button type="button" style={{ ...btn(true), justifySelf: "start" }} onClick={() => (tape?.ask ? reopenAll() : pickTape(selP.name))}>{tape?.ask ? "Reopen his tape" : `Open ${selP.name.split(" ")[0]}'s highlight tape`}</button>
            )}
            {selP && tape?.file && (
              <>
                <video ref={tapeRef} src={tape.url} controls playsInline onTimeUpdate={(e) => setTapeT(e.currentTarget.currentTime)} style={{ width: "100%", borderRadius: 8, background: "#000" }} />
                {/* The tape: kept stretches in gold, the fat in grey. */}
                <div style={{ position: "relative", height: 16, borderRadius: 4, background: "#e3e8ef", cursor: "pointer" }}
                  onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); if (tapeRef.current) tapeRef.current.currentTime = ((e.clientX - r.left) / r.width) * (tape.duration || 0); }}>
                  {cutsOf(selP.name).map((c, j) => <div key={j} style={{ position: "absolute", top: 0, bottom: 0, left: `${(c.in / tape.duration) * 100}%`, width: `${((c.out - c.in) / tape.duration) * 100}%`, background: UI_GOLD }} />)}
                  {inPt != null && <div style={{ position: "absolute", top: -3, bottom: -3, left: `${(inPt / tape.duration) * 100}%`, width: `${(Math.max(0, tapeT - inPt) / tape.duration) * 100}%`, background: "rgba(0,85,165,0.5)" }} />}
                  <div style={{ position: "absolute", top: -3, bottom: -3, left: `${(tapeT / (tape.duration || 1)) * 100}%`, width: 2, background: "#1d2433" }} />
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <button type="button" style={btn(inPt == null)} onClick={keepStart}>{inPt == null ? "Keep from here (I)" : `Keeping from ${clock(inPt)}…`}</button>
                  <button type="button" style={{ ...btn(inPt != null), ...(inPt != null ? { background: "#15803d", borderColor: "#15803d" } : {}) }} onClick={keepEnd} disabled={inPt == null}>…to here (O)</button>
                  <span style={{ flex: 1 }} />
                  {[1, 2, 4].map((r) => <button key={r} type="button" style={{ ...mini, ...(rate === r ? { background: UI_BLUE, color: "#fff", borderColor: UI_BLUE } : {}) }} onClick={() => setRate(r)}>{r}×</button>)}
                  <button type="button" style={mini} onClick={() => pickTape(selP.name)} title="Open a different tape for him">Change tape</button>
                </div>
                {(() => {
                  const k = kept(selP.name);
                  const ok = k >= TARGET[0] && k <= TARGET[1];
                  return <div style={{ fontSize: 13, fontWeight: 900, color: ok ? "#15803d" : k > TARGET[1] ? "#a52a1e" : "#b7791f" }}>Kept {clock(k)} of {clock(tape.duration)} · target 1:00–1:30{ok ? " ✓" : k > TARGET[1] ? " — over" : ""}</div>;
                })()}
                <div style={{ display: "grid", gap: 4, maxHeight: 300, overflowY: "auto" }}>
                  {(cuts[selP.name] || []).map((c, j) => (
                    <div key={j} style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 800, padding: "4px 6px", borderRadius: 6, background: "#f6f8fb", borderLeft: `4px solid ${UI_GOLD}` }}>
                      <button type="button" style={{ ...mini, border: "none", background: "none", color: UI_BLUE }} onClick={() => playCut(c)} title="Play it">▶</button>
                      <span style={{ width: 18, color: "#7a8597" }}>{j + 1}</span>
                      <button type="button" style={mini} onClick={() => editCut(j, { in: Math.max(0, c.in - 0.5) })}>−</button>
                      <span style={{ fontVariantNumeric: "tabular-nums" }}>{clock(c.in)}</span>
                      <button type="button" style={mini} onClick={() => editCut(j, { in: Math.min(c.out - 0.3, c.in + 0.5) })}>+</button>
                      <span style={{ color: "#7a8597" }}>→</span>
                      <button type="button" style={mini} onClick={() => editCut(j, { out: Math.max(c.in + 0.3, c.out - 0.5) })}>−</button>
                      <span style={{ fontVariantNumeric: "tabular-nums" }}>{clock(c.out)}</span>
                      <button type="button" style={mini} onClick={() => editCut(j, { out: Math.min(tape.duration, c.out + 0.5) })}>+</button>
                      <span style={{ flex: 1, textAlign: "right", color: "#7a8597" }}>{(c.out - c.in).toFixed(1)}s</span>
                      <button type="button" style={{ ...mini, color: "#0e7490" }} onClick={() => addToIntro(selP.name, c)} title="Put this keeper (or its first few seconds — trim it in Intro) in the cold open">+ Intro</button>
                      <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => dropCut(j)}>✕</button>
                    </div>
                  ))}
                  {!(cuts[selP.name] || []).length && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>Play his tape; press I where a keeper starts and O where it ends. A keeper can hold several plays — just cut the fat. K plays / pauses the tape.</div>}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
