// src/components/motion/MotionLab.jsx
//
// Admin → Motion Lab (user, 2026-12-15): watch and tag the player movement the local film -> motion
// pipeline (C:\Tools\video-ai\pose\capture) pulls out of All-22 film. LOCAL ONLY: the data, the film
// and the tags stay on this PC; everything comes through scripts/motion-lab/api.cjs, which only runs
// under `npm start` (src/setupProxy.js). On the live site this tab just says so.
//
//   Viewer   a plain mannequin per player (own art, built from the 17 tracked joints) on a 3D field;
//            orbit / zoom / follow, play at any speed, the film frame beside it with the player boxed.
//   Tagging  click a player, pick a position, then an action; In / Out set the stretch of the play.
//            Actions you type are saved into that position's list and come back next time.
//   Library  every tag, filtered by position / action; click one to replay it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { drawScene, frameIndex, jumpFrames, speeds, teamColors, topSpeed, YD_S_TO_MPH } from "../../utils/motion/scene";

const UI_BLUE = "#0055a5";
const UI_GOLD = "#f6a21d";
const btn = (primary) => ({ border: `1px solid ${primary ? UI_BLUE : "#334058"}`, background: primary ? UI_BLUE : "#1b2538", color: primary ? "#fff" : "#e8edf5", borderRadius: 8, padding: "6px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer" });
const mini = { ...btn(false), padding: "2px 8px", fontSize: 11 };
const field = { minWidth: 0, border: "1px solid #334058", borderRadius: 8, padding: "6px 9px", fontSize: 13, boxSizing: "border-box", background: "#0f1726", color: "#e8edf5", colorScheme: "dark" };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#9fb0c8" };
const panel = { display: "grid", gap: 8, padding: 12, border: "1px solid #263247", borderRadius: 10, background: "#141c2b", minWidth: 0 };
const chip = (on, color = UI_BLUE) => ({ border: `1px solid ${on ? color : "#334058"}`, background: on ? color : "#1b2538", color: on ? "#fff" : "#e8edf5", borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" });
const RATES = [0.1, 0.25, 0.5, 1];
const VIEWS = {
  sideline: { yaw: -90, pitch: 26, dist: 48 },
  endzone: { yaw: 180, pitch: 16, dist: 34 },
  top: { yaw: -90, pitch: 84, dist: 75 },
  close: { yaw: -120, pitch: 12, dist: 11 },
};
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const api = async (url, opts) => {
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error((j && j.error) || `HTTP ${r.status}`);
  return j;
};
const playLabel = (p) => {
  const c = p.cfbd;
  const what = c ? `${c.kind || ""}${c.down ? ` · ${c.down}&${c.distance}` : ""}` : (p.ball || "");
  return `Play ${p.play}${what ? ` · ${what}` : ""}${p.tags ? ` · 🏷 ${p.tags}` : ""}`;
};
const gameLabel = (g, plays) => { const p = plays.find((q) => q.game === g); return p ? `${p.offense || "?"} O vs ${p.defense || "?"} (${g})` : g; };

export default function MotionLab() {
  const [tab, setTab] = useState("viewer");
  const [plays, setPlays] = useState(null);
  const [listErr, setListErr] = useState(null);
  const [game, setGame] = useState("");
  const [playNo, setPlayNo] = useState(null);
  const [doc, setDoc] = useState(null);
  const [docErr, setDocErr] = useState(null);
  const [store, setStore] = useState(null);            // { vocab, positions, tags }
  const [saveNote, setSaveNote] = useState("");
  const [pending, setPending] = useState(null);         // { game, play, pid, loop } from the library

  // ---------------------------------------------------------------- data
  const loadList = useCallback(() => {
    api("/api/motion/plays").then((j) => { setPlays(j.plays || []); setListErr(j.error || null); }).catch((e) => setListErr(e.message));
  }, []);
  useEffect(() => {
    loadList();
    api("/api/motion/tags").then(setStore).catch(() => setStore({ vocab: {}, positions: [], tags: [] }));
  }, [loadList]);
  const games = useMemo(() => Array.from(new Set((plays || []).map((p) => p.game))), [plays]);
  useEffect(() => { if (!game && games.length) setGame(games[games.length - 1]); }, [games, game]);
  const gamePlays = useMemo(() => (plays || []).filter((p) => p.game === game), [plays, game]);
  useEffect(() => { if (gamePlays.length && !gamePlays.some((p) => p.play === playNo)) setPlayNo(gamePlays[0].play); }, [gamePlays, playNo]);
  useEffect(() => {
    if (!game || playNo == null) return;
    let live = true; setDoc(null); setDocErr(null);
    api(`/api/motion/play?game=${encodeURIComponent(game)}&play=${playNo}`).then((d) => { if (live) setDoc(d); }).catch((e) => live && setDocErr(e.message));
    return () => { live = false; };
  }, [game, playNo]);

  const saveStore = useCallback((next) => {
    setStore(next); setSaveNote("saving…");
    api("/api/motion/tags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vocab: next.vocab, tags: next.tags }) })
      .then((j) => { setSaveNote(`saved ${new Date(j.saved).toLocaleTimeString()}`); loadList(); })
      .catch((e) => setSaveNote(`NOT saved: ${e.message}`));
  }, [loadList]);

  const openTag = (t) => { setGame(t.game); setPlayNo(t.play); setPending({ game: t.game, play: t.play, pid: t.pid, loop: [t.f0, t.f1] }); setTab("viewer"); };

  if (listErr && !plays) {
    return (
      <div style={{ ...panel, color: "#e8edf5" }}>
        <div style={head}>Motion Lab</div>
        <div>Motion Lab only works on the admin PC with the site running locally (<code>npm start</code>) — the movement data and film never leave that computer.</div>
        <div style={{ color: "#9fb0c8", fontSize: 12 }}>({listErr})</div>
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 12, color: "#e8edf5" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontWeight: 900, fontSize: 18 }}>🦴 Motion Lab</span>
        <button style={chip(tab === "viewer")} onClick={() => setTab("viewer")}>Viewer + tagging</button>
        <button style={chip(tab === "library")} onClick={() => setTab("library")}>Tag library{store ? ` (${store.tags.length})` : ""}</button>
        <span style={{ color: "#9fb0c8", fontSize: 12, marginLeft: "auto" }}>{saveNote || "Local only · nothing leaves this PC"}</span>
      </div>
      {tab === "library" ? (
        <Library store={store} plays={plays || []} onOpen={openTag} onDelete={(id) => saveStore({ ...store, tags: store.tags.filter((t) => t.id !== id) })} />
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <select style={{ ...field, maxWidth: 420 }} value={game} onChange={(e) => setGame(e.target.value)}>
              {games.map((g) => <option key={g} value={g}>{gameLabel(g, plays || [])}</option>)}
            </select>
            <button style={mini} onClick={() => { const i = gamePlays.findIndex((p) => p.play === playNo); if (i > 0) setPlayNo(gamePlays[i - 1].play); }}>◀</button>
            <select style={{ ...field, maxWidth: 360 }} value={playNo ?? ""} onChange={(e) => setPlayNo(Number(e.target.value))}>
              {gamePlays.map((p) => <option key={p.play} value={p.play}>{playLabel(p)}</option>)}
            </select>
            <button style={mini} onClick={() => { const i = gamePlays.findIndex((p) => p.play === playNo); if (i >= 0 && i < gamePlays.length - 1) setPlayNo(gamePlays[i + 1].play); }}>▶</button>
            {plays && !plays.length && <span style={{ color: "#9fb0c8" }}>No play files yet.</span>}
          </div>
          {docErr && <div style={{ color: "#ff8a8a" }}>{docErr}</div>}
          {!doc && !docErr && playNo != null && <div style={{ color: "#9fb0c8" }}>Loading play…</div>}
          {doc && store && (
            <Viewer key={`${doc.game}/${doc.play}`} doc={doc} store={store} saveStore={saveStore}
              pending={pending && pending.game === doc.game && pending.play === doc.play ? pending : null} clearPending={() => setPending(null)} />
          )}
        </>
      )}
    </div>
  );
}

// ==================================================================== tag anchoring + grades
// A tag names a player by the tracker's id, and reprocessing a play can renumber players. So each tag also
// keeps where that player was IN THE FILM (his box in the wide / end-zone view at a few frames across the
// tag). The film never changes, so after a reprocess the tag re-attaches to whoever now sits in those boxes;
// if nobody clearly does, it's flagged for the admin to check — never guessed.
const GRADES = [
  { key: "Great", color: "#1f9d55" }, { key: "Good", color: "#5cb85c" }, { key: "Neutral", color: "#6b7a90" },
  { key: "Bad", color: "#d9822b" }, { key: "Awful", color: "#c0392b" },
];
const gradeColor = (g) => (GRADES.find((x) => x.key === g) || {}).color || "#6b7a90";
const GradeBadge = ({ g }) => (g ? <span style={{ background: gradeColor(g), color: "#fff", borderRadius: 999, padding: "0 7px", fontSize: 11, fontWeight: 800, marginLeft: 4 }}>{g}</span> : null);
function anchorsFor(p, f0, f1, n = 6) {
  if (!p || !p.frames) return [];
  const out = [];
  for (let k = 0; k < n; k++) {
    const f = Math.round(f0 + ((f1 - f0) * k) / (n - 1));
    const i = frameIndex(p.frames, f);
    if (i < 0) continue;
    const w = (p.boxWide && p.boxWide[i]) || null, e = (p.boxEz && p.boxEz[i]) || null;
    if (w || e) out.push({ f, w, e });
  }
  return out;
}
const iou = (a, b) => {
  if (!a || !b) return null;
  const ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const I = ix * iy, U = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - I;
  return U > 0 ? I / U : 0;
};
function anchorScore(p, anchors) {
  let sum = 0, n = 0;
  for (const A of anchors) {
    const i = frameIndex(p.frames, A.f);
    if (i < 0) continue;
    for (const [mine, saved] of [[p.boxWide && p.boxWide[i], A.w], [p.boxEz && p.boxEz[i], A.e]]) {
      const v = iou(mine, saved);
      if (v != null) { sum += v; n++; }
    }
  }
  return n ? sum / n : 0;
}
const parseMade = (m) => (m ? new Date(String(m).replace(" ", "T")).getTime() : null);
// Re-check every tag on this play against the film. Returns the changed tags (or null).
function relinkTags(tags, doc, players) {
  const made = parseMade(doc.made);
  const changed = [];
  for (const t of tags) {
    if (t.game !== doc.game || t.play !== doc.play) continue;
    const cur = players.find((p) => p.id === t.pid);
    if (!t.anchors || !t.anchors.length) {
      // Older tag with no film anchor: safe to anchor it now only if the play file predates the tag (its
      // player ids are the ones the tag was made with).
      const fresh = made == null || (t.made && new Date(t.made).getTime() >= made);
      if (fresh && cur) { const anchors = anchorsFor(cur, t.f0, t.f1); if (anchors.length) changed.push({ ...t, anchors, check: null }); }
      else if (!t.check) changed.push({ ...t, check: "This play was reprocessed after the tag was made — check it's the right player." });
      continue;
    }
    const mine = cur ? anchorScore(cur, t.anchors) : 0;
    if (mine >= 0.5) { if (t.check) changed.push({ ...t, check: null }); continue; }
    const ranked = players.map((p) => ({ id: p.id, s: anchorScore(p, t.anchors) })).sort((a, b) => b.s - a.s);
    const [best, second] = ranked;
    if (best && best.s >= 0.5 && best.s - ((second && second.s) || 0) >= 0.15) {
      changed.push({ ...t, pid: best.id, relinked: { from: t.pid, at: new Date().toISOString() }, check: null });
    } else if (!t.check) changed.push({ ...t, check: "Couldn't find this player in the film boxes after reprocessing — pick him and move the tag." });
  }
  return changed.length ? changed : null;
}

// ==================================================================== viewer
function Viewer({ doc, store, saveStore, pending, clearPending }) {
  const fps = doc.fps || 59.94;
  const players = useMemo(() => doc.players || [], [doc.players]);
  const [minF, maxF] = useMemo(() => {
    let a = Infinity, b = -Infinity;
    players.forEach((p) => { if (p.frames && p.frames.length) { a = Math.min(a, p.frames[0]); b = Math.max(b, p.frames[p.frames.length - 1]); } });
    return Number.isFinite(a) ? [a, b] : [0, 0];
  }, [players]);
  const spd = useMemo(() => Object.fromEntries(players.map((p) => [p.id, speeds(p, fps)])), [players, fps]);
  const jumps = useMemo(() => Object.fromEntries(players.map((p) => [p.id, jumpFrames(p)])), [players]);
  const ballY = (doc.formation && doc.formation.ballY) || 26.67;
  const los = doc.sides ? doc.sides.los : null;
  const faces = doc.sides && doc.sides.offenseFaces === "-X" ? -1 : 1;

  const [frame, setFrame] = useState(() => Math.max(minF, (doc.snapFrame || minF) - 30));
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.5);
  const [loop, setLoop] = useState(null);
  const [sel, setSel] = useState(null);
  const [follow, setFollow] = useState(false);
  const [showAll, setShowAll] = useState(true);
  const [showQuality, setShowQuality] = useState(true);
  const [labels, setLabels] = useState("all");
  const [cam, setCam] = useState(() => ({ target: [los ?? 0, ballY, 0.8], ...VIEWS.sideline }));
  const [filmView, setFilmView] = useState("wide");

  // a tag opened from the library: select its player and loop its stretch
  useEffect(() => {
    if (!pending) return;
    setSel(pending.pid); setLoop(pending.loop); setFrame(pending.loop[0]); setPlaying(true); setFollow(true); clearPending();
  }, [pending, clearPending]);

  // playback
  const frameRef = useRef(frame); frameRef.current = frame;
  useEffect(() => {
    if (!playing) return;
    let raf, last = performance.now(), acc = frameRef.current;
    const tick = (now) => {
      acc += ((now - last) / 1000) * fps * rate; last = now;
      const lo = loop ? loop[0] : minF, hi = loop ? loop[1] : maxF;
      if (acc > hi) acc = loop ? lo : hi;
      setFrame(Math.round(acc));
      if (!loop && acc >= maxF) { setPlaying(false); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, rate, loop, minF, maxF, fps]);

  const selP = players.find((p) => p.id === sel) || null;
  const selIdx = selP ? frameIndex(selP.frames, frame) : -1;

  // camera follow
  const camNow = useMemo(() => {
    if (follow && selP && selIdx >= 0) { const g = selP.ground[selIdx]; return { ...cam, target: [g[0], g[1], 0.9] }; }
    return cam;
  }, [cam, follow, selP, selIdx]);

  // ---------------------------------------------------------------- canvas
  const wrapRef = useRef(null), canvasRef = useRef(null), hitsRef = useRef([]);
  const [size, setSize] = useState({ w: 900, h: 520 });
  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: Math.max(320, el.clientWidth), h: 520 }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== size.w * dpr) { cv.width = size.w * dpr; cv.height = size.h * dpr; }
    const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const list = [];
    players.forEach((p) => {
      if (!showAll && p.id !== sel) return;
      const idx = frameIndex(p.frames, frame); if (idx < 0) return;
      list.push({ p, idx, colors: teamColors(p.role, p.side), selected: p.id === sel });
    });
    let trail = null;
    if (selP && selIdx >= 0) {
      const lo = Math.max(0, selIdx - Math.round(fps * 4));
      trail = { pts: selP.ground.slice(lo, selIdx + 1), spd: spd[selP.id].slice(lo, selIdx + 1) };
    }
    hitsRef.current = drawScene(ctx, size.w, size.h, camNow, { players: list, los, trail, showQuality, labels });
  }, [frame, camNow, size, players, sel, selP, selIdx, showAll, showQuality, labels, los, spd, fps]);

  // mouse: drag = orbit, shift/right drag = pan, wheel = zoom, click = pick a player
  const drag = useRef(null);
  const onDown = (e) => { drag.current = { x: e.clientX, y: e.clientY, cam, pan: e.shiftKey || e.button === 2, moved: false }; };
  const onMove = (e) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.pan) {
      const th = (d.cam.yaw * Math.PI) / 180, k = d.cam.dist / 600;
      const rx = -Math.sin(th), ry = Math.cos(th);            // camera right on the ground
      const fx = -Math.cos(th), fy = -Math.sin(th);           // camera forward on the ground
      setFollow(false);                                       // grab the field: it moves with the mouse
      setCam({ ...d.cam, target: [d.cam.target[0] - dx * rx * k + dy * fx * k, d.cam.target[1] - dx * ry * k + dy * fy * k, d.cam.target[2]] });
    } else {
      setCam({ ...d.cam, yaw: d.cam.yaw - dx * 0.35, pitch: Math.max(3, Math.min(88, d.cam.pitch + dy * 0.3)) });
    }
  };
  const onUp = (e) => {
    const d = drag.current; drag.current = null;
    if (!d || d.moved) return;
    const r = canvasRef.current.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null;
    hitsRef.current.forEach((h) => {
      [h.foot, h.top].forEach((q) => { if (!q) return; const dd = Math.hypot(q[0] - x, q[1] - y); if (dd < 40 && (!best || dd < best.d)) best = { d: dd, id: h.id }; });
      if (h.foot && h.top) {                                     // anywhere along the body
        const t = Math.max(0, Math.min(1, ((x - h.foot[0]) * (h.top[0] - h.foot[0]) + (y - h.foot[1]) * (h.top[1] - h.foot[1])) / ((h.top[0] - h.foot[0]) ** 2 + (h.top[1] - h.foot[1]) ** 2 || 1)));
        const px = h.foot[0] + t * (h.top[0] - h.foot[0]), py = h.foot[1] + t * (h.top[1] - h.foot[1]);
        const dd = Math.hypot(px - x, py - y); if (dd < 18 && (!best || dd < best.d)) best = { d: dd, id: h.id };
      }
    });
    setSel(best ? best.id : null);
  };
  const onWheel = (e) => { setCam((c) => ({ ...c, dist: Math.max(4, Math.min(160, c.dist * (e.deltaY > 0 ? 1.1 : 0.9))) })); };
  useEffect(() => {                                             // wheel without scrolling the page
    const cv = canvasRef.current; if (!cv) return;
    const stop = (e) => e.preventDefault(); cv.addEventListener("wheel", stop, { passive: false });
    return () => cv.removeEventListener("wheel", stop);
  }, []);
  const preset = (k) => {
    const v = VIEWS[k];
    const tgt = selP && selIdx >= 0 ? [selP.ground[selIdx][0], selP.ground[selIdx][1], 0.9] : [los ?? 0, ballY, 0.8];
    setCam({ target: tgt, ...v, yaw: k === "endzone" ? (faces > 0 ? 180 : 0) : v.yaw });
  };

  // ---------------------------------------------------------------- tags
  const playTags = useMemo(() => store.tags.filter((t) => t.game === doc.game && t.play === doc.play), [store.tags, doc.game, doc.play]);
  // Re-attach this play's tags to the film once when it opens (see relinkTags).
  const storeRef = useRef(store); storeRef.current = store;
  useEffect(() => {
    const st = storeRef.current;
    const changed = relinkTags(st.tags, doc, players);
    if (!changed) return;
    const byId = Object.fromEntries(changed.map((t) => [t.id, t]));
    saveStore({ ...st, tags: st.tags.map((t) => byId[t.id] || t) });
  }, [doc, players, saveStore]);
  const updateTag = (id, patch) => saveStore({ ...store, tags: store.tags.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  const [draft, setDraft] = useState({ pos: "", action: "", f0: null, f1: null, note: "", grade: "" });
  // Pre-pick his position only when it's one of the tag positions (the pipeline's "OL" / "?" aren't — then
  // no action list would show and Save could never light up).
  useEffect(() => { setDraft((d) => ({ ...d, pos: selP && store.positions.includes(selP.pos) ? selP.pos : "", action: "", f0: null, f1: null, note: "", grade: "" })); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const [newAction, setNewAction] = useState("");
  const addAction = () => {
    const a = newAction.trim(); if (!a || !draft.pos) return;
    const list = store.vocab[draft.pos] || [];
    const vocab = { ...store.vocab, [draft.pos]: list.includes(a) ? list : [...list, a] };
    saveStore({ ...store, vocab, positions: store.positions.includes(draft.pos) ? store.positions : [...store.positions, draft.pos] });
    setDraft((d) => ({ ...d, action: a })); setNewAction("");
  };
  // In / Out can be marked in either order; they just can't be the same frame.
  const lo = draft.f0 != null && draft.f1 != null ? Math.min(draft.f0, draft.f1) : null;
  const hi = draft.f0 != null && draft.f1 != null ? Math.max(draft.f0, draft.f1) : null;
  const missing = [!draft.pos && "pick a position", draft.pos && !draft.action && "pick an action", draft.f0 == null && "mark In", draft.f1 == null && "mark Out", lo != null && lo === hi && "In and Out are the same frame: move the playhead"].filter(Boolean);
  const canSave = !!selP && missing.length === 0;
  const saveTag = () => {
    if (!canSave) return;
    const t = { id: newId(), game: doc.game, play: doc.play, pid: selP.id, side: selP.side, pipelinePos: selP.pos || null, pos: draft.pos, action: draft.action,
      f0: lo, f1: hi, snapFrame: doc.snapFrame, fps, note: draft.note.trim(), grade: draft.grade || null, made: new Date().toISOString(),
      anchors: anchorsFor(selP, lo, hi) };
    saveStore({ ...store, tags: [...store.tags, t] });
    setDraft((d) => ({ ...d, action: "", f0: null, f1: null, note: "", grade: "" }));
  };

  // keys: space play/pause, arrows step (shift = 10), I / O = in / out, Enter = save tag
  useEffect(() => {
    const onKey = (e) => {
      const tg = e.target && e.target.tagName;
      if (tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT") return;
      if (e.code === "Space") { e.preventDefault(); setPlaying((p) => !p); }
      else if (e.key === "ArrowRight") { e.preventDefault(); setPlaying(false); setFrame((f) => Math.min(maxF, f + (e.shiftKey ? 10 : 1))); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); setPlaying(false); setFrame((f) => Math.max(minF, f - (e.shiftKey ? 10 : 1))); }
      else if (e.key === "i" || e.key === "I") setDraft((d) => ({ ...d, f0: frameRef.current }));
      else if (e.key === "o" || e.key === "O") setDraft((d) => ({ ...d, f1: frameRef.current }));
      else if (e.key === "Enter") saveTag();
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  });

  const secs = (f) => ((f - (doc.snapFrame || minF)) / fps);
  const tLabel = (f) => { const s = secs(f); return `${s >= 0 ? "+" : "−"}${Math.abs(s).toFixed(2)}s`; };
  const mph = selP && selIdx >= 0 && spd[selP.id][selIdx] != null ? spd[selP.id][selIdx] * YD_S_TO_MPH : null;
  const quality = selP ? Math.round((100 * selP.flag.filter((fl) => fl && fl.filter((v) => v === 2).length >= 9).length) / Math.max(1, selP.flag.length)) : null;
  const ofPlayer = (pid) => players.find((p) => p.id === pid);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 380px", gap: 12, alignItems: "start" }}>
      <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
        <div ref={wrapRef} style={{ position: "relative", borderRadius: 10, overflow: "hidden", border: "1px solid #263247" }}>
          <canvas ref={canvasRef} style={{ width: size.w, height: size.h, display: "block", cursor: "grab" }}
            onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={() => { drag.current = null; }} onWheel={onWheel} onContextMenu={(e) => e.preventDefault()} />
          <div style={{ position: "absolute", left: 10, top: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
            {Object.keys(VIEWS).map((k) => <button key={k} style={mini} onClick={() => preset(k)}>{k === "endzone" ? "End zone" : k[0].toUpperCase() + k.slice(1)}</button>)}
            <button style={{ ...mini, ...(follow ? { background: UI_BLUE, borderColor: UI_BLUE } : {}) }} onClick={() => setFollow((f) => !f)} disabled={!selP}>Follow</button>
          </div>
          <div style={{ position: "absolute", right: 10, top: 8, display: "flex", gap: 6 }}>
            <button style={mini} onClick={() => setShowAll((s) => !s)}>{showAll ? "Only selected" : "Show all"}</button>
            <button style={mini} onClick={() => setShowQuality((s) => !s)}>{showQuality ? "Quality: on" : "Quality: off"}</button>
            <button style={mini} onClick={() => setLabels((l) => (l === "all" ? "selected" : l === "selected" ? null : "all"))}>Labels: {labels || "off"}</button>
          </div>
          <div style={{ position: "absolute", left: 10, bottom: 8, fontSize: 11, color: "#9fb0c8" }}>
            drag = orbit · shift-drag = pan · wheel = zoom · click a player · faded limbs = guessed (no camera saw them)
          </div>
        </div>
        {/* transport */}
        <div style={{ ...panel, gap: 6 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button style={btn(true)} onClick={() => setPlaying((p) => !p)}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
            <button style={mini} onClick={() => { setPlaying(false); setFrame((f) => Math.max(minF, f - 1)); }}>−1</button>
            <button style={mini} onClick={() => { setPlaying(false); setFrame((f) => Math.min(maxF, f + 1)); }}>+1</button>
            <button style={mini} onClick={() => { setPlaying(false); setFrame(doc.snapFrame || minF); }}>Snap</button>
            {RATES.map((r) => <button key={r} style={chip(rate === r)} onClick={() => setRate(r)}>{r}×</button>)}
            {loop && <button style={chip(true, "#7a4a00")} onClick={() => setLoop(null)}>Looping {tLabel(loop[0])}→{tLabel(loop[1])} ✕</button>}
            <span style={{ marginLeft: "auto", fontVariantNumeric: "tabular-nums", color: "#9fb0c8", fontSize: 13 }}>frame {frame} · {tLabel(frame)} from snap</span>
          </div>
          <Timeline minF={minF} maxF={maxF} frame={frame} snap={doc.snapFrame} end={doc.endFrame} tags={playTags} sel={sel} draft={draft}
            speed={selP ? spd[selP.id] : null} selFrames={selP ? selP.frames : null} jumps={selP ? jumps[selP.id] : null}
            onSeek={(f) => { setPlaying(false); setFrame(f); }} onTag={(t) => { setSel(t.pid); setLoop([t.f0, t.f1]); setFrame(t.f0); setPlaying(true); }} />
          {doc.cfbd && doc.cfbd.text && <div style={{ fontSize: 12, color: "#9fb0c8" }}>CFBD: {doc.cfbd.text}</div>}
        </div>
      </div>

      {/* right column */}
      <div style={{ display: "grid", gap: 10, minWidth: 0 }}>
        <FilmFrame doc={doc} frame={frame} setFrame={setFrame} playing={playing} setPlaying={setPlaying} rate={rate} minF={minF} maxF={maxF} view={filmView} setView={setFilmView} player={selP} idx={selIdx} />
        <div style={panel}>
          <div style={head}>Player</div>
          {!selP ? <div style={{ color: "#9fb0c8", fontSize: 13 }}>Click a player on the field.</div> : (
            <>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                <span style={{ fontWeight: 900, fontSize: 16 }}>{selP.pos || (selP.role === "ref" ? "Ref" : "Player")} #{selP.id}</span>
                <span style={{ color: "#9fb0c8", fontSize: 12 }}>{selP.side || selP.role}{selP.side === "offense" ? ` · ${doc.offenseTeam}` : selP.side === "defense" ? ` · ${doc.defenseTeam}` : ""}</span>
              </div>
              <div style={{ display: "flex", gap: 14, fontSize: 13 }}>
                <span>Speed <b>{mph != null ? `${mph.toFixed(1)} mph` : "—"}</b></span>
                <span title="95th percentile of the smoothed speed">Top ≈ <b>{topSpeed(spd[selP.id]) != null ? (topSpeed(spd[selP.id]) * YD_S_TO_MPH).toFixed(1) : "—"} mph</b></span>
                <span title="share of frames where most joints were seen by both cameras">Seen well <b>{quality}%</b></span>
              </div>
              {jumps[selP.id].length > 0 && (
                <div style={{ fontSize: 12, color: "#ff8a8a" }}>
                  ⚠ Track jumps {jumps[selP.id].length}× (red ticks on the timeline) — a swap with another player or a bad spot; don't tag across them.
                </div>
              )}
            </>
          )}
        </div>
        <div style={panel}>
          <div style={head}>Tag a movement</div>
          {!selP ? <div style={{ color: "#9fb0c8", fontSize: 13 }}>Pick a player first.</div> : (
            <>
              <div style={{ fontSize: 12, color: "#9fb0c8" }}>1 · Position</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {store.positions.map((p) => <button key={p} style={chip(draft.pos === p)} onClick={() => setDraft((d) => ({ ...d, pos: p, action: "" }))}>{p}</button>)}
              </div>
              {draft.pos && (
                <>
                  <div style={{ fontSize: 12, color: "#9fb0c8" }}>2 · Action</div>
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                    {(store.vocab[draft.pos] || []).map((a) => <button key={a} style={chip(draft.action === a, "#2f7d4a")} onClick={() => setDraft((d) => ({ ...d, action: a }))}>{a}</button>)}
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input style={{ ...field, flex: 1 }} placeholder={`New ${draft.pos} action…`} value={newAction} onChange={(e) => setNewAction(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addAction(); }} />
                    <button style={mini} onClick={addAction} disabled={!newAction.trim()}>+ Add</button>
                  </div>
                </>
              )}
              <div style={{ fontSize: 12, color: "#9fb0c8" }}>3 · When (I / O keys at the playhead)</div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <button style={mini} onClick={() => setDraft((d) => ({ ...d, f0: frame }))}>In {draft.f0 != null ? tLabel(draft.f0) : "—"}</button>
                <button style={mini} onClick={() => setDraft((d) => ({ ...d, f1: frame }))}>Out {draft.f1 != null ? tLabel(draft.f1) : "—"}</button>
                {lo != null && hi > lo && (
                  <button style={mini} onClick={() => { setLoop([lo, hi]); setFrame(lo); setPlaying(true); }}>▶ Preview {((hi - lo) / fps).toFixed(2)}s</button>
                )}
              </div>
              <div style={{ fontSize: 12, color: "#9fb0c8" }}>4 · How did it go for him? (optional)</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {GRADES.map((g) => <button key={g.key} style={chip(draft.grade === g.key, g.color)} onClick={() => setDraft((d) => ({ ...d, grade: d.grade === g.key ? "" : g.key }))}>{g.key}</button>)}
              </div>
              <input style={field} placeholder="Note (optional)" value={draft.note} onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} />
              <button style={{ ...btn(true), opacity: canSave ? 1 : 0.5 }} disabled={!canSave} onClick={saveTag}>
                Save tag{draft.pos && draft.action ? `: ${draft.pos} · ${draft.action}` : ""}
              </button>
              {missing.length > 0 && <div style={{ fontSize: 12, color: UI_GOLD }}>To save: {missing.join(" · ")}</div>}
            </>
          )}
        </div>
        <div style={panel}>
          <div style={head}>Tags on this play ({playTags.length})</div>
          {!playTags.length && <div style={{ color: "#9fb0c8", fontSize: 13 }}>None yet.</div>}
          {playTags.map((t) => (
            <div key={t.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, background: t.pid === sel ? "#1f2b42" : "transparent", borderRadius: 6, padding: "2px 4px" }}>
              <button style={{ ...mini, flex: 1, textAlign: "left" }} onClick={() => { setSel(t.pid); setLoop([t.f0, t.f1]); setFrame(t.f0); setPlaying(true); }}>
                <b>{t.pos}</b> · {t.action}<GradeBadge g={t.grade} /> <span style={{ color: "#9fb0c8" }}>#{t.pid} {tLabel(t.f0)}→{tLabel(t.f1)}{t.note ? ` · ${t.note}` : ""}{ofPlayer(t.pid) ? "" : " (player gone)"}{t.relinked ? ` · re-linked from #${t.relinked.from}` : ""}</span>
                {t.check && <div style={{ color: UI_GOLD, fontSize: 11, marginTop: 2 }}>⚠ {t.check}</div>}
              </button>
              {t.check && ofPlayer(t.pid) && <button style={mini} title="He's the right player — re-anchor the tag to him" onClick={() => updateTag(t.id, { check: null, anchors: anchorsFor(ofPlayer(t.pid), t.f0, t.f1) })}>✓ Right player</button>}
              {selP && sel !== t.pid && <button style={mini} title={`Move this tag to #${sel}`} onClick={() => updateTag(t.id, { pid: sel, check: null, relinked: { from: t.pid, at: new Date().toISOString(), manual: true }, anchors: anchorsFor(selP, t.f0, t.f1) })}>→ #{sel}</button>}
              <select style={{ ...field, padding: "2px 4px", fontSize: 11 }} value={t.grade || ""} title="How did it go for him?" onChange={(e) => updateTag(t.id, { grade: e.target.value || null })}>
                <option value="">grade…</option>
                {GRADES.map((g) => <option key={g.key} value={g.key}>{g.key}</option>)}
              </select>
              <button style={mini} title="Delete tag" onClick={() => saveStore({ ...store, tags: store.tags.filter((x) => x.id !== t.id) })}>✕</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ==================================================================== timeline + speed
function Timeline({ minF, maxF, frame, snap, end, tags, sel, draft, speed, selFrames, jumps, onSeek, onTag }) {
  const ref = useRef(null);
  const W = 1000, H = 56;
  const xOf = (f) => ((f - minF) / Math.max(1, maxF - minF)) * W;
  const seekAt = (e) => { const r = ref.current.getBoundingClientRect(); onSeek(Math.round(minF + ((e.clientX - r.left) / r.width) * (maxF - minF))); };
  const dragging = useRef(false);
  let path = "";
  if (speed && selFrames) {
    const top = 12;                                             // 12 yd/s ~ 24.5 mph at the top
    speed.forEach((v, i) => { if (v == null) return; const x = xOf(selFrames[i]); const y = H - 4 - (Math.min(v, top) / top) * (H - 18); path += `${path ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`; });
  }
  const lanes = tags.filter((t) => t.pid === sel).concat(tags.filter((t) => t.pid !== sel));
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: "100%", height: H, background: "#0f1726", borderRadius: 6, cursor: "pointer", display: "block" }}
      onMouseDown={(e) => { dragging.current = true; seekAt(e); }} onMouseMove={(e) => dragging.current && seekAt(e)} onMouseUp={() => { dragging.current = false; }} onMouseLeave={() => { dragging.current = false; }}>
      {lanes.map((t, i) => (
        <rect key={t.id} x={xOf(t.f0)} y={2 + (i % 2) * 5} width={Math.max(2, xOf(t.f1) - xOf(t.f0))} height={4} rx={2}
          fill={t.pid === sel ? UI_GOLD : "#4a5d80"} onMouseDown={(e) => { e.stopPropagation(); onTag(t); }} />
      ))}
      {draft && draft.f0 != null && (() => { const e = draft.f1 != null ? draft.f1 : frame; const a = Math.min(draft.f0, e); const z = Math.max(draft.f0, e); return <rect x={xOf(a)} y={12} width={Math.max(2, xOf(z) - xOf(a))} height={H - 14} fill="rgba(47,125,74,0.25)" />; })()}
      {(jumps || []).map((f) => <line key={`j${f}`} x1={xOf(f)} x2={xOf(f)} y1={H - 12} y2={H} stroke="#ff4d4d" strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
      {path && <path d={path} fill="none" stroke="#5fd0ff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
      {snap != null && <line x1={xOf(snap)} x2={xOf(snap)} y1={0} y2={H} stroke="#3d8bff" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
      {end != null && end <= maxF && <line x1={xOf(end)} x2={xOf(end)} y1={0} y2={H} stroke="#ff6b6b" strokeWidth={1.5} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
      <line x1={xOf(frame)} x2={xOf(frame)} y1={0} y2={H} stroke="#ffd25a" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// ==================================================================== film frame
// The real film, as video. Two ways to play it:
//   • follow the 3D viewer — its Play / scrub drives the film (kept within a few frames of it);
//   • "Play film" — the film plays on its own through the play at the chosen speed, and the viewer follows
//     it (setFrame from the video's clock), so the 3D view and the player's box stay in step.
// Frame numbers are frames of the source video; the end-zone angle is the same moment + ezOffsetFrames.
const FILM_RATES = [0.25, 0.5, 1];
function FilmFrame({ doc, frame, setFrame, playing, setPlaying, rate, minF, maxF, view, setView, player, idx }) {
  const vref = useRef(null);
  const [nat, setNat] = useState({ w: 1280, h: 720 });
  const [err, setErr] = useState(null);
  const [filmPlaying, setFilmPlaying] = useState(false);
  const [filmRate, setFilmRate] = useState(1);
  const [loopFilm, setLoopFilm] = useState(false);
  const fps = doc.fps || 59.94;
  const off = view === "ez" ? doc.ezOffsetFrames || 0 : 0;
  const src = doc.hasVideo ? `/api/motion/video?game=${encodeURIComponent(doc.game)}&play=${doc.play}` : null;
  const frameRef = useRef(frame); frameRef.current = frame;

  // The viewer's own Play takes over from the film's.
  useEffect(() => { if (playing) setFilmPlaying(false); }, [playing]);

  // Following the viewer (not playing the film on its own).
  useEffect(() => {
    const v = vref.current;
    if (!v || filmPlaying || view === "off") return;
    const want = (frame + off) / fps;
    if (playing) {
      v.playbackRate = rate;
      if (Math.abs(v.currentTime - want) * fps > 6) v.currentTime = want;
      if (v.paused) v.play().catch(() => {});
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) * fps > 0.5) v.currentTime = want;
    }
  }, [frame, playing, rate, filmPlaying, off, fps, view]);

  // Playing the film on its own: the video is the clock, the viewer follows.
  useEffect(() => {
    const v = vref.current;
    if (!v || !filmPlaying) return;
    let raf;
    v.playbackRate = filmRate;
    if (frameRef.current >= maxF - 1) v.currentTime = (minF + off) / fps;
    else v.currentTime = (frameRef.current + off) / fps;
    v.play().catch((e) => { setErr(e.message); setFilmPlaying(false); });
    const tick = () => {
      const f = Math.round(v.currentTime * fps) - off;
      if (f >= maxF) {
        if (loopFilm) { v.currentTime = (minF + off) / fps; setFrame(minF); }
        else { v.pause(); setFrame(maxF); setFilmPlaying(false); return; }
      } else setFrame(Math.max(minF, f));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); v.pause(); };
  }, [filmPlaying, filmRate, loopFilm, minF, maxF, off, fps, setFrame]);

  const toggleFilm = () => { setPlaying(false); setErr(null); setFilmPlaying((p) => !p); };
  const box = player && idx >= 0 ? (view === "ez" ? player.boxEz : player.boxWide)?.[idx] : null;
  return (
    <div style={panel}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <span style={head}>Film</span>
        {["wide", "ez", "off"].map((v) => <button key={v} style={chip(view === v)} onClick={() => setView(v)}>{v === "ez" ? "End zone" : v === "wide" ? "Wide" : "Off"}</button>)}
        {doc.hasVideo && view !== "off" && (
          <span style={{ display: "inline-flex", gap: 4, alignItems: "center", marginLeft: "auto" }}>
            <button style={{ ...mini, ...(filmPlaying ? { background: UI_BLUE, borderColor: UI_BLUE } : {}) }} onClick={toggleFilm}>{filmPlaying ? "❚❚ Film" : "▶ Play film"}</button>
            {FILM_RATES.map((r) => <button key={r} style={chip(filmRate === r)} onClick={() => setFilmRate(r)}>{r}×</button>)}
            <button style={chip(loopFilm)} title="Loop the play" onClick={() => setLoopFilm((l) => !l)}>⟲</button>
          </span>
        )}
      </div>
      {!doc.hasVideo ? <div style={{ color: "#9fb0c8", fontSize: 13 }}>The film file isn't on this PC.</div> : view !== "off" && (
        <div style={{ position: "relative", width: "100%", aspectRatio: `${nat.w} / ${nat.h}`, background: "#0b1220", borderRadius: 6, overflow: "hidden" }}>
          <video ref={vref} src={src} muted playsInline preload="auto" style={{ width: "100%", height: "100%", display: "block" }}
            onLoadedMetadata={(e) => { setNat({ w: e.target.videoWidth || 1280, h: e.target.videoHeight || 720 }); e.target.currentTime = (frameRef.current + off) / fps; }}
            onError={() => setErr("Couldn't load the film")} />
          {box && box[0] != null && (
            <div style={{ position: "absolute", left: `${(box[0] / nat.w) * 100}%`, top: `${(box[1] / nat.h) * 100}%`, width: `${((box[2] - box[0]) / nat.w) * 100}%`, height: `${((box[3] - box[1]) / nat.h) * 100}%`, border: "2px solid #ffd25a", borderRadius: 3, boxSizing: "border-box" }} />
          )}
          {err && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#ff8a8a", fontSize: 12 }}>{err}</div>}
        </div>
      )}
    </div>
  );
}

// ==================================================================== library
function Library({ store, plays, onOpen, onDelete }) {
  const [pos, setPos] = useState("");
  const [action, setAction] = useState("");
  const [grade, setGrade] = useState("");
  if (!store) return <div style={{ color: "#9fb0c8" }}>Loading…</div>;
  const tags = store.tags.filter((t) => (!pos || t.pos === pos) && (!action || t.action === action) && (!grade || (grade === "none" ? !t.grade : t.grade === grade)));
  const counts = {};
  store.tags.forEach((t) => { counts[t.pos] = (counts[t.pos] || 0) + 1; });
  const actions = Array.from(new Set(store.tags.filter((t) => !pos || t.pos === pos).map((t) => t.action))).sort();
  const playOf = (t) => plays.find((p) => p.game === t.game && p.play === t.play);
  return (
    <div style={panel}>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <span style={head}>Position</span>
        <button style={chip(!pos)} onClick={() => { setPos(""); setAction(""); }}>All ({store.tags.length})</button>
        {store.positions.filter((p) => counts[p]).map((p) => <button key={p} style={chip(pos === p)} onClick={() => { setPos(p); setAction(""); }}>{p} ({counts[p]})</button>)}
      </div>
      {actions.length > 0 && (
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
          <span style={head}>Action</span>
          <button style={chip(!action, "#2f7d4a")} onClick={() => setAction("")}>All</button>
          {actions.map((a) => <button key={a} style={chip(action === a, "#2f7d4a")} onClick={() => setAction(a)}>{a}</button>)}
        </div>
      )}
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <span style={head}>Grade</span>
        <button style={chip(!grade)} onClick={() => setGrade("")}>Any</button>
        {GRADES.map((g) => <button key={g.key} style={chip(grade === g.key, g.color)} onClick={() => setGrade(g.key)}>{g.key} ({store.tags.filter((t) => t.grade === g.key && (!pos || t.pos === pos) && (!action || t.action === action)).length})</button>)}
        <button style={chip(grade === "none")} onClick={() => setGrade("none")}>Ungraded</button>
      </div>
      {!tags.length && <div style={{ color: "#9fb0c8", fontSize: 13 }}>No tags yet — tag movements in the viewer.</div>}
      <div style={{ display: "grid", gap: 4 }}>
        {tags.slice().reverse().map((t) => {
          const p = playOf(t);
          return (
            <div key={t.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, borderBottom: "1px solid #263247", padding: "4px 0" }}>
              <button style={{ ...mini, flex: 1, textAlign: "left" }} onClick={() => onOpen(t)}>
                <b>{t.pos}</b> · {t.action}<GradeBadge g={t.grade} />{t.check ? <span style={{ color: UI_GOLD }}> ⚠ check</span> : null}
                <span style={{ color: "#9fb0c8" }}> · {p ? `${p.offense} O vs ${p.defense}` : t.game} · play {t.play} · #{t.pid} · {((t.f1 - t.f0) / (t.fps || 59.94)).toFixed(2)}s{t.note ? ` · ${t.note}` : ""}</span>
              </button>
              <button style={mini} title="Delete tag" onClick={() => onDelete(t.id)}>✕</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
