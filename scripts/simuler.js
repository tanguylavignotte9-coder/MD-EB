'use strict';
/*
 * Simulation accélérée sans joueur + rapport.
 *
 *   npm run simuler            → 30 jours, rapport dans docs/RAPPORT-SIMULATION.md
 *   npm run simuler -- 90      → 90 jours
 *
 * Aucun serveur n'est lancé : on calcule les pas d'un coup, en quelques secondes.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chargerRegles } = require('../server/regles');
const { simulerJours, verifier } = require('../server/simulation-acceleree');
const { CATEGORIES } = require('../server/moteur/argent');

const jours = Number(process.argv[2]) || 30;
const regles = chargerRegles();
const res = simulerJours(regles, jours);
const verifs = verifier(regles, res);
const R = res.releves;

const eur = (c) => `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const meur = (c) => `${(c / 1e8).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} M€`;
const pct = (x) => `${x >= 0 ? '+' : ''}${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const joursAfficher = [...new Set([0, 1, 2, 5, 10, 15, 20, 25, jours].filter((j) => j <= jours))];

const md = [];
md.push(`# Rapport de simulation accélérée — ${jours} jours sans joueur`, '');
md.push(`Généré par \`npm run simuler\` le ${new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}.`, '');
md.push(`- Période simulée : ${jours} jours de jeu à partir du lundi 5 janvier 2026, 0 h (heure de Paris)`);
md.push(`- Pas de simulation : ${regles.parametres.temps.pasMinutes} min → **${res.nbPas.toLocaleString('fr-FR')} pas** calculés en **${(res.dureeMs / 1000).toFixed(1)} s**`);
md.push(`- ${regles.villes.length} villes, ${regles.ressources.length} produits, ${Object.keys(res.sim.etat.marches).length} marchés, ${Object.values(res.sim.etat.agents).length} acteurs (habitants et producteurs PNJ)`, '');

md.push('## Vérifications', '', '| Vérification | Résultat | Détail |', '|---|---|---|');
for (const v of verifs) md.push(`| ${v.nom} | ${v.ok ? '✅ OK' : '❌ ÉCHEC'} | ${v.detail} |`);

md.push('', '## Masse monétaire', '', '| Jour (midi) | Masse monétaire | vs départ | Sources cumulées | Puits cumulés | Identité vérifiée |', '|---|---|---|---|---|---|');
for (const j of joursAfficher) {
  const r = R[j];
  let sources = 0;
  let puits = 0;
  for (const [c, def] of Object.entries(CATEGORIES)) (def.type === 'source' ? (sources += r.flux[c]) : (puits += r.flux[c]));
  md.push(`| J${j} | ${meur(r.masse)} | ${pct(r.masse / res.masseInitiale - 1)} | ${meur(sources)} | ${meur(puits)} | ${r.masse === r.soldeTheorique ? 'oui' : '**NON**'} |`);
}
const dernier = R[R.length - 2] || R.at(-1);
md.push('', `### Flux d'une journée type (J${dernier.jour - 1}, jour complet)`, '', '| Catégorie | Type | Montant du jour |', '|---|---|---|');
for (const [c, def] of Object.entries(CATEGORIES)) md.push(`| ${def.nom} | ${def.type} | ${eur(dernier.fluxHier[c])} |`);

const suivis = [['paris', 'pain'], ['marseille', 'pain'], ['lyon', 'farine'], ['lille', 'cereales'], ['marseille', 'cereales'], ['paris', 'carburant'], ['clermont-ferrand', 'carburant'], ['le-havre', 'petrole'], ['bordeaux', 'bois'], ['paris', 'bois'], ['strasbourg', 'planches'], ['bordeaux', 'meubles'], ['paris', 'meubles']];
md.push('', '## Évolution de quelques prix (dernier échange, relevé à midi)', '');
md.push(`| Marché | Départ | ${joursAfficher.slice(1).map((j) => (j === jours ? `J${j} (fin, minuit)` : `J${j}`)).join(' | ')} | Min | Max |`);
md.push(`|---|---|${joursAfficher.slice(1).map(() => '---').join('|')}|---|---|`);
for (const [v, p] of suivis) {
  const cle = `${v}|${p}`;
  const serie = R.slice(1).map((r) => r.prix[cle]).filter((x) => x !== null);
  const sym = regles.ressourceParId[p].symbole;
  md.push(`| ${regles.ressourceParId[p].nom} · ${regles.villeParId[v].nom} (€/${sym}) | ${eur(regles.prixDepart[v][p])} | ${joursAfficher.slice(1).map((j) => (R[j].prix[cle] === null ? '—' : eur(R[j].prix[cle]))).join(' | ')} | ${eur(Math.min(...serie))} | ${eur(Math.max(...serie))} |`);
}

md.push('', '## Prix du pain dans toutes les villes à la fin (minuit : prix de nuit, un peu plus bas)', '', '| Ville | Prix de départ | Prix final | Écart |', '|---|---|---|---|');
for (const v of regles.villes) {
  const p = R.at(-1).prix[`${v.id}|pain`];
  md.push(`| ${v.nom} | ${eur(regles.prixDepart[v.id].pain)} | ${eur(p)} | ${pct(p / regles.prixDepart[v.id].pain - 1)} |`);
}

md.push('', '## Cours mondiaux (indice, 1 = normal)', '', `| Indice | ${joursAfficher.map((j) => `J${j}`).join(' | ')} |`, `|---|${joursAfficher.map(() => '---').join('|')}|`);
for (const nom of Object.keys(R[0].cours)) md.push(`| ${nom} | ${joursAfficher.map((j) => R[j].cours[nom].toFixed(3)).join(' | ')} |`);

md.push('', '## Satisfaction des habitants en fin de période', '', `| Ville | ${regles.produitsConsommes.join(' | ')} |`, `|---|${regles.produitsConsommes.map(() => '---').join('|')}|`);
for (const v of regles.villes) md.push(`| ${v.nom} | ${regles.produitsConsommes.map((p) => `${Math.round(R.at(-1).satisfaction[v.id][p] * 100)} %`).join(' | ')} |`);

md.push('', '## Lecture', '',
  "- **Pas d'argent créé de nulle part** : chaque jour, la masse monétaire est exactement égale aux sources moins les puits.",
  "- La masse monétaire monte un peu les premiers jours (les habitants reconstituent leur épargne de référence), puis se stabilise : les revenus extérieurs (source) sont compensés par les dépenses hors filières, les importations, l'accise et la taxe sur les transactions (puits).",
  '- Les prix oscillent chaque jour (stocks qui gonflent la nuit, fondent aux heures de pointe) et suivent lentement les cours mondiaux, sans dériver.',
  "- Les satisfactions inférieures à 100 % sur le carburant et les meubles sont voulues : la dernière tranche de demande (« si c'est bon marché ») n'est servie que si le prix descend assez bas.");

const sortie = path.join(__dirname, '..', 'docs', 'RAPPORT-SIMULATION.md');
fs.writeFileSync(sortie, `${md.join('\n')}\n`);
console.log(md.slice(0, 20).join('\n'));
console.log(`\nRapport complet : ${path.relative(process.cwd(), sortie)}`);
process.exit(verifs.every((v) => v.ok) ? 0 : 1);
