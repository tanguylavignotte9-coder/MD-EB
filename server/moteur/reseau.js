'use strict';
/*
 * Le réseau électrique national (P4).
 *
 * L'électricité est un produit comme un autre (on la produit, on l'achète, on la paie), mais elle
 * ne se stocke pas et ne voyage pas en camion :
 *
 *  - à chaque pas, chaque centrale annonce la puissance dont elle dispose (capacité × soleil ×
 *    saison × événements, limitée par son combustible en stock) ;
 *  - quand un site, un établissement ou les habitants tirent de l'électricité, le réseau appelle
 *    les centrales dans l'ordre : d'abord celles des JOUEURS (elles vendent tout ce qu'elles
 *    produisent), puis les centrales PNJ de la moins chère à la plus chère (« ordre de mérite »).
 *    Il faut produire un peu plus que ce qui est livré : les pertes en ligne (reseau.pertes) ;
 *  - une ville ne peut pas tirer plus que son raccordement (raccordementFacteur × sa consommation
 *    moyenne) ; si les centrales n'ont plus de puissance, le réseau DÉLESTE : on reçoit moins ;
 *  - prix de gros = coût moyen de la centrale la plus chère appelée pendant l'heure précédente
 *    × (1 + marge). Aux heures de pointe, les centrales au charbon tournent : le prix monte.
 *    Prix rendu (ce que paient les consommateurs) = prix de gros ÷ (1 − pertes) + acheminement ;
 *    l'acheminement (lignes, taxes) est versé aux habitants de la ville.
 *  - en fin de pas, chaque centrale est payée au prix de gros pour ce qu'elle a produit ; les
 *    centrales PNJ consomment leur combustible et paient leurs salariés.
 *
 * Le marché « électricité » de chaque ville affiche le prix rendu et les volumes tirés ; on n'y
 * passe pas d'ordre (on est raccordé au réseau, on ne négocie pas au carnet).
 */
const argent = require('./argent');
const ordres = require('./ordres');
const matiere = require('./matiere');
const E = require('./entreprises');

const ID = 'reseau';

function creer(regles, etat) {
  const d = regles.reseauDepart || { prixGros: 4000, prixDetail: 10000 };
  etat.agents[ID] = {
    id: ID, type: 'reseau', argent: 0, argentEngage: 0, stocks: {}, engages: {}, ordres: {}, restes: {},
  };
  etat.reseau = {
    prixGros: d.prixGros,
    prixDetail: d.prixDetail,
    sommeMarginal: 0,
    nbPasHeure: 0,
    dispo: {},
    couts: {},
    ordre: [],
    joueurs: [],
    pas: { tire: {}, produit: {}, marginal: 0 },
    jour: zeroJour(),
    hier: zeroJour(),
  };
  return etat.agents[ID];
}

function zeroJour() {
  return { produit: 0, livre: 0, pertes: 0, delestage: 0, prixMin: null, prixMax: null, parCentrale: {}, delestageVilles: {} };
}

// Raccordement d'une ville : ce qu'elle peut tirer au plus pendant un pas (MWh).
function capaciteVille(regles, ville) {
  return regles.parametres.reseau.raccordementFacteur * (regles.demandeJour[ville].electricite || 0) / regles.pasParJour;
}

// Puissance disponible d'une centrale PNJ pendant ce pas (MWh), et son coût par MWh.
function disponibilite(ctx, agent, def) {
  const { regles, etat } = ctx;
  const rec = regles.recetteParId[def.recette];
  const h = ctx.heure ?? 12;
  let cap = def.capaciteParPas;
  if (rec.profilCapacite) cap *= regles.profilsHoraires[rec.profilCapacite][h];
  if (ctx.effets) cap *= ctx.effets.capacite(def.ville, rec.id) * ctx.effets.production(def.ville, rec.sortie);
  let cout = rec.salaireParUnite * (ctx.effets ? ctx.effets.cout(def.ville, rec.id) : 1);
  for (const [i, q] of Object.entries(rec.entrees)) {
    cap = Math.min(cap, Math.max(0, ordres.stock(agent, def.ville, i)) / q);
    cout += q * (agent.prixMoyenAchat[i] || regles.prixDepart[def.ville][i]);
  }
  return { cap: Math.max(0, cap), cout };
}

/** Début de pas : prix de l'heure, puissance disponible de chaque centrale. */
function preparer(ctx, minute) {
  const { etat, regles } = ctx;
  const res = etat.reseau;
  const R = regles.parametres.reseau;
  if (minute === 0 && res.nbPasHeure > 0) {
    const moyen = res.sommeMarginal / res.nbPasHeure;
    if (moyen > 0) res.prixGros = Math.max(1, Math.round(moyen * (1 + R.marge)));
    res.sommeMarginal = 0;
    res.nbPasHeure = 0;
  }
  res.prixDetail = Math.round(res.prixGros / (1 - R.pertes) + R.acheminement);
  res.pas = { tire: {}, produit: {}, marginal: 0, delestage: {} };
  res.dispo = {};
  res.couts = {};
  for (const def of regles.etablissements) {
    if (def.genre !== 'centrale') continue;
    const a = etat.agents[def.id];
    if (!a) continue;
    const d = disponibilite(ctx, a, def);
    res.dispo[def.id] = d.cap;
    res.couts[def.id] = d.cout;
  }
  res.ordre = Object.keys(res.dispo).sort((x, y) => res.couts[x] - res.couts[y]);
  // Centrales des joueurs : elles produisent ce que permettent leurs employés, le soleil, la saison.
  res.joueurs = [];
  const dtJ = regles.parametres.temps.pasMinutes / 1440;
  for (const id of etat.idsEntreprises || []) {
    const ent = etat.agents[id];
    if (!ent || ent.statut !== 'active') continue;
    for (const sid of ent.sites) {
      const s = etat.sites[sid];
      const type = regles.siteParId[s.type];
      if (!type.centrale || s.statut !== 'actif' || !(s.employes > 0)) continue;
      const rec = regles.recetteParId[type.recette];
      let cap = type.capaciteJour * (s.employes / type.employesMax) * dtJ;
      if (rec.profilCapacite) cap *= regles.profilsHoraires[rec.profilCapacite][ctx.heure ?? 12];
      if (ctx.effets) cap *= ctx.effets.capacite(s.ville, rec.id) * ctx.effets.production(s.ville, rec.sortie);
      s.puissancePas = cap;
      res.joueurs.push({ site: sid, ent: id, dispo: cap, pris: 0 });
    }
  }
}

/** Coût, pour l'acheteur, de `mwh` livrés : part « gros » (aux centrales) et acheminement (aux habitants). */
function cout(etat, regles, mwh) {
  const R = regles.parametres.reseau;
  const res = etat.reseau;
  const gros = mwh / (1 - R.pertes) * res.prixGros;
  const acheminement = mwh * R.acheminement;
  return { gros, acheminement, total: gros + acheminement };
}

/**
 * Tire `mwh` du réseau pour un consommateur de la ville. Retourne ce qui est réellement livré
 * (moins en cas de délestage). Le paiement est fait par l'appelant (payerPnj ou payerEntreprise).
 */
function fournir(ctx, ville, mwh) {
  const { etat, regles } = ctx;
  if (!(mwh > 0)) return 0;
  const res = etat.reseau;
  const pertes = regles.parametres.reseau.pertes;
  const libre = Math.max(0, capaciteVille(regles, ville) - (res.pas.tire[ville] || 0));
  const voulu = Math.min(mwh, libre);
  let aProduire = voulu / (1 - pertes);
  let produit = 0;
  // 1. Centrales des joueurs.
  for (const j of res.joueurs) {
    if (aProduire <= 1e-12) break;
    const q = Math.min(j.dispo - j.pris, aProduire);
    if (q <= 0) continue;
    j.pris += q;
    aProduire -= q;
    produit += q;
  }
  // 2. Centrales PNJ, de la moins chère à la plus chère.
  for (const id of res.ordre) {
    if (aProduire <= 1e-12) break;
    const d = res.dispo[id];
    if (d <= 0) continue;
    const q = Math.min(d, aProduire);
    res.dispo[id] = d - q;
    res.pas.produit[id] = (res.pas.produit[id] || 0) + q;
    aProduire -= q;
    produit += q;
    if (res.couts[id] > res.pas.marginal) res.pas.marginal = res.couts[id];
  }
  const livre = produit * (1 - pertes);
  res.pas.tire[ville] = (res.pas.tire[ville] || 0) + livre;
  if (mwh > livre + 1e-12) res.pas.delestage[ville] = (res.pas.delestage[ville] || 0) + (mwh - livre);
  matiere.produire(etat, 'electricite', produit);
  matiere.perdre(etat, 'electricite', produit - livre);
  matiere.consommer(etat, 'electricite', livre);
  res.jour.produit += produit;
  res.jour.livre += livre;
  res.jour.pertes += produit - livre;
  return livre;
}

// Paiement au centime près : on accumule les fractions de centime dans agent.restes.
function verser(etat, de, vers, montant, cle, interne) {
  de.restes = de.restes || {};
  const total = (de.restes[cle] || 0) + montant;
  const entier = Math.floor(total);
  de.restes[cle] = total - entier;
  if (entier > 0) argent.transferer(etat, de, vers, entier, interne, true);
  return entier;
}

/** Un PNJ (établissement, habitants) paie l'électricité qu'il vient de tirer. Retourne le montant payé. */
function payerPnj(ctx, agent, ville, mwh) {
  const { etat, regles } = ctx;
  if (!(mwh > 0)) return 0;
  const c = cout(etat, regles, mwh);
  return verser(etat, agent, etat.agents[ID], c.gros, 'elec_gros', 'electricite')
    + verser(etat, agent, etat.agents[`pop:${ville}`], c.acheminement, 'elec_acheminement', 'acheminement_electricite');
}

/** Une entreprise (joueur ou concurrent) paie l'électricité d'un de ses sites. */
function payerEntreprise(ctx, ent, site, mwh) {
  const { etat, regles } = ctx;
  if (!(mwh > 0)) return;
  const c = cout(etat, regles, mwh);
  E.payerContinu(ctx, ent, site, 'elec_gros', c.gros, { vers: etat.agents[ID], interne: 'electricite', poste: 'energie', objets: [site.id] });
  E.payerContinu(ctx, ent, site, 'elec_acheminement', c.acheminement, { vers: etat.agents[`pop:${site.ville}`], interne: 'acheminement_electricite', poste: 'energie', objets: [site.id] });
}

/** Fin de pas : on paie les centrales, elles consomment leur combustible et paient leurs salariés. */
function cloturer(ctx) {
  const { etat, regles } = ctx;
  const res = etat.reseau;
  const reseau = etat.agents[ID];
  for (const [id, q] of Object.entries(res.pas.produit)) {
    if (!(q > 0)) continue;
    const a = etat.agents[id];
    const def = regles.pnjParId[id];
    const rec = regles.recetteParId[def.recette];
    for (const [i, qi] of Object.entries(rec.entrees)) {
      ordres.ajouterStock(a, def.ville, i, -qi * q);
      matiere.consommer(etat, i, qi * q);
    }
    const recette = q * res.prixGros;
    const paye = Math.min(Math.floor(recette + (a.restes && a.restes.recette_reseau || 0)), Math.max(0, reseau.argent));
    a.restes = a.restes || {};
    a.restes.recette_reseau = (a.restes.recette_reseau || 0) + recette - paye;
    if (paye > 0) argent.transferer(etat, reseau, a, paye, 'electricite');
    const salaires = q * rec.salaireParUnite * (ctx.effets ? ctx.effets.cout(def.ville, rec.id) : 1);
    verser(etat, a, etat.agents[`pop:${def.ville}`], salaires, 'salaires', 'salaires');
    a.productionPas = q;
    a.ventesPas += q;
    a.compte = a.compte || { jour: {}, hier: {} };
    a.compte.jour.ventes = (a.compte.jour.ventes || 0) + recette;
    a.compte.jour.salaires = (a.compte.jour.salaires || 0) + salaires;
    a.compte.jour.production = (a.compte.jour.production || 0) + q;
    res.jour.parCentrale[id] = (res.jour.parCentrale[id] || 0) + q;
  }
  // Centrales des joueurs : payées au prix de gros pour ce que le réseau leur a pris.
  for (const j of res.joueurs) {
    const s = etat.sites[j.site];
    const ent = etat.agents[j.ent];
    s.production.pas = j.pris;
    s.production.jour += j.pris;
    s.etatProd = j.pris > 0 ? 'actif' : (s.puissancePas > 0 ? 'reseau_sature' : 'arret_nuit');
    if (j.pris > 0) {
      const du = j.pris * res.prixGros + (s.restes.recette_reseau || 0);
      const paye = Math.min(Math.floor(du), Math.max(0, reseau.argent));
      s.restes.recette_reseau = du - paye;
      if (paye > 0) E.encaisser(ctx, ent, reseau, paye, { interne: 'electricite', poste: 'ventes', objets: [s.id, 'p:electricite'] });
    }
  }
  if (res.pas.marginal > 0) {
    res.sommeMarginal += res.pas.marginal;
    res.nbPasHeure += 1;
  }
  for (const [v, q] of Object.entries(res.pas.delestage || {})) {
    res.jour.delestage += q;
    res.jour.delestageVilles[v] = (res.jour.delestageVilles[v] || 0) + q;
  }
  res.jour.prixMin = res.jour.prixMin === null ? res.prixDetail : Math.min(res.jour.prixMin, res.prixDetail);
  res.jour.prixMax = res.jour.prixMax === null ? res.prixDetail : Math.max(res.jour.prixMax, res.prixDetail);
  // Le marché « électricité » de chaque ville garde la trace du prix et des volumes tirés.
  for (const [v, q] of Object.entries(res.pas.tire)) {
    if (!(q > 0)) continue;
    const marche = etat.marches[ordres.cleMarche(v, 'electricite')];
    ordres.enregistrerEchange({ ...ctx, marche }, q, res.prixDetail, reseau, reseau);
  }
}

function nouveauJour(etat) {
  etat.reseau.hier = etat.reseau.jour;
  etat.reseau.jour = zeroJour();
}

module.exports = { ID, creer, preparer, fournir, cout, payerPnj, payerEntreprise, cloturer, nouveauJour, capaciteVille, disponibilite };
