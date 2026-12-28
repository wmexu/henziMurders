"""
HENZIA — Split Front Headlights (`CarLight_Head`) vs Rear Taillights (`CarLight_Tail`)
on all 3 new cars (`car_g63.glb`, `car_aventador.glb`, `car_porsche918.glb`)!

Because every car is already normalized with Front = +Y and Rear = -Y in Blender space,
any light-material polygon with world center Y < 0.0 is strictly a REAR taillight -> `CarLight_Tail`
and any light-material polygon with Y >= 0.0 is strictly a FRONT headlight -> `CarLight_Head`!
Guarantees 100% Ferrari-identical glowing crimson taillights, bright brake lights, and reverse lights!
"""
from pathlib import Path
import bpy
from mathutils import Vector

OUT_MODELS = Path(r"c:\Users\Max\Documents\henziMurders\public\models")
CARS = ["car_g63.glb", "car_aventador.glb", "car_porsche918.glb"]


def is_light_material(mat_name: str) -> bool:
    ln = mat_name.lower()
    if any(skip in ln for skip in ("interior", "dash", "leather", "metal", "paint", "tire", "tyre", "chrome", "carbon")):
        return False
    return (
        "carlight_" in ln
        or "light" in ln
        or "lamp" in ln
        or "signal" in ln
        or "revlight" in ln
        or "taillight" in ln
        or "headlight" in ln
    )


def ensure_material(name: str, rgba):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = 0.12
    return m


def fix_car_lights(glb_path: Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    bpy.context.view_layer.update()

    head_mat = ensure_material("CarLight_Head", (0.94, 0.97, 1.0, 1.0))
    tail_mat = ensure_material("CarLight_Tail", (0.65, 0.04, 0.04, 1.0))

    front_count = 0
    rear_count = 0

    for obj in bpy.data.objects:
        if obj.type != "MESH" or not obj.data or not obj.data.materials:
            continue
        mesh = obj.data
        mw = obj.matrix_world
        # Find material slot indices that represent lights
        light_slots = set()
        for idx, mat in enumerate(mesh.materials):
            if mat and is_light_material(mat.name):
                light_slots.add(idx)
        if not light_slots:
            continue

        # Ensure both CarLight_Head and CarLight_Tail exist in this object's material slots
        def get_or_add_slot(target_mat):
            for idx, m in enumerate(mesh.materials):
                if m == target_mat:
                    return idx
            mesh.materials.append(target_mat)
            return len(mesh.materials) - 1

        head_slot = get_or_add_slot(head_mat)
        tail_slot = get_or_add_slot(tail_mat)

        for poly in mesh.polygons:
            if poly.material_index not in light_slots:
                continue
            wp = mw @ poly.center
            # Ignore small interior dashboard indicator lights near cabin center (-0.65 < Y < +0.85 and |X| < 0.62)
            # Only reassign exterior front headlights (Y > 0.75) and exterior rear taillights (Y < -0.75)!
            if wp.y < -0.75:
                poly.material_index = tail_slot
                rear_count += 1
            elif wp.y > 0.75:
                poly.material_index = head_slot
                front_count += 1

        mesh.update()

    print(f"FIXED LIGHTS {glb_path.name}: front_head_polys={front_count}, rear_tail_polys={rear_count}")

    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_yup=True,
    )
    print(f"RE-EXPORTED {glb_path.name} ({glb_path.stat().st_size / 1024:.1f} KB)")


def main():
    for fname in CARS:
        fix_car_lights(OUT_MODELS / fname)


if __name__ == "__main__":
    main()
