// Appearance: light / dark / system and a colour theme.
//
// An "Appearance" entry sits above "About this app" in the menus and opens a
// sheet (the About sheet's layout, styles/60-app.css). The colour theme is
// html[data-ccw-theme] (styles/12-themes.css) and previews live; light/dark
// is the app's night mode, set natively (MainActivity.setAppearance), which
// recreates the screen so the WebView's prefers-color-scheme follows. Both are stored
// natively, so they hold on every language subdomain.

// Switching light/dark recreates the screen, which starts on the home page;
// come back to the page you were on (saved just before, see save()).
(function () {
  try {
    var back = JSON.parse(localStorage.getItem('ccw:appearance:return') || 'null');
    if (!back) return;
    localStorage.removeItem('ccw:appearance:return');
    if (Date.now() - back.at < 20000 && back.href !== location.href && CCW.isInternalUrl(back.href)) {
      location.replace(back.href);
    }
  } catch (e) {}
})();

// The experimental design (styles/14-experimental.css) has its own type.
// Loaded only while one of its themes is on; the site's CSP allows Google
// Fonts. Offline, the system font stands in.
var DESIGN_FONTS = 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;700;800&family=Sora:wght@400;500;700&family=Space+Grotesk:wght@400;500;700&display=swap';
CCW.loadDesignFonts = function (theme) {
  if (!CCW.isExperimental(theme) || document.getElementById('ccw-design-fonts')) return;
  var link = document.createElement('link');
  link.id = 'ccw-design-fonts';
  link.rel = 'stylesheet';
  link.href = DESIGN_FONTS;
  (document.head || document.documentElement).appendChild(link);
};
CCW.loadDesignFonts(CCW.theme());

CCW.feature('appearance', function (CCW) {
  var THEMES = [
    { id: 'classic', name: 'Classic', a: '#004a80', b: '#7cb8ec' },
    { id: 'midnight', name: 'Midnight', a: '#000000', b: '#e9ecf1' },
    { id: 'sunset', name: 'Sunset', a: '#c2410c', b: '#fdba74' },
    { id: 'forest', name: 'Forest', a: '#166534', b: '#86efac' },
    { id: 'grape', name: 'Grape', a: '#6d28d9', b: '#c4b5fd' },
    { id: 'ocean', name: 'Ocean', a: '#0f766e', b: '#5eead4' },
    { id: 'cherry', name: 'Cherry', a: '#be123c', b: '#fda4af' },
  ];
  // Experimental design: always dark; picking one switches the app to dark
  // and remembers the mode to go back to (mode_before_x).
  var EXPERIMENTAL = [
    { id: 'nightride', name: 'Night Ride', bg: '#0b0d17', a: '#c6ff3d', b: '#3de0ff' },
    { id: 'afterglow', name: 'Afterglow', bg: '#140b14', a: '#ff8a3d', b: '#ff5fa2' },
    { id: 'ghosttrain', name: 'Ghost Train', bg: '#000000', a: '#9b8aff', b: '#5be3b0' },
  ];
  var TRACK = '<svg viewBox="0 0 120 48" aria-hidden="true" preserveAspectRatio="none"><path d="M-4 40 C18 40 22 10 40 10 S60 40 74 34 S92 6 108 8 S120 22 126 20" fill="none" stroke-width="3" stroke-linecap="round"/></svg>';
  var MODES = [
    { id: 'system', name: 'System' },
    { id: 'light', name: 'Light' },
    { id: 'dark', name: 'Dark' },
  ];
  var native = window.CCWNative;
  var CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>';
  var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';

  function current() {
    var mode = 'system';
    try { if (native && native.mode) mode = native.mode(); } catch (e) {}
    if (!native) mode = CCW.settings.get('mode', 'system');
    var theme = CCW.theme();
    if (CCW.isExperimental(theme)) mode = 'dark';
    return { mode: mode, theme: theme };
  }

  function save(mode, theme) {
    if (CCW.isExperimental(theme)) mode = 'dark'; // the experimental design is dark only
    CCW.applyTheme(theme);
    CCW.loadDesignFonts(theme);
    CCW.settings.set('theme', theme);
    CCW.settings.set('mode', mode);
    try {
      if (native && native.setAppearance) {
        if (native.mode && native.mode() !== mode) {
          localStorage.setItem('ccw:appearance:return', JSON.stringify({ href: location.href, at: Date.now() }));
        }
        native.setAppearance(mode, theme);
      }
    } catch (e) {}
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var sheet = null;
  function open() {
    if (sheet) return;
    document.querySelectorAll('#submenu_container > div.menu').forEach(function (m) {
      if (getComputedStyle(m).display !== 'none') m.style.display = 'none';
    });
    var state = current();

    var close = el('button', 'ccw-sheet-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.innerHTML = CLOSE;
    close.addEventListener('click', function () { history.back(); });

    var bar = el('div', 'ccw-sheet-bar');
    var h = el('h2', null, 'Appearance');
    h.id = 'ccw-appearance-title';
    bar.appendChild(h);
    bar.appendChild(close);

    // mode
    var modeCard = el('div', 'ccw-card ccw-appearance');
    modeCard.appendChild(el('h4', null, 'Mode'));
    var seg = el('div', 'ccw-segmented');
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', 'Mode');
    MODES.forEach(function (m) {
      var b = el('button', null, m.name);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(m.id === state.mode));
      b.addEventListener('click', function () {
        if (m.id === state.mode || CCW.isExperimental(state.theme)) return;
        state.mode = m.id;
        refresh();
        save(state.mode, state.theme); // native recreates the screen for this
      });
      seg.appendChild(b);
    });
    modeCard.appendChild(seg);
    var modeNote = el('p', 'ccw-mode-note', 'The experimental design is always dark.');
    modeCard.appendChild(modeNote);

    // themes
    var themeCard = el('div', 'ccw-card ccw-appearance');
    themeCard.appendChild(el('h4', null, 'Theme'));
    var grid = el('div', 'ccw-swatches');
    grid.setAttribute('role', 'radiogroup');
    grid.setAttribute('aria-label', 'Theme');
    THEMES.forEach(function (t) {
      var b = el('button', 'ccw-swatch');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(t.id === state.theme));
      var dot = el('span', 'ccw-swatch-dot');
      dot.style.background = 'linear-gradient(135deg, ' + t.a + ' 0 50%, ' + t.b + ' 50% 100%)';
      dot.innerHTML = CHECK;
      b.appendChild(dot);
      b.appendChild(el('span', 'ccw-swatch-name', t.name));
      b.addEventListener('click', function () { choose(t.id); });
      b.dataset.theme = t.id;
      grid.appendChild(b);
    });
    themeCard.appendChild(grid);

    // experimental design
    var xCard = el('div', 'ccw-card ccw-appearance ccw-x-card');
    var xHead = el('h4', null, 'Experimental design');
    xHead.appendChild(el('span', 'ccw-beta', 'Beta'));
    xCard.appendChild(xHead);
    xCard.appendChild(el('p', 'ccw-x-intro', 'A darker, bolder look with new type, rounder cards and a glowing tab bar. Still being worked on.'));
    var xGrid = el('div', 'ccw-x-themes');
    xGrid.setAttribute('role', 'radiogroup');
    xGrid.setAttribute('aria-label', 'Experimental design');
    EXPERIMENTAL.forEach(function (t) {
      var b = el('button', 'ccw-x-theme');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.theme = t.id;
      var art = el('span', 'ccw-x-art');
      art.style.background = t.bg;
      art.style.color = t.a;
      art.innerHTML = TRACK;
      var dot = el('span', 'ccw-x-dot');
      dot.style.background = t.b;
      art.appendChild(dot);
      b.appendChild(art);
      b.appendChild(el('span', 'ccw-x-name', t.name));
      b.addEventListener('click', function () { choose(t.id); });
      xGrid.appendChild(b);
    });
    xCard.appendChild(xGrid);

    function refresh() {
      var x = CCW.isExperimental(state.theme);
      [].forEach.call(seg.children, function (btn, i) {
        btn.setAttribute('aria-checked', String(MODES[i].id === state.mode));
        btn.disabled = x;
      });
      modeCard.classList.toggle('ccw-locked', x);
      [].forEach.call(grid.children, function (btn) {
        btn.setAttribute('aria-checked', String(btn.dataset.theme === state.theme));
      });
      [].forEach.call(xGrid.children, function (btn) {
        btn.setAttribute('aria-checked', String(btn.dataset.theme === state.theme));
      });
    }

    function choose(id) {
      if (id === state.theme) return;
      var wasX = CCW.isExperimental(state.theme);
      var isX = CCW.isExperimental(id);
      if (isX && !wasX) {
        CCW.settings.set('mode_before_x', state.mode);
        state.mode = 'dark';
      } else if (!isX && wasX) {
        state.mode = CCW.settings.get('mode_before_x', 'system');
      }
      state.theme = id;
      refresh();
      save(state.mode, state.theme);
    }
    refresh();

    sheet = el('div', 'ccw-sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'ccw-appearance-title');
    var body = el('div', 'ccw-sheet-body');
    body.appendChild(modeCard);
    body.appendChild(themeCard);
    body.appendChild(xCard);
    body.appendChild(el('p', 'ccw-fine', 'The theme colours buttons, links and the tab bar. Your recaps keep their own colours.'));
    if (CCW.setup) {
      var again = el('button', 'ccw-btn ccw-btn-secondary ccw-setup-again', 'Run the setup again');
      again.type = 'button';
      again.addEventListener('click', function () {
        history.back();
        setTimeout(function () { CCW.setup.open(); }, 120);
      });
      body.appendChild(again);
    }
    sheet.appendChild(bar);
    sheet.appendChild(body);
    document.body.appendChild(sheet);
    document.documentElement.classList.add('ccw-sheet-open');
    history.pushState({ ccwSheet: 'appearance' }, '');
    window.addEventListener('popstate', onPop);
    close.focus();
  }

  function onPop() {
    window.removeEventListener('popstate', onPop);
    if (!sheet) return;
    sheet.remove();
    sheet = null;
    document.documentElement.classList.remove('ccw-sheet-open');
  }

  // Above every "About this app" entry (30-app-about.js adds those).
  function addMenuEntries() {
    var abouts = document.querySelectorAll('#submenu_container .ccw-menu-about');
    if (!abouts.length) return false;
    abouts.forEach(function (about) {
      if (about.previousElementSibling && about.previousElementSibling.classList.contains('ccw-menu-appearance')) return;
      var a = el('a', 'ccw-menu-appearance', 'Appearance');
      a.href = '#appearance';
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        open();
      });
      about.parentNode.insertBefore(a, about);
    });
    return true;
  }

  CCW.appearance = { open: open, current: current, set: save, THEMES: THEMES, EXPERIMENTAL: EXPERIMENTAL };

  var container = document.getElementById('submenu_container');
  if (!addMenuEntries() && container) {
    var mo = new MutationObserver(function () { if (addMenuEntries()) mo.disconnect(); });
    mo.observe(container, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 10000);
  }
});
