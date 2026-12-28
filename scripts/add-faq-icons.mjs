#!/usr/bin/env node
// One small line icon before each question of the FAQ, on every page and in every language.
//   node scripts/add-faq-icons.mjs --write      (dry run without --write)
// The icon follows the English question; the same page in another language has the same questions in the same order.
// Icons are drawn in marina.css (.qi-*). A second run changes nothing.
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), WRITE = process.argv.includes("--write");
const RULES = [ // first match wins
  [/cruise passengers/i, "ship"], [/skywalk|viewpoint/i, "view"], [/fireworks from a boat/i, "spark"], [/fireworks start/i, "clock"], [/cheaper|more expensive|better than a shared/i, "people"], [/cost|how much|€500/i, "price"],
  [/pay|book a private|do i book/i, "card"], [/how far ahead|cancel/i, "calendar"], [/dolphin|whale/i, "dolphin"], [/bathroom/i, "bath"], [/vegetarian/i, "leaf"], [/children/i, "child"], [/music/i, "music"], [/should we bring/i, "bag"],
  [/seasick/i, "wave"], [/drone/i, "drone"], [/cold|warm enough/i, "temp"], [/weather|cloudy/i, "cloud"], [/without a skipper|drive the boat/i, "helm"], [/what boat|on board\?/i, "boat"], [/included|food/i, "glass"],
  [/which trip should/i, "compass"], [/difference/i, "swap"], [/at sunset instead/i, "sun"], [/swim/i, "swim"], [/what time|how long/i, "clock"], [/how many|only for our|shared with|is the boat private/i, "people"], [/where|leave from|depart|meet/i, "pin"], [/route|get to|goes to|stops at|which/i, "route"], [/best/i, "compass"],
];
const icon = q => (RULES.find(([re]) => re.test(q)) || [0, "compass"])[1];
const Q = /(<details[^>]*>\s*<summary[^>]*>)(\s*<i class="qi[^>]*><\/i>)?((?:(?!<\/summary>)[\s\S])*?<span class="fi")/g;
const text = h => h.replace(/<[^>]*>?/g, "").trim();
function put(file, s, list) { let i = 0; const t = s.replace(Q, (_, a, __, b) => `${a}<i class="qi qi-${list[i++]}" aria-hidden="true"></i>${b}`); if (t !== s) { pages++; if (WRITE) writeFileSync(file, t); } }
const en = readdirSync(ROOT).filter(f => f.endsWith(".html")); let pages = 0;
// pages with their own questions
const LIST = { "best-boat-trips-madeira": "compass price dolphin pin ship", "private-boat-tour-madeira": "price people glass clock pin calendar", "bootstour-funchal": "pin price clock swim glass dolphin card calendar", "passeio-de-barco-funchal": "pin price clock swim glass calendar", "sunset-cruise": "clock swap swim glass cloud view bag calendar" };
for (const f of en) {
  const list = [...readFileSync(join(ROOT, f), "utf8").matchAll(Q)].map(m => icon(text(m[3]))); if (!list.length) continue;
  for (const p of [f, ...["fr", "de", "pt", "es", "it"].map(l => `${l}/${f}`)]) {
    const file = join(ROOT, p); if (!existsSync(file)) continue;
    const s = readFileSync(file, "utf8"), n = [...s.matchAll(Q)].length; if (!n) continue;
    const mine = n === list.length ? list : (LIST[f.slice(0, -5)] || "").split(" ");
    if (n !== mine.length) { console.log(`${p}: ${n} questions, no list for it: left alone`); continue; }
    put(file, s, mine);
  }
  if (!WRITE) console.log(f, list.join(" "));
}
for (const p of ["de/bootstour-funchal.html", "pt/passeio-de-barco-funchal.html"]) { const file = join(ROOT, p), s = readFileSync(file, "utf8"), l = LIST[p.slice(3, -5)].split(" "); if ([...s.matchAll(Q)].length === l.length) put(file, s, l); else console.log(p + ": left alone"); }
console.log(pages, WRITE ? "pages written" : "pages would change");
