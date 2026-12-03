'use strict';
// Tests du carnet d'ordres : priorité prix/temps, prix d'exécution, exécutions partielles,
// réservations d'argent et de marchandise, taxe, conservation de l'argent.
const test = require('node:test');
const assert = require('node:assert/strict');
const carnet = require('../server/moteur/carnet');
const ordres = require('../server/moteur/ordres');
const argent = require('../server/moteur/argent');
const { Simulation } = require('../server/moteur/simulation');
const lieux = require('../server/moteur/lieux');
const compta = require('../server/moteur/compta');
const { regles: chargerRegles, T0, entrepriseTest } = require('./aide');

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
  // Deux joueurs, chacun avec une entreprise et une réserve à Paris (20 q de céréales pour Alice et Bob).
  const A = entrepriseTest(sim, 1, { ville: 'paris', stocks: { cereales: [20, 2000] } });
  const B = entrepriseTest(sim, 2, { ville: 'paris', stocks: { cereales: [20, 2000] } });
  return { regles, sim, a1: A.ent, s1: A.site, a2: B.ent, s2: B.site };
}

const ordre = (sim, compte, ent, site, o) => sim.passerOrdreJoueur(compte, { entreprise: ent.id, lieu: site.id, ...o }, T0);

test("un ordre d'achat bloque l'argent, un ordre de vente bloque la marchandise", () => {
  const { sim, a1, s1 } = monde();
  const avant = a1.argent;
  ordre(sim, 1, a1, s1, { ville: 'paris', produit: 'pain', sens: 'achat', prix: 300, qte: 100 });
  // 100 × 3,00 € + taxe 0,3 % arrondie au centime supérieur
  assert.equal(a1.argentEngage, 30000 + 90);
  assert.equal(a1.argent, avant, "l'argent n'est pas encore dépensé");
  assert.equal(ordres.argentDisponible(a1), avant - 30090 + a1.decouvertMax);
  ordre(sim, 1, a1, s1, { ville: 'paris', produit: 'cereales', sens: 'vente', prix: 5000, qte: 15 });
  assert.equal(lieux.disponible(s1, 'cereales'), 5);
  assert.throws(() => ordre(sim, 1, a1, s1, { ville: 'paris', produit: 'cereales', sens: 'vente', prix: 5000, qte: 6 }), /Stock disponible insuffisant/);
  assert.throws(() => ordre(sim, 1, a1, s1, { ville: 'paris', produit: 'meubles', sens: 'achat', prix: 10_000_000, qte: 10 }), /Argent disponible insuffisant/);
  // Un ordre doit partir d'un lieu de la même ville.
  assert.throws(() => ordre(sim, 1, a1, s1, { ville: 'lyon', produit: 'pain', sens: 'achat', prix: 300, qte: 1 }), /pas à Lyon/);
  // ... et d'un lieu qui appartient à l'entreprise.
  assert.throws(() => ordre(sim, 1, a1, { id: 's2' }, { ville: 'paris', produit: 'pain', sens: 'achat', prix: 300, qte: 1 }), /Lieu inconnu/);
});

test("l'annulation libère tout ce qui était bloqué", () => {
  const { sim, a1, s1 } = monde();
  const r1 = ordre(sim, 1, a1, s1, { ville: 'paris', produit: 'pain', sens: 'achat', prix: 300, qte: 100 });
  const r2 = ordre(sim, 1, a1, s1, { ville: 'paris', produit: 'cereales', sens: 'vente', prix: 5000, qte: 15 });
  const placeAvant = s1.reserve.m3;
  assert.ok(placeAvant > 0, "l'achat réserve de la place dans le lieu");
  sim.annulerOrdreJoueur(1, r1.ordre);
  sim.annulerOrdreJoueur(1, r2.ordre);
  assert.equal(a1.argentEngage, 0);
  assert.ok(Math.abs(s1.reserve.m3) < 1e-9, 'la place réservée est libérée');
  assert.equal(lieux.disponible(s1, 'cereales'), 20);
  assert.deepEqual(Object.keys(a1.ordres), []);
  assert.throws(() => sim.annulerOrdreJoueur(1, r1.ordre), /introuvable/);
});

test('un échange entre joueurs : prix du premier arrivé, taxe des deux côtés, argent conservé', () => {
  const { sim, a1, s1, a2, s2 } = monde();
  const masseAvant = argent.masseMonetaire(sim.etat);
  const taxesAvant = sim.etat.flux.totaux.taxe_transactions;
  // Alice vend 10 q de céréales à 20 € ; Bob achète à 25 € max → échange à 20 €.
  ordre(sim, 1, a1, s1, { ville: 'paris', produit: 'cereales', sens: 'vente', prix: 2000, qte: 10 });
  const argentA = a1.argent;
  const argentB = a2.argent;
  const r = ordre(sim, 2, a2, s2, { ville: 'paris', produit: 'cereales', sens: 'achat', prix: 2500, qte: 10 });
  assert.equal(r.echanges.length, 1);
  assert.equal(r.echanges[0].prix, 20);
  const taxe = Math.round(20000 * 0.003); // 60 centimes
  assert.equal(a2.argent, argentB - 20000 - taxe);
  assert.equal(a1.argent, argentA + 20000 - taxe);
  assert.equal(a2.argentEngage, 0, 'la réservation est entièrement libérée');
  // La marchandise a physiquement changé de lieu : de la réserve d'Alice à celle de Bob.
  assert.equal(lieux.stock(s2, 'cereales'), 30);
  assert.equal(lieux.stock(s1, 'cereales'), 10);
  assert.equal(sim.etat.flux.totaux.taxe_transactions - taxesAvant, 2 * taxe);
  // Seules les taxes ont détruit de l'argent, et le grand livre le sait.
  assert.equal(argent.masseMonetaire(sim.etat), masseAvant - 2 * taxe);
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat));
  // Chaque entreprise a sa comptabilité, qui retombe sur sa trésorerie au centime près.
  assert.equal(compta.tresorerieTheorique(a1), a1.argent);
  assert.equal(compta.tresorerieTheorique(a2), a2.argent);
  // L'échange est mémorisé pour l'historique des joueurs.
  assert.equal(sim.aEcrire.echangesJoueurs.length, 2);
});

test("on ne peut pas croiser ses propres ordres", () => {
  const { sim, a1, s1 } = monde();
  ordre(sim, 1, a1, s1, { ville: 'paris', produit: 'cereales', sens: 'vente', prix: 2000, qte: 5 });
  assert.throws(() => ordre(sim, 1, a1, s1, { ville: 'paris', produit: 'cereales', sens: 'achat', prix: 2100, qte: 5 }), /propres ordres/);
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
  const { ent, site } = entrepriseTest(sim, 1, { ville: 'paris', stocks: { pain: [50, 150] }, t: sim.etat.dernierPas });
  const meilleur = sim.etat.marches['paris|pain'].achats[0];
  assert.ok(meilleur, 'les habitants ont des ordres d\'achat ouverts');
  const r = sim.passerOrdreJoueur(1, { entreprise: ent.id, lieu: site.id, ville: 'paris', produit: 'pain', sens: 'vente', prix: 1, qte: 5 }, sim.etat.dernierPas);
  assert.ok(r.echanges.length >= 1);
  assert.equal(r.echanges[0].prix, meilleur.prix / 100, "le prix est celui de l'acheteur qui attendait");
});

test("depuis P2, un joueur ne passe plus d'ordre en son nom propre", () => {
  const { sim } = monde();
  const j = sim.agentJoueur(1);
  assert.throws(() => ordres.placerOrdre(sim.contexte(T0), j, { ville: 'paris', produit: 'pain', sens: 'achat', prix: 300, qte: 1 }), /au nom d'une entreprise/);
});
