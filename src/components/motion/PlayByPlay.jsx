// src/components/motion/PlayByPlay.jsx
//
// Motion Lab → Play by play (user, 2026-12-16: "set up view + tagger so we can just go play by play … generate
// IDs live so I can reference them as I'm going … select specific players to clip for animation").
//
// One game's All-22 film, one play at a time (the pipeline's segments: wide shot, then end zone). Click a player
// in the film, pick position + action (In / Out optional), "Clip it": the clip's ID exists right then (copied
// to the clipboard) and the tag is saved to library/motion-tags.json like any Motion Lab tag.
//   - tracked play (a play file exists): the click picks his tracked box — the clip is linked straight away
//   - not tracked yet: the click is kept as a point on the film, and the play goes on the tracking queue
//     (scripts/motion-lab/api.cjs → C:\Tools\video-ai\pose\capture\track_queue.py, one play at a time). When the
//     play file lands, the point is matched to the box he's in and the clip links itself. No box there → flagged,
//     click his box to link it.
// Keys (the Film Manager's, user 2026-12-16: "WASD should work the way it does everywhere film plays"):
// space play/pause (1× by default) · hold A/D or ←/→ = fast motion that way (3×), let go = back to how it was ·
// double tap A/D = last / next play · W/S or ↑/↓ = 5 s ahead / back · , . = a frame (shift 10) · [ / ] last / next
// play · I / O in / out · Enter clip it · Esc clear · C copy the last ID.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { frameIndex } from "../../utils/motion/scene";
import { anchorsFor, api, chip, field, GRADES, gradeColor, head, mini, newId, panel, UI_BLUE, UI_GOLD, btn } from "./MotionLab";

const FPS = 59.94;
const RATES = [0.25, 0.5, 1];
const FAST = 3;                                       // hold A/D: fast motion, like the Film Manager
const SHOT_COLOR = { wide: "#2f6fb0", ez: "#8a5cc2" };
const nearIdx = (frames, f) => { for (const d of [0, 1, -1, 2, -2, 3, -3]) { const i = frameIndex(frames, f + d); if (i >= 0) return i; } return -1; };
const boxAt = (p, F, shot) => { const i = nearIdx(p.frames, F); if (i < 0) return null; const b = (shot === "ez" ? p.boxEz : p.boxWide)?.[i]; return b && b[0] != null ? b : null; };
const fOf = (m, doc) => (m ? m.vf - (m.shot === "ez" ? doc.ezOffsetFrames || 0 : 0) : null);
const fmtT = (sec) => `${sec < 0 ? "−" : ""}${Math.floor(Math.abs(sec) / 60)}:${(Math.abs(sec) % 60).toFixed(1).padStart(4, "0")}`;
const copy = (t) => { try { navigator.clipboard.writeText(t); return true; } catch (e) { return false; } };

// Who is under a film point: of the boxes holding it, the one whose middle is nearest (as a share of its size: click
// his chest and he wins even inside a bigger or smaller box next to him); else the nearest box centre within 30 px.
export function pickAt(players, F, shot, x, y) {
  let best = null;
  for (const p of players) {
    const b = boxAt(p, F, shot); if (!b) continue;
    const inside = x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
    const d = Math.hypot((b[0] + b[2]) / 2 - x, (b[1] + b[3]) / 2 - y);
    const score = inside ? d / Math.max(1, Math.hypot(b[2] - b[0], b[3] - b[1])) : 1e9 + d;
    if ((inside || d < 30) && (!best || score < best.score)) best = { p, score };
  }
  return best ? best.p : null;
}

// A clip made on an untracked play → linked to the tracked player under its film point.
// The tag's position says which side he is on: in a pile (a DL on the center, 2026-12-16 mxqmh12vr1eo) the click
// goes to a man on that side first, any man only if none of them is there.
const OFF_POS = new Set(["QB", "RB", "WR", "TE", "OT", "OG", "C", "OL", "FB"]), DEF_POS = new Set(["DL", "EDGE", "LB", "DB", "CB", "S", "DT", "DE"]);
export const sideOfPos = (pos) => (OFF_POS.has(pos) ? "offense" : DEF_POS.has(pos) ? "defense" : null);
export function linkTag(t, doc) {
  const players = doc.players || [];
  const side = sideOfPos(t.pos), F0 = fOf(t.mark, doc);
  const own = side ? players.filter((q) => q.side === side) : [];
  const p = (own.length && pickAt(own, F0, t.mark.shot, t.mark.x, t.mark.y)) || pickAt(players, F0, t.mark.shot, t.mark.x, t.mark.y);
  if (!p) return { ...t, pending: false, pid: null, check: "No tracked player where you clicked — click his box on this play to link the clip." };
  return linkTo(t, doc, p);
}
function linkTo(t, doc, p) {
  const a = fOf(t.inV, doc), b = fOf(t.outV, doc);
  const s0 = p.frames[0], s1 = p.frames[p.frames.length - 1];
  const lo = a != null && b != null ? Math.min(a, b) : a != null ? a : s0, hi = a != null && b != null ? Math.max(a, b) : b != null ? b : s1;
  const f0 = Math.max(s0, lo), f1 = Math.min(s1, hi);
  return { ...t, pending: false, check: null, pid: p.id, side: p.side, pipelinePos: p.pos || null, f0, f1, whole: a == null && b == null ? true : undefined,
    snapFrame: doc.snapFrame, fps: doc.fps || FPS, anchors: anchorsFor(p, f0, f1), linked: new Date().toISOString() };
}

export default function PlayByPlay({ store, saveStore, openAt, clearOpenAt }) {
  const [games, setGames] = useState(null);
  const [err, setErr] = useState(null);
  const [game, setGame] = useState(() => localStorage.getItem("pbp.game") || "");
  const [G, setG] = useState(null);                   // { game, offense, defense, hasVideo, plays: [{play, t0, t1, shots, snap, tracked}] }
  const [playNo, setPlayNo] = useState(null);
  const [doc, setDoc] = useState(null);               // the play file when tracked
  const [status, setStatus] = useState(null);         // tracking queue
  const [t, setT] = useState(0);                      // film time (s)
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [fast, setFast] = useState(0);                // held A/D: -1 back / 1 ahead at FAST×
  const taps = useRef(null);
  const [sel, setSel] = useState(null);               // { pid } | { mark: {vf, shot, x, y} }
  const [relink, setRelink] = useState(null);         // tag id waiting for a box click
  const [draft, setDraft] = useState({ pos: "", action: "", inV: null, outV: null, note: "", grade: "" });
  const [newAction, setNewAction] = useState("");
  const [session, setSession] = useState([]);         // ids clipped since the tab opened
  const [toast, setToast] = useState("");
  const [zoom, setZoom] = useState({ z: 1, x: 0, y: 0 });
  const vref = useRef(null), boxRef = useRef(null), drag = useRef(null);
  const storeRef = useRef(store); storeRef.current = store;

  // ---------------------------------------------------------------- data
  const loadGames = useCallback(() => api("/api/motion/pbp/games").then((j) => setGames(j.games || [])).catch((e) => setErr(e.message)), []);
  useEffect(() => { loadGames(); }, [loadGames]);
  useEffect(() => { if (games && games.length && !games.some((g) => g.game === game)) setGame(games[0].game); }, [games, game]);
  useEffect(() => { if (openAt && openAt.game) { setGame(openAt.game); } }, [openAt]);
  const loadGame = useCallback(() => {
    if (!game) return; localStorage.setItem("pbp.game", game);
    api(`/api/motion/pbp/game?game=${encodeURIComponent(game)}`).then(setG).catch((e) => setErr(e.message));
  }, [game]);
  useEffect(() => { setG(null); loadGame(); }, [loadGame]);
  useEffect(() => {
    if (!G || G.game !== game) return;
    if (openAt && openAt.game === game) { setPlayNo(openAt.play); clearOpenAt && clearOpenAt(); return; }
    if (playNo == null || !G.plays.some((p) => p.play === playNo)) {
      const last = Number(localStorage.getItem(`pbp.play.${game}`)); setPlayNo(G.plays.some((p) => p.play === last) ? last : G.plays[0] && G.plays[0].play);
    }
  }, [G, game, openAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const P = G && G.plays.find((p) => p.play === playNo);
  const idx = G ? G.plays.findIndex((p) => p.play === playNo) : -1;
  useEffect(() => {
    setDoc(null); setSel(null); setRelink(null); setDraft((d) => ({ ...d, action: "", inV: null, outV: null, note: "", grade: "" }));
    if (!P) return;
    localStorage.setItem(`pbp.play.${game}`, P.play);
    if (!P.tracked) return;
    let live = true;
    api(`/api/motion/play?game=${encodeURIComponent(game)}&play=${P.play}`).then((d) => live && setDoc(d)).catch(() => {});
    return () => { live = false; };
  }, [game, P && P.play, P && P.tracked]); // eslint-disable-line react-hooks/exhaustive-deps

  // tracking queue: poll fast while something is queued
  const busy = status && (status.running || status.queue.length);
  useEffect(() => {
    let live = true, timer;
    const tick = () => api("/api/motion/pbp/status").then((s) => { if (live) setStatus(s); }).catch(() => {}).finally(() => { if (live) timer = setTimeout(tick, busy ? 3000 : 15000); });
    tick();
    return () => { live = false; clearTimeout(timer); };
  }, [busy]);
  // a play finished tracking → refresh the game, then link that play's waiting clips
  const doneKey = status ? status.done.map((d) => `${d.game}/${d.play}/${d.at}`).join(",") : "";
  useEffect(() => { if (doneKey) loadGame(); }, [doneKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const linking = useRef(new Set());
  useEffect(() => {
    if (!G || !store) return;
    const tracked = new Set(G.plays.filter((p) => p.tracked).map((p) => p.play));
    const want = Array.from(new Set(store.tags.filter((x) => x.pending && x.game === G.game && tracked.has(x.play)).map((x) => x.play))).filter((n) => !linking.current.has(`${G.game}/${n}`));
    want.forEach((n) => {
      linking.current.add(`${G.game}/${n}`);
      api(`/api/motion/play?game=${encodeURIComponent(G.game)}&play=${n}`).then((d) => {
        const st = storeRef.current; let k = 0;
        const tags = st.tags.map((x) => (x.pending && x.game === d.game && x.play === d.play ? (k++, linkTag(x, d)) : x));
        if (k) { saveStore({ ...st, tags }); setToast(`Play ${n} tracked — ${k} clip${k > 1 ? "s" : ""} linked`); }
      }).catch(() => {}).finally(() => linking.current.delete(`${G.game}/${n}`));
    });
  }, [G, store, saveStore]);

  // ---------------------------------------------------------------- film clock
  const shotAt = (tt) => (P && P.shots.find((s) => tt >= s.t0 - 1e-6 && tt < s.t1)) || null;
  const shot = shotAt(t); const shotKind = shot ? shot.kind : null;
  const vf = Math.round(t * FPS);
  const F = doc ? (shotKind === "ez" ? vf - (doc.ezOffsetFrames || 0) : vf) : null;
  const seek = useCallback((tt) => { const v = vref.current; if (!v || !P) return; const c = Math.max(P.t0, Math.min(P.t1 - 0.02, tt)); v.currentTime = c; setT(c); }, [P]);
  useEffect(() => {                                   // new play: start ~1.5 s before the snap (or at the play's start)
    if (!P) return; setPlaying(false);
    const start = P.snap != null ? Math.max(P.t0, P.snap / FPS - 1.5) : P.t0;
    const v = vref.current; if (v && v.readyState >= 1) { v.pause(); v.currentTime = start; } setT(start);
  }, [P && P.play, game]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const v = vref.current; if (!v) return undefined;
    let raf;
    if (fast < 0) {                                   // held back: the film runs backwards at FAST× (seeks), to the play's start
      v.pause(); let last = performance.now();
      const back = (now) => { const c = Math.max(P ? P.t0 : 0, v.currentTime - (FAST * (now - last)) / 1000); last = now; v.currentTime = c; setT(c); if (!P || c > P.t0) raf = requestAnimationFrame(back); };
      raf = requestAnimationFrame(back);
      return () => cancelAnimationFrame(raf);
    }
    v.playbackRate = fast > 0 ? FAST : rate;
    if (!playing && !fast) { v.pause(); return undefined; }
    if (!fast && P && v.currentTime >= P.t1 - 0.05) v.currentTime = P.t0;
    v.play().catch((e) => { setErr(e.message); setPlaying(false); });
    const tick = () => { if (P && v.currentTime >= P.t1) { v.pause(); setPlaying(false); setT(P.t1 - 0.02); return; } setT(v.currentTime); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, rate, P, fast]);
  const stepF = (n) => { setPlaying(false); seek(t + n / FPS); };
  const go = (d) => { if (!G) return; const j = idx + d; if (j >= 0 && j < G.plays.length) setPlayNo(G.plays[j].play); };

  // ---------------------------------------------------------------- tags on this play
  const playTags = useMemo(() => (store && P ? store.tags.filter((x) => x.game === game && x.play === P.play).sort((a, b) => (b.made || "").localeCompare(a.made || "")) : []), [store, game, P]);
  const selP = sel && sel.pid != null && doc ? doc.players.find((p) => p.id === sel.pid) : null;
  useEffect(() => {                                   // pre-pick his position from the tracker when it's a tag position
    if (selP && store && store.positions.includes(selP.pos)) setDraft((d) => ({ ...d, pos: selP.pos }));
  }, [selP && selP.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const queued = status ? status.queue.findIndex((q) => q.game === game && q.play === (P && P.play)) : -1;
  const current = status && status.current && status.current.game === game && P && status.current.play === P.play ? status.current : null;
  const failed = status && P ? status.failed.find((x) => x.game === game && x.play === P.play) : null;
  const track = (n, cancel) => api("/api/motion/pbp/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game, play: n, cancel: !!cancel }) })
    .then(setStatus).catch((e) => setToast(`Couldn't queue: ${e.message}`));

  const missing = [!sel && "click a player in the film", sel && !draft.pos && "pick a position", draft.pos && !draft.action && "pick an action"].filter(Boolean);
  const clip = () => {
    if (missing.length || !P || !store) return;
    const id = newId();
    let tag = { id, game, play: P.play, pos: draft.pos, action: draft.action, note: draft.note.trim(), grade: draft.grade || null, made: new Date().toISOString(), src: "pbp", fps: FPS,
      inV: draft.inV || undefined, outV: draft.outV || undefined };
    if (selP && doc) tag = linkTo(tag, doc, selP);
    else tag = { ...tag, pid: null, pending: true, mark: sel.mark };
    saveStore({ ...store, tags: [...store.tags, tag] });
    if (tag.pending && !P.tracked && queued < 0 && !current) track(P.play);
    setSession((s) => [{ id, play: P.play, pos: tag.pos, action: tag.action }, ...s]);
    setToast(copy(id) ? `${id} — copied` : id);
    setDraft((d) => ({ ...d, action: "", inV: null, outV: null, note: "", grade: "" })); setSel(null);
  };
  const addAction = () => {
    const a = newAction.trim(); if (!a || !draft.pos) return;
    const list = store.vocab[draft.pos] || [];
    saveStore({ ...store, vocab: { ...store.vocab, [draft.pos]: list.includes(a) ? list : [...list, a] } });
    setDraft((d) => ({ ...d, action: a })); setNewAction("");
  };
  const delTag = (id) => { if (window.confirm(`Delete clip ${id}?`)) saveStore({ ...store, tags: store.tags.filter((x) => x.id !== id) }); };
  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(""), 4000); return () => clearTimeout(h); }, [toast]);

  // ---------------------------------------------------------------- film clicks
  const nat = { w: 1280, h: 720 };
  const toNat = (e) => {
    const r = boxRef.current.getBoundingClientRect();
    const px = (e.clientX - r.left - zoom.x) / zoom.z, py = (e.clientY - r.top - zoom.y) / zoom.z;
    return { x: (px / r.width) * nat.w, y: (py / r.height) * nat.h };
  };
  const onFilmClick = (e) => {
    if (!shotKind) { setToast("Pick a moment in the wide or end-zone shot"); return; }
    setPlaying(false);
    const { x, y } = toNat(e);
    if (doc) {
      const p = pickAt(doc.players, F, shotKind, x, y);
      if (!p) { setToast("No tracked player there"); return; }
      if (relink) {
        const st = storeRef.current; saveStore({ ...st, tags: st.tags.map((x2) => (x2.id === relink ? linkTo(x2, doc, p) : x2)) });
        setToast(`${relink} linked`); setRelink(null); return;
      }
      setSel({ pid: p.id });
    } else setSel({ mark: { vf, shot: shotKind, x: Math.round(x), y: Math.round(y) } });
  };
  const clampZ = (v) => { const el = boxRef.current; if (!el) return v; const w = el.clientWidth, h = el.clientHeight; return { z: v.z, x: Math.min(0, Math.max(w - w * v.z, v.x)), y: Math.min(0, Math.max(h - h * v.z, v.y)) }; };
  useEffect(() => {
    const el = boxRef.current; if (!el) return;
    const onWheel = (e) => { e.preventDefault(); const r = el.getBoundingClientRect(); setZoom((v) => { const z = Math.max(1, Math.min(6, v.z * (e.deltaY > 0 ? 0.85 : 1.18))); const cx = e.clientX - r.left, cy = e.clientY - r.top; return clampZ({ z, x: cx - ((cx - v.x) * z) / v.z, y: cy - ((cy - v.y) * z) / v.z }); }); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  // ---------------------------------------------------------------- keys
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    const tg = e.target && e.target.tagName;
    if (tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const n = e.shiftKey ? 10 : 1;
    const mark = () => (shotKind ? { vf, shot: shotKind } : null);
    // A/D, ←/→: hold = fast motion; a double tap = the last / next play (every tap after the first: another play)
    if (k === "a" || k === "d" || k === "ArrowLeft" || k === "ArrowRight") {
      e.preventDefault(); if (e.repeat) return;
      const dir = k === "a" || k === "ArrowLeft" ? -1 : 1, now = performance.now(), tp = taps.current;
      taps.current = tp && tp.dir === dir && now - tp.at < 320 ? { dir, at: now, n: tp.n + 1 } : { dir, at: now, n: 1 };
      if (taps.current.n >= 2) { setFast(0); go(dir); } else setFast(dir);
      return;
    }
    const act = {
      " ": () => setPlaying((p) => !p), ".": () => stepF(n), ">": () => stepF(n), ",": () => stepF(-n), "<": () => stepF(-n),
      w: () => seek(t + 5), ArrowUp: () => seek(t + 5), s: () => seek(t - 5), ArrowDown: () => seek(t - 5),
      "[": () => go(-1), "]": () => go(1), i: () => setDraft((d) => ({ ...d, inV: mark() })), o: () => setDraft((d) => ({ ...d, outV: mark() })),
      Enter: clip, Escape: () => { setSel(null); setRelink(null); }, c: () => { if (session[0]) { copy(session[0].id); setToast(`${session[0].id} — copied`); } },
    }[k];
    if (act) { e.preventDefault(); act(); }
  };
  useEffect(() => {
    const h = (e) => keyRef.current && keyRef.current(e);
    const up = (e) => { if (/^(a|d|A|D|ArrowLeft|ArrowRight)$/.test(e.key)) setFast(0); };
    const lost = () => setFast(0);
    window.addEventListener("keydown", h); window.addEventListener("keyup", up); window.addEventListener("blur", lost);
    return () => { window.removeEventListener("keydown", h); window.removeEventListener("keyup", up); window.removeEventListener("blur", lost); };
  }, []);

  // ---------------------------------------------------------------- render
  if (err && !games) return <div style={{ ...panel, color: "#ff8a8a" }}>{err}</div>;
  if (!games || !store) return <div style={{ color: "#9fb0c8" }}>Loading…</div>;
  if (!games.length) return <div style={panel}>No game is split into plays yet. In ⚙ Process film, start a film with <b>Play by play (prep only)</b>.</div>;
  const gameRow = games.find((g) => g.game === game);
  const boxes = doc && shotKind && F != null ? doc.players.map((p) => ({ p, b: boxAt(p, F, shotKind) })).filter((x) => x.b) : [];
  const clipped = new Set(playTags.filter((x) => x.pid != null).map((x) => x.pid));
  const marks = !doc ? playTags.filter((x) => x.mark && x.mark.shot === shotKind && Math.abs(x.mark.vf - vf) < 90) : [];
  const pct = (v, of) => `${(v / of) * 100}%`;
  const span = P ? P.t1 - P.t0 : 1;
  const snapT = P && P.snap != null ? P.snap / FPS : null;
  const inOutLabel = (m) => (m ? `${m.shot === "ez" ? "EZ" : "W"} ${snapT != null && m.shot === "wide" ? fmtT(m.vf / FPS - snapT) : fmtT(m.vf / FPS - P.t0)}` : "—");

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <select style={{ ...field, maxWidth: 420 }} value={game} onChange={(e) => setGame(e.target.value)}>
          {games.map((g) => <option key={g.game} value={g.game}>{g.offense} O vs {g.defense} · {g.plays} plays · {g.tracked} tracked{g.ready ? "" : " · not ready"}</option>)}
        </select>
        <button style={mini} onClick={() => go(-1)} title="[">◀</button>
        <span style={{ fontWeight: 900, fontSize: 16 }}>Play {P ? P.play : "—"}</span>
        <span style={{ color: "#9fb0c8", fontSize: 12 }}>{idx + 1} of {G ? G.plays.length : "…"}</span>
        <button style={mini} onClick={() => go(1)} title="]">▶</button>
        {P && (P.tracked ? <span style={{ color: "#5cd68a", fontSize: 12, fontWeight: 800 }}>✓ tracked</span>
          : current ? <span style={{ color: UI_GOLD, fontSize: 12, fontWeight: 800 }}>● tracking · {current.stage}…</span>
          : queued >= 0 ? <span style={{ color: UI_GOLD, fontSize: 12, fontWeight: 800 }}>⏳ queued #{queued + 1} <button style={mini} onClick={() => track(P.play, true)}>cancel</button></span>
          : <><span style={{ color: "#9fb0c8", fontSize: 12 }}>not tracked{failed ? "" : " — clips you make queue it"}</span><button style={mini} onClick={() => track(P.play)}>Track now</button></>)}
        {failed && !P.tracked && <span style={{ color: "#ff8a8a", fontSize: 12 }} title={failed.error}>✕ tracking failed: {String(failed.error).slice(0, 90)}</span>}
        <span style={{ marginLeft: "auto", color: "#9fb0c8", fontSize: 12 }}>
          {status && (status.current && status.current.waiting ? status.current.waiting
            : status.running || status.queue.length ? `Tracking queue: ${status.queue.length} play${status.queue.length === 1 ? "" : "s"}${status.avgSecs ? ` · ~${Math.round((status.queue.length * status.avgSecs) / 60)} min` : ""}` : "Tracking queue empty")}
        </span>
      </div>
      {gameRow && !gameRow.ready && <div style={{ color: UI_GOLD, fontSize: 12 }}>This game's cameras aren't fully located yet ({gameRow.wide ? "end-zone camera" : "wide camera"}) — tracking will {gameRow.wide ? "do it on the first play" : "fail until Prep finishes in ⚙ Process film"}.</div>}

      {G && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
          {G.plays.map((p) => {
            const n = store.tags.filter((x) => x.game === game && x.play === p.play).length;
            const q = status && (status.queue.some((x) => x.game === game && x.play === p.play) || (status.current && status.current.game === game && status.current.play === p.play));
            return (
              <button key={p.play} onClick={() => setPlayNo(p.play)} title={`Play ${p.play}${p.tracked ? " · tracked" : q ? " · queued" : ""}${n ? ` · ${n} clip(s)` : ""}`}
                style={{ minWidth: 30, padding: "2px 4px", fontSize: 11, fontWeight: 800, borderRadius: 5, cursor: "pointer",
                  border: `1px solid ${p.play === playNo ? "#fff" : p.tracked ? "#2c7a4b" : q ? UI_GOLD : "#334058"}`,
                  background: p.play === playNo ? UI_BLUE : p.tracked ? "#173a28" : q ? "#3a2f14" : "#1b2538", color: "#e8edf5", position: "relative" }}>
                {p.play}{n ? <span style={{ position: "absolute", top: -4, right: -4, background: UI_GOLD, color: "#111", borderRadius: 999, fontSize: 9, padding: "0 3px" }}>{n}</span> : null}
              </button>
            );
          })}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 340px", gap: 12, alignItems: "start" }}>
        <div style={panel}>
          {!G || !P ? <div style={{ color: "#9fb0c8" }}>Loading…</div> : !G.hasVideo ? <div style={{ color: "#ff8a8a" }}>The film file isn't on this PC.</div> : (
            <>
              <div ref={boxRef} style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#0b1220", borderRadius: 6, overflow: "hidden", cursor: relink ? "copy" : "crosshair", userSelect: "none" }}
                onMouseDown={(e) => { e.preventDefault(); drag.current = { x: e.clientX, y: e.clientY, v: zoom, moved: false }; }}
                onMouseMove={(e) => { const d = drag.current; if (!d) return; if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true; if (d.moved && zoom.z > 1) setZoom(clampZ({ ...d.v, x: d.v.x + e.clientX - d.x, y: d.v.y + e.clientY - d.y })); }}
                onMouseUp={(e) => { const d = drag.current; drag.current = null; if (d && !d.moved) onFilmClick(e); }}
                onMouseLeave={() => { drag.current = null; }}
                onDoubleClick={() => setZoom({ z: 1, x: 0, y: 0 })}>
                <div style={{ position: "absolute", inset: 0, transformOrigin: "0 0", transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.z})` }}>
                  <video ref={vref} src={`/api/motion/pbp/video?game=${encodeURIComponent(game)}`} muted playsInline preload="auto" style={{ width: "100%", height: "100%", display: "block" }}
                    onLoadedMetadata={(e) => { e.target.currentTime = t; }} onSeeked={(e) => setT(e.target.currentTime)} onError={() => setErr("Couldn't load the film")} />
                  {boxes.map(({ p, b }) => {
                    const on = selP && selP.id === p.id, has = clipped.has(p.id);
                    return <div key={p.id} title={`#${p.id} ${p.pos || ""} (${p.side})`} style={{ position: "absolute", left: pct(b[0], nat.w), top: pct(b[1], nat.h), width: pct(b[2] - b[0], nat.w), height: pct(b[3] - b[1], nat.h), boxSizing: "border-box", borderRadius: 3, pointerEvents: "none",
                      border: `${(on ? 2.5 : 1) / zoom.z}px solid ${on ? "#ffd25a" : has ? "#5cd68a" : relink ? "rgba(255,210,90,0.7)" : "rgba(255,255,255,0.35)"}` }} />;
                  })}
                  {marks.map((m) => <div key={m.id} title={m.id} style={{ position: "absolute", left: pct(m.mark.x, nat.w), top: pct(m.mark.y, nat.h), width: 10 / zoom.z, height: 10 / zoom.z, marginLeft: -5 / zoom.z, marginTop: -5 / zoom.z, borderRadius: 999, background: "#5cd68a", border: `${1 / zoom.z}px solid #111`, pointerEvents: "none", opacity: Math.abs(m.mark.vf - vf) < 3 ? 1 : 0.4 }} />)}
                  {sel && sel.mark && sel.mark.shot === shotKind && (
                    <div style={{ position: "absolute", left: pct(sel.mark.x, nat.w), top: pct(sel.mark.y, nat.h), width: 18 / zoom.z, height: 18 / zoom.z, marginLeft: -9 / zoom.z, marginTop: -9 / zoom.z, borderRadius: 999, border: `${2.5 / zoom.z}px solid #ffd25a`, boxSizing: "border-box", pointerEvents: "none" }} />
                  )}
                </div>
                <div style={{ position: "absolute", left: 8, top: 6, fontSize: 11, fontWeight: 800, padding: "1px 7px", borderRadius: 4, background: shotKind ? SHOT_COLOR[shotKind] : "#333", pointerEvents: "none" }}>
                  {shotKind === "ez" ? "END ZONE" : shotKind === "wide" ? "WIDE" : "between shots"}
                </div>
                {relink && <div style={{ position: "absolute", right: 8, top: 6, fontSize: 11, fontWeight: 800, padding: "1px 7px", borderRadius: 4, background: UI_GOLD, color: "#111" }}>Click his box to link {relink} · Esc</div>}
              </div>
              {/* scrubber: the play's shots, the snap, In / Out */}
              <div style={{ position: "relative", height: 26, cursor: "pointer" }}
                onMouseDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPlaying(false); seek(P.t0 + ((e.clientX - r.left) / r.width) * span); }}>
                {P.shots.map((s, k) => <div key={k} style={{ position: "absolute", top: 8, height: 10, left: pct(s.t0 - P.t0, span), width: pct(s.t1 - s.t0, span), background: SHOT_COLOR[s.kind] || "#333", opacity: 0.55, borderRadius: 2 }} />)}
                {snapT != null && <div title="snap" style={{ position: "absolute", top: 3, bottom: 3, width: 2, left: pct(snapT - P.t0, span), background: "#fff" }} />}
                {[draft.inV, draft.outV].map((m, k) => m && <div key={k} style={{ position: "absolute", top: 0, bottom: 0, width: 2, left: pct(m.vf / FPS - P.t0, span), background: k ? "#ff8a8a" : "#5cd68a" }} />)}
                <div style={{ position: "absolute", top: 0, bottom: 0, width: 3, marginLeft: -1, left: pct(t - P.t0, span), background: UI_GOLD, borderRadius: 2 }} />
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <button style={{ ...btn(true), minWidth: 84 }} onClick={() => setPlaying((p) => !p)}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
                <button style={mini} onClick={() => stepF(-10)}>−10</button><button style={mini} onClick={() => stepF(-1)}>−1</button>
                <button style={mini} onClick={() => stepF(1)}>+1</button><button style={mini} onClick={() => stepF(10)}>+10</button>
                {RATES.map((r) => <button key={r} style={chip(rate === r)} onClick={() => setRate(r)}>{r}×</button>)}
                <button style={mini} onClick={() => seek(snapT != null ? snapT - 1.5 : P.t0)}>⟲ {snapT != null ? "snap" : "start"}</button>
                <span style={{ fontSize: 12, color: "#9fb0c8" }}>{snapT != null ? `${fmtT(t - snapT)} from snap` : fmtT(t - P.t0)}{zoom.z > 1 ? ` · ${zoom.z.toFixed(1)}×` : ""}</span>
                <span style={{ fontSize: 11, color: "#6b7a90", marginLeft: "auto" }}>click = player · hold A/D = fast · double tap A/D = last / next play · W/S = 5 s · , . = frame · I/O · Enter = clip</span>
              </div>
            </>
          )}
        </div>

        <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
          {toast && <div style={{ ...panel, background: "#173a28", borderColor: "#2c7a4b", fontWeight: 800 }}>{toast}</div>}
          <div style={panel}>
            <div style={head}>Clip a player</div>
            <div style={{ fontSize: 13 }}>
              {!sel ? <span style={{ color: "#9fb0c8" }}>Pause on him and click him in the film.</span>
                : selP ? <>Player <b>#{selP.id}</b> · {selP.pos || "?"} · {selP.side} <button style={mini} onClick={() => setSel(null)}>✕</button></>
                : <>Point on the film ({sel.mark.shot === "ez" ? "end zone" : "wide"}) <button style={mini} onClick={() => setSel(null)}>✕</button><div style={{ color: "#9fb0c8", fontSize: 11 }}>Not tracked yet — the clip links to whoever is there once the play is tracked.</div></>}
            </div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {store.positions.map((p) => <button key={p} style={chip(draft.pos === p)} onClick={() => setDraft((d) => ({ ...d, pos: p, action: "" }))}>{p}</button>)}
            </div>
            {draft.pos && (
              <>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {(store.vocab[draft.pos] || []).map((a) => <button key={a} style={chip(draft.action === a, UI_GOLD)} onClick={() => setDraft((d) => ({ ...d, action: a }))}>{a}</button>)}
                </div>
                <div style={{ display: "flex", gap: 4 }}>
                  <input style={{ ...field, flex: 1 }} autoComplete="off" placeholder="New action…" value={newAction} onChange={(e) => setNewAction(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); addAction(); } }} />
                  <button style={mini} onClick={addAction}>Add</button>
                </div>
              </>
            )}
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
              <button style={mini} onClick={() => setDraft((d) => ({ ...d, inV: shotKind ? { vf, shot: shotKind } : null }))}>In (I)</button><span>{inOutLabel(draft.inV)}</span>
              <button style={mini} onClick={() => setDraft((d) => ({ ...d, outV: shotKind ? { vf, shot: shotKind } : null }))}>Out (O)</button><span>{inOutLabel(draft.outV)}</span>
              {(draft.inV || draft.outV) && <button style={mini} onClick={() => setDraft((d) => ({ ...d, inV: null, outV: null }))}>clear</button>}
              {!draft.inV && !draft.outV && <span style={{ color: "#6b7a90" }}>optional — none = his whole play</span>}
            </div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {GRADES.map((g) => <button key={g.key} style={chip(draft.grade === g.key, g.color)} onClick={() => setDraft((d) => ({ ...d, grade: d.grade === g.key ? "" : g.key }))}>{g.key}</button>)}
            </div>
            <input style={field} autoComplete="off" placeholder="Note (optional)" value={draft.note} onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); clip(); } }} />
            <button style={{ ...btn(!missing.length), opacity: missing.length ? 0.5 : 1 }} disabled={!!missing.length} onClick={clip}>✂ Clip it — new ID</button>
            {missing.length > 0 && <div style={{ fontSize: 11, color: "#9fb0c8" }}>To clip: {missing.join(", ")}</div>}
          </div>

          <div style={panel}>
            <div style={head}>Clips on play {P ? P.play : ""} ({playTags.length})</div>
            {!playTags.length && <div style={{ fontSize: 12, color: "#9fb0c8" }}>None yet.</div>}
            {playTags.map((x) => (
              <div key={x.id} style={{ display: "grid", gap: 2, padding: "6px 8px", borderRadius: 8, background: "#0f1726", border: `1px solid ${x.check ? "#d9822b" : "#263247"}` }}>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <span style={{ fontFamily: "monospace", fontWeight: 900, color: UI_GOLD, fontSize: 14, cursor: "pointer" }} title="Copy" onClick={() => { copy(x.id); setToast(`${x.id} — copied`); }}>{x.id}</span>
                  <span style={{ fontSize: 12 }}>{x.pos} · {x.action}</span>
                  {x.grade && <span style={{ background: gradeColor(x.grade), color: "#fff", borderRadius: 999, padding: "0 6px", fontSize: 10, fontWeight: 800 }}>{x.grade}</span>}
                  <button style={{ ...mini, marginLeft: "auto" }} onClick={() => delTag(x.id)}>✕</button>
                </div>
                <div style={{ fontSize: 11, color: x.check ? "#f0b070" : "#9fb0c8" }}>
                  {x.pending ? "⏳ waiting for tracking" : x.pid == null ? x.check : <>✓ #{x.pid}{x.whole ? " · whole play" : ` · ${((x.f1 - x.f0) / FPS).toFixed(1)} s`}</>}
                  {doc && !x.pending && <button style={{ ...mini, marginLeft: 6 }} onClick={() => setRelink(x.id)}>{x.pid == null ? "pick him" : "re-pick"}</button>}
                  {x.pid != null && doc && <button style={{ ...mini, marginLeft: 4 }} onClick={() => { setSel({ pid: x.pid }); if (x.f0 != null) seek(x.f0 / FPS); }}>show</button>}
                </div>
                {x.note && <div style={{ fontSize: 11, color: "#c8d3e3" }}>{x.note}</div>}
              </div>
            ))}
          </div>

          {session.length > 0 && (
            <div style={panel}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={head}>This session ({session.length})</span>
                <button style={{ ...mini, marginLeft: "auto" }} onClick={() => { copy(session.map((s) => `${s.id} — play ${s.play} ${s.pos} ${s.action}`).join("\n")); setToast("All session IDs copied"); }}>Copy all</button>
              </div>
              {session.map((s) => (
                <div key={s.id} style={{ fontSize: 12, display: "flex", gap: 6, cursor: "pointer" }} onClick={() => { setPlayNo(s.play); copy(s.id); setToast(`${s.id} — copied`); }}>
                  <span style={{ fontFamily: "monospace", color: UI_GOLD, fontWeight: 800 }}>{s.id}</span><span style={{ color: "#9fb0c8" }}>play {s.play} · {s.pos} · {s.action}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
