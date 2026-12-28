#!/usr/bin/env node
// publish.mjs: put today's Journal post in place from the queue. No AI, no network.
//
//   node scripts/journal/publish.mjs          prints PUBLISHED <slug>, ALREADY <slug> or EMPTY (2 posts a day, see SECOND_HOUR)
//
// Picks the oldest queued post that has its ChatGPT photos; if none has them yet, the
// oldest one anyway (it then keeps the real photo the writer chose from the site's
// library, and gen-post-images.mjs may add pictures after). Writes posts/<slug>.html,
// prepends posts.json, adds the sitemap line, copies the photos to assets/journal/,
// and changes the date the draft carries to today. Removes the queue folder.
// Two posts already dated today means the day is done: nothing happens (runs are retried
// several times a day, and the cron of GitHub drifts by hours).
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { IMAGE_NAMES, POSTS_JSON, ROOT, longDate, queueItems, readPosts, seoFile, today } from "./lib.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function figure(src, alt) {
  return `\n      <figure style="margin:36px 0;text-align:center">
        <img src="${src}" alt="${esc(alt)}" loading="lazy" style="width:100%;height:auto;border-radius:8px;display:block"/>
        <figcaption style="font-family:'Space Mono',monospace;font-size:.7rem;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin-top:10px">${esc(alt)}</figcaption>
      </figure>\n`;
}

// Articles of one set link to each other but go live on different days. A link to an article that is not live
// yet waits as <span data-later-link="/posts/x">text</span> (plain text to the reader, no 404), and becomes a real
// link the day x goes live. Only the English pages (posts/*.html) are touched.
const LATER = (target) => new RegExp(`<span data-later-link="/posts/${target}">([\\s\\S]*?)</span>`, "g");

/** Links in a page about to go live that point to an article not live yet are held back. */
export function holdLinks(html, self) {
  return html.replace(/<a href="\/posts\/([a-z0-9-]+)">([\s\S]*?)<\/a>/g, (all, target, text) =>
    target === self || existsSync(join(ROOT, "posts", `${target}.html`)) ? all : `<span data-later-link="/posts/${target}">${text}</span>`);
}

/** The day `slug` goes live, every English page that was waiting for it gets its link. Returns how many pages changed. */
export function releaseLinks(slug) {
  let n = 0;
  for (const f of readdirSync(join(ROOT, "posts")).filter((x) => x.endsWith(".html"))) {
    const path = join(ROOT, "posts", f);
    const before = readFileSync(path, "utf8");
    if (!before.includes(`data-later-link="/posts/${slug}"`)) continue;
    writeFileSync(path, before.replace(LATER(slug), (_, text) => `<a href="/posts/${slug}">${text}</a>`));
    n++;
  }
  return n;
}

/** The draft's date (ISO and long form) becomes `day`. */
export function redate(html, from, day) {
  // The dates the page shows and declares first: a draft can carry another day than its meta file.
  html = html.replace(/(class="artmeta[^>]*>.*?<span>)\d{1,2} [A-Z][a-z]+ \d{4}(<\/span>)/s, (_, a, b) => a + longDate(day) + b);
  html = html.replace(/("date(?:Published|Modified)":\s*")\d{4}-\d\d-\d\d/g, (_, a) => a + day)
    .replace(/(property="article:(?:published|modified)_time" content=")\d{4}-\d\d-\d\d/g, (_, a) => a + day);
  if (!from || from === day) return html;
  return html.split(from).join(day).replace(new RegExp(`(?<!\\d)${longDate(from)}`, "g"), longDate(day));
}

/** Hero, share image and JSON-LD image point at the new photo; two photos go into the body. */
export function wireImages(html, files, alts) {
  const hero = `assets/journal/${files[0]}.jpg`;
  const abs = `https://chifbay.com/${hero}`;
  html = html.replace(/background-image:url\('[^']*'\)/, `background-image:url('../${hero}')`);
  // The template also offers a WebP of the hero; use-webp.mjs rewrites it after make-webp.py runs.
  html = html.replace(/background-image:image-set\([^;"]*\)/, `background-image:url('../${hero}')`);
  html = html.replace(/(property="og:image" content=")[^"]*(")/, `$1${abs}$2`);
  html = html.replace(/("image":\s*")[^"]*(")/, `$1${abs}$2`);
  const body = html.indexOf('<p class="lede"');
  const ends = [...html.matchAll(/<\/p>/g)].map((m) => m.index + 4).filter((i) => i > body);
  if (ends.length >= 3) {
    const spots = [[ends[1], figure(`../assets/journal/${files[1]}.jpg`, alts[1])],
                   [ends[Math.floor((ends.length * 2) / 3)], figure(`../assets/journal/${files[2]}.jpg`, alts[2])]];
    if (spots[1][0] === spots[0][0]) spots.pop();
    for (const [pos, frag] of spots.sort((a, b) => b[0] - a[0])) html = html.slice(0, pos) + frag + html.slice(pos);
  }
  return html;
}

const SPARE_HEROES = ["assets/real/camara-coast", "assets/real/sun-path"];

// Two posts a day since 4 Nov 2026 (Theo). The second one waits until SECOND_HOUR UTC, so the day's posts are spread out.
// JOURNAL_PER_DAY and JOURNAL_HOUR (the current UTC hour) override both, for tests.
const SECOND_HOUR = 15;

export function publish({ day = today(), log = console.log, perDay = Number(process.env.JOURNAL_PER_DAY || 2),
  hour = Number(process.env.JOURNAL_HOUR ?? new Date().getUTCHours()) } = {}) {
  const posts = readPosts();
  let done = 0;   // posts are prepended, so today's are the first ones
  while (posts[done]?.date === day) done++;
  if (done >= perDay || (done >= 1 && hour < SECOND_HOUR)) {
    log(`ALREADY ${posts[0].slug}${done < perDay ? ` (post ${done + 1} of the day waits until ${SECOND_HOUR}:00 UTC)` : ""}`);
    return { state: "already", slug: posts[0].slug };
  }
  const items = queueItems().filter((i) => !posts.some((p) => p.slug === i.slug));
  // Among the posts of the best priority only: photos never let a general post jump the line.
  const best = items.filter((i) => (i.meta.priority ?? 3) === (items[0].meta.priority ?? 3));
  const item = best.find((i) => i.images) || items[0];
  if (!item) { log("EMPTY"); return { state: "empty" }; }

  const { slug, dir, meta } = item;
  let html = redate(readFileSync(join(dir, "post.draft"), "utf8"), meta.written, day);
  const entry = { ...meta, date: day };
  for (const k of ["written", "images", "queued", "imagePrompts", "photo", "priority"]) delete entry[k];
  if (item.images) {
    mkdirSync(join(ROOT, "assets", "journal"), { recursive: true });
    const alts = [0, 1, 2].map((i) => meta.images?.[i]?.alt || (i ? meta.title : meta.heroAlt || meta.title));
    // Each photo is named after what it shows (search engines read the file name), not after the queue slot.
    const taken = [];
    const files = IMAGE_NAMES.map((n, i) => {
      const f = seoFile(alts[i], taken); taken.push(f);
      copyFileSync(join(dir, `${n}.jpg`), join(ROOT, "assets", "journal", `${f}.jpg`));
      return f;
    });
    html = wireImages(html, files, alts);
    entry.heroImage = `assets/journal/${files[0]}.jpg`;
    if (alts[0]) entry.heroAlt = alts[0];
  }
  if (!item.images) {
    // A writer may have named a hero the photo job has not made yet. Never publish a broken picture:
    // use one of our own real photos (assets/real) instead.
    const base = String(entry.heroImage ?? "").replace(/\.(jpe?g|webp)$/i, "");
    if (base && !existsSync(join(ROOT, `${base}.jpg`))) {
      const spare = SPARE_HEROES.find((b) => existsSync(join(ROOT, `${b}.jpg`)));
      if (spare) { html = html.split(base).join(spare); entry.heroImage = `${spare}.jpg`; log(`hero ${base} is missing, using ${spare}`); }
    }
  }
  if (!html.includes(`/posts/${slug}`)) throw new Error(`${slug}: the draft does not carry its own canonical URL`);
  html = holdLinks(html, slug);
  writeFileSync(join(ROOT, "posts", `${slug}.html`), html);
  const relinked = releaseLinks(slug);
  if (relinked) log(`linked ${relinked} earlier article(s) to ${slug}`);
  writeFileSync(POSTS_JSON, JSON.stringify([entry, ...posts], null, 2) + "\n");

  const sm = join(ROOT, "sitemap.xml");
  let xml = readFileSync(sm, "utf8");
  const loc = `https://chifbay.com/posts/${slug}`;
  if (!xml.includes(`<loc>${loc}</loc>`)) {
    xml = xml.replace("</urlset>", `  <url><loc>${loc}</loc><lastmod>${day}</lastmod><changefreq>monthly</changefreq></url>\n</urlset>`);
    writeFileSync(sm, xml);
  }
  rmSync(dir, { recursive: true, force: true });
  log(`PUBLISHED ${slug}${item.images ? " (ChatGPT photos)" : " (no ChatGPT photos yet)"}; ${items.length - 1} left in the queue`);
  return { state: "published", slug, images: item.images, left: items.length - 1 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { publish(); } catch (e) { console.error(`publish failed: ${e.message}`); process.exit(1); }
}
