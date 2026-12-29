// src/components/MockPickVideo.jsx
//
// A team's Weekly Mock page (/mocks/{team}, WeeklyTeamMock.jsx): its first
// pick's video, playing under that pick's card (user, 2026-12-25: "the
// first pick of every team mock to have their video play … if the first pick
// has no video, show second etc"). Picked by itself every week:
//   1. the earliest pick with a Mediavine video — his KC Video with a
//      MediavineId, else his Holder Video (players.HolderVideo, Admin →
//      Videos → Generate) — the ones that earn;
//   2. none: the earliest pick with any video of his own (YouTube).
// Reads: the picks' videos (one array-contains-any query) and their player
// docs (one documentId "in" query) for Holder Videos.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection, documentId, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
import PlayerVideoPlayer from "./player/PlayerVideoPlayer";

const toMs = (v) => (v?.toMillis ? v.toMillis() : v?.seconds ? v.seconds * 1000 : v ? new Date(v).getTime() || 0 : 0);
const live = (x) => !!(x.Video || x.MediavineId) && x.Short !== true && (!x.PublishAt || toMs(x.PublishAt) <= Date.now()) && !(x.Tags || []).includes("Recruiting");

// picks: the team's picks in draft order ({ overall, round, player: { id, First, Last, ... } }).
async function pickVideo(picks, mvOnly) {
  const ids = [...new Set(picks.map((p) => p.player?.id).filter(Boolean))].slice(0, 30);
  if (!ids.length) return null;
  const [vSnap, pSnap] = await Promise.all([
    getDocs(query(collection(db, "videos"), where("playerIds", "array-contains-any", ids))).catch(() => null),
    getDocs(query(collection(db, "players"), where(documentId(), "in", ids))).catch(() => null),
  ]);
  const vids = (vSnap?.docs || []).map((d) => d.data()).filter(live).sort((a, b) => toMs(b.Date) - toMs(a.Date));
  const holders = Object.fromEntries((pSnap?.docs || []).map((d) => [d.id, d.data().HolderVideo || null]));
  const slugs = Object.fromEntries((pSnap?.docs || []).map((d) => [d.id, d.data().Slug || ""]));
  const card = (x, id) => {
    const items = Array.isArray(x.items) ? x.items : [];
    const mine = items.find((it) => it.playerId === id) || items[0] || null;
    return { video: x.Video || "", mediavineId: x.MediavineId || "", title: mine?.title || x.GenTitle || "", thumb: mine?.thumb || x.GenThumb || "" };
  };
  const ordered = picks.filter((p) => p.player?.id);
  const theirs = (id) => vids.filter((x) => (x.playerIds || []).includes(id));
  // byId: every pick with a Mediavine video, for the play buttons (PickVideoButton.jsx).
  const byId = {};
  let first = null;
  for (const p of ordered) {
    const id = p.player.id;
    const own = theirs(id);
    const kc = own.find((x) => x.MediavineId);
    if (kc) {
      byId[id] = card(kc, id);
      first = first || { pick: p, slug: slugs[id], video: byId[id], fallback: null, byId };
      continue;
    }
    if (holders[id]?.id) {
      const yt = own[0] ? card(own[0], id) : null;
      const video = { mediavineId: holders[id].id, video: "", title: `${p.player.First} ${p.player.Last} scouting report` };
      byId[id] = yt ? { ...yt, mediavineId: video.mediavineId } : video;
      first = first || { pick: p, slug: slugs[id], video, fallback: yt, byId };
    }
  }
  if (first) return first;
  if (mvOnly) return null;
  for (const p of ordered) {
    const own = theirs(p.player.id).filter((x) => x.Video);
    if (own.length) return { pick: p, slug: slugs[p.player.id], video: card(own[0], p.player.id), fallback: null, byId };
  }
  return null;
}

// The team's pick video: undefined while looking, null for none.
// mvOnly (live, user 2026-12-26): Mediavine videos only — no YouTube-only
// stand-in (that's ?video=test's).
export function usePickVideo(picks, mvOnly) {
  const [found, setFound] = useState(undefined);
  const key = `${mvOnly ? 1 : 0}|` + picks.map((p) => `${p.overall}:${p.player?.id || ""}`).join(",");
  useEffect(() => {
    let on = true;
    setFound(undefined);
    if (!picks.length) { setFound(null); return undefined; }
    pickVideo(picks, mvOnly).then((f) => { if (on) setFound(f); }).catch(() => { if (on) setFound(null); });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return found;
}

// found: usePickVideo's answer.
export default function MockPickVideo({ found, rail = false, color = "#0055a5", gold = "#f6a21d", ink = "#fff", isMobile = false }) {
  if (!found) return null;
  const { pick, slug, video, fallback } = found;
  const name = `${pick.player.First || ""} ${pick.player.Last || ""}`.trim();
  // The side column's version (desktop, above the Draft Sim card): the player alone.
  if (rail) return <PlayerVideoPlayer video={video} fallback={fallback} color={color} gold={gold} ink={ink} />;
  return (
    <div style={{ margin: "10px 0 4px", display: "flex", flexDirection: isMobile ? "column" : "row", gap: isMobile ? 8 : 16, alignItems: isMobile ? "stretch" : "center" }}>
      <div style={{ flex: isMobile ? "none" : "0 1 600px", minWidth: 0 }}>
        <PlayerVideoPlayer video={video} fallback={fallback} color={color} gold={gold} ink={ink} isMobile={isMobile} />
      </div>
      {!isMobile && (
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: ".14em", textTransform: "uppercase", color: "#7a8597" }}>
            Pick {pick.overall} · Round {pick.round}
          </div>
          <div style={{ fontSize: 24, fontWeight: 900, color: "#1a1f2b", textTransform: "uppercase", lineHeight: 1.1, margin: "4px 0 6px" }}>{name}</div>
          <div style={{ fontSize: 14, color: "#4a5567", lineHeight: 1.45, marginBottom: 10 }}>
            Watch the breakdown, then grade him yourself.
          </div>
          {slug && (
            <Link to={`/player/${slug}`} style={{ display: "inline-block", fontSize: 12, fontWeight: 900, letterSpacing: ".06em", textTransform: "uppercase", color: "#fff", background: color, padding: "9px 14px", borderRadius: 8, textDecoration: "none" }}>
              His scouting report →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
