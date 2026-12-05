// src/components/terminal/EvalPanel.jsx — the Scouting Terminal's
// Evaluation tab: the same fields as the player page's evaluation (grade,
// visibility, up to 5 strengths and 5 weaknesses, NFL fit, written take),
// laid out to work fast. Saves through utils/scoutTerminal.js saveEval.
// We-Draft+ adds (plus prop, utils/plusGrading.js): the member's grade out of
// 100 — traits rated 1–10 under their weights, or one number — above the
// round grade, and up to five NFL fits (the first is the one that counts
// on the player page).
import React, { useMemo, useState } from "react";
import { T, GradePill } from "./theme";
import { GRADE_OPTIONS, NFL_TEAMS, wordCount } from "../../utils/scoutTerminal";
import { MAX_NFL_FITS, POSITION_NAMES, scoreColor, systemFor, traitScore } from "../../utils/plusGrading";

const MAX_TRAITS = 5;

function TraitPicker({ label, value, other, traits, onChange, bad }) {
  const [filter, setFilter] = useState("");
  const groups = useMemo(() => Object.entries(traits).map(([g, list]) => [g, list.filter((t) => !filter || t.toLowerCase().includes(filter.toLowerCase()))]), [traits, filter]);
  const toggle = (t) => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t]);
  return (
    <div style={{ background: T.panel, borderRadius: 16, padding: 18, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10, gap: 8 }}>
        <span className="st-label" style={{ color: bad ? T.weak : T.str }}>{label}</span>
        <span style={{ fontSize: 12.5, color: value.length >= MAX_TRAITS ? T.gold : T.faint }}>{value.length}/{MAX_TRAITS}</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minHeight: 30, marginBottom: 10 }}>
        {value.length === 0 && <span style={{ color: T.faint, fontSize: 12, alignSelf: "center" }}>Pick up to five below.</span>}
        {value.map((t) => (
          <button key={t} type="button" className={`st-chip ${bad ? "st-chip-bad" : "st-chip-on"}`} onClick={() => toggle(t)} title="Remove">{t} <span style={{ opacity: 0.7 }}>✕</span></button>
        ))}
      </div>
      <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter traits…" style={{ width: "100%", padding: "7px 10px", fontSize: 12, marginBottom: 8 }} />
      <div className="st-scroll" style={{ maxHeight: 190, paddingRight: 4 }}>
        {groups.map(([g, list]) => list.length > 0 && (
          <div key={g} style={{ marginBottom: 8 }}>
            <div className="st-label" style={{ marginBottom: 6 }}>{g}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
              {list.map((t) => {
                const on = value.includes(t);
                if (on) return null;
                const blocked = other.includes(t) || value.length >= MAX_TRAITS;
                return <button key={t} type="button" className="st-chip" disabled={blocked} onClick={() => toggle(t)} title={other.includes(t) ? `Already a ${bad ? "strength" : "weakness"}` : ""}>{t}</button>;
              })}
            </div>
          </div>
        ))}
        {Object.keys(traits).length === 0 && <div style={{ color: T.faint, fontSize: 12 }}>No trait list for this position yet.</div>}
      </div>
    </div>
  );
}

// The member's grade out of 100 (Traits-based or Score out of 100).
function PlusGrade({ plus, onSettings }) {
  const { settings, group, pg, setPg } = plus;
  const mode = settings.mode;
  const system = systemFor(settings, group);
  const ts = mode === "traits" ? traitScore(system, pg.ratings) : null;
  const score = mode === "traits" ? ts.score : pg.score === "" || pg.score == null ? null : Number(pg.score);
  const rate = (name, r) => setPg((x) => {
    const ratings = { ...(x.ratings || {}) };
    if (ratings[name] === r) delete ratings[name]; else ratings[name] = r;
    return { ...x, ratings };
  });
  return (
    <div style={{ background: T.panel, borderRadius: 16, padding: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: mode === "traits" && system.length ? 14 : 0, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 160 }}>
          <span className="st-label">{mode === "traits" ? `Traits grade${group ? ` · ${POSITION_NAMES[group]}` : ""}` : "My score"}</span>
          <div style={{ fontSize: 12.5, color: T.faint, marginTop: 4 }}>
            {mode === "traits"
              ? (system.length ? `${ts.rated} of ${ts.total} traits rated${ts.rated && ts.rated < ts.total ? " — the grade so far" : ""}` : "No trait system for this position — use a score out of 100 in Settings.")
              : "Out of 100, on top of your round grade."}
            {" "}<button type="button" onClick={onSettings} style={{ background: "none", border: 0, padding: 0, color: T.gold, cursor: "pointer", fontSize: 12.5, fontFamily: "inherit" }}>Settings</button>
          </div>
        </div>
        {mode === "score" && (
          <input type="range" min={0} max={100} value={score ?? 0} onChange={(e) => setPg((x) => ({ ...x, score: Number(e.target.value) }))} style={{ flex: 2, minWidth: 160, accentColor: T.gold }} aria-label="Score out of 100" />
        )}
        {mode === "score" ? (
          <input value={pg.score ?? ""} inputMode="numeric" placeholder="–" aria-label="Score"
            onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, "").slice(0, 3); setPg((x) => ({ ...x, score: v === "" ? "" : Math.min(100, Number(v)) })); }}
            style={{ width: 84, padding: "8px 10px", fontFamily: T.head, fontSize: 34, textAlign: "center", color: scoreColor(score) }} />
        ) : (
          <div style={{ fontFamily: T.head, fontSize: 46, lineHeight: 0.9, color: scoreColor(score), minWidth: 70, textAlign: "right" }}>{score ?? "–"}<span style={{ fontSize: 18, color: T.faint }}>/100</span></div>
        )}
      </div>
      {mode === "traits" && system.map(({ name, weight }) => {
        const r = pg.ratings?.[name];
        return (
          <div key={name} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderTop: `1px solid ${T.line}`, flexWrap: "wrap" }}>
            <div style={{ width: 150, minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{name}</div>
              <div style={{ fontSize: 11.5, color: T.faint }}>{weight}% of the grade</div>
            </div>
            <div style={{ display: "flex", gap: 4, flex: 1, minWidth: 260 }}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
                const on = r === n; const under = r && n <= r;
                return (
                  <button key={n} type="button" onClick={() => rate(name, n)} aria-label={`${name} ${n}`} style={{
                    flex: 1, minWidth: 0, height: 32, borderRadius: 7, border: 0, cursor: "pointer", fontWeight: 700, fontSize: 13, fontFamily: "inherit",
                    background: on ? T.gold : under ? "rgba(246,162,29,.22)" : "rgba(255,255,255,.05)", color: on ? "#111" : under ? T.text : T.faint,
                  }}>{n}</button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Up to five NFL fits (We-Draft+); the first one is the evaluation's nflFit.
function NflFits({ fits, onChange }) {
  const add = (t) => t && !fits.includes(t) && fits.length < MAX_NFL_FITS && onChange([...fits, t]);
  const move = (i) => { const n = [...fits]; [n[0], n[i]] = [n[i], n[0]]; onChange(n); };
  return (
    <div style={{ background: T.panel, borderRadius: 16, padding: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <span className="st-label">NFL Fits</span>
        <span style={{ fontSize: 12.5, color: fits.length >= MAX_NFL_FITS ? T.gold : T.faint }}>{fits.length}/{MAX_NFL_FITS}</span>
        <div style={{ flex: 1 }} />
        <select value="" disabled={fits.length >= MAX_NFL_FITS} onChange={(e) => add(e.target.value)} style={{ minWidth: 200, padding: "8px 10px", fontWeight: 600, fontSize: 13 }}>
          <option value="">{fits.length >= MAX_NFL_FITS ? "Five teams picked" : "Add a team"}</option>
          {NFL_TEAMS.filter((t) => !fits.includes(t)).map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {!fits.length && <span style={{ fontSize: 12.5, color: T.faint }}>Pick up to five teams he fits.</span>}
        {fits.map((t, i) => (
          <span key={t} className={`st-chip${i === 0 ? " st-chip-on" : ""}`} style={{ cursor: "default", gap: 6 }}>
            {i === 0 ? "★ " : ""}{t}
            {i > 0 && <button type="button" onClick={() => move(i)} title="Make this his top fit — the one on his player page" style={{ background: "none", border: 0, color: T.faint, cursor: "pointer", padding: 0, fontSize: 12 }}>★</button>}
            <button type="button" onClick={() => onChange(fits.filter((x) => x !== t))} aria-label={`Remove ${t}`} style={{ background: "none", border: 0, color: T.faint, cursor: "pointer", padding: 0 }}>✕</button>
          </span>
        ))}
      </div>
      {fits.length > 1 && <div style={{ fontSize: 11.5, color: T.faint, marginTop: 8 }}>★ Top fit: the one that shows on his player page and counts toward the community.</div>}
    </div>
  );
}

export default function EvalPanel({ draft, setDraft, traits, gradeLocked, onSave, onRemove, saving, dirty, hasEval, wide, plus, onSettings }) {
  const set = (k) => (v) => setDraft((d) => ({ ...d, [k]: v }));
  const words = wordCount(draft.evaluation);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {plus && plus.settings.mode !== "classic" && <PlusGrade plus={plus} onSettings={onSettings} />}
      {/* Grade */}
      <div style={{ background: T.panel, borderRadius: 16, padding: 18 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, gap: 8, flexWrap: "wrap" }}>
          <span className="st-label">Draft Grade {gradeLocked && <span style={{ color: T.gold }}>· locked</span>}</span>
          <div className="st-seg">
            {[["public", "Public"], ["private", "Private"]].map(([v, l]) => (
              <button key={v} type="button" onClick={() => set("visibility")(v)} className={draft.visibility === v ? "on" : ""}>{l}</button>
            ))}
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: wide ? "repeat(11, minmax(0, 1fr))" : "repeat(4, minmax(0, 1fr))", gap: 6 }}>
          {GRADE_OPTIONS.map((g) => {
            const on = draft.grade === g;
            return (
              <button key={g} type="button" disabled={gradeLocked} onClick={() => set("grade")(on ? "" : g)} title={g} style={{
                display: "flex", flexDirection: "column", alignItems: "center", gap: 7, padding: "11px 4px 10px",
                background: on ? T.goldSoft : "rgba(255,255,255,.03)", border: 0, boxShadow: on ? `inset 0 0 0 1.5px ${T.gold}` : "none", borderRadius: 12,
                color: on ? T.text : T.dim, transition: "all .12s",
              }}>
                <GradePill grade={g} size="sm" />
                <span style={{ fontSize: 11, fontWeight: 600, lineHeight: 1.15, textAlign: "center" }}>{g.replace(" Round", "").replace("Middle", "Mid")}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Strengths / weaknesses */}
      <div style={{ display: "grid", gridTemplateColumns: wide ? "1fr 1fr" : "1fr", gap: 16 }}>
        <TraitPicker label="Strengths" value={draft.strengths} other={draft.weaknesses} traits={traits} onChange={set("strengths")} />
        <TraitPicker label="Weaknesses" value={draft.weaknesses} other={draft.strengths} traits={traits} onChange={set("weaknesses")} bad />
      </div>

      {/* NFL fit — up to five on We-Draft+ */}
      {plus ? (
        <NflFits fits={plus.pg.nflFits || []} onChange={(fits) => { plus.setPg((x) => ({ ...x, nflFits: fits })); set("nflFit")(fits[0] || ""); }} />
      ) : (
      <div style={{ background: T.panel, borderRadius: 16, padding: 18, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <span className="st-label" style={{ minWidth: 70 }}>NFL Fit</span>
        <select value={draft.nflFit} onChange={(e) => set("nflFit")(e.target.value)} style={{ flex: 1, minWidth: 200, padding: "9px 10px", fontWeight: 600, fontSize: 13 }}>
          <option value="">Select an NFL team</option>
          {NFL_TEAMS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      )}

      {/* Written evaluation */}
      <div style={{ background: T.panel, borderRadius: 16, padding: 18 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <span className="st-label">Scouting Report</span>
          <span style={{ fontSize: 12.5, color: T.faint }}>{words} words</span>
        </div>
        <textarea value={draft.evaluation} onChange={(e) => set("evaluation")(e.target.value)} rows={wide ? 12 : 9}
          placeholder="Write your evaluation… start a line with • or - for a bullet point."
          style={{ width: "100%", padding: "12px 14px", fontSize: 14 }} />
        {draft.visibility === "private" && <div style={{ fontSize: 11.5, color: T.faint, marginTop: 6 }}>Private: your report and game notes stay on your account. Your grade, strengths, weaknesses and NFL fit still count toward the community view.</div>}
      </div>

      {/* Save bar */}
      <div style={{ position: "sticky", bottom: 0, display: "flex", alignItems: "center", gap: 10, padding: "12px 0 4px", background: `linear-gradient(180deg, rgba(11,15,25,0) 0%, ${T.panel} 30%)`, flexWrap: "wrap" }}>
        <button type="button" className="st-btn st-btn-gold" onClick={onSave} disabled={saving} style={{ padding: "10px 22px", fontSize: 13 }}>
          {saving ? "Saving…" : hasEval ? "Save Evaluation" : "Create Evaluation"}
        </button>
        <span className="st-kbd">Ctrl S</span>
        {dirty && <span style={{ fontSize: 12, color: T.gold, fontWeight: 700 }}>● Unsaved changes</span>}
        <div style={{ flex: 1 }} />
        {hasEval && <button type="button" className="st-btn st-btn-danger" onClick={onRemove}>Remove evaluation</button>}
      </div>
    </div>
  );
}
