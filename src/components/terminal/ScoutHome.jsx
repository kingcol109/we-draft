// src/components/terminal/ScoutHome.jsx — Scout mode with no player open
// (user, 2026-12-05: not a blank page): players to scout next and where the
// user's grades split from the community's.
//   Up next        a class's players the community has graded and the user
//                  hasn't, best community grade first, with their top traits
//   You vs. them   the user's evaluations furthest from the community grade
// Community grades come from compSnapshots/_grades (utils/communityGrades.js
// — rows[id] = [avg, graded, strengths "a|b", weaknesses, spread]): one read.
import React, { useEffect, useMemo, useState } from "react";
import { T, GradePill } from "./theme";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { GRADE_SCALE, gradeLabel } from "../../utils/gradeScale";

const CLASSES = ["2027", "2028", "2029", "2030"];
const PAGE = 15;
const split = (v) => (v ? String(v).split("|").filter(Boolean) : []);

function Row({ r, grade, count, strengths, extra, onOpen, rank, eligLabel }) {
  return (
    <button type="button" className="st-row" onClick={() => onOpen(r.key)} style={{ display: "flex", alignItems: "center", gap: 14, width: "100%", border: 0, borderRadius: 12, background: T.panel, color: T.text, padding: "12px 16px", textAlign: "left" }}>
      {rank != null && <span style={{ width: 26, textAlign: "right", color: T.faint, fontSize: 13, fontWeight: 700 }}>{rank}</span>}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{r.first} {r.last}</div>
        <div style={{ fontSize: 12.5, color: T.faint, marginTop: 2 }}>{r.pos} · {r.school} · {eligLabel ? eligLabel(r) || "–" : r.cls}</div>
      </div>
      {strengths?.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: "42%" }}>
          {strengths.map((t) => <span key={t} style={{ fontSize: 12, color: T.str, background: T.strSoft, borderRadius: 999, padding: "3px 9px", whiteSpace: "nowrap" }}>{t}</span>)}
        </div>
      )}
      {extra}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, minWidth: 64 }}>
        <GradePill grade={grade} />
        <span style={{ fontSize: 11, color: T.faint }}>{count} grade{count === 1 ? "" : "s"}</span>
      </div>
    </button>
  );
}

// eligLabel (We-Draft X): a row → its eligibility text, shown in place of
// the class; the class chips read as eligibility too.
export default function ScoutHome({ rows, myEvals, onOpen, defaultClass = "2027", eligLabel = null }) {
  const [grades, setGrades] = useState(undefined);
  const [cls, setCls] = useState(defaultClass);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => { getSiteSnapshot("_grades").then((s) => setGrades(s?.rows || null)).catch(() => setGrades(null)); }, []);
  useEffect(() => { setShown(PAGE); }, [cls]);

  const upNext = useMemo(() => {
    if (!grades || !rows) return [];
    return rows.filter((r) => r.wd && r.cls === cls && grades[r.key]?.[0] != null && !myEvals[r.key])
      .sort((a, b) => grades[a.key][0] - grades[b.key][0] || grades[b.key][1] - grades[a.key][1]);
  }, [grades, rows, cls, myEvals]);

  // Where the user is furthest from the community (at least 3 community grades).
  const splits = useMemo(() => {
    if (!grades || !rows) return [];
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return Object.entries(myEvals)
      .map(([k, ev]) => ({ r: byKey.get(k), mine: ev.grade, g: grades[k] }))
      .filter((x) => x.r && x.g?.[0] != null && x.g[1] >= 3 && GRADE_SCALE[x.mine] && x.mine !== "Watchlist")
      .map((x) => ({ ...x, diff: GRADE_SCALE[x.mine] - x.g[0] }))
      .filter((x) => Math.abs(x.diff) >= 1.5)
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
      .slice(0, 8);
  }, [grades, rows, myEvals]);

  return (
    <div style={{ maxWidth: 980, padding: "30px 0 60px", display: "flex", flexDirection: "column", gap: 28 }}>
      <div>
        <div style={{ fontFamily: T.head, fontSize: 44, lineHeight: 1, letterSpacing: ".02em" }}>Up next</div>
        <p style={{ color: T.dim, fontSize: 14.5, margin: "8px 0 0" }}>
          The community's top-graded players you haven't scouted yet. Or search anyone in college football — press <span className="st-kbd">/</span>.
        </p>
      </div>

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
          <div className="st-seg">{CLASSES.map((c) => <button key={c} type="button" className={c === cls ? "on" : ""} onClick={() => setCls(c)}>{eligLabel ? (c === "2027" ? "Final yr" : `${c - 2027} yr${c === "2028" ? "" : "s"} left`) : c}</button>)}</div>
          <span style={{ fontSize: 13, color: T.faint }}>{grades === undefined || !rows ? "" : `${upNext.length} to go`}</span>
        </div>
        {(grades === undefined || !rows) && <div className="st-live" style={{ color: T.dim, fontSize: 13.5 }}>Loading community grades…</div>}
        {grades === null && <div style={{ color: T.faint, fontSize: 13.5 }}>Community grades aren't available right now.</div>}
        {grades && rows && upNext.length === 0 && <div className="st-card" style={{ color: T.dim, fontSize: 14 }}>You've scouted every graded {eligLabel ? "player in this group" : `${cls} player`}. Search for someone new.</div>}
        {upNext.slice(0, shown).map((r, i) => {
          const g = grades[r.key];
          return <Row key={r.key} r={r} eligLabel={eligLabel} rank={i + 1} grade={gradeLabel(g[0])} count={g[1]} strengths={split(g[2]).slice(0, 2)} onOpen={onOpen} />;
        })}
        {upNext.length > shown && <button type="button" className="st-btn" style={{ alignSelf: "flex-start" }} onClick={() => setShown((n) => n + PAGE)}>Show more</button>}
      </section>

      {splits.length > 0 && (
        <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div>
            <div style={{ fontFamily: T.head, fontSize: 30, letterSpacing: ".02em" }}>You vs. the community</div>
            <p style={{ color: T.dim, fontSize: 14, margin: "4px 0 6px" }}>Your evaluations furthest from the consensus — worth a second look.</p>
          </div>
          {splits.map(({ r, mine, g, diff }) => (
            <Row key={r.key} r={r} eligLabel={eligLabel} grade={gradeLabel(g[0])} count={g[1]} onOpen={onOpen}
              extra={(
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, minWidth: 64 }}>
                  <GradePill grade={mine} />
                  <span style={{ fontSize: 11, color: diff < 0 ? T.str : T.weak }}>You · {diff < 0 ? "higher" : "lower"}</span>
                </div>
              )} />
          ))}
        </section>
      )}
    </div>
  );
}
