'use strict';
// V1.1 — Cohérence des décisions des sociétés PNJ (tour d'équilibrage n° 1, cause C).
// Cas réel du banc (« complet test 1 », graine 1) : la Verrerie de Paris est reprise à J343, s'agrandit
// à J350 (« tourne à plein »), ferme à J353 (« perd de l'argent depuis 10 jours »), puis est reprise à J356.
// Règles : un site saturé ne s'agrandit que s'il gagne de l'argent ; une reprise exige une marge attendue
// suffisante aux prix du jour ; les compteurs d'activité repartent de zéro quand le site change de main.
// Aucun de ces tests n'avance le monde de plus d'une journée.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Simulation } = require('../server/moteur/simulation');
const argent = require('../server/moteur/argent');
const societes = require('../server/moteur/societes');
const { regles: chargerRegles, T0, JOUR } = require('./aide');

const avancer = (sim, ms) => sim.avancerJusqua(sim.etat.dernierPas + ms, { tailleLot: 1e9 });
const ctxDe = (sim) => sim.contexte(sim.etat.dernierPas);

// Un établissement (hors centrale) dont le produit a plusieurs producteurs, dans une société active.
function candidat(sim) {
  const R = sim.regles;
  return R.etablissements.map((d) => sim.etat.agents[d.id]).sort((x, y) => R.pnjParId[x.id].k - R.pnjParId[y.id].k).find((a) => {
    const soc = sim.etat.societes.liste[a.societe];
    return a.genre !== 'centrale' && a.statut === 'actif' && soc && soc.statut === 'active' && !soc.transport
      && R.etablissements.filter((d) => d.produit === a.produit).length >= 3 && a.produit !== 'electricite';
  });
}

test('PNJ — un site saturé qui perd de l\'argent ne s\'agrandit pas ; le même site rentable s\'agrandit', () => {
  const R = chargerRegles();
  const sim = new Simulation(R, null, { t0: T0 });
  avancer(sim, JOUR);
  const P = sim.regles.parametres.pnj;
  const a = candidat(sim);
  assert.ok(a, 'un site à observer');
  // Seul ce site est « à plein » ; le produit manque depuis longtemps (toutes les sociétés sont éligibles).
  for (const d of sim.regles.etablissements) { const x = sim.etat.agents[d.id]; if (x) x.joursSature = 0; }
  sim.etat.tension[a.produit] = { j: 99, ratio: 1.6, sat: 0.6 };
  a.joursSature = P.extensionJours + 5;
  a.margeLisse = -0.05;
  a.joursPerte = 3;
  // (aucun autre projet ne doit gêner : on vide la mémoire des projets)
  sim.etat.societes.dernierProjet = {};
  const pop = sim.etat.agents[`pop:${a.ville}`];
  const avant = pop.argent;
  societes.investir(ctxDe(sim));
  assert.equal(a.projet, undefined, 'pas d\'agrandissement pour un site qui vend à perte');
  // Le même site, rentable : il s'agrandit (on oublie le projet éventuellement lancé ailleurs à la place).
  a.margeLisse = P.extensionMargeMin + 0.05;
  a.joursPerte = 0;
  sim.etat.societes.dernierProjet = {};
  societes.investir(ctxDe(sim));
  assert.ok(a.projet && a.projet.genre === 'extension', 'un site saturé et rentable s\'agrandit');
  assert.ok(pop.argent < avant, 'le budget vient de l\'épargne des habitants');
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat), 'argent conservé');
});

test('PNJ — reprise : refusée si le site ne serait pas rentable aux prix du jour, acceptée sinon ; le repreneur repart de zéro', () => {
  const R = chargerRegles();
  const sim = new Simulation(R, null, { t0: T0 });
  avancer(sim, JOUR);
  const P = sim.regles.parametres.pnj;
  const a = candidat(sim);
  const def = sim.regles.pnjParId[a.id];
  // L'ancien exploitant a tourné à plein en perdant de l'argent.
  a.joursSature = 40;
  a.joursInactif = 0;
  societes.fermerSite(ctxDe(sim), a, def, 'pertes répétées');
  assert.equal(a.statut, 'liquidation');
  assert.equal(a.joursSature, 0, 'la fermeture efface les compteurs de l\'exploitant');
  a.joursSature = 40; // (comme une vieille sauvegarde où le compteur était resté)
  // Le site est en vente ; le produit manque.
  a.statut = 'abandonne';
  a.abandonT = sim.etat.dernierPas - 3 * JOUR;
  a.prixOccasion = 100;
  sim.etat.tension[a.produit] = { j: 9, ratio: 1.2, sat: 0.9 };
  const marche = sim.etat.marches[`${a.ville}|${a.produit}`];
  const ctx = ctxDe(sim);
  // Prix du produit effondré : aucune marge à attendre, pas de reprise malgré la pénurie.
  marche.dernierPrix = 1;
  assert.ok(societes.margeAttendue(ctx, a, def) < P.repriseMargeMin);
  assert.equal(societes.valeurPlaceReprise(ctx, a, def), false, 'pas de reprise d\'un site qui perdrait de l\'argent');
  // Prix confortable : la reprise est intéressante.
  marche.dernierPrix = Math.round(sim.regles.prixDepart[a.ville][a.produit] * 3);
  assert.ok(societes.margeAttendue(ctx, a, def) >= P.repriseMargeMin);
  assert.equal(societes.valeurPlaceReprise(ctx, a, def), true);
  // Sans pénurie, pas de reprise non plus.
  sim.etat.tension[a.produit] = { j: 0, ratio: 1, sat: 1 };
  assert.equal(societes.valeurPlaceReprise(ctx, a, def), false, 'pas de reprise sans besoin du pays');
  // Reprise effective : les compteurs repartent de zéro (pas d'agrandissement hérité de l'ancien exploitant).
  const repreneur = Object.values(sim.etat.societes.liste).find((s) => s.statut === 'active' && !s.transport && s.id !== a.societe);
  assert.equal(societes.reprendreSite(ctx, a, def, repreneur), true);
  assert.equal(a.joursSature, 0);
  assert.equal(a.joursPerte, 0);
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat), 'argent conservé');
});

test('PNJ — le dernier site d\'un produit est renfloué (compté à part), pas « repris »', () => {
  const R = chargerRegles();
  const sim = new Simulation(R, null, { t0: T0 });
  const parProduit = {};
  for (const d of sim.regles.etablissements) if (d.genre !== 'centrale') (parProduit[d.produit] = parProduit[d.produit] || []).push(d);
  const seul = Object.values(parProduit).find((ds) => ds.length === 1 && sim.etat.agents[ds[0].id].societe);
  assert.ok(seul, 'un produit à un seul site');
  const a = sim.etat.agents[seul[0].id];
  const soc = sim.etat.societes.liste[a.societe];
  const reprises = soc.stats.reprises;
  societes.fermerSite(ctxDe(sim), a, seul[0], 'pertes');
  assert.equal(a.statut, 'actif', 'le dernier site ne ferme pas');
  assert.equal(soc.stats.reprises, reprises, 'ce n\'est pas une reprise');
  assert.equal(soc.stats.renflouements, 1, 'c\'est un renflouement');
});
