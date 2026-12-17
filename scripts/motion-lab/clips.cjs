// scripts/motion-lab/clips.cjs — DEV ONLY. Turns the Motion Lab tag library into animation clips for the
// 3D proof of concept (Admin → Football Sim → 3D). Each tag = one player's 17 joints over the tagged frames
// (or his whole tracked play), re-expressed in his team's frame so it can be put on any sim player:
//
//   forward = the way his team faces at the snap (offense toward the defense, defense toward the offense)
//   left    = his team's left
//   up      = z (yards off the ground)
//
// Per clip frame (30 fps, a light 5-frame smooth against tracking jitter):
//   j     17 joints [fwd, left, up] from his hips' ground point, NOT turned to his own facing (so a kick-slide
//         that opens the hips keeps that turn)
//   yaw   his body facing (hips + shoulders) against team-forward, radians (left = +); a driver that wants the
//         pose square to a direction undoes this
//   spd   ground speed, yd/s
// plus lat0 (which side of the ball he lined up on, + = his team's left) so a clip from the right tackle can be
// mirrored onto the left tackle, and snapIdx (the clip frame of the snap; null if the clip starts after it).
//
// The output is cached in library/motion-clips.json and rebuilt when the tag file or a play file changes.
// Nothing here leaves this PC.
const fs = require("fs");
const path = require("path");

const OUT_FPS = 30;
const NJ = 17;
const LHIP = 11, RHIP = 12, LSHO = 5, RSHO = 6, LANK = 15, RANK = 16;
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

// A track-identity fix from the Motion Lab ("swap from here"): two players' per-frame data trade from frame F on.
function applySwaps(players, swaps) {
  if (!swaps || !swaps.length) return players;
  const list = players.slice();
  const firstAt = (fr, F) => { let i = 0; while (i < fr.length && fr[i] < F) i++; return i; };
  const KEYS = ["frames", "ground", "joints", "flag"];
  swaps.slice().sort((x, y) => x.from - y.from).forEach((w) => {
    const ia = list.findIndex((p) => p.id === w.a), ib = list.findIndex((p) => p.id === w.b);
    if (ia < 0 || ib < 0) return;
    const A = list[ia], B = list[ib];
    const i = firstAt(A.frames, w.from), j = firstAt(B.frames, w.from);
    const mix = (P, pi, Q, qj) => { const o = { ...P }; KEYS.forEach((k) => { if (P[k] && Q[k]) o[k] = P[k].slice(0, pi).concat(Q[k].slice(qj)); }); return o; };
    list[ia] = mix(A, i, B, j); list[ib] = mix(B, j, A, i);
  });
  return list;
}

// facing in the capture's ground plane from the hips and shoulders: the right-pointing vector r; facing = up × r
function facingOf(J) {
  const a = J[RHIP], b = J[LHIP], c = J[RSHO], d = J[LSHO];
  if (!a || !b || !c || !d) return null;
  const rx = a[0] - b[0] + (c[0] - d[0]), ry = a[1] - b[1] + (c[1] - d[1]);
  const l = Math.hypot(rx, ry); if (l < 1e-4) return null;
  return [-ry / l, rx / l];
}

function buildOne(tag, doc, player) {
  const fps = doc.fps || 59.94;
  const offFaces = (doc.sides && doc.sides.offenseFaces) === "+X" ? 1 : -1;
  const sgn = tag.side === "defense" ? -offFaces : offFaces;
  const F = [sgn, 0], L = [0, sgn];                      // team forward / team left in capture coords (up × F)
  const fr = player.frames;
  const f0 = tag.whole || tag.f0 == null ? fr[0] : Math.max(fr[0], tag.f0);
  const f1 = tag.whole || tag.f1 == null ? fr[fr.length - 1] : Math.min(fr[fr.length - 1], tag.f1);
  if (!(f1 > f0)) return null;
  const idxOf = new Map(); fr.forEach((f, i) => idxOf.set(f, i));
  // Tracks leap where identities swap or a skeleton belongs to someone else (a "60 mph" step): cut the range
  // into continuous stretches and keep the best one — the one holding the snap if it's a fair share, else the
  // longest. Skeletons with a thigh/shin far off his own median length are dropped (filled from neighbours).
  const okJ = (J) => J && J.length >= NJ && !J.some((q) => !q);
  const hipOf = (J) => [(J[LHIP][0] + J[RHIP][0]) / 2, (J[LHIP][1] + J[RHIP][1]) / 2];
  const bone = (J, a, b) => Math.hypot(J[a][0] - J[b][0], J[a][1] - J[b][1], J[a][2] - J[b][2]);
  const LEGS = [[11, 13], [13, 15], [12, 14], [14, 16]];
  const inRange = []; for (let i = 0; i < fr.length; i++) if (fr[i] >= f0 && fr[i] <= f1 && okJ(player.joints[i])) inRange.push(i);
  if (inRange.length < 16) return null;
  const med = LEGS.map(([a, b]) => { const v = inRange.map((i) => bone(player.joints[i], a, b)).sort((x, y) => x - y); return v[v.length >> 1]; });
  // also a skeleton with any joint further than 1.4 yd from the hips (an arm "9 ft up") is a glitch
  const far = (J) => { const hx = (J[LHIP][0] + J[RHIP][0]) / 2, hy = (J[LHIP][1] + J[RHIP][1]) / 2, hz = (J[LHIP][2] + J[RHIP][2]) / 2; return J.some((q) => Math.hypot(q[0] - hx, q[1] - hy, q[2] - hz) > 1.4); };
  const badBone = (J) => far(J) || LEGS.some(([a, b], k) => { const l = bone(J, a, b); return l > med[k] * 1.4 || l < med[k] * 0.6; });
  const runs = []; let cur = null, last = null;
  for (const i of inRange) {
    const h = hipOf(player.joints[i]);
    const leap = last && Math.hypot(h[0] - last.h[0], h[1] - last.h[1]) / Math.max(1, fr[i] - last.f) > 0.3;
    const gap = last && fr[i] - last.f > 20;
    if (!cur || leap || gap) { cur = { a: fr[i], b: fr[i], n: 0 }; runs.push(cur); }
    cur.b = fr[i]; cur.n++; last = { h, f: fr[i] };
  }
  const longest = runs.reduce((m, r) => (r.n > m.n ? r : m), runs[0]);
  const withSnap = runs.find((r) => r.a <= doc.snapFrame && r.b >= doc.snapFrame);
  const keep = withSnap && withSnap.n >= longest.n * 0.4 ? withSnap : longest;
  const cuts = runs.length - 1;
  const usable = (i) => { const f = fr[i]; return f >= keep.a && f <= keep.b && okJ(player.joints[i]) && !badBone(player.joints[i]); };
  const F0 = keep.a, F1 = keep.b;
  const step = fps / OUT_FPS;
  const out = [];
  // sample, averaging +-2 source frames per joint (missing ones skipped)
  for (let s = F0; s <= F1 + 1e-6; s += step) {
    const c = Math.round(s); const acc = []; let n = 0; let gx = 0, gy = 0, gn = 0;
    for (let k = -2; k <= 2; k++) {
      const i = idxOf.get(c + k); if (i == null || !usable(i)) continue;
      const J = player.joints[i];
      J.forEach((q, ji) => { acc[ji] = acc[ji] || [0, 0, 0]; acc[ji][0] += q[0]; acc[ji][1] += q[1]; acc[ji][2] += q[2]; });
      n++;
      const g = player.ground && player.ground[i]; if (g) { gx += g[0]; gy += g[1]; gn++; }
    }
    out.push(n ? { f: c, J: acc.map((q) => [q[0] / n, q[1] / n, q[2] / n]), g: gn ? [gx / gn, gy / gn] : null } : { f: c, J: null, g: null });
  }
  // fill gaps by linear interpolation between good samples; trim empty ends
  let a = 0, b = out.length - 1;
  while (a <= b && !out[a].J) a++;
  while (b >= a && !out[b].J) b--;
  const S = out.slice(a, b + 1);
  if (S.length < 8) return null;
  let missing = 0;
  for (let i = 0; i < S.length; i++) {
    if (S[i].J) continue;
    let k = i; while (!S[k].J) k++;
    const A = S[i - 1], B = S[k];
    for (let m = i; m < k; m++) {
      const t = (m - i + 1) / (k - i + 1);
      S[m].J = A.J.map((q, ji) => q.map((v, d) => v + (B.J[ji][d] - v) * t)); missing++;
    }
    i = k;
  }
  // ground under the hips, the floor (median low ankle sits ~0.08 yd up), speeds over +-0.2 s
  const hip = S.map((s) => [(s.J[LHIP][0] + s.J[RHIP][0]) / 2, (s.J[LHIP][1] + s.J[RHIP][1]) / 2]);
  const lows = S.map((s) => Math.min(s.J[LANK][2], s.J[RANK][2])).sort((x, y) => x - y);
  const zShift = lows[lows.length >> 1] - 0.08;
  const K = 6;
  const spd = S.map((_, i) => {
    const p = Math.max(0, i - K), q = Math.min(S.length - 1, i + K);
    return q > p ? Math.hypot(hip[q][0] - hip[p][0], hip[q][1] - hip[p][1]) / ((q - p) / OUT_FPS) : 0;
  });
  // body yaw against team-forward, unwrapped, lightly smoothed
  let prev = 0;
  const yawRaw = S.map((s) => {
    const h = facingOf(s.J); if (!h) return prev;
    let y = Math.atan2(h[0] * L[0] + h[1] * L[1], h[0] * F[0] + h[1] * F[1]);
    while (y - prev > Math.PI) y -= 2 * Math.PI;
    while (y - prev < -Math.PI) y += 2 * Math.PI;
    prev = y; return y;
  });
  const yaw = yawRaw.map((_, i) => { let s = 0, n = 0; for (let k = -3; k <= 3; k++) { const v = yawRaw[i + k]; if (v != null) { s += v; n++; } } return s / n; });
  // a frame whose low foot sinks under the grass is lifted onto it (never pushed down: jumps / dives stay)
  const frames = S.map((s, i) => {
    const lift = Math.max(0, 0.04 - (Math.min(s.J[LANK][2], s.J[RANK][2]) - zShift));
    return s.J.map((q) => {
      const dx = q[0] - hip[i][0], dy = q[1] - hip[i][1];
      return [r3(dx * F[0] + dy * F[1]), r3(dx * L[0] + dy * L[1]), r3(q[2] - zShift + lift)];
    });
  });
  // root path in team frame from the first frame (to read how far / which way he travelled)
  const path0 = hip.map((h) => [r2((h[0] - hip[0][0]) * F[0] + (h[1] - hip[0][1]) * F[1]), r2((h[0] - hip[0][0]) * L[0] + (h[1] - hip[0][1]) * L[1])]);
  // side of the ball at the snap (or his first frame)
  const ballY = doc.formation && Number.isFinite(doc.formation.ballY) ? doc.formation.ballY : null;
  const si = player.frames.findIndex((f) => f >= doc.snapFrame);
  const g0 = player.ground && player.ground[si >= 0 ? si : 0];
  const lat0 = ballY != null && g0 ? r2(g0[1] * L[1] - ballY * L[1]) : null;
  const snapIdx = S[0].f <= doc.snapFrame && S[S.length - 1].f >= doc.snapFrame ? Math.round((doc.snapFrame - S[0].f) / step) : null;
  const meanSpd = spd.reduce((x, y) => x + y, 0) / spd.length;
  return {
    id: tag.id, pos: tag.pos, action: tag.action, note: tag.note || "", grade: tag.grade || "", who: tag.who || null,
    game: tag.game, play: tag.play, pid: tag.pid, side: tag.side, whole: !!tag.whole,
    fps: OUT_FPS, n: S.length, snapIdx, lat0, f0: S[0].f, startFromSnap: r2((S[0].f - doc.snapFrame) / fps),
    meanSpd: r2(meanSpd), topSpd: r2(Math.max(...spd)), travel: path0[path0.length - 1],
    filled: r2(missing / S.length), cuts, keptSec: r2((F1 - F0) / fps), taggedSec: r2((f1 - f0) / fps),
    j: frames, yaw: yaw.map(r3), spd: spd.map(r2), path: path0,
  };
}

function inputsStamp(dataDir, tagsFile, tags) {
  const parts = [fs.statSync(tagsFile).mtimeMs];
  const seen = new Set();
  tags.forEach((t) => {
    const f = path.join(dataDir, `${t.game}_play${String(t.play).padStart(3, "0")}.json`);
    if (seen.has(f)) return; seen.add(f);
    try { parts.push(fs.statSync(f).mtimeMs); } catch { parts.push(0); }
  });
  return parts.join("|");
}

// Build (or read the cache of) the clip library.
function buildClips({ dataDir, tagsFile, outFile, force = false }) {
  const lib = JSON.parse(fs.readFileSync(tagsFile, "utf8"));
  const tags = (lib.tags || []).filter((t) => t.pos && !(t.pos === "General" && t.action === "Track swap"));
  const stamp = inputsStamp(dataDir, tagsFile, tags);
  if (!force && fs.existsSync(outFile)) {
    try { const c = JSON.parse(fs.readFileSync(outFile, "utf8")); if (c.stamp === stamp) return c; } catch { /* rebuild */ }
  }
  const byPlay = new Map();
  tags.forEach((t) => { const k = `${t.game}|${t.play}`; if (!byPlay.has(k)) byPlay.set(k, []); byPlay.get(k).push(t); });
  const clips = [], skipped = [];
  for (const [k, list] of byPlay) {
    const [game, play] = k.split("|");
    const f = path.join(dataDir, `${game}_play${String(play).padStart(3, "0")}.json`);
    let doc;
    try { doc = JSON.parse(fs.readFileSync(f, "utf8")); } catch { list.forEach((t) => skipped.push({ id: t.id, why: "play file missing" })); continue; }
    const swaps = (lib.swaps || []).filter((w) => w.game === game && +w.play === +play);
    const players = applySwaps(doc.players || [], swaps);
    for (const t of list) {
      const p = players.find((q) => q.id === t.pid);
      if (!p || !p.joints) { skipped.push({ id: t.id, why: "player not in the play file" }); continue; }
      const c = buildOne(t, doc, p);
      if (c) clips.push(c); else skipped.push({ id: t.id, why: "too few frames with a full skeleton" });
    }
  }
  const outDoc = { version: 1, made: new Date().toISOString(), stamp, fps: OUT_FPS, axes: "j = [forward, left, up] yd in the team frame from the hips' ground point; yaw = body facing vs team forward (left +)", clips, skipped };
  const tmp = outFile + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(outDoc));
  fs.renameSync(tmp, outFile);
  return outDoc;
}

module.exports = { buildClips };

if (require.main === module) {
  const DATA = process.env.MOTION_DATA || "C:/KC Holdings/KC Entertainment/Film Enhanced/Pose Test/capture/data";
  const LIB = path.join(path.dirname(DATA), "library");
  const r = buildClips({ dataDir: DATA, tagsFile: path.join(LIB, "motion-tags.json"), outFile: path.join(LIB, "motion-clips.json"), force: process.argv.includes("--force") });
  console.log(`${r.clips.length} clips, ${r.skipped.length} skipped`, r.skipped);
}
