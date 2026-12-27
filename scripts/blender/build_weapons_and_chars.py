import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

OUT_DIR = r"c:\Users\Max\Documents\henziMurders\public\models"
MOD_DIR = r"c:\Users\Max\Documents\henziMurders\assets_raw\models"
TEX_DIR = r"c:\Users\Max\Documents\henziMurders\assets_raw\textures"
CUST_DIR = r"c:\Users\Max\Documents\henziMurders\assets_raw\custom_textures"
os.makedirs(OUT_DIR, exist_ok=True)

def clear_temp_scene():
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

def simple_pbr(name, color, metallic=0.0, roughness=0.4, coat=0.0, emissive=None, em_str=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emissive and em_str > 0:
        bsdf.inputs["Emission Color"].default_value = emissive
        bsdf.inputs["Emission Strength"].default_value = em_str
    return mat

def add_part_mesh(name, bm, mat, loc=(0,0,0), rot=(0,0,0), smooth=True, parent=None):
    mesh = bpy.data.meshes.new(name + "_M")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = smooth
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj

def export_glb(filepath, selected_only=False):
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=selected_only,
        use_active_scene=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=85,
        export_yup=True,
    )

# =====================================================================
# 1. AAA TACTICAL MURDERER KNIFE (weapon_knife.glb)
#    Oriented: handle at origin, blade pointing along +Y (glTF -Z forward!)
# =====================================================================
def build_tactical_knife():
    clear_temp_scene()
    m_blade = simple_pbr("M_Knife_DamascusSteel", (0.72, 0.75, 0.79, 1.0), metallic=0.96, roughness=0.16, coat=0.2)
    m_edge = simple_pbr("M_Knife_HonedEdge", (0.92, 0.94, 0.96, 1.0), metallic=1.0, roughness=0.07)
    m_guard = simple_pbr("M_Knife_Titanium", (0.16, 0.17, 0.20, 1.0), metallic=0.88, roughness=0.30)
    m_grip = simple_pbr("M_Knife_G10Carbon", (0.045, 0.048, 0.055, 1.0), metallic=0.08, roughness=0.58)
    m_accent = simple_pbr("M_Knife_CrimsonAccent", (0.72, 0.06, 0.08, 1.0), metallic=0.45, roughness=0.24)

    # Sculpted Tanto Combat Blade (diamond hollow-ground cross section tapering to razor tip!)
    bm = bmesh.new()
    # Cross-section stations along Y: (y, half_thick, z_bot_edge, z_mid_ridge, z_top_spine)
    stations = [
        (0.025, 0.0038, -0.017,  0.003, 0.018),
        (0.085, 0.0036, -0.017,  0.003, 0.018),
        (0.155, 0.0032, -0.015,  0.004, 0.017),
        (0.205, 0.0020, -0.004,  0.008, 0.015),
        (0.242, 0.0003,  0.011,  0.012, 0.013),
    ]
    rings = []
    for y, ht, zb, zm, zt in stations:
        v_bot = bm.verts.new((0.0, y, zb))
        v_ml  = bm.verts.new((-ht, y, zm))
        v_tl  = bm.verts.new((-ht * 0.65, y, zt))
        v_tr  = bm.verts.new(( ht * 0.65, y, zt))
        v_mr  = bm.verts.new(( ht, y, zm))
        rings.append([v_bot, v_ml, v_tl, v_tr, v_mr])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(5):
            jn = (j + 1) % 5
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    add_part_mesh("Knife_Blade", bm, m_blade, smooth=False)

    # Crimson fuller groove strip along blade flank
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.0068, 0.105, 0.0038), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.001, segments=2, affect='EDGES', clamp_overlap=True)
    add_part_mesh("Knife_Fuller", bm, m_accent, loc=(0.0, 0.098, 0.009))

    # Chamfered Titanium Crossguard
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.022, 0.016, 0.056), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.003, segments=2, affect='EDGES', clamp_overlap=True)
    add_part_mesh("Knife_Guard", bm, m_guard, loc=(0.0, 0.018, 0.0))

    # Contoured Ergonomic G10 Tactical Grip with finger swells + tactical ridges
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.015, radius2=0.016, depth=0.125)
    bmesh.ops.scale(bm, vec=(0.76, 1.15, 1.0), verts=bm.verts)
    add_part_mesh("Knife_Grip", bm, m_grip, loc=(0.0, -0.052, -0.001), rot=(math.radians(90), 0, 0))

    for k in range(5):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.0165, radius2=0.0165, depth=0.006)
        bmesh.ops.scale(bm, vec=(0.78, 1.18, 1.0), verts=bm.verts)
        add_part_mesh(f"Knife_GripRing_{k}", bm, m_guard if k != 2 else m_accent, loc=(0.0, -0.016 - k * 0.019, -0.001), rot=(math.radians(90), 0, 0))

    # Steel Tactical Glass-Breaker Pommel
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=0.014, radius2=0.004, depth=0.022)
    add_part_mesh("Knife_Pommel", bm, m_guard, loc=(0.0, -0.124, -0.001), rot=(math.radians(90), 0, 0))

    export_glb(os.path.join(OUT_DIR, "weapon_knife.glb"))

# =====================================================================
# 2. REAL PHOTOSCANNED CC0 SERVICE PISTOL (weapon_gun.glb)
# =====================================================================
def build_sheriff_pistol():
    clear_temp_scene()
    pistol_gltf = os.path.join(MOD_DIR, "service_pistol", "service_pistol.gltf")
    bpy.ops.import_scene.gltf(filepath=pistol_gltf)
    bpy.context.view_layer.update()
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and len(o.data.vertices) > 0]
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        for c in m.bound_box:
            wc = m.matrix_world @ Vector(c)
            min_v.x = min(min_v.x, wc.x); min_v.y = min(min_v.y, wc.y); min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x); max_v.y = max(max_v.y, wc.y); max_v.z = max(max_v.z, wc.z)
    sz = max_v - min_v
    center = (min_v + max_v) * 0.5
    max_dim = max(sz.x, sz.y, sz.z, 1e-4)
    # Normalize realistic pistol length (~0.23m) & orient barrel along +Y (glTF -Z forward)
    target_scale = 0.23 / max_dim
    # Determine which axis is longest (barrel length)
    rot_z = 0.0
    if sz.x >= sz.y and sz.x >= sz.z:
        rot_z = math.radians(90)
    root = bpy.data.objects.new("SheriffPistolRoot", None)
    bpy.context.scene.collection.objects.link(root)
    for o in list(bpy.data.objects):
        if o != root and o.parent is None:
            o.parent = root
    root.location = (-center.x * target_scale, -center.y * target_scale, -center.z * target_scale)
    root.scale = (target_scale, target_scale, target_scale)
    root.rotation_euler = (0.0, 0.0, rot_z)
    bpy.context.view_layer.update()
    export_glb(os.path.join(OUT_DIR, "weapon_gun.glb"))

# =====================================================================
# 3. SCULPTED HENZI GOLD COIN PICKUP (gold_coin.glb)
# =====================================================================
def build_gold_coin():
    clear_temp_scene()
    m_gold = simple_pbr("M_GoldCoin", (0.98, 0.78, 0.22, 1.0), metallic=0.96, roughness=0.18, coat=0.25)
    m_gold_glow = simple_pbr("M_GoldEmblem", (1.0, 0.86, 0.35, 1.0), metallic=0.9, roughness=0.14, emissive=(1.0, 0.76, 0.20, 1.0), em_str=1.6)

    # Outer beveled coin disc standing upright (facing Y)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=0.22, radius2=0.22, depth=0.042)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.008, segments=2, affect='EDGES', clamp_overlap=True)
    add_part_mesh("Coin_Disc", bm, m_gold, rot=(math.radians(90), 0, 0))

    # Raised embossed diamond emblem on both faces
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.14, 0.056, 0.14), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.008, segments=2, affect='EDGES', clamp_overlap=True)
    add_part_mesh("Coin_Emblem", bm, m_gold_glow, rot=(0.0, math.radians(45), 0.0))

    export_glb(os.path.join(OUT_DIR, "gold_coin.glb"))

# =====================================================================
# 4. REALISTIC PROPORTIONED CORPORATE OPERATIVE CHARACTER (character_agent.glb)
#    Clean anatomical proportions (1.76m tall), tailored suit jacket, shirt, tie,
#    dress shoes, sculpted head/hair, separated animatable limb pivot groups!
# =====================================================================
def build_corporate_agent():
    clear_temp_scene()
    m_suit = simple_pbr("M_Agent_Suit", (0.09, 0.10, 0.13, 1.0), metallic=0.04, roughness=0.68)
    m_pants = simple_pbr("M_Agent_Pants", (0.07, 0.08, 0.10, 1.0), metallic=0.03, roughness=0.72)
    m_shirt = simple_pbr("M_Agent_Shirt", (0.88, 0.90, 0.92, 1.0), metallic=0.0, roughness=0.62)
    m_tie = simple_pbr("M_Agent_Tie", (0.68, 0.12, 0.15, 1.0), metallic=0.08, roughness=0.38)
    m_skin = simple_pbr("M_Agent_Skin", (0.76, 0.57, 0.46, 1.0), metallic=0.0, roughness=0.52)
    m_hair = simple_pbr("M_Agent_Hair", (0.06, 0.05, 0.045, 1.0), metallic=0.05, roughness=0.45)
    m_shoe = simple_pbr("M_Agent_LeatherShoe", (0.03, 0.025, 0.025, 1.0), metallic=0.08, roughness=0.26, coat=0.3)

    def make_empty(name, loc, parent=None):
        e = bpy.data.objects.new(name, None)
        e.location = loc
        bpy.context.scene.collection.objects.link(e)
        if parent:
            e.parent = parent
        return e

    def make_capsule(name, r1, r2, length, mat, loc=(0,0,0), rot=(0,0,0), scale=(1,1,1), parent=None):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=18, radius1=r1, radius2=r2, depth=length)
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces)==2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal))<0.5],
                        offset=min(r1,r2)*0.42, segments=3, affect='EDGES', clamp_overlap=True)
        bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
        obj = add_part_mesh(name, bm, mat, loc=loc, rot=rot, smooth=True)
        if parent:
            obj.parent = parent
        return obj

    root = make_empty("AgentRoot", (0, 0, 0))
    hips = make_empty("Hips", (0, 0, 0.94), root)
    torso = make_empty("Torso", (0, 0, 0.0), hips)

    # Tailored Suit Torso (child of Torso so upper body + arms + head lean forward realistically during crouch!)
    make_capsule("Torso_Jacket", 0.145, 0.195, 0.46, m_suit, loc=(0, 0, 0.25), scale=(1.16, 0.72, 1.0), parent=torso)
    make_capsule("Torso_CoatSkirt", 0.165, 0.148, 0.18, m_suit, loc=(0, 0, -0.02), scale=(1.12, 0.74, 1.0), parent=torso)
    make_capsule("Torso_ShirtV", 0.065, 0.085, 0.24, m_shirt, loc=(0, -0.095, 0.36), scale=(1.0, 0.45, 1.0), parent=torso)
    make_capsule("Torso_Tie", 0.028, 0.018, 0.28, m_tie, loc=(0, -0.128, 0.30), scale=(1.0, 0.35, 1.0), parent=torso)
    make_capsule("Neck", 0.056, 0.052, 0.10, m_skin, loc=(0, 0, 0.51), parent=torso)

    # Head Group (child of Torso)
    head = make_empty("Head", (0, 0, 0.55), torso)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=0.115)
    bmesh.ops.scale(bm, vec=(0.86, 0.96, 1.12), verts=bm.verts)
    h_obj = add_part_mesh("Head_Mesh", bm, m_skin, loc=(0, 0, 0.115), parent=head)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=0.120)
    bmesh.ops.scale(bm, vec=(0.89, 1.00, 0.85), verts=bm.verts)
    hair_obj = add_part_mesh("Head_Hair", bm, m_hair, loc=(0, 0.012, 0.155), parent=head)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.145, 0.032, 0.038), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.008, segments=2, affect='EDGES', clamp_overlap=True)
    add_part_mesh("Head_Glasses", bm, m_shoe, loc=(0, -0.098, 0.125), parent=head)

    # Left & Right Arms (children of Torso, pivoted cleanly at shoulder joints!)
    for side, sname in ((-1, "RightArm"), (1, "LeftArm")):
        arm = make_empty(sname, (side * 0.245, 0.0, 0.43), torso)
        make_capsule(f"{sname}_Upper", 0.054, 0.062, 0.30, m_suit, loc=(0, 0, -0.14), parent=arm)
        make_capsule(f"{sname}_Lower", 0.044, 0.052, 0.28, m_suit, loc=(0, -0.01, -0.40), parent=arm)
        make_capsule(f"{sname}_Cuff",  0.042, 0.044, 0.035, m_shirt, loc=(0, -0.01, -0.545), parent=arm)
        make_capsule(f"{sname}_Hand",  0.036, 0.038, 0.10, m_skin, loc=(0, -0.01, -0.60), scale=(0.82, 1.05, 1.0), parent=arm)

    # Left & Right Articulated Legs: Hip -> Thigh -> Knee -> Shin -> Ankle -> Shoe (for REAL flat-footed Crouch!)
    for side, prefix in ((-1, "Right"), (1, "Left")):
        leg = make_empty(f"{prefix}Leg", (side * 0.105, 0.0, 0.0), hips)
        make_capsule(f"{prefix}Leg_Thigh", 0.068, 0.084, 0.44, m_pants, loc=(0, 0, -0.22), parent=leg)
        knee = make_empty(f"{prefix}Knee", (0.0, 0.0, -0.44), leg)
        make_capsule(f"{prefix}Leg_Shin", 0.050, 0.066, 0.44, m_pants, loc=(0, 0, -0.22), parent=knee)
        ankle = make_empty(f"{prefix}Ankle", (0.0, 0.0, -0.46), knee)
        # Sculpted leather dress shoe planted flat at z = -0.04 below ankle (total leg 0.44 + 0.46 + 0.04 = 0.94m!)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(0.096, 0.25, 0.075), verts=bm.verts)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.022, segments=3, affect='EDGES', clamp_overlap=True)
        add_part_mesh(f"{prefix}Leg_Shoe", bm, m_shoe, loc=(0, -0.045, 0.0), parent=ankle)

    export_glb(os.path.join(OUT_DIR, "character_agent.glb"))

if __name__ == "__main__":
    import sys
    if "--char-only" in sys.argv:
        build_corporate_agent()
        print("ARTICULATED CHARACTER GLB EXPORTED!")
    else:
        build_tactical_knife()
        build_sheriff_pistol()
        build_gold_coin()
        build_corporate_agent()
        print("ALL 4 WEAPON/COIN/CHARACTER GLBS EXPORTED!")
