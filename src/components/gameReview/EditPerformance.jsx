// src/components/gameReview/EditPerformance.jsx
//
// Edit analytics (user, 2026-12-01: "since we will be editing all videos here, i want to connect
// the edit metadata to video performance so we can use retention rates to see what best practices
// are for editing"). Each export writes the edit's log onto the draft (videoSaves/{draft}.editLog:
// every cut, chapter, side panel switch, the open's parts, the end screen — with their times); the
// draft is linked to its YouTube upload (videoSaves/{draft}.ytVideoId); the video's audience
// retention comes from YouTube Analytics (api/youtube-analytics "retention" → ytVideos.{id}.retention).
//
//   This video   its retention curve with the edit's moments on it, the biggest drops and what
//                was on screen when they happened, retention at the end of the open / halfway / the end.
//   All          every linked Game Review in one table — length, open, cuts a minute, retention at
//                the open's end and halfway, how it compares with similar videos — the patterns
//                to edit by.
import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";
import { auth, db } from "../../firebase";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const MUTED = "#7a8597";
const card = { background: "#fff", border: "1px solid #e3e8ef", borderRadius: 10, padding: 12, display: "grid", gap: 8 };
const label = { fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#5b6b84" };
const btn = (on = false, color = BLUE) => ({ border: `2px solid ${color}`, background: on ? color : "#fff", color: on ? "#fff" : color, borderRadius: 8, padding: "5px 12px", fontWeight: 900, fontSize: 12, cursor: "pointer" });
const KIND_COLOR = { open: "#7c3aed", chapter: BLUE, side: "#0891b2", plug: "#ff0033", cut: "#9aa5b5", play: "#16a34a", reveal: GOLD, graphic: "#db2777" };
const KIND_NAME = { open: "The open", chapter: "Chapter", side: "Side panel", plug: "End screen", cut: "Cut", play: "Play", reveal: "Reveal", graphic: "Graphic" };
const mmss = (s) => { const t = Math.max(0, Math.round(s || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
const pct = (v) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : "—");

async function api(action, payload = {}) {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch("/api/youtube-analytics", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...payload }) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw new Error("the YouTube Analytics API runs on the live site (or under vercel dev).");
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

/** Retention at a moment (seconds) of a video `dur` long: the curve's value there (linear between points). */
export function retentionAt(points, dur, t) {
  if (!points?.length || !dur) return null;
  const r = Math.max(0, Math.min(1, t / dur));
  let i = points.findIndex((p) => p[0] >= r);
  if (i < 0) return points[points.length - 1][1];
  if (i === 0) return points[0][1];
  const [r0, v0] = points[i - 1];
  const [r1, v1] = points[i];
  return v0 + ((v1 - v0) * (r - r0)) / Math.max(1e-9, r1 - r0);
}

/** The steepest drops: windows of `span` points (1% each) ranked by how much was lost, each with the
 *  edit's moment nearest its start (within 3% of the video). → [{ a, b (seconds), lost, near }] */
export function biggestDrops(points, dur, events, { span = 3, top = 4 } = {}) {
  if (!points?.length || points.length < span + 2 || !dur) return [];
  const out = [];
  // Skip the first 1% (everyone's still there by definition) — drops after the very start.
  for (let i = 1; i + span < points.length; i += 1) out.push({ i, lost: points[i][1] - points[i + span][1] });
  out.sort((a, b) => b.lost - a.lost);
  const picked = [];
  out.forEach((d) => { if (picked.length < top && d.lost > 0 && !picked.some((p) => Math.abs(p.i - d.i) <= span)) picked.push(d); });
  return picked.map((d) => {
    const a = points[d.i][0] * dur;
    const b = points[d.i + span][0] * dur;
    const near = (events || []).filter((e) => e.kind !== "cut" && Math.abs(e.t - a) <= dur * 0.03).sort((x, y) => Math.abs(x.t - a) - Math.abs(y.t - a))[0] || null;
    return { a, b, lost: d.lost, near };
  });
}

function Chart({ points, dur, events, onSeek }) {
  const W = 640;
  const Hh = 190;
  const pad = { l: 34, r: 8, t: 10, b: 22 };
  const iw = W - pad.l - pad.r;
  const ih = Hh - pad.t - pad.b;
  const top = Math.max(1, ...(points || []).map((p) => p[1]));
  const X = (r) => pad.l + r * iw;
  const Y = (v) => pad.t + ih - (v / top) * ih;
  const path = (points || []).map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(" ");
  const shown = (events || []).filter((e) => e.kind !== "cut" && e.kind !== "play");
  const cuts = (events || []).filter((e) => e.kind === "cut");
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} style={{ width: "100%", height: "auto", display: "block" }}>
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (v <= top ? (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={Y(v)} y2={Y(v)} stroke="#eef1f5" />
          <text x={pad.l - 4} y={Y(v) + 3} fontSize="9" textAnchor="end" fill={MUTED}>{Math.round(v * 100)}%</text>
        </g>
      ) : null))}
      {cuts.map((e, i) => <line key={`c${i}`} x1={X(e.t / dur)} x2={X(e.t / dur)} y1={Y(top)} y2={Y(0)} stroke="#d6dbe3" strokeDasharray="2 3" />)}
      {shown.map((e, i) => (
        <g key={`e${i}`} style={{ cursor: "pointer" }} onClick={() => onSeek?.(e.t)}>
          <title>{`${mmss(e.t)} · ${KIND_NAME[e.kind] || e.kind}: ${e.label}`}</title>
          <line x1={X(e.t / dur)} x2={X(e.t / dur)} y1={Y(top)} y2={Y(0)} stroke={KIND_COLOR[e.kind] || MUTED} strokeWidth="1.5" opacity="0.7" />
          <circle cx={X(e.t / dur)} cy={Y(top) + 4} r="3.5" fill={KIND_COLOR[e.kind] || MUTED} />
        </g>
      ))}
      <path d={path} fill="none" stroke={GOLD} strokeWidth="2.5" />
      {[0, 0.25, 0.5, 0.75, 1].map((r) => <text key={r} x={X(r)} y={Hh - 6} fontSize="9" textAnchor="middle" fill={MUTED}>{mmss(r * dur)}</text>)}
    </svg>
  );
}

/** props: draftId (videoSaves id), who (name), liveLog (the edit as it is now — shown until an export saves one), onSeek(t),
 *  kind (videoSaves kind for the All table: gamereview | draft | portal …), kindLabel ("Game Reviews"). */
export default function EditPerformance({ draftId, who, liveLog, onSeek, kind = "gamereview", kindLabel = "Game Reviews", onSaveLog = null }) {
  const [draft, setDraft] = useState(null);
  const [videos, setVideos] = useState(null);
  const [ret, setRet] = useState(null); // the linked video's retention
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState("this");
  const [all, setAll] = useState(null);
  const ref = doc(db, "videoSaves", draftId);

  useEffect(() => { getDoc(ref).then((d) => setDraft(d.data() || {})).catch(() => setDraft({})); }, [draftId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    getDocs(collection(db, "ytVideos")).then((s) => setVideos(s.docs.map((d) => ({ id: d.id, title: d.data().yt?.title || d.id, at: Date.parse(d.data().yt?.publishedAt) || 0, retention: d.data().retention || null, dur: d.data().yt?.durationSec || null, reach: d.data().reach || null })).sort((a, b) => b.at - a.at))).catch(() => setVideos([]));
  }, []);
  const vid = draft?.ytVideoId || "";
  useEffect(() => { setRet((videos || []).find((v) => v.id === vid)?.retention || null); }, [vid, videos]);
  // The thumbnail's click-through (YouTube's reach report, imported daily, 2–3 days behind).
  const reach = (videos || []).find((v) => v.id === vid)?.reach || null;
  const thumb = typeof draft?.thumb === "string" && /^(data:image|https?:)/.test(draft.thumb) ? draft.thumb : "";

  const log = draft?.editLog || null;
  const shownLog = log || liveLog;
  const dur = shownLog?.duration || 0;
  const events = useMemo(() => shownLog?.events || [], [shownLog]);
  const drops = useMemo(() => biggestDrops(ret?.points, dur, events), [ret, dur, events]);

  const link = async (id) => {
    await setDoc(ref, { ytVideoId: id || null }, { merge: true });
    setDraft((d) => ({ ...(d || {}), ytVideoId: id || null }));
  };
  const pull = async () => {
    if (!vid) return;
    setBusy("Pulling retention…");
    setMsg("");
    try {
      const r = await api("retention", { videoId: vid });
      setRet(r.retention);
      setVideos((vs) => (vs || []).map((v) => (v.id === vid ? { ...v, retention: r.retention } : v)));
      if (!r.retention?.points?.length) setMsg("YouTube has no retention for it yet (too new, or too few views).");
    } catch (e) { setMsg(`Couldn't pull it: ${e.message}`); }
    setBusy("");
  };
  // All linked Game Reviews.
  useEffect(() => {
    if (tab !== "all" || !videos) return;
    getDocs(query(collection(db, "videoSaves"), where("kind", "==", kind))).then((s) => {
      const byId = Object.fromEntries(videos.map((v) => [v.id, v]));
      setAll(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.editLog && x.ytVideoId).map((x) => {
        const v = byId[x.ytVideoId] || {};
        const pts = v.retention?.points || [];
        const L = x.editLog;
        const openEnd = L.open?.on ? L.open.dur : 30;
        const rel = pts.map((p) => p[2]).filter((n) => Number.isFinite(n));
        return {
          id: x.id, name: `${x.first || ""} ${x.last || ""}`.trim(), title: v.title, dur: L.duration,
          open: L.open?.on ? L.open.dur : 0, cutsPerMin: L.cutsPerMin, chapters: L.counts?.chapters, sides: L.counts?.sides,
          atOpen: retentionAt(pts, L.duration, openEnd), atHalf: retentionAt(pts, L.duration, L.duration / 2), atEnd: retentionAt(pts, L.duration, L.duration * 0.98),
          rel: rel.length ? rel.reduce((a, b) => a + b, 0) / rel.length : null, has: pts.length > 0,
          ctr: v.reach?.ctr ?? null, impressions: v.reach?.impressions ?? null,
          thumbText: L.thumbDesign ? [L.thumbDesign.mode === "hook" ? `Hook: “${L.thumbDesign.hook}”` : "Name", L.thumbDesign.element ? { plate: "ID Plate", card: "Draft Stage" }[L.thumbDesign.element] || L.thumbDesign.element : ""].filter(Boolean).join(" · ") : "",
        };
      }));
    }).catch(() => setAll([]));
  }, [tab, videos, kind]);

  const guess = (videos || []).filter((v) => who && v.title.toLowerCase().includes(String(who).split(" ").slice(-1)[0].toLowerCase()));
  return (
    <div style={card}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={label}>📈 Edit performance</span>
        <button type="button" style={btn(tab === "this")} onClick={() => setTab("this")}>This video</button>
        <button type="button" style={btn(tab === "all")} onClick={() => setTab("all")}>All {kindLabel}</button>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: MUTED }}>{log ? `Edit log ${log.exportedAt ? `from the export ${new Date(log.exportedAt).toLocaleDateString()}` : `saved ${new Date(log.savedAt || Date.now()).toLocaleDateString()} (from the studio)`}` : "Edit log: saved with each export (showing the edit as it is now)"}</span>
        {onSaveLog && liveLog && <button type="button" style={btn(false)} disabled={!!busy} title="Save the edit as it is now as this video's log (no export needed)"
          onClick={async () => { setBusy("Saving…"); try { const L = await onSaveLog(); if (L) setDraft((d) => ({ ...(d || {}), editLog: L })); setMsg(L ? "Edit log saved." : ""); } catch (e) { setMsg(`Couldn't save it: ${e.message}`); } setBusy(""); }}>
          {log ? "Re-save edit log" : "Save edit log"}</button>}
      </div>
      {tab === "this" ? (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: "#33415a" }}>YouTube video</span>
            <select value={vid} onChange={(e) => link(e.target.value)} style={{ flex: 1, minWidth: 200, fontSize: 12, fontWeight: 700, padding: "4px 6px", border: "1px solid #d5dce6", borderRadius: 6 }}>
              <option value="">{videos === null ? "Loading…" : "— not linked (link it once it's up) —"}</option>
              {guess.length > 0 && <optgroup label={`Looks like ${who}`}>{guess.map((v) => <option key={`g${v.id}`} value={v.id}>{v.title}</option>)}</optgroup>}
              <optgroup label="All videos (newest first)">{(videos || []).slice(0, 300).map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}</optgroup>
            </select>
            <button type="button" style={btn(true)} onClick={pull} disabled={!vid || !!busy}>{busy || (ret ? "⟳ Refresh retention" : "Pull retention")}</button>
          </div>
          {msg && <div style={{ fontSize: 12, fontWeight: 800, color: "#b45309" }}>{msg}</div>}
          {vid && (
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", fontSize: 12, fontWeight: 800, color: "#33415a" }}>
              {thumb && <img src={thumb} alt="" style={{ width: 96, aspectRatio: "16 / 9", objectFit: "cover", borderRadius: 4, border: "1px solid #e3e8ef" }} />}
              <span>Thumbnail CTR: <b style={{ color: BLUE }}>{reach?.ctr != null ? `${(reach.ctr * 100).toFixed(1)}%` : "—"}</b></span>
              <span>Impressions: <b>{reach?.impressions != null ? Math.round(reach.impressions).toLocaleString() : "—"}</b></span>
              <span style={{ color: MUTED }}>{reach?.lastDay ? `through ${reach.lastDay}` : "YouTube's reach report runs 2–3 days behind — it fills in on its own."}</span>
            </div>
          )}
          {ret?.points?.length > 0 && dur > 0 ? (
            <>
              <Chart points={ret.points} dur={dur} events={events} onSeek={onSeek} />
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, fontWeight: 800, color: "#33415a" }}>
                {shownLog?.open?.on && <span>End of the open ({mmss(shownLog.open.dur)}): <b>{pct(retentionAt(ret.points, dur, shownLog.open.dur))}</b></span>}
                <span>Halfway: <b>{pct(retentionAt(ret.points, dur, dur / 2))}</b></span>
                <span>The end: <b>{pct(retentionAt(ret.points, dur, dur * 0.98))}</b></span>
                <span style={{ color: MUTED }}>Pulled {new Date(ret.fetchedAt).toLocaleDateString()}</span>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11, fontWeight: 800 }}>
                {Object.entries(KIND_NAME).map(([k, n]) => <span key={k} style={{ color: KIND_COLOR[k] }}>● {n}</span>)}
              </div>
              {drops.length > 0 && (
                <div style={{ display: "grid", gap: 4 }}>
                  <span style={label}>Biggest drops</span>
                  {drops.map((d, i) => (
                    <button key={i} type="button" onClick={() => onSeek?.(d.a)} style={{ textAlign: "left", border: "1px solid #eef1f5", background: "#fafbfd", borderRadius: 6, padding: "4px 8px", fontSize: 12, fontWeight: 800, color: "#33415a", cursor: "pointer" }}>
                      {mmss(d.a)}–{mmss(d.b)} · lost <b style={{ color: "#c0392b" }}>{pct(d.lost)}</b> of viewers{d.near ? ` · ${KIND_NAME[d.near.kind] || d.near.kind}: ${d.near.label} (${mmss(d.near.t)})` : ""}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 12, fontWeight: 700, color: MUTED }}>
              {vid ? "Pull retention to see it against the edit." : "Once it's on YouTube, link it here — its retention lines up with every cut, chapter, side panel switch and the open."}
              {shownLog && ` This edit: ${mmss(shownLog.duration)}, ${shownLog.counts?.cuts ?? 0} cuts (${shownLog.cutsPerMin ?? 0}/min), ${shownLog.counts?.chapters ?? 0} chapters, ${shownLog.counts?.sides ?? 0} side switches${shownLog.open?.on ? `, a ${shownLog.open.dur}s open` : ""}.`}
            </div>
          )}
        </>
      ) : (
        <div style={{ overflowX: "auto" }}>
          {all === null ? <span style={{ fontSize: 12, color: MUTED, fontWeight: 700 }}>Loading…</span> : !all.length ? (
            <span style={{ fontSize: 12, color: MUTED, fontWeight: 700 }}>No exported {kindLabel} linked to a YouTube video yet — export, upload, link it and pull its retention.</span>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "#5b6b84" }}>
                  {["Player", "Length", "Open", "Cuts/min", "Chapters", "Side switches", "Thumbnail", "CTR", "At open's end", "Halfway", "End", "vs similar"].map((h) => <th key={h} style={{ padding: "4px 6px", borderBottom: "1px solid #e3e8ef", fontWeight: 900 }}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {all.map((r) => (
                  <tr key={r.id} title={r.title}>
                    <td style={{ padding: "4px 6px", fontWeight: 800 }}>{r.name}</td>
                    <td style={{ padding: "4px 6px" }}>{mmss(r.dur)}</td>
                    <td style={{ padding: "4px 6px" }}>{r.open ? `${r.open}s` : "—"}</td>
                    <td style={{ padding: "4px 6px" }}>{r.cutsPerMin ?? "—"}</td>
                    <td style={{ padding: "4px 6px" }}>{r.chapters ?? "—"}</td>
                    <td style={{ padding: "4px 6px" }}>{r.sides ?? "—"}</td>
                    <td style={{ padding: "4px 6px" }}>{r.thumbText || "—"}</td>
                    <td style={{ padding: "4px 6px", fontWeight: 900 }}>{r.ctr != null ? `${(r.ctr * 100).toFixed(1)}%` : "—"}</td>
                    <td style={{ padding: "4px 6px", fontWeight: 900 }}>{r.has ? pct(r.atOpen) : "pull it"}</td>
                    <td style={{ padding: "4px 6px" }}>{r.has ? pct(r.atHalf) : ""}</td>
                    <td style={{ padding: "4px 6px" }}>{r.has ? pct(r.atEnd) : ""}</td>
                    <td style={{ padding: "4px 6px" }}>{Number.isFinite(r.rel) ? (r.rel >= 0.5 ? `above (${pct(r.rel)})` : `below (${pct(r.rel)})`) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, marginTop: 6 }}>&ldquo;vs similar&rdquo;: YouTube&apos;s relative retention — how this video holds viewers against videos of a similar length (50% = typical).</div>
        </div>
      )}
    </div>
  );
}
