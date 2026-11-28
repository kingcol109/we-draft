// src/components/GoPosts.jsx
//
// Admin → Go → Posts (user, 2026-11-28): the Transfer Portal Instagram
// posts on a phone. A transfer post is saved ahead in its generic look
// (Admin → Content → Instagram — We-Draft blue / gold, the portal mark where
// his new school goes); when he commits, open it here:
//   1. New school  pick it — the slides redraw in its look, and its film
//                  videos are re-branded from their clean copies
//                  (utils/instagram/filmVideos.js)
//   2. Review      every slide and video, swiped
//   3. Caption     edit it (a caption still the generic one is rewritten
//                  for the school)
//   4. Publish     the same publish as the desktop (utils/instagram/publishFlow.js)
// Portal ("entered") posts open here too, for review, caption and publish.
import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { useSvgUrls } from "./SocialMakerKit";
import { useVideoUrls } from "./instagram/FilmClips";
import { loadTransferPlayer, loadSchools, transferInputFor, drawTransfer } from "../utils/instagram/transferPost";
import { transferCaption, isGeneric } from "../utils/instagram/transfer";
import { carouselOrder, publishSaved, runUntilDone, svgThumb, plain, videoPathsOf } from "../utils/instagram/publishFlow";
import { rebrandVideos, savedVideo } from "../utils/instagram/filmVideos";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const GREEN = "#15803d";
const RED = "#c0392b";
const INK = "#0b1a2e";
const BODY = "Arial, sans-serif";
const card = { background: "#fff", borderRadius: 14, border: "1px solid #e3e8ef", padding: 14, display: "grid", gap: 10 };
const big = (color, filled = true) => ({
  minHeight: 46, borderRadius: 10, border: `2px solid ${color}`, background: filled ? color : "#fff", color: filled ? "#fff" : color,
  fontFamily: BODY, fontSize: 15, fontWeight: 900, padding: "0 14px", cursor: "pointer",
});
const field = { width: "100%", boxSizing: "border-box", border: "2px solid #d5dbe4", borderRadius: 10, padding: "12px", fontSize: 16, fontFamily: BODY };
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const TYPES = ["portal", "transfer"];
const LOCKED = ["scheduled", "publishing", "published", "posted"];
const STATUS = { draft: ["Draft", "#8a97ab"], ready: ["Ready", "#b7791f"], scheduled: ["Scheduled", "#6d28d9"], publishing: ["Publishing", BLUE], published: ["Published", GREEN], failed: ["Failed", RED], posted: ["Posted by hand", GREEN] };
const genericOf = (p) => p.type === "transfer" && !String(p.state?.toName || "").trim();

// Where he is now, from his player doc: committed (left the portal for a new
// school) → that school.
function committedTo(post, pl) {
  if (!pl || pl.InPortal) return "";
  const from = post.state?.fromName || "";
  return pl.School && pl.School !== from && (pl.PriorSchool || pl.PortalOriginalSchool) ? pl.School : "";
}

export default function GoPosts({ flash }) {
  const [posts, setPosts] = useState(null);
  const [players, setPlayers] = useState({});
  const [view, setView] = useState("generic");
  const [open, setOpen] = useState(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    getDocs(query(collection(db, "instagramPosts"), orderBy("updatedAt", "desc"), limit(200)))
      .then(async (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => TYPES.includes(p.type) && p.status !== "published" && p.status !== "posted");
        setPosts(list);
        const ids = [...new Set(list.map((p) => p.state?.playerId).filter(Boolean))];
        const docs = await Promise.all(ids.map((id) => getDoc(doc(db, "players", id)).catch(() => null)));
        setPlayers(Object.fromEntries(docs.filter((d) => d?.exists()).map((d) => [d.id, { id: d.id, ...d.data() }])));
      })
      .catch(() => setPosts([]));
  }, [n]);
  const generic = (posts || []).filter(genericOf);
  const ready = (posts || []).filter((p) => p.status === "ready");
  const list = view === "generic" ? generic : view === "ready" ? ready : posts || [];

  if (open) return <PostReview post={open} player={players[open.state?.playerId]} flash={flash} onClose={(changed) => { setOpen(null); if (changed) setN((x) => x + 1); }} />;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none" }}>
        {[["generic", `Need a school · ${generic.length}`], ["all", `Drafts · ${(posts || []).length}`], ["ready", `Ready · ${ready.length}`]].map(([v, t]) => (
          <button key={v} type="button" onClick={() => setView(v)} style={{
            flexShrink: 0, minHeight: 38, borderRadius: 999, padding: "0 16px", fontFamily: BODY, fontSize: 14, fontWeight: 900, cursor: "pointer",
            border: `2px solid ${view === v ? BLUE : "#dfe5ee"}`, background: view === v ? BLUE : "#fff", color: view === v ? "#fff" : INK,
          }}>{t}</button>
        ))}
      </div>
      {!posts && <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Loading posts…</div>}
      {posts && !list.length && (
        <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>
          {view === "generic" ? "No generic transfer posts waiting. Make one on the desktop: Content → Instagram → Portal: transferred, leave Going to empty, save." : "Nothing here."}
        </div>
      )}
      {list.map((p) => {
        const pl = players[p.state?.playerId];
        const went = genericOf(p) ? committedTo(p, pl) : "";
        const [st, color] = STATUS[p.status || "draft"] || [p.status, "#8a97ab"];
        return (
          <button key={p.id} type="button" onClick={() => setOpen(p)} style={{ ...card, gridTemplateColumns: "72px 1fr", alignItems: "center", textAlign: "left", cursor: "pointer", fontFamily: BODY }}>
            {p.thumb ? <img src={p.thumb} alt="" style={{ width: 72, aspectRatio: "1080 / 1350", borderRadius: 8, display: "block" }} /> : <div style={{ width: 72, aspectRatio: "1080 / 1350", background: "#0b1426", borderRadius: 8 }} />}
            <div style={{ display: "grid", gap: 3, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 900, color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#7a8597" }}>
                {p.type === "transfer" ? "Transferred" : "Entered portal"} · {p.slides || 1} slide{p.slides === 1 ? "" : "s"} · <span style={{ color }}>{st}</span>
              </div>
              {p.status === "publishing" && !(p.ig?.leaseUntil > Date.now()) && <div style={{ fontSize: 12, fontWeight: 900, color: BLUE }}>Stuck publishing — tap to resume</div>}
              {genericOf(p) && <div style={{ fontSize: 12, fontWeight: 900, color: went ? GREEN : "#b7791f" }}>{went ? `Committed to ${went} — tap to brand it` : pl?.InPortal ? "Generic · still in the portal" : "Generic · no school yet"}</div>}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function PostReview({ post, player, flash, onClose }) {
  const st0 = post.state || {};
  const [state, setState] = useState(st0);
  const [caption, setCaption] = useState(post.caption || "");
  const [status, setStatus] = useState(post.status || "draft");
  const [ig, setIg] = useState(post.ig || null);
  const [data, setData] = useState(null);
  const [schools, setSchools] = useState(null);
  const [slides, setSlides] = useState([]);
  const [frame, setFrame] = useState("");
  const [videos, setVideos] = useState(() => (Array.isArray(st0.videos) ? st0.videos.filter((v) => v?.path) : []));
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [picking, setPicking] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [changed, setChanged] = useState(false);
  const isLocked = LOCKED.includes(status);
  const { videoUrls, setVideoUrls, relink } = useVideoUrls(videos, setErr);

  useEffect(() => {
    if (!player) { setErr("Couldn't find his player record."); return; }
    loadTransferPlayer(player).then(setData).catch((e) => setErr(`Couldn't load him: ${e.message}`));
    loadSchools().then(setSchools).catch((e) => setErr(`Couldn't load schools: ${e.message}`));
  }, [player]);
  const input = useMemo(() => (player && data && schools ? transferInputFor({ kind: post.type, state, player, data, schools }) : null), [post.type, state, player, data, schools]);
  useEffect(() => {
    if (!input) return undefined;
    let live = true;
    drawTransfer(input).then((r) => { if (live) { setSlides(r.slides); setFrame(r.frame); } }).catch((e) => setErr(`Couldn't draw: ${e.message}`));
    return () => { live = false; };
  }, [input]);
  const svgs = useMemo(() => slides.map((s) => s.svg), [slides]);
  const urls = useSvgUrls(svgs);
  const generic = !!input && isGeneric(input);
  const brand = post.type === "transfer" ? String(state.toName || "").trim() : "";
  const stale = videos.filter((v) => v.film && (v.brand || "") !== brand);
  const went = committedTo(post, player);

  // The new school: redraw, rewrite a still-generic caption, re-brand the videos.
  const pickSchool = async (name) => {
    setPicking(false);
    setErr("");
    const next = { ...state, toName: name };
    if (input) {
      const was = transferCaption(transferInputFor({ kind: post.type, state: { ...state, toName: "" }, player, data, schools }));
      if (caption.trim() === was.trim() || !caption.trim()) setCaption(transferCaption(transferInputFor({ kind: post.type, state: next, player, data, schools })));
    }
    setState(next);
    setDirty(true);
  };
  // Once the new look is drawn: its videos follow.
  useEffect(() => {
    if (!frame || !stale.length || busy || isLocked || generic) return;
    updateVideos();
  }, [frame]); // eslint-disable-line react-hooks/exhaustive-deps
  const updateVideos = async () => {
    setBusy("Updating the videos…");
    try {
      const nv = await rebrandVideos(videos, { frameSvg: frame, brand, onPhase: setBusy });
      nv.forEach((v) => { if (v.previewBlob) setVideoUrls((u) => ({ ...u, [v.path]: URL.createObjectURL(v.previewBlob) })); });
      setVideos(nv);
      setDirty(true);
    } catch (e) {
      setErr(`Videos: ${e.message}`);
    } finally {
      setBusy("");
    }
  };

  const vids = videos.map((v, k) => ({ at: 1 + k, path: v.path, cleanPath: v.cleanPath }));
  const save = async (quiet = false) => {
    const data2 = {
      state: plain({ ...state, videos: videos.map(savedVideo) }), caption, slides: svgs.length + videos.length, thumb: await svgThumb(svgs[0]),
      videoPaths: videoPathsOf(vids), generic, updatedAt: serverTimestamp(),
      ...(post.type === "transfer" && brand && /\(generic\)$/i.test(post.name || "") ? { name: post.name.replace(/\s*\(generic\)$/i, "") } : {}),
    };
    await updateDoc(doc(db, "instagramPosts", post.id), data2);
    setDirty(false);
    setChanged(true);
    if (!quiet) flash("Saved.");
  };
  const saveClick = async () => {
    setBusy("Saving…");
    try { await save(); } catch (e) { setErr(`Couldn't save: ${e.message}`); } finally { setBusy(""); }
  };
  const holdPublish = generic ? "Pick his new school first." : stale.length ? "Update the videos first." : !svgs.length ? "Drawing…" : "";
  const publish = async () => {
    const order = carouselOrder(svgs, vids);
    if (holdPublish || busy) return;
    if (!window.confirm(`Publish this ${order.length > 1 ? `${order.length}-slide carousel` : "post"} to @wedraftsite now?\n\nIt goes live on Instagram right away, with the caption as written.`)) return;
    setErr("");
    try {
      setBusy("Saving…");
      await save(true);
      const r = await publishSaved(post.id, order, setBusy);
      flash(r.pending ? "Instagram is still processing it — it shows as Publishing." : "Published to Instagram.");
      const d = await getDoc(doc(db, "instagramPosts", post.id)).catch(() => null);
      if (d?.exists()) { setStatus(d.data().status); setIg(d.data().ig || null); }
    } catch (e) {
      setErr(`Couldn't publish: ${e.message}`);
      const d = await getDoc(doc(db, "instagramPosts", post.id)).catch(() => null);
      if (d?.exists()) { setStatus(d.data().status); setIg(d.data().ig || null); }
    } finally {
      setBusy("");
      setChanged(true);
    }
  };
  // A publish left mid-way (the phone locked, the page closed while Instagram
  // was processing): pick it up where it was.
  const canResume = status === "publishing" && !!ig?.attempt && !(ig?.leaseUntil > Date.now()) && !busy;
  const resume = async () => {
    setErr("");
    setBusy("Resuming — Instagram is processing…");
    try {
      const r = await runUntilDone(post.id, ig.attempt, setBusy);
      flash(r.pending ? "Instagram is still processing it — try Resume again in a minute." : "Published to Instagram.");
    } catch (e) {
      setErr(`Couldn't publish: ${e.message}`);
    } finally {
      const d = await getDoc(doc(db, "instagramPosts", post.id)).catch(() => null);
      if (d?.exists()) { setStatus(d.data().status); setIg(d.data().ig || null); }
      setBusy("");
      setChanged(true);
    }
  };
  const markReady = async () => {
    try {
      await save(true);
      await updateDoc(doc(db, "instagramPosts", post.id), { status: status === "ready" ? "draft" : "ready" });
      setStatus(status === "ready" ? "draft" : "ready");
      flash(status === "ready" ? "Back to draft." : "Marked ready.");
    } catch (e) { setErr(e.message); }
  };
  const tiles = svgs.length ? [{ slide: 0 }, ...videos.map((v) => ({ video: v })), ...svgs.slice(1).map((_, k) => ({ slide: k + 1 }))] : [];
  const close = () => { if (dirty && !window.confirm("Leave without saving?")) return; onClose(changed); };

  return (
    <div style={{ display: "grid", gap: 12, fontFamily: BODY }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button type="button" onClick={close} style={{ ...big("#7a8597", false), minHeight: 40 }}>‹ Posts</button>
        <div style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 900, color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{post.name}</div>
        <span style={{ fontSize: 12, fontWeight: 900, color: (STATUS[status] || [])[1] }}>{(STATUS[status] || [status])[0]}</span>
      </div>

      {post.type === "transfer" && (
        <div style={card}>
          <div style={{ fontSize: 12, fontWeight: 900, color: "#7a8597", textTransform: "uppercase", letterSpacing: "0.08em" }}>New school</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ flex: 1, fontSize: 18, fontWeight: 900, color: brand ? INK : "#b7791f" }}>{brand || "Generic — none yet"}</div>
            {!isLocked && <button type="button" onClick={() => setPicking(true)} style={big(BLUE)}>{brand ? "Change" : "Pick school"}</button>}
          </div>
          {state.fromName && <div style={{ fontSize: 13, fontWeight: 800, color: "#5b6b84" }}>From {state.fromName}</div>}
          {went && went !== brand && !isLocked && (
            <button type="button" onClick={() => pickSchool(went)} style={big(GREEN, false)}>He committed to {went} — use it</button>
          )}
        </div>
      )}

      {/* Review: swipe through. */}
      <div style={{ display: "flex", gap: 10, overflowX: "auto", scrollSnapType: "x mandatory", paddingBottom: 6 }}>
        {!tiles.length && <div style={{ ...card, width: "100%", color: "#7a8597", fontWeight: 800 }}>{err ? "—" : "Drawing the slides…"}</div>}
        {tiles.map((t, i) => (
          <div key={t.video ? t.video.path : `s${t.slide}`} style={{ flex: "0 0 82%", scrollSnapAlign: "center", borderRadius: 12, overflow: "hidden", background: "#0b1426", position: "relative" }}>
            {t.video
              ? (videoUrls[t.video.path]
                ? <video src={videoUrls[t.video.path]} onError={() => relink(t.video.path)} controls muted playsInline preload="metadata" style={{ width: "100%", display: "block", aspectRatio: "1080 / 1350", objectFit: "cover", background: "#000" }} />
                : <div style={{ aspectRatio: "1080 / 1350" }} />)
              : urls[t.slide] && <img src={urls[t.slide]} alt={`Slide ${i + 1}`} style={{ width: "100%", display: "block", aspectRatio: "1080 / 1350" }} />}
            <div style={{ position: "absolute", left: 8, top: 8, background: "rgba(11,26,46,0.8)", color: "#fff", borderRadius: 999, padding: "3px 9px", fontSize: 12, fontWeight: 900 }}>
              {i + 1}/{tiles.length}{t.video ? " · video" : ""}{t.video?.film && (t.video.brand || "") !== brand ? " · old look" : ""}
            </div>
          </div>
        ))}
      </div>
      {stale.length > 0 && !generic && !isLocked && (
        <button type="button" onClick={updateVideos} disabled={!!busy} style={big(GOLD)}>Update {stale.length} video{stale.length > 1 ? "s" : ""} for {brand}</button>
      )}

      <div style={card}>
        <div style={{ fontSize: 12, fontWeight: 900, color: "#7a8597", textTransform: "uppercase", letterSpacing: "0.08em" }}>Caption</div>
        <textarea value={caption} disabled={isLocked} onChange={(e) => { setCaption(e.target.value); setDirty(true); }} rows={9} style={{ ...field, fontWeight: 600, resize: "vertical" }} />
        {input && !isLocked && <button type="button" onClick={() => { setCaption(transferCaption(input)); setDirty(true); }} style={{ ...big(BLUE, false), minHeight: 38 }}>Rewrite from the post</button>}
        <div style={{ fontSize: 11, fontWeight: 800, color: caption.length > 2200 ? RED : "#8a97ab" }}>{caption.length} / 2,200</div>
      </div>

      {busy && <div style={{ ...card, color: BLUE, fontWeight: 900 }}>{busy}</div>}
      {err && <div style={{ ...card, color: RED, fontWeight: 800 }}>{err}</div>}

      {!isLocked && (
        <div style={{ display: "grid", gap: 8, position: "sticky", bottom: 8 }}>
          <button type="button" onClick={publish} disabled={!!holdPublish || !!busy} style={{ ...big(GOLD), color: INK, opacity: holdPublish || busy ? 0.5 : 1 }}>
            {holdPublish || (status === "failed" ? "Retry publishing" : "Publish to Instagram")}
          </button>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" onClick={saveClick} disabled={!!busy || !svgs.length} style={{ ...big(BLUE), opacity: busy || !svgs.length ? 0.5 : 1 }}>Save</button>
            <button type="button" onClick={markReady} disabled={!!busy || !svgs.length} style={big(BLUE, false)}>{status === "ready" ? "Back to draft" : "Mark ready"}</button>
          </div>
        </div>
      )}
      {status === "publishing" && (
        <div style={{ ...card, color: BLUE, fontWeight: 800 }}>
          Publishing — Instagram is processing it. If this page was closed part-way, resume it here.
          <button type="button" onClick={resume} disabled={!canResume} style={{ ...big(BLUE), opacity: canResume ? 1 : 0.5 }}>{busy ? "Working…" : ig?.leaseUntil > Date.now() ? "Still running — wait a minute" : "Resume publishing"}</button>
        </div>
      )}
      {status === "failed" && ig?.error?.message && <div style={{ ...card, color: RED, fontWeight: 800 }}>Last attempt failed: {ig.error.message}</div>}
      {status === "published" && <div style={{ ...card, color: GREEN, fontWeight: 900 }}>On Instagram.{ig?.permalink && <> <a href={ig.permalink} target="_blank" rel="noreferrer" style={{ color: BLUE }}>View it ↗</a></>}</div>}

      {picking && <SchoolSheet title={`${player?.First || ""} ${player?.Last || ""} is going to…`} schools={schools} onPick={pickSchool} onClose={() => setPicking(false)} />}
    </div>
  );
}

// A school, searched.
function SchoolSheet({ title, schools, onPick, onClose }) {
  const [q, setQ] = useState("");
  const t = norm(q);
  const hits = !schools ? [] : t ? schools.filter((s) => norm(s.School).includes(t)).sort((a, b) => Number(!norm(a.School).startsWith(t)) - Number(!norm(b.School).startsWith(t))).slice(0, 30) : [];
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 25000, background: "#f4f6f9", display: "flex", flexDirection: "column", fontFamily: BODY }}>
      <div style={{ padding: 12, background: "#fff", borderBottom: "1px solid #e3e8ef", display: "grid", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flex: 1, fontSize: 16, fontWeight: 900, color: INK }}>{title}</div>
          <button type="button" onClick={onClose} style={big("#7a8597", false)}>Cancel</button>
        </div>
        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="School" style={field} />
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "grid", gap: 8, alignContent: "start" }}>
        {!schools && <div style={{ color: "#7a8597", fontWeight: 800 }}>Loading schools…</div>}
        {hits.map((s) => (
          <button key={s.School} type="button" onClick={() => onPick(s.School)} style={{ ...big(INK, false), display: "flex", alignItems: "center", gap: 10, textAlign: "left", borderColor: "#dfe5ee" }}>
            {s.Logo1 ? <img src={s.Logo1} alt="" style={{ width: 28, height: 28, objectFit: "contain" }} /> : <span style={{ width: 28 }} />}
            {s.School}
          </button>
        ))}
      </div>
    </div>
  );
}
