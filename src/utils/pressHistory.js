// src/utils/pressHistory.js
//
// Draft-history facts for the writers' kits' player quotes (user,
// 2026-12-27: "Thad Murphy type stats only if they are of interest … focus
// on the position / team / school link"). The Draft Sim's Thad
// (draftSim/analysts.js thadFacts) reads the same books
// (draftSim/draftHistory.json: every pick since 2000); these are fewer,
// stricter, and worded for an article. Used by scripts/buildPressQuotes.mjs.
//
// historyFacts(books, him, earlier) → up to one fact about his school and
// one about the team, the more telling first: [{ k, text, w }], text the end
// of a sentence about him ("would be the first …").
//   him     { team, nick, pos, school, round, overall } — round and overall
//           only for a player in the mock; without them only the facts that
//           don't depend on where he's picked.
//   earlier the mock's picks before him, [{ team, pos, school, round }] —
//           one of them can already be "the first since".
const POS = {
  QB: "quarterback", RB: "running back", WR: "wide receiver", TE: "tight end", OL: "offensive lineman", DL: "defensive lineman",
  EDGE: "edge rusher", LB: "linebacker", DB: "defensive back", K: "kicker", P: "punter",
};
// Positions the draft books and ours can file the same player under. A "first
// since" is dropped when someone at one of these would break it.
const NEAR = { DL: ["EDGE"], EDGE: ["DL", "LB"], LB: ["EDGE"] };
// The same for "the highest": a safety can be filed as a linebacker too.
const NEAR_HIGH = { ...NEAR, LB: ["EDGE", "DB"], DB: ["LB"] };
const WORDS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
const ord = (n) => { if (WORDS[n]) return WORDS[n]; const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

const parsed = new WeakMap();
function rowsOf(books) {
  if (!parsed.has(books)) parsed.set(books, books.picks.map(([year, round, overall, t, pos, s, name]) => ({ year, round, overall, team: books.teams[t], pos, school: books.schools[s], name })));
  return parsed.get(books);
}
const lastOf = (rows) => rows.reduce((a, r) => (!a || r.year > a.year || (r.year === a.year && r.overall > a.overall) ? r : a), null);

export function historyFacts(books, him, earlier = [], year = 2027) {
  const { team, nick, pos, school, round, overall } = him;
  const word = POS[pos];
  if (!word || !school) return [];
  const all = rowsOf(books).filter((r) => r.year < year);
  const since = books.years[0];
  const near = NEAR[pos] || [];
  const mine = (r) => r.pos === pos;
  const orNear = (r) => mine(r) || near.includes(r.pos);
  // The rounds talked about together: the first, or Day 2.
  const inRound = round === 1 ? (r) => r.round === 1 : round <= 3 ? (r) => r.round === 2 || r.round === 3 : null;
  const roundText = round === 1 ? "in the first round" : "on Day 2 (rounds two and three)";
  const ago = (r) => year - r.year;
  const facts = { school: [], team: [], top: [] };
  const add = (group, k, w, text) => facts[group].push({ k, w, text });
  // "The first since": the last at his position, unless someone after him at
  // a near position, or earlier in this mock, already was.
  const drought = (rows, before) => {
    const last = lastOf(rows.filter(mine));
    const other = lastOf(rows.filter(orNear));
    return last && other === last && !before.some(orNear) ? last : null;
  };

  if (overall === 1) {
    const firsts = (books.firstOverall || []).filter((r) => r[0] < year && r[2] === pos).sort((a, b) => b[0] - a[0])[0];
    if (firsts && year - firsts[0] >= 3) add("top", "first-overall", 6, `would be the first ${word} drafted No. 1 overall since ${firsts[4]} in ${firsts[0]}`);
  }

  // His school at his position.
  const s = all.filter((r) => r.school === school);
  const sBefore = earlier.filter((r) => r.school === school);
  if (inRound) {
    const rows = s.filter(inRound);
    const last = drought(rows, sBefore.filter(inRound));
    if (last && ago(last) >= (round === 1 ? 5 : 6)) add("school", "school-round", 3 + Math.min(3, ago(last) / 5), `would be the first ${school} ${word} drafted ${roundText} since ${last.name} in ${last.year}`);
    const club = rows.filter(mine).sort((a, b) => b.year - a.year || b.overall - a.overall);
    // A count is only right when nobody could be filed at another position.
    if (round === 1 && club.length >= 3 && !rows.some((r) => near.includes(r.pos)) && !sBefore.filter(inRound).some(mine)) {
      add("school", "school-club", 3.4, `would be the ${ord(club.length + 1)} ${school} ${word} drafted in the first round since ${since}, following ${club[1].name} (${club[1].year}) and ${club[0].name} (${club[0].year}) most recently`);
    }
  }
  if (overall && overall <= 150) {
    const rows = s.filter(mine);
    const best = rows.reduce((a, r) => (!a || r.overall < a.overall ? r : a), null);
    // (Nobody filed at a near position went higher than the one named.)
    if (rows.length >= 3 && best.overall > overall && !s.some((r) => (NEAR_HIGH[pos] || []).includes(r.pos) && r.overall <= best.overall) && !sBefore.some(orNear)) {
      add("school", "school-highest", 4.5, `would be the highest-drafted ${school} ${word} since at least ${since}, ahead of ${best.name} (No. ${best.overall} in ${best.year})`);
    }
  }

  // The team: his school and position, his position early, his school at all.
  const t = all.filter((r) => r.team === team);
  const tBefore = earlier.filter((r) => r.team === team);
  const link = drought(t.filter((r) => r.school === school), tBefore.filter((r) => r.school === school));
  if (link && ago(link) >= 4) add("team", "team-school-pos", 4 + Math.min(1, ago(link) / 15), `would be the first ${school} ${word} the ${nick} have drafted since ${link.name} in ${link.year}`);
  if (inRound) {
    const last = drought(t.filter(inRound), tBefore.filter(inRound));
    if (last && ago(last) >= (round === 1 ? 4 : 6)) add("team", "team-round", 3 + Math.min(2.5, ago(last) / 5), `would be the first ${word} the ${nick} have drafted ${roundText} since ${last.name} in ${last.year}`);
  }
  const from = t.filter((r) => r.school === school);
  const lastFrom = lastOf(from);
  if (lastFrom && !(link && ago(link) >= 4) && !tBefore.some((r) => r.school === school)) {
    if (ago(lastFrom) >= 10) add("team", "team-school", 2.6, `would be the first ${school} player the ${nick} have drafted since ${POS[lastFrom.pos] || "long snapper"} ${lastFrom.name} in ${lastFrom.year}`);
    else if (from.length >= 7) add("team", "team-pipeline", 2.4, `would be the ${ord(from.length + 1)} ${school} player the ${nick} have drafted since ${since}`);
  }

  const best = (g) => facts[g].sort((a, b) => b.w - a.w)[0];
  return [best("top"), best("team"), best("school")].filter(Boolean).sort((a, b) => b.w - a.w).slice(0, 2);
}
