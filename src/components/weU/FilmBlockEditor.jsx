// src/components/weU/FilmBlockEditor.jsx
//
// Admin → We-Draft U: the film block's editor (user, 2026-12-03).
//   1. Pick plays: search anyone tagged in the Film Manager (name + a mini
//      draft card when he was drafted), then go through his plays with a
//      looping preview (↑ / ↓, Space includes one) and add the ones wanted.
//      Several plays make a SEQUENCE — they play back to back on the page
//      (user, 2026-12-07); ↑ / ↓ reorders them.
//   2. Edit it for the article: the cut (Start / End here), the view
//      (original / his washed version), and the Breakdown Studio's edits —
//      pause, rewind & replay, circles (click the film), drawings (drag on
//      it), his Film Manager mark. All saved on the block; the Film
//      Manager's play is never changed.
import { useEffect, useMemo, useRef, useState } from "react";
import { clipsOf } from "../../utils/weU";
import { washAt } from "../film/FilmPlayer";
import { filmPeople, gamesByIds, getPlay, LABEL_COLORS, playsForPlayer } from "../../utils/film/data";
import { FX_DEFAULTS } from "../../utils/studio/playFx";
import { FilmClipOne, itemOf } from "./FilmClip";
import { DraftMini, useDraftInfo } from "./draftCard";

const INK = "#0b1a2e";
const GOLD = "#f6a21d";
const RED = "#c0392b";
const MUTED = "#6b7686";
const input = { border: "1px solid #d5dbe4", borderRadius: 6, padding: "6px 8px", fontSize: 13, fontFamily: "Arial, sans-serif", boxSizing: "border-box", width: "100%", background: "#fff" };
const mini = { border: "1px solid #d5dbe4", background: "#fff", borderRadius: 5, padding: "4px 8px", fontSize: 12, fontWeight: 800, cursor: "pointer", color: INK, fontFamily: "Arial, sans-serif", whiteSpace: "nowrap" };
const on = (yes, color = INK) => (yes ? { ...mini, background: color, borderColor: color, color: "#fff" } : mini);
const COLORS = ["#f6a21d", "#ffffff", "#ff4d4d", "#3b9cff"];
const r2 = (v) => Math.round(v * 100) / 100;
const fid = () => Math.random().toString(36).slice(2, 9);
const LABEL_ORDER = ["Great", "Good", "Okay", "Neutral", "Bad", "Very bad", ""];

let peoplePromise = null;
const people = () => (peoplePromise ||= filmPeople().catch((e) => { peoplePromise = null; throw e; }));

// A player in the search: his name, and a mini draft card when he was drafted.
function PlayerCard({ p, info, onClick }) {
  return (
    <button type="button" onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", border: "1px solid #e3e8ef", borderRadius: 8, background: "#fff", padding: "7px 10px", cursor: "pointer", fontFamily: "Arial, sans-serif" }}>
      <span style={{ flex: 1, minWidth: 0, fontWeight: 900, fontSize: 14, color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
      <DraftMini info={info} p={p} />
    </button>
  );
}

// Pick plays: a player, then his plays — the focused one loops in the
// preview; include as many as wanted (across players), then Add.
// onAdd([{ p, who, g }]); single: one play (swap).
function PlayPicker({ onAdd, onCancel, single = false }) {
  const [all, setAll] = useState(null);
  const [q, setQ] = useState("");
  const [who, setWho] = useState(null);
  const [plays, setPlays] = useState(null);
  const [games, setGames] = useState({});
  const [label, setLabel] = useState("");
  const [focus, setFocus] = useState(0);
  const [chosen, setChosen] = useState([]); // [{ p, who, g }] in the order picked
  const [err, setErr] = useState("");
  const info = useDraftInfo();
  const listRef = useRef(null);
  useEffect(() => { people().then(setAll).catch((e) => setErr(e.message)); }, []);
  useEffect(() => {
    if (!who) return undefined;
    let live = true;
    setPlays(null);
    setFocus(0);
    playsForPlayer(who.key).then(async (ps) => {
      if (!live) return;
      setPlays(ps);
      const gs = await gamesByIds(ps.map((p) => p.gameId));
      if (live) setGames(Object.fromEntries(gs.map((g) => [g.id, g])));
    }).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [who]);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!all || s.length < 2) return [];
    return all.filter((p) => String(p.name || "").toLowerCase().includes(s)).slice(0, 14);
  }, [all, q]);
  const shown = (plays || [])
    .filter((p) => !label || (p.players?.[who.key]?.label || "") === label)
    .sort((a, b) => LABEL_ORDER.indexOf(a.players?.[who.key]?.label || "") - LABEL_ORDER.indexOf(b.players?.[who.key]?.label || ""));
  const cur = shown[Math.min(focus, shown.length - 1)] || null;
  const isIn = (p) => chosen.some((c) => c.p.id === p.id && c.who.key === who?.key);
  const toggle = (p) => {
    if (single) { onAdd([{ p, who, g: games[p.gameId] }]); return; }
    setChosen((cs) => (cs.some((c) => c.p.id === p.id && c.who.key === who.key) ? cs.filter((c) => !(c.p.id === p.id && c.who.key === who.key)) : [...cs, { p, who, g: games[p.gameId] }]));
  };
  const keys = (e) => {
    if (!shown.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = Math.max(0, Math.min(shown.length - 1, focus + (e.key === "ArrowDown" ? 1 : -1)));
      setFocus(n);
      listRef.current?.children[n]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === " " && cur) { e.preventDefault(); toggle(cur); }
    else if (e.key === "Enter" && chosen.length) { e.preventDefault(); onAdd(chosen); }
  };
  const tgOf = (p) => p.players?.[who?.key] || {};

  return (
    <div style={{ border: "1px solid #e3e8ef", borderRadius: 8, padding: 10, background: "#fbfcfe", display: "grid", gap: 8 }}>
      {err && <div style={{ color: RED, fontSize: 12, fontWeight: 700 }}>{err}</div>}
      {!single && chosen.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", background: "#fff4df", borderRadius: 6, padding: "6px 8px" }}>
          <span style={{ fontSize: 12, fontWeight: 900 }}>{chosen.length} play{chosen.length === 1 ? "" : "s"} picked</span>
          <span style={{ fontSize: 11.5, color: MUTED, fontWeight: 700, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{chosen.map((c, i) => `${i + 1}. ${c.who.name}`).join("  ")}</span>
          <button type="button" style={{ ...mini, color: MUTED }} onClick={() => setChosen([])}>Clear</button>
          <button type="button" style={on(true, GOLD)} onClick={() => onAdd(chosen)}>{chosen.length > 1 ? `Add ${chosen.length} plays (sequence)` : "Add play"}</button>
        </div>
      )}
      {!who ? (
        <>
          <div style={{ display: "flex", gap: 6 }}>
            <input style={input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={all ? `Search ${all.length} players in the Film Manager…` : "Loading the Film Manager…"} />
            {onCancel && <button type="button" style={mini} onClick={onCancel}>Cancel</button>}
          </div>
          <div style={{ display: "grid", gap: 5 }}>
            {hits.map((p) => <PlayerCard key={p.key} p={p} info={info} onClick={() => { setWho(p); setLabel(""); }} />)}
          </div>
        </>
      ) : (
        <div tabIndex={0} onKeyDown={keys} style={{ display: "grid", gap: 8, outline: "none" }} ref={(el) => el && !el.dataset.f && (el.dataset.f = "1", el.focus())}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <button type="button" style={mini} onClick={() => { setWho(null); setPlays(null); }}>← Players</button>
            <span style={{ fontWeight: 900, fontSize: 14 }}>{who.name}</span>
            <span style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>{plays ? `${plays.length} plays` : "Loading plays…"}</span>
            <span style={{ flex: 1 }} />
            {["", "Great", "Good", "Okay", "Bad"].map((l) => <button key={l || "all"} type="button" style={on(label === l)} onClick={() => { setLabel(l); setFocus(0); }}>{l || "All"}</button>)}
            {onCancel && <button type="button" style={mini} onClick={onCancel}>Cancel</button>}
          </div>
          {cur && (
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 560px) 1fr", gap: 12, alignItems: "start" }}>
              <div style={{ marginBottom: -32 }}><FilmClipOne key={cur.id} block={{ playId: cur.id, key: who.key, view: tgOf(cur).wash?.keys?.length ? "wash" : "original" }} play={cur} /></div>
              <div style={{ display: "grid", gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                <div style={{ fontSize: 11, color: MUTED, fontWeight: 900, letterSpacing: "0.06em" }}>PLAY {Math.min(focus, shown.length - 1) + 1} OF {shown.length}</div>
                <div style={{ fontWeight: 900, fontSize: 14 }}>{games[cur.gameId]?.name || cur.gameId}</div>
                {tgOf(cur).label && <span style={{ justifySelf: "start", fontSize: 11, fontWeight: 900, color: "#fff", background: LABEL_COLORS[tgOf(cur).label], borderRadius: 4, padding: "2px 8px" }}>{tgOf(cur).label}</span>}
                {(tgOf(cur).traits || []).length > 0 && <div style={{ color: MUTED }}>{tgOf(cur).traits.join(", ")}</div>}
                <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                  <button type="button" style={mini} disabled={focus <= 0} onClick={() => setFocus(Math.max(0, focus - 1))}>↑ Prev</button>
                  <button type="button" style={mini} disabled={focus >= shown.length - 1} onClick={() => setFocus(Math.min(shown.length - 1, focus + 1))}>↓ Next</button>
                  <button type="button" style={on(!single && isIn(cur), GOLD)} onClick={() => toggle(cur)}>{single ? "Use this play" : isIn(cur) ? "✓ Included" : "+ Include"}</button>
                </div>
                <div style={{ fontSize: 11, color: MUTED }}>↑ / ↓ go through his plays · Space {single ? "picks" : "includes"} one{single ? "" : " · Enter adds the picked plays"}</div>
              </div>
            </div>
          )}
          <div ref={listRef} style={{ display: "grid", gap: 4, maxHeight: 300, overflowY: "auto" }}>
            {shown.map((p, i) => {
              const tg = tgOf(p);
              const g = games[p.gameId];
              const len = (tg.trim?.out ?? p.out) - (tg.trim?.in ?? p.in);
              const inc = isIn(p);
              return (
                <div key={p.id} onClick={() => setFocus(i)} style={{ ...mini, display: "flex", alignItems: "center", gap: 8, fontWeight: 700, padding: "6px 8px", background: i === focus ? "#eef4fb" : "#fff", borderColor: inc ? GOLD : i === focus ? "#9db8da" : "#d5dbe4" }}>
                  {!single && <input type="checkbox" checked={inc} onChange={() => toggle(p)} onClick={(e) => e.stopPropagation()} />}
                  <span style={{ width: 62, flexShrink: 0, fontSize: 11, fontWeight: 900, color: tg.label ? "#fff" : MUTED, background: tg.label ? LABEL_COLORS[tg.label] : "#eef1f5", borderRadius: 4, padding: "2px 4px", textAlign: "center" }}>{tg.label || "—"}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g?.name || p.gameId}</span>
                  {(tg.traits || []).length > 0 && <span style={{ color: MUTED, fontSize: 11, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tg.traits.join(", ")}</span>}
                  {tg.wash?.keys?.length > 0 && <span style={{ fontSize: 10, color: "#6d28d9", fontWeight: 900 }}>WASHED</span>}
                  <span style={{ color: MUTED, fontSize: 11, width: 40, textAlign: "right" }}>{len > 0 ? `${len.toFixed(1)}s` : ""}</span>
                </div>
              );
            })}
            {plays && !shown.length && <div style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>No plays{label ? ` labeled ${label}` : ""}.</div>}
          </div>
        </div>
      )}
    </div>
  );
}

// A new play on the block. His Film Manager mark shows by default (FilmClip
// draws it from the play; fmMark: false hides it).
const clipFrom = ({ p, who, g }) => {
  const tg = p.players?.[who.key] || {};
  return { id: fid(), playId: p.id, key: who.key, who: who.name, game: g?.name || "", in: null, out: null, fx: [], zoom: [], view: tg.wash?.keys?.length ? "wash" : "original" };
};

// The film block: its plays (one, or a sequence), the one being edited below.
export default function FilmBlockEditor({ block, onPatch }) {
  const clips = clipsOf(block);
  const [sel, setSel] = useState(0);
  const [adding, setAdding] = useState(null); // null | "add" | "swap"
  const at = Math.min(sel, Math.max(0, clips.length - 1));
  // Written as clips (an older one-play block moves over; its own fields stop counting).
  const write = (list) => onPatch({ clips: list, playId: null });
  const patchClip = (patch) => write(clips.map((c, i) => (i === at ? { ...c, ...patch } : c)));
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= clips.length) return; const out = [...clips]; [out[i], out[j]] = [out[j], out[i]]; write(out); setSel(j); };
  const remove = (i) => { write(clips.filter((_, k) => k !== i)); setSel(Math.max(0, i - 1)); };

  if (!clips.length || adding) {
    return (
      <PlayPicker
        single={adding === "swap"}
        onCancel={clips.length ? () => setAdding(null) : null}
        onAdd={(list) => {
          if (adding === "swap") write(clips.map((c, i) => (i === at ? { ...clipFrom(list[0]), id: c.id } : c)));
          else { write([...clips, ...list.map(clipFrom)]); setSel(clips.length); }
          setAdding(null);
        }}
      />
    );
  }
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "grid", gap: 4 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: "0.08em" }}>{clips.length > 1 ? `SEQUENCE · ${clips.length} PLAYS, BACK TO BACK` : "PLAY"}</span>
          <span style={{ flex: 1 }} />
          <button type="button" style={mini} onClick={() => setAdding("add")}>{clips.length > 1 ? "+ Add plays" : "+ Add plays (make a sequence)"}</button>
        </div>
        {clips.map((c, i) => (
          <div key={c.id || i} onClick={() => setSel(i)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", borderRadius: 6, cursor: "pointer", border: `1px solid ${i === at ? GOLD : "#e3e8ef"}`, background: i === at ? "#fff8ec" : "#fff", fontSize: 12.5, fontWeight: 700 }}>
            <span style={{ width: 18, fontWeight: 900, color: MUTED }}>{i + 1}</span>
            <span style={{ fontWeight: 900 }}>{c.who || "Play"}</span>
            <span style={{ flex: 1, minWidth: 0, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.game}</span>
            {(c.zoom || []).length > 0 && <span style={{ fontSize: 10, fontWeight: 900, color: "#0055a5" }}>ZOOM</span>}
            {(c.fx || []).length > 0 && <span style={{ fontSize: 10, fontWeight: 900, color: MUTED }}>{c.fx.length} EDIT{c.fx.length === 1 ? "" : "S"}</span>}
            {clips.length > 1 && (
              <>
                <button type="button" style={{ ...mini, padding: "1px 6px" }} disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(i, -1); }}>↑</button>
                <button type="button" style={{ ...mini, padding: "1px 6px" }} disabled={i === clips.length - 1} onClick={(e) => { e.stopPropagation(); move(i, 1); }}>↓</button>
              </>
            )}
            <button type="button" style={{ ...mini, padding: "1px 6px", color: RED }} onClick={(e) => { e.stopPropagation(); remove(i); }}>✕</button>
          </div>
        ))}
      </div>
      <ClipEditor key={clips[at].id || at} block={clips[at]} onPatch={patchClip} onSwap={() => setAdding("swap")} />
      <input style={input} value={block.caption || ""} onChange={(e) => onPatch({ caption: e.target.value })} placeholder="Caption under the clip (optional)" />
    </div>
  );
}

// One play's edits: cut, view, pause / rewind / circles / drawings, zoom.
function ClipEditor({ block, onPatch, onSwap }) {
  const [play, setPlay] = useState(null);
  const panRef = useRef(null);
  const [tick, setTick] = useState({ t: 0, len: 0, playing: false });
  const [tool, setTool] = useState(null); // circle | draw | null
  const [color, setColor] = useState(GOLD);
  const [arrow, setArrow] = useState(false);
  const [msg, setMsg] = useState("");
  const apiRef = useRef(null);
  const draftRef = useRef(null);
  const blockRef = useRef(block);
  blockRef.current = block;

  useEffect(() => { if (block.playId) getPlay(block.playId).then(setPlay).catch(() => {}); }, [block.playId]);
  const tag = play?.players?.[block.key] || null;
  const item = itemOf(block, play);
  const fx = block.fx || [];
  const setFx = (list) => onPatch({ fx: list });
  const now = () => apiRef.current?.src() || null;
  const say = (m) => { setMsg(m); setTimeout(() => setMsg((c) => (c === m ? "" : c)), 3500); };

  const add = (kind, extra = {}) => {
    const s = now();
    if (!s) return;
    if ((kind === "pause" || kind === "rewind" || kind === "draw") && s.mode !== "fwd") { say("Move to a moment where the play runs forward (not inside a pause or rewind)."); return; }
    const at = r2(s.src);
    if (kind === "rewind" && at - item.in < 0.3) { say("Too close to the start to rewind."); return; }
    const base = { id: fid(), kind, at, ...FX_DEFAULTS[kind] };
    if (kind === "rewind") base.back = Math.min(FX_DEFAULTS.rewind.back, r2(at - item.in));
    setFx([...fx, { ...base, ...extra }]);
    apiRef.current?.pause();
  };
  const editFx = (id, patch) => setFx(fx.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  // The film's pointer: circle = click where he is (shows from the start of
  // the play until this moment); draw = drag a line (shows from here).
  const onPointer = (kind, x, y) => {
    if (!tool) { if (kind === "down") apiRef.current?.toggle(); return; }
    if (tool === "zoom") {
      const s0 = now();
      if (kind === "down") { apiRef.current?.pause(); panRef.current = { x, y, v: zoomNow(s0) }; }
      else if (kind === "move" && panRef.current) {
        const { v } = panRef.current;
        setZoom({ ...v, x: v.x - (x - panRef.current.x) / v.z, y: v.y - (y - panRef.current.y) / v.z });
      } else if (kind === "up") panRef.current = null;
      return;
    }
    const s = now();
    if (!s) return;
    if (tool === "circle") {
      if (kind !== "down") return;
      const b = blockRef.current;
      const it = itemOf(b, play);
      const until = Math.max(r2(s.src), r2(it.in + 0.3));
      setFx([...(b.fx || []), { id: fid(), kind: "circle", at: r2(it.in), until, x: r2(x * 1000) / 1000, y: r2(y * 1000) / 1000, ...FX_DEFAULTS.circle, color }]);
      setTool(null);
      return;
    }
    if (tool === "draw") {
      if (kind === "down") { if (s.mode !== "fwd") { say("Draw at a moment where the play runs forward."); return; } apiRef.current?.pause(); draftRef.current = { kind: "draw", pts: [[x, y]], color, arrow }; }
      else if (kind === "move" && draftRef.current) draftRef.current.pts.push([x, y]);
      else if (kind === "up" && draftRef.current) {
        const d = draftRef.current;
        draftRef.current = null;
        if (d.pts.length < 3) return;
        const pts = d.pts.filter((_, i) => i % 2 === 0 || i === d.pts.length - 1).map(([a, b]) => [r2(a * 1000) / 1000, r2(b * 1000) / 1000]);
        const b = blockRef.current;
        setFx([...(b.fx || []), { id: fid(), kind: "draw", at: r2(now().src), ...FX_DEFAULTS.draw, pts, color, arrow }]);
      }
    }
  };
  // Zoom, the Film Manager's way (user, 2026-12-07: "the zoom is just
  // supposed to be a zoom"): scroll / drag sets ONE framing for the whole play
  // (zoom = one key, held). + Keyframe (C) turns keyframing on (zoomKeyed)
  // with a keyframe at the playhead; from then on a zoom / pan makes a
  // keyframe right there (or changes the one the playhead is on), and the
  // view eases from one to the next.
  const zoomKeys = block.zoom || [];
  const keyed = !!block.zoomKeyed;
  const zoomNow = (s0 = now()) => { const v = zoomKeys.length && s0 ? washAt(zoomKeys, s0.src) : { x: 0.5, y: 0.5, z: 1 }; return { x: v.x, y: v.y, z: v.z }; };
  const fit = (v) => { const z = Math.max(1, Math.min(4, v.z)); const h = 0.5 / z; return { z: r2(z), x: Math.round(Math.max(h, Math.min(1 - h, v.x)) * 1000) / 1000, y: Math.round(Math.max(h, Math.min(1 - h, v.y)) * 1000) / 1000 }; };
  const setZoom = (v) => {
    const s0 = now();
    if (!s0) return;
    const t = r2(s0.src);
    const b = blockRef.current;
    if (!b.zoomKeyed) { onPatch({ zoom: [{ t, ...fit(v) }] }); return; }
    const keysNow = b.zoom || [];
    const k = { t, ...fit(v) };
    const near = keysNow.findIndex((x) => Math.abs(x.t - t) <= 0.1);
    const out = near >= 0 ? keysNow.map((x, i) => (i === near ? { ...k, t: x.t } : x)) : [...keysNow, k];
    onPatch({ zoom: out.sort((a, c) => a.t - c.t) });
  };
  // + Keyframe (C): a keyframe at the playhead from what's on screen.
  const keyHere = () => {
    const s0 = now();
    if (!s0) return;
    const v = zoomNow(s0);
    if (v.z <= 1.001 && !keyed) { say("Scroll on the film to zoom in first — keyframes start from a zoom."); return; }
    const t = r2(s0.src);
    const keysNow = (keyed ? zoomKeys : []).filter((k) => Math.abs(k.t - t) > 0.1);
    onPatch({ zoom: [...keysNow, { t, ...fit(v) }].sort((a, c) => a.t - c.t), zoomKeyed: true });
    apiRef.current?.pause();
  };
  useEffect(() => {
    if (tool !== "zoom") return undefined;
    const k = (e) => {
      if (e.key !== "c" && e.key !== "C") return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      keyHere();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  const onWheel = (dy, x, y) => {
    if (tool !== "zoom") return;
    apiRef.current?.pause();
    const v = zoomNow();
    const z2 = Math.max(1, Math.min(4, v.z * (dy < 0 ? 1.12 : 1 / 1.12)));
    // Keep the spot under the pointer where it is.
    const px = v.x - 0.5 / v.z + x / v.z;
    const py = v.y - 0.5 / v.z + y / v.z;
    setZoom({ z: z2, x: px - x / z2 + 0.5 / z2, y: py - y / z2 + 0.5 / z2 });
  };

  const cut = (side) => {
    const s = now();
    if (!s) return;
    const v = r2(s.src);
    if (side === "in") { if (v >= item.out - 0.3) { say("The start has to be before the end."); return; } onPatch({ in: v }); }
    else { if (v <= item.in + 0.3) { say("The end has to be after the start."); return; } onPatch({ out: v }); }
  };
  // His Film Manager mark: on unless turned off (an older copy saved as an edit counts as on).
  const fmOn = block.fmMark !== false || fx.some((f) => f.frame === "film");
  const toggleMark = () => (fmOn ? onPatch({ fmMark: false, fx: fx.filter((f) => f.frame !== "film") }) : onPatch({ fmMark: true }));

  const fmt = (t) => `${t.toFixed(1)}s`;
  const rel = (at) => `${(at - item.in).toFixed(1)}s`;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ fontWeight: 900, fontSize: 13 }}>{block.who || "Play"}</span>
        <span style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>{block.game}</span>
        {tag?.label && <span style={{ fontSize: 11, fontWeight: 900, color: "#fff", background: LABEL_COLORS[tag.label], borderRadius: 4, padding: "1px 6px" }}>{tag.label}</span>}
        <span style={{ flex: 1 }} />
        <button type="button" style={mini} onClick={onSwap}>Swap play</button>
      </div>

      <div style={{ maxWidth: 760 }}>
        <FilmClipOne block={block} play={play} editor={{ apiRef, draftRef, onTick: (t, len, playing) => setTick({ t, len, playing }), onPointer, onWheel, cursor: tool === "zoom" ? "grab" : tool ? "crosshair" : "pointer" }} />
      </div>

      {/* Transport */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: -24 }}>
        <button type="button" style={mini} onClick={() => apiRef.current?.toggle()}>{tick.playing ? "❚❚" : "▶"}</button>
        <button type="button" style={mini} onClick={() => apiRef.current?.seek(0)}>⏮</button>
        <input type="range" min={0} max={Math.max(0.01, tick.len)} step={0.01} value={Math.min(tick.t, tick.len)} onChange={(e) => { apiRef.current?.pause(); apiRef.current?.seek(Number(e.target.value)); }} style={{ flex: 1 }} />
        <span style={{ fontSize: 12, fontWeight: 800, color: MUTED, width: 90, textAlign: "right" }}>{fmt(tick.t)} / {fmt(tick.len)}</span>
      </div>

      {/* Tools */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: "0.08em" }}>CUT</span>
        <button type="button" style={mini} onClick={() => cut("in")} title="The play starts here">Start here</button>
        <button type="button" style={mini} onClick={() => cut("out")} title="The play ends here">End here</button>
        {(block.in != null || block.out != null) && <button type="button" style={{ ...mini, color: MUTED }} onClick={() => onPatch({ in: null, out: null })}>Reset cut</button>}
        <span style={{ width: 10 }} />
        <span style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: "0.08em" }}>ADD</span>
        <button type="button" style={mini} onClick={() => add("pause")}>⏸ Pause</button>
        <button type="button" style={mini} onClick={() => add("rewind")}>⏪ Rewind</button>
        <button type="button" style={on(tool === "circle", GOLD)} onClick={() => setTool(tool === "circle" ? null : "circle")} title="Click on the film where he is — it shows from the start of the play until this moment">◯ Circle</button>
        <button type="button" style={on(tool === "draw", GOLD)} onClick={() => setTool(tool === "draw" ? null : "draw")} title="Drag on the film">✎ Draw</button>
        {tool === "draw" && <label style={{ fontSize: 12, fontWeight: 800, display: "inline-flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={arrow} onChange={(e) => setArrow(e.target.checked)} />Arrow</label>}
        {COLORS.map((c) => <button key={c} type="button" onClick={() => setColor(c)} title={c} style={{ width: 20, height: 20, borderRadius: 99, background: c, border: color === c ? `3px solid ${INK}` : "1px solid #c5ccd6", cursor: "pointer", padding: 0 }} />)}
        {tag?.spot ? <button type="button" style={on(fmOn, GOLD)} onClick={toggleMark} title="His circle / arrow from the Film Manager — from the play's start until the moment it was placed">{fmOn ? "✓ Film Manager mark" : "Film Manager mark: off"}</button> : tag && <span style={{ fontSize: 11, color: MUTED, fontWeight: 700 }}>No Film Manager mark on this play</span>}
        <span style={{ width: 10 }} />
        <span style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: "0.08em" }}>ZOOM</span>
        <button type="button" style={on(tool === "zoom", "#0055a5")} onClick={() => setTool(tool === "zoom" ? null : "zoom")} title="Wheel on the film zooms at the pointer, drag pans">🔍 Zoom</button>
        {tool === "zoom" && [1.5, 2, 3].map((z) => <button key={z} type="button" style={mini} onClick={() => setZoom({ ...zoomNow(), z })}>{z}×</button>)}
        {tool === "zoom" && <button type="button" style={on(keyed, "#0055a5")} onClick={keyHere} title="A keyframe here from what's on screen — then move in the play and reframe">◆ + Keyframe (C) at {fmt(Math.max(0, (now()?.src ?? item.in) - item.in))}</button>}
        {zoomKeys.length > 0 && <button type="button" style={{ ...mini, color: MUTED }} onClick={() => onPatch({ zoom: [], zoomKeyed: false })}>Reset zoom</button>}
        <span style={{ flex: 1 }} />
        {tag?.wash?.keys?.length > 0 && ["original", "wash"].map((v) => <button key={v} type="button" style={on((block.view || "original") === v)} onClick={() => onPatch({ view: v })}>{v === "wash" ? "Washed" : "Original"}</button>)}
      </div>
      {tool && <div style={{ fontSize: 12, fontWeight: 800, color: "#9a5d00" }}>{tool === "zoom" ? (keyed ? "Keyframing on: move the playhead, then zoom / pan — a keyframe lands there by itself (on a keyframe, it changes that one). The view eases between them." : "Scroll on the film to zoom in at the pointer, drag to pan — that framing holds the whole play. Want it to move? Press C (+ Keyframe) to start keyframing here, then move in the play and reframe.") + " Your own circles and drawings sit on the screen, so zoom first; his Film Manager mark follows the zoom." : tool === "circle" ? "Scrub to the moment the circle should go away, then click on him." : "Scrub to the moment, then drag on the film to draw."}</div>}
      {keyed && zoomKeys.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", fontSize: 12, fontWeight: 700 }}>
          <span style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: "0.08em" }}>◆ KEYFRAMES</span>
          {zoomKeys.map((k) => (
            <span key={k.t} style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "#eef4fb", borderRadius: 5, padding: "2px 4px 2px 8px" }}>
              <button type="button" style={{ border: "none", background: "none", cursor: "pointer", fontWeight: 800, fontSize: 12, padding: 0, color: INK }} onClick={() => { apiRef.current?.pause(); apiRef.current?.seekSrc(k.t); }}>{k.z}× at {rel(k.t)}</button>
              <button type="button" style={{ border: "none", background: "none", cursor: "pointer", color: RED, fontWeight: 900 }} onClick={() => { const left = zoomKeys.filter((x) => x !== k); onPatch({ zoom: left, zoomKeyed: left.length > 0 }); }}>✕</button>
            </span>
          ))}
        </div>
      )}
      {msg && <div style={{ fontSize: 12, fontWeight: 800, color: RED }}>{msg}</div>}

      {/* The edits */}
      {fx.length > 0 && (
        <div style={{ display: "grid", gap: 4 }}>
          {fx.slice().sort((a, b) => a.at - b.at).map((f) => (
            <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12, fontWeight: 700, background: "#f8fafc", borderRadius: 6, padding: "4px 8px" }}>
              <span style={{ width: 70, fontWeight: 900, textTransform: "capitalize" }}>{f.kind}</span>
              <button type="button" style={mini} onClick={() => { apiRef.current?.pause(); apiRef.current?.seekSrc(f.kind === "circle" ? f.until ?? f.at : f.at); }}>at {rel(f.kind === "circle" ? f.until ?? f.at : f.at)}</button>
              {f.kind === "pause" && <label>hold <input type="number" step={0.25} min={0.25} style={{ ...input, width: 64 }} value={f.dur} onChange={(e) => editFx(f.id, { dur: Number(e.target.value) || 0.25 })} /> s</label>}
              {f.kind === "rewind" && (
                <>
                  <label>back <input type="number" step={0.25} min={0.25} style={{ ...input, width: 64 }} value={f.back} onChange={(e) => editFx(f.id, { back: Number(e.target.value) || 0.25 })} /> s</label>
                  <label>speed <input type="number" step={0.5} min={0.5} style={{ ...input, width: 64 }} value={f.speed} onChange={(e) => editFx(f.id, { speed: Number(e.target.value) || 1 })} />×</label>
                </>
              )}
              {f.kind === "circle" && (
                <>
                  <label>size <input type="range" min={0.03} max={0.3} step={0.005} value={f.r || 0.12} onChange={(e) => editFx(f.id, { r: Number(e.target.value) })} /></label>
                  <select style={{ ...input, width: "auto" }} value={f.style || "ring"} onChange={(e) => editFx(f.id, { style: e.target.value })}>
                    <option value="ring">Spotlight ring</option><option value="fmcircle">Film Manager circle</option><option value="fmarrow">Film Manager arrow</option>
                  </select>
                </>
              )}
              {f.kind === "draw" && (
                <>
                  <label>hold <input type="number" step={0.25} min={0.5} style={{ ...input, width: 64 }} value={f.dur} onChange={(e) => editFx(f.id, { dur: Number(e.target.value) || 0.5 })} /> s</label>
                  <label style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={!!f.arrow} onChange={(e) => editFx(f.id, { arrow: e.target.checked })} />arrow</label>
                </>
              )}
              {(f.kind === "circle" || f.kind === "draw") && COLORS.map((c) => <button key={c} type="button" onClick={() => editFx(f.id, { color: c })} style={{ width: 16, height: 16, borderRadius: 99, background: c, border: (f.color || GOLD) === c ? `2px solid ${INK}` : "1px solid #c5ccd6", cursor: "pointer", padding: 0 }} />)}
              <span style={{ flex: 1 }} />
              <button type="button" style={{ ...mini, color: RED }} onClick={() => setFx(fx.filter((x) => x.id !== f.id))}>✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
