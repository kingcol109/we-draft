// src/utils/prospectSim/stats.js — his last college season and his stock
// trend (Prospect Sim). The desk, the phone, the event deck and his
// Profile all talk about these (user, 2026-12-19: "much more centered
// around player stats as well as trends").
//
//   seasonStats(run)  his final college season, by position, from his
//                     ratings and storyline (seeded — the same every time)
//   statText(run)     "68 catches, 1,042 yards, 9 TD"
//   trendOf(game)     where his stock's been heading, week to week
//   talkVars(game)    every {variable} the lines can use
import { makeRng, POSITIONS, ovrOf, projection } from "./core.js";

const fmt = (n) => Number(n).toLocaleString("en-US");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ── His last season. q: how good he is (0 = a backup, 1 = an All-American).
export function seasonStats(run) {
  const rng = makeRng(run.seed + 8081);
  const q = clamp((ovrOf(run) - 55) / 32, 0, 1.15);
  const story = run.storyline;
  const games = story === "injuryComeback" ? rng.int(6, 9) : rng.int(12, 14);
  const boost = story === "smallSchool" ? 1.25 : story === "rawAthlete" ? 0.8 : 1;
  const s = (lo, hi) => Math.round((lo + (hi - lo) * q) * boost * (games / 13) * rng.range(0.88, 1.12));
  const pos = run.player.pos;
  let line;
  if (pos === "QB") {
    const att = s(260, 470);
    const pct = clamp(0.56 + q * 0.12 + rng.range(-0.03, 0.03), 0.5, 0.74);
    line = { att, cmp: Math.round(att * pct), passYds: Math.round(att * (6.4 + q * 2.6)), passTd: s(10, 38), int: Math.max(2, Math.round(14 - q * 9 + rng.range(-2, 2))), rushYds: s(40, 420) };
  } else if (pos === "RB") {
    const car = s(110, 270);
    line = { car, rushYds: Math.round(car * (4.3 + q * 2.4)), rushTd: s(4, 19), rec: s(8, 38), recYds: s(60, 380) };
  } else if (pos === "WR" || pos === "TE") {
    const te = pos === "TE" ? 0.62 : 1;
    const rec = Math.round(s(30, 96) * te);
    line = { rec, recYds: Math.round(rec * (11.5 + q * 5 + rng.range(-1.5, 1.5))), recTd: Math.round(s(3, 15) * te) };
  } else if (["OT", "OG", "C"].includes(pos)) {
    line = { starts: games, snaps: games * rng.int(62, 74), sacksAllowed: Math.max(0, Math.round(4.5 - q * 4 + rng.range(-1, 1))), pressures: Math.max(2, Math.round(22 - q * 16 + rng.range(-3, 3))) };
  } else if (pos === "EDGE" || pos === "DL") {
    const edge = pos === "EDGE" ? 1 : 0.65;
    line = { tkl: s(22, 52), tfl: s(5, 19), sacks: Math.round(s(2.5, 14) * edge * 2) / 2, hurries: Math.round(s(10, 42) * edge) };
  } else if (pos === "LB") {
    line = { tkl: s(55, 128), tfl: s(4, 15), sacks: Math.round(s(1, 7) * 2) / 2, pd: s(1, 7) };
  } else {
    line = { tkl: s(28, 74), int: s(0, 6), pd: s(4, 17) };
  }
  return { games, ...line };
}

// The headline stats: [{ k, label, value, text }] — the first is the big one.
export function statBits(run) {
  const st = seasonStats(run);
  const pos = run.player.pos;
  const b = (k, label, value, text) => ({ k, label, value, text });
  if (pos === "QB") return [b("passYds", "PASS YDS", fmt(st.passYds), `${fmt(st.passYds)} passing yards`), b("passTd", "TD", st.passTd, `${st.passTd} touchdown passes`), b("int", "INT", st.int, `${st.int} interceptions`), b("pct", "CMP%", `${Math.round((st.cmp / st.att) * 1000) / 10}%`, `${Math.round((st.cmp / st.att) * 100)}% completions`)];
  if (pos === "RB") return [b("rushYds", "RUSH YDS", fmt(st.rushYds), `${fmt(st.rushYds)} rushing yards`), b("rushTd", "TD", st.rushTd, `${st.rushTd} touchdowns`), b("ypc", "YPC", (st.rushYds / st.car).toFixed(1), `${(st.rushYds / st.car).toFixed(1)} yards a carry`), b("rec", "REC", st.rec, `${st.rec} catches`)];
  if (pos === "WR" || pos === "TE") return [b("recYds", "REC YDS", fmt(st.recYds), `${fmt(st.recYds)} receiving yards`), b("rec", "REC", st.rec, `${st.rec} catches`), b("recTd", "TD", st.recTd, `${st.recTd} touchdowns`), b("ypr", "YPR", (st.recYds / Math.max(1, st.rec)).toFixed(1), `${(st.recYds / Math.max(1, st.rec)).toFixed(1)} yards a catch`)];
  if (["OT", "OG", "C"].includes(pos)) return [b("sacksAllowed", "SACKS ALLOWED", st.sacksAllowed, `${st.sacksAllowed} sack${st.sacksAllowed === 1 ? "" : "s"} allowed`), b("snaps", "SNAPS", fmt(st.snaps), `${fmt(st.snaps)} snaps`), b("pressures", "PRESSURES", st.pressures, `${st.pressures} pressures allowed`), b("starts", "STARTS", st.starts, `${st.starts} starts`)];
  if (pos === "EDGE" || pos === "DL") return [b("sacks", "SACKS", st.sacks, `${st.sacks} sacks`), b("tfl", "TFL", st.tfl, `${st.tfl} tackles for loss`), b("hurries", "HURRIES", st.hurries, `${st.hurries} QB hurries`), b("tkl", "TKL", st.tkl, `${st.tkl} tackles`)];
  if (pos === "LB") return [b("tkl", "TKL", st.tkl, `${st.tkl} tackles`), b("tfl", "TFL", st.tfl, `${st.tfl} tackles for loss`), b("sacks", "SACKS", st.sacks, `${st.sacks} sacks`), b("pd", "PD", st.pd, `${st.pd} pass breakups`)];
  return [b("int", "INT", st.int, `${st.int} interception${st.int === 1 ? "" : "s"}`), b("pd", "PD", st.pd, `${st.pd} pass breakups`), b("tkl", "TKL", st.tkl, `${st.tkl} tackles`)];
}
export function statText(run) {
  const bits = statBits(run);
  return bits.slice(0, 3).map((x) => x.text).join(", ");
}

// ── The trend: his rank at the end of each week (game.rankLog, plus now).
// → { dir: "up" | "down" | "flat", streak (weeks in a row that way), moved
//    (spots over the streak, + = up), sinceStart (+ = up), best, worst }
export function trendOf(g) {
  const log = [...(g.rankLog || []), g.stock.rank];
  const start = g.stock.start ?? log[0];
  let streak = 0;
  let moved = 0;
  let dir = "flat";
  for (let i = log.length - 1; i > 0; i--) {
    const d = log[i - 1] - log[i];
    const w = d > 0 ? "up" : d < 0 ? "down" : "flat";
    if (w === "flat") break;
    if (dir === "flat") dir = w;
    if (w !== dir) break;
    streak += 1;
    moved += d;
  }
  return { dir, streak, moved, sinceStart: start - g.stock.rank, best: Math.min(...log), worst: Math.max(...log) };
}
export function trendText(g) {
  const t = trendOf(g);
  if (t.dir === "flat" || !t.streak) return t.sinceStart > 0 ? `up ${t.sinceStart} spots since declaring` : t.sinceStart < 0 ? `down ${-t.sinceStart} spots since declaring` : "holding steady";
  const weeks = t.streak === 1 ? "this week" : `${t.streak} straight weeks`;
  return t.dir === "up" ? `up ${t.moved} spots ${t.streak === 1 ? "this week" : `over ${weeks}`}` : `down ${-t.moved} spots ${t.streak === 1 ? "this week" : `over ${weeks}`}`;
}

// Every {variable} a desk line, text or event can use.
export function talkVars(g) {
  const bits = statBits(g);
  const t = trendOf(g);
  const pr = projection(g.stock.rank);
  return {
    statLine: statText(g), stat1: bits[0]?.text, stat2: bits[1]?.text, stat3: bits[2]?.text,
    trend: trendText(g), streak: t.streak, moved: Math.abs(t.moved), sinceStart: Math.abs(t.sinceStart),
    rank: g.stock.rank, round: pr.round ? `Round ${pr.round}` : "undrafted", games: seasonStats(g).games,
    posWord: (POSITIONS[g.player.pos]?.label || g.player.pos).toLowerCase(),
  };
}
