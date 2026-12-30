/* chifbay.com/portal: shows the owner portal (https://portal.chifbay.com, booking-api/portal-address.js) full screen.
   The address bar stays on chifbay.com and follows the open page. The first time on a device, it passes once by the
   old workers.dev address to bring back the session, so nobody types the password again. */
(function () {
  'use strict';
  var HOST = 'https://portal.chifbay.com';
  var OLD = 'https://chifbay-booking-api.chifandcopt.workers.dev/portal/move';
  var PAGES = ['/portal', '/portal/comptabilite', '/portal/instagram'];
  var FLAG = 'cb-portal-here';
  var frame = document.getElementById('portal');
  var clean = function (p) { p = p.replace(/(\/index\.html)?\/*$/, ''); return PAGES.indexOf(p) < 0 ? '/portal' : p; };
  var here = clean(location.pathname);
  var hash = /^#[\w:.-]{1,60}$/.test(location.hash) ? location.hash : '';
  var back = /^#k=/.test(location.hash) ? new URLSearchParams(location.hash.slice(1)) : null;
  var known = !!back;
  try { known = known || localStorage.getItem(FLAG) === '1'; } catch (e) {}

  function keep() { known = true; try { localStorage.setItem(FLAG, '1'); } catch (e) {} }
  function show() { frame.style.visibility = 'visible'; }

  addEventListener('message', function (e) {
    if (e.origin !== HOST || e.source !== frame.contentWindow || !e.data || e.data.cb !== 'portal') return;
    var d = e.data, p = clean(String(d.path || '')), h = /^#[\w:.-]{1,60}$/.test(d.hash) ? d.hash : '';
    if (d.state === 'out' && !known) {
      keep();
      location.replace(OLD + '?p=' + encodeURIComponent(p) + h);
      return;
    }
    if (d.state === 'in') keep();
    here = p; hash = h;
    history.replaceState(null, '', p + '/' + h);
    if (d.title) document.title = String(d.title).slice(0, 80);
    if (d.state || p !== '/portal') show();
  });
  addEventListener('hashchange', function () {
    if (/^#[\w:.-]{1,60}$/.test(location.hash) && location.hash !== hash) frame.contentWindow.location.replace(HOST + here + location.hash);
  });

  if (back) {
    keep();
    var h = back.get('h') || '';
    hash = /^[\w:.-]{1,60}$/.test(h) ? '#' + h : '';
    history.replaceState(null, '', here + '/' + hash);
    frame.src = HOST + '/portal/enter#k=' + encodeURIComponent(back.get('k') || '') + '&p=' + encodeURIComponent(here) + '&h=' + encodeURIComponent(hash.slice(1));
  } else {
    frame.src = HOST + here + hash;
  }
  frame.addEventListener('load', function () { setTimeout(show, 4000); });
})();
