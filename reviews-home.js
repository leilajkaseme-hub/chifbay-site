/* Chifbay home page, "Guest voices" (29 Dec 2026, Theo: « like we have loads of reviews, everyone's happy »).
   A wall of our real reviews, read from the same reviews.json as /reviews, so a new one shows by itself.
   Computer: columns that drift slowly, stopped by the pointer or by the button. Phone and calm motion: a rail to swipe.
   Without JavaScript the three cards in the page stay. Nothing is invented: words, names, dates and photos are the guest's own. */
(function () {
  var wrap = document.getElementById("revsLive"), countEl = document.getElementById("revsCount");
  if (!wrap) return;
  var A = function (n, d) { return wrap.getAttribute("data-" + n) || d; }, LANG = (document.documentElement.lang || "en").slice(0, 2);
  var AVG = A("average", "★ average across {n} verified reviews"), PAUSE = A("pause", "Pause reviews"), PLAY = A("play", "Play reviews");
  var NAMES = { google: "Google", tripadvisor: "Tripadvisor", getyourguide: "GetYourGuide" }, LOGO = { google: "googlemaps", tripadvisor: "tripadvisor", getyourguide: "getyourguide" };
  /* people on board, not another empty horizon */
  var PIC = ["3f7086e1be276765-1", "63010fc81a95b6d9-1", "gyg-1dd1b9ef93fc-1", "eb909f10a2597e25-4", "cf87487c54baa661-1", "e1707c388194f625-1", "4655e13aecd4d356-1", "7b7011515c484df0-1"];
  /* family and partners stay on /reviews, not on the front page */
  var SKIP = /^(natalia coelho|enzo( m)?)$/i;
  var WORDS = { pt: "de uma muito foi com para que não barco", fr: "une très nous est les des avec pour bateau", de: "und der die war sehr wir ein mit boot", es: "una muy con para que los fue barco", it: "una molto con per che gli barca" };
  function esc(s) { return (s || "").replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  /* The guest's own words when they are in the language of the page, the English translation otherwise. */
  function words(r) {
    if (!r.translation) return r.text;
    var t = " " + r.text.toLowerCase().replace(/[^a-zà-ÿß]+/g, " ") + " ", n = (WORDS[LANG] || "").split(" ").filter(function (w) { return w && t.indexOf(" " + w + " ") > -1; }).length;
    return n > 2 ? r.text : r.translation;
  }
  function when(d) { var t = Date.parse(d || ""); try { return t ? new Date(t).toLocaleDateString(LANG, { month: "short", year: "numeric" }) : ""; } catch (e) { return ""; } }
  function key(s) { return (s || "").toLowerCase().replace(/[^a-z]+/g, " ").trim(); }
  /* the same guest wrote on two platforms: one card */
  function unique(list) {
    var seen = [];
    return list.filter(function (r) {
      var k = key(r.translation || r.text).split(" "), a = {}; k.forEach(function (w) { a[w] = 1; });
      var twin = seen.some(function (b) { var n = k.filter(function (w) { return b[w]; }).length; return k.length > 7 && n / k.length > .72; });
      if (!twin) seen.push(a); return !twin;
    });
  }
  function photo(r) { return (r.photos || []).filter(function (p) { return PIC.some(function (id) { return p.indexOf(id) > -1; }); })[0]; }
  function card(r, i, copy) {
    var t = words(r).trim(), p = photo(r), big = !p && t.length < 105, name = /traveler$/i.test(r.author) ? (r.country || r.author) : r.author, mt = (r.author.match(/[A-Za-zÀ-ÿ]/) || ["C"])[0].toUpperCase();
    return '<figure class="rw-c' + (big ? " big" : "") + (p ? " pic" : "") + (i % 5 === 2 && !p ? " sand" : "") + '"' + (copy ? ' aria-hidden="true"' : ' role="listitem"') + ">" +
      (p ? '<img src="/' + esc(p.replace(/\.jpg$/, ".webp")) + '" alt="" loading="lazy" decoding="async">' : "") +
      '<span class="rw-s" role="img" aria-label="' + Math.round(r.rating) + '/5">' + "★★★★★".slice(0, Math.round(r.rating)) + "</span><q>" + esc(t) + "</q><figcaption><i aria-hidden=\"true\">" + mt + '</i><span><b>' + esc(name) + "</b><small>" + esc(when(r.date)) + '</small></span><img class="rw-l" src="/assets/partners/' + LOGO[r.source] + '.svg" alt="' + NAMES[r.source] + '" loading="lazy" decoding="async"></figcaption></figure>';
  }
  fetch("/reviews.json", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
    var all = (d.reviews || []).filter(function (r) { return r.text && r.text.length > 8 && r.rating >= 4 && LOGO[r.source] && !SKIP.test(r.author); });
    if (!all.length) return;
    /* photos and medium texts first: they are read, a very long one is not */
    var score = function (r) { var l = words(r).length; return (photo(r) ? 260 : 0) + (l < 330 ? 120 : l < 560 ? 60 : 0) + (l > 90 ? 40 : 0) + (Date.parse(r.date) || 0) / 864e9; };
    all = unique(all.sort(function (a, b) { return score(b) - score(a); }));
    /* one photo card every fourth place */
    var pics = all.filter(photo), txt = all.filter(function (r) { return !photo(r); }), list = [];
    while (txt.length || pics.length) { if (pics.length && list.length % 4 === 1) list.push(pics.shift()); else if (txt.length) list.push(txt.shift()); else list.push(pics.shift()); }
    if (countEl && d.aggregate) countEl.textContent = d.aggregate.rating.toFixed(1) + AVG.replace("{n}", d.aggregate.count);
    var by = d.aggregate && d.aggregate.bySource; if (by) Object.keys(by).forEach(function (k) { var e = document.querySelector('[data-rv-src="' + k + '"]'); if (e) e.textContent = by[k]; });
    var calm = matchMedia("(prefers-reduced-motion: reduce)"), wide = matchMedia("(min-width: 861px)"), mode = "";
    function draw() {
      var n = wide.matches && !calm.matches ? (innerWidth > 1280 ? 4 : 3) : 0, m = "c" + n; if (m === mode) return; mode = m;
      if (!n) { wrap.className = "revs rw-rail"; wrap.setAttribute("tabindex", "0"); wrap.setAttribute("role", "list"); wrap.setAttribute("aria-label", A("rail-label", "Guest reviews")); wrap.innerHTML = list.map(function (r, i) { return card(r, i); }).join(""); return; }
      wrap.removeAttribute("tabindex"); wrap.removeAttribute("role"); wrap.className = "revs rw-wall"; var cols = []; for (var c = 0; c < n; c++) cols.push([]);
      var h = cols.map(function () { return 0; });
      list.forEach(function (r) { var k = h.indexOf(Math.min.apply(null, h)); cols[k].push(r); h[k] += 150 + words(r).length * .72 + (photo(r) ? 250 : 0); });
      wrap.innerHTML = '<div class="rw-win">' + cols.map(function (c, k) {
        return '<div class="rw-col"><div class="rw-run' + (k % 2 ? " up" : "") + '" style="--t:' + Math.round(h[k] / 21) + 's"><div class="rw-set" role="list">' + c.map(function (r, i) { return card(r, i + k * 3); }).join("") + '</div><div class="rw-set" aria-hidden="true">' + c.map(function (r, i) { return card(r, i + k * 3, 1); }).join("") + "</div></div></div>";
      }).join("") + '</div><button type="button" class="rw-pp" aria-pressed="false" aria-label="' + esc(PAUSE) + '"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="a" d="M4 3h3v10H4zM9 3h3v10H9z"/><path class="b" d="M4 2.5v11l9-5.5z"/></svg></button>';
      var b = wrap.querySelector(".rw-pp"); b.addEventListener("click", function () { var off = wrap.classList.toggle("off"); b.setAttribute("aria-pressed", off); b.setAttribute("aria-label", off ? PLAY : PAUSE); });
      if ("IntersectionObserver" in window) new IntersectionObserver(function (e) { wrap.classList.toggle("away", !e[0].isIntersecting); }).observe(wrap);
    }
    draw(); [calm, wide].forEach(function (q) { q.addEventListener ? q.addEventListener("change", draw) : q.addListener(draw); }); addEventListener("resize", draw);
  }).catch(function () {});
})();
