// src/utils/video/classVideos.js
//
// The current class's videos for pages with no video of their own (user,
// 2026-12-27: "people visiting the site for this year's class want to be
// here for this year's class"). Mediavine plays a clip from the whole
// library — any class — on a page with no video target; a page that names
// its own video always plays that one. So 2027 pages without one (a 2027
// player with no video, the 2027 Weekly Mock, a team mock whose picks have
// none, the 2027 Community Board) name a 2027 prospect's video, rotating
// among the class's newest uploads. 2028 and up are left to Mediavine
// (user: "I am ok with whatever playing on 2028 and up").
//
// The list: compSnapshots/classVideos { years: { "2027": [entry, …] } },
// newest first. An entry is one prospect's Mediavine video — his KC Video
// (videos.MediavineId), else his Holder Video (players.HolderVideo):
//   { mv, t (title), pid, sl (slug), n (name), pos, at (ms), k: "kc"|"holder" }
// and players: { [playerId]: { mv, t, yt (YouTube link, for members) } } —
// every player with one, any class: the full Weekly Mock's play buttons.
// Rebuilt from Admin whenever a Mediavine id or Holder Video is saved
// (utils/video/classVideosData.js rebuildClassVideos), or
// `node -r dotenv/config scripts/buildClassVideos.mjs`.
//
// Plain functions, no Firebase: the build script uses them too.

export const CLASS_VIDEO_YEARS = ["2027"];
export const PER_YEAR = 12;
// How many of the newest a page rotates among, newest the likeliest.
export const ROTATE = 5;

const toMs = (v) => (v?.toMillis ? v.toMillis() : v?._seconds ? v._seconds * 1000 : v?.seconds ? v.seconds * 1000 : v ? new Date(v).getTime() || 0 : 0);

// videos: videos docs ({ MediavineId, playerIds, GenTitle, items, Date,
// PublishAt, Short, Tags }); players: { [id]: player doc } covering every
// player in them plus every player with a HolderVideo.
export function classVideosFrom({ videos = [], players = {}, now = Date.now() }) {
  const best = new Map();
  const nameOf = (p) => `${p.First || ""} ${p.Last || ""}`.trim();
  const entry = (p, pid, mv, t, at, k) => ({ mv, t, pid, sl: p.Slug || "", n: nameOf(p), pos: p.Position || "", y: String(p.Eligible || ""), at, k });
  for (const v of videos) {
    if (!v.MediavineId || v.Short === true || (v.Tags || []).includes("Recruiting")) continue;
    if (v.PublishAt && toMs(v.PublishAt) > now) continue;
    const at = toMs(v.Date) || toMs(v.updatedAt);
    for (const pid of v.playerIds || []) {
      const p = players[pid];
      if (!p) continue;
      const items = Array.isArray(v.items) ? v.items : [];
      const mine = items.find((it) => it.playerId === pid) || items[0] || null;
      const e = entry(p, pid, v.MediavineId, v.GenTitle || mine?.title || `${nameOf(p)} film`, at, "kc");
      if (v.Video) e.yt = v.Video;
      const had = best.get(pid);
      if (!had || had.at < at) best.set(pid, e);
    }
  }
  for (const [pid, p] of Object.entries(players)) {
    if (!p?.HolderVideo?.id || best.has(pid)) continue;
    best.set(pid, entry(p, pid, p.HolderVideo.id, `${nameOf(p)} scouting report`, toMs(p.HolderVideo.at), "holder"));
  }
  const years = {};
  const seen = new Set();
  [...best.values()].sort((a, b) => b.at - a.at).forEach((e) => {
    if (!e.y || seen.has(`${e.y}|${e.mv}`)) return;
    seen.add(`${e.y}|${e.mv}`);
    const { y, yt: _yt, ...rest } = e;
    (years[y] = years[y] || []).push(rest);
  });
  Object.keys(years).forEach((y) => { years[y] = years[y].slice(0, PER_YEAR); });
  const byPlayer = Object.fromEntries([...best].map(([pid, e]) => [pid, { mv: e.mv, t: e.t, yt: e.yt || "" }]));
  return { years, players: byPlayer };
}

// One of the newest ROTATE, weighted to the newest (5:4:3:2:1). skip: a
// player id (his own page) left out.
export function pickClassVideo(list, { skip = "", rand = Math.random } = {}) {
  const pool = (list || []).filter((e) => e.pid !== skip).slice(0, ROTATE);
  if (!pool.length) return null;
  const w = pool.map((_, i) => pool.length - i);
  let r = rand() * w.reduce((a, x) => a + x, 0);
  for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r < 0) return pool[i]; }
  return pool[0];
}
