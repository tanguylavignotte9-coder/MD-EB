'use strict';
// Décisions d'objectifs du tour d'équilibrage n° 1 (sans simulation : résultats fabriqués).
//  - le spéculateur n'est jugé qu'avec des événements (mesuré et affiché sans) ;
//  - la masse monétaire est jugée sur sa dérive (pente) et sa saisonnalité (amplitude mensuelle).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { evaluer } = require('../server/banc/analyse');
const { lireObjectifs } = require('../server/banc/config');

const objectifs = lireObjectifs(path.join(__dirname, '..', 'regles'));
const o = (id) => objectifs.objectifs.find((x) => x.id === id);
const R = { villeParId: {}, ressourceParId: {} };
const scen = (evenements) => ({ id: evenements ? 'principal' : 'sans-evenement', mecanismes: { evenements, robots: true, congestion: true } });
const robot = (metier, rendementAnnuel, nom) => ({ nom: nom || `${metier}-x`, metier, ville: 'paris', installe: true, rendementAnnuel });
const run = (graine, robots, masse) => ({ id: `g${graine}`, graine, jours: 365, robots, masse: masse || {} });

test('Objectifs — le spéculateur n\'est jugé qu\'avec des événements', () => {
  const runs = [1, 2, 3].map((g) => run(g, [robot('producteur', 0.4), robot('transporteur', 0.35), robot('speculateur', -0.6, 'spec')]));
  // Sans événement : non jugé (le rendement très bas ne fait pas échouer), mais mesuré et affiché.
  const sans = evaluer(o('metiers.rendement'), scen(false), runs, R);
  assert.equal(sans.statut, 'atteint');
  assert.ok(!sans.valeur.includes('speculateur'));
  assert.match(sans.detail, /speculateur : mesuré -60,0 % par an.*non évalué sans événement/);
  assert.equal(evaluer(o('metiers.ecart'), scen(false), runs, R).statut, 'atteint');
  assert.equal(evaluer(o('metiers.effetVille'), scen(false), runs, R).statut, 'atteint');
  // Avec événements : jugé.
  const avec = evaluer(o('metiers.rendement'), scen(true), runs, R);
  assert.equal(avec.statut, 'non atteint');
  assert.ok(avec.problemes.some((p) => p.metier === 'speculateur'));
  assert.equal(evaluer(o('metiers.effetVille'), scen(true), runs, R).statut, 'non atteint');
});

test('Objectifs — masse monétaire : dérive et saisonnalité jugées séparément', () => {
  const lim = o('masse.derive').penteMax90j;
  const amp = o('masse.saisonnalite').amplitudeMax;
  // Saison forte mais aucune dérive : la dérive est atteinte, la saisonnalité non.
  const saison = [1, 2, 3].map((g) => run(g, [], { pente90j: lim / 3, saisonnalite: amp * 1.5, moisHaut: '2026-01', moisBas: '2026-07' }));
  assert.equal(evaluer(o('masse.derive'), scen(true), saison, R).statut, 'atteint');
  const s = evaluer(o('masse.saisonnalite'), scen(true), saison, R);
  assert.equal(s.statut, 'non atteint');
  assert.match(s.problemes[0].titre, /saisonnalité/);
  // Dérive forte, saison faible : l'inverse.
  const derive = [1, 2, 3].map((g) => run(g, [], { pente90j: -lim * 2, saisonnalite: amp / 2 }));
  assert.equal(evaluer(o('masse.derive'), scen(true), derive, R).statut, 'non atteint');
  assert.equal(evaluer(o('masse.saisonnalite'), scen(true), derive, R).statut, 'atteint');
  // Trop peu de mois : saisonnalité non évaluée, avec la raison.
  const court = [1].map((g) => run(g, [], { pente90j: 0, saisonnalite: null }));
  const n = evaluer(o('masse.saisonnalite'), scen(true), court, R);
  assert.equal(n.statut, 'non évalué');
  assert.match(n.raison, /mois/);
  // L'ancien objectif (écart à une référence de janvier) n'existe plus.
  assert.equal(o('masse.stabilite'), undefined);
});
