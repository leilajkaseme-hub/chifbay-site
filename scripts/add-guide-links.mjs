#!/usr/bin/env node
// add-guide-links.mjs: two small links to our Madeira guides in the footer ("Explore" column)
// of the home page and of the practical info page, in the 6 languages. Only those pages:
// the same link on hundreds of articles would help nobody.
//
//   node scripts/add-guide-links.mjs           dry run
//   node scripts/add-guide-links.mjs --write   applies it
//
// The guides exist in Portuguese and English. Safe to run again.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = join(dirname(fileURLToPath(import.meta.url)), "..");
const WRITE = process.argv.includes("--write");
const TEXT = {
  en: ["Where to eat in Funchal", "What to see in Madeira"],
  pt: ["Onde comer no Funchal", "O que ver na Madeira"],
  fr: ["Où manger à Funchal", "Que voir à Madère"],
  de: ["Essen in Funchal", "Sehenswertes auf Madeira"],
  es: ["Dónde comer en Funchal", "Qué ver en Madeira"],
  it: ["Dove mangiare a Funchal", "Cosa vedere a Madeira"],
};
const link = (lang) => (lang === "pt"
  ? ["https://dining.pt/funchal/guias/", "https://activities.pt/madeira/"]
  : ["https://dining.pt/en/funchal/guides/", "https://activities.pt/en/madeira/"]);
const AFTER = /([ \t]*)<a href="https:\/\/chifstays\.com" rel="noopener">[^<]*<\/a>\n/;

let changed = 0;
for (const lang of Object.keys(TEXT)) for (const page of ["index.html", "practical.html"]) {
  const rel = lang === "en" ? page : `${lang}/${page}`;
  const abs = join(SITE, rel);
  if (!existsSync(abs)) { console.log("no page:", rel); continue; }
  const h = readFileSync(abs, "utf8");
  if (h.includes("https://dining.pt/")) continue;
  if (!AFTER.test(h)) { console.log("no place for the links:", rel); continue; }
  const more = lang === "pt" ? "" : ' hreflang="en"';
  const out = h.replace(AFTER, (all, pad) => all + link(lang).map((u, i) => `${pad}<a href="${u}"${more} rel="noopener">${TEXT[lang][i]}&nbsp;↗</a>\n`).join(""));
  changed++;
  if (WRITE) writeFileSync(abs, out);
}
console.log(`${WRITE ? "WRITTEN" : "DRY RUN (add --write)"}: ${changed} page(s) changed`);
