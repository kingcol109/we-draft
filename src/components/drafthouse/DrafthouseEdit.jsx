// src/components/drafthouse/DrafthouseEdit.jsx
//
// NFL Drafthouse → Edit (user, 2026-12-03): the whole video, from the two
// Live Editors' edits — the talk takes (Intro / Needs / Targets, in script
// order) then the mock takes — in the package's frame (frame.js):
//
//   Focus      when to focus on a target: the board animates into his own
//              graphic, and back. Default: each target's script take (his box
//              in the script); add / move / drop them here.
//   Pick on    "the pick he's on" — the area above the mock shows it (on the
//              clock / up next / pick made). Default: each time one of his
//              picks came on the clock in the sim (the takes' logs).
//   Picks      when a pick happens: the whole screen becomes that pick (the
//              takeover, look.takeover), then back. Default: the moment he
//              made it in the sim.
//   Bar        the other videos' progress bar along the bottom: on / off, each
//              section's icon, the featured section (the mock by default).
//   Export     the finished 1080p MP4 (exportMp4 — one encode): the talk takes'
//              camera, then the mock's sim in its window + its face cam; the
//              sound is the face cam's mic throughout. Chapters for the description.
import { useEffect, useMemo, useRef, useState } from "react";
import { FaceDeck } from "../../utils/studio/faceCam";
import { drawCover, exportMp4 } from "../../utils/studio/exportMp4";
import { barFor, chapterList, chaptersText, clockBy, clockMarkAt, defaultFocus, defaultMarkers, focusAt, lineUp, mockMoments, picksBy, sectionAt, sectionSpans, SECTIONS, takeoverAt, userPicks } from "../../utils/drafthouse/video";
import { boxesAt, drawFrame, H, W } from "./frame";
import { usePlayerImages } from "./assets";
import { FeatureStar, IconButton, IconPicker, useIconImages } from "../video/ChapterIcon";
import { UI_BLUE, btn, mini, head, box } from "./ui";
const SEG_COLORS = { intro: "#6d28d9", needs: "#be185d", targets: "#0e7490", mock: "#0055a5" };
const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
const OFF = { x: -8, y: -8, w: 4, h: 4 }; // the sim's window when it's not on screen (drawn off the canvas)
const inp = { border: "1px solid #cfd7e3", borderRadius: 6, padding: "3px 6px", fontSize: 12 };
const r2 = (x) => Math.round(x * 100) / 100;
const splitName = (name = "") => { const [first, ...rest] = String(name).trim().split(/\s+/); return { first: first || "", last: rest.join(" ") }; };
// A drafted player's position → the needs it fills.
const FILLS = { G: ["G", "IOL"], OG: ["G", "IOL"], C: ["C", "IOL"], IOL: ["G", "C", "IOL"], T: ["OT"], OT: ["OT"], DT: ["IDL"], DL: ["IDL", "EDGE"], IDL: ["IDL"], DI: ["IDL"], DE: ["EDGE"], ED: ["EDGE"], EDGE: ["EDGE"], OLB: ["LB", "EDGE"], ILB: ["LB"], LB: ["LB"], CB: ["CB"], S: ["S"], FS: ["S"], SS: ["S"], HB: ["RB"], RB: ["RB"] };

export default function DrafthouseEdit({ active, look, team, year, needs, targets, picksHeld, byId, talkDrop, mockDrop, partSeg, marks, setMarks, wantCard, siteLogo, access, onAllowFolder, onOpenEditor }) {
  // ── The takes' files ──
  const [files, setFiles] = useState({}); // name → { file, url }
  const loadFiles = (drop, names) => {
    let c = false;
    (async () => {
      const add = {};
      for (const n of names) {
        if (!n || files[n] || add[n]) continue; // eslint-disable-line no-continue
        const f = await drop.file(n); // eslint-disable-line no-await-in-loop
        if (f) add[n] = { file: f, url: URL.createObjectURL(f) };
      }
      if (!c && Object.keys(add).length) setFiles((x) => ({ ...x, ...add }));
    })();
    return () => { c = true; };
  };
  useEffect(() => (talkDrop.dir ? loadFiles(talkDrop, (talkDrop.edit?.clips || []).map((c) => c.film)) : undefined), [talkDrop.edit, talkDrop.dir, talkDrop.saving.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (mockDrop.dir ? loadFiles(mockDrop, (mockDrop.edit?.clips || []).flatMap((c) => [c.film, c.face])) : undefined), [mockDrop.edit, mockDrop.dir, mockDrop.saving.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const talk = useMemo(() => (talkDrop.edit?.clips || []).filter((c) => files[c.film] && c.out > c.in).map((c) => ({ ...c, part: c.part ?? c.playId })), [talkDrop.edit, files]);
  const mock = useMemo(() => (mockDrop.edit?.clips || []).filter((c) => files[c.film] && c.out > c.in), [mockDrop.edit, files]);
  const lined = useMemo(() => lineUp(talk, mock), [talk, mock]);
  const spans = useMemo(() => sectionSpans(lined, partSeg), [lined, partSeg]);
  const logs = useMemo(() => Object.fromEntries((mockDrop.takes || []).map((t) => [t.stem, t.log || {}])), [mockDrop.takes]);
  const moments = useMemo(() => mockMoments(lined, logs), [lined, logs]);
  const uPicks = useMemo(() => userPicks(logs), [logs]);
  const defaults = useMemo(() => ({ focus: defaultFocus(lined), ...defaultMarkers(moments) }), [lined, moments]);
  const focus = marks.focus || defaults.focus;
  const clocks = marks.clocks || defaults.clocks;
  const picks = marks.picks || defaults.picks;
  const setList = (k, fn) => setMarks((m) => ({ ...m, [k]: fn(m[k] || defaults[k]) }));
  const duration = lined.duration;
  // The progress bar: marks.bar = { on, icons, featured }.
  const barStore = marks.bar || {};
  const setBar = (p) => setMarks((m) => ({ ...m, bar: { ...(m.bar || {}), ...p } }));
  const [iconFor, setIconFor] = useState(null);
  const barBase = useMemo(() => barFor(spans, duration, barStore), [spans, duration, barStore]); // eslint-disable-line react-hooks/exhaustive-deps
  const iconImgs = useIconImages(barBase.icons);
  const bar = useMemo(() => ({ ...barBase, images: iconImgs }), [barBase, iconImgs]);

  // Players to draw: the targets and his picks.
  const pickPlayers = useMemo(() => Object.values(uPicks).filter((p) => p.pid).map((p) => {
    const pl = byId[p.pid] || {};
    const tg = targets.find((x) => x.id === p.pid);
    return { id: p.pid, ...splitName(p.name), pos: p.pos, school: p.school, shot: tg?.shot || "", logo: pl.logoDark || pl.logo || "" };
  }), [uPicks, byId, targets]);
  const imgs = usePlayerImages(useMemo(() => [...targets, ...pickPlayers.filter((p) => !targets.some((x) => x.id === p.id))], [targets, pickPlayers]), { year, withCard: wantCard });

  // ── The frame at t ──
  const pickRow = (o) => {
    const held = picksHeld.find((p) => p.o === o) || {};
    const up = uPicks[o] || {};
    return { o, r: up.r ?? held.r, n: up.n ?? held.n, via: held.via || null, pid: up.pid, name: up.name, pos: up.pos, school: up.school, ...splitName(up.name) };
  };
  const stAt = (t) => {
    const sp = sectionAt(spans, t);
    const section = sp?.key || "intro";
    const i = spans.indexOf(sp);
    const fo = section === "targets" ? focusAt(focus, t) : null;
    const st = { t, section, since: sp ? t - sp.a : 0, fromIntro: i > 0 && spans[i - 1].key === "intro", look, team, year, needs, targets, imgs, picksHeld, siteLogo, bar };
    if (fo) { st.focus = fo; st.focusTarget = targets.find((p) => p.id === fo.f.pid) || null; if (!st.focusTarget) st.focus = null; }
    if (section === "mock") {
      const made = picksBy(lined, logs, t);
      const madeO = new Set(made.map((p) => p.o));
      const cm = clockMarkAt(clocks, t);
      const live = clockBy(lined, logs, t);
      st.clock = cm ? { pick: pickRow(cm.o), onClock: !!live && live.o === cm.o && live.user, made: madeO.has(cm.o) } : null;
      const secs = look.takeoverSecs || 6;
      st.haul = picks.filter((m) => m.at <= t).sort((a, b) => a.o - b.o).map((m) => ({ ...pickRow(m.o), fresh: Math.min(1, Math.max(0, (t - m.at - secs) / 1.2)) }));
      const filled = new Set(st.haul.flatMap((p) => FILLS[p.pos] || [p.pos]));
      st.needsLeft = needs.filter((n) => n.on !== false && !filled.has(n.key)).map((n) => n.name);
      const gone = new Set(made.map((p) => p.pid).filter(Boolean));
      st.targetsLeft = targets.filter((p) => !gone.has(p.id));
      const tk = takeoverAt(picks, t, secs);
      if (tk) st.takeover = { pick: pickRow(tk.m.o), k: tk.k, dur: tk.dur };
    }
    return st;
  };
  const live = useRef({});
  live.current = { stAt, lined };

  // ── The preview: the face cam deck (every clip) + the sim deck (the mock's) ──
  const faceDeck = useRef(null);
  const filmDeck = useRef(null);
  if (!faceDeck.current) faceDeck.current = new FaceDeck();
  if (!filmDeck.current) filmDeck.current = new FaceDeck();
  useEffect(() => () => { faceDeck.current.destroy(); filmDeck.current.destroy(); }, []);
  useEffect(() => {
    faceDeck.current.setClips(lined.clips.map((c) => ({ id: c.id, url: files[c.kind === "talk" ? c.film : c.face || c.film]?.url, in: c.in, out: c.out })).filter((c) => c.url));
    filmDeck.current.setClips(lined.clips.filter((c) => c.kind === "mock").map((c) => ({ id: c.id, url: files[c.film].url, in: c.in, out: c.out })));
    Object.values(filmDeck.current.els).forEach((el) => { el.muted = true; });
    // A mock take with no face cam file: its sound is the sim's (that deck isn't muted then — rare).
  }, [lined, files]);

  const canvasRef = useRef(null);
  const overlay = useMemo(() => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; }, []);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const draw = (tt) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    const st = live.current.stAt(tt);
    const boxes = drawFrame(overlay.getContext("2d"), st);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const fv = filmDeck.current.video;
    if (boxes.FILM && fv && fv.readyState >= 2) drawCover(ctx, fv, boxes.FILM);
    ctx.drawImage(overlay, 0, 0);
    const cv2 = faceDeck.current.video;
    if (boxes.FACE.w > 0 && cv2 && cv2.readyState >= 2) drawCover(ctx, cv2, boxes.FACE);
  };
  const syncFilm = (tt, force = false) => {
    const L = live.current.lined;
    const ft = tt - L.talkLen;
    const fd = filmDeck.current;
    if (ft < 0 || !fd.spans.length) { fd.pause(); return; }
    if (force || Math.abs(fd.currentTime - ft) > 0.25) fd.seek(ft);
    if (playing && fd.paused) fd.play().catch(() => {});
  };
  const seek = (tt) => {
    const x = Math.max(0, Math.min(duration, tt));
    faceDeck.current.seek(x);
    syncFilm(x, true);
    setT(x);
    setTimeout(() => draw(x), 120);
    setTimeout(() => draw(x), 400);
  };
  useEffect(() => {
    if (!playing) { faceDeck.current.pause(); filmDeck.current.pause(); return undefined; }
    faceDeck.current.play().catch(() => setPlaying(false));
    let raf;
    const loop = () => {
      const fd = faceDeck.current;
      fd.tick();
      filmDeck.current.tick();
      const tt = fd.currentTime;
      if (fd.paused || tt >= duration - 0.02) { setPlaying(false); return; }
      syncFilm(tt);
      draw(tt);
      setT(tt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!playing) draw(t); }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!active) setPlaying(false); }, [active]);

  // ── Export ──
  const [prog, setProg] = useState(null);
  const [msg, setMsg] = useState("");
  const cancelRef = useRef(false);
  const doExport = async () => {
    if (!duration) { setMsg("Nothing recorded yet."); return; }
    if (!window.showSaveFilePicker) { setMsg("Export needs Chrome or Edge."); return; }
    let handle;
    try { handle = await window.showSaveFilePicker({ suggestedName: `nfl-drafthouse-${team.abbr.toLowerCase()}-${year}.mp4`, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); } catch { return; }
    setPlaying(false);
    cancelRef.current = false;
    const started = Date.now();
    setProg({ i: 0, n: 1, status: "Starting…" });
    const L = live.current;
    try {
      const writable = await handle.createWritable();
      const mockFiles = {};
      L.lined.clips.filter((c) => c.kind === "mock").forEach((c) => { mockFiles[c.film] = files[c.film].file; });
      await exportMp4(writable, {
        duration: L.lined.duration,
        faceClips: L.lined.clips.map((c) => ({ file: (files[c.kind === "talk" ? c.film : c.face || c.film] || files[c.film]).file, in: c.in, out: c.out })),
        layout: L.lined.clips.filter((c) => c.kind === "mock").map((c) => ({ start: c.start, end: c.end, in: c.in, out: c.out, src: { path: c.film } })),
        files: mockFiles,
        boxesAt: (tt) => { const b = boxesAt(L.stAt(tt)); return { VID: b.FILM || OFF, FACE: b.FACE, hold: false }; },
        overlayAt: async (tt) => { drawFrame(overlay.getContext("2d"), L.stAt(tt)); return overlay; },
        faceOver: true,
        onProgress: setProg,
        isCancelled: () => cancelRef.current,
      });
      setMsg(`Exported ${handle.name} (${clock(L.lined.duration)}) in ${Math.round((Date.now() - started) / 1000)} s.`);
    } catch (e) {
      setMsg(e.message === "cancelled" ? "Export cancelled." : `Export failed: ${e.message}`);
    }
    setProg(null);
  };

  const targetName = (pid) => { const p = targets.find((x) => x.id === pid); return p ? `${p.first} ${p.last}` : pid; };
  const pickLabel = (o) => { const p = pickRow(o); return `${p.r ?? "?"}.${String(p.n ?? o).padStart(2, "0")}${p.name ? ` ${p.name}` : ""}`; };
  const chapters = chaptersText(chapterList(spans, { focus, picks, name: (pid) => `Target: ${targetName(pid)}`, pickName: (o) => `Pick ${pickLabel(o)}` }));
  const myOs = [...new Set([...picksHeld.map((p) => p.o), ...Object.keys(uPicks).map(Number)])].sort((a, b) => a - b);
  const atPlayhead = r2(t);
  const nudge = (k, id, d) => setList(k, (l) => l.map((x) => (x.id === id ? { ...x, at: Math.max(0, r2(x.at + d)) } : x)));
  const drop = (k, id) => setList(k, (l) => l.filter((x) => x.id !== id));
  const patch = (k, id, p) => setList(k, (l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const addTo = (k, item) => setList(k, (l) => [...l, { id: `${k[0]}${Date.now().toString(36)}`, ...item }].sort((a, b) => a.at - b.at));

  const needsFolder = access !== "granted" || !talkDrop.dir || !mockDrop.dir;
  const curSec = sectionAt(spans, t);
  const markerRow = (k, m, label, extra = null) => (
    <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "3px 0", borderTop: "1px solid #eef2f7" }}>
      <button onClick={() => seek(Math.max(0, m.at - 1))} style={{ ...mini, fontWeight: 900, width: 54 }}>{clock(m.at)}</button>
      <button onClick={() => nudge(k, m.id, -0.5)} style={mini}>−½</button>
      <button onClick={() => nudge(k, m.id, 0.5)} style={mini}>+½</button>
      <button onClick={() => patch(k, m.id, { at: atPlayhead })} style={mini} title="Move it to the playhead">⇤ here</button>
      <span style={{ flex: 1 }}>{label}</span>
      {extra}
      <button onClick={() => drop(k, m.id)} style={{ ...mini, color: "#a52a1e" }}>✕</button>
    </div>
  );

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {needsFolder && (
        <div style={{ ...box, background: "#fff8e6" }}>
          The takes are read from Live Drop. <button onClick={onAllowFolder} style={btn(true)}>{access !== "granted" ? "Pick the film folder" : "Allow"}</button>
          <span style={{ fontSize: 12 }}>
            <button onClick={() => talkDrop.open(true)} style={mini}>Open the talk takes</button>{" "}
            <button onClick={() => mockDrop.open(true)} style={mini}>Open the mock takes</button>
          </span>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 420px", gap: 12, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 8 }}>
          <canvas ref={canvasRef} width={W} height={H} style={{ width: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: 10 }} />
          <div onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * duration); }}
            style={{ position: "relative", height: 34, borderRadius: 6, overflow: "hidden", background: "#e3e8ef", cursor: "pointer" }}>
            {spans.map((s) => <div key={s.key} title={SECTIONS.find((x) => x.key === s.key)?.label} style={{ position: "absolute", top: 0, bottom: 12, left: `${(100 * s.a) / Math.max(1, duration)}%`, width: `${(100 * (s.b - s.a)) / Math.max(1, duration)}%`, background: SEG_COLORS[s.key], borderRight: "2px solid #fff" }} />)}
            {focus.map((f) => <div key={f.id} title={`Focus: ${targetName(f.pid)}`} style={{ position: "absolute", bottom: 0, height: 10, background: "#9333ea", left: `${(100 * f.at) / Math.max(1, duration)}%`, width: `${(100 * f.dur) / Math.max(1, duration)}%`, borderRadius: 3 }} />)}
            {clocks.map((m) => <div key={m.id} title={`On: ${pickLabel(m.o)}`} style={{ position: "absolute", bottom: 0, height: 12, width: 3, background: "#2563eb", left: `${(100 * m.at) / Math.max(1, duration)}%` }} />)}
            {picks.map((m) => <div key={m.id} title={`Pick: ${pickLabel(m.o)}`} style={{ position: "absolute", top: 0, bottom: 0, width: 4, background: "#f6a21d", left: `${(100 * m.at) / Math.max(1, duration)}%` }} />)}
            <div style={{ position: "absolute", top: 0, bottom: 0, width: 2, background: "#e5383b", left: `${(100 * t) / Math.max(1, duration)}%` }} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => setPlaying((p) => !p)} disabled={!duration} style={btn(true)}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
            <button onClick={() => seek(t - 5)} style={mini}>−5 s</button>
            <button onClick={() => seek(t + 5)} style={mini}>+5 s</button>
            <span style={{ fontWeight: 900 }}>{clock(t)} / {clock(duration)}</span>
            {curSec && <span style={{ fontSize: 12, fontWeight: 900, color: "#fff", background: SEG_COLORS[curSec.key], borderRadius: 999, padding: "2px 10px" }}>{SECTIONS.find((x) => x.key === curSec.key)?.label}</span>}
            <span style={{ marginLeft: "auto", display: "flex", gap: 10, fontSize: 11, color: "#5b6b84" }}>
              <span><i style={{ display: "inline-block", width: 10, height: 6, background: "#9333ea", marginRight: 4 }} />Focus</span>
              <span><i style={{ display: "inline-block", width: 3, height: 10, background: "#2563eb", marginRight: 4 }} />Pick he&apos;s on</span>
              <span><i style={{ display: "inline-block", width: 4, height: 10, background: "#f6a21d", marginRight: 4 }} />Pick takeover</span>
            </span>
          </div>
          {!duration && <div style={{ fontSize: 13, color: "#5b6b84" }}>Nothing recorded yet. Record the talk takes (● Record) and the mock (● Record Mock); their Live Editor edits play here back to back.</div>}
          <div style={{ fontSize: 12, color: "#5b6b84" }}>
            {talk.length} talk clip{talk.length === 1 ? "" : "s"} · {mock.length} mock clip{mock.length === 1 ? "" : "s"} ·{" "}
            <button onClick={() => onOpenEditor("talk")} style={mini}>✂ Talk Live Editor</button>{" "}
            <button onClick={() => onOpenEditor("mock")} style={mini}>✂ Mock Live Editor</button>
          </div>
          {msg && <div style={{ fontSize: 13, background: "#fff8e6", border: "1px solid #f3d38a", borderRadius: 8, padding: "6px 10px" }}>{msg}</div>}
          {prog && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flex: 1, height: 10, background: "#e3e8ef", borderRadius: 5, overflow: "hidden" }}><div style={{ width: `${(100 * prog.i) / prog.n}%`, height: "100%", background: UI_BLUE }} /></div>
              <span style={{ fontSize: 12 }}>{prog.status}</span>
              <button onClick={() => { cancelRef.current = true; }} style={mini}>Cancel</button>
            </div>
          )}
        </div>

        <div style={{ display: "grid", gap: 10 }}>
          <div style={box}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={head}>Focus on a target</div>
              {marks.focus && <button onClick={() => setMarks((m) => ({ ...m, focus: null }))} style={{ ...mini, marginLeft: "auto" }}>Reset from the takes</button>}
            </div>
            <div style={{ fontSize: 12, color: "#5b6b84" }}>The board animates into his graphic for that long, then back. Only in Draft Targets.</div>
            {focus.map((f) => markerRow("focus", f, (
              <select value={f.pid} onChange={(e) => patch("focus", f.id, { pid: e.target.value })} style={inp}>
                {targets.map((p) => <option key={p.id} value={p.id}>{p.first} {p.last}</option>)}
              </select>
            ), <><input type="number" min="2" step="0.5" value={f.dur} onChange={(e) => patch("focus", f.id, { dur: Math.max(2, Number(e.target.value) || 2) })} style={{ ...inp, width: 52 }} /><span>s</span></>))}
            <button onClick={() => targets[0] && addTo("focus", { at: atPlayhead, dur: 12, pid: targets[0].id })} disabled={!targets.length} style={mini}>+ Focus at {clock(t)}</button>
          </div>

          <div style={box}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={head}>The pick he&apos;s on (above the mock)</div>
              {marks.clocks && <button onClick={() => setMarks((m) => ({ ...m, clocks: null }))} style={{ ...mini, marginLeft: "auto" }}>Reset from the sim</button>}
            </div>
            {clocks.map((m) => markerRow("clocks", m, (
              <select value={m.o} onChange={(e) => patch("clocks", m.id, { o: Number(e.target.value) })} style={inp}>
                {myOs.map((o) => <option key={o} value={o}>{pickLabel(o)}</option>)}
              </select>
            )))}
            <button onClick={() => myOs.length && addTo("clocks", { at: atPlayhead, o: myOs.find((o) => !clocks.some((c) => c.o === o)) ?? myOs[0] })} disabled={!myOs.length} style={mini}>+ Pick he&apos;s on from {clock(t)}</button>
          </div>

          <div style={box}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={head}>Pick takeovers</div>
              {marks.picks && <button onClick={() => setMarks((m) => ({ ...m, picks: null }))} style={{ ...mini, marginLeft: "auto" }}>Reset from the sim</button>}
            </div>
            <div style={{ fontSize: 12, color: "#5b6b84" }}>The whole screen becomes the pick ({look.takeoverSecs || 6} s, Graphics tab), then the haul picks it up.</div>
            {picks.map((m) => markerRow("picks", m, (
              <select value={m.o} onChange={(e) => patch("picks", m.id, { o: Number(e.target.value) })} style={inp}>
                {myOs.map((o) => <option key={o} value={o}>{pickLabel(o)}</option>)}
              </select>
            ), imgs[uPicks[m.o]?.pid]?.photo ? null : <span title="No action shot placed — his headshot is used" style={{ color: "#8b5a00" }}>no action shot</span>))}
            <button onClick={() => myOs.length && addTo("picks", { at: atPlayhead, o: myOs.find((o) => !picks.some((c) => c.o === o)) ?? myOs[0] })} disabled={!myOs.length} style={mini}>+ Pick at {clock(t)}</button>
          </div>

          <div style={box}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ ...head, flex: 1 }}>Progress bar</div>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 800, color: "#33415a" }} title="The game-style progress bar along the bottom (in place of the We-Draft.com logo), like the other videos">
                <input type="checkbox" checked={bar.on} onChange={(e) => setBar({ on: e.target.checked })} /> On
              </label>
            </div>
            {bar.on && SECTIONS.filter((s) => s.key !== "intro").map((s, i) => (
              <div key={s.key} style={{ display: "grid", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <FeatureStar on={bar.featured === s.key} onClick={() => setBar({ featured: s.key })} />
                  <IconButton spec={bar.icons[s.key] || ""} fallback={String(i + 1)} open={iconFor === s.key} onClick={() => setIconFor((x) => (x === s.key ? null : s.key))} />
                  <span style={{ flex: 1, fontSize: 12, fontWeight: 800, color: "#1d2433" }}>{s.label}</span>
                  {bar.featured === s.key && <span style={{ fontSize: 10, fontWeight: 900, color: "#b7791f" }}>FEATURED</span>}
                </div>
                {iconFor === s.key && (
                  <IconPicker value={barStore.icons?.[s.key]} extras={team.logoUrl ? [{ spec: `img:${team.logoUrl}`, label: team.abbr }] : []} onClose={() => setIconFor(null)}
                    onPick={(v) => setBar({ icons: (() => { const x = { ...(barStore.icons || {}) }; if (v == null) delete x[s.key]; else x[s.key] = v; return x; })() })} />
                )}
              </div>
            ))}
            <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>★ = the featured section (the mock by default), the one this video sells. The bar is hidden in the intro.</div>
          </div>

          <div style={box}>
            <div style={head}>Export</div>
            <button onClick={doExport} disabled={!!prog || !duration} style={btn(true)}>Export MP4 (1080p)</button>
            <div style={head}>Chapters</div>
            <textarea readOnly value={chapters} rows={6} style={{ fontFamily: "monospace", fontSize: 12, border: "1px solid #e3e8ef", borderRadius: 8, padding: 6 }} />
            <div><button onClick={() => navigator.clipboard?.writeText(chapters)} style={mini}>Copy</button></div>
          </div>
        </div>
      </div>
    </div>
  );
}
