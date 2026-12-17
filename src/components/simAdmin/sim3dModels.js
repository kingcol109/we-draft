// src/components/simAdmin/sim3dModels.js — the 3D view's player MODELS (user, 2026-12-15: "make them default for sim
// but keep manequins as an option"; then "we are going for this level of realism"). three.js draws them on its own
// WebGL canvas, which sim3dDraw.js copies in between the field and the labels / overlays, with exactly the 2D view's
// camera.
//
// The players: built in Blender by scripts/blender/build_player.py — our own art (an MPFB / MakeHuman body, CC0) with
// MPFB's game-engine rig — in three builds (skill / big / line, picked by position), served locally by the Motion Lab
// API (/api/motion/models/player_<build>.glb). Each model is a set of named pieces: skin, jersey (draped over modeled
// shoulder pads), pants, socks, cleats, gloves, and a helmet (shell carved from our reference views, vents, padding
// inside) with a face mask. Materials are made here per team: fabric with a mesh weave, a clear-coated helmet, a metal
// face mask; skin tones vary by player; numbers on the chest and back.
//
// Driving it: the animation's 17 joints are the truth. Every frame each bone is turned so it points where the
// joints say (hips → shoulders for the spine, shoulder → elbow → wrist, hip → knee → ankle, the ears for the head),
// with the twist taken from the limb's own bend (the way the elbow / knee points) — rotations only, so the model
// keeps its proportions; it's scaled so its legs match the mannequin's, and the pelvis sits on the hips.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { ik2 } from "../../sim/anim/procedural.js";

export const BUILDS = ["skill", "big", "line"];
export const modelUrl = (build) => `/api/motion/models/player_${build}.glb`;
const LEG_YD = 0.47 + 0.45;        // the mannequin's thigh + shin (procedural.js BONES)
const SKIN_TONES = ["#f1c7a5", "#e0ac83", "#c68a62", "#a86d48", "#8a5536", "#6e4029", "#563120", "#3f2417"];

// which build a position wears
export function buildFor(id) {
  const s = String(id || "");
  if (/^(LT|LG|C|RG|RT|OL\d*|DT(-[LR])?|NT|DL\d*)$/.test(s)) return "line";
  if (/^(TE\d*|Y?TE|FB|DE(-[LR])?|EDGE\d*|[A-Z]?LB\d*|SAM|MIKE|WILL)$/.test(s)) return "big";
  return "skill";
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const J3 = (q) => V(q[0], q[1], q[2]);
const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
const Z = V(0, 0, 1);
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// an orthonormal frame: x along dir, z = side made perpendicular, y = z × x → a quaternion
const tmpM = new THREE.Matrix4();
function frameQ(dir, side, out) {
  const x = dir.clone().normalize();
  let z = side.clone().addScaledVector(x, -side.dot(x));
  if (z.lengthSq() < 1e-8) { const a = Math.abs(x.z) < 0.9 ? Z : V(1, 0, 0); z = a.clone().addScaledVector(x, -a.dot(x)); }
  z.normalize();
  const y = V().crossVectors(z, x);
  tmpM.makeBasis(x, y, z);
  return (out || new THREE.Quaternion()).setFromRotationMatrix(tmpM);
}

// A side vector for a hinge (elbow / knee): the joint's bend direction, or a fallback when the limb is straight
function hingeSide(dir, bendPt, fallback) {
  const b = bendPt.clone().addScaledVector(dir, -bendPt.dot(dir));
  const use = b.lengthSq() > 0.0025 ? b.normalize() : fallback.clone().addScaledVector(dir, -fallback.dot(dir)).normalize();
  return V().crossVectors(dir, use);
}

// ------------------------------------------------------------------------------------------------ the templates
// Loaded once each: the model put in our world (z up, yards), the rest pose measured, number patches placed.
const templates = {};
export function loadTemplate(build = "skill") {
  if (!templates[build]) templates[build] = new GLTFLoader().loadAsync(modelUrl(build)).then((g) => buildTemplate(g, build));
  return templates[build];
}
// all builds: resolves when the skill build is in (the others fall back to it until they load, or if they're missing)
export function loadTemplates(onMore) {
  BUILDS.filter((b) => b !== "skill").forEach((b) => loadTemplate(b).then((t) => onMore && onMore(b, t)).catch(() => {}));
  return loadTemplate("skill").then((t) => ({ skill: t }));
}

// the part a mesh is, from its material's name (set in Blender)
const PARTS = ["skin", "jersey", "pants", "socks", "cleats", "gloves", "helmet_inner", "helmet", "facemask", "liner"];
const CASTS = new Set(["skin", "jersey", "pants", "helmet"]);
const partOf = (name) => PARTS.find((p) => String(name || "").toLowerCase().startsWith(p)) || null;

export function buildTemplate(gltf, build = "skill") {
  const root = new THREE.Group();
  root.add(gltf.scene);
  root.rotation.x = Math.PI / 2; // glTF y-up → z-up
  root.updateMatrixWorld(true);
  const bone = (n) => root.getObjectByName(n);
  const P = (n) => bone(n).getWorldPosition(V());
  // scale so the legs match the mannequin's (yd)
  const legM = P("thigh_l").distanceTo(P("calf_l")) + P("calf_l").distanceTo(P("foot_l"));
  root.scale.setScalar(LEG_YD / legM);
  root.updateMatrixWorld(true);

  // rest frames
  const L = P("upperarm_l").sub(P("upperarm_r")).normalize();
  const U = P("neck_01").sub(P("pelvis")).normalize();
  const F = V().crossVectors(L, U).normalize();
  const rest = {};
  root.traverse((o) => { if (o.isBone) rest[o.name] = { q: o.getWorldQuaternion(new THREE.Quaternion()), p: o.getWorldPosition(V()) }; });
  const dirTo = (a, b) => P(b).sub(P(a)).normalize();
  const R = {};
  const def = (n, dir, side) => { R[n] = { inv: frameQ(dir, side).invert() }; };
  def("pelvis", U, L);
  def("spine_01", dirTo("spine_01", "spine_02"), L);
  def("spine_02", dirTo("spine_02", "spine_03"), L);
  def("spine_03", dirTo("spine_03", "neck_01"), L);
  def("neck_01", dirTo("neck_01", "head"), L);
  def("head", U, L);
  ["l", "r"].forEach((s) => {
    def(`clavicle_${s}`, dirTo(`clavicle_${s}`, `upperarm_${s}`), U);
    const ua = dirTo(`upperarm_${s}`, `lowerarm_${s}`), fa = dirTo(`lowerarm_${s}`, `hand_${s}`);
    const back = F.clone().negate();
    def(`upperarm_${s}`, ua, V().crossVectors(ua, back));
    def(`lowerarm_${s}`, fa, V().crossVectors(fa, back));
    def(`hand_${s}`, dirTo(`hand_${s}`, `middle_01_${s}`), V().crossVectors(fa, back));
    const th = dirTo(`thigh_${s}`, `calf_${s}`), sh = dirTo(`calf_${s}`, `foot_${s}`);
    def(`thigh_${s}`, th, V().crossVectors(th, F));
    def(`calf_${s}`, sh, V().crossVectors(sh, F));
    const ft = dirTo(`foot_${s}`, `ball_${s}`);
    def(`foot_${s}`, ft, V().crossVectors(Z, V(ft.x, ft.y, 0).normalize()));
  });
  const pelvisOff = P("pelvis").sub(mid(P("thigh_l"), P("thigh_r")));
  const footDrop = P("foot_l").z;
  const arm = { l1: P("upperarm_l").distanceTo(P("lowerarm_l")), l2: P("lowerarm_l").distanceTo(P("hand_l")) };

  // tag every mesh with its part; find the jersey to place the numbers on
  let jersey = null;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.part = partOf(o.material && o.material.name);
    o.frustumCulled = false;
    if (o.userData.part === "jersey" && o.isSkinnedMesh) jersey = o;
  });

  const Hd = P("head");
  // (user 2026-12-16: "the jerseys and numbers look bad they need to be retooled … face masks need to be fixed …
  // you shouldnt see skin color through helmet vents those should just be black inside")
  if (jersey) {
    jerseyTrim(jersey, P("neck_01"));
    // numbers printed on the jersey: conformed to its surface and skinned to its bones (they bend with the cloth)
    const zc = P("spine_02").z * 0.45 + P("spine_03").z * 0.55 + 0.02;
    const c0 = mid(P("upperarm_l"), P("upperarm_r"));
    const front = numberDecal(jersey, V(c0.x, c0.y, zc), L.clone().negate(), U, F, 0.3, 0.24);
    if (front) front.userData.number = "front";
    const back = numberDecal(jersey, V(c0.x, c0.y, zc + 0.05), L, U, F.clone().negate(), 0.36, 0.29);
    if (back) back.userData.number = "back";
  }
  // the face mask, chin cup and straps, and a black liner under the shell, all on the head (head-relative: s left,
  // f forward, u up, yd — measured on the skill build: brim front f 0.155 at u +0.09, nose f 0.125, chin f 0.094)
  const headBone = bone("head");
  const at = (s2, f, u) => Hd.clone().addScaledVector(L, s2).addScaledVector(F, f).addScaledVector(U, u);
  const old = [];
  root.traverse((o) => { if (o.isMesh && (o.name === "player_chin" || o.userData.part === "facemask")) old.push(o); });
  old.forEach((o) => { o.visible = false; o.userData.part = "hidden"; });
  const toHead = new THREE.Matrix4().copy(headBone.matrixWorld).invert();
  const addHead = (geo, part) => {
    geo.applyMatrix4(toHead);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: part }));
    m.name = `gen_${part}`; m.userData.part = part; m.frustumCulled = false;
    headBone.add(m);
    return m;
  };
  root.traverse((o) => { if (o.isMesh && o.userData.part === "helmet" && o.visible) helmetDepth(o); });
  addHead(faceMaskGeo(at, build === "line"), "facemask");
  addHead(chinStrapGeo(at), "helmet_inner");
  addHead(linerGeo(at), "liner");
  root.updateMatrixWorld(true);
  return { root, rest, R, pelvisOff, footDrop, arm };
}

// ------------------------------------------------------------------------------------------------ gear, built here
const tube = (pts, r, seg = 20) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 7, false);
const capEnds = (geo, pts, r) => [geo, ...[pts[0], pts[pts.length - 1]].map((p) => new THREE.SphereGeometry(r, 7, 5).translate(p.x, p.y, p.z))];
function merge(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  ["uv", "uv1", "uv2"].forEach((k) => parts.forEach((g) => g.deleteAttribute(k)));
  let n = 0; parts.forEach((g) => { n += g.getAttribute("position").count; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  parts.forEach((g) => { pos.set(g.getAttribute("position").array, o * 3); nor.set(g.getAttribute("normal").array, o * 3); o += g.getAttribute("position").count; });
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return out;
}

// The face mask: round bars (~0.3" thick) wrapping the face, closed by a bar down each side where it clips to the
// jaw guards, a top bar under the brim. Skill / big builds: a 2-bar with a centre bar under the nose; linemen: a cage
export function faceMaskGeo(at, cage) {
  const R = 0.0082;
  const SIDE = { s: 0.118, f: 0.058 };
  // the bars' heights (u) and how far out their middle is (f) — down to the chin bar
  const bars = cage
    ? [[0.078, 0.158], [0.03, 0.17], [-0.018, 0.172], [-0.063, 0.152]]
    : [[0.078, 0.158], [-0.018, 0.172], [-0.063, 0.152]];
  const fAt = (u) => { const B = bars.map((x) => x).sort((a, b) => a[0] - b[0]); if (u <= B[0][0]) return B[0][1]; for (let i = 0; i < B.length - 1; i++) if (u <= B[i + 1][0]) { const t = (u - B[i][0]) / (B[i + 1][0] - B[i][0]); return B[i][1] + (B[i + 1][1] - B[i][1]) * t; } return B[B.length - 1][1]; };
  const sAt = (u) => SIDE.s - (u < -0.03 ? (-0.03 - u) * 0.35 : 0);
  // a point on the mask at angle a (0 = the middle of the face, ±π/2 = the sides) and height u
  const pt = (a, u) => { const c = Math.cos(a); return at(sAt(u) * Math.sin(a), SIDE.f + (fAt(u) - SIDE.f) * Math.pow(Math.max(0, c), 0.7), u); };
  const geos = [];
  const hBar = (u, a0) => { const pts = []; for (let k = 0; k <= 24; k++) pts.push(pt(-a0 + (2 * a0 * k) / 24, u)); geos.push(...capEnds(tube(pts, R, 40), pts, R)); };
  const vBar = (a, u0, u1) => { const pts = []; for (let k = 0; k <= 8; k++) pts.push(pt(a, u0 + ((u1 - u0) * k) / 8)); geos.push(...capEnds(tube(pts, R, 12), pts, R)); };
  bars.forEach(([u]) => hBar(u, Math.PI / 2));
  const top = bars[0][0], bot = bars[bars.length - 1][0];
  [-1, 1].forEach((sg) => { vBar((sg * Math.PI) / 2, top, bot); vBar(sg * 0.66, top, bot); });
  vBar(0, cage ? top : -0.018, bot);
  if (cage) [-1, 1].forEach((sg) => vBar(sg * 0.33, 0.03, bot));
  return merge(geos);
}

// the chin cup on the chin and its straps up to the jaw guards
export function chinStrapGeo(at) {
  const geos = [];
  const cup = new THREE.SphereGeometry(1, 14, 10);
  const c = at(0, 0.103, -0.1);
  // flattened against the chin: wide side to side, thin front to back
  const Ls = at(1, 0, 0).sub(at(0, 0, 0)), Fs = at(0, 1, 0).sub(at(0, 0, 0)), Us = at(0, 0, 1).sub(at(0, 0, 0));
  cup.applyMatrix4(new THREE.Matrix4().makeBasis(Ls.multiplyScalar(0.038), Fs.multiplyScalar(0.017), Us.multiplyScalar(0.028)).setPosition(c));
  geos.push(cup);
  [-1, 1].forEach((sg) => {
    const pts = [at(sg * 0.03, 0.1, -0.098), at(sg * 0.075, 0.085, -0.085), at(sg * 0.112, 0.05, -0.05)];
    geos.push(tube(pts, 0.0045, 10));
  });
  return merge(geos);
}

// a liner under the shell (the padding's black): the crown, back and sides — not the face opening — so a vent shows
// black, never the head or the field through it
export function linerGeo(at) {
  const g = new THREE.SphereGeometry(1, 28, 20).toNonIndexed();
  const p = g.getAttribute("position");
  const keep = [];
  const tri = [];
  for (let i = 0; i < p.count; i += 3) {
    const q = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]);
    // sphere coords: x side, -z forward, y up  →  s, f, u (radii: side 0.112, front/back 0.125, up 0.135)
    const sfu = q.map(([x, y, z]) => [x * 0.112, -z * 0.125 + 0.01, y * 0.135 + 0.03]);
    const cf = (sfu[0][1] + sfu[1][1] + sfu[2][1]) / 3, cu = (sfu[0][2] + sfu[1][2] + sfu[2][2]) / 3;
    if (cf > 0.03 && cu < 0.092) continue;   // the face opening
    if (cu < -0.07) continue;                 // open at the neck
    tri.push(...sfu.map(([s2, f, u]) => at(s2, f, u)));
    keep.push(1);
  }
  const out = new THREE.BufferGeometry().setFromPoints(tri);
  out.computeVertexNormals();
  return out;
}

// numbers printed on the jersey: a grid cast onto its surface (rest pose), each point taking the skin weights of the
// jersey vertex nearest it — a SkinnedMesh on the jersey's skeleton, so it bends with the cloth
function numberDecal(jersey, center, right, up, out, w, h) {
  const geo = jersey.geometry;
  const probe = new THREE.Mesh(geo);
  probe.matrixWorld.copy(jersey.matrixWorld);
  probe.matrixAutoUpdate = false;
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  const ray = new THREE.Raycaster();
  const inv = new THREE.Matrix4().copy(jersey.matrixWorld).invert();
  const si = geo.getAttribute("skinIndex"), sw = geo.getAttribute("skinWeight"), gp = geo.getAttribute("position");
  if (!si || !sw) return null;
  const NX = 16, NY = 12;
  const pos = [], uv = [], sIdx = [], sWt = [];
  let miss = 0;
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const x = (i / NX - 0.5) * w, y = (j / NY - 0.5) * h;
    const o = center.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(out, 0.5);
    ray.set(o, out.clone().negate());
    const hit = ray.intersectObject(probe, false)[0];
    let pW;
    let vi = 0;
    if (hit) {
      pW = hit.point.clone().addScaledVector(out, 0.0045);
      const f = hit.face; let best = Infinity;
      [f.a, f.b, f.c].forEach((k) => { const d = V().fromBufferAttribute(gp, k).applyMatrix4(jersey.matrixWorld).distanceTo(hit.point); if (d < best) { best = d; vi = k; } });
    } else { miss++; pW = center.clone().addScaledVector(right, x).addScaledVector(up, y); }
    const pL = pW.applyMatrix4(inv);
    pos.push(pL.x, pL.y, pL.z);
    uv.push(i / NX, j / NY);
    sIdx.push(si.getX(vi), si.getY(vi), si.getZ(vi), si.getW(vi));
    sWt.push(sw.getX(vi), sw.getY(vi), sw.getZ(vi), sw.getW(vi));
  }
  if (miss > (NX + 1) * (NY + 1) * 0.3) return null;
  const index = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; index.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(sIdx, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sWt, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  // (wound so +normal faces out)
  const n0 = V().fromBufferAttribute(g.getAttribute("normal"), Math.floor(pos.length / 6));
  if (n0.dot(V().copy(out).transformDirection(inv)) < 0) { for (let k = 0; k < index.length; k += 3) { const t = index[k + 1]; index[k + 1] = index[k + 2]; index[k + 2] = t; } g.setIndex(index); g.computeVertexNormals(); }
  const m = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ transparent: true }));
  m.position.copy(jersey.position); m.quaternion.copy(jersey.quaternion); m.scale.copy(jersey.scale);
  jersey.parent.add(m);
  m.updateMatrixWorld(true);
  m.bind(jersey.skeleton, jersey.bindMatrix);
  m.frustumCulled = false;
  m.name = "gen_number";
  return m;
}

// the jersey's trim: per vertex, how far it is from the collar's edge and from the sleeve's hem (rest pose, yd) — the
// material draws a collar band and two sleeve stripes from them, sharp whatever the mesh's resolution
function jerseyTrim(jersey, neck) {
  const geo = jersey.geometry, p = geo.getAttribute("position"), idx = geo.index ? geo.index.array : null;
  if (!idx) return;
  const W = []; for (let i = 0; i < p.count; i++) W.push(V().fromBufferAttribute(p, i).applyMatrix4(jersey.matrixWorld));
  const key = (v) => `${Math.round(v.x * 2000)},${Math.round(v.y * 2000)},${Math.round(v.z * 2000)}`;
  const ids = new Map(), weld = W.map((v) => { const k = key(v); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); });
  const E = new Map();
  for (let f = 0; f < idx.length; f += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { let x = weld[idx[f + a]], y = weld[idx[f + b]]; if (x > y) [x, y] = [y, x]; const k = x * 1e6 + y; E.set(k, (E.get(k) || 0) + 1); }
  const edge = new Set(); E.forEach((n, k) => { if (n === 1) { edge.add(Math.floor(k / 1e6)); edge.add(k % 1e6); } });
  const pt = new Map(); W.forEach((v, i) => pt.set(weld[i], v));
  const collar = [], sleeve = [];
  edge.forEach((i) => { const v = pt.get(i); if (v.distanceTo(neck) < 0.2) collar.push(v); else if (v.z > 1.15 * (neck.z / 1.59)) sleeve.push(v); });
  const near = (v, set) => { let d = Infinity; for (const q of set) { const e = v.distanceToSquared(q); if (e < d) d = e; } return Math.sqrt(d); };
  const aC = new Float32Array(p.count), aS = new Float32Array(p.count);
  W.forEach((v, i) => { aC[i] = collar.length ? near(v, collar) : 1; aS[i] = sleeve.length ? near(v, sleeve) : 1; });
  geo.setAttribute("aCollar", new THREE.BufferAttribute(aC, 1));
  geo.setAttribute("aSleeve", new THREE.BufferAttribute(aS, 1));
}

// ------------------------------------------------------------------------------------------------ textures
// the jersey's mesh weave (staggered holes), drawn once: color multiplies it, it also drives a little bump
let weaveTex = null;
function weave() {
  if (weaveTex || typeof document === "undefined") return weaveTex;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext && c.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 128);
  // (a fine, faint dimple — the old big dark holes read as a perforated sheet from the camera)
  g.fillStyle = "#d4d4d4";
  for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) {
    const x = k * 16 + (r % 2 ? 8 : 0) + 4, y = r * 16 + 8;
    g.beginPath(); g.ellipse(x % 128, y, 1.6, 2.2, 0, 0, Math.PI * 2); g.fill();
  }
  weaveTex = new THREE.CanvasTexture(c);
  weaveTex.wrapS = weaveTex.wrapT = THREE.RepeatWrapping;
  weaveTex.repeat.set(36, 36);
  weaveTex.colorSpace = THREE.SRGBColorSpace;
  weaveTex.anisotropy = 4;
  return weaveTex;
}

const numberTex = new Map();
// a jersey number: heavy block digits (one face for every team), a thick outline, squeezed to fit two digits
function numberTexture(n, fill, outline) {
  const key = `${n}|${fill}|${outline}`;
  if (numberTex.has(key) || typeof document === "undefined") return numberTex.get(key) || null;
  const c = document.createElement("canvas"); c.width = 512; c.height = 416;
  const g = c.getContext && c.getContext("2d");
  if (!g) return null;
  g.clearRect(0, 0, 512, 416);
  const txt = String(n);
  g.font = "900 330px 'Arial Black', 'Helvetica Neue', Arial, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineJoin = "miter"; g.miterLimit = 3;
  const wide = g.measureText(txt).width;
  const sx = Math.min(1, 440 / (wide + 40));
  g.save(); g.translate(256, 214); g.scale(sx, 1.12);
  g.lineWidth = 34 / sx * 0.75; g.strokeStyle = outline; g.strokeText(txt, 0, 0);
  g.fillStyle = fill; g.fillText(txt, 0, 0);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  numberTex.set(key, t);
  return t;
}

// the shell's inner surfaces (vent walls, the inside of the jaw guards, the ear holes): per vertex, 1 where it sits
// well inside the shell's outer surface in its direction from the helmet's middle — drawn black (darkInside)
function helmetDepth(mesh) {
  const g = mesh.geometry, p = g.getAttribute("position");
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(V());
  const N = 36, M = 72, bins = new Float32Array(N * M);
  const sph = (v) => { const d = v.clone().sub(c); const r = d.length() || 1e-6; const th = Math.acos(Math.max(-1, Math.min(1, d.z / r))); const ph = Math.atan2(d.y, d.x) + Math.PI; return [r, Math.min(N - 1, Math.floor((th / Math.PI) * N)), Math.min(M - 1, Math.floor((ph / (2 * Math.PI)) * M))]; };
  const S = []; for (let i = 0; i < p.count; i++) { const q = sph(V().fromBufferAttribute(p, i)); S.push(q); const k = q[1] * M + q[2]; if (q[0] > bins[k]) bins[k] = q[0]; }
  const out = new Float32Array(p.count);
  const scale = g.boundingBox.getSize(V()).length();
  S.forEach(([r, a, b], i) => {
    let mx = 0; for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const aa = a + da; if (aa < 0 || aa >= N) continue; const k = aa * M + ((b + db + M) % M); if (bins[k] > mx) mx = bins[k]; }
    out[i] = Math.max(0, Math.min(1, ((mx - r) / scale - 0.03) / 0.012));
  });
  // the vents: small holes in the shell (boundary loops much shorter than the face opening or the rim) — a rim of
  // a hairline round each is black, so it reads as a dark slot, not a torn edge
  const idx = g.index ? g.index.array : null;
  if (idx) {
    const key = (i) => `${Math.round(p.getX(i) * 4000)},${Math.round(p.getY(i) * 4000)},${Math.round(p.getZ(i) * 4000)}`;
    const ids = new Map(), weld = new Int32Array(p.count);
    for (let i = 0; i < p.count; i++) { const k = key(i); if (!ids.has(k)) ids.set(k, ids.size); weld[i] = ids.get(k); }
    const E = new Map();
    for (let f = 0; f < idx.length; f += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { let x = weld[idx[f + a]], y = weld[idx[f + b]]; if (x > y) [x, y] = [y, x]; const k = x * 1e7 + y; E.set(k, (E.get(k) || 0) + 1); }
    const adj = new Map();
    E.forEach((n, k) => { if (n !== 1) return; const a = Math.floor(k / 1e7), b = k % 1e7; (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); });
    const posOf = new Map(); for (let i = 0; i < p.count; i++) if (!posOf.has(weld[i])) posOf.set(weld[i], V().fromBufferAttribute(p, i));
    const seen = new Set(), vent = [];
    adj.forEach((_, s0) => {
      if (seen.has(s0)) return;
      const comp = [], st = [s0]; seen.add(s0);
      while (st.length) { const a = st.pop(); comp.push(a); (adj.get(a) || []).forEach((b) => { if (!seen.has(b)) { seen.add(b); st.push(b); } }); }
      const box = new THREE.Box3(); comp.forEach((a) => box.expandByPoint(posOf.get(a)));
      if (box.getSize(V()).length() < scale * 0.3) comp.forEach((a) => vent.push(posOf.get(a)));
    });
    if (vent.length) {
      const rim = scale * 0.012;
      for (let i = 0; i < p.count; i++) {
        const v = V().fromBufferAttribute(p, i);
        let d = Infinity; for (const q of vent) { const e = v.distanceTo(q); if (e < d) d = e; }
        if (d < rim) out[i] = 1;
      }
    }
  }
  g.setAttribute("aInner", new THREE.BufferAttribute(out, 1));
}

// the helmet shell is one surface: its inside (seen through a vent or the ear hole) is drawn black, not team colour
function darkInside(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aInner;\nvarying float vInner;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvInner = aInner;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vInner;")
      .replace("#include <color_fragment>", "#include <color_fragment>\nfloat inK = gl_FrontFacing ? vInner : 1.0;\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), inK);")
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.directSpecular *= 1.0 - inK; reflectedLight.indirectSpecular *= 1.0 - inK;");
  };
  mat.customProgramCacheKey = () => "helmetDarkInside";
  return mat;
}

// the jersey's collar band and sleeve stripes (from the aCollar / aSleeve distances jerseyTrim put on its vertices)
const TRIM = { collar: 0.016, stripes: [[0.014, 0.027], [0.037, 0.05]] };
function withTrim(mat, color) {
  const col = new THREE.Color(color);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.trimColor = { value: col };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aCollar;\nattribute float aSleeve;\nvarying float vCollar;\nvarying float vSleeve;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCollar = aCollar; vSleeve = aSleeve;");
    const band = (lo, hi) => `(smoothstep(${(lo - 0.002).toFixed(3)}, ${lo.toFixed(3)}, vSleeve) - smoothstep(${hi.toFixed(3)}, ${(hi + 0.002).toFixed(3)}, vSleeve))`;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 trimColor;\nvarying float vCollar;\nvarying float vSleeve;")
      .replace("#include <color_fragment>", `#include <color_fragment>\nfloat trimK = clamp(1.0 - smoothstep(${(TRIM.collar - 0.002).toFixed(3)}, ${TRIM.collar.toFixed(3)}, vCollar) + ${TRIM.stripes.map(([a, b]) => band(a, b)).join(" + ")}, 0.0, 1.0);\ndiffuseColor.rgb = mix(diffuseColor.rgb, trimColor, trimK);`);
  };
  mat.customProgramCacheKey = () => "jerseyTrim";
  return mat;
}

// ------------------------------------------------------------------------------------------------ the layer
// One per drawing canvas: a WebGL renderer, a scene, one model per player (made as players appear).
export class ModelLayer {
  constructor() {
    this.renderer = null; // made on the first render (posing works without one)
    this.scene = new THREE.Scene();
    this.hemi = new THREE.HemisphereLight(0xe8efff, 0x3a5a32, 0.9);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff4e2, 3.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    const sc = sun.shadow.camera; sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32; sc.near = 1; sc.far = 260;
    this.sun = sun;
    this.scene.add(sun, sun.target);
    // the players' shadows fall on the (2D-drawn) field: an invisible ground that only shows shadow
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.38 }));
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.3, 3000);
    this.camera.up.set(0, 0, 1);
    this.players = new Map();
    this.mats = new Map();
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), new THREE.MeshStandardMaterial({ color: "#6e3510", roughness: 0.5 }));
    this.ball.scale.set(0.155, 0.098, 0.098);
    this.ball.castShadow = true;
    this.scene.add(this.ball);
    this.tpls = {};
  }

  ready() { return !!this.tpls.skill; }

  // quality watch (ms = draw + copy, measured by sim3dDraw): if drawing keeps taking too long, drop to 1× and (if still slow) turn the shadows off
  watch(ms) {
    this.avg = this.avg == null ? ms : this.avg * 0.92 + ms * 0.08;
    this.n = (this.n || 0) + 1;
    if (this.n < 40 || this.n % 30) return;
    if (this.avg > 9 && !this.slow) { this.slow = true; this.avg = null; this.n = 0; }
    else if (this.avg > 9 && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = false; this.sun.castShadow = false; this.ground.visible = false;
      this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
      this.avg = null; this.n = 0;
    }
  }
  setTemplate(tpl, build = "skill") { this.tpls[build] = tpl; if (build !== "skill") this.players.forEach((pl, id) => { if (pl.build !== build && buildFor(id) === build) { this.scene.remove(pl.root); this.players.delete(id); } }); }
  templateFor(id) { const b = buildFor(id); return this.tpls[b] ? [b, this.tpls[b]] : ["skill", this.tpls.skill]; }

  // the materials for one uniform (cached): { jersey, pants, socks, helmet, mask, number, numberOutline }
  materialsFor(u) {
    const key = JSON.stringify(u);
    if (this.mats.has(key)) return this.mats.get(key);
    const w = weave();
    // MeshStandardMaterial throughout: sheen / clear-coat cost a second lighting pass per pixel, 22 players over
    // (the 3D view stuttered, 2026-12-15) — the helmet's shine comes from low roughness + the room reflections
    const fabric = (color, extra = {}) => new THREE.MeshStandardMaterial({
      color, roughness: 0.78, map: w, bumpMap: w, bumpScale: 0.22, ...extra,
    });
    const m = {
      jersey: withTrim(fabric(u.jersey), u.trim || u.numberOutline || u.helmet),
      pants: fabric(u.pants, { map: null, bumpMap: null, roughness: 0.6 }),
      socks: fabric(u.socks, { map: null, bumpMap: null, roughness: 0.85 }),
      cleats: new THREE.MeshStandardMaterial({ color: u.cleats || "#15171b", roughness: 0.4 }),
      gloves: new THREE.MeshStandardMaterial({ color: u.gloves || "#f1f1f1", roughness: 0.6 }),
      helmet: darkInside(new THREE.MeshStandardMaterial({ color: u.helmet, roughness: 0.16, metalness: 0.15, envMapIntensity: 1.6 })),
      helmet_inner: new THREE.MeshStandardMaterial({ color: "#121316", roughness: 0.95 }),
      liner: new THREE.MeshBasicMaterial({ color: "#060607", side: THREE.DoubleSide }),
      facemask: new THREE.MeshStandardMaterial({ color: u.mask || "#c9ced6", roughness: 0.35, metalness: 0.55 }),
    };
    this.mats.set(key, m);
    return m;
  }

  skinFor(id) {
    const k = `skin|${hash(id) % SKIN_TONES.length}`;
    if (!this.mats.has(k)) this.mats.set(k, new THREE.MeshStandardMaterial({ color: SKIN_TONES[hash(id) % SKIN_TONES.length], roughness: 0.55 }));
    return this.mats.get(k);
  }

  playerFor(id, uniform, number) {
    let pl = this.players.get(id);
    const key = JSON.stringify(uniform) + "|" + number;
    if (pl && pl.key === key) return pl;
    if (pl) this.scene.remove(pl.root);
    const [build, tpl] = this.templateFor(id);
    const root = cloneSkinned(tpl.root);
    const bones = {};
    const mats = this.materialsFor(uniform);
    const numTex = number != null ? numberTexture(number, uniform.number || "#ffffff", uniform.numberOutline || "#111111") : null;
    root.traverse((o) => {
      if (o.isBone) bones[o.name] = o;
      if (!o.isMesh) return;
      // only the big pieces cast (a glove's or face mask's shadow is a few pixels), and only the ground receives
      o.castShadow = CASTS.has(o.userData.part);
      o.receiveShadow = false;
      o.frustumCulled = false;
      if (o.userData.number) {
        o.visible = !!numTex;
        o.castShadow = false;
        o.material = new THREE.MeshStandardMaterial({ map: numTex, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
        return;
      }
      const part = o.userData.part;
      o.material = part === "skin" ? this.skinFor(id) : mats[part] || o.material;
    });
    this.scene.add(root);
    root.updateMatrixWorld(true);
    pl = { root, bones, key, wq: {}, tpl, build };
    this.players.set(id, pl);
    return pl;
  }

  // pose one player from his 17 joints (scene coords, yards, z up)
  pose(pl, Jr) {
    const tpl = pl.tpl, b = pl.bones, R = tpl.R;
    const J = Jr.map(J3);
    const hipM = mid(J[11], J[12]), shoM = mid(J[5], J[6]);
    const hipL = J[11].clone().sub(J[12]).normalize(), shoL = J[5].clone().sub(J[6]).normalize();
    const up = shoM.clone().sub(hipM).normalize();
    const F = V().crossVectors(hipL.clone().add(shoL), up).normalize();
    const wq = pl.wq;
    const set = (name, dir, side) => {
      const rq = tpl.rest[name].q;
      const q = frameQ(dir, side).multiply(R[name].inv).multiply(rq);
      wq[name] = q;
      const bone = b[name], par = bone.parent;
      const pq = (par && wq[par.name]) || (par && par.getWorldQuaternion(new THREE.Quaternion())) || new THREE.Quaternion();
      bone.quaternion.copy(pq.clone().invert().multiply(q));
    };
    Object.keys(wq).forEach((k) => delete wq[k]);
    // trunk
    set("pelvis", up, hipL);
    const pelQ = wq.pelvis.clone().multiply(tpl.rest.pelvis.q.clone().invert());
    const pelW = hipM.clone().add(tpl.pelvisOff.clone().applyQuaternion(pelQ));
    const par = b.pelvis.parent;
    par.updateWorldMatrix(true, false);
    b.pelvis.position.copy(par.worldToLocal(pelW));
    set("spine_01", up, hipL.clone().lerp(shoL, 0.33));
    set("spine_02", up, hipL.clone().lerp(shoL, 0.66));
    set("spine_03", up, shoL);
    const headC = mid(J[3], J[4]);
    const earL = J[3].clone().sub(J[4]).normalize();
    set("neck_01", headC.clone().sub(shoM), earL.clone().lerp(shoL, 0.5));
    set("head", headC.clone().sub(shoM), earL);
    // arms
    [["l", 5, 7, 9], ["r", 6, 8, 10]].forEach(([s, sh, el, wr]) => {
      set(`clavicle_${s}`, J[sh].clone().sub(shoM.clone().addScaledVector(up, -0.05)), up);
      // reach our wrist from the model's own shoulder with the model's arm lengths, the elbow bending our way
      const shoulder = b[`upperarm_${s}`].getWorldPosition(V());
      const pole = J[el].clone().sub(mid(J[sh], J[wr]));
      const [e2] = ik2(shoulder.toArray(), Jr[wr], tpl.arm.l1, tpl.arm.l2, pole.toArray());
      const elbow = J3(e2);
      const ua = elbow.clone().sub(shoulder).normalize(), fa = J[wr].clone().sub(elbow).normalize();
      const side = hingeSide(ua, elbow.clone().sub(mid(shoulder, J[wr])), F.clone().negate());
      set(`upperarm_${s}`, ua, side);
      set(`lowerarm_${s}`, fa, side);
      set(`hand_${s}`, fa, side);
    });
    // legs + feet
    [["l", 11, 13, 15], ["r", 12, 14, 16]].forEach(([s, h, k, a]) => {
      const th = J[k].clone().sub(J[h]).normalize(), sh = J[a].clone().sub(J[k]).normalize();
      const kneePt = J[k].clone().sub(mid(J[h], J[a]));
      const side = hingeSide(th, kneePt, F);
      set(`thigh_${s}`, th, side);
      set(`calf_${s}`, sh, side);
      // the foot points the way the knee does (else the hips' forward), toes down to the grass
      const kp = V(kneePt.x, kneePt.y, 0);
      const d = F.clone().setZ(0).addScaledVector(kp, 6).setZ(0);
      if (d.lengthSq() < 1e-6) d.copy(F).setZ(0);
      d.normalize();
      const toe = J[a].clone().addScaledVector(d, 0.16); toe.z = Math.min(J[a].z, 0.035);
      set(`foot_${s}`, toe.sub(J[a]), V().crossVectors(Z, d));
    });
    pl.root.updateMatrixWorld(true);
  }

  // draw: cam = { eye, target, fov }; players = [{ id, uniform, number, J }]; ball = [x, y, z] | null
  render(w, h, dpr, cam, players, ball) {
    if (!this.renderer) {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
      r.setClearColor(0x000000, 0);
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.05;
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFShadowMap;
      // soft studio reflections (the helmets' shine, the face masks' metal)
      const pm = new THREE.PMREMGenerator(r);
      this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.55;
      pm.dispose();
      this.renderer = r;
    }
    const r = this.renderer;
    // the models' layer draws at most 1.5× (a 2× / 3× screen quadruples the pixels for little gain at this size), and
    // lower still while frames run slow
    const pr = Math.min(dpr, this.slow ? 1 : 1.5);
    if (r.getPixelRatio() !== pr) r.setPixelRatio(pr);
    const sz = r.getSize(new THREE.Vector2());
    if (sz.x !== w || sz.y !== h) r.setSize(w, h, false);
    const c = this.camera;
    c.aspect = w / h; c.fov = cam.fov || 40; c.updateProjectionMatrix();
    c.position.set(...cam.eye); c.lookAt(...cam.target);
    // the sun follows the camera's target (its shadow box covers what's on screen): high, from behind-left
    const t = V(...cam.target);
    this.sun.target.position.copy(t);
    this.sun.position.copy(t).add(V(-45, -60, 110));
    this.sun.target.updateMatrixWorld();
    this.ground.position.set(t.x, t.y, 0);
    const seen = new Set();
    players.forEach((p) => {
      if (!p.J) return;
      const pl = this.playerFor(p.id, p.uniform, p.number);
      pl.root.visible = true;
      this.pose(pl, p.J);
      seen.add(p.id);
    });
    this.players.forEach((pl, id) => { if (!seen.has(id)) pl.root.visible = false; });
    if (ball) { this.ball.visible = true; this.ball.position.set(ball[0], ball[1], ball[2]); } else this.ball.visible = false;
    r.render(this.scene, c);
    return r.domElement;
  }
}
