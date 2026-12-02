'use strict';
/*
 * Carnet d'ordres d'UN marché (une ville × un produit).
 *
 * Le jeu ne fixe aucun prix : un échange a lieu quand un acheteur accepte de payer
 * au moins ce qu'un vendeur demande.
 *
 *   - achats : ordres d'achat, du plus offrant au moins offrant (puis du plus ancien au plus récent)
 *   - ventes : ordres de vente, du moins cher au plus cher (puis du plus ancien au plus récent)
 *
 * Quand un nouvel ordre arrive, il est d'abord confronté au camp d'en face. L'échange se fait
 * au prix de l'ordre qui attendait déjà dans le carnet (règle classique « prix du premier arrivé »).
 * Ce qui n'a pas pu être échangé reste dans le carnet (ordre « limite »).
 *
 * Ce module ne connaît rien aux joueurs ni à l'argent : le règlement de chaque échange est
 * délégué à la fonction `executer` fournie par l'appelant. Il est donc facile à tester seul.
 *
 * Un ordre : { id, agent, sens: 'achat'|'vente', prix (centimes, entier), qte (entier restant), t }
 */

function creerMarche(ville, produit) {
  return { ville, produit, achats: [], ventes: [], dernierPrix: null, dernierEchangeT: null, echanges: [], bougie: null };
}

// L'ordre a passe-t-il avant l'ordre b dans son camp ?
function avant(a, b, sens) {
  if (a.prix !== b.prix) return sens === 'achat' ? a.prix > b.prix : a.prix < b.prix;
  return a.id < b.id;
}

// Insertion à la bonne place (recherche dichotomique).
function inserer(marche, ordre) {
  const liste = ordre.sens === 'achat' ? marche.achats : marche.ventes;
  let bas = 0;
  let haut = liste.length;
  while (bas < haut) {
    const milieu = (bas + haut) >> 1;
    if (avant(liste[milieu], ordre, ordre.sens)) bas = milieu + 1;
    else haut = milieu;
  }
  liste.splice(bas, 0, ordre);
}

/**
 * Confronte `ordre` au carnet puis place le reste.
 * executer(achat, vente, quantite, prix) règle chaque échange.
 * Retourne la liste des échanges réalisés [{ quantite, prix, achat, vente }].
 */
function ajouterOrdre(marche, ordre, executer) {
  const enFace = ordre.sens === 'achat' ? marche.ventes : marche.achats;
  const echanges = [];
  while (ordre.qte > 0 && enFace.length > 0) {
    const meilleur = enFace[0];
    const croise = ordre.sens === 'achat' ? ordre.prix >= meilleur.prix : ordre.prix <= meilleur.prix;
    if (!croise) break;
    if (meilleur.agent === ordre.agent) break; // jamais d'échange avec soi-même (vérifié en amont)
    const quantite = Math.min(ordre.qte, meilleur.qte);
    const prix = meilleur.prix; // prix de l'ordre qui attendait
    const achat = ordre.sens === 'achat' ? ordre : meilleur;
    const vente = ordre.sens === 'achat' ? meilleur : ordre;
    executer(achat, vente, quantite, prix);
    ordre.qte -= quantite;
    meilleur.qte -= quantite;
    if (meilleur.qte === 0) enFace.shift();
    echanges.push({ quantite, prix, achat, vente });
  }
  if (ordre.qte > 0) inserer(marche, ordre);
  return echanges;
}

// Retire un ordre du carnet ; retourne l'ordre retiré ou null.
function retirerOrdre(marche, id) {
  for (const liste of [marche.achats, marche.ventes]) {
    const i = liste.findIndex((o) => o.id === id);
    if (i >= 0) return liste.splice(i, 1)[0];
  }
  return null;
}

const meilleurAchat = (marche) => marche.achats[0] || null;
const meilleureVente = (marche) => marche.ventes[0] || null;

/**
 * Vue agrégée par niveau de prix (pour l'affichage du carnet).
 * Retourne [{ prix, qte, ordres: [{agent, qte}] }] limité à `niveaux` niveaux.
 */
function niveaux(liste, nombre = 10) {
  const res = [];
  for (const o of liste) {
    let n = res[res.length - 1];
    if (!n || n.prix !== o.prix) {
      if (res.length >= nombre) break;
      n = { prix: o.prix, qte: 0, ordres: [] };
      res.push(n);
    }
    n.qte += o.qte;
    n.ordres.push({ agent: o.agent, qte: o.qte });
  }
  return res;
}

module.exports = { creerMarche, ajouterOrdre, retirerOrdre, meilleurAchat, meilleureVente, niveaux, inserer };
