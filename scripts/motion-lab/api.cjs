// scripts/motion-lab/api.cjs — DEV ONLY. Mounted by src/setupProxy.js under `npm start`; never part of the
// production build or Vercel. Serves Admin → Motion Lab from this PC's disk:
//
//   GET  /api/motion/plays                    every play file in the capture data folder (summary rows)
//   GET  /api/motion/play?game=&play=         one play, slimmed for the viewer
//   GET  /api/motion/frame?game=&play=&frame=&view=wide|ez   one film frame as JPEG (ffmpeg, from the play's video)
//   GET  /api/motion/video?game=&play=        the play's film file, streamed with Range support (the film panel plays it)
//   GET  /api/motion/tags                     the tag library { vocab, tags }
//   POST /api/motion/tags  { vocab?, tags? }  save it (atomic write + .bak)
//
// The play files come from the local film -> motion pipeline (C:\Tools\video-ai\pose\capture, threed.write).
// Nothing here is uploaded anywhere.
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const DATA = process.env.MOTION_DATA || "C:/KC Holdings/KC Entertainment/Film Enhanced/Pose Test/capture/data";
const LIB = process.env.MOTION_LIBRARY || path.join(path.dirname(DATA), "library");
const TAGS = path.join(LIB, "motion-tags.json");

// Starting vocabulary: position -> actions. The admin adds their own; saved actions come back next time.
// "General" = any position: novelty / everyday movement worth an animation (falls, getting up, celebrations).
const POSITIONS = ["General", "QB", "RB", "WR", "TE", "OT", "OG", "C", "DL", "LB", "DB"];
const OL = ["Pass set", "Run block (drive)", "Reach block", "Pull", "Double team", "Climb to LB", "Cut block", "Beaten"];
const DEFAULT_VOCAB = {
  General: ["Falling down", "Getting up", "Stumble", "Dive", "Pile-up", "Jog back to the huddle", "Celebration", "Helping a teammate up", "Hands on hips / resting", "Track swap"],
  QB: ["Shotgun drop", "Under-center drop", "Play-action fake", "Handoff", "Throw", "Scramble", "Designed run", "Sack taken", "Slide"],
  RB: ["Handoff run", "Cut", "Bounce outside", "Pass protection", "Route", "Catch", "Juke", "Stiff arm", "Lead block", "Tackled"],
  WR: ["Release", "Go", "Slant", "Curl", "Out", "In / dig", "Post", "Corner", "Screen", "Catch", "Run after catch", "Stalk block"],
  TE: ["Inline block", "Run block", "Pass protection", "Release", "Route", "Catch", "Run after catch"],
  OT: OL, OG: OL, C: ["Snap", ...OL],
  DL: ["Get-off", "Pass rush", "Bull rush", "Swim / rip", "Stunt", "Run fit", "Pursuit", "Tackle", "Sack"],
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
  return { vocab, positions: Array.from(new Set([...POSITIONS, ...Object.keys(t.vocab || {})])), tags: t.tags || [] };
}

function saveTags(body) {
  fs.mkdirSync(LIB, { recursive: true });
  const cur = loadTags();
  const out = { version: 1, saved: new Date().toISOString(), vocab: body.vocab || cur.vocab, tags: Array.isArray(body.tags) ? body.tags : cur.tags };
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

module.exports = function mountMotionLab(app, express) {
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
