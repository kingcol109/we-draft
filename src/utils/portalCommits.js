// src/utils/portalCommits.js
//
// A portal player's move, live, and the write-ups that go with it (user,
// 2026-12-27: when a player commits, his graphic updates everywhere, and
// editorial is added as commitments come in).
//
// THE MOVE. An entry on Portal News (portalNews/current) carries the status
// the admin saved. What's true right now is on the player's own record
// (players: InPortal, PriorSchool → School…), else the admin's manual entry
// (config/portalManual). liveEntry() lays that over the saved entry, so the
// page, his graphic (server/portalNewsImage.mjs) and his new team's page
// all flip to COMMITTED together, with nobody re-saving the board.
//
// THE WRITE-UPS. One doc, portalNews/commits (public read, admin write —
// the portalNews rule):
//   { notes: { [key]: { note, at } },   what his new school is getting
//     teams: { [slug]: { note, at } } } how a school's class is shaping up
//   key: his players doc id, else "c" + his CFBD id (not on We-Draft)
// Written once (Admin → Transfer Portal → Commit Write-ups): the full text
// runs on the team's portal page, its opening on Portal News with a link —
// so the two pages never carry the same article. It's separate from the
// entry's own note, which is about where he could land: once he has
// landed, that one is out of date and stops showing.
//
// Plain functions, no Firebase: the server and the sitemap use them too.
import { activePortalSeason } from "./eligibility.js";
import { projectedGraphicIds, getsGraphic, isProjected } from "./portalNews.js";

export const COMMITS_DOC = ["portalNews", "commits"];
export const toMs = (ts) => (ts?.toMillis ? ts.toMillis() : ts?.toDate ? ts.toDate().getTime() : ts?.seconds ? ts.seconds * 1000 : ts instanceof Date ? ts.getTime() : Number(ts) || 0);
export const isoDay = (ms) => (ms ? new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" }) : "");

// ── The move ──
// A players doc → { status: "entered" | "committed" | "withdrawn", from, to, ms }, null when he has no move this cycle.
export function moveOfPlayer(p, season = activePortalSeason()) {
  if (!p) return null;
  if (p.InPortal) return { status: "entered", from: p.PortalOriginalSchool || p.School || "", to: "", ms: toMs(p.PortalEnteredAt) };
  if (String(p.PortalCycle || "") !== String(season)) return null;
  if (p.PortalWithdrawnAt) return { status: "withdrawn", from: p.School || "", to: p.School || "", ms: toMs(p.PortalWithdrawnAt) };
  if (p.PortalCommittedAt && p.PriorSchool && p.School) return { status: "committed", from: p.PriorSchool, to: p.School, ms: toMs(p.PortalCommittedAt) };
  return null;
}
// A manual entry (utils/portalManualStore.js) → the same.
export function moveOfManual(m) {
  if (!m) return null;
  if (m.st === "c" && m.to && m.to !== m.from) return { status: "committed", from: m.from || "", to: m.to, ms: m.cd || 0 };
  if (m.st === "w") return { status: "withdrawn", from: m.from || "", to: m.from || "", ms: m.cd || 0 };
  return { status: "entered", from: m.from || "", to: "", ms: m.d || 0 };
}
export const manualFor = (manual, { id = "", pid = "" } = {}) => Object.values(manual || {})
  .find((m) => (id && m.wd === id) || (pid && String(m.pid || "") === String(pid))) || null;

// His saved entry with his real move laid over it. null: he withdrew (he's
// off the page). An entry the admin already marked committed stays
// committed while the records still say "in the portal" — he may be ahead
// of them.
export function liveEntry(e, player, manual = null) {
  const mine = moveOfPlayer(player);
  const hand = moveOfManual(manual);
  // His own record leads, unless it still has him in the portal and the
  // admin's manual entry has the outcome.
  const m = mine && !(mine.status === "entered" && hand && hand.status !== "entered") ? mine : hand;
  if (!m) return e;
  if (m.status === "withdrawn") return null;
  if (m.status === "committed") {
    if (e.status === "committed" && e.to === m.to) return e;
    const { prediction: _p, destinations: _d, ...rest } = e;
    return {
      ...rest, status: "committed", projected: false, from: m.from || e.from, to: m.to, date: isoDay(m.ms) || e.date,
      note: e.status === "committed" ? e.note : "", destinations: [], prediction: "", design: e.design || "welcome",
      ...(e.status === "committed" ? {} : { landed: true, portalNote: e.note || "" }),
    };
  }
  if (isProjected(e)) return { ...e, projected: false, date: isoDay(m.ms) || e.date };
  return e;
}
export const liveEntries = (entries, players, manual) => (entries || [])
  .map((e) => liveEntry(e, players?.[e.id], manualFor(manual, { id: e.id, pid: e.cfbdId }))).filter(Boolean);

// A player who isn't on Portal News, as an entry: from his row on the portal
// board (pages/TransferPortal.jsx's rows) — a team page's transfers.
export function entryOfRow(r) {
  const wd = r.wd || (String(r.id || "").includes(":") ? "" : r.id);
  return {
    id: wd || r.id, slug: r.Slug || "", first: r.First || "", last: r.Last || "", pos: r.Position || "",
    status: r.committed ? "committed" : "entered", projected: false, from: r.from || "", to: r.committed ? r.to || "" : "",
    date: isoDay(r.committed ? r.committedMs : r.enteredMs), note: "", stats: [], destinations: [], prediction: "",
    design: "welcome", shot: "", cfbdId: r.poolId ? String(r.poolId) : "",
  };
}

// ── His graphic ──
// The version on its URL: changes only when the picture would (his move, his
// photo and where it's placed, his design) — so a commitment is a new image
// at once, and nothing else on the board is drawn again.
export function graphicStamp(e, shot) {
  const s = JSON.stringify([e.status, !!e.projected, e.from, e.to || "", e.status === "committed" ? e.design || "welcome" : "", e.first, e.last, e.pos, shot?.url || "", shot?.firstPick || null]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
// Does he get one, on this board? (Projected past his position's top 3: no.)
export const boardGetsGraphic = (e, entries) => getsGraphic(e, projectedGraphicIds(entries));

// ── The write-ups ──
export const commitKey = ({ wd = "", pid = "" } = {}) => wd || (pid ? `c${pid}` : "");
// Kept under his CFBD id until he's added to We-Draft: both are looked up.
export const commitNote = (commits, { wd = "", pid = "" } = {}) => commits?.notes?.[wd]?.note || (pid && commits?.notes?.[`c${pid}`]?.note) || "";
export const commitNoteAt = (commits, { wd = "", pid = "" } = {}) => (commits?.notes?.[wd] || (pid && commits?.notes?.[`c${pid}`]))?.at || 0;
// Its opening: whole sentences up to about `max` characters.
export function noteOpening(note, max = 240) {
  const first = String(note || "").trim().split(/\n{2,}/)[0].replace(/\s+/g, " ");
  if (first.length <= max) return { text: first, cut: String(note || "").trim().length > first.length };
  const parts = first.match(/[^.!?]+[.!?]+["”’']?(\s|$)/g) || [];
  let out = "";
  for (const s of parts) { if (out && (out + s).length > max) break; out += s; if (out.length >= max) break; }
  out = out.trim();
  if (!out || out.length > max * 1.6) out = `${first.slice(0, max).replace(/\s+\S*$/, "")}…`;
  return { text: out, cut: true };
}

// ── The order of a team's incoming class (user, 2026-12-27) ──
// Players with an action shot first, then the headshots; each by stars, then
// seasons left, then the newest commitment.
export const incomingOrder = (list, hasShot) => [...list].sort((a, b) => (hasShot(b) ? 1 : 0) - (hasShot(a) ? 1 : 0)
  || (b.stars || 0) - (a.stars || 0) || (b.elig ?? -1) - (a.elig ?? -1) || (b.committedMs || 0) - (a.committedMs || 0) || String(a.Last).localeCompare(String(b.Last)));
// An ad after every 5th player, never after the last (user, 2026-12-27).
export const AD_EVERY = 5;
export const adAfter = (i, total, every = AD_EVERY) => (i + 1) % every === 0 && i < total - 1;

// "A", "A and B", "A, B and C".
export const joinNames = (list) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0] || "");
// A team's portal in a few sentences — every number and name from the page
// itself, so it's right the moment a move lands.
export function teamPortalSummary({ school, season, incoming = [], leaving = [], needs = [] }) {
  const nm = (p) => `${p.First || ""} ${p.Last || ""}`.trim();
  const n = (c, one, many = `${one}s`) => `${c} ${c === 1 ? one : many}`;
  const who = (p) => `${nm(p)} (${[p.stars ? `${p.stars}-star` : "", p.Position].filter(Boolean).join(" ")}${p.from ? `, from ${p.from}` : ""})`;
  const top = [...incoming].sort((a, b) => (b.stars || 0) - (a.stars || 0)).slice(0, 3);
  const gone = [...leaving].sort((a, b) => (b.stars || 0) - (a.stars || 0)).slice(0, 3);
  const landed = leaving.filter((p) => p.committed).length;
  const out = [];
  out.push(incoming.length
    ? `${school} has added ${n(incoming.length, "player")} from the ${season} transfer portal${incoming.length > top.length ? ", led by" : ":"} ${joinNames(top.map(who))}.`
    : `${school} doesn't have a commitment from the ${season} transfer portal yet.`);
  if (leaving.length) {
    out.push(`${n(leaving.length, `${school} player has`, `${school} players have`)} entered the portal${gone.length ? `, including ${joinNames(gone.map(nm))}` : ""}${landed ? `, and ${landed} ${landed === 1 ? "has" : "have"} picked a new school` : ""}.`);
  }
  if (needs.length) out.push(`The biggest ${incoming.length ? "remaining needs" : "needs"} on the ${season} roster: ${joinNames(needs)}.`);
  return out.join(" ");
}
