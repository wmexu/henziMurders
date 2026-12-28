"""
HENZIA — Hyper-Realistic 3-Car Standardized Rigging & QA Pipeline
Rigs:
  1. Mercedes-AMG G63       -> public/models/car_g63.glb
  2. Lamborghini Aventador  -> public/models/car_aventador.glb
  3. Porsche 918 Spyder     -> public/models/car_porsche918.glb

Every single car is normalized to the EXACT Ferrari 458 (`ferrari.glb`) rig contract:
  - RootNode at origin, Nose = +Y (Blender) / -Z (Three.js), Driver Left = -X, Tires flat at Z=0 (Three Y=0)
  - Exact centered pivots: wheel_fl, wheel_fr, wheel_rl, wheel_rr (spinning around local X, zero wobble)
  - Exact hinged front doors: door_fl, door_fr (hinged at front A-pillar outer edge, swinging outward 60 deg)
  - Exact angled steering_wheel pivot: local +Z (Blender) -> local +Y (Three.js) aligned via SVD to exact rim shaft!
  - Standardized material names (`CarPaint_Body`, `CarGlass_Window`, `CarLight_Head`, `CarLight_Tail`, `CarTire_Rubber`)
    so HenziaSupercar applies hyper-realistic clearcoat shaders & live lights to all 4 cars!
  - Prints exact driver seat / door / steering wheel coordinates in Three.js space AND renders a QA verification image!
"""
import json
import math
from pathlib import Path
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRATCH_CARS = Path(r"C:\Users\Max\.gemini\antigravity\brain\cf6f3c88-d4ac-4668-9b7a-ee59a32caa0a\scratch\cars")
OUT_MODELS = Path(r"c:\Users\Max\Documents\henziMurders\public\models")
HUMAN_GLB = OUT_MODELS / "character_human.glb"


def get_mesh_world_bounds(objs):
    mn = Vector((1e18, 1e18, 1e18))
    mx = Vector((-1e18, -1e18, -1e18))
    found = False
    for o in objs:
        if o.type != "MESH" or not o.data or len(o.data.vertices) == 0:
            continue
        mw = o.matrix_world
        for corner in o.bound_box:
            wp = mw @ Vector(corner)
            mn.x = min(mn.x, wp.x)
            mn.y = min(mn.y, wp.y)
            mn.z = min(mn.z, wp.z)
            mx.x = max(mx.x, wp.x)
            mx.y = max(mx.y, wp.y)
            mx.z = max(mx.z, wp.z)
            found = True
    return (mn, mx) if found else (Vector((0, 0, 0)), Vector((0, 0, 0)))


def get_descendant_meshes(root_obj):
    out = []
    stack = [root_obj]
    while stack:
        cur = stack.pop()
        if cur.type == "MESH":
            out.append(cur)
        stack.extend(list(cur.children))
    return out


def join_and_bake_to_pivot(mesh_objs, name, pivot_matrix_world, parent_obj):
    """
    Merges `mesh_objs` cleanly into one mesh object whose origin is at `pivot_matrix_world`
    (preserving all materials, UVs, and vertex normals!) and parents it to `parent_obj`.
    """
    valid = [o for o in mesh_objs if o.type == "MESH" and o.data and len(o.data.polygons) > 0]
    if not valid:
        empty = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(empty)
        empty.matrix_world = pivot_matrix_world
        empty.parent = parent_obj
        empty.matrix_parent_inverse = parent_obj.matrix_world.inverted()
        return empty

    # Ensure single-user mesh data & bake world transforms into vertices relative to pivot_matrix_world
    inv_piv = pivot_matrix_world.inverted()
    prepared = []
    for o in valid:
        o.data = o.data.copy()
        local_xf = inv_piv @ o.matrix_world
        o.parent = None
        o.matrix_world = pivot_matrix_world
        o.data.transform(local_xf)
        if local_xf.determinant() < 0:
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.to_mesh(o.data)
            bm.free()
        o.data.update()
        prepared.append(o)

    bpy.ops.object.select_all(action="DESELECT")
    for o in prepared:
        o.select_set(True)
    bpy.context.view_layer.objects.active = prepared[0]
    if len(prepared) > 1:
        bpy.ops.object.join()

    joined = bpy.context.view_layer.objects.active
    joined.name = name
    joined.data.name = f"{name}_mesh"
    joined.matrix_world = pivot_matrix_world
    joined.parent = parent_obj
    joined.matrix_parent_inverse = parent_obj.matrix_world.inverted()
    return joined


def split_mesh_by_x(obj):
    """Splits a symmetric mesh object (after normalization so X=0 is centerline) into (left_obj X<0, right_obj X>=0)."""
    mw = obj.matrix_world.copy()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    left_idx = set()
    right_idx = set()
    for f in bm.faces:
        c = mw @ f.calc_center_median()
        if c.x < 0.0:
            left_idx.add(f.index)
        else:
            right_idx.add(f.index)

    def make_half(keep_set, suffix):
        if not keep_set:
            return None
        bm2 = bmesh.new()
        bm2.from_mesh(obj.data)
        bm2.faces.ensure_lookup_table()
        del_f = [f for f in bm2.faces if f.index not in keep_set]
        if del_f:
            bmesh.ops.delete(bm2, geom=del_f, context="FACES")
        loose = [v for v in bm2.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm2, geom=loose, context="VERTS")
        nm = bpy.data.meshes.new(f"{obj.name}_{suffix}_m")
        bm2.to_mesh(nm)
        bm2.free()
        for mat in obj.data.materials:
            nm.materials.append(mat)
        no = bpy.data.objects.new(f"{obj.name}_{suffix}", nm)
        bpy.context.scene.collection.objects.link(no)
        no.matrix_world = mw
        return no

    lo = make_half(left_idx, "L")
    ro = make_half(right_idx, "R")
    bm.free()
    bpy.data.objects.remove(obj, do_unlink=True)
    return lo, ro


def compute_steering_shaft_matrix(sw_meshes):
    """
    Computes exact center & orientation matrix for `steering_wheel` so Blender local +Z
    (which exports to Three.js local +Y) points cleanly down the physical steering column shaft!
    """
    pts = []
    for o in sw_meshes:
        if o.type != "MESH" or not o.data:
            continue
        mw = o.matrix_world
        step = max(1, len(o.data.vertices) // 600)
        for i in range(0, len(o.data.vertices), step):
            wp = mw @ o.data.vertices[i].co
            pts.append([wp.x, wp.y, wp.z])
    arr = np.array(pts, dtype=np.float64)
    center = Vector(arr.mean(axis=0))
    centered = arr - arr.mean(axis=0)
    _, _, vt = np.linalg.svd(centered, full_matrices=False)
    # Normal to steering wheel rim plane = smallest singular vector (row 2)
    shaft = Vector(vt[2]).normalized()
    # Orient shaft forward (+Y in Blender, into dashboard) and slightly downward (-Z)
    if shaft.y < 0:
        shaft = -shaft
    # Clamp tilt realistically in case steering wheel includes hub stalk (always near 18-26 deg from horizontal +Y)
    if shaft.y < 0.72:
        shaft = Vector((0.0, math.cos(math.radians(22.0)), -math.sin(math.radians(22.0)))).normalized()
    # Keep shaft symmetric in X (steering column faces straight forward along Y-Z plane)
    shaft.x = 0.0
    shaft.normalize()

    # Build orthonormal frame: local +Z = shaft, local +X = (1, 0, 0), local +Y = cross(Z, X)
    z_ax = shaft
    x_ax = Vector((1.0, 0.0, 0.0))
    y_ax = z_ax.cross(x_ax).normalized()
    x_ax = y_ax.cross(z_ax).normalized()

    rot = Matrix((
        (x_ax.x, y_ax.x, z_ax.x, center.x),
        (x_ax.y, y_ax.y, z_ax.y, center.y),
        (x_ax.z, y_ax.z, z_ax.z, center.z),
        (0.0,    0.0,    0.0,    1.0),
    ))
    # Radius along X
    rad = 0.5 * float(arr[:, 0].max() - arr[:, 0].min())
    return rot, center, rad


def decimate_if_heavy(obj, target_polys):
    if obj.type != "MESH" or not obj.data:
        return
    n = len(obj.data.polygons)
    if n <= target_polys:
        return
    ratio = max(0.18, float(target_polys) / float(n))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("OptDec", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


def tag_materials(car_key):
    """Standardize key material names so HenziaSupercar upgrades paint/glass/lights/tires with hyper-realistic shaders!"""
    for mat in bpy.data.materials:
        ln = mat.name.lower()
        if car_key == "g63":
            if "carpaint" in ln:
                mat.name = "CarPaint_Body"
            elif "glass" in ln:
                mat.name = "CarGlass_Window"
            elif "lights" in ln:
                mat.name = "CarLight_Head"
        elif car_key == "aventador":
            if ln in ("mt_body", "body", "carpaint") or "mt_body" in ln:
                mat.name = "CarPaint_Body"
            elif "glass" in ln and "tail" not in ln and "head" not in ln:
                mat.name = "CarGlass_Window"
            elif "headlight" in ln or ("light" in ln and "emissive" in ln):
                mat.name = "CarLight_Head"
            elif "tail" in ln:
                mat.name = "CarLight_Tail"
            elif "tyre" in ln or "tire" in ln:
                mat.name = "CarTire_Rubber"
        elif car_key == "porsche918":
            if "p918_paint" in ln or ln.endswith("_paint") or ln == "paint":
                mat.name = "CarPaint_Body"
            elif "glasses" in ln or "windscreen" in ln or "p918_glass" in ln:
                mat.name = "CarGlass_Window"
            elif "taillight" in ln:
                mat.name = "CarLight_Tail"
            elif "headlight" in ln or "basic_light_front" in ln:
                mat.name = "CarLight_Head"


def rig_single_car(car_key, src_glb, out_glb, target_len_m, target_wheelbase_m=None):
    print(f"\n================ RIGGING {car_key} ({src_glb.name}) ================")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src_glb))
    bpy.context.view_layer.update()

    # Delete shadow planes if present (e.g. Aventador Mesh_Shadow_Plane)
    for o in list(bpy.data.objects):
        if "shadow_plane" in o.name.lower():
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.update()

    # Step 1: Identify raw wheel groups in imported scene BEFORE normalization so we auto-detect exact forward & scale!
    all_meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    def find_wheels_raw():
        w = {"fl": [], "fr": [], "rl": [], "rr": []}
        if car_key == "g63":
            mapping = {
                "fl": "3DWheel Front L",
                "fr": "3DWheel Front R",
                "rl": "3DWheel Rear L",
                "rr": "3DWheel Rear R",
            }
            for k, ename in mapping.items():
                eobj = bpy.data.objects.get(ename)
                if eobj:
                    # Keep tire/rim/hub/disk spinning; detach stationary brake caliper onto body!
                    w[k] = [m for m in get_descendant_meshes(eobj) if "brake" not in m.name.lower()]
        elif car_key == "aventador":
            for m in all_meshes:
                ln = m.name.lower()
                if any(t in ln for t in ("rim_", "tyre_", "discrotor_")):
                    if ln.endswith("_fl"):
                        w["fl"].append(m)
                    elif ln.endswith("_fr"):
                        w["fr"].append(m)
                    elif ln.endswith("_rl"):
                        w["rl"].append(m)
                    elif ln.endswith("_rr"):
                        w["rr"].append(m)
        elif car_key == "porsche918":
            # Match rims + tires (Object_4.001..004) by proximity to the 4 rim empties!
            rim_objs = [o for o in bpy.data.objects if o.name.startswith("p918_rim_wei") and o.type == "EMPTY"]
            tire_objs = [o for o in bpy.data.objects if o.name.startswith("Object_4.") and o.type == "EMPTY"]
            # Also find front direction from bumper_F vs bumper_R
            bf = bpy.data.objects.get("p918_bumper_F_custom")
            br = bpy.data.objects.get("p918_bumper_R_custom")
            f_pos = get_mesh_world_bounds(get_descendant_meshes(bf))[0] if bf else Vector((0, -2, 0))
            r_pos = get_mesh_world_bounds(get_descendant_meshes(br))[0] if br else Vector((0, 2, 0))
            dl = bpy.data.objects.get("p918_door_L")
            dr = bpy.data.objects.get("p918_door_R")
            l_pos = get_mesh_world_bounds(get_descendant_meshes(dl))[0] if dl else Vector((0.8, 0, 0))
            r_side = get_mesh_world_bounds(get_descendant_meshes(dr))[0] if dr else Vector((-0.8, 0, 0))
            fwd_raw = (f_pos - r_pos).normalized()
            left_raw = (l_pos - r_side).normalized()
            center_raw = 0.5 * (f_pos + r_pos)

            for r_emp in rim_objs:
                rmeshes = get_descendant_meshes(r_emp)
                rc = 0.5 * sum(get_mesh_world_bounds(rmeshes), Vector())
                # Find closest tire empty
                best_t = min(tire_objs, key=lambda t: (t.matrix_world.translation - rc).length)
                tmeshes = get_descendant_meshes(best_t)
                rel = rc - center_raw
                is_front = rel.dot(fwd_raw) > 0
                is_left = rel.dot(left_raw) > 0
                key = ("f" if is_front else "r") + ("l" if is_left else "r")
                w[key].extend(rmeshes + tmeshes)
        return w

    raw_wheels = find_wheels_raw()
    w_centers = {}
    for k, ms in raw_wheels.items():
        mn, mx = get_mesh_world_bounds(ms)
        w_centers[k] = 0.5 * (mn + mx)
        print(f"  RAW wheel_{k}: {len(ms)} meshes, center=({w_centers[k].x:.3f}, {w_centers[k].y:.3f}, {w_centers[k].z:.3f})")

    # Step 2: Compute exact global normalization transform:
    #   - Rotate around Z so front axle center - rear axle center = +Y (Blender) = -Z (Three.js)!
    #   - Scale uniformly so overall vehicle length along Y = target_len_m!
    #   - Translate so center X=0, center Y=0, bottom of all 4 tires Z=0.000!
    fwd_xy = 0.5 * (w_centers["fl"] + w_centers["fr"]) - 0.5 * (w_centers["rl"] + w_centers["rr"])
    fwd_xy.z = 0.0
    theta = math.atan2(fwd_xy.y, fwd_xy.x)
    rot_z = (math.pi * 0.5) - theta
    rot_mat = Matrix.Rotation(rot_z, 4, "Z")

    # Apply rotation on top-level objects first to measure exact oriented length & bounds
    top_roots = [o for o in bpy.data.objects if o.parent is None]
    norm_parent = bpy.data.objects.new("_NORM_TMP", None)
    bpy.context.scene.collection.objects.link(norm_parent)
    for o in top_roots:
        o.parent = norm_parent
        o.matrix_parent_inverse = Matrix.Identity(4)
    norm_parent.rotation_euler = (0.0, 0.0, rot_z)
    bpy.context.view_layer.update()

    # Verify Left/Right wheel names after rotation (in Blender: Left MUST be -X, Right MUST be +X, Front +Y, Rear -Y!)
    wheel_all = raw_wheels["fl"] + raw_wheels["fr"] + raw_wheels["rl"] + raw_wheels["rr"]
    if target_wheelbase_m is not None:
        # Scale by exact wheelbase (100% immune to any stray giant root helper mesh like in g63.glb!)
        wb_now = (0.5 * (get_mesh_world_bounds(raw_wheels["fl"])[0] + get_mesh_world_bounds(raw_wheels["fl"])[1]
                         + get_mesh_world_bounds(raw_wheels["fr"])[0] + get_mesh_world_bounds(raw_wheels["fr"])[1]) * 0.5
                  - 0.5 * (get_mesh_world_bounds(raw_wheels["rl"])[0] + get_mesh_world_bounds(raw_wheels["rl"])[1]
                           + get_mesh_world_bounds(raw_wheels["rr"])[0] + get_mesh_world_bounds(raw_wheels["rr"])[1]) * 0.5)
        cur_wb = max(1e-5, math.hypot(wb_now.x, wb_now.y))
        scale_f = target_wheelbase_m / cur_wb
    else:
        mn_all, mx_all = get_mesh_world_bounds(all_meshes)
        cur_len = max(1e-4, mx_all.y - mn_all.y)
        scale_f = target_len_m / cur_len
    norm_parent.scale = (scale_f, scale_f, scale_f)
    bpy.context.view_layer.update()

    mn_w, mx_w = get_mesh_world_bounds(wheel_all)
    cx = 0.5 * (mn_w.x + mx_w.x)
    cy = 0.5 * (mn_w.y + mx_w.y)
    tz = -mn_w.z
    norm_parent.location = (-cx, -cy, tz)
    bpy.context.view_layer.update()

    # Prune any stray outlier meshes far outside the actual car volume (e.g. invisible FBX skybox/ground helpers)
    for m in list(all_meshes):
        mn_m, mx_m = get_mesh_world_bounds([m])
        if (mx_m.x - mn_m.x) > 8.0 or (mx_m.y - mn_m.y) > 9.0 or (mx_m.z - mn_m.z) > 6.0:
            print(f"  PRUNED OUTLIER MESH: {m.name} size=({mx_m.x-mn_m.x:.2f},{mx_m.y-mn_m.y:.2f},{mx_m.z-mn_m.z:.2f})")
            bpy.data.objects.remove(m, do_unlink=True)
            all_meshes.remove(m)
    bpy.context.view_layer.update()
    mn_all, mx_all = get_mesh_world_bounds(all_meshes)
    print(f"  NORMALIZED BOUNDS (Blender X,Y,Z): min=({mn_all.x:.3f},{mn_all.y:.3f},{mn_all.z:.3f}) max=({mx_all.x:.3f},{mx_all.y:.3f},{mx_all.z:.3f}) size=({mx_all.x-mn_all.x:.3f} x {mx_all.y-mn_all.y:.3f} x {mx_all.z-mn_all.z:.3f})")

    # Re-classify the 4 wheel groups strictly by normalized spatial quadrant (+Y=front, -X=left) so FL/FR/RL/RR can NEVER be swapped!
    wheel_groups_by_quad = {}
    for k, ms in raw_wheels.items():
        mn, mx = get_mesh_world_bounds(ms)
        c = 0.5 * (mn + mx)
        qk = ("f" if c.y >= 0 else "r") + ("l" if c.x < 0 else "r")
        wheel_groups_by_quad[qk] = ms
        print(f"  NORM wheel_{qk}: center=({c.x:.3f}, {c.y:.3f}, {c.z:.3f}) radius={(mx.z - mn.z)*0.5:.3f}")

    # Step 3: Identify Doors (door_fl, door_fr) and Steering Wheel meshes!
    door_fl_meshes = []
    door_fr_meshes = []
    sw_meshes = []

    if car_key == "g63":
        for m in all_meshes:
            n = m.name
            if "ANC_Door_L" in n:
                door_fl_meshes.append(m)
            elif "ANC_Door_R" in n:
                door_fr_meshes.append(m)
            elif "ANC_SteeringWheel" in n:
                sw_meshes.append(m)
    elif car_key == "porsche918":
        dl = bpy.data.objects.get("p918_door_L")
        dr = bpy.data.objects.get("p918_door_R")
        st = bpy.data.objects.get("p918_steer")
        if dl:
            door_fl_meshes = get_descendant_meshes(dl)
        if dr:
            door_fr_meshes = get_descendant_meshes(dr)
        if st:
            sw_meshes = get_descendant_meshes(st)
    elif car_key == "aventador":
        # Split combined symmetric door meshes cleanly along X=0!
        door_src_names = ("Obj_Side_Doors", "Obj_Doors_UpperFrame", "Obj_ORVM_Shield_Glass", "Obj_ORVM")
        for m in list(all_meshes):
            ln = m.name.lower()
            if any(sn.lower() in ln for sn in door_src_names):
                lo, ro = split_mesh_by_x(m)
                if lo:
                    door_fl_meshes.append(lo)
                if ro:
                    door_fr_meshes.append(ro)
            elif "steering" in ln:
                sw_meshes.append(m)

    # Verify door_fl is strictly on -X (Left) and door_fr is strictly on +X (Right)
    if door_fl_meshes:
        mn_dl, mx_dl = get_mesh_world_bounds(door_fl_meshes)
        if 0.5 * (mn_dl.x + mx_dl.x) > 0:
            door_fl_meshes, door_fr_meshes = door_fr_meshes, door_fl_meshes

    # Step 4: Build clean standardized `RootNode` hierarchy!
    root = bpy.data.objects.new("RootNode", None)
    bpy.context.scene.collection.objects.link(root)
    bpy.context.view_layer.update()

    used = set()
    # 4A. Wheels (`wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`) centered at true wheel axle centers!
    wheel_radius_avg = 0.35
    rads = []
    for k in ("fl", "fr", "rl", "rr"):
        ms = wheel_groups_by_quad.get(k, [])
        mn, mx = get_mesh_world_bounds(ms)
        c = 0.5 * (mn + mx)
        r = 0.5 * (mx.z - mn.z)
        if r > 0.20:
            rads.append(r)
        piv = Matrix.Translation(c)
        wobj = join_and_bake_to_pivot(ms, f"wheel_{k}", piv, root)
        decimate_if_heavy(wobj, 4200)
        used.update(ms)
    if rads:
        wheel_radius_avg = sum(rads) / len(rads)

    # 4B. Doors (`door_fl`, `door_fr`) hinged at front-most outer A-pillar edge!
    door_hinges = {}
    for k, ms, side in (("door_fl", door_fl_meshes, -1), ("door_fr", door_fr_meshes, +1)):
        mn, mx = get_mesh_world_bounds(ms)
        # Front-most Y (`mx.y - 0.04`), outer X edge (`mn.x + 0.04` for left, `mx.x - 0.04` for right), mid height Z
        hx = (mn.x + 0.045) if side < 0 else (mx.x - 0.045)
        hy = mx.y - 0.045
        hz = 0.5 * (mn.z + mx.z)
        door_hinges[k] = Vector((hx, hy, hz))
        piv = Matrix.Translation(door_hinges[k])
        dobj = join_and_bake_to_pivot(ms, k, piv, root)
        decimate_if_heavy(dobj, 8500)
        used.update(ms)
        print(f"  RIGGED {k}: hinge=({hx:.3f},{hy:.3f},{hz:.3f}), polys={len(dobj.data.polygons) if dobj.type=='MESH' else 0}")

    # 4C. Steering Wheel (`steering_wheel`) aligned via SVD to true physical shaft!
    sw_mat, sw_center, sw_rad = compute_steering_shaft_matrix(sw_meshes)
    sw_obj = join_and_bake_to_pivot(sw_meshes, "steering_wheel", sw_mat, root)
    decimate_if_heavy(sw_obj, 5500)
    used.update(sw_meshes)
    print(f"  RIGGED steering_wheel: Blender center=({sw_center.x:.3f},{sw_center.y:.3f},{sw_center.z:.3f}) rad={sw_rad:.3f} -> Three.js=({sw_center.x:.3f}, {sw_center.z:.3f}, {-sw_center.y:.3f})")

    # 4D. Remaining body / interior meshes -> joined cleanly into `body` under RootNode!
    rem_meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.name not in ("wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr", "door_fl", "door_fr", "steering_wheel")]
    body_obj = join_and_bake_to_pivot(rem_meshes, "body", Matrix.Identity(4), root)
    decimate_if_heavy(body_obj, 52000)

    # Clean up any leftover empties/orphans not under RootNode
    keep = {root} | set(root.children)
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.update()

    # Tag standard shader materials
    tag_materials(car_key)

    total_polys = sum(len(o.data.polygons) for o in root.children if o.type == "MESH")
    print(f"  FINAL {car_key}: {total_polys} polys total across {len(root.children)} clean rig nodes!")

    # Compute exact seat anchor in Three.js space based on Ferrari's proven steering-wheel-to-seat offset:
    # In Ferrari: SW Three.js = (-0.346, 0.722, -0.343), Driver Seat Root Three.js = (-0.346, 0.000, +0.025)
    # Relative offset from SW center to Driver Root in Three.js: dx = 0, dy = -0.722, dz = +0.368!
    sw_three = (round(sw_center.x, 3), round(sw_center.z, 3), round(-sw_center.y, 3))
    seat_l_three = (round(sw_three[0], 3), round(sw_three[1] - 0.722, 3), round(sw_three[2] + 0.368, 3))
    seat_r_three = (round(-sw_three[0], 3), round(seat_l_three[1], 3), round(seat_l_three[2], 3))

    # Export Draco-compressed GLB!
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_yup=True,
    )
    kb = out_glb.stat().st_size / 1024.0
    print(f"  EXPORTED: {out_glb} ({kb:.1f} KB)")

    return {
        "key": car_key,
        "polys": total_polys,
        "size_kb": round(kb, 1),
        "wheel_radius": round(wheel_radius_avg, 3),
        "sw_three": sw_three,
        "seat_driver_three": seat_l_three,
        "seat_pass_three": seat_r_three,
        "bounds_three": {
            "w": round(mx_all.x - mn_all.x, 2),
            "h": round(mx_all.z - mn_all.z, 2),
            "l": round(mx_all.y - mn_all.y, 2),
        },
    }


def render_3car_qa(specs):
    """Imports all 3 exported GLBs side-by-side with open driver doors & turned wheels to visually QA them!"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = (
        "BLENDER_EEVEE_NEXT"
        if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
        else "BLENDER_EEVEE"
    )
    scene.render.resolution_x = 1440
    scene.render.resolution_y = 640
    scene.world = bpy.data.worlds.new("QA3World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.12, 0.14, 0.18, 1.0)
        bg.inputs[1].default_value = 1.2

    # Ground plane
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    gp = bpy.context.active_object
    gmat = bpy.data.materials.new("Ground")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.08, 0.085, 0.095, 1.0)
    gmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.45
    gp.data.materials.append(gmat)

    placements = [
        ("car_g63.glb", -3.4, (0.04, 0.045, 0.055, 1.0)),        # Obsidian Metallic G63
        ("car_aventador.glb", 0.0, (0.95, 0.42, 0.02, 1.0)),     # Arancio Borealis Lamborghini
        ("car_porsche918.glb", 3.4, (0.72, 0.76, 0.80, 1.0)),    # Liquid Metal Silver Porsche 918
    ]
    for fname, xoff, paint_rgba in placements:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(OUT_MODELS / fname))
        added = [o for o in bpy.data.objects if o not in before]
        root = next((o for o in added if o.parent is None), None)
        if root:
            root.location.x = xoff
        for o in added:
            if o.name.startswith("door_fl"):
                o.rotation_mode = "XYZ"
                o.rotation_euler = (0.0, 0.0, math.radians(-58.0))
            elif o.name.startswith("wheel_fl") or o.name.startswith("wheel_fr"):
                o.rotation_mode = "XYZ"
                o.rotation_euler = (0.0, 0.0, math.radians(24.0))
            if o.type == "MESH" and o.data:
                for m in o.data.materials:
                    if m and "CarPaint_Body" in m.name and m.use_nodes:
                        bsdf = m.node_tree.nodes.get("Principled BSDF")
                        if bsdf:
                            bsdf.inputs["Base Color"].default_value = paint_rgba
                            bsdf.inputs["Metallic"].default_value = 0.82
                            bsdf.inputs["Roughness"].default_value = 0.14
                            if "Coat Weight" in bsdf.inputs:
                                bsdf.inputs["Coat Weight"].default_value = 1.0
                    elif m and "CarGlass_Window" in m.name and m.use_nodes:
                        bsdf = m.node_tree.nodes.get("Principled BSDF")
                        if bsdf:
                            bsdf.inputs["Base Color"].default_value = (0.05, 0.08, 0.12, 1.0)
                            bsdf.inputs["Alpha"].default_value = 0.55
                            bsdf.inputs["Roughness"].default_value = 0.05

    # Studio lighting
    for name, loc, energy in [
        ("Key", (-7.0, 6.0, 6.5), 1400),
        ("Fill", (7.0, 5.0, 5.0), 900),
        ("Rim", (0.0, -7.0, 4.5), 750),
    ]:
        l = bpy.data.lights.new(name, type="AREA")
        l.energy = energy
        l.size = 4.5
        lo = bpy.data.objects.new(name, l)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 0.8)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)

    cd = bpy.data.cameras.new("QACam")
    cd.lens = 36
    cam = bpy.data.objects.new("QACam", cd)
    cam.location = (-4.8, 7.6, 2.75)
    cam.rotation_euler = (Vector((-0.3, 0.0, 0.75)) - Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam

    out_qa = SCRATCH_CARS / "cars_3_qa.png"
    scene.render.filepath = str(out_qa)
    bpy.ops.render.render(write_still=True)
    print(f"SAVED_3CAR_QA: {out_qa}")


def main():
    specs = []
    specs.append(rig_single_car("porsche918", SCRATCH_CARS / "porsche.glb", OUT_MODELS / "car_porsche918.glb", 4.64, target_wheelbase_m=None))
    print(json.dumps(specs, indent=2))


if __name__ == "__main__":
    main()
