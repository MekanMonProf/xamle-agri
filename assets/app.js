/* =====================================================================
 * XAMLE AGRI — application (prototype de démonstration)
 * Version statique : les données viennent de assets/data.js et l'état
 * est sauvegardé dans le navigateur (localStorage) via assets/store.js.
 * ===================================================================== */
(function () {
  'use strict';

  var Store = window.XamleStore;
  if (!Store.guard('app')) return;
  var stored = Store.get();
  var D = window.XAMLE_DATA;
  var pr = stored.profile;
  var X = {
    profile: {
      name: pr.name, firstName: pr.name.trim().split(/\s+/)[0], type: D.profileTypes[pr.type] || pr.type,
      org: pr.org, region: pr.region, filieres: Store.normFilieres(pr.filieres), phone: pr.phone, lang: pr.lang || stored.lang || 'FR', photo: pr.photo || '', logo: pr.logo || '', marketName: pr.marketName || ''
    },
    state: stored.state || Store.defaultState(pr),
    sae: D.sae, saeCategories: D.saeCategories, guides: D.guides, opportunities: D.opportunities,
    products: D.products, services: D.services, showcases: D.showcases, notifications: D.notifications
  };
  var P = X.profile;
  var saeData = X.sae;
  var guidesData = X.guides;
  var oppData = X.opportunities;
  var techServicesData = X.services;
  var showcasesData = X.showcases;

  var appState = X.state;
  appState.currentTab = 'accueil';
  // La commande fictive d'origine ne doit plus apparaître dans « Mon dossier ».
  appState.activeOrders = (appState.activeOrders || []).filter(function (o) { return o.id !== 'CMD-2026-084'; });
  // Le mode (producteur / acheteur) suit le type choisi dans le profil.
  appState.userRole = pr.type === 'ACHETEUR' ? 'ACHETEUR' : 'PRODUCTEUR';
  appState.openGuide = null;
  var productsData = (appState.publishedProducts || []).concat(X.products);

  /* ---------------------------------------------------------------
   * Utilitaires
   * --------------------------------------------------------------- */
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fcfa(n) { return Number(n).toLocaleString('fr-FR') + ' FCFA'; }
  function $(id) { return document.getElementById(id); }
  function icons() { try { lucide.createIcons(); } catch (e) {} }

  var saveTimer = null;
  function saveNow() {
    clearTimeout(saveTimer); saveTimer = null;
    var copy = {};
    Object.keys(appState).forEach(function (k) {
      if (['currentTab', 'openGuide', 'openDossier', 'simpleView', 'viewStack', 'confirmRemove', 'confirmCancel'].indexOf(k) === -1) copy[k] = appState[k];
    });
    Store.set({ state: copy });
  }
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 300);
  }
  // Ne rien perdre si l'application est fermée juste après une action
  window.addEventListener('pagehide', function () { if (saveTimer) saveNow(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && saveTimer) saveNow(); });

  function afterRender() { if (playing) paintSayButtons(); else icons(); hydrateVideos(); saveState(); }

  function closeBtn() {
    return '<button type="button" aria-label="Fermer" onclick="closeModal()" class="p-2 rounded-full bg-slate-100 text-slate-600"><i data-lucide="x" class="w-4 h-4"></i></button>';
  }

  /* ---------------------------------------------------------------
   * En-tête, navigation, toast, modale
   * --------------------------------------------------------------- */
  function renderHeader() {
    var isProducer = appState.userRole === 'PRODUCTEUR';
    $('header-user-label').textContent = isProducer
      ? P.name + ' • ' + structName() + ' (' + P.region + ')'
      : P.name + ' • Acheteur professionnel (' + P.region + ')';
    updateNotifDot();
    var pl = document.querySelector('a[href="profil.html"]');
    if (pl && P.photo) { pl.className = 'block w-10 h-10 rounded-full overflow-hidden ring-2 ring-xamle-green/40'; pl.innerHTML = '<img src="' + P.photo + '" alt="Ma photo" class="w-full h-full object-cover">'; }
    icons();
  }
  // Photo ronde du producteur (ou ses initiales)
  function avatar(size) {
    if (P.photo) return '<img src="' + P.photo + '" alt="" class="' + size + ' rounded-full object-cover shrink-0 ring-2 ring-white shadow">';
    return '';
  }

  function switchTab(tabName) {
    appState.currentTab = tabName;
    if (tabName !== 'formalisation') { stopAudio(); appState.openGuide = null; appState.openDossier = false; }
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      var active = btn.dataset.tab === tabName;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
    });
    var main = $('main-content');
    main.scrollTop = 0;
    document.body.classList.toggle('mode-simple', isSimple() || (!appState.mode && appState.userRole === 'PRODUCTEUR'));
    if (!appState.mode && appState.userRole === 'PRODUCTEUR') { renderModeChoice(); afterRender(); return; }
    if (tabName === 'accueil') { if (isSimple()) renderSimpleHome(); else renderAccueil(); }
    else if (tabName === 'formalisation') renderFormalisation();
    else if (tabName === 'assistance') renderAssistance();
    else if (tabName === 'b2b') renderB2B();
    else if (tabName === 'opportunites') renderOpportunites();
    afterRender();
  }

  function toggleUserRole() {
    appState.userRole = appState.userRole === 'PRODUCTEUR' ? 'ACHETEUR' : 'PRODUCTEUR';
    renderHeader();
    showToast(appState.userRole === 'PRODUCTEUR' ? 'Profil basculé : Producteur / GIE' : 'Profil basculé : Acheteur professionnel B2B');
    switchTab(appState.currentTab);
  }

  function showToast(message) {
    $('toast-message').textContent = message;
    $('toast-box').classList.remove('hidden');
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(function () { $('toast-box').classList.add('hidden'); }, 3500);
    saveState();
  }

  var lastFocus = null;
  function openModal(html) {
    lastFocus = document.activeElement;
    $('modal-container').innerHTML = html;
    $('modal-backdrop').classList.remove('hidden');
    icons();
    var first = $('modal-container').querySelector('button, input, select, textarea, a[href]');
    if (first) first.focus();
  }
  function closeModal() {
    $('modal-backdrop').classList.add('hidden');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  $('modal-backdrop').addEventListener('click', function (e) { if (e.target === this) closeModal(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('modal-backdrop').classList.contains('hidden')) closeModal();
  });

  /* ---------- Notifications réelles : dossier, demandes d'aide, Marché ---------- */
  var NOTIF_KIND = {
    dossier: ['folder-open', 'bg-xamle-greenPale text-xamle-green'],
    message: ['headset', 'bg-amber-100 text-amber-900'],
    aide: ['hand-coins', 'bg-xamle-blueLight text-xamle-blue'],
    marche: ['store', 'bg-xamle-greenPale text-xamle-green']
  };
  function notify(kind, title, desc, go, ref) {
    var list = appState.notifs || (appState.notifs = []);
    list.unshift({ id: 'n' + Date.now() + Math.random().toString(36).slice(2, 5), kind: kind, title: title, desc: desc || '', go: go || '', ref: ref || '', date: new Date().toISOString(), unread: true });
    if (list.length > 200) list.length = 200;
    saveNow(); updateNotifDot();
  }
  function lcFirst(t) { t = String(t || ''); return t.charAt(0).toLowerCase() + t.slice(1); }
  // L'affaire liée à la notification est-elle conclue ? (dossier achevé, aide répondue, demande traitée…)
  function notifDone(n) {
    var r = String(n.ref || ''), id = r.split(':')[1];
    if (r === 'dossier') { var d = appState.dossier; return !!(d && d.suivi >= SUIVI.length); }
    if (r.indexOf('aide:') === 0) { var a = (appState.aides || []).filter(function (x) { return x.id === id; })[0]; return !a || a.step >= AIDE_STEPS.length; }
    if (r.indexOf('dem:') === 0) { var q = (appState.demandesRecues || []).filter(function (x) { return x.id === id; })[0]; return !q || q.statut !== 'EN_ATTENTE'; }
    if (r.indexOf('int:') === 0) { var i = (appState.mesInterets || []).filter(function (x) { return x.id === id; })[0]; return !i || i.statut === 'REFUSEE' || i.statut === 'RETIREE'; }
    return false;
  }
  // Comme un relevé bancaire : rien n'est effacé, les messages sont rangés par date
  function notifGroup(iso) {
    var d = new Date(iso), now = new Date(), day = 86400000;
    var start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), t = d.getTime();
    if (t >= start) return 'Aujourd\'hui';
    if (t >= start - day) return 'Hier';
    if (t >= start - 6 * day) return 'Cette semaine';
    return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }).replace(/^./, function (c) { return c.toUpperCase(); });
  }
  function unreadNotifs() { return (appState.notifs || []).filter(function (n) { return n.unread; }).length; }
  function updateNotifDot() { var dot = $('notif-dot'); if (dot) dot.classList.toggle('hidden', !unreadNotifs()); }
  function notifAgo(iso) {
    var d0 = new Date(iso); if (Date.now() - d0.getTime() > 86400000) return d0.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + d0.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 1) return 'À l\'instant'; if (m < 60) return 'Il y a ' + m + ' min';
    var h = Math.round(m / 60); if (h < 24) return 'Il y a ' + h + ' h';
    var j = Math.round(h / 24); return j === 1 ? 'Hier' : 'Il y a ' + j + ' j';
  }
  function notifGo(id) {
    var n = (appState.notifs || []).filter(function (x) { return x.id === id; })[0]; if (!n) return;
    closeModal();
    if (n.go === 'dossier') { if (isFormalized()) openMyFolder(); else openDossier(); }
    else if (n.go === 'aide') openAide();
    else if (n.go === 'ventes') openMarket('mes');
    else if (n.go === 'achats') openMarket('autres');
  }
  var NOTIF_VIDE = 'Pas encore de message. Vous serez prévenu ici quand votre conseiller fera avancer votre dossier ou vos demandes.';
  function openNotificationsModal() {
    AUDIO_TEXTS['notif-vide'] = NOTIF_VIDE;
    var list = appState.notifs || [], lastGroup = '';
    var firstUnread = list.filter(function (n) { return n.unread; })[0];
    openModal(
      '<div class="space-y-4">' +
        '<div class="flex items-center justify-between gap-2"><h2 class="flex-1 text-base font-extrabold">Notifications</h2>' + closeBtn() + '</div>' +
        '<div class="space-y-2.5">' +
        (list.length ? list.map(function (n) {
          var k = NOTIF_KIND[n.kind] || NOTIF_KIND.dossier, done = notifDone(n), say = n.title + '. ' + n.desc + (n.ref ? (done ? ' C\'est terminé.' : ' C\'est en cours.') : '');
          var g = notifGroup(n.date), head = g !== lastGroup ? '<p class="pt-1 text-[12px] font-extrabold text-slate-500 uppercase tracking-wide">' + g + '</p>' : '';
          lastGroup = g;
          return head + '<div class="flex items-start gap-2.5 p-3 rounded-2xl ' + (n.unread ? 'bg-xamle-blueLight/60 border border-xamle-blue/25' : 'bg-slate-50 border border-slate-100') + '">' +
            '<button type="button" onclick="notifGo(\'' + n.id + '\')" class="flex-1 min-w-0 flex items-start gap-2.5 text-left">' +
              '<span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ' + k[1] + '"><i data-lucide="' + k[0] + '" class="w-5 h-5"></i></span>' +
              '<span class="flex-1 min-w-0"><span class="flex justify-between items-center gap-2"><span class="text-[13px] font-bold">' + esc(n.title) + '</span><span class="text-[11px] text-slate-500 shrink-0">' + notifAgo(n.date) + '</span></span>' +
              '<span class="block text-[12.5px] text-slate-600">' + esc(n.desc) + '</span>' + (n.ref ? (done ? '<span class="pill bg-xamle-greenPale text-xamle-green mt-1">Terminé ✓</span>' : '<span class="pill bg-amber-100 text-amber-900 mt-1">En cours</span>') : '') + '</span></button>' +
            '<button type="button" onclick="speak(this.dataset.id, this.dataset.say)" data-id="notif-' + n.id + '" data-say="' + esc(say) + '" aria-label="Écouter" class="w-9 h-9 rounded-full bg-amber-300 text-xamle-text flex items-center justify-center shrink-0"><i data-lucide="volume-2" class="w-4 h-4"></i></button>' +
          '</div>';
        }).join('') : '<div class="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center gap-3"><span class="flex-1 text-[13px] text-slate-600">' + AUDIO_TEXTS['notif-vide'] + '</span>' + miniSayBtn('notif-vide') + '</div>') +
        '</div>' +
        '<button type="button" onclick="closeModal()" class="w-full py-3 rounded-xl bg-xamle-green text-white font-bold text-[13px]">Fermer</button>' +
      '</div>'
    );
    // Lecture automatique du dernier message non lu (version simple)
    if (vocalMode()) setTimeout(function () { if (firstUnread) speak('notif-' + firstUnread.id, firstUnread.title + '. ' + firstUnread.desc); else speak('notif-vide'); }, 250);
    list.forEach(function (n) { n.unread = false; });
    saveNow(); updateNotifDot();
  }

  /* ---------------------------------------------------------------
   * Opportunités correspondant au profil
   * --------------------------------------------------------------- */
  function matchesProfile(o) {
    var regionOk = o.regions.indexOf('Toutes régions') !== -1 || o.regions.indexOf(P.region) !== -1;
    var filOk = o.filieres.some(function (f) { return P.filieres.indexOf(f) !== -1; });
    return regionOk || filOk;
  }

  function statusPill(o) {
    var open = o.status !== 'Clôturé';
    return '<span class="inline-block px-2 py-0.5 rounded-lg text-[11.5px] font-bold ' + (open ? 'bg-emerald-100 text-xamle-green' : 'bg-slate-200 text-slate-700') + '">' + esc(o.status) + '</span>';
  }
  function byStatus(a, b) { return (a.status === 'Clôturé') - (b.status === 'Clôturé'); }

  function oppCard(o) {
    return '<button type="button" onclick="openOpportunity(\'' + o.id + '\')" class="card w-full text-left space-y-2 hover:border-xamle-green transition">' +
      '<span class="flex gap-1.5 flex-wrap"><span class="inline-block px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[11.5px] font-bold">' + esc(o.type) + '</span>' + statusPill(o) + '</span>' +
      '<span class="block text-[14px] font-bold leading-snug">' + esc(o.title) + '</span>' +
      '<span class="block text-[12.5px] text-slate-600">' + esc(o.org) + ' • ' + esc(o.regions.join(', ')) + '</span>' +
      '<span class="flex items-center gap-1.5 text-[12.5px] text-slate-600"><i data-lucide="calendar" class="w-3.5 h-3.5"></i> Date limite : ' + esc(o.deadline) + '</span>' +
    '</button>';
  }

  /* ---------------------------------------------------------------
   * Onglet 1 : Accueil
   * --------------------------------------------------------------- */
  // Encart « Appeler un conseiller » de la version complète
  function advisorCard() {
    return '<section class="flex items-center gap-3 p-3 rounded-2xl bg-white border border-slate-200">' +
      '<span class="w-11 h-11 rounded-xl bg-xamle-greenPale text-xamle-green flex items-center justify-center shrink-0"><i data-lucide="headset" class="w-6 h-6"></i></span>' +
      '<span class="flex-1 min-w-0"><span class="block text-[14px] font-bold leading-tight">Besoin d\'aide ?</span><span class="block text-[12px] text-slate-600">Un conseiller XAMLE AGRI vous répond.</span></span>' +
      '<button type="button" onclick="callAdvisor()" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-xamle-green text-white text-[13px] font-bold shrink-0"><i data-lucide="phone" class="w-4 h-4"></i>Appeler</button></section>';
  }

  function renderAccueil() {
    var isProducer = appState.userRole === 'PRODUCTEUR';
    var forYou = oppData.filter(matchesProfile).sort(byStatus).slice(0, 2);

    $('main-content').innerHTML =

      '<section>' +
        '<div class="grid grid-cols-2 gap-2.5">' +
          pillar('formalisation', 'formalisation', 'Formalisation', 'GIE, NINEA, RCCM, Carte pro') +
          pillar('assistance', 'assistance', 'Orientations', '') +
          pillar('b2b', 'b2b', 'B2B', 'Contrats, stocks & services') +
          pillar('opportunites', 'opportunites', 'Opportunités', 'Subventions, programmes, vitrines') +
        '</div>' +
      '</section>' +

      (isProducer ? myFile() : '') +

      advisorCard() +

      '<section class="space-y-2.5">' +
        '<div class="flex items-baseline justify-between"><h2 class="section-title">Pour vous</h2><button type="button" onclick="switchTab(\'opportunites\')" class="text-[13px] font-semibold text-xamle-green">Tout voir</button></div>' +
        (forYou.length ? forYou.map(oppCard).join('') : '<p class="text-[13px] text-slate-500">Aucune opportunité pour votre profil pour le moment.</p>') +
      '</section>';
  }

  // « Mon dossier » : seulement ce que l'utilisateur a réellement commencé
  function myFile() {
    var rows = [];
    var ds = dossierState(), dd = appState.dossier;
    if (ds === 'DRAFT') rows.unshift(trackRow('openDossier()', 'smartphone', 'bg-amber-100 text-amber-800', 'Ma formalisation', 'Dossier en préparation — étape ' + dd.step + ' sur 4', 'Continuer →', 'text-amber-800'));
    if (ds === 'SENT') rows.unshift(trackRow('openDossier()', 'smartphone', 'bg-xamle-blueLight text-xamle-blue', 'Ma formalisation', suiviLabel(dd), 'Suivre →', 'text-xamle-blue'));
    (appState.publishedProducts || []).forEach(function (p) {
      rows.push(trackRow('switchTab(\'b2b\')', 'sprout', 'bg-xamle-greenPale text-xamle-green',
        'Stock publié : ' + p.title, p.stock + ' ' + p.unit + ' à ' + Number(p.price).toLocaleString('fr-FR') + ' FCFA', 'Voir →', 'text-xamle-green'));
    });
    (appState.activeOrders || []).forEach(function (o) {
      rows.push(trackRow('switchTab(\'b2b\')', 'truck', 'bg-xamle-blueLight text-xamle-blue',
        'Commande : ' + o.product + ' (' + o.qty + ' ' + o.unit + ')', o.partner + ' • Livr. ' + o.deliveryDate, o.status, 'text-xamle-blue'));
    });
    var body = rows.length ? rows.join('') :
      '<button type="button" onclick="openDossier()" class="track-row w-full text-left">' +
        '<span class="track-icon bg-amber-100 text-amber-800"><i data-lucide="smartphone" class="w-4 h-4"></i></span>' +
        '<span class="flex-1"><span class="block text-[13px] font-bold">Me formaliser</span><span class="block text-[11.5px] text-slate-500">Sans vous déplacer, avec un conseiller XAMLE AGRI</span></span>' +
        '<span class="text-[11.5px] font-bold text-amber-800">Commencer →</span></button>';
    return '<section class="card space-y-2">' +
      '<div class="flex items-center justify-between"><h2 class="section-title">Mon dossier</h2>' + (rows.length ? '<span class="text-[11.5px] font-bold text-xamle-green">' + rows.length + ' en cours</span>' : '') + '</div>' +
      body + '</section>';
  }
  function trackRow(action, icon, tone, title, sub, cta, ctaTone) {
    return '<button type="button" onclick="' + action + '" class="track-row w-full text-left">' +
      '<span class="track-icon ' + tone + '"><i data-lucide="' + icon + '" class="w-4 h-4"></i></span>' +
      '<span class="flex-1 min-w-0"><span class="block text-[13px] font-bold">' + esc(title) + '</span><span class="block text-[11.5px] text-slate-500">' + esc(sub) + '</span></span>' +
      '<span class="text-[11.5px] font-bold shrink-0 ' + ctaTone + '">' + esc(cta) + '</span></button>';
  }

  // Carte pilier : photo + libellé (images dans assets/img/)
  function pillar(tab, img, title, sub) {
    return '<button type="button" onclick="switchTab(\'' + tab + '\')" class="pillar-card group">' +
      '<span class="block overflow-hidden rounded-xl"><img src="assets/img/' + img + '.jpg?v=20261217a" alt="" class="w-full aspect-[4/3] object-cover transition duration-300 group-hover:scale-105"></span>' +
      '<span class="pillar-label">' + title + '</span></button>';
  }

  // Bandeau photo en haut d'un onglet
  function banner(img, title, sub) {
    return '<div class="relative h-32 rounded-2xl overflow-hidden bg-gradient-to-br from-xamle-green to-[#24595A]">' +
      '<img src="assets/img/' + img + '.jpg?v=20261217a" alt="" class="absolute right-0 top-0 h-full w-[58%] object-cover object-[center_20%]" style="-webkit-mask-image:linear-gradient(to right,transparent,#000 45%);mask-image:linear-gradient(to right,transparent,#000 45%)">' +
      '<div class="relative h-full w-[62%] p-3.5 flex flex-col justify-end text-white"><h1 class="text-[18px] font-extrabold leading-tight">' + title + '</h1><p class="text-[12.5px] text-white/90 leading-snug mt-0.5">' + sub + '</p></div></div>';
  }

  /* ---------------------------------------------------------------
   * Onglet 2 : Formalisation (guides ; la démarche en ligne BCE n'est plus affichée)
   * --------------------------------------------------------------- */
  function renderFormalisation() {
    if (appState.openDossier) return renderDossier();
    if (appState.openGuide) return renderGuide(appState.openGuide);
    $('main-content').innerHTML =
      '<div class="space-y-3.5">' +
        banner('formalisation', 'Formalisation', 'Formalisez votre activité sans vous déplacer.') +
        remoteHero() +
        '<h2 class="section-title pt-1">Bon à savoir</h2>' +
        guidesList() +
      '</div>';
  }

  function segmented(items, current, fn) {
    return '<div class="grid grid-cols-' + items.length + ' bg-slate-200/80 p-1 rounded-xl" role="tablist">' +
      items.map(function (it) {
        var on = it[0] === current;
        return '<button type="button" role="tab" aria-selected="' + on + '" onclick="' + fn + '(\'' + it[0] + '\')" class="py-2 rounded-lg text-[13px] font-bold transition ' + (on ? 'bg-white text-xamle-green shadow-sm' : 'text-slate-600') + '">' + it[1] + '</button>';
      }).join('') + '</div>';
  }

  function guidesList() {
    return guidesData.map(function (g) {
      return '<button type="button" onclick="openGuide(\'' + g.id + '\')" class="card w-full flex items-center gap-3.5 text-left hover:border-xamle-green transition">' +
        '<span class="w-14 h-14 rounded-2xl ' + ficheColor(g.id) + ' flex items-center justify-center shrink-0"><i data-lucide="' + ficheIcon(g) + '" class="w-7 h-7"></i></span>' +
        '<span class="flex-1"><span class="block text-[16px] font-bold">' + esc(g.title) + '</span><span class="block text-[12.5px] text-slate-600 leading-snug">' + esc(g.sub || '') + '</span></span>' +
        '<i data-lucide="chevron-right" class="w-5 h-5 text-slate-400"></i></button>';
    }).join('');
  }

  function openGuide(id) {
    appState.openDossier = false;
    appState.openGuide = id;
    if (appState.currentTab !== 'formalisation') {
      appState.currentTab = 'formalisation';
      document.querySelectorAll('.nav-btn').forEach(function (b) { b.classList.toggle('is-active', b.dataset.tab === 'formalisation'); });
    }
    $('main-content').scrollTop = 0;
    renderGuide(id);
    afterRender();
  }

  function closeGuide() { stopAudio(); appState.openGuide = null; renderFormalisation(); afterRender(); }

  // Icônes : chaque fiche et chaque ligne a son image, pour ceux qui lisent peu
  var FICHE_ICONS = { gie: 'users', ninea: 'hash', rccm: 'landmark' };
  var FICHE_COLORS = { gie: 'bg-xamle-greenPale text-xamle-green', ninea: 'bg-xamle-blueLight text-xamle-blue', rccm: 'bg-amber-100 text-amber-800' };
  function ficheIcon(g) { return g.icon || FICHE_ICONS[g.id] || 'file-text'; }
  function ficheColor(id) { return FICHE_COLORS[id] || 'bg-xamle-greenPale text-xamle-green'; }
  var LINE_ICONS = [
    [/légalement|prouver/i, 'badge-check'], [/rassurer|confiance/i, 'handshake'], [/protéger/i, 'shield-check'],
    [/CNI|carte d'identit/i, 'id-card'], [/membre|plusieurs/i, 'users'], [/financement|subvention|crédit/i, 'hand-coins'],
    [/compte|banque|bancaire/i, 'wallet'], [/vendre|acheteur|marché/i, 'shopping-cart'], [/factur/i, 'receipt'],
    [/siège|adresse/i, 'map-pin'], [/résidence/i, 'house'], [/statuts/i, 'scroll-text'], [/nom et l'activité|activité/i, 'sprout']
  ];
  function lineIcon(t, fallback) {
    for (var i = 0; i < LINE_ICONS.length; i++) if (LINE_ICONS[i][0].test(t)) return LINE_ICONS[i][1];
    return fallback;
  }
  function ficheList(title, titleIcon, items, color, fallback) {
    if (!items || !items.length) return '';
    return '<div class="card space-y-2.5"><h2 class="flex items-center gap-2 text-[15px] font-bold"><i data-lucide="' + titleIcon + '" class="w-5 h-5 ' + color.split(' ')[1] + '"></i>' + title + '</h2><ul class="space-y-2 text-[14px]">' +
      items.map(function (t) {
        return '<li class="flex gap-3 items-center"><span class="w-10 h-10 rounded-xl ' + color + ' flex items-center justify-center shrink-0"><i data-lucide="' + lineIcon(t, fallback) + '" class="w-5 h-5"></i></span><span class="leading-snug">' + esc(t) + '</span></li>';
      }).join('') + '</ul></div>';
  }

  // Fiche « Bon à savoir » : comprendre, puis un seul bouton pour le faire à distance
  function renderGuide(id) {
    var g = guidesData.filter(function (x) { return x.id === id; })[0];
    if (!g) { appState.openGuide = null; return renderFormalisation(); }
    $('main-content').innerHTML =
      '<div class="space-y-3.5">' +
        '<div class="flex items-center gap-2"><button type="button" onclick="closeGuide()" aria-label="Retour" class="p-2 -ml-2 rounded-full"><i data-lucide="chevron-left" class="w-5 h-5"></i></button>' +
          '<span class="w-12 h-12 rounded-2xl ' + ficheColor(g.id) + ' flex items-center justify-center shrink-0"><i data-lucide="' + ficheIcon(g) + '" class="w-6 h-6"></i></span><h1 class="text-[18px] font-extrabold">' + esc(g.title) + '</h1></div>' +
        (g.sub ? '<p class="text-[14px] text-slate-700">' + esc(g.sub) + '</p>' : '') +
        '<div class="flex items-center gap-3 p-3 bg-xamle-green rounded-2xl text-white">' +
          '<button type="button" onclick="speak(this.dataset.id, this.dataset.say)" data-id="fiche-' + g.id + '" data-say="' + esc(ficheText(g)) + '" aria-label="Écouter la fiche" class="w-11 h-11 rounded-full bg-amber-300 text-xamle-text flex items-center justify-center shrink-0"><i data-lucide="volume-2" class="w-5 h-5"></i></button>' +
          '<span class="flex-1 text-[14px] font-semibold">Écouter la fiche</span>' + audioToggle(true) + '</div>' +
        ficheList('Pourquoi c\'est utile', 'thumbs-up', g.why, 'bg-xamle-greenPale text-xamle-green', 'check') +
        ficheList('Ce qu\'il faut préparer', 'clipboard-list', g.prepare, 'bg-xamle-blueLight text-xamle-blue', 'file-text') +
        (g.cost ? '<div class="flex items-center gap-3 p-3 rounded-xl bg-amber-50 text-amber-900 text-[13px] font-medium"><i data-lucide="coins" class="w-6 h-6 shrink-0"></i><span>' + esc(g.cost) + '</span></div>' : '') +
        '<button type="button" onclick="openDossier()" class="btn-primary w-full gap-2"><i data-lucide="smartphone" class="w-5 h-5"></i>' + (dossierState() === 'SENT' ? 'Suivre mon dossier' : 'Me formaliser') + '</button>' +
        '<p class="text-[11.5px] text-slate-500 text-center">Informations générales, à valider par l\'équipe XAMLE AGRI.</p>' +
      '</div>';
  }

  /* ---------------------------------------------------------------
   * Parcours « Me formaliser »
   * Le dossier est gardé dans le téléphone (appState.dossier) ; il sera
   * envoyé à Supabase quand la connexion par SMS sera branchée.
   * --------------------------------------------------------------- */
  var DOSSIER_STEPS = ['Diagnostic', 'Informations', 'Pièces', 'Envoi'];
  var SUIVI_ICONS = ['send', 'user-check', 'wallet', 'landmark', 'file-check'];
  var SUIVI = ['Dossier envoyé', 'Vérification par un conseiller', 'Paiement des frais (Wave / Orange Money)', 'Dépôt auprès de l\'autorité judiciaire', 'Documents disponibles'];
  var STATUTS = {
    SEUL: { nom: 'Entreprise individuelle', min: 1 },
    PETIT: { nom: 'GIE (Groupement d\'Intérêt Économique)', min: 2 },
    GRAND: { nom: 'Coopérative (SCOOPS)', min: 2 }
  };

  function dossier() {
    if (!appState.dossier) {
      appState.dossier = {
        step: 1, membresCat: catFromType(P.type), activite: (P.filieres || [])[0] || '', ca: '',
        nom: appState.orgName && appState.orgName !== 'Votre structure' ? appState.orgName : '',
        commune: P.region || '', adresse: '',
        membres: [{ nom: P.name || '', tel: P.phone || '' }],
        pieces: {}, autorisation: false, paiement: 'WAVE', telPaiement: P.phone || '',
        envoyeLe: null, suivi: 0
      };
    }
    return appState.dossier;
  }
  // Ex. « En cours : vérification par un conseiller »
  function suiviLabel(d) {
    if (d.suivi >= SUIVI.length) return 'Terminé : vos documents sont disponibles';
    return 'En cours : ' + SUIVI[d.suivi].charAt(0).toLowerCase() + SUIVI[d.suivi].slice(1);
  }
  function dossierState() {
    var d = appState.dossier;
    if (!d) return 'NEW';
    return d.envoyeLe ? 'SENT' : 'DRAFT';
  }

  function openDossier() {
    appState.openGuide = null;
    appState.openDossier = true;
    if (appState.currentTab !== 'formalisation') {
      appState.currentTab = 'formalisation';
      document.querySelectorAll('.nav-btn').forEach(function (b) { b.classList.toggle('is-active', b.dataset.tab === 'formalisation'); });
    }
    dossier();
    $('main-content').scrollTop = 0;
    renderDossier(); afterRender();
    speakSuivi();   // dossier déjà envoyé : où il en est, lu tout de suite
  }
  // Version simple : l'état du dossier envoyé est lu automatiquement, seulement s'il y a du nouveau
  function speakSuivi() {
    var d = appState.dossier;
    if (!d || !d.envoyeLe || !vocalMode() || d.suiviEntendu === d.suivi) return;
    d.suiviEntendu = d.suivi; saveState();
    if (d.parcours === 'EXISTANT') return setTimeout(function () { speak(d.suivi >= 5 ? 'v-fin' : 'v-envoye'); }, 400);
    setTimeout(function () { speak(d.suivi >= SUIVI.length ? 'suivi-fin' : 'suivi-' + Math.max(1, d.suivi)); }, 400);
  }
  function closeDossier() { stopAudio(); appState.openDossier = false; if (isSimple()) return switchTab('accueil'); renderFormalisation(); afterRender(); }

  function remoteHero() {
    var st = dossierState(), d = appState.dossier;
    var label = st === 'NEW' ? 'Commencer' : st === 'DRAFT' ? 'Continuer mon dossier (étape ' + d.step + ' sur 4)' : 'Suivre mon dossier';
    var sub = st === 'SENT' ? suiviLabel(d) :
      'Sans vous déplacer : vous envoyez vos pièces en photo, un conseiller XAMLE AGRI fait les démarches pour vous.';
    return '<section class="rounded-2xl p-4 bg-xamle-green text-white space-y-3">' +
      '<div class="flex items-center gap-3"><span class="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><i data-lucide="smartphone" class="w-6 h-6"></i></span>' +
      '<div><h2 class="text-[17px] font-extrabold leading-tight">Me formaliser</h2><p class="text-[12.5px] text-white/90 leading-snug mt-0.5">' + esc(sub) + '</p></div></div>' +
      '<button type="button" onclick="openDossier()" class="w-full min-h-[48px] rounded-xl bg-white text-xamle-green font-extrabold text-[15px]">' + label + '</button>' +
      '<button type="button" onclick="callAdvisor()" class="w-full inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold text-white/95 underline underline-offset-2"><i data-lucide="phone" class="w-4 h-4"></i>Une question ? Appeler un conseiller</button></section>';
  }

  // Chaque étape et chaque choix a son image, pour ceux qui lisent peu
  var STEP_ICONS = ['users', 'user-pen', 'camera', 'send'];
  var ACTIVITES = [['Maraîchage', 'carrot'], ['Fruits', 'apple'], ['Céréales locales', 'wheat'], ['Élevage', 'beef'], ['Aviculture', 'bird'],
    ['Poissonnerie', 'fish'], ['Apiculture', 'flower-2'], ['Transformation', 'cooking-pot']];

  // Plusieurs activités possibles : d.activites (liste) et d.activite (texte « A, B » pour les écrans et documents)
  function activitesOf(d) { return d.activites || (d.activite ? String(d.activite).split(', ').filter(Boolean) : []); }
  function firstActivite(d) { return activitesOf(d)[0] || ''; }
  function toggleActivite(name) {
    var d = dossier(), list = activitesOf(d).slice(), i = list.indexOf(name);
    if (i >= 0) list.splice(i, 1); else list.push(name);
    d.activites = list; d.activite = list.join(', ');
    renderDossier(); afterRender(); saveNow();
    if (i < 0 && vocalMode() && !d.envoyeLe) speakSeq([actAudioId(name)]);
  }
  // Photo réelle de chaque activité (assets/img/act/<nom>.jpg), à la place de l'icône
  function actSlug(name) { return String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(' ')[0]; }
  var ACT_PHOTOS = ['maraichage', 'fruits', 'cereales', 'elevage', 'aviculture', 'pisciculture', 'apiculture', 'transformation'];
  function actImgSrc(name) { var k = actSlug(name); if (k === 'poissonnerie') k = 'pisciculture'; return ACT_PHOTOS.indexOf(k) >= 0 ? 'assets/img/act/' + k + '.jpg?v=20261215e' : null; }
  function actPhoto(a, on) {
    var src = actImgSrc(a[0]);
    if (!src) return '<span class="w-12 h-12 rounded-full flex items-center justify-center ' + (on ? 'bg-xamle-green text-white' : 'bg-amber-50 text-amber-800') + '"><i data-lucide="' + a[1] + '" class="w-6 h-6"></i></span>';
    return '<span class="block w-full aspect-square rounded-xl overflow-hidden bg-slate-100"><img src="' + src + '" alt="" loading="lazy" class="w-full h-full object-cover"></span>';
  }
  function actAudioId(name) {
    return 'act-' + String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(' ')[0];
  }
  function stepper(step) {
    return '<div class="flex items-start justify-between px-1">' + DOSSIER_STEPS.map(function (lbl, i) {
      var n = i + 1, done = n < step, cur = n === step;
      return (i ? '<span class="flex-1 h-1 mt-[22px] mx-1 rounded-full ' + (done || cur ? 'bg-xamle-green' : 'bg-slate-200') + '"></span>' : '') +
        '<span class="flex flex-col items-center gap-1 w-14"><span class="w-11 h-11 rounded-full flex items-center justify-center ' +
        (done ? 'bg-xamle-green text-white' : cur ? 'bg-xamle-green text-white ring-4 ring-xamle-greenPale' : 'bg-slate-100 text-slate-400') + '">' +
        '<i data-lucide="' + (done ? 'check' : STEP_ICONS[i]) + '" class="w-5 h-5"></i></span>' +
        '<span class="text-[10.5px] text-center leading-tight ' + (cur ? 'font-bold text-xamle-green' : 'text-slate-500') + '">' + lbl + '</span></span>';
    }).join('') + '</div>';
  }

  /* Lecture à voix haute
   * Chaque phrase a un identifiant. En wolof, l'application joue le fichier
   * assets/audio/wo/<identifiant>.mp3 enregistré par l'équipe ; s'il n'existe
   * pas encore, elle lit le texte en français avec la voix du téléphone. */
  var AUDIO_TEXTS = {
    'q-personnes': 'Combien de personnes travaillent dans votre activité ? Seul, de 2 à 10, ou plus de 10.',
    'q-activite': 'Quelles sont vos activités principales ? Touchez les images : vous pouvez en choisir plusieurs. Ensuite, touchez le bouton vert « Suivant », en bas de l\'écran, pour passer à l\'étape suivante.',
    'q-groupement': 'Donnez le nom du groupement, la commune, et le quartier ou le village du siège.',
    'q-activite-infos': 'Donnez le nom de votre activité, la commune, et votre quartier ou village.',
    'q-membres': 'Écrivez le nom et le numéro de téléphone de chaque membre. Il faut au moins deux membres.',
    'q-vous': 'Écrivez votre nom et votre numéro de téléphone.',
    'q-cni': 'Prenez en photo la carte d\'identité de chaque membre, des deux côtés : le recto, puis le verso. Posez la carte à plat, en pleine lumière.',
    'q-autre': 'Prenez en photo le certificat de résidence. Il est obligatoire. Vous pouvez le demander à la mairie ou au chef de village.',
    'q-recap': 'Vérifiez les informations de votre dossier avant de l\'envoyer.',
    'q-paiement': 'Rien à payer maintenant. Choisissez Wave ou Orange Money. Le conseiller vous enverra la demande de paiement après vérification.',
    'cue-suivant': 'Touchez maintenant le bouton vert « Suivant ».',
    'cue-envoyer': 'Touchez maintenant le bouton vert « Envoyer ».',
    'st-SEUL': 'Je travaille seul.',
    'st-PETIT': 'Nous sommes 2 à 10.',
    'st-GRAND': 'Plus de 10 membres.',
    'act-maraichage': 'Maraîchage.', 'act-fruits': 'Fruits : mangues, agrumes, bananes.', 'act-cereales': 'Céréales locales.', 'act-elevage': 'Élevage.', 'act-aviculture': 'Aviculture.',
    'act-pisciculture': 'Poissonnerie.', 'act-poissonnerie': 'Poissonnerie.', 'act-apiculture': 'Apiculture.', 'act-transformation': 'Transformation.',
    'acc-mandat': 'Première case : le mandat. Vous donnez à XAMLE AGRI le droit de faire, en votre nom, les démarches de formalisation auprès des administrations. Vous certifiez que vos informations et vos documents sont exacts.',
    'acc-donnees': 'Deuxième case : vos données personnelles. Vous acceptez que XAMLE AGRI utilise votre identité, votre téléphone, votre adresse et les photos de vos pièces seulement pour ces démarches, comme le prévoit la loi sénégalaise sur les données personnelles.',
    'q-accord': 'Votre accord. Cochez les deux cases. La première donne à XAMLE AGRI le droit de faire les démarches à votre place. La deuxième accepte que vos informations servent seulement à ces démarches, comme le prévoit la loi sénégalaise sur les données personnelles. Vous pouvez demander à les voir, les corriger ou les supprimer.',
    'suivi-1': 'Votre dossier est envoyé. Un conseiller XAMLE AGRI est en train de le vérifier.',
    'suivi-2': 'Votre dossier est vérifié. Vous allez recevoir la demande de paiement des frais par Wave ou Orange Money.',
    'suivi-3': 'Paiement reçu. Le conseiller dépose votre dossier auprès de l\'autorité judiciaire, au greffe du tribunal.',
    'suivi-4': 'Vos documents sont en cours de préparation. Vous serez prévenu dès qu\'ils seront prêts.',
    'suivi-fin': 'Félicitations ! Votre formalisation est terminée. Vos documents sont disponibles dans l\'application.',
    'mode-choix': 'Bienvenue sur XAMLE AGRI. Si vous lisez bien, touchez le livre. Si vous préférez écouter, touchez l\'oreille.',
    'mode-lire': 'Je lis bien : le mode lecture, avec tous les écrans.',
    'mode-ecouter': 'Je préfère écouter : le mode écoute, avec des images et des boutons pour écouter.',
    'h-formaliser': 'Me formaliser : créez votre GIE ou votre entreprise sans vous déplacer.',
    'h-dossier': 'Mes documents : vos numéros NINEA et RCCM, vos documents, les structures qui accompagnent et les offres des partenaires.',
    'h-vendre': 'Marché. Dans Achats : les produits des autres vendeurs. Dans Ventes : vos produits. Pour vendre votre récolte, touchez le bouton vert Vendre, en bas de l\'écran.',
    'h-conseiller': 'Mon conseiller : un conseiller XAMLE AGRI vous aide par téléphone ou sur WhatsApp.',
    'h-aide': 'Orientation : les appels à candidature, et un service d\'assistance payant pour remplir votre demande.',
    'v-produit': 'Que voulez-vous vendre ? Touchez l\'image de votre produit, puis prenez-le en photo. Vous pouvez aussi le filmer.',
    'v-quantite': 'Quelle quantité avez-vous ? Touchez plus ou moins.',
    'v-prix': 'Quel est votre prix pour un kilo ? Touchez plus ou moins.',
    'v-publier': 'Vérifiez votre offre, puis touchez Publier. Les acheteurs pourront vous contacter.',
    'm-interesse': 'Combien voulez-vous acheter ? Touchez plus ou moins, puis touchez le bouton vert « Envoyer ma demande ».',
    'm-demande': 'Un acheteur est intéressé par votre offre. Ouvrez Ventes, puis touchez Accepter pour lui donner votre numéro.',
    'm-acceptee': 'Bonne nouvelle : le vendeur a accepté votre demande. Touchez Appeler pour le joindre.',
    'v-publie': 'Bravo ! Votre offre est publiée. Les acheteurs peuvent maintenant la voir.',
    'o-titre': 'Ventes : voici les produits que vous vendez. Quand un produit est vendu, touchez Retirer.',
    'md-titre': 'Votre structure est formalisée. Voici vos numéros, vos attestations, vos cartes, les structures qui peuvent vous accompagner et les offres des partenaires.',
    'mc-titre': 'Mes cartes. D\'abord la carte de commerçant, ensuite la carte import-export. Touchez une carte pour écouter comment l\'obtenir.',
    'carte-commercant': 'Carte de commerçant. Elle permet de vendre vos produits en règle, au marché, en gros et aux entreprises. Il faut d\'abord le registre du commerce et le NINEA. Préparez la copie de votre carte d\'identité, un certificat de résidence et un extrait de casier judiciaire. Allez à la Chambre de commerce de votre région. Si vous avez déjà la carte, touchez le bouton vert pour la prendre en photo. Sinon, touchez le bouton du dessous : votre conseiller vous aide.',
    'carte-importexport': 'Carte import-export. Elle permet de vendre à l\'étranger ou de faire venir du matériel. Il faut d\'abord la carte de commerçant. Préparez le NINEA, la carte de commerçant, la carte d\'identité du gérant, une photo d\'identité, le reçu du COSEC et un timbre fiscal. Le formulaire se prend à la Chambre de commerce. Comptez environ un mois. Si vous avez déjà la carte, touchez le bouton vert pour la prendre en photo. Sinon, touchez le bouton du dessous : votre conseiller vous aide.',
    'carte-pro': 'Carte professionnelle. Elle montre votre métier. Votre conseiller vous dit quelle carte demander. Si vous l\'avez déjà, touchez le bouton vert pour la prendre en photo.',
    'carte-ajoutee': 'C\'est fait. Votre carte est enregistrée dans vos documents.',
    'aide-titre': 'Orientation. Choisissez un appel à candidature. Service d\'assistance payant : un conseiller XAMLE AGRI remplit votre demande et la dépose.',
    'f-prefs': 'Choisissez votre langue : français ou wolof. Puis choisissez : écouter les questions, ou les lire.',
    'aide-objet': 'Objet de l\'aide, tel qu\'il est indiqué dans l\'appel à candidature.',
    'aide-envoye': 'Votre demande est envoyée. Le conseiller prépare le formulaire et vous appelle pour le relire et le signer.'
  };
  function ficheText(g) {
    return g.title + '. ' + (g.sub || '') + ' Pourquoi c\'est utile : ' + (g.why || []).join('. ') + '. Ce qu\'il faut préparer : ' + (g.prepare || []).join('. ') + '.';
  }
  (X.guides || []).forEach(function (g) { AUDIO_TEXTS['fiche-' + g.id] = ficheText(g); });

  function audioLang() { return appState.audioLang || (P.lang === 'WO' ? 'WO' : 'FR'); }
  function setAudioLang(l) {
    appState.audioLang = l; saveNow();
    if (appState.openDossier) renderDossier(); else if (appState.openGuide) renderGuide(appState.openGuide);
    else if (appState.currentTab === 'accueil') return switchTab('accueil');
    afterRender();
  }
  function audioToggle(dark) {
    var cur = audioLang();
    return '<div class="flex items-center gap-1 p-0.5 rounded-full shrink-0 ' + (dark ? 'bg-white/20' : 'bg-slate-200/80') + '" role="group" aria-label="Langue de l\'audio">' +
      [['FR', 'FR'], ['WO', 'Wolof']].map(function (l) {
        var on = cur === l[0];
        return '<button type="button" aria-pressed="' + on + '" onclick="setAudioLang(\'' + l[0] + '\')" class="px-2.5 py-1 rounded-full text-[12px] font-bold ' + (on ? 'bg-white text-xamle-green shadow-sm' : (dark ? 'text-white' : 'text-slate-600')) + '">' + l[1] + '</button>';
      }).join('') + '</div>';
  }

  // Lecture en cours : { id, audio (fichier wolof) ou null (voix du téléphone), paused }
  var playing = null;
  function paintSayButtons() {
    document.querySelectorAll('button[data-say]').forEach(function (b) {
      var me = playing && playing.id === b.dataset.id;
      var icon = !me ? (b.dataset.icon || 'volume-2') : playing.paused ? 'play' : 'pause';
      b.setAttribute('aria-label', !me ? 'Écouter' : playing.paused ? 'Reprendre' : 'Pause');
      b.setAttribute('aria-pressed', me && !playing.paused ? 'true' : 'false');
      b.classList.toggle('ring-4', !!me); b.classList.toggle('ring-amber-200', !!me);
      var cls = (b.querySelector('svg,i') || {}).getAttribute ? b.querySelector('svg,i').getAttribute('class') : 'w-5 h-5';
      b.innerHTML = '<i data-lucide="' + icon + '" class="' + (cls || 'w-5 h-5').replace(/lucide\S*/g, '').trim() + '"></i>';
    });
    icons();
  }
  var audioQueue = [];
  function finished(id) {
    if (playing && playing.id === id) {
      playing = null; paintSayButtons();
      if (audioQueue.length) { var next = audioQueue.shift(); setTimeout(function () { if (!playing) speak(next); }, 250); }
    }
  }
  // Lire plusieurs phrases à la suite (ex. : la réponse choisie, puis la question suivante)
  // Règle : la dernière question d'une étape dit toujours quel bouton vert toucher
  var CUE_AFTER = { 'q-vous': 'cue-suivant', 'q-membres': 'cue-suivant', 'q-autre': 'cue-suivant', 'q-accord': 'cue-envoyer',
    'v-produit': 'cue-suivant', 'v-quantite': 'cue-suivant', 'v-prix': 'cue-suivant' };
  function speakSeq(ids) { stopAudio(); speak(ids[0]); audioQueue = audioQueue.concat(ids.slice(1)); }
  function vocalMode() { return isSimple() && appState.formMode !== 'ECRIT'; }
  function stopAudio() {
    audioQueue = [];
    if (playing && playing.audio) { try { playing.audio.pause(); } catch (e) {} }
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    if (playing) { playing = null; paintSayButtons(); }
  }
  /* Voix du téléphone : beaucoup de téléphones Android ne savent pas mettre la voix
   * en pause. On découpe donc le texte en morceaux et on garde l'endroit atteint :
   * la pause arrête la voix, la reprise repart du mot (ou du morceau) en cours. */
  function ttsFr(id, text) {
    var synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) { finished(id); return showToast('La lecture à voix haute n\'est pas disponible sur ce téléphone.'); }
    var parts = (text.match(/[^.?!:;,]+[.?!:;,]*\s*/g) || [text]).filter(function (x) { return x.trim(); });
    playing.tts = { parts: parts, i: 0, from: 0, reached: 0, token: 0 };
    ttsNext(id);
  }
  function ttsNext(id) {
    var t = playing && playing.id === id && playing.tts;
    if (!t || playing.paused) return;
    if (t.i >= t.parts.length) return finished(id);
    var synth = window.speechSynthesis, token = ++t.token;
    var chunk = t.parts[t.i].slice(t.from);
    var u = new SpeechSynthesisUtterance(chunk); u.lang = 'fr-FR'; u.rate = 0.9;
    t.reached = t.from;
    u.onboundary = function (e) { if (token === t.token && e.name !== 'sentence') t.reached = t.from + (e.charIndex || 0); };
    var done = function () {
      if (!playing || playing.tts !== t || token !== t.token || playing.paused) return;
      t.token++; t.i++; t.from = 0; ttsNext(id);
    };
    u.onend = done;
    u.onerror = function (e) { if (e && (e.error === 'interrupted' || e.error === 'canceled')) return; done(); };
    try { synth.cancel(); synth.speak(u); } catch (e) { return finished(id); }
    // Filet de sécurité : certains téléphones n'envoient pas « fin de lecture »
    var idle = 0, watch = setInterval(function () {
      if (!playing || playing.tts !== t || token !== t.token || playing.paused) return clearInterval(watch);
      idle = synth.speaking || synth.pending ? 0 : idle + 1;
      if (idle >= 3) { clearInterval(watch); done(); }
    }, 400);
  }
  // Un appui : écouter. Pendant la lecture : pause. En pause : reprendre.
  function speak(id, text) {
    text = text || AUDIO_TEXTS[id] || id;
    if (playing && playing.id === id) {
      if (!playing.paused) {
        playing.paused = true;
        if (playing.audio) playing.audio.pause();
        else if (playing.tts) {
          var t = playing.tts;
          t.token++;                       // la lecture coupée ne compte pas comme terminée
          t.from = t.reached;              // reprendre au dernier mot entendu
          try { window.speechSynthesis.cancel(); } catch (e) {}
        }
      } else {
        playing.paused = false;
        if (playing.audio) { var pr = playing.audio.play(); if (pr && pr.catch) pr.catch(function () {}); }
        else if (playing.tts) ttsNext(id);
      }
      return paintSayButtons();
    }
    stopAudio();
    playing = { id: id, audio: null, paused: false };
    var cue = CUE_AFTER[id] || (isSimple() && (id === 'q-recap' || id === 'q-paiement') ? 'cue-suivant' : null);
    if (cue) audioQueue = [cue];
    paintSayButtons();
    if (audioLang() !== 'WO') return ttsFr(id, text);
    var a = new Audio('assets/audio/wo/' + id + '.mp3'), fellBack = false;
    var fallback = function () {
      if (fellBack || !playing || playing.id !== id) return; fellBack = true;
      playing.audio = null;
      showToast('Audio wolof pas encore enregistré : lecture en français.');
      ttsFr(id, text);
    };
    a.onerror = fallback;
    a.onended = function () { finished(id); };
    playing.audio = a;
    var pr2 = a.play(); if (pr2 && pr2.catch) pr2.catch(fallback);
  }
  function sayBtn(id, text) {
    return '<button type="button" onclick="speak(this.dataset.id, this.dataset.say)" data-id="' + id + '" data-say="' + esc(text || AUDIO_TEXTS[id] || '') + '" aria-label="Écouter" class="w-10 h-10 rounded-full bg-amber-300 text-xamle-text flex items-center justify-center shrink-0"><i data-lucide="volume-2" class="w-5 h-5"></i></button>';
  }
  function miniSayBtn(id) {
    return '<button type="button" onclick="speak(this.dataset.id, this.dataset.say)" data-id="' + id + '" data-say="' + esc(AUDIO_TEXTS[id] || '') + '" aria-label="Écouter" class="w-8 h-8 rounded-full bg-amber-300 text-xamle-text flex items-center justify-center shadow-sm"><i data-lucide="volume-2" class="w-4 h-4"></i></button>';
  }
  function qTitle(icon, title, audioId) {
    return '<div class="flex items-center gap-2.5"><span class="w-10 h-10 rounded-xl bg-xamle-greenPale text-xamle-green flex items-center justify-center shrink-0"><i data-lucide="' + icon + '" class="w-5 h-5"></i></span>' +
      '<h2 class="flex-1 text-[15px] font-bold leading-snug">' + title + '</h2>' + (audioId ? sayBtn(audioId) : '') + '</div>';
  }
  // Pictogramme « nombre de personnes » : 1, 3 ou 5 silhouettes
  function people(n, on) {
    var out = '';
    for (var i = 0; i < n; i++) out += '<i data-lucide="user-round" class="w-5 h-5 -mx-[3px]' + (i === 4 ? ' opacity-60' : '') + '"></i>';
    return '<span class="w-[76px] h-14 rounded-xl flex items-center justify-center shrink-0 ' + (on ? 'bg-xamle-green text-white' : 'bg-xamle-greenPale text-xamle-green') + '">' + out + (n === 5 ? '<span class="text-[13px] font-extrabold ml-0.5">+</span>' : '') + '</span>';
  }
  function choice(field, value, label, current, sub, visual) {
    var on = current === value;
    return '<button type="button" aria-pressed="' + on + '" onclick="dossierSet(\'' + field + '\',\'' + value + '\', true)" class="w-full text-left p-2.5 rounded-2xl border-2 transition flex items-center gap-3 ' +
      (on ? 'border-xamle-green bg-xamle-greenPale' : 'border-slate-200 bg-white') + '">' + (visual || '') +
      '<span class="flex-1"><span class="block text-[15px] font-bold">' + label + '</span>' +
      (sub ? '<span class="block text-[12px] text-slate-600">' + sub + '</span>' : '') + '</span>' +
      '<span class="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ' + (on ? 'border-xamle-green bg-xamle-green text-white' : 'border-slate-300') + '">' + (on ? '<i data-lucide="check" class="w-4 h-4"></i>' : '') + '</span></button>';
  }

  /* ---------- Producteur déjà formalisé ailleurs : vérification de ses papiers ----------
   * Même fiche « dossier » (type VERIFICATION côté base) : statut 1 = papiers reçus,
   * 2 = vérification en cours, 5 = vérifié (le producteur est alors considéré formalisé). */
  var VERIF_SUIVI = ['Papiers envoyés', 'Vérification par un conseiller', 'Vérifié : vous êtes reconnu formalisé'];
  var VERIF_ICONS = ['send', 'user-check', 'badge-check'];
  AUDIO_TEXTS['parcours-q'] = 'Votre activité est-elle déjà formalisée ? Si vous avez déjà un NINEA, touchez : je suis déjà formalisé. Sinon, touchez : je ne suis pas encore formalisé.';
  AUDIO_TEXTS['parcours-nouveau'] = 'Je ne suis pas encore formalisé. XAMLE AGRI fait les démarches avec vous.';
  AUDIO_TEXTS['parcours-existant'] = 'Je suis déjà formalisé. J\'ai déjà mon NINEA. Un conseiller vérifie mes papiers.';
  AUDIO_TEXTS['v-statut'] = 'Votre statut : vous travaillez seul, en GIE, ou en coopérative ?';
  AUDIO_TEXTS['v-nom'] = 'Le nom de votre structure, tel qu\'il est écrit sur vos papiers.';
  AUDIO_TEXTS['v-numeros'] = 'Vos numéros. Écrivez votre numéro NINEA. Le numéro RCCM, seulement si vous en avez un. Si vous ne savez pas écrire, demandez à un proche ou à votre conseiller.';
  AUDIO_TEXTS['v-papiers'] = 'Prenez en photo vos papiers : l\'attestation NINEA, le papier d\'enregistrement de votre structure, et votre carte d\'identité, recto et verso.';
  AUDIO_TEXTS['v-accord'] = 'Cochez la case pour accepter que XAMLE AGRI utilise ces papiers seulement pour vérifier votre formalisation.';
  AUDIO_TEXTS['v-envoye'] = 'Vos papiers sont envoyés. Un conseiller XAMLE AGRI va les vérifier. Vous recevrez une notification.';
  AUDIO_TEXTS['v-fin'] = 'Félicitations, vos papiers sont vérifiés. Vous pouvez maintenant vendre au Marché et demander des aides.';
  function dossierPristine(d) { return !d.envoyeLe && d.step === 1 && !d.prefs && !Object.keys(d.pieces || {}).length; }
  function parcoursChoice() {
    var card = function (p, img, icon, title, sub, aid) {
      return '<div class="relative"><button type="button" onclick="setParcours(\'' + p + '\')" class="card w-full text-left flex items-center gap-3 !p-3 hover:border-xamle-green">' +
        '<span class="w-16 h-16 rounded-2xl ' + img + ' flex items-center justify-center shrink-0"><i data-lucide="' + icon + '" class="w-9 h-9"></i></span>' +
        '<span class="flex-1 min-w-0" style="padding-right:44px"><span class="block text-[16px] font-extrabold leading-tight">' + title + '</span><span class="block text-[12.5px] text-slate-600 leading-snug mt-0.5">' + sub + '</span></span></button>' +
        '<span class="absolute right-3 top-1/2 -translate-y-1/2">' + miniSayBtn(aid) + '</span></div>';
    };
    return '<div class="card space-y-3">' + qTitle('circle-help', 'Votre activité est-elle déjà formalisée ?', 'parcours-q') + '</div>' +
      card('NOUVEAU', 'bg-amber-100 text-amber-800', 'file-plus-2', 'Je ne suis pas encore formalisé', 'XAMLE AGRI fait les démarches avec vous.', 'parcours-nouveau') +
      card('EXISTANT', 'bg-xamle-greenPale text-xamle-green', 'badge-check', 'Je suis déjà formalisé', 'J\'ai déjà mon NINEA. Un conseiller vérifie mes papiers.', 'parcours-existant');
  }
  function setParcours(p) {
    var d = dossier(); stopAudio();
    d.parcours = p;
    if (p === 'EXISTANT') {
      if (!d.membresCat) d.membresCat = catFromType(P.type) || 'SEUL';
      d.ninea = d.ninea || ''; d.rccm = d.rccm || '';
      if (!(d.nom || '').trim()) d.nom = (P.org || '').trim();
      if (d.membres[0] && !d.membres[0].nom) { d.membres[0].nom = P.name || ''; d.membres[0].tel = P.phone || ''; }
      d.activites = (P.filieres || []).slice(); d.activite = d.activites[0] || ''; d.commune = P.region || d.commune;
    }
    saveNow(); $('main-content').scrollTop = 0; renderDossier(); afterRender();
    if (p === 'EXISTANT' && vocalMode()) setTimeout(function () { speak('v-statut'); }, 300);
    else if (p !== 'EXISTANT') autoSpeak();
  }
  function verifRegistreLabel(d) {
    return d.membresCat === 'GRAND' ? 'Agrément de la coopérative' : d.membresCat === 'PETIT' ? 'Récépissé ou RCCM du GIE' : 'RCCM (si vous en avez un)';
  }
  function verifMissing(d) {
    var m = [];
    if (!(d.nom || '').trim()) m.push('le nom de la structure');
    if ((d.ninea || '').replace(/\D/g, '').length < 7) m.push('le numéro NINEA');
    if (!d.pieces['v-ninea']) m.push('la photo de l\'attestation NINEA');
    if (d.membresCat !== 'SEUL' && !d.pieces['v-registre']) m.push('la photo du ' + (d.membresCat === 'GRAND' ? 'l\'agrément' : 'récépissé ou RCCM'));
    if (!cniPhoto(d, 0, 'recto') || !cniPhoto(d, 0, 'verso')) m.push('votre carte d\'identité (recto et verso)');
    if (!d.consentDonnees) m.push('votre accord');
    return m;
  }
  function verifForm(d) {
    var cat = function (c, label) { return bigToggle("dossierSet('membresCat','" + c + "',true)", d.membresCat === c, c === 'SEUL' ? 'user-round' : c === 'PETIT' ? 'users' : 'users-round', label); };
    var miss = verifMissing(d);
    return '<div class="card space-y-3">' + qTitle('users', 'Votre statut', 'v-statut') +
        '<div class="grid grid-cols-3 gap-2">' + cat('SEUL', 'Seul') + cat('PETIT', 'GIE') + cat('GRAND', 'Coopérative') + '</div></div>' +
      '<div class="card space-y-2.5">' + qTitle('store', 'Nom de votre structure', 'v-nom') +
        '<input type="text" value="' + esc(d.nom || '') + '" oninput="dossierSet(\'nom\', this.value); verifPaint()" maxlength="80" class="field-sm" placeholder="Ex. : GIE Bokk Jom"></div>' +
      '<div class="card space-y-2.5">' + qTitle('hash', 'Vos numéros', 'v-numeros') +
        '<label class="block"><span class="field-label">Numéro NINEA <span class="text-red-700">*</span></span><input type="text" inputmode="numeric" value="' + esc(d.ninea || '') + '" oninput="dossierSet(\'ninea\', this.value); verifPaint()" maxlength="20" class="field-sm tabular-nums" placeholder="Ex. : 012345678"></label>' +
        '<label class="block"><span class="field-label">Numéro RCCM (si vous en avez un)</span><input type="text" value="' + esc(d.rccm || '') + '" oninput="dossierSet(\'rccm\', this.value); verifPaint()" maxlength="40" class="field-sm" placeholder="Ex. : SN-THS-2024-C-00123"></label></div>' +
      '<div class="card space-y-2.5">' + qTitle('camera', 'Photos de vos papiers', 'v-papiers') +
        photoSlot('v-ninea', 'Attestation NINEA', d) +
        photoSlot('v-registre', verifRegistreLabel(d), d) +
        cniBlock(d, d.membres[0] || { nom: P.name }, 0) + '</div>' +
      '<div class="card space-y-2.5">' + qTitle('shield-check', 'Votre accord', 'v-accord') +
        consentBox('consentDonnees', !!d.consentDonnees, 'shield-check', '<b>Mes papiers.</b> J\'accepte que XAMLE AGRI utilise ces papiers <b>uniquement pour vérifier ma formalisation</b>, conformément à la loi n° 2008-12 sur les données personnelles.') +
        dataRightsDetails() + '</div>' +
      '<p id="v-miss" class="text-[12.5px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2.5' + (miss.length ? '' : ' hidden') + '"><b>Il manque :</b> <span>' + esc(miss.join(', ')) + '</span>.</p>' +
      '<button type="button" id="v-send" onclick="verifSubmit()" class="btn-primary w-full gap-2' + (miss.length ? ' opacity-60' : ' cta-pulse') + '"><i data-lucide="send" class="w-5 h-5"></i>Envoyer pour vérification</button>' +
      '<button type="button" onclick="setParcours(null)" class="w-full py-2 text-[13px] font-bold text-slate-500 underline">Je ne suis pas encore formalisé</button>';
  }
  function verifPaint() {   // met à jour « Il manque » et le bouton pendant la saisie, sans tout redessiner
    var d = dossier(), miss = verifMissing(d), box = $('v-miss'), b = $('v-send');
    if (box) { box.classList.toggle('hidden', !miss.length); box.querySelector('span').textContent = miss.join(', '); }
    if (b) { b.classList.toggle('opacity-60', !!miss.length); b.classList.toggle('cta-pulse', !miss.length); }
  }
  function verifSubmit() {
    var d = dossier(), miss = verifMissing(d);
    if (miss.length) { showToast('Il manque : ' + miss[0] + '.'); return; }
    d.envoyeLe = new Date().toISOString(); d.suivi = 1; d.remote = null;
    $('main-content').scrollTop = 0;
    renderDossier(); afterRender(); saveNow();
    showToast('Papiers envoyés ! Un conseiller XAMLE AGRI va les vérifier.');
    if (vocalMode()) { d.suiviEntendu = d.suivi; setTimeout(function () { speak('v-envoye'); }, 400); }
    syncDossier();
  }
  function verifStep(d) { return d.suivi >= 5 ? 3 : Math.min(Math.max(d.suivi, 1), 2); }   // étapes faites
  function verifSuivi(d) {
    var date = new Date(d.envoyeLe).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    var done = verifStep(d), finished = d.suivi >= 5;
    return '<div class="p-3 rounded-xl ' + (finished ? 'bg-xamle-green text-white' : 'bg-xamle-greenPale text-xamle-green') + ' text-[13px] font-semibold flex gap-2 items-center"><i data-lucide="badge-check" class="w-5 h-5 shrink-0"></i><span class="flex-1">' +
        (finished ? 'Papiers vérifiés : vous êtes reconnu formalisé.' : 'Papiers envoyés le ' + date) + '</span>' + sayBtn(finished ? 'v-fin' : 'v-envoye') + '</div>' +
      (d.remote
        ? '<div class="flex items-center gap-2 text-[12.5px] text-slate-600 px-1"><i data-lucide="hash" class="w-4 h-4 text-xamle-green"></i><span>Demande n° <b class="text-xamle-text">' + esc(d.remote.numero) + '</b> · reçue par XAMLE AGRI</span></div>'
        : '<div class="flex items-center gap-2 text-[12.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2"><i data-lucide="wifi-off" class="w-4 h-4 shrink-0"></i><span>Papiers gardés dans le téléphone : ils partiront tout seuls dès que le réseau revient.</span></div>') +
      (d.noteConseiller ? '<div class="card !p-3 flex gap-2 items-start"><i data-lucide="message-square-text" class="w-5 h-5 text-xamle-blue shrink-0"></i><span class="text-[13px]"><b>Message du conseiller :</b> ' + esc(d.noteConseiller) + '</span></div>' : '') +
      '<ol class="card !py-1">' + VERIF_SUIVI.map(function (s, i) {
        var state = i < done ? 'done' : i === done ? 'current' : 'todo';
        var bullet = state === 'done' ? '<span class="step-dot bg-xamle-green text-white"><i data-lucide="check" class="w-4 h-4"></i></span>'
          : '<span class="step-dot ' + (state === 'current' ? 'border-2 border-xamle-green text-xamle-green' : 'border border-slate-300 text-slate-400') + '"><i data-lucide="' + VERIF_ICONS[i] + '" class="w-4 h-4"></i></span>';
        return '<li class="flex gap-3 items-center py-2.5' + (i ? ' border-t border-slate-100' : '') + '">' + bullet +
          '<span class="text-[14px] ' + (state === 'current' ? 'font-bold' : 'font-semibold') + '">' + s + (state === 'current' ? ' <span class="pill bg-amber-100 text-amber-900 ml-1">En cours</span>' : '') + '</span></li>';
      }).join('') + '</ol>' +
      (finished ? numbersCard(d) : '') +
      verifPapersCard(d) +
      '<button type="button" onclick="callAdvisor()" class="btn-outline w-full gap-2"><i data-lucide="headset" class="w-5 h-5"></i>Contacter mon conseiller</button>' +
      '<div class="rounded-xl border border-dashed border-slate-300 p-3 space-y-2"><p class="text-[11.5px] font-bold uppercase text-slate-500">Démonstration</p>' +
        (finished ? '<button type="button" onclick="dossierRestart()" class="w-full py-2.5 rounded-xl bg-slate-100 text-slate-700 text-[13px] font-bold">Recommencer (démo)</button>'
          : d.remote ? '<p class="text-[11.5px] text-slate-500">Votre conseiller valide vos papiers depuis l\'espace conseiller : cet écran se met à jour tout seul.</p>'
          : '<button type="button" onclick="verifDemoOk()" class="w-full py-2.5 rounded-xl bg-slate-100 text-slate-700 text-[13px] font-bold">Papiers vérifiés (démo)</button>') + '</div>';
  }
  function verifPapersCard(d) {
    var items = [['v-ninea', 'Attestation NINEA'], ['v-registre', verifRegistreLabel(d)], ['cni-0-recto', 'CNI recto'], ['cni-0-verso', 'CNI verso']]
      .filter(function (x) { return d.pieces[x[0]]; });
    return '<div class="card space-y-2"><h2 class="flex items-center gap-2 text-[15px] font-bold"><i data-lucide="files" class="w-5 h-5 text-xamle-green"></i>Mes papiers</h2>' +
      '<div class="grid grid-cols-2 gap-2">' + items.map(function (x) {
        return '<button type="button" onclick="zoomPhoto(this.querySelector(\'img\').src)" class="text-left"><img src="' + d.pieces[x[0]] + '" alt="" class="w-full h-24 object-cover rounded-xl border border-slate-200"><span class="block text-[11.5px] font-bold mt-1">' + esc(x[1]) + '</span></button>';
      }).join('') + '</div></div>';
  }
  function verifDemoOk() { var d = dossier(); d.suivi = 5; saveNow(); renderDossier(); afterRender(); showToast('Papiers vérifiés : vous êtes reconnu formalisé.'); if (vocalMode()) speak('v-fin'); }

  function renderDossier() {
    var d = dossier();
    var head = '<div class="flex items-center gap-1"><button type="button" onclick="closeDossier()" aria-label="Retour" class="p-2 -ml-2 rounded-full"><i data-lucide="chevron-left" class="w-5 h-5"></i></button>' +
      '<h1 class="flex-1 text-[17px] font-extrabold">' + (d.parcours === 'EXISTANT' ? 'Je suis déjà formalisé' : 'Me formaliser') + '</h1>' + (isSimple() && (d.prefs || d.parcours === 'EXISTANT') ? '' : audioToggle()) + '</div>';
    var html;
    if (d.envoyeLe) html = head + (d.parcours === 'EXISTANT' ? verifSuivi(d) : dossierSuivi(d));
    else if (!d.parcours && dossierPristine(d)) html = head + parcoursChoice();
    else if (d.parcours === 'EXISTANT') html = head + verifForm(d);
    else if (isSimple() && !d.prefs) html = head + dossierPrefs();
    else html = head + stepper(d.step) + [null, dossierStep1, dossierStep2, dossierStep3, dossierStep4][d.step](d) + dossierNav(d) + (d.step === 1 ? demoProfileBlock() : '');
    $('main-content').innerHTML = '<div class="space-y-3.5">' + html + '</div>';
  }

  // Version simple : langue (français / wolof) puis vocal ou écrit, avant les questions
  function bigToggle(onclick, on, icon, label, sub) {
    return '<button type="button" aria-pressed="' + on + '" onclick="' + onclick + '" class="flex flex-col items-center gap-2 p-3 rounded-3xl border-2 transition ' + (on ? 'border-xamle-green bg-xamle-greenPale' : 'border-slate-200 bg-white') + '">' +
      '<span class="w-16 h-16 rounded-2xl flex items-center justify-center ' + (on ? 'bg-xamle-green text-white' : 'bg-amber-50 text-amber-800') + '"><i data-lucide="' + icon + '" class="w-8 h-8"></i></span>' +
      '<span class="text-[15px] font-extrabold">' + label + '</span>' + (sub ? '<span class="text-[11.5px] text-slate-500 -mt-1">' + sub + '</span>' : '') + '</button>';
  }
  function dossierPrefs() {
    var l = audioLang(), m = appState.formMode || 'VOCAL';
    return '<div class="card space-y-3">' + qTitle('languages', 'Votre langue', 'f-prefs') +
        '<div class="grid grid-cols-2 gap-2.5">' + bigToggle("setPrefLang('FR')", l === 'FR', 'flag', 'Français') + bigToggle("setPrefLang('WO')", l === 'WO', 'flag', 'Wolof') + '</div></div>' +
      '<div class="card space-y-3">' + qTitle('ear', 'Vocal ou écrit ?', null) +
        '<div class="grid grid-cols-2 gap-2.5">' + bigToggle("setFormMode('VOCAL')", m === 'VOCAL', 'ear', 'Vocal', 'J\'écoute les questions') + bigToggle("setFormMode('ECRIT')", m === 'ECRIT', 'pen-line', 'Écrit', 'Je lis les questions') + '</div></div>' +
      '<button type="button" onclick="startDossierQuestions()" class="btn-primary w-full gap-2">Commencer<i data-lucide="arrow-right" class="w-5 h-5"></i></button>';
  }
  function setPrefLang(l) { appState.audioLang = l; saveNow(); renderDossier(); afterRender(); }
  function setFormMode(m) { appState.formMode = m; saveNow(); renderDossier(); afterRender(); }
  function startDossierQuestions() { var d = dossier(); d.prefs = true; if (!appState.formMode) appState.formMode = 'VOCAL'; saveNow(); renderDossier(); afterRender(); autoSpeak(); }
  // En mode vocal, la question de l'écran est lue d'elle-même
  function autoSpeak() {
    if (!isSimple() || appState.formMode === 'ECRIT') return;
    var b = document.querySelector('#main-content .card button[data-say]');
    if (b) speak(b.dataset.id, b.dataset.say);
  }

  function dossierNav(d) {
    return '<div class="grid grid-cols-2 gap-2.5 pt-1">' +
      (d.step > 1 ? '<button type="button" onclick="dossierMove(-1)" class="btn-outline gap-1.5"><i data-lucide="arrow-left" class="w-5 h-5"></i>Retour</button>' : '<span></span>') +
      (d.step < 4 || splitEnvoi() && sub4(d) < 3 ? '<button type="button" data-next onclick="dossierMove(1)" class="btn-primary !min-h-[48px] gap-1.5' + (stepComplete(d) ? ' cta-pulse' : '') + '">Suivant<i data-lucide="arrow-right" class="w-5 h-5"></i></button>'
                  : '<button type="button" data-next onclick="dossierSubmit()" class="btn-primary !min-h-[48px] gap-1.5' + (stepComplete(d) ? ' cta-pulse' : '') + '"><i data-lucide="send" class="w-5 h-5"></i>Envoyer</button>') + '</div>';
  }

  function dossierStep1(d) {
    var st = STATUTS[d.membresCat];
    return '<div class="card space-y-2.5">' + qTitle('users', 'Combien de personnes dans votre activité ?', 'q-personnes') +
        choice('membresCat', 'SEUL', 'Je travaille seul(e)', d.membresCat, '', people(1, d.membresCat === 'SEUL')) +
        choice('membresCat', 'PETIT', 'Nous sommes 2 à 10', d.membresCat, 'Groupement, association', people(3, d.membresCat === 'PETIT')) +
        choice('membresCat', 'GRAND', 'Plus de 10 membres', d.membresCat, 'Organisation de producteurs', people(5, d.membresCat === 'GRAND')) + '</div>' +
      '<div class="card space-y-2.5">' + qTitle('sprout', 'Vos activités principales', 'q-activite') +
        '<p class="text-[12.5px] text-slate-600 -mt-1">Vous pouvez en choisir plusieurs.</p>' +
        '<div class="grid grid-cols-3 gap-2">' + ACTIVITES.map(function (a) {
          var on = activitesOf(d).indexOf(a[0]) >= 0;
          return '<div class="relative"><button type="button" aria-pressed="' + on + '" onclick="toggleActivite(\'' + a[0].replace(/'/g, "\\'") + '\')" class="relative w-full h-full flex flex-col items-center gap-1 p-1.5 rounded-2xl border-2 transition ' + (on ? 'border-xamle-green bg-xamle-greenPale' : 'border-slate-200 bg-white') + '">' +
            (on ? '<span class="absolute top-2.5 left-2.5 z-10 w-7 h-7 rounded-full bg-xamle-green text-white flex items-center justify-center ring-2 ring-white"><i data-lucide="check" class="w-4 h-4"></i></span>' : '') +
            actPhoto(a, on) +
            '<span class="text-[11.5px] font-bold text-center leading-tight">' + a[0] + '</span></button>' +
            '<span class="absolute -top-1.5 -right-1.5">' + miniSayBtn(actAudioId(a[0])) + '</span></div>';
        }).join('') + '</div></div>' +
      (st ? '<div class="p-3 rounded-xl bg-xamle-blueLight/70 border border-xamle-blue/25 flex gap-3 items-center"><span class="w-11 h-11 rounded-xl bg-white text-xamle-blue flex items-center justify-center shrink-0"><i data-lucide="' + (d.membresCat === 'SEUL' ? 'user-round' : 'users') + '" class="w-6 h-6"></i></span><span class="flex-1"><span class="block text-[11px] font-bold uppercase text-xamle-blue">Statut conseillé</span>' +
        '<span class="block text-[15px] font-extrabold">' + st.nom + '</span><span class="block text-[12px] text-slate-600 mt-0.5">Un conseiller le confirmera avec vous. Frais : [à définir par l\'équipe]</span></span></div>' : '');
  }

  function dossierStep2(d) {
    var st = STATUTS[d.membresCat] || STATUTS.SEUL;
    var many = d.membresCat !== 'SEUL';
    return '<div class="card space-y-2.5">' + qTitle(many ? 'users' : 'sprout', many ? 'Votre groupement' : 'Votre activité', many ? 'q-groupement' : 'q-activite-infos') +
        iconField('tag', many ? 'Nom du groupement' : 'Nom de l\'activité', '<input class="field-sm" value="' + esc(d.nom) + '" oninput="dossierSet(\'nom\', this.value)" placeholder="Ex. GIE des femmes de Notto">') +
        iconField('map', 'Commune / région', '<input class="field-sm" value="' + esc(d.commune) + '" oninput="dossierSet(\'commune\', this.value)">') +
        iconField('map-pin', 'Adresse du siège (quartier, village)', '<input class="field-sm" value="' + esc(d.adresse) + '" oninput="dossierSet(\'adresse\', this.value)">') + '</div>' +
      '<div class="card space-y-2.5">' + qTitle(many ? 'users' : 'user-round', many ? 'Les membres' + ' <span class="text-[12px] font-semibold text-slate-600">· ' + d.membres.length + ' (minimum ' + st.min + ')</span>' : 'Vous', many ? 'q-membres' : 'q-vous') +
        d.membres.map(function (m, i) {
          return '<div class="p-2.5 rounded-xl bg-xamle-bg border border-slate-200 space-y-2">' +
            '<div class="flex items-center justify-between"><span class="text-[12px] font-bold text-slate-600">' + (i === 0 ? (many ? 'Membre 1 (vous)' : 'Vos coordonnées') : 'Membre ' + (i + 1)) + '</span>' +
            (i > 0 ? '<button type="button" onclick="dossierRemoveMember(' + i + ')" aria-label="Retirer ce membre" class="p-1 text-slate-500"><i data-lucide="x" class="w-4 h-4"></i></button>' : '') + '</div>' +
            inlineIcon('user-round', '<input class="field-sm" aria-label="Nom complet" placeholder="Nom complet" value="' + esc(m.nom) + '" oninput="dossierMember(' + i + ', \'nom\', this.value)">') +
            inlineIcon('phone', '<input class="field-sm" type="tel" inputmode="tel" aria-label="Téléphone" placeholder="Téléphone" value="' + esc(m.tel) + '" oninput="dossierMember(' + i + ', \'tel\', this.value)">') + '</div>';
        }).join('') +
        (many ? '<button type="button" onclick="dossierAddMember()" class="btn-outline w-full flex items-center justify-center gap-2"><i data-lucide="user-plus" class="w-4 h-4"></i> Ajouter un membre</button>' : '') +
      '</div>';
  }

  function iconField(icon, label, input) {
    return '<label class="block"><span class="field-label flex items-center gap-1.5"><i data-lucide="' + icon + '" class="w-4 h-4 text-xamle-green"></i>' + label + '</span>' + input + '</label>';
  }
  function inlineIcon(icon, input) {
    return '<div class="flex items-center gap-2"><span class="w-9 h-9 rounded-lg bg-white border border-slate-200 text-xamle-green flex items-center justify-center shrink-0"><i data-lucide="' + icon + '" class="w-4 h-4"></i></span>' + input + '</div>';
  }

  function photoSlot(key, label, d) {
    var img = d.pieces[key];
    return '<div class="p-2.5 rounded-xl border ' + (img ? 'border-xamle-green bg-xamle-greenPale' : 'border-dashed border-slate-300 bg-xamle-bg') + ' flex items-center gap-3">' +
      (img ? '<img src="' + img + '" alt="" class="w-16 h-12 object-cover rounded-lg shrink-0">' : '<span class="w-16 h-12 rounded-lg bg-white flex items-center justify-center shrink-0"><i data-lucide="camera" class="w-5 h-5 text-slate-500"></i></span>') +
      '<span class="flex-1 min-w-0"><span class="block text-[13px] font-bold">' + esc(label) + '</span><span class="block text-[11.5px] ' + (img ? 'text-xamle-green font-semibold' : 'text-slate-500') + '">' + (img ? 'Photo ajoutée ✓' : 'Prenez une photo lisible') + '</span></span>' +
      '<label class="shrink-0 px-3 py-2 rounded-lg ' + (img ? 'bg-white text-xamle-green border border-xamle-green' : 'bg-xamle-green text-white') + (key === nextPieceKey(d) ? ' cta-pulse' : '') + ' text-[12.5px] font-bold cursor-pointer">' + (img ? 'Refaire' : 'Photo') +
        '<input type="file" accept="image/*" capture="environment" class="sr-only" onchange="dossierPhoto(this, \'' + key + '\')"></label></div>';
  }

  // CNI : recto et verso pour chaque membre (« cni-0 » des anciens dossiers compte comme recto)
  function cniPhoto(d, i, side) { return d.pieces['cni-' + i + '-' + side] || (side === 'recto' ? d.pieces['cni-' + i] : null); }
  function cniDone(d, i) { return !!(cniPhoto(d, i, 'recto') && cniPhoto(d, i, 'verso')); }
  // La prochaine photo à prendre (recto, verso de chaque membre, puis le certificat) clignote, comme le bouton vert
  function scrollToPulse() {
    setTimeout(function () { var el = document.querySelector('#main-content .cta-pulse'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 150);
  }
  function nextPieceKey(d) {
    if (d.parcours === 'EXISTANT') {
      if (!d.pieces['v-ninea']) return 'v-ninea';
      if (d.membresCat !== 'SEUL' && !d.pieces['v-registre']) return 'v-registre';
      if (!cniPhoto(d, 0, 'recto')) return 'cni-0-recto';
      if (!cniPhoto(d, 0, 'verso')) return 'cni-0-verso';
      return null;
    }
    for (var i = 0; i < d.membres.length; i++) {
      if (!cniPhoto(d, i, 'recto')) return 'cni-' + i + '-recto';
      if (!cniPhoto(d, i, 'verso')) return 'cni-' + i + '-verso';
    }
    return d.pieces.autre ? null : 'autre';
  }
  function cniSide(d, i, side) {
    var img = cniPhoto(d, i, side), key = 'cni-' + i + '-' + side, recto = side === 'recto';
    return '<label class="relative block rounded-xl border-2 overflow-hidden cursor-pointer ' + (img ? 'border-xamle-green' : 'border-dashed border-slate-300 bg-xamle-bg') + (key === nextPieceKey(d) ? ' cta-pulse' : '') + '">' +
      (img ? '<img src="' + img + '" alt="CNI ' + side + '" class="w-full h-24 object-cover">'
           : '<span class="h-24 flex flex-col items-center justify-center gap-1 text-slate-500"><i data-lucide="' + (recto ? 'id-card' : 'credit-card') + '" class="w-8 h-8"></i><span class="inline-flex items-center gap-1 text-[11.5px] font-bold"><i data-lucide="camera" class="w-3.5 h-3.5"></i>Photo</span></span>') +
      '<span class="absolute left-1.5 top-1.5 px-2 py-0.5 rounded-md text-[11px] font-extrabold ' + (img ? 'bg-xamle-green text-white' : 'bg-white text-slate-700 border border-slate-200') + '">' + (img ? '✓ ' : '') + (recto ? 'Recto' : 'Verso') + '</span>' +
      '<input type="file" accept="image/*" capture="environment" class="sr-only" data-cni="' + key + '" onchange="dossierPhoto(this, \'' + key + '\')"></label>';
  }
  function cniBlock(d, m, i) {
    return '<div class="p-2.5 rounded-xl ' + (cniDone(d, i) ? 'bg-xamle-greenPale' : 'bg-white border border-slate-200') + ' space-y-2">' +
      '<p class="flex items-center gap-1.5 text-[13px] font-bold"><i data-lucide="user-round" class="w-4 h-4 text-xamle-green"></i>' + esc(m.nom || ('Membre ' + (i + 1))) +
        (cniDone(d, i) ? '<span class="ml-auto text-[11.5px] text-xamle-green">2 sur 2 ✓</span>' : '') + '</p>' +
      '<div class="grid grid-cols-2 gap-2">' + cniSide(d, i, 'recto') + cniSide(d, i, 'verso') + '</div></div>';
  }

  function dossierStep3(d) {
    return '' +
      '<div class="card space-y-2.5">' + qTitle('id-card', 'Pièce d\'identité (CNI)', 'q-cni') +
        d.membres.map(function (m, i) { return cniBlock(d, m, i); }).join('') + '</div>' +
      '<div class="card space-y-2.5">' + qTitle('house', 'Certificat de résidence <span class="pill bg-red-50 text-red-700 align-middle">Obligatoire</span>', 'q-autre') +
        photoSlot('autre', 'Certificat de résidence', d) +
        '<p class="flex items-center gap-1.5 text-[12px] text-slate-600"><i data-lucide="info" class="w-4 h-4 shrink-0"></i>À demander à la mairie ou au chef de village.</p></div>';
  }

  function dossierStep4(d) {
    var st = STATUTS[d.membresCat] || STATUTS.SEUL;
    var nbPhotos = d.membres.filter(function (_, i) { return cniDone(d, i); }).length;
    var act = ACTIVITES.filter(function (a) { return a[0] === firstActivite(d); })[0];
    var parts = [];
    parts[1] = '<div class="card space-y-2.5 text-[13px]">' + qTitle('clipboard-check', 'Récapitulatif', 'q-recap') +
        '<div class="grid grid-cols-2 gap-2">' +
          recapTile(d.membresCat === 'SEUL' ? 'user-round' : 'users', 'Statut', st.nom.split(' (')[0]) + recapTile('tag', 'Nom', d.nom || '—') +
          recapTile(act ? act[1] : 'sprout', 'Activité', d.activite) + recapTile('map-pin', 'Lieu', d.commune) +
          recapTile('users', 'Membres', String(d.membres.length)) + recapTile('id-card', 'CNI recto/verso', nbPhotos + ' sur ' + d.membres.length, nbPhotos < d.membres.length) +
        '</div></div>';
    parts[2] = '<div class="card space-y-2.5">' + qTitle('wallet', 'Paiement des frais', 'q-paiement') +
        '<p class="text-[12.5px] text-slate-600">Rien à payer maintenant : après vérification de votre dossier, le conseiller vous envoie la demande de paiement.</p>' +
        '<div class="grid grid-cols-2 gap-2">' +
          ['WAVE', 'ORANGE_MONEY'].map(function (pid) {
            var on = d.paiement === pid;
            var wave = pid === 'WAVE';
            return '<button type="button" aria-pressed="' + on + '" onclick="dossierSet(\'paiement\',\'' + pid + '\', true)" class="flex flex-col items-center gap-1.5 p-2.5 rounded-2xl border-2 text-[13px] font-bold ' + (on ? 'border-xamle-green bg-xamle-greenPale' : 'border-slate-200 bg-white') + (!d.paiement ? ' cta-pulse' : '') + '">' +
              '<span class="w-12 h-12 rounded-full flex items-center justify-center text-white ' + (wave ? 'bg-[#1DC8F2]' : 'bg-[#FF7900]') + '"><i data-lucide="' + (wave ? 'waves' : 'smartphone') + '" class="w-6 h-6"></i></span>' + (wave ? 'Wave' : 'Orange Money') + '</button>';
          }).join('') + '</div>' +
        iconField('phone', 'Numéro pour le paiement', '<input class="field-sm' + (d.paiement && !String(d.telPaiement || '').trim() ? ' cta-pulse' : '') + '" data-pay type="tel" inputmode="tel" value="' + esc(d.telPaiement) + '" oninput="dossierSet(\'telPaiement\', this.value)">') + '</div>';
    parts[3] = '<div class="card space-y-2.5">' + qTitle('signature', 'Votre accord', 'q-accord') +
        consentBox('autorisation', d.autorisation, 'file-signature', '<b>Mandat.</b> Je donne mandat à XAMLE AGRI pour accomplir en mon nom' + (d.membresCat !== 'SEUL' ? ' et au nom des membres qui m\'ont désigné(e)' : '') + ' les démarches de formalisation (statuts, RCCM, NINEA) auprès des administrations compétentes. Je certifie que les informations et documents fournis sont exacts' + (d.membresCat !== 'SEUL' ? ' et que chaque membre a donné son accord' : '') + '.') +
        consentBox('consentDonnees', d.consentDonnees, 'shield-check', '<b>Données personnelles.</b> J\'accepte que XAMLE AGRI traite mes données (identité, téléphone, adresse, photos des pièces) uniquement pour ces démarches et les transmette aux seules administrations concernées, conformément à la loi n° 2008-12 du 25 janvier 2008 sur la protection des données à caractère personnel.') +
        dataRightsDetails() + '</div>';
    // Version simple : une partie par écran (vérifier → payer → accord), avec trois points sous « Envoi »
    if (!splitEnvoi()) return parts[1] + parts[2] + parts[3];
    var sub = sub4(d);
    return '<div class="flex items-center justify-center gap-2 -mt-1" aria-label="Partie ' + sub + ' sur 3">' + [1, 2, 3].map(function (n) {
        return '<span class="h-2.5 rounded-full transition-all ' + (n === sub ? 'w-7 bg-xamle-green' : n < sub ? 'w-2.5 bg-xamle-green' : 'w-2.5 bg-slate-300') + '"></span>';
      }).join('') + '</div>' + parts[sub];
  }
  function splitEnvoi() { return isSimple(); }
  function sub4(d) { return Math.min(3, Math.max(1, d.sub4 || 1)); }
  // Case d'accord (grande, avec icône)
  var CONSENT_AUDIO = { autorisation: 'acc-mandat', consentDonnees: 'acc-donnees' };
  function consentBox(field, on, icon, html, setter) {
    var aid = CONSENT_AUDIO[field], d = appState.dossier;
    // La prochaine case à cocher clignote (le mandat d'abord, puis les données)
    var next = aid && d && !on && (field === 'autorisation' || d.autorisation);
    return '<div class="flex gap-2 items-start p-2.5 rounded-xl ' + (on ? 'bg-xamle-greenPale' : 'bg-xamle-bg') + (next ? ' cta-pulse' : '') + '"><label class="flex-1 flex gap-3 items-start cursor-pointer">' +
      '<input type="checkbox" class="mt-0.5 w-7 h-7 accent-[#2F6F6E] shrink-0" ' + (on ? 'checked' : '') + ' onchange="' + (setter || 'dossierSet') + '(\'' + field + '\', this.checked, true)">' +
      '<span class="flex gap-2 items-start text-[12.5px] leading-snug"><i data-lucide="' + icon + '" class="w-5 h-5 text-xamle-green shrink-0 mt-0.5"></i><span>' + html + '</span></span></label>' +
      (aid ? miniSayBtn(aid) : '') + '</div>';
  }
  // Information obligatoire sur le traitement des données (loi n° 2008-12)
  function dataRightsDetails() {
    return '<details class="rounded-xl border border-slate-200 bg-white p-2.5 text-[12px] text-slate-700">' +
      '<summary class="font-bold cursor-pointer flex items-center gap-1.5"><i data-lucide="info" class="w-4 h-4"></i>Vos droits sur vos données</summary>' +
      '<ul class="mt-2 space-y-1 list-disc pl-4">' +
        '<li><b>Responsable du traitement :</b> XAMLE AGRI [raison sociale et adresse à compléter].</li>' +
        '<li><b>Finalité :</b> formalisation de votre activité, et rien d\'autre.</li>' +
        '<li><b>Destinataires :</b> les administrations compétentes (greffe du tribunal, APIX, services fiscaux) et votre conseiller XAMLE AGRI.</li>' +
        '<li><b>Durée de conservation :</b> [à définir par l\'équipe], puis suppression.</li>' +
        '<li><b>Vos droits :</b> accès, rectification, opposition et suppression, en contactant votre conseiller XAMLE AGRI.</li>' +
        '<li><b>Réclamation :</b> vous pouvez saisir la Commission de protection des données personnelles (CDP).</li>' +
        '<li>Traitement déclaré auprès de la CDP : [numéro de récépissé à obtenir].</li>' +
      '</ul></details>';
  }

  function recapTile(icon, label, value, warn) {
    return '<div class="flex items-center gap-2 p-2 rounded-xl ' + (warn ? 'bg-amber-50 border border-amber-200' : 'bg-xamle-bg') + '"><span class="w-9 h-9 rounded-lg bg-white flex items-center justify-center shrink-0 ' + (warn ? 'text-amber-700' : 'text-xamle-green') + '"><i data-lucide="' + icon + '" class="w-5 h-5"></i></span>' +
      '<span class="min-w-0"><span class="block text-[10.5px] text-slate-500">' + label + '</span><span class="block text-[12.5px] font-bold leading-tight break-words">' + esc(value) + '</span></span></div>';
  }

  function dossierSuivi(d) {
    var date = new Date(d.envoyeLe).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    var st = STATUTS[d.membresCat] || STATUTS.SEUL;
    var finished = d.suivi >= SUIVI.length;
    var sid = finished ? 'suivi-fin' : 'suivi-' + Math.max(1, d.suivi);
    return '<div class="p-3 rounded-xl ' + (finished ? 'bg-xamle-green text-white' : 'bg-xamle-greenPale text-xamle-green') + ' text-[13px] font-semibold flex gap-2 items-center"><i data-lucide="badge-check" class="w-5 h-5 shrink-0"></i><span class="flex-1">' +
        (finished ? 'Formalisation terminée ! Vos documents sont disponibles.' : 'Dossier envoyé le ' + date + ' — ' + esc(st.nom)) + '</span>' + sayBtn(sid) + '</div>' +
      (d.remote
        ? '<div class="flex items-center gap-2 text-[12.5px] text-slate-600 px-1"><i data-lucide="hash" class="w-4 h-4 text-xamle-green"></i><span>Dossier n° <b class="text-xamle-text">' + esc(d.remote.numero) + '</b> · reçu par XAMLE AGRI</span></div>'
        : '<div class="flex items-center gap-2 text-[12.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2"><i data-lucide="wifi-off" class="w-4 h-4 shrink-0"></i><span>Dossier gardé dans le téléphone : il partira tout seul dès que le réseau revient.</span></div>') +
      (d.noteConseiller ? '<div class="card !p-3 flex gap-2 items-start"><i data-lucide="message-square-text" class="w-5 h-5 text-xamle-blue shrink-0"></i><span class="text-[13px]"><b>Message du conseiller :</b> ' + esc(d.noteConseiller) + '</span></div>' : '') +
      '<ol class="card !py-1">' + SUIVI.map(function (s, i) {
        var state = i < d.suivi ? 'done' : i === d.suivi ? 'current' : 'todo';
        var bullet = state === 'done' ? '<span class="step-dot bg-xamle-green text-white"><i data-lucide="check" class="w-4 h-4"></i></span>'
          : '<span class="step-dot ' + (state === 'current' ? 'border-2 border-xamle-green text-xamle-green' : 'border border-slate-300 text-slate-400') + '"><i data-lucide="' + SUIVI_ICONS[i] + '" class="w-4 h-4"></i></span>';
        return '<li class="flex gap-3 items-center py-2.5' + (i ? ' border-t border-slate-100' : '') + '">' + bullet +
          '<span class="text-[14px] ' + (state === 'current' ? 'font-bold' : 'font-semibold') + '">' + s + (state === 'current' ? ' <span class="pill bg-amber-100 text-amber-900 ml-1">En cours</span>' : '') + '</span></li>';
      }).join('') + '</ol>' +
      (finished ? numbersCard(d) : '') +
      '<div class="card space-y-2"><h2 class="text-[15px] font-bold">Mes documents</h2>' +
        (finished
          ? docList(d).map(function (doc) {
              return '<button type="button" onclick="openSpecimen(\'' + doc.id + '\')" class="track-row w-full text-left">' +
                '<span class="track-icon bg-xamle-greenPale text-xamle-green"><i data-lucide="' + (doc.icon || 'file-text') + '" class="w-4 h-4"></i></span>' +
                '<span class="flex-1 min-w-0"><span class="block text-[13px] font-bold">' + doc.title + '</span><span class="block text-[11.5px] text-slate-500">' + doc.sub + '</span></span>' +
                '<span class="text-[11.5px] font-bold text-xamle-green shrink-0">Ouvrir →</span></button>';
            }).join('')
          : '<p class="text-[13px] text-slate-600">Vos documents officiels (NINEA, RCCM, statuts) apparaîtront ici dès qu\'ils seront prêts.</p>') +
      '</div>' +
      '<button type="button" onclick="callAdvisor()" class="btn-outline w-full gap-2"><i data-lucide="headset" class="w-5 h-5"></i>Contacter mon conseiller</button>' +
      '<div class="rounded-xl border border-dashed border-slate-300 p-3 space-y-2">' +
        '<p class="text-[11.5px] font-bold uppercase text-slate-500">Démonstration</p>' +
        (finished
          ? '<button type="button" onclick="dossierRestart()" class="w-full py-2.5 rounded-xl bg-slate-100 text-slate-700 text-[13px] font-bold">Recommencer un dossier (démo)</button>'
          : d.remote ? '' : '<button type="button" onclick="dossierAdvance()" class="w-full py-2.5 rounded-xl bg-slate-100 text-slate-700 text-[13px] font-bold">Étape suivante (démo)</button>') +
        '<p class="text-[11.5px] text-slate-500">' + (d.remote && !finished ? 'Votre conseiller fait avancer le dossier depuis l\'espace conseiller : cet écran se met à jour tout seul.' : 'Dans la vraie application, c\'est le conseiller XAMLE AGRI qui fait avancer le dossier.') + '</p></div>';
  }

  // Nom de la structure : celui du dossier envoyé fait foi, sinon celui du profil
  function structName() {
    var d = appState.dossier;
    if (d && d.envoyeLe && d.nom) return d.nom;
    return appState.orgName && appState.orgName !== 'Votre structure' ? appState.orgName : (P.org || P.type);
  }
  // Statut du dossier déduit du profil (GIE, coopérative, producteur seul)
  function catFromType(t) { t = String(t || '').toUpperCase().replace('É', 'E'); return t === 'GIE' ? 'PETIT' : t === 'COOPERATIVE' ? 'GRAND' : t === 'PRODUCTEUR' ? 'SEUL' : ''; }
  // Nom vu par les acheteurs sur le Marché : nom affiché s'il existe, sinon le nom de la structure
  function sellerName() { return (P.marketName || '').trim() || structName() || P.name; }
  function isFormalized() { var d = appState.dossier; return !!(d && d.envoyeLe && d.suivi >= SUIVI.length); }
  // Numéros NINEA et RCCM (spécimens de démonstration, fixés une fois pour le dossier)
  function dossierNumbers(d) {
    if (d.parcours === 'EXISTANT') return { ninea: (d.ninea || '').trim() || '—', rccm: (d.rccm || '').trim() || 'Non renseigné' };
    if (!d.numeros) {
      var seed = String(d.envoyeLe || '') + (d.nom || '');
      var h = 0; for (var i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 1000000007;
      var c = (d.commune || '').toLowerCase();
      var reg = c.indexOf('dakar') !== -1 ? 'DKR' : c.indexOf('thi') !== -1 ? 'THS' : c.indexOf('saint') !== -1 ? 'STL' : c.indexOf('kaolack') !== -1 ? 'KLK' : c.indexOf('ziguinchor') !== -1 ? 'ZIG' : (c.replace(/[^a-z]/g, '').slice(0, 3).toUpperCase() || 'DKR');
      var forme = d.membresCat === 'SEUL' ? 'A' : d.membresCat === 'GRAND' ? 'B' : 'C';
      d.numeros = {
        ninea: ('00' + String(1000000 + h % 9000000)).slice(-9) + ' 2V2',
        rccm: 'SN-' + reg + '-' + new Date(d.envoyeLe || Date.now()).getFullYear() + '-' + forme + '-' + ('0000' + (h % 99999)).slice(-5)
      };
      saveState();
    }
    return d.numeros;
  }
  function copyText(t) {
    try { navigator.clipboard.writeText(t).then(function () { showToast('Numéro copié.'); }, function () { showToast(t); }); } catch (e) { showToast(t); }
  }
  function numbersCard(d) {
    var n = dossierNumbers(d);
    var row = function (icon, label, value) {
      return '<div class="flex items-center gap-3 p-3 rounded-2xl bg-white border-2 border-xamle-green/30">' +
        '<span class="w-12 h-12 rounded-xl bg-xamle-greenPale text-xamle-green flex items-center justify-center shrink-0"><i data-lucide="' + icon + '" class="w-6 h-6"></i></span>' +
        '<span class="flex-1 min-w-0"><span class="block text-[11.5px] font-bold uppercase tracking-wide text-slate-500">' + label + '</span>' +
        '<span class="block ' + (value.length > 14 ? 'text-[15px] tracking-normal' : 'text-[20px] tracking-wide whitespace-nowrap') + ' font-extrabold tabular-nums text-xamle-text"' + (value.length > 14 ? ' style="word-break:break-all"' : '') + '>' + value + '</span></span>' +
        '<button type="button" onclick="copyText(\'' + value + '\')" aria-label="Copier le numéro ' + label + '" class="w-10 h-10 rounded-full bg-xamle-bg text-xamle-green flex items-center justify-center shrink-0"><i data-lucide="copy" class="w-5 h-5"></i></button></div>';
    };
    return '<div class="card space-y-2.5"><h2 class="flex items-center gap-2 text-[15px] font-bold"><i data-lucide="hash" class="w-5 h-5 text-xamle-green"></i>Mes numéros</h2>' +
      row('hash', 'NINEA', n.ninea) + row('landmark', 'RCCM', n.rccm) +
      (d.parcours === 'EXISTANT' ? '<p class="text-[11.5px] text-slate-500">Numéros donnés par vous et vérifiés par votre conseiller.</p></div>'
        : '<p class="text-[11.5px] font-semibold text-red-700">Numéros de démonstration (spécimen) — sans valeur officielle.</p></div>');
  }

  /* Documents « spécimen » générés à partir des informations du dossier */
  function docList(d) {
    var isGie = d.membresCat === 'PETIT', isCoop = d.membresCat === 'GRAND';
    var docs = [];
    if (isGie || isCoop) {
      docs.push({ id: 'statuts', icon: 'scroll-text', title: isCoop ? 'Statuts de la coopérative' : 'Statuts du GIE', sub: 'Signés par les ' + d.membres.length + ' membres' });
      docs.push({ id: 'pv', icon: 'file-pen', title: 'Procès-verbal de l\'assemblée constitutive', sub: 'Création et désignation de l\'administrateur' });
      docs.push({ id: 'membres', icon: 'users', title: 'Liste des membres', sub: d.membres.length + ' membres' });
    }
    docs.push({ id: 'rccm', icon: 'landmark', title: 'Immatriculation au RCCM', sub: 'Registre du commerce et du crédit mobilier' });
    docs.push({ id: 'ninea', icon: 'hash', title: 'Attestation NINEA', sub: 'Numéro d\'identification national' });
    return docs;
  }

  function openSpecimen(id) {
    var d = dossier(), st = STATUTS[d.membresCat] || STATUTS.SEUL;
    var name = esc(d.nom || d.membres[0].nom || 'Votre activité');
    var lieu = esc([d.adresse, d.commune].filter(Boolean).join(', ') || '—');
    var date = new Date(d.envoyeLe || Date.now()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    var members = '<ol class="list-decimal pl-5 space-y-0.5">' + d.membres.map(function (m) { return '<li>' + esc(m.nom) + ' — ' + esc(m.tel) + '</li>'; }).join('') + '</ol>';
    var art = function (n, t, c) { return '<p class="font-bold mt-2">Article ' + n + ' — ' + t + '</p><p>' + c + '</p>'; };
    var body = {
      statuts: '<h3 class="text-center font-extrabold text-[15px]">STATUTS DU ' + (d.membresCat === 'GRAND' ? 'LA COOPÉRATIVE' : 'GIE') + '<br>« ' + name + ' »</h3>' +
        art(1, 'Forme', 'Il est constitué entre les soussignés un ' + esc(st.nom) + '.') +
        art(2, 'Dénomination', name + '.') +
        art(3, 'Objet', 'Production, transformation et commercialisation dans ' + (activitesOf(d).length > 1 ? 'les filières ' : 'la filière ') + esc(d.activite) + '.') +
        art(4, 'Siège', lieu + '.') +
        art(5, 'Membres', members) +
        art(6, 'Durée, apports, administration', '[Clauses à compléter selon le modèle validé par un juriste]') +
        '<p class="mt-3">Fait à ' + esc(d.commune || '—') + ', le ' + date + '. Signatures des membres.</p>',
      pv: '<h3 class="text-center font-extrabold text-[15px]">PROCÈS-VERBAL DE L\'ASSEMBLÉE CONSTITUTIVE<br>« ' + name + ' »</h3>' +
        '<p class="mt-2">Le ' + date + ', à ' + lieu + ', les membres listés ci-dessous se sont réunis en assemblée constitutive.</p>' + members +
        '<p class="mt-2"><b>Résolution 1 :</b> l\'assemblée adopte les statuts du ' + esc(st.nom) + ' « ' + name + ' ».</p>' +
        '<p><b>Résolution 2 :</b> ' + esc(d.membres[0].nom) + ' est désigné(e) administrateur.</p>' +
        '<p class="mt-2">[Texte à compléter selon le modèle validé par un juriste]</p>',
      membres: '<h3 class="text-center font-extrabold text-[15px]">LISTE DES MEMBRES<br>« ' + name + ' »</h3>' + '<div class="mt-2">' + members + '</div>' +
        '<p class="mt-2">Siège : ' + lieu + '</p>',
      rccm: '<h3 class="text-center font-extrabold text-[15px]">EXTRAIT D\'IMMATRICULATION AU RCCM</h3>' +
        '<p class="mt-2"><b>Dénomination :</b> ' + name + '</p><p><b>Forme :</b> ' + esc(st.nom) + '</p><p><b>Siège :</b> ' + lieu + '</p>' +
        '<p><b>N° RCCM :</b> ' + dossierNumbers(d).rccm + '</p><p><b>Date :</b> ' + date + '</p>',
      ninea: '<h3 class="text-center font-extrabold text-[15px]">ATTESTATION D\'IMMATRICULATION NINEA</h3>' +
        '<p class="mt-2"><b>Dénomination :</b> ' + name + '</p><p><b>Forme :</b> ' + esc(st.nom) + '</p><p><b>Activité :</b> ' + esc(d.activite) + '</p>' +
        '<p><b>NINEA :</b> ' + dossierNumbers(d).ninea + '</p><p><b>Date :</b> ' + date + '</p>'
    }[id];
    var title = (docList(d).filter(function (x) { return x.id === id; })[0] || {}).title || 'Document';
    openModal(
      '<div class="space-y-3">' +
        '<div class="flex items-center justify-between"><h2 class="text-base font-extrabold">' + title + '</h2>' + closeBtn() + '</div>' +
        '<div class="relative p-4 rounded-xl bg-white border-2 border-slate-200 text-[12.5px] leading-relaxed overflow-hidden">' +
          '<div aria-hidden="true" class="pointer-events-none absolute inset-0 flex items-center justify-center"><span class="text-[44px] font-black text-red-600/15 -rotate-[25deg] select-none">SPÉCIMEN</span></div>' +
          '<div class="relative">' + body + '</div></div>' +
        '<p class="text-[11.5px] font-semibold text-red-700">Spécimen de démonstration — sans valeur officielle.</p>' +
        '<button type="button" onclick="closeModal(); showToast(\'Téléchargement prévu dans la version réelle.\')" class="btn-primary w-full !min-h-[48px] flex items-center justify-center gap-2"><i data-lucide="download" class="w-4 h-4"></i> Télécharger (PDF)</button>' +
      '</div>'
    );
  }

  function dossierAdvance() {
    var d = dossier();
    d.suivi = Math.min(SUIVI.length, d.suivi + 1);
    renderDossier(); afterRender(); saveNow();
    showToast(d.suivi >= SUIVI.length ? 'Félicitations, vos documents sont disponibles !' : 'Étape validée : ' + SUIVI[d.suivi - 1].toLowerCase() + '.');
    speakSuivi();
  }
  function dossierRestart() {
    appState.dossier = null;
    renderDossier(); afterRender(); saveNow();
  }

  // ---------- Exemple de démonstration (rempli avec le profil connecté) ----------
  function demoProfileBlock() {
    return '<div class="rounded-xl border border-dashed border-slate-300 p-3 space-y-2">' +
      '<p class="text-[11.5px] font-bold uppercase text-slate-500">Démonstration</p>' +
      '<button type="button" onclick="fillDemoProfile()" class="w-full py-2.5 rounded-xl bg-slate-100 text-slate-700 text-[13px] font-bold flex items-center justify-center gap-2"><i data-lucide="wand-sparkles" class="w-4 h-4"></i>Remplir un exemple avec mon profil (démo)</button>' +
      '<p class="text-[11.5px] text-slate-500">Remplit le dossier avec une productrice fictive et des pièces « spécimen ». Les deux cases d\'accord restent à cocher.</p></div>';
  }
  // Pièces fictives dessinées dans le téléphone, marquées SPÉCIMEN
  function specimenImage(kind) {
    var portrait = kind === 'certificat', W = portrait ? 460 : 640, H = portrait ? 640 : 404;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d');
    var bg = g.createLinearGradient(0, 0, W, H);
    if (portrait) { bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#f4f4f0'); }
    else { bg.addColorStop(0, '#e7f1ea'); bg.addColorStop(0.5, '#fbf6e4'); bg.addColorStop(1, '#f6e7e2'); }
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#9aa7a0'; g.lineWidth = 3; g.strokeRect(6, 6, W - 12, H - 12);
    g.fillStyle = '#2B2B26'; g.textBaseline = 'top';
    function t(txt, x, y, size, bold, color) { g.font = (bold ? '700 ' : '400 ') + size + 'px Inter, Arial, sans-serif'; g.fillStyle = color || '#2B2B26'; g.fillText(txt, x, y); }
    function line(y, label, val) { t(label, 230, y, 13, false, '#64748B'); t(val, 230, y + 16, 19, true); }
    var parts = String(P.name || 'Awa Ndiaye').trim().split(/\s+/), pre = (parts[0] || '').toUpperCase(), nomF = (parts.slice(1).join(' ') || parts[0] || '').toUpperCase(), ville = String(P.region || 'Thiès').toUpperCase();
    if (kind === 'recto') {
      t('DOCUMENT FICTIF', 24, 22, 15, true, '#2F6F6E'); t('Pièce d\'identité — démonstration XAMLE AGRI', 24, 42, 14, false, '#475569');
      g.fillStyle = '#d7dfdb'; g.fillRect(28, 90, 175, 220);
      g.fillStyle = '#9fb0a8'; g.beginPath(); g.arc(115, 165, 42, 0, 7); g.fill(); g.beginPath(); g.ellipse(115, 290, 75, 60, 0, Math.PI, 0); g.fill();
      line(92, 'Prénom', pre); line(142, 'Nom', nomF); line(192, 'Né(e) le', '01/01/1990'); line(242, 'Lieu', ville);
    } else if (kind === 'verso') {
      t('DOCUMENT FICTIF — VERSO', 24, 22, 15, true, '#2F6F6E');
      line(80, 'Adresse', 'MÉDINA FALL, ' + ville); line(130, 'Délivrée le', '01/01/2024'); line(180, 'Expire le', '01/01/2034');
      g.fillStyle = '#ffffff'; g.fillRect(20, 300, W - 40, 80);
      g.font = '700 20px monospace'; g.fillStyle = '#475569';
      g.fillText('SPECIMEN<<<<<<<<<<<<<<<<<<<<<<<', 34, 312); g.fillText((nomF.replace(/\s+/g, '<') + '<<' + pre + '<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<').slice(0, 31), 34, 344);
    } else {
      t('DOCUMENT FICTIF', 28, 26, 14, true, '#2F6F6E');
      g.textAlign = 'center'; t('CERTIFICAT DE RÉSIDENCE', W / 2, 80, 24, true); t('Commune de ' + (P.region || 'Thiès'), W / 2, 116, 16, false, '#475569'); g.textAlign = 'left';
      ['Le chef de quartier certifie que', (P.name ? P.name.split(' ')[0] + ' ' + nomF : 'Madame Awa NDIAYE'), 'réside au quartier Médina Fall,', 'commune de ' + (P.region || 'Thiès') + '.', '', 'Fait pour servir et valoir ce que de droit.']
        .forEach(function (l, i) { t(l, 40, 190 + i * 32, i === 1 ? 20 : 17, i === 1); });
      t('Signature et cachet', 260, 520, 14, false, '#64748B');
      g.strokeStyle = '#2A7DA8'; g.lineWidth = 3; g.beginPath(); g.arc(330, 580, 34, 0, 7); g.stroke();
    }
    g.save(); g.translate(W / 2, H / 2); g.rotate(-0.42);
    g.font = '900 ' + (portrait ? 74 : 86) + 'px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(220, 38, 38, 0.30)'; g.fillText('SPÉCIMEN', 0, 0); g.restore();
    return c.toDataURL('image/jpeg', 0.7);
  }
  function fillDemoProfile() {
    var d = dossier();
    // Exemple rempli avec les informations du profil, pour rester cohérent partout
    d.membresCat = catFromType(P.type) || 'SEUL';
    var fil = (P.filieres || [])[0] || ACTIVITES[0][0];
    d.activite = fil; d.activites = [fil];
    d.nom = (appState.orgName && appState.orgName !== 'Votre structure' ? appState.orgName : P.org) || (d.membresCat === 'SEUL' ? 'Ferme ' + (P.name || 'XAMLE') : 'GIE Sunu Koome');
    d.commune = P.region || 'Thiès'; d.adresse = 'Quartier Médina Fall';
    d.membres = [{ nom: P.name || 'Awa Ndiaye', tel: P.phone || '77 000 12 34' }];
    if (d.membresCat !== 'SEUL') d.membres.push({ nom: 'Fatou Sarr', tel: '78 000 45 67' });
    d.telPaiement = P.phone || '77 000 12 34'; d.paiement = 'WAVE';
    d.pieces = { 'cni-0-recto': specimenImage('recto'), 'cni-0-verso': specimenImage('verso'), autre: specimenImage('certificat') };
    d.autorisation = false; d.consentDonnees = false;
    renderDossier(); afterRender(); saveNow();
    showToast('Exemple rempli avec votre profil : touchez « Suivant » pour parcourir le dossier.');
  }

  // ---------- Envoi réel à l'espace conseiller (Supabase) ----------
  function remoteOk() { return !!(window.XamleRemote && window.XamleRemote.submitDossier); }
  function dossierPayload(d) {
    return {
      forme: (STATUTS[d.membresCat] || STATUTS.SEUL).nom, nom_activite: d.nom, activite: d.activite,
      commune: d.commune, adresse: d.adresse, membres: d.membres, pieces: d.pieces,
      paiement: d.paiement, tel_paiement: d.telPaiement, langue: appState.audioLang === 'WO' ? 'Wolof' : 'Français',
      consentement: { mandat: !!d.autorisation, donnees: !!d.consentDonnees, loi: '2008-12', accepte_le: d.envoyeLe },
      type: d.parcours === 'EXISTANT' ? 'VERIFICATION' : 'FORMALISATION',
      ninea: d.parcours === 'EXISTANT' ? (d.ninea || '').trim() : null,
      rccm: d.parcours === 'EXISTANT' ? (d.rccm || '').trim() : null
    };
  }
  function refreshView() {
    var typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (!$('modal-backdrop').classList.contains('hidden') || typing) return;
    if (appState.openDossier) { renderDossier(); afterRender(); }
    else if (appState.simpleView === 'dossier') { renderSimpleHome(); afterRender(); }
    else if (appState.currentTab === 'accueil' && !appState.simpleView && !appState.simpleSell) switchTab('accueil');
  }
  var syncing = false;
  function syncDossier() {
    var d = appState.dossier;
    if (!d || !d.envoyeLe || d.remote || syncing || !remoteOk()) return;
    syncing = true;
    window.XamleRemote.submitDossier(dossierPayload(d)).then(function (r) {
      syncing = false;
      if (appState.dossier !== d) return;
      d.remote = { id: r.id, numero: r.numero, jeton: r.jeton }; d.remoteErr = false;
      saveNow(); refreshView();
      showToast(d.parcours === 'EXISTANT' ? 'Papiers reçus par XAMLE AGRI (n° ' + r.numero + ').' : 'Dossier n° ' + r.numero + ' reçu par XAMLE AGRI.');
      if (d.parcours === 'EXISTANT') notify('dossier', 'Papiers reçus', 'Vos papiers (demande n° ' + r.numero + ') sont arrivés chez XAMLE AGRI. Un conseiller va les vérifier.', 'dossier', 'dossier');
      else notify('dossier', 'Dossier reçu', 'Votre dossier n° ' + r.numero + ' est arrivé chez XAMLE AGRI. Un conseiller va le vérifier.', 'dossier', 'dossier');
    }).catch(function (e) {
      syncing = false; d.remoteErr = true; saveNow();
      console.warn('[XAMLE] Envoi du dossier différé :', e.message);
    });
  }
  function pollDossier() {
    var d = appState.dossier;
    if (!d || !d.remote || d.suivi >= SUIVI.length || !remoteOk() || document.hidden) return;
    window.XamleRemote.dossierStatus(d.remote.id, d.remote.jeton).then(function (r) {
      if (!r || appState.dossier !== d) return;
      var changed = r.statut !== d.suivi || (r.note || '') !== (d.noteConseiller || '');
      if (!changed) return;
      var advanced = r.statut > d.suivi, newNote = (r.note || '') && (r.note || '') !== (d.noteConseiller || '');
      d.suivi = r.statut; d.noteConseiller = r.note || '';
      if (advanced && d.parcours === 'EXISTANT') {
        notify('dossier', d.suivi >= 5 ? 'Papiers vérifiés' : 'Vérification en cours',
          d.suivi >= 5 ? 'Félicitations : vous êtes reconnu formalisé. Vous pouvez vendre au Marché et demander des aides.' : 'Un conseiller vérifie vos papiers.', 'dossier', 'dossier');
        if (newNote) notify('message', 'Message de votre conseiller', r.note, 'dossier', 'dossier');
        saveNow(); refreshView();
        showToast(d.suivi >= 5 ? 'Papiers vérifiés : vous êtes reconnu formalisé !' : 'Votre conseiller vérifie vos papiers.');
        if (d.suivi >= 5 && vocalMode()) { d.suiviEntendu = d.suivi; speak('v-fin'); }
        return;
      }
      if (advanced) notify('dossier', d.suivi >= SUIVI.length ? 'Vos documents sont prêts' : 'Votre dossier avance',
        d.suivi >= SUIVI.length ? 'Félicitations : vos documents officiels sont disponibles dans Mes documents.' : 'Étape validée par votre conseiller : ' + lcFirst(SUIVI[d.suivi - 1]) + '.', 'dossier', 'dossier');
      if (newNote) notify('message', 'Message de votre conseiller', r.note, 'dossier', 'dossier');
      saveNow(); refreshView();
      if (advanced && (appState.openDossier || appState.simpleView === 'dossier')) speakSuivi();
      if (advanced) {
        showToast(d.suivi >= SUIVI.length ? 'Félicitations, vos documents sont disponibles !' : 'Votre conseiller a validé : ' + lcFirst(SUIVI[d.suivi - 1]) + '.');
        try { navigator.vibrate && navigator.vibrate(200); } catch (e) {}
      }
    }).catch(function () {});
  }
  setInterval(function () { syncDossier(); pollDossier(); }, 6000);
  window.addEventListener('online', syncDossier);

  function dossierSet(field, value, rerender) {
    var d = dossier();
    var changed = d[field] !== value;
    d[field] = value;
    // Mode vocal : la réponse choisie est lue, puis la question suivante
    if (d.parcours === 'EXISTANT') {
      if (rerender && changed && vocalMode() && field === 'membresCat') setTimeout(function () { speakSeq(['st-' + value, 'v-nom']); }, 0);
      if (rerender) { renderDossier(); afterRender(); } else saveState();
      if (rerender && field === 'consentDonnees') scrollToPulse();
      return;
    }
    if (rerender && changed && vocalMode() && !d.envoyeLe) {
      if (field === 'membresCat') setTimeout(function () { speakSeq(['st-' + value, 'q-activite']); }, 0);
      else if (field === 'activite') setTimeout(function () { speakSeq([actAudioId(value)]); }, 0);
    }
    if (field === 'membresCat') {
      if (value === 'SEUL') d.membres = d.membres.slice(0, 1);
      else while (d.membres.length < 2) d.membres.push({ nom: '', tel: '' });
    }
    if (rerender) { renderDossier(); afterRender(); } else saveState();
    if (/^(nom|commune|adresse|autorisation|consentDonnees|telPaiement|paiement)$/.test(field)) checkCues(rerender);
    if (rerender && /^(autorisation|consentDonnees|paiement)$/.test(field)) scrollToPulse();
  }
  function dossierMember(i, field, value) { dossier().membres[i][field] = value; saveState(); checkCues(); }
  // Mode vocal : dès que les champs d'une partie sont remplis, l'audio suivant se lance tout seul
  var cueTimer = null, cueDone = {};
  function infosFilled(d) { return !!(d.nom.trim() && String(d.commune || '').trim() && String(d.adresse || '').trim()); }
  function membersFilled(d) {
    var st = STATUTS[d.membresCat] || STATUTS.SEUL;
    return d.membres.length >= st.min && d.membres.every(function (m) { return m.nom.trim() && m.tel.trim(); });
  }
  function piecesFilled(d) {
    return !!d.pieces.autre && d.membres.every(function (_, i) { return cniPhoto(d, i, 'recto') && cniPhoto(d, i, 'verso'); });
  }
  // Étape complète → le bouton vert clignote doucement (repère visuel en plus de l'audio)
  function stepComplete(d) {
    if (d.step === 1) return !!d.membresCat && activitesOf(d).length > 0;
    if (d.step === 2) return infosFilled(d) && membersFilled(d);
    if (d.step === 3) return piecesFilled(d);
    if (splitEnvoi() && sub4(d) === 1) return true;
    if (splitEnvoi() && sub4(d) === 2) return !!(d.paiement && String(d.telPaiement || '').trim());
    return !!(d.autorisation && d.consentDonnees && String(d.telPaiement || '').trim());
  }
  function updatePulse() {
    var b = document.querySelector('#main-content [data-next]'), d = appState.dossier;
    if (b && d) b.classList.toggle('cta-pulse', stepComplete(d));
    var t = document.querySelector('#main-content [data-pay]');
    if (t && d) t.classList.toggle('cta-pulse', !!d.paiement && !String(d.telPaiement || '').trim());
  }
  function checkCues(now) {
    if (appState.dossier && appState.dossier.parcours === 'EXISTANT') return;
    updatePulse();
    clearTimeout(cueTimer);
    cueTimer = setTimeout(function () {
      var d = appState.dossier;
      if (!d || d.envoyeLe || !vocalMode()) return;
      var fire = function (k, ids) { if (cueDone[k]) return false; cueDone[k] = true; speakSeq(ids); return true; };
      if (d.step === 2 && infosFilled(d)) {
        // La partie « Vous » (ou « Membres ») est lue, puis la consigne du bouton vert Suivant
        if (fire('infos', [d.membresCat === 'SEUL' ? 'q-vous' : 'q-membres'])) { if (membersFilled(d)) cueDone.vous = true; }
        else if (membersFilled(d)) fire('vous', ['cue-suivant']);
      } else if (d.step === 3 && piecesFilled(d)) fire('pieces', ['cue-suivant']);
      else if (d.step === 4 && splitEnvoi() && sub4(d) === 2) { if (stepComplete(d)) fire('paie', ['cue-suivant']); }
      else if (d.step === 4 && d.autorisation && d.consentDonnees && String(d.telPaiement || '').trim()) fire('accord', ['cue-envoyer']);
    }, now ? 300 : 1500);
  }
  function dossierAddMember() { dossier().membres.push({ nom: '', tel: '' }); renderDossier(); afterRender(); }
  function dossierRemoveMember(i) {
    var d = dossier();
    d.membres.splice(i, 1);
    // décale les photos de CNI des membres suivants
    var pieces = {};
    Object.keys(d.pieces).forEach(function (k) {
      var m = /^cni-(\d+)(-recto|-verso)?$/.exec(k);
      if (!m) { pieces[k] = d.pieces[k]; return; }
      var n = +m[1];
      if (n < i) pieces[k] = d.pieces[k]; else if (n > i) pieces['cni-' + (n - 1) + (m[2] || '')] = d.pieces[k];
    });
    d.pieces = pieces;
    renderDossier(); afterRender();
  }

  // Photo réduite (640 px, JPEG) pour rester légère dans le téléphone
  function dossierPhoto(input, key) {
    var file = input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var s = Math.min(1, 640 / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        dossier().pieces[key] = c.toDataURL('image/jpeg', 0.6);
        renderDossier(); afterRender(); saveNow();
        showToast('Photo ajoutée.');
        // Amener à l'écran ce qui clignote : la photo suivante, ou le bouton vert Suivant
        scrollToPulse();
        checkCues(true);
      };
      img.onerror = function () { showToast('Cette image ne peut pas être lue. Réessayez.'); };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function dossierMove(delta) {
    var d = dossier();
    // Étape « Envoi » en trois écrans (version simple)
    if (d.step === 4 && splitEnvoi() && (delta > 0 ? sub4(d) < 3 : sub4(d) > 1)) {
      if (delta > 0 && sub4(d) === 2 && (!d.paiement || !String(d.telPaiement || '').trim())) return showToast('Choisissez Wave ou Orange Money et indiquez le numéro.');
      d.sub4 = sub4(d) + delta;
      $('main-content').scrollTop = 0; renderDossier(); afterRender(); saveNow(); autoSpeak();
      return;
    }
    if (delta > 0 && d.step === 3) d.sub4 = 1;
    if (delta > 0) {
      if (d.step === 1 && !d.membresCat) return showToast('Choisissez le nombre de personnes.');
      if (d.step === 2) {
        var st = STATUTS[d.membresCat];
        var filled = d.membres.filter(function (m) { return m.nom.trim() && m.tel.trim(); });
        if (!d.nom.trim()) return showToast(d.membresCat !== 'SEUL' ? 'Indiquez le nom du groupement.' : 'Indiquez le nom de votre activité.');
        if (filled.length < d.membres.length) return showToast('Indiquez le nom et le téléphone de chaque membre.');
        if (d.membres.length < st.min) return showToast('Il faut au moins ' + st.min + ' membres.');
      }
      if (d.step === 3) {
        var missing = 0;
        d.membres.forEach(function (_, i) { if (!cniPhoto(d, i, 'recto')) missing++; if (!cniPhoto(d, i, 'verso')) missing++; });
        if (missing) return showToast('Il manque ' + missing + ' photo(s) de CNI (recto et verso).');
        if (!d.pieces.autre) return showToast('Ajoutez la photo du certificat de résidence.');
      }
    }
    d.step = Math.max(1, Math.min(4, d.step + delta));
    $('main-content').scrollTop = 0;
    renderDossier(); afterRender(); saveNow();
    autoSpeak();
    // Étape déjà remplie (ex. profil démo) : après la question, la consigne du bouton vert
    if (vocalMode() && playing) {
      var done = d.step === 2 ? infosFilled(d) && membersFilled(d) : d.step === 3 ? piecesFilled(d) : false;
      if (done && audioQueue.indexOf('cue-suivant') < 0) { audioQueue.push('cue-suivant'); if (d.step === 2) cueDone.infos = cueDone.vous = true; else cueDone.pieces = true; }
    }
  }

  function dossierSubmit() {
    var d = dossier();
    if (!d.autorisation || !d.consentDonnees) return showToast('Cochez les deux cases de « Votre accord » pour envoyer votre dossier.');
    if (!d.telPaiement.trim()) return showToast('Indiquez le numéro pour le paiement.');
    d.envoyeLe = new Date().toISOString();
    d.suivi = 1; d.remote = null;
    $('main-content').scrollTop = 0;
    renderDossier(); afterRender(); saveNow();
    showToast('Dossier envoyé ! Un conseiller XAMLE AGRI va le vérifier.');
    speakSuivi();   // « Votre dossier est envoyé… en train de le vérifier »
    syncDossier();
  }

  function bceFlow() {
    var f = appState.formalization;
    return '' +
      '<div class="card">' +
        '<div class="flex items-center justify-between relative">' +
          '<div class="absolute top-3 left-4 right-4 h-0.5 bg-slate-200"></div>' +
          '<div class="absolute top-3 left-4 h-0.5 transition-all ' + (f.paid ? 'right-4 bg-xamle-green' : 'w-1/2 bg-xamle-blue') + '"></div>' +
          progressDot('1', 'Statut', true) + progressDot('2', 'Pièces', f.docs.cni && f.docs.residence) + progressDot('3', 'NINEA/RCCM', f.paid) +
        '</div>' +
        (f.paid ?
          '<div class="mt-3.5 p-3 rounded-xl bg-xamle-greenPale border border-xamle-green/30 flex items-center justify-between gap-2">' +
            '<div><p class="text-[13px] font-extrabold text-xamle-green">Formalisé • NINEA ' + esc(f.ninea) + '</p><p class="text-[11.5px] text-slate-600">RCCM : ' + esc(f.rccm) + '</p></div>' +
            '<button type="button" onclick="openCertificateModal()" class="bg-xamle-green text-white text-[12.5px] font-bold px-3 py-2 rounded-lg flex items-center gap-1 shrink-0"><i data-lucide="file-text" class="w-3.5 h-3.5"></i> Certificat</button>' +
          '</div>' : '') +
      '</div>' +

      '<div class="card space-y-2.5">' +
        '<div class="flex items-center justify-between"><h2 class="text-[13px] font-extrabold text-xamle-green">Étape 1 : Diagnostic juridique</h2><span class="pill bg-xamle-blueLight text-xamle-blue">Calcul auto</span></div>' +
        '<label class="block"><span class="field-label">Activité principale</span>' +
          select('activity', ['Maraîchage & Horticulture', 'Aviculture & Élevage', 'Transformation Agroalimentaire', 'Pisciculture & Aquaculture'], f.activity) + '</label>' +
        '<div class="grid grid-cols-2 gap-2">' +
          '<label class="block"><span class="field-label">Membres / associés</span>' +
            select('partners', [['Seul', 'Seul (1 pers.)'], ['Plusieurs associés (2 à 10)', '2 à 10 associés'], ['Coopérative (+10)', '+10 membres'], ['Société commerciale', 'Société / Export']], f.partners) + '</label>' +
          '<label class="block"><span class="field-label">Chiffre d\'affaires</span>' +
            select('revenue', [['Moins de 10 Millions FCFA / an', '< 10M FCFA/an'], ['10 à 50 Millions FCFA / an', '10M - 50M FCFA'], ['Plus de 50 Millions FCFA / an', '> 50M FCFA']], f.revenue) + '</label>' +
        '</div>' +
        '<div class="p-3 rounded-xl bg-xamle-blueLight/70 border border-xamle-blue/25 flex items-center justify-between gap-2">' +
          '<div><p class="text-[11px] font-bold uppercase text-xamle-blue">Statut recommandé</p><p class="text-[13px] font-extrabold">' + esc(f.recommendedEntity) + '</p></div>' +
          '<div class="text-right"><p class="text-[11px] text-slate-600">Frais (exemple)</p><p class="text-sm font-extrabold text-xamle-green">' + fcfa(f.fee) + '</p></div>' +
        '</div>' +
      '</div>' +

      '<div class="card space-y-2.5">' +
        '<h2 class="text-[13px] font-extrabold text-xamle-green">Étape 2 : Dépôt des pièces</h2>' +
        '<div class="grid grid-cols-2 gap-2.5">' + docButton('cni', 'CNI recto/verso', 'camera') + docButton('residence', 'Cert. résidence', 'file-up') + '</div>' +
      '</div>' +

      '<div class="card space-y-3">' +
        '<div class="flex items-center justify-between"><h2 class="text-[13px] font-extrabold text-xamle-green">Étape 3 : Paiement mobile</h2><span class="text-[11.5px] text-slate-500 flex items-center gap-1"><i data-lucide="shield-check" class="w-3.5 h-3.5 text-xamle-green"></i> Simulation</span></div>' +
        '<div class="grid grid-cols-3 gap-2">' +
          provider('WAVE', 'Wave', '<span class="inline-flex w-6 h-6 rounded-md bg-sky-400 text-white font-black text-[12px] items-center justify-center">W</span>') +
          provider('ORANGE_MONEY', 'Orange Money', '<span class="inline-flex w-6 h-6 rounded-md bg-black text-orange-500 font-black text-[10.5px] items-center justify-center">OM</span>') +
          provider('CARTE', 'Carte', '<i data-lucide="credit-card" class="w-5 h-5 mx-auto"></i>') +
        '</div>' +
        (f.selectedProvider === 'CARTE'
          ? '<p class="text-[12.5px] text-slate-600 bg-slate-50 rounded-xl p-2.5">Paiement par carte : redirection vers la page sécurisée du prestataire (non incluse dans la démo).</p>'
          : '<label class="block"><span class="field-label">Numéro Mobile Money</span><input type="tel" value="' + esc(f.phonePay) + '" oninput="setPhonePay(this.value)" class="field-sm"></label>') +
        '<button type="button" onclick="executeFormalizationPayment()" class="btn-primary w-full !min-h-[48px] flex items-center justify-center gap-2">' +
          '<span>' + (f.paid ? 'Démarche déjà effectuée' : 'Payer ' + fcfa(f.fee) + ' (simulation)') + '</span><i data-lucide="arrow-right" class="w-4 h-4"></i></button>' +
      '</div>';
  }

  function progressDot(n, label, done) {
    return '<div class="relative z-10 flex flex-col items-center"><span class="w-6 h-6 rounded-full ' + (done ? 'bg-xamle-green text-white' : 'bg-slate-200 text-slate-600') + ' flex items-center justify-center text-[12px] font-bold">' + n + '</span><span class="text-[11px] font-bold text-slate-700 mt-1">' + label + '</span></div>';
  }

  function select(key, options, current) {
    return '<select onchange="updateDiagnostic(\'' + key + '\', this.value)" class="field-sm">' +
      options.map(function (o) {
        var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o;
        return '<option value="' + esc(v) + '"' + (v === current ? ' selected' : '') + '>' + esc(l) + '</option>';
      }).join('') + '</select>';
  }

  function docButton(key, label, icon) {
    var ok = appState.formalization.docs[key];
    return '<button type="button" onclick="toggleDoc(\'' + key + '\')" aria-pressed="' + ok + '" class="p-3 rounded-xl border flex flex-col items-center text-center transition ' +
      (ok ? 'bg-xamle-greenPale border-xamle-green text-xamle-green' : 'bg-xamle-bg border-dashed border-slate-300 text-slate-600') + '">' +
      '<i data-lucide="' + (ok ? 'check-circle-2' : icon) + '" class="w-5 h-5 mb-1"></i>' +
      '<span class="text-[12.5px] font-bold">' + label + '</span><span class="text-[11px] mt-0.5">' + (ok ? 'Pièce ajoutée ✓' : 'Appuyer pour ajouter') + '</span></button>';
  }

  function provider(id, label, logo) {
    var on = appState.formalization.selectedProvider === id;
    return '<button type="button" aria-pressed="' + on + '" onclick="setProvider(\'' + id + '\')" class="p-2 rounded-xl border text-center transition ' +
      (on ? 'border-xamle-green bg-xamle-greenPale ring-1 ring-xamle-green' : 'border-slate-200 bg-xamle-bg') + '">' + logo +
      '<span class="block text-[11.5px] font-extrabold text-slate-800 mt-1">' + label + '</span></button>';
  }

  function setProvider(id) { appState.formalization.selectedProvider = id; renderFormalisation(); afterRender(); }
  function setPhonePay(v) { appState.formalization.phonePay = v; saveState(); }

  var DIAG = {
    'Seul': ['Entreprise Individuelle (EI)', 10000],
    'Plusieurs associés (2 à 10)': ["GIE (Groupement d'Intérêt Économique)", 15000],
    'Coopérative (+10)': ['Société Coopérative Simplifiée (SCOOPS)', 20000],
    'Société commerciale': ['SARL Agro-Industrielle', 35000]
  };
  function updateDiagnostic(key, val) {
    var f = appState.formalization;
    f[key] = val;
    var d = DIAG[f.partners] || DIAG['Société commerciale'];
    f.recommendedEntity = d[0]; f.fee = d[1];
    renderFormalisation(); afterRender();
  }

  function toggleDoc(k) {
    var docs = appState.formalization.docs;
    docs[k] = !docs[k];
    renderFormalisation(); afterRender();
    if (docs[k]) showToast('Pièce ajoutée et vérifiée (simulation).');
  }

  function executeFormalizationPayment() {
    var f = appState.formalization;
    if (!f.paid) {
      if (!f.docs.cni || !f.docs.residence) { showToast('Ajoutez d\'abord les deux pièces (étape 2).'); return; }
      f.paid = true;
      renderHeader();
    }
    renderFormalisation(); afterRender();
    openCertificateModal();
  }

  function openCertificateModal() {
    var f = appState.formalization;
    openModal(
      '<div class="space-y-4">' +
        '<div class="flex items-center justify-between"><span class="pill bg-xamle-greenPale text-xamle-green uppercase">Spécimen de démonstration</span>' + closeBtn() + '</div>' +
        '<div class="p-4 rounded-2xl bg-xamle-bg border-2 border-xamle-green/40 space-y-3">' +
          '<div class="flex items-center justify-between border-b border-slate-200 pb-2"><div><p class="text-[11px] font-bold uppercase text-slate-500">Exemple d\'attestation — sans valeur</p><h2 class="text-[13px] font-extrabold">ATTESTATION D\'IMMATRICULATION</h2></div><i data-lucide="qr-code" class="w-9 h-9 text-xamle-green"></i></div>' +
          '<dl class="space-y-1.5 text-[13px]">' +
            row('Dénomination', esc(structName().toUpperCase())) +
            row('Forme juridique', esc(f.recommendedEntity)) +
            row('NINEA', '<span class="text-xamle-green">' + esc(f.ninea) + '</span>') +
            row('RCCM', '<span class="text-xamle-blue">' + esc(f.rccm) + '</span>') +
          '</dl>' +
        '</div>' +
        '<button type="button" onclick="closeModal(); showToast(\'Téléchargement PDF : fonctionnalité prévue en V2.\')" class="btn-primary w-full !min-h-[48px] flex items-center justify-center gap-2"><i data-lucide="download" class="w-4 h-4"></i> Télécharger (V2)</button>' +
      '</div>'
    );
  }
  function row(k, v) { return '<div class="flex justify-between gap-3"><dt class="text-slate-600">' + k + ' :</dt><dd class="font-bold text-right">' + v + '</dd></div>'; }

  /* ---------------------------------------------------------------
   * Onglet 3 : Assistance (annuaire + assistant vocal)
   * --------------------------------------------------------------- */
  function renderAssistance() {
    var q = (appState.saeSearch || '').toLowerCase();
    var filtered = saeData.filter(function (s) {
      var cat = appState.saeFilter === 'TOUS' || s.category === appState.saeFilter;
      var txt = !q || (s.acronym + ' ' + s.name + ' ' + s.desc).toLowerCase().indexOf(q) !== -1;
      return cat && txt;
    });
    $('main-content').innerHTML =
      '<div class="space-y-3.5">' +
        banner('assistance', 'Orientations', 'Annuaire des ' + saeData.length + ' structures d\'appui et conseil.') +
        '<div class="flex items-center justify-end gap-2">' +
          '<button type="button" onclick="callAdvisor()" class="bg-xamle-green text-white text-[12.5px] font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 shrink-0"><i data-lucide="phone" class="w-3.5 h-3.5"></i> Conseiller XAMLE</button>' +
          '<button type="button" onclick="openVoiceModal()" class="bg-xamle-blue text-white text-[12.5px] font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 shrink-0"><i data-lucide="mic" class="w-3.5 h-3.5"></i> Assistant vocal</button></div>' +
        '<div class="relative"><i data-lucide="search" class="w-4 h-4 text-slate-500 absolute left-3 top-3"></i>' +
          '<label for="sae-search" class="sr-only">Rechercher une structure</label>' +
          '<input id="sae-search" type="search" value="' + esc(appState.saeSearch) + '" placeholder="Rechercher APIX, DER/FJ, ITA…" class="field-sm !pl-9" oninput="setSaeSearch(this.value)"></div>' +
        '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' +
          Object.keys(X.saeCategories).map(function (id) {
            var on = appState.saeFilter === id;
            return '<button type="button" aria-pressed="' + on + '" onclick="setSaeFilter(\'' + id + '\')" class="filter-chip ' + (on ? 'is-on' : '') + '">' + esc(X.saeCategories[id]) + '</button>';
          }).join('') +
        '</div>' +
        '<div id="sae-list" class="space-y-2.5">' + saeList(filtered) + '</div>' +
      '</div>';
  }

  function saeList(list) {
    if (!list.length) return '<p class="text-[13px] text-slate-500 text-center py-6">Aucune structure ne correspond.</p>';
    return list.map(function (s) {
      return '<button type="button" onclick="openSaeDetail(\'' + s.id + '\')" class="card w-full text-left hover:border-xamle-green transition">' +
        '<span class="flex items-start justify-between gap-2"><span class="flex items-center gap-2.5">' +
          '<span class="w-11 h-11 rounded-xl bg-xamle-greenPale text-xamle-green font-extrabold text-[11.5px] flex items-center justify-center shrink-0 text-center leading-tight">' + esc(s.acronym.split('/')[0].trim()) + '</span>' +
          '<span><span class="block text-[11px] font-bold text-xamle-blue uppercase">' + esc(s.tag) + '</span><span class="block text-[13px] font-extrabold leading-snug">' + esc(s.acronym) + ' — ' + esc(s.name) + '</span></span></span>' +
          '<i data-lucide="chevron-right" class="w-4 h-4 text-slate-400 shrink-0 mt-1"></i></span>' +
        '<span class="block text-[12.5px] text-slate-600 mt-2 line-clamp-2 leading-relaxed">' + esc(s.desc) + '</span></button>';
    }).join('');
  }

  // La recherche ne redessine que la liste (le champ garde le focus).
  function setSaeSearch(v) {
    appState.saeSearch = v;
    var q = v.toLowerCase();
    var filtered = saeData.filter(function (s) {
      var cat = appState.saeFilter === 'TOUS' || s.category === appState.saeFilter;
      return cat && (!q || (s.acronym + ' ' + s.name + ' ' + s.desc).toLowerCase().indexOf(q) !== -1);
    });
    $('sae-list').innerHTML = saeList(filtered);
    afterRender();
  }
  function setSaeFilter(id) { appState.saeFilter = id; renderAssistance(); afterRender(); }

  function openSaeDetail(id) {
    var s = saeData.filter(function (x) { return x.id === id; })[0];
    if (!s) return;
    openModal(
      '<div class="space-y-4">' +
        '<div class="flex items-start justify-between gap-2"><div><span class="pill bg-xamle-blueLight text-xamle-blue uppercase">' + esc(s.tag) + '</span>' +
          '<h2 class="text-[17px] font-extrabold mt-1">' + esc(s.acronym) + '</h2><p class="text-[13px] text-slate-600">' + esc(s.name) + '</p></div>' + closeBtn() + '</div>' +
        '<p class="text-[13px] text-slate-700 leading-relaxed bg-xamle-bg p-3 rounded-xl border border-slate-200/60">' + esc(s.desc) + '</p>' +
        '<div class="space-y-1.5"><h3 class="text-[13px] font-bold text-xamle-green flex items-center gap-1.5"><i data-lucide="user-check" class="w-4 h-4"></i> Conditions</h3><p class="text-[13px] text-slate-700">' + esc(s.eligibility) + '</p></div>' +
        '<div class="space-y-1.5"><h3 class="text-[13px] font-bold text-xamle-green flex items-center gap-1.5"><i data-lucide="folder-check" class="w-4 h-4"></i> Pièces requises</h3><ul class="space-y-1">' +
          s.docs.map(function (d) { return '<li class="text-[13px] text-slate-700 flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full bg-xamle-blue"></span>' + esc(d) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="p-3 rounded-xl bg-xamle-greenPale/70 text-[13px] flex items-center gap-2"><i data-lucide="map-pin" class="w-4 h-4 text-xamle-green shrink-0"></i><span class="font-medium">' + esc(s.contact) + '</span></div>' +
        '<div class="grid grid-cols-2 gap-2.5">' +
          '<button type="button" onclick="showToast(\'Numéro à confirmer par l\\\'équipe.\')" class="btn-outline flex items-center justify-center gap-2"><i data-lucide="phone" class="w-4 h-4"></i> Appeler</button>' +
          '<button type="button" onclick="showToast(\'Contact WhatsApp à confirmer par l\\\'équipe.\')" class="btn-outline flex items-center justify-center gap-2"><i data-lucide="message-circle" class="w-4 h-4"></i> WhatsApp</button>' +
        '</div>' +
        '<button type="button" onclick="closeModal(); showToast(\'Demande de rendez-vous enregistrée (simulation).\')" class="btn-primary w-full !min-h-[48px]">Demander un rendez-vous</button>' +
      '</div>'
    );
  }

  // Assistant vocal (simulation) — textes FR / Wolof / Pulaar du prototype initial
  var VOICE = {
    FR: [
      { q: 'Comment financer un forage solaire pour mon GIE ?', a: 'Pour un forage solaire, je vous oriente vers la DER/FJ et l’ANIDA. Assurez-vous d’avoir votre NINEA dans l’onglet Formalisation.' },
      { q: 'Comment exporter mes mangues et piments ?', a: 'Contactez l’ASEPEX pour l’appui export et l’ASN pour les normes. Vous aurez besoin d’une carte Import-Export.' }
    ],
    WO: [
      { q: 'Naka laay def ba am ndimbal ngir pompe solaire ?', a: 'Mën nga jaar ci DER/FJ walla FONGIP. Bu njëkk, defaral sa këyitu NINEA ci Xamle Agri ngir bank yi ak nguur gi mën la jàppale.' },
      { q: 'Fan laay jaay sama meññeef ci marché B2B ?', a: 'Ubbil onglet B2B bi, bindal li nga am ci stock, hôtels yi ak grossistes yi dinañu la jëkkal command.' }
    ],
    PU: [
      { q: 'Holno mbaawmi heɓde ballal ngam gese am ?', a: 'Aɗa waawi jokkondirde e DER/FJ walla FNDASP. Adan fof, winndito ngam heɓde NINEA maa e nder Xamle Agri.' },
      { q: 'Holno mbaawmi soodde kuutorɗe ndema ?', a: 'Naat e B2B > Services Techniques ngam ɗaɓɓude devis e sosiyateeji forage e naange.' }
    ]
  };

  function openVoiceModal() {
    var list = VOICE[appState.voiceLang] || VOICE.FR;
    openModal(
      '<div class="text-center space-y-4">' +
        '<div class="flex justify-between items-center"><span class="pill bg-xamle-blueLight text-xamle-blue uppercase">Assistant vocal (démo)</span>' + closeBtn() + '</div>' +
        '<div class="flex justify-center gap-2" role="group" aria-label="Langue">' +
          [['FR', 'Français'], ['WO', 'Wolof'], ['PU', 'Pulaar']].map(function (l) {
            var on = appState.voiceLang === l[0];
            return '<button type="button" aria-pressed="' + on + '" onclick="setVoiceLang(\'' + l[0] + '\')" class="px-3.5 py-2 rounded-xl text-[13px] font-bold ' + (on ? 'bg-xamle-green text-white' : 'bg-slate-100 text-slate-700') + '">' + l[1] + '</button>';
          }).join('') +
        '</div>' +
        '<div class="relative w-20 h-20 mx-auto flex items-center justify-center"><div class="absolute inset-0 rounded-full bg-xamle-blue/25 voice-pulse"></div>' +
          '<button type="button" aria-label="Parler" onclick="showToast(\'Reconnaissance vocale prévue en V2 — choisissez une question ci-dessous.\')" class="relative w-14 h-14 rounded-full bg-gradient-to-tr from-xamle-green to-xamle-blue text-white flex items-center justify-center shadow-lg"><i data-lucide="mic" class="w-6 h-6"></i></button></div>' +
        '<div class="flex items-center justify-center gap-1 h-6" aria-hidden="true"><span class="w-1 bg-xamle-blue rounded-full eq-1"></span><span class="w-1 bg-xamle-green rounded-full eq-2"></span><span class="w-1 bg-xamle-blue rounded-full eq-3"></span><span class="w-1 bg-xamle-green rounded-full eq-4"></span><span class="w-1 bg-xamle-blue rounded-full eq-2"></span></div>' +
        '<div class="space-y-1.5 text-left"><p class="text-[11.5px] font-bold uppercase text-slate-500">Questions rapides :</p>' +
          list.map(function (it, i) { return '<button type="button" onclick="selectVoicePreset(' + i + ')" class="w-full text-left p-2.5 rounded-xl bg-xamle-bg hover:bg-xamle-blueLight/50 border border-slate-200 text-[13px] font-semibold">« ' + esc(it.q) + ' »</button>'; }).join('') +
        '</div>' +
        '<div class="bg-xamle-greenPale/70 p-3.5 rounded-2xl border border-xamle-green/25 text-left space-y-1.5" aria-live="polite"><p class="text-[11.5px] font-extrabold text-xamle-green uppercase">Réponse XAMLE AGRI :</p><p id="voice-answer-text" class="text-[13px] leading-relaxed">' + esc(list[0].a) + '</p></div>' +
      '</div>'
    );
  }
  function setVoiceLang(l) { appState.voiceLang = l; saveState(); openVoiceModal(); }
  function selectVoicePreset(i) {
    var list = VOICE[appState.voiceLang] || VOICE.FR;
    $('voice-answer-text').textContent = list[i].a;
  }

  /* ---------------------------------------------------------------
   * Onglet 4 : Marché B2B
   * --------------------------------------------------------------- */
  function renderB2B() {
    var isProducts = appState.b2bSubTab === 'PRODUITS';
    var list = productsData.filter(function (p) { return appState.b2bCategoryFilter === 'TOUS' || p.category === appState.b2bCategoryFilter; });
    $('main-content').innerHTML =
      '<div class="space-y-3.5">' +
        banner('b2b', 'Marché B2B', 'Contrats, stocks & services techniques.') +
        '<div class="flex items-center justify-end gap-2 empty:hidden">' +
          (isProducts && appState.userRole === 'PRODUCTEUR' ? '<button type="button" onclick="openPublishStockModal()" class="bg-xamle-blue text-white text-[12.5px] font-bold px-3 py-2 rounded-xl flex items-center gap-1 shrink-0"><i data-lucide="plus" class="w-3.5 h-3.5"></i> Publier</button>' : '') + '</div>' +
        segmented([['PRODUITS', 'Produits & récoltes'], ['SERVICES', 'Services techniques']], appState.b2bSubTab, 'setB2BSubTab') +
        (isProducts ?
          '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' +
            ['TOUS', 'Maraîchage', 'Poissonnerie', 'Aviculture', 'Apiculture', 'Transformation'].map(function (c) {
              var on = appState.b2bCategoryFilter === c;
              return '<button type="button" aria-pressed="' + on + '" onclick="setB2BCat(\'' + c + '\')" class="filter-chip ' + (on ? 'is-on' : '') + '">' + (c === 'TOUS' ? 'Toutes filières' : c) + '</button>';
            }).join('') +
          '</div>' +
          '<div class="space-y-2.5">' + list.map(productCard).join('') + '</div>'
        :
          '<div class="space-y-2.5"><p class="bg-xamle-blueLight/80 border border-xamle-blue/25 p-3 rounded-xl text-[12.5px]"><strong>Équipements & infrastructures :</strong> demandez des devis comparatifs (forages, solaire, serres, poulaillers, clôtures).</p>' +
            techServicesData.map(function (s) {
              return '<div class="card space-y-2.5"><div class="flex items-start gap-3"><span class="w-10 h-10 rounded-xl bg-xamle-greenPale text-xamle-green flex items-center justify-center shrink-0"><i data-lucide="' + s.icon + '" class="w-5 h-5"></i></span>' +
                '<div class="flex-1"><span class="pill bg-xamle-blueLight text-xamle-blue">' + esc(s.badge) + '</span><h2 class="text-[13px] font-extrabold mt-1">' + esc(s.title) + '</h2><p class="text-[12.5px] text-slate-600 font-medium">' + esc(s.provider) + '</p><p class="text-[11.5px] text-slate-500">Zone : ' + esc(s.zone) + '</p></div></div>' +
                '<div class="flex items-center justify-between pt-2 border-t border-slate-100"><span class="text-[12.5px] font-bold text-slate-700">' + esc(s.priceHint) + '</span>' +
                '<button type="button" onclick="openQuoteModal(\'' + s.id + '\')" class="bg-xamle-blue text-white text-[13px] font-bold px-3 py-2 rounded-xl">Demander devis</button></div></div>';
            }).join('') + '</div>') +
      '</div>';
  }

  /* Bandeau réseau : prévient quand il n'y a plus de réseau, et quand il revient */
  AUDIO_TEXTS['reseau-off'] = "Pas de réseau. Vous pouvez continuer à utiliser l'appli. Votre dossier, vos demandes d'aide et vos offres partiront dès que le réseau revient. Pour acheter ou répondre à un acheteur, il faut du réseau.";
  var netTimer = null;
  function paintNet(back) {
    var bar = $('net-bar');
    if (!bar) {
      var pilot = document.querySelector('.bg-amber-50.border-b'); if (!pilot) return;
      bar = document.createElement('div'); bar.id = 'net-bar'; bar.setAttribute('role', 'status'); bar.setAttribute('aria-live', 'polite');
      bar.className = 'hidden px-4 py-2 flex items-center gap-2.5 text-white text-[13px] font-bold z-20';
      pilot.parentNode.insertBefore(bar, pilot.nextSibling);
    }
    clearTimeout(netTimer);
    if (!navigator.onLine) {
      bar.style.background = '#334155';
      bar.innerHTML = '<i data-lucide="wifi-off" class="w-5 h-5 shrink-0"></i><span class="flex-1 leading-snug">Pas de réseau. Vos envois partiront dès que le réseau revient.</span>' + miniSayBtn('reseau-off');
      bar.classList.remove('hidden');
    } else if (back) {
      bar.style.background = '#2f7d72';
      bar.innerHTML = '<i data-lucide="wifi" class="w-5 h-5 shrink-0"></i><span class="flex-1">Réseau revenu : envoi en cours…</span>';
      bar.classList.remove('hidden');
      netTimer = setTimeout(function () { bar.classList.add('hidden'); }, 4000);
    } else bar.classList.add('hidden');
    try { lucide.createIcons(); } catch (e) {}
  }
  window.addEventListener('offline', function () { paintNet(false); });
  window.addEventListener('online', function () { paintNet(true); });

  /* Économie de données : photo du Marché chargée seulement sur demande */
  function saverOn() {
    var v = appState.dataSaver; if (v === true || v === false) return v;
    var c = navigator.connection; return !!(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || '')));
  }
  function lazyThumb(o, cls) {   // vignette : image de la filière + bouton « Photo »
    return '<button type="button" onclick="showOfferPhoto(\'' + esc(String(o.id)) + '\', this)" aria-label="Voir la photo" class="relative ' + cls + ' rounded-2xl overflow-hidden shrink-0 bg-slate-100">' +
      '<img src="' + (actImgSrc(o.category || o.title) || '') + '" alt="" class="w-full h-full object-cover opacity-60">' +
      '<span class="absolute inset-0 flex flex-col items-center justify-center gap-0.5 text-white text-[11px] font-extrabold" style="background:rgba(0,0,0,.35)"><i data-lucide="camera" class="w-6 h-6"></i>Photo</span></button>';
  }
  function lazyBar(o) {         // grande carte : bandeau « Voir la photo »
    return '<button type="button" onclick="showOfferPhoto(\'' + esc(String(o.id)) + '\', this)" class="w-full h-16 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-100 flex items-center justify-center gap-2 text-[13px] font-bold text-slate-600"><i data-lucide="camera" class="w-5 h-5"></i>Voir la photo</button>';
  }
  function showOfferPhoto(id, btn) {
    var o = productsData.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!o || !window.XamleRemote) return;
    if (btn) { btn.disabled = true; btn.style.opacity = '.6'; }
    window.XamleRemote.offerPhoto(o.id).then(function (ph) {
      o.lazyPhoto = false; o.photo = ph || null;
      if (!ph) showToast('Pas de photo pour cette offre.');
      if (appState.simpleView === 'marche') renderMarket(); else switchTab(appState.currentTab || 'accueil');
      afterRender();
    }).catch(function () { if (btn) { btn.disabled = false; btn.style.opacity = ''; } showToast('Pas de réseau : la photo n\'a pas pu être chargée.'); });
  }

  function productCard(p) {
    return '<div class="card space-y-2.5">' + (p.lazyPhoto && !p.photo ? lazyBar(p) : mediaCarousel(p.photo, p.hasVideo ? { id: p.id } : null, 'h-40')) +
      '<div class="flex items-start gap-2.5"><span class="w-10 h-10 rounded-xl ' + p.badgeBg + ' flex items-center justify-center shrink-0"><i data-lucide="' + p.icon + '" class="w-5 h-5"></i></span>' +
      '<div class="flex-1"><div class="flex items-center gap-1.5 flex-wrap"><h2 class="text-[13px] font-extrabold">' + esc(p.title) + '</h2>' + (p.demo ? '<span class="pill bg-slate-200 text-slate-700">Exemple</span>' : '') + (p.formalized ? '<span class="pill bg-xamle-greenPale text-xamle-green">Formalisé ✓</span>' : '') + '</div>' +
      '<p class="text-[12.5px] font-medium text-slate-600">' + esc(p.seller) + '</p><p class="text-[11.5px] text-slate-500 mt-0.5">' + esc(p.region) + '</p></div></div>' +
      '<div class="flex items-center justify-between bg-xamle-bg px-3 py-2 rounded-xl text-[13px]"><div><span class="text-[11px] text-slate-500 block">Stock</span><span class="font-bold">' + esc(p.stock) + ' ' + esc(p.unit) + '</span></div>' +
      '<div class="text-right"><span class="text-[11px] text-slate-500 block">Tarif B2B</span><span class="font-extrabold text-xamle-green">' + Number(p.price).toLocaleString('fr-FR') + ' FCFA/' + esc(p.unit) + '</span></div></div>' +
      '<div class="flex items-center justify-between gap-2"><span class="text-[11.5px] font-semibold text-xamle-blue">' + esc(p.availability) + '</span>' +
      (String(p.id).indexOf('mine-') === 0
        ? '<span class="pill bg-xamle-greenPale text-xamle-green shrink-0">Votre offre</span></div></div>'
        : '<button type="button" onclick="openContractModal(\'' + p.id + '\')" class="bg-xamle-green text-white text-[13px] font-bold px-3.5 py-2 rounded-xl shrink-0">Commander</button></div></div>');
  }

  function setB2BSubTab(v) { appState.b2bSubTab = v; renderB2B(); afterRender(); }
  function setB2BCat(v) { appState.b2bCategoryFilter = v; renderB2B(); afterRender(); }

  function openPublishStockModal() {
    if (formalGate('vendre')) return;
    var fil = P.filieres.filter(function (f) { return ['Maraîchage', 'Aviculture', 'Poissonnerie', 'Transformation', 'Apiculture'].indexOf(f) !== -1; });
    var cats = fil.length ? fil : ['Maraîchage', 'Aviculture', 'Poissonnerie', 'Transformation', 'Apiculture'];
    openModal(
      '<form class="space-y-4" onsubmit="publishNewProduct(event)">' +
        '<div class="flex items-center justify-between"><h2 class="text-base font-extrabold">Publier un stock</h2>' + closeBtn() + '</div>' +
        '<label class="block"><span class="field-label">Produit</span><input id="np-title" required maxlength="60" value="Oignons violets (triés)" class="field-sm"></label>' +
        '<div class="grid grid-cols-2 gap-2"><label class="block"><span class="field-label">Filière</span><select id="np-cat" class="field-sm">' + cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
          '<label class="block"><span class="field-label">Quantité (Kg)</span><input id="np-qty" type="number" min="1" required value="2500" class="field-sm"></label></div>' +
        '<label class="block"><span class="field-label">Prix B2B (FCFA / Kg)</span><input id="np-price" type="number" min="1" required value="450" class="field-sm"></label>' +
        '<button type="submit" class="btn-primary w-full !min-h-[48px]">Mettre en ligne</button>' +
      '</form>'
    );
  }

  function publishNewProduct(ev) {
    ev.preventDefault();
    var p = {
      id: 'mine-' + Date.now(), category: $('np-cat').value, title: $('np-title').value.trim() || 'Produit agricole',
      seller: sellerName() + ' (votre offre)', region: P.region, stock: parseInt($('np-qty').value, 10) || 1,
      unit: 'Kg', price: parseInt($('np-price').value, 10) || 1, formalized: appState.formalization.paid,
      availability: 'Nouveau • Disponible', icon: 'sprout', badgeBg: 'bg-xamle-greenPale text-xamle-green'
    };
    appState.publishedProducts = [p].concat(appState.publishedProducts || []);
    productsData.unshift(p);
    closeModal();
    appState.b2bCategoryFilter = 'TOUS';
    renderB2B(); afterRender();
    showToast('Votre offre est visible par les acheteurs B2B.');
  }

  function openContractModal(id) {
    if (formalGate('acheter')) return;
    var p = productsData.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var qty = Math.min(150, p.stock);
    openModal(
      '<form class="space-y-4" onsubmit="confirmB2BContract(event, \'' + p.id + '\')">' +
        '<div class="flex items-center justify-between"><h2 class="text-base font-extrabold text-xamle-green">Contrat & facture proforma</h2>' + closeBtn() + '</div>' +
        '<div class="p-3 rounded-xl bg-xamle-bg border border-slate-200 text-[13px] space-y-1"><p class="font-bold">' + esc(p.title) + '</p><p class="text-slate-600">' + esc(p.seller) + ' • ' + Number(p.price).toLocaleString('fr-FR') + ' FCFA/' + esc(p.unit) + '</p></div>' +
        '<div class="grid grid-cols-2 gap-3"><label class="block"><span class="field-label">Quantité (' + esc(p.unit) + ')</span><input id="ct-qty" type="number" min="1" max="' + p.stock + '" value="' + qty + '" required oninput="updateContractTotal(' + p.price + ')" class="field-sm font-bold"></label>' +
          '<label class="block"><span class="field-label">Livraison</span><input id="ct-date" type="date" required value="2026-12-05" class="field-sm"></label></div>' +
        '<div class="p-3.5 rounded-xl bg-xamle-greenPale/70 border border-xamle-green/25"><div class="flex justify-between text-[13px]"><span class="text-slate-700">Montant total HT :</span><span id="ct-total" class="font-extrabold text-xamle-green">' + fcfa(qty * p.price) + '</span></div></div>' +
        '<button type="submit" class="btn-primary w-full !min-h-[48px]">Valider le contrat</button>' +
      '</form>'
    );
  }
  function updateContractTotal(price) { $('ct-total').textContent = fcfa((parseFloat($('ct-qty').value) || 0) * price); }
  function confirmB2BContract(ev, id) {
    ev.preventDefault();
    var p = productsData.filter(function (x) { return x.id === id; })[0];
    var qty = Math.max(1, Math.min(parseFloat($('ct-qty').value) || 1, p.stock));
    appState.activeOrders.unshift({
      id: 'CMD-2026-' + Math.floor(100 + Math.random() * 900), product: p.title, partner: p.seller,
      qty: qty, unit: p.unit, total: qty * p.price, deliveryDate: $('ct-date').value, status: 'Facture générée'
    });
    closeModal();
    showToast('Contrat ajouté à votre suivi : ' + fcfa(qty * p.price) + '.');
  }

  function openQuoteModal(id) {
    if (formalGate('acheter')) return;
    var s = techServicesData.filter(function (x) { return x.id === id; })[0];
    if (!s) return;
    openModal(
      '<form class="space-y-4" onsubmit="event.preventDefault(); closeModal(); showToast(\'Demande envoyée aux prestataires (simulation).\')">' +
        '<div class="flex items-center justify-between"><h2 class="text-base font-extrabold">Demande de devis</h2>' + closeBtn() + '</div>' +
        '<p class="text-[13px] text-slate-700">Prestation : <strong>' + esc(s.title) + '</strong></p>' +
        '<label class="block"><span class="field-label">Superficie / capacité</span><input value="2 hectares" class="field-sm"></label>' +
        '<div class="grid grid-cols-2 gap-2"><label class="block"><span class="field-label">Commune / région</span><input value="' + esc(P.region) + '" class="field-sm"></label>' +
          '<label class="block"><span class="field-label">Budget estimatif</span><input placeholder="FCFA" class="field-sm"></label></div>' +
        '<button type="submit" class="w-full py-3 rounded-xl bg-xamle-blue text-white font-bold text-[13px]">Recevoir des devis</button>' +
      '</form>'
    );
  }

  /* ---------------------------------------------------------------
   * Onglet 5 : Opportunités (V1) + Vitrines (V2)
   * --------------------------------------------------------------- */
  function renderOpportunites() {
    var sub = appState.oppSubTab || 'OPPORTUNITES';
    var html = '<div class="space-y-3.5">' + banner('opportunites', 'Opportunités', 'Financements, programmes et partenaires.') +
      segmented([['OPPORTUNITES', 'Financements'], ['VITRINES', 'Vitrines']], sub, 'setOppSubTab');

    if (sub === 'OPPORTUNITES') {
      var types = ['TOUTES'].concat(oppData.map(function (o) { return o.type; }).filter(function (t, i, a) { return a.indexOf(t) === i; }));
      if (types.indexOf(appState.oppFilter) === -1) appState.oppFilter = 'TOUTES';
      var list = oppData.filter(function (o) { return appState.oppFilter === 'TOUTES' || o.type === appState.oppFilter; }).sort(byStatus);
      html += '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' +
          types.map(function (t) { var on = appState.oppFilter === t; return '<button type="button" aria-pressed="' + on + '" onclick="setOppFilter(\'' + t + '\')" class="filter-chip ' + (on ? 'is-on' : '') + '">' + (t === 'TOUTES' ? 'Toutes' : t) + '</button>'; }).join('') +
        '</div>' +
        '<p class="text-[12.5px] text-slate-600 flex items-center gap-1.5"><i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i> Votre profil : ' + esc(P.region) + ' · ' + esc(P.filieres.join(', ')) + '</p>' +
        list.map(function (o) {
          return oppCard(o).replace('class="card ', 'class="card ' + (matchesProfile(o) ? 'border-xamle-green/40 ' : ''));
        }).join('');
    } else {
      var filtered = showcasesData.filter(function (v) { return appState.showcaseFilter === 'TOUTES' || v.type === appState.showcaseFilter; });
      html += '<div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">' +
          [['TOUTES', 'Toutes'], ['EXPLOITATION', 'Exploitations'], ['INNOVATION', 'Innovations'], ['INSTITUTION', 'Banques & bailleurs']].map(function (f) {
            var on = appState.showcaseFilter === f[0];
            return '<button type="button" aria-pressed="' + on + '" onclick="setShowcaseFilter(\'' + f[0] + '\')" class="filter-chip ' + (on ? 'is-on' : '') + '">' + f[1] + '</button>';
          }).join('') +
        '</div><div class="space-y-3">' +
        filtered.map(function (v) {
          return '<button type="button" onclick="openShowcaseDetail(\'' + v.id + '\')" class="w-full text-left bg-white rounded-2xl border border-slate-200/80 overflow-hidden hover:border-xamle-green transition">' +
            '<span class="block bg-gradient-to-r ' + v.bannerBg + ' p-4 text-white"><span class="flex justify-between items-center mb-1 gap-2"><span class="text-[11px] font-bold uppercase bg-white/20 px-2 py-0.5 rounded">' + esc(v.typeLabel) + '</span><span class="text-[11px] font-bold bg-white/90 text-slate-800 px-2 py-0.5 rounded">Exemple</span></span>' +
            '<span class="block text-[14px] font-extrabold leading-snug">' + esc(v.title) + '</span><span class="block text-[12.5px] text-white/90 mt-0.5">' + esc(v.subtitle) + '</span></span>' +
            '<span class="p-3 flex items-center justify-between text-[12.5px]"><span class="text-slate-600 flex items-center gap-1"><i data-lucide="map-pin" class="w-3.5 h-3.5 text-xamle-blue"></i> ' + esc(v.location) + '</span><span class="font-bold text-xamle-green flex items-center gap-1">Ouvrir <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i></span></span></button>';
        }).join('') + '</div>';
    }
    $('main-content').innerHTML = html + '</div>';
  }

  function setOppSubTab(v) { appState.oppSubTab = v; renderOpportunites(); afterRender(); }
  function setOppFilter(v) { appState.oppFilter = v; renderOpportunites(); afterRender(); }
  function setShowcaseFilter(v) { appState.showcaseFilter = v; renderOpportunites(); afterRender(); }

  function openOpportunity(id) {
    var o = oppData.filter(function (x) { return x.id === id; })[0];
    if (!o) return;
    openModal(
      '<div class="space-y-4">' +
        '<div class="flex items-start justify-between gap-2"><div class="space-y-1.5"><span class="flex gap-1.5"><span class="pill bg-amber-100 text-amber-900">' + esc(o.type) + '</span>' + statusPill(o) + '</span><h2 class="text-[18px] font-extrabold leading-snug">' + esc(o.title) + '</h2><p class="text-[13px] text-slate-600">Proposé par ' + esc(o.org) + '</p></div>' + closeBtn() + '</div>' +
        '<div class="grid grid-cols-2 gap-2.5"><div class="p-3 rounded-xl bg-xamle-bg"><p class="text-[11.5px] text-slate-600">Montant</p><p class="text-[14px] font-bold">' + esc(o.amount) + '</p></div>' +
          '<div class="p-3 rounded-xl bg-xamle-bg"><p class="text-[11.5px] text-slate-600">Date limite</p><p class="text-[14px] font-bold">' + esc(o.deadline) + '</p></div></div>' +
        '<div class="space-y-1.5"><h3 class="text-[14px] font-bold">Qui peut postuler ?</h3><ul class="list-disc pl-5 text-[13px] leading-relaxed">' + o.conditions.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="space-y-1.5"><h3 class="text-[14px] font-bold">Pièces à fournir</h3><ul class="list-disc pl-5 text-[13px] leading-relaxed">' + o.docs.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>' +
        (o.status === 'Clôturé' ? '<p class="text-[12.5px] text-slate-700 bg-slate-100 rounded-xl p-2.5">Cet appel est clôturé. Il est affiché à titre d\'exemple ; XAMLE AGRI vous alertera à la prochaine édition.</p>' : '') +
        '<a href="' + esc(o.link) + '" target="_blank" rel="noopener" class="btn-primary w-full !min-h-[48px] flex items-center justify-center gap-2"><i data-lucide="external-link" class="w-4 h-4"></i> ' + (o.status === 'Clôturé' ? 'Voir l\'annonce officielle' : 'En savoir plus') + '</a>' +
        '<p class="text-[11.5px] text-slate-500">Source : ' + esc(o.source) + '</p>' +
        '<a class="btn-outline w-full flex items-center justify-center gap-2" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent('XAMLE AGRI — ' + o.type + ' : ' + o.title) + '"><i data-lucide="share-2" class="w-4 h-4"></i> Partager sur WhatsApp</a>' +
      '</div>'
    );
  }

  function openShowcaseDetail(id) {
    var v = showcasesData.filter(function (x) { return x.id === id; })[0];
    if (!v) return;
    openModal(
      '<div class="space-y-4">' +
        '<div class="bg-gradient-to-r ' + v.bannerBg + ' -mx-5 -mt-5 p-5 text-white rounded-t-3xl"><div class="flex justify-between items-start"><span class="text-[11.5px] font-bold uppercase bg-white/20 px-2.5 py-0.5 rounded">' + esc(v.typeLabel) + '</span>' +
          '<button type="button" aria-label="Fermer" onclick="closeModal()" class="p-2 rounded-full bg-black/20 text-white"><i data-lucide="x" class="w-4 h-4"></i></button></div>' +
          '<h2 class="text-base font-extrabold mt-2">' + esc(v.title) + '</h2><p class="text-[13px] text-white/90 mt-1">' + esc(v.subtitle) + '</p></div>' +
        '<div class="space-y-1.5"><h3 class="text-[11.5px] font-extrabold text-xamle-green uppercase">Présentation</h3><p class="text-[13px] text-slate-700 leading-relaxed">' + esc(v.desc) + '</p></div>' +
        '<div class="p-3 rounded-xl bg-xamle-blueLight/70 border border-xamle-blue/25 space-y-1"><h3 class="text-[13px] font-bold text-xamle-blue">Offre</h3><p class="text-[13px]">' + esc(v.offer) + '</p></div>' +
        '<label class="block"><span class="field-label">Message au partenaire</span><textarea rows="3" class="field-sm">Bonjour, ' + esc(appState.orgName || P.name) + ' souhaite entrer en contact concernant votre offre.</textarea></label>' +
        '<button type="button" onclick="closeModal(); showToast(\'Message envoyé (simulation).\')" class="btn-primary w-full !min-h-[48px]">' + esc(v.cta) + '</button>' +
      '</div>'
    );
  }

  /* ---------------------------------------------------------------
   * Mode simple (version lite) : pour ceux qui lisent peu.
   * Grandes images, un bouton Écouter partout, pas de listes à lire.
   * --------------------------------------------------------------- */
  function isSimple() { return appState.mode === 'SIMPLE' && appState.userRole === 'PRODUCTEUR'; }
  function setMode(m) {
    var first = !appState.mode;
    stopAudio(); appState.mode = m; appState.simpleSell = null; appState.simpleView = null; saveNow();
    updateModeLabel();
    switchTab('accueil');
    if (!first) showToast(m === 'SIMPLE' ? 'Mode écoute activé.' : 'Mode lecture activé.');
  }
  function toggleMode() { setMode(isSimple() ? 'COMPLET' : 'SIMPLE'); }
  function updateModeLabel() {
    var el = $('mode-toggle');
    if (el) el.textContent = isSimple() ? 'Mode lecture' : 'Mode écoute';
  }

  function bigChoice(onclick, icon, color, label, audioId) {
    return '<div class="relative"><button type="button" onclick="' + onclick + '" class="w-full flex items-center gap-4 p-4 pr-16 rounded-3xl bg-white border-2 border-slate-200 hover:border-xamle-green text-left transition">' +
      '<span class="w-16 h-16 rounded-2xl ' + color + ' flex items-center justify-center shrink-0"><i data-lucide="' + icon + '" class="w-9 h-9"></i></span>' +
      '<span class="text-[17px] font-extrabold leading-tight">' + label + '</span></button>' +
      '<span class="absolute right-3 top-1/2 -translate-y-1/2">' + sayBtn(audioId) + '</span></div>';
  }

  function renderModeChoice() {
    $('main-content').innerHTML =
      '<div class="space-y-4 pt-2">' +
        '<div class="flex items-center gap-3">' + avatar('w-11 h-11') + '<h1 class="flex-1 text-[20px] font-extrabold leading-tight">Bienvenue, ' + esc(P.firstName) + '</h1>' + sayBtn('mode-choix') + '</div>' +
        '<div class="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-white border border-slate-200"><span class="flex items-center gap-2 text-[13px] font-bold"><i data-lucide="languages" class="w-5 h-5 text-xamle-green"></i>Langue de la voix</span>' + audioToggle() + '</div>' +
        bigChoice("setMode('COMPLET')", 'book-open', 'bg-xamle-blueLight text-xamle-blue', 'Je lis bien', 'mode-lire') +
        bigChoice("setMode('SIMPLE')", 'ear', 'bg-amber-100 text-amber-800', 'Je préfère écouter', 'mode-ecouter') +
        '<p class="text-[12px] text-slate-500 text-center">Vous pourrez changer dans votre profil.</p>' +
      '</div>';
  }

  // Tuile photo de l'accueil simple
  function simpleTile(onclick, img, icon, label, audioId, badge) {
    return '<div class="relative rounded-3xl overflow-hidden bg-white border-2 border-slate-200 shadow-sm min-h-0 flex">' +
      '<button type="button" onclick="' + onclick + '" class="flex flex-col w-full text-left">' +
        '<span class="block relative flex-1 min-h-[96px]"><img src="assets/img/' + img + '.jpg?v=20261217a" alt="" class="absolute inset-0 w-full h-full object-cover"></span>' +
        '<span class="block px-3 pt-3 pb-3 h-[88px] shrink-0 overflow-hidden"><span class="block text-[17px] font-extrabold leading-tight">' + label + '</span>' + (badge || '') + '</span>' +
      '</button><span class="absolute right-2 top-2">' + sayBtn(audioId) + '</span></div>';
  }

  function renderSimpleHome() {
    if (appState.simpleSell) return renderSell();
    var v = appState.simpleView;
    if (v === 'offres') { if (isSimple()) { appState.simpleView = 'marche'; appState.marketTab = 'mes'; return renderMarket(); } return renderMyOffers(); }
    if (v === 'marche') return renderMarket();
    if (v === 'dossier') return renderMyFolder();
    if (v === 'aide') return renderAide();
    if (v === 'aide-form') return renderAideForm();
    if (v === 'picto') return renderPicto();
    var ds = dossierState(), d = appState.dossier;
    var mine = (appState.publishedProducts || []).length;
    var nbAides = (appState.aides || []).length;
    // Tant que la formalisation n'est pas terminée : « Me formaliser » ; ensuite : « Mon dossier »
    var first = isFormalized()
      ? simpleTile('openMyFolder()', 'formalisation', 'folder-open', 'Mes documents', 'h-dossier', '<span class="pill bg-xamle-greenPale text-xamle-green mt-1">Formalisé ✓</span>')
      : simpleTile('openDossier()', 'formalisation', 'file-check-2', 'Me formaliser', 'h-formaliser',
          ds === 'NEW' || (ds === 'DRAFT' && !d.parcours && dossierPristine(d)) ? '<span class="block text-[12px] text-slate-500 mt-0.5">Pas encore commencé</span>'
          : ds === 'SENT' && d.parcours === 'EXISTANT' ? '<span class="pill bg-xamle-blueLight text-xamle-blue mt-1">Papiers en vérification</span>'
          : ds === 'DRAFT' && d.parcours === 'EXISTANT' ? '<span class="pill bg-amber-100 text-amber-900 mt-1">Papiers à envoyer</span>'
          : ds === 'DRAFT' ? '<span class="pill bg-amber-100 text-amber-900 mt-1">Étape ' + d.step + ' sur 4</span>'
          : '<span class="pill bg-xamle-blueLight text-xamle-blue mt-1">Dossier en cours</span>');
    $('main-content').innerHTML =
      '<div class="flex flex-col gap-3 h-full min-h-[520px]">' +
        '<div class="flex items-center gap-2.5">' + avatar('w-11 h-11') + '<h1 class="flex-1 text-[19px] font-extrabold leading-tight">Dalal ak jàmm, ' + esc(P.firstName) + '</h1>' +
          '<button type="button" onclick="openPicto()" aria-label="Que veulent dire les images ?" class="w-10 h-10 rounded-full bg-white border-2 border-slate-200 text-xamle-green flex items-center justify-center shrink-0"><i data-lucide="circle-help" class="w-6 h-6"></i></button></div>' +
        '<div class="flex-1 min-h-0 grid grid-cols-2 grid-rows-2 gap-3">' +
          first +
          simpleTile('openMarket()', 'b2b', 'shopping-basket', 'Marché', 'h-vendre', pendingReceived().length ? '<span class="pill bg-red-600 text-white mt-1">' + pendingReceived().length + ' demande' + (pendingReceived().length > 1 ? 's' : '') + ' d\'acheteur</span>' : mine ? '<span class="pill bg-xamle-greenPale text-xamle-green mt-1">' + mine + ' offre' + (mine > 1 ? 's' : '') + ' en ligne</span>' : '') +
          simpleTile('openAide()', 'opportunites', 'compass', 'Orientation', 'h-aide', nbAides ? '<span class="pill bg-amber-100 text-amber-900 mt-1">' + nbAides + ' demande' + (nbAides > 1 ? 's' : '') + '</span>' : '<span class="block text-[12px] text-slate-500 mt-0.5">Appels à candidature</span>') +
          simpleTile('callAdvisor()', 'assistance', 'headset', 'Mon conseiller', 'h-conseiller') +
        '</div>' +
      '</div>';
  }
  function simpleBack(title, audioId) {
    return '<div class="flex items-center gap-2"><button type="button" onclick="closeSimpleView()" aria-label="Retour" class="p-2 -ml-2 rounded-full"><i data-lucide="chevron-left" class="w-5 h-5"></i></button>' +
      '<h1 class="flex-1 text-[17px] font-extrabold">' + title + '</h1>' + (audioId ? sayBtn(audioId) : '') + '</div>';
  }
  // Retour : on revient à l'écran d'où l'on vient (ex. Mon dossier → Orientation → retour à Mon dossier)
  function openSimpleView(v) {
    stopAudio();
    if (!appState.simpleView) appState.viewStack = [];
    var st = appState.viewStack || (appState.viewStack = []), cur = appState.simpleView, i = st.indexOf(v);
    if (i !== -1) st.length = i;                       // déjà dans l'historique : on y revient
    else if (cur && cur !== v && !appState.simpleSell) st.push(cur);
    if (st.length > 6) st.splice(0, st.length - 6);
    appState.simpleView = v; $('main-content').scrollTop = 0; renderSimpleHome(); afterRender();
  }
  function closeSimpleView() {
    stopAudio();
    var prev = (appState.viewStack || []).pop();
    if (prev) {
      appState.simpleView = prev; $('main-content').scrollTop = 0;
      if (prev === 'marche') { renderMarket(); afterRender(); return; }
      renderSimpleHome(); afterRender(); return;
    }
    appState.viewStack = []; appState.simpleView = null; switchTab('accueil');
  }



  /* ---------- Guide des images (pictogrammes) : texte + audio ---------- */
  var PICTOS = [
    { titre: 'Les boutons', items: [
      ['volume-2', 'bg-amber-300 text-xamle-text', 'Écouter', 'Le bouton jaune avec le haut-parleur : touchez-le pour écouter le texte à voix haute.'],
      ['chevron-left', 'bg-slate-100 text-slate-700', 'Retour', 'La flèche vers la gauche : revenir à l\'écran d\'avant.'],
      ['x', 'bg-slate-100 text-slate-700', 'Fermer', 'La croix : fermer la fenêtre.'],
      ['arrow-right', 'bg-xamle-green text-white', 'Suivant', 'Le bouton vert qui brille : c\'est le prochain bouton à toucher.'],
      ['camera', 'bg-xamle-green text-white', 'Photo', 'L\'appareil photo : prendre une photo avec le téléphone.'],
      ['plus', 'bg-xamle-green text-white', 'Ajouter, vendre', 'Le plus : ajouter quelque chose, par exemple mettre un produit en vente.'],
      ['send', 'bg-xamle-green text-white', 'Envoyer', 'L\'avion en papier : envoyer votre dossier ou votre demande.'],
      ['trash-2', 'bg-slate-100 text-slate-700', 'Retirer', 'La poubelle : enlever ou supprimer.'],
      ['copy', 'bg-slate-100 text-slate-700', 'Copier', 'Les deux feuilles : copier un numéro pour le coller ailleurs.'],
      ['eye', 'bg-slate-100 text-slate-700', 'Voir', 'L\'œil : regarder un document.']
    ] },
    { titre: 'Parler avec quelqu\'un', items: [
      ['headset', 'bg-xamle-greenPale text-xamle-green', 'Conseiller', 'Le casque : votre conseiller XAMLE AGRI, qui peut vous aider.'],
      ['phone', 'bg-xamle-greenPale text-xamle-green', 'Appeler', 'Le téléphone : appeler la personne.'],
      ['message-circle', 'bg-[#25D366] text-white', 'WhatsApp', 'La bulle verte : envoyer un message WhatsApp.'],
      ['bell', 'bg-slate-100 text-slate-700', 'Messages de l\'appli', 'La cloche : les nouvelles de votre dossier et de vos demandes. Un point bleu veut dire qu\'il y a du nouveau.'],
      ['user-round', 'bg-slate-100 text-slate-700', 'Mon profil', 'Le bonhomme, ou votre photo, en haut à droite : votre profil.']
    ] },
    { titre: 'Le marché', items: [
      ['store', 'bg-xamle-green text-white', 'Achats', 'La boutique : les produits que les autres vendeurs proposent, pour acheter.'],
      ['package', 'bg-xamle-blue text-white', 'Ventes', 'Le colis : les produits que vous vendez.'],
      ['hand', 'bg-xamle-green text-white', 'Je suis intéressé', 'La main levée : dire au vendeur que vous voulez acheter son produit.']
    ] },
    { titre: 'Les papiers', items: [
      ['id-card', 'bg-xamle-greenPale text-xamle-green', 'Carte d\'identité ou carte', 'La petite carte avec une personne : une carte d\'identité ou une carte professionnelle.'],
      ['hash', 'bg-xamle-greenPale text-xamle-green', 'NINEA', 'Le dièse : le numéro NINEA de votre structure.'],
      ['landmark', 'bg-xamle-greenPale text-xamle-green', 'RCCM', 'Le bâtiment avec des colonnes : le registre du commerce, le RCCM.'],
      ['house', 'bg-xamle-greenPale text-xamle-green', 'Certificat de résidence', 'La maison : le papier qui dit où vous habitez.'],
      ['scale', 'bg-xamle-greenPale text-xamle-green', 'Casier judiciaire', 'La balance : l\'extrait de casier judiciaire, à demander au tribunal.'],
      ['receipt', 'bg-xamle-greenPale text-xamle-green', 'Reçu', 'Le ticket : un reçu de paiement.'],
      ['stamp', 'bg-xamle-greenPale text-xamle-green', 'Timbre fiscal', 'Le tampon : le timbre fiscal, à acheter et à coller sur le dossier.']
    ] },
    { titre: 'Où en êtes-vous ?', items: [
      ['badge-check', 'bg-xamle-greenPale text-xamle-green', 'Validé', 'La coche verte : c\'est fait, c\'est validé.'],
      ['clock', 'bg-amber-100 text-amber-900', 'En cours', 'La pendule ou l\'étiquette jaune : c\'est en cours, il faut attendre.'],
      ['circle-alert', 'bg-red-50 text-red-700', 'Attention', 'Le point d\'exclamation ou l\'étiquette rouge : il y a quelque chose à faire ou à corriger.']
    ] }
  ];
  AUDIO_TEXTS['pi-titre'] = 'Ce que veulent dire les images. Touchez le haut-parleur jaune à côté d\'une image pour l\'écouter.';
  PICTOS.forEach(function (g) { g.items.forEach(function (it) { AUDIO_TEXTS['pi-' + it[0]] = it[2] + '. ' + it[3]; }); });
  function openPicto() { openSimpleView('picto'); }
  function renderPicto() {
    $('main-content').innerHTML = '<div class="space-y-3.5">' + simpleBack('Que veulent dire les images ?', 'pi-titre') +
      PICTOS.map(function (g) {
        return '<div class="card space-y-2"><h2 class="text-[15px] font-extrabold">' + g.titre + '</h2>' +
          g.items.map(function (it) {
            return '<div class="flex items-center gap-3 py-1.5">' +
              '<span class="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ' + it[1] + '"><i data-lucide="' + it[0] + '" class="w-6 h-6"></i></span>' +
              '<span class="flex-1 min-w-0"><span class="block text-[14px] font-bold">' + it[2] + '</span><span class="block text-[12.5px] text-slate-600 leading-snug">' + it[3] + '</span></span>' +
              miniSayBtn('pi-' + it[0]) + '</div>';
          }).join('') + '</div>';
      }).join('') + '</div>';
  }
  function pictoLink() {
    return '<button type="button" onclick="openPicto()" class="w-full flex items-center justify-center gap-2 py-2.5 rounded-2xl border-2 border-dashed border-slate-300 text-[13px] font-bold text-slate-600"><i data-lucide="circle-help" class="w-5 h-5 text-xamle-green"></i>Que veulent dire les images ?</button>';
  }

  /* ---------- Mes cartes (carte professionnelle, commerçant, import-export) ---------- */
  var CARTES = [
    { id: 'commercant', step: 1, icon: 'store', title: 'Carte de commerçant',
      desc: 'Pour vendre vos produits en toute règle, sur les marchés, en gros et aux entreprises.',
      avant: [['landmark', 'Être inscrit au registre du commerce (RCCM)'], ['hash', 'Avoir son NINEA']],
      pieces: [['id-card', 'Copie de la carte d\'identité'], ['house', 'Certificat de résidence'], ['scale', 'Extrait de casier judiciaire']],
      ou: 'Chambre de commerce de votre région (Thiès, Kaolack, Saint-Louis…).' },
    { id: 'importexport', step: 2, needs: 'commercant', icon: 'ship', title: 'Carte import-export',
      desc: 'Pour vendre vos produits à l\'étranger ou faire venir du matériel et des intrants. Elle facilite le passage en douane.',
      avant: [['store', 'Avoir la carte de commerçant']],
      pieces: [['hash', 'Photocopie du NINEA'], ['store', 'Copie certifiée conforme de la carte de commerçant'], ['id-card', 'Copie certifiée conforme de la carte d\'identité (ou passeport, ou permis) du gérant'], ['camera', 'Photo d\'identité du gérant (pour un GIE ou une société)'], ['receipt', 'Reçu de paiement au COSEC (Conseil sénégalais des chargeurs)'], ['stamp', 'Timbre fiscal']],
      ou: 'Formulaire à retirer à la Chambre de commerce, dossier à déposer au service régional du commerce ou à la Direction du commerce intérieur (Dakar). Environ 1 mois.' },
    { id: 'pro', icon: 'id-card', title: 'Carte professionnelle',
      desc: 'Carte qui montre votre métier (producteur, éleveur, transformateur…). [Type de carte à préciser par l\'équipe XAMLE AGRI : carte de membre d\'une organisation de producteurs, d\'une interprofession…]' }
  ];
  function carteState(id) { var c = appState.cartes || (appState.cartes = {}); return c[id] || (c[id] = {}); }
  function myCardsBlock() {
    return '<div class="card space-y-2"><div class="flex items-center gap-2"><h2 class="flex-1 flex items-center gap-2 text-[15px] font-bold"><i data-lucide="id-card" class="w-5 h-5 text-xamle-green"></i>Mes cartes</h2>' + sayBtn('mc-titre') + '</div>' +
      carteChain() +
      CARTES.map(function (k) {
        var st = carteState(k.id);
        var pill = st.photo ? '<span class="pill bg-xamle-greenPale text-xamle-green">Ajoutée ✓</span>'
          : st.demande ? '<span class="pill bg-amber-100 text-amber-900">Demande en cours</span>'
          : k.needs && !carteOk(k.needs) ? '<span class="pill bg-slate-100 text-slate-500">Après l\'étape 1</span>'
          : '<span class="pill bg-slate-100 text-slate-600">À obtenir</span>';
        return '<div class="flex items-center gap-1.5"><button type="button" onclick="openCarte(\'' + k.id + '\')" class="track-row flex-1 min-w-0 text-left">' +
          (st.photo ? '<img src="' + st.photo + '" alt="" class="w-11 h-8 rounded-md object-cover shrink-0 border border-slate-200">'
            : '<span class="track-icon bg-xamle-greenPale text-xamle-green"><i data-lucide="' + k.icon + '" class="w-4 h-4"></i></span>') +
          '<span class="flex-1 min-w-0"><span class="block text-[13px] font-bold">' + (k.step ? k.step + '. ' : '') + k.title + '</span></span>' + pill + '</button>' + miniSayBtn('carte-' + k.id) + '</div>';
      }).join('') +
      '<p class="text-[11.5px] text-slate-500">Vous avez déjà une carte ? Ajoutez sa photo pour l\'avoir toujours sur vous.</p>' + pictoLink() + '</div>';
  }
  function carteOk(id) { var st = carteState(id); return !!(st.photo || st.demande); }
  function carteChain() {
    var step = function (txt, done) { return '<span class="px-2 py-1 rounded-lg ' + (done ? 'bg-xamle-greenPale text-xamle-green' : 'bg-slate-100 text-slate-600') + ' font-bold">' + txt + '</span>'; };
    var arrow = '<i data-lucide="chevron-right" class="w-4 h-4 text-slate-400 shrink-0"></i>';
    return '<div class="flex flex-wrap items-center gap-1 text-[11.5px]">' + step('RCCM + NINEA', isFormalized()) + arrow + step('1. Commerçant', !!carteState('commercant').photo) + arrow + step('2. Import-export', !!carteState('importexport').photo) + '</div>';
  }
  function openCarte(id) {
    var k = CARTES.filter(function (x) { return x.id === id; })[0]; if (!k) return;
    var st = carteState(id);
    openModal('<div class="space-y-3.5"><div class="flex items-center justify-between gap-2"><h2 class="flex-1 flex items-center gap-2 text-[17px] font-extrabold"><i data-lucide="' + k.icon + '" class="w-5 h-5 text-xamle-green"></i>' + k.title + '</h2>' + sayBtn('carte-' + id) + closeBtn() + '</div>' +
      (st.photo ? '<img src="' + st.photo + '" alt="' + k.title + '" class="w-full rounded-2xl border border-slate-200">' : '<p class="text-[14px] text-slate-700">' + k.desc + '</p>') +
      (!st.photo && k.needs && !carteOk(k.needs) ? '<p class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[13px]"><b>D\'abord :</b> obtenez la carte de commerçant. Elle est demandée dans le dossier.</p>' : '') +
      (!st.photo && k.pieces ? carteSteps(k) : '') +
      (st.demande && !st.photo ? '<p class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[13px]"><b>Demande en cours</b> depuis le ' + new Date(st.demande).toLocaleDateString('fr-FR') + '. Votre conseiller vous accompagne.</p>' : '') +
      '<label class="w-full flex items-center justify-center gap-2.5 min-h-[56px] rounded-2xl bg-xamle-green text-white text-[16px] font-extrabold cursor-pointer"><i data-lucide="camera" class="w-6 h-6"></i>' + (st.photo ? 'Changer la photo' : 'J\'ai déjà cette carte') +
        '<input type="file" accept="image/*" capture="environment" class="sr-only" onchange="carteFile(this, \'' + id + '\')"></label>' +
      (st.photo ? '<button type="button" onclick="carteRemove(\'' + id + '\')" class="w-full py-2.5 text-[13px] font-bold text-slate-500 underline">Retirer la photo</button>'
        : '<button type="button" onclick="carteAsk(\'' + id + '\')" class="w-full flex items-center justify-center gap-2.5 min-h-[56px] rounded-2xl border-2 border-xamle-green text-xamle-green text-[16px] font-extrabold"><i data-lucide="headset" class="w-6 h-6"></i>' + (st.demande ? 'Relancer mon conseiller' : 'Obtenir avec mon conseiller') + '</button>') +
      '<p class="text-[11.5px] text-slate-500">' + (k.pieces ? 'Informations à confirmer auprès de la Chambre de commerce : les pièces et les frais peuvent changer.' : '') + ' La photo reste sur votre téléphone.</p></div>');
    if (vocalMode()) setTimeout(function () { speak('carte-' + id); }, 250);
  }
  function carteSteps(k) {
    var list = function (arr) { return arr.map(function (t) {
      var ic = Array.isArray(t) ? t[0] : 'check', tx = Array.isArray(t) ? t[1] : t;
      return '<li class="flex items-center gap-2.5"><span class="w-9 h-9 rounded-xl bg-xamle-greenPale text-xamle-green flex items-center justify-center shrink-0"><i data-lucide="' + ic + '" class="w-5 h-5"></i></span><span>' + tx + '</span></li>'; }).join(''); };
    return '<div class="space-y-2.5 text-[13px]">' +
      '<div><p class="font-extrabold mb-1">Avant de commencer</p><ul class="space-y-1.5">' + list(k.avant) + '</ul></div>' +
      '<div><p class="font-extrabold mb-1">Pièces à préparer</p><ul class="space-y-1.5">' + list(k.pieces) + '</ul></div>' +
      '<div><p class="font-extrabold mb-1">Où aller</p><p class="text-slate-700">' + k.ou + '</p></div></div>';
  }
  function carteFile(input, id) {
    var f = input.files && input.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      shrinkPhoto(r.result, 1000, 0.72).then(function (ph) {
        if (!ph) return showToast('Photo illisible, réessayez.');
        carteState(id).photo = ph; saveNow(); closeModal(); renderMyFolder(); afterRender();
        showToast('Carte ajoutée à vos documents.'); if (vocalMode()) speak('carte-ajoutee');
      });
    };
    r.readAsDataURL(f);
  }
  function carteRemove(id) { delete carteState(id).photo; saveNow(); closeModal(); renderMyFolder(); afterRender(); }
  function carteAsk(id) {
    var st = carteState(id); if (!st.demande) st.demande = new Date().toISOString();
    saveNow(); closeModal(); renderMyFolder(); afterRender(); callAdvisor();
  }

  /* ---------- Mon dossier (après la formalisation) ---------- */
  var SAE_ICONS = { FORMALISATION: 'landmark', FINANCEMENT: 'hand-coins', ENCADREMENT: 'graduation-cap', NORMES_EXPORT: 'ship', FONCIER_IMPOTS: 'map' };
  var SAE_COLORS = { FORMALISATION: 'bg-xamle-blueLight text-xamle-blue', FINANCEMENT: 'bg-amber-100 text-amber-800', ENCADREMENT: 'bg-xamle-greenPale text-xamle-green', NORMES_EXPORT: 'bg-sky-100 text-sky-800', FONCIER_IMPOTS: 'bg-orange-100 text-orange-800' };
  var SAE_LOGOS = {
    'APIX': 'https://investinsenegal.sn/wp-content/uploads/2024/01/APIX_New-LOGO.svg',
    'DER/FJ': 'https://www.der.sn/wp-content/uploads/2023/04/Logo-DERFJ.png',
    'ASEPEX': 'https://www.asepex.sn/wp-content/uploads/2024/10/logo_asepex.png',
    'ITA': 'https://ita.sn/wp-content/uploads/2025/07/itaPlan-de-travail-1.png',
    'SEMIG': 'https://www.semig.sn/wp-content/uploads/2023/05/LOGO-SEMIG-AUTHENTIQUE.png',
    'ANIDA': 'https://www.anida.sn/wp-content/uploads/2025/10/Logo-Horizontal-Jpeg.jpg',
    'FNDASP': 'https://fndasp.sn/wp-content/uploads/2024/05/LOGO_FNDASP-242x300.png',
    'BMN': 'https://www.bmn.sn/wp-content/uploads/2022/04/Logo_bureau_mise-a-niveau-mini-1.png',
    'DGID / DOUANES': 'https://www.dgid.sn/assets/logos/logo-dgid-officiel.png',
    'ANA': 'https://www.ana.sn/wp-content/uploads/2026/07/cropped-Logo-ANA-scaled-1-150x150-1.png',
    'UNAPPP': 'https://ppp.gouv.sn/sites/default/files/Logo%20UNAPPP-siteweb_Plan%20de%20travail%201.png',
    'Sénégal Numérique': 'https://senegalnumeriquesa.sn/sites/default/files/Images/logo-senum.png',
    // Logos fournis par l'équipe (hébergés avec l'application)
    'FONGIP': 'assets/img/sae/fongip.png',
    'ASN': 'assets/img/sae/asn.png',
    'DPME': 'assets/img/sae/dpme.png',
    'ADEPME': 'assets/img/sae/adepme.png',
    'ONFP': 'assets/img/sae/onfp.png',
    'PLASEPRI': 'assets/img/sae/plasepri.png',
    'FONSTAB': 'assets/img/sae/fonstab.png',
    'fondstap': 'assets/img/sae/fonstab.png'
  };
  function saeLogo(sa) { return SAE_LOGOS[sa.acronym] || SAE_LOGOS[sa.id] || ''; }
  // Logo officiel si disponible, sinon (ou si le lien casse) l'icône colorée habituelle.
  function saeBadge(sa, box) {
    var col = SAE_COLORS[sa.category] || 'bg-xamle-greenPale text-xamle-green';
    var icon = '<i data-lucide="' + (SAE_ICONS[sa.category] || 'building-2') + '" class="w-6 h-6"></i>';
    var fb = '<span class="' + box + ' rounded-xl flex items-center justify-center shrink-0 ' + col + '">' + icon + '</span>';
    var u = saeLogo(sa);
    if (!u) return fb;
    return '<span class="' + box + ' rounded-xl flex items-center justify-center shrink-0 bg-white border border-slate-200 p-1 overflow-hidden" data-fb="' + esc(fb) + '">' +
      '<img src="' + u + '" alt="Logo ' + esc(sa.acronym) + '" loading="lazy" referrerpolicy="no-referrer" class="max-w-full max-h-full object-contain" onerror="saeLogoFail(this)"></span>';
  }
  function saeLogoFail(img) {
    var box = img.parentNode; if (!box || !box.dataset.fb) return;
    box.outerHTML = box.dataset.fb;
    if (window.lucide) lucide.createIcons();
  }
  var OPP_ICONS = { Subvention: 'hand-coins', Programme: 'sprout', Concours: 'trophy', Incubation: 'graduation-cap', Formation: 'graduation-cap', Prêt: 'landmark' };
  function openMyFolder() { openSimpleView('dossier'); }
  function renderMyFolder() {
    var d = appState.dossier;
    if (!isFormalized()) { appState.simpleView = null; return openDossier(); }
    var st = STATUTS[d.membresCat] || STATUTS.SEUL;
    $('main-content').innerHTML = '<div class="space-y-3.5">' + simpleBack('Mes documents', 'md-titre') +
      '<div class="p-3.5 rounded-2xl bg-xamle-green text-white flex items-center gap-3">' +
        (P.logo ? '<span class="w-14 h-14 rounded-xl bg-white p-1 flex items-center justify-center shrink-0"><img src="' + P.logo + '" alt="Logo" class="max-w-full max-h-full object-contain"></span>'
          : P.photo ? '<img src="' + P.photo + '" alt="" class="w-14 h-14 rounded-full object-cover shrink-0 ring-2 ring-white/60">'
          : '<span class="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center shrink-0"><i data-lucide="badge-check" class="w-7 h-7"></i></span>') +
        '<span class="flex-1 min-w-0"><span class="block text-[16px] font-extrabold leading-tight">' + esc(d.nom) + '</span><span class="flex items-center gap-1 text-[12.5px] opacity-90"><i data-lucide="badge-check" class="w-4 h-4"></i>' + esc(st.nom) + ' · formalisé</span></span>' + (P.logo && P.photo ? '<img src="' + P.photo + '" alt="" class="w-11 h-11 rounded-full object-cover shrink-0 ring-2 ring-white/60">' : '') + '</div>' +
      numbersCard(d) +
      (d.parcours === 'EXISTANT' ? verifPapersCard(d) : '<div class="card space-y-2"><h2 class="flex items-center gap-2 text-[15px] font-bold"><i data-lucide="files" class="w-5 h-5 text-xamle-green"></i>Mes attestations</h2>' +
        docList(d).map(function (doc) {
          return '<button type="button" onclick="openSpecimen(\'' + doc.id + '\')" class="track-row w-full text-left">' +
            '<span class="track-icon bg-xamle-greenPale text-xamle-green"><i data-lucide="' + (doc.icon || 'file-text') + '" class="w-4 h-4"></i></span>' +
            '<span class="flex-1 min-w-0"><span class="block text-[13px] font-bold">' + doc.title + '</span></span><i data-lucide="eye" class="w-5 h-5 text-xamle-green shrink-0"></i></button>';
        }).join('') + '</div>') +
      myCardsBlock() +
      '<div class="card space-y-2.5"><h2 class="flex items-center gap-2 text-[15px] font-bold"><i data-lucide="building-2" class="w-5 h-5 text-xamle-green"></i>Structures d\'accompagnement (SAE)</h2>' +
        '<div class="grid grid-cols-3 gap-2">' + saeData.map(function (sa) {
          return '<button type="button" onclick="openSae(\'' + sa.id + '\')" class="flex flex-col items-center gap-1.5 p-2 rounded-2xl border border-slate-200 bg-white hover:border-xamle-green">' +
            saeBadge(sa, 'w-full h-12') +
            '<span class="text-[11.5px] font-extrabold text-center leading-tight">' + esc(sa.acronym) + '</span></button>';
        }).join('') + '</div><p class="text-[10.5px] text-slate-500 leading-snug">Structures publiques d\'accompagnement — logos affichés à titre d\'information.</p></div>' +
      (function () {
        var nOpen = oppData.filter(function (o) { return o.status !== 'Clôturé'; }).length;
        return '<button type="button" onclick="openAide()" class="card w-full text-left flex items-center gap-3 hover:border-xamle-green">' +
          '<span class="w-12 h-12 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0"><i data-lucide="handshake" class="w-6 h-6"></i></span>' +
          '<span class="flex-1 min-w-0"><span class="block text-[15px] font-bold">Offres des partenaires (PTF)</span>' +
          '<span class="block text-[12.5px] text-slate-600">' + (nOpen ? nOpen + ' offre' + (nOpen > 1 ? 's' : '') + ' ouverte' + (nOpen > 1 ? 's' : '') + ' — demandez une aide dans Orientation' : 'Voir les aides dans Orientation') + '</span></span>' +
          '<i data-lucide="chevron-right" class="w-5 h-5 text-slate-400"></i></button>';
      })() +
    '</div>';
  }
  function openSae(id) {
    var sa = saeData.filter(function (x) { return x.id === id; })[0]; if (!sa) return;
    openModal('<div class="space-y-3"><div class="flex items-center gap-3">' + saeBadge(sa, (saeLogo(sa) ? 'w-24' : 'w-12') + ' h-12') +
      '<span class="flex-1"><span class="block text-[17px] font-extrabold">' + esc(sa.acronym) + '</span><span class="block text-[12px] text-slate-600">' + esc(sa.name) + '</span></span>' + closeBtn() + '</div>' +
      (sa.tag ? '<span class="pill bg-xamle-greenPale text-xamle-green">' + esc(sa.tag) + '</span>' : '') +
      '<p class="text-[13.5px]">' + esc(sa.desc) + '</p>' +
      (sa.eligibility ? '<p class="text-[12.5px] text-slate-600"><b>Pour qui :</b> ' + esc(sa.eligibility) + '</p>' : '') +
      (sa.contact ? '<p class="flex items-center gap-1.5 text-[12.5px] text-slate-600"><i data-lucide="map-pin" class="w-4 h-4"></i>' + esc(sa.contact) + '</p>' : '') +
      '<button type="button" onclick="closeModal(); callAdvisor()" class="btn-primary w-full gap-2"><i data-lucide="headset" class="w-5 h-5"></i>Être orienté par un conseiller</button></div>');
    icons();
  }
  function oppIcon(o) { return OPP_ICONS[o.type] || 'hand-coins'; }
  function oppCards() {
    var list = oppData.slice().sort(function (a, b) { return (a.status === 'Clôturé') - (b.status === 'Clôturé'); });
    return list.map(function (o) {
      var open = o.status !== 'Clôturé', alert = (appState.aideAlerts || {})[o.id];
      var say = o.title + '. ' + (o.org ? 'Proposé par ' + o.org + '. ' : '') + (o.amount ? 'Montant : ' + o.amount + '. ' : '') + (open ? (o.deadline ? 'Date limite : ' + o.deadline + '.' : '') : 'Cette offre est clôturée pour le moment.');
      return '<div class="p-3 rounded-2xl border ' + (open ? 'border-xamle-green/40 bg-white' : 'border-slate-200 bg-xamle-bg') + ' space-y-2">' +
        '<div class="flex items-start gap-3"><span class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ' + (open ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-500') + '"><i data-lucide="' + oppIcon(o) + '" class="w-6 h-6"></i></span>' +
          '<span class="flex-1 min-w-0"><span class="block text-[13.5px] font-bold leading-snug">' + esc(o.title) + '</span><span class="block text-[11.5px] text-slate-600">' + esc(o.org) + '</span>' +
          (o.amount ? '<span class="inline-flex items-center gap-1 mt-1 text-[12px] font-bold text-xamle-green"><i data-lucide="coins" class="w-3.5 h-3.5"></i>' + esc(o.amount) + '</span>' : '') + '</span>' + sayBtn('opp-' + o.id, say) + '</div>' +
        (open
          ? '<button type="button" onclick="startAide(\'' + o.id + '\')" class="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-xamle-green text-white font-bold text-[14px]"><i data-lucide="file-pen" class="w-5 h-5"></i>Faire ma demande</button>'
          : '<button type="button" onclick="toggleAideAlert(\'' + o.id + '\')" class="w-full inline-flex items-center justify-center gap-2 min-h-[40px] rounded-xl border ' + (alert ? 'border-xamle-green text-xamle-green bg-xamle-greenPale' : 'border-slate-300 text-slate-700 bg-white') + ' font-bold text-[13px]"><i data-lucide="' + (alert ? 'bell-ring' : 'bell') + '" class="w-4 h-4"></i>' + (alert ? 'Vous serez prévenu' : 'Clôturé · Me prévenir à la prochaine édition') + '</button>') +
      '</div>';
    }).join('');
  }
  function toggleAideAlert(id) {
    appState.aideAlerts = appState.aideAlerts || {};
    appState.aideAlerts[id] = !appState.aideAlerts[id];
    saveNow(); renderSimpleHome(); afterRender();
    if (appState.aideAlerts[id]) showToast('Vous serez prévenu à la prochaine édition.');
  }

  /* ---------- Une aide pour vous : formulaires de demande de subvention ---------- */
  var AIDE_STEPS = ['Demande reçue', 'Formulaire préparé par le conseiller', 'Relecture et signature avec vous', 'Dépôt auprès du partenaire', 'Réponse du partenaire'];
  var AIDE_STEP_ICONS = ['inbox', 'file-pen', 'signature', 'send', 'mail-check'];
  var AIDE_USAGES = [['MATERIEL', 'Matériel', 'wrench'], ['INTRANTS', 'Intrants, semences', 'sprout'], ['FORMATION', 'Formation', 'graduation-cap'], ['FONDS', 'Fonds de roulement', 'coins']];
  function openAide() { openSimpleView('aide'); }
  // Objet de l'appel à candidature (données de l'équipe ; repli sur assets/data.js)
  function oppObjet(o) { if (o.objet) return o.objet; var l = (X.opportunities || []).filter(function (x) { return x.id === o.id; })[0]; return (l && l.objet) || ''; }
  function goFormaliser() { stopAudio(); appState.simpleView = null; openDossier(); }
  function renderAide() {
    var aides = appState.aides || [];
    $('main-content').innerHTML = '<div class="space-y-3.5">' + simpleBack('Orientation', 'aide-titre') + formalNotice('aide') +
      '<div class="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex gap-3 items-center"><span class="w-11 h-11 rounded-xl bg-amber-300 text-xamle-text flex items-center justify-center shrink-0"><i data-lucide="headset" class="w-6 h-6"></i></span>' +
        '<span class="text-[13px] text-amber-950"><b>Service d\'assistance payant</b> : un conseiller remplit et dépose votre demande. Tarif : [à définir].</span></div>' +
      (aides.length ? '<div class="card space-y-2"><h2 class="flex items-center gap-2 text-[15px] font-bold"><i data-lucide="folder-clock" class="w-5 h-5 text-xamle-green"></i>Mes demandes</h2>' +
        aides.map(function (r) {
          var o = oppData.filter(function (x) { return x.id === r.oppId; })[0] || { title: 'Aide', type: '' };
          var done = r.step >= AIDE_STEPS.length;
          return '<button type="button" onclick="openAideRequest(\'' + r.id + '\')" class="track-row w-full text-left">' +
            '<span class="track-icon bg-amber-100 text-amber-800"><i data-lucide="' + oppIcon(o) + '" class="w-4 h-4"></i></span>' +
            '<span class="flex-1 min-w-0"><span class="block text-[13px] font-bold truncate">' + esc(o.title) + '</span><span class="block text-[11.5px] ' + (done ? 'text-xamle-green font-bold' : 'text-slate-500') + '">' + (done ? 'Réponse reçue' : AIDE_STEPS[Math.min(r.step, AIDE_STEPS.length - 1)]) + '</span></span>' +
            '<i data-lucide="chevron-right" class="w-5 h-5 text-slate-400"></i></button>';
        }).join('') + '</div>' : '') +
      '<div class="card space-y-2.5"><h2 class="flex items-center gap-2 text-[15px] font-bold"><i data-lucide="handshake" class="w-5 h-5 text-xamle-green"></i>Choisissez une aide</h2>' + oppCards() + '</div>' +
    '</div>';
  }
  function startAide(oppId) {
    if (formalGate('aide')) return;
    appState.aideDraft = { oppId: oppId, usage: '', consent: false };
    openSimpleView('aide-form');
  }
  function aideSet(k, v, rerender) { if (!appState.aideDraft) return; appState.aideDraft[k] = v; if (rerender) { renderAideForm(); afterRender(); } else saveState(); }
  function renderAideForm() {
    var dr = appState.aideDraft, o = dr && oppData.filter(function (x) { return x.id === dr.oppId; })[0];
    if (!o) { appState.simpleView = 'aide'; return renderAide(); }
    var d = appState.dossier || {}, n = isFormalized() ? dossierNumbers(d) : null;
    var act = ACTIVITES.filter(function (a) { return a[0] === (firstActivite(d) || (P.filieres || [])[0]); })[0];
    $('main-content').innerHTML = '<div class="space-y-3.5">' +
      '<div class="flex items-center gap-2"><button type="button" onclick="openSimpleView(\'aide\')" aria-label="Retour" class="p-2 -ml-2 rounded-full"><i data-lucide="chevron-left" class="w-5 h-5"></i></button><h1 class="flex-1 text-[17px] font-extrabold">Ma demande</h1>' + audioToggle() + '</div>' +
      '<div class="p-3 rounded-2xl bg-white border-2 border-amber-200 flex gap-3 items-center"><span class="w-11 h-11 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0"><i data-lucide="' + oppIcon(o) + '" class="w-6 h-6"></i></span>' +
        '<span class="min-w-0"><span class="block text-[13.5px] font-bold leading-snug">' + esc(o.title) + '</span><span class="block text-[11.5px] text-slate-600">' + esc(o.org) + '</span></span></div>' +
      '<div class="card space-y-2.5">' + qTitle('clipboard-check', 'Vos informations (déjà remplies)', null) +
        '<div class="grid grid-cols-2 gap-2">' +
          recapTile('user-round', 'Demandeur', d.nom || P.name) + recapTile('hash', 'NINEA', n ? n.ninea : 'En cours', !n) +
          recapTile(act ? act[1] : 'sprout', 'Activité', d.activite || (P.filieres || [])[0] || '—') + recapTile('map-pin', 'Lieu', d.commune || P.region) +
        '</div></div>' +
      '<div class="card space-y-2.5">' + qTitle('target', 'Objet', 'aide-objet') +
        '<p class="text-[14px] font-semibold leading-snug">' + esc(oppObjet(o) || '[Objet à reprendre de l\'appel à candidature]') + '</p>' +
        '<p class="flex items-center gap-1.5 text-[11.5px] text-slate-500"><i data-lucide="megaphone" class="w-4 h-4"></i>Indiqué dans l\'appel à candidature</p></div>' +
      '<div class="card space-y-2.5">' + qTitle('signature', 'Votre accord', null) +
        consentBox('consent', dr.consent, 'shield-check', 'J\'autorise XAMLE AGRI à remplir et déposer en mon nom cette demande de subvention auprès de « ' + esc(o.org) + ' », et à lui transmettre mes informations pour cette seule demande, conformément à la loi n° 2008-12 du 25 janvier 2008 sur la protection des données à caractère personnel.', 'aideSet') +
        dataRightsDetails() + '</div>' +
      '<button type="button" onclick="sendAide()" class="btn-primary w-full gap-2"><i data-lucide="send" class="w-5 h-5"></i>Envoyer au conseiller</button>' +
    '</div>';
  }
  function sendAide() {
    var dr = appState.aideDraft; if (!dr) return;
    if (!dr.consent) return showToast('Cochez la case « Votre accord ».');
    appState.aides = [{ id: 'aide-' + Date.now(), oppId: dr.oppId, usage: dr.usage, date: new Date().toISOString(), step: 1 }].concat(appState.aides || []);
    appState.aideDraft = null; saveNow(); syncAides();
    openSimpleView('aide');
    showToast('Demande envoyée ! Le conseiller vous appelle.');
    speak('aide-envoye');
  }
  // Envoi des demandes d'aide à la base et suivi des étapes faites par le conseiller
  var aideSending = false;
  function aidePayload(r) {
    var o = oppData.filter(function (x) { return x.id === r.oppId; })[0] || {}, d = appState.dossier || {};
    return { opp_id: r.oppId, opp_titre: o.title || 'Aide', opp_org: o.org || '', usage: r.usage || oppObjet(o) || '',
      nom: P.name || '', telephone: P.phone || '', region: P.region || '', structure: d.nom || appState.orgName || P.org || '',
      activite: d.activite || (P.filieres || []).join(', '), dossier_numero: (d.remote && d.remote.numero) || '',
      consentement: { accord: true, date: r.date } };
  }
  function syncAides() {
    if (aideSending || !remoteOk() || !window.XamleRemote.submitAide) return;
    var r = (appState.aides || []).filter(function (x) { return !x.remote; })[0]; if (!r) return;
    aideSending = true;
    window.XamleRemote.submitAide(aidePayload(r)).then(function (res) {
      aideSending = false; r.remote = { id: res.id, numero: res.numero, jeton: res.jeton }; r.remoteErr = false;
      saveNow(); if (appState.simpleView === 'aide') { renderSimpleHome(); afterRender(); }
      showToast('Demande d\'aide n° ' + res.numero + ' reçue par XAMLE AGRI.');
      notify('aide', 'Demande d\'aide reçue', 'Votre demande n° ' + res.numero + ' est arrivée chez XAMLE AGRI.', 'aide', 'aide:' + r.id);
    }).catch(function (e) { aideSending = false; r.remoteErr = true; saveNow(); console.warn('[XAMLE] Envoi de la demande d\'aide différé :', e.message); });
  }
  function pollAides() {
    if (!remoteOk() || !window.XamleRemote.followAides || document.hidden) return;
    var list = (appState.aides || []).filter(function (x) { return x.remote && x.step < AIDE_STEPS.length; });
    if (!list.length) return;
    window.XamleRemote.followAides(list.map(function (x) { return { id: x.remote.id, jeton: x.remote.jeton }; })).then(function (rows) {
      var advanced = null, changed = false;
      (rows || []).forEach(function (row) {
        var r = list.filter(function (x) { return x.remote.id === row.id; })[0]; if (!r) return;
        if (row.etape !== r.step || (row.note || '') !== (r.note || '')) {
          changed = true;
          var o2 = oppData.filter(function (x) { return x.id === r.oppId; })[0] || { title: 'votre aide' };
          if (row.etape > r.step) { advanced = r; notify('aide', row.etape >= AIDE_STEPS.length ? 'Réponse du partenaire' : 'Votre demande d\'aide avance', '« ' + o2.title + ' » : ' + lcFirst(AIDE_STEPS[row.etape - 1]) + '.', 'aide', 'aide:' + r.id); }
          if ((row.note || '') && row.note !== (r.note || '')) notify('message', 'Message de votre conseiller', row.note, 'aide', 'aide:' + r.id);
          r.step = row.etape; r.note = row.note || '';
        }
      });
      if (!changed) return;
      saveNow(); if (appState.simpleView === 'aide') { renderSimpleHome(); afterRender(); }
      if (advanced) {
        var o = oppData.filter(function (x) { return x.id === advanced.oppId; })[0] || { title: 'votre aide' };
        showToast(advanced.step >= AIDE_STEPS.length ? 'Réponse reçue pour « ' + o.title + ' ».' : 'Votre demande d\'aide avance : ' + AIDE_STEPS[advanced.step].toLowerCase() + '.');
        try { navigator.vibrate && navigator.vibrate(200); } catch (e) {}
      }
    }).catch(function () {});
  }
  setInterval(function () { syncAides(); pollAides(); }, 8000);
  window.addEventListener('online', syncAides);
  function openAideRequest(id) {
    var r = (appState.aides || []).filter(function (x) { return x.id === id; })[0]; if (!r) return;
    var o = oppData.filter(function (x) { return x.id === r.oppId; })[0] || { title: 'Aide', org: '' };
    var done = r.step >= AIDE_STEPS.length;
    openModal('<div class="space-y-3"><div class="flex items-center justify-between gap-2"><h2 class="text-[16px] font-extrabold leading-snug">' + esc(o.title) + '</h2>' + closeBtn() + '</div>' +
      '<ol class="card !py-1">' + AIDE_STEPS.map(function (stp, i) {
        var state = i < r.step ? 'done' : i === r.step ? 'current' : 'todo';
        return '<li class="flex gap-3 items-center py-2' + (i ? ' border-t border-slate-100' : '') + '"><span class="step-dot ' + (state === 'done' ? 'bg-xamle-green text-white' : state === 'current' ? 'border-2 border-xamle-green text-xamle-green' : 'border border-slate-300 text-slate-400') + '"><i data-lucide="' + (state === 'done' ? 'check' : AIDE_STEP_ICONS[i]) + '" class="w-4 h-4"></i></span>' +
          '<span class="text-[13.5px] ' + (state === 'current' ? 'font-bold' : 'font-semibold') + '">' + stp + (state === 'current' ? ' <span class="pill bg-amber-100 text-amber-900 ml-1">En cours</span>' : '') + '</span></li>';
      }).join('') + '</ol>' +
      (r.step >= 2 ? '<button type="button" onclick="openAideForm(\'' + r.id + '\')" class="btn-outline w-full gap-2"><i data-lucide="eye" class="w-5 h-5"></i>Voir le formulaire</button>' : '') +
      '<button type="button" onclick="closeModal(); callAdvisor()" class="btn-outline w-full gap-2"><i data-lucide="headset" class="w-5 h-5"></i>Contacter mon conseiller</button>' +
      (r.note ? '<p class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[12.5px]"><b>Message du conseiller :</b> ' + esc(r.note) + '</p>' : '') +
      (r.remote ? '<p class="flex items-center gap-1.5 text-[12px] text-slate-500"><i data-lucide="hash" class="w-3.5 h-3.5 text-xamle-green"></i>Demande n° ' + esc(r.remote.numero) + (done ? '' : ' · votre conseiller la fait avancer, cet écran se met à jour tout seul.') + '</p>' : '') +
      (r.remote && !done ? '' : '<div class="rounded-xl border border-dashed border-slate-300 p-2.5"><button type="button" onclick="aideAdvance(\'' + r.id + '\')" class="w-full py-2 rounded-xl bg-slate-100 text-slate-700 text-[13px] font-bold">' + (done ? 'Supprimer cette demande' + (r.remote ? '' : ' (démo)') : 'Étape suivante (démo)') + '</button></div>') + '</div>');
    icons();
  }
  function aideAdvance(id) {
    var list = appState.aides || [], r = list.filter(function (x) { return x.id === id; })[0]; if (!r) return;
    if (r.step >= AIDE_STEPS.length) { appState.aides = list.filter(function (x) { return x.id !== id; }); closeModal(); saveNow(); renderSimpleHome(); afterRender(); return; }
    r.step++; saveNow(); renderSimpleHome(); afterRender(); openAideRequest(id);
  }
  function openAideForm(id) {
    var r = (appState.aides || []).filter(function (x) { return x.id === id; })[0]; if (!r) return;
    var o = oppData.filter(function (x) { return x.id === r.oppId; })[0] || {};
    var d = appState.dossier || { membres: [] }, n = isFormalized() ? dossierNumbers(d) : { ninea: '[en cours]', rccm: '[en cours]' };
    var usage = oppObjet(o) || '—';
    var row = function (k, v) { return '<p><b>' + k + ' :</b> ' + esc(v || '—') + '</p>'; };
    openModal('<div class="space-y-3"><div class="flex items-center justify-between"><h2 class="text-base font-extrabold">Formulaire de demande</h2>' + closeBtn() + '</div>' +
      '<div class="relative p-4 rounded-xl bg-white border-2 border-slate-200 text-[12.5px] leading-relaxed overflow-hidden">' +
        '<div aria-hidden="true" class="pointer-events-none absolute inset-0 flex items-center justify-center"><span class="text-[44px] font-black text-red-600/15 -rotate-[25deg] select-none">SPÉCIMEN</span></div>' +
        '<div class="relative"><h3 class="text-center font-extrabold text-[14px]">DEMANDE DE SUBVENTION<br>' + esc(o.title || '') + '</h3><p class="text-center text-[11.5px] text-slate-600">' + esc(o.org || '') + '</p>' +
          '<p class="font-bold mt-2">1. Demandeur</p>' + row('Nom / structure', d.nom || P.name) + row('Forme', (STATUTS[d.membresCat] || STATUTS.SEUL).nom) + row('NINEA', n.ninea) + row('RCCM', n.rccm) + row('Siège', [d.adresse, d.commune].filter(Boolean).join(', ')) + row('Téléphone', P.phone) +
          '<p class="font-bold mt-2">2. Activité</p>' + row('Filière', d.activite || (P.filieres || [])[0]) + row('Nombre de membres', String((d.membres || []).length || 1)) +
          '<p class="font-bold mt-2">3. Projet</p>' + row('Objet', usage) + '<p>[Description du projet, budget et plan de financement à compléter avec le conseiller selon le formulaire officiel du partenaire]</p>' +
          '<p class="mt-2">Fait à ' + esc(d.commune || P.region || '—') + ', le ' + new Date(r.date).toLocaleDateString('fr-FR') + '. Signature du demandeur.</p></div></div>' +
      '<p class="text-[11.5px] font-semibold text-red-700">Spécimen de démonstration — le vrai formulaire est celui du partenaire.</p></div>');
    icons();
  }

  // Appeler un conseiller : numéro géré par l'équipe dans assets/data.js (XAMLE_DATA.contact)
  function callAdvisor() {
    var c = (D.contact || {}), tel = (c.tel || '').replace(/\s/g, ''), wa = (c.whatsapp || '').replace(/\D/g, '');
    var btn = function (href, icon, cls, label) {
      return href ? '<a href="' + href + '" class="w-full flex items-center justify-center gap-3 min-h-[60px] rounded-2xl text-white text-[17px] font-extrabold ' + cls + '"><i data-lucide="' + icon + '" class="w-6 h-6"></i>' + label + '</a>'
        : '<button type="button" onclick="showToast(\'Numéro du conseiller à définir par l\\\'équipe.\')" class="w-full flex items-center justify-center gap-3 min-h-[60px] rounded-2xl text-white text-[17px] font-extrabold opacity-80 ' + cls + '"><i data-lucide="' + icon + '" class="w-6 h-6"></i>' + label + '</button>';
    };
    openModal('<div class="space-y-3.5"><div class="flex items-center justify-between"><h2 class="text-[17px] font-extrabold">Mon conseiller</h2>' + closeBtn() + '</div>' +
      btn(tel ? 'tel:' + tel : '', 'phone', 'bg-xamle-green', 'Appeler') +
      btn(wa ? 'https://wa.me/' + wa : '', 'message-circle', 'bg-[#25D366]', 'WhatsApp') + '</div>');
    icons();
  }

  /* Vendre ma récolte : 4 étapes en images */
  var SELL_STEPS = [['shopping-basket', 'Produit'], ['scale', 'Quantité'], ['coins', 'Prix'], ['send', 'Publier']];
  /* ---------- Réservé aux producteurs formalisés ----------
   * Tant que la formalisation n'est pas terminée, on peut regarder le Marché et l'Orientation,
   * mais vendre, contacter un vendeur et demander une aide renvoient vers la formalisation. */
  var GATE_WHAT = { vendre: 'vendre au Marché', acheter: 'contacter un vendeur', aide: 'demander une aide' };
  function needFormal() { return appState.userRole === 'PRODUCTEUR' && !isFormalized(); }
  function gateText(what) {
    var sent = !!(appState.dossier && appState.dossier.envoyeLe), w = GATE_WHAT[what] || 'faire cela';
    if (sent && appState.dossier.parcours === 'EXISTANT') return 'Vos papiers sont en cours de vérification. Vous pourrez ' + w + ' dès que votre conseiller les aura vérifiés.';
    return sent
      ? 'Votre dossier de formalisation est en cours. Vous pourrez ' + w + ' dès que votre formalisation sera terminée.'
      : 'Pour ' + w + ', votre activité doit d\'abord être formalisée. Vous pouvez le faire maintenant, sans vous déplacer.';
  }
  function gateId(what) {   // un audio par message : pas commencé / dossier en cours / papiers en vérification
    var d = appState.dossier, sent = !!(d && d.envoyeLe);
    return 'gate-' + what + (sent ? (d.parcours === 'EXISTANT' ? '-verif' : '-cours') : '');
  }
  function formalGate(what) {
    if (!needFormal()) return false;
    stopAudio();
    var sent = !!(appState.dossier && appState.dossier.envoyeLe), id = gateId(what), txt = gateText(what);
    AUDIO_TEXTS[id] = txt;
    openModal('<div class="space-y-4 text-center">' +
      '<div class="flex justify-between items-start"><span></span>' + closeBtn() + '</div>' +
      '<span class="w-16 h-16 mx-auto rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center"><i data-lucide="lock" class="w-8 h-8"></i></span>' +
      '<h2 class="text-[18px] font-extrabold leading-tight">Disponible après votre formalisation</h2>' +
      '<div class="flex items-start gap-2.5 text-left"><p class="flex-1 text-[14px] text-slate-700 leading-snug">' + esc(txt) + '</p>' + sayBtn(id, txt) + '</div>' +
      '<button type="button" onclick="closeModal(); goFormaliser()" class="btn-primary w-full gap-2 cta-pulse"><i data-lucide="' + (sent ? 'folder-clock' : 'file-check-2') + '" class="w-5 h-5"></i>' + (sent ? 'Voir mon dossier' : 'Me formaliser') + '</button>' +
    '</div>');
    if (vocalMode()) setTimeout(function () { speak(id, txt); }, 250);
    return true;
  }
  function formalNotice(what) {   // bandeau en haut du Marché et de l'Orientation
    if (!needFormal()) return '';
    var sent = !!(appState.dossier && appState.dossier.envoyeLe), id = gateId(what), txt = gateText(what);
    AUDIO_TEXTS[id] = txt;
    return '<div class="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex gap-3 items-center">' +
      '<span class="w-11 h-11 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0"><i data-lucide="lock" class="w-6 h-6"></i></span>' +
      '<span class="flex-1 text-[12.5px] text-amber-950 leading-snug">' + (sent ? '<b>Dossier en cours.</b> ' : '') + esc(what === 'aide' ? 'Vous pouvez voir les aides. Pour en demander une, il faut être formalisé.' : 'Vous pouvez voir les offres. Pour vendre ou contacter un vendeur, il faut être formalisé.') + '</span>' +
      '<span class="flex flex-col items-center gap-1.5 shrink-0">' + miniSayBtn(id) +
      '<button type="button" onclick="goFormaliser()" class="px-2.5 py-1.5 rounded-xl bg-xamle-green text-white text-[11.5px] font-bold">' + (sent ? 'Mon dossier' : 'Me formaliser') + '</button></span></div>';
  }

  function startSell() {
    if (formalGate('vendre')) return;
    stopAudio();
    var f = (P.filieres || [])[0];
    if (sellVideo) { URL.revokeObjectURL(sellVideo.url); sellVideo = null; }
    appState.simpleSell = { step: 1, cats: [], items: {}, photo: null };
    renderSell(); afterRender(); autoSpeak();
  }
  // Ancien format (un seul produit) → plusieurs produits
  function sellState() {
    var s2 = appState.simpleSell; if (!s2) return null;
    if (!s2.cats) { s2.cats = s2.cat ? [s2.cat] : []; s2.items = {}; if (s2.cat) s2.items[s2.cat] = { qty: s2.qty || 100, price: s2.price || 300 }; }
    return s2;
  }
  function sellItem(s2, cat) { if (!s2.items[cat]) s2.items[cat] = { qty: 100, price: 300 }; return s2.items[cat]; }
  // Choix unique : une offre = un produit. Toucher l'image choisit le produit et ouvre l'appareil photo
  function sellToggle(cat) {
    var s2 = sellState(); if (!s2) return;
    if (s2.cats[0] !== cat) s2.photo = null;   // nouveau produit : nouvelle photo
    s2.cats = [cat]; sellItem(s2, cat);
    renderSell(); afterRender();
    var cam = $('sell-photo'); if (cam && !s2.photo) cam.click();
  }
  function sellSet(k, v, cat) {
    var s2 = sellState(); if (!s2) return;
    var it = sellItem(s2, cat || s2.cats[0]);
    if (k === 'qty') it.qty = Math.max(10, it.qty + v);
    else if (k === 'price') it.price = Math.max(25, it.price + v);
    renderSell(); afterRender();
  }

  /* Photo et vidéo du produit
   * La photo est réduite et gardée avec l'offre. La vidéo (30 s au plus) est trop
   * lourde pour la mémoire simple du téléphone : elle va dans IndexedDB. */
  var sellVideo = null; // { blob, url } pendant la saisie
  function sellPhoto(input) {
    var file = input.files && input.files[0], s2 = appState.simpleSell;
    if (!file || !s2) return;
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var k = Math.min(1, 900 / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        s2.photo = c.toDataURL('image/jpeg', 0.7);
        renderSell(); afterRender(); showToast('Photo ajoutée.');
      };
      img.onerror = function () { showToast('Cette image ne peut pas être lue. Réessayez.'); };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    input.value = '';
  }
  function sellVideoPick(input) {
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (file.size > 40 * 1024 * 1024) return showToast('Vidéo trop lourde : filmez 30 secondes au plus.');
    var url = URL.createObjectURL(file), v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = function () {
      if (v.duration && isFinite(v.duration) && v.duration > 35) { URL.revokeObjectURL(url); return showToast('Vidéo trop longue : 30 secondes au plus.'); }
      if (sellVideo) URL.revokeObjectURL(sellVideo.url);
      sellVideo = { blob: file, url: url };
      renderSell(); afterRender(); showToast('Vidéo ajoutée.');
    };
    v.onerror = function () { sellVideo = { blob: file, url: url }; renderSell(); afterRender(); };
    v.src = url;
  }
  function sellClearVideo() { if (sellVideo) URL.revokeObjectURL(sellVideo.url); sellVideo = null; renderSell(); afterRender(); }

  function mediaDb() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error('indisponible'));
      var r = indexedDB.open('xamle_media', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('videos'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function mediaPut(id, blob) {
    return mediaDb().then(function (db) { return new Promise(function (res, rej) {
      var t = db.transaction('videos', 'readwrite'); t.objectStore('videos').put(blob, id);
      t.oncomplete = function () { res(); }; t.onerror = function () { rej(t.error); };
    }); });
  }
  function mediaGet(id) {
    return mediaDb().then(function (db) { return new Promise(function (res, rej) {
      var q = db.transaction('videos').objectStore('videos').get(id);
      q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); };
    }); });
  }
  function mediaDel(id) {
    return mediaDb().then(function (db) { db.transaction('videos', 'readwrite').objectStore('videos').delete(id); }).catch(function () {});
  }
  function playOfferVideo(id) {
    mediaGet(id).then(function (blob) {
      if (!blob) return showToast('Vidéo introuvable sur ce téléphone.');
      var url = URL.createObjectURL(blob);
      openModal('<div class="space-y-3"><div class="flex items-center justify-between"><h2 class="text-[17px] font-extrabold">Vidéo du produit</h2>' + closeBtn() + '</div>' +
        '<video src="' + url + '" controls playsinline autoplay class="w-full max-h-[60vh] rounded-2xl bg-black"></video></div>');
      icons();
    }).catch(function () { showToast('Vidéo introuvable sur ce téléphone.'); });
  }

  /* Photo en plein écran : pincer pour zoomer, double-toucher pour agrandir, glisser pour se déplacer */
  function zoomPhoto(src) {
    var old = $('photo-zoom'); if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'photo-zoom';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Photo du produit');
    box.className = 'fixed inset-0 z-[80] bg-black/95 flex items-center justify-center overflow-hidden touch-none select-none';
    box.innerHTML = '<img src="' + src + '" alt="Photo du produit" draggable="false" class="max-w-full max-h-full object-contain will-change-transform">' +
      '<button type="button" aria-label="Fermer" class="absolute right-3 top-3 w-11 h-11 rounded-full bg-white/90 text-xamle-text flex items-center justify-center" style="margin-top:env(safe-area-inset-top,0px)"><i data-lucide="x" class="w-6 h-6"></i></button>' +
      '<a href="' + src + '" download="xamle-agri-produit.jpg" aria-label="Télécharger la photo" class="absolute right-3 bottom-3 w-11 h-11 rounded-full bg-white/90 text-xamle-text flex items-center justify-center" style="margin-bottom:env(safe-area-inset-bottom,0px)"><i data-lucide="download" class="w-5 h-5"></i></a>' +
      '<div class="absolute left-0 right-0 bottom-4 text-center text-white/70 text-[12px] pointer-events-none" style="margin-bottom:env(safe-area-inset-bottom,0px)">Pincez ou touchez deux fois pour zoomer</div>';
    document.body.appendChild(box); icons();
    var img = box.querySelector('img'), scale = 1, x = 0, y = 0, pts = {}, start = null, lastTap = 0;
    function apply(anim) { img.style.transition = anim ? 'transform .2s' : 'none'; img.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')'; }
    function clamp() {
      if (scale <= 1) { scale = 1; x = 0; y = 0; return; }
      var mx = img.clientWidth * (scale - 1) / 2, my = img.clientHeight * (scale - 1) / 2;
      x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
    }
    function close() { box.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    box.querySelector('button').onclick = close;
    box.addEventListener('click', function (e) { if (e.target === box && scale === 1) close(); });
    function dist() { var k = Object.keys(pts); if (k.length < 2) return 0; var a = pts[k[0]], b = pts[k[1]]; return Math.hypot(a.x - b.x, a.y - b.y); }
    img.addEventListener('pointerdown', function (e) {
      img.setPointerCapture(e.pointerId);
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      start = { scale: scale, x: x, y: y, d: dist(), px: e.clientX, py: e.clientY };
      if (Object.keys(pts).length === 1) {
        var now = Date.now();
        if (now - lastTap < 300) { if (scale > 1) { scale = 1; x = 0; y = 0; } else { scale = 2.5; } clamp(); apply(true); lastTap = 0; }
        else lastTap = now;
      }
    });
    img.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId] || !start) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pts).length >= 2 && start.d) { scale = Math.max(1, Math.min(5, start.scale * dist() / start.d)); }
      else if (scale > 1) { x = start.x + (e.clientX - start.px); y = start.y + (e.clientY - start.py); }
      clamp(); apply(false);
    });
    function up(e) { delete pts[e.pointerId]; start = { scale: scale, x: x, y: y, d: dist(), px: e.clientX, py: e.clientY }; }
    img.addEventListener('pointerup', up); img.addEventListener('pointercancel', up);
    box.addEventListener('wheel', function (e) { e.preventDefault(); scale = Math.max(1, Math.min(5, scale * (e.deltaY < 0 ? 1.15 : 0.87))); clamp(); apply(false); }, { passive: false });
  }

  /* Photo et vidéo ensemble : un cadre qu'on fait glisser (photo, puis vidéo) */
  function mediaCarousel(photo, video, h) {
    var slides = [];
    if (photo) slides.push('<div class="relative"><img src="' + photo + '" alt="Photo du produit" onclick="zoomPhoto(this.src)" class="w-full ' + h + ' object-cover cursor-zoom-in">' +
      '<a href="' + photo + '" download="xamle-agri-produit.jpg" aria-label="Télécharger la photo" class="absolute right-2 bottom-2 w-10 h-10 inline-flex items-center justify-center rounded-full bg-white/95 text-xamle-text shadow"><i data-lucide="download" class="w-5 h-5"></i></a></div>');
    if (video) slides.push('<video ' + (video.url ? 'src="' + video.url + '"' : 'data-video-id="' + video.id + '"') + ' controls playsinline preload="' + (saverOn() ? 'none' : 'metadata') + '" class="w-full ' + h + ' object-cover bg-black"></video>');
    if (!slides.length) return '';
    if (slides.length === 1) return '<div class="rounded-2xl overflow-hidden">' + slides[0] + '</div>';
    var tag = function (icon, label) { return '<span class="absolute left-2 top-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/55 text-white text-[11px] font-bold pointer-events-none"><i data-lucide="' + icon + '" class="w-3.5 h-3.5"></i>' + label + '</span>'; };
    return '<div class="relative"><div class="flex overflow-x-auto snap-x snap-mandatory no-scrollbar rounded-2xl" onscroll="mediaDots(this)">' +
      '<div class="relative w-full shrink-0 snap-center">' + slides[0] + tag('camera', 'Photo') + '</div>' +
      '<div class="relative w-full shrink-0 snap-center">' + slides[1] + tag('video', 'Vidéo') + '</div></div>' +
      '<div class="absolute right-2 top-2 flex gap-1 pointer-events-none" data-dots><span class="w-2 h-2 rounded-full ring-1 ring-black/30 bg-white"></span><span class="w-2 h-2 rounded-full ring-1 ring-black/30 bg-white/50"></span></div>' +
      '<p class="mt-1 text-center text-[11.5px] text-slate-500 flex items-center justify-center gap-1"><i data-lucide="move-horizontal" class="w-3.5 h-3.5"></i>Glissez pour voir la vidéo</p></div>';
  }
  function mediaDots(el) {
    var i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)), dots = el.parentNode.querySelectorAll('[data-dots] span');
    for (var k = 0; k < dots.length; k++) dots[k].className = 'w-2 h-2 rounded-full ring-1 ring-black/30 ' + (k === i ? 'bg-white' : 'bg-white/50');
    var vids = el.querySelectorAll('video');
    for (var j = 0; j < vids.length; j++) if (i === 0) { try { vids[j].pause(); } catch (e) {} }
  }
  // Les vidéos gardées dans IndexedDB sont chargées après l'affichage
  var videoUrls = {};
  function hydrateVideos() {
    var els = document.querySelectorAll('video[data-video-id]:not([src])');
    Array.prototype.forEach.call(els, function (v) {
      var id = v.getAttribute('data-video-id');
      if (videoUrls[id]) { v.src = videoUrls[id]; return; }
      mediaGet(id).then(function (blob) { if (blob) { videoUrls[id] = URL.createObjectURL(blob); v.src = videoUrls[id]; } }).catch(function () {});
    });
  }

  function mediaBlock(s2) {
    var photo = s2.photo
      ? '<div class="relative rounded-2xl overflow-hidden border border-slate-200"><img src="' + s2.photo + '" alt="Photo du produit" onclick="zoomPhoto(this.src)" class="w-full h-44 object-cover cursor-zoom-in">' +
          '<label for="sell-photo" class="absolute right-2 bottom-2 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/95 text-[13px] font-bold cursor-pointer shadow"><i data-lucide="camera" class="w-4 h-4"></i>Reprendre</label></div>'
      : '<label for="sell-photo" class="flex items-center gap-3 p-3 rounded-2xl border-2 border-dashed border-xamle-green/50 bg-xamle-greenPale/40 cursor-pointer"><span class="w-12 h-12 rounded-xl bg-xamle-green text-white flex items-center justify-center shrink-0"><i data-lucide="camera" class="w-6 h-6"></i></span><span class="text-[14.5px] font-bold">Prendre une photo</span></label>';
    var video = sellVideo
      ? '<div class="space-y-1.5"><video src="' + sellVideo.url + '" controls playsinline class="w-full max-h-52 rounded-2xl bg-black"></video>' +
          '<div class="flex gap-2"><label for="sell-video" class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl bg-white border border-slate-300 text-[13px] font-bold cursor-pointer"><i data-lucide="video" class="w-4 h-4"></i>Refilmer</label>' +
          '<button type="button" onclick="sellClearVideo()" class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl bg-white border border-slate-300 text-[13px] font-bold"><i data-lucide="trash-2" class="w-4 h-4"></i>Enlever</button></div></div>'
      : '<label for="sell-video" class="flex items-center gap-3 p-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white cursor-pointer"><span class="w-12 h-12 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0"><i data-lucide="video" class="w-6 h-6"></i></span><span><span class="block text-[14.5px] font-bold">Filmer une vidéo</span><span class="block text-[12px] text-slate-500">Facultatif · 30 secondes au plus</span></span></label>';
    return '<div class="card space-y-2.5">' + photo + video + '</div>';
  }
  function sellMove(dir) {
    var s2 = appState.simpleSell; if (!s2) return;
    if (dir < 0 && s2.step === 1) { stopAudio(); appState.simpleSell = null; return isSimple() ? openMarket() : switchTab('accueil'); }
    sellState();
    if (dir > 0 && s2.step === 1 && !s2.cats.length) return showToast('Touchez l\'image de votre produit.');
    stopAudio(); s2.step += dir; $('main-content').scrollTop = 0; renderSell(); afterRender();
    if (s2.step <= 4) autoSpeak();   // version simple : la question est lue, puis le bouton vert à toucher
  }
  function sellPublish() {
    var s2 = sellState(); if (!s2 || !s2.cats.length) return;
    var vid = sellVideo; sellVideo = null;
    var stamp = Date.now();
    var prods = s2.cats.map(function (cat, n) {
      var act = ACTIVITES.filter(function (a) { return a[0] === cat; })[0], it = sellItem(s2, cat);
      var prod = {
        id: 'mine-' + stamp + '-' + n, category: cat, title: cat, seller: sellerName() + ' (votre offre)', region: P.region,
        stock: it.qty, unit: 'Kg', price: it.price, formalized: isFormalized(),
        availability: 'Nouveau • Disponible', icon: act ? act[1] : 'sprout', badgeBg: 'bg-xamle-greenPale text-xamle-green',
        photo: s2.photo || null, hasVideo: !!vid, mine: true
      };
      if (vid) mediaPut(prod.id, vid.blob).catch(function () { prod.hasVideo = false; saveNow(); });
      return prod;
    });
    if (vid) setTimeout(function () { URL.revokeObjectURL(vid.url); }, 4000);
    appState.publishedProducts = prods.concat(appState.publishedProducts || []);
    prods.slice().reverse().forEach(function (p) { productsData.unshift(p); });
    s2.step = 5; s2.published = prods.length; saveNow(); stopAudio(); renderSell(); afterRender();
    speak('v-publie');
    prods.forEach(syncOffer);
  }

  // ---------- Offres partagées entre vendeurs (Supabase) ----------
  function shrinkPhoto(src, max, q) {
    return new Promise(function (ok) {
      if (!src) return ok(null);
      var img = new Image();
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', q));
      };
      img.onerror = function () { ok(null); }; img.src = src;
    });
  }
  function syncOffer(prod) {
    if (!window.XamleRemote || !window.XamleRemote.publishOffer || prod.remote) return;
    shrinkPhoto(prod.photo, 480, 0.6).then(function (ph) {
      return window.XamleRemote.publishOffer({
        filiere: prod.category, produit: prod.title, vendeur: sellerName(),
        region: P.region || '', quantite: prod.stock, prix: prod.price, formalise: !!prod.formalized,
        icone: prod.icon, telephone: P.phone || '', photo: ph
      });
    }).then(function (r) {
      prod.remote = { id: r.id, jeton: r.jeton };
      (appState.publishedProducts || []).forEach(function (x) { if (x.id === prod.id) x.remote = prod.remote; });
      saveNow();
    }).catch(function (e) { console.warn('[XAMLE] Offre gardée sur le téléphone :', e.message); });
  }
  function syncPendingOffers() { (appState.publishedProducts || []).forEach(function (p) { if (!p.remote) syncOffer(p); }); }
  window.addEventListener('online', syncPendingOffers);
  function myRemoteIds() { return (appState.publishedProducts || []).map(function (p) { return p.remote && p.remote.id; }).filter(Boolean); }
  function otherOffers() {
    var mine = myRemoteIds();
    return productsData.filter(function (p) { return !p.mine && String(p.id).indexOf('mine-') !== 0 && mine.indexOf(p.id) < 0; })
      .sort(function (a, b) { return (!!a.demo) - (!!b.demo); });
  }
  function refreshMarket() {
    if (!window.XamleRemote) return;
    window.XamleRemote.loadOffers().then(function (list) {
      var mine = (appState.publishedProducts || []), mineIds = myRemoteIds();
      productsData = mine.concat(list.filter(function (p) { return mineIds.indexOf(p.id) < 0; }));
      if (appState.simpleView === 'marche') { renderMarket(); afterRender(); }
    }).catch(function () {});
  }
  function openMarket(tab) { stopAudio(); if (!appState.simpleView || appState.simpleSell) appState.viewStack = []; else if (appState.simpleView !== 'marche') { appState.viewStack = (appState.viewStack || []).filter(function (x) { return x !== 'marche'; }); appState.viewStack.push(appState.simpleView); } appState.simpleSell = null; appState.confirmRemove = null; appState.simpleView = 'marche'; appState.marketTab = tab || (pendingReceived().length ? 'mes' : 'autres'); $('main-content').scrollTop = 0; renderMarket(); afterRender(); refreshMarket(); }
  function setMarketTab(t) { stopAudio(); appState.marketTab = t; appState.confirmRemove = null; $('main-content').scrollTop = 0; renderMarket(); afterRender(); }
  // Rafraîchit l'écran où se trouvent « Mes offres » (onglet du Marché en version simple, écran à part sinon)
  function refreshOffersView() { if (isSimple() && appState.simpleView === 'marche') renderMarket(); else renderMyOffers(); afterRender(); }
  function phoneLink(t) { var n = String(t || '').replace(/[^0-9+]/g, ''); if (n && n[0] !== '+' && n.length === 9) n = '+221' + n; return n; }
  function renderMarket() {
    var mine = (appState.publishedProducts || []).length, others = otherOffers();
    $('main-content').innerHTML = '<div class="space-y-3.5 flex flex-col" style="min-height:100%">' + simpleBack('Marché', 'h-vendre') + formalNotice('vendre') +
      (function () {
        var tab = appState.marketTab === 'mes' ? 'mes' : 'autres', pend = pendingReceived().length;
        var t = function (id, icon, label, extra) {
          var on = tab === id;
          return '<button type="button" onclick="setMarketTab(\'' + id + '\')" aria-pressed="' + on + '" class="relative flex flex-col items-center gap-1 py-3 rounded-2xl ' + (on ? (id === 'mes' ? 'bg-xamle-blue' : 'bg-xamle-green') + ' text-white' : (id === 'mes' ? 'text-xamle-blue' : 'text-xamle-green')) + '"><i data-lucide="' + icon + '" class="w-7 h-7"></i><span class="text-[14.5px] font-extrabold">' + label + '</span>' + (extra || '') + '</button>';
        };
        return '<div class="grid grid-cols-2 gap-1.5 p-1.5 rounded-3xl bg-white border-2 border-slate-200">' +
          t('autres', 'store', 'Achats') +
          t('mes', 'package', 'Ventes' + (mine ? ' (' + mine + ')' : ''), pend ? '<span class="absolute top-1.5 right-2 min-w-[26px] h-[26px] px-1.5 rounded-full bg-red-600 text-white text-[13px] font-extrabold flex items-center justify-center">' + pend + '</span>' : '') +
        '</div>';
      })() +
      (appState.marketTab === 'mes' ? myOfferCards() : (
      myInterestsBlock() +
      '<h2 class="flex items-center gap-2 text-[15px] font-extrabold pt-1"><i data-lucide="store" class="w-5 h-5 text-xamle-green"></i>Offres des autres vendeurs' + (others.length ? ' (' + others.length + ')' : '') + '</h2>' +
      (others.length ? others.map(function (o) {
        var tel = phoneLink(o.phone), say = o.title + ', ' + (o.seller || '') + '. ' + Number(o.stock).toLocaleString('fr-FR') + ' ' + (o.unit === 'Kg' ? 'kilos' : o.unit) + ', à ' + Number(o.price).toLocaleString('fr-FR') + ' francs.';
        return '<div class="card !p-3 space-y-2.5">' +
          '<div class="flex gap-3">' +
            (o.lazyPhoto && !o.photo ? lazyThumb(o, 'w-20 h-20') :
             o.photo || actImgSrc(o.category || o.title) ? '<img src="' + (o.photo || actImgSrc(o.category || o.title)) + '" alt="" onclick="zoomPhoto(this.src)" class="w-20 h-20 rounded-2xl object-cover shrink-0 cursor-zoom-in">'
                     : '<span class="w-20 h-20 rounded-2xl flex items-center justify-center shrink-0 ' + esc(o.badgeBg || 'bg-xamle-greenPale text-xamle-green') + '"><i data-lucide="' + esc(o.icon || 'sprout') + '" class="w-9 h-9"></i></span>') +
            '<span class="flex-1 min-w-0"><span class="flex items-start gap-1"><span class="flex-1 block text-[16px] font-extrabold leading-tight">' + esc(o.title) + '</span>' + (o.demo ? '<span class="pill bg-slate-100 text-slate-500 shrink-0">Exemple</span>' : '') + '</span>' +
              '<span class="block text-[12.5px] text-slate-600 truncate">' + esc(o.seller || '') + (o.region ? ' · ' + esc(o.region) : '') + '</span>' +
              '<span class="block text-[13.5px] font-bold mt-1">' + Number(o.stock).toLocaleString('fr-FR') + ' ' + esc(o.unit === 'Kg' ? 'kg' : o.unit) + ' · ' + Number(o.price).toLocaleString('fr-FR') + ' FCFA/' + esc(o.unit === 'Kg' ? 'kg' : o.unit) + '</span>' +
              (o.formalized ? '<span class="inline-flex items-center gap-1 text-[11px] font-bold text-xamle-green mt-0.5"><i data-lucide="badge-check" class="w-3.5 h-3.5"></i>Vendeur formalisé</span>' : '') + '</span>' +
            sayBtn('m-' + o.id, say) + '</div>' +
          (function () {
            var mi = myInterest(o.id), st = mi && (INT_STATUT[mi.statut] || INT_STATUT.EN_ATTENTE);
            if (mi) return '<p class="flex items-center gap-1.5 text-[13px] font-bold ' + (mi.statut === 'ACCEPTEE' ? 'text-xamle-green' : 'text-amber-800') + '"><i data-lucide="' + st[2] + '" class="w-4 h-4"></i>Votre demande : ' + st[0].toLowerCase() + '</p>' + (mi.statut === 'ACCEPTEE' ? contactButtons(mi.telephone) : '');
            return '<button type="button" onclick="openInterest(\'' + o.id + '\')" class="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-xamle-green text-white text-[15px] font-bold"><i data-lucide="hand" class="w-5 h-5"></i>Je suis intéressé</button>';
          })() +
        '</div>';
      }).join('') : '<p class="text-[13px] text-slate-500 card">Pas encore d\'offre d\'autres vendeurs. Elles apparaîtront ici dès qu\'ils publieront.</p>'))) +
      '<div class="h-16" aria-hidden="true"></div>' + sellFab() +
    '</div>';
  }
  function bigStepper(k, value, unit, step) {
    var b = function (sign, icon) {
      return '<button type="button" onclick="sellSet(\'' + k + '\',' + (sign * step) + ')" aria-label="' + (sign > 0 ? 'Plus' : 'Moins') + '" class="w-16 h-16 rounded-2xl bg-xamle-green text-white flex items-center justify-center shrink-0 active:scale-95"><i data-lucide="' + icon + '" class="w-8 h-8"></i></button>';
    };
    return '<div class="flex items-center gap-3">' + b(-1, 'minus') +
      '<div class="flex-1 text-center"><span class="block text-[34px] font-extrabold leading-none tabular-nums">' + Number(value).toLocaleString('fr-FR') + '</span><span class="block text-[13px] font-bold text-slate-600 mt-1">' + unit + '</span></div>' + b(1, 'plus') + '</div>';
  }
  function smallStepper(k, cat, value, unit, step) {
    var b = function (sign, icon) {
      return '<button type="button" onclick="sellSet(\'' + k + '\',' + (sign * step) + ',\'' + cat.replace(/'/g, "\\'") + '\')" aria-label="' + (sign > 0 ? 'Plus' : 'Moins') + '" class="w-12 h-12 rounded-xl bg-xamle-green text-white flex items-center justify-center shrink-0 active:scale-95"><i data-lucide="' + icon + '" class="w-6 h-6"></i></button>';
    };
    return '<div class="flex items-center gap-2">' + b(-1, 'minus') +
      '<div class="flex-1 text-center"><span class="block text-[24px] font-extrabold leading-none tabular-nums">' + Number(value).toLocaleString('fr-FR') + '</span><span class="block text-[11.5px] font-bold text-slate-600 mt-0.5">' + unit + '</span></div>' + b(1, 'plus') + '</div>';
  }
  function sellProductHead(cat) {
    var act = ACTIVITES.filter(function (a) { return a[0] === cat; })[0];
    return '<div class="flex items-center gap-2"><span class="w-9 h-9 rounded-full bg-xamle-green text-white flex items-center justify-center shrink-0"><i data-lucide="' + (act ? act[1] : 'sprout') + '" class="w-5 h-5"></i></span><span class="text-[15px] font-extrabold">' + esc(cat) + '</span></div>';
  }
  function renderSell() {
    var s2 = sellState(), act = ACTIVITES.filter(function (a) { return a[0] === s2.cats[0]; })[0];
    var head = '<div class="flex items-center gap-2"><button type="button" onclick="sellMove(-1)" aria-label="Retour" class="p-2 -ml-2 rounded-full"><i data-lucide="chevron-left" class="w-5 h-5"></i></button><h1 class="flex-1 text-[17px] font-extrabold">Marché</h1>' + audioToggle() + '</div>';
    if (s2.step === 5) {
      $('main-content').innerHTML = '<div class="space-y-4">' + head +
        '<div class="p-5 rounded-3xl bg-xamle-green text-white text-center space-y-2"><span class="w-16 h-16 mx-auto rounded-full bg-white/20 flex items-center justify-center"><i data-lucide="party-popper" class="w-8 h-8"></i></span>' +
        '<p class="text-[19px] font-extrabold">' + ((s2.published || 1) > 1 ? s2.published + ' offres publiées !' : 'Offre publiée !') + '</p><p class="text-[13.5px] opacity-90">Les acheteurs et les autres vendeurs peuvent la voir dans le Marché.</p>' +
        '<div class="flex justify-center">' + sayBtn('v-publie') + '</div></div>' +
        '<button type="button" onclick="showMyOffers()" class="btn-primary w-full gap-2"><i data-lucide="shopping-basket" class="w-5 h-5"></i>Voir mes ventes</button>' +
        '<button type="button" onclick="' + (isSimple() ? 'openMarket(\'autres\')' : 'sellDone()') + '" class="btn-outline w-full gap-2"><i data-lucide="store" class="w-5 h-5"></i>Retour au marché</button></div>';
      return;
    }
    var body = '';
    if (s2.step === 1) body = '<div class="card space-y-3">' + qTitle('shopping-basket', 'Que voulez-vous vendre ?', 'v-produit') +
      '<div class="grid grid-cols-3 gap-2">' + ACTIVITES.map(function (a) {
        var on = s2.cats.indexOf(a[0]) >= 0;
        return '<button type="button" aria-pressed="' + on + '" onclick="sellToggle(\'' + a[0].replace(/'/g, "\\'") + '\')" class="relative flex flex-col items-center gap-1 p-1.5 rounded-2xl border-2 transition ' + (on ? 'border-xamle-green bg-xamle-greenPale' : 'border-slate-200 bg-white') + '">' +
          (on ? '<span class="absolute top-2.5 right-2.5 z-10 w-7 h-7 rounded-full bg-xamle-green text-white flex items-center justify-center ring-2 ring-white"><i data-lucide="check" class="w-4 h-4"></i></span>' : '') +
          actPhoto(a, on) +
          '<span class="text-[11.5px] font-bold text-center leading-tight">' + a[0] + '</span></button>';
      }).join('') + '</div>' +
      '</div>' +
      '<input type="file" id="sell-photo" accept="image/*" capture="environment" class="hidden" onchange="sellPhoto(this)">' +
      '<input type="file" id="sell-video" accept="video/*" capture="environment" class="hidden" onchange="sellVideoPick(this)">' +
      (s2.cats.length ? mediaBlock(s2) : '');
    else if (s2.step === 2) body = '<div class="card space-y-3">' + qTitle('scale', 'Quelle quantité ?', 'v-quantite') +
      s2.cats.map(function (cat) {
        var it = sellItem(s2, cat);
        return '<div class="p-3 rounded-2xl bg-xamle-bg space-y-2">' + sellProductHead(cat) + smallStepper('qty', cat, it.qty, 'kilos', 10) +
          '<div class="grid grid-cols-3 gap-2">' + [50, 100, 500].map(function (n) {
            return '<button type="button" onclick="sellSet(\'qty\',' + n + ',\'' + cat.replace(/'/g, "\\'") + '\')" class="min-h-[38px] rounded-xl bg-white border border-slate-200 text-[13px] font-bold">+' + n + '</button>';
          }).join('') + '</div></div>';
      }).join('') + '</div>';
    else if (s2.step === 3) body = '<div class="card space-y-3">' + qTitle('coins', 'Votre prix pour 1 kilo', 'v-prix') +
      s2.cats.map(function (cat) {
        var it = sellItem(s2, cat);
        return '<div class="p-3 rounded-2xl bg-xamle-bg space-y-2">' + sellProductHead(cat) + smallStepper('price', cat, it.price, 'FCFA le kilo', 25) +
          '<p class="text-center text-[12.5px] text-slate-600">Total : <b class="text-xamle-text">' + Number(it.qty * it.price).toLocaleString('fr-FR') + ' FCFA</b> pour ' + Number(it.qty).toLocaleString('fr-FR') + ' kilos</p></div>';
      }).join('') + '</div>';
    else if (s2.step === 4) body = '<div class="card space-y-3">' + qTitle('clipboard-check', s2.cats.length > 1 ? 'Vos offres' : 'Votre offre', 'v-publier') +
      mediaCarousel(s2.photo, sellVideo ? { url: sellVideo.url } : null, 'h-44') +
      s2.cats.map(function (cat) {
        var it = sellItem(s2, cat), a = ACTIVITES.filter(function (x) { return x[0] === cat; })[0];
        return '<div class="grid grid-cols-2 gap-2">' + recapTile(a ? a[1] : 'sprout', 'Produit', cat) + recapTile('map-pin', 'Lieu', P.region) +
          recapTile('scale', 'Quantité', Number(it.qty).toLocaleString('fr-FR') + ' kilos') + recapTile('coins', 'Prix', Number(it.price).toLocaleString('fr-FR') + ' FCFA / kilo') + '</div>';
      }).join('<hr class="border-slate-200">') +
      '<p class="flex gap-2 items-start text-[12px] text-slate-600"><i data-lucide="eye" class="w-4 h-4 shrink-0 mt-0.5"></i>Votre nom, votre région, la photo et votre numéro (' + esc(P.phone || '—') + ') seront visibles des acheteurs et des autres vendeurs, pour qu\'ils puissent vous appeler.</p></div>';
    var nav = '<div class="grid grid-cols-2 gap-2.5">' +
      '<button type="button" onclick="sellMove(-1)" class="btn-outline gap-1.5"><i data-lucide="arrow-left" class="w-5 h-5"></i>Retour</button>' +
      (s2.step < 4 ? '<button type="button" onclick="sellMove(1)" class="btn-primary !min-h-[48px] gap-1.5' + (s2.cats && s2.cats.length ? ' cta-pulse' : '') + '">Suivant<i data-lucide="arrow-right" class="w-5 h-5"></i></button>'
                   : '<button type="button" onclick="sellPublish()" class="btn-primary !min-h-[48px] gap-1.5"><i data-lucide="send" class="w-5 h-5"></i>Publier</button>') + '</div>';
    var steps = '<div class="flex items-start justify-between px-1">' + SELL_STEPS.map(function (st, i) {
      var n = i + 1, done = n < s2.step, cur = n === s2.step;
      return (i ? '<span class="flex-1 h-1 mt-[22px] mx-1 rounded-full ' + (done || cur ? 'bg-xamle-green' : 'bg-slate-200') + '"></span>' : '') +
        '<span class="flex flex-col items-center gap-1 w-14"><span class="w-11 h-11 rounded-full flex items-center justify-center ' + (done || cur ? 'bg-xamle-green text-white' : 'bg-slate-100 text-slate-400') + (cur ? ' ring-4 ring-xamle-greenPale' : '') + '"><i data-lucide="' + (done ? 'check' : st[0]) + '" class="w-5 h-5"></i></span>' +
        '<span class="text-[10.5px] text-center leading-tight ' + (cur ? 'font-bold text-xamle-green' : 'text-slate-500') + '">' + st[1] + '</span></span>';
    }).join('') + '</div>';
    $('main-content').innerHTML = '<div class="space-y-3.5">' + head + steps + body + nav + '</div>';
  }
  function sellDone() { stopAudio(); appState.simpleSell = null; appState.simpleView = null; switchTab('accueil'); }

  /* Mes offres : ce que la personne a mis en vente */
  function openSales() {
    stopAudio();
    if (!(appState.publishedProducts || []).length) return isSimple() ? openMarket('mes') : startSell();
    if (isSimple()) return openMarket('mes');
    appState.simpleView = 'offres'; appState.confirmRemove = null;
    $('main-content').scrollTop = 0; renderMyOffers(); afterRender();
  }
  function showMyOffers() { stopAudio(); appState.simpleSell = null; openSales(); }
  function closeOffers() { stopAudio(); appState.confirmRemove = null; if (isSimple()) return openMarket(); appState.simpleView = null; switchTab('accueil'); }
  function askRemoveOffer(id) { appState.confirmRemove = id; refreshOffersView(); }
  function removeOffer(id) {
    var gone = (appState.publishedProducts || []).filter(function (x) { return x.id === id; })[0];
    if (gone && gone.remote && window.XamleRemote && window.XamleRemote.removeOffer) window.XamleRemote.removeOffer(gone.remote.id, gone.remote.jeton).catch(function () {});
    appState.publishedProducts = (appState.publishedProducts || []).filter(function (x) { return x.id !== id; });
    productsData = productsData.filter(function (x) { return x.id !== id; });
    mediaDel(id);
    appState.confirmRemove = null; saveNow(); stopAudio();
    if (isSimple()) refreshOffersView();
    else if (!appState.publishedProducts.length) { appState.simpleView = null; switchTab('accueil'); }
    else { renderMyOffers(); afterRender(); }
    showToast('Offre retirée.');
  }

  // =================================================================
  // Mise en relation acheteurs / vendeurs
  //  - l'acheteur touche « Je suis intéressé » et choisit la quantité ;
  //  - le vendeur accepte ou refuse dans « Mes offres » ;
  //  - les numéros ne sont échangés qu'après l'accord.
  // =================================================================
  var INT_STATUT = {
    EN_ATTENTE: ['En attente', 'bg-amber-100 text-amber-900', 'hourglass'],
    ACCEPTEE: ['Acceptée', 'bg-xamle-greenPale text-xamle-green', 'circle-check'],
    REFUSEE: ['Refusée', 'bg-slate-100 text-slate-600', 'circle-x'],
    RETIREE: ['Offre retirée', 'bg-slate-100 text-slate-600', 'circle-slash']
  };
  function relOk() { return !!(window.XamleRemote && window.XamleRemote.markInterest); }
  function myInterest(offerId) { return (appState.mesInterets || []).filter(function (x) { return x.offre.id === offerId; })[0]; }
  function pendingReceived() { return (appState.demandesRecues || []).filter(function (x) { return x.statut === 'EN_ATTENTE'; }); }
  function offerById(id) { return productsData.filter(function (p) { return p.id === id; })[0]; }

  function contactButtons(tel) {
    var n = phoneLink(tel);
    if (!n) return '<button type="button" onclick="callAdvisor()" class="w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-xamle-blue text-white text-[14px] font-bold"><i data-lucide="headset" class="w-4 h-4"></i>Passer par mon conseiller</button>';
    return '<div class="grid grid-cols-2 gap-2"><a href="tel:' + n + '" class="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-xamle-green text-white text-[14px] font-bold"><i data-lucide="phone" class="w-4 h-4"></i>Appeler</a>' +
      '<a href="https://wa.me/' + n.replace('+', '') + '" target="_blank" rel="noopener" class="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-[#25D366] text-white text-[14px] font-bold"><i data-lucide="message-circle" class="w-4 h-4"></i>WhatsApp</a></div>';
  }

  // ---------- Côté acheteur ----------
  var interestDraft = null;
  function openInterest(offerId) {
    if (formalGate('acheter')) return;
    var o = offerById(offerId); if (!o) return;
    interestDraft = { id: offerId, qty: Math.min(Number(o.stock) || 100, 100), nom: P.name || '', tel: P.phone || '' };
    renderInterestModal();
    if (isSimple() && appState.formMode !== 'ECRIT') speak('m-interesse');
  }
  function interestQty(delta) {
    var o = offerById(interestDraft.id);
    interestDraft.qty = Math.max(10, Math.min(Number(o.stock) || 1e9, interestDraft.qty + delta));
    renderInterestModal();
  }
  function interestField(k, v) { interestDraft[k] = v; }
  function renderInterestModal() {
    var o = offerById(interestDraft.id), d = interestDraft, unit = o.unit === 'Kg' ? 'kilos' : o.unit;
    var b = function (sign, step, icon) {
      return '<button type="button" onclick="interestQty(' + (sign * step) + ')" aria-label="' + (sign > 0 ? 'Plus' : 'Moins') + '" class="w-14 h-14 rounded-2xl bg-xamle-green text-white flex items-center justify-center shrink-0"><i data-lucide="' + icon + '" class="w-7 h-7"></i></button>';
    };
    openModal('<div class="p-5 space-y-4">' +
      '<div class="flex gap-3 items-center">' +
        '<img src="' + (o.photo || actImgSrc(o.category || o.title) || '') + '" alt="" class="w-16 h-16 rounded-2xl object-cover shrink-0 bg-slate-100">' +
        '<span class="flex-1 min-w-0"><span class="block text-[17px] font-extrabold leading-tight">' + esc(o.title) + '</span>' +
        '<span class="block text-[12.5px] text-slate-600">' + esc(o.seller || '') + (o.region ? ' · ' + esc(o.region) : '') + '</span>' +
        '<span class="block text-[13px] font-bold">' + Number(o.price).toLocaleString('fr-FR') + ' FCFA / kilo · ' + Number(o.stock).toLocaleString('fr-FR') + ' ' + esc(unit) + ' disponibles</span></span>' +
        sayBtn('m-interesse') + '</div>' +
      '<div class="space-y-2"><p class="text-[14px] font-extrabold">Combien voulez-vous ?</p>' +
        '<div class="flex items-center gap-3">' + b(-1, 10, 'minus') +
          '<div class="flex-1 text-center"><span class="block text-[30px] font-extrabold leading-none tabular-nums">' + Number(d.qty).toLocaleString('fr-FR') + '</span><span class="block text-[12px] font-bold text-slate-600 mt-1">' + esc(unit) + '</span></div>' +
          b(1, 10, 'plus') + '</div>' +
        '<p class="text-center text-[12.5px] text-slate-600">Total estimé : <b class="text-xamle-text">' + Number(d.qty * o.price).toLocaleString('fr-FR') + ' FCFA</b></p></div>' +
      '<div class="grid grid-cols-2 gap-2">' +
        '<label class="block"><span class="field-label">Votre nom</span><input class="field-sm" value="' + esc(d.nom) + '" oninput="interestField(\'nom\', this.value)"></label>' +
        '<label class="block"><span class="field-label">Votre téléphone</span><input class="field-sm" type="tel" inputmode="tel" value="' + esc(d.tel) + '" oninput="interestField(\'tel\', this.value)"></label></div>' +
      '<p class="flex gap-2 items-start text-[12px] text-slate-600"><i data-lucide="shield-check" class="w-4 h-4 shrink-0 mt-0.5 text-xamle-green"></i>Le vendeur voit votre nom, votre région et la quantité. Votre numéro ne lui est donné que s\'il accepte, et vous recevez alors le sien.</p>' +
      '<div class="grid grid-cols-2 gap-2"><button type="button" onclick="closeModal()" class="btn-outline !min-h-[52px]">Annuler</button>' +
        '<button type="button" id="interest-send" onclick="sendInterest()" class="btn-primary !min-h-[52px] gap-1.5 cta-pulse"><i data-lucide="send" class="w-5 h-5"></i>Envoyer ma demande</button></div>' +
    '</div>');
  }
  function sendInterest() {
    var d = interestDraft, o = offerById(d.id);
    if (!String(d.nom).trim() || !String(d.tel).trim()) return showToast('Indiquez votre nom et votre téléphone.');
    if (!relOk()) return showToast('Pas de connexion : réessayez dans un moment.');
    var btn = $('interest-send'); if (btn) { btn.disabled = true; btn.textContent = 'Envoi…'; }
    window.XamleRemote.markInterest({ offre_id: d.id, acheteur_nom: d.nom.trim(), acheteur_tel: d.tel.trim(), acheteur_region: P.region || '', quantite: d.qty })
      .then(function (r) {
        appState.mesInterets = [{ id: r.id, jeton: r.jeton, quantite: d.qty, statut: 'EN_ATTENTE', cree: new Date().toISOString(),
          offre: { id: o.id, title: o.title, seller: o.seller, region: o.region, price: o.price, unit: o.unit, photo: o.photo || null, category: o.category } }]
          .concat(appState.mesInterets || []);
        saveNow(); closeModal(); stopAudio();
        showToast('Demande envoyée au vendeur. Vous serez prévenu de sa réponse.');
        if (appState.simpleView === 'marche') { renderMarket(); afterRender(); }
      })
      .catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = 'Envoyer ma demande'; }
        showToast(/introuvable/i.test(e.message) ? 'Cette offre n\'est plus disponible.' : 'Envoi impossible : vérifiez la connexion et réessayez.');
      });
  }
  function myInterestsBlock() {
    var list = appState.mesInterets || [];
    if (!list.length) return '';
    return '<h2 class="flex items-center gap-2 text-[15px] font-extrabold pt-1"><i data-lucide="hand-coins" class="w-5 h-5 text-xamle-green"></i>Mes demandes d\'achat</h2>' +
      list.map(function (x) {
        var st = INT_STATUT[x.statut] || INT_STATUT.EN_ATTENTE, unit = x.offre.unit === 'Kg' ? 'kg' : x.offre.unit;
        return '<div class="card !p-3 space-y-2.5' + (x.statut === 'ACCEPTEE' ? ' border-2 border-xamle-green' : '') + '">' +
          '<div class="flex gap-3 items-center">' +
            '<img src="' + (x.offre.photo || actImgSrc(x.offre.category || x.offre.title) || '') + '" alt="" class="w-14 h-14 rounded-xl object-cover shrink-0 bg-slate-100">' +
            '<span class="flex-1 min-w-0"><span class="block text-[15px] font-extrabold leading-tight">' + esc(x.offre.title) + ' · ' + Number(x.quantite).toLocaleString('fr-FR') + ' ' + esc(unit) + '</span>' +
            '<span class="block text-[12px] text-slate-600 truncate">' + esc(x.vendeur || x.offre.seller || '') + '</span></span>' +
            '<span class="pill ' + st[1] + ' shrink-0 inline-flex items-center gap-1"><i data-lucide="' + st[2] + '" class="w-3.5 h-3.5"></i>' + st[0] + '</span></div>' +
          (x.statut === 'ACCEPTEE' ? contactButtons(x.telephone) : x.statut === 'EN_ATTENTE' ? '<p class="text-[12px] text-slate-500">Le vendeur n\'a pas encore répondu.</p>' : x.statut === 'RETIREE' ? '<p class="text-[12px] text-slate-500">Le vendeur a retiré cette offre.</p>' : '') +
          (appState.confirmCancel === x.id
            ? '<div class="p-2.5 rounded-xl bg-red-50 border border-red-200 space-y-2"><p class="text-[13px] font-bold text-red-800">' + (x.statut === 'EN_ATTENTE' ? 'Annuler cette demande ?' : 'Retirer de la liste ?') + '</p><div class="grid grid-cols-2 gap-2">' +
                '<button type="button" onclick="askCancelInterest(null)" class="btn-outline !min-h-[44px]">Non</button>' +
                '<button type="button" onclick="cancelInterest(\'' + x.id + '\')" class="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-2xl bg-red-700 text-white font-bold"><i data-lucide="trash-2" class="w-4 h-4"></i>Oui</button></div></div>'
            : '<button type="button" onclick="askCancelInterest(\'' + x.id + '\')" class="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl border border-slate-300 bg-white text-slate-700 text-[13px] font-bold"><i data-lucide="' + (x.statut === 'EN_ATTENTE' ? 'x' : 'trash-2') + '" class="w-4 h-4"></i>' + (x.statut === 'EN_ATTENTE' ? 'Annuler ma demande' : 'Retirer de la liste') + '</button>') +
        '</div>';
      }).join('');
  }

  function askCancelInterest(id) { appState.confirmCancel = id; renderMarket(); afterRender(); }
  function cancelInterest(id) {
    var x = (appState.mesInterets || []).filter(function (i) { return i.id === id; })[0];
    if (x && x.statut === 'EN_ATTENTE' && relOk() && window.XamleRemote.cancelInterest) window.XamleRemote.cancelInterest(x.id, x.jeton).catch(function () {});
    appState.mesInterets = (appState.mesInterets || []).filter(function (i) { return i.id !== id; });
    appState.confirmCancel = null; saveNow(); renderMarket(); afterRender();
    showToast(x && x.statut === 'EN_ATTENTE' ? 'Demande annulée.' : 'Demande retirée de la liste.');
  }

  // ---------- Côté vendeur ----------
  function receivedFor(offerRemoteId) { return (appState.demandesRecues || []).filter(function (x) { return x.offre_id === offerRemoteId; }); }
  function receivedBlock(o) {
    if (!o.remote) return '';
    var list = receivedFor(o.remote.id);
    if (!list.length) return '<p class="text-[12.5px] text-slate-500 flex items-center gap-1.5"><i data-lucide="users" class="w-4 h-4"></i>Pas encore de demande d\'acheteur.</p>';
    return '<div class="space-y-2"><p class="text-[14px] font-extrabold flex items-center gap-1.5"><i data-lucide="users" class="w-4 h-4 text-xamle-green"></i>Demandes d\'acheteurs (' + list.length + ')</p>' +
      list.map(function (x) {
        var st = INT_STATUT[x.statut] || INT_STATUT.EN_ATTENTE;
        return '<div class="p-3 rounded-2xl ' + (x.statut === 'EN_ATTENTE' ? 'bg-amber-50 border border-amber-200' : 'bg-xamle-bg') + ' space-y-2">' +
          '<div class="flex items-center gap-2"><span class="flex-1 min-w-0"><span class="block text-[14.5px] font-extrabold">' + esc(x.acheteur_nom) + '</span>' +
            '<span class="block text-[12.5px] text-slate-600">' + Number(x.quantite).toLocaleString('fr-FR') + ' kilos' + (x.acheteur_region ? ' · ' + esc(x.acheteur_region) : '') + ' · ' + Number(x.quantite * o.price).toLocaleString('fr-FR') + ' FCFA</span></span>' +
            '<span class="pill ' + st[1] + ' shrink-0">' + st[0] + '</span></div>' +
          (x.statut === 'EN_ATTENTE'
            ? '<div class="grid grid-cols-2 gap-2"><button type="button" onclick="answerDemand(\'' + o.id + '\',\'' + x.id + '\',false)" class="btn-outline !min-h-[44px]">Refuser</button>' +
              '<button type="button" onclick="answerDemand(\'' + o.id + '\',\'' + x.id + '\',true)" class="btn-primary !min-h-[44px] gap-1.5 cta-pulse"><i data-lucide="check" class="w-5 h-5"></i>Accepter</button></div>'
            : x.statut === 'ACCEPTEE' ? contactButtons(x.acheteur_tel) : '') +
        '</div>';
      }).join('') + '</div>';
  }
  function answerDemand(prodId, demandId, ok) {
    var o = (appState.publishedProducts || []).filter(function (p) { return p.id === prodId; })[0];
    if (!o || !o.remote || !relOk()) return;
    window.XamleRemote.answerDemand(demandId, o.remote.jeton, ok).then(function (r) {
      (appState.demandesRecues || []).forEach(function (x) { if (x.id === demandId) { x.statut = r.statut; x.acheteur_tel = r.acheteur_tel; } });
      saveNow(); refreshOffersView();
      showToast(ok ? 'Demande acceptée : vous pouvez appeler l\'acheteur.' : 'Demande refusée.');
    }).catch(function () { showToast('Réponse impossible : vérifiez la connexion.'); });
  }

  // ---------- Synchronisation (toutes les 15 secondes) ----------
  var relSyncing = false;
  function syncRelations() {
    if (!relOk() || relSyncing || document.hidden) return;
    var mine = (appState.mesInterets || []).filter(function (x) { return x.statut === 'EN_ATTENTE'; });
    var offres = (appState.publishedProducts || []).filter(function (p) { return p.remote; }).map(function (p) { return { id: p.remote.id, jeton: p.remote.jeton }; });
    if (!mine.length && !offres.length) return;
    relSyncing = true;
    var jobs = [];
    if (mine.length) jobs.push(window.XamleRemote.followInterests(mine.map(function (x) { return { id: x.id, jeton: x.jeton }; })).then(function (rows) {
      var accepted = null, got = rows.map(function (r) { return r.id; });
      mine.forEach(function (x) { if (got.indexOf(x.id) < 0) x.statut = 'RETIREE'; });   // offre retirée : la demande a disparu avec elle
      rows.forEach(function (r) {
        (appState.mesInterets || []).forEach(function (x) {
          if (x.id === r.id && x.statut !== r.statut) { x.statut = r.statut; x.vendeur = r.vendeur; x.telephone = r.telephone; if (r.statut === 'ACCEPTEE') accepted = x.id; }
        });
      });
      return accepted ? { t: 'acceptee', id: accepted } : null;
    }));
    if (offres.length) jobs.push(window.XamleRemote.receivedDemands(offres).then(function (rows) {
      var seen = appState.demandesVues || [], fresh = rows.filter(function (x) { return x.statut === 'EN_ATTENTE' && seen.indexOf(x.id) < 0; });
      appState.demandesRecues = rows;
      appState.demandesVues = seen.concat(fresh.map(function (x) { return x.id; }));
      return fresh.length ? { t: 'demande', id: fresh[0].id } : null;
    }));
    Promise.all(jobs).then(function (events) {
      relSyncing = false; saveNow();
      var typing = document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
      if (!typing && $('modal-backdrop').classList.contains('hidden')) {
        if (appState.simpleView === 'marche') { renderMarket(); afterRender(); }
        else if (appState.simpleView === 'offres') { renderMyOffers(); afterRender(); }
        else if (appState.currentTab === 'accueil' && !appState.simpleView && !appState.simpleSell && isSimple()) switchTab('accueil');
      }
      var vocal = isSimple() && appState.formMode !== 'ECRIT';
      var ev = function (t) { return events.filter(function (e) { return e && e.t === t; })[0]; }, evD = ev('demande'), evA = ev('acceptee');
      if (evD) { showToast('Un acheteur est intéressé par votre offre !'); notify('marche', 'Un acheteur est intéressé', 'Ouvrez Ventes, puis touchez Accepter pour lui donner votre numéro.', 'ventes', 'dem:' + evD.id); if (vocal) speak('m-demande'); }
      else if (evA) { showToast('Le vendeur a accepté votre demande !'); notify('marche', 'Le vendeur a accepté', 'Vous pouvez maintenant l\'appeler depuis Achats.', 'achats', 'int:' + evA.id); if (vocal) speak('m-acceptee'); }
    }).catch(function () { relSyncing = false; });
  }
  setInterval(syncRelations, 15000);
  setTimeout(syncRelations, 2500);

  function myOfferCards() {
    var list = appState.publishedProducts || [];
    if (!list.length) return '<div class="card text-center space-y-2 !py-6"><span class="mx-auto w-14 h-14 rounded-2xl bg-xamle-blueLight text-xamle-blue flex items-center justify-center"><i data-lucide="package" class="w-8 h-8"></i></span>' +
      '<p class="text-[14.5px] font-bold">Vous n\'avez pas encore d\'offre.</p><p class="text-[13px] text-slate-600">Touchez le bouton vert « Vendre » en bas pour mettre un produit en vente.</p></div>';
    return (isSimple() ? '<div class="flex items-center gap-2"><p class="flex-1 text-[13px] text-slate-600">Quand un produit est vendu, touchez « Retirer ».</p>' + sayBtn('o-titre') + '</div>' : '') +
      list.map(function (o) {
        var asking = appState.confirmRemove === o.id;
        var say = o.title + '. ' + Number(o.stock).toLocaleString('fr-FR') + ' kilos, à ' + Number(o.price).toLocaleString('fr-FR') + ' francs le kilo.';
        return '<div class="card space-y-3">' +
          mediaCarousel(o.photo, o.hasVideo ? { id: o.id } : null, 'h-44') +
          '<div class="flex items-center gap-3"><span class="w-14 h-14 rounded-2xl bg-xamle-greenPale text-xamle-green flex items-center justify-center shrink-0"><i data-lucide="' + esc(o.icon || 'sprout') + '" class="w-7 h-7"></i></span>' +
            '<span class="flex-1 min-w-0"><span class="block text-[16px] font-extrabold leading-tight">' + esc(o.title) + '</span>' +
            '<span class="inline-flex items-center gap-1 mt-1 text-[11.5px] font-bold text-xamle-green"><i data-lucide="circle-check" class="w-3.5 h-3.5"></i>En ligne</span>' +
            '<span class="block text-[11.5px] text-slate-500">Les acheteurs voient : ' + esc(String(o.seller || sellerName()).replace(' (votre offre)', '')) + '</span></span>' + sayBtn('o-' + o.id, say) + '</div>' +
          '<div class="grid grid-cols-2 gap-2">' + recapTile('scale', 'Quantité', Number(o.stock).toLocaleString('fr-FR') + ' kilos') + recapTile('coins', 'Prix', Number(o.price).toLocaleString('fr-FR') + ' FCFA / kilo') + '</div>' +
          receivedBlock(o) +
          (asking
            ? '<div class="p-3 rounded-xl bg-red-50 border border-red-200 space-y-2"><p class="text-[13.5px] font-bold text-red-800">Retirer cette offre ?</p><div class="grid grid-cols-2 gap-2">' +
                '<button type="button" onclick="askRemoveOffer(null)" class="btn-outline !min-h-[44px]">Non</button>' +
                '<button type="button" onclick="removeOffer(\'' + o.id + '\')" class="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-2xl bg-red-700 text-white font-bold"><i data-lucide="trash-2" class="w-4 h-4"></i>Oui, retirer</button></div></div>'
            : '<button type="button" onclick="askRemoveOffer(\'' + o.id + '\')" class="w-full inline-flex items-center justify-center gap-2 min-h-[44px] rounded-2xl border border-slate-300 bg-white text-slate-700 font-bold text-[14px]"><i data-lucide="circle-check-big" class="w-5 h-5"></i>Vendu ? Retirer l\'offre</button>') +
        '</div>';
      }).join('');
  }
  // Bouton flottant « + Vendre » (reste visible en bas pendant le défilement)
  function sellFab() {
    return '<div class="sticky bottom-3 z-30 flex justify-end pointer-events-none pt-2" style="margin-top:auto;margin-bottom:-84px">' +
      '<button type="button" onclick="startSell()" class="pointer-events-auto inline-flex items-center gap-2 h-[58px] pl-4 pr-6 rounded-full bg-xamle-green text-white text-[17px] font-extrabold ring-4 ring-white shadow-xl' + (appState.marketTab !== 'mes' || (appState.publishedProducts || []).length ? '' : ' cta-pulse') + '"><i data-lucide="plus" class="w-7 h-7"></i>Vendre</button></div>';
  }
  function renderMyOffers() {
    var list = appState.publishedProducts || [];
    $('main-content').innerHTML = '<div class="space-y-3.5">' +
      '<div class="flex items-center gap-2"><button type="button" onclick="closeOffers()" aria-label="Retour" class="p-2 -ml-2 rounded-full"><i data-lucide="chevron-left" class="w-5 h-5"></i></button>' +
        '<h1 class="flex-1 text-[17px] font-extrabold">Mes ventes <span class="text-slate-500 font-bold">(' + list.length + ')</span></h1>' + sayBtn('o-titre') + '</div>' +
      myOfferCards() +
      '<button type="button" onclick="startSell()" class="btn-primary w-full gap-2"><i data-lucide="plus" class="w-5 h-5"></i>Vendre un autre produit</button>' +
    '</div>';
  }

  /* ---------------------------------------------------------------
   * Réinitialisation de la démo
   * --------------------------------------------------------------- */
  function resetDemo() {
    Store.set({ state: Store.defaultState(pr) });
    location.reload();
  }

  /* ---------------------------------------------------------------
   * Fonctions appelées depuis le HTML (onclick)
   * --------------------------------------------------------------- */
  var api = {
    switchTab: switchTab, toggleUserRole: toggleUserRole, showToast: showToast, openModal: openModal, closeModal: closeModal,
    openNotificationsModal: openNotificationsModal, openGuide: openGuide, closeGuide: closeGuide,
    openDossier: openDossier, closeDossier: closeDossier, dossierSet: dossierSet, dossierMember: dossierMember, dossierAddMember: dossierAddMember, dossierRemoveMember: dossierRemoveMember, dossierPhoto: dossierPhoto, dossierMove: dossierMove, dossierSubmit: dossierSubmit, dossierAdvance: dossierAdvance, dossierRestart: dossierRestart, fillDemoProfile: fillDemoProfile, openSpecimen: openSpecimen, speak: speak, setAudioLang: setAudioLang, setProvider: setProvider, setPhonePay: setPhonePay,
    updateDiagnostic: updateDiagnostic, toggleDoc: toggleDoc, executeFormalizationPayment: executeFormalizationPayment,
    openCertificateModal: openCertificateModal, setSaeSearch: setSaeSearch, setSaeFilter: setSaeFilter, openSaeDetail: openSaeDetail,
    openVoiceModal: openVoiceModal, setVoiceLang: setVoiceLang, selectVoicePreset: selectVoicePreset,
    setB2BSubTab: setB2BSubTab, setB2BCat: setB2BCat, openPublishStockModal: openPublishStockModal, publishNewProduct: publishNewProduct,
    openContractModal: openContractModal, updateContractTotal: updateContractTotal, confirmB2BContract: confirmB2BContract,
    openQuoteModal: openQuoteModal, setOppSubTab: setOppSubTab, setOppFilter: setOppFilter, setShowcaseFilter: setShowcaseFilter,
    openOpportunity: openOpportunity, openShowcaseDetail: openShowcaseDetail, resetDemo: resetDemo, logout: Store.logout,
    setMode: setMode, setPrefLang: setPrefLang, setFormMode: setFormMode, startDossierQuestions: startDossierQuestions, toggleMode: toggleMode, startSell: startSell, sellSet: sellSet, sellMove: sellMove, sellPublish: sellPublish, sellDone: sellDone, callAdvisor: callAdvisor, showOfferPhoto: showOfferPhoto, setParcours: setParcours, verifSubmit: verifSubmit, verifPaint: verifPaint, verifDemoOk: verifDemoOk,
    toggleActivite: toggleActivite, openSales: openSales, openMarket: openMarket, notifGo: notifGo, openPicto: openPicto, setMarketTab: setMarketTab, openInterest: openInterest, interestQty: interestQty, interestField: interestField, sendInterest: sendInterest, answerDemand: answerDemand, askCancelInterest: askCancelInterest, cancelInterest: cancelInterest, sellToggle: sellToggle, openMyFolder: openMyFolder, openSae: openSae, openCarte: openCarte, carteFile: carteFile, carteRemove: carteRemove, carteAsk: carteAsk, saeLogoFail: saeLogoFail, openAide: openAide, goFormaliser: goFormaliser, startAide: startAide, aideSet: aideSet, sendAide: sendAide, openAideRequest: openAideRequest, aideAdvance: aideAdvance, openAideForm: openAideForm, toggleAideAlert: toggleAideAlert, closeSimpleView: closeSimpleView, openSimpleView: openSimpleView, copyText: copyText, sellPhoto: sellPhoto, sellVideoPick: sellVideoPick, sellClearVideo: sellClearVideo, playOfferVideo: playOfferVideo, mediaDots: mediaDots, zoomPhoto: zoomPhoto, showMyOffers: showMyOffers, closeOffers: closeOffers, askRemoveOffer: askRemoveOffer, removeOffer: removeOffer
  };
  Object.keys(api).forEach(function (k) { window[k] = api[k]; });

  /* ---------------------------------------------------------------
   * Contenus depuis Supabase (assets/remote.js)
   * --------------------------------------------------------------- */
  function applyRemote(r) {
    if (!r) return;
    if (r.opportunities && r.opportunities.length) oppData = r.opportunities.map(function (o) { o.filieres = Store.normFilieres(o.filieres); return o; });
    if (r.sae && r.sae.length) saeData = r.sae;
    if (r.guides && r.guides.length) guidesData = X.guides.map(function (g) {
      var rg = r.guides.filter(function (x) { return x.id === g.id; })[0] || {};
      return { id: g.id, icon: g.icon, title: rg.title || g.title, sub: rg.sub || g.sub, why: rg.why || g.why, prepare: rg.prepare || g.prepare, cost: rg.cost || g.cost };
    });
    if (r.products && r.products.length) {
      var mineIds = myRemoteIds();
      productsData = (appState.publishedProducts || []).concat(r.products.filter(function (p) { return mineIds.indexOf(p.id) < 0; }));
    }
    syncPendingOffers();
    // On ne redessine pas sous une fenêtre ouverte ni pendant une saisie.
    var typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (!$('modal-backdrop').classList.contains('hidden') || typing) return;
    if (appState.currentTab === 'formalisation' && appState.openDossier) return;
    if (appState.currentTab === 'formalisation' && appState.openGuide) { renderGuide(appState.openGuide); icons(); }
    else switchTab(appState.currentTab);
  }

  // Ancien exemple « Les Jardins d'Awa » resté sur le téléphone : on le remet aux couleurs du profil
  (function () {
    var d = appState.dossier;
    if (!d || d.nom !== 'Les Jardins d\'Awa' || /awa/i.test(P.name || '')) return;
    d.nom = (appState.orgName && appState.orgName !== 'Votre structure' ? appState.orgName : P.org) || d.nom;
    var oldCat = d.membresCat;
    d.membresCat = catFromType(P.type) || d.membresCat;
    if (d.membresCat !== oldCat) delete d.numeros;
    d.commune = P.region || d.commune;
    var wasDemo = !!(d.membres && d.membres[0] && d.membres[0].nom === 'Awa Ndiaye');
    if (wasDemo) d.membres[0] = { nom: P.name, tel: P.phone || d.membres[0].tel };
    if (d.membresCat !== 'SEUL' && (d.membres || []).length < 2) d.membres.push({ nom: 'Fatou Sarr', tel: '78 000 45 67' });
    if (wasDemo && d.pieces && d.pieces['cni-0-recto']) {
      d.pieces['cni-0-recto'] = specimenImage('recto'); d.pieces['cni-0-verso'] = specimenImage('verso');
      if (d.pieces.autre) d.pieces.autre = specimenImage('certificat');
    }
    saveNow();
  })();

  // Structure formalisée : le profil reprend les activités et la région du dossier (une seule vérité)
  (function () {
    var d = appState.dossier; if (!d) return;
    if (d.activites) d.activites = Store.normFilieres(d.activites);
    if (d.activite) d.activite = Store.normFilieres(String(d.activite).split(', ')).join(', ');
    if (!d.envoyeLe) return;
    var acts = d.activites && d.activites.length ? d.activites : String(d.activite || '').split(', ').filter(Boolean);
    var regions = ((window.XAMLE_DATA || {}).regions || []);
    var reg = d.commune && (!regions.length || regions.indexOf(d.commune) !== -1) ? d.commune : P.region;
    var cur = Store.get(), pr = cur.profile || {};
    if (acts.length && (acts.join('|') !== (pr.filieres || []).join('|') || reg !== pr.region)) {
      pr.filieres = acts.slice(); pr.region = reg; P.filieres = acts.slice(); P.region = reg;
      Store.set({ profile: pr });
    }
    saveNow();
  })();

  renderHeader();
  updateModeLabel();
  switchTab('accueil');

  if (window.XamleRemote) {
    applyRemote(window.XamleRemote.cached());
    window.XamleRemote.setSaver(saverOn());
    paintNet(false);
    window.XamleRemote.load().then(applyRemote).catch(function (e) { console.warn('[XAMLE] Contenus hors ligne :', e.message); });
  }
})();
