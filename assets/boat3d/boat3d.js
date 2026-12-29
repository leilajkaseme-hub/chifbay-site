/* The boat in 3D. Replaces the ".t-boat" block of tide.js. No library.
   At rest: our drone photo. A number = a short film flies the camera down to that place, then a sharp still.
   The same number again flies back. Reduced motion: the still fades in. Films load near the section or on the tap. */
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
    var fig = b.querySelector(".t-bfig"), shot = b.querySelector(".t-bshot"), items = all(".t-hs", b), notes = all(".t-bnote", b), now = -1, run = 0, files = {};
    if (!fig || !shot || items.length !== NAMES.length || fig.dataset.b3) return;
    fig.dataset.b3 = "1";
    var stage = document.createElement("div"); stage.className = "b3"; stage.setAttribute("aria-hidden", "true");
    var vid = document.createElement("video"), still = document.createElement("img");
    vid.muted = true; vid.playsInline = true; vid.setAttribute("playsinline", ""); vid.preload = "auto"; vid.disablePictureInPicture = true; still.alt = ""; still.decoding = "async";
    stage.appendChild(vid); stage.appendChild(still); shot.insertBefore(stage, shot.firstChild.nextSibling || null);
    var back = document.createElement("button"); back.type = "button"; back.className = "b3-back"; back.setAttribute("aria-label", T[3]); back.title = T[3];
    back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'; shot.appendChild(back); back.addEventListener("click", function () { if (now >= 0) { var k = now; pick(k); items[k].focus({ preventScroll: true }); } });
    items.forEach(function (x, i) { x.style.setProperty("--x", x.style.left); x.style.setProperty("--y", x.style.top); x.style.setProperty("--i", i - 2); shot.appendChild(x); });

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
    function url(n, d) { return base + n + (d ? "-" + d + ".mp4" : ".webp") + "?v=" + V; }
    function film(i, d) {                                         // one download per film, kept in memory
      var k = NAMES[i] + d;
      return files[k] || (files[k] = fetch(url(NAMES[i], d)).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (x) { return URL.createObjectURL(x); })
        .catch(function (e) { delete files[k]; throw e; }));
    }
    function picture(i) { var m = new Image(); m.src = url(NAMES[i]); return m.decode ? m.decode().catch(function () {}).then(function () { return m.src; }) : Promise.resolve(m.src); }
    function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function play(src, id, late) {                                // resolves when the film has ended, false if it cannot play
      return new Promise(function (done) {
        var over = false, t = 0; function end(ok) { if (over) return; over = true; clearTimeout(t); vid.onended = vid.onerror = vid.onplaying = null; done(ok); }
        t = setTimeout(function () { end(false); }, late); vid.onerror = function () { end(false); }; vid.onended = function () { end(true); };
        vid.onplaying = function () { if (id !== run) return end(false); stage.className = "b3 film"; };
        vid.src = src; vid.currentTime = 0; var p = vid.play(); if (p && p.catch) p.catch(function () { end(false); });
      });
    }
    function out(i, id) {                                         // from close back to the drone photo
      if (i < 0) return Promise.resolve();
      if (calm.matches) { stage.className = "b3"; return wait(200); }
      return film(i, "out").then(function (u) { if (id !== run) return; return play(u, id, 4000).then(function () { if (id === run) { stage.className = "b3"; } return wait(180); }); }, function () { stage.className = "b3"; return wait(200); });
    }
    function into(i, id) {
      var pic = picture(i);
      if (calm.matches) return pic.then(function (u) { if (id !== run) return; still.src = u; stage.className = "b3 still"; });
      return film(i, "in").then(function (u) { if (id !== run) return; return play(u, id, 5000); }, function () {}).then(function () { return pic; })
        .then(function (u) { if (id !== run) return; still.src = u; stage.classList.add("still"); film(i, "out").catch(function () {}); });
    }
    function pick(i) {
      var from = now, id = ++run; if (i === now) i = -1;
      now = i; mark(i); words(i); if (i >= 0) fig.classList.add("in"); items.forEach(function (x, k) { x.classList.toggle("busy", k === i); });
      if (stage.classList.contains("still")) { stage.classList.add("film"); }
      var go = i >= 0 ? film(i, "in").catch(function () {}) : 0;  // starts to load while the camera goes back up
      out(from, id).then(function () { if (id === run && i >= 0) { still.removeAttribute("src"); return into(i, id); } }).then(function () { if (id !== run) return; if (i < 0) fig.classList.remove("in"); items.forEach(function (x) { x.classList.remove("busy"); }); });
      return go;
    }
    items.forEach(function (x, i) { x.addEventListener("click", function () { pick(i); }); });
    say.lastChild.addEventListener("click", function () { pick((now + 1) % items.length); });
    notes.forEach(function (x, i) {
      x.tabIndex = 0; x.setAttribute("role", "button");
      x.addEventListener("click", function () { pick(i); });
      x.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(i); } });
      x.addEventListener("mouseenter", function () { if (now < 0) mark(i); if (!calm.matches) film(i, "in").catch(function () {}); });
      x.addEventListener("mouseleave", function () { if (now < 0) mark(-1); });
    });
    b.addEventListener("keydown", function (e) { if (e.key === "Escape" && now >= 0) pick(now); });
    if (window.IntersectionObserver && !thin && !calm.matches) {
      var io = new IntersectionObserver(function (e) {
        if (!e[0].isIntersecting) return; io.disconnect();
        var few = matchMedia("(max-width:900px)").matches ? 2 : NAMES.length, p = Promise.resolve();
        NAMES.slice(0, few).forEach(function (n, i) { p = p.then(function () { return film(i, "in").catch(function () {}); }); });
      }, { rootMargin: "100px" }); io.observe(fig);
    }
    mark(-1); words(-1);
  }
  function start() { all(".t-boat", document).forEach(boat); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
