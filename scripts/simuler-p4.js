'use strict';
/*
 * Simulation accélérée du jalon P4 : 90 jours dans le monde physique complet (20 villes,
 * 30 produits, ~600 marchés), 20 joueurs-robots, concurrents PNJ, événements, saisons.
 * Écrit docs/RAPPORT-SIMULATION-P4.md.
 *
 *   npm run simuler-p4            → 90 jours (quelques minutes)
 *   npm run simuler-p4 -- 30      → 30 jours (plus rapide)
 *
 * Aucun serveur n'est lancé : tout est calculé d'un coup. Le monde commence le lundi 2 février
 * 2026, 0 h (heure de Paris), avec les paramètres du jeu tels quels.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chargerRegles } = require('../server/regles');
const { Simulation } = require('../server/moteur/simulation');
const { creerRobotsP4 } = require('../server/robots-p4');
const { Stockage } = require('../server/stockage');
const argent = require('../server/moteur/argent');
const matiere = require('../server/moteur/matiere');
const compta = require('../server/moteur/compta');
const E = require('../server/moteur/entreprises');
const valorisation = require('../server/moteur/valorisation');
const concurrents = require('../server/moteur/concurrents');
const { heureLocale } = require('../server/temps-paris');

const H = 3600000;
const J = 86400000;
const jours = Number(process.argv[2]) || 90;
const regles = chargerRegles();
const P = regles.parametres;
const fuseau = P.temps.fuseau;
const t0 = Date.UTC(2026, 1, 1, 23, 0); // lundi 2 février 2026, 0 h à Paris

const sim = new Simulation(regles, null, { t0 });
const robots = creerRobotsP4(sim);
const stockage = new Stockage(':memory:');
const jourDe = (x) => heureLocale(x, fuseau).date;
const debutJour = (x) => { const h = heureLocale(x, fuseau); return Math.floor(x / 60000) * 60000 - (h.heure * 60 + h.minute) * 60000; };
const consommes = regles.produitsConsommes;
const groupe = (p) => regles.ressourceParId[p].consommation.groupe;

// ------------------------------------------------------------------ Relevés
const releves = [];
const temps = { pasMs: 0, pas: 0, robotsMs: 0, sauvegardeMs: 0, sauvegardes: 0, compactageMs: 0 };
const tailles = [];
// Lots des négociants PNJ : pris par un transporteur joueur, ou partis en convoi PNJ.
const lotsJoueurs = new Map(); // id de l'offre → { transporteur, remuneration }
const convoisJour = [];

function richesse(rb) {
  return valorisation.patrimoine(sim.etat, regles, rb.joueur).total;
}

function relever(jour) {
  const etat = sim.etat;
  let somme = 0;
  for (const a of Object.values(etat.agents)) somme += a.argent;
  // Satisfaction moyenne du jour, par ville et par produit consommé (consommé / besoin).
  const satisfaction = {};
  for (const v of regles.villes) {
    const pop = etat.agents[`pop:${v.id}`];
    satisfaction[v.id] = {};
    for (const p of consommes) satisfaction[v.id][p] = pop.satisfaction[p];
  }
  const r = {
    jour, masse: argent.masseMonetaire(etat), solde: argent.soldeTheorique(etat), somme,
    prix: Object.fromEntries(Object.entries(etat.marches).map(([k, m]) => [k, m.dernierPrix])),
    satisfaction,
    robots: Object.fromEntries(Object.entries(robots).map(([n, rb]) => [n, richesse(rb)])),
    ecartsMatiere: matiere.ecarts(etat, regles).map((e) => e.produit),
    reseau: etat.reseau ? { prixDetail: etat.reseau.prixDetail, prixGros: etat.reseau.prixGros, hier: etat.reseau.hier || null } : null,
    evenements: etat.evenements.liste.filter((e) => e.statut === 'actif').map((e) => ({ type: e.type, villes: e.villes, effets: e.effets })),
    concurrents: etat.idsEntreprises.map((id) => etat.agents[id]).filter((e) => e.concurrent).map((e) => ({ id: e.id, nom: e.nom, siege: e.siege, type: etat.sites[e.sites[0]] ? etat.sites[e.sites[0]].type : null })),
    controles: [],
  };
  for (const id of etat.idsEntreprises) {
    const ent = etat.agents[id];
    const stocks = E.valeurStocks(etat, ent);
    const actif = E.immobilisations(etat, ent).net + stocks + ent.argent;
    const passif = ent.compta.capital - ent.compta.dividendes + compta.resultatCumule(ent, stocks);
    if (compta.tresorerieTheorique(ent) !== ent.argent) r.controles.push(`${ent.nom} : trésorerie ≠ écritures`);
    if (Math.abs(actif - passif) >= 1) r.controles.push(`${ent.nom} : bilan déséquilibré de ${actif - passif} c`);
  }
  return r;
}

function suivreFret() {
  for (const o of sim.etat.fret.offres) {
    if (!o.pnj || !o.transporteur || lotsJoueurs.has(o.id)) continue;
    const t = sim.etat.agents[o.transporteur];
    if (t && t.type === 'entreprise') lotsJoueurs.set(o.id, { transporteur: t.nom, remuneration: o.remuneration, produit: o.produit });
  }
}

releves.push(relever(0));
const debut = Date.now();
for (let heure = 1; heure <= jours * 24; heure++) {
  const avantMs = sim.mesure.ms;
  const nAvant = sim.mesure.pas;
  sim.avancerJusqua(t0 + heure * H, { tailleLot: 1e9 });
  temps.pasMs += sim.mesure.ms - avantMs;
  temps.pas += sim.mesure.pas - nAvant;
  suivreFret();
  const d0 = process.hrtime.bigint();
  for (const rb of Object.values(robots)) { rb.fournirChantiers(); rb.gerer(heure); }
  temps.robotsMs += Number(process.hrtime.bigint() - d0) / 1e6;
  if (heure % 6 === 0) {
    const s0 = process.hrtime.bigint();
    stockage.sauverSimulation(sim);
    temps.sauvegardeMs += Number(process.hrtime.bigint() - s0) / 1e6;
    temps.sauvegardes += 1;
  }
  if (heure % 24 === 0) {
    const c0 = process.hrtime.bigint();
    stockage.compacter(P.historique, sim.etat.dernierPas, jourDe, debutJour);
    temps.compactageMs += Number(process.hrtime.bigint() - c0) / 1e6;
    releves.push(relever(heure / 24));
    if (sim.etat.statsConvois && sim.etat.statsConvois.hier) convoisJour.push(sim.etat.statsConvois.hier);
    const st = stockage.statistiques();
    tailles.push({ jour: heure / 24, etat: stockage.mesure.octets, lignes: Object.values(st.tables).reduce((a, b) => a + b, 0), tables: st.tables });
    if (process.stdout.isTTY) process.stdout.write(`\rJour ${heure / 24}/${jours}…`);
  }
}
const dureeMs = Date.now() - debut;
if (process.stdout.isTTY) process.stdout.write('\n');

// ------------------------------------------------------------------ Analyse
const R = releves;
const fin = R.at(-1);
const eur = (c) => `${Math.round(c / 100).toLocaleString('fr-FR')} €`;
const eur2 = (c) => (c ? `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : '—');
const pct = (x) => `${x >= 0 ? '+' : ''}${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const pct0 = (x) => `${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const rendement = (n) => fin.robots[n] / robots[n].joueur.capitalRecu - 1;
const moyenne = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const ecartType = (xs) => { const m = moyenne(xs); return Math.sqrt(moyenne(xs.map((x) => (x - m) ** 2))); };
function volatilite(n) {
  const v = [];
  for (let j = 1; j < R.length; j++) v.push(R[j].robots[n] / R[j - 1].robots[n] - 1);
  return ecartType(v);
}
const metiers = {};
for (const [n, rb] of Object.entries(robots)) (metiers[rb.metier] = metiers[rb.metier] || []).push(n);
const parMetier = Object.fromEntries(Object.entries(metiers).map(([m, ns]) => [m, {
  robots: ns, rendement: moyenne(ns.map(rendement)), min: Math.min(...ns.map(rendement)), max: Math.max(...ns.map(rendement)),
  volatilite: moyenne(ns.map(volatilite)),
}]));

// Les marchés (« ville|produit ») qu'un événement touche directement (pour expliquer un prix qui bouge).
function marchesTouches(ev) {
  const produits = new Set();
  for (const x of ev.effets) {
    if (x.produit) produits.add(x.produit);
    if (x.recette && regles.recetteParId[x.recette]) produits.add(regles.recetteParId[x.recette].sortie);
    if (x.type === 'cours') {
      for (const p of regles.ressources) if (p.exterieur && p.exterieur.indiceCours === x.cours) produits.add(p.id);
      for (const r of regles.recettes) if (r.indiceCours === x.cours) produits.add(r.sortie);
    }
    if (x.type === 'transport' || x.type === 'douane') for (const p of regles.ressources) produits.add(p.id);
  }
  const villes = ev.villes && ev.villes.length ? ev.villes : regles.villes.map((v) => v.id);
  const res = new Set();
  for (const v of villes) for (const p of produits) res.add(`${v}|${p}`);
  return res;
}

const verifs = [];
const verif = (nom, ok, detail) => verifs.push({ nom, ok: Boolean(ok), detail });

// 1. Argent.
const ecarts = R.filter((r) => r.masse !== r.solde || r.masse !== r.somme);
verif('Argent exactement conservé : masse = sources − puits = somme des comptes, chaque jour, au centime', ecarts.length === 0, ecarts.length ? `${ecarts.length} jour(s) en écart` : `${R.length} relevés exacts`);
const controles = R.flatMap((r) => r.controles.map((c) => `J${r.jour} ${c}`));
verif('Comptabilité de chaque entreprise (joueurs et PNJ) : trésorerie = écritures, bilan équilibré, chaque jour', controles.length === 0, controles.length ? controles.slice(0, 3).join(' ; ') : 'oui');
// 2. Matière.
const joursMatiere = R.filter((r) => r.ecartsMatiere.length);
verif('Matière exactement conservée : pour chaque produit, stock initial + production + importations − consommation − exportations − pertes = stock final, chaque jour', joursMatiere.length === 0,
  joursMatiere.length ? `J${joursMatiere[0].jour} : ${joursMatiere[0].ecartsMatiere.join(', ')}` : `${regles.ressources.length} produits × ${R.length} relevés exacts`);
// 3. Chaque filière fonctionne seule : les habitants trouvent leurs essentiels.
const satMin = {};
for (const p of consommes) satMin[p] = Math.min(...R.slice(2).map((r) => moyenne(regles.villes.map((v) => r.satisfaction[v.id][p]))));
const satVilleMin = {};
for (const p of consommes) satVilleMin[p] = Math.min(...R.slice(2).flatMap((r) => regles.villes.map((v) => r.satisfaction[v.id][p])));
const essentiels = consommes.filter((p) => groupe(p) === 'essentiel');
const essKO = essentiels.filter((p) => satMin[p] < 0.9);
verif('Chaque filière fonctionne seule : les essentiels (pain, carburant, électricité...) servis à 90 % au moins (moyenne des villes, chaque jour à partir du J2)', essKO.length === 0,
  essentiels.map((p) => `${regles.ressourceParId[p].nom.toLowerCase()} ${pct0(satMin[p])}`).join(', '));
// 4. Une entrée débutant rentable par filière (robot de la filière, sinon estimation d'un projet débutant à la fin).
const ctxFin = sim.contexte(sim.etat.dernierPas);
const parFiliere = [];
for (const f of regles.filieres) {
  const rb = Object.values(robots).find((x) => x.filiere === f.id);
  const estimations = [];
  for (const typeId of f.debutant) for (const v of regles.villes) {
    const e = concurrents.estimer(ctxFin, v.id, typeId);
    if (e) estimations.push(e);
  }
  estimations.sort((a, b) => b.marge - a.marge);
  const meilleure = estimations[0] || null;
  parFiliere.push({ f, robot: rb ? rb.pseudo : null, rendement: rb ? rendement(rb.pseudo) : null, meilleure });
}
const sansEntree = parFiliere.filter((x) => !((x.rendement !== null && x.rendement > 0) || (x.meilleure && x.meilleure.marge > 0.05)));
verif('Chaque filière a une entrée débutant rentable (son robot gagne de l\'argent, ou un site débutant y dégage plus de 5 % de marge aux prix de fin de période)', sansEntree.length === 0,
  sansEntree.length ? `sans entrée rentable : ${sansEntree.map((x) => x.f.nom).join(', ')}` : 'les 12 filières');
// 5. Aucune n'est scandaleusement rentable.
const maxGain = Math.max(...Object.keys(robots).map(rendement));
const tropRentables = parFiliere.filter((x) => x.meilleure && x.meilleure.marge > 0.6);
verif(`Aucune filière scandaleusement rentable : aucun robot ne gagne plus de 100 % en ${jours} jours, aucun site débutant à plus de 60 % de marge`, maxGain < 1 && tropRentables.length === 0,
  `meilleur robot ${pct(maxGain)}${tropRentables.length ? ` ; trop rentables : ${tropRentables.map((x) => `${x.f.nom} (${pct0(x.meilleure.marge)})`).join(', ')}` : ''}`);
// 6. Prix bornés (hors marchés touchés par un événement en cours).
const derives = [];
for (const k of Object.keys(fin.prix)) {
  const ref = R[2].prix[k];
  if (!ref) continue;
  for (const r of R.slice(2)) {
    const x = r.prix[k];
    if (!x || (x / ref <= 2.5 && x / ref >= 0.4)) continue;
    const touches = new Set();
    for (const ev of [...R[r.jour - 1].evenements, ...r.evenements]) for (const m of marchesTouches(ev)) touches.add(m);
    if (!touches.has(k)) { derives.push(`${k} J${r.jour} (${eur2(ref)} → ${eur2(x)})`); break; }
  }
}
const nbMarchesActifs = Object.keys(fin.prix).filter((k) => R[2].prix[k]).length;
verif('Prix bornés : sur chaque marché actif, entre 0,4 et 2,5 fois le niveau du J2 (hors marchés touchés par un événement en cours)', derives.length === 0,
  derives.length ? `${derives.length} marché(s) : ${derives.slice(0, 5).join(', ')}` : `${nbMarchesActifs} marchés actifs, aucun dépassement`);
// 7. Le fret PNJ fait travailler les transporteurs joueurs.
const lotsJ = [...lotsJoueurs.values()];
const transp = parMetier.transporteur;
const convois = convoisJour.reduce((a, c) => ({ convois: a.convois + c.convois, vehicules: a.vehicules + c.vehicules, lots: a.lots + c.lots }), { convois: 0, vehicules: 0, lots: 0 });
verif('Le fret des négociants PNJ fait travailler les transporteurs joueurs (lots pris par les joueurs, transporteurs rentables)', lotsJ.length > 0 && transp.rendement > 0,
  `${lotsJ.length} lots PNJ transportés par les joueurs (${eur(lotsJ.reduce((a, l) => a + l.remuneration, 0))}), ${convois.lots} par les convois PNJ ; rendement moyen des transporteurs ${pct(transp.rendement)}`);
// 8. Reprises de P3.
verif('Les passifs ne perdent ni ne gagnent rien (aucun coût caché)', metiers.passif.every((n) => Math.abs(rendement(n)) < 1e-9), metiers.passif.map((n) => pct(rendement(n))).join(', '));
const capitalCree = sim.etat.flux.totaux.capital_joueurs;
const capitalRecu = Object.values(robots).reduce((s, rb) => s + rb.joueur.capitalRecu, 0);
verif("Pas de boucle d'argent infini : le seul argent créé pour les joueurs est leur capital de départ", capitalCree === capitalRecu, `capital créé ${eur(capitalCree)} = reçu ${eur(capitalRecu)}`);
const masseVar = fin.masse / R[0].masse - 1;
verif('Masse monétaire stable (±30 % sur la période)', Math.abs(masseVar) <= 0.3, pct(masseVar));
const evsVus = new Set();
for (const ev of sim.etat.evenements.liste) evsVus.add(ev.id);
verif('Le monde vit : des événements ont lieu (au moins 5 sur la période)', evsVus.size >= 5, `${evsVus.size} événements`);
// 9. Coût.
const msPas = temps.pasMs / temps.pas;
verif("Coût d'un pas : moyenne < 10 ms", msPas < 10, `${msPas.toFixed(2)} ms en moyenne, ${sim.mesure.max.toFixed(1)} ms au plus`);
const tFin = tailles.at(-1);
const t30 = tailles.find((x) => x.jour === Math.max(1, jours - 30)) || tailles[0];
verif("Taille de l'état < 3 Mo, et croissance < 10 % sur les 30 derniers jours", tFin.etat < 3e6 && tFin.etat / t30.etat - 1 < 0.1, `${(tFin.etat / 1024).toFixed(0)} Ko (J${t30.jour} : ${(t30.etat / 1024).toFixed(0)} Ko)`);

// ------------------------------------------------------------------ Rapport
const md = [];
md.push(`# Rapport de simulation P4 — ${jours} jours, monde physique complet, 20 joueurs-robots`, '');
md.push(`Généré par \`npm run simuler-p4\` le ${new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}. Aucun serveur lancé : tout est calculé d'un coup.`, '');
md.push(`- Période : ${jours} jours à partir du lundi 2 février 2026, 0 h (heure de Paris) — **${temps.pas.toLocaleString('fr-FR')} pas** de 5 minutes, calculés en **${(dureeMs / 1000).toFixed(0)} s**.`);
md.push(`- Monde : ${regles.villes.length} villes, ${regles.ressources.length} produits, ${Object.keys(sim.etat.marches).length} marchés ; ${regles.etablissements.length} établissements PNJ, ${regles.distributeurs.length} négociants, ${regles.douanes.length} ports et postes frontière, ${regles.transporteurs.length} transporteurs PNJ, un réseau électrique.`);
md.push(`- Paramètres du jeu tels quels (\`regles/\`), y compris les ${P.evenements.joursCalmeDebut} jours calmes du début (ni événement aléatoire ni nouveau concurrent PNJ).`);
md.push('- Les robots jouent comme des humains : mêmes actions que l\'interface, une fois par heure de jeu, et ne lisent que ce qu\'un joueur voit. Code : `server/robots-p4.js` (repris de P3, mis à jour pour les chantiers, l\'électricité et les nouveaux véhicules).');
md.push('- La base est sauvegardée toutes les 6 h (SQLite en mémoire) et compactée chaque jour, comme en production.', '');

md.push('## Vérifications', '', '| Vérification | Résultat | Détail |', '|---|---|---|');
for (const v of verifs) md.push(`| ${v.nom} | ${v.ok ? '✅ OK' : '❌ ÉCHEC'} | ${v.detail} |`);

md.push('', '## Bilan matière (sur toute la période)', '', 'Unités de chaque produit. « Stock » = tout ce qui existe physiquement : stocks des PNJ et des habitants, sites et véhicules des joueurs, lots en route. L\'électricité ne se stocke pas : elle est produite et consommée dans le même pas (pertes en ligne comprises).', '');
md.push('| Produit | Stock initial | Production | Importations | Consommation | Exportations | Pertes | Stock final | Écart |', '|---|---|---|---|---|---|---|---|---|');
const fmt = (x) => Math.round(x).toLocaleString('fr-FR');
for (const [p, l] of Object.entries(matiere.bilan(sim.etat, regles))) {
  md.push(`| ${regles.ressourceParId[p].nom} (${regles.ressourceParId[p].symbole}) | ${fmt(l.initial)} | ${fmt(l.production)} | ${fmt(l.importations)} | ${fmt(l.consommation)} | ${fmt(l.exportations)} | ${fmt(l.pertes)} | ${fmt(l.final)} | ${l.ecartRelatif < 1e-7 ? 'exact' : `**${l.ecart.toFixed(3)}**`} |`);
}

md.push('', '## Satisfaction des habitants', '', 'Part du besoin servie, moyenne des villes : la plus basse de la période (à partir du J2) et en fin de période ; entre parenthèses, la ville la plus mal servie un jour donné.', '');
md.push('| Produit | Groupe | Plus basse (moyenne des villes) | Ville la plus mal servie | Fin de période |', '|---|---|---|---|---|');
for (const p of consommes) md.push(`| ${regles.ressourceParId[p].nom} | ${P.groupesDemande[groupe(p)].nom} | ${pct0(satMin[p])} | ${pct0(satVilleMin[p])} | ${pct0(moyenne(regles.villes.map((v) => fin.satisfaction[v.id][p])))} |`);

md.push('', '## Rentabilité par filière (entrée débutant)', '', 'Pour chaque filière : le robot qui y débute (site débutant, emplacement loué, capital de 99 000 €), et la meilleure estimation d\'un site débutant aux prix de fin de période (effectif aux deux tiers, intrants et électricité au prix du marché, salaires, loyer).', '');
md.push('| Filière | Robot | Rendement du robot | Meilleur site débutant (ville) | Marge estimée | Capital nécessaire |', '|---|---|---|---|---|---|');
for (const x of parFiliere) {
  const m = x.meilleure;
  md.push(`| ${x.f.nom} | ${x.robot || '—'} | ${x.rendement === null ? '—' : pct(x.rendement)} | ${m ? `${regles.siteParId[m.type].nom} (${regles.villeParId[m.ville].nom})` : '—'} | ${m ? pct(m.marge) : '—'} | ${m ? eur(m.besoinCapital) : '—'} |`);
}

md.push('', '## Rentabilité par métier', '');
md.push('Richesse = **patrimoine** tel qu\'affiché au classement. Rendement = richesse finale ÷ capital de départ reçu − 1. Volatilité = écart type des variations quotidiennes de richesse.', '');
md.push('| Métier | Robots | Rendement moyen | Du moins bon au meilleur | Volatilité quotidienne moyenne |', '|---|---|---|---|---|');
for (const [m, x] of Object.entries(parMetier)) md.push(`| **${m}** | ${x.robots.length} | **${pct(x.rendement)}** | ${pct(x.min)} → ${pct(x.max)} | ${pct0(x.volatilite)} |`);
md.push('', `| Robot | Métier | J0 | J${Math.round(jours / 3)} | J${Math.round((2 * jours) / 3)} | J${jours} | Rendement |`, '|---|---|---|---|---|---|---|');
for (const [n, rb] of Object.entries(robots)) {
  const pts = [0, Math.round(jours / 3), Math.round((2 * jours) / 3), jours].map((j) => eur(R[j].robots[n]));
  md.push(`| ${n} | ${rb.metier} | ${pts.join(' | ')} | **${pct(rendement(n))}** |`);
}
const refus = Object.entries(robots).flatMap(([n, rb]) => Object.entries(rb.erreurs).map(([k, c]) => `${n} — ${k} (${c} fois)`));
md.push('', `Actions refusées par le jeu : ${refus.length ? refus.slice(0, 15).map((x) => `\n- ${x}`).join('') : 'aucune.'}`);

md.push('', '## Activité du fret', '');
const parProduitJ = {};
for (const l of lotsJ) parProduitJ[l.produit] = (parProduitJ[l.produit] || 0) + 1;
md.push(`- Lots des négociants PNJ transportés par les **joueurs** : **${lotsJ.length}**, pour ${eur(lotsJ.reduce((a, l) => a + l.remuneration, 0))} de rémunération (${Object.entries(parProduitJ).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p, n]) => `${regles.ressourceParId[p].nom.toLowerCase()} ${n}`).join(', ')}).`);
md.push(`- Lots emmenés par les **convois PNJ** (non pris à temps) : **${convois.lots}**, en ${convois.convois} convois (${convois.vehicules} véhicules loués, carburant brûlé et chauffeurs payés comme pour un joueur).`);
md.push(`- Missions des transporteurs robots : ${Object.values(robots).filter((rb) => rb.metier === 'transporteur').map((rb) => `${rb.pseudo} ${rb.missions}`).join(', ')}.`);

md.push('', '## Électricité', '');
const rs = sim.etat.reseau;
md.push(`Prix au détail en fin de période : ${eur2(rs.prixDetail)} le MWh (gros ${eur2(rs.prixGros)}). Pertes en ligne : ${pct0(P.reseau.pertes)}.`);

md.push('', '## Prix (dernier échange, relevé à minuit)', '', `| Marché | J2 | J${Math.round(jours / 3)} | J${Math.round((2 * jours) / 3)} | J${jours} |`, '|---|---|---|---|---|');
const suivis = [['paris', 'pain'], ['paris', 'farine'], ['reims', 'cereales'], ['lyon', 'carburant'], ['marseille', 'carburant'], ['clermont-ferrand', 'bois'], ['nantes', 'meubles'], ['bordeaux', 'vin'], ['rennes', 'fromage'], ['lille', 'electromenager'], ['lyon', 'beton'], ['metz', 'acier'], ['le-havre', 'emballages'], ['limoges', 'viande'], ['reims', 'sucre']];
for (const [v, p] of suivis) {
  const k = `${v}|${p}`;
  md.push(`| ${regles.ressourceParId[p].nom} · ${regles.villeParId[v].nom} | ${[2, Math.round(jours / 3), Math.round((2 * jours) / 3), jours].map((j) => eur2(R[j].prix[k])).join(' | ')} |`);
}

md.push('', '## Masse monétaire', '', '| Jour | Masse | Sources − puits | Somme des comptes | Identité |', '|---|---|---|---|---|');
for (const j of [0, 1, Math.round(jours / 3), Math.round((2 * jours) / 3), jours]) {
  const r = R[j];
  md.push(`| J${j} | ${eur(r.masse)} | ${eur(r.solde)} | ${eur(r.somme)} | ${r.masse === r.solde && r.masse === r.somme ? 'exacte' : '**ÉCART**'} |`);
}
const fl = sim.etat.flux.totaux;
md.push('', 'Sources et puits cumulés sur la période :', '', '| Catégorie | Type | Montant |', '|---|---|---|');
for (const [c, d] of Object.entries(argent.CATEGORIES)) if (fl[c]) md.push(`| ${d.nom} | ${d.type} | ${eur(fl[c])} |`);

md.push('', '## Concurrents PNJ et événements', '');
md.push(`En fin de période : **${fin.concurrents.length}** entreprise(s) PNJ — ${fin.concurrents.map((c) => `${c.nom} (${regles.siteParId[c.type] ? regles.siteParId[c.type].nom.toLowerCase() : '?'}, ${regles.villeParId[c.siege].nom})`).join(', ') || 'aucune'}.`);
md.push(`Entreprises fermées : ${sim.etat.entreprisesFermees.map((f) => `${f.nom} (${f.raison}${f.concurrent ? ', PNJ' : ''})`).join(', ') || 'aucune'}.`);
md.push(`Événements : ${sim.etat.evenements.liste.map((e) => `${e.nom} (${e.villes.length ? e.villes.map((v) => regles.villeParId[v].nom).join(', ') : 'France'}, J${Math.floor((e.debutT - t0) / J)}, ${e.statut})`).join(' ; ') || 'aucun'}.`);

md.push('', '## Taille des données et coût du calcul', '', '| Mesure | Valeur |', '|---|---|');
md.push(`| Pas calculés | ${temps.pas.toLocaleString('fr-FR')} |`);
md.push(`| Temps moyen d'un pas (${Object.keys(sim.etat.agents).length} agents, ${Object.keys(sim.etat.marches).length} marchés, ${sim.etat.idsEntreprises.length} entreprises, ${Object.keys(sim.etat.sites).length} sites, ${Object.keys(sim.etat.vehicules).length} véhicules) | **${msPas.toFixed(2)} ms** |`);
md.push(`| Pas le plus long | ${sim.mesure.max.toFixed(1)} ms |`);
md.push(`| Décisions des 20 robots | ${(temps.robotsMs / 1000).toFixed(1)} s au total |`);
md.push(`| Sauvegarde (état + historique, SQLite) | ${(temps.sauvegardeMs / temps.sauvegardes).toFixed(1)} ms en moyenne (${temps.sauvegardes} sauvegardes) |`);
md.push(`| Compactage quotidien | ${(temps.compactageMs / jours).toFixed(1)} ms en moyenne |`);
md.push(`| Taille de l'état (JSON) : J1 → J${t30.jour} → J${jours} | ${(tailles[0].etat / 1024).toFixed(0)} Ko → ${(t30.etat / 1024).toFixed(0)} Ko → **${(tFin.etat / 1024).toFixed(0)} Ko** |`);
md.push(`| Lignes en base : J${t30.jour} → J${jours} | ${t30.lignes.toLocaleString('fr-FR')} → ${tFin.lignes.toLocaleString('fr-FR')} |`);

md.push('', '## Ce que cette simulation ne prouve pas', '',
  '- Elle suit **une seule** suite de tirages au sort (la graine du monde).',
  '- Les robots jouent des stratégies simples ; des humains feront mieux (ou pire). Un seul robot par filière : son rendement dépend aussi de la ville choisie.',
  '- 90 jours de février à mai : les effets de l\'été (moisson, vendanges, vacances) ne sont pas couverts.');

const sortie = path.join(__dirname, '..', 'docs', 'RAPPORT-SIMULATION-P4.md');
fs.writeFileSync(sortie, `${md.join('\n')}\n`);
stockage.fermer();
for (const v of verifs) console.log(`${v.ok ? 'OK    ' : 'ÉCHEC '} ${v.nom} — ${v.detail}`);
console.log('\nRendements :', Object.entries(parMetier).map(([m, x]) => `${m} ${pct(x.rendement)}`).join(' | '));
console.log(Object.keys(robots).map((n) => `${n} ${pct(rendement(n))}`).join('\n'));
console.log(parFiliere.map((x) => `${x.f.id}: ${x.meilleure ? `${x.meilleure.type}@${x.meilleure.ville} ${pct(x.meilleure.marge)}` : '—'}`).join('\n'));
if (process.env.DETAIL) {
  for (const p of essentiels) {
    const pires = R.slice(2).map((r) => ({ j: r.jour, m: moyenne(regles.villes.map((v) => r.satisfaction[v.id][p])), v: regles.villes.map((v) => [v.id, r.satisfaction[v.id][p]]).sort((a, b) => a[1] - b[1]).slice(0, 3) })).sort((a, b) => a.m - b.m).slice(0, 4);
    console.log(p, pires.map((x) => `J${x.j} ${pct0(x.m)} [${x.v.map(([v, q]) => `${v} ${pct0(q)}`).join(', ')}] ev: ${R[x.j].evenements.map((e) => e.type + '@' + e.villes.join('/')).join(' ')}`).join('\n  '));
  }
}
console.log(`\nRapport écrit dans ${path.relative(process.cwd(), sortie)} (${(dureeMs / 1000).toFixed(0)} s)`);
process.exitCode = verifs.every((v) => v.ok) ? 0 : 1;
