#!/usr/bin/env node
// version-home.mjs: the home, experiences and booking pages ask for marina.min.css?v=<its content> (same for the files in FILES), so a phone or
// an iPad never shows a new page with yesterday's files kept in memory (it happened to Theo on 30 Dec 2026, and on 1 Jan 2027 with the new
// sunrise page: GitHub lets a browser keep a file 10 minutes).
//   node scripts/version-home.mjs     run it each time one of these .min files changes, before the commit
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const ROOT = new URL("../", import.meta.url), v = (f) => createHash("md5").update(readFileSync(new URL(f, ROOT))).digest("hex").slice(0, 8);
const FILES = ["marina.css", "marina.js", "atlas.css", "atlas.js", "tide.css", "tide.js", "booking.css", "booking.js", "booking-content.js", "booking-config.js"];
const V = Object.fromEntries(FILES.map((f) => [f, v(f.replace(/\.(css|js)$/, ".min.$1"))]));
const LANGS = ["", "fr/", "de/", "pt/", "es/", "it/"];
const PAGES = [...LANGS.map((l) => l + "index.html"), ...LANGS.map((l) => l + "experiences.html"), ...LANGS.map((l) => l + "sunrise-cruise.html"), "book.html", "book-day.html", "book-sunset.html", "book-sunrise.html"];
for (const p of PAGES) {
  const u = new URL(p, ROOT), a = readFileSync(u, "utf8");
  const b = a.replace(/(["\/])(marina|atlas|tide|booking|booking-content|booking-config)\.min\.(css|js)(\?v=\w+)?"/g, (_, q, n, t) => `${q}${n}.min.${t}?v=${V[`${n}.${t}`]}"`);
  if (b !== a) writeFileSync(u, b);
  console.log(p, (b.match(/[\w-]+\.min\.\w+\?v=\w+/g) || []).length, "files with a version");
}
