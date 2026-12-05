'use strict';
// Outils communs aux tests du moteur qui montent des entreprises de joueurs
// (monde-vivant.test.js, faillite-revente.test.js).
const assert = require('node:assert/strict');
const argent = require('../server/moteur/argent');
const compta = require('../server/moteur/compta');
const E = require('../server/moteur/entreprises');

const avancer = (sim, ms) => sim.avancerJusqua(sim.etat.dernierPas + ms);

function fonder(sim, compte, capital = 9000000, ville = 'paris') {
  const t = sim.etat.dernierPas;
  if (!sim.agentJoueur(compte)) sim.creerJoueur(compte, `j${compte}`, ville, t);
  const { entreprise } = sim.action(compte, 'fonderEntreprise', { nom: `Ent ${compte}-${sim.etat.seq.entreprise + 1}`, ville, capital }, t);
  return sim.etat.agents[entreprise];
}

function site(sim, compte, ent, ville, type, mode = 'location') {
  const t = sim.etat.dernierPas;
  const taille = sim.regles.siteParId[type].emplacement;
  const emp = Object.values(sim.etat.emplacements).find((e) => e.ville === ville && e.taille === taille && !e.ent);
  sim.action(compte, 'acquerirEmplacement', { entreprise: ent.id, emplacement: emp.id, mode }, t);
  const { site: id } = sim.action(compte, 'construireSite', { entreprise: ent.id, emplacement: emp.id, type }, t);
  const s = sim.etat.sites[id];
  // P4 : matériaux du chantier supposés livrés (les chantiers sont testés dans monde-physique.test.js).
  if (s.statut === 'chantier') { s.statut = 'construction'; s.etatProd = 'construction'; }
  s.finConstruction = t;
  return s;
}

function verifierComptes(sim) {
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat), 'masse monétaire = sources − puits');
  for (const id of sim.etat.idsEntreprises) {
    const ent = sim.etat.agents[id];
    assert.equal(compta.tresorerieTheorique(ent), ent.argent, `${ent.nom} : trésorerie = somme des écritures`);
    const stocks = E.valeurStocks(sim.etat, ent);
    const actif = E.immobilisations(sim.etat, ent).net + stocks + ent.argent;
    const passif = ent.compta.capital - ent.compta.dividendes + compta.resultatCumule(ent, stocks);
    assert.ok(Math.abs(actif - passif) < 1, `${ent.nom} : bilan équilibré (actif ${actif} / passif ${passif})`);
  }
}

module.exports = { avancer, fonder, site, verifierComptes };
