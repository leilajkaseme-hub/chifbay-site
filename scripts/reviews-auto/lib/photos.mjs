// The guest photos of a review. The card shows a light copy ("<name>-t.jpg", short side 480 px), the viewer
// opens the whole photo. One photo alone fills the card, so it uses the whole one.
// The light copy is made with sips, which every Mac has; without it the card shows the whole photo.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const SHORT = 480, FULL = 1600;
const sips = (...a) => execFileSync("sips", a, { stdio: ["ignore", "pipe", "ignore"] }).toString();
const sizeOf = (f) => { const o = sips("-g", "pixelWidth", "-g", "pixelHeight", f); return [+o.match(/pixelWidth: (\d+)/)[1], +o.match(/pixelHeight: (\d+)/)[1]]; };

/** "assets/reviews/x.jpg" -> the light copy's path, made or refreshed when needed. */
export function thumbOf(root, path) {
  const src = join(root, path), thumb = path.replace(/\.jpe?g$/i, "-t.jpg"), out = join(root, thumb);
  if (thumb === path || !existsSync(src)) return path;
  try {
    let [w, h] = sizeOf(src);
    if (Math.max(w, h) > FULL) { sips("-Z", String(FULL), "-s", "formatOptions", "85", src); [w, h] = sizeOf(src); }
    if (Math.min(w, h) <= SHORT) return path;
    if (!existsSync(out) || Math.min(...sizeOf(out)) !== SHORT)
      sips(w < h ? "--resampleWidth" : "--resampleHeight", String(SHORT), "-s", "formatOptions", "82", src, "--out", out);
    return thumb;
  } catch { return existsSync(out) ? thumb : path; }
}

/** The photo block of one card. */
export function photosHtml(root, photos, author) {
  if (!photos || !photos.length) return "";
  const img = (p) => { const t = photos.length > 1 ? thumbOf(root, p) : (thumbOf(root, p), p); return `<img src="${t}"${t === p ? "" : ` data-full="${p}"`} loading="lazy" decoding="async" alt="Photo from ${author}'s review">`; };
  return `\n        <div class="rq-photos n${photos.length === 4 ? 2 : Math.min(photos.length, 3)}">${photos.map(img).join("")}</div>`;
}
