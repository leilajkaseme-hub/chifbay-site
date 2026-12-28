#!/usr/bin/env node
// site-feed.mjs: the Instagram block of the home pages, kept up to date.
//
//   IG_ACCESS_TOKEN=... node bin/site-feed.mjs [--dry]
//
// Takes the 9 newest posts of @chifbay (photo, carousel or Reel cover), saves
// each picture in assets/ig/ under the id of its post, and writes the block
// between <!-- ig-feed --> and <!-- /ig-feed --> on the six home pages. Every
// picture links to its own post. Nothing new on Instagram = nothing written.
// If Instagram answers with fewer than 9 posts or one picture fails, the block
// stays as it is: an old photo is better than a hole on the home page.
import { readFileSync, writeFileSync, readdirSync, unlinkSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { GRAPH } from "../lib/publish.mjs";
import { config } from "../lib/queue.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = join(ROOT, "assets/ig");
const N = 9;
const DRY = process.argv.includes("--dry");
const LANG = {
  en: ["index.html", "en-GB", (d) => `Instagram post by Chifbay, ${d}`],
  fr: ["fr/index.html", "fr-FR", (d) => `Publication Instagram de Chifbay, ${d}`],
  de: ["de/index.html", "de-DE", (d) => `Instagram-Beitrag von Chifbay, ${d}`],
  pt: ["pt/index.html", "pt-PT", (d) => `Publicação da Chifbay no Instagram, ${d}`],
  es: ["es/index.html", "es-ES", (d) => `Publicación de Chifbay en Instagram, ${d}`],
  it: ["it/index.html", "it-IT", (d) => `Post Instagram di Chifbay, ${d}`],
};
const MARK = /(<!-- ig-feed -->)[\s\S]*?(<!-- \/ig-feed -->)/;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The picture that stands for a post: the photo, the first slide, or the Reel's cover. */
export function pictureOf(m) {
  if (m.media_type === "VIDEO") return m.thumbnail_url || null;
  if (m.media_url && m.media_type === "IMAGE") return m.media_url;
  const first = m.children?.data?.[0];
  return m.thumbnail_url || first?.thumbnail_url || (first?.media_type === "VIDEO" ? null : first?.media_url) || m.media_url || null;
}

export function tile(m, lang) {
  const [, locale, words] = LANG[lang];
  const day = new Date(m.timestamp).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Atlantic/Madeira" });
  const f = `/assets/ig/p-${m.id}`;
  return `        <a href="${esc(m.permalink)}" target="_blank" rel="noopener"><picture><source type="image/webp" media="(max-width:680px)" srcset="${f}-34.webp" width="600" height="800"><source type="image/webp" srcset="${f}.webp"><img loading="lazy" decoding="async" width="560" height="560" src="${f}.jpg" alt="${esc(words(day))}"></picture></a>`;
}

async function main() {
  const token = process.env.IG_ACCESS_TOKEN;
  const user = process.env.IG_USER_ID || config.ig_user_id;
  if (!token || !user) throw new Error("IG_ACCESS_TOKEN secret / ig_user_id in config.json are not both set");
  const url = new URL(`${GRAPH}/${user}/media`);
  url.searchParams.set("fields", "id,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}");
  url.searchParams.set("limit", "15");
  url.searchParams.set("access_token", token);
  const json = await (await fetch(url, { signal: AbortSignal.timeout(60_000) })).json().catch(() => ({}));
  if (json.error) throw new Error(`Instagram: ${json.error.message} (code ${json.error.code})`);
  const posts = (json.data || []).filter((m) => /^\d+$/.test(m.id) && /^https:\/\/www\.instagram\.com\//.test(m.permalink || "") && pictureOf(m)).slice(0, N);
  if (posts.length < N) { console.log(`only ${posts.length} posts with a picture, block left as it is`); return; }

  const pages = Object.entries(LANG).map(([lang, [file]]) => ({ lang, file: join(ROOT, file) }));
  for (const p of pages) {
    p.html = readFileSync(p.file, "utf8");
    if (!MARK.test(p.html)) throw new Error(`${p.file}: the ig-feed marks are gone`);
    p.next = p.html.replace(MARK, (_, a, b) => `${a}\n${posts.map((m) => tile(m, p.lang)).join("\n")}\n${b}`);
  }
  if (pages.every((p) => p.next === p.html)) { console.log("nothing new"); return; }
  if (DRY) { console.log(posts.map((m) => `${m.timestamp} ${m.media_type} ${m.permalink}`).join("\n")); return; }

  // Pictures first. A failure here stops everything before a page is touched.
  for (const m of posts) {
    const base = join(DIR, `p-${m.id}`);
    if (existsSync(`${base}.webp`) && existsSync(`${base}.jpg`) && existsSync(`${base}-34.webp`)) continue;
    const res = await fetch(pictureOf(m), { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`picture of ${m.permalink}: HTTP ${res.status}`);
    const raw = Buffer.from(await res.arrayBuffer());
    const cut = (w, h) => sharp(raw).rotate().resize(w, h, { fit: "cover", position: "centre" });
    await cut(640, 640).webp({ quality: 80 }).toFile(`${base}.webp`);
    await cut(640, 640).jpeg({ quality: 82, mozjpeg: true }).toFile(`${base}.jpg`);
    await cut(600, 800).webp({ quality: 80 }).toFile(`${base}-34.webp`);
  }
  for (const p of pages) writeFileSync(p.file, p.next);
  const keep = new Set(posts.map((m) => m.id));
  for (const f of readdirSync(DIR)) { const id = /^p-(\d+)(-34)?\.(webp|jpg)$/.exec(f)?.[1]; if (id && !keep.has(id)) unlinkSync(join(DIR, f)); }
  console.log(`block updated, newest: ${posts[0].permalink}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
