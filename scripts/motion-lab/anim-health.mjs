// scripts/motion-lab/anim-health.mjs — the motion health check, run over the built-in drills and every saved
// Animation Tester take (user, 2026-12-15). Local only: reads the motion library (clips, the numbered animation
// library, the saved tuning, library/anim-takes). Writes nothing.
//
//   node scripts/motion-lab/anim-health.mjs
//
// No flags. MOTION_DATA / MOTION_LIBRARY (env) move the library, as in api.cjs. Exit code 1 when a built-in drill's
// player fails a check (src/sim/anim/health.js HEALTH_LIMITS). Also prints how a fast / agile / light back and a
// slow / stiff / heavy one differ at the same speeds (style.js), so a style change shows up as numbers.
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "..");
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const DATA = process.env.MOTION_DATA || "C:/KC Holdings/KC Entertainment/Film Enhanced/Pose Test/capture/data";
const LIB = process.env.MOTION_LIBRARY || path.join(path.dirname(DATA), "library");
const readJson = (f, dflt = null) => { try { return JSON.parse(fs.readFileSync(path.join(LIB, f), "utf8")); } catch { return dflt; } };

const A = await imp("src/sim/anim/animator.js");
const T = await imp("src/sim/anim/takes.js");
const H = await imp("src/sim/anim/health.js");
const TU = await imp("src/sim/anim/tuning.js");
const { LOS, CX } = await imp("src/sim/field.js");

const clips = readJson("motion-clips.json");
if (!clips) { console.error(`No clip library at ${LIB} (motion-clips.json). Open Motion Lab once with npm start to build it.`); process.exit(2); }
const tuning = readJson("motion-anim-tuning.json");
if (tuning && tuning.values) TU.applyTuning(tuning.values);
const lib = A.makeLibrary(clips, readJson("motion-anim.json", { off: [] }), readJson("motion-animations.json"));
const tuned = Object.keys((tuning && tuning.values) || {}).length;
console.log(`Library ${LIB}${tuned ? ` · saved tuning: ${tuned} values changed` : " · code defaults (no saved tuning)"}\n`);

let failed = 0;
const report = (name, posed, frames, only) => {
  const rows = H.motionHealth(posed, frames);
  const mine = rows.filter((r) => !only || only.includes(r.id));
  const bad = H.healthText(rows, only);
  const others = only ? rows.filter((r) => !only.includes(r.id) && !r.ok).length : 0;
  console.log(`${bad.length ? "✗" : "✓"} ${name}${others ? `  (${others} other players fail — mostly film clips: blocks, tackles)` : ""}`);
  bad.forEach((l) => console.log(`    ${l}`));
  if (!bad.length) {
    const c = Object.fromEntries(mine[0].checks.map((x) => [x.key, x.value]));
    console.log(`    slide ${c.slide.toFixed(2)} yd/s · pop ${c.pop.toFixed(3)} · stretch ${(c.stretch * 100).toFixed(1)}% · hips ${c.hips == null ? "-" : c.hips.toFixed(2)}${c.ball ? ` · ball ${c.ball.toFixed(2)}` : ""}`);
  }
  return bad.length;
};

// ---- open drills, driven by a script (dir / eyes per time)
const DOWN = -Math.PI / 2, UP = Math.PI / 2;
function openTake(pos, at, script, { carry = false, build = null, secs = 4 } = {}) {
  const od = new T.OpenDrill({ pos, x: at.x, y: at.y, facing: at.facing, carry, build });
  const take = { kind: "open", pos, you: od.p.id, frames: [], events: [], bodies: { [od.p.id]: T.buildOf(od.p) } };
  for (let i = 0; i < 20; i++) { od.step({ dir: null, half: false, eyes: null }, A.DT); take.frames.push({ fr: od.frame(), throwing: false, endT: Infinity }); }
  for (let t = 0; t < secs; t += A.DT) { od.step(script(t, od.p), A.DT); take.frames.push({ fr: od.frame(), throwing: false, endT: Infinity }); }
  return take;
}
const QB_SPOT = { x: CX, y: LOS - 5 };
const drills = {
  "DB backpedal 1.2 s, break downhill": ["DB", { x: CX - 9, y: LOS + 7, facing: DOWN }, (t) => ({ dir: t < 1.2 ? UP : Math.atan2((LOS + 2) - (LOS + 9), (CX - 15) - (CX - 9)), half: false, eyes: QB_SPOT })],
  "DB shuffle (mirror) then turn and run": ["DB", { x: CX - 9, y: LOS + 7, facing: DOWN }, (t) => ({ dir: t < 1.0 ? Math.PI : UP, half: t < 1.0, eyes: t < 1.0 ? QB_SPOT : null })],
  "RB sprint 2 s, cut 60°": ["RB", { x: CX, y: LOS - 6, facing: UP }, (t) => ({ dir: t < 2 ? UP : UP - Math.PI / 3, half: false, eyes: null }), { carry: true }],
  "RB jog, then burst": ["RB", { x: CX, y: LOS - 6, facing: UP }, (t) => ({ dir: UP, half: t < 1.5, eyes: null }), { carry: true }],
  "LB read steps, fill": ["LB", { x: CX + 1.5, y: LOS + 4.5, facing: DOWN }, (t) => ({ dir: t < 0.5 ? Math.PI : t < 0.8 ? null : DOWN + 0.4, half: t < 0.5, eyes: QB_SPOT })],
  "WR release, stem, break out": ["WR", { x: CX - 15, y: LOS - 0.6, facing: UP }, (t) => ({ dir: t < 1.6 ? UP : Math.PI, half: false, eyes: null })],
};
console.log("Built-in drills (the player only):");
for (const [name, [pos, at, script, opts]] of Object.entries(drills)) {
  const take = openTake(pos, at, script, opts);
  const posed = T.poseTake(lib, take);
  failed += report(name, posed, take.frames, [take.you]);
}

// ---- recorded plays (the demo reps the 3D tab shows)
console.log("\nPlays (the QB / the back / everyone built from the sim):");
for (const [play, seed, who] of [["smash", 7, ["QB"]], ["smash", 11, ["QB"]], ["insideZone", 7, ["RB", "QB"]], ["insideZone", 11, ["RB", "QB"]]]) {
  const { rep, states, posed } = A.buildRep({ play, seed, formation: play === "smash" ? "spreadWeak" : undefined }, lib);
  const N = rep.frames.length;
  const P = { ids: posed.ids, poses: Array.from({ length: N }, (_, fi) => posed.poses.map((pp) => pp[fi])), balls: posed.balls, states: Array.from({ length: N }, (_, fi) => Object.fromEntries(posed.ids.map((id) => [id, states[id][fi]]))) };
  failed += report(`${play} seed ${seed} (${rep.result ? rep.result.type || "" : ""})`, P, rep.frames, who);
}

// ---- how ratings / body show: the same runs, two different backs
console.log("\nStyle — the same RB drills, two builds:");
const fast = { speed: 1.1, accel: 1.08, agility: 1.12, height: 69, weight: 195 };
const slow = { speed: 0.88, accel: 0.95, agility: 0.84, height: 74, weight: 250 };
const measure = (build) => {
  // steady 4 yd/s, then flat out, then a 60° cut — measured over the steady stretches
  const take = openTake("RB", { x: CX, y: LOS - 25, facing: UP }, (t) => (t < 3 ? { dir: UP, speed: 4 } : t < 6 ? { dir: UP } : { dir: UP - Math.PI / 3 }), { build, secs: 7 });
  const posed = T.poseTake(lib, take);
  const span = (t0, t1) => {
    const idx = take.frames.map((r, i) => [r.fr.t, i]).filter(([t]) => t >= t0 && t < t1).map(([, i]) => i);
    let steps = 0, lean = 0, hip = 0, arm = 0;
    const down = (i, f) => posed.poses[i][0][f][2] <= 0.095;
    idx.forEach((i) => {
      const J = posed.poses[i][0];
      [15, 16].forEach((f) => { if (down(i, f) && !down(i - 1, f)) steps++; }); // a landing
      const hipC = [(J[11][0] + J[12][0]) / 2, (J[11][1] + J[12][1]) / 2, (J[11][2] + J[12][2]) / 2];
      const sho = [(J[5][0] + J[6][0]) / 2, (J[5][1] + J[6][1]) / 2];
      lean += Math.hypot(sho[0] - hipC[0], sho[1] - hipC[1]); hip += hipC[2];
      arm = Math.max(arm, Math.hypot(J[9][0] - J[10][0], J[9][1] - J[10][1]));
    });
    const secs = idx.length * A.DT;
    const spd = idx.reduce((s, i) => s + take.frames[i].fr.players[0].speed, 0) / idx.length;
    return { spd, cadence: steps / secs, stride: (spd * secs) / Math.max(1, steps), lean: lean / idx.length, hip: hip / idx.length, arm };
  };
  const top = Math.max(...take.frames.map((r) => r.fr.players[0].speed));
  const cutIdx = take.frames.map((r, i) => [r.fr.t, i]).filter(([t]) => t >= 6 && t < 6.6).map(([, i]) => i);
  const plantHips = Math.min(...cutIdx.map((i) => { const J = posed.poses[i][0]; return (J[11][2] + J[12][2]) / 2; }));
  return { cruise: span(1.5, 3), full: span(4.8, 6), top, plantHips };
};
const row = (lab, m) => console.log(`  ${lab.padEnd(36)} ${m ? `${m.spd.toFixed(1)} yd/s: stride ${m.stride.toFixed(2)} yd · ${m.cadence.toFixed(1)} steps/s · lean ${m.lean.toFixed(2)} · hips ${m.hip.toFixed(2)} · hands apart ${m.arm.toFixed(2)}` : "(not enough frames)"}`);
const F = measure(fast), S = measure(slow);
row("fast/agile/light, cruising ~4 yd/s", F.cruise); row("slow/stiff/heavy, cruising ~4 yd/s", S.cruise);
row(`fast, flat out (top ${F.top.toFixed(1)})`, F.full); row(`slow, flat out (top ${S.top.toFixed(1)})`, S.full);
console.log(`  lowest hips (the cut): fast ${F.plantHips.toFixed(2)} · slow ${S.plantHips.toFixed(2)}`);

// ---- saved takes
const dir = path.join(LIB, "anim-takes");
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
console.log(`\nSaved takes (${files.length}):`);
for (const f of files) {
  try {
    const take = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    const posed = T.poseTake(lib, take);
    const P = { ids: posed.ids, poses: posed.poses, balls: posed.balls, states: posed.states };
    report(`${take.name || f} (${take.id})`, P, take.frames, [take.you]);
  } catch (e) { console.log(`✗ ${f}: ${e.message}`); }
}
console.log(failed ? `\n${failed} built-in check line(s) failed.` : "\nBuilt-in drills: all healthy.");
process.exit(failed ? 1 : 0);
