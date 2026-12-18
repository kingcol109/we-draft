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
async function withContext(db, year, picks) {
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
      .map(([key, n]) => ({ need: NEED_NAMES[key] || key, labels: (n?.labels || []).filter((l) => URGENT.includes(l)), note: n?.note || "" }))
      .filter((n) => n.labels.length),
    notes: Object.fromEntries([...(targetDocs[i]?.featured || []), ...(targetDocs[i]?.list || [])].filter((e) => String(e.note || "").trim()).map((e) => [e.id, e.note.trim()])),
  }]));
  return picks.map((p) => {
    const b = board[p.id] || {};
    const g = grades?.rows?.[p.id];
    const st = p.slug ? games?.stats?.[p.slug] : null;
    const t = byTeam[p.team] || { fans: {}, needs: [], notes: {} };
    const fan = t.fans[p.id];
    return {
      ...p,
      teamName: TEAM_NAMES[p.team] || p.team,
      context: {
        weDraftBoardRank: b.rank ?? null,
        communityGrade: g ? { round: gradeLabel(g[0]), graders: g[1] || 0 } : null,
        strengths: g?.[2] ? String(g[2]).split("|").filter(Boolean) : [],
        weaknesses: g?.[3] ? String(g[3]).split("|").filter(Boolean) : [],
        draftSim: b.n >= 5 ? { fanPicksAllTeams: b.n, usualPick: b.med, usualRange: b.lo === b.hi ? `No. ${b.lo}` : `Nos. ${b.lo}-${b.hi}` } : null,
        teamFans: fan ? { timesTaken: fan.n, averagePick: fan.avg } : { timesTaken: 0 },
        teamNeeds: t.needs.slice(0, 5),
        stats: st ? { season: games?.season || null, lines: statLines(st.lines), nationalRanks: (st.leaders || []).slice(0, 4).map((l) => `${l.tied ? "T-" : ""}${l.rank} in ${l.title}`) } : null,
        teamTargetNote: t.notes[p.id] || "",
        scoutingBlurb: String(blurbs?.blurbs?.[p.id]?.text || "").trim(),
      },
    };
  });
}

module.exports = { withContext, TEAM_NAMES };
