#!/usr/bin/env node
// build-sunrise-page.mjs: /sunrise-cruise in 6 languages, and the same booking box on /book-sunrise.
//   node scripts/build-sunrise-page.mjs      then node scripts/version-home.mjs
//
// The frame (head, menu, footer, the route map and the films) is read from sunset-cruise.html of the same
// language, so the two pages stay alike. The words: scripts/data/sunrise-page.mjs. The words of the
// booking box: booking-content.js, the same ones booking.js shows.
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
import WORDS from "./data/sunrise-page.mjs";
import { sunriseDeparture, sunriseFunchal } from "./lib/sunset.mjs";

const ROOT = new URL("../", import.meta.url), BASE = "https://chifbay.com";
const read = (f) => readFileSync(new URL(f, ROOT), "utf8"), write = (f, s) => writeFileSync(new URL(f, ROOT), s);
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const plain = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const part = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw new Error(`not found: ${a} ... ${b}`); return s.slice(i, j + b.length); };
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error(`${s.split(a).length - 1} times: ${a.slice(0, 80)}`); return s.replace(a, () => b); };

/** The words of booking-content.js in one language. */
function words(lang) {
  const window = {}, box = { window, location: { search: "" }, document: { documentElement: { lang } }, navigator: {} };
  vm.runInNewContext(read("booking-content.js"), box);
  return window.CHIFBAY_CONTENT.t;
}

/** The booking on one screen: booking.js fills it (data-one). */
function bookingBox(lang) {
  const t = words(lang), line = (k, cls = "ob-l") => `<p class="${cls}" data-t="${k}">${t(k)}</p>`;
  const field = (id, k, type, auto, more = "") => `<div class="bkfield"><label for="${id}" data-t="${k}">${t(k)}</label><input id="${id}" name="${type === "text" ? "name" : type}" type="${type}" required autocomplete="${auto}"${more}></div>`;
  return `<div class="ob-box" id="bkbox" data-one data-trip="sunrise">
      <div id="bkloading"><p class="bkload" data-t="ui.loading">${t("ui.loading")}</p></div>
      <div id="bkflow" hidden>
        ${line("ob.len")}
        <div class="ob-lens" id="bktrips"></div>
        ${line("ob.day")}
        <div id="bkwhen"><div id="bkcal"></div><div id="bksky" role="img" hidden></div><div id="bktimes" aria-live="polite"></div></div>
        <form id="bkform">
          <div class="ob-who" id="bkwho" hidden>
            ${line("ob.seats")}
            <div class="ob-seats" id="bkseats"></div><select id="bkguests" name="guests" hidden></select>
            <div class="bkfields">
              ${field("bkname", "ui.name", "text", "name", ' maxlength="120"')}
              ${field("bkemail", "ui.email", "email", "email", ' inputmode="email" autocapitalize="off" spellcheck="false"')}
              <div class="bkfield"><label for="bkphone" data-t="ui.phone">${t("ui.phone")}</label><div class="bkphonerow"><select id="bkcc" aria-label="Country code"></select><input id="bkphone" name="phone" type="tel" required autocomplete="tel" maxlength="20" inputmode="tel"></div></div>
            </div>
            <ul class="ob-sum"><li id="bkline"></li><li><span data-t="ob.now">${t("ob.now")}</span><b id="bknow"></b></li><li><span data-t="ob.board">${t("ob.board")}</span><b id="bkdue"></b></li></ul>
            <button type="submit" class="btn btn-p btn-lg" id="bkpay" data-t="ui.book">${t("ui.book")}</button>
            <p class="ob-small" data-t="ob.small">${t("ob.small")}</p>
          </div>
          <div class="bkmsg" id="bkmsg" role="alert"></div>
        </form>
      </div>
      <div id="bkstripe"></div>
    </div>`;
}
const bookSection = (lang, w) => `<section class="chapter ob" id="book">
  <div class="wrap-w ob-grid">
    <div class="ob-head">
      <h2 class="display">${w.bookH}</h2>
      <p class="ob-price"><span>${w.from}</span><b data-cb-price="sunrise">€400</b><span>${w.unit}</span></p>
      <div class="bkproof-slot"></div>
    </div>
    ${bookingBox(lang)}
    <div class="ob-facts"><ul>${w.facts.map(([k, v]) => `<li><span>${k}</span><b>${v}</b></li>`).join("")}</ul></div>
  </div>
</section>`;
const SCRIPTS = ["booking-config", "booking-content", "fx", "booking"].map((f) => `<script src="/${f}.min.js"></script>`).join("\n");

/** Hours for the 15th of each month of 2027. */
function table(lang, w) {
  const add = (hm, m) => { const [a, b] = hm.split(":").map(Number), x = a * 60 + b + m; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
  const rows = Array.from({ length: 12 }, (_, i) => {
    const d = `2027-${String(i + 1).padStart(2, "0")}-15`, dep = sunriseDeparture(d);
    const name = new Intl.DateTimeFormat(lang, { month: "long", timeZone: "UTC" }).format(new Date(d + "T12:00:00Z"));
    return `          <tr>${[name[0].toUpperCase() + name.slice(1), sunriseFunchal(d), dep, add(dep, 120), add(dep, 150)].map((c) => `<td>${c}</td>`).join("")}</tr>`;
  });
  return `<table class="cmp-t">
        <thead><tr>${w.th.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
        <tbody>
${rows.join("\n")}
        </tbody>
      </table>`;
}

const H2 = 'class="display reveal" data-mask style="font-size:clamp(1.9rem,3.6vw,3rem);margin-bottom:12px"';
const ICONS = ["anchor", "village", "sun", "drone", "cliff", "boat"];
const img = (f) => `style="--bg:url('/assets/${f}.jpg');--bgw:image-set(url('/assets/${f}.webp') type('image/webp'),url('/assets/${f}.jpg') type('image/jpeg'))" data-lzbg`;

for (const [lang, w] of Object.entries(WORDS)) {
  const dir = lang === "en" ? "" : lang + "/", up = dir ? "../" : "", url = `${BASE}/${dir}sunrise-cruise`, day = `/${dir}hidden-coves-half-day`;
  const src = read(`${dir}sunset-cruise.html`), link = (s) => s.replaceAll("{day}", day);
  const offers = [["2h", "Cabo Girão", "400"], ["2h30", "Ribeira Brava", "500"]];
  const ld = [
    { "@context": "https://schema.org", "@type": "Product", name: plain(w.h1), description: w.desc, image: `${BASE}/assets/sunrise-hero.jpg`, brand: { "@id": `${BASE}/#business` },
      offers: { "@type": "AggregateOffer", url, lowPrice: "400", highPrice: "500", offerCount: "2", priceCurrency: "EUR", availability: "https://schema.org/InStock",
        offers: offers.map(([h, p, a]) => ({ "@type": "Offer", name: `${w.nav} ${h}, ${p}`, price: a, priceCurrency: "EUR", availability: "https://schema.org/InStock", url })) } },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: w.faq.map(([, q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: plain(a) } })) },
    { "@context": "https://schema.org", "@graph": [{ "@type": "WebPage", "@id": `${url}#webpage`, url, name: w.title, description: w.desc, inLanguage: lang, primaryImageOfPage: { "@type": "ImageObject", url: `${BASE}/assets/serp/chifbay-dusk.jpg`, width: 1200, height: 900 } }] },
  ].map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join("\n");

  // ---- head: the one of the sunset page, with our words, pictures and data
  let head = src.slice(0, src.indexOf("<body"))
    .replace(/<!-- (seo|serp):ld -->[\s\S]*?<!-- \/\1:ld -->\n?/g, "").replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/g, "")
    .replaceAll("sunset-cruise", "sunrise-cruise").replace(/<title>[^<]*/, () => `<title>${w.title}`)
    .replace(/(<meta name="description" content=")[^"]*/, (_, a) => a + w.desc).replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + w.title)
    .replace(/(<meta property="og:description" content=")[^"]*/, (_, a) => a + w.desc).replace(/(<meta property="og:image" content=")[^"]*/, `$1${BASE}/assets/serp/chifbay-dusk.jpg`)
    .replace(/<link rel="preload" as="image"[^>]*>/, '<link rel="preload" as="image" type="image/webp" href="/assets/sunrise-hero.webp" fetchpriority="high"/>');
  head = swap(head, '<link rel="stylesheet" href="/tide.min.css', '<link rel="stylesheet" href="/booking.min.css"/>\n<link rel="stylesheet" href="/tide.min.css');
  head = head.replace("</head>", () => `${ld}\n</head>`);

  const nav = part(src, "<body", "</div></nav>\n").replaceAll(`/${dir}sunset-cruise">`, (m) => m)
    .replace(/(<div class="langmenu">)([\s\S]*?)(<\/div>)/, (_, a, b, c) => a + b.replaceAll("sunset-cruise", "sunrise-cruise") + c).replace(/<a class="nc" href="[^"]*"/, '<a class="nc" href="#book"');
  const route = part(src, "<!-- tide:route -->", "<!-- /tide:route -->").replace(/(<div class="t-legend">[\s\S]*?)<\/div>/, (_, a) => `${a}<span>${w.legend}</span></div>`);
  const films = part(src, "<!-- media-included -->", "<!-- /media-included -->");
  const foot = part(src, "<footer>", "</footer>");
  const wa = (src.match(/<a class="wa"[\s\S]*?<\/a>/) || [""])[0];

  const main = `<header class="hero sub t-frame">
  <div class="hero-media">
    <div class="hbg" role="img" aria-label="${w.alt}" style="background-image:url('/assets/sunrise-hero.jpg');background-image:image-set(url('/assets/sunrise-hero.webp') type('image/webp'),url('/assets/sunrise-hero.jpg') type('image/jpeg'));background-position:44% 60%"></div>
  </div>
  <div class="hov"></div>
  <div class="wrap-w hc">
    <div class="hbadge">${w.badge}</div>
    <h1 data-mask>${w.h1}</h1>
    <p class="hsub">${w.sub}</p>
    <div class="hact"><a class="btn btn-p btn-lg" href="#book">${w.cta} ${ARROW}</a></div>
    <div class="tour-meta">
${w.meta.map(([k, v], i) => `      <div class="tm"><div class="k">${k}</div><div class="v">${i === 0 ? `<span class="now" data-cb-price="sunrise">${v}</span>` : i === 3 ? `${v}<span class="sundep" data-cb-risedep hidden>, ${w.tom} <b></b></span>` : v}</div></div>`).join("\n")}
    </div>
  </div>
</header>

${bookSection(lang, w)}

<section class="chapter" style="padding-top:0">
  <div class="wrap-w">
    <div class="ed2">
      <div class="col-t">
        <h2 class="reveal" data-mask>${w.expH}</h2>
${w.exp.map((p) => `        <p class="reveal d1">${link(p)}</p>`).join("\n")}
      </div>
      <div class="col-v stack">
        <div class="fig lead-fig clip" style="aspect-ratio:4/3"><div class="im" ${img("g-sunrise")}></div><span class="fig-cap">${w.cap}</span></div>
      </div>
    </div>
  </div>
</section>

${route}

<section class="chapter" style="padding-top:0">
  <div class="wrap-w">
    <h2 ${H2}>${w.itH}</h2>
    <div class="tl reveal">
${w.it.map(([a, h, p, only], i) => `      <div class="tli" data-ic="${ICONS[i]}"><div class="tlt">${a}</div><div class="tlc"><h4>${h}${only ? `<span style="color:var(--gold);font-size:.8rem"> · ${only}</span>` : ""}</h4><p>${p}</p></div></div>`).join("\n")}
    </div>
  </div>
</section>

<section class="chapter" style="padding-top:0" id="times">
  <div class="wrap-w">
    <h2 ${H2}>${w.whenH}</h2>
    <p class="reveal d1" style="max-width:62ch;color:var(--mist)">${w.whenP}</p>
    <div class="cmp-wrap reveal">
      ${table(lang, w)}
    </div>
  </div>
</section>

${films}

<section class="chapter" style="padding-top:0">
  <div class="wrap-w">
    <h2 ${H2}>${w.faqH}</h2>
    <div class="faq">
${w.faq.map(([ic, q, a]) => `      <details class="reveal"><summary><i class="qi qi-${ic}" aria-hidden="true"></i>${q}<span class="fi">+</span></summary><p class="fb">${link(a)}</p></details>`).join("\n")}
    </div>
  </div>
</section>

<section class="reserve" id="reserve">
  <div class="im" ${img("sunrise-hero")}></div>
  <div class="ov"></div>
  <div class="wrap-w rc">
    <h2 class="reveal" data-mask>${w.endH}</h2>
    <p class="reveal d1">${w.endP}</p>
    <div class="cact reveal d1">
      <a class="btn btn-p btn-lg" href="#book">${w.cta} ${ARROW}</a>
      <a class="btn btn-g btn-lg" href="https://wa.me/351937200320" target="_blank" rel="noopener">${w.ask}</a>
    </div>
    <div class="alt reveal d2">${w.call} <a href="tel:+351937200320">+351 937 200 320</a></div>
  </div>
</section>`;

  const end = `${wa}

${SCRIPTS}
<script src="${up}peak.min.js"></script>
<script src="${up}atlas.min.js"></script>
<div class="t-sbar" role="region" aria-label="${w.sbar}"><div><span class="t-sbar-k">${w.from}</span><span class="t-sbar-v" data-cb-price="sunrise">€400</span></div><a class="btn" href="#book">${w.sbar} ${ARROW}</a></div>
<script src="/tide.min.js" defer></script>
<script src="/vendor/motion/motion-11.18.2.min.js" defer></script>
<script src="/marina.min.js" defer></script>
</body>
</html>
`;
  write(`${dir}sunrise-cruise.html`, `${head}${nav}\n${main}\n\n${foot}\n\n${end}`);
  console.log(`${dir}sunrise-cruise.html`);
}

// ---- /book-sunrise: the same box, nothing to scroll past
let b = read("book-sunrise.html");
b = b.replace(/<main class="bkwrap"[\s\S]*?<\/main>/, () => {
  const old = read("book-sunset.html"), sure = part(old, '<section class="bkreassure">', "</section>").replace("included on both trips", "included");
  return `<main class="bkwrap">\n\n${bookSection("en", WORDS.en).replace('class="chapter ob"', 'class="ob"').replace('class="wrap-w ob-grid"', 'class="ob-grid"')}\n\n  ${sure}\n</main>`;
});
write("book-sunrise.html", b);
console.log("book-sunrise.html");
