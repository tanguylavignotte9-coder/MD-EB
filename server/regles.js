'use strict';
/*
 * Chargement des règles du jeu (dossier ./regles).
 *
 * Tout ce qui décrit le monde (villes, distances, produits, recettes, paramètres)
 * est dans des fichiers JSON. Ce module :
 *   1. lit et vérifie ces fichiers (message clair en français si une erreur s'y glisse) ;
 *   2. calcule les valeurs dérivées : quels producteurs existent dans chaque ville,
 *      leur capacité (dimensionnée sur la demande de la ville), leurs coûts de transport,
 *      et un « prix de départ » par produit pour amorcer les marchés.
 *
 * Les règles sont en lecture seule pendant la partie.
 */
const fs = require('node:fs');
const path = require('node:path');

const DOSSIER_REGLES = path.join(__dirname, '..', 'regles');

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

  const r = { parametres, villes, ressources, recettes, sites, vehicules, immobilier, evenements, saisons, actus, reglages };

  // --- Index ---------------------------------------------------------------
  r.villeParId = {};
  for (const v of villes) {
    if (!/^[a-z0-9-]+$/.test(v.id)) erreur(`identifiant de ville incorrect « ${v.id} »`);
    if (r.villeParId[v.id]) erreur(`ville en double « ${v.id} »`);
    if (!(v.population > 0)) erreur(`population manquante pour ${v.id}`);
    v.tags = v.tags || [];
    v.revenuRelatif = v.revenuRelatif || 1;
    r.villeParId[v.id] = v;
  }
  r.ressourceParId = {};
  for (const p of ressources) {
    if (!/^[a-z0-9-]+$/.test(p.id)) erreur(`identifiant de produit incorrect « ${p.id} »`);
    if (!(p.poidsT > 0) || !(p.volumeM3 > 0)) erreur(`poids ou volume manquant pour le produit ${p.id}`);
    p.liquide = Boolean(p.liquide);
    p.pertesParJour = p.pertesParJour || 0;
    r.ressourceParId[p.id] = p;
  }
  r.recetteParId = {};
  for (const rec of recettes) {
    if (!r.ressourceParId[rec.sortie]) erreur(`la recette ${rec.id} produit un produit inconnu « ${rec.sortie} »`);
    rec.entrees = rec.entrees || {};
    for (const e of Object.keys(rec.entrees)) {
      if (!r.ressourceParId[e]) erreur(`la recette ${rec.id} utilise un produit inconnu « ${e} »`);
    }
    rec.implantation = rec.implantation || {};
    rec.salaireParUnite = rec.salaireParUnite || 0;
    rec.taxeParUnite = rec.taxeParUnite || 0;
    rec.coutExterne = rec.coutExterne || 0;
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
    const somme = c.tranches.reduce((a, tr) => a + tr.part, 0);
    if (Math.abs(somme - 1) > 1e-6) erreur(`les parts des tranches de demande de ${p.id} doivent faire 1 (actuellement ${somme})`);
    r.produitsConsommes.push(p.id);
  }

  // --- Rang des produits (amont → aval) -----------------------------------
  // Un produit sans intrant a le rang 0 ; sinon 1 + le rang max de ses intrants.
  // Sert à faire agir les producteurs dans le bon ordre à chaque pas.
  r.rang = {};
  const calculerRang = (produit, pile = []) => {
    if (r.rang[produit] !== undefined) return r.rang[produit];
    if (pile.includes(produit)) erreur(`cycle dans les recettes autour de ${produit}`);
    let rang = 0;
    for (const rec of recettes.filter((x) => x.sortie === produit)) {
      for (const e of Object.keys(rec.entrees)) rang = Math.max(rang, 1 + calculerRang(e, [...pile, produit]));
    }
    r.rang[produit] = rang;
    return rang;
  };
  for (const p of ressources) calculerRang(p.id);

  deriverProducteurs(r);
  verifierEntreprises(r);
  verifierMondeVivant(r);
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
  const EFFETS = ['production', 'cout', 'cours', 'demande', 'transport', 'concurrent'];
  r.evenementParId = {};
  for (const ev of r.evenements) {
    if (!/^[a-z0-9-]+$/.test(ev.id)) erreur(`identifiant d'événement incorrect « ${ev.id} »`);
    if (!['ville', 'monde'].includes(ev.portee)) erreur(`portée inconnue pour l'événement ${ev.id}`);
    if (!Array.isArray(ev.dureeH) || !(ev.dureeH[0] > 0) || ev.dureeH[1] < ev.dureeH[0]) erreur(`durée incorrecte pour l'événement ${ev.id}`);
    if (!(ev.probaJour >= 0)) erreur(`probabilité incorrecte pour l'événement ${ev.id}`);
    if (!Array.isArray(ev.causes) || !ev.causes.length) erreur(`l'événement ${ev.id} doit avoir au moins une cause`);
    if (ev.si && !r.villes.some((v) => v.tags.includes(ev.si))) erreur(`aucune ville n'a l'atout « ${ev.si} » (événement ${ev.id})`);
    for (const e of ev.effets) {
      if (!EFFETS.includes(e.type)) erreur(`effet inconnu « ${e.type} » (événement ${ev.id})`);
      if (e.produit && !r.ressourceParId[e.produit]) erreur(`produit inconnu « ${e.produit} » (événement ${ev.id})`);
      if (e.recette && !r.recetteParId[e.recette]) erreur(`recette inconnue « ${e.recette} » (événement ${ev.id})`);
      if (e.type === 'cours' && !(r.parametres.conjoncture[e.cours])) erreur(`cours mondial inconnu « ${e.cours} » (événement ${ev.id})`);
      if (e.type !== 'concurrent' && !(e.facteur > 0)) erreur(`facteur manquant (événement ${ev.id})`);
    }
    ev.mois = ev.mois || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    r.evenementParId[ev.id] = ev;
  }
  for (const section of ['cout', 'demande']) {
    for (const [cle, valeurs] of Object.entries(r.saisons[section] || {})) {
      if (cle.startsWith('_')) continue;
      if (section === 'cout' && !r.recetteParId[cle]) erreur(`saisons : recette inconnue « ${cle} »`);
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
    s.energieParUnite = s.energieParUnite || 0;
    s.coutStockageM3Jour = s.coutStockageM3Jour || 0;
    s.employesMax = s.employesMax || 0;
    r.siteParId[s.id] = s;
  }
  r.vehiculeParId = {};
  for (const v of r.vehicules) {
    if (!/^[a-z0-9-]+$/.test(v.id)) erreur(`identifiant de véhicule incorrect « ${v.id} »`);
    for (const c of ['chargeT', 'volumeM3', 'vitesseKmH', 'consoHL100', 'prixAchat', 'locationJour', 'chauffeurJour', 'kmRevision']) {
      if (!(v[c] > 0)) erreur(`le véhicule ${v.id} doit avoir « ${c} » positif`);
    }
    v.citerne = Boolean(v.citerne);
    r.vehiculeParId[v.id] = v;
  }
  for (const [nom, e] of Object.entries(r.immobilier.emplacements)) {
    if (nom.startsWith('_')) continue;
    if (!(e.prixAchat > 0 && e.loyerJour > 0 && e.min >= 0 && e.max >= e.min)) erreur(`emplacement « ${nom} » incorrect`);
  }
}

// Une ville convient-elle à un type de site ?
function siteImplantable(typeSite, ville) {
  const imp = typeSite.implantation || {};
  if (imp.si && !ville.tags.includes(imp.si)) return false;
  return true;
}

// Une recette est-elle implantée dans cette ville ?
function implantee(recette, ville) {
  const imp = recette.implantation;
  if (imp.si && !ville.tags.includes(imp.si)) return false;
  if (imp.sauf && ville.tags.includes(imp.sauf)) return false;
  return true;
}

// Ville la plus proche (y compris elle-même) qui possède un tag.
function plusProche(r, villeId, tag) {
  let meilleure = null;
  for (const v of r.villes) {
    if (!v.tags.includes(tag)) continue;
    const km = r.distances[villeId][v.id];
    if (!meilleure || km < meilleure.km) meilleure = { ville: v.id, km };
  }
  return meilleure;
}

/*
 * Pour chaque ville : liste des producteurs PNJ, demande journalière attendue,
 * capacité, stocks cibles et prix de départ.
 */
function deriverProducteurs(r) {
  const P = r.parametres.producteurs;
  r.producteursParVille = {};
  r.demandeJour = {};
  r.prixDepart = {};

  const produitsParRang = [...r.ressources].sort((a, b) => r.rang[a.id] - r.rang[b.id]).map((p) => p.id);

  for (const ville of r.villes) {
    // 1. Quel producteur fabrique chaque produit ici ? (au plus un par produit)
    const parProduit = {};
    for (const rec of r.recettes) {
      if (!implantee(rec, ville)) continue;
      if (parProduit[rec.sortie]) erreur(`deux recettes produisent ${rec.sortie} à ${ville.id} (${parProduit[rec.sortie].id} et ${rec.id})`);
      parProduit[rec.sortie] = rec;
    }

    // 2. Demande journalière : habitants, puis on remonte les filières (aval → amont).
    const demande = {};
    for (const p of r.ressources) demande[p.id] = 0;
    for (const id of r.produitsConsommes) {
      demande[id] += ville.population * r.ressourceParId[id].consommation.besoinParHabitantJour;
    }
    for (const id of [...produitsParRang].reverse()) {
      const rec = parProduit[id];
      if (!rec || demande[id] === 0) continue;
      for (const [e, q] of Object.entries(rec.entrees)) {
        if (!parProduit[e]) erreur(`${ville.id} a besoin de ${e} (pour ${rec.id}) mais aucune recette ne le fournit`);
        demande[e] += demande[id] * q;
      }
    }
    r.demandeJour[ville.id] = demande;

    // 3. Prix de départ (coût de revient + marge), de l'amont vers l'aval.
    const prix = {};
    const producteurs = [];
    for (const id of produitsParRang) {
      const rec = parProduit[id];
      if (!rec) continue;
      let transport = null;
      if (rec.transport) {
        const source = plusProche(r, ville.id, rec.transport.depuis);
        if (!source) erreur(`aucune ville n'a le tag « ${rec.transport.depuis} » (recette ${rec.id})`);
        transport = { ...source, coutParKm: rec.transport.coutParKm, mode: rec.transport.mode, coutUnitaire: Math.round(source.km * rec.transport.coutParKm) };
      }
      let cout = rec.salaireParUnite + rec.taxeParUnite + rec.coutExterne + (transport ? transport.coutUnitaire : 0);
      for (const [e, q] of Object.entries(rec.entrees)) cout += q * prix[e];
      prix[id] = Math.max(1, Math.round(cout * (1 + P.margeCible)));

      const parJour = demande[id];
      const capaciteParPas = (parJour / r.pasParJour) * P.facteurCapacite;
      const cibleStock = (parJour / 24) * P.stockCibleHeures;
      const ciblesIntrants = {};
      for (const [e, q] of Object.entries(rec.entrees)) ciblesIntrants[e] = (parJour / 24) * P.intrantsCibleHeures * q;
      const coutJourPleineCapacite = capaciteParPas * r.pasParJour * cout;
      producteurs.push({
        id: `pnj:${ville.id}:${rec.id}`,
        ville: ville.id,
        recette: rec.id,
        produit: id,
        nom: `${rec.agent} de ${ville.nom}`,
        transport,
        demandeJour: parJour,
        capaciteParPas,
        cibleStock,
        ciblesIntrants,
        tresorerieCible: Math.round(coutJourPleineCapacite * P.tresorerieJours),
      });
    }
    r.prixDepart[ville.id] = prix;
    // Ordre d'action : de l'amont vers l'aval.
    producteurs.sort((a, b) => r.rang[a.produit] - r.rang[b.produit]);
    r.producteursParVille[ville.id] = producteurs;
  }

  r.producteurParId = {};
  for (const liste of Object.values(r.producteursParVille)) for (const p of liste) r.producteurParId[p.id] = p;
}

module.exports = { chargerRegles, siteImplantable, DOSSIER_REGLES, lireChemin, ecrireChemin };
