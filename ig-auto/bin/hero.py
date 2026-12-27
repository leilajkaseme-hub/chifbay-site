#!/usr/bin/env python3
"""hero.py: look at every trip video on the Drive, and cut the hero clips. Runs on GitHub only (read-only Drive key).

  python3 hero.py scout <shard> <shards>          contact sheets (time written on each frame), one per video
  python3 hero.py cut   <shard> <shards> <json>   render the clips listed in the json
Reads by seeking in the file over HTTP, so a 12 GB file costs a few MB.
"""
import json, os, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

OUT = Path("scan-out"); OUT.mkdir(exist_ok=True)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
cfg = json.load(open(os.environ["DRIVE_URLS"]))
from drive_proxy import Proxy
PX = Proxy(cfg); HDR = []
url = lambda f: PX.base + f["id"]
safe = lambda s: re.sub(r"[^A-Za-z0-9._-]+", "_", s)

def run(cmd, timeout=600):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return r.returncode, r.stdout, re.sub(r"Bearer \S+", "Bearer x", r.stderr)[-400:]
    except subprocess.TimeoutExpired:
        return 1, "", "timeout"

def probe(f):
    c, o, e = run(["ffprobe", "-v", "error", *HDR, "-show_entries", "stream=codec_type,width,height,r_frame_rate,duration:format=duration", "-of", "json", url(f)], 120)
    try:
        j = json.loads(o); v = [s for s in j["streams"] if s.get("codec_type") == "video" and s.get("width", 0) > 300]
        return {"dur": float(j["format"]["duration"]), "n": len(v), "w": v[0]["width"], "h": v[0]["height"], "fps": v[0]["r_frame_rate"]}
    except Exception:
        return {"error": e or "probe"}

def scout_one(f):
    p = probe(f)
    if "error" in p: return {**f, **p}
    is360 = f["name"].lower().endswith((".insv", ".lrv"))
    step = max(10, p["dur"] / 30) if is360 else max(2.5, p["dur"] / 40)
    if p["dur"] < 60 and is360: step = 5
    times = [round(0.5 + i * step, 1) for i in range(int(max(1, (p["dur"] - 0.6) // step + 1)))]
    d = Path(tempfile.mkdtemp())
    label = f"drawtext=fontfile={FONT}:text='%s':x=6:y=6:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.7"
    def shot(it):
        i, t = it
        if is360:
            src = "[0:v:0][0:v:1]hstack," if p["n"] > 1 else "[0:v:0]"
            fc = f"{src}scale=1920:960,v360=dfisheye:e:ih_fov=200:iv_fov=200:w=640:h=320,{label % t}"
        else:
            fc = f"[0:v:0]scale=400:400:force_original_aspect_ratio=decrease,{label % t}"
        return run(["ffmpeg", "-v", "error", "-y", *HDR, "-ss", str(t), "-i", url(f), "-filter_complex", fc, "-frames:v", "1", "-q:v", "4", str(d / f"{i:03d}.jpg")], 90)[2]
    with ThreadPoolExecutor(4) as ex: errs = [e for e in ex.map(shot, enumerate(times)) if e]
    got = sorted(d.glob("*.jpg"))
    for i, g in enumerate(got): g.rename(d / f"s{i:03d}.jpg")
    if got:
        cols = 3 if is360 else 5
        rows = -(-len(got) // cols)
        run(["ffmpeg", "-v", "error", "-y", "-i", str(d / "s%03d.jpg"), "-vf", f"tile={cols}x{rows}:padding=3", "-frames:v", "1", "-q:v", "5", str(OUT / f"{safe(f['name'])}.jpg")])
    return {**f, **p, "frames": len(got), "step": step, "err": errs[:1]}

def files():
    return [{"name": n, **v} for n, v in cfg["files"].items()]

mode, shard, shards = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
if mode == "scout":
    fs = files(); names = {f["name"] for f in fs}
    twin = lambda n: "LRV" + n[3:].replace("_00_", "_01_").replace(".insv", ".lrv")
    keep = []
    for f in fs:
        n = f["name"]
        if f["size"] < 3e6 or re.search(r"futurx|CapCut", f["path"]) or re.search(r"DJI_202606(15|16)|DJI_20260921", n): continue
        if n.lower().endswith(".insv") and twin(n) in names: continue
        keep.append(f)
    keep.sort(key=lambda f: -f["size"])
    done = set(json.load(open("bin/hero-done.json"))) if Path("bin/hero-done.json").exists() else set()
    keep = [f for f in keep if f["name"] not in done]
    mine = keep[shard::shards]
    with ThreadPoolExecutor(2) as ex: res = list(ex.map(scout_one, mine))
    for r in res: print(r["name"], r.get("dur"), r.get("frames"), r.get("error") or r.get("err"), flush=True)
    print("read from the Drive, MB:", PX.bytes >> 20)
    json.dump(res, open(OUT / f"index-{shard}.json", "w"), indent=1)
