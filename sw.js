// Service worker of the Android app only (tide.js registers it when the site runs inside the app).
// It keeps one page on the phone: offline.html, the meeting point and the skipper's number, shown when
// a page cannot load without internet. It never keeps a copy of the site itself.
var CACHE = "cb-offline-1", FILES = ["/offline.html", "/assets/logo-white.png"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: "reload" }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n !== CACHE; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.mode === "navigate") { e.respondWith(fetch(e.request).catch(function () { return caches.match("/offline.html"); })); return; }
  if (u.origin === location.origin && u.pathname === FILES[1]) e.respondWith(fetch(e.request).catch(function () { return caches.match(FILES[1]); }));
});
