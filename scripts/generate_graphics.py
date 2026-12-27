import os
import math
import random
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT_DIR = r"c:\Users\Max\Documents\henziMurders\assets_raw\custom_textures"
os.makedirs(OUT_DIR, exist_ok=True)
random.seed(42)

def get_font(size):
    candidates = [
        r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\consola.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    return ImageFont.load_default()

def get_bold_font(size):
    candidates = [
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\consolab.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    return get_font(size)

def get_mono_font(size):
    candidates = [r"C:\Windows\Fonts\consola.ttf", r"C:\Windows\Fonts\lucon.ttf"]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    return get_font(size)

# 1. Code / IDE Monitor Screen
def make_code_screen():
    img = Image.new("RGB", (1024, 576), (13, 17, 23))
    d = ImageDraw.Draw(img)
    # Top bar & sidebar
    d.rectangle([0, 0, 1024, 34], fill=(22, 27, 34))
    d.rectangle([0, 34, 190, 576], fill=(17, 21, 28))
    d.rectangle([190, 420, 1024, 576], fill=(10, 14, 20))
    d.line([190, 34, 190, 576], fill=(40, 48, 60), width=2)
    d.line([190, 420, 1024, 420], fill=(40, 48, 60), width=2)

    f_sm = get_mono_font(15)
    f_xs = get_mono_font(13)
    d.text((16, 8), "HENZI_SYS // core_engine.ts", fill=(140, 180, 230), font=f_sm)
    files = ["src/", "  security/", "    auth.ts", "    cameras.ts", "    door_lock.ts", "  network/", "    broadcast.ts", "    presence.ts", "  world/", "    floor24.glb", "    lighting.ts"]
    for i, fl in enumerate(files):
        col = (88, 166, 255) if fl.strip().endswith(".ts") else (150, 160, 175)
        if "door_lock" in fl:
            d.rectangle([4, 48 + i * 26, 186, 70 + i * 26], fill=(31, 46, 68))
            col = (240, 248, 255)
        d.text((14, 50 + i * 26), fl, fill=col, font=f_xs)

    code_lines = [
        ("import { createClient } from '@supabase/supabase-js';", (255, 123, 114)),
        ("import { Floor24Security } from './cameras';", (255, 123, 114)),
        ("", (200, 200, 200)),
        ("export class SecurityController {", (121, 192, 255)),
        ("  private activeCameras = 6;", (210, 168, 255)),
        ("  private lockdownState: 'OPEN' | 'SEALED' = 'OPEN';", (210, 168, 255)),
        ("", (200, 200, 200)),
        ("  async verifyKeycard(badgeId: string, sector: number) {", (165, 214, 255)),
        ("    const clearance = await this.auditAccess(badgeId);", (230, 237, 243)),
        ("    if (sector === 24 && clearance.level >= 4) {", (255, 166, 87)),
        ("      this.emitTelemetry('SERVER_ROOM_UNLOCKED');", (126, 231, 135)),
        ("      return { granted: true, latencyMs: 14 };", (126, 231, 135)),
        ("    }", (255, 166, 87)),
        ("    this.triggerSilentAlert(badgeId, sector);", (255, 123, 114)),
        ("    return { granted: false };", (255, 123, 114)),
        ("  }", (165, 214, 255)),
        ("}", (121, 192, 255)),
    ]
    for i, (line, col) in enumerate(code_lines):
        d.text((204, 48 + i * 21), f"{i+1:2d}", fill=(80, 92, 108), font=f_xs)
        d.text((234, 48 + i * 21), line, fill=col, font=f_xs)

    term = [
        "[23:41:02] SUPABASE_REALTIME: Connected (18ms RTT)",
        "[23:41:09] CAM_GRID: 4/4 optical streams nominal",
        "[23:41:14] WARN: Unscheduled keycard swipe at SECTOR 24-E",
        "[23:41:18] POWER: Main grid stable | Backup UPS 100%",
    ]
    for i, t in enumerate(term):
        col = (255, 180, 70) if "WARN" in t else (95, 215, 145)
        d.text((208, 434 + i * 26), t, fill=col, font=f_xs)

    img.save(os.path.join(OUT_DIR, "screen_code.png"))

# 2. Corporate Analytics Dashboard
def make_finance_screen():
    img = Image.new("RGB", (1024, 576), (11, 16, 26))
    d = ImageDraw.Draw(img)
    f_hd = get_bold_font(22)
    f_md = get_font(16)
    f_sm = get_mono_font(14)

    d.rectangle([0, 0, 1024, 56], fill=(18, 26, 40))
    d.text((24, 15), "HENZI CORP  //  Q4 GLOBAL OPERATIONS", fill=(230, 240, 255), font=f_hd)
    d.rounded_rectangle([830, 14, 995, 42], radius=6, fill=(20, 75, 65), outline=(45, 212, 191))
    d.text((852, 19), "LIVE FEED  ●", fill=(94, 234, 212), font=f_sm)

    # KPI Cards
    kpis = [
        ("REVENUE (Q4)", "$48.2M", "+18.4%", (56, 189, 248)),
        ("ACTIVE NODES", "1,402", "99.98%", (52, 211, 153)),
        ("SECURITY INDEX", "LEVEL 4", "ELEVATED", (251, 191, 36)),
        ("FLOOR 24 OCCUPANCY", "12 STAFF", "NIGHT SHIFT", (248, 113, 113)),
    ]
    for i, (label, val, sub, accent) in enumerate(kpis):
        x0 = 24 + i * 246
        d.rounded_rectangle([x0, 76, x0 + 230, 184], radius=10, fill=(20, 29, 46), outline=(42, 58, 84))
        d.rectangle([x0 + 14, 92, x0 + 18, 168], fill=accent)
        d.text((x0 + 30, 90), label, fill=(148, 163, 184), font=f_sm)
        d.text((x0 + 30, 114), val, fill=(241, 245, 249), font=get_bold_font(26))
        d.text((x0 + 30, 152), sub, fill=accent, font=f_sm)

    # Chart Panel Left
    d.rounded_rectangle([24, 204, 650, 548], radius=10, fill=(17, 25, 40), outline=(40, 56, 82))
    d.text((44, 220), "NETWORK TRAFFIC & TELEMETRY", fill=(180, 200, 225), font=f_md)
    for gy in range(260, 520, 50):
        d.line([44, gy, 630, gy], fill=(30, 42, 62), width=1)
    pts1, pts2 = [], []
    for i in range(24):
        x = 50 + i * 25
        y1 = int(420 - 80 * math.sin(i * 0.35) - 35 * math.cos(i * 0.7) - i * 2.5)
        y2 = int(460 - 55 * math.cos(i * 0.28) - i * 1.6)
        pts1.append((x, max(260, min(515, y1))))
        pts2.append((x, max(260, min(515, y2))))
    d.line(pts1, fill=(56, 189, 248), width=3)
    d.line(pts2, fill=(52, 211, 153), width=3)

    # Bar panel Right
    d.rounded_rectangle([670, 204, 996, 548], radius=10, fill=(17, 25, 40), outline=(40, 56, 82))
    d.text((690, 220), "SECTOR POWER DRAW", fill=(180, 200, 225), font=f_md)
    sectors = [("RECEPTION", 0.65, (56, 189, 248)), ("BULLPEN", 0.82, (52, 211, 153)),
               ("CONF ROOM", 0.48, (129, 140, 248)), ("CEO SUITE", 0.72, (251, 191, 36)),
               ("BREAK RM", 0.54, (45, 212, 191)), ("SERVERS", 0.94, (248, 113, 113))]
    for i, (name, pct, col) in enumerate(sectors):
        yy = 266 + i * 44
        d.text((690, yy), name, fill=(160, 178, 200), font=f_sm)
        d.rounded_rectangle([795, yy + 2, 976, yy + 20], radius=4, fill=(30, 41, 59))
        d.rounded_rectangle([795, yy + 2, 795 + int(181 * pct), yy + 20], radius=4, fill=col)

    img.save(os.path.join(OUT_DIR, "screen_finance.png"))

# 3. 85" Conference Boardroom Screen
def make_conference_screen():
    img = Image.new("RGB", (1280, 720), (10, 14, 22))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 1280, 78], fill=(16, 22, 34))
    d.rectangle([0, 76, 1280, 80], fill=(212, 175, 55))
    d.text((38, 20), "HENZI CORP  |  EXECUTIVE BRIEFING  —  FLOOR 24", fill=(245, 247, 250), font=get_bold_font(30))
    d.text((1040, 28), "23:42 UTC+0", fill=(212, 175, 55), font=get_mono_font(22))

    # Left: Blueprint schematic of our ACTUAL 7-room office!
    d.rounded_rectangle([38, 108, 760, 680], radius=12, fill=(14, 21, 34), outline=(45, 65, 95), width=2)
    d.text((62, 126), "ARCHITECTURAL SECURITY SCHEMATIC — FLOOR 24", fill=(125, 211, 252), font=get_bold_font(18))
    # Map bounds mapped to [70..730, 175..640]
    def mp(x, y):
        u = (x + 13.0) / 26.0
        v = 1.0 - (y + 9.0) / 18.0
        return (int(70 + u * 660), int(175 + v * 465))

    rooms = [
        ("CONFERENCE ROOM", -13, 2.5, -3.5, 9, (30, 58, 95)),
        ("ARCHIVE", -3.5, 4.8, 3.5, 9, (40, 50, 72)),
        ("CEO SUITE", 3.5, 2.5, 13, 9, (68, 52, 34)),
        ("OPEN-PLAN BULLPEN", -13, -9, -4.5, 2.5, (28, 44, 66)),
        ("ATRIUM SPINE", -4.5, -2, 4.5, 2.5, (32, 48, 62)),
        ("RECEPTION LOBBY", -4.5, -9, 4.5, -2, (46, 38, 56)),
        ("BREAK ROOM", 4.5, -3, 13, 2.5, (28, 60, 58)),
        ("SERVER HUB", 4.5, -9, 13, -3, (22, 46, 78)),
    ]
    for name, x0, y0, x1, y1, fill in rooms:
        p0 = mp(x0, y1)
        p1 = mp(x1, y0)
        d.rectangle([p0[0], p0[1], p1[0], p1[1]], fill=fill, outline=(96, 165, 250), width=2)
        cx = (p0[0] + p1[0]) // 2
        cy = (p0[1] + p1[1]) // 2
        d.text((cx - len(name) * 4, cy - 8), name, fill=(224, 242, 254), font=get_mono_font(13))

    # Right: Strategic summary & status
    d.rounded_rectangle([786, 108, 1242, 376], radius=12, fill=(14, 21, 34), outline=(45, 65, 95), width=2)
    d.text((810, 128), "LOCKDOWN PROTOCOLS", fill=(251, 191, 36), font=get_bold_font(20))
    bullets = [
        "• Perimeter Glass: Reinforced Tempered",
        "• Elevators 1 & 2: Restricted to Floor 24",
        "• Server Vault: Keycard Audit Active",
        "• CCTV Coverage: 6 Optical Nodes Online",
        "• Emergency Exits: North & South Cores",
    ]
    for i, b in enumerate(bullets):
        d.text((810, 174 + i * 36), b, fill=(203, 213, 225), font=get_font(18))

    d.rounded_rectangle([786, 398, 1242, 680], radius=12, fill=(14, 21, 34), outline=(45, 65, 95), width=2)
    d.text((810, 418), "QUARTERLY VALUATION", fill=(52, 211, 153), font=get_bold_font(20))
    bars = [42, 58, 63, 79, 95, 118, 146]
    for i, h in enumerate(bars):
        bx = 824 + i * 56
        col = (212, 175, 55) if i == len(bars) - 1 else (56, 189, 248)
        d.rounded_rectangle([bx, 635 - h, bx + 36, 635], radius=4, fill=col)

    img.save(os.path.join(OUT_DIR, "screen_conference.png"))

# 4. CCTV Quad Monitor
def make_cctv_screen():
    img = Image.new("RGB", (1024, 576), (6, 12, 10))
    d = ImageDraw.Draw(img)
    cams = [
        (0, 0, "CAM-01 // RECEPTION LOBBY"),
        (512, 0, "CAM-02 // OPEN BULLPEN"),
        (0, 288, "CAM-03 // CONFERENCE HALL"),
        (512, 288, "CAM-04 // SERVER VAULT"),
    ]
    f = get_mono_font(16)
    for ox, oy, title in cams:
        # Subtle noisy night-vision interior silhouette
        d.rectangle([ox + 4, oy + 4, ox + 508, oy + 284], fill=(10, 24, 20), outline=(40, 120, 95), width=2)
        # Perspective corridor lines
        cx, cy = ox + 256, oy + 144
        for corner in [(ox + 8, oy + 8), (ox + 504, oy + 8), (ox + 8, oy + 280), (ox + 504, oy + 280)]:
            d.line([cx, cy, corner[0], corner[1]], fill=(22, 52, 44), width=1)
        d.rectangle([cx - 90, cy - 48, cx + 90, cy + 48], outline=(34, 78, 66), width=2)
        # Scanlines
        for sy in range(oy + 6, oy + 282, 4):
            d.line([ox + 6, sy, ox + 506, sy], fill=(8, 18, 15), width=1)
        # HUD overlay
        d.ellipse([ox + 18, oy + 18, ox + 30, oy + 30], fill=(239, 68, 68))
        d.text((ox + 38, oy + 15), "REC", fill=(239, 68, 68), font=f)
        d.text((ox + 18, oy + 250), title, fill=(110, 231, 183), font=f)
        d.text((ox + 375, oy + 15), "23:44:19", fill=(110, 231, 183), font=f)
    img.save(os.path.join(OUT_DIR, "screen_cctv.png"))

# 5. Server Rack Front Panel + Emissive Mask
def make_server_rack_textures():
    albedo = Image.new("RGB", (512, 1024), (16, 18, 22))
    emissive = Image.new("RGB", (512, 1024), (0, 0, 0))
    da = ImageDraw.Draw(albedo)
    de = ImageDraw.Draw(emissive)

    # Outer frame rails
    da.rectangle([0, 0, 32, 1024], fill=(28, 32, 38))
    da.rectangle([480, 0, 512, 1024], fill=(28, 32, 38))
    # 22 blade server units
    for u in range(22):
        y0 = 18 + u * 45
        y1 = y0 + 39
        da.rectangle([38, y0, 474, y1], fill=(24, 27, 33), outline=(45, 50, 58), width=2)
        # Drive bays & perforation vents
        for b in range(8):
            bx = 52 + b * 44
            da.rectangle([bx, y0 + 7, bx + 36, y1 - 7], fill=(14, 16, 20), outline=(38, 42, 48))
            # Tiny status LED per bay
            r = random.random()
            if r < 0.55:
                led_col = (34, 211, 238) if random.random() < 0.55 else (52, 211, 153)
            elif r < 0.68:
                led_col = (251, 191, 36)
            else:
                led_col = (25, 30, 35)
            da.rectangle([bx + 4, y0 + 10, bx + 9, y0 + 14], fill=led_col)
            if led_col != (25, 30, 35):
                de.rectangle([bx + 4, y0 + 10, bx + 9, y0 + 14], fill=led_col)
        # Power LED on right side of blade
        pcol = (56, 189, 248) if u % 3 != 0 else (74, 222, 128)
        da.ellipse([435, y0 + 14, 445, y0 + 24], fill=pcol)
        de.ellipse([435, y0 + 14, 445, y0 + 24], fill=pcol)
        if u in (4, 13):
            da.ellipse([452, y0 + 14, 462, y0 + 24], fill=(248, 113, 113))
            de.ellipse([452, y0 + 14, 462, y0 + 24], fill=(248, 113, 113))

    albedo.save(os.path.join(OUT_DIR, "server_rack_albedo.png"))
    emissive.save(os.path.join(OUT_DIR, "server_rack_emissive.png"))

# 6. Night Skyscraper Facade (Photorealistic High-Density Manhattan/Tokyo Office Tower Windows)
def make_skyline_textures():
    albedo = Image.new("RGB", (1024, 1024), (8, 12, 20))
    emissive = Image.new("RGB", (1024, 1024), (0, 0, 0))
    da = ImageDraw.Draw(albedo)
    de = ImageDraw.Draw(emissive)

    floors = 54
    cols = 28
    fw = 1024 / cols
    fh = 1024 / floors
    for fl in range(floors):
        # Realistic architectural floor clusters (mechanical dark floors, lit corporate suites, empty night floors)
        if fl % 18 == 0:
            floor_lit_prob = 0.04
        else:
            floor_lit_prob = random.choice([0.08, 0.16, 0.28, 0.48, 0.65])
        warmth = random.choice([
            (255, 214, 148),
            (255, 232, 188),
            (170, 210, 255),
            (215, 232, 252),
            (255, 196, 130),
        ])
        for c in range(cols):
            x0 = int(c * fw + 4)
            y0 = int(fl * fh + 4)
            x1 = int((c + 1) * fw - 4)
            y1 = int((fl + 1) * fh - 3)
            if random.random() < floor_lit_prob:
                br = random.uniform(0.35, 0.95)
                col = tuple(int(v * br) for v in warmth)
                da.rectangle([x0, y0, x1, y1], fill=col)
                de.rectangle([x0, y0, x1, y1], fill=col)
                # Subtle dark vertical mullion inside each office bay
                mx = (x0 + x1) // 2
                da.line([mx, y0, mx, y1], fill=(12, 16, 24), width=1)
                de.line([mx, y0, mx, y1], fill=(0, 0, 0), width=1)
            else:
                da.rectangle([x0, y0, x1, y1], fill=(11, 16, 26))
    albedo.save(os.path.join(OUT_DIR, "skyline_albedo.png"))
    emissive.save(os.path.join(OUT_DIR, "skyline_emissive.png"))

# 7. Illuminated EXIT sign
def make_exit_sign():
    img = Image.new("RGB", (512, 200), (8, 32, 22))
    d = ImageDraw.Draw(img)
    d.rectangle([10, 10, 502, 190], fill=(14, 110, 62), outline=(120, 255, 180), width=6)
    d.text((130, 42), "EXIT", fill=(235, 255, 245), font=get_bold_font(102))
    img.save(os.path.join(OUT_DIR, "exit_sign.png"))

# 8. Luxury Abstract Modern Gallery Art (3 variations)
def make_art():
    palettes = [
        ("art_1.png", (22, 25, 32), [(205, 165, 85), (42, 68, 88), (235, 228, 212), (165, 72, 52)]),
        ("art_2.png", (236, 232, 224), [(26, 36, 52), (186, 144, 72), (62, 112, 118), (44, 48, 56)]),
        ("art_3.png", (18, 22, 28), [(56, 142, 168), (212, 170, 92), (240, 238, 232), (82, 46, 58)]),
    ]
    for fname, bg, cols in palettes:
        img = Image.new("RGB", (768, 512), bg)
        d = ImageDraw.Draw(img)
        # Architectural geometric blocks + circles + fine gold lines
        d.rectangle([60, 55, 380, 455], fill=cols[1])
        d.ellipse([260, 90, 620, 450], fill=cols[0])
        d.rectangle([420, 140, 710, 360], fill=cols[2])
        d.polygon([(120, 420), (350, 120), (490, 420)], fill=cols[3])
        for k in range(6):
            y = 80 + k * 65
            d.line([40, y, 728, y], fill=cols[0], width=3)
        img = img.filter(ImageFilter.GaussianBlur(radius=0.8))
        img.save(os.path.join(OUT_DIR, fname))

# 9. Vending Machine Front
def make_vending_front():
    img = Image.new("RGB", (512, 1024), (24, 28, 36))
    d = ImageDraw.Draw(img)
    colors = [(220, 45, 45), (38, 130, 230), (35, 185, 105), (240, 170, 30), (160, 70, 210), (235, 235, 240)]
    for row in range(6):
        ry = 45 + row * 145
        d.rectangle([26, ry, 486, ry + 125], fill=(32, 38, 48), outline=(70, 82, 98), width=2)
        d.rectangle([26, ry + 112, 486, ry + 125], fill=(195, 200, 210))
        for col in range(6):
            cx = 42 + col * 72
            c = colors[(row * 3 + col) % len(colors)]
            d.rounded_rectangle([cx, ry + 26, cx + 52, ry + 110], radius=8, fill=c, outline=(255, 255, 255), width=2)
            d.rectangle([cx + 6, ry + 54, cx + 46, ry + 76], fill=(250, 250, 250))
    img.save(os.path.join(OUT_DIR, "vending_front.png"))

# 10. Whiteboard with Strategy Diagrams
def make_whiteboard():
    img = Image.new("RGB", (1024, 512), (236, 240, 244))
    d = ImageDraw.Draw(img)
    f = get_bold_font(22)
    f_sm = get_font(16)
    d.text((36, 26), "Q4 SECURITY AUDIT & FLOOR 24 ARCHITECTURE", fill=(30, 45, 70), font=f)
    d.line([36, 60, 620, 60], fill=(30, 90, 180), width=3)
    boxes = [(60, 110, 240, 190, "LOBBY ACCESS"), (320, 110, 520, 190, "SERVER VAULT"),
             (600, 110, 820, 190, "CCTV GRID"), (320, 270, 540, 350, "BACKUP UPS")]
    for x0, y0, x1, y1, txt in boxes:
        d.rounded_rectangle([x0, y0, x1, y1], radius=8, outline=(35, 85, 165), width=4)
        d.text((x0 + 18, y0 + 28), txt, fill=(25, 35, 55), font=f_sm)
    d.line([240, 150, 320, 150], fill=(200, 45, 45), width=4)
    d.line([520, 150, 600, 150], fill=(200, 45, 45), width=4)
    d.line([420, 190, 420, 270], fill=(35, 140, 85), width=4)
    # Sticky notes
    for i, sc in enumerate([(253, 224, 71), (251, 146, 60), (134, 239, 172), (147, 197, 253)]):
        sx = 680 + (i % 2) * 120
        sy = 250 + (i // 2) * 110
        d.rectangle([sx, sy, sx + 96, sy + 92], fill=sc, outline=(180, 180, 180))
        d.line([sx + 10, sy + 24, sx + 82, sy + 24], fill=(60, 60, 60), width=2)
        d.line([sx + 10, sy + 42, sx + 72, sy + 42], fill=(60, 60, 60), width=2)
    img.save(os.path.join(OUT_DIR, "whiteboard.png"))

# 11. Elevator LED Floor Indicator
def make_elevator_panel():
    img = Image.new("RGB", (256, 128), (10, 10, 12))
    d = ImageDraw.Draw(img)
    d.rectangle([6, 6, 250, 122], fill=(14, 14, 18), outline=(60, 60, 68), width=3)
    d.text((48, 20), "24  ▲", fill=(255, 185, 65), font=get_bold_font(66))
    img.save(os.path.join(OUT_DIR, "elevator_led.png"))

make_code_screen()
make_finance_screen()
make_conference_screen()
make_cctv_screen()
make_server_rack_textures()
make_skyline_textures()
make_exit_sign()
make_art()
make_vending_front()
make_whiteboard()
make_elevator_panel()
print("ALL CUSTOM GRAPHICS GENERATED IN:", OUT_DIR)
