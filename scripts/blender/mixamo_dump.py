# scripts/blender/mixamo_dump.py — DEV ONLY. Reads Mixamo FBX files (Y Bot, "Without Skin") and writes each one's
# joint positions per frame as JSON, for scripts/motion-lab/mixamo.cjs to turn into Football Sim clips.
#
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python scripts/blender/mixamo_dump.py -- IN_DIR OUT_JSON
#
# Output: { files: [{ name, fps, frames: [ { <joint>: [x, y, z] metres, Blender world, z up } ] }] }
# Joints: the 17 COCO points the sim uses (as Mixamo bones) + toes and head top, used to find foot contacts and
# the head. Nothing leaves this PC.
import bpy, sys, os, json

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(argv) < 2:
    raise SystemExit("usage: blender -b --python mixamo_dump.py -- IN_DIR OUT_JSON")
IN_DIR, OUT = argv[0], argv[1]

# name in the output -> (Mixamo bone, "head" | "tail")
BONES = {
    "hips": ("Hips", "head"), "spine": ("Spine1", "head"), "neck": ("Neck", "head"),
    "head": ("Head", "head"), "headTop": ("HeadTop_End", "head"),
    "lsho": ("LeftArm", "head"), "rsho": ("RightArm", "head"),
    "lelb": ("LeftForeArm", "head"), "relb": ("RightForeArm", "head"),
    "lwri": ("LeftHand", "head"), "rwri": ("RightHand", "head"),
    "lhip": ("LeftUpLeg", "head"), "rhip": ("RightUpLeg", "head"),
    "lknee": ("LeftLeg", "head"), "rknee": ("RightLeg", "head"),
    "lank": ("LeftFoot", "head"), "rank": ("RightFoot", "head"),
    "ltoe": ("LeftToeBase", "head"), "rtoe": ("RightToeBase", "head"),
    "ltoeEnd": ("LeftToe_End", "head"), "rtoeEnd": ("RightToe_End", "head"),
}

def find_bone(arm, short):
    for b in arm.pose.bones:
        n = b.name.split(":")[-1]
        if n == short:
            return b
    return None

out = {"files": []}
for fn in sorted(os.listdir(IN_DIR)):
    if not fn.lower().endswith(".fbx"):
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(IN_DIR, fn), automatic_bone_orientation=False)
    arm = next((o for o in bpy.context.scene.objects if o.type == "ARMATURE"), None)
    if arm is None or arm.animation_data is None or arm.animation_data.action is None:
        print("SKIP (no armature/action):", fn)
        continue
    scene = bpy.context.scene
    fps = scene.render.fps / scene.render.fps_base
    f0, f1 = [int(round(v)) for v in arm.animation_data.action.frame_range]
    bones = {k: find_bone(arm, v[0]) for k, v in BONES.items()}
    missing = [k for k, b in bones.items() if b is None]
    frames = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        mw = arm.matrix_world
        fr = {}
        for k, b in bones.items():
            if b is None:
                continue
            p = mw @ (b.head if BONES[k][1] == "head" else b.tail)
            fr[k] = [round(p.x, 4), round(p.y, 4), round(p.z, 4)]
        frames.append(fr)
    out["files"].append({"name": os.path.splitext(fn)[0], "fps": fps, "frames": frames, "missing": missing})
    print("OK", fn, len(frames), "frames @", fps, "missing:", missing)

with open(OUT, "w") as fh:
    json.dump(out, fh)
print("wrote", OUT, len(out["files"]), "files")
