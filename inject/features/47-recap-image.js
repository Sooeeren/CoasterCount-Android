// Recap images: a 1080×1920 PNG (story size, fits Instagram/WhatsApp
// status and most chats) drawn on a canvas from the recap's data, not a
// screenshot, so it always looks the same and stays sharp.
//
// Saving goes to Pictures/Coaster-Count, sharing opens Android's share
// sheet; both through MainActivity (window.CCWNative). Without it (desktop
// testing) the image downloads instead.

(function () {
  var W = 1080, H = 1920;
  var FONT = 'Montserrat, system-ui, sans-serif';
  var TRACK = 'M-20 170 L40 170 C70 170 80 40 120 40 C150 40 160 190 200 190 C240 190 245 90 280 90 C310 90 320 150 350 150 C375 150 385 120 420 120';
  var C = {
    ink: '#0d0d12', lime: '#c6f432', pink: '#ff3d8b', amber: '#ffb000',
    blue: '#1d34e0', purple: '#7a2cff', teal: '#00c9ad', white: '#ffffff',
  };

  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('900 100px Montserrat'),
      document.fonts.load('700 40px Montserrat'),
    ]).catch(function () {});
  }

  function canvas() {
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  }

  function font(g, weight, size) { g.font = weight + ' ' + size + 'px ' + FONT; }

  // Largest size (≤ max) at which text fits the width.
  function fit(g, text, weight, max, width) {
    var size = max;
    font(g, weight, size);
    while (size > 20 && g.measureText(text).width > width) {
      size -= 4;
      font(g, weight, size);
    }
    return size;
  }

  function ellipsize(g, text, width) {
    if (g.measureText(text).width <= width) return text;
    while (text.length > 1 && g.measureText(text + '…').width > width) text = text.slice(0, -1);
    return text.trim() + '…';
  }

  // Word-wrap into at most `lines` lines.
  function wrap(g, text, width, lines) {
    var words = String(text).split(/\s+/), out = [], cur = '';
    words.forEach(function (w) {
      var t = cur ? cur + ' ' + w : w;
      if (g.measureText(t).width <= width || !cur) cur = t;
      else { out.push(cur); cur = w; }
    });
    if (cur) out.push(cur);
    if (out.length > lines) {
      out = out.slice(0, lines);
      out[lines - 1] = ellipsize(g, out[lines - 1] + '…', width);
    }
    return out;
  }

  function track(g, x, y, w, h, color, ties) {
    var p = new Path2D();
    p.addPath(new Path2D(TRACK), new DOMMatrix().translate(x, y).scale(w / 400, h / 220));
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = color;
    if (ties) {
      g.globalAlpha = 0.35;
      g.lineWidth = 36;
      g.setLineDash([5, 26]);
      g.stroke(p);
      g.setLineDash([]);
      g.globalAlpha = 1;
    }
    g.lineWidth = 14;
    g.stroke(p);
    g.restore();
  }

  function rrect(g, x, y, w, h, r, fill) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r);
    else g.rect(x, y, w, h);
    g.fillStyle = fill;
    g.fill();
  }

  function sticker(g, cx, cy, r, angle, fill, ink, big, small) {
    g.save();
    g.translate(cx, cy);
    g.rotate(angle * Math.PI / 180);
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    fit(g, big, 900, r * 0.75, r * 1.6);
    g.fillText(big, 0, small ? r * 0.18 : r * 0.25);
    if (small) {
      font(g, 800, Math.round(r * 0.2));
      g.fillText(small.toUpperCase(), 0, r * 0.5);
    }
    g.restore();
  }

  function text(g, t, x, y, weight, size, color, align) {
    font(g, weight, size);
    g.fillStyle = color;
    g.textAlign = align || 'left';
    g.textBaseline = 'alphabetic';
    g.fillText(t, x, y);
  }

  function spaced(g, t, x, y, size, color, spacing) {
    font(g, 800, size);
    g.fillStyle = color;
    g.textAlign = 'left';
    try { g.letterSpacing = spacing + 'px'; } catch (e) {}
    g.fillText(t.toUpperCase(), x, y);
    try { g.letterSpacing = '0px'; } catch (e) {}
  }

  function grain(g) {
    // light noise, like the screens
    var n = document.createElement('canvas');
    n.width = n.height = 128;
    var ng = n.getContext('2d');
    var img = ng.createImageData(128, 128);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 14;
    }
    ng.putImageData(img, 0, 0);
    g.save();
    g.fillStyle = g.createPattern(n, 'repeat');
    g.fillRect(0, 0, W, H);
    g.restore();
  }

  function footer(g, color) {
    text(g, 'Coaster-Count for Android', W / 2, H - 70, 700, 30, color, 'center');
  }

  // ── year ──────────────────────────────────────────────────────────────
  function year(m, persona) {
    return fontsReady().then(function () {
      var c = canvas(), g = c.getContext('2d');
      g.fillStyle = C.ink;
      g.fillRect(0, 0, W, H);

      track(g, -60, 120, W + 120, 360, C.lime, true);

      spaced(g, 'My year on the rails', 80, 600, 34, C.lime, 6);
      // big year, second half outlined
      font(g, 900, 330);
      g.fillStyle = C.white;
      g.textAlign = 'left';
      try { g.letterSpacing = '-22px'; } catch (e) {}
      g.fillText(m.year.slice(0, 2), 62, 900);
      g.lineWidth = 8;
      g.strokeStyle = C.lime;
      g.strokeText(m.year.slice(2), 260, 1150);
      try { g.letterSpacing = '0px'; } catch (e) {}

      // stat grid
      var stats = [
        [m.total, m.total === 1 ? 'ride' : 'rides', C.pink, '#1a0010'],
        ['+' + m.newCredits, 'new credits', C.lime, '#10140a'],
        [m.parksDistinct || m.visits || 0, 'parks', C.amber, '#241300'],
        [m.rideDays, 'park days', C.white, C.ink],
      ];
      stats.forEach(function (s, i) {
        var x = 80 + (i % 2) * 470, y = 1230 + Math.floor(i / 2) * 210;
        rrect(g, x, y, 450, 190, 36, s[2]);
        var size = fit(g, String(s[0]), 900, 110, 390);
        text(g, String(s[0]), x + 32, y + 30 + size * 0.78, 900, size, s[3]);
        text(g, s[1].toUpperCase(), x + 34, y + 165, 800, 26, s[3]);
      });

      // number one
      var top = m.mostRidden[0];
      if (top) {
        spaced(g, 'Number one', 80, 1705, 28, 'rgba(255,255,255,0.7)', 5);
        font(g, 800, 44);
        text(g, ellipsize(g, top.name, 760), 80, 1770, 800, 44, C.white);
        text(g, top.count + '×', W - 80, 1770, 900, 44, C.lime, 'right');
      }

      if (persona) sticker(g, 880, 640, 150, 12, C.pink, '#1a0010', persona.name.replace(/^The /, ''), 'that’s you');

      grain(g);
      footer(g, 'rgba(255,255,255,0.6)');
      return c;
    });
  }

  // ── day ───────────────────────────────────────────────────────────────
  function day(m, ctx) {
    return fontsReady().then(function () {
      var c = canvas(), g = c.getContext('2d');
      g.fillStyle = C.blue;
      g.fillRect(0, 0, W, H);

      // ghost weekday
      font(g, 900, 300);
      g.fillStyle = 'rgba(255,255,255,0.07)';
      g.textAlign = 'right';
      g.fillText(ctx.fmtDate(m.date, { weekday: 'short' }).toUpperCase(), W + 30, 300);

      spaced(g, 'My day on the rails', 80, 190, 34, C.lime, 6);
      var date = ctx.fmtDate(m.date, { day: 'numeric', month: 'long', year: 'numeric' });
      text(g, date, 80, 262, 800, 56, C.white);
      var parks = m.parks.map(function (p) { return p.key; });
      if (parks.length) {
        font(g, 600, 40);
        text(g, ellipsize(g, parks.join(' · '), W - 160), 80, 322, 600, 40, 'rgba(255,255,255,0.85)');
      }

      // giant total
      var total = String(m.total);
      var size = fit(g, total, 900, 420, 640);
      try { g.letterSpacing = '-18px'; } catch (e) {}
      text(g, total, 62, 380 + size * 0.8, 900, size, C.white);
      font(g, 900, size);
      var tw = g.measureText(total).width;
      try { g.letterSpacing = '0px'; } catch (e) {}
      text(g, m.total === 1 ? 'ride' : 'rides', 62 + tw + 20, 380 + size * 0.8, 900, 80, C.lime);

      var facts = [m.different + (m.different === 1 ? ' coaster' : ' coasters')];
      if (m.rerides) facts.push(m.rerides + (m.rerides === 1 ? ' reride' : ' rerides'));
      if (m.newCredits) facts.push('+' + m.newCredits + ' new');
      text(g, facts.join('  ·  '), 80, 380 + size * 0.8 + 80, 700, 40, C.white);

      track(g, -60, 860, W + 120, 260, C.lime, true);

      // ride of the day + on the rails
      var y = 1170;
      var topC = m.coasters[0];
      if (topC) {
        rrect(g, 60, y, 560, 330, 44, C.pink);
        spaced(g, 'Ride of the day', 100, y + 70, 26, '#1a0010', 4);
        font(g, 900, 56);
        wrap(g, topC.row.name, 380, 3).forEach(function (l, i) {
          text(g, l, 100, y + 145 + i * 58, 900, 56, '#1a0010');
        });
        sticker(g, 545, y + 270, 92, -12, C.ink, C.lime, topC.rides + '×', topC.rides === 1 ? 'ride' : 'rides');
      }
      var span = m.firstTime && m.lastTime && m.firstTime !== m.lastTime ? CCW.recapUI.timeSpan(m.firstTime, m.lastTime) : '';
      rrect(g, 650, y, 370, 330, 44, C.lime);
      if (span) {
        spaced(g, 'On the rails', 690, y + 70, 26, '#10140a', 4);
        font(g, 900, 68);
        wrap(g, span, 300, 2).forEach(function (l, i) { text(g, l, 690, y + 160 + i * 70, 900, 68, '#10140a'); });
        text(g, m.firstTime + ' → ' + m.lastTime, 690, y + 290, 800, 30, '#10140a');
      } else {
        spaced(g, 'Your count', 690, y + 70, 26, '#10140a', 4);
        text(g, String(m.creditAfter || m.different), 690, y + 200, 900, 110, '#10140a');
      }

      // the rest of the day, compact
      var rest = m.coasters.slice(1, 5);
      rest.forEach(function (e, i) {
        var ly = 1570 + i * 58;
        font(g, 700, 38);
        text(g, ellipsize(g, e.row.name, 760), 80, ly, 700, 38, C.white);
        text(g, e.rides + '×', W - 80, ly, 900, 38, C.lime, 'right');
      });
      if (m.coasters.length > 5) text(g, '+' + (m.coasters.length - 5) + ' more', 80, 1570 + 4 * 58, 700, 32, 'rgba(255,255,255,0.7)');

      grain(g);
      footer(g, 'rgba(255,255,255,0.65)');
      return c;
    });
  }

  // ── save / share ──────────────────────────────────────────────────────
  function base64(c) { return c.toDataURL('image/png').split(',')[1]; }

  function download(c, name) {
    var a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = name + '.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // No native bridge on iOS: the share sheet (Web Share with a file) saves
  // to Photos and shares. Elsewhere the image downloads.
  function webShare(c, name) {
    if (!navigator.canShare || !window.File) return null;
    return new Promise(function (resolve) { c.toBlob(resolve, 'image/png'); }).then(function (blob) {
      var file = new File([blob], name + '.png', { type: 'image/png' });
      if (!navigator.canShare({ files: [file] })) return null;
      return navigator.share({ files: [file] }).then(
        function () { return ''; },
        function (e) { return e && e.name === 'AbortError' ? '' : "Couldn't share the image."; }
      );
    });
  }

  function fallback(c, name) {
    var shared = CCW.platform === 'ios' ? webShare(c, name) : null;
    return Promise.resolve(shared).then(function (r) {
      if (r !== null) return r;
      download(c, name);
      return 'Downloaded';
    });
  }

  function save(c, name) {
    var n = window.CCWNative;
    if (n && n.saveImage) {
      return Promise.resolve(n.saveImage(base64(c), name) ? 'Saved to Pictures › Coaster-Count' : "Couldn't save the image.");
    }
    return fallback(c, name);
  }

  function share(c, name) {
    var n = window.CCWNative;
    if (n && n.shareImage) return Promise.resolve(n.shareImage(base64(c), name) ? '' : "Couldn't share the image.");
    return fallback(c, name);
  }

  CCW.recapImage = {
    year: function (m, persona) { return year(m, persona); },
    day: function (m, ctx) { return day(m, ctx); },
    save: save,
    share: share,
  };
})();
