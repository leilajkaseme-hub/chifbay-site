/* Chifbay home page: our own map of the Funchal seafront (29 Dec 2026, Theo: « clean af, very aesthetic »).
   Drawn by map-funchal/build.py from OpenStreetMap, in the blue and cream of our Instagram. One file of ours, no outside tiles.
   Leaflet only moves it: drag, + and -, pinch. The wheel keeps scrolling the page. */
(function () {
  var box = document.getElementById("mapBox"), stub = document.getElementById("mapStub"), btn = document.getElementById("mapLoad");
  if (!box) return;
  var T = {
    en: ["Marina do Funchal", "Pontoon C", "Open in Google Maps", "Old Town", "Cathedral", "to Cabo Girão", "Atlantic Ocean"],
    fr: ["Marina do Funchal", "Ponton C", "Ouvrir dans Google Maps", "Vieille ville", "Cathédrale", "vers Cabo Girão", "Océan Atlantique"],
    de: ["Marina do Funchal", "Steg C", "In Google Maps öffnen", "Altstadt", "Kathedrale", "zum Cabo Girão", "Atlantik"],
    pt: ["Marina do Funchal", "Pontão C", "Abrir no Google Maps", "Zona Velha", "Sé", "para o Cabo Girão", "Oceano Atlântico"],
    es: ["Marina do Funchal", "Pontón C", "Abrir en Google Maps", "Casco antiguo", "Catedral", "hacia Cabo Girão", "Océano Atlántico"],
    it: ["Marina do Funchal", "Pontile C", "Apri in Google Maps", "Città vecchia", "Cattedrale", "verso Cabo Girão", "Oceano Atlantico"]
  }, t = T[(document.documentElement.lang || "en").slice(0, 2)] || T.en;
  var GM = "https://www.google.com/maps/search/?api=1&query=Marina+do+Funchal%2C+Funchal%2C+Madeira";
  var SW = [32.6385, -16.929], NE = [32.657, -16.893], PIN = [32.6463, -16.911], loaded = false;
  function leaflet(cb) {
    if (window.L) return cb();
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/vendor/leaflet/leaflet.css"; document.head.appendChild(l);
    var s = document.createElement("script"); s.src = "/vendor/leaflet/leaflet.js"; s.onload = cb; document.head.appendChild(s);
  }
  function init() {
    if (loaded) return; loaded = true;
    fetch("/assets/map/funchal.svg").then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (svg) { leaflet(function () { draw(svg); }); }).catch(function () { loaded = false; });
  }
  function draw(txt) {
    if (stub) stub.remove();
    var c = document.createElement("div"); c.className = "fm-map"; box.appendChild(c); box.classList.add("fm-on");
    var map = L.map(c, { zoomControl: false, scrollWheelZoom: false, zoomSnap: .25, zoomDelta: .75, maxZoom: 18.5, attributionControl: true, maxBoundsViscosity: 1 });
    map.attributionControl.setPrefix(false).addAttribution('&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>');
    L.control.zoom({ position: "topright" }).addTo(map);
    var svg = new DOMParser().parseFromString(txt, "image/svg+xml").documentElement, B = L.latLngBounds(SW, NE);
    L.svgOverlay(document.importNode(svg, true), B, { interactive: false }).addTo(map);
    function fit() {
      map.invalidateSize(); var small = box.clientWidth < 560;
      map.setMinZoom(0); var min = map.getBoundsZoom(L.latLngBounds([32.6415, -16.928], [32.6562, -16.894]), true); map.setMaxBounds(L.latLngBounds([32.632, -16.929], [32.657, -16.893])); map.setMinZoom(min);
      map.setView(small ? [32.6448, -16.9098] : [32.6449, -16.9105], Math.max(min, small ? 15.25 : 15.75), { animate: false });
    }
    fit(); var w = box.clientWidth; addEventListener("resize", function () { if (Math.abs(box.clientWidth - w) > 40) { w = box.clientWidth; fit(); } });
    function word(at, cls, s) { L.marker(at, { interactive: false, keyboard: false, icon: L.divIcon({ className: "fm-w " + cls, html: "<span>" + s + "</span>", iconSize: [0, 0] }) }).addTo(map); }
    word([32.6484, -16.9025], "", t[3]); word([32.6483, -16.9068], "", t[4]); word(box.clientWidth < 560 ? [32.6399, -16.9088] : [32.6432, -16.9046], "sea", t[6]); word([32.6406, -16.9128], "way", t[5]);
    var m = L.marker(PIN, { title: t[0] + ", " + t[1], icon: L.divIcon({ className: "fm-pin", html: '<span class="fm-tag"><b>' + t[0] + "</b><i>" + t[1] + '</i></span><span class="fm-dot"></span>', iconSize: [0, 0] }) }).addTo(map);
    m.on("click", function () { window.open(GM, "_blank", "noopener"); });
  }
  if (btn) btn.addEventListener("click", init);
  if ("IntersectionObserver" in window) { var io = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { io.disconnect(); init(); } }, { rootMargin: "500px" }); io.observe(box); } else init();
})();
