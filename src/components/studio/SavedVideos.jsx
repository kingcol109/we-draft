// src/components/studio/SavedVideos.jsx
//
// Saved videos (user, 2026-11-28): every video started in a package tab
// (Draft Breakdowns / Portal Breakdowns / Draft Reactions) as a card, the way
// Instagram's Saved posts show — so a video in progress is easy to come back
// to. A card is a video with saved graphics edits, a script or plays: its thumbnail
// as the card's picture (user, 2026-11-28 — kept small in
// videoSaves/{kind}_{playerId} and in this browser), name, script
// length, plays, face cam takes (this computer), status. Open it to the graphics,
// straight to its Script, or to EDIT.
//
// Portal videos (user, 2026-11-28) are prepped before he commits — script
// and plays, no face cam: they wait under "Waiting on commit", and move to
// "Ready to record" once his new school is confirmed (his player record
// committed, or a committed manual portal entry — never a sync on its own).
import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { mmss, secondsOf, wordCount } from "../../utils/studio/script";
import { listEdits } from "../../utils/studio/studioSave";
import { fetchPortalManual } from "../../utils/portalData";

const UI_BLUE = "#0055a5";
const INK = "#1d2433";
const SOFT = "#7a8597";
export const VIDEO_STATUS = { draft: ["Draft", "#7a8597"], scripted: ["Scripted", "#6d28d9"], recorded: ["Recorded", "#0e7490"], edited: ["Edited", "#b7791f"], posted: ["Posted", "#15803d"] };
const label = { fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5b6b84" };
const link = { border: "none", background: "none", padding: 0, cursor: "pointer", fontWeight: 900, fontSize: 11, color: UI_BLUE };

// Script words, margin notes left out.
const scriptWords = (text) => Object.entries(text || {}).filter(([k, v]) => !k.startsWith("note:") && typeof v === "string").reduce((s, [, v]) => s + wordCount(v), 0);
const localThumb = (kind, id) => { try { return localStorage.getItem(`wd.vthumb.${kind}_${id}`) || ""; } catch { return ""; } };
const takesOf = (id, kind) => { try { return JSON.parse(localStorage.getItem(`wd.studio2.${id}.${kind}`) || "null")?.clips?.length || 0; } catch { return 0; } };

/**
 * props: kind (draft | portal | reaction), saved (the tab's saved entries: id → { first, last, updatedAt, status }),
 * players (to open), version (reload), onOpen(player, to: "graphics" | "script" | "edit"), onStatus(id, status), onDelete(id)
 */
// actions: the card's links ([to, label]) — Game Review's are Open / Record / Edit (no script).
const ACTIONS = [["graphics", "Open"], ["script", "Script"], ["edit", "Edit"]];
export default function SavedVideos({ kind, saved, players, version = 0, onOpen, onStatus, onDelete, actions = ACTIONS }) {
  const [thumbs, setThumbs] = useState(null);
  const [scripts, setScripts] = useState(null);
  const [edits, setEdits] = useState(null);
  const [manual, setManual] = useState({});
  useEffect(() => {
    listEdits(kind).then(setEdits);
    if (kind === "portal") fetchPortalManual({ fresh: true }).then((m) => setManual(m || {})).catch(() => setManual({}));
    getDocs(query(collection(db, "videoSaves"), where("kind", "==", kind))).then((s) => setThumbs(Object.fromEntries(s.docs.map((d) => [d.data().playerId, d.data()])))).catch(() => setThumbs({}));
    getDocs(query(collection(db, "videoScripts"), where("mode", "==", kind))).then((s) => setScripts(Object.fromEntries(s.docs.map((d) => [d.data().playerId, d.data()])))).catch(() => setScripts({}));
  }, [kind, version]);

  // A video: saved graphics, or a script (this browser's copy counts too).
  const videos = useMemo(() => {
    const ids = new Set([...Object.keys(saved || {}), ...Object.keys(scripts || {}), ...Object.keys(edits || {})]);
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const m = /^wd\.script\.([a-z]+)_(.+)$/.exec(localStorage.key(i) || "");
        if (m && m[1] === kind) ids.add(m[2]);
      }
    } catch { /* private window */ }
    return [...ids].map((id) => {
      const s = saved?.[id] || {};
      let sc = scripts?.[id];
      try { const loc = JSON.parse(localStorage.getItem(`wd.script.${kind}_${id}`) || "null"); if (loc && (loc.updatedAt || 0) > (sc?.updatedAt || 0)) sc = loc; } catch { /* none */ }
      const p = players?.find((x) => x.id === id) || null;
      const words = scriptWords(sc?.text);
      const ed = edits?.[id] || null;
      const takes = takesOf(id, kind);
      // His new school, once it's confirmed.
      const man = Object.values(manual || {}).find((e) => e.wd === id && e.st === "c" && e.to);
      const committedTo = kind !== "portal" ? "" : p?.PortalCommittedAt && !p?.InPortal ? p.School || "" : man?.to || "";
      return {
        plays: ed?.plays || 0, hasFace: !!ed?.hasFace || takes > 0, committedTo,
        id, p, first: s.first || sc?.first || p?.First || "", last: s.last || sc?.last || p?.Last || "",
        status: s.status || (words ? "scripted" : "draft"), updatedAt: Math.max(s.updatedAt || 0, sc?.updatedAt || 0, thumbs?.[id]?.updatedAt || 0),
        // The card's picture: the video's thumbnail (the cloud copy, else this computer's).
        thumb: thumbs?.[id]?.thumb || localThumb(kind, id), words, hasGraphics: !!saved?.[id], takes,
        updatedAt2: ed?.updatedAt || 0,
      };
    }).map((v) => ({ ...v, updatedAt: Math.max(v.updatedAt, v.updatedAt2) })).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [saved, scripts, thumbs, edits, manual, players, kind]);

  const when = (ms) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
  const card = (v) => (
    <div key={v.id} style={{ flex: "0 0 220px", border: "1px solid #e3e8ef", borderRadius: 8, overflow: "hidden", background: "#f8fafc" }}>
      <button type="button" disabled={!v.p} onClick={() => onOpen(v.p, "graphics")} title="Open the graphics" style={{ display: "block", width: "100%", border: "none", padding: 0, cursor: v.p ? "pointer" : "default", background: "#0b1426" }}>
        {v.thumb ? <img src={v.thumb} alt="" style={{ width: "100%", display: "block", aspectRatio: "16 / 9" }} />
          : <div style={{ aspectRatio: "16 / 9", display: "grid", placeItems: "center", color: "#fff", fontWeight: 900, fontSize: 18, textAlign: "center", padding: 8, boxSizing: "border-box" }}>{v.first}<br />{v.last}</div>}
      </button>
      <div style={{ padding: "6px 8px", display: "grid", gap: 2 }}>
        <div style={{ fontSize: 13, fontWeight: 900, color: INK, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{v.first} {v.last}</div>
        <div style={{ fontSize: 10, fontWeight: 800, color: SOFT }}>{[v.p?.Position, v.p?.School].filter(Boolean).join(" · ")}</div>
        <div style={{ fontSize: 10, fontWeight: 800, color: SOFT }}>
          {v.words ? `Script ${mmss(secondsOf(v.words))} · ${v.words} words` : "No script yet"}{v.plays ? ` · ${v.plays} play${v.plays > 1 ? "s" : ""}` : ""}{v.takes ? ` · ${v.takes} take${v.takes > 1 ? "s" : ""}` : ""}
        </div>
        {kind === "portal" && !v.hasFace && v.status !== "posted" && (
          <div style={{ fontSize: 10, fontWeight: 900, color: v.committedTo ? "#15803d" : "#b7791f" }}>{v.committedTo ? `✓ Committed to ${v.committedTo} — record the face cam` : "In the portal — waiting on his commit"}</div>
        )}
        <div style={{ fontSize: 10, fontWeight: 700, color: SOFT }}>{when(v.updatedAt)}</div>
        {v.hasGraphics ? (
          <select value={v.status} onChange={(e) => onStatus(v.id, e.target.value)} style={{ border: "1px solid #d5dce6", borderRadius: 6, padding: "3px 5px", fontSize: 11, fontWeight: 800, marginTop: 3, color: VIDEO_STATUS[v.status]?.[1] }}>
            {Object.entries(VIDEO_STATUS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
          </select>
        ) : <div style={{ fontSize: 11, fontWeight: 900, color: VIDEO_STATUS[v.status]?.[1], marginTop: 3 }} title="Save the graphics to set a status">{VIDEO_STATUS[v.status]?.[0]}</div>}
        <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
          {actions.map(([to, l]) => <button key={to} type="button" style={link} disabled={!v.p} onClick={() => onOpen(v.p, to)}>{l}</button>)}
          {v.hasGraphics && <button type="button" style={{ ...link, marginLeft: "auto", color: "#a52a1e" }} onClick={() => onDelete(v.id, `${v.first} ${v.last}`)}>Delete</button>}
        </div>
      </div>
    </div>
  );
  const loading = thumbs === null || scripts === null || edits === null;
  const section = (title, list, empty) => (
    <div style={{ border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" }}>
      <div style={{ padding: "8px 12px" }}><span style={label}>{title}{loading ? "" : ` · ${list.length}`}</span></div>
      <div style={{ padding: "0 12px 10px" }}>
        {loading && <div style={{ fontSize: 12, fontWeight: 700, color: "#8a97ab" }}>Loading…</div>}
        {!loading && !list.length && <div style={{ fontSize: 12, fontWeight: 700, color: "#8a97ab" }}>{empty}</div>}
        <div style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 4 }}>{list.map(card)}</div>
      </div>
    </div>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {kind === "portal" && section("Ready to record", videos.filter((v) => v.status !== "posted" && !v.hasFace && v.committedTo), "Nobody prepped has committed yet.")}
      {kind === "portal" && section("Waiting on commit", videos.filter((v) => v.status !== "posted" && !v.hasFace && !v.committedTo), "No portal videos waiting — write a script and pick plays while he's in the portal.")}
      {section("In progress", videos.filter((v) => v.status !== "posted" && (kind !== "portal" || v.hasFace)), "Nothing in progress. Pick a player under Create, then Save or write a script.")}
      {section("Posted", videos.filter((v) => v.status === "posted"), "Nothing posted yet — set a video to Posted when it's up.")}
    </div>
  );
}
