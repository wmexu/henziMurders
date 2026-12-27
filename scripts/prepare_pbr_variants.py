import os
from PIL import Image, ImageEnhance, ImageDraw

TEX_DIR = r"c:\Users\Max\Documents\henziMurders\assets_raw\textures"
OUT_DIR = r"c:\Users\Max\Documents\henziMurders\assets_raw\custom_textures"
os.makedirs(OUT_DIR, exist_ok=True)

def tint_texture(src_rel, out_name, tint_rgb, brightness=1.0, contrast=1.0, sat=1.0):
    path = os.path.join(TEX_DIR, src_rel)
    img = Image.open(path).convert("RGB")
    if sat != 1.0:
        img = ImageEnhance.Color(img).enhance(sat)
    if contrast != 1.0:
        img = ImageEnhance.Contrast(img).enhance(contrast)
    if brightness != 1.0:
        img = ImageEnhance.Brightness(img).enhance(brightness)
    r, g, b = img.split()
    r = r.point(lambda v: min(255, int(v * tint_rgb[0])))
    g = g.point(lambda v: min(255, int(v * tint_rgb[1])))
    b = b.point(lambda v: min(255, int(v * tint_rgb[2])))
    out = Image.merge("RGB", (r, g, b))
    out.save(os.path.join(OUT_DIR, out_name), quality=92)
    print("Created:", out_name)

# 1. Dark luxury Nero Marquina-style reception marble
tint_texture("marble_01/Diffuse.jpg", "marble_dark_diff.jpg", (0.28, 0.29, 0.32), brightness=0.85, contrast=1.35, sat=0.3)

# 2. Clean warm ivory reception desk marble
tint_texture("marble_01/Diffuse.jpg", "marble_light_diff.jpg", (0.94, 0.92, 0.88), brightness=1.08, contrast=1.15, sat=0.35)

# 3. Corporate charcoal-slate woven carpet tiles (built from fabric_pattern_07 Rough/AO woven fiber!)
base_carp = Image.open(os.path.join(TEX_DIR, "fabric_pattern_07/Rough.jpg")).convert("L")
base_carp = ImageEnhance.Contrast(base_carp).enhance(1.6)
w, h = base_carp.size
carp_rgb = Image.merge("RGB", (
    base_carp.point(lambda v: int(34 + (v / 255.0) * 30)),
    base_carp.point(lambda v: int(38 + (v / 255.0) * 34)),
    base_carp.point(lambda v: int(46 + (v / 255.0) * 38)),
))
# Add subtle modular 2x2 carpet tile seams & subtle directional sheen variation
d = ImageDraw.Draw(carp_rgb)
for x in (0, w // 2):
    d.line([x, 0, x, h], fill=(24, 27, 34), width=3)
for y in (0, h // 2):
    d.line([0, y, w, y], fill=(24, 27, 34), width=3)
carp_rgb.save(os.path.join(OUT_DIR, "carpet_office_diff.jpg"), quality=92)
print("Created: carpet_office_diff.jpg")

# 4. Warm architectural light-grey drywall
tint_texture("white_plaster_02/Diffuse.jpg", "wall_warm_grey_diff.jpg", (0.85, 0.84, 0.81), brightness=0.96, contrast=1.05, sat=0.35)

# 5. Deep slate architectural accent wall
tint_texture("plaster_grey_04/Diffuse.jpg", "wall_slate_accent_diff.jpg", (0.34, 0.38, 0.44), brightness=0.72, contrast=1.15, sat=0.35)

# 6. Rich executive dark smoked walnut
tint_texture("smoked_walnut_veneer/Diffuse.jpg", "walnut_rich_diff.jpg", (0.78, 0.68, 0.58), brightness=0.88, contrast=1.18, sat=1.15)

# 7. Dark anti-static server room rubber tile floor
tint_texture("rubber_tiles/Diffuse.jpg", "server_floor_diff.jpg", (0.36, 0.40, 0.47), brightness=0.68, contrast=1.25, sat=0.35)

# 8. Acoustic drop ceiling crisp warm-white
tint_texture("ceiling_interior/Diffuse.jpg", "ceiling_acoustic_diff.jpg", (0.90, 0.90, 0.89), brightness=1.05, contrast=1.08, sat=0.25)

# 9. Dark charcoal anodized aluminum / steel
tint_texture("metal_plate_02/Diffuse.jpg", "metal_dark_diff.jpg", (0.24, 0.26, 0.30), brightness=0.72, contrast=1.1, sat=0.2)

# 10. Clean brushed stainless steel
tint_texture("metal_plate_02/Diffuse.jpg", "metal_steel_diff.jpg", (0.82, 0.84, 0.87), brightness=1.12, contrast=0.95, sat=0.1)

# 11. Warm architectural beige cubicle acoustic fabric (from fabric_pattern_07)
cub_rgb = Image.merge("RGB", (
    base_carp.point(lambda v: int(76 + (v / 255.0) * 36)),
    base_carp.point(lambda v: int(80 + (v / 255.0) * 38)),
    base_carp.point(lambda v: int(88 + (v / 255.0) * 40)),
))
cub_rgb.save(os.path.join(OUT_DIR, "cubicle_fabric_diff.jpg"), quality=92)
print("Created: cubicle_fabric_diff.jpg")

print("ALL PBR VARIANTS READY!")
