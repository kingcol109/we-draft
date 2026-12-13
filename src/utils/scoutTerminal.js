// src/utils/scoutTerminal.js
//
// Data layer for the Scouting Terminal (/terminal, pages/ScoutingTerminal.jsx)
// — We-Draft Plus. Everything the terminal saves goes to the same places the
// rest of the site already reads, so a terminal user's grade, strengths,
// weaknesses and NFL fit feed the player pages exactly like a player-page
// evaluation does.
//
// Who can be scouted: every college player on a CFBD roster
// (compSnapshots/_cfbdPeople, FBS + the FCS schools we map) — not just
// We-Draft.com's own players. A player is addressed by a key:
//   - a We-Draft.com player: his players doc id;
//   - anyone else: "cfbd-{CFBD athlete id}".
//
// Where things live (users/{uid}/... is owner-only unless noted):
//   - Evaluation of a We-Draft player: players/{id}/evaluations/{uid}
//     (canonical, public-read, private fields stripped) + users/{uid}/
//     evaluations/{id} (mirror) — utils/evaluationCopies.js, the same two
//     writes as PlayerProfile.js handleSaveEvaluation. source: "terminal".
//   - Evaluation of anyone else: users/{uid}/prospectEvals/{cfbdId} — same
//     fields, plus who he is (name, school, position, draft class, teamId).
//     Nothing public: there's no player page for it to feed yet.
//   - Game notes: inside the evaluation (gameNotes, same shape as the
//     player page's — { gameId, opponent, dateMs, tag, note } plus
//     cfbdGameId). Terminal notes run to GAME_NOTE_MAX_WORDS (500); the
//     player page's own picker stays at 50.
//   - General notes: users/{uid}/scoutNotes/{key} { notes: [{ id, text, atMs }] }.
//     Always private — never on an evaluation copy.
//   - Archives: users/{uid}/evalArchive/{autoId} — as many as the user
//     wants, each a frozen copy of the evaluation with playerId and/or
//     cfbdId. The player page's older single archive
//     (users/{uid}/archivedEvaluations/{playerId}) is still listed.
//   - Board: whiteboards/{uid}_{class} — the same doc /whiteboard edits.
//     A non-We-Draft player placed on it is described under `prospects`
//     so the Whiteboard can draw his card.
//
// Carry-over: when an admin adds (or links) a CFBD player to We-Draft.com,
// components/CfbUniverseSearch.js linkRosterPlayer calls
// promoteProspectEvals — every user's prospectEvals doc for him becomes a
// normal evaluation of the new player (both copies), his general notes
// move to the new key and his archives get the playerId. The terminal also
// does this itself for the signed-in user's own prospect evals whose CFBD
// player has since been linked (promoteOwnLinked), so nothing is stranded
// if a link was made some other way.
import {
  addDoc, collection, collectionGroup, deleteDoc, doc, documentId, getDoc, getDocs,
  query, serverTimestamp, setDoc, updateDoc, where,
} from "firebase/firestore";
import { db } from "../firebase";
import { canonicalEvalData } from "./evaluationCopies";
import { GRADE_SCALE, gradeLabel } from "./gradeScale";
import { gradeCounts } from "./gradeWindow";
import { nextHistory, pickBaseline } from "./whiteboardLists";
import { statsDay } from "./draftSim/stats";
import { lateGamesFor } from "./postseasonGames";

export const GAME_NOTE_MAX_WORDS = 500;
export const GENERAL_NOTE_MAX_WORDS = 1000;
export const CFBD_PREFIX = "cfbd-";
export const SEASON = 2026;

export const GRADE_OPTIONS = ["Watchlist", "Early First Round", "Middle First Round", "Late First Round", "Second Round",
  "Third Round", "Fourth Round", "Fifth Round", "Sixth Round", "Seventh Round", "UDFA"];
// The player page's game-note tags (PlayerProfile.js GAME_NOTE_TAGS).
export const GAME_NOTE_TAGS = [
  { key: "Great", color: "#22c55e" },
  { key: "Good", color: "#14b8a6" },
  { key: "Average", color: "#94a3b8" },
  { key: "Bad", color: "#f59e0b" },
  { key: "Awful", color: "#ef4444" },
];
export const NFL_TEAMS = ["Arizona Cardinals", "Atlanta Falcons", "Baltimore Ravens", "Buffalo Bills", "Carolina Panthers",
  "Chicago Bears", "Cincinnati Bengals", "Cleveland Browns", "Dallas Cowboys", "Denver Broncos", "Detroit Lions",
  "Green Bay Packers", "Houston Texans", "Indianapolis Colts", "Jacksonville Jaguars", "Kansas City Chiefs",
  "Las Vegas Raiders", "Los Angeles Chargers", "Los Angeles Rams", "Miami Dolphins", "Minnesota Vikings",
  "New England Patriots", "New Orleans Saints", "New York Giants", "New York Jets", "Philadelphia Eagles",
  "Pittsburgh Steelers", "San Francisco 49ers", "Seattle Seahawks", "Tampa Bay Buccaneers", "Tennessee Titans",
  "Washington Commanders"];

// The Whiteboard's rounds and position groups (pages/Whiteboard.js).
export const BOARD_ROUNDS = ["ROUND 1", "ROUND 2", "ROUND 3", "ROUND 4", "ROUND 5", "ROUND 6", "ROUND 7", "UDFA"];
export const BOARD_POSITIONS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
// The classes a Plus member's board covers (/whiteboard offers 2029 and
// 2030 to Plus members only); 2026's draft is done, so its board is
// view-only (LOCKED_BOARD_CLASSES).
export const BOARD_CLASSES = ["2027", "2028", "2029", "2030", "2026"];
export const LOCKED_BOARD_CLASSES = ["2026"];
// A grade's natural round on the board (Watchlist has none).
export const roundForGrade = (grade) => ({
  "Early First Round": "ROUND 1", "Middle First Round": "ROUND 1", "Late First Round": "ROUND 1",
  "Second Round": "ROUND 2", "Third Round": "ROUND 3", "Fourth Round": "ROUND 4", "Fifth Round": "ROUND 5",
  "Sixth Round": "ROUND 6", "Seventh Round": "ROUND 7", UDFA: "UDFA",
}[grade] || null);

// CFBD roster positions → We-Draft's (components/CfbUniverseSearch.js POS_MAP).
const POS_MAP = {
  QB: "QB", RB: "RB", FB: "RB", WR: "WR", TE: "TE",
  OL: "OL", OT: "OL", OG: "OL", C: "OL", IOL: "OL",
  DL: "DL", DT: "DL", NT: "DL", DE: "EDGE", EDGE: "EDGE",
  LB: "LB", OLB: "LB", ILB: "LB", MLB: "LB",
  DB: "DB", CB: "DB", S: "DB", FS: "DB", SS: "DB",
  K: "K", PK: "K", P: "P", LS: "LS",
};
export const wdPosition = (cfbdPos) => POS_MAP[String(cfbdPos || "").toUpperCase()] || String(cfbdPos || "").toUpperCase();
// The board's group for a position (CB / S sit under DB).
export const boardGroup = (pos) => {
  const p = String(pos || "").toUpperCase();
  return p === "CB" || p === "S" ? "DB" : p;
};

// Draft class for a CFBD roster row — the CFB stat tables' rule
// (scripts/syncCfbdRosters.js draftClassOf): this year's signees are
// SEASON+3, last year's SEASON+2, everyone else SEASON+1.
export function draftClassForRow(row) {
  const rc = Number(row?.rc);
  const yr = Number(row?.yr);
  if (rc === SEASON || yr === SEASON) return String(SEASON + 3);
  if (rc === SEASON - 1 || yr === SEASON - 1) return String(SEASON + 2);
  return String(SEASON + 1);
}

export const isCfbdKey = (key) => String(key || "").startsWith(CFBD_PREFIX);
export const cfbdIdOfKey = (key) => (isCfbdKey(key) ? String(key).slice(CFBD_PREFIX.length) : null);
export const keyForCfbd = (cfbdId) => `${CFBD_PREFIX}${cfbdId}`;

export const wordCount = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;

// A game note's id: the We-Draft game slug when the game is on our schedule
// (so the player page treats it as the same game its own picker offers),
// else the CFBD game.
export const gameNoteId = (game) => game?.wdSlug || `cfbd-${game?.id}`;

// ── A class's We-Draft players ──────────────────────────────────────────
// Live players with Eligible == cls, as universe rows (+ Slug), once a visit.
// The board views and the search list both use it.
const classP = new Map();
const isLive = (v) => v !== false && v !== 0 && v !== "false" && v !== "no" && v !== null;
export function loadClassPlayers(cls) {
  if (!classP.has(cls)) {
    const pr = getDocs(query(collection(db, "players"), where("Eligible", "==", String(cls))))
      .then((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => isLive(p.Live)).map((p) => ({
        key: p.id, first: p.First || "", last: p.Last || "", pos: p.Position || "", school: p.School || "", cls: String(p.Eligible || ""), wd: true, slug: p.Slug || "",
      })));
    pr.catch(() => classP.delete(cls));
    classP.set(cls, pr);
  }
  return classP.get(cls);
}

// ── Universe ─────────────────────────────────────────────────────────────
// Everyone the terminal can open, as compact search rows:
// { key, first, last, pos, school, cls, wd (bool), cfbd?, teamId?, slug? }.
let universeP = null;
export function loadUniverse() {
  if (!universeP) {
    universeP = (async () => {
      const [{ getSiteSnapshot }, { loadCfbdPeople }] = await Promise.all([import("./siteSnapshots"), import("./cfbdAdd")]);
      const [search, people] = await Promise.all([getSiteSnapshot("_search").catch(() => null), loadCfbdPeople().catch(() => [])]);
      const rows = (search?.rows || []).map((r) => ({
        key: r.i, first: r.F || "", last: r.L || "", pos: r.P || "", school: r.S || "", cls: r.E || "", wd: true, slug: r.sl || "",
      }));
      // _search only covers the active classes — add the later boards' players.
      const have = new Set(rows.map((r) => r.key));
      const extra = await Promise.all(["2029", "2030"].map((c) => loadClassPlayers(c).catch(() => [])));
      extra.flat().forEach((p) => { if (!have.has(p.key)) rows.push(p); });
      people.forEach((p) => {
        if (p.onWeDraft) return; // the We-Draft row above covers him
        rows.push({ key: keyForCfbd(p.cfbd), first: p.first || "", last: p.last || "", pos: wdPosition(p.cfbdPos), school: p.school || "", cls: "", wd: false, cfbd: String(p.cfbd), teamId: p.teamId });
      });
      return rows;
    })();
    universeP.catch(() => { universeP = null; });
  }
  return universeP;
}

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Search: every word must start a name/school word, or be the position.
export function searchUniverse(rows, text, { pos = "", cls = "", onlyWd = false, limit = 80 } = {}) {
  const words = norm(text).split(/\s+/).filter(Boolean);
  const out = [];
  for (const r of rows) {
    if (pos && boardGroup(r.pos) !== pos && r.pos !== pos) continue;
    if (cls && r.cls && r.cls !== cls) continue;
    if (cls && !r.cls) continue;
    if (onlyWd && !r.wd) continue;
    if (words.length) {
      const hay = `${norm(r.first)} ${norm(r.last)} ${norm(r.school)}`.split(/[\s\-'.]+/);
      if (!words.every((w) => hay.some((h) => h.startsWith(w)) || norm(r.pos) === w)) continue;
    }
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

// ── One player ───────────────────────────────────────────────────────────
// Everything the header needs, from his players doc (We-Draft) or his CFBD
// roster row: { key, wd, id?, cfbd?, teamId?, first, last, pos, school,
// cls, ht, wt, yr, no, hometown, stars, slug?, seasonStats? }.
export async function loadPlayer(row) {
  if (row.wd) {
    const snap = await getDoc(doc(db, "players", row.key));
    const p = snap.exists() ? snap.data() : {};
    const link = await getDocs(query(collection(db, "cfbdPlayers"), where("wedraftPlayerId", "==", row.key)))
      .then((s) => s.docs.find((d) => d.data().mappingStatus !== "rejected") || null).catch(() => null);
    const l = link?.data() || {};
    // His CFBD roster row, for season totals.
    const [rosterHit, photo] = await Promise.all([
      link && l.teamId != null
        ? import("./cfbdAdd").then(({ cfbdRosterRow }) => cfbdRosterRow(l.teamId, link.id, p.School)).catch(() => null)
        : null,
      getDoc(doc(db, "playerPhotos", row.key)).then((d) => (d.exists() ? d.data() : null)).catch(() => null),
    ]);
    // ESPN's athlete id is CFBD's — his headshot match first, else his CFBD link.
    const espnId = photo?.headshot?.espnId ? String(photo.headshot.espnId) : link ? link.id : "";
    return {
      raw: { id: row.key, ...p }, espnId, headshot: photo?.headshot?.url || espnHeadshot(espnId),
      key: row.key, wd: true, id: row.key, slug: p.Slug || row.slug || "",
      cfbd: link ? link.id : null, teamId: l.teamId ?? null,
      first: p.First || row.first, last: p.Last || row.last, pos: p.Position || row.pos, school: p.School || row.school,
      cls: String(p.Eligible || row.cls || ""), ht: p.Height || "", wt: p.Weight ? String(p.Weight) : "", no: p.Number || l.jersey || "",
      hs: p.HighSchool || "", hometown: p.State || "", seasonStats: rosterHit?.row?.s || null, stars: rosterHit?.row?.stars || null,
    };
  }
  // Added to We-Draft.com since the search list was built: open his profile.
  const link = await getDoc(doc(db, "cfbdPlayers", String(row.cfbd))).then((d) => (d.exists() ? d.data() : null)).catch(() => null);
  if (link?.mappingStatus === "verified" && link.wedraftPlayerId) {
    return loadPlayer({ key: link.wedraftPlayerId, wd: true, first: row.first, last: row.last, pos: row.pos, school: row.school, cls: "", slug: link.wedraftSlug || "" });
  }
  const { cfbdRosterRow } = await import("./cfbdAdd");
  const hit = await cfbdRosterRow(row.teamId, row.cfbd, row.school).catch(() => null);
  const r = hit?.row || {};
  const ht = r.ht ? `${Math.floor(r.ht / 12)}'${r.ht % 12}"` : "";
  return {
    espnId: String(row.cfbd), headshot: espnHeadshot(row.cfbd),
    key: row.key, wd: false, id: null, cfbd: row.cfbd, teamId: row.teamId,
    first: r.first || row.first, last: r.last || row.last, pos: wdPosition(r.pos || row.pos), cfbdPos: r.pos || "",
    school: r.school || row.school, cls: draftClassForRow(r), ht, wt: r.wt ? String(r.wt) : "", no: r.no ?? "",
    yr: r.yr, hometown: r.home || "", stars: r.stars || null, hs: r.hs || "", seasonStats: r.s || null,
    linkedSlug: r.slug || null,
  };
}

// ESPN's college headshot for an athlete id (CFBD ids are ESPN's); the
// image 404s for players ESPN has no photo of — callers hide it on error.
export const espnHeadshot = (espnId) => (espnId ? `https://a.espncdn.com/i/headshots/college-football/players/full/${espnId}.png` : "");

export const playerName = (p) => `${p?.first || ""} ${p?.last || ""}`.trim();

// ── Evaluations ──────────────────────────────────────────────────────────
const evalRefs = (uid, p) => (p.wd
  ? { mirror: doc(db, "users", uid, "evaluations", p.id), canonical: doc(db, "players", p.id, "evaluations", uid) }
  : { mirror: doc(db, "users", uid, "prospectEvals", String(p.cfbd)), canonical: null });

export const EMPTY_EVAL = { grade: "", strengths: [], weaknesses: [], nflFit: "", evaluation: "", visibility: "public", gameNotes: [] };

export async function loadEval(uid, p) {
  const snap = await getDoc(evalRefs(uid, p).mirror).catch(() => null);
  return snap?.exists() ? { ...EMPTY_EVAL, ...snap.data() } : null;
}

// Saves the evaluation; returns what was written to the mirror.
// prev: the doc as loaded (keeps firstEvaluatedAt).
export async function saveEval(uid, p, fields, prev) {
  const { mirror, canonical } = evalRefs(uid, p);
  const data = {
    uid,
    ...(p.wd ? { playerId: p.id } : {
      cfbdId: String(p.cfbd), teamId: p.teamId ?? null, school: p.school || "", position: p.pos || "", draftClass: p.cls || "",
    }),
    playerName: playerName(p),
    grade: fields.grade || "",
    strengths: fields.strengths || [],
    weaknesses: fields.weaknesses || [],
    nflFit: fields.nflFit || "",
    evaluation: fields.evaluation || "",
    visibility: fields.visibility === "private" ? "private" : "public",
    gameNotes: fields.gameNotes || [],
    source: "terminal",
    firstEvaluatedAt: prev?.firstEvaluatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (canonical) await setDoc(canonical, canonicalEvalData(data));
  await setDoc(mirror, data);
  return data;
}

export async function removeEval(uid, p) {
  const { mirror, canonical } = evalRefs(uid, p);
  await Promise.all([deleteDoc(mirror), canonical ? deleteDoc(canonical) : null]);
}

// Every evaluation the user has: { [key]: { grade, updatedAt, ... } }.
export async function loadMyEvals(uid) {
  const [mine, prospects] = await Promise.all([
    getDocs(collection(db, "users", uid, "evaluations")).catch(() => null),
    getDocs(collection(db, "users", uid, "prospectEvals")).catch(() => null),
  ]);
  const out = {};
  (mine?.docs || []).forEach((d) => { out[d.id] = { ...d.data(), wd: true }; });
  (prospects?.docs || []).forEach((d) => { out[keyForCfbd(d.id)] = { ...d.data(), wd: false }; });
  return out;
}

// ── Archives ─────────────────────────────────────────────────────────────
// name: what the member calls it ("Preseason", "After the combine"), optional.
export const cleanArchiveName = (n) => String(n || "").replace(/\s+/g, " ").trim().slice(0, 60);
export async function archiveEval(uid, p, data, name = "") {
  const now = new Date();
  const copy = { ...data, playerId: p.id || null, cfbdId: p.cfbd ? String(p.cfbd) : null, playerName: playerName(p), archivedAt: serverTimestamp(), archivedAtISO: now.toISOString() };
  const nm = cleanArchiveName(name);
  if (nm) copy.archiveName = nm;
  delete copy.updatedAt;
  const ref = await addDoc(collection(db, "users", uid, "evalArchive"), { ...copy, updatedAtMs: tsMs(data.updatedAt) || now.getTime() });
  return { id: ref.id, ...copy, archivedAtISO: now.toISOString() };
}

// Newest first: the terminal's archives for him plus the player page's
// older single archive (legacy: true).
export async function loadArchives(uid, p) {
  const col = collection(db, "users", uid, "evalArchive");
  const [byId, byCfbd, legacy] = await Promise.all([
    p.id ? getDocs(query(col, where("playerId", "==", p.id))).catch(() => null) : null,
    p.cfbd ? getDocs(query(col, where("cfbdId", "==", String(p.cfbd)))).catch(() => null) : null,
    p.id ? getDoc(doc(db, "users", uid, "archivedEvaluations", p.id)).catch(() => null) : null,
  ]);
  const seen = new Map();
  [...(byId?.docs || []), ...(byCfbd?.docs || [])].forEach((d) => seen.set(d.id, { id: d.id, ...d.data() }));
  const list = [...seen.values()];
  if (legacy?.exists()) list.push({ id: "legacy", legacy: true, ...legacy.data() });
  return list.sort((a, b) => archivedMs(b) - archivedMs(a));
}

export async function renameArchive(uid, archive, name) {
  const nm = cleanArchiveName(name);
  const ref = archive.legacy ? doc(db, "users", uid, "archivedEvaluations", archive.playerId) : doc(db, "users", uid, "evalArchive", archive.id);
  await updateDoc(ref, { archiveName: nm });
  return nm;
}

export async function deleteArchive(uid, archive) {
  if (archive.legacy) await deleteDoc(doc(db, "users", uid, "archivedEvaluations", archive.playerId));
  else await deleteDoc(doc(db, "users", uid, "evalArchive", archive.id));
}

export const tsMs = (t) => (t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : typeof t === "number" ? t : t ? Date.parse(t) || 0 : 0);
export const archivedMs = (a) => tsMs(a.archivedAt) || Date.parse(a.archivedAtISO || "") || 0;

// ── General notes ────────────────────────────────────────────────────────
export async function loadNotes(uid, p) {
  const keys = [p.key, p.wd && p.cfbd ? keyForCfbd(p.cfbd) : null].filter(Boolean);
  const snaps = await Promise.all(keys.map((k) => getDoc(doc(db, "users", uid, "scoutNotes", k)).catch(() => null)));
  return snaps.flatMap((s) => (s?.exists() ? s.data().notes || [] : [])).sort((a, b) => (b.atMs || 0) - (a.atMs || 0));
}

export async function saveNotes(uid, p, notes) {
  await setDoc(doc(db, "users", uid, "scoutNotes", p.key), {
    notes, playerId: p.id || null, cfbdId: p.cfbd ? String(p.cfbd) : null, playerName: playerName(p), updatedAt: serverTimestamp(),
  });
  // A We-Draft player's notes from before he was linked live under his CFBD
  // key; once they've been saved together under his own key, drop that copy.
  if (p.wd && p.cfbd) await deleteDoc(doc(db, "users", uid, "scoutNotes", keyForCfbd(p.cfbd))).catch(() => {});
}

// ── Game log ─────────────────────────────────────────────────────────────
// His whole college career from ESPN's game log (browser fetch, CORS-open —
// the player page's Stats tab reads the same endpoint), every season ESPN
// has for him, oldest game first:
// [{ id, season, wdSlug, week, dateMs, opponent, oppAbbr, oppLogo (dark),
//    home, result, score, blocks: [{ cat, label, cells: [{ k, v }] }] }].
// ESPN's event id is CFBD's game id, which our schedule stores as
// CFBDGameId — wdSlug is that game's Slug, so a note made here is the same
// game the player page's own picker offers. Without ESPN games (no id, or
// he hasn't played) it falls back to his school's finished games on our
// schedule, without stats.
const ESPN_WEB = "https://site.web.api.espn.com/apis/common/v3/sports/football/college-football/athletes";
// Scoring repeats TDs from the other groups.
const SKIP_GROUPS = new Set(["scoring"]);

// One ESPN game-log response → games (pure; tested).
export function gamesFromEspnLog(log, season = null) {
  if (!log?.events) return [];
  const rows = (log.seasonTypes || []).flatMap((t) => (t.categories || []).flatMap((c) => c.events || []));
  const labels = log.labels || [];
  const groups = (log.categories || []).map((c) => ({ cat: c.name, label: c.displayName || c.name, count: Number(c.count) || 0 }));
  return Object.values(log.events).map((ev) => {
    const row = rows.find((e) => String(e.eventId) === String(ev.id));
    let at = 0;
    const blocks = [];
    groups.forEach((g) => {
      const cells = labels.slice(at, at + g.count).map((k, i) => ({ k, v: row?.stats?.[at + i] ?? "" }));
      at += g.count;
      // A group he did nothing in ("0 CAR, 0 YDS") is left out.
      if (!SKIP_GROUPS.has(g.cat) && cells.some((c) => parseFloat(String(c.v ?? "").replace(/,/g, "")) > 0)) blocks.push({ cat: g.cat, label: g.label, cells });
    });
    return {
      id: String(ev.id), season: season ?? (new Date(ev.gameDate).getFullYear() || null), wdSlug: null, week: ev.week ?? null, dateMs: Date.parse(ev.gameDate) || 0,
      opponent: ev.opponent?.displayName || ev.opponent?.abbreviation || "", oppAbbr: ev.opponent?.abbreviation || "",
      // The dark page wants ESPN's dark logo.
      oppLogo: ev.opponent?.logoDark || ev.opponent?.logo || "", home: ev.atVs !== "@", result: ev.gameResult || "", score: ev.score || "",
      blocks: row ? blocks : [],
    };
  }).sort((a, b) => a.dateMs - b.dateMs);
}

// The seasons in a game-log response's Season filter, newest first.
export const espnLogSeasons = (log) => ((log?.filters || []).find((f) => f.name === "season")?.options || [])
  .map((o) => Number(o.value)).filter(Boolean).sort((a, b) => b - a);

// A game's short line: "24/31, 312 YDS, 3 TD" — the key numbers of its
// first two stat groups.
const KEY_LABELS = {
  passing: [["C/ATT"], ["CMP", "ATT"], ["YDS"], ["TD"], ["INT"]],
  rushing: [["CAR"], ["YDS"], ["TD"]],
  receiving: [["REC"], ["YDS"], ["TD"]],
  defensive: [["TOT"], ["SACK"], ["TFL"], ["PD"]],
  interceptions: [["INT"]],
  kicking: [["FG"], ["FGM", "FGA"], ["XP"]],
  punting: [["PUNTS"], ["AVG"]],
};
export function gameLine(blocks) {
  return (blocks || []).slice(0, 2).map((b) => {
    const val = (k) => b.cells.find((c) => c.k === k)?.v;
    return (KEY_LABELS[b.cat] || b.cells.slice(0, 3).map((c) => [c.k]))
      .map((ks) => (ks.length === 2 ? (val(ks[0]) != null && val(ks[1]) != null ? `${val(ks[0])}/${val(ks[1])}` : null) : val(ks[0]) != null ? `${val(ks[0])} ${ks[0]}` : null))
      .filter((x) => x && !/^0 (TD|INT|SACK|TFL|PD)$/.test(x))
      .join(", ");
  }).filter(Boolean).join(" · ");
}

export async function loadGameLog(p) {
  let games = [];
  if (p.espnId) {
    const get = (season) => fetch(`${ESPN_WEB}/${p.espnId}/gamelog${season ? `?season=${season}` : ""}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const first = await get(SEASON);
    const seasons = espnLogSeasons(first).filter((y) => y !== SEASON);
    const rest = await Promise.all(seasons.map(get));
    games = [gamesFromEspnLog(first, SEASON), ...rest.map((log, i) => gamesFromEspnLog(log, seasons[i]))].flat()
      .sort((a, b) => a.dateMs - b.dateMs);
  }
  if (games.length) {
    const ids = games.map((g) => Number(g.id)).filter(Boolean);
    for (let i = 0; i < ids.length; i += 30) {
      const snap = await getDocs(query(collection(db, "schedule26"), where("CFBDGameId", "in", ids.slice(i, i + 30)))).catch(() => null);
      (snap?.docs || []).forEach((d) => {
        const x = d.data();
        const g = games.find((gg) => Number(gg.id) === Number(x.CFBDGameId));
        if (g && x.Slug) g.wdSlug = x.Slug;
      });
    }
    return games;
  }
  if (!p.school) return [];
  const [home, away] = await Promise.all([
    getDocs(query(collection(db, "schedule26"), where("Home", "==", p.school))).catch(() => null),
    getDocs(query(collection(db, "schedule26"), where("Away", "==", p.school))).catch(() => null),
  ]);
  const rows = [...(home?.docs || []), ...(away?.docs || [])].map((d) => d.data());
  // Conference title games, bowls, playoffs once played (not on our schedule —
  // utils/postseasonGames.js): no wdSlug, so their note id is "cfbd-<id>".
  const ours = new Set(rows.map((g) => Number(g.CFBDGameId)).filter(Boolean));
  const late = (await lateGamesFor(p.school, ours).catch(() => [])).map((g) => ({
    id: g.id, wdSlug: null, week: g.week, dateMs: g.dateMs, opponent: g.opponent, oppAbbr: "", oppLogo: "", home: g.home,
    result: g.pts > g.opp ? "W" : g.pts < g.opp ? "L" : "T", score: `${g.pts}-${g.opp}`, blocks: [], season: SEASON,
  }));
  return rows
    .filter((g) => g.Final && g.Slug)
    .map((g) => {
      const isHome = g.Home === p.school;
      const pts = isHome ? g.HomeScore : g.AwayScore;
      const opp = isHome ? g.AwayScore : g.HomeScore;
      return {
        id: String(g.CFBDGameId || g.Slug), wdSlug: g.Slug, week: g.Week ?? null,
        dateMs: g.Date?.toDate ? g.Date.toDate().getTime() : g.Date ? new Date(g.Date).getTime() : 0,
        opponent: isHome ? g.Away : g.Home, oppAbbr: "", oppLogo: "", home: isHome,
        result: pts > opp ? "W" : pts < opp ? "L" : "T", score: `${pts}-${opp}`, blocks: [], season: SEASON,
      };
    })
    .concat(late)
    .sort((a, b) => a.dateMs - b.dateMs);
}

// Season totals from his CFBD roster row ({ passing: { COMPLETIONS, ATT,
// YDS, TD, INT }, ... }) → one line.
export function statSummary(stats) {
  if (!stats) return "";
  const s = (cat, k) => stats[cat]?.[k];
  const bits = [];
  // A game's line has "C/ATT"; season totals (CFBD season stats) COMPLETIONS + ATT.
  const cAtt = s("passing", "C/ATT") || (s("passing", "ATT") ? `${s("passing", "COMPLETIONS") || 0}/${s("passing", "ATT")}` : "");
  if (cAtt) bits.push(`${cAtt}, ${s("passing", "YDS") || 0} yds${Number(s("passing", "TD")) ? `, ${s("passing", "TD")} TD` : ""}${Number(s("passing", "INT")) ? `, ${s("passing", "INT")} INT` : ""}`);
  if (s("rushing", "CAR")) bits.push(`${s("rushing", "CAR")} car, ${s("rushing", "YDS") || 0} yds${Number(s("rushing", "TD")) ? `, ${s("rushing", "TD")} TD` : ""}`);
  if (s("receiving", "REC")) bits.push(`${s("receiving", "REC")} rec, ${s("receiving", "YDS") || 0} yds${Number(s("receiving", "TD")) ? `, ${s("receiving", "TD")} TD` : ""}`);
  if (s("defensive", "TOT") && Number(s("defensive", "TOT"))) bits.push(`${s("defensive", "TOT")} tkl${Number(s("defensive", "TFL")) ? `, ${s("defensive", "TFL")} TFL` : ""}${Number(s("defensive", "SACKS")) ? `, ${s("defensive", "SACKS")} sk` : ""}`);
  if (Number(s("interceptions", "INT"))) bits.push(`${s("interceptions", "INT")} INT`);
  if (Number(s("defensive", "PD"))) bits.push(`${s("defensive", "PD")} PD`);
  return bits.join(" · ");
}

// ── Whiteboard ───────────────────────────────────────────────────────────
const boardRef = (uid, cls) => doc(db, "whiteboards", `${uid}_${cls}`);
const emptyBoard = () => Object.fromEntries(BOARD_ROUNDS.map((r) => [r, Object.fromEntries(BOARD_POSITIONS.map((p) => [p, []]))]));

export async function loadBoard(uid, cls) {
  const snap = await getDoc(boardRef(uid, cls)).catch(() => null);
  const d = snap?.exists() ? snap.data() : {};
  const board = emptyBoard();
  BOARD_ROUNDS.forEach((r) => BOARD_POSITIONS.forEach((pos) => { board[r][pos] = [...(d.board?.[r]?.[pos] || [])]; }));
  const out = { exists: !!snap?.exists(), board, markers: d.markers || {}, bigBoard: d.bigBoard || {}, prospects: d.prospects || {}, history: d.history || {} };
  // The board as it loaded (the day it was last saved + its order), for
  // the risers / fallers history — the same bookkeeping /whiteboard does.
  const at = d.updatedAt?.toDate ? d.updatedAt.toDate() : null;
  out.loaded = at ? { day: statsDay(at), order: BOARD_ROUNDS.flatMap((r) => roundOrder(out, r)) } : null;
  out.at = at ? at.getTime() : 0; // last saved (the creator page's "Board updated")
  return out;
}

// The earlier save the share graphics' Risers / Fallers compare with.
export function boardBaseline(b) {
  const h = { ...(b?.history || {}) };
  if (b?.loaded?.day && b.loaded.order.length && !h[b.loaded.day]) h[b.loaded.day] = b.loaded.order.join(",");
  return pickBaseline(h, statsDay());
}

// Where he sits: { round, pos, index } or null (in the bank / not placed).
export function boardSpot(b, key) {
  for (const r of BOARD_ROUNDS) {
    for (const pos of BOARD_POSITIONS) {
      const i = b.board[r][pos].indexOf(key);
      if (i >= 0) return { round: r, pos, index: i };
    }
  }
  return null;
}

// Pure: the board with him moved to `round` (null = back to the bank),
// at the end of his group. Keeps bigBoard and prospects in step.
export function placeOnBoard(b, p, round) {
  const key = p.key;
  const group = boardGroup(p.pos);
  const next = { ...b, board: emptyBoard(), bigBoard: { ...b.bigBoard }, prospects: { ...b.prospects } };
  BOARD_ROUNDS.forEach((r) => BOARD_POSITIONS.forEach((pos) => { next.board[r][pos] = b.board[r][pos].filter((id) => id !== key); }));
  BOARD_ROUNDS.forEach((r) => { if (next.bigBoard[r]) next.bigBoard[r] = next.bigBoard[r].filter((id) => id !== key); });
  if (round && BOARD_POSITIONS.includes(group)) {
    next.board[round][group].push(key);
    next.bigBoard[round] = [...(next.bigBoard[round] || []), key];
  }
  if (!p.wd) {
    if (round) next.prospects[key] = { First: p.first, Last: p.last, Position: p.pos, School: p.school, Eligible: p.cls, cfbd: String(p.cfbd), teamId: p.teamId ?? null };
    else delete next.prospects[key];
  }
  return next;
}

// Pure: ids in one round, Big Board order — the Whiteboard's bigLists rule
// (pages/Whiteboard.js): bigBoard gives the round's pattern of positions,
// and each position's slots are filled in that position's own order. A
// player not in bigBoard adds a slot for his position at the end.
export function roundOrder(b, round) {
  const posOf = new Map();
  BOARD_POSITIONS.forEach((pos) => b.board[round][pos].forEach((id) => posOf.set(id, pos)));
  const listed = (b.bigBoard?.[round] || []).filter((id) => posOf.has(id));
  const pattern = listed.map((id) => posOf.get(id));
  const seen = new Set(listed);
  BOARD_POSITIONS.forEach((pos) => b.board[round][pos].forEach((id) => { if (!seen.has(id)) pattern.push(pos); }));
  const next = {};
  return pattern.map((pos) => b.board[round][pos][(next[pos] = (next[pos] ?? -1) + 1)]).filter(Boolean);
}

// ── Board moves (drag and drop in the terminal's Board mode) ─────────────
// All pure: each returns a new board and leaves the one passed in alone.
const cloneBoard = (b) => ({
  ...b,
  board: Object.fromEntries(BOARD_ROUNDS.map((r) => [r, Object.fromEntries(BOARD_POSITIONS.map((p) => [p, [...b.board[r][p]]]))])),
  bigBoard: Object.fromEntries(Object.entries(b.bigBoard || {}).map(([r, ids]) => [r, [...ids]])),
  prospects: { ...(b.prospects || {}) },
});
const without = (list, key) => list.filter((id) => id !== key);
const insertAt = (list, key, index) => {
  const out = without(list, key);
  out.splice(index == null || index < 0 || index > out.length ? out.length : index, 0, key);
  return out;
};

// Within his position group: to `round` at `index` of that group's list
// (round null = the bank). The Big Board's order of positions in a round is
// kept; a player new to a round joins its end, as on /whiteboard.
export function moveInGroup(b, key, group, round, index) {
  const next = cloneBoard(b);
  const from = boardSpot(b, key);
  BOARD_ROUNDS.forEach((r) => { next.board[r][group] = without(next.board[r][group], key); });
  if (from && from.round !== round) next.bigBoard[from.round] = without(next.bigBoard[from.round] || [], key);
  if (!round) {
    delete next.prospects[key];
    return next;
  }
  next.board[round][group] = insertAt(next.board[round][group], key, index);
  if (!from || from.round !== round) next.bigBoard[round] = [...without(next.bigBoard[round] || [], key), key];
  return next;
}

// The Big Board: to `round` at overall `index` in that round. His group's
// own order in the round follows the new Big Board order.
export function moveInBig(b, key, group, round, index) {
  const next = cloneBoard(b);
  const from = boardSpot(b, key);
  if (from) {
    next.board[from.round][from.pos] = without(next.board[from.round][from.pos], key);
    if (from.round !== round) next.bigBoard[from.round] = without(roundOrder(b, from.round), key);
  }
  const order = insertAt(roundOrder(b, round), key, index);
  next.bigBoard[round] = order;
  BOARD_POSITIONS.forEach((pos) => {
    const members = new Set(pos === group ? [...next.board[round][pos], key] : next.board[round][pos]);
    next.board[round][pos] = order.filter((id) => members.has(id));
  });
  return next;
}

// Pure: "Update from grades" (as on /whiteboard, pages/Whiteboard.js
// fitToGrades). Every graded player in `players` — placed or not — goes to
// his grade's round; in a round the graded come first by grade (Early,
// Middle, Late 1st …), same grade in the order they already had, newcomers
// after by last name; the round's ungraded / Watchlist players follow in
// their order. Returns { board, graded, moved, same }.
export function fitToGrades(b, players, gradeOf) {
  const target = new Map();
  const byKey = new Map();
  players.forEach((p) => {
    const r = roundForGrade(gradeOf(p.key));
    if (r && BOARD_POSITIONS.includes(boardGroup(p.pos))) { target.set(p.key, r); byKey.set(p.key, p); }
  });
  const before = Object.fromEntries(BOARD_ROUNDS.map((r) => [r, roundOrder(b, r)]));
  const placedAt = new Map();
  const posOf = new Map();
  BOARD_ROUNDS.forEach((r, ri) => {
    before[r].forEach((k, i) => placedAt.set(k, [ri, i]));
    BOARD_POSITIONS.forEach((pos) => b.board[r][pos].forEach((k) => posOf.set(k, pos)));
  });
  const rank = (k) => GRADE_OPTIONS.indexOf(gradeOf(k));
  let moved = 0;
  const next = cloneBoard(b);
  next.board = emptyBoard();
  BOARD_ROUNDS.forEach((r) => {
    const graded = [...target.keys()].filter((k) => target.get(k) === r).sort((x, y) => {
      const g = rank(x) - rank(y);
      if (g) return g;
      const px = placedAt.get(x), py = placedAt.get(y);
      if (px && py) return px[0] - py[0] || px[1] - py[1];
      if (px || py) return px ? -1 : 1;
      const a = byKey.get(x), c = byKey.get(y);
      return (a.last || "").localeCompare(c.last || "") || (a.first || "").localeCompare(c.first || "");
    });
    graded.forEach((k) => { if (BOARD_ROUNDS[placedAt.get(k)?.[0]] !== r) moved += 1; });
    const order = [...graded, ...before[r].filter((k) => !target.has(k))];
    next.bigBoard[r] = order;
    order.forEach((k) => {
      const pos = target.has(k) ? boardGroup(byKey.get(k).pos) : posOf.get(k);
      if (next.board[r][pos]) next.board[r][pos].push(k);
      const p = byKey.get(k);
      if (p && !p.wd && !placedAt.has(k)) next.prospects[k] = { First: p.first, Last: p.last, Position: p.pos, School: p.school, Eligible: p.cls, cfbd: String(p.cfbd), teamId: p.teamId ?? null };
    });
  });
  const same = BOARD_ROUNDS.every((r) => next.bigBoard[r].length === before[r].length && next.bigBoard[r].every((k, i) => k === before[r][i]));
  return { board: next, graded: target.size, moved, same };
}

export async function saveBoard(uid, cls, b) {
  // Today's order goes into history like a /whiteboard Save (risers / fallers).
  const history = nextHistory(b.history, { loadedDay: b.loaded?.day, loadedOrder: b.loaded?.order, today: statsDay(), order: BOARD_ROUNDS.flatMap((r) => roundOrder(b, r)) });
  const data = { uid, draftClass: cls, board: b.board, markers: b.markers, bigBoard: b.bigBoard, prospects: b.prospects, history, updatedAt: serverTimestamp() };
  if (b.exists) await updateDoc(boardRef(uid, cls), data);
  else await setDoc(boardRef(uid, cls), data);
  return { ...b, history, exists: true };
}

// ── Carry-over ───────────────────────────────────────────────────────────
// One user's prospect evaluation of cfbdId → an evaluation of We-Draft
// player wdId (both copies). If he already has one of the new player, the
// newer of the two stays current and the other is archived. Notes move to
// the new key; archives get the playerId. Then the prospect doc goes.
async function promoteOne(uid, cfbdId, wdId, name, prospectData) {
  const mirrorRef = doc(db, "users", uid, "evaluations", wdId);
  const existing = await getDoc(mirrorRef).catch(() => null);
  const prospect = { ...prospectData };
  ["cfbdId", "teamId", "school", "position", "draftClass"].forEach((f) => delete prospect[f]);
  let current = { ...prospect, uid, playerId: wdId, playerName: name || prospect.playerName || "" };
  if (existing?.exists()) {
    const had = existing.data();
    const keepOld = tsMs(had.updatedAt) >= tsMs(prospectData.updatedAt);
    const older = keepOld ? current : had;
    if (keepOld) current = had;
    await addDoc(collection(db, "users", uid, "evalArchive"), {
      ...older, playerId: wdId, cfbdId: String(cfbdId), archivedAt: serverTimestamp(), archivedAtISO: new Date().toISOString(), carriedOver: true,
    });
    current = { ...current, gameNotes: mergeGameNotes(had.gameNotes, prospectData.gameNotes) };
  }
  await setDoc(doc(db, "players", wdId, "evaluations", uid), canonicalEvalData(current));
  await setDoc(mirrorRef, current);

  const oldNotes = await getDoc(doc(db, "users", uid, "scoutNotes", keyForCfbd(cfbdId))).catch(() => null);
  if (oldNotes?.exists()) {
    const newRef = doc(db, "users", uid, "scoutNotes", wdId);
    const had = await getDoc(newRef).catch(() => null);
    const notes = [...(had?.exists() ? had.data().notes || [] : []), ...(oldNotes.data().notes || [])];
    await setDoc(newRef, { ...oldNotes.data(), notes, playerId: wdId, updatedAt: serverTimestamp() });
    await deleteDoc(oldNotes.ref);
  }
  const archives = await getDocs(query(collection(db, "users", uid, "evalArchive"), where("cfbdId", "==", String(cfbdId)))).catch(() => null);
  await Promise.all((archives?.docs || []).filter((d) => !d.data().playerId).map((d) => updateDoc(d.ref, { playerId: wdId })));
  await deleteDoc(doc(db, "users", uid, "prospectEvals", String(cfbdId)));
}

// Both lists of game notes, one per game (the newer list wins a clash).
export function mergeGameNotes(a = [], b = []) {
  const byId = new Map();
  [...(a || []), ...(b || [])].forEach((n) => { if (n?.gameId) byId.set(n.gameId, n); });
  return [...byId.values()].sort((x, y) => (y.dateMs || 0) - (x.dateMs || 0));
}

// Admin: every user's prospect eval of cfbdId → evaluations of wdId.
// Returns how many carried over. Called when a CFBD player is added to /
// linked with We-Draft.com (CfbUniverseSearch.js linkRosterPlayer).
export async function promoteProspectEvals(cfbdId, wdId, name) {
  const snap = await getDocs(query(collectionGroup(db, "prospectEvals"), where("cfbdId", "==", String(cfbdId))));
  let n = 0;
  for (const d of snap.docs) {
    const uid = d.ref.parent.parent?.id;
    if (!uid) continue;
    await promoteOne(uid, cfbdId, wdId, name, d.data());
    n++;
  }
  return n;
}

// The signed-in user: any of their prospect evals whose CFBD player has
// since been linked (verified) to a We-Draft profile. Returns the count.
export async function promoteOwnLinked(uid) {
  const mine = await getDocs(collection(db, "users", uid, "prospectEvals")).catch(() => null);
  const docs = mine?.docs || [];
  let n = 0;
  for (let i = 0; i < docs.length; i += 30) {
    const chunk = docs.slice(i, i + 30);
    const links = await getDocs(query(collection(db, "cfbdPlayers"), where(documentId(), "in", chunk.map((d) => d.id)))).catch(() => null);
    for (const l of links?.docs || []) {
      const x = l.data();
      if (x.mappingStatus !== "verified" || !x.wedraftPlayerId) continue;
      const pd = chunk.find((d) => d.id === l.id);
      try {
        await promoteOne(uid, l.id, x.wedraftPlayerId, x.name, pd.data());
        n++;
      } catch (e) { console.error("Carry-over:", e); }
    }
  }
  return n;
}

// ── Community ────────────────────────────────────────────────────────────
// Everyone's evaluations of a We-Draft player, summed up the way his player
// page does (PlayerProfile.js): the community grade (only grades that
// count for his class — utils/gradeWindow.js), strengths / weaknesses as a
// share of reports (a term counts on the side it's picked more), NFL fits,
// how the grades spread, and the public written evaluations.
export function communitySummary(evals, eligible, isClean = () => true) {
  const grades = [];
  const spread = {};
  const sC = {};
  const wC = {};
  const fC = {};
  evals.forEach((e) => {
    if (e.grade && GRADE_SCALE[e.grade] && gradeCounts(e, eligible)) { grades.push(GRADE_SCALE[e.grade]); spread[e.grade] = (spread[e.grade] || 0) + 1; }
    (e.strengths || []).forEach((t) => { sC[t] = (sC[t] || 0) + 1; });
    (e.weaknesses || []).forEach((t) => { wC[t] = (wC[t] || 0) + 1; });
    if (e.nflFit) fC[e.nflFit] = (fC[e.nflFit] || 0) + 1;
  });
  const reports = evals.filter((e) => e.grade !== "Watchlist" || (e.strengths?.length || 0) + (e.weaknesses?.length || 0) > 0).length || 1;
  const avg = grades.length ? grades.reduce((a, b) => a + b, 0) / grades.length : null;
  return {
    count: evals.length,
    graded: grades.length,
    avg,
    label: avg == null ? "" : gradeLabel(avg),
    spread,
    strengths: Object.entries(sC).filter(([t, n]) => n >= (wC[t] ?? -Infinity)).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([term, n]) => ({ term, pct: (n / reports) * 100 })),
    weaknesses: Object.entries(wC).filter(([t, n]) => n > (sC[t] ?? -Infinity)).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([term, n]) => ({ term, pct: (n / reports) * 100 })),
    fits: Object.entries(fC).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([team, n]) => ({ team, n })),
    feed: evals.filter((e) => e.visibility === "public" && e.evaluation?.trim() && isClean(e.evaluation))
      .sort((a, b) => tsMs(b.updatedAt) - tsMs(a.updatedAt)),
  };
}

// His evaluations + the public writers' names → communitySummary + names.
export async function loadCommunity(playerId, eligible, isClean) {
  const snap = await getDocs(collection(db, "players", playerId, "evaluations"));
  const sum = communitySummary(snap.docs.map((d) => ({ id: d.id, ...d.data() })), eligible, isClean);
  sum.feed = sum.feed.map((e) => ({ ...e, uid: e.uid || e.id }));
  const uids = [...new Set(sum.feed.map((e) => e.uid).filter(Boolean))].slice(0, 40);
  const users = await Promise.all(uids.map((u) => getDoc(doc(db, "users", u)).catch(() => null)));
  const names = {};
  users.forEach((u, i) => { if (u?.exists()) names[uids[i]] = { name: u.data().username || "Anonymous Scout", verified: !!u.data().verified }; });
  sum.feed = sum.feed.map((e) => ({ ...e, username: names[e.uid]?.name || "Anonymous Scout", verified: names[e.uid]?.verified || false }))
    .sort((a, b) => (b.verified - a.verified) || tsMs(b.updatedAt) - tsMs(a.updatedAt));
  return sum;
}

// ── School looks ─────────────────────────────────────────────────────────
// A school's dark-background logo + color (schools, by name), cached.
const lookCache = new Map();
export function schoolLook(school) {
  if (!school) return Promise.resolve({ logo: "", color: "" });
  if (!lookCache.has(school)) {
    lookCache.set(school, getDocs(query(collection(db, "schools"), where("School", "==", school)))
      .then((s) => { const x = s.docs[0]?.data() || {}; return { logo: x.LogoDark || x.LogoBlack || x.Logo1 || "", color: x.Color1 || "" }; })
      .catch(() => ({ logo: "", color: "" })));
  }
  return lookCache.get(school);
}

// ── Lists ────────────────────────────────────────────────────────────────
// The user's own player lists: users/{uid}/scoutLists/{id}
//   { name, items: [key], players: { key: { First, Last, Position, School, cls } },
//     createdAt, updatedAt }
// players keeps enough to draw a row without loading every roster.
export const listPlayer = (p) => ({
  First: p.first || "", Last: p.last || "", Position: p.pos || "", School: p.school || "", cls: String(p.cls || ""),
});
export function toggleInList(list, key, p) {
  const has = list.items.includes(key);
  const players = { ...(list.players || {}) };
  if (has) delete players[key]; else players[key] = listPlayer(p);
  return { ...list, items: has ? list.items.filter((k) => k !== key) : [...list.items, key], players };
}
export function moveInList(list, from, to) {
  const items = [...list.items];
  const [k] = items.splice(from, 1);
  items.splice(Math.max(0, Math.min(to, items.length)), 0, k);
  return { ...list, items };
}
export async function loadLists(uid) {
  const snap = await getDocs(collection(db, "users", uid, "scoutLists"));
  return snap.docs.map((d) => ({ id: d.id, items: [], players: {}, ...d.data() }))
    .sort((a, b) => tsMs(b.updatedAt) - tsMs(a.updatedAt));
}
export async function saveList(uid, list) {
  const ref = list.id ? doc(db, "users", uid, "scoutLists", list.id) : doc(collection(db, "users", uid, "scoutLists"));
  const data = { name: String(list.name || "Untitled list").slice(0, 80), items: list.items || [], players: list.players || {}, updatedAt: serverTimestamp() };
  if (!list.id) data.createdAt = serverTimestamp();
  await setDoc(ref, data, { merge: true });
  return { ...list, ...data, id: ref.id, updatedAt: Date.now() };
}
export const deleteList = (uid, id) => deleteDoc(doc(db, "users", uid, "scoutLists", id));

// ── Edit any player's evaluation (Film Assistant) ───────────────────────
// PlayerProfile.js's word filter, for public text.
const BANNED = ["faggot", "nigger", "monkey", "nigga", "fuck"];
export const containsProfanity = (t) => !!t && BANNED.some((w) => String(t).toLowerCase().includes(w));
// row: a universe row (or { key, wd:false, cfbd, teamId, first, last, pos, school }).
// edit(current eval) → the new fields. → { p, prev, data } (p.key is his real
// key — a CFBD player already on We-Draft opens as the We-Draft player).
export async function editEvalFor(uid, row, edit) {
  const p = await loadPlayer(row);
  const prev = await loadEval(uid, p);
  const next = edit({ ...EMPTY_EVAL, ...(prev || {}) });
  const data = await saveEval(uid, p, next, prev);
  return { p, prev, data: { ...data, firstEvaluatedAt: prev?.firstEvaluatedAt || Date.now(), updatedAt: Date.now() } };
}
// Puts an evaluation back the way it was (prev null → removed). → the restored data | null
// A position's traits (traits/{pos} + Generic; DB/S fall back to CB) —
// the strengths / weaknesses the Film Assistant and Teams card offer.
const traitCache = new Map();
export function loadPositionTraits(pos) {
  if (!traitCache.has(pos)) {
    traitCache.set(pos, (async () => {
      const [own, gen] = await Promise.all([getDoc(doc(db, "traits", pos)), getDoc(doc(db, "traits", "Generic"))]).catch(() => [null, null]);
      let list = own?.exists() ? own.data().traits || [] : [];
      if (!list.length && ["DB", "S"].includes(pos)) { const cb = await getDoc(doc(db, "traits", "CB")).catch(() => null); list = cb?.exists() ? cb.data().traits || [] : []; }
      return [...list, ...(gen?.exists() && pos !== "K" && pos !== "P" ? gen.data().traits || [] : [])];
    })());
  }
  return traitCache.get(pos);
}
export async function restoreEval(uid, p, prev, current) {
  if (!prev) { await removeEval(uid, p); return null; }
  const data = await saveEval(uid, p, prev, current);
  return { ...data, updatedAt: Date.now() };
}
