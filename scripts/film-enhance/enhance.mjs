#!/usr/bin/env node
// scripts/film-enhance/enhance.mjs
//
// Local AI enhancement for Film Manager plays (user, 2026-11-28): denoise →
// Real-ESRGAN 4x upscale → RIFE 2x frame interpolation → H.264, on this PC's
// NVIDIA GPU (Vulkan). Nothing is uploaded, and no play data is written —
// Firestore is only READ to find a play's game file and its in / out.
//
// A play is not a file: filmPlays/{id} is { gameId, in, out } seconds into the
// full game MP4 (filmGames/{gameId} → <filmRoot>/<folder>/<file>). So a play
// is cut from its game here. Its output goes to
//   <enhancedRoot>/<game folder>/<game file name>/<playId>[_hook]_enhanced.mp4 (+ .json)
// — NOT next to the game file, because the Film Manager scans the film folders
// (and one level of subfolders) and would list an enhanced clip as a new game.
// A plain clip path (anywhere else) is saved right next to that clip.
//
//   node scripts/film-enhance/enhance.mjs setup                 tool + GPU + model check
//   node scripts/film-enhance/enhance.mjs <clip.mp4|folder> …  clips / every clip in a folder
//   node scripts/film-enhance/enhance.mjs --play <id>[,<id>…]   Film Manager plays
//   node scripts/film-enhance/enhance.mjs --game <gameId>       every play of a game
//   node scripts/film-enhance/enhance.mjs --player <key>        every play tagged to a player
//   node scripts/film-enhance/enhance.mjs --list <file.txt>     one clip path or play id per line
//
// Options: --hook (first 15 s) · --hook-seconds N · --no-upscale · --no-interpolate
//   --scale N (final size vs source, capped at maxWidth) · --denoise-strength S (0 = off)
//   --keep-temp (keep work frames when a job fails) · --force (redo an existing output)
//   --dry-run (list the jobs only) · --config <path>
// Tool paths and defaults: scripts/film-enhance/enhance.config.json.
import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const require = createRequire(import.meta.url);
const VIDEO = /\.(mp4|m4v|mov)$/i;
const ENHANCED = /_enhanced\.mp4$/i;

// ── Args ──
function parseArgs(argv) {
  const o = { inputs: [], plays: [], games: [], players: [], lists: [] };
  const need = (i, f) => { if (argv[i + 1] == null) throw new Error(`${f} needs a value`); return argv[i + 1]; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case "setup": o.setup = true; break;
      case "--hook": o.hook = true; break;
      case "--hook-seconds": o.hook = true; o.hookSeconds = num(need(i, a), a); i++; break;
      case "--no-upscale": o.noUpscale = true; break;
      case "--no-interpolate": o.noInterpolate = true; break;
      case "--scale": o.scale = num(need(i, a), a); i++; break;
      case "--denoise-strength": o.denoiseStrength = num(need(i, a), a); i++; break;
      case "--keep-temp": o.keepTemp = true; break;
      case "--force": o.force = true; break;
      case "--dry-run": o.dryRun = true; break;
      case "--config": o.config = need(i, a); i++; break;
      case "--play": case "--plays": o.plays.push(...need(i, a).split(",").map((s) => s.trim()).filter(Boolean)); i++; break;
      case "--game": o.games.push(need(i, a)); i++; break;
      case "--player": o.players.push(need(i, a)); i++; break;
      case "--list": o.lists.push(need(i, a)); i++; break;
      case "-h": case "--help": o.help = true; break;
      default:
        if (a.startsWith("--")) throw new Error(`Unknown option ${a} (see --help)`);
        o.inputs.push(a);
    }
  }
  return o;
}
function num(v, flag) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${flag} must be a number ≥ 0 (got "${v}")`);
  return n;
}

// ── Process helpers ──
let current = null; // the running child, so Ctrl+C can stop it
function run(cmd, args, { onStdout, onStderr, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const tail = [];
    const p = spawn(cmd, args, { cwd, windowsHide: true }); // args array, no shell: paths with spaces are safe
    current = p;
    let out = "";
    const lines = (cb, keep) => {
      let buf = "";
      return (d) => {
        buf += d.toString();
        const parts = buf.split(/\r?\n|\r/);
        buf = parts.pop();
        for (const l of parts) { if (keep) { tail.push(l); if (tail.length > 30) tail.shift(); } cb?.(l); }
      };
    };
    p.stdout.on("data", (d) => { out += d.toString(); });
    if (onStdout) p.stdout.on("data", lines(onStdout));
    p.stderr.on("data", lines(onStderr, true));
    p.on("error", (e) => { current = null; reject(new Error(`Could not start ${path.basename(cmd)}: ${e.message}`)); });
    p.on("close", (code) => {
      current = null;
      if (code === 0) resolve({ out, err: tail.join("\n") });
      else reject(Object.assign(new Error(`${path.basename(cmd)} exited with code ${code}\n    ${tail.slice(-12).join("\n    ")}`), { tail }));
    });
  });
}
const fmtTime = (s) => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, "0")}`; };
const fmtBytes = (b) => (b > 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${(b / 1e6).toFixed(1)} MB`);
const ratio = (r) => { const [a, b] = String(r).split("/").map(Number); return b ? a / b : a; };
const countPng = (dir) => { try { return fs.readdirSync(dir).filter((f) => f.endsWith(".png")).length; } catch { return 0; } };
const rmrf = (p) => fsp.rm(p, { recursive: true, force: true }).catch(() => {});

// Progress: one updating line on a terminal, a line every ~10% otherwise.
function progress(label, total) {
  const t0 = Date.now();
  const tty = process.stdout.isTTY;
  let lastPct = -1;
  const draw = (n, final) => {
    const pct = total ? Math.min(100, Math.floor((n / total) * 100)) : 0;
    const el = (Date.now() - t0) / 1000;
    const eta = n > 0 && total ? (el / n) * (total - n) : 0;
    const bar = "█".repeat(Math.floor(pct / 5)).padEnd(20, "░");
    const line = `  ${label.padEnd(12)} ${bar} ${String(pct).padStart(3)}%  ${n}/${total || "?"}  ${fmtTime(el)}${final ? "" : `  eta ${fmtTime(eta)}`}`;
    if (tty) process.stdout.write(`\r${line}${final ? "\n" : ""}`);
    else if (final || pct >= lastPct + 10) { console.log(line); lastPct = pct; }
  };
  return { tick: (n) => draw(n, false), done: (n) => { draw(n ?? total, true); return (Date.now() - t0) / 1000; } };
}
// Watch a folder fill with PNGs while a GPU tool runs.
async function watched(label, dir, total, fn) {
  const pr = progress(label, total);
  const iv = setInterval(() => pr.tick(countPng(dir)), 1000);
  try { await fn(); } finally { clearInterval(iv); }
  return pr.done(countPng(dir));
}
// ffmpeg with -progress on stdout → frame counter.
async function ffmpegStage(cfg, label, total, args) {
  const pr = progress(label, total);
  await run(cfg.ffmpeg, ["-hide_banner", "-loglevel", "error", "-nostats", "-progress", "pipe:1", "-y", ...args], {
    onStdout: (l) => { const m = /^frame=(\d+)/.exec(l); if (m) pr.tick(Number(m[1])); },
  });
  return pr.done();
}

// ── Config, tools, models, GPU ──
function loadConfig(p) {
  const file = path.resolve(p || path.join(HERE, "enhance.config.json"));
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  cfg._file = file;
  return cfg;
}
// Real-ESRGAN models: every <name>.param/.bin pair in its models folder.
function upscaleModels(cfg) {
  const dir = path.join(path.dirname(cfg.realesrgan), "models");
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".param")).map((f) => f.slice(0, -6)) : [];
  return { dir, names: names.filter((n) => fs.existsSync(path.join(dir, `${n}.bin`))) };
}
// RIFE models: the rife-* folders beside the exe that hold a flownet.
function rifeModels(cfg) {
  const dir = path.dirname(cfg.rife);
  const names = fs.readdirSync(dir).filter((n) => n.startsWith("rife") && fs.existsSync(path.join(dir, n, "flownet.param")));
  return { dir, names };
}
function pickModels(cfg) {
  const up = upscaleModels(cfg);
  if (!up.names.includes(cfg.upscaleModel)) throw new Error(`Upscale model "${cfg.upscaleModel}" is not in ${up.dir} (found: ${up.names.join(", ") || "none"})`);
  const nativeScale = Number((/x(\d)/i.exec(cfg.upscaleModel) || [])[1]) || 4;
  const rf = rifeModels(cfg);
  let rife = cfg.rifeModel;
  if (!rife || rife === "latest-v4") {
    const v4 = rf.names.map((n) => ({ n, m: /^rife-v4(?:\.(\d+))?$/.exec(n) })).filter((x) => x.m).sort((a, b) => Number(b.m[1] || 0) - Number(a.m[1] || 0));
    if (!v4.length) throw new Error(`No rife-v4.x model folder in ${rf.dir} (found: ${rf.names.join(", ") || "none"})`);
    rife = v4[0].n;
  } else if (!rf.names.includes(rife)) throw new Error(`RIFE model "${rife}" is not in ${rf.dir} (found: ${rf.names.join(", ")})`);
  return { upscale: { name: cfg.upscaleModel, dir: up.dir, nativeScale, all: up.names }, rife: { name: rife, dir: path.join(rf.dir, rife), all: rf.names } };
}
// Vulkan devices as ncnn lists them ("[0 NVIDIA GeForce RTX 3060]  queueC=…").
function parseGpus(text) {
  const seen = new Map();
  for (const m of text.matchAll(/^\[(\d+) ([^\]]+)\]/gm)) if (!seen.has(m[1])) seen.set(m[1], m[2].trim());
  return [...seen].map(([id, name]) => ({ id: Number(id), name }));
}
function chooseGpu(cfg, gpus) {
  if (cfg.gpu !== "auto" && cfg.gpu != null) {
    const g = gpus.find((x) => x.id === Number(cfg.gpu));
    if (!g) throw new Error(`GPU ${cfg.gpu} (config) is not a Vulkan device here: ${gpus.map((x) => `${x.id} ${x.name}`).join(", ")}`);
    return g;
  }
  return gpus.find((g) => /nvidia|geforce|rtx|quadro/i.test(g.name)) || gpus.find((g) => !/\(tm\) graphics|uhd graphics|iris/i.test(g.name)) || gpus[0];
}
async function tinyPng(cfg, file, color) {
  await run(cfg.ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=${color}:s=64x64`, "-frames:v", "1", file]);
}

// setup: every tool runs, the GPU is seen, the models are there. Returns the facts a job needs.
async function checkTools(cfg, { verbose } = {}) {
  const say = verbose ? (ok, what, detail = "") => console.log(`  ${ok ? "✔" : "✘"} ${what}${detail ? ` — ${detail}` : ""}`) : () => {};
  const facts = {};
  for (const k of ["ffmpeg", "ffprobe", "realesrgan", "rife"]) {
    if (!cfg[k] || !fs.existsSync(cfg[k])) { say(false, k, `not found at ${cfg[k]}`); throw new Error(`${k} not found at "${cfg[k]}" — fix ${cfg._file}`); }
  }
  const v = (await run(cfg.ffmpeg, ["-hide_banner", "-version"])).out.split("\n")[0].trim();
  facts.ffmpeg = v;
  say(true, "ffmpeg", v);
  const enc = (await run(cfg.ffmpeg, ["-hide_banner", "-encoders"])).out;
  const fil = (await run(cfg.ffmpeg, ["-hide_banner", "-filters"])).out;
  for (const [ok, what] of [[/\blibx264\b/.test(enc), "libx264 encoder"], [/\bprores_ks\b/.test(enc), "prores_ks encoder"], [/\bnlmeans\b/.test(fil), "nlmeans filter"], [/\bunsharp\b/.test(fil), "unsharp filter"]]) {
    say(ok, what);
    if (!ok) throw new Error(`ffmpeg build is missing ${what} — use a full (GPL) build`);
  }
  say(true, "ffprobe", (await run(cfg.ffprobe, ["-hide_banner", "-version"])).out.split("\n")[0].trim());

  const models = pickModels(cfg);
  say(true, "Real-ESRGAN models", `${models.upscale.all.join(", ")} → using ${models.upscale.name} (x${models.upscale.nativeScale})`);
  say(true, "RIFE models", `${models.rife.all.join(", ")} → using ${models.rife.name}`);

  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "wd-enhance-setup-"));
  try {
    const a = path.join(tmp, "a.png"), b = path.join(tmp, "b.png");
    await tinyPng(cfg, a, "gray"); await tinyPng(cfg, b, "white");
    const r1 = await run(cfg.realesrgan, ["-i", a, "-o", path.join(tmp, "up.png"), "-n", models.upscale.name, "-s", String(models.upscale.nativeScale), "-m", models.upscale.dir], { cwd: path.dirname(cfg.realesrgan) });
    const gpus = parseGpus(r1.err);
    if (!gpus.length) { say(false, "Vulkan GPU", "none detected"); throw new Error("Real-ESRGAN found no Vulkan GPU — update the NVIDIA driver"); }
    const gpu = chooseGpu(cfg, gpus);
    facts.gpu = gpu;
    say(true, "Vulkan GPUs", gpus.map((g) => `${g.id} ${g.name}`).join(" · "));
    say(true, "Using GPU", `${gpu.id} ${gpu.name}`);
    if (!fs.existsSync(path.join(tmp, "up.png"))) throw new Error("Real-ESRGAN ran but wrote no image");
    say(true, "Real-ESRGAN", "upscaled a test frame");
    await run(cfg.rife, ["-0", a, "-1", b, "-o", path.join(tmp, "mid.png"), "-m", models.rife.dir, "-g", String(gpu.id)], { cwd: path.dirname(cfg.rife) });
    if (!fs.existsSync(path.join(tmp, "mid.png"))) throw new Error("RIFE ran but wrote no image");
    say(true, "RIFE", "interpolated a test frame");
  } finally { await rmrf(tmp); }
  facts.models = models;
  return facts;
}

// ── Probing ──
async function probe(cfg, file) {
  const { out } = await run(cfg.ffprobe, ["-v", "error", "-show_entries", "stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,nb_frames,color_space,duration:format=duration,size", "-of", "json", file]);
  const j = JSON.parse(out);
  const v = j.streams.find((s) => s.codec_type === "video");
  if (!v) throw new Error(`No video stream in ${file}`);
  return {
    width: v.width, height: v.height, fpsStr: v.r_frame_rate, fps: ratio(v.r_frame_rate), colorSpace: v.color_space || null,
    nbFrames: v.nb_frames ? Number(v.nb_frames) : null, hasAudio: j.streams.some((s) => s.codec_type === "audio"),
    duration: Number(j.format.duration), size: Number(j.format.size),
  };
}

// ── Jobs ──
const FILM_FOLDER = /^a[l1]{1,2}\s*-?\s*22\b/i; // same test as utils/film/library.js isFilmFolder
let fsdb = null;
function firestore() {
  if (!fsdb) {
    require("dotenv").config({ path: path.join(REPO, ".env"), quiet: true });
    fsdb = require(path.join(REPO, "scripts", "firebaseAdmin.js")).getFirestore();
  }
  return fsdb;
}
const gameCache = new Map();
async function gameDoc(id) {
  if (!gameCache.has(id)) {
    const d = await firestore().collection("filmGames").doc(id).get();
    gameCache.set(id, d.exists ? d.data() : null);
  }
  return gameCache.get(id);
}
async function playJob(cfg, id, data) {
  const play = data || (await firestore().collection("filmPlays").doc(id).get().then((d) => (d.exists ? d.data() : null)));
  if (!play) throw new Error(`Play ${id} not found in filmPlays`);
  const game = await gameDoc(play.gameId);
  if (!game) throw new Error(`Play ${id}: game ${play.gameId} not found in filmGames`);
  if (!game.folder) throw new Error(`Play ${id}: game ${play.gameId} has no film folder (linked by hand) — enhance a clip path instead`);
  const src = path.join(cfg.filmRoot, game.folder, game.file || play.file);
  const gameBase = path.parse(game.file || play.file).name;
  return {
    label: `${gameBase} @ ${fmtTime(play.in)}–${fmtTime(play.out)} (play ${id})`,
    src, start: Number(play.in), duration: Number(play.out) - Number(play.in),
    outDir: path.join(cfg.enhancedRoot, game.folder, gameBase), base: id,
    play: { id, gameId: play.gameId, in: play.in, out: play.out, source: play.source || null },
  };
}
async function playsWhere(field, op, value) {
  const s = await firestore().collection("filmPlays").where(field, op, value).get();
  return s.docs.map((d) => ({ id: d.id, data: d.data() })).sort((a, b) => (a.data.gameId === b.data.gameId ? a.data.in - b.data.in : a.data.gameId.localeCompare(b.data.gameId)));
}
// A clip on disk: saved beside it — unless it sits in a film folder, where the
// Film Manager would list it as a game; then under enhancedRoot/<folder>.
function fileJob(cfg, file) {
  const src = path.resolve(file);
  const dir = path.dirname(src);
  const rel = path.relative(cfg.filmRoot, dir);
  const top = rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? rel.split(path.sep)[0] : null;
  const inFilm = top && FILM_FOLDER.test(top);
  return { label: path.basename(src), src, start: 0, duration: null, outDir: inFilm ? path.join(cfg.enhancedRoot, rel) : dir, base: path.parse(src).name, play: null };
}
async function resolveJobs(cfg, o) {
  const jobs = [];
  const addInput = (p) => {
    const abs = path.resolve(p);
    if (!fs.existsSync(abs)) throw new Error(`Not found: ${abs}`);
    if (fs.statSync(abs).isDirectory()) {
      for (const f of fs.readdirSync(abs).sort()) if (VIDEO.test(f) && !ENHANCED.test(f) && !f.includes(".part.")) jobs.push(fileJob(cfg, path.join(abs, f)));
    } else jobs.push(fileJob(cfg, abs));
  };
  o.inputs.forEach(addInput);
  for (const l of o.lists) {
    for (const line of fs.readFileSync(l, "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#"))) {
      if (/[\\/]|\.(mp4|m4v|mov)$/i.test(line)) addInput(line); else o.plays.push(line);
    }
  }
  for (const id of o.plays) jobs.push(await playJob(cfg, id)); // eslint-disable-line no-await-in-loop
  for (const g of o.games) for (const p of await playsWhere("gameId", "==", g)) jobs.push(await playJob(cfg, p.id, p.data)); // eslint-disable-line no-await-in-loop
  for (const k of o.players) for (const p of await playsWhere("playerIds", "array-contains", k)) jobs.push(await playJob(cfg, p.id, p.data)); // eslint-disable-line no-await-in-loop
  return jobs;
}

// ── One job ──
async function enhance(cfg, facts, job, o) {
  const hook = !!o.hook;
  const hookSeconds = o.hookSeconds ?? cfg.hookSeconds ?? 15;
  const denoiseS = o.denoiseStrength ?? cfg.denoiseStrength;
  const doUpscale = !o.noUpscale;
  const doInterp = !o.noInterpolate;
  const stem = `${job.base}${hook ? "_hook" : ""}_enhanced`;
  const finalPath = path.join(job.outDir, `${stem}.mp4`);
  const sidecar = path.join(job.outDir, `${stem}.json`);
  const partPath = path.join(job.outDir, `${stem}.part.mp4`);

  console.log(`\n▶ ${job.label}`);
  if (!fs.existsSync(job.src)) throw new Error(`Source missing: ${job.src}`);
  if (fs.existsSync(finalPath) && !o.force) { console.log(`  ↷ skipped — already enhanced: ${finalPath} (use --force to redo)`); return { status: "skipped", out: finalPath }; }

  const src = await probe(cfg, job.src);
  let duration = job.duration ?? src.duration - job.start;
  if (hook) duration = Math.min(duration, hookSeconds);
  if (!(duration > 0)) throw new Error(`Nothing to cut (duration ${duration})`);
  const frames = Math.round(duration * src.fps);
  const native = facts.models.upscale.nativeScale;
  const upW = doUpscale ? src.width * native : src.width, upH = doUpscale ? src.height * native : src.height;
  const scale = o.scale ?? cfg.scale ?? 4;
  let outW = doUpscale ? Math.min(Math.round(src.width * scale), cfg.maxWidth || 3840, upW) : src.width;
  outW -= outW % 2;
  const outH = Math.round((upH * outW) / upW / 2) * 2;
  const outFps = doInterp ? src.fps * 2 : src.fps;
  const outFpsStr = doInterp ? (() => { const [a, b] = src.fpsStr.split("/"); return b ? `${Number(a) * 2}/${b}` : String(Number(a) * 2); })() : src.fpsStr;
  // The source's YUV matrix: its tag, else the config's, else the usual player rule for
  // untagged video (BT.601 under 720p — the 540p All-22 files — BT.709 above). Decoding
  // 601 film as 709 turns Texas burnt orange red.
  const tagged = src.colorSpace && /^(bt709|bt470bg|smpte170m|bt2020nc)$/.test(src.colorSpace) ? src.colorSpace : null;
  const matrix = tagged || (cfg.sourceMatrix && cfg.sourceMatrix !== "auto" ? cfg.sourceMatrix : src.height < 720 ? "smpte170m" : "bt709");
  console.log(`  ${src.width}x${src.height} @ ${src.fps.toFixed(3)} → ${outW}x${outH} @ ${outFps.toFixed(3)} · ${duration.toFixed(2)} s from ${fmtTime(job.start)} (${frames} frames${hook ? `, hook ${hookSeconds}s` : ""})`);
  console.log(`  → ${finalPath}`);
  if (o.dryRun) return { status: "dry-run", out: finalPath };

  // Disk: the upscaled + interpolated PNGs are the peak (~0.5 × raw RGB each).
  const peak = (doUpscale || doInterp ? frames * (doInterp ? 3 : 1) : frames) * upW * upH * 3 * 0.5;
  await fsp.mkdir(cfg.workDir, { recursive: true });
  const free = await fsp.statfs(cfg.workDir).then((s) => s.bavail * s.bsize).catch(() => null);
  if (free != null && free - peak < (cfg.minFreeGB ?? 10) * 1e9) throw new Error(`Not enough disk: needs ~${fmtBytes(peak)} of frames in ${cfg.workDir}, ${fmtBytes(free)} free (keeps ${cfg.minFreeGB ?? 10} GB spare)`);

  const work = path.join(cfg.workDir, `${stem.replace(/[^\w.-]+/g, "_")}-${Date.now()}`);
  const dIn = path.join(work, "frames"), dUp = path.join(work, "upscaled"), dRife = path.join(work, "interpolated");
  await fsp.mkdir(dIn, { recursive: true });
  await fsp.mkdir(job.outDir, { recursive: true });
  const t0 = Date.now();
  const timings = {};
  const stages = 3 + (denoiseS > 0 ? 1 : 0) + (doUpscale ? 1 : 0) + (doInterp ? 1 : 0);
  let n = 0;
  const head = (name) => console.log(`  [${++n}/${stages}] ${name}`);
  const prores = ["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le", "-vendor", "apl0"];
  let ok = false;
  try {
    // 1. Cut → ProRes 422 HQ (lossless enough to not stack generations).
    head(`Cut${hook ? ` (hook, first ${hookSeconds}s)` : ""}`);
    const cut = path.join(work, "cut.mov");
    timings.cut = await ffmpegStage(cfg, "cut", frames, ["-ss", job.start.toFixed(3), "-i", job.src, "-t", duration.toFixed(3), "-map", "0:v:0", "-map", "0:a:0?", ...prores, "-c:a", "pcm_s16le", cut]);
    let clip = cut;

    // 2. Denoise (nlmeans).
    if (denoiseS > 0) {
      head(`Denoise (nlmeans s=${denoiseS})`);
      const den = path.join(work, "denoised.mov");
      const odd = (x) => (x % 2 ? x : x + 1);
      timings.denoise = await ffmpegStage(cfg, "denoise", frames, ["-i", cut, "-map", "0:v:0", "-map", "0:a:0?", "-vf", `nlmeans=s=${denoiseS}:p=${odd(cfg.denoisePatch || 7)}:r=${odd(cfg.denoiseResearch || 15)}`, ...prores, "-c:a", "copy", den]);
      await rmrf(cut);
      clip = den;
    }

    // 3. Frames → PNG (RGB, decoded with the source's matrix).
    head("Extract frames");
    timings.extract = await ffmpegStage(cfg, "extract", frames, ["-i", clip, "-map", "0:v:0", "-vf", `scale=in_color_matrix=${matrix}:in_range=tv,format=rgb24`, "-fps_mode", "passthrough", path.join(dIn, "%08d.png")]);
    const got = countPng(dIn);
    if (!got) throw new Error("No frames were extracted");
    let frameDir = dIn, frameCount = got;

    // 4. Upscale (Real-ESRGAN, native model scale; resized down at reassembly if needed).
    if (doUpscale) {
      head(`Upscale x${native} (${facts.models.upscale.name}, GPU ${facts.gpu.id})`);
      await fsp.mkdir(dUp, { recursive: true });
      timings.upscale = await watched("upscale", dUp, got, () => run(cfg.realesrgan, ["-i", dIn, "-o", dUp, "-n", facts.models.upscale.name, "-s", String(native), "-m", facts.models.upscale.dir, "-g", String(facts.gpu.id), "-f", "png"], { cwd: path.dirname(cfg.realesrgan) }));
      if (countPng(dUp) !== got) throw new Error(`Real-ESRGAN wrote ${countPng(dUp)} of ${got} frames`);
      await rmrf(dIn);
      frameDir = dUp;
    }

    // 5. Interpolate (RIFE v4.x): N frames → 2N frames, %08d.png.
    if (doInterp) {
      const uhd = cfg.rifeUhd === "auto" ? upH > 1080 : !!cfg.rifeUhd;
      head(`Interpolate 2x (${facts.models.rife.name}${uhd ? ", UHD" : ""}, GPU ${facts.gpu.id})`);
      await fsp.mkdir(dRife, { recursive: true });
      const want = got * 2;
      timings.interpolate = await watched("interpolate", dRife, want, () => run(cfg.rife, ["-i", frameDir, "-o", dRife, "-m", facts.models.rife.dir, "-g", String(facts.gpu.id), "-n", String(want), "-f", "%08d.png", ...(uhd ? ["-u"] : [])], { cwd: path.dirname(cfg.rife) }));
      const made = countPng(dRife);
      if (made !== want) throw new Error(`RIFE wrote ${made} of ${want} frames`);
      await rmrf(frameDir);
      frameDir = dRife; frameCount = want;
    }

    // 6. Reassemble: frames at the right rate + the clip's audio, light unsharp, x264.
    head("Encode (libx264)");
    const first = fs.readdirSync(frameDir).filter((f) => f.endsWith(".png")).sort()[0];
    const startNo = Number(first.replace(/\D/g, ""));
    const vf = [`scale=${outW}:${outH}:flags=lanczos:out_color_matrix=bt709:out_range=tv`, ...(cfg.unsharp ? [`unsharp=${cfg.unsharp}`] : []), "format=yuv420p"].join(",");
    timings.encode = await ffmpegStage(cfg, "encode", frameCount, [
      "-framerate", outFpsStr, "-start_number", String(startNo), "-i", path.join(frameDir, "%08d.png"), "-i", clip,
      "-map", "0:v:0", "-map", "1:a:0?", "-vf", vf,
      "-c:v", "libx264", "-crf", String(cfg.crf ?? 14), "-preset", cfg.preset || "slow", "-pix_fmt", "yuv420p",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
      "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", "-f", "mp4", partPath,
    ]);

    // 7. Into place + sidecar.
    const outInfo = await probe(cfg, partPath);
    await fsp.rename(partPath, finalPath);
    const total = (Date.now() - t0) / 1000;
    const meta = {
      kind: "we-draft-film-enhance", version: 1, createdAt: new Date().toISOString(),
      source: { file: job.src, start: job.start, duration: Number(duration.toFixed(3)), play: job.play, width: src.width, height: src.height, fps: src.fpsStr, colorMatrix: matrix },
      mode: hook ? "hook" : "full", hookSeconds: hook ? hookSeconds : null,
      settings: {
        denoise: denoiseS > 0 ? { filter: "nlmeans", s: denoiseS, p: cfg.denoisePatch || 7, r: cfg.denoiseResearch || 15 } : null,
        upscale: doUpscale ? { tool: "realesrgan-ncnn-vulkan", model: facts.models.upscale.name, modelScale: native, scale, maxWidth: cfg.maxWidth || 3840 } : null,
        interpolate: doInterp ? { tool: "rife-ncnn-vulkan", model: facts.models.rife.name, factor: 2, uhd: cfg.rifeUhd === "auto" ? upH > 1080 : !!cfg.rifeUhd } : null,
        intermediate: "prores_ks profile 3", unsharp: cfg.unsharp || null, codec: "libx264", crf: cfg.crf ?? 14, preset: cfg.preset || "slow", pixFmt: "yuv420p",
      },
      output: { file: finalPath, width: outInfo.width, height: outInfo.height, fps: outInfo.fpsStr, frames: frameCount, duration: outInfo.duration, bytes: outInfo.size, audio: outInfo.hasAudio },
      gpu: facts.gpu, ffmpeg: facts.ffmpeg,
      timings: Object.fromEntries([...Object.entries(timings).map(([k, v]) => [k, Number(v.toFixed(1))]), ["total", Number(total.toFixed(1))]]),
    };
    await fsp.writeFile(sidecar, JSON.stringify(meta, null, 2));
    ok = true;
    console.log(`  ✔ ${outInfo.width}x${outInfo.height} @ ${outInfo.fps.toFixed(3)} fps · ${fmtBytes(outInfo.size)} · ${fmtTime(total)}`);
    return { status: "done", out: finalPath, meta };
  } finally {
    await fsp.rm(partPath, { force: true }).catch(() => {});
    if (ok || !o.keepTemp) await rmrf(work);
    else console.log(`  (work files kept: ${work})`);
  }
}

// ── Main ──
const HELP = fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1).filter((l) => l.startsWith("//")).map((l) => l.replace(/^\/\/ ?/, "")).join("\n").split("import ")[0];

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help || (!o.setup && !o.inputs.length && !o.plays.length && !o.games.length && !o.players.length && !o.lists.length)) { console.log(HELP); return 0; }
  const cfg = loadConfig(o.config);
  if (o.setup) {
    console.log(`Setup check (${cfg._file})`);
    await checkTools(cfg, { verbose: true });
    console.log("All good.");
    return 0;
  }
  const facts = await checkTools(cfg);
  const jobs = await resolveJobs(cfg, o);
  if (!jobs.length) { console.log("No clips or plays matched."); return 1; }
  console.log(`${jobs.length} job${jobs.length > 1 ? "s" : ""} · GPU ${facts.gpu.id} ${facts.gpu.name} · ${facts.models.upscale.name} · ${facts.models.rife.name}`);
  const T = Date.now();
  const results = [];
  for (const job of jobs) {
    try { results.push({ job, ...(await enhance(cfg, facts, job, o)) }); } // eslint-disable-line no-await-in-loop
    catch (e) { console.error(`  ✘ FAILED: ${e.message}`); results.push({ job, status: "failed", error: e.message }); }
  }
  const c = (s) => results.filter((r) => r.status === s).length;
  console.log(`\nDone in ${fmtTime((Date.now() - T) / 1000)} — ${c("done")} enhanced, ${c("skipped")} skipped, ${c("failed")} failed${c("dry-run") ? `, ${c("dry-run")} listed` : ""}.`);
  return c("failed") ? 1 : 0;
}

const stop = () => { console.error("\nStopped."); try { current?.kill(); } catch { /* gone */ } process.exit(130); };
process.on("SIGINT", stop);
main().then((code) => process.exit(code), (e) => { console.error(`✘ ${e.message}`); process.exit(1); });
