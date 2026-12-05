'use strict';
/*
 * Banc d'équilibrage — l'ORCHESTRATEUR d'un passage.
 *
 *   1. valide la configuration (config.js) ;
 *   2. crée le dossier equilibrage/rapports/<date-heure>-<nom>/ et y écrit config.json tout de suite
 *      (on peut relancer le passage à l'identique, même s'il est interrompu) ;
 *   3. lance les simulations : une par cœur (worker_threads), ou en série dans ce processus
 *      (mode « serie », utilisé par les tests ; le résultat est le même, bit pour bit) ;
 *   4. suit la progression (jour simulé, vitesse, temps restant) et sait tout ARRÊTER proprement ;
 *   5. agrège (analyse.js), compare avec un passage précédent (comparaison.js) et écrit le rapport.
 *
 * Le banc ne touche jamais aux données du jeu (data/, backups/, comptes) ni à regles/ : il lit
 * regles/ et n'écrit que dans equilibrage/.
 */
const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { chargerRegles, DOSSIER_REGLES, lireChemin } = require('../regles');
const cfg = require('./config');
const { empreinte } = require('./empreinte');
const { executerSimulation } = require('./execution');
const { agreger } = require('./analyse');
const { genererRapport, genererAnnexeDiagnostics } = require('./rapport');
const { comparer, comparaisonMarkdown } = require('./comparaison');
const { heureLocale } = require('../temps-paris');

const WORKER = path.join(__dirname, 'worker.js');

function ecrireJson(f, x) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `${JSON.stringify(x, null, 1)}\n`);
}

function slug(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'passage';
}

function nouveauDossier(racine, nom) {
  const h = heureLocale(Date.now(), 'Europe/Paris');
  const base = `${h.date}-${String(h.heure).padStart(2, '0')}h${String(h.minute).padStart(2, '0')}-${slug(nom)}`;
  let id = base;
  for (let i = 2; fs.existsSync(path.join(racine, id)); i++) id = `${base}-${i}`;
  fs.mkdirSync(path.join(racine, id), { recursive: true });
  return id;
}

/** Liste des passages enregistrés (les plus récents d'abord), d'après leur resume.json. */
function listerPassages(racine = cfg.DOSSIER_RAPPORTS) {
  if (!fs.existsSync(racine)) return [];
  const res = [];
  for (const id of fs.readdirSync(racine)) {
    try { res.push({ id, ...JSON.parse(fs.readFileSync(path.join(racine, id, 'resume.json'), 'utf8')) }); } catch { /* dossier incomplet */ }
  }
  return res.sort((a, b) => (b.debut || 0) - (a.debut || 0));
}

function lireDonnees(id, racine = cfg.DOSSIER_RAPPORTS) {
  try { return JSON.parse(fs.readFileSync(path.join(racine, id, 'donnees.json'), 'utf8')); } catch { return null; }
}

// Les données d'un problème, sans les gros objets (la simulation entière) : pour donnees.json.
function allegerProbleme(p) {
  const q = { ...p };
  if (q.run) q.run = { id: q.run.id, graine: q.run.graine, masse: { ...q.run.masse, serie: undefined } };
  delete q.runs;
  if (q.robot) q.robot = { ...q.robot };
  return q;
}

/*
 * Lance un passage. options :
 *   serie                     calculer dans ce processus, une simulation après l'autre
 *   comparerAvec              id d'un passage, 'precedent' (défaut) ou null
 *   racine                    dossier des rapports (défaut : equilibrage/rapports)
 *   surEvenement(ev)          progression : { type: 'progres'|'simulation'|'fin'|'erreur', ... }
 *   provoquerNonConservation  (tests) jour où une simulation retire 1 € sans écriture
 * Retourne { id, dossier, promesse, arreter(), etat() }. Lève une Error si la configuration est invalide.
 */
function lancerPassage(configBrute, options = {}) {
  const racine = options.racine || cfg.DOSSIER_RAPPORTS;
  const validation = cfg.valider(configBrute);
  if (!validation.ok) { const e = new Error(`Configuration invalide : ${validation.erreurs.join(' ')}`); e.validation = validation; throw e; }
  const { config, scenarios, simulations } = validation;
  const objectifs = cfg.lireObjectifs();
  const id = nouveauDossier(racine, config.nom);
  const dossier = path.join(racine, id);
  const debut = Date.now();
  const emp = empreinte(config);
  ecrireJson(path.join(dossier, 'config.json'), { ...config, _validation: { avertissements: validation.avertissements, scenarios: scenarios.map((s) => s.id), simulations: simulations.length } });
  const resume = { nom: config.nom, note: config.note, prereglage: config.prereglage, debut, date: new Date(debut).toISOString(), statut: 'en cours', simulations: simulations.length, jours: config.jours, graines: config.graines.length, objectifsAtteints: null, objectifsEvalues: null };
  ecrireJson(path.join(dossier, 'resume.json'), resume);

  const suivi = Object.fromEntries(simulations.map((s) => [s.id, { id: s.id, scenario: s.scenario, graine: s.graine, jour: 0, jours: config.jours, statut: 'en attente', ms: 0 }]));
  const resultats = [];
  const erreurs = [];
  const workers = new Set();
  let arrete = false;
  const emettre = (ev) => { if (options.surEvenement) try { options.surEvenement(ev); } catch { /* l'interface ne doit pas casser le calcul */ } };
  const etat = () => {
    const sims = Object.values(suivi);
    const faits = sims.reduce((a, s) => a + s.jour, 0);
    const total = sims.length * config.jours;
    const ecoule = (Date.now() - debut) / 1000;
    const vitesse = ecoule > 0 ? faits / ecoule : 0;
    return { id, statut: resume.statut, debut, ecouleS: Math.round(ecoule), joursFaits: faits, joursTotal: total, vitesseTotale: vitesse, restantS: vitesse > 0 ? Math.round((total - faits) / vitesse) : null, simulations: sims, erreurs };
  };

  const jobDe = (s) => ({ scenario: scenarios.find((x) => x.id === s.scenario), graine: s.graine, jours: config.jours, dateDepart: config.dateDepart });

  function enSerie() {
    for (const s of simulations) {
      if (arrete) break;
      suivi[s.id].statut = 'en cours';
      try {
        const r = executerSimulation(jobDe(s), {
          objectifs, provoquerNonConservation: options.provoquerNonConservation,
          doitArreter: () => arrete || (options.doitArreter && options.doitArreter()),
          surProgres: (p) => { Object.assign(suivi[s.id], { jour: p.jour, ms: p.ms }); emettre({ type: 'progres', simulation: s.id, ...p }); },
        });
        resultats.push(r);
        suivi[s.id].statut = 'terminée';
        emettre({ type: 'simulation', simulation: s.id });
      } catch (e) {
        if (e.arret) { arrete = true; suivi[s.id].statut = 'arrêtée'; break; }
        erreurs.push({ simulation: s.id, message: e.stack || String(e) });
        suivi[s.id].statut = 'erreur';
      }
    }
  }

  function enParallele() {
    return new Promise((resoudre) => {
      const file = [...simulations];
      let actifs = 0;
      const demarrer = (s) => {
        actifs += 1;
        suivi[s.id].statut = 'en cours';
        const w = new Worker(WORKER, { workerData: { job: jobDe(s), objectifs, provoquerNonConservation: options.provoquerNonConservation }, execArgv: ['--disable-warning=ExperimentalWarning'] });
        workers.add(w);
        let fini = false;
        const terminer = () => { if (fini) return; fini = true; workers.delete(w); actifs -= 1; suivant(); };
        w.on('message', (m) => {
          if (m.type === 'progres') { Object.assign(suivi[s.id], { jour: m.jour, ms: m.ms }); emettre({ type: 'progres', simulation: s.id, jour: m.jour, jours: m.jours, ms: m.ms }); }
          else if (m.type === 'resultat') { resultats.push(m.resultat); suivi[s.id].statut = 'terminée'; emettre({ type: 'simulation', simulation: s.id }); }
          else if (m.type === 'erreur') { erreurs.push({ simulation: s.id, message: m.message }); suivi[s.id].statut = 'erreur'; }
        });
        w.on('error', (e) => { erreurs.push({ simulation: s.id, message: e.stack || String(e) }); suivi[s.id].statut = 'erreur'; terminer(); });
        w.on('exit', () => { if (suivi[s.id].statut === 'en cours') suivi[s.id].statut = arrete ? 'arrêtée' : 'erreur'; terminer(); });
      };
      // Autant de simulations en même temps que de cœurs choisis ; une nouvelle dès qu'une se termine.
      const suivant = () => {
        while (!arrete && file.length && actifs < config.coeursEffectifs) demarrer(file.shift());
        if (!actifs && (arrete || !file.length)) resoudre();
      };
      suivant();
    });
  }

  const promesse = (async () => {
    if (options.serie) { await Promise.resolve(); enSerie(); } else await enParallele();
    resume.statut = arrete ? 'arrete' : erreurs.length && !resultats.length ? 'erreur' : 'termine';
    if (!resultats.length) {
      resume.fin = Date.now();
      ecrireJson(path.join(dossier, 'resume.json'), resume);
      fs.writeFileSync(path.join(dossier, 'RAPPORT.md'), `# Banc d'équilibrage — ${config.nom}\n\nPassage ${resume.statut === 'arrete' ? 'arrêté avant la fin de la première simulation' : 'en erreur'} : aucun résultat.\n\n${erreurs.map((e) => `- ${e.simulation} : ${e.message.split('\n')[0]}`).join('\n')}\n`);
      emettre({ type: 'fin', id, statut: resume.statut });
      return { id, dossier, statut: resume.statut, donnees: null };
    }
    const donnees = construireDonnees({ id, config, validation, objectifs, resultats, erreurs, emp, debut, statut: resume.statut, racine, comparerAvec: options.comparerAvec === undefined ? 'precedent' : options.comparerAvec });
    resume.fin = Date.now();
    resume.objectifsAtteints = donnees.objectifs.filter((x) => x.scenario === scenarios[0].id && x.statut === 'atteint').length;
    resume.objectifsEvalues = donnees.objectifs.filter((x) => x.scenario === scenarios[0].id && x.statut !== 'non évalué').length;
    resume.conservationOk = donnees.conservation.ok;
    resume.empreinte = emp.global;
    ecrireJson(path.join(dossier, 'resume.json'), resume);
    emettre({ type: 'fin', id, statut: resume.statut });
    return { id, dossier, statut: resume.statut, donnees };
  })();

  return {
    id, dossier, validation, promesse, etat,
    arreter() {
      arrete = true;
      for (const w of workers) w.terminate();
      return true;
    },
  };
}

/** Assemble donnees.json, RAPPORT.md et les annexes à partir des résumés des simulations. */
function construireDonnees({ id, config, validation, objectifs, resultats, erreurs, emp, debut, statut, racine, comparerAvec }) {
  const dossier = path.join(racine, id);
  const R = chargerRegles();
  const agg = agreger(validation, resultats, objectifs, R);
  const brut = JSON.parse(fs.readFileSync(path.join(DOSSIER_REGLES, 'parametres.json'), 'utf8'));
  const valeursFichier = {};
  for (const k of [...Object.keys(config.reglagesEssai || {}), ...(config.balayage ? [config.balayage.chemin] : [])]) valeursFichier[k] = lireChemin(brut, k);
  const vitesses = resultats.map((r) => r.perf.joursParSeconde).filter((x) => x > 0).sort((a, b) => a - b);
  const v = vitesses.length ? vitesses[Math.floor(vitesses.length / 2)] : cfg.vitesseMesuree().joursParSecondeParCoeur;
  // Estimation du préréglage standard (365 jours × 8 graines) sur 8 et 16 cœurs (un laissé libre).
  // Une simulation ne se partage pas entre cœurs : 8 simulations sur 7 cœurs = 2 vagues ; au-delà de 8 cœurs, on ne gagne
  // plus rien. La vitesse mesurée l'a été avec config.coeursEffectifs calculs en même temps : on la corrige par le rapport
  // des efficacités (mémoire partagée, ~3 % de perte par calcul simultané en plus).
  const eff = (n) => Math.max(0.6, 1 - 0.03 * (n - 1));
  const enMeme = Math.min(config.coeursEffectifs, resultats.length) || 1;
  const est = (coeurs) => { const n = Math.min(8, coeurs); return Math.round((Math.ceil(8 / n) * 365) / (v * (eff(n) / eff(enMeme)))); };
  const conservationKO = resultats.filter((r) => !r.conservation.ok);
  const oEss = objectifs.objectifs.find((o) => o.id === 'essentiels.horsEvenement') || {};
  const oM = objectifs.objectifs.find((o) => o.id === 'masse.stabilite') || {};
  const donnees = {
    version: 1,
    passage: {
      id, nom: config.nom, note: config.note, statut, debut, dateLisible: new Date(debut).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }), dureeS: Math.round((Date.now() - debut) / 1000),
      empreinte: emp, config, scenarios: validation.scenarios.map((s) => ({ id: s.id, nom: s.nom, description: s.description, mecanismes: s.mecanismes })),
      simulations: validation.simulations.length, simulationsTerminees: resultats.length, avertissements: validation.avertissements, erreurs,
    },
    vitesse: { joursParSecondeParCoeur: v, standard8: est(7), standard16: est(15) },
    conservation: { ok: conservationKO.length === 0, detail: conservationKO.length ? conservationKO.slice(0, 3).map((r) => `${r.id} : ${[...r.conservation.argent.map((x) => `J${x.jour} masse ${x.masse} c ≠ sources − puits ${x.solde} c (comptes : ${x.somme} c)`), ...r.conservation.matiere.map((x) => `J${x.jour} matière (${x.produits.map((y) => y.produit).join(', ')})`), ...r.conservation.compta.map((x) => `J${x.jour} ${x.entreprise} : ${x.probleme}`)].slice(0, 2).join(' ; ')}`).join(' | ') : 'argent, matière et comptabilité exacts' },
    reglagesObjectifs: { masseReference: oM.referenceJours || [14, 21], essentiels: { moyenneMin: oEss.moyenneMin, jourMin: oEss.jourMin } },
    valeursFichier,
    objectifs: agg.evaluations,
    problemes: agg.problemes.map(allegerProbleme),
    simulationsDetail: resultats.sort((a, b) => a.id.localeCompare(b.id)),
  };
  // Comparaison avec un passage précédent.
  let comparaison = null;
  let ancienId = comparerAvec;
  if (ancienId === 'precedent') { const p = listerPassages(racine).find((x) => x.id !== id && x.statut === 'termine' && x.objectifsEvalues !== null); ancienId = p ? p.id : null; }
  if (ancienId) { const ancien = lireDonnees(ancienId, racine); if (ancien) comparaison = comparer(donnees, ancien); }
  donnees.comparaison = comparaison;
  const md = genererRapport(donnees, R, comparaisonMarkdown(comparaison));
  fs.writeFileSync(path.join(dossier, 'RAPPORT.md'), `${md}\n`);
  fs.mkdirSync(path.join(dossier, 'annexes'), { recursive: true });
  fs.writeFileSync(path.join(dossier, 'annexes', 'diagnostics.md'), `${genererAnnexeDiagnostics(donnees, R)}\n`);
  for (const r of resultats) ecrireJson(path.join(dossier, 'annexes', `simulation-${r.id}.json`), r);
  // donnees.json : sans les diagnostics bruts (dans les annexes) ni les séries longues.
  const leger = { ...donnees, simulationsDetail: donnees.simulationsDetail.map((r) => ({ ...r, incidents: undefined, nbIncidents: r.incidents.length })) };
  ecrireJson(path.join(dossier, 'donnees.json'), leger);
  // Vitesse mesurée sur ce PC (pour les prochaines estimations).
  if (statut === 'termine' && config.jours >= 2 && racine === cfg.DOSSIER_RAPPORTS) ecrireJson(cfg.FICHIER_VITESSE, { joursParSecondeParCoeur: v, coeurs: config.coeursEffectifs, mesureLe: new Date().toISOString(), passage: id, source: `passage ${id}` });
  return leger;
}

module.exports = { lancerPassage, listerPassages, lireDonnees, construireDonnees };
