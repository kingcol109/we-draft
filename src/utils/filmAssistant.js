// src/utils/filmAssistant.js — the Scouting Terminal's Film Assistant
// (components/terminal/FilmAssistant.jsx): a game's two rosters by number
// while the user watches its film somewhere else, voice commands that save
// game notes / change evaluations / pull stats up as graphics, and the
// end-of-game review.
//
// Data (all read in the browser, nothing written but the user's own evals):
//   ESPN team schedule   site.api.espn.com/…/teams/{id}/schedule?season=Y
//                        (ESPN team id == CFBD team id == schools.CFBDTeamId)
//   ESPN game summary    site.api.espn.com/…/summary?event={id} — the box
//                        score with each player's jersey (ESPN event id ==
//                        CFBD game id, so notes land on the same game as the
//                        Game Notes tab)
//   cfbRosters/{teamId}  the full rosters (numbers, positions, season stats)
//
// parseCommand turns one spoken phrase into one action (pure, tested).
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { nameScore, norm } from "./film/voice";
import { GAME_NOTE_TAGS, GRADE_OPTIONS, wdPosition } from "./scoutTerminal";

const SITE = "https://site.api.espn.com/apis/site/v2/sports/football/college-football";
const cache = new Map();
const getJson = (url) => {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return cache.get(url);
};
const logoOf = (team) => {
  const logos = team?.logos || [];
  return (logos.find((l) => (l.rel || []).includes("dark")) || logos[0])?.href || team?.logo || "";
};

// ── Games ─────────────────────────────────────────────────────────────────
// A team's games in a season → [{ id, dateMs, week, label, teams: [away, home], done }]
export function gamesFromSchedule(json) {
  return (json?.events || []).map((e) => {
    const comp = e.competitions?.[0] || {};
    const teams = (comp.competitors || []).map((c) => ({
      id: String(c.team?.id || c.id), name: c.team?.displayName || "", short: c.team?.shortDisplayName || c.team?.location || c.team?.displayName || "",
      abbr: c.team?.abbreviation || "", logo: logoOf(c.team), homeAway: c.homeAway, score: c.score?.displayValue ?? c.score ?? null,
      winner: !!c.winner, rank: c.curatedRank?.current && c.curatedRank.current < 99 ? c.curatedRank.current : null,
    })).sort((a, b) => (a.homeAway === "home") - (b.homeAway === "home"));
    return {
      id: String(e.id), dateMs: Date.parse(e.date) || 0, week: e.week?.number ?? null,
      season: e.season?.year ?? null, post: e.seasonType?.type === 3,
      label: e.week?.text || "", teams, done: !!comp.status?.type?.completed || teams.every((t) => t.score != null && t.score !== ""),
    };
  }).sort((a, b) => a.dateMs - b.dateMs);
}
export const loadTeamGames = (teamId, season) => getJson(`${SITE}/teams/${teamId}/schedule?season=${season}`).then(gamesFromSchedule);

// A game's box score → { teams: [{ id, name, abbr, logo, score, homeAway }], players: Map(athleteId → line) }
// line: { id, name, first, last, jersey, teamId, cats: { passing: { labels, stats } … } }
export function boxFromSummary(json) {
  const comp = json?.header?.competitions?.[0];
  const teams = (comp?.competitors || []).map((c) => ({
    id: String(c.team?.id || c.id), name: c.team?.displayName || "", short: c.team?.location || c.team?.displayName || "", abbr: c.team?.abbreviation || "",
    logo: logoOf(c.team), score: c.score ?? null, homeAway: c.homeAway, winner: !!c.winner,
  })).sort((a, b) => (a.homeAway === "home") - (b.homeAway === "home"));
  const players = new Map();
  (json?.boxscore?.players || []).forEach((t) => {
    const teamId = String(t.team?.id || "");
    (t.statistics || []).forEach((cat) => (cat.athletes || []).forEach((a) => {
      const id = String(a.athlete?.id || "");
      if (!id) return;
      const line = players.get(id) || {
        id, name: a.athlete.displayName || "", first: a.athlete.firstName || "", last: a.athlete.lastName || "",
        jersey: a.athlete.jersey ?? null, teamId, cats: {},
      };
      line.cats[cat.name] = { labels: cat.labels || [], stats: a.stats || [] };
      players.set(id, line);
    }));
  });
  return { teams, players };
}
export const loadGameBox = (eventId) => getJson(`${SITE}/summary?event=${eventId}`).then(boxFromSummary);

// The 2026 rosters, frozen (cfbRosterSeasons/2026_{teamId} —
// scripts/freezeCfbRosters.js), so the transfer portal never moves a player
// off the team he played for. cfbRosters (the live roster, re-synced weekly)
// only stands in while it's still the 2026 roster.
export const ROSTER_SEASON = 2026;
const rosterCache = new Map();
export function loadRoster(teamId) {
  if (!rosterCache.has(teamId)) {
    rosterCache.set(teamId, (async () => {
      const frozen = await getDoc(doc(db, "cfbRosterSeasons", `${ROSTER_SEASON}_${teamId}`)).catch(() => null);
      if (frozen?.exists()) return frozen.data();
      const live = await getDoc(doc(db, "cfbRosters", String(teamId))).catch(() => null);
      return live?.exists() && Number(live.data().season) === ROSTER_SEASON ? live.data() : null;
    })());
  }
  return rosterCache.get(teamId);
}

// The game's people: both rosters plus anyone in the box score who isn't on
// them, numbered (the box score's jersey wins — it's that game's).
// keyFor(row) → the terminal's player key.
// Only a 2026 game (ROSTER_SEASON) gets full rosters with numbers (user,
// 2026-12-05: there's no roster data before 2026). An earlier game is the
// players in its box score, no numbers — positions from the 2026 rosters
// when he's on one.
// → [{ key, cfbd, first, last, name, pos, jersey, teamId, team, slug, s }]
export function buildPeople(game, rosters, box, keyFor) {
  const out = [];
  const seen = new Set();
  const numbered = Number(game?.season) === ROSTER_SEASON;
  if (!numbered) {
    const rowById = new Map(Object.values(rosters || {}).flatMap((r) => (r?.players || []).map((x) => [String(x.id), x])));
    box?.players.forEach((line) => {
      const t = (game?.teams || []).find((x) => x.id === line.teamId);
      const row = rowById.get(line.id);
      out.push({
        key: keyFor({ ...(row || {}), id: line.id }), cfbd: line.id, first: line.first, last: line.last, name: line.name,
        pos: row ? wdPosition(row.pos) : "", jersey: null, teamId: line.teamId, team: t?.short || t?.name || "", slug: row?.slug || null, s: null, yr: null,
      });
    });
    return out;
  }
  (game?.teams || []).forEach((t) => {
    const r = rosters[t.id];
    (r?.players || []).forEach((row) => {
      const id = String(row.id);
      const line = box?.players.get(id);
      seen.add(id);
      out.push({
        key: keyFor({ ...row, id }), cfbd: id, first: row.first || "", last: row.last || "", name: `${row.first || ""} ${row.last || ""}`.trim(),
        pos: wdPosition(row.pos), jersey: line?.jersey ?? row.no ?? null, teamId: t.id, team: t.short || t.name, slug: row.slug || null, s: row.s || null, yr: row.yr ?? null,
      });
    });
  });
  box?.players.forEach((line) => {
    if (seen.has(line.id)) return;
    const t = (game?.teams || []).find((x) => x.id === line.teamId);
    out.push({
      key: keyFor({ id: line.id }), cfbd: line.id, first: line.first, last: line.last, name: line.name,
      pos: "", jersey: line.jersey, teamId: line.teamId, team: t?.short || t?.name || "", slug: null, s: null, yr: null,
    });
  });
  return out.map((p) => ({ ...p, jersey: p.jersey === "" || p.jersey == null ? null : String(p.jersey) }));
}

// His line in the game's box score, short: "14/22, 210 yds, 2 TD · 5 car, 31 yds".
export function boxLine(line) {
  if (!line) return "";
  const c = line.cats;
  const v = (cat, label) => { const x = c[cat]; if (!x) return ""; const i = x.labels.indexOf(label); return i >= 0 ? x.stats[i] : ""; };
  const n = (x) => Number(x) || 0;
  const bits = [];
  if (c.passing) bits.push(`${v("passing", "C/ATT")}, ${v("passing", "YDS")} yds${n(v("passing", "TD")) ? `, ${v("passing", "TD")} TD` : ""}${n(v("passing", "INT")) ? `, ${v("passing", "INT")} INT` : ""}`);
  if (c.rushing) bits.push(`${v("rushing", "CAR")} car, ${v("rushing", "YDS")} yds${n(v("rushing", "TD")) ? `, ${v("rushing", "TD")} TD` : ""}`);
  if (c.receiving) bits.push(`${v("receiving", "REC")} rec, ${v("receiving", "YDS")} yds${n(v("receiving", "TD")) ? `, ${v("receiving", "TD")} TD` : ""}`);
  if (c.defensive) {
    const d = [n(v("defensive", "TOT")) && `${v("defensive", "TOT")} tkl`, n(v("defensive", "TFL")) && `${v("defensive", "TFL")} TFL`, n(v("defensive", "SACKS")) && `${v("defensive", "SACKS")} sk`, n(v("defensive", "PD")) && `${v("defensive", "PD")} PD`, n(v("defensive", "QB HUR")) && `${v("defensive", "QB HUR")} hur`].filter(Boolean);
    if (d.length) bits.push(d.join(", "));
  }
  if (c.interceptions && n(v("interceptions", "INT"))) bits.push(`${v("interceptions", "INT")} INT`);
  return bits.join(" · ");
}

// ── Voice commands ────────────────────────────────────────────────────────
const GRADE_WORDS = [
  [/\b(?:early|top) (?:1st|first)\b/, "Early First Round"], [/\b(?:mid|middle) (?:1st|first)\b/, "Middle First Round"],
  [/\blate (?:1st|first)\b/, "Late First Round"], [/\b(?:1st|first)(?: round(?:er)?)?\b/, "Middle First Round"],
  [/\b(?:2nd|second)\b/, "Second Round"], [/\b(?:3rd|third)\b/, "Third Round"], [/\b(?:4th|fourth)\b/, "Fourth Round"],
  [/\b(?:5th|fifth)\b/, "Fifth Round"], [/\b(?:6th|sixth)\b/, "Sixth Round"], [/\b(?:7th|seventh)\b/, "Seventh Round"],
  [/\b(?:udfa|undrafted|free agent)\b/, "UDFA"], [/\bwatch ?list\b/, "Watchlist"],
];
export function gradeFromWords(text) {
  const t = norm(text);
  const hit = GRADE_WORDS.find(([re]) => re.test(t));
  return hit && GRADE_OPTIONS.includes(hit[1]) ? hit[1] : null;
}
const TAG_WORDS = Object.fromEntries(GAME_NOTE_TAGS.map((x) => [norm(x.key), x.key]));
const NUM_WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
// "number twenty three" → "number 23"
function numbersIn(words) {
  const out = [];
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (w in NUM_WORDS) {
      let n = NUM_WORDS[w];
      if (n >= 20 && NUM_WORDS[words[i + 1]] > 0 && NUM_WORDS[words[i + 1]] < 10) { n += NUM_WORDS[words[i + 1]]; i += 1; }
      out.push(String(n));
    } else out.push(w);
  }
  return out;
}

// Who a run of words names: a jersey ("number 12", "12", "12 georgia"), else
// the best name (featured players first). → { key, n (words used) } | null
export function findPerson(words, people, featuredKeys = []) {
  if (!words.length) return null;
  let i = 0;
  if (words[0] === "number" || words[0] === "no") i = 1;
  if (/^\d{1,2}$/.test(words[i] || "")) {
    const num = words[i];
    let cands = people.filter((p) => p.jersey === num);
    let used = i + 1;
    const teamWord = words[i + 1];
    if (cands.length > 1 && teamWord) {
      const byTeam = cands.filter((p) => norm(p.team).split(" ").includes(teamWord));
      if (byTeam.length) { cands = byTeam; used += 1; }
    }
    if (cands.length > 1) { const f = cands.filter((p) => featuredKeys.includes(p.key)); if (f.length === 1) cands = f; }
    return cands.length === 1 ? { key: cands[0].key, n: used } : cands.length ? { key: null, n: used, options: cands.map((p) => p.key) } : null;
  }
  const featured = people.filter((p) => featuredKeys.includes(p.key));
  let tie = null;
  const best = (group) => {
    let top = null;
    for (let n = Math.min(3, words.length); n >= 1; n -= 1) {
      const phrase = words.slice(0, n).join(" ");
      const scored = group.map((p) => ({ p, s: nameScore(phrase, p) })).sort((a, b) => b.s - a.s);
      const [a, b] = scored;
      if (a && a.s >= 0.8 && (!b || a.s - b.s >= 0.06 || a.s >= 0.99) && (!top || a.s > top.s + 0.001)) top = { key: a.p.key, n, s: a.s };
      // Two players the words fit as well (two Smiths): ask which.
      else if (a && a.s >= 0.8 && !tie) tie = { n, options: scored.filter((x) => a.s - x.s < 0.06).map((x) => x.p.key).slice(0, 6) };
    }
    if (top) tie = null;
    return top;
  };
  const hit = (featured.length && best(featured)) || best(people);
  return hit ? { key: hit.key, n: hit.n } : tie ? { key: null, n: tie.n, options: tie.options } : null;
}

const STAT_SCOPE = (t) => (/\bcareer\b/.test(t) ? "career" : /\b(?:season|year)\b/.test(t) ? "season" : "game");
const VERBS = {
  note: /^(?:note|notes|add note|add a note|write|log)$/,
  feature: /^(?:feature|pin|watch|star)$/,
  unfeature: /^(?:unfeature|unpin|unstar|drop)$/,
  grade: /^(?:grade|grades)$/,
  strength: /^(?:strength|strengths|plus)$/,
  weakness: /^(?:weakness|weaknesses|minus|concern)$/,
  open: /^(?:open|show|card|pull)$/,
};

/**
 * One phrase → one action.
 * people: buildPeople(); opts: { current (last player named), featured: [keys], traitsOf(key) → [trait] }
 * → { kind: "note" | "grade" | "strength" | "weakness" | "tag" | "feature" | "unfeature" | "stats" | "open" | "review" | "unknown",
 *     key, text?, grade?, trait?, tag?, scope?, options?, heard }
 */
export function parseCommand(text, people, opts = {}) {
  const featured = opts.featured || [];
  const heard = String(text || "").trim();
  const raw = norm(heard);
  let words = numbersIn(raw.split(" ").filter(Boolean));
  words = words.filter((w, i) => !(i === 0 && ["hey", "ok", "okay", "please", "and", "so"].includes(w)));
  const out = (o) => ({ heard, ...o });
  if (!words.length) return out({ kind: "unknown" });
  if (/^(?:review|end (?:of )?game|game over|wrap up)/.test(words.join(" "))) return out({ kind: "review" });

  // "<verb> <who> <rest>" or "<who> <verb> <rest>" or "<verb> <rest>" (current player).
  let verb = null;
  let rest = words;
  const verbAt = (w) => Object.keys(VERBS).find((k) => VERBS[k].test(w));
  // "how did X do", "X stats", "stats for X"
  const statsAsk = /\b(?:stats|stat line|numbers|how did|how's|hows|how is)\b/.test(raw);
  if (verbAt(rest[0])) { verb = verbAt(rest[0]); rest = rest.slice(1); }
  if (["for", "on", "to", "him", "his"].includes(rest[0])) rest = rest.slice(1);
  // A stats ask: everything but the name is the question ("career stats for X", "how did X do today").
  const STATS_WORDS = new Set(["how", "did", "do", "does", "is", "s", "what", "are", "show", "me", "pull", "up", "the", "stats", "stat", "line", "numbers", "for", "give", "his", "career", "season", "year", "game", "this", "today", "in", "on", "so", "far", "hows", "doing", "has", "he", "done"]);
  if (statsAsk && !verb) rest = rest.filter((w) => !STATS_WORDS.has(w));
  let who = findPerson(rest, people, featured);
  if (who) rest = rest.slice(who.n);
  if (!verb && verbAt(rest[0])) { verb = verbAt(rest[0]); rest = rest.slice(1); }
  if (["is", "as", "a", "an", "to", "he", "s", "was"].includes(rest[0])) rest = rest.slice(1);
  const key = who?.key || (who ? null : opts.current || (featured.length === 1 ? featured[0] : null));
  const base = { key, options: who?.options };
  const restText = rest.join(" ");

  if (statsAsk && (!verb || verb === "open")) return out({ ...base, kind: "stats", scope: STAT_SCOPE(raw) });
  if (verb === "feature" || verb === "unfeature") return out({ ...base, kind: verb });
  if (verb === "open") return out({ ...base, kind: "open" });
  if (verb === "note") {
    // Keep the original wording (capitals, punctuation) for the note itself.
    const said = heard.split(/\s+/);
    const keep = said.slice(Math.max(0, said.length - rest.length)).join(" ");
    return out({ ...base, kind: "note", text: keep });
  }
  if (verb === "grade" || (!verb && who && gradeFromWords(restText) && /\bround|udfa|undrafted|watch ?list\b/.test(restText))) {
    const grade = gradeFromWords(restText);
    return out({ ...base, kind: grade ? "grade" : "unknown", grade });
  }
  if (verb === "strength" || verb === "weakness") {
    const traits = key ? (opts.traitsOf?.(key) || []) : [];
    const scored = traits.map((t) => ({ t, s: nameScore(restText, { name: t }) })).sort((a, b) => b.s - a.s);
    const trait = scored[0] && scored[0].s >= 0.75 ? scored[0].t : null;
    return out({ ...base, kind: verb, trait, said: restText });
  }
  // "<who> great" — a game-note tag.
  const tag = TAG_WORDS[rest[0]] || TAG_WORDS[rest.slice(0, 2).join(" ")];
  if (tag && key) return out({ ...base, kind: "tag", tag, text: rest.slice(1).join(" ") ? heard.split(/\s+/).slice(-(rest.length - 1)).join(" ") : "" });
  // Just a name: his card.
  if (who && !rest.length) return out({ ...base, kind: "open" });
  // A name and words: a note on him.
  if (who && rest.length >= 2) {
    const said = heard.split(/\s+/);
    return out({ ...base, kind: "note", text: said.slice(Math.max(0, said.length - rest.length)).join(" ") });
  }
  return out({ ...base, kind: "unknown" });
}

// Appends a voice note to a game note's text (one line each, newest last).
export const appendNote = (note, text) => [String(note || "").trim(), String(text || "").trim()].filter(Boolean).join("\n");
