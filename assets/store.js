/* =====================================================================
 * XAMLE AGRI (version statique) — stockage local et navigation
 * Tout est enregistré dans le navigateur du visiteur (localStorage).
 * ===================================================================== */
(function () {
  'use strict';
  var KEY = 'xamle_agri_demo_v1';
  var memory = {};

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return memory; }
  }
  // Libère de la place quand le téléphone refuse d'enregistrer (photos trop lourdes)
  function compact(obj) {
    var st = obj.state || {}, d = st.dossier;
    // Pièces d'un dossier déjà envoyé : elles sont chez XAMLE AGRI, inutile de les garder ici
    if (d && d.envoyeLe && d.pieces) d.pieces = {};
    // Photos des offres déjà publiées en ligne : la base les garde
    (st.publishedProducts || []).forEach(function (p) { if (p.remote && p.photo && p.photo.length > 40000) p.photo = null; });
    // Vieilles notifications
    if (st.notifications && st.notifications.length > 30) st.notifications = st.notifications.slice(0, 30);
    return obj;
  }
  function save(obj) {
    memory = obj;
    try { localStorage.setItem(KEY, JSON.stringify(obj)); Store.lastError = null; return true; } catch (e) {}
    try { localStorage.setItem(KEY, JSON.stringify(compact(obj))); Store.lastError = null; return true; } catch (e2) {}
    // Dernier recours : on garde l'essentiel (profil, numéro, dossier sans pièces)
    try {
      var st = obj.state || {}, keep = {};
      Object.keys(st).forEach(function (k) { if (k !== 'publishedProducts' && k !== 'cartes') keep[k] = st[k]; });
      keep.publishedProducts = (st.publishedProducts || []).map(function (p) { var q = {}; Object.keys(p).forEach(function (k) { if (k !== 'photo') q[k] = p[k]; }); return q; });
      keep.cartes = {};
      Object.keys(st.cartes || {}).forEach(function (k) { keep.cartes[k] = { demande: (st.cartes[k] || {}).demande }; });
      if (keep.dossier) { keep.dossier = JSON.parse(JSON.stringify(keep.dossier)); keep.dossier.pieces = {}; }
      var slim = {}; Object.keys(obj).forEach(function (k) { slim[k] = obj[k]; }); slim.state = keep;
      localStorage.setItem(KEY, JSON.stringify(slim));
      Store.lastError = 'compact';
      return true;
    } catch (e3) { Store.lastError = 'quota'; return false; }
  }

  var Store = {
    get: function () { return load(); },
    set: function (patch) { var s = load(); Object.keys(patch).forEach(function (k) { s[k] = patch[k]; }); Store.saved = save(s); return s; },
    clear: function () { memory = {}; try { localStorage.removeItem(KEY); } catch (e) {} },
    defaultState: function (profile) {
      var s = JSON.parse(JSON.stringify(window.XAMLE_DEFAULT_STATE));
      s.orgName = profile.org || 'Votre structure';
      s.formalization.phonePay = profile.phone || '77 000 00 00';
      s.userRole = profile.type === 'ACHETEUR' ? 'ACHETEUR' : 'PRODUCTEUR';
      s.voiceLang = profile.lang === 'WO' ? 'WO' : 'FR';
      return s;
    },
    formatPhone: function (d) {
      return d.length === 9 ? d.slice(0, 2) + ' ' + d.slice(2, 5) + ' ' + d.slice(5, 7) + ' ' + d.slice(7) : d;
    },
    /** Redirige selon l'étape du parcours. page = 'connexion' | 'code' | 'profil' | 'app' */
    guard: function (page) {
      var s = load();
      var go = function (u) { location.replace(u); return false; };
      if (page === 'connexion') {
        if (s.verified) return go(s.profile ? 'app.html' : 'profil.html');
      } else if (page === 'code') {
        if (s.verified) return go(s.profile ? 'app.html' : 'profil.html');
        if (!s.otp && !s.smsSent) return go('index.html');
      } else if (page === 'profil') {
        if (!s.verified) return go('index.html');
      } else if (page === 'app') {
        if (!s.verified) return go('index.html');
        if (!s.profile) return go('profil.html');
      }
      return true;
    },
    /** Arachide, riz et mil sont regroupés sous « Céréales locales ». */
    normFilieres: function (list) {
      var out = [];
      (list || []).forEach(function (f) {
        if (f === 'Arachide' || f === 'Riz' || f === 'Mil') f = 'Céréales locales';
        if (f === 'Pisciculture') f = 'Poissonnerie';
        if (out.indexOf(f) === -1) out.push(f);
      });
      return out;
    },
    logout: function () { Store.clear(); location.replace('index.html'); }
  };

  window.XamleStore = Store;
})();

/* ---------- Application installable (PWA) ---------- */
(function () {
  'use strict';
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
  var deferred = null;
  function showInstall(show) {
    document.querySelectorAll('[data-install]').forEach(function (el) { el.classList.toggle('hidden', !show); });
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    showInstall(true);
  });
  window.addEventListener('appinstalled', function () { deferred = null; showInstall(false); });
  window.installApp = function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.finally(function () { deferred = null; showInstall(false); });
  };
})();
