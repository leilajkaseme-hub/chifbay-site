/**
 * The sunset trip: "leaves 1 h 15 before sunset" becomes the owner's rule of 30 Dec 2026, back at the marina
 * 30 minutes after sunset, so it leaves 1 h 30 (2 h trip) or 2 h (2 h 30 trip) before it.
 *
 *   node scripts/set-sunset-rule.mjs            what would change
 *   node scripts/set-sunset-rule.mjs --write    change it
 *   node scripts/set-sunset-rule.mjs --left     sentences that still carry the old rule or an old hour
 *
 * Only text next to a word for sunset is touched: "1 h 15" of a walk or a bus ride stays. Safe to run twice.
 */
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), WRITE = process.argv.includes("--write"), LEFT = process.argv.includes("--left");
const SKIP = /(^|\/)(node_modules|\.git|ig-auto|shorts|vendor|checks)(\/|$)|\.min\.(js|css)$|set-sunset-rule\.mjs$|shift-sunset-time\.mjs$|lib\/sunset\.mjs$|^(booking|tide|booking-content)\.js$/;
function* walk(d = "") { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const p = d ? d + "/" + e.name : e.name; if (SKIP.test(p)) continue; if (e.isDirectory()) yield* walk(p); else if (/\.(html|js|mjs|json|txt|md|xml)$/.test(p)) yield p; } }

const SUN = /sunset|sun goes down|sun sets|goes down|coucher|sonnenunter|p[oôó]r[ -]do[ -]sol|sol se p[oô]r|puesta|atardecer|ocaso|tramonto|sole (?:cala|tramonta)/i;
// the length before sunset, however it is written, and what replaces it in each language
const T = "(?:<[^>]+>|\\s|&nbsp;|\\u00a0|\\u202f)*";
const RULES = [
  // the 2 h trip named with its price or its length just before: its own hour
  [/((?:2 ?h|2 hours|2 heures|2 Std\.?|2 Stunden|2 horas|2 ore)[^.;<]{0,40}(?:leav|depart|départ|Abfahrt|Start|partida|saída|salida|partenza)[a-zé]*:? )(?:1 ?h ?15|75[ -]min\w*|1 Std\.? ?15(?: Min\.?)?)(?=[^.]{0,20}(?:before|avant|vor|antes|prima))/gi, (m, a) => a + (/Std|Stunden|Abfahrt|Start/.test(a) ? "1,5 Stunden" : "1 h 30")],
  [/1 Std\.? ?15(?: ?Min(?:uten|\.)?)?(?=[^.]{0,70}(?:vor|bevor))|\b1 ?h ?15(?: ?min)?(?=(?:<[^>]+>|\s)*vor\b)|75 Minuten(?=[^.]{0,30}vor)|eine? (?:gute )?(?:Stunde und eine )?Viertelstunde(?=[^.]{0,30}vor)/g, "1,5 bis 2 Stunden"],
  [/\b1 ?h ?15(?: ?min(?:utes)?)?(?=(?:<[^>]+>|\s)*avant)|\b75 minutes(?=(?:<[^>]+>|\s)*avant)|\bune heure et quart(?=(?:<[^>]+>|\s)*avant)/g, "1 h 30 à 2 h"],
  [/\b1 ?h ?15(?: ?min(?:utos)?)?(?=(?:<[^>]+>|\s)*antes d[oe] p)|\b75 minutos(?=(?:<[^>]+>|\s)*antes d[oe] p[oô]r)|\buma hora e (?:um )?quarto(?=(?:<[^>]+>|\s)*antes)/g, "1 h 30 a 2 h"],
  [/\b1 ?h ?15(?: ?min(?:utos)?)?(?=(?:<[^>]+>|\s)*antes)|\b75 minutos(?=(?:<[^>]+>|\s)*antes)|\buna hora y cuarto(?=(?:<[^>]+>|\s)*antes)/g, "entre 1 h 30 y 2 h"],
  [/\b1 ?h ?15(?: ?min(?:uti)?)?(?=(?:<[^>]+>|\s)*prima)|\b75 minuti(?=(?:<[^>]+>|\s)*prima)|\bun['’]ora e (?:un )?quarto(?=(?:<[^>]+>|\s)*prima)/g, "da 1 h 30 a 2 h"],
  [/\b1 ?h ?15(?: ?min(?:utes)?)?(?=(?:<[^>]+>|\s)*(?:before|ahead of|prior))|\b1 hour 15(?: minutes)?(?=(?:<[^>]+>|\s)*before)|\b75[ -]minutes?(?=(?:<[^>]+>|\s)*(?:before|ahead))/g, "1 h 30 to 2 h"],
  [/\ban hour and a quarter(?=(?:<[^>]+>|\s)*before)/g, "an hour and a half to two hours"],
  // rounding
  [/rounded down to the quarter hour/g, "to the nearest quarter hour"], [/arrondi au quart d(['’])heure inférieur/g, "au quart d$1heure près"],
  [/abgerundet auf die (?:volle )?Viertelstunde|auf die Viertelstunde abgerundet/g, "auf die Viertelstunde gerundet"], [/arredondado ao quarto de hora anterior/g, "arredondado ao quarto de hora"],
  [/redondeado al cuarto de hora anterior/g, "redondeado al cuarto de hora"], [/arrotondato al quarto d(['’])ora inferiore/g, "arrotondato al quarto d$1ora"],
];
// the example hours of the 2 h trip: December and June
const HOURS = [
  [/\b16([:h.])45\b(?=[^.;]{0,60}(?:Decem|décem|Dezem|dezem|diciem|dicem|winter|hiver|Winter|inverno|invierno))|(?<=(?:Decem|décem|Dezem|dezem|diciem|dicem|[Ww]inter|hiver|inverno|invierno)[^.;]{0,70})\b16([:h.])45\b/g, (m, a, b) => "16" + (a || b) + "30"],
  [/\b20([:h.])00\b(?=[^.;]{0,60}(?:June|juin|Juni|junho|junio|giugno|midsummer|summer|été|Sommer|verão|verano|estate))|(?<=(?:June|juin|Juni|junho|junio|giugno|[Ss]ummer|été|Sommer|verão|verano|estate)[^.;]{0,70})\b20([:h.])00\b/g, (m, a, b) => "19" + (a || b) + "45"],
  [/\b20 h\b(?=[^.;0-9]{0,40}juin)|(?<=juin[^.;]{0,50})\b20 h\b(?! ?\d)/g, "19 h 45"],
];
let files = 0, places = 0; const left = [];
const near = (s, i, n) => s.slice(Math.max(0, i - 160), i + n + 160).replace(/<[^>]+>/g, " ");
for (const rel of walk()) {
  const p = path.join(ROOT, rel), old = fs.readFileSync(p, "utf8"); let s = old, n = 0;
  for (const [re, to] of RULES) s = s.replace(re, (...a) => { if (!SUN.test(near(a.at(-1), a.at(-2), a[0].length))) return a[0]; n++; return typeof to === "function" ? to(...a) : to.replace("$1", a[1] || ""); });
  for (const [re, to] of HOURS) s = s.replace(re, (...a) => { const at = a.at(-2), str = a.at(-1), c = near(str, at, a[0].length); if (!SUN.test(c) || /restaurant|dinner|open|ouvert|geöffnet|aberto|abierto|aperto|concert|show|fireworks|museum/i.test(str.slice(Math.max(0, at - 60), at + 60).replace(/<[^>]+>/g, " "))) return a[0]; n++; return typeof to === "function" ? to(...a) : to; });
  if (n && s !== old) { files++; places += n; if (WRITE) fs.writeFileSync(p, s); }
  if (LEFT) {
    const t = s.replace(/<(script|style)(?![^>]*ld\+json)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    for (const x of t.split(/(?<=[.!?])\s|"\s*[,}\]]/)) if (SUN.test(x) && (/\b1 ?h ?15\b|75[ -]min|1 Std\.? ?15|hour and a quarter|heure et quart|Viertelstunde (?:vor|früher)|hora y cuarto|ora e (?:un )?quarto/.test(x) || /\b(16[:h.]4[05]|16[:h.]50|17[:h.]\d\d|20[:h.]00|18[:h.](?:00|15|30))\b/.test(x)) && /leav|depart|cast|sets off|start|goes|part|départ|fähr|Abfahrt|legt|sai|parte|sale|salida|partenza|trip|sortie|Fahrt|passeio|paseo|uscita/i.test(x)) left.push(rel + " | " + x.trim().slice(0, 260));
  }
}
if (LEFT) console.log([...new Set(left)].join("\n")); else console.log(`${WRITE ? "changed" : "would change"} ${places} places in ${files} files`);
