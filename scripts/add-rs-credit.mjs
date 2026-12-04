#!/usr/bin/env node
// add-rs-credit.mjs: the « Website by Re:solve » credit at the bottom of every public page.
// Re:solve built this site. One small link in the footer's last row (.fbot): a short line in
// the page's language + the Re:solve wordmark. It links to resolvestudio.pt, in the page's
// language when that site has it (fr, de, es, it), else the root (en, pt).
//
//   node scripts/add-rs-credit.mjs           dry run
//   node scripts/add-rs-credit.mjs --write   applies it
//
// Pages with the shared footer get it as the last item of <div class="fbot">.
// 404.html has no footer: it gets a slim one (div.rs-foot) after its content.
// Not on: portal, private guest pages (private/, booking-done), partner, print, tests, TikTok tools,
// and the queue drafts (blog-auto runs this right after it publishes a post).
// Everything sits between <!-- rs-credit --> markers: a rerun replaces it, never adds a second copy.
// Styles: end of tide.css (then tide.min.css). The wordmark is the Re:solve brand file at 15 px:
// never redraw it here.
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
const WORDMARK = '<svg class="rs-logo" viewBox="0 0 4025 767" width="79" height="15" role="img" aria-label="Re:solve"><g fill="currentColor"><path transform="translate(0 754) scale(1 -1)" d="M239 0H77V740H363Q498 740 571.5 677.5Q645 615 645 500Q645 428 614.5 377.0Q584 326 522 294L652 0H475L364 259H239ZM239 596V401H362Q415 401 444.5 427.0Q474 453 474 500Q474 547 445.5 571.5Q417 596 363 596Z"/><path transform="translate(678 754) scale(1 -1)" d="M290 -13Q215 -13 156.5 21.0Q98 55 64.5 114.5Q31 174 31 251Q31 329 63.5 388.5Q96 448 154.0 482.0Q212 516 287 516Q366 516 423.0 483.5Q480 451 511.0 391.5Q542 332 542 250V211L112 209L114 304H389Q389 344 362.0 367.5Q335 391 288 391Q249 391 224.5 376.0Q200 361 188.0 329.5Q176 298 176 249Q176 179 204.5 145.5Q233 112 293 112Q337 112 366.0 127.0Q395 142 403 169H544Q531 86 462.0 36.5Q393 -13 290 -13Z"/><path class="rs-c" transform="translate(1243 754) scale(1 -1)" d="M164 -13Q126 -13 99.0 13.5Q72 40 72 77Q72 115 99.0 141.5Q126 168 164 168Q201 168 228.5 141.5Q256 115 256 77Q256 40 228.5 13.5Q201 -13 164 -13ZM164 339Q126 339 99.0 365.5Q72 392 72 429Q72 467 99.0 493.5Q126 520 164 520Q201 520 228.5 493.5Q256 467 256 429Q256 392 228.5 365.5Q201 339 164 339Z"/><path transform="translate(1561 754) scale(1 -1)" d="M22 158H168Q170 132 189.0 117.0Q208 102 243 102Q279 102 296.0 114.0Q313 126 313 145Q313 156 304.5 167.0Q296 178 268 184L176 204Q107 219 73.0 252.5Q39 286 39 352Q39 404 66.5 440.5Q94 477 141.0 496.5Q188 516 248 516Q306 516 350.5 495.0Q395 474 420.0 436.0Q445 398 445 347H299Q299 373 284.0 388.5Q269 404 241 404Q215 404 199.5 391.5Q184 379 184 359Q184 327 238 315L331 295Q393 282 425.5 250.5Q458 219 458 159Q458 106 430.0 67.0Q402 28 352.0 7.5Q302 -13 237 -13Q138 -13 80.0 34.5Q22 82 22 158Z"/><path transform="translate(2031 754) scale(1 -1)" d="M31 251Q31 330 66.5 389.5Q102 449 164.5 482.0Q227 515 307 515Q387 515 449.0 482.0Q511 449 546.5 389.5Q582 330 582 251Q582 172 546.5 113.0Q511 54 449.0 21.0Q387 -12 307 -12Q227 -12 164.5 21.0Q102 54 66.5 113.0Q31 172 31 251ZM186 252Q186 214 201.5 185.5Q217 157 244.0 141.5Q271 126 307 126Q343 126 370.0 141.5Q397 157 412.0 185.5Q427 214 427 252Q427 290 412.0 318.0Q397 346 370.0 361.5Q343 377 307 377Q271 377 244.0 361.5Q217 346 201.5 318.0Q186 290 186 252Z"/><path transform="translate(2634 754) scale(1 -1)" d="M212 0H58V754H212Z"/><path transform="translate(2894 754) scale(1 -1)" d="M200 0 5 500H171L232 325Q251 270 264.5 226.5Q278 183 281 166Q286 188 300.5 232.0Q315 276 334 325L401 500H561L352 0Z"/><path transform="translate(3450 754) scale(1 -1)" d="M290 -13Q215 -13 156.5 21.0Q98 55 64.5 114.5Q31 174 31 251Q31 329 63.5 388.5Q96 448 154.0 482.0Q212 516 287 516Q366 516 423.0 483.5Q480 451 511.0 391.5Q542 332 542 250V211L112 209L114 304H389Q389 344 362.0 367.5Q335 391 288 391Q249 391 224.5 376.0Q200 361 188.0 329.5Q176 298 176 249Q176 179 204.5 145.5Q233 112 293 112Q337 112 366.0 127.0Q395 142 403 169H544Q531 86 462.0 36.5Q393 -13 290 -13Z"/></g></svg>';
const OPEN = "<!-- rs-credit -->", CLOSE = "<!-- /rs-credit -->";
const MARKED = /<!-- rs-credit -->[\s\S]*?<!-- \/rs-credit -->/;

export const langOf = (html) => (html.match(/<html[^>]*\blang="([a-z]{2})/) || [])[1] || "en";

export function credit(lang) {
  const href = `https://resolvestudio.pt/${PATH[lang] || ""}?${UTM}`;
  return `<a class="rs-credit" href="${href}" rel="noopener" target="_blank"><span>${LINE[lang] || LINE.en}</span>${WORDMARK}</a>`;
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
