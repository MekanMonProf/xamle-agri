/* XAMLE AGRI (version statique) — écrans Connexion, Code et Profil */
(function () {
  'use strict';
  var S = window.XamleStore;
  var page = document.body.dataset.page;
  if (!S.guard(page)) return;
  var st = S.get();

  /* ---------- Vrai SMS (Supabase Auth + Orange) ----------
   * SMS_REEL = false : démo, le code s'affiche à l'écran.
   * Pour tester le vrai SMS avant de basculer : ouvrir index.html?sms=1
   * (et ?sms=0 pour revenir à la démo). */
  var SMS_REEL = false;
  var SB_URL = 'https://clusojatwxulsstxlggr.supabase.co';
  var SB_KEY = 'sb_publishable_NjGgpWh0QLjZ0Q9TrdQUMQ_pGonbzh9';
  var q = location.search;
  if (/[?&]sms=1/.test(q)) st = S.set({ smsReel: true });
  if (/[?&]sms=0/.test(q)) st = S.set({ smsReel: false });
  function reel() { var v = S.get().smsReel; return v === undefined ? SMS_REEL : !!v; }
  function intl(phone) { return '+221' + String(phone || '').replace(/\D/g, '').slice(-9); }
  function sbAuth(path, body) {
    return fetch(SB_URL + '/auth/v1/' + path, {
      method: 'POST',
      headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.msg || j.message || j.error_description || ('HTTP ' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }
  function sendSms(phone) { return sbAuth('otp', { phone: intl(phone), channel: 'sms' }); }
  function smsErr(e) {
    if (e && e.status === 429) return 'Trop de demandes. Attendez une minute puis réessayez.';
    if (!navigator.onLine) return 'Pas de connexion internet. Réessayez quand le réseau revient.';
    return "Le SMS n'a pas pu partir. Réessayez dans un instant.";
  }
  function busy(btn, on, txt) {
    if (!btn) return;
    if (on) { btn.dataset.txt = btn.textContent; btn.textContent = txt; btn.disabled = true; btn.style.opacity = '.6'; }
    else { btn.textContent = btn.dataset.txt || btn.textContent; btn.disabled = false; btn.style.opacity = ''; }
  }

  function showError(el, msg) {
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('hidden', !msg);
  }

  /* ---------- Connexion ---------- */
  if (page === 'connexion') {
    var form = document.getElementById('login-form');
    var tel = document.getElementById('tel');
    var err = document.getElementById('tel-error');
    var lang = st.lang || 'FR';
    if (st.phone) tel.value = st.phone;

    function paintLang() {
      document.querySelectorAll('[data-lang]').forEach(function (b) {
        var on = b.dataset.lang === lang;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      document.getElementById('wo-note').classList.toggle('hidden', lang !== 'WO');
    }
    document.querySelectorAll('[data-lang]').forEach(function (b) {
      b.addEventListener('click', function () { lang = b.dataset.lang; S.set({ lang: lang }); paintLang(); });
    });
    paintLang();

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var d = tel.value.replace(/\D/g, '');
      if (d.length === 12 && d.indexOf('221') === 0) d = d.slice(3);
      if (!/^7[05678]\d{7}$/.test(d)) {
        tel.classList.add('border-red-500');
        showError(err, 'Entrez un numéro sénégalais valide (9 chiffres, commençant par 70, 75, 76, 77 ou 78).');
        tel.focus();
        return;
      }
      if (reel()) {
        var btn = form.querySelector('button[type=submit]');
        showError(err, ''); busy(btn, true, 'Envoi du SMS…');
        sendSms(d).then(function () {
          S.set({ phone: S.formatPhone(d), lang: lang, otp: null, smsSent: true, otpTime: Date.now(), otpAttempts: 0 });
          location.href = 'code.html';
        }).catch(function (ex) { busy(btn, false); showError(err, smsErr(ex)); });
        return;
      }
      S.set({ phone: S.formatPhone(d), lang: lang, otp: String(Math.floor(100000 + Math.random() * 900000)), otpTime: Date.now(), otpAttempts: 0 });
      location.href = 'code.html';
    });
  }

  /* ---------- Code ---------- */
  if (page === 'code') {
    var otpEl = document.getElementById('otp-value');
    var phoneEl = document.getElementById('otp-phone');
    var errEl = document.getElementById('otp-error');
    var infoEl = document.getElementById('otp-info');
    var inputs = Array.prototype.slice.call(document.querySelectorAll('.otp-input'));
    otpEl.textContent = st.otp;
    phoneEl.textContent = st.phone || '';
    var REEL = reel();
    if (REEL) { var dn = otpEl.closest('.demo-note'); if (dn) dn.classList.add('hidden'); }

    document.getElementById('resend').addEventListener('click', function () {
      if (REEL) {
        var rb = this; showError(errEl, ''); busy(rb, true, 'Envoi…');
        sendSms(st.phone).then(function () {
          busy(rb, false); S.set({ otpTime: Date.now(), otpAttempts: 0 });
          showError(infoEl, 'Nouveau code envoyé par SMS.');
          inputs.forEach(function (i) { i.value = ''; }); inputs[0].focus();
        }).catch(function (ex) { busy(rb, false); showError(errEl, smsErr(ex)); });
        return;
      }
      st = S.set({ otp: String(Math.floor(100000 + Math.random() * 900000)), otpTime: Date.now(), otpAttempts: 0 });
      otpEl.textContent = st.otp;
      showError(errEl, '');
      showError(infoEl, 'Nouveau code généré.');
      inputs.forEach(function (i) { i.value = ''; });
      inputs[0].focus();
    });

    document.getElementById('otp-form').addEventListener('submit', function (e) {
      e.preventDefault();
      st = S.get();
      var code = inputs.map(function (i) { return i.value; }).join('');
      var attempts = (st.otpAttempts || 0) + 1;
      S.set({ otpAttempts: attempts });
      showError(infoEl, '');
      if (attempts > 5) { S.set({ otp: null, smsSent: false }); location.replace('index.html'); return; }
      if (Date.now() - (st.otpTime || 0) > 600000) { showError(errEl, 'Code expiré. Demandez un nouveau code.'); return; }
      if (REEL) {
        if (!/^\d{6}$/.test(code)) { showError(errEl, 'Entrez les 6 chiffres reçus par SMS.'); return; }
        var vb = e.target.querySelector('button[type=submit]'); busy(vb, true, 'Vérification…');
        sbAuth('verify', { type: 'sms', phone: intl(st.phone), token: code }).then(function (j) {
          st = S.set({ verified: true, otp: null, smsSent: false, otpAttempts: 0, session: {
            access_token: j.access_token, refresh_token: j.refresh_token,
            expires_at: j.expires_at || (Math.floor(Date.now() / 1000) + (j.expires_in || 3600)),
            user_id: j.user && j.user.id } });
          location.replace(st.profile ? 'app.html' : 'profil.html');
        }).catch(function (ex) {
          busy(vb, false);
          inputs.forEach(function (i) { i.classList.add('border-red-500'); });
          showError(errEl, ex && ex.status >= 500 ? 'Le serveur ne répond pas. Réessayez.' : 'Code incorrect ou expiré. Vérifiez les 6 chiffres.');
        });
        return;
      }
      if (code === st.otp) {
        st = S.set({ verified: true, otp: null, otpAttempts: 0 });
        location.replace(st.profile ? 'app.html' : 'profil.html');
      } else {
        inputs.forEach(function (i) { i.classList.add('border-red-500'); });
        showError(errEl, 'Code incorrect. Vérifiez les 6 chiffres.');
      }
    });
  }

  /* ---------- Profil ---------- */
  if (page === 'profil') {
    var f = document.getElementById('profil-form');
    var p = st.profile;
    // Photo de profil et logo : réduits à 256 px et gardés sur le téléphone
    var imgs = { photo: (p && p.photo) || '', logo: (p && p.logo) || '' };
    function showImg(k) {
      var prev = document.getElementById(k + '-prev');
      prev.classList.toggle('hidden', !imgs[k]); if (imgs[k]) prev.src = imgs[k];
      document.getElementById(k + '-del').classList.toggle('hidden', !imgs[k]);
      var ic = document.querySelector('#' + k + '-pick svg, #' + k + '-pick i'); if (ic) ic.style.display = imgs[k] ? 'none' : '';
    }
    function shrink(file, k) {
      var fr = new FileReader();
      fr.onload = function () {
        var im = new Image();
        im.onload = function () {
          var max = 256, r = Math.min(1, max / Math.max(im.width, im.height));
          var c = document.createElement('canvas'); c.width = Math.round(im.width * r); c.height = Math.round(im.height * r);
          var g = c.getContext('2d');
          if (k === 'photo') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
          g.drawImage(im, 0, 0, c.width, c.height);
          imgs[k] = k === 'logo' && /png|webp|gif|svg/i.test(file.type) ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.82);
          showImg(k);
        };
        im.src = fr.result;
      };
      fr.readAsDataURL(file);
    }
    ['photo', 'logo'].forEach(function (k) {
      var inp = document.getElementById(k + '-in');
      document.getElementById(k + '-pick').addEventListener('click', function () { inp.click(); });
      inp.addEventListener('change', function () { if (inp.files && inp.files[0]) shrink(inp.files[0], k); inp.value = ''; });
      document.getElementById(k + '-del').addEventListener('click', function () { imgs[k] = ''; showImg(k); });
      showImg(k);
    });
    if (p) {
      p.filieres = S.normFilieres(p.filieres);
      f.name.value = p.name;
      f.org.value = p.org || '';
      f.region.value = p.region;
      f.querySelectorAll('input[name="type"]').forEach(function (r) { r.checked = r.value === p.type; });
      f.querySelectorAll('input[name="filieres[]"]').forEach(function (c) { c.checked = p.filieres.indexOf(c.value) !== -1; });
      document.getElementById('profil-submit').textContent = 'Enregistrer';
      document.getElementById('profil-back').setAttribute('href', 'app.html');
    }
    // Structure déjà formalisée : le nom et le statut viennent du dossier envoyé (cohérence avec « Mes documents »)
    var dz = (st.state && st.state.dossier) || null, locked = !!(dz && dz.envoyeLe && dz.nom);
    var typeFromCat = { SEUL: 'PRODUCTEUR', PETIT: 'GIE', GRAND: 'COOPERATIVE' };
    if (locked) {
      f.org.value = dz.nom; f.org.readOnly = true; f.org.classList.add('bg-slate-100');
      var want = typeFromCat[dz.membresCat];
      Array.prototype.forEach.call(f.querySelectorAll('input[name="type"]'), function (r) {
        if (want) r.checked = r.value === want;
        r.disabled = !!want && r.value !== want;
        if (r.disabled) r.parentNode.style.opacity = '0.45';
      });
      var addNote = function (el, txt) {
        var n = document.createElement('p'); n.className = 'text-[12.5px] text-slate-600'; n.textContent = txt; el.appendChild(n);
      };
      addNote(f.org.parentNode, 'Nom et statut de votre structure formalisée. Pour les changer, contactez votre conseiller.');
      // Filières = activités du dossier ; région = celle du dossier
      var acts = S.normFilieres(dz.activites && dz.activites.length ? dz.activites : String(dz.activite || '').split(', '));
      var filBoxes = f.querySelectorAll('input[name="filieres[]"]');
      if (acts.length) Array.prototype.forEach.call(filBoxes, function (c) {
        c.checked = acts.indexOf(c.value) !== -1; c.disabled = true;
        if (!c.checked) c.parentNode.style.opacity = '0.45';
      });
      var regOpts = Array.prototype.map.call(f.region.options, function (o) { return o.value || o.text; });
      if (dz.commune && regOpts.indexOf(dz.commune) !== -1) f.region.value = dz.commune;
      f.region.disabled = true; f.region.classList.add('bg-slate-100');
      addNote(f.region.parentNode, 'Région de votre structure formalisée. Pour la changer, contactez votre conseiller.');
      if (filBoxes.length) addNote(filBoxes[0].closest('fieldset'), 'Activités de votre dossier formalisé. Pour les changer, contactez votre conseiller.');
    }
    if (p && p.marketName) f.marketName.value = p.marketName;

    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = f.name.value.trim();
      var typeEl = f.querySelector('input[name="type"]:checked');
      var fil = Array.prototype.map.call(f.querySelectorAll('input[name="filieres[]"]:checked'), function (c) { return c.value; });
      var org = f.org.value.trim();
      var errors = {
        name: name.length < 2 || name.length > 60 ? 'Indiquez votre nom complet.' : '',
        type: typeEl ? '' : "Choisissez un type d'acteur.",
        filieres: fil.length ? '' : 'Choisissez au moins une filière.',
        org: org.length > 60 ? '60 caractères maximum.' : ''
      };
      Object.keys(errors).forEach(function (k) { showError(document.getElementById('err-' + k), errors[k]); });
      if (Object.keys(errors).some(function (k) { return errors[k]; })) return;

      var profile = { name: name, type: typeEl.value, org: org, region: f.region.value, filieres: fil, phone: st.phone || '', lang: st.lang || 'FR', photo: imgs.photo, logo: imgs.logo, marketName: f.marketName.value.trim().slice(0, 40) };
      var cur = S.get();
      var state = cur.state || S.defaultState(profile);
      state.orgName = org || 'Votre structure';
      // Dossier pas encore envoyé : on garde le même nom et le même statut que le profil
      if (state.dossier && !state.dossier.envoyeLe) {
        if (org) state.dossier.nom = org;
        var cat = { PRODUCTEUR: 'SEUL', GIE: 'PETIT', COOPERATIVE: 'GRAND' }[typeEl.value];
        if (cat) state.dossier.membresCat = cat;
        // … et les mêmes activités et la même région
        state.dossier.activites = fil.slice(); state.dossier.activite = fil.join(', ');
        state.dossier.commune = f.region.value;
      }
      S.set({ profile: profile, state: state });
      // Vérifie que le téléphone a bien enregistré (mémoire pleine = rien n'est gardé)
      var back = S.get().profile || {};
      if (!S.saved || back.region !== profile.region || (back.filieres || []).join('|') !== fil.join('|') || back.type !== profile.type) {
        var box = document.getElementById('err-save') || (function () { var x = document.createElement('p'); x.id = 'err-save'; x.className = 'field-error'; f.appendChild(x); return x; })();
        box.classList.remove('hidden');
        box.textContent = 'Le téléphone n\'a pas pu enregistrer (mémoire de l\'appli pleine). Retirez une photo (photo, logo, cartes) puis réessayez, ou contactez votre conseiller.';
        box.scrollIntoView({ block: 'center' });
        return;
      }
      location.replace('app.html');
    });
  }
})();
