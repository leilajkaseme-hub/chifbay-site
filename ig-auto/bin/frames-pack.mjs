#!/usr/bin/env node
/**
 * Builds a "pack" of the whole Drive PUBLISH folder for choosing stories by eye
 * (Theo, 6 Dec 2026: the best moments are picked by hand, photos and still
 * frames are remade with ChatGPT, then checked one by one).
 *
 * For every video: a frame every few seconds (Insta360 .insv: both lenses made
 * flat), saved small, plus one contact sheet with the time under each frame.
 * For every photo: a small copy. Plus manifest.json: Drive path, id, trip day,
 * duration, size, and the frame times, so a pick can be cut later at full size
 * from the original.
 *
 * Videos are never downloaded whole: ffmpeg seeks inside the Drive file over
 * HTTP (range requests), a few MB per frame. Runs in GitHub Actions
 * (ig-auto-frames-pack.yml); the pack is a workflow artifact, never committed
 * (this repo is public).
 *
 *   GOOGLE_SERVICE_ACCOUNT_JSON, DRIVE_PUBLISH_FOLDER_ID   same as drive-sync
 *   PACK_DIR      where to write (default ./pack)
 *   PACK_EVERY    seconds between frames (default 3)
 *   PACK_MAX      most frames per video (default 30)
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";

const OUT = path.resolve(process.env.PACK_DIR || "pack");
const EVERY = Number(process.env.PACK_EVERY || 3);
const MAX = Number(process.env.PACK_MAX || 30);
const FRAME = 540;                 // long side of a saved frame
const TILE = 300;                  // long side of a frame on the contact sheet

function need(name) {
  const v = process.env[name];
  if (!v) { console.error(`missing ${name}`); process.exit(1); }
  return v;
}

// ------------------------------------------------------------- auth (as drive-sync)
async function accessToken() {
  const key = JSON.parse(need("GOOGLE_SERVICE_ACCOUNT_JSON"));
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({
    iss: key.client_email, scope: "https://www.googleapis.com/auth/drive.readonly",
    aud: "https://oauth2.googleapis.com/token", exp: now + 3600, iat: now,
  });
  const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  const json = await res.json();
  if (!json.access_token) throw new Error(`no access token: ${JSON.stringify(json).slice(0, 300)}`);
  return json.access_token;
}
let cached = { value: "", at: 0 };
async function token() {
  if (!cached.value || Date.now() - cached.at > 45 * 60_000) cached = { value: await accessToken(), at: Date.now() };
  return cached.value;
}

async function listFolder(folderId) {
  const files = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields: "nextPageToken, files(id, name, mimeType, size, modifiedTime)",
      pageSize: "200", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`,
      { headers: { authorization: `Bearer ${await token()}` } });
    if (!res.ok) throw new Error(`drive list ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const json = await res.json();
    files.push(...(json.files || []));
    pageToken = json.nextPageToken || "";
  } while (pageToken);
  return files;
}

/** Every file under the folder, with its path ("Oct 30, 26/360 videos/x.insv"). */
async function walk(folderId, prefix = "") {
  const out = [];
  for (const f of await listFolder(folderId)) {
    const p = prefix ? `${prefix}/${f.name}` : f.name;
    if (f.mimeType === "application/vnd.google-apps.folder") out.push(...await walk(f.id, p));
    else out.push({ ...f, path: p });
  }
  return out;
}

const mediaUrl = (id) => `https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`;
const slug = (s) => s.toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
// .lrv / .lrf are the cameras' low-quality preview copies of a video: left out.
const isVideo = (f) => !/\.(lrv|lrf)$/i.test(f.name) && (/^video\//.test(f.mimeType) || /\.(insv|mp4|mov)$/i.test(f.name));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Drive answers 403 / 429 when a burst of requests goes too fast: wait and try again (30 s, 60 s, 120 s, 240 s). */
const BUSY = /\b(403|429|500|502|503)\b/;
async function retry(what, fn) {
  for (let k = 0; ; k++) {
    try { return await fn(); } catch (err) {
      if (k >= 4 || !BUSY.test(err.message)) throw err;
      console.log(`  ${what}: ${err.message.slice(-60)}, waiting ${30 * 2 ** k} s`);
      await sleep(30_000 * 2 ** k);
    }
  }
}
const isPhoto = (f) => /^image\/(jpeg|heic|heif)$/.test(f.mimeType) || /\.(jpe?g|heic)$/i.test(f.name);

async function probe(id) {
  const r = spawnSync("ffprobe", ["-v", "error", "-headers", `Authorization: Bearer ${await token()}\r\n`,
    "-show_entries", "stream=index,codec_type,width,height,duration:stream_side_data=rotation:format=duration",
    "-of", "json", mediaUrl(id)], { encoding: "utf8", timeout: 120_000 });
  if (r.status !== 0) throw new Error(`ffprobe: ${(r.stderr || "").trim().split("\n").pop()}`);
  const j = JSON.parse(r.stdout);
  // Insta360 files often carry no container duration: take the stream's.
  if (!Number(j.format?.duration)) {
    const d = (j.streams || []).map((x) => Number(x.duration)).find((x) => x > 0);
    if (d) j.format = { ...j.format, duration: d };
  }
  return j;
}

/** One frame at time t, small, as JPEG. lens = stream index for an .insv (made flat), else null. */
async function frameAt(id, t, lens, dest) {
  const vf = lens === null
    ? `scale='if(gt(iw,ih),${FRAME},-2)':'if(gt(iw,ih),-2,${FRAME})'`
    : `v360=fisheye:flat:ih_fov=193:iv_fov=193:h_fov=75:v_fov=110:w=304:h=540`;
  const args = ["-nostdin", "-v", "error", "-y", "-headers", `Authorization: Bearer ${await token()}\r\n`,
    "-ss", String(t), "-i", mediaUrl(id), ...(lens === null ? [] : ["-map", `0:v:${lens}`]),
    "-frames:v", "1", "-vf", vf, "-q:v", "5", dest];
  const r = spawnSync("ffmpeg", args, { encoding: "utf8", timeout: 180_000 });
  if (r.status !== 0 && BUSY.test(r.stderr || "")) throw new Error(`frame: ${(r.stderr || "").trim().split("\n").pop()}`);
  return r.status === 0 && fs.existsSync(dest);
}

/** Contact sheet: frames in a grid, the label (time, lens) under each. */
async function sheet(frames, dest) {
  const cols = 6, cellW = TILE, cellH = TILE + 28;
  const tiles = [];
  for (const [i, f] of frames.entries()) {
    const img = await sharp(f.file).resize(TILE, TILE, { fit: "inside" }).toBuffer();
    const meta = await sharp(img).metadata();
    const x = (i % cols) * cellW, y = Math.floor(i / cols) * cellH;
    tiles.push({ input: img, left: x + Math.floor((TILE - meta.width) / 2), top: y });
    const svg = `<svg width="${cellW}" height="28"><text x="6" y="20" font-family="DejaVu Sans" font-size="18" fill="#ffd000">${f.label}</text></svg>`;
    tiles.push({ input: Buffer.from(svg), left: x, top: y + TILE });
  }
  const rows = Math.ceil(frames.length / cols);
  await sharp({ create: { width: cols * cellW, height: rows * cellH, channels: 3, background: "#000" } })
    .composite(tiles).jpeg({ quality: 78 }).toFile(dest);
}

async function photo(f, dest) {
  const res = await fetch(mediaUrl(f.id), { headers: { authorization: `Bearer ${await token()}` } });
  if (!res.ok) throw new Error(`download ${res.status}`);
  let buf = Buffer.from(await res.arrayBuffer());
  if (/hei[cf]$/i.test(f.mimeType) || /\.heic$/i.test(f.name)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "heic-"));
    try {
      fs.writeFileSync(path.join(dir, "in.heic"), buf);
      const r = spawnSync("heif-dec", ["-q", "90", path.join(dir, "in.heic"), path.join(dir, "out.jpg")], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`heif-dec: ${(r.stderr || "").trim().split("\n").pop()}`);
      buf = fs.readFileSync(path.join(dir, "out.jpg"));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  const out = await sharp(buf).rotate().resize(1280, 1280, { fit: "inside" }).jpeg({ quality: 80 }).toFile(dest);
  return { width: out.width, height: out.height };
}

async function main() {
  const root = need("DRIVE_PUBLISH_FOLDER_ID");
  for (const d of ["frames", "sheets", "photos"]) fs.mkdirSync(path.join(OUT, d), { recursive: true });
  const all = await walk(root);
  const videos = all.filter(isVideo), photos = all.filter((f) => !isVideo(f) && isPhoto(f));
  console.log(`${all.length} files: ${videos.length} videos, ${photos.length} photos`);
  // Resume: a pack from an earlier run (PACK_DIR already holds it) keeps what it has, only the rest is made.
  const old = fs.existsSync(path.join(OUT, "manifest.json")) ? JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8")) : null;
  const manifest = { built: new Date().toISOString(), every_seconds: EVERY, videos: old?.videos ?? [], photos: old?.photos ?? [], failed: [] };
  const done = new Set([...manifest.videos, ...manifest.photos].map((x) => x.drive_id));
  const used = new Set([...manifest.videos, ...manifest.photos].map((x) => x.key));
  let blocked = 0;   // items Drive refused even after waiting; 3 = stop, the rest is made by a resumed run
  if (old) console.log(`resuming: ${done.size} already in the pack`);
  const uniq = (s) => { let k = s, n = 2; while (used.has(k)) k = `${s}-${n++}`; used.add(k); return k; };

  for (const [n, v] of videos.entries()) {
    const key = uniq(slug(v.name));
    try {
      if (done.has(v.id)) continue;
      const p = await retry("probe", () => probe(v.id));
      const dur = Number(p.format?.duration || 0);
      const vs = (p.streams || []).filter((s) => s.codec_type === "video");
      if (!dur || !vs.length) throw new Error("no duration or no video stream");
      const insv = /\.insv$/i.test(v.name);
      const lenses = insv ? vs.slice(0, 2).map((_, i) => i) : [null];
      const count = Math.max(1, Math.min(MAX, Math.floor(dur / EVERY)));
      const times = Array.from({ length: count }, (_, i) => +((dur * (i + 0.5)) / count).toFixed(1));
      fs.mkdirSync(path.join(OUT, "frames", key), { recursive: true });
      const frames = [];
      for (const t of times) for (const lens of lenses) {
        const name = `t${t.toFixed(1).padStart(6, "0")}${lens === null ? "" : `-lens${lens}`}.jpg`;
        const file = path.join(OUT, "frames", key, name);
        if (await retry("frame", () => frameAt(v.id, t, lens, file))) {
          frames.push({ file, rel: `frames/${key}/${name}`, t, lens, label: `${t.toFixed(1)}s${lens === null ? "" : ` L${lens}`}` });
        }
      }
      if (!frames.length) throw new Error("no frame could be read");
      await sheet(frames, path.join(OUT, "sheets", `${key}.jpg`));
      manifest.videos.push({
        key, name: v.name, drive_path: v.path, drive_id: v.id, trip_day: v.path.split("/")[0],
        duration: +dur.toFixed(1), width: vs[0].width, height: vs[0].height, insv,
        sheet: `sheets/${key}.jpg`, frames: frames.map(({ rel, t, lens }) => ({ file: rel, t, lens })),
      });
      console.log(`[${n + 1}/${videos.length}] ${v.path}: ${frames.length} frames`);
    } catch (err) {
      if (BUSY.test(err.message) && ++blocked >= 3) { console.log("Drive keeps refusing: stopping, resume later"); break; }
      manifest.failed.push({ name: v.name, drive_path: v.path, why: err.message });
      console.log(`[${n + 1}/${videos.length}] FAILED ${v.path}: ${err.message}`);
    }
  }

  for (const [n, f] of photos.entries()) {
    const key = uniq(slug(f.name));
    try {
      if (done.has(f.id)) continue;
      const size = await retry("photo", () => photo(f, path.join(OUT, "photos", `${key}.jpg`)));
      manifest.photos.push({ key, name: f.name, drive_path: f.path, drive_id: f.id, trip_day: f.path.split("/")[0],
        file: `photos/${key}.jpg`, ...size });
    } catch (err) {
      if (BUSY.test(err.message) && ++blocked >= 3) { console.log("Drive keeps refusing: stopping, resume later"); break; }
      manifest.failed.push({ name: f.name, drive_path: f.path, why: err.message });
      console.log(`photo FAILED ${f.path}: ${err.message}`);
    }
    if ((n + 1) % 50 === 0) console.log(`photos ${n + 1}/${photos.length}`);
  }

  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1));
  console.log(`pack: ${manifest.videos.length} videos, ${manifest.photos.length} photos, ${manifest.failed.length} failed`);
}

main().catch((err) => { console.error(err); process.exit(1); });
