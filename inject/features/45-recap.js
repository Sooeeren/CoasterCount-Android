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
//  - /user/ID/ridden            every ridden coaster by country and park, with
//                               the same credit cell as the sequence.
// The statistics, sequence and summary pages are limited to Coaster-Count
// TOTAL!. When the statistics show nothing, the same numbers are worked out
// from the ridden coasters and the reride dates (deriveDays, deriveSummary).
// The user id comes from the profile menu's links: USER_ID is 0 on cached
// pages (see AGENTS.md).
//
// UI: a full-screen sheet on its own history entry (Android back closes it);
// its contents come from 46-recap-ui.js. Styles: inject/styles/62-recap.css.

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
      if (!r.ok) {
        var e = new Error(path + ' answered ' + r.status);
        e.locked = r.status === 403;
        throw e;
      }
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
  // Without access to that page they're derived; `quick` then skips the reride
  // popups (one request per coaster), for checks in the background.
  function loadDays(uid, quick) {
    return loadStatDays(uid).catch(function (e) {
      if (e.locked) return [];
      throw e;
    }).then(function (days) { return days.length ? days : deriveDays(uid, quick); });
  }
  function loadStatDays(uid) {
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
      var row = parseCoaster(tr);
      row.n = num(text(tr.querySelector('td.number')));
      row.park = parkName;
      row.parkId = parkInfo ? parkInfo.getAttribute('data-id') : '';
      row.country = flag ? flag.getAttribute('data-bubble') : '';
      row.city = text(city);
      row.counts = row.counts && row.n > 0; // duplicates have no number
      out.push(row);
    });
    return out;
  }

  // The cells the sequence and the ridden coasters have in common.
  function parseCoaster(tr) {
    var credit = tr.querySelector('td.credit');
    var dateText = credit ? credit.getAttribute('data-sort-value') || '' : '';
    var tags = [].map.call(tr.querySelectorAll('a[href*="/page/tutorial#"]'), function (a) {
      return decodeURIComponent(a.getAttribute('href').split('#')[1] || '');
    }).filter(Boolean);
    return {
      id: tr.getAttribute('data-coaster-id'),
      name: text(tr.querySelector('.coaster_row .break_all')),
      date: /^\d{4}-\d{2}-\d{2}$/.test(dateText) ? dateText : '',
      year: (/^(\d{4})/.exec(dateText) || [])[1] || '',
      sort: dateText,
      time: text(credit && credit.querySelector('.count_date .color_grey')),
      rerides: num(text(credit && credit.querySelector('.count_rerides'))),
      tags: tags,
      counts: / _credit_ /.test(' ' + tr.className + ' '),
    };
  }

  // ridden → same rows as parseSequence. Country and park are heading rows
  // above their coasters. There are no credit numbers: they're counted by date,
  // so the order within one day is a guess (.guessed: don't show it per coaster).
  function parseRidden(doc) {
    var out = [], copies = [], country = '', park = '', parkId = '', city = '';
    [].forEach.call(doc.querySelectorAll('#table_coasters tr'), function (tr) {
      if (tr.hasAttribute('data-coaster-id')) {
        var row = parseCoaster(tr);
        row.park = park;
        row.parkId = parkId;
        row.country = country;
        row.city = city;
        row.guessed = true;
        // "2 /7": you rode 2 of the 7 versions of this coaster
        var dup = /(\d+)\s*\/\s*(\d+)/.exec(text(tr.querySelector('[data-sub="duplicates"]')));
        if (dup && +dup[1] > 1) copies.push({ row: row, ridden: +dup[1], of: dup[2] });
        out.push(row);
        return;
      }
      var h = tr.querySelector('h3');
      if (!h) return;
      if (!tr.hasAttribute('data-park-id')) {
        country = text(h);
        return;
      }
      parkId = tr.getAttribute('data-park-id');
      var before = '', after = '', info = h.querySelector('[data-popup="park"]');
      for (var c = h.firstChild, seen = false; c; c = c.nextSibling) {
        if (c === info) seen = true;
        else if (seen) after += c.textContent;
        else before += c.textContent;
      }
      park = before.replace(/\s+/g, ' ').trim();
      city = after.replace(/\s+/g, ' ').replace(/^\s*-\s*/, '').trim();
    });
    function byDate(a, b) {
      var x = a.sort + ' ' + a.time, y = b.sort + ' ' + b.time;
      return x < y ? -1 : x > y ? 1 : 0;
    }
    dropCopies(copies, byDate);
    var n = 0;
    out.slice().sort(byDate).forEach(function (row) { row.n = row.counts ? ++n : 0; });
    return out;
  }

  // Versions of one coaster count as one credit: the first one ridden. The page
  // doesn't say which rows belong together, so match them by "2 /7" and then by
  // name without the years; for the rest at least the number of credits is right.
  function dropCopies(copies, byDate) {
    function group(list, key) {
      var m = {};
      list.forEach(function (x) { var k = key(x); (m[k] = m[k] || []).push(x); });
      return Object.keys(m).map(function (k) { return m[k]; });
    }
    function keepFirst(list, keep) {
      list.map(function (x) { return x.row; }).sort(byDate).slice(keep).forEach(function (r) { r.counts = false; });
    }
    group(copies, function (x) { return x.ridden + '/' + x.of; }).forEach(function (same) {
      var size = same[0].ridden, rest = [];
      if (same.length <= size) return keepFirst(same, 1);
      group(same, function (x) { return x.row.name.replace(/\s*\(.*?\)/g, ''); }).forEach(function (g) {
        if (g.length === size) keepFirst(g, 1);
        else rest = rest.concat(g);
      });
      if (rest.length) keepFirst(rest, Math.ceil(rest.length / size));
    });
  }

  // The sequence page is big (~3 KB per credit); keep a parsed copy and only
  // refetch when the ride totals changed or it's older than SEQ_TTL.
  function loadSequence(uid, days) {
    var sig = days.length + ':' + days.reduce(function (s, d) { return s + d.total; }, 0);
    var cached = load('seq:' + uid);
    if (cached && cached.sig === sig && Date.now() - cached.at < SEQ_TTL * 6 * 24) return Promise.resolve(cached.rows);
    return fetchCoasters(uid, 'sequence', parseSequence).then(function (rows) {
      store('seq:' + uid, { sig: sig, at: Date.now(), rows: rows });
      return rows;
    });
  }
  function fetchCoasters(uid, page, parse) {
    return fetchDoc('/user/' + uid + '/' + page).then(function (doc) {
      // Error and login pages also answer 200: never take those for "no credits".
      if (!doc.querySelector('#table_coasters')) {
        var e = new Error('no coaster table in ' + page);
        e.locked = true;
        throw e;
      }
      return parse(doc);
    });
  }

  // One coaster's rerides → [{date, qty, times: ['HH:MM', …]}]
  function loadRerides(row) {
    var cached = load('rr:' + row.id);
    if (cached && cached.count === row.rerides) return Promise.resolve(cached.list);
    return fetchDoc('/get/count/' + row.id + '/rerides?').then(function (doc) {
      var list = [];
      var trs = doc.querySelectorAll('#popup_content > section > table > tbody > tr, section > table > tbody > tr');
      if (!trs.length) throw new Error('no rerides listed for ' + row.id);
      [].forEach.call(trs, function (tr) {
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

  // Reride lists by coaster id; `failed` counts the ones that didn't load.
  function loadAllRerides(seq) {
    var rows = seq.filter(function (r) { return r.rerides > 0; });
    return limit(rows, 3, loadRerides).then(function (lists) {
      var map = {}, failed = 0;
      rows.forEach(function (r, i) { if (lists[i]) map[r.id] = lists[i]; else failed++; });
      return { map: map, failed: failed };
    });
  }

  // ── without the statistics pages ──────────────────────────────────────
  // Every known ride → [{row, id, date, year, rides, isNew}]
  function allRides(seq, rerideMap) {
    var out = [];
    seq.forEach(function (r) {
      out.push({ row: r, id: r.id, date: r.date, year: r.year, rides: 1, isNew: true });
      (rerideMap[r.id] || []).forEach(function (x) {
        out.push({ row: r, id: r.id, date: x.date, year: x.date.slice(0, 4), rides: x.qty, isNew: false });
      });
    });
    return out;
  }
  function rideTotals(rides) {
    var t = { total: 0, rerides: 0, different: 0, newCoasters: 0, newCredits: 0 };
    var ids = {};
    rides.forEach(function (x) {
      t.total += x.rides;
      if (!x.isNew) t.rerides += x.rides;
      else { t.newCoasters++; if (x.row.counts) t.newCredits++; }
      ids[x.id] = 1;
    });
    t.different = Object.keys(ids).length;
    return t;
  }

  // Same shape as loadStatDays, plus .derived and .partial (rerides missing).
  function deriveDays(uid, quick) {
    return fetchCoasters(uid, 'ridden', parseRidden).then(function (seq) {
      return (quick ? Promise.resolve({ map: {}, failed: 0 }) : loadAllRerides(seq)).then(function (rr) {
        var byDate = {};
        allRides(seq, rr.map).forEach(function (x) {
          if (x.date) (byDate[x.date] = byDate[x.date] || []).push(x);
        });
        var days = Object.keys(byDate).sort().map(function (date) {
          var d = rideTotals(byDate[date]);
          d.date = date;
          return d;
        });
        days.derived = true;
        days.partial = rr.failed > 0;
        days.seq = seq; // stands in for the sequence
        return days;
      });
    }, function (e) {
      if (e.locked) return [];
      throw e;
    });
  }

  // Same shape as parseSummary. Visits and first visits stay 0 (hidden): the
  // site keeps its own visit records, which the ride dates don't match.
  function deriveSummary(year, seq, rerideMap) {
    var rides = allRides(seq, rerideMap).filter(function (x) { return x.year === year; });
    var s = rideTotals(rides);
    s.mostRidden = tally(rides, function (x) { return x.id; }).filter(function (t) {
      return t.count > 1; // like the site's list
    }).map(function (t) {
      return { name: t.items[0].row.name, id: t.key, count: t.count };
    });
    s.parksDistinct = tally(rides, function (x) { return x.row.parkId; }).length;
    s.countries = tally(rides, function (x) { return x.row.country; }).length;
    s.visits = s.parksFirst = s.countriesNew = 0;
    s.mostVisited = [];
    return s;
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
      mostRidden: summary.mostRidden.slice(0, 5).map(function (r) {
        var row = seq.filter(function (x) { return x.id === r.id; })[0];
        return { name: r.name, id: r.id, count: r.count, park: row ? row.park : '' };
      }),
      creditCountries: tally(items, function (x) { return x.row.country; }),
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
  function sequenceFor(uid, days) {
    return days.seq ? Promise.resolve(days.seq) : loadSequence(uid, days);
  }

  function getDay(uid, date) {
    return loadDays(uid).then(function (days) {
      if (!days.length) return { empty: true, days: days };
      if (!date) {
        var t = today();
        date = days.some(function (d) { return d.date === t; }) ? t : days[days.length - 1].date;
      }
      return sequenceFor(uid, days).then(function (seq) {
        return loadAllRerides(seq).then(function (rr) {
          var stats = days.filter(function (d) { return d.date === date; })[0] || null;
          var model = buildDay(date, stats, seq, rr.map);
          model.days = days;
          model.partial = !!days.partial;
          model.derived = !!days.derived;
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
        fetchDoc('/user/' + uid + '/summaries/' + year).then(parseSummary, function (e) {
          if (e.locked) return null;
          throw e;
        }),
        sequenceFor(uid, days),
      ]).then(function (r) {
        function build(summary, partial) {
          var model = buildYear(year, summary, days, r[1]);
          model.years = list;
          model.partial = partial;
          return model;
        }
        if (r[0] && r[0].total) return build(r[0], false);
        return loadAllRerides(r[1]).then(function (rr) {
          return build(deriveSummary(year, r[1], rr.map), rr.failed > 0);
        });
      });
    });
  }

  CCW.recap = { getDay: getDay, getYear: getYear, userId: userId, open: open, checkLaunch: checkLaunch };

  // ── UI shell ──────────────────────────────────────────────────────────
  // The sheet and its history entry live here; what goes in it is drawn by
  // 46-recap-ui.js (CCW.recapUI) and saved as an image by 47-recap-image.js.
  var sheet = null;

  function open(kind, arg) {
    var uid = userId();
    if (!uid || sheet || !CCW.recapUI) return;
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

  function context(kind, uid) {
    return {
      kind: kind,
      sheet: sheet,
      uid: uid,
      close: close,
      show: function (k, a) { show(k, uid, a); },
      isOpen: function () { return !!sheet; },
      today: today,
      fmtDate: fmtDate,
      plural: plural,
      option: option,
      el: el,
      svg: svg,
    };
  }

  function show(kind, uid, arg) {
    var ui = CCW.recapUI;
    var ctx = context(kind, uid);
    sheet.textContent = '';
    sheet.className = 'ccw-recap ccw-recap-' + kind;
    ui.loading(ctx);
    var p = kind === 'year' ? getYear(uid, arg) : getDay(uid, arg);
    p.then(function (model) {
      if (!sheet) return;
      sheet.textContent = '';
      if (kind === 'year') ui.year(model, ctx);
      else ui.day(model, ctx);
    }).catch(function (e) {
      CCW.log('recap failed', e);
      if (!sheet) return;
      sheet.textContent = '';
      ui.error(ctx, function () { show(kind, uid, arg); });
    });
  }

  function close() {
    if (sheet && history.state && history.state.ccwRecap) history.back();
    else onPop();
  }

  function onPop() {
    window.removeEventListener('popstate', onPop);
    if (!sheet) return;
    if (sheet.__ccwCleanup) sheet.__ccwCleanup();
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
      loadDays(uid, true).then(function (days) {
        var rides = days.filter(function (d) { return d.date.slice(0, 4) === String(y); });
        if (rides.length) native.scheduleRecap('year', Date.now() + 60 * 1000, title, text);
      }).catch(function (e) { CCW.log('year check failed', e); });
    } catch (e) { CCW.log('plan year recap failed', e); }
  }

  function checkToday(uid) {
    var last = +CCW.settings.get('recap:dayCheck', '0');
    if (Date.now() - last < 60 * 60 * 1000) return;
    CCW.settings.set('recap:dayCheck', String(Date.now()));
    loadDays(uid, true).then(function (days) {
      var t = today();
      var hit = days.filter(function (d) { return d.date === t; })[0];
      if (hit) scheduleDay(days.derived ? 0 : hit.total); // derived: rerides not counted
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
    mo.observe(document.getElementById('submenu_container') || document.body, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 10000);
  }
});
