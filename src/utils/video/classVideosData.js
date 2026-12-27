// src/utils/video/classVideosData.js
//
// Firestore side of utils/video/classVideos.js: the public read (one doc,
// once a session) and the page hook, plus the admin rebuild.
import { useEffect, useState } from "react";
import { collection, doc, documentId, getDoc, getDocs, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../../firebase";
import { CLASS_VIDEO_YEARS, classVideosFrom, pickClassVideo } from "./classVideos";

const REF = () => doc(db, "compSnapshots", "classVideos");
let cache = null;
export function loadClassVideos() {
  if (!cache) cache = getDoc(REF()).then((s) => (s.exists() ? s.data() : { years: {} })).catch(() => ({ years: {} }));
  return cache;
}

// The video a page with none of its own plays: a PlayerVideoPlayer video
// ({ mediavineId, title, video: "", slug, name }) from the class's newest,
// null when the class isn't one we pin (2028+) or has none; undefined while
// looking. on: false skips the read (the page has its own video).
export function useClassVideo(year, { skip = "", on = true } = {}) {
  const y = String(year || "");
  const pinned = on && CLASS_VIDEO_YEARS.includes(y);
  const [v, setV] = useState(pinned ? undefined : null);
  useEffect(() => {
    if (!pinned) { setV(null); return undefined; }
    let live = true;
    loadClassVideos().then((d) => {
      if (!live) return;
      const e = pickClassVideo(d.years?.[y], { skip });
      setV(e ? { mediavineId: e.mv, title: e.t, video: "", slug: e.sl, name: e.n, pid: e.pid } : null);
    });
    return () => { live = false; };
  }, [pinned, y, skip]);
  return v;
}

// Admin: rebuild the list (after a Mediavine id or Holder Video is saved).
export async function rebuildClassVideos() {
  const [vSnap, hSnap] = await Promise.all([
    getDocs(query(collection(db, "videos"), where("MediavineId", ">", ""))),
    getDocs(query(collection(db, "players"), where("HolderVideo.id", ">", ""))),
  ]);
  const videos = vSnap.docs.map((d) => d.data());
  const players = Object.fromEntries(hSnap.docs.map((d) => [d.id, d.data()]));
  const need = [...new Set(videos.flatMap((v) => v.playerIds || []))].filter((id) => !players[id]);
  for (let i = 0; i < need.length; i += 30) {
    const s = await getDocs(query(collection(db, "players"), where(documentId(), "in", need.slice(i, i + 30))));
    s.docs.forEach((d) => { players[d.id] = d.data(); });
  }
  const out = classVideosFrom({ videos, players });
  await setDoc(REF(), { ...out, builtAt: serverTimestamp() });
  cache = null;
  return out;
}
