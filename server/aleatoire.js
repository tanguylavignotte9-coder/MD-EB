'use strict';
/*
 * Générateur pseudo-aléatoire déterministe (mulberry32).
 * Son état est un simple entier sauvegardé avec la partie : relancer la simulation
 * depuis la même sauvegarde donne exactement le même résultat.
 */
function suivant(etat) {
  let a = (etat.rng + 0x6d2b79f5) >>> 0;
  etat.rng = a;
  a = Math.imul(a ^ (a >>> 15), a | 1);
  a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296; // nombre dans [0, 1[
}

module.exports = { suivant };
