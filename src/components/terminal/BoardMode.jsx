// src/components/terminal/BoardMode.jsx — the Scouting Terminal's Board
// mode: the user's real Whiteboard (whiteboards/{uid}_{class}, the doc
// /whiteboard edits), full width, every change saved as it's made.
//   - Whiteboard: rounds down, the nine position groups across. Drag a card
//     within its position column (any round). Click a position's header for
//     the bigger view.
//   - Big Board: every position ranked together, round by round, in its own
//     scroll box with round chips to jump between rounds — drag to reorder
//     or move between rounds.
//   - One position (from a header): its Player Bank on the left and its
//     rounds on the right, each scrolling on its own — drag between them.
// Share: the Whiteboard's own graphic dialog (pages/Whiteboard.js
// ShareGraphicDialog — Top 5 / Top 10 / full list, Risers, Sleepers …) on
// the whole board or, in a position's view, that position.
// Clicking a player opens a card with the user's evaluation of him, then
// Scout him (the terminal's Scout mode) or his player page.
// Moves are utils/scoutTerminal.js moveInGroup / moveInBig (pure, tested).
// "Update from grades" (fitToGrades, as on /whiteboard) puts every graded
// player in his grade's round, Round 1 ordered Early / Middle / Late 1st.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DndContext, DragOverlay, PointerSensor, TouchSensor, closestCenter, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { T, GradePill, Face, fmtDateTime } from "./theme";
import {
  BOARD_POSITIONS, BOARD_ROUNDS, LOCKED_BOARD_CLASSES, GRADE_OPTIONS, boardGroup, boardSpot, espnHeadshot, loadBoard,
  boardBaseline, fitToGrades, loadClassPlayers, moveInBig, moveInGroup, roundOrder, saveBoard, schoolLook, tsMs,
} from "../../utils/scoutTerminal";
import { isUnreleasedYear } from "../../utils/prospectYears";
import { ShareGraphicDialog } from "../../pages/Whiteboard";

const POS_COLORS = { QB: "#4f7cff", RB: "#e5484d", WR: "#30a46c", TE: "#f76b15", OL: "#c9a227", EDGE: "#a855f7", DL: "#12a594", LB: "#3e63dd", DB: "#e93d82" };
const roundLabel = (r) => (r === "UDFA" ? "UDFA" : r.replace("ROUND", "Round"));
const BANK = "BANK";
const gradeRank = (g) => { const i = GRADE_OPTIONS.indexOf(g); return i < 0 ? 99 : i === 0 ? 50 : i; };

// ── A draggable card ──
function Card({ id, p, grade, marker, rank, big, disabled, onOpen, accent }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} onClick={() => onOpen(id)}
      style={{
        transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1,
        display: "flex", alignItems: "center", gap: big ? 12 : 8, padding: big ? "10px 14px" : "6px 8px",
        background: big ? T.panel2 : "rgba(255,255,255,.035)", borderRadius: big ? 12 : 9, cursor: disabled ? "pointer" : "grab",
        boxShadow: accent ? `inset 3px 0 0 ${accent}` : "none", touchAction: disabled ? "auto" : "none", userSelect: "none",
      }}>
      {rank != null && <span style={{ fontSize: big ? 13 : 11, color: T.faint, width: big ? 26 : 20, textAlign: "right", flex: "0 0 auto", fontWeight: 600 }}>{rank}</span>}
      <GradePill grade={grade} size="sm" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: big ? 14.5 : 12.5, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: T.text }}>
          {big ? `${p.first} ${p.last}` : `${p.first ? `${p.first[0]}. ` : ""}${p.last}`}
        </div>
        <div style={{ fontSize: big ? 12.5 : 11, color: T.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {big && <span style={{ color: POS_COLORS[boardGroup(p.pos)] || T.dim, fontWeight: 700 }}>{p.pos} · </span>}{p.school}
        </div>
      </div>
      {marker?.starred && <span style={{ color: T.gold, fontSize: 12 }}>★</span>}
      {marker?.flagged && <span style={{ color: T.red, fontSize: 12 }}>⚑</span>}
    </div>
  );
}

// A drop area (an empty round still takes a drop).
function Zone({ id, items, children, style }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <SortableContext id={id} items={items} strategy={verticalListSortingStrategy}>
      <div ref={setNodeRef} style={{ ...style, background: isOver ? "rgba(246,162,29,.06)" : style?.background, transition: "background .12s" }}>{children}</div>
    </SortableContext>
  );
}

// ── The player card popup ──
function PlayerPopup({ p, ev, cls, isAdmin, onClose, onScout, listMenu }) {
  const [face, setFace] = useState("");
  const [logo, setLogo] = useState("");
  useEffect(() => {
    let live = true;
    schoolLook(p.school).then((l) => { if (live) setLogo(l.logo); });
    if (p.wd) getDoc(doc(db, "playerPhotos", p.key)).then((d) => { if (live) setFace(d.data()?.headshot?.url || espnHeadshot(d.data()?.headshot?.espnId)); }).catch(() => {});
    else setFace(espnHeadshot(p.cfbd));
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { live = false; window.removeEventListener("keydown", onKey); };
  }, [p, onClose]);
  const canSeePage = p.wd && p.slug && (!isUnreleasedYear(cls) || isAdmin);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(3,5,10,.72)", backdropFilter: "blur(4px)", zIndex: 60, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`${p.first} ${p.last}`} style={{ width: "min(520px, 100%)", maxHeight: "86vh", overflowY: "auto", background: T.panel, borderRadius: 20, boxShadow: "0 30px 80px rgba(0,0,0,.6)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "22px 22px 16px" }}>
          <Face src={face} logo={logo} name={`${p.first} ${p.last}`} size={72} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: T.head, fontSize: 34, lineHeight: 0.95, letterSpacing: ".02em" }}>{p.first} {p.last}</div>
            <div style={{ fontSize: 13.5, color: T.dim, marginTop: 6 }}><b style={{ color: T.text }}>{p.pos}</b> · {p.school} · {cls} class</div>
          </div>
          <GradePill grade={ev?.grade} />
          <button type="button" onClick={onClose} className="st-btn st-btn-ghost" aria-label="Close" style={{ minHeight: 32, padding: "0 10px", alignSelf: "flex-start" }}>✕</button>
        </div>
        <div style={{ padding: "0 22px 22px", display: "flex", flexDirection: "column", gap: 14 }}>
          {!ev ? (
            <div style={{ color: T.dim, fontSize: 14, background: T.panel2, borderRadius: 12, padding: 16 }}>You haven't evaluated him yet.</div>
          ) : (
            <>
              {(ev.strengths?.length > 0 || ev.weaknesses?.length > 0) && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {[["Strengths", ev.strengths, T.str], ["Weaknesses", ev.weaknesses, T.weak]].map(([l, list, c]) => (
                    <div key={l}>
                      <div className="st-label" style={{ color: c, marginBottom: 6 }}>{l}</div>
                      {(list || []).length ? list.map((t) => <div key={t} style={{ fontSize: 13.5, color: T.text, padding: "2px 0" }}>{t}</div>) : <div style={{ fontSize: 13, color: T.faint }}>–</div>}
                    </div>
                  ))}
                </div>
              )}
              {ev.nflFit && <div style={{ fontSize: 13.5 }}><span className="st-label">NFL fit </span>{ev.nflFit}</div>}
              {ev.evaluation && <div style={{ fontSize: 14, lineHeight: 1.6, color: T.text, whiteSpace: "pre-wrap", maxHeight: 220, overflow: "hidden", maskImage: ev.evaluation.length > 600 ? "linear-gradient(180deg,#000 75%,transparent)" : "none" }}>{ev.evaluation}</div>}
              <div style={{ fontSize: 12.5, color: T.faint }}>
                {(ev.gameNotes || []).length ? `${ev.gameNotes.length} game note${ev.gameNotes.length === 1 ? "" : "s"} · ` : ""}{ev.updatedAt ? `Saved ${fmtDateTime(tsMs(ev.updatedAt))}` : ""}
              </div>
            </>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button type="button" className="st-btn st-btn-gold" style={{ flex: 1, minHeight: 42 }} onClick={() => onScout(p.key)}>{ev ? "Open in Scout" : "Scout him"}</button>
            {canSeePage && <a href={`/player/${p.slug}`} className="st-btn" style={{ flex: 1, minHeight: 42 }}>Player page</a>}
          </div>
          {listMenu && <div style={{ display: "flex", justifyContent: "center" }}>{listMenu(p.key, p, "left")}</div>}
        </div>
      </div>
    </div>
  );
}

// Round chips that scroll a box to that round's section.
function RoundJump({ boxRef, counts }) {
  const go = (r) => {
    const box = boxRef.current;
    const el = box?.querySelector(`[data-round="${r}"]`);
    if (box && el) box.scrollTo({ top: el.offsetTop - box.offsetTop - 6, behavior: "smooth" });
  };
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {BOARD_ROUNDS.map((r) => (
        <button key={r} type="button" className="st-chip" onClick={() => go(r)} style={{ padding: "6px 11px" }}>
          {r === "UDFA" ? "UDFA" : `R${r.replace("ROUND ", "")}`}
          <span style={{ color: T.faint, fontSize: 11.5 }}>{counts[r] || 0}</span>
        </button>
      ))}
    </div>
  );
}

export default function BoardMode({ uid, owner, isAdmin, classes, cls, setCls, myEvals, onScout, onBoardChange, listMenu }) {
  const [sharePos, setSharePos] = useState(null);
  const bigRef = useRef(null);
  const focusRef = useRef(null);
  const [bankText, setBankText] = useState("");
  const [board, setBoard] = useState(null);
  const [players, setPlayers] = useState(null);
  const [view, setView] = useState("grid"); // grid | big | a position
  const [status, setStatus] = useState("");
  const [popup, setPopup] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const saveTimer = useRef(null);
  const pending = useRef(null);
  const locked = LOCKED_BOARD_CLASSES.includes(cls);

  useEffect(() => {
    let live = true;
    setBoard(null); setPlayers(null);
    Promise.all([loadBoard(uid, cls), loadClassPlayers(cls).catch(() => [])]).then(([b, ps]) => {
      if (!live) return;
      setBoard(b); setPlayers(ps);
    }).catch(() => { if (live) setStatus("Couldn't load your board."); });
    return () => { live = false; };
  }, [uid, cls]);

  // Flush a pending save when leaving the class / mode.
  const flush = useCallback(async () => {
    clearTimeout(saveTimer.current);
    const b = pending.current;
    if (!b) return;
    pending.current = null;
    setStatus("Saving…");
    try {
      const saved = await saveBoard(uid, b.cls, b.board);
      onBoardChange?.(b.cls, saved);
      setStatus("Saved");
    } catch (e) { console.error(e); setStatus("Couldn't save — try again"); }
  }, [uid, onBoardChange]);
  useEffect(() => () => { flush(); }, [cls]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (next) => {
    setBoard(next);
    pending.current = { cls, board: next };
    setStatus("Saving…");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 600);
  };

  const byKey = useMemo(() => {
    const m = new Map((players || []).map((p) => [p.key, p]));
    Object.entries(board?.prospects || {}).forEach(([k, x]) => { if (!m.has(k)) m.set(k, { key: k, first: x.First || "", last: x.Last || "", pos: x.Position || "", school: x.School || "", cls, wd: false, cfbd: x.cfbd }); });
    return m;
  }, [players, board?.prospects, cls]);
  const known = (id) => byKey.has(id);
  const gradeOf = (k) => myEvals[k]?.grade || "";
  const ranks = useMemo(() => {
    const out = new Map();
    if (!board) return out;
    let n = 0;
    BOARD_ROUNDS.forEach((r) => roundOrder(board, r).filter(known).forEach((id) => out.set(id, ++n)));
    return out;
  }, [board, byKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const focus = BOARD_POSITIONS.includes(view) ? view : null;
  const bank = useMemo(() => {
    if (!focus || !board || !players) return [];
    const q = bankText.trim().toLowerCase();
    return players.filter((p) => boardGroup(p.pos) === focus && !boardSpot(board, p.key) && (!q || `${p.first} ${p.last} ${p.school}`.toLowerCase().includes(q)))
      .sort((a, b) => gradeRank(gradeOf(a.key)) - gradeRank(gradeOf(b.key)) || a.last.localeCompare(b.last))
      .map((p) => p.key);
  }, [focus, board, players, myEvals, bankText]); // eslint-disable-line react-hooks/exhaustive-deps

  // The whole-class Whiteboard's bank, under the grid: each position's
  // unplaced players, best grade first (the first GRID_BANK unless searched).
  const GRID_BANK = 40;
  const gridBank = useMemo(() => {
    const out = Object.fromEntries(BOARD_POSITIONS.map((pos) => [pos, []]));
    if (view !== "grid" || !board || !players) return out;
    const q = bankText.trim().toLowerCase();
    players.forEach((p) => {
      const g = boardGroup(p.pos);
      if (out[g] && !boardSpot(board, p.key) && (!q || `${p.first} ${p.last} ${p.school}`.toLowerCase().includes(q))) out[g].push(p);
    });
    BOARD_POSITIONS.forEach((pos) => { out[pos] = out[pos].sort((a, b) => gradeRank(gradeOf(a.key)) - gradeRank(gradeOf(b.key)) || a.last.localeCompare(b.last)).map((p) => p.key); });
    return out;
  }, [view, board, players, myEvals, bankText]); // eslint-disable-line react-hooks/exhaustive-deps

  // Container id → its list, for the current view.
  const lists = useMemo(() => {
    const m = new Map();
    if (!board) return m;
    if (view === "grid") {
      BOARD_ROUNDS.forEach((r) => BOARD_POSITIONS.forEach((pos) => m.set(`${r}|${pos}`, board.board[r][pos].filter(known))));
      BOARD_POSITIONS.forEach((pos) => m.set(`${BANK}|${pos}`, gridBank[pos].slice(0, GRID_BANK)));
    }
    else if (view === "big") BOARD_ROUNDS.forEach((r) => m.set(`${r}|BIG`, roundOrder(board, r).filter(known)));
    else if (focus) {
      BOARD_ROUNDS.forEach((r) => m.set(`${r}|F`, board.board[r][focus].filter(known)));
      m.set(`${BANK}|F`, bank);
    }
    return m;
  }, [board, view, focus, bank, gridBank, byKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const containerOf = (id) => {
    if (lists.has(id)) return id;
    for (const [c, ids] of lists) if (ids.includes(id)) return c;
    return null;
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
  );
  const onDragEnd = ({ active, over }) => {
    setActiveId(null);
    if (!over || locked) return;
    const key = String(active.id);
    const p = byKey.get(key);
    const to = containerOf(String(over.id));
    if (!p || !to) return;
    const list = lists.get(to) || [];
    const overIdx = lists.has(String(over.id)) ? list.length : list.indexOf(String(over.id));
    const [round, kind] = to.split("|");
    const group = boardGroup(p.pos);
    if (view === "grid") {
      if (kind !== group) return; // a WR stays in the WR column
      // Into the bank: off the board.
      change(round === BANK ? moveInGroup(board, key, group, null, 0) : moveInGroup(board, key, group, round, overIdx));
    } else if (view === "big") {
      change(moveInBig(board, key, group, round, overIdx));
    } else {
      change(moveInGroup(board, key, group, round === BANK ? null : round, round === BANK ? 0 : overIdx));
    }
  };

  const updateFromGrades = () => {
    if (locked || !board || !players) return;
    const fit = fitToGrades(board, [...byKey.values()], gradeOf);
    if (!fit.graded) { window.alert(`You haven't graded anyone in the ${cls} class yet.`); return; }
    if (fit.same) { window.alert("Your board already matches your grades."); return; }
    if (!window.confirm(`Update your ${cls} board from your grades?\n\n${fit.graded} graded player${fit.graded === 1 ? "" : "s"} go to the round you graded them (${fit.moved} change round), from your board and the Player Bank. Round 1 is ordered Early, Middle, then Late 1st; players with the same grade keep the order you had them in. Ungraded and Watchlist players stay where they are, after the graded ones.\n\nThis saves right away.`)) return;
    change(fit.board);
  };

  const open = (id) => setPopup(id);
  const closePopup = useCallback(() => setPopup(null), []);
  const activeP = activeId ? byKey.get(activeId) : null;
  const card = (id, opts = {}) => {
    const p = byKey.get(id);
    return p ? <Card key={id} id={id} p={p} grade={gradeOf(id)} marker={board.markers[id]} disabled={locked} onOpen={open} {...opts} /> : null;
  };
  const placed = ranks.size;

  // What the share dialog reads, in /whiteboard's shapes.
  const share = useMemo(() => {
    if (!sharePos || !board) return null;
    const playerById = new Map([...byKey].map(([k, p]) => [k, { id: k, First: p.first, Last: p.last, School: p.school, Position: boardGroup(p.pos) }]));
    const bigLists = Object.fromEntries(BOARD_ROUNDS.map((r) => [r, roundOrder(board, r).filter(known)]));
    const placedByPos = Object.fromEntries(BOARD_POSITIONS.map((pos) => [pos, BOARD_ROUNDS.reduce((n, r) => n + board.board[r][pos].filter(known).length, 0)]));
    return { playerById, bigLists, placedByPos, baseline: boardBaseline(board) };
  }, [sharePos, board, byKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div className="st-seg">
          {classes.map((c) => <button key={c} type="button" className={c === cls ? "on" : ""} onClick={() => { flush(); setCls(c); }}>{c}</button>)}
        </div>
        <div className="st-seg">
          <button type="button" className={view === "grid" ? "on" : ""} onClick={() => setView("grid")}>Whiteboard</button>
          <button type="button" className={view === "big" ? "on" : ""} onClick={() => setView("big")}>Big Board</button>
          {focus && <button type="button" className="on">{focus}</button>}
        </div>
        <div style={{ flex: 1 }} />
        {board && players && !locked && (
          <button type="button" className="st-btn" onClick={updateFromGrades} title="Put every graded player in the round you graded him, Round 1 ordered Early / Middle / Late 1st">
            Update from grades
          </button>
        )}
        {board && (
          <button type="button" className="st-btn st-btn-gold" disabled={!placed} onClick={() => setSharePos(focus || "ALL")} title="Make a graphic of your board">
            Share {focus || (view === "big" ? "Big Board" : "graphic")}
          </button>
        )}
        <span style={{ fontSize: 13, color: status.startsWith("Couldn't") ? T.red : T.faint }}>{locked ? "View only — this draft is done" : status || `${placed} on the board`}</span>
      </div>

      {!board || !players ? (
        <div className="st-live" style={{ color: T.dim, padding: 20 }}>Loading your {cls} board…</div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={({ active }) => setActiveId(String(active.id))} onDragCancel={() => setActiveId(null)} onDragEnd={onDragEnd}>
          {view === "grid" && (
            <div style={{ overflowX: "auto", background: T.panel, borderRadius: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: `88px repeat(${BOARD_POSITIONS.length}, minmax(150px, 1fr))`, minWidth: 88 + 156 * BOARD_POSITIONS.length }}>
                <div />
                {BOARD_POSITIONS.map((pos) => (
                  <button key={pos} type="button" onClick={() => setView(pos)} title={`Open the ${pos} board`} className="st-row" style={{ border: 0, background: "transparent", color: T.text, padding: "14px 10px 10px", textAlign: "left", borderBottom: `2px solid ${POS_COLORS[pos]}`, fontWeight: 700, fontSize: 14, display: "flex", justifyContent: "space-between" }}>
                    {pos}<span style={{ color: T.faint, fontWeight: 500, fontSize: 12 }}>{BOARD_ROUNDS.reduce((n, r) => n + board.board[r][pos].filter(known).length, 0)} ↗</span>
                  </button>
                ))}
                {BOARD_ROUNDS.map((r) => (
                  <React.Fragment key={r}>
                    <div style={{ padding: "12px 10px", fontSize: 12.5, fontWeight: 700, color: T.dim, borderTop: `1px solid ${T.line}` }}>{roundLabel(r)}</div>
                    {BOARD_POSITIONS.map((pos) => {
                      const id = `${r}|${pos}`;
                      const ids = lists.get(id) || [];
                      return (
                        <Zone key={pos} id={id} items={ids} style={{ borderTop: `1px solid ${T.line}`, borderLeft: `1px solid ${T.line}`, padding: 6, minHeight: 48, display: "flex", flexDirection: "column", gap: 4 }}>
                          {ids.map((k) => card(k))}
                        </Zone>
                      );
                    })}
                  </React.Fragment>
                ))}
                {/* The bank: drag up into a round, or down to take him off. */}
                <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 12, padding: "14px 10px 10px", borderTop: `2px solid ${T.line2}`, background: T.panel2 }}>
                  <span style={{ fontFamily: T.head, fontSize: 22, letterSpacing: ".04em" }}>Player Bank</span>
                  <span style={{ fontSize: 12.5, color: T.faint }}>{BOARD_POSITIONS.reduce((n, pos) => n + gridBank[pos].length, 0)} not on your board · drag up to place</span>
                  <div style={{ flex: 1 }} />
                  <input value={bankText} onChange={(e) => setBankText(e.target.value)} placeholder="Find a player" style={{ width: 240, padding: "7px 12px", fontSize: 13 }} />
                </div>
                <div style={{ padding: "12px 10px", fontSize: 12.5, fontWeight: 700, color: T.dim, background: T.panel2 }}>Bank</div>
                {BOARD_POSITIONS.map((pos) => {
                  const id = `${BANK}|${pos}`;
                  const ids = lists.get(id) || [];
                  const more = gridBank[pos].length - ids.length;
                  return (
                    <Zone key={pos} id={id} items={ids} style={{ borderLeft: `1px solid ${T.line}`, padding: 6, minHeight: 60, maxHeight: 420, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4, background: T.panel2 }}>
                      {ids.map((k) => card(k))}
                      {more > 0 && <button type="button" onClick={() => setView(pos)} className="st-btn st-btn-ghost" style={{ minHeight: 28, fontSize: 12 }}>+{more} more · open {pos}</button>}
                      {!ids.length && <div style={{ color: T.faint, fontSize: 12, padding: 6 }}>{bankText ? "No match" : "All placed"}</div>}
                    </Zone>
                  );
                })}
              </div>
            </div>
          )}

          {view === "big" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 820 }}>
              <RoundJump boxRef={bigRef} counts={Object.fromEntries(BOARD_ROUNDS.map((r) => [r, (lists.get(`${r}|BIG`) || []).length]))} />
              <div ref={bigRef} className="st-scroll" style={{ height: "calc(100vh - 250px)", minHeight: 420, display: "flex", flexDirection: "column", gap: 14, paddingRight: 6 }}>
                {BOARD_ROUNDS.map((r) => {
                  const id = `${r}|BIG`;
                  const ids = lists.get(id) || [];
                  return (
                    <div key={r} data-round={r} className="st-card" style={{ padding: 14, flex: "0 0 auto" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", padding: "2px 4px 10px" }}>
                        <span style={{ fontFamily: T.head, fontSize: 22, letterSpacing: ".04em" }}>{roundLabel(r)}</span>
                        <span style={{ fontSize: 12.5, color: T.faint }}>{ids.length}</span>
                      </div>
                      <Zone id={id} items={ids} style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: 44 }}>
                        {ids.map((k) => card(k, { big: true, rank: ranks.get(k), accent: POS_COLORS[boardGroup(byKey.get(k)?.pos)] }))}
                        {ids.length === 0 && <div style={{ color: T.faint, fontSize: 13, padding: "8px 6px" }}>Drop players here</div>}
                      </Zone>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {focus && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <button type="button" className="st-btn" onClick={() => setView("grid")}>← Whiteboard</button>
                <span style={{ fontFamily: T.head, fontSize: 34, letterSpacing: ".03em", color: POS_COLORS[focus] }}>{focus}</span>
                <span style={{ fontFamily: T.head, fontSize: 34, letterSpacing: ".03em" }}>{cls}</span>
                <div style={{ flex: 1 }} />
                <div className="st-seg">
                  {BOARD_POSITIONS.map((pos) => <button key={pos} type="button" className={pos === focus ? "on" : ""} onClick={() => setView(pos)} style={{ padding: "6px 9px", fontSize: 12 }}>{pos}</button>)}
                </div>
              </div>
              <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
                {/* The bank, left — drag across to place. */}
                <div style={{ width: 360, flex: "0 0 auto", display: "flex", flexDirection: "column", gap: 10, background: T.panel, borderRadius: 16, padding: 14, height: "calc(100vh - 250px)", minHeight: 420 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "2px 4px 0" }}>
                    <span style={{ fontFamily: T.head, fontSize: 22, letterSpacing: ".04em" }}>Player Bank</span>
                    <span style={{ fontSize: 12.5, color: T.faint }}>{bank.length} · drag right to place</span>
                  </div>
                  <input value={bankText} onChange={(e) => setBankText(e.target.value)} placeholder={`Find a ${focus}`} style={{ padding: "8px 12px", fontSize: 13.5 }} />
                  <Zone id={`${BANK}|F`} items={bank} style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6, paddingRight: 4 }}>
                    {bank.map((k) => card(k, { big: true }))}
                    {bank.length === 0 && <div style={{ color: T.faint, fontSize: 13, padding: "8px 6px" }}>{bankText ? "No one matches." : `Everyone at ${focus} is on your board.`}</div>}
                  </Zone>
                </div>
                {/* The rounds, right. */}
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                  <RoundJump boxRef={focusRef} counts={Object.fromEntries(BOARD_ROUNDS.map((r) => [r, (lists.get(`${r}|F`) || []).length]))} />
                  <div ref={focusRef} className="st-scroll" style={{ height: "calc(100vh - 296px)", minHeight: 374, display: "flex", flexDirection: "column", gap: 12, paddingRight: 6 }}>
                    {(() => { let n = 0; return BOARD_ROUNDS.map((r) => {
                      const id = `${r}|F`;
                      const ids = lists.get(id) || [];
                      return (
                        <div key={r} data-round={r} className="st-card" style={{ padding: 14, flex: "0 0 auto" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", padding: "2px 4px 10px" }}>
                            <span style={{ fontFamily: T.head, fontSize: 22, letterSpacing: ".04em" }}>{roundLabel(r)}</span>
                            <span style={{ fontSize: 12.5, color: T.faint }}>{ids.length}</span>
                          </div>
                          <Zone id={id} items={ids} style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: 44 }}>
                            {ids.map((k) => card(k, { big: true, rank: ++n }))}
                            {ids.length === 0 && <div style={{ color: T.faint, fontSize: 13, padding: "8px 6px" }}>Drop players here</div>}
                          </Zone>
                        </div>
                      );
                    }); })()}
                  </div>
                </div>
              </div>
            </div>
          )}

          <DragOverlay>
            {activeP ? (
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: T.raised, borderRadius: 12, boxShadow: "0 16px 40px rgba(0,0,0,.55)", color: T.text, minWidth: 200 }}>
                <GradePill grade={gradeOf(activeId)} size="sm" />
                <span style={{ fontWeight: 700, fontSize: 14 }}>{activeP.first} {activeP.last}</span>
                <span style={{ fontSize: 12, color: T.faint }}>{activeP.pos}</span>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {sharePos && share && (
        <ShareGraphicDialog pos={sharePos} onPos={setSharePos} onClose={() => setSharePos(null)}
          board={board.board} markers={board.markers} playerById={share.playerById} placedByPos={share.placedByPos}
          bigLists={share.bigLists} shortOf={{}} classYear={cls} owner={owner || ""} uid={uid} baseline={share.baseline} />
      )}

      {popup && byKey.get(popup) && (
        <PlayerPopup p={byKey.get(popup)} ev={myEvals[popup] || null} cls={cls} isAdmin={isAdmin} onClose={closePopup}
          onScout={(k) => { setPopup(null); flush(); onScout(k); }} listMenu={listMenu} />
      )}
    </div>
  );
}
