import math
import bpy
from mathutils import Vector
from helpers import link_obj

def add_area_light(name, pos, size_x, size_y, energy, color, rot=(0.0, 0.0, 0.0), spread_deg=115.0):
    ldata = bpy.data.lights.new(name=name, type='AREA')
    ldata.shape = 'RECTANGLE'
    ldata.size = size_x
    ldata.size_y = size_y
    ldata.energy = energy
    ldata.color = color
    if hasattr(ldata, "spread"):
        ldata.spread = math.radians(spread_deg)
    obj = bpy.data.objects.new(name, ldata)
    obj.location = pos
    obj.rotation_euler = rot
    return link_obj(obj, "PROPS_Lighting")

def add_spot_light(name, pos, target, energy, color, spot_deg=48.0, blend=0.45, radius=0.12):
    ldata = bpy.data.lights.new(name=name, type='SPOT')
    ldata.energy = energy
    ldata.color = color
    ldata.spot_size = math.radians(spot_deg)
    ldata.spot_blend = blend
    ldata.shadow_soft_size = radius
    obj = bpy.data.objects.new(name, ldata)
    obj.location = pos
    direction = Vector(target) - Vector(pos)
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return link_obj(obj, "PROPS_Lighting")

def add_point_light(name, pos, energy, color, radius=0.18):
    ldata = bpy.data.lights.new(name=name, type='POINT')
    ldata.energy = energy
    ldata.color = color
    ldata.shadow_soft_size = radius
    obj = bpy.data.objects.new(name, ldata)
    obj.location = pos
    return link_obj(obj, "PROPS_Lighting")

def add_camera(name, pos, target, lens=24.0):
    cdata = bpy.data.cameras.new(name=name)
    cdata.lens = lens
    cdata.clip_start = 0.05
    cdata.clip_end = 250.0
    obj = bpy.data.objects.new(name, cdata)
    obj.location = pos
    direction = Vector(target) - Vector(pos)
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return link_obj(obj, "CAMERAS")

def build_lighting_and_cameras():
    warm = (1.0, 0.86, 0.68)
    gold = (1.0, 0.78, 0.48)
    neutral = (0.94, 0.96, 1.0)
    cool_night = (0.48, 0.68, 1.0)
    server_cyan = (0.28, 0.76, 1.0)

    # 1. RECEPTION LOBBY (Luxury warm gold architectural accents + dramatic grazing on HENZI CORP wall!)
    add_spot_light("Spot_HenziLogo_1", (1.2, -6.9, 3.12), (1.3, -8.75, 1.95), 320, gold, spot_deg=46, blend=0.55)
    add_spot_light("Spot_HenziLogo_2", (2.8, -6.9, 3.12), (2.7, -8.75, 1.95), 320, gold, spot_deg=46, blend=0.55)
    add_area_light("Area_Rec_Desk", (1.35, -5.05, 3.16), 3.0, 1.0, 235, warm, spread_deg=110)
    add_area_light("Area_Rec_Lounge", (-2.2, -5.0, 3.16), 2.4, 1.6, 210, warm, spread_deg=115)
    add_spot_light("Spot_Elevators", (-2.25, -6.8, 3.12), (-2.25, -8.80, 1.40), 380, neutral, spot_deg=65, blend=0.6)

    # 2. CENTRAL ATRIUM SPINE (Warm gallery pendant pools!)
    add_area_light("Area_Atrium_W", (-1.8, 0.25, 3.16), 1.8, 0.8, 150, warm, spread_deg=110)
    add_area_light("Area_Atrium_E", ( 1.8, 0.25, 3.16), 1.8, 0.8, 150, warm, spread_deg=110)
    add_point_light("Pt_Atrium_Pend1", (-1.6, 0.25, 2.38), 45, gold, radius=0.14)
    add_point_light("Pt_Atrium_Pend2", ( 1.6, 0.25, 2.38), 45, gold, radius=0.14)

    # 3. OPEN-PLAN BULLPEN (Crisp clean modern office lighting over workstation pods)
    add_area_light("Area_Bullpen_PodA_W", (-10.4, -6.35, 3.16), 2.0, 1.0, 165, neutral, spread_deg=110)
    add_area_light("Area_Bullpen_PodA_E", ( -7.4, -6.35, 3.16), 2.0, 1.0, 165, neutral, spread_deg=110)
    add_area_light("Area_Bullpen_PodB_W", (-10.4, -1.65, 3.16), 2.0, 1.0, 165, neutral, spread_deg=110)
    add_area_light("Area_Bullpen_PodB_E", ( -7.4, -1.65, 3.16), 2.0, 1.0, 165, neutral, spread_deg=110)
    add_area_light("Area_Bullpen_North",  ( -8.6,  1.20, 3.16), 2.4, 0.8, 110, neutral, spread_deg=115)

    # 4. GLASS-WALLED CONFERENCE ROOM (Dramatic linear chandelier glow + cool skyline fill!)
    add_area_light("Area_Conf_Chandelier", (-8.4, 5.75, 2.42), 3.6, 0.24, 240, warm, spread_deg=95)
    add_area_light("Area_Conf_TVFill",     (-5.0, 6.80, 3.14), 1.4, 1.6, 105, neutral, spread_deg=115)

    # 5. ARCHIVE & NORTH GALLERY
    add_area_light("Area_NorthGallery", (0.0, 3.80, 3.16), 2.6, 0.6, 125, neutral, spread_deg=115)
    add_area_light("Area_ArchiveRoom",  (0.0, 7.00, 3.16), 2.6, 1.2, 130, neutral, spread_deg=115)

    # 6. CEO CORNER EXECUTIVE SUITE (Moody luxury golden executive lighting!)
    add_area_light("Area_CEO_Desk",   (9.6, 6.55, 3.16), 2.0, 1.2, 185, warm, spread_deg=100)
    add_area_light("Area_CEO_Lounge", (5.5, 6.30, 3.16), 2.0, 1.4, 145, warm, spread_deg=110)
    add_point_light("Pt_CEO_DeskLamp", (10.35, 6.30, 1.18), 38, gold, radius=0.10)

    # 7. BREAK ROOM / PANTRY & CAFÉ
    add_area_light("Area_Break_Kitchen", (11.5, -0.35, 3.14), 1.0, 3.4, 175, warm, spread_deg=105)
    add_area_light("Area_Break_Cafe",    ( 8.2,  0.40, 3.14), 2.6, 1.4, 160, warm, spread_deg=110)
    add_point_light("Pt_Break_Pend1", (7.2, 0.65, 2.32), 35, gold, radius=0.14)
    add_point_light("Pt_Break_Pend2", (9.6, 0.65, 2.32), 35, gold, radius=0.14)

    # 8. SERVER ROOM & SECURITY CONTROL HUB (High-drama cyber-thriller cyan + warm security desk!)
    add_area_light("Area_Server_Aisle1", ( 7.4, -5.8, 3.14), 0.45, 3.8, 170, server_cyan, spread_deg=100)
    add_area_light("Area_Server_Aisle2", (10.0, -5.8, 3.14), 0.45, 3.8, 180, server_cyan, spread_deg=100)
    add_point_light("Pt_Sec_DeskLamp",   (6.85, -8.05, 1.12), 45, warm, radius=0.12)

    # 9. SUBTLE COOL MOONLIGHT / CITY SKYLINE SPILL THROUGH PANORAMIC GLASS FACADES
    add_area_light("Area_SkySpill_North", ( 0.0, 10.6, 2.2), 22.0, 2.4, 320, cool_night, rot=(math.radians(-78), 0, 0), spread_deg=110)
    add_area_light("Area_SkySpill_West", (-14.6, 0.0, 2.2), 16.0, 2.4, 240, cool_night, rot=(math.radians(-78), 0, math.radians(-90)), spread_deg=110)

    # =====================================================================
    # 8 CINEMATIC INSPECTION CAMERAS (PLAYER EYE HEIGHT Z = 1.62m)
    # =====================================================================
    cams = [
        ("Cam_01_Reception",  (-1.4, -2.55, 1.65), ( 1.8, -7.8, 1.45), 22.0),
        ("Cam_02_Bullpen",    (-5.1, -8.10, 1.68), (-10.5, -1.2, 1.15), 22.0),
        ("Cam_03_Conference", (-12.1, 3.25, 1.62), (-5.2,  6.7, 1.35), 22.0),
        ("Cam_04_CEO",        ( 4.3,  3.25, 1.65), (10.4,  6.8, 1.25), 22.0),
        ("Cam_05_BreakRoom",  ( 5.75, -1.75, 1.62), (11.8,  0.6, 1.15), 22.0),
        ("Cam_06_ServerRoom", ( 5.1, -3.55, 1.65), ( 9.6, -7.4, 1.25), 22.0),
        ("Cam_07_Atrium",     ( 0.0, -3.20, 1.68), ( 0.0,  5.5, 1.45), 22.0),
        ("Cam_08_TopCutaway", (-1.0, -13.5, 22.0), ( 0.0,  0.5, 0.50), 26.0),
    ]
    created_cams = {}
    for cname, cpos, ctgt, lens in cams:
        created_cams[cname] = add_camera(cname, cpos, ctgt, lens=lens)

    bpy.context.scene.camera = created_cams["Cam_01_Reception"]
    return list(created_cams.keys())
