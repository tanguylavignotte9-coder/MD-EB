'use strict';
/*
 * Passer, annuler et régler des ordres, pour tous les agents (joueurs, habitants, PNJ).
 *
 * Réservations : un ordre d'achat bloque l'argent nécessaire (prix × quantité + taxe),
 * un ordre de vente bloque la marchandise. On ne peut donc jamais promettre ce qu'on n'a pas.
 *   agent.argentEngage           : argent bloqué par les ordres d'achat ouverts
 *   agent.engages[ville][produit] : marchandise bloquée par les ordres de vente ouverts
 *   agent.ordres[id] = clé du marché, pour retrouver ses ordres
 */
const carnet = require('./carnet');
const argent = require('./argent');

const cleMarche = (ville, produit) => `${ville}|${produit}`;

function stock(agent, ville, produit) {
  return (agent.stocks[ville] && agent.stocks[ville][produit]) || 0;
}
function ajouterStock(agent, ville, produit, q) {
  if (!agent.stocks[ville]) agent.stocks[ville] = {};
  agent.stocks[ville][produit] = (agent.stocks[ville][produit] || 0) + q;
}
function engage(agent, ville, produit) {
  return (agent.engages[ville] && agent.engages[ville][produit]) || 0;
}
function ajouterEngage(agent, ville, produit, q) {
  if (!agent.engages[ville]) agent.engages[ville] = {};
  agent.engages[ville][produit] = (agent.engages[ville][produit] || 0) + q;
  if (agent.engages[ville][produit] === 0) delete agent.engages[ville][produit];
}

const argentDisponible = (agent) => agent.argent - agent.argentEngage;
const stockDisponible = (agent, ville, produit) => stock(agent, ville, produit) - engage(agent, ville, produit);

function taxe(regles, montant) {
  return Math.round(montant * regles.parametres.argent.taxeTransaction);
}
// Argent à bloquer pour un ordre d'achat (arrondi au centime supérieur).
function reservation(regles, prix, qte) {
  return prix * qte + Math.ceil(prix * qte * regles.parametres.argent.taxeTransaction);
}

/*
 * Règlement d'un échange. Appelé par le carnet d'ordres.
 * ctx : { etat, regles, marche, t, surEchange }
 */
function regler(ctx, achat, vente, q, prix) {
  const { etat, regles, marche } = ctx;
  const acheteur = etat.agents[achat.agent];
  const vendeur = etat.agents[vente.agent];
  const montant = prix * q;
  const taxeA = taxe(regles, montant);
  const taxeV = taxe(regles, montant);

  // Libération de la réservation correspondant à la quantité échangée.
  const restantApres = achat.qte - q;
  const libere = restantApres === 0 ? achat.reserve : Math.min(achat.reserve, reservation(regles, achat.prix, q));
  achat.reserve -= libere;
  acheteur.argentEngage -= libere;
  ajouterEngage(vendeur, marche.ville, marche.produit, -q);

  // Argent : l'acheteur paie, le vendeur encaisse, les taxes sont détruites.
  argent.transferer(etat, acheteur, vendeur, montant, acheteur.type === 'population' ? 'achats_habitants' : null);
  argent.detruire(etat, 'taxe_transactions', acheteur, taxeA);
  argent.detruire(etat, 'taxe_transactions', vendeur, taxeV);

  // Coût moyen pondéré des intrants d'un producteur PNJ (sert à calculer son coût de revient).
  if (acheteur.type === 'pnj') {
    const avant = Math.max(0, stock(acheteur, marche.ville, marche.produit));
    const ancien = acheteur.prixMoyenAchat[marche.produit] || prix;
    acheteur.prixMoyenAchat[marche.produit] = (avant * ancien + q * prix) / (avant + q);
  }

  // Marchandise.
  ajouterStock(vendeur, marche.ville, marche.produit, -q);
  ajouterStock(acheteur, marche.ville, marche.produit, q);

  // Mémoire du marché.
  enregistrerEchange(ctx, q, prix, acheteur, vendeur);
  if (acheteur.type === 'pnj') acheteur.achatsPas[marche.produit] = (acheteur.achatsPas[marche.produit] || 0) + q;
  if (vendeur.type === 'pnj') vendeur.ventesPas += q;
  if (ctx.surEchange) ctx.surEchange({ marche, q, prix, acheteur, vendeur, taxeA, taxeV, t: ctx.t });
}

function enregistrerEchange(ctx, q, prix, acheteur, vendeur) {
  const { marche, t, regles } = ctx;
  marche.dernierPrix = prix;
  marche.dernierEchangeT = t;
  marche.echanges.unshift({ t, q, prix, a: acheteur.id, v: vendeur.id });
  const max = regles.parametres.historique.derniersEchanges;
  if (marche.echanges.length > max) marche.echanges.length = max;
  // Bougie (cours d'ouverture, plus haut, plus bas, clôture, volume) de la période en cours.
  const duree = regles.parametres.historique.bougieMinutes * 60000;
  const debut = Math.floor(t / duree) * duree;
  let b = marche.bougie;
  if (b && b.debut !== debut) {
    if (ctx.bougiesFermees) ctx.bougiesFermees.push({ ville: marche.ville, produit: marche.produit, ...b });
    b = null;
  }
  if (!b) b = marche.bougie = { debut, o: prix, h: prix, b: prix, c: prix, v: 0, val: 0 };
  b.h = Math.max(b.h, prix);
  b.b = Math.min(b.b, prix);
  b.c = prix;
  b.v += q;
  b.val += prix * q;
}

/**
 * Place un ordre pour un agent. Vérifie les réservations, confronte au carnet.
 * Retourne { ordre, echanges } ou lance une Error au message lisible (pour les joueurs).
 */
function placerOrdre(ctx, agent, { ville, produit, sens, prix, qte }) {
  const { etat, regles } = ctx;
  if (!Number.isInteger(qte) || qte <= 0) throw new Error('La quantité doit être un entier positif.');
  if (!Number.isInteger(prix) || prix <= 0) throw new Error('Le prix doit être positif.');
  const marche = etat.marches[cleMarche(ville, produit)];
  if (!marche) throw new Error('Marché inconnu.');

  let reserve = 0;
  if (sens === 'achat') {
    reserve = reservation(regles, prix, qte);
    if (reserve > argentDisponible(agent)) throw new Error('Argent disponible insuffisant (pensez aux ordres déjà ouverts et à la taxe).');
  } else if (sens === 'vente') {
    if (qte > stockDisponible(agent, ville, produit)) throw new Error('Stock disponible insuffisant dans cette ville.');
  } else {
    throw new Error('Sens inconnu.');
  }

  etat.seqOrdre += 1;
  const ordre = { id: etat.seqOrdre, agent: agent.id, sens, prix, qte, qteInit: qte, t: ctx.t };
  if (sens === 'achat') {
    ordre.reserve = reserve;
    agent.argentEngage += reserve;
  } else {
    ajouterEngage(agent, ville, produit, qte);
  }

  const echanges = carnet.ajouterOrdre(marche, ordre, (a, v, q, p) => regler({ ...ctx, marche }, a, v, q, p));
  // Ordres soldés (le nôtre et ceux d'en face) : on nettoie les index.
  for (const e of echanges) {
    for (const o of [e.achat, e.vente]) {
      if (o.qte === 0) delete etat.agents[o.agent].ordres[o.id];
    }
  }
  if (ordre.qte > 0) agent.ordres[ordre.id] = marche.ville + '|' + marche.produit;
  return { ordre, echanges, marche };
}

// Annule un ordre et libère ce qu'il bloquait. Retourne l'ordre ou null.
function annulerOrdre(etat, agent, id) {
  const cle = agent.ordres[id];
  if (!cle) return null;
  const marche = etat.marches[cle];
  const ordre = carnet.retirerOrdre(marche, id);
  delete agent.ordres[id];
  if (!ordre) return null;
  if (ordre.sens === 'achat') agent.argentEngage -= ordre.reserve;
  else ajouterEngage(agent, marche.ville, marche.produit, -ordre.qte);
  return ordre;
}

function annulerTousLesOrdres(etat, agent) {
  for (const id of Object.keys(agent.ordres)) annulerOrdre(etat, agent, Number(id));
}

// Liste des ordres ouverts d'un agent (pour l'affichage).
function ordresOuverts(etat, agent) {
  const res = [];
  for (const [id, cle] of Object.entries(agent.ordres)) {
    const m = etat.marches[cle];
    const o = [...m.achats, ...m.ventes].find((x) => x.id === Number(id));
    if (o) res.push({ ...o, ville: m.ville, produit: m.produit });
  }
  return res.sort((a, b) => b.id - a.id);
}

module.exports = {
  cleMarche, stock, ajouterStock, engage, argentDisponible, stockDisponible,
  reservation, taxe, placerOrdre, annulerOrdre, annulerTousLesOrdres, ordresOuverts,
};
