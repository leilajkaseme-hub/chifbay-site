/*! Chifbay tracking — one file for chifbay.com and book.chifbay.com.
 *
 *  What it does:
 *   1. Loads GA4 and the Meta pixel (only if an ID is set below).
 *   2. Saves the ad click id (gclid / fbclid / utm) in a cookie on .chifbay.com
 *      and adds it to every link that goes to the Wix booking site.
 *   3. Fires the funnel events: booking click, WhatsApp click, email, phone.
 *   4. Asks for consent first (EU law), and tells Google what was allowed.
 *
 *  Why the cookie works: chifbay.com and book.chifbay.com share the same root
 *  domain, so a cookie written on ".chifbay.com" is readable on both. Two
 *  different domains would need a linker. This does not.
 *
 *  ---------------------------------------------------------------------------
 *  TO TURN IT ON: put your two IDs in CFG below. That is the only edit needed.
 *  An empty ID means that platform stays off and makes no network call.
 *  ---------------------------------------------------------------------------
 */
(function () {
  "use strict";

  var CFG = {
    GA4_ID: "G-RG8NSKRJ80",  // GA4 property "Chifbay", stream 15408899827
    META_PIXEL_ID: "",       // "1234567890123" — Meta (Facebook/Instagram) pixel
    GOOGLE_ADS_ID: "AW-18236394775",  // Google Ads 101-842-4407, tag GT-T9BH5NKD

    // The "Achat" conversion action. The booking finishes on the Wix site, so
    // this is fired there — see wix-custom-code.html, which reads it from here
    // so the id and the label only ever live in one file.
    ADS_PURCHASE_LABEL: "-K9yCPXlqr4cEJea5fdD",

    COOKIE_DOMAIN: ".chifbay.com",
    BOOKING_HOST: "book.chifbay.com",
    ATTR_DAYS: 90,           // how long we remember which ad brought them
    // No banner (Theo's rule for every site, 9 Oct 2026). Without one nobody
    // ever says yes, so Google stays in consent mode "denied": GA4 and Ads get
    // cookieless pings and model the conversions, and nothing is written on
    // the visitor's device. The click id rides in the links (url_passthrough).
    // A visitor who accepted the old banner keeps their answer.
    CONSENT_BANNER: false,
    DEBUG: false,            // true = log every event to the console

    // Every ad click that lands here gets logged server-side — IP and user
    // agent read off the request itself, not off anything this script sends.
    // Independent of consent: no personal data is stored on the visitor's
    // device, this only tells our own server about a click it was already
    // going to be billed for. See booking-api/worker.js's /v1/click.
    CLICK_LOG_URL: "https://chifbay-booking-api.chifandcopt.workers.dev/v1/click",

    // Page views for the Chifbay Portal. No cookie, nothing stored on the
    // visitor's device, no IP kept: the server keeps a daily salted hash only.
    // That is why it runs whatever the consent answer is, and why the portal
    // sees every visitor while GA4 only sees the ones who accepted.
    PAGEVIEW_URL: "https://chifbay-booking-api.chifandcopt.workers.dev/v1/pv"
  };

  // Price floor per tour, used as the event value so the ad platforms can
  // optimise on money and not just on clicks. Matches the offers in the
  // page schema: sunset from EUR 400, day trip from EUR 500.
  var TOUR_VALUE = {
    "private-sunset-cruise": { value: 400, name: "Sunset Trip" },
    "private-luxury-boat-tour-madeira": { value: 500, name: "Day Trip" }
  };

  var ATTR_COOKIE = "cb_attr";
  var CONSENT_COOKIE = "cb_consent";
  var CLICK_IDS = ["gclid", "gbraid", "wbraid", "fbclid", "msclkid", "ttclid"];
  var UTMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
  var PASS_THROUGH = CLICK_IDS.concat(UTMS);

  function log() {
    if (CFG.DEBUG && window.console) console.log.apply(console, ["[cb]"].concat([].slice.call(arguments)));
  }

  /* ---------------------------------------------------------------- cookies */

  function readCookie(name) {
    var m = document.cookie.match("(^|; )" + name + "=([^;]*)");
    return m ? decodeURIComponent(m[2]) : null;
  }

  function writeCookie(name, value, days) {
    var d = new Date();
    d.setTime(d.getTime() + days * 864e5);
    // Fall back to a host-only cookie when running somewhere else (localhost,
    // a preview URL): a cookie for .chifbay.com would simply be dropped.
    var domain = location.hostname.indexOf("chifbay.com") !== -1
      ? "; domain=" + CFG.COOKIE_DOMAIN
      : "";
    document.cookie = name + "=" + encodeURIComponent(value) +
      "; expires=" + d.toUTCString() + "; path=/" + domain +
      "; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
  }

  /* ------------------------------------------------------------ attribution */

  function currentParams() {
    var q = new URLSearchParams(location.search);
    var out = {};
    PASS_THROUGH.forEach(function (k) {
      var v = q.get(k);
      if (v) out[k] = v;
    });
    return out;
  }

  function loadAttr() {
    try { return JSON.parse(readCookie(ATTR_COOKIE) || "{}"); } catch (e) { return {}; }
  }

  // Work out who sent this visitor, in memory only.
  // Keep the first touch forever, refresh the last touch whenever a new ad
  // click arrives. A plain visit with no parameters never wipes what we have —
  // that is the usual way attribution gets lost.
  var LANDING_PARAMS = currentParams();

  function computeAttr() {
    var found = LANDING_PARAMS;
    var stored = loadAttr();

    PASS_THROUGH.forEach(function (k) { if (found[k]) stored[k] = found[k]; });
    if (!stored.first_seen) {
      stored.first_seen = new Date().toISOString();
      stored.landing = location.pathname;
      if (document.referrer) stored.referrer = document.referrer;
    }
    if (Object.keys(found).length) stored.last_seen = new Date().toISOString();
    return stored;
  }

  var ATTR = computeAttr();

  // Only when THIS load carries a fresh gclid — i.e. this is the ad click
  // landing, not a later internal navigation — and only once per landing.
  // A bot that never runs JS was never going to hit this anyway; the click
  // was already billed by Google's ad server before this page was asked for.
  (function logClick() {
    if (!CFG.CLICK_LOG_URL || !LANDING_PARAMS.gclid) return;
    try {
      var payload = JSON.stringify({ gclid: LANDING_PARAMS.gclid, path: location.pathname });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(CFG.CLICK_LOG_URL, new Blob([payload], { type: "text/plain" }));
      } else {
        fetch(CFG.CLICK_LOG_URL, { method: "POST", mode: "no-cors", body: payload, keepalive: true });
      }
      log("click logged", LANDING_PARAMS.gclid);
    } catch (e) { /* never let logging break the page */ }
  })();

  // One page view per load, for the portal. Theo's own visits are left out
  // once he has opened any page with ?cbself=1 on this browser (and ?cbself=0
  // counts him again). That flag is set by him, on his own device.
  (function logPageView() {
    if (!CFG.PAGEVIEW_URL) return;
    try {
      var qs = new URLSearchParams(location.search);
      if (qs.get("cbself") === "1") localStorage.setItem("cb_self", "1");
      if (qs.get("cbself") === "0") localStorage.removeItem("cb_self");
      if (localStorage.getItem("cb_self") === "1") return;
    } catch (e) { /* private mode: count the visit */ }
    try {
      var payload = JSON.stringify({
        p: location.pathname,
        r: document.referrer || "",
        u: LANDING_PARAMS.utm_source || (LANDING_PARAMS.gclid ? "google ads" : "")
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(CFG.PAGEVIEW_URL, new Blob([payload], { type: "text/plain" }));
      } else {
        fetch(CFG.PAGEVIEW_URL, { method: "POST", mode: "no-cors", body: payload, keepalive: true });
      }
    } catch (e) { /* never let counting break the page */ }
  })();

  // This is an advertising cookie, so it is only written once the visitor has
  // accepted. Until then the click id lives in memory and rides along in the
  // link instead — see decorateAll(). Same idea as Google's url passthrough.
  function persistAttr() {
    writeCookie(ATTR_COOKIE, JSON.stringify(ATTR), CFG.ATTR_DAYS);
    log("attribution saved", ATTR);
  }

  /* --------------------------------------------------------------- consent */

  function storedConsent() {
    var v = readCookie(CONSENT_COOKIE);
    return v === "granted" || v === "denied" ? v : null;
  }

  function pushConsent(state) {
    var granted = state === "granted" ? "granted" : "denied";
    if (window.gtag) {
      gtag("consent", "update", {
        ad_storage: granted,
        ad_user_data: granted,
        ad_personalization: granted,
        analytics_storage: granted
      });
    }
    if (window.fbq) fbq("consent", granted === "granted" ? "grant" : "revoke");
    log("consent", granted);
  }

  function setConsent(state) {
    writeCookie(CONSENT_COOKIE, state, 180);
    pushConsent(state);
    if (state === "granted") { persistAttr(); decorateAll(); }
  }

  /* ------------------------------------------------------- tag loading */

  function loadScript(src) {
    var s = document.createElement("script");
    s.async = true;
    s.src = src;
    document.head.appendChild(s);
  }

  // On the Wix booking site the tags belong to Wix (Settings -> Marketing
  // Integrations), because only Wix's own integration fires the automatic
  // booking and purchase events, with the real amount paid. We must not load
  // or configure the same ids a second time there — that would count every
  // page view and every booking twice. Here we only speak consent.
  var ON_BOOKING = location.hostname === CFG.BOOKING_HOST;

  function bootGoogle() {
    if (!CFG.GA4_ID && !CFG.GOOGLE_ADS_ID) return;

    window.dataLayer = window.dataLayer || [];
    if (!window.gtag) window.gtag = function () { window.dataLayer.push(arguments); };

    // Denied by default, before anything loads. Required in the EEA.
    // Queued on the dataLayer, so this reaches Wix's tag too, whichever
    // of the two scripts the browser runs first.
    gtag("consent", "default", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied",
      wait_for_update: 500
    });

    if (ON_BOOKING) return;

    gtag("js", new Date());
    // cookie_domain pins the cookie to the root so the Wix booking subdomain
    // reads the same visitor. "auto" usually does this, but not always behind
    // a proxy, and a wrong cookie here silently splits every session in two.
    var opts = { cookie_domain: "chifbay.com", cookie_flags: "SameSite=Lax;Secure" };
    // Consent denied = no cookie to carry the ad click to the booking page,
    // so Google adds it to the internal links instead.
    gtag("set", "url_passthrough", true);
    if (CFG.GA4_ID) gtag("config", CFG.GA4_ID, opts);
    if (CFG.GOOGLE_ADS_ID) gtag("config", CFG.GOOGLE_ADS_ID, opts);

    loadScript("https://www.googletagmanager.com/gtag/js?id=" + (CFG.GA4_ID || CFG.GOOGLE_ADS_ID));
  }

  function bootMeta() {
    if (!CFG.META_PIXEL_ID || ON_BOOKING) return;

    /* eslint-disable */
    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = "2.0"; n.queue = [];
      t = b.createElement(e); t.async = !0; t.src = v;
      s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    }(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
    /* eslint-enable */

    // Meta has no consent mode, so revoke first and grant only on accept.
    fbq("consent", "revoke");
    fbq("init", CFG.META_PIXEL_ID);
    fbq("track", "PageView");
  }

  bootGoogle();
  bootMeta();

  var known = storedConsent();
  if (known) pushConsent(known);
  // On the booking site Wix loads its own tag and pushes its own consent
  // "default" after ours. A default is not supposed to override an update
  // that already happened, but the order is Wix's to change, not ours, so
  // say it again once their tag is certainly up.
  if (known && ON_BOOKING) {
    setTimeout(function () { pushConsent(known); }, 1500);
    setTimeout(function () { pushConsent(known); }, 4000);
  }
  if (known === "granted") persistAttr();

  /* ----------------------------------------------------------- the banner */

  function buildBanner() {
    if (!CFG.CONSENT_BANNER || storedConsent()) return;
    if (!CFG.GA4_ID && !CFG.META_PIXEL_ID && !CFG.GOOGLE_ADS_ID) return; // nothing to consent to

    var lang = (document.documentElement.lang || "en").slice(0, 2);
    var T = {
      en: ["We use cookies to measure our ads. Nothing else.", "Accept", "Decline", "Privacy"],
      fr: ["Nous utilisons des cookies pour mesurer nos publicités. Rien d'autre.", "Accepter", "Refuser", "Confidentialité"],
      de: ["Wir nutzen Cookies, um unsere Werbung zu messen. Sonst nichts.", "Akzeptieren", "Ablehnen", "Datenschutz"],
      pt: ["Usamos cookies para medir os nossos anúncios. Nada mais.", "Aceitar", "Recusar", "Privacidade"],
      es: ["Usamos cookies para medir nuestros anuncios. Nada más.", "Aceptar", "Rechazar", "Privacidad"],
      it: ["Usiamo i cookie per misurare i nostri annunci. Nient'altro.", "Accetta", "Rifiuta", "Privacy"]
    };
    var t = T[lang] || T.en;
    // Absolute: this same file also runs on the Wix booking subdomain, which
    // has no privacy page of its own.
    var privacyHref = "https://chifbay.com" + (lang === "en" ? "/privacy" : "/" + lang + "/privacy");

    var bar = document.createElement("div");
    bar.id = "cb-consent";
    bar.setAttribute("role", "dialog");
    bar.setAttribute("aria-label", t[0]);
    // On the booking pages the floating card covered the trip choice on a
    // phone (4 Oct 2026). There it is a thin bar flush with the bottom edge,
    // one line of text and two small buttons, and the page gets the same
    // room at its foot (booking.css, has-consent-bar) so nothing stays under it.
    var compact = !!document.getElementById("bkbox");
    bar.style.cssText = compact ? [
      "position:fixed", "left:0", "right:0", "bottom:0", "z-index:9999",
      "padding:8px 12px calc(8px + env(safe-area-inset-bottom,0px))",
      "background:rgba(12,16,20,.96)", "color:#f2f4f6",
      "border-top:1px solid rgba(255,255,255,.14)",
      "font:400 12.5px/1.35 Inter,system-ui,sans-serif",
      "display:flex", "flex-wrap:nowrap", "gap:10px", "align-items:center",
      "justify-content:center"
    ].join(";") : [
      "position:fixed", "left:16px", "right:16px", "bottom:16px", "z-index:9999",
      "max-width:640px", "margin:0 auto", "padding:16px 18px",
      "background:rgba(12,16,20,.94)", "backdrop-filter:blur(10px)",
      "color:#f2f4f6", "border:1px solid rgba(255,255,255,.14)", "border-radius:14px",
      "font:400 14px/1.45 Inter,system-ui,sans-serif",
      "display:flex", "flex-wrap:wrap", "gap:12px", "align-items:center",
      "justify-content:space-between", "box-shadow:0 12px 40px rgba(0,0,0,.35)"
    ].join(";");

    var text = document.createElement("span");
    text.style.cssText = compact ? "flex:1 1 auto;min-width:0;max-width:520px" : "flex:1 1 240px";
    text.appendChild(document.createTextNode(t[0] + " "));
    var link = document.createElement("a");
    link.href = privacyHref;
    link.textContent = t[3];
    link.style.cssText = "color:#9ad0ff;text-decoration:underline";
    text.appendChild(link);

    var btns = document.createElement("span");
    btns.style.cssText = "display:flex;gap:8px;flex:0 0 auto";

    function button(label, primary, onClick) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.style.cssText = "cursor:pointer;border-radius:999px;font:500 " + (compact ? "13px" : "14px") + " Inter,system-ui,sans-serif;" +
        (compact ? "padding:7px 12px;min-height:34px;" : "padding:9px 18px;") +
        (primary
          ? "background:#f2f4f6;color:#0c1014;border:0"
          : "background:transparent;color:#cfd6dd;border:1px solid rgba(255,255,255,.22)");
      b.addEventListener("click", onClick);
      return b;
    }

    btns.appendChild(button(t[2], false, function () { setConsent("denied"); dismissBanner(bar); }));
    btns.appendChild(button(t[1], true, function () {
      setConsent("granted");
      dismissBanner(bar);
      // The first PageView ran before consent, so send it now. Not on the
      // booking site — the pixel there is Wix's and it sends its own.
      if (window.fbq && !ON_BOOKING) fbq("track", "PageView");
    }));

    bar.appendChild(text);
    bar.appendChild(btns);
    document.body.appendChild(bar);
    markBanner(bar);
  }

  /* The banner is fixed to the bottom of the window, and the home page hero now
     puts its own copy right down there. Nothing on the page knew the banner was
     up, so on a phone it covered the price row for every first-time visitor —
     exactly the people who see it. It publishes its height instead, and the
     hero lifts by that much for as long as it is showing. The height is read,
     not guessed, because the banner wraps to two or three lines on a narrow
     screen. */
  function markBanner(bar) {
    var root = document.documentElement;
    root.classList.add("has-consent-bar");
    var measure = function () {
      // 16 is the banner's own gap from the bottom edge.
      root.style.setProperty("--consent-h", Math.round(bar.getBoundingClientRect().height + 16) + "px");
    };
    measure();
    if (window.ResizeObserver) {
      bar._ro = new ResizeObserver(measure);
      bar._ro.observe(bar);
    }
    bar._onResize = measure;
    window.addEventListener("resize", measure);
  }

  function dismissBanner(bar) {
    if (bar._ro) { bar._ro.disconnect(); bar._ro = null; }
    if (bar._onResize) { window.removeEventListener("resize", bar._onResize); bar._onResize = null; }
    bar.remove();
    var root = document.documentElement;
    root.classList.remove("has-consent-bar");
    root.style.removeProperty("--consent-h");
  }

  // Let the privacy page offer "change my choice".
  window.cbConsent = {
    set: setConsent,
    get: storedConsent,
    reopen: function () {
      writeCookie(CONSENT_COOKIE, "", -1);
      var old = document.getElementById("cb-consent");
      if (old) dismissBanner(old);
      buildBanner();
    }
  };

  /* ------------------------------------------------------------- events */

  function fire(gaName, metaName, params) {
    params = params || {};
    if (window.gtag && (CFG.GA4_ID || CFG.GOOGLE_ADS_ID)) gtag("event", gaName, params);
    if (window.fbq && CFG.META_PIXEL_ID) {
      var standard = ["Contact", "InitiateCheckout", "Lead", "Purchase", "ViewContent", "Schedule"];
      var method = standard.indexOf(metaName) !== -1 ? "track" : "trackCustom";
      fbq(method, metaName, {
        value: params.value,
        currency: params.currency,
        content_name: params.item_name
      });
    }
    log("event", gaName, params);
  }
  window.cbTrack = fire;

  // Who sent this visitor, for the booking to send on with the order.
  // A partner gets their own link, chifbay.com/?utm_source=casa-vista-azul,
  // and utm_source is what turns a booking into a commission that can be
  // proved. Returns a copy: nothing outside may edit the attribution.
  window.cbAttr = function () {
    var out = {};
    for (var k in ATTR) { if (Object.prototype.hasOwnProperty.call(ATTR, k)) out[k] = ATTR[k]; }
    return out;
  };

  // Read-only, for the Wix snippet: it needs the Google Ads id and the
  // conversion label, and must not carry its own copy of them.
  window.cbCfg = {
    googleAdsId: CFG.GOOGLE_ADS_ID,
    adsPurchaseLabel: CFG.ADS_PURCHASE_LABEL,
    ga4Id: CFG.GA4_ID,
    metaPixelId: CFG.META_PIXEL_ID
  };

  /* ---------------------------------------------- carry the id to the Wix */

  function withAttr(url, keys, onlyHost) {
    try {
      var u = new URL(url, location.href);
      if (onlyHost && u.hostname !== onlyHost) return null;
      keys.forEach(function (k) {
        if (ATTR[k] && !u.searchParams.has(k)) u.searchParams.set(k, ATTR[k]);
      });
      return u.toString();
    } catch (e) { return null; }
  }

  var decorate = function (url) { return withAttr(url, PASS_THROUGH, CFG.BOOKING_HOST); };

  function decorateAll() {
    var links = document.querySelectorAll('a[href*="' + CFG.BOOKING_HOST + '"]');
    for (var i = 0; i < links.length; i++) {
      var next = decorate(links[i].getAttribute("href"));
      if (next) links[i].setAttribute("href", next);
    }
    log("decorated", links.length, "booking links");

    // No consent yet means nothing may be stored on this device, so the click
    // id has to ride in the links or it dies on the next page. Once the
    // visitor accepts, the cookie takes over and this stops.
    if (storedConsent() === "granted") return;
    // utm_source counts here as much as a click id. A partner hands out
    // chifbay.com/?utm_source=casa-vista-azul, and that tag is the only proof
    // the booking owes them a commission. It used to be dropped the moment the
    // guest clicked through without accepting cookies, which is most guests.
    // Carrying it in the link stores nothing on the device, so it needs no
    // consent, exactly the argument already made for click ids.
    var CARRY = CLICK_IDS.concat(["utm_source", "utm_medium", "utm_campaign"]);
    var hasTag = CARRY.some(function (k) { return !!ATTR[k]; });
    if (!hasTag) return;

    var all = document.querySelectorAll('a[href]');
    for (var j = 0; j < all.length; j++) {
      var href = all[j].getAttribute("href") || "";
      if (/^(#|mailto:|tel:|javascript:)/i.test(href)) continue;
      var internal = withAttr(href, CARRY, location.hostname);
      if (internal) all[j].setAttribute("href", internal);
    }
  }

  // The same tap, counted in our own portal too, by source. Not on the pages of a
  // guest who has already booked, and not "share this" links (wa.me without a number).
  function countTap(kind) {
    if (!CFG.PAGEVIEW_URL || /\/(booking-done|ticket|v|videos|review)(\.html)?$/.test(location.pathname)) return;
    try {
      if (localStorage.getItem("cb_self") === "1") return;
    } catch (e) { /* private mode: count the tap */ }
    try {
      var payload = JSON.stringify({ k: kind, p: location.pathname });
      if (navigator.sendBeacon) navigator.sendBeacon(CFG.PAGEVIEW_URL, new Blob([payload], { type: "text/plain" }));
      else fetch(CFG.PAGEVIEW_URL, { method: "POST", mode: "no-cors", body: payload, keepalive: true });
    } catch (e) { /* never let counting break the link */ }
  }

  function tourFromHref(href) {
    for (var slug in TOUR_VALUE) {
      if (href.indexOf(slug) !== -1) return TOUR_VALUE[slug];
    }
    return { value: undefined, name: "Boat tour" };
  }

  function onClick(e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";

    if (href.indexOf(CFG.BOOKING_HOST) !== -1) {
      // Late-added links (or ones a script rewrote) still get the click id.
      var next = decorate(href);
      if (next && next !== href) a.setAttribute("href", next);
      var tour = tourFromHref(href);
      fire("begin_checkout", "InitiateCheckout", {
        currency: "EUR", value: tour.value, item_name: tour.name
      });
      return;
    }
    if (href.indexOf("wa.me/") !== -1 || href.indexOf("api.whatsapp.com") !== -1) {
      fire("contact_whatsapp", "Contact", { method: "whatsapp" });
      if (/wa\.me\/\d|[?&]phone=/.test(href)) countTap("whatsapp");
      return;
    }
    if (href.indexOf("mailto:") === 0) { fire("contact_email", "Contact", { method: "email" }); return; }
    if (href.indexOf("tel:") === 0) { fire("contact_phone", "Contact", { method: "phone" }); countTap("tel"); }
  }

  function start() {
    decorateAll();
    buildBanner();
    document.addEventListener("click", onClick, true);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
