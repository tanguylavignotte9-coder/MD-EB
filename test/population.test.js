'use strict';
// Tests de la consommation des habitants : rythme jour/nuit et semaine, total journalier,
// pouvoir d'achat, tranches de prix, satisfaction, budget.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Simulation } = require('../server/moteur/simulation');
const population = require('../server/moteur/population');
const effets = require('../server/moteur/effets');
const { regles: chargerRegles, T0, HEURE } = require('./aide');

const R = chargerRegles();
const paris = R.villeParId.paris;

test('les profils horaires et hebdomadaires ont une moyenne de 1 (le total journalier est respecté)', () => {
  for (const p of Object.values(R.profilsHoraires)) assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) / 24 - 1) < 1e-9);
  for (const p of Object.values(R.profilsHebdo)) assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) / 7 - 1) < 1e-9);
});

test('on consomme beaucoup moins la nuit que le matin', () => {
  const nuit = population.besoinTheorique(R, paris, 'pain', 3, 2);
  const matin = population.besoinTheorique(R, paris, 'pain', 8, 2);
  assert.ok(matin.parPas > 10 * nuit.parPas, `matin ${matin.parPas} / nuit ${nuit.parPas}`);
  // Magasins de meubles fermés la nuit, bondés le samedi, presque vides le dimanche.
  assert.equal(population.besoinTheorique(R, paris, 'meubles', 2, 5).parPas, 0);
  const samedi = population.besoinTheorique(R, paris, 'meubles', 15, 5).parPas;
  const dimanche = population.besoinTheorique(R, paris, 'meubles', 15, 6).parPas;
  assert.ok(samedi > 3 * dimanche);
});

test('sur une journée, les habitants expriment leur besoin journalier (± hasard)', () => {
  const sim = new Simulation(R, null, { t0: T0 });
  const pop = sim.etat.agents['pop:paris'];
  let total = { pain: 0, carburant: 0, meubles: 0 };
  // Une semaine complète : les profils hebdomadaires se compensent.
  for (let k = 0; k < 7 * R.pasParJour; k++) {
    sim.executerPas();
    for (const p of Object.keys(total)) total[p] += pop.besoinPas[p];
  }
  // Depuis P3, la demande suit les saisons (regles/saisons.json) : on en tient compte (milieu de semaine).
  const saison = effets.saison(R, T0 + 3.5 * 86400000);
  for (const p of Object.keys(total)) {
    const attendu = 7 * paris.population * R.ressourceParId[p].consommation.besoinParHabitantJour * (saison.demande[p] || 1);
    const ecart = Math.abs(total[p] - attendu) / attendu;
    assert.ok(ecart < 0.02, `${p} : ${total[p]} au lieu de ${attendu} (écart ${(ecart * 100).toFixed(2)} %)`);
  }
});

test("le pouvoir d'achat suit l'épargne, borné", () => {
  const ref = population.epargneReference(R, paris);
  assert.equal(population.pouvoirAchat(R, paris, ref), 1);
  assert.ok(Math.abs(population.pouvoirAchat(R, paris, ref * 1.21) - 1.1) < 1e-9);
  assert.equal(population.pouvoirAchat(R, paris, ref * 100), R.parametres.argent.pouvoirAchatMax);
  assert.equal(population.pouvoirAchat(R, paris, 0), R.parametres.argent.pouvoirAchatMin);
});

test('les tranches de demande : toute la quantité, prix décroissants', () => {
  const tr = population.tranchesDemande(R, 'pain', 1000, 1);
  assert.equal(tr.reduce((s, t) => s + t.qte, 0), 1000);
  for (let i = 1; i < tr.length; i++) assert.ok(tr[i].prix < tr[i - 1].prix);
  assert.equal(tr[0].prix, Math.round(380 * 1.4));
  const riche = population.tranchesDemande(R, 'pain', 1000, 1.2);
  assert.ok(riche[0].prix > tr[0].prix);
  // Une seule unité : elle va dans la tranche essentielle.
  assert.deepEqual(population.tranchesDemande(R, 'meubles', 1, 1).map((t) => t.qte), [1, 0, 0]);
  assert.deepEqual(population.tranchesDemande(R, 'meubles', 10, 1).map((t) => t.qte), [3, 4, 3]);
});

test("en pénurie, la satisfaction baisse ; elle remonte quand l'offre revient", () => {
  const sim = new Simulation(R, null, { t0: T0 + 7 * HEURE });
  for (let k = 0; k < 12; k++) sim.executerPas();
  const pop = sim.etat.agents['pop:lyon'];
  assert.ok(pop.satisfaction.pain > 0.95, `satisfaction initiale ${pop.satisfaction.pain}`);
  // Les boulangeries de Lyon n'ont plus ni pain, ni farine, ni argent pour en acheter.
  // (Manipulation hors grand livre : ce test ne vérifie pas la comptabilité.)
  const b = sim.etat.agents['pnj:lyon:boulangerie'];
  const coupure = () => {
    b.stocks.lyon.pain = 0;
    b.stocks.lyon.farine = 0;
    b.argent = 0;
  };
  for (let k = 0; k < 12 * 12; k++) { coupure(); sim.executerPas(); } // 12 h de pénurie
  assert.ok(pop.satisfaction.pain < 0.3, `satisfaction en pénurie ${pop.satisfaction.pain}`);
  for (let k = 0; k < 4 * 12 * 24; k++) sim.executerPas();
  assert.ok(pop.satisfaction.pain > 0.9, `satisfaction après retour de l'offre ${pop.satisfaction.pain}`);
});

test("les habitants n'engagent jamais plus que leur budget", () => {
  const sim = new Simulation(R, null, { t0: T0 + 8 * HEURE });
  const pop = sim.etat.agents['pop:rennes'];
  // On ruine les habitants de Rennes (sans passer par le grand livre : test du budget seulement).
  pop.argent = 5000;
  sim.executerPas();
  assert.ok(pop.argentEngage <= pop.argent * R.parametres.population.partMaxEpargneEngagee + 1);
  assert.ok(pop.argent >= 0);
  assert.ok(pop.pouvoirAchat === R.parametres.argent.pouvoirAchatMin);
});
