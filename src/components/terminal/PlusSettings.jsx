// src/components/terminal/PlusSettings.jsx — the terminal's Settings tab
// (We-Draft+): pick the grading type and shape the traits-based systems.
//   Grading type    We-Draft Classic · Traits-based · Score out of 100
//   Trait systems   one per position: start from We-Draft.com's default,
//                   rename / add / remove traits, set the weights; "Reset
//                   to default" goes back. Saved with utils/plusGrading.js.
// Grades already entered for any type are kept when the type changes.
import React, { useEffect, useMemo, useState } from "react";
import { T } from "./theme";
import { DEFAULTS, GRADE_POSITIONS, MODES, POSITION_NAMES, isCustom, saveGradingSettings, systemFor, traitScore } from "../../utils/plusGrading";

const MAX_TRAITS = 10;

export default function PlusSettings({ uid, settings, onSaved, flash }) {
  const [mode, setMode] = useState(settings.mode);
  const [systems, setSystems] = useState(settings.systems || {});
  const [pos, setPos] = useState("QB");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setMode(settings.mode); setSystems(settings.systems || {}); }, [settings]);

  const cur = useMemo(() => systemFor({ systems }, pos), [systems, pos]);
  const total = cur.reduce((s, x) => s + (Number(x.weight) || 0), 0);
  const dirty = mode !== settings.mode || JSON.stringify(systems) !== JSON.stringify(settings.systems || {});
  // A worked example under the weights, so the math is visible.
  const sample = traitScore(cur, Object.fromEntries(cur.map((x, i) => [x.name, [8, 7, 9, 6, 7, 8, 7, 6, 8, 7][i] || 7]))).score;

  const edit = (fn) => setSystems((s) => ({ ...s, [pos]: fn(systemFor({ systems: s }, pos).map((x) => ({ ...x }))) }));
  const setTrait = (i, k, v) => edit((list) => { list[i][k] = k === "weight" ? v.replace(/[^\d]/g, "").slice(0, 3) : v; return list; });
  const addTrait = () => edit((list) => (list.length >= MAX_TRAITS ? list : [...list, { name: "", weight: 0 }]));
  const removeTrait = (i) => edit((list) => list.filter((_, j) => j !== i));
  const reset = () => setSystems((s) => { const n = { ...s }; delete n[pos]; return n; });
  const even = () => edit((list) => {
    const base = Math.floor(100 / list.length); let left = 100 - base * list.length;
    return list.map((x) => ({ ...x, weight: base + (left-- > 0 ? 1 : 0) }));
  });

  const save = async () => {
    const bad = Object.entries(systems).find(([, list]) => list.some((x) => !String(x.name).trim()) || new Set(list.map((x) => x.name.trim().toLowerCase())).size !== list.length);
    if (bad) { flash(`${bad[0]}: every trait needs a name, and no two can match.`, true); setPos(bad[0]); return; }
    setBusy(true);
    try { onSaved(await saveGradingSettings(uid, { mode, systems })); flash("Settings saved."); }
    catch (e) { console.error(e); flash("Couldn't save your settings.", true); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: "26px 24px 80px", display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ fontFamily: T.head, fontSize: 40, letterSpacing: ".02em", lineHeight: 1 }}>Settings</div>
        <div style={{ flex: 1 }} />
        {dirty && <span style={{ fontSize: 12.5, color: T.gold, fontWeight: 700 }}>● Unsaved changes</span>}
        <button type="button" className="st-btn st-btn-gold" disabled={busy || !dirty} onClick={save}>{busy ? "Saving…" : "Save settings"}</button>
      </div>

      <div className="st-card">
        <div className="st-label" style={{ marginBottom: 4 }}>Grading system</div>
        <div style={{ fontSize: 13.5, color: T.dim, marginBottom: 14 }}>Added on top of your evaluation. Your round grade, strengths and weaknesses stay as they are. Switching keeps every grade you've entered.</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {MODES.map(([k, label, blurb]) => {
            const on = mode === k;
            return (
              <button key={k} type="button" onClick={() => setMode(k)} style={{
                display: "flex", alignItems: "flex-start", gap: 12, textAlign: "left", padding: "13px 14px", borderRadius: 12, border: 0, cursor: "pointer",
                background: on ? T.goldSoft : "rgba(255,255,255,.03)", boxShadow: on ? `inset 0 0 0 1.5px ${T.gold}` : "none", color: T.text, fontFamily: "inherit",
              }}>
                <span style={{ flexShrink: 0, width: 18, height: 18, marginTop: 1, borderRadius: "50%", border: `2px solid ${on ? T.gold : T.faint}`, background: on ? `radial-gradient(${T.gold} 45%, transparent 50%)` : "none" }} />
                <span><span style={{ fontWeight: 700, fontSize: 15 }}>{label}</span><span style={{ display: "block", fontSize: 13, color: T.dim, marginTop: 3, lineHeight: 1.45 }}>{blurb}</span></span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="st-card" style={{ opacity: mode === "traits" ? 1 : 0.85 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
          <span className="st-label">Trait systems</span>
          {mode !== "traits" && <span style={{ fontSize: 12, color: T.faint }}>Used when Traits-based is on.</span>}
        </div>
        <div style={{ fontSize: 13.5, color: T.dim, marginBottom: 14 }}>Each position has its own traits and weights. Work off the We-Draft.com default or build your own.</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
          {GRADE_POSITIONS.map((g) => (
            <button key={g} type="button" className={`st-chip${pos === g ? " st-chip-on" : ""}`} onClick={() => setPos(g)} title={POSITION_NAMES[g]}>
              {g}{isCustom({ systems }, g) && <span style={{ color: T.gold, marginLeft: 4 }}>•</span>}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 700, fontSize: 16 }}>{POSITION_NAMES[pos]}</span>
          <span className="st-chip" style={{ cursor: "default" }}>{isCustom({ systems }, pos) ? "Your system" : "We-Draft.com default"}</span>
          <div style={{ flex: 1 }} />
          <button type="button" className="st-btn st-btn-ghost" onClick={even} title="Split the weights evenly">Even weights</button>
          {isCustom({ systems }, pos) && <button type="button" className="st-btn st-btn-ghost" onClick={reset}>Reset to default</button>}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {cur.map((x, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, background: T.panel2, borderRadius: 10, padding: "8px 10px" }}>
              <input value={x.name} onChange={(e) => setTrait(i, "name", e.target.value)} placeholder="Trait name" maxLength={40} style={{ flex: 1, minWidth: 0, padding: "8px 10px", fontSize: 14 }} />
              <input value={x.weight} onChange={(e) => setTrait(i, "weight", e.target.value)} inputMode="numeric" aria-label={`${x.name} weight`} style={{ width: 64, padding: "8px 10px", fontSize: 14, textAlign: "right" }} />
              <span style={{ fontSize: 12.5, color: T.faint, width: 20 }}>%</span>
              <div style={{ width: 90, height: 6, borderRadius: 3, background: "rgba(255,255,255,.08)", overflow: "hidden" }}>
                <div style={{ width: `${Math.min(100, (Number(x.weight) || 0) * 2.5)}%`, height: "100%", background: T.gold }} />
              </div>
              <button type="button" className="st-btn st-btn-ghost" disabled={cur.length <= 1} onClick={() => removeTrait(i)} aria-label={`Remove ${x.name}`} style={{ minHeight: 30, padding: "0 9px" }}>✕</button>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
          <button type="button" className="st-btn" disabled={cur.length >= MAX_TRAITS} onClick={addTrait}>+ Add trait</button>
          <div style={{ flex: 1 }} />
          <span style={{ fontSize: 13.5, color: total === 100 ? T.green : T.gold, fontWeight: 700 }}>
            Total {total}%{total !== 100 && " — weights are scaled to 100 when grading"}
          </span>
        </div>
        <div style={{ fontSize: 12.5, color: T.faint, marginTop: 10 }}>
          Example: rated {cur.map((_, i) => [8, 7, 9, 6, 7, 8, 7, 6, 8, 7][i] || 7).join(", ")} → <b style={{ color: T.text }}>{sample ?? "–"}</b> / 100
        </div>
        {DEFAULTS[pos] && isCustom({ systems }, pos) && (
          <div style={{ fontSize: 12, color: T.faint, marginTop: 6 }}>Default: {DEFAULTS[pos].map((d) => `${d.name} ${d.weight}`).join(" · ")}</div>
        )}
      </div>
    </div>
  );
}
