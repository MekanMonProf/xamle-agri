/* =====================================================================
 * XAMLE AGRI — Espace conseiller
 * Le conseiller se connecte (compte Supabase listé dans public.conseillers),
 * voit les dossiers envoyés depuis l'application et les fait avancer.
 * Le téléphone du producteur relit le statut toutes les quelques secondes.
 * ===================================================================== */
(function () {
  'use strict';

  var URL_ = window.XamleRemote.url, KEY = window.XamleRemote.key;
  var SESSION_KEY = 'xamle_conseiller_session';
  var ETAPES = ['Dossier envoyé', 'Vérification par un conseiller', 'Paiement des frais (Wave / Orange Money)', 'Dépôt auprès de l\'autorité judiciaire', 'Documents disponibles'];
  var COURT = ['Reçu', 'Vérification', 'Paiement', 'Dépôt', 'Terminé'];
  // Producteur déjà formalisé ailleurs : simple vérification de ses papiers (statut 1 reçu → 5 vérifié)
  function isVerif(d) { return d.type === 'VERIFICATION'; }
  function court(d) { return isVerif(d) ? (d.statut >= 5 ? 'Vérifié' : 'À vérifier') : COURT[d.statut - 1]; }
  var MSG_VERIF = {
    1: 'Vos papiers sont bien reçus. Un conseiller XAMLE AGRI est en train de les vérifier.',
    5: 'Félicitations ! Vos papiers sont vérifiés. Vous pouvez maintenant vendre au Marché et demander des aides dans l\'application XAMLE AGRI.'
  };
  var PILL = ['bg-amber-100 text-amber-900', 'bg-xamle-blueLight text-xamle-blue', 'bg-xamle-blueLight text-xamle-blue', 'bg-xamle-blueLight text-xamle-blue', 'bg-xamle-greenPale text-xamle-green'];

  var justMoved = null, lastSig = null, session = null, dossiers = [], selected = null, seen = {}, firstLoad = true, confirmDel = false, busy = false;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icons() { try { lucide.createIcons(); } catch (e) {} }
  function fmtDate(iso, withTime) {
    var d = new Date(iso);
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + (withTime ? ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '');
  }
  function ago(iso) {
    var s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'à l\'instant';
    if (s < 3600) return 'il y a ' + Math.round(s / 60) + ' min';
    if (s < 86400) return 'il y a ' + Math.round(s / 3600) + ' h';
    return fmtDate(iso);
  }

  // ---------- Session (connexion e-mail + mot de passe) ----------
  function saveSession(s) {
    session = s;
    try { s ? sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)) : sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
  }
  function auth(grant, body) {
    return fetch(URL_ + '/auth/v1/token?grant_type=' + grant, {
      method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error_description || j.msg || j.message || 'Connexion refusée');
        return { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000, email: j.user && j.user.email };
      });
    });
  }
  function token() {
    if (!session) return Promise.reject(new Error('non connecté'));
    if (Date.now() < session.exp) return Promise.resolve(session.access);
    return auth('refresh_token', { refresh_token: session.refresh }).then(function (s) { saveSession(s); return s.access; });
  }
  function api(path, opts) {
    opts = opts || {};
    return token().then(function (t) {
      var h = { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', Accept: 'application/json' };
      if (opts.prefer) h.Prefer = opts.prefer;
      return fetch(URL_ + '/rest/v1/' + path, { method: opts.method || 'GET', headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined });
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) {
        if (/42501|permission denied/.test(t)) throw new Error('Droits manquants sur la table « dossiers » (relancer le script dossiers.sql).');
        if (r.status === 401) { logout(); throw new Error('Session expirée'); }
        throw new Error(t.slice(0, 200));
      });
      return r.status === 204 ? null : r.json();
    });
  }

  // ---------- Écrans ----------
  function showLogin(msg) {
    $('cs-app').classList.add('hidden'); $('cs-user').classList.add('hidden'); $('cs-user').classList.remove('flex');
    $('cs-login').classList.remove('hidden');
    var e = $('cs-login-err');
    if (msg) { e.textContent = msg; e.classList.remove('hidden'); } else e.classList.add('hidden');
  }
  function showApp() {
    $('cs-login').classList.add('hidden'); $('cs-app').classList.remove('hidden');
    $('cs-user').classList.remove('hidden'); $('cs-user').classList.add('flex');
    $('cs-email').textContent = session.email || '';
    refresh(); setTimeout(function () { refreshRelations(); refreshAides(); }, 300);
  }
  function logout() { saveSession(null); dossiers = []; selected = null; showLogin(); }

  $('cs-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var btn = ev.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Connexion…';
    auth('password', { email: $('cs-in-email').value.trim(), password: $('cs-in-pass').value })
      .then(function (s) { saveSession(s); $('cs-in-pass').value = ''; showApp(); })
      .catch(function (e) { showLogin(/invalid/i.test(e.message) ? 'E-mail ou mot de passe incorrect.' : e.message); })
      .then(function () { btn.disabled = false; btn.textContent = 'Se connecter'; });
  });
  $('cs-logout').addEventListener('click', logout);

  // ---------- Données ----------
  function refresh() {
    if (!session || busy) return;
    api('dossiers?select=*&order=cree_le.desc').then(function (rows) {
      var fresh = {};
      rows.forEach(function (r) { if (!firstLoad && !seen[r.id]) fresh[r.id] = true; seen[r.id] = true; });
      var sig = rows.map(function (r) { return r.id + r.maj_le; }).join('|');
      if (sig === lastSig && !Object.keys(fresh).length) { $('cs-refresh').textContent = 'Mis à jour ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); return; }
      lastSig = sig;
      dossiers = rows;
      if (!selected && rows.length) selected = rows[0].id;
      if (Object.keys(fresh).length) { selected = Object.keys(fresh)[0]; confirmDel = false; ding(); }
      firstLoad = false;
      if (!rows.length && session && !isConseillerChecked) checkConseiller();
      render(fresh);
      $('cs-refresh').textContent = 'Mis à jour ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }).catch(function (e) {
      $('cs-refresh').textContent = navigator.onLine ? 'Erreur' : 'Hors ligne';
      if (navigator.onLine && !dossiers.length) $('cs-list').innerHTML = '<p class="p-5 text-sm text-red-700">' + esc(e.message) + '</p>';
      console.warn(e.message);
    });
  }
  var isConseillerChecked = false, notConseiller = false;
  function checkConseiller() {
    isConseillerChecked = true;
    api('rpc/est_conseiller', { method: 'POST', body: {} }).then(function (ok) { notConseiller = !ok; render({}); }).catch(function () {});
  }
  function ding() {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)(), o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.15, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.5);
    } catch (e) {}
  }

  function update(id, patch, msg) {
    busy = true;
    return api('dossiers?id=eq.' + id, { method: 'PATCH', body: patch, prefer: 'return=representation' }).then(function (rows) {
      busy = false;
      if (rows && rows[0]) dossiers = dossiers.map(function (d) { return d.id === id ? rows[0] : d; });
      render({}); if (msg) toast(msg);
    }).catch(function (e) { busy = false; toast('Erreur : ' + e.message); });
  }

  // ---------- Rendu ----------
  function stat(icon, label, n, cls) {
    return '<div class="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3"><span class="w-11 h-11 rounded-xl flex items-center justify-center ' + cls + '"><i data-lucide="' + icon + '" class="w-5 h-5"></i></span>' +
      '<span><span class="block text-2xl font-extrabold leading-none">' + n + '</span><span class="block text-xs text-slate-500 mt-1">' + label + '</span></span></div>';
  }
  function render(fresh) {
    var c = function (f) { return dossiers.filter(f).length; };
    $('cs-stats').innerHTML =
      stat('inbox', 'Dossiers reçus', dossiers.length, 'bg-slate-100 text-slate-700') +
      stat('user-check', 'À vérifier', c(function (d) { return d.statut === 1; }), 'bg-amber-100 text-amber-800') +
      stat('loader', 'En cours', c(function (d) { return d.statut > 1 && d.statut < 5; }), 'bg-xamle-blueLight text-xamle-blue') +
      stat('badge-check', 'Formalisés', c(function (d) { return d.statut === 5; }), 'bg-xamle-greenPale text-xamle-green');

    $('cs-list').innerHTML = dossiers.length ? dossiers.map(function (d) {
      return '<button type="button" data-id="' + d.id + '" class="cs-row w-full text-left px-4 py-3 border-l-4 border-transparent flex gap-3 items-start hover:bg-slate-50' + (d.id === selected ? ' active' : '') + (fresh[d.id] ? ' cs-new' : '') + '">' +
        '<span class="flex-1 min-w-0"><span class="flex items-center gap-2"><span class="text-[11px] font-bold text-slate-400">' + esc(d.numero) + '</span>' + (fresh[d.id] ? '<span class="pill bg-amber-400 text-white">Nouveau</span>' : '') + '</span>' +
        '<span class="block font-bold truncate">' + esc(d.nom_activite) + '</span>' +
        '<span class="block text-xs text-slate-500 truncate">' + (isVerif(d) ? '<b class="text-xamle-blue">Déjà formalisé</b> · ' : '') + esc([d.forme, d.commune].filter(Boolean).join(' · ')) + '</span></span>' +
        '<span class="text-right shrink-0"><span class="pill ' + PILL[d.statut - 1] + '">' + court(d) + '</span><span class="block text-[11px] text-slate-400 mt-1">' + ago(d.cree_le) + '</span></span></button>';
    }).join('') : '<p class="p-5 text-sm text-slate-500">' + (notConseiller
      ? 'Ce compte n\'est pas enregistré comme conseiller. Ajoutez son e-mail dans la table « conseillers ».'
      : 'Aucun dossier pour l\'instant. Envoyez-en un depuis l\'application : il apparaîtra ici en quelques secondes.') + '</p>';
    Array.prototype.forEach.call($('cs-list').querySelectorAll('[data-id]'), function (b) {
      b.addEventListener('click', function () { selected = b.getAttribute('data-id'); confirmDel = false; render({}); });
    });
    renderDetail();
    icons();
  }

  // ---------- Prévenir le producteur sur WhatsApp (le conseiller ajoute son message vocal en wolof) ----------
  var MSG_STATUT = [
    'Votre dossier est bien reçu. Un conseiller XAMLE AGRI est en train de le vérifier.',
    'Votre dossier est vérifié. Vous allez recevoir la demande de paiement des frais par Wave ou Orange Money.',
    'Paiement reçu. Nous déposons votre dossier auprès de l\'autorité judiciaire, au greffe du tribunal.',
    'Vos documents sont en cours de préparation. Nous vous prévenons dès qu\'ils sont prêts.',
    'Félicitations ! Votre formalisation est terminée. Vos documents sont disponibles dans l\'application XAMLE AGRI.'
  ];
  function waNumber(t) {
    var n = String(t || '').replace(/[^0-9]/g, '');
    if (n.length === 9) n = '221' + n;
    return n.length >= 11 ? n : '';
  }
  function producerPhone(d) { return (d.membres && d.membres[0] && d.membres[0].tel) || d.tel_paiement || ''; }
  function waLink(d) {
    var n = waNumber(producerPhone(d)); if (!n) return '';
    var nom = (d.membres && d.membres[0] && d.membres[0].nom) || '';
    var txt = 'Bonjour' + (nom ? ' ' + nom : '') + ', ici XAMLE AGRI.\n\nDossier n° ' + d.numero + ' (' + d.nom_activite + ') : ' + (isVerif(d) ? MSG_VERIF[d.statut >= 5 ? 5 : 1] : MSG_STATUT[d.statut - 1]) +
      (d.note_conseiller ? '\n\n' + d.note_conseiller : '') + '\n\nVotre conseiller XAMLE AGRI';
    return 'https://wa.me/' + n + '?text=' + encodeURIComponent(txt);
  }

  function photo(src, label) {
    return '<figure class="space-y-1"><img src="' + src + '" alt="' + esc(label) + '" class="cs-photo w-full h-28 object-cover rounded-xl border border-slate-200" data-zoom="1">' +
      '<figcaption class="text-[11px] font-semibold text-slate-500">' + esc(label) + '</figcaption></figure>';
  }
  function missing(label) {
    return '<div class="space-y-1"><div class="h-28 rounded-xl border-2 border-dashed border-red-200 bg-red-50 flex items-center justify-center text-xs font-bold text-red-700">Manquant</div><p class="text-[11px] font-semibold text-slate-500">' + esc(label) + '</p></div>';
  }
  function info(label, value) {
    return '<div><p class="text-[11px] font-bold uppercase text-slate-400">' + label + '</p><p class="text-sm font-semibold">' + esc(value || '—') + '</p></div>';
  }

  function renderVerif(d, box) {
    var p = d.pieces || {}, cons = d.consentement || {}, m0 = (d.membres || [])[0] || {}, ok = d.statut >= 5;
    var registre = /Coop/i.test(d.forme || '') ? 'Agrément de la coopérative' : /GIE/i.test(d.forme || '') ? 'Récépissé ou RCCM du GIE' : 'RCCM';
    box.innerHTML =
      '<div class="flex items-start gap-3 flex-wrap">' +
        '<div class="flex-1 min-w-[220px]"><p class="text-xs font-bold text-slate-400">Demande ' + esc(d.numero) + ' · reçue le ' + fmtDate(d.cree_le, true) + '</p>' +
        '<h2 class="text-2xl font-extrabold">' + esc(d.nom_activite) + '</h2>' +
        '<p class="text-sm text-slate-600"><b class="text-xamle-blue">Déjà formalisé ailleurs</b> · ' + esc(d.forme || '') + '</p></div>' +
        '<span class="pill !text-xs !px-3 !py-1 ' + (ok ? 'bg-xamle-greenPale text-xamle-green' : 'bg-amber-100 text-amber-900') + '">' + (ok ? 'Papiers vérifiés' : 'À vérifier') + '</span>' +
      '</div>' +
      '<div class="mt-5 p-4 rounded-2xl bg-xamle-bg space-y-3">' +
        '<p class="text-sm">Comparez les numéros et le nom avec les photos. Si tout correspond, validez : le producteur est alors reconnu formalisé (Marché et aides débloqués). Sinon, écrivez-lui ce qu\'il doit corriger.</p>' +
        '<div class="flex flex-wrap gap-2">' +
          (ok ? '<p class="flex-1 text-sm font-bold text-xamle-green flex items-center gap-2"><i data-lucide="badge-check" class="w-5 h-5"></i>Papiers vérifiés : le producteur est reconnu formalisé.</p><button type="button" id="cs-v-undo" class="btn-outline !min-h-[44px] !text-sm">Annuler la validation</button>'
              : '<button type="button" id="cs-v-ok" class="btn-primary !min-h-[44px] !text-sm gap-2 flex-1"><i data-lucide="check" class="w-4 h-4"></i>Valider : papiers conformes</button>') +
        '</div><p class="text-[11.5px] text-slate-500">Le téléphone du producteur se met à jour tout seul en quelques secondes.</p></div>' +
      '<div class="mt-3 p-4 rounded-2xl border-2 ' + (justMoved === d.id ? 'border-[#25D366] bg-[#25D366]/10' : 'border-slate-200') + ' flex flex-wrap items-center gap-3">' +
        '<span class="flex-1 min-w-[220px]"><span class="block font-extrabold">Prévenir le producteur sur WhatsApp</span><span class="block text-xs text-slate-600">Ajoutez un message vocal en wolof avant d\'envoyer.</span></span>' +
        (waLink(d) ? '<a href="' + waLink(d) + '" target="_blank" rel="noopener" class="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#25D366] text-white text-sm font-bold"><i data-lucide="message-circle" class="w-4 h-4"></i>Prévenir sur WhatsApp</a>'
                   : '<span class="text-xs font-semibold text-red-700">Pas de numéro valide</span>') + '</div>' +
      '<div class="mt-5 grid sm:grid-cols-3 gap-4">' +
        info('NINEA déclaré', d.ninea) + info('RCCM déclaré', d.rccm || 'Non renseigné') + info('Commune', d.commune) +
        info('Responsable', m0.nom) + info('Téléphone', m0.tel) + info('Langue', d.langue) +
      '</div>' +
      '<h3 class="mt-6 font-extrabold">Papiers</h3>' +
      '<div class="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-3">' +
        (p['v-ninea'] ? photo(p['v-ninea'], 'Attestation NINEA') : missing('Attestation NINEA')) +
        (p['v-registre'] ? photo(p['v-registre'], registre) : missing(registre)) +
        (p['cni-0-recto'] ? photo(p['cni-0-recto'], 'CNI recto') : missing('CNI recto')) +
        (p['cni-0-verso'] ? photo(p['cni-0-verso'], 'CNI verso') : missing('CNI verso')) + '</div>' +
      '<h3 class="mt-6 font-extrabold">Accord du producteur</h3>' +
      '<ul class="mt-2 space-y-1.5 text-sm"><li class="flex gap-2 items-center"><i data-lucide="' + (cons.donnees ? 'check-circle-2' : 'x-circle') + '" class="w-4 h-4 ' + (cons.donnees ? 'text-xamle-green' : 'text-red-600') + '"></i>Papiers utilisés uniquement pour la vérification (loi n° 2008-12)</li>' +
        '<li class="text-xs text-slate-500 pl-6">Accepté le ' + (cons.accepte_le ? fmtDate(cons.accepte_le, true) : '—') + '</li></ul>' +
      '<h3 class="mt-6 font-extrabold">Message au producteur</h3>' +
      '<div class="mt-2 flex gap-2"><input id="cs-note" class="field-sm flex-1" maxlength="200" placeholder="Ex. : La photo du NINEA est floue, merci de la refaire." value="' + esc(d.note_conseiller || '') + '">' +
        '<button type="button" id="cs-note-send" class="px-4 rounded-xl bg-xamle-blue text-white text-sm font-bold">Envoyer</button></div>' +
      '<div class="mt-6 pt-4 border-t border-slate-100 flex items-center gap-2 text-xs">' +
        (confirmDel
          ? '<span class="text-red-700 font-semibold">Supprimer définitivement cette demande ?</span><button type="button" id="cs-del-yes" class="px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold">Oui, supprimer</button><button type="button" id="cs-del-no" class="px-3 py-1.5 rounded-lg border border-slate-300 font-bold">Non</button>'
          : '<button type="button" id="cs-del" class="text-slate-400 hover:text-red-700 font-semibold">Supprimer cette demande</button>') + '</div>';
    var on = function (id, fn) { var el = $(id); if (el) el.addEventListener('click', fn); };
    on('cs-v-ok', function () { justMoved = d.id; update(d.id, { statut: 5 }, 'Papiers validés : pensez à prévenir le producteur sur WhatsApp'); });
    on('cs-v-undo', function () { update(d.id, { statut: 1 }); });
    on('cs-note-send', function () { update(d.id, { note_conseiller: $('cs-note').value.trim() || null }, 'Message envoyé au producteur'); });
    on('cs-del', function () { confirmDel = true; renderDetail(); icons(); });
    on('cs-del-no', function () { confirmDel = false; renderDetail(); icons(); });
    on('cs-del-yes', function () {
      api('dossiers?id=eq.' + d.id, { method: 'DELETE' }).then(function () {
        dossiers = dossiers.filter(function (x) { return x.id !== d.id; }); selected = dossiers[0] ? dossiers[0].id : null; confirmDel = false; render({}); toast('Demande supprimée');
      }).catch(function (e) { toast('Erreur : ' + e.message); });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-zoom]'), function (img) {
      img.addEventListener('click', function () { $('cs-zoom-img').src = img.src; $('cs-zoom').classList.remove('hidden'); });
    });
  }

  function renderDetail() {
    var d = dossiers.filter(function (x) { return x.id === selected; })[0];
    var box = $('cs-detail');
    if (!d) { box.innerHTML = '<p class="text-sm text-slate-500">Sélectionnez un dossier.</p>'; return; }
    if (isVerif(d)) return renderVerif(d, box);
    var p = d.pieces || {}, cons = d.consentement || {}, membres = d.membres || [];
    var next = d.statut < 5 ? ETAPES[d.statut] : null;

    box.innerHTML =
      '<div class="flex items-start gap-3 flex-wrap">' +
        '<div class="flex-1 min-w-[220px]"><p class="text-xs font-bold text-slate-400">Dossier ' + esc(d.numero) + ' · reçu le ' + fmtDate(d.cree_le, true) + '</p>' +
        '<h2 class="text-2xl font-extrabold">' + esc(d.nom_activite) + '</h2>' +
        '<p class="text-sm text-slate-600">' + esc(d.forme || '') + (d.activite ? ' · ' + esc(d.activite) : '') + '</p></div>' +
        '<span class="pill !text-xs !px-3 !py-1 ' + PILL[d.statut - 1] + '">' + ETAPES[d.statut - 1] + '</span>' +
      '</div>' +

      // Étapes + action
      '<div class="mt-5 p-4 rounded-2xl bg-xamle-bg space-y-4">' +
        '<ol class="grid grid-cols-5 gap-1">' + ETAPES.map(function (e, i) {
          var done = i < d.statut, cur = i === d.statut - 1;
          return '<li class="text-center"><span class="mx-auto w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold ' +
            (done ? 'bg-xamle-green text-white' : 'bg-white border border-slate-300 text-slate-400') + (cur ? ' ring-4 ring-xamle-green/20' : '') + '">' + (done ? '✓' : i + 1) + '</span>' +
            '<span class="block text-[11px] font-semibold mt-1 leading-tight ' + (done ? 'text-xamle-text' : 'text-slate-400') + '">' + COURT[i] + '</span></li>';
        }).join('') + '</ol>' +
        '<div class="flex flex-wrap gap-2">' +
          (next ? '<button type="button" id="cs-next" class="btn-primary !min-h-[44px] !text-sm gap-2 flex-1"><i data-lucide="check" class="w-4 h-4"></i>Valider : ' + esc(next.toLowerCase()) + '</button>'
                : '<p class="flex-1 text-sm font-bold text-xamle-green flex items-center gap-2"><i data-lucide="badge-check" class="w-5 h-5"></i>Formalisation terminée : le producteur voit ses documents.</p>') +
          (d.statut > 1 ? '<button type="button" id="cs-prev" class="btn-outline !min-h-[44px] !text-sm">Revenir d\'une étape</button>' : '') +
        '</div>' +
        '<p class="text-[11.5px] text-slate-500">Le téléphone du producteur se met à jour tout seul en quelques secondes.</p>' +
      '</div>' +
      // Prévenir sur WhatsApp
      '<div class="mt-3 p-4 rounded-2xl border-2 ' + (justMoved === d.id ? 'border-[#25D366] bg-[#25D366]/10' : 'border-slate-200') + ' flex flex-wrap items-center gap-3">' +
        '<span class="flex-1 min-w-[220px]"><span class="block font-extrabold">Prévenir le producteur sur WhatsApp</span>' +
        '<span class="block text-xs text-slate-600">Ouvre WhatsApp avec le message de l\'étape « ' + esc(COURT[d.statut - 1]) + ' ». Ajoutez un message vocal en wolof avant d\'envoyer.</span></span>' +
        (waLink(d) ? '<a href="' + waLink(d) + '" target="_blank" rel="noopener" class="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#25D366] text-white text-sm font-bold"><i data-lucide="message-circle" class="w-4 h-4"></i>Prévenir sur WhatsApp</a>'
                   : '<span class="text-xs font-semibold text-red-700">Pas de numéro valide dans le dossier</span>') +
      '</div>' +


      // Identité
      '<div class="mt-5 grid sm:grid-cols-3 gap-4">' +
        info('Commune', d.commune) + info('Adresse', d.adresse) + info('Langue', d.langue) +
        info('Paiement', d.paiement === 'ORANGE_MONEY' ? 'Orange Money' : d.paiement === 'WAVE' ? 'Wave' : d.paiement) + info('Numéro de paiement', d.tel_paiement) + info('Membres', membres.length) +
      '</div>' +

      // Pièces
      '<h3 class="mt-6 font-extrabold">Pièces d\'identité</h3>' +
      '<div class="mt-2 space-y-4">' + membres.map(function (m, i) {
        var r = p['cni-' + i + '-recto'] || p['cni-' + i], v = p['cni-' + i + '-verso'];
        return '<div><p class="text-sm font-bold mb-2">' + esc(m.nom || 'Membre ' + (i + 1)) + (m.tel ? ' <span class="font-normal text-slate-500">· ' + esc(m.tel) + '</span>' : '') + '</p>' +
          '<div class="grid grid-cols-2 sm:grid-cols-4 gap-3">' + (r ? photo(r, 'CNI recto') : missing('CNI recto')) + (v ? photo(v, 'CNI verso') : missing('CNI verso')) + '</div></div>';
      }).join('') + '</div>' +
      '<h3 class="mt-5 font-extrabold">Certificat de résidence</h3>' +
      '<div class="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-3">' + (p.autre ? photo(p.autre, 'Certificat de résidence') : missing('Certificat de résidence')) + '</div>' +

      // Consentement
      '<h3 class="mt-6 font-extrabold">Accord du producteur</h3>' +
      '<ul class="mt-2 space-y-1.5 text-sm">' +
        '<li class="flex gap-2 items-center"><i data-lucide="' + (cons.mandat ? 'check-circle-2' : 'x-circle') + '" class="w-4 h-4 ' + (cons.mandat ? 'text-xamle-green' : 'text-red-600') + '"></i>Mandat donné à XAMLE AGRI pour les démarches</li>' +
        '<li class="flex gap-2 items-center"><i data-lucide="' + (cons.donnees ? 'check-circle-2' : 'x-circle') + '" class="w-4 h-4 ' + (cons.donnees ? 'text-xamle-green' : 'text-red-600') + '"></i>Consentement au traitement des données (loi n° 2008-12)</li>' +
        '<li class="text-xs text-slate-500 pl-6">Accepté le ' + (cons.accepte_le ? fmtDate(cons.accepte_le, true) : '—') + '</li>' +
      '</ul>' +

      // Message
      '<h3 class="mt-6 font-extrabold">Message au producteur</h3>' +
      '<div class="mt-2 flex gap-2"><input id="cs-note" class="field-sm flex-1" maxlength="200" placeholder="Ex. : Merci, votre dossier est complet." value="' + esc(d.note_conseiller || '') + '">' +
        '<button type="button" id="cs-note-send" class="px-4 rounded-xl bg-xamle-blue text-white text-sm font-bold">Envoyer</button></div>' +

      // Suppression (démo)
      '<div class="mt-6 pt-4 border-t border-slate-100 flex items-center gap-2 text-xs">' +
        (confirmDel
          ? '<span class="text-red-700 font-semibold">Supprimer définitivement ce dossier ?</span><button type="button" id="cs-del-yes" class="px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold">Oui, supprimer</button><button type="button" id="cs-del-no" class="px-3 py-1.5 rounded-lg border border-slate-300 font-bold">Annuler</button>'
          : '<button type="button" id="cs-del" class="text-slate-400 hover:text-red-700 font-semibold">Supprimer ce dossier</button>') +
      '</div>';

    var on = function (id, fn) { var el = $(id); if (el) el.addEventListener('click', fn); };
    on('cs-next', function () { justMoved = d.id; update(d.id, { statut: d.statut + 1 }, 'Étape validée : pensez à prévenir le producteur sur WhatsApp'); });
    on('cs-prev', function () { update(d.id, { statut: d.statut - 1 }); });
    on('cs-note-send', function () { update(d.id, { note_conseiller: $('cs-note').value.trim() || null }, 'Message envoyé au producteur'); });
    on('cs-del', function () { confirmDel = true; renderDetail(); icons(); });
    on('cs-del-no', function () { confirmDel = false; renderDetail(); icons(); });
    on('cs-del-yes', function () {
      api('dossiers?id=eq.' + d.id, { method: 'DELETE' }).then(function () {
        dossiers = dossiers.filter(function (x) { return x.id !== d.id; }); selected = dossiers[0] ? dossiers[0].id : null; confirmDel = false; render({}); toast('Dossier supprimé');
      }).catch(function (e) { toast('Erreur : ' + e.message); });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-zoom]'), function (img) {
      img.addEventListener('click', function () { $('cs-zoom-img').src = img.src; $('cs-zoom').classList.remove('hidden'); });
    });
  }
  $('cs-zoom').addEventListener('click', function () { $('cs-zoom').classList.add('hidden'); });

  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-xamle-text text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-lg';
    t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  }


  // ---------- Mises en relation acheteurs / vendeurs ----------
  var view = 'dossiers', relations = [], relSig = null;
  var REL_STATUT = { EN_ATTENTE: ['En attente', 'bg-amber-100 text-amber-900'], ACCEPTEE: ['Acceptée', 'bg-xamle-greenPale text-xamle-green'], REFUSEE: ['Refusée', 'bg-slate-100 text-slate-600'] };
  function setView(v) {
    view = v;
    $('cs-tab-dossiers').classList.toggle('on', v === 'dossiers'); $('cs-tab-relations').classList.toggle('on', v === 'relations'); $('cs-tab-aides').classList.toggle('on', v === 'aides');
    $('cs-dossiers-view').classList.toggle('hidden', v !== 'dossiers'); $('cs-relations').classList.toggle('hidden', v !== 'relations'); $('cs-aides').classList.toggle('hidden', v !== 'aides');
    if (v === 'relations') { relSig = null; renderRelations(); }
    if (v === 'aides') { aideSig = null; renderAides(); }
  }
  $('cs-tab-dossiers').addEventListener('click', function () { setView('dossiers'); });
  $('cs-tab-relations').addEventListener('click', function () { setView('relations'); });
  $('cs-tab-aides').addEventListener('click', function () { setView('aides'); });
  function refreshRelations() {
    if (!session) return;
    api('interets?select=*,stocks(produit,vendeur,region,telephone,prix,unite,demo)&order=cree_le.desc').then(function (rows) {
      relations = rows || [];
      var pending = relations.filter(function (r) { return r.statut === 'EN_ATTENTE'; }).length, badge = $('cs-rel-badge');
      badge.textContent = pending; badge.classList.toggle('hidden', !pending); badge.classList.toggle('flex', !!pending);
      var sig = relations.map(function (r) { return r.id + r.maj_le; }).join('|');
      if (view === 'relations' && sig !== relSig) { relSig = sig; renderRelations(); }
    }).catch(function (e) {
      if (view === 'relations') $('cs-relations').innerHTML = '<p class="bg-white rounded-2xl border border-slate-200 p-5 text-sm text-red-700">' + esc(/interets|relation|42P01|PGRST/.test(e.message) ? 'La table des mises en relation n\'existe pas encore : lancez le script relation.sql dans Supabase.' : e.message) + '</p>';
    });
  }
  function telLink(t, label, cls) {
    var n = String(t || '').replace(/[^0-9+]/g, ''); if (n.length === 9) n = '+221' + n;
    if (!n) return '<span class="text-xs text-slate-400">Pas de numéro</span>';
    return '<a href="tel:' + n + '" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg ' + cls + ' text-xs font-bold"><i data-lucide="phone" class="w-3.5 h-3.5"></i>' + label + '</a>' +
      '<a href="https://wa.me/' + n.replace('+', '') + '" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#25D366] text-white text-xs font-bold"><i data-lucide="message-circle" class="w-3.5 h-3.5"></i>WhatsApp</a>';
  }
  function renderRelations() {
    var n = function (f) { return relations.filter(f).length; };
    var total = relations.length, acc = n(function (r) { return r.statut === 'ACCEPTEE'; });
    var volume = relations.filter(function (r) { return r.statut === 'ACCEPTEE'; }).reduce(function (t, r) { return t + r.quantite * ((r.stocks && r.stocks.prix) || 0); }, 0);
    $('cs-relations').innerHTML =
      '<div class="grid grid-cols-2 md:grid-cols-4 gap-3">' +
        stat('handshake', 'Demandes d\'acheteurs', total, 'bg-slate-100 text-slate-700') +
        stat('hourglass', 'En attente de réponse', n(function (r) { return r.statut === 'EN_ATTENTE'; }), 'bg-amber-100 text-amber-800') +
        stat('circle-check', 'Acceptées (contact échangé)', acc, 'bg-xamle-greenPale text-xamle-green') +
        stat('coins', 'Volume accepté (FCFA)', Number(volume).toLocaleString('fr-FR'), 'bg-xamle-blueLight text-xamle-blue') +
      '</div>' +
      '<div class="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">' +
      (relations.length ? relations.map(function (r) {
        var s2 = r.stocks || {}, st = REL_STATUT[r.statut] || REL_STATUT.EN_ATTENTE;
        return '<div class="p-4 grid md:grid-cols-[1.2fr_1.2fr_auto] gap-3 items-start">' +
          '<div><p class="text-xs font-bold text-slate-400">' + fmtDate(r.cree_le, true) + (s2.demo ? ' · offre d\'exemple' : '') + '</p>' +
            '<p class="font-extrabold">' + esc(s2.produit || 'Offre retirée') + ' · ' + Number(r.quantite).toLocaleString('fr-FR') + ' ' + esc(s2.unite === 'Kg' ? 'kg' : (s2.unite || '')) + '</p>' +
            '<p class="text-xs text-slate-600">Vendeur : ' + esc(s2.vendeur || '—') + (s2.region ? ' · ' + esc(s2.region) : '') + ' · ' + Number(r.quantite * (s2.prix || 0)).toLocaleString('fr-FR') + ' FCFA</p>' +
            '<div class="mt-1.5 flex flex-wrap gap-1.5">' + telLink(s2.telephone || '', 'Vendeur', 'bg-slate-100 text-slate-700') + '</div></div>' +
          '<div><p class="text-xs font-bold text-slate-400">Acheteur</p><p class="font-bold">' + esc(r.acheteur_nom) + '</p>' +
            '<p class="text-xs text-slate-600">' + esc(r.acheteur_region || '') + '</p>' +
            '<div class="mt-1.5 flex flex-wrap gap-1.5">' + telLink(r.acheteur_tel, 'Acheteur', 'bg-slate-100 text-slate-700') + '</div></div>' +
          '<div class="flex md:flex-col items-end gap-2"><span class="pill ' + st[1] + '">' + st[0] + (r.repondu_par === 'CONSEILLER' ? ' (conseiller)' : '') + '</span>' +
            (r.statut === 'EN_ATTENTE' ? '<div class="flex gap-1.5"><button type="button" data-rel="' + r.id + '" data-ok="0" class="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold">Refuser</button>' +
              '<button type="button" data-rel="' + r.id + '" data-ok="1" class="px-3 py-1.5 rounded-lg bg-xamle-green text-white text-xs font-bold">Accepter pour le vendeur</button></div>' : '') +
          '</div></div>';
      }).join('') : '<p class="p-5 text-sm text-slate-500">Aucune demande pour l\'instant. Quand un acheteur touche « Je suis intéressé » sur une offre, elle apparaît ici.</p>') +
      '</div>' +
      '<p class="text-xs text-slate-500">« Accepter pour le vendeur » sert quand le vendeur n\'a pas l\'application (ou pour les offres d\'exemple) : appelez-le d\'abord pour avoir son accord. L\'acheteur reçoit alors le numéro du vendeur, ou à défaut celui du conseiller.</p>';
    Array.prototype.forEach.call($('cs-relations').querySelectorAll('[data-rel]'), function (b) {
      b.addEventListener('click', function () {
        var ok = b.getAttribute('data-ok') === '1';
        api('interets?id=eq.' + b.getAttribute('data-rel'), { method: 'PATCH', body: { statut: ok ? 'ACCEPTEE' : 'REFUSEE', repondu_par: 'CONSEILLER' }, prefer: 'return=minimal' })
          .then(function () { toast(ok ? 'Demande acceptée : l\'acheteur est prévenu.' : 'Demande refusée.'); refreshRelations(); })
          .catch(function (e) { toast('Erreur : ' + e.message); });
      });
    });
    icons();
  }

  // ---------- Demandes d'aide (Orientation) ----------
  var aides = [], aideSig = null, aideOpen = null;
  var AIDE_ETAPES = ['Demande reçue', 'Formulaire préparé', 'Relecture et signature avec le producteur', 'Dépôt auprès du partenaire', 'Réponse du partenaire'];
  var AIDE_MSG = {
    1: 'Bonjour {nom}, XAMLE AGRI a bien reçu votre demande pour « {aide} ». Votre conseiller vous appelle bientôt.',
    2: 'Bonjour {nom}, le formulaire de votre demande « {aide} » est prêt. Nous vous appelons pour le relire ensemble.',
    3: 'Bonjour {nom}, merci pour la relecture de votre demande « {aide} ». Nous la déposons auprès du partenaire.',
    4: 'Bonjour {nom}, votre demande « {aide} » a été déposée auprès du partenaire. Nous vous prévenons dès sa réponse.',
    5: 'Bonjour {nom}, le partenaire a répondu à votre demande « {aide} ». Ouvrez XAMLE AGRI ou appelez votre conseiller.'
  };
  function refreshAides() {
    if (!session) return;
    api('aides?select=id,numero,etape,opp_titre,opp_org,usage,nom,telephone,region,structure,activite,dossier_numero,note_conseiller,cree_le,maj_le&order=cree_le.desc').then(function (rows) {
      aides = rows || [];
      var nouv = aides.filter(function (a) { return a.etape === 1; }).length, badge = $('cs-aide-badge');
      badge.textContent = nouv; badge.classList.toggle('hidden', !nouv); badge.classList.toggle('flex', !!nouv);
      var sig = aides.map(function (a) { return a.id + a.maj_le; }).join('|');
      if (view === 'aides' && sig !== aideSig && document.activeElement !== $('cs-aide-note')) { aideSig = sig; renderAides(); }
    }).catch(function (e) {
      if (view === 'aides') $('cs-aides').innerHTML = '<p class="bg-white rounded-2xl border border-slate-200 p-5 text-sm text-red-700">' + esc(/aides|42P01|PGRST/.test(e.message) ? 'La table des demandes d\'aide n\'existe pas encore : lancez le script aides.sql dans Supabase.' : e.message) + '</p>';
    });
  }
  function aideWa(a) {
    var n = String(a.telephone || '').replace(/[^0-9]/g, ''); if (n.length === 9) n = '221' + n;
    if (!n) return '';
    var msg = (AIDE_MSG[a.etape] || '').replace('{nom}', (a.nom || '').split(' ')[0]).replace('{aide}', a.opp_titre || '');
    return 'https://wa.me/' + n + '?text=' + encodeURIComponent(msg);
  }
  function renderAides() {
    var n = function (f) { return aides.filter(f).length; };
    $('cs-aides').innerHTML =
      '<div class="grid grid-cols-2 md:grid-cols-4 gap-3">' +
        stat('hand-coins', 'Demandes d\'aide', aides.length, 'bg-slate-100 text-slate-700') +
        stat('inbox', 'Nouvelles', n(function (a) { return a.etape === 1; }), 'bg-amber-100 text-amber-800') +
        stat('send', 'Déposées chez le partenaire', n(function (a) { return a.etape >= 4; }), 'bg-xamle-blueLight text-xamle-blue') +
        stat('circle-check', 'Réponse reçue', n(function (a) { return a.etape >= 5; }), 'bg-xamle-greenPale text-xamle-green') +
      '</div>' +
      '<div class="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">' +
      (aides.length ? aides.map(function (a) {
        var open = aideOpen === a.id, wa = aideWa(a);
        return '<div class="p-4 space-y-3">' +
          '<button type="button" data-aide-open="' + a.id + '" class="w-full text-left grid md:grid-cols-[1.4fr_1fr_auto] gap-3 items-start">' +
            '<span><span class="block text-xs font-bold text-slate-400">' + esc(a.numero) + ' · ' + fmtDate(a.cree_le, true) + '</span>' +
              '<span class="block font-extrabold">' + esc(a.opp_titre) + '</span><span class="block text-xs text-slate-600">' + esc(a.opp_org || '') + '</span></span>' +
            '<span><span class="block font-bold">' + esc(a.nom || '—') + '</span><span class="block text-xs text-slate-600">' + esc([a.structure, a.region].filter(Boolean).join(' · ')) + '</span></span>' +
            '<span class="pill ' + (a.etape >= 5 ? 'bg-xamle-greenPale text-xamle-green' : a.etape === 1 ? 'bg-amber-100 text-amber-900' : 'bg-xamle-blueLight text-xamle-blue') + '">' + a.etape + '/5 · ' + esc(AIDE_ETAPES[a.etape - 1]) + '</span>' +
          '</button>' +
          (open ?
            '<div class="grid md:grid-cols-2 gap-4 pt-1">' +
              '<div class="space-y-1.5 text-sm">' +
                info('Activité', a.activite) + info('Dossier de formalisation', a.dossier_numero || 'pas encore envoyé') +
                info('Utilisation prévue de l\'aide', a.usage || '—') +
                '<div class="flex flex-wrap gap-1.5 pt-1">' + telLink(a.telephone, 'Appeler', 'bg-slate-100 text-slate-700') + '</div>' +
              '</div>' +
              '<div class="space-y-2">' +
                '<ol class="space-y-1">' + AIDE_ETAPES.map(function (e, i) {
                  var done = i < a.etape;
                  return '<li class="flex items-center gap-2 text-sm ' + (done ? 'text-xamle-green font-bold' : 'text-slate-500') + '"><i data-lucide="' + (done ? 'circle-check' : 'circle') + '" class="w-4 h-4"></i>' + esc(e) + '</li>';
                }).join('') + '</ol>' +
                '<div class="flex flex-wrap gap-2">' +
                  (a.etape > 1 ? '<button type="button" data-aide-step="' + a.id + '" data-to="' + (a.etape - 1) + '" class="px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold">Revenir en arrière</button>' : '') +
                  (a.etape < 5 ? '<button type="button" data-aide-step="' + a.id + '" data-to="' + (a.etape + 1) + '" class="px-3 py-2 rounded-lg bg-xamle-green text-white text-xs font-bold">Valider : ' + esc(AIDE_ETAPES[a.etape]) + '</button>' : '') +
                  (wa ? '<a href="' + wa + '" target="_blank" rel="noopener" class="px-3 py-2 rounded-lg bg-[#25D366] text-white text-xs font-bold inline-flex items-center gap-1"><i data-lucide="message-circle" class="w-3.5 h-3.5"></i>Prévenir sur WhatsApp</a>' : '') +
                '</div>' +
                '<textarea id="cs-aide-note" rows="2" class="w-full rounded-xl border border-slate-300 p-2 text-sm" placeholder="Message pour le producteur (s\'affiche dans son application)">' + esc(a.note_conseiller || '') + '</textarea>' +
                '<button type="button" data-aide-note="' + a.id + '" class="px-3 py-2 rounded-lg border border-xamle-green text-xamle-green text-xs font-bold">Enregistrer le message</button>' +
              '</div>' +
            '</div>' : '') +
        '</div>';
      }).join('') : '<p class="p-5 text-sm text-slate-500">Aucune demande d\'aide pour l\'instant. Quand un producteur touche « Faire ma demande » dans Orientation, elle apparaît ici.</p>') +
      '</div>' +
      '<p class="text-xs text-slate-500">Chaque étape validée s\'affiche dans l\'application du producteur (mise à jour en quelques secondes).</p>';
    var box = $('cs-aides');
    Array.prototype.forEach.call(box.querySelectorAll('[data-aide-open]'), function (b) {
      b.addEventListener('click', function () { var id = b.getAttribute('data-aide-open'); aideOpen = aideOpen === id ? null : id; renderAides(); });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-aide-step]'), function (b) {
      b.addEventListener('click', function () {
        var to = +b.getAttribute('data-to');
        api('aides?id=eq.' + b.getAttribute('data-aide-step'), { method: 'PATCH', body: { etape: to }, prefer: 'return=minimal' })
          .then(function () { toast('Étape enregistrée : ' + AIDE_ETAPES[to - 1].toLowerCase() + '.'); refreshAides(); })
          .catch(function (e) { toast('Erreur : ' + e.message); });
      });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-aide-note]'), function (b) {
      b.addEventListener('click', function () {
        api('aides?id=eq.' + b.getAttribute('data-aide-note'), { method: 'PATCH', body: { note_conseiller: $('cs-aide-note').value.trim() || null }, prefer: 'return=minimal' })
          .then(function () { toast('Message enregistré.'); $('cs-aide-note').blur(); aideSig = null; refreshAides(); })
          .catch(function (e) { toast('Erreur : ' + e.message); });
      });
    });
    icons();
  }
  // ---------- Démarrage ----------
  try { session = JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch (e) {}
  if (session) showApp(); else showLogin();
  setInterval(function () { if (!document.hidden && document.activeElement !== $('cs-note')) refresh(); }, 4000);
  setInterval(function () { if (!document.hidden) refreshRelations(); }, 6000);
  setInterval(function () { if (!document.hidden) refreshAides(); }, 6000);
  setView('dossiers'); if (session) refreshRelations();
})();
