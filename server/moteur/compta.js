'use strict';
/*
 * Comptabilité des entreprises des joueurs.
 *
 * Chaque euro qui entre ou sort de la trésorerie d'une entreprise passe par `ecrire()`
 * et est rangé dans un « poste ». On peut donc toujours vérifier, au centime :
 *
 *   trésorerie = capital apporté − dividendes − investissements + somme des postes payés en argent
 *
 * Compte de résultat (présentation « par nature », comme en France) :
 *   produits (ventes, fret) − charges (achats, salaires, énergie, carburant, loyers...)
 *   − amortissements + variation des stocks  =  résultat
 *
 * La « variation des stocks » corrige les achats : acheter 100 € de farine qu'on n'a pas encore
 * utilisée n'est pas une perte, c'est un stock. Les stocks sont valorisés à leur coût d'achat
 * (coût moyen pondéré) ; un produit fabriqué vaut ses intrants + ses achats hors simulation + l'accise.
 * Les salaires, l'énergie et les loyers restent des charges de la période.
 *
 * Bilan simplifié :
 *   actif  = immobilisations nettes (terrains, bâtiments, véhicules) + stocks + trésorerie
 *   passif = capital − dividendes + résultats cumulés (+ découvert bancaire si la trésorerie est négative)
 *
 * Comptabilité analytique : chaque écriture peut être rattachée à des « objets » (un site « s3 »,
 * un véhicule « v2 », un produit « p:pain ») pour calculer une marge par site, par véhicule, par produit.
 * Deux lignes n'existent qu'en analytique : le coût des marchandises vendues (cmv) et le carburant
 * consommé (conso_carburant), valorisés au coût moyen.
 */

const POSTES = {
  ventes: { nom: 'Ventes de marchandises', type: 'produit', description: 'Ce que les acheteurs vous ont payé sur les marchés (avant taxe).' },
  fret_recu: { nom: 'Prestations de transport', type: 'produit', description: 'Missions de la bourse de fret livrées par vos véhicules.' },
  achats: { nom: 'Achats de marchandises et matières', type: 'charge', description: 'Ce que vous avez payé sur les marchés (avant taxe), hors carburant des véhicules.' },
  taxes: { nom: 'Taxes', type: 'charge', description: 'Taxe sur les transactions (achats et ventes) et accise sur les carburants produits.' },
  importations: { nom: 'Achats hors simulation', type: 'charge', description: 'Matières achetées sur le marché mondial (pétrole brut du terminal pétrolier).' },
  salaires: { nom: 'Salaires', type: 'charge', description: 'Employés des sites et chauffeurs, versés en continu aux habitants de la ville.' },
  energie: { nom: 'Énergie', type: 'charge', description: 'Électricité et chauffage des sites (production et stockage).' },
  carburant: { nom: 'Carburant acheté à la pompe', type: 'charge', description: 'Carburant acheté au marché local au départ d\'un trajet, quand l\'entreprise n\'en avait pas en stock.' },
  loyers: { nom: 'Loyers des emplacements', type: 'charge', description: 'Loyers des locaux et terrains loués, versés aux propriétaires (habitants).' },
  locations: { nom: 'Locations de véhicules', type: 'charge', description: 'Loyers des véhicules loués.' },
  entretien: { nom: 'Entretien des véhicules et des sites', type: 'charge', description: 'Entretien au kilomètre et révisions des véhicules ; main-d\'œuvre de l\'entretien des sites (les matériaux consommés, eux, sortent de vos stocks).' },
  manutention: { nom: 'Manutention', type: 'charge', description: 'Déplacements de marchandises entre deux de vos lieux dans la même ville.' },
  fret_paye: { nom: 'Transport sous-traité', type: 'charge', description: 'Missions de fret que vous avez publiées et qu\'un transporteur a livrées.' },
  interets: { nom: 'Intérêts du découvert', type: 'charge', description: 'Intérêts payés à la banque quand la trésorerie est négative.' },
  cautions: { nom: 'Caution d\'une entreprise sœur', type: 'charge', description: 'Découvert d\'une de vos entreprises liquidée, payé par celle-ci (le dirigeant s\'était porté caution).' },
  dettes_effacees: { nom: 'Dette effacée par la banque', type: 'produit', description: 'Part du découvert qu\'une entreprise liquidée n\'a pas pu rembourser.' },
  plus_values: { nom: 'Plus ou moins-values de cession', type: 'produit', calcule: true, description: 'Prix de vente d\'un bien (terrain, bâtiment, véhicule) moins sa valeur nette comptable. Négative quand on revend moins cher que la valeur au bilan.' },
  amortissements: { nom: 'Amortissements', type: 'charge', calcule: true, description: 'Usure comptable des bâtiments et véhicules achetés : leur prix est réparti sur leur durée de vie.' },
  production_immobilisee: { nom: 'Matériaux immobilisés', type: 'produit', calcule: true, description: "Matériaux (béton, acier, planches) mis en œuvre sur vos chantiers : ils quittent vos stocks et deviennent une partie de vos bâtiments (amortis ensuite). Ce n'est pas une perte : cette ligne compense la baisse des stocks." },
  variation_stocks: { nom: 'Variation des stocks', type: 'produit', calcule: true, description: 'Valeur des stocks en fin de période − valeur en début de période. Positive si vous avez stocké (les achats correspondants ne sont pas une perte), négative si vous avez déstocké.' },
};

// Lignes purement analytiques (n'entrent pas dans le compte de résultat).
const ANALYTIQUES = {
  cmv: { nom: 'Coût des marchandises vendues', description: 'Valeur au coût moyen de ce qui a été vendu.' },
  conso_carburant: { nom: 'Carburant consommé', description: 'Carburant brûlé pendant les trajets, au coût moyen.' },
};

// Postes qui ne sont pas des mouvements d'argent.
const NON_MONETAIRES = new Set(Object.entries(POSTES).filter(([, p]) => p.calcule).map(([c]) => c));

function creerCompta(jour) {
  return {
    capital: 0, dividendes: 0, investissements: 0, cessions: 0,
    jour, duJour: {}, analytiqueJour: {}, totaux: {},
    stocksDebutJour: 0,
    journal: [],
  };
}

/**
 * Enregistre une écriture.
 * @param montant  centimes, POSITIF pour un produit (argent qui entre), NÉGATIF pour une charge
 * @param objets   objets analytiques concernés (['s3', 'p:pain'])
 * @param libelle  si fourni, l'opération apparaît dans le journal des dernières opérations
 */
function ecrire(ent, poste, montant, objets = [], libelle = null, t = null) {
  if (!montant) return;
  const c = ent.compta;
  if (POSTES[poste]) {
    c.duJour[poste] = (c.duJour[poste] || 0) + montant;
    c.totaux[poste] = (c.totaux[poste] || 0) + montant;
  } else if (!ANALYTIQUES[poste]) {
    throw new Error(`Poste comptable inconnu : ${poste}`);
  }
  for (const o of objets) {
    if (!o) continue;
    const a = c.analytiqueJour[o] || (c.analytiqueJour[o] = {});
    a[poste] = (a[poste] || 0) + montant;
  }
  if (libelle) journal(ent, t, libelle, montant, poste);
}

function journal(ent, t, libelle, montant, poste) {
  const j = ent.compta.journal;
  j.unshift({ t, libelle, montant, poste });
  if (j.length > 60) j.length = 60;
}

// Opérations hors compte de résultat.
function apporterCapital(ent, montant, t) {
  ent.compta.capital += montant;
  journal(ent, t, 'Apport en capital', montant, 'capital');
}
function verserDividende(ent, montant, t) {
  ent.compta.dividendes += montant;
  journal(ent, t, 'Dividende versé', -montant, 'dividendes');
}
function investir(ent, montant, libelle, t) {
  ent.compta.investissements += montant;
  journal(ent, t, libelle, -montant, 'investissements');
}

/** Somme des postes payés en argent depuis la création (pour vérifier la trésorerie). */
function totalMonetaire(ent) {
  let s = 0;
  for (const [poste, m] of Object.entries(ent.compta.totaux)) if (!NON_MONETAIRES.has(poste)) s += m;
  return s;
}

/** Trésorerie attendue d'après la comptabilité : doit être égale à ent.argent, au centime. */
function tresorerieTheorique(ent) {
  const c = ent.compta;
  return c.capital - c.dividendes - c.investissements + (c.cessions || 0) + totalMonetaire(ent);
}

/**
 * Vente d'un bien (terrain, bâtiment, véhicule) : le prix encaissé n'est pas un « produit » du
 * compte de résultat (comme l'achat n'était pas une charge) ; seule la différence avec la valeur
 * nette comptable (plus ou moins-value) entre dans le résultat.
 */
function ceder(ent, prix, valeurNette, libelle, t) {
  ent.compta.cessions = (ent.compta.cessions || 0) + prix;
  ecrire(ent, 'plus_values', prix - valeurNette, []);
  journal(ent, t, libelle, prix, 'cessions');
}

/**
 * Clôture de la journée : calcule la variation des stocks et archive les compteurs.
 * Retourne { entreprise, jour, postes, analytique } (écrit ensuite en base).
 */
function cloturerJour(ent, stocksMaintenant, nouveauJour) {
  const c = ent.compta;
  const variation = stocksMaintenant - c.stocksDebutJour;
  if (variation) {
    c.duJour.variation_stocks = (c.duJour.variation_stocks || 0) + variation;
    c.totaux.variation_stocks = (c.totaux.variation_stocks || 0) + variation;
  }
  const archive = { entreprise: ent.id, jour: c.jour, postes: c.duJour, analytique: c.analytiqueJour };
  c.duJour = {};
  c.analytiqueJour = {};
  c.stocksDebutJour = stocksMaintenant;
  c.jour = nouveauJour;
  return archive;
}

/** Résultat cumulé depuis la création (avec la variation des stocks du jour en cours). */
function resultatCumule(ent, stocksMaintenant) {
  let s = 0;
  for (const m of Object.values(ent.compta.totaux)) s += m;
  return s + (stocksMaintenant - ent.compta.stocksDebutJour);
}

module.exports = {
  POSTES, ANALYTIQUES, NON_MONETAIRES, creerCompta, ecrire, journal, apporterCapital, verserDividende, investir, ceder,
  totalMonetaire, tresorerieTheorique, cloturerJour, resultatCumule,
};
