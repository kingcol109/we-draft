// src/utils/tvVideos.mjs
//
// We-Draft TV (/tv, pages/TvPage.jsx): which videos it plays and each one's
// address. The `videos` collection (Admin → Videos) has no slug field, so the
// page's address comes from the title: "Dylan Riley Cannot Be Stopped" →
// /tv/dylan-riley-cannot-be-stopped. Slugs are handed out oldest video
// first, so a new upload with the same title gets "-2" and never takes an
// older video's address. (Not in the sitemap: a video's page is noindex.)
// No imports: the page and the sitemap script both load this.

export function youTubeId(url) {
  const s = String(url || "");
  const m = /youtube\.com\/shorts\/([A-Za-z0-9_-]{11})/.exec(s) || /youtube\.com\/embed\/([A-Za-z0-9_-]{11})/.exec(s)
    || /[?&]v=([A-Za-z0-9_-]{11})/.exec(s) || /youtu\.be\/([A-Za-z0-9_-]{11})/.exec(s);
  return m ? m[1] : "";
}

export const tvSlug = (title) => String(title || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");

const toMs = (ts) => {
  if (!ts) return 0;
  if (typeof ts.toDate === "function") return ts.toDate().getTime();
  if (typeof ts._seconds === "number") return ts._seconds * 1000;
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  if (typeof ts === "number") return ts;
  return Date.parse(ts) || 0;
};

/**
 * docs: [{ id, data }] from the videos collection → the TV list, newest
 * first. Only full YouTube videos that are out (no Shorts — those are
 * /watch's — nothing scheduled for later). now: ms, for the PublishAt check.
 */
export function tvVideosFrom(docs, now = Date.now()) {
  const list = docs.map(({ id, data }) => {
    const items = Array.isArray(data.items) ? data.items : [];
    const first = items[0] || null;
    const yt = youTubeId(data.Video);
    const title = data.GenTitle || first?.title || "";
    return {
      id, yt, title,
      url: data.Video || "",
      thumb: data.GenThumb || first?.thumb || "",
      date: toMs(data.Date),
      tags: Array.isArray(data.Tags) && data.Tags.length ? data.Tags : ["CFB"],
      playerIds: Array.isArray(data.playerIds) ? data.playerIds.filter(Boolean)
        : items.map((it) => it.playerId).filter(Boolean),
      mediavineId: data.MediavineId || "",
      short: data.Short === true,
      publishAt: toMs(data.PublishAt),
    };
  }).filter((v) => v.yt && v.title && !v.short && (!v.publishAt || v.publishAt <= now));

  // Addresses: oldest first (ties by id) so they never move.
  const used = new Set();
  [...list].sort((a, b) => a.date - b.date || a.id.localeCompare(b.id)).forEach((v) => {
    const base = tvSlug(v.title) || v.id.toLowerCase();
    let slug = base;
    for (let n = 2; used.has(slug); n += 1) slug = `${base}-${n}`;
    used.add(slug);
    v.slug = slug;
  });
  return list.sort((a, b) => b.date - a.date || a.id.localeCompare(b.id));
}

/**
 * What plays next to `current`: his other videos first (any tagged player
 * shared), then the newest of the rest. Never `current` itself.
 * → { related, latest }.
 */
export function upNextFor(current, list, max = 24) {
  if (!current) return { related: [], latest: list.slice(0, max) };
  const mine = new Set(current.playerIds);
  const rest = list.filter((v) => v.id !== current.id);
  const related = mine.size ? rest.filter((v) => v.playerIds.some((p) => mine.has(p))) : [];
  const relatedIds = new Set(related.map((v) => v.id));
  return { related, latest: rest.filter((v) => !relatedIds.has(v.id)).slice(0, Math.max(0, max - related.length)) };
}
