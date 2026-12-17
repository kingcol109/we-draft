// src/sim/anim/health.js — the motion health check (user, 2026-12-15): numbers that say whether the animation
// broke, so a change for one thing can't quietly break another. Runs on any posed take / rep (the tester shows it
// under the replay; scripts/motion-lab/anim-health.mjs runs it over the built-in drills and every saved take; the
// jest test guards the built-in drills).
//
//   slide     a planted foot moving along the ground (yd/s) — feet should stick
//   pop       a joint jumping against the hips from one frame to the next (yd, second difference; for the legs,
//             what's over the room a foot strike gets at his speed)
//   stretch   a bone longer / shorter than its usual length (folded arm, stretched leg)
//   hips      lowest hip height while moving (yd) — a man sinking to his knees
//   ball      the ball's distance from his hands while he carries it (yd)
//   nan       broken frames
//
// None of it says whether a move LOOKS right — that's the user's eye in the tester. It catches what broke.

export const HEALTH_LIMITS = {
  slide: 0.6,     // yd/s, worst planted-foot frame
  pop: 0.12,      // yd (head, trunk, arms); legs get popLegPerSpeed more per yd/s — a sprinting foot strike is sharp
  popLegPerSpeed: 0.02,
  popThrow: 0.15, // arms, while throwing: the release is the fastest thing in football
  stretch: 0.15,  // share of the bone's usual length
  hips: 0.6,      // yd, lowest while moving
  ball: 0.3,      // yd
  nan: 0,
};
export const HEALTH_LABELS = {
  slide: "Feet slide (planted)", pop: "Pops (joint jumps)", stretch: "Limb stretch", hips: "Lowest hips moving", ball: "Ball off his hands", nan: "Broken frames",
};
const BONES = [[5, 7], [7, 9], [6, 8], [8, 10], [11, 13], [13, 15], [12, 14], [14, 16]];
const SKIP = /tackle|tackled/; // falls: free feet, body thrown around — not judged
const DT = 1 / 60;

const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

// posed: { ids, poses[fi][pi], balls[fi], states[fi][id] }, frames: [{ fr }] or [fr] (sim frames, same length)
export function motionHealth(posed, frames, limits = HEALTH_LIMITS) {
  const N = posed.poses.length;
  const frOf = (i) => (frames[i] && frames[i].fr) || frames[i];
  return posed.ids.map((id, pi) => {
    const worst = { slide: [0, -1], pop: [0, -1], stretch: [0, -1], hips: [Infinity, -1], ball: [0, -1], nan: [0, -1] };
    const judged = (i) => { const fr = frOf(i); const st = posed.states[i] && posed.states[i][id]; return fr && fr.t >= 0 && !SKIP.test(st || ""); };
    // usual bone lengths
    const lens = BONES.map(([a, b]) => median(posed.poses.filter((_, i) => i % 3 === 0).map((P) => { const J = P[pi]; return Math.hypot(J[a][0] - J[b][0], J[a][1] - J[b][1], J[a][2] - J[b][2]); })));
    for (let i = 0; i < N; i++) {
      const J = posed.poses[i][pi];
      if (J.some((q) => q.some((v) => !Number.isFinite(v)))) { worst.nan[0]++; if (worst.nan[1] < 0) worst.nan[1] = i; continue; }
      if (!judged(i)) continue;
      const fr = frOf(i), p = fr.players[pi];
      // stretch
      BONES.forEach(([a, b], k) => {
        if (!lens[k]) return;
        const l = Math.hypot(J[a][0] - J[b][0], J[a][1] - J[b][1], J[a][2] - J[b][2]);
        const d = Math.abs(l / lens[k] - 1);
        if (d > worst.stretch[0]) worst.stretch = [d, i];
      });
      // hips while moving
      if (p && p.speed > 1) { const hz = (J[11][2] + J[12][2]) / 2; if (hz < worst.hips[0]) worst.hips = [hz, i]; }
      // ball in his hands
      if (fr.ball && fr.ball.carrierId === id && posed.balls[i] && id !== "QB") {
        const b = posed.balls[i];
        const d = Math.min(...[9, 10].map((w) => Math.hypot(J[w][0] - b[0], J[w][1] - b[1], J[w][2] - b[2])));
        if (d > worst.ball[0]) worst.ball = [d, i];
      }
      if (i < 1 || !judged(i - 1)) continue;
      const P = posed.poses[i - 1][pi];
      // planted feet: on the ground at the same height for three frames (a step's last frame in the air ends at
      // ground height too — that's a landing, not a slide)
      const P2 = i >= 2 ? posed.poses[i - 2][pi] : P;
      [15, 16].forEach((f) => {
        if (J[f][2] > 0.12 || Math.abs(J[f][2] - P[f][2]) > 1e-4 || Math.abs(P[f][2] - P2[f][2]) > 1e-4) return;
        const v = Math.hypot(J[f][0] - P[f][0], J[f][1] - P[f][1]) / DT;
        if (v > worst.slide[0]) worst.slide = [v, i];
      });
      // pops: a joint's move against the hips, frame to frame, changing all at once
      if (i < 2 || !judged(i - 2)) continue;
      const Q = posed.poses[i - 2][pi];
      const hip = (X) => [(X[11][0] + X[12][0]) / 2, (X[11][1] + X[12][1]) / 2, (X[11][2] + X[12][2]) / 2];
      const h0 = hip(Q), h1 = hip(P), h2 = hip(J);
      // scored against the limit: legs get more room at speed
      const legRoom = (limits.popLegPerSpeed ?? HEALTH_LIMITS.popLegPerSpeed) * (p ? p.speed : 0);
      const armRoom = /^throw$/.test((posed.states[i] && posed.states[i][id]) || "") ? (limits.popThrow ?? HEALTH_LIMITS.popThrow) : 0;
      for (let n = 0; n < 17; n++) {
        let s = 0;
        for (let c = 0; c < 3; c++) { const d = (J[n][c] - h2[c]) - 2 * (P[n][c] - h1[c]) + (Q[n][c] - h0[c]); s += d * d; }
        s = Math.sqrt(s) - (n >= 13 ? legRoom : n >= 5 && n <= 10 ? armRoom : 0);
        if (s > worst.pop[0]) worst.pop = [s, i];
      }
    }
    const checks = Object.keys(HEALTH_LABELS).map((k) => {
      const [value, frame] = worst[k];
      const v = k === "hips" && !Number.isFinite(value) ? null : value;
      const ok = v == null ? true : k === "hips" ? v >= limits.hips : v <= limits[k];
      return { key: k, label: HEALTH_LABELS[k], value: v, limit: limits[k], ok, frame };
    });
    return { id, ok: checks.every((c) => c.ok), checks };
  });
}

// one line per failing player, for scripts / tests
export const healthText = (rows, only = null) => rows
  .filter((r) => (!only || only.includes(r.id)) && !r.ok)
  .map((r) => `${r.id}: ${r.checks.filter((c) => !c.ok).map((c) => `${c.key} ${c.value == null ? "-" : c.value.toFixed(3)} (limit ${c.limit}) @${c.frame}`).join(", ")}`);
