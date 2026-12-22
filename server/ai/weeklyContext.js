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
    out.mockTradeUp = {
      kind: "a simulated trade made during this mock — NOT a real NFL trade",
      with: TEAM_NAMES[up.down] || up.down,
      gave: (up.downGot || []).map((g) => pickWord(g, year)),
      alsoGot: (up.upGot || []).filter((g) => g.overall !== p.pick).map((g) => pickWord(g, year)),
    };
  }
  // A pick this team got by trading back.
  const down = trades.find((t) => t.down === p.team && (t.downGot || []).some((g) => g.overall === p.pick && String(g.year) === String(year)));
  if (down) {
    out.mockTradeBack = {
      kind: "a simulated trade made during this mock — NOT a real NFL trade",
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
  // Always given, so the writer never counts (it called the second QB "the
  // first" without it); cleanNote cuts a count that doesn't match.
  out.positionOrder = `${ORDINAL(same.length + 1)} ${family(p.pos)} taken in this mock`;
  return out;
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
  // In range isn't news — every note ended "right in line with
  // expectations" when it was passed (2026-12-22).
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
// Drop empty fields (null, "", [], {}) all the way down: a model handed
// "stats": null writes "stats aren't available" (user, 2026-12-22), so it
// only ever sees what's there.
function prune(v) {
  if (Array.isArray(v)) { const a = v.map(prune).filter((x) => x !== undefined); return a.length ? a : undefined; }
  if (v && typeof v === "object") {
    const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, prune(x)]).filter(([, x]) => x !== undefined));
    return Object.keys(o).length ? o : undefined;
  }
  return v === null || v === "" ? undefined : v;
}
// A stats block that's only its season says nothing — drop it too.
function pruned(pick) {
  const out = prune(pick);
  const st = out?.context?.stats;
  if (st && !st.lines && !st.nationalRanks) delete out.context.stats;
  return out;
}

// His awards and honors (the player page's Career Path): national awards
// by ESPN athlete id (his headshot's), all-conference / All-America honors
// by CFBD athlete or We-Draft id. → { [playerId]: ["2026 Heisman Trophy", …] }
// newest first, at most 4. Real facts only — the writer may name them.
async function accoladesFor(db, ids) {
  if (!ids.length) return {};
  const get = (ref) => ref.get().then((d) => (d.exists ? d.data() : null)).catch(() => null);
  const [awards, byCfbd, byPlayer, photos, links] = await Promise.all([
    get(db.collection("awards").doc("_byAthlete")),
    get(db.collection("honors").doc("_byCfbd")),
    get(db.collection("honors").doc("_byPlayer")),
    db.getAll(...ids.map((id) => db.collection("playerPhotos").doc(id))).catch(() => []),
    Promise.all(Array.from({ length: Math.ceil(ids.length / 30) }, (_, i) => ids.slice(i * 30, i * 30 + 30))
      .map((chunk) => db.collection("cfbdPlayers").where("wedraftPlayerId", "in", chunk).get().then((q) => q.docs).catch(() => []))),
  ]);
  const espn = Object.fromEntries(photos.filter((d) => d.exists).map((d) => [d.id, d.data()?.headshot?.espnId]).filter(([, e]) => e));
  const cfbd = {};
  links.flat().forEach((d) => { const x = d.data(); if (["suggested", "verified"].includes(x.mappingStatus)) (cfbd[x.wedraftPlayerId] ||= []).push(d.id); });
  return Object.fromEntries(ids.map((id) => {
    const seen = new Set();
    const rows = [
      ...((espn[id] && awards?.rows?.[String(espn[id])]) || []).map(([season, name]) => [Number(season), name]),
      ...(cfbd[id] || []).flatMap((c) => byCfbd?.rows?.[c] || []).map(([season, label]) => [Number(season), label]),
      ...(byPlayer?.rows?.[id] || []).map(([season, label]) => [Number(season), label]),
    ].filter(([season, text]) => { const k = `${season}|${text}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => b[0] - a[0]).slice(0, 4).map(([season, text]) => `${season} ${text}`);
    return [id, rows];
  }));
}

// Last week's mock, for "last week we had …" (user's rewrites, 2026-12-22):
// where this player went, and who this team took first.
function lastWeekFacts(p, lastPicks) {
  if (!lastPicks?.length) return null;
  const him = lastPicks.find((q) => q.id && q.id === p.id);
  const teamFirst = lastPicks.filter((q) => q.team === p.team && q.round === p.round)[0];
  const atThisPick = lastPicks.find((q) => q.pick === p.pick);
  return {
    thisPlayer: him ? `went No. ${him.pick} to the ${TEAM_NAMES[him.team] || him.team}` : "wasn't picked in last week's mock",
    ...(teamFirst ? { thisTeamTookInThisRound: `${teamFirst.player} (${teamFirst.pos}) at No. ${teamFirst.pick}` } : {}),
    ...(atThisPick ? { atThisPickNumber: `the ${TEAM_NAMES[atThisPick.team] || atThisPick.team} took ${atThisPick.player} (${atThisPick.pos})` } : {}),
  };
}

// The note's angle, picked here — gpt-4o-mini left alone opens every note
// the same way and skips the good hooks (user, 2026-12-22). One lead a pick:
// a trade made in this mock, a change from last week, where he went against
// expectations, a national award, or just what he does well.
const NATIONAL_AWARD = /(trophy|award|heisman|player of the year)/i;
// lastWeekOk: false once a recent pick already led with last week (about
// one pick in four at most) — and only a big move counts (5+ spots, or he
// wasn't in last week's mock).
function angleFor(p, ctx, lastWeekOk = true) {
  const lw = lastWeekOk ? ctx.lastWeek : null;
  const lastNo = Number((/^went No\. (\d+)/.exec(ctx.lastWeek?.thisPlayer || "") || [])[1]) || null;
  const bigMove = lastNo ? Math.abs(lastNo - p.pick) >= 5 : /wasn't picked/.test(ctx.lastWeek?.thisPlayer || "");
  if (ctx.draftSoFar?.mockTradeUp) return "the trade-up in this mock";
  if (ctx.draftSoFar?.mockTradeBack) return "the trade back in this mock";
  if (p.round === 1 && lw && bigMove) return `last week: he ${lw.thisPlayer}`;
  if (/^(earlier than expected|QB premium|value)/.test(ctx.valueRead || "")) return `where he went: ${ctx.valueRead.split(" — ")[0]}`;
  const award = (ctx.awardsAndHonors || []).find((a) => NATIONAL_AWARD.test(a));
  if (award) return `his award: ${award}`;
  if (ctx.teamTargetNote) return "our team target note on him";
  return "what he does well";
}

// lastPicks: last week's published mock of this class (pickLines shape), or [].
async function withContext(db, year, picks, trades = [], lastPicks = []) {
  const snaps = db.collection("compSnapshots");
  const teams = [...new Set(picks.map((p) => p.team).filter(Boolean))];
  const get = (ref) => ref.get().then((d) => (d.exists ? d.data() : null)).catch(() => null);
  const [accolades, index, grades, games, blurbs, teamDocs, needDocs, targetDocs] = await Promise.all([
    accoladesFor(db, [...new Set(picks.map((p) => p.id).filter(Boolean))]).catch(() => ({})),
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
  let sinceLastWeekAngle = 99;
  return picks.map(({ via, ...p }) => {
    const soFar = draftSoFar(p, picks, trades || [], year);
    const mockTrade = !!(soFar.mockTradeUp || soFar.mockTradeBack);
    const b = board[p.id] || {};
    const g = grades?.rows?.[p.id];
    const st = p.slug ? games?.stats?.[p.slug] : null;
    const t = byTeam[p.team] || { fans: {}, needs: [], notes: {} };
    const fills = NEEDS_FOR[family(p.pos)] || NEEDS_FOR[p.pos] || [];
    const grade = g ? gradeLabel(g[0]) : null;
    const built = pruned({
      ...p,
      teamName: TEAM_NAMES[p.team] || p.team,
      // Real vs. simulated trades, spelled out (user, 2026-12-22: a pick the
      // Jets got from the Colts before the draft was written up as "the Jets
      // traded up"). A pick that changed hands BEFORE the draft is a real
      // trade; draftSoFar.mockTradeUp / mockTradeBack are the sim's own.
      ...(via && !mockTrade ? {
        realTradeBeforeDraft: `The ${TEAM_NAMES[p.team] || p.team} own this pick because of a real NFL trade with the ${TEAM_NAMES[via] || via} made before the draft. It is NOT a move in this mock: they did not trade up, down or move for it.`,
      } : {}),
      ...(!mockTrade ? { tradeInThisMock: "none" } : {}),
      context: {
        weDraftBoardRank: b.rank ?? null,
        communityGrade: grade,
        strengths: g?.[2] ? String(g[2]).split("|").filter(Boolean) : [],
        // The community's weaknesses, every pick — the writer may give ONE a
        // fair "but" (user's rewrites: "a raw prospect but has the tools") and
        // must never praise him for one.
        communityWeaknesses: g?.[3] ? String(g[3]).split("|").filter(Boolean) : [],
        awardsAndHonors: accolades[p.id] || [],
        lastWeek: lastWeekFacts(p, lastPicks),
        teamPicksThisRoundInThisMock: picks.filter((q) => q.team === p.team && q.round === p.round).length,
        // The Sim only when it says something (the page shows its numbers).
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
        draftSoFar: soFar,
        valueRead: valueRead(p.pick, b, p.pos, grade),
      },
    });
    const c = built.context || (built.context = {});
    c.angle = angleFor(p, { ...c, draftSoFar: soFar }, sinceLastWeekAngle >= 3);
    sinceLastWeekAngle = c.angle.startsWith("last week") ? 0 : sinceLastWeekAngle + 1;
    // The writer only sees last week through the angle — left in, it leads
    // with it every time.
    if (!c.angle.startsWith("last week")) delete c.lastWeek;
    // One "but" on every other pick, named for the writer (examples: half
    // had one). The full list stays for the code check (never praised).
    const weak = c.communityWeaknesses || [];
    if (weak.length && p.pick % 2 === 0) c.oneWeaknessToMention = weak[0];
    return built;
  });
}

module.exports = { withContext, TEAM_NAMES };
