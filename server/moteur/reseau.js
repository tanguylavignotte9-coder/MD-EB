'use strict';
/*
 * Le réseau électrique national (P4), avec ses LIGNES À HAUTE TENSION (P5).
 *
 * P5 — le courant suit le réseau. Chaque centrale est dans une ville ; une ville est alimentée
 * par les centrales dans l'ordre de mérite, mais l'énergie emprunte le chemin le plus court sur
 * les lignes (regles/reseau-electrique.json) :
 *   - chaque ligne a une CAPACITÉ (MW) : quand elle est pleine, il faut aller chercher du courant
 *     plus cher ailleurs. Une ville isolée par une ligne saturée a donc son propre prix : c'est la
 *     CONGESTION. Les prix divergent entre les régions ;
 *   - le courant perd de l'énergie à chaque ligne (pertesParCentKm par tranche de 100 km) ;
 *   - le consommateur paie un PÉAGE par MWh livré (peageParMWhCentKm par tranche de 100 km) au
 *     gestionnaire du réseau (« Haute Tension de France », un PNJ) ;
 *   - le gestionnaire entretient ses lignes (acier, béton, main-d'œuvre), renforce celles qui sont
 *     saturées trop souvent, et reverse l'excédent à ses actionnaires (les habitants) ;
 *   - une ligne peut tomber en panne ou être en travaux (événements) : sa capacité tombe ;
 *   - l'usure des lignes réduit leur capacité si l'entretien est insuffisant.
 * Le prix de chaque ville est celui de la centrale la plus chère appelée POUR ELLE l'heure précédente.
 *
 * Description de base (P4) :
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
const U = require('./usure');
const { EPS_FIN } = require('../constantes');

const ID = 'reseau';
const GESTIONNAIRE = 'htf';

function creer(regles, etat, dotation = true) {
  const d = regles.reseauDepart || { prixGros: regles.parametres.reseau.prixGrosDefaut, prixDetail: regles.parametres.reseau.prixDetailDefaut };
  etat.agents[ID] = {
    id: ID, type: 'reseau', argent: 0, argentEngage: 0, stocks: {}, engages: {}, ordres: {}, restes: {},
  };
  etat.reseau = {
    prixGros: d.prixGros,
    prixDetail: d.prixDetail,
    prixGrosVille: Object.fromEntries(regles.villes.map((v) => [v.id, d.prixGros])),
    peageVille: {},
    sommeMarg: {},
    nbMarg: {},
    dispo: {},
    couts: {},
    ordre: [],
    joueurs: [],
    pas: nouveauPas(),
    jour: zeroJour(),
    hier: zeroJour(),
  };
  creerLignes(regles, etat);
  creerGestionnaire(regles, etat, dotation);
  return etat.agents[ID];
}

/** Le gestionnaire du réseau (PNJ) : il reçoit les péages, entretient et renforce les lignes. */
function creerGestionnaire(regles, etat, dotation) {
  const G = regles.identites.gestionnaireReseau;
  const a = {
    id: GESTIONNAIRE, type: 'pnj', genre: 'gestionnaire', ville: G.siege, nom: G.nom, horaire: true,
    argent: 0, argentEngage: 0, stocks: { [G.siege]: {} }, engages: {}, ordres: {},
    prixAchat: {}, prixMoyenAchat: {}, ventesPas: 0, achatsPas: {}, restes: {}, compte: { jour: {}, hier: {} },
    projets: [], depenseMoy: 0, depenseJour: 0, peages: 0, travaux: 0, statut: 'actif',
  };
  etat.agents[GESTIONNAIRE] = a;
  if (dotation) argent.creer(etat, 'dotation_initiale', a, tresorerieMin(regles));
  return a;
}

// Caisse minimale du gestionnaire (centimes).
const tresorerieMin = (regles) => regles.parametres.reseau.tresorerieInitiale;

function creerLignes(regles, etat) {
  etat.reseau.lignes = {};
  for (const l of regles.lignes) etat.reseau.lignes[l.id] = { usure: 0, cap: l.capaciteMW, saturation: 0, charge: 0, fluxJour: 0, renforts: 0, entretiens: 0, joursSat: 0 };
}

/** Migration P4 → P5 : lignes, prix par ville, gestionnaire (sa caisse de départ vient de l'épargne des habitants : rien n'est créé). */
function migrerV5(regles, etat) {
  const res = etat.reseau;
  // (Une partie venue de P3 a déjà reçu ses lignes et son gestionnaire pendant la migration vers P4.)
  if (!res.lignes) migrerStructures(regles, etat);
  const a = etat.agents[GESTIONNAIRE] || creerGestionnaire(regles, etat, false);
  if (a.argent !== 0) return;
  const pops = regles.villes.map((v) => etat.agents[`pop:${v.id}`]);
  const total = pops.reduce((s, p) => s + Math.max(0, p.argent - p.argentEngage), 0);
  const besoin = Math.min(tresorerieMin(regles), Math.floor(total / regles.parametres.reseau.dotationDiviseurEpargne));
  let reste = besoin;
  pops.forEach((p, i) => {
    const part = i === pops.length - 1 ? reste : Math.floor(besoin * Math.max(0, p.argent - p.argentEngage) / Math.max(1, total));
    const m = Math.min(part, Math.max(0, p.argent - p.argentEngage));
    if (m > 0) { argent.transferer(etat, p, a, m, null, true); reste -= m; }
  });
}

function migrerStructures(regles, etat) {
  const res = etat.reseau;
  res.prixGrosVille = Object.fromEntries(regles.villes.map((v) => [v.id, res.prixGros]));
  res.peageVille = {};
  res.sommeMarg = {};
  res.nbMarg = {};
  res.pas = nouveauPas();
  delete res.sommeMarginal;
  delete res.nbPasHeure;
  creerLignes(regles, etat);
  creerGestionnaire(regles, etat, false);
}

function nouveauPas() {
  return { tire: {}, produit: {}, recette: {}, marg: {}, flux: {}, sat: {}, peage: {}, delestage: {} };
}

function zeroJour() {
  return { produit: 0, livre: 0, pertes: 0, pertesLignes: 0, peages: 0, delestage: 0, prixMin: null, prixMax: null, parCentrale: {}, delestageVilles: {}, fluxLignes: {}, satLignes: {}, ecartPrix: 0 };
}

// Raccordement d'une ville : ce qu'elle peut tirer au plus pendant un pas (MWh).
function capaciteVille(regles, ville) {
  return regles.parametres.reseau.raccordementFacteur * (regles.demandeJour[ville].electricite || 0) / regles.pasParJour;
}

// Puissance disponible d'une centrale PNJ pendant ce pas (MWh), et son coût par MWh.
function disponibilite(ctx, agent, def) {
  const { regles } = ctx;
  const rec = regles.recetteParId[def.recette];
  const h = ctx.heure ?? 12;
  let cap = def.capaciteParPas * (agent.echelle || 1) * U.rendement(regles, agent.usure || 0);
  if ((agent.statut || 'actif') !== 'actif') cap = 0;
  if (rec.profilCapacite) cap *= regles.profilsHoraires[rec.profilCapacite][h];
  if (ctx.effets) cap *= ctx.effets.capacite(def.ville, rec.id) * ctx.effets.production(def.ville, rec.sortie);
  let cout = rec.salaireParUnite * (ctx.effets ? ctx.effets.cout(def.ville, rec.id) : 1) + (def.provisionParUnite || 0);
  for (const [i, q] of Object.entries(rec.entrees)) {
    cap = Math.min(cap, Math.max(0, ordres.stock(agent, def.ville, i)) / q);
    cout += q * (agent.prixMoyenAchat[i] || regles.prixDepart[def.ville][i]);
  }
  return { cap: Math.max(0, cap), cout };
}

/** Capacité d'une ligne ce pas (MWh) : base, usure, pannes et travaux. */
function capaciteLigneMWh(ctx, id) {
  const { regles, etat } = ctx;
  const R = regles.parametres.reseau;
  const l = etat.reseau.lignes[id];
  const perteUsure = R.usurePerteMax * Math.max(0, (l.usure - R.seuilUsure) / (1 - R.seuilUsure));
  const ef = ctx.effets && ctx.effets.ligne ? ctx.effets.ligne(id) : 1;
  return l.cap * (1 - perteUsure) * ef * ctx.dtH;
}

// Prix rendu à une ville : gros local ÷ (1 − pertes de distribution) + acheminement local (+ péage ajouté au paiement).
function prixDetailVille(regles, etat, ville) {
  const R = regles.parametres.reseau;
  const g = etat.reseau.prixGrosVille ? etat.reseau.prixGrosVille[ville] : etat.reseau.prixGros;
  return Math.round(g / (1 - R.pertes) + R.acheminement + ((etat.reseau.peageVille && etat.reseau.peageVille[ville]) || 0));
}

/** Début de pas : prix de l'heure, puissance disponible de chaque centrale, capacité des lignes. */
function preparer(ctx, minute) {
  const { etat, regles } = ctx;
  const res = etat.reseau;
  const R = regles.parametres.reseau;
  if (minute === 0) {
    // Une fois par heure : le prix de chaque ville = coût moyen de la centrale la plus chère appelée pour elle.
    let somme = 0;
    let poids = 0;
    for (const v of regles.villes) {
      if (res.nbMarg[v.id] > 0) {
        const moyen = res.sommeMarg[v.id] / res.nbMarg[v.id];
        if (moyen > 0) res.prixGrosVille[v.id] = Math.max(1, Math.round(moyen * (1 + R.marge)));
      }
      res.sommeMarg[v.id] = 0;
      res.nbMarg[v.id] = 0;
      const d = regles.demandeJour[v.id].electricite || 0;
      somme += d * res.prixGrosVille[v.id];
      poids += d;
    }
    if (poids > 0) res.prixGros = Math.round(somme / poids);
  }
  res.prixDetail = Math.round(res.prixGros / (1 - R.pertes) + R.acheminement);
  res.pas = nouveauPas();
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
      let cap = type.capaciteJour * (s.employes / type.employesMax) * dtJ * U.rendement(regles, s.usure || 0);
      if (rec.profilCapacite) cap *= regles.profilsHoraires[rec.profilCapacite][ctx.heure ?? 12];
      if (ctx.effets) cap *= ctx.effets.capacite(s.ville, rec.id) * ctx.effets.production(s.ville, rec.sortie);
      s.puissancePas = cap;
      res.joueurs.push({ site: sid, ent: id, ville: s.ville, dispo: cap, pris: 0, recette: 0 });
    }
  }
}

/** Coût, pour l'acheteur, de `mwh` livrés à `ville` : part « gros » (aux centrales), péage (au gestionnaire) et acheminement local (aux habitants). */
function cout(etat, regles, mwh, ville = null) {
  const R = regles.parametres.reseau;
  const res = etat.reseau;
  const prix = ville && res.prixGrosVille ? res.prixGrosVille[ville] : res.prixGros;
  const gros = mwh / (1 - R.pertes) * prix;
  const peage = ville && res.peageVille ? mwh * (res.peageVille[ville] || 0) : 0;
  const acheminement = mwh * R.acheminement;
  return { gros, peage, acheminement, total: gros + peage + acheminement };
}

/**
 * Tire `mwh` du réseau pour un consommateur de la ville. Retourne ce qui est réellement livré
 * (moins en cas de délestage ou de ligne saturée). Le paiement est fait par l'appelant.
 */
function fournir(ctx, ville, mwh) {
  const { etat, regles } = ctx;
  if (!(mwh > 0)) return 0;
  const res = etat.reseau;
  const pas = res.pas;
  const R = regles.parametres.reseau;
  const pertes = R.pertes;
  const libre = Math.max(0, capaciteVille(regles, ville) - (pas.tire[ville] || 0));
  const voulu = Math.min(mwh, libre);
  let aArriver = voulu / (1 - pertes); // énergie à l'arrivée dans la ville, avant les pertes de distribution
  let arrive = 0;
  let injecte = 0;
  const prixV = res.prixGrosVille[ville];
  // Une source (centrale) vend à la ville : limitée par sa puissance et par la capacité restante de chaque ligne du chemin.
  const prendre = (srcVille, dispo, cout1) => {
    const ch = regles.cheminsElec[srcVille][ville];
    const garde = 1 - ch.pertes;
    let q = Math.min(dispo, aArriver / garde);
    let limitee = false;
    for (const idx of ch.aretes) {
      const id = regles.lignes[idx].id;
      const reste = capaciteLigneMWh(ctx, id) - (pas.flux[id] || 0);
      if (reste < q) { q = Math.max(0, reste); limitee = true; pas.sat[id] = 1; }
    }
    if (limitee && q <= EPS_FIN) return null;
    if (q <= EPS_FIN) return null;
    for (const idx of ch.aretes) {
      const id = regles.lignes[idx].id;
      pas.flux[id] = (pas.flux[id] || 0) + q;
    }
    const recu = q * garde;
    injecte += q;
    aArriver -= recu;
    arrive += recu;
    const livre = recu * (1 - pertes);
    pas.peage[ville] = pas.peage[ville] || { somme: 0, q: 0 };
    pas.peage[ville].somme += livre * ch.peage;
    pas.peage[ville].q += livre;
    res.jour.pertesLignes += q - recu;
    if (cout1 > 0) {
      const marg = cout1 / garde;
      if (marg > (pas.marg[ville] || 0)) pas.marg[ville] = marg;
    }
    return { q, recu, ch };
  };
  // 1. Centrales des joueurs.
  for (const j of res.joueurs) {
    if (aArriver <= EPS_FIN) break;
    const r = prendre(j.ville, j.dispo - j.pris, 0);
    if (!r) continue;
    j.pris += r.q;
    j.recette += r.recu * prixV;
  }
  // 2. Centrales PNJ, de la moins chère à la plus chère.
  for (const id of res.ordre) {
    if (aArriver <= EPS_FIN) break;
    const d = res.dispo[id];
    if (d <= EPS_FIN) continue;
    const def = regles.pnjParId[id];
    const r = prendre(def.ville, d, res.couts[id]);
    if (!r) continue;
    res.dispo[id] = d - r.q;
    pas.produit[id] = (pas.produit[id] || 0) + r.q;
    pas.recette[id] = (pas.recette[id] || 0) + r.recu * prixV;
  }
  const livre = arrive * (1 - pertes);
  pas.tire[ville] = (pas.tire[ville] || 0) + livre;
  if (mwh > livre + EPS_FIN) pas.delestage[ville] = (pas.delestage[ville] || 0) + (mwh - livre);
  // Matière : tout ce qui est injecté est produit ; ce qui n'arrive pas (lignes, distribution) est perdu ; le reste est consommé.
  matiere.produire(etat, 'electricite', injecte);
  matiere.perdre(etat, 'electricite', injecte - livre);
  matiere.consommer(etat, 'electricite', livre);
  res.jour.produit += injecte;
  res.jour.livre += livre;
  res.jour.pertes += injecte - livre;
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
  const { etat } = ctx;
  if (!(mwh > 0)) return 0;
  const c = coutLivraison(ctx, ville, mwh);
  return verser(etat, agent, etat.agents[ID], c.gros, 'elec_gros', 'electricite')
    + verser(etat, agent, etat.agents[GESTIONNAIRE], c.peage, 'elec_peage', 'peage_reseau')
    + verser(etat, agent, etat.agents[`pop:${ville}`], c.acheminement, 'elec_acheminement', 'acheminement_electricite');
}

// Péage de CE pas : moyenne des péages des chemins réellement empruntés pour cette ville.
function coutLivraison(ctx, ville, mwh) {
  const { etat, regles } = ctx;
  const p = etat.reseau.pas.peage[ville];
  const c = cout(etat, regles, mwh, ville);
  c.peage = p && p.q > 0 ? mwh * p.somme / p.q : 0;
  return c;
}

/** Une entreprise (joueur ou concurrent) paie l'électricité d'un de ses sites. */
function payerEntreprise(ctx, ent, site, mwh) {
  const { etat } = ctx;
  if (!(mwh > 0)) return;
  const c = coutLivraison(ctx, site.ville, mwh);
  E.payerContinu(ctx, ent, site, 'elec_gros', c.gros, { vers: etat.agents[ID], interne: 'electricite', poste: 'energie', objets: [site.id] });
  E.payerContinu(ctx, ent, site, 'elec_peage', c.peage, { vers: etat.agents[GESTIONNAIRE], interne: 'peage_reseau', poste: 'energie', objets: [site.id] });
  E.payerContinu(ctx, ent, site, 'elec_acheminement', c.acheminement, { vers: etat.agents[`pop:${site.ville}`], interne: 'acheminement_electricite', poste: 'energie', objets: [site.id] });
}

/** Fin de pas : on paie les centrales, elles consomment leur combustible et paient leurs salariés. */
function cloturer(ctx) {
  const { etat, regles } = ctx;
  const res = etat.reseau;
  const pas = res.pas;
  const reseau = etat.agents[ID];
  for (const [id, q] of Object.entries(pas.produit)) {
    if (!(q > 0)) continue;
    const a = etat.agents[id];
    const def = regles.pnjParId[id];
    const rec = regles.recetteParId[def.recette];
    for (const [i, qi] of Object.entries(rec.entrees)) {
      ordres.ajouterStock(a, def.ville, i, -qi * q);
      matiere.consommer(etat, i, qi * q);
    }
    const recette = pas.recette[id] || 0;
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
  // Centrales des joueurs : payées au prix du moment de la ville qu'elles ont servie.
  for (const j of res.joueurs) {
    const s = etat.sites[j.site];
    const ent = etat.agents[j.ent];
    s.production.pas = j.pris;
    s.production.jour += j.pris;
    s.etatProd = j.pris > 0 ? 'actif' : (s.puissancePas > 0 ? 'reseau_sature' : 'arret_nuit');
    if (j.pris > 0) {
      const du = j.recette + (s.restes.recette_reseau || 0);
      const paye = Math.min(Math.floor(du), Math.max(0, reseau.argent));
      s.restes.recette_reseau = du - paye;
      if (paye > 0) E.encaisser(ctx, ent, reseau, paye, { interne: 'electricite', poste: 'ventes', objets: [s.id, 'p:electricite'] });
    }
  }
  for (const [v, m] of Object.entries(pas.marg)) {
    if (m > 0) { res.sommeMarg[v] = (res.sommeMarg[v] || 0) + m; res.nbMarg[v] = (res.nbMarg[v] || 0) + 1; }
  }
  for (const [v, q] of Object.entries(pas.delestage)) {
    res.jour.delestage += q;
    res.jour.delestageVilles[v] = (res.jour.delestageVilles[v] || 0) + q;
  }
  // Péage moyen de chaque ville (appliqué dès le pas suivant aux consommateurs qui paient avant d'avoir tiré).
  for (const [v, p] of Object.entries(pas.peage)) if (p.q > 0) res.peageVille[v] = p.somme / p.q;
  // Charge des lignes : flux du pas, saturation.
  for (const [id, l] of Object.entries(res.lignes)) {
    const f = pas.flux[id] || 0;
    l.fluxJour += f;
    res.jour.fluxLignes[id] = (res.jour.fluxLignes[id] || 0) + f;
    if (pas.sat[id]) res.jour.satLignes[id] = (res.jour.satLignes[id] || 0) + 1;
  }
  const detail = res.prixDetail;
  res.jour.prixMin = res.jour.prixMin === null ? detail : Math.min(res.jour.prixMin, detail);
  res.jour.prixMax = res.jour.prixMax === null ? detail : Math.max(res.jour.prixMax, detail);
  let lo = Infinity;
  let hi = 0;
  for (const g of Object.values(res.prixGrosVille)) { lo = Math.min(lo, g); hi = Math.max(hi, g); }
  res.jour.ecartPrix = Math.max(res.jour.ecartPrix, hi / Math.max(1, lo) - 1);
  // Le marché « électricité » de chaque ville garde la trace du prix et des volumes tirés.
  for (const [v, q] of Object.entries(pas.tire)) {
    if (!(q > 0)) continue;
    const marche = etat.marches[ordres.cleMarche(v, 'electricite')];
    ordres.enregistrerEchange({ ...ctx, marche }, q, prixDetailVille(regles, etat, v), reseau, reseau);
  }
}

function nouveauJour(etat) {
  etat.reseau.hier = etat.reseau.jour;
  etat.reseau.jour = zeroJour();
}

// ---------------------------------------------------------------- Le gestionnaire : usure, entretien, renforcement

const tailleLigne = (regles, id) => regles.ligneParId[id].km;

/** Matériaux et main-d'œuvre pour remettre à neuf une part `part` d'une ligne, ou pour ajouter `part` de capacité. */
function besoinsLigne(regles, id, capMW, part) {
  const R = regles.parametres.reseau;
  const km = tailleLigne(regles, id);
  const materiaux = {};
  for (const [p, q] of Object.entries(R.materiauxParMWKm)) materiaux[p] = Math.max(1, Math.ceil(q * capMW * km * part));
  return { materiaux, cout: Math.round(R.coutParMWKm * capMW * km * part) };
}

/** Une fois par jour : usure des lignes, projets d'entretien et de renforcement. */
function revueJour(ctx) {
  const { etat, regles } = ctx;
  const R = regles.parametres.reseau;
  const res = etat.reseau;
  const g = etat.agents[GESTIONNAIRE];
  if (!g) return;
  const jour = res.hier || res.jour;
  for (const l of regles.lignes) {
    const s = res.lignes[l.id];
    const charge = Math.min(1, (jour.fluxLignes[l.id] || 0) / Math.max(1, s.cap * 24));
    s.usure = Math.min(1, s.usure + R.usureJour + R.usureChargeJour * charge);
    s.charge = s.charge * (1 - R.lissageCharge) + charge * R.lissageCharge;
    const sat = (jour.satLignes[l.id] || 0) / regles.pasParJour;
    s.saturation = s.saturation * (1 - R.lissageCharge) + sat * R.lissageCharge;
    s.joursSat = s.saturation > R.seuilSaturation ? s.joursSat + 1 : 0;
    const enCours = g.projets.some((p) => p.ligne === l.id);
    if (enCours) continue;
    if (s.usure >= R.seuilEntretien) g.projets.push({ ligne: l.id, genre: 'entretien', part: Math.min(R.entretienPart, s.usure) });
    else if (s.joursSat >= R.renfortJours) g.projets.push({ ligne: l.id, genre: 'renfort', part: R.renfortPart });
  }
  // Dépenses moyennes (pour la trésorerie visée).
  g.depenseMoy = g.depenseMoy * (1 - R.lissageDepenses) + g.depenseJour * R.lissageDepenses;
  g.depenseJour = 0;
}

/** Chaque heure : le gestionnaire commande les matériaux de son premier projet, le réalise quand tout est là, gère sa caisse. */
function agirGestionnaire(ctx) {
  const { etat, regles } = ctx;
  const g = etat.agents[GESTIONNAIRE];
  if (!g) return;
  const R = regles.parametres.reseau;
  const siege = g.ville;
  const taux = regles.parametres.argent.taxeTransaction;
  g.achatsPas = {};
  g.ventesPas = 0;
  const projet = g.projets[0];
  if (projet) {
    const s = etat.reseau.lignes[projet.ligne];
    const capRef = projet.genre === 'renfort' ? s.cap : s.cap;
    const need = besoinsLigne(regles, projet.ligne, capRef, projet.part);
    let complet = true;
    for (const [p, q] of Object.entries(need.materiaux)) {
      const manque = Math.ceil(q - Math.max(0, ordres.stock(g, siege, p)));
      if (manque <= 0) continue;
      complet = false;
      const m = etat.marches[ordres.cleMarche(siege, p)];
      const ref = m.ventes[0] ? m.ventes[0].prix : m.dernierPrix || regles.prixDepart[siege][p];
      const prix = Math.max(1, Math.floor(ref * R.majorationAchatMateriaux));
      const qte = Math.min(manque, Math.floor(ordres.argentDisponible(g) / (prix * (1 + taux) + 1)));
      if (qte > 0) ordres.placerOrdre(ctx, g, { ville: siege, produit: p, sens: 'achat', prix, qte });
    }
    if (complet && ordres.argentDisponible(g) >= need.cout) {
      for (const [p, q] of Object.entries(need.materiaux)) { ordres.ajouterStock(g, siege, p, -q); matiere.consommer(etat, p, q); }
      const pop = etat.agents[`pop:${regles.ligneParId[projet.ligne].de}`];
      argent.transferer(etat, g, pop, need.cout, 'acheminement_electricite');
      g.depenseJour += need.cout;
      g.travaux += 1;
      if (projet.genre === 'entretien') { s.usure = Math.max(0, s.usure - projet.part); s.entretiens += 1; }
      else { s.cap = Math.round(s.cap * (1 + projet.part)); s.renforts += 1; s.joursSat = 0; s.saturation = 0; }
      g.projets.shift();
      if (projet.genre === 'renfort') ctx.actu({ type: 'reseau', titre: `Ligne ${regles.villeParId[regles.ligneParId[projet.ligne].de].nom} – ${regles.villeParId[regles.ligneParId[projet.ligne].vers].nom} renforcée`, texte: `Haute Tension de France ajoute ${Math.round(projet.part * 100)} % de capacité à une ligne saturée : ${s.cap} MW désormais.`, lien: '#/reseau' });
    }
  }
  // Caisse : on garde tresorerieJours jours de dépenses (au moins la caisse de départ) ; le reste va aux actionnaires.
  const cible = Math.max(tresorerieMin(regles), Math.round(g.depenseMoy * R.tresorerieJours));
  require('./producteurs').gererTresorerie(ctx, g, cible, 1);
}

module.exports = { ID, GESTIONNAIRE, creer, migrerV5, preparer, fournir, cout, payerPnj, payerEntreprise, cloturer, nouveauJour, capaciteVille, capaciteLigneMWh, prixDetailVille, revueJour, agirGestionnaire };
