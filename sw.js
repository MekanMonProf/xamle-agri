/* XAMLE AGRI — service worker : installation et fonctionnement hors connexion.
 * Changez VERSION à chaque mise à jour pour forcer le rafraîchissement du cache. */
var VERSION = 'xamle-v20261220d';
var LOGOS = 'xamle-logos-v1';
var CORE = [
  './', './index.html', './code.html', './profil.html', './app.html', './manifest.webmanifest',
  './assets/app.css', './assets/app.js', './assets/remote.js', './assets/auth.js', './assets/store.js', './assets/data.js', './assets/otp.js',
  './assets/vendor/lucide.min.js', './assets/logo-full.png', './assets/logo-mark.png', './assets/favicon.png',
  './assets/icon-192.png', './assets/icon-512.png',
  './assets/img/formalisation.jpg', './assets/img/assistance.jpg', './assets/img/b2b.jpg', './assets/img/opportunites.jpg',
  './assets/img/act/maraichage.jpg', './assets/img/act/fruits.jpg', './assets/img/act/cereales.jpg', './assets/img/act/elevage.jpg', './assets/img/act/aviculture.jpg',
  './assets/img/act/pisciculture.jpg', './assets/img/act/apiculture.jpg', './assets/img/act/transformation.jpg',
  './assets/img/sae/fongip.png', './assets/img/sae/fonstab.png', './assets/img/sae/plasepri.png',
  './assets/img/sae/asn.png', './assets/img/sae/dpme.png', './assets/img/sae/adepme.png', './assets/img/sae/onfp.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION && k !== LOGOS; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Pages : réseau d'abord (contenu à jour), cache si hors connexion.
// Fichiers statiques : cache d'abord (rapide), mis à jour en arrière-plan.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  // Logos officiels des SAE (sites externes) : gardés en cache pour le hors connexion.
  if (req.method === 'GET' && req.destination === 'image' && new URL(req.url).origin !== location.origin) {
    e.respondWith(caches.open(LOGOS).then(function (c) {
      return c.match(req.url).then(function (cached) {
        var network = fetch(req).then(function (res) { if (res.ok || res.type === 'opaque') c.put(req.url, res.clone()); return res; }).catch(function () { return cached; });
        return cached || network;
      });
    }));
    return;
  }
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  var url = new URL(req.url);
  var key = url.origin + url.pathname + (req.mode === 'navigate' ? '' : url.search); // ?v=... : une nouvelle version est rechargée

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (res) {
      var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(key, copy); });
      return res;
    }).catch(function () {
      return caches.match(key).then(function (r) { return r || caches.match('./index.html'); });
    }));
    return;
  }

  e.respondWith(caches.match(key).then(function (c) { return c || (url.search ? undefined : caches.match(url.origin + url.pathname)); }).then(function (cached) {
    var network = fetch(req).then(function (res) {
      if (res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(key, copy); }); }
      return res;
    }).catch(function () { return cached; });
    return cached || network;
  }));
});
