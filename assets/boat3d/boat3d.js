/* The boat in 3D. Replaces the ".t-boat" block of tide.js. No library.
   At rest: our drone photo. A number = a short film flies the camera to that place, then a sharp still.
   From one number to the next the camera flies straight there (30 Dec 2026, before it went back up to the photo each time).
   Films are named <from>-<to>.mp4, "top" = the drone photo. Two <video> take turns: the old picture stays until the new film
   has drawn its first one, so nothing blinks. A tap during a flight: the flight goes faster, then the next one starts.
   The same number again flies back up. Reduced motion: the still fades in. Films load near the section or on the tap. */
(function () {
  "use strict";
  var S = document.currentScript, base = (S && S.getAttribute("data-base")) || "/assets/boat3d/", V = (S && S.getAttribute("data-v")) || "1";
  var NAMES = ["engine", "platform", "table", "helm", "pads"];
  var L = { en: ["Tap a number", "The camera flies down to it.", "Next", "Back to the whole boat"], fr: ["Touchez un numéro", "La caméra descend jusqu'à lui.", "Suivant", "Revoir tout le bateau"],
    de: ["Tippen Sie auf eine Zahl", "Die Kamera fliegt dorthin.", "Weiter", "Zurück zum ganzen Boot"], pt: ["Toque num número", "A câmara desce até lá.", "Seguinte", "Voltar ao barco inteiro"],
    es: ["Toca un número", "La cámara baja hasta allí.", "Siguiente", "Volver al barco entero"], it: ["Tocca un numero", "La camera scende fin lì.", "Avanti", "Torna alla barca intera"] };
  var T = L[(document.documentElement.lang || "en").slice(0, 2)] || L.en;
  var calm = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var thin = navigator.connection && navigator.connection.saveData;
  function all(q, el) { return Array.prototype.slice.call(el.querySelectorAll(q)); }
  function boat(b) {
    var fig = b.querySelector(".t-bfig"), shot = b.querySelector(".t-bshot"), items = all(".t-hs", b), notes = all(".t-bnote", b), now = -1, at = -1, busy = false, files = {};
    if (!fig || !shot || items.length !== NAMES.length || fig.dataset.b3) return;
    fig.dataset.b3 = "1";
    var stage = document.createElement("div"); stage.className = "b3"; stage.setAttribute("aria-hidden", "true");
    var vids = [0, 1].map(function () { var v = document.createElement("video"); v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.preload = "auto"; v.disablePictureInPicture = true; v.disableRemotePlayback = true; stage.appendChild(v); return v; });
    var live = null, cur = null, still = document.createElement("img"); still.alt = ""; still.decoding = "async"; stage.appendChild(still); shot.insertBefore(stage, shot.firstChild.nextSibling || null);
    var back = document.createElement("button"); back.type = "button"; back.className = "b3-back"; back.setAttribute("aria-label", T[3]); back.title = T[3];
    back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'; shot.appendChild(back); back.addEventListener("click", function () { if (now >= 0) { var k = now; pick(k); items[k].focus({ preventScroll: true }); } });
    items.forEach(function (x, i) { x.style.setProperty("--x", x.style.left); x.style.setProperty("--y", x.style.top); shot.appendChild(x); });
    function dock() {                                             // where each number goes when the row forms at the bottom: moved by transform only
      var w = shot.clientWidth, h = shot.clientHeight, g = Math.min(w * .17, 60);
      items.forEach(function (x, i) { x.style.setProperty("--dx", (w / 2 + (i - 2) * g - parseFloat(x.style.left) / 100 * w).toFixed(1) + "px"); x.style.setProperty("--dy", (h - 42 - parseFloat(x.style.top) / 100 * h).toFixed(1) + "px"); });
    }
    dock(); if (window.ResizeObserver) new ResizeObserver(dock).observe(shot); else addEventListener("resize", dock);

    var say = document.createElement("div"); say.className = "t-bsay";
    say.innerHTML = '<div aria-live="polite"><div class="w"><p><b></b></p><p class="d"></p></div></div><button type="button" class="t-bnx"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>';
    fig.appendChild(say); say.lastChild.setAttribute("aria-label", T[2]);
    function words(i) {
      var w = say.querySelector(".w"), t = w.querySelector("b"), n = notes[i];
      t.textContent = n ? n.querySelector("h3").textContent : T[0]; w.querySelector(".d").textContent = n ? n.querySelector("p").textContent : T[1];
      if (n) { var k = document.createElement("i"); k.textContent = i + 1; t.insertBefore(k, t.firstChild); }
      w.style.animation = "none"; void w.offsetWidth; w.style.animation = "";
    }
    function mark(i) {
      items.forEach(function (x, k) { x.classList.toggle("on", k === i); x.setAttribute("aria-pressed", String(k === i)); });
      notes.forEach(function (x, k) { x.classList.toggle("on", k === i); });
    }
    function name(i) { return i < 0 ? "top" : NAMES[i]; }
    function film(a, b) {                                         // one download per film, kept in memory
      var k = name(a) + "-" + name(b);
      return files[k] || (files[k] = fetch(base + k + ".mp4?v=" + V).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (x) { return URL.createObjectURL(x); })
        .catch(function (e) { delete files[k]; throw e; }));
    }
    function quiet(p) { return p.catch(function () {}); }
    function picture(i) { var m = new Image(); m.src = base + NAMES[i] + ".webp?v=" + V; return m.decode ? quiet(m.decode()).then(function () { return m.src; }) : Promise.resolve(m.src); }
    function open(v, u) {                                         // iPhones load a film only once it plays: never wait here, play and see
      if (v.dataset.u !== u) { v.dataset.u = u; v.src = u; v.load(); } else if (v.currentTime) v.currentTime = 0;
    }
    function fly(a, b) {                                          // from place a to place b; resolves when the camera has stopped
      var v = vids[live === vids[0] ? 1 : 0], pic = b >= 0 ? picture(b) : null;
      return film(a, b).then(function (u) {
        open(v, u); return new Promise(function (done, no) {
          var shown = false, t = setTimeout(function () { end(false); }, 6000);
          function show() {                                      // over a place: at once (same picture), only the sharp still melts away. Over the drone photo: a soft start
            if (shown) return; shown = true; var old = live; live = v; if (old) old.style.zIndex = 1;
            v.style.zIndex = 2; v.style.transition = a < 0 ? "" : "none"; v.classList.add("on"); still.classList.remove("on");
            if (old) setTimeout(function () { if (live !== old) { old.style.transition = "none"; old.classList.remove("on"); } }, 400);
          }
          function end(ok) { clearTimeout(t); v.onended = v.onerror = null; ok ? done() : no(); }
          v.onended = function () { end(true); }; v.onerror = function () { v.dataset.u = ""; end(false); }; cur = v; v.playbackRate = now === b ? 1 : 1.8;
          if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(show); v.ontimeupdate = function () { if (v.currentTime > .02) { v.ontimeupdate = null; show(); } };
          var p = v.play(); if (p && p.catch) p.catch(function () { end(false); });
        });
      }).catch(function () {}).then(function () { return pic; }).then(function (u) {
        if (b < 0) { still.classList.remove("on"); vids.forEach(function (x) { x.style.transition = ""; x.classList.remove("on"); }); live = null; return; }
        still.src = u; return quiet(still.decode ? still.decode() : Promise.resolve()).then(function () { still.classList.add("on"); });
      });
    }
    function next() {                                             // one flight at a time, always toward the last number asked
      if (busy) return; if (at === now) { settle(); return; }
      busy = true; var a = at, b = now;
      if (calm.matches) { (b < 0 ? Promise.resolve() : picture(b)).then(function (u) { if (b < 0) still.classList.remove("on"); else { still.src = u; still.classList.add("on"); } at = b; busy = false; next(); }); return; }
      fly(a, b).then(function () { at = b; busy = false; next(); });
    }
    function settle() {                                           // arrived: get the likely next films, the first one already open
      items.forEach(function (x) { x.classList.remove("busy"); }); if (now < 0) { fig.classList.remove("in"); return; } if (calm.matches || thin) return;
      var a = at, n = NAMES.length, list = [(a + 1) % n, (a + n - 1) % n, -1, (a + 2) % n, (a + 3) % n], p = Promise.resolve();
      list.forEach(function (b, k) { p = p.then(function () { if (at !== a || busy) return; return quiet(film(a, b).then(function (u) { if (k === 0 && at === a && !busy) open(vids[live === vids[0] ? 1 : 0], u); })); }); });
    }
    function pick(i) {
      if (i === now) i = -1; now = i; mark(i); words(i); if (i >= 0) fig.classList.add("in");
      items.forEach(function (x, k) { x.classList.toggle("busy", k === i); }); if (busy && cur) cur.playbackRate = 1.8; next();
    }
    items.forEach(function (x, i) { x.addEventListener("click", function () { pick(i); }); });
    say.lastChild.addEventListener("click", function () { pick((now + 1) % items.length); });
    notes.forEach(function (x, i) {
      x.tabIndex = 0; x.setAttribute("role", "button");
      x.addEventListener("click", function () { pick(i); });
      x.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(i); } });
      x.addEventListener("mouseenter", function () { if (now < 0) mark(i); if (!calm.matches && at !== i) quiet(film(at, i)); });
      x.addEventListener("mouseleave", function () { if (now < 0) mark(-1); });
    });
    b.addEventListener("keydown", function (e) { if (e.key === "Escape" && now >= 0) pick(now); });
    if (window.IntersectionObserver && !thin && !calm.matches) {
      var io = new IntersectionObserver(function (e) {
        if (!e[0].isIntersecting) return; io.disconnect();
        var p = Promise.resolve();
        NAMES.forEach(function (n, i) { p = p.then(function () { return at < 0 ? quiet(film(-1, i)) : 0; }); });
      }, { rootMargin: "600px 0px" }); io.observe(fig);
    }
    mark(-1); words(-1);
  }
  function start() { all(".t-boat", document).forEach(boat); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
