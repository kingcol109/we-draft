import { pageName } from "./suggestions";
import { community, groupsOf, matchesPosition, parseHeight, heightText, ageOf, NBA_TEAMS } from "./constants";
import { orderPlayers, rankPlayers } from "./board";
import { lotteryField, drawLottery, buildPicks, mulberry32, slotsOf, DEFAULT_LIMITS } from "./draftOrder";
import { rulesFor, settled2027 } from "./pickRules";
import { PICK_VALUES, createSim, cpuChoice, makePick, isDone } from "./sim";
import { HOOPS_TRADES, hoopsMinds, hoopsSimData, simBoard } from "./simData";
import { groupNbaRoster } from "./nbaRoster";
import { initSim, stepCpu, isUserOnClock, currentPick, withOffers, chooseCpuPick, evaluateProposal, counterOffer, applyProposal, acceptOffer, teamHaul, pickWorth, makePick as draft } from "../../utils/draftSim/engine";
import { teamNamer } from "../../utils/draftSim/data";

// The 30 real teams, 15 a conference, better record = better seed.
const standings = NBA_TEAMS.map((t, i) => {
  const seed = (i % 15) + 1;
  const wins = 62 - seed * 3 - (i >= 15 ? 1 : 0);
  return { abbr: t.abbr, conf: i < 15 ? "East" : "West", seed, wins, losses: 82 - wins, pct: wins / 82 };
});
const field = lotteryField(standings);
const player = (id, avg, pot = null, Positions = ["PG"]) => ({ id, First: id, Last: id, Positions, com: { avg, pot } });

test("positions: groups, drill-downs, and the API's broad position until set", () => {
  expect(groupsOf({ Positions: ["SG", "SF"] })).toEqual(["G", "F"]);
  expect(groupsOf({ Positions: [], PosGroup: "F" })).toEqual(["F"]);
  expect(matchesPosition({ Positions: ["SG", "SF"] }, "F")).toBe(true);
  expect(matchesPosition({ Positions: ["SG", "SF"] }, "PG")).toBe(false);
  expect(matchesPosition({ Positions: [], PosGroup: "C" }, "C")).toBe(true);
});

test("community grade and potential average every evaluation; Watchlist isn't scored", () => {
  const c = community([{ grade: "First Overall", potential: "A+" }, { grade: "Lottery", potential: "A-" }, { grade: "Watchlist", potential: "" }]);
  expect(c).toMatchObject({ grade: "Top 5", potential: "A", count: 3 });
  expect(community([{ grade: "Watchlist" }]).grade).toBe("Watchlist");
  expect(community([]).grade).toBe(null);
});

test("heights and ages", () => {
  expect(parseHeight("6'7")).toBe(79); expect(parseHeight('6\'7.5"')).toBe(79.5); expect(parseHeight("81")).toBe(81); expect(parseHeight("tall")).toBe(null);
  expect(heightText(79.5)).toBe("6'7½\"");
  expect(ageOf("2008-01-10", new Date(2027, 0, 9))).toBe(18);
});

test("board: by grade, then hand order with new players slotted in by grade", () => {
  const ps = [player("a", 3), player("b", 1), player("c", null), player("d", 1, 2)];
  expect(orderPlayers(ps).map((p) => p.id)).toEqual(["d", "b", "a", "c"]);
  expect(orderPlayers(ps, ["a", "b", "gone"]).map((p) => p.id)).toEqual(["d", "a", "b", "c"]);
  expect(rankPlayers([player("x", 1), player("y", 1, null, ["C"]), player("z", 2)]).map((p) => p.posRank)).toEqual([1, 1, 2]);
});

test("3-2-1 lottery: 16 teams, 37 balls", () => {
  expect(field.lottery).toHaveLength(16);
  expect(field.playoffs).toHaveLength(14);
  expect(field.lottery.reduce((n, t) => n + t.balls, 0)).toBe(37);
  expect(field.lottery.filter((t) => t.relegated).map((t) => t.balls)).toEqual([2, 2, 2]);
  expect(field.lottery.filter((t) => t.balls === 1)).toHaveLength(2);
});

test("lottery draws: complete, relegated teams by No. 12, limits kept, odds right", () => {
  const relegated = field.lottery.filter((t) => t.relegated).map((t) => t.abbr);
  const limited = field.lottery.filter((t) => t.balls === 3).map((t) => t.abbr);
  const limits = { noFirst: [limited[0]], noTop5: [limited[1]] };
  let firsts = 0;
  for (let i = 0; i < 4000; i++) {
    const order = drawLottery(field.lottery, mulberry32(i), limits);
    expect(new Set(order).size).toBe(16);
    relegated.forEach((t) => expect(order.indexOf(t)).toBeLessThan(12));
    expect(order[0]).not.toBe(limited[0]);
    expect(order.slice(0, 5)).not.toContain(limited[1]);
    if (order[0] === limited[2]) firsts++;
  }
  // 3 balls of the 31 left once those two are out of the No. 1 draw.
  expect(firsts / 4000).toBeGreaterThan(0.08);
  expect(firsts / 4000).toBeLessThan(0.115);
});

// The NBA's "Illustrative Odds Distribution" (May 28, 2026), whole percents, by
// kind of team: picks 1–16, then Top-3, Top-5, Top-10 and the average pick.
const NBA_ODDS = {
  "three worst": [5.4, 5, 6, 6, 6, 6, 6, 6, 6, 8, 14, 25, 0, 0, 0, 0, 16, 28, 61, 8.1],
  "other non-play-in": [8.1, 8, 8, 8, 8, 7, 7, 7, 7, 6, 4, 2, 7, 6, 5, 3, 24, 39, 73, 7.4],
  "9 and 10 seeds": [5.4, 5, 6, 6, 6, 6, 6, 6, 6, 6, 5, 2, 9, 9, 9, 7, 16, 28, 59, 9.1],
  "7 vs 8 losers": [2.7, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 2, 8, 10, 15, 27, 8, 15, 35, 11.7],
};
test("lottery odds match the NBA's published table, every cell", () => {
  const kind = (t) => (t.relegated ? "three worst" : t.balls === 3 ? "other non-play-in" : t.balls === 2 ? "9 and 10 seeds" : "7 vs 8 losers");
  const kinds = Object.fromEntries(field.lottery.map((t) => [t.abbr, kind(t)]));
  const size = {}; Object.values(kinds).forEach((k) => { size[k] = (size[k] || 0) + 1; });
  expect(size).toEqual({ "three worst": 3, "other non-play-in": 7, "9 and 10 seeds": 4, "7 vs 8 losers": 2 });
  const n = 60000; const rng = mulberry32(2027);
  const hits = Object.fromEntries(Object.keys(size).map((k) => [k, Array(16).fill(0)]));
  for (let i = 0; i < n; i++) drawLottery(field.lottery, rng).forEach((t, at) => { hits[kinds[t]][at]++; });
  const off = []; let worst = 0;
  Object.entries(hits).forEach(([k, h]) => {
    const pct = h.map((x) => (100 * x) / (n * size[k]));
    const top = (c) => pct.slice(0, c).reduce((a, b) => a + b, 0);
    [...pct, top(3), top(5), top(10), pct.reduce((a, x, i) => a + (x * (i + 1)) / 100, 0)].forEach((got, i) => {
      const gap = Math.abs(got - NBA_ODDS[k][i]);
      // Rounded to the whole percent (No. 1 and the average to a tenth), plus sampling.
      const room = i === 0 ? 0.25 : i === 19 ? 0.1 : 0.7;
      worst = Math.max(worst, gap / room);
      if (gap > room) off.push(`${k} column ${i + 1}: ${got.toFixed(2)} against ${NBA_ODDS[k][i]}`);
    });
  });
  console.log("closest call, share of the room allowed:", worst.toFixed(2));
  expect(off).toEqual([]);
});

test("lottery restrictions: a team's own pick, whoever holds it, and the No. 12 floor still holds", () => {
  const worst3 = field.lottery.filter((t) => t.relegated).map((t) => t.abbr);
  const limits = { noFirst: [worst3[0]], noTop5: [worst3[1], field.lottery[4].abbr] };
  const rng = mulberry32(9);
  for (let i = 0; i < 20000; i++) {
    const o = drawLottery(field.lottery, rng, limits);
    if (o[0] === limits.noFirst[0] || limits.noTop5.some((t) => o.indexOf(t) < 5) || worst3.some((t) => o.indexOf(t) > 11) || new Set(o).size !== 16) throw new Error(o.join(" "));
  }
});

test("picks: round 2 mirrors the lottery, owners and forfeits apply", () => {
  const lot = field.lottery.map((t) => t.abbr);
  const po = field.playoffs.map((t) => t.abbr);
  const picks = buildPicks(lot, po, { owners: { [`1_${lot[0]}`]: "SA" } });
  expect(picks).toHaveLength(60);
  expect(picks[0]).toMatchObject({ overall: 1, original: lot[0], team: "SA" });
  expect(picks[45].original).toBe(lot[0]);
  expect(picks[30].original).toBe(lot[15]);
  expect(picks[46].original).toBe(po[0]);
  expect(buildPicks(lot, po, { forfeited: [`2_${lot[15]}`] })).toHaveLength(59);
});

// Every first and second in Tankathon's full order on 2026-12-30: owner<original.
const TODAY = {
  1: "SAC NO<MIL OKC<LAC NO HOU<BKN MEM<UTAH WSH CHI LAC<TOR GS CHA IND HOU<PHX POR UTAH<CLE OKC NO<NY ORL TOR<DEN SA<ATL DET CHA<MIA MEM CHA<DAL PHX<MIN PHI BKN<HOU BOS MEM<LAL OKC<SA",
  2: "PHI<OKC CHI<CLE CHA<POR WSH<PHX NO<IND SAC<CHA WSH<GS TOR OKC<CHI NY<WSH WSH<BKN IND<UTAH POR<NO UTAH<LAC MIL SAC NY UTAH<ORL UTAH<DEN DET ATL NY<MIA CHA<MEM MIL<DAL POR<MIN PHI SA<HOU PHX<BOS NO<LAL MIA<SA",
};
const listed = Object.entries(TODAY).flatMap(([r, s]) => s.split(" ").map((x, i) => { const [team, original = team] = x.split("<"); return { round: +r, original, team, overall: (r - 1) * 30 + i + 1 }; }));
test("2027 pick rules: today's order gives all 60 picks to who Tankathon does", () => {
  const got = rulesFor("2027", slotsOf(listed));
  listed.forEach((p) => expect(`${p.round} ${p.original} > ${got[`${p.round}_${p.original}`] || p.original}`).toBe(`${p.round} ${p.original} > ${p.team}`));
});

const shuffled = (rng) => { const a = NBA_TEAMS.map((t) => t.abbr); for (let i = a.length - 1; i; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const own = (at, year, settled) => { const g = rulesFor(year, at, settled); return (k) => g[k] || k.slice(2); };
test("pick rules, any order: the protections and guarantees hold", () => {
  const rng = mulberry32(77);
  for (let n = 0; n < 3000; n++) {
    const [a, b] = [shuffled(rng), shuffled(rng)];
    const at = Object.fromEntries([...a.map((t, i) => [`1_${t}`, i + 1]), ...b.map((t, i) => [`2_${t}`, i + 31])]);
    const settled = settled2027(at);
    const s = (t) => at[`1_${t}`];
    [["2027", {}], ["2028", settled], ["2028", { DAL: false, MIA: false, DEN: false }]].forEach(([year, done]) => {
      const g = rulesFor(year, at, done);
      const bad = Object.entries(g).find(([k, v]) => !at[k] || !at[`1_${v}`]);
      if (bad) throw new Error(`${year}: ${bad.join(" > ")}`);
    });
    const o27 = own(at, "2027"); const o28 = own(at, "2028", settled);
    const count = (o, r, team) => NBA_TEAMS.filter((t) => o(`${r}_${t.abbr}`) === team).length;
    const ok = [
      (o27("1_DAL") === "DAL") === (s("DAL") <= 2), (o27("1_MIA") === "MIA") === (s("MIA") <= 14), (o27("1_LAL") === "LAL") === (s("LAL") <= 4),
      s("DEN") > 5 || o27("1_DEN") === "DEN", o27("1_SA") === (s("SA") <= 16 ? "SAC" : "OKC"), o27("1_NY") === (s("NY") <= 16 ? "BKN" : "NO"),
      count(o27, 1, "TOR") === 1, count(o27, 1, "UTAH") === 1, count(o27, 1, "LAC") === 1, count(o27, 1, "HOU") === 2, count(o27, 1, "SA") === 1,
      // 2028: RealGM's count of each team's firsts.
      ...["ATL", "CLE", "UTAH", "LAL", "SA", "NY", "PHX", "WSH", "MIL", "MIN", "DAL"].map((t) => count(o28, 1, t) === 1),
      count(o28, 1, "POR") === 2, count(o28, 1, "ORL") === 0, count(o28, 1, "BKN") === (s("PHI") <= 8 ? 1 : 2),
      o28("1_MIA") === (settled.MIA ? "MIA" : "CHA"), s("PHI") > 8 || s("LAC") < 17 || o28("1_PHI") === "PHI",
      count(o28, 1, "BOS") === (s("LAC") >= 17 ? 2 : 1),
      // Swap rights never leave the holder worse off.
      Math.min(...NBA_TEAMS.filter((t) => o28(`1_${t.abbr}`) === "WSH").map((t) => s(t.abbr))) <= s("WSH"),
      Math.min(...NBA_TEAMS.filter((t) => o28(`1_${t.abbr}`) === "OKC").map((t) => s(t.abbr))) <= s("OKC"),
    ];
    if (ok.includes(false)) throw new Error(`order ${a.join(" ")}: check ${ok.indexOf(false)}`);
  }
});

test("2028's Brooklyn–New York–Phoenix–Philadelphia split matches RealGM's wording in every order", () => {
  const teams = ["BKN", "NY", "PHX", "PHI"];
  const perms = (l) => (l.length < 2 ? [l] : l.flatMap((x) => perms(l.filter((y) => y !== x)).map((r) => [x, ...r])));
  perms(teams).forEach((order) => {
    const rest = NBA_TEAMS.map((t) => t.abbr).filter((t) => !teams.includes(t) && t !== "WSH");
    const line = [...rest.slice(0, 10), ...order, ...rest.slice(10), "WSH"]; // Philadelphia 9–30, Washington last
    const o = own(Object.fromEntries(line.flatMap((t, i) => [[`1_${t}`, i + 1], [`2_${t}`, i + 31]])), "2028");
    const thirds = order[2] === "PHI" && order.indexOf("NY") < 2;
    const brk = thirds ? [order[0], order[2]] : [order[0], order[1]];
    const trio = order.filter((t) => t !== "PHI");
    const ny = trio[2] === "NY" || order[3] === "PHI" ? trio[2] : trio[1];
    brk.forEach((t) => expect([order.join(), t, o(`1_${t}`)]).toEqual([order.join(), t, "BKN"]));
    expect(o(`1_${ny}`)).toBe("NY");
  });
});

test("picks set by hand win over the rules", () => {
  const lot = field.lottery.map((t) => t.abbr); const po = field.playoffs.map((t) => t.abbr);
  const at = (c) => buildPicks(lot, po, { year: "2027", ...c }).find((p) => p.round === 1 && p.original === "ATL").team;
  expect(at({})).toBe("SA");
  expect(at({ owners: { "1_ATL": "ATL" } })).toBe("ATL");
});

const board = rankPlayers(Array.from({ length: 75 }, (_, i) => player(`p${i + 1}`, 1 + i / 15, null, [["PG", "SF", "C", "SG", "PF"][i % 5]])));
const picks = () => buildPicks(drawLottery(field.lottery, mulberry32(5), DEFAULT_LIMITS), field.playoffs.map((t) => t.abbr));
const run = (seed) => { let s = createSim({ picks: picks(), board, seed }); while (!isDone(s)) s = makePick(s, cpuChoice(s)); return s; };

test("sim: 60 different players, the same from the same seed, close to the board", () => {
  const s = run(1);
  expect(new Set(s.picks.map((p) => p.playerId)).size).toBe(60);
  expect(run(1).picks).toEqual(s.picks);
  let miss = 0; let no1 = 0;
  for (let i = 0; i < 200; i++) {
    const r = run(i * 31);
    miss += r.picks.slice(0, 14).reduce((n, p) => n + Math.abs(r.byId[p.playerId].rank - p.overall), 0);
    if (r.picks[0].playerId === "p1") no1++;
  }
  expect(miss / (200 * 14)).toBeLessThan(4);
  expect(no1).toBeGreaterThan(110);
  expect(no1).toBeLessThan(200);
});

test("sim: a short board ends the draft early instead of breaking", () => {
  let s = createSim({ picks: picks(), board: board.slice(0, 8), seed: 1 });
  while (!isDone(s)) s = makePick(s, cpuChoice(s));
  expect(s.picks).toHaveLength(8);
});

// ── On football's Draft Sim engine ──
const full = board.map((p, i) => ({ ...p, Slug: p.id, PosGroup: "", com: { avg: p.com.avg, grade: "Lottery", potential: "A-", count: 2, strengths: [{ term: "Shot Creation" }], weaknesses: [] }, Stats: i ? null : { season: 2027, pts: 21.4, reb: 6 } }));
const data = hoopsSimData({ year: "2027", board: full, picks: picks(), next: picks(), seed: 1 });
const begin = (seed, userTeams = [], extra = {}) => initSim({ ...data, ...hoopsMinds(seed), userTeams, rounds: 2, seed, ...extra, cpuTrades: HOOPS_TRADES[extra.cpuTrades || "normal"] });
const play = (s, onUser) => {
  const events = [];
  while (!s.done) {
    if (isUserOnClock(s)) { const r = onUser ? onUser(s) : draft(s, chooseCpuPick(s).prospect.id); s = r.state; if (r.event) events.push(r.event); } else { const r = stepCpu(s); s = r.state; events.push(...r.events); }
  }
  return { s, events };
};

test("shared engine: 60 different players, repeatable, close to the board", () => {
  const { s } = play(begin(1));
  expect(new Set(s.picks.map((p) => p.selection)).size).toBe(60);
  expect(play(begin(1)).s.picks).toEqual(s.picks);
  let miss = 0; let no1 = 0;
  for (let i = 0; i < 60; i++) {
    const r = play(begin(i * 31)).s;
    miss += r.picks.slice(0, 14).reduce((n, p) => n + Math.abs(r.byId[p.selection].rank - p.overall), 0);
    if (r.picks[0].selection === "p1") no1++;
  }
  expect(miss / (60 * 14)).toBeLessThan(4);
  expect(no1).toBeGreaterThan(30);
  expect(no1).toBeLessThan(60);
});

test("shared engine: Variance None is the board, give or take the position push", () => {
  const { s } = play(begin(4, [], { variance: "none", cpuTrades: "off" }));
  s.picks.slice(0, 30).forEach((p) => expect(Math.abs(s.byId[p.selection].rank - p.overall)).toBeLessThanOrEqual(2));
});

test("trades: some CPU trades, more when frequent, none when off; the picks always add up", () => {
  const count = (cpuTrades) => Array.from({ length: 40 }, (_, i) => play(begin(i * 17 + 3, [], { cpuTrades }))).reduce((n, { s }) => {
    expect(s.picks).toHaveLength(60);
    expect(new Set(s.picks.map((p) => p.selection)).size).toBe(60);
    return n + s.trades.length;
  }, 0) / 40;
  const [off, normal, frequent] = ["off", "normal", "frequent"].map(count);
  console.log("CPU trades a draft:", { off, normal, frequent });
  expect(off).toBe(0);
  expect(normal).toBeGreaterThan(2);
  expect(normal).toBeLessThan(7);
  expect(frequent).toBeGreaterThan(normal * 1.4);
});

test("trades: the CPU's own counter offer is one it accepts, and the picks move", () => {
  const me = data.order[4].Traded || data.order[4].Team;
  let s = begin(9, [me], { cpuTrades: "off" });
  while (!isUserOnClock(s)) s = stepCpu(s).state;
  const at = currentPick(s);
  const them = s.picks[at.overall + 4].owner;
  expect(evaluateProposal(s, { give: [s.picks.filter((p) => p.owner === me).pop().overall], get: [at.overall + 5] }).accept).toBe(false);
  const deal = counterOffer(s, { team: me, partner: them, give: [at.overall], get: [] });
  expect(deal).toBeTruthy();
  const r = applyProposal(s, { team: me, partner: them, ...deal });
  expect(r.event).toBeTruthy();
  expect(currentPick(r.state).owner).toBe(them);
});

test("offers reach the user over a season of drafts, and can be accepted", () => {
  const seen = [];
  Array.from({ length: 30 }, (_, i) => i).forEach((i) => {
    const me = data.order[i].Traded || data.order[i].Team;
    play(begin(i, [me]), (s) => {
      const w = withOffers(s);
      seen.push(...w.offers);
      if (!w.offers.length) return draft(s, chooseCpuPick(s).prospect.id);
      const r = acceptOffer(w, w.offers[0]);
      expect(currentPick(r.state).owner).toBe(w.offers[0].team);
      return r;
    });
  });
  console.log("offers to the user, 30 drafts:", seen.length);
  expect(seen.length).toBeGreaterThan(5);
});

test("trade values: the user's chart, and the picks worth nothing stay last", () => {
  expect(data.chart[1]).toBe(1000);
  expect(data.chart[14]).toBe(82);
  expect(data.chart[31]).toBe(12);
  expect(pickWorth(begin(1), { overall: 60 })).toBeLessThan(1);
  expect(PICK_VALUES).toHaveLength(60);
  PICK_VALUES.slice(1).forEach((v, i) => expect(v).toBeLessThanOrEqual(PICK_VALUES[i]));
});

test("trades: 2028 picks are named, never numbered", () => {
  const future = Array.from({ length: 12 }, (_, i) => play(begin(i)).events).flat().filter((e) => e.type === "trade" && e.give.some((p) => p.future));
  expect(future.length).toBeGreaterThan(5);
  const ctx = { ...teamNamer(data.branding), year: "2027", rand: mulberry32(2) };
  future.forEach((e) => { const [p] = data.react(e, ctx); expect(p.lines[0]).toMatch(/a 2028 (first|second)/); expect(p.lines[0]).not.toMatch(/No\. 1\d{3}/); });
});

test("grades: value beats a reach", () => {
  const me = data.order[0].Traded || data.order[0].Team;
  const score = (id) => teamHaul(draft(begin(1, [me]), id).state, me).score;
  expect(score("p1")).toBeGreaterThan(score("p12"));
});

test("the Desk: We-Draft.com only, basketball only, no blanks", () => {
  const ctx = { ...teamNamer(data.branding), year: "2027", rand: mulberry32(2) };
  const { s, events } = play(begin(2, [], { cpuTrades: "frequent" }));
  const posts = [...data.opening, ...events.flatMap((e) => data.react(e, ctx))];
  expect(posts).toHaveLength(1 + events.length);
  posts.forEach((p) => {
    expect(p.analyst.id).toBe("wedraft");
    const text = [p.text, ...(p.lines || [])].join(" ");
    expect(text).not.toMatch(/undefined|null|NaN|NFL|quarterback|\{/);
  });
  data.league.teams.forEach((t) => { const take = data.gradeTake(teamHaul(s, t)); expect(take?.text || "").not.toMatch(/undefined|NaN/); });
});

test("sim prospects carry their own card, badge and position rank", () => {
  const [p] = simBoard(rankPlayers([{ ...player("a", 1, 1, ["PG", "SG"]), Height: 79.5, Weight: 205, Slug: "a-2027", com: { avg: 1, grade: "First Overall", potential: "A+" }, Stats: { season: 2027, pts: 20, reb: 5.25 } }]));
  expect(p).toMatchObject({ Position: "PG/SG", posRankText: "G1", height: "6'7½\"", badge: { label: "First Overall", short: "NO. 1" } });
  expect(p.card.tiles).toEqual([["PTS", "20.0"], ["REB", "5.3"]]);
  expect(p.card.path).toBe("/hoops/player/a-2027");
  expect(data.positions.match(p, "SG")).toBe(true);
  expect(data.positions.match(p, "C")).toBe(false);
  expect(simBoard([player("z", null)])[0].badge).toBe(null);
});

test("NBA roster: by group, picks first, then experience", () => {
  const g = groupNbaRoster([{ fullName: "A", position: "G", experience: 2 }, { fullName: "B", position: "G", experience: 9 }, { fullName: "C", position: "PG/SG", rookie: {}, prospect: { group: "G" } }, { fullName: "D", position: "C", experience: 1 }]);
  expect(g.Guards.map((p) => p.fullName)).toEqual(["C", "B", "A"]);
  expect(Object.keys(g)).toEqual(["Guards", "Centers"]);
});

describe("Admin → To Do", () => {
  const { JOBS, leftFor, missingInfo } = require("./todo");
  const job = (k) => JOBS.find((j) => j.key === k);
  const full = { id: "a", Positions: ["PG"], Height: 76, Weight: 190, Birthday: "2008-01-01", Headshot: "x", School: "Duke", SchoolLogo: "y" };
  test("each job counts only the players still missing it", () => {
    const players = [full, { ...full, id: "b", Positions: [], Birthday: "" }];
    const mine = { a: { grade: "Watchlist", potential: "", evaluation: "  " } };
    expect(["grade", "potential", "evaluation", "position", "info"].map((k) => leftFor(job(k), players, mine))).toEqual([1, 2, 2, 1, 1]);
    expect(missingInfo(players[1])).toEqual(["birthday"]);
  });
  test("strengths and weaknesses need both", () => {
    expect(job("traits").done(full, { strengths: ["Shooting"], weaknesses: [] })).toBe(false);
    expect(job("traits").done(full, { strengths: ["Shooting"], weaknesses: ["Steals"] })).toBe(true);
  });
});

describe("Admin → Upkeep traits", () => {
  const { addTrait, deleteTrait, renameTrait, traitGroups, traitNames, withTraitNames } = require("./traits");
  const start = traitGroups(undefined);
  const evaluation = { strengths: ["speed", "motor"], weaknesses: ["steals"] };
  const shown = (groups) => withTraitNames(evaluation, traitNames(groups));
  test("starts with the three groups, no name or id used twice", () => {
    expect(start.map((g) => [g.name, g.traits.length])).toEqual([["Offense", 17], ["Defense", 15], ["Athletic / Physical", 13]]);
    expect(Object.keys(traitNames(start)).length).toBe(45);
    expect(new Set(Object.values(traitNames(start))).size).toBe(45);
  });
  test("a rename carries through to evaluations, and the old name is free again", () => {
    const renamed = renameTrait(start, "Athletic / Physical", "speed", " Top  Speed ");
    expect(shown(renamed).strengths).toEqual(["Top Speed", "Motor"]);
    const both = addTrait(renamed, "Athletic / Physical", "Speed");
    expect(both[2].traits[13]).toEqual({ id: "speed-2", name: "Speed" });
    expect(shown(both).strengths).toEqual(["Top Speed", "Motor"]);
  });
  test("a delete takes it off evaluations; adding it back restores them", () => {
    const gone = deleteTrait(start, "Defense", "steals");
    expect(shown(gone).weaknesses).toEqual([]);
    expect(shown(addTrait(gone, "Defense", "Steals")).weaknesses).toEqual(["Steals"]);
  });
  test("refuses blanks, repeats in any group, and renaming a deleted one", () => {
    expect(() => addTrait(start, "Offense", "  ")).toThrow("Type a name");
    expect(() => addTrait(start, "Offense", "rim protection")).toThrow("already in Defense");
    expect(() => renameTrait(deleteTrait(start, "Offense", "driving"), "Offense", "driving", "Slashing")).toThrow("already deleted");
    expect(renameTrait(start, "Offense", "driving", "DRIVING")[0].traits[4].name).toBe("DRIVING");
  });
});

test("a suggestion names the page it came from", () => {
  const players = [{ Slug: "sam-lee", First: "Sam", Last: "Lee" }];
  expect(pageName("/hoops")).toBe("Hoops home");
  expect(pageName("/hoops/board/2027/G")).toBe("2027 G Board");
  expect(pageName("/hoops/player/sam-lee?x=1", players)).toBe("Sam Lee");
  expect(pageName("/hoops/player/gone", players)).toBe("gone");
  expect(pageName("/hoops/admin")).toBe("Admin: To Do");
});
