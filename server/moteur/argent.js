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
  dotation_initiale: { type: 'source', nom: "Dotation initiale du monde", description: "Argent présent à la création du monde (trésorerie des habitants et des entreprises installées)." },
  capital_joueurs: { type: 'source', nom: 'Capital de départ des joueurs', description: 'Somme versée à chaque nouveau joueur (paramètre argent.capitalDepartJoueur).' },
  revenus_exterieurs: { type: 'source', nom: 'Revenus extérieurs des habitants', description: "Salaires et revenus des secteurs que le jeu ne simule pas (services, administrations...). Paramètre argent.revenuExterieurParHabitantJour." },
  depenses_hors_filieres: { type: 'puits', nom: 'Dépenses hors filières', description: "Ce que les habitants dépensent pour tout ce que le jeu ne simule pas (logement, loisirs...). Ils dépensent l'épargne qui dépasse leur épargne de référence." },
  importations: { type: 'puits', nom: 'Importations', description: "Argent payé à l'étranger pour les marchandises importées par les ports et les postes frontière (prix mondial + frais d'importation)." },
  // P4 : l'étranger achète aussi.
  exportations: { type: 'source', nom: 'Exportations', description: "Argent payé par l'étranger pour les marchandises qui quittent le pays par un port ou un poste frontière (prix mondial − frais d'exportation)." },
  accise: { type: 'puits', nom: 'Accise sur les carburants', description: "Taxe prélevée par l'État sur chaque hectolitre de carburant mis en vente." },
  taxe_transactions: { type: 'puits', nom: 'Taxe sur les transactions', description: "Prélevée sur chaque échange, côté acheteur ET côté vendeur (paramètre argent.taxeTransaction)." },
  equipements: { type: 'puits', nom: 'Équipements et travaux', description: "Construction et aménagement des sites, achat de véhicules : payés à des fournisseurs hors du jeu (bâtiment, constructeurs)." },
  locations_vehicules: { type: 'puits', nom: 'Locations de véhicules', description: "Loyers des véhicules loués, payés à des loueurs hors du jeu." },
  energie: { type: 'puits', nom: 'Énergie (avant P4)', description: "Avant P4, l'électricité des sites était payée à des fournisseurs hors du jeu. Depuis P4, elle est produite par les centrales du jeu et achetée au réseau (flux interne « électricité »)." },
  entretien: { type: 'puits', nom: 'Entretien des véhicules', description: "Entretien courant (au km) et révisions des véhicules, payés à des garages hors du jeu." },
  interets: { type: 'puits', nom: 'Intérêts bancaires', description: "Intérêts du découvert des entreprises, payés à la banque (hors du jeu)." },
  // P3 : fin de vie des entreprises.
  reventes_occasion: { type: 'source', nom: "Véhicules rachetés d'occasion", description: "Véhicules achetés revendus à un garage (acheteur hors du jeu), à leur valeur nette comptable moins une décote (paramètre revente.decoteVehiculePnj). Toujours moins que le prix payé à l'achat (puits « équipements »)." },
  // P5 : l'État reverse l'accise (équilibre de la masse monétaire, voir docs/DECISIONS.md).
  accise_reversee: { type: 'source', nom: "Accise reversée par l'État", description: "L'État reverse aux habitants, sous forme de salaires publics et de services, la part de l'accise de la veille fixée par argent.partAcciseReversee. Elle compense (en partie) le puits « accise » : sans elle, la masse monétaire fondait de plusieurs points par mois." },
  dettes_effacees: { type: 'source', nom: 'Dettes effacées par la banque', description: "Quand une entreprise liquidée ne peut pas rembourser son découvert (même avec la caution de son dirigeant), la banque efface le reste. C'est de l'argent qui avait été prêté et ne reviendra pas." },
};

// Flux internes suivis pour information (ils ne changent pas la masse monétaire).
const INTERNES = {
  salaires: 'Salaires versés aux habitants',
  dividendes: 'Dividendes versés aux habitants',
  recapitalisations: 'Recapitalisations par les habitants',
  achats_habitants: 'Achats des habitants sur les marchés',
  salaires_entreprises: 'Salaires versés par les entreprises des joueurs',
  loyers: 'Loyers versés aux propriétaires (habitants)',
  terrains: 'Achats de terrains et locaux aux habitants',
  manutention: 'Manutention payée aux habitants',
  fret_habitants: 'Transport payé par les habitants (bourse de fret)',
  fret_entreprises: 'Transport payé entre entreprises (bourse de fret)',
  capital_entreprises: 'Capital apporté aux entreprises par les joueurs',
  dividendes_entreprises: 'Dividendes versés aux joueurs par leurs entreprises',
  capital_concurrents: 'Capital apporté aux entreprises concurrentes par les habitants',
  dividendes_concurrents: 'Dividendes versés aux habitants par les entreprises concurrentes',
  cessions_pnj: 'Terrains et locaux rachetés par des repreneurs (habitants)',
  cessions_joueurs: 'Biens vendus entre joueurs',
  cautions: "Dettes d'entreprises liquidées payées par la caution du dirigeant",
  liquidations: 'Boni de liquidation rendu aux propriétaires',
  // P4
  electricite: "Électricité achetée au réseau (puis payée aux centrales)",
  acheminement_electricite: "Acheminement de l'électricité (entretien des lignes, versé aux habitants)",
  fret_pnj: 'Transport des lots des comptoirs de négoce (joueurs et convois des transporteurs)',
  // P5
  entretien_sites: "Main-d'œuvre de l'entretien des sites, versée aux habitants",
  peage_reseau: "Péage d'acheminement versé au gestionnaire du réseau électrique",
  capital_societes: "Capital apporté aux entreprises par les habitants (nouveaux sites et comptoirs, renflouements)",
  liquidations_pnj: "Caisse d'un site ou d'un comptoir fermé, rendue aux habitants",
  ferraille: 'Véhicules mis à la casse (payés par les habitants)',
  vehicules_occasion: "Véhicules d'occasion achetés à un transporteur",
  sites_occasion: "Sites et dépôts fermés rachetés par des joueurs ou d'autres entreprises",
};

function creerGrandLivre() {
  const zero = () => Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, 0]));
  const zeroInternes = () => Object.fromEntries(Object.keys(INTERNES).map((c) => [c, 0]));
  return { totaux: zero(), jour: null, duJour: zero(), hier: zero(), internesDuJour: zeroInternes(), internesHier: zeroInternes() };
}

function verifierMontant(montant) {
  if (!Number.isInteger(montant) || montant < 0) throw new Error(`Montant incorrect dans le grand livre : ${montant}`);
}

/*
 * Peut-on débiter `montant` ? Les entreprises des joueurs ont droit à un découvert (agent.decouvertMax).
 * forcer = true : charges obligatoires (salaires, loyers, intérêts) débitées même au-delà du découvert ;
 * l'entreprise passe alors en cessation d'activité (voir entreprises.js).
 */
function peutDebiter(agent, montant, forcer) {
  return forcer || agent.argent - montant >= -(agent.decouvertMax || 0);
}

// Les catégories ajoutées après la création d'un monde valent 0 au départ.
function ajouterAuLivre(etat, categorie, montant) {
  etat.flux.totaux[categorie] = (etat.flux.totaux[categorie] || 0) + montant;
  etat.flux.duJour[categorie] = (etat.flux.duJour[categorie] || 0) + montant;
}

// Crée de l'argent sur le compte d'un agent.
function creer(etat, categorie, agent, montant) {
  verifierMontant(montant);
  if (CATEGORIES[categorie].type !== 'source') throw new Error(`${categorie} n'est pas une source`);
  agent.argent += montant;
  ajouterAuLivre(etat, categorie, montant);
}

// Détruit de l'argent pris sur le compte d'un agent.
function detruire(etat, categorie, agent, montant, forcer = false) {
  verifierMontant(montant);
  if (CATEGORIES[categorie].type !== 'puits') throw new Error(`${categorie} n'est pas un puits`);
  if (!peutDebiter(agent, montant, forcer)) throw new Error(`Solde insuffisant pour ${agent.id}`);
  agent.argent -= montant;
  ajouterAuLivre(etat, categorie, montant);
}

// Transfert interne entre deux agents (aucune création).
function transferer(etat, de, vers, montant, interne = null, forcer = false) {
  verifierMontant(montant);
  if (!peutDebiter(de, montant, forcer)) throw new Error(`Solde insuffisant pour ${de.id}`);
  de.argent -= montant;
  vers.argent += montant;
  if (interne) etat.flux.internesDuJour[interne] = (etat.flux.internesDuJour[interne] || 0) + montant;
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
  for (const [c, def] of Object.entries(CATEGORIES)) s += (def.type === 'source' ? 1 : -1) * (etat.flux.totaux[c] || 0);
  return s;
}

module.exports = { CATEGORIES, INTERNES, creerGrandLivre, creer, detruire, transferer, changerDeJour, masseMonetaire, soldeTheorique };
