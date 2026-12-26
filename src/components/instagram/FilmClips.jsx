// src/components/instagram/FilmClips.jsx
//
// A post's videos (Admin → Content → Instagram — the Spotlight and the
// Transfer Portal posts), user 2026-11-28:
//   + Add a video          a clip edited elsewhere, uploaded as is (as before)
//   🎞 From Film Manager    his plays from the Film Manager → this video's
//                           outline (in order, back to back) → Fit each one
//                           → Render: the film under the post's frame, made
//                           here (utils/instagram/filmClip.js) and uploaded
//                           with a clean copy for a later new look.
// The film workspace (FilmWorkspace, full screen): his plays on the left to
// watch and add, the WHOLE play on the stage with the post's frame over it
// at 50% and his Film Manager mark on the film, this video's plays on the
// right. Drag moves the film, the wheel sizes it, and C sets a keyframe at
// that moment — nothing is keyed without C. A washed play starts from his wash.
import { useEffect, useMemo, useRef, useState } from "react";
import { BLUE, GOLD, label, btn, linkBtn } from "../SocialMakerKit";
import { igApi, uploadVideo, videoInfo } from "../../utils/instagram/api";
import { gamesByIds, getPlay, LABEL_COLORS, playsForPlayer } from "../../utils/film/data";
import { pickRoot, rootAccess, savedRoot } from "../../utils/film/library";
import { CLIP_W, CLIP_H, DEFAULT_AR, clipLen, coverFit, drawSpot, fitAt, fitRect, itemLen, markOf, playItem, setKey, spotShowing, washKeysToFit } from "../../utils/instagram/filmClip";
import { drawMark, MARK_SIZES } from "../film/FilmPlayer";
import { filmFilesFor, renderAndUpload } from "../../utils/instagram/filmVideos";

const VIDEO_TYPES = ["video/mp4", "video/quicktime"];
const VIDEO_MAX_BYTES = 100 * 1024 * 1024;
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const len1 = (s) => `${Math.round(s * 10) / 10}s`;

// Preview links for a post's videos: a fresh upload plays from its own blob;
// a saved one asks the server for a short-lived link (relinked when it expires).
export function useVideoUrls(videos, setMsg) {
  const [videoUrls, setVideoUrls] = useState({});
  const ask = (path) => igApi("video-url", { path })
    .then((r) => setVideoUrls((u) => ({ ...u, [path]: r.url })))
    .catch((e) => setMsg(`Couldn't load a video's preview: ${e.message}`));
  useEffect(() => {
    (videos || []).forEach((v) => {
      if (videoUrls[v.path]) return;
      if (v.previewBlob) setVideoUrls((u) => ({ ...u, [v.path]: URL.createObjectURL(v.previewBlob) }));
      else ask(v.path);
    });
  }, [videos]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = useRef({});
  const relink = (path) => {
    if (String(videoUrls[path] || "").startsWith("blob:") || Date.now() - (at.current[path] || 0) < 60e3) return;
    at.current[path] = Date.now();
    ask(path);
  };
  const ref = useRef(videoUrls);
  ref.current = videoUrls;
  useEffect(() => () => Object.values(ref.current).forEach((u) => String(u).startsWith("blob:") && URL.revokeObjectURL(u)), []);
  return { videoUrls, setVideoUrls, relink };
}

/**
 * The post's video list + both ways in.
 * props: player (players doc), videos / setVideos, win (the frame's window),
 * frameSvg (the post's frame now), brand (the look now: the new school's name,
 * "" generic), room (how many more slides fit), firstSlide (the slide number
 * of the first video), setMsg, setVideoUrls (from useVideoUrls)
 */
export default function PostVideos({ player, videos, setVideos, win, frameSvg, brand = "", room, firstSlide = 2, setMsg, setVideoUrls, onBusy, title = "Videos · after the cover" }) {
  const [uploading, setUploading] = useState(null);
  const [film, setFilm] = useState(null); // null | { editing: path | null, items }
  useEffect(() => { onBusy?.(uploading ? "Wait for the video to finish uploading." : film?.rendering ? "Wait for the video to finish rendering." : ""); }, [uploading, film?.rendering]); // eslint-disable-line react-hooks/exhaustive-deps
  const addFile = async (file) => {
    if (!file) return;
    if (!VIDEO_TYPES.includes(file.type)) { setMsg("Instagram takes MP4 or MOV videos."); return; }
    if (file.size > VIDEO_MAX_BYTES) { setMsg(`That clip is ${Math.round(file.size / 1048576)} MB; Instagram takes up to 100 MB.`); return; }
    if (room <= 0) { setMsg("A carousel takes 10 slides at most."); return; }
    let info;
    try { info = await videoInfo(file); } catch (e) { setMsg(`Couldn't read that clip: ${e.message}`); return; }
    if (!(info.duration >= 3)) { setMsg("A carousel video has to be at least 3 seconds long."); return; }
    setUploading({ name: file.name, pct: 0 });
    setMsg("");
    try {
      const r = await uploadVideo(file, (pct) => setUploading({ name: file.name, pct }));
      setVideoUrls((u) => ({ ...u, [r.path]: URL.createObjectURL(file) }));
      setVideos((vs) => [...vs, { path: r.path, name: file.name, bytes: r.bytes, duration: Math.round(info.duration * 10) / 10, w: info.w, h: info.h }]);
    } catch (e) {
      setMsg(`Couldn't upload the video: ${e.message}`);
    } finally {
      setUploading(null);
    }
  };
  const move = (k, d) => setVideos((vs) => { const n = [...vs]; [n[k], n[k + d]] = [n[k + d], n[k]]; return n; });
  const stale = videos.filter((v) => v.film && (v.brand || "") !== (brand || "")).length;

  return (
    <div>
      <div style={label}>{title}</div>
      {videos.map((v, k) => (
        <div key={v.path} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 800, color: "#33415a", marginBottom: "4px" }}>
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={v.name}>
            {k + firstSlide} · {v.film ? "🎞 " : ""}{v.name} <span style={{ color: "#8a97ab", fontWeight: 700 }}>{v.duration ? `${v.duration}s` : ""}{v.bytes ? ` · ${Math.max(1, Math.round(v.bytes / 1048576))} MB` : ""}</span>
            {v.film && (v.brand || "") !== (brand || "") && <span style={{ color: "#b7791f", fontWeight: 900 }}> · old look</span>}
          </span>
          {v.film && <button onClick={() => setFilm({ editing: v.path, items: v.film.items })} disabled={!!film?.rendering} style={linkBtn} title="Change its plays or their fit">EDIT</button>}
          {k > 0 && <button onClick={() => move(k, -1)} style={linkBtn} title="Earlier">↑</button>}
          {k < videos.length - 1 && <button onClick={() => move(k, 1)} style={linkBtn} title="Later">↓</button>}
          <button onClick={() => setVideos((vs) => vs.filter((x) => x.path !== v.path))} style={{ ...linkBtn, color: "#a52a1e" }}>REMOVE</button>
        </div>
      ))}
      {stale > 0 && <div style={{ fontSize: "11px", fontWeight: 800, color: "#b7791f", marginBottom: "4px" }}>{stale} film video{stale > 1 ? "s are" : " is"} in the old look — Update videos puts {stale > 1 ? "them" : "it"} in this one.</div>}
      {videos.some((v) => v.duration > 60) && <div style={{ fontSize: "11px", fontWeight: 700, color: "#b7791f", marginBottom: "4px" }}>A clip over 60 seconds may be refused by Instagram in a carousel.</div>}
      {videos.some((v) => !v.film && v.w && v.h && Math.abs(v.w / v.h - 0.8) > 0.03) && <div style={{ fontSize: "11px", fontWeight: 700, color: "#b7791f", marginBottom: "4px" }}>Instagram shows a carousel in the cover&apos;s 4:5 shape: a clip of another shape may be cropped.</div>}
      {uploading
        ? <div style={{ fontSize: "12px", fontWeight: 800, color: BLUE }}>Uploading {uploading.name}… {Math.round(uploading.pct * 100)}%</div>
        : (
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            <label style={{ ...btn(false), display: "inline-block", padding: "5px 12px", cursor: "pointer" }}>
              + Add a video
              <input type="file" accept="video/mp4,video/quicktime" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; addFile(f); }} />
            </label>
            {player && !film && <button onClick={() => (room > 0 ? setFilm({ editing: null, items: [] }) : setMsg("A carousel takes 10 slides at most."))} style={{ ...btn(false), padding: "5px 12px" }}>🎞 From Film Manager</button>}
          </div>
        )}
      <div style={{ fontSize: "11px", fontWeight: 700, color: "#8a97ab", marginTop: "4px" }}>An outside clip: MP4 or MOV, up to 100 MB, as is. Film Manager plays are fitted and rendered here, under this post&apos;s frame.</div>
      {film && player && (
        <FilmWorkspace key={film.editing || "new"} player={player} start={film} win={win} frameSvg={frameSvg} brand={brand} setMsg={setMsg}
          onRendering={(on) => setFilm((f) => (f ? { ...f, rendering: on } : f))}
          onClose={() => setFilm(null)}
          onDone={(v) => {
            setVideoUrls((u) => ({ ...u, [v.path]: URL.createObjectURL(v.previewBlob) }));
            setVideos((vs) => (film.editing ? vs.map((x) => (x.path === film.editing ? v : x)) : [...vs, v]));
            setFilm(null);
          }} />
      )}
    </div>
  );
}

// ── The film workspace (user, 2026-11-28: "all plays should be accessible
// from here — this is where he picks plays to add; the circles on the film
// show here too"). Full screen:
//   left    his Film Manager plays (filters) — click one to watch it on the
//           stage, + adds it to this video (C on a play being watched adds
//           it with that keyframe)
//   center  the stage: the whole play, the post's frame over it (50% by
//           default), his Film Manager mark (circle / arrow) on the film —
//           from the play's start until the moment it was put down, as the
//           Film Manager shows it, and as the render draws it
//   right   this video's outline (order, fit keys, marks on/off) and Render
// Drag moves the film and the wheel sizes it — only a draft; C (or ◆ Key
// here) sets the keyframe at that moment (user, 2026-11-28: keys on C, never
// automatically).
const PAD_X = 420;
const PAD_Y = 300;
const STAGE_W = CLIP_W + PAD_X * 2;
const STAGE_H = CLIP_H + PAD_Y * 2;
const DARK = "#0f1522";
const PANEL = "#161e2e";
const LINE = "#26324a";
const SOFT = "#8a97ab";
const mini = { border: `1px solid ${LINE}`, background: PANEL, color: "#e6ebf3", borderRadius: 5, padding: "3px 7px", fontSize: "11px", fontWeight: 900, cursor: "pointer", minWidth: "30px" };
const chip = (on) => ({ border: `1px solid ${on ? GOLD : LINE}`, background: on ? GOLD : "transparent", color: on ? DARK : "#cfd6e2", borderRadius: 999, padding: "2px 9px", fontSize: "11px", fontWeight: 900, cursor: "pointer" });
const sec = (x) => `${(Math.round(x * 10) / 10).toFixed(1)}s`;
const row = { display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap", color: "#cfd6e2", fontSize: "12px", fontWeight: 800, minHeight: "30px" };
const rowLabel = { width: "40px", fontSize: "10px", fontWeight: 900, color: SOFT, letterSpacing: "0.08em" };
const darkBtn = (primary) => ({ border: `1px solid ${primary ? GOLD : LINE}`, background: primary ? GOLD : PANEL, color: primary ? DARK : "#e6ebf3", borderRadius: 6, padding: "5px 12px", fontSize: "12px", fontWeight: 900, cursor: "pointer" });

function FilmWorkspace({ player, start, win, frameSvg, brand, setMsg, onClose, onDone, onRendering }) {
  const key = `wd_${player.id}`;
  const [plays, setPlays] = useState(null);
  const [games, setGames] = useState({});
  const [items, setItems] = useState(start.items || []);
  const [filter, setFilter] = useState("all");
  const [year, setYear] = useState("all");
  const [q, setQ] = useState("");
  // On the stage: { item: index } (in the video) or { play: id } (being watched).
  const [sel, setSel] = useState(() => (start.items?.length ? { item: 0 } : null));
  const [phase, setPhase] = useState("");
  const [access, setAccess] = useState("");
  const [opacity, setOpacity] = useState(0.5);
  const cancel = useRef(false);
  useEffect(() => {
    let c = false;
    playsForPlayer(key).then(async (ps) => {
      const gs = await gamesByIds([...new Set(ps.map((p) => p.gameId))]).catch(() => []);
      if (c) return;
      setGames(Object.fromEntries(gs.map((g) => [g.id, g])));
      setPlays(ps);
    }).catch((e) => { if (!c) { setPlays([]); setMsg(`Couldn't load his plays: ${e.message}`); } });
    savedRoot().then(async (h) => { if (!c) setAccess(h ? await rootAccess(h).catch(() => "denied") : "none"); });
    return () => { c = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // A video saved before marks were carried: its plays' marks, from the plays.
  useEffect(() => {
    if (!plays) return;
    setItems((xs) => xs.map((it) => {
      if (it.spot !== undefined && it.fmSpot !== undefined) return it;
      const fm = markOf(plays.find((p) => p.id === it.playId)?.players?.[key]);
      return { ...it, spot: it.spot !== undefined ? it.spot : fm, fmSpot: fm };
    }));
  }, [plays, key]);
  const allow = async () => {
    try {
      let h = await savedRoot();
      if (!h) h = await pickRoot();
      setAccess(await rootAccess(h, true));
    } catch (e) { if (e.name !== "AbortError") setMsg(e.message); }
  };
  const gameName = (g, p) => g?.name || p.file || p.gameId;
  const yearOf = (g) => String(g?.season || (String(g?.date || "").match(/20\d\d/) || [])[0] || "");
  const years = useMemo(() => [...new Set((plays || []).map((p) => yearOf(games[p.gameId])).filter(Boolean))].sort().reverse(), [plays, games]); // eslint-disable-line react-hooks/exhaustive-deps
  const labels = useMemo(() => [...new Set((plays || []).map((p) => p.players?.[key]?.label).filter(Boolean))], [plays, key]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (plays || []).filter((p) => {
      const tg = p.players?.[key] || {};
      if (year !== "all" && yearOf(games[p.gameId]) !== year) return false;
      if (t && !gameName(games[p.gameId], p).toLowerCase().includes(t)) return false;
      if (filter === "washed") return !!tg.wash?.keys?.length;
      if (filter === "marked") return !!tg.spot;
      if (filter !== "all") return tg.label === filter;
      return true;
    }).sort((a, b) => yearOf(games[b.gameId]).localeCompare(yearOf(games[a.gameId])) || String(a.gameId).localeCompare(String(b.gameId)) || a.in - b.in);
  }, [plays, filter, year, q, games]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = useMemo(() => items.reduce((m, it) => ({ ...m, [it.playId]: (m[it.playId] || 0) + 1 }), {}), [items]);
  const itemOf = (p) => playItem(p, key, { name: gameName(games[p.gameId], p) }, win);
  const add = (p, fitted = null) => {
    const it = { ...itemOf(p), ...(fitted || {}) };
    setItems((xs) => [...xs, it]);
    setSel({ item: items.length });
    return items.length;
  };
  const move = (k, d) => {
    setItems((xs) => { const n = [...xs]; [n[k], n[k + d]] = [n[k + d], n[k]]; return n; });
    if (sel?.item === k) setSel({ item: k + d });
  };
  const removeAt = (k) => {
    setItems((xs) => xs.filter((_, j) => j !== k));
    if (sel?.item === k) setSel(null);
    else if (sel?.item > k) setSel({ item: sel.item - 1 });
  };
  const total = clipLen(items);
  const watching = sel?.play ? (plays || []).find((p) => p.id === sel.play) : null;
  const stageItem = sel?.item != null ? items[sel.item] : watching ? itemOf(watching) : null;
  // A change on the stage: to the video's item — or, on a play being
  // watched, it's added first (with the change).
  const changeStage = (it) => {
    if (sel?.item != null) setItems((xs) => xs.map((x, j) => (j === sel.item ? it : x)));
    else if (watching) add(watching, it);
  };

  const render = async () => {
    if (!items.length) return;
    cancel.current = false;
    onRendering(true);
    try {
      const name = `${player.First} ${player.Last} · ${items.length} play${items.length > 1 ? "s" : ""}`;
      const v = await renderAndUpload({ items, win, frameSvg, brand, name, onPhase: setPhase, isCancelled: () => cancel.current });
      setMsg(`Rendered "${name}" (${v.duration}s) — it's in the post's videos. Save the post to keep it.`);
      onDone(v);
    } catch (e) {
      setMsg(e.message === "cancelled" ? "Render cancelled." : `Couldn't render the video: ${e.message}`);
    } finally {
      setPhase("");
      onRendering(false);
    }
  };
  const close = () => {
    if (phase) return;
    if (items.length && JSON.stringify(items) !== JSON.stringify(start.items || []) && !window.confirm("Close without rendering? This video's plays and fits aren't kept.")) return;
    onClose();
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 40000, background: DARK, color: "#e6ebf3", display: "grid", gridTemplateRows: "auto 1fr", fontFamily: "Arial, sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 12px", borderBottom: `1px solid ${LINE}`, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 900, fontSize: "14px" }}>🎞 {start.editing ? "Edit film video" : "New film video"} · {player.First} {player.Last}</div>
        {access && access !== "granted" && (
          <span style={{ fontSize: "12px", fontWeight: 800, color: GOLD, display: "inline-flex", gap: "6px", alignItems: "center" }}>
            The film folder isn&apos;t open on this computer.
            <button onClick={allow} style={darkBtn(true)}>{access === "none" ? "Choose the film folder" : "Allow the film folder"}</button>
          </span>
        )}
        <label style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 800, color: "#cfd6e2" }}>
          Frame <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} /> {Math.round(opacity * 100)}%
        </label>
        <button onClick={close} disabled={!!phase} style={darkBtn(false)}>Close</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(250px, 320px) 1fr minmax(250px, 320px)", minHeight: 0 }}>
        {/* His plays. */}
        <div style={{ borderRight: `1px solid ${LINE}`, display: "flex", flexDirection: "column", minHeight: 0, background: PANEL }}>
          <div style={{ padding: "8px", display: "grid", gap: "6px", borderBottom: `1px solid ${LINE}` }}>
            <div style={{ fontSize: "10px", fontWeight: 900, color: SOFT, letterSpacing: "0.08em" }}>HIS PLAYS{plays ? ` · ${shown.length} of ${plays.length}` : ""}</div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a game…" style={{ background: DARK, border: `1px solid ${LINE}`, borderRadius: 6, color: "#fff", padding: "6px 8px", fontSize: "12px", fontWeight: 700 }} />
            {years.length > 1 && <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>{[["all", "All years"], ...years.map((y) => [y, y])].map(([v, t]) => <button key={v} onClick={() => setYear(v)} style={chip(year === v)}>{t}</button>)}</div>}
            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
              {[["all", "All"], ["marked", "◯ Marked"], ["washed", "Washed"], ...labels.map((l) => [l, l])].map(([v, t]) => <button key={v} onClick={() => setFilter(v)} style={chip(filter === v)}>{t}</button>)}
            </div>
          </div>
          <div style={{ overflowY: "auto", flex: 1 }}>
            {!plays && <div style={{ padding: "10px", fontSize: "12px", fontWeight: 700, color: SOFT }}>Loading his plays…</div>}
            {plays && !plays.length && <div style={{ padding: "10px", fontSize: "12px", fontWeight: 700, color: SOFT }}>No plays of his in the Film Manager yet.</div>}
            {shown.map((p) => {
              const tg = p.players?.[key] || {};
              const g = games[p.gameId];
              const l = Number(tg.trim?.out ?? p.out) - Number(tg.trim?.in ?? p.in);
              const on = sel?.play === p.id || (sel?.item != null && items[sel.item]?.playId === p.id);
              return (
                <div key={p.id} onClick={() => setSel({ play: p.id })} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 700, padding: "6px 8px", borderBottom: `1px solid ${LINE}`, cursor: "pointer", background: on ? "#22304a" : "transparent", borderLeft: `3px solid ${on ? GOLD : "transparent"}` }}>
                  <span style={{ color: SOFT, width: "26px" }}>{yearOf(g) ? `'${yearOf(g).slice(2)}` : ""}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={gameName(g, p)}>{gameName(g, p)}</span>
                    <span style={{ display: "flex", gap: "5px", alignItems: "center", marginTop: "2px", fontSize: "10px", fontWeight: 900 }}>
                      {tg.label && <span style={{ background: LABEL_COLORS[tg.label] || SOFT, color: "#fff", borderRadius: 4, padding: "0 5px" }}>{tg.label}</span>}
                      {tg.spot && <span style={{ color: GOLD }}>{(tg.spot.kind || (tg.legacy?.mark === "arrow" ? "arrow" : "circle")) === "arrow" ? "▼" : "◯"}</span>}
                      {tg.wash?.keys?.length ? <span style={{ color: "#6fb1ff" }}>WASHED</span> : null}
                      <span style={{ color: SOFT }}>{fmt(p.in)} · {len1(l)}</span>
                      {count[p.id] ? <span style={{ color: "#5fd08a" }}>✓ IN{count[p.id] > 1 ? ` ×${count[p.id]}` : ""}</span> : null}
                    </span>
                  </span>
                  <button onClick={(e) => { e.stopPropagation(); add(p); }} style={{ ...darkBtn(false), padding: "3px 8px" }} title="Add to this video">+</button>
                </div>
              );
            })}
          </div>
        </div>
        {/* The stage. */}
        <div style={{ minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "10px" }}>
          {stageItem
            ? <FitStage key={sel?.item != null ? `i${sel.item}-${stageItem.playId}` : `p${stageItem.playId}`} item={stageItem} inVideo={sel?.item != null} win={win} frameSvg={frameSvg} opacity={opacity} pkey={key} setMsg={setMsg}
              onChange={changeStage} onAdd={() => watching && add(watching)} />
            : <div style={{ color: SOFT, fontWeight: 800, fontSize: "14px", textAlign: "center" }}>Pick one of his plays on the left to watch it here,<br />then + to add it to this video.</div>}
        </div>
        {/* This video. */}
        <div style={{ borderLeft: `1px solid ${LINE}`, display: "flex", flexDirection: "column", minHeight: 0, background: PANEL }}>
          <div style={{ padding: "8px", borderBottom: `1px solid ${LINE}`, fontSize: "10px", fontWeight: 900, color: SOFT, letterSpacing: "0.08em" }}>THIS VIDEO · {items.length} PLAY{items.length === 1 ? "" : "S"} · {len1(total)}</div>
          <div style={{ overflowY: "auto", flex: 1 }}>
            {!items.length && <div style={{ padding: "10px", fontSize: "12px", fontWeight: 700, color: SOFT }}>No plays yet. They run back to back, top to bottom.</div>}
            {items.map((it, k) => {
              const on = sel?.item === k;
              const keys = it.keys?.length || 0;
              return (
                <div key={`${it.playId}-${k}`} onClick={() => setSel({ item: k })} style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "12px", fontWeight: 800, padding: "6px 8px", borderBottom: `1px solid ${LINE}`, cursor: "pointer", background: on ? "#22304a" : "transparent", borderLeft: `3px solid ${on ? GOLD : "transparent"}` }}>
                  <span style={{ color: SOFT, width: "16px" }}>{k + 1}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={it.game}>{it.game}</span>
                    <span style={{ display: "flex", gap: "5px", fontSize: "10px", fontWeight: 900, marginTop: "2px" }}>
                      {it.label && <span style={{ background: LABEL_COLORS[it.label] || SOFT, color: "#fff", borderRadius: 4, padding: "0 5px" }}>{it.label}</span>}
                      <span style={{ color: keys ? "#5fd08a" : SOFT }}>{keys ? `◆${keys} fit` : "cover"}</span>
                      {it.spot && <span style={{ color: it.marks === false ? SOFT : GOLD }}>{it.marks === false ? "mark off" : "◯ mark"}</span>}
                      <span style={{ color: SOFT }}>{len1(itemLen(it))}</span>
                    </span>
                  </span>
                  {k > 0 && <button onClick={(e) => { e.stopPropagation(); move(k, -1); }} style={{ ...linkBtn, color: "#cfd6e2" }}>↑</button>}
                  {k < items.length - 1 && <button onClick={(e) => { e.stopPropagation(); move(k, 1); }} style={{ ...linkBtn, color: "#cfd6e2" }}>↓</button>}
                  <button onClick={(e) => { e.stopPropagation(); removeAt(k); }} style={{ ...linkBtn, color: "#ff7a6b" }}>✕</button>
                </div>
              );
            })}
          </div>
          <div style={{ padding: "8px", borderTop: `1px solid ${LINE}`, display: "grid", gap: "6px" }}>
            {total > 0 && total < 3 && <div style={{ fontSize: "11px", fontWeight: 800, color: GOLD }}>Instagram wants a carousel video of 3 seconds or more.</div>}
            {total > 60 && <div style={{ fontSize: "11px", fontWeight: 800, color: GOLD }}>Over 60 seconds — Instagram may refuse it in a carousel.</div>}
            <button onClick={render} disabled={!items.length || !!phase || total < 3 || access !== "granted"} style={{ ...darkBtn(true), padding: "9px 12px", opacity: !items.length || phase || total < 3 || access !== "granted" ? 0.5 : 1 }}>
              {start.editing ? "Render again" : "Render & add to post"}
            </button>
            {phase && <div style={{ display: "flex", gap: "6px", alignItems: "center", fontSize: "11px", fontWeight: 800, color: "#6fb1ff" }}>{phase}<button onClick={() => { cancel.current = true; }} style={{ ...linkBtn, color: "#ff7a6b", marginLeft: "auto" }}>CANCEL</button></div>}
          </div>
        </div>
      </div>
    </div>
  );
}

// The stage for one play: the whole film, the frame over it, his mark.
function FitStage({ pkey, item, inVideo, win, frameSvg, opacity, setMsg, onChange, onAdd }) {
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const frameImg = useRef(null);
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState("");
  const [t, setT] = useState(item.in);
  const [playing, setPlaying] = useState(false);
  const [ar, setAr] = useState(item.ar || DEFAULT_AR);
  // The view being moved / sized: a draft until C keys it (user, 2026-11-28:
  // "a keyframe is set by pressing C, not automatically").
  const draft = useRef(null);
  const [drafted, setDrafted] = useState(false);
  const setDraft = (v) => { draft.current = v; setDrafted(!!v); };
  const itemRef = useRef(item);
  itemRef.current = item;
  const off = file?.offset || 0;
  // The mark tool (O): click places his mark on the film, drag moves it,
  // the wheel sizes it — this video's copy of his Film Manager mark.
  const [markTool, setMarkTool] = useState(false);
  const live = useRef({});
  live.current = { opacity, ar, off, markTool };

  useEffect(() => {
    if (!frameSvg) return undefined;
    const u = URL.createObjectURL(new Blob([frameSvg], { type: "image/svg+xml" }));
    const i = new Image();
    i.onload = () => { frameImg.current = i; };
    i.src = u;
    return () => URL.revokeObjectURL(u);
  }, [frameSvg]);
  useEffect(() => {
    let c = false;
    filmFilesFor([item], true).then(({ files, access }) => {
      if (c) return;
      const f = files[item.gameId];
      if (!f) { setMsg(access === "granted" ? `No film on this computer for ${item.game}.` : "Open the Film Manager's folder first (Allow the film folder)."); return; }
      setFile(f);
    });
    return () => { c = true; };
  }, [item.gameId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!file) return undefined;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const placeAt = (time) => draft.current || fitAt(itemRef.current.keys, time, win, live.current.ar);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cv = canvasRef.current;
      const v = videoRef.current;
      if (!cv) return;
      const L = live.current;
      const it = itemRef.current;
      const ctx = cv.getContext("2d");
      const k = cv.width / STAGE_W;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#1b2130";
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.setTransform(k, 0, 0, k, PAD_X * k, PAD_Y * k);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, CLIP_W, CLIP_H);
      const time = v ? v.currentTime + L.off : it.in;
      if (v && !v.paused) {
        if (time >= it.out - 0.02) v.currentTime = Math.max(0, it.in - L.off);
        setT(time);
      }
      if (v && v.readyState >= 2) {
        const r = fitRect(placeAt(time), L.ar);
        ctx.drawImage(v, r.x, r.y, r.w, r.h);
        // His Film Manager mark, as it'll be in the video.
        // (Always up while the mark tool is on, so it can be placed / moved.)
        if (L.markTool && it.spot && it.marks !== false) {
          const sp = it.spot;
          const kind = sp.kind || "circle";
          drawMark(ctx, kind, r.x + sp.x * r.w, r.y + sp.y * r.h, (sp.size || MARK_SIZES[kind]) * r.h, spotShowing(it, time) ? sp.color || GOLD : "rgba(246,162,29,0.45)");
        } else drawSpot(ctx, it, time, r);
      }
      ctx.fillStyle = "rgba(10,14,24,0.55)";
      ctx.fillRect(-PAD_X, -PAD_Y, STAGE_W, PAD_Y);
      ctx.fillRect(-PAD_X, CLIP_H, STAGE_W, PAD_Y);
      ctx.fillRect(-PAD_X, 0, PAD_X, CLIP_H);
      ctx.fillRect(CLIP_W, 0, PAD_X, CLIP_H);
      if (frameImg.current) { ctx.globalAlpha = L.opacity; ctx.drawImage(frameImg.current, 0, 0, CLIP_W, CLIP_H); ctx.globalAlpha = 1; }
      ctx.lineWidth = 4;
      ctx.setLineDash([18, 12]);
      ctx.strokeStyle = GOLD;
      ctx.strokeRect(win.x, win.y, win.w, win.h);
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.lineWidth = 3;
      ctx.strokeRect(0, 0, CLIP_W, CLIP_H);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [win]); // eslint-disable-line react-hooks/exhaustive-deps

  const time = () => (videoRef.current ? videoRef.current.currentTime + off : t);
  const keyHere = (view = null) => {
    const tt = Math.round(time() * 100) / 100;
    const f = view || placeAt(tt);
    onChange({ ...itemRef.current, ar, keys: setKey(itemRef.current.keys, { t: tt, x: Math.round(f.x * 10) / 10, y: Math.round(f.y * 10) / 10, w: Math.round(f.w * 10) / 10 }) });
    setDraft(null);
    setFlash(`◆ Keyframe at ${len1(Math.max(0, tt - itemRef.current.in))}`);
  };
  const [flash, setFlash] = useState("");
  useEffect(() => { if (!flash) return undefined; const x = setTimeout(() => setFlash(""), 1200); return () => clearTimeout(x); }, [flash]);
  const toStage = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    const k = STAGE_W / r.width;
    return { x: (e.clientX - r.left) * k - PAD_X, y: (e.clientY - r.top) * k - PAD_Y };
  };
  const dragRef = useRef(null);
  // Where the film is on the stage now, and a point → normalized on the film.
  const filmRect = () => fitRect(placeAt(time()), ar);
  const onFilm = (p) => { const r = filmRect(); return { x: Math.max(0, Math.min(1, (p.x - r.x) / r.w)), y: Math.max(0, Math.min(1, (p.y - r.y) / r.h)) }; };
  const MARK_DEFAULT = { kind: "circle", size: MARK_SIZES.circle };
  const setSpot = (patch) => {
    const it = itemRef.current;
    const base = it.spot || { ...MARK_DEFAULT, x: 0.5, y: 0.5, t: Math.round(time() * 100) / 100 };
    onChange({ ...it, marks: true, spot: { ...base, ...patch } });
  };
  // Is the pointer on his mark (while it's up)?
  const onMark = (p) => {
    const it = itemRef.current;
    if (!it.spot || it.marks === false || (!markTool && !spotShowing(it, time()))) return false;
    const r = filmRect();
    const kind = it.spot.kind || "circle";
    const sz = (it.spot.size || MARK_SIZES[kind]) * r.h;
    const mx = r.x + it.spot.x * r.w;
    const my = r.y + it.spot.y * r.h - (kind === "arrow" ? sz : 0);
    return Math.hypot(p.x - mx, p.y - my) <= sz * 1.3;
  };
  const down = (e) => {
    e.preventDefault();
    canvasRef.current.setPointerCapture?.(e.pointerId);
    const p = toStage(e);
    if (markTool || onMark(p)) {
      if (markTool && !onMark(p)) setSpot(onFilm(p));
      dragRef.current = { mark: true };
      return;
    }
    dragRef.current = { p, f: { ...placeAt(time()) } };
  };
  const moveP = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const p = toStage(e);
    if (d.mark) { setSpot(onFilm(p)); return; }
    setDraft({ ...d.f, x: d.f.x + (p.x - d.p.x), y: d.f.y + (p.y - d.p.y) });
  };
  const up = () => { dragRef.current = null; };
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const p = toStage(e);
      // Over his mark (or with the mark tool): the wheel sizes the mark.
      if (markTool || onMark(p)) {
        const it = itemRef.current;
        if (!it.spot) return;
        const kind = it.spot.kind || "circle";
        setSpot({ size: Math.round(Math.max(0.015, Math.min(0.4, (it.spot.size || MARK_SIZES[kind]) * Math.exp(-e.deltaY * 0.0015))) * 1000) / 1000 });
        return;
      }
      const f = placeAt(time());
      const w = Math.max(200, Math.min(9000, f.w * Math.exp(-e.deltaY * 0.0015)));
      const g = w / f.w;
      setDraft({ x: p.x + (f.x - p.x) * g, y: p.y + (f.y - p.y) * g, w });
    };
    cv.addEventListener("wheel", onWheel, { passive: false });
    return () => cv.removeEventListener("wheel", onWheel);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const seek = (tt) => {
    const v = videoRef.current;
    setT(tt);
    if (v) v.currentTime = Math.max(0, tt - off);
  };
  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) { if (time() >= item.out - 0.05) seek(item.in); v.play().catch(() => {}); setPlaying(true); } else { v.pause(); setPlaying(false); }
  };
  // Trim (user, 2026-11-28 — as the Breakdown Studio's play editor): crop
  // the play tighter or reach up to 30 s past his cut, this video only.
  const cutIn = item.cutIn ?? item.in;
  const cutOut = item.cutOut ?? item.out;
  const r2 = (x) => Math.round(x * 100) / 100;
  const reach = (side, v) => {
    const it = itemRef.current;
    const vd = videoRef.current?.duration;
    const fileEnd = vd ? off + vd - 0.05 : Infinity;
    const next = side === "in"
      ? { ...it, cutIn, cutOut, in: r2(Math.max(Math.max(0, cutIn - 30), Math.min(v, it.out - 0.3))) }
      : { ...it, cutIn, cutOut, out: r2(Math.min(Math.min(cutOut + 30, fileEnd), Math.max(v, it.in + 0.3))) };
    onChange(next);
    seek(side === "in" ? next.in : Math.max(next.in, next.out - 1));
  };
  const keys = item.keys || [];
  const near = keys.find((k) => Math.abs(k.t - t) < 0.15);
  const removeKey = () => { if (near) onChange({ ...item, keys: keys.filter((k) => k !== near) }); };
  useEffect(() => {
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
      if (e.code === "Space") { e.preventDefault(); toggle(); } else if (e.key === "c" || e.key === "C") { e.preventDefault(); keyHere(); } else if (e.key === "o" || e.key === "O") { e.preventDefault(); setMarkTool((m) => !m); }
      else if (e.key === "i" || e.key === "I") { e.preventDefault(); reach("in", time()); } else if (e.key === "Escape" && markTool) setMarkTool(false); else if ((e.key === "p" || e.key === "P") && !e.ctrlKey) { e.preventDefault(); reach("out", time()); }
      else if (e.key === "ArrowRight") { e.preventDefault(); seek(Math.min(item.out, time() + (e.shiftKey ? 1 : 1 / 30))); } else if (e.key === "ArrowLeft") { e.preventDefault(); seek(Math.max(item.in, time() - (e.shiftKey ? 1 : 1 / 30))); } else if (e.key === "Delete" || e.key === "Backspace") removeKey();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const span = Math.max(0.1, item.out - item.in);
  const pct = (x) => `${((x - item.in) / span) * 100}%`;
  return (
    <div style={{ display: "grid", gap: "8px", justifyItems: "center", width: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", width: "100%", maxWidth: "760px" }}>
        <div style={{ flex: 1, minWidth: 0, fontWeight: 900, fontSize: "13px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {inVideo ? "Fitting" : "Watching"} · {item.game}{item.label ? ` · ${item.label}` : ""}
        </div>
        {!inVideo && <button onClick={onAdd} style={darkBtn(true)}>+ Add to video</button>}
      </div>
      <div style={{ position: "relative", maxWidth: "100%" }}>
      {(drafted || flash || markTool) && (
        <div style={{ position: "absolute", left: "50%", top: 10, transform: "translateX(-50%)", zIndex: 2, background: flash ? GOLD : "rgba(11,26,46,0.85)", color: flash ? DARK : "#fff", border: `1px solid ${GOLD}`, borderRadius: 999, padding: "4px 12px", fontSize: "12px", fontWeight: 900, whiteSpace: "nowrap", pointerEvents: "none" }}>
          {flash || (markTool ? "Mark tool · click his spot, drag to move, scroll to size · O / Esc to finish" : "Moved · not keyed — press C to set a keyframe here")}
        </div>
      )}
      <canvas ref={canvasRef} width={Math.round(STAGE_W / 2)} height={Math.round(STAGE_H / 2)} onPointerDown={down} onPointerMove={moveP} onPointerUp={up} onPointerCancel={up}
        style={{ height: "calc(100vh - 230px)", maxWidth: "100%", aspectRatio: `${STAGE_W} / ${STAGE_H}`, cursor: markTool ? "crosshair" : "grab", touchAction: "none", borderRadius: "6px", display: "block" }} />
      </div>
      {url && <video ref={videoRef} src={url} muted playsInline preload="auto" style={{ display: "none" }}
        onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.videoWidth && v.videoHeight) setAr(v.videoWidth / v.videoHeight); v.currentTime = Math.max(0, item.in - off); v.play().then(() => setPlaying(true)).catch(() => {}); }} />}
      <div style={{ width: "100%", maxWidth: "820px", display: "grid", gap: "6px", fontVariantNumeric: "tabular-nums" }}>
        {/* Transport: fixed widths, so nothing shifts as the time ticks. */}
        <div style={{ display: "grid", gridTemplateColumns: "92px 118px 1fr", gap: "8px", alignItems: "center" }}>
          <button onClick={toggle} style={{ ...darkBtn(true), width: "92px" }}>{playing ? "⏸ Pause" : "▶ Play"}</button>
          <span style={{ fontSize: "12px", fontWeight: 900, color: "#cfd6e2", textAlign: "center" }}>{sec(Math.max(0, t - item.in))} / {sec(span)}</span>
          <div style={{ position: "relative", height: "26px" }}>
            <input type="range" min={item.in} max={item.out} step={1 / 30} value={Math.min(item.out, Math.max(item.in, t))} onChange={(e) => seek(Number(e.target.value))} style={{ width: "100%", margin: 0, position: "absolute", top: 4 }} />
            {item.spot && item.marks !== false && item.spot.t > item.in && <div title="His mark shows until here" style={{ position: "absolute", left: 0, width: pct(Math.min(item.out, item.spot.t)), top: 22, height: 3, background: GOLD, opacity: 0.6, borderRadius: 2 }} />}
            {keys.filter((k) => k.t >= item.in && k.t <= item.out).map((k) => (
              <button key={k.t} onClick={() => seek(k.t)} style={{ position: "absolute", left: pct(k.t), top: -6, transform: "translateX(-50%)", border: "none", background: "none", color: GOLD, cursor: "pointer", fontSize: "13px", padding: 0 }}>◆</button>
            ))}
          </div>
        </div>
        {/* Fit. */}
        <div style={row}>
          <span style={rowLabel}>FIT</span>
          <button onClick={() => keyHere()} style={darkBtn(true)} title="Key the view as it is now (C)">◆ Key here (C)</button>
          <button onClick={removeKey} disabled={!near} style={{ ...darkBtn(false), color: "#ff7a6b", opacity: near ? 1 : 0.35 }}>✕ Delete key</button>
          <button onClick={() => setDraft(null)} disabled={!drafted} style={{ ...darkBtn(false), opacity: drafted ? 1 : 0.35 }} title="Back to the keyed view">Undo move</button>
          <button onClick={() => { setDraft(null); onChange({ ...item, keys: [] }); }} style={darkBtn(false)} title="Remove every keyframe: the film covers the window">Clear keys</button>
          <button onClick={() => setDraft({ ...coverFit(win, ar), w: win.w })} style={darkBtn(false)} title="The whole width of the film inside the window — press C to key it">Whole width</button>
          <button onClick={() => hisWash(item, pkey).then((ks) => (ks ? onChange({ ...item, keys: washKeysToFit(ks, win, ar) }) : setMsg("That play has no wash.")))} style={darkBtn(false)} title="Start again from his Film Manager wash">Use his wash</button>
        </div>
        {/* Trim. */}
        <div style={row}>
          <span style={rowLabel}>TRIM</span>
          {[["in", "Start", item.in - cutIn], ["out", "End", item.out - cutOut]].map(([side, l, d]) => (
            <span key={side} style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
              <span style={{ fontWeight: 900, color: "#fff", width: "34px" }}>{l}</span>
              {[-1, -0.5, 0.5, 1].map((n) => <button key={n} onClick={() => reach(side, item[side] + n)} style={mini}>{n > 0 ? `+${n}` : n}</button>)}
              <button onClick={() => reach(side, time())} style={mini} title={side === "in" ? "Start the play at this frame (I)" : "End the play at this frame (P)"}>Here</button>
              <span style={{ width: "96px", color: Math.abs(d) > 0.01 ? GOLD : SOFT }}>{Math.abs(d) < 0.01 ? "as cut" : `${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(2)}s ${side === "in" ? (d < 0 ? "earlier" : "later") : (d > 0 ? "longer" : "shorter")}`}</span>
            </span>
          ))}
          <button onClick={() => { onChange({ ...item, cutIn, cutOut, in: cutIn, out: cutOut }); seek(cutIn); }} disabled={Math.abs(item.in - cutIn) < 0.01 && Math.abs(item.out - cutOut) < 0.01} style={{ ...mini, opacity: Math.abs(item.in - cutIn) < 0.01 && Math.abs(item.out - cutOut) < 0.01 ? 0.35 : 1 }}>As cut</button>
        </div>
        {/* His mark. */}
        <div style={row}>
          <span style={rowLabel}>MARK</span>
          <button onClick={() => setMarkTool((m) => !m)} style={{ ...darkBtn(markTool), width: "112px" }} title="Click his spot on the film, drag to move it, scroll to size it (O)">{markTool ? "✓ Placing" : item.spot ? "✥ Move (O)" : "+ Add mark (O)"}</button>
          {[["circle", "◯ Circle"], ["arrow", "▼ Arrow"]].map(([k, l]) => (
            <button key={k} onClick={() => setSpot({ kind: k, size: MARK_SIZES[k] })} disabled={!item.spot} style={{ ...mini, ...((item.spot?.kind || "circle") === k && item.spot ? { background: GOLD, color: DARK, borderColor: GOLD } : {}), opacity: item.spot ? 1 : 0.35 }}>{l}</button>
          ))}
          <button onClick={() => setSpot({ size: Math.max(0.015, r2((item.spot?.size || MARK_SIZES.circle) / 1.15 * 1000) / 1000) })} disabled={!item.spot} style={{ ...mini, opacity: item.spot ? 1 : 0.35 }} title="Smaller">−</button>
          <button onClick={() => setSpot({ size: Math.min(0.4, r2((item.spot?.size || MARK_SIZES.circle) * 1.15 * 1000) / 1000) })} disabled={!item.spot} style={{ ...mini, opacity: item.spot ? 1 : 0.35 }} title="Bigger">+</button>
          <span style={{ width: "112px", color: item.spot ? "#cfd6e2" : SOFT }}>{item.spot ? `until ${sec(Math.max(0, item.spot.t - item.in))}` : "no mark"}</span>
          <button onClick={() => setSpot({ t: r2(time()) })} disabled={!item.spot} style={{ ...mini, opacity: item.spot ? 1 : 0.35 }} title="It shows from the play's start until this frame">Until here</button>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "4px", opacity: item.spot ? 1 : 0.35 }}>
            <input type="checkbox" disabled={!item.spot} checked={!!item.spot && item.marks !== false} onChange={(e) => onChange({ ...item, marks: e.target.checked })} /> Show
          </label>
          <button onClick={() => onChange({ ...item, spot: item.fmSpot ?? null, marks: true })} disabled={JSON.stringify(item.spot ?? null) === JSON.stringify(item.fmSpot ?? null)} style={{ ...mini, opacity: JSON.stringify(item.spot ?? null) === JSON.stringify(item.fmSpot ?? null) ? 0.35 : 1 }} title="Back to his Film Manager mark">Film Manager&apos;s</button>
          <button onClick={() => { setMarkTool(false); onChange({ ...item, spot: null }); }} disabled={!item.spot} style={{ ...mini, color: "#ff7a6b", opacity: item.spot ? 1 : 0.35 }}>Remove</button>
        </div>
        <div style={{ color: SOFT, fontSize: "11px", fontWeight: 700 }}>
          Drag to move the film, scroll to size it, then C sets a keyframe at this moment{inVideo ? "" : " (C also adds the play to the video)"} — nothing is keyed until C. Drag his mark to move it, scroll over it to size it (O: mark tool). Trim and mark changes are for this video only; the Film Manager isn&apos;t touched. Space play · ←/→ a frame (Shift: a second) · I / P: start / end here · Delete removes the key here.
        </div>
      </div>
    </div>
  );
}

// His wash keys on the play, read fresh (it may have been washed since).
async function hisWash(item, pkey) {
  const p = await getPlay(item.playId).catch(() => null);
  const keys = p?.players?.[pkey]?.wash?.keys;
  return keys?.length ? keys : null;
}
