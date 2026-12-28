"""
Generates ultra-detailed 2K weathered architectural PBR textures for HENZIA Blender assets:
1. Realistic Miami Condo / Skyscraper Window Interior + Matching Glass Roughness Map (blinds, dark rooms, subtle warm lit interiors, concrete rain streaks!)
2. Realistic Ground-Floor American Retail Storefront (glass doors, display interiors, weathered fascia signage!)
3. Authentic Weathered American Billboards ('OUT OF DEPTH DIVING', 'BAYVIEW SUITES', 'LEONIDA MOTORS')
4. Weathered Florida Concrete with Subtropical Rain Streaks & Formwork Joints
"""
import math
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(r"c:\Users\Max\Documents\henziMurders\assets_raw\henzia\textures\custom_arch")
OUT.mkdir(parents=True, exist_ok=True)


def get_font(size: int, bold: bool = True):
    candidates = [
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
        r"C:\Windows\Fonts\impact.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
    ]
    for p in candidates:
        if Path(p).exists():
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def add_grime_noise(img: Image.Image, strength: int = 16, seed: int = 1):
    rng = random.Random(seed)
    px = img.load()
    w, h = img.size
    for _ in range((w * h) // 14):
        x = rng.randrange(w)
        y = rng.randrange(h)
        r, g, b = px[x, y]
        d = rng.randint(-strength, strength)
        px[x, y] = (max(0, min(255, r + d)), max(0, min(255, g + d)), max(0, min(255, b + d)))


def generate_condo_window_facade():
    """Photorealistic 1024x1024 Brickell Miami tinted glass facade (deep smoky blue-charcoal, realistic blinds, zero pastel!)."""
    W, H = 1024, 1024
    col = Image.new("RGB", (W, H), (16, 21, 28))
    rgh = Image.new("L", (W, H), 26)
    ems = Image.new("RGB", (W, H), (0, 0, 0))
    dc = ImageDraw.Draw(col)
    dr = ImageDraw.Draw(rgh)
    de = ImageDraw.Draw(ems)
    rng = random.Random(42)

    cols, rows = 8, 8
    cw, ch = W // cols, H // rows

    for ry in range(rows):
        for rx in range(cols):
            x0, y0 = rx * cw, ry * ch
            x1, y1 = x0 + cw, y0 + ch
            roll = rng.random()
            if roll > 0.90:
                # Occasional subtle warm-neutral interior room (realistic amber-white, never bright pink/orange!)
                bg = (rng.randint(108, 138), rng.randint(100, 126), rng.randint(84, 104))
                dc.rectangle([x0 + 6, y0 + 8, x1 - 6, y1 - 8], fill=bg)
                # Subtle shadowed floor/furniture bottom third
                dc.rectangle([x0 + 6, y0 + int(ch * 0.62), x1 - 6, y1 - 8], fill=(bg[0] // 2, bg[1] // 2, bg[2] // 2))
                de.rectangle([x0 + 10, y0 + 12, x1 - 10, y0 + int(ch * 0.65)], fill=(int(bg[0] * 0.42), int(bg[1] * 0.36), int(bg[2] * 0.25)))
            elif roll > 0.50:
                # Deep smoky dark architectural glass with subtle charcoal/slate blinds partially lowered
                bg = (rng.randint(18, 30), rng.randint(28, 42), rng.randint(38, 56))
                dc.rectangle([x0 + 6, y0 + 8, x1 - 6, y1 - 8], fill=bg)
                blind_h = int(ch * rng.uniform(0.16, 0.58))
                v = rng.randint(52, 86)
                blind_c = (v, v + 3, v + 7)
                for by in range(y0 + 8, y0 + 8 + blind_h, 5):
                    dc.line([(x0 + 7, by), (x1 - 7, by)], fill=blind_c, width=2)
            else:
                # Deep reflective dark-navy/slate Miami hurricane glass catching subtle blue sky glint
                bg = (rng.randint(11, 22), rng.randint(19, 34), rng.randint(28, 46))
                dc.rectangle([x0 + 6, y0 + 8, x1 - 6, y1 - 8], fill=bg)
                dc.polygon(
                    [(x0 + 8, y0 + 10), (x1 - 10, y0 + 10), (x0 + 8, y0 + int(ch * 0.58))],
                    fill=(bg[0] + 12, bg[1] + 18, bg[2] + 25),
                )

            # Dark anodized architectural mullions (matte aluminum)
            dc.rectangle([x0, y0, x1, y0 + 8], fill=(32, 35, 40))
            dc.rectangle([x0, y1 - 6, x1, y1], fill=(32, 35, 40))
            dc.rectangle([x0, y0, x0 + 6, y1], fill=(28, 31, 36))
            dc.rectangle([x1 - 6, y0, x1, y1], fill=(28, 31, 36))
            dc.line([(x0 + cw // 2, y0), (x0 + cw // 2, y1)], fill=(26, 29, 34), width=4)

            dr.rectangle([x0, y0, x1, y0 + 8], fill=215)
            dr.rectangle([x0, y1 - 6, x1, y1], fill=215)
            dr.rectangle([x0, y0, x0 + 6, y1], fill=215)
            dr.rectangle([x1 - 6, y0, x1, y1], fill=215)
            dr.line([(x0 + cw // 2, y0), (x0 + cw // 2, y1)], fill=215, width=4)

    col.save(OUT / "condo_windows_color.jpg", quality=92)
    rgh.save(OUT / "condo_windows_rough.jpg", quality=90)
    ems.save(OUT / "condo_windows_emissive.jpg", quality=88)


def generate_lobby_glass_storefront():
    """Realistic dark reflective Miami hotel & condo ground-floor lobby glazing with mullions & warm interior depth."""
    W, H = 1024, 512
    img = Image.new("RGB", (W, H), (14, 20, 26))
    d = ImageDraw.Draw(img)
    # 5 glazed structural lobby bays with subtle warm recessed ceiling lights & reflections
    bays = 5
    bw = W // bays
    for i in range(bays):
        x0 = i * bw + 10
        x1 = (i + 1) * bw - 10
        # Dark tinted glass interior depth gradient
        for y in range(20, H - 24):
            t = y / H
            r = int(14 + (1.0 - t) * 26 + (16 if i == 2 else 0))
            g = int(20 + (1.0 - t) * 28 + (12 if i == 2 else 0))
            b = int(26 + (1.0 - t) * 32 + (6 if i == 2 else 0))
            d.line([(x0, y), (x1, y)], fill=(r, g, b))
        # Subtle diagonal sunlit exterior reflection streak across glass
        d.polygon([(x0 + 12, 24), (x0 + 95, 24), (x0 + 12, 280)], fill=(38, 52, 66))
        # Subtle warm lobby pendant ceiling fixture visible inside
        d.ellipse([x0 + bw // 2 - 22, 62, x0 + bw // 2 + 22, 84], fill=(122, 102, 74))
        # Center bay double glass hotel entrance doors with brushed steel handles
        if i == 2:
            mx = (x0 + x1) // 2
            d.line([(mx, 110), (mx, H - 20)], fill=(48, 52, 58), width=6)
            d.line([(x0, 110), (x1, 110)], fill=(48, 52, 58), width=6)
            d.rectangle([mx - 18, 280, mx - 11, 355], fill=(175, 178, 182))
            d.rectangle([mx + 11, 280, mx + 18, 355], fill=(175, 178, 182))
        # Dark bronze-anodized outer mullions
        d.rectangle([i * bw, 0, i * bw + 10, H], fill=(34, 36, 40))
        d.rectangle([(i + 1) * bw - 10, 0, (i + 1) * bw, H], fill=(34, 36, 40))
    d.rectangle([0, 0, W, 20], fill=(34, 36, 40))
    d.rectangle([0, H - 24, W, H], fill=(42, 44, 48))
    add_grime_noise(img, 6, seed=91)
    img.save(OUT / "lobby_glass_storefront.jpg", quality=92)


def generate_dark_palm_bark():
    """Heavy dark fibrous horizontally-ringed Miami Royal/Date palm bark texture (GTA VI Ref #1!)."""
    W, H = 512, 512
    img = Image.new("RGB", (W, H), (56, 44, 34))
    d = ImageDraw.Draw(img)
    rng = random.Random(303)
    # Bold horizontal ringed leaf-scar notches every ~28px
    for y in range(0, H, 28):
        tone = rng.randint(44, 68)
        d.rectangle([0, y, W, y + 20], fill=(tone, int(tone * 0.80), int(tone * 0.62)))
        # Deep dark shadowed crease between bark rings
        d.rectangle([0, y + 20, W, y + 26], fill=(24, 18, 14))
        # Pale sun-bleached horizontal ridge rim
        d.line([(0, y + 1), (W, y + 1)], fill=(tone + 22, int((tone + 20) * 0.82), int((tone + 18) * 0.66)), width=2)
        # Rough vertical dark fiber strands & diamond leaf-boot scars
        for _ in range(42):
            sx = rng.randrange(W)
            sh = rng.randint(10, 24)
            v = rng.randint(20, 48)
            d.line([(sx, y), (sx + rng.randint(-3, 3), y + sh)], fill=(v, int(v * 0.78), int(v * 0.60)), width=rng.randint(1, 3))
    img = img.filter(ImageFilter.GaussianBlur(radius=0.6))
    add_grime_noise(img, 14, seed=304)
    img.save(OUT / "palm_bark_dark_color.jpg", quality=92)


def _draw_leaf(draw: ImageDraw.ImageDraw, cx: float, cy: float, ang: float, length: float, width: float, color: tuple):
    ca, sa = math.cos(ang), math.sin(ang)
    nx, ny = -sa, ca
    p0 = (cx, cy)
    p1 = (cx + ca * length * 0.35 + nx * width * 0.5, cy + sa * length * 0.35 + ny * width * 0.5)
    p2 = (cx + ca * length * 0.72 + nx * width * 0.36, cy + sa * length * 0.72 + ny * width * 0.36)
    p3 = (cx + ca * length, cy + sa * length)
    p4 = (cx + ca * length * 0.72 - nx * width * 0.36, cy + sa * length * 0.72 - ny * width * 0.36)
    p5 = (cx + ca * length * 0.35 - nx * width * 0.5, cy + sa * length * 0.35 - ny * width * 0.5)
    draw.polygon([p0, p1, p2, p3, p4, p5], fill=color)
    # Subtle darker midrib vein
    vein = (max(0, color[0] - 12), max(0, color[1] - 14), max(0, color[2] - 8), color[3])
    draw.line([p0, (cx + ca * length * 0.85, cy + sa * length * 0.85)], fill=vein, width=2)


def generate_botanical_foliage_cards():
    """Generates REAL high-res RGBA alpha-cutout leaf-branch clusters for Live Oak, Red Poinciana & Miami Hedges!"""
    specs = [
        ("foliage_oak_alpha.png", False, 190, 26, 46, 12, 22, 101),
        ("foliage_poinciana_alpha.png", True, 210, 22, 40, 10, 18, 202),
        ("foliage_hedge_alpha.png", False, 240, 24, 44, 14, 24, 303),
    ]
    for fname, red_flowers, leaf_count, min_l, max_l, min_w, max_w, seed in specs:
        S = 512
        img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        rng = random.Random(seed)
        center = (S * 0.5, S * 0.52)

        # 1. Dark woody interior twigs radiating from center
        twigs = []
        for k in range(9):
            a = (k / 9) * math.tau + rng.uniform(-0.22, 0.22)
            r = rng.uniform(S * 0.22, S * 0.40)
            p1 = (center[0] + math.cos(a) * r, center[1] + math.sin(a) * r)
            d.line([center, p1], fill=(38, 30, 22, 255), width=5)
            twigs.append((center, p1, a))

        # 2. Deep shadowed inner leaves (creates real 3D volumetric depth!)
        for _ in range(leaf_count // 2):
            _, p1, a = rng.choice(twigs)
            t = rng.uniform(0.10, 0.85)
            bx = center[0] + (p1[0] - center[0]) * t + rng.uniform(-24, 24)
            by = center[1] + (p1[1] - center[1]) * t + rng.uniform(-24, 24)
            lang = a + rng.uniform(-1.35, 1.35)
            ll = rng.uniform(min_l, max_l)
            lw = rng.uniform(min_w, max_w)
            g = rng.randint(36, 58)
            col = (int(g * 0.48), g, int(g * 0.34), 255)
            _draw_leaf(d, bx, by, lang, ll, lw, col)

        # 3. Mid-tone & sunlit Florida olive-emerald outer leaves
        for _ in range(leaf_count):
            _, p1, a = rng.choice(twigs)
            t = rng.uniform(0.28, 1.05)
            bx = center[0] + (p1[0] - center[0]) * t + rng.uniform(-34, 34)
            by = center[1] + (p1[1] - center[1]) * t + rng.uniform(-34, 34)
            # Keep inside circle with margin so alpha border never clips cleanly on quad edges!
            if math.hypot(bx - S * 0.5, by - S * 0.5) > S * 0.41:
                continue
            lang = a + rng.uniform(-1.5, 1.5)
            ll = rng.uniform(min_l, max_l)
            lw = rng.uniform(min_w, max_w)
            g = rng.randint(56, 94)
            r = int(g * rng.uniform(0.52, 0.72))
            b = int(g * rng.uniform(0.28, 0.42))
            _draw_leaf(d, bx, by, lang, ll, lw, (r, g, b, 255))

        # 4. Crimson-scarlet Royal Poinciana flower bursts (GTA VI Ref #3 exact color!)
        if red_flowers:
            for _ in range(115):
                _, p1, a = rng.choice(twigs)
                t = rng.uniform(0.35, 1.08)
                bx = center[0] + (p1[0] - center[0]) * t + rng.uniform(-36, 36)
                by = center[1] + (p1[1] - center[1]) * t + rng.uniform(-36, 36)
                if math.hypot(bx - S * 0.5, by - S * 0.5) > S * 0.42:
                    continue
                for pet in range(4):
                    pa = rng.uniform(0, math.tau)
                    pl = rng.uniform(10, 20)
                    pw = rng.uniform(7, 13)
                    red = rng.randint(165, 224)
                    grn = rng.randint(24, 52)
                    blu = rng.randint(16, 32)
                    _draw_leaf(d, bx, by, pa, pl, pw, (red, grn, blu, 255))

        img.save(OUT / fname)


def generate_weathered_concrete():
    """Weathered Florida concrete with subtle vertical rain drip streaks & architectural panel seams."""
    W, H = 1024, 1024
    img = Image.new("RGB", (W, H), (204, 198, 188))
    d = ImageDraw.Draw(img)
    rng = random.Random(77)

    for row in range(8):
        y0 = row * 128
        v = rng.randint(-8, 8)
        d.rectangle([0, y0, W, y0 + 128], fill=(202 + v, 196 + v, 186 + v))
        d.line([(0, y0), (W, y0)], fill=(154, 148, 139), width=2)
        for _ in range(28):
            sx = rng.randrange(W)
            slen = rng.randint(14, 72)
            sw = rng.randint(2, 9)
            shade = rng.randint(144, 178)
            d.rectangle([sx, y0 + 2, sx + sw, min(H, y0 + slen)], fill=(shade, shade - 5, shade - 10))
        for tx in range(64, W, 128):
            d.ellipse([tx - 3, y0 + 61, tx + 3, y0 + 67], fill=(134, 128, 120))

    img = img.filter(ImageFilter.GaussianBlur(radius=1.2))
    add_grime_noise(img, 10, seed=7)
    img.save(OUT / "weathered_concrete_color.jpg", quality=92)


def generate_billboard_textures():
    """Generates authentic weathered Florida billboards matching GTA VI references!"""
    specs = [
        (
            "billboard_diving.jpg",
            (218, 212, 200),
            (28, 38, 52),
            (178, 42, 34),
            "OUT OF DEPTH",
            "DIVING · SCUBA · CHARTERS",
            "VICE COAST MARINA · EXIT 14",
        ),
        (
            "billboard_realty.jpg",
            (22, 34, 48),
            (236, 228, 214),
            (214, 168, 82),
            "BAYVIEW SUITES",
            "WATERFRONT RESIDENCES FROM $1.4M",
            "OCEAN DRIVE · NOW LEASING",
        ),
        (
            "billboard_motors.jpg",
            (168, 32, 28),
            (244, 240, 232),
            (240, 196, 68),
            "HENZIA MOTORS",
            "EXOTIC IMPORTS · SERVICE · TUNING",
            "INTERSTATE 95 SOUTH · 2 MILES",
        ),
    ]
    f_big = get_font(104, True)
    f_mid = get_font(42, True)
    f_sub = get_font(32, False)

    for fname, bg, fg, accent, title, sub1, sub2 in specs:
        W, H = 1024, 512
        img = Image.new("RGB", (W, H), bg)
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, W, 36], fill=accent)
        d.rectangle([0, H - 72, W, H], fill=(22, 24, 28))
        d.text((54, 88), title, fill=fg, font=f_big)
        d.text((58, 224), sub1, fill=accent if bg[0] < 120 else fg, font=f_mid)
        d.text((58, H - 54), sub2, fill=(228, 224, 216), font=f_sub)
        for sx in range(128, W, 128):
            d.line([(sx, 0), (sx, H)], fill=(bg[0] // 2 + 40, bg[1] // 2 + 40, bg[2] // 2 + 40), width=2)
        add_grime_noise(img, 14, seed=len(fname))
        img.save(OUT / fname, quality=90)


def generate_retail_storefront():
    """Realistic American ground-floor strip-mall storefront with dark display glass, awning shadow & signage."""
    W, H = 1024, 512
    img = Image.new("RGB", (W, H), (186, 178, 165))
    d = ImageDraw.Draw(img)
    f_sign = get_font(54, True)
    f_small = get_font(26, True)

    d.rectangle([0, 0, W, 148], fill=(34, 39, 46))
    d.rectangle([0, 140, W, 152], fill=(182, 134, 62))
    d.text((48, 42), "VICE MARKET  ·  DELI  ·  COFFEE", fill=(238, 232, 220), font=f_sign)

    rng = random.Random(19)
    for x0 in (32, 280, 540, 770):
        w = 210
        d.rectangle([x0, 186, x0 + w, 465], fill=(18, 24, 30), outline=(48, 50, 54), width=6)
        d.rectangle([x0 + 12, 200, x0 + w - 12, 340], fill=(44 + rng.randint(0, 18), 40 + rng.randint(0, 14), 34))
        d.rectangle([x0 + 28, 235, x0 + 96, 315], fill=(176, 162, 138))
        d.text((x0 + 34, 258), "OPEN", fill=(168, 34, 30), font=f_small)
    d.rectangle([0, 465, W, H], fill=(128, 124, 118))
    add_grime_noise(img, 12, seed=29)
    img.save(OUT / "retail_storefront.jpg", quality=90)


if __name__ == "__main__":
    generate_condo_window_facade()
    generate_lobby_glass_storefront()
    generate_dark_palm_bark()
    generate_botanical_foliage_cards()
    generate_weathered_concrete()
    generate_billboard_textures()
    generate_retail_storefront()
    print("CUSTOM PHOTOREALISTIC ARCHITECTURAL + BOTANICAL TEXTURES GENERATED!")
