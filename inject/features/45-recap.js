// Day and year recaps: "wrapped"-style story screens built from your own
// ride log. Opened from two entries added to the profile menu (next to the
// site's "My yearly summaries").
//
// Data (all the user's own pages on the site, parsed by structure, not by
// label text, since the site runs in 12 languages):
//  - /user/ID/statistics/days   one row per ride day: total rides, rerides,
//                               different coasters, new coasters/credits.
//  - /user/ID/sequence          every credit with its number, date + time,
//                               park, classification and reride count.
//  - /get/count/CID/rerides?    the dates (and times) of one coaster's
//                               rerides; only fetched for coasters that have
//                               rerides, and cached by their reride count.
//  - /user/ID/summaries/YEAR    the site's own year summary (most ridden,
//                               visits, countries).
// The user id comes from the profile menu's links: USER_ID is 0 on cached
// pages (see AGENTS.md).
//
// UI: a full-screen sheet on its own history entry (Android back closes it),
// tap right/left to step through slides. Styles: inject/styles/62-recap.css.

CCW.feature('recap', function (CCW) {
  var SEQ_TTL = 10 * 60 * 1000;

  // ── helpers ───────────────────────────────────────────────────────────
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function svg(markup, cls) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    s.innerHTML = markup;
    return s;
  }
  function num(s) {
    var m = /-?\d+/.exec(String(s == null ? '' : s).replace(/[.,\s  ](?=\d{3}\b)/g, ''));
    return m ? +m[0] : 0;
  }
  function text(n) { return n ? n.textContent.replace(/\s+/g, ' ').trim() : ''; }
  // (not `new Option()`: the site defines its own global `Option` class)
  function option(label, value) {
    var o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    return o;
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  var lang = (document.documentElement.getAttribute('lang') || 'en').slice(0, 2);
  function fmtDate(iso, opts) {
    var d = new Date(iso + 'T12:00:00');
    try { return d.toLocaleDateString(lang, opts); } catch (e) { return iso; }
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function userId() {
    var a = document.querySelector('#submenu_container a[href*="/user/"][href$="/numbers"], #submenu_container a[href*="/user/"][href$="/summaries"]');
    var m = a && /\/user\/(\d+)\//.exec(a.getAttribute('href'));
    return m ? m[1] : null;
  }

  function fetchDoc(path) {
    return fetch(path, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(path + ' answered ' + r.status);
      return r.text();
    }).then(function (html) {
      return new DOMParser().parseFromString(html, 'text/html');
    });
  }

  function store(key, value) {
    try { localStorage.setItem('ccw:recap:' + key, JSON.stringify(value)); } catch (e) {
      // full: drop our older recap entries and give up on caching this one
      try {
        Object.keys(localStorage).forEach(function (k) {
          if (k.indexOf('ccw:recap:') === 0) localStorage.removeItem(k);
        });
      } catch (e2) {}
    }
  }
  function load(key) {
    try { return JSON.parse(localStorage.getItem('ccw:recap:' + key)); } catch (e) { return null; }
  }

  // ── data ──────────────────────────────────────────────────────────────
  // statistics/days → [{date, total, rerides, different, newCoasters, newCredits}]
  function loadDays(uid) {
    return fetchDoc('/user/' + uid + '/statistics/days').then(function (doc) {
      var rows = doc.querySelectorAll('#table_statistics tbody tr');
      return [].map.call(rows, function (tr) {
        var td = tr.children;
        var date = text(td[0]);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
        function v(i) { return td[i] ? num(td[i].getAttribute('data-sort-value') || td[i].textContent) : 0; }
        return { date: date, total: v(1), rerides: v(2), different: v(3), newCoasters: v(4), newCredits: v(5) };
      }).filter(Boolean).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    });
  }

  // sequence → [{n, id, name, park, parkId, country, city, date, time, rerides, tags, counts}]
  function parseSequence(doc) {
    var out = [];
    [].forEach.call(doc.querySelectorAll('#table_coasters tbody tr[data-coaster-id]'), function (tr) {
      var credit = tr.querySelector('td.credit');
      var parkCell = tr.querySelector('td.park_row');
      var parkInfo = parkCell && parkCell.querySelector('[data-popup][data-id]');
      var parkName = '';
      if (parkCell) {
        var nameNodes = [];
        // park name = text before the <br>, without the city line
        for (var c = parkCell.firstChild; c; c = c.nextSibling) {
          if (c.nodeName === 'BR') break;
          if (c.nodeType === 3) nameNodes.push(c.textContent);
          else if (c.classList && c.classList.contains('nowrap')) {
            for (var d = c.firstChild; d; d = d.nextSibling) {
              if (d.nodeName === 'BR') break;
              if (d.nodeType === 3) nameNodes.push(d.textContent);
            }
            break;
          } else nameNodes.push(c.textContent);
        }
        parkName = nameNodes.join('').replace(/\s+/g, ' ').trim();
      }
      var flag = parkCell && parkCell.querySelector('.catalogue_flag[data-bubble]');
      var city = parkCell && parkCell.querySelector('.font_small');
      var dateText = credit ? credit.getAttribute('data-sort-value') || '' : '';
      var time = credit && credit.querySelector('.count_date .color_grey');
      var tags = [].map.call(tr.querySelectorAll('a[href*="/page/tutorial#"]'), function (a) {
        return decodeURIComponent(a.getAttribute('href').split('#')[1] || '');
      }).filter(Boolean);
      out.push({
        n: num(text(tr.querySelector('td.number'))),
        id: tr.getAttribute('data-coaster-id'),
        name: text(tr.querySelector('.coaster_row .break_all')),
        park: parkName,
        parkId: parkInfo ? parkInfo.getAttribute('data-id') : '',
        country: flag ? flag.getAttribute('data-bubble') : '',
        city: text(city),
        date: /^\d{4}-\d{2}-\d{2}$/.test(dateText) ? dateText : '',
        year: (/^(\d{4})/.exec(dateText) || [])[1] || '',
        time: text(time),
        rerides: num(text(credit && credit.querySelector('.count_rerides'))),
        tags: tags,
        counts: / _credit_ /.test(' ' + tr.className + ' '),
      });
    });
    return out;
  }

  // The sequence page is big (~3 KB per credit); keep a parsed copy and only
  // refetch when the ride totals changed or it's older than SEQ_TTL.
  function loadSequence(uid, days) {
    var sig = days.length + ':' + days.reduce(function (s, d) { return s + d.total; }, 0);
    var cached = load('seq:' + uid);
    if (cached && cached.sig === sig && Date.now() - cached.at < SEQ_TTL * 6 * 24) return Promise.resolve(cached.rows);
    return fetchDoc('/user/' + uid + '/sequence').then(function (doc) {
      var rows = parseSequence(doc);
      store('seq:' + uid, { sig: sig, at: Date.now(), rows: rows });
      return rows;
    });
  }

  // One coaster's rerides → [{date, qty, times: ['HH:MM', …]}]
  function loadRerides(row) {
    var cached = load('rr:' + row.id);
    if (cached && cached.count === row.rerides) return Promise.resolve(cached.list);
    return fetchDoc('/get/count/' + row.id + '/rerides?').then(function (doc) {
      var list = [];
      [].forEach.call(doc.querySelectorAll('#popup_content > section > table > tbody > tr, section > table > tbody > tr'), function (tr) {
        var td = tr.children;
        var date = text(td[0]);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
        var times = (td[2] ? td[2].textContent : '').match(/\b\d{1,2}:\d{2}\b/g) || [];
        list.push({ date: date, qty: num(text(td[1])) || 1, times: times });
      });
      store('rr:' + row.id, { count: row.rerides, list: list });
      return list;
    });
  }

  // Run fns with at most `n` in flight.
  function limit(items, n, fn) {
    var i = 0, results = new Array(items.length);
    function next() {
      if (i >= items.length) return Promise.resolve();
      var k = i++;
      return fn(items[k]).then(function (r) { results[k] = r; }, function () { results[k] = null; }).then(next);
    }
    var workers = [];
    for (var w = 0; w < Math.min(n, items.length); w++) workers.push(next());
    return Promise.all(workers).then(function () { return results; });
  }

  // ── classification ────────────────────────────────────────────────────
  // Tutorial anchors: material, then type, then category/status.
  var MATERIAL = { steel: 'Steel', wood: 'Wood', wooden: 'Wood', hybrid: 'Hybrid' };
  var STATUS = ['operating', 'operated', 'removed', 'sbno', 'strict', 'personal', 'borderline', 'kiddie', 'powered', 'water', 'mountain', 'internal system (no function)', 'butterfly'];
  function material(row) {
    for (var i = 0; i < row.tags.length; i++) if (MATERIAL[row.tags[i]]) return MATERIAL[row.tags[i]];
    return '';
  }
  function rideType(row) {
    var t = row.tags.filter(function (x) { return !MATERIAL[x] && STATUS.indexOf(x) < 0; })[0];
    return t ? t.replace(/(^|\s)\w/g, function (c) { return c.toUpperCase(); }) : '';
  }

  function tally(list, key) {
    var m = {};
    list.forEach(function (x) {
      var k = key(x);
      if (!k) return;
      m[k] = m[k] || { key: k, count: 0, items: [] };
      m[k].count += x.rides || 1;
      m[k].items.push(x);
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.count - a.count; });
  }

  // ── day model ─────────────────────────────────────────────────────────
  function buildDay(date, stats, seq, rerideLists) {
    var byId = {};
    seq.forEach(function (r) { byId[r.id] = r; });
    var rides = {}; // coaster id → {row, rides, times}
    function add(row, qty, times) {
      var e = rides[row.id] = rides[row.id] || { row: row, rides: 0, times: [], isNew: false };
      e.rides += qty;
      e.times = e.times.concat(times);
    }
    var credits = seq.filter(function (r) { return r.date === date; });
    credits.forEach(function (r) {
      add(r, 1, r.time ? [r.time] : []);
      rides[r.id].isNew = true;
    });
    seq.forEach(function (r, i) {
      var list = rerideLists[r.id];
      if (!list) return;
      list.forEach(function (x) { if (x.date === date) add(r, x.qty, x.times); });
    });
    var list = Object.keys(rides).map(function (k) { return rides[k]; })
      .sort(function (a, b) { return b.rides - a.rides || a.row.n - b.row.n; });
    var times = [];
    list.forEach(function (e) { times = times.concat(e.times); });
    times.sort();
    var counted = list.reduce(function (s, e) { return s + e.rides; }, 0);
    var creditNums = credits.filter(function (r) { return r.counts; }).map(function (r) { return r.n; }).sort(function (a, b) { return a - b; });
    var items = list.map(function (e) { return { row: e.row, rides: e.rides }; });
    return {
      kind: 'day',
      date: date,
      total: stats ? stats.total : counted,
      rerides: stats ? stats.rerides : counted - credits.length,
      different: stats ? stats.different : list.length,
      newCredits: stats ? stats.newCredits : credits.length,
      coasters: list,
      credits: credits,
      firstTime: times[0] || '',
      lastTime: times[times.length - 1] || '',
      parks: tally(items, function (x) { return x.row.park; }),
      countries: tally(items, function (x) { return x.row.country; }),
      materials: tally(items, function (x) { return material(x.row); }),
      types: tally(items, function (x) { return rideType(x.row); }),
      milestone: milestoneIn(creditNums),
      creditAfter: creditNums[creditNums.length - 1] || 0,
    };
  }

  // The roundest credit number reached in a list of new credit numbers.
  function milestoneIn(nums) {
    var best = 0, bestScore = 0;
    nums.forEach(function (n) {
      var s = n % 1000 === 0 ? 5 : n % 500 === 0 ? 4 : n % 100 === 0 ? 3 : n % 50 === 0 ? 2 : n % 25 === 0 ? 1 : n === 1 ? 1 : 0;
      if (s > bestScore || (s === bestScore && s && n > best)) { best = n; bestScore = s; }
    });
    return best;
  }

  // ── year model ────────────────────────────────────────────────────────
  function parseSummary(doc) {
    function values(container) {
      return [].map.call(doc.querySelectorAll('#' + container + ' p.values > span'), function (s) {
        return num(text(s.lastElementChild || s));
      });
    }
    function table(container) {
      var t = doc.querySelector('#' + container + ' table');
      return t ? [].map.call(t.querySelectorAll('tbody tr'), function (tr) {
        var info = tr.querySelector('[data-popup][data-id]');
        return {
          name: text(tr.children[0]),
          id: info ? info.getAttribute('data-id') : '',
          count: num(text(tr.children[tr.children.length - 1])),
        };
      }) : [];
    }
    var c = values('container_coasters');
    var p = values('container_parks');
    var places = values('container_places'); // countries: distinct, first-time; continents: distinct, first-time
    return {
      total: c[0] || 0, rerides: c[1] || 0, different: c[2] || 0, newCoasters: c[3] || 0, newCredits: c[4] || 0,
      mostRidden: table('container_coasters'),
      visits: p[0] || 0, parksDistinct: p[2] || 0, parksFirst: p[3] || 0,
      mostVisited: table('container_parks'),
      countries: places[0] || 0, countriesNew: places[1] || 0, continents: places[2] || 0,
    };
  }

  function buildYear(year, summary, days, seq) {
    var yd = days.filter(function (d) { return d.date.slice(0, 4) === year; });
    var credits = seq.filter(function (r) { return r.year === year; });
    var nums = credits.filter(function (r) { return r.counts; }).map(function (r) { return r.n; }).sort(function (a, b) { return a - b; });
    var busiest = yd.slice().sort(function (a, b) { return b.total - a.total || (a.date < b.date ? -1 : 1); })[0] || null;
    var months = tally(yd.map(function (d) { return { m: d.date.slice(5, 7), rides: d.total }; }), function (x) { return x.m; });
    var dated = credits.filter(function (r) { return r.date; }).sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? -1 : 1; });
    var items = credits.map(function (r) { return { row: r, rides: 1 }; });
    var total = summary.total || yd.reduce(function (s, d) { return s + d.total; }, 0);
    return {
      kind: 'year',
      year: year,
      total: total,
      rerides: summary.rerides,
      different: summary.different,
      newCredits: summary.newCredits || credits.length,
      rideDays: yd.length,
      busiest: busiest,
      topMonth: months[0] ? { month: months[0].key, rides: months[0].count } : null,
      months: months,
      mostRidden: summary.mostRidden.slice(0, 5),
      visits: summary.visits,
      parksDistinct: summary.parksDistinct,
      parksFirst: summary.parksFirst,
      mostVisited: summary.mostVisited.slice(0, 3),
      countries: summary.countries,
      countriesNew: summary.countriesNew,
      firstCredit: dated[0] || null,
      lastCredit: dated[dated.length - 1] || null,
      creditFrom: nums.length ? nums[0] - 1 : 0,
      creditTo: nums.length ? nums[nums.length - 1] : 0,
      milestone: milestoneIn(nums),
      materials: tally(items, function (x) { return material(x.row); }),
      types: tally(items, function (x) { return rideType(x.row); }),
      newParks: tally(items, function (x) { return x.row.park; }),
    };
  }

  // ── loading ───────────────────────────────────────────────────────────
  function getDay(uid, date) {
    return loadDays(uid).then(function (days) {
      if (!days.length) return { empty: true, days: days };
      if (!date) {
        var t = today();
        date = days.some(function (d) { return d.date === t; }) ? t : days[days.length - 1].date;
      }
      return loadSequence(uid, days).then(function (seq) {
        var withRerides = seq.filter(function (r) { return r.rerides > 0; });
        return limit(withRerides, 3, loadRerides).then(function (lists) {
          var map = {};
          withRerides.forEach(function (r, i) { if (lists[i]) map[r.id] = lists[i]; });
          var stats = days.filter(function (d) { return d.date === date; })[0] || null;
          var model = buildDay(date, stats, seq, map);
          model.days = days;
          return model;
        });
      });
    });
  }

  function getYear(uid, year) {
    return loadDays(uid).then(function (days) {
      var years = {};
      days.forEach(function (d) { years[d.date.slice(0, 4)] = 1; });
      var list = Object.keys(years).sort();
      if (!list.length) return { empty: true, years: list };
      if (!year) {
        // In January, last year is the one worth recapping.
        var now = new Date();
        var y = String(now.getFullYear());
        year = list.indexOf(y) >= 0 && now.getMonth() > 0 ? y : list.filter(function (x) { return x <= y; }).pop() || list[list.length - 1];
      }
      return Promise.all([
        fetchDoc('/user/' + uid + '/summaries/' + year).then(parseSummary),
        loadSequence(uid, days),
      ]).then(function (r) {
        var model = buildYear(year, r[0], days, r[1]);
        model.years = list;
        return model;
      });
    });
  }

  CCW.recap = { getDay: getDay, getYear: getYear, userId: userId, open: open, checkLaunch: checkLaunch };

  // ── UI ────────────────────────────────────────────────────────────────
  var CLOSE = '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/>';
  var sheet = null;

  function open(kind, arg) {
    var uid = userId();
    if (!uid || sheet) return;
    closeSiteMenus();
    sheet = el('div', 'ccw-recap');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', kind === 'year' ? 'Year recap' : 'Day recap');
    document.body.appendChild(sheet);
    document.documentElement.classList.add('ccw-sheet-open');
    history.pushState({ ccwRecap: true }, '');
    window.addEventListener('popstate', onPop);
    show(kind, uid, arg);
  }

  function show(kind, uid, arg) {
    sheet.textContent = '';
    sheet.className = 'ccw-recap';
    if (kind === 'day') {
      sheet.className = 'ccw-recap ccw-day';
      var bar = el('div', 'ccw-day-bar');
      bar.appendChild(el('h2', null, 'Day recap'));
      bar.appendChild(closeButton());
      sheet.appendChild(bar);
      var wait = el('div', 'ccw-day-body ccw-day-loading');
      wait.appendChild(el('div', 'ccw-recap-spinner'));
      wait.appendChild(el('p', 'ccw-day-note', 'Counting your rides…'));
      sheet.appendChild(wait);
    } else {
      sheet.appendChild(loadingSlide(kind));
    }
    var p = kind === 'year' ? getYear(uid, arg) : getDay(uid, arg);
    p.then(function (model) {
      if (!sheet) return;
      if (model.empty) return renderStory([emptySlide(kind)]);
      if (kind === 'day') return renderDayPage(model, uid);
      var slides = yearSlides(model);
      slides.push(yearSummary(model, uid));
      renderStory(slides);
    }).catch(function (e) {
      CCW.log('recap failed', e);
      if (!sheet) return;
      renderStory([errorSlide(function () { show(kind, uid, arg); })]);
    });
  }

  function close() {
    if (sheet && history.state && history.state.ccwRecap) history.back();
    else onPop();
  }

  function onPop() {
    window.removeEventListener('popstate', onPop);
    if (!sheet) return;
    sheet.remove();
    sheet = null;
    document.documentElement.classList.remove('ccw-sheet-open');
  }

  function closeSiteMenus() {
    document.querySelectorAll('#submenu_container > div.menu').forEach(function (m) {
      if (getComputedStyle(m).display !== 'none') m.style.display = 'none';
    });
    document.querySelectorAll('body > header > nav > p[aria-expanded="true"]').forEach(function (p) {
      p.setAttribute('aria-expanded', 'false');
    });
  }

  function closeButton() {
    var b = el('button', 'ccw-recap-close');
    b.type = 'button';
    b.setAttribute('aria-label', 'Close');
    b.appendChild(svg(CLOSE));
    b.addEventListener('click', function (ev) { ev.stopPropagation(); close(); });
    return b;
  }

  function slide(theme, parts) {
    var s = el('div', 'ccw-recap-slide ccw-recap-' + theme);
    var inner = el('div', 'ccw-recap-inner');
    parts.forEach(function (p) { if (p) inner.appendChild(p); });
    s.appendChild(inner);
    return s;
  }

  function kicker(t) { return el('p', 'ccw-recap-kicker', t); }
  function big(n, unit) {
    var p = el('p', 'ccw-recap-big');
    var v = el('span', 'ccw-recap-num', String(n));
    v.setAttribute('data-count', String(n));
    p.appendChild(v);
    if (unit) p.appendChild(el('span', 'ccw-recap-unit', unit));
    return p;
  }
  function line(t, cls) { return el('p', 'ccw-recap-line' + (cls ? ' ' + cls : ''), t); }
  function title(t) { return el('h2', 'ccw-recap-title', t); }
  function ranked(items, unitOne, unitMany) {
    var ol = el('ol', 'ccw-recap-rank');
    items.forEach(function (it, i) {
      var li = el('li');
      li.style.setProperty('--i', i);
      li.appendChild(el('span', 'ccw-recap-rank-n', String(i + 1)));
      var name = el('span', 'ccw-recap-rank-name');
      name.appendChild(el('b', null, it.name));
      if (it.sub) name.appendChild(el('small', null, it.sub));
      li.appendChild(name);
      li.appendChild(el('span', 'ccw-recap-rank-count', plural(it.count, unitOne, unitMany)));
      ol.appendChild(li);
    });
    return ol;
  }
  function bars(items, total) {
    var wrap = el('div', 'ccw-recap-bars');
    items.forEach(function (it, i) {
      var row = el('div', 'ccw-recap-bar');
      row.style.setProperty('--i', i);
      row.style.setProperty('--w', Math.max(4, Math.round((it.count / total) * 100)) + '%');
      row.appendChild(el('span', 'ccw-recap-bar-label', it.key));
      row.appendChild(el('span', 'ccw-recap-bar-value', String(it.count)));
      wrap.appendChild(row);
    });
    return wrap;
  }

  function loadingSlide(kind) {
    var s = slide('brand', [
      kicker(kind === 'year' ? 'Year recap' : 'Day recap'),
      title('Counting your rides…'),
      el('div', 'ccw-recap-spinner'),
    ]);
    s.classList.add('ccw-recap-solo');
    s.appendChild(closeButton());
    return s;
  }
  function emptySlide(kind) {
    return slide('brand', [
      kicker(kind === 'year' ? 'Year recap' : 'Day recap'),
      title('No rides logged yet'),
      line('Log your credits and rerides with a date, and your recap shows up here.'),
    ]);
  }
  function errorSlide(retry) {
    var b = el('button', 'ccw-recap-btn', 'Try again');
    b.type = 'button';
    b.addEventListener('click', function (ev) { ev.stopPropagation(); retry(); });
    return slide('brand', [
      kicker('Recap'),
      title("Couldn't load your rides"),
      line('Check your connection and try again.'),
      b,
    ]);
  }

  // ── day slides ────────────────────────────────────────────────────────
  function nameOfCredit(m, n) {
    var r = m.credits.filter(function (x) { return x.n === n; })[0];
    return r ? r.name : 'today';
  }

  function mixHeadline(materials, total) {
    if (!materials.length) return 'A bit of everything';
    var top = materials[0];
    var share = Math.round((top.count / total) * 100);
    if (share >= 100) return 'All ' + top.key.toLowerCase() + ', all day';
    return share + '% ' + top.key.toLowerCase();
  }

  // ── day page ──────────────────────────────────────────────────────────
  // One scrollable page (the year recap is the story).
  function renderDayPage(m, uid) {
    sheet.textContent = '';
    sheet.className = 'ccw-recap ccw-day';
    var bar = el('div', 'ccw-day-bar');
    bar.appendChild(el('h2', null, 'Day recap'));
    bar.appendChild(closeButton());
    var body = el('div', 'ccw-day-body');
    sheet.appendChild(bar);
    sheet.appendChild(body);

    body.appendChild(dayPicker(m, uid));

    if (!m.total) {
      var empty = el('div', 'ccw-day-empty');
      empty.appendChild(el('p', 'ccw-day-empty-icon', '🎢'));
      empty.appendChild(el('h3', null, 'No rides on ' + fmtDate(m.date, { weekday: 'long', day: 'numeric', month: 'long' })));
      empty.appendChild(el('p', null, 'Nothing logged for this day, so there’s nothing to recap.'));
      var last = m.days[m.days.length - 1];
      if (last) {
        var go = el('button', 'ccw-day-empty-btn', 'Show ' + fmtDate(last.date, { day: 'numeric', month: 'long' }));
        go.type = 'button';
        go.addEventListener('click', function () { show('day', uid, last.date); });
        empty.appendChild(go);
      }
      body.appendChild(empty);
      return;
    }

    var parks = m.parks.map(function (p) { return p.key; });
    var hero = el('div', 'ccw-day-hero');
    hero.appendChild(el('p', 'ccw-day-kicker', m.date === today() ? 'Today' : fmtDate(m.date, { weekday: 'long' })));
    hero.appendChild(el('h3', 'ccw-day-date', fmtDate(m.date, { day: 'numeric', month: 'long', year: 'numeric' })));
    if (parks.length) hero.appendChild(el('p', 'ccw-day-where', parks.slice(0, 3).join(' · ') + (parks.length > 3 ? ' +' + (parks.length - 3) : '')));
    var total = el('p', 'ccw-day-total');
    total.appendChild(el('b', 'ccw-recap-num', String(m.total)));
    total.appendChild(el('span', null, m.total === 1 ? 'ride' : 'rides'));
    hero.appendChild(total);
    var facts = [plural(m.different, 'coaster', 'coasters')];
    if (m.rerides) facts.push(plural(m.rerides, 'reride', 'rerides'));
    if (m.newCredits) facts.push('+' + m.newCredits + ' new');
    hero.appendChild(el('p', 'ccw-day-facts', facts.join(' · ')));
    body.appendChild(hero);
    hero.querySelector('.ccw-recap-num').setAttribute('data-count', String(m.total));

    // tiles
    var tiles = [];
    var top = m.coasters[0];
    if (top) tiles.push(['star', 'Ride of the day', top.row.name, top.rides > 1 ? plural(top.rides, 'ride', 'rides') : top.row.park]);
    if (m.firstTime && m.lastTime && m.firstTime !== m.lastTime) tiles.push(['clock', 'On the rails', m.firstTime + '–' + m.lastTime, timeSpan(m.firstTime, m.lastTime)]);
    if (m.milestone) tiles.push(['flag', 'Milestone', '#' + m.milestone, nameOfCredit(m, m.milestone)]);
    else if (m.creditAfter) tiles.push(['flag', 'Your count', String(m.creditAfter), m.newCredits ? '+' + m.newCredits + ' today' : 'credits']);
    if (m.materials.length) tiles.push(['mix', 'Your mix', mixHeadline(m.materials, m.total), m.types[0] ? 'mostly ' + m.types[0].key.toLowerCase() : '']);
    var grid = el('div', 'ccw-day-tiles');
    tiles.forEach(function (t, i) {
      var tile = el('div', 'ccw-day-tile ccw-day-tile-' + i);
      tile.appendChild(el('span', 'ccw-day-tile-label', t[1]));
      tile.appendChild(el('b', null, t[2]));
      if (t[3]) tile.appendChild(el('small', null, t[3]));
      grid.appendChild(tile);
    });
    body.appendChild(grid);

    // every coaster of the day
    var card = el('div', 'ccw-day-card');
    card.appendChild(el('h4', null, 'Your rides'));
    var max = top ? top.rides : 1;
    var ol = el('ol', 'ccw-day-rides');
    m.coasters.forEach(function (e) {
      var li = el('li');
      var name = el('span', 'ccw-day-ride-name');
      var b = el('b', null, e.row.name);
      if (e.isNew && e.row.counts) b.appendChild(el('em', 'ccw-day-new', '#' + e.row.n));
      name.appendChild(b);
      name.appendChild(el('small', null, [e.row.park, e.times.length ? e.times.filter(function (t, i, a) { return a.indexOf(t) === i; }).sort().join(', ') : ''].filter(Boolean).join(' · ')));
      li.appendChild(name);
      var count = el('span', 'ccw-day-ride-count');
      count.style.setProperty('--w', Math.round((e.rides / max) * 100) + '%');
      count.appendChild(el('span', null, e.rides + '×'));
      li.appendChild(count);
      ol.appendChild(li);
    });
    card.appendChild(ol);
    body.appendChild(card);

    if (m.types.length > 1) {
      var mix = el('div', 'ccw-day-card');
      mix.appendChild(el('h4', null, 'Coaster types'));
      mix.appendChild(bars(m.types.slice(0, 6), m.total));
      body.appendChild(mix);
    }

    var more = el('a', 'ccw-day-more', 'Open the full list');
    more.href = '/user/' + uid + '/sequence#' + m.date;
    more.addEventListener('click', function (ev) {
      ev.preventDefault();
      var href = more.getAttribute('href');
      close();
      setTimeout(function () { location.href = href; }, 50);
    });
    body.appendChild(more);
    countUp(sheet);
  }

  function timeSpan(a, b) {
    var x = a.split(':'), y = b.split(':');
    var mins = (+y[0] * 60 + +y[1]) - (+x[0] * 60 + +x[1]);
    if (!(mins > 0)) return '';
    var h = Math.floor(mins / 60), mm = mins % 60;
    return (h ? h + ' h ' : '') + (mm ? mm + ' min' : '');
  }

  function dayPicker(m, uid) {
    var wrap = el('div', 'ccw-day-pick');
    var row = el('div', 'ccw-recap-chips');
    m.days.slice(-14).reverse().forEach(function (d) {
      var b = el('button', 'ccw-recap-chip' + (d.date === m.date ? ' is-current' : ''),
        fmtDate(d.date, { day: 'numeric', month: 'short', year: '2-digit' }));
      b.type = 'button';
      b.addEventListener('click', function () { show('day', uid, d.date); });
      row.appendChild(b);
    });
    wrap.appendChild(row);
    if (m.days.length > 14) {
      var sel = el('select', 'ccw-recap-select');
      sel.setAttribute('aria-label', 'Pick a day');
      sel.appendChild(option('All ride days…', ''));
      m.days.slice().reverse().forEach(function (d) {
        sel.appendChild(option(d.date + ' · ' + plural(d.total, 'ride', 'rides'), d.date));
      });
      sel.addEventListener('change', function () { if (sel.value) show('day', uid, sel.value); });
      wrap.appendChild(sel);
    }
    var cur = row.querySelector('.is-current');
    if (cur) setTimeout(function () { cur.scrollIntoView({ inline: 'center', block: 'nearest' }); }, 0);
    return wrap;
  }

  // ── year slides ───────────────────────────────────────────────────────
  var MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  function monthName(mm, year) {
    return fmtDate(year + '-' + mm + '-15', { month: 'long' });
  }

  function yearSlides(m) {
    var slides = [];
    slides.push(slide('violet', [
      kicker('Your year in coasters'),
      el('p', 'ccw-recap-year', m.year),
      line(m.total ? 'Buckle up. Here’s how it went.' : 'No rides logged this year.'),
    ]));
    if (!m.total) return slides;

    slides.push(slide('pink', [
      kicker('This year you rode'),
      big(m.total, m.total === 1 ? 'ride' : 'rides'),
      line(plural(m.different, 'coaster', 'different coasters') +
        (m.rerides ? ' · ' + plural(m.rerides, 'reride', 'rerides') : '')),
      m.rideDays ? line('across ' + plural(m.rideDays, 'day', 'days') + ' at the parks.') : null,
    ]));

    if (m.newCredits) {
      slides.push(slide('teal', [
        kicker('New credits'),
        big('+' + m.newCredits),
        m.creditTo ? line('From ' + m.creditFrom + ' to ' + m.creditTo + ' on your count.') : null,
        m.firstCredit ? line('First: ' + m.firstCredit.name + ' (' + fmtDate(m.firstCredit.date, { day: 'numeric', month: 'short' }) + ')', 'ccw-recap-small') : null,
        m.lastCredit && m.lastCredit !== m.firstCredit ? line('Latest: ' + m.lastCredit.name + ' (' + fmtDate(m.lastCredit.date, { day: 'numeric', month: 'short' }) + ')', 'ccw-recap-small') : null,
      ]));
    }

    if (m.mostRidden.length) {
      var top = m.mostRidden[0];
      slides.push(slide('orange', [
        kicker('Your number one'),
        title(top.name),
        big(top.count, top.count === 1 ? 'ride' : 'rides'),
        m.mostRidden.length > 1 ? ranked(m.mostRidden.slice(1, 5).map(function (r) {
          return { name: r.name, count: r.count };
        }), 'ride', 'rides') : null,
      ]));
      // continue numbering at 2
      var ol = slides[slides.length - 1].querySelector('ol');
      if (ol) {
        [].forEach.call(ol.querySelectorAll('.ccw-recap-rank-n'), function (n, i) { n.textContent = String(i + 2); });
      }
    }

    if (m.visits) {
      slides.push(slide('blue', [
        kicker('On the road'),
        big(m.parksDistinct || m.visits, (m.parksDistinct || m.visits) === 1 ? 'park' : 'parks'),
        line(plural(m.visits, 'visit', 'visits') + (m.parksFirst ? ', ' + m.parksFirst + ' of them first-timers' : '') + '.'),
        m.countries ? line(plural(m.countries, 'country', 'countries') + (m.countriesNew ? ' (' + m.countriesNew + ' new)' : '') + '.') : null,
        m.mostVisited[0] && m.mostVisited[0].count > 1 ? line('Favourite: ' + m.mostVisited[0].name + ' (' + m.mostVisited[0].count + '×)', 'ccw-recap-small') : null,
      ]));
    }

    if (m.busiest || m.topMonth) {
      var chart = el('div', 'ccw-recap-months');
      var max = Math.max.apply(null, m.months.map(function (x) { return x.count; }).concat([1]));
      MONTHS.forEach(function (mm, i) {
        var hit = m.months.filter(function (x) { return x.key === mm; })[0];
        var col = el('div', 'ccw-recap-month' + (m.topMonth && m.topMonth.month === mm ? ' is-top' : ''));
        col.style.setProperty('--h', (hit ? Math.max(6, Math.round((hit.count / max) * 100)) : 0) + '%');
        col.style.setProperty('--i', i);
        col.appendChild(el('span', 'ccw-recap-month-bar'));
        col.appendChild(el('span', 'ccw-recap-month-label', monthName(mm, m.year).slice(0, 1)));
        col.setAttribute('aria-label', monthName(mm, m.year) + ': ' + (hit ? hit.count : 0) + ' rides');
        chart.appendChild(col);
      });
      slides.push(slide('green', [
        kicker('Peak season'),
        m.topMonth ? title(monthName(m.topMonth.month, m.year)) : null,
        m.topMonth ? line(plural(m.topMonth.rides, 'ride', 'rides') + ' that month.') : null,
        chart,
        m.busiest ? line('Biggest day: ' + fmtDate(m.busiest.date, { day: 'numeric', month: 'long' }) + ', ' + plural(m.busiest.total, 'ride', 'rides') + '.', 'ccw-recap-small') : null,
      ]));
    }

    if (m.newCredits && (m.materials.length || m.types.length)) {
      slides.push(slide('pink', [
        kicker('Your new credits were'),
        title(mixHeadline(m.materials, m.newCredits)),
        bars(m.types.slice(0, 5), m.newCredits),
      ]));
    }

    if (m.milestone) {
      slides.push(slide('gold', [
        kicker('Milestone'),
        big('#' + m.milestone),
        line('You hit credit number ' + m.milestone + ' this year.'),
      ]));
    }
    return slides;
  }

  function yearSummary(m, uid) {
    var grid = statGrid([
      [m.total, 'rides'],
      ['+' + m.newCredits, 'new credits'],
      [m.parksDistinct || m.visits || '–', 'parks'],
      [m.rideDays, 'ride days'],
    ]);
    var wrap = el('div', 'ccw-recap-pick');
    wrap.appendChild(el('p', 'ccw-recap-pick-label', 'Other years'));
    var row = el('div', 'ccw-recap-chips');
    m.years.slice().reverse().forEach(function (y) {
      var b = el('button', 'ccw-recap-chip' + (y === m.year ? ' is-current' : ''), y);
      b.type = 'button';
      b.addEventListener('click', function (ev) { ev.stopPropagation(); show('year', uid, y); });
      row.appendChild(b);
    });
    wrap.appendChild(row);
    return summarySlide(m.year + ' wrapped', plural(m.total, 'ride', 'rides') + ' · ' + plural(m.different, 'coaster', 'coasters'), grid, wrap,
      '/user/' + uid + '/summaries/' + m.year);
  }

  function statGrid(cells) {
    var g = el('div', 'ccw-recap-grid');
    cells.forEach(function (c, i) {
      var cell = el('div', 'ccw-recap-cell');
      cell.style.setProperty('--i', i);
      cell.appendChild(el('b', null, String(c[0])));
      cell.appendChild(el('span', null, c[1]));
      g.appendChild(cell);
    });
    return g;
  }

  function summarySlide(head, sub, grid, picker, moreHref) {
    var s = slide('summary', [
      kicker('Recap'),
      title(head),
      line(sub, 'ccw-recap-small'),
      grid,
      picker,
    ]);
    s.classList.add('ccw-recap-last');
    if (moreHref) {
      var a = el('a', 'ccw-recap-link', 'Open the full list');
      a.href = moreHref;
      a.addEventListener('click', function (ev) {
        ev.stopPropagation();
        ev.preventDefault();
        // leave the sheet's history entry first, then navigate
        close();
        setTimeout(function () { location.href = moreHref; }, 50);
      });
      s.querySelector('.ccw-recap-inner').appendChild(a);
    }
    return s;
  }

  function countUp(scope) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    scope.querySelectorAll('.ccw-recap-num').forEach(function (n) {
      var raw = n.getAttribute('data-count') || '';
      var target = parseInt(raw.replace(/\D/g, ''), 10);
      var prefix = raw.replace(/\d.*$/, '');
      if (!(target > 3)) return;
      var t0 = performance.now(), dur = Math.min(1200, 400 + target * 4);
      (function tick(t) {
        var p = Math.min(1, (t - t0) / dur);
        n.textContent = prefix + Math.round(target * (1 - Math.pow(1 - p, 3)));
        if (p < 1 && sheet) requestAnimationFrame(tick);
      })(t0);
    });
  }

  // ── story player ──────────────────────────────────────────────────────
  function renderStory(slides) {
    sheet.textContent = '';
    var bar = el('div', 'ccw-recap-progress');
    var segs = slides.map(function () {
      var s = el('span');
      s.appendChild(el('i'));
      bar.appendChild(s);
      return s;
    });
    var stage = el('div', 'ccw-recap-stage');
    slides.forEach(function (s) { stage.appendChild(s); });
    var hint = el('p', 'ccw-recap-hint', 'Tap to continue');
    sheet.appendChild(stage);
    sheet.appendChild(bar);
    sheet.appendChild(closeButton());
    if (slides.length > 1) sheet.appendChild(hint);

    var i = -1;
    function go(k) {
      if (k < 0 || k >= slides.length || k === i) return;
      var back = k < i;
      if (slides[i]) slides[i].classList.remove('is-active');
      i = k;
      slides[i].classList.toggle('from-left', back);
      slides[i].classList.add('is-active');
      segs.forEach(function (s, j) { s.className = j < i ? 'done' : j === i ? 'now' : ''; });
      sheet.className = 'ccw-recap ccw-story theme-' + (slides[i].className.match(/ccw-recap-(violet|pink|orange|teal|gold|blue|green|brand|summary)/) || [])[1];
      if (i > 0) hint.classList.add('gone');
      countUp(slides[i]);
      slides[i].setAttribute('aria-hidden', 'false');
      slides.forEach(function (s, j) { if (j !== i) s.setAttribute('aria-hidden', 'true'); });
    }
    stage.addEventListener('click', function (ev) {
      if (ev.target.closest('button, a, select, input')) return;
      var x = ev.clientX / window.innerWidth;
      go(x < 0.3 ? i - 1 : i + 1);
    });
    sheet.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowRight') go(i + 1);
      else if (ev.key === 'ArrowLeft') go(i - 1);
      else if (ev.key === 'Escape') close();
    });
    sheet.tabIndex = -1;
    sheet.focus();
    go(0);
  }

  // ── menu entry ────────────────────────────────────────────────────────
  // A "Recaps" row in the profile menu (above the site's "My yearly
  // summaries"; signed in only, since that link only exists then) that
  // unfolds into a small submenu: Day recap, Year recap.
  var CHEVRON = '<path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';

  function addMenuEntries() {
    var anchor = document.querySelector('#submenu_container div.menu:not([data-ccw-early]) a[href*="/user/"][href$="/summaries"]');
    if (!anchor) return false;
    if (anchor.parentNode.querySelector('.ccw-menu-recaps')) return true;

    var sub = el('div', 'ccw-menu-sub');
    sub.id = 'ccw-menu-recaps-sub';
    function entry(label, kind) {
      var a = el('a', 'ccw-menu-recap', label);
      a.href = '#' + kind + '-recap';
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        open(kind);
      });
      return a;
    }
    sub.appendChild(entry('Day recap', 'day'));
    sub.appendChild(entry('Year recap', 'year'));

    var toggle = el('a', 'ccw-menu-recaps', 'Recaps');
    toggle.href = '#recaps';
    toggle.setAttribute('role', 'button');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', sub.id);
    toggle.appendChild(svg(CHEVRON, 'ccw-menu-chevron'));
    toggle.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var openNow = !sub.classList.contains('is-open');
      sub.classList.toggle('is-open', openNow);
      toggle.setAttribute('aria-expanded', String(openNow));
    });

    anchor.parentNode.insertBefore(toggle, anchor);
    anchor.parentNode.insertBefore(sub, anchor);
    return true;
  }


  // ── notifications (app only: window.CCWNative from MainActivity) ──────
  // Day recap: after 20:00 on a day you logged rides. Known right away when
  // you log a credit or reride in the app (the site's own count requests),
  // and checked at most hourly against your ride statistics otherwise.
  // Year recap: from 1 December (or the first launch after it).
  var native = window.CCWNative;
  var DAY_HOUR = 20;
  var YEAR_HOUR = 18;

  function scheduleDay(rides) {
    if (!native) return;
    var now = new Date();
    var at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), DAY_HOUR, 0, 0);
    if (now >= at) {
      // Already evening: a little later, but not past midnight.
      at = new Date(now.getTime() + 15 * 60 * 1000);
      if (at.getDate() !== now.getDate()) return;
    }
    var text = rides
      ? plural(rides, 'ride', 'rides') + ' today. See your ride of the day, new credits and more.'
      : 'See how your day went: your rides, ride of the day and new credits.';
    try {
      native.scheduleRecap('day', at.getTime(), 'Your day recap is ready', text);
      CCW.settings.set('recap:dayScheduled', today());
    } catch (e) { CCW.log('schedule day recap failed', e); }
  }

  function planYear(uid) {
    if (!native) return;
    var now = new Date();
    var y = now.getFullYear();
    var at = new Date(y, 11, 1, YEAR_HOUR, 0, 0).getTime();
    var title = 'Your ' + y + ' in coasters';
    var text = 'Your year recap is here: rides, new credits, your number one and more.';
    try {
      if (now.getTime() < at) {
        native.scheduleRecap('year', at, title, text);
        CCW.settings.set('recap:yearAt', String(at));
        return;
      }
      if (CCW.settings.get('recap:yearDone') === String(y)) return;
      CCW.settings.set('recap:yearDone', String(y));
      if (CCW.settings.get('recap:yearAt') === String(at)) return; // went off on 1 December
      // First launch since 1 December: only if there's something to show.
      loadDays(uid).then(function (days) {
        var rides = days.filter(function (d) { return d.date.slice(0, 4) === String(y); });
        if (rides.length) native.scheduleRecap('year', Date.now() + 60 * 1000, title, text);
      });
    } catch (e) { CCW.log('plan year recap failed', e); }
  }

  function checkToday(uid) {
    var last = +CCW.settings.get('recap:dayCheck', '0');
    if (Date.now() - last < 60 * 60 * 1000) return;
    CCW.settings.set('recap:dayCheck', String(Date.now()));
    loadDays(uid).then(function (days) {
      var t = today();
      var hit = days.filter(function (d) { return d.date === t; })[0];
      if (hit) scheduleDay(hit.total);
    }).catch(function (e) { CCW.log('day check failed', e); });
  }

  // The site logs rides with $.post('…/get/count', {command: 'add' | 'add_reride', …}).
  function watchLogging() {
    var $ = window.jQuery;
    if (!$ || !$.fn) return;
    $(document).ajaxSuccess(function (ev, xhr, opts) {
      var url = String(opts && opts.url || '');
      var data = String(opts && opts.data || '');
      if (!/\/get\/count\b/.test(url)) return;
      if (!/(^|&)command=(add|add_reride)(&|$)/.test(data)) return;
      // Only rides dated today (a past date is a late log, not a park day).
      var m = /(?:^|&)date=([^&]*)/.exec(data);
      var date = m ? decodeURIComponent(m[1]) : '';
      if (date && date !== 'now' && date !== 'today' && date !== today()) return;
      scheduleDay(0);
    });
  }

  function checkLaunch() {
    if (!native || !native.takeLaunchRecap) return;
    var kind = native.takeLaunchRecap();
    if (kind !== 'day' && kind !== 'year') return;
    var tries = 0;
    (function go() {
      if (userId()) {
        if (sheet) close();
        setTimeout(function () { open(kind); }, sheet ? 300 : 0);
      } else if (++tries < 40) {
        setTimeout(go, 250);
      }
    })();
  }

  if (native) {
    checkLaunch();
    watchLogging();
    var uidNow = userId();
    if (uidNow) {
      planYear(uidNow);
      checkToday(uidNow);
    }
  }

  if (!addMenuEntries()) {
    var mo = new MutationObserver(function () { if (addMenuEntries()) mo.disconnect(); });
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 10000);
  }
});
