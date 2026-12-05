'use strict';
// Robot transporteur (tour d'équilibrage n° 1) : il ne part plus à vide vers des offres qu'il ne peut pas prendre.
// Cas du banc « complet test 1 » : le fourgon du robot de Paris roulait à vide vers la ville au plus gros total
// d'offres (lots trop lourds, déjà partis en convoi PNJ à son arrivée) et dépensait plus en carburant qu'il ne gagnait.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Simulation } = require('../server/moteur/simulation');
const { Transporteur } = require('../server/robots/metiers');
const lieux = require('../server/moteur/lieux');
const { regles: chargerRegles, T0, HEURE } = require('./aide');

function preparer() {
  const sim = new Simulation(chargerRegles(), null, { t0: T0 });
  const rb = new Transporteur(sim, 900001, 'transport-essai', 'paris', ['fourgon']);
  const v = sim.etat.vehicules[rb.ent.vehicules[0]];
  const type = sim.regles.vehiculeParId[v.type];
  const convient = (x) => type.conditionnements.includes(x.produit ? sim.regles.ressourceParId[x.produit].conditionnement : 'general');
  const t = sim.etat.dernierPas;
  // Une offre de fret fabriquée (au départ de Reims, à 145 km de Paris, vers Metz).
  const offre = (o) => ({ id: 'essai', origine: 'reims', destination: 'metz', produit: 'meubles', t: 0.5, m3: 3, remuneration: 500000, publieT: t, echeanceT: t + 48 * HEURE, limitePriseT: t + 40 * HEURE, statut: 'ouverte', ...o });
  const choisir = (o) => rb.villeAvecTravail(v, type, lieux.placeLibre(sim.regles, v), [offre(o)], convient);
  return { sim, rb, v, choisir, t };
}

test('Transporteur — se déplace à vide seulement vers une offre qu\'il peut prendre et qui paie le voyage', () => {
  const { choisir, t } = preparer();
  assert.equal(choisir({}).ville, 'reims', 'offre accessible et rentable');
  assert.equal(choisir({ t: 30 }), null, 'trop lourde pour un fourgon');
  assert.equal(choisir({ pnj: true, limitePnjT: t + HEURE }), null, 'lot de négociant parti en convoi PNJ avant l\'arrivée');
  assert.equal(choisir({ echeanceT: t + 3 * HEURE, limitePriseT: t + 3 * HEURE }), null, 'impossible à livrer à l\'heure');
  assert.equal(choisir({ remuneration: 2000 }), null, 'ne paie pas le trajet à vide');
  assert.equal(choisir({ origine: 'marseille', destination: 'nice' }), null, 'trop loin (rayon de recherche)');
});

test('Transporteur — un véhicule loué qui ne paie pas sa location et son chauffeur est rendu au bilan', () => {
  const { sim, rb } = preparer();
  rb.agir('acquerirVehicule', { entreprise: rb.ent.id, type: 'semi-remorque', mode: 'location', ville: 'paris' });
  assert.equal(rb.ent.vehicules.length, 2);
  const [v1, v2] = rb.ent.vehicules;
  // Le fourgon n'a rien rapporté depuis le début de la période ; le semi-remorque a couvert ses frais.
  const debut = sim.etat.dernierPas - 15 * 24 * HEURE;
  rb.bilan[v1] = { depuis: debut, marge: 0 };
  rb.bilan[v2] = { depuis: debut, marge: 1e9 };
  sim.etat.fret.offres = [];
  rb.gerer(1);
  assert.deepEqual(rb.ent.vehicules, [v2], 'le fourgon est rendu, le semi-remorque gardé');
  assert.equal(rb.rendus, 1);
  // Le dernier véhicule n'est jamais rendu (le métier continue).
  rb.bilan[v2] = { depuis: debut, marge: 0 };
  rb.gerer(2);
  assert.deepEqual(rb.ent.vehicules, [v2]);
});
