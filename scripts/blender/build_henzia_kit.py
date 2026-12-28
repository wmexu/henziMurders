"""
HENZIA — AAA Modular Open-World Asset Kit Builder for Blender 5.3.1
Run inside live Blender via MCP (NEVER calls read_factory_settings).
Builds photorealistic PBR architectural buildings, Miami Art Deco hotels,
luxury pool villas, neon gas station, sculpted palm trees, cable-stayed bridge pylon,
highway gantry, traffic signals, and optimizes real Poly Haven photoscanned props.
Exports Draco-compressed .glb files directly to public/models/henzia/ AND renders
a high-res studio verification sheet for visual inspection.
"""
import math
import os
import random
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = Path(r"c:\Users\Max\Documents\henziMurders")
RAW_TEX = ROOT / "assets_raw" / "henzia" / "textures"
RAW_PH = ROOT / "assets_raw" / "henzia" / "ph_models"
OUT_DIR = ROOT / "public" / "models" / "henzia"
PREVIEW_DIR = ROOT / "public" / "previews" / "henzia"
OUT_DIR.mkdir(parents=True, exist_ok=True)
PREVIEW_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene():
    """Safely clears all objects/meshes/materials WITHOUT read_factory_settings (keeps MCP alive!)."""
    if bpy.ops.object.mode_set.poll():
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        if col != bpy.context.scene.collection:
            bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img)
    for light in list(bpy.data.lights):
        bpy.data.lights.remove(light)
    for cam in list(bpy.data.cameras):
        bpy.data.cameras.remove(cam)


def find_tex(folder: str, keywords: list[str]) -> Path | None:
    d = RAW_TEX / folder
    if not d.exists():
        return None
    for p in d.iterdir():
        if p.is_file() and p.suffix.lower() in (".jpg", ".png", ".jpeg"):
            low = p.name.lower()
            if all(k.lower() in low for k in keywords):
                return p
    return None


def load_image_cached(path: Path, colorspace: str = "sRGB"):
    key = path.name
    if key in bpy.data.images:
        img = bpy.data.images[key]
    else:
        img = bpy.data.images.load(str(path), check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img


def make_pbr_mat(
    name: str,
    tex_folder: str | None = None,
    base_color=(0.75, 0.75, 0.75, 1.0),
    roughness: float = 0.5,
    metallic: float = 0.0,
    coat: float = 0.0,
    emission_color=None,
    emission_strength: float = 0.0,
    uv_scale=(1.0, 1.0),
    tint=None,
    alpha: float = 1.0,
):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (260, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
    if emission_color is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = emission_color
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    if tex_folder:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        tc.location = (-780, 0)
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.location = (-580, 0)
        mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

        col_p = find_tex(tex_folder, ["color"]) or find_tex(tex_folder, ["diffuse"])
        if col_p:
            t_col = nt.nodes.new("ShaderNodeTexImage")
            t_col.location = (-300, 260)
            t_col.image = load_image_cached(col_p, "sRGB")
            nt.links.new(mp.outputs["Vector"], t_col.inputs["Vector"])
            if tint is not None:
                # Blend bright architectural pastel tint over plaster micro-grain without muddying albedo
                mix = nt.nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MIX"
                mix.inputs["Factor"].default_value = 0.82
                mix.inputs["B"].default_value = tint
                mix.location = (0, 260)
                nt.links.new(t_col.outputs["Color"], mix.inputs["A"])
                nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
            else:
                nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])

        rough_p = find_tex(tex_folder, ["rough"])
        if rough_p:
            t_r = nt.nodes.new("ShaderNodeTexImage")
            t_r.location = (-300, -40)
            t_r.image = load_image_cached(rough_p, "Non-Color")
            nt.links.new(mp.outputs["Vector"], t_r.inputs["Vector"])
            nt.links.new(t_r.outputs["Color"], bsdf.inputs["Roughness"])

        met_p = find_tex(tex_folder, ["metal"])
        if met_p:
            t_m = nt.nodes.new("ShaderNodeTexImage")
            t_m.location = (-300, -280)
            t_m.image = load_image_cached(met_p, "Non-Color")
            nt.links.new(mp.outputs["Vector"], t_m.inputs["Vector"])
            nt.links.new(t_m.outputs["Color"], bsdf.inputs["Metallic"])

        nor_p = find_tex(tex_folder, ["normalgl"]) or find_tex(tex_folder, ["nor_gl"])
        if nor_p:
            t_n = nt.nodes.new("ShaderNodeTexImage")
            t_n.location = (-300, -520)
            t_n.image = load_image_cached(nor_p, "Non-Color")
            nt.links.new(mp.outputs["Vector"], t_n.inputs["Vector"])
            nm = nt.nodes.new("ShaderNodeNormalMap")
            nm.location = (0, -440)
            nm.inputs["Strength"].default_value = 0.85
            nt.links.new(t_n.outputs["Color"], nm.inputs["Color"])
            nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def apply_box_uv(obj, tile_size: float = 4.0):
    """Triplanar box-projection UV mapping at exact real-world meter scale (zero stretching!)."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()
    inv = 1.0 / max(0.05, tile_size)
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            v = loop.vert.co
            if az >= ax and az >= ay:
                u, w = v.x * inv, v.y * inv
            elif ax >= ay and ax >= az:
                u, w = v.y * inv, v.z * inv
            else:
                u, w = v.x * inv, v.z * inv
            loop[uv_layer].uv = (u, w)
    bm.to_mesh(me)
    bm.free()


def add_mesh_box(name, size, loc, mat, rot=(0, 0, 0), bevel_width=0.0, tile_size=4.0, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel_width > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_width,
            segments=2,
            affect="EDGES",
            clamp_overlap=True,
        )
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    apply_box_uv(obj, tile_size)
    if parent:
        obj.parent = parent
    return obj


def add_mesh_cylinder(name, radius, depth, segments, loc, mat, rot=(0, 0, 0), tile_size=4.0, parent=None, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius if r2 is None else r2,
        depth=depth,
    )
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    apply_box_uv(obj, tile_size)
    for p in me.polygons:
        p.use_smooth = True
    if parent:
        obj.parent = parent
    return obj


def build_shared_materials():
    """Creates rich PBR studio material palette using real downloaded AmbientCG & Poly Haven maps."""
    return {
        "facade_dark_glass": make_pbr_mat("FacadeDarkGlass", "Facade021A", base_color=(0.14, 0.20, 0.28, 1), roughness=0.14, metallic=0.65, coat=0.8),
        "facade_stone_glass": make_pbr_mat("FacadeStoneGlass", "Facade022A", base_color=(0.68, 0.65, 0.60, 1), roughness=0.32, metallic=0.25, coat=0.4),
        "facade_silver_tower": make_pbr_mat("FacadeSilverTower", "Facade023A", base_color=(0.50, 0.58, 0.66, 1), roughness=0.18, metallic=0.72, coat=0.75),
        "facade_miami_condo": make_pbr_mat("FacadeMiamiCondo", "Facade024A", base_color=(0.74, 0.78, 0.82, 1), roughness=0.22, metallic=0.45, coat=0.6),
        "facade_artdeco": make_pbr_mat("FacadeArtDeco", "Facade025A", base_color=(0.82, 0.75, 0.64, 1), roughness=0.38, metallic=0.20, coat=0.3),
        "concrete_arch": make_pbr_mat("ConcreteArch", "concrete_floor_worn_001", base_color=(0.76, 0.75, 0.72, 1), roughness=0.66, metallic=0.04, tint=(0.74, 0.73, 0.70, 1)),
        "concrete_white": make_pbr_mat("ConcreteWhite", "painted_plaster_wall", base_color=(0.94, 0.92, 0.88, 1), roughness=0.48, metallic=0.02, tint=(0.94, 0.92, 0.88, 1)),
        "plaster_coral": make_pbr_mat("PlasterCoral", "painted_plaster_wall", base_color=(0.98, 0.74, 0.68, 1), roughness=0.50, tint=(0.98, 0.74, 0.68, 1)),
        "plaster_mint": make_pbr_mat("PlasterMint", "painted_plaster_wall", base_color=(0.66, 0.92, 0.88, 1), roughness=0.50, tint=(0.68, 0.93, 0.89, 1)),
        "plaster_cream": make_pbr_mat("PlasterCream", "painted_plaster_wall", base_color=(0.96, 0.91, 0.81, 1), roughness=0.48, tint=(0.96, 0.91, 0.81, 1)),
        "brick_urban": make_pbr_mat("BrickUrban", "red_brick_03", base_color=(0.62, 0.34, 0.26, 1), roughness=0.78),
        "steel_dark": make_pbr_mat("SteelDark", None, base_color=(0.10, 0.11, 0.13, 1), roughness=0.28, metallic=0.88, coat=0.3),
        "steel_brushed": make_pbr_mat("SteelBrushed", None, base_color=(0.68, 0.71, 0.75, 1), roughness=0.26, metallic=0.92),
        "brass_gold": make_pbr_mat("BrassGold", None, base_color=(0.82, 0.66, 0.34, 1), roughness=0.24, metallic=0.95),
        "glass_reflective": make_pbr_mat("GlassReflective", None, base_color=(0.06, 0.14, 0.22, 1), roughness=0.04, metallic=0.35, coat=1.0),
        "glass_balcony": make_pbr_mat("GlassBalcony", None, base_color=(0.12, 0.30, 0.38, 1), roughness=0.06, metallic=0.25, coat=0.9, alpha=0.65),
        "wood_cedar": make_pbr_mat("WoodCedar", None, base_color=(0.44, 0.26, 0.14, 1), roughness=0.52, metallic=0.02),
        "roof_gravel": make_pbr_mat("RoofGravel", "asphalt_02", base_color=(0.24, 0.24, 0.25, 1), roughness=0.88),
        "glow_warm_lobby": make_pbr_mat("GlowWarmLobby", None, base_color=(1.0, 0.88, 0.68, 1), roughness=0.15, emission_color=(1.0, 0.78, 0.45, 1), emission_strength=2.6),
        "glow_cool_office": make_pbr_mat("GlowCoolOffice", None, base_color=(0.78, 0.90, 1.0, 1), roughness=0.15, emission_color=(0.70, 0.86, 1.0, 1), emission_strength=2.0),
        "neon_pink": make_pbr_mat("NeonPink", None, base_color=(1.0, 0.25, 0.62, 1), roughness=0.1, emission_color=(1.0, 0.18, 0.55, 1), emission_strength=5.5),
        "neon_cyan": make_pbr_mat("NeonCyan", None, base_color=(0.15, 0.95, 1.0, 1), roughness=0.1, emission_color=(0.10, 0.92, 1.0, 1), emission_strength=5.5),
        "neon_amber": make_pbr_mat("NeonAmber", None, base_color=(1.0, 0.62, 0.12, 1), roughness=0.1, emission_color=(1.0, 0.52, 0.08, 1), emission_strength=4.8),
        "neon_red": make_pbr_mat("NeonRed", None, base_color=(1.0, 0.14, 0.12, 1), roughness=0.1, emission_color=(1.0, 0.10, 0.08, 1), emission_strength=5.0),
        "neon_green": make_pbr_mat("NeonGreen", None, base_color=(0.12, 1.0, 0.42, 1), roughness=0.1, emission_color=(0.10, 1.0, 0.35, 1), emission_strength=4.5),
        "pool_water": make_pbr_mat("PoolWater", None, base_color=(0.06, 0.74, 0.86, 1), roughness=0.05, metallic=0.1, coat=1.0, emission_color=(0.04, 0.62, 0.78, 1), emission_strength=1.5),
        "sign_green": make_pbr_mat("SignGreen", None, base_color=(0.04, 0.34, 0.18, 1), roughness=0.35, metallic=0.15, coat=0.5),
        "sign_white": make_pbr_mat("SignWhite", None, base_color=(0.95, 0.96, 0.97, 1), roughness=0.25, emission_color=(0.95, 0.96, 1.0, 1), emission_strength=1.1),
        "palm_bark": make_pbr_mat("PalmBark", "Bark012", base_color=(0.36, 0.29, 0.23, 1), roughness=0.88),
        "palm_frond_dark": make_pbr_mat("PalmFrondDark", None, base_color=(0.13, 0.34, 0.11, 1), roughness=0.44, metallic=0.02, coat=0.15),
        "palm_frond_sun": make_pbr_mat("PalmFrondSun", None, base_color=(0.24, 0.48, 0.15, 1), roughness=0.38, metallic=0.02, coat=0.20),
        "coconut": make_pbr_mat("Coconut", None, base_color=(0.32, 0.21, 0.11, 1), roughness=0.72),
    }


def export_group_glb(objects: list, filename: str, join_meshes: bool = True):
    """Joins meshes into 1 multi-material draw call and exports Draco-compressed GLB."""
    meshes = [o for o in objects if o.type == "MESH"]
    if join_meshes and len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
        export_targets = [meshes[0]]
    else:
        export_targets = objects

    bpy.ops.object.select_all(action="DESELECT")
    for o in export_targets:
        o.select_set(True)
    if export_targets:
        bpy.context.view_layer.objects.active = export_targets[0]
    out_path = str(OUT_DIR / filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=78,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    kb = (OUT_DIR / filename).stat().st_size // 1024
    print(f"  EXPORTED {filename} ({kb} KB)")
    return kb


# ==============================================================================
# 1. TOWER APEX — 74m Flagship Chamfered Glass & Steel Skyscraper (Downtown Hero)
# ==============================================================================
def build_tower_apex(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Stepped granite podium + glowing double-height glass lobby
    objs.append(add_mesh_box("Apex_Plinth", (26, 26, 0.9), (ox, oy, oz + 0.45), mats["concrete_arch"], bevel_width=0.12, tile_size=4))
    objs.append(add_mesh_box("Apex_LobbyGlow", (20.4, 20.4, 7.6), (ox, oy, oz + 4.7), mats["glow_warm_lobby"], tile_size=4))
    objs.append(add_mesh_box("Apex_LobbyGlass", (21.6, 21.6, 8.0), (ox, oy, oz + 4.9), mats["glass_reflective"], tile_size=4))
    # Perimeter structural lobby columns
    for sx in (-11.2, -5.6, 0.0, 5.6, 11.2):
        for sy in (-11.2, 11.2):
            objs.append(add_mesh_box(f"Apex_Col_{sx}_{sy}", (0.85, 0.85, 8.4), (ox + sx, oy + sy, oz + 5.1), mats["steel_dark"], bevel_width=0.06))
    for sy in (-5.6, 0.0, 5.6):
        for sx in (-11.2, 11.2):
            objs.append(add_mesh_box(f"Apex_ColS_{sx}_{sy}", (0.85, 0.85, 8.4), (ox + sx, oy + sy, oz + 5.1), mats["steel_dark"], bevel_width=0.06))
    # Cantilevered entrance marquee + warm downlight strip
    objs.append(add_mesh_box("Apex_Marquee", (12.0, 4.4, 0.45), (ox, oy - 13.0, oz + 5.0), mats["steel_dark"], bevel_width=0.06))
    objs.append(add_mesh_box("Apex_MarqueeLight", (10.6, 0.3, 0.14), (ox, oy - 14.9, oz + 4.82), mats["neon_amber"]))

    # Main chamfered octagonal shaft (Lower tier: 9m -> 46m)
    objs.append(add_mesh_box("Apex_ShaftLower", (20.5, 20.5, 37.0), (ox, oy, oz + 27.5), mats["facade_dark_glass"], bevel_width=2.4, tile_size=11.0))
    # Horizontal brushed-steel floor spandrels & mechanical sky-terrace at z=46m
    for fz in range(13, 46, 4):
        objs.append(add_mesh_box(f"Apex_Ring_{fz}", (21.2, 21.2, 0.38), (ox, oy, oz + fz), mats["steel_brushed"], bevel_width=0.08))
    # Vertical corner structural fins flush with lower shaft (z=9..46m)
    for sx in (-10.35, 10.35):
        for sy in (-4.5, 4.5):
            objs.append(add_mesh_box(f"Apex_FinX_{sx}_{sy}", (0.55, 0.65, 37.2), (ox + sx, oy + sy, oz + 27.6), mats["steel_brushed"], bevel_width=0.05))
            objs.append(add_mesh_box(f"Apex_FinY_{sx}_{sy}", (0.65, 0.55, 37.2), (ox + sy, oy + sx, oz + 27.6), mats["steel_brushed"], bevel_width=0.05))
    # Sleeker upper structural fins flush with upper shaft (z=49..69.5m)
    for sx in (-8.3, 8.3):
        for sy in (-3.4, 3.4):
            objs.append(add_mesh_box(f"Apex_UFinX_{sx}_{sy}", (0.42, 0.48, 20.4), (ox + sx, oy + sy, oz + 59.5), mats["steel_brushed"], bevel_width=0.04))
            objs.append(add_mesh_box(f"Apex_UFinY_{sx}_{sy}", (0.48, 0.42, 20.4), (ox + sy, oy + sx, oz + 59.5), mats["steel_brushed"], bevel_width=0.04))

    # Sky-garden setback terrace + glowing penthouse band
    objs.append(add_mesh_box("Apex_MidTerrace", (21.6, 21.6, 1.4), (ox, oy, oz + 46.7), mats["concrete_white"], bevel_width=0.14))
    objs.append(add_mesh_box("Apex_MidGlow", (17.2, 17.2, 2.2), (ox, oy, oz + 48.5), mats["glow_cool_office"]))
    # Upper tapered tower (49m -> 69m)
    objs.append(add_mesh_box("Apex_ShaftUpper", (16.4, 16.4, 20.0), (ox, oy, oz + 59.5), mats["facade_silver_tower"], bevel_width=2.0, tile_size=10.0))
    # Glowing architectural crown fins + rooftop helipad & spires
    objs.append(add_mesh_box("Apex_CrownRim", (17.2, 17.2, 1.1), (ox, oy, oz + 70.0), mats["steel_dark"], bevel_width=0.12))
    objs.append(add_mesh_box("Apex_CrownNeon", (17.45, 17.45, 0.32), (ox, oy, oz + 70.35), mats["neon_cyan"]))
    objs.append(add_mesh_cylinder("Apex_Helipad", 5.2, 0.35, 24, (ox, oy, oz + 70.75), mats["roof_gravel"]))
    objs.append(add_mesh_cylinder("Apex_HeliRing", 4.6, 0.08, 24, (ox, oy, oz + 70.96), mats["neon_amber"]))
    objs.append(add_mesh_cylinder("Apex_Spire1", 0.32, 14.0, 12, (ox + 5.6, oy + 5.6, oz + 77.5), mats["steel_brushed"], r2=0.06))
    objs.append(add_mesh_cylinder("Apex_Beacon1", 0.24, 0.32, 10, (ox + 5.6, oy + 5.6, oz + 84.7), mats["neon_red"]))
    objs.append(add_mesh_cylinder("Apex_Spire2", 0.24, 10.0, 12, (ox - 5.6, oy + 5.6, oz + 75.5), mats["steel_brushed"], r2=0.05))
    return objs


# ==============================================================================
# 2. TOWER OCEAN CONDO — 56m Miami Brickell Curved-Balcony Waterfront Tower
# ==============================================================================
def build_tower_ocean_condo(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Podium with recessed sunlit colonnade & glowing lobby
    objs.append(add_mesh_box("Condo_Podium", (24, 20, 6.2), (ox, oy, oz + 3.1), mats["concrete_white"], bevel_width=0.16, tile_size=5))
    objs.append(add_mesh_box("Condo_LobbyGlow", (18, 16, 4.8), (ox, oy, oz + 2.8), mats["glow_warm_lobby"]))
    objs.append(add_mesh_box("Condo_Porte", (10, 5.2, 0.45), (ox, oy - 12.2, oz + 4.8), mats["concrete_white"], bevel_width=0.1))
    objs.append(add_mesh_cylinder("Condo_PColL", 0.38, 4.8, 14, (ox - 4.2, oy - 14.1, oz + 2.4), mats["concrete_white"]))
    objs.append(add_mesh_cylinder("Condo_PColR", 0.38, 4.8, 14, (ox + 4.2, oy - 14.1, oz + 2.4), mats["concrete_white"]))

    # Core glass tower
    objs.append(add_mesh_box("Condo_Core", (17.2, 14.0, 48.0), (ox, oy, oz + 30.2), mats["facade_miami_condo"], bevel_width=1.4, tile_size=9.5))

    # Iconic Miami waving wrap-around white concrete balconies + glass balustrades!
    for i in range(13):
        fz = 7.4 + i * 3.55
        wave = math.sin(i * 0.55) * 1.15
        bw = 20.4 + wave
        bd = 17.2 - wave * 0.5
        objs.append(add_mesh_box(f"Condo_Slab_{i}", (bw, bd, 0.42), (ox, oy, oz + fz), mats["concrete_white"], bevel_width=0.18, tile_size=6))
        objs.append(add_mesh_box(f"Condo_Rail_{i}", (bw - 0.15, bd - 0.15, 0.95), (ox, oy, oz + fz + 0.68), mats["glass_balcony"], bevel_width=0.14))

    # Rooftop luxury penthouse pergola + glowing turquoise rooftop pool!
    objs.append(add_mesh_box("Condo_RoofDeck", (20.8, 17.6, 0.8), (ox, oy, oz + 54.6), mats["concrete_white"], bevel_width=0.14))
    objs.append(add_mesh_box("Condo_Penthouse", (11.0, 8.5, 4.2), (ox - 2.5, oy + 2.0, oz + 57.1), mats["glass_reflective"], bevel_width=0.12))
    objs.append(add_mesh_box("Condo_RoofPool", (7.5, 4.2, 0.3), (ox + 4.5, oy - 4.0, oz + 55.05), mats["pool_water"]))
    objs.append(add_mesh_box("Condo_Pergola", (13.0, 10.0, 0.35), (ox - 2.0, oy + 1.5, oz + 59.4), mats["wood_cedar"], bevel_width=0.06))
    objs.append(add_mesh_box("Condo_CrownLight", (20.9, 17.7, 0.22), (ox, oy, oz + 54.9), mats["neon_amber"]))
    return objs


# ==============================================================================
# 3. TOWER ART DECO SPIRE — 64m Terraced Limestone & Brass Landmark Tower
# ==============================================================================
def build_tower_artdeco(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Grand base with vertical brass piers & warm arched lobby
    objs.append(add_mesh_box("Deco_Base", (23, 23, 12.0), (ox, oy, oz + 6.0), mats["facade_artdeco"], bevel_width=0.35, tile_size=10.0))
    objs.append(add_mesh_box("Deco_Lobby", (12, 23.4, 6.5), (ox, oy, oz + 3.4), mats["glow_warm_lobby"]))
    objs.append(add_mesh_box("Deco_BaseCornice", (24.0, 24.0, 0.9), (ox, oy, oz + 12.4), mats["plaster_cream"], bevel_width=0.15))

    # Tier 2 (13m -> 38m)
    objs.append(add_mesh_box("Deco_Mid", (18.5, 18.5, 25.0), (ox, oy, oz + 25.4), mats["facade_artdeco"], bevel_width=0.4, tile_size=10.0))
    # Fluted brass vertical pilasters flush with Tier 2 cornice (z=12.8..38.0)
    for d in (-7.2, -3.6, 0.0, 3.6, 7.2):
        objs.append(add_mesh_box(f"Deco_PilN_{d}", (0.55, 0.65, 25.2), (ox + d, oy - 9.35, oz + 25.4), mats["brass_gold"], bevel_width=0.06))
        objs.append(add_mesh_box(f"Deco_PilS_{d}", (0.55, 0.65, 25.2), (ox + d, oy + 9.35, oz + 25.4), mats["brass_gold"], bevel_width=0.06))
        objs.append(add_mesh_box(f"Deco_PilE_{d}", (0.65, 0.55, 25.2), (ox + 9.35, oy + d, oz + 25.4), mats["brass_gold"], bevel_width=0.06))
        objs.append(add_mesh_box(f"Deco_PilW_{d}", (0.65, 0.55, 25.2), (ox - 9.35, oy + d, oz + 25.4), mats["brass_gold"], bevel_width=0.06))
    objs.append(add_mesh_box("Deco_MidCornice", (19.6, 19.6, 0.85), (ox, oy, oz + 38.2), mats["plaster_cream"], bevel_width=0.14))

    # Tier 3 setback (38m -> 54m)
    objs.append(add_mesh_box("Deco_Top", (13.4, 13.4, 16.0), (ox, oy, oz + 46.0), mats["facade_stone_glass"], bevel_width=0.35, tile_size=8.5))
    objs.append(add_mesh_box("Deco_CrownTier", (9.2, 9.2, 6.8), (ox, oy, oz + 57.4), mats["plaster_cream"], bevel_width=0.25))
    # Glowing Art Deco crown fins + spire
    objs.append(add_mesh_box("Deco_CrownGlowX", (10.2, 1.4, 6.2), (ox, oy, oz + 57.5), mats["neon_amber"]))
    objs.append(add_mesh_box("Deco_CrownGlowY", (1.4, 10.2, 6.2), (ox, oy, oz + 57.5), mats["neon_amber"]))
    objs.append(add_mesh_cylinder("Deco_Spire", 0.65, 11.5, 8, (ox, oy, oz + 66.5), mats["brass_gold"], r2=0.06))
    return objs


# ==============================================================================
# 4. TOWER CORPORATE DIAGRID — 48m Modern Glass HQ with Sky-Canopy & HVAC Roof
# ==============================================================================
def build_tower_corporate(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    objs.append(add_mesh_box("Corp_LobbyCore", (21, 17, 6.8), (ox, oy, oz + 3.4), mats["glow_warm_lobby"]))
    objs.append(add_mesh_box("Corp_LobbyGlass", (22.2, 18.2, 7.0), (ox, oy, oz + 3.5), mats["glass_reflective"]))
    objs.append(add_mesh_box("Corp_PodiumRoof", (24.5, 20.5, 1.0), (ox, oy, oz + 7.5), mats["steel_dark"], bevel_width=0.14))
    # Main twin-offset glass slabs
    objs.append(add_mesh_box("Corp_TowerA", (19.5, 14.5, 40.0), (ox - 1.2, oy, oz + 28.0), mats["facade_silver_tower"], bevel_width=0.3, tile_size=10.5))
    objs.append(add_mesh_box("Corp_TowerB", (11.5, 16.5, 34.0), (ox + 5.8, oy + 0.8, oz + 25.0), mats["facade_dark_glass"], bevel_width=0.3, tile_size=9.5))
    # Vertical steel structural exoskeleton ribs
    for x in (-10.0, -5.0, 0.0, 5.0, 10.0):
        objs.append(add_mesh_box(f"Corp_RibF_{x}", (0.45, 0.7, 40.5), (ox + x, oy - 7.5, oz + 28.0), mats["steel_dark"], bevel_width=0.05))
        objs.append(add_mesh_box(f"Corp_RibB_{x}", (0.45, 0.7, 40.5), (ox + x, oy + 7.5, oz + 28.0), mats["steel_dark"], bevel_width=0.05))
    # Rooftop parapet + HVAC cooling towers + glowing logo accent strip
    objs.append(add_mesh_box("Corp_Parapet", (20.2, 15.2, 1.4), (ox - 1.2, oy, oz + 48.7), mats["steel_dark"], bevel_width=0.1))
    objs.append(add_mesh_box("Corp_HVAC1", (5.2, 3.8, 2.6), (ox - 4.0, oy + 1.5, oz + 49.4), mats["steel_brushed"], bevel_width=0.1))
    objs.append(add_mesh_box("Corp_HVAC2", (4.0, 3.2, 2.2), (ox + 2.5, oy - 1.5, oz + 49.2), mats["steel_brushed"], bevel_width=0.1))
    objs.append(add_mesh_box("Corp_NeonBar", (18.8, 0.35, 0.45), (ox - 1.2, oy - 7.6, oz + 48.9), mats["neon_cyan"]))
    return objs


# ==============================================================================
# 5. OCEAN DRIVE ART DECO BOUTIQUE HOTEL (Miami Vice Iconic Pastel + Neon!)
# ==============================================================================
def build_hotel_vice(mats, accent_key="plaster_coral", neon_key="neon_pink", prefix="ViceA", offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    wall = mats[accent_key]
    neon = mats[neon_key]
    # Raised beachfront verandah patio + steps
    objs.append(add_mesh_box(f"{prefix}_Patio", (22.0, 18.0, 0.7), (ox, oy, oz + 0.35), mats["concrete_arch"], bevel_width=0.08, tile_size=4))
    # Main 4-story pastel stucco body with rounded corners
    objs.append(add_mesh_box(f"{prefix}_Body", (19.6, 13.6, 15.2), (ox, oy + 1.2, oz + 8.3), wall, bevel_width=1.2, tile_size=6))
    # Recessed dark glazed window bands + crisp mullions + Art Deco eyebrows on all 4 floors
    for f in range(4):
        fz = 2.6 + f * 3.55
        if f == 0:
            # Ground-floor open glazed cafe lobby + warm glow + striped pastel awning
            objs.append(add_mesh_box(f"{prefix}_Lobby", (16.4, 0.5, 3.2), (ox, oy - 5.55, oz + 2.3), mats["glow_warm_lobby"]))
            objs.append(add_mesh_box(f"{prefix}_LobbyGlass", (16.8, 0.25, 3.3), (ox, oy - 5.75, oz + 2.3), mats["glass_reflective"]))
            for mx in (-6.0, -3.0, 3.0, 6.0):
                objs.append(add_mesh_box(f"{prefix}_LobbyCol_{mx}", (0.28, 0.36, 3.4), (ox + mx, oy - 5.82, oz + 2.3), mats["concrete_white"]))
            objs.append(add_mesh_box(f"{prefix}_Awning", (17.6, 3.4, 0.22), (ox, oy - 7.3, oz + 4.05), wall, rot=(0.24, 0, 0), bevel_width=0.04))
            objs.append(add_mesh_box(f"{prefix}_AwningTrim", (17.7, 0.24, 0.22), (ox, oy - 8.9, oz + 3.65), neon))
        else:
            # Protruding wrap-around Art Deco ribbon windows (distinct dark glass + warm interior glow + white mullions!)
            objs.append(add_mesh_box(f"{prefix}_WinGlass_{f}", (20.0, 14.0, 1.75), (ox, oy + 1.2, oz + fz), mats["glass_reflective"], bevel_width=0.12))
            objs.append(add_mesh_box(f"{prefix}_WinFrame_{f}", (20.12, 14.12, 0.16), (ox, oy + 1.2, oz + fz - 0.92), mats["concrete_white"], bevel_width=0.04))
            # Vertical window mullions around front & sides
            for mx in (-7.2, -4.4, 4.4, 7.2):
                objs.append(add_mesh_box(f"{prefix}_Mul_{f}_{mx}", (0.22, 14.22, 1.82), (ox + mx, oy + 1.2, oz + fz), mats["concrete_white"]))
            # Warm sunlit interior accent panes (select rooms softly lit!)
            objs.append(add_mesh_box(f"{prefix}_RoomGlow_{f}", (3.4, 0.16, 1.45), (ox + (5.8 if f % 2 == 0 else -5.8), oy - 5.76, oz + fz), mats["glow_warm_lobby"]))
            # Iconic Miami Beach Art Deco horizontal "eyebrow" concrete sun visors!
            objs.append(add_mesh_box(f"{prefix}_Eyebrow_{f}", (21.1, 15.1, 0.28), (ox, oy + 1.2, oz + fz + 1.04), mats["concrete_white"], bevel_width=0.08))

    # Center stepped Art Deco vertical fin tower + glowing vertical neon tubes!
    objs.append(add_mesh_box(f"{prefix}_FinTower", (3.8, 1.8, 21.0), (ox, oy - 5.8, oz + 11.2), mats["concrete_white"], bevel_width=0.22))
    objs.append(add_mesh_box(f"{prefix}_NeonV1", (0.24, 0.24, 18.0), (ox - 1.1, oy - 6.72, oz + 11.8), neon))
    objs.append(add_mesh_box(f"{prefix}_NeonV2", (0.24, 0.24, 18.0), (ox + 1.1, oy - 6.72, oz + 11.8), neon))
    objs.append(add_mesh_box(f"{prefix}_NeonRoof", (20.1, 14.1, 0.28), (ox, oy + 1.2, oz + 16.05), mats["neon_cyan"] if neon_key == "neon_pink" else mats["neon_pink"]))
    # Stepped rooftop parapet & mechanical screen
    objs.append(add_mesh_box(f"{prefix}_Parapet", (19.9, 13.9, 1.1), (ox, oy + 1.2, oz + 16.5), mats["concrete_white"], bevel_width=0.14))
    objs.append(add_mesh_box(f"{prefix}_RoofSignBar", (8.6, 0.35, 1.4), (ox, oy - 5.4, oz + 18.2), mats["steel_dark"], bevel_width=0.06))
    objs.append(add_mesh_box(f"{prefix}_RoofSignGlow", (7.8, 0.42, 0.65), (ox, oy - 5.45, oz + 18.2), neon))
    return objs


# ==============================================================================
# 6. URBAN COMMERCIAL / LOFT CORNER BLOCK (Street-level realism!)
# ==============================================================================
def build_commercial_block(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Ground floor retail podium with dark mullions & warm shopfronts
    objs.append(add_mesh_box("Shop_Base", (22.0, 16.0, 5.0), (ox, oy, oz + 2.5), mats["steel_dark"], bevel_width=0.08))
    objs.append(add_mesh_box("Shop_GlowFront", (19.6, 16.3, 3.6), (ox, oy, oz + 2.1), mats["glow_warm_lobby"]))
    objs.append(add_mesh_box("Shop_GlassFront", (20.2, 16.5, 3.8), (ox, oy, oz + 2.2), mats["glass_reflective"]))
    # Storefront awning + cornice
    objs.append(add_mesh_box("Shop_Canopy", (23.2, 17.6, 0.55), (ox, oy, oz + 5.15), mats["concrete_arch"], bevel_width=0.1))
    # Upper 3-story brick/stone loft apartments with recessed windows
    objs.append(add_mesh_box("Shop_Upper", (21.6, 15.6, 12.2), (ox, oy, oz + 11.5), mats["brick_urban"], bevel_width=0.18, tile_size=4.5))
    objs.append(add_mesh_box("Shop_Windows", (21.95, 15.95, 10.2), (ox, oy, oz + 11.6), mats["facade_stone_glass"], tile_size=8.0))
    # Decorative steel cornice + rooftop water/AC units
    objs.append(add_mesh_box("Shop_Cornice", (22.4, 16.4, 0.8), (ox, oy, oz + 17.9), mats["concrete_arch"], bevel_width=0.12))
    objs.append(add_mesh_box("Shop_AC1", (3.2, 2.2, 1.5), (ox - 5.0, oy + 2.0, oz + 18.8), mats["steel_brushed"], bevel_width=0.08))
    objs.append(add_mesh_box("Shop_AC2", (2.8, 2.0, 1.3), (ox + 4.0, oy - 1.8, oz + 18.7), mats["steel_brushed"], bevel_width=0.08))
    objs.append(add_mesh_box("Shop_NeonSign", (5.5, 0.3, 0.9), (ox - 6.0, oy - 8.3, oz + 5.8), mats["neon_amber"]))
    return objs


# ==============================================================================
# 7. LUXURY MIAMI / VINEWOOD HILLSIDE VILLA WITH GLOWING INFINITY POOL
# ==============================================================================
def build_villa_luxury(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Stone terrace foundation & pool deck
    objs.append(add_mesh_box("Villa_Deck", (24.0, 20.0, 1.2), (ox, oy, oz + 0.6), mats["concrete_arch"], bevel_width=0.12, tile_size=5))
    # Glowing turquoise infinity pool on the ocean-facing front terrace!
    objs.append(add_mesh_box("Villa_PoolBasin", (11.5, 5.4, 0.35), (ox + 4.5, oy - 6.2, oz + 1.15), mats["concrete_white"], bevel_width=0.06))
    objs.append(add_mesh_box("Villa_PoolWater", (10.7, 4.6, 0.16), (ox + 4.5, oy - 6.2, oz + 1.30), mats["pool_water"]))
    # Ground floor open living pavilion (warm lit interior behind glass sliders)
    objs.append(add_mesh_box("Villa_GF_Interior", (16.5, 9.2, 3.8), (ox - 2.0, oy + 2.2, oz + 3.1), mats["glow_warm_lobby"]))
    objs.append(add_mesh_box("Villa_GF_Glass", (17.2, 9.8, 4.0), (ox - 2.0, oy + 2.2, oz + 3.2), mats["glass_reflective"]))
    objs.append(add_mesh_box("Villa_GF_WallL", (1.2, 10.6, 4.4), (ox - 10.8, oy + 2.2, oz + 3.4), mats["concrete_white"], bevel_width=0.1))
    # Dramatic cantilevered white stucco upper floor + warm cedar soffit!
    objs.append(add_mesh_box("Villa_Soffit", (22.0, 12.2, 0.32), (ox + 0.5, oy + 0.6, oz + 5.35), mats["wood_cedar"], bevel_width=0.05))
    objs.append(add_mesh_box("Villa_UF_Frame", (22.4, 12.6, 4.2), (ox + 0.5, oy + 0.6, oz + 7.6), mats["concrete_white"], bevel_width=0.16, tile_size=5))
    objs.append(add_mesh_box("Villa_UF_Glass", (19.6, 13.0, 2.9), (ox + 0.5, oy + 0.6, oz + 7.5), mats["glass_reflective"]))
    objs.append(add_mesh_box("Villa_UF_Glow", (18.8, 12.1, 2.7), (ox + 0.5, oy + 0.6, oz + 7.5), mats["glow_warm_lobby"]))
    # Glass terrace balustrade + warm architectural strip light
    objs.append(add_mesh_box("Villa_BalcRail", (12.0, 0.18, 1.05), (ox + 5.0, oy - 5.5, oz + 5.95), mats["glass_balcony"]))
    objs.append(add_mesh_box("Villa_StripLight", (21.6, 0.18, 0.14), (ox + 0.5, oy - 5.6, oz + 5.22), mats["neon_amber"]))
    # Structural steel pilotis supporting the cantilever
    objs.append(add_mesh_cylinder("Villa_Col1", 0.24, 4.2, 12, (ox + 9.8, oy - 4.4, oz + 3.2), mats["steel_dark"]))
    objs.append(add_mesh_cylinder("Villa_Col2", 0.24, 4.2, 12, (ox + 9.8, oy + 5.2, oz + 3.2), mats["steel_dark"]))
    return objs


# ==============================================================================
# 8. HENZIA HIGHWAY NEON GAS STATION & 24/7 CONVENIENCE STORE
# ==============================================================================
def build_gas_station(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Concrete forecourt apron
    objs.append(add_mesh_box("Gas_Pad", (28.0, 22.0, 0.30), (ox, oy, oz + 0.15), mats["concrete_arch"], bevel_width=0.06, tile_size=6))
    # Sleek cantilevered canopy + glowing Vice sunset orange & cyan neon fascia!
    objs.append(add_mesh_box("Gas_Canopy", (19.0, 11.0, 1.1), (ox, oy - 3.5, oz + 5.8), mats["concrete_white"], bevel_width=0.14))
    objs.append(add_mesh_box("Gas_FasciaOrange", (19.25, 11.25, 0.36), (ox, oy - 3.5, oz + 5.95), mats["neon_amber"]))
    objs.append(add_mesh_box("Gas_FasciaCyan", (19.22, 11.22, 0.18), (ox, oy - 3.5, oz + 5.45), mats["neon_cyan"]))
    # Recessed LED ceiling panels underneath canopy
    for lx in (-6.0, 0.0, 6.0):
        objs.append(add_mesh_box(f"Gas_LED_{lx}", (3.2, 6.5, 0.08), (ox + lx, oy - 3.5, oz + 5.22), mats["sign_white"]))
    # 4 steel canopy columns & 4 detailed fuel pump islands
    for ix, px in enumerate((-6.0, -2.0, 2.0, 6.0)):
        if ix in (0, 3):
            objs.append(add_mesh_box(f"Gas_Col_{ix}", (0.65, 0.65, 5.4), (ox + px, oy - 3.5, oz + 2.85), mats["steel_brushed"], bevel_width=0.06))
        # Island curb
        objs.append(add_mesh_box(f"Gas_Curb_{ix}", (1.3, 4.2, 0.24), (ox + px, oy - 3.5, oz + 0.36), mats["concrete_white"], bevel_width=0.05))
        # Fuel dispenser body + glowing screen
        objs.append(add_mesh_box(f"Gas_Pump_{ix}", (0.78, 1.35, 1.85), (ox + px, oy - 3.5, oz + 1.38), mats["steel_dark"], bevel_width=0.06))
        objs.append(add_mesh_box(f"Gas_PumpScreen_{ix}", (0.82, 0.65, 0.42), (ox + px, oy - 3.5, oz + 1.65), mats["neon_cyan"]))
        # Protective yellow bollards
        for by in (-5.3, -1.7):
            objs.append(add_mesh_cylinder(f"Gas_Bol_{ix}_{by}", 0.10, 0.95, 10, (ox + px, oy + by, oz + 0.72), mats["neon_amber"]))
    # Convenience store building behind canopy
    objs.append(add_mesh_box("Gas_StoreBody", (16.5, 7.2, 4.6), (ox, oy + 6.4, oz + 2.55), mats["concrete_arch"], bevel_width=0.1, tile_size=4))
    objs.append(add_mesh_box("Gas_StoreGlow", (13.2, 0.4, 3.1), (ox, oy + 2.75, oz + 1.85), mats["glow_warm_lobby"]))
    objs.append(add_mesh_box("Gas_StoreNeon", (16.7, 7.4, 0.24), (ox, oy + 6.4, oz + 4.7), mats["neon_pink"]))
    # Tall roadside illuminated price pylon
    objs.append(add_mesh_box("Gas_PylonPole", (0.55, 0.45, 9.5), (ox + 12.2, oy - 9.0, oz + 4.9), mats["steel_dark"], bevel_width=0.04))
    objs.append(add_mesh_box("Gas_PylonSign", (2.6, 0.52, 4.4), (ox + 12.2, oy - 9.0, oz + 7.5), mats["steel_dark"], bevel_width=0.08))
    objs.append(add_mesh_box("Gas_PylonGlow", (2.2, 0.58, 0.8), (ox + 12.2, oy - 9.0, oz + 8.8), mats["neon_amber"]))
    objs.append(add_mesh_box("Gas_PylonPrice", (2.0, 0.58, 1.8), (ox + 12.2, oy - 9.0, oz + 6.8), mats["neon_green"]))
    return objs


# ==============================================================================
# 9. SCULPTED REALISTIC MIAMI PALM TREES (Curved ringed trunk + feathery fronds!)
# ==============================================================================
def build_palm_tree(mats, height=13.5, lean_x=2.2, lean_y=0.8, seed=42, prefix="PalmA", offset=(0, 0, 0)):
    rng = random.Random(seed)
    ox, oy, oz = offset
    objs = []

    # 1. Curved, tapered, ringed bark trunk using bmesh lofting!
    bm = bmesh.new()
    rings = 20
    sides = 10
    ring_verts = []
    top_pos = Vector((0, 0, 0))
    top_tan = Vector((0, 0, 1))
    for i in range(rings + 1):
        t = i / rings
        # Graceful tropical S-curve lean
        cx = lean_x * (t ** 1.45) + math.sin(t * math.pi) * 0.35
        cy = lean_y * (t ** 1.45)
        cz = height * t
        # Flared root collar + ringed bark texture ridges
        base_r = 0.36 * (1.0 - t * 0.56)
        if i == 0:
            base_r *= 1.32
        ridge = 1.0 + (0.065 if (i % 2 == 1 and i > 1) else -0.025)
        r = base_r * ridge
        center = Vector((cx, cy, cz))
        if i == rings:
            top_pos = center
        verts = []
        for s in range(sides):
            ang = (s / sides) * math.tau
            v = bm.verts.new((cx + math.cos(ang) * r, cy + math.sin(ang) * r, cz))
            verts.append(v)
        ring_verts.append(verts)
    for i in range(rings):
        r0, r1 = ring_verts[i], ring_verts[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    # Cap top
    bm.faces.new(ring_verts[-1])
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        for loop in face.loops:
            v = loop.vert.co
            ang = math.atan2(v.y, v.x) / math.tau + 0.5
            loop[uv_layer].uv = (ang * 2.0, v.z * 0.65)
    me_trunk = bpy.data.meshes.new(f"{prefix}_Trunk")
    bm.to_mesh(me_trunk)
    bm.free()
    for p in me_trunk.polygons:
        p.use_smooth = True
    obj_trunk = bpy.data.objects.new(f"{prefix}_Trunk", me_trunk)
    bpy.context.scene.collection.objects.link(obj_trunk)
    obj_trunk.location = (ox, oy, oz)
    obj_trunk.data.materials.append(mats["palm_bark"])
    objs.append(obj_trunk)

    # 2. Cluster of organic coconuts under crown!
    bm_c = bmesh.new()
    for k in range(5):
        ang = k * (math.tau / 5.0) + rng.uniform(-0.2, 0.2)
        pos = top_pos + Vector((math.cos(ang) * 0.28, math.sin(ang) * 0.28, -0.35))
        res = bmesh.ops.create_icosphere(bm_c, subdivisions=1, radius=0.16)
        bmesh.ops.scale(bm_c, vec=(0.85, 0.85, 1.18), verts=res["verts"])
        bmesh.ops.translate(bm_c, vec=pos, verts=res["verts"])
    me_c = bpy.data.meshes.new(f"{prefix}_Coconuts")
    bm_c.to_mesh(me_c)
    bm_c.free()
    for p in me_c.polygons:
        p.use_smooth = True
    obj_c = bpy.data.objects.new(f"{prefix}_Coconuts", me_c)
    bpy.context.scene.collection.objects.link(obj_c)
    obj_c.location = (ox, oy, oz)
    obj_c.data.materials.append(mats["coconut"])
    objs.append(obj_c)

    # 3. 24 Sculpted Arching Feathery Pinnate Palm Fronds (real serrated leaflets!)
    bm_f = bmesh.new()
    bm_f_sun = bmesh.new()
    tiers = [
        (6, 0.72, 3.0, 0.55, True),   # upper sunlit young fronds
        (10, 0.28, 4.3, 1.35, True),  # mid majestic sweeping crown
        (8, -0.18, 3.9, 1.95, False), # lower gracefully drooping fronds
    ]
    for count, pitch_base, length, droop, is_sun in tiers:
        target_bm = bm_f_sun if is_sun else bm_f
        for k in range(count):
            yaw = (k / count) * math.tau + rng.uniform(-0.22, 0.22)
            flen = length * rng.uniform(0.88, 1.12)
            pitch = pitch_base + rng.uniform(-0.12, 0.12)
            f_droop = droop * rng.uniform(0.88, 1.15)
            cos_y, sin_y = math.cos(yaw), math.sin(yaw)

            # Build serrated pinnate frond strip along arched spine (11 segments!)
            segs = 11
            spine_pts = []
            for s in range(segs + 1):
                u = s / segs
                r_dist = u * flen
                z_off = math.sin(pitch) * r_dist - f_droop * (u ** 2.15)
                pt = top_pos + Vector((cos_y * r_dist, sin_y * r_dist, z_off))
                spine_pts.append(pt)

            # Central rachis rib + individual V-folded leaflets projecting on both sides!
            side_dir = Vector((-sin_y, cos_y, 0.0))
            for s in range(1, segs):
                u = s / segs
                p0 = spine_pts[s]
                p1 = spine_pts[s + 1]
                fwd = (p1 - p0).normalized()
                # Tapered frond width silhouette (widest in middle, sharp tip)
                width = math.sin(u * math.pi) * 0.92 + 0.14
                # Create left & right drooping serrated blades per segment
                for sign in (-1.0, 1.0):
                    # Pointed leaflet blade (quad tapering to tip)
                    base_a = p0
                    base_b = p0.lerp(p1, 0.72)
                    tip = (
                        p0.lerp(p1, 0.92)
                        + side_dir * (sign * width)
                        + fwd * (0.28 * width)
                        + Vector((0, 0, -0.26 * width - 0.12 * u))
                    )
                    mid_out = (
                        p0.lerp(p1, 0.45)
                        + side_dir * (sign * width * 0.62)
                        + fwd * (0.12 * width)
                        + Vector((0, 0, -0.05 * width))
                    )
                    va = target_bm.verts.new(base_a)
                    vb = target_bm.verts.new(base_b)
                    vm = target_bm.verts.new(mid_out)
                    vt = target_bm.verts.new(tip)
                    try:
                        target_bm.faces.new((va, vb, vt, vm))
                    except ValueError:
                        pass

    for suffix, tbm, mat in [("FrondsSun", bm_f_sun, mats["palm_frond_sun"]), ("FrondsDark", bm_f, mats["palm_frond_dark"])]:
        me_f = bpy.data.meshes.new(f"{prefix}_{suffix}")
        tbm.to_mesh(me_f)
        tbm.free()
        for p in me_f.polygons:
            p.use_smooth = True
        obj_f = bpy.data.objects.new(f"{prefix}_{suffix}", me_f)
        bpy.context.scene.collection.objects.link(obj_f)
        obj_f.location = (ox, oy, oz)
        obj_f.data.materials.append(mat)
        objs.append(obj_f)

    return objs


# ==============================================================================
# 10. CABLE-STAYED BAY BRIDGE PYLON (Monumental 46m Coastal Bridge Landmark!)
# ==============================================================================
def build_bridge_pylon(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Massive concrete pier bases
    for side in (-11.0, 11.0):
        objs.append(add_mesh_box(f"Bridge_Pier_{side}", (3.8, 5.2, 10.0), (ox + side, oy, oz + 5.0), mats["concrete_arch"], bevel_width=0.25, tile_size=6))
        # Tapered A-frame concrete tower legs leaning inward
        lean = -0.105 if side > 0 else 0.105
        objs.append(add_mesh_box(f"Bridge_Leg_{side}", (2.3, 3.0, 38.0), (ox + side * 0.82, oy, oz + 27.5), mats["concrete_white"], rot=(0, lean, 0), bevel_width=0.22, tile_size=6))
    # Horizontal cross-struts & apex crown
    objs.append(add_mesh_box("Bridge_CrossLow", (21.0, 2.4, 2.2), (ox, oy, oz + 12.5), mats["concrete_white"], bevel_width=0.16))
    objs.append(add_mesh_box("Bridge_CrossHigh", (16.5, 2.2, 2.4), (ox, oy, oz + 34.0), mats["concrete_white"], bevel_width=0.16))
    objs.append(add_mesh_box("Bridge_Apex", (14.5, 2.8, 3.2), (ox, oy, oz + 45.8), mats["concrete_white"], bevel_width=0.22))
    objs.append(add_mesh_cylinder("Bridge_BeaconL", 0.25, 0.4, 10, (ox - 6.2, oy, oz + 47.8), mats["neon_red"]))
    objs.append(add_mesh_cylinder("Bridge_BeaconR", 0.25, 0.4, 10, (ox + 6.2, oy, oz + 47.8), mats["neon_red"]))

    # Fan of gleaming steel suspension stay cables running along Y (road axis)!
    for side_x in (-7.2, 7.2):
        for dy_dir in (-1.0, 1.0):
            for k in range(1, 6):
                p_top = Vector((ox + side_x * 0.9, oy + dy_dir * 0.9, oz + 27.0 + k * 3.4))
                p_bot = Vector((ox + side_x * 1.38, oy + dy_dir * (k * 9.5), oz + 1.2))
                vec = p_top - p_bot
                mid = (p_top + p_bot) * 0.5
                rot_q = Vector((0, 0, 1)).rotation_difference(vec.normalized())
                objs.append(
                    add_mesh_cylinder(
                        f"Bridge_Cable_{side_x}_{dy_dir}_{k}",
                        0.09,
                        vec.length,
                        6,
                        mid,
                        mats["steel_brushed"],
                        rot=rot_q.to_euler(),
                    )
                )
    return objs


# ==============================================================================
# 11. INTERSTATE OVERHEAD HIGHWAY GANTRY + CANTILEVER TRAFFIC SIGNAL
# ==============================================================================
def build_highway_gantry(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    span = 22.0
    for sx in (-span * 0.5, span * 0.5):
        objs.append(add_mesh_box(f"Gantry_Footing_{sx}", (1.2, 1.2, 1.0), (ox + sx, oy, oz + 0.5), mats["concrete_arch"], bevel_width=0.06))
        objs.append(add_mesh_cylinder(f"Gantry_Post_{sx}", 0.24, 8.8, 10, (ox + sx, oy, oz + 4.9), mats["steel_brushed"]))
    # Overhead horizontal lattice truss bars
    for tz in (8.2, 9.2):
        for ty in (-0.35, 0.35):
            objs.append(add_mesh_box(f"Gantry_Chord_{tz}_{ty}", (span + 0.6, 0.14, 0.14), (ox, oy + ty, oz + tz), mats["steel_brushed"]))
    # Large green Interstate overhead sign boards + bright reflective white trim
    for sx, w in [(-4.8, 6.8), (4.8, 6.2)]:
        objs.append(add_mesh_box(f"Gantry_Sign_{sx}", (w, 0.14, 2.35), (ox + sx, oy - 0.45, oz + 8.6), mats["sign_green"], bevel_width=0.04))
        objs.append(add_mesh_box(f"Gantry_Border_{sx}", (w - 0.25, 0.16, 0.12), (ox + sx, oy - 0.46, oz + 9.55), mats["sign_white"]))
        objs.append(add_mesh_box(f"Gantry_Text1_{sx}", (w * 0.68, 0.17, 0.26), (ox + sx, oy - 0.46, oz + 8.95), mats["sign_white"]))
        objs.append(add_mesh_box(f"Gantry_Text2_{sx}", (w * 0.45, 0.17, 0.22), (ox + sx, oy - 0.46, oz + 8.35), mats["sign_white"]))
        objs.append(add_mesh_box(f"Gantry_Light_{sx}", (1.8, 0.2, 0.12), (ox + sx, oy - 1.1, oz + 7.4), mats["neon_amber"]))
    return objs


def build_traffic_signal(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    objs.append(add_mesh_cylinder("Sig_Base", 0.26, 0.5, 10, (ox, oy, oz + 0.25), mats["concrete_arch"]))
    objs.append(add_mesh_cylinder("Sig_Pole", 0.13, 6.8, 10, (ox, oy, oz + 3.65), mats["steel_dark"], r2=0.09))
    objs.append(add_mesh_cylinder("Sig_Arm", 0.09, 6.4, 10, (ox + 3.2, oy, oz + 6.4), mats["steel_dark"], rot=(0, math.pi * 0.5, 0), r2=0.06))
    for hx in (2.8, 5.4):
        objs.append(add_mesh_box(f"Sig_Head_{hx}", (0.42, 0.36, 1.15), (ox + hx, oy, oz + 5.75), mats["steel_dark"], bevel_width=0.04))
        objs.append(add_mesh_cylinder(f"Sig_Red_{hx}", 0.11, 0.08, 10, (ox + hx, oy - 0.19, oz + 6.08), mats["neon_red"], rot=(math.pi * 0.5, 0, 0)))
        objs.append(add_mesh_cylinder(f"Sig_Amb_{hx}", 0.11, 0.08, 10, (ox + hx, oy - 0.19, oz + 5.75), mats["neon_amber"], rot=(math.pi * 0.5, 0, 0)))
        objs.append(add_mesh_cylinder(f"Sig_Grn_{hx}", 0.11, 0.08, 10, (ox + hx, oy - 0.19, oz + 5.42), mats["neon_green"], rot=(math.pi * 0.5, 0, 0)))
    return objs


# ==============================================================================
# 12. CONVERT & OPTIMIZE REAL POLY HAVEN PHOTOSCANNED MODELS TO DRACO GLB
# ==============================================================================
def convert_polyhaven_props():
    props = [
        ("street_lamp_01", "prop_street_lamp.glb", True),
        ("concrete_road_barrier", "prop_barrier.glb", False),
        ("rock_moss_set_02", "prop_coastal_rocks.glb", False),
        ("outdoor_table_chair_set_01", "prop_cafe_set.glb", False),
        ("utility_box_01", "prop_utility_box.glb", False),
    ]
    exported = {}
    for folder, out_name, add_bulb in props:
        gltf_path = RAW_PH / folder / f"{folder}_1k.gltf"
        if not gltf_path.exists():
            print(f"  [SKIP] Missing {gltf_path}")
            continue
        clear_scene()
        bpy.ops.import_scene.gltf(filepath=str(gltf_path))
        meshes = [o for o in bpy.data.objects if o.type == "MESH"]
        if not meshes:
            continue
        # Center XY and align bottom Z = 0
        min_x = min_y = min_z = 1e9
        max_x = max_y = -1e9
        for o in meshes:
            for corner in o.bound_box:
                wc = o.matrix_world @ Vector(corner)
                min_x = min(min_x, wc.x)
                max_x = max(max_x, wc.x)
                min_y = min(min_y, wc.y)
                max_y = max(max_y, wc.y)
                min_z = min(min_z, wc.z)
        cx = (min_x + max_x) * 0.5
        cy = (min_y + max_y) * 0.5
        for o in list(bpy.data.objects):
            if o.parent is None:
                o.location.x -= cx
                o.location.y -= cy
                o.location.z -= min_z
        if add_bulb:
            # Add warm glowing emissive lantern orb to street lamp
            bulb_mat = make_pbr_mat("LampGlowBulb", None, base_color=(1, 0.9, 0.7, 1), emission_color=(1.0, 0.82, 0.52, 1), emission_strength=6.0)
            max_z = max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.18)
            me = bpy.data.meshes.new("LampBulb")
            bm.to_mesh(me)
            bm.free()
            bulb = bpy.data.objects.new("LampBulb", me)
            bpy.context.scene.collection.objects.link(bulb)
            bulb.location = (0, 0, max_z - 0.35)
            bulb.data.materials.append(bulb_mat)
        all_objs = list(bpy.data.objects)
        kb = export_group_glb(all_objs, out_name)
        exported[out_name] = kb
    return exported


def build_all_and_render_showcase():
    print("=== BUILDING HENZIA AAA ARCHITECTURAL & ENVIRONMENT KIT IN BLENDER 5.3.1 ===")
    summary = {}

    # Export each hero asset cleanly at origin (0,0,0) with Z=0 at base
    builders = [
        ("tower_apex.glb", lambda m: build_tower_apex(m)),
        ("tower_ocean_condo.glb", lambda m: build_tower_ocean_condo(m)),
        ("tower_artdeco.glb", lambda m: build_tower_artdeco(m)),
        ("tower_corporate.glb", lambda m: build_tower_corporate(m)),
        ("hotel_vice_pink.glb", lambda m: build_hotel_vice(m, "plaster_coral", "neon_pink", "VicePink")),
        ("hotel_vice_teal.glb", lambda m: build_hotel_vice(m, "plaster_mint", "neon_cyan", "ViceTeal")),
        ("commercial_block.glb", lambda m: build_commercial_block(m)),
        ("villa_luxury.glb", lambda m: build_villa_luxury(m)),
        ("gas_station.glb", lambda m: build_gas_station(m)),
        ("palm_tall.glb", lambda m: build_palm_tree(m, height=13.5, lean_x=1.8, lean_y=0.6, seed=11, prefix="PalmTall")),
        ("palm_curved.glb", lambda m: build_palm_tree(m, height=11.0, lean_x=3.1, lean_y=-0.9, seed=77, prefix="PalmCurved")),
        ("bridge_pylon.glb", lambda m: build_bridge_pylon(m)),
        ("highway_gantry.glb", lambda m: build_highway_gantry(m)),
        ("traffic_signal.glb", lambda m: build_traffic_signal(m)),
    ]

    for fname, fn in builders:
        clear_scene()
        mats = build_shared_materials()
        objs = fn(mats)
        summary[fname] = export_group_glb(objs, fname)

    # Convert Poly Haven real photoscanned models to Draco GLBs
    ph_summary = convert_polyhaven_props()
    summary.update(ph_summary)

    # Assemble a full sunlit GTA VI showcase diorama in Blender & render visual verification preview!
    clear_scene()
    mats = build_shared_materials()
    # Ground plane
    add_mesh_box("Showcase_Ground", (240, 240, 0.2), (0, 0, -0.1), mats["roof_gravel"], tile_size=12)
    build_tower_apex(mats, (-38, 28, 0))
    build_tower_ocean_condo(mats, (-8, 30, 0))
    build_tower_artdeco(mats, (22, 28, 0))
    build_tower_corporate(mats, (50, 26, 0))
    build_hotel_vice(mats, "plaster_coral", "neon_pink", "ViceP", (-32, -8, 0))
    build_hotel_vice(mats, "plaster_mint", "neon_cyan", "ViceT", (-4, -8, 0))
    build_villa_luxury(mats, (26, -8, 0))
    build_gas_station(mats, (56, -10, 0))
    build_palm_tree(mats, 13.5, 1.8, 0.6, 11, "P1", (-44, -22, 0))
    build_palm_tree(mats, 11.0, -2.5, 0.8, 77, "P2", (-18, -22, 0))
    build_palm_tree(mats, 12.5, 2.2, -0.5, 33, "P3", (12, -22, 0))
    build_palm_tree(mats, 11.5, -1.9, 0.9, 55, "P4", (38, -22, 0))

    # Golden sunset HDRI lighting in Blender EEVEE for visual check
    world = bpy.context.scene.world
    if not world:
        world = bpy.data.worlds.new("HenziaWorld")
        bpy.context.scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new("ShaderNodeOutputWorld")
    wbg = wnt.nodes.new("ShaderNodeBackground")
    wbg.inputs["Strength"].default_value = 1.2
    wnt.links.new(wbg.outputs["Background"], wout.inputs["Surface"])
    hdri_p = ROOT / "public" / "hdri" / "venice_sunset_1k.hdr"
    if hdri_p.exists():
        env = wnt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(str(hdri_p), check_existing=True)
        wnt.links.new(env.outputs["Color"], wbg.inputs["Color"])

    # Warm low sunset sun lamp
    sun_d = bpy.data.lights.new("SunsetSun", type="SUN")
    sun_d.energy = 4.2
    sun_d.color = (1.0, 0.72, 0.45)
    sun = bpy.data.objects.new("SunsetSun", sun_d)
    bpy.context.scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(68), math.radians(10), math.radians(-38))

    # Wide showcase camera
    cam_d = bpy.data.cameras.new("ShowcaseCam")
    cam_d.lens = 30
    cam_d.clip_end = 500
    cam = bpy.data.objects.new("ShowcaseCam", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = (8, -82, 26)
    direction = Vector((8, 12, 20)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    preview_path = str(PREVIEW_DIR / "henzia_kit_showcase.png")
    scene.render.filepath = preview_path
    bpy.ops.render.render(write_still=True)

    # Also render a close-up of the Palm + Vice Hotel + Villa so we verify street-level detail!
    cam.location = (-16, -42, 7.5)
    direction2 = Vector((-6, -6, 8.0)) - cam.location
    cam.rotation_euler = direction2.to_track_quat("-Z", "Y").to_euler()
    closeup_path = str(PREVIEW_DIR / "henzia_street_closeup.png")
    scene.render.filepath = closeup_path
    bpy.ops.render.render(write_still=True)

    return {
        "exported_models": summary,
        "showcase_render": preview_path,
        "closeup_render": closeup_path,
    }


if __name__ == "__main__":
    res = build_all_and_render_showcase()
    print("DONE:", res)
