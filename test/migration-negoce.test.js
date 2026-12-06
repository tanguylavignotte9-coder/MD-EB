'use strict';
// Migration vers l'état v7 (patch « immersion et négoce ») : les négociants deviennent les comptoirs
// d'entreprises de négoce. Parties de référence : test/fixtures/partie-v5.json.gz (fabriquée avec la
// version 1.0, état v5) et partie-v6.json.gz (beta d'avant ce patch, état v6) : un joueur à Lyon avec
// une entreprise, un entrepôt, de la farine en commande et un camion loué ; des lots de fret en route.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { Simulation, VERSION_ETAT } = require('../server/moteur/simulation');
const argent = require('../server/moteur/argent');
const matiere = require('../server/moteur/matiere');
const ordres = require('../server/moteur/ordres');
const { regles: chargerRegles, JOUR } = require('./aide');
const { avancer, verifierComptes } = require('./aide-moteur');

const R = chargerRegles();
const lire = (nom) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'fixtures', nom))).toString('utf8'));

// Tout ce qu'un joueur possède (argent, stocks, véhicules, sites) : rien ne doit bouger à la migration.
function biensDesJoueurs(etat) {
  return etat.idsEntreprises.map((id) => etat.agents[id]).filter((e) => !e.concurrent).map((e) => ({
    id: e.id, argent: e.argent, capital: e.compta.capital,
    stocks: JSON.stringify(Object.values(etat.sites).filter((s) => s.ent === e.id).map((s) => [s.id, s.statut, s.stocks || s.stock])),
    vehicules: Object.values(etat.vehicules || {}).filter((v) => v.ent === e.id).length,
  }));
}

for (const [fichier, version] of [['partie-v5.json.gz', 5], ['partie-v6.json.gz', 6]]) {
  test(`migration d'une partie v${version} vers v${VERSION_ETAT} : joueurs, argent, marchandise et lots en route gardés`, () => {
    const etat = lire(fichier);
    assert.equal(etat.version, version);
    const masse = argent.masseMonetaire(etat);
    const theorique = argent.soldeTheorique(etat);
    const joueurs = biensDesJoueurs(etat);
    const anciens = Object.values(etat.agents).filter((a) => a.genre === 'distributeur');
    const argentNegoce = anciens.reduce((s, a) => s + a.argent, 0);
    const lots = etat.fret.offres.filter((o) => o.pnj && o.statut === 'en_route').map((o) => `${o.id}|${o.quantite}`).sort();
    assert.ok(lots.length > 0, 'la partie de référence a des lots en route');

    const sim = new Simulation(R, etat);
    const e = sim.etat;
    assert.equal(e.version, VERSION_ETAT);
    assert.equal(argent.masseMonetaire(e), masse, 'la migration ne crée ni ne détruit d\'argent');
    assert.equal(argent.soldeTheorique(e), theorique);
    assert.deepEqual(biensDesJoueurs(e), joueurs, 'les biens des joueurs sont intacts');
    assert.deepEqual(e.fret.offres.filter((o) => o.pnj && o.statut === 'en_route').map((o) => `${o.id}|${o.quantite}`).sort(), lots, 'les lots en route arrivent toujours');
    assert.deepEqual(matiere.ecarts(e, sim.regles), [], 'la marchandise est conservée');

    // Chaque ancien négociant est devenu le comptoir d'une entreprise de négoce, avec son argent et ses stocks.
    for (const a of anciens) {
      const n = e.agents[a.id];
      assert.ok(n, `${a.id} existe toujours`);
      assert.equal(n.statut, 'actif');
      const soc = e.societes.liste[n.societe];
      assert.ok(soc && soc.negoce, `${a.id} appartient à une entreprise de négoce`);
      assert.ok(soc.sites.includes(a.id));
      assert.ok(sim.regles.pnjParId[a.id].capaciteM3 > 0, 'un vrai dépôt');
    }
    assert.equal(anciens.reduce((s, a) => s + e.agents[a.id].argent, 0), argentNegoce);
    // Les dépôts occupent des emplacements des zones ; la réserve des joueurs est intacte.
    for (const v of sim.regles.villes) for (const z of Object.values(e.zones[v.id])) assert.ok(z.pris <= z.total, `${v.id} : zones cohérentes`);

    // Le monde tourne : un jour, les comptes tiennent, les habitants sont servis.
    avancer(sim, JOUR);
    verifierComptes(sim);
    assert.deepEqual(matiere.ecarts(sim.etat, sim.regles), []);
    const ent = sim.etat.agents[joueurs[0].id];
    assert.ok(ent && ent.argent > 0, 'l\'entreprise du joueur vit toujours');
    // Le marché de la farine à Lyon a toujours des vendeurs.
    assert.ok(sim.etat.marches[ordres.cleMarche('lyon', 'farine')].ventes.length > 0);
  });
}

test('une partie sauvegardée après la démolition d\'un dépôt de négoce se recharge (règles du monde sans définition orpheline)', () => {
  const sim = new Simulation(R, null, { t0: Date.UTC(2026, 1, 2, 7, 0) });
  const def = sim.regles.distributeurs[0];
  // Le comptoir a disparu (démoli) mais sa définition est restée dans les définitions du monde.
  sim.etat.defsDyn[def.id] = JSON.parse(JSON.stringify(def));
  const a = sim.etat.agents[def.id];
  ordres.annulerTousLesOrdres(sim.etat, a);
  argent.transferer(sim.etat, a, sim.etat.agents[`pop:${def.ville}`], a.argent, 'liquidations_pnj');
  delete sim.etat.agents[def.id];
  for (const s of Object.values(sim.etat.societes.liste)) s.sites = s.sites.filter((x) => x !== def.id);
  const copie = JSON.parse(JSON.stringify(sim.etat));
  const sim2 = new Simulation(R, copie);
  assert.ok(!sim2.regles.distributeurs.some((d) => d.id === def.id), 'la définition orpheline est ignorée');
  avancer(sim2, 2 * 3600000);
  verifierComptes(sim2);
});
