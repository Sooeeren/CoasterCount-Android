// Recap screens (data and the sheet: 45-recap.js; images: 47-recap-image.js).
//
//  - Day: one scrollable page. A full-bleed hero with the day's total, the
//    ride of the day as a sticker, your hours on the rails, the steel/wood
//    mix as one bar, and the day as a timeline along a track.
//  - Year: a story you tap through (or let run): bold colour fields, giant
//    type, a coaster track as the recurring motif, and a poster to finish,
//    which can be saved or shared as an image.
// Styles: inject/styles/62-recap.css. Everything here is top-level (not a
// CCW.feature), so CCW.recapUI exists before the recap feature runs.

(function () {
  var ICON = {
    close: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
    share: '<path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
    save: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/>',
  };
  // A coaster's profile: lift hill, drop, camelback, a little hop.
  var TRACK = 'M-20 170 L40 170 C70 170 80 40 120 40 C150 40 160 190 200 190 C240 190 245 90 280 90 C310 90 320 150 350 150 C375 150 385 120 420 120';

  function trackSvg(ctx, cls) {
    var s = ctx.svg('', 'ccw-track ' + (cls || ''));
    s.setAttribute('viewBox', '0 0 400 220');
    s.setAttribute('preserveAspectRatio', 'none');
    s.innerHTML =
      '<path class="ccw-track-rail" d="' + TRACK + '" pathLength="1"/>' +
      '<path class="ccw-track-ties" d="' + TRACK + '"/>';
    return s;
  }

  function marquee(ctx, word, cls) {
    var band = ctx.el('div', 'ccw-marquee ' + (cls || ''));
    band.setAttribute('aria-hidden', 'true');
    var inner = ctx.el('div', 'ccw-marquee-inner');
    var t = '';
    for (var i = 0; i < 8; i++) t += word + ' • ';
    inner.appendChild(ctx.el('span', null, t));
    inner.appendChild(ctx.el('span', null, t));
    band.appendChild(inner);
    return band;
  }

  function sticker(ctx, big, small, cls) {
    var s = ctx.el('div', 'ccw-sticker ' + (cls || ''));
    s.appendChild(ctx.el('b', null, big));
    if (small) s.appendChild(ctx.el('span', null, small));
    return s;
  }

  function iconButton(ctx, icon, label, cls, onClick) {
    var b = ctx.el('button', cls);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.appendChild(ctx.svg(ICON[icon]));
    b.addEventListener('click', function (ev) { ev.stopPropagation(); onClick(ev); });
    return b;
  }

  function textButton(ctx, icon, label, cls, onClick) {
    var b = ctx.el('button', cls);
    b.type = 'button';
    if (icon) b.appendChild(ctx.svg(ICON[icon]));
    b.appendChild(ctx.el('span', null, label));
    b.addEventListener('click', function (ev) { ev.stopPropagation(); onClick(b); });
    return b;
  }

  // Save / share buttons for a recap image.
  function imageActions(ctx, make, name, cls) {
    var row = ctx.el('div', 'ccw-rc-actions ' + (cls || ''));
    var status = ctx.el('p', 'ccw-rc-status');
    status.setAttribute('role', 'status');
    function run(btn, how) {
      if (!CCW.recapImage) return;
      btn.disabled = true;
      status.textContent = how === 'save' ? 'Saving…' : 'Preparing…';
      make().then(function (canvas) {
        return CCW.recapImage[how](canvas, name);
      }).then(function (msg) {
        status.textContent = msg || '';
      }).catch(function (e) {
        CCW.log('recap image failed', e);
        status.textContent = "Couldn't create the image.";
      }).then(function () { btn.disabled = false; });
    }
    row.appendChild(textButton(ctx, 'save', 'Save image', 'ccw-rc-btn ccw-rc-btn-primary', function (b) { run(b, 'save'); }));
    row.appendChild(textButton(ctx, 'share', 'Share', 'ccw-rc-btn', function (b) { run(b, 'share'); }));
    var wrap = ctx.el('div', 'ccw-rc-actions-wrap');
    wrap.appendChild(row);
    wrap.appendChild(status);
    return wrap;
  }

  function countUp(scope, isOpen) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    scope.querySelectorAll('[data-count]').forEach(function (n) {
      var raw = n.getAttribute('data-count') || '';
      var target = parseInt(raw.replace(/\D/g, ''), 10);
      var prefix = raw.replace(/\d.*$/, '');
      if (!(target > 3)) return;
      var t0 = performance.now(), dur = Math.min(1400, 500 + target * 4);
      (function tick(t) {
        var p = Math.min(1, (t - t0) / dur);
        n.textContent = prefix + Math.round(target * (1 - Math.pow(1 - p, 3)));
        if (p < 1 && isOpen()) requestAnimationFrame(tick);
      })(t0);
    });
  }

  function counter(ctx, value, cls) {
    var b = ctx.el('b', cls, String(value));
    b.setAttribute('data-count', String(value));
    return b;
  }

  // A giant number that always fits the width (4+ characters shrink).
  function giant(ctx, value) {
    var p = ctx.el('p', 'ccw-rc-giant');
    var len = String(value).length;
    if (len > 3) p.style.fontSize = 'min(200px, ' + (112 / len).toFixed(1) + 'vw)';
    p.appendChild(counter(ctx, value));
    return p;
  }

  // ── words ─────────────────────────────────────────────────────────────
  function mixHeadline(materials, total) {
    if (!materials.length || !total) return 'A bit of everything';
    var top = materials[0];
    var share = Math.round((top.count / total) * 100);
    if (share >= 100) return 'All ' + top.key.toLowerCase();
    return share + '% ' + top.key.toLowerCase();
  }

  function timeSpan(a, b) {
    var x = a.split(':'), y = b.split(':');
    var mins = (+y[0] * 60 + +y[1]) - (+x[0] * 60 + +x[1]);
    if (!(mins > 0)) return '';
    var h = Math.floor(mins / 60), mm = mins % 60;
    return (h ? h + ' h ' : '') + (mm ? mm + ' min' : '');
  }

  // A playful label for the year, from what stood out.
  function persona(m) {
    var wood = m.materials.filter(function (x) { return x.key === 'Wood'; })[0];
    var woodShare = wood && m.newCredits ? wood.count / m.newCredits : 0;
    var flips = m.types.filter(function (x) { return /invert|flying|wing|dive|floorless|suspended/i.test(x.key); })
      .reduce(function (s, x) { return s + x.count; }, 0);
    if (m.countries >= 4) return { name: 'The Globetrotter', text: m.countries + ' countries in one year. Your passport is a ride log.' };
    if (m.busiest && m.busiest.total >= 20) return { name: 'The Marathoner', text: m.busiest.total + ' rides in a single day. Queue lines fear you.' };
    if (m.total && m.newCredits / m.total >= 0.7) return { name: 'The Credit Hunter', text: 'Almost every ride was a new one. The count comes first.' };
    if (m.total && m.rerides / m.total >= 0.5) return { name: 'The Re-Rider', text: 'You find a favourite and ride it again. And again.' };
    if (woodShare >= 0.3) return { name: 'The Woodie Lover', text: 'Airtime and splinters: wood was ' + Math.round(woodShare * 100) + '% of your new credits.' };
    if (m.newCredits && flips / m.newCredits >= 0.25) return { name: 'The Upside-Downer', text: 'Inverted, flying, wing: you like your coasters with a view of the sky below.' };
    return { name: 'The Thrill Seeker', text: plural(m.total, 'ride', 'rides') + ', ' + plural(m.parksDistinct || m.visits, 'park', 'parks') + '. Steady and fearless.' };
  }
  var PARTIAL = 'Some rerides couldn’t be loaded and are missing here.';
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // ── loading / error ───────────────────────────────────────────────────
  function loading(ctx) {
    var s = ctx.sheet;
    if (ctx.kind === 'year') {
      s.classList.add('ccw-rc-theme-intro');
      var box = ctx.el('div', 'ccw-rc-wait');
      box.appendChild(trackSvg(ctx, 'ccw-track-draw ccw-track-loop'));
      box.appendChild(ctx.el('p', 'ccw-rc-kicker', 'Year recap'));
      box.appendChild(ctx.el('p', 'ccw-rc-wait-text', 'Counting your rides…'));
      s.appendChild(box);
      s.appendChild(iconButton(ctx, 'close', 'Close', 'ccw-rc-close', ctx.close));
    } else {
      s.appendChild(dayBar(ctx, null));
      var w = ctx.el('div', 'ccw-dy-wait');
      w.appendChild(trackSvg(ctx, 'ccw-track-draw ccw-track-loop'));
      w.appendChild(ctx.el('p', null, 'Counting your rides…'));
      s.appendChild(w);
    }
  }

  function error(ctx, retry) {
    var s = ctx.sheet;
    var box = ctx.el('div', 'ccw-rc-wait');
    box.appendChild(ctx.el('p', 'ccw-rc-kicker', 'Recap'));
    box.appendChild(ctx.el('h2', 'ccw-rc-wait-text', "Couldn't load your rides"));
    box.appendChild(ctx.el('p', 'ccw-rc-small', 'Check your connection and try again.'));
    box.appendChild(textButton(ctx, null, 'Try again', 'ccw-rc-btn ccw-rc-btn-primary', retry));
    if (ctx.kind === 'year') {
      s.classList.add('ccw-rc-theme-intro');
      s.appendChild(box);
      s.appendChild(iconButton(ctx, 'close', 'Close', 'ccw-rc-close', ctx.close));
    } else {
      s.appendChild(dayBar(ctx, null));
      box.className = 'ccw-dy-wait';
      s.appendChild(box);
    }
  }

  // ── day page ──────────────────────────────────────────────────────────
  function dayBar(ctx, onShare) {
    var bar = ctx.el('div', 'ccw-dy-bar');
    bar.appendChild(ctx.el('h2', null, 'Day recap'));
    var right = ctx.el('div', 'ccw-dy-bar-actions');
    if (onShare) right.appendChild(iconButton(ctx, 'share', 'Share as image', 'ccw-dy-icon', onShare));
    right.appendChild(iconButton(ctx, 'close', 'Close', 'ccw-dy-icon', ctx.close));
    bar.appendChild(right);
    return bar;
  }

  function dayPicker(m, ctx) {
    var wrap = ctx.el('div', 'ccw-dy-pick');
    var row = ctx.el('div', 'ccw-dy-chips');
    m.days.slice(-21).reverse().forEach(function (d) {
      var b = ctx.el('button', 'ccw-dy-chip' + (d.date === m.date ? ' is-current' : ''));
      b.type = 'button';
      b.appendChild(ctx.el('b', null, ctx.fmtDate(d.date, { day: 'numeric' })));
      b.appendChild(ctx.el('span', null, ctx.fmtDate(d.date, { month: 'short', year: '2-digit' })));
      b.setAttribute('aria-label', ctx.fmtDate(d.date, { day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + plural(d.total, 'ride', 'rides'));
      b.addEventListener('click', function () { ctx.show('day', d.date); });
      row.appendChild(b);
    });
    wrap.appendChild(row);
    if (m.days.length > 21) {
      var sel = ctx.el('select', 'ccw-dy-select');
      sel.setAttribute('aria-label', 'Pick a day');
      sel.appendChild(ctx.option('All ride days…', ''));
      m.days.slice().reverse().forEach(function (d) {
        sel.appendChild(ctx.option(d.date + ' · ' + plural(d.total, 'ride', 'rides'), d.date));
      });
      sel.addEventListener('change', function () { if (sel.value) ctx.show('day', sel.value); });
      wrap.appendChild(sel);
    }
    var cur = row.querySelector('.is-current');
    if (cur) setTimeout(function () { cur.scrollIntoView({ inline: 'center', block: 'nearest' }); }, 0);
    return wrap;
  }

  function day(m, ctx) {
    var s = ctx.sheet;
    var name = 'coaster-day-' + m.date;
    function share() {
      CCW.recapImage.day(m, ctx).then(function (c) { return CCW.recapImage.share(c, name); })
        .catch(function (e) { CCW.log('recap share failed', e); });
    }
    s.appendChild(dayBar(ctx, m.total && CCW.recapImage ? share : null));
    var body = ctx.el('div', 'ccw-dy-body');
    s.appendChild(body);
    if (m.empty) {
      var none = ctx.el('div', 'ccw-dy-empty');
      none.appendChild(trackSvg(ctx, 'ccw-track-flat'));
      none.appendChild(ctx.el('h3', null, 'No ride days found'));
      none.appendChild(ctx.el('p', null, 'Recaps are made from rides logged with a date, and none were found in your account.'));
      body.appendChild(none);
      return;
    }
    body.appendChild(dayPicker(m, ctx));

    if (!m.total) {
      var empty = ctx.el('div', 'ccw-dy-empty');
      empty.appendChild(trackSvg(ctx, 'ccw-track-flat'));
      empty.appendChild(ctx.el('h3', null, 'No rides on ' + ctx.fmtDate(m.date, { weekday: 'long', day: 'numeric', month: 'long' })));
      empty.appendChild(ctx.el('p', null, 'Nothing was logged that day, so there’s nothing to recap.'));
      var last = m.days && m.days[m.days.length - 1];
      if (last) empty.appendChild(textButton(ctx, null, 'Show ' + ctx.fmtDate(last.date, { day: 'numeric', month: 'long' }), 'ccw-rc-btn ccw-rc-btn-primary', function () { ctx.show('day', last.date); }));
      body.appendChild(empty);
      return;
    }

    // hero
    var parks = m.parks.map(function (p) { return p.key; });
    var hero = ctx.el('div', 'ccw-dy-hero'); // not <header>: the site styles those
    hero.appendChild(ctx.el('p', 'ccw-dy-ghost', ctx.fmtDate(m.date, { weekday: 'long' })));
    hero.appendChild(ctx.el('p', 'ccw-rc-kicker', m.date === ctx.today() ? 'Today' : ctx.fmtDate(m.date, { weekday: 'long' })));
    hero.appendChild(ctx.el('h3', 'ccw-dy-date', ctx.fmtDate(m.date, { day: 'numeric', month: 'long', year: 'numeric' })));
    if (parks.length) hero.appendChild(ctx.el('p', 'ccw-dy-park', parks.slice(0, 3).join(' · ') + (parks.length > 3 ? ' +' + (parks.length - 3) : '')));
    var total = ctx.el('p', 'ccw-dy-total');
    total.appendChild(counter(ctx, m.total));
    total.appendChild(ctx.el('span', null, m.total === 1 ? 'ride' : 'rides'));
    hero.appendChild(total);
    var facts = [plural(m.different, 'coaster', 'coasters')];
    if (m.rerides) facts.push(plural(m.rerides, 'reride', 'rerides'));
    if (m.newCredits) facts.push('+' + plural(m.newCredits, 'new credit', 'new credits'));
    hero.appendChild(ctx.el('p', 'ccw-dy-facts', facts.join('  ·  ')));
    hero.appendChild(trackSvg(ctx, 'ccw-track-draw ccw-dy-hero-track'));
    body.appendChild(hero);

    // highlights: ride of the day sticker + hours on the rails
    var top = m.coasters[0];
    var hl = ctx.el('div', 'ccw-dy-highlights');
    if (top) {
      var rod = ctx.el('div', 'ccw-dy-rod');
      rod.appendChild(ctx.el('p', 'ccw-dy-label', 'Ride of the day'));
      rod.appendChild(ctx.el('p', 'ccw-dy-rod-name', top.row.name));
      rod.appendChild(sticker(ctx, top.rides + '×', top.rides === 1 ? 'ride' : 'rides', 'ccw-dy-rod-sticker'));
      hl.appendChild(rod);
    }
    if (m.firstTime && m.lastTime && m.firstTime !== m.lastTime) {
      var rails = ctx.el('div', 'ccw-dy-rails');
      rails.appendChild(ctx.el('p', 'ccw-dy-label', 'On the rails'));
      rails.appendChild(ctx.el('p', 'ccw-dy-rails-span', timeSpan(m.firstTime, m.lastTime)));
      rails.appendChild(ctx.el('p', 'ccw-dy-rails-times', m.firstTime + ' → ' + m.lastTime));
      hl.appendChild(rails);
    } else if (m.creditAfter) {
      var cnt = ctx.el('div', 'ccw-dy-rails');
      cnt.appendChild(ctx.el('p', 'ccw-dy-label', 'Your count'));
      cnt.appendChild(ctx.el('p', 'ccw-dy-rails-span', String(m.creditAfter)));
      hl.appendChild(cnt);
    }
    body.appendChild(hl);

    if (m.milestone) {
      var tape = ctx.el('div', 'ccw-dy-tape');
      tape.appendChild(ctx.el('b', null, 'Credit #' + m.milestone));
      var r = m.credits.filter(function (x) { return x.n === m.milestone; })[0];
      tape.appendChild(ctx.el('span', null, r && !r.guessed ? r.name : ''));
      body.appendChild(tape);
    }

    // mix: one bar
    if (m.materials.length) {
      var mix = ctx.el('div', 'ccw-dy-mix');
      mix.appendChild(ctx.el('p', 'ccw-dy-label', 'Your mix · ' + mixHeadline(m.materials, m.total)));
      var barEl = ctx.el('div', 'ccw-dy-mixbar');
      m.materials.forEach(function (x, i) {
        var seg = ctx.el('span', 'ccw-dy-seg ccw-dy-seg-' + i);
        seg.style.flexGrow = String(x.count);
        seg.title = x.key + ': ' + x.count;
        barEl.appendChild(seg);
      });
      mix.appendChild(barEl);
      var legend = ctx.el('p', 'ccw-dy-legend');
      m.types.slice(0, 4).forEach(function (x) {
        legend.appendChild(ctx.el('span', null, x.key + ' ' + x.count));
      });
      mix.appendChild(legend);
      body.appendChild(mix);
    }

    // timeline
    body.appendChild(ctx.el('h4', 'ccw-dy-h', 'Your day on the rails'));
    var timed = m.coasters.filter(function (e) { return e.times.length; });
    var untimed = m.coasters.filter(function (e) { return !e.times.length; });
    var stops = [];
    timed.forEach(function (e) {
      var times = e.times.filter(function (t, i, a) { return a.indexOf(t) === i; }).sort();
      stops.push({ e: e, time: times[0], times: times });
    });
    stops.sort(function (a, b) { return a.time < b.time ? -1 : 1; });
    var ol = ctx.el('ol', 'ccw-dy-line');
    stops.concat(untimed.map(function (e) { return { e: e, time: '', times: [] }; })).forEach(function (st, i) {
      var li = ctx.el('li');
      li.style.setProperty('--i', i);
      li.appendChild(ctx.el('time', 'ccw-dy-time', st.time || '–'));
      li.appendChild(ctx.el('span', 'ccw-dy-stop'));
      var info = ctx.el('div', 'ccw-dy-info');
      var nm = ctx.el('b', null, st.e.row.name);
      if (st.e.isNew && st.e.row.counts) nm.appendChild(ctx.el('em', 'ccw-dy-new', st.e.row.guessed ? 'New' : 'New #' + st.e.row.n));
      info.appendChild(nm);
      var sub = [st.e.row.park];
      if (st.times.length > 1) sub.push(st.times.join(', '));
      info.appendChild(ctx.el('small', null, sub.join(' · ')));
      li.appendChild(info);
      li.appendChild(ctx.el('span', 'ccw-dy-x', st.e.rides + '×'));
      ol.appendChild(li);
    });
    body.appendChild(ol);
    if (m.partial) body.appendChild(ctx.el('p', 'ccw-dy-legend', PARTIAL));

    if (CCW.recapImage) {
      body.appendChild(imageActions(ctx, function () { return CCW.recapImage.day(m, ctx); }, name, 'ccw-dy-actions'));
    }

    var more = ctx.el('a', 'ccw-dy-more', m.derived ? 'Open your ridden coasters' : 'Open the full list');
    more.href = '/user/' + ctx.uid + (m.derived ? '/ridden' : '/sequence#' + m.date); // the sequence needs TOTAL!
    more.addEventListener('click', function (ev) {
      ev.preventDefault();
      var href = more.getAttribute('href');
      ctx.close();
      setTimeout(function () { location.href = href; }, 50);
    });
    body.appendChild(more);
    countUp(s, ctx.isOpen);
  }

  // ── year story ────────────────────────────────────────────────────────
  var MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

  function slide(ctx, theme, cls) {
    var sl = ctx.el('div', 'ccw-rc-slide ' + (cls || ''));
    sl.setAttribute('data-theme', theme);
    return sl;
  }
  function kicker(ctx, t) { return ctx.el('p', 'ccw-rc-kicker', t); }

  function year(m, ctx) {
    var slides = [];
    var p = m.empty ? null : persona(m);

    // 1 · intro
    var s1 = slide(ctx, 'intro', 'ccw-rc-intro');
    s1.appendChild(trackSvg(ctx, 'ccw-track-draw ccw-rc-intro-track'));
    s1.appendChild(kicker(ctx, 'Your year on the rails'));
    var yr = ctx.el('h2', 'ccw-rc-year');
    yr.appendChild(ctx.el('span', 'ccw-rc-year-a', m.year ? m.year.slice(0, 2) : ''));
    yr.appendChild(ctx.el('span', 'ccw-rc-year-b', m.year ? m.year.slice(2) : ''));
    s1.appendChild(yr);
    s1.appendChild(ctx.el('p', 'ccw-rc-lede', m.empty || !m.total ? 'No rides logged this year (yet).' : 'Buckle up. Here’s how it went.'));
    slides.push(s1);

    if (!m.empty && m.total) {
      // 2 · rides
      var s2 = slide(ctx, 'pink', 'ccw-rc-rides');
      s2.appendChild(marquee(ctx, 'RIDES', 'ccw-marquee-a'));
      s2.appendChild(marquee(ctx, m.year, 'ccw-marquee-b'));
      s2.appendChild(kicker(ctx, 'This year you rode'));
      s2.appendChild(giant(ctx, m.total));
      s2.appendChild(ctx.el('p', 'ccw-rc-unit', m.total === 1 ? 'ride' : 'rides'));
      var pills = ctx.el('div', 'ccw-rc-pills');
      pills.appendChild(ctx.el('span', null, plural(m.different, 'coaster', 'coasters')));
      if (m.rerides) pills.appendChild(ctx.el('span', null, plural(m.rerides, 'reride', 'rerides')));
      if (m.rideDays) pills.appendChild(ctx.el('span', null, plural(m.rideDays, 'park day', 'park days')));
      s2.appendChild(pills);
      if (m.partial) s2.appendChild(ctx.el('p', 'ccw-rc-small', PARTIAL));
      slides.push(s2);

      // 3 · credits
      if (m.newCredits) {
        var s3 = slide(ctx, 'teal', 'ccw-rc-credits');
        s3.appendChild(kicker(ctx, 'New credits'));
        s3.appendChild(giant(ctx, '+' + m.newCredits));
        if (m.creditTo) {
          var rail = ctx.el('div', 'ccw-rc-rail');
          rail.appendChild(ctx.el('span', 'ccw-rc-rail-line'));
          rail.appendChild(ctx.el('span', 'ccw-rc-rail-cart'));
          var ends = ctx.el('div', 'ccw-rc-rail-ends');
          ends.appendChild(ctx.el('span', null, String(m.creditFrom)));
          ends.appendChild(ctx.el('span', null, String(m.creditTo)));
          rail.appendChild(ends);
          s3.appendChild(rail);
          s3.appendChild(ctx.el('p', 'ccw-rc-lede', 'Your count went from ' + m.creditFrom + ' to ' + m.creditTo + '.'));
        }
        if (m.firstCredit) s3.appendChild(ctx.el('p', 'ccw-rc-small', 'First new one: ' + m.firstCredit.name + ', ' + ctx.fmtDate(m.firstCredit.date, { day: 'numeric', month: 'long' })));
        slides.push(s3);
      }

      // 4 · number one
      if (m.mostRidden.length) {
        var top = m.mostRidden[0];
        var s4 = slide(ctx, 'amber', 'ccw-rc-top');
        s4.appendChild(kicker(ctx, 'Your number one'));
        s4.appendChild(ctx.el('h2', 'ccw-rc-name', top.name));
        if (top.park) s4.appendChild(ctx.el('p', 'ccw-rc-small', top.park));
        s4.appendChild(sticker(ctx, top.count + '×', 'this year', 'ccw-rc-top-sticker'));
        if (m.mostRidden.length > 1) {
          var ol = ctx.el('ol', 'ccw-rc-list');
          m.mostRidden.slice(1, 5).forEach(function (r, i) {
            var li = ctx.el('li');
            li.style.setProperty('--i', i);
            li.appendChild(ctx.el('span', 'ccw-rc-list-n', String(i + 2)));
            li.appendChild(ctx.el('b', null, r.name));
            li.appendChild(ctx.el('span', 'ccw-rc-list-c', r.count + '×'));
            ol.appendChild(li);
          });
          s4.appendChild(ol);
        }
        slides.push(s4);
      }

      // 5 · on the road
      if (m.parksDistinct || m.visits) {
        var s5 = slide(ctx, 'navy', 'ccw-rc-road');
        s5.appendChild(kicker(ctx, 'On the road'));
        var n5 = m.parksDistinct || m.visits;
        s5.appendChild(giant(ctx, n5));
        s5.appendChild(ctx.el('p', 'ccw-rc-unit', n5 === 1 ? 'park' : 'parks'));
        var route = ctx.svg('', 'ccw-rc-route');
        route.setAttribute('viewBox', '0 0 400 90');
        var dots = Math.min(Math.max(n5, 2), 12);
        var pts = [];
        for (var i = 0; i < dots; i++) {
          var x = 20 + (360 / (dots - 1)) * i;
          var y = 45 + Math.sin(i * 1.3) * 26;
          pts.push([x, y]);
        }
        var d = 'M' + pts.map(function (q) { return q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join(' L');
        route.innerHTML = '<path d="' + d + '" pathLength="1" class="ccw-rc-route-path"/>' +
          pts.map(function (q, k) { return '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="6" style="--i:' + k + '"/>'; }).join('');
        s5.appendChild(route);
        var stamps = ctx.el('div', 'ccw-rc-stamps');
        if (m.countries) stamps.appendChild(sticker(ctx, String(m.countries), m.countries === 1 ? 'country' : 'countries', 'ccw-rc-stamp'));
        if (m.parksFirst) stamps.appendChild(sticker(ctx, String(m.parksFirst), 'first visits', 'ccw-rc-stamp ccw-rc-stamp-b'));
        if (m.visits) stamps.appendChild(sticker(ctx, String(m.visits), 'visits', 'ccw-rc-stamp ccw-rc-stamp-c'));
        s5.appendChild(stamps);
        if (m.mostVisited[0] && m.mostVisited[0].count > 1) s5.appendChild(ctx.el('p', 'ccw-rc-small', 'Favourite: ' + m.mostVisited[0].name + ' (' + m.mostVisited[0].count + ' visits)'));
        slides.push(s5);
      }

      // 6 · peak season
      if (m.topMonth) {
        var s6 = slide(ctx, 'lime', 'ccw-rc-season');
        s6.appendChild(kicker(ctx, 'Peak season'));
        s6.appendChild(ctx.el('h2', 'ccw-rc-name', ctx.fmtDate(m.year + '-' + m.topMonth.month + '-15', { month: 'long' })));
        s6.appendChild(ctx.el('p', 'ccw-rc-lede', plural(m.topMonth.rides, 'ride', 'rides') + ' that month.'));
        var chart = ctx.el('div', 'ccw-rc-months');
        var max = Math.max.apply(null, m.months.map(function (x) { return x.count; }).concat([1]));
        MONTHS.forEach(function (mm, k) {
          var hit = m.months.filter(function (x) { return x.key === mm; })[0];
          var col = ctx.el('div', 'ccw-rc-month' + (m.topMonth.month === mm ? ' is-top' : ''));
          col.style.setProperty('--h', (hit ? Math.max(4, Math.round((hit.count / max) * 100)) : 0) + '%');
          col.style.setProperty('--i', k);
          col.appendChild(ctx.el('span', 'ccw-rc-month-bar'));
          col.appendChild(ctx.el('span', 'ccw-rc-month-l', ctx.fmtDate(m.year + '-' + mm + '-15', { month: 'narrow' })));
          chart.appendChild(col);
        });
        s6.appendChild(chart);
        if (m.busiest) s6.appendChild(sticker(ctx, String(m.busiest.total), 'rides on ' + ctx.fmtDate(m.busiest.date, { day: 'numeric', month: 'short' }), 'ccw-rc-busy'));
        slides.push(s6);
      }

      // 7 · mix
      if (m.newCredits && m.types.length) {
        var s7 = slide(ctx, 'purple', 'ccw-rc-mix');
        s7.appendChild(kicker(ctx, 'Your new credits were'));
        s7.appendChild(ctx.el('h2', 'ccw-rc-name', mixHeadline(m.materials, m.newCredits)));
        var bubbles = ctx.el('div', 'ccw-rc-bubbles');
        var maxT = m.types[0].count;
        m.types.slice(0, 6).forEach(function (t, k) {
          var b = ctx.el('div', 'ccw-rc-bubble');
          var size = 64 + Math.round(Math.sqrt(t.count / maxT) * 110);
          b.style.setProperty('--s', size + 'px');
          b.style.setProperty('--i', k);
          b.appendChild(ctx.el('b', null, String(t.count)));
          b.appendChild(ctx.el('span', null, t.key));
          bubbles.appendChild(b);
        });
        s7.appendChild(bubbles);
        slides.push(s7);
      }

      // 8 · personality
      var s8 = slide(ctx, 'night', 'ccw-rc-persona');
      s8.appendChild(kicker(ctx, 'Your coaster personality'));
      s8.appendChild(ctx.el('div', 'ccw-rc-orb'));
      s8.appendChild(ctx.el('h2', 'ccw-rc-name', p.name));
      s8.appendChild(ctx.el('p', 'ccw-rc-lede', p.text));
      slides.push(s8);

      // 9 · milestone
      if (m.milestone) {
        var s9 = slide(ctx, 'gold', 'ccw-rc-mile');
        var conf = ctx.el('div', 'ccw-rc-confetti');
        for (var c = 0; c < 18; c++) {
          var bit = ctx.el('i');
          bit.style.setProperty('--x', Math.round(Math.random() * 100) + '%');
          bit.style.setProperty('--d', (Math.random() * 1.2).toFixed(2) + 's');
          bit.style.setProperty('--r', Math.round(Math.random() * 360) + 'deg');
          conf.appendChild(bit);
        }
        s9.appendChild(conf);
        s9.appendChild(kicker(ctx, 'Milestone'));
        s9.appendChild(giant(ctx, '#' + m.milestone));
        s9.appendChild(ctx.el('p', 'ccw-rc-lede', 'You hit credit number ' + m.milestone + ' this year.'));
        slides.push(s9);
      }
    }

    // 10 · poster
    slides.push(poster(m, p, ctx));
    story(slides, ctx);
  }

  function poster(m, p, ctx) {
    var s = slide(ctx, 'poster', 'ccw-rc-poster');
    var card = ctx.el('div', 'ccw-rc-card');
    card.appendChild(trackSvg(ctx, 'ccw-rc-card-track'));
    card.appendChild(ctx.el('p', 'ccw-rc-kicker', 'My year on the rails'));
    card.appendChild(ctx.el('p', 'ccw-rc-card-year', m.year));
    if (!m.empty && m.total) {
      var stats = ctx.el('div', 'ccw-rc-card-stats');
      [[m.total, 'rides'], ['+' + m.newCredits, 'credits'], [m.parksDistinct || m.visits || 0, 'parks'], [m.rideDays, 'days']].forEach(function (x) {
        var c = ctx.el('div');
        c.appendChild(ctx.el('b', null, String(x[0])));
        c.appendChild(ctx.el('span', null, x[1]));
        stats.appendChild(c);
      });
      card.appendChild(stats);
      if (m.mostRidden.length) {
        card.appendChild(ctx.el('p', 'ccw-rc-card-h', 'Top coasters'));
        var ol = ctx.el('ol', 'ccw-rc-card-list');
        m.mostRidden.slice(0, 5).forEach(function (r, i) {
          var li = ctx.el('li');
          li.appendChild(ctx.el('span', null, String(i + 1)));
          li.appendChild(ctx.el('b', null, r.name));
          ol.appendChild(li);
        });
        card.appendChild(ol);
      }
      if (p) card.appendChild(ctx.el('p', 'ccw-rc-card-persona', p.name));
    }
    s.appendChild(card);

    if (!m.empty && m.total && CCW.recapImage) {
      s.appendChild(imageActions(ctx, function () { return CCW.recapImage.year(m, p, ctx); }, 'coaster-year-' + m.year, 'ccw-rc-poster-actions'));
    }
    if (m.years && m.years.length > 1) {
      var row = ctx.el('div', 'ccw-rc-years');
      m.years.slice().reverse().forEach(function (y) {
        var b = ctx.el('button', 'ccw-rc-year-chip' + (y === m.year ? ' is-current' : ''), y);
        b.type = 'button';
        b.addEventListener('click', function (ev) { ev.stopPropagation(); ctx.show('year', y); });
        row.appendChild(b);
      });
      s.appendChild(row);
    }
    return s;
  }

  // ── story player ──────────────────────────────────────────────────────
  // Auto-advances like a story (hold to pause), tap right/left to step.
  var DWELL = 6500;

  function story(slides, ctx) {
    var sheet = ctx.sheet;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var stage = ctx.el('div', 'ccw-rc-stage');
    slides.forEach(function (sl) { stage.appendChild(sl); });
    var bar = ctx.el('div', 'ccw-rc-progress');
    var segs = slides.map(function () {
      var seg = ctx.el('span');
      seg.appendChild(ctx.el('i'));
      bar.appendChild(seg);
      return seg;
    });
    var grain = ctx.el('div', 'ccw-rc-grain');
    sheet.appendChild(stage);
    sheet.appendChild(grain);
    sheet.appendChild(bar);
    var paused = ctx.el('div', 'ccw-rc-paused');
    paused.appendChild(ctx.svg(ICON.pause));
    sheet.appendChild(paused);
    sheet.appendChild(iconButton(ctx, 'close', 'Close', 'ccw-rc-close', ctx.close));

    var i = -1, timer = null, startedAt = 0, remaining = DWELL, holding = false;

    function schedule(ms) {
      clearTimeout(timer);
      if (i >= slides.length - 1) return; // the poster stays
      startedAt = Date.now();
      remaining = ms;
      timer = setTimeout(function () { go(i + 1); }, ms);
    }

    function go(k) {
      if (k < 0 || k >= slides.length) return;
      var back = k < i;
      if (slides[i]) slides[i].classList.remove('is-active');
      i = k;
      var cur = slides[i];
      cur.classList.toggle('from-left', back);
      // restart this slide's entrance animations
      cur.classList.remove('is-active');
      void cur.offsetWidth;
      cur.classList.add('is-active');
      slides.forEach(function (sl, j) { sl.setAttribute('aria-hidden', String(j !== i)); });
      segs.forEach(function (seg, j) {
        seg.className = j < i ? 'done' : j === i ? 'now' : '';
        seg.style.setProperty('--dwell', DWELL + 'ms');
      });
      sheet.setAttribute('data-theme', cur.getAttribute('data-theme'));
      sheet.classList.remove('is-paused');
      countUp(cur, ctx.isOpen);
      schedule(DWELL);
    }

    function hold(on) {
      if (holding === on || i >= slides.length - 1) return;
      holding = on;
      sheet.classList.toggle('is-paused', on);
      if (on) {
        clearTimeout(timer);
        remaining = Math.max(400, remaining - (Date.now() - startedAt));
      } else {
        schedule(remaining);
      }
    }

    var downAt = 0, holdTimer = null, held = false;
    stage.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest('button, a, select, input')) return;
      downAt = Date.now();
      held = false;
      holdTimer = setTimeout(function () { held = true; hold(true); }, 220);
    });
    function release() {
      clearTimeout(holdTimer);
      if (held) { hold(false); }
    }
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);
    stage.addEventListener('click', function (ev) {
      if (ev.target.closest('button, a, select, input')) return;
      if (held) { held = false; return; }
      var x = ev.clientX / window.innerWidth;
      go(x < 0.3 ? i - 1 : i + 1);
    });
    sheet.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowRight') go(i + 1);
      else if (ev.key === 'ArrowLeft') go(i - 1);
      else if (ev.key === 'Escape') ctx.close();
    });
    document.addEventListener('visibilitychange', onVis);
    function onVis() { hold(document.hidden); }
    sheet.__ccwCleanup = function () {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
    if (reduce) DWELL = 9000;
    sheet.tabIndex = -1;
    sheet.focus();
    go(0);
  }

  CCW.recapUI = { loading: loading, error: error, day: day, year: year, persona: persona, mixHeadline: mixHeadline, timeSpan: timeSpan };
})();
