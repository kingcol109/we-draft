// src/components/admin/HolderVideos.jsx
//
// Admin → Videos → Generate (user, 2026-12-25). Two kinds of player video:
//   KC Videos     — King Cold's own (the videos collection), a Mediavine id
//                   added through Video Management → Mediavine prep.
//   Holder Videos — generated here (utils/video/holderVideo.js): ~1:25, no
//                   voice, plays on his page until a KC Video with a
//                   Mediavine id replaces it.
// The list: every player with what he has, recommended = the most viewed
// pages (analytics, last 30 days) with no video of any kind. A player: the
// preview (drag his action shot, pick which one), Render MP4 + thumbnail,
// the Mediavine form's fields, then paste the embed back → players.{id}.
// HolderVideo = { id, month } (the player page reads it with the player —
// no extra read). The picture choices: config/holderVideos.players.{id}.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { collection, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "../../firebase";
import { CopyRow } from "./MediavinePrep";
import { mediavineIdFrom } from "../../utils/mediavineVideo";
import { rebuildClassVideos } from "../../utils/video/classVideosData";
import { DEFAULT_POS, H, THUMB_AT, W, drawHolder, ensureHolderFonts, holderFields, holderImages, lengthOf, loadHolder, monthKey, monthLabel, scenesOf } from "../../utils/video/holderVideo";
import { canvasToMp4, downloadBlob } from "../../utils/video/canvasMp4";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const CFG = doc(db, "config", "holderVideos");
const PREVIEW_W = 960;
const K = PREVIEW_W / W;

const chip = (bg, fg = "#fff") => ({ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 20, background: bg, color: fg, fontSize: 10, fontWeight: 900, letterSpacing: ".04em", textTransform: "uppercase", whiteSpace: "nowrap" });
const btn = (bg, disabled) => ({ border: "none", borderRadius: 6, padding: "8px 14px", background: bg, color: "#fff", fontWeight: 900, fontSize: 12, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.5 : 1 });
const fileSafe = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const monthOfKey = (k) => { if (!/^\d{4}-\d{2}$/.test(k || "")) return ""; const [y, m] = k.split("-").map(Number); return monthLabel(new Date(y, m - 1, 15)); };

// What a player has: { kc, kcMv, holder (month key or ""), holderMv }.
function Status({ s }) {
  return (
    <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
      {s.kc > 0 && <span style={chip(s.kcMv ? "#b42318" : "#f3d6d3", s.kcMv ? "#fff" : "#8a1c12")} title={s.kcMv ? "KC Video on Mediavine — this plays" : "KC Video (YouTube only, no Mediavine id)"}>KC{s.kc > 1 ? ` ×${s.kc}` : ""}{s.kcMv ? " · MV" : ""}</span>}
      {s.holder && <span style={chip(s.holderMv ? BLUE : "#dbe7f5", s.holderMv ? "#fff" : BLUE)} title={s.holderMv ? "Holder Video on Mediavine" : "Rendered, no embed yet"}>Holder · {s.holder}{s.holderMv ? " · MV" : " · needs embed"}</span>}
      {!s.kc && !s.holder && <span style={chip("#eee", "#888")}>No video</span>}
    </span>
  );
}

export default function HolderVideos() {
  const [players, setPlayers] = useState(null);
  const [videos, setVideos] = useState([]);
  const [views, setViews] = useState({});
  const [cfg, setCfg] = useState({});
  const [filter, setFilter] = useState("recommended");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(null); // player doc

  useEffect(() => {
    (async () => {
      const [pSnap, vSnap, aSnap, c] = await Promise.all([
        getDocs(collection(db, "players")),
        getDocs(collection(db, "videos")),
        getDocs(query(collection(db, "analytics"), where("type", "==", "player"))),
        getDoc(CFG),
      ]);
      setPlayers(pSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.Slug));
      setVideos(vSnap.docs.map((d) => d.data()));
      setViews(Object.fromEntries(aSnap.docs.map((d) => [d.data().slug || d.id, d.data().pageViews || {}])));
      setCfg(c.exists() ? c.data().players || {} : {});
    })().catch((e) => { console.error("Generate load error:", e); setPlayers([]); });
  }, []);

  const statusOf = useMemo(() => {
    const kc = {};
    videos.filter((v) => !v.Short).forEach((v) => (v.playerIds || []).forEach((id) => {
      kc[id] = kc[id] || { n: 0, mv: false };
      kc[id].n += 1;
      if (v.MediavineId) kc[id].mv = true;
    }));
    return (p) => ({ kc: kc[p.id]?.n || 0, kcMv: !!kc[p.id]?.mv, holder: p.HolderVideo?.month ? monthOfKey(p.HolderVideo.month) : cfg[p.id]?.month ? monthOfKey(cfg[p.id].month) : "", holderMv: !!p.HolderVideo?.id });
  }, [videos, cfg]);

  const rows = useMemo(() => {
    if (!players) return [];
    const q = search.trim().toLowerCase();
    return players
      .map((p) => ({ p, s: statusOf(p), v30: views[p.Slug]?.last30Days || 0, v7: views[p.Slug]?.last7Days || 0 }))
      .filter(({ p, s }) => {
        if (q) return `${p.First} ${p.Last} ${p.School}`.toLowerCase().includes(q);
        if (filter === "recommended") return !s.kc && !s.holder;
        if (filter === "holder") return !!s.holder;
        if (filter === "needs") return (s.holder && !s.holderMv) || (s.kc && !s.kcMv && !s.holderMv);
        return true;
      })
      .sort((a, b) => b.v30 - a.v30 || b.v7 - a.v7)
      .slice(0, 60);
  }, [players, statusOf, views, filter, search]);

  if (open) {
    return (
      <HolderEditor
        player={open}
        settings={cfg[open.id] || {}}
        onBack={() => setOpen(null)}
        onSettings={(patch) => setCfg((c) => ({ ...c, [open.id]: { ...(c[open.id] || {}), ...patch } }))}
        onHolder={(hvDoc) => {
          setPlayers((ps) => ps.map((p) => (p.id === open.id ? { ...p, HolderVideo: hvDoc } : p)));
          setOpen((p) => ({ ...p, HolderVideo: hvDoc }));
        }}
      />
    );
  }

  const tabs = [["recommended", "Recommended"], ["all", "All players"], ["holder", "Holder Videos"], ["needs", "Needs Mediavine"]];
  return (
    <div>
      <div style={{ fontSize: 13, color: "#555", marginBottom: 12, lineHeight: 1.5 }}>
        <b>KC Videos</b> are your own videos (Video Management). <b>Holder Videos</b> are generated here and play on a player's page until a KC Video with a Mediavine id replaces it.
        Recommended = the most viewed player pages (last 30 days) with no video at all.
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        {tabs.map(([k, l]) => (
          <button key={k} type="button" onClick={() => { setFilter(k); setSearch(""); }}
            style={{ border: `2px solid ${BLUE}`, borderRadius: 20, padding: "5px 14px", background: filter === k && !search ? BLUE : "#fff", color: filter === k && !search ? "#fff" : BLUE, fontWeight: 900, fontSize: 12, cursor: "pointer" }}>{l}</button>
        ))}
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search any player…" style={{ marginLeft: "auto", border: "2px solid #ddd", borderRadius: 6, padding: "7px 10px", fontSize: 13, fontWeight: 700, minWidth: 220 }} />
      </div>
      {!players ? <div style={{ color: "#888" }}>Loading players, videos and page views…</div> : (
        <div style={{ border: "2px solid #eee", borderRadius: 10, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 90px 1.3fr 110px", gap: 10, padding: "8px 14px", background: "#f5f7fa", fontSize: 10, fontWeight: 900, color: "#666", textTransform: "uppercase", letterSpacing: ".06em" }}>
            <span>Player</span><span>Views 30d</span><span>Videos</span><span />
          </div>
          {rows.map(({ p, s, v30 }) => (
            <div key={p.id} style={{ display: "grid", gridTemplateColumns: "1fr 90px 1.3fr 110px", gap: 10, padding: "9px 14px", borderTop: "1px solid #eee", alignItems: "center" }}>
              <span style={{ fontWeight: 800, fontSize: 13 }}>{p.First} {p.Last} <span style={{ color: "#888", fontWeight: 700 }}>· {p.Position} · {p.School} · {p.Eligible}</span></span>
              <span style={{ fontWeight: 900, fontSize: 13 }}>{v30.toLocaleString()}</span>
              <Status s={s} />
              <button type="button" onClick={() => setOpen(p)} style={{ ...btn(s.holder ? "#333" : GOLD), padding: "6px 10px", fontSize: 11 }}>{s.holder ? "Open" : "Generate"}</button>
            </div>
          ))}
          {!rows.length && <div style={{ padding: 16, color: "#888", fontSize: 13 }}>Nobody here.</div>}
        </div>
      )}
    </div>
  );
}

export function HolderEditor({ player, settings, onBack, onSettings, onHolder }) {
  const [hv, setHv] = useState(null);
  const [imgs, setImgs] = useState(null);
  const [err, setErr] = useState("");
  const [photo, setPhoto] = useState(settings.photo || "");
  const [pos, setPos] = useState(settings.pos || DEFAULT_POS);
  const [month, setMonth] = useState(monthLabel());
  const [t, setT] = useState(THUMB_AT);
  const [playing, setPlaying] = useState(false);
  const [render, setRender] = useState(null); // { p } while rendering
  const [embed, setEmbed] = useState(player.HolderVideo?.id || "");
  const [msg, setMsg] = useState("");
  const canvasRef = useRef(null);
  const cancelRef = useRef(false);
  const drag = useRef(null);

  useEffect(() => {
    let live = true;
    Promise.all([ensureHolderFonts(), loadHolder(player)]).then(([, d]) => { if (live) setHv(d); }).catch((e) => setErr(e.message));
    return () => { live = false; };
  }, [player]);
  useEffect(() => {
    if (!hv) return undefined;
    let live = true;
    holderImages(hv, photo).then((i) => { if (live) setImgs(i); });
    return () => { live = false; };
  }, [hv, photo]);

  const total = hv ? lengthOf(hv) : 0;
  // Draw the preview.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !hv || !imgs) return;
    const ctx = c.getContext("2d");
    ctx.setTransform(K, 0, 0, K, 0, 0);
    drawHolder(ctx, hv, imgs, t, { pos, month });
  }, [hv, imgs, t, pos, month]);
  // Play.
  useEffect(() => {
    if (!playing) return undefined;
    let raf;
    let last = performance.now();
    const step = (now) => {
      setT((x) => { const n = x + (now - last) / 1000; if (n >= total) { setPlaying(false); return total; } return n; });
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);

  const saveSettings = async (patch) => {
    onSettings(patch);
    await setDoc(CFG, { players: { [player.id]: { ...patch, updatedAt: Date.now() } } }, { merge: true }).catch((e) => console.error("holder settings save:", e));
  };

  // Drag him on the preview (only where he is drawn as placed: title / background / end).
  const onDown = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    drag.current = { x: e.clientX, y: e.clientY, pos: { ...pos }, sc: W / r.width };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    setPos({ ...d.pos, x: Math.round(d.pos.x + (e.clientX - d.x) * d.sc), y: Math.round(d.pos.y + (e.clientY - d.y) * d.sc) });
  };
  const onUp = () => { if (drag.current) { drag.current = null; saveSettings({ pos }); } };

  const name = `${player.First || ""} ${player.Last || ""}`.trim();
  const base = `${fileSafe(player.First)}-${fileSafe(player.Last)}-Holder-${monthKey()}`;

  const doRender = async () => {
    cancelRef.current = false;
    setRender({ p: 0 });
    setMsg("");
    try {
      const blob = await canvasToMp4({
        duration: total,
        draw: (ctx, tt) => drawHolder(ctx, hv, imgs, tt, { pos, month }),
        onProgress: (p) => setRender({ p }),
        isCancelled: () => cancelRef.current,
      });
      if (blob) {
        downloadBlob(blob, `${base}.mp4`);
        await saveSettings({ photo: imgs ? photo : "", pos, month: monthKey(), renderedAt: Date.now() });
        setMsg(`Saved ${base}.mp4 (${(blob.size / 1e6).toFixed(0)} MB) to your Downloads.`);
      }
    } catch (e) {
      console.error("holder render:", e);
      setMsg(`Render failed: ${e.message}`);
    } finally { setRender(null); }
  };
  const doThumb = () => {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    drawHolder(c.getContext("2d"), hv, imgs, THUMB_AT, { pos, month });
    c.toBlob((b) => b && downloadBlob(b, `${base}-Thumbnail.jpg`), "image/jpeg", 0.92);
  };
  const parsedId = mediavineIdFrom(embed);
  const saveEmbed = async () => {
    if (embed.trim() && !parsedId) { setMsg("That doesn't look like a Mediavine embed code or id."); return; }
    try {
      const value = parsedId ? { id: parsedId, month: settings.month || monthKey(), at: serverTimestamp() } : deleteField();
      await updateDoc(doc(db, "players", player.id), { HolderVideo: value });
      rebuildClassVideos().catch((e) => console.error("class videos rebuild:", e));
      await saveSettings({ mvId: parsedId || "" });
      onHolder(parsedId ? { id: parsedId, month: settings.month || monthKey() } : null);
      setMsg(parsedId ? `Saved — ${name}'s page now plays this Holder Video (until a KC Video with a Mediavine id replaces it).` : "Removed.");
    } catch (e) { setMsg(`Save failed: ${e.message}`); }
  };

  const fields = hv ? holderFields(hv, month) : null;
  const scenes = hv ? scenesOf(hv) : [];
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  return (
    <div>
      <button type="button" onClick={onBack} style={{ ...btn("#666"), marginBottom: 12 }}>← All players</button>
      <div style={{ fontSize: 20, fontWeight: 900, marginBottom: 4 }}>Holder Video · {name}</div>
      <div style={{ fontSize: 12, color: "#777", marginBottom: 12 }}>{player.Position} · {player.School} · {player.Eligible}{hv ? ` · ${clock(total)} long` : ""}</div>
      {err && <div style={{ color: "#b42318", fontWeight: 800 }}>{err}</div>}
      {!hv ? <div style={{ color: "#888" }}>Loading his data…</div> : (
        <div style={{ display: "grid", gridTemplateColumns: `${PREVIEW_W}px minmax(320px, 1fr)`, gap: 20, alignItems: "start" }}>
          <div>
            <canvas ref={canvasRef} width={PREVIEW_W} height={PREVIEW_W * (H / W)}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
              style={{ width: PREVIEW_W, borderRadius: 8, background: "#000", cursor: "grab", display: "block", touchAction: "none" }} />
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
              <button type="button" onClick={() => { if (t >= total) setT(0); setPlaying((x) => !x); }} style={btn(BLUE)}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
              <input type="range" min={0} max={total} step={0.05} value={t} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }} style={{ flex: 1 }} />
              <span style={{ fontWeight: 900, fontSize: 12, width: 80, textAlign: "right" }}>{clock(t)} / {clock(total)}</span>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
              {scenes.map((s) => (
                <button key={s.key} type="button" onClick={() => { setPlaying(false); setT(s.at + Math.min(s.len - 0.5, s.key === "title" ? THUMB_AT : 5)); }}
                  style={{ border: "1px solid #ccd", borderRadius: 14, padding: "3px 10px", background: t >= s.at && t < s.at + s.len ? GOLD : "#fff", color: "#222", fontWeight: 800, fontSize: 11, cursor: "pointer" }}>
                  {clock(s.at)} {s.label}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: "#888", marginTop: 6 }}>Drag on the preview to move him (the title, background and end frames use this spot).</div>
          </div>

          <div>
            <Section n={1} title="His action shot">
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {[...hv.actions, hv.headshot].filter(Boolean).map((u) => {
                  const on = (photo || hv.actions[0] || hv.headshot) === u;
                  return (
                    <button key={u} type="button" onClick={() => { setPhoto(u); saveSettings({ photo: u }); }}
                      style={{ width: 78, height: 78, borderRadius: 8, border: `3px solid ${on ? GOLD : "#ddd"}`, background: "#0a1f3d", padding: 2, cursor: "pointer" }}>
                      <img src={u} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                    </button>
                  );
                })}
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: 12, fontWeight: 800 }}>
                Size
                <input type="range" min={0.5} max={1.8} step={0.01} value={pos.s || 1} onChange={(e) => setPos((p) => ({ ...p, s: Number(e.target.value) }))} onPointerUp={() => saveSettings({ pos })} style={{ flex: 1 }} />
                <button type="button" onClick={() => { setPos(DEFAULT_POS); saveSettings({ pos: DEFAULT_POS }); }} style={{ ...btn("#888"), padding: "3px 8px", fontSize: 10 }}>Reset</button>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, fontSize: 12, fontWeight: 800 }}>
                Date stamp
                <input value={month} onChange={(e) => setMonth(e.target.value)} style={{ flex: 1, border: "2px solid #ddd", borderRadius: 6, padding: "5px 8px", fontWeight: 700 }} />
              </label>
            </Section>

            <Section n={2} title="Render">
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                {!render ? (
                  <>
                    <button type="button" onClick={doRender} disabled={!imgs} style={btn(BLUE, !imgs)}>⬇ Render MP4</button>
                    <button type="button" onClick={doThumb} disabled={!imgs} style={btn("#333", !imgs)}>⬇ Thumbnail</button>
                  </>
                ) : (
                  <>
                    <div style={{ flex: 1, height: 10, background: "#e5e7eb", borderRadius: 5, overflow: "hidden", minWidth: 160 }}>
                      <div style={{ width: `${Math.round(render.p * 100)}%`, height: "100%", background: BLUE }} />
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 900 }}>{Math.round(render.p * 100)}%</span>
                    <button type="button" onClick={() => { cancelRef.current = true; }} style={{ ...btn("#b42318"), padding: "4px 10px" }}>Cancel</button>
                  </>
                )}
              </div>
              <div style={{ fontSize: 11, color: "#888", marginTop: 6 }}>1080p · 60 fps · no sound. Downloads as {base}.mp4 + -Thumbnail.jpg.</div>
            </Section>

            <Section n={3} title="Mediavine · Create Video">
              <CopyRow label="Title" value={fields.title} />
              <CopyRow label="Description" value={fields.description} multiline />
              <CopyRow label="Permalink" value={fields.permalink} />
              <CopyRow label="Keywords" value={fields.keywords} />
              <CopyRow label="Up Next order" value="Standard" />
            </Section>

            <Section n={4} title="Paste the embed code back">
              <textarea value={embed} onChange={(e) => { setEmbed(e.target.value); setMsg(""); }} rows={2}
                placeholder={'<div class="mv-video-target mv-video-id-…" data-video-id="…"></div>'}
                style={{ width: "100%", boxSizing: "border-box", border: "2px solid #ddd", borderRadius: 6, padding: "8px 10px", fontSize: 12, fontFamily: "monospace" }} />
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
                <button type="button" onClick={saveEmbed} style={btn(GOLD)}>Save to {player.First}</button>
                {embed.trim() && <span style={{ fontSize: 11, fontWeight: 800, color: parsedId ? "#1a7f37" : "#b42318" }}>{parsedId ? `id: ${parsedId}` : "no id found"}</span>}
                {player.HolderVideo?.id && player.Slug && (
                  <a href={`https://we-draft.com/player/${player.Slug}?video=test`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, fontWeight: 900, color: BLUE }}>Check his page (test link) ↗</a>
                )}
              </div>
            </Section>
            {msg && <div style={{ fontSize: 12, fontWeight: 800, color: "#333", marginTop: 6 }}>{msg}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ n, title, children }) {
  return (
    <div style={{ border: "2px solid #e5e7eb", borderRadius: 10, padding: "10px 12px", marginBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ width: 20, height: 20, borderRadius: "50%", background: GOLD, color: "#fff", fontSize: 11, fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{n}</span>
        <span style={{ fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: ".05em" }}>{title}</span>
      </div>
      {children}
    </div>
  );
}
