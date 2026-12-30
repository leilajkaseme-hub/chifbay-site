#!/usr/bin/env node
// apply-serp.mjs: how chifbay.com looks in Google results (title, description, picture).
//
//   node scripts/apply-serp.mjs     apply scripts/data/serp.json (safe to run again)
//
// Why (30 Dec 2026): for the search "chifbay" Google did not show our <title> on the
// Portuguese home page but the alt text of the logo ("Chifbay — passeios de barco..."),
// and built its descriptions from body sentences that it then cut with "...".
//   1. Pages in serp.json: <title>, description, og: tags, picture (og:image and
//      primaryImageOfPage, a different one per page and language, 1200x900 in assets/serp,
//      subject inside the centre square because Google crops to a square).
//   2. The same texts into meta-short.json and seo-targets.json, so the older
//      scripts never write the previous ones back.
//   3. Every page: the logo alt is just "Chifbay"; no long dash in a meta description.
//   4. The home page: WebSite name, so Google can show "Chifbay" and not "chifbay.com".
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://chifbay.com";
const at = (p) => path.join(ROOT, p);
const SERP = JSON.parse(fs.readFileSync(at("scripts/data/serp.json"), "utf8"));
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const META = /<meta\s+(?:name|property)="(?:description|og:description|og:title)"\s+content="[^"]*"/g;
const LOGO_ALT = /(<img\b[^>]*logo-white\.png[^>]*\balt=")Chifbay [—–][^"]*(")/g;

function setMeta(h, attr, key, value) {
  const re = new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`);
  if (re.test(h)) return h.replace(re, (m, a, b) => a + esc(value) + b);
  return h.replace(/(<\/title>)/, (m) => `${m}\n<meta ${attr}="${key}" content="${esc(value)}"/>`);
}

const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(at(dir), { withFileTypes: true })) {
    if (e.name.startsWith(".") || ["node_modules", "scripts", "assets"].includes(e.name)) continue;
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) walk(rel);
    else if (e.name.endsWith(".html")) files.push(rel);
  }
};
walk("");

let changed = 0;
for (const rel of files) {
  const before = fs.readFileSync(at(rel), "utf8");
  let h = before.replace(LOGO_ALT, "$1Chifbay$2");
  h = h.replace(META, (m) => m.replace(/ [—–] /g, ", "));
  const want = SERP[rel];
  if (want) {
    h = h.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(want.title)}</title>`);
    h = setMeta(h, "name", "description", want.description);
    h = setMeta(h, "property", "og:title", want.title);
    h = setMeta(h, "property", "og:description", want.description);
    h = setMeta(h, "property", "og:site_name", "Chifbay");
    h = setMeta(h, "name", "robots", "index,follow,max-image-preview:large");
    const canonical = h.match(/<link\s+rel="canonical"\s+href="([^"]+)"/)?.[1];
    if (!canonical) throw new Error(`${rel}: no canonical`);
    h = h.replace(/(<!-- seo:ld -->\s*<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/, (m, a, json, b) => {
      const ld = JSON.parse(json);
      for (const n of ld["@graph"] ?? []) if (n["@type"] === "WebPage") { n.name = want.title; n.description = want.description; }
      return a + JSON.stringify(ld).replace(/</g, "\\u003c") + b;
    });
    h = h.replace(/<!-- serp:ld -->[\s\S]*?<!-- \/serp:ld -->\n?/, "");
    const graph = [];
    if (want.image) {
      const url = `${SITE}/assets/serp/${want.image}`;
      if (!fs.existsSync(at(`assets/serp/${want.image}`))) throw new Error(`${rel}: ${want.image} is missing`);
      h = setMeta(h, "property", "og:image", url);
      h = setMeta(h, "property", "og:image:width", "1200");
      h = setMeta(h, "property", "og:image:height", "900");
      graph.push({ "@type": "WebPage", "@id": `${canonical}#webpage`, url: canonical, primaryImageOfPage: { "@type": "ImageObject", url, width: 1200, height: 900 } });
    }
    if (rel === "index.html") graph.push({ "@type": "WebSite", "@id": `${SITE}/#website`, name: "Chifbay", alternateName: ["Chifbay Madeira", "chifbay.com"], url: `${SITE}/` });
    if (graph.length) {
      const block = `<!-- serp:ld -->\n<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}</script>\n<!-- /serp:ld -->\n`;
      h = h.replace(/<\/head>/, () => `${block}</head>`);
    }
  }
  if (h !== before) { fs.writeFileSync(at(rel), h); changed++; }
}

// keep the older data files equal
const sync = (file, pick, addMissing) => {
  const raw = fs.readFileSync(at(file), "utf8");
  const data = JSON.parse(raw), map = pick(data);
  for (const [rel, w] of Object.entries(SERP)) {
    if (!map[rel] && !addMissing) continue;
    map[rel] = { ...map[rel], title: w.title, description: w.description };
  }
  for (const v of Object.values(map)) if (v.description) v.description = v.description.replace(/ [—–] /g, ", ");
  const indent = raw.match(/^\{\n( +)/)?.[1].length ?? 1;
  fs.writeFileSync(at(file), JSON.stringify(data, null, indent) + (raw.endsWith("\n") ? "\n" : ""));
};
sync("scripts/data/meta-short.json", (d) => d, true);
sync("scripts/data/seo-targets.json", (d) => d.pages, false);

console.log(`${Object.keys(SERP).length} pages in serp.json; ${changed} files changed.`);
