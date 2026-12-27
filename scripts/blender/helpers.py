import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

RAW_DIR = r"c:\Users\Max\Documents\henziMurders\assets_raw"
TEX_DIR = os.path.join(RAW_DIR, "textures")
CUST_DIR = os.path.join(RAW_DIR, "custom_textures")
MOD_DIR = os.path.join(RAW_DIR, "models")
HDRI_DIR = os.path.join(RAW_DIR, "hdri")

def clear_scene():
    # Never call read_factory_settings() — preserves Blender Lab MCP addon!
    if bpy.context.active_object and bpy.context.active_object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)
    for light in list(bpy.data.lights):
        if light.users == 0:
            bpy.data.lights.remove(light)
    for cam in list(bpy.data.cameras):
        if cam.users == 0:
            bpy.data.cameras.remove(cam)

def get_collection(name, parent=None):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col

def link_obj(obj, col_name):
    col = get_collection(col_name)
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj

def setup_cycles_gpu():
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons.get('cycles')
    if prefs:
        cp = prefs.preferences
        for backend in ('OPTIX', 'CUDA'):
            try:
                cp.compute_device_type = backend
                cp.get_devices()
                enabled = False
                for d in cp.devices:
                    if d.type == backend:
                        d.use = True
                        enabled = True
                    else:
                        d.use = False
                if enabled:
                    scene.cycles.device = 'GPU'
                    break
            except Exception:
                pass
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    scene.cycles.samples = 64
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 8
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    # Filmic / AgX cinema color management
    try:
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        scene.view_settings.view_transform = 'Filmic'
    scene.view_settings.exposure = 0.35

def setup_world_hdri(hdri_filename="modern_buildings_night_1k.hdr", strength=0.65):
    scene = bpy.context.scene
    if not scene.world:
        scene.world = bpy.data.worlds.new("HenziWorld")
    world = scene.world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    hdr_path = os.path.join(HDRI_DIR, hdri_filename)
    if os.path.exists(hdr_path):
        env.image = bpy.data.images.load(hdr_path, check_existing=True)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(35))
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

def _load_img(path, colorspace='sRGB'):
    img = bpy.data.images.load(path, check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img

def make_pbr_mat(
    name,
    diff_path=None,
    nor_path=None,
    rough_path=None,
    arm_path=None,
    base_color=(0.5, 0.5, 0.5, 1.0),
    roughness=0.5,
    metallic=0.0,
    normal_strength=0.75,
    uv_scale=(1.0, 1.0),
    emissive_path=None,
    emissive_color=None,
    emissive_strength=0.0,
    alpha=1.0,
    ior=1.45,
    coat_weight=0.0,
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
    bsdf.location = (250, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = ior
    if "Coat Weight" in bsdf.inputs and coat_weight > 0:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha

    tc = nt.nodes.new("ShaderNodeTexCoord")
    tc.location = (-800, 0)
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.location = (-600, 0)
    mapping.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
    nt.links.new(tc.outputs["UV"], mapping.inputs["Vector"])

    if diff_path and os.path.exists(diff_path):
        tex_d = nt.nodes.new("ShaderNodeTexImage")
        tex_d.location = (-300, 260)
        tex_d.image = _load_img(diff_path, 'sRGB')
        nt.links.new(mapping.outputs["Vector"], tex_d.inputs["Vector"])
        nt.links.new(tex_d.outputs["Color"], bsdf.inputs["Base Color"])

    if rough_path and os.path.exists(rough_path):
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.location = (-300, -20)
        tex_r.image = _load_img(rough_path, 'Non-Color')
        nt.links.new(mapping.outputs["Vector"], tex_r.inputs["Vector"])
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])
    elif arm_path and os.path.exists(arm_path):
        tex_a = nt.nodes.new("ShaderNodeTexImage")
        tex_a.location = (-320, -20)
        tex_a.image = _load_img(arm_path, 'Non-Color')
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        sep.location = (-50, -20)
        nt.links.new(mapping.outputs["Vector"], tex_a.inputs["Vector"])
        nt.links.new(tex_a.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])

    if nor_path and os.path.exists(nor_path):
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.location = (-320, -300)
        tex_n.image = _load_img(nor_path, 'Non-Color')
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.location = (-40, -300)
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(mapping.outputs["Vector"], tex_n.inputs["Vector"])
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if emissive_path and os.path.exists(emissive_path):
        tex_e = nt.nodes.new("ShaderNodeTexImage")
        tex_e.location = (-300, -560)
        tex_e.image = _load_img(emissive_path, 'sRGB')
        nt.links.new(mapping.outputs["Vector"], tex_e.inputs["Vector"])
        nt.links.new(tex_e.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    elif emissive_color is not None and emissive_strength > 0:
        bsdf.inputs["Emission Color"].default_value = emissive_color
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    return mat

def build_material_library():
    mats = {}
    def tp(folder, fname): return os.path.join(TEX_DIR, folder, fname)
    def cp(fname): return os.path.join(CUST_DIR, fname)

    # Floors
    mats["floor_marble_dark"] = make_pbr_mat(
        "M_Floor_MarbleDark",
        diff_path=cp("marble_dark_diff.jpg"),
        nor_path=tp("marble_01", "nor_gl.jpg"),
        rough_path=tp("marble_01", "Rough.jpg"),
        normal_strength=0.35, uv_scale=(0.55, 0.55), coat_weight=0.35
    )
    mats["marble_light"] = make_pbr_mat(
        "M_Marble_Light",
        diff_path=cp("marble_light_diff.jpg"),
        nor_path=tp("marble_01", "nor_gl.jpg"),
        rough_path=tp("marble_01", "Rough.jpg"),
        normal_strength=0.3, uv_scale=(0.65, 0.65), coat_weight=0.3
    )
    mats["floor_carpet"] = make_pbr_mat(
        "M_Floor_Carpet",
        diff_path=cp("carpet_office_diff.jpg"),
        nor_path=tp("fabric_pattern_07", "nor_gl.jpg"),
        rough_path=tp("fabric_pattern_07", "Rough.jpg"),
        normal_strength=0.65, uv_scale=(0.9, 0.9)
    )
    mats["floor_herringbone"] = make_pbr_mat(
        "M_Floor_Herringbone",
        diff_path=tp("herringbone_parquet", "Diffuse.jpg"),
        nor_path=tp("herringbone_parquet", "nor_gl.jpg"),
        rough_path=tp("herringbone_parquet", "Rough.jpg"),
        normal_strength=0.6, uv_scale=(0.6, 0.6)
    )
    mats["floor_laminate"] = make_pbr_mat(
        "M_Floor_Laminate",
        diff_path=tp("laminate_floor_02", "Diffuse.jpg"),
        nor_path=tp("laminate_floor_02", "nor_gl.jpg"),
        rough_path=tp("laminate_floor_02", "Rough.jpg"),
        normal_strength=0.55, uv_scale=(0.55, 0.55)
    )
    mats["floor_terrazzo"] = make_pbr_mat(
        "M_Floor_Terrazzo",
        diff_path=tp("terrazzo_tiles", "Diffuse.jpg"),
        nor_path=tp("terrazzo_tiles", "nor_gl.jpg"),
        rough_path=tp("terrazzo_tiles", "Rough.jpg"),
        normal_strength=0.4, uv_scale=(0.6, 0.6)
    )
    mats["floor_slate"] = make_pbr_mat(
        "M_Floor_Slate",
        diff_path=tp("slate_floor_03", "Diffuse.jpg"),
        nor_path=tp("slate_floor_03", "nor_gl.jpg"),
        rough_path=tp("slate_floor_03", "Rough.jpg"),
        normal_strength=0.55, uv_scale=(0.55, 0.55)
    )
    mats["floor_server"] = make_pbr_mat(
        "M_Floor_Server",
        diff_path=cp("server_floor_diff.jpg"),
        nor_path=tp("rubber_tiles", "nor_gl.jpg"),
        rough_path=tp("rubber_tiles", "Rough.jpg"),
        normal_strength=0.7, uv_scale=(1.2, 1.2)
    )

    # Walls & Ceiling
    mats["wall_plaster"] = make_pbr_mat(
        "M_Wall_Plaster",
        diff_path=cp("wall_warm_grey_diff.jpg"),
        nor_path=tp("white_plaster_02", "nor_gl.jpg"),
        rough_path=tp("white_plaster_02", "Rough.jpg"),
        normal_strength=0.35, uv_scale=(0.5, 0.5)
    )
    mats["wall_slate"] = make_pbr_mat(
        "M_Wall_Slate",
        diff_path=cp("wall_slate_accent_diff.jpg"),
        nor_path=tp("plaster_grey_04", "nor_gl.jpg"),
        rough_path=tp("plaster_grey_04", "Rough.jpg"),
        normal_strength=0.45, uv_scale=(0.5, 0.5)
    )
    mats["wall_ribbed_concrete"] = make_pbr_mat(
        "M_Wall_RibbedConcrete",
        diff_path=tp("ribbed_concrete_wall", "Diffuse.jpg"),
        nor_path=tp("ribbed_concrete_wall", "nor_gl.jpg"),
        rough_path=tp("ribbed_concrete_wall", "Rough.jpg"),
        normal_strength=0.85, uv_scale=(0.45, 0.45)
    )
    mats["ceiling_acoustic"] = make_pbr_mat(
        "M_Ceiling_Acoustic",
        diff_path=cp("ceiling_acoustic_diff.jpg"),
        nor_path=tp("ceiling_interior", "nor_gl.jpg"),
        rough_path=tp("ceiling_interior", "Rough.jpg"),
        normal_strength=0.55, uv_scale=(0.75, 0.75)
    )

    # Woods & Leathers & Fabrics
    mats["wood_walnut"] = make_pbr_mat(
        "M_Wood_Walnut",
        diff_path=cp("walnut_rich_diff.jpg"),
        nor_path=tp("smoked_walnut_veneer", "nor_gl.jpg"),
        rough_path=tp("smoked_walnut_veneer", "Rough.jpg"),
        normal_strength=0.5, uv_scale=(0.8, 0.8), coat_weight=0.15
    )
    mats["wood_american"] = make_pbr_mat(
        "M_Wood_AmericanWalnut",
        diff_path=tp("american_walnut_veneer", "Diffuse.jpg"),
        nor_path=tp("american_walnut_veneer", "nor_gl.jpg"),
        rough_path=tp("american_walnut_veneer", "Rough.jpg"),
        normal_strength=0.45, uv_scale=(0.8, 0.8)
    )
    mats["leather_dark"] = make_pbr_mat(
        "M_Leather_Dark",
        diff_path=tp("fabric_leather_02", "Diffuse.jpg"),
        nor_path=tp("fabric_leather_02", "nor_gl.jpg"),
        rough_path=tp("fabric_leather_02", "Rough.jpg"),
        normal_strength=0.65, uv_scale=(1.4, 1.4)
    )
    mats["cubicle_fabric"] = make_pbr_mat(
        "M_Cubicle_Fabric",
        diff_path=cp("cubicle_fabric_diff.jpg"),
        nor_path=tp("fabric_pattern_07", "nor_gl.jpg"),
        rough_path=tp("fabric_pattern_07", "Rough.jpg"),
        normal_strength=0.75, uv_scale=(1.6, 1.6)
    )

    # Metals
    mats["metal_dark"] = make_pbr_mat(
        "M_Metal_DarkAnodized",
        diff_path=cp("metal_dark_diff.jpg"),
        nor_path=tp("metal_plate_02", "nor_gl.jpg"),
        rough_path=tp("metal_plate_02", "Rough.jpg"),
        metallic=0.88, normal_strength=0.25, uv_scale=(1.0, 1.0)
    )
    mats["metal_steel"] = make_pbr_mat(
        "M_Metal_BrushedSteel",
        diff_path=cp("metal_steel_diff.jpg"),
        nor_path=tp("metal_plate_02", "nor_gl.jpg"),
        rough_path=tp("metal_plate_02", "Rough.jpg"),
        metallic=0.92, normal_strength=0.2, uv_scale=(1.0, 1.0)
    )
    mats["metal_brass"] = make_pbr_mat(
        "M_Metal_Brass",
        base_color=(0.76, 0.58, 0.28, 1.0),
        roughness=0.26, metallic=0.94
    )
    mats["metal_chrome"] = make_pbr_mat(
        "M_Metal_Chrome",
        base_color=(0.86, 0.88, 0.90, 1.0),
        roughness=0.12, metallic=0.98
    )
    mats["plastic_matte_black"] = make_pbr_mat(
        "M_Plastic_MatteBlack",
        base_color=(0.04, 0.045, 0.052, 1.0),
        roughness=0.42, metallic=0.05
    )
    mats["plastic_white"] = make_pbr_mat(
        "M_Plastic_White",
        base_color=(0.85, 0.86, 0.88, 1.0),
        roughness=0.35, metallic=0.0
    )
    mats["cardboard"] = make_pbr_mat(
        "M_Cardboard",
        base_color=(0.48, 0.37, 0.25, 1.0),
        roughness=0.82, metallic=0.0
    )

    # Glass (clean architectural reflective glass, glTF-safe alpha blend)
    mats["glass_clear"] = make_pbr_mat(
        "M_Glass_Clear",
        base_color=(0.72, 0.86, 0.92, 1.0),
        roughness=0.04, metallic=0.08, alpha=0.20, ior=1.45
    )
    mats["glass_frosted"] = make_pbr_mat(
        "M_Glass_Frosted",
        base_color=(0.82, 0.89, 0.93, 1.0),
        roughness=0.38, metallic=0.02, alpha=0.52, ior=1.45
    )
    mats["glass_exterior"] = make_pbr_mat(
        "M_Glass_Exterior",
        base_color=(0.45, 0.62, 0.78, 1.0),
        roughness=0.03, metallic=0.12, alpha=0.16, ior=1.5
    )
    mats["water_jug"] = make_pbr_mat(
        "M_Water_Jug",
        base_color=(0.35, 0.72, 0.95, 1.0),
        roughness=0.08, metallic=0.0, alpha=0.45, ior=1.33
    )

    # Emissives & Screens
    mats["led_warm"] = make_pbr_mat(
        "M_LED_Warm",
        base_color=(1.0, 0.95, 0.86, 1.0),
        roughness=0.15, emissive_color=(1.0, 0.92, 0.78, 1.0), emissive_strength=5.5
    )
    mats["led_neutral"] = make_pbr_mat(
        "M_LED_Neutral",
        base_color=(0.96, 0.98, 1.0, 1.0),
        roughness=0.15, emissive_color=(0.94, 0.97, 1.0, 1.0), emissive_strength=5.0
    )
    mats["led_gold_accent"] = make_pbr_mat(
        "M_LED_GoldAccent",
        base_color=(1.0, 0.82, 0.48, 1.0),
        roughness=0.2, emissive_color=(1.0, 0.76, 0.36, 1.0), emissive_strength=4.2
    )
    mats["led_cyan"] = make_pbr_mat(
        "M_LED_Cyan",
        base_color=(0.25, 0.85, 1.0, 1.0),
        roughness=0.2, emissive_color=(0.18, 0.75, 1.0, 1.0), emissive_strength=5.0
    )
    mats["led_green"] = make_pbr_mat(
        "M_LED_Green",
        base_color=(0.2, 1.0, 0.45, 1.0),
        roughness=0.2, emissive_color=(0.15, 0.95, 0.40, 1.0), emissive_strength=4.5
    )
    mats["led_red"] = make_pbr_mat(
        "M_LED_Red",
        base_color=(1.0, 0.15, 0.15, 1.0),
        roughness=0.2, emissive_color=(1.0, 0.12, 0.12, 1.0), emissive_strength=6.0
    )

    # Graphic textures (Screens, Art, Server Racks, Skyline, Signs)
    for k, fname, estrength in [
        ("screen_code", "screen_code.png", 1.8),
        ("screen_finance", "screen_finance.png", 1.8),
        ("screen_conference", "screen_conference.png", 2.0),
        ("screen_cctv", "screen_cctv.png", 2.2),
        ("exit_sign", "exit_sign.png", 3.5),
        ("elevator_led", "elevator_led.png", 3.2),
        ("vending_front", "vending_front.png", 1.3),
    ]:
        mats[k] = make_pbr_mat(
            f"M_{k}",
            diff_path=cp(fname),
            emissive_path=cp(fname),
            emissive_strength=estrength,
            roughness=0.14
        )

    for k, fname in [("art_1", "art_1.png"), ("art_2", "art_2.png"), ("art_3", "art_3.png"), ("whiteboard", "whiteboard.png")]:
        mats[k] = make_pbr_mat(
            f"M_{k}",
            diff_path=cp(fname),
            roughness=0.22 if k == "whiteboard" else 0.48,
            coat_weight=0.35 if k == "whiteboard" else 0.0
        )

    mats["server_front"] = make_pbr_mat(
        "M_ServerRackFront",
        diff_path=cp("server_rack_albedo.png"),
        emissive_path=cp("server_rack_emissive.png"),
        emissive_strength=5.5,
        roughness=0.35, metallic=0.65
    )
    mats["skyline"] = make_pbr_mat(
        "M_SkylineTower",
        diff_path=cp("skyline_albedo.png"),
        emissive_path=cp("skyline_emissive.png"),
        emissive_strength=2.4,
        roughness=0.18, metallic=0.55
    )

    return mats

def assign_box_uvs(mesh, scale=1.0):
    """Assign world-scale box projection UVs cleanly without operator context issues."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()

def assign_planar_face_uv(mesh, axis='Y', flip_u=False):
    """Fit full 0..1 UV onto planar display/art screens with face-aware U orientation."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    minx, maxx = min(xs), max(xs)
    miny, maxy = min(ys), max(ys)
    minz, maxz = min(zs), max(zs)
    dx = max(maxx - minx, 1e-5)
    dy = max(maxy - miny, 1e-5)
    dz = max(maxz - minz, 1e-5)
    for face in bm.faces:
        n = face.normal
        for loop in face.loops:
            co = loop.vert.co
            if axis == 'Y':
                u = (co.x - minx) / dx
                # When viewing a +Y face from +Y looking toward -Y, local +X is to viewer's LEFT -> flip U!
                if (n.y > 0.5) ^ flip_u:
                    u = 1.0 - u
                v = (co.z - minz) / dz
            elif axis == 'X':
                u = (co.y - miny) / dy
                # When viewing a -X face from -X looking toward +X, local +Y is to viewer's LEFT -> flip U!
                if (n.x < -0.5) ^ flip_u:
                    u = 1.0 - u
                v = (co.z - minz) / dz
            else:
                u = (co.x - minx) / dx
                v = (co.y - miny) / dy
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()

def make_box(name, center, size, mat, col_name="ARCH_Shell", bevel=0.008, segments=2, rot_z=0.0, uv_scale=1.0, planar_uv=None, flip_u=False):
    sx, sy, sz = size
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel > 0 and min(sx, sy, sz) > bevel * 2.5:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            segments=segments,
            affect='EDGES',
            clamp_overlap=True,
        )
    bm.to_mesh(mesh)
    bm.free()

    if planar_uv:
        assign_planar_face_uv(mesh, axis=planar_uv, flip_u=flip_u)
    else:
        assign_box_uvs(mesh, scale=uv_scale)

    for poly in mesh.polygons:
        poly.use_smooth = (bevel > 0 and segments >= 2)

    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    obj.rotation_euler = (0.0, 0.0, rot_z)
    if mat:
        obj.data.materials.append(mat)
    return link_obj(obj, col_name)

def make_cylinder(name, center, radius, depth, mat, col_name="FURN_Custom", verts=24, rot=(0.0, 0.0, 0.0), bevel=0.004):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=verts,
        radius1=radius,
        radius2=radius,
        depth=depth,
    )
    if bevel > 0 and min(radius, depth) > bevel * 3:
        cap_edges = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5]
        if cap_edges:
            bmesh.ops.bevel(bm, geom=cap_edges, offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    assign_box_uvs(mesh, scale=1.0)
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    return link_obj(obj, col_name)

def add_collider_box(name, center, size, rot_z=0.0):
    """Invisible clean physics collider box in COL_Map collection."""
    mesh = bpy.data.meshes.new(name + "_ColMesh")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    obj.rotation_euler = (0.0, 0.0, rot_z)
    obj.hide_render = True
    obj.display_type = 'WIRE'
    return link_obj(obj, "COL_Map")
