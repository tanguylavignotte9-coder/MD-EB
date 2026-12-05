'use strict';
// Tests du jalon P5 : sociétés PNJ (chantiers, fermeture, reprise), emplacements réservés aux joueurs,
// usure et entretien (joueurs et PNJ), sécurité d'approvisionnement.
// (Flottes PNJ, réseau électrique et tempéraments : p5-reseau-flottes.test.js.)
// Chaque test avance le monde de quelques jours seulement (monde complet : ~1,5 s par jour simulé).
const test = require('node:test');
const assert = require('node:assert/strict');
const { Simulation } = require('../server/moteur/simulation');
const argent = require('../server/moteur/argent');
const matiere = require('../server/moteur/matiere');
const societes = require('../server/moteur/societes');
const usure = require('../server/moteur/usure');
const { regles: chargerRegles, T0, JOUR } = require('./aide');

const R = chargerRegles();
const avancer = (sim, ms) => sim.avancerJusqua(sim.etat.dernierPas + ms, { tailleLot: 1e9 });
const monde = () => new Simulation(chargerRegles(), null, { t0: T0 });
const ctxDe = (sim) => sim.contexte(sim.etat.dernierPas);
const conserve = (sim) => {
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat), 'argent conservé');
  assert.deepEqual(matiere.ecarts(sim.etat, sim.regles), [], 'matière conservée');
};

test('P5 — un projet PNJ : pénurie durable → chantier → matériaux livrés → site en service (rien créé de rien)', () => {
  const sim = monde();
  avancer(sim, 2 * JOUR);
  const ctx = ctxDe(sim);
  const nAvant = Object.keys(sim.etat.agents).length;
  // Une pénurie durable de sable : toutes les sociétés éligibles peuvent investir.
  sim.etat.tension.sable = { j: 99, ratio: 1.6, sat: 0.6 };
  societes.investir(ctx);
  const nouveaux = Object.values(sim.etat.agents).filter((a) => a.type === 'pnj' && a.statut === 'chantier');
  assert.equal(nouveaux.length, 1, 'un chantier est lancé');
  const a = nouveaux[0];
  assert.equal(a.projet.genre, 'nouveau');
  assert.ok(Object.keys(a.projet.materiaux).length > 0, 'des matériaux à livrer');
  assert.equal(Object.values(a.stocks[a.ville]).reduce((x, y) => x + y, 0), 0, 'aucun stock créé de rien');
  assert.equal(Object.keys(sim.etat.agents).length, nAvant + 1);
  assert.ok(sim.etat.defsDyn[a.id], 'la définition dynamique est conservée dans l\'état');
  conserve(sim);
  // Les matériaux sont achetés au marché, puis les travaux durent leur temps ; au bout de quelques jours le site produit.
  avancer(sim, 6 * JOUR);
  assert.equal(a.statut, 'actif', `le site est en service (statut ${a.statut})`);
  assert.ok(a.projetsFaits >= 1);
  conserve(sim);
});

test('P5 — emplacements : une réserve est gardée aux joueurs, un PNJ ne peut pas la prendre', () => {
  const sim = monde();
  const reserve = R.parametres.pnj.reserveJoueursParTaille;
  const ville = 'paris';
  const taille = 'local';
  const z = sim.etat.zones[ville][taille];
  z.pris = z.total; // la zone industrielle est pleine
  const libres = () => Object.values(sim.etat.emplacements).filter((e) => e.ville === ville && e.taille === taille && !e.ent);
  assert.ok(libres().length > reserve, 'il y a plus de places libres que la réserve');
  assert.equal(societes.zoneDisponible(sim.etat, sim.regles, ville, taille), true, 'au-delà de la réserve, un PNJ peut convertir une place');
  // On occupe des places jusqu'à ne laisser que la réserve.
  const ent = 'e:900';
  for (const e of libres().slice(0, libres().length - reserve)) e.ent = ent;
  assert.equal(libres().length, reserve);
  assert.equal(societes.zoneDisponible(sim.etat, sim.regles, ville, taille), false, 'la réserve est intouchable');
});

test('P5 — usure : un site s\'use plus vite à plein régime, le rendement baisse au-delà du seuil, l\'entretien consomme des matériaux et paie des habitants', () => {
  const U = R.parametres.usure;
  const type = R.siteParId.boulangerie;
  assert.ok(usure.usureParJour(R, type, 1) > usure.usureParJour(R, type, 0.2), 'plus actif, plus usé');
  assert.equal(usure.rendement(R, U.seuilGene), 1);
  assert.ok(usure.rendement(R, 0.7) < 1 && usure.rendement(R, 0.7) > U.rendementMin);
  assert.equal(usure.rendement(R, 1), 0);
  const besoin = usure.besoins(R, type, 0.25);
  assert.ok(Object.keys(besoin.materiaux).length > 0 && besoin.cout > 0);
  // Côté PNJ, sur un site réel : usé à 40 %, il s'entretient en achetant ses matériaux.
  const sim = monde();
  avancer(sim, 1 * JOUR);
  const a = sim.etat.agents['pnj:paris:boulangerie'];
  a.usure = 0.4;
  const pop = sim.etat.agents['pop:paris'];
  const avant = { usure: a.usure, entretiens: a.entretiens || 0, pop: pop.argent };
  avancer(sim, 3 * JOUR);
  assert.ok((a.entretiens || 0) > avant.entretiens, 'un entretien a eu lieu');
  assert.ok(a.usure < avant.usure, `l'usure a baissé (${avant.usure} → ${a.usure})`);
  conserve(sim);
});

test('P5 — usure d\'un site de joueur : entretien manuel, matériaux consommés, main-d\'œuvre versée aux habitants', () => {
  const sim = monde();
  const { entrepriseTest } = require('./aide');
  const { ent, site } = entrepriseTest(sim, 1, { ville: 'paris', type: 'boulangerie', capital: 9000000 });
  const lieux = require('../server/moteur/lieux');
  site.usure = 0.5;
  const type = R.siteParId.boulangerie;
  const besoin = usure.besoins(R, type, R.parametres.usure.partEntretien);
  for (const [p, q] of Object.entries(besoin.materiaux)) lieux.ajouter(site, p, q, q * 100);
  const pop = sim.etat.agents['pop:paris'];
  const popAvant = pop.argent;
  const r = sim.action(1, 'entretenirSite', { site: site.id }, sim.etat.dernierPas);
  assert.ok(r);
  assert.ok(site.usure < 0.5, 'usure réduite');
  assert.ok(pop.argent > popAvant, 'la main-d\'œuvre est versée aux habitants');
  for (const p of Object.keys(besoin.materiaux)) assert.ok(lieux.disponible(site, p) < besoin.materiaux[p] + 1, 'matériaux consommés');
  // Sans matériaux : refus lisible.
  site.usure = 0.6;
  for (const p of Object.keys(besoin.materiaux)) { const d = lieux.disponible(site, p); if (d > 0) lieux.retirer(site, p, d); }
  assert.throws(() => sim.action(1, 'entretenirSite', { site: site.id }, sim.etat.dernierPas), /mat/i);
  void ent;
});

test('P5 — faillite et reprise : un site fermé est liquidé, proposé d\'occasion, puis repris (la caisse est rendue aux habitants, sans création d\'argent)', () => {
  const sim = monde();
  avancer(sim, 2 * JOUR);
  const ctx = ctxDe(sim);
  // On ferme un site dont le produit a d'autres producteurs, dans une société à un seul site : elle fera faillite.
  const ids = R.etablissements.map((d) => d.id);
  const candidat = ids.map((id) => sim.etat.agents[id]).sort((x, y) => R.pnjParId[x.id].k - R.pnjParId[y.id].k).find((a) => {
    const soc = sim.etat.societes.liste[a.societe];
    return soc && soc.sites.length === 1 && !soc.transport && R.etablissements.filter((d) => d.produit === a.produit).length >= 3 && a.produit !== 'electricite';
  });
  assert.ok(candidat, 'un site à fermer');
  const soc = sim.etat.societes.liste[candidat.societe];
  const def = R.pnjParId[candidat.id];
  societes.fermerSite(ctx, candidat, def, 'pertes répétées');
  assert.equal(candidat.statut, 'liquidation');
  // Liquidation du stock, puis mise en vente d'occasion.
  avancer(sim, (R.parametres.pnj.liquidationJours + 2) * JOUR);
  assert.ok(['abandonne', 'actif'].includes(candidat.statut), `statut ${candidat.statut}`);
  conserve(sim);
  if (candidat.statut === 'abandonne') {
    const offre = sim.etat.cessions.offres.find((o) => o.genre === 'site-pnj' && o.bien === candidat.id);
    assert.ok(offre, 'le site est proposé d\'occasion');
    // Une autre société le reprend.
    const riche = (x) => sim.etat.agents[`pop:${x.ville}`].argent;
    const repreneur = Object.values(sim.etat.societes.liste).filter((x) => x.statut === 'active' && !x.transport && x.id !== soc.id).sort((x, y) => riche(y) - riche(x))[0];
    const pop = sim.etat.agents[`pop:${repreneur.ville}`];
    const dispo = Math.floor(sim.etat.agents[`pop:${repreneur.ville}`].argent * R.parametres.pnj.partEpargneMax);
    assert.equal(societes.reprendreSite(ctxDe(sim), candidat, def, repreneur), true, `repris (prix ${candidat.prixOccasion}, budget ${dispo})`);
    assert.equal(candidat.statut, 'actif');
    assert.equal(candidat.societe, repreneur.id);
    assert.ok(pop.argent >= 0);
    assert.equal(soc.statut, 'faillite', 'l\'ancienne société, sans site, est en faillite');
    conserve(sim);
  }
});

test('P5 — sécurité d\'approvisionnement : quand les producteurs d\'un produit ferment, un négociant-importateur ou des investisseurs prennent le relais (le produit reste disponible)', () => {
  const sim = monde();
  avancer(sim, 2 * JOUR);
  const produit = 'farine';
  const producteurs = R.etablissements.filter((d) => d.produit === produit).map((d) => sim.etat.agents[d.id]);
  assert.ok(producteurs.length >= 2);
  // La filière s'effondre : tous les moulins ferment (le dernier, lui, est renfloué par des investisseurs — jamais de trou d'un coup) et s'usent à l'arrêt.
  const ctx = ctxDe(sim);
  for (const a of producteurs) societes.fermerSite(ctx, a, R.pnjParId[a.id], 'effondrement de la filière');
  for (const a of producteurs) if (a.statut === 'actif') a.usure = 1;
  avancer(sim, 6 * JOUR);
  const vendeurs = Object.values(sim.etat.agents).filter((a) => a.type === 'pnj' && a.statut !== 'abandonne' && a.id !== undefined
    && ((a.produit === produit && a.statut === 'actif') || (a.genre === 'negociant' && (a.stocks[a.ville] || {})[produit] > 0)));
  assert.ok(vendeurs.length > 0, 'quelqu\'un vend encore de la farine');
  const sat = R.villes.map((v) => sim.etat.agents[`pop:${v.id}`].satisfaction.pain).reduce((x, y) => x + y, 0) / R.villes.length;
  assert.ok(sat > 0.5, `le pain reste disponible (${(sat * 100).toFixed(0)} %)`);
  conserve(sim);
});
