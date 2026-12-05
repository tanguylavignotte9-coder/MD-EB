'use strict';
// Tests du jalon P5 : flottes PNJ, réseau électrique (congestion, panne), tempéraments des sociétés PNJ.
// Chaque test avance le monde de quelques jours seulement (monde complet : ~1,5 s par jour simulé).
const test = require('node:test');
const assert = require('node:assert/strict');
const { Simulation } = require('../server/moteur/simulation');
const argent = require('../server/moteur/argent');
const matiere = require('../server/moteur/matiere');
const societes = require('../server/moteur/societes');
const reseau = require('../server/moteur/reseau');
const { regles: chargerRegles, T0, JOUR, HEURE } = require('./aide');

const R = chargerRegles();
const avancer = (sim, ms) => sim.avancerJusqua(sim.etat.dernierPas + ms, { tailleLot: 1e9 });
const monde = () => new Simulation(chargerRegles(), null, { t0: T0 });
const ctxDe = (sim) => sim.contexte(sim.etat.dernierPas);
const conserve = (sim) => {
  assert.equal(argent.masseMonetaire(sim.etat), argent.soldeTheorique(sim.etat), 'argent conservé');
  assert.deepEqual(matiere.ecarts(sim.etat, sim.regles), [], 'matière conservée');
};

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
  // On rétablit : les prix se rapprochent. (Mesure à la même heure que la référence, minuit : aux heures
  // de pointe, les villes servies en dernier paient la centrale la plus chère même sans congestion.)
  lignes.forEach((l, i) => { sim.etat.reseau.lignes[l.id].cap = caps[i]; });
  avancer(sim, 2 * JOUR + 12 * HEURE);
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
