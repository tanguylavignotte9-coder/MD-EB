'use strict';
/*
 * Grand livre de l'argent : sources (création) et puits (destruction).
 *
 * Règle d'or : l'argent ne peut apparaître ou disparaître QUE par une des catégories
 * ci-dessous. Tout le reste est un simple transfert entre agents (salaires, achats,
 * dividendes...). On peut donc toujours vérifier :
 *
 *     masse monétaire = total des sources − total des puits
 *
 * Les tests vérifient cette égalité au centime près.
 */

const CATEGORIES = {
  dotation_initiale: { type: 'source', nom: "Dotation initiale du monde", description: "Argent présent à la création du monde (trésorerie des habitants et des entreprises PNJ)." },
  capital_joueurs: { type: 'source', nom: 'Capital de départ des joueurs', description: 'Somme versée à chaque nouveau joueur (paramètre argent.capitalDepartJoueur).' },
  revenus_exterieurs: { type: 'source', nom: 'Revenus extérieurs des habitants', description: "Salaires et revenus des secteurs que le jeu ne simule pas (services, administrations...). Paramètre argent.revenuExterieurParHabitantJour." },
  depenses_hors_filieres: { type: 'puits', nom: 'Dépenses hors filières', description: "Ce que les habitants dépensent pour tout ce que le jeu ne simule pas (logement, loisirs...). Ils dépensent l'épargne qui dépasse leur épargne de référence." },
  importations: { type: 'puits', nom: 'Importations', description: "Argent payé à l'extérieur du jeu : pétrole brut, achats de gros hors simulation, transport." },
  accise: { type: 'puits', nom: 'Accise sur les carburants', description: "Taxe prélevée par l'État sur chaque hectolitre de carburant mis en vente." },
  taxe_transactions: { type: 'puits', nom: 'Taxe sur les transactions', description: "Prélevée sur chaque échange, côté acheteur ET côté vendeur (paramètre argent.taxeTransaction)." },
};

// Flux internes suivis pour information (ils ne changent pas la masse monétaire).
const INTERNES = {
  salaires: 'Salaires versés aux habitants',
  dividendes: 'Dividendes versés aux habitants',
  recapitalisations: 'Recapitalisations par les habitants',
  achats_habitants: 'Achats des habitants sur les marchés',
};

function creerGrandLivre() {
  const zero = () => Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, 0]));
  const zeroInternes = () => Object.fromEntries(Object.keys(INTERNES).map((c) => [c, 0]));
  return { totaux: zero(), jour: null, duJour: zero(), hier: zero(), internesDuJour: zeroInternes(), internesHier: zeroInternes() };
}

function verifierMontant(montant) {
  if (!Number.isInteger(montant) || montant < 0) throw new Error(`Montant incorrect dans le grand livre : ${montant}`);
}

// Crée de l'argent sur le compte d'un agent.
function creer(etat, categorie, agent, montant) {
  verifierMontant(montant);
  if (CATEGORIES[categorie].type !== 'source') throw new Error(`${categorie} n'est pas une source`);
  agent.argent += montant;
  etat.flux.totaux[categorie] += montant;
  etat.flux.duJour[categorie] += montant;
}

// Détruit de l'argent pris sur le compte d'un agent.
function detruire(etat, categorie, agent, montant) {
  verifierMontant(montant);
  if (CATEGORIES[categorie].type !== 'puits') throw new Error(`${categorie} n'est pas un puits`);
  if (agent.argent < montant) throw new Error(`Solde insuffisant pour ${agent.id}`);
  agent.argent -= montant;
  etat.flux.totaux[categorie] += montant;
  etat.flux.duJour[categorie] += montant;
}

// Transfert interne entre deux agents (aucune création).
function transferer(etat, de, vers, montant, interne = null) {
  verifierMontant(montant);
  if (de.argent < montant) throw new Error(`Solde insuffisant pour ${de.id}`);
  de.argent -= montant;
  vers.argent += montant;
  if (interne) etat.flux.internesDuJour[interne] += montant;
}

// Nouveau jour (heure de Paris) : on archive les compteurs du jour écoulé.
function changerDeJour(etat, date) {
  const f = etat.flux;
  const archive = f.jour ? { jour: f.jour, flux: { ...f.duJour }, internes: { ...f.internesDuJour } } : null;
  f.hier = f.duJour;
  f.internesHier = f.internesDuJour;
  f.duJour = Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, 0]));
  f.internesDuJour = Object.fromEntries(Object.keys(INTERNES).map((c) => [c, 0]));
  f.jour = date;
  return archive;
}

function masseMonetaire(etat) {
  let total = 0;
  for (const a of Object.values(etat.agents)) total += a.argent;
  return total;
}

function soldeTheorique(etat) {
  let s = 0;
  for (const [c, def] of Object.entries(CATEGORIES)) s += (def.type === 'source' ? 1 : -1) * etat.flux.totaux[c];
  return s;
}

module.exports = { CATEGORIES, INTERNES, creerGrandLivre, creer, detruire, transferer, changerDeJour, masseMonetaire, soldeTheorique };
