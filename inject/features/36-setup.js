// Setup wizard: shown once, on the first launch (and once after updating to
// the version that brought it), and again from Appearance › Run the setup
// again. Six steps, each skippable:
//
//   1. Welcome     a cart rides a track that draws itself
//   2. Look        light/dark/system and colour theme, with a live preview
//   3. Recaps      notifications for the day and year recaps
//   4. Nearby      location, for nearby parks
//   5. Account     log in / join (signed out) or a welcome back
//   6. Done        confetti
//
// Permissions go through MainActivity (CCWNative.permission/requestPermission,
// answers come back in CCW.onPermission). "Done" is a native flag, so it
// holds on every language subdomain. Light/dark is applied when the wizard
// finishes, since it recreates the screen. Styles: styles/63-setup.css.

CCW.feature('setup', function (CCW) {
  if (window.top !== window) return;
  var native = window.CCWNative;
  var FLAG = 'setup_done';

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function svgEl(markup, cls, box) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', box || '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    s.innerHTML = markup;
    return s;
  }
  function button(label, cls, onClick) {
    var b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function signedIn() {
    return !!document.querySelector('body > header use[*|href$="#menu_user"]');
  }
  function userName() {
    var tab = document.querySelector('body > header > nav > p[aria-label] use[*|href$="#menu_user"]');
    var p = tab && tab.closest('p');
    return p ? (p.getAttribute('aria-label') || '').trim() : '';
  }

  function permission(kind) {
    try { return native && native.permission ? native.permission(kind) : 'none'; } catch (e) { return 'none'; }
  }
  var waiting = {};
  CCW.onPermission = function (kind, granted) {
    var cb = waiting[kind];
    delete waiting[kind];
    if (cb) cb(!!granted);
  };
  function ask(kind, cb) {
    if (!native || !native.requestPermission) return cb(false);
    waiting[kind] = cb;
    try { native.requestPermission(kind); } catch (e) { delete waiting[kind]; cb(false); }
  }

  var TRACK = 'M-10 150 L50 150 C80 150 90 30 130 30 C165 30 170 175 215 175 C255 175 258 85 290 85 C318 85 325 135 352 135 C372 135 380 112 410 112';

  // ── steps ─────────────────────────────────────────────────────────────
  // Each returns { node, color, ink?, next?, onNext?, secondary?, onSecondary?,
  // skipLabel?, hideSkip? }. onNext returning false keeps the step.
  var state;

  function stepWelcome() {
    var n = el('div', 'ccw-su-step ccw-su-welcome');
    var art = el('div', 'ccw-su-art');
    var s = svgEl(
      '<path class="ccw-su-ties" d="' + TRACK + '"/>' +
      '<path class="ccw-su-rail" d="' + TRACK + '" pathLength="1"/>' +
      '<g class="ccw-su-cart"><rect x="-18" y="-26" width="36" height="20" rx="7"/><circle cx="-9" cy="-5" r="4.5"/><circle cx="9" cy="-5" r="4.5"/>' +
      '<animateMotion dur="3.6s" begin="1s" repeatCount="indefinite" rotate="auto" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.45 0 0.55 1" path="' + TRACK + '"/></g>',
      'ccw-su-coaster', '0 0 400 200');
    art.appendChild(s);
    for (var i = 0; i < 14; i++) {
      var dot = el('i', 'ccw-su-spark');
      dot.style.setProperty('--x', Math.round(Math.random() * 100) + '%');
      dot.style.setProperty('--y', Math.round(Math.random() * 100) + '%');
      dot.style.setProperty('--d', (Math.random() * 3).toFixed(2) + 's');
      art.appendChild(dot);
    }
    n.appendChild(art);
    n.appendChild(el('p', 'ccw-su-kicker', 'Welcome aboard'));
    var h = el('h2', 'ccw-su-title ccw-su-words');
    ['Your', 'count,', 'in', 'your', 'pocket.'].forEach(function (w, k) {
      var span = el('span', null, w);
      span.style.setProperty('--i', k);
      h.appendChild(span);
      h.appendChild(document.createTextNode(' '));
    });
    n.appendChild(h);
    n.appendChild(el('p', 'ccw-su-text', 'A minute to make the app yours: how it looks, recaps of your ride days and the parks around you.'));
    return { node: n, color: '#7a2cff', next: 'Let’s go' };
  }

  function stepLook() {
    var n = el('div', 'ccw-su-step ccw-su-look');
    n.appendChild(el('p', 'ccw-su-kicker', 'Make it yours'));
    n.appendChild(el('h2', 'ccw-su-title', 'Pick a look'));

    var phone = el('div', 'ccw-su-phone');
    var screen = el('div', 'ccw-su-screen');
    screen.appendChild(el('span', 'ccw-su-m-head'));
    screen.appendChild(el('span', 'ccw-su-m-line'));
    screen.appendChild(el('span', 'ccw-su-m-line ccw-su-m-short'));
    screen.appendChild(el('span', 'ccw-su-m-link'));
    screen.appendChild(el('span', 'ccw-su-m-btn'));
    var bar = el('span', 'ccw-su-m-bar');
    bar.appendChild(el('i', 'ccw-su-m-tab'));
    for (var k = 0; k < 4; k++) bar.appendChild(el('i'));
    screen.appendChild(bar);
    phone.appendChild(screen);
    n.appendChild(phone);

    function syncPhone() {
      var dark = state.mode === 'dark' || (state.mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      phone.classList.toggle('is-dark', dark);
      phone.classList.remove('is-pop');
      void phone.offsetWidth;
      phone.classList.add('is-pop');
    }

    var seg = el('div', 'ccw-su-seg');
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', 'Mode');
    [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].forEach(function (m) {
      var b = button(m[1], null, function () {
        state.mode = m[0];
        [].forEach.call(seg.children, function (x) { x.setAttribute('aria-checked', String(x === b)); });
        syncPhone();
      });
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(state.mode === m[0]));
      seg.appendChild(b);
    });
    n.appendChild(seg);

    var sw = el('div', 'ccw-su-swatches');
    sw.setAttribute('role', 'radiogroup');
    sw.setAttribute('aria-label', 'Theme');
    (CCW.appearance ? CCW.appearance.THEMES : []).forEach(function (t, i) {
      var b = button('', 'ccw-su-swatch', function () {
        state.theme = t.id;
        document.documentElement.setAttribute('data-ccw-theme', t.id); // live
        [].forEach.call(sw.children, function (x) { x.setAttribute('aria-checked', String(x === b)); });
        syncPhone();
      });
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', t.name);
      b.setAttribute('aria-checked', String(state.theme === t.id));
      b.style.setProperty('--a', t.a);
      b.style.setProperty('--b', t.b);
      b.style.setProperty('--i', i);
      sw.appendChild(b);
    });
    n.appendChild(sw);
    syncPhone();
    return { node: n, color: '#ff3d8b', ink: '#1a0010' };
  }

  function permissionStep(opts) {
    var n = el('div', 'ccw-su-step ' + opts.cls);
    n.appendChild(opts.art());
    n.appendChild(el('p', 'ccw-su-kicker', opts.kicker));
    n.appendChild(el('h2', 'ccw-su-title', opts.title));
    n.appendChild(el('p', 'ccw-su-text', opts.text));
    var status = el('p', 'ccw-su-status');
    status.setAttribute('role', 'status');
    n.appendChild(status);
    var step = { node: n, color: opts.color, ink: opts.ink };
    function mark(ok) {
      status.textContent = ok ? opts.yes : opts.no;
      status.classList.toggle('is-ok', ok);
      n.classList.toggle('is-granted', ok);
    }
    var now = permission(opts.kind);
    if (now === 'granted') {
      mark(true);
      step.next = 'Next';
    } else if (now === 'none') {
      step.next = 'Next'; // not in the app (desktop testing)
    } else {
      step.next = opts.allow;
      step.secondary = 'Not now';
      step.onNext = function () {
        ask(opts.kind, function (ok) {
          mark(ok);
          step.next = 'Next';
          step.secondary = null;
          step.onNext = null;
          if (root && current() === step) render();
          if (ok) setTimeout(function () { if (root && current() === step) go(1); }, 1100);
        });
        return false; // stay until answered
      };
    }
    return step;
  }

  function stepRecaps() {
    return permissionStep({
      kind: 'notifications', cls: 'ccw-su-recaps', color: '#00c9ad', ink: '#00241f',
      kicker: 'Recaps', title: 'Your ride days, wrapped',
      text: 'After 20:00 on a day you logged rides, your day recap. From 1 December, your year in coasters. Nothing else.',
      allow: 'Allow notifications', yes: 'Recaps are on ✓', no: 'No notifications. Recaps are always under Recaps in your profile menu.',
      art: function () {
        var a = el('div', 'ccw-su-art ccw-su-notif-art');
        var bell = el('div', 'ccw-su-bell');
        bell.appendChild(svgEl('<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" fill="currentColor"/>'));
        a.appendChild(bell);
        var card = el('div', 'ccw-su-notif');
        var icon = el('span', 'ccw-su-notif-icon');
        icon.appendChild(svgEl('<path d="M3 17h2l3-9 4 7 3-5 3 7h3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'));
        card.appendChild(icon);
        var txt = el('div');
        txt.appendChild(el('b', null, 'Your day recap is ready'));
        txt.appendChild(el('span', null, '15 rides · 8 coasters · 7 h on the rails'));
        card.appendChild(txt);
        a.appendChild(card);
        return a;
      },
    });
  }

  function stepNearby() {
    return permissionStep({
      kind: 'location', cls: 'ccw-su-nearby', color: '#1d34e0',
      kicker: 'Nearby', title: 'Parks around you',
      text: 'Nearby uses your location to find the closest parks and funfairs. It’s only used when you open Nearby.',
      allow: 'Allow location', yes: 'Location is on ✓', no: 'No problem. Nearby will ask when you use it.',
      art: function () {
        var a = el('div', 'ccw-su-art ccw-su-map');
        for (var i = 0; i < 3; i++) {
          var r = el('i', 'ccw-su-ring');
          r.style.setProperty('--i', i);
          a.appendChild(r);
        }
        [[16, 28], [80, 22], [74, 74], [22, 76], [52, 10]].forEach(function (p, k) {
          var d = el('i', 'ccw-su-park');
          d.style.left = p[0] + '%';
          d.style.top = p[1] + '%';
          d.style.setProperty('--i', k);
          a.appendChild(d);
        });
        var pin = el('div', 'ccw-su-pin');
        pin.appendChild(svgEl('<path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" fill="currentColor"/>'));
        a.appendChild(pin);
        return a;
      },
    });
  }

  function stepAccount() {
    var n = el('div', 'ccw-su-step ccw-su-account');
    var inNow = signedIn();
    var ticket = el('div', 'ccw-su-ticket');
    ticket.appendChild(el('span', 'ccw-su-ticket-k', 'Admit one'));
    ticket.appendChild(el('b', null, inNow ? (userName() || 'You') : 'Your count'));
    ticket.appendChild(el('span', 'ccw-su-ticket-s', inNow ? 'Signed in ✓' : 'Every ride, every park'));
    n.appendChild(ticket);
    n.appendChild(el('p', 'ccw-su-kicker', 'Account'));
    var step = { node: n, color: '#ffb000', ink: '#241300' };
    if (inNow) {
      n.appendChild(el('h2', 'ccw-su-title', 'Welcome back'));
      n.appendChild(el('p', 'ccw-su-text', 'You’re signed in, and the app keeps you signed in until you log out.'));
      step.next = 'Next';
    } else {
      n.appendChild(el('h2', 'ccw-su-title', 'Start counting'));
      n.appendChild(el('p', 'ccw-su-text', 'Log in to log rides, see your numbers and get recaps. New here? Joining is free.'));
      var login = document.querySelector('#submenu_container a.login');
      var join = document.querySelector('#submenu_container a[href$="/account/join"]');
      step.next = login ? 'Log in' : 'Next';
      if (login) step.onNext = function () { finish(function () { login.click(); }); return false; };
      if (join) {
        step.secondary = 'Join for free';
        step.onSecondary = function () { finish(function () { join.click(); }); };
      }
      step.skipLabel = 'Later';
    }
    return step;
  }

  function stepDone() {
    var n = el('div', 'ccw-su-step ccw-su-done');
    var burst = el('div', 'ccw-su-burst');
    var colors = ['#c6f432', '#ff3d8b', '#ffb000', '#00c9ad', '#ffffff', '#7a2cff'];
    for (var i = 0; i < 28; i++) {
      var c = el('i');
      var ang = (i / 28) * Math.PI * 2;
      var dist = 100 + Math.random() * 90;
      c.style.setProperty('--tx', Math.round(Math.cos(ang) * dist) + 'px');
      c.style.setProperty('--ty', Math.round(Math.sin(ang) * dist) + 'px');
      c.style.setProperty('--r', Math.round(Math.random() * 720) + 'deg');
      c.style.background = colors[i % colors.length];
      burst.appendChild(c);
    }
    burst.appendChild(svgEl('<circle cx="50" cy="50" r="44" class="ccw-su-check-ring" pathLength="1"/><path d="M30 52l13 13 28-30" class="ccw-su-check-mark" pathLength="1"/>', 'ccw-su-check', '0 0 100 100'));
    n.appendChild(burst);
    n.appendChild(el('p', 'ccw-su-kicker', 'All set'));
    n.appendChild(el('h2', 'ccw-su-title', 'Keep your arms inside the ride.'));
    n.appendChild(el('p', 'ccw-su-text', 'Change any of this under Appearance in the menu, or run this setup again from there.'));
    return { node: n, color: '#0d0d12', next: 'Start riding', onNext: function () { finish(); return false; }, hideSkip: true };
  }

  var STEPS = [stepWelcome, stepLook, stepRecaps, stepNearby, stepAccount, stepDone];

  // ── shell ─────────────────────────────────────────────────────────────
  var root = null, stage, dots, nextBtn, secBtn, skipBtn, backBtn, steps = [], index = 0;

  function open() {
    if (root) return;
    var cur = CCW.appearance ? CCW.appearance.current() : { mode: 'system', theme: 'classic' };
    state = { mode: cur.mode, theme: cur.theme };
    document.querySelectorAll('#submenu_container > div.menu').forEach(function (m) { m.style.display = 'none'; });

    root = el('div', 'ccw-setup');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Set up the app');
    root.appendChild(el('div', 'ccw-su-blob'));
    root.appendChild(el('div', 'ccw-su-blob ccw-su-blob-b'));

    var top = el('div', 'ccw-su-top');
    backBtn = button('', 'ccw-su-back', function () { go(-1); });
    backBtn.setAttribute('aria-label', 'Back');
    backBtn.appendChild(svgEl('<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'));
    dots = el('div', 'ccw-su-dots');
    STEPS.forEach(function () { dots.appendChild(el('i')); });
    skipBtn = button('Skip', 'ccw-su-skip', function () { finish(); });
    top.appendChild(backBtn);
    top.appendChild(dots);
    top.appendChild(skipBtn);
    root.appendChild(top);

    stage = el('div', 'ccw-su-stage');
    root.appendChild(stage);

    var foot = el('div', 'ccw-su-foot');
    nextBtn = button('Next', 'ccw-su-next', onNext);
    secBtn = button('', 'ccw-su-secondary', onSecondary);
    foot.appendChild(nextBtn);
    foot.appendChild(secBtn);
    root.appendChild(foot);

    document.body.appendChild(root);
    document.documentElement.classList.add('ccw-sheet-open');
    history.pushState({ ccwSetup: true }, '');
    window.addEventListener('popstate', onPop);
    steps = [];
    index = 0;
    show(0, 1);
  }

  function current() { return steps[index]; }

  function show(i, dir) {
    var old = stage.querySelector('.ccw-su-step.is-in');
    if (!steps[i]) steps[i] = STEPS[i]();
    var st = steps[i];
    index = i;
    if (old && old !== st.node) {
      old.classList.remove('is-in');
      old.classList.add(dir > 0 ? 'is-out-left' : 'is-out-right');
      setTimeout(function () { if (old.parentNode && !old.classList.contains('is-in')) old.remove(); }, 500);
    }
    st.node.classList.remove('is-out-left', 'is-out-right', 'from-left');
    if (dir < 0) st.node.classList.add('from-left');
    if (st.node.parentNode !== stage) stage.appendChild(st.node);
    void st.node.offsetWidth;
    st.node.classList.add('is-in');
    st.node.scrollTop = 0;
    root.style.setProperty('--su-color', st.color);
    root.style.setProperty('--su-ink', st.ink || '#ffffff');
    [].forEach.call(dots.children, function (d, k) { d.className = k < i ? 'done' : k === i ? 'now' : ''; });
    render();
  }

  function render() {
    var st = current();
    nextBtn.textContent = st.next || 'Next';
    secBtn.textContent = st.secondary || '';
    secBtn.hidden = !st.secondary;
    skipBtn.hidden = !!st.hideSkip;
    skipBtn.textContent = st.skipLabel || 'Skip';
    backBtn.style.visibility = index > 0 && index < STEPS.length - 1 ? 'visible' : 'hidden';
  }

  function go(d) {
    var i = index + d;
    if (i < 0 || i >= STEPS.length) return;
    if (STEPS[i] === stepAccount) {
      // depends on the sign-in state: build it fresh each time
      if (steps[i] && steps[i].node.parentNode) steps[i].node.remove();
      steps[i] = null;
    }
    show(i, d);
  }

  function onNext() {
    var st = current();
    if (st.onNext && st.onNext() === false) return;
    go(1);
  }
  function onSecondary() {
    var st = current();
    if (st.onSecondary) return st.onSecondary();
    go(1); // "Not now"
  }

  // Android back: a step back; on the first step it leaves (as Skip).
  function onPop() {
    if (!root) return;
    if (index > 0 && index < STEPS.length - 1) {
      history.pushState({ ccwSetup: true }, '');
      go(-1);
      return;
    }
    markDone();
    close(null);
  }

  function markDone() {
    try { if (native && native.setFlag) native.setFlag(FLAG, true); } catch (e) {}
    CCW.settings.set(FLAG, '1');
  }

  function finish(then) {
    markDone();
    window.removeEventListener('popstate', onPop);
    if (history.state && history.state.ccwSetup) history.back();
    setTimeout(function () { close(then); }, 60);
  }

  function close(then) {
    window.removeEventListener('popstate', onPop);
    if (!root) return;
    var node = root;
    root = null;
    node.classList.add('is-leaving');
    document.documentElement.classList.remove('ccw-sheet-open');
    setTimeout(function () { node.remove(); }, 400);
    var cur = CCW.appearance ? CCW.appearance.current() : null;
    var modeChanges = cur && cur.mode !== state.mode;
    if (cur && (cur.theme !== state.theme || modeChanges)) {
      // a mode change recreates the screen: after the exit animation
      setTimeout(function () { CCW.appearance.set(state.mode, state.theme); }, modeChanges ? 420 : 0);
    }
    if (then) setTimeout(then, 150);
  }

  function done() {
    try { if (native && native.flag && native.flag(FLAG)) return true; } catch (e) {}
    return CCW.settings.get(FLAG) === '1';
  }

  CCW.setup = { open: open };

  // First launch: once the page is up, and not over a recap opened from a
  // notification or any other sheet.
  if (!done()) {
    setTimeout(function () {
      if (done() || root || document.documentElement.classList.contains('ccw-sheet-open')) return;
      open();
    }, 600);
  }
});
