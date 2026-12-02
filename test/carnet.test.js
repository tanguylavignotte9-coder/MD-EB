'use strict';
// Tests du carnet d'ordres : priorité prix/temps, prix d'exécution, exécutions partielles,
// réservations d'argent et de marchandise, taxe, conservation de l'argent.
const test = require('node:test');
const assert = require('node:assert/strict');
const carnet = require('../server/moteur/carnet');
const ordres = require('../server/moteur/ordres');
const argent = require('../server/moteur/argent');
const { Simulation } = require('../server/moteur/simulation');
const { regles: chargerRegles, T0 } = require('./aide');

let id = 0;
const o = (agent, sens, prix, qte) => ({ id: ++id, agent, sens, prix, qte, t: 0 });

test('le carnet trie les ventes du moins cher au plus cher, puis par ancienneté', () => {
  const m = carnet.creerMarche('paris', 'pain');
  const rien = () => assert.fail('aucun échange attendu');
  carnet.ajouterOrdre(m, o('A', 'vente', 300, 5), rien);
  carnet.ajouterOrdre(m, o('B', 'vente', 280, 5), rien);
  carnet.ajouterOrdre(m, o('C', 'vente', 300, 5), rien);
  assert.deepEqual(m.ventes.map((x) => x.agent), ['B', 'A', 'C']);
  carnet.ajouterOrdre(m, o('D', 'achat', 250, 5), rien);
  carnet.ajouterOrdre(m, o('E', 'achat', 270, 5), rien);
  assert.deepEqual(m.achats.map((x) => x.agent), ['E', 'D']);
});

test("un ordre qui croise s'exécute au prix de l'ordre qui attendait, du meilleur au moins bon", () => {
  const m = carnet.creerMarche('paris', 'pain');
  const ech = [];
  const noter = (a, v, q, p) => ech.push({ a: a.agent, v: v.agent, q, p });
  carnet.ajouterOrdre(m, o('V1', 'vente', 280, 4), noter);
  carnet.ajouterOrdre(m, o('V2', 'vente', 290, 4), noter);
  carnet.ajouterOrdre(m, o('V3', 'vente', 310, 4), noter);
  const achat = o('J', 'achat', 300, 10);
  const res = carnet.ajouterOrdre(m, achat, noter);
  assert.deepEqual(ech, [{ a: 'J', v: 'V1', q: 4, p: 280 }, { a: 'J', v: 'V2', q: 4, p: 290 }]);
  assert.equal(res.length, 2);
  // Le reste (2) attend dans le carnet au prix limite de l'acheteur.
  assert.equal(achat.qte, 2);
  assert.equal(m.achats[0], achat);
  assert.equal(m.ventes.length, 1);
  assert.equal(m.ventes[0].agent, 'V3');
});

test('exécution partielle du côté du carnet et annulation', () => {
  const m = carnet.creerMarche('paris', 'pain');
  carnet.ajouterOrdre(m, o('A', 'achat', 300, 10), () => {});
  carnet.ajouterOrdre(m, o('B', 'vente', 250, 3), () => {});
  assert.equal(m.achats[0].qte, 7);
  assert.equal(m.ventes.length, 0);
  const retire = carnet.retirerOrdre(m, m.achats[0].id);
  assert.equal(retire.qte, 7);
  assert.equal(m.achats.length, 0);
  assert.equal(carnet.retirerOrdre(m, 999999), null);
});

test('niveaux agrégés du carnet', () => {
  const m = carnet.creerMarche('paris', 'pain');
  carnet.ajouterOrdre(m, o('A', 'vente', 300, 5), () => {});
  carnet.ajouterOrdre(m, o('B', 'vente', 300, 7), () => {});
  carnet.ajouterOrdre(m, o('C', 'vente', 310, 1), () => {});
  const n = carnet.niveaux(m.ventes);
  assert.equal(n.length, 2);
  assert.equal(n[0].qte, 12);
  assert.equal(n[0].ordres.length, 2);
});

// --- Avec de vrais agents : réservations, taxe, conservation ---------------------------------

function monde() {
  const regles = chargerRegles();
  const sim = new Simulation(regles, null, { t0: T0 });
  // On vide les carnets pour travailler sur un marché calme.
  for (const a of Object.values(sim.etat.agents)) ordres.annulerTousLesOrdres(sim.etat, a);
  const a1 = sim.creerJoueur(1, 'alice', 'paris', T0);
  const a2 = sim.creerJoueur(2, 'bob', 'paris', T0);
  return { regles, sim, a1, a2 };
}

test("un ordre d'achat bloque l'argent, un ordre de vente bloque la marchandise", () => {
  const { sim, a1 } = monde();
  const avant = a1.argent;
  sim.passerOrdreJoueur(1, { ville: 'lyon', produit: 'pain', sens: 'achat', prix: 300, qte: 100 }, T0);
  // 100 × 3,00 € + taxe 0,3 % arrondie au centime supérieur
  assert.equal(a1.argentEngage, 30000 + 90);
  assert.equal(a1.argent, avant, "l'argent n'est pas encore dépensé");
  assert.equal(ordres.argentDisponible(a1), avant - 30090);
  sim.passerOrdreJoueur(1, { ville: 'paris', produit: 'cereales', sens: 'vente', prix: 5000, qte: 15 }, T0);
  assert.equal(ordres.stockDisponible(a1, 'paris', 'cereales'), 5);
  assert.throws(() => sim.passerOrdreJoueur(1, { ville: 'paris', produit: 'cereales', sens: 'vente', prix: 5000, qte: 6 }, T0), /Stock disponible insuffisant/);
  assert.throws(() => sim.passerOrdreJoueur(1, { ville: 'lyon', produit: 'meubles', sens: 'achat', prix: 10_000_000, qte: 10 }, T0), /Argent disponible insuffisant/);
});

test("l'annulation libère tout ce qui était bloqué", () => {
  const { sim, a1 } = monde();
  const { ordre } = sim.passerOrdreJoueur(1, { ville: 'lyon', produit: 'pain', sens: 'achat', prix: 300, qte: 100 }, T0);
  const { ordre: v } = sim.passerOrdreJoueur(1, { ville: 'paris', produit: 'cereales', sens: 'vente', prix: 5000, qte: 15 }, T0);
  sim.annulerOrdreJoueur(1, ordre.id);
  sim.annulerOrdreJoueur(1, v.id);
  assert.equal(a1.argentEngage, 0);
  assert.equal(ordres.stockDisponible(a1, 'paris', 'cereales'), 20);
  assert.deepEqual(Object.keys(a1.ordres), []);
  assert.throws(() => sim.annulerOrdreJoueur(1, ordre.id), /introuvable/);
});

test('un échange entre joueurs : prix du premier arrivé, taxe des deux côtés, argent conservé', () => {
  const { sim, a1, a2 } = monde();
  const masseAvant = argent.masseMonetaire(sim.etat);
  const taxesAvant = sim.etat.flux.totaux.taxe_transactions;
  // Alice vend 10 q de céréales à 20 € ; Bob achète à 25 € max → échange à 20 €.
  sim.passerOrdreJoueur(1, { ville: 'paris', produit: 'cereales', sens: 'vente', prix: 2000, qte: 10 }, T0);
  const argentA = a1.argent;
  const argentB = a2.argent;
  const r = sim.passerOrdreJoueur(2, { ville: 'paris', produit: 'cereales', sens: 'achat', prix: 2500, qte: 10 }, T0);
  assert.equal(r.echanges.length, 1);
  assert.equal(r.echanges[0].prix, 2000);
  const taxe = Math.round(20000 * 0.003); // 60 centimes
  assert.equal(a2.argent, argentB - 20000 - taxe);
  assert.equal(a1.argent, argentA + 20000 - taxe);
  assert.equal(a2.argentEngage, 0, 'la réservation est entièrement libérée');
  assert.equal(ordres.stock(a2, 'paris', 'cereales'), 30);
  assert.equal(ordres.stock(a1, 'paris', 'cereales'), 10);
  assert.equal(sim.etat.flux.totaux.taxe_transactions - taxesAvant, 2 * taxe);
  // Seules les taxes ont détruit de l'argent, et le grand livre le sait.
  assert.equal(argent.masseMonetaire(sim.etat), masseAvant - 2 * taxe);
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat));
  // L'échange est mémorisé pour l'historique des joueurs.
  assert.equal(sim.aEcrire.echangesJoueurs.length, 2);
});

test("on ne peut pas croiser ses propres ordres", () => {
  const { sim } = monde();
  sim.passerOrdreJoueur(1, { ville: 'paris', produit: 'cereales', sens: 'vente', prix: 2000, qte: 5 }, T0);
  assert.throws(() => sim.passerOrdreJoueur(1, { ville: 'paris', produit: 'cereales', sens: 'achat', prix: 2100, qte: 5 }, T0), /propres ordres/);
});

test('un joueur peut vendre directement aux habitants entre deux pas', () => {
  const regles = chargerRegles();
  const sim = new Simulation(regles, null, { t0: T0 + 8 * 3600000 });
  // Les boulangeries sont en rupture : les ordres d'achat des habitants restent dans le carnet.
  const boulangerie = sim.etat.agents['pnj:paris:boulangerie'];
  boulangerie.stocks.paris.pain = 0;
  boulangerie.stocks.paris.farine = 0;
  boulangerie.argent = 0;
  sim.executerPas();
  const j = sim.creerJoueur(1, 'alice', 'paris', T0);
  require('../server/moteur/ordres').ajouterStock(j, 'paris', 'pain', 50);
  const meilleur = sim.etat.marches['paris|pain'].achats[0];
  assert.ok(meilleur, 'les habitants ont des ordres d\'achat ouverts');
  const r = sim.passerOrdreJoueur(1, { ville: 'paris', produit: 'pain', sens: 'vente', prix: 1, qte: 5 }, T0);
  assert.ok(r.echanges.length >= 1);
  assert.equal(r.echanges[0].prix, meilleur.prix, "le prix est celui de l'acheteur qui attendait");
});
