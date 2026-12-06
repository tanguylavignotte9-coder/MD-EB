'use strict';
/*
 * Chargement des règles du jeu (dossier ./regles).
 *
 * Tout ce qui décrit le monde (villes, distances, produits, recettes, paramètres)
 * est dans des fichiers JSON. Ce module :
 *   1. lit et vérifie ces fichiers (message clair en français si une erreur s'y glisse) ;
 *   2. calcule les valeurs dérivées (voir derivation.js) : établissements PNJ de chaque ville et
 *      leur capacité (dimensionnée sur la demande nationale), négociants, ports, transporteurs,
 *      réseau électrique, et un « prix de départ » par produit pour amorcer les marchés.
 *
 * Les règles sont en lecture seule pendant la partie.
 */
const fs = require('node:fs');
const path = require('node:path');

const { deriverMonde, villesCommerce } = require('./derivation');
const { EPS_VIDE } = require('./constantes');

const DOSSIER_REGLES = path.join(__dirname, '..', 'regles');
const CONDITIONNEMENTS = ['general', 'liquide', 'alimentaire', 'vrac', 'reseau'];

function lireJson(dossier, nom) {
  const chemin = path.join(dossier, nom);
  try {
    return JSON.parse(fs.readFileSync(chemin, 'utf8'));
  } catch (e) {
    throw new Error(`Fichier de règles illisible : regles/${nom} (${e.message})`);
  }
}

// Fusion profonde (utilisée par les tests pour changer quelques paramètres).
function fusionner(cible, source) {
  for (const [cle, valeur] of Object.entries(source || {})) {
    if (valeur && typeof valeur === 'object' && !Array.isArray(valeur) && typeof cible[cle] === 'object') {
      fusionner(cible[cle], valeur);
    } else {
      cible[cle] = valeur;
    }
  }
  return cible;
}

function erreur(message) {
  throw new Error(`Règles invalides : ${message}`);
}

/*
 * SCHÉMA DES PARAMÈTRES : chaque paramètre de regles/parametres.json que le code lit, avec son type
 * (nombre, booleen, texte, liste ou objet). Il est enregistré dans server/schema-parametres.json
 * (régénéré par « npm run schema » quand on ajoute un paramètre). Une seule source de vérité pour
 * les valeurs : regles/parametres.json ; le code n'a aucune valeur de repli cachée.
 */
const SCHEMA_PARAMETRES = require('./schema-parametres.json');

function typeDe(v) {
  if (Array.isArray(v)) return 'liste';
  if (v === null) return 'nul';
  return { number: 'nombre', boolean: 'booleen', string: 'texte', object: 'objet' }[typeof v] || typeof v;
}

/** Le schéma d'un objet de paramètres : { "section.cle": type }, sans les commentaires (« _… »). */
function schemaDe(parametres) {
  const res = {};
  const parcourir = (o, prefixe) => {
    for (const [k, v] of Object.entries(o)) {
      if (k.startsWith('_')) continue;
      const chemin = prefixe ? `${prefixe}.${k}` : k;
      if (typeDe(v) === 'objet') parcourir(v, chemin);
      else res[chemin] = typeDe(v);
    }
  };
  parcourir(parametres, '');
  return res;
}

/** Refuse des paramètres où il manque une valeur attendue, ou dont le type est faux (message en français). */
function verifierParametres(parametres, schema = SCHEMA_PARAMETRES) {
  const manquants = [];
  const faux = [];
  for (const [chemin, type] of Object.entries(schema)) {
    const v = lireChemin(parametres, chemin);
    if (v === undefined) manquants.push(chemin);
    else if (typeDe(v) !== type) faux.push(`« ${chemin} » doit être de type ${type} (trouvé : ${typeDe(v)})`);
  }
  if (manquants.length) {
    erreur(`paramètre${manquants.length > 1 ? 's' : ''} manquant${manquants.length > 1 ? 's' : ''} dans regles/parametres.json : ${manquants.map((c) => `« ${c} »`).join(', ')}. Chaque paramètre doit y figurer avec sa valeur (voir docs/REGLES.md).`);
  }
  if (faux.length) erreur(`regles/parametres.json : ${faux.join(' ; ')}.`);
}

function normaliserProfil(valeurs, nom, longueur) {
  if (!Array.isArray(valeurs) || valeurs.length !== longueur || valeurs.some((v) => typeof v !== 'number' || v < 0)) {
    erreur(`le profil « ${nom} » doit contenir ${longueur} nombres positifs`);
  }
  const moyenne = valeurs.reduce((a, b) => a + b, 0) / longueur;
  if (moyenne <= 0) erreur(`le profil « ${nom} » est entièrement nul`);
  return valeurs.map((v) => v / moyenne);
}

function chargerRegles(options = {}) {
  const dossier = options.dossier || DOSSIER_REGLES;
  const parametres = fusionner(lireJson(dossier, 'parametres.json'), options.parametres);
  verifierParametres(parametres);
  const villes = lireJson(dossier, 'villes.json').villes;
  const distancesBrutes = lireJson(dossier, 'distances.json').distances;
  const ressources = lireJson(dossier, 'ressources.json').ressources;
  const recettes = lireJson(dossier, 'recettes.json').recettes;
  const sites = lireJson(dossier, 'sites.json').sites;
  const vehicules = lireJson(dossier, 'vehicules.json').vehicules;
  const immobilier = lireJson(dossier, 'immobilier.json');
  // P3 : événements, saisons, textes du journal, paramètres réglables en direct par l'administrateur.
  const evenements = lireJson(dossier, 'evenements.json').types;
  const saisons = lireJson(dossier, 'saisons.json');
  const actus = lireJson(dossier, 'actus.json');
  const reglages = lireJson(dossier, 'reglages.json').reglages;
  // P4 : filières (affichage, wiki, rapport).
  const filieres = lireJson(dossier, 'filieres.json').filieres;
  // P5 : tempéraments et identités des entreprises PNJ, lignes à haute tension.
  const temperaments = lireJson(dossier, 'temperaments.json').temperaments;
  const identites = lireJson(dossier, 'pnj-identites.json');
  const reseauElectrique = lireJson(dossier, 'reseau-electrique.json');

  const r = { parametres, villes, ressources, recettes, sites, vehicules, immobilier, evenements, saisons, actus, reglages, filieres, temperaments, identites, reseauElectrique };

  // --- Index ---------------------------------------------------------------
  r.villeParId = {};
  for (const v of villes) {
    if (!/^[a-z0-9-]+$/.test(v.id)) erreur(`identifiant de ville incorrect « ${v.id} »`);
    if (r.villeParId[v.id]) erreur(`ville en double « ${v.id} »`);
    if (!(v.population > 0)) erreur(`population manquante pour ${v.id}`);
    v.tags = v.tags || [];
    v.socle = v.socle || {};
    v.revenuRelatif = v.revenuRelatif || 1;
    r.villeParId[v.id] = v;
  }
  r.ressourceParId = {};
  for (const p of ressources) {
    if (!/^[a-z0-9-]+$/.test(p.id)) erreur(`identifiant de produit incorrect « ${p.id} »`);
    p.conditionnement = p.conditionnement || 'general';
    if (!CONDITIONNEMENTS.includes(p.conditionnement)) erreur(`conditionnement inconnu « ${p.conditionnement} » pour ${p.id}`);
    if (p.conditionnement !== 'reseau' && (!(p.poidsT > 0) || !(p.volumeM3 > 0))) erreur(`poids ou volume manquant pour le produit ${p.id}`);
    // Compatibilité P2-P3 : « liquide » = ne voyage qu'en camion-citerne.
    p.liquide = p.conditionnement === 'liquide';
    p.pertesParJour = p.pertesParJour || 0;
    if (p.exterieur && !(p.exterieur.prixMondial > 0)) erreur(`prix mondial manquant pour ${p.id}`);
    r.ressourceParId[p.id] = p;
  }
  r.recetteParId = {};
  for (const rec of recettes) {
    if (!r.ressourceParId[rec.sortie]) erreur(`la recette ${rec.id} produit un produit inconnu « ${rec.sortie} »`);
    rec.entrees = rec.entrees || {};
    for (const e of Object.keys(rec.entrees)) {
      if (!r.ressourceParId[e]) erreur(`la recette ${rec.id} utilise un produit inconnu « ${e} »`);
    }
    rec.type = rec.type || 'production';
    rec.salaireParUnite = rec.salaireParUnite || 0;
    rec.taxeParUnite = rec.taxeParUnite || 0;
    rec.coutExterne = rec.coutExterne || 0;
    rec.electriciteKWh = rec.electriciteKWh || 0;
    rec.centrale = Boolean(rec.centrale);
    rec.partout = Boolean(rec.partout);
    if (rec.centrale && !(rec.part > 0)) erreur(`la centrale ${rec.id} doit avoir une part du mix`);
    r.recetteParId[rec.id] = rec;
  }

  // --- Distances (matrice symétrique complète) -----------------------------
  r.distances = {};
  for (const a of villes) r.distances[a.id] = { [a.id]: 0 };
  for (const [a, liste] of Object.entries(distancesBrutes)) {
    for (const [b, km] of Object.entries(liste)) {
      if (!r.villeParId[a] || !r.villeParId[b]) erreur(`distance vers une ville inconnue (${a} – ${b})`);
      r.distances[a][b] = km;
      r.distances[b][a] = km;
    }
  }
  for (const a of villes) {
    for (const b of villes) {
      if (typeof r.distances[a.id][b.id] !== 'number') erreur(`distance manquante entre ${a.id} et ${b.id}`);
    }
  }

  // --- Temps -----------------------------------------------------------------
  const t = parametres.temps;
  if (!(t.pasMinutes > 0) || (24 * 60) % t.pasMinutes !== 0) erreur('temps.pasMinutes doit diviser 1440 (une journée)');
  r.pasMs = t.pasMinutes * 60 * 1000;
  r.pasParJour = (24 * 60) / t.pasMinutes;
  r.pasParHeure = 60 / t.pasMinutes;

  // --- Profils de consommation --------------------------------------------
  r.profilsHoraires = {};
  for (const [nom, v] of Object.entries(parametres.profilsHoraires)) {
    if (nom.startsWith('_')) continue;
    r.profilsHoraires[nom] = normaliserProfil(v, nom, 24);
  }
  r.profilsHebdo = {};
  for (const [nom, v] of Object.entries(parametres.profilsHebdo)) {
    if (nom.startsWith('_')) continue;
    r.profilsHebdo[nom] = normaliserProfil(v, nom, 7);
  }
  r.produitsConsommes = [];
  for (const p of ressources) {
    const c = p.consommation;
    if (!c) continue;
    if (!r.profilsHoraires[c.profilHoraire]) erreur(`profil horaire inconnu pour ${p.id}`);
    if (!r.profilsHebdo[c.profilHebdo]) erreur(`profil hebdomadaire inconnu pour ${p.id}`);
    // P4 : les tranches viennent du groupe de demande (essentiel, courant, plaisir, btp).
    if (c.groupe) {
      const g = parametres.groupesDemande[c.groupe];
      if (!g) erreur(`groupe de demande inconnu « ${c.groupe} » pour ${p.id}`);
      c.tranches = c.tranches || g.tranches;
    }
    if (!Array.isArray(c.tranches)) erreur(`tranches de demande manquantes pour ${p.id}`);
    const somme = c.tranches.reduce((a, tr) => a + tr.part, 0);
    if (Math.abs(somme - 1) > EPS_VIDE) erreur(`les parts des tranches de demande de ${p.id} doivent faire 1 (actuellement ${somme})`);
    r.produitsConsommes.push(p.id);
  }

  // --- Rang des produits (amont → aval) -----------------------------------
  // Un produit sans intrant a le rang 0 ; sinon 1 + le rang max de ses intrants.
  // Sert à faire agir les producteurs dans le bon ordre à chaque pas. L'électricité compte
  // comme un intrant pour les recettes qui en consomment (sauf les centrales elles-mêmes).
  r.rang = {};
  const calculerRang = (produit, pile = []) => {
    if (r.rang[produit] !== undefined) return r.rang[produit];
    if (pile.includes(produit)) erreur(`cycle dans les recettes autour de ${produit}`);
    let rang = 0;
    for (const rec of recettes.filter((x) => x.sortie === produit)) {
      const intrants = Object.keys(rec.entrees);
      if (rec.electriciteKWh > 0 && produit !== 'electricite' && r.ressourceParId.electricite) intrants.push('electricite');
      for (const e of intrants) rang = Math.max(rang, 1 + calculerRang(e, [...pile, produit]));
    }
    r.rang[produit] = rang;
    return rang;
  };
  for (const p of ressources) calculerRang(p.id);

  verifierEntreprises(r);
  verifierPnj(r);
  deriverMonde(r);
  verifierMondeVivant(r);
  verifierFilieres(r);
  return r;
}

// Lit une valeur de parametres par son chemin (« argent.taxeTransaction »).
function lireChemin(parametres, chemin) {
  return chemin.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), parametres);
}

function ecrireChemin(parametres, chemin, valeur) {
  const morceaux = chemin.split('.');
  let o = parametres;
  for (const k of morceaux.slice(0, -1)) o = o[k];
  o[morceaux.at(-1)] = valeur;
}

/*
 * Règles du monde vivant (P3) : événements, saisons, réglages de l'administrateur.
 */
function verifierMondeVivant(r) {
  const EFFETS = ['production', 'cout', 'cours', 'demande', 'transport', 'concurrent', 'capacite', 'douane', 'ligne'];
  r.evenementParId = {};
  for (const ev of r.evenements) {
    if (!/^[a-z0-9-]+$/.test(ev.id)) erreur(`identifiant d'événement incorrect « ${ev.id} »`);
    if (!['ville', 'monde', 'ligne'].includes(ev.portee)) erreur(`portée inconnue pour l'événement ${ev.id}`);
    if (!Array.isArray(ev.dureeH) || !(ev.dureeH[0] > 0) || ev.dureeH[1] < ev.dureeH[0]) erreur(`durée incorrecte pour l'événement ${ev.id}`);
    if (!(ev.probaJour >= 0)) erreur(`probabilité incorrecte pour l'événement ${ev.id}`);
    if (!Array.isArray(ev.causes) || !ev.causes.length) erreur(`l'événement ${ev.id} doit avoir au moins une cause`);
    if (ev.si && !r.villes.some((v) => v.tags.includes(ev.si))) erreur(`aucune ville n'a l'atout « ${ev.si} » (événement ${ev.id})`);
    for (const e of ev.effets) {
      if (!EFFETS.includes(e.type)) erreur(`effet inconnu « ${e.type} » (événement ${ev.id})`);
      if (e.produit && !r.ressourceParId[e.produit]) erreur(`produit inconnu « ${e.produit} » (événement ${ev.id})`);
      if (e.recette && !r.recetteParId[e.recette]) erreur(`recette inconnue « ${e.recette} » (événement ${ev.id})`);
      if (e.type === 'cours' && !(r.parametres.conjoncture[e.cours])) erreur(`cours mondial inconnu « ${e.cours} » (événement ${ev.id})`);
      if (e.type === 'douane' || e.type === 'ligne' ? !(e.facteur >= 0) : e.type !== 'concurrent' && !(e.facteur > 0)) erreur(`facteur manquant (événement ${ev.id})`);
      if (e.type === 'capacite' && !(e.recette && r.recetteParId[e.recette].centrale)) erreur(`l'effet « capacite » vise une centrale (événement ${ev.id})`);
    }
    ev.mois = ev.mois || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    r.evenementParId[ev.id] = ev;
  }
  for (const section of ['cout', 'demande', 'capacite']) {
    for (const [cle, valeurs] of Object.entries(r.saisons[section] || {})) {
      if (cle.startsWith('_')) continue;
      if (section !== 'demande' && !r.recetteParId[cle]) erreur(`saisons : recette inconnue « ${cle} »`);
      if (section === 'demande' && !r.ressourceParId[cle]) erreur(`saisons : produit inconnu « ${cle} »`);
      if (!Array.isArray(valeurs) || valeurs.length !== 12 || valeurs.some((x) => !(x > 0))) erreur(`saisons : « ${cle} » doit avoir 12 facteurs positifs`);
    }
  }
  // Valeurs par défaut des paramètres réglables (pour pouvoir revenir en arrière).
  r.reglageParChemin = {};
  for (const g of r.reglages) {
    const v = lireChemin(r.parametres, g.chemin);
    if (typeof v !== 'number') erreur(`réglage « ${g.chemin} » : ce paramètre n'existe pas dans parametres.json`);
    if (!(g.max > g.min)) erreur(`réglage « ${g.chemin} » : bornes incorrectes`);
    g.defaut = v;
    r.reglageParChemin[g.chemin] = g;
  }
}

/*
 * Règles propres aux entreprises des joueurs (P2) : types de sites, véhicules, emplacements.
 */
function verifierEntreprises(r) {
  r.siteParId = {};
  for (const s of r.sites) {
    if (!/^[a-z0-9-]+$/.test(s.id)) erreur(`identifiant de site incorrect « ${s.id} »`);
    if (!r.immobilier.emplacements[s.emplacement]) erreur(`le site ${s.id} demande un emplacement inconnu « ${s.emplacement} »`);
    if (s.recette && !r.recetteParId[s.recette]) erreur(`le site ${s.id} utilise une recette inconnue « ${s.recette} »`);
    if (s.recette && !(s.capaciteJour > 0 && s.employesMax > 0)) erreur(`le site ${s.id} doit avoir une capacité et des employés`);
    if (!(s.stockageM3 > 0)) erreur(`le site ${s.id} doit avoir un volume de stockage`);
    if (!(s.construction && s.construction.cout >= 0 && s.construction.heures >= 0)) erreur(`construction incorrecte pour le site ${s.id}`);
    s.implantation = s.implantation || {};
    s.construction.materiaux = s.construction.materiaux || {};
    // Place nécessaire sur le chantier pour recevoir les matériaux (avec une marge de 20 %).
    let m3 = 0;
    for (const [p, q] of Object.entries(s.construction.materiaux)) {
      const res = r.ressourceParId[p];
      if (!res || res.conditionnement === 'reseau') erreur(`le site ${s.id} demande un matériau inconnu « ${p} »`);
      if (!(q > 0)) erreur(`quantité de ${p} incorrecte pour le chantier du site ${s.id}`);
      m3 += q * res.volumeM3;
    }
    s.chantierM3 = Math.max(s.stockageM3, Math.ceil(m3 * 1.2));
    // P4 : l'électricité vient du réseau (kWh par unité produite, ou par m³ stocké et par jour).
    s.electriciteKWh = s.recette ? r.recetteParId[s.recette].electriciteKWh : 0;
    s.electriciteKWhM3Jour = s.electriciteKWhM3Jour || 0;
    s.centrale = Boolean(s.recette && r.recetteParId[s.recette].centrale);
    s.employesMax = s.employesMax || 0;
    // P5 : usure (facteur du type de site) et sites réservés aux entreprises PNJ.
    s.usureFacteur = s.usureFacteur === undefined ? 1 : s.usureFacteur;
    s.pnjSeulement = Boolean(s.pnjSeulement);
    r.siteParId[s.id] = s;
  }
  r.vehiculeParId = {};
  for (const v of r.vehicules) {
    if (!/^[a-z0-9-]+$/.test(v.id)) erreur(`identifiant de véhicule incorrect « ${v.id} »`);
    for (const c of ['chargeT', 'volumeM3', 'vitesseKmH', 'consoHL100', 'prixAchat', 'locationJour', 'chauffeurJour', 'kmRevision']) {
      if (!(v[c] > 0)) erreur(`le véhicule ${v.id} doit avoir « ${c} » positif`);
    }
    if (!Array.isArray(v.conditionnements) || !v.conditionnements.length || v.conditionnements.some((c) => !CONDITIONNEMENTS.includes(c) || c === 'reseau')) erreur(`conditionnements incorrects pour le véhicule ${v.id}`);
    // Compatibilité P2-P3 : un camion-citerne ne prend que des liquides.
    v.citerne = v.conditionnements.includes('liquide');
    r.vehiculeParId[v.id] = v;
  }
  for (const [nom, e] of Object.entries(r.immobilier.emplacements)) {
    if (nom.startsWith('_')) continue;
    if (!(e.prixAchat > 0 && e.loyerJour > 0 && e.min >= 0 && e.max >= e.min)) erreur(`emplacement « ${nom} » incorrect`);
  }
}

/*
 * Règles des entreprises PNJ (P5) : tempéraments, identités, site de chaque recette.
 */
function verifierPnj(r) {
  r.temperamentParId = {};
  for (const t of r.temperaments) {
    if (!/^[a-z0-9-]+$/.test(t.id)) erreur(`identifiant de tempérament incorrect « ${t.id} »`);
    for (const c of ['marge', 'stock', 'delaiProjet', 'patienceJours', 'poids']) if (!(t[c] > 0)) erreur(`le tempérament ${t.id} doit avoir « ${c} » positif`);
    if (!t.reaction || !['baisse', 'ailleurs', 'alliance', 'stock'].includes(t.reaction.type)) erreur(`réaction inconnue pour le tempérament ${t.id}`);
    if (t.reaction.type === 'baisse' && !(t.reaction.baisse > 0 && t.reaction.dureeJours > 0 && t.reaction.plancher > 0)) erreur(`réaction « baisse » incomplète pour ${t.id}`);
    if (!['stock', 'prix', 'rien'].includes(t.rumeur)) erreur(`réaction aux rumeurs inconnue pour ${t.id}`);
    if (typeof t.motif !== 'string' || !t.motif) erreur(`le tempérament ${t.id} doit avoir un « motif » (sa réputation en quelques mots)`);
    r.temperamentParId[t.id] = t;
  }
  if (!r.temperaments.length) erreur('aucun tempérament');
  const I = r.identites;
  for (const c of ['prenoms', 'noms', 'formes', 'metiers', 'debuts']) if (!Array.isArray(I[c]) || !I[c].length) erreur(`pnj-identites.json : « ${c} » manquant`);
  // Négoce : dépôts possibles (types de sites de stockage) et familles de produits (chaque produit transportable dans une seule).
  const N = r.parametres.negoce;
  for (const id of N.depots) if (!r.siteParId[id] || !(r.siteParId[id].stockageM3 > 0)) erreur(`negoce.depots : « ${id} » n'est pas un site de stockage`);
  r.familleNegoce = {};
  for (const [fam, liste] of Object.entries(N.familles)) {
    if (!(I.prefixes && Array.isArray(I.prefixes[`negoce-${fam}`]))) erreur(`pnj-identites.json : préfixes « negoce-${fam} » manquants`);
    for (const p of liste) {
      if (!r.ressourceParId[p]) erreur(`negoce.familles.${fam} : produit inconnu « ${p} »`);
      if (r.familleNegoce[p]) erreur(`negoce.familles : « ${p} » est dans deux familles`);
      r.familleNegoce[p] = fam;
    }
  }
  for (const p of r.ressources) if (p.conditionnement !== 'reseau' && !r.familleNegoce[p.id]) erreur(`negoce.familles : « ${p.id} » n'a pas de famille`);
  // Le site (type de bâtiment) qui sert de modèle à chaque recette : coûts, matériaux, taille d'emplacement.
  r.siteDeRecette = {};
  for (const s of r.sites) if (s.recette && !r.siteDeRecette[s.recette]) r.siteDeRecette[s.recette] = s;
  for (const rec of r.recettes) {
    if (rec.type === 'import') continue;
    if (!r.siteDeRecette[rec.id] && r.villes.some((v) => v.socle[rec.id] || rec.partout)) erreur(`aucun type de site pour la recette « ${rec.id} » (sites.json)`);
  }
  // Lignes électriques : villes connues, pas de doublon, réseau connexe.
  const vus = new Set();
  const voisins = {};
  r.lignes = [];
  for (const l of r.reseauElectrique.lignes) {
    if (!r.villeParId[l.de] || !r.villeParId[l.vers]) erreur(`ligne électrique vers une ville inconnue (${l.de} – ${l.vers})`);
    const id = `${l.de}~${l.vers}`;
    const inverse = `${l.vers}~${l.de}`;
    if (l.de === l.vers || vus.has(id) || vus.has(inverse)) erreur(`ligne électrique en double ou boucle (${id})`);
    vus.add(id);
    (voisins[l.de] = voisins[l.de] || []).push(l.vers);
    (voisins[l.vers] = voisins[l.vers] || []).push(l.de);
    r.lignes.push({ id, de: l.de, vers: l.vers, km: r.distances[l.de][l.vers], capaciteMW: l.capaciteMW || null });
  }
  const atteintes = new Set([r.villes[0].id]);
  const pile = [r.villes[0].id];
  while (pile.length) for (const v of voisins[pile.pop()] || []) if (!atteintes.has(v)) { atteintes.add(v); pile.push(v); }
  if (atteintes.size !== r.villes.length) erreur(`le réseau électrique n'est pas connexe (${atteintes.size} villes sur ${r.villes.length})`);
}

// Une ville convient-elle à un type de site ?
function siteImplantable(typeSite, ville) {
  const imp = typeSite.implantation || {};
  if (imp.si && !ville.tags.includes(imp.si)) return false;
  return true;
}

// Un véhicule (type) peut-il transporter ce produit ? Selon le conditionnement du produit.
function peutTransporter(typeVehicule, ressource) {
  return typeVehicule.conditionnements.includes(ressource.conditionnement);
}

// Nom du conditionnement, pour les messages (« Il faut un camion-benne »...).
const NOMS_CONDITIONNEMENTS = {
  general: 'un camion ordinaire (fourgon, porteur, semi-remorque)',
  liquide: 'un camion-citerne',
  alimentaire: 'une citerne alimentaire',
  vrac: 'un camion-benne',
  reseau: 'le réseau électrique',
};

/*
 * Filières (P4) : chaque produit cité doit exister, chaque site débutant aussi.
 */
function verifierFilieres(r) {
  r.filiereParId = {};
  r.filieresDuProduit = {};
  for (const p of r.ressources) r.filieresDuProduit[p.id] = [];
  for (const f of r.filieres) {
    if (!/^[a-z0-9-]+$/.test(f.id)) erreur(`identifiant de filière incorrect « ${f.id} »`);
    for (const p of f.produits) {
      if (!r.ressourceParId[p]) erreur(`filière ${f.id} : produit inconnu « ${p} »`);
      r.filieresDuProduit[p].push(f.id);
    }
    for (const s of f.debutant || []) if (!r.siteParId[s]) erreur(`filière ${f.id} : site inconnu « ${s} »`);
    r.filiereParId[f.id] = f;
  }
}

module.exports = { chargerRegles, siteImplantable, peutTransporter, NOMS_CONDITIONNEMENTS, villesCommerce, DOSSIER_REGLES, lireChemin, ecrireChemin, schemaDe, verifierParametres };
