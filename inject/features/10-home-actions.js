// Home screen actions for signed-out visitors: "Log in" and "Join" buttons
// under the welcome logo, so the first screen has an obvious next step.
// (The site's older home had a photo stage, #stage .center; the current one
// has a panorama and a text section, where the buttons go under the heading.
// Signed out, the bottom nav is hidden, so these are the way in.)
// Both reuse the site's own links, so the site keeps owning the behaviour
// (the login popup, the join page). Styles: inject/styles/30-home.css.

function homeSlot() {
  var stage = document.querySelector('#stage .center');
  if (stage) return { node: stage, onPage: false };
  if (location.pathname !== '/') return null;
  var section = document.querySelector('#main_content > section');
  var heading = section && section.querySelector('h1, h2');
  return heading ? { node: section, after: heading, onPage: true } : null;
}

CCW.feature('home-actions', function () {
  if (!homeSlot()) return;
  if (!document.body.classList.contains('anonymous')) return;

  // The site's script fills the menus after DOMContentLoaded, so wait for the
  // links (give up after 10s).
  if (build()) return;
  var mo = new MutationObserver(function () {
    if (build()) mo.disconnect();
  });
  mo.observe(document.getElementById('submenu_container') || document.body, { childList: true, subtree: true });
  setTimeout(function () { mo.disconnect(); }, 10000);
});

function build() {
  var slot = homeSlot();
  if (!slot) return true; // nothing to do
  if (document.querySelector('.ccw-home-actions')) return true;

  var siteLogin = document.querySelector('#submenu_container a.login');
  var siteJoin = document.querySelector('#submenu_container a[href$="/account/join"]');
  if (!siteLogin && !siteJoin) return false;

  var row = document.createElement('div');
  row.className = 'ccw-home-actions' + (slot.onPage ? ' ccw-on-page' : '');

  function action(label, cls, target) {
    if (!target) return;
    var a = document.createElement('a');
    a.className = cls;
    a.textContent = label;
    a.href = target.getAttribute('href') || '#';
    a.addEventListener('click', function (ev) {
      ev.preventDefault();
      target.click(); // the site's handler opens its popup or navigates
    });
    row.appendChild(a);
  }

  // Use the site's own (translated) link text when it has it.
  action((siteLogin && siteLogin.textContent.trim()) || 'Log in', 'ccw-primary', siteLogin);
  action((siteJoin && siteJoin.textContent.trim()) || 'Join', 'ccw-secondary', siteJoin);
  if (slot.after) slot.node.insertBefore(row, slot.after.nextSibling);
  else slot.node.appendChild(row);
  return true;
}
