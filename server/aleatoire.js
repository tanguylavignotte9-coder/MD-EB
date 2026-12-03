'use strict';
/*
 * Générateur pseudo-aléatoire déterministe (mulberry32).
 * Son état est un simple entier sauvegardé avec la partie : relancer la simulation
 * depuis la même sauvegarde donne exactement le même résultat.
 */
// cle : nom du champ de `etat` qui garde l'état du générateur (plusieurs flux indépendants possibles :
// 'rng' pour le monde de P1, 'rngFret' pour la bourse de fret, etc.).
function suivant(etat, cle = 'rng') {
  let a = (etat[cle] + 0x6d2b79f5) >>> 0;
  etat[cle] = a;
  a = Math.imul(a ^ (a >>> 15), a | 1);
  a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296; // nombre dans [0, 1[
}

module.exports = { suivant };
