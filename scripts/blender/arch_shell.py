import math
import random
import bpy
import bmesh
from helpers import (
    make_box,
    make_cylinder,
    add_collider_box,
    link_obj,
    assign_box_uvs,
)

H = 3.30          # Ceiling height (3.3m realistic corporate skyscraper)
WALL_T = 0.16     # Interior partition thickness
DOOR_H = 2.25     # Standard architectural door height

def build_wall_with_openings(name, p0, p1, openings, mat_wall, mat_base, mat_frame, mat_door, mat_handle,
                             col="ARCH_Shell", add_doors=True, door_side=1, thickness=WALL_T, height=H):
    """
    Build a realistic wall from p0=(x0,y0) to p1=(x1,y1) with openings=[(t0, t1, open_h, has_door, door_open_angle), ...]
    where t0, t1 are distances in meters along the wall from p0.
    Includes dark aluminum baseboards, recessed top trim, chamfered door frames, and open wooden/metal door leaves!
    """
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    length = math.hypot(dx, dy)
    if length < 1e-4:
        return
    angle = math.atan2(dy, dx)
    ux, uy = dx / length, dy / length

    def pt(dist, offset_perp=0.0):
        nx, ny = -uy, ux
        return (p0[0] + ux * dist + nx * offset_perp, p0[1] + uy * dist + ny * offset_perp)

    openings_sorted = sorted(openings, key=lambda o: o[0])
    cursor = 0.0
    seg_idx = 0

    for (t0, t1, open_h, has_door, door_ang) in openings_sorted:
        if t0 > cursor + 0.02:
            seg_len = t0 - cursor
            mid = (cursor + t0) * 0.5
            mx, my = pt(mid)
            make_box(f"{name}_Seg{seg_idx}", (mx, my, height * 0.5), (seg_len, thickness, height), mat_wall, col, bevel=0.004, rot_z=angle)
            # Baseboards both sides
            for s in (-1, 1):
                bx, by = pt(mid, s * (thickness * 0.5 + 0.008))
                make_box(f"{name}_Base{seg_idx}_{s}", (bx, by, 0.055), (seg_len, 0.016, 0.11), mat_base, col, bevel=0.002, rot_z=angle)
                # Top shadow trim
                make_box(f"{name}_Trim{seg_idx}_{s}", (bx, by, height - 0.03), (seg_len, 0.014, 0.06), mat_base, col, bevel=0.002, rot_z=angle)
            add_collider_box(f"COL_{name}_Seg{seg_idx}", (mx, my, height * 0.5), (seg_len, thickness + 0.04, height), rot_z=angle)
            seg_idx += 1

        # Header above opening
        open_w = t1 - t0
        header_h = height - open_h
        omid = (t0 + t1) * 0.5
        ox, oy = pt(omid)
        if header_h > 0.05:
            make_box(f"{name}_Hdr{seg_idx}", (ox, oy, open_h + header_h * 0.5), (open_w, thickness, header_h), mat_wall, col, bevel=0.004, rot_z=angle)
            for s in (-1, 1):
                bx, by = pt(omid, s * (thickness * 0.5 + 0.008))
                make_box(f"{name}_HTrim{seg_idx}_{s}", (bx, by, height - 0.03), (open_w, 0.014, 0.06), mat_base, col, bevel=0.002, rot_z=angle)

        # Architectural Door Frame (jambs + lintel)
        fw = 0.055
        ft = thickness + 0.035
        for side_t, lbl in ((t0 + fw * 0.5, "L"), (t1 - fw * 0.5, "R")):
            jx, jy = pt(side_t)
            make_box(f"{name}_Frame{seg_idx}_{lbl}", (jx, jy, open_h * 0.5), (fw, ft, open_h), mat_frame, "ARCH_Doors", bevel=0.004, rot_z=angle)
        make_box(f"{name}_Frame{seg_idx}_Top", (ox, oy, open_h - fw * 0.5), (open_w, ft, fw), mat_frame, "ARCH_Doors", bevel=0.004, rot_z=angle)

        # Realistic propped-open architectural door leaf with lever handle
        if add_doors and has_door:
            door_leaf_w = min(open_w - 0.14, 0.96)
            door_leaf_h = open_h - 0.06
            hinge_x, hinge_y = pt(t0 + 0.06)
            total_rot = angle + math.radians(door_ang * door_side)
            # Center of door leaf relative to hinge
            cx = hinge_x + math.cos(total_rot) * (door_leaf_w * 0.5)
            cy = hinge_y + math.sin(total_rot) * (door_leaf_w * 0.5)
            make_box(f"{name}_DoorLeaf{seg_idx}", (cx, cy, door_leaf_h * 0.5 + 0.01), (door_leaf_w, 0.045, door_leaf_h), mat_door, "ARCH_Doors", bevel=0.004, rot_z=total_rot)
            # Decorative vertical metal vision strip / kickplate
            make_box(f"{name}_DoorKick{seg_idx}", (cx, cy, 0.12), (door_leaf_w - 0.04, 0.050, 0.20), mat_handle, "ARCH_Doors", bevel=0.002, rot_z=total_rot)
            # Brushed stainless lever handle on both sides of leaf
            hx = hinge_x + math.cos(total_rot) * (door_leaf_w - 0.10)
            hy = hinge_y + math.sin(total_rot) * (door_leaf_w - 0.10)
            nx_d, ny_d = -math.sin(total_rot), math.cos(total_rot)
            for hs in (-1, 1):
                make_box(f"{name}_HandleBase{seg_idx}_{hs}", (hx + nx_d * hs * 0.032, hy + ny_d * hs * 0.032, 1.02), (0.045, 0.02, 0.12), mat_handle, "ARCH_Doors", bevel=0.003, rot_z=total_rot)
                lx = hx - math.cos(total_rot) * 0.055 + nx_d * hs * 0.058
                ly = hy - math.sin(total_rot) * 0.055 + ny_d * hs * 0.058
                make_box(f"{name}_HandleLever{seg_idx}_{hs}", (lx, ly, 1.02), (0.13, 0.018, 0.022), mat_handle, "ARCH_Doors", bevel=0.004, rot_z=total_rot)
        cursor = t1

    if cursor < length - 0.02:
        seg_len = length - cursor
        mid = (cursor + length) * 0.5
        mx, my = pt(mid)
        make_box(f"{name}_SegEnd", (mx, my, height * 0.5), (seg_len, thickness, height), mat_wall, col, bevel=0.004, rot_z=angle)
        for s in (-1, 1):
            bx, by = pt(mid, s * (thickness * 0.5 + 0.008))
            make_box(f"{name}_BaseEnd_{s}", (bx, by, 0.055), (seg_len, 0.016, 0.11), mat_base, col, bevel=0.002, rot_z=angle)
            make_box(f"{name}_TrimEnd_{s}", (bx, by, height - 0.03), (seg_len, 0.014, 0.06), mat_base, col, bevel=0.002, rot_z=angle)
        add_collider_box(f"COL_{name}_SegEnd", (mx, my, height * 0.5), (seg_len, thickness + 0.04, height), rot_z=angle)

def build_glass_partition(name, p0, p1, openings, mat_frame, mat_glass, mat_frosted, mat_handle, col="ARCH_Glass", height=H):
    """Floor-to-ceiling architectural tempered glass office wall with matte-black aluminum mullions & frosted privacy stripe!"""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    length = math.hypot(dx, dy)
    angle = math.atan2(dy, dx)
    ux, uy = dx / length, dy / length

    def pt(dist):
        return (p0[0] + ux * dist, p0[1] + uy * dist)

    # Top header rail across full span
    mx, my = pt(length * 0.5)
    make_box(f"{name}_TopRail", (mx, my, height - 0.04), (length, 0.08, 0.08), mat_frame, col, bevel=0.003, rot_z=angle)

    openings_sorted = sorted(openings, key=lambda o: o[0])
    cursor = 0.0
    idx = 0
    for (t0, t1, open_h) in openings_sorted:
        if t0 > cursor + 0.05:
            _build_glass_span(f"{name}_Span{idx}", pt, cursor, t0, angle, height, mat_frame, mat_glass, mat_frosted, col)
            idx += 1
        # Doorway framing & transom glass above door
        omid = (t0 + t1) * 0.5
        ow = t1 - t0
        ox, oy = pt(omid)
        for st, lb in ((t0 + 0.03, "L"), (t1 - 0.03, "R")):
            jx, jy = pt(st)
            make_box(f"{name}_DoorPost{idx}_{lb}", (jx, jy, height * 0.5), (0.06, 0.08, height), mat_frame, col, bevel=0.003, rot_z=angle)
        make_box(f"{name}_TransomBar{idx}", (ox, oy, open_h), (ow, 0.08, 0.06), mat_frame, col, bevel=0.003, rot_z=angle)
        th = height - open_h - 0.07
        if th > 0.1:
            make_box(f"{name}_TransomGlass{idx}", (ox, oy, open_h + 0.03 + th * 0.5), (ow - 0.06, 0.018, th), mat_glass, col, bevel=0.0, rot_z=angle)
        # Propped-open frameless glass door leaf with tall brushed-steel pull bar!
        leaf_w = min(ow * 0.52, 0.92)
        hinge_x, hinge_y = pt(t0 + 0.06)
        rot_open = angle + math.radians(95)
        lx = hinge_x + math.cos(rot_open) * (leaf_w * 0.5)
        ly = hinge_y + math.sin(rot_open) * (leaf_w * 0.5)
        make_box(f"{name}_GlassDoor{idx}", (lx, ly, open_h * 0.5 - 0.02), (leaf_w, 0.016, open_h - 0.06), mat_glass, "ARCH_Doors", bevel=0.002, rot_z=rot_open)
        make_box(f"{name}_GlassDoorFrost{idx}", (lx, ly, 1.25), (leaf_w - 0.01, 0.019, 0.42), mat_frosted, "ARCH_Doors", bevel=0.0, rot_z=rot_open)
        # Tall vertical steel pull handle
        px = hinge_x + math.cos(rot_open) * (leaf_w - 0.10)
        py = hinge_y + math.sin(rot_open) * (leaf_w - 0.10)
        nx, ny = -math.sin(rot_open), math.cos(rot_open)
        for s in (-1, 1):
            make_cylinder(f"{name}_PullBar{idx}_{s}", (px + nx * s * 0.045, py + ny * s * 0.045, 1.15), 0.013, 0.65, mat_handle, "ARCH_Doors", verts=12)
        cursor = t1

    if cursor < length - 0.05:
        _build_glass_span(f"{name}_SpanEnd", pt, cursor, length, angle, height, mat_frame, mat_glass, mat_frosted, col)

def _build_glass_span(prefix, pt_fn, t0, t1, angle, height, mat_frame, mat_glass, mat_frosted, col):
    span = t1 - t0
    mid = (t0 + t1) * 0.5
    mx, my = pt_fn(mid)
    # Floor track + top transom + solid glass collider
    make_box(f"{prefix}_FloorRail", (mx, my, 0.035), (span, 0.08, 0.07), mat_frame, col, bevel=0.003, rot_z=angle)
    make_box(f"{prefix}_MidRail", (mx, my, 2.25), (span, 0.06, 0.045), mat_frame, col, bevel=0.002, rot_z=angle)
    # Main clear glass sheet
    make_box(f"{prefix}_Glass", (mx, my, height * 0.5), (span - 0.04, 0.018, height - 0.12), mat_glass, col, bevel=0.0, rot_z=angle)
    # Frosted corporate privacy band (height 0.95m to 1.50m)
    make_box(f"{prefix}_Frost", (mx, my, 1.22), (span - 0.05, 0.021, 0.52), mat_frosted, col, bevel=0.0, rot_z=angle)
    # Vertical mullions every ~1.4m
    n_panels = max(1, int(round(span / 1.45)))
    for i in range(n_panels + 1):
        mt = t0 + (span * i / n_panels)
        px, py = pt_fn(mt)
        make_box(f"{prefix}_Mullion{i}", (px, py, height * 0.5), (0.048, 0.076, height), mat_frame, col, bevel=0.003, rot_z=angle)
    add_collider_box(f"COL_{prefix}", (mx, my, height * 0.5), (span, 0.10, height), rot_z=angle)

def build_curtain_wall(name, p0, p1, mat_frame, mat_glass, mat_sill, mat_blind, col="ARCH_Glass", height=H):
    """Panoramic floor-to-ceiling skyscraper exterior glass facade with dark aluminum mullions, HVAC sill & venetian blinds."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    length = math.hypot(dx, dy)
    angle = math.atan2(dy, dx)
    ux, uy = dx / length, dy / length
    nx, ny = -uy, ux

    def pt(dist, perp=0.0):
        return (p0[0] + ux * dist + nx * perp, p0[1] + uy * dist + ny * perp)

    mx, my = pt(length * 0.5)
    # Low perimeter aluminum HVAC convector sill (0.34m high)
    sx, sy = pt(length * 0.5, -0.10)
    make_box(f"{name}_Sill", (sx, sy, 0.17), (length, 0.24, 0.34), mat_sill, "ARCH_Shell", bevel=0.006, rot_z=angle)
    # Top header beam
    make_box(f"{name}_Header", (mx, my, height - 0.08), (length, 0.18, 0.16), mat_frame, col, bevel=0.004, rot_z=angle)
    # Mid horizontal transom
    make_box(f"{name}_Transom", (mx, my, 2.48), (length, 0.12, 0.06), mat_frame, col, bevel=0.003, rot_z=angle)
    # Exterior glass pane
    make_box(f"{name}_Glass", (mx, my, 0.34 + (height - 0.42) * 0.5), (length, 0.025, height - 0.42), mat_glass, col, bevel=0.0, rot_z=angle)
    # Heavy architectural vertical mullions every 2.0m
    n_bays = max(2, int(round(length / 2.0)))
    for i in range(n_bays + 1):
        mt = length * i / n_bays
        px, py = pt(mt)
        make_box(f"{name}_Mullion{i}", (px, py, height * 0.5), (0.09, 0.16, height), mat_frame, col, bevel=0.004, rot_z=angle)
    # Venetian blinds partially lowered at top of windows (architectural realism!)
    for i in range(n_bays):
        bay_len = (length / n_bays) - 0.14
        bm_x, bm_y = pt((i + 0.5) * (length / n_bays), -0.07)
        # Headrail box
        make_box(f"{name}_BlindBox{i}", (bm_x, bm_y, height - 0.18), (bay_len, 0.045, 0.045), mat_frame, col, bevel=0.002, rot_z=angle)
        # 7 slender horizontal slats hanging down to Z=2.65m
        for sl in range(7):
            sz = height - 0.24 - sl * 0.065
            make_box(f"{name}_Slat{i}_{sl}", (bm_x, bm_y, sz), (bay_len - 0.02, 0.028, 0.008), mat_blind, col, bevel=0.0, rot_z=angle)
    # Solid exterior collider
    add_collider_box(f"COL_{name}", (mx, my, height * 0.5), (length, 0.24, height), rot_z=angle)

def build_architecture(mats):
    # =========================================================
    # 1. MULTI-ZONE REALISTIC PBR FLOORS (flush at Z = 0.0)
    # =========================================================
    floor_zones = [
        ("Floor_Reception",    ( 0.00, -5.50, -0.05), ( 9.0,  7.0, 0.10), mats["floor_marble_dark"]),
        ("Floor_AtriumSpine",  ( 0.00,  0.25, -0.05), ( 9.0,  4.5, 0.10), mats["floor_terrazzo"]),
        ("Floor_Bullpen",      (-8.75, -3.25, -0.05), ( 8.5, 11.5, 0.10), mats["floor_carpet"]),
        ("Floor_Conference",   (-8.25,  5.75, -0.05), ( 9.5,  6.5, 0.10), mats["floor_laminate"]),
        ("Floor_ArchiveNorth", ( 0.00,  5.75, -0.05), ( 7.0,  6.5, 0.10), mats["floor_carpet"]),
        ("Floor_CEOSuite",     ( 8.25,  5.75, -0.05), ( 9.5,  6.5, 0.10), mats["floor_herringbone"]),
        ("Floor_BreakRoom",    ( 8.75, -0.25, -0.05), ( 8.5,  5.5, 0.10), mats["floor_slate"]),
        ("Floor_ServerRoom",   ( 8.75, -6.00, -0.05), ( 8.5,  6.0, 0.10), mats["floor_server"]),
    ]
    for name, c, s, mat in floor_zones:
        make_box(name, c, s, mat, "ARCH_Shell", bevel=0.0, uv_scale=0.5)

    # Single unified smooth floor collider slab (ZERO seams for Rapier!)
    add_collider_box("COL_FloorSlab", (0.0, 0.0, -0.10), (26.4, 18.4, 0.20))
    add_collider_box("COL_CeilingSlab", (0.0, 0.0, H + 0.15), (26.4, 18.4, 0.30))

    # Brushed brass floor transition threshold strips between zones (architectural polish!)
    strips = [
        (( 0.0, -2.0, 0.003), ( 9.0, 0.05, 0.006)),
        ((-4.5, -3.25, 0.003), (0.05, 11.5, 0.006)),
        (( 4.5, -3.25, 0.003), (0.05, 11.5, 0.006)),
        (( 0.0,  2.5, 0.003), (26.0, 0.05, 0.006)),
        (( 8.75, -3.0, 0.003), (8.5, 0.05, 0.006)),
        ((-3.5,  5.75, 0.003), (0.05, 6.5, 0.006)),
        (( 3.5,  5.75, 0.003), (0.05, 6.5, 0.006)),
    ]
    for idx, (c, s) in enumerate(strips):
        make_box(f"FloorStrip_{idx}", c, s, mats["metal_brass"], "ARCH_Shell", bevel=0.001)

    # =========================================================
    # 2. EXTERIOR PERIMETER WALLS & PANORAMIC SKYSCRAPER GLASS
    # =========================================================
    # North Facade (Y = +9.0, full 26m panoramic night skyline view!)
    build_curtain_wall("Curtain_North", (-13.0, 9.0), (13.0, 9.0), mats["metal_dark"], mats["glass_exterior"], mats["metal_dark"], mats["metal_steel"])
    # West Facade (X = -13.0, full 18m panoramic night skyline view!)
    build_curtain_wall("Curtain_West", (-13.0, -9.0), (-13.0, 9.0), mats["metal_dark"], mats["glass_exterior"], mats["metal_dark"], mats["metal_steel"])

    # South Core Wall (Y = -9.0, solid architectural core: Bullpen South, Elevators & Reception Feature Wall, Server South)
    build_wall_with_openings("ExtWall_South_West", (-13.0, -9.0), (-4.5, -9.0), [], mats["wall_plaster"], mats["metal_dark"], mats["metal_dark"], mats["wood_walnut"], mats["metal_steel"], thickness=0.22)
    build_wall_with_openings("ExtWall_South_Lobby", (-4.5, -9.0), (4.5, -9.0), [], mats["wall_slate"], mats["metal_dark"], mats["metal_dark"], mats["wood_walnut"], mats["metal_steel"], thickness=0.22)
    build_wall_with_openings("ExtWall_South_Server", (4.5, -9.0), (13.0, -9.0), [], mats["wall_ribbed_concrete"], mats["metal_dark"], mats["metal_dark"], mats["metal_dark"], mats["metal_steel"], thickness=0.22)

    # East Core Wall (X = +13.0, solid core: Server East, Break Room Kitchen Wall, CEO Bookcase Wall)
    build_wall_with_openings("ExtWall_East_Server", (13.0, -9.0), (13.0, -3.0), [], mats["wall_ribbed_concrete"], mats["metal_dark"], mats["metal_dark"], mats["metal_dark"], mats["metal_steel"], thickness=0.22)
    build_wall_with_openings("ExtWall_East_Break", (13.0, -3.0), (13.0, 2.5), [], mats["wall_plaster"], mats["metal_dark"], mats["metal_dark"], mats["wood_walnut"], mats["metal_steel"], thickness=0.22)
    build_wall_with_openings("ExtWall_East_CEO", (13.0, 2.5), (13.0, 9.0), [], mats["wall_slate"], mats["metal_dark"], mats["metal_dark"], mats["wood_walnut"], mats["metal_steel"], thickness=0.22)

    # =========================================================
    # 3. INTERIOR ROOM PARTITIONS (ALL INTERCONNECTED IN LOOPS!)
    # =========================================================
    # 3a. Reception <-> Bullpen (X = -4.5, Y = -9.0 to -2.0): Wide 2.8m grand archway portal!
    build_wall_with_openings("Wall_Rec_Bullpen", (-4.5, -9.0), (-4.5, -2.0),
                             [(2.4, 5.2, 2.55, False, 0)],
                             mats["wall_slate"], mats["metal_dark"], mats["metal_dark"], mats["wood_walnut"], mats["metal_steel"])

    # 3b. Reception <-> Atrium Spine (Y = -2.0, X = -4.5 to +4.5): Glass wall with massive 3.4m open central lobby portal!
    build_glass_partition("Glass_Rec_Atrium", (-4.5, -2.0), (4.5, -2.0),
                          [(2.8, 6.2, 2.50)],
                          mats["metal_dark"], mats["glass_clear"], mats["glass_frosted"], mats["metal_brass"])

    # 3c. Reception <-> Server Room (X = +4.5, Y = -9.0 to -3.0): Solid concrete security wall + steel door!
    build_wall_with_openings("Wall_Rec_Server", (4.5, -9.0), (4.5, -3.0),
                             [(1.8, 3.3, DOOR_H, True, 95)],
                             mats["wall_ribbed_concrete"], mats["metal_dark"], mats["metal_dark"], mats["metal_dark"], mats["metal_steel"], door_side=-1)

    # 3d. Atrium Spine <-> Break Room (X = +4.5, Y = -3.0 to +2.5): Wide open café glass entrance!
    build_glass_partition("Glass_Atrium_Break", (4.5, -3.0), (4.5, 2.5),
                          [(1.5, 4.0, 2.40)],
                          mats["metal_dark"], mats["glass_clear"], mats["glass_frosted"], mats["metal_steel"])

    # 3e. Server Room <-> Break Room (Y = -3.0, X = +4.5 to +13.0): Security wall + steel security door on West side!
    build_wall_with_openings("Wall_Server_Break", (4.5, -3.0), (13.0, -3.0),
                             [(0.8, 2.3, DOOR_H, True, 95)],
                             mats["wall_slate"], mats["metal_dark"], mats["metal_dark"], mats["metal_dark"], mats["metal_steel"], door_side=1)

    # 3f. Conference Room South Glass Wall (Y = +2.5, X = -13.0 to -3.5): Tempered glass + open door to Bullpen!
    build_glass_partition("Glass_Conf_South", (-13.0, 2.5), (-3.5, 2.5),
                          [(3.5, 5.4, DOOR_H)],
                          mats["metal_dark"], mats["glass_clear"], mats["glass_frosted"], mats["metal_steel"])

    # 3g. Conference Room East Wall (X = -3.5, Y = +2.5 to +9.0): Glass wall + open door to North Gallery + solid TV wall segment!
    build_glass_partition("Glass_Conf_East_South", (-3.5, 2.5), (-3.5, 4.9),
                          [(0.4, 2.1, DOOR_H)],
                          mats["metal_dark"], mats["glass_clear"], mats["glass_frosted"], mats["metal_steel"])
    # Solid dark feature wall inside Conference Room for 85" 4K Display & Archive separation (Y = 4.9 to 9.0)
    build_wall_with_openings("Wall_Conf_TV", (-3.5, 4.9), (-3.5, 9.0), [],
                             mats["wall_slate"], mats["metal_dark"], mats["metal_dark"], mats["wood_walnut"], mats["metal_steel"])

    # 3h. Archive Alcove Partition (Y = +5.0, X = -3.5 to +3.5): Open double-pass archive wall (2 exits so zero dead ends!)
    build_wall_with_openings("Wall_Archive_Front", (-3.5, 5.0), (3.5, 5.0),
                             [(0.5, 2.1, DOOR_H, False, 0), (4.9, 6.5, DOOR_H, False, 0)],
                             mats["wall_plaster"], mats["metal_dark"], mats["metal_dark"], mats["wood_walnut"], mats["metal_steel"])

    # 3i. CEO Suite West Glass Wall (X = +3.5, Y = +2.5 to +9.0): Luxury dark walnut frame + glass + executive door!
    build_glass_partition("Glass_CEO_West_South", (3.5, 2.5), (3.5, 5.0),
                          [(0.4, 2.0, DOOR_H)],
                          mats["metal_dark"], mats["glass_clear"], mats["glass_frosted"], mats["metal_brass"])
    build_wall_with_openings("Wall_CEO_Archive", (3.5, 5.0), (3.5, 9.0), [],
                             mats["wall_slate"], mats["metal_dark"], mats["metal_dark"], mats["wood_walnut"], mats["metal_brass"])

    # 3j. CEO Suite South Wall (Y = +2.5, X = +3.5 to +13.0): Connects CEO Office directly into Break Room / East Wing!
    build_wall_with_openings("Wall_CEO_Break", (3.5, 2.5), (13.0, 2.5),
                             [(2.8, 4.5, DOOR_H, True, 95)],
                             mats["wall_plaster"], mats["metal_dark"], mats["wood_walnut"], mats["wood_walnut"], mats["metal_brass"], door_side=1)

    # =========================================================
    # 4. STRUCTURAL ARCHITECTURAL COLUMNS (Wood-Clad & Ribbed Concrete)
    # =========================================================
    columns = [
        ("Col_Bullpen_SW", (-8.5, -4.5), mats["wall_ribbed_concrete"]),
        ("Col_Bullpen_NW", (-8.5,  0.2), mats["wall_ribbed_concrete"]),
        ("Col_Atrium_W",   (-4.5,  2.5), mats["wood_walnut"]),
        ("Col_Atrium_E",   ( 4.5,  2.5), mats["wood_walnut"]),
        ("Col_Break_C",    ( 8.5,  0.2), mats["wall_ribbed_concrete"]),
    ]
    for name, (cx, cy), mat in columns:
        make_box(name, (cx, cy, H * 0.5), (0.52, 0.52, H), mat, "ARCH_Shell", bevel=0.015)
        make_box(f"{name}_Base", (cx, cy, 0.06), (0.56, 0.56, 0.12), mats["metal_dark"], "ARCH_Shell", bevel=0.004)
        make_box(f"{name}_Cap", (cx, cy, H - 0.04), (0.56, 0.56, 0.08), mats["metal_dark"], "ARCH_Shell", bevel=0.004)
        add_collider_box(f"COL_{name}", (cx, cy, H * 0.5), (0.58, 0.58, H))

    # =========================================================
    # 5. TRUE 3D RECESSED ACOUSTIC DROP CEILING + LED TROFFERS + HVAC + SPRINKLERS
    # =========================================================
    # Main acoustic ceiling slab
    make_box("Ceiling_Main", (0.0, 0.0, H + 0.05), (26.2, 18.2, 0.10), mats["ceiling_acoustic"], "ARCH_Ceiling", bevel=0.0, uv_scale=0.6)

    # Recessed architectural walnut ceiling soffit slats over Reception Lobby!
    for i in range(13):
        sy = -8.2 + i * 0.48
        make_box(f"Reception_CeilingSlat_{i}", (0.0, sy, H - 0.06), (8.4, 0.07, 0.12), mats["wood_walnut"], "ARCH_Ceiling", bevel=0.004)

    # Dark anodized aluminum ceiling T-bar grid beams across the entire floor (clean architectural structure!)
    for gx in range(-12, 13, 3):
        make_box(f"CeilGrid_X_{gx}", (gx, 0.0, H - 0.015), (0.045, 18.0, 0.03), mats["metal_dark"], "ARCH_Ceiling", bevel=0.002)
    for gy in range(-8, 9, 3):
        make_box(f"CeilGrid_Y_{gy}", (0.0, gy, H - 0.015), (26.0, 0.045, 0.03), mats["metal_dark"], "ARCH_Ceiling", bevel=0.002)

    # Recessed Linear LED Troffer Light Fixtures (beveled metal bezel + glowing diffuser panel!)
    troffer_coords = [
        # Reception
        (-2.2, -5.5, 1.8, 0.35, "warm"), (2.2, -5.5, 1.8, 0.35, "warm"),
        ( 0.0, -3.5, 2.2, 0.35, "warm"),
        # Atrium Spine
        (-2.2,  0.2, 1.8, 0.32, "warm"), (2.2,  0.2, 1.8, 0.32, "warm"),
        # Bullpen (crisp cool-neutral architectural light)
        (-10.8, -6.2, 1.6, 0.38, "neutral"), (-6.5, -6.2, 1.6, 0.38, "neutral"),
        (-10.8, -2.5, 1.6, 0.38, "neutral"), (-6.5, -2.5, 1.6, 0.38, "neutral"),
        (-10.8,  0.8, 1.6, 0.38, "neutral"), (-6.5,  0.8, 1.6, 0.38, "neutral"),
        # Conference Room (extra sleek linear bars + chandelier)
        (-10.2,  5.8, 2.2, 0.25, "warm"), (-6.2,  5.8, 2.2, 0.25, "warm"),
        # Archive / North Gallery
        ( 0.0,  3.8, 2.2, 0.30, "neutral"), (0.0,  7.0, 2.0, 0.35, "neutral"),
        # CEO Suite (warm executive glow)
        ( 6.5,  6.2, 1.8, 0.30, "warm"), (10.5,  6.2, 1.8, 0.30, "warm"),
        # Break Room
        ( 7.0, -0.5, 1.6, 0.32, "warm"), (10.8, -0.5, 1.6, 0.32, "warm"),
        # Server Room (moody cyan-white industrial strips!)
        ( 7.0, -6.0, 0.30, 2.2, "cyan"), (10.2, -6.0, 0.30, 2.2, "cyan"),
    ]
    for idx, (tx, ty, tw, td, tone) in enumerate(troffer_coords):
        lmat = mats["led_warm"] if tone == "warm" else (mats["led_cyan"] if tone == "cyan" else mats["led_neutral"])
        make_box(f"TrofferFrame_{idx}", (tx, ty, H - 0.025), (tw + 0.08, td + 0.08, 0.045), mats["metal_dark"], "ARCH_Ceiling", bevel=0.004)
        make_box(f"TrofferDiff_{idx}", (tx, ty, H - 0.046), (tw, td, 0.015), lmat, "PROPS_Lighting", bevel=0.002)

    # HVAC Ceiling Diffusers & Chrome Fire Sprinklers (micro-architectural realism!)
    hvac_spots = [(-8.5, -6.5), (-8.5, 5.5), (0.0, -5.5), (0.0, 0.5), (8.5, 5.5), (8.5, -0.5), (9.5, -6.0)]
    for i, (hx, hy) in enumerate(hvac_spots):
        make_box(f"HVAC_Outer_{i}", (hx, hy, H - 0.02), (0.58, 0.58, 0.03), mats["metal_steel"], "ARCH_Ceiling", bevel=0.004)
        make_box(f"HVAC_Inner_{i}", (hx, hy, H - 0.03), (0.42, 0.42, 0.025), mats["metal_dark"], "ARCH_Ceiling", bevel=0.003)
        make_box(f"HVAC_Core_{i}", (hx, hy, H - 0.038), (0.24, 0.24, 0.02), mats["metal_steel"], "ARCH_Ceiling", bevel=0.003)
        # Nearby fire sprinkler chrome head
        make_cylinder(f"Sprinkler_{i}", (hx + 1.1, hy + 0.6, H - 0.03), 0.028, 0.045, mats["metal_chrome"], "ARCH_Ceiling", verts=12)

    # Illuminated Green EXIT signs above key corridor portals!
    exit_signs = [
        ("EXIT_Lobby_W",  (-4.5, -3.8, 2.75), math.radians(90)),
        ("EXIT_Atrium_N", ( 0.0, -2.0, 2.72), 0.0),
        ("EXIT_Server_W", ( 4.5, -6.45, 2.48), math.radians(90)),
        ("EXIT_Break_S",  ( 6.05, -3.0, 2.48), 0.0),
        ("EXIT_CEO_S",    ( 7.15,  2.5, 2.48), 0.0),
    ]
    for ename, (ex, ey, ez), erot in exit_signs:
        make_box(f"{ename}_Box", (ex, ey, ez), (0.44, 0.06, 0.18), mats["metal_dark"], "PROPS_Lighting", bevel=0.004, rot_z=erot)
        make_box(f"{ename}_FaceF", (ex - math.sin(erot) * 0.033, ey + math.cos(erot) * 0.033, ez), (0.40, 0.008, 0.15), mats["exit_sign"], "PROPS_Lighting", bevel=0.0, rot_z=erot, planar_uv='Y')
        make_box(f"{ename}_FaceB", (ex + math.sin(erot) * 0.033, ey - math.cos(erot) * 0.033, ez), (0.40, 0.008, 0.15), mats["exit_sign"], "PROPS_Lighting", bevel=0.0, rot_z=erot, planar_uv='Y')

    # =========================================================
    # 6. DISTANT 3D NIGHT CITY SKYLINE OUTSIDE NORTH & WEST WINDOWS!
    # =========================================================
    # Placed at realistic metropolitan distance (48m-125m away) with fine window scaling!
    skyline_towers = [
        # North Manhattan-style skyline (Y = +48 to +118)
        (-75,  62, 20, 18, 130), (-46,  54, 18, 16, 155), (-18,  66, 22, 18, 185),
        ( 12,  56, 18, 16, 145), ( 40,  64, 21, 18, 170), ( 70,  58, 19, 17, 135),
        (-58,  95, 26, 22, 195), (-10, 105, 28, 22, 225), ( 32,  98, 24, 22, 205),
        ( 78,  92, 24, 20, 165),
        # West downtown skyline (X = -52 to -115)
        (-58,  34, 18, 20, 160), (-54,   4, 17, 18, 140), (-60, -26, 20, 19, 175),
        (-92,  24, 24, 24, 210), (-96, -12, 26, 24, 230), (-88, -48, 22, 22, 155),
    ]
    for i, (tx, ty, tw, td, th) in enumerate(skyline_towers):
        z_bot = -72.0
        z_center = z_bot + th * 0.5
        make_box(f"Skyscraper_{i}", (tx, ty, z_center), (tw, td, th), mats["skyline"], "SKYLINE", bevel=0.25, uv_scale=0.032)
        roof_z = z_bot + th
        make_box(f"SkyscraperRoof_{i}", (tx, ty, roof_z + 1.2), (tw * 0.70, td * 0.70, 2.4), mats["metal_dark"], "SKYLINE", bevel=0.12)
        if th >= 165:
            make_cylinder(f"SkyBeaconPole_{i}", (tx, ty, roof_z + 6.0), 0.22, 9.5, mats["metal_dark"], "SKYLINE", verts=8)
            make_cylinder(f"SkyBeaconLight_{i}", (tx, ty, roof_z + 11.0), 0.55, 0.70, mats["led_red"], "SKYLINE", verts=10)
