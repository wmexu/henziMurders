"""
Generates silky photorealistic Miami Beach Sand & Florida Subtropical Lawn PBR textures
(ZERO crunchy grass-blade / 'sushi-leaf' artifacts, ZERO metallic headlight sparkle!).
"""
import math
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(r"c:\Users\Max\Documents\henziMurders\public\textures\henzia")
OUT.mkdir(parents=True, exist_ok=True)


def generate_miami_beach_sand():
    """Fine warm-golden Miami Beach quartz sand with subtle wind ripples & micro-grain (1024x1024)."""
    W, H = 1024, 1024
    rng = random.Random(4401)
    # Build seamless heightfield for soft wind-blown beach sand ripples
    height = [[0.0] * W for _ in range(H)]
    for y in range(H):
        v = (y / H) * math.tau
        for x in range(W):
            u = (x / W) * math.tau
            # Gentle diagonal coastal wind ripples + broad soft dune undulations
            w1 = math.sin(u * 4.0 + math.sin(v * 2.0) * 0.9) * 0.45
            w2 = math.sin(u * 8.0 + v * 2.0 + math.cos(v * 3.0) * 0.7) * 0.22
            w3 = math.cos(u * 2.0 - v * 3.0) * 0.25
            grain = (rng.random() - 0.5) * 0.16
            height[y][x] = w1 + w2 + w3 + grain

    col = Image.new("RGB", (W, H))
    nor = Image.new("RGB", (W, H))
    cpx = col.load()
    npx = nor.load()

    # Warm cream-golden Miami South Beach quartz sand palette
    base_r, base_g, base_b = 216, 198, 166
    for y in range(H):
        ym = (y - 1) % H
        yp = (y + 1) % H
        row = height[y]
        row_m = height[ym]
        row_p = height[yp]
        for x in range(W):
            xm = (x - 1) % W
            xp = (x + 1) % W
            h = row[x]
            # Subtle warm-light crest / slightly darker warm-tan trough
            delta = int(h * 11.0)
            speck = rng.randint(-6, 6)
            r = max(0, min(255, base_r + delta + speck))
            g = max(0, min(255, base_g + int(delta * 0.92) + speck))
            b = max(0, min(255, base_b + int(delta * 0.80) + int(speck * 0.8)))
            cpx[x, y] = (r, g, b)

            # Soft low-amplitude sand ripple normal map (NEVER glittery/harsh under headlights!)
            dx = (row[xp] - row[xm]) * 0.22
            dy = (row_p[x] - row_m[x]) * 0.22
            nz = 1.0
            inv = 1.0 / math.sqrt(dx * dx + dy * dy + nz * nz)
            nx_b = max(0, min(255, int((-dx * inv * 0.5 + 0.5) * 255)))
            ny_b = max(0, min(255, int((-dy * inv * 0.5 + 0.5) * 255)))
            nz_b = max(0, min(255, int((nz * inv * 0.5 + 0.5) * 255)))
            npx[x, y] = (nx_b, ny_b, nz_b)

    col = col.filter(ImageFilter.GaussianBlur(radius=0.6))
    nor = nor.filter(ImageFilter.GaussianBlur(radius=0.9))
    col.save(OUT / "beach_sand_color.jpg", quality=92)
    nor.save(OUT / "beach_sand_normal.jpg", quality=90)


def generate_soft_florida_grass():
    """Rich natural mowed Florida St. Augustine coastal park grass (soft, natural, zero blocky blades!)."""
    W, H = 512, 512
    rng = random.Random(8812)
    col = Image.new("RGB", (W, H), (64, 88, 44))
    d = ImageDraw.Draw(col)
    # Broad organic soil/sunlight tonal patches (seamless wrap)
    for _ in range(160):
        px = rng.randrange(W)
        py = rng.randrange(H)
        rad = rng.randint(18, 56)
        tone = rng.randint(-12, 14)
        fill = (max(0, min(255, 64 + tone)), max(0, min(255, 88 + int(tone * 1.15))), max(0, min(255, 42 + int(tone * 0.6))))
        for ox in (-W, 0, W):
            for oy in (-H, 0, H):
                if -rad <= px + ox <= W + rad and -rad <= py + oy <= H + rad:
                    d.ellipse([px + ox - rad, py + oy - rad, px + ox + rad, py + oy + rad], fill=fill)

    col = col.filter(ImageFilter.GaussianBlur(radius=6.0))
    px = col.load()
    # Soft fine grass blade micro-speckle
    for y in range(H):
        for x in range(W):
            r, g, b = px[x, y]
            j = rng.randint(-10, 10)
            px[x, y] = (max(0, min(255, r + j)), max(0, min(255, g + int(j * 1.2))), max(0, min(255, b + int(j * 0.6))))

    col = col.filter(ImageFilter.GaussianBlur(radius=0.5))
    col.save(OUT / "florida_grass_color.jpg", quality=90)


if __name__ == "__main__":
    generate_miami_beach_sand()
    generate_soft_florida_grass()
    print("GENERATED REAL MIAMI BEACH SAND & SOFT FLORIDA GRASS TEXTURES!")
