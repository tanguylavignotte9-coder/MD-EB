'use strict';
/*
 * Simulation accélérée du jalon P2 avec des joueurs-robots + rapport.
 *
 *   npm run simuler-p2          → 30 jours, rapport dans docs/RAPPORT-SIMULATION-P2.md
 *   npm run simuler-p2 -- 60    → 60 jours
 *
 * Aucun serveur n'est lancé : tout est calculé d'un coup (quelques secondes).
 * Deux mondes identiques (même graine) sont simulés : l'un avec les robots, l'autre sans,
 * pour mesurer l'effet des joueurs sur les prix.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chargerRegles } = require('../server/regles');
const { simulerAvecRobots } = require('../server/robots');
const { Stockage } = require('../server/stockage');
const { CATEGORIES } = require('../server/moteur/argent');

const jours = Number(process.argv[2]) || 30;
const regles = chargerRegles();
const stockage = new Stockage(':memory:');
const res = simulerAvecRobots(regles, jours, { stockage });
const temoin = simulerAvecRobots(regles, jours, { robots: false });
stockage.fermer();

const R = res.releves;
const debut = R[0];
const fin = R.at(-1);
const eur = (c) => `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} €`;
const eur2 = (c) => `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const pct = (x) => `${x >= 0 ? '+' : ''}${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const evol = (nom) => fin.robots[nom].richesse / debut.robots[nom].richesse - 1;

// ------------------------------------------------------------------ Vérifications
const verifs = [];
const verif = (nom, ok, detail) => verifs.push({ nom, ok: Boolean(ok), detail });

const ecartsMasse = R.filter((r) => r.masse !== r.soldeTheorique || r.masse !== r.sommeComptes);
verif('Aucun argent créé de nulle part : masse = sources − puits = somme des comptes, chaque jour, au centime', ecartsMasse.length === 0, ecartsMasse.length ? `${ecartsMasse.length} jour(s) en écart` : `${R.length} relevés exacts`);
const controles = R.flatMap((r) => r.controles.map((c) => `J${r.jour} ${c}`));
verif('Comptabilité de chaque entreprise : trésorerie = somme des écritures, bilan équilibré, chaque jour', controles.length === 0, controles.length ? controles.slice(0, 3).join(' ; ') : 'oui');
verif('Bien géré = rentable : boulanger et transporteur gagnent de l\'argent', evol('boulanger') > 0 && evol('transporteur') > 0, `boulanger ${pct(evol('boulanger'))}, transporteur ${pct(evol('transporteur'))}`);
const maxGain = Math.max(...Object.keys(fin.robots).map(evol));
verif(`… mais pas trop : aucun robot ne gagne plus de 40 % en ${jours} jours`, maxGain < 0.4, `meilleur : ${pct(maxGain)}`);
verif('Mal géré = perd de l\'argent (maladroit)', evol('maladroit') < -0.05, `${pct(evol('maladroit'))}, statut final : ${fin.robots.maladroit.entreprises[0] ? fin.robots.maladroit.entreprises[0].statut : 'liquidée'}`);
verif('Le joueur passif ne perd ni ne gagne rien (aucun coût caché)', Math.abs(evol('passif')) < 1e-9, pct(evol('passif')));
const cleF = 'dijon|farine';
const ecartFarine = fin.prix[cleF] / temoin.releves.at(-1).prix[cleF] - 1;
const ecartsJour = R.slice(1).map((r, i) => r.prix[cleF] / temoin.releves[i + 1].prix[cleF] - 1);
const pendant = ecartsJour.slice(0, 15).map(Math.abs);
verif('Un joueur très riche ne peut pas vider un marché : farine à Dijon pendant ses 15 jours d\'achats massifs, écart au monde sans robots < 5 %', Math.max(...pendant) < 0.05, `écart maximal ${pct(Math.max(...pendant))}`);
const apres = ecartsJour.slice(15);
const joursPerturbes = apres.filter((x) => Math.abs(x) >= 0.05).length;
verif('… ni le bloquer durablement : quand il brade tout son stock, le prix revient à moins de 5 % du témoin en moins de 7 jours', joursPerturbes < 7 && Math.abs(ecartFarine) < 0.05, `${joursPerturbes} jour(s) à plus de 5 % d'écart (au pire ${pct(Math.min(...apres))}), ${pct(ecartFarine)} en fin de période`);
const satMin = Math.min(...R.slice(1).map((r) => r.satisfaction.dijon.pain));
verif('Les habitants de Dijon ont toujours leur pain (satisfaction ≥ 95 %)', satMin >= 0.95, `minimum ${pct(satMin).replace('+', '')}`);
const capitalCree = res.sim.etat.flux.totaux.capital_joueurs;
const capitalAttendu = Object.values(res.robots).reduce((s, rb) => s + rb.joueur.capitalRecu, 0);
verif('Seul le capital de départ des joueurs crée de l\'argent pour eux (pas de boucle d\'argent infini)', capitalCree === capitalAttendu, `capital créé ${eur(capitalCree)} = capitaux reçus ${eur(capitalAttendu)}`);
const msPas = res.temps.pasMs / res.temps.pas;
verif('Coût d\'un pas faible (moyenne < 5 ms)', msPas < 5, `${msPas.toFixed(2)} ms en moyenne, ${res.temps.pasMax.toFixed(1)} ms au plus`);

// ------------------------------------------------------------------ Rapport
const md = [];
md.push(`# Rapport de simulation P2 — ${jours} jours avec des joueurs-robots`, '');
md.push(`Généré par \`npm run simuler-p2\` le ${new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}. Aucun serveur lancé : tout est calculé d'un coup.`, '');
md.push(`- Période : ${jours} jours à partir du lundi 5 janvier 2026, 0 h (heure de Paris) — **${res.temps.pas.toLocaleString('fr-FR')} pas** de 5 minutes.`);
md.push(`- Durée totale du calcul : **${(res.dureeMs / 1000).toFixed(1)} s** pour ${jours} jours (robots et sauvegardes comprises).`);
md.push('- Les robots jouent comme des humains : mêmes actions que l\'interface (validées comme si elles venaient du navigateur), une fois par heure de jeu. Code : `server/robots.js`.');
md.push(`- Un monde témoin identique (même graine) est simulé sans robots pour comparer les prix.`, '');

md.push('## Vérifications', '', '| Vérification | Résultat | Détail |', '|---|---|---|');
for (const v of verifs) md.push(`| ${v.nom} | ${v.ok ? '✅ OK' : '❌ ÉCHEC'} | ${v.detail} |`);

const descriptions = {
  boulanger: 'Boulangerie louée à Paris, règles « maintenir 40 sacs de farine » et « vendre le pain aligné, jamais sous 2,20 € » ; ajuste ses effectifs chaque soir selon l\'invendu ; 2e boulangerie à Lyon si la trésorerie dépasse 90 000 € ; dividende le dimanche.',
  transporteur: 'Loue un fourgon, un porteur et un semi-remorque à Paris. Ne vit que de la bourse de fret : prend l\'offre la plus rentable à l\'heure (rémunération − 1,5 × coût estimé du trajet), sinon va là où il y a des offres.',
  speculateur: 'Réserve louée à Paris. Toutes les 6 h : achète céréales, farine, planches et meubles 4 % sous la moyenne des 72 dernières heures, revend au-dessus (aligné, jamais sous +3 % / +4 % du coût).',
  passif: 'Fonde une entreprise (50 000 €) et ne fait plus rien.',
  maladroit: 'Menuiserie à Dijon, 15 employés d\'emblée, planches payées jusqu\'à 1,5 × le cours, meubles mis en vente à 2,5 × le prix du marché (jamais vendus), semi-remorque loué pour rien.',
  accapareur: 'Fortune de 5 M€ (créée pour le test). Trois entreprises et trois entrepôts achetés à Dijon. Pendant 15 jours, achète toute la farine possible à 10 × le cours sans jamais revendre, puis brade tout.',
};
md.push('', '## Rentabilité par stratégie', '', `Richesse = fortune personnelle + capitaux propres des entreprises (immobilisations nettes + stocks au coût + trésorerie). Départ : 100 000 € chacun (5,1 M€ pour l'accapareur).`, '');
md.push(`| Robot | Stratégie | Richesse J0 | J7 | J14 | J21 | J${jours} | Évolution |`, '|---|---|---|---|---|---|---|---|');
for (const nom of Object.keys(fin.robots)) {
  const pts = [0, 7, 14, 21, jours].map((j) => (R[j] ? eur(R[j].robots[nom].richesse) : '—'));
  md.push(`| **${nom}** | ${descriptions[nom]} | ${pts.join(' | ')} | **${pct(evol(nom))}** |`);
}
md.push('', '### Détail des entreprises en fin de période', '', '| Entreprise | Statut | Trésorerie | Stocks (coût) | Immobilisations nettes | Capital apporté | Dividendes versés | Résultat cumulé |', '|---|---|---|---|---|---|---|---|');
for (const x of Object.values(fin.robots)) {
  for (const e of x.entreprises) md.push(`| ${e.nom} | ${e.statut} | ${eur(e.tresorerie)} | ${eur(e.stocks)} | ${eur(e.immobilisations)} | ${eur(e.capital)} | ${eur(e.dividendes)} | ${eur(e.resultat)} |`);
}
md.push('', `Le transporteur a effectué **${res.robots.transporteur.missions} missions** de fret.`);
const refus = Object.entries(res.robots).flatMap(([n, rb]) => Object.entries(rb.erreurs).map(([k, c]) => `${n} — ${k} (${c} fois)`));
md.push('', `Actions refusées par le jeu (le robot a tenté quelque chose d'impossible) : ${refus.length ? refus.slice(0, 12).map((x) => `\n- ${x}`).join('') : 'aucune.'}`);

md.push('', '## Prix (dernier échange, relevé à minuit)', '', `| Marché | J1 | J7 | J14 | J21 | J${jours} | Sans robots, J${jours} |`, '|---|---|---|---|---|---|---|');
for (const cle of Object.keys(fin.prix)) {
  const [v, p] = cle.split('|');
  const val = (j) => (R[j] && R[j].prix[cle] ? eur2(R[j].prix[cle]) : '—');
  md.push(`| ${regles.ressourceParId[p].nom} · ${regles.villeParId[v].nom} (€/${regles.ressourceParId[p].symbole}) | ${val(1)} | ${val(7)} | ${val(14)} | ${val(21)} | ${val(jours)} | ${temoin.releves.at(-1).prix[cle] ? eur2(temoin.releves.at(-1).prix[cle]) : '—'} |`);
}

md.push('', `Farine à Dijon, écart quotidien au monde témoin (l'accapareur achète du J1 au J15, puis brade tout) : ${ecartsJour.map((x, i) => `J${i + 1} ${pct(x)}`).join(' · ')}.`);

md.push('', '## Masse monétaire', '', '| Jour | Masse | Sources − puits | Somme des comptes | Identité |', '|---|---|---|---|---|');
for (const j of [0, 1, 7, 14, 21, jours]) {
  const r = R[j];
  if (r) md.push(`| J${j} | ${eur(r.masse)} | ${eur(r.soldeTheorique)} | ${eur(r.sommeComptes)} | ${r.masse === r.soldeTheorique && r.masse === r.sommeComptes ? 'exacte' : '**ÉCART**'} |`);
}
const fl = res.sim.etat.flux.totaux;
md.push('', 'Flux créés par les entreprises des joueurs sur la période (cumul) :', '');
for (const cat of ['equipements', 'locations_vehicules', 'energie', 'entretien', 'interets']) if (CATEGORIES[cat]) md.push(`- ${CATEGORIES[cat].nom} (puits) : ${eur(fl[cat] || 0)}`);
md.push('- Les salaires, loyers, terrains, manutention et fret payé par les habitants sont des **transferts** : ils changent l\'argent de poche sans en créer ni en détruire.');

md.push('', '## Coût du calcul', '', '| Mesure | Valeur |', '|---|---|');
md.push(`| Pas calculés | ${res.temps.pas.toLocaleString('fr-FR')} |`);
md.push(`| Temps moyen d'un pas (6 robots, 9 entreprises, ${Object.keys(res.sim.etat.sites).length} sites, ${Object.keys(res.sim.etat.vehicules).length} véhicules, ${res.sim.etat.fret.offres.length} offres de fret en mémoire) | **${msPas.toFixed(2)} ms** |`);
md.push(`| Pas le plus long | ${res.temps.pasMax.toFixed(1)} ms |`);
md.push(`| Temps des robots (toutes leurs décisions, ${jours * 24} « connexions » chacun) | ${(res.temps.robotsMs / 1000).toFixed(2)} s au total |`);
md.push(`| Sauvegarde de l'état (SQLite en mémoire, ${res.temps.sauvegardes} sauvegardes) | ${(res.temps.sauvegardeMs / res.temps.sauvegardes).toFixed(1)} ms en moyenne |`);
md.push(`| Taille de l'état sauvegardé | ${(res.temps.octets / 1024).toFixed(0)} Ko |`);
md.push(`| Temps moyen d'un pas sans aucun joueur (monde témoin) | ${(temoin.temps.pasMs / temoin.temps.pas).toFixed(2)} ms |`);
md.push('', 'En production, un pas a lieu toutes les 5 minutes : même à 20 joueurs, le serveur passe l\'essentiel de son temps à dormir.');

const sortie = path.join(__dirname, '..', 'docs', 'RAPPORT-SIMULATION-P2.md');
fs.writeFileSync(sortie, `${md.join('\n')}\n`);
console.log(md.slice(0, 20).join('\n'));
for (const v of verifs) console.log(`${v.ok ? 'OK    ' : 'ÉCHEC '} ${v.nom} — ${v.detail}`);
console.log(`\nRapport écrit dans ${path.relative(process.cwd(), sortie)}`);
process.exitCode = verifs.every((v) => v.ok) ? 0 : 1;
