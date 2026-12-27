/* XAMLE AGRI — service worker : installation et fonctionnement hors connexion.
 * Changez VERSION à chaque mise à jour pour forcer le rafraîchissement du cache. */
var VERSION = 'xamle-v20261227f';
var LOGOS = 'xamle-logos-v1';
// Audios wolof : gardés dans le téléphone dès l'installation, pour écouter sans réseau.
// Ce cache n'est pas vidé à chaque mise à jour. Changer AUDIO seulement si un audio est réenregistré.
var AUDIO = 'xamle-audio-v1';
var AUDIO_FILES = [
  './assets/audio/wo/fiche-gie.mp3',
  './assets/audio/wo/fiche-ninea.mp3',
  './assets/audio/wo/fiche-rccm.mp3',
  './assets/audio/wo/h-conseiller.mp3',
  './assets/audio/wo/h-formaliser.mp3',
  './assets/audio/wo/h-vendre.mp3',
  './assets/audio/wo/mode-choix.mp3',
  './assets/audio/wo/mode-ecouter.mp3',
  './assets/audio/wo/mode-lire.mp3',
  './assets/audio/wo/o-titre.mp3',
  './assets/audio/wo/q-personnes.mp3',
  './assets/audio/wo/q-vous.mp3',
  './assets/audio/wo/suivi-fin.mp3',
  './assets/audio/wo/v-prix.mp3',
  './assets/audio/wo/v-produit.mp3',
  './assets/audio/wo/v-publie.mp3',
  './assets/audio/wo/v-publier.mp3',
  './assets/audio/wo/v-quantite.mp3'
];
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
  cacheAudios(); // en plus, sans bloquer l'installation si le réseau coupe
});

function cacheAudios() {
  return caches.open(AUDIO).then(function (c) {
    return Promise.all(AUDIO_FILES.map(function (f) {
      var u = new URL(f, self.location).href;
      return c.match(u).then(function (hit) {
        if (hit) return;
        return fetch(u).then(function (res) { if (res.ok) return c.put(u, res); }).catch(function () {});
      });
    }));
  });
}

// Lecture d'un audio gardé : les lecteurs audio demandent parfois un morceau (« Range »)
function fromAudioCache(req, cached) {
  var range = req.headers.get('range');
  if (!range) return Promise.resolve(cached);
  return cached.arrayBuffer().then(function (buf) {
    var m = /bytes=(\d*)-(\d*)/.exec(range) || [];
    var start = m[1] ? parseInt(m[1], 10) : 0;
    var end = m[2] ? Math.min(parseInt(m[2], 10), buf.byteLength - 1) : buf.byteLength - 1;
    return new Response(buf.slice(start, end + 1), { status: 206, headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + buf.byteLength,
      'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
  });
}

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION && k !== LOGOS && k !== AUDIO; }).map(function (k) { return caches.delete(k); }));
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
  if (url.pathname.indexOf('/assets/audio/') !== -1) {
    var akey = url.origin + url.pathname;
    e.respondWith(caches.open(AUDIO).then(function (c) {
      return c.match(akey).then(function (hit) {
        if (hit) return fromAudioCache(req, hit);
        return fetch(akey).then(function (res) {
          if (!res.ok) return res;
          return c.put(akey, res.clone()).then(function () { return fromAudioCache(req, res); });
        });
      });
    }));
    return;
  }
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
