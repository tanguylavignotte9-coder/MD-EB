'use strict';
/*
 * Transport routier : véhicules, trajets en temps réel, carburant, usure, navettes.
 *
 * Un trajet entre deux villes dure (temps réel strict) :
 *   conduite = distance ÷ vitesse moyenne du véhicule
 *   + une pause de 45 min toutes les 4 h 30 de conduite
 *   + un repos de 11 h toutes les 9 h de conduite (un seul chauffeur).
 *
 * Le carburant est PHYSIQUE : au départ, le véhicule utilise d'abord ce qui reste dans son
 * réservoir, puis le carburant que l'entreprise stocke dans un de ses sites de la ville de départ
 * (dépôt de véhicules en priorité), et achète le reste au marché local, au prix du marché.
 *
 * Coûts d'un véhicule : achat (amorti) ou location (par jour), chauffeur (salaire par jour,
 * versé aux habitants de sa ville de rattachement), carburant, entretien au km, révisions.
 * L'usure monte avec les kilomètres (100 % = révision obligatoire) et augmente la consommation.
 *
 * Navette : le véhicule fait des allers-retours entre deux sites de l'entreprise, charge
 * automatiquement ce qui est prévu, décharge à l'arrivée, et repart. Le joueur ne clique plus.
 */
const argent = require('./argent');
const lieux = require('./lieux');
const compta = require('./compta');
const ordres = require('./ordres');
const E = require('./entreprises');
const fret = require('./fret');
const matiere = require('./matiere');

const H = 3600000;

function vehiculeDe(ctx, ent, id) {
  const v = ctx.etat.vehicules[id];
  if (!v || v.ent !== ent.id) throw new Error('Véhicule introuvable parmi les vôtres.');
  return v;
}

/** Durée d'un trajet (heures), avec sa décomposition. */
function dureeTrajet(regles, typeId, km) {
  const T = regles.parametres.transport;
  const type = regles.vehiculeParId[typeId];
  const conduite = km / type.vitesseKmH;
  const repos = Math.max(0, Math.floor((conduite - 1e-9) / T.conduiteMaxJourH));
  const pauses = Math.max(0, Math.floor((conduite - 1e-9) / T.conduiteAvantPauseH) - repos);
  return { conduite, pauses, repos, heures: conduite + pauses * T.pauseH + repos * T.reposH };
}

function carburantNecessaire(regles, veh, km) {
  const type = regles.vehiculeParId[veh.type];
  return km * type.consoHL100 / 100 * (1 + regles.parametres.transport.penaliteUsureConso * Math.min(1, veh.usure));
}

// Le dépôt de véhicules de l'entreprise dans cette ville (réduction d'entretien, plein en priorité).
function depotDans(etat, regles, ent, ville) {
  return ent.sites.map((id) => etat.sites[id]).find((s) => s.ville === ville && s.statut === 'actif' && regles.siteParId[s.type].categorie === 'depot') || null;
}

function acquerirVehicule(ctx, ent, typeId, mode, ville, nom = null) {
  const { etat, regles, t } = ctx;
  const type = regles.vehiculeParId[typeId];
  if (!type) throw new Error('Type de véhicule inconnu.');
  if (!regles.villeParId[ville]) throw new Error('Ville inconnue.');
  if (ent.statut !== 'active') throw new Error("Entreprise en cessation d'activité.");
  etat.seq.vehicule += 1;
  const id = `v${etat.seq.vehicule}`;
  const veh = {
    id, ent: ent.id, type: typeId, nom: nom || `${type.nom} n°${etat.seq.vehicule}`, mode, ville, villeAttache: ville,
    statut: 'parque', trajet: null, km: 0, usure: 0, finRevision: null, revisionAuto: true,
    reservoir: { q: 0, valeur: 0 }, ...lieux.nouveauStock(), fret: [], navette: null,
    valeurAchat: 0, valeurAmortissable: 0, amortissementAns: type.amortissementAns || 5, amorti: 0,
    restes: {}, stats: { trajets: 0 }, creeLe: t,
  };
  if (mode === 'achat') {
    if (E.argentDisponible(ent) < type.prixAchat) throw new Error('Trésorerie insuffisante pour cet achat (découvert compris).');
    argent.detruire(etat, 'equipements', ent, type.prixAchat);
    compta.investir(ent, type.prixAchat, `Achat : ${veh.nom}`, t);
    veh.valeurAchat = type.prixAchat;
    veh.valeurAmortissable = type.prixAchat;
  } else if (mode === 'location') {
    compta.journal(ent, t, `Location : ${veh.nom} (${(type.locationJour / 100).toFixed(2)} €/jour)`, 0, 'locations');
  } else {
    etat.seq.vehicule -= 1;
    throw new Error('Mode inconnu (achat ou location).');
  }
  etat.vehicules[id] = veh;
  ent.vehicules.push(id);
  return veh;
}

/** Rend un véhicule loué (garé, vide). */
function rendreVehicule(ctx, ent, veh) {
  const { etat } = ctx;
  if (veh.mode !== 'location') throw new Error("Un véhicule acheté ne se rend pas : vendez-le (à un garage ou à un autre joueur).");
  if (veh.statut !== 'parque') throw new Error('Le véhicule doit être garé.');
  if (!lieux.estVide(veh)) throw new Error("Videz d'abord le véhicule.");
  if (ordres.ordresDuLieu(etat, ent, veh.id).length) throw new Error("Annulez d'abord les ordres passés depuis ce véhicule.");
  // Le carburant qui reste dans le réservoir est rendu avec le véhicule (perte).
  if (veh.reservoir.valeur > 0) compta.ecrire(ent, 'conso_carburant', -veh.reservoir.valeur, [veh.id]);
  if (veh.reservoir.q > 0) matiere.perdre(etat, 'carburant', veh.reservoir.q);
  delete etat.vehicules[veh.id];
  ent.vehicules = ent.vehicules.filter((x) => x !== veh.id);
  for (const r of ent.regles) if (r.lieu === veh.id) r.actif = false;
}

/** Paie la manutention (déplacer des tonnes de marchandise d'un lieu à l'autre dans une ville). */
function manutention(ctx, ent, ville, tonnes, objets, forcer = false) {
  const m = Math.round(tonnes * ctx.regles.parametres.entreprises.manutentionParTonne);
  if (m <= 0) return;
  const ok = E.payer(ctx, ent, m, { vers: ctx.etat.agents[`pop:${ville}`], interne: 'manutention', poste: 'manutention', objets, forcer });
  if (!ok) throw new Error('Trésorerie insuffisante pour payer la manutention.');
}

/**
 * Déplace de la marchandise entre deux lieux de l'entreprise dans la même ville
 * (site → véhicule, véhicule → site, site → site). Retourne la quantité déplacée.
 */
function transferer(ctx, ent, de, vers, produit, q, options = {}) {
  const { regles } = ctx;
  if (de.ent !== ent.id || vers.ent !== ent.id) throw new Error('Lieu introuvable parmi les vôtres.');
  if (de.id === vers.id) throw new Error('Choisissez deux lieux différents.');
  for (const l of [de, vers]) {
    if (lieux.estVehicule(l) && l.statut !== 'parque') throw new Error(`${l.nom} n'est pas garé.`);
    // Un chantier (P4) peut recevoir ses matériaux.
    if (!lieux.estVehicule(l) && l.statut !== 'actif' && !(l === vers && l.statut === 'chantier')) throw new Error(`${l.nom} n'est pas encore en service.`);
  }
  if (de.ville !== vers.ville) throw new Error('Les deux lieux doivent être dans la même ville (sinon, il faut un trajet).');
  if (!regles.ressourceParId[produit]) throw new Error('Produit inconnu.');
  if (!lieux.accepte(regles, vers, produit)) throw new Error(lieux.raisonRefus(regles, vers, produit));
  let quantite = Math.min(q, lieux.disponible(de, produit));
  if (!options.partiel && quantite + 1e-9 < q) throw new Error('Stock disponible insuffisant.');
  const place = lieux.quantiteQuiTient(regles, vers, produit);
  if (quantite > place + 1e-9) {
    if (!options.partiel) throw new Error(`Pas assez de place : ${Math.floor(place)} unités au plus.`);
    quantite = place;
  }
  if (options.entier) quantite = Math.floor(quantite + 1e-9);
  if (!(quantite > 1e-9)) return 0;
  manutention(ctx, ent, de.ville, quantite * regles.ressourceParId[produit].poidsT, [lieux.estVehicule(de) ? de.id : vers.id], options.forcer);
  lieux.deplacer(de, vers, produit, quantite);
  return quantite;
}

// Prix actuel du carburant à la pompe (meilleure offre de vente) dans une ville.
function prixCarburant(etat, ville) {
  const m = etat.marches[ordres.cleMarche(ville, 'carburant')];
  return m.ventes[0] ? m.ventes[0].prix : m.dernierPrix;
}

/** Estimation d'un trajet (durée et coûts), pour l'affichage et l'infobulle. */
function estimerTrajet(etat, regles, ent, veh, vers) {
  const type = regles.vehiculeParId[veh.type];
  const km = regles.distances[veh.ville][vers];
  const d = dureeTrajet(regles, veh.type, km);
  const hl = carburantNecessaire(regles, veh, km);
  const prix = prixCarburant(etat, veh.ville) || 0;
  const depot = depotDans(etat, regles, ent, veh.ville);
  const reduc = depot ? regles.siteParId[depot.type].reductionEntretien || 0 : 0;
  const entretien = km * type.entretienKm * (1 - reduc);
  const chauffeur = type.chauffeurJour * d.heures / 24;
  return { km, duree: d, carburantHL: hl, prixCarburant: prix, coutCarburant: hl * prix, entretien, chauffeur, reductionDepot: reduc, total: hl * prix + entretien + chauffeur };
}

// Achète `qte` hL de carburant au marché local, directement dans le réservoir du véhicule.
function acheterCarburant(ctx, ent, veh, qte) {
  const { etat } = ctx;
  const marche = etat.marches[ordres.cleMarche(veh.ville, 'carburant')];
  let reste = qte;
  let prixMax = 0;
  for (const o of marche.ventes) {
    if (o.agent === ent.id) break; // on ne s'achète pas à soi-même
    prixMax = o.prix;
    reste -= Math.min(reste, o.qte);
    if (reste <= 0) break;
  }
  if (reste > 0) throw new Error(`Pas assez de carburant en vente à ${ctx.regles.villeParId[veh.ville].nom} pour faire le plein.`);
  const r = ordres.placerOrdre(ctx, ent, { ville: veh.ville, produit: 'carburant', sens: 'achat', prix: prixMax, qte, lieu: veh.id, reservoir: true, regle: 'plein' });
  if (r.ordre.qte > 0) ordres.annulerOrdre(etat, ent, r.ordre.id);
}

/**
 * Fait le plein pour `besoin` hL : réservoir, puis stock de l'entreprise dans la ville, puis pompe.
 * Ne modifie rien si c'est impossible (lève une erreur avant).
 */
function fairePlein(ctx, ent, veh, besoin) {
  const { etat, regles } = ctx;
  let manque = besoin - veh.reservoir.q;
  if (manque <= 1e-9) return;
  // Sites de l'entreprise dans la ville qui ont du carburant (dépôt d'abord).
  const sources = ent.sites.map((id) => etat.sites[id])
    .filter((s) => s.ville === veh.ville && s.statut === 'actif' && lieux.disponible(s, 'carburant') > 0)
    .sort((a, b) => (regles.siteParId[b.type].categorie === 'depot') - (regles.siteParId[a.type].categorie === 'depot'));
  const prises = [];
  for (const s of sources) {
    const q = Math.min(manque, lieux.disponible(s, 'carburant'));
    prises.push([s, q]);
    manque -= q;
    if (manque <= 1e-9) break;
  }
  const aAcheter = manque > 1e-9 ? Math.ceil(manque - 1e-9) : 0;
  if (aAcheter > 0) acheterCarburant(ctx, ent, veh, aAcheter); // lève une erreur si impossible
  for (const [s, q] of prises) {
    const v = lieux.retirer(s, 'carburant', q);
    veh.reservoir.q += q;
    veh.reservoir.valeur += v;
  }
}

/**
 * Départ d'un véhicule garé vers une autre ville.
 * destination : site de l'entreprise dans la ville d'arrivée où décharger (facultatif).
 */
function partir(ctx, ent, veh, vers, destination = null) {
  const { etat, regles, t } = ctx;
  const type = regles.vehiculeParId[veh.type];
  if (veh.statut !== 'parque') throw new Error(veh.statut === 'route' ? 'Le véhicule est déjà en route.' : 'Le véhicule est en révision.');
  if (ent.statut !== 'active') throw new Error("Entreprise en cessation d'activité : aucun départ possible.");
  if (!regles.villeParId[vers]) throw new Error('Ville inconnue.');
  if (vers === veh.ville) throw new Error('Le véhicule est déjà dans cette ville.');
  if (veh.usure >= 1) throw new Error('Révision obligatoire avant de repartir (usure 100 %).');
  if (ordres.ordresDuLieu(etat, ent, veh.id).length) throw new Error("Annulez d'abord les ordres passés depuis ce véhicule (on ne vend pas en roulant).");
  if (destination) {
    const s = etat.sites[destination];
    if (!s || s.ent !== ent.id || s.ville !== vers) throw new Error("Le site de destination doit être un de vos sites dans la ville d'arrivée.");
  }
  const km = regles.distances[veh.ville][vers];
  const besoin = carburantNecessaire(regles, veh, km);
  fairePlein(ctx, ent, veh, besoin);
  // Carburant brûlé (au coût moyen du réservoir).
  const valeurBrulee = veh.reservoir.q > 1e-9 ? veh.reservoir.valeur * Math.min(1, besoin / veh.reservoir.q) : 0;
  veh.reservoir.q = Math.max(0, veh.reservoir.q - besoin);
  veh.reservoir.valeur = veh.reservoir.q > 1e-9 ? veh.reservoir.valeur - valeurBrulee : 0;
  compta.ecrire(ent, 'conso_carburant', -valeurBrulee, [veh.id]);
  matiere.consommer(etat, 'carburant', besoin);
  // Entretien au km (réduit si l'entreprise a un dépôt dans la ville de départ).
  const depot = depotDans(etat, regles, ent, veh.ville);
  const reduc = depot ? regles.siteParId[depot.type].reductionEntretien || 0 : 0;
  E.payerContinu(ctx, ent, veh, 'entretien', km * type.entretienKm * (1 - reduc), { puits: 'entretien', poste: 'entretien', objets: [veh.id] });
  veh.km += km;
  veh.usure += km / type.kmRevision;
  const d = dureeTrajet(regles, veh.type, km);
  veh.trajet = { de: veh.ville, vers, departT: t, arriveeT: t + Math.round(d.heures * H), km, destination, carburantHL: besoin };
  veh.statut = 'route';
  veh.ville = null;
  veh.stats.trajets += 1;
  return veh.trajet;
}

/** Arrivée : livraison du fret, déchargement dans le site de destination. */
function arriver(ctx, ent, veh) {
  const { etat, regles } = ctx;
  const tr = veh.trajet;
  veh.ville = tr.vers;
  veh.statut = 'parque';
  veh.trajet = null;
  veh.dernierTrajet = { de: tr.de, vers: tr.vers, arriveeT: tr.arriveeT };
  const livraisons = fret.livrerDansVille(ctx, veh);
  let reste = false;
  if (tr.destination && etat.sites[tr.destination]) {
    const s = etat.sites[tr.destination];
    for (const p of Object.keys(veh.stocks)) {
      const q = Math.min(lieux.disponible(veh, p), lieux.quantiteQuiTient(regles, s, p));
      if (q > 1e-9) transferer(ctx, ent, veh, s, p, q, { partiel: true, forcer: true });
      if (lieux.stock(veh, p) > 1e-6) reste = true;
    }
  }
  if (!veh.navette) {
    const nomV = regles.villeParId[tr.vers].nom;
    ctx.notifier(ent.compteId, {
      type: 'arrivee', entreprise: ent.id,
      texte: `${veh.nom} est arrivé à ${nomV}${livraisons.length ? ` (${livraisons.length} livraison(s) de fret payée(s))` : ''}${reste ? ' — une partie du chargement n\'a pas pu être déchargée (site plein)' : ''}.`,
      lien: `#/logistique/${veh.id}`,
    });
  }
}

function lancerRevision(ctx, ent, veh) {
  const type = ctx.regles.vehiculeParId[veh.type];
  if (veh.statut !== 'parque') throw new Error('Le véhicule doit être garé.');
  if (ordres.ordresDuLieu(ctx.etat, ent, veh.id).length) throw new Error("Annulez d'abord les ordres passés depuis ce véhicule.");
  const ok = E.payer(ctx, ent, type.coutRevision, { puits: 'entretien', poste: 'entretien', objets: [veh.id], libelle: `Révision de ${veh.nom}` });
  if (!ok) throw new Error('Trésorerie insuffisante pour la révision.');
  veh.statut = 'revision';
  veh.finRevision = ctx.t + type.heuresRevision * H;
}

/** Configure une navette entre deux sites de l'entreprise (dans deux villes différentes). */
function definirNavette(ctx, ent, veh, { de, vers, aller, retour, remplissageMin }) {
  const { etat, regles } = ctx;
  const A = etat.sites[de];
  const B = etat.sites[vers];
  if (!A || !B || A.ent !== ent.id || B.ent !== ent.id) throw new Error('Choisissez deux de vos sites.');
  if (A.ville === B.ville) throw new Error('Les deux sites doivent être dans deux villes différentes.');
  for (const c of [...aller, ...retour]) {
    if (!regles.ressourceParId[c.produit]) throw new Error('Produit inconnu.');
    if (!lieux.accepte(regles, veh, c.produit)) throw new Error(`${veh.nom} ne peut pas transporter : ${regles.ressourceParId[c.produit].nom}.`);
  }
  veh.navette = { de, vers, aller, retour, remplissageMin, blocage: null, depuis: ctx.t, tours: 0 };
}

function arreterNavette(veh) {
  veh.navette = null;
}

// Taux de remplissage d'un véhicule (le plus contraignant du poids et du volume).
function remplissage(regles, veh) {
  const c = lieux.capacite(regles, veh);
  const o = lieux.occupation(regles, veh);
  return Math.max(o.t / c.t, o.m3 / c.m3);
}

function bloquerNavette(ctx, ent, veh, message) {
  if (veh.navette.blocage === message) return;
  veh.navette.blocage = message;
  ctx.notifier(ent.compteId, { type: 'navette', entreprise: ent.id, texte: `Navette de ${veh.nom} bloquée : ${message}`, lien: `#/logistique/${veh.id}` });
}

/** Un pas de navette pour un véhicule garé. */
function pasNavette(ctx, ent, veh) {
  const { etat, regles } = ctx;
  const nav = veh.navette;
  const A = etat.sites[nav.de];
  const B = etat.sites[nav.vers];
  if (!A || !B) { veh.navette = null; return; }
  if (veh.usure >= 1) {
    if (veh.revisionAuto) {
      try { lancerRevision(ctx, ent, veh); } catch (e) { bloquerNavette(ctx, ent, veh, e.message); }
    }
    return;
  }
  let X;
  let Y;
  let charge;
  if (veh.ville === A.ville) { X = A; Y = B; charge = nav.aller; } else if (veh.ville === B.ville) { X = B; Y = A; charge = nav.retour; } else {
    // Le véhicule est ailleurs : il rejoint le premier site, à vide.
    try { partir(ctx, ent, veh, A.ville, A.id); nav.blocage = null; } catch (e) { bloquerNavette(ctx, ent, veh, e.message); }
    return;
  }
  if (X.statut !== 'actif') return bloquerNavette(ctx, ent, veh, `${X.nom} n'est pas en service.`);
  // 1. Décharger tout ce qui reste à bord dans le site où l'on est.
  for (const p of Object.keys(veh.stocks)) {
    const q = Math.min(lieux.disponible(veh, p), lieux.quantiteQuiTient(regles, X, p));
    if (q > 1e-9) transferer(ctx, ent, veh, X, p, q, { partiel: true, forcer: true });
  }
  // 2. Charger ce qui est prévu pour la prochaine étape.
  for (const c of charge) {
    const deja = lieux.stock(veh, c.produit);
    const voulu = c.qte - deja;
    if (voulu < 1) continue;
    const q = Math.min(voulu, lieux.disponible(X, c.produit), lieux.quantiteQuiTient(regles, veh, c.produit));
    if (q >= 1) transferer(ctx, ent, X, veh, c.produit, q, { partiel: true, entier: true, forcer: true });
  }
  // 3. Partir si le véhicule est assez rempli (ou s'il n'y a rien à charger dans ce sens).
  const plein = remplissage(regles, veh);
  if (charge.length === 0 || plein + 1e-9 >= nav.remplissageMin) {
    try {
      partir(ctx, ent, veh, Y.ville, Y.id);
      nav.blocage = null;
      nav.tours += 0.5;
    } catch (e) {
      bloquerNavette(ctx, ent, veh, e.message);
    }
  } else {
    nav.attente = `Attend d'être rempli à ${Math.round(nav.remplissageMin * 100)} % (actuellement ${Math.round(plein * 100)} %).`;
  }
}

/** Un pas pour un véhicule : salaires, location, amortissement, arrivée, révision, navette. */
function pasVehicule(ctx, ent, veh, dtJ) {
  const { etat, regles, t } = ctx;
  const type = regles.vehiculeParId[veh.type];
  const active = ent.statut === 'active';
  if (active) {
    const pop = etat.agents[`pop:${veh.villeAttache}`];
    E.payerContinu(ctx, ent, veh, 'chauffeur', type.chauffeurJour * dtJ, { vers: pop, interne: 'salaires_entreprises', poste: 'salaires', objets: [veh.id] });
  }
  if (veh.mode === 'location') {
    E.payerContinu(ctx, ent, veh, 'location', type.locationJour * dtJ, { puits: 'locations_vehicules', poste: 'locations', objets: [veh.id] });
  } else {
    E.amortir(ctx, ent, veh, veh.id, dtJ);
  }
  if (veh.statut === 'route' && t >= veh.trajet.arriveeT) arriver(ctx, ent, veh);
  if (veh.statut === 'revision' && t >= veh.finRevision) {
    veh.statut = 'parque';
    veh.usure = 0;
    veh.finRevision = null;
    if (!veh.navette) ctx.notifier(ent.compteId, { type: 'revision', entreprise: ent.id, texte: `${veh.nom} sort de révision.`, lien: `#/logistique/${veh.id}` });
  }
  if (veh.statut === 'parque' && veh.navette && active) pasNavette(ctx, ent, veh);
}

module.exports = {
  dureeTrajet, carburantNecessaire, estimerTrajet, prixCarburant, depotDans, vehiculeDe, acquerirVehicule, rendreVehicule,
  transferer, partir, arriver, lancerRevision, definirNavette, arreterNavette, remplissage, pasVehicule, manutention,
};
