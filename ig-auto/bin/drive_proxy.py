"""A small local server between ffmpeg and the Drive: every read is a bounded piece (4 MB), kept in memory.
Why: ffmpeg asks for "from here to the end", and Google counts the whole file each time against the file's daily
limit (27 Dec 2026: "downloadQuotaExceeded" after a few jumps in one file). Bounded pieces count only what is read."""
import http.server, os, re, threading, time, urllib.error, urllib.request
from collections import OrderedDict

PIECE = int(os.environ.get("PIECE_MB", "4")) << 20
class Proxy:
    def __init__(self, cfg):
        self.tok, self.files = cfg["token"], {f["id"]: f for f in cfg["files"].values()}
        self.cache, self.lock, self.locks, self.bytes = OrderedDict(), threading.Lock(), {}, 0
        outer = self
        class H(http.server.BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            def log_message(self, *a): pass
            def do_GET(self):
                f = outer.files.get(self.path.strip("/"))
                if not f: return self.send_error(404)
                size = f["size"]; m = re.match(r"bytes=(\d+)-(\d*)", self.headers.get("Range") or "bytes=0-")
                a = int(m[1]); b = min(size - 1, int(m[2]) if m[2] else size - 1)
                if a >= size: return self.send_error(416)
                try: first = outer.piece(f["id"], a // PIECE, size)
                except Exception as e: return self.send_error(503, str(e)[:80])
                self.send_response(206); self.send_header("Content-Range", f"bytes {a}-{b}/{size}")
                self.send_header("Content-Length", str(b - a + 1)); self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Type", "video/mp4"); self.end_headers()
                pos = a
                try:
                    while pos <= b:
                        i = pos // PIECE; d = first if pos == a else outer.piece(f["id"], i, size)
                        s = pos - i * PIECE; chunk = d[s:s + b - pos + 1]
                        self.wfile.write(chunk); pos += len(chunk)
                except Exception: self.close_connection = True
        self.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); self.srv.daemon_threads = True
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.srv.server_port}/"
    def piece(self, fid, i, size):
        k = (fid, i)
        with self.lock:
            if k in self.cache: self.cache.move_to_end(k); return self.cache[k]
            lk = self.locks.setdefault(k, threading.Lock())
        with lk:
            with self.lock:
                if k in self.cache: return self.cache[k]
            a, b = i * PIECE, min(size, (i + 1) * PIECE) - 1
            for n in range(5):
                try:
                    rq = urllib.request.Request(f"https://www.googleapis.com/drive/v3/files/{fid}?alt=media&supportsAllDrives=true",
                                                headers={"Authorization": f"Bearer {self.tok}", "Range": f"bytes={a}-{b}"})
                    d = urllib.request.urlopen(rq, timeout=60).read(); break
                except urllib.error.HTTPError as e:
                    body = e.read().decode(errors="replace")
                    if "downloadQuotaExceeded" in body: raise RuntimeError("quota")
                    if n == 4: raise RuntimeError(f"http {e.code}")
                except Exception:
                    if n == 4: raise
                time.sleep(1.5 * 2 ** n)
            with self.lock:
                self.bytes += len(d); self.cache[k] = d
                while len(self.cache) * PIECE > 1200 << 20: self.cache.popitem(last=False)
            return d
