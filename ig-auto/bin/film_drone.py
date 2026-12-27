"""One drone (or phone) moment in two formats: wide 16:9, and 9:16 with a crop that follows the boat or the people."""
import json, os, pathlib, subprocess, tempfile
import numpy as np
_model = None
def run(c):
    r = subprocess.run(c, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr[-200:])
    return r.stdout
def path_of(mezz, w, h, fps=4):
    """Where the subject is, 0..1 of the width, 4 times a second, smooth and slow."""
    global _model
    if _model is None:
        from ultralytics import YOLO
        _model = YOLO("yolo11s.pt")
    with tempfile.TemporaryDirectory() as td:
        run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", mezz, "-vf", f"fps={fps},scale=960:-2", "-q:v", "3", f"{td}/%03d.jpg"])
        res = _model([str(p) for p in sorted(pathlib.Path(td).glob("*.jpg"))], classes=[0, 8], conf=.2, verbose=False, imgsz=960)
    xs = []
    for r in res:
        b = [(int(c), *[float(q) / r.orig_shape[1] for q in (x[0], x[2])], float((x[2] - x[0]) * (x[3] - x[1]))) for x, c in zip(r.boxes.xyxy, r.boxes.cls)]
        boats = [q for q in b if q[0] == 8] or [q for q in b if q[0] == 0]
        if not boats: xs.append(None); continue
        m = max(boats, key=lambda q: q[3]); ppl = [(q[1] + q[2]) / 2 for q in b if q[0] == 0 and m[1] - .03 <= (q[1] + q[2]) / 2 <= m[2] + .03]
        c = (m[1] + m[2]) / 2
        xs.append(.45 * c + .55 * float(np.mean(ppl)) if ppl and m[2] - m[1] > .3 else c)      # a boat wider than the crop: lean to the people
    known = [i for i, x in enumerate(xs) if x is not None]
    if len(known) < max(2, len(xs) // 4): return None
    x = np.interp(np.arange(len(xs)), known, [xs[i] for i in known]); k = np.hanning(9)[1:-1]; k /= k.sum()
    x = np.convolve(np.pad(x, 3, mode="edge"), k, "valid"); return [(i / fps, float(q)) for i, q in enumerate(x)]
def film(src, clip, out, offset=None, pre=()):
    """offset: start inside src when it is already a short piece."""
    st = clip["start"] if offset is None else offset; td = tempfile.mkdtemp(); m = f"{td}/m.mp4"
    run(["ffmpeg", "-nostdin", "-v", "error", "-y", *pre, "-ss", str(st), "-t", str(clip["len"]), "-i", src, "-an", "-vf",
         "scale='if(gt(iw,ih),-2,1080)':'if(gt(iw,ih),1440,-2)':flags=lanczos,fps=30,format=yuv420p,setsar=1", "-c:v", "libx264", "-preset", "veryfast", "-crf", "15", m])
    w, h = map(int, run(["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", m]).strip().split(",")[:2])
    enc = ["-an", "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]; note = ""
    if w > h: run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", m, "-vf", "scale=1280:720:flags=lanczos", *enc, f"{out}/{clip['id']}-h.mp4"])
    if w <= h: vf = "crop=iw:iw*16/9,scale=720:1280:flags=lanczos"
    else:
        cw = h * 9 / 16; x = clip.get("x", "track"); L = clip["len"]
        p = path_of(m, w, h) if x == "track" else [(L * i / (len(x) - 1), q) for i, q in enumerate(x)]
        if not p: p = [(0, .5), (L, .5)]; note = "no subject found, centre crop"
        lo = [(t, min(w - cw, max(0, q * w - cw / 2))) for t, q in p]; e = f"{lo[-1][1]:.1f}"
        for (a, x0), (b, x1) in reversed(list(zip(lo, lo[1:]))): e = f"if(lt(t,{b:.2f}),{x0:.1f}+({x1 - x0:.1f})*(t-{a:.2f})/{b - a:.2f},{e})"
        vf = f"crop={int(cw) // 2 * 2}:{h}:'{e}':0,scale=720:1280:flags=lanczos"
    run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", m, "-vf", vf, *enc, f"{out}/{clip['id']}-v.mp4"]); os.remove(m); return note or "ok"
