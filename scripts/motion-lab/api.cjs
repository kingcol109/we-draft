// scripts/motion-lab/api.cjs — DEV ONLY. Mounted by src/setupProxy.js under `npm start`; never part of the
// production build or Vercel. Serves Admin → Motion Lab from this PC's disk:
//
//   GET  /api/motion/plays                    every play file in the capture data folder (summary rows)
//   GET  /api/motion/play?game=&play=         one play, slimmed for the viewer
//   GET  /api/motion/frame?game=&play=&frame=&view=wide|ez   one film frame as JPEG (ffmpeg, from the play's video)
//   GET  /api/motion/video?game=&play=        the play's film file, streamed with Range support (the film panel plays it)
//   GET  /api/motion/tags                     the tag library { vocab, tags }
//   POST /api/motion/tags  { vocab?, tags?, people?, swaps? }  save it (atomic write + .bak); swaps = track
//                                             identity fixes {game, play, a, b, from} (two players' tracks trade from a frame)
//   GET  /api/motion/films?season=2026|2025   that season's All-22 folder, each film probed (size, fps) — which are worth processing
//   GET  /api/motion/process                  film-processing jobs (status files of process_game.py: steps, %, ETA)
//   POST /api/motion/process { season, file, offense, defense, plays?, force?, mode? }  (mode "pbp" = prep only for Play by play)   start processing a film (one job at a time)
//   POST /api/motion/process/stop { game }    stop a running job (it resumes from the last finished step next time)
//   GET  /api/motion/pbp/games                 games ready for Play by play (have segments): plays, tracked count
//   GET  /api/motion/pbp/game?game=            one game's plays (film spans + shots) and which are tracked
//   GET  /api/motion/pbp/video?game=           the game's whole film, streamed (Range)
//   GET  /api/motion/pbp/status                the tracking queue (track_queue.py): current play + stage, waiting, done, failed
//   POST /api/motion/pbp/track { game, play, cancel? }   queue a play for tracking (starts the worker), or take it off
//   GET  /api/motion/roster?team=&year=          a team's CFBD roster (cached on disk) — to name the players you tag
//   GET  /api/motion/anim / POST { off }      animation choices for the 3D view: clip ids switched off (library/motion-anim.json)
//   GET  /api/motion/mocap?force=1            Mixamo clips (library/mixamo/*.fbx, converted in Blender) for the running body
//   GET  /api/motion/clips?force=1            the tags turned into animation clips for the 3D proof of concept
//                                             (scripts/motion-lab/clips.cjs; cached in library/motion-clips.json)
//   GET  /api/motion/animations / POST { op } the numbered animation library (library/motion-animations.json)
//   GET  /api/motion/takes[/:id] / POST { op } Animation Tester takes (library/anim-takes/*.json)
//   GET  /api/motion/anim-tuning / POST { values }  the tester's animation-wide sliders (library/motion-anim-tuning.json)
//   GET  /api/motion/models/:name.glb         player models for the 3D view (library/models/*.glb, built in Blender by
//                                             scripts/blender/build_player.py)
//
// The play files come from the local film -> motion pipeline (C:\Tools\video-ai\pose\capture, threed.write).
// Nothing here is uploaded anywhere.
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const DATA = process.env.MOTION_DATA || "C:/KC Holdings/KC Entertainment/Film Enhanced/Pose Test/capture/data";
const LIB = process.env.MOTION_LIBRARY || path.join(path.dirname(DATA), "library");
const TAGS = path.join(LIB, "motion-tags.json");
const CAPTURE = process.env.MOTION_CAPTURE || "C:/Tools/video-ai/pose/capture";
const CAP_WORK = path.join(CAPTURE, "work");
const JOBS = path.join(CAP_WORK, "jobs");
const PY = process.env.MOTION_PYTHON || "C:/Tools/video-ai/pose-venv/Scripts/python.exe";
// Film folders by season ("All22 store" is the 2025 season — see the Film Manager's seasonOf).
const SEASONS = { 2026: "C:/KC Holdings/KC Entertainment/Al22 2026", 2025: "C:/KC Holdings/KC Entertainment/All22 store" };
const YEAR = 2026;

// Starting vocabulary: position -> actions. The admin adds their own; saved actions come back next time.
// "General" = any position: novelty / everyday movement worth an animation (falls, getting up, celebrations).
const POSITIONS = ["General", "QB", "RB", "WR", "TE", "OT", "OG", "C", "DL", "EDGE", "LB", "DB"];
const OL = ["Pass set", "Run block (drive)", "Reach block", "Pull", "Double team", "Climb to LB", "Cut block", "Beaten"];
const DEFAULT_VOCAB = {
  General: ["Falling down", "Getting up", "Stumble", "Dive", "Pile-up", "Jog back to the huddle", "Celebration", "Helping a teammate up", "Hands on hips / resting", "Track swap"],
  QB: ["Shotgun drop", "Under-center drop", "Play-action fake", "Handoff", "Throw", "Scramble", "Designed run", "Sack taken", "Slide"],
  RB: ["Handoff run", "Cut", "Bounce outside", "Pass protection", "Route", "Catch", "Juke", "Stiff arm", "Lead block", "Tackled"],
  WR: ["Release", "Go", "Slant", "Curl", "Out", "In / dig", "Post", "Corner", "Screen", "Catch", "Run after catch", "Stalk block"],
  TE: ["Inline block", "Run block", "Pass protection", "Release", "Route", "Catch", "Run after catch"],
  OT: OL, OG: OL, C: ["Snap", ...OL],
  DL: ["Get-off", "Pass rush", "Bull rush", "Swim / rip", "Stunt", "Run fit", "Pursuit", "Tackle", "Sack"],
  // EDGE: the end / stand-up rusher outside the tackle (the 2D sim's DE). Until there are EDGE tags the 3D view
  // borrows the DL tags whose notes are edge work (see src/sim/anim/profiles.js).
  EDGE: ["Get-off", "Stance (two-point)", "Speed rush", "Outside move", "Inside move", "Bull rush", "Long arm", "Stunt", "Set the edge", "Squeeze / spill", "Contain", "Pursuit", "Tackle", "Sack", "Drop"],
  LB: ["Read step", "Blitz", "Zone drop", "Man coverage", "Run fit", "Fill", "Pursuit", "Tackle"],
  DB: ["Backpedal", "Press", "Zone drop", "Man coverage", "Break on ball", "Deflection", "Pursuit", "Tackle"],
};

const okId = (s) => typeof s === "string" && /^[A-Za-z0-9_.\-]+$/.test(s);
const playPath = (game, play) => path.join(DATA, `${game}_play${String(play).padStart(3, "0")}.json`);
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const listCache = new Map();             // file -> { mtime, row }
const playCache = new Map();             // file -> { mtime, doc }
const metaCache = new Map();             // file -> { mtime, video, fps, ez }

function metaOf(file) {
  const st = fs.statSync(file); const hit = metaCache.get(file);
  if (hit && hit.mtime === st.mtimeMs) return hit;
  const D = readJson(file);
  const m = { mtime: st.mtimeMs, video: D.video, fps: D.fps || 59.94, ez: D.ezOffsetFrames || 0 };
  metaCache.set(file, m); return m;
}

function loadTags() {
  let t = { vocab: {}, tags: [] };
  try { t = readJson(TAGS); } catch (e) { /* first run */ }
  const vocab = {};
  POSITIONS.forEach((p) => { vocab[p] = Array.from(new Set([...(DEFAULT_VOCAB[p] || []), ...((t.vocab || {})[p] || [])])); });
  Object.keys(t.vocab || {}).forEach((p) => { if (!vocab[p]) vocab[p] = t.vocab[p]; });
  return { vocab, positions: Array.from(new Set([...POSITIONS, ...Object.keys(t.vocab || {})])), tags: t.tags || [], people: t.people || [], swaps: t.swaps || [] };
}

function saveTags(body) {
  fs.mkdirSync(LIB, { recursive: true });
  const cur = loadTags();
  const out = { version: 1, saved: new Date().toISOString(), vocab: body.vocab || cur.vocab, tags: Array.isArray(body.tags) ? body.tags : cur.tags,
    people: Array.isArray(body.people) ? body.people : cur.people, swaps: Array.isArray(body.swaps) ? body.swaps : cur.swaps };
  if (fs.existsSync(TAGS)) fs.copyFileSync(TAGS, TAGS + ".bak");
  fs.writeFileSync(TAGS + ".tmp", JSON.stringify(out, null, 1));
  fs.renameSync(TAGS + ".tmp", TAGS);
  return out;
}

function summary(file) {
  const st = fs.statSync(file); const hit = listCache.get(file);
  if (hit && hit.mtime === st.mtimeMs) return hit.row;
  const D = readJson(file);
  const sc = D.scorecard || {}; const c = D.cfbd || {}; const b = D.ball || {};
  const row = {
    game: D.game, play: D.play, offense: D.offenseTeam, defense: D.defenseTeam, made: D.made,
    cfbd: c.text ? { text: c.text, kind: c.kind, down: c.down, distance: c.distance, confirmed: !!c.confirmed } : null,
    ball: b.ok ? b.playType : null,
    players: sc.players, full3d: sc.full3d, clean: sc.cleanPlayerSeconds, seconds: sc.playSeconds,
    healthy: D.health ? !!D.health.ok : null,
  };
  listCache.set(file, { mtime: st.mtimeMs, row });
  return row;
}

function slim(D) {
  return {
    game: D.game, play: D.play, made: D.made, offenseTeam: D.offenseTeam, defenseTeam: D.defenseTeam, fps: D.fps,
    snapFrame: D.snapFrame, endFrame: D.endFrame, ezOffsetFrames: D.ezOffsetFrames, joints: D.joints,
    sides: D.sides, cfbd: D.cfbd, ball: D.ball, formation: D.formation, scorecard: D.scorecard,
    hasVideo: !!(D.video && fs.existsSync(D.video)),
    players: (D.players || []).map((p) => ({
      id: p.id, role: p.role, side: p.side, pos: p.pos, frames: p.frames, ground: p.ground, joints: p.joints, flag: p.flag,
      boxWide: p.film && p.film.boxWide, boxEz: p.film && p.film.boxEz,
    })),
  };
}

function frameJpeg(video, seconds, res) {
  const args = ["-hide_banner", "-loglevel", "error", "-ss", seconds.toFixed(4), "-i", video, "-frames:v", "1", "-q:v", "4", "-f", "image2pipe", "-vcodec", "mjpeg", "-"];
  const ff = spawn("ffmpeg", args, { windowsHide: true });
  const chunks = [];
  ff.stdout.on("data", (d) => chunks.push(d));
  ff.on("error", (e) => { if (!res.headersSent) res.status(500).json({ error: `ffmpeg: ${e.message}` }); });
  ff.on("close", (code) => {
    if (res.headersSent) return;
    if (code !== 0 || !chunks.length) return res.status(500).json({ error: "No frame (ffmpeg failed)." });
    res.set("Content-Type", "image/jpeg"); res.set("Cache-Control", "max-age=86400"); res.send(Buffer.concat(chunks));
  });
}

// ==================================================================== film processing
// Which films are worth the GPU time: the pipeline is built for 1280x720 @ 59.94 (1080p @ 59.94 is scaled down
// once). Half-frame-rate files (29.97) gave a third of the clean data on the FSU test — not recommended.
const PROBES = path.join(LIB, "film-probe.json");
const ALIASES = { "Miami (FL)": "Miami", "Southern Methodist": "SMU", "Central Florida": "UCF", "Southern California": "USC", "Brigham Young": "BYU",
  "Louisiana State": "LSU", "Texas Christian": "TCU", "Mississippi": "Ole Miss", "Massachusetts": "UMass", "Connecticut": "UConn",
  "Nevada-Las Vegas": "UNLV", "Alabama-Birmingham": "UAB", "Texas-San Antonio": "UTSA", "Texas-El Paso": "UTEP",
  Fsu: "Florida State", "Miami Ohio": "Miami (OH)", "Southern Mississippi": "Southern Miss", "Hawaii": "Hawai'i", "San Jose State": "San José State" };
const titleCase = (t) => (t === t.toUpperCase() ? t.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Usc|Lsu|Tcu|Smu|Ucf|Byu|Ucla|Utsa|Utep|Unlv|Uab)\b/g, (m) => m.toUpperCase()).replace(/A&m/g, "A&M") : t);
const teamName = (t) => { const n = titleCase(t.trim()); return ALIASES[n] || n; };
function parseFilm(file) {
  const base = file.replace(/\.[^.]+$/, "");
  const wk = base.match(/^(\d+)\s*-\s*/);
  const tag = (base.match(/\(([A-Za-z][^)]*)\)\s*$/) || [])[1] || null;          // "(PLAYOFF)", "(CONFERENCE CHAMPIONSHIP GAME)"
  const rest = base.replace(/^\d+\s*-\s*/, "").replace(/^\d{4}\s+/, "").replace(/(\s*\((\d+|[A-Za-z][^)]*)\))+$/, "");
  const m = rest.match(/^(.+?)\s+O\s+vs[.-]?\s+(.+?)(?:\s+D)?$/i);
  return { week: wk ? Number(wk[1]) : null, offense: m ? teamName(m[1]) : null, defense: m ? teamName(m[2]) : null, note: tag ? titleCase(tag) : null };
}
function ffprobe(file) {
  return new Promise((resolve) => {
    const ff = spawn("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate:format=duration", "-of", "json", file], { windowsHide: true });
    let out = ""; ff.stdout.on("data", (d) => { out += d; });
    ff.on("error", () => resolve(null));
    ff.on("close", () => {
      try {
        const j = JSON.parse(out); const st = (j.streams || [])[0] || {}; const [a, b] = String(st.r_frame_rate || "0/1").split("/").map(Number);
        resolve({ width: st.width, height: st.height, fps: b ? Math.round((a / b) * 100) / 100 : 0, duration: Number((j.format || {}).duration) || null });
      } catch (e) { resolve(null); }
    });
  });
}
const quality = (p) => {
  if (!p || !p.width) return { level: "unknown", why: "couldn't read the file" };
  const hi = (p.width === 1280 && p.height === 720) || (p.width === 1920 && p.height === 1080);
  if (hi && Math.abs(p.fps - 59.94) < 0.1) return { level: "good", why: `${p.height}p @ 60 fps${p.width === 1920 ? " (scaled to 720p once)" : ""}` };
  if (p.height >= 720) return { level: "untested", why: `${p.height}p @ ${p.fps} fps — half frame rate, untested` };
  return { level: "low", why: `${p.width}x${p.height} @ ${p.fps} fps — too small` };
};
let probing = null;
async function listFilms(season) {
  const FILMS = SEASONS[season];
  let cache = {}; try { cache = readJson(PROBES); } catch (e) { /* first run */ }
  const files = fs.readdirSync(FILMS).filter((f) => /\.(mp4|mkv|mov|m4v)$/i.test(f));
  const todo = [];
  const rows = files.map((f) => {
    const full = path.join(FILMS, f); const st = fs.statSync(full); const key = `${season}/${f}|${st.size}|${Math.round(st.mtimeMs)}`;
    if (!cache[key]) todo.push({ key, full });
    return { file: f, path: full.replace(/\\/g, "/"), size: st.size, key };
  });
  if (todo.length) {
    while (probing) await probing;                  // another season's probe run: wait, then do ours
    probing = (async () => {                        // probe 6 at a time, save as we go
      for (let i = 0; i < todo.length; i += 6) {
        const got = await Promise.all(todo.slice(i, i + 6).map((t) => ffprobe(t.full)));
        got.forEach((g, k) => { if (g) cache[todo[i + k].key] = g; });
        fs.mkdirSync(LIB, { recursive: true }); fs.writeFileSync(PROBES, JSON.stringify(cache));
      }
    })().finally(() => { probing = null; });
    await probing;
  }
  // films already processed: their game config names the film (video or sourceVideo)
  const done = {};
  try {
    fs.readdirSync(path.join(CAP_WORK, "games")).filter((f) => f.endsWith(".json") && !/cfbd/.test(f)).forEach((f) => {
      try { const c = readJson(path.join(CAP_WORK, "games", f)); [c.video, c.sourceVideo].filter(Boolean).forEach((v) => { done[path.resolve(v).toLowerCase()] = f.replace(/\.json$/, ""); }); } catch (e) { /* skip */ }
    });
  } catch (e) { /* no configs yet */ }
  const playCount = {};
  try { fs.readdirSync(DATA).forEach((f) => { const m = f.match(/^(.+)_play\d{3}\.json$/); if (m) playCount[m[1]] = (playCount[m[1]] || 0) + 1; }); } catch (e) { /* none */ }
  return rows.map((r) => {
    const p = cache[r.key] || null; const q = quality(p); const game = done[path.resolve(r.path).toLowerCase()] || null;
    return { file: r.file, path: r.path, size: r.size, season, ...parseFilm(r.file), probe: p, quality: q.level, why: q.why, recommended: q.level === "good",
      game, playFiles: game ? playCount[game] || 0 : 0 };
  }).sort((a, b) => (b.recommended - a.recommended) || ((a.week || 0) - (b.week || 0)) || a.file.localeCompare(b.file));
}
const slug = (t) => String(t || "").replace(/[^A-Za-z0-9]/g, "");
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
function jobs() {
  if (!fs.existsSync(JOBS)) return [];
  return fs.readdirSync(JOBS).filter((f) => f.endsWith(".status.json")).map((f) => {
    try {
      const s = readJson(path.join(JOBS, f));
      if (s.state === "running" && !alive(s.pid)) s.state = "stopped";       // crashed / stopped / PC restarted
      return s;
    } catch (e) { return null; }
  }).filter(Boolean).sort((a, b) => (b.started || 0) - (a.started || 0));
}
// ==================================================================== play by play
// Motion Lab → Play by play: go through a game's film play by play, click the players to clip; plays that aren't
// tracked yet go on a queue that C:\Tools\video-ai\pose\capture\track_queue.py works through one at a time.
const PBP_QUEUE = path.join(JOBS, "pbp_queue.json"), PBP_STATUS = path.join(JOBS, "pbp_status.json"), PBP_PID = path.join(JOBS, "pbp_worker.pid");
const readPy = (p, d) => { try { return JSON.parse(fs.readFileSync(p, "utf8").replace(/\bNaN\b|-?Infinity\b/g, "null")); } catch (e) { return d; } };
function gameCfg(game) {
  const cfg = readPy(path.join(CAP_WORK, "games", `${game}.json`), null);
  if (!cfg) return null;
  const dir = cfg.work ? path.join(CAP_WORK, cfg.work) : CAP_WORK;
  return { ...cfg, dir, segPath: path.join(dir, cfg.segments || "segments.json"), gcPath: path.join(dir, cfg.gamecal || "gamecal.json") };
}
const trackedPlays = (game) => (fs.existsSync(DATA) ? fs.readdirSync(DATA) : []).map((f) => f.startsWith(`${game}_play`) && f.match(/_play(\d{3})\.json$/)).filter(Boolean).map((m) => Number(m[1]));
function pbpWorkerAlive() {
  try { return alive(Number(fs.readFileSync(PBP_PID, "utf8"))); } catch (e) { return false; }
}
function pbpStatus() {
  const st = readPy(PBP_STATUS, {}); const running = pbpWorkerAlive();
  return { queue: readPy(PBP_QUEUE, []), current: running ? st.current || null : null, running, done: st.done || [], failed: st.failed || [], avgSecs: st.avgSecs || null };
}
function pbpStartWorker() {
  if (pbpWorkerAlive()) return;
  fs.mkdirSync(JOBS, { recursive: true });
  const out = fs.openSync(path.join(JOBS, "pbp_worker.out.log"), "a");
  const child = spawn(PY, ["-u", "track_queue.py"], { cwd: CAPTURE, detached: true, windowsHide: true, stdio: ["ignore", out, out], env: { ...process.env, PYTHONUNBUFFERED: "1" } });
  fs.writeFileSync(PBP_PID, String(child.pid));          // the worker rewrites it; written here too so a second click doesn't start a second one
  child.unref();
}
function cfbdKey() {
  if (process.env.CFBD_API_KEY) return process.env.CFBD_API_KEY;
  try { const m = fs.readFileSync(path.join(__dirname, "..", "..", ".env"), "utf8").match(/^CFBD_API_KEY=(.*)$/m); return m ? m[1].trim().replace(/^"|"$/g, "") : null; } catch (e) { return null; }
}
async function roster(team, year) {
  const dir = path.join(LIB, "rosters"); const file = path.join(dir, `${year}_${slug(team)}.json`);
  if (fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < 7 * 864e5) return readJson(file);
  const key = cfbdKey(); if (!key) throw new Error("CFBD_API_KEY not set");
  const r = await fetch(`https://api.collegefootballdata.com/roster?year=${year}&team=${encodeURIComponent(team)}`, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" } });
  if (!r.ok) throw new Error(`CFBD roster HTTP ${r.status}`);
  const rows = (await r.json()).map((p) => ({ id: p.id, name: `${p.firstName || ""} ${p.lastName || ""}`.trim(), jersey: p.jersey, pos: p.position, team: p.team, height: p.height, weight: p.weight, year: p.year }))
    .sort((a, b) => (a.jersey ?? 999) - (b.jersey ?? 999));
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(rows));
  return rows;
}

module.exports = function mountMotionLab(app, express) {
  app.get("/api/motion/films", async (req, res) => {
    try {
      const season = Number(req.query.season) || YEAR; const FILMS = SEASONS[season];
      if (!FILMS || !fs.existsSync(FILMS)) return res.json({ season, seasons: Object.keys(SEASONS).map(Number), films: [], error: `No film folder for ${season}.` });
      res.json({ season, seasons: Object.keys(SEASONS).map(Number).sort((a, b) => b - a), folder: FILMS, films: await listFilms(season) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/motion/process", (req, res) => {
    try { res.json({ jobs: jobs() }); } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/motion/process", express.json(), async (req, res) => {
    try {
      const { file, offense, defense, plays, force, mode } = req.body || {};
      const season = Number((req.body || {}).season) || YEAR;
      if (!SEASONS[season]) return res.status(400).json({ error: "Unknown season." });
      const running = jobs().find((j) => j.state === "running");
      if (running) return res.status(409).json({ error: `Already processing ${running.game} — one film at a time (it uses the whole GPU).` });
      const film = (await listFilms(season)).find((f) => f.file === file);
      if (!film) return res.status(404).json({ error: "No such film." });
      if (!film.recommended && !force) return res.status(400).json({ error: `Not a recommended film (${film.why}) — use Start anyway.` });
      if (!offense || !defense) return res.status(400).json({ error: "Need the offense and defense team." });
      // Find the game on CFBD (checks the team names, and gives the week when the file name has none).
      const key = cfbdKey(); let week = film.week, cfbdGame = null, cfbdType = "regular";
      if (key) {
        const r = await fetch(`https://api.collegefootballdata.com/games?year=${season}&seasonType=both&team=${encodeURIComponent(offense)}`, { headers: { Authorization: `Bearer ${key}` } });
        const games = r.ok ? await r.json() : [];
        if (!games.length) return res.status(400).json({ error: `CFBD has no ${season} games for "${offense}" — check the offense name (CFBD spelling).` });
        // two meetings (regular season + title game / playoff): the file's "(PLAYOFF)" / "(…CHAMPIONSHIP…)" picks the postseason one
        const post = /playoff|championship|bowl/i.test(film.note || "");
        const g = games.filter((x) => [x.homeTeam, x.awayTeam].includes(defense))
          .sort((a, b) => ((a.seasonType === "postseason") === post ? -1 : 1) - ((b.seasonType === "postseason") === post ? -1 : 1) || (a.week === week ? -1 : 0) - (b.week === week ? -1 : 0)
            || (/championship/i.test(film.note || "") ? (b.week || 0) - (a.week || 0) : 0))[0];
        if (!g) return res.status(400).json({ error: `CFBD has no ${offense} game against "${defense}" in ${season} — check the defense name.` });
        week = g.week; cfbdGame = g.id; cfbdType = g.seasonType;
      }
      if (!week) return res.status(400).json({ error: "No week in the file name and CFBD couldn't be asked." });
      const game = film.game || `${season}w${String(week).padStart(2, "0")}${cfbdType === "postseason" ? "p" : ""}_${slug(offense)}-O_vs_${slug(defense)}`;
      if (!okId(game)) return res.status(400).json({ error: "Bad game id." });
      const p = film.probe || {};
      const job = { game, source: film.path, offense, defense, week, cfbdGame, seasonType: cfbdType, year: season, plays: plays === "all" || !plays ? "all" : Number(plays),
        width: p.width, height: p.height, fps: p.fps, duration: p.duration, force: !!force, mode: mode === "pbp" ? "pbp" : "game", at: new Date().toISOString() };
      fs.mkdirSync(JOBS, { recursive: true });
      const jobFile = path.join(JOBS, `${game}.job.json`);
      fs.writeFileSync(jobFile, JSON.stringify(job, null, 1));
      const out = fs.openSync(path.join(JOBS, `${game}.out.log`), "a");
      const child = spawn(PY, ["-u", "process_game.py", jobFile], { cwd: CAPTURE, detached: true, windowsHide: true, stdio: ["ignore", out, out],
        env: { ...process.env, CFBD_API_KEY: cfbdKey() || "", PYTHONUNBUFFERED: "1" } });
      child.unref();
      res.json({ ok: true, game, pid: child.pid });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/motion/process/stop", express.json(), (req, res) => {
    try {
      const j = jobs().find((x) => x.game === (req.body || {}).game && x.state === "running");
      if (!j) return res.status(404).json({ error: "That job isn't running." });
      spawn("taskkill", ["/PID", String(j.pid), "/T", "/F"], { windowsHide: true }).on("close", () => {
        try {                                              // mark it stopped (the runner was killed, it can't)
          const f = path.join(JOBS, `${j.game}.status.json`); const s = readJson(f);
          s.state = "stopped"; s.steps.forEach((x) => { if (x.state === "running") x.state = "stopped"; });
          fs.writeFileSync(f, JSON.stringify(s, null, 1));
        } catch (e) { /* ignore */ }
        res.json({ ok: true });
      });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/motion/pbp/games", (req, res) => {
    try {
      const dir = path.join(CAP_WORK, "games");
      const games = (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((f) => /^\d{4}w\d\d[a-z]?_.+\.json$/.test(f)).map((f) => {
        const game = f.replace(/\.json$/, ""); const c = gameCfg(game);
        if (!c || !fs.existsSync(c.segPath)) return null;
        const seg = readPy(c.segPath, { plays: [] }); const gc = readPy(c.gcPath, {});
        return { game, offense: c.offenseTeam, defense: c.defenseTeam, plays: (seg.plays || []).length, tracked: trackedPlays(game).length, ready: !!(gc.wide && gc.ez), wide: !!gc.wide };
      }).filter(Boolean).sort((a, b) => (a.game < b.game ? 1 : -1));
      res.json({ games });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get("/api/motion/pbp/game", (req, res) => {
    try {
      const { game } = req.query; if (!okId(game)) return res.status(400).json({ error: "Bad game." });
      const c = gameCfg(game); if (!c || !fs.existsSync(c.segPath)) return res.status(404).json({ error: "That game isn't split into plays yet." });
      const seg = readPy(c.segPath, { plays: [] }); const snaps = readPy(path.join(c.dir, "snaps.json"), {}); const tracked = new Set(trackedPlays(game));
      const plays = (seg.plays || []).map((p) => ({ play: p.play, t0: p.t0, t1: p.t1, shots: (p.shots || []).map((s) => ({ t0: s.t0, t1: s.t1, kind: s.kind })),
        snap: snaps[`${p.play}_wide`] ? snaps[`${p.play}_wide`].snap : null, tracked: tracked.has(p.play) }));
      res.json({ game, offense: c.offenseTeam, defense: c.defenseTeam, fps: 59.94, hasVideo: !!(c.video && fs.existsSync(c.video)), plays });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get("/api/motion/pbp/video", (req, res) => {
    try {
      const { game } = req.query; if (!okId(game)) return res.status(400).json({ error: "Bad game." });
      const c = gameCfg(game); if (!c || !c.video || !fs.existsSync(c.video)) return res.status(404).json({ error: "Film file not on this PC." });
      res.sendFile(path.resolve(c.video), { acceptRanges: true, headers: { "Content-Type": "video/mp4", "Cache-Control": "no-cache" } });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get("/api/motion/pbp/status", (req, res) => {
    try { res.json(pbpStatus()); } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.post("/api/motion/pbp/track", express.json(), (req, res) => {
    try {
      const { game, play, cancel } = req.body || {}; const n = Number(play);
      if (!okId(game) || !Number.isInteger(n)) return res.status(400).json({ error: "Bad game/play." });
      if (!gameCfg(game)) return res.status(404).json({ error: "No such game." });
      fs.mkdirSync(JOBS, { recursive: true });
      const Q = readPy(PBP_QUEUE, []); const st = pbpStatus();
      const cur = st.current && st.current.game === game && st.current.play === n;
      const rest = Q.filter((q) => !(q.game === game && Number(q.play) === n));
      if (cancel) {
        if (cur) return res.status(409).json({ error: "That play is being tracked right now." });
        fs.writeFileSync(PBP_QUEUE, JSON.stringify(rest, null, 1)); return res.json({ ok: true, ...pbpStatus() });
      }
      if (rest.length === Q.length) fs.writeFileSync(PBP_QUEUE, JSON.stringify([...Q, { game, play: n, at: new Date().toISOString() }], null, 1));
      pbpStartWorker();
      res.json({ ok: true, ...pbpStatus() });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/motion/roster", async (req, res) => {
    try {
      const team = String(req.query.team || ""); const year = Number(req.query.year) || YEAR;
      if (!team || team.length > 60) return res.status(400).json({ error: "Bad team." });
      res.json({ team, year, players: await roster(team, year) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  const ANIM = path.join(LIB, "motion-anim.json");
  app.get("/api/motion/anim", (req, res) => {
    try { res.json(fs.existsSync(ANIM) ? JSON.parse(fs.readFileSync(ANIM, "utf8")) : { off: [] }); } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.post("/api/motion/anim", express.json(), (req, res) => {
    try {
      const off = Array.isArray(req.body && req.body.off) ? req.body.off.filter((x) => typeof x === "string" && okId(x)) : [];
      const doc = { saved: new Date().toISOString(), off };
      fs.writeFileSync(ANIM + ".tmp", JSON.stringify(doc, null, 1)); fs.renameSync(ANIM + ".tmp", ANIM);
      res.json(doc);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  // The animation library (Motion Lab → Animations; src/sim/anim/library.js): numbered animations, numbers
  // never reused. POST { op: "add", anims: [..] } | { op: "update", num, patch } | { op: "delete", num }
  const ANIMS = path.join(LIB, "motion-animations.json");
  const loadAnims = () => (fs.existsSync(ANIMS) ? JSON.parse(fs.readFileSync(ANIMS, "utf8")) : { version: 1, next: 1, anims: [] });
  const ANIM_POS = ["Generic", "QB", "RB", "WR", "TE", "OT", "OG", "C", "DL", "EDGE", "LB", "DB"];
  const ANIM_STATUS = ["draft", "working", "approved", "retired"];
  const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const num = (v, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : null);
  const cleanSpec = (s) => {
    const pt = (a, k) => (Array.isArray(a) && a.length === k && a.every((x) => Number.isFinite(+x)) ? a.map((x) => num(x, -2, 3)) : null);
    if (!s || typeof s !== "object") return null;
    const out = { hip: pt(s.hip, 2), sho: pt(s.sho, 2), feet: { l: pt(s.feet && s.feet.l, 2), r: pt(s.feet && s.feet.r, 2) }, hands: { l: pt(s.hands && s.hands.l, 3), r: pt(s.hands && s.hands.r, 3) } };
    return out.hip && out.sho && out.feet.l && out.feet.r && out.hands.l && out.hands.r ? out : null;
  };
  const cleanSource = (s) => {
    if (!s || typeof s !== "object") return { type: "none" };
    if (s.type === "film" && okId(s.clip)) return { type: "film", clip: s.clip, in: num(s.in, 0, 600) || 0, out: num(s.out, 0, 600), flip: !!s.flip };
    if (s.type === "stance") { const spec = cleanSpec(s.spec); if (spec) return { type: "stance", spec }; }
    return { type: "none" };
  };
  const cleanAnim = (a, base) => {
    const o = { ...(base || {}) };
    if ("pos" in a) o.pos = ANIM_POS.includes(a.pos) ? a.pos : o.pos || "Generic";
    if ("cat" in a) o.cat = /^[A-Za-z]{1,30}$/.test(a.cat) ? a.cat : o.cat || "other";
    if ("kind" in a) o.kind = str(a.kind, 60);
    if ("name" in a) o.name = str(a.name, 140);
    if ("notes" in a) o.notes = str(a.notes, 4000);
    if ("status" in a) o.status = ANIM_STATUS.includes(a.status) ? a.status : o.status || "draft";
    if ("use3d" in a) o.use3d = !!a.use3d;
    if ("isDefault" in a) o.isDefault = !!a.isDefault;
    if ("source" in a) o.source = cleanSource(a.source);
    return o;
  };
  const saveAnims = (doc) => {
    doc.saved = new Date().toISOString();
    if (fs.existsSync(ANIMS)) fs.copyFileSync(ANIMS, ANIMS + ".bak");
    fs.writeFileSync(ANIMS + ".tmp", JSON.stringify(doc, null, 1)); fs.renameSync(ANIMS + ".tmp", ANIMS);
  };
  app.get("/api/motion/animations", (req, res) => {
    try { res.json(loadAnims()); } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.post("/api/motion/animations", express.json({ limit: "4mb" }), (req, res) => {
    try {
      const b = req.body || {};
      const doc = loadAnims();
      const now = new Date().toISOString();
      const one = (n) => doc.anims.find((a) => a.num === +n);
      // only one default stance per position
      const oneDefault = (a) => { if (a.isDefault && a.cat === "stance") doc.anims.forEach((x) => { if (x !== a && x.pos === a.pos && x.cat === "stance") x.isDefault = false; }); };
      if (b.op === "add") {
        if (!Array.isArray(b.anims) || !b.anims.length || b.anims.length > 2000) return res.status(400).json({ error: "Nothing to add." });
        const added = [];
        b.anims.forEach((x) => {
          const a = cleanAnim({ pos: "Generic", cat: "other", kind: "", name: "", notes: "", status: "draft", use3d: true, source: { type: "none" }, ...x });
          a.num = doc.next++; a.made = now; a.updated = now;
          doc.anims.push(a); oneDefault(a); added.push(a.num);
        });
        saveAnims(doc);
        return res.json({ ...doc, added });
      }
      if (b.op === "update") {
        const a = one(b.num); if (!a) return res.status(404).json({ error: "No such animation." });
        Object.assign(a, cleanAnim(b.patch || {}, a), { updated: now });
        oneDefault(a);
        saveAnims(doc);
        return res.json(doc);
      }
      if (b.op === "delete") {
        const i = doc.anims.findIndex((a) => a.num === +b.num); if (i < 0) return res.status(404).json({ error: "No such animation." });
        doc.anims.splice(i, 1); // its number is never handed out again (doc.next only goes up)
        saveAnims(doc);
        return res.json(doc);
      }
      res.status(400).json({ error: "Unknown op." });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  // Animation Tester takes (src/sim/anim/takes.js): what the sim did on a drill you played — replayed with the
  // current animation code. One file each in library/anim-takes/. POST { op: "save", take } | { op: "delete", id }
  //   | { op: "note", id, name, notes }
  const TAKES = path.join(LIB, "anim-takes");
  const takeFile = (id) => path.join(TAKES, `${id}.json`);
  const takeSummary = (t) => ({ id: t.id, name: t.name, notes: t.notes, drill: t.drill, pos: t.pos, seed: t.seed, made: t.made, frames: (t.frames || []).length });
  app.get("/api/motion/takes", (req, res) => {
    try {
      if (!fs.existsSync(TAKES)) return res.json({ takes: [] });
      const takes = [];
      fs.readdirSync(TAKES).filter((f) => f.endsWith(".json")).forEach((f) => { try { takes.push(takeSummary(JSON.parse(fs.readFileSync(path.join(TAKES, f), "utf8")))); } catch (e) { /* half-written */ } });
      takes.sort((a, b) => String(b.made).localeCompare(String(a.made)));
      res.json({ takes });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get("/api/motion/takes/:id", (req, res) => {
    try {
      if (!okId(req.params.id) || !fs.existsSync(takeFile(req.params.id))) return res.status(404).json({ error: "No such take." });
      res.type("json").send(fs.readFileSync(takeFile(req.params.id), "utf8"));
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.post("/api/motion/takes", express.json({ limit: "60mb" }), (req, res) => {
    try {
      const b = req.body || {};
      if (b.op === "save") {
        const t = b.take;
        if (!t || !Array.isArray(t.frames) || !t.frames.length || t.frames.length > 60 * 60) return res.status(400).json({ error: "Not a take." });
        const id = okId(t.id) ? t.id : `take-${Date.now().toString(36)}`;
        const doc = { ...t, id, name: str(t.name, 120) || "Untitled take", notes: str(t.notes, 8000), made: t.made || new Date().toISOString(), saved: new Date().toISOString() };
        fs.mkdirSync(TAKES, { recursive: true });
        fs.writeFileSync(takeFile(id) + ".tmp", JSON.stringify(doc)); fs.renameSync(takeFile(id) + ".tmp", takeFile(id));
        return res.json(takeSummary(doc));
      }
      if (!okId(b.id) || !fs.existsSync(takeFile(b.id))) return res.status(404).json({ error: "No such take." });
      if (b.op === "delete") { fs.unlinkSync(takeFile(b.id)); return res.json({ ok: true }); }
      if (b.op === "note") {
        const doc = JSON.parse(fs.readFileSync(takeFile(b.id), "utf8"));
        if ("name" in b) doc.name = str(b.name, 120) || doc.name;
        if ("notes" in b) doc.notes = str(b.notes, 8000);
        fs.writeFileSync(takeFile(b.id) + ".tmp", JSON.stringify(doc)); fs.renameSync(takeFile(b.id) + ".tmp", takeFile(b.id));
        return res.json(takeSummary(doc));
      }
      res.status(400).json({ error: "Unknown op." });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  // The tester's sliders (src/sim/anim/tuning.js): only what differs from the code's defaults, { "LOCO.bounce": 0.04, … }
  const TUNING = path.join(LIB, "motion-anim-tuning.json");
  app.get("/api/motion/anim-tuning", (req, res) => {
    try { res.json(fs.existsSync(TUNING) ? JSON.parse(fs.readFileSync(TUNING, "utf8")) : { values: {} }); } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.post("/api/motion/anim-tuning", express.json(), (req, res) => {
    try {
      const v = (req.body && req.body.values) || {};
      const values = {};
      Object.entries(v).slice(0, 200).forEach(([k, x]) => { if (/^(LOCO|GAIT|STYLE)(\.[A-Za-z]+){1,2}$/.test(k) && Number.isFinite(+x)) values[k] = +x; });
      const doc = { saved: new Date().toISOString(), values };
      if (fs.existsSync(TUNING)) fs.copyFileSync(TUNING, TUNING + ".bak");
      fs.mkdirSync(LIB, { recursive: true });
      fs.writeFileSync(TUNING + ".tmp", JSON.stringify(doc, null, 1)); fs.renameSync(TUNING + ".tmp", TUNING);
      res.json(doc);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get("/api/motion/models/:name", (req, res) => {
    const name = String(req.params.name || "");
    if (!/^[A-Za-z0-9_-]+\.glb$/.test(name)) return res.status(400).json({ error: "Bad model name." });
    const f = path.join(LIB, "models", name);
    if (!fs.existsSync(f)) return res.status(404).json({ error: `No model ${name} (run scripts/blender/build_player.py).` });
    res.setHeader("Content-Type", "model/gltf-binary");
    res.setHeader("Cache-Control", "no-cache");
    fs.createReadStream(f).pipe(res);
  });
  // Mixamo motion capture (library/mixamo/*.fbx → library/mixamo-clips.json via Blender; scripts/motion-lab/mixamo.cjs):
  // the clean base for running / cutting / stopping in the 3D view (src/sim/anim/mocap.js)
  app.get("/api/motion/mocap", (req, res) => {
    try {
      const { buildMocap } = require("./mixamo.cjs");
      res.json(buildMocap({ libDir: LIB, force: req.query.force === "1" }));
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get("/api/motion/clips", (req, res) => {
    try {
      const { buildClips } = require("./clips.cjs");
      res.json(buildClips({ dataDir: DATA, tagsFile: TAGS, outFile: path.join(LIB, "motion-clips.json"), force: req.query.force === "1" }));
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get("/api/motion/plays", (req, res) => {
    try {
      if (!fs.existsSync(DATA)) return res.json({ data: DATA, plays: [], error: "Capture data folder not found." });
      const files = fs.readdirSync(DATA).filter((f) => /_play\d{3}\.json$/.test(f));
      const plays = [];
      files.forEach((f) => { try { plays.push(summary(path.join(DATA, f))); } catch (e) { /* half-written file */ } });
      const T = loadTags();
      const counts = {};
      T.tags.forEach((t) => { const k = `${t.game}/${t.play}`; counts[k] = (counts[k] || 0) + 1; });
      plays.forEach((p) => { p.tags = counts[`${p.game}/${p.play}`] || 0; });
      plays.sort((a, b) => (a.game < b.game ? -1 : a.game > b.game ? 1 : a.play - b.play));
      res.json({ data: DATA, plays });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/motion/play", (req, res) => {
    try {
      const { game, play } = req.query;
      if (!okId(game) || !/^\d+$/.test(String(play))) return res.status(400).json({ error: "Bad game/play." });
      const file = playPath(game, play);
      if (!fs.existsSync(file)) return res.status(404).json({ error: "No such play file." });
      const st = fs.statSync(file); const hit = playCache.get(file);
      let doc = hit && hit.mtime === st.mtimeMs ? hit.doc : null;
      if (!doc) { doc = slim(readJson(file)); playCache.clear(); playCache.set(file, { mtime: st.mtimeMs, doc }); }
      res.json(doc);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/motion/frame", (req, res) => {
    try {
      const { game, play, frame, view } = req.query;
      if (!okId(game) || !/^\d+$/.test(String(play)) || !/^\d+$/.test(String(frame))) return res.status(400).json({ error: "Bad request." });
      const M = metaOf(playPath(game, play));
      if (!M.video || !fs.existsSync(M.video)) return res.status(404).json({ error: "Film file not on this PC." });
      const f = Number(frame) + (view === "ez" ? M.ez : 0);
      frameJpeg(M.video, f / M.fps, res);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // The play's film itself, streamed (Range requests — the browser seeks in it). Frame numbers in a play file
  // are frames of this video, so the viewer plays it at frame / fps (+ ezOffsetFrames for the end-zone angle).
  app.get("/api/motion/video", (req, res) => {
    try {
      const { game, play } = req.query;
      if (!okId(game) || !/^\d+$/.test(String(play))) return res.status(400).json({ error: "Bad request." });
      const M = metaOf(playPath(game, play));
      if (!M.video || !fs.existsSync(M.video)) return res.status(404).json({ error: "Film file not on this PC." });
      res.sendFile(path.resolve(M.video), { acceptRanges: true, headers: { "Content-Type": "video/mp4", "Cache-Control": "no-cache" } });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get("/api/motion/tags", (req, res) => {
    try { res.json(loadTags()); } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/motion/tags", express.json({ limit: "20mb" }), (req, res) => {
    try { const out = saveTags(req.body || {}); res.json({ ok: true, saved: out.saved, count: out.tags.length }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });
};
