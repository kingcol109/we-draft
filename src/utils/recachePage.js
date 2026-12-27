// src/utils/recachePage.js
//
// An admin's "this page just changed": asks api/recache-page.js to have
// Prerender.io re-render it for search bots now, rather than on its own
// timer. Fire and forget — a failure only means bots wait for the usual
// recache. Not on localhost (no api/ there).
import { auth } from "../firebase";
import { portalTeamSlug } from "./portalTeams";
import { newsPath, newsPosGroup, NEWS_POSITIONS } from "./portalNews";

const LOCAL = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);

export function recachePages(paths) {
  const list = [...new Set((paths || []).filter(Boolean))];
  if (LOCAL || !list.length || !auth?.currentUser) return;
  auth.currentUser.getIdToken()
    .then((token) => Promise.all(list.map((path) => fetch("/api/recache-page", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ path }) })
      .then((r) => { if (!r.ok) console.warn("recache-page:", path, r.status); }))))
    .catch((e) => console.warn("recache-page failed:", e.message));
}

// A portal move or its write-up: both schools' pages (user, 2026-12-27:
// refresh Google's copy when someone commits), and Portal News when he's on it.
export const portalMovePages = ({ from = "", to = "", pos = "", news = false } = {}) => {
  const g = newsPosGroup(pos);
  return [from && `/portal/${portalTeamSlug(from)}`, to && to !== from && `/portal/${portalTeamSlug(to)}`,
    ...(news ? ["in", "out"].flatMap((side) => [newsPath("", side), NEWS_POSITIONS.includes(g) && newsPath(g, side)]) : [])];
};
