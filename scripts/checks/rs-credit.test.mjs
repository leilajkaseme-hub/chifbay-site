// The Re:solve credit (scripts/add-rs-credit.mjs): right line and link per language, one copy only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withCredit } from "../add-rs-credit.mjs";

const page = (lang) => `<html lang="${lang}"><body><footer><div class="wrap"><div class="fbot">
      <div class="flegal"><a href="/privacy">Privacy</a></div>
      <span class="fcr">© Chifbay</span>
    </div></div></footer></body></html>`;
const count = (h) => h.split("<!-- rs-credit -->").length - 1;
const WORD = '<b>Re<span class="rs-dots">:</span>solve</b>';   // the colon in its own span: neon dots (6 Dec 2026)

test("each language gets its own line and resolvestudio.pt link", () => {
  const want = {
    en: ["Website by", "https://resolvestudio.pt/?"], pt: ["Site criado por", "https://resolvestudio.pt/?"],
    fr: ["Site créé par", "https://resolvestudio.pt/fr/?"], de: ["Website von", "https://resolvestudio.pt/de/?"],
    es: ["Web creada por", "https://resolvestudio.pt/es/?"], it: ["Sito creato da", "https://resolvestudio.pt/it/?"],
  };
  for (const [lang, [line, link]] of Object.entries(want)) {
    const h = withCredit(page(lang));
    assert.equal(count(h), 1, lang);
    assert.ok(h.includes(`target="_blank">${line} ${WORD}</a>`), lang);
    assert.ok(!/<svg|rs-logo/.test(h), lang);   // text only, no logo
    assert.ok(h.includes(`href="${link}utm_source=chifbay.com&amp;utm_medium=referral&amp;utm_campaign=site-credit"`), lang);
    assert.ok(!/\/\/(www\.)?resolve\.pt/.test(h), lang);   // resolve.pt is another company
  }
});

test("the credit is the last item of the bottom strip, and a rerun changes nothing", () => {
  const once = withCredit(page("en"));
  assert.match(once, /<span class="fcr">© Chifbay<\/span>\s*<!-- rs-credit -->[\s\S]*<!-- \/rs-credit -->\s*<\/div><\/div><\/footer>/);
  assert.equal(withCredit(once), once);
  // an older credit with the logo (4 Dec 2026) becomes the text one
  const old = once.replace(/<!-- rs-credit -->[\s\S]*<!-- \/rs-credit -->/, '<!-- rs-credit --><a class="rs-credit" href="x"><span>Website by</span><svg class="rs-logo"></svg></a><!-- /rs-credit -->');
  assert.equal(withCredit(old), once);
  // the plain text credit (4 Dec 2026) gets the neon dots span
  const plain = once.replace(WORD, "<b>Re:solve</b>");
  assert.equal(withCredit(plain), once);
});

test("a page copied from another language gets its own language back", () => {
  const copied = withCredit(page("en")).replace('lang="en"', 'lang="de"');
  const fixed = withCredit(copied);
  assert.equal(count(fixed), 1);
  assert.ok(fixed.includes(`>Website von ${WORD}</a>`) && fixed.includes("resolvestudio.pt/de/?"));
});

test("404 gets a slim strip after its content; pages with no footer stay as they are", () => {
  const nf = `<html lang="en"><body><div class="nf-wrap"><div class="nf-inner"><p>x</p></div></div>\n<script></script></body></html>`;
  const h = withCredit(nf, "404.html");
  assert.match(h, /<\/div><\/div>\n<!-- rs-credit --><div class="rs-foot" role="contentinfo"><a class="rs-credit"/);
  assert.equal(withCredit(h, "404.html"), h);
  const plain = `<html lang="en"><body><main>private</main></body></html>`;
  assert.equal(withCredit(plain, "private/x.html"), plain);
});
