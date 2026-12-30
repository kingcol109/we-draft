// src/hoops/lib/constants.js — We-Draft Hoops' positions, grades and teams.
import TEAMS from "./nbaTeams.json";

export const CLASSES = ["2027", "2028", "2029"];
export const MAIN_CLASS = "2027";
export const NEXT_CLASS = "2028"; // its picks trade in the sim

export const POSITIONS = ["PG", "SG", "SF", "PF", "C"];
export const GROUPS = ["G", "F", "C"];
export const GROUP_NAMES = { G: "Guards", F: "Forwards", C: "Centers" };
export const GROUP_POSITIONS = { G: ["PG", "SG"], F: ["SF", "PF"], C: ["C"] };
const GROUP_OF = { PG: "G", SG: "G", SF: "F", PF: "F", C: "C" };
// The groups a player belongs to, first position's first (an SG/SF is a
// guard, listed with the forwards too). PosGroup is the API's broad position,
// used until someone sets the real ones.
export const groupsOf = (p) => {
  const g = [...new Set((p?.Positions || []).map((x) => GROUP_OF[x]).filter(Boolean))];
  return g.length ? g : p?.PosGroup ? [p.PosGroup] : [];
};
export const mainGroup = (p) => groupsOf(p)[0] || "";
export const positionText = (p) => ((p?.Positions || []).length ? p.Positions.join("/") : p?.PosGroup || "—");
// filter: "" (everyone), a group ("G") or a position ("PG").
// "C" is both, and means the same players either way.
export const matchesPosition = (p, filter) => !filter || (GROUPS.includes(filter) ? groupsOf(p).includes(filter) : (p?.Positions || []).includes(filter));

// Round grades (user, 2026-12-30). Lottery is picks 6–16: the lottery grew
// to 16 teams with the 2027 draft. Watchlist isn't scored, as in football.
export const GRADES = ["First Overall", "Top 5", "Lottery", "Late First Round", "Second Round", "UDFA"];
export const GRADE_SCALE = Object.fromEntries(GRADES.map((g, i) => [g, i + 1]));
// First Overall is iridescent (two streaks of light over shifting color) and
// Top 5 gold; both are light, so their lettering is dark (fg).
const IRIDESCENT = "linear-gradient(115deg, rgba(255,255,255,.65) 0%, transparent 20%, transparent 46%, rgba(255,255,255,.6) 56%, transparent 68%), linear-gradient(125deg, #6fe3ff 0%, #a493ff 24%, #ff93d8 46%, #ffd27d 64%, #83f2bd 82%, #6cbcff 100%)";
const GOLD = "linear-gradient(135deg, #ffe88f 0%, #f4bf2f 38%, #dc9d0f 64%, #ffdc66 100%)";
const LOOKS = {
  Watchlist: { short: "W", sub: "Watchlist", bg: "#5F5E5A" },
  "First Overall": { short: "#1", sub: "Overall", bg: IRIDESCENT, fg: "#1c1147", border: "rgba(255,255,255,.85)" },
  "Top 5": { short: "TOP 5", sub: "Pick", bg: GOLD, fg: "#3a2500", border: "#fff0b8" },
  Lottery: { short: "LOTTO", sub: "Pick", bg: "#3B6D11" },
  "Late First Round": { short: "1ST", sub: "Late", bg: "#0F6E56" },
  "Second Round": { short: "2ND", sub: "Round", bg: "#185FA5" },
  UDFA: { short: "U", sub: "UDFA", bg: "#A32D2D" },
};
export const gradeLook = (g) => LOOKS[g] || null;

// Potential: A+ to F.
export const POTENTIALS = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F"];
export const POTENTIAL_SCALE = Object.fromEntries(POTENTIALS.map((g, i) => [g, i + 1]));
export const potentialColor = (p) => ({ A: "#27700f", B: "#0F6E56", C: "#a86a10", D: "#a34a1d", F: "#A32D2D" }[String(p || "")[0]] || "#5F5E5A");

// Everyone's evaluations of one player, combined. avg is on GRADES' scale
// (1 = First Overall), pot on POTENTIALS'; null when nobody's given one.
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const top = (evals, key) => {
  const n = {};
  evals.forEach((e) => (Array.isArray(e[key]) ? e[key] : []).forEach((t) => { n[t] = (n[t] || 0) + 1; }));
  const scored = evals.filter((e) => e.grade !== "Watchlist" || e.strengths?.length || e.weaknesses?.length).length || 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([term, c]) => ({ term, pct: (c / scored) * 100 }));
};
export function community(evals = []) {
  const avg = mean(evals.map((e) => GRADE_SCALE[e.grade]).filter(Boolean));
  const pot = mean(evals.map((e) => POTENTIAL_SCALE[e.potential]).filter(Boolean));
  const fits = {};
  evals.forEach((e) => { if (e.nbaFit) fits[e.nbaFit] = (fits[e.nbaFit] || 0) + 1; });
  return {
    count: evals.length, avg, pot,
    grade: avg == null ? (evals.length ? "Watchlist" : null) : GRADES[Math.round(avg) - 1],
    potential: pot == null ? null : POTENTIALS[Math.round(pot) - 1],
    strengths: top(evals, "strengths"), weaknesses: top(evals, "weaknesses"),
    fits: Object.entries(fits).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t),
  };
}

// An evaluation nobody has filled in; its keys are everything one holds.
export const BLANK_EVAL = { grade: "", potential: "", visibility: "public", strengths: [], weaknesses: [], nbaFit: "", evaluation: "", gameNotes: [] };

// The Hoops orange, from its logo (assets/HoopsLogo.png).
export const ORANGE = "#ff7e00";
export const NBA_TEAMS = TEAMS;
export const TEAM = Object.fromEntries(TEAMS.map((t) => [t.abbr, t]));

export const heightText = (inches) => {
  if (!inches) return "—";
  const ft = Math.floor(inches / 12);
  const rest = Math.round((inches - ft * 12) * 2) / 2;
  return `${ft}'${Math.floor(rest)}${rest % 1 ? "½" : ""}"`;
};
// 6'7, 6'7.5", 6-7, 6'7½ or plain inches → inches; null when it isn't a height.
export function parseHeight(v) {
  const s = String(v ?? "").trim().replace("½", ".5");
  if (!s) return null;
  const m = /^(\d)\s*(?:'|-|ft)\s*(\d{1,2}(?:\.\d+)?)?\s*(?:"|in)?$/.exec(s);
  const n = m ? Number(m[1]) * 12 + Number(m[2] || 0) : Number(s);
  return n >= 60 && n <= 100 ? n : null;
}
export const ageOf = (birthday, now = new Date()) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday || "");
  if (!m) return null;
  const had = now.getMonth() + 1 > +m[2] || (now.getMonth() + 1 === +m[2] && now.getDate() >= +m[3]);
  return now.getFullYear() - +m[1] - (had ? 0 : 1);
};
export const slugify = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
