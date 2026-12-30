// src/hoops/admin/AdminBoard.jsx — hand-order a class. Until the first move
// it's in grade order; "Back to grade order" clears the hand order.
import { useState } from "react";
import { saveBoard, useHoops } from "../lib/data";
import { CLASSES, positionText } from "../lib/constants";
import { Empty, GradeBadge, Notice, PlayerLink, PotentialBadge, SchoolLogo, SortableList } from "../kit";

export default function AdminBoard() {
  const { boardFor, boards, putBoard } = useHoops();
  const [year, setYear] = useState(CLASSES[0]);
  const [error, setError] = useState("");
  const list = boardFor(year);
  const hand = !!boards[year]?.order?.length;
  const save = async (order) => {
    const before = boards[year]?.order || [];
    putBoard(year, order); setError("");
    try { await saveBoard(year, order); } catch { putBoard(year, before); setError("That move didn't save. Try again."); }
  };
  return (
    <>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        {CLASSES.map((c) => <button type="button" key={c} className={`hp-pill${c === year ? " on" : ""}`} aria-pressed={c === year} onClick={() => setYear(c)}>{c}</button>)}
        <span style={{ flex: 1, fontSize: 14, color: "#5b6b84" }}>{hand ? "Hand-ordered. New players slot in by grade." : "In grade order. Move anyone to start a hand order."}</span>
        {hand && <button type="button" className="hp-btn ghost" onClick={() => { if (window.confirm(`Drop the ${year} hand order and go back to grade order?`)) save([]); }}>Back to grade order</button>}
      </div>
      <Notice>{error}</Notice>
      <section className="hp-card">{list.length ? <SortableList items={list} onOrder={save} label="player" render={(p) => (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}><SchoolLogo p={p} size={28} /><span style={{ flex: 1, minWidth: 0 }}><PlayerLink p={p} style={{ fontSize: 15 }} /><span style={{ display: "block", fontSize: 12, color: "#5b6b84" }}>{positionText(p)} · {p.School}</span></span><GradeBadge grade={p.com.grade} size="sm" /><PotentialBadge potential={p.com.potential} size="sm" /></div>
      )} /> : <Empty title={`No ${year} players yet`}>Add players first.</Empty>}</section>
    </>
  );
}
