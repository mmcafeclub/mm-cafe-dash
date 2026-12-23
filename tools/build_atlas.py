#!/usr/bin/env python3
"""
MM Cafe Dash — sprite atlas builder.

Slices AI-generated chroma-green sprite sheets into normalized animation frames,
packs one atlas per character, and writes `src/atlas_manifest.js`.

Re-run any time new sheets are dropped into assets/raw/ (missing sheets are skipped
and the game falls back gracefully):

    python3 tools/build_atlas.py

Expected raw files (assets/raw/):
  {char}_walk_{s,se,e,ne,n}.jpg     3 frames: stride L, passing, stride R
  {char}_carry_{s,se,e,ne,n}.jpg    3 frames: same, holding tray (optional)
  {char}_actions_a.jpg              4 frames: order_write, bow, serve, cheer (optional)
  {char}_actions_b.jpg              4 frames: order_think, reach, wipe, worried (optional)
  {char}_idle_raw_*.jpg             1 frame: front idle (legacy Stage 1 art)
  {char}_carry_raw_*.jpg            1 frame: tray presenting pose (legacy Stage 1 art)
"""
import glob
import json
import os

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "assets", "raw")
OUT = os.path.join(ROOT, "assets", "atlas")
MANIFEST = os.path.join(ROOT, "src", "atlas_manifest.js")
PREVIEW = os.path.join(OUT, "_preview.png")

CELL_W, CELL_H = 208, 240
TARGET_H = 226
FOOT_Y = 236
COLS = 8
CHARACTERS = ["hanna", "iris", "wai"]
DIRS = ["s", "se", "e", "ne", "n"]

os.makedirs(OUT, exist_ok=True)


def sheet_specs(char):
    specs = []
    for d in DIRS:
        specs.append({"file": f"{char}_walk_{d}.jpg", "names": [f"walk_{d}"] * 3, "seq": f"walk_{d}", "n": 3, "scale": "max"})
    for d in DIRS:
        specs.append({"file": f"{char}_carry_{d}.jpg", "names": [f"carry_{d}"] * 3, "seq": f"carry_{d}", "n": 3, "scale": "max"})
    specs.append({"file": f"{char}_actions_a.jpg", "names": ["order_write", "bow", "serve", "cheer"], "n": 4, "scale": "frame:2"})
    specs.append({"file": f"{char}_actions_b.jpg", "names": ["order_think", "reach", "wipe", "worried"], "n": 4, "scale": "frame:0"})
    legacy_idle = sorted(glob.glob(os.path.join(RAW, f"{char}_idle_raw_*.jpg")))
    legacy_carry = sorted(glob.glob(os.path.join(RAW, f"{char}_carry_raw_*.jpg")))
    if legacy_idle:
        specs.append({"file": os.path.basename(legacy_idle[0]), "names": ["idle_front"], "n": 1, "scale": "max"})
    if legacy_carry:
        specs.append({"file": os.path.basename(legacy_carry[0]), "names": ["present"], "n": 1, "scale": "max"})
    return specs


def key_out_green(img):
    rgb = np.asarray(img.convert("RGB")).astype(np.int16)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mrb = np.maximum(r, b)
    greenness = g - mrb

    green = (g > 110) & (greenness > 36)
    labels, _ = ndimage.label(green)
    border = np.unique(np.concatenate([labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]]))
    border = border[border > 0]
    bg = np.isin(labels, border)
    bg |= (g > 150) & (greenness > 70)  # enclosed pockets (no character wears green)

    fg = ~bg
    # Drop tiny specks
    lab_fg, n_fg = ndimage.label(fg)
    if n_fg:
        sizes = ndimage.sum(fg, lab_fg, index=np.arange(1, n_fg + 1))
        small = np.isin(lab_fg, np.where(sizes < 120)[0] + 1)
        fg &= ~small

    alpha = np.where(fg, 255, 0).astype(np.float32)
    edge = fg & ndimage.binary_dilation(~fg, iterations=2)
    # Soft edge alpha + green spill suppression on boundary pixels
    soft = np.clip(1.0 - (greenness.astype(np.float32) - 14.0) / 60.0, 0.0, 1.0)
    alpha = np.where(edge, alpha * soft, alpha)
    g_fixed = np.where(edge & (greenness > 0), mrb, g)
    # Mild global despill for faint reflections
    g_fixed = np.where(fg & (greenness > 18), np.minimum(g_fixed, mrb + 18), g_fixed)

    out = np.dstack([r, g_fixed, b, alpha]).clip(0, 255).astype(np.uint8)
    return out, fg


def split_frames(fg, n):
    h, w = fg.shape
    lab, count = ndimage.label(fg)
    if count == 0:
        return []
    objs = ndimage.find_objects(lab)
    sizes = ndimage.sum(fg, lab, index=np.arange(1, count + 1))
    centers = ndimage.center_of_mass(fg, lab, index=np.arange(1, count + 1))

    colsum = fg.sum(axis=0)
    # Find split columns: minimum projection near k*w/n
    splits = [0]
    for k in range(1, n):
        c = int(k * w / n)
        win = int(w / (n * 3.2))
        lo, hi = max(1, c - win), min(w - 1, c + win)
        splits.append(lo + int(np.argmin(colsum[lo:hi])))
    splits.append(w)

    masks = [np.zeros_like(fg) for _ in range(n)]
    col_idx = np.arange(w)
    for i in range(count):
        if sizes[i] < 120:
            continue
        sl = objs[i]
        comp = lab == (i + 1)
        x0, x1 = sl[1].start, sl[1].stop
        spans = [k for k in range(n) if x0 < splits[k + 1] and x1 > splits[k]]
        if len(spans) > 1:
            # Component bridges frames (touching hair/limbs): cut it at the split columns
            for k in spans:
                colmask = (col_idx >= splits[k]) & (col_idx < splits[k + 1])
                masks[k] |= comp & colmask[None, :]
            continue
        cx = centers[i][1]
        idx = 0
        for k in range(n):
            if splits[k] <= cx < splits[k + 1]:
                idx = k
                break
        masks[idx] |= comp
    return masks


def frame_from_mask(rgba, mask):
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return None
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    crop = rgba[y0:y1, x0:x1].copy()
    crop[..., 3] = np.where(mask[y0:y1, x0:x1], crop[..., 3], 0)
    m = mask[y0:y1, x0:x1]
    top = m[: max(1, int(m.shape[0] * 0.38))]
    cols = np.where(top.any(axis=0))[0]
    head_cx = float(top.nonzero()[1].mean()) if cols.size else m.shape[1] / 2
    return {"img": crop, "h": y1 - y0, "w": x1 - x0, "head_cx": head_cx}


def place_in_cell(frame, scale):
    img = Image.fromarray(frame["img"], "RGBA")
    nw = max(1, int(round(frame["w"] * scale)))
    nh = max(1, int(round(frame["h"] * scale)))
    if nw > CELL_W - 4:
        s2 = (CELL_W - 4) / frame["w"]
        scale = min(scale, s2)
        nw = max(1, int(round(frame["w"] * scale)))
        nh = max(1, int(round(frame["h"] * scale)))
    img = img.resize((nw, nh), Image.Resampling.LANCZOS)
    cell = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    head_x = frame["head_cx"] * scale
    px = int(round(CELL_W / 2 - head_x))
    px = max(0, min(CELL_W - nw, px))
    py = FOOT_Y - nh
    if py < 0:
        py = 0
    cell.paste(img, (px, py), img)
    return cell


def build_character(char):
    frames = []  # list of (name, cell_image)
    anims = {}
    missing = []
    for spec in sheet_specs(char):
        path = os.path.join(RAW, spec["file"])
        if not os.path.exists(path):
            missing.append(spec["file"])
            continue
        rgba, fg = key_out_green(Image.open(path))
        masks = split_frames(fg, spec["n"]) if spec["n"] > 1 else [fg]
        parsed = [frame_from_mask(rgba, m) for m in masks]
        if any(p is None for p in parsed) or len(parsed) != spec["n"]:
            print(f"  ! {spec['file']}: could not split into {spec['n']} frames, skipping")
            missing.append(spec["file"])
            continue
        if spec["scale"] == "max":
            ref_h = max(p["h"] for p in parsed)
        else:
            ref_h = parsed[int(spec["scale"].split(":")[1])]["h"]
        scale = TARGET_H / ref_h
        for name, p in zip(spec["names"], parsed):
            idx = len(frames)
            frames.append((name, place_in_cell(p, scale)))
            anims.setdefault(name, []).append(idx)
        print(f"  + {spec['file']}: {spec['n']} frames (scale {scale:.3f})")

    rows = (len(frames) + COLS - 1) // COLS
    atlas = Image.new("RGBA", (COLS * CELL_W, rows * CELL_H), (0, 0, 0, 0))
    for i, (_, cell) in enumerate(frames):
        atlas.paste(cell, ((i % COLS) * CELL_W, (i // COLS) * CELL_H))
    png_path = os.path.join(OUT, f"{char}.png")
    webp_path = os.path.join(OUT, f"{char}.webp")
    atlas.save(png_path, "PNG", optimize=True)
    atlas.save(webp_path, "WEBP", quality=86, method=6)
    print(f"  => {png_path} ({os.path.getsize(png_path)//1024} KB), webp {os.path.getsize(webp_path)//1024} KB")
    return {
        "image": f"assets/atlas/{char}.webp",
        "imagePng": f"assets/atlas/{char}.png",
        "cols": COLS,
        "count": len(frames),
        "anims": anims,
        "missing": missing,
    }, atlas


def main():
    manifest = {"cell": {"w": CELL_W, "h": CELL_H, "footX": CELL_W // 2, "footY": FOOT_Y}, "characters": {}}
    previews = []
    for char in CHARACTERS:
        print(f"[{char}]")
        info, atlas = build_character(char)
        manifest["characters"][char] = info
        previews.append(atlas)

    with open(MANIFEST, "w", encoding="utf-8") as f:
        f.write("// AUTO-GENERATED by tools/build_atlas.py — do not edit by hand.\n")
        f.write("export const ATLAS_MANIFEST = ")
        f.write(json.dumps(manifest, indent=2))
        f.write(";\n")
    print(f"Manifest written: {MANIFEST}")

    # Preview on checkerboard
    pw = max(a.width for a in previews)
    ph = sum(a.height for a in previews) + 10 * len(previews)
    sheet = Image.new("RGBA", (pw, ph), (236, 236, 232, 255))
    y = 0
    for a in previews:
        sheet.alpha_composite(a, (0, y))
        y += a.height + 10
    sheet.convert("RGB").resize((pw // 2, ph // 2), Image.Resampling.LANCZOS).save(PREVIEW)
    print(f"Preview: {PREVIEW}")


if __name__ == "__main__":
    main()
