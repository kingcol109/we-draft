// src/components/portal/PortalVideo.jsx
//
// The video on a portal page (user, 2026-12-27): the newest upload about the
// players on it — a team's incoming transfers, or Portal News's players in
// the portal (committed ones on its Committed pages). Found by itself, as
// the team mocks do (components/MockPickVideo.jsx), so tagging a player on a
// video is all it takes.
//
// Newest first, with one tilt: a video that's on Mediavine beats a newer one
// that's only on YouTube, since only those carry ads. No video of theirs:
// no player at all (user: leave it out — no stand-in).
// Shorts and recruiting profiles don't count, and neither does a video that
// hasn't been published yet.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import PlayerVideoPlayer from "../player/PlayerVideoPlayer";
import { toMs } from "../../utils/portalCommits";

const live = (x, now) => !!(x.Video || x.MediavineId) && x.Short !== true && (!x.PublishAt || toMs(x.PublishAt) <= now) && !(x.Tags || []).includes("Recruiting");
// Videos docs → the one to play for these players: { video, pid }, or null. Pure.
export function newestVideo(docs, ids, now = Date.now()) {
  const want = new Set(ids);
  const list = docs.filter((x) => live(x, now) && (x.playerIds || []).some((id) => want.has(id)))
    .sort((a, b) => (b.MediavineId ? 1 : 0) - (a.MediavineId ? 1 : 0) || toMs(b.Date) - toMs(a.Date));
  const x = list[0];
  if (!x) return null;
  const pid = (x.playerIds || []).find((id) => want.has(id));
  const items = Array.isArray(x.items) ? x.items : [];
  const mine = items.find((it) => it.playerId === pid) || items[0] || null;
  return { pid, video: { video: x.Video || "", mediavineId: x.MediavineId || "", title: mine?.title || x.GenTitle || "", thumb: mine?.thumb || x.GenThumb || "" } };
}

const cache = new Map();
function load(ids) {
  const key = [...ids].sort().join(",");
  if (!cache.has(key)) {
    const parts = [];
    for (let i = 0; i < ids.length; i += 30) parts.push(ids.slice(i, i + 30));
    cache.set(key, Promise.all(parts.map((p) => getDocs(query(collection(db, "videos"), where("playerIds", "array-contains-any", p)))))
      .then((snaps) => { const m = new Map(); snaps.forEach((s) => s.docs.forEach((d) => m.set(d.id, d.data()))); return [...m.values()]; })
      .catch(() => { cache.delete(key); return []; }));
  }
  return cache.get(key);
}

// all: every player who could be on the page (one read, shared by its
// filters); ids: the ones on it now. → undefined while looking, null for none.
export function usePortalVideo(all, ids = all) {
  const [docs, setDocs] = useState(undefined);
  const key = [...new Set((all || []).filter((x) => x && !String(x).includes(":")))].sort().join(",");
  useEffect(() => {
    let on = true;
    if (all === undefined || all === null) { setDocs(undefined); return undefined; }
    if (!key) { setDocs([]); return undefined; }
    setDocs(undefined);
    load(key.split(",")).then((d) => { if (on) setDocs(d); });
    return () => { on = false; };
  }, [key, all === undefined || all === null]); // eslint-disable-line react-hooks/exhaustive-deps
  return docs === undefined ? undefined : newestVideo(docs, ids || []);
}

// found: usePortalVideo's answer; player: { name, slug, line } — who it's about.
// rail: the side column's version (the player alone).
export default function PortalVideo({ found, player = null, rail = false, color = "#0055a5", gold = "#f6a21d", ink = "#fff", isMobile = false }) {
  if (!found) return null;
  const box = <PlayerVideoPlayer key={found.video.mediavineId || found.video.video} video={found.video} color={color} gold={gold} ink={ink} isMobile={isMobile} />;
  if (rail) return box;
  if (isMobile) return <div style={{ margin: "12px 0" }}>{box}</div>;
  return (
    <div style={{ margin: "14px 0", display: "flex", gap: 18, alignItems: "center" }}>
      <div style={{ flex: "0 1 520px", minWidth: 0 }}>{box}</div>
      {player && (
        <div style={{ flex: "1 1 200px", minWidth: 0, fontFamily: "Arial, sans-serif" }}>
          <div style={{ fontSize: 24, fontWeight: 900, color: "#1a1f2b", textTransform: "uppercase", lineHeight: 1.1 }}>{player.name}</div>
          {player.line && <div style={{ fontSize: 14, fontWeight: 700, color: "#4a5567", lineHeight: 1.45, margin: "6px 0 12px" }}>{player.line}</div>}
          {player.slug && <Link to={`/player/${player.slug}`} style={{ display: "inline-block", fontSize: 12, fontWeight: 900, letterSpacing: ".06em", textTransform: "uppercase", color: ink, background: color, padding: "9px 14px", borderRadius: 8, textDecoration: "none" }}>Scouting report →</Link>}
        </div>
      )}
    </div>
  );
}
