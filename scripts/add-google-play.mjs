/**
 * Puts the Google Play badge next to the App Store badge, on every page that has it (29 Dec 2026).
 *   node scripts/add-google-play.mjs [--live] [--write]      dry run without --write
 * Without --live: the badge is shown with « soon » and does not link, because the app is not on Google Play yet.
 * The day it is public: run it once with --live --write. Safe to run again. Run it after add-app-store.mjs or set-footer.mjs.
 * Badge: Google's own artwork, one per language, assets/google-play/.
 */
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), WRITE = process.argv.includes("--write"), LIVE = process.argv.includes("--live");
const URL = "https://play.google.com/store/apps/details?id=com.chifandco.chifbay";
const T = { en: ["Get it on Google Play", "Android, soon"], fr: ["Disponible sur Google Play", "Android, bientôt"], de: ["Jetzt bei Google Play", "Android, bald"], pt: ["Disponível no Google Play", "Android, em breve"], es: ["Disponible en Google Play", "Android, pronto"], it: ["Disponibile su Google Play", "Android, presto"] };
const OLD = /<(a|span) class="fappg[\s\S]*?<\/\1><!-- \/play -->/g, APPLE = /<a class="fappb"[\s\S]*?<\/a>/g;
let n = 0, same = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "vendor", "scripts"].includes(e.name)) continue;
    const p = path.join(dir, e.name); if (e.isDirectory()) { walk(p); continue; } if (!e.name.endsWith(".html")) continue;
    const was = fs.readFileSync(p, "utf8"); if (!was.includes('class="fappb"')) continue;
    const l = (was.match(/<html[^>]*\slang="([a-z]{2})/i) || [, "en"])[1].toLowerCase(), k = T[l] ? l : "en", [alt, soon] = T[k];
    const img = `<img src="/assets/google-play/${k}.webp" alt="${alt}${LIVE ? "" : ` (${soon})`}" width="148" height="44" loading="lazy" decoding="async">`;
    const tag = (LIVE ? `<a class="fappg" href="${URL}" target="_blank" rel="noopener">${img}</a>` : `<span class="fappg soon">${img}<em>${soon}</em></span>`) + "<!-- /play -->";
    const now = was.replace(OLD, "").replace(APPLE, (m) => m + tag);
    if (now === was) { same++; continue; } n++; if (WRITE) fs.writeFileSync(p, now);
  }
})(ROOT);
console.log(`${n} pages ${WRITE ? "changed" : "to change"}, ${same} already right`);
