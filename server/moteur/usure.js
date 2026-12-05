'use strict';
/*
 * Usure et entretien des sites (P5) — mêmes règles pour les joueurs, les concurrents PNJ et les
 * établissements PNJ d'approvisionnement.
 *
 *  - L'usure va de 0 (neuf) à 1 (à l'arrêt). Elle monte chaque jour de « parJourRepos » (le
 *    simple passage du temps) plus « parJourActivite » × le taux d'utilisation du site, le tout
 *    × le facteur de son type (usureFacteur dans sites.json : une centrale nucléaire s'use bien
 *    plus lentement qu'une boulangerie).
 *  - Jusqu'à « seuilGene », aucun effet. Au-delà, le rendement (production réelle ÷ capacité)
 *    baisse en ligne droite jusqu'à « rendementMin » à 100 % ; à 100 % le site s'arrête.
 *  - Un ENTRETIEN remet à neuf une part de l'usure. Il consomme des MATÉRIAUX (la même liste que
 *    la construction du site : béton, acier, planches...) et de la main-d'œuvre (payée aux
 *    habitants de la ville) : pour remettre le site tout à fait à neuf, il faut
 *    materiauxPartConstruction × ses matériaux de construction et coutPartConstruction × son coût
 *    de construction. Cela crée une demande permanente de matériaux.
 *
 * Ce module ne contient que des calculs purs : l'appelant retire les matériaux d'un stock et
 * paie la main-d'œuvre (une entreprise passe par E.payer, un établissement PNJ par argent.transferer).
 */


/** Rendement d'un site selon son usure (1 = plein rendement, 0 = à l'arrêt). */
const { borner } = require('../utilitaires');
const { EPS } = require('../constantes');
function rendement(regles, usure) {
  const U = regles.parametres.usure;
  if (usure >= 1) return 0;
  if (usure <= U.seuilGene) return 1;
  return 1 - (1 - U.rendementMin) * (usure - U.seuilGene) / (1 - U.seuilGene);
}

/** Usure gagnée pendant dtJ jours, avec sa décomposition (pour les infobulles). */
function usureDuPas(regles, typeSite, utilisation, dtJ) {
  const U = regles.parametres.usure;
  const f = typeSite.usureFacteur === undefined ? 1 : typeSite.usureFacteur;
  const repos = U.parJourRepos * f * dtJ;
  const activite = U.parJourActivite * f * borner(utilisation, 0, 1) * dtJ;
  return { repos, activite, total: repos + activite };
}

/** Usure par jour à un taux d'utilisation donné (affichage et prévisions). */
function usureParJour(regles, typeSite, utilisation) {
  return usureDuPas(regles, typeSite, utilisation, 1).total;
}

/*
 * Ce qu'il faut pour remettre à neuf une part `part` de l'usure : quantités de chaque matériau
 * et main-d'œuvre en centimes. Les quantités sont entières (arrondies au supérieur) : on ne
 * livre pas 0,3 m³ de béton.
 */
function besoins(regles, typeSite, part) {
  const U = regles.parametres.usure;
  const materiaux = {};
  for (const [p, q] of Object.entries(typeSite.construction.materiaux || {})) {
    const n = Math.ceil(q * U.materiauxPartConstruction * part - EPS);
    if (n > 0) materiaux[p] = n;
  }
  return { materiaux, cout: Math.round(typeSite.construction.cout * U.coutPartConstruction * part) };
}

/** Texte d'état pour une usure donnée. */
function etatTexte(regles, usure) {
  const U = regles.parametres.usure;
  if (usure >= 1) return 'À l\'arrêt (usure complète)';
  if (usure >= U.alerte) return 'Très usé';
  if (usure > U.seuilGene) return 'Usé : rendement réduit';
  return 'Bon état';
}

module.exports = { rendement, usureDuPas, usureParJour, besoins, etatTexte };
