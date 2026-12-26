#!/usr/bin/env python3
"""
Deterministic pixel-art asset synthesizer for NeuraMates Pixel Workshop.

Generates:
1. public/neuramates/actions/avatar-01-actions.webp .. avatar-12-actions.webp
   (1024x128 RGBA WebP, 8 frames of 128x128:
    0=work1, 1=work2, 2=walk1, 3=walk2, 4=handoff1, 5=handoff2, 6=celebrate, 7=blocked)
2. public/neuramates/furniture/*.webp
   (true 1x shaded pixel-art office furniture sprites upscaled 2x NEAREST)
3. Verification contact sheet written to the optional --preview path.
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Tuple

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
AVATARS_DIR = ROOT / "public" / "neuramates" / "avatars"
ACTIONS_DIR = ROOT / "public" / "neuramates" / "actions"
FURNITURE_DIR = ROOT / "public" / "neuramates" / "furniture"

FRAME = 128
FOOT_Y = 122
STANDING_H = 102

RGBA = Tuple[int, int, int, int]


def clamp(v: float, lo: int = 0, hi: int = 255) -> int:
    return max(lo, min(hi, int(round(v))))


def shade(c: RGBA, factor: float) -> RGBA:
    return (clamp(c[0] * factor), clamp(c[1] * factor), clamp(c[2] * factor), 255)


def mix(a: RGBA, b: RGBA, t: float) -> RGBA:
    return (
        clamp(a[0] + (b[0] - a[0]) * t),
        clamp(a[1] + (b[1] - a[1]) * t),
        clamp(a[2] + (b[2] - a[2]) * t),
        255,
    )


def sample_character_palette(arr: np.ndarray) -> dict[str, RGBA]:
    """Sample outline, skin, and sleeve colors directly from the sprite."""
    h, w, _ = arr.shape
    alpha = arr[:, :, 3] > 180
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    # Outline: median of darkest opaque pixels
    dark_mask = alpha & (lum < 72)
    if np.any(dark_mask):
        dark_px = np.median(arr[dark_mask][:, :3], axis=0)
        outline: RGBA = (clamp(dark_px[0]), clamp(dark_px[1]), clamp(dark_px[2]), 255)
    else:
        outline = (42, 26, 44, 255)

    # Skin: warm peach cluster in upper-center face area
    fy0, fy1 = int(h * 0.22), int(h * 0.48)
    fx0, fx1 = int(w * 0.30), int(w * 0.70)
    face = arr[fy0:fy1, fx0:fx1]
    fa = face[:, :, 3] > 200
    r, g, b = face[:, :, 0].astype(int), face[:, :, 1].astype(int), face[:, :, 2].astype(int)
    skin_mask = fa & (r >= 210) & (g >= 155) & (g < r) & (b >= 115) & (b <= g) & ((r - b) >= 24)
    if np.any(skin_mask):
        sp = np.median(face[skin_mask][:, :3], axis=0)
        skin: RGBA = (clamp(sp[0]), clamp(sp[1]), clamp(sp[2]), 255)
    else:
        skin = (252, 218, 194, 255)

    # Sleeve / outfit: mid-tone pixels from torso sides
    ty0, ty1 = int(h * 0.50), int(h * 0.74)
    tx0, tx1 = int(w * 0.22), int(w * 0.78)
    torso = arr[ty0:ty1, tx0:tx1]
    ta = torso[:, :, 3] > 200
    tlum = 0.299 * torso[:, :, 0] + 0.587 * torso[:, :, 1] + 0.114 * torso[:, :, 2]
    sat = np.max(torso[:, :, :3], axis=2).astype(int) - np.min(torso[:, :, :3], axis=2).astype(int)
    sleeve_mask = ta & (tlum > 85) & (tlum < 238) & (sat > 14)
    if not np.any(sleeve_mask):
        sleeve_mask = ta & (tlum > 85) & (tlum < 238)
    if np.any(sleeve_mask):
        sv = np.median(torso[sleeve_mask][:, :3], axis=0)
        sleeve: RGBA = (clamp(sv[0]), clamp(sv[1]), clamp(sv[2]), 255)
    else:
        sleeve = (176, 152, 212, 255)

    return {
        "outline": outline,
        "skin": skin,
        "skin_sh": shade(skin, 0.87),
        "sleeve": sleeve,
        "sleeve_sh": shade(sleeve, 0.76),
        "sleeve_hi": mix(sleeve, (255, 255, 255, 255), 0.28),
    }


def draw_pixel_hand(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    r: int,
    skin: RGBA,
    skin_sh: RGBA,
    outline: RGBA,
) -> None:
    """Crisp dark-outlined chibi round mitten hand."""
    draw.ellipse((x - r - 2, y - r - 2, x + r + 2, y + r + 2), fill=outline)
    draw.ellipse((x - r, y - r, x + r, y + r), fill=skin)
    draw.arc((x - r, y - r, x + r, y + r), 20, 170, fill=skin_sh, width=2)
    draw.rectangle((x - 1, y - r + 1, x, y - r + 2), fill=(255, 245, 240, 255))


def draw_pixel_arm(
    draw: ImageDraw.ImageDraw,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    thickness: int,
    pal: dict[str, RGBA],
    hand_r: int = 5,
) -> None:
    """Draw a thick dark-outlined chibi sleeve connecting shoulder -> hand."""
    out_w = thickness + 4
    draw.line((x0, y0, x1, y1), fill=pal["outline"], width=out_w)
    draw.ellipse((x0 - out_w // 2, y0 - out_w // 2, x0 + out_w // 2, y0 + out_w // 2), fill=pal["outline"])
    draw.line((x0, y0, x1, y1), fill=pal["sleeve_sh"], width=thickness)
    draw.ellipse((x0 - thickness // 2, y0 - thickness // 2, x0 + thickness // 2, y0 + thickness // 2), fill=pal["sleeve"])
    # Upper lit highlight along sleeve
    draw.line((x0, y0 - 1, x1, y1 - 1), fill=pal["sleeve"], width=max(2, thickness - 3))
    draw.line((x0, y0 - 2, (x0 + x1) // 2, (y0 + y1) // 2 - 2), fill=pal["sleeve_hi"], width=2)
    # Cuff trim
    draw.ellipse((x1 - thickness // 2 - 1, y1 - thickness // 2 - 1, x1 + thickness // 2 + 1, y1 + thickness // 2 + 1), fill=pal["outline"])
    draw.ellipse((x1 - thickness // 2 + 1, y1 - thickness // 2 + 1, x1 + thickness // 2 - 1, y1 + thickness // 2 - 1), fill=(248, 244, 236, 255))
    draw_pixel_hand(draw, x1, y1, hand_r, pal["skin"], pal["skin_sh"], pal["outline"])


def draw_scroll(draw: ImageDraw.ImageDraw, cx: int, cy: int, outline: RGBA) -> None:
    """Crisp rolled cream parchment scroll with golden caps and blue ribbon."""
    # Outline
    draw.rectangle((cx - 11, cy - 6, cx + 11, cy + 6), fill=outline)
    draw.rectangle((cx - 13, cy - 7, cx - 9, cy + 7), fill=outline)
    draw.rectangle((cx + 9, cy - 7, cx + 13, cy + 7), fill=outline)
    # Cream parchment body
    draw.rectangle((cx - 9, cy - 4, cx + 9, cy + 4), fill=(252, 241, 206, 255))
    draw.rectangle((cx - 9, cy - 4, cx + 9, cy - 2), fill=(255, 250, 230, 255))
    draw.rectangle((cx - 9, cy + 2, cx + 9, cy + 4), fill=(228, 202, 146, 255))
    # Gold end caps
    draw.rectangle((cx - 11, cy - 5, cx - 9, cy + 5), fill=(238, 176, 62, 255))
    draw.rectangle((cx + 9, cy - 5, cx + 11, cy + 5), fill=(214, 146, 40, 255))
    # Blue ribbon
    draw.rectangle((cx - 2, cy - 4, cx + 2, cy + 4), fill=(56, 134, 232, 255))
    draw.rectangle((cx - 1, cy - 4, cx + 1, cy - 1), fill=(122, 186, 255, 255))


def draw_folder(draw: ImageDraw.ImageDraw, cx: int, cy: int, outline: RGBA) -> None:
    """Crisp glowing cyan/cream received document folder."""
    draw.rectangle((cx - 9, cy - 10, cx + 9, cy + 10), fill=outline)
    draw.rectangle((cx - 7, cy - 8, cx + 7, cy + 8), fill=(56, 189, 248, 255))
    draw.rectangle((cx - 5, cy - 6, cx + 5, cy + 6), fill=(224, 242, 254, 255))
    draw.rectangle((cx - 3, cy - 3, cx + 3, cy - 1), fill=(2, 132, 199, 255))
    draw.rectangle((cx - 3, cy + 1, cx + 2, cy + 3), fill=(56, 189, 248, 255))
    draw.rectangle((cx - 4, cy - 11, cx + 4, cy - 7), fill=outline)
    draw.rectangle((cx - 2, cy - 9, cx + 2, cy - 7), fill=(186, 230, 253, 255))


def draw_sparkle(draw: ImageDraw.ImageDraw, cx: int, cy: int, color: RGBA, size: int = 4) -> None:
    draw.rectangle((cx - 1, cy - size, cx + 1, cy + size), fill=color)
    draw.rectangle((cx - size, cy - 1, cx + size, cy + 1), fill=color)
    draw.rectangle((cx - 1, cy - 1, cx + 1, cy + 1), fill=(255, 255, 255, 255))


def draw_sweat_drop(draw: ImageDraw.ImageDraw, cx: int, cy: int, outline: RGBA) -> None:
    draw.polygon([(cx, cy - 9), (cx - 6, cy + 2), (cx, cy + 7), (cx + 6, cy + 2)], fill=outline)
    draw.polygon([(cx, cy - 6), (cx - 4, cy + 1), (cx, cy + 5), (cx + 4, cy + 1)], fill=(56, 189, 248, 255))
    draw.rectangle((cx - 2, cy - 1, cx - 1, cy + 2), fill=(224, 242, 254, 255))


def normalize_avatar(src: Image.Image) -> tuple[Image.Image, dict[str, RGBA], tuple[int, int, int, int]]:
    """Crop tight to opaque pixels, scale to STANDING_H, anchor feet at FOOT_Y."""
    rgba = src.convert("RGBA")
    arr = np.array(rgba)
    ys, xs = np.where(arr[:, :, 3] > 24)
    crop = rgba.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    cw, ch = crop.size
    scale = STANDING_H / ch
    nw = max(1, min(96, int(round(cw * scale))))
    nh = max(1, int(round(ch * scale)))
    if nw == 96:
        scale = 96 / cw
        nh = max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    # Tighten soft alpha fringe so sprites stay crisp pixel-art
    rarr = np.array(resized)
    rarr[:, :, 3] = np.where(rarr[:, :, 3] < 80, 0, np.where(rarr[:, :, 3] > 180, 255, rarr[:, :, 3]))
    clean = Image.fromarray(rarr, "RGBA")
    canvas = Image.new("RGBA", (FRAME, FRAME), (0, 0, 0, 0))
    px = (FRAME - nw) // 2
    py = FOOT_Y - nh
    canvas.alpha_composite(clean, (px, py))
    pal = sample_character_palette(rarr)
    bbox = (px, py, px + nw, py + nh)
    return canvas, pal, bbox


def draw_anger_mark(draw: ImageDraw.ImageDraw, cx: int, cy: int) -> None:
    """Crisp anime coral-red pixel stress/flustered cross mark."""
    col = (244, 63, 94, 255)
    hi = (255, 205, 212, 255)
    # Four inward curved corner ticks
    for sx, sy in [(-1, -1), (1, -1), (-1, 1), (1, 1)]:
        x0, x1 = sorted((cx + sx * 2, cx + sx * 5))
        y0, y1 = sorted((cy + sy * 2, cy + sy * 3))
        draw.rectangle((x0, y0, x1, y1), fill=col)
        xa, xb = sorted((cx + sx * 2, cx + sx * 3))
        ya, yb = sorted((cy + sy * 2, cy + sy * 5))
        draw.rectangle((xa, ya, xb, yb), fill=col)
        draw.point((cx + sx * 2, cy + sy * 2), fill=hi)


def transform_chibi(
    base: Image.Image,
    cx: int,
    anchor_y: int,
    angle_deg: float = 0.0,
    sx: float = 1.0,
    sy: float = 1.0,
    dx: int = 0,
    dy: int = 0,
) -> Image.Image:
    """Crisp foot-anchored elastic scale + rotation with sharp pixel-art alpha."""
    w, h = base.size
    nw = max(1, int(round(w * sx)))
    nh = max(1, int(round(h * sy)))
    scaled = base.resize((nw, nh), Image.Resampling.LANCZOS)
    # Place scaled image relative to foot anchor on a generous scratch canvas
    pad = 40
    big_w, big_h = w + pad * 2, h + pad * 2
    scratch = Image.new("RGBA", (big_w, big_h), (0, 0, 0, 0))
    scaled_cx = cx * sx
    scaled_ay = anchor_y * sy
    paste_x = int(round(pad + cx - scaled_cx))
    paste_y = int(round(pad + anchor_y - scaled_ay))
    scratch.alpha_composite(scaled, (paste_x, paste_y))

    if abs(angle_deg) > 0.05:
        scratch = scratch.rotate(
            angle_deg,
            resample=Image.Resampling.BICUBIC,
            center=(pad + cx, pad + anchor_y),
        )

    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    crop_box = (pad - dx, pad - dy, pad - dx + w, pad - dy + h)
    # Safe crop allowing negative coordinates by shifting paste offset
    sx0 = max(0, crop_box[0])
    sy0 = max(0, crop_box[1])
    sx1 = min(big_w, crop_box[2])
    sy1 = min(big_h, crop_box[3])
    if sx1 > sx0 and sy1 > sy0:
        piece = scratch.crop((sx0, sy0, sx1, sy1))
        out.alpha_composite(piece, (sx0 - crop_box[0], sy0 - crop_box[1]))

    arr = np.array(out)
    # Sharpen alpha edge so pixel outlines stay crisp without blurry halos
    arr[:, :, 3] = np.where(arr[:, :, 3] < 88, 0, np.where(arr[:, :, 3] > 172, 255, arr[:, :, 3]))
    return Image.fromarray(arr, "RGBA")


def build_action_strip(avatar_path: Path) -> Image.Image:
    src = Image.open(avatar_path)
    base, pal, (bx0, by0, bx1, by1) = normalize_avatar(src)
    cx = (bx0 + bx1) // 2
    by_mid = (by0 + by1) // 2
    bh = by1 - by0
    frames: list[Image.Image] = []

    # ---- Frame 0: work1 (seated, slight attentive tilt + typing key sparks) ----
    f0 = transform_chibi(base, cx, FOOT_Y, angle_deg=2.2, sx=1.01, sy=0.98, dx=-1, dy=4)
    arr0 = np.array(f0)
    arr0[104:, :, 3] = 0  # mask lower feet so character sits cleanly behind desk
    f0 = Image.fromarray(arr0, "RGBA")
    d0 = ImageDraw.Draw(f0)
    d0.rectangle((cx - 18, 97, cx - 15, 100), fill=(56, 189, 248, 255))
    d0.rectangle((cx + 15, 93, cx + 18, 96), fill=(253, 224, 71, 255))
    frames.append(f0)

    # ---- Frame 1: work2 (seated bounce, opposite tilt + alternating sparks) ----
    f1 = transform_chibi(base, cx, FOOT_Y, angle_deg=-2.2, sx=0.99, sy=1.01, dx=1, dy=2)
    arr1 = np.array(f1)
    arr1[104:, :, 3] = 0
    f1 = Image.fromarray(arr1, "RGBA")
    d1 = ImageDraw.Draw(f1)
    d1.rectangle((cx - 16, 92, cx - 13, 95), fill=(253, 224, 71, 255))
    d1.rectangle((cx + 16, 97, cx + 19, 100), fill=(52, 211, 153, 255))
    frames.append(f1)

    # ---- Frame 2: walk1 (elastic RPG trot hop leaning forward right) ----
    f2 = transform_chibi(base, cx, FOOT_Y, angle_deg=-7.0, sx=0.96, sy=1.05, dx=2, dy=-5)
    frames.append(f2)

    # ---- Frame 3: walk2 (elastic RPG trot landing squash) ----
    f3 = transform_chibi(base, cx, FOOT_Y, angle_deg=-1.8, sx=1.04, sy=0.95, dx=0, dy=0)
    frames.append(f3)

    # ---- Frame 4: handoff1 (leaning forward presenting rolled parchment scroll) ----
    f4 = transform_chibi(base, cx, FOOT_Y, angle_deg=-5.8, sx=1.01, sy=0.99, dx=-4, dy=-1)
    d4 = ImageDraw.Draw(f4)
    scx, scy = min(FRAME - 16, cx + 30), by_mid + 10
    draw_sparkle(d4, scx - 10, scy - 9, (253, 224, 71, 255), size=3)
    draw_scroll(d4, scx, scy, pal["outline"])
    frames.append(f4)

    # ---- Frame 5: handoff2 (warm welcoming nod receiving glowing folder) ----
    f5 = transform_chibi(base, cx, FOOT_Y, angle_deg=4.2, sx=1.01, sy=0.99, dx=-2, dy=1)
    d5 = ImageDraw.Draw(f5)
    fcx, fcy = min(FRAME - 14, cx + 24), by_mid + 10
    draw_folder(d5, fcx, fcy, pal["outline"])
    draw_sparkle(d5, fcx + 10, fcy - 10, (56, 189, 248, 255), size=3)
    frames.append(f5)

    # ---- Frame 6: celebrate (joyful victory jump + pixel sparkles) ----
    f6 = transform_chibi(base, cx, FOOT_Y, angle_deg=3.5, sx=0.97, sy=1.05, dx=0, dy=-9)
    d6 = ImageDraw.Draw(f6)
    draw_sparkle(d6, max(8, bx0 - 4), max(10, by0 + 14), (253, 224, 71, 255), size=4)
    draw_sparkle(d6, min(FRAME - 8, bx1 + 4), max(12, by0 + 18), (56, 189, 248, 255), size=4)
    draw_sparkle(d6, max(10, cx - 22), max(6, by0 - 8), (110, 231, 183, 255), size=3)
    draw_sparkle(d6, min(FRAME - 10, cx + 24), max(8, by0 - 6), (253, 224, 71, 255), size=3)
    frames.append(f6)

    # ---- Frame 7: blocked (flustered crouch + sweat drop + anime stress mark) ----
    f7 = transform_chibi(base, cx, FOOT_Y, angle_deg=4.8, sx=1.04, sy=0.94, dx=0, dy=2)
    d7 = ImageDraw.Draw(f7)
    draw_sweat_drop(d7, min(FRAME - 10, bx1 + 1), by0 + int(bh * 0.24), pal["outline"])
    draw_anger_mark(d7, max(10, bx0 + 2), max(10, by0 + 8))
    frames.append(f7)

    # Pack into 1024x128 horizontal strip
    strip = Image.new("RGBA", (FRAME * 8, FRAME), (0, 0, 0, 0))
    for i, frame in enumerate(frames):
        strip.alpha_composite(frame, (i * FRAME, 0))
    return strip


# ---------------------------------------------------------------------------
# Handcrafted 16-bit Pixel-Art Office Furniture Sprites (1x -> 2x NEAREST)
# ---------------------------------------------------------------------------

OUT = (28, 22, 38, 255)


def upscale2(img: Image.Image) -> Image.Image:
    return img.resize((img.width * 2, img.height * 2), Image.Resampling.NEAREST)


def make_desk() -> Image.Image:
    im = Image.new("RGBA", (56, 36), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Soft floor shadow
    d.rectangle((3, 32, 53, 35), fill=(0, 0, 0, 90))
    # Left & right legs / drawer cabinet
    d.rectangle((4, 18, 18, 33), fill=OUT)
    d.rectangle((5, 19, 17, 32), fill=(96, 66, 46, 255))
    d.rectangle((6, 21, 16, 25), fill=(122, 86, 58, 255))
    d.rectangle((6, 27, 16, 31), fill=(112, 78, 52, 255))
    # Brass drawer knobs
    d.rectangle((10, 23, 12, 23), fill=(244, 198, 92, 255))
    d.rectangle((10, 29, 12, 29), fill=(244, 198, 92, 255))
    # Right cabinet leg
    d.rectangle((47, 19, 52, 33), fill=OUT)
    d.rectangle((48, 20, 51, 32), fill=(82, 56, 38, 255))
    # Under-desk modesty panel
    d.rectangle((18, 19, 47, 29), fill=OUT)
    d.rectangle((18, 20, 47, 28), fill=(58, 42, 34, 255))
    d.rectangle((18, 20, 47, 21), fill=(44, 30, 24, 255))
    # Desktop surface (3-tone oak + grain)
    d.rectangle((2, 11, 54, 20), fill=OUT)
    d.rectangle((3, 12, 53, 18), fill=(168, 118, 74, 255))
    d.rectangle((3, 12, 53, 13), fill=(208, 156, 102, 255))
    d.rectangle((3, 17, 53, 19), fill=(124, 82, 50, 255))
    # Subtle wood grain pixels
    for gx, gy in [(8, 14), (9, 14), (24, 15), (25, 15), (39, 14), (40, 14)]:
        d.point((gx, gy), fill=(144, 98, 60, 255))
    # Desk mat
    d.rectangle((14, 13, 35, 17), fill=(36, 44, 62, 255))
    # Keyboard with crisp key rows
    d.rectangle((16, 14, 29, 16), fill=(20, 22, 30, 255))
    for kx in range(17, 29, 2):
        d.point((kx, 14), fill=(182, 194, 212, 255))
        d.point((kx, 15), fill=(138, 150, 170, 255))
    # Mouse
    d.rectangle((31, 14, 33, 16), fill=(214, 220, 232, 255))
    d.point((32, 14), fill=(56, 189, 248, 255))
    # Side-angled CRT monitor on right corner so character behind stays visible
    d.rectangle((39, 11, 45, 14), fill=OUT)
    d.rectangle((41, 11, 43, 13), fill=(72, 76, 94, 255))
    d.rectangle((35, 1, 51, 12), fill=OUT)
    d.rectangle((36, 2, 50, 11), fill=(54, 58, 74, 255))
    d.rectangle((37, 3, 49, 10), fill=(14, 34, 52, 255))
    d.rectangle((38, 4, 46, 5), fill=(56, 189, 248, 255))
    d.rectangle((38, 6, 48, 7), fill=(52, 211, 153, 255))
    d.rectangle((38, 8, 44, 9), fill=(147, 197, 253, 255))
    # Ceramic coffee mug on left
    d.rectangle((5, 9, 11, 15), fill=OUT)
    d.rectangle((6, 10, 9, 14), fill=(242, 236, 224, 255))
    d.rectangle((6, 10, 9, 11), fill=(120, 68, 38, 255))
    d.rectangle((10, 11, 11, 13), fill=(216, 208, 194, 255))
    # Small warm brass desk lamp on far left edge
    d.rectangle((5, 4, 12, 7), fill=OUT)
    d.rectangle((6, 5, 11, 6), fill=(250, 204, 88, 255))
    d.rectangle((8, 7, 9, 9), fill=(180, 132, 52, 255))
    return upscale2(im)


def make_hub_desk() -> Image.Image:
    im = Image.new("RGBA", (84, 38), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Ground shadow
    d.rectangle((3, 34, 81, 37), fill=(0, 0, 0, 100))
    # Grand walnut base + side drawers
    d.rectangle((4, 19, 80, 35), fill=OUT)
    d.rectangle((5, 20, 21, 34), fill=(92, 58, 42, 255))
    d.rectangle((63, 20, 79, 34), fill=(92, 58, 42, 255))
    d.rectangle((22, 20, 62, 33), fill=(62, 40, 32, 255))
    # Gold trim & emblem plaque on front panel
    d.rectangle((24, 22, 60, 23), fill=(238, 178, 66, 255))
    d.rectangle((37, 25, 47, 30), fill=OUT)
    d.rectangle((38, 26, 46, 29), fill=(246, 198, 84, 255))
    d.rectangle((40, 27, 44, 28), fill=(180, 118, 28, 255))
    # Drawer handles
    for dx in (11, 69):
        d.rectangle((dx, 24, dx + 4, 25), fill=(246, 198, 84, 255))
        d.rectangle((dx, 30, dx + 4, 31), fill=(246, 198, 84, 255))
    # Top desk surface with golden molding
    d.rectangle((2, 11, 82, 21), fill=OUT)
    d.rectangle((3, 12, 81, 19), fill=(146, 94, 58, 255))
    d.rectangle((3, 12, 81, 13), fill=(198, 138, 84, 255))
    d.rectangle((3, 19, 81, 20), fill=(234, 176, 66, 255))
    # Desk mat & central keyboard
    d.rectangle((29, 13, 55, 18), fill=(32, 30, 48, 255))
    d.rectangle((32, 14, 52, 17), fill=(18, 18, 26, 255))
    for kx in range(34, 51, 2):
        d.point((kx, 15), fill=(208, 214, 232, 255))
        d.point((kx, 16), fill=(148, 156, 178, 255))
    # Dual command monitors (spaced left and right so Coordinator face is unobstructed!)
    for mx in (6, 60):
        d.rectangle((mx, 1, mx + 18, 13), fill=OUT)
        d.rectangle((mx + 1, mx - mx + 2, mx + 17, 12), fill=(50, 52, 68, 255))
        d.rectangle((mx + 2, 3, mx + 16, 11), fill=(12, 28, 44, 255))
        d.rectangle((mx + 3, 4, mx + 13, 5), fill=(56, 189, 248, 255) if mx == 6 else (52, 211, 153, 255))
        d.rectangle((mx + 3, 6, mx + 15, 7), fill=(251, 191, 36, 255))
        d.rectangle((mx + 3, 8, mx + 11, 9), fill=(147, 197, 253, 255))
    # Tiny scroll stack beside left monitor
    d.rectangle((24, 14, 28, 17), fill=OUT)
    d.rectangle((25, 15, 27, 16), fill=(252, 238, 198, 255))
    # Brass banker's lamp glow accent on right
    d.rectangle((56, 13, 60, 17), fill=OUT)
    d.rectangle((57, 14, 59, 15), fill=(74, 222, 128, 255))
    return upscale2(im)


def make_chair() -> Image.Image:
    im = Image.new("RGBA", (26, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Wheels / base
    d.rectangle((6, 28, 20, 30), fill=OUT)
    d.rectangle((8, 29, 18, 29), fill=(72, 74, 90, 255))
    d.rectangle((12, 23, 14, 29), fill=OUT)
    # Seat cushion
    d.rectangle((5, 20, 21, 24), fill=OUT)
    d.rectangle((6, 21, 20, 23), fill=(56, 62, 86, 255))
    # Ergonomic backrest
    d.rectangle((6, 5, 20, 21), fill=OUT)
    d.rectangle((7, 6, 19, 20), fill=(62, 68, 96, 255))
    d.rectangle((8, 7, 18, 18), fill=(80, 88, 122, 255))
    d.rectangle((8, 7, 18, 9), fill=(102, 112, 152, 255))
    # Headrest
    d.rectangle((9, 1, 17, 6), fill=OUT)
    d.rectangle((10, 2, 16, 5), fill=(82, 90, 124, 255))
    return upscale2(im)


def make_bookshelf() -> Image.Image:
    im = Image.new("RGBA", (32, 42), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle((2, 3, 30, 40), fill=OUT)
    d.rectangle((3, 4, 29, 39), fill=(86, 56, 38, 255))
    d.rectangle((3, 4, 29, 6), fill=(122, 82, 54, 255))
    # Inner dark recess
    for sy in (8, 16, 24, 32):
        d.rectangle((5, sy, 27, sy + 6), fill=(36, 26, 22, 255))
        d.rectangle((4, sy + 6, 28, sy + 7), fill=(118, 78, 52, 255))
    # Colorful books on each shelf
    book_colors = [
        (214, 76, 92, 255),
        (56, 156, 212, 255),
        (238, 186, 68, 255),
        (72, 182, 124, 255),
        (156, 112, 226, 255),
        (242, 226, 198, 255),
        (228, 126, 62, 255),
    ]
    rows = [
        [(6, 3, 0), (9, 2, 1), (12, 3, 2), (17, 2, 3), (20, 3, 4), (24, 2, 5)],
        [(6, 2, 5), (9, 3, 6), (13, 2, 1), (16, 3, 0), (21, 2, 2), (24, 2, 4)],
        [(6, 3, 3), (10, 2, 4), (13, 3, 5), (18, 2, 0), (21, 3, 1), (25, 2, 2)],
        [(6, 3, 6), (10, 3, 1), (14, 2, 2), (19, 3, 3), (23, 3, 0)],
    ]
    for r_idx, sy in enumerate((8, 16, 24, 32)):
        for bx, bw, ci in rows[r_idx]:
            col = book_colors[ci]
            top_off = 1 if (bx + r_idx) % 2 == 0 else 0
            d.rectangle((bx, sy + top_off, bx + bw - 1, sy + 5), fill=col)
            d.point((bx, sy + top_off + 1), fill=mix(col, (255, 255, 255, 255), 0.35))
    # Mini gold trophy on top
    d.rectangle((14, 0, 18, 4), fill=OUT)
    d.rectangle((15, 1, 17, 2), fill=(250, 204, 68, 255))
    d.point((16, 3), fill=(212, 152, 32, 255))
    return upscale2(im)


def make_whiteboard() -> Image.Image:
    im = Image.new("RGBA", (48, 30), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Aluminum frame
    d.rectangle((1, 2, 47, 26), fill=OUT)
    d.rectangle((2, 3, 46, 25), fill=(138, 146, 166, 255))
    d.rectangle((3, 4, 45, 24), fill=(236, 240, 246, 255))
    # Subtle column dividers
    d.line((17, 5, 17, 23), fill=(202, 210, 224, 255))
    d.line((31, 5, 31, 23), fill=(202, 210, 224, 255))
    # Kanban sticky notes (yellow, pink, cyan, green)
    stickies = [
        (5, 6, (254, 224, 102, 255)),
        (11, 6, (252, 165, 165, 255)),
        (5, 13, (147, 197, 253, 255)),
        (19, 6, (167, 243, 208, 255)),
        (25, 6, (254, 224, 102, 255)),
        (19, 13, (196, 181, 253, 255)),
        (33, 6, (110, 231, 183, 255)),
    ]
    for sx, sy, col in stickies:
        d.rectangle((sx, sy, sx + 4, sy + 4), fill=col)
        d.rectangle((sx, sy, sx + 4, sy), fill=shade(col, 0.85))
    # Tiny green bar chart in lower-right column
    d.rectangle((34, 18, 36, 22), fill=(56, 189, 248, 255))
    d.rectangle((38, 15, 40, 22), fill=(52, 211, 153, 255))
    d.rectangle((42, 13, 44, 22), fill=(16, 185, 129, 255))
    # Marker tray
    d.rectangle((6, 25, 42, 28), fill=OUT)
    d.rectangle((7, 26, 41, 27), fill=(112, 120, 138, 255))
    d.rectangle((12, 25, 16, 26), fill=(239, 68, 68, 255))
    d.rectangle((19, 25, 23, 26), fill=(59, 130, 246, 255))
    return upscale2(im)


def make_plant() -> Image.Image:
    im = Image.new("RGBA", (24, 30), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Shadow
    d.rectangle((6, 26, 18, 28), fill=(0, 0, 0, 80))
    # Terracotta pot
    d.polygon([(6, 17), (18, 17), (16, 27), (8, 27)], fill=OUT)
    d.polygon([(7, 18), (17, 18), (15, 26), (9, 26)], fill=(186, 98, 66, 255))
    d.rectangle((6, 16, 18, 19), fill=OUT)
    d.rectangle((7, 17, 17, 18), fill=(214, 122, 84, 255))
    d.rectangle((8, 19, 16, 20), fill=(138, 68, 44, 255))
    # Soil
    d.rectangle((8, 16, 16, 16), fill=(72, 46, 34, 255))
    # Lush monstera leaves (3-tone greens + outline)
    leaves = [
        (3, 8, 11, 14),
        (13, 8, 21, 14),
        (6, 2, 18, 12),
        (9, 6, 15, 16),
    ]
    for lx0, ly0, lx1, ly1 in leaves:
        d.ellipse((lx0 - 1, ly0 - 1, lx1 + 1, ly1 + 1), fill=OUT)
    d.ellipse((3, 8, 11, 14), fill=(34, 134, 78, 255))
    d.ellipse((13, 8, 21, 14), fill=(28, 118, 70, 255))
    d.ellipse((6, 2, 18, 12), fill=(52, 178, 96, 255))
    d.ellipse((9, 6, 15, 16), fill=(42, 158, 86, 255))
    # Bright top highlights
    d.ellipse((8, 4, 14, 8), fill=(116, 224, 132, 255))
    d.rectangle((5, 9, 8, 11), fill=(86, 202, 112, 255))
    d.rectangle((15, 9, 18, 11), fill=(86, 202, 112, 255))
    return upscale2(im)


def make_coffee_bar() -> Image.Image:
    im = Image.new("RGBA", (36, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle((2, 28, 34, 30), fill=(0, 0, 0, 85))
    # Wooden counter body
    d.rectangle((3, 14, 33, 29), fill=OUT)
    d.rectangle((4, 15, 32, 28), fill=(110, 74, 48, 255))
    d.rectangle((4, 18, 32, 27), fill=(88, 58, 38, 255))
    d.rectangle((2, 12, 34, 16), fill=OUT)
    d.rectangle((3, 13, 33, 15), fill=(186, 134, 86, 255))
    # Cabinet doors
    d.line((18, 18, 18, 27), fill=OUT)
    d.point((16, 22), fill=(244, 198, 92, 255))
    d.point((20, 22), fill=(244, 198, 92, 255))
    # Retro teal espresso machine
    d.rectangle((5, 3, 18, 13), fill=OUT)
    d.rectangle((6, 4, 17, 12), fill=(46, 148, 162, 255))
    d.rectangle((6, 4, 17, 6), fill=(92, 196, 208, 255))
    d.rectangle((8, 7, 15, 11), fill=(28, 32, 42, 255))
    d.point((15, 5), fill=(74, 222, 128, 255))
    # White espresso cup inside machine
    d.rectangle((10, 9, 13, 11), fill=(248, 244, 236, 255))
    # Stacked mugs
    d.rectangle((21, 9, 25, 13), fill=OUT)
    d.rectangle((22, 10, 24, 12), fill=(244, 114, 182, 255))
    d.rectangle((21, 5, 25, 9), fill=OUT)
    d.rectangle((22, 6, 24, 8), fill=(250, 240, 220, 255))
    # Mini croissant plate
    d.rectangle((26, 10, 32, 13), fill=OUT)
    d.rectangle((27, 11, 31, 12), fill=(238, 178, 78, 255))
    return upscale2(im)


def make_server_rack() -> Image.Image:
    im = Image.new("RGBA", (28, 42), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle((3, 38, 25, 41), fill=(0, 0, 0, 95))
    d.rectangle((3, 2, 25, 39), fill=OUT)
    d.rectangle((4, 3, 24, 38), fill=(44, 50, 66, 255))
    d.rectangle((4, 3, 24, 5), fill=(68, 78, 102, 255))
    # 5 blade server units with glowing LED strips
    for idx, sy in enumerate((7, 13, 19, 25, 31)):
        d.rectangle((6, sy, 22, sy + 4), fill=(22, 26, 36, 255))
        d.line((7, sy + 1, 15, sy + 1), fill=(48, 56, 74, 255))
        d.line((7, sy + 3, 15, sy + 3), fill=(48, 56, 74, 255))
        c1 = (56, 189, 248, 255) if idx % 2 == 0 else (52, 211, 153, 255)
        c2 = (251, 191, 36, 255) if idx == 2 else (52, 211, 153, 255)
        d.point((18, sy + 2), fill=c1)
        d.point((20, sy + 2), fill=c2)
    return upscale2(im)


def make_window() -> Image.Image:
    im = Image.new("RGBA", (46, 30), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Warm wood outer frame
    d.rectangle((1, 1, 45, 29), fill=OUT)
    d.rectangle((2, 2, 44, 28), fill=(116, 80, 54, 255))
    d.rectangle((3, 3, 43, 25), fill=(22, 32, 62, 255))
    # Starry night twilight sky gradient
    d.rectangle((3, 3, 43, 11), fill=(16, 22, 48, 255))
    d.rectangle((3, 12, 43, 19), fill=(28, 42, 82, 255))
    d.rectangle((3, 20, 43, 25), fill=(46, 62, 112, 255))
    # Stars & crescent moon
    for sx, sy in [(8, 6), (17, 5), (29, 8), (38, 6), (12, 11), (34, 12)]:
        d.point((sx, sy), fill=(244, 246, 255, 255))
    d.ellipse((32, 5, 38, 11), fill=(254, 240, 138, 255))
    d.ellipse((34, 4, 40, 10), fill=(16, 22, 48, 255))
    # Distant city skyline silhouettes with tiny warm window lights
    buildings = [(4, 17, 10, 25), (11, 14, 18, 25), (19, 19, 25, 25), (26, 15, 33, 25), (34, 18, 42, 25)]
    for bx0, by0, bx1, by1 in buildings:
        d.rectangle((bx0, by0, bx1, by1), fill=(14, 18, 34, 255))
        for wx in range(bx0 + 1, bx1, 2):
            for wy in range(by0 + 2, by1 - 1, 3):
                if (wx + wy) % 3 == 0:
                    d.point((wx, wy), fill=(253, 224, 122, 255))
    # Cross mullions & windowsill
    d.rectangle((22, 2, 24, 26), fill=(102, 68, 46, 255))
    d.rectangle((2, 14, 44, 15), fill=(102, 68, 46, 255))
    d.rectangle((1, 26, 45, 28), fill=(156, 112, 76, 255))
    return upscale2(im)


def build_furniture() -> dict[str, Image.Image]:
    return {
        "desk": make_desk(),
        "hub-desk": make_hub_desk(),
        "chair": make_chair(),
        "bookshelf": make_bookshelf(),
        "whiteboard": make_whiteboard(),
        "plant": make_plant(),
        "coffee-bar": make_coffee_bar(),
        "server-rack": make_server_rack(),
        "window": make_window(),
    }


def make_contact_sheet(strips: dict[int, Image.Image], furniture: dict[str, Image.Image], out_path: Path) -> None:
    demo_indices = [1, 2, 6, 9, 11]  # avatar-02, 03, 07, 10, 12
    labels = ["work1", "work2", "walk1", "walk2", "handoff1", "handoff2", "celebrate", "blocked"]
    w = FRAME * 8 + 40
    h = 28 + len(demo_indices) * (FRAME + 10) + 140
    sheet = Image.new("RGBA", (w, h), (22, 29, 38, 255))
    draw = ImageDraw.Draw(sheet)
    for ci, name in enumerate(labels):
        draw.text((20 + ci * FRAME + 36, 8), name, fill=(210, 220, 240, 255))
    y = 28
    for idx in demo_indices:
        draw.line((16, y + FOOT_Y, w - 16, y + FOOT_Y), fill=(52, 68, 92, 255))
        sheet.alpha_composite(strips[idx], (20, y))
        draw.text((6, y + 6), f"#{idx+1:02d}", fill=(160, 190, 230, 255))
        y += FRAME + 10
    # Draw furniture row
    x = 24
    fy = y + 18
    for name, img in furniture.items():
        sheet.alpha_composite(img, (x, fy + (84 - img.height)))
        draw.text((x, fy + 90), name, fill=(220, 228, 242, 255))
        x += max(img.width + 20, 74)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview", type=str, default="")
    args = parser.parse_args()

    ACTIONS_DIR.mkdir(parents=True, exist_ok=True)
    FURNITURE_DIR.mkdir(parents=True, exist_ok=True)

    strips: dict[int, Image.Image] = {}
    for i in range(12):
        avatar_path = AVATARS_DIR / f"avatar-{i + 1:02d}.webp"
        strip = build_action_strip(avatar_path)
        out_path = ACTIONS_DIR / f"avatar-{i + 1:02d}-actions.webp"
        strip.save(out_path, "WEBP", lossless=False, quality=92, method=4)
        strips[i] = strip
        print(f"Wrote {out_path.name} ({out_path.stat().st_size} bytes)")

    furniture = build_furniture()
    for name, img in furniture.items():
        out_path = FURNITURE_DIR / f"{name}.webp"
        img.save(out_path, "WEBP", lossless=True)
        print(f"Wrote furniture/{out_path.name} ({img.width}x{img.height}, {out_path.stat().st_size} bytes)")

    if args.preview:
        make_contact_sheet(strips, furniture, Path(args.preview))
        print(f"Wrote preview {args.preview}")


if __name__ == "__main__":
    main()
