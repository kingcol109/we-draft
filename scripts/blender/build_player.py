# scripts/blender/build_player.py — builds a Football Sim player in Blender with MPFB (the MakeHuman add-on; its
# bodies are CC0, so they're our own art) and exports it as a GLB for the 3D view (three.js).
#
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --python scripts/blender/build_player.py -- OUT.glb [BUILD]
#
# BUILD: "skill" (default: QB / RB / WR / DB), "big" (TE / LB / edge) or "line" (OL / DL), or a JSON object of MPFB
# macro sliders 0..1 (gender, age, muscle, weight, height, proportions).
#
# What's in the file (user, 2026-12-15: "we are going for this level of realism" — a modern football game):
#   body      MPFB body, smoothed (one subdivision), MPFB's "game_engine" rig (the same skeleton for every build)
#   uniform   real meshes on the same rig, built from the body's own surface and pushed out to give them volume:
#             jersey (over shoulder pads: the shoulders and chest stand out), pants (to just below the knee, knee
#             pads), socks, cleats, gloves. Under them the body is removed (nothing pokes through).
#   helmet    a modeled shell (open face, solid back), a face mask of bars, a chin cup — on the head bone
# Materials are named by part (skin, jersey, pants, socks, cleats, gloves, helmet, facemask): the 3D view colors
# them per team. Jersey numbers are added by the 3D view.
import json
import math
import os
import sys

import numpy as np

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if not args:
    raise SystemExit("usage: blender -b --python build_player.py -- OUT.glb [skill|big|line|BUILD JSON]")
out = args[0]
BUILDS = {
    "skill": {"gender": 1.0, "age": 0.5, "muscle": 0.85, "weight": 0.55, "height": 0.6},
    "big": {"gender": 1.0, "age": 0.5, "muscle": 0.9, "weight": 0.72, "height": 0.7},
    "line": {"gender": 1.0, "age": 0.5, "muscle": 0.7, "weight": 0.98, "height": 0.75},
}
arg = args[1] if len(args) > 1 else "skill"
build = BUILDS.get(arg) or json.loads(arg)

from bl_ext.user_default.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.user_default.mpfb.services.targetservice import TargetService  # noqa: E402
from bl_ext.user_default.mpfb.services.exportservice import ExportService  # noqa: E402

bpy.ops.wm.read_factory_settings(use_empty=True)

macro = TargetService.get_default_macro_info_dict()
macro.update(BUILDS["skill"])
macro.update({k: v for k, v in build.items() if k != "race"})
body = HumanService.create_human(macro_detail_dict=macro, feet_on_ground=True)
body.name = "player_body"
rig = HumanService.add_builtin_rig(body, "game_engine", import_weights=True)
rig.name = "player_rig"
TargetService.bake_targets(body)
ExportService.bake_modifiers_remove_helpers(body, bake_masks=True)

# smooth it: one subdivision, applied first in the stack (the rig is in its rest pose, so nothing moves)
bpy.context.view_layer.objects.active = body
sub = body.modifiers.new("smooth", "SUBSURF")
sub.levels = 1
sub.render_levels = 1
bpy.ops.object.modifier_move_to_index(modifier=sub.name, index=0)
bpy.ops.object.modifier_apply(modifier=sub.name)
for p in body.data.polygons:
    p.use_smooth = True

# ---------------------------------------------------------------------------------------------- where things are
M = rig.matrix_world
bone_head = {b.name: M @ b.head_local for b in rig.data.bones}
bone_tail = {b.name: M @ b.tail_local for b in rig.data.bones}
BM = body.matrix_world
UP = Vector((0, 0, 1))
FWD = Vector((0, -1, 0))  # MakeHuman faces -Y


def along(name, co):
    """how far a point is down a bone, 0 at its head .. 1 at its tail"""
    h, t = bone_head[name], bone_tail[name]
    d = t - h
    return max(0.0, min(1.0, (co - h).dot(d) / max(1e-6, d.length_squared)))


group_names = {g.index: g.name for g in body.vertex_groups}


def dominant(v):
    best, name = 0.0, ""
    for g in v.groups:
        n = group_names.get(g.group, "")
        if g.weight > best and n in bone_head:
            best, name = g.weight, n
    return name


mesh = body.data


# ---------------------------------------------------------------------------------------------- the uniform pieces
def side_of(name):
    return name[-1] if name[-2:] in ("_l", "_r") else None


FINGERS = ("hand_", "index_", "middle_", "pinky_", "ring_", "thumb_")
waist = bone_head["spine_01"].z
foot_z = {s: bone_head[f"foot_{s}"].z for s in ("l", "r")}
neck0 = bone_head["neck_01"]


def bone_plane(name, t):
    """the plane across a bone at fraction t of its length (normal pointing down the bone)"""
    h, tl = bone_head[name], bone_tail[name]
    return h.lerp(tl, t), (tl - h).normalized()


# Each piece: which bones' skin it can cover (coarse), then clean cuts — (point, normal, which bones' faces the cut
# applies to): everything on the normal's side goes. Edges come out straight, not stair-stepped.
COLLAR_N = Vector((0, -0.55, 1)).normalized()  # lower in front


def near_neck(co):  # the collar cut only around the neck, never into the shoulders
    return Vector((co.x - neck0.x, co.y - neck0.y)).length < 0.1
PIECES = {
    "jersey": {
        "bones": lambda n: n.startswith(("spine_", "clavicle_", "upperarm_", "pelvis", "neck_01")) or n == "Root",
        "cuts": lambda: [(Vector((0, 0, waist - 0.07)), Vector((0, 0, -1)), None),
                         (neck0 + Vector((0, 0, -0.035)), COLLAR_N, lambda n, co: n.startswith(("neck_01", "spine_03", "clavicle_", "head")) and near_neck(co))]
        + [(*bone_plane(f"upperarm_{s}", 0.48), lambda n, co, s=s: side_of(n) == s and n.startswith(("upperarm_", "lowerarm_") + FINGERS)) for s in ("l", "r")],
    },
    "pants": {
        "bones": lambda n: n.startswith(("pelvis", "thigh_", "calf_", "spine_01")) or n == "Root",
        "cuts": lambda: [(Vector((0, 0, waist + 0.01)), Vector((0, 0, 1)), None)]
        + [(*bone_plane(f"calf_{s}", 0.24), lambda n, co, s=s: side_of(n) == s and n.startswith(("calf_", "foot_", "ball_"))) for s in ("l", "r")],
    },
    "socks": {
        "bones": lambda n: n.startswith(("calf_", "foot_")),
        "cuts": lambda: [c for s in ("l", "r") for c in (
            (bone_plane(f"calf_{s}", 0.2)[0], -bone_plane(f"calf_{s}", 0.2)[1], lambda n, co, s=s: side_of(n) == s),
            (Vector((0, 0, foot_z[s] + 0.03)), Vector((0, 0, -1)), lambda n, co, s=s: side_of(n) == s))],
    },
    "cleats": {
        "bones": lambda n: n.startswith(("foot_", "ball_", "calf_")),
        "cuts": lambda: [(Vector((0, 0, foot_z[s] + 0.045)), Vector((0, 0, 1)), lambda n, co, s=s: side_of(n) == s) for s in ("l", "r")],
    },
    "gloves": {
        "bones": lambda n: n.startswith(FINGERS + ("lowerarm_",)),
        "cuts": lambda: [(bone_plane(f"lowerarm_{s}", 0.94)[0], -bone_plane(f"lowerarm_{s}", 0.94)[1], lambda n, co, s=s: side_of(n) == s) for s in ("l", "r")],
    },
}
SMOOTH = {"jersey": 160, "pants": 50, "socks": 12, "cleats": 220, "gloves": 0}  # cloth drapes: the muscles don't show


sho = {s: bone_head[f"upperarm_{s}"] + UP * 0.035 for s in ("l", "r")}
chest_z = bone_head["spine_03"].z
knee = {s: bone_head[f"calf_{s}"] + FWD * 0.05 for s in ("l", "r")}


def smooth01(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def push(region, co):
    """how far (m) this piece stands off the skin here"""
    if region == "jersey":
        return 0.018
    if region == "pants":
        kp = max(smooth01(1 - (co - knee[s]).length / 0.08) for s in ("l", "r"))
        return 0.01 + 0.02 * kp
    if region == "socks":
        return 0.004
    if region == "cleats":
        return 0.014
    if region == "gloves":
        return 0.003
    return 0.0


def material(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def dom_of(v, deform):
    best, name = 0.0, ""
    for gi, w in v[deform].items():
        n = group_names.get(gi, "")
        if w > best and n in bone_head:
            best, name = w, n
    return name


REF = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ref")


def load_masks(name):
    """outline masks made by ref_masks.py from a reference sheet (straight-on views of one piece of gear)"""
    d = json.load(open(os.path.join(REF, name)))
    return {k: {"shell": np.array([[c == "1" for c in r] for r in v["shell"]]), "vents": v.get("vents", []),
                "dark": np.array([[c == "1" for c in r] for r in v["dark"]]), "aspect": v["aspect"]} for k, v in d.items()}


def sample(m, u, v):
    """mask value at fractional coords (0..1 across, 0..1 down); outside = False"""
    h, w = m.shape
    iu = np.floor(u * w).astype(int)
    iv = np.floor(v * h).astype(int)
    ok = (iu >= 0) & (iu < w) & (iv >= 0) & (iv < h)
    out = np.zeros(np.shape(u), bool)
    out[ok] = m[iv[ok], iu[ok]]
    return out


def voxel_object(occ, origin, vox, name):
    """a closed blocky surface around the filled voxels (smoothed after)"""
    nx, ny, nz = occ.shape
    pad = np.pad(occ, 1)
    quads = []
    # (axis, sign): a face where a filled voxel meets an empty one
    corners = {
        (0, -1): [(0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)], (0, 1): [(1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)],
        (1, -1): [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)], (1, 1): [(0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)],
        (2, -1): [(0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0)], (2, 1): [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)],
    }
    for (ax, sg), cs in corners.items():
        nb = np.roll(pad, -sg, axis=ax)[1:-1, 1:-1, 1:-1]
        ii = np.argwhere(occ & ~nb)
        quads.append(np.stack([ii + np.array(c) for c in cs], 1))
    q = np.concatenate(quads, 0)                              # faces x 4 x 3 (corner grid indices)
    key = (q[..., 0] * (ny + 1) + q[..., 1]) * (nz + 1) + q[..., 2]
    uniq, inv = np.unique(key.ravel(), return_inverse=True)
    verts = np.stack([uniq // ((ny + 1) * (nz + 1)), (uniq // (nz + 1)) % (ny + 1), uniq % (nz + 1)], 1) * vox + np.array(origin)
    faces = inv.reshape(-1, 4)
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts.tolist()], [], [tuple(f) for f in faces.tolist()])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def apply_mod(ob, kind, **kw):
    bpy.context.view_layer.objects.active = ob
    m = ob.modifiers.new(kind.lower(), kind)
    for k, v in kw.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


# ---------------------------------------------------------------------------------------------- shoulder pads
# carved from the reference outlines (front + side), each horizontal slice a rounded box (pads are boxy, not round);
# sized to this body: the caps stand ~8 cm past the shoulder joints and ride ~6 cm over them
PM = load_masks("pads_masks.json")
sx = abs(bone_head["upperarm_l"].x - bone_head["upperarm_r"].x) / 2
PW = 2 * (sx + 0.085)
PH = PW / PM["front"]["aspect"]
PD = PH * PM["side"]["aspect"]
ptop = max(bone_head["upperarm_l"].z, bone_head["upperarm_r"].z) + 0.075
torso_pts = [BM @ v.co for v in body.data.vertices if dominant(v).startswith("spine_0") and abs((BM @ v.co).z - chest_z) < 0.06]
pcy = (max(p.y for p in torso_pts) + min(p.y for p in torso_pts)) / 2
PVOX = 0.006
pgz = np.arange(int(PH / PVOX) + 2) * PVOX + ptop - PH - PVOX
pf, ps = PM["front"]["shell"], PM["side"]["shell"]
p_hw = np.zeros(len(pgz))
p_y = np.zeros((len(pgz), 2))
for k, z in enumerate(pgz + PVOX / 2):
    f = (ptop - z) / PH
    if 0 <= f < 1:
        row = pf[int(f * pf.shape[0])]
        if row.any():
            xs_ = np.where(row)[0]
            p_hw[k] = (xs_[-1] + 1 - xs_[0]) / pf.shape[1] * PW / 2
        srow = ps[int(f * ps.shape[0])]
        if srow.any():
            us = np.where(srow)[0]
            # the side view: left of the image = the front (it's shot from the player's right)
            p_y[k] = (pcy - PD / 2 + us[0] / ps.shape[1] * PD, pcy - PD / 2 + (us[-1] + 1) / ps.shape[1] * PD)
# (the pads aren't a mesh: the jersey takes their shape straight from these slices — see pad_push)
print(f"PADS w {PW:.3f} h {PH:.3f} d {PD:.3f} top {ptop:.3f}")


PEXP = 3.2


def pad_slice(z):
    """the pads at height z: (half width, centre y, half depth) or None"""
    k = int((z - pgz[0]) / PVOX)
    if k < 0 or k >= len(pgz) or p_hw[k] <= 0 or p_y[k][1] <= p_y[k][0]:
        return None
    return p_hw[k], (p_y[k][0] + p_y[k][1]) / 2, (p_y[k][1] - p_y[k][0]) / 2


def in_pad(x, y, z):
    sl = pad_slice(z)
    return sl is not None and abs(x / sl[0]) ** PEXP + abs((y - sl[1]) / sl[2]) ** PEXP <= 1.0


def pad_push(bm, verts, gap=0.012):
    """move points that sit inside the pads out of them — sideways to the slice's edge or straight up over the top,
    whichever is shorter (a smooth, analytic pad: no ridges)"""
    moved = 0
    for v in verts:
        x, y, z = v.co
        if not in_pad(x, y, z):
            continue
        hw, cy, hl = pad_slice(z)
        d = Vector((x, y - cy))
        if d.length < 1e-6:
            d = Vector((0, -1))
        d.normalize()
        lo, hi = 0.0, 1.0
        for _ in range(30):  # the slice's edge along d
            m = (lo + hi) / 2
            if abs(d.x * m / hw) ** PEXP + abs(d.y * m / hl) ** PEXP <= 1.0:
                lo = m
            else:
                hi = m
        r_now = Vector((x, y - cy)).length
        side = lo + gap - r_now
        up_z = z
        while in_pad(x, y, up_z):
            up_z += PVOX * 0.5
        up = up_z + gap - z
        if up < side and not v.is_boundary:  # (an edge — the collar — only moves sideways: it stays even)
            v.co.z = z + up
        else:
            v.co.x = d.x * (lo + gap)
            v.co.y = cy + d.y * (lo + gap)
        moved += 1
    return moved


def _hull2(pts):
    pts = sorted(set(pts))
    if len(pts) < 3:
        return pts
    def cr(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cr(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def _ray_hull(c, d, hull):
    """distance from c along unit d (2D) to the hull's edge"""
    best = 0.0
    n = len(hull)
    for i in range(n):
        ax, ay = hull[i]
        bx, by = hull[(i + 1) % n]
        ex, ey = bx - ax, by - ay
        den = d[0] * ey - d[1] * ex
        if abs(den) < 1e-12:
            continue
        t = ((ax - c[0]) * ey - (ay - c[1]) * ex) / den
        u = ((ax - c[0]) * d[1] - (ay - c[1]) * d[0]) / den
        if t > 0 and -1e-6 <= u <= 1 + 1e-6:
            best = max(best, t)
    return best


def hull_wrap(bm, verts, deform, dz=0.012, split_x=False, hang=None, nang=48, centre_xy=None):
    """push each vertex out to the convex outline of its horizontal slice (blended between slices, so no steps);
    hang: how fast (m per m) the outline may tuck in going down. centre_xy: one centre for every slice (else each
    slice's own)"""
    groups = {}
    for v in verts:
        side = (v.co.x > 0) if split_x else 0
        groups.setdefault((side, round(v.co.z / dz)), []).append(v)
    sides = {k[0] for k in groups}
    cents = {}
    for k, vs in groups.items():
        cents[k] = centre_xy or (sum(v.co.x for v in vs) / len(vs), sum(v.co.y for v in vs) / len(vs))
    R = {}
    for k, vs in groups.items():
        h = _hull2([(round(v.co.x, 5), round(v.co.y, 5)) for v in vs])
        if len(h) < 3:
            continue
        for a in range(nang):
            ang = 2 * math.pi * a / nang
            R[(k, a)] = _ray_hull(cents[k], (math.cos(ang), math.sin(ang)), h)
    if hang is not None:
        for side in sides:
            zs = sorted({k[1] for k in groups if k[0] == side}, reverse=True)
            for i in range(1, len(zs)):
                up, k = (side, zs[i - 1]), (side, zs[i])
                for a in range(nang):
                    if (up, a) in R and (k, a) in R:
                        R[(k, a)] = max(R[(k, a)], R[(up, a)] - hang * dz * (zs[i - 1] - zs[i]))

    def radius(side, kz, ang):
        f = ang / (2 * math.pi) * nang
        a0, a1 = int(f) % nang, (int(f) + 1) % nang
        u = f - int(f)
        key = (side, kz)
        if (key, a0) not in R or (key, a1) not in R:
            return None
        return R[(key, a0)] * (1 - u) + R[(key, a1)] * u

    for v in verts:
        side = (v.co.x > 0) if split_x else 0
        f = v.co.z / dz
        k0 = math.floor(f)
        w = f - k0
        c = cents.get((side, round(f)))
        if c is None:
            continue
        dx, dy = v.co.x - c[0], v.co.y - c[1]
        r = math.hypot(dx, dy)
        if r < 1e-6:
            continue
        ang = math.atan2(dy, dx) % (2 * math.pi)
        r0, r1 = radius(side, k0, ang), radius(side, k0 + 1, ang)
        if r0 is None and r1 is None:
            continue
        want = r1 if r0 is None else r0 if r1 is None else r0 * (1 - w) + r1 * w
        if want > r:
            v.co.x = c[0] + dx / r * want
            v.co.y = c[1] + dy / r * want


TORSO = ("spine_", "pelvis", "clavicle_", "neck_01")
HULL = {
    "jersey": {"take": lambda n: n.startswith(TORSO) or n == "Root", "opts": {"hang": 0.35, "centre_xy": "torso"}},
    "cleats": {"take": lambda n: True, "opts": {"split_x": True, "dz": 0.008}},
}


def make_piece(region):
    spec = PIECES[region]
    obj = body.copy()
    obj.data = body.data.copy()
    obj.name = f"player_{region}"
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    deform = bm.verts.layers.deform.active
    # coarse: faces any of whose corners belong to the piece's bones
    keepb = spec["bones"]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not any(keepb(dom_of(v, deform)) for v in f.verts)], context="FACES")
    # clean cuts
    for co, no, which in spec["cuts"]():
        faces = [f for f in bm.faces if which is None or any(which(dom_of(v, deform), v.co) for v in f.verts)]
        if not faces:
            continue
        geom = list({e for f in faces for e in f.edges}) + faces + list({v for f in faces for v in f.verts})
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_outer=True, clear_inner=False, dist=1e-5)
        del res
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    # drape: smooth away the body's detail (muscles, toes), then hold every point at least its offset off the skin
    # (pads, knee pads) — the cloth bridges the hollows and never cuts into the body
    inner = [v for v in bm.verts if not v.is_boundary]

    def hold_off():
        for v in bm.verts:
            loc, nor, _i, _d = SKIN_BVH.find_nearest(v.co)
            if loc is None:
                continue
            want = push(region, loc)
            off = (v.co - loc).dot(nor)
            if off < want:
                v.co = v.co + nor * (want - off)
    # the cloth's shape: around each horizontal slice it's the slice's convex outline (no pec cleavage, no ab or
    # spine grooves, no gaps between toes); a jersey also hangs from the pads (it can't tuck back in under the chest
    # faster than HANG) — fabric stretched over pads, not paint on muscles
    def shape():
        hold_off()
        if region == "jersey":
            pad_push(bm, bm.verts)
        if region in HULL:
            opts = dict(HULL[region]["opts"])
            if opts.get("centre_xy") == "torso":
                opts["centre_xy"] = (neck0.x, pcy)
            hull_wrap(bm, [v for v in bm.verts if HULL[region]["take"](dom_of(v, deform))], deform, **opts)
    shape()
    for _ in range(3 if SMOOTH[region] else 0):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        shape()
    # clean edges (collar, hem, sleeve ends): slide each edge point toward its edge neighbours
    for _ in range(12):
        moves = []
        for v in bm.verts:
            if v.is_boundary:
                nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
                if len(nb) == 2:
                    moves.append((v, v.co * 0.5 + (nb[0].co + nb[1].co) * 0.25))
        for v, c in moves:
            v.co = c
    if region == "cleats":  # a flat sole
        for v in bm.verts:
            v.co.z = max(v.co.z, 0.0)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.materials.clear()
    obj.data.materials.append(material(region))
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


_skin = bmesh.new()
_skin.from_mesh(body.data)
SKIN_BVH = BVHTree.FromBMesh(_skin)  # the body's surface (the cloth's floor)
pieces = [make_piece(r) for r in ("jersey", "pants", "socks", "cleats", "gloves")]
_skin.free()

# the body under the uniform goes — only what shows stays (head, neck, forearms): a face goes when every corner is
# well inside a piece (so the skin runs on a little under each edge)
def covered(n, co):
    if n.startswith(FINGERS):
        return True
    if n.startswith(("foot_", "ball_")):
        return True
    if n.startswith("calf_"):
        return True
    if n.startswith(("thigh_", "pelvis")) or n == "Root":
        return True
    if n.startswith(("spine_", "clavicle_")):
        return not near_neck(co) or (co - neck0).dot(COLLAR_N) < -0.06
    if n.startswith("upperarm_"):
        p, d = bone_plane(n, 0.4)
        return (co - p).dot(d) < 0
    return False


bm = bmesh.new()
bm.from_mesh(mesh)
deform = bm.verts.layers.deform.active
bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(covered(dom_of(v, deform), v.co) for v in f.verts)], context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(mesh)
bm.free()
mesh.materials.clear()
mesh.materials.append(material("skin"))

# ---------------------------------------------------------------------------------------------- the helmet
head_pts = [BM @ v.co for v in body.data.vertices if dominant(v) == "head"]
top = max(p.z for p in head_pts)
skull = [p for p in head_pts if p.z > top - 0.12]  # the skull (above the jaw): its width sizes the shell
xs, ys = [p.x for p in skull], [p.y for p in skull]
R = 0.5 * (max(xs) - min(xs)) + 0.045  # the shell stands ~4.5 cm off the sides of the head (padding inside)
centre = Vector(((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2 + 0.008, top + 0.03 - R))
front_pts = [p for p in head_pts if p.y < centre.y - 0.04]
chin_pt = min(front_pts, key=lambda p: p.z) if front_pts else centre + Vector((0, -R * 0.7, -R * 0.9))
SY = 1.14  # the shell is longer front to back

# the shell, carved from the reference outlines (side, front, top — like cutting foam from three directions), sized
# to the head: as wide as the skull plus padding, the back ~3.5 cm behind the skull, the top 3 cm over it
HM = load_masks("helmet_masks.json")
W = 2 * R
Lg = W / HM["top"]["aspect"]          # top view: across = width, down = length (back at the top of the image)
H = Lg / HM["side"]["aspect"]         # side view: across = length (back on the left), down = height
Hf = W / HM["front"]["aspect"]
ztop = top + 0.03
yback = max(ys) + 0.035
x0 = centre.x - W / 2
VOX = 0.0035
gx = np.arange(int(W / VOX) + 2) * VOX + x0 - VOX
gy = np.arange(int(Lg / VOX) + 2) * VOX + yback - Lg - VOX
gz = np.arange(int(max(H, Hf) / VOX) + 2) * VOX + ztop - max(H, Hf) - VOX
X, Y, Z = np.meshgrid(gx + VOX / 2, gy + VOX / 2, gz + VOX / 2, indexing="ij")
# each horizontal slice is an ellipse (a helmet is round, not the boxy shape three outlines alone carve): as wide as
# the front view, as long as the side view at that height; then trimmed to all three outlines
fr = HM["front"]["shell"]
sd = HM["side"]["shell"]
half_w = np.zeros(len(gz))
yr = np.zeros((len(gz), 2))
for k, z in enumerate(gz + VOX / 2):
    row = fr[min(fr.shape[0] - 1, max(0, int((ztop - z) / Hf * fr.shape[0])))] if 0 <= (ztop - z) / Hf < 1 else None
    if row is not None and row.any():
        xs_ = np.where(row)[0]
        half_w[k] = (xs_[-1] + 1 - xs_[0]) / fr.shape[1] * W / 2
    srow = sd[min(sd.shape[0] - 1, max(0, int((ztop - z) / H * sd.shape[0])))] if 0 <= (ztop - z) / H < 1 else None
    if srow is not None and srow.any():
        us = np.where(srow)[0]
        yr[k] = (yback - (us[-1] + 1) / sd.shape[1] * Lg, yback - us[0] / sd.shape[1] * Lg)
hw = half_w[None, None, :]
cy = ((yr[:, 0] + yr[:, 1]) / 2)[None, None, :]
hl = ((yr[:, 1] - yr[:, 0]) / 2)[None, None, :]
with np.errstate(divide="ignore", invalid="ignore"):
    ell = ((X - centre.x) / hw) ** 2 + ((Y - cy) / hl) ** 2 <= 1.0
occ = (ell
       & sample(HM["side"]["shell"], (yback - Y) / Lg, (ztop - Z) / H)
       & sample(HM["top"]["shell"], (X - x0) / W, (yback - Y) / Lg)
       & sample(HM["front"]["shell"], (X - x0) / W, (ztop - Z) / Hf))
shell = voxel_object(occ, (gx[0], gy[0], gz[0]), VOX, "player_helmet")
apply_mod(shell, "REMESH", mode="VOXEL", voxel_size=0.005)
apply_mod(shell, "SMOOTH", factor=0.9, iterations=12)
bm = bmesh.new()
bm.from_mesh(shell.data)
bm.normal_update()
# open the underside (the head comes in from below)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.45], context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
# a clean rim: the cut edge is a voxel staircase — slide each rim point toward its rim neighbours
for _ in range(25):
    moves = []
    for v in bm.verts:
        if v.is_boundary:
            nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nb) == 2:
                moves.append((v, v.co * 0.5 + (nb[0].co + nb[1].co) * 0.25))
    for v, c in moves:
        v.co = c
bm.to_mesh(shell.data)
bm.free()
shell.data.materials.append(material("helmet"))
shell.data.materials.append(material("helmet_inner"))   # the padding: dark, seen through the face and the vents
apply_mod(shell, "SOLIDIFY", thickness=0.007, offset=-1.0, material_offset=1, material_offset_rim=1)


def prism(poly, to3d, a0, a1, name):
    """a solid from a 2D outline, run along the view's axis from a0 to a1"""
    n = len(poly)
    verts = [to3d(u, v, a0) for u, v in poly] + [to3d(u, v, a1) for u, v in poly]
    faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    bm_ = bmesh.new()
    bm_.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm_, faces=bm_.faces[:])  # outward, whichever way the outline winds
    bm_.to_mesh(me)
    bm_.free()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


cutters = []
# the face opening: a rounded box from the brow down, between the jaw flaps, through the front half only
brow = ztop - 0.36 * H
FACE_BACK = yback - 0.6 * Lg   # how far back the opening reaches (the jaw flaps stay)
bpy.ops.mesh.primitive_cube_add(size=1, location=(centre.x, (FACE_BACK + yback - Lg - 0.1) / 2, brow - 0.5 * (H + 0.06)))
fc = bpy.context.active_object
fc.scale = (0.56 * W, FACE_BACK - (yback - Lg - 0.1), H + 0.06)
bpy.ops.object.transform_apply(scale=True)
apply_mod(fc, "BEVEL", width=0.035, segments=8)
cutters.append(fc)
# vents and ear holes from the side view (through both sides), vents from the top view (through the crown only)
for poly in HM["side"].get("vents", []):
    cutters.append(prism(poly, lambda u, v, a: (a, yback - u * Lg, ztop - v * H), centre.x - W, centre.x + W, "vent_s"))
for poly in HM["top"].get("vents", []):
    cutters.append(prism(poly, lambda u, v, a: (x0 + u * W, yback - v * Lg, a), ztop - 0.3 * H, ztop + 0.05, "vent_t"))
def cut(c, solver):
    bo = shell.modifiers.new("cut", "BOOLEAN")
    bo.operation = "DIFFERENCE"
    bo.solver = solver
    bo.object = c
    bpy.context.view_layer.objects.active = shell
    keep = shell.data.copy()
    before = len(shell.data.vertices)
    bpy.ops.object.modifier_apply(modifier=bo.name)
    if len(shell.data.vertices) < (0.5 if c is fc else 0.8) * before:  # the solver choked: put the shell back
        broken = shell.data
        shell.data = keep
        bpy.data.meshes.remove(broken)
        return False
    bpy.data.meshes.remove(keep)
    return True


for c in cutters:
    if not cut(c, "EXACT") and not cut(c, "FLOAT"):
        print(f"CUT skipped {c.name}")
for c in cutters:
    bpy.data.objects.remove(c, do_unlink=True)
for p in shell.data.polygons:
    p.use_smooth = True


def bar(points, radius, name):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 3
    sp = cu.splines.new("NURBS")
    sp.points.add(len(points) - 1)
    for i, p in enumerate(points):
        sp.points[i].co = (p.x, p.y, p.z, 1)
    sp.use_endpoint_u = True
    sp.order_u = 3
    ob = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(ob)
    return ob


# the face mask: bars wrapping the face from one jaw flap to the other (a half-ellipse in plan), a top bar under the
# brow and two uprights — sized off the carved shell
nose_y = min(p.y for p in head_pts)


def level(z):
    """the shell at height z: half its width, and its front edge (the jaw flap's front, low down)"""
    k = int(np.clip(np.searchsorted(gz, z) - 1, 0, len(gz) - 1))
    return half_w[k], yr[k][0]


def cage_bar(z, t_max=1.0, n=17):
    hw_, yf = level(z)
    ye = max(yf + 0.012, nose_y + 0.035)  # the ends bolt on just behind the flap's front edge (not out on the brim)
    yc = nose_y - 0.045                # the front of the cage, clear of the nose
    mw = max(0.03, hw_ * 0.92)
    pts = []
    for i in range(n):
        t = -t_max + 2 * t_max * i / (n - 1)
        a = t * math.pi / 2
        pts.append(Vector((centre.x + mw * math.sin(a), yc + (ye - yc) * (1 - math.cos(a)), z)))
    return pts


mask_parts = []
levels = [ztop - f * H for f in (0.40, 0.55, 0.70, 0.84)]
for k, z in enumerate(levels):
    mask_parts.append(bar(cage_bar(z), 0.0048, f"mask_h{k}"))
for t in (-0.22, 0.22, -0.6, 0.6):
    pts = []
    for z in levels:
        row = cage_bar(z, n=101)
        pts.append(row[int(round((t + 1) / 2 * 100))])
    mask_parts.append(bar(pts, 0.0044, "mask_v"))
bpy.ops.object.select_all(action="DESELECT")
for ob in mask_parts:
    ob.select_set(True)
bpy.context.view_layer.objects.active = mask_parts[0]
bpy.ops.object.convert(target="MESH")
bpy.ops.object.join()
mask = bpy.context.active_object
mask.name = "player_facemask"
mask.data.materials.clear()
mask.data.materials.append(material("facemask"))
for p in mask.data.polygons:
    p.use_smooth = True

# a chin cup on the chin
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.03, segments=24, ring_count=12, location=chin_pt + Vector((0, -0.012, -0.004)))
chin = bpy.context.active_object
chin.name = "player_chin"
chin.scale = (1.25, 0.75, 0.8)
bpy.ops.object.transform_apply(scale=True)
chin.data.materials.append(material("helmet"))

# the gear rides the head bone
for ob in (shell, mask, chin):
    mw = ob.matrix_world.copy()
    ob.parent = rig
    ob.parent_type = "BONE"
    ob.parent_bone = "head"
    ob.matrix_world = mw

dims = Vector((0, 0, max(v.co.z for v in body.data.vertices)))
print(f"BUILT {arg if arg in BUILDS else 'custom'}: body {len(body.data.vertices)} verts, " + ", ".join(f"{p.name} {len(p.data.vertices)}" for p in pieces) + f", helmet r {R:.3f} m, top {dims.z:.3f} m")

# game weight: 22 of these are drawn (twice, with shadows) every frame, so each piece is cut down to a vertex budget
# (user, 2026-12-15: "the 3d view studders like crazy"). PLAYER_HI=1 keeps the full detail.
LOD = {"player_body": 4500, "jersey": 3200, "pants": 1600, "socks": 500, "cleats": 900, "gloves": 1000,
       "player_helmet": 7000, "player_facemask": 1400, "player_chin": 120}
if os.environ.get("PLAYER_HI") != "1":
    for ob in [body, shell, mask, chin, *pieces]:
        key = next((k for k in LOD if ob.name == k or ob.name.endswith(k) or k in ob.name), None)
        n = len(ob.data.vertices)
        if not key or n <= LOD[key]:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        d = ob.modifiers.new("lod", "DECIMATE")
        d.decimate_type = "COLLAPSE"
        d.ratio = LOD[key] / n
        d.use_collapse_triangulate = True
        d.use_symmetry = True
        d.symmetry_axis = "X"
        # open edges (collar, sleeves, cuffs) and sharp creases (vents, the face opening) keep their verts
        kb = bmesh.new(); kb.from_mesh(ob.data)
        hold = {v.index for e in kb.edges if e.is_boundary or (key == "player_helmet" and len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.7) for v in e.verts}
        kb.free()
        vg = ob.vertex_groups.new(name="_lod")
        vg.add([i for i in range(n) if i not in hold], 1.0, "REPLACE")
        d.vertex_group = vg.name
        d.vertex_group_factor = 1.0
        bpy.ops.object.modifier_move_to_index(modifier=d.name, index=0)
        bpy.ops.object.modifier_apply(modifier=d.name)
        ob.vertex_groups.remove(ob.vertex_groups["_lod"])
        print(f"LOD {ob.name}: {n} -> {len(ob.data.vertices)}")

PREVIEW = args[2] if len(args) > 2 else None  # a PNG path: render a quick look (front / three-quarter) to check
if PREVIEW:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_WORKBENCH"
    scene.render.resolution_x, scene.render.resolution_y = 900, 900
    cols = {"skin": (0.45, 0.28, 0.2), "jersey": (0.9, 0.5, 0.05), "pants": (0.9, 0.9, 0.9), "socks": (0.9, 0.5, 0.05), "cleats": (0.02, 0.02, 0.02), "gloves": (0.95, 0.95, 0.95), "helmet": (0.25, 0.15, 0.02), "helmet_inner": (0.02, 0.02, 0.02), "facemask": (0.7, 0.7, 0.72)}
    for n, c in cols.items():
        m = bpy.data.materials.get(n)
        if m:
            m.use_nodes = True
            b = m.node_tree.nodes.get("Principled BSDF")
            if b:
                b.inputs["Base Color"].default_value = (*c, 1)
                b.inputs["Roughness"].default_value = 0.35 if n in ("helmet", "facemask") else 0.7
            m.diffuse_color = (*c, 1)
    world = bpy.data.worlds.new("w"); scene.world = world; world.color = (0.35, 0.4, 0.45)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); bpy.context.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35)); sun.data.energy = 3.5
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); bpy.context.collection.objects.link(cam); scene.camera = cam
    for tag, ang, dist, z, look in (("front", -20, 3.6, 1.15, 0.95), ("head", -35, 1.0, 1.75, 1.66), ("side", -90, 1.0, 1.72, 1.66)):
        a = math.radians(ang)
        cam.location = (dist * math.sin(a), -dist * math.cos(a), z)
        d = Vector((0, 0, look)) - cam.location
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = PREVIEW.replace(".png", f"_{tag}.png")
        bpy.ops.render.render(write_still=True)
    print("PREVIEW " + PREVIEW)

bpy.ops.object.select_all(action="DESELECT")
for ob in [body, rig, shell, mask, chin, *pieces]:
    ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_skins=True, export_animations=False, export_yup=True)
print("EXPORTED " + out)
