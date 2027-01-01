// src/utils/portalVideos.js
//
// Admin → Videos → Portal Videos (components/AdminPortalVideos.jsx; user,
// 2027-01-01): who's in the transfer portal, how many plays the Film Manager
// has for him, what videos he has, and how good a pick he is for one.
//
// The admin's highlighted players live in filmGames/_portalVideos
// { picks: { [key]: pick } } — filmGames is admin-only (config/* is public),
// and "_" docs there are skipped by listGames. A pick keeps both ids, so a
// CFBD player added to We-Draft later is still the same pick.
import { manualStands, starsWithLocks } from "./portalData";

const toMs = (t) => (t?.toMillis ? t.toMillis() : t?.toDate ? t.toDate().getTime() : t instanceof Date ? t.getTime() : Number(t) || 0);
const DAY = 86400000;

// One row a player, by the board's own precedence (pages/TransferPortal.jsx):
// We-Draft record → manual entry → CFBD. Withdrawn players are left out, and
// so are FCS players with no transfer stars.
// → [{ key, wd, pid, n, pos, from, to, committed, cls, stars, entered, slug }]
export function portalRows({ players = [], board, manual = {}, locks = {}, season }) {
  const stars = board?.stars || {};
  const mine = players.filter((p) => p.InPortal || String(p.PortalCycle || "") === String(season));
  const wdIds = new Set(mine.map((p) => p.id));
  const pids = new Set(mine.map((p) => String(stars[p.id]?.[0] || "")).filter(Boolean));
  const rows = mine.filter((p) => p.InPortal || !p.PortalWithdrawnAt).map((p) => {
    const [pid, built] = stars[p.id] || [];
    return {
      key: `wd_${p.id}`, wd: p.id, pid: pid ? String(pid) : "", n: `${p.First || ""} ${p.Last || ""}`.trim(), pos: p.Position || "",
      from: p.InPortal ? p.PortalOriginalSchool || p.School || "" : p.PriorSchool || "", to: p.InPortal ? "" : p.School || "", committed: !p.InPortal,
      cls: String(p.Eligible || ""), stars: starsWithLocks(locks, { id: pid, wdId: p.id, stars: built }), entered: toMs(p.PortalEnteredAt), slug: p.Slug || "",
    };
  });
  const cfbd = new Map((board?.entries || []).filter((e) => e.id).map((e) => [String(e.id), e]));
  const seen = new Set(pids);
  const add = (e, { pid, wd = "", key }) => {
    if (pid) seen.add(pid);
    if (e.st === "w") return;
    rows.push({
      key: wd ? `wd_${wd}` : pid ? `cfbd_${pid}` : key, wd, pid, n: e.n || "", pos: e.pos || "", from: e.from || "", to: e.st === "u" ? "" : e.to || "", committed: e.st !== "u",
      cls: "", stars: starsWithLocks(locks, { id: pid, wdId: wd, stars: e.s }), entered: e.d || 0, slug: e.slug || "",
    });
  };
  Object.entries(manual).forEach(([k, m]) => {
    const pid = m.pid ? String(m.pid) : "";
    if ((m.wd && wdIds.has(m.wd)) || (pid && seen.has(pid)) || !manualStands(m, pid ? cfbd.get(pid) : null)) return;
    add(m, { pid, wd: m.wd || "", key: `m_${k}` });
  });
  (board?.entries || []).forEach((e) => {
    const pid = e.id ? String(e.id) : "";
    if (e.x || (pid && seen.has(pid))) return;
    add(e, { pid, key: `k_${e.k}` });
  });
  return rows;
}

// His Film Manager keys: plays tagged before he was on We-Draft sit under his CFBD id.
export const filmKeysOf = (r) => [r.wd && `wd_${r.wd}`, r.pid && `cfbd_${r.pid}`].filter(Boolean);

// Is he (row) one of the picks? → the pick's key, or "".
export function pickKeyOf(picks, r) {
  if (picks[r.key]) return r.key;
  return Object.keys(picks).find((k) => (r.wd && picks[k].wd === r.wd) || (r.pid && picks[k].pid === r.pid)) || "";
}

// Every player's videos, newest first: wd id → [{ id, title, url, ms, short }].
export function videosByPlayer(videos) {
  const out = new Map();
  (videos || []).forEach((v) => {
    const items = Array.isArray(v.items) ? v.items : [];
    new Set([...(v.playerIds || []), ...items.map((i) => i.playerId)]).forEach((id) => {
      if (!id) return;
      if (!out.has(id)) out.set(id, []);
      out.get(id).push({ id: v.id, title: items.find((i) => i.playerId === id)?.title || v.GenTitle || "Video", url: v.Video || "", ms: toMs(v.Date), short: v.Short === true });
    });
  });
  out.forEach((l) => l.sort((a, b) => b.ms - a.ms));
  return out;
}
// A full-length video made since he entered: his portal video is done.
export const portalVideoOf = (r, list = []) => (r.entered ? list.find((v) => !v.short && v.ms >= r.entered - DAY) || null : null);

// ── Who to make a video on ── points, biggest first: how good he is, film
// ready to cut, his position's draw, his school's, page views, a commitment.
const STAR_PTS = { 6: 40, 5: 36, 4: 26, 3: 12, 2: 2 };
export const FULL_FILM = 25; // plays: plenty for a 4-minute breakdown
const FILM_PTS = 25;
const POS_PTS = { QB: 12, WR: 9, RB: 9, EDGE: 8, DB: 6, TE: 5, DL: 5, LB: 5, OL: 3 };
const BIG = new Set(["Alabama", "Georgia", "Ohio State", "Michigan", "Texas", "LSU", "Oregon", "Notre Dame", "USC", "Penn State", "Clemson", "Oklahoma", "Florida State", "Tennessee", "Miami", "Texas A&M", "Florida", "Auburn"]);
const P4 = new Set(["ACC", "Big 10", "Big 12", "SEC"]);
// → { score, why: [short reasons] }
export function videoScore(r, { plays = 0, views = 0, conf = {}, done = false } = {}) {
  const school = (s) => (BIG.has(s) ? 10 : P4.has(conf[s]) ? 6 : s ? 2 : 0);
  const score = (STAR_PTS[r.stars] || 0) + (Math.min(plays, FULL_FILM) / FULL_FILM) * FILM_PTS + (POS_PTS[r.pos] || 0)
    + Math.max(school(r.from), school(r.to)) + Math.min(13, Math.log2(1 + views) * 2) + (r.committed ? 12 : 0) - (done ? 60 : 0);
  const why = [
    r.stars >= 4 && `${r.stars}★ transfer`,
    plays >= FULL_FILM ? "plenty of film" : plays >= 10 ? "enough film to start" : plays ? "needs more film" : "no film yet",
    r.committed && `committed to ${r.to}`,
    views >= 20 && `${views} page views in 30 days`,
    done && "portal video made",
  ].filter(Boolean);
  return { score: Math.round(score), why };
}
