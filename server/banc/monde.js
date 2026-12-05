'use strict';
/*
 * Banc d'équilibrage — construire le monde d'UNE simulation (un scénario, une graine).
 *
 * Le banc utilise EXACTEMENT le moteur du jeu (server/moteur/) et ses règles (regles/). Rien n'est
 * copié ni simplifié. Les différences avec une partie réelle sont toutes ici, et toutes en mémoire :
 *   - réglages d'essai : des valeurs de regles/parametres.json remplacées pour ce passage
 *     (chargerRegles les fusionne AVANT de dériver le monde, comme le font les tests) ;
 *   - graine : comme scripts/simuler-p5.js, la graine n du banc donne monde.graine + n × 7919
 *     (la graine 1 du banc rejoue donc la graine 1 du rapport P5) ; la graine 0 = celle du fichier ;
 *   - mécanismes désactivés (pour isoler un effet) :
 *       événements « aucun »          → evenements.frequence = 0 (l'admin pourrait toujours en déclencher)
 *       événements « seulement cochés » → les types non cochés ont une probabilité nulle (la suite des
 *                                      tirages au sort reste la même : un type coché tombe le même jour
 *                                      qu'avec tous les types)
 *       saisons désactivées           → tous les facteurs de regles/saisons.json valent 1
 *       concurrents PNJ désactivés    → concurrents.max = 0 (aucune création)
 *       négociants de secours retirés → distribution.partSecours = 0
 *       congestion désactivée         → capacité des lignes à haute tension illimitée
 *   - événement isolé : déclenché au jour voulu par la même fonction que l'écran d'administration.
 * Le dossier regles/ n'est jamais écrit.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chargerRegles, DOSSIER_REGLES, siteImplantable } = require('../regles');
const { Simulation } = require('../moteur/simulation');
const evenements = require('../moteur/evenements');
const { heureLocale } = require('../temps-paris');
const { creerRobotsP5, ajouterEntretien } = require('../robots-p5');
const { Producteur, Transporteur, SpeculateurMoyenne, SpeculateurEvenements } = require('../robots-p3');

const H = 3600000;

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

/** Graine du monde pour la graine n du banc (même formule que scripts/simuler-p5.js). */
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
  if (!scenario.monde.secours) chemins['distribution.partSecours'] = 0;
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

// ---------------------------------------------------------------- Robots

/*
 * Robots de la GRILLE : plusieurs robots par métier dans plusieurs villes, tous avec les mêmes
 * moyens (même capital, mêmes véhicules pour les transporteurs, mêmes produits pour les
 * spéculateurs) : ce qui les sépare, c'est la ville. Producteurs : un par filière et par ville,
 * sur le premier site débutant de la filière possible dans cette ville (sinon : pas de robot).
 */
function creerRobotsGrille(sim, g) {
  const R = sim.regles;
  let n = 9500;
  const id = () => { n += 1; return n; };
  const liste = [];
  const nonInstalles = [];
  const filieres = (g.filieres && g.filieres.length ? g.filieres : R.filieres.map((f) => f.id)).map((f) => R.filieres.find((x) => x.id === f));
  for (const ville of g.villes) {
    for (let k = 1; k <= g.parCase; k++) {
      const suffixe = g.parCase > 1 ? `-${k}` : '';
      for (const m of g.metiers) {
        if (m === 'producteur') {
          for (const f of filieres) {
            const type = f.debutant.find((tid) => siteImplantable(R.siteParId[tid], R.villeParId[ville]));
            if (!type) { nonInstalles.push(`${f.id}@${ville} (aucun site débutant possible)`); continue; }
            const r = new Producteur(sim, id(), `prod-${f.id}-${ville}${suffixe}`, ville, type, 99000);
            r.filiere = f.id;
            liste.push(r);
          }
        } else if (m === 'transporteur') {
          liste.push(new Transporteur(sim, id(), `transport-${ville}${suffixe}`, ville, g.vehicules && g.vehicules.length ? g.vehicules : ['semi-remorque', 'camion-citerne']));
        } else if (m === 'speculateur-moyenne') {
          liste.push(new SpeculateurMoyenne(sim, id(), `specmoy-${ville}${suffixe}`, ville, ['farine', 'meubles', 'planches', 'sucre']));
        } else if (m === 'speculateur-evenements') {
          liste.push(new SpeculateurEvenements(sim, id(), `specev-${ville}${suffixe}`, ville));
        }
      }
    }
  }
  for (const r of liste) {
    r.ville = r.ville || r.ent && r.ent.siege;
    if (r.metier === 'producteur' && !r.site) nonInstalles.push(`${r.pseudo} (plus d'emplacement libre)`);
  }
  return { robots: ajouterEntretien(Object.fromEntries(liste.map((r) => [r.pseudo, r]))), nonInstalles };
}

// Ville d'un robot (pour la grille métier × ville).
function villeRobot(rb) {
  if (rb.ville) return rb.ville;
  const ent = rb.ent;
  return ent ? ent.siege : null;
}

/*
 * Crée le monde d'une simulation. Retourne { sim, robots, t0, regles, reglagesAppliques, nonInstalles }.
 */
function creerMonde(scenario, graine, dateDepart, dossier = DOSSIER_REGLES) {
  const { regles, reglagesAppliques } = preparerRegles(scenario, graine, dossier);
  const t0 = minuitParis(dateDepart, regles.parametres.temps.fuseau);
  const sim = new Simulation(regles, null, { t0 });
  let robots = {};
  let nonInstalles = [];
  if (scenario.robots.mode === 'standard') robots = creerRobotsP5(sim);
  else if (scenario.robots.mode === 'grille') ({ robots, nonInstalles } = creerRobotsGrille(sim, scenario.robots));
  for (const rb of Object.values(robots)) rb.villeBanc = villeRobot(rb);
  return { sim, robots, t0, regles, reglagesAppliques, nonInstalles };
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

module.exports = { preparerRegles, creerMonde, injecter, minuitParis, graineMonde, versObjet };
