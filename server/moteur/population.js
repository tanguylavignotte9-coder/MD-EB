'use strict';
/*
 * Les habitants d'une ville (un seul agent collectif par ville).
 *
 * À chaque pas :
 *  1. ils consomment ce qu'ils ont acheté depuis le pas précédent ;
 *  2. ils reçoivent leurs revenus extérieurs (secteurs non simulés)  → SOURCE d'argent ;
 *  3. ils dépensent hors filières l'épargne qui dépasse leur épargne de référence → PUITS ;
 *  4. ils calculent leur pouvoir d'achat (épargne réelle / épargne de référence) ;
 *  5. pour chaque produit consommé, ils estiment leur besoin du moment
 *     (population × besoin journalier × profil de l'heure × profil du jour × durée du pas)
 *     et le placent en ordres d'achat, par tranches :
 *       une part essentielle qu'ils paieront cher, une part normale, une part « si c'est bon marché ».
 *     Le prix maximum de chaque tranche = valeur perçue × pouvoir d'achat × coefficient de la tranche.
 *
 * Les ordres non servis sont annulés au pas suivant : un besoin non satisfait est perdu
 * (on ne mange pas deux fois plus le lendemain). C'est le « taux de satisfaction ».
 */
const argent = require('./argent');
const ordres = require('./ordres');
const aleatoire = require('../aleatoire');
const reseau = require('./reseau');
const matiere = require('./matiere');
const { borner } = require('../utilitaires');


function epargneReference(regles, ville) {
  return Math.round(ville.population * ville.revenuRelatif * regles.parametres.argent.epargneReferenceParHabitant);
}

function creerPopulation(regles, ville) {
  const p = {
    id: `pop:${ville.id}`,
    type: 'population',
    ville: ville.id,
    argent: 0,
    argentEngage: 0,
    stocks: { [ville.id]: {} },
    engages: {},
    ordres: {},
    pouvoirAchat: 1,
    resteBesoin: {},
    besoinPas: {},
    satisfaction: {},
    consoJour: {},
    besoinJour: {},
    consoHier: {},
    besoinHier: {},
  };
  for (const id of regles.produitsConsommes) {
    p.resteBesoin[id] = 0;
    p.besoinPas[id] = 0;
    p.satisfaction[id] = 1;
    p.consoJour[id] = 0;
    p.besoinJour[id] = 0;
  }
  return p;
}

/*
 * Pouvoir d'achat : racine carrée du rapport épargne / épargne de référence, bornée.
 * (La racine adoucit l'effet : 2 fois plus d'épargne → 1,41 fois plus de prix accepté.)
 */
function pouvoirAchat(regles, ville, montant) {
  const A = regles.parametres.argent;
  const ref = epargneReference(regles, ville);
  return borner(Math.sqrt(Math.max(0, montant) / ref), A.pouvoirAchatMin, A.pouvoirAchatMax);
}

// Besoin d'un produit pendant un pas, sans le bruit aléatoire (sert aussi aux explications).
function besoinTheorique(regles, ville, produitId, heure, jourSemaine) {
  const c = regles.ressourceParId[produitId].consommation;
  const parJour = ville.population * c.besoinParHabitantJour;
  return {
    parJour,
    profilHeure: regles.profilsHoraires[c.profilHoraire][heure],
    profilJour: regles.profilsHebdo[c.profilHebdo][jourSemaine],
    parPas: (parJour / regles.pasParJour) * regles.profilsHoraires[c.profilHoraire][heure] * regles.profilsHebdo[c.profilHebdo][jourSemaine],
  };
}

// Tranches de demande : [{ qte, prix (centimes), coef, part }]
// Les arrondis profitent à la tranche essentielle (la première) : une seule unité de besoin
// est achetée au prix de l'essentiel.
function tranchesDemande(regles, produitId, quantite, pa) {
  const c = regles.ressourceParId[produitId].consommation;
  const qtes = c.tranches.map((tr, i) => (i === 0 ? 0 : Math.floor(quantite * tr.part)));
  qtes[0] = quantite - qtes.reduce((a, b) => a + b, 0);
  return c.tranches.map((tr, i) => ({ qte: qtes[i], prix: Math.max(1, Math.round(c.valeurPercue * pa * tr.prix)), coef: tr.prix, part: tr.part }));
}

function agirPopulation(ctx, pop) {
  const { etat, regles, dtH, heure } = ctx;
  const ville = regles.villeParId[pop.ville];
  const A = regles.parametres.argent;
  const dtJ = dtH / 24;

  // 1. Consommation de ce qui a été acheté depuis le pas précédent.
  const stocks = pop.stocks[pop.ville];
  for (const id of regles.produitsConsommes) {
    if (regles.ressourceParId[id].conditionnement === 'reseau') continue; // l'électricité est consommée dès qu'elle est tirée (étape 5)
    const achete = stocks[id] || 0;
    const besoin = pop.besoinPas[id] || 0;
    if (besoin > 0) {
      const taux = Math.min(1, achete / besoin);
      const alpha = Math.min(1, dtH / regles.parametres.population.lissageSatisfactionHeures); // moyenne glissante
      pop.satisfaction[id] += alpha * (taux - pop.satisfaction[id]);
    }
    pop.consoJour[id] += achete;
    if (achete > 0) matiere.consommer(etat, id, achete);
    stocks[id] = 0;
  }

  // 2. Revenus extérieurs (source d'argent).
  const revenu = Math.round(ville.population * ville.revenuRelatif * A.revenuExterieurParHabitantJour * dtJ);
  if (revenu > 0) argent.creer(etat, 'revenus_exterieurs', pop, revenu);

  // 3. Dépenses hors filières (puits) : seulement l'épargne au-dessus de la référence.
  const ref = epargneReference(regles, ville);
  const exces = ordres.argentDisponible(pop) - ref;
  if (exces > 0) {
    const depense = Math.floor(exces * (1 - Math.exp(-A.tauxDepenseHorsFilieresParJour * dtJ)));
    if (depense > 0) argent.detruire(etat, 'depenses_hors_filieres', pop, depense);
  }

  // 4. Pouvoir d'achat.
  pop.pouvoirAchat = pouvoirAchat(regles, ville, pop.argent);

  // 5. Ordres d'achat par tranches.
  let budget = Math.floor(ordres.argentDisponible(pop) * regles.parametres.population.partMaxEpargneEngagee);
  const bruit = regles.parametres.population.bruitDemande;
  for (const id of regles.produitsConsommes) {
    const th = besoinTheorique(regles, ville, id, heure, ctx.jourSemaine);
    const facteurBruit = 1 + bruit * (2 * aleatoire.suivant(etat) - 1);
    // Saison et événements (vague de froid, fête locale...) : voir effets.js.
    const facteurMonde = ctx.effets ? ctx.effets.demande(pop.ville, id) : 1;
    const besoin = th.parPas * facteurMonde * facteurBruit + pop.resteBesoin[id];
    const quantite = Math.floor(besoin);
    pop.resteBesoin[id] = besoin - quantite;
    pop.besoinPas[id] = quantite;
    pop.besoinJour[id] += quantite;
    if (regles.ressourceParId[id].conditionnement === 'reseau') {
      budget -= tirerReseau(ctx, pop, id, quantite, budget, dtH);
      continue;
    }
    for (const tr of tranchesDemande(regles, id, quantite, pop.pouvoirAchat)) {
      let q = tr.qte;
      const cout = ordres.reservation(regles, tr.prix, 1);
      q = Math.min(q, Math.floor(budget / cout));
      if (q <= 0) continue;
      ordres.placerOrdre(ctx, pop, { ville: pop.ville, produit: id, sens: 'achat', prix: tr.prix, qte: q });
      budget -= ordres.reservation(regles, tr.prix, q);
    }
  }
}

/*
 * L'électricité (P4) : les habitants ne passent pas d'ordre, ils sont raccordés au réseau. Ils tirent
 * les tranches de leur besoin dont le prix maximum dépasse le prix rendu du réseau (on coupe le
 * chauffage d'appoint quand l'électricité est trop chère), dans la limite de leur budget ; le réseau
 * peut livrer moins (délestage). Retourne le montant payé.
 */
function tirerReseau(ctx, pop, id, quantite, budget, dtH) {
  const { etat, regles } = ctx;
  const prix = reseau.prixDetailVille(regles, etat, pop.ville);
  let voulu = 0;
  for (const tr of tranchesDemande(regles, id, quantite, pop.pouvoirAchat)) if (tr.prix >= prix) voulu += tr.qte;
  voulu = Math.min(voulu, Math.floor(Math.max(0, budget) / (prix + 1)));
  const livre = voulu > 0 ? reseau.fournir(ctx, pop.ville, voulu) : 0;
  const paye = livre > 0 ? reseau.payerPnj(ctx, pop, pop.ville, livre) : 0;
  if (quantite > 0) {
    const alpha = Math.min(1, dtH / regles.parametres.population.lissageSatisfactionHeures);
    pop.satisfaction[id] += alpha * (Math.min(1, livre / quantite) - pop.satisfaction[id]);
  }
  pop.consoJour[id] += livre;
  return paye;
}

// Nouveau jour : on garde la consommation de la veille pour les explications.
function nouveauJour(pop) {
  pop.consoHier = pop.consoJour;
  pop.besoinHier = pop.besoinJour;
  pop.consoJour = Object.fromEntries(Object.keys(pop.consoHier).map((k) => [k, 0]));
  pop.besoinJour = Object.fromEntries(Object.keys(pop.besoinHier).map((k) => [k, 0]));
}

/*
 * P5 : l'État reverse aux habitants une part de l'accise prélevée la veille (salaires publics, services),
 * proportionnellement à la population des villes. Cet argent est créé (source « accise_reversee ») en
 * même temps que l'accise a été détruite : la part reversée ne change pas la masse monétaire.
 */
function reverserAccise(regles, etat) {
  const part = regles.parametres.argent.partAcciseReversee;
  const total = Math.floor((etat.flux.hier.accise || 0) * part);
  if (total <= 0) return;
  const pops = regles.villes.reduce((s, v) => s + v.population, 0);
  let reste = total;
  regles.villes.forEach((v, i) => {
    const m = i === regles.villes.length - 1 ? reste : Math.floor(total * v.population / pops);
    reste -= m;
    if (m > 0) argent.creer(etat, 'accise_reversee', etat.agents[`pop:${v.id}`], m);
  });
}

module.exports = { reverserAccise, creerPopulation, agirPopulation, pouvoirAchat, besoinTheorique, tranchesDemande, epargneReference, nouveauJour };
