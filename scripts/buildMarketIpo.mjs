// scripts/buildMarketIpo.mjs
//
// The Prospect Market's IPO prices (user, 2026-12-26 — /market, a
// play-money stock market on draft prospects; no cash, a social-credit
// game). Every 2027 prospect the site has data on lists at his "fair
// value": where our data says he'll be drafted, turned into a share price.
//
// Fair value (back-tested on the 2026 class: 22 of the top 32 went in round 1):
//   expected pick = weighted blend of
//     the community board rank (class_{year}_{pos} cr)       weight 0.45
//     the Community Grade's usual pick (1 Early First … 10 UDFA) 0.25
//     Draft Sim ADP, the week of the current mock (n ≥ 15)   up to 0.30 (× n/100)
//   price = 8 + 492 · e^(−(pick − 1) / 55), cents kept — about $500 for the
//   first pick, $290 for the 32nd, $90 for the 100th, $12 at the end of the
//   draft; prospects projected past the draft trade as penny stocks
//   (utils/market/market.js priceForPick — the same curve settles shares on
//   draft night).
//
// Reads Firestore (compSnapshots class_{year}_{pos}, _grades, the current
// week's weeklyFanPulse); writes only src/utils/market/ipo{year}.json.
// Nothing is written to Firestore.
//
//   node -r dotenv/config scripts/buildMarketIpo.mjs            # 2027
//   node -r dotenv/config scripts/buildMarketIpo.mjs --year 2028
//   node -r dotenv/config scripts/buildMarketIpo.mjs --dry      # print, write nothing
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { priceForPick, makeTickers, GRADE_PICK } from "../src/utils/market/market.js";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null; };
const YEAR = flag("year") || "2027";
const DRY = args.includes("--dry");
const POS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB"];
const W = { board: 0.45, grade: 0.25, sims: 0.30 };
const SIM_MIN = 15;

const gradePick = (g) => {
  const lo = Math.max(1, Math.floor(g)), hi = Math.min(10, Math.ceil(g));
  return GRADE_PICK[lo] + (GRADE_PICK[hi] - GRADE_PICK[lo]) * (g - lo);
};

async function main() {
  const { getFirestore } = require(path.join(ROOT, "scripts/firebaseAdmin.js"));
  const db = getFirestore();
  const doc = (col, id) => db.collection(col).doc(id).get().then((d) => (d.exists ? d.data() : null));
  const [grades, summary, ...classes] = await Promise.all([
    doc("compSnapshots", "_grades"),
    doc("config", YEAR === "2027" ? "weeklyMock" : `weeklyMock${YEAR}`),
    ...POS.map((p) => doc("compSnapshots", `class_${YEAR}_${p}`)),
  ]);
  const pulse = summary?.weekId ? await doc("compSnapshots", `weeklyFanPulse_${summary.weekId}`) : null;
  const sims = pulse?.players || {};

  const rows = classes.flatMap((c, k) => (c?.rows || []).map((r) => ({ ...r, pos: POS[k] })));
  const listed = rows.map((r) => {
    const sim = sims[r.i];
    const parts = [];
    if (r.cr) parts.push([r.cr, W.board]);
    if (r.g) parts.push([gradePick(r.g), W.grade]);
    if (sim?.adp && sim.n >= SIM_MIN) parts.push([sim.adp, W.sims * Math.min(1, sim.n / 100)]);
    if (!parts.length) return null;
    const w = parts.reduce((a, [, x]) => a + x, 0);
    const pick = parts.reduce((a, [p, x]) => a + p * x, 0) / w;
    return {
      i: r.i, sl: r.sl || "", F: r.F || "", L: r.L || "", pos: r.pos, s: r.s || "", lg: r.lg || "", ld: r.ld || "",
      ht: r.ht || null, wt: r.wt || null,
      pick: Math.round(pick * 10) / 10, p: priceForPick(pick),
      cr: r.cr || null, g: r.g ? Math.round(r.g * 100) / 100 : null, gc: grades?.rows?.[r.i]?.[1] || 0,
      adp: sim?.adp || null, sn: sim?.n || 0,
    };
  }).filter(Boolean).sort((a, b) => b.p - a.p || a.pick - b.pick);

  const tickers = makeTickers(listed);
  listed.forEach((x) => { x.t = tickers.get(x.i); });
  const out = {
    year: YEAR, builtAt: new Date().toISOString(),
    sims: pulse ? { from: pulse.from, to: pulse.to, weekId: summary.weekId } : null,
    weights: W, players: listed,
  };
  console.log(`${YEAR}: ${listed.length} listed (of ${rows.length}); sims ${pulse ? `${pulse.from}–${pulse.to}` : "none"}`);
  listed.slice(0, 12).forEach((x, k) => console.log(`  ${String(k + 1).padStart(3)} ${x.t.padEnd(5)} $${x.p.toFixed(2).padStart(7)}  ≈ pick ${String(x.pick).padStart(5)}  ${x.F} ${x.L} (${x.pos}, ${x.s})`));
  const pennies = listed.filter((x) => x.p < 5).length;
  console.log(`  …penny stocks (< $5): ${pennies}; cheapest $${listed[listed.length - 1]?.p}`);
  if (DRY) return;
  const dir = path.join(ROOT, "src/utils/market");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `ipo${YEAR}.json`), JSON.stringify(out));
  console.log(`wrote src/utils/market/ipo${YEAR}.json`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
