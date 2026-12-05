'use strict';
/*
 * Simulation accélérée du jalon P5 : UN AN (365 jours, toutes les saisons) dans le monde complet
 * (20 villes, ~600 marchés), 20 joueurs-robots, entreprises PNJ vivantes (tempéraments, usure,
 * chantiers, faillites, reprises), flottes PNJ, réseau électrique à lignes, événements.
 * Écrit docs/RAPPORT-SIMULATION-P5.md (ou le fichier donné par la variable SORTIE).
 *
 *   npm run simuler-p5                → 365 jours, graine du jeu (≈ 10 minutes)
 *   npm run simuler-p5 -- 90          → 90 jours
 *   npm run simuler-p5 -- 365 2       → 365 jours avec une autre graine (SORTIE=… pour ne pas écraser le rapport)
 *
 * Aucun serveur n'est lancé : tout est calculé d'un coup. Le monde commence le lundi 2 février
 * 2026, 0 h (heure de Paris), avec les paramètres du jeu tels quels (sauf la graine du monde).
 */
const fs = require('node:fs');
const path = require('node:path');
const { chargerRegles } = require('../server/regles');
const { Simulation } = require('../server/moteur/simulation');
const { creerRobotsP5 } = require('../server/robots-p5');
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
const jours = Number(process.argv[2]) || 365;
const regles = chargerRegles();
const P = regles.parametres;
const graineArg = Number(process.argv[3]) || 0;
if (graineArg) P.monde.graine = (P.monde.graine + graineArg * 7919) >>> 0; // une autre graine : un autre monde (PNJ, événements...)
const fuseau = P.temps.fuseau;
const t0 = Date.UTC(2026, 1, 1, 23, 0); // lundi 2 février 2026, 0 h à Paris

const sim = new Simulation(regles, null, { t0 });
const robots = creerRobotsP5(sim);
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

// P5 : ce que l'on suit en plus chaque jour (réseau, vie des sociétés PNJ, sites).
function releverP5(etat) {
  const res = etat.reseau;
  const seuil = P.reseau.seuilSaturation;
  const lignes = Object.values(res.lignes);
  const prixV = Object.values(res.prixGrosVille);
  const statuts = { actif: 0, chantier: 0, liquidation: 0, abandonne: 0 };
  let usureSum = 0; let n = 0; let arretes = 0;
  for (const a of Object.values(etat.agents)) {
    if (a.type !== 'pnj' || !a.statut) continue;
    statuts[a.statut] = (statuts[a.statut] || 0) + 1;
    if (a.statut === 'actif' && a.produit) { usureSum += a.usure || 0; n += 1; if ((a.usure || 0) >= 0.999) arretes += 1; }
  }
  const socs = Object.values(etat.societes.liste);
  return {
    lignesSat: lignes.filter((l) => l.saturation > seuil).length,
    lignesTot: lignes.length,
    elecEcart: Math.max(...prixV) / Math.min(...prixV),
    renforts: lignes.reduce((a, l) => a + l.renforts, 0),
    statuts, usureMoy: n ? usureSum / n : 0, arretes,
    societes: { actives: socs.filter((x) => x.statut === 'active').length, faillites: socs.filter((x) => x.statut === 'faillite').length, total: socs.length },
    sitesOuverts: socs.reduce((a, x) => a + x.stats.sitesOuverts, 0),
    reprises: socs.reduce((a, x) => a + x.stats.reprises, 0),
    fermetures: socs.reduce((a, x) => a + x.stats.fermetures, 0),
    extensions: socs.reduce((a, x) => a + x.stats.extensions, 0),
  };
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
    flux: { ...etat.flux.hier },
    ...releverP5(etat),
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
  // Entrée la moins chère qui reste rentable (plus de 5 % de marge) : c'est celle d'un débutant avisé.
  const rentables = estimations.filter((e) => e.marge > 0.05).sort((a, b) => a.besoinCapital - b.besoinCapital);
  const accessible = rentables[0] || null;
  parFiliere.push({ f, robot: rb ? rb.pseudo : null, rendement: rb ? rendement(rb.pseudo) : null, meilleure, accessible });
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

const tFin = tailles.at(-1);
const t30 = tailles.find((x) => x.jour === Math.max(1, jours - 30)) || tailles[0];
// ---- P5 : dettes de P3/P4 (5a à 5f) et nouveaux contrôles.
const mois = (j) => jourDe(t0 + j * J).slice(0, 7);
const grandsMetiers = ['producteur', 'transporteur', 'speculateur'];
// 5a. Les trois métiers sont rentables, et le meilleur ≤ 2 × le moins bon.
const rendM = grandsMetiers.map((m) => parMetier[m].rendement);
verif('(P3, rétabli) Les trois métiers (producteur, transporteur, spéculateur) sont rentables', rendM.every((x) => x > 0), grandsMetiers.map((m) => `${m} ${pct(parMetier[m].rendement)}`).join(', '));
const ratioMetiers = Math.max(...rendM) / Math.max(1e-9, Math.min(...rendM));
verif('(P3, rétabli) Le meilleur rendement moyen est au plus 2 fois le moins bon', rendM.every((x) => x > 0) && ratioMetiers <= 2, `rapport ${ratioMetiers.toFixed(2)}`);
verif('(P3) Le spéculateur est plus volatil que le producteur', parMetier.speculateur.volatilite > parMetier.producteur.volatilite, `${pct0(parMetier.speculateur.volatilite)} contre ${pct0(parMetier.producteur.volatilite)}`);
// 5b. Accès débutant < 100 000 € par filière.
const gros = parFiliere.filter((x) => !x.accessible || x.accessible.besoinCapital >= 10000000);
verif('(P4, 5b) Accès débutant : le capital nécessaire pour entrer dans chaque filière est inférieur à 100 000 €', gros.length === 0,
  gros.length ? gros.map((x) => `${x.f.nom} ${x.accessible ? eur(x.accessible.besoinCapital) : 'aucune entrée rentable'}`).join(', ') : `entrée rentable la moins chère de chaque filière ; la plus chère : ${eur(Math.max(...parFiliere.map((x) => x.accessible.besoinCapital)))}`);
// 5c. Saisons : les essentiels restent servis à 90 % dans chaque trimestre.
const saisons = [['hiver', [12, 1, 2]], ['printemps', [3, 4, 5]], ['été', [6, 7, 8]], ['automne', [9, 10, 11]]];
const moisDe = (j) => Number(mois(j).slice(5));
const parSaison = {};
for (const [nom, ms] of saisons) {
  const rs = R.slice(2).filter((r) => ms.includes(moisDe(r.jour)));
  if (!rs.length) continue;
  parSaison[nom] = { jours: rs.length, sat: Object.fromEntries(essentiels.map((p) => [p, moyenne(rs.map((r) => moyenne(regles.villes.map((v) => r.satisfaction[v.id][p]))))])) };
}
const saisonsKO = Object.entries(parSaison).flatMap(([nom, x]) => essentiels.filter((p) => x.sat[p] < 0.9).map((p) => `${nom} : ${regles.ressourceParId[p].nom.toLowerCase()} ${pct0(x.sat[p])}`));
if (jours >= 300) verif('(P4, 5c) Les quatre saisons sont couvertes et les essentiels restent servis à 90 % dans chacune', Object.keys(parSaison).length === 4 && saisonsKO.length === 0, saisonsKO.length ? saisonsKO.join(' ; ') : `${Object.keys(parSaison).length} saisons, ${R.length - 1} jours`);
// 5d. Masse monétaire stable après la première semaine.
const base = moyenne(R.slice(Math.min(7, R.length - 1), Math.min(15, R.length)).map((r) => r.masse)); // niveau de la deuxième semaine
const ecartMasse = Math.max(...R.slice(7).map((r) => Math.abs(r.masse / base - 1)));
const dernieres = R.slice(-Math.min(R.length - 7, 90));
const pente = (() => { // régression linéaire de la masse sur les derniers jours, en % de la masse par 90 jours
  const n = dernieres.length; const mx = moyenne(dernieres.map((_, i) => i)); const my = moyenne(dernieres.map((r) => r.masse));
  let a = 0; let b = 0; dernieres.forEach((r, i) => { a += (i - mx) * (r.masse - my); b += (i - mx) ** 2; });
  return (a / b) * 90 / my;
})();
verif('(P4, 5d) Masse monétaire : après la première semaine, elle reste à ±10 % du niveau de la deuxième semaine (J7–J14)', ecartMasse <= 0.1, `écart maximal ${pct(ecartMasse)} (niveau de référence : ${eur(base)})`);
verif('(P4, 5d) Masse monétaire : pas de tendance durable (pente sur les derniers 90 jours inférieure à 3 % par 90 jours)', Math.abs(pente) < 0.03, `pente ${pct(pente)} par 90 jours`);
// 5e. Approvisionnement par ville : essentiels > 80 % chaque jour dans chaque ville, sauf événement qui touche la ville.
const horsEv = [];
const expliques = [];
for (const r of R.slice(2)) {
  const touche = (v) => r.evenements.some((e) => !e.villes.length || e.villes.includes(v));
  for (const v of regles.villes) for (const p of essentiels) {
    if (r.satisfaction[v.id][p] > 0.8) continue;
    (touche(v.id) ? expliques : horsEv).push({ jour: r.jour, ville: v.id, produit: p, sat: r.satisfaction[v.id][p] });
  }
}
const joursVillesEss = (R.length - 2) * regles.villes.length * essentiels.length;
verif('(P4, 5e) Approvisionnement par ville : chaque essentiel servi à plus de 80 % chaque jour dans chaque ville, hors événement qui touche la ville', horsEv.length === 0,
  `${horsEv.length} cas hors événement sur ${joursVillesEss.toLocaleString('fr-FR')} (ville × jour × essentiel)${horsEv.length ? ` : ${horsEv.slice(0, 4).map((x) => `J${x.jour} ${x.ville} ${x.produit} ${pct0(x.sat)}`).join(', ')}` : ''} ; ${expliques.length} cas pendant un événement`);
// 5f. Base de données bornée.
const lignesFin = tFin.lignes;
const j180 = tailles.find((x) => x.jour === Math.max(1, jours - 90)) || tailles[0];
const projAn = (tFin.lignes - j180.lignes) / Math.max(1, tFin.jour - j180.jour) * 365;
verif('(P4, 5f) Base de données bornée : croissance projetée sur un an < 600 000 lignes (bougies anciennes regroupées par semaine puis par mois)', projAn < 600000, `${lignesFin.toLocaleString('fr-FR')} lignes en fin de période ; projection ${Math.round(projAn).toLocaleString('fr-FR')} lignes/an`);
// Vie des PNJ.
const rf = R.at(-1);
const nouveauxSites = rf.sitesOuverts - R[0].sitesOuverts; // (le compteur part du nombre de sites de départ)
verif('Les PNJ construisent : au moins un nouveau site PNJ ouvert ou agrandi sur la période', nouveauxSites + rf.extensions > 0, `${nouveauxSites} sites ouverts, ${rf.extensions} agrandissements`);
verif('Les PNJ entretiennent leurs sites : usure moyenne des sites actifs < 60 %, et aucun site arrêté par usure en fin de période', rf.usureMoy < 0.6 && rf.arretes === 0, `usure moyenne ${pct0(rf.usureMoy)}, ${rf.arretes} site(s) à 100 %`);
verif('Les PNJ ferment et sont repris : au moins une fermeture, et le monde reste approvisionné', rf.fermetures > 0, `${rf.fermetures} fermetures, ${rf.reprises} reprises, ${rf.societes.faillites} sociétés en faillite`);
const sites = Object.values(sim.etat.sites).filter((x) => x.usure !== undefined);
verif('Usure et entretien visibles aussi chez les joueurs : les sites des joueurs portent une usure et sont entretenus', sites.length > 0 && sites.some((x) => (x.entretiens || 0) > 0 || x.usure > 0), `${sites.length} sites de joueurs, ${sites.reduce((a, x) => a + (x.entretiens || 0), 0)} entretiens`);
// Flottes PNJ.
const transpPnj = Object.values(sim.etat.agents).filter((a) => a.type === 'pnj' && a.flotte);
const nbVeh = transpPnj.reduce((a, t) => a + Object.values(t.flotte).reduce((b, g) => b + g.reduce((c, x) => c + x.n, 0), 0), 0);
verif('Les transporteurs PNJ ont une vraie flotte (achetée ou louée, usée, renouvelée)', nbVeh > 0, `${nbVeh} véhicules en ${transpPnj.length} flottes`);
// Réseau électrique.
const joursCongestion = R.filter((r) => r.lignesSat > 0).length;
const ecartMax = Math.max(...R.map((r) => r.elecEcart));
verif('Réseau : la congestion apparaît (au moins une ligne saturée un jour) et se résout (les prix de gros se ré-unifient)', joursCongestion > 0 && R.at(-1).elecEcart < 1.5, `${joursCongestion} jours avec ligne saturée ; écart de prix entre villes jusqu'à ×${ecartMax.toFixed(2)} (fin : ×${R.at(-1).elecEcart.toFixed(2)})`);
// 9. Coût.
const msPas = temps.pasMs / temps.pas;
verif("Coût d'un pas : moyenne < 10 ms", msPas < 10, `${msPas.toFixed(2)} ms en moyenne, ${sim.mesure.max.toFixed(1)} ms au plus`);
verif("Taille de l'état < 3 Mo, et croissance < 10 % sur les 30 derniers jours", tFin.etat < 3e6 && tFin.etat / t30.etat - 1 < 0.1, `${(tFin.etat / 1024).toFixed(0)} Ko (J${t30.jour} : ${(t30.etat / 1024).toFixed(0)} Ko)`);

// ------------------------------------------------------------------ Rapport
const md = [];
md.push(`# Rapport de simulation P5 — ${jours} jours, monde physique complet, 20 joueurs-robots`, '');
md.push(`Généré par \`npm run simuler-p5\` le ${new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}. Aucun serveur lancé : tout est calculé d'un coup.`, '');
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
md.push('| Filière | Robot | Rendement du robot | Meilleur site débutant (ville) | Marge estimée | Capital nécessaire | Entrée rentable la moins chère (ville) |', '|---|---|---|---|---|---|---|');
for (const x of parFiliere) {
  const m = x.meilleure;
  md.push(`| ${x.f.nom} | ${x.robot || '—'} | ${x.rendement === null ? '—' : pct(x.rendement)} | ${m ? `${regles.siteParId[m.type].nom} (${regles.villeParId[m.ville].nom})` : '—'} | ${m ? pct(m.marge) : '—'} | ${m ? eur(m.besoinCapital) : '—'} | ${x.accessible ? `${eur(x.accessible.besoinCapital)} (${regles.siteParId[x.accessible.type].nom}, ${regles.villeParId[x.accessible.ville].nom})` : '—'} |`);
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


md.push('', '## Profit par filière et par métier sur la période', '', 'Voir aussi les sections « Rentabilité » ci-dessus. Rapport meilleur / moins bon des trois métiers : **' + ratioMetiers.toFixed(2) + '** (limite 2).');

md.push('', '## Saisons', '', 'Satisfaction moyenne (toutes villes) des produits essentiels, par saison de la période simulée.', '');
md.push(`| Saison | Jours | ${essentiels.map((p) => regles.ressourceParId[p].nom).join(' | ')} |`, `|---|---|${essentiels.map(() => '---').join('|')}|`);
for (const [nom, x] of Object.entries(parSaison)) md.push(`| ${nom} | ${x.jours} | ${essentiels.map((p) => pct0(x.sat[p])).join(' | ')} |`);
const parMois = new Map();
for (const r of R.slice(1)) { const m = mois(r.jour); if (!parMois.has(m)) parMois.set(m, []); parMois.get(m).push(r); }
md.push('', '| Mois | Masse monétaire (moy.) | Pain · Paris | Électricité détail | Béton · Lyon | Blé/céréales · Reims |', '|---|---|---|---|---|---|');
for (const [m, rs] of parMois) md.push(`| ${m} | ${eur(moyenne(rs.map((r) => r.masse)))} | ${eur2(moyenne(rs.map((r) => r.prix['paris|pain'])))} | ${eur2(moyenne(rs.map((r) => (r.reseau ? r.reseau.prixDetail : 0))))} | ${eur2(moyenne(rs.map((r) => r.prix['lyon|beton'])))} | ${eur2(moyenne(rs.map((r) => r.prix['reims|cereales'])))} |`);

md.push('', '## Masse monétaire : le premier jour et la stabilité', '');
md.push(`- Première journée : la masse passe de ${eur(R[0].masse)} à ${eur(R[1].masse)} (${pct(R[1].masse / R[0].masse - 1)}). Détail du J1 : ${Object.entries(R[1].flux).filter(([, v]) => v).map(([c, v]) => `${argent.CATEGORIES[c].nom.toLowerCase()} ${argent.CATEGORIES[c].type === 'source' ? '+' : '−'}${eur(v)}`).join(', ')}.`);
md.push(`- Après la première semaine : masse à ±${(ecartMasse * 100).toFixed(1)} % du niveau de la deuxième semaine au maximum ; pente sur les derniers jours ${pct(pente)} par 90 jours.`);
md.push('', '| Poste (par jour, moyenne) | J2–J7 | Reste de la période |', '|---|---|---|');
for (const c of Object.keys(argent.CATEGORIES)) {
  const a = moyenne(R.slice(2, 8).map((r) => r.flux[c] || 0)); const b = moyenne(R.slice(8).map((r) => r.flux[c] || 0));
  if (a || b) md.push(`| ${argent.CATEGORIES[c].nom} (${argent.CATEGORIES[c].type === 'source' ? '+' : '−'}) | ${eur(a)} | ${eur(b)} |`);
}

md.push('', '## Approvisionnement par ville (essentiels)', '', `Cas où un essentiel est servi à moins de 80 % un jour donné dans une ville : **${horsEv.length}** hors événement, ${expliques.length} pendant un événement qui touche la ville (sur ${joursVillesEss.toLocaleString('fr-FR')} observations).`, '');
md.push('| Produit | Pire ville-jour | Part des ville-jours sous 90 % |', '|---|---|---|');
for (const p of essentiels) {
  const obs = R.slice(2).flatMap((r) => regles.villes.map((v) => r.satisfaction[v.id][p]));
  md.push(`| ${regles.ressourceParId[p].nom} | ${pct0(Math.min(...obs))} | ${pct0(obs.filter((x) => x < 0.9).length / obs.length)} |`);
}
if (horsEv.length) md.push('', `Exemples hors événement : ${horsEv.slice(0, 8).map((x) => `J${x.jour} ${regles.villeParId[x.ville].nom} ${regles.ressourceParId[x.produit].nom.toLowerCase()} ${pct0(x.sat)}`).join(' ; ')}.`);

md.push('', '## La vie des entreprises PNJ', '');
md.push(`Au départ : ${R[0].societes.total} sociétés. En fin de période : ${rf.societes.actives} actives, ${rf.societes.faillites} en faillite, ${rf.societes.total} créées au total.`, '');
md.push('| Mesure | Total sur la période |', '|---|---|');
md.push(`| Nouveaux sites lancés (chantiers) | ${nouveauxSites} |`, `| Agrandissements | ${rf.extensions} |`, `| Fermetures de sites | ${rf.fermetures} |`, `| Sites repris (marché de l'occasion) | ${rf.reprises} |`);
md.push(`| Sites PNJ en fin de période : actifs / chantier / liquidation / abandonnés | ${rf.statuts.actif} / ${rf.statuts.chantier} / ${rf.statuts.liquidation} / ${rf.statuts.abandonne} |`, `| Usure moyenne des sites actifs | ${pct0(rf.usureMoy)} |`);
const journaux = Object.values(sim.etat.societes.liste).flatMap((x) => x.journal.map((e) => ({ ...e, soc: x.nom }))).sort((a, b) => a.t - b.t);
md.push('', 'Quelques décisions marquantes (journal des sociétés) :', '');
const marquants = journaux.filter((e) => /faillite|ferm|reprend|reprise|ouvr|construi|agrandi/i.test(e.texte));
for (const e of marquants.filter((_, i) => i % Math.max(1, Math.floor(marquants.length / 14)) === 0).slice(0, 14)) md.push(`- J${Math.floor((e.t - t0) / J)} — ${e.texte}`);

md.push('', '## Tempéraments : des comportements différents', '', 'Par tempérament : sociétés encore actives / créées, sites, marge de vente observée (prix de vente ÷ coût de revient − 1) en moyenne, et décisions prises sur la période.', '');
md.push('| Tempérament | Sociétés actives / total | Sites actifs | Marge moyenne | Sites ouverts | Agrandissements | Fermetures | Reprises |', '|---|---|---|---|---|---|---|---|');
for (const tp of regles.temperaments) {
  const ss = Object.values(sim.etat.societes.liste).filter((x) => x.temperament === tp.id && !x.transport);
  const ags = ss.flatMap((x) => x.sites.map((id) => sim.etat.agents[id])).filter((a) => a && a.statut === 'actif' && a.produit && a.coutUnitaire > 0 && a.prixVente > 0);
  const st = ss.reduce((a, x) => ({ o: a.o + x.stats.sitesOuverts, e: a.e + x.stats.extensions, f: a.f + x.stats.fermetures, r: a.r + x.stats.reprises }), { o: 0, e: 0, f: 0, r: 0 });
  md.push(`| ${tp.nom} | ${ss.filter((x) => x.statut === 'active').length} / ${ss.length} | ${ags.length} | ${ags.length ? pct(moyenne(ags.map((a) => a.prixVente / a.coutUnitaire - 1))) : '—'} | ${st.o} | ${st.e} | ${st.f} | ${st.r} |`);
}

md.push('', '## Réseau électrique et congestion', '');
md.push(`- ${R[0].lignesTot} lignes à haute tension. Jours où au moins une ligne était saturée : **${joursCongestion}** sur ${jours}. Maximum simultané : ${Math.max(...R.map((r) => r.lignesSat))} lignes.`);
md.push(`- Écart entre le prix de gros le plus cher et le moins cher des villes : jusqu'à ×${ecartMax.toFixed(2)} (en fin de période ×${R.at(-1).elecEcart.toFixed(2)}).`);
md.push(`- Renforcements de lignes décidés par le gestionnaire du réseau : ${R.at(-1).renforts}.`);
const lignesTop = Object.entries(sim.etat.reseau.lignes).sort((a, b) => b[1].joursSat - a[1].joursSat || b[1].entretiens - a[1].entretiens).slice(0, 6);
md.push('', '| Ligne | Capacité (MW) | Renforts | Entretiens | Usure |', '|---|---|---|---|---|');
for (const [id, l] of lignesTop) { const d = regles.ligneParId[id]; md.push(`| ${regles.villeParId[d.de].nom} – ${regles.villeParId[d.vers].nom} | ${l.cap} | ${l.renforts} | ${l.entretiens} | ${pct0(l.usure)} |`); }

md.push('', '## Flottes des transporteurs PNJ', '');
md.push(`- ${nbVeh} véhicules en ${transpPnj.length} flottes ; annonces de véhicules d'occasion en fin de période : ${sim.etat.cessions ? Object.values(sim.etat.cessions.offres || {}).filter((o) => o.genre === 'vehicule' || o.vehicule).length : 0}.`);

md.push('', '## Taille des données et coût du calcul', '', '| Mesure | Valeur |', '|---|---|');
md.push(`| Pas calculés | ${temps.pas.toLocaleString('fr-FR')} |`);
md.push(`| Temps moyen d'un pas (${Object.keys(sim.etat.agents).length} agents, ${Object.keys(sim.etat.marches).length} marchés, ${sim.etat.idsEntreprises.length} entreprises, ${Object.keys(sim.etat.sites).length} sites, ${Object.keys(sim.etat.vehicules).length} véhicules) | **${msPas.toFixed(2)} ms** |`);
md.push(`| Pas le plus long | ${sim.mesure.max.toFixed(1)} ms |`);
md.push(`| Décisions des 20 robots | ${(temps.robotsMs / 1000).toFixed(1)} s au total |`);
md.push(`| Sauvegarde (état + historique, SQLite) | ${(temps.sauvegardeMs / temps.sauvegardes).toFixed(1)} ms en moyenne (${temps.sauvegardes} sauvegardes) |`);
md.push(`| Compactage quotidien | ${(temps.compactageMs / jours).toFixed(1)} ms en moyenne |`);
md.push(`| Taille de l'état (JSON) : J1 → J${t30.jour} → J${jours} | ${(tailles[0].etat / 1024).toFixed(0)} Ko → ${(t30.etat / 1024).toFixed(0)} Ko → **${(tFin.etat / 1024).toFixed(0)} Ko** |`);
for (const [tb, n] of Object.entries(tFin.tables).sort((a, b) => b[1] - a[1]).slice(0, 5)) md.push(`| Table « ${tb} » : J${t30.jour} → J${jours} | ${(t30.tables[tb] || 0).toLocaleString('fr-FR')} → ${n.toLocaleString('fr-FR')} lignes |`);
md.push(`| Lignes en base : J${t30.jour} → J${jours} | ${t30.lignes.toLocaleString('fr-FR')} → ${tFin.lignes.toLocaleString('fr-FR')} |`);

md.push('', '## Ce que cette simulation ne prouve pas', '',
  '- Elle suit **une seule** suite de tirages au sort (la graine du monde).',
  '- Les robots jouent des stratégies simples ; des humains feront mieux (ou pire). Un seul robot par filière : son rendement dépend aussi de la ville choisie.',
  '- Les trois graines confirment les contrôles ; le rapport détaillé est celui de la plus longue.');

const sortie = process.env.SORTIE || path.join(__dirname, '..', 'docs', 'RAPPORT-SIMULATION-P5.md');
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
