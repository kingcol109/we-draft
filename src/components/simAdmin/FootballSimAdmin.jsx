// src/components/simAdmin/FootballSimAdmin.jsx
//
// Admin → Football Sim (user, 2026-12-15): everything about the sim (src/sim) in one place.
//
//   Playbook       one play at a time (offense: a play; defense: a coverage call). Switch it between its
//                  formations (fronts on defense); add / remove formations for it. Every player has the AI's
//                  notes (src/sim/aiMap.js, built from the playbook) and the admin's own notes, kept apart.
//                  Admin notes are instructions for later AI changes: for the whole play, or only out of
//                  one formation. The admin can also make plays of their own (notes only until built).
//   General rules  the shared techniques (zone step, deep half, …) with the admin's notes on each.
//   My notes       every note in one list, open / done, copyable as text.
//   Motion Lab     the film → motion viewer (components/motion/MotionLab.jsx).
//   3D             the 3D proof of concept: the sim's rep with tagged clips on every player (Sim3D.jsx, src/sim/anim).
//
// The admin's notes are saved to sim-notes/notes.json on this PC through scripts/sim-notes/api.cjs, which only
// runs under `npm start` (src/setupProxy.js). On the live site the notes are read-only / unavailable.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  RULES, RULE_GROUPS, RULE_BY_ID, offensePlays, defenseCalls, offenseMap, defenseMap, formationLabel, frontLabel,
  FORMATIONS, FRONTS, OFFENSE_IDS, DEFENSE_DEFAULT_IDS,
} from "../../sim/aiMap";

const MotionLab = lazy(() => import("../motion/MotionLab"));
const Sim3D = lazy(() => import("./Sim3D"));

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const btn = (primary) => ({ border: `1px solid ${primary ? BLUE : "#334058"}`, background: primary ? BLUE : "#1b2538", color: primary ? "#fff" : "#e8edf5", borderRadius: 8, padding: "6px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer" });
const mini = { ...btn(false), padding: "2px 8px", fontSize: 11 };
const input = { minWidth: 0, border: "1px solid #334058", borderRadius: 8, padding: "6px 9px", fontSize: 13, boxSizing: "border-box", background: "#0f1726", color: "#e8edf5", colorScheme: "dark", fontFamily: "inherit" };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#9fb0c8" };
const panel = { display: "grid", gap: 10, padding: 14, border: "1px solid #263247", borderRadius: 10, background: "#141c2b", minWidth: 0, color: "#e8edf5" };
const chip = (on, color = BLUE) => ({ border: `1px solid ${on ? color : "#334058"}`, background: on ? color : "#1b2538", color: on ? "#fff" : "#e8edf5", borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" });
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const PLAY_TYPE_ORDER = ["run", "pass"];

// ---------------------------------------------------------------- notes store
function useNotes() {
  const [doc, setDoc] = useState(null);
  const [status, setStatus] = useState("loading…");
  const [local, setLocal] = useState(true);
  useEffect(() => {
    fetch("/api/sim-notes").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))).then((j) => {
      if (!j || typeof j.notes !== "object") throw new Error("no notes API");
      setDoc({ notes: {}, formations: {}, plays: [], ...j }); setStatus("");
    }).catch(() => { setLocal(false); setDoc({ notes: {}, formations: {}, plays: [] }); setStatus(""); });
  }, []);
  const save = useCallback((next) => {
    setDoc(next);
    if (!local) return;
    setStatus("saving…");
    fetch("/api/sim-notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) })
      .then((r) => r.json()).then((j) => setStatus(j.error ? `NOT saved: ${j.error}` : `saved ${new Date(j.saved).toLocaleTimeString()}`))
      .catch((e) => setStatus(`NOT saved: ${e.message}`));
  }, [local]);
  return { doc, save, status, local };
}

const addNote = (doc, key, text) => ({ ...doc, notes: { ...doc.notes, [key]: [...(doc.notes[key] || []), { id: newId(), text, status: "open", at: new Date().toISOString() }] } });
const patchNote = (doc, key, id, patch) => ({ ...doc, notes: { ...doc.notes, [key]: (doc.notes[key] || []).map((n) => (n.id === id ? { ...n, ...patch } : n)) } });
const dropNote = (doc, key, id) => ({ ...doc, notes: { ...doc.notes, [key]: (doc.notes[key] || []).filter((n) => n.id !== id) } });

// A readable name for a note key.
function keyLabel(key, doc) {
  const [kind, a, b, c] = key.split("|");
  if (kind === "R") return `Rule · ${(RULE_BY_ID[a] || {}).title || a}`;
  const who = c === "_play" ? "whole play" : c;
  if (kind === "C") {
    const p = (doc.plays || []).find((q) => q.id === a);
    return `My play · ${p ? p.name : a}${b && b !== "*" ? ` · only ${b}` : ""} · ${who}`;
  }
  const play = kind === "O" ? (offensePlays().find((p) => p.key === a) || {}).label || a : (defenseCalls().find((p) => p.key === a) || {}).label || a;
  const form = b === "*" ? "every formation" : `only ${kind === "O" ? formationLabel(b) : frontLabel(b)}`;
  return `${kind === "O" ? "Offense" : "Defense"} · ${play} · ${form} · ${who}`;
}

// ---------------------------------------------------------------- small pieces
function NoteList({ list, onPatch, onDrop, tag }) {
  if (!list || !list.length) return null;
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {list.map((n) => (
        <div key={n.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "6px 8px", borderRadius: 8, background: n.status === "done" ? "#16231b" : "#2a2410", border: `1px solid ${n.status === "done" ? "#2f5a3c" : "#6b5418"}` }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 13, whiteSpace: "pre-wrap", opacity: n.status === "done" ? 0.6 : 1, textDecoration: n.status === "done" ? "line-through" : "none" }}>
            {tag && <span style={{ fontSize: 10, fontWeight: 900, color: GOLD, marginRight: 6, textTransform: "uppercase" }}>{tag}</span>}
            {n.text}
          </div>
          <button style={mini} title={n.status === "done" ? "Mark open again" : "Mark done (built into the AI)"} onClick={() => onPatch(n.id, n.status === "done" ? { status: "open", doneAt: null } : { status: "done", doneAt: new Date().toISOString() })}>{n.status === "done" ? "↺ open" : "✓ done"}</button>
          <button style={mini} title="Delete" onClick={() => { if (window.confirm("Delete this note?")) onDrop(n.id); }}>✕</button>
        </div>
      ))}
    </div>
  );
}

function AddNote({ onAdd, scopes, disabled, placeholder = "Your note: what should change about how he plays this…" }) {
  const [text, setText] = useState("");
  const [scope, setScope] = useState(scopes ? scopes[0].value : null);
  useEffect(() => { if (scopes && !scopes.some((s) => s.value === scope)) setScope(scopes[0].value); }, [scopes, scope]);
  const add = () => { const t = text.trim(); if (!t) return; onAdd(t, scope); setText(""); };
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <textarea style={{ ...input, minHeight: 54, resize: "vertical" }} value={text} disabled={disabled} placeholder={disabled ? "Notes save only when the site runs locally (npm start)." : placeholder}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) add(); }} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {scopes && scopes.length > 1 && (
          <select style={input} value={scope} onChange={(e) => setScope(e.target.value)}>
            {scopes.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        )}
        <button style={btn(true)} disabled={disabled || !text.trim()} onClick={add}>Add note</button>
        <span style={{ fontSize: 11, color: "#7f8da3" }}>Ctrl+Enter adds</span>
      </div>
    </div>
  );
}

function RuleChip({ id, open, onToggle }) {
  const r = RULE_BY_ID[id];
  if (!r) return null;
  return <button style={chip(open, "#3c5a85")} onClick={onToggle}>{r.title}</button>;
}

// Play art: a top-down sketch of the play — every player's job drawn out
// (routes, blocks, run paths, drops, rush lanes, zones, man matchups). The
// ground around the ball is stretched sideways so the line isn't crowded.
const ART_STYLE = {
  route: { stroke: "#ffd54a", w: 2.2 },
  block: { stroke: "#ffffff", w: 2.2 },
  run: { stroke: "#ff7a59", w: 2.6 },
  drop: { stroke: "#9fd3ff", w: 2, dash: "5 4" },
  fake: { stroke: "#c3ccd8", w: 1.6, dash: "3 4" },
  rush: { stroke: "#ff5b5b", w: 2.2 },
  zone: { stroke: "#7fc8ff", w: 1.6, dash: "5 4" },
  man: { stroke: "#ff9ad5", w: 1.6, dash: "5 4" },
  pre: { stroke: "#ffffff", w: 1.4, dash: "1 4" },
};
const LEGEND = {
  O: [["route", "Route"], ["block", "Block (T = contact)"], ["run", "Ball carrier path"], ["drop", "QB drop / boot"], ["fake", "Fake / option"]],
  D: [["rush", "Rush"], ["zone", "Zone drop"], ["man", "Man (to his receiver)"], ["pre", "Pre-snap move"]],
};
const WIDE_K = 2.3; // stretch inside ±WIDE_IN yards of the ball
const WIDE_IN = 6;
const gx = (x) => { const a = Math.abs(x); return Math.sign(x) * (a <= WIDE_IN ? a * WIDE_K : WIDE_IN * WIDE_K + (a - WIDE_IN)); };
const DEEP_K = 1.8; // and deeper within ±DEEP_IN yards of the line, so backfield / line play reads
const DEEP_IN = 5;
const gy = (y) => { const a = Math.abs(y); return Math.sign(y) * (a <= DEEP_IN ? a * DEEP_K : DEEP_IN * DEEP_K + (a - DEEP_IN)); };

function FieldSketch({ players, ghosts, side, selected, onPick }) {
  const S = 11; // px per stretched yard across
  const SY = 9; // px per stretched yard deep
  const top = side === "D" ? 25 : 25;
  const bottom = -10.5;
  const half = gx(160 / 6);
  const W = half * 2 * S;
  const H = (gy(top) - gy(bottom)) * SY;
  const X = (x) => W / 2 + gx(x) * S;
  const Y = (y) => (gy(top) - gy(y)) * SY;
  const P = (pt) => `${X(pt[0]).toFixed(1)},${Y(pt[1]).toFixed(1)}`;
  const fade = (id) => (selected && selected !== id ? 0.18 : 1);
  const ends = (a, st) => {
    const n = a.pts.length;
    if (n < 2 || !a.end) return null;
    const [x1, y1] = [X(a.pts[n - 1][0]), Y(a.pts[n - 1][1])];
    const [x0, y0] = [X(a.pts[n - 2][0]), Y(a.pts[n - 2][1])];
    const ang = Math.atan2(y1 - y0, x1 - x0);
    if (a.end === "tee") {
      const px = Math.cos(ang + Math.PI / 2) * 6, py = Math.sin(ang + Math.PI / 2) * 6;
      return <line x1={x1 - px} y1={y1 - py} x2={x1 + px} y2={y1 + py} stroke={st.stroke} strokeWidth={st.w + 0.6} />;
    }
    if (a.end === "dot") return <circle cx={x1} cy={y1} r={3.2} fill={st.stroke} />;
    if (a.end === "ring") return <circle cx={x1} cy={y1} r={6} fill="none" stroke={st.stroke} strokeWidth={1.6} />;
    const L = 8;
    const p1 = [x1 - L * Math.cos(ang - 0.45), y1 - L * Math.sin(ang - 0.45)];
    const p2 = [x1 - L * Math.cos(ang + 0.45), y1 - L * Math.sin(ang + 0.45)];
    return <polygon points={`${x1},${y1} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]}`} fill={st.stroke} />;
  };
  const yardLines = [];
  for (let d = -10; d <= top; d += 5) if (d !== 0) yardLines.push(d);
  const order = [...players].sort((a, b) => (a.id === selected) - (b.id === selected)); // selected drawn last
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", maxWidth: 980, background: "#0d3b1e", borderRadius: 8 }}>
        <rect x={0} y={0} width={W} height={H} fill="#0d3b1e" />
        {yardLines.map((d) => <line key={d} x1={0} x2={W} y1={Y(d)} y2={Y(d)} stroke="#ffffff14" />)}
        {yardLines.filter((d) => d > 0).map((d) => <text key={`t${d}`} x={6} y={Y(d) - 3} fontSize={10} fill="#ffffff40">{d}</text>)}
        {[-1, 1].map((sd) => <line key={sd} x1={X(sd * 6.15)} x2={X(sd * 6.15)} y1={0} y2={H} stroke="#ffffff22" strokeDasharray="4 6" />)}
        <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} stroke="#9fd3ff" strokeWidth={1.5} />
        {/* zones under everything */}
        {order.map((p) => (p.art || []).filter((a) => a.kind === "zone").map((a, i) => (
          <ellipse key={`${p.id}z${i}`} cx={X(a.x)} cy={Y(a.y)} rx={Math.abs(X(a.x + a.rx) - X(a.x - a.rx)) / 2} ry={Math.abs(Y(a.y + a.ry) - Y(a.y - a.ry)) / 2}
            fill={a.deep ? "#4aa3ff" : "#ffd54a"} fillOpacity={0.13 * fade(p.id)} stroke={a.deep ? "#4aa3ff" : "#ffd54a"} strokeOpacity={0.5 * fade(p.id)} strokeDasharray="3 4" />
        )))}
        {(ghosts || []).map((g) => (
          <g key={`g${g.id}`} opacity={0.45}>
            <circle cx={X(g.x)} cy={Y(g.y)} r={8} fill="#1f6fd1" stroke="#fff" strokeWidth={0.8} />
            <text x={X(g.x)} y={Y(g.y) + 3} textAnchor="middle" fontSize={7} fontWeight={900} fill="#fff">{g.id}</text>
          </g>
        ))}
        {order.map((p) => (p.art || []).filter((a) => a.kind === "path").map((a, i) => {
          const st = ART_STYLE[a.style] || ART_STYLE.route;
          return (
            <g key={`${p.id}a${i}`} opacity={fade(p.id)} style={{ cursor: "pointer" }} onClick={() => onPick(p.id)}>
              <polyline points={a.pts.map(P).join(" ")} fill="none" stroke={st.stroke} strokeWidth={selected === p.id ? st.w + 1 : st.w} strokeDasharray={st.dash} strokeLinejoin="round" />
              {ends(a, st)}
            </g>
          );
        }))}
        {order.map((p) => {
          const on = selected === p.id;
          const fill = side === "D" ? "#c0392b" : "#1f6fd1";
          return (
            <g key={p.id} style={{ cursor: "pointer" }} opacity={selected && !on ? 0.55 : 1} onClick={() => onPick(p.id)}>
              <circle cx={X(p.x)} cy={Y(p.y)} r={on ? 11 : 9.5} fill={on ? GOLD : fill} stroke="#fff" strokeWidth={on ? 2 : 1} />
              <text x={X(p.x)} y={Y(p.y) + 3} textAnchor="middle" fontSize={p.id.length > 3 ? 6.5 : 8} fontWeight={900} fill="#fff">{p.id}</text>
            </g>
          );
        })}
      </svg>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 11, color: "#9fb0c8", alignItems: "center" }}>
        {LEGEND[side].map(([k, l]) => (
          <span key={k} style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
            <svg width={22} height={8}><line x1={1} x2={21} y1={4} y2={4} stroke={ART_STYLE[k].stroke} strokeWidth={2} strokeDasharray={ART_STYLE[k].dash} /></svg>{l}
          </span>
        ))}
        {side === "D" && <span>· shaded = his zone (blue deep, gold underneath) · faded blue = a plain 2x2 for reference</span>}
        <span>· the middle is widened so the line reads; click a player to highlight him{selected ? "" : ""}</span>
        {selected && <button style={mini} onClick={() => onPick(null)}>Show everyone</button>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- playbook
function PlayerRow({ p, side, playKey, form, formName, doc, save, local, openRules, toggleRule, selected, onSelect, custom }) {
  const prefix = custom ? `C|${playKey}` : `${side}|${playKey}`;
  const allKey = `${prefix}|*|${p.id}`;
  const formKey = `${prefix}|${form}|${p.id}`;
  const scopes = useMemo(() => (form ? [{ value: "all", label: "Every formation for this play" }, { value: "form", label: `Only out of ${formName}` }] : null), [form, formName]);
  const onAdd = (t, scope) => save(addNote(doc, scope === "form" ? formKey : allKey, t));
  const mine = (doc.notes[allKey] || []).length + (doc.notes[formKey] || []).length;
  return (
    <div id={`simp-${p.id}`} style={{ ...panel, borderColor: selected ? GOLD : "#263247" }} onClick={() => onSelect(p.id)}>
      <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
        <span style={{ fontSize: 18, fontWeight: 900, color: selected ? GOLD : "#fff" }}>{p.id}</span>
        {p.position && p.position !== p.id && <span style={{ fontSize: 12, fontWeight: 800, color: "#9fb0c8" }}>{p.position}</span>}
        {p.align && <span style={{ fontSize: 12, color: "#9fb0c8" }}>· {p.align}</span>}
        {mine > 0 && <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 900, color: GOLD }}>{mine} note{mine === 1 ? "" : "s"}</span>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 14 }}>
        <div style={{ display: "grid", gap: 6, alignContent: "start" }}>
          <div style={head}>What the AI does</div>
          {p.notes && p.notes.length ? (
            <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 3, fontSize: 13, lineHeight: 1.45 }}>
              {p.notes.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          ) : <div style={{ fontSize: 13, color: "#7f8da3" }}>No AI logic yet. Your notes are the spec.</div>}
          {p.rules && p.rules.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {p.rules.map((id) => <RuleChip key={id} id={id} open={openRules.has(`${p.id}:${id}`)} onToggle={(e) => { e && e.stopPropagation && e.stopPropagation(); toggleRule(`${p.id}:${id}`); }} />)}
            </div>
          )}
          {p.rules && p.rules.filter((id) => openRules.has(`${p.id}:${id}`)).map((id) => {
            const r = RULE_BY_ID[id];
            const rn = (doc.notes[`R|${id}`] || []).filter((n) => n.status !== "done");
            return (
              <div key={id} style={{ padding: 8, borderRadius: 8, background: "#0f1726", border: "1px solid #3c5a85", fontSize: 12, lineHeight: 1.45 }}>
                <div style={{ fontWeight: 900, marginBottom: 4 }}>{r.title} <span style={{ color: "#7f8da3", fontWeight: 700 }}>· general rule</span></div>
                <ul style={{ margin: 0, paddingLeft: 16 }}>{r.text.map((t, i) => <li key={i}>{t}</li>)}</ul>
                {rn.length > 0 && <div style={{ marginTop: 6, color: GOLD }}>Your open notes on this rule: {rn.map((n) => n.text).join(" · ")}</div>}
              </div>
            );
          })}
        </div>
        <div style={{ display: "grid", gap: 6, alignContent: "start" }} onClick={(e) => e.stopPropagation()}>
          <div style={{ ...head, color: GOLD }}>Your notes</div>
          <NoteList list={doc.notes[allKey]} tag={form ? "all formations" : null} onPatch={(id, pt) => save(patchNote(doc, allKey, id, pt))} onDrop={(id) => save(dropNote(doc, allKey, id))} />
          {form && <NoteList list={doc.notes[formKey]} tag={`only ${formName}`} onPatch={(id, pt) => save(patchNote(doc, formKey, id, pt))} onDrop={(id) => save(dropNote(doc, formKey, id))} />}
          <AddNote onAdd={onAdd} scopes={scopes} disabled={!local} />
        </div>
      </div>
    </div>
  );
}

function PlayView({ side, entry, doc, save, local }) {
  const custom = entry.custom;
  const fkey = `${side}|${entry.key}`;
  const changes = (doc.formations || {})[fkey] || { added: [], removed: [] };
  const official = custom ? [] : entry.formations;
  const listKey = custom ? (entry.formations || []).join("|") : [...official.filter((f) => !changes.removed.includes(f)), ...changes.added.filter((f) => !official.includes(f))].join("|");
  const list = useMemo(() => (listKey ? listKey.split("|") : []), [listKey]);
  const [form, setForm] = useState(list[0] || null);
  const [selected, setSelected] = useState(null);
  const [openRules, setOpenRules] = useState(new Set());
  const [adding, setAdding] = useState("");
  const [customName, setCustomName] = useState("");
  useEffect(() => { if (!list.includes(form)) setForm(list[0] || null); }, [list, form]);
  useEffect(() => { setSelected(null); setOpenRules(new Set()); }, [entry.key]);

  const known = side === "O" ? FORMATIONS : FRONTS;
  const nameOf = (f) => (known[f] ? (side === "O" ? formationLabel(f) : frontLabel(f)) : f);
  const map = useMemo(() => {
    if (custom || !form || !known[form]) return null;
    return side === "O" ? offenseMap(entry.key, form) : defenseMap(entry.key, form);
  }, [custom, form, side, entry.key, known]);
  const ids = custom ? entry.players : side === "O" ? OFFENSE_IDS : DEFENSE_DEFAULT_IDS;
  const players = map ? map.players : ids.map((id) => ({ id, notes: [], rules: [] }));

  const setChanges = (next) => {
    if (custom) {
      save({ ...doc, plays: doc.plays.map((p) => (p.id === entry.key ? { ...p, formations: next } : p)) });
      return;
    }
    save({ ...doc, formations: { ...(doc.formations || {}), [fkey]: next } });
  };
  const removeForm = (f) => {
    if (!window.confirm(`Remove ${nameOf(f)} from ${entry.label}?${!custom && official.includes(f) ? "\n\nThe sim keeps running it from this formation until the AI is updated; this marks it for removal." : ""}`)) return;
    if (custom) return setChanges(list.filter((x) => x !== f));
    if (official.includes(f)) setChanges({ added: changes.added, removed: [...changes.removed, f] });
    else setChanges({ added: changes.added.filter((x) => x !== f), removed: changes.removed });
  };
  const addForm = (raw) => {
    const f = (raw || "").replace(/\|/g, "/");
    if (!f || list.includes(f)) return;
    if (custom) return setChanges([...list, f]);
    if (official.includes(f)) setChanges({ added: changes.added, removed: changes.removed.filter((x) => x !== f) });
    else setChanges({ added: [...changes.added, f], removed: changes.removed });
    setForm(f);
  };
  const addable = Object.keys(known).filter((f) => !list.includes(f));
  const playKey = `${custom ? "C" : side}|${entry.key}|*|_play`;
  const playFormKey = form ? `${custom ? "C" : side}|${entry.key}|${form}|_play` : null;
  const pick = (id) => setSelected(id);

  return (
    <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
      <div style={panel}>
        <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
          <span style={{ fontSize: 22, fontWeight: 900 }}>{entry.label}</span>
          <span style={{ fontSize: 12, fontWeight: 800, color: "#9fb0c8", textTransform: "uppercase" }}>{custom ? "My play · not built yet" : side === "O" ? entry.type : "coverage call"}</span>
          {custom && <button style={{ ...mini, marginLeft: "auto" }} onClick={() => { if (window.confirm(`Delete your play "${entry.label}" and its notes?`)) { const notes = Object.fromEntries(Object.entries(doc.notes).filter(([k]) => !k.startsWith(`C|${entry.key}|`))); save({ ...doc, notes, plays: doc.plays.filter((p) => p.id !== entry.key) }); } }}>Delete play</button>}
        </div>
        {custom && entry.summary && <div style={{ fontSize: 13, color: "#c9d4e5", whiteSpace: "pre-wrap" }}>{entry.summary}</div>}
        <div style={head}>{side === "O" ? "Formations" : "Fronts"}</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {list.map((f) => (
            <span key={f} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
              <button style={chip(f === form, !custom && !official.includes(f) ? "#8a5a00" : BLUE)} onClick={() => setForm(f)}>
                {nameOf(f)}{!custom && !official.includes(f) ? " ★" : ""}
              </button>
              <button style={{ ...mini, borderRadius: 999, padding: "1px 6px" }} title="Remove from this play" disabled={!local} onClick={() => removeForm(f)}>✕</button>
            </span>
          ))}
          {!list.length && <span style={{ fontSize: 13, color: "#7f8da3" }}>No {side === "O" ? "formations" : "fronts"}. Add one.</span>}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <select style={input} value={adding} disabled={!local} onChange={(e) => { addForm(e.target.value); setAdding(""); }}>
            <option value="">+ Add a {side === "O" ? "formation" : "front"}…</option>
            {addable.map((f) => <option key={f} value={f}>{nameOf(f)}</option>)}
          </select>
          <input style={{ ...input, width: 220 }} disabled={!local} placeholder={`or a new one by name…`} value={customName} onChange={(e) => setCustomName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && customName.trim()) { addForm(customName.trim()); setCustomName(""); } }} />
          <button style={btn(false)} disabled={!local || !customName.trim()} onClick={() => { addForm(customName.trim()); setCustomName(""); }}>Add</button>
        </div>
        {!custom && changes.removed.length > 0 && (
          <div style={{ fontSize: 12, color: "#e8b4b4" }}>
            Marked for removal (the sim still runs these until the AI is updated):{" "}
            {changes.removed.map((f) => <button key={f} style={{ ...mini, marginLeft: 4 }} onClick={() => addForm(f)}>{nameOf(f)} ↺</button>)}
          </div>
        )}
        {!custom && form && !official.includes(form) && (
          <div style={{ fontSize: 12, color: GOLD }}>
            ★ You added this {side === "O" ? "formation" : "front"}; the sim doesn't run {entry.label} from it yet.
            {map ? " The AI notes below show what each player's current rules would do from here." : " There's no AI for it yet, so your notes are the spec."}
          </div>
        )}
        {map && <div style={{ fontSize: 13, color: "#c9d4e5", lineHeight: 1.5 }}>{map.summary}</div>}
        {map && <FieldSketch players={map.players} ghosts={map.ghosts} side={side} selected={selected} onPick={pick} />}
        <div style={{ ...head, color: GOLD }}>Your notes on the whole play</div>
        <NoteList list={doc.notes[playKey]} tag={form ? "all formations" : null} onPatch={(id, pt) => save(patchNote(doc, playKey, id, pt))} onDrop={(id) => save(dropNote(doc, playKey, id))} />
        {playFormKey && <NoteList list={doc.notes[playFormKey]} tag={`only ${nameOf(form)}`} onPatch={(id, pt) => save(patchNote(doc, playFormKey, id, pt))} onDrop={(id) => save(dropNote(doc, playFormKey, id))} />}
        <AddNote disabled={!local} placeholder="A note on the play as a whole…" scopes={form ? [{ value: "all", label: "Every formation for this play" }, { value: "form", label: `Only out of ${nameOf(form)}` }] : null}
          onAdd={(t, scope) => save(addNote(doc, scope === "form" ? playFormKey : playKey, t))} />
      </div>
      {players.map((p) => (
        <PlayerRow key={`${form}-${p.id}`} p={p} side={side} playKey={entry.key} form={form} formName={form ? nameOf(form) : ""} doc={doc} save={save} local={local} custom={custom}
          openRules={openRules} toggleRule={(k) => setOpenRules((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })}
          selected={selected === p.id} onSelect={setSelected} />
      ))}
    </div>
  );
}

function NewPlayForm({ side, onCreate, onCancel }) {
  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [players, setPlayers] = useState((side === "O" ? OFFENSE_IDS : DEFENSE_DEFAULT_IDS).join(", "));
  const [forms, setForms] = useState([]);
  const known = side === "O" ? FORMATIONS : FRONTS;
  return (
    <div style={panel}>
      <div style={{ fontSize: 18, fontWeight: 900 }}>New {side === "O" ? "offensive play" : "defensive call"}</div>
      <input style={input} placeholder="Name (e.g. Y-Stick, Cover 6, Mesh Rail)" value={name} onChange={(e) => setName(e.target.value)} />
      <textarea style={{ ...input, minHeight: 70 }} placeholder="What the play is: the idea, the read, anything you want the AI to know…" value={summary} onChange={(e) => setSummary(e.target.value)} />
      <div style={head}>{side === "O" ? "Formations" : "Fronts"} (more can be added later)</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {Object.keys(known).map((f) => (
          <button key={f} style={chip(forms.includes(f))} onClick={() => setForms((s) => (s.includes(f) ? s.filter((x) => x !== f) : [...s, f]))}>
            {side === "O" ? formationLabel(f) : frontLabel(f)}
          </button>
        ))}
      </div>
      <div style={head}>Players (comma-separated)</div>
      <input style={input} value={players} onChange={(e) => setPlayers(e.target.value)} />
      <div style={{ display: "flex", gap: 8 }}>
        <button style={btn(true)} disabled={!name.trim()} onClick={() => onCreate({ id: newId(), side, name: name.trim(), summary: summary.trim(), formations: forms, players: players.split(",").map((s) => s.trim()).filter(Boolean), at: new Date().toISOString() })}>Create</button>
        <button style={btn(false)} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function Playbook({ doc, save, local }) {
  const [side, setSide] = useState("O");
  const [pick, setPick] = useState({ O: "insideZone", D: "cover3" });
  const [creating, setCreating] = useState(false);
  const builtIn = useMemo(() => (side === "O"
    ? offensePlays().map((p) => ({ ...p, formations: p.formations }))
    : defenseCalls().map((c) => ({ key: c.key, label: c.label, type: "coverage", formations: c.fronts }))), [side]);
  const mine = (doc.plays || []).filter((p) => p.side === side).map((p) => ({ key: p.id, label: p.name, custom: true, formations: p.formations, players: p.players, summary: p.summary }));
  const all = [...builtIn, ...mine];
  const entry = all.find((p) => p.key === pick[side]) || all[0];
  const count = (key, custom) => Object.entries(doc.notes).filter(([k, l]) => k.startsWith(`${custom ? "C" : side}|${key}|`) && l.some((n) => n.status !== "done")).reduce((a, [, l]) => a + l.filter((n) => n.status !== "done").length, 0);
  const groups = side === "O" ? PLAY_TYPE_ORDER.map((t) => [t === "run" ? "Runs" : "Passes", builtIn.filter((p) => p.type === t)]) : [["Coverage calls", builtIn]];

  return (
    <div style={{ display: "grid", gridTemplateColumns: "230px minmax(0,1fr)", gap: 14, alignItems: "start" }}>
      <div style={{ ...panel, position: "sticky", top: 10, maxHeight: "85vh", overflowY: "auto" }}>
        <div style={{ display: "flex", gap: 6 }}>
          <button style={chip(side === "O")} onClick={() => { setSide("O"); setCreating(false); }}>Offense</button>
          <button style={chip(side === "D", "#a33")} onClick={() => { setSide("D"); setCreating(false); }}>Defense</button>
        </div>
        {[...groups, ["My plays", mine]].map(([g, list]) => (
          <div key={g} style={{ display: "grid", gap: 3 }}>
            <div style={head}>{g}</div>
            {list.map((p) => {
              const n = count(p.key, p.custom);
              const on = !creating && entry && entry.key === p.key;
              return (
                <button key={p.key} onClick={() => { setPick((s) => ({ ...s, [side]: p.key })); setCreating(false); }}
                  style={{ textAlign: "left", border: "none", borderRadius: 6, padding: "5px 8px", fontSize: 13, fontWeight: on ? 900 : 600, cursor: "pointer", background: on ? BLUE : "transparent", color: on ? "#fff" : "#d6deea", display: "flex", gap: 6 }}>
                  <span style={{ flex: 1 }}>{p.label}</span>{n > 0 && <span style={{ color: GOLD, fontWeight: 900 }}>{n}</span>}
                </button>
              );
            })}
            {g === "My plays" && !list.length && <div style={{ fontSize: 12, color: "#7f8da3" }}>None yet.</div>}
          </div>
        ))}
        <button style={btn(true)} disabled={!local} onClick={() => setCreating(true)}>+ New {side === "O" ? "play" : "call"}</button>
      </div>
      {creating ? (
        <NewPlayForm side={side} onCancel={() => setCreating(false)} onCreate={(p) => { save({ ...doc, plays: [...(doc.plays || []), p] }); setPick((s) => ({ ...s, [side]: p.id })); setCreating(false); }} />
      ) : entry ? <PlayView key={`${side}-${entry.key}`} side={side} entry={entry} doc={doc} save={save} local={local} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------- general rules
function Rules({ doc, save, local }) {
  const [group, setGroup] = useState(RULE_GROUPS[0]);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {RULE_GROUPS.map((g) => <button key={g} style={chip(g === group)} onClick={() => setGroup(g)}>{g}</button>)}
      </div>
      <div style={{ fontSize: 13, color: "#9fb0c8" }}>The techniques players share. A player's notes on a play repeat these; a note on a play can adjust them for that play only.</div>
      {RULES.filter((r) => r.group === group).map((r) => {
        const key = `R|${r.id}`;
        return (
          <div key={r.id} style={panel}>
            <div style={{ fontSize: 17, fontWeight: 900 }}>{r.title}</div>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 14 }}>
              <div style={{ display: "grid", gap: 6, alignContent: "start" }}>
                <div style={head}>What the AI does</div>
                <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 3, fontSize: 13, lineHeight: 1.45 }}>{r.text.map((t, i) => <li key={i}>{t}</li>)}</ul>
              </div>
              <div style={{ display: "grid", gap: 6, alignContent: "start" }}>
                <div style={{ ...head, color: GOLD }}>Your notes</div>
                <NoteList list={doc.notes[key]} onPatch={(id, pt) => save(patchNote(doc, key, id, pt))} onDrop={(id) => save(dropNote(doc, key, id))} />
                <AddNote disabled={!local} placeholder="A note on this technique, for every player who uses it…" onAdd={(t) => save(addNote(doc, key, t))} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- all notes
function AllNotes({ doc, save }) {
  const [showDone, setShowDone] = useState(false);
  const [copied, setCopied] = useState("");
  const rows = Object.entries(doc.notes)
    .map(([key, list]) => [key, list.filter((n) => showDone || n.status !== "done")])
    .filter(([, list]) => list.length)
    .sort(([a], [b]) => keyLabel(a, doc).localeCompare(keyLabel(b, doc)));
  const formChanges = Object.entries(doc.formations || {}).filter(([, c]) => (c.added || []).length || (c.removed || []).length);
  const text = () => {
    const lines = [];
    for (const [k, c] of formChanges) {
      const [s, play] = k.split("|");
      const nm = s === "O" ? formationLabel : frontLabel;
      if ((c.added || []).length) lines.push(`[${keyLabel(`${s}|${play}|*|_play`, doc)}] ADD ${s === "O" ? "formations" : "fronts"}: ${c.added.map(nm).join(", ")}`);
      if ((c.removed || []).length) lines.push(`[${keyLabel(`${s}|${play}|*|_play`, doc)}] REMOVE ${s === "O" ? "formations" : "fronts"}: ${c.removed.map(nm).join(", ")}`);
    }
    for (const p of doc.plays || []) lines.push(`[New ${p.side === "O" ? "play" : "call"}] ${p.name}: ${p.summary || "(no summary)"} | ${(p.formations || []).join(", ")} | players ${(p.players || []).join(", ")}`);
    for (const [k, list] of rows) for (const n of list) lines.push(`[${keyLabel(k, doc)}]${n.status === "done" ? " (done)" : ""} ${n.text}`);
    return lines.join("\n");
  };
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button style={chip(!showDone)} onClick={() => setShowDone(false)}>Open</button>
        <button style={chip(showDone)} onClick={() => setShowDone(true)}>Open + done</button>
        <button style={btn(true)} onClick={() => navigator.clipboard.writeText(text()).then(() => setCopied("copied"), () => setCopied("couldn't copy"))}>Copy all as text</button>
        <span style={{ fontSize: 12, color: "#9fb0c8" }}>{copied}</span>
      </div>
      <div style={{ fontSize: 13, color: "#9fb0c8" }}>These live in sim-notes/notes.json in the project, so Claude can read them straight from there when updating the AI.</div>
      {formChanges.length > 0 && (
        <div style={panel}>
          <div style={head}>Formation changes waiting on the AI</div>
          {formChanges.map(([k, c]) => {
            const [s, play] = k.split("|");
            const nm = s === "O" ? formationLabel : frontLabel;
            return <div key={k} style={{ fontSize: 13 }}><b>{keyLabel(`${s}|${play}|*|_play`, doc).replace(/ · every formation · whole play$/, "")}</b>{(c.added || []).length ? ` · add ${c.added.map(nm).join(", ")}` : ""}{(c.removed || []).length ? ` · remove ${c.removed.map(nm).join(", ")}` : ""}</div>;
          })}
        </div>
      )}
      {!rows.length && <div style={{ ...panel, color: "#7f8da3" }}>No {showDone ? "" : "open "}notes yet.</div>}
      {rows.map(([key, list]) => (
        <div key={key} style={panel}>
          <div style={{ fontSize: 13, fontWeight: 900 }}>{keyLabel(key, doc)}</div>
          <NoteList list={list} onPatch={(id, pt) => save(patchNote(doc, key, id, pt))} onDrop={(id) => save(dropNote(doc, key, id))} />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- shell
const TABS = [["playbook", "Playbook"], ["rules", "General rules"], ["notes", "My notes"], ["motion", "Motion Lab"], ["3d", "3D"]];

export default function FootballSimAdmin() {
  const [tab, setTab] = useState("playbook");
  const { doc, save, status, local } = useNotes();
  const open = doc ? Object.values(doc.notes).reduce((a, l) => a + l.filter((n) => n.status !== "done").length, 0) : 0;
  return (
    <div style={{ display: "grid", gap: 14, color: "#e8edf5", background: "#0b1220", borderRadius: 14, padding: 16 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 20, fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.04em", marginRight: 8 }}>Football Sim</span>
        {TABS.map(([k, l]) => (
          <button key={k} style={chip(tab === k)} onClick={() => setTab(k)}>{l}{k === "notes" && open ? ` (${open})` : ""}</button>
        ))}
        <Link to="/sim" style={{ ...btn(false), textDecoration: "none", marginLeft: "auto" }}>Open the Sim →</Link>
        <span style={{ fontSize: 12, color: status.startsWith("NOT") ? "#ff8a8a" : "#9fb0c8", minWidth: 110 }}>{status}</span>
      </div>
      {!local && tab !== "motion" && tab !== "3d" && (
        <div style={{ ...panel, borderColor: "#6b5418", color: GOLD, fontSize: 13 }}>
          Your notes are kept on your PC (sim-notes/notes.json) and only load when the site runs locally (npm start). The AI notes below still show here.
        </div>
      )}
      {!doc ? <div style={{ color: "#9fb0c8" }}>Loading…</div>
        : tab === "playbook" ? <Playbook doc={doc} save={save} local={local} />
        : tab === "rules" ? <Rules doc={doc} save={save} local={local} />
        : tab === "notes" ? <AllNotes doc={doc} save={save} />
        : tab === "3d" ? <Suspense fallback={<div style={{ color: "#9fb0c8" }}>Loading the 3D view…</div>}><Sim3D /></Suspense>
        : <Suspense fallback={<div style={{ color: "#9fb0c8" }}>Loading Motion Lab…</div>}><MotionLab /></Suspense>}
    </div>
  );
}
