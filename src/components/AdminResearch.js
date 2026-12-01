// src/components/AdminResearch.js
//
// Admin → Research: NFL teams position group by position group, from PFF's
// depth charts (pffNflRosters/{abbr}, written weekly by
// scripts/syncPffNflRosters.js). PFF data is back office only — this panel
// is the only place it's shown, never the public site.
//
//   League  32 teams × position groups: each cell is the group's
//           snap-weighted PFF grade (colored on PFF's scale, with its rank
//           among the 32) and its snap-weighted age. Sort by any column;
//           click a cell to open that team at that group.
//   Team    one card per group — the group's grade, rank, age and how many
//           of its starters are 30+, then every player by snaps: alignment,
//           age, years in the league, grade + league rank at the position,
//           snap share and injury status.
//
//   Units   32 teams × PFF's team unit grades (offense, passing, rushing,
//           blocking, defense, pass rush, coverage…) with record, points and
//           EPA/play; click a team for its Team view.
//
// The Team view is a game-style screen (TeamBreakdown, 2026-11-30): one
// position room at a time with scouting progress — see the Team view
// section below. Its unit report (Offense / Defense: unit grades, team
// stats with PFF's league ranks) sits behind Team stats, and each player
// opens to his grading panel and standard stats (GROUP_STATS).
//
// Both views can also show specific grades (SUBS — pass block, run block,
// pass rush, coverage…): the League view's Grade picker re-colors and
// re-ranks the whole matrix on one of them (columns it doesn't apply to dim
// out), and every Team card shows the ones that matter for its group, for
// the group and for each player.
//
// Players who took snaps for a team this season but aren't on its depth
// chart now (injured, released, traded — off: true) show at the bottom of
// their group, muted and tagged, so snap shares add up; group grades, ages
// and starters describe the current depth chart only.
//
// "Snap-weighted" means each player counts in proportion to his snaps, so a
// starter moves the number and a backup who barely plays doesn't. Before
// anyone has snaps (preseason) the depth-chart starters count equally.
//
// Each Team card also carries the team's need label for the group (OL: OT
// and IOL, as the Draft Sim splits them) — the same labels as Admin → Mock
// Draft → Team Needs (nflTeamNeeds, saved through AdminTeamNeeds.jsx
// writeTeamNeeds the moment one's clicked), with Suggest Need working one
// out from these depth charts and the team's ESPN injury list
// (utils/teamNeedSuggestions.js — which goes by the player tags below
// where they're set). And its depth chart notes (Notes — utils/depthNotes.js):
// a note on the group and the traits it wants (kept with the team), and
// for each player a talent tag, a development tag, Strengths / Weaknesses
// (the college trait lists) and a note of his own (kept with the player,
// by his PFF id — they follow him to a new team), with his roles (engine
// ROLES — Slot WR, Nose Tackle…). Each role then gets a card of its own
// under the position groups (RoleCard): the team's players with that role
// — in an order of the admin's own (Set Order, like Set Starters; its
// first is the one who plays the role) — and the role's need label,
// Suggest Need and all. Set Starters slides
// players into the group's starting slots (the team's depth order — the
// cards' starters and the need suggestions go by it; Reset goes back to
// PFF's snaps).
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import { sanitizeUrl } from "./MarginAds";
import { LABEL_COLOR, byUrgency, applied, writeTeamNeeds } from "./AdminTeamNeeds";
import { NEED_LABELS, NEED_KEY_NAMES, ROLES, ROLE_BY_KEY, rolesForGroup, resolveNeeds, needWeight } from "../utils/draftSim/engine";
import { suggestNeeds, suggestionReason } from "../utils/teamNeedSuggestions";
import { fetchEspnRoster } from "../utils/nflRoster";
import {
  TALENT_TAGS, DEV_TAGS, MAX_TRAITS, talentTag, devTag, loadTeamNotes, loadPlayerTags, loadTraits, traitsFor,
  saveGroupNote, saveGroupWants, saveGroupOrder, saveRoleOrder, saveNeedOrder, savePlayerTags, cleanPlayerTags,
} from "../utils/depthNotes";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";

// Specific grades — same keys as scripts/syncPffNflRosters.js SUBS (each
// player's x: { [key]: [grade, snaps, rank, of] }, rank among NFL players at
// his PFF position).
const SUBS = {
  pass: { label: "Passing", short: "PASS" },
  run: { label: "Rushing", short: "RUSH" },
  route: { label: "Route Running", short: "ROUTE" },
  hands: { label: "Hands", short: "HANDS" },
  pblk: { label: "Pass Block", short: "PBLK" },
  rblk: { label: "Run Block", short: "RBLK" },
  prush: { label: "Pass Rush", short: "PRSH" },
  rdef: { label: "Run Defense", short: "RDEF" },
  cov: { label: "Coverage", short: "COV" },
  tkl: { label: "Tackling", short: "TKL" },
};
const LENSES = ["overall", ...Object.keys(SUBS)];

// starters: how many of the group's top players (by snaps) count as starters.
// subs: the specific grades that matter for the group, in display order.
const GROUPS = [
  { key: "QB", pos: ["QB"], unit: "o", starters: 1, subs: ["pass", "run"] },
  { key: "RB", pos: ["HB", "FB"], unit: "o", starters: 1, subs: ["run", "route", "pblk"] },
  { key: "WR", pos: ["WR"], unit: "o", starters: 3, subs: ["route", "hands", "rblk"] },
  { key: "TE", pos: ["TE"], unit: "o", starters: 1, subs: ["route", "rblk", "pblk"] },
  // slots: the starters by spot (user, 2026-11-30 — the OL by position).
  { key: "OL", pos: ["T", "G", "C"], unit: "o", starters: 5, subs: ["pblk", "rblk"], slots: ["LT", "LG", "C", "RG", "RT"] },
  { key: "IDL", pos: ["DI"], unit: "d", starters: 2, subs: ["prush", "rdef"] },
  { key: "EDGE", pos: ["ED"], unit: "d", starters: 2, subs: ["prush", "rdef"] },
  { key: "LB", pos: ["LB"], unit: "d", starters: 2, subs: ["rdef", "cov", "prush", "tkl"] },
  { key: "CB", pos: ["CB"], unit: "d", starters: 3, subs: ["cov", "rdef", "tkl"] },
  { key: "S", pos: ["S"], unit: "d", starters: 2, subs: ["cov", "rdef", "tkl"] },
];
const GROUP_OF_POS = Object.fromEntries(GROUPS.flatMap((g) => g.pos.map((p) => [p, g.key])));
// The Draft Sim's need keys (engine NEED_KEYS) for each group.
const NEED_KEYS_OF = { OL: ["OT", "G", "C"] };
const needKeysOf = (group) => NEED_KEYS_OF[group] || [group];

// Player stats — keys from scripts/syncPffNflRosters.js STATS: [label, format].
// Player rates arrive as 0–100.
const STAT_DEFS = {
  p_att: ["Att", "int"], p_cmp: ["Cmp%", "pct"], p_yds: ["Yds", "int"], p_ypa: ["Y/A", "d1"], p_td: ["TD", "int"],
  p_int: ["INT", "int"], p_btt: ["BTT%", "pct"], p_twp: ["TWP%", "pct"], p_acc: ["Acc%", "pct"], p_adot: ["aDOT", "d1"],
  p_ttt: ["TTT", "sec"], p_p2s: ["P2S%", "pct"], p_rtg: ["Rtg", "d1"],
  r_att: ["Att", "int"], r_yds: ["Yds", "int"], r_ypa: ["Y/C", "d1"], r_td: ["TD", "int"], r_yco: ["YCO/A", "d2"],
  r_mtf: ["MTF", "int"], r_elu: ["Elusive", "d1"], r_brk: ["Brkaway%", "pct"], r_fum: ["Fum", "int"],
  r_rec: ["Rec", "int"], r_ryds: ["Rec Yds", "int"], r_yprr: ["YPRR", "d2"],
  c_tgt: ["Tgt", "int"], c_rec: ["Rec", "int"], c_yds: ["Yds", "int"], c_td: ["TD", "int"], c_yprr: ["YPRR", "d2"],
  c_yac: ["YAC/R", "d1"], c_adot: ["aDOT", "d1"], c_drop: ["Drop%", "pct"], c_cc: ["Contest%", "pct"],
  c_slot: ["Slot%", "pct"], c_inl: ["Inline%", "pct"], c_tshare: ["Tgt Share", "pct"], c_rtg: ["Rtg When Tgt", "d1"],
  b_pr: ["Press Allowed", "int"], b_sk: ["Sacks Allowed", "int"], b_prr: ["Press Rate", "pct"],
  b_pbwr: ["PBWR", "pct"], b_pbe: ["PBE", "d1"], b_pen: ["Penalties", "int"],
  rb_zone: ["Zone RBLK", "d1"], rb_gap: ["Gap RBLK", "d1"],
  d_pr: ["Pressures", "int"], d_sk: ["Sacks", "int"], d_hit: ["Hits", "int"], d_hur: ["Hurries", "int"],
  d_prwr: ["PRWR", "pct"], d_prr: ["Press Rate", "pct"], d_dbl: ["Dbl Team%", "pct"],
  d_tkl: ["Tackles", "int"], d_stop: ["Stops", "int"], d_stp: ["Stop%", "pct"], d_mtr: ["Miss Tkl%", "pct"],
  v_tgt: ["Tgt", "int"], v_rec: ["Rec", "int"], v_cr: ["Catch%", "pct"], v_yds: ["Yds", "int"],
  v_ycs: ["Yds/Cov Snap", "d2"], v_td: ["TD", "int"], v_int: ["INT", "int"], v_pbu: ["PBU", "int"],
  v_fir: ["FINC%", "pct"], v_rtg: ["Rtg Allowed", "d1"],
};
// Each group's standard stat line, in display order.
const GROUP_STATS = {
  QB: ["p_yds", "p_ypa", "p_td", "p_int", "p_cmp", "p_acc", "p_btt", "p_twp", "p_adot", "p_ttt", "p_p2s", "p_rtg", "r_yds"],
  RB: ["r_att", "r_yds", "r_ypa", "r_td", "r_yco", "r_mtf", "r_elu", "r_brk", "r_fum", "r_rec", "r_ryds", "r_yprr", "b_pr"],
  WR: ["c_tgt", "c_rec", "c_yds", "c_td", "c_yprr", "c_yac", "c_adot", "c_drop", "c_cc", "c_slot", "c_tshare", "c_rtg"],
  TE: ["c_tgt", "c_rec", "c_yds", "c_td", "c_yprr", "c_yac", "c_drop", "c_inl", "c_slot", "b_pr", "b_sk"],
  OL: ["b_pr", "b_sk", "b_prr", "b_pbwr", "b_pbe", "b_pen", "rb_zone", "rb_gap"],
  IDL: ["d_pr", "d_sk", "d_hit", "d_hur", "d_prwr", "d_prr", "d_dbl", "d_stop", "d_stp", "d_mtr"],
  EDGE: ["d_pr", "d_sk", "d_hit", "d_hur", "d_prwr", "d_prr", "d_dbl", "d_stop", "d_stp", "d_mtr"],
  LB: ["d_tkl", "d_stop", "d_stp", "d_mtr", "v_tgt", "v_cr", "v_ycs", "v_rtg", "v_int", "v_pbu", "d_pr", "d_sk"],
  CB: ["v_tgt", "v_rec", "v_cr", "v_yds", "v_ycs", "v_td", "v_int", "v_pbu", "v_fir", "v_rtg", "d_tkl", "d_mtr", "d_stop"],
  S: ["v_tgt", "v_rec", "v_cr", "v_yds", "v_ycs", "v_td", "v_int", "v_pbu", "v_fir", "v_rtg", "d_tkl", "d_mtr", "d_stop"],
};

// Labels that need more context in one group's line (a QB's rushing yards
// sit next to his passing yards).
const STAT_LABEL_IN_GROUP = { QB: { r_yds: "Rush Yds" } };

// PFF team unit grades (unit.grades, from PFF's team overview): [label, side].
const UNIT_GRADES = {
  overall: ["Overall", ""], off: ["Offense", "o"], pass: ["Passing", "o"], run: ["Rushing", "o"],
  pblk: ["Pass Block", "o"], rblk: ["Run Block", "o"], route: ["Route Running", "o"],
  def: ["Defense", "d"], prush: ["Pass Rush", "d"], cov: ["Coverage", "d"], rdef: ["Run Defense", "d"],
  tkl: ["Tackling", "d"], st: ["Special Teams", "s"],
};
// Team stats (unit.stats[category][key] = [value, PFF league rank, 1 =
// best]): [category, key, label, format, tendency]. Tendencies are style,
// not quality, so their rank isn't colored. Team rates arrive as 0–1.
const TEAM_STAT_SECTIONS = {
  o: [
    ["Overall", "offense-overall-success", [
      ["epaPerPlay", "EPA/play", "d2"], ["successRate", "Success rate", "frac"], ["explosivePlayRate", "Explosive rate", "frac"],
      ["pointsPerDrive", "Points/drive", "d2"], ["thirdDownConversionRate", "3rd down", "frac"], ["redZoneConversionRate", "Red zone TD", "frac"],
      ["offensiveTurnovers", "Turnovers", "int"],
    ]],
    ["Passing", "offense-passing", [
      ["epaPerPassPlay", "EPA/pass", "d2"], ["yardsPerAttempt", "Y/A", "d1"], ["completionPercentage", "Comp %", "frac"],
      ["passerRating", "Passer rating", "d1"], ["explosivePassRate", "Explosive pass", "frac"], ["pressureRateAgainst", "Pressure allowed", "frac"],
      ["sackRateAgainst", "Sack rate allowed", "frac"], ["timeToThrow", "Time to throw", "sec"], ["adot", "aDOT", "d1"],
      ["passPlayPct", "Pass rate", "frac", true], ["playActionRate", "Play action", "frac", true], ["screenRate", "Screen rate", "frac", true],
    ]],
    ["Rushing", "offense-rushing", [
      ["epaPerRunPlay", "EPA/run", "d2"], ["rushSuccessRate", "Rush success", "frac"], ["designedYardsPerCarry", "Y/C (designed)", "d1"],
      ["yardsBeforeContactPerCarry", "YBC/carry", "d2"], ["yardsAfterContactPerCarry", "YAC/carry", "d2"], ["explosiveRunRate", "Explosive run", "frac"],
      ["runStuffRate", "Stuff rate", "frac"], ["zoneRunPct", "Zone runs", "frac", true], ["gapRunPct", "Gap runs", "frac", true],
    ]],
  ],
  d: [
    ["Overall", "defense-overall-success", [
      ["epaPerPlayAllowed", "EPA/play", "d2"], ["successRateAllowed", "Success rate", "frac"], ["explosivePlayRateAllowed", "Explosive rate", "frac"],
      ["pointsPerDriveAllowed", "Points/drive", "d2"], ["thirdDownConversionRateAllowed", "3rd down", "frac"], ["redZoneConversionRateAllowed", "Red zone TD", "frac"],
      ["defensiveTurnovers", "Takeaways", "int"], ["missedTackleRate", "Missed tackle %", "frac"],
    ]],
    ["Pass defense", "defense-passing", [
      ["epaPerPassPlayAllowed", "EPA/pass", "d2"], ["yardsPerAttemptAllowed", "Y/A", "d1"], ["completionPercentageAllowed", "Comp %", "frac"],
      ["passerRatingAllowed", "Passer rating", "d1"], ["pressureRate", "Pressure rate", "frac"], ["sackRate", "Sack rate", "frac"],
      ["sacks", "Sacks", "int"], ["interceptions", "INT", "int"],
      ["blitzRate", "Blitz rate", "frac", true], ["manCoveragePct", "Man coverage", "frac", true], ["zoneCoveragePct", "Zone coverage", "frac", true],
    ]],
    ["Run defense", "defense-rushing", [
      ["epaPerRunPlayAllowed", "EPA/run", "d2"], ["rushSuccessRateAllowed", "Rush success", "frac"], ["designedYardsPerCarryAllowed", "Y/C (designed)", "d1"],
      ["yardsBeforeContactPerCarryAllowed", "YBC/carry", "d2"], ["stuffRate", "Stuff rate", "frac"], ["explosiveRunRateAllowed", "Explosive run", "frac"],
    ]],
  ],
};

function fmtStat(v, f) {
  if (v == null) return "—";
  if (f === "int") return String(Math.round(v));
  if (f === "pct") return `${v.toFixed(1)}%`;
  // Team rates come as 0–1; anything already over 1 is a percentage.
  if (f === "frac") return `${(v <= 1 ? v * 100 : v).toFixed(1)}%`;
  if (f === "sec") return `${v.toFixed(2)}s`;
  if (f === "d2") return v.toFixed(2);
  return v.toFixed(1);
}
// League rank chip color: top quarter green, bottom quarter red.
function rankTone(rank, tendency) {
  if (!rank || tendency) return { bg: "#eef1f5", fg: "#7a8594" };
  if (rank <= 8) return { bg: "#dff3e4", fg: "#1f7a3a" };
  if (rank >= 25) return { bg: "#fbe3df", fg: "#b03323" };
  return { bg: "#f1f3f6", fg: "#555" };
}
const UNITS = [{ key: "OFF" }, { key: "DEF" }];

// PFF's grade scale: 90+ elite, 80s high quality, 70s above average, 60s
// average, below that replaceable/poor.
function gradeTone(g) {
  if (g == null) return { bg: "#f1f3f6", fg: "#9aa3ad" };
  if (g >= 90) return { bg: "#1f7a3a", fg: "#fff" };
  if (g >= 80) return { bg: "#3fa556", fg: "#fff" };
  if (g >= 70) return { bg: "#a6c94a", fg: "#1d2a0c" };
  if (g >= 60) return { bg: "#f0c541", fg: "#3a2d00" };
  if (g >= 50) return { bg: "#ee9135", fg: "#fff" };
  return { bg: "#d4442f", fg: "#fff" };
}
// RBs age out earliest, so their thresholds sit a couple of years lower.
function ageTone(age, group) {
  if (age == null) return "#9aa3ad";
  const shift = group === "RB" ? 2 : 0;
  if (age >= 31 - shift) return "#c0392b";
  if (age >= 29 - shift) return "#e08a1e";
  if (age <= 24) return "#1f7ac9";
  return "#555";
}

const YEAR_MS = 365.2425 * 24 * 3600 * 1000;
const ageOf = (dob) => (dob ? (Date.now() - new Date(`${dob}T12:00:00Z`).getTime()) / YEAR_MS : null);
const fmt1 = (v) => (v == null ? "—" : v.toFixed(1));
const heightOf = (ht) => (ht ? `${Math.floor(ht / 100)}'${ht % 100}"` : "");

// Weighted mean of f(x) over xs, weighted by w(x) (snaps by default);
// preseason (no snaps at all) falls back to an even average.
function weighted(xs, f, w = (x) => x.sn || 0) {
  const vals = xs.map((x) => [f(x), w(x)]).filter(([v]) => v != null);
  if (!vals.length) return null;
  const total = vals.reduce((a, [, w]) => a + w, 0);
  if (!total) return vals.reduce((a, [v]) => a + v, 0) / vals.length;
  return vals.reduce((a, [v, w]) => a + v * w, 0) / total;
}

// A group's (or unit's) specific grade: his grade weighted by his snaps in
// that phase, over everyone who has one.
const subGrade = (players, key) => weighted(players.filter((p) => p.x?.[key]), (p) => p.x[key][0], (p) => p.x[key][1]);

// One team doc → { groups: { QB: {...} }, OFF, DEF }, each with subs:
// { [key]: grade } for the specific grades that apply to it.
// order: the admin's depth order, { [group]: [pffId] } — a group with one
// lists its players in it (anyone not in it after, by snaps) and starts
// the first g.starters.
function summarizeTeam(team, order = {}) {
  const players = (team.players || []).map((p) => ({ ...p, age: ageOf(p.dob), group: GROUP_OF_POS[p.pos] }));
  const groups = {};
  GROUPS.forEach((g) => {
    const slot = new Map((order[g.key] || []).map((id, i) => [String(id), i]));
    const all = players.filter((p) => p.group === g.key)
      .sort((a, b) => (b.sn || 0) - (a.sn || 0) || (a.d || 99) - (b.d || 99));
    let list = all.filter((p) => !p.off).sort((a, b) => (slot.get(String(a.id)) ?? Infinity) - (slot.get(String(b.id)) ?? Infinity));
    const gone = all.filter((p) => p.off);
    const hasSnaps = list.some((p) => p.sn);
    const ordered = list.some((p) => slot.has(String(p.id)));
    // A group with slots (the OL) and no order of the admin's: each spot's
    // man from PFF's alignment — its current starter (d 1), else the most
    // snaps there, else anyone left by snaps — then the rest by snaps.
    if (g.slots && !ordered) {
      const used = new Set();
      const at = g.slots.map((spot) => {
        const here = list.filter((p) => !used.has(p.id) && p.al === spot);
        const man = here.find((p) => p.d === 1) || here[0] || list.find((p) => !used.has(p.id));
        if (man) used.add(man.id);
        return man;
      }).filter(Boolean);
      list = [...at, ...list.filter((p) => !used.has(p.id))];
    }
    const starters = ordered || hasSnaps || g.slots ? list.slice(0, g.starters) : list.filter((p) => p.d === 1).slice(0, g.starters);
    const pool = hasSnaps ? list : starters;
    groups[g.key] = {
      ordered,
      list,
      gone,
      starterIds: new Set(starters.map((p) => p.id)),
      grade: weighted(pool, (p) => p.g),
      age: weighted(pool, (p) => p.age),
      aging: starters.filter((p) => p.age != null && p.age >= (g.key === "RB" ? 28 : 30)).length,
      starters: starters.length,
      subs: Object.fromEntries(g.subs.map((k) => [k, subGrade(list, k)])),
    };
  });
  const unitOf = (u) => {
    const pool = players.filter((p) => p.u === u && p.group && !p.off);
    const hasSnaps = pool.some((p) => p.sn);
    const used = hasSnaps ? pool : pool.filter((p) => p.d === 1);
    // A unit's specific grade only counts the groups it applies to (OFF pass
    // block = OL + TE + RB blocking, not a WR's stray rep).
    const subs = {};
    Object.keys(SUBS).forEach((k) => {
      const inGroups = pool.filter((p) => GROUPS.find((g) => g.key === p.group)?.subs.includes(k));
      if (inGroups.length) subs[k] = subGrade(inGroups, k);
    });
    return { grade: weighted(used, (p) => p.g), age: weighted(used, (p) => p.age), subs };
  };
  return { groups, OFF: unitOf("o"), DEF: unitOf("d") };
}

// A cell's grade under a lens: its overall grade, or one specific grade —
// null where that grade doesn't apply to the column.
const gradeIn = (cell, lens) => (lens === "overall" ? cell?.grade : cell?.subs?.[lens] ?? null);

// ranks[lens][col]: Map abbr → rank (1 = best) for every lens and column.
function rankColumns(summaries) {
  const ranks = {};
  LENSES.forEach((lens) => {
    ranks[lens] = {};
    [...GROUPS.map((g) => g.key), ...UNITS.map((u) => u.key)].forEach((col) => {
      const val = (s) => gradeIn(s.groups[col] || s[col], lens);
      const sorted = summaries.filter((s) => val(s) != null).sort((a, b) => val(b) - val(a));
      ranks[lens][col] = new Map(sorted.map((s, i) => [s.abbr, i + 1]));
    });
  });
  return ranks;
}

// unitRanks[key]: Map abbr → rank (1 = best) of each PFF team unit grade.
function rankUnitGrades(teams) {
  const out = {};
  Object.keys(UNIT_GRADES).forEach((k) => {
    const val = (t) => t.unit?.grades?.[k];
    const sorted = teams.filter((t) => val(t) != null).sort((a, b) => val(b) - val(a));
    out[k] = new Map(sorted.map((t, i) => [t.abbr, i + 1]));
  });
  return out;
}

export default function AdminResearch() {
  const [teams, setTeams] = useState(null);
  const [nfl, setNfl] = useState({});
  const [error, setError] = useState("");
  // { [abbr]: needs } (nflTeamNeeds), { [abbr]: { groups, wants, order } }
  // (nflDepthNotes), { [pffId]: tags } (nflPlayerTags) and the trait lists.
  const [needs, setNeeds] = useState({});
  const [notes, setNotes] = useState({});
  const [tags, setTags] = useState({});
  const [traits, setTraits] = useState({});

  useEffect(() => {
    let alive = true;
    getDocs(collection(db, "nflTeamNeeds"))
      .then((snap) => alive && setNeeds(Object.fromEntries(snap.docs.map((d) => [d.id, d.data().needs || {}]))))
      .catch((e) => console.error("Team needs load error:", e));
    loadTeamNotes().then((n) => alive && setNotes(n)).catch((e) => console.error("Depth notes load error:", e));
    loadTraits().then((t) => alive && setTraits(t)).catch((e) => console.error("Traits load error:", e));
    loadPlayerTags().then((t) => alive && setTags(t)).catch((e) => console.error("Player tags load error:", e));
    Promise.all([getDocs(collection(db, "pffNflRosters")), getDocs(collection(db, "nfl"))])
      .then(([rosterSnap, nflSnap]) => {
        if (!alive) return;
        const byAbbr = {};
        nflSnap.docs.forEach((d) => { byAbbr[d.id] = d.data(); });
        setNfl(byAbbr);
        setTeams(rosterSnap.docs.map((d) => ({ abbr: d.id, ...d.data() })));
      })
      .catch((e) => {
        console.error("Research load error:", e);
        if (alive) { setError(e.message); setTeams([]); }
      });
    return () => { alive = false; };
  }, []);

  if (!teams) return <div style={{ padding: "40px", textAlign: "center", fontWeight: 800, color: "#888" }}>Loading research…</div>;
  if (!teams.length) {
    return (
      <div style={{ border: "2px dashed #ddd", borderRadius: "12px", padding: "40px 24px", textAlign: "center", background: "#fafafa", color: "#888", fontWeight: 700, fontSize: "13px" }}>
        {error ? `Couldn't load PFF data: ${error}` : "No PFF NFL data yet — run scripts/syncPffNflRosters.js (or the Sync PFF Grades workflow)."}
      </div>
    );
  }
  return <ResearchView teams={teams} nfl={nfl} needs={needs} setNeeds={setNeeds} notes={notes} setNotes={setNotes} tags={tags} setTags={setTags} traits={traits} />;
}

// The panel itself, given the loaded pffNflRosters docs ({ abbr, ...doc })
// and nfl docs by abbreviation (logos + colors); needs / notes / tags (and
// their setters, for what's just been saved): the teams' need labels and
// group notes, and the players' tags; traits: the trait lists ({ [doc]: [trait] }).
export function ResearchView({ teams, nfl, needs = {}, setNeeds, notes = {}, setNotes, tags = {}, setTags, traits = {} }) {
  const [view, setView] = useState("league");
  const [metric, setMetric] = useState("grade");
  const [lens, setLens] = useState("overall");
  const [sort, setSort] = useState({ col: "OFF", dir: "desc" });
  const [teamAbbr, setTeamAbbr] = useState("");
  const [focusGroup, setFocusGroup] = useState(null);
  const summaries = useMemo(() => teams.map((t) => ({ abbr: t.abbr, name: t.name, ...summarizeTeam(t, notes[t.abbr]?.order) })), [teams, notes]);
  const ranks = useMemo(() => rankColumns(summaries), [summaries]);
  const unitRanks = useMemo(() => rankUnitGrades(teams), [teams]);

  const season = teams[0]?.season;
  const synced = teams.map((t) => t.updatedAt?.toDate?.()).filter(Boolean).sort((a, b) => b - a)[0];
  const openTeam = (abbr, group = null) => { setTeamAbbr(abbr); setFocusGroup(group); setView("team"); };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
        {[{ key: "league", label: "League" }, { key: "units", label: "Units" }, { key: "team", label: "Team" }].map((t) => (
          <button key={t.key} onClick={() => { setView(t.key); if (t.key === "team" && !teamAbbr) setTeamAbbr(summaries[0]?.abbr || ""); }}
            style={tabStyle(view === t.key, BLUE)}>{t.label}</button>
        ))}
        <span style={{ marginLeft: "auto", fontSize: "11px", fontWeight: 700, color: "#888" }}>
          PFF · {season} season{synced ? ` · synced ${synced.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""} · admin only, never public
        </span>
      </div>

      {view === "league" ? (
        <LeagueMatrix summaries={summaries} ranks={ranks} nfl={nfl} metric={metric} setMetric={setMetric}
          lens={lens} setLens={setLens} sort={sort} setSort={setSort} onOpen={openTeam} />
      ) : view === "units" ? (
        <UnitsTable teams={teams} unitRanks={unitRanks} nfl={nfl} onOpen={openTeam} />
      ) : (
        <TeamBreakdown
          team={teams.find((t) => t.abbr === teamAbbr) || teams[0]}
          summary={summaries.find((s) => s.abbr === teamAbbr) || summaries[0]}
          ranks={ranks} unitRanks={unitRanks} nfl={nfl} teams={teams} season={season}
          onPick={(abbr) => { setTeamAbbr(abbr); setFocusGroup(null); }}
          focusGroup={focusGroup}
          needs={needs} setNeeds={setNeeds} notes={notes} setNotes={setNotes} tags={tags} setTags={setTags} traits={traits}
        />
      )}
    </div>
  );
}

function tabStyle(active, color) {
  return {
    padding: "8px 20px", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.06em",
    border: "2px solid " + color, borderRadius: "8px", cursor: "pointer",
    background: active ? color : "#fff", color: active ? "#fff" : color,
  };
}

function TeamMark({ abbr, nfl, size = 22 }) {
  const logo = nfl[abbr]?.Logo1 || nfl[abbr]?.LogoDark;
  return logo
    ? <img src={sanitizeUrl(logo)} alt="" referrerPolicy="no-referrer" style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />
    : <span style={{ width: size, flexShrink: 0 }} />;
}

// ── League view ──
function LeagueMatrix({ summaries, ranks, nfl, metric, setMetric, lens, setLens, sort, setSort, onOpen }) {
  const cols = [...GROUPS.map((g) => g.key), ...UNITS.map((u) => u.key)];
  const cellOf = (s, col) => s.groups[col] || s[col];
  const valueOf = (cell) => (metric === "age" ? cell?.age : gradeIn(cell, lens));
  // Columns the chosen specific grade doesn't apply to (pass block on CB).
  const applies = (col) => lens === "overall" || summaries.some((s) => gradeIn(cellOf(s, col), lens) != null);
  const sorted = [...summaries].sort((a, b) => {
    if (sort.col === "team") return sort.dir === "asc" ? a.abbr.localeCompare(b.abbr) : b.abbr.localeCompare(a.abbr);
    const va = valueOf(cellOf(a, sort.col));
    const vb = valueOf(cellOf(b, sort.col));
    if (va == null) return 1;
    if (vb == null) return -1;
    return sort.dir === "asc" ? va - vb : vb - va;
  });
  const clickHeader = (col) => setSort((cur) => (cur.col === col
    ? { col, dir: cur.dir === "desc" ? "asc" : "desc" }
    // Grade: best first. Age: oldest first (that's the question it answers).
    : { col, dir: col === "team" ? "asc" : "desc" }));

  return (
    <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 12px", borderBottom: "1px solid #eef1f5", flexWrap: "wrap" }}>
        <span style={{ fontSize: "11px", fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#666" }}>Lead with</span>
        {[{ key: "grade", label: "Grade" }, { key: "age", label: "Age" }].map((m) => (
          <button key={m.key} onClick={() => setMetric(m.key)} style={{ ...tabStyle(metric === m.key, GOLD), padding: "5px 14px", fontSize: "11px" }}>{m.label}</button>
        ))}
        <Legend />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "5px", padding: "8px 12px", borderBottom: "1px solid #eef1f5", flexWrap: "wrap" }}>
        <span style={{ fontSize: "11px", fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#666", marginRight: "3px" }}>Grade</span>
        {LENSES.map((k) => (
          <button key={k} onClick={() => setLens(k)} style={{
            padding: "4px 10px", fontSize: "11px", fontWeight: 900, borderRadius: "999px", cursor: "pointer",
            border: `1px solid ${lens === k ? BLUE : "#d5dbe3"}`, background: lens === k ? BLUE : "#fff", color: lens === k ? "#fff" : "#445",
          }}>
            {k === "overall" ? "Overall" : SUBS[k].label}
          </button>
        ))}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: "12px" }}>
          <thead>
            <tr>
              <Th onClick={() => clickHeader("team")} active={sort.col === "team"} dir={sort.dir} align="left" sticky>Team</Th>
              {cols.map((c) => (
                <Th key={c} onClick={() => clickHeader(c)} active={sort.col === c} dir={sort.dir} divider={c === "OFF"} dim={!applies(c)}>{c}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => (
              <tr key={s.abbr}>
                <td style={{ position: "sticky", left: 0, background: "#fff", zIndex: 1, padding: "6px 10px", borderBottom: "1px solid #f1f3f6", whiteSpace: "nowrap" }}>
                  <button onClick={() => onOpen(s.abbr)} style={{ display: "flex", alignItems: "center", gap: "8px", background: "none", border: "none", cursor: "pointer", padding: 0, fontWeight: 900, color: "#111", fontSize: "12px" }}>
                    <TeamMark abbr={s.abbr} nfl={nfl} /> {s.abbr}
                  </button>
                </td>
                {cols.map((c) => {
                  const cell = cellOf(s, c);
                  const grade = gradeIn(cell, lens);
                  const tone = gradeTone(grade);
                  const rank = ranks[lens][c]?.get(s.abbr);
                  const ageColor = ageTone(cell?.age, c);
                  const lensName = lens === "overall" ? "grade" : SUBS[lens].label.toLowerCase();
                  if (!applies(c)) {
                    return <td key={c} style={{ borderBottom: "1px solid #f1f3f6", borderLeft: c === "OFF" ? "2px solid #e5e7eb" : "none", background: "#fafbfc" }} />;
                  }
                  return (
                    <td key={c} style={{ padding: "3px", borderBottom: "1px solid #f1f3f6", borderLeft: c === "OFF" ? "2px solid #e5e7eb" : "none" }}>
                      <button
                        onClick={() => onOpen(s.abbr, GROUPS.some((g) => g.key === c) ? c : null)}
                        title={`${s.abbr} ${c}: ${lensName} ${fmt1(grade)}${rank ? ` (#${rank} of 32)` : ""}, age ${fmt1(cell?.age)}${cell?.aging ? ` · ${cell.aging} starter${cell.aging > 1 ? "s" : ""} 30+` : ""}`}
                        style={{
                          width: "100%", minWidth: "58px", border: "none", borderRadius: "6px", cursor: "pointer",
                          padding: "5px 4px", lineHeight: 1.15, textAlign: "center",
                          background: metric === "grade" ? tone.bg : "#f7f8fa",
                          color: metric === "grade" ? tone.fg : ageColor,
                          boxShadow: metric === "age" ? `inset 0 -3px 0 ${tone.bg}` : "none",
                        }}
                      >
                        <div style={{ fontSize: "14px", fontWeight: 900 }}>{fmt1(metric === "grade" ? grade : cell?.age)}</div>
                        <div style={{ fontSize: "10px", fontWeight: 800, opacity: 0.85 }}>
                          {metric === "grade"
                            ? <>#{rank || "—"} · {fmt1(cell?.age)}y</>
                            : <>{fmt1(grade)} · #{rank || "—"}</>}
                          {cell?.aging && cell.aging * 2 >= cell.starters ? " ▲" : ""}
                        </div>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Th({ children, onClick, active, dir, align = "center", sticky, divider, dim }) {
  return (
    <th onClick={onClick} style={{
      opacity: dim ? 0.35 : 1,
      position: sticky ? "sticky" : "static", left: sticky ? 0 : undefined, zIndex: sticky ? 2 : undefined,
      background: BLUE, color: "#fff", padding: "8px 6px", fontSize: "11px", fontWeight: 900, letterSpacing: "0.06em",
      textAlign: align, cursor: "pointer", userSelect: "none", whiteSpace: "nowrap",
      borderLeft: divider ? "2px solid #003d7a" : "none",
    }}>
      {children}{active ? (dir === "asc" ? " ▲" : " ▼") : ""}
    </th>
  );
}

function Legend({ age = true }) {
  const steps = [[90, "90+"], [80, "80s"], [70, "70s"], [60, "60s"], [50, "50s"], [0, "<50"]];
  return (
    <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "4px", flexWrap: "wrap", fontSize: "10px", fontWeight: 800, color: "#666" }}>
      {steps.map(([g, label]) => {
        const t = gradeTone(g);
        return <span key={label} style={{ background: t.bg, color: t.fg, padding: "2px 6px", borderRadius: "4px" }}>{label}</span>;
      })}
      {age && <span style={{ marginLeft: "8px" }}>age: <span style={{ color: "#1f7ac9" }}>≤24</span> · <span style={{ color: "#e08a1e" }}>29+</span> · <span style={{ color: "#c0392b" }}>31+</span> (RB 2 yrs younger) · ▲ half+ of starters 30+ (RB 28+)</span>}
    </div>
  );
}

// ── Units view ──
const UNITS_COLS = [
  ...Object.keys(UNIT_GRADES).map((k) => ({ key: k, label: UNIT_GRADES[k][0], side: UNIT_GRADES[k][1], kind: "grade" })),
  { key: "epaO", label: "EPA/play Off", side: "o", kind: "stat", cat: "offense-overall-success", stat: "epaPerPlay" },
  { key: "epaD", label: "EPA/play Def", side: "d", kind: "stat", cat: "defense-overall-success", stat: "epaPerPlayAllowed" },
];
function UnitsTable({ teams, unitRanks, nfl, onOpen }) {
  const [sort, setSort] = useState({ col: "overall", dir: "asc" });
  // Sort by rank (1 = best), so "asc" is best first for every column.
  const rankOf = (t, c) => (c.kind === "grade" ? unitRanks[c.key].get(t.abbr) : t.unit?.stats?.[c.cat]?.[c.stat]?.[1]);
  const sortVal = (t) => {
    if (sort.col === "team") return t.abbr;
    if (sort.col === "record") return -((t.unit?.w || 0) + (t.unit?.t || 0) / 2) / Math.max(1, (t.unit?.w || 0) + (t.unit?.l || 0) + (t.unit?.t || 0));
    if (sort.col === "pd") return -((t.unit?.pf || 0) - (t.unit?.pa || 0));
    return rankOf(t, UNITS_COLS.find((c) => c.key === sort.col)) ?? 99;
  };
  const sorted = [...teams].sort((a, b) => {
    const va = sortVal(a), vb = sortVal(b);
    const cmp = typeof va === "string" ? va.localeCompare(vb) : va - vb;
    return sort.dir === "asc" ? cmp : -cmp;
  });
  const click = (col) => setSort((cur) => (cur.col === col ? { col, dir: cur.dir === "asc" ? "desc" : "asc" } : { col, dir: "asc" }));
  const divider = (c, i) => i > 0 && UNITS_COLS[i - 1].side !== c.side;

  return (
    <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 12px", borderBottom: "1px solid #eef1f5", flexWrap: "wrap" }}>
        <span style={{ fontSize: "11px", fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#666" }}>PFF team unit grades</span>
        <span style={{ fontSize: "11px", fontWeight: 700, color: "#999" }}>· small number = league rank · click a team for its unit report</span>
        <Legend age={false} />
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: "12px" }}>
          <thead>
            <tr>
              <Th onClick={() => click("team")} active={sort.col === "team"} dir={sort.dir} align="left" sticky>Team</Th>
              <Th onClick={() => click("record")} active={sort.col === "record"} dir={sort.dir}>W-L</Th>
              <Th onClick={() => click("pd")} active={sort.col === "pd"} dir={sort.dir}>PF / PA</Th>
              {UNITS_COLS.map((c, i) => (
                <Th key={c.key} onClick={() => click(c.key)} active={sort.col === c.key} dir={sort.dir} divider={divider(c, i)}>{c.label}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((t) => (
              <tr key={t.abbr}>
                <td style={{ position: "sticky", left: 0, background: "#fff", zIndex: 1, padding: "6px 10px", borderBottom: "1px solid #f1f3f6", whiteSpace: "nowrap" }}>
                  <button onClick={() => onOpen(t.abbr)} style={{ display: "flex", alignItems: "center", gap: "8px", background: "none", border: "none", cursor: "pointer", padding: 0, fontWeight: 900, color: "#111", fontSize: "12px" }}>
                    <TeamMark abbr={t.abbr} nfl={nfl} /> {t.abbr}
                  </button>
                </td>
                <td style={{ textAlign: "center", fontWeight: 900, borderBottom: "1px solid #f1f3f6", whiteSpace: "nowrap", padding: "0 6px" }}>
                  {t.unit ? `${t.unit.w}-${t.unit.l}${t.unit.t ? `-${t.unit.t}` : ""}` : "—"}
                </td>
                <td style={{ textAlign: "center", fontWeight: 800, color: "#555", borderBottom: "1px solid #f1f3f6", whiteSpace: "nowrap", padding: "0 6px" }}>
                  {t.unit ? `${t.unit.pf} / ${t.unit.pa}` : "—"}
                </td>
                {UNITS_COLS.map((c, i) => {
                  const rank = rankOf(t, c);
                  const v = c.kind === "grade" ? t.unit?.grades?.[c.key] : t.unit?.stats?.[c.cat]?.[c.stat]?.[0];
                  const tone = c.kind === "grade" ? gradeTone(v) : rankTone(rank);
                  return (
                    <td key={c.key} style={{ padding: "3px", borderBottom: "1px solid #f1f3f6", borderLeft: divider(c, i) ? "2px solid #e5e7eb" : "none" }}>
                      <button onClick={() => onOpen(t.abbr)} title={`${t.abbr} ${c.label}: ${c.kind === "grade" ? fmt1(v) : fmtStat(v, "d2")}${rank ? ` (#${rank} of 32)` : ""}`}
                        style={{ width: "100%", minWidth: "54px", border: "none", borderRadius: "6px", cursor: "pointer", padding: "5px 4px", lineHeight: 1.15, background: tone.bg, color: tone.fg }}>
                        <div style={{ fontSize: "13px", fontWeight: 900 }}>{c.kind === "grade" ? fmt1(v) : fmtStat(v, "d2")}</div>
                        <div style={{ fontSize: "10px", fontWeight: 800, opacity: 0.85 }}>#{rank || "—"}</div>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// One team's unit report: Offense / Defense / Special Teams, each with
// PFF's unit grades (ranked among the 32) and its team stats (PFF's ranks).
function TeamUnitReport({ team, unitRanks }) {
  const u = team.unit;
  if (!u) return null;
  const gradeTiles = (side) => Object.entries(UNIT_GRADES).filter(([, [, sd]]) => sd === side).map(([k, [label]]) => {
    const g = u.grades?.[k];
    const t = gradeTone(g);
    const r = unitRanks[k].get(team.abbr);
    return (
      <div key={k} title={`${label}: ${fmt1(g)}${r ? ` (#${r} of 32)` : ""}`} style={{ flex: "1 1 80px", background: t.bg, color: t.fg, borderRadius: "8px", padding: "7px 8px", minWidth: "80px" }}>
        <div style={{ fontSize: "10px", fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase", opacity: 0.9 }}>{label}</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: "6px" }}>
          <span style={{ fontSize: "20px", fontWeight: 900 }}>{fmt1(g)}</span>
          <span style={{ fontSize: "11px", fontWeight: 800, opacity: 0.85 }}>#{r || "—"}</span>
        </div>
      </div>
    );
  });
  const statSection = ([title, cat, rows]) => (
    <div key={cat} style={{ flex: "1 1 220px", minWidth: "220px" }}>
      <div style={{ fontSize: "10px", fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#8a95a5", margin: "2px 0 4px" }}>{title}</div>
      {rows.map(([key, label, f, tendency]) => {
        const [v, rank] = u.stats?.[cat]?.[key] || [];
        const tone = rankTone(rank, tendency);
        return (
          <div key={key} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "3px 0", borderBottom: "1px solid #f3f4f7", fontSize: "12px" }}>
            <span style={{ flex: 1, color: tendency ? "#8a95a5" : "#333", fontWeight: 700 }}>{label}</span>
            <span style={{ fontWeight: 900, color: "#111" }}>{fmtStat(v, f)}</span>
            <span title={tendency ? "Tendency — not a quality rank" : `#${rank} of 32`} style={{ minWidth: "34px", textAlign: "center", fontSize: "10px", fontWeight: 900, background: tone.bg, color: tone.fg, borderRadius: "999px", padding: "1px 6px" }}>
              {rank ? `#${rank}` : "—"}
            </span>
          </div>
        );
      })}
    </div>
  );
  const panel = (title, side) => (
    <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "12px 14px", display: "flex", flexDirection: "column", gap: "10px" }}>
      <div style={{ fontSize: "14px", fontWeight: 900, color: "#111", textTransform: "uppercase", letterSpacing: "0.06em" }}>{title}</div>
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>{gradeTiles(side)}</div>
      {TEAM_STAT_SECTIONS[side] && <div style={{ display: "flex", gap: "18px", flexWrap: "wrap" }}>{TEAM_STAT_SECTIONS[side].map(statSection)}</div>}
    </div>
  );
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(560px, 1fr))", gap: "14px", alignItems: "start" }}>
      {panel("Offense", "o")}
      {panel("Defense", "d")}
    </div>
  );
}

// ── Team view ──
// A franchise-mode screen (user, 2026-11-30 — "make it feel a bit more like
// a game"): one position room at a time instead of every group side by
// side. The team switcher (◀ ▶ or the logo grid) up top with the team's
// scouting progress, a tab bar of the ten rooms (grade, need, progress ✓),
// then the room: its need, its depth chart (drag or ▲▼ to reorder — starters
// above the line), tap a player to grade him, the room's notes and wants
// and its roles. "Scouted" = a player has a grade or a dev grade.
// Keys: ← → room, [ ] team.
const G = { bg: "#0b1220", panel: "#121b2e", panel2: "#18233b", line: "#24324f", text: "#e8edf5", mute: "#8494ad", dim: "#5d6b85" };
const GROUP_NAMES = {
  QB: "Quarterbacks", RB: "Running Backs", WR: "Wide Receivers", TE: "Tight Ends", OL: "Offensive Line",
  IDL: "Interior D-Line", EDGE: "Edge Rushers", LB: "Linebackers", CB: "Cornerbacks", S: "Safeties",
};
const isScouted = (entry) => !!(entry?.talent || entry?.dev);
const progressOf = (players, tags) => {
  const on = players.filter((p) => !p.off);
  return { done: on.filter((p) => isScouted(tags[p.id])).length, total: on.length };
};
const teamProgress = (team, tags) => progressOf((team.players || []).filter((p) => GROUP_OF_POS[p.pos]), tags);
const pctOf = ({ done, total }) => (total ? done / total : 0);
const topNeed = (needs, keys) => keys.map((k) => (needs[k]?.labels || []).filter((l) => l !== "Set")[0]).find(Boolean) || "Set";
// The Needs screen (user, 2026-11-30): every need the team has (a label
// other than Set / Crowded Room — a position's or a role's) on one page,
// left of QB, dragged into the admin's order (nflDepthNotes needOrder). A
// need not in the saved order yet (labelled since) goes after the ranked
// ones; one that's back to Set drops off. Crowded Rooms list apart.
const NEEDS_TAB = "NEEDS";
const groupOfNeed = (key) => (["OT", "G", "C"].includes(key) ? "OL" : ROLE_BY_KEY[key]?.parent || key);
const needLabels = (n) => (n?.labels || []).filter((l) => l !== "Set" && l !== "Crowded Room");
const urgency = (n) => NEED_LABELS.indexOf(needLabels(n)[0]);
function rankedNeeds(needs, saved = []) {
  const keys = Object.keys(needs).filter((k) => needLabels(needs[k]).length);
  const byDefault = [...keys].sort((a, b) => urgency(needs[a]) - urgency(needs[b]) || needWeight(groupOfNeed(b)) - needWeight(groupOfNeed(a)) || a.localeCompare(b));
  const kept = saved.filter((k) => keys.includes(k));
  return { list: [...kept, ...byDefault.filter((k) => !kept.includes(k))], fresh: new Set(saved.length ? byDefault.filter((k) => !kept.includes(k)) : []), custom: kept.length > 0 };
}

function Ring({ pct, size = 46, stroke = 5, color = GOLD, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={pct >= 1 ? "#3fd17a" : color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, pct))} style={{ transition: "stroke-dashoffset 0.4s" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: size > 40 ? "12px" : "9px", fontWeight: 900, color: "#fff" }}>{children}</div>
    </div>
  );
}
const Bar = ({ pct, color = GOLD, h = 4 }) => (
  <div style={{ height: h, background: "rgba(255,255,255,0.1)", borderRadius: h, overflow: "hidden" }}>
    <div style={{ width: `${Math.min(100, pct * 100)}%`, height: "100%", background: pct >= 1 ? "#3fd17a" : color, transition: "width 0.4s" }} />
  </div>
);
const gameBtn = (on, color = GOLD) => ({
  border: `1px solid ${on ? color : G.line}`, background: on ? color : "transparent", color: on ? (color === GOLD ? "#1a1200" : "#fff") : G.text,
  borderRadius: "999px", padding: "4px 11px", fontSize: "11px", fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap",
});
const sectionLabel = { fontSize: "10px", fontWeight: 900, letterSpacing: "0.12em", color: G.mute, textTransform: "uppercase" };
const GSave = ({ state }) => (state ? <span style={{ fontSize: "10px", fontWeight: 800, color: state.startsWith("Couldn't") ? "#ff6b6b" : G.mute }}>{state}</span> : null);
const typing = (t) => t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);

function TeamBreakdown({ team, summary, ranks, unitRanks, nfl, teams, season, onPick, focusGroup, needs, setNeeds, notes, setNotes, tags, setTags, traits }) {
  const brand = nfl[team.abbr] || {};
  const c1 = brand.Color1 || BLUE;
  const c2 = brand.Color2 || G.bg;
  const abbr = team.abbr;
  const teamNeeds = resolveNeeds(needs[abbr]);
  // The group notes, wants and order are the team's; the players' tags are
  // everyone's, by PFF id.
  const mine = notes[abbr] || {};
  const teamNotes = { groups: mine.groups || {}, wants: mine.wants || {}, order: mine.order || {}, roleOrder: mine.roleOrder || {}, needOrder: mine.needOrder || [], players: tags };
  const setTeamField = (field, group, value) => setNotes?.((all) => {
    const t = all[abbr] || { groups: {}, wants: {}, order: {}, roleOrder: {} };
    const next = { ...(t[field] || {}) };
    if (value == null || (Array.isArray(value) && !value.length) || value === "") delete next[group]; else next[group] = value;
    return { ...all, [abbr]: { ...t, [field]: next } };
  });

  // One position's labels → saved at once (with the rest of the team's).
  // Built on the latest edits (latest), not the last render — two quick
  // clicks on different positions both stick.
  const latest = useRef({});
  const saveNeed = async (key, value) => {
    const next = { ...(latest.current[abbr] || teamNeeds), [key]: value };
    latest.current[abbr] = next;
    const stored = await writeTeamNeeds({ [abbr]: next });
    setNeeds?.((all) => ({ ...all, ...stored }));
  };
  // Suggest Need: worked out fresh each time from the league's depth
  // charts, the players' tags as they stand and the team's injury list
  // (fetched once a visit).
  const [espn, setEspn] = useState({});
  const suggestFor = async (key) => {
    let list = espn[abbr];
    if (!list) {
      list = await fetchEspnRoster(abbr).catch(() => []);
      setEspn((cur) => ({ ...cur, [abbr]: list }));
    }
    const orders = Object.fromEntries(Object.entries(notes).map(([a, n]) => [a, n.order || {}]));
    const roleOrders = Object.fromEntries(Object.entries(notes).map(([a, n]) => [a, n.roleOrder || {}]));
    return suggestNeeds(teams.filter((t) => t.abbr), { [abbr]: list }, Date.now(), tags, orders, roleOrders)[abbr]?.[key] || null;
  };
  const saveGroup = async (group, text) => {
    await saveGroupNote(abbr, group, text);
    setTeamField("groups", group, text.trim());
  };
  const saveWants = async (group, list) => {
    await saveGroupWants(abbr, group, list);
    setTeamField("wants", group, list);
  };
  const saveOrder = async (group, ids) => {
    await saveGroupOrder(abbr, group, ids);
    setTeamField("order", group, ids ? ids.map(String) : null);
  };
  const saveNeedRank = async (keys) => {
    await saveNeedOrder(abbr, keys);
    setNotes?.((all) => ({ ...all, [abbr]: { ...(all[abbr] || { groups: {}, wants: {}, order: {}, roleOrder: {} }), needOrder: keys || [] } }));
  };
  const saveRoleOrderFor = async (role, ids) => {
    await saveRoleOrder(abbr, role, ids);
    setTeamField("roleOrder", role, ids ? ids.map(String) : null);
  };

  // The room on screen, the team picker, the unit report and the toast.
  const [groupKey, setGroupKey] = useState(focusGroup || NEEDS_TAB);
  useEffect(() => { if (focusGroup) setGroupKey(focusGroup); }, [focusGroup, team.abbr]);
  const [picking, setPicking] = useState(false);
  const [showUnits, setShowUnits] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const flash = (t) => { setToast(t); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 2200); };
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const onNeeds = groupKey === NEEDS_TAB;
  const group = GROUPS.find((g) => g.key === groupKey) || GROUPS[0];
  const data = summary.groups[group.key];

  const savePlayer = async (id, entry) => {
    const was = isScouted(tags[id]);
    const full = { ...entry, team: abbr };
    await savePlayerTags(id, full);
    const clean = cleanPlayerTags(full);
    setTags?.((all) => { const next = { ...all }; if (clean) next[id] = clean; else delete next[id]; return next; });
    if (!was && isScouted(clean)) {
      const after = { ...tags, [id]: clean };
      const room = progressOf(data.list, after);
      flash(room.done === room.total ? { big: true, text: `${group.key} ROOM COMPLETE`, sub: `${room.done}/${room.total} scouted` } : { text: "+1 SCOUTED", sub: `${group.key} room ${room.done}/${room.total}` });
    }
  };

  // A role's players on the depth chart: the role's own order first, then
  // the parent group's players and the rest, each in their group's order.
  const roleList = (r) => {
    const own = new Map((teamNotes.roleOrder[r.key] || []).map((id, i) => [String(id), i]));
    const all = [...(summary.groups[r.parent]?.list || []), ...GROUPS.filter((g) => g.key !== r.parent).flatMap((g) => summary.groups[g.key]?.list || [])]
      .filter((p) => (tags[p.id]?.roles || []).includes(r.key));
    return all.map((p, i) => ({ p, i })).sort((a, b) => (own.get(String(a.p.id)) ?? Infinity) - (own.get(String(b.p.id)) ?? Infinity) || a.i - b.i).map((x) => x.p);
  };

  // A role's spot filled from its panel (user, 2026-11-30): anyone in the
  // groups the role takes (engine ROLES groups — a Sub LB can be a safety)
  // who isn't in it yet, and adding / removing one tags his roles.
  const roleCandidates = (r) => {
    const seen = new Set();
    return (r.groups || [r.parent]).flatMap((g) => summary.groups[g]?.list || [])
      .filter((p) => !seen.has(p.id) && seen.add(p.id) && !(tags[p.id]?.roles || []).includes(r.key));
  };
  const setRole = (p, roleKey, on) => {
    const e = tags[p.id] || {};
    const roles = e.roles || [];
    return savePlayer(p.id, {
      talent: e.talent || null, dev: e.dev || null, strengths: e.strengths || [], weaknesses: e.weaknesses || [], note: e.note || "",
      roles: on ? [...new Set([...roles, roleKey])] : roles.filter((k) => k !== roleKey), n: p.n, g: e.g || p.group,
    });
  };

  const sortedTeams = useMemo(() => [...teams].sort((a, b) => a.abbr.localeCompare(b.abbr)), [teams]);
  const stepTeam = (d) => {
    const i = sortedTeams.findIndex((t) => t.abbr === abbr);
    onPick(sortedTeams[(i + d + sortedTeams.length) % sortedTeams.length].abbr);
  };
  // The screens in order: Needs, then the rooms.
  const SCREENS = [NEEDS_TAB, ...GROUPS.map((g) => g.key)];
  const gi = SCREENS.indexOf(onNeeds ? NEEDS_TAB : group.key);
  const stepGroup = (d) => setGroupKey(SCREENS[(gi + d + SCREENS.length) % SCREENS.length]);
  useEffect(() => {
    const onKey = (e) => {
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") { stepGroup(1); e.preventDefault(); }
      else if (e.key === "ArrowLeft") { stepGroup(-1); e.preventDefault(); }
      else if (e.key === "]") stepTeam(1);
      else if (e.key === "[") stepTeam(-1);
      else if (e.key === "Escape") setPicking(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const tp = teamProgress(team, tags);
  const logo = brand.LogoDark || brand.Logo1;
  const arrowBtn = { border: "1px solid rgba(255,255,255,0.35)", background: "rgba(0,0,0,0.18)", color: "#fff", borderRadius: "10px", width: "34px", height: "44px", fontSize: "16px", fontWeight: 900, cursor: "pointer", flexShrink: 0 };
  const prev = SCREENS[(gi - 1 + SCREENS.length) % SCREENS.length];
  const next = SCREENS[(gi + 1) % SCREENS.length];
  const ranked = rankedNeeds(teamNeeds, teamNotes.needOrder);

  return (
    <div style={{ background: G.bg, color: G.text, borderRadius: "16px", padding: "14px", display: "flex", flexDirection: "column", gap: "12px", position: "relative" }}>
      {/* Team HUD */}
      <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", background: `linear-gradient(115deg, ${c1} 0%, ${c1} 45%, ${c2} 130%)`, borderRadius: "12px", padding: "12px 14px", boxShadow: "inset 0 -3px 0 rgba(0,0,0,0.25)" }}>
        <button onClick={() => stepTeam(-1)} style={arrowBtn} title="Previous team ( [ )">◀</button>
        <button onClick={() => setPicking((v) => !v)} title="Pick a team" style={{ display: "flex", alignItems: "center", gap: "12px", border: "none", background: "none", color: "#fff", cursor: "pointer", padding: 0, textAlign: "left", minWidth: 0 }}>
          {logo ? <img src={sanitizeUrl(logo)} alt="" referrerPolicy="no-referrer" style={{ width: 56, height: 56, objectFit: "contain", filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.35))" }} /> : null}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: "24px", fontWeight: 900, lineHeight: 1.05, textShadow: "0 2px 6px rgba(0,0,0,0.3)" }}>{team.name} <span style={{ fontSize: "14px", opacity: 0.85 }}>▾</span></div>
            <div style={{ fontSize: "12px", fontWeight: 800, opacity: 0.92, marginTop: "3px" }}>
              {team.unit ? `${team.unit.w}-${team.unit.l}${team.unit.t ? `-${team.unit.t}` : ""} · ` : ""}
              OFF {fmt1(summary.OFF.grade)} <span style={{ opacity: 0.75 }}>#{ranks.overall.OFF.get(abbr) || "—"}</span>
              {"  ·  "}DEF {fmt1(summary.DEF.grade)} <span style={{ opacity: 0.75 }}>#{ranks.overall.DEF.get(abbr) || "—"}</span>
              {team.unit ? <>{"  ·  "}PFF {fmt1(team.unit.grades?.overall)} <span style={{ opacity: 0.75 }}>#{unitRanks.overall.get(abbr) || "—"}</span></> : null}
            </div>
          </div>
        </button>
        <button onClick={() => stepTeam(1)} style={arrowBtn} title="Next team ( ] )">▶</button>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "10px" }}>
          <Ring pct={pctOf(tp)} size={52}>{Math.round(pctOf(tp) * 100)}%</Ring>
          <div style={{ lineHeight: 1.15 }}>
            <div style={{ fontSize: "10px", fontWeight: 900, letterSpacing: "0.12em", opacity: 0.85 }}>TEAM SCOUTED</div>
            <div style={{ fontSize: "16px", fontWeight: 900 }}>{tp.done}<span style={{ opacity: 0.7 }}>/{tp.total}</span></div>
          </div>
          <button onClick={() => setShowUnits((v) => !v)} style={{ ...gameBtn(showUnits, "#fff"), color: showUnits ? "#111" : "#fff", borderColor: "rgba(255,255,255,0.5)" }}>{showUnits ? "Hide team stats" : "Team stats"}</button>
        </div>
      </div>

      {picking && <TeamPicker teams={sortedTeams} nfl={nfl} tags={tags} current={abbr} onPick={(a) => { onPick(a); setPicking(false); }} onClose={() => setPicking(false)} />}
      {showUnits && <div style={{ background: "#f4f6fa", borderRadius: "12px", padding: "10px" }}><TeamUnitReport team={team} unitRanks={unitRanks} /></div>}

      {/* Room tabs */}
      <div style={{ display: "flex", gap: "6px", overflowX: "auto", paddingBottom: "2px" }}>
        <button onClick={() => setGroupKey(NEEDS_TAB)} style={{
          flex: "1 0 96px", textAlign: "left", cursor: "pointer", borderRadius: "10px", padding: "7px 9px 8px", color: G.text,
          background: onNeeds ? `linear-gradient(135deg, ${G.panel2}, #2a1f0a)` : G.panel, border: onNeeds ? `2px solid ${GOLD}` : `1px solid ${G.line}`,
          boxShadow: onNeeds ? "0 0 0 3px rgba(246,162,29,0.18)" : "none", transform: onNeeds ? "translateY(-1px)" : "none",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "15px", fontWeight: 900, color: GOLD }}>NEEDS</span>
            <span style={{ marginLeft: "auto", background: GOLD, color: "#1a1200", fontSize: "11px", fontWeight: 900, padding: "1px 7px", borderRadius: "999px" }}>{ranked.list.length}</span>
          </div>
          <div style={{ fontSize: "10px", fontWeight: 800, color: ranked.list.length ? LABEL_COLOR[needLabels(teamNeeds[ranked.list[0]])[0]] : G.dim, margin: "3px 0 5px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {ranked.list.length ? `#1 ${NEED_KEY_NAMES[ranked.list[0]] || ranked.list[0]}` : "None set"}
          </div>
          <Bar pct={ranked.custom && !ranked.fresh.size ? 1 : 0} />
        </button>
        {GROUPS.map((g) => {
          const d = summary.groups[g.key];
          const pr = progressOf(d.list, tags);
          const on = !onNeeds && g.key === group.key;
          const need = topNeed(teamNeeds, needKeysOf(g.key));
          const t = gradeTone(d.grade);
          return (
            <button key={g.key} onClick={() => setGroupKey(g.key)} style={{
              flex: "1 0 86px", textAlign: "left", cursor: "pointer", borderRadius: "10px", padding: "7px 9px 8px", color: G.text,
              background: on ? G.panel2 : G.panel, border: on ? `2px solid ${GOLD}` : `1px solid ${G.line}`,
              boxShadow: on ? "0 0 0 3px rgba(246,162,29,0.18)" : "none", transform: on ? "translateY(-1px)" : "none",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ fontSize: "15px", fontWeight: 900 }}>{g.key}</span>
                {pr.total > 0 && pr.done === pr.total && <span style={{ color: "#3fd17a", fontSize: "13px", fontWeight: 900 }}>✓</span>}
                <span style={{ marginLeft: "auto", background: t.bg, color: t.fg, fontSize: "11px", fontWeight: 900, padding: "1px 6px", borderRadius: "5px" }}>{fmt1(d.grade)}</span>
              </div>
              <div style={{ fontSize: "10px", fontWeight: 800, color: need === "Set" ? G.dim : LABEL_COLOR[need], margin: "3px 0 5px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {need === "Set" ? "Set" : need}
              </div>
              <Bar pct={pctOf(pr)} />
            </button>
          );
        })}
      </div>

      {onNeeds ? (
        <NeedsScreen key={abbr} needs={teamNeeds} ranked={ranked} summary={summary} ranks={ranks} abbr={abbr}
          onOrder={saveNeedRank} onOpen={(k) => setGroupKey(groupOfNeed(k))} />
      ) : <RoomScreen key={`${abbr}-${group.key}`} group={group} data={data} abbr={abbr} ranks={ranks} season={season}
        needs={teamNeeds} onNeed={saveNeed} suggestFor={suggestFor}
        notes={teamNotes} tags={tags} onGroupNote={saveGroup} onPlayerNote={savePlayer}
        onWants={saveWants} onOrder={saveOrder} traits={traitsFor(traits, group.key)}
        roles={ROLES.filter((r) => r.parent === group.key)} roleList={roleList} onRoleOrder={saveRoleOrderFor}
        roleCandidates={roleCandidates} onRoleTag={setRole} />}

      {/* Footer nav */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <button onClick={() => stepGroup(-1)} style={{ ...gameBtn(false), padding: "9px 16px", fontSize: "13px" }}>◀ {prev === NEEDS_TAB ? "Needs" : prev}</button>
        <span style={{ flex: 1, textAlign: "center", fontSize: "11px", fontWeight: 700, color: G.dim }}>← → screens · [ ] teams · drag ⠿ or ▲▼ to reorder · tap a player to grade him</span>
        <button onClick={() => stepGroup(1)} style={{ ...gameBtn(true), padding: "9px 16px", fontSize: "13px" }}>Next: {next === NEEDS_TAB ? "Needs" : next} ▶</button>
      </div>

      {toast && (
        <div style={{
          position: "fixed", left: "50%", bottom: "32px", transform: "translateX(-50%)", zIndex: 50, pointerEvents: "none",
          background: toast.big ? "linear-gradient(120deg, #1f7a3a, #3fd17a)" : "linear-gradient(120deg, #b7791f, #f6a21d)",
          color: "#fff", borderRadius: "14px", padding: toast.big ? "14px 26px" : "10px 20px", textAlign: "center",
          boxShadow: "0 10px 30px rgba(0,0,0,0.35)", animation: "wdPop 0.35s ease-out",
        }}>
          <style>{"@keyframes wdPop{0%{transform:translateX(-50%) scale(0.7);opacity:0}70%{transform:translateX(-50%) scale(1.08);opacity:1}100%{transform:translateX(-50%) scale(1)}}"}</style>
          <div style={{ fontSize: toast.big ? "20px" : "15px", fontWeight: 900, letterSpacing: "0.06em" }}>{toast.big ? "🏆 " : ""}{toast.text}</div>
          <div style={{ fontSize: "11px", fontWeight: 800, opacity: 0.9 }}>{toast.sub}</div>
        </div>
      )}
    </div>
  );
}

// Every need the team has, ranked: drag ⠿ or ▲▼ to reorder (saved at
// once), tap one to open its room. Reset goes back to the default (most
// urgent label, then the position's weight).
function NeedsScreen({ needs, ranked, summary, ranks, abbr, onOrder, onOpen }) {
  const [rows, setRows] = useState(ranked.list);
  const [drag, setDrag] = useState(null);
  const [grab, setGrab] = useState(null);
  const [state, save] = useSaver(onOrder);
  const sig = ranked.list.join();
  useEffect(() => { setRows(ranked.list); }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (from, to) => {
    if (to < 0 || to >= rows.length || from === to) return;
    const next = [...rows];
    const [k] = next.splice(from, 1);
    next.splice(to, 0, k);
    setRows(next);
    save(next);
  };
  const crowded = Object.keys(needs).filter((k) => (needs[k]?.labels || []).includes("Crowded Room"));
  const arrow = { border: `1px solid ${G.line}`, background: "transparent", color: G.text, borderRadius: "6px", width: "26px", height: "22px", fontSize: "10px", cursor: "pointer", padding: 0 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <div style={{ background: G.panel, border: `1px solid ${G.line}`, borderRadius: "12px", padding: "12px 14px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
          <span style={{ fontSize: "22px", fontWeight: 900 }}>Team Needs</span>
          <span style={sectionLabel}>{rows.length} ranked · biggest first</span>
          <GSave state={state} />
          <span style={{ marginLeft: "auto", fontSize: "11px", fontWeight: 700, color: G.dim }}>{ranked.custom ? "Your order" : "Default order (most urgent first)"}</span>
          {ranked.custom && <button onClick={() => save(null)} style={gameBtn(false)}>Reset</button>}
        </div>
        {!rows.length && <div style={{ padding: "14px", fontSize: "13px", color: G.dim }}>No needs set yet — set them in each room (QB, RB…) and they line up here.</div>}
        {rows.map((k, i) => {
          const n = needs[k];
          const labels = needLabels(n);
          const role = ROLE_BY_KEY[k];
          const gk = groupOfNeed(k);
          const d = summary.groups[gk];
          const t = gradeTone(d?.grade);
          const top = i < 3;
          return (
            <div key={k} draggable={grab === i} onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()}
              onDrop={() => { if (drag != null) move(drag, i); setDrag(null); setGrab(null); }} onDragEnd={() => { setDrag(null); setGrab(null); }}
              onClick={() => onOpen(k)}
              style={{
                display: "flex", alignItems: "center", gap: "12px", padding: "9px 12px", marginBottom: "6px", borderRadius: "11px", cursor: "pointer", opacity: drag === i ? 0.5 : 1,
                background: top ? `linear-gradient(90deg, rgba(246,162,29,${(0.16 - i * 0.04).toFixed(2)}), ${G.panel2} 60%)` : G.panel2,
                border: `1px solid ${i === 0 ? GOLD : top ? "#5a4a26" : G.line}`,
              }}>
              <span onMouseDown={() => setGrab(i)} onClick={(e) => e.stopPropagation()} title="Drag to move" style={{ color: G.dim, fontSize: "16px", cursor: "grab", userSelect: "none" }}>⠿</span>
              <span style={{ width: "40px", textAlign: "center", fontSize: top ? "24px" : "18px", fontWeight: 900, color: top ? GOLD : G.mute }}>{i + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "16px", fontWeight: 900, color: "#fff" }}>{NEED_KEY_NAMES[k] || k}</span>
                  {role && <span style={{ fontSize: "10px", fontWeight: 800, color: G.mute, border: `1px solid ${G.line}`, borderRadius: "999px", padding: "0 7px" }}>{role.parent} role</span>}
                  {ranked.fresh.has(k) && <span style={{ fontSize: "9px", fontWeight: 900, color: "#1a1200", background: GOLD, borderRadius: "999px", padding: "1px 7px" }}>NEW — place it</span>}
                  {labels.map((l) => <span key={l} style={{ fontSize: "10px", fontWeight: 900, color: "#fff", background: LABEL_COLOR[l] || BLUE, borderRadius: "999px", padding: "2px 8px" }}>{l}</span>)}
                </div>
                {n?.note ? <div style={{ fontSize: "11px", color: G.mute, marginTop: "2px" }}>{n.note}</div> : null}
              </div>
              <div title={`${gk} room grade`} style={{ textAlign: "center" }}>
                <div style={{ fontSize: "8px", fontWeight: 900, color: G.dim, letterSpacing: "0.06em" }}>{gk} ROOM</div>
                <span style={{ display: "inline-block", minWidth: "40px", background: t.bg, color: t.fg, fontWeight: 900, fontSize: "12px", padding: "2px 6px", borderRadius: "6px" }}>{fmt1(d?.grade)}</span>
                <div style={{ fontSize: "9px", fontWeight: 800, color: G.dim }}>#{ranks.overall[gk]?.get(abbr) || "—"}</div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "2px" }} onClick={(e) => e.stopPropagation()}>
                <button onClick={() => move(i, i - 1)} disabled={i === 0} style={{ ...arrow, opacity: i === 0 ? 0.25 : 1 }} aria-label="Move up">▲</button>
                <button onClick={() => move(i, i + 1)} disabled={i === rows.length - 1} style={{ ...arrow, opacity: i === rows.length - 1 ? 0.25 : 1 }} aria-label="Move down">▼</button>
              </div>
              <span style={{ color: G.dim, fontSize: "12px", fontWeight: 900 }}>›</span>
            </div>
          );
        })}
      </div>
      {crowded.length > 0 && (
        <div style={{ background: G.panel, border: `1px solid ${G.line}`, borderRadius: "12px", padding: "10px 14px", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span style={sectionLabel}>Crowded rooms</span>
          {crowded.map((k) => <button key={k} onClick={() => onOpen(k)} style={{ ...gameBtn(false), borderColor: LABEL_COLOR["Crowded Room"], color: "#7fd8cc" }}>{NEED_KEY_NAMES[k] || k}</button>)}
        </div>
      )}
    </div>
  );
}

// The 32 teams as logo tiles, each with its scouting progress.
function TeamPicker({ teams, nfl, tags, current, onPick, onClose }) {
  return (
    <div style={{ background: G.panel, border: `1px solid ${G.line}`, borderRadius: "12px", padding: "12px" }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: "8px" }}>
        <span style={sectionLabel}>Choose a team</span>
        <button onClick={onClose} style={{ ...gameBtn(false), marginLeft: "auto" }}>Close</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: "6px" }}>
        {teams.map((t) => {
          const b = nfl[t.abbr] || {};
          const pr = teamProgress(t, tags);
          const logo = b.LogoDark || b.Logo1;
          return (
            <button key={t.abbr} onClick={() => onPick(t.abbr)} title={t.name} style={{
              cursor: "pointer", borderRadius: "10px", padding: "8px 6px 7px", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", gap: "4px",
              background: b.Color1 || G.panel2, border: t.abbr === current ? `2px solid ${GOLD}` : "2px solid transparent",
            }}>
              {logo ? <img src={sanitizeUrl(logo)} alt="" referrerPolicy="no-referrer" style={{ width: 36, height: 36, objectFit: "contain" }} /> : <span style={{ height: 36 }} />}
              <span style={{ fontSize: "12px", fontWeight: 900 }}>{t.abbr}{pr.total && pr.done === pr.total ? " ✓" : ""}</span>
              <div style={{ width: "100%" }}><Bar pct={pctOf(pr)} h={3} /></div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// One position room.
function RoomScreen({ group, data, abbr, ranks, season, needs, onNeed, suggestFor, notes, tags, onGroupNote, onPlayerNote, onWants, onOrder, traits, roles, roleList, onRoleOrder, roleCandidates, onRoleTag }) {
  const tone = gradeTone(data.grade);
  const rank = ranks.overall[group.key].get(abbr);
  const pr = progressOf(data.list, tags);
  const keys = needKeysOf(group.key);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      {/* Room banner */}
      <div style={{ background: G.panel, border: `1px solid ${G.line}`, borderRadius: "12px", padding: "12px 14px", display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
        <div style={{ background: tone.bg, color: tone.fg, borderRadius: "12px", width: "64px", height: "64px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "inset 0 -3px 0 rgba(0,0,0,0.2)" }}>
          <span style={{ fontSize: "22px", fontWeight: 900, lineHeight: 1 }}>{fmt1(data.grade)}</span>
          <span style={{ fontSize: "10px", fontWeight: 900, opacity: 0.85 }}>#{rank || "—"}/32</span>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: "22px", fontWeight: 900, letterSpacing: "0.02em" }}>{GROUP_NAMES[group.key] || group.key}</div>
          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", marginTop: "3px", fontSize: "12px", fontWeight: 800 }}>
            <span style={{ color: ageTone(data.age, group.key) === "#555" ? G.mute : ageTone(data.age, group.key) }}>avg age {fmt1(data.age)}</span>
            {data.aging > 0 && <span style={{ fontSize: "10px", fontWeight: 900, color: "#fff", background: "#c0392b", padding: "2px 8px", borderRadius: "999px" }}>{data.aging}/{data.starters} starters {group.key === "RB" ? "28" : "30"}+</span>}
            {group.subs.map((k) => {
              const g = data.subs[k];
              const t = gradeTone(g);
              const r = ranks[k][group.key].get(abbr);
              return (
                <span key={k} title={`${SUBS[k].label}: ${fmt1(g)}${r ? ` (#${r} of 32)` : ""}`} style={{ display: "inline-flex", alignItems: "center", gap: "5px", border: `1px solid ${G.line}`, borderRadius: "999px", padding: "1px 8px 1px 2px" }}>
                  <span style={{ background: t.bg, color: t.fg, fontSize: "10px", fontWeight: 900, padding: "1px 6px", borderRadius: "999px" }}>{fmt1(g)}</span>
                  <span style={{ fontSize: "10px", color: G.mute }}>{SUBS[k].label} #{r || "—"}</span>
                </span>
              );
            })}
          </div>
        </div>
        <div style={{ marginLeft: "auto", minWidth: "170px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "5px" }}>
            <span style={sectionLabel}>Room scouted</span>
            <span style={{ fontSize: "12px", fontWeight: 900, color: pr.total && pr.done === pr.total ? "#3fd17a" : GOLD }}>{pr.done}/{pr.total}{pr.total && pr.done === pr.total ? " ✓" : ""}</span>
          </div>
          <Bar pct={pctOf(pr)} h={8} />
        </div>
      </div>

      {/* Need */}
      <div style={{ background: G.panel, border: `1px solid ${G.line}`, borderRadius: "12px", padding: "12px 14px", display: "flex", flexDirection: "column", gap: "10px" }}>
        {keys.map((k) => (
          <NeedPicker key={k} title={keys.length > 1 ? NEED_KEY_NAMES[k] : "What does this room need?"} value={needs[k]} onSave={(v) => onNeed(k, v)} suggest={() => suggestFor(k)} />
        ))}
      </div>

      {/* Depth chart */}
      <DepthChart group={group} data={data} season={season} tags={tags} traits={traits} onPlayerNote={onPlayerNote} onOrder={(ids) => onOrder(group.key, ids)} />

      {/* Roles */}
      {roles.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {roles.map((r) => (
            <RolePanel key={r.key} role={r} players={roleList(r)} ordered={(notes.roleOrder[r.key] || []).length > 0} tags={tags}
              need={needs[r.key]} onNeed={(v) => onNeed(r.key, v)} suggest={() => suggestFor(r.key)} onOrder={(ids) => onRoleOrder(r.key, ids)}
              candidates={roleCandidates(r)} onTag={(p, on) => onRoleTag(p, r.key, on)} />
          ))}
        </div>
      )}

      {/* Notes + wants */}
      <RoomNotes text={notes.groups?.[group.key] || ""} wants={notes.wants?.[group.key] || []} traits={traits}
        onNote={(t) => onGroupNote(group.key, t)} onWants={(list) => onWants(group.key, list)} />
    </div>
  );
}

// A need key's labels, as big toggles — saved the moment one's clicked —
// with Set (no label) and Suggest (the suggestion with why, to use or leave).
function NeedPicker({ title, value, onSave, suggest, small }) {
  const [state, save] = useSaver(onSave);
  const [sug, setSug] = useState(null);
  const [loading, setLoading] = useState(false);
  const labels = (value?.labels || []).filter((l) => l !== "Set");
  const toggle = (l) => save({ labels: l === "Set" ? [] : labels.includes(l) ? labels.filter((x) => x !== l) : [...labels, l].sort(byUrgency), note: value?.note || "" });
  const ask = async () => {
    setLoading(true);
    try { setSug((await suggest()) || { none: true }); } catch (e) { setSug({ error: e.message }); } finally { setLoading(false); }
  };
  const same = sug?.label && (labels.length ? labels.join() : "Set") === sug.label;
  const chip = (l) => {
    const on = l === "Set" ? !labels.length : labels.includes(l);
    const c = LABEL_COLOR[l] || BLUE;
    return (
      <button key={l} onClick={() => toggle(l)} style={{
        border: `2px solid ${on ? c : G.line}`, background: on ? c : "transparent", color: on ? "#fff" : G.text,
        borderRadius: "10px", padding: small ? "4px 9px" : "7px 12px", fontSize: small ? "11px" : "12px", fontWeight: 900, cursor: "pointer",
        boxShadow: on ? `0 0 12px ${c}66` : "none", whiteSpace: "nowrap",
      }}>{l}</button>
    );
  };
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "7px" }}>
        <span style={sectionLabel}>{title}</span>
        <GSave state={state} />
        <button onClick={ask} disabled={loading} style={{ ...gameBtn(false), marginLeft: "auto" }}>{loading ? "Thinking…" : "🎯 Suggest"}</button>
      </div>
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>{NEED_LABELS.map(chip)}</div>
      {sug && (
        <div style={{ marginTop: "8px", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", background: G.panel2, border: `1px dashed ${G.line}`, borderRadius: "10px", padding: "8px 10px", fontSize: "12px", color: G.mute }}>
          {sug.error ? <span style={{ color: "#ff6b6b" }}>Couldn't suggest: {sug.error}</span> : sug.none ? <span>No suggestion for this position.</span> : (
            <>
              <span style={{ fontWeight: 900, color: G.text }}>Suggestion:</span>
              <span style={{ fontWeight: 900, color: LABEL_COLOR[sug.label] || G.text }}>{sug.label}</span>
              <span style={{ flex: "1 1 220px", minWidth: 0 }}>{suggestionReason(sug)}</span>
              {sug.injured?.length > 0 && <span style={{ color: "#ff9a52", fontWeight: 700 }}>Counting {sug.injured.map((i) => `${i.name} (${i.status})`).join(", ")} as healthy — without: {sug.without.label}</span>}
              {same ? <span style={{ fontWeight: 900, color: "#3fd17a" }}>✓ Matches</span> : <button onClick={() => save(applied(value, sug))} style={gameBtn(true)}>Use it</button>}
            </>
          )}
          <button onClick={() => setSug(null)} style={{ border: "none", background: "none", color: G.mute, cursor: "pointer", fontWeight: 900 }}>✕</button>
        </div>
      )}
    </div>
  );
}

// The depth chart: starters above the line, the bench below, anyone who's
// left the team at the bottom. Drag ⠿ or ▲▼ to move a player — every move
// saves the whole order; Reset goes back to PFF's (most snaps).
function DepthChart({ group, data, season, tags, traits, onPlayerNote, onOrder }) {
  const [rows, setRows] = useState(data.list);
  const [drag, setDrag] = useState(null);
  const [grab, setGrab] = useState(null);
  const [open, setOpen] = useState(() => new Set());
  const [state, save] = useSaver(onOrder);
  useEffect(() => { setRows(data.list); }, [data.list]);
  const move = (from, to) => {
    if (to < 0 || to >= rows.length || from === to) return;
    const next = [...rows];
    const [p] = next.splice(from, 1);
    next.splice(to, 0, p);
    setRows(next);
    save(next.map((x) => x.id));
  };
  const toggle = (id) => setOpen((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div style={{ background: G.panel, border: `1px solid ${G.line}`, borderRadius: "12px", padding: "12px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
        <span style={sectionLabel}>Depth chart</span>
        <GSave state={state} />
        <span style={{ marginLeft: "auto", fontSize: "11px", fontWeight: 700, color: G.dim }}>{data.ordered ? "Your order" : group.slots ? `PFF's depth chart by spot (${group.slots.join(" · ")})` : "PFF order (most snaps)"}</span>
        {data.ordered && <button onClick={() => save(null)} style={gameBtn(false)}>Reset to PFF</button>}
      </div>
      {rows.length + data.gone.length === 0 && <div style={{ padding: "12px", fontSize: "12px", color: G.dim, fontStyle: "italic" }}>No players on the depth chart.</div>}
      {rows.map((p, i) => (
        <Fragment key={p.id}>
          {i === group.starters && <div style={{ display: "flex", alignItems: "center", gap: "8px", margin: "8px 0 6px" }}><div style={{ flex: 1, borderTop: `2px dashed ${G.line}` }} /><span style={sectionLabel}>Bench</span><div style={{ flex: 1, borderTop: `2px dashed ${G.line}` }} /></div>}
          <div draggable={grab === i} onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (drag != null) move(drag, i); setDrag(null); setGrab(null); }} onDragEnd={() => { setDrag(null); setGrab(null); }}
            style={{ opacity: drag === i ? 0.5 : 1 }}>
            <PlayerCard p={p} slot={i < group.starters ? group.slots?.[i] || `${group.key}${i + 1}` : `#${i + 1}`} starter={i < group.starters} group={group} season={season}
              entry={tags[p.id]} traits={traits} expanded={open.has(p.id)} onToggle={() => toggle(p.id)}
              onSave={(e) => onPlayerNote(p.id, { ...e, n: p.n, g: group.key })}
              onGrab={() => setGrab(i)} onUp={i > 0 ? () => move(i, i - 1) : null} onDown={i < rows.length - 1 ? () => move(i, i + 1) : null} />
          </div>
        </Fragment>
      ))}
      {data.gone.length > 0 && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", margin: "8px 0 6px" }}><div style={{ flex: 1, borderTop: `1px dotted ${G.line}` }} /><span style={sectionLabel}>Off the depth chart</span><div style={{ flex: 1, borderTop: `1px dotted ${G.line}` }} /></div>
          {data.gone.map((p) => (
            <PlayerCard key={p.id} p={p} slot="OFF" group={group} season={season} entry={tags[p.id]} traits={traits}
              expanded={open.has(p.id)} onToggle={() => toggle(p.id)} onSave={(e) => onPlayerNote(p.id, { ...e, n: p.n, g: group.key })} />
          ))}
        </>
      )}
    </div>
  );
}

// One player, a full-width row: slot, overall, name + tags, age / exp, the
// group's specific grades, snaps. Tap to open his grading panel.
function PlayerCard({ p, slot, starter, group, season, entry, traits, expanded, onToggle, onSave, onGrab, onUp, onDown }) {
  const exp = p.ey ? season - p.ey : null;
  const t = talentTag(entry?.talent);
  const d = devTag(entry?.dev);
  const scouted = isScouted(entry);
  const ov = gradeTone(p.g);
  const arrow = { border: `1px solid ${G.line}`, background: "transparent", color: G.text, borderRadius: "6px", width: "24px", height: "20px", fontSize: "9px", cursor: "pointer", padding: 0 };
  return (
    <div style={{ marginBottom: "6px", borderRadius: "10px", border: `1px solid ${expanded ? GOLD : starter ? "#2f4470" : G.line}`, background: starter ? G.panel2 : "#0f182a", opacity: p.off ? 0.65 : 1, overflow: "hidden" }}>
      <div onClick={onToggle} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "7px 10px", cursor: "pointer" }}>
        {onGrab ? <span onMouseDown={onGrab} onClick={(e) => e.stopPropagation()} title="Drag to move" style={{ color: G.dim, fontSize: "15px", cursor: "grab", userSelect: "none" }}>⠿</span> : <span style={{ width: "10px" }} />}
        <span style={{ width: "40px", fontSize: "11px", fontWeight: 900, color: starter ? "#3fd17a" : G.dim }}>{slot}</span>
        <div title={`Overall ${fmt1(p.g)}${p.rk ? ` — #${p.rk} of ${p.of} ${p.pos}` : ""}`} style={{ width: "46px", flexShrink: 0, textAlign: "center", background: ov.bg, color: ov.fg, borderRadius: "8px", padding: "3px 0" }}>
          <div style={{ fontSize: "16px", fontWeight: 900, lineHeight: 1.1 }}>{fmt1(p.g)}</div>
          <div style={{ fontSize: "8px", fontWeight: 900, opacity: 0.85 }}>{p.rk ? `#${p.rk}/${p.of}` : "OVR"}</div>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "14px", fontWeight: 900, color: "#fff" }}>{p.n}</span>
            {p.s && <span title={p.s} style={{ fontSize: "9px", fontWeight: 900, color: "#fff", background: "#c0392b", padding: "1px 5px", borderRadius: "3px", textTransform: "uppercase" }}>{p.s.slice(0, 3)}</span>}
            {t && <span style={tagStyle(t.color)}>{t.label}</span>}
            {d && <span style={tagStyle(d.color)} title={d.label}>{d.short}</span>}
            {!scouted && !p.off && <span style={{ fontSize: "9px", fontWeight: 900, color: GOLD, border: `1px solid ${GOLD}`, padding: "0 6px", borderRadius: "999px" }}>NOT GRADED</span>}
            {(entry?.roles || []).map((k) => ROLE_BY_KEY[k]).filter(Boolean).map((r) => <span key={r.key} style={{ fontSize: "9px", fontWeight: 800, color: G.text, border: `1px solid ${G.line}`, padding: "0 6px", borderRadius: "999px" }}>{r.name}</span>)}
          </div>
          <div style={{ fontSize: "11px", color: G.mute, fontWeight: 700 }}>
            {[p.al || p.pos, heightOf(p.ht), p.wt ? `${p.wt}` : "", p.no ? `#${p.no}` : ""].filter(Boolean).join(" · ")}
            <span style={{ marginLeft: "8px", color: ageTone(p.age, group.key) === "#555" ? G.mute : ageTone(p.age, group.key), fontWeight: 900 }}>{fmt1(p.age)}y</span>
            <span style={{ marginLeft: "6px" }}>{exp == null ? "" : exp === 0 ? "Rookie" : `${exp} yr${exp === 1 ? "" : "s"}`}</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: "4px" }}>
          {group.subs.map((k) => {
            const v = p.x?.[k];
            const tt = gradeTone(v?.[0]);
            return (
              <div key={k} title={v ? `${SUBS[k].label} ${fmt1(v[0])} on ${v[1]} snaps${v[2] ? ` — #${v[2]} of ${v[3]} ${p.pos}` : ""}` : SUBS[k].label} style={{ width: "38px", textAlign: "center" }}>
                <div style={{ fontSize: "8px", fontWeight: 900, color: G.dim, letterSpacing: "0.04em" }}>{SUBS[k].short}</div>
                <div style={{ background: v ? tt.bg : "transparent", color: v ? tt.fg : G.dim, fontSize: "11px", fontWeight: 900, borderRadius: "5px", padding: "1px 0" }}>{v ? fmt1(v[0]) : "—"}</div>
              </div>
            );
          })}
        </div>
        <div style={{ width: "70px" }} title="Snap share">
          <div style={{ fontSize: "10px", fontWeight: 900, color: G.mute, textAlign: "right", marginBottom: "2px" }}>{p.sp != null ? `${Math.round(p.sp)}%` : "—"}</div>
          <Bar pct={(p.sp || 0) / 100} color="#4b8cf5" h={5} />
        </div>
        {(onUp !== undefined || onDown !== undefined) && (
          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }} onClick={(e) => e.stopPropagation()}>
            <button onClick={onUp || undefined} disabled={!onUp} style={{ ...arrow, opacity: onUp ? 1 : 0.25 }} aria-label="Move up">▲</button>
            <button onClick={onDown || undefined} disabled={!onDown} style={{ ...arrow, opacity: onDown ? 1 : 0.25 }} aria-label="Move down">▼</button>
          </div>
        )}
        <span style={{ color: G.dim, fontSize: "11px", width: "10px" }}>{expanded ? "▲" : "▼"}</span>
      </div>
      {expanded && <PlayerPanel p={p} group={group} entry={entry} traits={traits} onSave={onSave} />}
    </div>
  );
}

// His grading panel: one grade (a player or a developmental one — picking
// either clears the other, clicking the one he has clears it), roles,
// Strengths / Weaknesses (never both, MAX_TRAITS each), a note (saved on
// blur) and his stat line.
function PlayerPanel({ p, group, entry, traits, onSave }) {
  const cur = { talent: entry?.talent || null, dev: entry?.dev || null, roles: entry?.roles || [], strengths: entry?.strengths || [], weaknesses: entry?.weaknesses || [], note: entry?.note || "" };
  const [note, setNote] = useState(cur.note);
  const [state, save] = useSaver(onSave);
  useEffect(() => { setNote(entry?.note || ""); }, [entry?.note]);
  const roles = rolesForGroup(group.key);
  const pick = (field, key) => save({ ...cur, note, talent: null, dev: null, [field]: cur[field] === key ? null : key });
  const flipRole = (key) => save({ ...cur, note, roles: cur.roles.includes(key) ? cur.roles.filter((k) => k !== key) : [...cur.roles, key] });
  const flip = (kind, trait) => {
    const other = kind === "strengths" ? "weaknesses" : "strengths";
    if (cur[other].includes(trait)) return;
    if (cur[kind].includes(trait)) save({ ...cur, note, [kind]: cur[kind].filter((x) => x !== trait) });
    else if (cur[kind].length < MAX_TRAITS) save({ ...cur, note, [kind]: [...cur[kind], trait] });
  };
  const tile = (on, color) => ({
    border: `2px solid ${on ? color : G.line}`, background: on ? color : "transparent", color: on ? "#fff" : G.text,
    borderRadius: "9px", padding: "6px 11px", fontSize: "12px", fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap", boxShadow: on ? `0 0 10px ${color}77` : "none",
  });
  const small = (on, color) => ({ border: `1px solid ${on ? color : G.line}`, background: on ? color : "transparent", color: on ? "#fff" : G.text, borderRadius: "999px", padding: "2px 9px", fontSize: "11px", fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" });
  const stats = (GROUP_STATS[group.key] || []).filter((k) => p.st?.[k] != null);
  const row = { display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" };
  const lbl = { ...sectionLabel, width: "86px", flexShrink: 0 };
  return (
    <div onClick={(e) => e.stopPropagation()} style={{ borderTop: `1px solid ${G.line}`, background: "#0a1322", padding: "10px 12px 12px 70px", display: "flex", flexDirection: "column", gap: "9px" }}>
      <div style={row}><span style={lbl}>Grade</span>{TALENT_TAGS.map((t) => <button key={t.key} onClick={() => pick("talent", t.key)} style={tile(cur.talent === t.key, t.color)}>{t.label}</button>)}</div>
      <div style={row}><span style={lbl}>Dev grade</span>{DEV_TAGS.map((t) => <button key={t.key} onClick={() => pick("dev", t.key)} style={tile(cur.dev === t.key, t.color)}>{t.label}</button>)}</div>
      {roles.length > 0 && <div style={row}><span style={lbl}>Roles</span>{roles.map((r) => <button key={r.key} onClick={() => flipRole(r.key)} style={small(cur.roles.includes(r.key), "#4b6cb7")}>{r.name}</button>)}</div>}
      {traits.length ? ["strengths", "weaknesses"].map((kind) => {
        const color = kind === "strengths" ? "#1f9d55" : "#d64545";
        return (
          <div key={kind} style={row}>
            <span style={{ ...lbl, color }}>{kind} {cur[kind].length}/{MAX_TRAITS}</span>
            {traits.map((tr) => {
              const on = cur[kind].includes(tr);
              const blocked = !on && (cur[kind === "strengths" ? "weaknesses" : "strengths"].includes(tr) || cur[kind].length >= MAX_TRAITS);
              return <button key={tr} onClick={() => flip(kind, tr)} disabled={blocked} style={{ ...small(on, color), opacity: blocked ? 0.3 : 1, cursor: blocked ? "default" : "pointer" }}>{tr}</button>;
            })}
          </div>
        );
      }) : <div style={row}><span style={lbl}>Traits</span><span style={{ fontSize: "11px", color: G.dim }}>No trait list for this position.</span></div>}
      <div style={row}>
        <span style={lbl}>Note</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => { if (note.trim() !== cur.note.trim()) save({ ...cur, note }); }}
          placeholder="Note on him (optional)"
          style={{ flex: 1, minWidth: 0, background: G.panel, color: G.text, border: `1px solid ${G.line}`, borderRadius: "8px", padding: "6px 9px", fontSize: "12px", fontFamily: "Arial, sans-serif" }} />
        <GSave state={state} />
      </div>
      <div style={row}>
        <span style={lbl}>Stats</span>
        {stats.length ? stats.map((k) => (
          <span key={k} style={{ fontSize: "11px", whiteSpace: "nowrap", marginRight: "8px" }}>
            <span style={{ color: G.mute, fontWeight: 800 }}>{STAT_LABEL_IN_GROUP[group.key]?.[k] || STAT_DEFS[k][0]}</span>{" "}
            <span style={{ color: "#fff", fontWeight: 900 }}>{fmtStat(p.st[k], STAT_DEFS[k][1])}</span>
          </span>
        )) : <span style={{ fontSize: "11px", color: G.dim, fontStyle: "italic" }}>No stats yet.</span>}
      </div>
    </div>
  );
}

// A role inside its room: its need, and the players tagged with it — the
// first plays it; ▲▼ to change who.
function RolePanel({ role, players, ordered, tags, need, onNeed, suggest, onOrder, candidates = [], onTag }) {
  const [rows, setRows] = useState(players);
  const [state, save] = useSaver(onOrder);
  const [tagState, tag] = useSaver(onTag);
  const [adding, setAdding] = useState(false);
  const ids = players.map((p) => p.id).join();
  useEffect(() => { setRows(players); }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (from, to) => {
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    const [p] = next.splice(from, 1);
    next.splice(to, 0, p);
    setRows(next);
    save(next.map((x) => x.id));
  };
  const arrow = { border: `1px solid ${G.line}`, background: "transparent", color: G.text, borderRadius: "6px", width: "22px", height: "18px", fontSize: "9px", cursor: "pointer", padding: 0 };
  return (
    <div style={{ background: G.panel, border: `1px solid ${G.line}`, borderRadius: "12px", padding: "10px 14px", display: "flex", flexDirection: "column", gap: "8px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <span style={{ fontSize: "15px", fontWeight: 900 }}>{role.name}</span>
        <span style={sectionLabel}>Role</span>
        <GSave state={state} /><GSave state={tagState} />
        <span style={{ marginLeft: "auto", display: "inline-flex", gap: "6px" }}>
          {ordered && <button onClick={() => save(null)} style={gameBtn(false)}>Reset order</button>}
          {onTag && <button onClick={() => setAdding((v) => !v)} style={gameBtn(adding)}>{adding ? "Done" : "+ Add player"}</button>}
        </span>
      </div>
      {adding && (
        <div style={{ background: "#0a1322", border: `1px dashed ${G.line}`, borderRadius: "10px", padding: "8px", display: "flex", flexDirection: "column", gap: "4px", maxHeight: "260px", overflowY: "auto" }}>
          {candidates.length ? candidates.map((p) => {
            const t = talentTag(tags[p.id]?.talent);
            return (
              <button key={p.id} onClick={() => tag(p, true)} style={{ display: "flex", alignItems: "center", gap: "8px", width: "100%", textAlign: "left", cursor: "pointer", background: "transparent", border: `1px solid ${G.line}`, borderRadius: "8px", padding: "5px 8px", color: G.text }}>
                <span style={{ color: GOLD, fontWeight: 900, fontSize: "14px", width: "14px" }}>+</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: "13px", fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.n}</span>
                {t && <span style={tagStyle(t.color)}>{t.label}</span>}
                <span style={{ fontSize: "10px", fontWeight: 800, color: G.mute }}>{p.pos}{p.sp != null ? ` · ${Math.round(p.sp)}%` : ""}</span>
                <GradeChip g={p.g} min="34px" />
              </button>
            );
          }) : <span style={{ fontSize: "11px", color: G.dim }}>Everyone who can play it is already in.</span>}
        </div>
      )}
      <NeedPicker title="Need" value={need} onSave={onNeed} suggest={suggest} small />
      {rows.length ? rows.map((p, i) => {
        const t = talentTag(tags[p.id]?.talent);
        return (
          <div key={p.id} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "5px 8px", borderRadius: "8px", background: i === 0 ? G.panel2 : "transparent", border: `1px solid ${i === 0 ? "#2f4470" : G.line}` }}>
            <span style={{ width: "52px", fontSize: "10px", fontWeight: 900, color: i === 0 ? "#3fd17a" : G.dim }}>{i === 0 ? "STARTER" : `#${i + 1}`}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: "13px", fontWeight: i === 0 ? 900 : 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.n}</span>
            {t && <span style={tagStyle(t.color)}>{t.label}</span>}
            <span style={{ fontSize: "10px", fontWeight: 800, color: G.mute }}>{p.pos}{p.sp != null ? ` · ${Math.round(p.sp)}%` : ""}</span>
            <GradeChip g={p.g} min="34px" />
            {rows.length > 1 && <>
              <button onClick={() => move(i, i - 1)} disabled={i === 0} style={{ ...arrow, opacity: i === 0 ? 0.25 : 1 }} aria-label="Move up">▲</button>
              <button onClick={() => move(i, i + 1)} disabled={i === rows.length - 1} style={{ ...arrow, opacity: i === rows.length - 1 ? 0.25 : 1 }} aria-label="Move down">▼</button>
            </>}
            {onTag && <button onClick={() => tag(p, false)} title={`Take him out of ${role.name}`} style={{ ...arrow, color: "#ff6b6b" }} aria-label="Remove">✕</button>}
          </div>
        );
      }) : <div style={{ fontSize: "11px", color: G.dim }}>No one here yet — + Add player (or open a player above and tap {role.name} under Roles). Until then Suggest goes by PFF&apos;s read of the role.</div>}
    </div>
  );
}

// The room's note (saved on blur) and the traits it wants (saved on click).
function RoomNotes({ text, wants, traits, onNote, onWants }) {
  const [draft, setDraft] = useState(text);
  const [picking, setPicking] = useState(false);
  const [noteState, saveNote] = useSaver(onNote);
  const [wantState, saveWants] = useSaver(onWants);
  useEffect(() => { setDraft(text); }, [text]);
  const toggle = (t) => saveWants(wants.includes(t) ? wants.filter((x) => x !== t) : [...wants, t]);
  const chip = (on) => ({ border: `1px solid ${on ? "#8b5cf6" : G.line}`, background: on ? "#8b5cf6" : "transparent", color: on ? "#fff" : G.text, borderRadius: "999px", padding: "3px 10px", fontSize: "11px", fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" });
  return (
    <div style={{ background: G.panel, border: `1px solid ${G.line}`, borderRadius: "12px", padding: "12px 14px", display: "flex", flexDirection: "column", gap: "10px" }}>
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}><span style={sectionLabel}>Room notes</span><GSave state={noteState} /></div>
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft.trim() !== text.trim()) saveNote(draft); }} rows={3}
          placeholder="How this room looks — who's ascending, who's on the way out, what it needs…"
          style={{ width: "100%", boxSizing: "border-box", background: "#0a1322", color: G.text, border: `1px solid ${G.line}`, borderRadius: "8px", padding: "8px 10px", fontSize: "13px", fontFamily: "Arial, sans-serif", resize: "vertical" }} />
      </div>
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
          <span style={sectionLabel}>Wants</span><GSave state={wantState} />
          <button onClick={() => setPicking((v) => !v)} style={{ ...gameBtn(picking, "#8b5cf6"), marginLeft: "auto" }}>{picking ? "Done" : "+ Edit wants"}</button>
        </div>
        <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
          {picking
            ? (traits.length ? traits.map((t) => <button key={t} onClick={() => toggle(t)} style={chip(wants.includes(t))}>{t}</button>) : <span style={{ fontSize: "11px", color: G.dim }}>No trait list for this position.</span>)
            : wants.length ? wants.map((t) => <span key={t} style={{ ...chip(true), cursor: "default" }}>{t}</span>) : <span style={{ fontSize: "11px", color: G.dim }}>None picked.</span>}
        </div>
      </div>
    </div>
  );
}

// A small grade chip: value on PFF's color scale, rank underneath.
function GradeChip({ g, rank, of, title, min = "40px" }) {
  const t = gradeTone(g);
  return (
    <div title={title} style={{ textAlign: "center" }}>
      <span style={{ display: "inline-block", minWidth: min, background: t.bg, color: t.fg, fontWeight: 900, padding: "2px 5px", borderRadius: "5px" }}>{fmt1(g)}</span>
      {rank ? <div style={{ fontSize: "9px", fontWeight: 800, color: "#8a95a5" }}>#{rank}{of ? `/${of}` : ""}</div> : null}
    </div>
  );
}


// A saved / saving / error line for an edit that saves itself.
function useSaver(save) {
  const [state, setState] = useState("");
  const run = async (...args) => {
    setState("Saving…");
    try {
      await save(...args);
      setState("Saved");
      setTimeout(() => setState((cur) => (cur === "Saved" ? "" : cur)), 1500);
    } catch (e) {
      console.error("Research save error:", e);
      setState(`Couldn't save: ${e.code || e.message}`);
    }
  };
  return [state, run];
}

const tagStyle = (color) => ({ fontSize: "9px", fontWeight: 900, color: "#fff", background: color, padding: "1px 6px", borderRadius: "999px", whiteSpace: "nowrap" });
