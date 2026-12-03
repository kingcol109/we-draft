// src/components/weU/FilmBlockEditor.jsx
//
// Admin → We-Draft U: the film block's editor (user, 2026-12-03).
//   1. Pick a play: search anyone tagged in the Film Manager, then his plays
//      (label, traits, washed, game).
//   2. Edit it for the article: the cut (Start / End here), the view
//      (original / his washed version), and the Breakdown Studio's edits —
//      pause, rewind & replay, circles (click the film), drawings (drag on
//      it), his Film Manager mark. All saved on the block; the Film
//      Manager's play is never changed.
import { useEffect, useMemo, useRef, useState } from "react";
import { filmPeople, gamesByIds, getPlay, LABEL_COLORS, playsForPlayer } from "../../utils/film/data";
import { FX_DEFAULTS } from "../../utils/studio/playFx";
import FilmClip, { itemOf } from "./FilmClip";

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

function PlayPicker({ onPick, onCancel }) {
  const [all, setAll] = useState(null);
  const [q, setQ] = useState("");
  const [who, setWho] = useState(null);
  const [plays, setPlays] = useState(null);
  const [games, setGames] = useState({});
  const [label, setLabel] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { people().then(setAll).catch((e) => setErr(e.message)); }, []);
  useEffect(() => {
    if (!who) return undefined;
    let live = true;
    setPlays(null);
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

  return (
    <div style={{ border: "1px solid #e3e8ef", borderRadius: 8, padding: 10, background: "#fbfcfe", display: "grid", gap: 8 }}>
      {err && <div style={{ color: RED, fontSize: 12, fontWeight: 700 }}>{err}</div>}
      {!who ? (
        <>
          <div style={{ display: "flex", gap: 6 }}>
            <input style={input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={all ? `Search ${all.length} players in the Film Manager…` : "Loading the Film Manager…"} />
            {onCancel && <button type="button" style={mini} onClick={onCancel}>Cancel</button>}
          </div>
          {hits.map((p) => (
            <button key={p.key} type="button" onClick={() => setWho(p)} style={{ ...mini, textAlign: "left", display: "flex", gap: 8, fontWeight: 700 }}>
              <span style={{ fontWeight: 900 }}>{p.name}</span><span style={{ color: MUTED }}>{[p.pos, p.team].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <button type="button" style={mini} onClick={() => { setWho(null); setPlays(null); }}>← Players</button>
            <span style={{ fontWeight: 900, fontSize: 13 }}>{who.name}</span>
            <span style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>{plays ? `${plays.length} plays` : "Loading plays…"}</span>
            <span style={{ flex: 1 }} />
            {["", "Great", "Good", "Okay", "Bad"].map((l) => <button key={l || "all"} type="button" style={on(label === l)} onClick={() => setLabel(l)}>{l || "All"}</button>)}
          </div>
          <div style={{ display: "grid", gap: 4, maxHeight: 340, overflowY: "auto" }}>
            {shown.map((p) => {
              const tg = p.players?.[who.key] || {};
              const g = games[p.gameId];
              const len = (tg.trim?.out ?? p.out) - (tg.trim?.in ?? p.in);
              return (
                <button key={p.id} type="button" onClick={() => onPick(p, who, g)} style={{ ...mini, textAlign: "left", display: "flex", alignItems: "center", gap: 8, fontWeight: 700, padding: "6px 8px" }}>
                  <span style={{ width: 62, flexShrink: 0, fontSize: 11, fontWeight: 900, color: tg.label ? "#fff" : MUTED, background: tg.label ? LABEL_COLORS[tg.label] : "#eef1f5", borderRadius: 4, padding: "2px 4px", textAlign: "center" }}>{tg.label || "—"}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g?.name || p.gameId}</span>
                  {(tg.traits || []).length > 0 && <span style={{ color: MUTED, fontSize: 11, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tg.traits.join(", ")}</span>}
                  {tg.wash?.keys?.length > 0 && <span style={{ fontSize: 10, color: "#6d28d9", fontWeight: 900 }}>WASHED</span>}
                  <span style={{ color: MUTED, fontSize: 11, width: 40, textAlign: "right" }}>{len > 0 ? `${len.toFixed(1)}s` : ""}</span>
                </button>
              );
            })}
            {plays && !shown.length && <div style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>No plays{label ? ` labeled ${label}` : ""}.</div>}
          </div>
        </>
      )}
    </div>
  );
}

export default function FilmBlockEditor({ block, onPatch }) {
  const [picking, setPicking] = useState(!block.playId);
  const [play, setPlay] = useState(null);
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

  const pick = (p, who, g) => {
    const tg = p.players?.[who.key] || {};
    onPatch({ playId: p.id, key: who.key, who: who.name, game: g?.name || "", in: null, out: null, fx: [], view: tg.wash?.keys?.length ? "wash" : "original" });
    setPicking(false);
  };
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
  const cut = (side) => {
    const s = now();
    if (!s) return;
    const v = r2(s.src);
    if (side === "in") { if (v >= item.out - 0.3) { say("The start has to be before the end."); return; } onPatch({ in: v }); }
    else { if (v <= item.in + 0.3) { say("The end has to be after the start."); return; } onPatch({ out: v }); }
  };
  const addHisMark = () => {
    const sp = tag?.spot;
    if (!sp) return;
    setFx([...fx, { id: fid(), kind: "circle", style: sp.kind === "arrow" ? "fmarrow" : "fmcircle", at: r2(item.in), until: r2(Math.max(item.in + 0.3, Number(sp.t) || item.in)), x: sp.x, y: sp.y, r: sp.size || 0.06, color: GOLD }]);
    if (block.view === "wash") say("His mark is placed on the full frame — check it lines up with the washed view.");
  };

  if (picking || !block.playId) return <PlayPicker onPick={pick} onCancel={block.playId ? () => setPicking(false) : null} />;

  const fmt = (t) => `${t.toFixed(1)}s`;
  const rel = (at) => `${(at - item.in).toFixed(1)}s`;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ fontWeight: 900, fontSize: 13 }}>{block.who || "Play"}</span>
        <span style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>{block.game}</span>
        {tag?.label && <span style={{ fontSize: 11, fontWeight: 900, color: "#fff", background: LABEL_COLORS[tag.label], borderRadius: 4, padding: "1px 6px" }}>{tag.label}</span>}
        <span style={{ flex: 1 }} />
        <button type="button" style={mini} onClick={() => setPicking(true)}>Change play</button>
      </div>

      <div style={{ maxWidth: 760 }}>
        <FilmClip block={block} play={play} editor={{ apiRef, draftRef, onTick: (t, len, playing) => setTick({ t, len, playing }), onPointer, cursor: tool ? "crosshair" : "pointer" }} />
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
        {tag?.spot && <button type="button" style={mini} onClick={addHisMark}>His Film Manager mark</button>}
        <span style={{ flex: 1 }} />
        {tag?.wash?.keys?.length > 0 && ["original", "wash"].map((v) => <button key={v} type="button" style={on((block.view || "original") === v)} onClick={() => onPatch({ view: v })}>{v === "wash" ? "Washed" : "Original"}</button>)}
      </div>
      {tool && <div style={{ fontSize: 12, fontWeight: 800, color: "#9a5d00" }}>{tool === "circle" ? "Scrub to the moment the circle should go away, then click on him." : "Scrub to the moment, then drag on the film to draw."}</div>}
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
      <input style={input} value={block.caption || ""} onChange={(e) => onPatch({ caption: e.target.value })} placeholder="Caption under the clip (optional)" />
    </div>
  );
}
