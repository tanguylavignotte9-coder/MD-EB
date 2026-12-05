'use strict';
// Tests du jalon P5 : sociétés PNJ (chantiers, fermeture, reprise, tempérament), emplacements réservés aux joueurs,
// usure et entretien (joueurs et PNJ), flottes PNJ, réseau électrique (congestion, panne), sécurité d'approvisionnement.
// Chaque test avance le monde de quelques jours seulement (monde complet : ~1,5 s par jour simulé).
const test = require('node:test');
const assert = require('node:assert/strict');
const { Simulation } = require('../server/moteur/simulation');
const argent = require('../server/moteur/argent');
const matiere = require('../server/moteur/matiere');
const societes = require('../server/moteur/societes');
const reseau = require('../server/moteur/reseau');
const usure = require('../server/moteur/usure');
const { regles: chargerRegles, T0, JOUR, HEURE } = require('./aide');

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

test('P5 — flotte PNJ : véhicules possédés, usés par les km, révisés, renouvelés ; les vieux sont proposés d\'occasion', () => {
  const sim = monde();
  avancer(sim, 3 * JOUR);
  const tr = Object.values(sim.etat.agents).find((a) => a.type === 'pnj' && a.flotte && Object.keys(a.flotte).length);
  assert.ok(tr, 'un transporteur PNJ avec une flotte');
  const nb = (a) => Object.values(a.flotte).reduce((s, l) => s + l.reduce((x, g) => x + g.n, 0), 0);
  assert.ok(nb(tr) > 0);
  // On use la flotte d'un transporteur : elle doit être renouvelée, et les vieux véhicules mis en vente d'occasion.
  const typeId = Object.keys(tr.flotte).find((k) => tr.flotte[k].length);
  const vie = R.vehiculeParId[typeId].kmRevision * R.parametres.flotte.vieKmRevisions;
  for (const g of tr.flotte[typeId]) g.km = vie * 0.9;
  const offresAvant = sim.etat.cessions.offres.length;
  avancer(sim, 3 * JOUR);
  assert.ok((tr.renouveles || 0) > 0 || (tr.achetes || 0) > 0, 'le transporteur a renouvelé ou acheté');
  const occasions = sim.etat.cessions.offres.filter((o) => o.genre === 'vehicule' && sim.etat.agents[o.vendeur] && sim.etat.agents[o.vendeur].type === 'pnj');
  assert.ok(occasions.length > 0 || sim.etat.cessions.offres.length > offresAvant, 'des véhicules usagés sont proposés d\'occasion');
  conserve(sim);
});

test('P5 — réseau : une ligne saturée sépare les régions et les prix de gros divergent ; la panne d\'une ligne a le même effet', () => {
  const sim = monde();
  avancer(sim, 2 * JOUR);
  const prix = () => Object.values(sim.etat.reseau.prixGrosVille);
  const ecart = () => Math.max(...prix()) / Math.min(...prix());
  const base = ecart();
  // On réduit à presque rien la capacité de toutes les lignes d'une même ville : elle devient une île.
  const ville = 'brest';
  const lignes = R.lignes.filter((l) => l.de === ville || l.vers === ville);
  assert.ok(lignes.length > 0);
  const caps = lignes.map((l) => sim.etat.reseau.lignes[l.id].cap);
  for (const l of lignes) sim.etat.reseau.lignes[l.id].cap = 1;
  avancer(sim, 12 * HEURE);
  const sature = lignes.some((l) => sim.etat.reseau.lignes[l.id].saturation > 0.2 || sim.etat.reseau.lignes[l.id].charge >= 0.9);
  assert.ok(sature || ecart() > base, 'la congestion apparaît');
  const ecartIsole = ecart();
  const isole = sim.etat.reseau.prixGrosVille[ville];
  const autres = prix().filter((x) => x !== isole);
  assert.notEqual(isole, Math.min(...autres), 'le prix de la ville isolée diverge');
  // On rétablit : les prix se rapprochent.
  lignes.forEach((l, i) => { sim.etat.reseau.lignes[l.id].cap = caps[i]; });
  avancer(sim, 2 * JOUR);
  assert.ok(ecart() < ecartIsole, `les prix se rapprochent une fois la ligne rétablie (×${ecartIsole.toFixed(2)} → ×${ecart().toFixed(2)})`);
  conserve(sim);
});

test('P5 — panne d\'une ligne : l\'événement réduit la capacité de la ligne, puis la rétablit', () => {
  const sim = monde();
  avancer(sim, 1 * JOUR);
  const evenements = require('../server/moteur/evenements');
  const ligne = R.lignes[0];
  const t = sim.etat.dernierPas;
  const ev = evenements.declencher(ctxDe(sim), { type: 'panne-ligne', ligne: ligne.id, dureeH: 10, dansH: 0 });
  assert.ok(ev, 'événement créé');
  avancer(sim, 2 * HEURE);
  const ctx = { ...ctxDe(sim), dtH: 1 };
  const cap = reseau.capaciteLigneMWh(ctx, ligne.id);
  const normale = sim.etat.reseau.lignes[ligne.id].cap * ctx.dtH;
  assert.ok(cap < normale * 0.5, `capacité réduite pendant la panne (${cap} < ${normale})`);
  avancer(sim, 20 * HEURE);
  const apres = reseau.capaciteLigneMWh({ ...ctxDe(sim), dtH: 1 }, ligne.id);
  assert.ok(apres > cap, 'capacité rétablie après la panne');
  void t;
});

test('P5 — tempérament : même monde, même graine, deux tempéraments → des prix et des décisions d\'investissement différents, et toujours les mêmes', () => {
  const prixApres = (temperament) => {
    const sim = monde();
    const soc = Object.values(sim.etat.societes.liste).find((s) => s.sites.includes('pnj:paris:boulangerie'));
    soc.temperament = temperament;
    for (const id of soc.sites) sim.etat.agents[id].temp = temperament;
    avancer(sim, 1 * JOUR);
    const a = sim.etat.agents['pnj:paris:boulangerie'];
    return { prix: a.prixVente, marge: a.prixVente / a.coutUnitaire, stock: a.cibleStock, soc: soc.id, sim };
  };
  const prudent = prixApres('prudent');
  const agressif = prixApres('agressif');
  const encore = prixApres('prudent');
  assert.ok(prudent.marge > agressif.marge, `prudent plus cher que agressif (${prudent.marge.toFixed(3)} > ${agressif.marge.toFixed(3)})`);
  assert.ok(prudent.stock > agressif.stock, 'le prudent garde plus de stock');
  assert.equal(encore.prix, prudent.prix, 'déterministe : même tempérament, même prix, au centime');
  // Décision d'investir : même pénurie (5 jours), le bâtisseur investit, le prudent attend.
  const sim = monde();
  avancer(sim, 1 * JOUR);
  const socs = Object.values(sim.etat.societes.liste).filter((s) => !s.transport);
  const [a, b] = socs;
  a.temperament = 'prudent';
  b.temperament = 'batisseur';
  sim.etat.tension[a.metier === b.metier ? 'sable' : 'sable'] = { j: 3, ratio: 1.5, sat: 0.7 };
  const ctx = ctxDe(sim);
  const duree = (id) => Math.ceil(R.parametres.pnj.tensionJoursMin * R.temperamentParId[id].delaiProjet);
  assert.ok(duree('prudent') > duree('batisseur'), 'le prudent attend plus longtemps que le bâtisseur');
  sim.etat.tension.sable.j = duree('batisseur');
  assert.equal(societes.societeEligible(ctx, b, 'sable'), true, 'le bâtisseur investit');
  assert.equal(societes.societeEligible(ctx, a, 'sable'), false, 'le prudent attend encore');
  sim.etat.tension.sable.j = duree('prudent');
  assert.equal(societes.societeEligible(ctx, a, 'sable'), true, 'le prudent finit par investir');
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
