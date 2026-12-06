#!/usr/bin/env node
// add-rs-credit.mjs: the « Website by Re:solve » credit at the bottom of every public page.
// Re:solve built this site. One small text link in the footer's last row (.fbot), in the page's
// language: « Website by <b>Re:solve</b> ». Text only, no logo (Theo, 4 Dec 2026: « plus minimaliste »).
// The colon of « Re:solve » sits in its own span (.rs-dots) for the neon look (Theo, 6 Dec 2026):
// blue « Re:solve » with black dots on the light footer, white with blue dots on the dark one.
// It links to weresolve.co (Theo, 6 Dec 2026: « chifbay and chifstays goes to weresolve »), in the page's
// language when that site has it (fr, de, es, it), else the root (en, pt: weresolve.co has no pt).
//
//   node scripts/add-rs-credit.mjs           dry run
//   node scripts/add-rs-credit.mjs --write   applies it
//
// Pages with the shared footer get it as the last item of <div class="fbot">.
// 404.html has no footer: it gets a slim one (div.rs-foot) after its content.
// Not on: portal, private guest pages (private/, booking-done), partner, print, tests, TikTok tools,
// and the queue drafts (blog-auto runs this right after it publishes a post).
// Everything sits between <!-- rs-credit --> markers: a rerun replaces it, never adds a second copy.
// Styles: end of tide.css (then tide.min.css): the same look as the copyright line next to it.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = join(dirname(fileURLToPath(import.meta.url)), "..");
const WRITE = process.argv.includes("--write");
const SKIP = new Set(["node_modules", ".git", "ig", "ig-auto", "social", "social-drive", "social-iphone", "scripts", "zz-test",
  "vendor", "print", "story-9x16", "journal-queue", "assets", "data", "portal", "private", "partner", "shorts"]);
const SKIP_FILES = new Set(["booking-done.html", "tiktok-admin.html", "tiktok-connect.html"]);
const SLIM = new Set(["404.html"]);   // public pages with no footer of their own

const LINE = {
  en: "Website by", pt: "Site criado por", fr: "Site créé par", de: "Website von", es: "Web creada por", it: "Sito creato da",
};
const PATH = { fr: "fr/", de: "de/", es: "es/", it: "it/" };   // other languages: the root
const UTM = "utm_source=chifbay.com&amp;utm_medium=referral&amp;utm_campaign=site-credit";
const OPEN = "<!-- rs-credit -->", CLOSE = "<!-- /rs-credit -->";
const MARKED = /<!-- rs-credit -->[\s\S]*?<!-- \/rs-credit -->/;

export const langOf = (html) => (html.match(/<html[^>]*\blang="([a-z]{2})/) || [])[1] || "en";

export function credit(lang) {
  const href = `https://weresolve.co/${PATH[lang] || ""}?${UTM}`;
  return `<a class="rs-credit" href="${href}" rel="noopener" target="_blank">${LINE[lang] || LINE.en} <b>Re<span class="rs-dots">:</span>solve</b></a>`;
}

// a balanced <div ...> block that starts at index i
function blockEnd(s, i) {
  const re = /<div\b|<\/div>/g; re.lastIndex = i; let depth = 0, m;
  while ((m = re.exec(s))) { depth += m[0] === "</div>" ? -1 : 1; if (!depth) return re.lastIndex; }
  return -1;
}

/** The page with its credit in place (or unchanged when it has no place for one). */
export function withCredit(html, rel = "") {
  const lang = langOf(html);
  const slim = SLIM.has(rel);
  const block = OPEN + (slim ? `<div class="rs-foot" role="contentinfo">${credit(lang)}</div>` : credit(lang)) + CLOSE;
  if (MARKED.test(html)) return html.replace(MARKED, () => block);
  if (slim) {
    const i = html.indexOf('<div class="nf-wrap">');
    const end = i < 0 ? -1 : blockEnd(html, i);
    return end < 0 ? html : html.slice(0, end) + "\n" + block + html.slice(end);
  }
  const i = html.indexOf('<div class="fbot">');
  const end = i < 0 ? -1 : blockEnd(html, i);
  if (end < 0) return html;
  const close = end - "</div>".length;   // last item of the bottom strip
  return html.slice(0, close) + "  " + block + "\n    " + html.slice(close);
}

function pages() {
  const out = [];
  (function walk(dir) {
    for (const e of readdirSync(join(SITE, dir), { withFileTypes: true })) {
      if (e.name.startsWith(".") || SKIP.has(e.name)) continue;
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) walk(rel);
      else if (e.name.endsWith(".html") && !SKIP_FILES.has(rel)) out.push(rel);
    }
  })("");
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let changed = 0, withIt = 0;
  const none = [];
  for (const rel of pages()) {
    const abs = join(SITE, rel);
    const h = readFileSync(abs, "utf8");
    const out = withCredit(h, rel);
    if (out.includes(OPEN)) withIt++;
    else if (h.includes('class="fbot"') || SLIM.has(rel)) none.push(rel);   // should have it, found no place
    if (out !== h) { changed++; if (WRITE) writeFileSync(abs, out); }
  }
  console.log(`${WRITE ? "WRITTEN" : "DRY RUN (add --write)"}: ${changed} page(s) changed, ${withIt} page(s) with the credit`);
  if (none.length) { console.log(`no place found in ${none.length} page(s):\n` + none.slice(0, 20).join("\n")); process.exitCode = 1; }
}
