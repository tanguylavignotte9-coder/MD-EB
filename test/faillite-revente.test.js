'use strict';
// Tests du jalon P3 (moteur) : faillite et liquidation, fermeture volontaire, revente des biens
// (à un PNJ, entre joueurs), ordres croisés, valorisation prudente des stocks.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Simulation } = require('../server/moteur/simulation');
const argent = require('../server/moteur/argent');
const E = require('../server/moteur/entreprises');
const lieux = require('../server/moteur/lieux');
const { valeurStocksPrudente } = require('../server/moteur/valorisation');
const { regles: chargerRegles, T0, JOUR, HEURE } = require('./aide');
const { avancer, fonder, site, verifierComptes } = require('./aide-moteur');

const R = chargerRegles();
const MATIN = T0 + 6 * HEURE;

// ------------------------------------------------------------------ Faillite

test('faillite : après la cessation prolongée, liquidation, caution du dirigeant, dette effacée, plus d\'intérêts ; on peut refonder', () => {
  // Pour un test court : une entreprise qui perd vite (petit capital, 15 camions loués) et une
  // cessation « prolongée » de 24 h au lieu de 120 h (même règle, durée réglée pour le test).
  const RF = chargerRegles({ faillite: { heuresAvantLiquidation: 24 } });
  const sim = new Simulation(RF, null, { t0: MATIN });
  const ent = fonder(sim, 1, 4800000);
  const b = site(sim, 1, ent, 'paris', 'boulangerie');
  avancer(sim, 10 * 60000);
  sim.action(1, 'employes', { site: b.id, nombre: 12 }, sim.etat.dernierPas);
  for (let i = 0; i < 15; i++) sim.action(1, 'acquerirVehicule', { entreprise: ent.id, type: 'semi-remorque', mode: 'location', ville: 'paris' }, sim.etat.dernierPas);
  lieux.ajouter(b, 'farine', 100, 100 * 800);
  ent.compta.stocksDebutJour += 100 * 800;
  let jours = 0;
  while (ent.statut === 'active' && jours < 20) { avancer(sim, JOUR); jours += 1; }
  assert.equal(ent.statut, 'cessation');
  const joueur = sim.agentJoueur(1);
  const fortune = joueur.argent;
  avancer(sim, (RF.parametres.faillite.heuresAvantLiquidation + 2) * HEURE);
  assert.equal(sim.etat.agents[ent.id], undefined, 'entreprise liquidée');
  const archive = sim.etat.entreprisesFermees[0];
  assert.equal(archive.raison, 'faillite');
  assert.ok(archive.caution > 0, 'la caution du dirigeant a payé');
  assert.equal(fortune - joueur.argent, archive.caution);
  assert.ok(sim.etat.flux.totaux.dettes_effacees === archive.efface);
  assert.ok(sim.aEcrire.notifications.some((n) => n.type === 'liquidation'));
  assert.ok(sim.etat.actus.some((a) => a.type === 'faillite'));
  verifierComptes(sim);
  // Le joueur repart (il lui reste sa fortune personnelle).
  if (joueur.argent < RF.parametres.entreprises.capitalMinimum) argent.creer(sim.etat, 'capital_joueurs', joueur, RF.parametres.entreprises.capitalMinimum);
  const nouvelle = fonder(sim, 1, RF.parametres.entreprises.capitalMinimum);
  assert.equal(nouvelle.statut, 'active');
});

test('fermeture volontaire : double confirmation, stocks vendus, boni rendu au joueur', () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  const ent = fonder(sim, 1, 9000000);
  const r = site(sim, 1, ent, 'paris', 'reserve');
  avancer(sim, 10 * 60000);
  lieux.ajouter(r, 'pain', 50, 50 * 250);
  ent.compta.stocksDebutJour += 50 * 250;
  const t = sim.etat.dernierPas;
  assert.throws(() => sim.action(1, 'fermerEntreprise', { entreprise: ent.id, confirmation: 'oui' }, t), /tapez exactement/);
  const joueur = sim.agentJoueur(1);
  const avant = joueur.argent;
  const res = sim.action(1, 'fermerEntreprise', { entreprise: ent.id, confirmation: ent.nom }, t);
  assert.equal(res.ferme, true);
  assert.ok(res.bilan.boni > 0 && joueur.argent - avant === res.bilan.boni);
  assert.equal(E.entreprisesDe(sim.etat, 1).length, 0);
  verifierComptes(sim);
});

// ------------------------------------------------------------------ Revente

test('revente à un acheteur PNJ : véhicule (garage, décote) et terrain avec bâtiment (habitants) ; plus-value comptable', () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  const ent = fonder(sim, 1, 9000000);
  argent.creer(sim.etat, 'capital_joueurs', sim.agentJoueur(1), 40000000);
  sim.action(1, 'apport', { entreprise: ent.id, montant: 40000000 }, sim.etat.dernierPas);
  const { vehicule } = sim.action(1, 'acquerirVehicule', { entreprise: ent.id, type: 'fourgon', mode: 'achat', ville: 'paris' }, sim.etat.dernierPas);
  const s = site(sim, 1, ent, 'paris', 'entrepot', 'achat');
  avancer(sim, 2 * JOUR); // le temps que véhicule et bâtiment s'amortissent un peu
  assert.ok(sim.etat.vehicules[vehicule].amorti > 0, 'le véhicule est en partie amorti');
  verifierComptes(sim);
  const v = sim.etat.vehicules[vehicule];
  const vnc = v.valeurAchat - v.amorti;
  const t = sim.etat.dernierPas;
  const sourceAvant = sim.etat.flux.totaux.reventes_occasion || 0;
  const { prix } = sim.action(1, 'vendreBienPnj', { entreprise: ent.id, vehicule }, t);
  assert.equal(prix, Math.round(vnc * (1 - R.parametres.revente.decoteVehiculePnj)));
  assert.ok(prix < v.valeurAchat, 'toujours moins que le prix d\'achat');
  assert.equal(sim.etat.flux.totaux.reventes_occasion - sourceAvant, prix, 'source tracée');
  assert.ok(ent.compta.totaux.plus_values < 0, 'moins-value au compte de résultat');
  assert.equal(sim.etat.vehicules[vehicule], undefined);
  verifierComptes(sim);

  const emp = sim.etat.emplacements[s.emplacement];
  const pop = sim.etat.agents['pop:paris'];
  const epargne = pop.argent;
  const r2 = sim.action(1, 'vendreBienPnj', { entreprise: ent.id, emplacement: emp.id }, t);
  assert.equal(epargne - pop.argent, r2.prix, 'payé par les habitants');
  assert.equal(emp.ent, null);
  assert.equal(sim.etat.sites[s.id], undefined);
  verifierComptes(sim);
  // Un bien loué ne se vend pas.
  const { vehicule: loue } = sim.action(1, 'acquerirVehicule', { entreprise: ent.id, type: 'fourgon', mode: 'location', ville: 'paris' }, t);
  assert.throws(() => sim.action(1, 'vendreBienPnj', { entreprise: ent.id, vehicule: loue }, t), /loué/);
});

test('revente entre joueurs : offre, réservation, achat au prix convenu, pas de rachat à soi-même', () => {
  // Offres valables 1 jour au lieu de 7 (même règle d'expiration, durée réglée pour le test).
  const RC = chargerRegles({ revente: { dureeOffreJours: 1 } });
  const sim = new Simulation(RC, null, { t0: MATIN });
  const a = fonder(sim, 1, 9000000);
  const b = fonder(sim, 2, 9000000);
  fonder(sim, 3, 9000000);
  const { vehicule } = sim.action(1, 'acquerirVehicule', { entreprise: a.id, type: 'fourgon', mode: 'achat', ville: 'paris' }, sim.etat.dernierPas);
  avancer(sim, JOUR);
  const t = sim.etat.dernierPas;
  const { offre } = sim.action(1, 'proposerCession', { entreprise: a.id, vehicule, prix: 2000000, acheteur: 2 }, t);
  assert.throws(() => sim.action(1, 'proposerCession', { entreprise: a.id, vehicule, prix: 2000000 }, t), /déjà en vente/);
  const c = E.entreprisesDe(sim.etat, 3)[0];
  assert.throws(() => sim.action(3, 'accepterCession', { entreprise: c.id, offre }, t), /réservée/);
  const tresoA = a.argent;
  sim.action(2, 'accepterCession', { entreprise: b.id, offre }, t);
  assert.equal(sim.etat.vehicules[vehicule].ent, b.id);
  assert.ok(b.vehicules.includes(vehicule) && !a.vehicules.includes(vehicule));
  assert.equal(a.argent - tresoA, 2000000);
  assert.equal(sim.etat.vehicules[vehicule].valeurAchat, 2000000, 'nouvelle valeur au bilan de l\'acheteur');
  verifierComptes(sim);
  const { offre: o2 } = sim.action(2, 'proposerCession', { entreprise: b.id, vehicule, prix: 100 }, t);
  const b2 = fonder(sim, 2, 1000000);
  assert.throws(() => sim.action(2, 'accepterCession', { entreprise: b2.id, offre: o2 }, t), /propre bien/);
  avancer(sim, (RC.parametres.revente.dureeOffreJours + 1) * JOUR);
  assert.equal(sim.etat.cessions.offres.length, 0, 'les offres expirent');
});

test('ordres croisés entre entreprises d\'un même joueur : refusés', () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  const a = fonder(sim, 1, 4000000);
  const b = fonder(sim, 1, 4000000);
  const ra = site(sim, 1, a, 'paris', 'reserve');
  const rb = site(sim, 1, b, 'paris', 'reserve');
  avancer(sim, 10 * 60000);
  lieux.ajouter(ra, 'farine', 10, 10 * 700);
  a.compta.stocksDebutJour += 7000;
  const t = sim.etat.dernierPas;
  sim.action(1, 'ordre', { entreprise: a.id, lieu: ra.id, ville: 'paris', produit: 'farine', sens: 'vente', prix: 50000, qte: 10 }, t);
  assert.throws(() => sim.action(1, 'ordre', { entreprise: b.id, lieu: rb.id, ville: 'paris', produit: 'farine', sens: 'achat', prix: 60000, qte: 1 }, t), /propres ordres/);
});

// ------------------------------------------------------------------ Valorisation et migration

test('patrimoine : les stocks sont valorisés au prix de marché prudent, pas à leur coût', () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  avancer(sim, JOUR);
  const ent = fonder(sim, 1, 9000000);
  const r = site(sim, 1, ent, 'paris', 'reserve');
  avancer(sim, 10 * 60000);
  // Un spéculateur a payé sa farine 3 fois le cours : son patrimoine n'en tient pas compte.
  const m = sim.etat.marches['paris|farine'];
  lieux.ajouter(r, 'farine', 100, 100 * m.dernierPrix * 3);
  const v = valeurStocksPrudente(sim.etat, R, ent);
  assert.equal(v.cout, 100 * m.dernierPrix * 3);
  assert.ok(v.total <= 100 * m.dernierPrix * (1 - R.parametres.argent.taxeTransaction) + 1, `prudent : ${v.total}`);
  assert.ok(v.total > 0);
});
