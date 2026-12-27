import sys
import os
import bpy

SCRIPT_DIR = r"c:\Users\Max\Documents\henziMurders\scripts\blender"
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

# Reload modules cleanly on re-runs
import importlib
import helpers
import arch_shell
import custom_furniture
import polyhaven_props
import lighting_cameras

importlib.reload(helpers)
importlib.reload(arch_shell)
importlib.reload(custom_furniture)
importlib.reload(polyhaven_props)
importlib.reload(lighting_cameras)

def build_full_office():
    helpers.clear_scene()
    helpers.setup_cycles_gpu()
    helpers.setup_world_hdri("modern_buildings_night_1k.hdr", strength=0.55)

    mats = helpers.build_material_library()
    arch_shell.build_architecture(mats)
    custom_furniture.build_custom_furniture(mats)
    ph_count = polyhaven_props.place_all_polyhaven_props()
    cam_names = lighting_cameras.build_lighting_and_cameras()

    # Save master .blend file so user can inspect/edit anytime!
    blend_path = r"c:\Users\Max\Documents\henziMurders\assets_raw\henzi_office_floor24.blend"
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    mesh_objs = [o for o in bpy.data.objects if o.type == 'MESH' and not o.hide_render]
    total_polys = sum(len(o.data.polygons) for o in mesh_objs)
    return {
        "blend_saved": blend_path,
        "materials_count": len(bpy.data.materials),
        "visible_meshes": len(mesh_objs),
        "total_polygons": total_polys,
        "polyhaven_unique_models": ph_count,
        "cameras": cam_names,
        "cycles_device": bpy.context.scene.cycles.device,
    }
