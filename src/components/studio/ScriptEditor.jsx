// src/components/studio/ScriptEditor.jsx
//
// The Script tab of the EDIT studio (user, 2026-11-28): the video's script,
// laid out by its sections (the same sections as the graphics and chapters).
// Type each section's script under its title — strengths and weaknesses
// open with their own box, then the sections you add and name under them. His stats and background sit beside it for
// reference. The length is estimated at 150 words a minute: each box, a
// subtotal per section, and the whole video at the bottom (it updates as
// you type). Saves itself (utils/studio/script.js).
import { useEffect, useMemo, useRef, useState } from "react";
import { loadScript, mmss, noteId, saveScript, scriptParts, scriptText, scriptTotals, subKey, subParts, SUB_SEGS, WPM } from "../../utils/studio/script";

const UI_BLUE = "#0055a5";
const UI_GOLD = "#f6a21d";
const INK = "#1d2433";
const SOFT = "#5b6b84";
const SEG_COLORS = ["#0055a5", "#6d28d9", "#15803d", "#a52a1e", "#b7791f", "#0e7490", "#be185d"];
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: SOFT };
const mini = { border: "1px solid #cfd7e3", background: "#fff", color: INK, borderRadius: 8, padding: "3px 9px", fontWeight: 800, fontSize: 12, cursor: "pointer" };

// Which reference blocks go with which section (highlighted while you type there).
const REF_FOR = {
  intro: ["bio", "stats"], background: ["bio", "measures", "stats", "career", "path"],
  strengths: ["traits"], weaknesses: ["traits"], verdict: ["verdict"], pickgrade: ["verdict"], community: ["community"],
};

// A text box that grows with its text.
function Grow({ value, onChange, onFocus, placeholder, big, note }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(big ? 96 : 64, el.scrollHeight + 2)}px`;
  }, [value, big]);
  const look = note
    ? { border: "1px dashed #e3cf9c", background: "#fffbf0", fontSize: 13, lineHeight: 1.45, fontFamily: "inherit", fontWeight: 600, color: "#6b5a2e", padding: "8px 10px" }
    : { border: "1px solid #d5dce6", background: "#fff", fontSize: 16, lineHeight: 1.55, fontFamily: "Georgia, 'Times New Roman', serif", color: INK, padding: "10px 12px" };
  return (
    <textarea ref={ref} value={value} onChange={(e) => onChange(e.target.value)} onFocus={onFocus} placeholder={placeholder} spellCheck
      style={{ width: "100%", boxSizing: "border-box", resize: "none", overflow: "hidden", borderRadius: 8, ...look }} />
  );
}

const Time = ({ sec, words, strong }) => (
  <span style={{ fontSize: strong ? 13 : 11, fontWeight: 900, color: words ? (strong ? INK : SOFT) : "#a6afbd", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
    {words} words · {mmss(sec)}
  </span>
);

/**
 * props: bd, segs (segsOf), times (planned seconds per section),
 * recorded ({ segKey: seconds } from the face cam's sections, or null),
 * gradeText (the grade's label)
 */
export default function ScriptEditor({ bd, segs, times = {}, recorded = null, gradeText = "", onPopout, popoutOpen = false, reference = null }) {
  const [text, setText] = useState(null);
  const [state, setState] = useState(""); // "" | saving | cloud | local
  const [focus, setFocus] = useState(null);
  const timer = useRef(null);
  const pending = useRef(null);

  useEffect(() => {
    let c = false;
    setText(null);
    loadScript(bd).then((r) => { if (!c) { setText(r.text); setState(r.where || ""); } });
    return () => { c = true; };
  }, [bd.playerId, bd.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Saves a moment after you stop typing (and on the way out).
  const flush = () => {
    if (!pending.current) return;
    const t = pending.current;
    pending.current = null;
    setState("saving");
    saveScript(bd, t).then(setState);
  };
  useEffect(() => () => { clearTimeout(timer.current); flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // patch: { id: value } (undefined drops a key).
  const editMany = (patch) => {
    setText((old) => {
      const next = { ...(old || {}), ...patch };
      Object.keys(patch).forEach((k) => { if (patch[k] === undefined) delete next[k]; });
      pending.current = next;
      return next;
    });
    setState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 900);
  };
  const edit = (id, v) => editMany({ [id]: v });

  // Strengths / weaknesses: the sections added under the section's own box (user, 2026-12-08).
  const subs = (segKey) => subParts(segKey, text);
  const setSubs = (segKey, list, extra = {}) => editMany({ [subKey(segKey)]: list, ...extra });
  const addSub = (segKey, label = "") => setSubs(segKey, [...subs(segKey), { id: `${segKey}:s${Date.now().toString(36)}`, label }]);
  const renameSub = (segKey, id, label) => setSubs(segKey, subs(segKey).map((x) => (x.id === id ? { ...x, label } : x)));
  const moveSub = (segKey, id, d) => {
    const l = [...subs(segKey)];
    const i = l.findIndex((x) => x.id === id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    setSubs(segKey, l);
  };
  const removeSub = (segKey, id) => {
    if (String(text?.[id] || "").trim() && !window.confirm("Remove this section and its script?")) return;
    setSubs(segKey, subs(segKey).filter((x) => x.id !== id), { [id]: undefined, [noteId(id)]: undefined });
  };

  const totals = useMemo(() => scriptTotals(segs, bd, text || {}), [segs, bd, text]);
  const planned = segs.reduce((s, x) => s + (times[x.key] || 0), 0);
  const recordedTotal = recorded ? Object.values(recorded).reduce((s, v) => s + v, 0) : 0;
  const hot = new Set(REF_FOR[focus] || []);

  const copy = () => navigator.clipboard?.writeText(`${bd.first} ${bd.last}\n\n${scriptText(segs, bd, text || {})}`).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  const [copied, setCopied] = useState(false);

  if (text === null) return <div style={{ fontSize: 13, fontWeight: 700, color: SOFT }}>Loading the script…</div>;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 400px", gap: 16, alignItems: "start" }}>
      {/* The script */}
      <div style={{ display: "grid", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ ...head, flex: 1 }}>Script · {bd.first} {bd.last} — {WPM} words a minute</div>
          <span style={{ fontSize: 12, fontWeight: 800, color: state === "local" ? "#b7791f" : state === "saving" ? SOFT : "#15803d" }}>
            {state === "saving" ? "Saving…" : state === "cloud" ? "Saved" : state === "local" ? "Saved on this computer only" : ""}
          </span>
          {onPopout && <button type="button" style={{ ...mini, ...(popoutOpen ? {} : { background: UI_BLUE, border: `1px solid ${UI_BLUE}`, color: "#fff" }) }} onClick={onPopout} disabled={popoutOpen}
            title="Player view (pick his stats) and Team view (roster, moves, departures, team stats) in their own window">{popoutOpen ? "Pop-out open" : "Pop out stats ↗"}</button>}
          <button type="button" style={mini} onClick={copy} title="The whole script as plain text">{copied ? "Copied ✓" : "Copy script"}</button>
        </div>

        {segs.map((seg, i) => {
          const tot = totals.sections[i];
          const color = SEG_COLORS[i % SEG_COLORS.length];
          const parts = scriptParts(seg, bd, text);
          const canAdd = SUB_SEGS.includes(seg.key);
          // His traits on that list not used as a section name yet — one click adds one.
          const named = new Set(subs(seg.key).map((x) => String(x.label || "").trim().toLowerCase()));
          const ideas = canAdd ? (bd?.[seg.key] || []).map((tr) => String(tr.title || "").trim()).filter((tr) => tr && !named.has(tr.toLowerCase())) : [];
          return (
            <div key={seg.key} style={{ display: "grid", gap: 8, padding: 14, border: "1px solid #e3e8ef", borderLeft: `5px solid ${color}`, borderRadius: 10, background: focus === seg.key ? "#fbfcfe" : "#fff" }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                <div style={{ fontSize: 18, fontWeight: 900, color, letterSpacing: 0.5, flex: 1 }}>{seg.label}</div>
                {times[seg.key] ? <span style={{ fontSize: 11, fontWeight: 800, color: "#9aa5b5" }}>plan {mmss(times[seg.key])}</span> : null}
                {recorded?.[seg.key] != null && <span style={{ fontSize: 11, fontWeight: 800, color: "#0e7490" }}>recorded {mmss(recorded[seg.key])}</span>}
              </div>
              {parts.map((p) => {
                const pt = tot.parts.find((x) => x.id === p.id);
                return (
                  <div key={p.id} style={{ display: "grid", gap: 4, paddingLeft: p.label ? 12 : 0, borderLeft: p.label ? "2px solid #edf0f5" : "none" }}>
                    {p.label && p.sub && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <input value={subs(seg.key).find((x) => x.id === p.id)?.label ?? p.label} placeholder="Name this section…" onChange={(e) => renameSub(seg.key, p.id, e.target.value)}
                          onFocus={() => setFocus(seg.key)} style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 900, color: INK, border: "1px solid transparent", borderBottom: "1px dashed #cfd7e3", borderRadius: 4, padding: "3px 6px", background: "transparent" }} />
                        <Time sec={(pt.words / WPM) * 60} words={pt.words} />
                        <button type="button" style={{ ...mini, padding: "1px 7px" }} onClick={() => moveSub(seg.key, p.id, -1)} title="Up">↑</button>
                        <button type="button" style={{ ...mini, padding: "1px 7px" }} onClick={() => moveSub(seg.key, p.id, 1)} title="Down">↓</button>
                        <button type="button" style={{ ...mini, padding: "1px 7px", color: "#a52a1e" }} onClick={() => removeSub(seg.key, p.id)} title="Remove this section">✕</button>
                      </div>
                    )}
                    {p.label && !p.sub && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 900, color: INK, flex: 1 }}>{p.key && <span style={{ color: UI_GOLD }} title="Key trait">★ </span>}{p.label}</span>
                        <Time sec={(pt.words / WPM) * 60} words={pt.words} />
                      </div>
                    )}
                    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 210px", gap: 8, alignItems: "start" }}>
                      <Grow value={text[p.id] || ""} onChange={(v) => edit(p.id, v)} onFocus={() => setFocus(seg.key)} big={!p.label && parts.length === 1}
                        placeholder={p.label ? `What to say about ${p.label.toLowerCase()}…` : parts.length > 1 ? `Open the ${seg.label.toLowerCase()} section…` : `${seg.label.charAt(0)}${seg.label.slice(1).toLowerCase()} script…`} />
                      {/* Margin notes: for you, not read out — not in the word count. */}
                      <Grow note value={text[noteId(p.id)] || ""} onChange={(v) => edit(noteId(p.id), v)} onFocus={() => setFocus(seg.key)} placeholder="Margin notes (not counted)" />
                    </div>
                    {!p.label && parts.length > 1 && pt.words > 0 && <div style={{ justifySelf: "end" }}><Time sec={(pt.words / WPM) * 60} words={pt.words} /></div>}
                  </div>
                );
              })}
              {canAdd && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <button type="button" style={{ ...mini, background: color, border: `1px solid ${color}`, color: "#fff" }} onClick={() => addSub(seg.key)}>+ Add section</button>
                  {ideas.length > 0 && <span style={{ fontSize: 11, fontWeight: 800, color: SOFT }}>or one of his:</span>}
                  {ideas.map((tr) => <button key={tr} type="button" style={{ ...mini, fontSize: 11, padding: "2px 8px", color }} onClick={() => addSub(seg.key, tr)}>+ {tr}</button>)}
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8, paddingTop: 6, borderTop: "1px dashed #e3e8ef" }}>
                <span style={{ fontSize: 11, fontWeight: 900, color: SOFT, textTransform: "uppercase" }}>{seg.label} subtotal</span>
                <Time sec={tot.sec} words={tot.words} strong />
              </div>
            </div>
          );
        })}

        {/* The whole video — stays at the bottom of the screen. */}
        <div style={{ position: "sticky", bottom: 0, zIndex: 2, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", padding: "12px 16px", borderRadius: 10, background: "#0b1f3d", color: "#fff", boxShadow: "0 -4px 16px rgba(0,0,0,0.12)" }}>
          <span style={{ fontSize: 12, fontWeight: 900, letterSpacing: 0.6, textTransform: "uppercase", color: UI_GOLD }}>Estimated length</span>
          <span style={{ fontSize: 26, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{mmss(totals.sec)}</span>
          <span style={{ fontSize: 13, fontWeight: 800, opacity: 0.85 }}>{totals.words} words</span>
          <span style={{ flex: 1 }} />
          <span style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11, fontWeight: 800, opacity: 0.85, fontVariantNumeric: "tabular-nums" }}>
            {segs.map((s, i) => <span key={s.key}>{s.label} {mmss(totals.sections[i].sec)}</span>)}
          </span>
          {planned > 0 && <span style={{ fontSize: 12, fontWeight: 800, opacity: 0.75 }}>plan {mmss(planned)}</span>}
          {recordedTotal > 0 && <span style={{ fontSize: 12, fontWeight: 800, color: "#7fd3e6" }}>recorded {mmss(recordedTotal)}</span>}
        </div>
      </div>

      {/* For reference: his stats and background. */}
      <div style={{ position: "sticky", top: 8, maxHeight: "calc(100vh - 16px)", overflowY: "auto" }}>
        {/* reference: a package's own column (the Recruiting Wrap-Up's class) in place of his. */}
        {reference || <Reference bd={bd} hot={hot} gradeText={gradeText} />}
      </div>
    </div>
  );
}

// ── The reference column ──
const Block = ({ title, on, children }) => (
  <div style={{ display: "grid", gap: 6, padding: 12, border: `1px solid ${on ? UI_GOLD : "#e3e8ef"}`, boxShadow: on ? `0 0 0 2px ${UI_GOLD}33` : "none", borderRadius: 10, background: "#fff" }}>
    <div style={head}>{title}</div>
    {children}
  </div>
);
const Row = ({ k, v }) => (
  <div style={{ display: "flex", gap: 8, fontSize: 13, lineHeight: 1.35 }}>
    <span style={{ width: 92, flexShrink: 0, fontWeight: 800, color: SOFT }}>{k}</span>
    <span style={{ fontWeight: 700, color: INK }}>{v}</span>
  </div>
);

function Reference({ bd, hot, gradeText: g }) {
  const gradeText = g || bd.grade || "";
  const f = bd.facts || {};
  const table = bd.careerTables?.[bd.careerCat] || null;
  const stats = (bd.stats || []).filter((s) => s.label && s.value);
  const comp = bd.comp;
  const compLine = comp?.year ? `${comp.year} draft · ${comp.round ? `Rd ${comp.round}, pick ${comp.pick}` : "undrafted"}${comp.team ? ` · ${comp.team}` : ""}` : "";
  const fits = (bd.fits || []).filter(Boolean).map((x) => (typeof x === "string" ? x : x.name || x.abbr || "")).filter(Boolean);
  const reaction = bd.mode === "reaction";
  const portal = bd.mode === "portal";
  // Draft Breakdowns show the Draft Sim where Team Fits was, when he has the picks.
  const sim = !reaction && !portal && bd.sim?.teams?.length ? bd.sim : null;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", padding: 12, borderRadius: 10, background: "#0b1f3d", color: "#fff" }}>
        {bd.headshot && <img src={bd.headshot} alt="" style={{ width: 56, height: 56, borderRadius: 28, objectFit: "cover", background: "#fff" }} />}
        <div style={{ display: "grid", gap: 2 }}>
          <div style={{ fontSize: 17, fontWeight: 900 }}>{bd.first} {bd.last}</div>
          <div style={{ fontSize: 12, fontWeight: 800, opacity: 0.85 }}>{[bd.pos, bd.school, bd.cls && `Class of ${bd.cls}`].filter(Boolean).join(" · ")}</div>
          {portal && (bd.fromSchool || bd.toSchool) && <div style={{ fontSize: 12, fontWeight: 800, color: UI_GOLD }}>{bd.fromSchool || "?"} → {bd.toSchool || "uncommitted"}</div>}
          {reaction && bd.nflTeam && <div style={{ fontSize: 12, fontWeight: 800, color: UI_GOLD }}>{bd.nflTeam}{bd.round ? ` · Rd ${bd.round}, pick ${bd.pick}` : ""}</div>}
        </div>
      </div>

      <Block title="Background" on={hot.has("bio")}>
        {f.height && <Row k="Height" v={f.height} />}
        {f.weight && <Row k="Weight" v={f.weight} />}
        {f.hometown && <Row k="Hometown" v={f.hometown} />}
        {f.hs && <Row k="High school" v={f.hs} />}
        {f.stars > 0 && <Row k="Recruit" v={`${"★".repeat(f.stars)}${f.rank ? ` · No. ${f.rank} nationally` : ""}`} />}
        {!f.height && !f.hometown && !f.hs && <div style={{ fontSize: 12, color: "#9aa5b5", fontWeight: 700 }}>No background on file.</div>}
      </Block>

      {(bd.measures || []).length > 0 && (
        <Block title="Measurements" on={hot.has("measures")}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 12px" }}>
            {bd.measures.map((m) => <Row key={m.label} k={m.label} v={m.value} />)}
          </div>
        </Block>
      )}

      <Block title={bd.statsTitle || "Season stats"} on={hot.has("stats")}>
        {stats.length ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {stats.map((s) => (
              <div key={s.label} style={{ padding: "6px 8px", borderRadius: 8, background: "#f4f7fb" }}>
                <div style={{ fontSize: 18, fontWeight: 900, color: INK, fontVariantNumeric: "tabular-nums" }}>{s.value}</div>
                <div style={{ fontSize: 11, fontWeight: 800, color: SOFT, textTransform: "uppercase" }}>{s.label}{s.rank ? <span style={{ color: UI_BLUE }}> · #{s.rank} nat.</span> : null}</div>
              </div>
            ))}
          </div>
        ) : <div style={{ fontSize: 12, color: "#9aa5b5", fontWeight: 700 }}>No stats loaded.</div>}
      </Block>

      {table && table.rows?.length > 0 && (
        <Block title={`Career · ${table.title}`} on={hot.has("career")}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", fontSize: 12, fontVariantNumeric: "tabular-nums", width: "100%" }}>
              <thead><tr>{["Year", ...table.cols].map((c) => <th key={c} style={{ textAlign: "right", padding: "2px 5px", color: SOFT, fontWeight: 900, borderBottom: "1px solid #e3e8ef" }}>{c}</th>)}</tr></thead>
              <tbody>
                {table.rows.map((r) => <tr key={r.year}><td style={{ textAlign: "right", padding: "2px 5px", fontWeight: 900 }}>{r.year}</td>{r.vals.map((v, j) => <td key={j} style={{ textAlign: "right", padding: "2px 5px", fontWeight: 700 }}>{v}</td>)}</tr>)}
                {table.total && <tr><td style={{ textAlign: "right", padding: "2px 5px", fontWeight: 900, borderTop: "1px solid #e3e8ef" }}>Total</td>{table.total.map((v, j) => <td key={j} style={{ textAlign: "right", padding: "2px 5px", fontWeight: 900, borderTop: "1px solid #e3e8ef" }}>{v}</td>)}</tr>}
              </tbody>
            </table>
          </div>
        </Block>
      )}

      {(bd.career || []).length > 0 && (
        <Block title="Career path" on={hot.has("path")}>
          {bd.career.map((r) => (
            <div key={r.key} style={{ fontSize: 13, lineHeight: 1.35 }}>
              <b style={{ color: INK }}>{r.name}</b> <span style={{ color: SOFT, fontWeight: 700 }}>{r.span}</span>
              {(r.acc || []).length > 0 && <div style={{ fontSize: 12, color: SOFT, fontWeight: 700 }}>{r.acc.join(" · ")}</div>}
            </div>
          ))}
        </Block>
      )}

      <Block title="Strengths & weaknesses" on={hot.has("traits")}>
        {["strengths", "weaknesses"].map((k) => (
          <div key={k} style={{ display: "grid", gap: 3 }}>
            <div style={{ fontSize: 11, fontWeight: 900, color: k === "strengths" ? "#15803d" : "#a52a1e", textTransform: "uppercase" }}>{k}</div>
            {(bd[k] || []).length ? bd[k].map((tr) => (
              <div key={tr.title} style={{ fontSize: 13, lineHeight: 1.35 }}>
                <b style={{ color: INK }}>{tr.key && <span style={{ color: UI_GOLD }}>★ </span>}{tr.title}</b>
                {tr.note && <div style={{ fontSize: 12, color: SOFT, fontWeight: 600 }}>{tr.note}</div>}
              </div>
            )) : <div style={{ fontSize: 12, color: "#9aa5b5", fontWeight: 700 }}>None yet.</div>}
          </div>
        ))}
      </Block>

      <Block title={reaction ? "Pick grade" : "Verdict"} on={hot.has("verdict")}>
        {reaction ? (
          <>
            {bd.pickGrade && <Row k="Pick grade" v={bd.pickGrade} />}
            {bd.pickNote && <div style={{ fontSize: 13, color: INK, fontWeight: 600 }}>{bd.pickNote}</div>}
          </>
        ) : null}
        {gradeText && <Row k="Grade" v={gradeText} />}
        {comp?.name && <Row k="Comp" v={<>{comp.name}{compLine && <div style={{ fontSize: 12, color: SOFT }}>{compLine}</div>}</>} />}
        {bd.compNote && <div style={{ fontSize: 12, color: SOFT, fontWeight: 600 }}>{bd.compNote}</div>}
        {sim && <Row k="Draft Sim" v={<>{sim.teams.map((x) => `${x.t} ${x.pct}%`).join(", ")}<div style={{ fontSize: 12, color: SOFT }}>Average pick {sim.avg} · {sim.n.toLocaleString()} fan picks</div></>} />}
        {!sim && fits.length > 0 && <Row k="Team fits" v={fits.join(", ")} />}
        {!gradeText && !comp?.name && !sim && !fits.length && !bd.pickGrade && <div style={{ fontSize: 12, color: "#9aa5b5", fontWeight: 700 }}>Nothing set yet.</div>}
      </Block>

      <Block title="Community" on={hot.has("community")}>
        <div style={{ fontSize: 13, fontWeight: 700, color: INK }}>{bd.community?.count ? `${bd.community.count} evaluations` : "No community evaluations yet."}</div>
      </Block>
    </div>
  );
}
