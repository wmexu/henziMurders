"""
Downloads 100% free CC0 / MIT photorealistic assets for HENZIA:
- Three.js Ferrari 458 Italia GLB (separated wheels, Draco compressed)
- Poly Haven CC0 HDRIs (sunset, coastal noon, neon night)
- Poly Haven CC0 PBR Textures (asphalt, worn concrete, beach sand, coastal hills, stucco, brick)
- Poly Haven CC0 3D Street & Nature Models (street lamp, concrete barrier, island/jacaranda trees, cliff rocks, cafe seating, utility box)
- AmbientCG CC0 2K PBR Skyscraper Facades & American Marked Roads
"""
import concurrent.futures
import json
import os
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(r"c:\Users\Max\Documents\henziMurders")
RAW = ROOT / "assets_raw" / "henzia"
PUB_HDRI = ROOT / "public" / "hdri"
PUB_MODELS = ROOT / "public" / "models"
PUB_TEX = ROOT / "public" / "textures" / "henzia"

for d in [RAW / "textures", RAW / "ph_models", RAW / "cars", PUB_HDRI, PUB_MODELS, PUB_TEX]:
    d.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "HenziaGameStudio/1.0 (https://henzia.game)"}


def fetch_json(url: str):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.loads(r.read().decode("utf-8"))


def download_file(url: str, dest: Path) -> bool:
    if dest.exists() and dest.stat().st_size > 1000:
        return True
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers=HEADERS)
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    try:
        with urllib.request.urlopen(req, timeout=40) as r, open(tmp, "wb") as f:
            while True:
                chunk = r.read(65536)
                if not chunk:
                    break
                f.write(chunk)
        tmp.replace(dest)
        return True
    except Exception as e:
        if tmp.exists():
            tmp.unlink(missing_ok=True)
        print(f"  [WARN] Failed {url}: {e}")
        return False


def download_ferrari():
    print("[1/5] Downloading Ferrari 458 Italia GLB (separated wheels)...")
    dest = PUB_MODELS / "ferrari.glb"
    urls = [
        "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r175/examples/models/gltf/ferrari.glb",
        "https://unpkg.com/three@0.175.0/examples/models/gltf/ferrari.glb",
        "https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/ferrari.glb",
    ]
    for u in urls:
        if download_file(u, dest):
            print(f"  OK ferrari.glb ({dest.stat().st_size // 1024} KB)")
            return
    print("  [ERR] Could not download ferrari.glb from any mirror!")


def download_polyhaven_hdris():
    print("[2/5] Downloading Poly Haven CC0 HDRIs...")
    hdris = ["venice_sunset", "spiaggia_di_mondello", "shanghai_bund"]
    for hid in hdris:
        try:
            files = fetch_json(f"https://api.polyhaven.com/files/{hid}")
            url = files["hdri"]["1k"]["hdr"]["url"]
            dest = PUB_HDRI / f"{hid}_1k.hdr"
            if download_file(url, dest):
                print(f"  OK HDRI {dest.name} ({dest.stat().st_size // 1024} KB)")
        except Exception as e:
            print(f"  [WARN] HDRI {hid}: {e}")


def download_polyhaven_textures():
    print("[3/5] Downloading Poly Haven CC0 PBR Textures...")
    tex_ids = [
        ("asphalt_02", "1k"),
        ("concrete_floor_worn_001", "1k"),
        ("coast_sand_rocks_02", "1k"),
        ("aerial_grass_rock", "1k"),
        ("painted_plaster_wall", "1k"),
        ("red_brick_03", "1k"),
    ]
    for tid, res in tex_ids:
        try:
            files = fetch_json(f"https://api.polyhaven.com/files/{tid}")
            out_dir = RAW / "textures" / tid
            out_dir.mkdir(parents=True, exist_ok=True)
            for map_key, out_name in [("Diffuse", "Color.jpg"), ("nor_gl", "NormalGL.jpg"), ("Rough", "Roughness.jpg"), ("ao", "AO.jpg")]:
                if map_key in files and res in files[map_key] and "jpg" in files[map_key][res]:
                    url = files[map_key][res]["jpg"]["url"]
                    download_file(url, out_dir / out_name)
            print(f"  OK PH Texture {tid}")
        except Exception as e:
            print(f"  [WARN] PH Texture {tid}: {e}")


def download_ambientcg_textures():
    print("[4/5] Downloading AmbientCG CC0 Skyscraper Facades & Marked Roads...")
    # Using AmbientCG direct file endpoint (reliable CC0 1K-JPG zips)
    acg_assets = [
        ("Facade021A", "1K-JPG"),
        ("Facade022A", "1K-JPG"),
        ("Facade023A", "1K-JPG"),
        ("Facade024A", "1K-JPG"),
        ("Facade025A", "1K-JPG"),
        ("Road007", "2K-JPG"),
        ("Road008A", "2K-JPG"),
        ("Asphalt033", "1K-JPG"),
        ("Bark012", "1K-JPG"),
    ]
    for aid, qual in acg_assets:
        out_dir = RAW / "textures" / aid
        marker = out_dir / ".done"
        if marker.exists():
            print(f"  CACHED {aid}")
            continue
        zip_path = RAW / "textures" / f"{aid}_{qual}.zip"
        url = f"https://ambientcg.com/get?file={aid}_{qual}.zip"
        if download_file(url, zip_path):
            try:
                out_dir.mkdir(parents=True, exist_ok=True)
                with zipfile.ZipFile(zip_path, "r") as zf:
                    for name in zf.namelist():
                        if name.lower().endswith(".jpg") or name.lower().endswith(".png"):
                            # Keep Color, NormalGL, Roughness, Metalness, AmbientOcclusion
                            if any(k in name for k in ["Color", "NormalGL", "Roughness", "Metalness", "AmbientOcclusion", "Emission"]):
                                zf.extract(name, out_dir)
                marker.write_text("ok")
                zip_path.unlink(missing_ok=True)
                print(f"  OK AmbientCG {aid} ({qual})")
            except Exception as e:
                print(f"  [WARN] Extract {aid}: {e}")


def download_polyhaven_models():
    print("[5/5] Downloading Poly Haven CC0 3D Street & Coastal Models (glTF)...")
    models = [
        "street_lamp_01",
        "concrete_road_barrier",
        "island_tree_01",
        "jacaranda_tree",
        "rock_moss_set_02",
        "outdoor_table_chair_set_01",
        "utility_box_01",
        "metal_trash_can",
    ]
    for mid in models:
        try:
            files = fetch_json(f"https://api.polyhaven.com/files/{mid}")
            gltf_info = files["gltf"]["1k"]["gltf"]
            out_dir = RAW / "ph_models" / mid
            out_dir.mkdir(parents=True, exist_ok=True)
            main_dest = out_dir / f"{mid}_1k.gltf"
            download_file(gltf_info["url"], main_dest)
            includes = gltf_info.get("include", {})
            for rel_path, meta in includes.items():
                inc_dest = out_dir / rel_path
                download_file(meta["url"], inc_dest)
            print(f"  OK PH Model {mid} ({len(includes) + 1} files)")
        except Exception as e:
            print(f"  [WARN] PH Model {mid}: {e}")


def copy_runtime_textures():
    """Copy key tiling PBR maps into public/textures/henzia for WebGL terrain, roads, beach & wet asphalt."""
    import shutil

    mappings = [
        (RAW / "textures" / "Road007" / "Road007_2K-JPG_Color.jpg", PUB_TEX / "road_city_color.jpg"),
        (RAW / "textures" / "Road007" / "Road007_2K-JPG_NormalGL.jpg", PUB_TEX / "road_city_normal.jpg"),
        (RAW / "textures" / "Road007" / "Road007_2K-JPG_Roughness.jpg", PUB_TEX / "road_city_rough.jpg"),
        (RAW / "textures" / "Road008A" / "Road008A_2K-JPG_Color.jpg", PUB_TEX / "road_hwy_color.jpg"),
        (RAW / "textures" / "Road008A" / "Road008A_2K-JPG_NormalGL.jpg", PUB_TEX / "road_hwy_normal.jpg"),
        (RAW / "textures" / "Road008A" / "Road008A_2K-JPG_Roughness.jpg", PUB_TEX / "road_hwy_rough.jpg"),
        (RAW / "textures" / "asphalt_02" / "Color.jpg", PUB_TEX / "asphalt_color.jpg"),
        (RAW / "textures" / "asphalt_02" / "NormalGL.jpg", PUB_TEX / "asphalt_normal.jpg"),
        (RAW / "textures" / "asphalt_02" / "Roughness.jpg", PUB_TEX / "asphalt_rough.jpg"),
        (RAW / "textures" / "concrete_floor_worn_001" / "Color.jpg", PUB_TEX / "sidewalk_color.jpg"),
        (RAW / "textures" / "concrete_floor_worn_001" / "NormalGL.jpg", PUB_TEX / "sidewalk_normal.jpg"),
        (RAW / "textures" / "concrete_floor_worn_001" / "Roughness.jpg", PUB_TEX / "sidewalk_rough.jpg"),
        (RAW / "textures" / "coast_sand_rocks_02" / "Color.jpg", PUB_TEX / "sand_color.jpg"),
        (RAW / "textures" / "coast_sand_rocks_02" / "NormalGL.jpg", PUB_TEX / "sand_normal.jpg"),
        (RAW / "textures" / "coast_sand_rocks_02" / "Roughness.jpg", PUB_TEX / "sand_rough.jpg"),
        (RAW / "textures" / "aerial_grass_rock" / "Color.jpg", PUB_TEX / "hills_color.jpg"),
        (RAW / "textures" / "aerial_grass_rock" / "NormalGL.jpg", PUB_TEX / "hills_normal.jpg"),
        (RAW / "textures" / "aerial_grass_rock" / "Roughness.jpg", PUB_TEX / "hills_rough.jpg"),
    ]
    copied = 0
    for src, dst in mappings:
        if src.exists():
            shutil.copy2(src, dst)
            copied += 1
    print(f"Copied {copied}/{len(mappings)} runtime terrain/road PBR maps to {PUB_TEX}")


if __name__ == "__main__":
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
        futs = [
            ex.submit(download_ferrari),
            ex.submit(download_polyhaven_hdris),
            ex.submit(download_polyhaven_textures),
            ex.submit(download_ambientcg_textures),
            ex.submit(download_polyhaven_models),
        ]
        for f in futs:
            f.result()
    copy_runtime_textures()
    print("ALL HENZIA ASSETS READY!")
