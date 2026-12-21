// server/ai/weeklyContext.js
//
// Everything We-Draft.com knows about each Weekly Mock pick, gathered for
// the AI write-ups (user, 2026-12-18: "use all the information we have,
// we-draft rank / strengths weaknesses, sim stats, player stats etc"):
//   board rank and the league's sim numbers   compSnapshots/simIndex_{year}
//   community grade, strengths, weaknesses    compSnapshots/_grades
//   the team's fans in the Draft Sim          compSnapshots/simTeam_{year}_{TEAM}
//   season stats + national top-50 spots      compSnapshots/simGames (stats)
//   the team's needs                          nflTeamNeeds/{TEAM}
//   the team's target note, his generic one   nflTargets/{TEAM}, config/prospectBlurbs
// Never PFF (back office only). About 70 reads a run, once a week.

const TEAM_NAMES = {
  ARI: "Arizona Cardinals", ATL: "Atlanta Falcons", BAL: "Baltimore Ravens", BUF: "Buffalo Bills", CAR: "Carolina Panthers",
  CHI: "Chicago Bears", CIN: "Cincinnati Bengals", CLE: "Cleveland Browns", DAL: "Dallas Cowboys", DEN: "Denver Broncos",
  DET: "Detroit Lions", GB: "Green Bay Packers", HOU: "Houston Texans", IND: "Indianapolis Colts", JAX: "Jacksonville Jaguars",
  KC: "Kansas City Chiefs", LAC: "Los Angeles Chargers", LAR: "Los Angeles Rams", LV: "Las Vegas Raiders", MIA: "Miami Dolphins",
  MIN: "Minnesota Vikings", NE: "New England Patriots", NO: "New Orleans Saints", NYG: "New York Giants", NYJ: "New York Jets",
  PHI: "Philadelphia Eagles", PIT: "Pittsburgh Steelers", SEA: "Seattle Seahawks", SF: "San Francisco 49ers", TB: "Tampa Bay Buccaneers",
  TEN: "Tennessee Titans", WAS: "Washington Commanders",
};
// utils/gradeScale.js (1 = Early First … 10 = UDFA).
const GRADE_LABELS = ["Early First Round", "Middle First Round", "Late First Round", "Second Round", "Third Round", "Fourth Round", "Fifth Round", "Sixth Round", "Seventh Round", "UDFA"];
const gradeLabel = (avg) => (avg == null ? null : GRADE_LABELS[Math.round(avg) - 1] || null);
// The needs' names (engine NEED_KEY_NAMES and its roles), so the writer
// reads "Pass Rushing DL", not RUSHDL.
const NEED_NAMES = {
  QB: "Quarterback", RB: "Running Back", WR: "Wide Receiver", TE: "Tight End", OT: "Offensive Tackle", G: "Guard", C: "Center", IOL: "Interior O-Line",
  IDL: "Interior D-Line", EDGE: "Edge Rusher", LB: "Linebacker", CB: "Cornerback", S: "Safety",
  RB3: "3rd Down RB", SLOTWR: "Slot WR", BIGWR: "Big WR", DEEPWR: "Field Stretching WR", BLOCKTE: "Blocking TE", RUSHEDGE: "Pass Rushing EDGE",
  RUSHDL: "Pass Rushing DL", RUNDL: "Run Stopping DL", NOSE: "Nose Tackle", SUBLB: "Sub LB", SS: "Strong Safety", FS: "Free Safety", SLOTCB: "Slot Corner",
};
// Needs worth mentioning (engine NEED_LABELS, the urgent ones).
const URGENT = ["Upgrade Needed", "Expiring Contract", "Aging Talent", "Upgrade Wanted", "Depth Needed"];

// ── The draft so far: trades and earlier picks (user, 2026-12-18: "reference
// previous picks when necessary … if a team trades up it can bake that in
// and if trade back same way"). Built from the mock alone — no reads.
const ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th"];
const pickWord = (g, year) => (g.overall && String(g.year) === String(year)
  ? `No. ${g.overall}${g.original ? ` (${g.original}'s pick)` : ""}`
  : `${g.year} ${ORD[g.round] || `round ${g.round}`}-round pick${g.original ? ` (${g.original}'s)` : ""}`);
// Same family for "the 3rd corner off the board".
const POS_FAMILY = { OT: "OL", IOL: "OL", G: "OL", C: "OL", OG: "OL", DT: "DL", IDL: "DL", NT: "DL", DL: "DL", S: "S", FS: "S", SS: "S", ILB: "LB", OLB: "LB", LB: "LB" };
const family = (pos) => POS_FAMILY[pos] || pos;
// "tied for 10th", never "T-10" (user, 2026-12-21).
const ORDINAL_WORDS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
function ORDINAL(n) {
  if (ORDINAL_WORDS[n]) return ORDINAL_WORDS[n];
  const t = n % 100;
  const suf = t >= 11 && t <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
  return `${n}${suf}`;
}
// The needs a player at this position fills (nflTeamNeeds keys), so the
// writer only calls a pick a need when the team lists one (user, 2026-12-21).
const NEEDS_FOR = {
  QB: ["QB"], RB: ["RB", "RB3"], WR: ["WR", "SLOTWR", "BIGWR", "DEEPWR"], TE: ["TE", "BLOCKTE"],
  OL: ["OT", "G", "C", "IOL"], DL: ["IDL", "RUSHDL", "RUNDL", "NOSE"], EDGE: ["EDGE", "RUSHEDGE"],
  LB: ["LB", "SUBLB"], DB: ["CB", "SLOTCB", "S", "SS", "FS"], CB: ["CB", "SLOTCB"], S: ["S", "SS", "FS"],
};
// Community grade → the picks it covers (utils/gradeScale: Early First 1–10 …).
const GRADE_PICKS = { "Early First Round": [1, 10], "Middle First Round": [11, 21], "Late First Round": [22, 32], "Second Round": [33, 64], "Third Round": [65, 100] };

function draftSoFar(p, picks, trades, year) {
  const before = picks.filter((q) => q.pick < p.pick);
  const out = {};
  // Traded up into this pick, in the draft.
  const up = trades.find((t) => t.up === p.team && (t.upGot || []).some((g) => g.overall === p.pick && String(g.year) === String(year)));
  if (up) {
    out.tradedUp = {
      with: TEAM_NAMES[up.down] || up.down,
      gave: (up.downGot || []).map((g) => pickWord(g, year)),
      alsoGot: (up.upGot || []).filter((g) => g.overall !== p.pick).map((g) => pickWord(g, year)),
    };
  }
  // A pick this team got by trading back.
  const down = trades.find((t) => t.down === p.team && (t.downGot || []).some((g) => g.overall === p.pick && String(g.year) === String(year)));
  if (down) {
    out.fromTradeBack = {
      movedBackFrom: `No. ${down.at}`,
      with: TEAM_NAMES[down.up] || down.up,
      tookAtTheirOldSpot: (() => { const q = picks.find((x) => x.pick === down.at); return q ? `${q.player} (${q.pos})` : null; })(),
      alsoGot: (down.downGot || []).filter((g) => g.overall !== p.pick).map((g) => pickWord(g, year)),
    };
  }
  // The team's earlier picks in this mock.
  const mine = before.filter((q) => q.team === p.team).map((q) => `No. ${q.pick} ${q.player} (${q.pos})`);
  if (mine.length) out.teamEarlierPicks = mine.slice(-4);
  // A run at the position: how many went before him, and the last few.
  const same = before.filter((q) => family(q.pos) === family(p.pos));
  // Always given (user, 2026-12-21: a note counted "the third edge" with only
  // one before him) — the writer never counts for itself.
  out.positionOrder = `${ORDINAL(same.length + 1)} ${family(p.pos)} taken in this mock`;
  if (same.length) out.lastAtPosition = same.slice(-3).map((q) => `No. ${q.pick} ${q.player} to ${q.team}`);
  const recent = before.slice(-6).filter((q) => family(q.pos) === family(p.pos)).length;
  if (recent >= 2) out.positionRun = `${recent} of the previous 6 picks were ${p.pos}s`;
  return out;
}

// A Draft Sim fact worth a sentence, or null: this team's fans took him
// more than any other prospect.
function standout(p, fans, fan) {
  if (!fan || fan.n < 10) return null;
  const top = Object.entries(fans).sort((a, b) => b[1].n - a[1].n)[0];
  if (top && String(top[0]) === String(p.id)) return `${TEAM_NAMES[p.team] || p.team} fans took him more than any other prospect in the We-Draft.com Draft Sim`;
  return null;
}

// How the pick sits against his community grade, as a plain fact.
function gradeVs(pick, grade) {
  const r = GRADE_PICKS[grade];
  if (!grade) return "";
  if (!r) return `; his community grade is ${grade}`;
  const rel = pick < r[0] ? "ahead of" : pick > r[1] ? "after" : "inside";
  return `; his community grade is ${grade}, so No. ${pick} is ${rel} that range`;
}

// Reach or value, worked out here rather than by the model: the pick
// against where fans usually take him (else his board rank).
// Quarterbacks get paid up for (user, 2026-12-18: "drafting QBs above their
// range shouldn't read as a reach unless egregious") — a QB is a reach only
// when fans usually take him three times later and 15+ picks later.
function valueRead(pick, b, pos, grade) {
  const sim = b.n >= 5 && b.med;
  const ref = sim ? Math.round(b.med) : b.rank;
  if (!ref) return null;
  const range = sim ? (b.lo === b.hi ? `No. ${b.lo}` : `Nos. ${b.lo}-${b.hi}`) : null;
  const where = sim ? `fans usually take him around No. ${ref} (${range})` : `No. ${ref} on the We-Draft.com board`;
  const room = Math.max(3, Math.round(ref * 0.25));
  if (pick < ref - room) {
    if (pos === "QB" && !(pick * 3 <= ref && ref - pick >= 15)) return `QB premium — earlier than ${where}, but teams pay up for quarterbacks; don't call it a reach`;
    return `earlier than expected — ${where}, and he went No. ${pick}${gradeVs(pick, grade)}`;
  }
  if (pick > ref + room) return `value — ${where}, and he lasted to No. ${pick}`;
  // In range isn't news (user, 2026-12-21) — nothing to tempt a closer.
  return null;
}

const num = (v) => (v === "" || v == null ? null : Number(v));
function parseIndex(doc) {
  const out = {};
  String(doc?.rows || "").split("\n").filter(Boolean).forEach((line) => {
    const [id, name, pos, school, slug, rank, n, med, lo, hi] = line.split("|");
    out[id] = { name, pos, school, slug, rank: num(rank), n: num(n) || 0, med: num(med), lo: num(lo), hi: num(hi) };
  });
  return out;
}
function parseTable(s) {
  return Object.fromEntries(String(s || "").split(",").filter(Boolean).map((x) => {
    const [id, n, avg] = x.split(":");
    return [id, { n: Number(n) || 0, avg: Number(avg) || null }];
  }));
}
// A stat line, trimmed to what a writer would use: { group: { STAT: v } }, ≤ 6 numbers a group.
function statLines(lines = {}) {
  return Object.fromEntries(Object.entries(lines).map(([g, s]) => [g, Object.fromEntries(Object.entries(s || {}).filter(([, v]) => v != null && v !== "" && v !== 0).slice(0, 6))])
    .filter(([, s]) => Object.keys(s).length));
}

// db: Admin Firestore; year: the class; picks: the mock's pick lines
// (weeklyWriteups.js pickLines — slot, pick, round, team, via, id, player,
// pos, school, slug). → the same picks, each with { context }.
async function withContext(db, year, picks, trades = []) {
  const snaps = db.collection("compSnapshots");
  const teams = [...new Set(picks.map((p) => p.team).filter(Boolean))];
  const get = (ref) => ref.get().then((d) => (d.exists ? d.data() : null)).catch(() => null);
  const [index, grades, games, blurbs, teamDocs, needDocs, targetDocs] = await Promise.all([
    get(snaps.doc(`simIndex_${year}`)),
    get(snaps.doc("_grades")),
    get(snaps.doc("simGames")),
    get(db.collection("config").doc("prospectBlurbs")),
    Promise.all(teams.map((t) => get(snaps.doc(`simTeam_${year}_${t}`)))),
    Promise.all(teams.map((t) => get(db.collection("nflTeamNeeds").doc(t)))),
    Promise.all(teams.map((t) => get(db.collection("nflTargets").doc(t)))),
  ]);
  const board = parseIndex(index);
  const byTeam = Object.fromEntries(teams.map((t, i) => [t, {
    fans: parseTable(teamDocs[i]?.table),
    needs: Object.entries(needDocs[i]?.needs || {})
      .map(([key, n]) => ({ key, need: NEED_NAMES[key] || key, labels: (n?.labels || []).filter((l) => URGENT.includes(l)), note: n?.note || "" }))
      .filter((n) => n.labels.length),
    notes: Object.fromEntries([...(targetDocs[i]?.featured || []), ...(targetDocs[i]?.list || [])].filter((e) => String(e.note || "").trim()).map((e) => [e.id, e.note.trim()])),
  }]));
  return picks.map(({ via, ...p }) => {
    const b = board[p.id] || {};
    const g = grades?.rows?.[p.id];
    const st = p.slug ? games?.stats?.[p.slug] : null;
    const t = byTeam[p.team] || { fans: {}, needs: [], notes: {} };
    const fan = t.fans[p.id];
    const fills = NEEDS_FOR[family(p.pos)] || NEEDS_FOR[p.pos] || [];
    const grade = g ? gradeLabel(g[0]) : null;
    return {
      ...p,
      teamName: TEAM_NAMES[p.team] || p.team,
      // A pick that changed hands BEFORE the draft (in-draft trades are draftSoFar.tradedUp / fromTradeBack).
      ...(via && !trades.some((t) => t.up === p.team && (t.upGot || []).some((g) => g.overall === p.pick)) ? { pickAcquiredBeforeDraftFrom: TEAM_NAMES[via] || via } : {}),
      context: {
        weDraftBoardRank: b.rank ?? null,
        communityGrade: grade,
        strengths: g?.[2] ? String(g[2]).split("|").filter(Boolean) : [],
        // One concern, the community's, optional (user, 2026-12-21: no negatives
        // but the community's, and not in every note).
        // Every third pick, so "the community flagged X, but…" isn't every note.
        communityConcern: g?.[3] && p.pick % 3 === 0 ? String(g[3]).split("|").filter(Boolean)[0] || "" : "",
        // The Sim only when it says something (the page shows its numbers).
        draftSimStandout: standout(p, t.fans, fan),
        // The team's listed needs he fills — empty means don't call him a need.
        // DB / DL / OL stay broad so the note never picks his spot for him.
        needsAtHisPosition: (() => {
          const hit = t.needs.filter((n) => fills.includes(n.key));
          if (!hit.length) return [];
          const broad = { DB: "the secondary", DL: "the defensive line", OL: "the offensive line" }[family(p.pos)];
          return broad ? [broad] : [...new Set(hit.map((n) => n.need))];
        })(),
        stats: st ? { season: games?.season || null, lines: statLines(st.lines),
        // Top-25 spots only — a 45th place reads as a knock.
        nationalRanks: (st.leaders || []).filter((l) => Number(l.rank) <= 25).slice(0, 4).map((l) => `${l.tied ? "tied for " : ""}${ORDINAL(Number(l.rank))} nationally in ${l.title}`) } : null,
        teamTargetNote: t.notes[p.id] || "",
        scoutingBlurb: String(blurbs?.blurbs?.[p.id]?.text || "").trim(),
        draftSoFar: draftSoFar(p, picks, trades || [], year),
        valueRead: valueRead(p.pick, b, p.pos, grade),
      },
    };
  });
}

module.exports = { withContext, TEAM_NAMES };
