'use strict';
/*
 * Production des sites des joueurs, employés et salaires.
 *
 * À chaque pas, un site en service :
 *  1. paie ses employés (en continu, aux habitants de la ville : leurs salaires augmentent
 *     l'épargne et donc le pouvoir d'achat de la population) ;
 *  2. paie le stockage (énergie au m³ occupé) s'il s'agit d'un entrepôt ou d'un dépôt ;
 *  3. s'il produit : fabrique au plus « capacité × (employés ÷ employés max) × durée du pas »,
 *     limité par les intrants PRÉSENTS SUR PLACE, la place libre et la trésorerie.
 *     Les intrants consommés, les achats hors simulation et l'accise entrent dans la valeur du produit.
 *
 * Quand la production est inférieure à la capacité, le site indique pourquoi
 * (manque d'intrants, stock plein, pas d'employés, trésorerie) et le joueur est prévenu.
 */
const lieux = require('./lieux');
const E = require('./entreprises');

const RAISONS = {
  actif: 'En production',
  construction: 'Travaux en cours',
  arret_personnel: 'À l\'arrêt : aucun employé',
  arret_intrants: 'À l\'arrêt : intrants manquants sur place',
  arret_place: 'À l\'arrêt : stock plein (plus de place)',
  arret_tresorerie: 'À l\'arrêt : trésorerie insuffisante',
  ralenti_intrants: 'Ralenti : pas assez d\'intrants',
  ralenti_place: 'Ralenti : presque plus de place',
  cessation: 'À l\'arrêt : entreprise en cessation d\'activité',
  stockage: 'En service',
};

// Coût hors simulation d'une unité (pétrole brut au cours mondial).
function coutExterne(etat, rec) {
  if (!rec.coutExterne) return 0;
  const indice = rec.indiceCours ? etat.cours[rec.indiceCours] || 1 : 1;
  return rec.coutExterne * indice;
}

// Nombre d'employés des entreprises de joueurs dans une ville.
function employesVille(etat, ville) {
  let n = 0;
  for (const s of Object.values(etat.sites)) if (s.ville === ville) n += s.employes;
  return n;
}

function maxEmployesVille(regles, ville) {
  return Math.floor(regles.villeParId[ville].population * regles.parametres.entreprises.partPopulationEmployable);
}

/** Recrute ou licencie (effet immédiat). */
function definirEmployes(ctx, ent, site, n) {
  const { etat, regles } = ctx;
  const type = regles.siteParId[site.type];
  if (!Number.isInteger(n) || n < 0 || n > type.employesMax) throw new Error(`Nombre d'employés entre 0 et ${type.employesMax}.`);
  const autres = employesVille(etat, site.ville) - site.employes;
  const max = maxEmployesVille(regles, site.ville);
  if (autres + n > max) throw new Error(`Plus assez de main-d'œuvre disponible à ${regles.villeParId[site.ville].nom} (${max - autres} personnes encore recrutables).`);
  site.employes = n;
}

function notifierArret(ctx, ent, site, etatProd) {
  if (etatProd === site.etatProd) return;
  const ancien = site.etatProd;
  site.etatProd = etatProd;
  const arret = etatProd.startsWith('arret_');
  // On prévient au passage à l'arrêt (une seule fois tant que la situation dure).
  if (arret && !(ancien || '').startsWith('arret_')) {
    ctx.notifier(ent.compteId, { type: 'site', entreprise: ent.id, texte: `${site.nom} — ${RAISONS[etatProd]}.`, lien: `#/entreprises/${ent.id}/site/${site.id}` });
  }
}

function pasSite(ctx, ent, site, dtJ) {
  if (site.statut !== 'actif') return;
  const { etat, regles } = ctx;
  const P = regles.parametres.entreprises;
  const type = regles.siteParId[site.type];
  const pop = etat.agents[`pop:${site.ville}`];
  const active = ent.statut === 'active';
  site.production.pas = 0;

  // 1. Salaires (chômage technique en cessation d'activité).
  if (active && site.employes > 0) {
    E.payerContinu(ctx, ent, site, 'salaires', site.employes * P.salaireJourEmploye * dtJ, { vers: pop, interne: 'salaires_entreprises', poste: 'salaires', objets: [site.id] });
  }
  // 2. Coût de stockage (énergie au m³ occupé).
  if (type.coutStockageM3Jour) {
    const occ = lieux.occupation(regles, site).m3 - site.reserve.m3;
    E.payerContinu(ctx, ent, site, 'stockage', occ * type.coutStockageM3Jour * dtJ, { puits: 'energie', poste: 'energie', objets: [site.id] });
  }
  if (!type.recette) {
    site.etatProd = active ? 'stockage' : 'cessation';
    return;
  }
  if (!active) {
    site.etatProd = 'cessation';
    return;
  }

  // 3. Production.
  const rec = regles.recetteParId[type.recette];
  // Un événement (mauvaise récolte, pénurie...) peut réduire la capacité de tous les producteurs de la ville.
  const facteurMonde = ctx.effets ? ctx.effets.production(site.ville, rec.sortie) : 1;
  const capacite = type.capaciteJour * (site.employes / type.employesMax) * dtJ * facteurMonde;
  if (capacite <= 0) return notifierArret(ctx, ent, site, 'arret_personnel');
  let q = capacite;
  let raison = null;
  for (const [e, qe] of Object.entries(rec.entrees)) {
    const possible = lieux.disponible(site, e) / qe;
    if (possible < q) { q = possible; raison = 'intrants'; }
  }
  // Place : le produit prend de la place, les intrants consommés en libèrent.
  const r = regles.ressourceParId[rec.sortie];
  let volNet = r.volumeM3;
  for (const [e, qe] of Object.entries(rec.entrees)) volNet -= qe * regles.ressourceParId[e].volumeM3;
  if (volNet > 0) {
    const possible = lieux.placeLibre(regles, site).m3 / volNet;
    if (possible < q) { q = possible; raison = 'place'; }
  }
  const externe = coutExterne(etat, rec);
  const parUnite = type.energieParUnite + externe + rec.taxeParUnite;
  if (parUnite > 0) {
    const possible = Math.max(0, E.argentDisponible(ent)) / parUnite;
    if (possible < q) { q = possible; raison = 'tresorerie'; }
  }
  q = Math.max(0, q);
  if (q > 1e-9) {
    let valeur = 0;
    for (const [e, qe] of Object.entries(rec.entrees)) valeur += lieux.retirer(site, e, qe * q);
    E.payerContinu(ctx, ent, site, 'energie', type.energieParUnite * q, { puits: 'energie', poste: 'energie', objets: [site.id] });
    if (externe) E.payerContinu(ctx, ent, site, 'externe', externe * q, { puits: 'importations', poste: 'importations' });
    if (rec.taxeParUnite) E.payerContinu(ctx, ent, site, 'accise', rec.taxeParUnite * q, { puits: 'accise', poste: 'taxes' });
    lieux.ajouter(site, rec.sortie, q, valeur + (externe + rec.taxeParUnite) * q);
    site.production.pas = q;
    site.production.jour += q;
  }
  let etatProd = 'actif';
  if (raison && q < capacite * 0.999) etatProd = q <= capacite * 0.05 ? `arret_${raison}` : `ralenti_${raison === 'tresorerie' ? 'intrants' : raison}`;
  if (raison === 'tresorerie' && q <= capacite * 0.05) etatProd = 'arret_tresorerie';
  notifierArret(ctx, ent, site, etatProd);
}

module.exports = { RAISONS, pasSite, definirEmployes, employesVille, maxEmployesVille, coutExterne };
