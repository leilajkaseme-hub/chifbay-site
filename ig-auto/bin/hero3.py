#!/usr/bin/env python3
"""Render the clips of clips.json that this robot can read.  python3 hero3.py film <shard> <shards> [id,id,...]"""
import json, os, re, sys
from pathlib import Path
sys.path.insert(0, "bin")
from drive_proxy import Proxy
import film360, film_drone
OUT = Path("scan-out"); OUT.mkdir(exist_ok=True)
cfg = json.load(open(os.environ["DRIVE_URLS"])); PX = Proxy(cfg); F = cfg["files"]
FINAL = len(sys.argv) > 4 and sys.argv[4] == "final"
if FINAL: sys.argv = sys.argv[:4]
C = [c for c in json.load(open("bin/final.json"))["clips"] if c["kind"] == "360"] if FINAL else json.load(open("bin/clips.json")); ids = sys.argv[4].split(",") if len(sys.argv) > 4 else None
C = [c for c in C if (c["id"] in ids if ids else not c.get("local"))]
s, k = int(sys.argv[2]), int(sys.argv[3])
for c in C[s::k]:
    try:
        if c["kind"] == "360": n = next(x for x in F if re.match(rf"VID_2026{c['day']}_\d+_00_{c['num']}\.insv$", x)); r = film360.film(PX.base + F[n]["id"], c, OUT, **(dict(side=3840, wide=(1920, 1080), tall=(1080, 1920), crf=13) if FINAL else {}))
        else: n = next(x for x in F if (x.startswith(f"DJI_2026{c['day']}_{c['num']}_D.") if c["num"] else x.startswith(c["day"] + "."))); r = film_drone.film(PX.base + F[n]["id"], c, OUT)
        print("CLIP", c["id"], r, flush=True)
    except Exception as e: print("CLIP", c["id"], "FAIL", repr(e)[-200:], flush=True)
