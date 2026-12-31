import { DYNASTY_LINES } from "./deskLines";
import { dynastyBoard, dynastySimData } from "./engine";
import { initSim, stepCpu, teamHaul } from "../draftSim/engine";
import { reactTo, openingPosts, gradeTake, wrapPost, applyDeskLines, VARIABLES, lineText } from "../draftSim/analysts";
import { teamNamer } from "../draftSim/data";

// NFL-only talk, or "Team 4" treated as a plural nickname.
const NFL_TALK = /\bthe Team \d|\ban? Team \d|Team \d+'(?!s)|war room|front office|podium|franchise|\bstaff\b|\bcoach|\bGM\b|\bfans\b|NFL Draft\b(?! grade)|We-Draft\.com board|undefined|NaN|[{}]/i;
const PLURAL = /Team \d+(?: (?:clearly|just|finally|really|still|already|also))? (?:are|were|have|do|don't|go|believe|take|get|need|want|love|keep|add|see|know|think|pass|draft(?! grade)|make|stay)\b/;

const all = Object.entries(DYNASTY_LINES).flatMap(([who, cats]) => Object.entries(cats).flatMap(([cat, lines]) => lines.map((l) => [who, cat, lineText(l)])));

test("every dynasty line reads right for a fantasy team", () => {
  all.forEach(([who, cat, line]) => {
    const said = line.replace(/\{nick\}/g, "Team 4").replace(/\{[\w ]+\}/g, "Smith");
    expect([who, cat, line, NFL_TALK.test(said) || PLURAL.test(said)]).toEqual([who, cat, line, false]);
  });
});

test("every {variable} in a dynasty line is one the desk fills", () => {
  const unknown = all.flatMap(([, , line]) => (line.match(/\{([\w ]+)\}/g) || []).map((v) => v.slice(1, -1))).filter((v) => !(v in VARIABLES));
  expect([...new Set(unknown)]).toEqual([]);
});

test("full drafts: every post is a dynasty one, whatever's edited for the NFL sim", () => {
  // Lines saved in Admin → Personalities must not leak in.
  applyDeskLines({ isaac: { value: ["LEAK {nick}"], qb: ["LEAK"] }, makali: { any: ["LEAK {nick}"] }, davin: { take: ["LEAK {nick}"] } });
  const POS = ["QB", "RB", "WR", "TE"];
  const SCHOOLS = ["Ohio State", "Florida State", "Rutgers", "Texas", "Oregon"];
  const board = dynastyBoard(Array.from({ length: 160 }, (_, i) => ({
    id: `p${i}`, First: "Al", Last: `Player${i}`, Position: POS[(i * 7 + (i >> 2)) % 4], School: SCHOOLS[i % 5], rank: i + 1, positionRank: (i >> 2) + 1, avg: 1 + i / 20, count: 5, strengths: ["Speed", "Hands"], weaknesses: i % 2 ? ["Blocking"] : [],
  })));
  const bad = [];
  const voices = {};
  for (let seed = 1; seed <= 25; seed++) {
    const data = dynastySimData({ season: 2026 }, board, { year: "2027", teams: 12, rounds: 4, snake: false });
    let n = seed;
    const ctx = { ...teamNamer(data.branding), staff: {}, stars: {}, season: 2026, year: "2027", chatter: "all", history: null, actual: null, dynasty: true, only: data.deskOnly, memory: {}, games: {}, rand: () => ((n = (n * 9301 + 49297) % 233280) / 233280) };
    let s = initSim({ order: data.order, board: data.board, chart: {}, staff: {}, needs: {}, rounds: 4, seed: seed * 7919, noTrades: true, chooser: data.chooser, gradeByValue: true, userTeams: [] });
    const check = (p) => {
      if (!p) return;
      const text = [p.text, ...(p.lines || [])].join(" ");
      voices[p.analyst.id] = (voices[p.analyst.id] || 0) + 1;
      if (NFL_TALK.test(text) || PLURAL.test(text) || /LEAK/.test(text)) bad.push(`${p.analyst.id}: ${text}`);
    };
    openingPosts({ year: "2027", userTeams: ["Team 5"], ctx }).forEach(check);
    for (let i = 0; i < 100 && !s.done; i++) {
      const r = stepCpu(s);
      s = r.state;
      // Every third pick made a slide or a jump, so those takes come up too.
      r.events.forEach((e) => {
        const v = [e.value, e.value, 30, -30, 12, -12][Math.floor(ctx.rand() * 6)];
        reactTo({ ...e, value: v }, ctx).forEach(check);
      });
    }
    for (let t = 1; t <= 12; t++) { const h = teamHaul(s, `Team ${t}`); check(gradeTake(h, ctx)); check(wrapPost(h, ctx)); }
  }
  applyDeskLines({});
  expect(bad.slice(0, 10)).toEqual([]);
  expect(Object.keys(voices).sort()).toEqual(["davin", "isaac", "makali", "wedraft"]);
});
