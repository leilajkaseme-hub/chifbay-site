#!/usr/bin/env python3
"""Step 2 on GitHub.  grab: per 360 window, 3 double-lens pictures + the level data; per drone window, a 1440p cut.
   python3 hero2.py grab <shard> <shards>"""
import json, os, sys, re, subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
sys.path.insert(0, "bin")
from drive_proxy import Proxy
from sphere import ups
OUT = Path("scan-out"); OUT.mkdir(exist_ok=True)
cfg = json.load(open(os.environ["DRIVE_URLS"])); PX = Proxy(cfg); F = cfg["files"]
def run(c): 
    r = subprocess.run(c, capture_output=True, text=True, timeout=900); return r.returncode, r.stderr[-200:]
def g360(w):
    day, num, t, ln = w; n = next((x for x in F if re.match(rf"VID_2026{day}_\d+_00_{num}\.insv$", x)), None); tag = f"s{day}_{num}_{t}"
    if not n: return tag, "no file"
    u = PX.base + F[n]["id"]
    try:
        np.save(OUT / f"{tag}.npy", ups(u, t + np.arange(0, ln, 1 / 30)))
        e = [run(["ffmpeg", "-v", "error", "-y", "-ss", str(t + k), "-i", u, "-filter_complex", "[0:v:0][0:v:1]hstack,scale=3840:1920", "-frames:v", "1", "-q:v", "3", str(OUT / f"{tag}_{i}.jpg")]) for i, k in enumerate((0.1, ln / 2, ln - .3))]
        return tag, [x[1] for x in e if x[0]] or "ok"
    except Exception as ex: return tag, str(ex)[-120:]
def gdr(w):
    day, num, t, ln = w; n = next((x for x in F if (x.startswith(f"DJI_2026{day}_{num}_D.") if num else x.startswith(day + "."))), None); tag = f"d{day.replace(' ','')}_{num}_{t}"
    if not n: return tag, "no file"
    c, e = run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-t", str(ln), "-i", PX.base + F[n]["id"], "-an", "-vf", "scale='if(gt(iw,ih),-2,1080)':'if(gt(iw,ih),1440,-2)':flags=lanczos,fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-movflags", "+faststart", str(OUT / f"{tag}.mp4")])
    return tag, e if c else "ok"
def still(w):
    day, num, t = w; is3 = len(day) == 4
    n = next((x for x in F if (re.match(rf"VID_2026{day}_\d+_00_{num}\.insv$", x) if is3 else x.startswith(f"DJI_2026{day}_{num}_D."))), None); tag = f"{'s' if is3 else 'd'}{day}_{num}_{t}"
    if not n: return tag, "no file"
    try:
        u = PX.base + F[n]["id"]
        if is3: np.save(OUT / f"{tag}.npy", ups(u, np.array([t, t + .03])))
        c, e = run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", u, *(["-filter_complex", "[0:v:0][0:v:1]hstack"] if is3 else []), "-frames:v", "1", "-q:v", "2", str(OUT / f"{tag}.jpg")])
        return tag, e if c else "ok"
    except Exception as ex: return tag, str(ex)[-120:]
s, k = int(sys.argv[2]), int(sys.argv[3])
if len(sys.argv) > 4 and sys.argv[4] == "stills":
    for w in json.load(open("bin/stills.json"))[s::k]: print(*still(w), flush=True)
    sys.exit()
jobs = [(g360, w) for w in json.load(open("bin/win360.json"))] + [(gdr, w) for w in json.load(open("bin/drone.json"))]
jobs = jobs[s::k]
with ThreadPoolExecutor(3) as ex: res = list(ex.map(lambda j: j[0](j[1]), jobs))
for r in res: print(*r, flush=True)
json.dump(res, open(OUT / f"res-{s}.json", "w")); print("MB read", PX.bytes >> 20)
