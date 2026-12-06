'use strict';
// Tests du jalon P3 (moteur) : événements et saisons, concurrents PNJ, migration de l'état v2.
// (Faillite, fermeture, revente et valorisation : faillite-revente.test.js.)
const test = require('node:test');
const assert = require('node:assert/strict');
const { Simulation, VERSION_ETAT } = require('../server/moteur/simulation');
const argent = require('../server/moteur/argent');
const effets = require('../server/moteur/effets');
const evenements = require('../server/moteur/evenements');
const concurrents = require('../server/moteur/concurrents');
const liquidation = require('../server/moteur/liquidation');
const { regles: chargerRegles, T0, JOUR, HEURE } = require('./aide');
const { avancer, fonder, verifierComptes } = require('./aide-moteur');

const R = chargerRegles();
const MATIN = T0 + 6 * HEURE;

// ------------------------------------------------------------------ Événements et saisons

test('événements : période calme au début, puis tirage déterministe (même graine = mêmes événements)', () => {
  // Période calme et fréquence réglées pour le test (1 jour calme, fréquence × 3) : la même règle
  // que dans le jeu (14 jours calmes), vérifiée en 6 jours simulés au lieu de 34.
  const R2 = chargerRegles({ evenements: { joursCalmeDebut: 1, frequence: 6 } });
  const a = new Simulation(R2, null, { t0: MATIN });
  const b = new Simulation(R2, null, { t0: MATIN });
  avancer(a, JOUR - HEURE);
  assert.equal(a.etat.evenements.liste.length, 0, 'aucun événement aléatoire pendant la période calme');
  avancer(a, 5 * JOUR + HEURE);
  avancer(b, 6 * JOUR);
  const resume = (s) => s.etat.evenements.liste.map((e) => `${e.type}|${e.villes}|${e.debutT}|${e.statut}`);
  assert.ok(a.etat.evenements.liste.length >= 3, `des événements ont eu lieu (${a.etat.evenements.liste.length})`);
  assert.deepEqual(resume(a), resume(b));
  assert.ok(a.etat.actus.some((x) => x.type === 'evenement'), 'le journal en parle');
  for (const ev of a.etat.evenements.liste) {
    assert.ok(ev.cause && ev.cause.length > 10, 'chaque événement a une cause');
    assert.ok(ev.finT > ev.debutT, 'et une durée');
  }
  assert.equal(argent.masseMonetaire(a.etat), argent.soldeTheorique(a.etat));
});

test("événements : l'administrateur déclenche, programme (avec rumeur) et annule ; effets chiffrés et expliqués", () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  const ctx = sim.contexte(sim.etat.dernierPas);
  const avant = effets.facteurs(R, sim.etat, ctx.t).demande('paris', 'pain');
  const ev = evenements.declencher(ctx, { type: 'fete-locale', ville: 'paris', dureeH: 24 });
  assert.equal(ev.statut, 'actif');
  const pendant = effets.facteurs(R, sim.etat, ctx.t).demande('paris', 'pain');
  assert.ok(Math.abs(pendant / avant - 1.5) < 1e-9, `demande de pain × 1,5 (${pendant / avant})`);
  assert.equal(effets.facteurs(R, sim.etat, ctx.t).demande('lyon', 'pain'), avant, 'seulement à Paris');
  const causes = effets.explication(R, sim.etat, ctx.t, 'demande', 'paris', 'pain');
  assert.ok(causes.some((c) => c.evenement === ev.id && c.wiki === 'evenements/fete-locale'), 'l\'infobulle cite l\'événement et sa fiche');
  assert.throws(() => evenements.declencher(ctx, { type: 'mauvaise-recolte', ville: 'marseille' }), /ville possible/);
  assert.throws(() => evenements.declencher(ctx, { type: 'inconnu' }), /inconnu/);

  // Programmé dans 3 h, précédé d'une rumeur : il commence à l'heure dite (l'administrateur ne ment pas).
  const prog = evenements.declencher(ctx, { type: 'envolee-petrole', dansH: 3, rumeur: true, dureeH: 48 });
  assert.equal(prog.statut, 'rumeur');
  assert.ok(sim.etat.actus.some((a) => a.type === 'rumeur'));
  avancer(sim, 3 * HEURE + 5 * 60000);
  assert.equal(prog.statut, 'actif');
  const facteur = R.evenementParId['envolee-petrole'].effets.find((e) => e.cours === 'petrole').facteur;
  assert.ok(Math.abs(sim.effets.cours('petrole') - facteur) < 1e-9);

  evenements.annuler(sim.contexte(sim.etat.dernierPas), prog.id);
  assert.equal(prog.statut, 'termine');
  assert.equal(effets.facteurs(R, sim.etat, sim.etat.dernierPas).cours('petrole'), 1);
  avancer(sim, 24 * HEURE);
  assert.equal(ev.statut, 'termine', 'la fête est finie');
});

test('saisons : moisson l\'été (céréales moins chères), plus de carburant l\'hiver', () => {
  const hiver = effets.saison(R, Date.UTC(2026, 0, 15, 12));
  const ete = effets.saison(R, Date.UTC(2026, 7, 15, 12));
  assert.ok(ete.cout['culture-cereales'] < 0.9 && hiver.cout['culture-cereales'] > 1);
  assert.ok(hiver.demande.carburant > 1.05);
  // Interpolation : pas de saut d'un jour à l'autre.
  const fin = effets.saison(R, Date.UTC(2026, 5, 30, 12)).cout['culture-cereales'];
  const debut = effets.saison(R, Date.UTC(2026, 6, 1, 12)).cout['culture-cereales'];
  assert.ok(Math.abs(fin - debut) < 0.01);
});

// ------------------------------------------------------------------ Concurrents PNJ

test('concurrents PNJ : s\'installent là où la marge est bonne, avec les règles des joueurs, puis se retirent proprement', () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  avancer(sim, 2 * JOUR);
  const ctx = sim.contexte(sim.etat.dernierPas);
  const projet = concurrents.meilleurProjet(ctx);
  assert.ok(projet && projet.marge >= R.parametres.concurrents.margeMin, 'un projet rentable existe');
  const pop = sim.etat.agents[`pop:${projet.ville}`];
  const epargne = pop.argent;
  const ent = concurrents.ouvrir(ctx);
  assert.ok(ent && ent.concurrent && ent.compteId < 0);
  assert.equal(epargne - pop.argent, ent.compta.capital, 'capital apporté par les habitants (aucun argent créé)');
  assert.equal(ent.sites.length, 1);
  assert.ok(ent.regles.length >= 2, 'règles d\'achat et de vente posées');
  assert.ok(sim.etat.actus.some((a) => a.type === 'concurrent'));
  assert.throws(() => sim.action(1, 'apport', { entreprise: ent.id, montant: 100 }, ctx.t), /Joueur inconnu|introuvable/);
  // (P4 : 6 jours au lieu de 4 — le concurrent fait d'abord livrer les matériaux de son chantier.)
  avancer(sim, 6 * JOUR);
  verifierComptes(sim);
  assert.ok(ent.historique.some((h) => h.ca > 0), 'il vend sa production');
  // Retrait : liquidation à l'heure suivante, emplacement rendu, boni aux habitants.
  liquidation.demander(sim.contexte(sim.etat.dernierPas), ent, 'retrait');
  avancer(sim, HEURE);
  assert.equal(sim.etat.agents[ent.id], undefined);
  assert.ok(!sim.etat.idsEntreprises.includes(ent.id));
  assert.equal(sim.etat.entreprisesFermees[0].id, ent.id);
  assert.ok(!Object.values(sim.etat.emplacements).some((e) => e.ent === ent.id));
  verifierComptes(sim);
});

test("migration d'une partie P2 (état v2) : rien n'est perdu, les structures P3 sont ajoutées", () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  const ent = fonder(sim, 1, 9000000);
  avancer(sim, JOUR);
  const etat = JSON.parse(JSON.stringify(sim.etat));
  for (const cle of ['evenements', 'rngEvenements', 'actus', 'seqActu', 'prixReleve', 'cessions', 'entreprisesFermees', 'concurrents', 'reglages', 'effets']) delete etat[cle];
  delete etat.agents[ent.id].compta.cessions;
  delete etat.agents[ent.id].historique;
  etat.version = 2;
  const sim2 = new Simulation(R, etat);
  // (P4 : la migration continue jusqu'à la version 4 ; on attend donc 4 au lieu de 3.)
  assert.equal(sim2.etat.version, VERSION_ETAT);
  assert.ok(sim2.etat.evenements && Array.isArray(sim2.etat.actus) && sim2.etat.cessions);
  assert.equal(sim2.etat.agents[ent.id].argent, ent.argent);
  avancer(sim2, JOUR);
  verifierComptes(sim2);
});

test("migration v5 → v6 (tour d'équilibrage n° 3) : les établissements PNJ créés en partie reçoivent leur loyer et leur amortissement", () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  // Un établissement PNJ « créé en cours de partie » (comme le fait une société qui investit) : copie d'un établissement d'origine.
  const modele = sim.regles.etablissements.find((d) => d.genre !== 'centrale' && d.loyerJour > 0);
  const id = `${modele.id}-dyn`;
  const etat = JSON.parse(JSON.stringify(sim.etat));
  const def = { ...JSON.parse(JSON.stringify(modele)), id };
  for (const cle of ['loyerJour', 'loyerParUnite', 'amortissementJour', 'amortissementParUnite']) delete def[cle];
  etat.defsDyn = { ...(etat.defsDyn || {}), [id]: def };
  etat.version = 5;
  const masse = argent.masseMonetaire(etat);
  const sim2 = new Simulation(R, etat);
  assert.equal(sim2.etat.version, VERSION_ETAT);
  const d2 = sim2.etat.defsDyn[id];
  assert.equal(d2.loyerJour, modele.loyerJour, 'même loyer que l\'établissement d\'origine identique');
  assert.equal(d2.amortissementJour, modele.amortissementJour);
  assert.ok(Math.abs(d2.loyerParUnite - modele.loyerParUnite) < 1e-9);
  assert.equal(argent.masseMonetaire(sim2.etat), masse, 'la migration ne crée ni ne détruit d\'argent');
});
