// src/components/motion/PositionEditor.jsx
//
// Admin → Motion Lab → Animations (rebuilt 2026-12-16, user: "the library should list generic and position by
// position movements that are being used in the sim … under each, it shows film reference clips based on the tag
// … when i view library, it should show me what animations are active in the sim").
//
// Per position (or Generic) it lists what the 3D sim plays (src/sim/anim/simAnims.js):
//   Before the snap      his hand-set stance (editable here: sliders)
//   Running body         the motion-capture clips (Mixamo, mocap.js) the sim blends for every free-moving state
//   Built in code        layers made every frame from the sim (the QB's dropback / throw, the mesh, hands)
//   Nothing of its own   sim states that have no animation yet — they use the running body
// Under each: FILM REFERENCES — tagged game clips showing that movement (this position's first, then other
// positions', then anything on request). Film is never played in the sim; it's what a change is based on. Pick a
// reference, find the moment, "Copy ref" (its id + timestamp) and send it: "change Backpedal to look like REF …".
// Saved on this PC only (stances: library/motion-animations.json via scripts/motion-lab/api.cjs).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { drawScene } from "../../utils/motion/scene";
import { LOS_X } from "../../sim/anim/animator";
import { fixHead, stancePoseFromSpec, breathe, STANCE_DEFAULTS } from "../../sim/anim/procedural";
import { fmtNum, filmWhere } from "../../sim/anim/library";
import { GAIT, CODE, gapsOf, unusedMixamo, refsFor } from "../../sim/anim/simAnims";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const btn = (primary) => ({ border: `1px solid ${primary ? BLUE : "#334058"}`, background: primary ? BLUE : "#1b2538", color: primary ? "#fff" : "#e8edf5", borderRadius: 8, padding: "6px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer" });
const mini = { ...btn(false), padding: "2px 8px", fontSize: 11 };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#9fb0c8" };
const panel = { display: "grid", gap: 8, padding: 12, border: "1px solid #263247", borderRadius: 10, background: "#141c2b", minWidth: 0 };
const chip = (on, color = BLUE) => ({ border: `1px solid ${on ? color : "#334058"}`, background: on ? color : "#1b2538", color: on ? "#fff" : "#e8edf5", borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" });
const input = { background: "#0f1726", color: "#e8edf5", border: "1px solid #334058", borderRadius: 6, padding: "5px 8px", fontSize: 13, minWidth: 0 };
const mono = { fontFamily: "ui-monospace, Consolas, monospace" };
const DEFENSE = new Set(["DL", "EDGE", "LB", "DB"]);
const NUM = { QB: 12, RB: 23, WR: 1, TE: 84, OT: 72, OG: 64, C: 55, DL: 94, EDGE: 91, LB: 52, DB: 24, Generic: 0 };
const POSITIONS = ["Generic", "QB", "RB", "WR", "TE", "OT", "OG", "C", "DL", "EDGE", "LB", "DB"];
const RATES = [0.25, 0.5, 1];
const VIEWS = { side: { label: "Side", yaw: -90, pitch: 12, dist: 7 }, front: { label: "Front", yaw: 0, pitch: 10, dist: 6 }, behind: { label: "Behind", yaw: 180, pitch: 12, dist: 6 }, high: { label: "High", yaw: -60, pitch: 45, dist: 9 } };
const KIND = {
  stance: { label: "Stance", color: "#c9861a" },
  mocap: { label: "Motion capture", color: "#2f9e5a" },
  code: { label: "Built in code", color: "#3a7bd5" },
  gap: { label: "Uses the running body", color: "#8a3030" },
  unused: { label: "Not used yet", color: "#6f819c" },
};

const api = async (url, opts) => { const r = await fetch(url, opts); const j = await r.json().catch(() => null); if (!r.ok || !j) throw new Error((j && j.error) || `HTTP ${r.status}`); return j; };
const post = (body) => api("/api/motion/animations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const clipDur = (c) => (c.n - 1) / c.fps;
const shortGame = (g) => String(g || "").replace(/^\d+w\d+p?_/, "");

// an item's reference code — what to call it when asking for a change
const codeOf = (pos, it) => `${it.kind === "mocap" || it.kind === "unused" ? "GEN" : pos}·${it.key}`;

export default function PositionEditor({ onOpenTag }) {
  const [clipsDoc, setClipsDoc] = useState(null);
  const [mocapDoc, setMocapDoc] = useState(null);
  const [doc, setDoc] = useState(null);
  const [err, setErr] = useState(null);
  const [pos, setPos] = useState("Generic");
  const [selKey, setSelKey] = useState(null);
  const [saving, setSaving] = useState("");
  const pending = useRef({});
  const timer = useRef(null);

  useEffect(() => {
    let dead = false;
    Promise.all([api("/api/motion/clips"), api("/api/motion/mocap").catch(() => ({ clips: [] })), api("/api/motion/animations").catch(() => ({ anims: [] }))])
      .then(([c, m, a]) => { if (dead) return; setClipsDoc(c); setMocapDoc(m); setDoc(a); })
      .catch((e) => setErr(e.message));
    return () => { dead = true; };
  }, []);

  // stance edits: shown at once, saved half a second after the last change
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const all = pending.current; pending.current = {};
    const nums = Object.keys(all); if (!nums.length) return;
    setSaving("Saving…");
    try { for (const n of nums) await post({ op: "update", num: +n, patch: all[n] }); setSaving("Saved"); } catch (e) { setSaving(`NOT saved: ${e.message}`); }
  }, []);
  useEffect(() => () => { flush(); }, [flush]);
  const patch = useCallback((n, p) => {
    setDoc((d) => ({ ...d, anims: d.anims.map((a) => (a.num === n ? { ...a, ...p } : a)) }));
    pending.current[n] = { ...pending.current[n], ...p };
    clearTimeout(timer.current); timer.current = setTimeout(flush, 500);
  }, [flush]);

  const mocapBy = useMemo(() => new Map(((mocapDoc && mocapDoc.clips) || []).map((c) => [c.name, c])), [mocapDoc]);
  const clips = useMemo(() => (clipsDoc && clipsDoc.clips) || [], [clipsDoc]);

  // what this position's 3D players are animated with
  const items = useMemo(() => {
    if (!doc) return [];
    const out = [];
    if (pos !== "Generic") {
      const st = (doc.anims || []).filter((a) => a.pos === pos && a.cat === "stance" && a.source && a.source.type === "stance" && a.use3d && a.status !== "retired")
        .sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0) || a.num - b.num)[0];
      out.push({ kind: "stance", key: "stance", label: `${pos} stance`, role: st ? `Hand-set (${fmtNum(st.num)}) — held before the snap, breathing; blends into the run at the snap` : "The built-in stance — held before the snap", entry: st || null, refs: null, section: "Before the snap" });
    }
    GAIT.forEach((g) => out.push({ ...g, kind: "mocap", section: "Running body · motion capture" }));
    (CODE[pos] || []).forEach((c) => out.push({ ...c, kind: "code", section: "Built in code (over the running body)" }));
    if (pos !== "Generic") gapsOf(pos).forEach((g) => out.push({ ...g, kind: "gap", role: `The sim's "${g.state}" state has no animation of its own yet — he's drawn with the running body${CODE[pos] ? " (plus any hands above)" : ""}.`, section: "No animation of its own yet" }));
    if (pos === "Generic" && mocapDoc) unusedMixamo((mocapDoc.clips || []).map((c) => c.name)).forEach((n) => out.push({ kind: "unused", key: n.replace(/\s+/g, ""), label: n, clip: n, role: "Downloaded from Mixamo, not used by the sim yet", refs: [], section: "Mixamo clips not used yet" }));
    return out;
  }, [doc, pos, mocapDoc]);

  if (err) return <div style={{ ...panel, color: "#ffb3b3" }}>The animation library only loads with the site running locally (npm start). ({err})</div>;
  if (!doc || !clipsDoc || !mocapDoc) return <div style={{ color: "#9fb0c8" }}>Loading the library…</div>;

  const sel = items.find((x) => x.key === selKey) || null;
  const sections = [];
  items.forEach((it) => { let s = sections.find((x) => x.name === it.section); if (!s) sections.push((s = { name: it.section, list: [] })); s.list.push(it); });

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ ...panel, gap: 8 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {POSITIONS.map((k) => <button key={k} style={chip(pos === k, k === "Generic" ? "#7a5ab8" : BLUE)} onClick={() => { setPos(k); setSelKey(null); }}>{k}</button>)}
          <span style={{ marginLeft: "auto", fontSize: 12, color: saving.startsWith("NOT") ? "#ff8a8a" : "#9fb0c8" }}>{saving}</span>
        </div>
        <div style={{ fontSize: 12, color: "#9fb0c8" }}>
          What the 3D sim animates {pos === "Generic" ? "every position" : `a ${pos}`} with right now. Game film is only reference: open an animation, pick a film clip under it, find the moment and <b>Copy ref</b> — then ask for a change to that animation (or a new one) based on it.
          {!mocapBy.size && <span style={{ color: "#c9a227" }}> No Mixamo clips loaded (library/mixamo).</span>}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "340px minmax(0, 1fr)", gap: 12, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 8 }}>
          {sections.map((s) => (
            <div key={s.name} style={{ ...panel, padding: "8px 6px", gap: 2 }}>
              <div style={{ ...head, padding: "0 6px 4px" }}>{s.name}</div>
              {s.list.map((it) => {
                const r = it.refs ? refsFor(clips, it.refs, pos) : [];
                const mine = r.filter((x) => x.group === "pos").length;
                return (
                  <div key={it.key} onClick={() => setSelKey(it.key)} style={{ display: "flex", gap: 8, alignItems: "center", padding: "5px 6px", borderRadius: 6, cursor: "pointer", background: selKey === it.key ? "#1f3354" : "transparent", border: `1px solid ${selKey === it.key ? BLUE : "transparent"}` }}>
                    <span style={{ width: 8, height: 8, borderRadius: 4, background: KIND[it.kind].color, flex: "none" }} title={KIND[it.kind].label} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {it.label}{it.clip && it.kind === "mocap" && <span style={{ color: "#6f819c" }}> · {it.clip}</span>}
                    </span>
                    {it.refs && <span style={{ fontSize: 10, color: mine ? "#9fb0c8" : "#6f819c" }} title={`${pos === "Generic" ? "" : `${mine} ${pos} · `}${r.length} film references`}>{pos === "Generic" ? r.length : `${mine}/${r.length}`} ref</span>}
                  </div>
                );
              })}
            </div>
          ))}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11, color: "#9fb0c8", padding: "0 4px" }}>
            {Object.entries(KIND).map(([k, v]) => <span key={k} style={{ display: "flex", gap: 4, alignItems: "center" }}><span style={{ width: 8, height: 8, borderRadius: 4, background: v.color }} />{v.label}</span>)}
          </div>
        </div>

        <div style={{ minWidth: 0 }}>
          {sel ? <ItemView key={`${pos}|${sel.key}`} pos={pos} it={sel} clips={clips} mocapBy={mocapBy} doc={doc} patch={patch} onOpenTag={onOpenTag} />
            : <div style={{ ...panel, color: "#9fb0c8", fontSize: 13 }}>Pick an animation on the left to see it and its film references.</div>}
        </div>
      </div>
    </div>
  );
}

// One animation: what it is, how it looks, and its film references
function ItemView({ pos, it, clips, mocapBy, doc, patch, onOpenTag }) {
  const mc = it.clip ? mocapBy.get(it.clip) : null;
  const refs = useMemo(() => {
    const r = it.refs ? refsFor(clips, it.refs, pos) : [];
    const pin = it.pin && clips.find((c) => c.id === it.pin);
    return pin ? [{ clip: pin, group: pos === "Generic" || pin.pos === pos ? "pos" : "other", pinned: true }, ...r.filter((x) => x.clip.id !== pin.id)] : r;
  }, [clips, it, pos]);
  const [refId, setRefId] = useState(null);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const ref = refId ? clips.find((c) => c.id === refId) : null;
  const shownIds = new Set(refs.map((r) => r.clip.id));
  const rest = clips.filter((c) => !shownIds.has(c.id) && (!q || `${c.id} ${c.pos} ${c.action} ${c.note} ${c.game} ${c.play}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (a.pos === pos ? 0 : 1) - (b.pos === pos ? 0 : 1));
  const groups = [
    [pos === "Generic" ? "Film references" : `${pos} film`, refs.filter((r) => r.group === "pos").map((r) => r.clip)],
    [pos === "Generic" ? null : "Other positions", refs.filter((r) => r.group === "other").map((r) => r.clip)],
  ].filter(([n, l]) => n && l.length);
  if (pos === "Generic" && refs.length) groups.splice(0, groups.length, ["Film references", refs.map((r) => r.clip)]);

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={panel}>
        <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
          <b style={{ fontSize: 18 }}>{it.label}</b>
          <span style={{ fontSize: 11, fontWeight: 800, color: KIND[it.kind].color }}>{KIND[it.kind].label.toUpperCase()}</span>
          <span style={{ ...mono, fontSize: 12, color: GOLD, marginLeft: "auto" }} title="Use this name to point at it">{codeOf(pos, it)}</span>
        </div>
        <div style={{ fontSize: 13, color: "#c8d3e3" }}>{it.role}</div>
        {mc && (
          <div style={{ fontSize: 12, color: "#9fb0c8" }}>
            Mixamo "{mc.name}" · {mc.cyclic ? `loop, ${mc.cycleT}s a cycle, natural speed ${mc.natSpd} yd/s` : `${mc.dur}s${mc.turn ? `, turns ${Math.round(Math.abs(mc.turn) * 57.3)}°` : ""}`}
          </div>
        )}
      </div>

      {mc && <div style={panel}><ClipPlayer key={mc.name} clip={mc} defense={DEFENSE.has(pos)} number={NUM[pos]} loop={mc.cyclic} /></div>}
      {it.kind === "stance" && it.entry && <StanceEditor a={it.entry} doc={doc} patch={(p) => patch(it.entry.num, p)} />}
      {it.kind === "stance" && !it.entry && <div style={{ ...panel, fontSize: 12, color: "#9fb0c8" }}>No hand-set {pos} stance in the library — the built-in one plays.</div>}
      {(it.kind === "code" || it.kind === "gap") && <div style={{ ...panel, fontSize: 12, color: "#9fb0c8" }}>Nothing to play here on its own — see it in Football Sim → 3D (or the Animation Tester).</div>}

      {it.refs && (
        <div style={panel}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={head}>Film references</span>
            <span style={{ fontSize: 11, color: "#6f819c" }}>tagged game clips showing this movement — reference only, never played in the sim</span>
          </div>
          {!groups.length && <div style={{ fontSize: 12, color: "#9fb0c8" }}>No tags of this yet.</div>}
          {groups.map(([name, list]) => (
            <div key={name} style={{ display: "grid", gap: 3 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#9fb0c8" }}>{name} · {list.length}</div>
              {list.map((c) => <RefRow key={c.id} c={c} on={refId === c.id} onClick={() => setRefId(refId === c.id ? null : c.id)} />)}
            </div>
          ))}
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <button style={chip(all)} onClick={() => setAll((x) => !x)}>{all ? "Hide" : "Show"} every other clip ({clips.length - shownIds.size})</button>
            {all && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search id / action / note / play" style={{ ...input, width: 240 }} />}
          </div>
          {all && (
            <div style={{ display: "grid", gap: 3, maxHeight: 320, overflow: "auto" }}>
              {rest.map((c) => <RefRow key={c.id} c={c} on={refId === c.id} onClick={() => setRefId(refId === c.id ? null : c.id)} />)}
            </div>
          )}
        </div>
      )}
      {ref && (
        <div style={{ ...panel, borderColor: "#5a4a1f" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
            <span style={head}>Reference</span>
            <span style={{ ...mono, color: GOLD }}>{ref.id}</span>
            <b>{ref.pos} · {ref.action}</b>
            <span style={{ color: "#9fb0c8" }}>{filmWhere(ref)}{ref.who && ref.who.name ? ` · ${ref.who.name}` : ""}{ref.grade ? ` · ${ref.grade}` : ""}</span>
            <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
              {onOpenTag && <button style={mini} onClick={() => onOpenTag(ref)}>Open in film viewer</button>}
              <button style={mini} onClick={() => setRefId(null)}>Close</button>
            </span>
          </div>
          {ref.note && <div style={{ fontSize: 12, fontStyle: "italic" }}>Tag note: "{ref.note}"</div>}
          <ClipPlayer key={ref.id} clip={ref} defense={DEFENSE.has(ref.pos)} number={NUM[ref.pos] || 0} refFor={codeOf(pos, it)} />
        </div>
      )}
    </div>
  );
}

function RefRow({ c, on, onClick }) {
  return (
    <div onClick={onClick} style={{ display: "grid", gap: 1, padding: "5px 8px", borderRadius: 6, cursor: "pointer", background: on ? "#1f3354" : "#0f1726", border: `1px solid ${on ? BLUE : "#263247"}` }}>
      <div style={{ display: "flex", gap: 8, fontSize: 12, flexWrap: "wrap", alignItems: "baseline" }}>
        <span style={{ ...mono, color: GOLD, fontSize: 11 }}>{c.id}</span>
        <b>{c.pos} · {c.action}</b>
        <span style={{ color: "#9fb0c8" }}>{shortGame(c.game)} · play {c.play} · {c.keptSec}s</span>
        {c.grade && <span style={{ color: "#9fb0c8" }}>{c.grade}</span>}
      </div>
      {c.note && <div style={{ fontSize: 11, fontStyle: "italic", color: "#c8d3e3" }}>"{c.note}"</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------------------- mannequin view
function Mannequin({ pose, view, setView, defense, number, overlay, height = 380 }) {
  const canvasRef = useRef(null);
  const dragRef = useRef(null);
  useEffect(() => {
    const cv = canvasRef.current; if (!cv || !pose) return;
    const w = cv.clientWidth, h = cv.clientHeight, dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const ctx = cv.getContext("2d"); if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = defense ? { body: "#dfe7f5", trim: BLUE, skin: "#c9a27e", number: BLUE } : { body: GOLD, trim: "#7a4a00", skin: "#c9a27e", number: "#ffffff" };
    drawScene(ctx, w, h, { ...view, target: [pose.root[0], pose.root[1], 0.9] }, {
      players: [{ p: { id: 0, joints: [pose.J], ground: [pose.root], flag: [null], pos: "", number }, idx: 0, colors, selected: false }],
      los: LOS_X,
    });
  }, [pose, view, defense, number]);
  useEffect(() => {
    const el = canvasRef.current; if (!el) return undefined;
    const onWheel = (e) => { e.preventDefault(); setView((v) => ({ ...v, dist: Math.max(2.5, Math.min(30, v.dist * (e.deltaY > 0 ? 1.1 : 0.9))) })); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setView]);
  return (
    <div style={{ position: "relative", height, borderRadius: 10, overflow: "hidden", border: "1px solid #263247", userSelect: "none" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", cursor: "grab" }}
        onMouseDown={(e) => { dragRef.current = { x: e.clientX, y: e.clientY, v: view }; }}
        onMouseMove={(e) => { const d = dragRef.current; if (!d) return; setView({ ...d.v, yaw: d.v.yaw - (e.clientX - d.x) * 0.4, pitch: Math.max(2, Math.min(85, d.v.pitch + (e.clientY - d.y) * 0.3)) }); }}
        onMouseUp={() => { dragRef.current = null; }} onMouseLeave={() => { dragRef.current = null; }} />
      {overlay && <div style={{ position: "absolute", left: 10, top: 8, fontSize: 12, background: "rgba(11,18,32,0.7)", padding: "3px 8px", borderRadius: 6 }}>{overlay}</div>}
    </div>
  );
}
const ViewChips = ({ setView }) => Object.entries(VIEWS).map(([k, v]) => <button key={k} style={chip(false)} onClick={() => setView({ ...v })}>{v.label}</button>);

// Plays one clip on a mannequin (team forward = +x). Film references: the readout is the time into the clip and
// from the snap, and "Copy ref" copies "<id> @ <time>" to point at that moment. Mocap loops play in place.
const MIR = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15];
function ClipPlayer({ clip, defense, number, loop = false, refFor = null }) {
  const dur = clipDur(clip);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [rate, setRate] = useState(loop ? 1 : 0.5);
  const [flip, setFlip] = useState(false);
  const [view, setView] = useState({ ...VIEWS.side });
  const [copied, setCopied] = useState("");
  const snapT = clip.snapIdx != null ? clip.snapIdx / clip.fps : null;

  useEffect(() => {
    if (!playing) return undefined;
    let raf, last = performance.now();
    const tick = (now) => {
      const d = Math.max(0, (now - last) / 1000) * rate; last = now;
      setT((x) => { const n = (x >= dur ? 0 : x) + d; if (n >= dur) { if (loop) return n % dur; setPlaying(false); return dur; } return n; });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, rate, dur, loop]);

  const pose = useMemo(() => {
    const f = Math.max(0, Math.min(clip.n - 1, t * clip.fps));
    const i = Math.floor(f), k = Math.min(clip.n - 1, i + 1), u = f - i;
    const sgn = flip ? -1 : 1;
    const lerp = (a, b) => a + (b - a) * u;
    const p = loop ? [0, 0] : [lerp(clip.path[i][0], clip.path[k][0]) - clip.path[0][0], lerp(clip.path[i][1], clip.path[k][1]) - clip.path[0][1]];
    const root = [LOS_X + p[0], 26.67 + sgn * p[1]];
    const J = (flip ? MIR : MIR.map((_, n) => n)).map((m) => {
      const a = clip.j[i][m], b = clip.j[k][m];
      return [root[0] + lerp(a[0], b[0]), root[1] + sgn * lerp(a[1], b[1]), lerp(a[2], b[2])];
    });
    return { J: fixHead(J), root };
  }, [clip, t, flip, loop]);

  const fromSnap = snapT != null ? `${t < snapT ? "" : "+"}${(t - snapT).toFixed(2)} s from the snap` : null;
  const label = `${t.toFixed(2)} s${fromSnap ? ` · ${fromSnap}` : ""}`;
  const stamp = `${clip.id} @ ${t.toFixed(2)}s${snapT != null ? ` (snap ${t < snapT ? "" : "+"}${(t - snapT).toFixed(2)}s)` : ""}`;
  const copy = () => {
    const text = `${stamp} — ${clip.pos} ${clip.action}${refFor ? ` → for ${refFor}` : ""}`;
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => setCopied("Copied"), () => setCopied(text));
    setTimeout(() => setCopied(""), 2500);
  };
  const pct = (x) => `${(x / dur) * 100}%`;
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <Mannequin pose={pose} view={view} setView={setView} defense={defense} number={number} overlay={label} />
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button style={btn(true)} onClick={() => { if (t >= dur) setT(0); setPlaying((x) => !x); }}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
        <button style={mini} onClick={() => { setPlaying(false); setT(0); }}>⏮ Start</button>
        <button style={mini} onClick={() => { setPlaying(false); setT((x) => Math.max(0, x - 1 / clip.fps)); }}>◀ frame</button>
        <button style={mini} onClick={() => { setPlaying(false); setT((x) => Math.min(dur, x + 1 / clip.fps)); }}>frame ▶</button>
        {snapT != null && <button style={mini} onClick={() => { setPlaying(false); setT(snapT); }}>Snap</button>}
        {RATES.map((r) => <button key={r} style={chip(rate === r)} onClick={() => setRate(r)}>{r}x</button>)}
        <span style={{ width: 8 }} />
        <ViewChips setView={setView} />
        <button style={chip(flip)} onClick={() => setFlip((x) => !x)}>Mirror</button>
      </div>
      <div style={{ position: "relative", paddingTop: 4 }}>
        <input type="range" min={0} max={Math.round(dur * 100)} value={Math.round(t * 100)} onChange={(e) => { setPlaying(false); setT(+e.target.value / 100); }} style={{ width: "100%" }} />
        {snapT != null && <span style={{ position: "absolute", left: pct(snapT), top: 24, fontSize: 10, color: GOLD, transform: "translateX(-50%)" }}>snap</span>}
      </div>
      {clip.id && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12, paddingTop: 6 }}>
          <span style={head}>Point at this moment</span>
          <span style={{ ...mono, color: GOLD }}>{stamp}</span>
          <button style={btn(true)} onClick={copy}>Copy ref</button>
          {copied && <span style={{ color: "#9fb0c8", ...mono, fontSize: 11 }}>{copied}</span>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------- stances
// Spec (yd, team frame, man lined up LEFT of the ball): l = his outside, r = his inside (lateral of r is
// negative). The sliders show inside widths as positive.
const LEG = 0.47 + 0.45, ARM = 0.34 + 0.33;
const SLIDERS = [
  ["Hips", [["Forward / back", ["hip", 0], -0.4, 0.4], ["Height", ["hip", 1], 0.45, 1.05]]],
  ["Shoulders", [["Lean forward", ["sho", 0], -0.2, 0.8], ["Height", ["sho", 1], 0.55, 1.55]]],
  ["Outside foot", [["Forward / back", ["feet", "l", 0], -0.8, 0.5], ["Width", ["feet", "l", 1], 0, 0.75]]],
  ["Inside foot", [["Forward / back", ["feet", "r", 0], -0.8, 0.5], ["Width", ["feet", "r", 1], 0, 0.75, -1]]],
  ["Outside hand", [["Forward", ["hands", "l", 0], -0.3, 0.95], ["Out", ["hands", "l", 1], -0.2, 0.7], ["Height", ["hands", "l", 2], 0, 1.7]]],
  ["Inside hand", [["Forward", ["hands", "r", 0], -0.3, 0.95], ["Out", ["hands", "r", 1], -0.2, 0.7, -1], ["Height", ["hands", "r", 2], 0, 1.7]]],
];
const getIn = (o, path) => path.reduce((x, k) => x[k], o);
function setIn(o, path, v) {
  const c = JSON.parse(JSON.stringify(o));
  let x = c; path.slice(0, -1).forEach((k) => { x = x[k]; });
  x[path[path.length - 1]] = v;
  return c;
}
function StanceEditor({ a, doc, patch }) {
  const spec = a.source.spec;
  const [view, setView] = useState({ ...VIEWS.side, dist: 5 });
  const [other, setOther] = useState(false);
  const [breath, setBreath] = useState(true);
  const [clock, setClock] = useState(0);
  useEffect(() => {
    if (!breath) return undefined;
    let raf; const t0 = performance.now();
    const tick = (now) => { setClock((now - t0) / 1000); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [breath]);
  const pose = useMemo(() => {
    const root = [LOS_X, 26.67];
    const J = stancePoseFromSpec(spec, root, [1, 0], other ? -1 : 1);
    return { J: breath ? breathe(J, clock, 734251) : J, root };
  }, [spec, other, breath, clock]);
  const setSpec = (next) => patch({ source: { type: "stance", spec: next } });
  // can the knees / elbows reach? (hips ±0.12 yd, shoulders ±0.21 yd to the side)
  const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const warn = [];
  if (d([spec.hip[0], 0.12, spec.hip[1]], [spec.feet.l[0], spec.feet.l[1], 0.08]) > LEG) warn.push("outside leg");
  if (d([spec.hip[0], -0.12, spec.hip[1]], [spec.feet.r[0], spec.feet.r[1], 0.08]) > LEG) warn.push("inside leg");
  if (d([spec.sho[0], 0.21, spec.sho[1]], spec.hands.l) > ARM) warn.push("outside arm");
  if (d([spec.sho[0], -0.21, spec.sho[1]], spec.hands.r) > ARM) warn.push("inside arm");
  const others = doc.anims.filter((x) => x.num !== a.num && x.source && x.source.type === "stance");
  return (
    <div style={panel}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 300px", gap: 12, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 6 }}>
          <Mannequin pose={pose} view={view} setView={setView} defense={DEFENSE.has(a.pos)} number={NUM[a.pos]} overlay={other ? "Lined up right of the ball" : "Lined up left of the ball"} height={420} />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <ViewChips setView={setView} />
            <button style={chip(other)} onClick={() => setOther((x) => !x)}>Other side of the ball</button>
            <button style={chip(breath)} onClick={() => setBreath((x) => !x)}>Breathing</button>
          </div>
          {warn.length > 0 && <div style={{ fontSize: 12, color: "#ff8a8a" }}>Can't reach with the {warn.join(", ")} — it's held straight and stops short. Bring it closer.</div>}
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
            {STANCE_DEFAULTS[a.pos] && <button style={mini} onClick={() => setSpec(JSON.parse(JSON.stringify(STANCE_DEFAULTS[a.pos])))}>Reset to the built-in {a.pos} stance</button>}
            {others.length > 0 && (
              <select value="" onChange={(e) => { const o = others.find((x) => x.num === +e.target.value); if (o) setSpec(JSON.parse(JSON.stringify(o.source.spec))); }} style={input}>
                <option value="">Copy another stance…</option>
                {others.map((o) => <option key={o.num} value={o.num}>{fmtNum(o.num)} {o.pos} · {o.name}</option>)}
              </select>
            )}
          </div>
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          {SLIDERS.map(([group, rows]) => (
            <div key={group} style={{ display: "grid", gap: 2 }}>
              <span style={head}>{group}</span>
              {rows.map(([label, path, lo, hi, sign = 1]) => {
                const v = getIn(spec, path) * sign;
                return (
                  <label key={label} style={{ display: "grid", gridTemplateColumns: "92px 1fr 44px", gap: 6, alignItems: "center", fontSize: 11 }}>
                    <span style={{ color: "#9fb0c8" }}>{label}</span>
                    <input type="range" min={lo} max={hi} step={0.01} value={v} onChange={(e) => setSpec(setIn(spec, path, +(+e.target.value * sign).toFixed(3)))} />
                    <span style={{ textAlign: "right", fontFamily: "ui-monospace, Consolas, monospace" }}>{Math.round(v * 36)}"</span>
                  </label>
                );
              })}
            </div>
          ))}
          <div style={{ fontSize: 11, color: "#6f819c" }}>Inches, measured from the spot between his feet; heights from the ground. Knees and elbows are solved so the bones stay the right length.</div>
        </div>
      </div>
    </div>
  );
}
