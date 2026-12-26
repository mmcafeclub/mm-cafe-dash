#!/usr/bin/env python3
"""
Pack 3-frame additive Cheki sprite strips for Hanna, Iris, and Wai using pure Pillow.
- BFS border flood-fill chroma-keying (#00FF00) + interior bright-green pocket removal
- Soft edge alpha feathering & green-channel despill (zero green halos on dark or light backdrops)
- Splits horizontally into 3 frames at column-valley minima near w/3 and 2w/3
- Scales uniformly to TARGET_H=224 into 208x240 cells (footX=104, footY=236) matching ATLAS_MANIFEST.cell
- Exports public/assets/atlas/{char}_cheki.{webp,png} (624x240, 3 cols x 1 row)
"""
from collections import deque
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "assets", "atlas")
CELL_W, CELL_H = 208, 240
TARGET_H = 224
FOOT_Y = 236
COLS = 3

RAW_PATHS = {
    "hanna": "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/051d3e2f-0070-44c5-b3a6-bb36e8d21cd7/hanna_cheki_raw_1798309637180.jpg",
    "iris": "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/051d3e2f-0070-44c5-b3a6-bb36e8d21cd7/iris_cheki_raw_1798309631952.jpg",
    "wai": "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/051d3e2f-0070-44c5-b3a6-bb36e8d21cd7/wai_cheki_raw_1798309632402.jpg",
}
PREVIEW_PATH = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/051d3e2f-0070-44c5-b3a6-bb36e8d21cd7/scratch/cheki_sheets_preview.png"


def key_out_green(img: Image.Image) -> tuple[list[list[int]], list[tuple[int, int, int, int]], int, int]:
    rgb_img = img.convert("RGB")
    w, h = rgb_img.size
    px = list(rgb_img.getdata())

    def is_green(i: int) -> bool:
        r, g, b = px[i]
        m = r if r >= b else b
        return g > 110 and (g - m) > 34

    def is_bright_pocket(i: int) -> bool:
        r, g, b = px[i]
        m = r if r >= b else b
        return g > 145 and (g - m) > 62

    bg = bytearray(w * h)
    q: deque[int] = deque()

    # Seed BFS from image border
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not bg[idx] and is_green(idx):
                bg[idx] = 1
                q.append(idx)
    for y in range(1, h - 1):
        for x in (0, w - 1):
            idx = y * w + x
            if not bg[idx] and is_green(idx):
                bg[idx] = 1
                q.append(idx)

    while q:
        idx = q.popleft()
        x = idx % w
        y = idx // w
        if x > 0:
            n = idx - 1
            if not bg[n] and is_green(n):
                bg[n] = 1
                q.append(n)
        if x + 1 < w:
            n = idx + 1
            if not bg[n] and is_green(n):
                bg[n] = 1
                q.append(n)
        if y > 0:
            n = idx - w
            if not bg[n] and is_green(n):
                bg[n] = 1
                q.append(n)
        if y + 1 < h:
            n = idx + w
            if not bg[n] and is_green(n):
                bg[n] = 1
                q.append(n)

    # Interior enclosed pure-chroma green pockets (e.g., between arms/hair/legs/heart-hands)
    for i in range(w * h):
        if not bg[i] and is_bright_pocket(i):
            bg[i] = 1

    # Foreground mask & tiny-speck removal
    fg = bytearray(0 if bg[i] else 1 for i in range(w * h))
    visited = bytearray(w * h)
    for i in range(w * h):
        if fg[i] and not visited[i]:
            comp = [i]
            visited[i] = 1
            head = 0
            while head < len(comp):
                cur = comp[head]
                head += 1
                cx = cur % w
                cy = cur // w
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        n = ny * w + nx
                        if fg[n] and not visited[n]:
                            visited[n] = 1
                            comp.append(n)
            if len(comp) < 120:
                for c_idx in comp:
                    fg[c_idx] = 0

    # Distance-like 2-ring edge detection for soft alpha feather & despill
    def has_bg_neighbor(x: int, y: int, radius: int) -> bool:
        y0 = max(0, y - radius)
        y1 = min(h - 1, y + radius)
        x0 = max(0, x - radius)
        x1 = min(w - 1, x + radius)
        for ny in range(y0, y1 + 1):
            row = ny * w
            for nx in range(x0, x1 + 1):
                if not fg[row + nx]:
                    return True
        return False

    rgba = [(0, 0, 0, 0)] * (w * h)
    for y in range(h):
        row = y * w
        for x in range(w):
            i = row + x
            if not fg[i]:
                continue
            r, g, b = px[i]
            m = r if r >= b else b
            greenness = g - m
            a = 255
            g_out = g
            if greenness > 0 and has_bg_neighbor(x, y, 2):
                # Kill green halo on boundary pixels
                if has_bg_neighbor(x, y, 1):
                    soft = max(0.0, min(1.0, 1.0 - (greenness - 8.0) / 48.0))
                    a = int(round(255 * soft))
                else:
                    if greenness > 20:
                        soft = max(0.0, min(1.0, 1.0 - (greenness - 20.0) / 55.0))
                        a = int(round(255 * soft))
                g_out = min(g_out, m)
            elif greenness > 14:
                g_out = min(g_out, m + 14)
            rgba[i] = (r, g_out, b, a)

    # Convert fg to rows for column splitting
    col_sums = [0] * w
    for y in range(h):
        row = y * w
        for x in range(w):
            if fg[row + x]:
                col_sums[x] += 1

    return [col_sums], rgba, w, h


def crop_and_place(
    rgba: list[tuple[int, int, int, int]],
    w: int,
    h: int,
    x_start: int,
    x_end: int,
    scale: float | None = None,
) -> tuple[Image.Image, int, int, float]:
    min_x, max_x = x_end, x_start
    min_y, max_y = h, 0
    for y in range(h):
        row = y * w
        for x in range(x_start, x_end):
            if rgba[row + x][3] > 20:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y

    if min_x >= max_x or min_y >= max_y:
        raise RuntimeError(f"Empty frame in x=[{x_start}, {x_end})")

    cw = max_x - min_x + 1
    ch = max_y - min_y + 1
    crop = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    crop_px = []
    for y in range(min_y, max_y + 1):
        row = y * w
        crop_px.extend(rgba[row + min_x : row + max_x + 1])
    crop.putdata(crop_px)

    # Compute head horizontal center from top 38% of alpha pixels for rock-steady framing
    top_h = max(1, int(ch * 0.38))
    xs_sum = 0
    xs_cnt = 0
    for y in range(top_h):
        row = (min_y + y) * w
        for x in range(cw):
            if rgba[row + min_x + x][3] > 20:
                xs_sum += x
                xs_cnt += 1
    head_cx = (xs_sum / xs_cnt) if xs_cnt else cw / 2.0

    if scale is None:
        return crop, cw, ch, head_cx

    s = scale
    nw = max(1, int(round(cw * s)))
    nh = max(1, int(round(ch * s)))
    if nw > CELL_W - 6:
        s = (CELL_W - 6) / cw
        nw = max(1, int(round(cw * s)))
        nh = max(1, int(round(ch * s)))
    if nh > FOOT_Y - 2:
        s = (FOOT_Y - 2) / ch
        nw = max(1, int(round(cw * s)))
        nh = max(1, int(round(ch * s)))

    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    cell = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    px_off = int(round(CELL_W / 2.0 - head_cx * s))
    px_off = max(0, min(CELL_W - nw, px_off))
    py_off = max(0, FOOT_Y - nh)
    cell.paste(resized, (px_off, py_off), resized)
    return cell, nw, nh, head_cx


def build_sheet(char: str, raw_path: str) -> Image.Image:
    if not os.path.exists(raw_path):
        raise FileNotFoundError(raw_path)
    img = Image.open(raw_path)
    [col_sums], rgba, w, h = key_out_green(img)

    # Split at foreground-column minima near w/3 and 2w/3
    splits = [0]
    for k in (1, 2):
        center = int(round(k * w / 3))
        win = int(w / 9)
        lo = max(1, center - win)
        hi = min(w - 1, center + win)
        best_x = min(range(lo, hi), key=lambda x: col_sums[x])
        splits.append(best_x)
    splits.append(w)
    print(f"[{char}] size={w}x{h} splits={splits} valley_fg={[col_sums[s] for s in splits[1:-1]]}")

    raw_frames = [crop_and_place(rgba, w, h, splits[i], splits[i + 1], None) for i in range(3)]
    ref_h = max(f[2] for f in raw_frames)
    scale = TARGET_H / ref_h

    strip = Image.new("RGBA", (CELL_W * COLS, CELL_H), (0, 0, 0, 0))
    for i in range(3):
        cell, nw, nh, _ = crop_and_place(rgba, w, h, splits[i], splits[i + 1], scale)
        strip.paste(cell, (i * CELL_W, 0))
        print(f"  frame {i}: placed {nw}x{nh} inside {CELL_W}x{CELL_H} (footY={FOOT_Y})")

    os.makedirs(OUT_DIR, exist_ok=True)
    webp_path = os.path.join(OUT_DIR, f"{char}_cheki.webp")
    png_path = os.path.join(OUT_DIR, f"{char}_cheki.png")
    strip.save(webp_path, "WEBP", quality=88, method=6)
    strip.save(png_path, "PNG", optimize=True)
    print(
        f"  => {char}_cheki.webp ({os.path.getsize(webp_path)//1024} KB), "
        f"{char}_cheki.png ({os.path.getsize(png_path)//1024} KB)"
    )
    return strip


def main() -> int:
    strips = []
    for char, path in RAW_PATHS.items():
        strips.append((char, build_sheet(char, path)))

    # Split dark/cream inspection preview inside scratch/ (never in public/)
    os.makedirs(os.path.dirname(PREVIEW_PATH), exist_ok=True)
    pw = CELL_W * COLS
    ph = CELL_H * len(strips) * 2 + 24
    prev = Image.new("RGBA", (pw, ph), (28, 22, 26, 255))
    y = 0
    for _, st in strips:
        # Dark row
        prev.alpha_composite(st, (0, y))
        y += CELL_H
        # Cream row
        cream = Image.new("RGBA", (pw, CELL_H), (246, 240, 230, 255))
        cream.alpha_composite(st, (0, 0))
        prev.paste(cream, (0, y))
        y += CELL_H + 8
    prev.convert("RGB").save(PREVIEW_PATH, "PNG")
    print(f"Preview saved: {PREVIEW_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
