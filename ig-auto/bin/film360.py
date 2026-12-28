"""Film a moment of a 360 file twice in one read: a wide picture (16:9) and a phone picture (9:16)."""
import json, subprocess, sys
import numpy as np
from sphere import Sphere, at, basis, ups, view_matrix

def film(src, clip, out, side=2880, wide=(1280, 720), tall=(720, 1280), crf=20, hw=False, fps=30, seg=None):
    """clip: {id, start, len, h:{yaw,pitch,fov,d,roll}, v:{...}}. Writes <out>/<id>-h.mp4 and <id>-v.mp4."""
    n = int(clip["len"] * fps); tt = clip["start"] + np.arange(n) / fps; st = clip["start"]
    if seg: up = np.stack([np.interp(tt, seg[1][:, 0], seg[1][:, i]) for i in (1, 2, 3)], 1); st -= seg[0]      # a short local piece: (its first second, its level data)
    else: up = ups(src, tt)
    dec = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", *(["-hwaccel", "videotoolbox"] if hw else []), "-ss", str(st), "-t", str(clip["len"] + .3), "-i", src,
        "-filter_complex", f"[0:v:0][0:v:1]hstack,fps={fps},scale={2 * side}:{side}:flags=bicubic", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    enc = {}
    for k, (w, h) in (("h", wide), ("v", tall)):
        if k in clip:
            enc[k] = (w, h, subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", str(fps), "-i", "-",
                "-vf", "unsharp=5:5:0.4,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-movflags", "+faststart", f"{out}/{clip['id']}-{k}.mp4"], stdin=subprocess.PIPE))
    s = Sphere(side); size = side * side * 6; done = 0
    for i in range(n):
        b = dec.stdout.read(size)
        if len(b) < size: break
        img = np.frombuffer(b, np.uint8).reshape(side, 2 * side, 3)
        if i % 5 == 0: s.match(img)
        R = basis(up[i]); u = i / max(1, n - 1)
        for k, (w, h, p) in enc.items():
            c = clip[k]; g = lambda name, dflt: at(c.get(name, dflt), u)
            p.stdin.write(s.view(img, w, h, R @ view_matrix(g("yaw", 0), g("pitch", 0), g("roll", 0)), g("fov", 95), g("d", 0), g("lift", 0), g("side", 0)).tobytes())
        done += 1
    dec.stdout.close(); dec.wait()
    for w, h, p in enc.values(): p.stdin.close(); p.wait()
    if done < n * .8: raise RuntimeError(f"{clip['id']}: only {done} of {n} frames")
    return done
