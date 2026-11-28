// scripts/film-condense/clipSeason.js
//
// Condense a film season (user, 2026-11-28): every saved play is cut out of
// its full game into a small clip — the plays stay, the rest of the game can
// go. Nothing is re-encoded (stream copy), so the clip is the same picture.
//
//   node -r dotenv/config scripts/film-condense/clipSeason.js 2024            dry run: what would be cut
//   node -r dotenv/config scripts/film-condense/clipSeason.js 2024 --write    cut the clips + save them on the plays
//
// Where: C:\KC Holdings\KC Entertainment\Film Clips\{season}\{gameId}\{gameId}_{start}.mp4
// (inside the film root, so the Film Manager's folder permission covers it).
//
// Each play gets clip: { path (relative to the film root, "/" separated),
// start, end } — start is the game time the clip's first frame shows, so a
// play's times (in/out, trim, mark, wash keys) stay in GAME seconds and the
// player just plays the clip shifted by start (= the cut's keyframe less the
// clip's own video delay, so game time = clip time + start exactly). Plays whose ranges overlap
// share one clip. Each clip starts on a keyframe (a stream copy can only
// start there) at or before the play's padded start.
//
// Checked before a play is pointed at its clip: the clip's length, and one
// decoded frame inside the play compared bit for bit with the same game time
// in the full game. The full games are NEVER deleted here.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = "C:\\KC Holdings\\KC Entertainment";
const PAD = 2; // seconds before / after each play
const FF = process.env.FFMPEG_DIR || findFfmpeg();
const season = process.argv[2];
const WRITE = process.argv.includes("--write");
if (!/^20\d\d$/.test(season || "")) { console.log("Usage: clipSeason.js <season> [--write]"); process.exit(1); }

function findFfmpeg() {
  const base = path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Packages");
  const pkg = fs.existsSync(base) ? fs.readdirSync(base).find((d) => /^Gyan\.FFmpeg/i.test(d)) : null;
  if (pkg) {
    const inner = fs.readdirSync(path.join(base, pkg)).find((d) => /ffmpeg/i.test(d));
    if (inner) return path.join(base, pkg, inner, "bin");
  }
  return ""; // on PATH
}
const bin = (n) => (FF ? path.join(FF, `${n}.exe`) : n);
const run = (n, args) => execFileSync(bin(n), args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
const r2 = (x) => Math.round(x * 100) / 100;

// Keyframe at or before t (seconds).
function keyframeAtOrBefore(file, t) {
  const from = Math.max(0, t - 20);
  const out = run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-skip_frame", "nokey", "-show_entries", "frame=pts_time", "-of", "csv=p=0", "-read_intervals", `${from}%${t + 0.5}`, file]);
  const ks = out.split(/\r?\n/).map(Number).filter((x) => Number.isFinite(x) && x <= t + 0.001);
  return ks.length ? Math.max(...ks) : 0;
}
// When the clip's first video frame shows (a stream copy can put it a few
// frames in — B-frame delay, 0.056 s on 2024's 60 fps files).
const videoStart = (file) => Number(run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=start_time", "-of", "csv=p=0", file]).trim()) || 0;
const duration = (file) => Number(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).trim());
// One decoded frame at t, as an md5 (input seek — frame-accurate when decoding).
const frameMd5 = (file, t) => run("ffmpeg", ["-v", "error", "-ss", String(t), "-i", file, "-map", "0:v:0", "-frames:v", "1", "-f", "md5", "-"]).trim();

// A play's span in game seconds: its cut, everyone's trim, mark and wash keys.
function spanOf(p) {
  let lo = p.in;
  let hi = p.out;
  Object.values(p.players || {}).forEach((t) => {
    if (t.trim) { lo = Math.min(lo, t.trim.in ?? lo); hi = Math.max(hi, t.trim.out ?? hi); }
    if (t.spot?.t != null) { lo = Math.min(lo, t.spot.t); hi = Math.max(hi, t.spot.t); }
    (t.wash?.keys || []).forEach((k) => { lo = Math.min(lo, k.t); hi = Math.max(hi, k.t); });
  });
  return { lo: Math.max(0, lo - PAD), hi: hi + PAD };
}

(async () => {
  const db = require(path.join(process.cwd(), "scripts", "firebaseAdmin")).getFirestore();
  const { FieldValue } = require(path.join(process.cwd(), "node_modules", "firebase-admin", "lib", "firestore"));
  const games = (await db.collection("filmGames").where("season", "==", season).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  let totalFull = 0;
  let totalClips = 0;
  let nClips = 0;
  let nPlays = 0;
  const problems = [];
  for (const g of games.sort((a, b) => a.id.localeCompare(b.id))) {
    const src = path.join(ROOT, g.folder || "", g.file);
    const plays = (await db.collection("filmPlays").where("gameId", "==", g.id).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!plays.length) { console.log(`${g.id}: no plays — skipped`); continue; }
    if (!fs.existsSync(src)) { problems.push(`${g.id}: full game not found at ${src}`); continue; }
    totalFull += fs.statSync(src).size;
    const fullDur = duration(src);
    // Merge overlapping spans into clips.
    const spans = plays.map((p) => ({ p, ...spanOf(p) })).map((s) => ({ ...s, hi: Math.min(s.hi, fullDur) })).sort((a, b) => a.lo - b.lo);
    const clips = [];
    spans.forEach((s) => {
      const last = clips[clips.length - 1];
      if (last && s.lo <= last.hi + 1) { last.hi = Math.max(last.hi, s.hi); last.plays.push(s.p); } else clips.push({ lo: s.lo, hi: s.hi, plays: [s.p] });
    });
    const dir = path.join(ROOT, "Film Clips", season, g.id);
    let gameBytes = 0;
    for (const c of clips) {
      // The exact keyframe time (rounding it down would land before the
      // keyframe and the copy would start at the one before — 1.77 s off).
      const start = keyframeAtOrBefore(src, c.lo);
      const name = `${g.id}_${start.toFixed(2)}.mp4`;
      const out = path.join(dir, name);
      const rel = ["Film Clips", season, g.id, name].join("/");
      nClips += 1;
      nPlays += c.plays.length;
      if (!WRITE) { console.log(`  ${g.id}: clip ${start.toFixed(1)}–${c.hi.toFixed(1)} s (${(c.hi - start).toFixed(1)} s) · ${c.plays.length} play(s)`); continue; }
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(out) || process.argv.includes("--recut")) run("ffmpeg", ["-v", "error", "-y", "-ss", (start + 0.001).toFixed(4), "-i", src, "-t", String(r2(c.hi - start)), "-map", "0:v:0", "-map", "0:a?", "-c", "copy", "-avoid_negative_ts", "make_zero", "-movflags", "+faststart", out]);
      // Checks: length, and a frame in the middle of the first play matches the full game's.
      const d = duration(out);
      const want = c.hi - start;
      // Game time = clip time + offset (the keyframe, less the clip's video delay).
      const offset = Math.round((start - videoStart(out)) * 10000) / 10000;
      // + 0.005: never exactly on a frame boundary (30 / 60 fps), where either file may show the neighbor.
      const probe = r2((c.plays[0].in + c.plays[0].out) / 2) + 0.005;
      const same = frameMd5(out, (probe - offset).toFixed(4)) === frameMd5(src, probe);
      if (Math.abs(d - want) > 1 || !same) { problems.push(`${rel}: ${!same ? "frame doesn't match the full game" : `length ${d.toFixed(1)} s, wanted ${want.toFixed(1)} s`} — plays NOT pointed at it`); continue; }
      gameBytes += fs.statSync(out).size;
      const b = db.batch();
      c.plays.forEach((p) => b.update(db.collection("filmPlays").doc(p.id), { clip: { path: rel, start: offset, end: r2(offset + d) }, updatedAt: FieldValue.serverTimestamp() }));
      await b.commit();
    }
    totalClips += gameBytes;
    if (WRITE) {
      await db.collection("filmGames").doc(g.id).set({ clips: { count: clips.length, bytes: gameBytes, at: Date.now() } }, { merge: true });
      console.log(`${g.id}: ${clips.length} clips · ${plays.length} plays · ${(gameBytes / 1e6).toFixed(0)} MB (full game ${(fs.statSync(src).size / 1e9).toFixed(2)} GB)`);
    }
  }
  console.log(`\n${season}: ${nPlays} plays in ${nClips} clips${WRITE ? ` · clips ${(totalClips / 1e6).toFixed(0)} MB vs full games ${(totalFull / 1e9).toFixed(1)} GB` : " (dry run — nothing cut)"}`);
  if (problems.length) { console.log(`\n${problems.length} problem(s):`); problems.forEach((x) => console.log(`  ${x}`)); }
  console.log("The full games were not touched.");
})();
