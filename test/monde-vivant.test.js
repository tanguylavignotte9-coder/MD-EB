'use strict';
// Tests du jalon P3 (moteur) : événements et saisons, concurrents PNJ, faillite et liquidation,
// revente des biens (à un PNJ, entre joueurs), fermeture volontaire, valorisation prudente,
// migration de l'état v2.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Simulation } = require('../server/moteur/simulation');
const argent = require('../server/moteur/argent');
const compta = require('../server/moteur/compta');
const E = require('../server/moteur/entreprises');
const lieux = require('../server/moteur/lieux');
const effets = require('../server/moteur/effets');
const evenements = require('../server/moteur/evenements');
const concurrents = require('../server/moteur/concurrents');
const liquidation = require('../server/moteur/liquidation');
const { valeurStocksPrudente } = require('../server/moteur/valorisation');
const { regles: chargerRegles, T0, JOUR, HEURE } = require('./aide');

const R = chargerRegles();
const MATIN = T0 + 6 * HEURE;

const avancer = (sim, ms) => sim.avancerJusqua(sim.etat.dernierPas + ms);

function fonder(sim, compte, capital = 9000000, ville = 'paris') {
  const t = sim.etat.dernierPas;
  if (!sim.agentJoueur(compte)) sim.creerJoueur(compte, `j${compte}`, ville, t);
  const { entreprise } = sim.action(compte, 'fonderEntreprise', { nom: `Ent ${compte}-${sim.etat.seq.entreprise + 1}`, ville, capital }, t);
  return sim.etat.agents[entreprise];
}

function site(sim, compte, ent, ville, type, mode = 'location') {
  const t = sim.etat.dernierPas;
  const taille = R.siteParId[type].emplacement;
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

// ------------------------------------------------------------------ Événements et saisons

test('événements : période calme au début, puis tirage déterministe (même graine = mêmes événements)', () => {
  const calme = new Simulation(R, null, { t0: MATIN });
  avancer(calme, 10 * JOUR);
  assert.equal(calme.etat.evenements.liste.length, 0, 'aucun événement aléatoire pendant la période calme');

  const R2 = chargerRegles({ evenements: { joursCalmeDebut: 0, frequence: 3 } });
  const a = new Simulation(R2, null, { t0: MATIN });
  const b = new Simulation(R2, null, { t0: MATIN });
  avancer(a, 12 * JOUR);
  avancer(b, 12 * JOUR);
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

// ------------------------------------------------------------------ Faillite

test('faillite : après la cessation prolongée, liquidation, caution du dirigeant, dette effacée, plus d\'intérêts ; on peut refonder', () => {
  const sim = new Simulation(R, null, { t0: MATIN });
  const ent = fonder(sim, 1, 6200000);
  const b = site(sim, 1, ent, 'paris', 'boulangerie');
  avancer(sim, 10 * 60000);
  sim.action(1, 'employes', { site: b.id, nombre: 12 }, sim.etat.dernierPas);
  for (let i = 0; i < 4; i++) sim.action(1, 'acquerirVehicule', { entreprise: ent.id, type: 'semi-remorque', mode: 'location', ville: 'paris' }, sim.etat.dernierPas);
  lieux.ajouter(b, 'farine', 100, 100 * 800);
  ent.compta.stocksDebutJour += 100 * 800;
  let jours = 0;
  while (ent.statut === 'active' && jours < 20) { avancer(sim, JOUR); jours += 1; }
  assert.equal(ent.statut, 'cessation');
  const joueur = sim.agentJoueur(1);
  const fortune = joueur.argent;
  avancer(sim, (R.parametres.faillite.heuresAvantLiquidation + 2) * HEURE);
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
  if (joueur.argent < R.parametres.entreprises.capitalMinimum) argent.creer(sim.etat, 'capital_joueurs', joueur, R.parametres.entreprises.capitalMinimum);
  const nouvelle = fonder(sim, 1, R.parametres.entreprises.capitalMinimum);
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
  avancer(sim, 30 * JOUR);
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
  const sim = new Simulation(R, null, { t0: MATIN });
  const a = fonder(sim, 1, 9000000);
  const b = fonder(sim, 2, 9000000);
  fonder(sim, 3, 9000000);
  const { vehicule } = sim.action(1, 'acquerirVehicule', { entreprise: a.id, type: 'fourgon', mode: 'achat', ville: 'paris' }, sim.etat.dernierPas);
  avancer(sim, 3 * JOUR);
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
  avancer(sim, (R.parametres.revente.dureeOffreJours + 1) * JOUR);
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
  assert.equal(sim2.etat.version, 4);
  assert.ok(sim2.etat.evenements && Array.isArray(sim2.etat.actus) && sim2.etat.cessions);
  assert.equal(sim2.etat.agents[ent.id].argent, ent.argent);
  avancer(sim2, JOUR);
  verifierComptes(sim2);
});
