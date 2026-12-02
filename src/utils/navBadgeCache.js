// src/utils/navBadgeCache.js
//
// The Navbar's Profile-badge counts (pending friend requests, unread admin
// messages), cached per user for the browser session so a page change
// doesn't re-query Firestore each time. `fresh` (the Profile and We-Pick
// pages, where these counts change) skips the cache and doesn't store,
// so the first page after leaving reads the new count.

const TTL = 2 * 60 * 1000;
const key = (name, uid) => `wd_navBadge_${name}_${uid}`;

export async function cachedBadgeCount(name, uid, fresh, load) {
  if (!fresh) {
    try {
      const hit = JSON.parse(sessionStorage.getItem(key(name, uid)) || "null");
      if (hit && Date.now() - hit.t < TTL) return hit.n;
    } catch { /* storage blocked */ }
  }
  const n = await load();
  if (!fresh) {
    try { sessionStorage.setItem(key(name, uid), JSON.stringify({ n, t: Date.now() })); } catch { /* storage blocked */ }
  }
  return n;
}

export function clearBadgeCounts(uid) {
  try {
    sessionStorage.removeItem(key("friends", uid));
    sessionStorage.removeItem(key("unread", uid));
  } catch { /* storage blocked */ }
}
