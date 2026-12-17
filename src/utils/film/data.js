// src/utils/film/data.js
//
// The Film Manager's records (admin-only — firestore.rules filmGames /
// filmPlays). Metadata only; the video stays on the admin's disk.
//
//   filmGames/{gameId}  (gameId = library.gameIdOf(file))
//     { file, folder, season, offense, defense,
//       focus: [person], plays (count), updatedAt }
//   filmPlays/{auto}
//     { gameId, file, in, out (seconds in the game file), source: "cut" | "premiere",
//       playerIds: [key] (for "his plays" queries),
//       players: { [key]: tag }, createdAt, updatedAt }
//
// A person (anyone on the two CFBD rosters, or a We-Draft player):
//   { key, name, pos, team, wd (players doc id | null), cfbd (CFBD id | null) }
//   key: "wd_<id>" when he's a We-Draft player, else "cfbd_<id>".
// A tag (that person on that play):
//   { ...person, label: "" | LABELS, spot: { t, x, y } | null (where he is,
//     normalized to the frame, t in game seconds), note, wash: { keys:
//     [{ t, x, y, z }] } | null (the zoomed-in "washed" version — the
//     original stays the play itself), legacy: { project, sequence, scale,
//     animated, offFrame, mark } (imported from Premiere — the mark already
//     moved onto the full-size film, utils/film/legacy.js), taggedAt }
//   spot.kind "circle" | "arrow" and spot.size (a fraction of the film's height).
//   traits: [names] — his position's / the generic traits this play shows.
//   trim: { in, out } | null — HIS cut of the play (sooner / later for this
//     player); the play's own in / out are unchanged for everyone else.
//   wash is only ever a VERSION: the play itself (in / out, full frame) stays the source of truth.
import { addDoc, arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, FieldPath, getDoc, getDocs, increment, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "../../firebase";
import { cfbdIdsIn, relinkPlay } from "./relink";

// Labels only — for finding plays later (user, 2026-11-25).
export const LABELS = ["Great", "Good", "Okay", "Neutral", "Bad", "Very bad"];
export const LABEL_COLORS = { Great: "#0055a5", Good: "#2f86d6", Okay: "#5f6b7a", Neutral: "#8a97ab", Bad: "#e8731f", "Very bad": "#a52a1e" };

// The Draft Breakdowns play picker's groups (user, 2026-12-09):
//   1. Great / Good / Okay plays, one group per trait (a play goes under its
//      first trait), traits A–Z; inside, Great → Good → Okay. Those with no
//      trait: one "No trait" group after the trait groups.
//   2. Then by label — Neutral, Bad (Very bad included), Untagged (no label)
//      — each ordered by trait A–Z, plays with no trait last.
// Plays keep their incoming order otherwise. plays: [{ label, traits }].
// → [{ key, title, kind: "trait" | "label", label?, plays }], empty groups left out.
export function groupPlaysForPicker(plays) {
  const GOOD = ["Great", "Good", "Okay"];
  const first = (p) => String((p.traits || [])[0] || "").trim();
  const byTrait = (a, b) => {
    const ta = first(a), tb = first(b);
    if (!ta !== !tb) return ta ? -1 : 1; // no trait last
    return ta.localeCompare(tb, undefined, { sensitivity: "base" });
  };
  const keep = (list, cmp) => list.map((p, i) => [p, i]).sort((x, y) => cmp(x[0], y[0]) || x[1] - y[1]).map(([p]) => p);
  const out = [];
  const good = plays.filter((p) => GOOD.includes(p.label));
  const traits = [...new Set(good.map(first).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  const byLabel = (a, b) => GOOD.indexOf(a.label) - GOOD.indexOf(b.label);
  traits.forEach((t) => out.push({ key: `trait:${t}`, title: t, kind: "trait", plays: keep(good.filter((p) => first(p) === t), byLabel) }));
  const noTrait = good.filter((p) => !first(p));
  if (noTrait.length) out.push({ key: "trait:", title: "No trait", kind: "trait", plays: keep(noTrait, byLabel) });
  [["Neutral", (p) => p.label === "Neutral"], ["Bad", (p) => p.label === "Bad" || p.label === "Very bad"], ["Untagged", (p) => !p.label || !LABELS.includes(p.label)]].forEach(([title, test]) => {
    const list = plays.filter(test);
    if (list.length) out.push({ key: `label:${title}`, title, kind: "label", label: title === "Untagged" ? "" : title, plays: keep(list, byTrait) });
  });
  return out;
}

const GAMES = collection(db, "filmGames");
const PLAYS = collection(db, "filmPlays");

export const personKey = (p) => (p.wd ? `wd_${p.wd}` : `cfbd_${p.cfbd}`);
export const person = (p) => ({ key: personKey(p), name: p.name || "", pos: p.pos || "", team: p.team || "", wd: p.wd || null, cfbd: p.cfbd || null });

// ── Games ──
export async function listGames() {
  const snap = await getDocs(GAMES);
  return snap.docs.filter((d) => !d.id.startsWith("_")).map((d) => ({ id: d.id, ...d.data() }));
}

// ── Everyone with film: filmGames/_players { players: { [key]: person } } —
// so the Players search finds anyone tagged (a CFBD-only player, a class
// outside the site's search list), not just the board's 2027–29 classes. ──
const INDEX = doc(GAMES, "_players");
let indexRead = null;
const readIndex = () => {
  indexRead = indexRead || getDoc(INDEX).then((d) => (d.exists() ? d.data() : {})).catch(() => ({}));
  return indexRead.finally(() => setTimeout(() => { indexRead = null; }, 2000));
};
export async function filmPeople() {
  const d = await readIndex();
  const moved = d.aliases || {};
  return Object.values(d.players || {}).filter((p) => !moved[p.key]);
}
// Old keys → the We-Draft key they moved to ({ "cfbd_123": "wd_abc" }) — so a
// pick saved in this browser under an old key isn't a second person.
export const filmAliases = () => readIndex().then((d) => d.aliases || {});
export const indexPeople = (people) => (people.length
  ? setDoc(INDEX, { players: Object.fromEntries(people.map((p) => [personKey(p), person(p)])) }, { merge: true }).catch(() => {})
  : Promise.resolve());
export const saveGame = (id, patch) => setDoc(doc(GAMES, id), { ...patch, updatedAt: serverTimestamp() }, { merge: true });
// New games from a scan, written in batches (existing ones are left alone).
export async function addGames(games) {
  for (let i = 0; i < games.length; i += 400) {
    const b = writeBatch(db);
    games.slice(i, i + 400).forEach((g) => b.set(doc(GAMES, g.id), { ...g, plays: 0, focus: [], updatedAt: serverTimestamp() }, { merge: true }));
    await b.commit(); // eslint-disable-line no-await-in-loop
  }
}

// ── One key a man (user, 2026-12-13) ──
// Tagged before he was on We-Draft.com → "cfbd_<id>"; linked since (by the CFB
// Universe add or a sync's name match) → his tags belong under "wd_<id>".
// Every read of plays heals: an old key whose CFBD row is now linked is moved
// onto the We-Draft key (utils/film/relink.js), in Firestore too, so he's one
// person everywhere — Film Manager, studios, Progress — however he got linked.
const linkCache = {}; // cfbd id → Promise<wd id | null>
const linkedWd = (cfbdId) => {
  if (!(cfbdId in linkCache)) {
    linkCache[cfbdId] = getDoc(doc(db, "cfbdPlayers", String(cfbdId))).then((s) => (s.exists() && s.data().wedraftPlayerId) || null).catch(() => null);
  }
  return linkCache[cfbdId];
};
// Old key → new in the people index and the games' focus lists.
async function relinkIndex(moves, gameIds) {
  if (!moves.length) return;
  const people = Object.fromEntries(moves.map((m) => [m.from, deleteField()]));
  moves.forEach((m) => { people[m.to.key] = person(m.to); });
  await setDoc(INDEX, { players: people, aliases: Object.fromEntries(moves.map((m) => [m.from, m.to.key])) }, { merge: true }).catch(() => {});
  const from = new Map(moves.map((m) => [m.from, m.to]));
  const games = await gamesByIds(gameIds);
  await Promise.all(games.filter((g) => (g.focus || []).some((p) => from.has(p.key))).map((g) => {
    const seen = new Set();
    const focus = g.focus.map((p) => (from.has(p.key) ? person(from.get(p.key)) : p)).filter((p) => (seen.has(p.key) ? false : seen.add(p.key)));
    return updateDoc(doc(GAMES, g.id), { focus }).catch(() => {});
  }));
}
// Plays → the same plays with any now-linked old keys moved (and saved).
export async function healPlays(plays) {
  const ids = cfbdIdsIn(plays);
  if (!ids.length) return plays;
  const wd = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await linkedWd(id)])));
  if (!Object.values(wd).some(Boolean)) return plays;
  const moves = new Map();
  const out = await Promise.all(plays.map(async (p) => {
    let cur = p;
    Object.keys(p.players || {}).concat(p.playerIds || []).filter((k) => k.startsWith("cfbd_") && wd[k.slice(5)]).forEach((k) => {
      const old = cur.players?.[k] || {};
      const to = { key: `wd_${wd[k.slice(5)]}`, wd: wd[k.slice(5)], cfbd: k.slice(5), name: old.name || "", pos: old.pos || "", team: old.team || "" };
      const next = relinkPlay(cur, k, to);
      if (next) { cur = { ...cur, ...next }; moves.set(k, to); }
    });
    if (cur === p) return p;
    await updateDoc(doc(PLAYS, p.id), { players: cur.players, playerIds: cur.playerIds, updatedAt: serverTimestamp() }).catch(() => {});
    return cur;
  }));
  await relinkIndex([...moves].map(([from, to]) => ({ from, to })), out.filter((p, i) => p !== plays[i]).map((p) => p.gameId));
  return out;
}
// Right when he's linked (components/CfbUniverseSearch.js): his old film moves over.
export async function relinkFilmPerson(cfbdId, wdId) {
  if (!cfbdId || !wdId) return 0;
  linkCache[cfbdId] = Promise.resolve(wdId);
  const snap = await getDocs(query(PLAYS, where("playerIds", "array-contains", `cfbd_${cfbdId}`)));
  const plays = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (!plays.length) {
    // No plays, maybe still in the index / a focus list.
    await setDoc(INDEX, { players: { [`cfbd_${cfbdId}`]: deleteField() }, aliases: { [`cfbd_${cfbdId}`]: `wd_${wdId}` } }, { merge: true }).catch(() => {});
    return 0;
  }
  await healPlays(plays);
  return plays.length;
}

// ── Plays ──
const withId = (d) => ({ id: d.id, ...d.data() });
export async function playsForGame(gameId) {
  const snap = await getDocs(query(PLAYS, where("gameId", "==", gameId)));
  return (await healPlays(snap.docs.map(withId))).sort((a, b) => a.in - b.in);
}
// Some games by id (a player's plays' games — a few reads, not the whole library).
export async function gamesByIds(ids) {
  const docs = await Promise.all([...new Set(ids)].map((id) => getDoc(doc(GAMES, id)).catch(() => null)));
  return docs.filter((d) => d?.exists()).map((d) => ({ id: d.id, ...d.data() }));
}
export async function playsForGames(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 30) {
    const snap = await getDocs(query(PLAYS, where("gameId", "in", ids.slice(i, i + 30)))); // eslint-disable-line no-await-in-loop
    out.push(...snap.docs.map(withId));
  }
  return healPlays(out);
}
// Every play (the Progress tab's totals — one read a play).
export async function allPlays() {
  const snap = await getDocs(PLAYS);
  return healPlays(snap.docs.map(withId));
}
// His plays. A We-Draft player's also takes in any still under his CFBD key
// (tagged before he was added) and moves them over.
export async function playsForPlayer(key) {
  // An old key (a recent pick saved in this browser) for a man linked since → his We-Draft key.
  if (key.startsWith("cfbd_")) { const wd = await linkedWd(key.slice(5)); if (wd) key = `wd_${wd}`; }
  const snap = await getDocs(query(PLAYS, where("playerIds", "array-contains", key)));
  let plays = snap.docs.map(withId);
  if (key.startsWith("wd_")) {
    const links = await getDocs(query(collection(db, "cfbdPlayers"), where("wedraftPlayerId", "==", key.slice(3)))).catch(() => null);
    for (const c of links?.docs || []) {
      linkCache[c.id] = Promise.resolve(key.slice(3));
      const old = await getDocs(query(PLAYS, where("playerIds", "array-contains", `cfbd_${c.id}`))); // eslint-disable-line no-await-in-loop
      const have = new Set(plays.map((p) => p.id));
      plays = plays.concat(old.docs.map(withId).filter((p) => !have.has(p.id)));
    }
  }
  return (await healPlays(plays)).sort((a, b) => String(a.gameId).localeCompare(String(b.gameId)) || a.in - b.in);
}
export async function getPlay(id) {
  const d = await getDoc(doc(PLAYS, id));
  return d.exists() ? withId(d) : null;
}

const tagOf = (p, extra = {}) => ({ ...person(p), label: "", spot: null, note: "", wash: null, ...extra, taggedAt: Date.now() });

// Cut a play (it's "hot" in the UI): its game, its in/out, anyone tagged right away.
export async function cutPlay(game, inPt, outPt, people = []) {
  const players = Object.fromEntries(people.map((p) => [personKey(p), tagOf(p)]));
  const ref = await addDoc(PLAYS, {
    gameId: game.id, file: game.file, in: inPt, out: outPt, source: "cut",
    playerIds: Object.keys(players), players, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(GAMES, game.id), { plays: increment(1) }).catch(() => {});
  await indexPeople(people);
  return { id: ref.id, gameId: game.id, file: game.file, in: inPt, out: outPt, source: "cut", playerIds: Object.keys(players), players };
}
// A play imported from a legacy Premiere project: tagged to its player, with the mark's spot.
export async function importPlay(game, inPt, outPt, p, extra) {
  const key = personKey(p);
  await addDoc(PLAYS, {
    gameId: game.id, file: game.file, in: inPt, out: outPt, source: "premiere",
    playerIds: [key], players: { [key]: tagOf(p, extra) }, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(GAMES, game.id), { plays: increment(1) }).catch(() => {});
  await indexPeople([p]);
}
export async function deletePlay(play) {
  await deleteDoc(doc(PLAYS, play.id));
  await updateDoc(doc(GAMES, play.gameId), { plays: increment(-1) }).catch(() => {});
}
export const updatePlay = (id, patch) => updateDoc(doc(PLAYS, id), { ...patch, updatedAt: serverTimestamp() });

// Tag / untag someone on a play.
export async function tagPlayer(play, p, extra = {}) {
  const key = personKey(p);
  const tag = tagOf(p, extra);
  await updateDoc(doc(PLAYS, play.id), new FieldPath("players", key), tag, "playerIds", arrayUnion(key), "updatedAt", serverTimestamp());
  await indexPeople([p]);
  return tag;
}
export async function untagPlayer(play, key) {
  await updateDoc(doc(PLAYS, play.id), new FieldPath("players", key), deleteField(), "playerIds", arrayRemove(key), "updatedAt", serverTimestamp());
}
// Change a tag's fields (label, spot, note, wash).
// A wash is only a wash once it's zoomed in (user, 2026-11-29): at 1× the
// frame can't move, so keyframes that never leave 1× change nothing — the
// play isn't washed. A wash is started by a scroll (zoom); panning works only
// once zoomed. → the wash to save: { keys } or null.
export const WASH_MIN_Z = 1.001;
export const isRealWash = (keys) => (keys || []).some((k) => (Number(k?.z) || 1) > WASH_MIN_Z);
export const cleanWash = (wash) => (wash && isRealWash(wash.keys) ? wash : null);

export async function editTag(play, key, patch) {
  // Never save a wash that changes nothing.
  if (patch && "wash" in patch) patch = { ...patch, wash: cleanWash(patch.wash) };
  const args = [];
  Object.entries(patch).forEach(([k, v]) => { args.push(new FieldPath("players", key, k), v === undefined ? deleteField() : v); });
  await updateDoc(doc(PLAYS, play.id), ...args, "updatedAt", serverTimestamp());
}

// ── Traits (user, 2026-11-25): a play can carry any of the player's position
// traits and the generic ones (traits/{position}, traits/Generic — the lists
// the evaluations use). Just traits on the play: not marked strength / weakness.
// CFBD positions → the trait list's position. ──
const TRAIT_POS = { CB: "DB", S: "DB", FS: "DB", SS: "DB", NB: "DB", SAF: "DB", OT: "OL", OG: "OL", C: "OL", G: "OL", T: "OL", IOL: "OL", DT: "DL", NT: "DL", DE: "EDGE", OLB: "LB", ILB: "LB", MLB: "LB", PK: "K", FB: "RB" };
export const traitPos = (pos) => { const p = String(pos || "").toUpperCase().trim(); return TRAIT_POS[p] || p; };
const traitCache = {};
export function traitsFor(pos) {
  const key = traitPos(pos);
  if (!traitCache[key]) {
    const read = (id) => getDoc(doc(db, "traits", id)).then((d) => (d.exists() ? d.data().traits || [] : [])).catch(() => []);
    traitCache[key] = Promise.all([key ? read(key) : [], read("Generic")]).then(([position, generic]) => ({ position, generic: generic.filter((g) => !position.includes(g)) }));
  }
  return traitCache[key];
}

// ── Which side of the ball a position plays (user, 2026-11-26) ──
// Each film is one team's offense, so voice / roster lists only need that
// team's offense and the other team's defense — no two #50s. Specialists ride
// with the offense; ATH and unknown positions stay on both sides.
const OFF_POS = /^(QB|RB|HB|TB|FB|WR|TE|OL|OT|OG|G|T|C|IOL|K|PK|P|LS)$/;
const DEF_POS = /^(DL|DT|DE|NT|EDGE|LB|ILB|OLB|MLB|WLB|SLB|CB|S|FS|SS|DB|NB|STAR)$/;
export function sideOf(pos) {
  const x = String(pos || "").toUpperCase().trim();
  return OFF_POS.test(x) ? "offense" : DEF_POS.test(x) ? "defense" : null;
}
// ── His team and the opponent in one game (user, 2026-12-16) ──
// A transfer's old film (Jordan Seaton 2025 at Colorado) must name the team he
// played that day, not who he plays for now. His team in the game: his current
// team if it played, else the team on his tag, else his side of the ball (each
// film is one team's offense). → { mine, opp } (names as filed, "" unknown).
const tk = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "");
export function sidesInGame(g, who, tag) {
  const sides = [g?.home, g?.away, g?.offense, g?.defense].filter(Boolean);
  const other = (t) => { const k = tk(t); return [g?.home && g?.away ? (tk(g.home) === k ? g.away : tk(g.away) === k ? g.home : "") : "", tk(g?.offense) === k ? g?.defense : tk(g?.defense) === k ? g?.offense : ""].find(Boolean) || ""; };
  for (const t of [who?.team, tag?.team]) if (t && sides.some((x) => tk(x) === tk(t))) return { mine: sides.find((x) => tk(x) === tk(t)), opp: other(t) };
  const side = sideOf(tag?.pos || who?.pos);
  const mine = side === "offense" ? g?.offense : side === "defense" ? g?.defense : "";
  return mine ? { mine, opp: other(mine) } : { mine: "", opp: "" };
}

/** A roster cut to one side of the ball (unknown / ATH kept). */
export const forSide = (list, side) => (list || []).filter((p) => { const s0 = sideOf(p.pos); return !s0 || s0 === side; });

// ── Rosters (CFBD) ──
// A team's roster from cfbdPlayers (team = CFBD's school name). Cached per team.
const rosterCache = {};
export function roster(team) {
  const t = String(team || "").trim();
  if (!t) return Promise.resolve([]);
  if (!rosterCache[t]) {
    rosterCache[t] = getDocs(query(collection(db, "cfbdPlayers"), where("team", "==", t))).then((snap) => snap.docs.map((d) => {
      const x = d.data();
      return { ...person({ name: x.name || `${x.firstName || ""} ${x.lastName || ""}`.trim(), pos: x.position || "", team: x.team || t, wd: x.wedraftPlayerId || null, cfbd: d.id }), jersey: x.jersey ?? null, season: x.rosterSeason || x.lastSeason || null };
    }).sort((a, b) => (a.jersey ?? 999) - (b.jersey ?? 999))).catch(() => []);
  }
  return rosterCache[t];
}
