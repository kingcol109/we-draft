#!/usr/bin/env node
// scripts/film-fetch/server.mjs — the Film Helper
//
// TV copies (user, 2026-12-05): in the Film Manager a game has a "TV copy"
// button; paste the video's link and it downloads to this computer, into
// <filmRoot>\TV {season}\, named so the Film Manager puts it on that game
// ("9- 2025 North Dakota State vs South Dakota State (TV).mp4"). A web page
// can't run a downloader or write to the disk, so this small helper does it:
// it listens on this computer only (127.0.0.1:47822) and takes jobs from the
// We-Draft.com / localhost Film Manager page. It downloads with yt-dlp (1080p
// H.264 MP4, ffmpeg merges), into <filmRoot>\_Film Fetch first, and moves
// the file into the TV folder when it's whole — a Rescan never sees half a file.
//
//   node scripts/film-fetch/server.mjs                     run it (or double-click "Film Helper.cmd")
//   node scripts/film-fetch/server.mjs --install-startup   start it hidden at every Windows sign-in
//   node scripts/film-fetch/server.mjs --remove-startup    stop doing that
//
// yt-dlp: winget install yt-dlp.yt-dlp. It handles YouTube and most video
// sites without DRM; ESPN+ / FloSports replays are DRM-locked and won't download.
// Paths (film root, ffmpeg): scripts/film-enhance/enhance.config.json.
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const PORT = 47822;
const MAX_AT_ONCE = 2;
// Pages allowed to send jobs: the site and local dev. Anything else is turned away.
const ORIGIN_OK = /^(https:\/\/(www\.)?we-draft\.com|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const TV_FOLDER = /^TV 20\d\d$/;
const FILE_OK = /^[^\\/:*?"<>|]+\.mp4$/i;

// ── Startup shortcut (hidden window) ──
const STARTUP = path.join(process.env.APPDATA || "", "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "We-Draft Film Helper.vbs");
if (process.argv.includes("--install-startup")) {
  const cmd = `"${process.execPath}" "${fileURLToPath(import.meta.url)}"`.replace(/"/g, '""');
  fs.writeFileSync(STARTUP, `CreateObject("WScript.Shell").Run "${cmd}", 0, False\r\n`);
  console.log(`✓ The Film Helper now starts at sign-in (hidden): ${STARTUP}\n  Start it now: double-click that file, or run this script without --install-startup.`);
  process.exit(0);
}
if (process.argv.includes("--remove-startup")) {
  if (fs.existsSync(STARTUP)) fs.unlinkSync(STARTUP);
  console.log("✓ Removed from startup.");
  process.exit(0);
}

// ── Tools + paths ──
const cfgFile = path.join(REPO, "scripts/film-enhance/enhance.config.json");
const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, "utf8")) : {};
const FILM_ROOT = cfg.filmRoot || "C:\\KC Holdings\\KC Entertainment";
const FFMPEG = cfg.ffmpeg && fs.existsSync(cfg.ffmpeg) ? cfg.ffmpeg : null;
const TMP = path.join(FILM_ROOT, "_Film Fetch");
// Mediavine prep (user, 2026-12-25): Admin → Videos → "Mediavine prep" sends
// a YouTube link here; the MP4 (1080p H.264), its thumbnail and an
// upload-info.txt land in Downloads\Mediavine\{name}\ — everything the
// Mediavine "Create Video" form asks for.
const MV_ROOT = path.join(os.homedir(), "Downloads", "Mediavine");
const MV_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,80}$/;
const LOG = path.join(TMP, "helper.log");
function findYtDlp() {
  const tryRun = (c) => { const r = spawnSync(c, ["--version"], { encoding: "utf8" }); return r.status === 0 ? { cmd: c, version: r.stdout.trim() } : null; };
  const winget = path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Links", "yt-dlp.exe");
  return tryRun("yt-dlp") || (fs.existsSync(winget) ? tryRun(winget) : null);
}
let YT = findYtDlp();
function log(...a) {
  const line = `${new Date().toISOString()} ${a.join(" ")}`;
  console.log(line);
  try { fs.mkdirSync(TMP, { recursive: true }); fs.appendFileSync(LOG, `${line}\n`); } catch { /* the film drive may be missing */ }
}

// ── Jobs ──
const jobs = new Map(); // id → job
let seq = 0;
const view = (j) => { const { proc, tail, ...rest } = j; return rest; }; // eslint-disable-line no-unused-vars
const running = () => [...jobs.values()].filter((j) => j.state === "downloading" || j.state === "merging").length;
const partsOf = (j) => { try { return fs.readdirSync(TMP).filter((f) => f.startsWith(j.file.replace(/\.mp4$/i, ""))); } catch { return []; } };

// yt-dlp.exe is a launcher with a child process that does the work: kill the
// whole tree, or the child keeps downloading after "stop".
function stop(p) {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"], { windowsHide: true });
  else p.kill();
}
// Partial files go once nothing holds them (Windows keeps them locked a moment).
function sweep(j, tries = 5) {
  const left = partsOf(j).filter((f) => { try { fs.rmSync(path.join(TMP, f), { force: true }); return false; } catch { return true; } });
  if (left.length && tries > 0) setTimeout(() => sweep(j, tries - 1), 1500);
}
function startNext() {
  while (running() < MAX_AT_ONCE) {
    const j = [...jobs.values()].find((x) => x.state === "queued");
    if (!j) return;
    run(j);
  }
}
function run(j) {
  YT = YT || findYtDlp();
  if (!YT) { Object.assign(j, { state: "error", error: "yt-dlp isn't installed on this PC — run: winget install yt-dlp.yt-dlp" }); return; }
  fs.mkdirSync(TMP, { recursive: true });
  const mv = j.kind === "mediavine";
  if (mv) fs.mkdirSync(j.dir, { recursive: true });
  const tmpFile = mv ? path.join(j.dir, "video.mp4") : path.join(TMP, j.file);
  const args = [...(mv ? ["--write-thumbnail", "--convert-thumbnails", "jpg", "--write-info-json"] : []), "-o", tmpFile, "--no-playlist", "--merge-output-format", "mp4", "-S", "res:1080,vcodec:h264,acodec:m4a", "-N", "4",
    "--no-mtime", "--newline", "--no-warnings", "--no-part",
    "--progress-template", "download:WDP|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(info.vcodec)s"];
  if (FFMPEG) args.push("--ffmpeg-location", path.dirname(FFMPEG));
  args.push("--", j.url);
  Object.assign(j, { state: "downloading", stage: "video", pct: 0, startedAt: Date.now(), tail: [] });
  log(`start ${j.id} ${j.url} → ${j.folder}\\${j.file}`);
  const p = spawn(YT.cmd, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  j.proc = p;
  const onLine = (line) => {
    const s = line.trim();
    if (!s) return;
    if (s.startsWith("WDP|")) {
      const [, pct, speed, eta, vcodec] = s.split("|");
      Object.assign(j, { pct: parseFloat(pct) || 0, speed: speed.trim(), eta: eta.trim(), stage: vcodec === "none" ? "audio" : "video" });
      return;
    }
    if (/\[Merger\]|\[FixupM3u8\]|\[VideoConvertor\]/.test(s)) Object.assign(j, { state: "merging", stage: "merging" });
    j.tail.push(s);
    if (j.tail.length > 12) j.tail.shift();
  };
  let buf = { out: "", err: "" };
  const reader = (k) => (d) => { buf[k] += d; const lines = buf[k].split(/\r?\n|\r/); buf[k] = lines.pop(); lines.forEach(onLine); };
  p.stdout.on("data", reader("out"));
  p.stderr.on("data", reader("err"));
  p.on("close", (code) => {
    j.proc = null;
    if (j.state === "cancelled") { sweep(j); log(`cancelled ${j.id}`); startNext(); return; }
    try {
      if (code !== 0) throw new Error((j.tail.filter((l) => /error/i.test(l)).pop() || j.tail.pop() || `yt-dlp exited with ${code}`).replace(/^ERROR:\s*/, ""));
      if (!fs.existsSync(tmpFile)) throw new Error("The download finished but the file isn't there.");
      if (mv) finishMediavine(j);
      else {
        fs.mkdirSync(path.dirname(j.dest), { recursive: true });
        fs.renameSync(tmpFile, j.dest);
      }
      Object.assign(j, { state: "done", pct: 100, bytes: fs.statSync(j.dest).size, doneAt: Date.now() });
      log(`done ${j.id} ${(j.bytes / 1e9).toFixed(2)} GB`);
    } catch (e) {
      Object.assign(j, { state: "error", error: e.message });
      log(`error ${j.id} ${e.message}`);
      sweep(j);
    }
    startNext();
  });
}

// A finished Mediavine prep: thumbnail → thumbnail.jpg, the YouTube title +
// description kept on the job (the page offers them for the form) and
// written with the page's fields into upload-info.txt; info JSON removed.
function finishMediavine(j) {
  const dir = j.dir;
  const thumb = ["video.jpg", "video.mp4.jpg"].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
  if (thumb) fs.renameSync(thumb, path.join(dir, "thumbnail.jpg"));
  const infoFile = ["video.info.json", "video.mp4.info.json"].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
  let info = {};
  if (infoFile) { try { info = JSON.parse(fs.readFileSync(infoFile, "utf8")); } catch { /* keep going */ } fs.rmSync(infoFile, { force: true }); }
  j.youtube = { title: info.title || "", description: info.description || "", duration: info.duration || 0 };
  const thumbPath = path.join(dir, "thumbnail.jpg");
  j.thumbBytes = fs.existsSync(thumbPath) ? fs.statSync(thumbPath).size : 0;
  const f = j.meta?.fields || {};
  const lines = [
    "MEDIAVINE — Create Video", "",
    `Title: ${f.title || j.youtube.title}`, "",
    "Description:", f.description || j.youtube.description, "",
    `Permalink: ${f.permalink || ""}`, `Keywords: ${f.keywords || ""}`, "Up Next Order: Standard", "",
    "Files: video.mp4 (drag into the upload box) · thumbnail.jpg (Thumbnail box)", "",
    "After it's uploaded: copy the embed code and paste it into Admin → Videos → Mediavine prep.",
  ];
  fs.writeFileSync(path.join(dir, "upload-info.txt"), lines.join("\r\n"));
  j.dest = path.join(dir, "video.mp4");
}

// ── HTTP ──
function send(res, code, body, origin) {
  const h = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (origin && ORIGIN_OK.test(origin)) Object.assign(h, { "Access-Control-Allow-Origin": origin, Vary: "Origin" });
  res.writeHead(code, h);
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let s = "";
    req.on("data", (d) => { s += d; if (s.length > 64e3) { reject(new Error("Too big")); req.destroy(); } });
    req.on("end", () => { try { resolve(JSON.parse(s || "{}")); } catch { reject(new Error("Bad JSON")); } });
  });
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || "";
  // Only the Film Manager's page (or a tool on this PC, which sends no Origin).
  if (origin && !ORIGIN_OK.test(origin)) return send(res, 403, { error: "Not allowed" });
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": origin, Vary: "Origin", "Access-Control-Allow-Methods": "GET, POST, DELETE",
      "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Private-Network": "true", "Access-Control-Max-Age": "600",
    });
    return res.end();
  }
  const url = new URL(req.url, "http://127.0.0.1");
  try {
    if (req.method === "GET" && url.pathname === "/status") {
      YT = YT || findYtDlp();
      return send(res, 200, { ok: true, ytdlp: YT?.version || null, ffmpeg: !!FFMPEG, filmRoot: FILM_ROOT, rootFound: fs.existsSync(FILM_ROOT) }, origin);
    }
    if (req.method === "GET" && url.pathname === "/jobs") return send(res, 200, { jobs: [...jobs.values()].map(view) }, origin);
    if (req.method === "POST" && url.pathname === "/fetch") {
      // JSON only: a plain cross-site form can't send it without the browser asking first.
      if (!/^application\/json/i.test(req.headers["content-type"] || "")) return send(res, 415, { error: "JSON only" }, origin);
      const b = await readBody(req);
      let link;
      try { link = new URL(String(b.url || "").trim()); } catch { return send(res, 400, { error: "That isn't a link." }, origin); }
      if (!/^https?:$/.test(link.protocol)) return send(res, 400, { error: "Links only (http / https)." }, origin);
      const folder = String(b.folder || "");
      const file = String(b.file || "");
      if (!TV_FOLDER.test(folder) || !FILE_OK.test(file) || file.includes("..")) return send(res, 400, { error: "Bad folder or file name." }, origin);
      if (!fs.existsSync(FILM_ROOT)) return send(res, 400, { error: `The film folder isn't on this PC: ${FILM_ROOT}` }, origin);
      const dest = path.join(FILM_ROOT, folder, file);
      const busy = [...jobs.values()].find((j) => j.dest === dest && ["queued", "downloading", "merging"].includes(j.state));
      if (busy) return send(res, 200, { job: view(busy) }, origin);
      const id = `j${Date.now().toString(36)}${(seq += 1)}`;
      const j = { id, url: link.href, folder, file, dest, meta: b.meta || {}, createdAt: Date.now() };
      // Already downloaded (and not asked to replace): done straight away, so the page puts it on the game.
      if (fs.existsSync(dest) && !b.replace) Object.assign(j, { state: "done", pct: 100, bytes: fs.statSync(dest).size, existed: true, doneAt: Date.now() });
      else j.state = "queued";
      jobs.set(id, j);
      startNext();
      return send(res, 200, { job: view(j) }, origin);
    }
    if (req.method === "POST" && url.pathname === "/mvprep") {
      if (!/^application\/json/i.test(req.headers["content-type"] || "")) return send(res, 415, { error: "JSON only" }, origin);
      const b = await readBody(req);
      let link;
      try { link = new URL(String(b.url || "").trim()); } catch { return send(res, 400, { error: "That isn't a link." }, origin); }
      if (!/^https?:$/.test(link.protocol)) return send(res, 400, { error: "Links only (http / https)." }, origin);
      const name = String(b.name || "").trim();
      if (!MV_NAME.test(name) || name.includes("..")) return send(res, 400, { error: "Bad folder name." }, origin);
      const dir = path.join(MV_ROOT, name);
      const busy = [...jobs.values()].find((j) => j.dir === dir && ["queued", "downloading", "merging"].includes(j.state));
      if (busy) return send(res, 200, { job: view(busy) }, origin);
      const id = `m${Date.now().toString(36)}${(seq += 1)}`;
      const j = { id, kind: "mediavine", url: link.href, dir, folder: "Mediavine", file: `${name}.mp4`, dest: path.join(dir, "video.mp4"), meta: { fields: b.fields || {} }, createdAt: Date.now(), state: "queued" };
      jobs.set(id, j);
      startNext();
      return send(res, 200, { job: view(j) }, origin);
    }
    if (req.method === "POST" && url.pathname === "/reveal") {
      // Opens a finished job's folder in Explorer (only paths this helper made).
      if (!/^application\/json/i.test(req.headers["content-type"] || "")) return send(res, 415, { error: "JSON only" }, origin);
      const b = await readBody(req);
      const j = jobs.get(String(b.id || ""));
      const target = j && (j.kind === "mediavine" ? j.dir : j.dest);
      if (!target || !fs.existsSync(target)) return send(res, 404, { error: "Nothing to open yet." }, origin);
      spawn("explorer.exe", [target], { detached: true, stdio: "ignore", windowsHide: false }).unref();
      return send(res, 200, { ok: true }, origin);
    }
    const m = url.pathname.match(/^\/jobs\/([\w-]+)$/);
    if (req.method === "DELETE" && m) {
      const j = jobs.get(m[1]);
      if (!j) return send(res, 404, { error: "No such job" }, origin);
      if (j.proc) { j.state = "cancelled"; stop(j.proc); } else if (j.state === "queued") j.state = "cancelled"; else jobs.delete(j.id);
      return send(res, 200, { ok: true }, origin);
    }
    return send(res, 404, { error: "Not found" }, origin);
  } catch (e) {
    return send(res, 500, { error: e.message }, origin);
  }
});
// Closing the helper stops its downloads (no orphan yt-dlp left writing).
const quit = () => { [...jobs.values()].forEach((j) => { if (j.proc) { j.state = "cancelled"; stop(j.proc); } }); process.exit(0); };
process.on("SIGINT", quit);
process.on("SIGBREAK", quit);
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") { console.log(`The Film Helper is already running (port ${PORT}).`); process.exit(0); }
  throw e;
});
server.listen(PORT, "127.0.0.1", () => {
  log(`Film Helper on http://127.0.0.1:${PORT} · yt-dlp ${YT?.version || "MISSING (winget install yt-dlp.yt-dlp)"} · film root ${FILM_ROOT}`);
  console.log("Leave this window open while TV copies download. Ctrl+C to stop.");
});
