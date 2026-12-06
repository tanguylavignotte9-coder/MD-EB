'use strict';
/*
 * Banc d'équilibrage — le RAPPORT d'un passage.
 *
 *   RAPPORT.md    pour être lu (par l'humain, et par Claude Code dans un prochain chat) : une page de
 *                 synthèse (empreinte, objectifs, 5 problèmes les plus graves avec leur diagnostic et
 *                 les problèmes liés, comparaison avec le passage précédent), puis des sections
 *                 détaillées. Visé : moins de 100 Ko.
 *   donnees.json  les mêmes données, structurées (comparaison automatique, analyse par Claude Code).
 *   annexes/      le détail complet : chaque simulation (simulation-*.json) et tous les diagnostics
 *                 (diagnostics.md).
 */
const argent = require('../moteur/argent');
const { distribution, quantile, pc, pc0, nomVille, nomProduit, nomMarche } = require('./analyse');
const { dureeLisible } = require('./config');

const eur = (x) => (x == null || !Number.isFinite(x) ? '—' : `${Math.round(x).toLocaleString('fr-FR')} €`);
const eurC = (c) => eur(c / 100);
const num = (x, d = 0) => (x == null || !Number.isFinite(x) ? '—' : x.toLocaleString('fr-FR', { maximumFractionDigits: d }));
const ICONE = { atteint: '✅ atteint', 'non atteint': '❌ non atteint', 'non évalué': '⚪ non évalué' };
const echapper = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

// ------------------------------------------------------------------ Diagnostics lisibles

function listeQ(o, R, max = 5) {
  const e = Object.entries(o || {}).slice(0, max);
  return e.length ? e.map(([k, q]) => `${k} ${num(q, 1)}`).join(', ') : 'rien';
}

/** Une chaîne d'approvisionnement capturée par le banc, en lignes de texte. */
function decrireDiagnostic(d, R, indent = '') {
  if (!d) return [`${indent}- (pas de diagnostic capturé pour ce cas)`];
  const L = [];
  const p = nomProduit(R, d.produit);
  L.push(`${indent}- **Chaîne de ${p} à ${nomVille(R, d.ville)}, J${d.jour} (${d.date || ''})** — étiquette « ${d.etiquette || '?'} »${d.evenements && d.evenements.length ? ` (${d.evenements.join(', ')})` : ''} ; ${d.raison}.`);
  L.push(`${indent}  - Servi aux habitants ce jour-là : ${d.servi == null ? '—' : pc0(d.servi)} (besoin ${num(d.besoin)}) ; prix ${d.prix ? eurC(d.prix) : '—'} (départ ${eurC(d.prixDepart)}) ; meilleures offres de vente : ${d.offresVente.length ? d.offresVente.map((o) => `${num(o.q, 1)} à ${eurC(o.prix)} (${o.qui}${o.cout != null ? `, coût de son stock ${eurC(o.cout)}` : ''})`).join(', ') : 'aucune'}${d.offreTotale != null ? ` ; offre totale ${num(d.offreTotale, 1)} chez ${d.vendeurs} vendeur(s)` : ''}.`);
  if (d.recuperation) {
    const r = d.recuperation;
    L.push(`${indent}  - **Retour lent** : prix ${d.prix ? eurC(d.prix) : '—'} contre ${eurC(r.prixAvant)} avant l'événement (${pc(r.ecart)}), ${num(d.jour - r.finJour)} jours après sa fin (J${r.finJour}). Sites PNJ de ce produit fermés pendant l'événement : ${r.sitesFermes.length ? r.sitesFermes.map((x) => `${x.id} (J${x.jour}, ${x.vers})`).join(', ') : 'aucun'} ; remis en service depuis : ${r.sitesRepris}.`);
  }
  L.push(`${indent}  - Échanges du jour sur ce marché — acheteurs : ${listeQ(d.echangesDuJour.acheteurs, R)} ; vendeurs : ${listeQ(d.echangesDuJour.vendeurs, R)}.`);
  const c = d.chaine || {};
  if (c.electricite) {
    const e = c.electricite;
    L.push(`${indent}  - Réseau : délestage ${num(e.delestageMWh, 1)} MWh ; prix de gros ${eurC(e.prixGros)} (le moins cher du pays : ${eurC(e.prixGrosMin)}) ; centrales locales : ${e.centrales.length ? e.centrales.map((x) => `${x.id} (${x.statut})`).join(', ') : 'aucune'}.`);
    L.push(`${indent}  - Lignes qui desservent la ville : ${e.lignes.map((l) => `→ ${nomVille(R, l.vers)} ${num(l.cap)} MW, ${l.pasSatures} pas saturés la veille, saturation lissée ${pc0(l.saturation, 0)}`).join(' ; ')}.`);
    return L;
  }
  decrireSources(c, R, indent, L, d.produit);
  return L;
}

function decrireSources(c, R, indent, L, produit) {
  L.push(`${indent}  - Stock local de ${nomProduit(R, produit)} : ${listeQ(c.stockLocal, R, 6)}.`);
  if (c.negociant) {
    const n = c.negociant;
    L.push(`${indent}  - Comptoir de négoce local (${n.statut || 'actif'}) : stock ${num(n.stock, 1)}, en route ${num(n.enRoute, 1)} (${n.lotsTotal} lot(s) : ${n.lots.map((l) => `${num(l.quantite, 1)} depuis ${nomVille(R, l.origine)} ${l.statut === 'ouverte' ? 'en attente d\'un transporteur' : 'en route'}, échéance ${l.echeanceDansH} h`).join(' ; ') || 'aucun'}) ; sources ${n.sources.map((s) => nomVille(R, s)).join(', ') || '—'}, choisie : ${n.sourceChoisie ? nomVille(R, n.sourceChoisie) : '—'} ; trésorerie ${eur(n.tresorerie)}.`);
  }
  if (c.douane) L.push(`${indent}  - Douane (port ou frontière) : stock ${num(c.douane.stock, 1)} ; importations commandées : ${c.douane.commandes.length ? c.douane.commandes.map((x) => `${num(x.q)} dans ${x.arriveeDansH} h`).join(', ') : 'aucune'}.`);
  for (const pr of c.producteurs || []) {
    L.push(`${indent}  - Producteur ${pr.nom} (${pr.statut}, usure ${pc0(pr.usure, 0)}) : capacité ${num(pr.capaciteJour)}/jour, stock de ${nomProduit(R, produit)} ${num(pr.stockProduit, 1)}, trésorerie ${eur(pr.tresorerie)} ; intrants : ${pr.intrants.map((i) => `${nomProduit(R, i.produit)} ${num(i.stock, 1)} (${i.joursCouverture == null ? '—' : `${num(i.joursCouverture, 1)} j`})`).join(', ') || 'aucun'}.`);
    for (const i of pr.intrants) {
      if (!i.amont || !(i.joursCouverture !== null && i.joursCouverture < 2)) continue;
      const a = i.amont;
      L.push(`${indent}    - Amont, ${nomProduit(R, i.produit)} : stock local ${listeQ(a.stockLocal, R, 4)}${a.douane ? ` ; douane : stock ${num(a.douane.stock)}, commandes ${a.douane.commandes.map((x) => `${num(x.q)} dans ${x.arriveeDansH} h`).join(', ') || 'aucune'}` : ''}${a.negociant ? ` ; négociant : stock ${num(a.negociant.stock)}, en route ${num(a.negociant.enRoute)}` : ''}.`);
    }
  }
}

function decrireRobot(p, R) {
  const x = p.robot;
  const d = x.decomposition;
  const L = [];
  L.push(`- **Décomposition** (graine ${x.graine}, capital ${eur(x.capital)} → patrimoine ${eur(x.final)}, rendement ${pc(x.rendement)} sur la période) — postes : ${Object.entries(d.postes).slice(0, 8).map(([k, v]) => `${k} ${eur(v)}`).join(', ')}.`);
  if (Object.keys(d.parProduit || {}).length) L.push(`  - Par produit (ventes − coût de ce qui a été vendu) : ${Object.entries(d.parProduit).slice(0, 5).map(([k, v]) => `${nomProduit(R, k)} ${eur(v.margeBrute)} (ventes ${eur(v.ventes)})`).join(' ; ')}.`);
  if (d.missions) {
    const m = d.missions;
    const fmt = (o, nom) => Object.entries(o).slice(0, 4).map(([k, v]) => `${nom(k)} ${eur(v.paye)} (${v.n} missions, ${v.parKm == null ? '—' : `${num(v.parKm, 2)} €/km`})`).join(' ; ');
    L.push(`  - Fret : ${m.n} missions payées ${eur(m.paye)} (${m.enRetard} en retard).`);
    L.push(`  - Par produit : ${fmt(m.parProduit, (k) => nomProduit(R, k))}.`);
    L.push(`  - Par route : ${fmt(m.parRoute, (k) => k.split('→').map((v) => nomVille(R, v)).join(' → '))}.`);
    L.push(`  - Par type de lot : ${fmt(m.parType, (k) => k)} ; par ville de départ : ${fmt(m.parOrigine, (k) => nomVille(R, k))}.`);
  }
  if (d.vehicules) L.push(`  - Par véhicule : ${Object.entries(d.vehicules).slice(0, 4).map(([v, l]) => `${v} : fret ${eur(l.fret_recu || 0)}, carburant ${eur(l.conso_carburant || 0)}, location ${eur(l.locations || 0)}, salaires ${eur(l.salaires || 0)}, entretien ${eur(l.entretien || 0)}`).join(' ; ')}.`);
  const comp = Object.entries(p.comparaison || {}).sort((a, b) => b[1] - a[1]);
  if (comp.length) L.push(`  - **Même métier ailleurs** (médiane annuelle par ville) : ${comp.slice(0, 10).map(([v, r]) => `${nomVille(R, v)} ${pc(r)}`).join(', ')}.`);
  if (x.erreurs && x.erreurs.length) L.push(`  - Actions refusées par le jeu : ${x.erreurs.join(' ; ')}.`);
  if (x.chronologie) L.push(`  - **Chronologie du site** : ${decrireChronologie(x.chronologie, R)}.`);
  return L;
}

// Noms des états d'un site (statut ou état de production) dans la chronologie d'un robot producteur.
const ETATS_SITE = {
  chantier: 'chantier (matériaux attendus)', construction: 'travaux', actif: 'en production', arret_intrants: 'à l\'arrêt faute d\'intrants',
  arret_personnel: 'à l\'arrêt sans employé', arret_energie: 'à l\'arrêt faute d\'électricité', arret_nuit: 'à l\'arrêt la nuit (solaire)',
  arret_place: 'à l\'arrêt, stock plein', ralenti_intrants: 'ralenti, pas assez d\'intrants', ralenti_place: 'ralenti, presque plus de place',
  ralenti_energie: 'ralenti par le délestage', stockage: 'en service', arret_tresorerie: 'à l\'arrêt faute de trésorerie', arret_usure: 'à l\'arrêt (usé)', ralenti_usure: 'ralenti par l\'usure', liquidation: 'liquidé', cessation: 'en cessation', ferme: 'fermé',
};
function decrireChronologie(c, R) {
  const jours = Object.entries(c.jours).sort((a, b) => b[1] - a[1]).map(([e, j]) => `${ETATS_SITE[e] || e} ${num(j, 1)} j`).join(', ');
  const etapes = c.etapes.map((e) => `J${e.deJour}${e.aJour > e.deJour ? `–J${e.aJour}` : ''} ${ETATS_SITE[e.etat] || e.etat}`).join(' → ');
  const rav = (c.ravitaillements || []).map((r) => `${nomProduit(R, r.produit)} depuis ${nomVille(R, r.source)} (${r.vehicule}, ${r.tournees} trajet(s))`).join(' ; ');
  return `${jours}${etapes ? ` ; étapes d'au moins un jour : ${etapes}` : ''}${rav ? ` ; intrants amenés par la route : ${rav}` : ''}`;
}

function decrireMasse(run, R) {
  const m = run.masse;
  const L = [];
  if (m.decomposition) {
    const dec = m.decomposition;
    L.push(`- **Ce qui a fait bouger la masse** entre J${dec.de} et J${dec.a} (graine ${run.graine}) : variation ${eurC(dec.variation)} = ${Object.entries(dec.parCategorie).slice(0, 7).map(([c, v]) => `${argent.CATEGORIES[c].nom.toLowerCase()} ${v >= 0 ? '+' : '−'}${eurC(Math.abs(v))}`).join(', ')}.`);
  }
  L.push(`- Sources et puits moyens par jour : ${Object.entries(m.flux).sort((a, b) => b[1].total - a[1].total).slice(0, 7).map(([c, f]) => `${argent.CATEGORIES[c].nom.toLowerCase()} ${f.type === 'source' ? '+' : '−'}${eurC(f.parJour)}`).join(', ')}.`);
  L.push(`- Dérive : pente ${pc(m.pente90j)} par 90 jours après J${m.joursIgnores} (derniers 90 jours : ${pc(m.pente90jFin)}) ; saisonnalité : amplitude des moyennes mensuelles ${pc0(m.saisonnalite)} de la moyenne${m.moisHaut ? ` (plus haut ${m.moisHaut}, plus bas ${m.moisBas})` : ''}. Voir la section « Masse monétaire ».`);
  return L;
}

function decrireProbleme(p, R) {
  const L = [];
  if (p.type === 'robot') {
    L.push(...decrireRobot(p, R));
    if (p.exclus && p.exclus.length) L.push(`  - Robots du même métier exclus (non installés) : ${p.exclus.slice(0, 8).join(' ; ')}.`);
  } else if (p.type === 'metier' && p.detailMetier) {
    const decrire = (m, dm) => {
      L.push(`- **${m}** (${dm.robots} robots installés) — rendement annuel médian par ville : ${Object.entries(dm.parVille).map(([v, x]) => `${nomVille(R, v)} ${pc(x.mediane)} (${x.n})`).join(', ') || '—'}.`);
      L.push(`  - Sources de gain et de coût (postes du compte de résultat, médiane par robot sur la période) : ${Object.entries(dm.sources).map(([k, v]) => `${k} ${v >= 0 ? '+' : '−'}${eur(Math.abs(v))}`).join(', ') || '—'}.`);
      L.push(`  - Robots exclus (non installés, par graine) : ${dm.exclus.length ? dm.exclus.slice(0, 8).join(' ; ') : 'aucun'}${dm.ruines.length ? ` ; ruinés en cours de passage (comptés) : ${dm.ruines.slice(0, 6).join(' ; ')}` : ''}.`);
    };
    decrire(p.metier, p.detailMetier);
    if (p.detailMeilleur) decrire(`${p.detailMeilleur.metier} (le plus rentable, pour comparer)`, p.detailMeilleur);
  }
  else if (p.type === 'masse') L.push(...decrireMasse(p.run, R));
  else if (p.type === 'congestion') {
    const l = p.ligne;
    L.push(`- Ligne ${l.id} : capacité ${num(l.capInitiale)} MW au départ, ${num(l.cap)} MW à la fin (${l.renforts} renfort(s) du gestionnaire) ; ${l.joursSat} jours saturés dont ${l.joursSatHors} hors événement.`);
    if (p.diagnostic) L.push(...decrireDiagnostic(p.diagnostic, R));
  } else if (p.type === 'filiere') {
    const f = p.filiere;
    L.push(`- Par graine : ${f.map((x, i) => `g${i + 1} meilleure ${x.meilleure ? `${x.meilleure.type} à ${nomVille(R, x.meilleure.ville)} ${pc0(x.meilleure.marge)} pour ${eur(x.meilleure.besoinCapital)}` : '—'}, la moins bonne ${x.pire ? `${pc0(x.pire.marge)}` : '—'}`).slice(0, 4).join(' ; ')}.`);
    if (f.some((x) => x.tropRentables.length)) L.push(`- Trop rentables (au-delà de la fourchette) : ${f.flatMap((x) => x.tropRentables).slice(0, 4).map((e) => `${e.type} à ${nomVille(R, e.ville)} ${pc0(e.marge)}`).join(', ')}.`);
  } else if (p.type === 'recuperation' || p.type === 'prix' || p.type === 'approvisionnement') {
    if (p.cas) L.push(`- Cas : ${p.cas.map((c) => `graine ${c.graine}, ${c.evenement}${c.ecartMax != null ? `, écart max ${pc0(c.ecartMax)}` : ''}${c.minPendant != null ? `, au plus bas ${pc0(c.minPendant)}` : ''}, retour ${c.joursRetour == null ? 'jamais revenu' : `${c.joursRetour} j`}`).join(' ; ')}.`);
    L.push(...decrireDiagnostic(p.diagnostic, R));
  }
  if (p.lies && p.lies.length) L.push(`- **Problèmes liés** : ${p.lies.slice(0, 4).map((x) => `n° ${x.id} (${x.raisons.join(', ')})`).join(' ; ')}.`);
  return L;
}

// ------------------------------------------------------------------ Le rapport

function genererRapport(donnees, R, comparaisonMd) {
  const md = [];
  const P = donnees.passage;
  const c = P.config;
  const titre = `# Banc d'équilibrage — ${P.nom}`;
  md.push(titre, '');
  if (!donnees.conservation.ok) {
    md.push('> 🔴 **NON-CONSERVATION DÉTECTÉE — C\'EST UN BUG, PAS UN PROBLÈME D\'ÉQUILIBRAGE.**', `> ${echapper(donnees.conservation.detail)}`, '> Corriger ce bug avant toute conclusion sur l\'équilibrage.', '');
  }
  if (P.statut !== 'termine') md.push(`> ⚠️ Passage **${P.statut}** : ${P.simulationsTerminees}/${P.simulations} simulations terminées. Les résultats ne portent que sur celles-ci.`, '');
  md.push(`${P.note ? `> ${echapper(P.note)}\n\n` : ''}Généré le ${P.dateLisible} en ${dureeLisible(P.dureeS)}. Les sections suivent : synthèse, comparaison, puis détail. Données complètes : \`donnees.json\` et \`annexes/\`.`, '');

  // ---- Empreinte
  md.push('## Synthèse', '', '### Empreinte du passage', '', '| | |', '|---|---|');
  const e = P.empreinte;
  md.push(`| Commit git | \`${e.commit ? e.commit.slice(0, 12) : 'inconnu'}\` (${e.branche || '—'}) |`);
  md.push(`| Code (server/) | \`${e.code}\` |`, `| Règles (regles/) | \`${e.regles.global}\` |`, `| Configuration | \`${e.config}\` |`, `| Empreinte globale | \`${e.global}\` |`);
  md.push(`| Préréglage | ${c.prereglage || '—'} |`, `| Durée, départ | ${c.jours} jours à partir du ${c.dateDepart} |`, `| Graines | ${c.graines.join(', ')} |`);
  md.push(`| Scénarios | ${P.scenarios.map((s) => `${s.nom} (\`${s.id}\`)`).join(' ; ')} |`);
  md.push(`| Événements | ${c.evenements.mode}${c.evenements.mode === 'coches' ? ` : ${c.evenements.types.join(', ')}` : ''} ; fréquence ×${c.evenements.frequence}${c.evenements.isoles ? ` ; isolés au jour ${c.evenements.isolesJour} : ${c.evenements.types.join(', ')}` : ''} |`);
  md.push(`| Saisons, mécanismes | saisons ${c.saisons ? 'oui' : 'non'} ; concurrents PNJ ${c.monde.concurrents ? 'oui' : 'non'} ; nouvelles entreprises de négoce ${c.monde.negoce ? 'oui' : 'non'} ; congestion ${c.monde.congestion ? 'oui' : 'non'} |`);
  md.push(`| Robots | ${c.robots.mode}${c.robots.mode === 'grille' ? ` : ${c.robots.metiers.join(', ')} × ${c.robots.villes.join(', ')} (${c.robots.parCase} par case)` : ''} |`);
  const essais = Object.entries(c.reglagesEssai || {});
  md.push(`| **Réglages d'essai** | ${essais.length ? essais.map(([k, v]) => `\`${k}\` = ${v} (fichier : ${donnees.valeursFichier[k]})`).join(' ; ') : 'aucun (regles/ tel quel)'} |`);
  if (c.balayage) md.push(`| **Balayage** | \`${c.balayage.chemin}\` : ${c.balayage.valeurs.join(', ')} (fichier : ${donnees.valeursFichier[c.balayage.chemin]}) |`);
  md.push(`| Calcul | ${P.simulations} simulations sur ${c.coeursEffectifs} cœur(s) ; ${num(donnees.vitesse.joursParSecondeParCoeur, 2)} jour simulé/s par cœur |`, '');

  // ---- Objectifs
  md.push('### Objectifs', '');
  md.push('Évalués sur toutes les graines : la colonne « Valeur » donne la statistique qui décide (champ `decision` de `regles/objectifs-equilibrage.json`). « Hors événement » et « pendant / après un événement » sont séparés.', '');
  const scen = P.scenarios;
  for (const s of scen) {
    const evs = donnees.objectifs.filter((x) => x.scenario === s.id);
    if (!evs.length) continue;
    const ok = evs.filter((x) => x.statut === 'atteint').length;
    const ko = evs.filter((x) => x.statut === 'non atteint').length;
    md.push(`**${s.nom}** — ${ok} atteint(s), ${ko} non atteint(s), ${evs.length - ok - ko} non évalué(s).`, '');
    md.push('| Objectif | Période | Statut | Valeur | Cible | Graines en échec |', '|---|---|---|---|---|---|');
    for (const x of evs) md.push(`| ${x.nom} | ${x.periode} | ${ICONE[x.statut]} | ${echapper(x.statut === 'non évalué' ? x.raison : x.valeur)} | ${echapper(x.seuil)} | ${x.grainesEnEchec || '—'} |`);
    md.push('');
    if (scen.length > 2 && s.id !== scen[0].id) md.push('');
  }

  // ---- Problèmes
  md.push('### Les 5 problèmes les plus importants', '');
  md.push('Classés par gravité = poids de l\'objectif × ampleur du dépassement × part des graines touchées (les scénarios de comparaison et les événements isolés comptent moins que le monde principal). Chaque problème porte son diagnostic (la chaîne capturée au moment où il est apparu) et les problèmes qui semblent liés (même lieu, même produit, mêmes jours). Liste complète : `donnees.json` (champ `problemes`).', '');
  if (!donnees.problemes.length) md.push('Aucun problème : tous les objectifs évalués sont atteints.', '');
  for (const p of donnees.problemes.slice(0, 5)) {
    md.push(`#### ${p.id}. ${p.titre}`, '', `Objectif \`${p.objectif}\`, scénario \`${p.scenario}\`, gravité ${num(p.gravite, 2)}.`, '');
    md.push(...decrireProbleme(p, R), '');
  }
  if (donnees.problemes.length > 5) {
    md.push('Problèmes suivants (titres seulement) :', '');
    for (const p of donnees.problemes.slice(5, 15)) md.push(`- n° ${p.id} (${num(p.gravite, 2)}) ${p.titre}${p.lies.length ? ` — lié à ${p.lies.slice(0, 3).map((x) => `n° ${x.id}`).join(', ')}` : ''}`);
    md.push('');
  }

  // ---- Comparaison
  md.push('## Comparaison avec un passage précédent', '');
  md.push(comparaisonMd || 'Aucun passage précédent à comparer (c\'est le premier, ou aucun n\'a été choisi).', '');

  // ---- Sections détaillées
  md.push(...sectionsDetaillees(donnees, R));
  md.push('', '## Annexes', '', '- `donnees.json` : toutes les données de ce rapport, structurées (objectifs, problèmes, diagnostics, séries).', '- `annexes/diagnostics.md` : tous les diagnostics capturés (chaînes d\'approvisionnement), par simulation.', '- `annexes/simulation-<scénario>~g<graine>.json` : le résumé complet de chaque simulation.', '- `config.json` : la configuration exacte (pour relancer ce passage à l\'identique).');
  return md.join('\n');
}

function sectionsDetaillees(donnees, R) {
  const md = [];
  const principal = donnees.passage.scenarios[0].id;
  const runs = donnees.simulationsDetail.filter((r) => r.scenario === principal);
  md.push('## Détail (monde principal sauf mention contraire)', '');
  if (!runs.length) return md;
  const jours = runs[0].jours;

  // Métiers
  md.push('### Métiers : grille métier × ville', '');
  const robots = runs.flatMap((r) => r.robots.map((x) => ({ ...x, graine: r.graine })));
  if (!robots.length) md.push('Pas de robot dans ce scénario.', '');
  else {
    md.push(`Rendement **annualisé** médian par case (sur ${runs.length} graine(s), ${jours} jours ; un robot non installé est exclu). Entre parenthèses : le nombre de robots. ${jours < 90 ? '**Attention : moins de 90 jours, les frais de démarrage pèsent lourd.**' : ''}`, '');
    const lignes = {};
    for (const x of robots.filter((y) => y.installe)) {
      const ligne = x.metier === 'producteur' && x.filiere ? `producteur · ${x.filiere}` : x.metier;
      ((lignes[ligne] = lignes[ligne] || {})[x.ville] = lignes[ligne][x.ville] || []).push(x.rendementAnnuel);
    }
    const villes = [...new Set(robots.map((x) => x.ville))].sort();
    md.push(`| Métier | ${villes.map((v) => nomVille(R, v)).join(' | ')} | Médiane |`, `|---|${villes.map(() => '---').join('|')}|---|`);
    for (const [l, parV] of Object.entries(lignes).sort()) {
      const tous = Object.values(parV).flat();
      md.push(`| ${l} | ${villes.map((v) => (parV[v] ? `${pc(quantile(parV[v], 0.5), 0)} (${parV[v].length})` : '')).join(' | ')} | **${pc(quantile(tous, 0.5), 0)}** |`);
    }
    md.push('');
    const metiers = {};
    for (const x of robots.filter((y) => y.installe)) (metiers[x.metier] = metiers[x.metier] || []).push(x.rendementAnnuel);
    md.push('| Métier | Robots | Médiane | 10e centile | 90e centile | Pire | Meilleur |', '|---|---|---|---|---|---|---|');
    for (const [m, xs] of Object.entries(metiers)) { const d = distribution(xs); md.push(`| ${m} | ${d.n} | **${pc(d.mediane)}** | ${pc(d.p10)} | ${pc(d.p90)} | ${pc(d.min)} | ${pc(d.max)} |`); }
    // Tour 3 : l'économie des producteurs, par filière (médianes des robots installés).
    const eco = robots.filter((y) => y.installe && y.economie && y.economie.prixRealise);
    if (eco.length) {
      const parF = {};
      for (const x of eco) (parF[x.filiere] = parF[x.filiere] || []).push(x);
      const med = (xs, f) => quantile(xs.map(f).filter((y) => y !== null && Number.isFinite(y)), 0.5);
      md.push('', 'Économie des producteurs par filière (médiane des robots) : **prix réalisé** (ventes ÷ quantité vendue) contre **coût complet** du robot par unité vendue (ventes − résultat : intrants, salaires, loyer, énergie, amortissement, transport, stocks) et coût de revient du PNJ local ; **capital** du site (travaux et matériaux) ; capacité du site rapportée à la **demande de la ville** au départ ; **rotation** = chiffre d\'affaires annuel ÷ capital du site.', '');
      md.push('| Filière | Robots | Prix réalisé / prix de départ | Prix réalisé / coût complet | Prix réalisé / coût PNJ | Capital du site | Capacité / demande ville | Rotation du capital | Rendement |', '|---|---|---|---|---|---|---|---|---|');
      for (const [f, xs] of Object.entries(parF).sort()) {
        const e = (x) => x.economie;
        md.push(`| ${f} | ${xs.length} | ×${num(med(xs, (x) => e(x).prixRealise / e(x).prixDepart), 2)} | ×${num(med(xs, (x) => e(x).prixRealise / e(x).coutComplet), 2)} | ${e(xs[0]).coutPnj ? `×${num(med(xs, (x) => (e(x).coutPnj ? e(x).prixRealise / e(x).coutPnj : null)), 2)}` : '—'} | ${num(med(xs, (x) => e(x).capitalSite))} € | ${pc0(med(xs, (x) => e(x).partDemandeVille), 0)} | ×${num(med(xs, (x) => (e(x).qVendueJour * e(x).prixRealise * 365) / Math.max(1, e(x).capitalSite)), 1)} | ${pc(med(xs, (x) => x.rendementAnnuel), 0)} |`);
      }
    }
    // Tour 3 : les paris du spéculateur sur événements, par (événement, produit), toutes graines.
    const paris = robots.filter((y) => y.installe && Array.isArray(y.paris)).flatMap((y) => y.paris.map((p) => ({ ...p, ville: y.ville })));
    if (paris.length) {
      const parCle = {};
      for (const p of paris) (parCle[`${p.evenement || '?'} → ${p.produit}`] = parCle[`${p.evenement || '?'} → ${p.produit}`] || []).push(p);
      md.push('', 'Paris du spéculateur sur événements (toutes graines et villes) : gain à la décision de vendre (cours ÷ coût du stock − 1, avant taxes et loyer), part de l\'ordre d\'achat servie, durée ; « ignorés » = paris que le robot ne rejoue plus parce que ses derniers ont trop peu rapporté ; « abandonnés » = ordre d\'achat pas servi.', '');
      md.push('| Événement → produit | Paris | Gain médian | Gain min / max | Servi (médiane) | Durée médiane | Ignorés | Abandonnés | Ouverts à la fin |', '|---|---|---|---|---|---|---|---|---|');
      for (const [k, xs] of Object.entries(parCle).sort((a, b) => b[1].length - a[1].length).slice(0, 20)) {
        const faits = xs.filter((x) => x.gain != null);
        const g = faits.map((x) => x.gain);
        md.push(`| ${k} | ${faits.length} | ${g.length ? pc(quantile(g, 0.5), 1) : '—'} | ${g.length ? `${pc(Math.min(...g), 0)} / ${pc(Math.max(...g), 0)}` : '—'} | ${faits.length ? pc0(quantile(faits.map((x) => x.servi), 0.5), 0) : '—'} | ${faits.length ? `${num(quantile(faits.map((x) => x.heures), 0.5))} h` : '—'} | ${xs.filter((x) => x.ignore).length} | ${xs.filter((x) => x.abandon).length} | ${xs.filter((x) => x.enCours).length} |`);
      }
    }
    const non = robots.filter((x) => !x.installe);
    if (non.length) md.push('', `Robots non installés (exclus de la graine où ils ont échoué seulement ; jugé à la création du monde) : ${non.slice(0, 12).map((x) => `${x.nom} (graine ${x.graine} : ${x.raisonNonInstalle || 'raison inconnue'})`).join(' ; ')}${non.length > 12 ? ` ; et ${non.length - 12} autre(s)` : ''}.`);
    const tombes = robots.filter((x) => x.installe && x.finEntreprise);
    if (tombes.length) {
      md.push('', `Robots installés dont l'entreprise n'est plus active à la fin (comptés, avec leur perte) : ${tombes.slice(0, 12).map((x) => `${x.nom} (graine ${x.graine} : ${x.finEntreprise})`).join(' ; ')}.`);
      md.push('', 'Chronologie du site des robots liquidés (graine la plus basse de chacun) :', '');
      const vus = new Set();
      for (const x of tombes) {
        if (vus.has(x.nom) || !x.chronologie) continue;
        vus.add(x.nom);
        md.push(`- ${x.nom} (graine ${x.graine}) : ${decrireChronologie(x.chronologie, R)}.`);
        if (vus.size >= 15) break;
      }
    }
    const nonViables = runs[0].nonViables || [];
    if (nonViables.length) {
      md.push('', `Cases de la grille **non viables** (décidées à partir des règles avant le passage, sans robot ; exclues des objectifs) : ${nonViables.length}.`, '');
      for (const c of nonViables) md.push(`- ${c.filiere} à ${nomVille(R, c.ville)}${c.type ? ` (${c.type})` : ''} : ${c.raison}.`);
    }
    md.push('');
  }

  // Filières
  md.push('### Filières : entrée débutant (estimation aux prix de fin de période)', '');
  md.push('| Filière | Entrée accessible la moins chère (médiane des graines) | Marge | Capital | Meilleure marge (médiane) | Graines avec entrée |', '|---|---|---|---|---|---|');
  for (const f of runs[0].filieres) {
    const fs = runs.map((r) => r.filieres.find((x) => x.id === f.id));
    const acc = fs.filter((x) => x.accessible).map((x) => x.accessible);
    const a = acc[0];
    md.push(`| ${f.nom} | ${a ? `${a.type} à ${nomVille(R, a.ville)}` : '**aucune**'} | ${a ? pc0(quantile(acc.map((x) => x.marge), 0.5)) : '—'} | ${a ? eur(quantile(acc.map((x) => x.besoinCapital), 0.5)) : '—'} | ${pc0(quantile(fs.map((x) => x.meilleure && x.meilleure.marge), 0.5))} | ${acc.length}/${fs.length} |`);
  }
  md.push('');

  // Masse monétaire
  md.push('### Masse monétaire : sources, puits, saisonnalité', '');
  const m0 = runs[0].masse;
  md.push(`Deux objectifs : la dérive (pente après J${donnees.reglagesObjectifs.masseJoursIgnores}) et la saisonnalité (amplitude des moyennes mensuelles rapportée à la moyenne de la période). Par graine (pente / 90 j ; amplitude) : ${runs.map((r) => `g${r.graine} ${pc(r.masse.pente90j)} ; ${pc0(r.masse.saisonnalite)}`).join(' — ')}.`, '');
  const cats = Object.keys(m0.flux).sort((a, b) => m0.flux[b].total - m0.flux[a].total).slice(0, 6);
  md.push(`| Mois | Masse (écart à la moyenne, médiane des graines) | ${cats.map((x) => `${argent.CATEGORIES[x].nom} (€/j)`).join(' | ')} | Solde net (€/j) |`, `|---|---|${cats.map(() => '---').join('|')}|---|`);
  for (let i = 0; i < m0.parMois.length; i++) {
    const ms = runs.map((r) => r.masse.parMois[i]).filter(Boolean);
    const solde = quantile(ms.map((x) => Object.values(x.flux).reduce((a, b) => a + b, 0)), 0.5);
    md.push(`| ${m0.parMois[i].mois} | ${pc(quantile(ms.map((x) => x.ecartMoyenne), 0.5))} | ${cats.map((k) => eurC(quantile(ms.map((x) => x.flux[k] || 0), 0.5))).join(' | ')} | ${eurC(solde)} |`);
  }
  md.push('', 'Les flux sont signés : + une source (argent qui entre), − un puits (argent qui sort). Solde net par jour = variation de la masse.', '');
  md.push(...decrireMasse(runs.reduce((a, b) => (Math.abs(b.masse.pente90j || 0) > Math.abs(a.masse.pente90j || 0) ? b : a)), R), '');

  // Approvisionnement
  md.push('### Approvisionnement par ville (essentiels) : hors / pendant / récupération', '');
  const ess = runs[0].essentiels.produits;
  md.push('Part servie (consommé ÷ besoin), médiane des graines : moyenne hors événement, pire jour hors événement, pire jour pendant un événement. En gras : sous la cible.', '');
  md.push(`| Ville | ${ess.map((p) => `${nomProduit(R, p)} hors (moy. / pire)`).join(' | ')} | ${ess.map((p) => `${nomProduit(R, p)} pendant (pire)`).join(' | ')} |`, `|---|${ess.map(() => '---').join('|')}|${ess.map(() => '---').join('|')}|`);
  const oE = donnees.reglagesObjectifs.essentiels;
  for (const v of R.villes.map((x) => x.id)) {
    const cel = (p, champ) => quantile(runs.map((r) => (r.essentiels.parVilleProduit.find((x) => x.ville === v && x.produit === p) || {})[champ]), 0.5);
    const f = (x, s) => (x == null ? '—' : x < s ? `**${pc0(x, 0)}**` : pc0(x, 0));
    md.push(`| ${nomVille(R, v)} | ${ess.map((p) => `${f(cel(p, 'moyenne'), oE.moyenneMin)} / ${f(cel(p, 'min'), oE.jourMin)}`).join(' | ')} | ${ess.map((p) => f(cel(p, 'minPendant'), 0)).join(' | ')} |`);
  }
  const recs = runs.flatMap((r) => r.essentiels.recuperations.filter((x) => x.observable));
  md.push('', `Récupérations après événement (essentiels passés sous le seuil) : ${recs.length} cas ; durée de retour médiane ${quantile(recs.map((x) => (x.joursRetour == null ? NaN : x.joursRetour)), 0.5) ?? '—'} j ; jamais revenus avant la fin : ${recs.filter((x) => x.joursRetour == null).length}.`, '');

  // Prix
  md.push('### Prix', '');
  const ph = runs.map((r) => r.prix.hors);
  md.push(`Référence : ${runs[0].prix.reference === 'depart' ? 'prix de départ calculé par les règles' : 'moyenne de la période de référence'}. Hors événement : ${quantile(ph.map((x) => x.dehors), 0.5)} marché-jours hors bornes (médiane des graines) sur ${num(quantile(ph.map((x) => x.n), 0.5))} ; ${quantile(ph.map((x) => x.marchesDehors), 0.5)} marché(s).`, '');
  const pires = ph.flatMap((x, i) => x.pires.map((y) => ({ ...y, graine: runs[i].graine }))).sort((a, b) => Math.abs(Math.log(b.pire)) - Math.abs(Math.log(a.pire))).slice(0, 10);
  if (pires.length) {
    md.push('| Marché (hors événement) | Pire rapport à la référence | Jour | Jours hors bornes | Graine |', '|---|---|---|---|---|');
    for (const x of pires) md.push(`| ${nomMarche(R, x.marche)} | ×${num(x.pire, 2)} | J${x.pireJour} | ${x.jours} | ${x.graine} |`);
    md.push('');
  }
  const rp = runs.flatMap((r) => r.prix.recuperations.filter((x) => x.observable));
  md.push(`Pendant un événement : ${quantile(runs.map((r) => r.prix.pendant.dehors), 0.5)} marché-jours hors bornes (médiane). Retour après événement : ${rp.length} marchés écartés de plus de la tolérance ; retour médian ${quantile(rp.map((x) => (x.joursRetour == null ? NaN : x.joursRetour)), 0.5) ?? '—'} j, jamais revenus : ${rp.filter((x) => x.joursRetour == null).length}.`, '');
  const oRecPrix = donnees.objectifs.find((x) => x.id === 'prix.recuperation' && x.scenario === principal);
  if (oRecPrix && oRecPrix.comparaisonReference) {
    const c = oRecPrix.comparaisonReference;
    md.push(`Niveau de référence du retour : le **niveau normal** du marché (moyenne de ses derniers jours sans aucun événement, à défaut le prix de départ) ; un retour interrompu par un autre événement n'est pas jugé. Avec l'ancienne référence (7 jours avant le début, même pendant un autre événement), toutes graines : ${c.ancienne.tropLents} retours trop lents dont ${c.ancienne.jamais} « jamais revenus » ; avec la nouvelle : ${c.nouvelle.tropLents} dont ${c.nouvelle.jamais}. Faux positifs de l'ancienne : **${c.fauxPositifs}** (${c.dontEcartes} jamais écartés du niveau normal, ${c.dontInterrompus} interrompus par un autre événement, ${c.fauxJamais} « jamais revenus »).`, '');
  }

  // Électricité
  md.push('### Électricité et congestion', '');
  md.push(`Jours avec au moins une ligne saturée (médiane) : ${quantile(runs.map((r) => r.congestion.joursAvecSaturation), 0.5)} sur ${jours} ; écart de prix de gros entre villes : jusqu'à ×${num(quantile(runs.map((r) => r.congestion.ecartPrixMax), 0.5), 2)}, en fin de période ×${num(quantile(runs.map((r) => r.congestion.ecartPrixFin), 0.5), 2)}.`, '');
  const lg = runs.flatMap((r) => r.congestion.lignes.map((l) => ({ ...l, graine: r.graine }))).sort((a, b) => b.maxConsecutifsHors - a.maxConsecutifsHors).slice(0, 8);
  if (lg.length) {
    md.push('| Ligne | Graine | Jours saturés (dont hors événement) | Plus longue suite hors événement | Capacité départ → fin | Renforts |', '|---|---|---|---|---|---|');
    for (const l of lg) md.push(`| ${nomVille(R, l.de)} – ${nomVille(R, l.vers)} | ${l.graine} | ${l.joursSat} (${l.joursSatHors}) | ${l.maxConsecutifsHors} j${l.debut ? ` dès J${l.debut}` : ''} | ${num(l.capInitiale)} → ${num(l.cap)} MW | ${l.renforts} |`);
    md.push('');
  }

  // Fret
  md.push('### Fret', '');
  md.push(`Lots des comptoirs de négoce livrés par des joueurs (médiane des graines) : ${quantile(runs.map((r) => r.fret.lotsJoueurs), 0.5)} (${eurC(quantile(runs.map((r) => r.fret.remunerationJoueurs), 0.5))}) ; lots partis en convoi PNJ : ${num(quantile(runs.map((r) => r.fret.lotsConvois), 0.5))}.`, '');

  // PNJ
  md.push('### Entreprises PNJ', '');
  md.push('| Mesure (sur la période) | Médiane | Min | Max |', '|---|---|---|---|');
  for (const k of ['creations', 'extensions', 'fermetures', 'reprises', 'renflouements', 'faillites', 'concurrents']) { const d = distribution(runs.map((r) => r.pnj[k])); md.push(`| ${k} | ${d.mediane} | ${d.min} | ${d.max} |`); }
  if (runs[0].pnj.parMetier) {
    md.push('', '| Métier (toutes graines) | Sociétés | Actives à la fin | Faillites | Ouvertures | Agrandissements | Fermetures | Reprises |', '|---|---|---|---|---|---|---|---|');
    for (const m of runs[0].pnj.parMetier) {
      const xs = runs.map((r) => r.pnj.parMetier.find((y) => y.id === m.id));
      const s = (k) => xs.reduce((a, y) => a + y[k], 0);
      md.push(`| ${{ production: 'Production', transport: 'Transport', negoce: 'Négoce' }[m.id]} | ${s('societes')} | ${s('actives')} | ${s('faillites')} | ${s('ouvertures')} | ${s('extensions')} | ${s('fermetures')} | ${s('reprises')} |`);
    }
    const n = (k) => distribution(runs.map((r) => r.pnj.negoce[k]));
    const ligne = (titre, d, f = (x) => x) => md.push(`| ${titre} | ${f(d.mediane)} | ${f(d.min)} | ${f(d.max)} |`);
    md.push('', '| Comptoirs de négoce | Médiane | Min | Max |', '|---|---|---|---|');
    ligne('en activité au départ', n('actifsDebut'));
    ligne('en activité à la fin', n('actifsFin'));
    ligne('en activité, au plus bas', n('actifsMin'));
    ligne('en chantier à la fin', n('chantiersFin'));
    ligne('fermés (liquidation ou dépôt à vendre) à la fin', n('fermesFin'));
    ligne('trésorerie à la fin', n('tresorerieFin'), eurC);
    ligne('part de la masse monétaire à la fin', n('partMasseFin'), (x) => pc0(x, 1));
  }
  md.push('', '| Tempérament (production) | Sociétés | Faillites | Ouvertures | Agrandissements | Fermetures | Reprises |', '|---|---|---|---|---|---|---|');
  for (const t of runs[0].pnj.parTemperament) {
    const xs = runs.map((r) => r.pnj.parTemperament.find((y) => y.id === t.id));
    const s = (k) => xs.reduce((a, y) => a + y[k], 0);
    md.push(`| ${t.nom} | ${t.societes} | ${s('faillites')} | ${s('ouvertures')} | ${s('extensions')} | ${s('fermetures')} | ${s('reprises')} |`);
  }
  md.push('', `Quelques décisions (graine ${runs[0].graine}) : ${runs[0].pnj.journal.slice(-6).map((x) => `J${x.jour} ${x.texte}`).join(' ; ') || 'aucune'}.`, '');

  // Retour des prix : médiane / max ; « jamais revenu » quand un marché n'est pas revenu avant la fin de la période.
  const retourLisible = (retours) => {
    const jamais = retours.some((x) => x.max === null || x.max === undefined);
    const medianes = retours.map((x) => x.mediane);
    const med = medianes.filter((x) => x == null).length > medianes.length / 2 ? null : quantile(medianes.filter((x) => x != null), 0.5);
    const max = jamais ? null : Math.max(...retours.map((x) => x.max));
    const j = (x) => (x == null ? 'jamais revenu' : `${x} j`);
    const n = retours.reduce((a, x) => a + (x.jamais || 0), 0);
    return `${j(med)} / ${j(max)}${n ? ` (${n} marché(s) jamais revenu(s))` : ''}`;
  };
  // Événements (tous les scénarios : les isolés sont faits pour ça)
  md.push('### Événements : amplitude, propagation, récupération', '');
  const tousEv = donnees.simulationsDetail.flatMap((r) => r.evenements.filter((x) => x.amplitude).map((x) => ({ ...x, scenario: r.scenario, graine: r.graine })));
  if (!tousEv.length) md.push('Aucun événement survenu.', '');
  else {
    md.push('Par type (toutes graines et tous scénarios, isolés compris) : écart de prix maximal sur les marchés directs (par rapport aux 7 jours d\'avant), marchés indirects qui ont bougé de plus de la tolérance, essentiel au plus bas, durée de retour des prix vers leur niveau normal (médiane / max, jours après la fin).', '');
    md.push('| Événement | Survenus | Écart direct (médiane) | Indirects touchés (médiane) | Essentiel au plus bas | Retour des prix (méd. / max) |', '|---|---|---|---|---|---|');
    const parType = {};
    for (const x of tousEv) (parType[x.type] = parType[x.type] || []).push(x);
    for (const [t, xs] of Object.entries(parType).sort((a, b) => b[1].length - a[1].length)) {
      const retours = xs.filter((x) => x.amplitude.retoursPrix).map((x) => x.amplitude.retoursPrix);
      const ess2 = xs.map((x) => x.amplitude.essentielMin).filter((x) => x != null);
      md.push(`| ${xs[0].nom} (\`${t}\`) | ${xs.length} | ${pc0(quantile(xs.map((x) => x.amplitude.directMax), 0.5), 0)} | ${quantile(xs.map((x) => x.amplitude.indirectBouges), 0.5)} | ${ess2.length ? pc0(Math.min(...ess2), 0) : '—'} | ${retours.length ? retourLisible(retours) : '—'} |`);
    }
    md.push('');
  }

  // Balayage et scénarios
  const sc = donnees.passage.scenarios;
  if (sc.length > 1) {
    md.push('### Scénarios et balayage : effet sur les objectifs', '');
    if (donnees.passage.config.balayage) md.push(`Balayage de \`${donnees.passage.config.balayage.chemin}\` : chaque colonne est une valeur. Une hypothèse se valide quand l'objectif visé s'améliore sans en dégrader d'autres.`, '');
    md.push(`| Objectif | ${sc.map((s) => s.nom).join(' | ')} |`, `|---|${sc.map(() => '---').join('|')}|`);
    const ids = [...new Set(donnees.objectifs.map((x) => x.id))];
    for (const id of ids) {
      const cells = sc.map((s) => { const x = donnees.objectifs.find((y) => y.id === id && y.scenario === s.id); return x ? (x.statut === 'non évalué' ? '⚪' : `${x.statut === 'atteint' ? '✅' : '❌'} ${echapper(x.valeur)}`) : '—'; });
      md.push(`| ${donnees.objectifs.find((y) => y.id === id).nom} | ${cells.join(' | ')} |`);
    }
    md.push('');
  }

  // Performance
  md.push('### Performance', '');
  const pf = donnees.simulationsDetail.map((r) => r.perf);
  md.push(`Pas moyen ${num(quantile(pf.map((x) => x.msParPas), 0.5), 2)} ms (pire simulation ${num(Math.max(...pf.map((x) => x.msParPas)), 2)} ms ; pas le plus long ${num(Math.max(...pf.map((x) => x.msParPasMax)), 0)} ms) ; état ${num(quantile(pf.map((x) => x.octetsEtat), 0.5) / 1024)} Ko ; ${num(quantile(pf.map((x) => x.joursParSeconde), 0.5), 2)} jour simulé/s par simulation ; décisions des robots ${num(quantile(pf.map((x) => x.robotsMs), 0.5) / 1000, 1)} s par simulation.${pf.some((x) => x.lignesBase) ? ` Base : ${num(quantile(pf.map((x) => x.lignesBase), 0.5))} lignes en fin, projection ${num(quantile(pf.map((x) => x.projectionLignesAn), 0.5))} lignes/an.` : ' Base non mesurée (option « mesurer la base » décochée).'}`, '');
  // Part de l'instrumentation du banc (ce que le jeu ne calcule pas).
  const inst = pf.filter((x) => x.instrumentation);
  if (inst.length) {
    const part = (x) => { const i = x.instrumentation; return (i.echangesMs + i.relevesMs + i.suiviMs) / Math.max(1, x.ms); };
    const med = (f) => quantile(inst.map(f), 0.5);
    const crochetParPas = med((x) => x.instrumentation.echangesMs / Math.max(1, x.pas));
    md.push(`Instrumentation du banc (calculs que le jeu ne fait pas) : **${pc0(med(part))}** du temps de calcul (médiane des simulations) — crochet des échanges ${num(med((x) => x.instrumentation.echangesMs) / 1000, 1)} s (${num(crochetParPas, 2)} ms par pas, compté dans le pas moyen ci-dessus ; ${num(med((x) => x.instrumentation.echangesAppels) / Math.max(1, quantile(pf.map((x) => x.pas), 0.5)), 0)} échanges par pas, chronométré sur 1 sur 32), relevés quotidiens ${num(med((x) => x.instrumentation.relevesMs) / 1000, 1)} s, suivi des robots ${num(med((x) => x.instrumentation.suiviMs) / 1000, 1)} s. Pas du moteur seul ≈ ${num(quantile(pf.map((x) => x.msParPas), 0.5) - crochetParPas, 2)} ms.`, '');
  }
  md.push(`Estimation pour le préréglage « standard » (365 jours × 8 graines, robots standard) à la vitesse mesurée ici : **${dureeLisible(donnees.vitesse.standard8)}** sur un PC de 8 cœurs (7 utilisés), **${dureeLisible(donnees.vitesse.standard16)}** sur 16 cœurs (8 utilisés : une simulation par graine ; une simulation ne se partage pas entre cœurs).`, '');
  return md;
}

/** Tous les diagnostics capturés, par simulation (annexe). */
function genererAnnexeDiagnostics(donnees, R) {
  const md = ['# Annexe — tous les diagnostics capturés', '', 'Un diagnostic est capturé le premier jour où un essentiel passe sous le seuil (et le pire jour de l\'épisode), ou le premier jour où un prix sort des bornes. Étiquette : hors, direct, indirect, récupération.', ''];
  for (const r of donnees.simulationsDetail) {
    if (!r.incidents.length) continue;
    md.push(`## ${r.id} (${r.incidents.length} diagnostics)`, '');
    for (const d of r.incidents) md.push(...decrireDiagnostic(d, R));
    md.push('');
  }
  if (md.length === 4) md.push('Aucun diagnostic : aucun essentiel mal servi, aucun prix hors bornes.');
  return md.join('\n');
}

module.exports = { genererRapport, genererAnnexeDiagnostics };
