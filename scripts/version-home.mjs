#!/usr/bin/env node
// version-home.mjs: the six home pages ask for marina.min.css?v=<its content> (atlas too), so a phone or an iPad never shows a new page
// with yesterday's styles kept in memory (it happened to Theo on 30 Dec 2026: GitHub lets a browser keep a file 10 minutes).
//   node scripts/version-home.mjs     run it each time a marina.min or atlas.min file changes, before the commit
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const ROOT = new URL("../", import.meta.url), v = (f) => createHash("md5").update(readFileSync(new URL(f, ROOT))).digest("hex").slice(0, 8);
const V = {}; for (const n of ["marina", "atlas"]) for (const t of ["css", "js"]) V[n + t] = v(`${n}.min.${t}`);
for (const l of ["", "fr/", "de/", "pt/", "es/", "it/"]) {
  const u = new URL(l + "index.html", ROOT), a = readFileSync(u, "utf8"), b = a.replace(/(["\/])(marina|atlas)\.min\.(css|js)(\?v=\w+)?"/g, (_, p, n, t) => `${p}${n}.min.${t}?v=${V[n + t]}"`);
  if (b !== a) writeFileSync(u, b); console.log(l || "en/", (b.match(/(marina|atlas)\.min\.\w+\?v=\w+/g) || []).join(" "));
}
