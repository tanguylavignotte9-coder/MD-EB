'use strict';
/*
 * Banc d'équilibrage (P6) — tests en TOUT PETIT format (1 à 3 jours, 1 ou 2 graines, sans robots
 * le plus souvent) : on vérifie la mécanique du banc, jamais l'équilibrage lui-même.
 * Les rapports sont écrits dans un dossier temporaire (jamais dans equilibrage/rapports/).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const cfg = require('../server/banc/config');
const { preparerRegles } = require('../server/banc/monde');
const { etiqueter, zone, referencePropre } = require('../server/banc/etiquetage');
const { evaluer } = require('../server/banc/analyse');
const { comparer, comparaisonMarkdown } = require('../server/banc/comparaison');
const { empreinteRegles } = require('../server/banc/empreinte');
const { lancerPassage, listerPassages } = require('../server/banc/orchestrateur');
const { creerServeur } = require('../server/banc/serveur');
const { chargerRegles } = require('../server/regles');

const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'mdeb-banc-'));
test.after(() => fs.rmSync(racine, { recursive: true, force: true }));

// Un tout petit passage : 2 jours, 1 graine, pénurie de carburant cochée + la même isolée au jour 1.
const PETIT = {
  nom: 'test petit', jours: 3, grainesListe: [1], coeurs: 2,
  evenements: { mode: 'coches', types: ['penurie-carburant'], frequence: 1, isoles: true, isolesJour: 1, isolesVille: 'marseille' },
  robots: { mode: 'aucun' },
};

const reglesAvant = empreinteRegles();
let serie = null; // résultat du passage en série, partagé par plusieurs tests

test('banc : validation de la configuration (erreurs, avertissements, scénarios)', () => {
  const ok = cfg.valider(PETIT);
  assert.ok(ok.ok, ok.erreurs.join(' '));
  assert.deepStrictEqual(ok.scenarios.map((s) => s.id), ['principal', 'isole-penurie-carburant']);
  assert.strictEqual(ok.simulations.length, 2);
  assert.ok(ok.avertissements.some((a) => a.includes('30 jours')));
  assert.ok(ok.estimation.secondes >= 0);
  assert.strictEqual(ok.scenarios[1].mecanismes.evenements, true, 'un scénario isolé a bien un événement');

  const ko = cfg.valider({ jours: 0, dateDepart: '2026-13-40', evenements: { mode: 'coches', types: ['inconnu'] }, reglagesEssai: { 'monde.graine': 3, 'argent.taxeTransaction': 0.9, 'nexiste.pas': 1, 'serveur.port': 80 } });
  assert.strictEqual(ko.ok, false);
  const txt = ko.erreurs.join('\n');
  for (const attendu of ['Durée', 'Date de départ', 'type inconnu', 'graine du monde', 'argent.taxeTransaction', 'nexiste.pas', 'serveur.port']) assert.ok(txt.includes(attendu), `erreur attendue : ${attendu}\n${txt}`);

  const bal = cfg.valider({ ...PETIT, evenements: { mode: 'aucun' }, balayage: { chemin: 'negoce.margeOuverture', valeurs: [0.1, 0.3] }, scenarios: { sansCongestion: true } });
  assert.ok(bal.ok, bal.erreurs.join(' '));
  assert.deepStrictEqual(bal.scenarios.map((s) => s.id), ['balayage-0.1', 'balayage-0.3', 'sans-congestion']);
  assert.ok(cfg.valider({ robots: { mode: 'grille', metiers: ['producteur'], villes: cfg.DEFAUT.robots.villes, parCase: 5 } }).erreurs.some((e) => e.includes('trop')));
});

test('banc : réglages d\'essai et mécanismes appliqués sans modifier regles/', () => {
  const v = cfg.valider({ ...PETIT, evenements: { mode: 'coches', types: ['penurie-carburant'] }, reglagesEssai: { 'negoce.margeOuverture': 0.35 }, monde: { congestion: false } });
  assert.ok(v.ok, v.erreurs.join(' '));
  const { regles, reglagesAppliques } = preparerRegles(v.scenarios[0], 1);
  assert.strictEqual(regles.parametres.negoce.margeOuverture, 0.35);
  assert.strictEqual(reglagesAppliques['negoce.margeOuverture'], 0.35);
  for (const e of regles.evenements) assert.strictEqual(e.probaJour > 0, e.id === 'penurie-carburant', e.id);
  assert.ok(regles.lignes.every((l) => l.capaciteMW === 1e9));
  // Le fichier n'a pas bougé et les règles du jeu restent celles du fichier.
  assert.strictEqual(empreinteRegles().global, reglesAvant.global);
  assert.notStrictEqual(chargerRegles().parametres.negoce.margeOuverture, 0.35);
  // Mode « aucun » : fréquence 0 ; sans nouvelles entreprises de négoce ni concurrents : 0.
  const v2 = cfg.valider({ ...PETIT, evenements: { mode: 'aucun' }, monde: { negoce: false, concurrents: false } });
  const r2 = preparerRegles(v2.scenarios[0], 1).regles;
  assert.strictEqual(r2.parametres.evenements.frequence, 0);
  assert.strictEqual(r2.parametres.negoce.ouverturesMaxParJour, 0);
  assert.strictEqual(r2.parametres.concurrents.max, 0);
});

test('banc : étiquetage hors / direct / indirect / récupération', () => {
  const R = chargerRegles();
  const P = { profondeurAval: 2, rayonKm: 250, amont: false, joursRecuperation: 3 };
  const J = 86400000;
  const debuts = [0]; for (let d = 1; d <= 11; d++) debuts.push(d * J); // jours 1..10, fin = 11 J
  const modele = R.evenements.find((e) => e.id === 'penurie-carburant');
  const ev = { id: 'e1', type: modele.id, villes: ['marseille'], effets: modele.effets, debutT: 2 * J, finT: 4 * J };
  const lab = etiqueter(R, [ev], debuts, P);
  const z = zone(R, ev, P);
  assert.ok(z.produitsDirects.includes('carburant'));
  assert.strictEqual(lab.etiquette('marseille|carburant', 1).etiquette, 'hors');
  assert.strictEqual(lab.etiquette('marseille|carburant', 2).etiquette, 'direct');
  assert.deepStrictEqual(lab.etiquette('marseille|carburant', 3).evenements, ['e1']);
  assert.strictEqual(lab.etiquette('marseille|carburant', 4).etiquette, 'recuperation');
  assert.strictEqual(lab.etiquette('marseille|carburant', 6).etiquette, 'recuperation');
  assert.strictEqual(lab.etiquette('marseille|carburant', 7).etiquette, 'hors');
  const voisine = R.villes.find((v) => v.id !== 'marseille' && R.distances.marseille[v.id] <= 250);
  if (voisine) assert.strictEqual(lab.etiquette(`${voisine.id}|carburant`, 2).etiquette, 'indirect');
  const loin = R.villes.find((v) => R.distances.marseille[v.id] > 600);
  assert.strictEqual(lab.etiquette(`${loin.id}|carburant`, 2).etiquette, 'hors');
});

test('banc : niveau normal d\'un marché = derniers jours sans aucun événement (tour 3)', () => {
  // Cas du tour 2 : béton à Grenoble, prix de départ 91 €, gonflé à 156 € par un boom immobilier
  // juste avant une grève des transports ; après la grève, il revient à 94 € et était jugé « jamais revenu ».
  const R = chargerRegles();
  const J = 86400000;
  const N = 40;
  const debuts = [0]; for (let d = 1; d <= N + 1; d++) debuts.push(d * J);
  const boom = R.evenements.find((e) => e.id === 'boom-immobilier');
  const greve = R.evenements.find((e) => e.id === 'greve-transports');
  const evs = [
    { id: 'boom', type: boom.id, villes: ['grenoble'], effets: boom.effets, debutT: 10 * J, finT: 20 * J },
    { id: 'greve', type: greve.id, villes: [], effets: greve.effets, debutT: 20 * J, finT: 25 * J },
  ];
  const P = { profondeurAval: 2, rayonKm: 250, amont: false, joursRecuperation: 3 };
  const lab = etiqueter(R, evs, debuts, P);
  const prix = (d) => (d >= 10 && d < 20 ? 156 : 91 + (d > 25 ? 3 : 0));
  const cle = 'grenoble|beton';
  const ref = referencePropre(prix, (d) => !lab.influence(cle, d), lab.jours.greve[0]);
  assert.strictEqual(ref.niveau, 91); // pas 156 : les jours du boom sont exclus
  assert.ok(Math.abs(94 / ref.niveau - 1) <= 0.15); // 94 € est donc revenu à la normale
  // L'ancienne référence (7 jours avant) aurait pris 156.
  assert.ok(lab.influence(cle, 15) && !lab.influence(cle, 5) && !lab.influence(cle, 30));
  assert.ok(lab.autreEnCours(cle, 21, 'boom') && !lab.autreEnCours(cle, 21, 'greve'));
  // Aucun jour propre : null (l'appelant prend le prix de départ).
  assert.strictEqual(referencePropre(prix, () => false, 20), null);
});

test('banc : un événement électrique local touche l\'électricité de toutes les villes (réseau maillé)', () => {
  // Tour d'équilibrage n° 2 : un arrêt de centrale au Havre provoque un délestage à Limoges, Brest, Nice ;
  // ces jours-là ne doivent pas être comptés « hors événement ».
  const R = chargerRegles();
  const J = 86400000;
  const debuts = [0]; for (let d = 1; d <= 6; d++) debuts.push(d * J);
  const modele = R.evenements.find((e) => e.id === 'arret-centrale');
  const ev = { id: 'e1', type: modele.id, villes: ['le-havre'], effets: modele.effets, debutT: 2 * J, finT: 3 * J };
  const avec = etiqueter(R, [ev], debuts, { profondeurAval: 2, rayonKm: 250, amont: false, joursRecuperation: 1, electriciteNationale: true });
  assert.strictEqual(avec.etiquette('le-havre|electricite', 2).etiquette, 'direct');
  assert.strictEqual(avec.etiquette('limoges|electricite', 2).etiquette, 'indirect');
  assert.strictEqual(avec.etiquette('nice|electricite', 3).etiquette, 'recuperation');
  const sans = etiqueter(R, [ev], debuts, { profondeurAval: 2, rayonKm: 250, amont: false, joursRecuperation: 1, electriciteNationale: false });
  assert.strictEqual(sans.etiquette('limoges|electricite', 2).etiquette, 'hors');
});

test('banc : passage en série — événements respectés, objectifs, rapport', async () => {
  const p = lancerPassage(PETIT, { serie: true, racine, comparerAvec: null });
  serie = await p.promesse;
  assert.strictEqual(serie.statut, 'termine');
  const d = serie.donnees;
  assert.ok(d.conservation.ok, d.conservation.detail);
  const sims = Object.fromEntries(d.simulationsDetail.map((s) => [s.scenario, s]));
  // Monde principal : seuls les types cochés peuvent survenir ; scénario isolé : l'événement injecté.
  assert.ok(sims.principal.evenements.every((e) => e.type === 'penurie-carburant'));
  assert.ok(sims['isole-penurie-carburant'].evenements.some((e) => e.type === 'penurie-carburant' && e.villes.includes('marseille')));
  // Objectifs : non évalués quand cela n'a pas de sens (pas de robots, durée trop courte), avec la raison.
  const ob = (id) => d.objectifs.find((o) => o.id === id && o.scenario === 'principal');
  assert.strictEqual(ob('conservation').statut, 'atteint');
  assert.strictEqual(ob('metiers.rendement').statut, 'non évalué');
  assert.match(ob('metiers.rendement').raison, /robots/);
  assert.strictEqual(ob('masse.derive').statut, 'non évalué');
  assert.strictEqual(ob('masse.saisonnalite').statut, 'non évalué');
  assert.ok(['atteint', 'non atteint'].includes(ob('essentiels.horsEvenement').statut));
  // Rapport : empreinte, objectifs, taille raisonnable.
  const md = fs.readFileSync(path.join(serie.dossier, 'RAPPORT.md'), 'utf8');
  assert.ok(md.includes('Empreinte du passage') && md.includes('Objectifs'));
  assert.ok(Buffer.byteLength(md) < 100 * 1024);
  assert.ok(fs.existsSync(path.join(serie.dossier, 'donnees.json')) && fs.existsSync(path.join(serie.dossier, 'config.json')));
  assert.strictEqual(listerPassages(racine)[0].statut, 'termine');
});

test('banc : calcul d\'un objectif (seuil franchi ou non)', () => {
  const R = chargerRegles();
  const runs = serie.donnees.simulationsDetail.filter((s) => s.scenario === 'principal');
  const scen = { id: 'principal', mecanismes: { evenements: true, robots: false, saisons: true, concurrents: true, negoce: true, congestion: true } };
  const base = { id: 'essentiels.horsEvenement', nom: 'test', decision: 'pire', jourMin: 0, pire: true };
  assert.strictEqual(evaluer({ ...base, moyenneMin: 0 }, scen, runs, R).statut, 'atteint');
  const ko = evaluer({ ...base, moyenneMin: 1.01, jourMin: 1.01 }, scen, runs, R);
  assert.strictEqual(ko.statut, 'non atteint');
  assert.ok(ko.problemes.length > 0 && ko.problemes[0].diagnostic !== undefined);
  assert.strictEqual(evaluer({ id: 'metiers.ecart', nom: 'x', exige: ['robots'] }, scen, runs, R).statut, 'non évalué');
});

test('banc : déterminisme — parallèle et série donnent le même monde, bit pour bit', async () => {
  const p = lancerPassage(PETIT, { racine, comparerAvec: null });
  const par = await p.promesse;
  assert.strictEqual(par.statut, 'termine');
  const emp = (r) => Object.fromEntries(r.donnees.simulationsDetail.map((s) => [s.id, s.empreinteEtatFinal]));
  assert.deepStrictEqual(emp(par), emp(serie));
  assert.strictEqual(Object.keys(emp(par)).length, 2);
});

test('banc : comparaison de deux passages', () => {
  const a = serie.donnees;
  const b = JSON.parse(JSON.stringify(a));
  b.passage.id = 'ancien'; b.passage.nom = 'ancien';
  b.passage.config.reglagesEssai = { 'negoce.margeOuverture': 0.1 };
  const o = b.objectifs.find((x) => x.statut === 'atteint');
  o.statut = 'non atteint';
  b.problemes.push({ objectif: 'x', scenario: 'principal', type: 'prix', titre: 'Problème disparu', lieux: { villes: [], produits: [] } });
  const c = comparer(a, b);
  assert.strictEqual(c.comparable, true);
  assert.deepStrictEqual(c.regles, []);
  assert.strictEqual(c.essais[0].cle, 'reglagesEssai.negoce.margeOuverture');
  assert.strictEqual(c.objectifs.find((x) => x.id === o.id && x.scenario === o.scenario).sens, 'amélioré');
  assert.ok(c.problemes.resolus.includes('Problème disparu'));
  b.passage.config.jours = 365;
  const c2 = comparer(a, b);
  assert.strictEqual(c2.comparable, false);
  assert.match(comparaisonMarkdown(c2), /trop différentes/);
});

test('banc : arrêt propre (parallèle et série)', async () => {
  const cfgLong = { nom: 'arret', jours: 30, grainesListe: [1, 2], coeurs: 2, evenements: { mode: 'aucun' }, robots: { mode: 'aucun' } };
  let p = null;
  p = lancerPassage(cfgLong, { racine, comparerAvec: null, surEvenement: (ev) => { if (ev.type === 'progres') p.arreter(); } });
  const r = await p.promesse;
  assert.strictEqual(r.statut, 'arrete');
  assert.ok(p.etat().simulations.every((s) => s.statut !== 'en cours'));
  assert.match(fs.readFileSync(path.join(r.dossier, 'RAPPORT.md'), 'utf8'), /arrêté/);
  let n = 0;
  const s = await lancerPassage({ ...cfgLong, grainesListe: [1] }, { serie: true, racine, comparerAvec: null, doitArreter: () => ++n > 30 }).promesse;
  assert.strictEqual(s.statut, 'arrete');
});

test('banc : une non-conservation provoquée est détectée et signalée en rouge', async () => {
  const r = await lancerPassage({ nom: 'bug', jours: 2, grainesListe: [1], evenements: { mode: 'aucun' }, robots: { mode: 'aucun' } }, { serie: true, racine, comparerAvec: null, provoquerNonConservation: 1 }).promesse;
  assert.strictEqual(r.donnees.conservation.ok, false);
  assert.strictEqual(r.donnees.objectifs.find((o) => o.id === 'conservation').statut, 'non atteint');
  const md = fs.readFileSync(path.join(r.dossier, 'RAPPORT.md'), 'utf8');
  assert.ok(md.indexOf('NON-CONSERVATION') > -1 && md.indexOf('NON-CONSERVATION') < md.indexOf('## '));
  assert.strictEqual(empreinteRegles().global, reglesAvant.global); // et regles/ n'a toujours pas bougé
});

test('banc : le serveur de l\'interface refuse les hôtes étrangers et les actions sans en-tête', async () => {
  const s = creerServeur({ port: 0, racine, portJeu: 1 });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const port = s.address().port;
  const req = (opts, corps) => new Promise((ok, ko) => {
    const r = http.request({ host: '127.0.0.1', port, ...opts }, (res) => { res.resume(); ok(res.statusCode); });
    r.on('error', ko); r.end(corps);
  });
  try {
    // Le serveur ne connaît son port qu'à la création : port 0 → l'hôte attendu est « 127.0.0.1:0 », tout est refusé.
    assert.strictEqual(await req({ path: '/api/passages', headers: { Host: `127.0.0.1:${port}` } }), 403);
  } finally { s.close(); }
  const s2 = creerServeur({ port, racine, portJeu: 1 });
  await new Promise((ok) => s2.listen(port, '127.0.0.1', ok));
  try {
    assert.strictEqual(await req({ path: '/api/passages', headers: { Host: 'exemple.com' } }), 403);
    assert.strictEqual(await req({ path: '/api/passages', headers: { Host: `127.0.0.1:${port}` } }), 200);
    assert.strictEqual(await req({ path: '/api/arreter', method: 'POST', headers: { Host: `127.0.0.1:${port}` } }, '{}'), 403);
    assert.strictEqual(await req({ path: '/api/arreter', method: 'POST', headers: { Host: `localhost:${port}`, 'X-Banc': '1' } }, '{}'), 200);
    assert.strictEqual(await req({ path: '/api/passage?id=../../data', headers: { Host: `127.0.0.1:${port}` } }), 400);
  } finally { s2.close(); s2.closeAllConnections(); }
});
