'use strict';
/*
 * Immobilier : emplacements (locaux et terrains) et construction des sites.
 *
 * Chaque ville a un nombre LIMITÉ d'emplacements (regles/immobilier.json) : premier arrivé,
 * premier servi. On peut les acheter (le prix est versé aux habitants, propriétaires locaux)
 * ou les louer (loyer versé en continu aux habitants). On y aménage ensuite un site
 * (regles/sites.json) : les travaux coûtent de l'argent (payé à des fournisseurs hors du jeu)
 * et prennent du temps réel.
 *
 * P4 : la construction consomme aussi des MATÉRIAUX PHYSIQUES (béton, acier, planches) qu'il faut
 * livrer sur le chantier : achetés sur le marché de la ville avec le chantier comme lieu de
 * livraison, ou apportés par camion. Tant qu'il en manque, le chantier attend (statut « chantier ») ;
 * dès qu'ils sont tous là, ils sont mis en œuvre (consommés, leur valeur s'ajoute à celle du
 * bâtiment) et les travaux démarrent pour la durée prévue.
 */
const argent = require('./argent');
const lieux = require('./lieux');
const compta = require('./compta');
const E = require('./entreprises');
const matiere = require('./matiere');
const { siteImplantable } = require('../regles');
const { borner } = require('../utilitaires');
const { EPS_VIDE } = require('../constantes');


/** Prix d'un emplacement, avec sa décomposition (pour l'infobulle et le wiki). */
function prixEmplacement(regles, ville, taille, numero) {
  const def = regles.immobilier.emplacements[taille];
  const I = regles.parametres.immobilier;
  const fTaille = (ville.population / I.populationReference) ** I.exposantTaille;
  const fVariation = I.variationMin + I.variationAmplitude * (((numero * 37) % 11) / 10);
  const facteur = fTaille * ville.revenuRelatif * fVariation;
  return {
    prixAchat: Math.round(def.prixAchat * facteur / 100) * 100,
    loyerJour: Math.round(def.loyerJour * facteur),
    facteurs: { taille: fTaille, revenu: ville.revenuRelatif, variation: fVariation },
  };
}

function nombreEmplacements(regles, ville, taille) {
  const def = regles.immobilier.emplacements[taille];
  return borner(Math.round(def.base + def.parCentMilleHabitants * ville.population / 100000), def.min, def.max);
}

// Création des emplacements du monde (déterministe : aucun tirage au hasard).
// villes : seulement celles-ci (migration : les villes ajoutées) ; par défaut toutes.
function creerEmplacements(regles, etat, villes = regles.villes) {
  for (const v of villes) {
    for (const taille of Object.keys(regles.immobilier.emplacements)) {
      if (taille.startsWith('_')) continue;
      const n = nombreEmplacements(regles, v, taille);
      for (let i = 1; i <= n; i++) {
        etat.seq.emplacement += 1;
        const id = `m${etat.seq.emplacement}`;
        const p = prixEmplacement(regles, v, taille, i);
        etat.emplacements[id] = {
          id, ville: v.id, taille, numero: i, prixAchat: p.prixAchat, loyerJour: p.loyerJour,
          ent: null, mode: null, site: null, valeurAchat: 0, depuis: null,
        };
      }
    }
  }
}

function emplacementDe(ctx, ent, id) {
  const e = ctx.etat.emplacements[id];
  if (!e || e.ent !== ent.id) throw new Error('Emplacement introuvable parmi les vôtres.');
  return e;
}

/** Achat ou location d'un emplacement libre. */
function acquerir(ctx, ent, id, mode) {
  const { etat, regles, t } = ctx;
  const e = etat.emplacements[id];
  if (!e) throw new Error('Emplacement inconnu.');
  if (e.ent) throw new Error('Cet emplacement est déjà pris.');
  if (ent.statut !== 'active') throw new Error("Entreprise en cessation d'activité.");
  const pop = etat.agents[`pop:${e.ville}`];
  const nomV = regles.villeParId[e.ville].nom;
  const nomE = `${regles.immobilier.emplacements[e.taille].nom} n°${e.numero} à ${nomV}`;
  if (mode === 'achat') {
    if (E.argentDisponible(ent) < e.prixAchat) throw new Error('Trésorerie insuffisante pour cet achat (découvert compris).');
    // Un achat de terrain n'est pas une charge : c'est un investissement (au bilan, non amorti).
    argent.transferer(etat, ent, pop, e.prixAchat, 'terrains');
    compta.investir(ent, e.prixAchat, `Achat : ${nomE}`, t);
    e.valeurAchat = e.prixAchat;
  } else if (mode === 'location') {
    // Le loyer court dès maintenant (payé en continu à chaque pas).
    compta.journal(ent, t, `Location : ${nomE} (${(e.loyerJour / 100).toFixed(2)} €/jour)`, 0, 'loyers');
  } else {
    throw new Error('Mode inconnu (achat ou location).');
  }
  e.ent = ent.id;
  e.mode = mode;
  e.depuis = t;
  ent.emplacements.push(id);
  return e;
}

/** Rend un emplacement loué (le site éventuel doit être vide ; l'aménagement est perdu). */
function liberer(ctx, ent, id) {
  const { etat } = ctx;
  const e = emplacementDe(ctx, ent, id);
  if (e.mode !== 'location') throw new Error("Un emplacement acheté ne se résilie pas : vendez-le (à un acheteur PNJ ou à un autre joueur).");
  if (e.site) {
    const s = etat.sites[e.site];
    if (!lieux.estVide(s) || Object.keys(s.engages).length || s.reserve.m3 > 0) throw new Error("Videz d'abord le site (stocks, ordres ouverts).");
    for (const v of Object.values(etat.vehicules)) {
      if (v.navette && (v.navette.de === s.id || v.navette.vers === s.id)) throw new Error(`Le véhicule ${v.nom} fait une navette avec ce site : arrêtez-la d'abord.`);
    }
    // L'aménagement non amorti est perdu : on l'amortit d'un coup (charge exceptionnelle).
    const reste = s.valeurAmortissable - s.amorti;
    if (reste > 0) compta.ecrire(ent, 'amortissements', -reste, [s.id], `Abandon de l'aménagement de ${s.nom}`, ctx.t);
    s.amorti = s.valeurAmortissable;
    // On garde la valeur brute au bilan sous forme de bâtiment totalement amorti (ent.sitesFermes).
    ent.sitesFermes = (ent.sitesFermes || 0) + s.valeurConstruction;
    ent.sites = ent.sites.filter((x) => x !== s.id);
    for (const r of ent.regles) if (r.lieu === s.id || r.depuis === s.id || r.vers === s.id) r.actif = false;
    delete etat.sites[s.id];
  }
  e.ent = null;
  e.mode = null;
  e.site = null;
  e.depuis = null;
  ent.emplacements = ent.emplacements.filter((x) => x !== id);
  return e;
}

/** Lance l'aménagement d'un site sur un emplacement de l'entreprise. */
function construire(ctx, ent, id, typeId, nom = null) {
  const { etat, regles, t } = ctx;
  const e = emplacementDe(ctx, ent, id);
  const type = regles.siteParId[typeId];
  if (!type || type.pnjSeulement) throw new Error('Type de site inconnu.');
  if (e.site) throw new Error('Il y a déjà un site sur cet emplacement.');
  if (type.emplacement !== e.taille) throw new Error(`Un site « ${type.nom} » demande un ${regles.immobilier.emplacements[type.emplacement].nom.toLowerCase()}.`);
  const ville = regles.villeParId[e.ville];
  if (!siteImplantable(type, ville)) throw new Error(`« ${type.nom} » ne peut pas s'installer à ${ville.nom} (il faut l'atout « ${type.implantation.si} »).`);
  if (ent.statut !== 'active') throw new Error("Entreprise en cessation d'activité.");
  const cout = type.construction.cout;
  if (E.argentDisponible(ent) < cout) throw new Error('Trésorerie insuffisante pour ces travaux (découvert compris).');
  argent.detruire(etat, 'equipements', ent, cout);
  etat.seq.site += 1;
  const sid = `s${etat.seq.site}`;
  compta.investir(ent, cout, `Travaux : ${type.nom} à ${ville.nom}`, t);
  const aMateriaux = Object.keys(type.construction.materiaux).length > 0;
  const site = {
    id: sid, ent: ent.id, type: typeId, nom: nom || `${type.nom} de ${ville.nom}`, ville: e.ville, emplacement: id,
    statut: aMateriaux ? 'chantier' : 'construction', debutConstruction: t,
    finConstruction: aMateriaux ? null : t + type.construction.heures * 3600000,
    employes: 0, etatProd: aMateriaux ? 'chantier' : 'construction', usure: 0, entretienAuto: true,
    ...lieux.nouveauStock(),
    valeurConstruction: cout, valeurAmortissable: 0, amortissementAns: type.amortissementAns, amorti: 0,
    production: { pas: 0, jour: 0, hier: 0 }, restes: {},
  };
  etat.sites[sid] = site;
  e.site = sid;
  ent.sites.push(sid);
  return site;
}

/*
 * P5 : un joueur rachète un site PNJ fermé. La zone industrielle libérée devient un emplacement
 * du joueur dans la même ville (un de plus que ceux de départ) ; le site garde son usure.
 * `prix` couvre le terrain (au plus son prix de marché) et le bâtiment, comme une vente entre joueurs.
 */
function creerSiteOccasion(ctx, ent, type, villeId, usure, prix, nom) {
  const { etat, regles, t } = ctx;
  const ville = regles.villeParId[villeId];
  const numero = Object.values(etat.emplacements).filter((e) => e.ville === villeId && e.taille === type.emplacement).reduce((m, e) => Math.max(m, e.numero), 0) + 1;
  const p = prixEmplacement(regles, ville, type.emplacement, numero);
  etat.seq.emplacement += 1;
  const eid = `m${etat.seq.emplacement}`;
  etat.seq.site += 1;
  const sid = `s${etat.seq.site}`;
  const terrain = Math.min(prix, p.prixAchat);
  etat.emplacements[eid] = { id: eid, ville: villeId, taille: type.emplacement, numero, prixAchat: p.prixAchat, loyerJour: p.loyerJour, ent: ent.id, mode: 'achat', site: sid, valeurAchat: terrain, depuis: t };
  etat.sites[sid] = {
    id: sid, ent: ent.id, type: type.id, nom: nom || `${type.nom} de ${ville.nom}`, ville: villeId, emplacement: eid, statut: 'actif',
    debutConstruction: t, finConstruction: t, employes: 0, etatProd: 'actif', usure, entretienAuto: true,
    ...lieux.nouveauStock(),
    valeurConstruction: prix - terrain, valeurAmortissable: prix - terrain, amortissementAns: type.amortissementAns, amorti: 0,
    production: { pas: 0, jour: 0, hier: 0 }, restes: {},
  };
  ent.emplacements.push(eid);
  ent.sites.push(sid);
  compta.investir(ent, prix, `Achat d'occasion : ${nom || type.nom} à ${ville.nom}`, t);
  return etat.sites[sid];
}

/** Matériaux qui manquent encore sur un chantier : { produit: { requis, presents, manque } }. */
function materiauxManquants(regles, site) {
  const res = {};
  for (const [p, q] of Object.entries(regles.siteParId[site.type].construction.materiaux)) {
    const presents = lieux.stock(site, p);
    res[p] = { requis: q, presents, manque: Math.max(0, q - presents) };
  }
  return res;
}

// Tous les matériaux sont là : on les met en œuvre, les travaux (minutés) commencent.
function demarrerTravaux(ctx, ent, site) {
  const { etat, regles, t } = ctx;
  const type = regles.siteParId[site.type];
  let valeur = 0;
  for (const [p, q] of Object.entries(type.construction.materiaux)) {
    valeur += lieux.retirer(site, p, q);
    matiere.consommer(etat, p, q);
  }
  site.valeurMateriaux = Math.round(valeur);
  site.valeurConstruction += Math.round(valeur);
  compta.ecrire(ent, 'production_immobilisee', Math.round(valeur), [site.id], `Matériaux mis en œuvre : ${site.nom}`, t);
  site.statut = 'construction';
  site.etatProd = 'construction';
  site.debutTravaux = t;
  site.finConstruction = t + type.construction.heures * 3600000;
  ctx.notifier(ent.compteId, { type: 'construction', entreprise: ent.id, texte: `Chantier de ${site.nom} : tous les matériaux sont livrés, les travaux commencent (${type.construction.heures} h).`, lien: `#/entreprises/${ent.id}/site/${site.id}` });
}

/** Un pas : loyers des emplacements loués, chantiers, fin des travaux. */
function pasImmobilier(ctx, ent, dtJ) {
  const { etat, regles, t } = ctx;
  for (const id of ent.emplacements) {
    const e = etat.emplacements[id];
    if (e.mode === 'location') {
      const pop = etat.agents[`pop:${e.ville}`];
      E.payerContinu(ctx, ent, e, 'loyer', e.loyerJour * dtJ, { vers: pop, interne: 'loyers', poste: 'loyers', objets: [e.site || e.id] });
    }
    if (e.site) {
      const s = etat.sites[e.site];
      if (s.statut === 'chantier' && Object.values(materiauxManquants(regles, s)).every((m) => m.manque <= EPS_VIDE)) demarrerTravaux(ctx, ent, s);
      if (s.statut === 'construction' && t >= s.finConstruction) {
        s.statut = 'actif';
        s.etatProd = 'actif';
        s.valeurAmortissable = s.valeurConstruction;
        ctx.notifier(ent.compteId, { type: 'construction', entreprise: ent.id, texte: `Travaux terminés : ${s.nom} est en service.${regles.siteParId[s.type].employesMax ? ' Pensez à recruter des employés.' : ''}`, lien: `#/entreprises/${ent.id}/site/${s.id}` });
      }
      if (s.statut === 'actif') E.amortir(ctx, ent, s, s.id, dtJ);
    }
  }
}

module.exports = { prixEmplacement, nombreEmplacements, creerEmplacements, acquerir, liberer, construire, creerSiteOccasion, pasImmobilier, materiauxManquants };
