// scripts/motion-lab/mixamo.cjs — DEV ONLY. Mixamo animations (library/mixamo/*.fbx: Y Bot, FBX Binary, Without
// Skin, 30 fps — user, 2026-12-16) turned into Football Sim clips: the clean base for running, cutting and
// stopping (src/sim/anim/mocap.js). Film stays the source for football-only moves; for basic movement it only
// adjusts these (user: "the sim is too influenced by the bad parts … guys do weird things because it saw a
// football player do that once").
//
// Blender reads the FBX files (scripts/blender/mixamo_dump.py → joint positions per frame); this turns them
// into the clip format the film clips use (scripts/motion-lab/clips.cjs):
//   j     17 COCO joints [fwd, left, up] yd from the hips' ground point, in the clip's frame (fwd = his facing on
//         the first frame), scaled so his legs match the sim's mannequin (procedural.js BONES)
//   yaw   facing vs that forward, per frame (left +)     spd  ground speed yd/s     path  hips' ground path
// plus what the gait engine needs: contact (per foot, per frame: planted 1 / not 0), and for loops (run
// cycles: the last frame repeats the first) natural speed, cycle time, and the frame the left foot lands.
//
// Cached in library/mixamo-clips.json, rebuilt when a file in library/mixamo changes. Nothing leaves this PC.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const BLENDER = process.env.BLENDER_EXE || "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe";
const M2YD = 1 / 0.9144;
const SIM_LEG = 0.47 + 0.45;            // procedural.js BONES thigh + shin (yd)
const r3 = (v) => Math.round(v * 1000) / 1000;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// facing in Blender's ground plane from hips + shoulders (right vector r; facing = up × r)
const facingOf = (fr) => {
  const rx = fr.rhip[0] - fr.lhip[0] + fr.rsho[0] - fr.lsho[0], ry = fr.rhip[1] - fr.lhip[1] + fr.rsho[1] - fr.lsho[1];
  const l = Math.hypot(rx, ry) || 1;
  return [-ry / l, rx / l];
};

function convert(file) {
  const F = file.frames, n = F.length, fps = file.fps;
  if (n < 4) return null;
  const leg = len(sub(F[0].lhip, F[0].lknee)) + len(sub(F[0].lknee, F[0].lank));
  const k = SIM_LEG / (leg * M2YD) * M2YD;        // metres → sim yards, legs the mannequin's length
  const f0 = facingOf(F[0]);
  const Fw = [f0[0], f0[1]], Lw = [-f0[1], f0[0]];
  const hipG = (fr) => [(fr.lhip[0] + fr.rhip[0]) / 2, (fr.lhip[1] + fr.rhip[1]) / 2];
  // the floor: where his planted ankles sit, put at the film clips' 0.08 yd
  const lows = F.map((fr) => Math.min(fr.lank[2], fr.rank[2])).sort((a, b) => a - b);
  const zShift = lows[Math.floor(lows.length * 0.1)] * k - 0.08;
  const local = (q, h) => { const d = [q[0] - h[0], q[1] - h[1]]; return [r3((d[0] * Fw[0] + d[1] * Fw[1]) * k), r3((d[0] * Lw[0] + d[1] * Lw[1]) * k), r3(q[2] * k - zShift)]; };
  const j = F.map((fr) => {
    const h = hipG(fr);
    const head = fr.head, top = fr.headTop;
    const up = sub(top, head); const ul = len(up) || 1; const u = [up[0] / ul, up[1] / ul, up[2] / ul];
    const fc = facingOf(fr), lf = [-fc[1], fc[0]];
    const at = (fwd, left, upm) => [head[0] + fc[0] * fwd + lf[0] * left + u[0] * upm, head[1] + fc[1] * fwd + lf[1] * left + u[1] * upm, head[2] + u[2] * upm];
    const coco = [
      at(0.1, 0, 0.05), at(0.085, 0.035, 0.08), at(0.085, -0.035, 0.08), at(0, 0.075, 0.06), at(0, -0.075, 0.06),
      fr.lsho, fr.rsho, fr.lelb, fr.relb, fr.lwri, fr.rwri, fr.lhip, fr.rhip, fr.lknee, fr.rknee, fr.lank, fr.rank,
    ];
    return coco.map((q) => local(q, h));
  });
  // facing per frame vs the first, unwrapped
  let prev = 0;
  const yaw = F.map((fr) => {
    const fc = facingOf(fr);
    let y = Math.atan2(fc[0] * Lw[0] + fc[1] * Lw[1], fc[0] * Fw[0] + fc[1] * Fw[1]);
    while (y - prev > Math.PI) y -= 2 * Math.PI; while (y - prev < -Math.PI) y += 2 * Math.PI;
    prev = y; return r3(y);
  });
  const H = F.map(hipG);
  const pathL = H.map((h) => [r3(((h[0] - H[0][0]) * Fw[0] + (h[1] - H[0][1]) * Fw[1]) * k), r3(((h[0] - H[0][0]) * Lw[0] + (h[1] - H[0][1]) * Lw[1]) * k)]);
  const spd = H.map((_, i) => { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1); return r3(Math.hypot(H[q][0] - H[p][0], H[q][1] - H[p][1]) * k / ((q - p) / fps)); });
  // planted: the foot low and (in the world — root motion kept) barely moving
  const contactOf = (ank, toe) => F.map((fr, i) => {
    const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1);
    const v = Math.hypot(F[q][toe][0] - F[p][toe][0], F[q][toe][1] - F[p][toe][1]) / ((q - p) / fps);
    const low = fr[ank][2] * k - zShift < 0.13;
    return low && v < 0.9 ? 1 : 0;
  });
  const contact = { l: contactOf("lank", "ltoe"), r: contactOf("rank", "rtoe") };
  // a loop: the last frame's pose (from the hips) repeats the first, and he doesn't turn
  const loopErr = ["lank", "rank", "lwri", "rwri"].reduce((s, q) => s + len(sub(sub(F[0][q], F[0].hips), sub(F[n - 1][q], F[n - 1].hips))), 0) / 4;
  const turned = Math.abs(yaw[n - 1] - yaw[0]);
  const cyclic = loopErr < 0.02 && turned < 0.15;
  const out = {
    name: file.name, fps, n, k: r3(k), j, yaw, spd, path: pathL, contact, cyclic,
    turn: r3(yaw[n - 1] - yaw[0]), dur: r3((n - 1) / fps),
  };
  if (cyclic) {
    const T = (n - 1) / fps;
    const dist = Math.hypot(pathL[n - 1][0], pathL[n - 1][1]);
    out.natSpd = r3(dist / T); out.cycleT = r3(T); out.cycleDist = r3(dist);
    out.travel = r3(Math.atan2(pathL[n - 1][1], pathL[n - 1][0]));   // which way he goes vs his facing (left +)
    // the left foot landing (contact 0 → 1), the gait's phase 0
    let lt = 0;
    for (let i = 0; i < n - 1; i++) { const a = contact.l[(i + n - 2) % (n - 1)], b = contact.l[i]; if (!a && b) { lt = i; break; } }
    out.lTouch = lt;
  }
  return out;
}

function stampOf(dir) {
  return fs.readdirSync(dir).filter((f) => /\.fbx$/i.test(f)).sort().map((f) => `${f}:${fs.statSync(path.join(dir, f)).mtimeMs}`).join("|");
}

// Build (or read the cache of) the Mixamo clips. libDir: the motion library folder (holds mixamo/).
function buildMocap({ libDir, force = false }) {
  const dir = path.join(libDir, "mixamo");
  const outFile = path.join(libDir, "mixamo-clips.json");
  if (!fs.existsSync(dir)) return { version: 1, clips: [], note: `no ${dir}` };
  const stamp = stampOf(dir);
  if (!force && fs.existsSync(outFile)) {
    try { const c = JSON.parse(fs.readFileSync(outFile, "utf8")); if (c.stamp === stamp && c.version === 1) return c; } catch { /* rebuild */ }
  }
  const raw = path.join(libDir, "mixamo-raw.tmp.json");
  const script = path.join(__dirname, "..", "blender", "mixamo_dump.py");
  const r = spawnSync(BLENDER, ["-b", "--factory-startup", "--python", script, "--", dir, raw], { encoding: "utf8", windowsHide: true, maxBuffer: 64 << 20 });
  if (r.status !== 0 || !fs.existsSync(raw)) throw new Error(`Blender failed: ${(r.stderr || r.stdout || "").slice(-400)}`);
  const dump = JSON.parse(fs.readFileSync(raw, "utf8"));
  fs.unlinkSync(raw);
  const clips = dump.files.map(convert).filter(Boolean);
  const doc = { version: 1, made: new Date().toISOString(), stamp, axes: "j = [forward, left, up] yd from the hips' ground point; forward = his facing on frame 0", clips };
  fs.writeFileSync(outFile + ".tmp", JSON.stringify(doc));
  fs.renameSync(outFile + ".tmp", outFile);
  return doc;
}

module.exports = { buildMocap, convert };

if (require.main === module) {
  const DATA = process.env.MOTION_DATA || "C:/KC Holdings/KC Entertainment/Film Enhanced/Pose Test/capture/data";
  const doc = buildMocap({ libDir: path.join(path.dirname(DATA), "library"), force: process.argv.includes("--force") });
  doc.clips.forEach((c) => console.log(c.name.padEnd(24), c.cyclic ? `loop ${c.natSpd} yd/s, ${c.cycleT}s, travel ${Math.round(c.travel * 57.3)}°, L lands f${c.lTouch}` : `one-shot ${c.dur}s, turn ${Math.round(c.turn * 57.3)}°`, `contacts L${c.contact.l.join("")} R${c.contact.r.join("")}`.slice(0, 90)));
}
