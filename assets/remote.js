/* =====================================================================
 * XAMLE AGRI — lecture des contenus depuis Supabase
 * Les contenus (opportunités, annuaire, guides, stocks B2B) viennent de la
 * base Supabase. Une copie est gardée dans le téléphone pour le hors-ligne.
 * Si la base ne répond pas, l'application garde les données de assets/data.js.
 * ===================================================================== */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://clusojatwxulsstxlggr.supabase.co';
  // Clé publique (publishable) : faite pour être visible dans l'application.
  // La sécurité repose sur les règles d'accès (RLS) de chaque table.
  var SUPABASE_KEY = 'sb_publishable_NjGgpWh0QLjZ0Q9TrdQUMQ_pGonbzh9';
  var CACHE_KEY = 'xamle_remote_v1';

  function get(path) {
    return fetch(SUPABASE_URL + '/rest/v1/' + path, {
      headers: { apikey: SUPABASE_KEY, Accept: 'application/json' }
    }).then(function (r) {
      if (!r.ok) throw new Error('Supabase ' + r.status + ' sur ' + path.split('?')[0]);
      return r.json();
    });
  }

  function mapOpportunity(o) {
    return {
      id: o.id, type: o.type, status: o.statut, title: o.titre, org: o.organisme,
      regions: o.regions || [], filieres: (o.filieres || []).map(fil), amount: o.montant || '', deadline: o.date_limite || '',
      conditions: o.conditions || [], docs: o.pieces || [], link: o.lien || '#', source: o.source || ''
    };
  }
  function mapStructure(s) {
    return {
      id: s.id, acronym: s.sigle, name: s.nom, category: s.categorie, tag: s.etiquette || '',
      desc: s.description || '', eligibility: s.conditions || '', docs: s.pieces || [], contact: s.contact || ''
    };
  }
  function mapGuide(g) {
    // Fiche « Bon à savoir » : les champs vides gardent le texte de l'application.
    return {
      id: g.id, title: g.titre, sub: g.resume || '', cost: g.cout || '',
      why: g.avantages && g.avantages.length ? g.avantages : null,
      prepare: g.a_preparer && g.a_preparer.length ? g.a_preparer : null
    };
  }
  function mapStock(p) {
    return {
      id: p.id, category: fil(p.filiere), title: fil(p.produit), seller: p.vendeur, region: p.region || '',
      stock: p.quantite, unit: p.unite, price: p.prix, formalized: p.formalise,
      availability: p.disponibilite || '', icon: p.icone || 'sprout',
      badgeBg: p.couleur || 'bg-xamle-greenPale text-xamle-green', demo: !!p.demo,
      photo: p.photo || PHOTOS[p.id] || null, phone: p.telephone || '',
      lazyPhoto: SAVER && !(p.id in PHOTOS)
    };
  }

  // Économie de données : la liste du Marché arrive sans les photos ;
  // une photo n'est téléchargée que si on la demande (et gardée ensuite).
  var SAVER = false, PHOTOS = {};
  function setSaver(on) { SAVER = !!on; }
  function stockCols() { return SAVER ? STOCK_COLS.replace(',photo', '') : STOCK_COLS; }
  function offerPhoto(id) {
    return get('stocks?select=photo&id=eq.' + encodeURIComponent(id)).then(function (rows) {
      var ph = (rows[0] && rows[0].photo) || ''; PHOTOS[id] = ph; return ph;
    });
  }

  // Le jeton secret d'une offre n'est jamais lu par l'application
  // « Pisciculture » s'affiche désormais « Poissonnerie »
  function fil(x) { return x === 'Pisciculture' ? 'Poissonnerie' : x; }
  var STOCK_COLS = 'id,filiere,produit,vendeur,region,quantite,unite,prix,formalise,disponibilite,icone,couleur,demo,cree_le,photo';   // le numéro du vendeur n'est donné qu'après son accord

  // Seulement les offres du Marché (rafraîchies à l'ouverture du Marché)
  function loadOffers() {
    return get('stocks?select=' + stockCols() + '&publie=eq.true&order=demo.asc,cree_le.desc')
      .catch(function () { return get('stocks?select=' + (SAVER ? stockCols() : '*') + '&publie=eq.true&order=demo.asc,cree_le.desc'); })
      .then(function (rows) { return rows.map(mapStock); });
  }

  function cached() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch (e) { return null; }
  }

  function load() {
    return Promise.all([
      get('opportunites?select=*&publie=eq.true&order=ordre.asc'),
      get('structures?select=*&publie=eq.true&order=ordre.asc'),
      get('guides?select=*&publie=eq.true&order=ordre.asc'),
      get('stocks?select=' + stockCols() + '&publie=eq.true&order=demo.asc,cree_le.desc')
        .catch(function () { return get('stocks?select=' + (SAVER ? stockCols() : '*') + '&publie=eq.true&order=demo.asc,cree_le.desc'); })
    ]).then(function (res) {
      var data = {
        opportunities: res[0].map(mapOpportunity),
        sae: res[1].map(mapStructure),
        guides: res[2].map(mapGuide),
        products: res[3].map(mapStock),
        loadedAt: new Date().toISOString()
      };
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) {}
      return data;
    });
  }

  function rpc(name, body) {
    return fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error('Supabase ' + r.status + ' : ' + t.slice(0, 160)); });
      return r.json();
    });
  }
  // Envoi du dossier de formalisation à l'espace conseiller → { id, numero, jeton }
  function submitDossier(payload) { return rpc('soumettre_dossier', { d: payload }); }
  // Statut du dossier (le producteur ne lit que le statut, avec son jeton)
  function dossierStatus(id, jeton) { return rpc('statut_dossier', { p_id: id, p_jeton: jeton }); }

  // Offres du Marché : publier sans compte (→ { id, jeton }) et retirer avec le jeton
  function publishOffer(o) { return rpc('publier_offre', { o: o }); }
  function removeOffer(id, jeton) { return rpc('retirer_offre', { p_id: id, p_jeton: jeton }); }

  // Mise en relation : demande d'achat, suivi par l'acheteur, demandes reçues et réponse du vendeur
  function markInterest(i) { return rpc('marquer_interet', { i: i }); }
  function followInterests(list) { return rpc('suivre_interets', { ids: list }); }
  function receivedDemands(offres) { return rpc('demandes_recues', { offres: offres }); }
  function cancelInterest(id, jeton) { return rpc('annuler_interet', { p_id: id, p_jeton: jeton }); }
  function answerDemand(id, offreJeton, ok) { return rpc('repondre_interet', { p_id: id, p_offre_jeton: offreJeton, p_accepte: ok }); }

  // Demandes d'aide (Orientation)
  function submitAide(a) { return rpc('soumettre_aide', { a: a }); }
  function followAides(list) { return rpc('suivre_aides', { liste: list }); }

  window.XamleRemote = { url: SUPABASE_URL, key: SUPABASE_KEY, load: load, loadOffers: loadOffers, setSaver: setSaver, offerPhoto: offerPhoto, cached: cached,
    submitDossier: submitDossier, dossierStatus: dossierStatus, publishOffer: publishOffer, removeOffer: removeOffer,
    markInterest: markInterest, followInterests: followInterests, receivedDemands: receivedDemands, answerDemand: answerDemand, cancelInterest: cancelInterest,
    submitAide: submitAide, followAides: followAides };
})();
