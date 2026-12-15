// src/utils/motion/scene.js — the Motion Lab's 3D view on a plain 2D canvas (no 3D library): an orbit
// camera, the field, and a plain mannequin per player built from the 17 COCO joints in a play file.
//
// World units are yards: x along the field (goal lines at -45 and 55, as the capture pipeline writes it),
// y across (0 = near sideline, 53.33 = far), z up.

export const JOINT_NAMES = ["nose", "leye", "reye", "lear", "rear", "lsho", "rsho", "lelb", "relb", "lwri", "rwri", "lhip", "rhip", "lknee", "rknee", "lank", "rank"];
// [a, b, radius in yards]
const LIMBS = [
  [5, 7, 0.055], [7, 9, 0.045], [6, 8, 0.055], [8, 10, 0.045],
  [11, 13, 0.085], [13, 15, 0.062], [12, 14, 0.085], [14, 16, 0.062],
];
export const YD_S_TO_MPH = 3600 / 1760;
export const GOAL_LO = -45, GOAL_HI = 55, FIELD_W = 53.333;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Orbit camera: target, yaw (deg, 0 = looking from -x toward +x... measured from +x), pitch (deg above ground), distance (yd).
export function makeCamera({ target, yaw, pitch, dist, fov = 40 }, w, h) {
  const th = (yaw * Math.PI) / 180, ph = (pitch * Math.PI) / 180;
  const eye = [target[0] + dist * Math.cos(ph) * Math.cos(th), target[1] + dist * Math.cos(ph) * Math.sin(th), target[2] + dist * Math.sin(ph)];
  const f = norm(sub(target, eye));
  let r = cross(f, [0, 0, 1]);
  if (Math.hypot(r[0], r[1], r[2]) < 1e-6) r = [0, 1, 0];
  r = norm(r);
  const u = cross(r, f);
  const F = h / 2 / Math.tan(((fov * Math.PI) / 180) / 2);
  const cx = w / 2, cy = h / 2;
  const NEAR = 0.3;
  const toCam = (p) => { const v = sub(p, eye); return [dot(v, r), dot(v, u), dot(v, f)]; };
  const proj = (c) => [cx + (F * c[0]) / c[2], cy - (F * c[1]) / c[2], c[2]];
  return {
    eye, F,
    project(p) { const c = toCam(p); return c[2] < NEAR ? null : proj(c); },
    // 3D segment clipped to the near plane -> two screen points or null
    segment(a, b) {
      let ca = toCam(a), cb = toCam(b);
      if (ca[2] < NEAR && cb[2] < NEAR) return null;
      if (ca[2] < NEAR || cb[2] < NEAR) {
        const t = (NEAR - ca[2]) / (cb[2] - ca[2]);
        const m = [ca[0] + t * (cb[0] - ca[0]), ca[1] + t * (cb[1] - ca[1]), NEAR];
        if (ca[2] < NEAR) ca = m; else cb = m;
      }
      return [proj(ca), proj(cb)];
    },
  };
}

// index of frame f in a player's (sorted) frames list, or -1
export function frameIndex(frames, f) {
  if (!frames || !frames.length) return -1;
  const g = f - frames[0];
  if (g >= 0 && g < frames.length && frames[g] === f) return g;
  let lo = 0, hi = frames.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (frames[m] === f) return m; if (frames[m] < f) lo = m + 1; else hi = m - 1; }
  return -1;
}

// Ground speed per frame (yd/s). The tracked ground spots jitter frame to frame (a few raw steps read as
// 30-70 mph), so positions get a rolling median first, then a central difference over +-k frames (~0.2 s).
export function speeds(player, fps, k = 6, med = 9) {
  const g = player.ground || [], fr = player.frames || [];
  const n = g.length, h = med >> 1;
  const sm = new Array(n);
  const mid = (arr) => { arr.sort((a, b) => a - b); return arr[arr.length >> 1]; };
  for (let i = 0; i < n; i++) {
    const xs = [], ys = [];
    for (let j = Math.max(0, i - h); j <= Math.min(n - 1, i + h); j++) if (g[j]) { xs.push(g[j][0]); ys.push(g[j][1]); }
    sm[i] = xs.length ? [mid(xs), mid(ys)] : null;
  }
  const out = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - k), b = Math.min(n - 1, i + k);
    if (b <= a || !sm[a] || !sm[b]) continue;
    const dt = (fr[b] - fr[a]) / fps;
    if (dt > 0) out[i] = Math.hypot(sm[b][0] - sm[a][0], sm[b][1] - sm[a][1]) / dt;
  }
  return out;
}

// frames where the raw track leaps (> 0.5 yd in one frame ~ 60 mph at 60 fps): identity swaps / bad spots
export function jumpFrames(player, maxStep = 0.5) {
  const g = player.ground || [], fr = player.frames || [], out = [];
  for (let i = 1; i < g.length; i++) {
    if (!g[i] || !g[i - 1]) continue;
    const step = Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]) / Math.max(1, fr[i] - fr[i - 1]);
    if (step > maxStep) out.push(fr[i]);
  }
  return out;
}

// a top speed that one glitch can't set: the 95th percentile of the smoothed speeds
export function topSpeed(spd) {
  const v = spd.filter((x) => x != null).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length * 0.95)] : null;
}

export function teamColors(role, side) {
  if (role === "ref") return { body: "#1d1d1f", trim: "#f5f5f5", skin: "#c9a27e" };
  if (side === "offense") return { body: "#f6a21d", trim: "#7a4a00", skin: "#c9a27e" };
  if (side === "defense") return { body: "#dfe7f5", trim: "#0055a5", skin: "#c9a27e" };
  return { body: role === "teamC" ? "#f6a21d" : "#dfe7f5", trim: "#334058", skin: "#c9a27e" };
}

const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

function drawField(ctx, cam, los) {
  const quad = (pts, fill) => {
    const P = pts.map((p) => cam.project(p));
    if (P.some((q) => !q)) return false;
    ctx.beginPath(); P.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill(); return true;
  };
  // grass in strips so a close camera still gets ground under it
  for (let x = GOAL_LO - 15; x < GOAL_HI + 15; x += 5) {
    const inEz = x < GOAL_LO || x >= GOAL_HI;
    const fill = inEz ? "#1f5e33" : ((Math.floor((x - GOAL_LO) / 5) % 2) ? "#2a7a43" : "#2e8248");
    for (let y = 0; y < FIELD_W; y += FIELD_W / 4) quad([[x, y, 0], [x + 5, y, 0], [x + 5, y + FIELD_W / 4, 0], [x, y + FIELD_W / 4, 0]], fill);
  }
  const line = (a, b, color, wpx) => {
    const s = cam.segment(a, b); if (!s) return;
    ctx.strokeStyle = color; ctx.lineWidth = wpx; ctx.beginPath(); ctx.moveTo(s[0][0], s[0][1]); ctx.lineTo(s[1][0], s[1][1]); ctx.stroke();
  };
  ctx.lineCap = "butt";
  for (let x = GOAL_LO; x <= GOAL_HI; x += 5) line([x, 0, 0], [x, FIELD_W, 0], "rgba(255,255,255,0.85)", x === GOAL_LO || x === GOAL_HI ? 2.5 : 1.2);
  line([GOAL_LO - 10, 0, 0], [GOAL_HI + 10, 0, 0], "#fff", 2); line([GOAL_LO - 10, FIELD_W, 0], [GOAL_HI + 10, FIELD_W, 0], "#fff", 2);
  line([GOAL_LO - 10, 0, 0], [GOAL_LO - 10, FIELD_W, 0], "#fff", 2); line([GOAL_HI + 10, 0, 0], [GOAL_HI + 10, FIELD_W, 0], "#fff", 2);
  for (let x = GOAL_LO + 1; x < GOAL_HI; x++) {
    if ((x - GOAL_LO) % 5 === 0) continue;
    [[0.3, 1.0], [20 - 0.35, 20 + 0.35], [33.33 - 0.35, 33.33 + 0.35], [FIELD_W - 1.0, FIELD_W - 0.3]].forEach(([a, b]) => line([x, a, 0], [x, b, 0], "rgba(255,255,255,0.7)", 1));
  }
  // yard numbers (as text near each 10)
  ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.font = "bold 12px system-ui"; ctx.textAlign = "center";
  for (let x = GOAL_LO + 10; x < GOAL_HI; x += 10) {
    const yl = Math.min(x - GOAL_LO, GOAL_HI - x);
    [7, FIELD_W - 7].forEach((y) => { const p = cam.project([x, y, 0]); if (p) ctx.fillText(String(yl), p[0], p[1]); });
  }
  if (los != null && Number.isFinite(los)) line([los, 0, 0], [los, FIELD_W, 0], "#3d8bff", 2.5);
}

// prims: painter's algorithm across every player's parts
function mannequinPrims(cam, J, flags, colors, opts) {
  const prims = [];
  const P = J.map((j) => (j ? cam.project(j) : null));
  const weak = (i) => opts.showQuality && flags && flags[i] === 0;
  const zOf = (...ix) => ix.reduce((s, i) => s + (P[i] ? P[i][2] : 1e9), 0) / ix.length;
  // torso
  if ([5, 6, 12, 11].every((i) => P[i])) {
    prims.push({ z: zOf(5, 6, 11, 12) + 0.05, draw: (ctx) => {
      ctx.beginPath(); [5, 6, 12, 11].forEach((i, k) => (k ? ctx.lineTo(P[i][0], P[i][1]) : ctx.moveTo(P[i][0], P[i][1]))); ctx.closePath();
      ctx.fillStyle = shade(colors.body, 0.92); ctx.globalAlpha = [5, 6, 11, 12].some(weak) ? 0.5 : 1; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = colors.trim; ctx.stroke(); ctx.globalAlpha = 1;
    } });
  }
  const tube = (a, b, rYd, color) => {
    if (!J[a] || !J[b]) return;
    const s = cam.segment(J[a], J[b]); if (!s) return;
    const z = (s[0][2] + s[1][2]) / 2;
    prims.push({ z, draw: (ctx) => {
      ctx.globalAlpha = weak(a) || weak(b) ? 0.4 : 1;
      ctx.strokeStyle = color; ctx.lineCap = "round"; ctx.lineWidth = Math.max(1.5, (2 * rYd * cam.F) / z);
      ctx.beginPath(); ctx.moveTo(s[0][0], s[0][1]); ctx.lineTo(s[1][0], s[1][1]); ctx.stroke(); ctx.globalAlpha = 1;
    } });
  };
  LIMBS.forEach(([a, b, r]) => tube(a, b, r, a >= 11 ? shade(colors.trim, 1.0) : shade(colors.body, 0.8)));
  tube(5, 6, 0.07, shade(colors.body, 1.0));          // shoulder pads
  // neck + helmet
  if (!J[5] || !J[6] || !J[0]) return prims;
  const mid = [(J[5][0] + J[6][0]) / 2, (J[5][1] + J[6][1]) / 2, (J[5][2] + J[6][2]) / 2];
  const hc = J[3] && J[4] ? [(J[3][0] + J[4][0]) / 2, (J[3][1] + J[4][1]) / 2, (J[3][2] + J[4][2]) / 2] : J[0];
  const ns = cam.segment(mid, hc);
  if (ns) prims.push({ z: (ns[0][2] + ns[1][2]) / 2 + 0.02, draw: (ctx) => { ctx.strokeStyle = colors.skin; ctx.lineCap = "round"; ctx.lineWidth = Math.max(1.5, (0.09 * cam.F) / ns[1][2]); ctx.beginPath(); ctx.moveTo(ns[0][0], ns[0][1]); ctx.lineTo(ns[1][0], ns[1][1]); ctx.stroke(); } });
  const hp = cam.project(hc);
  if (hp) prims.push({ z: hp[2] - 0.05, draw: (ctx) => {
    const r = Math.max(2.5, (0.14 * cam.F) / hp[2]);
    ctx.globalAlpha = weak(0) && weak(3) && weak(4) ? 0.45 : 1;
    ctx.beginPath(); ctx.arc(hp[0], hp[1], r, 0, Math.PI * 2); ctx.fillStyle = shade(colors.trim, 1.15); ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = "rgba(0,0,0,0.5)"; ctx.stroke(); ctx.globalAlpha = 1;
  } });
  return prims;
}

// Draw one frame. players: [{ p, idx, colors, selected }]
export function drawScene(ctx, w, h, camState, { players, los, trail, showQuality, labels }) {
  ctx.clearRect(0, 0, w, h);
  const sky = ctx.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, "#0b1220"); sky.addColorStop(1, "#141c2b");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  const cam = makeCamera(camState, w, h);
  drawField(ctx, cam, los);
  // trail of the selected player, coloured by speed
  if (trail && trail.pts.length > 1) {
    for (let i = 1; i < trail.pts.length; i++) {
      const s = cam.segment([...trail.pts[i - 1], 0.02], [...trail.pts[i], 0.02]); if (!s) continue;
      const v = Math.min(1, (trail.spd[i] || 0) / 9);          // 9 yd/s ~ 18 mph = red
      ctx.strokeStyle = `hsl(${220 - 220 * v}, 90%, 55%)`; ctx.lineWidth = 3; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(s[0][0], s[0][1]); ctx.lineTo(s[1][0], s[1][1]); ctx.stroke();
    }
  }
  const prims = [];
  const hits = [];
  players.forEach(({ p, idx, colors, selected }) => {
    const J = p.joints[idx]; if (!J) return;
    const g = p.ground[idx];
    // shadow / selection ring
    const c = cam.project([g[0], g[1], 0]);
    if (c) {
      const r = Math.max(3, (0.45 * cam.F) / c[2]);
      ctx.beginPath(); ctx.ellipse(c[0], c[1], r, r * 0.45, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.28)"; ctx.fill();
      if (selected) { ctx.lineWidth = 2.5; ctx.strokeStyle = "#ffd25a"; ctx.stroke(); }
    }
    mannequinPrims(cam, J, p.flag[idx], colors, { showQuality }).forEach((q) => prims.push(q));
    const top = cam.project([g[0], g[1], 2.25]);
    hits.push({ id: p.id, foot: c, top, selected, label: p.pos || (p.role === "ref" ? "REF" : "") });
  });
  prims.sort((a, b) => b.z - a.z).forEach((q) => q.draw(ctx));
  if (labels) {
    ctx.font = "bold 11px system-ui"; ctx.textAlign = "center";
    hits.forEach((h0) => {
      if (!h0.top || !h0.label) return;
      if (labels === "selected" && !h0.selected) return;
      const t = h0.label; const wdt = ctx.measureText(t).width + 8;
      ctx.fillStyle = h0.selected ? "#ffd25a" : "rgba(15,23,38,0.8)"; ctx.fillRect(h0.top[0] - wdt / 2, h0.top[1] - 16, wdt, 14);
      ctx.fillStyle = h0.selected ? "#111" : "#e8edf5"; ctx.fillText(t, h0.top[0], h0.top[1] - 5);
    });
  }
  return hits;
}
