'use strict';
/*
 * Simulation accélérée du jalon P3 : 90 jours, 20 joueurs-robots, concurrents PNJ, événements,
 * saisons, compactage de la base. Écrit docs/RAPPORT-SIMULATION-P3.md.
 *
 *   npm run simuler-p3            → 90 jours
 *   npm run simuler-p3 -- 30      → 30 jours (plus rapide)
 *
 * Aucun serveur n'est lancé : tout est calculé d'un coup (environ une minute pour 90 jours).
 * Le monde commence le lundi 2 février 2026, 0 h (heure de Paris), avec les paramètres du jeu
 * tels quels (y compris les 30 jours calmes du début : ni événement aléatoire, ni concurrent).
 */
const fs = require('node:fs');
const path = require('node:path');
const { chargerRegles } = require('../server/regles');
const { Simulation } = require('../server/moteur/simulation');
const { creerRobotsP3 } = require('../server/robots-p3');
const { Stockage } = require('../server/stockage');
const argent = require('../server/moteur/argent');
const compta = require('../server/moteur/compta');
const E = require('../server/moteur/entreprises');
const valorisation = require('../server/moteur/valorisation');
const { heureLocale } = require('../server/temps-paris');

const H = 3600000;
const J = 86400000;
const jours = Number(process.argv[2]) || 90;
const regles = chargerRegles();
const P = regles.parametres;
const fuseau = P.temps.fuseau;
const t0 = Date.UTC(2026, 1, 1, 23, 0); // lundi 2 février 2026, 0 h à Paris

const sim = new Simulation(regles, null, { t0 });
const robots = creerRobotsP3(sim);
const stockage = new Stockage(':memory:');
const jourDe = (x) => heureLocale(x, fuseau).date;
const debutJour = (x) => { const h = heureLocale(x, fuseau); return Math.floor(x / 60000) * 60000 - (h.heure * 60 + h.minute) * 60000; };

// ------------------------------------------------------------------ Relevés
const releves = [];
const temps = { pasMs: 0, pas: 0, robotsMs: 0, sauvegardeMs: 0, sauvegardes: 0, compactageMs: 0 };
const tailles = [];
const suivis = [['paris', 'pain'], ['paris', 'farine'], ['rennes', 'cereales'], ['lyon', 'carburant'], ['marseille', 'carburant'], ['dijon', 'bois'], ['nantes', 'meubles'], ['bordeaux', 'planches']];

function richesse(rb) {
  return valorisation.patrimoine(sim.etat, regles, rb.joueur).total;
}

function relever(jour) {
  const etat = sim.etat;
  let somme = 0;
  for (const a of Object.values(etat.agents)) somme += a.argent;
  const r = {
    jour, masse: argent.masseMonetaire(etat), solde: argent.soldeTheorique(etat), somme,
    prix: Object.fromEntries(Object.entries(etat.marches).map(([k, m]) => [k, m.dernierPrix])),
    satisfaction: Object.fromEntries(regles.villes.map((v) => [v.id, etat.agents[`pop:${v.id}`].satisfaction.pain])),
    robots: Object.fromEntries(Object.entries(robots).map(([n, rb]) => [n, richesse(rb)])),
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

// Suivi des événements : prix des produits touchés au début, au plus haut/bas, à la fin.
const suiviEv = {};
function produitsTouches(ev) {
  const res = [];
  const villes = ev.villes.length ? ev.villes : ['paris', 'lyon', 'marseille'];
  for (const e of ev.effets) {
    let produit = null;
    if (e.type === 'production' || e.type === 'demande') produit = e.produit;
    else if (e.type === 'cout') produit = regles.recetteParId[e.recette].sortie;
    else if (e.type === 'cours') produit = regles.recettes.find((r) => r.indiceCours === e.cours && r.type === 'import' && r.sortie !== 'petrole')?.sortie || null;
    if (produit) for (const v of villes) res.push(`${v}|${produit}`);
  }
  return [...new Set(res)];
}
function suivreEvenements() {
  for (const ev of sim.etat.evenements.liste) {
    let s = suiviEv[ev.id];
    if (!s && (ev.statut === 'rumeur' || ev.statut === 'actif')) {
      s = suiviEv[ev.id] = { ev, marches: {}, rumeur: ev.statut === 'rumeur' };
      for (const k of produitsTouches(ev)) s.marches[k] = { avant: sim.etat.marches[k].dernierPrix, max: 0, min: Infinity, fin: null };
    }
    if (!s) continue;
    if (ev.statut === 'actif') {
      for (const [k, m] of Object.entries(s.marches)) {
        const p = sim.etat.marches[k].dernierPrix;
        if (p) { m.max = Math.max(m.max, p); m.min = Math.min(m.min, p); }
      }
    }
    if (['termine', 'dementi', 'annule'].includes(ev.statut) && !s.fini) {
      s.fini = true;
      for (const [k, m] of Object.entries(s.marches)) m.fin = sim.etat.marches[k].dernierPrix;
    }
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
  suivreEvenements();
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
    const st = stockage.statistiques();
    tailles.push({ jour: heure / 24, etat: stockage.mesure.octets, lignes: Object.values(st.tables).reduce((a, b) => a + b, 0), tables: st.tables });
  }
}
const dureeMs = Date.now() - debut;

// ------------------------------------------------------------------ Analyse
const R = releves;
const fin = R.at(-1);
const eur = (c) => `${Math.round(c / 100).toLocaleString('fr-FR')} €`;
const eur2 = (c) => (c ? `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : '—');
const pct = (x) => `${x >= 0 ? '+' : ''}${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const rendement = (n) => fin.robots[n] / robots[n].joueur.capitalRecu - 1;
const moyenne = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const ecartType = (xs) => { const m = moyenne(xs); return Math.sqrt(moyenne(xs.map((x) => (x - m) ** 2))); };

// Volatilité : écart type des variations quotidiennes de richesse (risque pris).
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

const verifs = [];
const verif = (nom, ok, detail) => verifs.push({ nom, ok: Boolean(ok), detail });

const ecarts = R.filter((r) => r.masse !== r.solde || r.masse !== r.somme);
verif('Argent exactement conservé : masse = sources − puits = somme des comptes, chaque jour, au centime', ecarts.length === 0, ecarts.length ? `${ecarts.length} jour(s) en écart` : `${R.length} relevés exacts`);
const controles = R.flatMap((r) => r.controles.map((c) => `J${r.jour} ${c}`));
verif('Comptabilité de chaque entreprise (joueurs et PNJ) : trésorerie = écritures, bilan équilibré, chaque jour', controles.length === 0, controles.length ? controles.slice(0, 3).join(' ; ') : 'oui');
const trois = ['producteur', 'transporteur', 'speculateur'].map((m) => parMetier[m].rendement);
verif('Les trois métiers sont rentables (rendement moyen > 0)', trois.every((x) => x > 0), `producteurs ${pct(trois[0])}, transporteurs ${pct(trois[1])}, spéculateurs ${pct(trois[2])}`);
const rapport = Math.max(...trois) / Math.max(1e-9, Math.min(...trois));
verif('Aucun métier ne domine : le meilleur rendement moyen ne dépasse pas 2 fois le moins bon', trois.every((x) => x > 0) && rapport <= 2, `rapport ${rapport.toFixed(2)}`);
const spec = parMetier.speculateur;
verif('La spéculation paie, mais elle est risquée : rendement moyen > 0 et volatilité quotidienne au-dessus de celle des producteurs', spec.rendement > 0 && spec.volatilite > parMetier.producteur.volatilite,
  `rendement ${pct(spec.rendement)} (de ${pct(spec.min)} à ${pct(spec.max)}), volatilité ${pct(spec.volatilite)} contre ${pct(parMetier.producteur.volatilite)} pour les producteurs`);
const maxGain = Math.max(...Object.keys(robots).map(rendement));
verif(`Pas d'enrichissement démesuré : aucun robot ne gagne plus de 100 % en ${jours} jours`, maxGain < 1, `meilleur : ${pct(maxGain)}`);
verif('Les passifs ne perdent ni ne gagnent rien (aucun coût caché)', metiers.passif.every((n) => Math.abs(rendement(n)) < 1e-9), metiers.passif.map((n) => pct(rendement(n))).join(', '));
const fermees = sim.etat.entreprisesFermees;
const malad = fermees.find((f) => robots['maladroit-clermont'].entreprises.includes(f.id) || /Catastrophe/.test(f.nom));
verif("Le maladroit fait faillite : liquidation, caution, dette effacée tracée, puis il refonde", malad && malad.raison === 'faillite' && robots['maladroit-clermont'].refonde,
  malad ? `liquidée le J${Math.round((malad.fermeLe - t0) / J)} : stocks ${eur(malad.ventes)}, caution ${eur(malad.caution)}, dette effacée ${eur(malad.efface)}` : 'pas de faillite');
const capitalCree = sim.etat.flux.totaux.capital_joueurs;
const capitalRecu = Object.values(robots).reduce((s, rb) => s + rb.joueur.capitalRecu, 0);
verif("Pas de boucle d'argent infini : le seul argent créé pour les joueurs est leur capital de départ", capitalCree === capitalRecu, `capital créé ${eur(capitalCree)} = reçu ${eur(capitalRecu)}`);
const derives = [];
for (const [v, p] of suivis) {
  const k = `${v}|${p}`;
  const ref = R[1].prix[k];
  for (const r of R.slice(1)) if (ref && r.prix[k] && (r.prix[k] / ref > 2.5 || r.prix[k] / ref < 0.4)) derives.push(`${k} J${r.jour}`);
}
verif('Ni effondrement ni emballement : les prix suivis restent entre 0,4 et 2,5 fois leur niveau du J1', derives.length === 0, derives.length ? derives.slice(0, 4).join(', ') : 'oui');
const satMin = Math.min(...R.slice(1).map((r) => Math.min(...Object.values(r.satisfaction))));
verif('Les habitants ont leur pain (satisfaction ≥ 90 % partout, chaque jour)', satMin >= 0.9, `minimum ${pct(satMin).replace('+', '')}`);
const masseVar = fin.masse / R[0].masse - 1;
verif('Masse monétaire stable (±30 % sur la période)', Math.abs(masseVar) <= 0.3, pct(masseVar));
const nbConc = fin.concurrents.length;
const parVilleConc = {};
for (const c of fin.concurrents) parVilleConc[c.siege] = (parVilleConc[c.siege] || 0) + 1;
verif('Des concurrents PNJ occupent le terrain sans l\'écraser (1 à max, au plus 1 par ville)', nbConc >= 1 && nbConc <= P.concurrents.max && Object.values(parVilleConc).every((x) => x <= P.concurrents.maxParVille), `${nbConc} en fin de période`);
const evs = Object.values(suiviEv);
verif('Le monde vit : des événements ont lieu (au moins 5 sur la période)', evs.length >= 5, `${evs.length} événements (dont ${evs.filter((s) => s.rumeur).length} annoncés par une rumeur)`);
const t30 = tailles.find((x) => x.jour === Math.max(1, jours - 30)) || tailles[0];
const tFin = tailles.at(-1);
verif("Taille de l'état bornée : moins de 1,5 Mo, et croissance < 10 % sur les 30 derniers jours", tFin.etat < 1.5e6 && tFin.etat / t30.etat - 1 < 0.1, `${(tFin.etat / 1024).toFixed(0)} Ko (J${t30.jour} : ${(t30.etat / 1024).toFixed(0)} Ko)`);
const msPas = temps.pasMs / temps.pas;
verif('Coût d\'un pas faible (moyenne < 5 ms)', msPas < 5, `${msPas.toFixed(2)} ms en moyenne, ${sim.mesure.max.toFixed(1)} ms au plus`);

// ------------------------------------------------------------------ Rapport
const md = [];
md.push(`# Rapport de simulation P3 — ${jours} jours, 20 joueurs-robots, monde vivant`, '');
md.push(`Généré par \`npm run simuler-p3\` le ${new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}. Aucun serveur lancé : tout est calculé d'un coup.`, '');
md.push(`- Période : ${jours} jours à partir du lundi 2 février 2026, 0 h (heure de Paris) — **${temps.pas.toLocaleString('fr-FR')} pas** de 5 minutes, calculés en **${(dureeMs / 1000).toFixed(0)} s**.`);
md.push(`- Paramètres du jeu tels quels (\`regles/\`), y compris les ${P.evenements.joursCalmeDebut} jours calmes du début (ni événement aléatoire ni nouveau concurrent PNJ) : le monde « s'anime » à partir du J${P.evenements.joursCalmeDebut}.`);
md.push('- Les robots jouent comme des humains : mêmes actions que l\'interface, une fois par heure de jeu, et ne lisent que ce qu\'un joueur voit (prix, carnets, offres de fret, journal, fiches des événements). Code : `server/robots-p3.js`.');
md.push('- La base est sauvegardée toutes les 6 h (SQLite en mémoire) et compactée chaque jour, comme en production.', '');

md.push('## Vérifications', '', '| Vérification | Résultat | Détail |', '|---|---|---|');
for (const v of verifs) md.push(`| ${v.nom} | ${v.ok ? '✅ OK' : '❌ ÉCHEC'} | ${v.detail} |`);

md.push('', '## Rentabilité par métier', '');
md.push('Richesse = **patrimoine** tel qu\'affiché au classement : fortune personnelle + trésorerie, stocks au prix de marché **prudent** et biens (valeur nette) des entreprises. Rendement = richesse finale ÷ capital de départ reçu − 1. Volatilité = écart type des variations quotidiennes de richesse (le risque pris).', '');
md.push('| Métier | Robots | Rendement moyen | Du moins bon au meilleur | Volatilité quotidienne moyenne |', '|---|---|---|---|---|');
for (const [m, x] of Object.entries(parMetier)) md.push(`| **${m}** | ${x.robots.length} | **${pct(x.rendement)}** | ${pct(x.min)} → ${pct(x.max)} | ${pct(x.volatilite).replace('+', '')} |`);
md.push('', `| Robot | Métier | J0 | J${Math.round(jours / 3)} | J${Math.round((2 * jours) / 3)} | J${jours} | Rendement |`, '|---|---|---|---|---|---|---|');
for (const [n, rb] of Object.entries(robots)) {
  const pts = [0, Math.round(jours / 3), Math.round((2 * jours) / 3), jours].map((j) => eur(R[j].robots[n]));
  md.push(`| ${n} | ${rb.metier} | ${pts.join(' | ')} | **${pct(rendement(n))}** |`);
}
const missions = Object.values(robots).filter((rb) => rb.metier === 'transporteur').map((rb) => `${rb.pseudo} ${rb.missions}`);
const paris = Object.values(robots).filter((rb) => rb.paris !== undefined).map((rb) => `${rb.pseudo} ${rb.paris}`);
md.push('', `Missions de fret : ${missions.join(', ')}. Paris des spéculateurs « événements » : ${paris.join(', ')}.`);
const refus = Object.entries(robots).flatMap(([n, rb]) => Object.entries(rb.erreurs).map(([k, c]) => `${n} — ${k} (${c} fois)`));
md.push('', `Actions refusées par le jeu : ${refus.length ? refus.slice(0, 15).map((x) => `\n- ${x}`).join('') : 'aucune.'}`);

md.push('', '## Événements et leurs effets', '');
md.push('Prix du dernier échange, au début de l\'événement (ou de la rumeur), au plus haut et au plus bas pendant l\'événement, et à sa fin.', '');
md.push('| Événement | Lieu | Début | Durée | Statut final | Marché | Avant | Plus haut | Plus bas | Fin |', '|---|---|---|---|---|---|---|---|---|---|');
for (const s of evs) {
  const ev = s.ev;
  const lieu = ev.villes.length ? ev.villes.map((v) => regles.villeParId[v].nom).join(', ') : 'France';
  const marches = Object.entries(s.marches);
  if (!marches.length) md.push(`| ${ev.nom}${s.rumeur ? ' (rumeur)' : ''} | ${lieu} | J${Math.floor((ev.debutT - t0) / J)} | ${ev.dureeH} h | ${ev.statut} | — | | | | |`);
  for (const [k, m] of marches) {
    const [v, p] = k.split('|');
    md.push(`| ${ev.nom}${s.rumeur ? ' (rumeur)' : ''} | ${lieu} | J${Math.floor((ev.debutT - t0) / J)} | ${ev.dureeH} h | ${ev.statut} | ${regles.ressourceParId[p].nom} · ${regles.villeParId[v].nom} | ${eur2(m.avant)} | ${m.max ? eur2(m.max) : '—'} | ${Number.isFinite(m.min) ? eur2(m.min) : '—'} | ${eur2(m.fin)} |`);
  }
}

md.push('', '## Concurrents PNJ', '');
const crees = sim.etat.actus.filter((a) => a.type === 'concurrent');
md.push(`En fin de période : **${nbConc}** entreprise(s) PNJ — ${fin.concurrents.map((c) => `${c.nom} (${regles.siteParId[c.type] ? regles.siteParId[c.type].nom.toLowerCase() : '?'}, ${regles.villeParId[c.siege].nom})`).join(', ') || 'aucune'}.`);
md.push(`Entreprises fermées sur la période : ${fermees.map((f) => `${f.nom} (${f.raison}${f.concurrent ? ', PNJ' : ''})`).join(', ') || 'aucune'}.`);
md.push(`Derniers articles du journal sur les concurrents : ${crees.slice(0, 6).map((a) => `« ${a.titre} »`).join(' ; ') || 'aucun'}.`);

md.push('', '## Prix (dernier échange, relevé à minuit)', '', `| Marché | J1 | J${Math.round(jours / 3)} | J${Math.round((2 * jours) / 3)} | J${jours} |`, '|---|---|---|---|---|');
for (const [v, p] of suivis) {
  const k = `${v}|${p}`;
  md.push(`| ${regles.ressourceParId[p].nom} · ${regles.villeParId[v].nom} | ${[1, Math.round(jours / 3), Math.round((2 * jours) / 3), jours].map((j) => eur2(R[j].prix[k])).join(' | ')} |`);
}

md.push('', '## Masse monétaire', '', '| Jour | Masse | Sources − puits | Somme des comptes | Identité |', '|---|---|---|---|---|');
for (const j of [0, 1, Math.round(jours / 3), Math.round((2 * jours) / 3), jours]) {
  const r = R[j];
  md.push(`| J${j} | ${eur(r.masse)} | ${eur(r.solde)} | ${eur(r.somme)} | ${r.masse === r.solde && r.masse === r.somme ? 'exacte' : '**ÉCART**'} |`);
}
const fl = sim.etat.flux.totaux;
md.push('', 'Sources et puits cumulés sur la période :', '', '| Catégorie | Type | Montant |', '|---|---|---|');
for (const [c, d] of Object.entries(argent.CATEGORIES)) md.push(`| ${d.nom} | ${d.type} | ${eur(fl[c] || 0)} |`);

md.push('', '## Taille des données et coût du calcul', '', '| Mesure | Valeur |', '|---|---|');
md.push(`| Pas calculés | ${temps.pas.toLocaleString('fr-FR')} |`);
md.push(`| Temps moyen d'un pas (20 joueurs, ${sim.etat.idsEntreprises.length} entreprises dont ${nbConc} PNJ, ${Object.keys(sim.etat.sites).length} sites, ${Object.keys(sim.etat.vehicules).length} véhicules) | **${msPas.toFixed(2)} ms** |`);
md.push(`| Pas le plus long | ${sim.mesure.max.toFixed(1)} ms |`);
md.push(`| Décisions des 20 robots (${jours * 24} connexions chacun) | ${(temps.robotsMs / 1000).toFixed(1)} s au total |`);
md.push(`| Sauvegarde (état + historique, SQLite) | ${(temps.sauvegardeMs / temps.sauvegardes).toFixed(1)} ms en moyenne (${temps.sauvegardes} sauvegardes) |`);
md.push(`| Compactage quotidien | ${(temps.compactageMs / jours).toFixed(1)} ms en moyenne |`);
md.push(`| Taille de l'état (JSON) : J1 → J${Math.max(1, jours - 30)} → J${jours} | ${(tailles[0].etat / 1024).toFixed(0)} Ko → ${(t30.etat / 1024).toFixed(0)} Ko → **${(tFin.etat / 1024).toFixed(0)} Ko** |`);
md.push(`| Lignes en base : J${Math.max(1, jours - 30)} → J${jours} | ${t30.lignes.toLocaleString('fr-FR')} → ${tFin.lignes.toLocaleString('fr-FR')} (${Object.entries(tFin.tables).map(([k, v]) => `${k} ${v.toLocaleString('fr-FR')}`).join(', ')}) |`);
md.push('', `L'état reste petit et borné (les historiques vivent en base et sont compactés) : le fichier JSON unique suffit pour la charge visée, aucune migration de stockage n'est nécessaire. En production, un pas a lieu toutes les 5 minutes : le serveur dort l'essentiel du temps.`);

md.push('', '## Réglages changés pour l\'équilibrage (jalon P3)', '',
  'Constat de départ (P2) : la spéculation ne rapportait presque rien, le transporteur battait le boulanger intégré, moulins et scieries étaient hors de portée d\'un débutant. Changements faits dans `regles/` (aucun dans le code du moteur) :', '',
  '| Réglage | Avant | Après | Pourquoi |', '|---|---|---|---|',
  '| `sites.json` moulin : travaux | 150 000 € | 80 000 € | inaccessible avec le capital de départ (100 000 € + découvert) : un métier entier fermé aux débutants |',
  '| `sites.json` scierie : travaux | 180 000 € | 95 000 € | idem |',
  '| `sites.json` boulangerie : capacité | 720 pains/j | 620 pains/j | 12 employés faisaient le pain 20 % moins cher que les PNJ : la boulangerie écrasait les autres métiers |',
  '| `sites.json` moulin : capacité | 550 sacs/j | 500 sacs/j | même écart de productivité, ramené |',
  '| `parametres.json` fret.fixe | 50 € | 65 € | la partie fixe paie la manutention des petits lots ; les transporteurs gagnaient trop peu face aux producteurs |',
  '| `parametres.json` evenements.frequence | 1 | 2 | trop peu d\'événements par ville pour faire vivre le monde (et le métier de spéculateur) |',
  '| `parametres.json` evenements.joursCalmeDebut | 30 | 14 | un mois sans aucun événement, c\'était long ; deux semaines suffisent pour s\'installer |',
  '| `evenements.json` vague de froid | demande carburant +30 %, bois −30 % | + cours du pétrole +25 %, bois −40 % | la demande seule était absorbée par les stocks des raffineries : aucun effet visible sur le prix |',
  '| `evenements.json` envolée du pétrole | cours +35 % | cours +45 % | effet trop faible une fois répercuté sur le carburant |',
  '| valorisation prudente (`valorisation.js`) | produit sans offre d\'achat : −20 % | produit consommé par les habitants : comme s\'il avait un acheteur (−5 % et taxe) | les habitants sont des acheteurs permanents : un stock de pain ou de meubles n\'est pas invendable |',
  '', '## Ce que cette simulation ne prouve pas', '',
  '- Elle suit **une seule** suite de tirages au sort (la graine du monde) : les rendements des spéculateurs « événements » dépendent beaucoup des événements tombés dans leur ville ; d\'une partie à l\'autre, ils peuvent aussi perdre (c\'est le risque du métier).',
  '- Les robots jouent des stratégies simples et prudentes ; des humains feront mieux (ou pire).',
  '- 90 jours de février à mai : les effets de l\'été (moisson, vacances) ne sont pas couverts.');

const sortie = path.join(__dirname, '..', 'docs', 'RAPPORT-SIMULATION-P3.md');
fs.writeFileSync(sortie, `${md.join('\n')}\n`);
stockage.fermer();
for (const v of verifs) console.log(`${v.ok ? 'OK    ' : 'ÉCHEC '} ${v.nom} — ${v.detail}`);
console.log('\nRendements :', Object.entries(parMetier).map(([m, x]) => `${m} ${pct(x.rendement)} (vol ${pct(x.volatilite)})`).join(' | '));
console.log(Object.keys(robots).map((n) => `${n} ${pct(rendement(n))}`).join('\n'));
console.log(`\nRapport écrit dans ${path.relative(process.cwd(), sortie)} (${(dureeMs / 1000).toFixed(0)} s)`);
process.exitCode = verifs.every((v) => v.ok) ? 0 : 1;
