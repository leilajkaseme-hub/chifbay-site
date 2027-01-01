/* The boat ticket on chifbay.com, for the guest who booked (booking-done.html) and for the rest of the group (ticket.html).
   Look: ticket.css. The same card as in Apple Wallet: our boat round a code of foam. In English like these
   pages; the ticket in Wallet and the mail are in the language of the booking.
     cbTicket.html(res, day, sendFirst)   the card
     cbTicket.ready(res, open)            after it is on the page; open = an iPhone opens the ticket at once */
(function () {
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }

  // The foot of the ticket. A phone gets its own wallet by itself, with the button made by Apple or by Google
  // (their files, unchanged). An Android phone gets the plain button until Google Wallet is set up. A computer
  // shows a code to scan, since the ticket belongs on the phone; a Mac can open it too.
  function foot(w, guest) {
    if (!w) return "";
    var ua = navigator.userAgent, android = /Android/.test(ua);
    var phone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    var cut = '<div class="tkc"></div>';
    var badge = function (href, kind, name, wide) {
      return '<a href="' + esc(href) + '"><img src="/assets/wallet/' + kind + '-en.svg" width="' + wide + '" height="58" alt="Add to ' + name + '"></a>';
    };
    var shows = "It shows on your lock screen 3 hours before departure, like a boarding pass.";
    if (phone && w.apple) return cut + '<div class="tks">' + badge(w.apple, "apple", "Apple Wallet", 184) + '<p>' + shows + '</p></div>';
    if (android && w.google) return cut + '<div class="tks">' + badge(w.google, "google", "Google Wallet", 210) + '<p>' + shows + '</p></div>';
    if (android && w.apple) return cut + '<div class="tks"><a class="tkf" href="' + esc(w.apple) + '">Save the ticket to my phone</a></div>';
    return cut + '<div class="tks wide"><div class="tkq" id="dntkq"></div><div><strong>Put it on your phone</strong>' +
      '<p>Scan the code with your phone. On an iPhone, the ticket shows on the lock screen 3 hours before departure. ' + (guest ? '' : ' It is also in your confirmation email.') + '</p>' +
      (/Macintosh/.test(ua) && w.apple ? badge(w.apple, "apple", "Apple Wallet", 159) : '') + '</div></div>';
  }
  // Send the ticket to the others. A phone opens its own share sheet (WhatsApp, Messages, AirDrop...); a computer
  // gets WhatsApp and the link. The others see no price and no e-mail.
  function send(s, first) {
    if (!s) return "";
    var one = s.others === 1, sheet = !!navigator.share && /iPhone|iPad|iPod|Android/.test(navigator.userAgent);
    return '<div class="tkc"></div><div class="tksh"><strong>' + (one ? "Send it to the other guest" : "Send it to the other " + s.others + " guests") + '</strong>' +
      '<p>' + (one ? "They get" : "Each of them gets") + ' the ticket on their own phone, with one tap. Your price is not on it.</p><div>' +
      (sheet ? '<button type="button" class="tkgo' + (first ? " on" : "") + '">' + (one ? "Send the ticket" : "Send to the group") + '</button>'
             : '<a class="' + (first ? "on" : "") + '" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(s.text + " " + s.url) + '">Send on WhatsApp</a>') +
      '<button type="button" class="tkcp">Copy the link</button></div></div>';
  }
  function sendReady(s) {
    var go = document.querySelector(".tkgo"), cp = document.querySelector(".tkcp");
    if (go) go.addEventListener("click", function () { navigator.share({ text: s.text, url: s.url }).catch(function () { /* closed without sending */ }); });
    if (cp) cp.addEventListener("click", function () {
      var done = function () { cp.textContent = "Link copied"; setTimeout(function () { cp.textContent = "Copy the link"; }, 2500); };
      var ask = function () { window.prompt("Copy this link", s.url); };
      if (navigator.clipboard) navigator.clipboard.writeText(s.url).then(done, ask); else ask();
    });
  }

  /* res: what the booking server says of this booking. day: the date in words. sendFirst: the guest came to send it.
     The card is the one of Apple Wallet, size for size (booking-api/wallet-apple.js): the foam code is in the picture, the
     same for everybody, and a tap on it opens the same page since a phone cannot scan itself. Under it, what Wallet
     keeps on the back. */
  function html(res, day, sendFirst) {
    var b = res.booking || {}, n = Number(b.guests) || 0;
    var cell = function (label, value) { return '<div><small>' + label + '</small><b>' + esc(value) + '</b></div>'; };
    var eur = function (cents) { return "€" + ((cents || 0) / 100).toFixed(0); };
    var left = res.guest ? 0 : res.free ? res.onBoard : res.balance;
    var at = new Date((b.date || "") + "T00:00:00Z"), part = function (o) { o.timeZone = "UTC"; return isNaN(at) ? "" : at.toLocaleDateString("en-GB", o); };
    var line = [res.guest ? b.group : "", n ? n + (n === 1 ? " guest" : " guests") : "", left ? eur(left) + " to pay on board" : ""].filter(Boolean).join(" · ");
    return '<div class="tk"><div class="tka">' +
      '<img class="tkart" src="/assets/wallet/ticket.jpg?v=1" width="1074" height="1344" alt="The Chifbay boat seen from above, turning round a code made of foam">' +
      '<img class="tklogo" src="/assets/wallet/logo.png" width="255" height="90" alt="Chifbay">' +
      '<div class="tkday"><b>' + esc(part({ weekday: "long" })) + '</b>' + esc(part({ day: "numeric", month: "short" })) + '</div>' +
      '<a class="tkscan" href="/maps" aria-label="Scan me for surprise"></a>' +
      '<div class="tkf3">' + cell("Departure", b.time || "") + (b.back ? cell("Back at port", b.back) : "") + cell("Where", "Pontoon C") + '</div>' +
      '<div class="tkline">' + esc(line) + '</div></div>' +
      '<div class="tkc"></div><div class="tkt">' + cell("Trip", b.label || b.variant || "") + cell("Day", day) + cell("Meeting point", "Marina do Funchal, Pontoon\u00a0C") +
      (res.guest || res.free ? '' : cell(left ? "Deposit paid" : "Paid", eur(res.amount))) + (res.code ? cell("Booking", res.code) : '') +
      '</div>' + (sendFirst ? send(res.share, true) + foot(res.wallet, res.guest) : foot(res.wallet, res.guest) + send(res.share)) + '</div>';
  }
  // The code on a computer: this same page, opened on the phone.
  function code(res) {
    var b = res.booking || {}, link = res.link || (b.id && "https://chifbay.com/booking-done.html?booking=" + b.id + "&date=" + b.date + "&ticket=1");
    var box = document.getElementById("dntkq");
    if (!box) return;
    if (!link) { box.remove(); return; }
    var js = document.createElement("script");
    js.src = "/vendor/qrcode/qrcode.min.js";
    js.onload = function () {
      var qr = qrcode(0, "M");
      qr.addData(link);
      qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    };
    js.onerror = function () { box.remove(); };
    document.head.appendChild(js);
  }

  function ready(res, open) {
    code(res);
    if (res.share) sendReady(res.share);
    // "Add to Apple Wallet" in the mail, the code scanned, the link a friend sent: the ticket opens by itself.
    if (!open || !res.wallet || !res.wallet.apple || !/iPhone|iPod/.test(navigator.userAgent)) return;
    var go = function () { setTimeout(function () { location.href = res.wallet.apple; }, 300); };
    if (document.readyState === "complete") go(); else addEventListener("load", go, { once: true });
  }
  window.cbTicket = { html: html, ready: ready };
})();
