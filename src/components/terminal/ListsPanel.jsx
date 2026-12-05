// src/components/terminal/ListsPanel.jsx — the Scouting Terminal's player
// lists (users/{uid}/scoutLists — utils/scoutTerminal.js saveList):
//   ListMenu   the "Lists" button on a player (Scout header, board popup):
//              tick the lists he's on, or start a new one with him
//   ListsMode  the Lists mode: every list down the left, the open one's
//              players one per row — drag to reorder, rename, remove, delete
import React, { useEffect, useRef, useState } from "react";
import { DndContext, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { T, GradePill, fmtDate } from "./theme";
import { moveInList, tsMs } from "../../utils/scoutTerminal";

export function ListMenu({ lists, pkey, onToggle, onCreate, align = "right" }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  const onCount = (lists || []).filter((l) => l.items.includes(pkey)).length;
  const create = () => { if (!name.trim()) return; onCreate(name.trim()); setName(""); };
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button type="button" className="st-btn" onClick={() => setOpen((o) => !o)}>
        {onCount ? `On ${onCount} list${onCount === 1 ? "" : "s"}` : "+ Add to list"}
      </button>
      {open && (
        <div style={{ position: "absolute", top: "calc(100% + 6px)", [align]: 0, zIndex: 40, width: 260, background: T.raised, borderRadius: 14, boxShadow: "0 18px 50px rgba(0,0,0,.55)", padding: 8 }}>
          {lists === null && <div className="st-live" style={{ padding: 10, color: T.dim, fontSize: 13 }}>Loading lists…</div>}
          {(lists || []).map((l) => {
            const on = l.items.includes(pkey);
            return (
              <button key={l.id} type="button" onClick={() => onToggle(l.id)} className="st-row" style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", border: 0, background: "transparent", color: T.text, borderRadius: 9, padding: "9px 10px", fontSize: 13.5 }}>
                <span style={{ width: 18, height: 18, borderRadius: 6, flex: "0 0 auto", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, background: on ? T.gold : "rgba(255,255,255,.08)", color: "#1a1100", fontWeight: 800 }}>{on ? "✓" : ""}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.name}</span>
                <span style={{ color: T.faint, fontSize: 12 }}>{l.items.length}</span>
              </button>
            );
          })}
          <div style={{ display: "flex", gap: 6, padding: 4, marginTop: 4, borderTop: lists?.length ? `1px solid ${T.line}` : 0, paddingTop: lists?.length ? 10 : 4 }}>
            <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") create(); }} placeholder="New list" style={{ flex: 1, minWidth: 0, padding: "7px 10px", fontSize: 13 }} />
            <button type="button" className="st-btn st-btn-gold" disabled={!name.trim()} onClick={create} style={{ minHeight: 32 }}>Add</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ id, i, p, grade, onOpen, onRemove }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1, display: "flex", alignItems: "center", gap: 12, background: T.panel2, borderRadius: 12, padding: "10px 12px" }}>
      <span {...attributes} {...listeners} title="Drag to reorder" style={{ cursor: "grab", color: T.faint, fontSize: 16, padding: "0 4px", touchAction: "none", userSelect: "none" }}>⋮⋮</span>
      <span style={{ width: 24, textAlign: "right", color: T.faint, fontSize: 13, fontWeight: 600 }}>{i + 1}</span>
      <GradePill grade={grade} size="sm" />
      <button type="button" onClick={() => onOpen(id)} style={{ flex: 1, minWidth: 0, border: 0, background: "transparent", color: T.text, textAlign: "left", padding: 0 }}>
        <div style={{ fontWeight: 650, fontSize: 14.5 }}>{p.First} {p.Last}</div>
        <div style={{ fontSize: 12.5, color: T.faint }}>{[p.Position, p.School, p.cls && `${p.cls} class`].filter(Boolean).join(" · ")}</div>
      </button>
      <button type="button" className="st-btn st-btn-ghost" onClick={() => onRemove(id)} aria-label="Remove from list" style={{ minHeight: 30, padding: "0 10px" }}>✕</button>
    </div>
  );
}

export function ListsMode({ lists, myEvals, onOpenPlayer, onSave, onDelete, onCreate, isMobile }) {
  const [openId, setOpenId] = useState("");
  const [name, setName] = useState("");
  const [rename, setRename] = useState(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 6 } }),
  );
  const list = (lists || []).find((l) => l.id === openId) || (lists || [])[0] || null;
  useEffect(() => { setRename(null); }, [list?.id]);
  if (lists === null) return <div className="st-live" style={{ color: T.dim, padding: 20 }}>Loading your lists…</div>;

  const create = async () => { if (!name.trim()) return; const l = await onCreate(name.trim()); setName(""); if (l?.id) setOpenId(l.id); };
  const onDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    onSave(moveInList(list, list.items.indexOf(active.id), list.items.indexOf(over.id)));
  };

  return (
    <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flexDirection: isMobile ? "column" : "row" }}>
      <aside style={{ width: isMobile ? "100%" : 300, flex: "0 0 auto", display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") create(); }} placeholder="New list name" style={{ flex: 1, minWidth: 0, padding: "9px 12px", fontSize: 14 }} />
          <button type="button" className="st-btn st-btn-gold" disabled={!name.trim()} onClick={create}>Create</button>
        </div>
        {lists.length === 0 && <div style={{ color: T.faint, fontSize: 13.5, lineHeight: 1.6, padding: 4 }}>No lists yet. Make one here, or use <b style={{ color: T.text }}>+ Add to list</b> on any player.</div>}
        {lists.map((l) => (
          <button key={l.id} type="button" onClick={() => setOpenId(l.id)} className="st-row" style={{ display: "flex", alignItems: "center", gap: 10, border: 0, borderRadius: 12, padding: "12px 14px", textAlign: "left", color: T.text, background: list?.id === l.id ? T.raised : T.panel }}>
            <span style={{ flex: 1, minWidth: 0, fontWeight: 650, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.name}</span>
            <span style={{ color: T.faint, fontSize: 12.5 }}>{l.items.length}</span>
          </button>
        ))}
      </aside>

      {list && (
        <section className="st-card" style={{ flex: 1, minWidth: 0, width: isMobile ? "100%" : undefined }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
            {rename !== null ? (
              <>
                <input autoFocus value={rename} onChange={(e) => setRename(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && rename.trim()) { onSave({ ...list, name: rename.trim() }); setRename(null); } if (e.key === "Escape") setRename(null); }} style={{ flex: 1, minWidth: 200, padding: "8px 12px", fontSize: 16 }} />
                <button type="button" className="st-btn st-btn-gold" disabled={!rename.trim()} onClick={() => { onSave({ ...list, name: rename.trim() }); setRename(null); }}>Save</button>
              </>
            ) : (
              <>
                <span style={{ fontFamily: T.head, fontSize: 32, letterSpacing: ".02em", lineHeight: 1 }}>{list.name}</span>
                <span style={{ color: T.faint, fontSize: 13 }}>{list.items.length} player{list.items.length === 1 ? "" : "s"}{list.updatedAt ? ` · updated ${fmtDate(tsMs(list.updatedAt) || list.updatedAt)}` : ""}</span>
                <div style={{ flex: 1 }} />
                <button type="button" className="st-btn st-btn-ghost" onClick={() => setRename(list.name)}>Rename</button>
                <button type="button" className="st-btn st-btn-danger" onClick={() => { if (window.confirm(`Delete "${list.name}"?`)) { onDelete(list.id); setOpenId(""); } }}>Delete</button>
              </>
            )}
          </div>
          {list.items.length === 0 && <div style={{ color: T.faint, fontSize: 14 }}>Empty. Open a player in Scout (or on your board) and use <b style={{ color: T.text }}>+ Add to list</b>.</div>}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={list.items} strategy={verticalListSortingStrategy}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {list.items.map((k, i) => (
                  <Row key={k} id={k} i={i} p={list.players?.[k] || { First: k }} grade={myEvals[k]?.grade || ""} onOpen={onOpenPlayer}
                    onRemove={(id) => { const players = { ...(list.players || {}) }; delete players[id]; onSave({ ...list, items: list.items.filter((x) => x !== id), players }); }} />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </section>
      )}
    </div>
  );
}
