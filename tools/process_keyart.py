#!/usr/bin/env python3
"""
Process arcade Hero Key Art illustrations for Hanna, Iris, and Wai.
- Removes chroma-green (#00FF00) background with clean border flood-fill + enclosed pocket cleanup
- Soft edge alpha feathering + green spill neutralization (zero green halo on dark or light backgrounds)
- Exports:
    assets/keyart/{char}_hero.webp  (crisp transparent cutout, max height 680px)
    assets/keyart/{char}_hero.png
    assets/keyart/{char}_bust.webp  (240x240 tight face+uniform hero crop for roster cards & HUD)
    assets/keyart/{char}_bust.png
    assets/keyart/_preview.png      (inspection sheet on split light/dark backdrop)
"""
import glob
import os
import shutil

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/e8dbb72a-aa89-48b8-a692-480b8b919df5"
RAW_DIR = os.path.join(ROOT, "assets", "raw")
OUT_DIR = os.path.join(ROOT, "assets", "keyart")
os.makedirs(RAW_DIR, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)

# Crop windows (fractional x0, y0, x1, y1 on the trimmed hero cutout) tuned per character
BUST_CROPS = {
    "hanna": (0.22, 0.00, 0.78, 0.56),
    "iris": (0.19, 0.01, 0.78, 0.56),
    "wai": (0.33, 0.00, 0.85, 0.50),
}


def key_out_green(img: Image.Image) -> Image.Image:
    rgb = np.asarray(img.convert("RGB")).astype(np.int16)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mrb = np.maximum(r, b)
    greenness = g - mrb

    # Connected green background from image border
    green = (g > 110) & (greenness > 36)
    labels, _ = ndimage.label(green)
    border = np.unique(np.concatenate([labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]]))
    border = border[border > 0]
    bg = np.isin(labels, border)
    # Also remove enclosed bright chroma-green gaps (between arms/hair/ribbon)
    bg |= (g > 145) & (greenness > 62)

    fg = ~bg
    # Remove tiny stray noise islands
    lab_fg, n_fg = ndimage.label(fg)
    if n_fg:
        sizes = ndimage.sum(fg, lab_fg, index=np.arange(1, n_fg + 1))
        small = np.isin(lab_fg, np.where(sizes < 180)[0] + 1)
        fg &= ~small

    alpha = np.where(fg, 255.0, 0.0).astype(np.float32)
    edge1 = fg & ndimage.binary_dilation(~fg, iterations=1)
    edge2 = fg & ndimage.binary_dilation(~fg, iterations=3)

    # Smooth edge feather + despill so cutout looks crisp on both dark & light panels
    soft = np.clip(1.0 - (greenness.astype(np.float32) - 8.0) / 48.0, 0.0, 1.0)
    alpha = np.where(edge1, alpha * soft, alpha)
    alpha = np.where(edge2 & ~edge1 & (greenness > 24), alpha * np.clip(1.0 - (greenness - 24.0) / 55.0, 0.0, 1.0), alpha)

    # Clamp green channel down on edge pixels to kill any green rim
    g_fixed = np.where(edge2 & (greenness > 0), mrb, g)
    g_fixed = np.where(fg & (greenness > 14), np.minimum(g_fixed, mrb + 14), g_fixed)

    rgba = np.dstack([r, g_fixed, b, alpha]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def trim_rgba(img: Image.Image) -> Image.Image:
    alpha = np.asarray(img.getchannel("A"))
    ys, xs = np.where(alpha > 20)
    if ys.size == 0:
        return img
    # Keep bottom flush to image bottom if character touches bottom edge
    y0 = max(0, int(ys.min()) - 2)
    y1 = min(img.height, int(ys.max()) + 1)
    x0 = max(0, int(xs.min()) - 2)
    x1 = min(img.width, int(xs.max()) + 3)
    return img.crop((x0, y0, x1, y1))


def main():
    heroes = []
    busts = []

    for char in ["hanna", "iris", "wai"]:
        matches = sorted(glob.glob(os.path.join(ARTIFACT_DIR, f"{char}_keyart_raw_*.jpg")))
        if not matches:
            raise FileNotFoundError(f"Missing raw keyart for {char}")
        src = matches[-1]
        raw_dest = os.path.join(RAW_DIR, f"{char}_keyart.jpg")
        shutil.copy2(src, raw_dest)

        cut = trim_rgba(key_out_green(Image.open(raw_dest)))
        # Resize hero cutout to crisp 680px height
        scale = 680.0 / cut.height
        hero = cut.resize((int(round(cut.width * scale)), 680), Image.Resampling.LANCZOS)

        hero_webp = os.path.join(OUT_DIR, f"{char}_hero.webp")
        hero_png = os.path.join(OUT_DIR, f"{char}_hero.png")
        hero.save(hero_webp, "WEBP", quality=86, method=6)
        hero.save(hero_png, "PNG", optimize=True)

        # Bust avatar (240x240)
        fx0, fy0, fx1, fy1 = BUST_CROPS[char]
        bx0 = int(round(cut.width * fx0))
        by0 = int(round(cut.height * fy0))
        bx1 = int(round(cut.width * fx1))
        by1 = int(round(cut.height * fy1))
        crop = cut.crop((bx0, by0, bx1, by1))
        # Fit square preserving aspect ratio
        s = min(240.0 / crop.width, 240.0 / crop.height)
        nw, nh = int(round(crop.width * s)), int(round(crop.height * s))
        resized_bust = crop.resize((nw, nh), Image.Resampling.LANCZOS)
        bust = Image.new("RGBA", (240, 240), (0, 0, 0, 0))
        bust.paste(resized_bust, ((240 - nw) // 2, 240 - nh), resized_bust)

        bust_webp = os.path.join(OUT_DIR, f"{char}_bust.webp")
        bust_png = os.path.join(OUT_DIR, f"{char}_bust.png")
        bust.save(bust_webp, "WEBP", quality=86, method=6)
        bust.save(bust_png, "PNG", optimize=True)

        print(
            f"[{char}] hero={hero.size} ({os.path.getsize(hero_webp)//1024}KB webp), "
            f"bust={bust.size} ({os.path.getsize(bust_webp)//1024}KB webp)"
        )
        heroes.append(hero)
        busts.append(bust)

    # Preview image on split dark/cream backdrop to catch any edge halo
    pw, ph = 1200, 620
    prev = Image.new("RGBA", (pw, ph), (28, 31, 40, 255))
    # Bottom strip light cream
    light = Image.new("RGBA", (pw, 240), (246, 244, 238, 255))
    prev.paste(light, (0, ph - 240))
    for i, (h_im, b_im) in enumerate(zip(heroes, busts)):
        hs = 360.0 / h_im.height
        hr = h_im.resize((int(h_im.width * hs), 360), Image.Resampling.LANCZOS)
        cx = 200 + i * 400
        prev.alpha_composite(hr, (cx - hr.width // 2, 14))
        br = b_im.resize((190, 190), Image.Resampling.LANCZOS)
        prev.alpha_composite(br, (cx - br.width // 2, 405))
    preview_path = os.path.join(OUT_DIR, "_preview.png")
    prev.convert("RGB").save(preview_path, "PNG")
    print(f"Preview saved: {preview_path}")


if __name__ == "__main__":
    main()
