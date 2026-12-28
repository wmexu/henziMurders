"""
HENZIA V2 — 100x PHOTOREALISTIC GTA VI / FLORIDA ENVIRONMENT KIT (Blender 5.3.1)
ZERO cartoon neon blocks. ZERO flat plastic cubes.
Uses real AmbientCG & Poly Haven 2K weathered PBR maps + custom interior window facades +
weathered Florida concrete + dark fibrous palm bark + sagging catenary power lines +
billboards with steel truss backs + concrete parking deck + Royal Poinciana flowering trees +
dense tropical curbed planter hedges + parked SUVs & box delivery trucks!
"""
import math
import random
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(r"c:\Users\Max\Documents\henziMurders")
RAW_TEX = ROOT / "assets_raw" / "henzia" / "textures"
CUSTOM_TEX = RAW_TEX / "custom_arch"
RAW_PH = ROOT / "assets_raw" / "henzia" / "ph_models"
OUT_DIR = ROOT / "public" / "models" / "henzia"
PREVIEW_DIR = ROOT / "public" / "previews" / "henzia"
OUT_DIR.mkdir(parents=True, exist_ok=True)
PREVIEW_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene():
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


def load_img(path: Path, colorspace="sRGB"):
    key = path.name
    img = bpy.data.images[key] if key in bpy.data.images else bpy.data.images.load(str(path), check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img


def make_mat(
    name: str,
    tex_folder: str | None = None,
    custom_color: str | None = None,
    custom_rough: str | None = None,
    custom_emissive: str | None = None,
    base_color=(0.75, 0.73, 0.70, 1.0),
    roughness: float = 0.65,
    metallic: float = 0.0,
    coat: float = 0.0,
    tint=None,
    tint_factor: float = 0.55,
    emission_color=None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
    alpha_clip: bool = False,
    uv_scale=(1.0, 1.0),
):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = not alpha_clip
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (640, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (280, 0)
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

    tc = nt.nodes.new("ShaderNodeTexCoord")
    tc.location = (-820, 0)
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.location = (-600, 0)
    mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

    # Color source (custom high-res architectural texture OR AmbientCG/Poly Haven scan)
    col_p = (CUSTOM_TEX / custom_color) if custom_color and (CUSTOM_TEX / custom_color).exists() else None
    if col_p is None and tex_folder:
        col_p = find_tex(tex_folder, ["color"]) or find_tex(tex_folder, ["diffuse"])

    if col_p:
        t_col = nt.nodes.new("ShaderNodeTexImage")
        t_col.location = (-320, 280)
        t_col.image = load_img(col_p, "sRGB")
        nt.links.new(mp.outputs["Vector"], t_col.inputs["Vector"])
        if tint is not None:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = tint_factor
            mix.inputs["B"].default_value = tint
            mix.location = (0, 280)
            nt.links.new(t_col.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        else:
            nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha_clip and "Alpha" in bsdf.inputs:
            # Direct link so Blender glTF exporter ALWAYS packs the RGBA alpha channel cleanly!
            nt.links.new(t_col.outputs["Alpha"], bsdf.inputs["Alpha"])
            if hasattr(mat, "surface_render_method"):
                mat.surface_render_method = "DITHERED"
            if hasattr(mat, "blend_method"):
                try:
                    mat.blend_method = "CLIP"
                    mat.alpha_threshold = 0.42
                except Exception:
                    pass

    rough_p = (CUSTOM_TEX / custom_rough) if custom_rough and (CUSTOM_TEX / custom_rough).exists() else None
    if rough_p is None and tex_folder:
        rough_p = find_tex(tex_folder, ["rough"])
    if rough_p:
        t_r = nt.nodes.new("ShaderNodeTexImage")
        t_r.location = (-320, -20)
        t_r.image = load_img(rough_p, "Non-Color")
        nt.links.new(mp.outputs["Vector"], t_r.inputs["Vector"])
        nt.links.new(t_r.outputs["Color"], bsdf.inputs["Roughness"])

    if tex_folder:
        met_p = find_tex(tex_folder, ["metal"])
        if met_p:
            t_m = nt.nodes.new("ShaderNodeTexImage")
            t_m.location = (-320, -260)
            t_m.image = load_img(met_p, "Non-Color")
            nt.links.new(mp.outputs["Vector"], t_m.inputs["Vector"])
            nt.links.new(t_m.outputs["Color"], bsdf.inputs["Metallic"])

        nor_p = find_tex(tex_folder, ["normalgl"]) or find_tex(tex_folder, ["nor_gl"])
        if nor_p:
            t_n = nt.nodes.new("ShaderNodeTexImage")
            t_n.location = (-320, -500)
            t_n.image = load_img(nor_p, "Non-Color")
            nt.links.new(mp.outputs["Vector"], t_n.inputs["Vector"])
            nm = nt.nodes.new("ShaderNodeNormalMap")
            nm.location = (0, -420)
            nm.inputs["Strength"].default_value = 0.9
            nt.links.new(t_n.outputs["Color"], nm.inputs["Color"])
            nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    if custom_emissive and (CUSTOM_TEX / custom_emissive).exists():
        t_e = nt.nodes.new("ShaderNodeTexImage")
        t_e.location = (-320, 520)
        t_e.image = load_img(CUSTOM_TEX / custom_emissive, "sRGB")
        nt.links.new(mp.outputs["Vector"], t_e.inputs["Vector"])
        nt.links.new(t_e.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 0.65

    return mat


def apply_box_uv(obj, tile_size: float = 4.0):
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


def apply_planar_front_uv(obj):
    """Maps a single planar image cleanly [0..1] across X and Z (for billboards & shopfronts!)."""
    me = obj.data
    xs = [v.co.x for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    min_x, max_x = min(xs), max(xs)
    min_z, max_z = min(zs), max(zs)
    dx = max(0.01, max_x - min_x)
    dz = max(0.01, max_z - min_z)
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        for loop in face.loops:
            v = loop.vert.co
            loop[uv_layer].uv = ((v.x - min_x) / dx, (v.z - min_z) / dz)
    bm.to_mesh(me)
    bm.free()


def add_box(name, size, loc, mat, rot=(0, 0, 0), bevel=0.0, tile=4.0, planar_uv=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    if planar_uv:
        apply_planar_front_uv(obj)
    else:
        apply_box_uv(obj, tile)
    return obj


def add_cyl(name, r1, depth, segs, loc, mat, rot=(0, 0, 0), r2=None, tile=4.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r1 if r2 is None else r2, depth=depth)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    apply_box_uv(obj, tile)
    return obj


def build_materials_v2():
    """Photorealistic weathered Florida/Miami PBR palette (zero cartoon neon, deep natural tones!)."""
    return {
        # Real interior-depth condo/skyscraper glass facades!
        "condo_glass": make_mat(
            "CondoGlassV2",
            tex_folder="Facade021A",
            custom_color="condo_windows_color.jpg",
            custom_rough="condo_windows_rough.jpg",
            custom_emissive="condo_windows_emissive.jpg",
            metallic=0.22,
            coat=0.85,
        ),
        "facade_curtain_dark": make_mat("FacadeCurtainDark", "Facade021A", roughness=0.14, metallic=0.62, coat=0.8),
        "facade_curtain_silver": make_mat("FacadeCurtainSilver", "Facade023A", roughness=0.18, metallic=0.68, coat=0.75),
        "facade_stone_modern": make_mat("FacadeStoneModern", "Facade022A", roughness=0.45, metallic=0.15, coat=0.25),
        "facade_limestone": make_mat("FacadeLimestone", "Facade025A", roughness=0.52, metallic=0.10),

        # Weathered real Florida stained concrete & stucco (NOT flat clean white!)
        "concrete_weathered": make_mat("ConcreteWeathered", tex_folder="Concrete034", custom_color="weathered_concrete_color.jpg", roughness=0.78, metallic=0.02),
        "concrete_dark": make_mat("ConcreteDark", tex_folder="Concrete042A", roughness=0.84, tint=(0.56, 0.55, 0.53, 1), tint_factor=0.65),
        "concrete_curb": make_mat("ConcreteCurb", tex_folder="Concrete034", roughness=0.82, tint=(0.76, 0.74, 0.70, 1), tint_factor=0.55),
        "stucco_ivory": make_mat("StuccoIvory", tex_folder="Concrete034", custom_color="weathered_concrete_color.jpg", roughness=0.74, tint=(0.94, 0.90, 0.84, 1), tint_factor=0.45),
        "stucco_sandstone": make_mat("StuccoSandstone", tex_folder="Concrete034", custom_color="weathered_concrete_color.jpg", roughness=0.76, tint=(0.88, 0.78, 0.68, 1), tint_factor=0.55),
        "stucco_sage": make_mat("StuccoSage", tex_folder="Concrete034", custom_color="weathered_concrete_color.jpg", roughness=0.76, tint=(0.74, 0.82, 0.79, 1), tint_factor=0.55),
        "brick_weathered": make_mat("BrickWeathered", tex_folder="red_brick_03", roughness=0.86, tint=(0.78, 0.72, 0.68, 1), tint_factor=0.35),
        "roof_tar": make_mat("RoofTar", tex_folder="Asphalt012", roughness=0.90, tint=(0.55, 0.54, 0.52, 1), tint_factor=0.55),
        "corrugated_metal": make_mat("CorrugatedMetal", tex_folder="CorrugatedSteel005", roughness=0.48, metallic=0.78),
        "wood_pole": make_mat("WoodPole", tex_folder="Wood049", roughness=0.88, tint=(0.48, 0.40, 0.32, 1), tint_factor=0.65),
        "wood_cedar": make_mat("WoodCedar", tex_folder="Wood049", roughness=0.62, tint=(0.66, 0.48, 0.32, 1), tint_factor=0.55),

        # Metals & architectural glass (TRUE linear PBR values — deep reflective dark glass, zero matte blue!)
        "steel_dark": make_mat("SteelDark", base_color=(0.04, 0.045, 0.055, 1), roughness=0.34, metallic=0.88),
        "steel_galv": make_mat("SteelGalv", base_color=(0.44, 0.46, 0.48, 1), roughness=0.40, metallic=0.85),
        "bronze_arch": make_mat("BronzeArch", base_color=(0.34, 0.25, 0.14, 1), roughness=0.34, metallic=0.88),
        "cable_black": make_mat("CableBlack", base_color=(0.018, 0.018, 0.022, 1), roughness=0.55, metallic=0.25),
        "glass_dark": make_mat("GlassDark", base_color=(0.008, 0.015, 0.022, 1), roughness=0.05, metallic=0.28, coat=1.0),
        "glass_balcony": make_mat("GlassBalcony", base_color=(0.018, 0.045, 0.062, 1), roughness=0.07, metallic=0.22, coat=0.95, alpha=0.68),
        "lobby_storefront": make_mat("LobbyStorefront", custom_color="lobby_glass_storefront.jpg", roughness=0.10, metallic=0.25, coat=0.95),
        "garage_shadow": make_mat("GarageShadow", base_color=(0.012, 0.014, 0.016, 1), roughness=0.96),

        # Subtle realistic architectural lights (NO bright daylight neon blowouts!)
        "warm_lobby": make_mat("WarmLobby", base_color=(0.86, 0.72, 0.50, 1), roughness=0.22, emission_color=(1.0, 0.80, 0.52, 1), emission_strength=1.35),
        "sign_green": make_mat("SignGreen", base_color=(0.02, 0.16, 0.07, 1), roughness=0.42, metallic=0.12),
        "sign_white": make_mat("SignWhite", base_color=(0.82, 0.82, 0.79, 1), roughness=0.38),
        "barrier_yellow": make_mat("BarrierYellow", tex_folder="Concrete034", roughness=0.78, tint=(0.76, 0.54, 0.09, 1), tint_factor=0.82),
        "barrier_red": make_mat("BarrierRed", base_color=(0.55, 0.04, 0.03, 1), roughness=0.28, coat=0.65),
        "gas_amber": make_mat("GasAmber", base_color=(0.78, 0.42, 0.06, 1), roughness=0.32, emission_color=(1.0, 0.56, 0.10, 1), emission_strength=1.1),
        "gas_teal": make_mat("GasTeal", base_color=(0.03, 0.25, 0.22, 1), roughness=0.35),
        "sig_red": make_mat("SigRed", base_color=(0.90, 0.05, 0.04, 1), roughness=0.15, emission_color=(1.0, 0.10, 0.06, 1), emission_strength=3.5),
        "sig_amber": make_mat("SigAmber", base_color=(0.90, 0.45, 0.04, 1), roughness=0.15, emission_color=(1.0, 0.58, 0.06, 1), emission_strength=2.8),
        "sig_green": make_mat("SigGreen", base_color=(0.04, 0.78, 0.20, 1), roughness=0.15, emission_color=(0.08, 0.90, 0.30, 1), emission_strength=3.5),
        "pool_water": make_mat("PoolWater", base_color=(0.03, 0.32, 0.42, 1), roughness=0.06, metallic=0.1, coat=1.0, emission_color=(0.02, 0.24, 0.34, 1), emission_strength=0.40),

        # Custom weathered billboards & retail storefronts!
        "billboard_diving": make_mat("BillboardDiving", custom_color="billboard_diving.jpg", roughness=0.68),
        "billboard_realty": make_mat("BillboardRealty", custom_color="billboard_realty.jpg", roughness=0.65),
        "billboard_motors": make_mat("BillboardMotors", custom_color="billboard_motors.jpg", roughness=0.66),
        "retail_storefront": make_mat("RetailStorefront", custom_color="retail_storefront.jpg", roughness=0.34, coat=0.45),

        # PHOTOREALISTIC DARK FLORIDA VEGETATION (True linear dark emerald/olive + RGBA ALPHA-CUTOUT BOTANICAL LEAF CARDS!)
        "palm_bark_dark": make_mat("PalmBarkDark", tex_folder="Bark007", custom_color="palm_bark_dark_color.jpg", roughness=0.92),
        "palm_collar_boot": make_mat("PalmCollarBoot", tex_folder="Bark007", custom_color="palm_bark_dark_color.jpg", roughness=0.96, tint=(0.45, 0.38, 0.30, 1), tint_factor=0.65),
        "palm_frond_deep": make_mat("PalmFrondDeep", base_color=(0.025, 0.065, 0.015, 1), roughness=0.48, coat=0.14),
        "palm_frond_olive": make_mat("PalmFrondOlive", base_color=(0.052, 0.115, 0.024, 1), roughness=0.44, coat=0.18),
        "palm_frond_dry": make_mat("PalmFrondDry", base_color=(0.18, 0.12, 0.05, 1), roughness=0.78),
        "foliage_hedge": make_mat("FoliageHedgeCard", custom_color="foliage_hedge_alpha.png", roughness=0.58, alpha_clip=True),
        "foliage_oak": make_mat("FoliageOakCard", custom_color="foliage_oak_alpha.png", roughness=0.60, alpha_clip=True),
        "foliage_poinciana": make_mat("FoliagePoincianaCard", custom_color="foliage_poinciana_alpha.png", roughness=0.56, alpha_clip=True),
        "mulch_soil": make_mat("MulchSoil", tex_folder="Bark007", custom_color="palm_bark_dark_color.jpg", roughness=0.96, tint=(0.35, 0.28, 0.22, 1), tint_factor=0.72),

        # Parked cars / trucks (realistic automotive clearcoat, headlights & matte plastics!)
        "car_silver": make_mat("CarSilver", base_color=(0.48, 0.51, 0.55, 1), roughness=0.16, metallic=0.86, coat=1.0),
        "car_black": make_mat("CarBlack", base_color=(0.025, 0.028, 0.034, 1), roughness=0.14, metallic=0.80, coat=1.0),
        "car_white": make_mat("CarWhite", base_color=(0.76, 0.75, 0.72, 1), roughness=0.28, metallic=0.12, coat=0.75),
        "car_headlight": make_mat("CarHeadlight", base_color=(0.90, 0.92, 0.96, 1), roughness=0.06, metallic=0.45, coat=1.0),
        "tire_rubber": make_mat("TireRubber", base_color=(0.025, 0.026, 0.028, 1), roughness=0.88),
    }


def export_glb(objects: list, filename: str, join_meshes: bool = True):
    meshes = [o for o in objects if o.type == "MESH"]
    # Apply any Subdivision Surface / geometry modifiers per-mesh BEFORE joining so Subsurf never leaks to boxes/wheels!
    for m in meshes:
        if m.modifiers:
            bpy.ops.object.select_all(action="DESELECT")
            m.select_set(True)
            bpy.context.view_layer.objects.active = m
            for mod in list(m.modifiers):
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception:
                    pass
    if join_meshes and len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
        targets = [meshes[0]]
    else:
        targets = objects

    bpy.ops.object.select_all(action="DESELECT")
    for o in targets:
        o.select_set(True)
    if targets:
        bpy.context.view_layer.objects.active = targets[0]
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


def _add_leaf_card(bm, uv_layer, center: Vector, size: float, yaw: float, pitch: float, roll: float):
    """Adds a gently bowed 2x2 curved quad leaf-branch card with full [0..1] RGBA botanical UV!"""
    from mathutils import Euler
    rot = Euler((pitch, roll, yaw), "XYZ").to_matrix()
    hs = size * 0.5
    bow = size * 0.16
    # 3x3 grid with gentle natural dome/bow so card never looks like a flat cardboard cutout!
    grid = []
    for iy in range(3):
        row = []
        v_coord = iy * 0.5
        ly = (v_coord - 0.5) * size
        for ix in range(3):
            u_coord = ix * 0.5
            lx = (u_coord - 0.5) * size
            r2 = (u_coord - 0.5) ** 2 + (v_coord - 0.5) ** 2
            lz = bow * (0.35 - r2 * 1.4)
            pos = center + rot @ Vector((lx, ly, lz))
            row.append((bm.verts.new(pos), (u_coord, v_coord)))
        grid.append(row)
    for iy in range(2):
        for ix in range(2):
            v00, uv00 = grid[iy][ix]
            v10, uv10 = grid[iy][ix + 1]
            v11, uv11 = grid[iy + 1][ix + 1]
            v01, uv01 = grid[iy + 1][ix]
            try:
                f = bm.faces.new((v00, v10, v11, v01))
                for loop, uv in zip(f.loops, (uv00, uv10, uv11, uv01)):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass


def add_bush_cluster_mesh(name, center, w, d, h, mats, seed=1):
    """Photorealistic alpha-cutout leafy subtropical hedge clump (ZERO clay blobs/icospheres!)."""
    rng = random.Random(seed)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    count = max(42, int((w * d) * 6.2))
    for i in range(count):
        px = rng.uniform(-w * 0.45, w * 0.45)
        py = rng.uniform(-d * 0.45, d * 0.45)
        pz = rng.uniform(h * 0.20, h * 0.85)
        sz = rng.uniform(1.05, 1.55) * min(1.35, max(0.85, h * 0.92))
        yaw = rng.uniform(0, math.tau)
        # Mix vertical crossed cards and tilted canopy crown cards for lush 360-degree volume
        pitch = rng.uniform(0.35, 1.45) if (i % 3 != 0) else rng.uniform(-0.35, 0.35)
        roll = rng.uniform(-0.45, 0.45)
        _add_leaf_card(bm, uv_layer, Vector((px, py, pz)), sz, yaw, pitch, roll)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = center
    obj.data.materials.append(mats["foliage_hedge"])
    return obj


# ==============================================================================
# 1. TOWER OCEAN CONDO (Directly inspired by GTA VI Ref #1 — Brickell Condo!)
# ==============================================================================
def build_tower_ocean_condo(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Weathered concrete podium + recessed shaded parking garage slit + lush front planters!
    objs.append(add_box("Condo_Podium", (26, 22, 8.2), (ox, oy, oz + 4.1), mats["concrete_weathered"], bevel=0.14, tile=6))
    objs.append(add_box("Condo_ParkingSlit", (21, 22.3, 3.2), (ox, oy, oz + 5.4), mats["garage_shadow"]))
    for px in (-8, -4, 0, 4, 8):
        objs.append(add_box(f"Condo_PCol_{px}", (0.65, 22.4, 3.4), (ox + px, oy, oz + 5.4), mats["concrete_weathered"]))
    objs.append(add_box("Condo_LobbyGlass", (11, 22.4, 3.4), (ox, oy, oz + 1.8), mats["glass_dark"]))
    objs.append(add_box("Condo_LobbyAwning", (12.5, 3.8, 0.38), (ox, oy - 12.6, oz + 3.9), mats["concrete_dark"], bevel=0.06))
    # Built-in curbed planters packed with dark tropical hedges flanking the lobby!
    for sx in (-8.5, 8.5):
        objs.append(add_box(f"Condo_Planter_{sx}", (6.2, 2.4, 0.65), (ox + sx, oy - 12.2, oz + 0.32), mats["concrete_curb"], bevel=0.05))
        objs.append(add_bush_cluster_mesh(f"Condo_Bush_{sx}", (ox + sx, oy - 12.2, oz + 0.55), 5.6, 1.9, 1.35, mats, seed=int(abs(sx) * 7)))

    # Deep dark recessed residential window core (shows real blinds & apartment interiors!)
    objs.append(add_box("Condo_Core", (20.2, 16.4, 52.0), (ox, oy, oz + 34.2), mats["condo_glass"], tile=12.0))
    # Vertical weathered-concrete unit privacy shear walls creating deep architectural shadows!
    for sx in (-10.5, -5.2, 0.0, 5.2, 10.5):
        objs.append(add_box(f"Condo_ShearF_{sx}", (0.55, 2.8, 52.0), (ox + sx, oy - 9.0, oz + 34.2), mats["concrete_weathered"], tile=6))
        objs.append(add_box(f"Condo_ShearB_{sx}", (0.55, 2.8, 52.0), (ox + sx, oy + 9.0, oz + 34.2), mats["concrete_weathered"], tile=6))
    # 16 crisp projecting Miami concrete balcony slabs + dark smoked-glass balustrades!
    for i in range(16):
        fz = 9.8 + i * 3.25
        objs.append(add_box(f"Condo_Slab_{i}", (22.6, 19.6, 0.36), (ox, oy, oz + fz), mats["concrete_weathered"], bevel=0.08, tile=8))
        objs.append(add_box(f"Condo_Rail_{i}", (22.3, 19.3, 0.96), (ox, oy, oz + fz + 0.62), mats["glass_balcony"]))
        objs.append(add_box(f"Condo_Handrail_{i}", (22.4, 19.4, 0.07), (ox, oy, oz + fz + 1.12), mats["steel_dark"]))

    # Rooftop mechanical screen wall, AC chillers & stairwell penthouse
    objs.append(add_box("Condo_RoofSlab", (23.0, 20.0, 1.4), (ox, oy, oz + 61.2), mats["concrete_weathered"], bevel=0.12))
    objs.append(add_box("Condo_RoofTar", (21.6, 18.6, 0.2), (ox, oy, oz + 61.95), mats["roof_tar"], tile=6))
    objs.append(add_box("Condo_Pent", (10.5, 8.2, 4.4), (ox - 2.2, oy + 1.6, oz + 64.1), mats["concrete_dark"], bevel=0.1))
    objs.append(add_box("Condo_HVAC", (5.5, 3.8, 2.4), (ox + 5.2, oy - 3.2, oz + 63.1), mats["corrugated_metal"], bevel=0.06))
    return objs


# ==============================================================================
# 2. TOWER APEX — 76m Brickell Glass & Mullion Skyscraper (GTA VI Ref #1 Center!)
# ==============================================================================
def build_tower_apex(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Granite plaza base + recessed glass lobby + dark steel perimeter columns
    objs.append(add_box("Apex_Base", (27, 27, 1.0), (ox, oy, oz + 0.5), mats["concrete_dark"], bevel=0.1, tile=5))
    objs.append(add_box("Apex_LobbyIn", (20.8, 20.8, 7.6), (ox, oy, oz + 4.8), mats["warm_lobby"]))
    objs.append(add_box("Apex_LobbyGl", (22.0, 22.0, 8.0), (ox, oy, oz + 5.0), mats["glass_dark"]))
    for sx in (-11.4, -5.7, 0, 5.7, 11.4):
        for sy in (-11.4, 11.4):
            objs.append(add_box(f"Apex_C_{sx}_{sy}", (0.9, 0.9, 8.4), (ox + sx, oy + sy, oz + 5.2), mats["concrete_weathered"], bevel=0.06))
    for sy in (-5.7, 0, 5.7):
        for sx in (-11.4, 11.4):
            objs.append(add_box(f"Apex_CS_{sx}_{sy}", (0.9, 0.9, 8.4), (ox + sx, oy + sy, oz + 5.2), mats["concrete_weathered"], bevel=0.06))
    # Lush concrete corner planters at plaza street level
    for sx in (-10.5, 10.5):
        objs.append(add_box(f"Apex_Pl_{sx}", (5.2, 2.2, 0.65), (ox + sx, oy - 13.6, oz + 0.35), mats["concrete_curb"], bevel=0.05))
        objs.append(add_bush_cluster_mesh(f"Apex_B_{sx}", (ox + sx, oy - 13.6, oz + 0.6), 4.8, 1.8, 1.25, mats, seed=int(abs(sx) * 3)))

    # Main chamfered glass tower shaft (z=9..52m) with real interior window depth!
    objs.append(add_box("Apex_Shaft1", (21.6, 21.6, 43.0), (ox, oy, oz + 30.5), mats["condo_glass"], bevel=1.8, tile=13.0))
    # Crisp horizontal spandrel floor bands & vertical dark mullions (real micro-shadow depth!)
    for fz in range(13, 52, 4):
        objs.append(add_box(f"Apex_Sp_{fz}", (22.2, 22.2, 0.42), (ox, oy, oz + fz), mats["steel_dark"], bevel=0.06))
    for sx in (-10.9, 10.9):
        for sy in (-6.0, 0, 6.0):
            objs.append(add_box(f"Apex_MX_{sx}_{sy}", (0.45, 0.55, 43.0), (ox + sx, oy + sy, oz + 30.5), mats["steel_dark"]))
            objs.append(add_box(f"Apex_MY_{sx}_{sy}", (0.55, 0.45, 43.0), (ox + sy, oy + sx, oz + 30.5), mats["steel_dark"]))

    # Mechanical sky-terrace & tapered upper glass crown (z=52..74m)
    objs.append(add_box("Apex_MechFloor", (22.6, 22.6, 2.4), (ox, oy, oz + 53.2), mats["corrugated_metal"], bevel=0.1, tile=4))
    objs.append(add_box("Apex_Shaft2", (17.6, 17.6, 20.0), (ox, oy, oz + 64.4), mats["facade_curtain_silver"], bevel=1.4, tile=11.0))
    objs.append(add_box("Apex_Crown", (18.4, 18.4, 1.8), (ox, oy, oz + 75.0), mats["concrete_weathered"], bevel=0.14))
    objs.append(add_box("Apex_RoofCore", (9.0, 9.0, 4.2), (ox, oy, oz + 77.6), mats["concrete_dark"], bevel=0.1))
    objs.append(add_cyl("Apex_Mast", 0.22, 11.0, 10, (ox + 4.5, oy + 4.5, oz + 81.0), mats["steel_galv"], r2=0.05))
    return objs


# ==============================================================================
# 3. TOWER ART DECO & TOWER CORPORATE (Weathered Limestone + Concrete Garage Podium)
# ==============================================================================
def build_tower_artdeco(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    objs.append(add_box("Deco_Base", (24, 24, 12.0), (ox, oy, oz + 6.0), mats["facade_limestone"], bevel=0.25, tile=10))
    objs.append(add_box("Deco_Entry", (10, 24.4, 5.4), (ox, oy, oz + 2.8), mats["glass_dark"]))
    objs.append(add_box("Deco_Cornice1", (25.0, 25.0, 0.9), (ox, oy, oz + 12.4), mats["concrete_weathered"], bevel=0.14))
    objs.append(add_box("Deco_Mid", (19.2, 19.2, 28.0), (ox, oy, oz + 26.8), mats["condo_glass"], bevel=0.35, tile=12))
    for d in (-7.2, -3.6, 0, 3.6, 7.2):
        objs.append(add_box(f"Deco_PN_{d}", (0.65, 0.75, 28.2), (ox + d, oy - 9.7, oz + 26.8), mats["stucco_sandstone"], bevel=0.06))
        objs.append(add_box(f"Deco_PS_{d}", (0.65, 0.75, 28.2), (ox + d, oy + 9.7, oz + 26.8), mats["stucco_sandstone"], bevel=0.06))
        objs.append(add_box(f"Deco_PE_{d}", (0.75, 0.65, 28.2), (ox + 9.7, oy + d, oz + 26.8), mats["stucco_sandstone"], bevel=0.06))
        objs.append(add_box(f"Deco_PW_{d}", (0.75, 0.65, 28.2), (ox - 9.7, oy + d, oz + 26.8), mats["stucco_sandstone"], bevel=0.06))
    objs.append(add_box("Deco_Cornice2", (20.2, 20.2, 1.0), (ox, oy, oz + 41.2), mats["concrete_weathered"], bevel=0.14))
    objs.append(add_box("Deco_Top", (14.2, 14.2, 18.0), (ox, oy, oz + 50.6), mats["facade_stone_modern"], bevel=0.25, tile=9))
    objs.append(add_box("Deco_Crown", (10.0, 10.0, 5.2), (ox, oy, oz + 62.2), mats["stucco_sandstone"], bevel=0.2))
    objs.append(add_cyl("Deco_Spire", 0.45, 9.0, 10, (ox, oy, oz + 69.0), mats["bronze_arch"], r2=0.05))
    return objs


def build_tower_corporate(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Concrete garage podium with slatted deck openings (like Ref #1!)
    objs.append(add_box("Corp_Podium", (25, 21, 9.0), (ox, oy, oz + 4.5), mats["concrete_weathered"], bevel=0.14, tile=6))
    for gz in (3.0, 6.2):
        objs.append(add_box(f"Corp_Slit_{gz}", (21.5, 21.3, 1.5), (ox, oy, oz + gz), mats["garage_shadow"]))
    objs.append(add_box("Corp_TowerA", (20.5, 15.5, 42.0), (ox - 1.0, oy, oz + 30.0), mats["facade_curtain_dark"], bevel=0.25, tile=10.5))
    objs.append(add_box("Corp_TowerB", (12.0, 17.0, 35.0), (ox + 5.6, oy + 0.6, oz + 26.5), mats["condo_glass"], bevel=0.25, tile=11.0))
    for x in (-9.6, -4.8, 0, 4.8, 9.6):
        objs.append(add_box(f"Corp_RF_{x}", (0.45, 0.75, 42.0), (ox + x - 1.0, oy - 7.9, oz + 30.0), mats["steel_dark"]))
        objs.append(add_box(f"Corp_RB_{x}", (0.45, 0.75, 42.0), (ox + x - 1.0, oy + 7.9, oz + 30.0), mats["steel_dark"]))
    objs.append(add_box("Corp_RoofWall", (21.2, 16.2, 1.5), (ox - 1.0, oy, oz + 51.7), mats["concrete_dark"], bevel=0.08))
    objs.append(add_box("Corp_HVAC1", (5.4, 3.8, 2.8), (ox - 3.6, oy + 1.2, oz + 52.4), mats["corrugated_metal"], bevel=0.06))
    objs.append(add_box("Corp_HVAC2", (4.2, 3.2, 2.2), (ox + 3.0, oy - 1.8, oz + 52.1), mats["steel_galv"], bevel=0.06))
    return objs


# ==============================================================================
# 4. PHOTOREALISTIC MIAMI BEACH OCEAN DRIVE HOTELS (Zero Cartoon Neon!)
# ==============================================================================
def build_hotel_ocean_real(mats, wall_key="stucco_ivory", prefix="HotelA", offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    wall = mats[wall_key]
    # Raised travertine terrace patio + steps + built-in tropical bush planters
    objs.append(add_box(f"{prefix}_Patio", (23.0, 19.0, 0.75), (ox, oy, oz + 0.38), mats["concrete_curb"], bevel=0.08, tile=5))
    objs.append(add_box(f"{prefix}_Body", (20.4, 14.4, 16.2), (ox, oy + 1.0, oz + 8.85), wall, bevel=0.75, tile=6))

    # Ground-floor glazed hotel lobby with real mullions, double glass doors & warm interior depth!
    objs.append(add_box(f"{prefix}_LobbyGlass", (16.8, 0.4, 3.8), (ox, oy - 6.18, oz + 2.65), mats["lobby_storefront"], planar_uv=True))
    for mx in (-6.2, -3.1, 3.1, 6.2):
        objs.append(add_box(f"{prefix}_Col_{mx}", (0.38, 0.52, 3.9), (ox + mx, oy - 6.28, oz + 2.7), mats["concrete_weathered"]))
    objs.append(add_box(f"{prefix}_Awning", (18.2, 3.6, 0.28), (ox, oy - 7.8, oz + 4.45), mats["steel_dark"], rot=(0.14, 0, 0), bevel=0.04))

    # Flanking lush concrete planter beds right at the street curb (Ref #1 & #4!)
    for sx in (-7.8, 7.8):
        objs.append(add_box(f"{prefix}_Pl_{sx}", (5.0, 1.8, 0.6), (ox + sx, oy - 8.4, oz + 0.65), mats["concrete_curb"], bevel=0.05))
        objs.append(add_bush_cluster_mesh(f"{prefix}_B_{sx}", (ox + sx, oy - 8.4, oz + 0.9), 4.6, 1.5, 1.15, mats, seed=int(abs(sx) * 11)))

    # 3 upper stories with real deep recessed window glazing, mullions & concrete eyebrow sunshades!
    for f in range(1, 4):
        fz = 2.8 + f * 3.75
        objs.append(add_box(f"{prefix}_Win_{f}", (20.75, 14.75, 1.85), (ox, oy + 1.0, oz + fz), mats["condo_glass"], tile=8.5))
        objs.append(add_box(f"{prefix}_Eyebrow_{f}", (21.6, 15.6, 0.28), (ox, oy + 1.0, oz + fz + 1.08), mats["concrete_weathered"], bevel=0.06, tile=6))
        for mx in (-7.2, -3.6, 3.6, 7.2):
            objs.append(add_box(f"{prefix}_Mul_{f}_{mx}", (0.28, 14.95, 1.92), (ox + mx, oy + 1.0, oz + fz), mats["concrete_weathered"]))

    # Iconic fluted Miami Art Deco architectural tower spine (real concrete + subtle bronze trim, zero neon!)
    objs.append(add_box(f"{prefix}_Spine", (3.6, 1.9, 20.6), (ox, oy - 6.3, oz + 11.0), mats["concrete_weathered"], bevel=0.18, tile=5))
    objs.append(add_box(f"{prefix}_TrimL", (0.22, 0.22, 16.5), (ox - 1.15, oy - 7.25, oz + 11.5), mats["bronze_arch"]))
    objs.append(add_box(f"{prefix}_TrimR", (0.22, 0.22, 16.5), (ox + 1.15, oy - 7.25, oz + 11.5), mats["bronze_arch"]))
    objs.append(add_box(f"{prefix}_Parapet", (20.9, 14.9, 1.2), (ox, oy + 1.0, oz + 17.5), mats["concrete_weathered"], bevel=0.1))
    objs.append(add_box(f"{prefix}_HVAC", (4.5, 3.2, 1.6), (ox + 4.5, oy + 2.5, oz + 18.2), mats["corrugated_metal"], bevel=0.06))
    return objs


# ==============================================================================
# 5. CONCRETE PARKING GARAGE ENTRANCE (Directly inspired by GTA VI Ref #1!)
# ==============================================================================
def build_parking_garage(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # 3-story weathered concrete parking deck structure with open dark slits
    objs.append(add_box("Gar_Base", (28.0, 22.0, 1.2), (ox, oy, oz + 0.6), mats["concrete_dark"], tile=6))
    for floor in range(3):
        fz = 4.2 + floor * 3.6
        objs.append(add_box(f"Gar_Deck_{floor}", (28.0, 20.0, 1.15), (ox, oy + 1.0, oz + fz), mats["concrete_weathered"], bevel=0.08, tile=6))
        objs.append(add_box(f"Gar_Dark_{floor}", (25.2, 18.4, 2.5), (ox, oy + 1.0, oz + fz - 1.8), mats["garage_shadow"]))
        for cx in (-12.8, -6.4, 0.0, 6.4, 12.8):
            objs.append(add_box(f"Gar_Col_{floor}_{cx}", (0.85, 0.85, 3.5), (ox + cx, oy - 8.6, oz + fz - 1.8), mats["concrete_weathered"]))
    # Security guard kiosk booth + red-and-white striped parking barrier gate arm!
    objs.append(add_box("Gar_Booth", (2.4, 2.2, 2.7), (ox + 4.2, oy - 10.6, oz + 1.35), mats["concrete_weathered"], bevel=0.06))
    objs.append(add_box("Gar_BoothGl", (2.5, 1.8, 1.15), (ox + 4.2, oy - 10.6, oz + 1.95), mats["glass_dark"]))
    objs.append(add_box("Gar_GateBox", (0.55, 0.55, 1.15), (ox + 2.6, oy - 10.6, oz + 0.58), mats["barrier_yellow"], bevel=0.04))
    objs.append(add_box("Gar_GateArm", (5.2, 0.12, 0.14), (ox - 0.1, oy - 10.6, oz + 1.05), mats["sign_white"], rot=(0, -0.06, 0)))
    objs.append(add_box("Gar_GateStripe", (1.2, 0.13, 0.15), (ox - 0.8, oy - 10.6, oz + 1.08), mats["barrier_red"], rot=(0, -0.06, 0)))
    # Lush concrete curbed hedges framing the driveway entrance (exact Ref #1 vibe!)
    for sx in (-9.0, 9.6):
        objs.append(add_box(f"Gar_Pl_{sx}", (7.6, 2.8, 0.72), (ox + sx, oy - 10.8, oz + 0.36), mats["concrete_curb"], bevel=0.06))
        objs.append(add_bush_cluster_mesh(f"Gar_Bush_{sx}", (ox + sx, oy - 10.8, oz + 0.65), 7.0, 2.2, 1.45, mats, seed=int(abs(sx) * 5)))
    return objs


# ==============================================================================
# 6. AMERICAN RETAIL STRIP PLAZA & CORNER STORE (GTA VI Ref #2 & #3!)
# ==============================================================================
def build_commercial_block(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Main weathered brick & stucco corner retail building
    objs.append(add_box("Shop_Main", (23.0, 16.0, 11.5), (ox, oy, oz + 5.75), mats["brick_weathered"], bevel=0.12, tile=4.5))
    # Authentic textured ground-floor storefront panel ("VICE MARKET · DELI · COFFEE")
    objs.append(add_box("Shop_Front", (21.6, 0.35, 4.8), (ox, oy - 8.05, oz + 2.45), mats["retail_storefront"], planar_uv=True))
    objs.append(add_box("Shop_Canopy", (23.8, 2.8, 0.36), (ox, oy - 9.2, oz + 5.15), mats["steel_dark"], bevel=0.05))
    # Upper recessed office/loft windows + parapet + rooftop AC ducts
    objs.append(add_box("Shop_UpWin", (23.3, 16.3, 4.4), (ox, oy, oz + 8.3), mats["condo_glass"], tile=8.0))
    objs.append(add_box("Shop_Parapet", (23.6, 16.6, 0.9), (ox, oy, oz + 11.9), mats["concrete_weathered"], bevel=0.08))
    objs.append(add_box("Shop_AC1", (3.0, 2.2, 1.4), (ox - 5.5, oy + 2.0, oz + 12.6), mats["corrugated_metal"], bevel=0.06))
    objs.append(add_box("Shop_AC2", (2.6, 1.9, 1.2), (ox + 4.5, oy - 1.5, oz + 12.5), mats["steel_galv"], bevel=0.06))
    return objs


# ==============================================================================
# 7. LUXURY WATERFRONT VILLA + REALISTIC AMERICAN GAS STATION
# ==============================================================================
def build_villa_luxury(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    objs.append(add_box("V_Deck", (24.0, 20.0, 1.15), (ox, oy, oz + 0.58), mats["concrete_curb"], bevel=0.1, tile=5))
    objs.append(add_box("V_PoolRim", (11.5, 5.2, 0.32), (ox + 4.5, oy - 6.2, oz + 1.12), mats["concrete_weathered"], bevel=0.05))
    objs.append(add_box("V_PoolW", (10.7, 4.4, 0.16), (ox + 4.5, oy - 6.2, oz + 1.26), mats["pool_water"]))
    objs.append(add_box("V_GF_Gl", (17.2, 9.8, 4.0), (ox - 2.0, oy + 2.2, oz + 3.15), mats["condo_glass"], tile=7))
    objs.append(add_box("V_GF_Wall", (1.2, 10.6, 4.4), (ox - 10.8, oy + 2.2, oz + 3.35), mats["stucco_ivory"], bevel=0.1, tile=5))
    objs.append(add_box("V_Soffit", (22.0, 12.2, 0.32), (ox + 0.5, oy + 0.6, oz + 5.32), mats["wood_cedar"], bevel=0.04, tile=4))
    objs.append(add_box("V_UF_Body", (22.4, 12.6, 4.2), (ox + 0.5, oy + 0.6, oz + 7.58), mats["stucco_ivory"], bevel=0.14, tile=5))
    objs.append(add_box("V_UF_Gl", (19.6, 13.0, 2.85), (ox + 0.5, oy + 0.6, oz + 7.5), mats["condo_glass"], tile=7))
    objs.append(add_box("V_Rail", (12.0, 0.16, 1.05), (ox + 5.0, oy - 5.5, oz + 5.92), mats["glass_balcony"]))
    objs.append(add_cyl("V_Col1", 0.22, 4.2, 12, (ox + 9.8, oy - 4.4, oz + 3.2), mats["steel_dark"]))
    objs.append(add_cyl("V_Col2", 0.22, 4.2, 12, (ox + 9.8, oy + 5.2, oz + 3.2), mats["steel_dark"]))
    # Built-in tropical garden hedge along villa perimeter
    objs.append(add_bush_cluster_mesh("V_Hedge", (ox - 7.0, oy - 8.2, oz + 1.15), 8.2, 2.2, 1.45, mats, seed=31))
    return objs


def build_gas_station(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    objs.append(add_box("G_Pad", (28.0, 22.0, 0.28), (ox, oy, oz + 0.14), mats["concrete_dark"], bevel=0.05, tile=6))
    objs.append(add_box("G_Canopy", (19.2, 11.0, 1.15), (ox, oy - 3.5, oz + 5.8), mats["concrete_weathered"], bevel=0.12, tile=5))
    objs.append(add_box("G_Fascia", (19.4, 11.2, 0.46), (ox, oy - 3.5, oz + 5.95), mats["gas_teal"]))
    objs.append(add_box("G_Stripe", (19.44, 11.24, 0.16), (ox, oy - 3.5, oz + 5.55), mats["gas_amber"]))
    for lx in (-6.0, 0.0, 6.0):
        objs.append(add_box(f"G_LED_{lx}", (2.8, 5.8, 0.08), (ox + lx, oy - 3.5, oz + 5.2), mats["warm_lobby"]))
    for ix, px in enumerate((-6.0, -2.0, 2.0, 6.0)):
        if ix in (0, 3):
            objs.append(add_box(f"G_Col_{ix}", (0.68, 0.68, 5.4), (ox + px, oy - 3.5, oz + 2.85), mats["steel_galv"], bevel=0.05))
        objs.append(add_box(f"G_Curb_{ix}", (1.3, 4.2, 0.24), (ox + px, oy - 3.5, oz + 0.36), mats["concrete_curb"], bevel=0.04))
        objs.append(add_box(f"G_Pump_{ix}", (0.78, 1.32, 1.85), (ox + px, oy - 3.5, oz + 1.38), mats["steel_dark"], bevel=0.05))
        objs.append(add_box(f"G_PumpTop_{ix}", (0.82, 1.36, 0.38), (ox + px, oy - 3.5, oz + 2.15), mats["gas_teal"], bevel=0.04))
        for by in (-5.3, -1.7):
            objs.append(add_cyl(f"G_Bol_{ix}_{by}", 0.10, 0.95, 10, (ox + px, oy + by, oz + 0.72), mats["barrier_yellow"]))
    objs.append(add_box("G_Store", (17.0, 7.4, 4.6), (ox, oy + 6.4, oz + 2.55), mats["brick_weathered"], bevel=0.08, tile=4))
    objs.append(add_box("G_StoreFront", (15.4, 0.35, 3.4), (ox, oy + 2.65, oz + 2.0), mats["retail_storefront"], planar_uv=True))
    objs.append(add_box("G_PylonPole", (0.52, 0.42, 9.2), (ox + 12.2, oy - 9.0, oz + 4.7), mats["steel_dark"]))
    objs.append(add_box("G_PylonSign", (2.6, 0.50, 4.2), (ox + 12.2, oy - 9.0, oz + 7.4), mats["gas_teal"], bevel=0.06))
    objs.append(add_box("G_PylonPrice", (2.1, 0.56, 2.2), (ox + 12.2, oy - 9.0, oz + 6.9), mats["sign_white"]))
    return objs


# ==============================================================================
# 8. 100X REALISTIC DARK-BARK FLORIDA PALM TREES (GTA VI Ref #1, #3, #4!)
# ==============================================================================
def build_real_florida_palm(mats, height=14.2, lean_x=1.8, lean_y=0.6, seed=42, prefix="RealPalm", offset=(0, 0, 0)):
    rng = random.Random(seed)
    ox, oy, oz = offset
    objs = []

    # 1. Dark heavily-ringed rough fibrous bark trunk (deep umber-brown, NOT pale tan!)
    bm = bmesh.new()
    rings = 24
    sides = 10
    ring_verts = []
    top_pos = Vector((0, 0, 0))
    for i in range(rings + 1):
        t = i / rings
        cx = lean_x * (t ** 1.4) + math.sin(t * math.pi) * 0.32
        cy = lean_y * (t ** 1.4)
        cz = height * t
        base_r = 0.42 * (1.0 - t * 0.54)
        if i == 0:
            base_r *= 1.38
        # Pronounced fibrous horizontal bark boot rings!
        ridge = 1.0 + (0.095 if (i % 2 == 1 and i > 1) else -0.04)
        r = base_r * ridge
        if i == rings:
            top_pos = Vector((cx, cy, cz))
        verts = []
        for s in range(sides):
            ang = (s / sides) * math.tau
            verts.append(bm.verts.new((cx + math.cos(ang) * r, cy + math.sin(ang) * r, cz)))
        ring_verts.append(verts)
    for i in range(rings):
        r0, r1 = ring_verts[i], ring_verts[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    bm.faces.new(ring_verts[-1])
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        for loop in face.loops:
            v = loop.vert.co
            ang = math.atan2(v.y, v.x) / math.tau + 0.5
            loop[uv_layer].uv = (ang * 2.2, v.z * 0.72)
    me_t = bpy.data.meshes.new(f"{prefix}_Trunk")
    bm.to_mesh(me_t)
    bm.free()
    for p in me_t.polygons:
        p.use_smooth = True
    ot = bpy.data.objects.new(f"{prefix}_Trunk", me_t)
    bpy.context.scene.collection.objects.link(ot)
    ot.location = (ox, oy, oz)
    ot.data.materials.append(mats["palm_bark_dark"])
    objs.append(ot)

    # 2. Shaggy dark-brown dead leaf-boot collar right beneath the crown (EXACT Ref #1 foreground palm detail!)
    objs.append(add_cyl(f"{prefix}_Collar", 0.34, 1.35, 10, (ox + top_pos.x, oy + top_pos.y, oz + top_pos.z - 0.65), mats["palm_collar_boot"], r2=0.26, tile=1.5))

    # 3. 32 Rich Multi-Toned Deep Olive-Emerald Arching Feathery Pinnate Fronds + 4 Sun-Dried Tan Lower Fronds!
    bm_olive = bmesh.new()
    bm_deep = bmesh.new()
    bm_dry = bmesh.new()
    tiers = [
        (7, 0.78, 3.2, 0.55, bm_olive),
        (12, 0.30, 4.6, 1.45, bm_olive),
        (9, -0.14, 4.3, 2.15, bm_deep),
        (4, -0.52, 3.1, 2.35, bm_dry),  # Realistic sun-dried lower drooping tan-brown fronds!
    ]
    for count, pitch_base, length, droop, target_bm in tiers:
        for k in range(count):
            yaw = (k / count) * math.tau + rng.uniform(-0.22, 0.22)
            flen = length * rng.uniform(0.88, 1.14)
            pitch = pitch_base + rng.uniform(-0.14, 0.14)
            f_droop = droop * rng.uniform(0.88, 1.18)
            cos_y, sin_y = math.cos(yaw), math.sin(yaw)

            segs = 12
            spine = []
            for s in range(segs + 1):
                u = s / segs
                r_dist = u * flen
                z_off = math.sin(pitch) * r_dist - f_droop * (u ** 2.1)
                spine.append(top_pos + Vector((cos_y * r_dist, sin_y * r_dist, z_off)))

            side_dir = Vector((-sin_y, cos_y, 0.0))
            for s in range(1, segs):
                u = s / segs
                p0, p1 = spine[s], spine[s + 1]
                fwd = (p1 - p0).normalized()
                width = math.sin(u * math.pi) * 0.96 + 0.14
                for sign in (-1.0, 1.0):
                    ba = p0
                    bb = p0.lerp(p1, 0.72)
                    tip = p0.lerp(p1, 0.94) + side_dir * (sign * width) + fwd * (0.28 * width) + Vector((0, 0, -0.32 * width - 0.14 * u))
                    mid = p0.lerp(p1, 0.45) + side_dir * (sign * width * 0.62) + fwd * (0.12 * width) + Vector((0, 0, -0.06 * width))
                    va, vb, vm, vt = target_bm.verts.new(ba), target_bm.verts.new(bb), target_bm.verts.new(mid), target_bm.verts.new(tip)
                    try:
                        target_bm.faces.new((va, vb, vt, vm))
                    except ValueError:
                        pass

    for suf, tbm, mat in [("FrondsOlive", bm_olive, mats["palm_frond_olive"]), ("FrondsDeep", bm_deep, mats["palm_frond_deep"]), ("FrondsDry", bm_dry, mats["palm_frond_dry"])]:
        me_f = bpy.data.meshes.new(f"{prefix}_{suf}")
        tbm.to_mesh(me_f)
        tbm.free()
        for p in me_f.polygons:
            p.use_smooth = True
        of = bpy.data.objects.new(f"{prefix}_{suf}", me_f)
        bpy.context.scene.collection.objects.link(of)
        of.location = (ox, oy, oz)
        of.data.materials.append(mat)
        objs.append(of)
    return objs


# ==============================================================================
# 9. DENSE FLORIDA LIVE OAK + RED ROYAL POINCIANA TREE (GTA VI Ref #2, #3, #5!)
# ==============================================================================
def build_tropical_tree(mats, flowering_red=False, prefix="OakTree", seed=108, offset=(0, 0, 0)):
    rng = random.Random(seed)
    ox, oy, oz = offset
    objs = []
    bm = bmesh.new()

    def branch(p0, p1, r0, r1, segs=7):
        vec = p1 - p0
        if vec.length < 0.05:
            return
        z_a = vec.normalized()
        up = Vector((0, 0, 1)) if abs(z_a.z) < 0.95 else Vector((1, 0, 0))
        x_a = z_a.cross(up).normalized()
        y_a = z_a.cross(x_a).normalized()
        ring0, ring1 = [], []
        for i in range(segs):
            a = (i / segs) * math.tau
            off = x_a * math.cos(a) + y_a * math.sin(a)
            ring0.append(bm.verts.new(p0 + off * r0))
            ring1.append(bm.verts.new(p1 + off * r1))
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))

    branch(Vector((0, 0, 0)), Vector((0.2, -0.1, 2.6)), 0.45, 0.28)
    tips = []
    for k in range(7):
        ang = (k / 7) * math.tau + rng.uniform(-0.25, 0.25)
        st = Vector((0.18, -0.08, 2.3 + (k % 3) * 0.45))
        tip = st + Vector((math.cos(ang) * rng.uniform(2.2, 3.6), math.sin(ang) * rng.uniform(2.2, 3.6), rng.uniform(1.8, 3.1)))
        branch(st, tip, 0.19, 0.07)
        tips.append(tip)
    tips.append(Vector((0.2, 0.0, 5.6)))

    me_t = bpy.data.meshes.new(f"{prefix}_Trunk")
    bm.to_mesh(me_t)
    bm.free()
    for p in me_t.polygons:
        p.use_smooth = True
    ot = bpy.data.objects.new(f"{prefix}_Trunk", me_t)
    bpy.context.scene.collection.objects.link(ot)
    ot.location = (ox, oy, oz)
    ot.data.materials.append(mats["palm_bark_dark"])
    apply_box_uv(ot, 1.5)
    objs.append(ot)

    # Photorealistic alpha-cutout botanical leaf-branch canopy cards (ZERO clay spheres!)
    bm_l = bmesh.new()
    uv_layer = bm_l.loops.layers.uv.verify()
    for tip in tips:
        for k in range(18):
            c = tip + Vector((rng.uniform(-1.9, 1.9), rng.uniform(-1.9, 1.9), rng.uniform(-0.7, 1.35)))
            sz = rng.uniform(1.85, 2.95)
            yaw = rng.uniform(0, math.tau)
            pitch = rng.uniform(-0.55, 1.25) if (k % 3 != 0) else rng.uniform(-0.25, 0.35)
            roll = rng.uniform(-0.45, 0.45)
            _add_leaf_card(bm_l, uv_layer, c, sz, yaw, pitch, roll)
    me_l = bpy.data.meshes.new(f"{prefix}_LeafCanopy")
    bm_l.to_mesh(me_l)
    bm_l.free()
    for p in me_l.polygons:
        p.use_smooth = True
    ol = bpy.data.objects.new(f"{prefix}_LeafCanopy", me_l)
    bpy.context.scene.collection.objects.link(ol)
    ol.location = (ox, oy, oz)
    ol.data.materials.append(mats["foliage_poinciana"] if flowering_red else mats["foliage_oak"])
    objs.append(ol)
    return objs


# ==============================================================================
# 10. CURBED TROPICAL HEDGE PLANTER ISLAND (GTA VI Ref #1 & #4!)
# ==============================================================================
def build_planter_hedge(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    objs.append(add_box("Pl_Curb", (6.8, 2.4, 0.42), (ox, oy, oz + 0.21), mats["concrete_curb"], bevel=0.06, tile=3))
    objs.append(add_box("Pl_Soil", (6.3, 1.9, 0.14), (ox, oy, oz + 0.38), mats["mulch_soil"], tile=2))
    objs.append(add_bush_cluster_mesh("Pl_BushDark", (ox, oy, oz + 0.42), 6.0, 1.8, 1.3, mats, seed=14))
    objs.append(add_bush_cluster_mesh("Pl_BushMid", (ox + 0.2, oy, oz + 0.65), 5.6, 1.5, 1.05, mats, seed=15))
    return objs


# ==============================================================================
# 11. AMERICAN WOODEN UTILITY POLE + SAGGING OVERHEAD POWER LINES (Ref #2, #3, #5!)
# ==============================================================================
def build_utility_pole_cables(mats, span=36.0, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Weathered dark wooden timber pole (11.5m tall)
    objs.append(add_cyl("Pole_Main", 0.20, 11.5, 10, (ox, oy, oz + 5.75), mats["wood_pole"], r2=0.14, tile=2.5))
    # Double wooden crossarms + steel braces
    for cz in (9.6, 10.6):
        objs.append(add_box(f"Pole_Arm_{cz}", (3.2, 0.16, 0.18), (ox, oy, oz + cz), mats["wood_pole"], tile=2))
        for ix in (-1.35, -0.55, 0.55, 1.35):
            objs.append(add_cyl(f"Pole_Ins_{cz}_{ix}", 0.055, 0.18, 6, (ox + ix, oy, oz + cz + 0.16), mats["steel_galv"]))
    # Cylindrical grey pole-mounted distribution transformer!
    objs.append(add_cyl("Pole_Trans", 0.26, 0.95, 10, (ox + 0.42, oy - 0.22, oz + 8.1), mats["steel_galv"]))
    # Streetlight arm projecting over the roadway (+X)
    objs.append(add_cyl("Pole_LampArm", 0.045, 2.8, 8, (ox + 1.4, oy, oz + 8.8), mats["steel_galv"], rot=(0, math.pi * 0.46, 0)))
    objs.append(add_box("Pole_LampHead", (0.72, 0.30, 0.14), (ox + 2.7, oy, oz + 8.95), mats["steel_dark"], bevel=0.03))
    objs.append(add_box("Pole_LampGlow", (0.52, 0.22, 0.05), (ox + 2.7, oy, oz + 8.86), mats["warm_lobby"]))

    # 5 REAL SAGGING PARABOLIC CATENARY BLACK POWER LINES spanning +Y (0..36m)!
    bm = bmesh.new()
    cable_coords = [(-1.35, 10.75, 1.25), (0.55, 10.75, 1.20), (1.35, 10.75, 1.30), (-1.35, 9.75, 1.45), (1.35, 9.75, 1.40)]
    segs = 10
    for cx, cz, sag in cable_coords:
        pts = []
        for s in range(segs + 1):
            u = s / segs
            y_pos = u * span
            z_pos = cz - sag * 4.0 * u * (1.0 - u)
            pts.append(Vector((cx, y_pos, z_pos)))
        for s in range(segs):
            p0, p1 = pts[s], pts[s + 1]
            # Crisp thin 3-sided cable prism (visible silhouette against Florida sky!)
            r = 0.028
            o0 = [Vector((r, 0, 0)), Vector((-r * 0.5, 0, r * 0.86)), Vector((-r * 0.5, 0, -r * 0.86))]
            v0 = [bm.verts.new(p0 + d) for d in o0]
            v1 = [bm.verts.new(p1 + d) for d in o0]
            for k in range(3):
                kn = (k + 1) % 3
                bm.faces.new((v0[k], v0[kn], v1[kn], v1[k]))
    me_c = bpy.data.meshes.new("Pole_Cables")
    bm.to_mesh(me_c)
    bm.free()
    oc = bpy.data.objects.new("Pole_Cables", me_c)
    bpy.context.scene.collection.objects.link(oc)
    oc.location = (ox, oy, oz)
    oc.data.materials.append(mats["cable_black"])
    objs.append(oc)
    return objs


# ==============================================================================
# 12. AMERICAN ROADSIDE BILLBOARDS WITH REAR STEEL TRUSS BACKING (Ref #3 & #5!)
# ==============================================================================
def build_billboard(mats, ad_mat_key="billboard_diving", prefix="BB1", offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Heavy support columns tucked cleanly BEHIND the sign panel (zero poke-through on ad face!)
    for sx in (-3.6, 3.6):
        objs.append(add_cyl(f"{prefix}_Post_{sx}", 0.28, 10.2, 10, (ox + sx, oy + 0.48, oz + 5.1), mats["steel_dark"]))
    # Main steel sign frame + weathered front ad canvas + steel catwalk & floodlights
    objs.append(add_box(f"{prefix}_Frame", (12.4, 0.32, 6.2), (ox, oy, oz + 9.2), mats["steel_dark"], bevel=0.05))
    objs.append(add_box(f"{prefix}_Front", (11.8, 0.08, 5.7), (ox, oy - 0.20, oz + 9.2), mats[ad_mat_key], planar_uv=True))
    # Rear exposed steel truss framing (just like Ref #5!)
    for rx in (-4.8, -2.4, 0.0, 2.4, 4.8):
        objs.append(add_box(f"{prefix}_RibV_{rx}", (0.16, 0.36, 5.8), (ox + rx, oy + 0.28, oz + 9.2), mats["steel_galv"]))
    for rz in (7.4, 9.2, 11.0):
        objs.append(add_box(f"{prefix}_RibH_{rz}", (11.8, 0.26, 0.16), (ox, oy + 0.34, oz + rz), mats["steel_galv"]))
    objs.append(add_box(f"{prefix}_Catwalk", (12.2, 1.0, 0.10), (ox, oy - 0.72, oz + 5.95), mats["steel_galv"]))
    for lx in (-4.0, 0.0, 4.0):
        objs.append(add_box(f"{prefix}_Lamp_{lx}", (0.45, 0.25, 0.14), (ox + lx, oy - 1.35, oz + 6.05), mats["steel_dark"]))
    return objs


# ==============================================================================
# 13. WEATHERED US TRAFFIC SIGNAL, HIGHWAY GANTRY, BRIDGE PYLON & BARRIERS
# ==============================================================================
def build_traffic_signal_real(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    objs.append(add_cyl("TS_Base", 0.30, 0.55, 10, (ox, oy, oz + 0.28), mats["concrete_curb"]))
    objs.append(add_cyl("TS_Pole", 0.16, 7.2, 10, (ox, oy, oz + 3.85), mats["steel_galv"], r2=0.11))
    objs.append(add_cyl("TS_Arm", 0.11, 8.8, 10, (ox + 4.4, oy, oz + 6.85), mats["steel_galv"], rot=(0, math.pi * 0.5, 0), r2=0.06))
    objs.append(add_box("TS_StreetBlade", (2.4, 0.08, 0.42), (ox + 2.2, oy, oz + 6.85), mats["sign_green"]))
    for hx in (4.0, 7.4):
        # Black signal backplate + hooded housing + recessed lenses
        objs.append(add_box(f"TS_Back_{hx}", (0.66, 0.08, 1.48), (ox + hx, oy + 0.10, oz + 6.15), mats["steel_dark"]))
        objs.append(add_box(f"TS_Head_{hx}", (0.44, 0.38, 1.24), (ox + hx, oy, oz + 6.15), mats["steel_dark"], bevel=0.04))
        objs.append(add_cyl(f"TS_R_{hx}", 0.11, 0.08, 10, (ox + hx, oy - 0.20, oz + 6.50), mats["sig_red"], rot=(math.pi * 0.5, 0, 0)))
        objs.append(add_cyl(f"TS_A_{hx}", 0.11, 0.08, 10, (ox + hx, oy - 0.20, oz + 6.15), mats["sig_amber"], rot=(math.pi * 0.5, 0, 0)))
        objs.append(add_cyl(f"TS_G_{hx}", 0.11, 0.08, 10, (ox + hx, oy - 0.20, oz + 5.80), mats["sig_green"], rot=(math.pi * 0.5, 0, 0)))
    return objs


def build_construction_barriers(mats, offset=(0, 0, 0)):
    """Row of weathered alternating Yellow & White concrete construction barriers (GTA VI Ref #2!)."""
    ox, oy, oz = offset
    objs = []
    for i in range(3):
        bx = ox + (i - 1) * 3.15
        m = mats["barrier_yellow"] if i % 2 == 0 else mats["concrete_weathered"]
        objs.append(add_box(f"Bar_Bot_{i}", (3.0, 0.68, 0.34), (bx, oy, oz + 0.17), m, bevel=0.04, tile=2))
        objs.append(add_box(f"Bar_Top_{i}", (2.96, 0.36, 0.66), (bx, oy, oz + 0.65), m, bevel=0.05, tile=2))
    return objs


def build_highway_gantry_real(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    span = 23.0
    for sx in (-span * 0.5, span * 0.5):
        objs.append(add_box(f"HG_Foot_{sx}", (1.3, 1.3, 1.0), (ox + sx, oy, oz + 0.5), mats["concrete_curb"], bevel=0.06))
        objs.append(add_cyl(f"HG_Post_{sx}", 0.26, 9.0, 10, (ox + sx, oy, oz + 5.0), mats["steel_galv"]))
    for tz in (8.2, 9.3):
        for ty in (-0.36, 0.36):
            objs.append(add_box(f"HG_Chord_{tz}_{ty}", (span + 0.6, 0.14, 0.14), (ox, oy + ty, oz + tz), mats["steel_galv"]))
    for sx, w in [(-5.0, 7.0), (5.0, 6.4)]:
        objs.append(add_box(f"HG_Sign_{sx}", (w, 0.14, 2.4), (ox + sx, oy - 0.45, oz + 8.7), mats["sign_green"], bevel=0.04))
        objs.append(add_box(f"HG_T1_{sx}", (w * 0.66, 0.16, 0.24), (ox + sx, oy - 0.46, oz + 9.05), mats["sign_white"]))
        objs.append(add_box(f"HG_T2_{sx}", (w * 0.44, 0.16, 0.20), (ox + sx, oy - 0.46, oz + 8.45), mats["sign_white"]))
    return objs


def build_bridge_pylon_real(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    for side in (-11.0, 11.0):
        objs.append(add_box(f"BP_Pier_{side}", (3.8, 5.2, 10.0), (ox + side, oy, oz + 5.0), mats["concrete_dark"], bevel=0.22, tile=6))
        lean = -0.105 if side > 0 else 0.105
        objs.append(add_box(f"BP_Leg_{side}", (2.3, 3.0, 38.0), (ox + side * 0.82, oy, oz + 27.5), mats["concrete_weathered"], rot=(0, lean, 0), bevel=0.2, tile=6))
    objs.append(add_box("BP_CL", (21.0, 2.4, 2.2), (ox, oy, oz + 12.5), mats["concrete_weathered"], bevel=0.14))
    objs.append(add_box("BP_CH", (16.5, 2.2, 2.4), (ox, oy, oz + 34.0), mats["concrete_weathered"], bevel=0.14))
    objs.append(add_box("BP_Apex", (14.5, 2.8, 3.2), (ox, oy, oz + 45.8), mats["concrete_weathered"], bevel=0.2))
    objs.append(add_cyl("BP_BL", 0.24, 0.36, 10, (ox - 6.2, oy, oz + 47.8), mats["sig_red"]))
    objs.append(add_cyl("BP_BR", 0.24, 0.36, 10, (ox + 6.2, oy, oz + 47.8), mats["sig_red"]))
    for side_x in (-7.2, 7.2):
        for dy_dir in (-1.0, 1.0):
            for k in range(1, 6):
                p_top = Vector((ox + side_x * 0.9, oy + dy_dir * 0.9, oz + 27.0 + k * 3.4))
                p_bot = Vector((ox + side_x * 1.38, oy + dy_dir * (k * 9.5), oz + 1.2))
                vec = p_top - p_bot
                mid = (p_top + p_bot) * 0.5
                rot_q = Vector((0, 0, 1)).rotation_difference(vec.normalized())
                objs.append(add_cyl(f"BP_C_{side_x}_{dy_dir}_{k}", 0.085, vec.length, 6, mid, mats["steel_galv"], rot=rot_q.to_euler()))
    return objs


def _loft_vehicle_shell(name, sections, mat, loc=(0, 0, 0), subsurf=1):
    """Builds a sleek aerodynamic curved car/truck body by lofting symmetric cross-section profiles + Catmull-Clark Subsurf!"""
    bm = bmesh.new()
    rings = []
    for y, hw_bot, hw_mid, hw_top, z_bot, z_mid, z_top in sections:
        # 8-point symmetric cross-section ring around the vehicle body!
        pts = [
            (-hw_bot, y, z_bot),
            (-hw_mid, y, z_mid),
            (-hw_top, y, z_top),
            (0.0, y, z_top + 0.03),
            (hw_top, y, z_top),
            (hw_mid, y, z_mid),
            (hw_bot, y, z_bot),
            (0.0, y, z_bot - 0.02),
        ]
        rings.append([bm.verts.new(p) for p in pts])
    n = len(rings[0])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(n):
            kn = (k + 1) % n
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.data.materials.append(mat)
    if subsurf > 0:
        mod = obj.modifiers.new("Subsurf", "SUBSURF")
        mod.levels = subsurf
        mod.render_levels = subsurf
    return obj


# ==============================================================================
# 14. SCULPTED AERODYNAMIC PARKED SUV + AMERICAN DELIVERY BOX TRUCK (Ref #2 & #3!)
# ==============================================================================
def build_parked_suv(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Sharp sculpted modern luxury SUV (Range Rover / BMW X5 proportions — crisp beltline & visible dark tinted glass!)
    # Lower sculpted body (beltline z = 1.05, hood slopes cleanly forward!)
    lower_sections = [
        (-2.34, 0.86, 0.96, 0.92, 0.30, 0.68, 1.06),  # Rear bumper & tailgate
        (-1.80, 0.92, 0.99, 0.94, 0.26, 0.72, 1.08),  # Rear quarter fender
        (-0.20, 0.92, 0.98, 0.94, 0.26, 0.72, 1.08),  # Doors
        (1.08,  0.91, 0.98, 0.92, 0.27, 0.72, 1.07),  # Front fender / cowl
        (2.08,  0.88, 0.96, 0.86, 0.29, 0.70, 0.98),  # Front sculpted hood
        (2.38,  0.76, 0.86, 0.78, 0.32, 0.62, 0.84),  # Nose & grille fascia
    ]
    objs.append(_loft_vehicle_shell("SUV_Lower", lower_sections, mats["car_silver"], (ox, oy, oz), subsurf=1))

    # Crisp wraparound tinted greenhouse glass cabin (dark reflective glass clearly visible on all 4 sides!)
    glass_sections = [
        (-2.14, 0.86, 0.82, 0.76, 1.04, 1.38, 1.66),  # Angled rear tailgate window
        (-1.52, 0.89, 0.85, 0.78, 1.05, 1.42, 1.72),  # Rear side quarter glass
        (-0.25, 0.90, 0.86, 0.79, 1.05, 1.42, 1.74),  # Side door glass
        (0.56,  0.88, 0.84, 0.77, 1.05, 1.40, 1.70),  # Front A-pillar & top windshield
        (1.14,  0.86, 0.84, 0.78, 1.03, 1.12, 1.18),  # Base of raked windshield
    ]
    objs.append(_loft_vehicle_shell("SUV_Glass", glass_sections, mats["glass_dark"], (ox, oy, oz), subsurf=1))

    # Sculpted body-colored roof panel & D/A pillars framing the dark greenhouse!
    objs.append(add_box("SUV_Roof", (1.58, 2.38, 0.10), (ox, oy - 0.68, oz + 1.72), mats["car_silver"], bevel=0.05))
    objs.append(add_box("SUV_Spoiler", (1.60, 0.34, 0.10), (ox, oy - 1.98, oz + 1.69), mats["car_black"], rot=(0.12, 0, 0), bevel=0.03))
    # Sleek tapered Thule aerodynamic roof cargo pod + roof rails (exact Ref #3 silver SUV detail!)
    pod_sections = [
        (-1.45, 0.24, 0.34, 0.24, 1.78, 1.88, 1.97),
        (-0.80, 0.36, 0.44, 0.32, 1.79, 1.96, 2.08),
        (0.10,  0.34, 0.42, 0.30, 1.79, 1.94, 2.05),
        (0.65,  0.18, 0.24, 0.14, 1.78, 1.85, 1.90),
    ]
    objs.append(_loft_vehicle_shell("SUV_RoofPod", pod_sections, mats["car_black"], (ox, oy, oz), subsurf=1))

    # Front grille, license plate, sleek LED headlights, wraparound ruby taillights, rear diffuser & wing mirrors!
    objs.append(add_box("SUV_Grille", (1.16, 0.12, 0.32), (ox, oy + 2.36, oz + 0.64), mats["steel_dark"], bevel=0.03))
    objs.append(add_box("SUV_Plate", (0.36, 0.06, 0.18), (ox, oy - 2.33, oz + 0.68), mats["sign_white"]))
    objs.append(add_box("SUV_RearTrim", (1.68, 0.08, 0.07), (ox, oy - 2.32, oz + 0.90), mats["steel_dark"]))
    for sx in (-0.68, 0.68):
        objs.append(add_box(f"SUV_HL_{sx}", (0.40, 0.16, 0.14), (ox + sx, oy + 2.28, oz + 0.80), mats["car_headlight"], bevel=0.03))
        objs.append(add_box(f"SUV_TL_{sx}", (0.52, 0.14, 0.15), (ox + sx, oy - 2.29, oz + 0.92), mats["barrier_red"], bevel=0.03))
        objs.append(add_box(f"SUV_Mir_{sx}", (0.24, 0.16, 0.12), (ox + sx * 1.54, oy + 0.72, oz + 1.15), mats["car_silver"], bevel=0.04))
    objs.append(add_box("SUV_Diffuser", (1.62, 0.18, 0.22), (ox, oy - 2.30, oz + 0.36), mats["steel_dark"], bevel=0.04))

    # Deep alloy wheels + dark tires cleanly seated at ground
    for wx in (-0.90, 0.90):
        for wy in (-1.42, 1.40):
            objs.append(add_cyl(f"SUV_W_{wx}_{wy}", 0.39, 0.28, 18, (ox + wx, oy + wy, oz + 0.39), mats["tire_rubber"], rot=(0, math.pi * 0.5, 0)))
            objs.append(add_cyl(f"SUV_R_{wx}_{wy}", 0.25, 0.30, 14, (ox + wx, oy + wy, oz + 0.39), mats["steel_galv"], rot=(0, math.pi * 0.5, 0)))
    return objs


def build_parked_box_truck(mats, offset=(0, 0, 0)):
    ox, oy, oz = offset
    objs = []
    # Smooth sculpted modern American commercial box truck cab (Ford E-Series / Isuzu NPR — Ref #2!)
    cab_sections = [
        (1.32, 0.96, 1.04, 0.94, 0.55, 1.48, 2.38),
        (2.15, 0.96, 1.04, 0.92, 0.55, 1.48, 2.34),
        (2.78, 0.95, 1.03, 0.86, 0.55, 1.42, 2.18),  # Windshield crown
        (3.15, 0.94, 1.02, 0.90, 0.52, 1.32, 1.48),  # Hood cowl
        (3.68, 0.88, 0.98, 0.84, 0.48, 1.12, 1.34),  # Sloped front nose
        (3.84, 0.82, 0.90, 0.74, 0.46, 0.86, 1.08),  # Front bumper fascia
    ]
    objs.append(_loft_vehicle_shell("Trk_Cab", cab_sections, mats["car_white"], (ox, oy, oz), subsurf=1))
    # Dark wraparound cab windshield & side door windows
    objs.append(add_box("Trk_Wind", (1.76, 0.14, 0.78), (ox, oy + 3.00, oz + 1.88), mats["glass_dark"], rot=(-0.38, 0, 0), bevel=0.04))
    objs.append(add_box("Trk_SideGl", (2.06, 1.15, 0.68), (ox, oy + 2.15, oz + 1.88), mats["glass_dark"], bevel=0.03))
    objs.append(add_box("Trk_Grille", (1.26, 0.12, 0.46), (ox, oy + 3.80, oz + 0.94), mats["steel_dark"], bevel=0.03))
    for sx in (-0.72, 0.72):
        objs.append(add_box(f"Trk_HL_{sx}", (0.28, 0.12, 0.18), (ox + sx, oy + 3.76, oz + 0.94), mats["car_headlight"], bevel=0.02))
        objs.append(add_box(f"Trk_Mir_{sx}", (0.14, 0.12, 0.36), (ox + sx * 1.62, oy + 2.65, oz + 1.86), mats["steel_dark"], bevel=0.02))

    # Crisp corrugated white aluminum cargo box + metallic corner extrusions + rear roll-up door + step bumper!
    objs.append(add_box("Trk_Box", (2.34, 4.95, 2.48), (ox, oy - 1.15, oz + 2.20), mats["car_white"], bevel=0.10))
    objs.append(add_box("Trk_BoxRoof", (2.38, 5.00, 0.14), (ox, oy - 1.15, oz + 3.44), mats["steel_galv"], bevel=0.04))
    objs.append(add_box("Trk_RearDoor", (2.04, 0.10, 2.16), (ox, oy - 3.62, oz + 2.16), mats["corrugated_metal"]))
    objs.append(add_box("Trk_Chassis", (1.88, 6.9, 0.42), (ox, oy + 0.15, oz + 0.78), mats["steel_dark"]))
    objs.append(add_box("Trk_FrontBump", (2.12, 0.24, 0.28), (ox, oy + 3.88, oz + 0.54), mats["steel_galv"], bevel=0.04))
    objs.append(add_box("Trk_RearStep", (2.28, 0.34, 0.14), (ox, oy - 3.72, oz + 0.68), mats["steel_galv"], bevel=0.02))
    for sx in (-0.82, 0.82):
        objs.append(add_box(f"Trk_TL_{sx}", (0.34, 0.08, 0.14), (ox + sx, oy - 3.66, oz + 0.92), mats["barrier_red"]))
    for wx in (-1.02, 1.02):
        for wy in (-2.25, 2.55):
            objs.append(add_cyl(f"Trk_W_{wx}_{wy}", 0.46, 0.34, 18, (ox + wx, oy + wy, oz + 0.46), mats["tire_rubber"], rot=(0, math.pi * 0.5, 0)))
            objs.append(add_cyl(f"Trk_R_{wx}_{wy}", 0.25, 0.36, 12, (ox + wx, oy + wy, oz + 0.46), mats["steel_galv"], rot=(0, math.pi * 0.5, 0)))
    return objs


def convert_ph_props_v2():
    props = [
        ("street_lamp_02", "prop_street_lamp.glb", True),
        ("concrete_road_barrier", "prop_barrier.glb", False),
        ("modular_chainlink_fence", "prop_chainlink_fence.glb", False),
        ("metal_trash_can", "prop_trash_can.glb", False),
        ("rock_moss_set_02", "prop_coastal_rocks.glb", False),
        ("outdoor_table_chair_set_01", "prop_cafe_set.glb", False),
        ("utility_box_01", "prop_utility_box.glb", False),
    ]
    summary = {}
    for folder, out_name, add_bulb in props:
        gltf_path = RAW_PH / folder / f"{folder}_1k.gltf"
        if not gltf_path.exists():
            continue
        clear_scene()
        bpy.ops.import_scene.gltf(filepath=str(gltf_path))
        meshes = [o for o in bpy.data.objects if o.type == "MESH"]
        if not meshes:
            continue
        min_x = min_y = min_z = 1e9
        max_x = max_y = -1e9
        for o in meshes:
            for c in o.bound_box:
                wc = o.matrix_world @ Vector(c)
                min_x = min(min_x, wc.x); max_x = max(max_x, wc.x)
                min_y = min(min_y, wc.y); max_y = max(max_y, wc.y)
                min_z = min(min_z, wc.z)
        cx, cy = (min_x + max_x) * 0.5, (min_y + max_y) * 0.5
        for o in list(bpy.data.objects):
            if o.parent is None:
                o.location.x -= cx
                o.location.y -= cy
                o.location.z -= min_z
        if add_bulb:
            mats = build_materials_v2()
            max_z = max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
            add_cyl("LampGlow", 0.16, 0.28, 10, (0, 0, max_z - 0.35), mats["warm_lobby"])
        summary[out_name] = export_glb(list(bpy.data.objects), out_name, join_meshes=True)
    return summary


def build_all_v2():
    print("=== HENZIA V2 — 100x PHOTOREALISTIC BLENDER 5.3.1 ASSET PIPELINE ===")
    summary = {}
    builders = [
        ("tower_apex.glb", lambda m: build_tower_apex(m)),
        ("tower_ocean_condo.glb", lambda m: build_tower_ocean_condo(m)),
        ("tower_artdeco.glb", lambda m: build_tower_artdeco(m)),
        ("tower_corporate.glb", lambda m: build_tower_corporate(m)),
        ("hotel_vice_pink.glb", lambda m: build_hotel_ocean_real(m, "stucco_ivory", "HotelIvory")),
        ("hotel_vice_teal.glb", lambda m: build_hotel_ocean_real(m, "stucco_sage", "HotelSage")),
        ("commercial_block.glb", lambda m: build_commercial_block(m)),
        ("parking_garage.glb", lambda m: build_parking_garage(m)),
        ("villa_luxury.glb", lambda m: build_villa_luxury(m)),
        ("gas_station.glb", lambda m: build_gas_station(m)),
        ("palm_tall.glb", lambda m: build_real_florida_palm(m, 14.2, 1.7, 0.6, 11, "PalmTall")),
        ("palm_curved.glb", lambda m: build_real_florida_palm(m, 11.4, 2.9, -0.8, 77, "PalmCurved")),
        ("tree_coastal.glb", lambda m: build_tropical_tree(m, False, "FloridaOak", 108)),
        ("tree_poinciana.glb", lambda m: build_tropical_tree(m, True, "PoincianaRed", 214)),
        ("planter_hedge.glb", lambda m: build_planter_hedge(m)),
        ("utility_pole_cables.glb", lambda m: build_utility_pole_cables(m, 36.0)),
        ("billboard_diving.glb", lambda m: build_billboard(m, "billboard_diving", "BBDive")),
        ("billboard_realty.glb", lambda m: build_billboard(m, "billboard_realty", "BBReal")),
        ("traffic_signal.glb", lambda m: build_traffic_signal_real(m)),
        ("barrier_construction.glb", lambda m: build_construction_barriers(m)),
        ("highway_gantry.glb", lambda m: build_highway_gantry_real(m)),
        ("bridge_pylon.glb", lambda m: build_bridge_pylon_real(m)),
        ("parked_suv.glb", lambda m: build_parked_suv(m)),
        ("parked_truck.glb", lambda m: build_parked_box_truck(m)),
    ]

    for fname, fn in builders:
        clear_scene()
        mats = build_materials_v2()
        objs = fn(mats)
        summary[fname] = export_glb(objs, fname, join_meshes=True)

    summary.update(convert_ph_props_v2())

    # Render photorealistic Florida late-afternoon showcase diorama in Blender EEVEE for visual inspection!
    clear_scene()
    mats = build_materials_v2()
    add_box("RoadGround", (260, 260, 0.2), (0, 0, -0.1), mats["roof_tar"], tile=12)
    build_tower_apex(mats, (-36, 30, 0))
    build_tower_ocean_condo(mats, (-4, 30, 0))
    build_tower_artdeco(mats, (28, 30, 0))
    build_parking_garage(mats, (-22, -4, 0))
    build_hotel_ocean_real(mats, "stucco_ivory", "H1", (10, -4, 0))
    build_commercial_block(mats, (40, -4, 0))
    build_real_florida_palm(mats, 14.2, 1.6, 0.4, 11, "P1", (-28, -20, 0))
    build_real_florida_palm(mats, 12.0, -2.0, 0.5, 77, "P2", (-6, -20, 0))
    build_tropical_tree(mats, True, "Poin1", 214, (22, -21, 0))
    build_planter_hedge(mats, (-14, -19, 0))
    build_utility_pole_cables(mats, 36.0, (-22, -32, 0))
    build_billboard(mats, "billboard_diving", "BB1", (32, -24, 0))
    build_parked_suv(mats, (8, -23, 0))
    build_parked_box_truck(mats, (16, -24, 0))

    # Crisp PureSky Florida afternoon HDRI + sharp directional sun!
    world = bpy.context.scene.world or bpy.data.worlds.new("FloridaWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new("ShaderNodeOutputWorld")
    wbg = wnt.nodes.new("ShaderNodeBackground")
    wbg.inputs["Strength"].default_value = 1.0
    wnt.links.new(wbg.outputs["Background"], wout.inputs["Surface"])
    hdri_p = ROOT / "public" / "hdri" / "kloofendal_48d_partly_cloudy_puresky_1k.hdr"
    if hdri_p.exists():
        env = wnt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(str(hdri_p), check_existing=True)
        wnt.links.new(env.outputs["Color"], wbg.inputs["Color"])

    sun_d = bpy.data.lights.new("FloridaSun", type="SUN")
    sun_d.energy = 4.8
    sun_d.color = (1.0, 0.94, 0.84)
    sun = bpy.data.objects.new("FloridaSun", sun_d)
    bpy.context.scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(58), math.radians(12), math.radians(-35))

    cam_d = bpy.data.cameras.new("CamV2")
    cam_d.lens = 28
    cam_d.clip_end = 600
    cam = bpy.data.objects.new("CamV2", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = (6, -68, 14)
    cam.rotation_euler = (Vector((6, 0, 14)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    p1 = str(PREVIEW_DIR / "henzia_v2_showcase.png")
    scene.render.filepath = p1
    bpy.ops.render.render(write_still=True)

    # Street-level hero close-up: dark-bark palm, leafy hedges, red Poinciana, sculpted SUV, box truck, billboard & hotel lobby!
    cam.location = (10, -46, 4.2)
    cam.rotation_euler = (Vector((14, -14, 5.2)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    p2 = str(PREVIEW_DIR / "henzia_v2_street.png")
    scene.render.filepath = p2
    bpy.ops.render.render(write_still=True)

    return {"exported": summary, "showcase": p1, "street": p2}


if __name__ == "__main__":
    print(build_all_v2())
