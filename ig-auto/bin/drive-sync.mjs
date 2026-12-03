#!/usr/bin/env node
/**
 * drive-sync.mjs — pull new photos out of the Google Drive "publish" folder
 * and drop them into the photo library ig-auto already draws from.
 *
 * WHY IT WORKS THIS WAY
 * ---------------------
 * The brief was "a new photo in the Drive folder gets posted the next day".
 * The obvious build is a second poster that watches Drive and publishes. That
 * would be the wrong build: ig-auto already posts one feed carousel and one
 * story a day, and a second publisher racing it means two posts some days,
 * none on others, and two places to debug when Instagram changes something.
 *
 * So this does not post anything. It only adds files to the library. The
 * existing chain then does the rest, unchanged:
 *
 *     05:00 UTC   top-up   reads library_dirs, builds the queue
 *     10:00 UTC   post     publishes the oldest queued carousel
 *     17:00 UTC   story
 *
 * Drop a photo in Drive today, it is in the queue at 05:00 tomorrow and posted
 * at 10:00. "The next day, at a fixed hour" falls out of the schedule that is
 * already there, and every guard ig-auto has — the daily lock, the catch-up
 * runs, the heartbeat — protects it for free.
 *
 * This job is allowed to fail. Like top-up, it fills a buffer; the queue holds
 * about 12 days, so a broken sync is a problem to fix this week, not tonight.
 *
 * AUTH
 * ----
 * A Google service account, because it is the only Drive credential that never
 * expires and needs no human to re-consent. Setup is in DRIVE-PUBLISH.md; the
 * whole of it is "create the account, share the folder with its address".
 * The JWT is signed with node:crypto — no npm packages, matching the rest of
 * this folder, so there is no dependency that can break a publishing path.
 *
 * Read-only scope. This never writes to Drive and never deletes anything: the
 * folder is the user's, and a sync job that can delete photos is a sync job
 * that will one day delete photos.
 *
 * RUN
 * ---
 *   node bin/drive-sync.mjs --check     list what is new, download nothing
 *   node bin/drive-sync.mjs
 *
 * Env:
 *   GOOGLE_SERVICE_ACCOUNT_JSON   the service account key, whole JSON
 *   DRIVE_PUBLISH_FOLDER_ID       the folder id from its URL
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripMetadata } from "../lib/strip-metadata.mjs";

import os from "node:os";
import { spawnSync } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { cutClips, hasFfmpeg, loadReels, saveReels } from "../lib/reels.mjs";

/** Videos become Reels. Raw 360 files (.lrv/.insv) are dual fisheye and need a
 *  person to frame them, so they are left alone; so is anything over 2.5 GB. */
const VIDEO_RE = /^video\//;
// .lrv is the camera's low-res proxy and .insp a 360 photo: never cut.
// .insv (Insta360 video) IS cut: each lens is first turned into a flat 9:16 view.
const RAW_360 = /\.(lrv|insp)$/i;
const INSV = /\.insv$/i;
const isVideo = (f) => (VIDEO_RE.test(f.mimeType) || INSV.test(f.name)) && !RAW_360.test(f.name);
// The runner has about 14 GB free: the download plus a flat copy must fit.
const MAX_VIDEO_BYTES = 6 * 1024 ** 3;
// One run cuts a few videos, not the whole backlog: about 2 clips a video, so
// the site (near the 1 GB Pages limit) grows by tens of MB a day, not by GBs.
const MAX_VIDEOS_PER_RUN = Number(process.env.DRIVE_MAX_VIDEOS || 10);
const VIDEO_BUDGET_MS = Number(process.env.DRIVE_VIDEO_MINUTES || 40) * 60_000;
// Bumped when the cutting rules change: videos that gave 0 clips under older
// rules (short phone clips) get one more try.
const CUT_RULES = 2;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IG_AUTO = path.resolve(HERE, "..");
const SITE = path.resolve(IG_AUTO, "..");

/** config.library_dirs is resolved from the SITE root, not from ig-auto, so the
 *  photos have to land in site/social-drive for the top-up to see them.
 *  bin/check-library.mjs is the thing that says so out loud — run it after any
 *  change here. It also refuses any directory outside the repo, because
 *  GitHub Actions only ever sees what is committed. */
const DEST = path.join(SITE, "social-drive");

/** The 9:16 album. Theo keeps a stories subfolder inside PUBLISH; its crops are
 *  the only thing stories are allowed to use, and the feed uses everything at
 *  the root. Matched on the name containing "stor" so renaming it to "Stories"
 *  or "stories 9x16" in Drive does not silently break the split. */
const STORY_DEST = path.join(SITE, "story-9x16");
const STORY_FOLDER = /stor/i;

/** Mirror, not append.
 *
 *  This job used to only ever add. A photo pulled once stayed in the library
 *  for ever, so removing it from Drive changed nothing and it kept coming round
 *  in the feed. That is exactly what happened with the wine board and the sun
 *  cream flat lay: taken out of PUBLISH, still posted.
 *
 *  So a file whose Drive id has left the folder is now deleted from the repo
 *  copy. Nothing is ever deleted from Drive; the scope is still read only.
 *
 *  The guard matters more than the feature. files.list on a folder whose share
 *  was revoked returns an empty list rather than an error, and an empty list
 *  would wipe the whole library. So a run that wants to remove more than half
 *  of what it holds refuses and says so, unless --prune-all is passed by hand. */
const PRUNE_ALL = process.argv.includes("--prune-all");

/** State stays with ig-auto: it is this job's bookkeeping, not site content. */
const STATE = path.join(IG_AUTO, "drive-state.json");
const CHECK = process.argv.includes("--check");

/** Drive hands back its own mime types; only still images belong in the feed.
 *  A video dropped in the folder is reported and skipped rather than silently
 *  ignored, because silence is how the ig-auto outage went unnoticed for four
 *  days. */
const IMAGE_MIME = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".jpg",   // iPhone photos: converted to JPG on pull (heicToJpg)
  "image/heif": ".jpg",
};
const HEIF = /^image\/hei[cf]$/;

function need(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`missing ${name} — see ig-auto/DRIVE-PUBLISH.md`);
    process.exit(1);
  }
  return v;
}

// ------------------------------------------------------------------- auth
/** Service-account JWT, signed locally, swapped for an access token. This is
 *  the whole OAuth dance for a service account: no refresh token, no consent
 *  screen, nothing that expires on a 60-day clock. */
async function accessToken() {
  const key = JSON.parse(need("GOOGLE_SERVICE_ACCOUNT_JSON"));
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

  const unsigned =
    b64({ alg: "RS256", typ: "JWT" }) + "." +
    b64({
      iss: key.client_email,
      scope: "https://www.googleapis.com/auth/drive.readonly",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    });

  const sig = crypto.createSign("RSA-SHA256").update(unsigned)
    .sign(key.private_key, "base64url");

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${sig}`,
    }),
  });
  const json = await res.json();
  if (!json.access_token) {
    // The usual cause is the folder never being shared with the service
    // account, which fails here rather than at list time. Say so.
    throw new Error(`no access token: ${JSON.stringify(json).slice(0, 300)}`);
  }
  return json.access_token;
}

/** The access token for every Drive call. A token lives 1 hour and a long
 *  video run lasts several, so a new one is taken after 45 minutes
 *  (a 5 hour run on 3 Dec 2026 got 401 on every video after the first hour). */
let cached = { value: "", at: 0 };
async function bearer() {
  if (!cached.value || Date.now() - cached.at > 45 * 60_000) {
    cached = { value: await accessToken(), at: Date.now() };
  }
  return `Bearer ${cached.value}`;
}

// ------------------------------------------------------------------- drive
/** Prove the folder is actually reachable BEFORE listing it.
 *
 *  files.list on a folder the service account cannot see does not fail — it
 *  returns an empty list, exactly like a folder with nothing in it. So a share
 *  that was never granted, or an id typed wrong, would log
 *  "0 file(s), 0 image(s), 0 new" every morning forever and look healthy.
 *  This project has already lost weeks twice to a job that failed by being
 *  quiet, so the ambiguity is removed here rather than remembered.
 *
 *  files.get on the same id DOES 404 when there is no access. */
async function checkFolder(folderId) {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${folderId}` +
    `?fields=id,name,mimeType&supportsAllDrives=true`,
    { headers: { authorization: await bearer() } });

  if (res.status === 404 || res.status === 403) {
    throw new Error(
      `the service account cannot see folder ${folderId} (HTTP ${res.status}).\n` +
      `  Either the id is wrong, or the folder was never shared with\n` +
      `  the service account address as Viewer. See ig-auto/DRIVE-PUBLISH.md.`);
  }
  if (!res.ok) {
    throw new Error(`drive get folder ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const folder = await res.json();
  if (folder.mimeType !== "application/vnd.google-apps.folder") {
    throw new Error(
      `${folderId} is a ${folder.mimeType}, not a folder.\n` +
      `  DRIVE_PUBLISH_FOLDER_ID must be the id from the FOLDER's URL.`);
  }
  return folder;
}

async function listFolder(folderId) {
  const files = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields: "nextPageToken, files(id, name, mimeType, size, createdTime, modifiedTime)",
      pageSize: "200",
      orderBy: "createdTime",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`,
      { headers: { authorization: await bearer() } });
    if (!res.ok) {
      throw new Error(`drive list ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    const json = await res.json();
    files.push(...(json.files || []));
    pageToken = json.nextPageToken || "";
  } while (pageToken);
  return files;
}

async function download(file, dest) {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media&supportsAllDrives=true`,
    { headers: { authorization: await bearer() } });
  if (!res.ok) {
    throw new Error(`download ${file.name} ${res.status}`);
  }
  let raw = Buffer.from(await res.arrayBuffer());
  if (!raw.length) throw new Error(`${file.name} downloaded as 0 bytes`);
  if (HEIF.test(file.mimeType)) raw = heicToJpg(raw, file.name);

  // Strip metadata on the way in, so nothing personal ever lands in the repo.
  // This repo is public. One photo already arrived carrying GPS coordinates, a
  // name and a capture date; five carried the phone model; twenty two carried
  // AI provenance. Doing it here rather than at posting time means the clean
  // copy is what gets committed, not just what gets published.
  //
  // Lossless: metadata blocks are cut out, the compressed image is untouched,
  // and the colour profile is deliberately kept so the picture still renders
  // the way it was shot.
  const buf = stripMetadata(raw);
  if (buf.length !== raw.length) {
    console.log(`    stripped ${raw.length - buf.length} bytes of metadata`);
  }
  const out = await shrink(buf, dest);
  fs.writeFileSync(dest, out);
  return out.length;
}

/** Instagram, the site and sharp's Linux build cannot read HEIC. heif-dec
 *  (or heif-convert, Ubuntu package libheif-examples) does; sips on a Mac. */
function heicToJpg(buf, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "heic-"));
  const src = path.join(dir, "in.heic"), out = path.join(dir, "out.jpg");
  try {
    fs.writeFileSync(src, buf);
    const tries = [["heif-dec", ["-q", "92", src, out]], ["heif-convert", ["-q", "92", src, out]],
      ["sips", ["-s", "format", "jpeg", src, "--out", out]]];
    const why = [];
    for (const [cmd, args] of tries) {
      const r = spawnSync(cmd, args, { encoding: "utf8" });
      if (r.status === 0 && fs.existsSync(out)) return fs.readFileSync(out);
      why.push(`${cmd}: ${r.error ? r.error.code : (r.stderr || "").trim().split("\n").pop()}`);
    }
    throw new Error(`${name}: no HEIC converter worked (${why.join("; ")})`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Drone JPGs are up to 27 MB, and the site is near the GitHub Pages 1 GB limit.
 *  Anything over 3 MB is resized to 2560 px on the long side (Instagram shows
 *  1080), which also drops its metadata. Smaller files stay byte for byte. */
async function shrink(buf, dest) {
  if (buf.length <= 3 * 1024 ** 2) return buf;
  const sharp = (await import("sharp")).default;
  const png = /\.png$/i.test(dest);
  const img = sharp(buf).rotate()
    .resize({ width: 2560, height: 2560, fit: "inside", withoutEnlargement: true });
  const out = await (png ? img.png({ compressionLevel: 9 }) : img.jpeg({ quality: 88, mozjpeg: true })).toBuffer();
  console.log(`    resized ${(buf.length / 1e6).toFixed(1)} MB -> ${(out.length / 1e6).toFixed(1)} MB`);
  return out;
}

// ------------------------------------------------------------------- state
/** Keyed on the Drive file id, not the filename. Two photos can share a name,
 *  a file can be renamed in Drive, and either would cause a re-download or a
 *  silent skip if the name were the key. */
const loadState = () =>
  fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : { pulled: {} };
const saveState = (s) => fs.writeFileSync(STATE, JSON.stringify(s, null, 2) + "\n");

/** A filename ig-auto can carry through to a queue id without escaping. */
function safeName(file, ext) {
  const stem = path.basename(file.name, path.extname(file.name))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "photo";
  return `${stem}-${file.id.slice(0, 8)}${ext}`;
}

// -------------------------------------------------------------------- main
async function main() {
  const folderId = need("DRIVE_PUBLISH_FOLDER_ID");
  const state = loadState();
  fs.mkdirSync(DEST, { recursive: true });

  const folder = await checkFolder(folderId);
  const files = await listFolder(folderId);

  const FOLDER_MIME = "application/vnd.google-apps.folder";
  const subfolders = files.filter((f) => f.mimeType === FOLDER_MIME);
  const storyFolder = subfolders.find((f) => STORY_FOLDER.test(f.name));

  console.log(`drive folder "${folder.name}" (${folderId}) is reachable`);

  // Everything at the root is feed material; the stories subfolder is the 9:16
  // album. Two destinations, one pass, so a photo can never be in both.
  const want = [];   // { file, dest, dir }
  for (const f of files) {
    if (IMAGE_MIME[f.mimeType]) want.push({ file: f, dir: "social-drive", root: DEST });
    else if (f.mimeType !== FOLDER_MIME && !VIDEO_RE.test(f.mimeType)) {
      console.log(`  skipped (not a photo or a video): ${f.name} [${f.mimeType}]`);
    }
  }
  // Every subfolder at any depth, except the stories album. Until 2 Dec 2026
  // only one level was read, so "VIDEOS CLIENTS/30-10" and the drone and 360
  // folders (130 videos) were never seen. Photos found deeper are feed material.
  const deep = [];
  const stack = subfolders.filter((f) => !(storyFolder && f.id === storyFolder.id));
  const seenFolders = new Set(stack.map((f) => f.id));
  while (stack.length) {
    const sub = stack.shift();
    for (const f of await listFolder(sub.id)) {
      if (f.mimeType === FOLDER_MIME) {
        if (!seenFolders.has(f.id)) { seenFolders.add(f.id); stack.push(f); }
      } else deep.push(f);
    }
  }
  for (const f of deep) {
    if (IMAGE_MIME[f.mimeType]) want.push({ file: f, dir: "social-drive", root: DEST });
  }
  // .insp is a raw 360 photo (two round fisheye images): never a post. And the
  // same photo copied into two folders is pulled once (same name, same size).
  const seenPhotos = new Set();
  for (let i = want.length - 1; i >= 0; i--) {
    const f = want[i].file;
    const k = `${f.name.toLowerCase()}|${f.size}`;
    if (RAW_360.test(f.name) || seenPhotos.has(k)) want.splice(i, 1);
    else seenPhotos.add(k);
  }
  // A video is cut into clips once, keyed on its Drive id, and never downloaded again.
  const videos = [...files, ...deep].filter(isVideo);
  console.log(`drive: ${seenFolders.size} subfolder(s) read, ${videos.length} video(s) in scope`);

  if (storyFolder) {
    const inStory = await listFolder(storyFolder.id);
    for (const f of inStory) {
      if (IMAGE_MIME[f.mimeType]) want.push({ file: f, dir: "story-9x16", root: STORY_DEST });
    }
    console.log(`stories subfolder "${storyFolder.name}": ${inStory.length} file(s)`);
  } else {
    console.log("no stories subfolder in PUBLISH — the 9:16 album is left as it is");
  }

  const fresh = want.filter((w) => !state.pulled[w.file.id]);
  console.log(`drive: ${want.length} image(s) in scope, ${fresh.length} new`);
  if (!want.length) {
    console.log("  the folder is genuinely empty — drop a photo in it to test the chain");
  }

  // Anything the folder no longer holds. Keyed on the Drive id, so renaming a
  // photo in Drive is not a delete and a re-upload is not a duplicate.
  const live = new Set(want.map((w) => w.file.id));
  const gone = Object.entries(state.pulled).filter(([id]) => !live.has(id));

  if (CHECK) {
    for (const w of fresh) console.log(`  would pull: ${w.file.name} -> ${w.dir}/`);
    for (const [, v] of gone) console.log(`  would remove: ${v.dir ?? "social-drive"}/${v.name}`);
    return;
  }

  let pulled = 0;
  for (const { file, dir, root } of fresh) {
    fs.mkdirSync(root, { recursive: true });
    const name = safeName(file, IMAGE_MIME[file.mimeType]);
    const dest = path.join(root, name);
    try {
      const bytes = await download(file, dest);
      state.pulled[file.id] = {
        name, dir, driveName: file.name, bytes,
        createdTime: file.createdTime,
        pulledAt: new Date().toISOString(),
      };
      saveState(state);           // after each file, so a crash cannot re-pull
      pulled++;
      console.log(`  pulled ${file.name} -> ../${dir}/${name} (${bytes} bytes)`);
    } catch (err) {
      // One bad file must not cost the rest of the batch.
      console.log(`  FAILED ${file.name}: ${err.message}`);
      if (fs.existsSync(dest)) fs.rmSync(dest);
    }
  }

  const removed = prune(state, gone);
  const clips = await syncVideos(videos, state);

  console.log(`pulled ${pulled} new photo(s), removed ${removed}, cut ${clips} new clip(s)`);
  if (pulled) {
    registerLibraryDir();
    console.log("the 05:00 UTC top-up will queue them; they post the next day");
  }
}

/**
 * Cut each new video into clips. The video itself never enters the repo, only
 * the clips do (8 seconds, silent, a few MB each). A crash mid-way is safe:
 * state.videos is written after each video, so the next run resumes.
 */
async function syncVideos(videos, state) {
  state.videos ??= {};
  const reels = loadReels();
  const known = new Set(reels.clips.map((c) => c.source));
  const todo = videos.filter((v) => {
    const s = state.videos[v.id];
    if (!s) return !known.has(v.name);
    if (s.skipped === "too big") return Number(v.size || 0) <= MAX_VIDEO_BYTES;
    return s.clips === 0 && (s.rules ?? 1) < CUT_RULES;
  });
  // Newest footage first (date it was filmed, not uploaded), so the latest trip
  // is cut before the backlog (Theo, 3 Dec 2026).
  todo.sort((a, b) => Date.parse(shotAt(b)) - Date.parse(shotAt(a)));
  console.log(`  ${todo.length} video(s) to cut, up to ${MAX_VIDEOS_PER_RUN} this run`);
  if (!todo.length) return 0;
  if (!hasFfmpeg()) {
    console.log(`  ${todo.length} new video(s), but ffmpeg is not installed here — skipped`);
    return 0;
  }
  let made = 0, tried = 0;
  const t0 = Date.now();
  for (const v of todo) {
    if (tried >= MAX_VIDEOS_PER_RUN || Date.now() - t0 > VIDEO_BUDGET_MS) {
      console.log(`  stopping here, the rest is cut in the next runs`);
      break;
    }
    if (Number(v.size || 0) > MAX_VIDEO_BYTES) {
      console.log(`  skipped video over ${MAX_VIDEO_BYTES / 1024 ** 3} GB: ${v.name}`);
      state.videos[v.id] = { name: v.name, skipped: "too big" };
      saveState(state);
      continue;
    }
    const tmp = path.join(os.tmpdir(), `drive-${v.id}${path.extname(v.name) || ".mp4"}`);
    const flats = [];
    tried++;
    try {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${v.id}?alt=media&supportsAllDrives=true`,
        { headers: { authorization: await bearer() } });
      if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
      await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));   // streamed: videos can be GBs
      const key = v.id.slice(0, 8);
      let cut = [];
      if (INSV.test(v.name)) {
        // One flat view per lens: on the boat's bow mount one lens shows the
        // sea ahead, the other the deck and the guests.
        for (const [i, flat] of flatten360(tmp).entries()) {
          flats.push(flat);
          for (const c of await cutClips(flat, `${key}${"ab"[i]}`)) cut.push({ ...c, from360: true });
        }
      } else {
        cut = await cutClips(tmp, key);
      }
      for (const c of cut) reels.clips.push({ ...c, source: v.name, driveId: v.id, shot: shotAt(v), added: new Date().toISOString() });
      saveReels(reels);
      state.videos[v.id] = { name: v.name, clips: cut.length, rules: CUT_RULES, at: new Date().toISOString() };
      saveState(state);
      made += cut.length;
      console.log(`  video ${v.name}: ${cut.length} clip(s)`);
    } catch (err) {
      console.log(`  FAILED video ${v.name}: ${err.message}`);
    } finally {
      for (const f of [tmp, ...flats]) if (fs.existsSync(f)) fs.rmSync(f);
    }
  }
  return made;
}

/**
 * When a video was filmed. Camera names carry the date (VID_20261030_...,
 * DJI_20261030..., VIDEO-2026-09-19-...). Otherwise the file's own date, which
 * Drive keeps from the camera or phone, then the upload date.
 */
function shotAt(v) {
  const m = /(20\d{2})[-_]?(0[1-9]|1[0-2])[-_]?(0[1-9]|[12]\d|3[01])/.exec(v.name || "");
  if (m) return `${m[1]}-${m[2]}-${m[3]}T12:00:00.000Z`;
  return v.modifiedTime || v.createdTime || "1970-01-01T00:00:00.000Z";
}

/**
 * An Insta360 .insv holds one fisheye stream per lens. Each becomes a flat,
 * level 1080x1920 video (ffmpeg v360, 193 degree lens), first 10 minutes only.
 * Checked by eye on VID_20260928_183616_00_033: clean deck, guests, canopy.
 */
function flatten360(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v",
    "-show_entries", "stream=index", "-of", "csv=p=0", file], { encoding: "utf8" });
  const lenses = Math.min(2, (r.stdout || "").trim().split("\n").filter(Boolean).length);
  if (!lenses) throw new Error("no video stream in the .insv");
  const out = [];
  for (let i = 0; i < lenses; i++) {
    const flat = `${file}.lens${i}.mp4`;
    const res = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", file, "-t", "600",
      "-map", `0:v:${i}`, "-an", "-vf",
      "v360=fisheye:flat:ih_fov=193:iv_fov=193:h_fov=75:v_fov=110:w=1080:h=1920,format=yuv420p",
      "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", flat], { encoding: "utf8" });
    if (res.status !== 0) throw new Error(`360 flatten lens ${i}: ${(res.stderr || "").slice(0, 200)}`);
    out.push(flat);
  }
  return out;
}

/** Delete the repo copies of photos that have left the Drive folder. */
function prune(state, gone) {
  if (!gone.length) return 0;

  const held = Object.keys(state.pulled).length;
  if (!PRUNE_ALL && gone.length > held / 2) {
    console.log(
      `REFUSING to remove ${gone.length} of ${held} photos in one run.\n` +
      `  A revoked share lists as an empty folder, which looks exactly like\n` +
      `  this. Check the Drive folder, then run with --prune-all if it is real.`);
    return 0;
  }

  let removed = 0;
  for (const [id, v] of gone) {
    const dir = v.dir ?? "social-drive";
    const file = path.join(SITE, dir, v.name);
    if (fs.existsSync(file)) {
      fs.rmSync(file);
      console.log(`  removed ${dir}/${v.name} — no longer in the Drive folder`);
      removed++;
    }
    delete state.pulled[id];
  }
  saveState(state);
  return removed;
}

/** Add social-drive to config.library_dirs, but only once a real photo is in
 *  it. bin/check-library.mjs treats an empty library directory as a broken
 *  library and refuses the whole run, so registering the folder up front would
 *  stop ig-auto posting from the moment this shipped until the first photo
 *  arrived — breaking a working publisher to prepare for a feature. Doing it
 *  here means the entry appears exactly when it starts being true. */
function registerLibraryDir() {
  const file = path.join(IG_AUTO, "config.json");
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  if (cfg.library_dirs.includes("social-drive")) return;
  cfg.library_dirs.unshift("social-drive");
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
  console.log("registered social-drive in config.library_dirs (first photo)");
}

main().catch((err) => {
  console.error(`drive-sync failed: ${err.message}`);
  process.exit(1);
});
