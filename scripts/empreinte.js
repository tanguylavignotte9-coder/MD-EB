'use strict';
/*
 * EMPREINTE DU JEU — le filet de sécurité des nettoyages (npm run empreinte).
 *
 * Fait tourner le banc en TOUT PETIT format (10 jours) sur une configuration fixe qui fait travailler
 * le plus de code possible, puis affiche une empreinte (SHA-256 tronqué) :
 *   - de l'état final du monde de chaque simulation (tout le document JSON de la partie) ;
 *   - des bilans calculés par le banc pour chaque simulation (argent, matière, masse monétaire,
 *     approvisionnement, prix, robots, PNJ, événements, fret...), sans les mesures de durée.
 *
 * Les deux configurations :
 *   A. « standard »  : les 20 robots standard, événements tirés au sort (fréquence × 3, sans la période
 *                      calme du début), concurrents PNJ, nouvelles entreprises de négoce, congestion du réseau,
 *                      fret PNJ ; 3 graines ;
 *   B. « grille »    : la grille de robots (les 4 métiers, à Paris et à Marseille, toutes les filières),
 *                      plus une panne de ligne injectée au jour 3 (même fonction que l'écran admin) ; 1 graine.
 *
 * Règle : un nettoyage du code ne doit PAS changer l'empreinte. Si elle change, c'est un bug introduit,
 * ou un écart volontaire à justifier dans docs/DECISIONS.md (ancienne et nouvelle empreinte).
 *
 *   npm run empreinte                       calcule et affiche l'empreinte
 *   npm run empreinte -- --ecrire f.txt     l'écrit aussi dans un fichier
 *   npm run empreinte -- --comparer f.txt   compare à une empreinte enregistrée (code de sortie 1 si différente)
 *
 * Durée : environ une minute (les simulations tournent en parallèle sur les cœurs disponibles).
 * Rien n'est écrit dans equilibrage/, data/ ni regles/.
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { Worker } = require('node:worker_threads');
const cfg = require('../server/banc/config');

const WORKER = path.join(__dirname, '..', 'server', 'banc', 'worker.js');

const CONFIGS = {
  standard: {
    nom: 'empreinte-standard', jours: 10, dateDepart: '2026-02-02', grainesListe: [1, 2, 3],
    evenements: { mode: 'hasard', types: [], frequence: 3, isoles: false },
    robots: { mode: 'standard' },
    monde: { concurrents: true, negoce: true, congestion: true },
    reglagesEssai: { 'evenements.joursCalmeDebut': 0 },
  },
  grille: {
    nom: 'empreinte-grille', jours: 10, dateDepart: '2026-07-06', grainesListe: [4],
    evenements: { mode: 'aucun', types: ['panne-ligne'], frequence: 1, isoles: true, isolesJour: 3, isolesVille: 'lyon' },
    robots: { mode: 'grille', metiers: ['producteur', 'transporteur', 'speculateur-moyenne', 'speculateur-evenements'], villes: ['paris', 'marseille'], parCase: 1, filieres: [], vehicules: ['semi-remorque', 'camion-citerne'] },
    monde: { concurrents: true, negoce: true, congestion: true },
    reglagesEssai: { 'evenements.joursCalmeDebut': 0 },
  },
};

const sha = (x) => crypto.createHash('sha256').update(x).digest('hex').slice(0, 16);

// Le résumé d'une simulation, sans les mesures de temps (qui changent d'une machine à l'autre).
function sansDurees(r) {
  const copie = JSON.parse(JSON.stringify(r));
  delete copie.perf;
  return copie;
}

function lireArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) a[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  return a;
}

function lancer(jobs, objectifs, coeurs) {
  return new Promise((resoudre, rejeter) => {
    const resultats = {};
    let suivant = 0;
    let actifs = 0;
    const demarrer = () => {
      if (suivant >= jobs.length && actifs === 0) { resoudre(resultats); return; }
      while (actifs < coeurs && suivant < jobs.length) {
        const j = jobs[suivant++];
        actifs += 1;
        const w = new Worker(WORKER, { workerData: { job: j.job, objectifs }, execArgv: ['--disable-warning=ExperimentalWarning'] });
        w.on('message', (m) => {
          if (m.type === 'resultat') resultats[j.id] = m.resultat;
          else if (m.type === 'erreur') rejeter(new Error(`${j.id} : ${m.message}`));
        });
        w.on('error', rejeter);
        w.on('exit', () => { actifs -= 1; demarrer(); });
      }
    };
    demarrer();
  });
}

async function main() {
  const args = lireArgs(process.argv.slice(2));
  const debut = Date.now();
  const objectifs = cfg.lireObjectifs();
  const jobs = [];
  for (const [nomConfig, brute] of Object.entries(CONFIGS)) {
    const v = cfg.valider(brute);
    if (!v.ok) throw new Error(`Configuration « ${nomConfig} » invalide : ${v.erreurs.join(' ; ')}`);
    for (const s of v.simulations) {
      const scenario = v.scenarios.find((x) => x.id === s.scenario);
      jobs.push({ id: `${nomConfig}/${s.id}`, job: { scenario, graine: s.graine, jours: v.config.jours, dateDepart: v.config.dateDepart } });
    }
  }
  const coeurs = Math.max(1, Math.min(jobs.length, (os.availableParallelism ? os.availableParallelism() : os.cpus().length)));
  const resultats = await lancer(jobs, objectifs, coeurs);

  const lignes = ['# Empreinte de MD$EB (npm run empreinte)', ''];
  const tout = crypto.createHash('sha256');
  for (const j of jobs) {
    const r = resultats[j.id];
    const bilans = sha(JSON.stringify(sansDurees(r)));
    const masseFin = r.masse.serie[r.masse.serie.length - 1];
    lignes.push(`${j.id.padEnd(34)} état ${r.empreinteEtatFinal}  bilans ${bilans}  conservation ${r.conservation.ok ? 'exacte' : `ÉCART (${r.conservation.nb})`}  masse ${masseFin}  événements ${r.evenements.length}  robots ${r.robots.length}`);
    tout.update(`${j.id}|${r.empreinteEtatFinal}|${bilans}\n`);
  }
  const global = tout.digest('hex').slice(0, 16);
  lignes.push('', `EMPREINTE GLOBALE ${global}`);
  const texte = `${lignes.join('\n')}\n`;
  process.stdout.write(texte);
  console.log(`(${jobs.length} simulations sur ${coeurs} cœur(s), ${Math.round((Date.now() - debut) / 1000)} s)`);

  if (args.ecrire && args.ecrire !== true) fs.writeFileSync(path.resolve(args.ecrire), texte);
  if (args.comparer && args.comparer !== true) {
    const ref = fs.readFileSync(path.resolve(args.comparer), 'utf8');
    const globalRef = (ref.match(/EMPREINTE GLOBALE (\w+)/) || [])[1];
    if (globalRef === global) console.log(`IDENTIQUE à ${args.comparer}.`);
    else {
      console.log(`DIFFÉRENTE de ${args.comparer} (référence ${globalRef}, maintenant ${global}).`);
      process.exitCode = 1;
    }
  }
}

main().catch((e) => { console.error(`ERREUR : ${e.stack || e.message}`); process.exitCode = 1; });
