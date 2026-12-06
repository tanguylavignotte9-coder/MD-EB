'use strict';
/*
 * Banc d'équilibrage — construire le monde d'UNE simulation (un scénario, une graine).
 *
 * Le banc utilise EXACTEMENT le moteur du jeu (server/moteur/) et ses règles (regles/). Rien n'est
 * copié ni simplifié. Les différences avec une partie réelle sont toutes ici, et toutes en mémoire :
 *   - réglages d'essai : des valeurs de regles/parametres.json remplacées pour ce passage
 *     (chargerRegles les fusionne AVANT de dériver le monde, comme le font les tests) ;
 *   - graine : la graine n du banc donne monde.graine + n × 7919 (la même formule que l'ancien script
 *     de simulation P5 : la graine 1 du banc rejoue la graine 1 du rapport P5) ; la graine 0 = celle du fichier ;
 *   - mécanismes désactivés (pour isoler un effet) :
 *       événements « aucun »          → evenements.frequence = 0 (l'admin pourrait toujours en déclencher)
 *       événements « seulement cochés » → les types non cochés ont une probabilité nulle (la suite des
 *                                      tirages au sort reste la même : un type coché tombe le même jour
 *                                      qu'avec tous les types)
 *       saisons désactivées           → tous les facteurs de regles/saisons.json valent 1
 *       concurrents PNJ désactivés    → concurrents.max = 0 (aucune création)
 *       aucune nouvelle entreprise de négoce → negoce.ouverturesMaxParJour = 0
 *       congestion désactivée         → capacité des lignes à haute tension illimitée
 *   - événement isolé : déclenché au jour voulu par la même fonction que l'écran d'administration.
 * Le dossier regles/ n'est jamais écrit.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chargerRegles, DOSSIER_REGLES } = require('../regles');
const { Simulation } = require('../moteur/simulation');
const evenements = require('../moteur/evenements');
const { heureLocale } = require('../temps-paris');
const { creerRobotsStandard } = require('../robots/standard');
const { creerRobotsGrille } = require('../robots/grille');
const { H } = require('../constantes');


// Objet imbriqué à partir de chemins (« argent.taxeTransaction » → { argent: { taxeTransaction } }).
function versObjet(chemins) {
  const res = {};
  for (const [chemin, v] of Object.entries(chemins)) {
    const morceaux = chemin.split('.');
    let o = res;
    for (const k of morceaux.slice(0, -1)) o = o[k] = o[k] || {};
    o[morceaux.at(-1)] = v;
  }
  return res;
}

/** Graine du monde pour la graine n du banc. */
function graineMonde(baseFichier, n) {
  return n ? (baseFichier + n * 7919) >>> 0 : baseFichier >>> 0;
}

/** Instant de minuit (heure de Paris) au début du jour « AAAA-MM-JJ ». */
function minuitParis(date, fuseau = 'Europe/Paris') {
  const [a, m, j] = date.split('-').map(Number);
  // Minuit à Paris = 23 h ou 22 h UTC la veille : on part de 22 h UTC et on avance d'heure en heure.
  let t = Date.UTC(a, m - 1, j) - 2 * H;
  for (let i = 0; i < 4; i++, t += H) {
    const h = heureLocale(t, fuseau);
    if (h.date === date && h.heure === 0) return t;
  }
  throw new Error(`Date de départ impossible : ${date}`);
}

/*
 * Les règles d'une simulation : regles/ + réglages d'essai + graine + mécanismes du scénario.
 * Retourne { regles, reglagesAppliques } (reglagesAppliques = toutes les valeurs remplacées).
 */
function preparerRegles(scenario, graine, dossier = DOSSIER_REGLES) {
  const brut = JSON.parse(fs.readFileSync(path.join(dossier, 'parametres.json'), 'utf8'));
  const chemins = { ...scenario.reglagesEssai };
  const base = chemins['monde.graine'] !== undefined ? chemins['monde.graine'] : brut.monde.graine;
  chemins['monde.graine'] = graineMonde(base, graine);
  const ev = scenario.evenements;
  const frequenceFichier = chemins['evenements.frequence'] !== undefined ? chemins['evenements.frequence'] : brut.evenements.frequence;
  if (ev.mode === 'aucun') chemins['evenements.frequence'] = 0;
  else chemins['evenements.frequence'] = frequenceFichier * (ev.frequence ?? 1);
  if (!scenario.monde.concurrents) chemins['concurrents.max'] = 0;
  if (!scenario.monde.negoce) chemins['negoce.ouverturesMaxParJour'] = 0;
  const regles = chargerRegles({ dossier, parametres: versObjet(chemins) });
  if (ev.mode === 'coches') {
    const coches = new Set(ev.types);
    for (const t of regles.evenements) if (!coches.has(t.id)) t.probaJour = 0;
  }
  if (!scenario.saisons) {
    for (const section of ['cout', 'demande', 'capacite']) {
      for (const cle of Object.keys(regles.saisons[section] || {})) if (!cle.startsWith('_')) regles.saisons[section][cle] = new Array(12).fill(1);
    }
  }
  if (!scenario.monde.congestion) for (const l of regles.lignes) l.capaciteMW = 1e9;
  return { regles, reglagesAppliques: chemins };
}

// ---------------------------------------------------------------- Robots (voir server/robots/)

// Ville d'un robot (pour la grille métier × ville).
function villeRobot(rb) {
  if (rb.ville) return rb.ville;
  const ent = rb.ent;
  return ent ? ent.siege : null;
}

/*
 * Le robot s'est-il installé ? Jugé À LA CRÉATION (pas à la fin : un robot qui fait faillite en cours
 * d'année reste compté, sinon les seuls survivants feraient la moyenne), pour CETTE graine.
 * Producteur : un site en chantier ou en service ; transporteur : au moins un véhicule ; autres : une
 * entreprise. Sinon, la raison : l'action refusée par le jeu, ou l'absence d'emplacement.
 */
function installation(rb, nonInstalles) {
  // (Tour 3 : un spéculateur sans réserve ne peut rien stocker. Avant, il comptait « installé » à 0,0 % : faute de
  // local libre après les producteurs de la grille, la moitié des spéculateurs du tour 2 n'ont jamais rien fait.)
  const installe = rb.metier === 'producteur' || rb.metier === 'speculateur' ? Boolean(rb.site) : rb.metier === 'transporteur' ? Boolean(rb.ent && rb.ent.vehicules && rb.ent.vehicules.length) : Boolean(rb.ent);
  if (installe) return { installe: true, raison: null };
  const refus = Object.keys(rb.erreurs || {});
  const place = nonInstalles.find((x) => x.startsWith(`${rb.pseudo} `));
  const raison = refus.length ? `refusé par le jeu : ${refus.slice(0, 2).join(' ; ')}`
    : place ? place.slice(rb.pseudo.length + 1).replace(/^\(|\)$/g, '')
      : !rb.ent ? 'entreprise non fondée' : rb.metier === 'transporteur' ? 'aucun véhicule obtenu' : rb.metier === 'speculateur' ? 'aucune réserve : plus de local libre dans la ville' : 'aucun site obtenu';
  return { installe: false, raison };
}

/*
 * Crée le monde d'une simulation. Retourne { sim, robots, t0, regles, reglagesAppliques, nonInstalles, nonViables }
 * (nonViables : cases de la grille décidées non viables à partir des règles, sans robot ; voir robots/viabilite.js).
 */
function creerMonde(scenario, graine, dateDepart, dossier = DOSSIER_REGLES) {
  const { regles, reglagesAppliques } = preparerRegles(scenario, graine, dossier);
  const t0 = minuitParis(dateDepart, regles.parametres.temps.fuseau);
  const sim = new Simulation(regles, null, { t0 });
  let robots = {};
  let nonInstalles = [];
  let nonViables = [];
  if (scenario.robots.mode === 'standard') robots = creerRobotsStandard(sim);
  else if (scenario.robots.mode === 'grille') ({ robots, nonInstalles, nonViables } = creerRobotsGrille(sim, scenario.robots));
  for (const rb of Object.values(robots)) { rb.villeBanc = villeRobot(rb); rb.installation = installation(rb, nonInstalles); }
  return { sim, robots, t0, regles, reglagesAppliques, nonInstalles, nonViables };
}

/*
 * Événement isolé : déclenché au jour prévu, dans la ville demandée (sinon la première ville où il
 * est possible), pour sa durée moyenne. Même fonction que l'écran d'administration.
 */
function injecter(sim, injection) {
  const R = sim.regles;
  const type = R.evenementParId[injection.type];
  let ville = injection.ville;
  if (type.portee === 'ville') {
    const possibles = evenements.villesPossibles(R, type).map((v) => v.id);
    if (!ville || !possibles.includes(ville)) ville = possibles[0];
  } else if (type.portee === 'ligne') {
    ville = ville || R.lignes[0].de;
  }
  const ctx = sim.contexte(sim.etat.dernierPas);
  return evenements.declencher(ctx, { type: injection.type, ville });
}

module.exports = { preparerRegles, creerMonde, injecter, graineMonde };
