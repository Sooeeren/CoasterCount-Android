// Park page extras: live wait times (Queue-Times.com) and RCDB buttons.
//
// Park pages are the catalogue pages whose <h1> carries the park's info
// button (`h1 .openi[data-popup=park][data-id]`).
//
//  - Wait times: the park's coordinates (from its info popup) are matched to
//    the nearest Queue-Times park within a few km, using the name to break
//    ties (resorts have parks next door). Parks without a match show nothing.
//    The data comes through the Rust commands in src-tauri/src/queue_times.rs
//    (the API has no CORS), which allow nothing but those two URLs. Their
//    terms ask for a visible "Powered by Queue-Times.com" link to
//    https://queue-times.com/ wherever the data shows, so every card has one.
//  - RCDB: an "RCDB" button next to the park name, and an "Open on RCDB"
//    button under the site's RCDB popup tab (the embedded page is cramped).
//    Plain links: core.js sends them to the system browser.
// Styles: inject/styles/65-park-extras.css.

CCW.feature('park-extras', function (CCW) {
  var MATCH_KM = 3;
  var MAP_TTL = 7 * 24 * 3600 * 1000;
  var REFRESH_MS = 5 * 60 * 1000;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function cacheGet(key, ttl) {
    try {
      var v = JSON.parse(CCW.settings.get(key, 'null'));
      return v && Date.now() - v.at < ttl ? v : null;
    } catch (e) {
      return null;
    }
  }
  function cacheSet(key, value) {
    CCW.settings.set(key, JSON.stringify({ at: Date.now(), v: value }));
  }

  // Site popup fragments (`/get/park/ID/info?` etc.) as text.
  function popupHtml(path) {
    return fetch('/get/' + path + '?', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(path + ': ' + r.status);
      return r.text();
    });
  }

  // ── names ─────────────────────────────────────────────────────────────
  function norm(s) {
    return String(s || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/ß/g, 'ss')
      .replace(/\(.*?\)/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }
  function tokens(s) {
    return norm(s).split(' ').filter(function (t) {
      return t.length > 1 && ['the', 'park', 'parc', 'parque', 'de', 'la', 'resort', 'theme', 'and'].indexOf(t) < 0;
    });
  }
  function similarity(a, b) {
    var x = tokens(a), y = tokens(b);
    if (!x.length || !y.length) return 0;
    var common = x.filter(function (t) { return y.indexOf(t) >= 0; }).length;
    return common / Math.max(x.length, y.length);
  }
  // Queue-Times and the site name rides differently ("Alpine Express
  // 'Enzian'" vs "Alpenexpress Enzian", "WODAN - Timburcoaster" vs "Wodan
  // Timbur Coaster"). A ride matches a coaster when their squashed names are
  // equal or one starts with the other, or else when they share a
  // distinctive word that no other ride or coaster has. Each coaster gets
  // one ride at most.
  var GENERIC = ['the', 'and', 'coaster', 'roller', 'rollercoaster', 'express', 'ride', 'der', 'die', 'das',
    'des', 'von', 'und', 'mega', 'megacoaster', 'family', 'junior', 'kids', 'mine', 'train', 'wild', 'mouse',
    'water', 'big', 'little', 'powered'];
  function squash(s) { return norm(s).replace(/ /g, ''); }
  function words(s) {
    return norm(s).split(' ').filter(function (t) { return t.length >= 4 && GENERIC.indexOf(t) < 0; });
  }
  function prefixMatch(a, b) {
    var x = squash(a), y = squash(b);
    if (!x || !y) return false;
    if (x === y) return true;
    var s = x.length < y.length ? x : y, l = s === x ? y : x;
    return s.length >= 5 && l.indexOf(s) === 0;
  }
  function matchRides(rides, coasters) {
    var taken = {};
    function claim(ride, c) {
      if (!c || taken[c.tr.getAttribute('data-coaster-id')]) return;
      taken[c.tr.getAttribute('data-coaster-id')] = true;
      ride.coaster = c;
    }
    // exact names first, then prefixes, then shared words
    rides.forEach(function (r) {
      claim(r, coasters.filter(function (c) { return squash(c.name) === squash(r.name); })[0]);
    });
    rides.forEach(function (r) {
      if (!r.coaster) claim(r, coasters.filter(function (c) { return prefixMatch(c.name, r.name); })[0]);
    });
    rides.forEach(function (r) {
      if (r.coaster) return;
      var mine = words(r.name);
      var hits = coasters.filter(function (c) {
        return words(c.name).some(function (w) { return mine.indexOf(w) >= 0; });
      });
      if (hits.length !== 1) return;
      var shared = mine.filter(function (w) { return words(hits[0].name).indexOf(w) >= 0; });
      var elsewhere = rides.some(function (o) {
        return o !== r && words(o.name).some(function (w) { return shared.indexOf(w) >= 0; });
      });
      if (!elsewhere) claim(r, hits[0]);
    });
  }

  function km(lat1, lng1, lat2, lng2) {
    var r = Math.PI / 180;
    var dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
    var h = Math.pow(Math.sin(dLat / 2), 2) +
      Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.pow(Math.sin(dLng / 2), 2);
    return 12742 * Math.asin(Math.sqrt(h));
  }

  // ── park page ─────────────────────────────────────────────────────────
  var h1 = document.querySelector('#main_content h1');
  var info = h1 && h1.querySelector('.openi[data-popup="park"][data-id]');
  var parkId = info && info.getAttribute('data-id');
  var parkName = h1 && h1.textContent.trim();

  if (parkId && /^\d+$/.test(parkId)) {
    var actions = el('div', 'ccw-park-actions');
    h1.parentNode.insertBefore(actions, h1.nextSibling);
    addRcdbButton(actions);
    addWaitTimes(actions);
  }
  watchPopupRcdb();

  // ── RCDB ──────────────────────────────────────────────────────────────
  function rcdbUrl(html) {
    var m = /<iframe[^>]+src="(https:\/\/(?:www\.)?rcdb\.com\/[\w.\/-]*)"/i.exec(html);
    return m ? m[1] : null;
  }

  function addRcdbButton(row) {
    var key = 'rcdb:park:' + parkId;
    var hit = cacheGet(key, MAP_TTL);
    var p = hit ? Promise.resolve(hit.v) : popupHtml('park/' + parkId + '/rcdb').then(function (html) {
      var url = rcdbUrl(html);
      cacheSet(key, url);
      return url;
    });
    p.then(function (url) {
      if (!url) return;
      var a = el('a', 'ccw-chip-btn ccw-rcdb-btn', 'RCDB');
      a.href = url;
      a.setAttribute('aria-label', 'Open ' + parkName + ' on RCDB');
      a.appendChild(externalIcon());
      row.insertBefore(a, row.firstChild);
    }).catch(function (e) { CCW.log('rcdb park link failed', e); });
  }

  function externalIcon() {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
    return s;
  }

  // The site's RCDB popup tab embeds rcdb.com in an iframe; add a button to
  // open the full page instead.
  function watchPopupRcdb() {
    var popup = document.getElementById('popup');
    if (!popup) return;
    function check() {
      var frame = popup.querySelector('#popup_content iframe[src*="rcdb.com"]');
      if (!frame || popup.querySelector('.ccw-rcdb-open')) return;
      var a = el('a', 'ccw-rcdb-open', 'Open on RCDB');
      a.href = frame.getAttribute('src');
      a.appendChild(externalIcon());
      frame.parentNode.insertBefore(a, frame);
    }
    new MutationObserver(check).observe(popup, { childList: true, subtree: true });
    check();
  }

  // ── wait times ────────────────────────────────────────────────────────
  function parkCoords() {
    return popupHtml('park/' + parkId + '/info').then(function (html) {
      var m = /copyToClipboard\('(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)'\)/.exec(html) ||
        /data-coordinates="(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)"/.exec(html);
      return m ? { lat: +m[1], lng: +m[2] } : null;
    });
  }

  // Queue-Times park id for this park, or 0 for none (cached a week).
  function queueTimesPark() {
    var key = 'qt:park:' + parkId;
    var hit = cacheGet(key, MAP_TTL);
    if (hit) return Promise.resolve(hit.v);
    return Promise.all([parkCoords(), CCW.invoke('queue_times_parks')]).then(function (r) {
      var here = r[0];
      var groups = JSON.parse(r[1]);
      var best = 0;
      if (here) {
        var near = [];
        groups.forEach(function (g) {
          (g.parks || []).forEach(function (p) {
            var d = km(here.lat, here.lng, +p.latitude, +p.longitude);
            if (d <= MATCH_KM) near.push({ id: p.id, d: d, s: similarity(parkName, p.name) });
          });
        });
        near.sort(function (a, b) { return b.s - a.s || a.d - b.d; });
        // One park nearby: take it. Several (resorts): the name has to agree.
        if (near.length === 1 || (near.length > 1 && near[0].s > 0)) best = near[0].id;
      }
      cacheSet(key, best);
      return best;
    });
  }

  function addWaitTimes(row) {
    if (!window.__TAURI_INTERNALS__) return; // needs the app's commands
    queueTimesPark().then(function (qtId) {
      if (!qtId) return;
      var card = el('div', 'ccw-qt');
      card.setAttribute('role', 'region');
      card.setAttribute('aria-label', 'Wait times');
      row.parentNode.insertBefore(card, row.nextSibling);
      function load() {
        return CCW.invoke('queue_times', { parkId: qtId })
          .then(function (json) { render(card, JSON.parse(json)); })
          .catch(function (e) {
            CCW.log('queue times failed', e);
            if (!card.firstChild) card.remove();
          });
      }
      load();
      var timer = setInterval(function () {
        if (!document.body.contains(card)) return clearInterval(timer);
        if (!document.hidden) load();
      }, REFRESH_MS);
    }).catch(function (e) { CCW.log('queue times park match failed', e); });
  }

  // Operating coasters on this page (removed ones have no queue).
  function pageCoasters() {
    var rows = document.querySelectorAll('#table_coasters tbody tr[data-coaster-id]');
    return [].filter.call(rows, function (tr) {
      return tr.querySelector('a[href$="/page/tutorial#operating"]');
    }).map(function (tr) {
      var name = tr.querySelector('.coaster_row .break_all');
      return { tr: tr, name: name ? name.textContent.trim() : '' };
    });
  }

  function render(card, data) {
    var rides = [];
    (data.lands || []).forEach(function (l) { rides = rides.concat(l.rides || []); });
    rides = rides.concat(data.rides || []).filter(function (r) {
      return !/^virtual ?line\b/i.test(r.name); // virtual-queue duplicates
    });
    if (!rides.length) { card.remove(); return; }

    var latest = 0;
    rides.forEach(function (ride) {
      var t = Date.parse(ride.last_updated);
      if (t > latest) latest = t;
      ride.coaster = null;
    });
    matchRides(rides, pageCoasters());
    var open = rides.filter(function (r) { return r.is_open; });

    // chips on the coaster table
    document.querySelectorAll('.ccw-qt-chip').forEach(function (n) { n.remove(); });
    rides.forEach(function (ride) {
      if (!ride.coaster) return;
      var cell = ride.coaster.tr.querySelector('.coaster_row');
      if (!cell) return;
      var chip = el('span', 'ccw-qt-chip' + (ride.is_open ? '' : ' ccw-qt-closed'),
        ride.is_open ? ride.wait_time + ' min' : 'Closed');
      chip.setAttribute('data-bubble', 'Wait time (Queue-Times.com)');
      cell.appendChild(chip);
    });

    function byWait(a, b) {
      return (b.is_open - a.is_open) || (b.wait_time - a.wait_time) || a.name.localeCompare(b.name);
    }
    // The longest waits on this page's coasters up front (the coaster list
    // below still has a chip on every row), everything else folded away.
    var TOP = 5;
    var coasterRides = rides.filter(function (r) { return r.coaster; }).sort(byWait);
    var others = rides.filter(function (r) { return !r.coaster; }).sort(byWait);
    if (!coasterRides.length) { coasterRides = others; others = []; }
    var main = coasterRides.slice(0, TOP);
    var rest = coasterRides.slice(TOP).concat(others);

    card.textContent = '';
    var head = el('div', 'ccw-qt-head');
    head.appendChild(el('h2', null, 'Wait times'));
    var status = open.length
      ? 'Updated ' + new Date(latest).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Park closed right now';
    head.appendChild(el('span', 'ccw-qt-status', status));
    card.appendChild(head);

    function list(items) {
      var ul = el('ul', 'ccw-qt-list');
      items.forEach(function (r) {
        var li = el('li');
        li.appendChild(el('span', 'ccw-qt-name', r.name));
        var w = el('span', 'ccw-qt-wait' + (r.is_open ? waitClass(r.wait_time) : ' ccw-qt-closed'));
        if (r.is_open) {
          w.appendChild(el('b', null, String(r.wait_time)));
          w.appendChild(document.createTextNode(' min'));
        } else {
          w.textContent = 'Closed';
        }
        li.appendChild(w);
        ul.appendChild(li);
      });
      return ul;
    }
    if (open.length) card.appendChild(list(main));
    if (rest.length || !open.length) {
      var all = open.length ? rest : main.concat(rest);
      var more = el('details', 'ccw-qt-more');
      more.appendChild(el('summary', null, (open.length ? 'More rides' : 'All rides') + ' (' + all.length + ')'));
      more.appendChild(list(all));
      card.appendChild(more);
    }

    var credit = el('a', 'ccw-qt-credit', 'Powered by Queue-Times.com');
    credit.href = 'https://queue-times.com/';
    card.appendChild(credit);
  }

  function waitClass(min) {
    return min >= 45 ? ' ccw-qt-long' : min >= 20 ? ' ccw-qt-mid' : ' ccw-qt-short';
  }
});
