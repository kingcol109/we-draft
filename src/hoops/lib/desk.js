// src/hoops/lib/desk.js — the Hoops sim's Desk: We-Draft.com alone, posting
// each pick and trade. Football's analysts and their lines stay in football.
import { ANALYSTS } from "../../utils/draftSim/analysts";
import { pickName } from "../../utils/draftSim/engine";
import { GROUP_NAMES } from "./constants";

const HOUSE = ANALYSTS.find((a) => a.id === "wedraft");
const NAMES = { PG: "point guard", SG: "shooting guard", SF: "small forward", PF: "power forward", C: "center", G: "guard", F: "forward" };
const posName = (p) => NAMES[p.Positions?.[0]] || NAMES[p.group] || "player";
const any = (list, rand) => list[Math.floor(rand() * list.length) % list.length];
// "Three-Point Shooting" → "three-point shooting", "Basketball IQ" → "basketball IQ".
const lower = (t) => t.replace(/[^\s-]+/g, (w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase()));
const an = (word) => (/^[aeiou8]/i.test(word) ? "an" : "a");
const one = (n) => Number(n).toFixed(1);

export const openingPosts = (year) => [{ analyst: HOUSE, text: `The ${year} NBA Draft Sim is live.`, lines: ["The order is set, and the first team is on the clock."], delay: 0 }];

// The one fact under a pick, the most telling first; the last two take turns.
export function pickFact(e, ctx) {
  const p = e.prospect;
  const n = e.pick.overall;
  const nick = ctx.nickname(e.team);
  if (n === 1) return `${p.First} ${p.Last} is the first pick of the ${ctx.year} NBA Draft.`;
  if (e.value >= Math.max(5, n * 0.2)) return any([`${p.Last} was No. ${p.rank} on our board. The ${nick} got him at ${n}.`, `That's ${e.value} spots of value: we had ${p.Last} at No. ${p.rank}.`], ctx.rand);
  if (-e.value >= Math.max(6, n * 0.3)) return any([`${p.Last} went ${-e.value} spots ahead of our board, where he was No. ${p.rank}.`, `We had ${p.Last} at No. ${p.rank}. The ${nick} didn't wait.`], ctx.rand);
  if (p.positionRank === 1) return `${p.Last} was the top-ranked ${NAMES[p.group]} on our board.`;
  const facts = [];
  if (p.strengths[0] && p.weaknesses[0]) facts.push(`Evaluators like his ${lower(p.strengths[0])}. The question is his ${lower(p.weaknesses[0])}.`);
  else if (p.strengths[0]) facts.push(`Evaluators point to his ${lower(p.strengths[0])} first.`);
  if (["A+", "A"].includes(p.potential)) facts.push(`Evaluators see ${an(p.potential)} ${p.potential} ceiling.`);
  if (p.line?.pts != null && p.line?.reb != null) facts.push(`He's averaging ${one(p.line.pts)} points and ${one(p.line.reb)} rebounds${p.School ? ` for ${p.School}` : ""}.`);
  if (!facts.length && p.positionRank) facts.push(`${p.Last} was No. ${p.positionRank} among ${GROUP_NAMES[p.group].toLowerCase()} on our board.`);
  return facts.length ? any(facts, ctx.rand) : "";
}

export function deskReact(e, ctx) {
  if (e.type === "trade") {
    const send = e.give.map((p) => (p.future ? `a ${p.year} ${p.round === 1 ? "first" : "second"}` : pickName(p)));
    return [{ analyst: HOUSE, text: `TRADE · The ${ctx.nickname(e.to)} move up to No. ${e.pick.overall}`, lines: [`The ${ctx.nickname(e.from)} get ${send.length > 1 ? `${send.slice(0, -1).join(", ")} and ${send[send.length - 1]}` : send[0]} back.`], delay: HOUSE.delay }];
  }
  const p = e.prospect;
  const fact = pickFact(e, ctx);
  return [{
    analyst: HOUSE, text: `Pick ${e.pick.overall}: ${p.First} ${p.Last}, ${posName(p)}`, lines: fact ? [fact] : [], delay: HOUSE.delay,
    card: {
      id: p.id, first: p.First, last: p.Last, pos: p.Position, posRankOf: p.group, school: p.School, logo: p.logoDark || p.logo, year: ctx.year,
      pick: e.pick.overall, round: e.pick.round, via: e.pick.via || null, team: e.team, teamName: ctx.teamName(e.team), nick: ctx.nickname(e.team),
      rank: p.rank, posRank: p.positionRank, badge: p.badge, grade: p.badge?.label || "", height: p.height, weight: p.weight, strengths: p.strengths.slice(0, 3),
    },
  }];
}

// We-Draft.com's line on a report card.
export function gradeTake(haul) {
  if (!haul.rows.length) return null;
  const gap = (r) => r.pick.overall - r.prospect.rank;
  const best = [...haul.rows].sort((a, b) => gap(b) - gap(a))[0];
  const worst = [...haul.rows].sort((a, b) => gap(a) - gap(b))[0];
  const said = (r) => `${r.prospect.First} ${r.prospect.Last} at No. ${r.pick.overall}`;
  const text = gap(best) >= 3 ? `${said(best)} is the best value here: he was No. ${best.prospect.rank} on our board.`
    : gap(worst) <= -5 ? `${said(worst)} is what holds this back: he was No. ${worst.prospect.rank} on our board.`
      : `Every pick landed close to our board, starting with ${said(haul.rows[0])}.`;
  return { analyst: HOUSE, text };
}
