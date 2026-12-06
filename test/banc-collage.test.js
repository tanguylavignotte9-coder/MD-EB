'use strict';
// Bloc de configuration du banc (« mdeb-banc ») : coller, copier, ligne de commande. Aucune simulation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const cfg = require('../server/banc/config');
const bloc = require('../server/banc/bloc');

const passages = [
  { id: '2026-12-01-0900-complet-test-1', nom: 'complet test 1', statut: 'termine', debut: 1 },
  { id: '2026-12-02-0900-complet-test-1', nom: 'complet test 1', statut: 'termine', debut: 2 },
  { id: '2026-12-03-0900-essai', nom: 'essai', statut: 'arrete', debut: 3 },
];

const exemple = () => ({
  'mdeb-banc': 1,
  nom: 'tour 1 - demarrage reseau pnj',
  note: 'Hypothèse : démarrage sain.',
  prereglage: 'complet',
  jours: 365,
  dateDepart: '2026-01-01',
  graines: [1, 2, 3, 4, 5],
  evenements: { mode: 'hasard', types: [], frequence: 1, isoles: false, isolesJour: 21, isolesVille: null },
  saisons: true,
  robots: { mode: 'grille', metiers: ['producteur', 'transporteur', 'speculateur-evenements'], villes: ['paris', 'lyon'], parCase: 1, filieres: [], vehicules: ['semi-remorque'] },
  mecanismes: { concurrents: true, negoce: true, congestion: true },
  scenarios: { sansEvenement: true, sansConcurrents: false, sansNegoce: false, sansCongestion: false },
  reglagesEssai: { 'negoce.margeOuverture': 0.1 },
  balayage: null,
  options: { mesurerBase: false },
  comparerAvec: 'complet test 1',
});

test('Bloc — un bloc valide remplit la configuration comme le formulaire', () => {
  const r = bloc.depuisBloc(`Voici le bloc :\n\`\`\`json\n${JSON.stringify(exemple(), null, 2)}\n\`\`\`\n`, { passages, coeurs: 3 });
  assert.equal(r.ok, true, r.erreurs.join(' ; '));
  // Ce qu'aurait donné le formulaire : le préréglage « complet », puis chaque champ réglé à la main.
  const pre = cfg.prereglages().find((p) => p.config.prereglage === 'complet').config;
  const main = cfg.fusionner(cfg.fusionner(cfg.DEFAUT, pre), {
    nom: 'tour 1 - demarrage reseau pnj', note: 'Hypothèse : démarrage sain.', jours: 365, dateDepart: '2026-01-01', grainesListe: [1, 2, 3, 4, 5], grainesNombre: 5,
    evenements: { mode: 'hasard', types: [], frequence: 1, isoles: false, isolesJour: 21, isolesVille: null }, saisons: true,
    robots: { mode: 'grille', metiers: ['producteur', 'transporteur', 'speculateur-evenements'], villes: ['paris', 'lyon'], parCase: 1, filieres: [], vehicules: ['semi-remorque'] },
    monde: { concurrents: true, negoce: true, congestion: true }, scenarios: { sansEvenement: true, sansConcurrents: false, sansNegoce: false, sansCongestion: false },
    reglagesEssai: { 'negoce.margeOuverture': 0.1 }, balayage: null, options: { mesurerBase: false }, coeurs: 3,
  });
  assert.deepEqual(cfg.valider(r.config).config, cfg.valider(main).config);
  assert.equal(r.config.coeurs, 3, 'sans « coeurs » dans le bloc, le réglage du PC est gardé');
  // Comparaison donnée par son nom : le plus récent passage terminé de ce nom.
  assert.equal(r.comparerAvec, '2026-12-02-0900-complet-test-1');
});

test('Bloc — refus clairs : clé inconnue, type faux, marqueur absent, valeur hors bornes, JSON cassé', () => {
  const refuse = (b, motif) => {
    const r = bloc.depuisBloc(typeof b === 'string' ? b : JSON.stringify(b), { passages });
    assert.equal(r.ok, false);
    assert.match(r.erreurs.join(' | '), motif);
  };
  refuse({ ...exemple(), grains: [1, 2] }, /Clé inconnue « grains »/);
  refuse({ ...exemple(), robots: { ...exemple().robots, ville: ['paris'] } }, /Clé inconnue « robots\.ville » dans « robots »/);
  refuse({ ...exemple(), jours: '365' }, /« jours » doit être un nombre/);
  const sans = exemple(); delete sans['mdeb-banc'];
  refuse(sans, /marqueur « "mdeb-banc": 1 » est absent/);
  refuse({ ...exemple(), 'mdeb-banc': 2 }, /Version de bloc « 2 » inconnue/);
  refuse({ ...exemple(), jours: 5000 }, /Durée/);
  refuse({ ...exemple(), reglagesEssai: { 'inconnu.valeur': 1 } }, /n'existe pas/);
  refuse({ ...exemple(), prereglage: 'geant' }, /Préréglage inconnu/);
  refuse('{ "mdeb-banc": 1, "jours": 30, }', /pas un JSON valide/);
  refuse('rien à coller', /Aucun bloc/);
});

test('Bloc — passage à comparer absent de ce PC : on le dit, le choix reste vide', () => {
  const r = bloc.depuisBloc({ ...exemple(), comparerAvec: 'jamais lancé' }, { passages });
  assert.equal(r.ok, true);
  assert.equal(r.comparerAvec, '');
  assert.match(r.messages[0], /« jamais lancé » n'existe pas sur ce PC.*laissé vide/);
  assert.equal(bloc.depuisBloc({ ...exemple(), comparerAvec: null }, { passages }).comparerAvec, null);
  assert.equal(bloc.depuisBloc({ ...exemple(), comparerAvec: 'precedent' }, { passages }).comparerAvec, 'precedent');
});

test('Bloc — copier puis coller ne perd rien (aller-retour), et le résumé dit ce qui change', () => {
  const r = bloc.depuisBloc(exemple(), { passages, coeurs: 0 });
  const texte = bloc.texteBloc(bloc.versBloc(r.config, { comparerAvec: r.comparerAvec, passages }));
  const r2 = bloc.depuisBloc(texte, { passages, coeurs: 0 });
  assert.equal(r2.ok, true, r2.erreurs.join(' ; '));
  assert.deepEqual(r2.config, r.config);
  assert.equal(r2.comparerAvec, r.comparerAvec);
  assert.deepEqual(JSON.parse(texte), { ...exemple(), comparerAvec: 'complet test 1' });
  // Une configuration sans préréglage, nombre de graines, balayage et événements isolés : idem.
  const autre = cfg.fusionner(cfg.DEFAUT, { nom: 'balayage negoce', grainesNombre: 2, balayage: { chemin: 'negoce.margeOuverture', valeurs: [0, 0.2] }, evenements: { mode: 'coches', types: ['penurie-carburant'], isoles: true, isolesJour: 20, isolesVille: 'paris' } });
  delete autre.coeurs;
  const r3 = bloc.depuisBloc(bloc.texteBloc(bloc.versBloc(autre, { comparerAvec: null })), { coeurs: 0 });
  assert.equal(r3.ok, true, r3.erreurs.join(' ; '));
  assert.deepEqual(cfg.valider(r3.config).config, cfg.valider({ ...autre, coeurs: 0 }).config);
  assert.equal(r3.comparerAvec, null);
  // Résumé des changements.
  const ch = bloc.changements(cfg.DEFAUT, r.config, { comparerAvant: 'precedent', comparerApres: r.comparerAvec, passages });
  assert.ok(ch.includes('jours : 90 → 365'));
  assert.ok(ch.some((x) => x.startsWith('graines : ')));
  assert.ok(ch.some((x) => x.startsWith('comparerAvec : "precedent" → "complet test 1"')));
});

test('Bloc — la ligne de commande accepte le même format (--config bloc.json --valider, sans rien lancer)', () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'banc-bloc-'));
  const f = path.join(dossier, 'bloc.json');
  fs.writeFileSync(f, JSON.stringify({ ...exemple(), comparerAvec: null }, null, 2));
  const sortie = execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'banc.js'), '--config', f, '--valider', '--coeurs', '2'], { encoding: 'utf8', timeout: 30000 });
  assert.match(sortie, /10 simulation\(s\) : principal, sans-evenement × graines 1, 2, 3, 4, 5 ; 365 jours ; 2 cœur\(s\)/);
  fs.writeFileSync(f, JSON.stringify({ ...exemple(), grains: 3 }));
  assert.throws(() => execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'banc.js'), '--config', f, '--valider'], { encoding: 'utf8', timeout: 30000, stdio: 'pipe' }), /Clé inconnue « grains »/);
  fs.rmSync(dossier, { recursive: true, force: true });
});

test('bloc d\'avant les entreprises de négoce : « secours » et « sansSecours » sont lus comme « negoce » et « sansNegoce »', () => {
  const r = bloc.depuisBloc({ 'mdeb-banc': 1, nom: 'ancien', mecanismes: { secours: false }, scenarios: { sansSecours: true } });
  assert.ok(r.ok, JSON.stringify(r.erreurs));
  const v = cfg.valider(r.config);
  assert.strictEqual(v.config.monde.negoce, false);
  assert.ok(!('secours' in v.config.monde));
  assert.ok(r.avertissements.some((a) => /négociants de secours/.test(a)));
});
