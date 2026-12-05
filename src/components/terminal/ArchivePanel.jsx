// src/components/terminal/ArchivePanel.jsx — the Scouting Terminal's
// Archive tab: as many frozen copies of an evaluation as the user wants
// (users/{uid}/evalArchive, utils/scoutTerminal.js), newest first, plus the
// player page's older single archive. "Snapshot" keeps the current
// evaluation going; "Archive & start fresh" clears it (the player page's
// Archive). Any archive can be loaded back into the editor.
//
// Each archive can be named when it's made ("Preseason", "After the
// combine") and renamed later (user, 2026-12-05). On top: his grade over
// time, stock-chart style (GradeChart) — every archive, then where it
// stands now.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { T, GradePill, fmtDateTime } from "./theme";
import { archivedMs, tsMs } from "../../utils/scoutTerminal";
import { GRADE_SCALE } from "../../utils/gradeScale";

// 1 (Early First) … 10 (UDFA) → a short axis label.
const SHORT = { 1: "Early 1st", 2: "Mid 1st", 3: "Late 1st", 4: "2nd", 5: "3rd", 6: "4th", 7: "5th", 8: "6th", 9: "7th", 10: "UDFA", 11: "Watchlist" };
const WATCHLIST = 11;
const gradeOf = (grade) => (GRADE_SCALE[grade] ? { g: GRADE_SCALE[grade], grade } : { g: WATCHLIST, grade: "Watchlist" });
// When that grade was set: the evaluation's last save (an archive keeps it
// as updatedAtMs; the player page's old archive as updatedAt).
const setMs = (e) => tsMs(e.updatedAt) || Number(e.updatedAtMs) || tsMs(e.firstEvaluatedAt) || 0;
const fmtDay = (ms) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

// His grade over time. Points are joined point to point (straight
// diagonal lines, user 2026-12-05), like a price chart. Higher on the
// chart = a better grade. Green if he's up since the first point, red if
// down — always with an arrow and words, never color alone.
function GradeChart({ archives, current }) {
  const wrap = useRef(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const fit = () => { if (el.clientWidth) setW(el.clientWidth); };
    fit();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", fit);
      return () => window.removeEventListener("resize", fit);
    }
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Every archive (at the moment it was archived) and the current grade
  // ("Now"). The line starts when the oldest one's grade was set, so even a
  // single evaluation draws a line. No round grade = Watchlist (the site's
  // convention), the bottom row.
  const pts = useMemo(() => {
    const list = (archives || [])
      .map((a) => ({ t: archivedMs(a), ...gradeOf(a.grade), label: a.archiveName || "Archived", setAt: setMs(a) }))
      .filter((p) => p.t)
      .sort((a, b) => a.t - b.t);
    const hasCurrent = current && (current.grade || current.evaluation || current.strengths?.length || current.weaknesses?.length);
    if (hasCurrent) list.push({ t: Math.max(Date.now(), ...list.map((p) => p.t + 1)), ...gradeOf(current.grade), label: "Now", now: true, setAt: setMs(current) });
    if (!list.length) return list;
    const head = list[0];
    let start = head.setAt && head.setAt < head.t - 60000 ? head.setAt : 0;
    let synthetic = false;
    if (!start && list.length === 1) { start = head.t - 86400000; synthetic = true; } // just graded: a short flat line
    if (start) list.unshift({ t: start, g: head.g, grade: head.grade, label: "First graded", start: true, synthetic });
    return list;
  }, [archives, current]);

  const nowPt = pts.find((p) => p.now) || pts[pts.length - 1];
  const first = pts[0];
  const delta = first && nowPt ? first.g - nowPt.g : 0; // + = better now
  const tone = delta > 0 ? T.str : delta < 0 ? T.weak : T.gold;
  const move = delta === 0 ? "No change" : `${delta > 0 ? "▲ Up" : "▼ Down"} ${Math.abs(delta)} spot${Math.abs(delta) === 1 ? "" : "s"}`;

  // Geometry
  const H = 190; const padL = 64; const padR = 16; const padT = 14; const padB = 26;
  const gMin = Math.max(1, Math.min(...pts.map((p) => p.g)) - 1);
  const gMax = Math.min(WATCHLIST, Math.max(...pts.map((p) => p.g)) + 1);
  const t0 = first?.t || 0; const t1 = nowPt?.t || 1;
  const x = (t) => padL + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (w - padL - padR);
  const y = (g) => padT + (gMax === gMin ? 0.5 : (g - gMin) / (gMax - gMin)) * (H - padT - padB);
  const path = pts.map((p, i) => (i === 0 ? `M${x(p.t)},${y(p.g)}` : `L${x(p.t)},${y(p.g)}`)).join("");
  const area = pts.length ? `${path}V${H - padB}H${x(pts[0].t)}Z` : "";
  const ticks = []; for (let g = gMin; g <= gMax; g++) ticks.push(g);

  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - r.left;
    let best = null;
    pts.forEach((p, i) => { if (p.synthetic) return; const d = Math.abs(x(p.t) - mx); if (!best || d < best.d) best = { d, i }; });
    setHover(best ? best.i : null);
  };
  const h = hover != null ? pts[hover] : null;

  return (
    <div style={{ background: T.panel, borderRadius: 16, padding: 16 }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 14, flexWrap: "wrap", marginBottom: 8 }}>
        <div>
          <div className="st-label">My grade over time</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
            {nowPt ? <GradePill grade={nowPt.grade} /> : null}
            <span style={{ fontWeight: 800, fontSize: 18 }}>{nowPt?.now ? nowPt.grade : "No current grade"}</span>
          </div>
        </div>
        <div style={{ flex: 1 }} />
        {pts.length > 1 && !first.synthetic && (
          <div style={{ textAlign: "right" }}>
            <div style={{ fontWeight: 800, fontSize: 14, color: tone }}>{move}</div>
            <div style={{ fontSize: 12, color: T.faint, marginTop: 2 }}>since {first.label === "Archived" || first.start ? fmtDay(first.t) : `${first.label} (${fmtDay(first.t)})`}</div>
          </div>
        )}
      </div>
      <div ref={wrap} style={{ position: "relative" }}>
        {!pts.length ? (
          <div style={{ fontSize: 13, color: T.faint, padding: "18px 0 6px" }}>
            Grade him and archive along the way to see how your grade moves.
          </div>
        ) : (
          <svg width={w} height={H} role="img" aria-label={`Grade over time: ${pts.map((p) => `${p.label} ${p.grade}`).join(", ")}`}
            onMouseMove={onMove} onMouseLeave={() => setHover(null)} style={{ display: "block", cursor: "crosshair" }}>
            <defs>
              <linearGradient id="wdGradeArea" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={tone} stopOpacity="0.22" />
                <stop offset="100%" stopColor={tone} stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((g) => (
              <g key={g}>
                <line x1={padL} x2={w - padR} y1={y(g)} y2={y(g)} stroke={T.line} strokeWidth="1" />
                <text x={padL - 8} y={y(g) + 4} textAnchor="end" fontSize="11" fill={T.faint} fontFamily={T.body}>{SHORT[g]}</text>
              </g>
            ))}
            <path d={area} fill="url(#wdGradeArea)" />
            <path d={path} fill="none" stroke={tone} strokeWidth="2" strokeLinejoin="round" />
            {h && <line x1={x(h.t)} x2={x(h.t)} y1={padT} y2={H - padB} stroke={T.line2} strokeWidth="1" />}
            {pts.map((p, i) => (p.synthetic ? null :
              <circle key={i} cx={x(p.t)} cy={y(p.g)} r={p.now || hover === i ? 5.5 : p.start ? 3 : 4} fill={p.now ? tone : T.panel} stroke={p.now ? T.panel : tone} strokeWidth="2" />
            ))}
            {!first.synthetic && <text x={x(first.t)} y={H - 6} fontSize="11" fill={T.faint} fontFamily={T.body}>{fmtDay(first.t)}</text>}
            <text x={w - padR} y={H - 6} textAnchor="end" fontSize="11" fill={T.faint} fontFamily={T.body}>{nowPt.now ? "Now" : fmtDay(nowPt.t)}</text>
          </svg>
        )}
        {h && (
          <div style={{
            position: "absolute", top: Math.max(0, y(h.g) - 64), left: Math.min(Math.max(0, x(h.t) - 90), w - 180), width: 180, pointerEvents: "none",
            background: T.raised, borderRadius: 10, padding: "8px 10px", boxShadow: "0 10px 26px rgba(0,0,0,.45)", fontSize: 12.5,
          }}>
            <div style={{ fontWeight: 800 }}>{h.label}</div>
            <div style={{ color: T.dim, marginTop: 2 }}>{h.grade}</div>
            <div style={{ color: T.faint, marginTop: 2 }}>{h.now ? "Your current grade" : fmtDay(h.t)}</div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ArchivePanel({ archives, hasEval, current, onSnapshot, onArchiveFresh, onRestore, onDelete, onRename, busy }) {
  const [open, setOpen] = useState(null);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(null); // { id, text }
  const go = async (fn) => { const ok = await fn(name); if (ok !== false) setName(""); };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <GradeChart archives={archives} current={current} />

      <div style={{ background: T.panel, borderRadius: 16, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 14 }}>Archive this evaluation</div>
          <div style={{ fontSize: 12.5, color: T.dim, marginTop: 3, lineHeight: 1.45 }}>Keep a dated copy of where you stood — before the season, after a big game, after the combine. There's no limit.</div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} disabled={!hasEval}
            placeholder="Name it (optional) — e.g. Preseason, After the combine" style={{ flex: 1, minWidth: 220, padding: "9px 12px", fontSize: 13.5 }} />
          <button type="button" className="st-btn" disabled={!hasEval || busy} onClick={() => go(onSnapshot)}>Snapshot</button>
          <button type="button" className="st-btn st-btn-gold" disabled={!hasEval || busy} onClick={() => go(onArchiveFresh)}>Archive &amp; start fresh</button>
        </div>
      </div>
      {!hasEval && <div style={{ fontSize: 12, color: T.faint, marginTop: -8 }}>Save an evaluation first to archive it.</div>}

      {archives === null && <div className="st-live" style={{ color: T.dim, fontSize: 13 }}>Loading archives…</div>}
      {archives?.length === 0 && <div style={{ color: T.faint, fontSize: 13 }}>No archived evaluations of him yet.</div>}
      {(archives || []).map((a) => {
        const isOpen = open === a.id;
        const renaming = editing?.id === a.id;
        const saveName = async () => { await onRename(a, editing.text); setEditing(null); };
        return (
          <div key={a.id} style={{ background: T.panel, borderRadius: 16, overflow: "hidden" }}>
            <button type="button" onClick={() => setOpen(isOpen ? null : a.id)} className="st-row" style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "12px 14px", border: 0, background: "transparent", color: T.text, textAlign: "left" }}>
              <GradePill grade={a.grade} />
              <div style={{ flex: 1, minWidth: 0 }}>
                {a.archiveName && <div style={{ fontWeight: 800, fontSize: 14.5, marginBottom: 1 }}>{a.archiveName}</div>}
                <div style={{ fontWeight: a.archiveName ? 500 : 700, fontSize: 13.5, color: a.archiveName ? T.dim : T.text }}>{a.grade || "No grade"}{a.nflFit ? <span style={{ color: T.dim, fontWeight: 500 }}> · fit {a.nflFit}</span> : null}</div>
                <div style={{ fontSize: 12.5, color: T.faint, marginTop: 2 }}>
                  Archived {fmtDateTime(archivedMs(a))}{a.legacy ? " · player page archive" : ""}{a.carriedOver ? " · carried over" : ""}
                </div>
              </div>
              <span style={{ color: T.faint, fontSize: 12 }}>{isOpen ? "▲" : "▼"}</span>
            </button>
            {isOpen && (
              <div style={{ padding: "4px 14px 14px", borderTop: `1px solid ${T.line}` }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
                  {renaming ? (
                    <>
                      <input autoFocus value={editing.text} maxLength={60} onChange={(e) => setEditing({ id: a.id, text: e.target.value })}
                        onKeyDown={(e) => { if (e.key === "Enter") saveName(); if (e.key === "Escape") setEditing(null); }}
                        placeholder="Name this archive" style={{ flex: 1, padding: "7px 10px", fontSize: 13 }} />
                      <button type="button" className="st-btn st-btn-gold" disabled={busy} onClick={saveName}>Save</button>
                      <button type="button" className="st-btn st-btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
                    </>
                  ) : (
                    <button type="button" className="st-btn st-btn-ghost" onClick={() => setEditing({ id: a.id, text: a.archiveName || "" })}>{a.archiveName ? "Rename" : "Add a name"}</button>
                  )}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
                  {[["Strengths", a.strengths, T.str], ["Weaknesses", a.weaknesses, T.weak]].map(([l, list, c]) => (
                    <div key={l}>
                      <div className="st-label" style={{ color: c, marginBottom: 6 }}>{l}</div>
                      {(list || []).length ? (list || []).map((t) => <div key={t} style={{ fontSize: 13, color: T.dim, padding: "2px 0" }}>· {t}</div>) : <div style={{ fontSize: 12, color: T.faint }}>—</div>}
                    </div>
                  ))}
                </div>
                {a.evaluation && (
                  <>
                    <div className="st-label" style={{ margin: "14px 0 6px" }}>Scouting Report</div>
                    <div style={{ fontSize: 13.5, color: T.text, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{a.evaluation}</div>
                  </>
                )}
                {(a.gameNotes || []).length > 0 && <div style={{ fontSize: 12.5, color: T.faint, marginTop: 12 }}>{a.gameNotes.length} game note{a.gameNotes.length === 1 ? "" : "s"}</div>}
                <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                  <button type="button" className="st-btn" onClick={() => onRestore(a)}>Load into editor</button>
                  <div style={{ flex: 1 }} />
                  <button type="button" className="st-btn st-btn-danger" disabled={busy} onClick={() => onDelete(a)}>Delete archive</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

