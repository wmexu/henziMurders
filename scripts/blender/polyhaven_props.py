import os
import math
import bpy
from mathutils import Vector
from helpers import MOD_DIR, get_collection, add_collider_box

class PolyHavenLibrary:
    """Imports real photoscanned Poly Haven CC0 .gltf models once, auto-measures bounding boxes, and instances them cleanly!"""
    def __init__(self):
        self.prototypes = {}  # model_id -> list of (mesh_data, local_rel_matrix, name)
        self.bounds = {}      # model_id -> (min_vec, max_vec)

    def _load_model(self, model_id):
        if model_id in self.prototypes:
            return True
        gltf_path = os.path.join(MOD_DIR, model_id, f"{model_id}.gltf")
        if not os.path.exists(gltf_path):
            print(f"[PolyHaven] Missing {gltf_path}")
            return False

        before = set(bpy.data.objects)
        try:
            bpy.ops.import_scene.gltf(filepath=gltf_path)
        except Exception as e:
            print(f"[PolyHaven] Import failed for {model_id}: {e}")
            return False
        after = set(bpy.data.objects)
        new_objs = list(after - before)
        bpy.context.view_layer.update()

        meshes = [o for o in new_objs if o.type == 'MESH' and len(o.data.vertices) > 0]
        if not meshes:
            for o in new_objs:
                bpy.data.objects.remove(o, do_unlink=True)
            return False

        # Compute exact world-space bounding box of imported model
        min_v = Vector((1e9, 1e9, 1e9))
        max_v = Vector((-1e9, -1e9, -1e9))
        for m in meshes:
            mw = m.matrix_world
            for corner in m.bound_box:
                wc = mw @ Vector(corner)
                min_v.x = min(min_v.x, wc.x)
                min_v.y = min(min_v.y, wc.y)
                min_v.z = min(min_v.z, wc.z)
                max_v.x = max(max_v.x, wc.x)
                max_v.y = max(max_v.y, wc.y)
                max_v.z = max(max_v.z, wc.z)

        cx = (min_v.x + max_v.x) * 0.5
        cy = (min_v.y + max_v.y) * 0.5
        cz = min_v.z  # Grounded pivot at exact bottom center!

        # Bake world transform minus bottom-center offset into mesh copies?
        # Even cleaner: store each mesh datablock + its offset Matrix relative to (cx, cy, cz)
        from mathutils import Matrix
        inv_pivot = Matrix.Translation((-cx, -cy, -cz))
        parts = []
        for idx, m in enumerate(meshes):
            rel_mat = inv_pivot @ m.matrix_world
            # Protect mesh datablock from orphan cleanup
            m.data.use_fake_user = True
            parts.append((m.data, rel_mat, f"{model_id}_p{idx}"))

        # Remove temporary imported objects (keep mesh datablocks & materials!)
        for o in new_objs:
            bpy.data.objects.remove(o, do_unlink=True)

        size_v = max_v - min_v
        self.prototypes[model_id] = parts
        self.bounds[model_id] = size_v
        return True

    def place(self, model_id, inst_name, pos, rot_z=0.0, scale=1.0, col_name="FURN_PolyHaven", add_collider=False, rot_x=0.0, rot_y=0.0):
        if not self._load_model(model_id):
            return None
        col = get_collection(col_name)
        from mathutils import Matrix, Euler
        parent_mat = (
            Matrix.Translation(Vector(pos))
            @ Euler((rot_x, rot_y, rot_z), 'XYZ').to_matrix().to_4x4()
            @ Matrix.Scale(scale, 4)
        )
        created = []
        for mesh_data, rel_mat, part_lbl in self.prototypes[model_id]:
            obj = bpy.data.objects.new(f"{inst_name}_{part_lbl}", mesh_data)
            obj.matrix_world = parent_mat @ rel_mat
            col.objects.link(obj)
            created.append(obj)

        if add_collider:
            sv = self.bounds[model_id] * scale
            add_collider_box(
                f"COL_{inst_name}",
                (pos[0], pos[1], pos[2] + sv.z * 0.5),
                (sv.x, sv.y, sv.z),
                rot_z=rot_z,
            )
        return created

def place_all_polyhaven_props():
    ph = PolyHavenLibrary()

    # =====================================================================
    # 1. RECEPTION WAITING LOUNGE (West side of Reception Lobby)
    # =====================================================================
    ph.place("sofa_02", "PH_Rec_Sofa", (-2.95, -4.60, 0.0), rot_z=math.radians(90), scale=1.0, add_collider=True)
    ph.place("modern_coffee_table_01", "PH_Rec_CoffeeTbl", (-1.55, -4.60, 0.0), rot_z=math.radians(90), scale=1.0, add_collider=True)
    ph.place("mid_century_lounge_chair", "PH_Rec_LoungeChair", (-1.55, -3.15, 0.0), rot_z=math.radians(200), scale=1.0)
    ph.place("potted_plant_01", "PH_Rec_Plant_SW", (-4.00, -8.35, 0.0), rot_z=0.4, scale=1.55)
    ph.place("potted_plant_02", "PH_Rec_Plant_SE", ( 4.00, -8.35, 0.0), rot_z=1.2, scale=1.50)
    ph.place("desk_lamp_arm_01", "PH_Rec_DeskLamp", (2.68, -5.58, 0.785), rot_z=math.radians(-125), scale=1.0)
    ph.place("binder_notebook", "PH_Rec_Notebook", (2.30, -5.25, 1.095), rot_z=0.25, scale=1.0)

    # =====================================================================
    # 2. CENTRAL ATRIUM SPINE (GALLERY HALLWAY CONNECTING ALL ZONES)
    # =====================================================================
    ph.place("WetFloorSign_01", "PH_Atrium_WetSign", (-2.65, -0.85, 0.0), rot_z=math.radians(32), scale=1.05)
    ph.place("modern_wooden_cabinet", "PH_Atrium_Credenza", (0.0, 2.05, 0.0), rot_z=math.radians(180), scale=1.05, add_collider=True)
    ph.place("potted_plant_04", "PH_Atrium_Plant_W", (-3.85, 1.85, 0.0), rot_z=0.8, scale=1.45)
    ph.place("potted_plant_04", "PH_Atrium_Plant_E", ( 3.85, 1.85, 0.0), rot_z=2.1, scale=1.45)
    ph.place("modern_ceiling_lamp_01", "PH_Atrium_Pendant1", (-1.6, 0.25, 2.22), rot_z=0.0, scale=1.10)
    ph.place("modern_ceiling_lamp_01", "PH_Atrium_Pendant2", ( 1.6, 0.25, 2.22), rot_z=0.0, scale=1.10)
    ph.place("korean_fire_extinguisher_01", "PH_Atrium_FireExt", (-4.12, 2.15, 0.0), rot_z=0.5, scale=1.1)
    ph.place("fire_alarm", "PH_Atrium_FireAlarm", (-4.40, 1.40, 1.38), rot_z=math.radians(-90), scale=1.0)

    # =====================================================================
    # 3. OPEN-PLAN BULLPEN PROPS & DESK DRESSING
    # =====================================================================
    ph.place("potted_plant_02", "PH_Bullpen_Plant_SW", (-12.35, -8.35, 0.0), rot_z=0.5, scale=1.55)
    ph.place("potted_plant_01", "PH_Bullpen_Plant_NW", (-12.35,  1.85, 0.0), rot_z=1.7, scale=1.50)
    ph.place("drawer_cabinet", "PH_Bullpen_Drawers1", (-5.05, -8.45, 0.0), rot_z=0.0, scale=1.05, add_collider=True)
    ph.place("drawer_cabinet", "PH_Bullpen_Drawers2", (-6.20, -8.45, 0.0), rot_z=0.0, scale=1.05, add_collider=True)
    ph.place("desk_lamp_arm_01", "PH_Bullpen_Lamp1", (-10.85, -5.85, 0.75), rot_z=math.radians(40), scale=0.92)
    ph.place("desk_lamp_arm_01", "PH_Bullpen_Lamp2", ( -7.85, -1.25, 0.75), rot_z=math.radians(-35), scale=0.92)
    ph.place("office_notepads", "PH_Bullpen_Pads1", (-10.45, -5.78, 0.75), rot_z=0.35, scale=1.0)
    ph.place("office_notepads", "PH_Bullpen_Pads2", ( -8.15, -2.02, 0.75), rot_z=-0.5, scale=1.0)
    ph.place("stationery_supplies", "PH_Bullpen_Stat1", (-8.85, -6.72, 0.75), rot_z=0.2, scale=1.0)
    ph.place("binder_notebook", "PH_Bullpen_Bind1", (-10.55, -2.00, 0.75), rot_z=-0.3, scale=1.0)
    ph.place("wall_clock", "PH_Bullpen_Clock", (-4.60, -6.20, 2.35), rot_z=math.radians(-90), scale=1.25)
    ph.place("korean_fire_extinguisher_01", "PH_Bullpen_FireExt", (-12.45, -4.50, 0.0), rot_z=0.0, scale=1.1)

    # =====================================================================
    # 4. GLASS-WALLED CONFERENCE ROOM PROPS
    # =====================================================================
    ph.place("modern_wooden_cabinet", "PH_Conf_Credenza", (-4.10, 6.85, 0.0), rot_z=math.radians(-90), scale=1.10, add_collider=True)
    ph.place("potted_plant_01", "PH_Conf_Plant_NW", (-12.30, 8.30, 0.0), rot_z=0.9, scale=1.65)
    ph.place("potted_plant_02", "PH_Conf_Plant_NE", ( -4.25, 8.35, 0.0), rot_z=2.3, scale=1.55)
    ph.place("office_notepads", "PH_Conf_Pad1", (-8.20, 6.18, 0.775), rot_z=0.12, scale=1.0)
    ph.place("binder_notebook", "PH_Conf_Bind1", (-9.95, 5.32, 0.775), rot_z=-0.2, scale=1.0)

    # =====================================================================
    # 5. CEO CORNER EXECUTIVE SUITE PROPS
    # =====================================================================
    ph.place("sofa_02", "PH_CEO_Sofa", (5.40, 7.65, 0.0), rot_z=math.radians(0), scale=1.0, add_collider=True)
    ph.place("modern_coffee_table_01", "PH_CEO_CoffeeTbl", (5.40, 6.20, 0.0), rot_z=0.0, scale=1.0, add_collider=True)
    ph.place("mid_century_lounge_chair", "PH_CEO_LoungeChair", (4.35, 5.40, 0.0), rot_z=math.radians(48), scale=1.0)
    ph.place("modern_arm_chair_01", "PH_CEO_Visitor1", (8.85, 5.05, 0.0), rot_z=math.radians(15), scale=1.0)
    ph.place("modern_arm_chair_01", "PH_CEO_Visitor2", (10.15, 5.05, 0.0), rot_z=math.radians(-18), scale=1.0)
    ph.place("desk_lamp_arm_01", "PH_CEO_Lamp", (10.45, 6.32, 0.785), rot_z=math.radians(140), scale=1.05)
    ph.place("potted_plant_01", "PH_CEO_Plant_NE", (12.05, 8.35, 0.0), rot_z=1.1, scale=1.70)
    ph.place("potted_plant_04", "PH_CEO_Plant_SE", (11.95, 3.15, 0.0), rot_z=0.3, scale=1.35)
    # Populating CEO built-in backlit bookshelves with real photoscanned encyclopedia book sets!
    for by, bz in [(3.95, 0.67), (5.15, 0.67), (6.35, 1.20), (3.95, 1.74), (7.52, 1.74), (5.15, 2.28), (6.35, 2.28)]:
        ph.place("book_encyclopedia_set_01", f"PH_CEO_Books_{by:.1f}_{bz:.1f}", (12.64, by, bz), rot_z=math.radians(-90), scale=0.92)

    # =====================================================================
    # 6. BREAK ROOM / PANTRY & CAFÉ PROPS
    # =====================================================================
    ph.place("CoffeeCart_01", "PH_Break_CoffeeCart", (5.55, 1.80, 0.0), rot_z=math.radians(90), scale=1.0, add_collider=True)
    # Bar stools around both bistro tables
    for tidx, (tx, ty) in enumerate(((7.2, 0.65), (9.6, 0.65))):
        for sidx, ang in enumerate((0.4, 2.45, 4.55)):
            sx = tx + math.cos(ang) * 0.78
            sy = ty + math.sin(ang) * 0.78
            ph.place("bar_chair_round_01", f"PH_Break_Stool_{tidx}_{sidx}", (sx, sy, 0.0), rot_z=ang, scale=0.92)
    ph.place("potted_plant_02", "PH_Break_Plant", (11.15, 1.95, 0.0), rot_z=0.7, scale=1.40)
    ph.place("wall_clock", "PH_Break_Clock", (7.60, 2.38, 2.32), rot_z=math.radians(180), scale=1.20)
    ph.place("modern_ceiling_lamp_01", "PH_Break_Pendant1", (7.2, 0.65, 2.24), rot_z=0.0, scale=1.05)
    ph.place("modern_ceiling_lamp_01", "PH_Break_Pendant2", (9.6, 0.65, 2.24), rot_z=0.0, scale=1.05)

    # =====================================================================
    # 7. ARCHIVE & STORAGE ALCOVE + SECURITY CAMERAS THROUGHOUT FLOOR 24
    # =====================================================================
    # Note: Poly Haven steel_frame_shelves_01 is exported 10x larger (21.4m), so scale=0.10 = exact 2.14m rack!
    ph.place("steel_frame_shelves_01", "PH_Arch_Shelf1", (-2.15, 6.75, 0.0), rot_z=math.radians(90), scale=0.10, add_collider=True)
    ph.place("steel_frame_shelves_01", "PH_Arch_Shelf2", ( 2.15, 6.75, 0.0), rot_z=math.radians(-90), scale=0.10, add_collider=True)
    ph.place("drawer_cabinet", "PH_Arch_FileCab1", (-0.85, 8.30, 0.0), rot_z=math.radians(180), scale=1.05, add_collider=True)
    ph.place("drawer_cabinet", "PH_Arch_FileCab2", ( 0.45, 8.30, 0.0), rot_z=math.radians(180), scale=1.05, add_collider=True)
    ph.place("plastic_crate_01", "PH_Arch_Crate1", (-1.55, 8.20, 0.0), rot_z=0.25, scale=1.05)
    ph.place("plastic_crate_01", "PH_Arch_Crate2", ( 1.45, 8.20, 0.0), rot_z=-0.35, scale=1.05)
    ph.place("desk_lamp_arm_01", "PH_Sec_DeskLamp", (7.05, -8.05, 0.76), rot_z=math.radians(-145), scale=0.95)
    ph.place("korean_fire_extinguisher_01", "PH_Server_FireExt", (5.05, -4.15, 0.0), rot_z=0.4, scale=1.1)

    # Mounted CCTV Security Cameras watching all key intersections!
    cam_mounts = [
        ("PH_CCTV_Lobby",   ( 4.18, -8.55, 2.90), math.radians(-135)),
        ("PH_CCTV_Bullpen", (-4.80, -8.55, 2.90), math.radians(135)),
        ("PH_CCTV_Conf",    (-3.82,  8.55, 2.90), math.radians(-45)),
        ("PH_CCTV_Server",  (12.55, -8.55, 2.90), math.radians(-135)),
        ("PH_CCTV_Break",   (12.55,  2.15, 2.90), math.radians(-45)),
    ]
    for cname, cpos, crot in cam_mounts:
        ph.place("security_camera_01", cname, cpos, rot_z=crot, scale=1.15)

    return len(ph.prototypes)
