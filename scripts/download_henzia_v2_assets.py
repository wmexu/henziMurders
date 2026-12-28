"""
Downloads extra 100% CC0 photorealistic urban/Florida/Miami PBR textures,
PureSky HDRIs (realistic daytime cumulus clouds!), and photoscanned urban props
from Poly Haven & AmbientCG for the HENZIA 100x Map Ascension.
"""
import concurrent.futures
import json
import shutil
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(r"c:\Users\Max\Documents\henziMurders")
RAW = ROOT / "assets_raw" / "henzia"
PUB_HDRI = ROOT / "public" / "hdri"
PUB_TEX = ROOT / "public" / "textures" / "henzia"
HEADERS = {"User-Agent": "HenziaGameStudio/2.0"}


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
        print(f"  [WARN] {url}: {e}")
        return False


def download_puresky_hdris():
    print("[1/4] Downloading PureSky realistic Florida daytime cloud HDRIs...")
    # Query Poly Haven HDRIs for crisp partly cloudy puresky!
    all_hdris = fetch_json("https://api.polyhaven.com/assets?t=hdris")
    candidates = [
        "kloofendal_48d_partly_cloudy_puresky",
        "kloppenheim_06_puresky",
        "syferfontein_1d_clear_puresky",
        "qwantani_afternoon_puresky",
    ]
    for hid in candidates:
        if hid not in all_hdris:
            continue
        try:
            files = fetch_json(f"https://api.polyhaven.com/files/{hid}")
            url = files["hdri"]["1k"]["hdr"]["url"]
            dest = PUB_HDRI / f"{hid}_1k.hdr"
            if download_file(url, dest):
                print(f"  OK HDRI {dest.name} ({dest.stat().st_size // 1024} KB)")
        except Exception as e:
            print(f"  [WARN] HDRI {hid}: {e}")


def download_ambientcg_v2():
    print("[2/4] Downloading weathered asphalt, Miami sidewalk pavers, concrete, bark & steel PBR maps...")
    assets = [
        ("Asphalt012", "1K-JPG"),
        ("Asphalt025B", "1K-JPG"),
        ("Concrete034", "1K-JPG"),
        ("Concrete042A", "1K-JPG"),
        ("PavingStones138", "1K-JPG"),
        ("PavingStones070", "1K-JPG"),
        ("Bark007", "1K-JPG"),
        ("Wood049", "1K-JPG"),
        ("CorrugatedSteel005", "1K-JPG"),
        ("Grass004", "1K-JPG"),
        ("RoofingTiles010", "1K-JPG"),
    ]
    for aid, qual in assets:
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
                        if name.lower().endswith((".jpg", ".png")) and any(
                            k in name for k in ["Color", "NormalGL", "Roughness", "Metalness", "AmbientOcclusion"]
                        ):
                            zf.extract(name, out_dir)
                marker.write_text("ok")
                zip_path.unlink(missing_ok=True)
                print(f"  OK AmbientCG {aid}")
            except Exception as e:
                print(f"  [WARN] {aid}: {e}")


def download_ph_models_v2():
    print("[3/4] Downloading extra Poly Haven photoscanned urban street models...")
    models = [
        "modular_chainlink_fence",
        "street_lamp_02",
        "metal_trash_can",
        "utility_box_02",
        "modular_electricity_poles",
    ]
    for mid in models:
        try:
            files = fetch_json(f"https://api.polyhaven.com/files/{mid}")
            gltf_info = files["gltf"]["1k"]["gltf"]
            out_dir = RAW / "ph_models" / mid
            out_dir.mkdir(parents=True, exist_ok=True)
            download_file(gltf_info["url"], out_dir / f"{mid}_1k.gltf")
            includes = gltf_info.get("include", {})
            for rel_path, meta in includes.items():
                download_file(meta["url"], out_dir / rel_path)
            print(f"  OK PH Model {mid} ({len(includes) + 1} files)")
        except Exception as e:
            print(f"  [WARN] PH Model {mid}: {e}")


def copy_runtime_v2_textures():
    print("[4/4] Copying weathered asphalt, concrete pavers, and grass maps for WebGL runtime...")
    mappings = [
        (RAW / "textures" / "Asphalt012" / "Asphalt012_1K-JPG_Color.jpg", PUB_TEX / "asphalt_weathered_color.jpg"),
        (RAW / "textures" / "Asphalt012" / "Asphalt012_1K-JPG_NormalGL.jpg", PUB_TEX / "asphalt_weathered_normal.jpg"),
        (RAW / "textures" / "Asphalt012" / "Asphalt012_1K-JPG_Roughness.jpg", PUB_TEX / "asphalt_weathered_rough.jpg"),
        (RAW / "textures" / "PavingStones070" / "PavingStones070_1K-JPG_Color.jpg", PUB_TEX / "paver_color.jpg"),
        (RAW / "textures" / "PavingStones070" / "PavingStones070_1K-JPG_NormalGL.jpg", PUB_TEX / "paver_normal.jpg"),
        (RAW / "textures" / "PavingStones070" / "PavingStones070_1K-JPG_Roughness.jpg", PUB_TEX / "paver_rough.jpg"),
        (RAW / "textures" / "Grass004" / "Grass004_1K-JPG_Color.jpg", PUB_TEX / "grass_color.jpg"),
        (RAW / "textures" / "Grass004" / "Grass004_1K-JPG_NormalGL.jpg", PUB_TEX / "grass_normal.jpg"),
        (RAW / "textures" / "Grass004" / "Grass004_1K-JPG_Roughness.jpg", PUB_TEX / "grass_rough.jpg"),
        (RAW / "textures" / "Concrete034" / "Concrete034_1K-JPG_Color.jpg", PUB_TEX / "concrete_curb_color.jpg"),
        (RAW / "textures" / "Concrete034" / "Concrete034_1K-JPG_NormalGL.jpg", PUB_TEX / "concrete_curb_normal.jpg"),
    ]
    copied = 0
    for src, dst in mappings:
        if src.exists():
            shutil.copy2(src, dst)
            copied += 1
    print(f"Copied {copied}/{len(mappings)} v2 runtime maps!")


if __name__ == "__main__":
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        futs = [
            ex.submit(download_puresky_hdris),
            ex.submit(download_ambientcg_v2),
            ex.submit(download_ph_models_v2),
        ]
        for f in futs:
            f.result()
    copy_runtime_v2_textures()
    print("V2 PHOTOREALISTIC ASSETS DOWNLOADED!")
