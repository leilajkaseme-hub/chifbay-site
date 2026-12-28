"""Insta360 X5 .insv files: level the horizon with the camera's own motion sensor, then film any view of the sphere.

A view = yaw (0 = first lens, + = right), pitch (+ = up), fov (degrees, width of the picture) and d, the kind of lens:
0 = normal flat lens, 1 = "tiny planet" lens. All four can move during the shot: [value at the start, value at the end].
"""
import os, struct, subprocess, urllib.request
import numpy as np, cv2

LENS = 200.0                                   # degrees covered by the side of one square lens picture
GYRO = np.radians(2000 / 32768)

def reader(src):
    if src.startswith("http"):
        def rd(a, n):
            q = urllib.request.Request(src, headers={"Range": f"bytes={a}-{a + n - 1}"})
            return urllib.request.urlopen(q, timeout=120).read()
        q = urllib.request.Request(src, headers={"Range": "bytes=0-15"})
        size = int(urllib.request.urlopen(q, timeout=120).headers["Content-Range"].split("/")[1])
        return rd, size
    f = open(src, "rb")
    return (lambda a, n: (f.seek(a), f.read(n))[1]), os.path.getsize(src)

def ups(src, times):
    """The 'up' direction seen by the camera (x right, y down, z = first lens) at each time of the video."""
    rd, size = reader(src)
    t = rd(size - 78, 78)
    if t[-32:] != b"8db42d694ccc418790edff439fe026bf": raise RuntimeError("no Insta360 data")
    base = size - struct.unpack("<I", t[38:42])[0]
    _, sz = struct.unpack("<HI", rd(size - 78, 6)); tab = rd(size - 78 - sz, sz); rec = {}
    for i in range(0, sz - 9, 10):
        a, _, s, o = struct.unpack("<BBII", tab[i:i + 10])
        if s: rec[a] = (base + o, s)
    o, s = rec[3]; n = s // 20
    q = lambda i: struct.unpack("<Q", rd(o + 20 * i, 8))[0]
    t0, t1 = q(0), q(n - 1); v0 = struct.unpack("<I", rd(rec[9][0], 4))[0] * 1000; rate = (n - 1) / ((t1 - t0) / 1e6)
    a = int(max(0, ((v0 - t0) / 1e6 + times[0] - 8) * rate)); b = int(min(n, ((v0 - t0) / 1e6 + times[-1] + 8) * rate))
    r = np.frombuffer(rd(o + 20 * a, 20 * (b - a)), dtype=np.dtype([("t", "<u8"), ("v", "<u2", (6,))]))
    ts = (r["t"].astype(float) - v0) / 1e6; v = r["v"].astype(float) - 32768
    acc = v[:, [2, 0, 1]]; gyr = v[:, [5, 3, 4]] * GYRO
    k = max(1, int(rate / 100)); m = len(ts) // k                      # 100 samples a second are enough
    mean = lambda x: x[:m * k].reshape(m, k, -1).mean(1)
    ts, acc, gyr = mean(ts[:, None])[:, 0], mean(acc), mean(gyr); dt = np.median(np.diff(ts))
    acc /= np.linalg.norm(acc, axis=1)[:, None]
    def fuse(order, sign):
        g = acc[order[:200]].mean(0); g /= np.linalg.norm(g); out = np.zeros_like(acc)
        for i in order:
            g = g - np.cross(gyr[i], g) * dt * sign + (acc[i] - g) * dt / 4.0
            g /= np.linalg.norm(g); out[i] = g
        return out
    idx = np.arange(m); g = fuse(idx, 1) + fuse(idx[::-1], -1)
    g /= np.linalg.norm(g, axis=1)[:, None]
    return np.stack([np.interp(times, ts, g[:, i]) for i in range(3)], 1)

def basis(up):
    """Level frame -> camera frame (columns: right, down, forward of the level frame)."""
    up = up / np.linalg.norm(up); f = np.array([0, 0, 1.0]) - up * up[2]; f /= np.linalg.norm(f)
    return np.stack([np.cross(-up, f), -up, f], 1)

def rays(w, h, fov, d, lift=0.0, side=0.0):
    # lift: share of the height the picture is moved up (the phone title hides the lower half); side: share of the width moved right
    half = np.radians(fov / 2); edge = (d + 1) * np.sin(half) / (d + np.cos(half))
    x = (np.arange(w) + .5 - w / 2 - side * w) / (w / 2) * edge; y = (np.arange(h) + .5 - h / 2 + lift * h) / (w / 2) * edge
    X, Y = np.meshgrid(x, y); r = np.hypot(X, Y) + 1e-9; a = r / (d + 1)
    th = np.arcsin(np.clip(a * d / np.sqrt(1 + a * a), -1, 1)) + np.arctan(a); s = np.sin(th) / r
    return np.stack([X * s, Y * s, np.cos(th)], -1)

def view_matrix(yaw, pitch, roll):
    y, p, r = np.radians([yaw, pitch, roll])
    Ry = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]])
    Rx = np.array([[1, 0, 0], [0, np.cos(p), -np.sin(p)], [0, np.sin(p), np.cos(p)]])
    Rz = np.array([[np.cos(r), -np.sin(r), 0], [np.sin(r), np.cos(r), 0], [0, 0, 1]])
    return Ry @ Rx @ Rz

class Sphere:
    """Two square lens pictures side by side (BGR) -> flat views."""
    def __init__(self, side): self.s = side; self.gain = None
    def match(self, img):
        """The two lenses do not have the same brightness: measure both along the seam, all around."""
        n = 72; az = np.linspace(0, 2 * np.pi, n, endpoint=False); acc = []
        small = cv2.GaussianBlur(cv2.resize(img, (800, 400), interpolation=cv2.INTER_AREA), (0, 0), 3).astype(np.float32); s = 400
        for th in np.radians([86, 88, 90, 92, 94]):
            x, y, z = np.sin(th) * np.cos(az), np.sin(th) * np.sin(az), np.full(n, np.cos(th))
            (u0, v0), (u1, v1) = self.uv(x, y, z, 400)
            p = lambda u, v: cv2.remap(small, u.astype(np.float32)[None], v.astype(np.float32)[None], cv2.INTER_LINEAR)[0]
            acc.append(np.log((p(u1, v1) + 6) / (p(u0, v0) + 6)))
        g = np.median(acc, 0); k = np.exp(-.5 * (np.arange(-12, 13) / 5) ** 2); k /= k.sum()
        g = np.stack([np.convolve(np.r_[g[-12:, c], g[:, c], g[:12, c]], k, "valid") for c in range(3)], 1)
        g = np.clip(g, -.7, .7).astype(np.float32); self.gain = g if self.gain is None else self.gain * .9 + g * .1
    @staticmethod
    def uv(x, y, z, s):
        h = np.sqrt(x * x + y * y) + 1e-9; out = []
        for sg, off in ((1, 0), (-1, s)):
            r = np.degrees(np.arctan2(h, sg * z)) / LENS * s / h
            out.append((off + s / 2 + sg * x * r - .5, s / 2 + y * r - .5))
        return out
    def view(self, img, w, h, R, fov, d, lift=0.0, side=0.0):
        q = 4; D = rays(w // q + 1, h // q + 1, fov, d, lift, side) @ R.T; s = self.s
        x, y, z = D[..., 0], D[..., 1], D[..., 2]
        up = lambda m: cv2.resize(m.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR)
        th = np.degrees(np.arccos(np.clip(z, -1, 1))); az = np.mod(np.arctan2(y, x), 2 * np.pi) / (2 * np.pi) * 72
        i = az.astype(int) % 72; f = (az - np.floor(az))[..., None]; g = self.gain[i] * (1 - f) + self.gain[(i + 1) % 72] * f
        ramp = lambda t: np.clip((t - 45) / 45, 0, 1) ** 1.5
        T = up(th); lo, hi = th.min(), th.max(); parts = []
        (u0, v0), (u1, v1) = self.uv(x, y, z, s)
        for u, v, used, gg in ((u0, v0, lo < 93, .5 * g * ramp(th)[..., None]), (u1, v1, hi > 87, -.5 * g * ramp(180 - th)[..., None])):
            if not used: parts.append(None); continue
            p = cv2.remap(img, up(u), up(v), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
            parts.append(p * cv2.resize(np.exp(gg).astype(np.float32), (w, h)))
        if parts[1] is None: o = parts[0]
        elif parts[0] is None: o = parts[1]
        else:
            b = np.clip((T - 87.5) / 5, 0, 1)[..., None]; b = b * b * (3 - 2 * b); o = parts[0] * (1 - b) + parts[1] * b
        return np.clip(o, 0, 255).astype(np.uint8)

ease = lambda u: u * u * (3 - 2 * u)
def at(v, u):
    """A value that may move: 5, or [start, end], or [start, middle, end]."""
    if not isinstance(v, (list, tuple)): return float(v)
    n = len(v) - 1; i = min(n - 1, int(u * n)); return v[i] + (v[i + 1] - v[i]) * ease(u * n - i)
