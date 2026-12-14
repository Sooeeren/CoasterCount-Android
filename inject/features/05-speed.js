// Faster-feeling navigation.
//
//  - Warm connection: the site's server drops idle connections after a few
//    seconds (Apache keep-alive), so a tap after a short pause first pays for
//    a new TLS handshake (hundreds of ms on mobile networks). While you're
//    using the app (touching, scrolling) a tiny HEAD request keeps one
//    connection open; it stops 20 s after your last touch.
//  - Progress bar: a thin bar under the header the moment a page starts
//    loading, so a tap never looks ignored.
// (The bottom nav's instant tab highlight is in 40-bottom-nav.js.)
// Runs at document start: listeners only, on window.

(function () {
  var PING_EVERY = 4000;
  var ACTIVE_FOR = 20000;
  var PING_URL = '/static/svg/ui.svg';
  var lastTouch = 0;
  var lastPing = 0;
  var timer = null;

  function ping() {
    if (document.hidden || navigator.onLine === false) return;
    lastPing = Date.now();
    try {
      fetch(PING_URL, { method: 'HEAD', cache: 'no-store', credentials: 'omit' }).catch(function () {});
    } catch (e) {}
  }

  function tick() {
    timer = null;
    if (Date.now() - lastTouch > ACTIVE_FOR) return;
    if (Date.now() - lastPing >= PING_EVERY - 50) ping();
    timer = setTimeout(tick, PING_EVERY);
  }

  function onActivity() {
    lastTouch = Date.now();
    if (Date.now() - lastPing > PING_EVERY) ping();
    if (!timer) timer = setTimeout(tick, PING_EVERY);
  }

  ['touchstart', 'scroll', 'keydown'].forEach(function (type) {
    window.addEventListener(type, onActivity, { passive: true, capture: true });
  });

  // ── progress bar ──────────────────────────────────────────────────────
  function startProgress() {
    if (!document.body || document.getElementById('ccw-progress')) return;
    var bar = document.createElement('div');
    bar.id = 'ccw-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
  }
  function stopProgress() {
    var bar = document.getElementById('ccw-progress');
    if (bar) bar.remove();
  }
  // beforeunload fires when a navigation actually starts (not for in-page
  // links, downloads or links sent to the browser).
  window.addEventListener('beforeunload', startProgress);
  window.addEventListener('pageshow', stopProgress); // back/forward cache
  CCW.progress = { start: startProgress, stop: stopProgress };
})();
