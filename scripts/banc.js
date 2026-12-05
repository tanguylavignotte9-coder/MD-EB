'use strict';
/*
 * Banc d'équilibrage — mode LIGNE DE COMMANDE (et lanceur de l'interface).
 *
 *   node scripts/banc.js --interface                 ouvre la mini-interface (utilisé par banc.bat)
 *   node scripts/banc.js --prereglage rapide          lance un préréglage (rapide, standard, complet, reference, demo)
 *   node scripts/banc.js --config fichier.json        lance une configuration enregistrée, ou un bloc
 *                                                     « mdeb-banc » (celui du bouton « Copier la configuration »)
 *   node scripts/banc.js --config f.json --valider    vérifie seulement la configuration et estime la durée
 *
 * Options : --coeurs N (nombre de cœurs), --serie (une simulation après l'autre, dans ce processus),
 *           --comparer <id du passage> | --comparer aucun, --nom "texte", --note "texte".
 * Le rapport est écrit dans equilibrage/rapports/<date-heure>-<nom>/RAPPORT.md.
 * Ctrl+C arrête proprement tous les calculs (le rapport n'est pas écrit, la configuration reste).
 */
const fs = require('node:fs');
const path = require('node:path');
const cfg = require('../server/banc/config');
const bloc = require('../server/banc/bloc');

function lireArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (!x.startsWith('--')) continue;
    const k = x.slice(2);
    const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    a[k] = v;
  }
  return a;
}

function chargerConfig(args) {
  let c = {};
  let comparerAvec;
  if (args.prereglage) {
    const p = cfg.prereglages().find((x) => x.config.prereglage === args.prereglage || x.fichier === `prereglage-${args.prereglage}.json`);
    if (!p) throw new Error(`Préréglage inconnu « ${args.prereglage} » (connus : ${cfg.prereglages().map((x) => x.config.prereglage).join(', ')}).`);
    c = p.config;
  }
  if (args.config && args.config !== true) {
    const f = path.resolve(args.config);
    const texte = fs.readFileSync(f, 'utf8');
    if (texte.includes(`"${bloc.MARQUEUR}"`)) {
      // Un bloc de configuration (copié depuis le banc ou donné dans une discussion).
      const { listerPassages } = require('../server/banc/orchestrateur');
      const passages = listerPassages();
      const r = bloc.depuisBloc(texte, { passages, coeurs: 0 });
      if (!r.ok) throw new Error(`Bloc de configuration refusé :\n  - ${r.erreurs.join('\n  - ')}`);
      for (const m of r.messages) console.log(`Attention : ${m}`);
      c = r.config;
      comparerAvec = r.comparerAvec === '' ? null : r.comparerAvec;
    } else {
      const brut = JSON.parse(texte);
      c = cfg.fusionner(c, brut.config || brut); // un préréglage ou une configuration simple
      delete c._validation;
    }
  }
  if (args.coeurs) c.coeurs = Number(args.coeurs);
  if (args.nom) c.nom = String(args.nom);
  if (args.note) c.note = String(args.note);
  return { config: c, comparerAvec };
}

async function main() {
  const args = lireArgs(process.argv.slice(2));
  if (args.interface) {
    const { demarrerInterface } = require('../server/banc/serveur');
    await demarrerInterface({ ouvrir: !args['sans-navigateur'], port: args.port ? Number(args.port) : undefined });
    return;
  }
  if (!args.config && !args.prereglage) {
    console.log('Usage : node scripts/banc.js --prereglage rapide | --config fichier.json [--valider] [--coeurs N] [--serie] [--comparer id|aucun]\n        node scripts/banc.js --interface');
    process.exitCode = 2;
    return;
  }
  const { config, comparerAvec } = chargerConfig(args);
  const v = cfg.valider(config);
  for (const a of v.avertissements) console.log(`Attention : ${a}`);
  if (!v.ok) { for (const e of v.erreurs) console.error(`ERREUR : ${e}`); process.exitCode = 2; return; }
  console.log(`${v.simulations.length} simulation(s) : ${v.scenarios.map((s) => s.id).join(', ')} × graines ${v.config.graines.join(', ')} ; ${v.config.jours} jours ; ${v.config.coeursEffectifs} cœur(s). Durée estimée : ${cfg.dureeLisible(v.estimation.secondes)} (${v.estimation.vitesse.source || `vitesse mesurée le ${v.estimation.vitesse.mesureLe}`}).`);
  if (args.valider) return;
  const { lancerPassage } = require('../server/banc/orchestrateur');
  let derniere = 0;
  const p = lancerPassage(config, {
    serie: Boolean(args.serie),
    comparerAvec: args.comparer === 'aucun' ? null : args.comparer && args.comparer !== true ? args.comparer : comparerAvec !== undefined ? comparerAvec : 'precedent',
    surEvenement: (ev) => {
      if (ev.type !== 'progres' || Date.now() - derniere < 1000) return;
      derniere = Date.now();
      const e = p.etat();
      const ligne = `Jours simulés ${e.joursFaits}/${e.joursTotal} — ${e.vitesseTotale.toFixed(2)} jour/s — reste ${cfg.dureeLisible(e.restantS)}   `;
      if (process.stdout.isTTY) process.stdout.write(`\r${ligne}`); else console.log(ligne);
    },
  });
  process.on('SIGINT', () => { console.log('\nArrêt demandé : on stoppe tous les calculs…'); p.arreter(); });
  const r = await p.promesse;
  if (process.stdout.isTTY) process.stdout.write('\n');
  console.log(`Passage ${r.statut}. Rapport : ${path.relative(process.cwd(), path.join(r.dossier, 'RAPPORT.md'))}`);
  if (r.donnees) {
    const princ = r.donnees.passage.scenarios[0].id;
    const ob = r.donnees.objectifs.filter((x) => x.scenario === princ);
    console.log(`Objectifs (${princ}) : ${ob.filter((x) => x.statut === 'atteint').length} atteint(s), ${ob.filter((x) => x.statut === 'non atteint').length} non atteint(s), ${ob.filter((x) => x.statut === 'non évalué').length} non évalué(s). Conservation : ${r.donnees.conservation.ok ? 'exacte' : 'ÉCART (bug)'}.`);
  }
  process.exitCode = r.statut === 'termine' ? 0 : 1;
}

main().catch((e) => { console.error(`ERREUR : ${e.message}`); process.exitCode = 1; });
