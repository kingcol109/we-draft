// src/components/terminal/TeamPlayerCard.jsx — the Teams view's player
// popup (user, 2026-12-05: "show player popups before offering to go to
// scout page. user can also manage evaluations from here").
// Who he is (number, class, size, hometown, stars), where he stands for
// next season (fate from the portal doc + today's portal, eligibility
// left), his season line and the community grade — then his evaluation,
// edited in place: grade, strengths / weaknesses (tap a trait: strength →
// weakness → off) and the write-up. Each change saves straight away
// (utils/scoutTerminal.js editEvalFor, the Film Assistant's path) with an
// Undo. "Open in Scout" goes to the full page.
import React, { useEffect, useState } from "react";
import { T, Face, GradePill } from "./theme";
import { GRADE_OPTIONS, containsProfanity, editEvalFor, espnHeadshot, loadPositionTraits, restoreEval } from "../../utils/scoutTerminal";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { gradeLabel } from "../../utils/gradeScale";
import { classOf, heightOf, eligLeft, FATE_LABEL } from "../../utils/terminalTeams";
import { XRating } from "./XParts";

const MAX_TRAITS = 5;

// rating / onRate: We-Draft X's 0–100 rating (absent on We-Draft+).
export default function TeamPlayerCard({ r, team, pkey, ev, uid, rowFor, onEval, onScout, onClose, rating, onRate }) {
  const [traits, setTraits] = useState([]);
  const [community, setCommunity] = useState(undefined);
  const [msg, setMsg] = useState(null); // { text, undo?, error? }
  const [busy, setBusy] = useState(false);
  const [showTraits, setShowTraits] = useState(false);
  const [text, setText] = useState(ev?.evaluation || "");
  const name = `${r.first} ${r.last}`.trim();
  const pos = r._pr?.sub || r.pos || "";

  useEffect(() => { setText(ev?.evaluation || ""); }, [pkey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    // CFBD's position, as the Film Assistant asks.
    loadPositionTraits(r.pos || pos).then((l) => { if (live) setTraits([...new Set(l)]); }).catch(() => {});
    getSiteSnapshot("_grades").then((s) => { if (live) setCommunity(s?.rows?.[pkey] || null); }).catch(() => { if (live) setCommunity(null); });
    return () => { live = false; };
  }, [pkey, pos, r.pos]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = async (fn, label) => {
    setBusy(true);
    try {
      const { p, prev, data } = await editEvalFor(uid, rowFor(r), fn);
      onEval(p.key, data);
      setMsg({ text: label, undo: async () => {
        const back = await restoreEval(uid, p, prev, data);
        onEval(p.key, back);
        setText(back?.evaluation || "");
        setMsg({ text: "Undone" });
      } });
    } catch (e) {
      console.error(e);
      setMsg({ text: "Couldn't save that. Try again.", error: true });
    } finally { setBusy(false); }
  };

  const strengths = ev?.strengths || [];
  const weaknesses = ev?.weaknesses || [];
  const cycle = (t) => {
    const isS = strengths.includes(t); const isW = weaknesses.includes(t);
    if (!isS && !isW && strengths.length >= MAX_TRAITS) { setMsg({ text: `Up to ${MAX_TRAITS} strengths — tap one to move it.`, error: true }); return; }
    if (isS && weaknesses.length >= MAX_TRAITS) { setMsg({ text: `Up to ${MAX_TRAITS} weaknesses.`, error: true }); return; }
    save((x) => {
      const s = (x.strengths || []).filter((v) => v !== t); const w = (x.weaknesses || []).filter((v) => v !== t);
      if (!isS && !isW) s.push(t); else if (isS) w.push(t);
      return { ...x, strengths: s, weaknesses: w };
    }, !isS && !isW ? `Strength: ${t}` : isS ? `Weakness: ${t}` : `Cleared ${t}`);
  };
  const saveText = () => {
    const v = text.trim();
    if (v === (ev?.evaluation || "").trim()) return;
    if (containsProfanity(v)) { setMsg({ text: "That write-up has language we can't save.", error: true }); return; }
    save((x) => ({ ...x, evaluation: v }), "Write-up saved");
  };

  const fate = r._pr?.f;
  const left = r._pr?.e ?? eligLeft(r);
  const status = fate && fate !== "r"
    ? [FATE_LABEL[fate], r._pr?.o ? (fate === "t" ? `to ${r._pr.o}` : fate === "a" ? `from ${r._pr.o}` : r._pr.o) : ""].filter(Boolean).join(" ")
    : "";
  const facts = [
    r.no != null ? `#${r.no}` : "", pos, onRate ? "" : classOf(r.yr), r.ht ? `${heightOf(r.ht)}, ${r.wt || "–"}` : "",
  ].filter(Boolean).join(" · ");
  const where = [r.home, r.hs ? `${r.hs} HS` : ""].filter(Boolean).join(" · ");
  const traitList = [...new Set([...strengths, ...weaknesses, ...traits])];

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(3,5,10,.62)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label={name}
        style={{ width: "min(560px, 100%)", maxHeight: "100%", overflowY: "auto", background: T.panel, borderRadius: 18, padding: 18, boxShadow: "0 24px 70px rgba(0,0,0,.6)", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <Face src={/^\d+$/.test(String(r.id)) ? espnHeadshot(r.id) : ""} logo={team?.logo} name={name} size={68} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: T.head, fontSize: 32, lineHeight: 0.95, letterSpacing: ".02em" }}>{name}</div>
            <div style={{ fontSize: 13, color: T.dim, marginTop: 5 }}>{facts}{team?.school ? ` · ${team.school}` : ""}</div>
            {where && <div style={{ fontSize: 12.5, color: T.faint, marginTop: 2 }}>{where}{r.stars ? ` · ${r.stars}★ recruit` : ""}</div>}
          </div>
          <button type="button" className="st-btn st-btn-ghost" onClick={onClose} style={{ minHeight: 30, padding: "0 8px", alignSelf: "flex-start" }}>✕</button>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {status && <span className="st-chip" style={{ cursor: "default", color: fate === "a" ? T.green : T.gold }}>{status}</span>}
          {left != null && <span className="st-chip" style={{ cursor: "default" }}>{left === 0 ? "Final season" : `${left} season${left === 1 ? "" : "s"} left after ${2026}`}</span>}
          {r._pr?.role === "starter" && <span className="st-chip" style={{ cursor: "default" }}>Starter</span>}
        </div>

        {(r._line || community) && (
          <div style={{ display: "flex", gap: 16, alignItems: "center", background: T.panel2, borderRadius: 12, padding: "10px 12px" }}>
            <div style={{ flex: 1, minWidth: 0, fontSize: 13, color: T.dim }}>
              <span className="st-label">2026 </span>{r._line || "No stats"}
            </div>
            {community && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                <GradePill grade={gradeLabel(community[0])} size="sm" />
                <span style={{ fontSize: 11, color: T.faint }}>Community · {community[1]}</span>
              </div>
            )}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {onRate && <XRating value={rating} onSave={onRate} />}
          <span className="st-label">My grade</span>
          <select value={ev?.grade || ""} disabled={busy} onChange={(e) => save((x) => ({ ...x, grade: e.target.value }), `Graded ${e.target.value || "—"}`)} style={{ flex: 1, padding: "8px 10px", fontSize: 14 }}>
            <option value="">Not graded</option>
            {GRADE_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>

        {/* Strengths / weaknesses: his picks show; the full trait list opens on request. */}
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <span className="st-label">Strengths &amp; weaknesses</span>
            {showTraits && <span style={{ fontSize: 11.5, color: T.faint }}>tap: <span style={{ color: T.str }}>strength</span> → <span style={{ color: T.weak }}>weakness</span> → off</span>}
            <button type="button" className="st-btn st-btn-ghost" style={{ marginLeft: "auto", minHeight: 28, padding: "0 10px", fontSize: 12.5 }} onClick={() => setShowTraits((v) => !v)}>
              {showTraits ? "Done" : strengths.length || weaknesses.length ? "Edit" : "Add"}
            </button>
          </div>
          {!showTraits && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {strengths.map((t) => <span key={t} className="st-chip st-chip-on" style={{ cursor: "default" }}>+ {t}</span>)}
              {weaknesses.map((t) => <span key={t} className="st-chip st-chip-bad" style={{ cursor: "default" }}>− {t}</span>)}
              {!strengths.length && !weaknesses.length && <span style={{ fontSize: 12.5, color: T.faint }}>None yet.</span>}
            </div>
          )}
          {showTraits && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {traitList.map((t) => {
              const s = strengths.includes(t); const w = weaknesses.includes(t);
              return (
                <button key={t} type="button" className="st-chip" disabled={busy} onClick={() => cycle(t)}
                  style={s ? { background: T.strSoft, color: T.str, fontWeight: 700 } : w ? { background: T.weakSoft, color: T.weak, fontWeight: 700 } : undefined}>
                  {s ? "+ " : w ? "− " : ""}{t}
                </button>
              );
            })}
            {!traitList.length && <span style={{ fontSize: 12.5, color: T.faint }}>Loading traits…</span>}
          </div>}
        </div>

        <div>
          <div className="st-label" style={{ marginBottom: 6 }}>Write-up</div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} onBlur={saveText} rows={4} placeholder="What you see in him — saves when you click away."
            style={{ width: "100%", boxSizing: "border-box", padding: "9px 11px", fontSize: 13.5, lineHeight: 1.5, resize: "vertical" }} />
        </div>

        {msg && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: msg.error ? T.red : T.dim }}>
            <span style={{ flex: 1 }}>{msg.error ? "" : "✓ "}{msg.text}</span>
            {msg.undo && <button type="button" className="st-btn st-btn-ghost" style={{ minHeight: 28 }} onClick={() => { const u = msg.undo; setMsg(null); u().catch(() => setMsg({ text: "Couldn't undo.", error: true })); }}>Undo</button>}
          </div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="st-btn" style={{ flex: 1 }} onClick={onClose}>Close</button>
          <button type="button" className="st-btn st-btn-gold" style={{ flex: 1 }} onClick={() => { saveText(); onScout(pkey); }}>Open in Scout</button>
        </div>
      </div>
    </div>
  );
}
