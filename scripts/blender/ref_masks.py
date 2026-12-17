# scripts/blender/ref_masks.py — turns a reference sheet (several straight-on views of one piece of gear side by side on
# a white background) into small outline masks the Blender build carves from.
#   python -I scripts/blender/ref_masks.py SHEET.png OUT.json VIEW1,VIEW2,... [DEBUG.png]
# For each view: "shell" = the solid outline (holes filled, thin dark bars like a face mask stripped off), "dark" = dark
# openings inside the shell (vents, ear holes, the face opening), each as rows of 0/1 at RES px on the long side, plus
# the bbox of the shell inside the view. A view named with a trailing ! keeps its whole outline as the shell.
# And (so views of one object can be scaled to each other).
import json
import sys

import numpy as np
from PIL import Image

BG = 232      # brighter than this and connected to the border = background
DARK = 95     # darker than this = a bar or a hole
RES = 128


def shift_or(m, r):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy > r * r:
                continue
            out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def erode(m, r):
    return ~shift_or(~m, r)


def dilate(m, r):
    return shift_or(m, r)


def flood_border(free):
    """pixels of `free` connected to the image border"""
    seen = np.zeros_like(free)
    seen[0, :] = free[0, :]
    seen[-1, :] = free[-1, :]
    seen[:, 0] = free[:, 0]
    seen[:, -1] = free[:, -1]
    while True:
        grow = seen.copy()
        grow[1:] |= seen[:-1]
        grow[:-1] |= seen[1:]
        grow[:, 1:] |= seen[:, :-1]
        grow[:, :-1] |= seen[:, 1:]
        grow &= free
        if (grow == seen).all():
            return seen
        seen = grow


def views(gray):
    cols = (gray < BG).any(0)
    runs, s = [], None
    for x, c in enumerate(cols):
        if c and s is None:
            s = x
        if not c and s is not None:
            if x - s > 40:
                runs.append((s, x))
            s = None
    if s is not None:
        runs.append((s, len(cols)))
    return runs


def main():
    sheet, out, names = sys.argv[1], sys.argv[2], sys.argv[3].split(",")
    debug = sys.argv[4] if len(sys.argv) > 4 else None
    gray = np.asarray(Image.open(sheet).convert("L")).astype(np.int32)
    runs = views(gray)
    if len(runs) != len(names):
        raise SystemExit(f"found {len(runs)} views, expected {len(names)}")
    res, dbg = {}, []
    for name, (a, b) in zip(names, runs):
        whole = name.endswith("!")
        name = name.rstrip("!")
        g = gray[:, max(0, a - 6):b + 6]
        g = np.pad(g, 6, constant_values=255)
        # downsample first (keeps it fast): RES*3 on the long side
        h, w = g.shape
        k = max(1, int(max(h, w) / (RES * 3)))
        g = g[: h - h % k, : w - w % k].reshape(h // k, k, w // k, k).mean((1, 3))
        solid = ~flood_border(g >= BG)                   # the whole object, holes filled
        bars = g < DARK
        # the shell: the light part of the object (dark bars and holes out), its biggest piece; then filled row by row
        # (a helmet / pad outline is solid across each row) — the face mask, chin bars and anything seen through them go
        r = 2
        light = dilate(erode(solid & ~bars, r), r)
        shell0 = biggest(light)
        shell = row_fill(shell0)
        if whole:  # outline only (the face mask stays in it): views whose shell hides behind bars, e.g. a helmet's front
            shell = row_fill(biggest(dilate(erode(solid, 4), 4)))
        # dark openings in the shell: holes fully enclosed by its light part (vents, ear holes) — the face opening and
        # the cage aren't enclosed, so they stay out
        holes = ~flood_border(~shell0) & ~shell0
        dark = keep_big(holes & bars, 0.0006 * shell.sum() + 6)   # real openings, not specks (rivets, seams)
        ys, xs = np.where(shell)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        sh = shell[y0:y1, x0:x1]
        dk = dark[y0:y1, x0:x1]
        s = RES / max(sh.shape)
        size = (max(1, round(sh.shape[1] * s)), max(1, round(sh.shape[0] * s)))
        shs = np.asarray(Image.fromarray((sh * 255).astype(np.uint8)).resize(size, Image.BILINEAR)) > 127
        dks = np.asarray(Image.fromarray((dk * 255).astype(np.uint8)).resize(size, Image.BILINEAR)) > 127
        # each opening as a smooth outline (convex hull of its pixels, 0..1 across / down the shell's box)
        vents = []
        left = dk.copy()
        while left.any():
            b = biggest(left)
            left &= ~b
            yy, xx = np.where(b)
            pts = {(x + dx, y + dy) for x, y in zip(xx.tolist(), yy.tolist()) for dx in (0, 1) for dy in (0, 1)}
            hull = hull2(sorted(pts))
            vents.append([[round(x / dk.shape[1], 4), round(y / dk.shape[0], 4)] for x, y in hull])
        res[name] = {
            "vents": vents,
            "w": int(size[0]), "h": int(size[1]), "aspect": sh.shape[1] / sh.shape[0],
            "shell": ["".join("1" if v else "0" for v in row) for row in shs],
            "dark": ["".join("1" if v else "0" for v in row) for row in dks],
        }
        dbg.append(np.where(dks, 60, np.where(shs, 200, 255)).astype(np.uint8))
    json.dump(res, open(out, "w"))
    if debug:
        hh = max(d.shape[0] for d in dbg)
        Image.fromarray(np.hstack([np.pad(d, ((0, hh - d.shape[0]), (4, 4)), constant_values=255) for d in dbg])).resize(
            (sum(d.shape[1] + 8 for d in dbg) * 3, hh * 3), Image.NEAREST).save(debug)
    print("MASKS " + ", ".join(f"{n} {v['w']}x{v['h']}" for n, v in res.items()))


def hull2(pts):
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


def keep_big(m, min_px):
    out = np.zeros_like(m)
    left = m.copy()
    while left.any():
        b = biggest(left)
        if b.sum() < min_px:
            break
        out |= b
        left &= ~b
    return out


def row_fill(m):
    out = np.zeros_like(m)
    for y in range(m.shape[0]):
        xs = np.where(m[y])[0]
        if len(xs):
            out[y, xs[0]:xs[-1] + 1] = True
    return out


def biggest(m):
    lab = np.zeros(m.shape, np.int32)
    best, bn, n = 0, 0, 0
    ys, xs = np.where(m)
    for y, x in zip(ys, xs):
        if lab[y, x]:
            continue
        n += 1
        stack, cnt = [(y, x)], 0
        lab[y, x] = n
        while stack:
            cy, cx = stack.pop()
            cnt += 1
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < m.shape[0] and 0 <= nx < m.shape[1] and m[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = n
                    stack.append((ny, nx))
        if cnt > best:
            best, bn = cnt, n
    return lab == bn


if __name__ == "__main__":
    main()
