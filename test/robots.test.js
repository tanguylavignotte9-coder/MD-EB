'use strict';
// Test court des joueurs-robots (4 jours de jeu calculés d'un coup, ~1 s) :
// l'argent ne se crée pas, les comptes de chaque entreprise tombent juste, le joueur maladroit perd,
// le joueur passif ne bouge pas, et l'accapareur ne dépasse pas le plafond d'achat
// même en répartissant ses achats sur trois entreprises.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chargerRegles } = require('../server/regles');
const { simulerAvecRobots } = require('../server/robots/essai');
const lieux = require('../server/moteur/lieux');

test('robots : 4 jours sans création d\'argent, comptes justes, plafond par joueur respecté', () => {
  const regles = chargerRegles();
  const jours = 4;
  const { sim, robots, releves } = simulerAvecRobots(regles, jours);

  for (const r of releves) {
    assert.equal(r.masse, r.soldeTheorique, `jour ${r.jour} : masse ≠ sources − puits`);
    assert.equal(r.masse, r.sommeComptes, `jour ${r.jour} : masse ≠ somme des comptes`);
    assert.deepEqual(r.controles, [], `jour ${r.jour} : comptabilité d'entreprise fausse`);
  }

  const evol = (nom) => releves.at(-1).robots[nom].richesse / releves[0].robots[nom].richesse - 1;
  assert.ok(evol('maladroit') < 0, 'le joueur maladroit doit perdre de l\'argent');
  assert.equal(evol('passif'), 0, 'le joueur passif ne doit ni gagner ni perdre');
  assert.ok(evol('maladroit') < evol('boulanger'), 'bien gérer doit rapporter plus que mal gérer');

  // Plafond anti-accaparement : 30 % de la demande journalière de farine de Dijon, pour le joueur entier.
  const E = regles.parametres.entreprises;
  const quota = Math.max(E.antiAccaparementPlancher, Math.floor(E.antiAccaparementPartDemande * regles.demandeJour.dijon.farine));
  const acc = robots.accapareur;
  assert.equal(acc.entreprises.length, 3, 'l\'accapareur a bien trois entreprises');
  let farine = 0;
  for (const id of acc.entreprises) for (const s of sim.etat.agents[id].sites) farine += lieux.stock(sim.etat.sites[s], 'farine');
  assert.ok(farine > 0, 'l\'accapareur a bien acheté');
  assert.ok(farine <= quota * jours + 1e-6, `stock ${farine} > ${jours} jours × plafond ${quota}`);
});

test("spéculateur sur événements : il ne rejoue plus un pari dont ses dernières sorties ont trop peu rapporté (tour 3)", () => {
  const { SpeculateurEvenements } = require('../server/robots/metiers');
  const vaut = (gains) => SpeculateurEvenements.prototype.vautLaPeine.call({ bilans: { 'vague-de-froid|carburant': gains } }, 'vague-de-froid', 'carburant');
  assert.equal(vaut(undefined), true, 'jamais joué : il essaie');
  assert.equal(vaut([0.01]), true, 'une seule expérience ne suffit pas à conclure');
  assert.equal(vaut([0.013, 0.017]), false, 'deux paris à +1,5 % : taxes et loyer à peine payés, il arrête');
  assert.equal(vaut([0.9, 0.01]), true, 'un gros gain et un petit : la moyenne vaut encore la peine');
  assert.equal(vaut([0.9, 0.01, 0.02]), false, 'seules les dernières sorties comptent');
});
