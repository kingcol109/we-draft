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
    // screen point -> where its ray meets the ground (z = 0), or null above the horizon
    unproject(sx, sy) {
      const a = (sx - cx) / F, b = -(sy - cy) / F;
      const d = [f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + r[2] * a + u[2] * b];
      if (d[2] > -1e-4) return null;
      const s = -eye[2] / d[2];
      return [eye[0] + d[0] * s, eye[1] + d[1] * s, 0];
    },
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

// ── The field (user, 2026-12-16: "make the field look much better — not realistic, just better"): mowed
// stripes with a little distance haze, a white border, painted yard numbers and end-zone words laid flat in
// perspective, hashes, goal posts, a dark stadium bowl with a speckled crowd, the line of scrimmage and the line to
// gain as painted bands. Own art; colours from the site (We-Draft blue / gold).
const HAZE = [16, 26, 44];
const mix = (rgb, k) => `rgb(${rgb.map((v, i) => Math.round(v + (HAZE[i] - v) * k)).join(",")})`;
const hex3 = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const EZ_RGB = hex3("#0b3f7d"), TURF_A = hex3("#2f8b4d"), TURF_B = hex3("#2a7e45"), APRON = hex3("#22683a");
let crowd = null;                                     // speckles on the stands, made once
function crowdDots() {
  if (crowd) return crowd;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cols = ["#f6a21d", "#e8edf5", "#0055a5", "#9fb0c8", "#c0392b", "#5b6b85"];
  crowd = [];
  for (let i = 0; i < 1400; i++) {
    const side = rnd() < 0.36 ? 0 : rnd() < 0.56 ? 1 : rnd() < 0.5 ? 2 : 3;
    const u = rnd(), v = rnd();
    let p;
    if (side < 2) { const x = GOAL_LO - 18 + u * 136; const back = 13 + v * 26; p = [x, side === 0 ? -back : FIELD_W + back, 1.6 + (back - 12) * 0.62]; }
    else { const y = -10 + u * (FIELD_W + 20); const back = 12 + v * 22; p = [side === 2 ? GOAL_LO - 10 - back : GOAL_HI + 10 + back, y, 1.6 + (back - 11) * 0.62]; }
    crowd.push({ p, c: cols[Math.floor(rnd() * cols.length)] });
  }
  return crowd;
}
// An image laid flat on the grass, perspective-correct: cut into a grid of triangles, each drawn with its own affine
// map (a canvas can't do a true perspective warp), so big logos sit IN the turf instead of floating over it.
// c = centre [x, y] in scene yards, up = the image's top direction on the ground, w / h in yards.
function groundImage(ctx, cam, img, c, up, w, h, alpha = 0.9, nx = 10, ny = 4) {
  const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
  if (!iw || !ih) return;
  const rx = up[1], ry = -up[0];                                   // right of the image on the ground
  const at = (u, v) => cam.project([c[0] + rx * (u - 0.5) * w + up[0] * (0.5 - v) * h, c[1] + ry * (u - 0.5) * w + up[1] * (0.5 - v) * h, 0.012]);
  const G = [];
  for (let j = 0; j <= ny; j++) { G.push([]); for (let i = 0; i <= nx; i++) G[j].push(at(i / nx, j / ny)); }
  ctx.save(); ctx.globalAlpha = alpha;
  const tri = (p0, p1, p2, s0, s1, s2) => {
    if (!p0 || !p1 || !p2) return;
    // grow the clip a hair so the seams between triangles don't show
    const cx = (p0[0] + p1[0] + p2[0]) / 3, cy = (p0[1] + p1[1] + p2[1]) / 3;
    const g = (p) => { const dx = p[0] - cx, dy = p[1] - cy, L = Math.hypot(dx, dy) || 1; return [p[0] + (dx / L) * 0.7, p[1] + (dy / L) * 0.7]; };
    ctx.save(); ctx.beginPath(); const a = g(p0), b = g(p1), d = g(p2); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.clip();
    const den = s0[0] * (s1[1] - s2[1]) + s1[0] * (s2[1] - s0[1]) + s2[0] * (s0[1] - s1[1]);
    if (Math.abs(den) < 1e-9) { ctx.restore(); return; }
    const A = (p0[0] * (s1[1] - s2[1]) + p1[0] * (s2[1] - s0[1]) + p2[0] * (s0[1] - s1[1])) / den;
    const B = (p0[1] * (s1[1] - s2[1]) + p1[1] * (s2[1] - s0[1]) + p2[1] * (s0[1] - s1[1])) / den;
    const C = (p0[0] * (s2[0] - s1[0]) + p1[0] * (s0[0] - s2[0]) + p2[0] * (s1[0] - s0[0])) / den;
    const D = (p0[1] * (s2[0] - s1[0]) + p1[1] * (s0[0] - s2[0]) + p2[1] * (s1[0] - s0[0])) / den;
    const E = (p0[0] * (s1[0] * s2[1] - s2[0] * s1[1]) + p1[0] * (s2[0] * s0[1] - s0[0] * s2[1]) + p2[0] * (s0[0] * s1[1] - s1[0] * s0[1])) / den;
    const F = (p0[1] * (s1[0] * s2[1] - s2[0] * s1[1]) + p1[1] * (s2[0] * s0[1] - s0[0] * s2[1]) + p2[1] * (s0[0] * s1[1] - s1[0] * s0[1])) / den;
    ctx.transform(A, B, C, D, E, F); ctx.drawImage(img, 0, 0); ctx.restore();
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const s00 = [(i / nx) * iw, (j / ny) * ih], s10 = [((i + 1) / nx) * iw, (j / ny) * ih], s01 = [(i / nx) * iw, ((j + 1) / ny) * ih], s11 = [((i + 1) / nx) * iw, ((j + 1) / ny) * ih];
    tri(G[j][i], G[j][i + 1], G[j + 1][i], s00, s10, s01);
    tri(G[j][i + 1], G[j + 1][i + 1], G[j + 1][i], s10, s11, s01);
  }
  ctx.restore();
}
const textTex = new Map();                            // painted words as images (white, Bebas), made once each
function textImage(text, color = "#ffffff") {
  if (typeof document === "undefined") return null;
  // (made again once Bebas Neue has loaded — a texture made before that would keep the fallback font)
  const ready = !document.fonts || document.fonts.check("120px 'Bebas Neue'");
  const k = text + color + ready; if (textTex.has(k)) return textTex.get(k);
  const cv = document.createElement("canvas"); const H = 120;
  const c2 = cv.getContext("2d"); if (!c2) return null;
  c2.font = `400 ${H}px 'Bebas Neue', 'Arial Black', Arial, sans-serif`;
  cv.width = Math.ceil(c2.measureText(text).width) + 8; cv.height = H;
  c2.font = `400 ${H}px 'Bebas Neue', 'Arial Black', Arial, sans-serif`; c2.fillStyle = color; c2.textBaseline = "middle"; c2.fillText(text, 4, H / 2 + 6);
  textTex.set(k, cv); return cv;
}

function drawField(ctx, cam, los, ltg, art = {}, focus = null) {
  const depthOf = (p) => { const q = cam.project(p); return q ? q[2] : null; };
  const haze = (p, base, max = 0.55) => { const d = depthOf(p); return mix(base, d == null ? 0 : Math.max(0, Math.min(max, (d - 35) / 160))); };
  const quad = (pts, fill) => {
    const P = pts.map((p) => cam.project(p));
    if (P.some((q) => !q)) return false;
    ctx.beginPath(); P.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill(); return true;
  };
  const band = (x0, y0, x1, y1, fill) => quad([[x0, y0, 0.005], [x1, y0, 0.005], [x1, y1, 0.005], [x0, y1, 0.005]], fill);
  // a flat painted word: local text px → yards through an affine fit of the perspective at its centre
  const paint = (text, x, y, hYd, upX, upY, color) => {
    const o = cam.project([x, y, 0.01]); if (!o || o[2] > 140) return;
    const tex = textImage(text);
    if (tex) { groundImage(ctx, cam, tex, [x, y], [upX, upY], (hYd * tex.width) / tex.height, hYd, 0.85, 3, 2); return; }
    const rx = upY, ry = -upX;                                     // right of the text = up turned a quarter clockwise
    const pr = cam.project([x + rx, y + ry, 0.01]), pu = cam.project([x + upX, y + upY, 0.01]);
    if (!pr || !pu) return;
    const k = hYd / 40;                                           // 40 local px = hYd yards
    ctx.save();
    ctx.transform((pr[0] - o[0]) * k, (pr[1] - o[1]) * k, -(pu[0] - o[0]) * k, -(pu[1] - o[1]) * k, o[0], o[1]);
    ctx.font = `900 40px 'Bebas Neue', 'Arial Black', Arial, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = color; ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  // ---- the bowl: apron, walls, stands, crowd
  for (let x = GOAL_LO - 40; x < GOAL_HI + 40; x += 10)
    for (let y = -20; y < FIELD_W + 20; y += 10.6667) quad([[x, y, 0], [x + 10, y, 0], [x + 10, y + 10.6667, 0], [x, y + 10.6667, 0]], haze([x + 5, y + 5, 0], APRON, 0.7));
  const STAND = hex3("#141f36"), WALL = hex3("#0b1324");
  for (let x = GOAL_LO - 20; x < GOAL_HI + 20; x += 8) {
    for (const [y0, dir] of [[-12, -1], [FIELD_W + 12, 1]]) {
      quad([[x, y0, 0], [x + 8, y0, 0], [x + 8, y0, 1.6], [x, y0, 1.6]], haze([x + 4, y0, 1], WALL, 0.6));
      quad([[x, y0, 1.6], [x + 8, y0, 1.6], [x + 8, y0 + dir * 40, 26], [x, y0 + dir * 40, 26]], haze([x + 4, y0 + dir * 12, 6], STAND, 0.6));
    }
  }
  for (let y = -12; y < FIELD_W + 12; y += 8.89) {
    for (const [x0, dir] of [[GOAL_LO - 21, -1], [GOAL_HI + 21, 1]]) {
      quad([[x0, y, 0], [x0, y + 8.89, 0], [x0, y + 8.89, 1.6], [x0, y, 1.6]], haze([x0, y + 4, 1], WALL, 0.6));
      quad([[x0, y, 1.6], [x0, y + 8.89, 1.6], [x0 + dir * 36, y + 8.89, 24], [x0 + dir * 36, y, 24]], haze([x0 + dir * 10, y + 4, 6], STAND, 0.6));
    }
  }
  // gold trim along the wall tops
  const seg = (a, b, color, wYd, minPx = 1) => {
    const s2 = cam.segment(a, b); if (!s2) return;
    const m = cam.project([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(minPx, m ? (wYd * cam.F) / m[2] : minPx);
    ctx.beginPath(); ctx.moveTo(s2[0][0], s2[0][1]); ctx.lineTo(s2[1][0], s2[1][1]); ctx.stroke();
  };
  ctx.lineCap = "butt";
  for (let x = GOAL_LO - 20; x < GOAL_HI + 20; x += 8) { seg([x, -12, 1.6], [x + 8, -12, 1.6], "#f6a21d", 0.18); seg([x, FIELD_W + 12, 1.6], [x + 8, FIELD_W + 12, 1.6], "#f6a21d", 0.18); }
  for (const d of crowdDots()) {
    const q = cam.project(d.p); if (!q || q[2] > 220) continue;
    const r = Math.max(0.6, (0.42 * cam.F) / q[2]);
    ctx.globalAlpha = 0.55; ctx.fillStyle = d.c; ctx.fillRect(q[0] - r / 2, q[1] - r, r, r * 1.4);
  }
  ctx.globalAlpha = 1;
  // ---- the playing field: stripes (5 yd), end zones
  for (let x = GOAL_LO - 10; x < GOAL_HI + 10; x += 5) {
    const inEz = x < GOAL_LO || x >= GOAL_HI;
    const base = inEz ? EZ_RGB : (Math.floor((x - GOAL_LO) / 5) % 2 ? TURF_B : TURF_A);
    for (let y = 0; y < FIELD_W - 0.01; y += FIELD_W / 4) quad([[x, y, 0.002], [x + 5, y, 0.002], [x + 5, y + FIELD_W / 4, 0.002], [x, y + FIELD_W / 4, 0.002]], haze([x + 2.5, y + 6.67, 0], base));
  }
  // border (2 yd white band outside the lines), then goal lines and yard lines as painted bands
  const B = 0.35;
  band(GOAL_LO - 10 - B, -B, GOAL_HI + 10 + B, 0, "#f4f7fb"); band(GOAL_LO - 10 - B, FIELD_W, GOAL_HI + 10 + B, FIELD_W + B, "#f4f7fb");
  band(GOAL_LO - 10 - B, 0, GOAL_LO - 10, FIELD_W, "#f4f7fb"); band(GOAL_HI + 10, 0, GOAL_HI + 10 + B, FIELD_W, "#f4f7fb");
  for (let x = GOAL_LO; x <= GOAL_HI; x += 5) {
    const goal = x === GOAL_LO || x === GOAL_HI, w = goal ? 0.22 : 0.11;
    band(x - w, 0, x + w, FIELD_W, goal ? "#ffffff" : "rgba(255,255,255,0.88)");
  }
  for (let x = GOAL_LO + 1; x < GOAL_HI; x++) {
    if ((x - GOAL_LO) % 5 === 0) continue;
    [[0.25, 0.95], [20 - 0.33, 20 + 0.33], [FIELD_W - 20 - 0.33, FIELD_W - 20 + 0.33], [FIELD_W - 0.95, FIELD_W - 0.25]].forEach(([a, b]) => band(x - 0.05, a, x + 0.05, b, "rgba(255,255,255,0.75)"));
  }
  // yard numbers (bottoms 9 yd in from each sideline, read from that sideline) + arrows to the nearer goal
  for (let x = GOAL_LO + 10; x < GOAL_HI; x += 10) {
    const yl = Math.min(x - GOAL_LO, GOAL_HI - x);
    const txt = String(yl);
    for (const near of [true, false]) {
      const yc = near ? 10 : FIELD_W - 10, up = near ? 1 : -1;      // (read from that sideline: tops away from it)
      const sp = 1.05;                                                 // the digits sit either side of the line
      if (txt.length === 2) {
        paint(txt[0], x + (near ? -sp : sp), yc, 2, 0, up, "rgba(255,255,255,0.9)");
        paint(txt[1], x + (near ? sp : -sp), yc, 2, 0, up, "rgba(255,255,255,0.9)");
      } else paint(txt, x, yc, 2, 0, up, "rgba(255,255,255,0.9)");
      if (yl < 50) {
        const dir = x - GOAL_LO < GOAL_HI - x ? -1 : 1;                 // toward the nearer goal
        const ax = x + dir * 2.6, ay = yc + up * 0.55;
        const P = [[ax + dir * 0.55, ay], [ax, ay - 0.28], [ax, ay + 0.28]].map(([px, py]) => cam.project([px, py, 0.01]));
        if (P.every(Boolean)) { ctx.beginPath(); P.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.fill(); }
      }
    }
  }
  // midfield mark + end-zone words
  const mid = (GOAL_LO + GOAL_HI) / 2;
  { const P = []; for (let k = 0; k <= 28; k++) { const a = (k / 28) * Math.PI * 2; P.push(cam.project([mid + Math.cos(a) * 3.2, FIELD_W / 2 + Math.sin(a) * 3.2, 0.01])); }
    if (!art.mid && P.every(Boolean)) { ctx.beginPath(); P.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fillStyle = "rgba(0,85,165,0.75)"; ctx.fill(); ctx.strokeStyle = "#f6a21d"; ctx.lineWidth = 2; ctx.stroke(); }
    if (!art.mid) paint("WD", mid, FIELD_W / 2, 3, 1, 0, "#f6a21d"); }
  if (art.mid) groundImage(ctx, cam, art.mid, [mid, FIELD_W / 2], [1, 0], 8, 8, 0.92, 8, 8);
  if (art.ez) {
    const w = 34, h = (w * (art.ez.height || art.ez.naturalHeight || 1)) / (art.ez.width || art.ez.naturalWidth || 1);
    groundImage(ctx, cam, art.ez, [GOAL_HI + 5, FIELD_W / 2], [1, 0], w, h, 0.9, 14, 2);
    groundImage(ctx, cam, art.ez, [GOAL_LO - 5, FIELD_W / 2], [-1, 0], w, h, 0.9, 14, 2);
  } else {
    paint("WE-DRAFT", GOAL_HI + 5, FIELD_W / 2, 4.2, 1, 0, "#f6a21d");
    paint("WE-DRAFT", GOAL_LO - 5, FIELD_W / 2, 4.2, -1, 0, "#f6a21d");
  }
  // goal posts (yellow): 10 ft to the crossbar, 18.5 ft wide, uprights 30 ft over it
  for (const gx of [GOAL_LO - 10, GOAL_HI + 10]) {
    const c = FIELD_W / 2, half = 3.08, back = gx < 0 ? -2 : 2;
    // (user, 2026-12-16: "goal posts should never block the view") skip a post that stands between the camera and
    // what it's looking at, or that's close to the camera; any other one is drawn see-through
    const ex = cam.eye[0], fx = focus ? focus[0] : ex;
    const between = (gx - ex) * (fx - ex) > 0 && Math.abs(gx - ex) < Math.abs(fx - ex) + 4;
    const near = Math.hypot(gx - ex, c - cam.eye[1]) < 30;
    if (between || near) continue;
    ctx.globalAlpha = 0.45;
    seg([gx + back, c, 0], [gx + back, c, 3.0], "#f5c518", 0.22, 1.5);
    seg([gx + back, c, 3.0], [gx, c, 3.33], "#f5c518", 0.18, 1.5);
    seg([gx, c - half, 3.33], [gx, c + half, 3.33], "#f5c518", 0.14, 1.5);
    seg([gx, c - half, 3.33], [gx, c - half, 13.33], "#f5c518", 0.1, 1.2);
    seg([gx, c + half, 3.33], [gx, c + half, 13.33], "#f5c518", 0.1, 1.2);
    ctx.globalAlpha = 1;
  }
  // pylons
  for (const gx of [GOAL_LO, GOAL_HI, GOAL_LO - 10, GOAL_HI + 10]) for (const gy of [0, FIELD_W]) seg([gx, gy, 0], [gx, gy, 0.5], "#ff7a1a", 0.14, 1.5);
  // line of scrimmage (blue) and line to gain (yellow), painted across
  if (ltg != null && Number.isFinite(ltg)) band(ltg - 0.13, 0, ltg + 0.13, FIELD_W, "rgba(250,220,20,0.95)");
  if (los != null && Number.isFinite(los)) band(los - 0.13, 0, los + 0.13, FIELD_W, "rgba(61,139,255,0.95)");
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
  // a jersey number on the FRONT of the torso only (so front / back read at a glance), when the chest faces the camera
  if (opts.number != null && [5, 6, 12, 11].every((i) => P[i])) {
    const r = [J[12][0] - J[11][0] + J[6][0] - J[5][0], J[12][1] - J[11][1] + J[6][1] - J[5][1]];
    const fl = Math.hypot(r[0], r[1]) || 1; const F = [-r[1] / fl, r[0] / fl];
    const sh = [(J[5][0] + J[6][0]) / 2, (J[5][1] + J[6][1]) / 2, (J[5][2] + J[6][2]) / 2];
    const hp = [(J[11][0] + J[12][0]) / 2, (J[11][1] + J[12][1]) / 2, (J[11][2] + J[12][2]) / 2];
    const chest = [sh[0] * 0.62 + hp[0] * 0.38 + F[0] * 0.13, sh[1] * 0.62 + hp[1] * 0.38 + F[1] * 0.13, sh[2] * 0.62 + hp[2] * 0.38];
    const toEye = [cam.eye[0] - chest[0], cam.eye[1] - chest[1]];
    const facing = (F[0] * toEye[0] + F[1] * toEye[1]) / (Math.hypot(toEye[0], toEye[1]) || 1);
    const c = cam.project(chest);
    if (c && facing > 0.15) {
      prims.push({ z: zOf(5, 6, 11, 12) + 0.04, draw: (ctx) => {
        const px = Math.max(6, (0.24 * cam.F) / c[2]);
        ctx.save(); ctx.globalAlpha = Math.min(1, (facing - 0.15) * 3);
        ctx.font = `900 ${px}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.lineWidth = Math.max(1, px / 8); ctx.strokeStyle = colors.trim; ctx.strokeText(String(opts.number), c[0], c[1]);
        ctx.fillStyle = colors.number || "#ffffff"; ctx.fillText(String(opts.number), c[0], c[1]); ctx.restore();
      } });
    }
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
  // feet (cleats): from the ankle out along where the knee points (the leg's own forward), else the hips' forward
  if (J[11] && J[12] && J[5] && J[6]) {
    const rr = [J[12][0] - J[11][0] + J[6][0] - J[5][0], J[12][1] - J[11][1] + J[6][1] - J[5][1]];
    const rl = Math.hypot(rr[0], rr[1]) || 1; const Fb = [-rr[1] / rl, rr[0] / rl];
    [[11, 13, 15], [12, 14, 16]].forEach(([h, k, a]) => {
      if (!J[h] || !J[k] || !J[a]) return;
      const ko = [J[k][0] - (J[h][0] + J[a][0]) / 2, J[k][1] - (J[h][1] + J[a][1]) / 2];
      let d = [Fb[0] + 1.5 * ko[0] / 0.25, Fb[1] + 1.5 * ko[1] / 0.25];
      const dl = Math.hypot(d[0], d[1]) || 1; d = [d[0] / dl, d[1] / dl];
      const A = J[a], z = Math.max(0.03, A[2] - 0.05);
      const heel = [A[0] - d[0] * 0.05, A[1] - d[1] * 0.05, z + 0.01];
      const toe = [A[0] + d[0] * 0.2, A[1] + d[1] * 0.2, Math.max(0.025, z - 0.015)];
      const s2 = cam.segment(heel, toe); if (!s2) return;
      const zz = (s2[0][2] + s2[1][2]) / 2;
      prims.push({ z: zz - 0.01, draw: (ctx) => {
        ctx.strokeStyle = "#16181c"; ctx.lineCap = "round"; ctx.lineWidth = Math.max(1.5, (0.095 * cam.F) / zz);
        ctx.beginPath(); ctx.moveTo(s2[0][0], s2[0][1]); ctx.lineTo(s2[1][0], s2[1][1]); ctx.stroke();
      } });
    });
  }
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
  // a dot in the middle of his face: the front of his head (where his eyes are), seen only from the front
  if (J[0] && hc !== J[0]) {
    const fd = norm(sub(J[0], hc));
    const dotP = [hc[0] + fd[0] * 0.14, hc[1] + fd[1] * 0.14, hc[2] + fd[2] * 0.14];
    const toEye = norm(sub(cam.eye, dotP));
    const vis = dot(fd, toEye);
    const dp = vis > 0.05 && cam.project(dotP);
    if (dp) prims.push({ z: dp[2] - 0.12, draw: (ctx) => {
      const r = Math.max(1.6, (0.04 * cam.F) / dp[2]);
      ctx.globalAlpha = Math.min(1, vis * 3);
      ctx.beginPath(); ctx.arc(dp[0], dp[1], r, 0, Math.PI * 2); ctx.fillStyle = "#ffe14d"; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.stroke(); ctx.globalAlpha = 1;
    } });
  }
  return prims;
}

// Draw one frame. players: [{ p, idx, colors, selected }]
// models (optional): (ctx, cam) => draws the player models' layer (sim3dDraw.js) in place of the mannequins — after
// the field and shadows, before the labels.
export function drawScene(ctx, w, h, camState, { players, los, ltg, trail, showQuality, labels, models, fieldArt }) {
  ctx.clearRect(0, 0, w, h);
  const sky = ctx.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, "#050a16"); sky.addColorStop(0.45, "#111c33"); sky.addColorStop(1, "#1c2b47");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  const cam = makeCamera(camState, w, h);
  drawField(ctx, cam, los, ltg, fieldArt || {}, camState.target);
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
    if (!models) mannequinPrims(cam, J, p.flag[idx], colors, { showQuality, number: p.number }).forEach((q) => prims.push(q));
    const top = cam.project([g[0], g[1], 2.25]);
    hits.push({ id: p.id, foot: c, top, selected, label: p.pos || (p.role === "ref" ? "REF" : "") });
  });
  prims.sort((a, b) => b.z - a.z).forEach((q) => q.draw(ctx));
  if (models) models(ctx, cam);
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
