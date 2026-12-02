'use strict';
// 30 jours de jeu sans aucun joueur, calculés en quelques secondes :
// l'économie ne doit ni s'effondrer ni s'emballer, et aucun euro ne doit apparaître de nulle part.
const test = require('node:test');
const assert = require('node:assert/strict');
const { simulerJours, verifier } = require('../server/simulation-acceleree');
const { regles: chargerRegles } = require('./aide');

test('30 jours sans joueur : économie stable, prix bornés, argent tracé', () => {
  const regles = chargerRegles();
  const res = simulerJours(regles, 30);
  assert.equal(res.nbPas, 30 * regles.pasParJour);
  const verifs = verifier(regles, res);
  for (const v of verifs) assert.ok(v.ok, `${v.nom} — ${v.detail}`);
  assert.ok(res.dureeMs < 60000, `calcul en ${res.dureeMs} ms`);
});
