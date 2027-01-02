/* Chifbay on-site booking.
 *
 * One engine, three pages. The page says which trips it sells:
 *
 *   <main id="bkbox" data-trip="sunset">    -> only the sunset options
 *   <main id="bkbox" data-trip="sunrise">   -> only the sunrise options
 *   <main id="bkbox" data-trip="day-trip">  -> only the day-trip options
 *   <main id="bkbox">                       -> everything
 *   <div id="bkbox" data-one data-trip="sunrise"> -> everything on one screen:
 *     the length, the day, then name, e-mail and phone. No steps, no next
 *     page (the owner, 1 Jan 2027: the sunrise booking must be simple).
 *
 * A link may also pre-select one option and drop the visitor straight on the
 * calendar:  /book-sunset.html?v=cabo-girao
 *
 * Everything here is public on purpose. The only Stripe key in this file is the
 * PUBLISHABLE key, which Stripe designs to be readable by anyone. The secret
 * key lives only in the Cloudflare Worker — never in this repo, which is public.
 *
 * The browser never sends a price. It sends a trip id and a variant id, and the
 * Worker decides what that costs.
 */
(function () {
  "use strict";

  var CFG = {
    // Worker address. While testing this is the workers.dev one; once the
    // custom domain is on, it becomes https://api.chifbay.com
    API: window.CHIFBAY_API || "https://chifbay-booking-api.chifandcopt.workers.dev",
    // Stripe publishable key. pk_test_... while testing, pk_live_... when live.
    PK: window.CHIFBAY_STRIPE_PK || "",
    // Filet seulement: la vraie fenetre vient du Worker (/v1/catalogue,
    // bookMaxDays, jusqu'au 31 dec 2030 depuis le 18 nov 2026).
    // A 60, tout jour au dela de J+60 etait dessine grise et non cliquable,
    // alors que l'API l'acceptait: le 28 septembre 2026, decembre et tout ce
    // qui suit etaient fermes sur le site sans qu'aucune date ne le soit
    // vraiment. Plus petit que le Worker = des ventes perdues en silence.
    DAYS_AHEAD: 180,
    WA: "https://wa.me/351937200320",
  };

  var C = window.CHIFBAY_CONTENT;
  var t = C ? C.t : function (k) { return k; };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var state = {
    payNow: 1,         // share paid online; the catalogue's depositShare (0.2) wins, the rest is paid on the day
    payTermsAsked: false,
    catalogue: null,
    only: null,        // trip id this page sells, or null for all of them
    trip: null,
    variant: null,
    date: null,
    time: null,
    availability: {},
    month: null,       // first day of the month being shown, as YYYY-MM-01
    prefill: null,     // validated app handoff, consumed after live availability
    checkout: null,    // the mounted Stripe embedded checkout
    sun: null,         // /v1/sunset answer, when the server has it
  };

  /* The trips whose hour follows the sun: one departure a day, and the drawing. */
  function bySun(trip) { return trip === "sunset" || trip === "sunrise"; }

  /* ------------------------------------------------- everything on one screen */
  var ONE = false;   // data-one on #bkbox

  /** A price the way the page's language writes it: 400 € in French, €400 in English. */
  function price(cents) {
    try {
      return new Intl.NumberFormat(locale(), { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100);
    } catch (e) { return eurOnly(cents); }
  }

  /** The lengths as big buttons: duration, price, how far. */
  function renderLengths() {
    var wrap = $("#bktrips");
    wrap.innerHTML = offers().map(function (o) {
      var c = C && C.variant(o.tripId, o.varId), end = c && C.stop(c.route[c.route.length - 1]);
      var on = o.tripId === state.trip && o.varId === state.variant;
      return '<button type="button" class="ob-len' + (on ? " on" : "") + '" aria-pressed="' + on + '" data-trip="' + esc(o.tripId) + '" data-v="' + esc(o.varId) + '">' +
        "<b>" + esc(dur(o.v.minutes)) + "</b><em>" + esc(price(o.v.amount)) + "</em><span>" + esc(end ? end.name : o.v.name) + "</span></button>";
    }).join("");
    $$(".ob-len", wrap).forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.dataset.v !== state.variant || b.dataset.trip !== state.trip) select(b.dataset.trip, b.dataset.v);
      });
    });
  }

  /** The number of guests: one tap. The hidden list keeps the value the form sends. */
  function renderGuests() {
    var sel = $("#bkguests"), box = $("#bkseats");
    box.innerHTML = $$("option", sel).map(function (o) {
      var on = o.value === sel.value;
      return '<button type="button" class="ob-seat' + (on ? " on" : "") + '" aria-pressed="' + on + '" aria-label="' + esc(o.textContent) + '" data-n="' + o.value + '">' + o.value + "</button>";
    }).join("");
    $$(".ob-seat", box).forEach(function (b) {
      b.addEventListener("click", function () { sel.value = b.dataset.n; renderGuests(); syncUrl(); });
    });
  }

  /** Who comes, and the price: shown once the day is chosen. */
  function renderWho() {
    var v = state.catalogue.trips[state.trip].variants[state.variant], ready = !!(state.date && state.time);
    $("#bkwho").hidden = !ready;
    if (!ready) return;
    var now = freeBooking() ? 0 : Math.round(v.amount * depositShare());
    $("#bkline").textContent = longDate(state.date) + ", " + state.time + " – " + endTime(state.time, v.minutes);
    $("#bknow").textContent = price(now);
    $("#bkdue").textContent = price(v.amount - now);
    var btn = $("#bkpay");
    if (!btn.disabled) btn.textContent = t(freeBooking() ? "ui.book" : "ui.pay");
  }

  /* ------------------------------------------------------------ small utils */

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function eurOnly(cents) {
    return "\u20ac" + (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
  }

  function fxOnly(cents) {
    var fx = window.CHIFBAY_FX;
    return (fx && fx.estimate(cents)) || "";
  }

  function money(cents) {
    var eur = "€" + (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
    // fx.js is what decides whether there is anything to add here — see its
    // header comment for why this is a clearly-marked ESTIMATE, never the
    // number Stripe actually charges.
    var fx = window.CHIFBAY_FX;
    var est = fx && fx.estimate(cents);
    return est ? eur + ' <span class="bkfxest">≈ ' + est + '</span>' : eur;
  }

  /* "3h", "2h30" — never "3 h" or "2 h 30". The space was the whole problem:
     it broke the number in two, so the eye read it as a stray letter rather
     than a duration. The compact form is also the one every OTA uses. */
  function dur(minutes) {
    var h = Math.floor(minutes / 60), m = minutes % 60;
    if (!h) return m + " " + t("ui.minsShort");
    return h + t("ui.hoursShort") + (m ? pad(m) : "");
  }

  /* The long form, for the one place with room to spell it out. */
  function durLong(minutes) {
    var h = Math.floor(minutes / 60), m = minutes % 60;
    var out = h ? t(h === 1 ? "ui.hourOne" : "ui.hourMany", { n: h }) : "";
    return m ? out + " " + m + " " + t("ui.minsShort") : out;
  }

  /* When you get back. This is what the guest is actually asking when they
     look for the duration — "am I back in time for dinner" — and no page on
     the site answered it. Departure times are local Funchal time. */
  function endTime(hhmm, minutes) {
    var p = hhmm.split(":").map(Number);
    var total = (p[0] * 60 + p[1] + minutes) % 1440;
    return pad(Math.floor(total / 60)) + ":" + pad(total % 60);
  }

  function endTimes(times, minutes) {
    return times.map(function (x) { return endTime(x, minutes); });
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  /* A photo from booking-content.js, as WebP with the JPEG as fallback.
     scripts/make-webp.py writes <name>.webp and, for the big photos straight
     under assets/, <name>-800.webp: the phone gets the small one. */
  /* The card photos wait for the header photo. On a slow phone they arrived
     with the calendar and shared the line with it, which pushed the largest
     paint back by a second. Until the header photo is in, the addresses sit
     in data-src / data-srcset and wakePhotos() puts them back. */
  var heroImg = document.querySelector(".bkhbg img");
  var heroIn = !heroImg || heroImg.complete;
  function wakePhotos() {
    heroIn = true;
    $$("[data-srcset]").forEach(function (el) { el.srcset = el.getAttribute("data-srcset"); el.removeAttribute("data-srcset"); });
    $$("img[data-src]").forEach(function (el) { el.src = el.getAttribute("data-src"); el.removeAttribute("data-src"); });
  }
  if (!heroIn) {
    heroImg.addEventListener("load", wakePhotos, { once: true });
    heroImg.addEventListener("error", wakePhotos, { once: true });
    setTimeout(wakePhotos, 5000);   // never hold the cards back for long
  }

  function photo(src, attrs) {
    var a = heroIn ? "" : "data-";
    var img = "<img " + a + 'src="' + esc(src) + '"' + attrs + ">";
    if (!/^assets\/[\w-]+\.jpe?g$/.test(src)) return img;
    var b = esc(src.replace(/\.jpe?g$/, ""));
    return '<picture><source type="image/webp" media="(max-width:760px)" ' + a + 'srcset="' + b + '-800.webp">' +
      '<source type="image/webp" ' + a + 'srcset="' + b + '.webp">' + img + "</picture>";
  }

  function ymd(d) {
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }

  function parseYmd(s) {
    var p = s.split("-").map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  }

  function addDays(s, n) {
    var d = parseYmd(s);
    d.setUTCDate(d.getUTCDate() + n);
    return ymd(d);
  }

  function locale() { return (C && C.lang) || document.documentElement.lang || "en"; }

  /* ?test=<token> lets the owner put a real card through the real live flow at
     a tenth of the price, to prove 3D Secure works. The Worker decides whether
     the token is real; the browser only carries it. */
  function testToken() {
    var m = /[?&]test=([A-Za-z0-9_-]{8,120})/.exec(location.search);
    return m ? m[1] : "";
  }

  function longDate(s) {
    var d = parseYmd(s);
    return d.toLocaleDateString(locale(), {
      weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
    });
  }

  function api(path, opts) {
    return fetch(CFG.API + path, opts).then(function (r) {
      return r.json().then(function (body) {
        if (!r.ok) throw new Error(body && body.error ? body.error : "Request failed");
        return body;
      });
    });
  }

  function say(msg, kind) {
    var box = $("#bkmsg");
    if (!box) return;
    box.textContent = msg || "";
    box.className = "bkmsg" + (msg ? " on " + (kind || "err") : "");
  }

  /* Scrolls so `el` lands just under the fixed nav, rather than merely
     "into view" — a smooth scroll that only guarantees the target is
     somewhere on screen still lets it end up half-hidden behind the bar,
     or (with scrollIntoView on an ancestor) jump to a completely different
     element than the one you actually wanted to see. */
  function scrollUnderNav(el) {
    if (!el) return;
    var nav = $("#nav");
    // measured live, not a hardcoded pixel count: the nav's height changes
    // between mobile and desktop, and the announcement bar above it is only
    // sometimes there — nav.getBoundingClientRect().bottom already reflects
    // both, on every page, without hand-tuning a number per layout.
    var navBottom = nav ? nav.getBoundingClientRect().bottom : 0;
    var y = el.getBoundingClientRect().top + window.pageYOffset - navBottom - 16;
    window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
  }

  function step(n) {
    if (ONE) { $("#bkbox").classList.toggle("paying", n === 4); return; }
    $$(".bkstep").forEach(function (el) {
      el.classList.toggle("on", Number(el.dataset.step) === n);
    });
    $$(".bkdot").forEach(function (el) {
      var s = Number(el.dataset.step);
      el.classList.toggle("done", s < n);
      el.classList.toggle("now", s === n);
    });
    // The dots sit right above whichever step is showing, so this is one
    // stable anchor for the whole funnel — #bkbox itself starts with the
    // route map, and scrolling to THAT on every "Continue" click is the bug
    // being fixed here: it always jumped back up past the map instead of to
    // the step you had just moved to.
    scrollUnderNav($(".bksteps"));
  }

  /* Every trip/variant pair this page is allowed to sell, in catalogue order. */
  function offers() {
    var out = [];
    if (!state.catalogue) return out;
    Object.keys(state.catalogue.trips).forEach(function (tripId) {
      if (state.only && tripId !== state.only) return;
      var trip = state.catalogue.trips[tripId];
      Object.keys(trip.variants).forEach(function (varId) {
        out.push({ tripId: tripId, varId: varId, trip: trip, v: trip.variants[varId] });
      });
    });
    return out;
  }

  /* ------------------------------------------------------------- the map */

  // Real sailing distance from Marina do Funchal, turned into an x position.
  // The scale is set by the FURTHEST stop this page can reach, so a sunset
  // page (which turns at Ribeira Brava, 14 km) fills the same width as the
  // day-trip page (Ponta do Sol, 17.5 km) instead of trailing off into
  // empty water.
  var MAP_X0 = 828, MAP_SPAN = 760;
  var MAP_Y = 140;                 // the sea lane the boat runs along

  /** The stops this page is allowed to draw at all, in coast order. */
  function pageStops() {
    return (C && C.stopsFor ? C.stopsFor(state.only) : C.stops.map(function (s) { return s.id; }));
  }
  function kmOf(id) { var s = C.stop(id); return s ? s.km : 0; }
  function maxKm(ids) {
    return ids.reduce(function (m, id) { return Math.max(m, kmOf(id)); }, 0) || 1;
  }

  // A stylised elevation profile of the real coast, in [km, farY, landY] —
  // smaller Y is TALLER. Straight segments read as jagged volcanic cliffs,
  // closer to Madeira's real coast than a smooth curve. Cabo Girão is the
  // one dramatic peak (the second-highest sea cliff on Earth); Ribeira Brava
  // is a river-mouth valley, the lowest point on the whole stretch. Every
  // page uses the full table — points past this page's own turning point
  // land at a negative x from mapX() and are simply clipped by the SVG.
  var TERRAIN = [
    [0, 44, 58], [3, 50, 64], [6, 48, 62], [7.5, 30, 42], [9, 8, 20],
    [10.5, 26, 38], [11.5, 36, 50], [12.75, 46, 60], [14, 70, 88],
    [15.5, 48, 62], [17.5, 42, 56], [19.5, 46, 60],
  ];

  /** West is drawn on the LEFT on purpose — Funchal sits east on this coast,
   *  so on any ordinary north-up map the route runs left, exactly like a real
   *  chart of the south coast would show it. col: 1 = far layer, 2 = land. */
  function terrainPath(mapX, baseY, col) {
    var d = "M900,0 H900 V" + baseY;
    TERRAIN.forEach(function (row) { d += " L" + mapX(row[0]).toFixed(1) + "," + row[col]; });
    var lastX = mapX(TERRAIN[TERRAIN.length - 1][0]);
    d += " L" + Math.min(0, lastX).toFixed(1) + "," + TERRAIN[TERRAIN.length - 1][col] + " Z";
    return d;
  }

  // The same gold line-icon set used on the tour pages' itinerary timeline
  // (peak.css, [data-ic]) — anchor/cliff/boat/sun are the identical paths, so
  // a visitor sees the same glyph for the same place in both spots. fisher
  // and cove are new, drawn in the same 24x24 / 1.4-stroke / round-cap style.
  var ICON_PATHS = {
    anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v13"/><path d="M8 11h8"/><path d="M5 15a7 7 0 0 0 14 0"/>',
    fisher: '<path d="M3 12c3.5-4 9-6 13-3.2-1 1.8-1 5.6 0 7.4-4 2.8-9.5.8-13-3.2Z"/>' +
      '<path d="M17 9.6 21 12l-4 2.4"/><circle class="eye" cx="7.4" cy="11.3" r=".9" stroke="none"/>',
    cliff: '<path d="M3 18 9 5l5 9 3-4 4 8Z"/>' +
      '<path d="M2 21c2 0 2-1.4 4-1.4S8 21 10 21s2-1.4 4-1.4S16 21 18 21s2-1.4 4-1.4"/>',
    cove: '<path d="M4 4v9a8 8 0 0 0 16 0V4"/><path d="M4 4h4M16 4h4"/>',
    boat: '<path d="M3 17h18l-2 4H5Z"/><path d="M12 14V4l6 6-6 4"/><path d="M12 14 6 11"/>',
    sun: '<circle cx="12" cy="12" r="4"/>' +
      '<path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
  };
  function iconMarkup(id) {
    var d = ICON_PATHS[id];
    if (!d) return "";
    var s = 14 / 24; // rendered size 14px, drawn in a 24x24 box
    return '<g class="bkmicon" transform="translate(' + (-7).toFixed(1) + "," + (-31).toFixed(1) +
      ") scale(" + s.toFixed(4) + ')">' + d + "</g>";
  }

  // Standalone version of the same glyph for the mobile list (bkrl) — the map
  // icons live inside the big coordinate-transformed <g>, this one is a plain
  // self-contained <svg> sized in normal flow next to the place name.
  function listIconMarkup(id) {
    var d = ICON_PATHS[id];
    if (!d) return "";
    return '<svg class="bkrlicon" viewBox="0 0 24 24" aria-hidden="true">' + d + "</svg>";
  }

  /**
   * routeIds — the stops this option visits, or null before anything is picked.
   * With null the page's whole reachable coast is drawn and nothing is marked
   * as the turn: "we turn here" would be a lie before a length is chosen.
   */
  function drawMap(routeIds) {
    var host = $("#bkmap");
    if (!host || !C) return;

    var universe = pageStops();
    var span = maxKm(universe);
    var mapX = function (km) { return MAP_X0 - (km / span) * MAP_SPAN; };

    var picked = !!(routeIds && routeIds.length);
    var ids = picked ? routeIds : universe;
    var turn = picked ? ids[ids.length - 1] : null;
    var turnKm = turn ? kmOf(turn) : span;

    // Labels alternate between two rows. Six place names on one row would
    // collide — Fajã dos Padres and Ribeira Brava are only 2.5 km apart.
    var marks = "";
    universe.forEach(function (id, i) {
      var s = C.stop(id);
      if (!s) return;
      var on = ids.indexOf(id) !== -1;
      var isTurn = id === turn;
      var low = i % 2 === 1;                       // second row
      var ny = low ? 62 : 28, cy = low ? 80 : 46;
      marks +=
        '<g class="bkms' + (on ? " on" : "") + (isTurn ? " turn" : "") +
          '" transform="translate(' + mapX(s.km).toFixed(1) + "," + MAP_Y + ')">' +
          (low ? '<line class="bkmtick" x1="0" y1="10" x2="0" y2="46"/>' : "") +
          (isTurn ? '<circle class="bkmring" r="12"/>' : "") +
          iconMarkup(s.icon) +
          '<circle class="bkmdot" r="5.5"/>' +
          '<text class="bkmn" y="' + ny + '">' + esc(s.name) + "</text>" +
          '<text class="bkmc" y="' + cy + '">' +
            esc(isTurn ? t("stop.turn") : t("stop." + id)) + "</text>" +
        "</g>";
    });

    var svg =
      '<svg class="bkmapsvg" viewBox="0 0 900 244" role="img" aria-label="' +
        esc(t("map.title")) + '" preserveAspectRatio="xMidYMid meet">' +
      "<defs>" +
        '<linearGradient id="bkmsea" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="#0a1b2c"/><stop offset="100%" stop-color="#050f18"/>' +
        "</linearGradient>" +
      "</defs>" +
      '<rect class="bkmseabg" x="0" y="86" width="900" height="158" fill="url(#bkmsea)"/>' +
      // The mountains behind, then the coastline itself — both traced through
      // TERRAIN via the SAME mapX() as the stop markers, so the one peak in
      // the skyline always lands exactly over the Cabo Girão dot, whatever
      // this page's own distance scale is.
      '<path class="bkmfar" d="' + terrainPath(mapX, 84, 1) + '"/>' +
      '<path class="bkmland" d="' + terrainPath(mapX, 96, 2) + '"/>' +
      // open water
      '<path class="bkmwave" d="M60,116 q46,-7 92,0 t92,0 t92,0 t92,0 t92,0 t92,0 t92,0 t92,0"/>' +
      // the run west, and how far this option goes
      '<path class="bkmtrack dim" d="M' + mapX(0) + "," + MAP_Y + " H" + mapX(span).toFixed(1) + '"/>' +
      '<path class="bkmtrack" d="M' + mapX(0) + "," + MAP_Y + " H" + mapX(turnKm).toFixed(1) + '"/>' +
      // Fixed near the top, clear of the sky above the terrain — MAP_Y-16 put
      // these right where the sun/anchor icons now sit, right over Ponta do
      // Sol and Funchal.
      '<text class="bkmedge" text-anchor="start" x="18" y="22">← ' +
        esc(t("map.west")) + "</text>" +
      '<text class="bkmedge" text-anchor="end" x="882" y="22">' +
        esc(t("map.home")) + "</text>" +
      marks +
      "</svg>";

    // Below 760px the SVG labels would render at about 6px. The same route is
    // repeated as a plain vertical list and CSS shows one or the other.
    var list = '<ol class="bkrl">';
    universe.forEach(function (id) {
      if (ids.indexOf(id) === -1) return;
      var s = C.stop(id);
      if (!s) return;
      var isTurn = id === turn;
      list += '<li' + (isTurn ? ' class="turn"' : "") + "><b>" + listIconMarkup(s.icon) +
        esc(s.name) + "</b><span>" +
        esc(isTurn ? t("stop.turn") : t("stop." + id)) + "</span></li>";
    });
    list += "</ol>";

    host.innerHTML = svg + list;

    // the caption quotes the distance, so it has to match the map above it
    var cap = $(".bkmapc");
    if (cap) cap.textContent = t("map.caption", { km: String(Math.round(span)) });
  }

  /* --------------------------------------------------------- step 1 choose */

  function routeStrip(tripId, varId) {
    var c = C && C.variant(tripId, varId);
    if (!c) return "";
    var turn = c.route[c.route.length - 1];
    var parts = c.route.map(function (id) {
      var s = C.stop(id);
      if (!s) return "";
      return '<span class="bkrtp' + (id === turn ? " turn" : "") + '">' + esc(s.name) + "</span>";
    });
    return '<div class="bkrt">' + parts.join('<span class="bkrta" aria-hidden="true">›</span>') + "</div>";
  }

  /* One card per TRIP, not one per variant.
   *
   * It used to be one card per variant: four cards, each about 790px tall on a
   * phone — 85% of the screen. You saw one at a time, the two Day Trip lengths
   * were a full screen apart, and the last Sunset option only appeared on the
   * fifth screen of a 6.4-screen page. Comparing "2h30 at 500" with "3h at
   * 600" meant scrolling back and forth between two cards that looked the
   * same, which is also why the page read as one long undifferentiated flow.
   *
   * Now the lengths are a switch at the top of one card. Both prices are
   * visible at once, choosing is a tap instead of a scroll, and the page holds
   * two clearly different products instead of four near-identical blocks.
   */
  // "departs 10:00 or 14:00 · back 12:30 or 16:30". The sunset trip has no
  // fixed hour: it says the rule, and today's time as an example.
  function departsText(o) {
    if (o.tripId === "sunset") {
      var dep = SUN.departure(SUN.today(), o.v.minutes);
      return esc(t("ui.sunsetRule")) + " · " + esc(t("ui.sunsetToday", { t: dep, b: endTime(dep, o.v.minutes) }));
    }
    if (o.tripId === "sunrise") {
      var go = SUN.riseDeparture(addDays(SUN.today(), 1));
      return esc(t("ui.sunriseRule")) + " · " + esc(t("ui.sunriseNext", { t: go, b: endTime(go, o.v.minutes) }));
    }
    return esc(t("ui.departs")) + " " + esc(o.trip.times.join(" " + t("ui.or") + " ")) + " · " +
      esc(t("ui.backBy")) + " " + esc(endTimes(o.trip.times, o.v.minutes).join(" " + t("ui.or") + " "));
  }

  function variantBody(o) {
    var hls = (C && C.highlights(o.tripId, o.varId)) || [];
    return (
      "<h3>" + esc(o.v.name) + "</h3>" +
      "<p>" + esc(t("blurb." + o.tripId + "/" + o.varId) || o.v.blurb) + "</p>" +
      routeStrip(o.tripId, o.varId) +
      (hls.length
        ? '<ul class="bkcl">' + hls.map(function (h) {
            return '<li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>' +
              esc(h) + "</li>";
          }).join("") + "</ul>"
        : "") +
      '<span class="bkcmeta">' + departsText(o) + " · " +
        esc(t("ui.upTo", { n: state.catalogue.maxGuests })) + "</span>"
    );
  }

  function renderTrips() {
    var wrap = $("#bktrips");
    if (!wrap) return;
    if (ONE) return renderLengths();
    wrap.innerHTML = "";

    // Group the flat offer list back into one entry per trip, order preserved.
    var groups = [];
    offers().forEach(function (o) {
      var g = null;
      for (var i = 0; i < groups.length; i++) if (groups[i].tripId === o.tripId) g = groups[i];
      if (!g) { g = { tripId: o.tripId, trip: o.trip, variants: [] }; groups.push(g); }
      g.variants.push(o);
    });

    groups.forEach(function (g) {
      var card = document.createElement("article");
      card.className = "bkcard";
      card.dataset.trip = g.tripId;

      // Each length can have its own photo; the switch swaps it too.
      var pics = g.variants.map(function (o, i) {
        var c = C && C.variant(o.tripId, o.varId);
        if (!c || !c.photo) return "";
        return photo(c.photo, ' class="bkcimg" data-i="' + i + '" alt="' + esc(c.alt || o.v.name) +
          '" loading="lazy" decoding="async" width="640" height="360"');
      }).join("");

      // The switch carries BOTH numbers a guest compares. That is the whole
      // point: no tap needed to see what the other length costs.
      var segs = g.variants.map(function (o, i) {
        return '<button type="button" class="bkseg" data-i="' + i +
          '" role="tab" aria-selected="false">' +
          "<b>" + esc(dur(o.v.minutes)) + "</b>" +
          '<em>' + esc(eurOnly(o.v.amount)) + "</em></button>";
      }).join("");

      card.innerHTML =
        (pics ? '<div class="bkcpic">' + pics + "</div>" : "") +
        '<div class="bkcbody">' +
          '<span class="bkck">' + esc(g.trip.name) + "</span>" +
          (g.variants.length > 1
            ? '<div class="bksegs" role="tablist" aria-label="' + esc(g.trip.name) + '">' + segs + "</div>"
            : "") +
          '<div class="bkfx"></div>' +
          '<div class="bkvar"></div>' +
          '<div class="bkcfoot">' +
            '<button type="button" class="bkbtn bksm">' + esc(t("ui.choose")) +
              '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>' +
          "</div>" +
        "</div>";

      // Longest first, deliberately. It is the better trip to sell, and opening
      // on the short one frames the long one as "the expensive one" instead of
      // "the full one". Both prices stay visible either way, so nothing is hidden.
      var chosen = 0;
      for (var vi = 1; vi < g.variants.length; vi++) {
        if (g.variants[vi].v.minutes > g.variants[chosen].v.minutes) chosen = vi;
      }
      function show(i) {
        chosen = i;
        $(".bkvar", card).innerHTML = variantBody(g.variants[i]);
        var est = fxOnly(g.variants[i].v.amount);
        $(".bkfx", card).innerHTML = est ? "\u2248 " + esc(est) : "";
        $$(".bkseg", card).forEach(function (b, k) {
          b.classList.toggle("on", k === i);
          b.setAttribute("aria-selected", String(k === i));
        });
        $$(".bkcimg", card).forEach(function (im, k) { im.classList.toggle("on", k === i); });
      }
      $$(".bkseg", card).forEach(function (b) {
        b.addEventListener("click", function () { show(+b.dataset.i); });
      });
      show(chosen);

      var choose = function () {
        var o = g.variants[chosen];
        select(o.tripId, o.varId);
      };
      $(".bksm", card).addEventListener("click", choose);
      $(".bkcpic", card) && $(".bkcpic", card).addEventListener("click", choose);
      wrap.appendChild(card);
    });
  }

  function select(tripId, varId) {
    if (!state.catalogue.trips[tripId] || !state.catalogue.trips[tripId].variants[varId]) return;
    // on one screen, changing the length keeps the day
    if (ONE && state.date) state.prefill = { trip: tripId, variant: varId, date: state.date, time: "" };
    state.trip = tripId;
    state.variant = varId;
    if (ONE) renderLengths();
    state.date = null;
    state.time = null;
    $$(".bkcard").forEach(function (c) {
      c.classList.toggle("sel", c.dataset.trip === tripId && c.dataset.variant === varId);
    });
    var c = C && C.variant(tripId, varId);
    drawMap(c ? c.route : null);
    renderPicked();
    loadAvailability();
    step(2);
    if (!freeBooking()) loadStripe().catch(function () {});   // warm it up; startPayment retries
  }

  /* The little reminder of what they picked, above the calendar. */
  function renderPicked() {
    var box = $("#bkpicked");
    if (!box) return;
    var trip = state.catalogue.trips[state.trip];
    var v = trip.variants[state.variant];
    var c = C && C.variant(state.trip, state.variant);
    box.innerHTML =
      // Not lazy: this box sits in a step that is hidden when the page loads, and
      // Safari then never loaded the photo (an empty square in the card).
      (c && c.photo ? photo(c.photo, ' alt="" decoding="async"') : "") +
      "<div><span class=\"bkck\">" + esc(trip.name) + "</span>" +
      "<strong>" + esc(v.name) + "</strong>" +
      "<span class=\"bkpm\">" + esc(dur(v.minutes)) + " · " + money(v.amount) + " · " +
        esc(t("ui.wholeBoat")) + "</span></div>" +
      '<button type="button" class="bkback" data-back="1">' + esc(t("ui.change")) + "</button>";
    $("[data-back]", box).addEventListener("click", function () { step(1); });
  }

  /* ------------------------------------------------------- step 2 date/time */

  var PIECE = 180;   // days per availability request (Worker MAX_SPAN_DAYS)

  function loadAvailability() {
    var today = new Date();
    var from = ymd(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())));
    // La fenetre vient du Worker (/v1/catalogue, bookMaxDays), la meme que
    // celle qu'il applique. CFG.DAYS_AHEAD ne sert plus que de filet si un
    // vieux catalogue en cache ne porte pas encore le champ.
    var ahead = (state.catalogue && state.catalogue.bookMaxDays) || CFG.DAYS_AHEAD;
    var to = addDays(from, ahead);
    // The Worker answers 180 days per request at most (its CPU limit), so
    // the window to 2030 is asked in pieces, all at once. The first piece
    // must answer, as before. A later piece that fails only leaves its days
    // closed: never a day shown free that nobody checked.
    var pieces = [];
    for (var f = from; f <= to; f = addDays(f, PIECE + 1)) {
      var end = addDays(f, PIECE);
      pieces.push([f, end < to ? end : to]);
    }
    if (!ONE || !state.month) state.month = from.slice(0, 8) + "01";
    // a calendar already on screen stays there while the other length is checked
    $("#bkcal").classList.add("wait");
    if (!ONE || !$(".bkgrid", $("#bkcal"))) $("#bkcal").innerHTML = '<p class="bkload">' + esc(t("ui.checking")) + "</p>";
    var requestedTrip = state.trip, requestedVariant = state.variant;
    if (bySun(state.trip) && !state.sun) {
      Promise.all(pieces.map(function (p) {
        return api("/v1/sunset?from=" + p[0] + "&to=" + p[1]).catch(function () { return null; });
      }))
        .then(function (list) {
          var sun = null;
          list.forEach(function (res) {
            if (!res) return;
            if (!sun) sun = res; else for (var d in res.days) sun.days[d] = res.days[d];
          });
          if (sun) { state.sun = sun; if (state.date) renderSky(state.date); }
        })
        .catch(function () {});   // not deployed yet, or down: SUN works it out
    }
    Promise.all(pieces.map(function (p, i) {
      var ask = api("/v1/availability?trip=" + encodeURIComponent(state.trip) +
        "&variant=" + encodeURIComponent(state.variant) +
        "&from=" + p[0] + "&to=" + p[1]);
      return i === 0 ? ask : ask.catch(function () { return null; });
    }))
      .then(function (list) {
        var res = list[0];
        for (var i = 1; i < list.length; i++) {
          if (list[i]) for (var d in list[i].days) res.days[d] = list[i].days[d];
        }
        // An older request must not replace a newly selected trip's dates.
        if (state.trip !== requestedTrip || state.variant !== requestedVariant) return;
        state.availability = applyClosures(res.days || {}, requestedTrip);
        var prefill = state.prefill;
        state.prefill = null;
        state.near = null;
        if (prefill && prefill.trip === state.trip && prefill.variant === state.variant) {
          var slots = state.availability[prefill.date] || [];
          if (slots.length) {
            state.date = prefill.date;
            state.month = prefill.date.slice(0, 8) + "01";
            state.time = slots.indexOf(prefill.time) !== -1 ? prefill.time : null;
          } else if (prefill.date) {
            // the day asked for is taken: offer the closest free ones instead
            // of silently showing another month
            state.near = nearestOpen(prefill.date, 3);
            state.month = prefill.date.slice(0, 8) + "01";
          }
        }
        renderCalendar();
      })
      .catch(function (e) {
        $("#bkcal").classList.remove("wait");
        $("#bkcal").innerHTML = '<p class="bkload">' + esc(t("ui.calFailed")).replace(
          esc(t("ui.whatsapp")),
          '<a href="' + CFG.WA + '">' + esc(t("ui.whatsapp")) + "</a>") + "</p>" +
          // a passing network hiccup should not end the booking: try again in place
          '<button type="button" class="btn btn-g bkretry">' + esc(t("ui.retry")) + "</button>";
        var again = $("#bkcal").querySelector(".bkretry");
        if (again) again.addEventListener("click", function () { say("", ""); loadAvailability(); });
        say(e.message, "err");
      });
  }

  /* Days we have closed ourselves, removed from whatever the API offered.
     The API is still the authority on everything else: a day it does not send
     never appears here, closure rule or not. Dates are YYYY-MM-DD, so plain
     string comparison orders them correctly. */
  function isClosed(date, tripId) {
    var rules = window.CHIFBAY_CLOSED || [];
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (!r || !r.from || !r.to) continue;
      if (date < r.from || date > r.to) continue;
      if (r.trips === "all") return true;
      if (r.trips && r.trips.indexOf && r.trips.indexOf(tripId) >= 0) return true;
    }
    return false;
  }

  function applyClosures(days, tripId) {
    var out = {};
    Object.keys(days).forEach(function (d) {
      if (!isClosed(d, tripId)) out[d] = days[d];
    });
    return out;
  }

  // the n open days closest to dateStr (either side), oldest first
  function nearestOpen(dateStr, n) {
    var t0 = parseYmd(dateStr).getTime();
    return Object.keys(state.availability).filter(function (k) { return (state.availability[k] || []).length; })
      .sort(function (a, b) { return Math.abs(parseYmd(a) - t0) - Math.abs(parseYmd(b) - t0); })
      .slice(0, n).sort();
  }
  function shortDate(k) {
    return parseYmd(k).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  }

  function renderCalendar() {
    var wrap = $("#bkcal");
    wrap.classList.remove("wait");
    var first = parseYmd(state.month);
    var y = first.getUTCFullYear(), m = first.getUTCMonth();
    var monthName = first.toLocaleDateString(locale(), { month: "long", year: "numeric", timeZone: "UTC" });

    // Monday-first grid.
    var lead = (first.getUTCDay() + 6) % 7;
    var daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

    var html = '<div class="bkcalhead">' +
      '<button type="button" class="bknav" data-dir="-1" aria-label="Previous month">‹</button>' +
      "<strong>" + esc(monthName) + "</strong>" +
      '<button type="button" class="bknav" data-dir="1" aria-label="Next month">›</button>' +
      "</div><div class=\"bkgrid\">";

    // Day names straight from the browser, so /fr/ gets French ones.
    for (var w = 0; w < 7; w++) {
      var probe = new Date(Date.UTC(2024, 0, 1 + w)); // 2024-01-01 was a Monday
      html += '<span class="bkdow">' +
        esc(probe.toLocaleDateString(locale(), { weekday: "short", timeZone: "UTC" })) + "</span>";
    }
    for (var i = 0; i < lead; i++) html += "<span></span>";
    for (var d = 1; d <= daysInMonth; d++) {
      var key = y + "-" + pad(m + 1) + "-" + pad(d);
      var open = state.availability[key];
      html += open
        ? '<button type="button" class="bkday' + (state.date === key ? " sel" : "") +
          '" data-date="' + key + '">' + d + "<i></i></button>"
        : '<span class="bkday off">' + d + "</span>";
    }
    html += "</div>";

    // Say why the grid is empty, and offer the way out. Loading and a
    // technical failure have their own messages (ui.checking, ui.calFailed).
    var open = Object.keys(state.availability).filter(function (k) { return (state.availability[k] || []).length; }).sort();
    var jump = function (k) { return '<button type="button" class="bkjump" data-date="' + k + '">' + esc(shortDate(k)) + "</button>"; };
    if (state.near && state.near.length) {
      html += '<p class="bknote" role="status">' + esc(t("ui.taken")) + " " + state.near.map(jump).join(" ") + "</p>";
    } else if (!open.length) {
      html += '<p class="bknote" role="status">' + esc(t("ui.noneFree")).replace(esc(t("ui.whatsapp")),
        '<a href="' + CFG.WA + '">' + esc(t("ui.whatsapp")) + "</a>") + "</p>";
    } else if (!open.some(function (k) { return k.slice(0, 7) === state.month.slice(0, 7); })) {
      var next = open.filter(function (k) { return k > state.month; })[0];
      html += '<p class="bknote" role="status">' + esc(t("ui.monthEmpty")) + " " +
        (next ? esc(t("ui.nextFree")) + " " + jump(next) : esc(t("ui.lastFree", { n: (state.catalogue && state.catalogue.bookMaxDays) || CFG.DAYS_AHEAD })) + " " + jump(open[open.length - 1])) + "</p>";
    }
    wrap.innerHTML = html;

    $$(".bkjump", wrap).forEach(function (b) {
      b.addEventListener("click", function () {
        state.date = b.dataset.date;
        state.time = null;
        state.near = null;
        state.month = b.dataset.date.slice(0, 8) + "01";
        renderCalendar();
      });
    });
    $$(".bknav", wrap).forEach(function (b) {
      b.addEventListener("click", function () {
        var f = parseYmd(state.month);
        f.setUTCMonth(f.getUTCMonth() + Number(b.dataset.dir));
        state.month = ymd(f).slice(0, 8) + "01";
        renderCalendar();
      });
    });
    $$(".bkday[data-date]", wrap).forEach(function (b) {
      b.addEventListener("click", function () {
        state.date = b.dataset.date;
        state.time = null;
        renderCalendar();
        renderTimes();
      });
      // with a mouse, each day shows its own sun before the click
      if (bySun(state.trip) && matchMedia("(hover: hover)").matches) {
        b.addEventListener("pointerenter", function () { renderSky(b.dataset.date); });
        b.addEventListener("pointerleave", function () { if (state.date) renderSky(state.date); });
      }
    });
    renderTimes();
  }

  /* The sunset trip, the owner's rule of 30 Dec 2026: back at the marina 30
     minutes after that day's sunset in Funchal, to the nearest quarter hour, so
     it leaves 2 h or 2 h 30 before that. The sunset is
     the NOAA solar calculator for lat 32.65 N, lon 16.9083 W, in
     Atlantic/Madeira time: the same code as scripts/lib/sunset.mjs (keep the
     copies in tide.js and booking.js in step with it). */
  var SUN = (function () {
    var LAT = 32.65, LON = -16.9083, R = Math.PI / 180;
    var fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Atlantic/Madeira", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    function utcMin(y, m, d, side) {
      var t = 720;
      for (var i = 0; i < 3; i++) {
        var jd = Date.UTC(y, m - 1, d) / 864e5 + 2440587.5 + t / 1440, T = (jd - 2451545) / 36525;
        var L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360, M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
        var e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
        var C = Math.sin(M * R) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * R) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * R) * 0.000289;
        var om = 125.04 - 1934.136 * T, lam = L0 + C - 0.00569 - 0.00478 * Math.sin(om * R);
        var eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(om * R);
        var dec = Math.asin(Math.sin(eps * R) * Math.sin(lam * R)) / R, yv = Math.pow(Math.tan(eps / 2 * R), 2);
        var eq = 4 / R * (yv * Math.sin(2 * L0 * R) - 2 * e * Math.sin(M * R) + 4 * e * yv * Math.sin(M * R) * Math.cos(2 * L0 * R) -
          0.5 * yv * yv * Math.sin(4 * L0 * R) - 1.25 * e * e * Math.sin(2 * M * R));
        var ha = Math.acos(Math.cos(90.833 * R) / (Math.cos(LAT * R) * Math.cos(dec * R)) - Math.tan(LAT * R) * Math.tan(dec * R)) / R;
        t = 720 - 4 * LON - eq + (side || 1) * 4 * ha;
      }
      return t;
    }
    // rounded to the nearest minute, like the booking server
    function sunset(date) {
      var p = date.split("-").map(Number);
      return fmt.format(new Date(Date.UTC(p[0], p[1] - 1, p[2]) + Math.round(utcMin(p[0], p[1], p[2])) * 6e4));
    }
    // the sunrise trip leaves 45 minutes before the sunrise, to the nearest quarter hour, both lengths
    function sunrise(date) {
      var p = date.split("-").map(Number);
      return fmt.format(new Date(Date.UTC(p[0], p[1] - 1, p[2]) + Math.round(utcMin(p[0], p[1], p[2], -1)) * 6e4));
    }
    function back(date) { var x = sunset(date).split(":").map(Number); return Math.round((x[0] * 60 + x[1] + 30) / 15) * 15; }
    function hm(q) { return String(Math.floor(q / 60)).padStart(2, "0") + ":" + String(q % 60).padStart(2, "0"); }
    return {
      sunset: sunset,
      sunrise: sunrise,
      riseDeparture: function (date) { var x = sunrise(date).split(":").map(Number); return hm(Math.round((x[0] * 60 + x[1] - 45) / 15) * 15); },
      back: function (date) { return hm(back(date)); },
      departure: function (date, minutes) { return hm(back(date) - (minutes || 120)); },
      today: function () {
        return new Intl.DateTimeFormat("en-CA", { timeZone: "Atlantic/Madeira", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      },
      // GET /v1/sunset?from=&to= on the booking server, when it exists:
      // { date: {sunset, departure} } in whatever wrapper it comes in
      pick: function (res, date) {
        if (!res) return null;
        var d = res.days || res.dates || res;
        if (Array.isArray(d)) { for (var i = 0; i < d.length; i++) if (d[i] && d[i].date === date) return d[i]; return null; }
        return d[date] || null;
      }
    };
  })();

  /* The evening of the chosen day, on one line: cast off, the sun, back at the
     marina. The sun travels from the departure down to the horizon, the boat
     goes with it. The sunrise trip is the same drawing the other way round: the
     sun comes up from behind the sea, the coast is on the other side. Drawn once, then only moved, so going from one day to the
     next slides instead of blinking. Same drawing language as the coast map. */
  var sky = { p: 0, raf: 0, from: null, to: null };
  var mins = function (hm) { var a = hm.split(":"); return +a[0] * 60 + +a[1]; };
  var hhmm = function (m) { m = Math.round(m); return pad(Math.floor(m / 60)) + ":" + pad(m % 60); };

  function renderSky(date) {
    var host = $("#bksky"), slots = date && state.availability && state.availability[date];
    var v = state.catalogue && state.variant && state.catalogue.trips[state.trip] && state.catalogue.trips[state.trip].variants[state.variant];
    var rise = state.trip === "sunrise", word = t(rise ? "ui.skyRise" : "ui.skySun");
    var on = bySun(state.trip) && v && slots && slots.length;
    $("#bkwhen").classList.toggle("sun", bySun(state.trip));
    host.hidden = !on;
    if (!on) { sky.to = null; return; }
    var srv = SUN.pick(state.sun, date), key = rise ? "sunrise" : "sunset";
    var sun = srv && /^\d\d:\d\d$/.test(srv[key]) ? srv[key] : SUN[key](date);
    var next = { dep: mins(slots[0]), sun: mins(sun), back: mins(slots[0]) + v.minutes };
    if (!host.firstChild) {
      host.innerHTML = '<p class="bkskyd"></p><p class="bkskyt"><span></span><b></b></p>' +
        '<svg viewBox="0 0 480 172" aria-hidden="true"><defs><linearGradient id="bkskyg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3a56b" stop-opacity="0"/><stop offset="1" stop-color="#f3a56b" stop-opacity=".62"/></linearGradient><clipPath id="bkskyc"><path d="M0 0h480v96H0z"/></clipPath></defs>' +
        '<path class="dusk" d="M0 0h480v96H0z" fill="url(#bkskyg)"/><path class="land" d="M0 96V62l26-9 30 6 34-27 30 12 26 28 44 9 58 8 40 7z"/><g clip-path="url(#bkskyc)"><circle class="disc" r="19"/></g>' +
        '<path class="water" d="M0 96h480v76H0z"/><path class="glow" d="M-20 103h40M-13 109h26M-7 115h14"/>' +
        '<path class="way" d="M40 134H440"/><path class="done"/><circle class="stop" cx="40" cy="134" r="5"/><circle class="stop end" cx="440" cy="134" r="5"/>' +
        '<path class="boat" d="M-14 -5h27l-5 8H-9zM-6 -5v-5h8l4 5"/><text x="40" y="160" text-anchor="start"></text><text x="440" y="160" text-anchor="end"></text></svg>';
    }
    sky.rise = rise;
    $(".land", host).setAttribute("transform", rise ? "translate(480 0) scale(-1 1)" : "");
    $(".bkskyd", host).textContent = longDate(date);
    $(".bkskyt span", host).textContent = word;
    var said = longDate(date) + ". " + word + " " + sun + ". " + t("ui.skyGo") + " " + hhmm(next.dep) + ". " + t("ui.skyBack") + " " + hhmm(next.back) + ".";
    host.setAttribute("aria-label", said);
    var text = $$("text", host);
    text[0].innerHTML = "<tspan>" + hhmm(next.dep) + "</tspan> " + esc(t("ui.skyGo"));
    text[1].innerHTML = esc(t("ui.skyBack")) + " <tspan>" + hhmm(next.back) + "</tspan>";
    // the first day plays the whole evening; the next ones only slide the sun and the hour
    var first = !sky.to, now = first ? null : skyAt(sky.p);
    sky.from = now || { x: 0, sun: next.sun };
    sky.to = { x: (next.sun - next.dep) / (next.back - next.dep), sun: next.sun };
    cancelAnimationFrame(sky.raf);
    var long = first ? 1900 : 520, t0 = 0;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) { sky.p = 1; return drawSky(host); }
    sky.p = 0; drawSky(host);
    if (sky.eye) { sky.eye.disconnect(); sky.eye = null; }
    // the first evening waits until it is on screen, so nobody misses it
    if (first && window.IntersectionObserver) {
      sky.eye = new IntersectionObserver(function (seen) {
        if (!seen.some(function (e) { return e.isIntersecting; })) return;
        sky.eye.disconnect(); sky.eye = null; sky.raf = requestAnimationFrame(run);
      }, { threshold: .4 });
      sky.eye.observe(host);
    } else sky.raf = requestAnimationFrame(run);
    function run(ms) {
      t0 = t0 || ms;
      var k = Math.min(1, (ms - t0) / long);
      sky.p = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      drawSky(host);
      if (k < 1) sky.raf = requestAnimationFrame(run);
    }
  }
  function skyAt(p) { return { x: sky.from.x + (sky.to.x - sky.from.x) * p, sun: sky.from.sun + (sky.to.sun - sky.from.sun) * p }; }
  function drawSky(host) {
    var s = skyAt(sky.p), x = 40 + 400 * s.x, low = Math.min(1, s.x / sky.to.x), y = sky.rise ? 120 - 34 * low : 22 + 74 * Math.pow(low, 1.6);
    $(".disc", host).setAttribute("cx", x); $(".disc", host).setAttribute("cy", y);
    $(".dusk", host).style.opacity = Math.pow(low, 2.2);
    $(".glow", host).setAttribute("transform", "translate(" + x + " 0)"); $(".glow", host).style.opacity = Math.pow(low, 3);
    $(".boat", host).setAttribute("transform", "translate(" + x + " 131)");
    $(".done", host).setAttribute("d", "M40 134H" + x);
    $(".bkskyt b", host).textContent = hhmm(s.sun);
  }

  /* The choice lives in the address bar too (replaceState: no extra history
     step), so Back from the payment step, a reload or a shared link brings
     the same trip, option, date, time and guests back. The page already
     reads ?v=&date=&time=&guests= on load. Prices are never taken from it. */
  function syncUrl() {
    if (!window.history || !history.replaceState || !state.variant) return;
    if (ONE && !state.date) return;   // the trip page keeps its clean address until a day is chosen
    try {
      var q = new URLSearchParams(location.search);
      q.set("trip", state.trip); q.set("v", state.variant); q.delete("variant");
      if (state.date) q.set("date", state.date); else q.delete("date");
      if (state.time) q.set("time", state.time); else q.delete("time");
      var g = $("#bkguests");
      if (g && g.value) q.set("guests", g.value);
      history.replaceState(history.state, "", location.pathname + "?" + q.toString() + location.hash);
    } catch (e) {}
  }

  /* Proof next to the decision: the real rating and count from the site's own
     review file (reviews.json, rebuilt from Google, GetYourGuide and
     Tripadvisor). Nothing shows if the file cannot be read. */
  function showProof() {
    var host = document.querySelector(".bkhc") || document.querySelector(".ob-head");
    if (!host || host.querySelector(".bkproof") || !window.fetch) return;
    // The page keeps a line free for it (.bkproof-slot), so the header does
    // not grow and push the page down when the reviews arrive (CLS).
    var slot = host.querySelector(".bkproof-slot");
    fetch("/reviews.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      var a = d && d.aggregate;
      if (!a || !a.count) return;
      var el = document.createElement("a");
      el.className = "bkproof";
      el.href = "/reviews";
      el.innerHTML = '<span aria-hidden="true">★★★★★</span> ' + esc(t("ui.proof", { r: Number(a.rating).toFixed(1), n: a.count }));
      if (slot) slot.appendChild(el); else host.appendChild(el);
    }).catch(function () {});
  }

  function goOn(ok) { if (ONE) renderWho(); else $("#bkto3").disabled = !ok; }

  function renderTimes() {
    var box = $("#bktimes");
    if (!state.date) {
      box.innerHTML = '<p class="bkhint">' + esc(t(ONE ? "ob.pick" : "ui.pickDay")) + "</p>";
      goOn(false);
      renderSky(null);
      syncUrl();
      return;
    }
    var times = state.availability[state.date] || [];
    renderSky(state.date);
    // one sun, one departure: nothing to choose, the drawing says it all
    if (bySun(state.trip) && times.length === 1) {
      state.time = times[0];
      box.innerHTML = '<p class="bkhint">' + esc(t(state.trip === "sunrise" ? "ui.riseNote" : "ui.skyNote")) + "</p>";
      goOn(true);
      syncUrl();
      return;
    }
    var html = '<p class="bkhint">' + esc(longDate(state.date)) + " — " +
      esc(t("ui.funchalTime")) + '.</p><div class="bktimerow">';
    times.forEach(function (tm) {
      html += '<button type="button" class="bktime' + (state.time === tm ? " sel" : "") +
        '" data-time="' + esc(tm) + '">' + esc(tm) + "</button>";
    });
    html += "</div>";
    box.innerHTML = html;
    $$(".bktime", box).forEach(function (b) {
      b.addEventListener("click", function () {
        state.time = b.dataset.time;
        renderTimes();
      });
    });
    goOn(!!state.time);
    syncUrl();
  }

  /* ---------------------------------------------------------- step 3 detail */

  function renderCountryCodes() {
    var sel = $("#bkcc");
    if (!sel || !C || !C.dialCodes) return;
    var list = C.dialCodes();
    // Flag + the FULL dial code, nothing else. A native <select> shows the
    // same text closed and open, so once the country name rode along the
    // code itself is what got clipped in a narrow box — "+351" turning
    // into "+35" or worse. Dropping the name removes the reason to ever
    // truncate. The name still exists as a hover title, for anyone who
    // wants to confirm which country they landed on.
    sel.innerHTML = list.map(function (c) {
      return '<option value="' + esc(c.dial) + '" data-iso="' + esc(c.iso2) +
        '" title="' + esc(c.name) + '">' + esc(c.flag) + " +" + esc(c.dial) + "</option>";
    }).join("");

    // Several countries share one calling code (+1 covers the US, Canada and
    // half the Caribbean), so <select>.value alone can land on the wrong one
    // of them — match the option by its iso2, not by the dial code alone.
    var guess = C.guessCountry ? C.guessCountry() : "PT";
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].dataset.iso === guess) { sel.selectedIndex = i; break; }
    }
  }

  /* "How did you find us?": one optional list under the last field, because many
     apps hide where a visitor comes from. Built here, so the four booking pages
     share it. The keys are the ones booking-origin.js knows. */
  var FOUND = ["google", "maps", "ai", "instagram", "social", "friend", "hotel", "marina", "other"];
  function renderFound() {
    var fields = $("#bkform .bkfields");
    if (!fields || $("#bkfound")) return;
    var box = document.createElement("div");
    box.className = "bkfield wide";
    box.innerHTML = '<label for="bkfound">' + esc(t("found.ask")) + '</label><select id="bkfound" name="found"><option value="">' +
      esc(t("found.pick")) + "</option>" + FOUND.map(function (k) {
        return '<option value="' + k + '">' + esc(t("found." + k)) + "</option>";
      }).join("") + "</select>";
    fields.appendChild(box);
  }

  /** "+351 912345678" — what actually gets sent as the phone number. */
  function fullPhone() {
    var cc = $("#bkcc"), num = $("#bkphone");
    var dial = cc ? cc.value : "";
    var local = (num ? num.value : "").trim();
    return dial ? "+" + dial + " " + local : local;
  }

  /* Every guest pays a deposit now (20% since 18 Nov 2026) and the rest on the
     day. The Worker decides and charges; this only tells the guest before they
     pay. The share comes with /v1/catalogue (depositShare). This older route is
     only asked when a cached catalogue does not carry it yet. */
  function depositShare() {
    var d = state.catalogue && Number(state.catalogue.depositShare);
    return d > 0 && d < 1 ? d : state.payNow;
  }
  function loadPayTerms() {
    if (state.payTermsAsked || depositShare() < 1) return;
    var at;
    try { at = window.cbAttr ? window.cbAttr() : null; } catch (e) { at = null; }
    var tag = at && typeof at.utm_source === "string" ? at.utm_source : "";
    if (!tag) return;
    state.payTermsAsked = true;
    api("/v1/pay-terms?partner=" + encodeURIComponent(tag)).then(function (r) {
      var share = r ? Number(r.payNow) : 1;
      state.payNow = share > 0 && share < 1 ? share : 1;
      if (state.payNow < 1 && state.catalogue && state.trip && state.variant && state.date && state.time) renderSummary();
    }).catch(function () {});
  }

  /* Since 21 Nov 2026 a guest books without paying anything online: the
     Worker publishes freeBooking in /v1/catalogue, the whole price is paid on
     the boat. Without it (an older Worker) the page falls back to the deposit. */
  function freeBooking() {
    return !!(state.catalogue && state.catalogue.freeBooking);
  }

  function renderSummary() {
    var free = freeBooking();
    if (!free) loadPayTerms();
    var payBtn = $("#bkpay");
    if (payBtn && !payBtn.disabled) payBtn.textContent = t(free ? "ui.book" : "ui.pay");
    var trip = state.catalogue.trips[state.trip];
    var v = trip.variants[state.variant];
    var eur = function (c) { return "€" + (c / 100).toFixed(c % 100 === 0 ? 0 : 2); };
    var share = depositShare();
    var now = Math.round(v.amount * share);
    $("#bksum").innerHTML =
      "<strong>" + esc(trip.name + " — " + v.name) + "</strong>" +
      "<span>" + esc(longDate(state.date)) + "</span>" +
      // The line that was missing everywhere: how long, and when you are back.
      "<span><b>" + esc(state.time + " – " + endTime(state.time, v.minutes)) + "</b> · " +
        esc(durLong(v.minutes)) + " (" + esc(t("ui.funchalTime")) + ")</span>" +
      "<span>" + esc(t("ui.upTo", { n: state.catalogue.maxGuests })) + "</span>" +
      '<span class="bksumprice">' + money(v.amount) + "</span>" +
      (free
        ? '<span class="bkpart"><b>' + esc(t("ui.payOnBoard", { total: eur(v.amount) })) + "</b></span>"
        : share < 1
        ? '<span class="bkpart"><b>' + esc(t("ui.payPart", {
            now: eur(now), later: eur(v.amount - now), pct: Math.round(share * 100),
          })) + "</b></span>"
        : "");
  }

  /* Stripe's script is about 260 KB. It used to load with the page and took
     bandwidth from the header photo on a slow phone (largest image at 13.5 s,
     4 Oct 2026). It now loads once a trip is chosen, so it is ready long
     before the payment step, and startPayment waits for it if it is not. */
  var stripeLoading = null;
  function loadStripe() {
    if (window.Stripe) return Promise.resolve();
    if (stripeLoading) return stripeLoading;
    stripeLoading = new Promise(function (res, rej) {
      var sc = document.createElement("script");
      sc.src = "https://js.stripe.com/v3/";
      sc.async = true;
      sc.onload = function () { window.Stripe ? res() : rej(new Error(t("ui.notReachable"))); };
      sc.onerror = function () { stripeLoading = null; sc.remove(); rej(new Error(t("ui.notReachable"))); };
      document.head.appendChild(sc);
    });
    return stripeLoading;
  }

  function startPayment(e) {
    e.preventDefault();
    say("");
    /* Second gate. The calendar never offers a closed day, but the date is held
       in state and a stale page - opened before a closure was published, or left
       open across a deploy - could still carry one into the payment. */
    if (isClosed(state.date, state.trip)) {
      say(t("ui.dayClosed"), "err");
      loadAvailability();
      return;
    }
    var btn = $("#bkpay");
    btn.disabled = true;
    var free = freeBooking();
    btn.textContent = t(free ? "ui.booking" : "ui.holding");

    api(free ? "/v1/book" : "/v1/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        trip: state.trip,
        variant: state.variant,
        date: state.date,
        time: state.time,
        guests: Number($("#bkguests").value),
        name: $("#bkname").value,
        email: $("#bkemail").value,
        phone: fullPhone(),
        // the language the page is shown in, so the booking and review emails
        // reach the guest in it (the server falls back to English)
        lang: locale(),
        // the guest's own answer to "How did you find us?", empty if they skipped it
        found: $("#bkfound") ? $("#bkfound").value : "",
        // Where this guest came from, so a booking can be tied to the partner
        // who sent it. Wrapped because attribution must never be able to stop
        // a payment: if track.js is blocked this is simply absent.
        attribution: (function () {
          try { return window.cbAttr ? window.cbAttr() : null; }
          catch (e) { return null; }
        })(),
        // Only ever set when the URL carries ?test=<token>. The Worker checks
        // it against a secret; an invalid or missing one simply charges the
        // normal price, so this is harmless to leave in.
        testToken: testToken(),
      }),
    })
      .then(function (res) {
        if (free) {
          // Booked, nothing to pay: straight to the confirmation page, which
          // reads the booking back and counts the conversion once.
          location.href = "/booking-done.html?booking=" + encodeURIComponent(res.id) +
            "&date=" + encodeURIComponent(res.booking.date);
          return new Promise(function () {});
        }
        if (!CFG.PK) throw new Error("Payments are not switched on yet.");
        // Same event the old Wix link used to fire, so the ads keep learning.
        if (window.cbTrack) {
          var v = state.catalogue.trips[state.trip].variants[state.variant];
          window.cbTrack("begin_checkout", "InitiateCheckout", {
            currency: "EUR",
            value: res.amount / 100,
            item_name: state.catalogue.trips[state.trip].name + " — " + v.name,
          });
        }
        step(4);
        return loadStripe().then(function () {
          return Stripe(CFG.PK).initEmbeddedCheckout({ clientSecret: res.clientSecret });
        });
      })
      .then(function (checkout) {
        state.checkout = checkout;
        checkout.mount("#bkstripe");
      })
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = t(free ? "ui.book" : "ui.pay");
        step(3);
        var gone = /taken/i.test(err.message);
        say(gone ? t("ob.gone") : err.message, "err");
        // If the slot went while they were typing, refresh the calendar. On one
        // screen it also offers the closest free days to the one that went.
        if (gone && ONE) { state.prefill = { trip: state.trip, variant: state.variant, date: state.date, time: "" }; state.date = state.time = null; }
        if (gone) loadAvailability();
      });
  }

  /* -------------------------------------------------------------- start up */

  function fillWords() {
    // Text that lives in the markup, so the page reads correctly before the
    // catalogue arrives and in whichever language was asked for.
    $$("[data-t]").forEach(function (el) {
      var s = t(el.dataset.t);
      if (s) el.textContent = s;
    });
  }

  /* Every place a price is currently drawn — safe to call any time, each
     guarded by whether that section has anything to redraw. Used both when
     the visitor switches currency and once fx.js's rates actually arrive
     (money() renders EUR-only until then, then this upgrades it in place). */
  function refreshPrices() {
    if (state.catalogue) renderTrips();
    if (ONE) { if (state.variant) renderWho(); return; }
    if (state.trip && state.variant) renderPicked();
    if (state.trip && state.variant && state.date && state.time) renderSummary();
  }

  function renderCurrencyPicker() {
    var sel = $("#bkcur");
    var fx = window.CHIFBAY_FX;
    if (!sel || !fx) return;
    var codes = fx.list();
    sel.innerHTML = codes.map(function (c) {
      return '<option value="' + esc(c) + '">' + esc(c) +
        (c === "EUR" ? "" : " (" + esc(fx.symbol(c)) + ")") + "</option>";
    }).join("");
    sel.value = fx.get().code;
    sel.addEventListener("change", function () {
      fx.set(sel.value);
      refreshPrices();
    });
  }

  function init() {
    var root = $("#bkbox");
    if (!root) return;

    state.only = root.dataset.trip || null;
    ONE = root.hasAttribute("data-one");
    fillWords();

    // Make a discounted run impossible to mistake for the real thing.
    if (testToken()) {
      var warn = document.createElement("p");
      warn.className = "bktest";
      warn.textContent =
        "TEST MODE — this link charges 90% less than the price shown. " +
        "A real card, a real charge, a real booking. Refund it afterwards.";
      root.insertBefore(warn, root.firstChild);
    }

    // The map needs no network, so draw it straight away — the page is never
    // empty while the calendar loads.
    drawMap(null);

    api("/v1/catalogue")
      .then(function (cat) {
        state.catalogue = cat;

        // A page that asks for a trip the Worker does not know would render
        // nothing at all. Showing everything is the safer wrong answer.
        if (state.only && !cat.trips[state.only]) state.only = null;

        renderTrips();

        var g = $("#bkguests");
        if (g) g.addEventListener("change", syncUrl);
        for (var i = 1; i <= cat.maxGuests; i++) {
          var o = document.createElement("option");
          o.value = String(i);
          o.textContent = t(i === 1 ? "ui.guest1" : "ui.guestN", { n: i });
          g.appendChild(o);
        }
        g.value = String(Math.min(2, cat.maxGuests));

        renderCountryCodes();
        renderFound();

        // The picker can render with just EUR immediately; refreshPrices()
        // upgrades every price on screen in place once the real rates land,
        // whether that is instant (cached) or a moment behind (first fetch).
        renderCurrencyPicker();
        if (window.CHIFBAY_FX) {
          window.CHIFBAY_FX.ready.then(function () {
            renderCurrencyPicker();
            refreshPrices();
          });
        }

        $("#bkloading").hidden = true;
        $("#bkflow").hidden = false;

        // Native app handoff and existing ?v= links share the live catalogue.
        // URL values never override prices, capacity or available departures.
        showProof();
        var params = new URLSearchParams(location.search);
        var tripHint = params.get("trip");
        var variantHint = params.get("variant") || params.get("v");
        var hit = offers().filter(function (offer) {
          return offer.varId === variantHint && (!tripHint || offer.tripId === tripHint);
        })[0];
        if (hit) {
          var dateHint = params.get("date") || "";
          var timeHint = params.get("time") || "";
          var guestHint = Number(params.get("guests"));
          if (Number.isInteger(guestHint) && guestHint >= 1 && guestHint <= cat.maxGuests) {
            g.value = String(guestHint);
          }
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateHint)) {
            state.prefill = { trip: hit.tripId, variant: hit.varId, date: dateHint, time: timeHint };
          }
          select(hit.tripId, hit.varId);
        } else if (ONE) {
          // the long one first, like on the cards: both prices are in view
          var best = offers().reduce(function (a, o) { return !a || o.v.minutes > a.v.minutes ? o : a; }, null);
          if (best) select(best.tripId, best.varId);
        }
        if (ONE) renderGuests();
      })
      .catch(function () {
        $("#bkloading").classList.add("bkfail");
        $("#bkloading").innerHTML =
          "<p>" + esc(t("ui.notReachable")).replace(
            esc(t("ui.whatsapp")),
            '<a href="' + CFG.WA + '">' + esc(t("ui.whatsapp")) + "</a>") + "</p>";
      });

    // the WhatsApp button must not sit on the form
    if (ONE && window.IntersectionObserver) {
      new IntersectionObserver(function (e) { document.documentElement.classList.toggle("ob-on", e[0].isIntersecting); }).observe(root);
    }
    if (!ONE) $("#bkto3").addEventListener("click", function () {
      renderSummary();
      step(3);
    });
    $$("[data-back]").forEach(function (b) {
      b.addEventListener("click", function () { step(Number(b.dataset.back)); });
    });
    $("#bkform").addEventListener("submit", startPayment);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
