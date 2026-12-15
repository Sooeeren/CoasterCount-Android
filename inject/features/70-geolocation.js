// Nearby: make location requests actually finish.
//
// Two things broke Nearby:
//
// * Permission. wry's WebChromeClient answers the WebView's location prompt
//   by asking Android for precise AND approximate location. When the user
//   gave the app only approximate location (Android 12+), Android refuses
//   the precise half, the WebView asks again, and the request loops forever
//   without ever answering the page. So we never let the WebView prompt:
//   the app's own permission (MainActivity.requestPermission) is asked
//   here, and once it is granted MainActivity.allowLocation pre-allows the
//   site's origin, so the WebView goes straight to the location provider.
//
// * Fixes that never come. The WebView's location stack asks for network
//   location only (the site wants low accuracy), and with approximate
//   permission it may not get any provider at all. So on Android the fix
//   comes from the app (MainActivity.locate: Android's LocationManager,
//   fused/network/GPS, or the last known fix). Only if that fails, and
//   without the native bridge, the WebView is asked:
//   1. a quick low-accuracy attempt that accepts a fix up to 5 min old;
//   2. if that fails or times out, a GPS (high-accuracy) attempt;
//   3. if that fails too, or nothing at all answers within 60 s, the site's
//      error callback, so it can say so instead of spinning.
//
// Runs at document start (top level, not inside CCW.feature) so it's in
// place before the site's scripts ask. Without CCWNative (iOS, desktop)
// the WebView's own permission flow is used.

(function () {
  var geo = navigator.geolocation;
  if (!geo || geo.__ccwPatched) return;
  var original = geo.getCurrentPosition.bind(geo);
  var native = window.CCWNative;
  var PERMISSION_DENIED = 1;
  var TIMEOUT = 3;

  function positionError(code, message) {
    return { code: code, message: message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
  }

  // true: the WebView may locate (pre-allowed for this origin, or no native
  // bridge to ask through). Pre-allowing is asynchronous on the UI thread,
  // hence the short wait before the first request.
  function allow() {
    if (!native || !native.allowLocation) return true;
    try {
      return native.allowLocation(location.origin);
    } catch (e) {
      return true;
    }
  }
  allow(); // early, so it's in place by the time the site asks

  // Native fixes: CCW.onNativeLocation(id, lat, lon, accuracy, time, error).
  var pending = {};
  var nextId = 1;
  CCW.onNativeLocation = function (id, lat, lon, accuracy, time, err) {
    var cb = pending[id];
    delete pending[id];
    if (cb) cb(err ? null : {
      coords: {
        latitude: lat, longitude: lon, accuracy: accuracy,
        altitude: null, altitudeAccuracy: null, heading: null, speed: null,
      },
      timestamp: time || Date.now(),
    });
  };
  function nativeLocate(cb) {
    if (!native || !native.locate) return cb(null);
    var id = nextId++;
    pending[id] = cb;
    try { native.locate(id); } catch (e) { delete pending[id]; cb(null); }
  }

  function ensureAllowed(cb) {
    if (allow()) return setTimeout(function () { cb(true); }, 60);
    CCW.askPermission('location', function (granted) {
      if (!granted) return cb(false);
      allow();
      setTimeout(function () { cb(true); }, 60);
    });
  }

  geo.getCurrentPosition = function (success, error, options) {
    var site = options || {};
    var done = false;
    var watchdog = null;
    function ok(position) {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      success(position);
    }
    function fail(e) {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      if (error) error(e);
    }

    var quick = {
      enableHighAccuracy: !!site.enableHighAccuracy,
      timeout: Math.min(site.timeout || 8000, 8000),
      maximumAge: Math.max(site.maximumAge || 0, 5 * 60 * 1000),
    };
    var precise = {
      enableHighAccuracy: true,
      timeout: Math.max(site.timeout || 0, 20000),
      maximumAge: site.maximumAge || 0,
    };

    ensureAllowed(function (allowed) {
      if (!allowed) return fail(positionError(PERMISSION_DENIED, 'Location permission denied'));
      watchdog = setTimeout(function () {
        fail(positionError(TIMEOUT, 'Location timed out'));
      }, 60000);
      nativeLocate(function (position) {
        if (position) return ok(position);
        CCW.log('location: no native fix, asking the WebView');
        original(ok, function (e) {
          if (e && e.code === PERMISSION_DENIED) return fail(e);
          CCW.log('location: quick attempt failed (' + (e && e.message) + '), trying GPS');
          original(ok, fail, precise);
        }, quick);
      });
    });
  };
  geo.__ccwPatched = true;
})();
