// src/utils/playerHubs.js
//
// Player News pages — "{First} {Last} News | NFL Draft Updates" — WX content:
// one always-fresh hub a prospect at /player/{slug}/news (pages/PlayerNews.jsx),
// written in Admin → Content → WX → Player News (components/AdminPlayerHubs.jsx).
// Two jobs (user, 2026-12-08): an original scouting report, and a page that's
// updated often enough to stay fresh — his draft stock moving like a stock
// quote (big board + position rank, the Weekly Mock, the Draft Sim), a draft
// timeline, and dated updates. Pinned at the top of his player page's In The
// News with how long ago it was updated.
//
//   playerHubs/{playerId} {
//     playerId, slug, first, last, pos, school, year,
//     live: false        — released? Until then admins only (404 + noindex
//                          for everyone else; no sitemap, news or pin).
//     releasedAt, firstPublishedAt, updatedAt,
//     dek: ""            — the lede under the H1 (also the meta description's
//                          lead when set).
//     updates: [Update]  — dated notes, newest first on the page.
//     report: [Section]  — the scouting report, one H3 a section.
//     timeline: [Entry]  — admin timeline entries, merged with the automatic
//                          milestones (hubMilestones).
//     hideAuto: [key]    — (retired: the event rows follow Admin → Events.)
//   }
//   Update  = { id, at (ms), title, text }
//   Section = { id, heading, text }
//   Entry   = { id, date "YYYY-MM-DD", title, note }
//   playerHubEditions/{playerId}_{YYYY-MM-DD} — every admin Save, frozen: the
//     content above + `stats` (the numbers as they read that day: hubStats),
//     `live` following the hub's (firestore.rules keep a pre-release one
//     private). One a day; a second Save replaces it. A past edition is
//     /player/{slug}/news/{date}, noindex.
//
// The live numbers come from snapshots the site already builds:
//   compSnapshots/class_{year}_{pos}  — current big board + position rank
//                                       (what his player page shows)
//   gradeSeries/{playerId}            — his rank over time (scripts/
//                                       buildGradeHistory.mjs, weekly)
//   compSnapshots/simPlayers_{year}   — where users draft him in the Draft Sim
//                                       (scripts/buildSimInsights.mjs)
//   compSnapshots/weeklyMockHistory_{year} — where each published Weekly
//                                       Mock had him (utils/mockHistory.js)
//   events/{year}                     — Senior Bowl / East-West / Combine / pro day
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { getSiteSnapshot } from "./siteSnapshots";
import { classSnapshotRanks } from "./classRanks";
import { playerEvents } from "./events";
import { DRAFT_EVENTS, parseDay } from "./draftCalendar";
import { draftLogo } from "./draftLogos";
import { simPlayersDoc } from "./draftSim/insights";
import { buildMockHistory, mockHistoryDocId } from "./mockHistory";
import { loadWeeklyMockSummary } from "./weeklyMockNews";

export const HUBS = "playerHubs";
export const HUB_EDITIONS = "playerHubEditions";
export const HUB_YEARS = ["2027", "2028"];
export const HUB_TIME_ZONE = "America/New_York";

export const hubPath = (slug) => `/player/${slug}/news`;
export const hubEditionPath = (slug, date) => `${hubPath(slug)}/${date}`;
export const hubEditionId = (playerId, date) => `${playerId}_${date}`;
export const hubTitle = (p) => `${p.first || p.First} ${p.last || p.Last} News | NFL Draft Updates`;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isHubDate = (d) => DATE_RE.test(String(d || ""));
// The edition a moment belongs to: its date in Eastern time.
export const hubDate = (when = new Date()) => when.toLocaleDateString("en-CA", { timeZone: HUB_TIME_ZONE });
export const hubDateLabel = (date, opts = { month: "short", day: "numeric", year: "numeric" }) =>
  (isHubDate(date) ? new Date(`${date}T12:00:00`).toLocaleDateString("en-US", opts) : "");

export const tsMs = (t) => (t?.toMillis ? t.toMillis() : typeof t === "number" ? t : t?.seconds ? t.seconds * 1000 : 0);
export const newId = () => Math.random().toString(36).slice(2, 10);

// "just now" / "5 minutes ago" / "3 hours ago" / "2 days ago" / "Nov 30".
export function agoLabel(ms, now = Date.now()) {
  if (!ms) return "";
  const s = Math.max(0, (now - ms) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.floor(h / 24);
  if (d < 14) return `${d} day${d === 1 ? "" : "s"} ago`;
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: HUB_TIME_ZONE });
}

export const ordinal = (n) => {
  const v = n % 100;
  return `${n}${v >= 11 && v <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
};

// ── Reads ──

// His hub doc (or an edition), or null (missing / not readable — a
// non-admin before release).
export async function loadHub(playerId, edition = "") {
  const ref = edition ? doc(db, HUB_EDITIONS, hubEditionId(playerId, edition)) : doc(db, HUBS, playerId);
  const s = await getDoc(ref);
  return s.exists() ? s.data() : null;
}

// His editions' dates, newest first (released ones only for non-admins).
export async function loadHubEditionDates(playerId, isAdmin) {
  try {
    const base = [where("playerId", "==", playerId)];
    const snap = await getDocs(query(collection(db, HUB_EDITIONS), ...base, ...(isAdmin ? [] : [where("live", "==", true)])));
    return snap.docs.map((d) => d.data().date).filter(isHubDate).sort().reverse();
  } catch {
    return [];
  }
}

// His class's Weekly Mock history — compSnapshots/weeklyMockHistory_{year}
// (utils/mockHistory.js), else built from the weeklyMocks docs (heavier:
// every week's full mock). → { weeks, players } as buildMockHistory.
const weeklyCache = {};
export function loadWeeklyMockHistory(year) {
  const y = String(year);
  if (!weeklyCache[y]) {
    weeklyCache[y] = getSiteSnapshot(mockHistoryDocId(y)).then(async (snap) => {
      if (snap?.weeks) return snap;
      const all = await getDocs(query(collection(db, "weeklyMocks"), where("year", "==", y)));
      return buildMockHistory(all.docs.map((d) => ({ id: d.id, ...d.data() })), y);
    }).catch(() => ({ weeks: [], players: {} }));
  }
  return weeklyCache[y];
}
// One player's weeks, oldest first: [{ id, mockId, date (ET YYYY-MM-DD),
// publishedMs, overall, round, team, latest }] — overall/team null the weeks
// he wasn't in it.
export function mockHistoryFor(history, playerId) {
  const mine = new Map((history?.players?.[playerId] || []).map((x) => [x.w, { overall: x.o, team: x.t }]));
  const weeks = history?.weeks || [];
  return weeks.map((w, i) => {
    const p = mine.get(i);
    return {
      id: w.id, mockId: w.mockId, date: hubDate(new Date(w.ms)), publishedMs: w.ms, latest: i === weeks.length - 1,
      overall: p?.overall ?? null, round: p?.overall ? Math.ceil(p.overall / 32) : null, team: p?.team || null,
    };
  });
}

// His rank over time — gradeSeries/{id}: { year, points: [{ d, g, n, cr, pr, of, pof }] }.
export async function loadGradeSeries(playerId) {
  try {
    const s = await getDoc(doc(db, "gradeSeries", playerId));
    return s.exists() ? s.data().points || [] : [];
  } catch {
    return [];
  }
}

// His current big board + position rank and grade, as his player page reads
// them (compSnapshots/class_{year}_{pos}): { cr, pr, of, g } or null.
export async function loadCurrentRank(player) {
  const snap = await getSiteSnapshot(`class_${player.Eligible}_${player.Position}`);
  if (!snap) return null;
  const r = classSnapshotRanks(snap)[player.id];
  if (!r?.classRank) return null;
  const row = (snap.rows || []).find((x) => x.i === player.id) || snap.hidden?.[player.id] || {};
  const pof = (snap.rows || []).filter((x) => x.g != null).length;
  // His position board (the rail / Stock tab): everyone ranked, best first.
  const board = (snap.rows || []).filter((x) => x.cr != null).sort((a, b) => a.cr - b.cr)
    .map((x, k) => ({ id: x.i, name: `${x.F} ${x.L}`.trim(), school: x.s || "", slug: x.sl || "", logo: x.lg || "", cr: x.cr, pr: k + 1 }));
  return { cr: r.classRank, pr: r.positionRank, of: snap.classSize || null, pof: pof || null, g: row.g ?? null, builtMs: tsMs(snap.builtAt), board };
}

// Where users draft him in the Draft Sim — compSnapshots/simPlayers_{year}.
export async function loadSimSummary(player) {
  const snap = await getSiteSnapshot(simPlayersDoc(player.Eligible));
  if (!snap) return null;
  const me = snap.players?.[player.id];
  return me ? { ...me, classPicks: snap.picks || 0, builtMs: tsMs(snap.builtAt) } : { n: 0, classPicks: snap.picks || 0, builtMs: tsMs(snap.builtAt) };
}

// The numbers an edition freezes (and the hero's ticker reads).
export function hubStats({ rank, mock, sim }) {
  const last = [...(mock || [])].reverse().find((m) => m.overall != null) || null;
  return {
    cr: rank?.cr ?? null, pr: rank?.pr ?? null, of: rank?.of ?? null, g: rank?.g ?? null,
    mock: last ? { overall: last.overall, round: last.round, team: last.team, date: last.date } : null,
    sim: sim?.n ? { n: sim.n, med: sim.med ?? null, team: sim.t?.[0]?.t || null } : null,
  };
}

// ── Draft timeline ──
// His draft season, from the lists kept in Admin → Events (the same ones the
// event pages show), in date order:
// [{ key, date (Date|null), dateLabel?, title, detail, status, to?, logo?, proDay? }]
//   status — done: it happened · set: he's in · upcoming: ahead for everyone.
//   Senior Bowl / East-West: only when he's on the roster. Combine: everyone
//   until the invite list has names, then only the invited. Pro day: every
//   player, the month only ("March 2027"), his school's pro day badge.
//   His career before this (schools, transfers, high school) is the player
//   page's Career Path, shown under it on the page.
const draftEvent = (id) => DRAFT_EVENTS.find((e) => e.id === id);
export function hubMilestones({ player, events, now = new Date() }) {
  const year = String(player.Eligible);
  const out = [];
  const mine = playerEvents(events || {}, player.id, year);
  const mineOf = (slug) => mine.find((e) => e.slug === slug);
  const dayOf = (id) => { const ev = draftEvent(id); return ev ? parseDay(ev.date) : null; };
  if (year !== "2027") return out; // the calendar (utils/draftCalendar) is 2027's
  const allStar = (key, id, slug, label, logo) => {
    const m = mineOf(slug);
    if (!m) return;
    const d = dayOf(id);
    out.push({
      key, date: d, title: label, logo, status: d && d < now ? "done" : "set",
      detail: m.span === "Invited" ? "Invited" : m.span, to: m.to,
    });
  };
  allStar("senior-bowl", "senior-bowl", "senior-bowl", `${year} Senior Bowl`, "/logos/senior-bowl.png");
  allStar("east-west", "east-west", "east-west-bowl", `${year} East-West Shrine Bowl`, "/logos/east-west-bowl.png");
  // Combine: invites out once the list has anyone on it.
  const cm = mineOf("combine");
  const invitesOut = Object.keys(events?.combine?.p || {}).length > 0;
  if (cm || !invitesOut) {
    const cd = dayOf("combine");
    out.push({
      key: "combine", date: cd, title: `${year} NFL Scouting Combine`, logo: "/logos/nfl-combine.png",
      status: cm ? (cd && cd < now ? "done" : "set") : "upcoming",
      detail: cm ? (cm.results || (cm.span === "Invited" ? "Invited" : "Participant")) : "Invites go out in February",
      to: `/events/combine/${year}`,
    });
  }
  const pd = mineOf("pro-days");
  const pdDay = dayOf("pro-days-start");
  out.push({
    key: "pro-day", date: pdDay, dateLabel: `March ${year}`, proDay: pd?.school || player.School || "",
    title: `${pd?.school || player.School} Pro Day`, status: "upcoming", detail: "", to: `/events/pro-days/${year}`,
  });
  out.push({
    key: "draft", date: dayOf("draft-r1"), title: `${year} NFL Draft`, logo: draftLogo(year), status: "upcoming",
    detail: player.Declared ? "Declared · Round 1 is Thursday, April 29" : "Round 1 is Thursday, April 29", to: "/events",
  });
  return out;
}

// The admin's entries + the automatic milestones, by date
// (undated last).
export function hubTimeline({ hub, player, events, now }) {
  // The events come from the lists kept in Admin → Events (the same ones the
  // Senior Bowl / East-West / Combine / pro day pages show) — never hidden.
  const auto = hubMilestones({ player, events, now });
  const own = (hub?.timeline || []).filter((e) => e.title).map((e) => ({
    key: `own-${e.id}`, date: isHubDate(e.date) ? new Date(`${e.date}T12:00:00`) : null, title: e.title, detail: e.note || "",
    status: isHubDate(e.date) && new Date(`${e.date}T12:00:00`) <= (now || new Date()) ? "done" : "upcoming", own: true,
  }));
  return [...auto, ...own].sort((a, b) => (a.date ? a.date.getTime() : Infinity) - (b.date ? b.date.getTime() : Infinity));
}

// Every trait the community tags him with, most-tagged first — a trait is a
// strength when at least as many scouts call it one as call it a weakness
// (utils/historicalStats communityTraits, without its top-5 cut).
// → { strengths: [{ t, n }], weaknesses: [{ t, n }] }
export function traitTally(evaluations) {
  const sC = {};
  const wC = {};
  (evaluations || []).forEach((e) => {
    if (Array.isArray(e.strengths)) e.strengths.forEach((t) => { sC[t] = (sC[t] || 0) + 1; });
    if (Array.isArray(e.weaknesses)) e.weaknesses.forEach((t) => { wC[t] = (wC[t] || 0) + 1; });
  });
  const list = (own, other, strict) => Object.entries(own).filter(([t, c]) => (strict ? c > (other[t] || 0) : c >= (other[t] || 0)))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t, n]) => ({ t, n }));
  return { strengths: list(sC, wC, false), weaknesses: list(wC, sC, true) };
}

// When the page last changed: the admin's last Save or the latest Weekly
// Mock he's in (published Tuesdays), whichever is newer — the page's
// "Updated" line, dateModified, and the player page's pinned item.
export const hubUpdatedMs = (hub, latestMockMs = 0) => Math.max(tsMs(hub?.updatedAt), latestMockMs || 0);

// ── Player page tie-in ──
// His pinned In The News item, when he has a hub (released — or any, for an
// admin, marked Preview): { id, type: "playerHub", pinned, _priority: 0,
// updatedMs, publishedAt, href, title }. null otherwise.
export async function hubNewsItem(player, { isAdmin = false } = {}) {
  if (!player?.id || !HUB_YEARS.includes(String(player.Eligible))) return null;
  let hub = null;
  try { hub = await loadHub(player.id); } catch { return null; }
  if (!hub || (!hub.live && !isAdmin)) return null;
  const summary = await loadWeeklyMockSummary(player.Eligible).catch(() => null);
  const ms = hubUpdatedMs(hub, summary?.players?.[player.id] ? tsMs(summary.publishedAt) : 0);
  return {
    id: "playerHub", type: "playerHub", aboutPlayer: true, pinned: true, preview: !hub.live, _priority: 0,
    updatedMs: ms, publishedAt: ms ? { toDate: () => new Date(ms), toMillis: () => ms } : null,
    href: hubPath(player.Slug), title: `${player.First} ${player.Last} News & NFL Draft Updates`,
  };
}

// The News feed: one item per released hub, its latest update — { id, type:
// "playerHub", title, summary, publishedAt, href }, newest first. [] if the
// read fails.
export async function loadPlayerHubNews(max) {
  try {
    const snap = await getDocs(query(collection(db, HUBS), where("live", "==", true)));
    const items = snap.docs.map((d) => {
      const h = d.data();
      const latest = [...(h.updates || [])].sort((a, b) => (b.at || 0) - (a.at || 0))[0];
      return {
        id: `hub-${d.id}`, type: "playerHub", publishedAt: h.updatedAt,
        title: `${h.first} ${h.last} News: ${latest?.title || "NFL Draft Updates"}`,
        summary: latest?.text ? String(latest.text).split(/\n/)[0].slice(0, 160) : h.dek || "",
        href: hubPath(h.slug),
      };
    }).sort((a, b) => tsMs(b.publishedAt) - tsMs(a.publishedAt));
    return max ? items.slice(0, max) : items;
  } catch {
    return [];
  }
}
