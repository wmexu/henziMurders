import math
import bpy
import bmesh
from helpers import (
    make_box,
    make_cylinder,
    add_collider_box,
    link_obj,
    assign_box_uvs,
)

def make_ergonomic_chair(name, pos, rot_z, mats, col="FURN_Custom", executive=False):
    """Detailed sculpted 5-star rolling ergonomic office chair (zero blocky cubes!)."""
    cx, cy, cz = pos
    mat_seat = mats["leather_dark"]
    mat_metal = mats["metal_chrome"] if executive else mats["metal_dark"]
    mat_frame = mats["metal_dark"]

    def loc(dx, dy, dz):
        c, s = math.cos(rot_z), math.sin(rot_z)
        return (cx + dx * c - dy * s, cy + dx * s + dy * c, cz + dz)

    # 5-star base arms + rolling twin casters
    make_cylinder(f"{name}_GasLift", loc(0, 0, 0.25), 0.028, 0.34, mat_metal, col, verts=16)
    make_cylinder(f"{name}_Hub", loc(0, 0, 0.11), 0.055, 0.06, mat_metal, col, verts=16)
    for k in range(5):
        ang = rot_z + k * (2.0 * math.pi / 5.0)
        arm_len = 0.30
        ax = cx + math.cos(ang) * (arm_len * 0.5)
        ay = cy + math.sin(ang) * (arm_len * 0.5)
        make_box(f"{name}_Leg{k}", (ax, ay, cz + 0.095), (arm_len, 0.032, 0.024), mat_metal, col, bevel=0.006, rot_z=ang)
        wx = cx + math.cos(ang) * arm_len
        wy = cy + math.sin(ang) * arm_len
        make_cylinder(f"{name}_Wheel{k}", (wx, wy, cz + 0.035), 0.032, 0.04, mat_frame, col, verts=12, rot=(math.radians(90), 0, ang))

    # Cushioned contoured seat pan
    sw = 0.54 if executive else 0.48
    sd = 0.50 if executive else 0.46
    make_box(f"{name}_Seat", loc(0, 0.01, 0.46), (sw, sd, 0.075), mat_seat, col, bevel=0.028, segments=3, rot_z=rot_z)
    make_box(f"{name}_SeatShell", loc(0, 0.01, 0.415), (sw - 0.04, sd - 0.04, 0.025), mat_frame, col, bevel=0.008, rot_z=rot_z)

    # Contoured backrest + lumbar support + spine bar
    bh = 0.68 if executive else 0.52
    make_box(f"{name}_Spine", loc(0, -sd * 0.46, 0.44 + bh * 0.25), (0.06, 0.035, bh * 0.55), mat_metal, col, bevel=0.008, rot_z=rot_z)
    make_box(f"{name}_Back", loc(0, -sd * 0.44, 0.48 + bh * 0.52), (sw - 0.03, 0.068, bh), mat_seat, col, bevel=0.026, segments=3, rot_z=rot_z)
    if executive:
        # Padded headrest cushion
        make_box(f"{name}_Headrest", loc(0, -sd * 0.42, 0.48 + bh + 0.07), (0.30, 0.075, 0.14), mat_seat, col, bevel=0.025, segments=3, rot_z=rot_z)

    # Sculpted T-shaped armrests
    for side in (-1, 1):
        ax_l = side * (sw * 0.5 + 0.025)
        make_box(f"{name}_ArmPost_{side}", loc(ax_l, -0.02, 0.56), (0.028, 0.038, 0.22), mat_metal, col, bevel=0.006, rot_z=rot_z)
        make_box(f"{name}_ArmPad_{side}", loc(ax_l, 0.02, 0.675), (0.062, 0.26, 0.028), mat_seat, col, bevel=0.01, segments=2, rot_z=rot_z)

def make_monitor(name, pos, rot_z, mat_screen, mats, width=0.62, height=0.35, col="FURN_Custom"):
    """Ultra-thin modern bezel-less corporate monitor with brushed aluminum stand & emissive screen!"""
    cx, cy, cz = pos
    c, s = math.cos(rot_z), math.sin(rot_z)
    def loc(dx, dy, dz):
        return (cx + dx * c - dy * s, cy + dx * s + dy * c, cz + dz)

    # Weighted aluminum base foot + neck arm
    make_box(f"{name}_Base", loc(0, -0.03, 0.008), (0.24, 0.18, 0.014), mats["metal_steel"], col, bevel=0.004, rot_z=rot_z)
    make_box(f"{name}_Stand", loc(0, -0.08, 0.16), (0.042, 0.028, 0.30), mats["metal_steel"], col, bevel=0.005, rot_z=rot_z)
    # Slim monitor chassis (facing +Y local)
    make_box(f"{name}_Body", loc(0, -0.01, 0.14 + height * 0.5), (width, 0.022, height), mats["plastic_matte_black"], col, bevel=0.006, rot_z=rot_z)
    # Crisp glowing LCD display plane (inset slightly on front +Y)
    make_box(f"{name}_Display", loc(0, 0.004, 0.14 + height * 0.5), (width - 0.022, 0.005, height - 0.026), mat_screen, col, bevel=0.0, rot_z=rot_z, planar_uv='Y')

def make_workstation(name, pos, rot_z, mats, screen_mat_key="screen_code", dual=True, chair_angle_offset=0.12):
    """Complete modern corporate workstation: walnut/metal sled desk, desk mat, keyboard, mouse, PC tower, monitors, rolling chair."""
    cx, cy, cz = pos
    c, s = math.cos(rot_z), math.sin(rot_z)
    def loc(dx, dy, dz):
        return (cx + dx * c - dy * s, cy + dx * s + dy * c, cz + dz)

    w, d, h = 1.65, 0.78, 0.75
    # Chamfered desktop slab
    make_box(f"{name}_Top", loc(0, 0, h - 0.018), (w, d, 0.036), mats["wood_american"], "FURN_Custom", bevel=0.008, rot_z=rot_z)
    # Sleek powder-coated steel sled frame legs (left & right)
    for side in (-1, 1):
        lx = side * (w * 0.5 - 0.06)
        make_box(f"{name}_LegF_{side}", loc(lx,  d * 0.5 - 0.06, (h - 0.036) * 0.5), (0.04, 0.04, h - 0.036), mats["metal_dark"], "FURN_Custom", bevel=0.004, rot_z=rot_z)
        make_box(f"{name}_LegB_{side}", loc(lx, -d * 0.5 + 0.06, (h - 0.036) * 0.5), (0.04, 0.04, h - 0.036), mats["metal_dark"], "FURN_Custom", bevel=0.004, rot_z=rot_z)
        make_box(f"{name}_Foot_{side}", loc(lx, 0, 0.018), (0.045, d - 0.08, 0.032), mats["metal_dark"], "FURN_Custom", bevel=0.004, rot_z=rot_z)
    # Modesty cable tray under rear of desk
    make_box(f"{name}_CableTray", loc(0, -d * 0.38, h - 0.14), (w - 0.16, 0.08, 0.10), mats["metal_dark"], "FURN_Custom", bevel=0.004, rot_z=rot_z)

    # Stitched black desk pad + mechanical keyboard + mouse
    make_box(f"{name}_Mat", loc(-0.06, 0.12, h + 0.002), (0.76, 0.34, 0.004), mats["plastic_matte_black"], "FURN_Custom", bevel=0.001, rot_z=rot_z)
    make_box(f"{name}_KB", loc(-0.12, 0.14, h + 0.011), (0.38, 0.135, 0.016), mats["metal_dark"], "FURN_Custom", bevel=0.004, rot_z=rot_z)
    make_box(f"{name}_Mouse", loc(0.21, 0.15, h + 0.014), (0.062, 0.11, 0.026), mats["plastic_matte_black"], "FURN_Custom", bevel=0.010, segments=3, rot_z=rot_z)

    # Monitors facing the seated person (+Y direction)
    sm1 = mats[screen_mat_key]
    sm2 = mats["screen_finance" if screen_mat_key == "screen_code" else "screen_code"]
    if dual:
        make_monitor(f"{name}_MonL", loc(-0.33, -0.18, h), rot_z - 0.16, sm1, mats, width=0.58, height=0.33)
        make_monitor(f"{name}_MonR", loc( 0.33, -0.18, h), rot_z + 0.16, sm2, mats, width=0.58, height=0.33)
    else:
        make_monitor(f"{name}_MonUW", loc(0.0, -0.19, h), rot_z, sm1, mats, width=0.82, height=0.34)

    # Sleek workstation PC tower under right side of desk with cyan power LED
    make_box(f"{name}_PC", loc(0.62, -0.06, 0.22), (0.21, 0.44, 0.44), mats["metal_dark"], "FURN_Custom", bevel=0.008, rot_z=rot_z)
    make_box(f"{name}_PC_LED", loc(0.62, 0.162, 0.38), (0.08, 0.006, 0.010), mats["led_cyan"], "PROPS_Lighting", bevel=0.0, rot_z=rot_z)

    # Ceramic coffee mug on desk
    make_cylinder(f"{name}_Mug", loc(-0.56, 0.16, h + 0.05), 0.042, 0.10, mats["plastic_white"], "FURN_Custom", verts=16)

    # Ergonomic rolling chair facing the desk (-Y local -> rot_z + pi + natural organic angle)
    make_ergonomic_chair(f"{name}_Chair", loc(0.0, 0.62, 0.0), rot_z + math.pi + chair_angle_offset, mats, executive=False)
    add_collider_box(f"COL_{name}_Desk", loc(0, 0, h * 0.5), (w, d, h), rot_z=rot_z)

def make_ultrabook(name, pos, rot_z, mat_screen, mats, col="FURN_Custom"):
    """Sleek modern Space-Grey anodized aluminum ultrabook laptop with angled glowing screen!"""
    cx, cy, cz = pos
    c, s = math.cos(rot_z), math.sin(rot_z)
    def loc(dx, dy, dz):
        return (cx + dx * c - dy * s, cy + dx * s + dy * c, cz + dz)

    # Aluminum unibody base + dark recessed keyboard + trackpad
    make_box(f"{name}_Base", loc(0, 0, 0.008), (0.34, 0.23, 0.014), mats["metal_steel"], col, bevel=0.003, rot_z=rot_z)
    make_box(f"{name}_KB", loc(0, -0.02, 0.016), (0.29, 0.11, 0.004), mats["plastic_matte_black"], col, bevel=0.001, rot_z=rot_z)
    make_box(f"{name}_Trackpad", loc(0, 0.068, 0.0155), (0.11, 0.068, 0.002), mats["metal_dark"], col, bevel=0.001, rot_z=rot_z)
    # Angled slim display lid + glowing display facing +Y local (toward user)
    lid_obj = make_box(f"{name}_Lid", loc(0, -0.145, 0.112), (0.34, 0.008, 0.215), mats["metal_steel"], col, bevel=0.002, rot_z=rot_z)
    lid_obj.rotation_euler = (math.radians(-18), 0.0, rot_z)
    scr_obj = make_box(f"{name}_Scr", loc(0, -0.139, 0.112), (0.32, 0.004, 0.195), mat_screen, col, bevel=0.0, rot_z=rot_z, planar_uv='Y')
    scr_obj.rotation_euler = (math.radians(-18), 0.0, rot_z)

def build_custom_furniture(mats):
    # =========================================================================
    # ZONE 1: GRAND RECEPTION LOBBY (CURVED MARBLE DESK + HENZI CORP SIGN + ELEVATORS)
    # =========================================================================
    # 1a. Backlit Slatted Smoked-Walnut Corporate Feature Wall (South-Right wall, Y = -8.84)
    make_box("Rec_LogoBackdrop", (2.0, -8.82, 1.65), (4.2, 0.06, 3.10), mats["wall_slate"], "FURN_Custom", bevel=0.005)
    for i in range(34):
        sx = 0.02 + i * 0.12
        make_box(f"Rec_WoodSlat_{i}", (sx, -8.76, 1.65), (0.048, 0.065, 3.05), mats["wood_walnut"], "FURN_Custom", bevel=0.004)
    # Warm architectural LED cove strips top & bottom of slatted wall!
    make_box("Rec_CoveLED_Top", (2.0, -8.77, 3.16), (4.1, 0.03, 0.025), mats["led_gold_accent"], "PROPS_Lighting", bevel=0.0)
    make_box("Rec_CoveLED_Bot", (2.0, -8.77, 0.13), (4.1, 0.03, 0.025), mats["led_gold_accent"], "PROPS_Lighting", bevel=0.0)

    # 3D Extruded Beveled Brushed-Brass "HENZI CORP" Sign + Subtle Backlight Halo!
    font_curve = bpy.data.curves.new(type="FONT", name="HenziLogoCurve")
    font_curve.body = "HENZI CORP"
    font_curve.size = 0.42
    font_curve.extrude = 0.032
    font_curve.bevel_depth = 0.005
    font_curve.bevel_resolution = 2
    font_curve.align_x = 'CENTER'
    font_curve.align_y = 'CENTER'
    font_curve.space_character = 1.15
    logo_obj = bpy.data.objects.new("Rec_HENZI_CORP_Sign", font_curve)
    logo_obj.location = (2.0, -8.68, 2.02)
    # Rotate (90°, 0, 180°) so extruded 3D text faces +Y into the Reception Lobby reading HENZI CORP left-to-right!
    logo_obj.rotation_euler = (math.radians(90), 0.0, math.radians(180))
    logo_obj.data.materials.append(mats["metal_brass"])
    link_obj(logo_obj, "FURN_Custom")
    # Convert text to clean UV-mapped mesh for 100% glTF export fidelity!
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    logo_mesh = bpy.data.meshes.new_from_object(logo_obj.evaluated_get(deps))
    assign_box_uvs(logo_mesh, scale=1.0)
    logo_mesh_obj = bpy.data.objects.new("Rec_HENZI_LogoMesh", logo_mesh)
    logo_mesh_obj.matrix_world = logo_obj.matrix_world.copy()
    logo_mesh_obj.data.materials.clear()
    logo_mesh_obj.data.materials.append(mats["metal_brass"])
    link_obj(logo_mesh_obj, "FURN_Custom")
    bpy.data.objects.remove(logo_obj, do_unlink=True)
    # Glowing accent bar right below HENZI CORP
    make_box("Rec_LogoGlowBar", (2.0, -8.70, 1.72), (2.75, 0.02, 0.022), mats["led_gold_accent"], "PROPS_Lighting", bevel=0.002)

    # 1b. Twin Recessed Brushed-Steel Skyscraper Elevators (South-Left wall, X = -3.4..-0.6, Y = -8.84)
    for idx, ex in enumerate((-3.15, -1.35)):
        # Dark marble surround portal
        make_box(f"Elev_SurroundL_{idx}", (ex - 0.68, -8.78, 1.28), (0.14, 0.16, 2.56), mats["metal_dark"], "FURN_Custom", bevel=0.006)
        make_box(f"Elev_SurroundR_{idx}", (ex + 0.68, -8.78, 1.28), (0.14, 0.16, 2.56), mats["metal_dark"], "FURN_Custom", bevel=0.006)
        make_box(f"Elev_SurroundT_{idx}", (ex, -8.78, 2.54), (1.50, 0.16, 0.18), mats["metal_dark"], "FURN_Custom", bevel=0.006)
        # Split brushed stainless steel elevator doors with realistic center seam!
        make_box(f"Elev_DoorL_{idx}", (ex - 0.305, -8.83, 1.22), (0.59, 0.04, 2.42), mats["metal_steel"], "FURN_Custom", bevel=0.004)
        make_box(f"Elev_DoorR_{idx}", (ex + 0.305, -8.83, 1.22), (0.59, 0.04, 2.42), mats["metal_steel"], "FURN_Custom", bevel=0.004)
        # Glowing Amber Floor 24 Digital LED Indicator above each elevator!
        make_box(f"Elev_IndBox_{idx}", (ex, -8.69, 2.54), (0.34, 0.03, 0.14), mats["plastic_matte_black"], "PROPS_Lighting", bevel=0.003)
        make_box(f"Elev_IndLED_{idx}", (ex, -8.672, 2.54), (0.29, 0.006, 0.11), mats["elevator_led"], "PROPS_Lighting", bevel=0.0, planar_uv='Y')
    # Elevator brass call button plate between twin shafts
    make_box("Elev_CallPlate", (-2.25, -8.78, 1.15), (0.14, 0.025, 0.28), mats["metal_brass"], "FURN_Custom", bevel=0.004)
    make_cylinder("Elev_BtnUp", (-2.25, -8.76, 1.20), 0.018, 0.015, mats["led_gold_accent"], "PROPS_Lighting", verts=14, rot=(math.radians(90), 0, 0))
    make_cylinder("Elev_BtnDn", (-2.25, -8.76, 1.10), 0.018, 0.015, mats["metal_chrome"], "FURN_Custom", verts=14, rot=(math.radians(90), 0, 0))

    # 1c. Hero Luxury Multi-Tier Marble & Slatted-Walnut Reception Desk (X = +1.4, Y = -5.6)
    rx, ry = 1.35, -5.55
    # Main dark-walnut desk body + marble cantilevered visitor counter facing North (+Y)
    make_box("RecDesk_BaseCore", (rx, ry, 0.42), (3.40, 0.85, 0.84), mats["wood_walnut"], "FURN_Custom", bevel=0.012)
    # Recessed dark metal toe-kick + warm ambient under-desk LED strip!
    make_box("RecDesk_ToeKick", (rx, ry + 0.02, 0.05), (3.24, 0.72, 0.10), mats["metal_dark"], "FURN_Custom", bevel=0.004)
    make_box("RecDesk_LEDStrip", (rx, ry + 0.41, 0.08), (3.26, 0.02, 0.022), mats["led_gold_accent"], "PROPS_Lighting", bevel=0.0)
    # Vertical architectural walnut ribs across front face of desk
    for i in range(26):
        fx = rx - 1.56 + i * 0.125
        make_box(f"RecDesk_Rib_{i}", (fx, ry + 0.44, 0.56), (0.042, 0.038, 0.88), mats["wood_walnut"], "FURN_Custom", bevel=0.004)
    # Thick polished Ivory Marble L-wrap counter top & raised guest signing ledge!
    make_box("RecDesk_WorkTop", (rx, ry - 0.06, 0.76), (3.44, 0.82, 0.045), mats["marble_light"], "FURN_Custom", bevel=0.008)
    make_box("RecDesk_GuestTop", (rx, ry + 0.28, 1.07), (3.52, 0.42, 0.055), mats["marble_light"], "FURN_Custom", bevel=0.010)
    make_box("RecDesk_GuestFront", (rx, ry + 0.455, 0.96), (3.52, 0.055, 0.24), mats["marble_light"], "FURN_Custom", bevel=0.008)
    make_box("RecDesk_BrassInlay", (rx, ry + 0.486, 0.96), (3.44, 0.012, 0.018), mats["metal_brass"], "FURN_Custom", bevel=0.002)
    # Dual reception monitors + chair behind desk
    make_monitor("RecDesk_Mon1", (rx - 0.55, ry + 0.04, 0.78), math.pi + 0.15, mats["screen_finance"], mats, width=0.58, height=0.33)
    make_monitor("RecDesk_Mon2", (rx + 0.18, ry + 0.04, 0.78), math.pi - 0.15, mats["screen_cctv"], mats, width=0.58, height=0.33)
    make_ergonomic_chair("RecDesk_Chair", (rx - 0.15, ry - 0.75, 0.0), 0.18, mats, executive=True)
    add_collider_box("COL_RecDesk", (rx, ry, 0.56), (3.55, 0.98, 1.12))

    # =========================================================================
    # ZONE 2: MAIN OPEN-PLAN BULLPEN (8 FULLY DRESSED MODERN WORKSTATIONS IN 2 PODS!)
    # =========================================================================
    # Pod A (South Bullpen: Y = -6.3) & Pod B (Mid Bullpen: Y = -1.6)
    # Each pod = 4 workstations back-to-back with acoustic fabric & frosted-glass spine dividers!
    pod_specs = [
        ("PodA", -9.3, -6.35),
        ("PodB", -9.3, -1.65),
    ]
    ws_idx = 0
    for pname, px, py in pod_specs:
        # Central acoustic fabric + frosted glass spine partition running East-West between back-to-back desks
        make_box(f"{pname}_DividerBase", (px, py, 0.58), (3.45, 0.055, 1.16), mats["cubicle_fabric"], "FURN_Custom", bevel=0.006)
        make_box(f"{pname}_DividerGlass", (px, py, 1.32), (3.42, 0.018, 0.34), mats["glass_frosted"], "ARCH_Glass", bevel=0.002)
        make_box(f"{pname}_DividerCap", (px, py, 1.16), (3.47, 0.065, 0.032), mats["metal_dark"], "FURN_Custom", bevel=0.004)
        # Cross divider between Left & Right workstations
        make_box(f"{pname}_CrossDiv", (px, py, 0.62), (0.05, 1.62, 1.24), mats["cubicle_fabric"], "FURN_Custom", bevel=0.006)
        add_collider_box(f"COL_{pname}_Div", (px, py, 0.72), (3.50, 1.68, 1.44))

        # 4 desks in this pod (2 facing North +Y, 2 facing South -Y)
        for dx, side_lbl in ((-0.88, "W"), (0.88, "E")):
            # North desk (person sits on North side facing South toward divider -> rot_z = 0)
            sc1 = "screen_code" if ws_idx % 2 == 0 else "screen_finance"
            make_workstation(f"WS_{pname}_N_{side_lbl}", (px + dx, py + 0.44, 0.0), 0.0, mats, sc1, dual=(ws_idx % 3 != 0), chair_angle_offset=0.14 if ws_idx % 2 == 0 else -0.18)
            ws_idx += 1
            # South desk (person sits on South side facing North toward divider -> rot_z = pi)
            sc2 = "screen_finance" if ws_idx % 2 == 0 else "screen_code"
            make_workstation(f"WS_{pname}_S_{side_lbl}", (px + dx, py - 0.44, 0.0), math.pi, mats, sc2, dual=(ws_idx % 2 == 0), chair_angle_offset=-0.12 if ws_idx % 2 == 0 else 0.22)
            ws_idx += 1

    # =========================================================================
    # ZONE 3: GLASS-WALLED EXECUTIVE CONFERENCE ROOM (NORTH-WEST)
    # =========================================================================
    # 3a. 4.8m Beveled Smoked-Walnut Boat Conference Table with Brushed-Steel Cable Hub
    ctx, cty = -8.4, 5.75
    make_box("ConfTable_Top", (ctx, cty, 0.745), (4.60, 1.68, 0.058), mats["wood_walnut"], "FURN_Custom", bevel=0.018, segments=3)
    make_box("ConfTable_BevelApron", (ctx, cty, 0.695), (4.35, 1.44, 0.05), mats["metal_dark"], "FURN_Custom", bevel=0.008)
    # Sculpted twin architectural steel/walnut pedestal bases
    for sx in (-1.45, 1.45):
        make_box(f"ConfTable_Ped_{sx}", (ctx + sx, cty, 0.35), (0.28, 0.92, 0.70), mats["metal_dark"], "FURN_Custom", bevel=0.015)
        make_box(f"ConfTable_PedTrim_{sx}", (ctx + sx, cty, 0.025), (0.42, 1.10, 0.045), mats["metal_brass"], "FURN_Custom", bevel=0.006)
    # Center recessed aluminum power & HDMI cable grommet box + sleek conference speakerphone puck!
    make_box("ConfTable_PowerHub", (ctx, cty, 0.778), (1.10, 0.22, 0.014), mats["metal_steel"], "FURN_Custom", bevel=0.003)
    make_cylinder("ConfTable_SpeakerPhone", (ctx, cty, 0.798), 0.14, 0.032, mats["plastic_matte_black"], "FURN_Custom", verts=24)
    make_cylinder("ConfTable_SpeakerLED", (ctx, cty, 0.816), 0.035, 0.006, mats["led_cyan"], "PROPS_Lighting", verts=16)
    add_collider_box("COL_ConfTable", (ctx, cty, 0.40), (4.65, 1.72, 0.80))

    # 8 Executive Leather Chairs naturally seated around the Conference Table!
    for i, ox in enumerate((-1.55, -0.52, 0.52, 1.55)):
        make_ergonomic_chair(f"ConfChair_N_{i}", (ctx + ox, cty + 1.18, 0.0), math.pi + (0.08 if i % 2 == 0 else -0.10), mats, executive=True)
        make_ergonomic_chair(f"ConfChair_S_{i}", (ctx + ox, cty - 1.18, 0.0), (-0.09 if i % 2 == 0 else 0.11), mats, executive=True)

    # 3b. Suspended Architectural Brass & Linear LED Chandelier right over Conference Table!
    make_box("ConfChand_Bar", (ctx, cty, 2.52), (3.80, 0.12, 0.065), mats["metal_brass"], "FURN_Custom", bevel=0.008)
    make_box("ConfChand_LED", (ctx, cty, 2.482), (3.66, 0.085, 0.018), mats["led_warm"], "PROPS_Lighting", bevel=0.002)
    for sx in (-1.45, 1.45):
        make_cylinder(f"ConfChand_Wire_{sx}", (ctx + sx, cty, 2.91), 0.006, 0.78, mats["metal_steel"], "FURN_Custom", verts=8)

    # 3c. Wall-Mounted 85-inch 4K Boardroom Presentation Display on East Conference TV Wall (X = -3.62, Y = 6.9)
    make_box("ConfTV_Frame", (-3.62, 6.85, 1.62), (0.055, 2.18, 1.24), mats["plastic_matte_black"], "FURN_Custom", bevel=0.008)
    make_box("ConfTV_Screen", (-3.652, 6.85, 1.62), (0.010, 2.11, 1.17), mats["screen_conference"], "PROPS_Lighting", bevel=0.0, planar_uv='X')
    # Soundbar right below the 85" screen
    make_box("ConfTV_Soundbar", (-3.64, 6.85, 0.90), (0.09, 1.35, 0.085), mats["metal_dark"], "FURN_Custom", bevel=0.010)
    # Sleek modern Space-Grey Ultrabooks on the Conference Table!
    make_ultrabook("Conf_Ultrabook1", (-9.45, 6.18, 0.775), math.radians(168), mats["screen_finance"], mats)
    make_ultrabook("Conf_Ultrabook2", (-7.15, 5.32, 0.775), math.radians(-14), mats["screen_code"], mats)

    # =========================================================================
    # ZONE 4: CEO CORNER EXECUTIVE SUITE (NORTH-EAST: X = +3.5..+13.0, Y = +2.5..+9.0)
    # =========================================================================
    # 4a. Executive L-Shaped Smoked-Walnut & Leather CEO Desk (X = +9.6, Y = +6.5)
    bx, by = 9.6, 6.55
    make_box("CEODesk_MainTop", (bx, by, 0.755), (2.35, 0.95, 0.055), mats["wood_walnut"], "FURN_Custom", bevel=0.012)
    make_box("CEODesk_LeatherPad", (bx - 0.1, by + 0.05, 0.786), (1.05, 0.56, 0.008), mats["leather_dark"], "FURN_Custom", bevel=0.003)
    make_box("CEODesk_FrontModesty", (bx, by - 0.42, 0.37), (2.28, 0.06, 0.74), mats["wood_walnut"], "FURN_Custom", bevel=0.008)
    make_box("CEODesk_BrassTrim", (bx, by - 0.455, 0.58), (2.15, 0.015, 0.025), mats["metal_brass"], "FURN_Custom", bevel=0.002)
    make_box("CEODesk_SideReturn", (bx + 1.12, by + 0.72, 0.37), (0.72, 1.45, 0.74), mats["wood_walnut"], "FURN_Custom", bevel=0.010)
    make_box("CEODesk_SideLegL", (bx - 1.12, by, 0.37), (0.10, 0.88, 0.74), mats["metal_dark"], "FURN_Custom", bevel=0.006)
    # Curved ultrawide executive monitor + sleek ultrabook on return + boss leather chair
    make_monitor("CEODesk_Mon", (bx - 0.25, by - 0.20, 0.785), 0.12, mats["screen_finance"], mats, width=0.84, height=0.36)
    make_ultrabook("CEODesk_Ultrabook", (bx + 1.05, by + 0.65, 0.745), math.radians(-105), mats["screen_code"], mats)
    make_ergonomic_chair("CEODesk_BossChair", (bx - 0.15, by + 0.78, 0.0), math.pi - 0.22, mats, executive=True)
    add_collider_box("COL_CEODesk", (bx + 0.15, by + 0.25, 0.40), (2.60, 1.95, 0.80))

    # 4b. Built-in Floor-to-Ceiling Backlit Walnut Bookcase along East CEO Wall (X = +12.66, Y = 3.2..8.3)
    make_box("CEOBook_Back", (12.82, 5.75, 1.60), (0.05, 4.80, 3.16), mats["wall_slate"], "FURN_Custom", bevel=0.004)
    for sy in (3.38, 4.56, 5.75, 6.94, 8.12):
        make_box(f"CEOBook_Vert_{sy:.1f}", (12.64, sy, 1.60), (0.38, 0.045, 3.16), mats["wood_walnut"], "FURN_Custom", bevel=0.005)
    for sz in (0.12, 0.65, 1.18, 1.72, 2.26, 2.80, 3.16):
        make_box(f"CEOBook_Shelf_{sz:.1f}", (12.64, 5.75, sz), (0.38, 4.78, 0.038), mats["wood_walnut"], "FURN_Custom", bevel=0.004)
        if 0.5 < sz < 2.9:
            make_box(f"CEOBook_LED_{sz:.1f}", (12.76, 5.75, sz - 0.025), (0.015, 4.66, 0.012), mats["led_gold_accent"], "PROPS_Lighting", bevel=0.0)
    # Executive brass awards & ceramic vases dressing the backlit bookcase alcoves
    for idx, (ay, az) in enumerate([(4.0, 1.20), (5.15, 1.74), (7.52, 1.20), (7.52, 2.28), (4.0, 2.28)]):
        make_cylinder(f"CEO_AwardBase_{idx}", (12.62, ay, az + 0.035), 0.065, 0.05, mats["metal_dark"], "FURN_Custom", verts=16)
        make_cylinder(f"CEO_AwardTop_{idx}",  (12.62, ay, az + 0.16),  0.042, 0.21, mats["metal_brass"], "FURN_Custom", verts=20)
    add_collider_box("COL_CEOBookcase", (12.64, 5.75, 1.60), (0.44, 4.85, 3.20))

    # =========================================================================
    # ZONE 5: MODERN BREAK ROOM / PANTRY & CAFÉ (EAST: X = +4.5..+13.0, Y = -3.0..+2.5)
    # =========================================================================
    # 5a. Modern Handle-less Kitchenette Cabinetry along East Wall (X = +12.50, Y = -2.2..+1.8)
    make_box("Kitchen_BaseCab", (12.52, -0.35, 0.44), (0.72, 3.60, 0.88), mats["metal_dark"], "FURN_Custom", bevel=0.008)
    make_box("Kitchen_Counter", (12.50, -0.35, 0.90), (0.78, 3.64, 0.045), mats["marble_light"], "FURN_Custom", bevel=0.008)
    make_box("Kitchen_Backsplash", (12.85, -0.35, 1.24), (0.03, 3.64, 0.66), mats["marble_light"], "FURN_Custom", bevel=0.003)
    make_box("Kitchen_UpperCab", (12.64, -0.35, 2.08), (0.44, 3.60, 0.88), mats["wood_walnut"], "FURN_Custom", bevel=0.008)
    # Warm under-cabinet LED strip!
    make_box("Kitchen_UnderLED", (12.56, -0.35, 1.63), (0.03, 3.50, 0.016), mats["led_warm"], "PROPS_Lighting", bevel=0.0)
    # Recessed Stainless Sink + Curved Gooseneck Faucet
    make_box("Kitchen_SinkRim", (12.46, -0.10, 0.928), (0.48, 0.66, 0.015), mats["metal_steel"], "FURN_Custom", bevel=0.004)
    make_box("Kitchen_SinkBasin", (12.46, -0.10, 0.920), (0.40, 0.56, 0.016), mats["metal_dark"], "FURN_Custom", bevel=0.002)
    make_cylinder("Kitchen_FaucetBase", (12.74, -0.10, 1.08), 0.018, 0.32, mats["metal_chrome"], "FURN_Custom", verts=16)
    make_box("Kitchen_FaucetSpout", (12.60, -0.10, 1.24), (0.28, 0.025, 0.025), mats["metal_chrome"], "FURN_Custom", bevel=0.008)
    # Modern Chrome Espresso Machine & Microwave on Counter
    make_box("Kitchen_Espresso", (12.52, -1.35, 1.12), (0.34, 0.32, 0.38), mats["metal_steel"], "FURN_Custom", bevel=0.010)
    make_box("Kitchen_EspressoLED", (12.345, -1.35, 1.24), (0.01, 0.14, 0.035), mats["led_cyan"], "PROPS_Lighting", bevel=0.0)
    make_box("Kitchen_Microwave", (12.54, 0.88, 1.08), (0.38, 0.54, 0.32), mats["metal_dark"], "FURN_Custom", bevel=0.008)
    make_box("Kitchen_MicroGlass", (12.345, 0.84, 1.08), (0.012, 0.34, 0.21), mats["glass_exterior"], "FURN_Custom", bevel=0.002)
    # Brushed Stainless Double-Door Refrigerator (X = +12.45, Y = +1.92)
    make_box("Kitchen_Fridge", (12.42, 1.94, 1.02), (0.84, 0.92, 2.04), mats["metal_steel"], "FURN_Custom", bevel=0.014)
    make_box("Kitchen_FridgeSeam", (11.995, 1.94, 1.02), (0.012, 0.015, 2.00), mats["metal_dark"], "FURN_Custom", bevel=0.0)
    for hy in (1.84, 2.04):
        make_cylinder(f"Kitchen_FridgeHdl_{hy:.2f}", (11.96, hy, 1.25), 0.014, 0.68, mats["metal_chrome"], "FURN_Custom", verts=12)
    add_collider_box("COL_KitchenLine", (12.46, 0.25, 1.05), (0.90, 4.90, 2.10))

    # 5b. Tall Water Cooler with Translucent Blue Water Jug (X = +11.6, Y = -2.6)
    make_box("WaterCooler_Body", (11.45, -2.55, 0.50), (0.36, 0.36, 1.00), mats["plastic_white"], "FURN_Custom", bevel=0.012)
    make_box("WaterCooler_Niche", (11.45, -2.365, 0.72), (0.24, 0.04, 0.22), mats["metal_dark"], "FURN_Custom", bevel=0.004)
    make_cylinder("WaterCooler_Jug", (11.45, -2.55, 1.24), 0.145, 0.44, mats["water_jug"], "ARCH_Glass", verts=24)

    # 5c. Illuminated Glass-Front Snack & Drink Vending Machine (against South Break Wall, X = +9.6, Y = -2.45)
    make_box("Vending_Body", (9.65, -2.46, 1.02), (1.12, 0.82, 2.04), mats["metal_dark"], "FURN_Custom", bevel=0.016)
    make_box("Vending_Display", (9.50, -2.04, 1.15), (0.76, 0.015, 1.48), mats["vending_front"], "PROPS_Lighting", bevel=0.0, planar_uv='Y')
    make_box("Vending_Keypad", (10.05, -2.04, 1.20), (0.18, 0.025, 0.34), mats["metal_steel"], "FURN_Custom", bevel=0.004)
    make_box("Vending_Dispense", (9.50, -2.04, 0.26), (0.72, 0.03, 0.22), mats["plastic_matte_black"], "FURN_Custom", bevel=0.004)
    add_collider_box("COL_Vending", (9.65, -2.46, 1.02), (1.18, 0.88, 2.06))

    # 5d. Two Modern Round Bistro Café Tables (Break Room center)
    for idx, (tx, ty) in enumerate(((7.2, 0.65), (9.6, 0.65))):
        make_cylinder(f"CafeTable_Top_{idx}", (tx, ty, 0.75), 0.56, 0.038, mats["marble_light"], "FURN_Custom", verts=32)
        make_cylinder(f"CafeTable_Post_{idx}", (tx, ty, 0.37), 0.042, 0.72, mats["metal_dark"], "FURN_Custom", verts=16)
        make_cylinder(f"CafeTable_Base_{idx}", (tx, ty, 0.018), 0.30, 0.032, mats["metal_dark"], "FURN_Custom", verts=24)
        add_collider_box(f"COL_CafeTable_{idx}", (tx, ty, 0.40), (1.12, 1.12, 0.80))

    # =========================================================================
    # ZONE 6: SERVER ROOM & SECURITY CONTROL HUB (SOUTH-EAST: X = +4.5..+13.0, Y = -9.0..-3.0)
    # =========================================================================
    # 6a. 6 Full-Height 42U Glowing Server Racks in 2 Clean Hot/Cold Aisles!
    rack_coords = [
        ( 8.6, -4.4), ( 8.6, -5.8), ( 8.6, -7.2),
        (11.3, -4.4), (11.3, -5.8), (11.3, -7.2),
    ]
    for idx, (rx_s, ry_s) in enumerate(rack_coords):
        make_box(f"ServerRack_Body_{idx}", (rx_s, ry_s, 1.14), (0.92, 0.96, 2.28), mats["metal_dark"], "FURN_Custom", bevel=0.012)
        # Glowing 42U blade server front panel facing West (-X) AND rear perforated panel (+X)
        make_box(f"ServerRack_Front_{idx}", (rx_s - 0.466, ry_s, 1.14), (0.012, 0.84, 2.12), mats["server_front"], "PROPS_Lighting", bevel=0.0, planar_uv='X')
        make_box(f"ServerRack_Back_{idx}",  (rx_s + 0.466, ry_s, 1.14), (0.012, 0.84, 2.12), mats["server_front"], "PROPS_Lighting", bevel=0.0, planar_uv='X')
        # Vertical cyan LED status strip on top bezel
        make_box(f"ServerRack_TopLED_{idx}", (rx_s - 0.465, ry_s, 2.24), (0.018, 0.78, 0.018), mats["led_cyan"], "PROPS_Lighting", bevel=0.0)
        add_collider_box(f"COL_ServerRack_{idx}", (rx_s, ry_s, 1.14), (0.98, 1.02, 2.28))

    # Overhead Steel Cable Ladder Trays linking both Server Rack rows!
    for tx_c in (8.6, 11.3):
        make_box(f"CableTray_Main_{tx_c}", (tx_c, -5.8, 2.55), (0.48, 4.40, 0.06), mats["metal_dark"], "ARCH_Ceiling", bevel=0.004)
    make_box("CableTray_Cross", (9.95, -5.8, 2.55), (2.75, 0.44, 0.06), mats["metal_dark"], "ARCH_Ceiling", bevel=0.004)

    # 6b. Security Control Desk with 4 Angled CCTV Monitors (X = +6.15, Y = -8.1)
    make_box("SecDesk_Top", (6.20, -8.20, 0.74), (2.10, 0.82, 0.042), mats["metal_dark"], "FURN_Custom", bevel=0.008)
    for sx in (5.25, 7.15):
        make_box(f"SecDesk_Leg_{sx}", (sx, -8.20, 0.36), (0.06, 0.74, 0.72), mats["metal_steel"], "FURN_Custom", bevel=0.004)
    # 4 CCTV monitors curving toward the Security Guard!
    make_monitor("CCTV_Mon_1", (5.45, -8.36, 0.76),  0.22, mats["screen_cctv"], mats, width=0.52, height=0.31)
    make_monitor("CCTV_Mon_2", (5.96, -8.42, 0.76),  0.07, mats["screen_cctv"], mats, width=0.52, height=0.31)
    make_monitor("CCTV_Mon_3", (6.47, -8.42, 0.76), -0.07, mats["screen_code"], mats, width=0.52, height=0.31)
    make_monitor("CCTV_Mon_4", (6.98, -8.36, 0.76), -0.22, mats["screen_conference"], mats, width=0.52, height=0.31)
    make_ergonomic_chair("SecDesk_Chair", (6.20, -7.45, 0.0), math.pi + 0.15, mats, executive=False)
    add_collider_box("COL_SecDesk", (6.20, -8.20, 0.40), (2.15, 0.86, 0.80))

    # Keycard Access Scanners with Glowing Green LEDs beside Server Room Security Doors!
    for kname, (kx, ky, kz), krot in [
        ("Keycard_ServerW_Out", (4.38, -7.35, 1.25), math.radians(90)),
        ("Keycard_ServerN_Out", (4.95, -2.88, 1.25), 0.0),
    ]:
        make_box(f"{kname}_Pad", (kx, ky, kz), (0.09, 0.032, 0.15), mats["plastic_matte_black"], "FURN_Custom", bevel=0.004, rot_z=krot)
        make_box(f"{kname}_LED", (kx, ky, kz + 0.05), (0.055, 0.038, 0.015), mats["led_green"], "PROPS_Lighting", bevel=0.0, rot_z=krot)

    # =========================================================================
    # ZONE 7: ARCHIVE & PRINT ALCOVE (NORTH-CENTER) + WALL ART & WHITEBOARDS
    # =========================================================================
    # 7a. Heavy-Duty Corporate Multifunction Copier/Printer (Archive Center X = 0.0, Y = 5.65)
    make_box("Copier_Base", (0.0, 5.65, 0.42), (0.82, 0.74, 0.84), mats["plastic_white"], "FURN_Custom", bevel=0.012)
    make_box("Copier_TopUnit", (0.0, 5.65, 0.96), (0.84, 0.76, 0.16), mats["metal_dark"], "FURN_Custom", bevel=0.008)
    make_box("Copier_Screen", (0.28, 6.04, 0.98), (0.18, 0.02, 0.11), mats["screen_finance"], "PROPS_Lighting", bevel=0.0, planar_uv='Y')
    make_box("Copier_PaperTray", (-0.50, 5.65, 0.82), (0.24, 0.40, 0.04), mats["plastic_white"], "FURN_Custom", bevel=0.004)
    add_collider_box("COL_Copier", (0.0, 5.65, 0.54), (1.05, 0.82, 1.08))

    # Stacked Banker Archive Boxes in Archive Alcove (neat hiding cover!)
    box_stacks = [(-2.6, 8.15), (-2.05, 8.15), (-2.3, 8.15), (2.2, 8.15), (2.75, 8.15)]
    for i, (abx, aby) in enumerate(box_stacks):
        levels = 2 if i % 2 == 0 else 3
        for lv in range(levels):
            make_box(f"ArchBox_{i}_{lv}", (abx, aby, 0.16 + lv * 0.33), (0.44, 0.36, 0.31), mats["cardboard"], "FURN_Custom", bevel=0.006, rot_z=0.08 * (lv - 1))
            make_box(f"ArchBoxLid_{i}_{lv}", (abx, aby, 0.31 + lv * 0.33), (0.46, 0.38, 0.04), mats["plastic_white"], "FURN_Custom", bevel=0.003, rot_z=0.08 * (lv - 1))

    # 7b. Glass Whiteboard in Bullpen South Wall & Archive Wall
    make_box("Whiteboard_Bullpen_Fr", (-8.8, -8.84, 1.62), (2.30, 0.04, 1.18), mats["metal_steel"], "FURN_Custom", bevel=0.006)
    make_box("Whiteboard_Bullpen_Face", (-8.8, -8.815, 1.62), (2.22, 0.01, 1.10), mats["whiteboard"], "FURN_Custom", bevel=0.0, planar_uv='Y')
    make_box("Whiteboard_Tray", (-8.8, -8.78, 1.02), (1.40, 0.06, 0.025), mats["metal_steel"], "FURN_Custom", bevel=0.002)

    # 7c. Framed Modern Luxury Gallery Artwork (Reception, Atrium, CEO Suite, Break Room)
    art_placements = [
        ("Art_Reception_W", (-4.38, -7.25, 1.68), (0.04, 1.48, 1.04), mats["art_1"], 'X', -1),
        ("Art_CEO_W",       ( 3.63,  7.10, 1.68), (0.04, 1.56, 1.08), mats["art_2"], 'X',  1),
        ("Art_Atrium_Arch", ( 0.00,  4.88, 1.68), (1.68, 0.04, 1.12), mats["art_3"], 'Y', -1),
        ("Art_Break_S",     ( 7.60, -2.88, 1.72), (1.40, 0.04, 0.96), mats["art_1"], 'Y',  1),
        ("Art_Bullpen_S",   (-5.80, -8.84, 1.68), (1.35, 0.04, 0.95), mats["art_3"], 'Y',  1),
    ]
    for aname, (ax, ay, az), (aw, ad, ah), amat, axis, face_dir in art_placements:
        make_box(f"{aname}_Frame", (ax, ay, az), (aw, ad, ah), mats["metal_brass"], "FURN_Custom", bevel=0.006)
        if axis == 'X':
            make_box(f"{aname}_Canvas", (ax + face_dir * 0.024, ay, az), (0.01, ad - 0.10, ah - 0.10), amat, "FURN_Custom", bevel=0.0, planar_uv='X')
        else:
            make_box(f"{aname}_Canvas", (ax, ay + face_dir * 0.024, az), (aw - 0.10, 0.01, ah - 0.10), amat, "FURN_Custom", bevel=0.0, planar_uv='Y')
