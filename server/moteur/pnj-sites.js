'use strict';
/*
 * Établissements PNJ (P5) : usure, entretien, chantiers, agrandissements, fermeture.
 *
 * Un établissement PNJ vit comme un site de joueur, à son échelle (usure.js) :
 *  - il s'USE (plus vite s'il tourne à plein), son rendement baisse, il s'arrête à 100 % ;
 *  - il s'ENTRETIENT : il ACHÈTE sur le marché de sa ville les matériaux (béton, acier, planches...)
 *    et paie la main-d'œuvre aux habitants. S'il ne trouve pas les matériaux ou n'a plus d'argent,
 *    il s'use : ce n'est jamais magique ;
 *  - un NOUVEAU site (ou un agrandissement) est un CHANTIER : les matériaux de construction sont
 *    achetés sur le marché de la ville et livrés, puis les travaux durent le temps indiqué par le
 *    type de site ; pendant ce temps, rien n'est produit. Les travaux consomment réellement les
 *    matériaux (ils sortent du bilan matière) et la main-d'œuvre est payée aux habitants ;
 *  - il paie des FRAIS FIXES (assurances, taxes locales) aux habitants ;
 *  - il paie le LOYER de ses emplacements aux habitants (k sites de joueur = k emplacements, au loyer
 *    d'un emplacement type de sa ville ; tour d'équilibrage n° 3) ;
 *  - s'il est abandonné, il passe en « liquidation » (il vend son stock), puis est proposé
 *    d'occasion ou démoli (voir societes.js).
 *
 * Les statuts d'un établissement : 'actif', 'chantier' (nouveau site en construction),
 * 'liquidation' (il vend ce qui reste, plus de production), 'abandonne' (en vente d'occasion).
 */
const argent = require('./argent');
const ordres = require('./ordres');
const matiere = require('./matiere');
const U = require('./usure');
const { J, EPS } = require('../constantes');
const { borner } = require('../utilitaires');


const echelle = (agent) => agent.echelle || 1;

/** Ce que coûte un entretien (ou un chantier) de la part `part` du site entier de cet établissement. */
function besoinsEtablissement(regles, def, agent, part, multiplicateur = null) {
  const type = regles.siteParId[def.siteType];
  const mult = multiplicateur === null ? def.k * echelle(agent) : multiplicateur;
  const b = U.besoins(regles, type, part);
  const materiaux = {};
  for (const [p, q] of Object.entries(b.materiaux)) materiaux[p] = Math.ceil(q * mult - EPS);
  return { materiaux, cout: Math.round(b.cout * mult) };
}

/** Matériaux et main-d'œuvre de la CONSTRUCTION d'une part `part` de site (nouveau : 1 ; extension : extensionPart). */
function besoinsConstruction(regles, def, part, k) {
  const type = regles.siteParId[def.siteType];
  const materiaux = {};
  for (const [p, q] of Object.entries(type.construction.materiaux || {})) {
    const n = Math.ceil(q * k * part - EPS);
    if (n > 0) materiaux[p] = n;
  }
  return { materiaux, cout: Math.round(type.construction.cout * k * part), heures: type.construction.heures };
}

// Prix de référence d'un matériau sur le marché local : meilleure offre de vente, sinon dernier prix.
function prixReference(etat, regles, ville, produit) {
  const m = etat.marches[ordres.cleMarche(ville, produit)];
  const meilleure = m.ventes[0];
  const depart = regles.prixDepart[ville][produit] || 100;
  const ref = meilleure ? meilleure.prix : m.dernierPrix || depart;
  // Garde-fou : jamais plus de plafondAchatMateriaux × le prix de départ. Sans lui, un acheteur qui paie 25 % au-dessus
  // du dernier prix et un vendeur qui s'aligne sur l'acheteur s'emballent (le béton a ainsi atteint 900 000 € dans un essai).
  return Math.min(ref, depart * regles.parametres.pnj.plafondAchatMateriaux);
}

/*
 * Achète ce qui manque pour un besoin de matériaux { produit: quantité } : un ordre par matériau,
 * jusqu'à `majoration` × le prix du marché, dans la limite de l'argent disponible.
 * Retourne true si tout est déjà en stock.
 */
function acheterMateriaux(ctx, agent, need) {
  const { etat, regles } = ctx;
  const P = regles.parametres.pnj;
  const taux = regles.parametres.argent.taxeTransaction;
  let complet = true;
  for (const [p, q] of Object.entries(need)) {
    const present = Math.max(0, ordres.stock(agent, agent.ville, p));
    const manque = Math.ceil(q - present - EPS);
    if (manque <= 0) continue;
    complet = false;
    const ref = prixReference(etat, regles, agent.ville, p);
    const prix = Math.max(1, Math.floor(ref * P.majorationAchatMateriaux));
    const qte = Math.min(manque, Math.floor(ordres.argentDisponible(agent) / (prix * (1 + taux) + 1)));
    if (qte > 0) ordres.placerOrdre(ctx, agent, { ville: agent.ville, produit: p, sens: 'achat', prix, qte });
  }
  return complet;
}

// Consomme les matériaux d'un besoin dans le stock de l'agent (ils sortent du monde : bâtiment, pièces).
function consommerMateriaux(ctx, agent, need) {
  for (const [p, q] of Object.entries(need)) {
    ordres.ajouterStock(agent, agent.ville, p, -q);
    matiere.consommer(ctx.etat, p, q);
  }
}

function payerHabitants(ctx, agent, montant, poste, interne = 'salaires') {
  if (!(montant > 0)) return 0;
  const libre = Math.max(0, ordres.argentDisponible(agent));
  const m = Math.min(Math.floor(montant), libre);
  if (m > 0) {
    argent.transferer(ctx.etat, agent, ctx.etat.agents[`pop:${agent.ville}`], m, interne);
    if (!agent.compte) agent.compte = { jour: {}, hier: {} };
    agent.compte.jour[poste] = (agent.compte.jour[poste] || 0) + m;
  }
  return m;
}

/*
 * Vieillissement d'un pas, d'après la production RÉELLE du pas précédent (taux d'utilisation),
 * et rendement qui en découle.
 */
function vieillir(ctx, agent, def) {
  const { regles, dtH } = ctx;
  if (agent.statut !== 'actif') return;
  const type = regles.siteParId[def.siteType];
  const capacite = Math.max(EPS, def.capaciteParPas * echelle(agent));
  const utilisation = agent.productionPas / capacite;
  agent.usure = Math.min(1, (agent.usure || 0) + U.usureDuPas(regles, type, utilisation, dtH / 24).total);
}

function rendement(regles, agent) {
  return U.rendement(regles, agent.usure || 0);
}

/*
 * Entretien automatique d'un pas : dès que l'usure dépasse le seuil, on remet à neuf une tranche
 * si les matériaux sont là (sinon on les commande sur le marché local).
 */
function entretenir(ctx, agent, def) {
  const { regles } = ctx;
  if (agent.statut !== 'actif') return;
  const P = regles.parametres.usure;
  if ((agent.usure || 0) < P.seuilEntretienAuto) { agent.attenteEntretien = null; return; }
  const part = Math.min(P.partEntretien, agent.usure);
  const need = besoinsEtablissement(regles, def, agent, part);
  const complet = acheterMateriaux(ctx, agent, need.materiaux);
  if (!complet) { agent.attenteEntretien = 'en attente de matériaux'; return; }
  if (Math.max(0, ordres.argentDisponible(agent)) < need.cout) { agent.attenteEntretien = "en attente de trésorerie"; return; }
  consommerMateriaux(ctx, agent, need.materiaux);
  payerHabitants(ctx, agent, need.cout, 'entretien');
  agent.usure = Math.max(0, agent.usure - part);
  agent.entretiens = (agent.entretiens || 0) + 1;
  agent.attenteEntretien = null;
}

// Frais fixes quotidiens (assurances, taxes locales), payés au prorata du pas.
function fraisFixes(ctx, agent, def) {
  if (agent.statut === 'abandonne') return;
  const m = Math.floor(def.fraisFixesJour * echelle(agent) * ctx.dtH / 24);
  payerHabitants(ctx, agent, m, 'frais');
}

/*
 * Loyer des emplacements (tour d'équilibrage n° 3), payé au prorata du pas aux habitants de la ville,
 * comme le loyer d'un joueur : def.loyerJour pour le site de départ, × son échelle s'il s'est agrandi.
 * Payé tant que le site occupe sa zone (y compris en liquidation) ; plus rien une fois abandonné.
 * Les centimes d'arrondi sont reportés au pas suivant (agent.restes.loyer).
 */
function payerLoyer(ctx, agent, def) {
  if (agent.statut === 'abandonne' || agent.statut === 'chantier' || !(def.loyerJour > 0)) return;
  agent.restes = agent.restes || {};
  const du = def.loyerJour * echelle(agent) * ctx.dtH / 24 + (agent.restes.loyer || 0);
  const paye = payerHabitants(ctx, agent, du, 'loyer', 'loyers');
  agent.restes.loyer = Math.min(du - paye, def.loyerJour * echelle(agent)); // (au plus un jour d'arriéré)
}

/** Nombre d'emplacements qu'occupe un établissement : k sites de joueur (arrondi), au moins 1. */
function nombreEmplacements(def) {
  return Math.max(1, Math.round(def.k || 1));
}

/*
 * Un pas de CHANTIER (nouveau site ou agrandissement) : on achète les matériaux ; quand ils sont
 * tous là, la main-d'œuvre est payée et les travaux démarrent ; à la date de fin, c'est terminé.
 * Retourne true si le site est (ou reste) un simple chantier — le nouveau site ne produit pas.
 */
function pasChantier(ctx, agent, def) {
  const { t, regles } = ctx;
  const pr = agent.projet;
  if (!pr) return false;
  if (!pr.finT) {
    const complet = acheterMateriaux(ctx, agent, pr.materiaux);
    if (complet && Math.max(0, ordres.argentDisponible(agent)) >= pr.cout) {
      consommerMateriaux(ctx, agent, pr.materiaux);
      pr.coutPaye = payerHabitants(ctx, agent, pr.cout, 'chantier');
      pr.finT = t + pr.heures * 3600000;
      pr.livreT = t;
    }
  } else if (t >= pr.finT) {
    if (pr.genre === 'nouveau') {
      agent.statut = 'actif';
      agent.depuisT = t;
    } else {
      agent.echelle = echelle(agent) * (1 + pr.part);
    }
    agent.projetsFaits = (agent.projetsFaits || 0) + 1;
    ctx.projetTermine = ctx.projetTermine || [];
    ctx.projetTermine.push({ agent: agent.id, genre: pr.genre });
    agent.projet = null;
  }
  void regles;
  return agent.statut === 'chantier';
}

/*
 * Un pas de LIQUIDATION : plus de production ; on vend le stock au prix du marché (un peu en
 * dessous du coût), les intrants restants sont revendus aussi. Quand tout est vendu (ou au bout
 * de liquidationJours), le site est abandonné.
 */
function pasLiquidation(ctx, agent, def) {
  const { etat, regles } = ctx;
  agent.ventesPas = 0;
  agent.achatsPas = {};
  const ville = agent.ville;
  const stocks = agent.stocks[ville] || {};
  for (const [p, q] of Object.entries(stocks)) {
    const dispo = Math.floor(ordres.stockDisponible(agent, ville, p));
    if (dispo <= 0) continue;
    // Prix de solde : un peu sous le prix habituel, jamais en dessous de la moitié du coût de revient (pas de bradage à 1 centime).
    const base = p === agent.produit ? agent.prixVente * regles.parametres.pnj.soldePrixVente : (agent.prixMoyenAchat[p] || prixReference(etat, regles, ville, p)) * regles.parametres.pnj.soldePrixAchat;
    const prix = Math.max(1, Math.floor(Math.max(base, p === agent.produit ? agent.coutUnitaire * 0.5 : 0)));
    ordres.placerOrdre(ctx, agent, { ville, produit: p, sens: 'vente', prix, qte: dispo });
    void q;
  }
}

/** Reste-t-il quelque chose à vendre ? */
function resteStock(agent) {
  return Object.values(agent.stocks[agent.ville] || {}).some((q) => q >= 1);
}

module.exports = { besoinsConstruction, vieillir, rendement, entretenir, fraisFixes, payerLoyer, nombreEmplacements, pasChantier, pasLiquidation, resteStock, prixReference, echelle, borner, J };
