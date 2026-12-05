// src/components/terminal/BoardPanels.jsx — the board rail beside the open
// player in Scout mode: his spot on his class's board (the user's real
// Whiteboard, whiteboards/{uid}_{class}), one-click moves to a round or his
// grade's round, star / flag, and his position's order (every round, his
// row highlighted — where he sits among the WRs, not the round). The full board is
// Board mode (BoardMode.jsx).
import React, { useEffect, useMemo, useRef } from "react";
import { T, GradePill } from "./theme";
import { BOARD_POSITIONS, BOARD_ROUNDS, boardGroup, boardSpot, roundForGrade, roundOrder } from "../../utils/scoutTerminal";

const roundShort = (r) => (r === "UDFA" ? "UDFA" : `R${r.replace("ROUND ", "")}`);
const roundLabel = (r) => (r === "UDFA" ? "UDFA" : r.replace("ROUND", "Round"));

export function overallRanks(board) {
  const out = new Map();
  if (!board) return out;
  let n = 0;
  BOARD_ROUNDS.forEach((r) => roundOrder(board, r).forEach((id) => out.set(id, ++n)));
  return out;
}

export function BoardRail({ player, board, grade, nameOf, gradeOf, onPlace, onMarker, onOpen, onOpenBoard, busy, locked }) {
  const ranks = useMemo(() => overallRanks(board), [board]);
  // Keep his row in view inside the order box (not the page) when he changes.
  const boxRef = useRef(null);
  useEffect(() => {
    const box = boxRef.current;
    const el = box?.querySelector("[data-me]");
    if (box && el) box.scrollTop = el.offsetTop - box.clientHeight / 2; // offsetTop is inside the (positioned) box
  }, [player?.key, board]);
  if (!player) return null;
  const group = boardGroup(player.pos);
  const onBoard = BOARD_POSITIONS.includes(group);
  const spot = board ? boardSpot(board, player.key) : null;
  const marker = board?.markers[player.key] || {};
  const gradeRound = roundForGrade(grade);
  // His position's board, round by round (only players we can name).
  const posRounds = spot ? BOARD_ROUNDS.map((r) => [r, board.board[r][group].filter((id) => id === player.key || nameOf(id))]).filter(([, ids]) => ids.length) : [];
  const posOrder = posRounds.flatMap(([, ids]) => ids);
  const posRank = spot ? posOrder.indexOf(player.key) + 1 : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="st-card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <span className="st-label">My {player.cls} board</span>
          {onOpenBoard && <button type="button" className="st-btn st-btn-ghost" style={{ minHeight: 28, padding: "0 8px", fontSize: 12.5 }} onClick={onOpenBoard}>Open board →</button>}
        </div>
        {!onBoard ? (
          <div style={{ fontSize: 13.5, color: T.faint }}>{player.pos || "This position"} isn't on the Whiteboard.</div>
        ) : !player.cls ? (
          <div style={{ fontSize: 13.5, color: T.faint }}>No draft class for him yet.</div>
        ) : !board ? (
          <div className="st-live" style={{ fontSize: 13, color: T.dim }}>Loading board…</div>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 14 }}>
              <span style={{ fontFamily: T.head, fontSize: 36, lineHeight: 1, color: spot ? T.text : T.faint }}>{spot ? `${group}${posRank}` : "Not on board"}</span>
              {spot && <span style={{ fontSize: 13, color: T.dim }}>of {posOrder.length} · {roundLabel(spot.round)} · #{ranks.get(player.key)} overall</span>}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
              {BOARD_ROUNDS.map((r) => {
                const on = spot?.round === r;
                return (
                  <button key={r} type="button" disabled={busy || locked} onClick={() => onPlace(on ? null : r)} className="st-btn" style={{
                    padding: 0, fontSize: 13, minHeight: 38,
                    background: on ? T.gold : r === gradeRound ? T.goldSoft : undefined, color: on ? "#1a1100" : r === gradeRound ? T.gold : undefined,
                  }}>{roundShort(r)}</button>
                );
              })}
            </div>
            {gradeRound && spot?.round !== gradeRound && (
              <button type="button" disabled={busy || locked} onClick={() => onPlace(gradeRound)} className="st-btn" style={{ width: "100%", marginTop: 8, background: T.goldSoft, color: T.gold }}>
                Place at his grade · {roundLabel(gradeRound)}
              </button>
            )}
            <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
              <button type="button" disabled={busy || locked} onClick={() => onMarker("starred")} className="st-btn" style={{ flex: 1, color: marker.starred ? T.gold : T.dim }}>★ {marker.starred ? "Starred" : "Star"}</button>
              <button type="button" disabled={busy || locked} onClick={() => onMarker("flagged")} className="st-btn" style={{ flex: 1, color: marker.flagged ? "#f48b89" : T.dim }}>⚑ {marker.flagged ? "Flagged" : "Flag"}</button>
              {spot && <button type="button" disabled={busy || locked} onClick={() => onPlace(null)} className="st-btn st-btn-ghost" style={{ flex: 1 }}>Remove</button>}
            </div>
            {locked && <div style={{ fontSize: 12.5, color: T.faint, marginTop: 10 }}>This class's draft is done — its board is view-only.</div>}
          </>
        )}
      </div>

      {spot && (
        <div className="st-card" style={{ padding: "14px 10px" }}>
          <div className="st-label" style={{ padding: "0 6px 8px" }}>My {group} order · {posOrder.length}</div>
          <div ref={boxRef} className="st-scroll" style={{ maxHeight: 460, position: "relative" }}>
            {(() => { let n = 0; return posRounds.map(([r, ids]) => (
              <React.Fragment key={r}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: T.faint, padding: "10px 8px 4px", letterSpacing: ".04em" }}>{roundLabel(r)}</div>
                {ids.map((id) => {
                  const p = nameOf(id) || player;
                  const active = id === player.key;
                  n += 1;
                  return (
                    <button key={id} type="button" data-me={active ? "" : undefined} onClick={() => onOpen(id)} className="st-row" style={{
                      display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", padding: "7px 8px",
                      border: 0, borderRadius: 9, background: active ? T.goldSoft : "transparent", color: T.text,
                    }}>
                      <span style={{ fontSize: 11.5, color: active ? T.gold : T.faint, width: 22, textAlign: "right", fontWeight: 700 }}>{n}</span>
                      <GradePill grade={gradeOf(id)} size="sm" />
                      <span style={{ fontSize: 13, fontWeight: 600, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.first} {p.last}</span>
                      <span style={{ fontSize: 11.5, color: T.faint }}>{p.school}</span>
                    </button>
                  );
                })}
              </React.Fragment>
            )); })()}
          </div>
        </div>
      )}
    </div>
  );
}
