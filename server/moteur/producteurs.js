'use strict';
/*
 * Producteurs PNJ (personnages non-joueurs) : fermes, moulins, boulangeries, scieries...
 *
 * Ils font tourner l'économie même sans joueur. Leur comportement est volontairement simple
 * et entièrement explicable :
 *
 *  1. Coût de revient = salaires + intrants (au coût moyen d'achat) + coût externe + transport + taxe.
 *  2. Prix demandé = coût de revient + marge, corrigé selon le stock :
 *       stock sous la cible  → ça part vite → le prix monte (jusqu'à +sensibilité) ;
 *       stock au-dessus      → ça ne part pas → le prix baisse.
 *     Il reste entre « plancher × coût » et « plafond × coût ».
 *  3. Production = ventes moyennes des dernières 24 h + rattrapage de l'écart de stock,
 *     sans dépasser la capacité.
 *  4. Achats d'intrants : on vise un stock d'intrants de quelques heures. On accepte la
 *     meilleure offre de vente du marché (un peu plus si on est à court), sans jamais dépasser
 *     ce que la vente du produit fini permet de payer.
 *  5. Trésorerie : l'argent en trop est reversé aux habitants (dividendes) ; si la caisse est
 *     presque vide, les habitants remettent de l'argent (recapitalisation).
 *
 * Les durées sont exprimées en heures : le comportement ne dépend pas du pas de simulation.
 */
const argent = require('./argent');
const ordres = require('./ordres');

const borner = (x, min, max) => Math.min(max, Math.max(min, x));

function creerProducteur(regles, def) {
  const rec = regles.recetteParId[def.recette];
  const prix = regles.prixDepart[def.ville];
  const agent = {
    id: def.id,
    type: 'pnj',
    ville: def.ville,
    recette: def.recette,
    produit: def.produit,
    argent: 0,
    argentEngage: 0,
    stocks: { [def.ville]: { [def.produit]: def.cibleStock } },
    engages: {},
    ordres: {},
    utilisation: 1 / regles.parametres.producteurs.facteurCapacite,
    prixVente: prix[def.produit],
    prixAchat: {},
    prixMoyenAchat: {},
    ventesPas: 0,
    achatsPas: {},
    venteMoyenne: def.demandeJour / regles.pasParJour,
    productionPas: 0,
    coutUnitaire: 0,
  };
  for (const [e] of Object.entries(rec.entrees)) {
    agent.stocks[def.ville][e] = def.ciblesIntrants[e];
    agent.prixAchat[e] = prix[e];
    agent.prixMoyenAchat[e] = prix[e];
  }
  agent.coutUnitaire = coutUnitaire(regles, agent, def).total;
  return agent;
}

/*
 * Coût de revient d'une unité, avec sa décomposition (pour l'infobulle).
 * Montants en centimes (non arrondis).
 */
// Coût externe (achat hors simulation + transport) d'une unité, avec le cours mondial du moment.
// ef : facteurs du monde vivant (saisons, événements : voir effets.js), facultatif.
function coutExterneUnitaire(rec, def, etat, ef = null) {
  const indice = rec.indiceCours && etat && etat.cours ? etat.cours[rec.indiceCours] || 1 : 1;
  const fc = ef ? ef.cout(def.ville, rec.id) : 1;
  const fCours = ef && rec.indiceCours ? ef.cours(rec.indiceCours) : 1;
  const fTransport = ef ? ef.transport(def.ville) : 1;
  return rec.coutExterne * indice * fCours * fc + (def.transport ? def.transport.coutUnitaire * fTransport : 0);
}

// Salaire par unité produite, avec le facteur de coût (saison, événement).
function salaireUnitaire(rec, def, ef = null) {
  return rec.salaireParUnite * (ef ? ef.cout(def.ville, rec.id) : 1);
}

function coutUnitaire(regles, agent, def, etat = null, ef = null) {
  const rec = regles.recetteParId[agent.recette];
  const postes = [];
  const fc = ef ? ef.cout(def.ville, rec.id) : 1;
  if (rec.salaireParUnite) postes.push({ nom: fc !== 1 ? `Salaires (× ${fc.toFixed(2)} : saison ou événement)` : 'Salaires', montant: rec.salaireParUnite * fc });
  for (const [e, q] of Object.entries(rec.entrees)) {
    postes.push({ nom: `${regles.ressourceParId[e].nom}`, montant: q * (agent.prixMoyenAchat[e] || 0), intrant: e, quantite: q, prixUnitaire: agent.prixMoyenAchat[e] || 0 });
  }
  if (rec.coutExterne) {
    const indice = (rec.indiceCours && etat && etat.cours ? etat.cours[rec.indiceCours] || 1 : 1) * (ef && rec.indiceCours ? ef.cours(rec.indiceCours) : 1);
    postes.push({ nom: `${rec.indiceCours ? `Achat hors simulation (cours mondial × ${indice.toFixed(2)})` : 'Achat hors simulation'}${fc !== 1 ? ` × ${fc.toFixed(2)} (saison ou événement)` : ''}`, montant: rec.coutExterne * indice * fc, externe: true });
  }
  if (def.transport && def.transport.coutUnitaire) {
    const ft = ef ? ef.transport(def.ville) : 1;
    postes.push({ nom: `Transport (${def.transport.mode}, ${def.transport.km} km)${ft !== 1 ? ` × ${ft.toFixed(2)} (grève)` : ''}`, montant: def.transport.coutUnitaire * ft, externe: true });
  }
  if (rec.taxeParUnite) postes.push({ nom: rec.nomTaxe || 'Taxe', montant: rec.taxeParUnite, taxe: true });
  const total = postes.reduce((s, p) => s + p.montant, 0);
  return { postes, total };
}

/*
 * Un pas de simulation pour un producteur.
 * ctx = { etat, regles, t, surEchange, bougiesFermees, dtH }
 */
function agirProducteur(ctx, agent, def) {
  const { etat, regles, dtH } = ctx;
  const P = regles.parametres.producteurs;
  const rec = regles.recetteParId[agent.recette];
  const ville = agent.ville;
  const population = etat.agents[`pop:${ville}`];
  const taux = regles.parametres.argent.taxeTransaction;

  // --- 1. Bilan du pas précédent -------------------------------------------
  // Moyenne glissante des ventes sur environ 24 heures (lisse le cycle jour/nuit).
  const alpha = 1 - Math.exp(-dtH / 24);
  agent.venteMoyenne += alpha * (agent.ventesPas - agent.venteMoyenne);
  agent.ventesPasPrecedent = agent.ventesPas;
  agent.ventesPas = 0;
  agent.achatsPas = {};

  // --- 2. Coût de revient ----------------------------------------------------
  const ef = ctx.effets || null;
  const cout = coutUnitaire(regles, agent, def, etat, ef);
  agent.coutUnitaire = cout.total;
  // Capacité du moment : un événement (mauvaise récolte, grève...) peut la réduire.
  const capaciteParPas = def.capaciteParPas * (ef ? ef.production(ville, agent.produit) : 1);
  const coutDirect = cout.postes.filter((p) => !p.intrant).reduce((s, p) => s + p.montant, 0);

  // --- 3. Prix demandé ---------------------------------------------------------
  // coût + marge, corrigé selon le stock : stock vide → +sensibilité, stock double de la cible → −sensibilité.
  const stockSortie = ordres.stock(agent, ville, agent.produit);
  // Le prix suit le stock LISSÉ sur quelques dizaines d'heures (paramètre lissagePrixHeures) :
  // un commerçant ne change pas ses étiquettes toutes les cinq minutes, et un stock qui gonfle en
  // semaine avant l'affluence du week-end ne justifie pas des soldes.
  const ratioInstant = borner(stockSortie / Math.max(def.cibleStock, 1e-9), 0, 2);
  const lissage = P.lissagePrixHeures ? 1 - Math.exp(-dtH / P.lissagePrixHeures) : 1;
  const ratio = agent.ratioStock === undefined ? ratioInstant : agent.ratioStock + lissage * (ratioInstant - agent.ratioStock);
  agent.ratioStock = ratio;
  agent.facteurStock = 1 + P.sensibilitePrixStock * (1 - ratio);
  const prix = borner(cout.total * (1 + P.margeCible) * agent.facteurStock, cout.total * P.plancherPrix, cout.total * P.plafondPrix);
  agent.prixVente = Math.max(1, Math.round(prix));

  // --- 4. Plan de production ---------------------------------------------------
  // On produit ce qu'on vend en moyenne, plus (ou moins) de quoi ramener le stock à sa cible
  // en `correctionStockHeures` heures. Jamais plus que la capacité.
  const correction = (def.cibleStock - stockSortie) / (P.correctionStockHeures * regles.pasParHeure);
  let plan = borner(agent.venteMoyenne + correction, 0, capaciteParPas);
  if (agent.prixVente < cout.total) plan *= 0.5; // vendre à perte : on ralentit
  agent.utilisation = plan / def.capaciteParPas;

  // --- 5. Achat des intrants ----------------------------------------------------
  for (const [e, q] of Object.entries(rec.entrees)) {
    const marcheE = etat.marches[ordres.cleMarche(ville, e)];
    const stockE = Math.max(0, ordres.stock(agent, ville, e));
    const cible = def.ciblesIntrants[e];
    // Ce que la vente du produit fini permet de payer pour cet intrant.
    const autres = cout.postes.filter((p) => p.intrant && p.intrant !== e).reduce((s, p) => s + p.montant, 0);
    const maxPayable = Math.max(1, ((agent.prixVente - coutDirect - autres) / q) * 0.98);
    // Référence : la meilleure offre de vente du moment, sinon le dernier cours.
    const meilleure = marcheE.ventes[0];
    const reference = meilleure ? meilleure.prix : marcheE.dernierPrix || agent.prixAchat[e];
    const urgence = borner(1 - stockE / Math.max(cible, 1e-9), 0, 1);
    const offre = borner(reference * (1 + P.sensibiliteAchat * urgence), 1, maxPayable);
    agent.prixAchat[e] = offre;
    agent.maxPayable = agent.maxPayable || {};
    agent.maxPayable[e] = maxPayable;

    const prixOrdre = Math.max(1, Math.floor(offre));
    let quantite = Math.ceil(cible + plan * q - stockE);
    quantite = Math.min(quantite, Math.floor(ordres.argentDisponible(agent) / (prixOrdre * (1 + taux) + 1)));
    if (quantite > 0) {
      ordres.placerOrdre(ctx, agent, { ville, produit: e, sens: 'achat', prix: prixOrdre, qte: quantite });
    }
  }

  // --- 5 bis. Production ---------------------------------------------------------
  let quantite = plan;
  for (const [e, q] of Object.entries(rec.entrees)) {
    quantite = Math.min(quantite, Math.max(0, ordres.stock(agent, ville, e)) / q);
  }
  // Coûts payés en argent à chaque unité produite (hors intrants déjà achetés).
  const salaire = salaireUnitaire(rec, def, ef);
  const externe = coutExterneUnitaire(rec, def, etat, ef);
  const taxeU = rec.taxeParUnite;
  const parUnite = salaire + externe + taxeU;
  if (parUnite > 0) quantite = Math.min(quantite, ordres.argentDisponible(agent) / parUnite);
  quantite = Math.max(0, quantite);
  if (quantite > 0) {
    for (const [e, q] of Object.entries(rec.entrees)) ordres.ajouterStock(agent, ville, e, -q * quantite);
    // Paiements arrondis au centime (vers le bas : jamais plus que la caisse).
    const montantSalaires = Math.floor(salaire * quantite);
    const montantExterne = Math.floor(externe * quantite);
    const montantTaxe = Math.floor(taxeU * quantite);
    if (montantSalaires > 0) argent.transferer(etat, agent, population, montantSalaires, 'salaires');
    if (montantExterne > 0) argent.detruire(etat, 'importations', agent, montantExterne);
    if (montantTaxe > 0) argent.detruire(etat, 'accise', agent, montantTaxe);
    ordres.ajouterStock(agent, ville, agent.produit, quantite);
  }
  agent.productionPas = quantite;

  // --- 6. Mise en vente -----------------------------------------------------
  const aVendre = Math.floor(ordres.stockDisponible(agent, ville, agent.produit));
  if (aVendre > 0) {
    const deuxieme = Math.floor(aVendre * P.partDeuxiemeTranche);
    const premiere = aVendre - deuxieme;
    ordres.placerOrdre(ctx, agent, { ville, produit: agent.produit, sens: 'vente', prix: agent.prixVente, qte: premiere });
    if (deuxieme > 0) {
      const prix2 = Math.max(agent.prixVente + 1, Math.round(agent.prixVente * (1 + P.ecartDeuxiemeTranche)));
      ordres.placerOrdre(ctx, agent, { ville, produit: agent.produit, sens: 'vente', prix: prix2, qte: deuxieme });
    }
  }

  // --- 7. Trésorerie ----------------------------------------------------------
  const dtJ = dtH / 24;
  const libre = ordres.argentDisponible(agent);
  if (libre > def.tresorerieCible) {
    const dividende = Math.floor((libre - def.tresorerieCible) * (1 - Math.exp(-P.partDividendeParJour * dtJ)));
    if (dividende > 0) argent.transferer(etat, agent, population, dividende, 'dividendes');
  } else if (agent.argent < def.tresorerieCible * P.seuilRecapitalisation) {
    const besoin = Math.floor(def.tresorerieCible * 0.5 - agent.argent);
    const apport = Math.min(besoin, Math.floor(ordres.argentDisponible(population) * 0.05));
    if (apport > 0) argent.transferer(etat, population, agent, apport, 'recapitalisations');
  }
}

module.exports = { creerProducteur, agirProducteur, coutUnitaire, coutExterneUnitaire, salaireUnitaire };
