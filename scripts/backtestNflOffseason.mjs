// scripts/backtestNflOffseason.mjs
//
// Scores the NFL Offseason Sim (src/utils/offseasonSim/) against real past
// offseasons. For each season played (default 2023, 2024, 2025) it builds
// the pool as it stood at that season's end (scripts/lib/nflOffseasonPool.mjs
// — same code as this year's pool), runs the sim (periodic, every club CPU,
// several seeds), and compares every expiring player's sim outcome with what
// he really did the next league year (Over The Cap's contract history):
//   - stayed / moved / unsigned rates by rating band (and for ERFAs / RFAs),
//   - money: sim APY ÷ real APY for players who signed in both,
//   - his opening ask ÷ real APY (the ask model alone),
//   - years and guarantees, total free-agent spending, the biggest deals.
// --fit grid-searches the ask model's knobs (marketHeat, marketCurve,
// ageDecay) against the real APYs and prints the best — copy them into
// src/utils/offseasonSim/config.js. Reads public nflverse files only;
// writes nothing but its download cache.
//
// Run:
//   node scripts/backtestNflOffseason.mjs                        3 seasons × 3 seeds
//   node scripts/backtestNflOffseason.mjs --seasons 2024,2025   seasons played
//   node scripts/backtestNflOffseason.mjs --seeds 5
//   node scripts/backtestNflOffseason.mjs --fit                  fit the ask model first
//   node scripts/backtestNflOffseason.mjs --set marketCurve=1.2,ageDecay=0.09   try knobs
//   node scripts/backtestNflOffseason.mjs --deals 30             list the 30 biggest real deals
//   node scripts/backtestNflOffseason.mjs --cache DIR            keep the downloads in DIR
import path from "node:path";
import os from "node:os";
import { registerHooks } from "node:module";
import { makeLoader, loadSources, buildPool, outcomesOf, teamOf } from "./lib/nflOffseasonPool.mjs";

// The sim's source uses extensionless imports (webpack's style): resolve
// them as .js, and don't nag about the ES module syntax in a typeless package.
registerHooks({
  resolve(spec, ctx, next) {
    if (/^\.\.?\//.test(spec) && !/\.[cm]?js$/.test(spec) && ctx.parentURL?.includes("/src/")) return next(`${spec}.js`, ctx);
    return next(spec, ctx);
  },
});
process.removeAllListeners("warning");
const E = await import("../src/utils/offseasonSim/engine.js");
const { DEFAULT_CONFIG } = await import("../src/utils/offseasonSim/config.js");
const V = await import("../src/utils/offseasonSim/value.js");

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const SEASONS = (opt("--seasons") || "2023,2024,2025").split(",").map(Number);
const SEEDS = Number(opt("--seeds")) || 3;
const DEALS = Number(opt("--deals")) || 0;
const CACHE = opt("--cache") || path.join(os.tmpdir(), "wd-nflverse");
const SET = Object.fromEntries((opt("--set") || "").split(",").filter(Boolean).map((kv) => { const [k, v] = kv.split("="); return [k, Number(v)]; }));

const pct = (n) => `${Math.round(n * 100)}%`.padStart(4);
const med = (l) => { if (!l.length) return NaN; const s = l.slice().sort((a, b) => a - b); return s[s.length >> 1]; };
const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN);
// Typical miss: the median of |ln(sim ÷ real)|, as a percentage.
const miss = (l) => `${Math.round((Math.exp(med(l.map(Math.abs))) - 1) * 100)}%`.padStart(4);
const bias = (l) => { const m = Math.exp(med(l)) - 1; return `${m >= 0 ? "+" : ""}${Math.round(m * 100)}%`.padStart(5); };
const BANDS = [["85+", 85, 200], ["78-84", 78, 85], ["70-77", 70, 78], ["62-69", 62, 70], ["<62", 0, 62]];
const bandOf = (r) => BANDS.find(([, lo, hi]) => r >= lo && r < hi)[0];

async function loadSeason(loader, season) {
  const src = await loadSources(loader, season);
  const pool = buildPool(src, { season });
  const outcomes = outcomesOf(pool);
  const picks = (await loader.draftPicks()).filter((d) => Number(d.season) === season + 1).map((d) => ({ Pick: Number(d.pick), Team: teamOf(d.team) }));
  const C = pool.doc.cols;
  const data = { ...pool.doc, rows: pool.doc.rows.map((r) => Object.fromEntries(C.map((c, i) => [c, r[i]]))), order: picks };
  return { season, data, outcomes };
}

// The ask model alone: every expiring UFA who signed a real veteran deal
// (no tenders or tags; not both at the minimum) — ln(ask ÷ real APY). The
// sim is set up once a season; asks are recomputed per knob setting.
const KNOBS = ["marketHeat", "marketCurve", "ageDecay", "anchor"];
function askCases(S, config) {
  const st = E.initOffseason(S.data, { seed: 1, config });
  const cases = [];
  Object.values(st.players).forEach((p) => {
    const o = S.outcomes[p.id];
    if (!o || o.type === "none" || p.rights || ["RFA", "ERFA", "Franchise", "Transition"].includes(o.type) || !(o.apy > 0)) return;
    cases.push({ p, o });
  });
  return { st, cases };
}
function askErrors(prep, knobs) {
  const { st, cases } = prep;
  const ctx = { ...st.ctx, cfg: { ...st.cfg, ...knobs } };
  const floor = st.cfg.minSalary[5] * 1.05;
  const out = [];
  cases.forEach(({ p, o }) => {
    const ask = V.worthOf(ctx, p.pos, p.proj, p.age, p.exp, V.anchorOf(st.cfg, p));
    if (o.apy <= floor && ask <= floor) return;
    out.push({ e: Math.log(ask / o.apy), band: bandOf(p.proj) });
  });
  return out;
}

function fit(seasons) {
  const preps = seasons.map((S) => askCases(S, SET));
  // Every rating band counts the same (the money is at the top, the
  // numbers at the bottom): its typical miss + half its bias.
  const score = (errs) => {
    let s = 0, n = 0;
    BANDS.forEach(([b]) => {
      const l = errs.filter((x) => x.band === b).map((x) => x.e);
      if (l.length < 20) return;
      s += med(l.map(Math.abs)) + 0.5 * Math.abs(med(l));
      n += 1;
    });
    return s / n;
  };
  const errsOf = (k) => preps.flatMap((pr) => askErrors(pr, k));
  let best = null;
  for (let heat = 0.7; heat <= 1.41; heat += 0.05) {
    for (let curve = 1; curve <= 6.01; curve += 0.25) {
      for (let decay = 0; decay <= 0.201; decay += 0.025) {
        for (let anchor = 0; anchor <= 0.71; anchor += 0.1) {
          const k = { marketHeat: heat, marketCurve: curve, ageDecay: decay, anchor };
          const errs = errsOf(k);
          const s = score(errs);
          if (!best || s < best.score) best = { score: s, k, errs };
        }
      }
    }
  }
  const k = Object.fromEntries(KNOBS.map((n) => [n, Math.round(best.k[n] * 100) / 100]));
  const e = best.errs.map((x) => x.e);
  console.log(`\nbest ask model: ${KNOBS.map((n) => `${n} ${k[n]}`).join(", ")} — typical miss ${miss(e)}, bias ${bias(e)} (n ${e.length}); by band ${BANDS.map(([b]) => { const l = best.errs.filter((x) => x.band === b).map((x) => x.e); return `${b} ${miss(l).trim()} ${bias(l).trim()}`; }).join(" | ")}`);
  return k;
}

// One sim to the end, every club CPU.
function simulate(data, seed, config) {
  let st = E.initOffseason(data, { seed, config, mode: "periodic" });
  st = E.endResign(st);
  while (st.phase === "fa") st = E.endWindow(st);
  return st;
}

function report(seasons, config) {
  const rows = []; // { band, rights, real, sim, p, o }
  const money = { all: [], byPos: {}, byBand: {} };
  const yrs = { real: [], sim: [] }, gtd = { real: [], sim: [] };
  const spend = { real: 0, sim: 0 };
  const asks = [];
  const deals = [];
  seasons.forEach((S) => {
    asks.push(...askErrors(askCases(S, config), {}).map((x) => x.e));
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const st = simulate(S.data, seed * 7919 + S.season, config);
      Object.values(st.players).forEach((p) => {
        const o = S.outcomes[p.id];
        if (!o) return;
        const real = o.type === "none" ? "none" : o.same ? "stay" : "move";
        const sim = p.status === "resigned" ? "stay" : p.status === "signed" ? (p.to === p.from ? "stay" : "move") : "none";
        rows.push({ band: bandOf(p.proj), rights: p.rights || "ufa", real, sim, tender: !!p.deal?.tender, realTender: o.type === "RFA" || o.type === "ERFA" });
        if (real !== "none" && sim !== "none" && o.apy > 0 && p.deal?.apy > 0) {
          const e = Math.log(p.deal.apy / o.apy);
          money.all.push(e);
          (money.byPos[p.pos] ||= []).push(e);
          (money.byBand[bandOf(p.proj)] ||= []).push(e);
          const b = bandOf(p.proj);
          yrs.real.push(o.yrs); yrs.sim.push(p.deal.yrs);
          gtd.real.push(o.gtd); gtd.sim.push(p.deal.gtd ?? 0);
          ((yrs.band ||= {})[b] ||= { r: [], s: [], gr: [], gs: [] });
          yrs.band[b].r.push(o.yrs); yrs.band[b].s.push(p.deal.yrs); yrs.band[b].gr.push(o.gtd); yrs.band[b].gs.push(p.deal.gtd ?? 0);
        }
        if (real === "move") spend.real += o.apy / SEEDS;
        if (sim === "move") spend.sim += p.deal.apy / SEEDS;
        if (seed === 1 && o.apy) deals.push({ season: S.season + 1, p, o, sim: p.status === "resigned" || p.status === "signed" ? `${p.to} ${money$(p.deal.apy)} × ${p.deal.yrs}` : p.status });
      });
    }
  });

  const rate = (list, k) => (list.length ? list.filter((x) => x === k).length / list.length : 0);
  console.log(`\n── Where expiring players went (real vs sim, ${seasons.length} offseasons × ${SEEDS} seeds) ──`);
  console.log("band     n/yr   stayed real/sim   moved real/sim   unsigned real/sim");
  const line = (label, list) => {
    const n = list.length / SEEDS / seasons.length;
    const R = list.map((x) => x.real), M = list.map((x) => x.sim);
    console.log(`${label.padEnd(8)} ${String(Math.round(n)).padStart(4)}   ${pct(rate(R, "stay"))} / ${pct(rate(M, "stay"))}       ${pct(rate(R, "move"))} / ${pct(rate(M, "move"))}      ${pct(rate(R, "none"))} / ${pct(rate(M, "none"))}`);
  };
  const ufa = rows.filter((r) => r.rights === "ufa");
  BANDS.forEach(([b]) => line(b, ufa.filter((r) => r.band === b)));
  line("UFA all", ufa);
  ["rfa", "erfa"].forEach((k) => {
    const l = rows.filter((r) => r.rights === k);
    line(k.toUpperCase(), l);
    BANDS.slice(1).forEach(([b]) => { const lb = l.filter((r) => r.band === b); if (lb.length >= SEEDS * 5) line(`  ${b}`, lb); });
    console.log(`         tendered: real ${pct(rate(l.map((r) => r.realTender), true))}, sim ${pct(rate(l.map((r) => r.tender), true))}`);
  });

  console.log("\n── Money: sim APY ÷ real APY (signed in both) ──");
  console.log(`all: typical miss ${miss(money.all)}, bias ${bias(money.all)} (n ${money.all.length})   ask alone: typical miss ${miss(asks)}, bias ${bias(asks)} (n ${asks.length})`);
  console.log("by band: " + BANDS.map(([b]) => money.byBand[b] ? `${b} ${miss(money.byBand[b])}${bias(money.byBand[b])}` : "").join(" | "));
  console.log("by pos:  " + Object.entries(money.byPos).map(([p, l]) => `${p} ${miss(l)}${bias(l)}`).join(" | "));
  console.log(`years: real avg ${mean(yrs.real).toFixed(2)}, sim ${mean(yrs.sim).toFixed(2)}   guaranteed share: real ${pct(mean(gtd.real))}, sim ${pct(mean(gtd.sim))}`);
  console.log("by band (years real/sim, gtd real/sim): " + BANDS.map(([b]) => { const x = yrs.band?.[b]; return x ? `${b} ${mean(x.r).toFixed(1)}/${mean(x.s).toFixed(1)} ${pct(mean(x.gr)).trim()}/${pct(mean(x.gs)).trim()}` : ""; }).join(" | "));
  // Real contract lengths and guarantees by band × age (what yearsWanted /
  // gtdExpect in the sim should match).
  const AGES = [["≤26", 0, 27], ["27-29", 27, 30], ["30-32", 30, 33], ["33+", 33, 99]];
  const cell = {};
  seasons.forEach((S) => {
    const st = E.initOffseason(S.data, { seed: 1, config });
    Object.values(st.players).forEach((p) => {
      const o = S.outcomes[p.id];
      if (!o || o.type === "none" || p.rights || !(o.yrs > 0)) return;
      const a = AGES.find(([, lo, hi]) => (p.age ?? 27) >= lo && (p.age ?? 27) < hi)[0];
      ((cell[bandOf(p.proj)] ||= {})[a] ||= []).push(o);
    });
  });
  console.log("real years (gtd) by band × age: " + BANDS.map(([b]) => `${b}: ${AGES.map(([a]) => { const l = cell[b]?.[a] || []; return l.length >= 8 ? `${a} ${mean(l.map((o) => o.yrs)).toFixed(1)}y (${pct(mean(l.map((o) => o.gtd))).trim()})` : `${a} –`; }).join(", ")}`).join("\n  "));
  console.log(`money to new clubs a year: real $${Math.round(spend.real / seasons.length)}M APY, sim $${Math.round(spend.sim / seasons.length)}M`);

  if (DEALS) {
    console.log(`\n── The ${DEALS} biggest real deals (sim: seed 1) ──`);
    deals.sort((a, b) => b.o.apy - a.o.apy).slice(0, DEALS).forEach(({ season, p, o, sim }) => {
      console.log(`${season} ${p.n.padEnd(24)} ${p.pos.padEnd(4)} r${p.proj} ask ${money$(p.ask).padStart(6)}  real: ${o.team} ${money$(o.apy)} × ${o.yrs} ${o.type.padEnd(9)} sim: ${p.from}→${sim}`);
    });
  }
}
const money$ = (m) => `$${(Math.round(m * 10) / 10).toFixed(1)}M`;

async function main() {
  const t0 = Date.now();
  const loader = makeLoader(CACHE);
  const seasons = [];
  for (const s of SEASONS) {
    seasons.push(await loadSeason(loader, s));
    const S = seasons[seasons.length - 1];
    const exp = Object.keys(S.outcomes).length;
    console.log(`${s + 1} offseason: ${S.data.rows.length} players, ${exp} expiring, cap $${S.data.cap}M, tenders ${S.data.tenders.join("/")}`);
  }
  let config = { ...SET };
  if (args.includes("--fit")) config = { ...config, ...fit(seasons) };
  console.log(`\nknobs: ${KNOBS.map((n) => `${n} ${config[n] ?? DEFAULT_CONFIG[n]}`).join(", ")}`);
  report(seasons, config);
  console.log(`\ndone in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main().catch((e) => { console.error(e); process.exit(1); });
