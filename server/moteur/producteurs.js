'use strict';
/*
 * Établissements PNJ (personnages non-joueurs) : fermes, moulins, boulangeries, usines, centrales...
 *
 * Depuis P4, ce sont de vrais établissements, avec les mêmes contraintes physiques que les sites
 * des joueurs : un stock réel dans leur ville (intrants et produit), des intrants achetés sur le
 * marché de LEUR ville (s'ils n'y sont pas produits, un négociant PNJ les y apporte), de
 * l'électricité tirée du réseau, des salariés payés aux habitants, des denrées qui se périment.
 * Ils sont dans des zones industrielles propres au monde : ils n'occupent aucun emplacement des
 * joueurs. Leur comportement reste simple et entièrement explicable :
 *
 *  1. Coût de revient = salaires + intrants (au coût moyen d'achat) + électricité + taxe + entretien et
 *     frais fixes + loyer des emplacements + amortissement du site (tour d'équilibrage n° 3 : les mêmes
 *     charges qu'un joueur pour le même site à la même échelle).
 *  2. Prix demandé = coût de revient + marge, corrigé selon le stock :
 *       stock sous la cible  → ça part vite → le prix monte (jusqu'à +sensibilité) ;
 *       stock au-dessus      → ça ne part pas → le prix baisse.
 *     Il reste entre « plancher × coût » et « plafond × coût ».
 *  3. Production = ventes moyennes des dernières 24 h + rattrapage de l'écart de stock,
 *     sans dépasser la capacité, ni les intrants présents, ni l'électricité livrée.
 *  4. Achats d'intrants : on vise un stock d'intrants de quelques heures. On accepte la
 *     meilleure offre de vente du marché (un peu plus si on est à court), sans jamais dépasser
 *     ce que la vente du produit fini permet de payer.
 *  5. Trésorerie : l'argent en trop est reversé aux habitants (dividendes) ; si la caisse est
 *     presque vide, les habitants remettent de l'argent (recapitalisation).
 *
 * Les centrales électriques (genre « centrale ») n'ont pas de stock de produit : c'est le réseau
 * (reseau.js) qui les appelle quand on tire du courant. Ici, elles achètent seulement leur
 * combustible et gèrent leur trésorerie.
 *
 * Les durées sont exprimées en heures : le comportement ne dépend pas du pas de simulation.
 */
const argent = require('./argent');
const ordres = require('./ordres');
const matiere = require('./matiere');
const reseau = require('./reseau');
const sites = require('./pnj-sites');
const { borner } = require('../utilitaires');
const { EPS, EPS_FIN } = require('../constantes');


// Tempérament « neutre » (établissements sans société : monde migré, tests).
const TEMPERAMENT_NEUTRE = { marge: 1, stock: 1, rumeur: 'rien', rumeurPrix: 0 };

// Petite comptabilité des PNJ : montants du jour (et de la veille), pour les infobulles.
function compter(agent, poste, montant) {
  if (!agent.compte) agent.compte = { jour: {}, hier: {} };
  agent.compte.jour[poste] = (agent.compte.jour[poste] || 0) + montant;
}

function nouveauJourPnj(agent) {
  if (!agent.compte) agent.compte = { jour: {}, hier: {} };
  agent.compte.hier = agent.compte.jour;
  agent.compte.jour = {};
}

function agentPnjVide(def) {
  return {
    id: def.id, type: 'pnj', genre: def.genre, ville: def.ville, nom: def.nom,
    argent: 0, argentEngage: 0, stocks: { [def.ville]: {} }, engages: {}, ordres: {},
    prixAchat: {}, prixMoyenAchat: {}, ventesPas: 0, achatsPas: {}, restes: {}, compte: { jour: {}, hier: {} },
  };
}

function creerProducteur(regles, def) {
  const rec = regles.recetteParId[def.recette];
  const prix = regles.prixDepart[def.ville];
  const agent = {
    ...agentPnjVide(def),
    recette: def.recette,
    produit: def.produit,
    utilisation: 1 / (rec.facteurCapacite || regles.parametres.producteurs.facteurCapacite),
    prixVente: prix[def.produit],
    venteMoyenne: def.demandeJour / regles.pasParJour,
    productionPas: 0,
    coutUnitaire: 0,
    // P5 : vie d'un vrai site (usure, agrandissements, société propriétaire, tempérament).
    statut: 'actif', usure: 0, echelle: 1, societe: null, temp: null,
  };
  if (!rec.centrale) agent.stocks[def.ville][def.produit] = def.cibleStock;
  for (const [e] of Object.entries(rec.entrees)) {
    agent.stocks[def.ville][e] = def.ciblesIntrants[e];
    agent.prixAchat[e] = prix[e];
    agent.prixMoyenAchat[e] = prix[e];
  }
  agent.coutUnitaire = coutUnitaire(regles, agent, def).total;
  return agent;
}

// Salaire par unité produite, avec le facteur de coût (saison, événement).
function salaireUnitaire(rec, def, ef = null) {
  return rec.salaireParUnite * (ef ? ef.cout(def.ville, rec.id) : 1);
}

// Prix de l'électricité rendue (centimes par MWh) : celui du réseau, ou celui du départ.
function prixElectricite(regles, etat, ville = null) {
  if (etat && etat.reseau) return ville ? reseau.prixDetailVille(regles, etat, ville) : etat.reseau.prixDetail;
  return regles.reseauDepart ? regles.reseauDepart.prixDetail : 0;
}

/*
 * Coût de revient d'une unité, avec sa décomposition (pour l'infobulle).
 * Montants en centimes (non arrondis).
 */
function coutUnitaire(regles, agent, def, etat = null, ef = null) {
  const rec = regles.recetteParId[agent.recette];
  const postes = [];
  const fc = ef ? ef.cout(def.ville, rec.id) : 1;
  if (rec.salaireParUnite) postes.push({ nom: fc !== 1 ? `Salaires (× ${fc.toFixed(2)} : saison ou événement)` : 'Salaires', montant: rec.salaireParUnite * fc });
  for (const [e, q] of Object.entries(rec.entrees)) {
    postes.push({ nom: `${regles.ressourceParId[e].nom}`, montant: q * (agent.prixMoyenAchat[e] || 0), intrant: e, quantite: q, prixUnitaire: agent.prixMoyenAchat[e] || 0 });
  }
  if (rec.electriciteKWh) {
    const pe = prixElectricite(regles, etat, def.ville);
    postes.push({ nom: `Électricité (${rec.electriciteKWh} kWh × ${(pe / 100000).toFixed(3)} €/kWh, réseau)`, montant: rec.electriciteKWh / 1000 * pe, electricite: true });
  }
  if (rec.taxeParUnite) postes.push({ nom: rec.nomTaxe || 'Taxe', montant: rec.taxeParUnite, taxe: true });
  // P5 : entretien du site (béton, acier, planches, main-d'œuvre) et frais fixes, en moyenne par unité.
  if (def.provisionParUnite > 0) postes.push({ nom: "Entretien du site et frais fixes (provision)", montant: def.provisionParUnite, provision: true });
  // Tour 3 : comme un joueur, l'établissement paie ses emplacements et reconstitue le capital de son site.
  if (def.loyerParUnite > 0) postes.push({ nom: `Loyer de ${sites.nombreEmplacements(def)} emplacement(s) (${(def.loyerJour / 100).toFixed(0)} €/jour, versé aux habitants)`, montant: def.loyerParUnite, loyer: true });
  if (def.amortissementParUnite > 0) postes.push({ nom: `Amortissement du site (${(def.amortissementJour / 100).toFixed(0)} €/jour : valeur de construction sur sa durée de vie)`, montant: def.amortissementParUnite, amortissement: true });
  const total = postes.reduce((s, p) => s + p.montant, 0);
  return { postes, total };
}

// Péremption des stocks d'un PNJ dans une ville (pain, lait, raisin...). Seule la partie non engagée se perd.
function appliquerPertesPnj(etat, regles, agent, ville, dtJ) {
  const stocks = agent.stocks[ville];
  if (!stocks) return;
  for (const p of Object.keys(stocks)) {
    const taux = regles.ressourceParId[p].pertesParJour;
    if (!taux) continue;
    const libre = Math.max(0, stocks[p] - ordres.engage(agent, ville, p));
    const q = libre * (1 - (1 - taux) ** dtJ);
    if (q > EPS) {
      stocks[p] -= q;
      matiere.perdre(etat, p, q);
    }
  }
}

// Trésorerie : dividendes aux habitants quand la caisse déborde, recapitalisation quand elle est presque vide.
/*
 * Les propriétaires d'un PNJ : les habitants de sa ville. Mais un très gros établissement (une
 * raffinerie, une aciérie, un port...) dont la trésorerie pèse plus de
 * producteurs.partEpargneLocaleMax de l'épargne de sa ville appartient à des actionnaires de
 * toute la France : ses dividendes et ses recapitalisations sont partagés entre les habitants de
 * toutes les villes, au prorata de leur richesse (population × revenu). Sans cela, ses besoins
 * d'argent ruineraient périodiquement les habitants d'une ville moyenne (Nantes et sa raffinerie).
 */
function actionnaires(ctx, agent, tresorerieCible) {
  const { etat, regles } = ctx;
  const P = regles.parametres.producteurs;
  const ville = regles.villeParId[agent.ville];
  const poids = (v) => v.population * v.revenuRelatif;
  const epargneLocale = poids(ville) * regles.parametres.argent.epargneReferenceParHabitant;
  if (!ville || tresorerieCible <= (P.partEpargneLocaleMax || Infinity) * epargneLocale) return [[etat.agents[`pop:${agent.ville}`], 1]];
  const total = regles.villes.reduce((s, v) => s + poids(v), 0);
  return regles.villes.map((v) => [etat.agents[`pop:${v.id}`], poids(v) / total]);
}

function gererTresorerie(ctx, agent, tresorerieCible, dtH) {
  const { etat, regles } = ctx;
  const P = regles.parametres.producteurs;
  const proprietaires = actionnaires(ctx, agent, tresorerieCible);
  const libre = ordres.argentDisponible(agent);
  if (libre > tresorerieCible) {
    const dividende = Math.floor((libre - tresorerieCible) * (1 - Math.exp(-P.partDividendeParJour * dtH / 24)));
    if (dividende > 0) {
      // Partage au prorata ; les centimes d'arrondi vont aux habitants de la ville de l'établissement.
      let reste = dividende;
      for (const [pop, part] of proprietaires) {
        const m = Math.floor(dividende * part);
        if (m > 0 && pop.id !== `pop:${agent.ville}`) { argent.transferer(etat, agent, pop, m, 'dividendes'); reste -= m; }
      }
      if (reste > 0) argent.transferer(etat, agent, etat.agents[`pop:${agent.ville}`], reste, 'dividendes');
      compter(agent, 'dividendes', dividende);
    }
  } else if (agent.argent < tresorerieCible * P.seuilRecapitalisation) {
    const besoin = Math.floor(tresorerieCible * 0.5 - agent.argent);
    let apportTotal = 0;
    for (const [pop, part] of proprietaires) {
      const apport = Math.min(Math.floor(besoin * part), Math.floor(ordres.argentDisponible(pop) * regles.parametres.producteurs.apportPartEpargneDisponible));
      if (apport > 0) {
        argent.transferer(etat, pop, agent, apport, 'recapitalisations');
        apportTotal += apport;
      }
    }
    if (apportTotal > 0) {
      compter(agent, 'recapitalisations', apportTotal);
      agent.recapCumul = (agent.recapCumul || 0) + apportTotal;
    }
  }
}

// Achat des intrants : on vise un stock de quelques heures, sans payer plus que ce que la vente permet.
function acheterIntrants(ctx, agent, def, rec, plan, cout, prixReference) {
  const { etat, regles } = ctx;
  const P = regles.parametres.producteurs;
  const taux = regles.parametres.argent.taxeTransaction;
  const ville = agent.ville;
  const coutDirect = cout.postes.filter((p) => !p.intrant).reduce((s, p) => s + p.montant, 0);
  for (const [e, q] of Object.entries(rec.entrees)) {
    const marcheE = etat.marches[ordres.cleMarche(ville, e)];
    const stockE = Math.max(0, ordres.stock(agent, ville, e));
    const cible = def.ciblesIntrants[e] * sites.echelle(agent);
    const autres = cout.postes.filter((p) => p.intrant && p.intrant !== e).reduce((s, p) => s + p.montant, 0);
    const maxPayable = Math.max(1, ((prixReference - coutDirect - autres) / q) * P.partMargeAchatIntrants);
    const meilleure = marcheE.ventes[0];
    const reference = meilleure ? meilleure.prix : marcheE.dernierPrix || agent.prixAchat[e];
    const urgence = borner(1 - stockE / Math.max(cible, EPS), 0, 1);
    const offre = borner(reference * (1 + P.sensibiliteAchat * urgence), 1, maxPayable);
    agent.prixAchat[e] = offre;
    agent.maxPayable = agent.maxPayable || {};
    agent.maxPayable[e] = maxPayable;
    const prixOrdre = Math.max(1, Math.floor(offre));
    let quantite = Math.ceil(cible + plan * q - stockE);
    quantite = Math.min(quantite, Math.floor(ordres.argentDisponible(agent) / (prixOrdre * (1 + taux) + 1)));
    if (quantite > 0) ordres.placerOrdre(ctx, agent, { ville, produit: e, sens: 'achat', prix: prixOrdre, qte: quantite });
  }
}

/*
 * Un pas de simulation pour un établissement (hors centrale).
 * ctx = { etat, regles, t, surEchange, bougiesFermees, dtH, effets }
 */
function agirProducteur(ctx, agent, def) {
  const { etat, regles, dtH } = ctx;
  const P = regles.parametres.producteurs;
  const rec = regles.recetteParId[agent.recette];
  const ville = agent.ville;
  const population = etat.agents[`pop:${ville}`];

  // --- 1. Bilan du pas précédent, péremption -----------------------------------
  // Moyenne glissante des ventes sur environ 24 heures (lisse le cycle jour/nuit).
  const alpha = 1 - Math.exp(-dtH / regles.parametres.producteurs.lissageVentesHeures);
  agent.venteMoyenne += alpha * (agent.ventesPas - agent.venteMoyenne);
  // Moyenne plus lente (~3 jours) pour le stock visé : elle ignore le rythme de la semaine.
  if (agent.venteLente === undefined) agent.venteLente = agent.venteMoyenne;
  agent.venteLente += (1 - Math.exp(-dtH / P.lissageVentesLentesHeures)) * (agent.ventesPas - agent.venteLente);
  agent.ventesPasPrecedent = agent.ventesPas;
  agent.ventesPas = 0;
  agent.achatsPas = {};
  appliquerPertesPnj(etat, regles, agent, ville, dtH / 24);

  // --- 1 bis. P5 : chantier, liquidation, abandon, agrandissement -----------------------------
  const statut = agent.statut || 'actif';
  const ech = sites.echelle(agent);
  if (statut === 'chantier') { agent.productionPas = 0; agent.utilisation = 0; sites.pasChantier(ctx, agent, def); return; }
  if (statut === 'abandonne') { agent.productionPas = 0; agent.utilisation = 0; return; }
  if (statut === 'liquidation') { agent.productionPas = 0; agent.utilisation = 0; sites.pasLiquidation(ctx, agent, def); sites.fraisFixes(ctx, agent, def); sites.payerLoyer(ctx, agent, def); return; }
  if (agent.projet) sites.pasChantier(ctx, agent, def);
  const tp = regles.temperamentParId && regles.temperamentParId[agent.temp] ? regles.temperamentParId[agent.temp] : TEMPERAMENT_NEUTRE;

  // --- 2. Coût de revient ----------------------------------------------------
  const ef = ctx.effets || null;
  const cout = coutUnitaire(regles, agent, def, etat, ef);
  agent.coutUnitaire = cout.total;
  // Capacité du moment : un événement (mauvaise récolte, grève...) peut la réduire ; l'usure aussi (P5).
  agent.rendement = sites.rendement(regles, agent);
  const capaciteParPas = def.capaciteParPas * ech * agent.rendement * (ef ? ef.production(ville, agent.produit) : 1);

  // --- 3. Prix demandé ---------------------------------------------------------
  // coût + marge, corrigé selon le stock LISSÉ sur quelques dizaines d'heures : un commerçant ne
  // change pas ses étiquettes toutes les cinq minutes.
  const stockSortie = ordres.stock(agent, ville, agent.produit);
  // Stock visé : stockCibleHeures de ventes, d'après les ventes RÉELLES (moyenne glissante), au
  // moins la moitié de la cible de départ. Les négociants achètent par gros lots : il faut de la réserve.
  const rumeur = rumeurEnCours(etat, ville);
  agent.facteurRumeur = rumeur && tp.rumeur === 'stock' ? P.facteurStockRumeur : 1;
  const heuresStock = (regles.ressourceParId[agent.produit].pertesParJour > P.seuilPerissableParJour ? P.stockCibleHeuresPerissables : P.stockCibleHeures) * tp.stock * agent.facteurRumeur * (agent.stockJusquaT > ctx.t ? regles.parametres.pnj.reactionStockFacteur : 1);
  const cibleStock = Math.max(def.cibleStock * ech * 0.5, agent.venteLente * regles.pasParHeure * heuresStock);
  agent.cibleStock = cibleStock;
  const ratioInstant = borner(stockSortie / Math.max(cibleStock, EPS), 0, 2);
  const lissage = P.lissagePrixHeures ? 1 - Math.exp(-dtH / P.lissagePrixHeures) : 1;
  const ratio = agent.ratioStock === undefined ? ratioInstant : agent.ratioStock + lissage * (ratioInstant - agent.ratioStock);
  agent.ratioStock = ratio;
  agent.facteurStock = 1 + P.sensibilitePrixStock * (1 - ratio);
  // P5 : le tempérament module la marge visée, une baisse ciblée (réaction à un voisin) et la rumeur.
  let facteurTemperament = 1;
  agent.baisseEnCours = 0;
  // Tour 3 : la baisse ciblée est suspendue tant que le stock (lissé) est sous sa cible. On ne casse pas ses prix
  // pour garder des clients qu'on ne peut pas servir : avant, le chai de Montpellier, en baisse contre un voisin,
  // vidait son stock au pic de la semaine (rupture, prix ×2,5 une heure).
  const baisseActive = agent.baisse && agent.baisse.jusquaT > ctx.t && ratio >= 1;
  if (agent.baisse && agent.baisse.jusquaT <= ctx.t) agent.baisse = null;
  if (baisseActive) { facteurTemperament *= 1 - agent.baisse.taux; agent.baisseEnCours = agent.baisse.taux; }
  if (rumeur && tp.rumeur === 'prix') facteurTemperament *= 1 + (tp.rumeurPrix || 0);
  if (agent.prixAmi) facteurTemperament *= agent.prixAmi;
  agent.facteurTemperament = facteurTemperament;
  const brut = cout.total * (1 + P.margeCible * tp.marge) * agent.facteurStock * facteurTemperament;
  const plancher = cout.total * (baisseActive ? Math.min(P.plancherPrix, agent.baisse.plancher || P.plancherPrix) : P.plancherPrix);
  // P5 : sur un produit ESSENTIEL (pain, carburant...), la marge est plafonnée (producteurs.margeMaxEssentiels) : au-delà, les
  // habitants se rationnent plus vite qu'ils ne paient (la demande est très sensible au prix autour du prix de départ).
  const essentiel = regles.ressourceParId[agent.produit].consommation && regles.ressourceParId[agent.produit].consommation.groupe === 'essentiel';
  const plafondMarge = essentiel ? Math.min(P.plafondPrix, 1 + P.margeMaxEssentiels) : P.plafondPrix;
  const prix = borner(brut, Math.min(plancher, cout.total * plafondMarge), cout.total * plafondMarge);
  agent.prixVente = Math.max(1, Math.round(prix));

  // --- 4. Plan de production ---------------------------------------------------
  const correction = (cibleStock - stockSortie) / (P.correctionStockHeures * regles.pasParHeure);
  // Production au rythme des ventes des derniers jours (le stock absorbe les creux du week-end).
  let plan = borner(agent.venteLente + correction, 0, capaciteParPas);
  if (agent.prixVente < cout.total) plan *= 0.5; // vendre à perte : on ralentit
  agent.utilisation = plan / (def.capaciteParPas * ech);

  // --- 5. Achat des intrants ----------------------------------------------------
  acheterIntrants(ctx, agent, def, rec, plan, cout, agent.prixVente);

  // --- 5 bis. Production ---------------------------------------------------------
  let quantite = plan;
  agent.limite = null;
  for (const [e, q] of Object.entries(rec.entrees)) {
    const possible = Math.max(0, ordres.stock(agent, ville, e)) / q;
    if (possible < quantite) { quantite = possible; agent.limite = e; }
  }
  // Coûts payés en argent à chaque unité produite (hors intrants déjà achetés).
  const salaire = salaireUnitaire(rec, def, ef);
  const taxeU = rec.taxeParUnite;
  const elecU = rec.electriciteKWh / 1000 * prixElectricite(regles, etat, def.ville);
  const parUnite = salaire + taxeU + elecU;
  if (parUnite > 0) {
    const possible = Math.max(0, ordres.argentDisponible(agent)) / parUnite;
    if (possible < quantite) { quantite = possible; agent.limite = 'tresorerie'; }
  }
  quantite = Math.max(0, quantite);
  // Électricité : le réseau peut délester (livrer moins que demandé).
  if (quantite > 0 && rec.electriciteKWh) {
    const voulu = quantite * rec.electriciteKWh / 1000;
    const livre = reseau.fournir(ctx, ville, voulu);
    if (livre < voulu - EPS_FIN) { quantite *= livre / voulu; agent.limite = 'electricite'; }
    const paye = reseau.payerPnj(ctx, agent, ville, livre);
    compter(agent, 'electricite', paye);
    // (arrondis du paiement de l'électricité : on revérifie la caisse pour les salaires et taxes)
    if (salaire + taxeU > 0) quantite = Math.min(quantite, Math.max(0, ordres.argentDisponible(agent)) / (salaire + taxeU));
  }
  if (quantite > EPS_FIN) {
    for (const [e, q] of Object.entries(rec.entrees)) {
      ordres.ajouterStock(agent, ville, e, -q * quantite);
      matiere.consommer(etat, e, q * quantite);
    }
    // Paiements arrondis au centime (vers le bas : jamais plus que la caisse).
    const montantSalaires = Math.floor(salaire * quantite);
    const montantTaxe = Math.floor(taxeU * quantite);
    if (montantSalaires > 0) argent.transferer(etat, agent, population, montantSalaires, 'salaires');
    if (montantTaxe > 0) argent.detruire(etat, 'accise', agent, montantTaxe);
    ordres.ajouterStock(agent, ville, agent.produit, quantite);
    matiere.produire(etat, agent.produit, quantite);
    compter(agent, 'salaires', montantSalaires);
    compter(agent, 'taxes', montantTaxe);
    compter(agent, 'production', quantite);
  } else {
    quantite = 0;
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

  // --- 6 bis. P5 : usure, entretien, frais fixes ---------------------------------------------
  sites.vieillir(ctx, agent, def);
  sites.entretenir(ctx, agent, def);
  sites.fraisFixes(ctx, agent, def);
  sites.payerLoyer(ctx, agent, def);

  // --- 7. Trésorerie ----------------------------------------------------------
  gererTresorerie(ctx, agent, cibleTresorerie(agent, def), dtH);
}

// Trésorerie visée : celle du site (× son échelle) + ce que coûte le projet en cours (chantier, agrandissement).
function cibleTresorerie(agent, def) {
  return Math.round(def.tresorerieCible * sites.echelle(agent)) + (agent.projet ? agent.projet.budget || 0 : 0);
}

// Une rumeur d'événement (pas encore démentie ni confirmée) vise-t-elle cette ville ?
function rumeurEnCours(etat, ville) {
  const liste = etat.evenements ? etat.evenements.liste : [];
  for (const e of liste) if (e.statut === 'rumeur' && (!e.villes.length || e.villes.includes(ville))) return true;
  return false;
}

/*
 * Un pas pour une centrale PNJ : achat du combustible (uranium, charbon), trésorerie.
 * La production elle-même est décidée par le réseau (appel des centrales par ordre de coût).
 */
function agirCentrale(ctx, agent, def) {
  const { etat, regles, dtH } = ctx;
  const rec = regles.recetteParId[agent.recette];
  const alpha = 1 - Math.exp(-dtH / regles.parametres.producteurs.lissageVentesHeures);
  agent.venteMoyenne += alpha * (agent.ventesPas - agent.venteMoyenne);
  agent.ventesPas = 0;
  agent.achatsPas = {};
  const statut = agent.statut || 'actif';
  if (statut === 'chantier') { agent.productionPas = 0; sites.pasChantier(ctx, agent, def); return; }
  if (statut === 'abandonne' || statut === 'liquidation') { agent.productionPas = 0; agent.utilisation = 0; return; }
  if (agent.projet) sites.pasChantier(ctx, agent, def);
  agent.rendement = sites.rendement(regles, agent);
  const ef = ctx.effets || null;
  const cout = coutUnitaire(regles, agent, def, etat, ef);
  agent.coutUnitaire = cout.total;
  agent.prixVente = etat.reseau.prixGros;
  agent.utilisation = agent.venteMoyenne / Math.max(def.capaciteParPas, EPS);
  if (Object.keys(rec.entrees).length) {
    // Le combustible se paie avec le prix de gros du moment (au moins le coût de revient + marge).
    const reference = Math.max(etat.reseau.prixGros, cout.total * (1 + regles.parametres.producteurs.margeCible));
    acheterIntrants(ctx, agent, def, rec, agent.venteMoyenne, cout, reference);
  }
  sites.vieillir(ctx, agent, def);
  sites.entretenir(ctx, agent, def);
  sites.fraisFixes(ctx, agent, def);
  sites.payerLoyer(ctx, agent, def);
  gererTresorerie(ctx, agent, cibleTresorerie(agent, def), dtH);
}

module.exports = { creerProducteur, agirProducteur, agirCentrale, coutUnitaire, agentPnjVide, appliquerPertesPnj, gererTresorerie, compter, nouveauJourPnj, TEMPERAMENT_NEUTRE };
