// src/components/classBreakdown/ClassStudio.jsx
//
// EDIT for Recruiting Wrap-Up videos (user, 2026-11-27): the whole video put
// together on the site, like the Draft Breakdowns' EDIT — but the film comes
// from each player's HIGHLIGHT TAPE (an MP4 the admin has, 4–10 minutes), not
// the Film Manager library, cut down to ~1:00–1:30 a player.
//
//   1. Face cam: the recording — the video's clock and its audio.
//   2. Sections: Class map → By the Numbers → each player (in the tab's
//      order). When each starts: Now / ± / M as the recording plays.
//   3. Each player's tape: opened from this computer (nothing is uploaded;
//      the file is remembered in this browser). Cut the fat: I where a keeper
//      starts, O where it ends — a keeper can hold several plays. 1× / 2× / 4×.
//      The kept clips play back to back in his film window (looping if his
//      section runs long), starting as his map intro fades into film.
//   4. Export: the finished 1080p MP4 (utils/studio/exportMp4.js).
//
// Kept in this browser: the sections' times and every player's cuts (per
// school + side), and each tape's file handle (IndexedDB).
import { useEffect, useMemo, useRef, useState } from "react";
import { filmAt } from "../../utils/studio/timeline";
import { drawCover, exportMp4, EXPORT } from "../../utils/studio/exportMp4";
import { saveFileHandle, savedFileHandle } from "../../utils/film/library";
import { drawFilm, drawIntro, drawNumbers, drawTitle, FACE, H, INTRO_SECONDS, POS_GROUPS, VID, W } from "./draw";
import { defaultFeatured, drawProgressBar } from "../../utils/video/progressBar";
import { FeatureStar, IconButton, IconPicker } from "../video/ChapterIcon";

const UI_BLUE = "#0055a5";
const UI_GOLD = "#f6a21d";
const SEG_COLORS = ["#0055a5", "#6d28d9", "#15803d", "#a52a1e", "#b7791f", "#0e7490", "#be185d"];
const TARGET = [60, 90]; // a player's film: 1:00 – 1:30
const FADE_IN = 0.6; // his film starts this long before his intro ends (the map fades into it)
const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${(Math.max(0, s) % 60).toFixed(1).padStart(4, "0")}`;
const btn = (primary) => ({ border: `1px solid ${primary ? UI_BLUE : "#cfd7e3"}`, background: primary ? UI_BLUE : "#fff", color: primary ? "#fff" : "#1d2433", borderRadius: 8, padding: "6px 12px", fontWeight: 800, fontSize: 13, cursor: "pointer" });
const mini = { ...btn(false), padding: "2px 7px", fontSize: 11 };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#5b6b84" };
const box = { display: "grid", gap: 8, padding: 12, border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" };
const slug = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

/** props: cb (the tab's class: school, side, players, theme, images, classAll), onClose */
export default function ClassStudio({ cb, onClose }) {
  const storeKey = `wd.classstudio.${slug(cb.school)}.${cb.side}`;
  const tapeId = (name) => `classtape:${slug(cb.school)}:${slug(name)}`;
  const sections = useMemo(() => [
    { key: "map", label: "Class map" },
    { key: "numbers", label: "By the Numbers" },
    ...cb.players.map((p, i) => ({ key: `p:${p.name}`, label: p.name, i })),
  ], [cb.players]);
  const stored = useMemo(() => load(storeKey) || {}, [storeKey]);

  const [face, setFace] = useState(null); // { file, url, duration }
  const [marks, setMarks] = useState(stored.marks || null); // { sectionKey: seconds }
  const [cuts, setCuts] = useState(stored.cuts || {}); // { playerName: [{ in, out }] }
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
  const faceRef = useRef(null);
  const filmRef = useRef(null);
  const tapeRef = useRef(null);
  const cancelRef = useRef(false);
  useEffect(() => { save(storeKey, { marks, cuts, barOn, barIcons, featured: featuredPick }); }, [marks, cuts, barOn, barIcons, featuredPick]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // ── 1 · Face cam ──
  const openFace = (file) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      const d = v.duration || 0;
      setFace((old) => { if (old?.url) URL.revokeObjectURL(old.url); return { file, url, duration: d }; });
      setMarks((m) => {
        if (m && sections.every((s) => m[s.key] != null && m[s.key] <= d)) return m;
        // Default: the map ~15 s, the numbers ~20 s, the rest split between the players.
        const out = { map: 0, numbers: Math.min(15, d * 0.06) };
        const start = out.numbers + Math.min(20, d * 0.08);
        const n = Math.max(1, cb.players.length);
        cb.players.forEach((p, i) => { out[`p:${p.name}`] = Math.round((start + ((d - start) * i) / n) * 10) / 10; });
        return out;
      });
      setMsg(`Face cam: ${file.name} (${clock(d)}).`);
    };
    v.onerror = () => setMsg("That file won't play here — it needs to be an MP4 (H.264).");
    v.src = url;
  };
  const duration = face?.duration || 0;

  // ── 2 · Sections ──
  const startOf = (k) => (k === sections[0].key ? 0 : marks?.[k] ?? 0);
  const endOf = (k) => { const i = sections.findIndex((s) => s.key === k); return i < sections.length - 1 ? startOf(sections[i + 1].key) : duration; };
  const secAt = (s) => { let at = sections[0]; sections.forEach((x) => { if (startOf(x.key) <= s) at = x; }); return at; };
  const setMark = (k, v) => setMarks((m) => ({ ...m, [k]: Math.max(0, Math.min(duration, Math.round(v * 10) / 10)) }));
  const markNow = () => {
    if (!marks) return;
    const now = faceRef.current?.currentTime ?? t;
    const next = sections.slice(1).find((s) => (marks[s.key] ?? Infinity) > now + 0.05);
    if (next) setMark(next.key, now);
  };

  // ── The film, laid out: each player's kept clips from his intro's fade on. ──
  const cutsOf = (name) => (cuts[name] || []).filter((c) => c.out - c.in > 0.05);
  const layout = useMemo(() => {
    if (!marks || !duration) return [];
    const out = [];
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
    return out;
  }, [marks, duration, cuts, sections]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const overlayAt = (s, into) => {
    const sec = secAt(s);
    if (sec.key === "map") return stillOf("map", (c) => drawTitle(c, cb));
    if (sec.key === "numbers") return stillOf("numbers", (c) => drawNumbers(c, fcb));
    const local = s - startOf(sec.key);
    if (local < INTRO_SECONDS) {
      const c = into || introC.current || (introC.current = Object.assign(document.createElement("canvas"), { width: W, height: H }));
      drawIntro(c.getContext("2d"), fcb, sec.i, local);
      return c;
    }
    return stillOf(`film${sec.i}`, (c) => drawFilm(c, fcb, sec.i));
  };

  // ── Playback ──
  const toggle = () => {
    const v = faceRef.current;
    if (!v || !face) return;
    if (v.paused) v.play().then(() => setPlaying(true)).catch(() => {}); else { v.pause(); setPlaying(false); }
  };
  const seek = (s) => { const v = faceRef.current; if (v) v.currentTime = Math.max(0, Math.min(duration, s)); setT(Math.max(0, Math.min(duration, s))); };
  const urls = useMemo(() => Object.fromEntries(Object.entries(tapes).filter(([, x]) => x.url).map(([n, x]) => [n, x.url])), [tapes]);
  const live = useRef({});
  // ── The progress bar: every section but the class map (a full-screen map) ──
  const barChapters = marks && duration ? sections.map((s) => ({ t: startOf(s.key), id: s.key, label: s.label })) : [];
  const posOf = (s) => (s.i != null ? String(cb.players[s.i]?.pos || "").toUpperCase().slice(0, 4) : "");
  const defIcon = (s) => (s.key === "map" ? "vec:pin" : s.key === "numbers" ? "vec:hash" : posOf(s) || "vec:person");
  const barIconMap = Object.fromEntries(sections.map((s) => [s.key, barIcons[s.key] ?? defIcon(s)]).filter(([, v]) => v));
  const featured = barChapters.some((c) => c.id === featuredPick) ? featuredPick : defaultFeatured(barChapters);
  const drawBar = (ctx, s) => {
    if (!barOn || !barChapters.length || secAt(s).key === "map") return;
    drawProgressBar(ctx, { accent: cb.theme.GOLD, dark: cb.theme.NAVY, t: s, total: duration, chapters: barChapters, icons: barIconMap, featured });
  };
  live.current = { face, marks, duration, layout, urls, playing, overlayAt, drawBar };
  useEffect(() => {
    let raf = 0;
    let lastUi = 0;
    const tick = () => {
      const L = live.current;
      const c = canvasRef.current;
      const fv = filmRef.current;
      const v = faceRef.current;
      if (c) {
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        const now = v ? v.currentTime : 0;
        if (L.marks && L.duration) {
          const hit = filmAt(L.layout, now);
          if (fv) {
            const url = hit ? L.urls[hit.item.src.path] : "";
            if (url && fv.dataset.src !== url) { fv.src = url; fv.dataset.src = url; }
            if (hit && url && fv.readyState >= 1) {
              if (Math.abs(fv.currentTime - hit.srcTime) > (L.playing ? 0.35 : 0.04) && !fv.seeking) fv.currentTime = hit.srcTime;
              if (L.playing && fv.paused) fv.play().catch(() => {});
            }
            if ((!L.playing || !hit) && !fv.paused) fv.pause();
            if (hit && url && fv.readyState >= 2) drawCover(ctx, fv, VID);
          }
          if (v && v.readyState >= 2) drawCover(ctx, v, FACE);
          ctx.drawImage(L.overlayAt(now), 0, 0);
          L.drawBar(ctx, now);
        } else {
          ctx.drawImage(L.overlayAt(0), 0, 0);
        }
        const tn = performance.now();
        if (tn - lastUi > 120) { lastUi = tn; if (v) { setT(v.currentTime); if (v.paused && L.playing) setPlaying(false); } }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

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
  useEffect(() => {
    const onKey = (e) => {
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
  const missing = [...new Set(layout.map((x) => x.src.path))].filter((n) => !tapes[n]?.file);
  const doExport = async () => {
    if (!face || !marks) return;
    if (missing.length) { setMsg(`Open these tapes first: ${missing.join(", ")}.`); return; }
    if (!window.showSaveFilePicker) { setMsg("Export needs Chrome or Edge."); return; }
    let handle;
    try { handle = await window.showSaveFilePicker({ suggestedName: `${slug(cb.school)}-${cb.year}-recruiting-wrap-up-${cb.side}.mp4`, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); } catch { return; }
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
        duration, faceFile: face.file, layout,
        files: Object.fromEntries(Object.entries(tapes).filter(([, x]) => x.file).map(([n, x]) => [n, x.file])),
        boxesAt: () => ({ VID, FACE }),
        overlayAt: async (s) => {
          const o = overlayAt(s, ovC);
          if (!barOn || secAt(s).key === "map") return o;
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

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ fontSize: 18, fontWeight: 900, color: "#1d2433", flex: 1 }}>Edit · {cb.school} {cb.year} Recruiting Wrap-Up · {cb.side === "offense" ? "Offense" : "Defense"}</div>
        {onClose && <button type="button" style={btn(false)} onClick={onClose}>Back to the graphics</button>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
        <div style={box}>
          <div style={head}>1 · Face cam — everything is pegged to it</div>
          <label style={{ ...btn(!face), justifySelf: "start" }}>{face ? "Change recording" : "Upload face cam (MP4)"}
            <input type="file" accept="video/mp4,video/*" style={{ display: "none" }} onChange={(e) => openFace(e.target.files?.[0])} />
          </label>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>{face ? `${face.file.name} · ${clock(face.duration)}` : "Your face + audio. It sets the video's length and clock."}</div>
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
          <video ref={faceRef} src={face?.url || undefined} style={{ display: "none" }} playsInline onEnded={() => setPlaying(false)} />
          <video ref={filmRef} muted playsInline style={{ display: "none" }} />
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button type="button" style={btn(true)} onClick={toggle} disabled={!face}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
            <button type="button" style={btn(false)} onClick={markNow} disabled={!face} title="The next section starts now (M)">Next section now (M)</button>
            <span style={{ fontSize: 13, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{clock(t)} / {clock(duration)}</span>
            {cur && <span style={{ fontSize: 12, fontWeight: 900, color: UI_BLUE, textTransform: "uppercase" }}>{cur.label}</span>}
          </div>
          {marks && duration > 0 && (
            <div style={{ position: "relative", height: 54, borderRadius: 8, overflow: "hidden", background: "#eef2f7", cursor: "pointer" }}
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * duration); }}>
              {sections.map((s, i) => (
                <div key={s.key} title={s.label} style={{ position: "absolute", left: `${(startOf(s.key) / duration) * 100}%`, width: `${((endOf(s.key) - startOf(s.key)) / duration) * 100}%`, top: 0, height: 26,
                  background: SEG_COLORS[i % SEG_COLORS.length], color: "#fff", fontSize: 10, fontWeight: 900, padding: "6px 4px", boxSizing: "border-box", overflow: "hidden", whiteSpace: "nowrap", borderRight: "2px solid #fff" }}>{s.label}</div>
              ))}
              {layout.map((x, i) => (
                <div key={i} style={{ position: "absolute", left: `${(x.start / duration) * 100}%`, width: `${((x.end - x.start) / duration) * 100}%`, top: 30, height: 20, background: x.pass ? "#c3cad4" : tapes[x.src.path]?.file ? "#5b6b84" : "#e8a39c", borderRight: "1px solid #fff", boxSizing: "border-box" }} />
              ))}
              <div style={{ position: "absolute", left: `${(t / duration) * 100}%`, top: 0, bottom: 0, width: 2, background: "#1d2433" }} />
            </div>
          )}
          <div style={{ ...box, gridTemplateColumns: "1fr auto", alignItems: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
              {prog ? prog.status : `4 · Export: 1080p · ${EXPORT.fps} fps · H.264 + AAC, rendered on this computer and saved where you choose.`}
              {prog && <div style={{ height: 6, background: "#eef2f7", borderRadius: 3, marginTop: 6 }}><div style={{ height: 6, width: `${(prog.i / prog.n) * 100}%`, background: UI_BLUE, borderRadius: 3 }} /></div>}
            </div>
            {prog ? <button type="button" style={btn(false)} onClick={() => { cancelRef.current = true; }}>Cancel</button>
              : <button type="button" style={btn(true)} onClick={doExport} disabled={!face || !marks}>Export MP4</button>}
          </div>
          {msg && <div style={{ fontSize: 13, fontWeight: 800 }}>{msg}</div>}
        </div>

        <div style={{ display: "grid", gap: 10 }}>
          {/* Sections */}
          <div style={box}>
            <div style={head}>2 · Sections — when each starts</div>
            {!marks && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>Upload your face cam first.</div>}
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
                    {s.key === "map" && <span style={{ fontSize: 10, fontWeight: 800, color: "#9aa5b5" }}>bar hidden on the map</span>}
                    {featured === s.key && <span style={{ fontSize: 10, fontWeight: 900, color: "#b7791f" }}>FEATURED</span>}
                  </div>
                  {iconFor === s.key && (
                    <IconPicker value={barIcons[s.key]} extras={extras} onClose={() => setIconFor(null)}
                      onPick={(v) => setBarIcons((m) => { const x = { ...m }; if (v == null) delete x[s.key]; else x[s.key] = v; return x; })} />
                  )}
                </div>
              );
            })}
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>★ = the featured section (the last by default) — the one this video sells. Position labels (QB, WR …) are in each icon list.</div>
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
  );
}
