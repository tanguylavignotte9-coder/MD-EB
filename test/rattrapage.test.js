'use strict';
// Tests du rattrapage après coupure et de la persistance : on éteint le serveur, on « attend »
// (en avançant une horloge factice), on redémarre depuis la base sur disque.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Simulation } = require('../server/moteur/simulation');
const { Stockage } = require('../server/stockage');
const { Application } = require('../server/application');
const argent = require('../server/moteur/argent');
const { regles: chargerRegles, horlogeFactice, T0, JOUR, HEURE, entrepriseTest } = require('./aide');

const R = chargerRegles();

function dossierTemporaire() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mdeb-test-'));
}

function appSur(fichier, horloge, dossierSauvegardes = null) {
  const app = new Application({ regles: R, stockage: new Stockage(fichier), horloge, dossierSauvegardes, journal: () => {} });
  app.demarrer();
  return app;
}

test('la simulation est déterministe : deux mondes identiques donnent le même résultat', () => {
  const a = new Simulation(R, null, { t0: T0 });
  const b = new Simulation(R, null, { t0: T0 });
  a.avancerJusqua(T0 + JOUR);
  b.avancerJusqua(T0 + JOUR);
  assert.equal(JSON.stringify(a.etat), JSON.stringify(b.etat));
});

test('éteint puis rallumé, le serveur rattrape le temps perdu et retrouve exactement le même monde', async () => {
  const dossier = dossierTemporaire();
  try {
    // Référence : un monde qui tourne 3 jours sans interruption.
    const reference = new Simulation(R, null, { t0: T0 });
    reference.avancerJusqua(T0 + 3 * JOUR);

    // Serveur : 1 jour, arrêt, 2 jours de coupure, redémarrage.
    const fichier = path.join(dossier, 'mdeb.sqlite');
    const horloge = horlogeFactice(T0);
    let app = appSur(fichier, horloge);
    horloge.avancer(JOUR);
    app.tic();
    await app.arreter();

    horloge.avancer(2 * JOUR);
    const debut = Date.now();
    app = appSur(fichier, horloge); // demarrer() fait le rattrapage
    const duree = Date.now() - debut;
    assert.equal(app.simulation.etat.dernierPas, reference.etat.dernierPas);
    assert.equal(JSON.stringify(app.simulation.etat), JSON.stringify(reference.etat), 'même état au centime près');
    assert.ok(duree < 10000, `rattrapage de 2 jours en ${duree} ms`);
    // L'historique des prix couvre aussi la période rattrapée.
    const bougies = app.stockage.bougies('paris', 'pain', T0);
    assert.ok(bougies.length >= 70, `${bougies.length} bougies horaires`);
    await app.arreter();
  } finally {
    fs.rmSync(dossier, { recursive: true, force: true });
  }
});

test('les actions des joueurs survivent à un redémarrage (aucune perte)', async () => {
  const dossier = dossierTemporaire();
  try {
    const fichier = path.join(dossier, 'mdeb.sqlite');
    const horloge = horlogeFactice(T0 + 10 * HEURE);
    let app = appSur(fichier, horloge);
    const { ent, site } = entrepriseTest(app.simulation, 1, { ville: 'paris', stocks: { cereales: [10, 2000] }, t: horloge.t });
    app.simulation.passerOrdreJoueur(1, { entreprise: ent.id, lieu: site.id, ville: 'paris', produit: 'cereales', sens: 'vente', prix: 9900, qte: 7 }, horloge.t);
    app.sauver();
    // Arrêt brutal : on ferme seulement la base, sans passer par arreter().
    app.stockage.fermer();
    app = appSur(fichier, horloge);
    const ent2 = app.simulation.etat.agents[ent.id];
    assert.equal(ent2.nom, ent.nom, "l'entreprise a survécu");
    assert.equal(Object.keys(ent2.ordres).length, 1);
    assert.equal(app.simulation.etat.marches['paris|cereales'].ventes.some((o) => o.agent === ent.id && o.qte === 7 && o.lieu === site.id), true);
    assert.equal(app.simulation.etat.sites[site.id].stocks.cereales, 10, 'la marchandise est toujours dans la réserve');
    await app.arreter();
  } finally {
    fs.rmSync(dossier, { recursive: true, force: true });
  }
});

test('coupure très longue : seuls les derniers jours (paramètre) sont recalculés', () => {
  const regles = chargerRegles({ temps: { rattrapageMaxJours: 3 } });
  const sim = new Simulation(regles, null, { t0: T0 });
  const n = sim.avancerJusqua(T0 + 10 * JOUR);
  assert.equal(n, 3 * regles.pasParJour);
  assert.equal(sim.etat.tempsSaute, 7 * JOUR);
  assert.equal(sim.etat.dernierPas, T0 + 10 * JOUR);
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat));
});

test('sauvegarde quotidienne : une par jour, on garde les N plus récentes', async () => {
  const dossier = dossierTemporaire();
  try {
    const regles = chargerRegles({ sauvegardes: { nombreAGarder: 3 } });
    const horloge = horlogeFactice(T0 + 5 * HEURE); // 5 h du matin, après l'heure de sauvegarde (4 h)
    const app = new Application({ regles, stockage: new Stockage(path.join(dossier, 'mdeb.sqlite')), horloge, dossierSauvegardes: path.join(dossier, 'backups'), journal: () => {} });
    app.demarrer();
    for (let j = 0; j < 5; j++) {
      horloge.avancer(JOUR);
      app.tic();
    }
    const fichiers = fs.readdirSync(path.join(dossier, 'backups'));
    assert.equal(fichiers.length, 3, fichiers.join(', '));
    // Une sauvegarde est une base complète, qu'on peut rouvrir.
    const copie = new Stockage(path.join(dossier, 'backups', fichiers.sort().at(-1)));
    assert.ok(copie.chargerEtat().nbPas > 0);
    copie.fermer();
    await app.arreter();
  } finally {
    fs.rmSync(dossier, { recursive: true, force: true });
  }
});
