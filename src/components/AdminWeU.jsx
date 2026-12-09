// src/components/AdminWeU.jsx
//
// Admin → We-Draft U: the manager for /u (model and storage: utils/weU.js).
//
//   Left   — the structure: tracks → units (nest as deep as needed) →
//            lessons. Click one to edit it; "Save structure" writes the
//            whole tree to config/weU.
//   Right  — the selected page: its settings (title, slug, summary, icon,
//            outline group, minutes, Draft / Live, where it sits), then its
//            content as blocks, with Edit / Preview. "Save page" writes
//            weUPages/{id}. A sim block has its own configurator (the sim's
//            plays, formations, fronts, coverages, overlays) and a live
//            preview.
// Until the structure is saved, the default (utils/weU.js DEFAULT_TREE) is
// what's shown, and the sim lessons stand in for their pages.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Blocks from "./weU/Blocks";
import FilmBlockEditor from "./weU/FilmBlockEditor";
import PlayerLinker from "./weU/PlayerLinker";
import {
  U_NAME, U_PATH, KINDS, BLOCK_TYPES, CALLOUT_TONES, SIM_OVERLAYS, DEFAULT_TREE,
  buildIndex, loadTree, saveTree, loadPage, savePage, newBlock, newId, slugify, youTubeId, positionPage, WR_SKILLS, clipsOf,
} from "../utils/weU";
import { OFFENSE_PLAYS, FORMATIONS, FRONTS, COVERAGES, coveragesFor } from "../sim/playbook";

const SimDemo = lazy(() => import("./weU/SimDemo"));

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const INK = "#0b1a2e";
const RED = "#c0392b";
const GREEN = "#127a4a";
const MUTED = "#6b7686";
const card = { background: "#fff", border: "1px solid #e3e8ef", borderRadius: 12 };
const input = { border: "1px solid #d5dbe4", borderRadius: 6, padding: "7px 9px", fontSize: 13, fontFamily: "Arial, sans-serif", boxSizing: "border-box", width: "100%", background: "#fff" };
const area = { ...input, resize: "vertical", lineHeight: 1.5 };
const label = { fontSize: 10, fontWeight: 900, color: MUTED, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4, display: "block" };
const btn = (color, filled = false, disabled = false) => ({
  padding: "6px 12px", fontWeight: 900, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em",
  border: `2px solid ${color}`, borderRadius: 7, cursor: disabled ? "default" : "pointer", background: filled ? color : "#fff", color: filled ? "#fff" : color,
  fontFamily: "Arial, sans-serif", opacity: disabled ? 0.4 : 1, textDecoration: "none", display: "inline-block",
});
const mini = { border: "1px solid #d5dbe4", background: "#fff", borderRadius: 5, padding: "3px 7px", fontSize: 12, fontWeight: 800, cursor: "pointer", color: INK, fontFamily: "Arial, sans-serif" };
const KIND_ICON = { track: "▣", unit: "▤", lesson: "•" };

const Field = ({ name, children, span = 1 }) => (
  <label style={{ display: "block", gridColumn: `span ${span}` }}>
    <span style={label}>{name}</span>
    {children}
  </label>
);

// Siblings renumbered 0..n in their current order.
function renumber(nodes, parent) {
  const sibs = nodes.filter((n) => n.parent === parent).sort((a, b) => a.order - b.order);
  const order = Object.fromEntries(sibs.map((n, i) => [n.id, i]));
  return nodes.map((n) => (n.parent === parent ? { ...n, order: order[n.id] } : n));
}
const uniqueSlug = (nodes, parent, base, selfId) => {
  const taken = new Set(nodes.filter((n) => n.parent === parent && n.id !== selfId).map((n) => n.slug));
  let s = base;
  for (let i = 2; taken.has(s); i++) s = `${base}-${i}`;
  return s;
};

export default function AdminWeU() {
  const [nodes, setNodes] = useState(null);
  const [treeSaved, setTreeSaved] = useState(false);
  const [treeDirty, setTreeDirty] = useState(false);
  const [sel, setSel] = useState(null);
  const [page, setPage] = useState(null); // { blocks, saved }
  const [pageDirty, setPageDirty] = useState(false);
  const [view, setView] = useState("edit");
  const [collapsed, setCollapsed] = useState(() => new Set()); // block ids folded to one line
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    loadTree().then((t) => { setNodes(t.nodes); setTreeSaved(t.saved); setSel(t.nodes[0]?.id || null); }).catch((e) => setMsg(`Couldn't load: ${e.message}`));
  }, []);
  useEffect(() => {
    if (!sel) return;
    let live = true;
    setPage(null);
    setPageDirty(false);
    loadPage(sel).then((p) => live && setPage(p)).catch((e) => live && setMsg(`Couldn't load the page: ${e.message}`));
    return () => { live = false; };
  }, [sel]);

  const idx = useMemo(() => (nodes ? buildIndex(nodes) : null), [nodes]);
  const node = idx && sel ? idx.byId[sel] : null;

  const flash = (m) => { setMsg(m); setTimeout(() => setMsg((cur) => (cur === m ? "" : cur)), 3500); };
  const changeTree = (fn) => { setNodes((ns) => fn(ns)); setTreeDirty(true); };
  const patchNode = (patch) => changeTree((ns) => ns.map((n) => (n.id === sel ? { ...n, ...patch } : n)));

  const select = (id) => {
    if (id === sel) return;
    if (pageDirty && !window.confirm("This page has unsaved content changes. Leave without saving?")) return;
    setSel(id);
    setView("edit");
  };

  // ── Structure actions ──
  const addChild = (parent, kind) => {
    const title = kind === "track" ? "New Track" : kind === "unit" ? "New Unit" : "New Lesson";
    const id = newId(kind[0]);
    changeTree((ns) => {
      const order = ns.filter((n) => n.parent === parent).length;
      return [...ns, { id, parent, kind, title, slug: uniqueSlug(ns, parent, slugify(title)), summary: "", icon: "", group: "", minutes: kind === "lesson" ? 8 : 0, status: "draft", order }];
    });
    setSel(id);
  };
  const move = (dir) => changeTree((ns) => {
    const sibs = ns.filter((n) => n.parent === node.parent).sort((a, b) => a.order - b.order);
    const i = sibs.findIndex((n) => n.id === node.id);
    const j = i + dir;
    if (j < 0 || j >= sibs.length) return ns;
    const a = sibs[i];
    const b = sibs[j];
    return ns.map((n) => (n.id === a.id ? { ...n, order: b.order } : n.id === b.id ? { ...n, order: a.order } : n));
  });
  const reparent = (parent) => changeTree((ns) => {
    const order = ns.filter((n) => n.parent === parent).length;
    const moved = ns.map((n) => (n.id === node.id ? { ...n, parent, order, slug: uniqueSlug(ns, parent, n.slug, n.id) } : n));
    return renumber(moved, node.parent);
  });
  const remove = () => {
    const under = idx.lessonsUnder(node.id).length + idx.children(node.id).length;
    if (!window.confirm(`Delete "${node.title}"${under ? " and everything inside it" : ""}? (Saved page content stays in Firestore but is no longer reachable.)`)) return;
    const gone = new Set();
    const walk = (id) => { gone.add(id); nodes.filter((n) => n.parent === id).forEach((n) => walk(n.id)); };
    walk(node.id);
    const parent = node.parent;
    changeTree((ns) => renumber(ns.filter((n) => !gone.has(n.id)), parent));
    setSel(parent || nodes.find((n) => !gone.has(n.id))?.id || null);
  };
  const resetDefault = () => {
    if (!window.confirm("Replace the structure with the default? Unsaved structure changes are lost (save afterwards to keep it).")) return;
    setNodes(DEFAULT_TREE);
    setTreeDirty(true);
    setSel(DEFAULT_TREE[0].id);
  };
  const doSaveTree = async () => {
    const dupes = nodes.filter((n) => nodes.some((m) => m !== n && m.parent === n.parent && m.slug === n.slug));
    if (dupes.length) return flash(`Two pages in the same place share the slug "${dupes[0].slug}" — change one first.`);
    setBusy("tree");
    try {
      await saveTree(nodes);
      setTreeSaved(true);
      setTreeDirty(false);
      flash("Structure saved.");
    } catch (e) {
      flash(`Save failed: ${e.message}`);
    }
    setBusy("");
  };
  const doSavePage = async () => {
    setBusy("page");
    try {
      await savePage(sel, page.blocks);
      setPage((p) => ({ ...p, saved: true }));
      setPageDirty(false);
      flash("Page saved.");
    } catch (e) {
      flash(`Save failed: ${e.message}`);
    }
    setBusy("");
  };

  // ── Block actions ──
  const setBlocks = (fn) => { setPage((p) => ({ ...p, blocks: fn(p.blocks) })); setPageDirty(true); };
  const patchBlock = (id, patch) => setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const moveBlock = (i, dir) => setBlocks((bs) => {
    const j = i + dir;
    if (j < 0 || j >= bs.length) return bs;
    const out = [...bs];
    [out[i], out[j]] = [out[j], out[i]];
    return out;
  });
  // A new block goes where its "+ Add block" was, opened and scrolled into view.
  const insertBlock = (at, type) => {
    const b = newBlock(type);
    setBlocks((bs) => [...bs.slice(0, at), b, ...bs.slice(at)]);
    setTimeout(() => document.getElementById(`wub-${b.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  };
  const removeBlock = (id) => setBlocks((bs) => bs.filter((b) => b.id !== id));
  const toggleBlock = (id) => setCollapsed((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const foldAll = (fold) => setCollapsed(fold ? new Set((page?.blocks || []).map((b) => b.id)) : new Set());
  const jumpTo = (id) => {
    setCollapsed((c) => { const n = new Set(c); n.delete(id); return n; });
    setTimeout(() => document.getElementById(`wub-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  };
  // A position's article from the template (user, 2026-12-03): Introduction →
  // Skillsets → each skillset → Putting It All Together → Recap.
  const buildPosition = () => {
    if (page?.blocks?.length && !window.confirm("Replace this page's content with the position template?")) return;
    let skills = node.id === "scout-wr" ? WR_SKILLS : null;
    if (!skills) {
      const raw = window.prompt(`${node.title}: the skillsets, separated by commas (e.g. Pass Rush, Run Defense)`, "");
      if (raw == null) return;
      skills = raw.split(",").map((x) => x.trim()).filter(Boolean).map((name) => ({ name, hard: [], soft: [] }));
    }
    setBlocks(() => positionPage(node.title, skills));
    setCollapsed(new Set());
  };

  if (!nodes) return <div style={{ ...card, padding: 24, color: MUTED, fontWeight: 700 }}>{msg || "Loading We-Draft U…"}</div>;

  const parentChoices = node && node.kind !== "track"
    ? nodes.filter((n) => n.kind !== "lesson" && n.id !== node.id && !idx.chain(n.id).some((c) => c.id === node.id))
    : [];

  return (
    <div style={{ fontFamily: "Arial, sans-serif", color: INK }}>
      {/* Header */}
      <div style={{ ...card, padding: "16px 20px", marginBottom: 14, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <span style={{ width: 36, height: 36, borderRadius: 8, background: GOLD, color: "#070d18", display: "grid", placeItems: "center", fontFamily: "'Arial Black', Arial, sans-serif", fontSize: 20 }}>U</span>
        <div style={{ flex: "1 1 260px" }}>
          <div style={{ fontSize: 20, fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.04em" }}>{U_NAME}</div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: MUTED, marginTop: 2 }}>
            Admin-only learning space at {U_PATH}.{" "}
            {!treeSaved ? <span style={{ color: "#9a5d00" }}>Showing the default structure — not saved yet.</span> : treeDirty ? <span style={{ color: "#9a5d00" }}>Unsaved structure changes.</span> : "Structure saved."}
          </div>
        </div>
        {msg && <span style={{ fontSize: 12.5, fontWeight: 800, color: /fail|couldn|first/i.test(msg) ? RED : GREEN }}>{msg}</span>}
        <button type="button" style={btn(GOLD, true, (!treeDirty && treeSaved) || busy === "tree")} disabled={(!treeDirty && treeSaved) || busy === "tree"} onClick={doSaveTree}>
          {busy === "tree" ? "Saving…" : "Save structure"}
        </button>
        <Link to={node ? idx.href(node.id) : U_PATH} target="_blank" style={btn(BLUE)}>Open {node ? "page" : U_NAME} ↗</Link>
        <button type="button" style={btn(MUTED)} onClick={resetDefault}>Reset to default</button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 330px) minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
        {/* Structure */}
        <div style={{ ...card, padding: "12px 8px", position: "sticky", top: 12, maxHeight: "calc(100vh / var(--pz, 1) - 24px)", overflowY: "auto" }}>
          <div style={{ ...label, padding: "0 8px 6px" }}>Structure</div>
          <TreeList idx={idx} parent={null} depth={0} sel={sel} onSelect={select} />
          <button type="button" style={{ ...mini, margin: "10px 8px 2px" }} onClick={() => addChild(null, "track")}>+ Add track</button>
        </div>

        {/* Editor */}
        {node ? (
          <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
            <div style={{ ...card, padding: "16px 18px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
                <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.1em", textTransform: "uppercase", background: "#eef2f8", color: BLUE, borderRadius: 4, padding: "3px 7px" }}>{KINDS[node.kind]}</span>
                <span style={{ fontSize: 12, color: MUTED, fontWeight: 700, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{idx.href(node.id)}</span>
                <button type="button" style={mini} onClick={() => move(-1)} title="Move up">↑</button>
                <button type="button" style={mini} onClick={() => move(1)} title="Move down">↓</button>
                {node.kind !== "lesson" && <button type="button" style={mini} onClick={() => addChild(node.id, "unit")}>+ Unit inside</button>}
                {node.kind !== "lesson" && <button type="button" style={mini} onClick={() => addChild(node.id, "lesson")}>+ Lesson inside</button>}
                <button type="button" style={{ ...mini, color: RED, borderColor: "#f0c4c0" }} onClick={remove}>Delete</button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12 }}>
                <Field name="Title" span={2}>
                  <input style={input} value={node.title} onChange={(e) => patchNode({ title: e.target.value })} onBlur={() => !node.slug && patchNode({ slug: uniqueSlug(nodes, node.parent, slugify(node.title), node.id) })} />
                </Field>
                <Field name="Slug (URL)">
                  <div style={{ display: "flex", gap: 4 }}>
                    <input style={input} value={node.slug} onChange={(e) => patchNode({ slug: slugify(e.target.value) })} />
                    <button type="button" style={mini} title="From the title" onClick={() => patchNode({ slug: uniqueSlug(nodes, node.parent, slugify(node.title), node.id) })}>↻</button>
                  </div>
                </Field>
                <Field name="Status">
                  <div style={{ display: "flex", gap: 4 }}>
                    {[["draft", "Draft"], ["live", "Live"]].map(([k, l]) => (
                      <button key={k} type="button" onClick={() => patchNode({ status: k })} style={{ ...mini, flex: 1, padding: "7px", background: node.status === k ? (k === "live" ? GREEN : GOLD) : "#fff", color: node.status === k ? "#fff" : INK, borderColor: node.status === k ? "transparent" : "#d5dbe4" }}>{l}</button>
                    ))}
                  </div>
                </Field>
                <Field name="Summary (shown on cards and as a unit's lead)" span={4}>
                  <textarea style={area} rows={2} value={node.summary} onChange={(e) => patchNode({ summary: e.target.value })} />
                </Field>
                <Field name="Tile label (1–3 chars)">
                  <input style={input} maxLength={3} value={node.icon} onChange={(e) => patchNode({ icon: e.target.value })} placeholder="Number" />
                </Field>
                {node.kind === "lesson" ? (
                  <Field name="Minutes">
                    <input style={input} type="number" min={0} value={node.minutes} onChange={(e) => patchNode({ minutes: Number(e.target.value) || 0 })} />
                  </Field>
                ) : (
                  <Field name="Outline group">
                    <input style={input} value={node.group} onChange={(e) => patchNode({ group: e.target.value })} placeholder="e.g. Positions" />
                  </Field>
                )}
                {node.kind !== "track" && (
                  <Field name="Lives in" span={2}>
                    <select style={input} value={node.parent} onChange={(e) => reparent(e.target.value)}>
                      {parentChoices.map((p) => <option key={p.id} value={p.id}>{idx.chain(p.id).map((c) => c.title).join(" › ")}</option>)}
                    </select>
                  </Field>
                )}
              </div>
            </div>

            {/* Page content */}
            <div style={{ ...card, padding: "16px 18px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
                <div style={{ fontSize: 14, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.05em", color: BLUE, flex: 1 }}>
                  {node.kind === "track" ? "Track overview" : node.kind === "unit" ? "Unit intro" : "Lesson"} content
                  {page && !page.saved && page.blocks.length > 0 && <span style={{ marginLeft: 8, fontSize: 11, color: "#9a5d00", textTransform: "none", letterSpacing: 0 }}>(from the sim lesson — not saved yet)</span>}
                </div>
                {node.group === "Positions" && <button type="button" style={mini} onClick={buildPosition} title="Introduction → Skillsets → each skillset (hard / soft, film) → Putting It All Together → Recap">▦ Position template</button>}
                {view === "edit" && page?.blocks?.length > 0 && (
                  <>
                    <button type="button" style={mini} onClick={() => foldAll(true)}>Collapse all</button>
                    <button type="button" style={mini} onClick={() => foldAll(false)}>Expand all</button>
                  </>
                )}
                {[["edit", "Edit"], ["preview", "Preview"]].map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setView(k)} style={{ ...mini, background: view === k ? INK : "#fff", color: view === k ? "#fff" : INK }}>{l}</button>
                ))}
                <button type="button" style={btn(GOLD, true, !pageDirty || busy === "page")} disabled={!pageDirty || busy === "page"} onClick={doSavePage}>
                  {busy === "page" ? "Saving…" : "Save page"}
                </button>
              </div>
              {node.kind !== "lesson" && (
                <div style={{ fontSize: 12.5, color: MUTED, fontWeight: 700, marginBottom: 12 }}>
                  The page lists what's inside it ({idx.children(node.id).length}) automatically, under this content.
                </div>
              )}
              {!page ? (
                <div style={{ color: MUTED, fontWeight: 700, fontSize: 13 }}>Loading…</div>
              ) : view === "preview" ? (
                <div style={{ background: "#f4f6fa", borderRadius: 10, padding: "24px 28px" }}>
                  <div style={{ maxWidth: 760 }}>
                    <h1 style={{ fontFamily: "'Arial Black', Arial, sans-serif", fontSize: 34, margin: "0 0 14px" }}>{node.title}</h1>
                    <Blocks blocks={page.blocks} />
                  </div>
                </div>
              ) : (
                <div>
                  {page.blocks.some((b) => b.type === "heading") && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 10, position: "sticky", top: 0, zIndex: 2, background: "#fff", padding: "6px 0", borderBottom: "1px solid #eef1f5" }}>
                      <span style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: "0.08em", alignSelf: "center", marginRight: 4 }}>JUMP TO</span>
                      {page.blocks.filter((b) => b.type === "heading" && b.text && (Number(b.level) || 2) === 2).map((b) => (
                        <button key={b.id} type="button" style={{ ...mini, fontSize: 11 }} onClick={() => jumpTo(b.id)}>{b.text}</button>
                      ))}
                    </div>
                  )}
                  <AddBar onAdd={(t) => insertBlock(0, t)} first={!page.blocks.length} />
                  {page.blocks.map((b, i) => (
                    <div key={b.id}>
                      <BlockCard block={b} i={i} n={page.blocks.length} folded={collapsed.has(b.id)} onFold={() => toggleBlock(b.id)} onPatch={(p) => patchBlock(b.id, p)} onMove={(d) => moveBlock(i, d)} onRemove={() => removeBlock(b.id)} />
                      <AddBar onAdd={(t) => insertBlock(i + 1, t)} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div style={{ ...card, padding: 24, color: MUTED, fontWeight: 700 }}>Pick a page on the left.</div>
        )}
      </div>
    </div>
  );
}

function TreeList({ idx, parent, depth, sel, onSelect }) {
  const kids = idx.children(parent);
  if (!kids.length) return null;
  return (
    <div>
      {kids.map((n) => {
        const on = n.id === sel;
        return (
          <div key={n.id}>
            <button type="button" onClick={() => onSelect(n.id)} style={{
              display: "flex", alignItems: "center", gap: 7, width: "100%", textAlign: "left", border: "none", cursor: "pointer", fontFamily: "Arial, sans-serif",
              padding: `6px 8px 6px ${8 + depth * 14}px`, borderRadius: 6, background: on ? "#fff4df" : "transparent", boxShadow: on ? `inset 3px 0 0 ${GOLD}` : "none",
              fontSize: n.kind === "lesson" ? 12.5 : 13, fontWeight: n.kind === "lesson" ? 600 : 900, color: INK,
            }}>
              <span style={{ color: n.kind === "track" ? BLUE : MUTED, width: 10, flexShrink: 0 }}>{KIND_ICON[n.kind]}</span>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.icon ? `${n.icon} ` : ""}{n.title}</span>
              {n.group && n.kind !== "lesson" && <span style={{ fontSize: 9, color: MUTED, fontWeight: 800 }}>{n.group}</span>}
              <span title={n.status === "live" ? "Live" : "Draft"} style={{ width: 7, height: 7, borderRadius: 9, flexShrink: 0, background: n.status === "live" ? GREEN : GOLD }} />
            </button>
            <TreeList idx={idx} parent={n.id} depth={depth + 1} sel={sel} onSelect={onSelect} />
          </div>
        );
      })}
    </div>
  );
}

// The thin "+" between blocks: opens the block menu there.
function AddBar({ onAdd, first }) {
  const [open, setOpen] = useState(!!first);
  // The top bar is open only while the page is empty — once blocks are there
  // (the position template), a click there would drop the block at the top.
  useEffect(() => { if (!first) setOpen(false); }, [first]);
  if (!open) {
    return (
      <div style={{ display: "flex", justifyContent: "center", margin: "4px 0" }}>
        <button type="button" onClick={() => setOpen(true)} style={{ ...mini, borderStyle: "dashed", color: MUTED, fontSize: 11, padding: "2px 10px" }}>+ Add block</button>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 5, justifyContent: "center", margin: "6px 0", padding: 8, background: "#f8fafc", borderRadius: 8 }}>
      {BLOCK_TYPES.map((t) => (
        <button key={t.type} type="button" style={mini} onClick={() => { onAdd(t.type); setOpen(false); }}>
          <span style={{ color: GOLD, marginRight: 4 }}>{t.icon}</span>{t.label}
        </button>
      ))}
      {!first && <button type="button" style={{ ...mini, color: MUTED }} onClick={() => setOpen(false)}>Cancel</button>}
    </div>
  );
}

function BlockCard({ block, i, n, folded, onFold, onPatch, onMove, onRemove }) {
  const meta = BLOCK_TYPES.find((t) => t.type === block.type) || { label: block.type, icon: "?" };
  const section = block.type === "heading" && (Number(block.level) || 2) === 2;
  // A spot heading (level 4) and what follows it sit indented under its subheading in the list.
  const lv4 = block.type === "heading" && Number(block.level) === 4;
  const bg = block.type === "todo" ? "#fffaf0" : section ? "#f3f7fc" : block.type === "sim" ? "#fbfcfe" : "#fff";
  return (
    <div id={`wub-${block.id}`} style={{ border: `1px solid ${section ? "#c9d8ec" : "#e3e8ef"}`, borderRadius: 10, background: bg, scrollMarginTop: 60, marginTop: section ? 14 : lv4 ? 8 : 0, marginLeft: lv4 ? 18 : 0, borderLeft: lv4 ? `3px solid ${GOLD}` : undefined }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 10px", borderBottom: block.type === "divider" || folded ? "none" : "1px solid #eef1f5" }}>
        <button type="button" onClick={onFold} title={folded ? "Expand" : "Collapse"} style={{ ...mini, padding: "1px 6px", color: MUTED }}>{folded ? "▸" : "▾"}</button>
        <span style={{ color: GOLD, fontWeight: 900, width: 14 }}>{meta.icon}</span>
        <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: MUTED, flexShrink: 0 }}>{meta.label}</span>
        <span onClick={onFold} style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: section ? 900 : 700, color: section ? BLUE : INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", cursor: "pointer", opacity: folded || section ? 1 : 0.55 }}>{blockSummary(block)}</span>
        <button type="button" style={mini} disabled={i === 0} onClick={() => onMove(-1)}>↑</button>
        <button type="button" style={mini} disabled={i === n - 1} onClick={() => onMove(1)}>↓</button>
        <button type="button" style={{ ...mini, color: RED }} onClick={onRemove}>✕</button>
      </div>
      {block.type !== "divider" && !folded && <div style={{ padding: 10 }}><BlockFields block={block} onPatch={onPatch} /></div>}
    </div>
  );
}

// A text area with the player linker under it (its own component — hooks).
function RichArea({ value, onText, rows, hint = true }) {
  const ref = useRef(null);
  return (
    <>
      <textarea ref={ref} style={area} rows={rows ?? Math.min(14, Math.max(4, String(value || "").split(NL).length + 1))} value={value || ""} onChange={(e) => onText(e.target.value)} />
      {hint && <div style={{ fontSize: 11, color: MUTED, marginTop: 4 }}>Blank line = new paragraph · **bold** · *italic* · [link](https://…) · lines starting “- ” make a list</div>}
      <PlayerLinker text={value || ""} onText={onText} areaRef={ref} />
    </>
  );
}

// One line saying what a collapsed block holds.
function blockSummary(b) {
  const cut = (s, n = 90) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
  switch (b.type) {
    case "text": case "todo": return cut(b.text) || "(empty)";
    case "heading": return `H${[3, 4].includes(Number(b.level)) ? Number(b.level) : 2} · ${b.text || "(empty)"}`;
    case "callout": return cut(b.title || b.text);
    case "film": {
      const cs = clipsOf(b);
      if (!cs.length) return "No play picked yet";
      if (cs.length > 1) return `Sequence · ${cs.length} plays · ${[...new Set(cs.map((c) => c.who).filter(Boolean))].join(", ")}`;
      return `${cs[0].who || "Play"} · ${cs[0].game || ""}${(cs[0].fx || []).length ? ` · ${cs[0].fx.length} edit${cs[0].fx.length === 1 ? "" : "s"}` : ""}`;
    }
    case "skillset": return [b.position, b.mode === "explore" ? `${(b.skills || []).length} skills` : b.skill].filter(Boolean).join(" · ");
    case "traits": return cut((b.items || []).join(", "));
    case "spots": return `${(b.views || []).length} views`;
    case "quiz": return cut(b.question);
    case "video": case "image": return cut(b.caption || b.url);
    case "terms": return cut((b.items || []).map((x) => x.term).join(", "));
    case "sim": return cut(b.label || b.kicker || b.setup?.play);
    default: return "";
  }
}

const NL = "\n";

function BlockFields({ block, onPatch }) {
  switch (block.type) {
    case "text":
      return <RichArea value={block.text} onText={(text) => onPatch({ text })} />;
    case "todo":
      return (
        <>
          <textarea style={{ ...area, background: "#fffaf0", borderColor: "#f0d9a8" }} rows={Math.max(2, String(block.text || "").split(NL).length)} value={block.text || ""} onChange={(e) => onPatch({ text: e.target.value })} placeholder="What still needs writing here" />
          <div style={{ fontSize: 11, color: "#9a5d00", marginTop: 4, fontWeight: 700 }}>Writer's note — only admins see it. Replace it with a Text block when the section is written.</div>
        </>
      );
    case "film":
      return <FilmBlockEditor block={block} onPatch={onPatch} />;
    case "heading":
      return (
        <div style={{ display: "flex", gap: 6 }}>
          {[[2, "Section"], [3, "Subheading"], [4, "Sub-subheading"]].map(([lv, l]) => (
            <button key={lv} type="button" onClick={() => onPatch({ level: lv })} style={{ ...mini, background: (Number(block.level) || 2) === lv ? INK : "#fff", color: (Number(block.level) || 2) === lv ? "#fff" : INK }}>{l}</button>
          ))}
          <input style={{ ...input, fontWeight: 900, fontSize: Number(block.level) === 4 ? 12.5 : Number(block.level) === 3 ? 13.5 : 15 }} value={block.text} onChange={(e) => onPatch({ text: e.target.value })} placeholder={Number(block.level) === 4 ? "Under the subheading — e.g. one hard spot" : Number(block.level) === 3 ? "Subheading" : "Section heading (also listed in “On this page”)"} />
        </div>
      );
    case "callout":
      return (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {Object.entries(CALLOUT_TONES).map(([k, t]) => (
              <button key={k} type="button" onClick={() => onPatch({ tone: k })} style={{ ...mini, background: block.tone === k ? t.color : "#fff", color: block.tone === k ? "#fff" : t.color, borderColor: t.color }}>{t.label}</button>
            ))}
          </div>
          <input style={input} value={block.title} onChange={(e) => onPatch({ title: e.target.value })} placeholder={`Title (defaults to “${(CALLOUT_TONES[block.tone] || CALLOUT_TONES.key).label}”)`} />
          <RichArea value={block.text} onText={(text) => onPatch({ text })} rows={3} hint={false} />
        </div>
      );
    case "terms": {
      const items = block.items || [];
      const set = (j, p) => onPatch({ items: items.map((it, k) => (k === j ? { ...it, ...p } : it)) });
      return (
        <div style={{ display: "grid", gap: 8 }}>
          {items.map((it, j) => (
            <div key={j} style={{ display: "grid", gridTemplateColumns: "180px 1fr auto", gap: 6, alignItems: "start" }}>
              <input style={{ ...input, fontWeight: 800 }} value={it.term} onChange={(e) => set(j, { term: e.target.value })} placeholder="Term" />
              <textarea style={area} rows={2} value={it.text} onChange={(e) => set(j, { text: e.target.value })} placeholder="Definition" />
              <button type="button" style={{ ...mini, color: RED }} onClick={() => onPatch({ items: items.filter((_, k) => k !== j) })}>✕</button>
            </div>
          ))}
          <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={() => onPatch({ items: [...items, { term: "", text: "" }] })}>+ Term</button>
        </div>
      );
    }
    case "quiz": {
      const choices = block.choices || [];
      return (
        <div style={{ display: "grid", gap: 8 }}>
          <input style={{ ...input, fontWeight: 800 }} value={block.question} onChange={(e) => onPatch({ question: e.target.value })} placeholder="Question" />
          {choices.map((c, j) => (
            <div key={j} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="radio" checked={Number(block.answer) === j} onChange={() => onPatch({ answer: j })} title="The right answer" />
              <input style={input} value={c} onChange={(e) => onPatch({ choices: choices.map((x, k) => (k === j ? e.target.value : x)) })} placeholder={`Choice ${String.fromCharCode(65 + j)}`} />
              <button type="button" style={{ ...mini, color: RED }} disabled={choices.length <= 2} onClick={() => onPatch({ choices: choices.filter((_, k) => k !== j), answer: Math.max(0, Number(block.answer) - (j < block.answer ? 1 : 0)) })}>✕</button>
            </div>
          ))}
          <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={() => onPatch({ choices: [...choices, ""] })}>+ Choice</button>
          <textarea style={area} rows={2} value={block.explain} onChange={(e) => onPatch({ explain: e.target.value })} placeholder="Explanation shown after answering" />
        </div>
      );
    }
    case "video": {
      const id = youTubeId(block.url);
      return (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <input style={input} value={block.url} onChange={(e) => onPatch({ url: e.target.value })} placeholder="YouTube URL or video id" />
          <input style={input} value={block.caption} onChange={(e) => onPatch({ caption: e.target.value })} placeholder="Caption" />
          <div style={{ gridColumn: "span 2", fontSize: 11, fontWeight: 800, color: id ? GREEN : MUTED }}>{id ? `✓ YouTube video ${id}` : "Empty shows a “Video coming soon” placeholder."}</div>
        </div>
      );
    }
    case "image":
      return (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <input style={{ ...input, gridColumn: "span 2" }} value={block.url} onChange={(e) => onPatch({ url: e.target.value })} placeholder="Image URL" />
          <input style={input} value={block.alt} onChange={(e) => onPatch({ alt: e.target.value })} placeholder="Alt text" />
          <input style={input} value={block.caption} onChange={(e) => onPatch({ caption: e.target.value })} placeholder="Caption" />
          {block.url && <img src={block.url} alt="" style={{ gridColumn: "span 2", maxHeight: 160, objectFit: "contain", borderRadius: 8, background: "#f4f6fa" }} />}
        </div>
      );
    case "skillset": {
      const mode = block.mode === "list" || block.mode === "explore" ? block.mode : "split";
      const lines = (key, ph) => (
        <textarea style={area} rows={Math.max(3, (block[key] || []).length + 1)} value={(block[key] || []).join(NL)} onChange={(e) => onPatch({ [key]: e.target.value.split(NL) })} placeholder={ph} />
      );
      return (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div style={{ gridColumn: "span 2", display: "flex", gap: 6 }}>
            {[["explore", "Skill explorer"], ["list", "Skills list"], ["split", "Hard + Soft"]].map(([k, l]) => (
              <button key={k} type="button" onClick={() => onPatch({ mode: k })} style={{ ...mini, background: mode === k ? "#0b1f44" : "#fff", color: mode === k ? "#fff" : "#0b1f44", borderColor: "#0b1f44" }}>{l}</button>
            ))}
          </div>
          <input style={input} value={block.position || ""} onChange={(e) => onPatch({ position: e.target.value })} placeholder="Position (e.g. Wide Receiver)" />
          {mode === "explore" ? <span /> : <input style={input} value={block.skill || ""} onChange={(e) => onPatch({ skill: e.target.value })} placeholder={mode === "list" ? "Gold line (e.g. Skills)" : "Skillset (e.g. Catch Point)"} />}
          {mode === "explore" ? (
            <div style={{ gridColumn: "span 2", display: "grid", gap: 8 }}>
              {(block.skills || []).map((sk, j) => {
                const skills = block.skills || [];
                const setSk = (p) => onPatch({ skills: skills.map((x, k) => (k === j ? { ...x, ...p } : x)) });
                return (
                  <div key={j} style={{ border: "1px solid #e3e8ef", borderRadius: 8, padding: 8, display: "grid", gridTemplateColumns: "auto 1fr 1fr auto", gap: 6, alignItems: "start" }}>
                    <input type="radio" checked={Number(block.start) === j} onChange={() => onPatch({ start: j })} title="Opens on this skill" style={{ marginTop: 10 }} />
                    <input style={{ ...input, fontWeight: 800 }} value={sk.name || ""} onChange={(e) => setSk({ name: e.target.value })} placeholder="Skill (e.g. Release)" />
                    <input style={input} value={sk.result || ""} onChange={(e) => setSk({ result: e.target.value })} placeholder={`Bottom line (default “${sk.name || "Skill"} Ability”)`} />
                    <button type="button" style={{ ...mini, color: RED }} onClick={() => onPatch({ skills: skills.filter((_, k) => k !== j), start: 0 })}>✕</button>
                    <span />
                    <textarea style={area} rows={Math.max(3, (sk.hard || []).length + 1)} value={(sk.hard || []).join(NL)} onChange={(e) => setSk({ hard: e.target.value.split(NL) })} placeholder="Hard spots, one per line" />
                    <textarea style={area} rows={Math.max(3, (sk.soft || []).length + 1)} value={(sk.soft || []).join(NL)} onChange={(e) => setSk({ soft: e.target.value.split(NL) })} placeholder="Soft spots, one per line" />
                  </div>
                );
              })}
              <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={() => onPatch({ skills: [...(block.skills || []), { name: "", hard: [""], soft: [""] }] })}>+ Skill</button>
            </div>
          ) : mode === "list" ? (
            <>
              <div style={{ gridColumn: "span 2" }}>{lines("items", "Skills, one per line")}</div>
              <input style={input} value={block.highlight || ""} onChange={(e) => onPatch({ highlight: e.target.value })} placeholder="Highlight one skill (optional, exact text)" />
              <span />
            </>
          ) : (
            <>
              {lines("hard", "Hard spots, one per line")}
              {lines("soft", "Soft spots, one per line")}
            </>
          )}
          <input style={input} value={block.label || ""} onChange={(e) => onPatch({ label: e.target.value })} placeholder="Small label on top (optional)" />
          <input style={input} value={block.note || ""} onChange={(e) => onPatch({ note: e.target.value })} placeholder="Caption under it (optional)" />
        </div>
      );
    }
    case "traits":
      return (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", gap: 6 }}>
            {[["hard", "Hard (blue)", "#0a56a5"], ["soft", "Soft (gold)", "#d48806"]].map(([k, l, c]) => (
              <button key={k} type="button" onClick={() => onPatch({ tone: k })} style={{ ...mini, background: (block.tone || "hard") === k ? c : "#fff", color: (block.tone || "hard") === k ? "#fff" : c, borderColor: c }}>{l}</button>
            ))}
          </div>
          <input style={input} value={block.title || ""} onChange={(e) => onPatch({ title: e.target.value })} placeholder="Label (e.g. Hard spots)" />
          <textarea style={area} rows={Math.max(3, (block.items || []).length + 1)} value={(block.items || []).join("\n")} onChange={(e) => onPatch({ items: e.target.value.split("\n") })} placeholder="One trait per line" />
          <input style={input} value={block.note || ""} onChange={(e) => onPatch({ note: e.target.value })} placeholder="Footnote (optional, e.g. for a * item)" />
        </div>
      );
    case "spots": {
      const views = block.views || [];
      const set = (j, p) => onPatch({ views: views.map((v, k) => (k === j ? { ...v, ...p } : v)) });
      const num = (v) => Math.max(0, Math.min(10, Math.round(Number(v) || 0)));
      return (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <input style={input} value={block.title || ""} onChange={(e) => onPatch({ title: e.target.value })} placeholder="Title (optional)" />
            <input style={input} value={block.caption || ""} onChange={(e) => onPatch({ caption: e.target.value })} placeholder="Caption (optional)" />
          </div>
          {views.map((v, j) => (
            <div key={j} style={{ display: "grid", gridTemplateColumns: "auto 1fr 70px 70px auto", gap: 6, alignItems: "start" }}>
              <input type="radio" checked={Number(block.start) === j} onChange={() => onPatch({ start: j })} title="Opens on this view" style={{ marginTop: 10 }} />
              <div style={{ display: "grid", gap: 6 }}>
                <input style={{ ...input, fontWeight: 800 }} value={v.label} onChange={(e) => set(j, { label: e.target.value })} placeholder="View name" />
                <textarea style={area} rows={2} value={v.note || ""} onChange={(e) => set(j, { note: e.target.value })} placeholder="What this view shows" />
              </div>
              <label style={{ fontSize: 11, fontWeight: 800, color: MUTED }}>Hard<input style={input} type="number" min={0} max={10} value={v.hard} onChange={(e) => set(j, { hard: num(e.target.value) })} /></label>
              <label style={{ fontSize: 11, fontWeight: 800, color: MUTED }}>Soft<input style={input} type="number" min={0} max={10} value={v.soft} onChange={(e) => set(j, { soft: num(e.target.value) })} /></label>
              <button type="button" style={{ ...mini, color: RED }} onClick={() => onPatch({ views: views.filter((_, k) => k !== j), start: 0 })}>✕</button>
            </div>
          ))}
          <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={() => onPatch({ views: [...views, { label: "", hard: 5, soft: 5, note: "" }] })}>+ View</button>
          <div style={{ fontSize: 11, color: MUTED }}>Hard and soft are out of 10: floor = hard + soft, ceiling = hard + 10. ● = the view it opens on. “Build your own” sliders are always added.</div>
        </div>
      );
    }
    case "sim":
      return <SimFields block={block} onPatch={onPatch} />;
    default:
      return null;
  }
}

// ── The sim block's configurator ──
function SimFields({ block, onPatch }) {
  const [preview, setPreview] = useState(false);
  const [json, setJson] = useState(null); // the Advanced editor's text while open
  const [jsonErr, setJsonErr] = useState("");
  const setup = block.setup || {};
  const rot = Array.isArray(block.rotate) && block.rotate.length ? block.rotate : null;
  const play = OFFENSE_PLAYS[setup.play] || OFFENSE_PLAYS.insideZone;
  const setSetup = (p) => {
    const next = { ...setup, ...p };
    const pl = OFFENSE_PLAYS[next.play];
    if (pl && !pl.formations.includes(next.formation)) next.formation = pl.formations[0];
    const calls = coveragesFor(next.front);
    if (!calls.includes(next.coverage)) next.coverage = calls[0];
    onPatch({ setup: next, rotate: null });
  };
  const sel = (v, opts, on) => (
    <select style={input} value={v ?? ""} onChange={(e) => on(e.target.value)}>
      {Object.entries(opts).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
  const plays = Object.fromEntries(Object.entries(OFFENSE_PLAYS).map(([k, p]) => [k, `${p.label} (${p.type})`]));
  const forms = Object.fromEntries(play.formations.map((f) => [f, FORMATIONS[f]?.label || f]));
  const covs = Object.fromEntries(coveragesFor(setup.front || "over").map((c) => [c, COVERAGES[c]]));
  const openJson = () => { setJson(JSON.stringify({ setup: block.setup, rotate: block.rotate || null }, null, 2)); setJsonErr(""); };
  const applyJson = () => {
    try {
      const v = JSON.parse(json);
      if (!v.setup || !OFFENSE_PLAYS[v.setup.play]) throw new Error("setup.play must be a sim play key");
      onPatch({ setup: v.setup, rotate: Array.isArray(v.rotate) && v.rotate.length ? v.rotate : null });
      setJson(null);
    } catch (e) {
      setJsonErr(e.message);
    }
  };
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
        <Field name="Title on the card" span={2}><input style={input} value={block.label || ""} onChange={(e) => onPatch({ label: e.target.value })} placeholder="Defaults to the play · front · coverage" /></Field>
        <Field name="Mode">{sel(block.mode, { play: "Play it (loops)", diagram: "Diagram (pre-snap)" }, (v) => onPatch({ mode: v }))}</Field>
        <Field name="Taught to">{sel(block.juice || "", { O: "Offense (offense juiced)", D: "Defense (defense juiced)", "": "Neutral" }, (v) => onPatch({ juice: v }))}</Field>

        {rot ? (
          <div style={{ gridColumn: "span 4", fontSize: 12.5, fontWeight: 700, color: INK, background: "#fff7e6", border: "1px solid #f3d9a4", borderRadius: 7, padding: "8px 10px" }}>
            Rotates through {rot.length} setups, one per rep (edit them in Advanced).{" "}
            <button type="button" style={mini} onClick={() => onPatch({ rotate: null, setup: { ...rot[0] } })}>Use only the first</button>
          </div>
        ) : (
          <>
            <Field name="Play" span={2}>{sel(setup.play, plays, (v) => setSetup({ play: v }))}</Field>
            <Field name="Formation">{sel(setup.formation, forms, (v) => setSetup({ formation: v }))}</Field>
            <Field name="Front">{sel(setup.front, FRONTS, (v) => setSetup({ front: v }))}</Field>
            <Field name="Coverage">{sel(setup.coverage, covs, (v) => setSetup({ coverage: v }))}</Field>
            <Field name="Read end">{sel(setup.readEnd || "random", { random: "Random", sit: "Sits", crash: "Crashes" }, (v) => setSetup({ readEnd: v }))}</Field>
            <Field name="Seed (same rep every loop)"><input style={input} value={setup.seed ?? ""} onChange={(e) => setSetup({ seed: e.target.value === "" ? undefined : Number(e.target.value) || 0 })} placeholder="Random" /></Field>
          </>
        )}
        <Field name="Back's track">{sel(block.run || "read", { read: "Read it", bang: "Bang", bend: "Bend", bounce: "Bounce" }, (v) => onPatch({ run: v }))}</Field>
        <Field name="Overlay (pre-snap explainer)" span={2}>{sel(block.overlay || "", SIM_OVERLAYS, (v) => onPatch({ overlay: v }))}</Field>
        <Field name="Play art (pre-snap)">{sel(block.art || "none", { none: "None", offense: "Offense", defense: "Defense", both: "Both" }, (v) => onPatch({ art: v }))}</Field>
        <Field name="Speed">{sel(String(block.speed || 0.5), { 0.5: "Half speed", 1: "Full speed" }, (v) => onPatch({ speed: Number(v) }))}</Field>
        {play.type === "pass" && block.mode !== "diagram" && (
          <Field name="End rep after (s)"><input style={input} type="number" step={0.2} min={1} value={block.cut ?? 3.2} onChange={(e) => onPatch({ cut: Number(e.target.value) || 3.2 })} /></Field>
        )}
        <Field name="Field caption (kicker)" span={play.type === "pass" && block.mode !== "diagram" ? 1 : 2}><input style={input} value={block.kicker || ""} onChange={(e) => onPatch({ kicker: e.target.value })} placeholder="e.g. The Blocking" /></Field>
        <Field name="What to watch" span={2}><input style={input} value={block.watch || ""} onChange={(e) => onPatch({ watch: e.target.value })} placeholder="Shown on the field during the live rep and under the card" /></Field>
      </div>
      {play.type === "pass" && block.mode !== "diagram" && (
        <div style={{ fontSize: 11.5, color: "#9a5d00", fontWeight: 700 }}>The sim's autopilot doesn't throw yet — pass demos show the routes developing, then reset. Diagram mode with offense art works well for pass concepts.</div>
      )}
      {block.overlay && play.type === "pass" && (
        <div style={{ fontSize: 11.5, color: "#9a5d00", fontWeight: 700 }}>Overlays draw from the zone blocking call — they only show on run plays.</div>
      )}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" style={{ ...mini, background: preview ? INK : "#fff", color: preview ? "#fff" : INK }} onClick={() => setPreview((p) => !p)}>{preview ? "Hide preview" : "▶ Preview demo"}</button>
        <button type="button" style={mini} onClick={() => (json == null ? openJson() : setJson(null))}>{json == null ? "Advanced (JSON)" : "Close Advanced"}</button>
      </div>
      {json != null && (
        <div>
          <textarea style={{ ...area, fontFamily: "Consolas, monospace", fontSize: 12 }} rows={12} value={json} onChange={(e) => setJson(e.target.value)} />
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4 }}>
            <button type="button" style={btn(BLUE, true)} onClick={applyJson}>Apply</button>
            <span style={{ fontSize: 11, color: jsonErr ? RED : MUTED, fontWeight: 700 }}>{jsonErr || "setup: { play, formation, front, coverage, readEnd, seed, fits } · rotate: a list of setups (each may have its own run)"}</span>
          </div>
        </div>
      )}
      {preview && (
        <Suspense fallback={<div style={{ height: 300, background: "#0b1220", borderRadius: 12 }} />}>
          <div style={{ maxWidth: 720 }}><SimDemo spec={block} compact /></div>
        </Suspense>
      )}
    </div>
  );
}
