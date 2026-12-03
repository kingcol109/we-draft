// src/components/recruitSim/ClassTab.jsx
//
// Your class so far + the national class rankings (composite-style: public
// ratings, best signings weighted most — engine classRankings). After Signing
// Day it's the final report card (rank, letter grade, signees), which is also
// stored with the save's finished classes (utils/recruitSim/storage.js).
import { useMemo } from "react";
import { Section, Stars, Logo, GradeChip, htLabel, smallBtn, GOLD, SUB, LINE, ROW, BLUE } from "./ui";
import { classRankings, classGrade } from "../../utils/recruitSim/engine";
import { staffGrade } from "../../utils/recruitSim/view";
import { STAGES } from "../../utils/recruitSim/config";
import { money } from "../../utils/recruitSim/data";

export default function ClassTab({ sim, onOpen, isMobile, brand, onNew }) {
  const { state } = sim;
  const u = state.user;
  const usc = state.schools[u];
  const ranks = useMemo(() => classRankings(state), [state, sim.ver]); // eslint-disable-line react-hooks/exhaustive-deps
  const mineAt = ranks.findIndex((c) => c.s === u) + 1;
  const done = state.stage >= STAGES.length;
  const b = brand(usc.slug) || {};
  const signees = usc.commits.map((r) => state.recruits[r]).sort((a, b2) => b2.rating - a.rating);
  const grade = classGrade(mineAt, ranks.length);

  return (
    <>
      {done && (
        <div className="rs-pop" style={{ borderRadius: 16, overflow: "hidden", marginBottom: 12, border: `1px solid ${LINE}`, background: `linear-gradient(120deg, ${b.Color1 || BLUE}, #0e1626)` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, padding: isMobile ? 16 : "22px 26px", flexWrap: "wrap" }}>
            <Logo onColor b={b} size={isMobile ? 56 : 80} />
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: "0.18em", color: GOLD }}>SIGNING DAY · FINAL CLASS</div>
              <div style={{ fontSize: isMobile ? 26 : 38, fontWeight: 900, textTransform: "uppercase", lineHeight: 1 }}>{usc.name}</div>
              <div style={{ fontSize: 14, fontWeight: 800, marginTop: 6 }}>No. {mineAt} of {ranks.length} · {signees.length} signees · {money(usc.spent)} NIL spent</div>
            </div>
            <div style={{ textAlign: "center", background: "rgba(0,0,0,0.35)", borderRadius: 14, padding: "10px 18px" }}>
              <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.14em", color: SUB }}>CLASS GRADE</div>
              <div style={{ fontSize: 48, fontWeight: 900, color: GOLD, lineHeight: 1.05 }}>{grade}</div>
            </div>
          </div>
          <div style={{ padding: "0 26px 18px", display: "flex", gap: 8 }}>
            <button type="button" style={smallBtn("gold")} onClick={onNew}>Start a new season</button>
          </div>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1.2fr 1fr", gap: 12, alignItems: "start" }}>
        <Section title={`Your class · ${signees.length}/${state.cfg.classLimit}`} right={<span style={{ fontSize: 12, fontWeight: 900, color: GOLD }}>No. {mineAt}</span>}>
          {signees.length ? (
            // Fills columns: 1–x down the left, then the right.
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gridTemplateRows: isMobile ? undefined : `repeat(${Math.ceil(signees.length / 2)}, auto)`, gridAutoFlow: isMobile ? "row" : "column" }}>
              {signees.map((x, k) => {
                const sg = staffGrade(state, x.i);
                return (
                  <div key={x.i} className="rs-row rs-link" onClick={() => onOpen(x.i)} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 12px", borderBottom: `1px solid ${LINE}`, background: ROW }}>
                    <span style={{ width: 20, fontWeight: 900, color: GOLD }}>{k + 1}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 900, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.first} {x.last}</div>
                      <div style={{ fontSize: 11, color: SUB, fontWeight: 700 }}>{x.pos} · No. {x.rank} · {htLabel(x.ht)} {x.wt} · {money(usc.paid[x.i] || 0)}</div>
                    </div>
                    <Stars n={x.stars} size={10} />
                    {sg ? <GradeChip label={sg.label} state={sg.sure ? "exact" : "range"} size="sm" /> : <GradeChip state="unknown" size="sm" />}
                  </div>
                );
              })}
            </div>
          ) : <div style={{ padding: 16, color: SUB, fontWeight: 700 }}>{state.stage < 3 ? "Commitments start in the fall (Week 4 at the earliest)." : "No commitments yet."}</div>}
          <div style={{ padding: "8px 14px", fontSize: 12, color: SUB, fontWeight: 800 }}>
            Position mix: {Object.entries(signees.reduce((m, x) => ({ ...m, [x.pos]: (m[x.pos] || 0) + 1 }), {})).map(([p, n]) => `${p} ${n}`).join(" · ") || "—"}
          </div>
        </Section>
        <Section title="National class rankings">
          {ranks.slice(0, 25).concat(mineAt > 25 ? [ranks[mineAt - 1]] : []).map((c) => {
            const k = ranks.indexOf(c) + 1;
            const sc = state.schools[c.s];
            return (
              <div key={c.s} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 12px", borderBottom: `1px solid ${LINE}`, background: c.s === u ? "rgba(246,162,29,0.12)" : ROW }}>
                <span style={{ width: 24, fontWeight: 900, color: k <= 3 ? GOLD : SUB }}>{k}</span>
                <Logo b={brand(sc.slug)} size={22} />
                <span style={{ flex: 1, fontWeight: 900, fontSize: 13 }}>{sc.name}</span>
                <span style={{ fontSize: 11, color: SUB, fontWeight: 800 }}>{c.n} · {c.stars[5] ? `${c.stars[5]}×5★ ` : ""}{c.stars[4] ? `${c.stars[4]}×4★` : ""}</span>
                <span style={{ width: 52, textAlign: "right", fontWeight: 900, fontSize: 12 }}>{c.score.toFixed(0)}</span>
              </div>
            );
          })}
        </Section>
      </div>
    </>
  );
}
