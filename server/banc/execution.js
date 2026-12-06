'use strict';
/*
 * Banc d'équilibrage — EXÉCUTION d'une simulation (un scénario, une graine).
 *
 * Mode « banc » : le moteur est exactement celui du jeu (Simulation.avancerJusqua), mais :
 *   - rien n'est écrit sur disque (pas de sauvegarde, pas de compactage, pas de WebSocket) : ce que le
 *     moteur prépare pour la base (bougies, échanges...) est simplement jeté chaque jour ;
 *     (option « mesurer la base » : la base est tenue en mémoire, sauvée toutes les 6 h et compactée
 *     chaque jour comme en production, pour mesurer sa croissance — plus lent) ;
 *   - les robots décident une fois par heure de jeu (comme les robots des jalons P3 à P5) ;
 *   - les mesures sont prises UNE fois par jour, juste après minuit (heure de Paris) ;
 *   - les DIAGNOSTICS sont capturés au moment où un problème apparaît (un essentiel mal servi, un prix
 *     hors bornes) : chaîne d'approvisionnement de ce jour-là, stocks, lots en route, qui a acheté quoi.
 *
 * Le résultat brut est ensuite analysé par analyse-simulation.js (dans le même processus), et seul
 * le résumé est renvoyé à l'orchestrateur.
 */
const crypto = require('node:crypto');
const argent = require('../moteur/argent');
const matiere = require('../moteur/matiere');
const compta = require('../moteur/compta');
const E = require('../moteur/entreprises');
const ordres = require('../moteur/ordres');
const lieux = require('../moteur/lieux');
const valorisation = require('../moteur/valorisation');
const { creerMonde, injecter } = require('./monde');
const { produitsDirects, zone, referencePropre } = require('./etiquetage');
const { analyserSimulation } = require('./analyse-simulation');
const { H } = require('../constantes');


class Arret extends Error {
  constructor() { super('Simulation arrêtée à la demande.'); this.arret = true; }
}

// Catégorie lisible d'un acheteur ou d'un vendeur (pour « qui a acheté le stock local »).
function categorie(a) {
  if (a.type === 'population') return 'habitants';
  if (a.type === 'entreprise') return a.concurrent ? 'concurrents PNJ' : 'joueurs';
  if (a.type === 'pnj') {
    if (a.genre === 'distributeur') return `comptoir de négoce de ${a.ville}`;
    if (a.genre === 'douane') return 'douane (étranger)';
    if (a.genre === 'transporteur') return 'transporteurs PNJ (carburant)';
    return 'établissements PNJ';
  }
  return a.type || 'autre';
}

/*
 * Une simulation complète. options :
 *   surProgres({ jour, jours, ms })  appelée chaque jour simulé
 *   doitArreter()                     vérifiée chaque heure (mode en série) ; vrai → arrêt propre
 *   objectifs                         contenu de regles/objectifs-equilibrage.json
 *   provoquerNonConservation          (tests) jour où l'on retire volontairement 1 € d'un compte
 */
function executerSimulation(job, options = {}) {
  const debutMs = Date.now();
  const { scenario, graine, jours, dateDepart } = job;
  const monde = creerMonde(scenario, graine, dateDepart, job.dossierRegles);
  const { sim, robots, t0 } = monde;
  const R = sim.regles;
  const etat = sim.etat;
  const objectifs = options.objectifs;
  const seuilCapture = Math.max(...objectifs.objectifs.filter((o) => o.id === 'essentiels.recuperation' || o.id === 'essentiels.horsEvenement').map((o) => o.seuil || o.moyenneMin || 0.9));
  const objPrix = objectifs.objectifs.find((o) => o.id === 'prix.horsEvenement') || { min: 0.5, max: 2 };

  // Base de données en mémoire (option « mesurer la base ») : comme en production.
  let stockage = null;
  if (scenario.options && scenario.options.mesurerBase) {
    const { Stockage } = require('../stockage');
    stockage = new Stockage(':memory:');
  }

  const villes = R.villes.map((v) => v.id);
  const consommes = R.produitsConsommes;
  const essentiels = consommes.filter((p) => R.ressourceParId[p].consommation.groupe === 'essentiel');
  const marches = Object.keys(etat.marches);

  // ---- Échanges du jour, par marché : qui achète, qui vend (quantités). Très léger : ~130 000 échanges par jour.
  const cats = new WeakMap();
  const cat = (a) => { let c = cats.get(a); if (!c) { c = categorie(a); cats.set(a, c); } return c; };
  let echangesJour = new Map();
  // Coût de l'instrumentation du banc (ce que le jeu ne calcule pas) : mesuré pour le dire dans le rapport.
  // Le crochet des échanges est appelé ~130 000 fois par jour : on n'en chronomètre qu'un appel sur
  // ECHANTILLON_ECHANGES (chronométrer chaque appel coûterait plus que le crochet lui-même).
  const ECHANTILLON_ECHANGES = 32;
  const instru = { echangesAppels: 0, echangesMsEchantillon: 0, relevesMs: 0, suiviMs: 0 };
  const noter = (cle, debut) => { instru[cle] += Number(process.hrtime.bigint() - debut) / 1e6; };
  const compterEchange = (e) => {
    // Ventes des robots (tour 3) : quantité et valeur par produit, pour le prix réalisé et le coût complet.
    const nomVendeur = e.vendeur && entRobot.get(e.vendeur.id);
    if (nomVendeur) {
      const v = robotsSuivi[nomVendeur].vendu;
      const x = v[e.marche.produit] || (v[e.marche.produit] = { q: 0, valeur: 0 });
      x.q += e.q; x.valeur += e.q * e.prix;
    }
    let m = echangesJour.get(e.marche);
    if (!m) { m = { a: {}, v: {} }; echangesJour.set(e.marche, m); }
    const ca = cat(e.acheteur); const cv = cat(e.vendeur);
    m.a[ca] = (m.a[ca] || 0) + e.q;
    m.v[cv] = (m.v[cv] || 0) + e.q;
  };
  sim.surEchange = (e) => {
    instru.echangesAppels += 1;
    if (instru.echangesAppels % ECHANTILLON_ECHANGES) { compterEchange(e); return; }
    const debut = process.hrtime.bigint();
    compterEchange(e);
    noter('echangesMsEchantillon', debut);
  };
  const echangesDe = (ville, produit) => {
    const m = echangesJour.get(etat.marches[`${ville}|${produit}`]);
    if (!m) return { acheteurs: {}, vendeurs: {} };
    const arr = (o) => Object.fromEntries(Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k, q]) => [k, Math.round(q * 100) / 100]));
    return { acheteurs: arr(m.a), vendeurs: arr(m.v) };
  };

  // ---- Relevés.
  const releves = []; // releves[d - 1] : jour d
  const debutsJours = [null, etat.dernierPas];
  const evenementsVus = new Map();
  const incidents = [];
  const episodes = new Map(); // `${ville}|${produit}` → { debut, pire, n }
  const robotsSuivi = {};
  for (const nom of Object.keys(robots)) robotsSuivi[nom] = { patrimoine: [], postes: {}, analytique: {}, missions: [], vendu: {} };
  const entRobot = new Map();
  const missionsVues = new Set();
  const tailles = [];
  const fretStats = { lotsJoueurs: 0, remunerationJoueurs: 0, lotsConvois: 0 };
  const conservation = { argent: [], matiere: [], compta: [] };
  const evenementInjecte = scenario.evenements.injection || null;
  let injecte = null;

  // Vie des sociétés PNJ au départ (les compteurs « sites ouverts » partent du nombre de sites initiaux).
  const socs0 = Object.values(etat.societes.liste);
  const pnj0 = { ouverts: socs0.reduce((a, x) => a + x.stats.sitesOuverts, 0), extensions: 0, fermetures: 0, reprises: 0, faillites: socs0.filter((x) => x.statut === 'faillite').length, total: socs0.length };

  const patrimoine = (rb) => valorisation.patrimoine(etat, R, rb.joueur).total;
  for (const [nom, rb] of Object.entries(robots)) {
    for (const id of rb.entreprises) entRobot.set(id, nom);
    robotsSuivi[nom].patrimoine.push(patrimoine(rb));
  }

  function suivreEvenements() {
    for (const ev of etat.evenements.liste) {
      if (!ev.debutReelT && ev.statut !== 'actif') continue;
      const deja = evenementsVus.get(ev.id);
      const fin = ev.finReelleT || ev.finT;
      if (deja) { deja.finT = fin; deja.statut = ev.statut; continue; }
      evenementsVus.set(ev.id, { id: ev.id, type: ev.type, nom: ev.nom, villes: [...ev.villes], ligne: ev.ligne || null, effets: ev.effets.map((x) => ({ ...x })), origine: ev.origine, debutT: ev.debutReelT || ev.debutT, finT: fin, statut: ev.statut });
    }
  }

  // Missions de fret livrées par les transporteurs robots (produit, route, type de lot, rémunération).
  function suivreMissions() {
    for (const o of etat.fret.offres) {
      if (!o.transporteur || missionsVues.has(o.id)) continue;
      const nom = entRobot.get(o.transporteur);
      if (o.pnj && etat.agents[o.transporteur] && etat.agents[o.transporteur].type === 'entreprise' && o.statut === 'livree') {
        fretStats.lotsJoueurs += 1; fretStats.remunerationJoueurs += o.paye || 0;
      }
      if (!nom || o.statut !== 'livree') continue;
      missionsVues.add(o.id);
      robotsSuivi[nom].missions.push({ produit: o.produit || 'divers', origine: o.origine, destination: o.destination, type: o.pnj ? 'lot de négociant PNJ' : o.expediteur.startsWith('pop:') ? 'mission des habitants' : 'lot d\'un joueur', paye: o.paye || 0, aLHeure: o.aLHeure !== false, km: R.distances[o.origine][o.destination] });
    }
  }

  // Comptabilité des entreprises des robots : clôtures journalières (postes et analytique).
  function suivreCompta() {
    for (const arch of sim.aEcrire.comptaJours) {
      const nom = entRobot.get(arch.entreprise);
      if (!nom) continue;
      const s = robotsSuivi[nom];
      for (const [p, m] of Object.entries(arch.postes)) s.postes[p] = (s.postes[p] || 0) + m;
      for (const [o, lignes] of Object.entries(arch.analytique || {})) {
        const a = s.analytique[o] || (s.analytique[o] = {});
        for (const [p, m] of Object.entries(lignes)) a[p] = (a[p] || 0) + m;
      }
    }
  }

  function viderEcritures() {
    for (const k of Object.keys(sim.aEcrire)) sim.aEcrire[k].length = 0;
  }

  // ---- Diagnostic d'un (ville, produit) à l'instant : la chaîne d'approvisionnement.
  function stockLocal(ville, produit) {
    const res = {};
    for (const a of Object.values(etat.agents)) {
      if (a.type === 'pnj' || a.type === 'population') {
        const q = a.stocks && a.stocks[ville] ? a.stocks[ville][produit] || 0 : 0;
        if (q > 0) res[cat(a)] = (res[cat(a)] || 0) + q;
      }
    }
    for (const s of Object.values(etat.sites)) if (s.ville === ville) { const q = lieux.stock(s, produit); if (q > 0) res['sites des joueurs'] = (res['sites des joueurs'] || 0) + q; }
    return Object.fromEntries(Object.entries(res).map(([k, q]) => [k, Math.round(q * 10) / 10]));
  }

  function producteurs(ville, produit, profondeur) {
    const res = [];
    for (const def of (R.producteursParVille[ville] || []).filter((d) => d.produit === produit)) {
      const a = etat.agents[def.id];
      if (!a) continue;
      const rec = R.recetteParId[def.recette];
      const capJour = (def.capaciteParPas || 0) * R.pasParJour * (a.echelle || 1);
      const intrants = Object.entries(rec.entrees).map(([e, q]) => {
        const st = ordres.stock(a, ville, e);
        const besoinJour = capJour * q;
        const x = { produit: e, stock: Math.round(st * 10) / 10, joursCouverture: besoinJour > 0 ? Math.round((st / besoinJour) * 10) / 10 : null };
        if (profondeur > 0) x.amont = sourcesLocales(ville, e, profondeur - 1);
        return x;
      });
      res.push({ id: def.id, nom: a.nom || def.nom, statut: a.statut || 'actif', usure: Math.round((a.usure || 0) * 1000) / 1000, capaciteJour: Math.round(capJour), stockProduit: Math.round(ordres.stock(a, ville, produit) * 10) / 10, intrants, tresorerie: Math.round(a.argent / 100) });
    }
    return res;
  }

  function sourcesLocales(ville, produit, profondeur) {
    const res = { stockLocal: stockLocal(ville, produit) };
    // (plusieurs comptoirs possibles pour un produit : celui en activité d'abord)
    const comptoirs = (R.distributeursParVille[ville] || []).filter((d) => d.produit === produit && etat.agents[d.id]);
    const def = comptoirs.find((d) => etat.agents[d.id].statut === 'actif') || comptoirs[0];
    if (def) {
      const a = etat.agents[def.id];
      const lots = etat.fret.offres.filter((o) => o.expediteur === def.id && (o.statut === 'ouverte' || o.statut === 'en_route'));
      res.negociant = {
        id: def.id, statut: etat.agents[def.id].statut || 'actif', stock: Math.round(ordres.stock(a, ville, produit) * 10) / 10, enRoute: Math.round((a.enRoute || 0) * 10) / 10,
        sources: (def.sources || []).map((s) => (typeof s === 'string' ? s : s.ville || s.id)), sourceChoisie: a.sourceChoisie || null, tresorerie: Math.round(a.argent / 100),
        lots: lots.slice(0, 8).map((o) => ({ origine: o.origine, quantite: o.quantite, statut: o.statut, echeanceDansH: Math.round((o.echeanceT - etat.dernierPas) / H) })),
        lotsTotal: lots.length,
      };
    }
    const dou = R.douaneParVille && R.douaneParVille[ville];
    if (dou && etat.agents[dou.id]) {
      const a = etat.agents[dou.id];
      const cmds = (a.commandes || []).filter((c) => c.produit === produit);
      if (cmds.length || (dou.imports && dou.imports[produit])) res.douane = { stock: Math.round(ordres.stock(a, ville, produit) * 10) / 10, commandes: cmds.map((c) => ({ q: Math.round(c.q), arriveeDansH: Math.round((c.arriveeT - etat.dernierPas) / H) })) };
    }
    const prods = producteurs(ville, produit, profondeur);
    if (prods.length) res.producteurs = prods;
    return res;
  }

  function electricite(ville) {
    const res = etat.reseau;
    const hier = res.hier || res.jour;
    return {
      delestageMWh: Math.round((hier.delestageVilles[ville] || 0) * 10) / 10,
      prixGros: res.prixGrosVille ? res.prixGrosVille[ville] : res.prixGros,
      prixGrosMin: Math.min(...Object.values(res.prixGrosVille || {})),
      lignes: R.lignes.filter((l) => l.de === ville || l.vers === ville).map((l) => ({ id: l.id, vers: l.de === ville ? l.vers : l.de, cap: res.lignes[l.id].cap, pasSatures: hier.satLignes[l.id] || 0, saturation: Math.round(res.lignes[l.id].saturation * 100) / 100 })),
      centrales: (R.producteursParVille[ville] || []).filter((d) => d.genre === 'centrale').map((d) => ({ id: d.id, statut: (etat.agents[d.id] || {}).statut || 'actif' })),
    };
  }

  // Coût moyen du stock d'un vendeur (ce qu'il a payé ou dépensé par unité) : coût de revient d'un PNJ,
  // coût rendu d'un négociant, coût moyen du stock du site ou du véhicule d'un joueur.
  function coutVendeur(o, produit) {
    const a = etat.agents[o.agent];
    if (!a) return null;
    if (a.type === 'entreprise') { const l = etat.sites[o.lieu] || etat.vehicules[o.lieu]; return l ? Math.round(lieux.coutMoyen(l, produit)) : null; }
    const c = a.coutRendu !== undefined ? a.coutRendu : a.coutUnitaire;
    return c === undefined || c === null ? null : Math.round(c);
  }

  function diagnostic(ville, produit, jour, raison) {
    const m = etat.marches[`${ville}|${produit}`];
    const pop = etat.agents[`pop:${ville}`];
    const d = {
      jour, ville, produit, raison,
      servi: pop.besoinHier && pop.besoinHier[produit] ? Math.round((pop.consoHier[produit] / pop.besoinHier[produit]) * 1000) / 1000 : null,
      besoin: pop.besoinHier ? Math.round(pop.besoinHier[produit] || 0) : null,
      prix: m.dernierPrix, prixDepart: R.prixDepart[ville][produit],
      offresVente: m.ventes.slice(0, 3).map((o) => ({ prix: o.prix, q: Math.round(o.qte * 10) / 10, qui: cat(etat.agents[o.agent] || {}), cout: coutVendeur(o, produit) })),
      offreTotale: Math.round(m.ventes.reduce((a, o) => a + o.qte, 0) * 10) / 10,
      vendeurs: new Set(m.ventes.map((o) => o.agent)).size,
      echangesDuJour: echangesDe(ville, produit),
      chaine: R.ressourceParId[produit].conditionnement === 'reseau' ? { electricite: electricite(ville) } : sourcesLocales(ville, produit, 1),
    };
    return d;
  }

  // ---- Changements de statut des établissements PNJ (fermetures, reprises...), jour par jour.
  const statutsPnj = new Map();
  const transitionsPnj = [];
  function suivreStatutsPnj(d) {
    for (const a of Object.values(etat.agents)) {
      if (a.type !== 'pnj' || !a.produit || !a.statut) continue;
      const avant = statutsPnj.get(a.id);
      if (avant !== undefined && avant !== a.statut && transitionsPnj.length < 2000) transitionsPnj.push({ jour: d, id: a.id, ville: a.ville, produit: a.produit, de: avant, vers: a.statut });
      statutsPnj.set(a.id, a.statut);
    }
  }

  // ---- Retour lent des prix : joursMax jours après la fin d'un événement, pour les marchés qu'il visait
  // directement et qui ne sont pas revenus à ±tolerance de leur niveau d'avant, on capture le prix, le coût
  // du stock des vendeurs, l'offre et les sites PNJ fermés pendant l'événement.
  const oPR = objectifs.objectifs.find((o) => o.id === 'prix.recuperation') || {};
  const propagation = objectifs.propagation;
  const chauffe = (objectifs.periodeChauffe && objectifs.periodeChauffe.joursIgnores) || 0;
  const recuperationsVues = new Set();
  const jourDe = (t) => { let k = 1; while (k + 1 < debutsJours.length && debutsJours[k + 1] <= t) k += 1; return k; };
  // Influence des événements vus sur un marché (même règle que l'étiquetage du rapport, récupération comprise).
  const zones = new Map();
  const zoneDe = (ev) => { if (!zones.has(ev.id)) zones.set(ev.id, zone(R, ev, propagation)); return zones.get(ev.id); };
  const touche = (ev, k) => { const z = zoneDe(ev); return z.direct.has(k) || z.indirect.has(k); };
  const influence = (k, x) => [...evenementsVus.values()].some((ev) => { const a = jourDe(ev.debutT); const b = ev.finT ? jourDe(ev.finT) : Infinity; return x >= a && x <= b + (propagation.joursRecuperation || 0) && touche(ev, k); });
  const autreEnCours = (k, x, id) => [...evenementsVus.values()].some((ev) => ev.id !== id && x >= jourDe(ev.debutT) && (!ev.finT || ev.finT > etat.dernierPas || x <= jourDe(ev.finT)) && touche(ev, k));
  function capturerRetoursLents(d) {
    if (!oPR.joursMax) return;
    for (const ev of evenementsVus.values()) {
      if (recuperationsVues.has(ev.id) || !ev.finT || ev.finT > etat.dernierPas) continue;
      const d1 = jourDe(ev.debutT); const d2 = jourDe(ev.finT);
      if (d < d2 + oPR.joursMax) continue;
      recuperationsVues.add(ev.id);
      const prods = [...produitsDirects(R, ev)].filter((p) => etat.marches[`${villes[0]}|${p}`]);
      const vs = ev.villes && ev.villes.length ? ev.villes : villes;
      const cas = [];
      for (const v of vs) for (const p of prods) {
        const k = `${v}|${p}`;
        const i = marches.indexOf(k);
        if (i < 0) continue;
        // Niveau NORMAL (tour 3) : derniers jours où aucun événement n'influençait ce marché, sinon le prix de départ ;
        // pas de diagnostic si un autre événement touche encore ce marché (le retard n'est pas le sien).
        const propre = referencePropre((x) => (releves[x - 1] ? releves[x - 1].prix[i] : NaN), (x) => !influence(k, x), d1, { debut: chauffe + 1 });
        const ref = propre ? propre.niveau : (R.prixDepart[v] && R.prixDepart[v][p]) || null;
        if (!ref || autreEnCours(k, d, ev.id)) continue;
        const prix = etat.marches[k].dernierPrix;
        if (prix == null || Math.abs(prix / ref - 1) <= oPR.tolerance) continue;
        cas.push({ v, p, ref, ecart: prix / ref - 1 });
      }
      cas.sort((a, b) => Math.abs(b.ecart) - Math.abs(a.ecart));
      for (const c of cas.slice(0, 4)) {
        if (incidents.length >= 500) break;
        const x = diagnostic(c.v, c.p, d, `prix pas revenu ${oPR.joursMax} jours après la fin de « ${ev.nom} » (${c.ecart >= 0 ? '+' : ''}${Math.round(c.ecart * 100)} % du niveau d'avant)`);
        x.recuperation = {
          evenement: ev.id, prixAvant: Math.round(c.ref), ecart: Math.round(c.ecart * 1000) / 1000, finJour: d2,
          sitesFermes: transitionsPnj.filter((t) => t.produit === c.p && t.jour >= d1 && t.jour <= d2 && t.vers !== 'actif').map((t) => ({ jour: t.jour, id: t.id, ville: t.ville, vers: t.vers })).slice(0, 8),
          sitesRepris: transitionsPnj.filter((t) => t.produit === c.p && t.jour > d2 && t.vers === 'actif').length,
        };
        incidents.push(x);
      }
    }
  }

  // ---- Relevé quotidien.
  function relever(d) {
    suivreStatutsPnj(d);
    capturerRetoursLents(d);
    let somme = 0;
    for (const a of Object.values(etat.agents)) somme += a.argent;
    const masse = argent.masseMonetaire(etat);
    const solde = argent.soldeTheorique(etat);
    if (masse !== solde || masse !== somme) conservation.argent.push({ jour: d, masse, solde, somme });
    const ecM = matiere.ecarts(etat, R);
    if (ecM.length) conservation.matiere.push({ jour: d, produits: ecM.map((e) => ({ produit: e.produit, ecart: e.ecart })) });
    for (const id of etat.idsEntreprises) {
      const ent = etat.agents[id];
      const stocks = E.valeurStocks(etat, ent);
      const actif = E.immobilisations(etat, ent).net + stocks + ent.argent;
      const passif = ent.compta.capital - ent.compta.dividendes + compta.resultatCumule(ent, stocks);
      if (compta.tresorerieTheorique(ent) !== ent.argent) conservation.compta.push({ jour: d, entreprise: ent.nom, probleme: 'trésorerie ≠ écritures' });
      else if (Math.abs(actif - passif) >= 1) conservation.compta.push({ jour: d, entreprise: ent.nom, probleme: `bilan déséquilibré de ${actif - passif} c` });
    }
    const servi = {};
    for (const v of villes) {
      const pop = etat.agents[`pop:${v}`];
      servi[v] = {};
      for (const p of consommes) {
        const b = pop.besoinHier ? pop.besoinHier[p] || 0 : 0;
        servi[v][p] = b > 0 ? Math.min(1, (pop.consoHier[p] || 0) / b) : null;
      }
    }
    const prix = new Float64Array(marches.length);
    marches.forEach((k, i) => { const x = etat.marches[k].dernierPrix; prix[i] = x == null ? NaN : x; });
    const res = etat.reseau;
    const hier = res.hier || res.jour;
    const socs = Object.values(etat.societes.liste);
    const r = {
      jour: d, masse, flux: { ...etat.flux.hier }, servi, prix,
      lignesSat: Object.entries(hier.satLignes || {}).filter(([, n]) => n > 0).map(([id]) => id),
      delestage: { ...(hier.delestageVilles || {}) },
      elecEcart: (() => { const xs = Object.values(res.prixGrosVille || {}); return xs.length ? Math.max(...xs) / Math.max(1, Math.min(...xs)) : 1; })(),
      pnj: {
        actives: socs.filter((x) => x.statut === 'active').length, faillites: socs.filter((x) => x.statut === 'faillite').length, total: socs.length,
        ouverts: socs.reduce((a, x) => a + x.stats.sitesOuverts, 0), extensions: socs.reduce((a, x) => a + x.stats.extensions, 0),
        fermetures: socs.reduce((a, x) => a + x.stats.fermetures, 0), reprises: socs.reduce((a, x) => a + x.stats.reprises, 0), renflouements: socs.reduce((a, x) => a + (x.stats.renflouements || 0), 0),
        // comptoirs de négoce par état (actif, chantier, liquidation, abandonne) et leur trésorerie (centimes)
        comptoirs: R.distributeurs.reduce((m, dd) => { const x = etat.agents[dd.id]; if (x) { const st = x.statut || 'actif'; m[st] = (m[st] || 0) + 1; m.tresorerie += x.argent; } return m; }, { tresorerie: 0 }),
      },
      convois: etat.statsConvois && etat.statsConvois.hier ? etat.statsConvois.hier.lots : 0,
    };
    fretStats.lotsConvois += r.convois;
    releves.push(r);
    // Diagnostics capturés MAINTENANT (la chaîne d'approvisionnement de ce jour-là).
    for (const v of villes) {
      for (const p of essentiels) {
        const s = servi[v][p];
        const cle = `${v}|${p}`;
        const ep = episodes.get(cle);
        if (s !== null && s < seuilCapture) {
          if (!ep) { episodes.set(cle, { debut: d, pire: s, n: 1 }); if (incidents.length < 400) incidents.push(diagnostic(v, p, d, 'essentiel mal servi (premier jour)')); }
          else if (s < ep.pire - 0.02 && ep.n < 3 && incidents.length < 400) { ep.pire = s; ep.n += 1; incidents.push(diagnostic(v, p, d, 'essentiel mal servi (pire jour)')); }
        } else if (ep) episodes.delete(cle);
      }
    }
    if (d > 1) {
      marches.forEach((k, i) => {
        const [v, p] = k.split('|');
        const ref = R.prixDepart[v] && R.prixDepart[v][p];
        if (!ref || Number.isNaN(prix[i])) return;
        const ratio = prix[i] / ref;
        const cle = `prix:${k}`;
        if (ratio < objPrix.min || ratio > objPrix.max) {
          if (!episodes.has(cle)) { episodes.set(cle, { debut: d }); if (incidents.filter((x) => x.raison.startsWith('prix')).length < 120) incidents.push(diagnostic(v, p, d, `prix hors bornes (×${ratio.toFixed(2)} du prix de départ)`)); }
        } else episodes.delete(cle);
      });
    }
    for (const [nom, rb] of Object.entries(robots)) robotsSuivi[nom].patrimoine.push(patrimoine(rb));
    if (d % 30 === 0 || d === jours) tailles.push({ jour: d, octets: Buffer.byteLength(JSON.stringify(etat)) });
  }

  // ---- La boucle : heure par heure (les robots décident chaque heure), relevé à chaque changement de jour.
  let jourCourant = etat.flux.jour;
  let d = 0;
  const totalH = jours * 24;
  const pasAvant = sim.mesure.pas;
  const msAvant = sim.mesure.ms;
  let robotsMs = 0;
  for (let h = 1; h <= totalH; h++) {
    if (options.doitArreter && options.doitArreter()) throw new Arret();
    if (evenementInjecte && !injecte && h === evenementInjecte.jour * 24 + 1) injecte = injecter(sim, evenementInjecte);
    sim.avancerJusqua(t0 + h * H, { tailleLot: 1e9 });
    const r0 = process.hrtime.bigint();
    for (const rb of Object.values(robots)) { rb.fournirChantiers(); rb.gerer(h); }
    robotsMs += Number(process.hrtime.bigint() - r0) / 1e6;
    const s0 = process.hrtime.bigint();
    suivreMissions();
    noter('suiviMs', s0);
    if (stockage && h % 6 === 0) { suivreCompta(); stockage.sauverSimulation(sim); }
    if (etat.flux.jour !== jourCourant) {
      jourCourant = etat.flux.jour;
      d += 1;
      debutsJours.push(etat.dernierPas);
      if (options.provoquerNonConservation === d) {
        // (Test du garde-fou : on retire 1 € d'un compte SANS écriture au grand livre — un bug volontaire.)
        etat.agents[`pop:${villes[0]}`].argent -= 100;
      }
      const s1 = process.hrtime.bigint();
      suivreEvenements();
      if (!stockage) { suivreCompta(); viderEcritures(); }
      noter('suiviMs', s1);
      const s2 = process.hrtime.bigint();
      relever(d);
      noter('relevesMs', s2);
      if (stockage) {
        const { heureLocale } = require('../temps-paris');
        const fuseau = R.parametres.temps.fuseau;
        const jourDe = (x) => heureLocale(x, fuseau).date;
        const debutJour = (x) => { const hh = heureLocale(x, fuseau); return Math.floor(x / 60000) * 60000 - (hh.heure * 60 + hh.minute) * 60000; };
        stockage.compacter(R.parametres.historique, etat.dernierPas, jourDe, debutJour);
        if (d === Math.max(1, jours - 90) || d === jours) tailles[tailles.length - 1].lignes = Object.values(stockage.statistiques().tables).reduce((a, b) => a + b, 0);
      }
      if (options.surProgres) options.surProgres({ jour: d, jours, ms: Date.now() - debutMs });
    }
  }
  // Le dernier jour se termine à minuit : on s'arrête juste après pour avoir N relevés complets.
  while (d < jours) {
    sim.avancerJusqua(etat.dernierPas + sim.regles.pasMs, { tailleLot: 1e9 });
    if (etat.flux.jour !== jourCourant) {
      jourCourant = etat.flux.jour; d += 1; debutsJours.push(etat.dernierPas);
      suivreEvenements(); if (!stockage) { suivreCompta(); viderEcritures(); }
      relever(d);
      if (options.surProgres) options.surProgres({ jour: d, jours, ms: Date.now() - debutMs });
    }
  }
  suivreEvenements();
  suivreMissions();
  const nbPas = sim.mesure.pas - pasAvant;
  const brut = {
    job, monde, robots, robotsSuivi, pnj0, releves, debutsJours, evenements: [...evenementsVus.values()], incidents, tailles, fretStats, conservation,
    marches, villes, consommes, essentiels, injecte: injecte ? injecte.id : null,
    perf: {
      ms: Date.now() - debutMs, pas: nbPas, msParPas: (sim.mesure.ms - msAvant) / Math.max(1, nbPas), msParPasMax: sim.mesure.max, robotsMs,
      // Instrumentation du banc : crochet des échanges (extrapolé de l'échantillon, compté DANS le pas), relevés
      // quotidiens et suivi des robots (hors du pas).
      instrumentation: { echangesMs: instru.echangesMsEchantillon * ECHANTILLON_ECHANGES, echangesAppels: instru.echangesAppels, relevesMs: instru.relevesMs, suiviMs: instru.suiviMs },
    },
    empreinteEtatFinal: crypto.createHash('sha256').update(JSON.stringify(etat)).digest('hex').slice(0, 16),
  };
  if (stockage) stockage.fermer();
  return analyserSimulation(brut, objectifs);
}

module.exports = { executerSimulation, categorie };
