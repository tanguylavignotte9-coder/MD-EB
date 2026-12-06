'use strict';
/*
 * Banc d'équilibrage — la CONFIGURATION d'un passage.
 *
 * Un « passage » = un ensemble de simulations lancées ensemble : plusieurs scénarios (le monde
 * principal, et éventuellement un monde de référence sans événement, sans concurrents, des
 * événements isolés, les valeurs d'un balayage...) × plusieurs graines. Chaque couple
 * (scénario, graine) est une « simulation » indépendante, calculée par un cœur du processeur.
 *
 * Ce module :
 *   - complète une configuration avec les valeurs par défaut et la VALIDE (valeurs bornées,
 *     combinaisons impossibles) avec des messages en français ;
 *   - en déduit la liste des scénarios et des simulations ;
 *   - estime la durée du passage ;
 *   - liste les réglages d'essai possibles (toutes les valeurs de regles/parametres.json).
 *
 * Il ne modifie jamais regles/ : les réglages d'essai sont appliqués en mémoire, au chargement
 * des règles de chaque simulation (voir monde.js).
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DOSSIER_REGLES, lireChemin } = require('../regles');
const { EPS } = require('../constantes');

const RACINE = path.join(__dirname, '..', '..');
const DOSSIER_EQUILIBRAGE = path.join(RACINE, 'equilibrage');
const DOSSIER_RAPPORTS = path.join(DOSSIER_EQUILIBRAGE, 'rapports');
const DOSSIER_CONFIGS = path.join(DOSSIER_EQUILIBRAGE, 'configs');
const FICHIER_VITESSE = path.join(DOSSIER_EQUILIBRAGE, 'vitesse-mesuree.json');

// Vitesse par défaut (jours simulés par seconde et par cœur, avec les 20 robots standard),
// remplacée par la dernière vitesse mesurée sur ce PC dès le premier passage.
const VITESSE_DEFAUT = 0.6;
const JOURS_MAX = 1095;
const SIMULATIONS_MAX = 400;

const METIERS_GRILLE = ['producteur', 'transporteur', 'speculateur-moyenne', 'speculateur-evenements'];
const MODES_EVENEMENTS = ['aucun', 'hasard', 'coches'];
const MODES_ROBOTS = ['aucun', 'standard', 'grille'];

// Sections de parametres.json qui ne jouent pas sur l'économie (serveur, sécurité...) : pas de réglage d'essai.
const SECTIONS_EXCLUES = ['serveur', 'securite', 'sauvegardes', 'historique', 'messages', 'temps', 'profilsHoraires', 'profilsHebdo'];

const DEFAUT = {
  nom: 'passage',
  note: '',
  prereglage: null,
  jours: 90,
  dateDepart: '2026-02-02',
  grainesNombre: 3,
  grainesListe: null,
  evenements: { mode: 'hasard', types: [], frequence: 1, isoles: false, isolesJour: 21, isolesVille: null },
  saisons: true,
  robots: { mode: 'standard', metiers: ['producteur', 'transporteur', 'speculateur-moyenne'], villes: ['paris', 'lyon', 'marseille', 'rennes', 'lille'], parCase: 1, filieres: [], vehicules: ['semi-remorque', 'camion-citerne'] },
  monde: { concurrents: true, negoce: true, congestion: true },
  scenarios: { sansEvenement: false, sansConcurrents: false, sansNegoce: false, sansCongestion: false },
  reglagesEssai: {},
  balayage: null,
  coeurs: 0, // 0 = automatique (tous les cœurs sauf un)
  options: { mesurerBase: false },
};

const copie = (x) => JSON.parse(JSON.stringify(x));

function fusionner(base, ajout) {
  const res = copie(base);
  for (const [k, v] of Object.entries(ajout || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && res[k] && typeof res[k] === 'object' && !Array.isArray(res[k])) res[k] = fusionner(res[k], v);
    else res[k] = copie(v);
  }
  return res;
}

function lireJson(fichier) {
  return JSON.parse(fs.readFileSync(fichier, 'utf8'));
}

/** Le contenu de regles/objectifs-equilibrage.json (avec un message clair s'il est illisible). */
function lireObjectifs(dossierRegles = DOSSIER_REGLES) {
  try {
    return lireJson(path.join(dossierRegles, 'objectifs-equilibrage.json'));
  } catch (e) {
    throw new Error(`Fichier regles/objectifs-equilibrage.json illisible : ${e.message}`);
  }
}

/** Les préréglages fournis (equilibrage/configs/prereglage-*.json), dans l'ordre de leur champ « ordre ». */
function prereglages() {
  if (!fs.existsSync(DOSSIER_CONFIGS)) return [];
  return fs.readdirSync(DOSSIER_CONFIGS).filter((f) => /^prereglage-[a-z0-9-]+\.json$/.test(f))
    .map((f) => ({ fichier: f, ...lireJson(path.join(DOSSIER_CONFIGS, f)) }))
    .sort((a, b) => (a.ordre || 99) - (b.ordre || 99));
}

/** Configurations enregistrées par l'utilisateur (equilibrage/configs/*.json hors préréglages). */
function configsEnregistrees() {
  if (!fs.existsSync(DOSSIER_CONFIGS)) return [];
  return fs.readdirSync(DOSSIER_CONFIGS).filter((f) => f.endsWith('.json') && !f.startsWith('prereglage-')).sort()
    .map((f) => { try { return { fichier: f, ...lireJson(path.join(DOSSIER_CONFIGS, f)) }; } catch { return null; } })
    .filter(Boolean);
}

function nombreCoeurs() {
  return typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
}

/** Dernière vitesse mesurée sur ce PC (jours simulés par seconde et par cœur). */
function vitesseMesuree() {
  try {
    const v = lireJson(FICHIER_VITESSE);
    if (v.joursParSecondeParCoeur > 0) return v;
  } catch { /* pas encore de mesure */ }
  return { joursParSecondeParCoeur: VITESSE_DEFAUT, source: 'valeur par défaut (aucun passage encore mesuré sur ce PC)' };
}

/*
 * Les réglages d'essai possibles : toutes les valeurs (nombres, booléens) de regles/parametres.json,
 * hors sections techniques. Chaque entrée : chemin, valeur actuelle, explication (le commentaire de
 * sa section, ou celui de regles/reglages.json quand l'administrateur peut aussi la régler), bornes.
 */
function listeReglages(dossierRegles = DOSSIER_REGLES) {
  const P = lireJson(path.join(dossierRegles, 'parametres.json'));
  const admin = {};
  try { for (const g of lireJson(path.join(dossierRegles, 'reglages.json')).reglages) admin[g.chemin] = g; } catch { /* facultatif */ }
  const res = [];
  const parcourir = (o, prefixe, commentaire) => {
    const com = typeof o._commentaire === 'string' ? o._commentaire : commentaire;
    for (const [k, v] of Object.entries(o)) {
      if (k.startsWith('_')) continue;
      const chemin = prefixe ? `${prefixe}.${k}` : k;
      if (!prefixe && SECTIONS_EXCLUES.includes(k)) continue;
      if (v && typeof v === 'object' && !Array.isArray(v)) parcourir(v, chemin, com);
      else if (typeof v === 'number' || typeof v === 'boolean') {
        const g = admin[chemin];
        // Bornes de l'écran d'administration, ramenées à l'unité du fichier (min et max y sont dans l'unité affichée).
        const e = g ? g.echelle || 1 : 1;
        res.push({ chemin, valeur: v, section: chemin.split('.')[0], explication: g ? g.explication : (com || ''), nom: g ? g.nom : null, min: g ? g.min / e : null, max: g ? g.max / e : null });
      }
    }
  };
  parcourir(P, '', '');
  return res;
}

// Une valeur d'essai est-elle acceptable pour ce chemin ? Retourne un message d'erreur, ou null.
function verifierValeur(P, chemin, valeur, admin) {
  const actuelle = lireChemin(P, chemin);
  if (actuelle === undefined) return `le réglage « ${chemin} » n'existe pas dans regles/parametres.json`;
  if (SECTIONS_EXCLUES.includes(chemin.split('.')[0])) return `« ${chemin} » est un réglage technique (serveur, sécurité, temps...) : il ne se teste pas au banc`;
  if (typeof actuelle === 'boolean') return typeof valeur === 'boolean' ? null : `« ${chemin} » attend vrai ou faux`;
  if (typeof actuelle !== 'number') return `« ${chemin} » n'est pas une valeur simple (nombre ou vrai/faux)`;
  if (typeof valeur !== 'number' || !Number.isFinite(valeur)) return `« ${chemin} » attend un nombre`;
  const g = admin[chemin];
  // Bornes de l'écran d'administration quand elles existent (min et max sont exprimés dans l'unité affichée).
  if (g) {
    const e = g.echelle || 1;
    if (valeur * e < g.min - EPS || valeur * e > g.max + EPS) return `« ${chemin} » doit rester entre ${g.min / e} et ${g.max / e} (bornes de regles/reglages.json)`;
    return null;
  }
  if (actuelle >= 0 && valeur < 0) return `« ${chemin} » ne peut pas être négatif (valeur actuelle ${actuelle})`;
  if (actuelle !== 0 && Math.abs(valeur) > Math.abs(actuelle) * 100) return `« ${chemin} » : ${valeur} est plus de 100 fois la valeur actuelle (${actuelle}) ; si c'est voulu, changez d'abord le fichier`;
  return null;
}

function dateValide(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [a, m, j] = s.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j && a >= 2000 && a <= 2100;
}

const entier = (x) => Number.isInteger(x);

/*
 * Complète et valide une configuration.
 * Retourne { ok, erreurs, avertissements, config, scenarios, simulations, estimation }.
 */
/*
 * Configurations d'avant le patch « immersion et négoce » (passages enregistrés, blocs collés) :
 * le mécanisme « négociants de secours » n'existe plus ; il est lu comme « nouvelles entreprises de négoce ».
 */
function ancienFormat(brute, avert) {
  const c = copie(brute);
  if (c.monde && 'secours' in c.monde) {
    if (!('negoce' in c.monde)) c.monde.negoce = c.monde.secours;
    delete c.monde.secours;
    avert.push('Ancienne configuration : « négociants de secours » est lu comme « nouvelles entreprises de négoce » (les négociants de secours n\'existent plus).');
  }
  if (c.scenarios && 'sansSecours' in c.scenarios) {
    if (!('sansNegoce' in c.scenarios)) c.scenarios.sansNegoce = c.scenarios.sansSecours;
    delete c.scenarios.sansSecours;
  }
  return c;
}

function valider(brute, contexte = {}) {
  const dossierRegles = contexte.dossierRegles || DOSSIER_REGLES;
  const { chargerRegles } = require('../regles');
  const regles = contexte.regles || chargerRegles({ dossier: dossierRegles });
  const P = lireJson(path.join(dossierRegles, 'parametres.json'));
  const admin = {};
  for (const g of regles.reglages) admin[g.chemin] = g;
  const erreurs = [];
  const avert = [];
  const c = fusionner(DEFAUT, ancienFormat(brute || {}, avert));

  if (typeof c.nom !== 'string' || !c.nom.trim()) c.nom = 'passage';
  c.nom = c.nom.trim().slice(0, 60);
  if (!/^[\p{L}\p{N} _.-]+$/u.test(c.nom)) erreurs.push('Nom du passage : lettres, chiffres, espaces, tirets et points seulement.');
  c.note = String(c.note || '').slice(0, 2000);
  if (!entier(c.jours) || c.jours < 1 || c.jours > JOURS_MAX) erreurs.push(`Durée : un nombre entier de jours entre 1 et ${JOURS_MAX}.`);
  if (!dateValide(c.dateDepart)) erreurs.push('Date de départ : au format AAAA-MM-JJ (ex. 2026-02-02).');
  if (c.jours < 30) avert.push('Moins de 30 jours : la masse monétaire, les rendements annuels et la vie des PNJ ne seront pas évalués (trop court pour être significatif).');
  else if (c.jours < 90) avert.push('Moins de 90 jours : les rendements annualisés des robots sont fragiles (frais de démarrage) et les saisons ne sont pas toutes couvertes.');

  // Graines.
  let graines;
  if (Array.isArray(c.grainesListe) && c.grainesListe.length) {
    graines = c.grainesListe;
    if (!graines.every((g) => entier(g) && g >= 0 && g <= 1e6)) erreurs.push('Liste des graines : des nombres entiers entre 0 et 1 000 000.');
    if (new Set(graines).size !== graines.length) erreurs.push('Liste des graines : une graine apparaît deux fois.');
  } else {
    c.grainesListe = null;
    if (!entier(c.grainesNombre) || c.grainesNombre < 1 || c.grainesNombre > 64) erreurs.push('Nombre de graines : entre 1 et 64.');
    graines = Array.from({ length: Math.max(1, Math.min(64, c.grainesNombre || 1)) }, (_, i) => i + 1);
  }

  // Événements.
  const ev = c.evenements;
  const typesConnus = new Set(regles.evenements.map((e) => e.id));
  if (!MODES_EVENEMENTS.includes(ev.mode)) erreurs.push(`Événements : mode inconnu « ${ev.mode} » (aucun, hasard ou coches).`);
  ev.types = Array.isArray(ev.types) ? ev.types : [];
  for (const t of ev.types) if (!typesConnus.has(t)) erreurs.push(`Événements : type inconnu « ${t} ».`);
  if (typeof ev.frequence !== 'number' || !(ev.frequence >= 0) || ev.frequence > 10) erreurs.push('Événements : multiplicateur de fréquence entre 0 et 10.');
  if (ev.mode === 'coches' && !ev.types.length) erreurs.push('Événements « seulement ceux cochés » : cochez au moins un type.');
  if (ev.mode === 'aucun' && ev.isoles) avert.push('Événements isolés demandés avec le mode « aucun » : seuls les scénarios isolés auront un événement (c\'est le principe).');
  if (ev.isoles && !ev.types.length) erreurs.push('Événements isolés : cochez les types à injecter un par un.');
  if (ev.isoles) {
    if (!entier(ev.isolesJour) || ev.isolesJour < 1 || ev.isolesJour >= c.jours) erreurs.push('Événements isolés : jour d\'injection entre 1 et la durée − 1.');
    else if (c.jours - ev.isolesJour < 15) avert.push('Événements isolés : moins de 15 jours entre l\'injection et la fin : la récupération risque de ne pas être observée.');
    if (ev.isolesVille && !regles.villeParId[ev.isolesVille]) erreurs.push(`Événements isolés : ville inconnue « ${ev.isolesVille} ».`);
  }
  if (ev.mode !== 'aucun' && ev.frequence === 0) avert.push('Événements : fréquence 0 = aucun événement tiré au sort (équivaut au mode « aucun »).');
  if (ev.mode !== 'aucun' && c.jours <= P.evenements.joursCalmeDebut) avert.push(`Les ${P.evenements.joursCalmeDebut} premiers jours d'un monde neuf sont calmes (regles/parametres.json, evenements.joursCalmeDebut) : sur ${c.jours} jours, aucun événement ne sera tiré au sort.`);

  // Robots.
  const rb = c.robots;
  if (!MODES_ROBOTS.includes(rb.mode)) erreurs.push(`Robots : mode inconnu « ${rb.mode} » (aucun, standard ou grille).`);
  if (rb.mode === 'grille') {
    rb.metiers = (rb.metiers || []).filter(Boolean);
    rb.villes = (rb.villes || []).filter(Boolean);
    if (!rb.metiers.length) erreurs.push('Grille de robots : choisissez au moins un métier.');
    if (!rb.villes.length) erreurs.push('Grille de robots : choisissez au moins une ville.');
    for (const m of rb.metiers) if (!METIERS_GRILLE.includes(m)) erreurs.push(`Grille de robots : métier inconnu « ${m} ».`);
    for (const v of rb.villes) if (!regles.villeParId[v]) erreurs.push(`Grille de robots : ville inconnue « ${v} ».`);
    for (const f of rb.filieres || []) if (!regles.filieres.some((x) => x.id === f)) erreurs.push(`Grille de robots : filière inconnue « ${f} ».`);
    for (const v of rb.vehicules || []) if (!regles.vehiculeParId[v]) erreurs.push(`Grille de robots : véhicule inconnu « ${v} ».`);
    if (!entier(rb.parCase) || rb.parCase < 1 || rb.parCase > 5) erreurs.push('Grille de robots : entre 1 et 5 robots par case (métier × ville).');
    const nbFil = (rb.filieres && rb.filieres.length) || regles.filieres.length;
    const n = rb.metiers.reduce((s, m) => s + (m === 'producteur' ? nbFil : 1), 0) * rb.villes.length * (rb.parCase || 1);
    c.robots.nombreEstime = n;
    if (n > 150) erreurs.push(`Grille de robots : ${n} robots, c'est trop (150 au plus) : ils transformeraient le monde qu'ils mesurent.`);
    else if (n > 60) avert.push(`Grille de robots : ${n} robots. Ce sont de vrais acteurs : nombreux, ils changent le monde qu'ils mesurent (et ralentissent le calcul).`);
  }

  // Réglages d'essai.
  if (!c.reglagesEssai || typeof c.reglagesEssai !== 'object' || Array.isArray(c.reglagesEssai)) c.reglagesEssai = {};
  for (const [chemin, v] of Object.entries(c.reglagesEssai)) {
    const e = verifierValeur(P, chemin, v, admin);
    if (e) erreurs.push(`Réglage d'essai : ${e}.`);
  }
  if (c.reglagesEssai['monde.graine'] !== undefined) erreurs.push('Réglage d\'essai : la graine du monde se règle avec les graines du passage, pas en réglage d\'essai.');

  // Balayage.
  if (c.balayage) {
    const b = c.balayage;
    if (!b.chemin) c.balayage = null;
    else {
      if (!Array.isArray(b.valeurs) || b.valeurs.length < 2 || b.valeurs.length > 10) erreurs.push('Balayage : entre 2 et 10 valeurs.');
      for (const v of b.valeurs || []) { const e = verifierValeur(P, b.chemin, v, admin); if (e) { erreurs.push(`Balayage : ${e}.`); break; } }
      if (c.reglagesEssai[b.chemin] !== undefined) avert.push(`Balayage : « ${b.chemin} » est aussi un réglage d'essai ; dans chaque variante, c'est la valeur du balayage qui compte.`);
    }
  }

  // Cœurs.
  const dispo = nombreCoeurs();
  if (!entier(c.coeurs) || c.coeurs < 0) erreurs.push('Nombre de cœurs : un entier (0 = automatique).');
  c.coeursEffectifs = c.coeurs > 0 ? Math.min(c.coeurs, dispo) : Math.max(1, dispo - 1);
  if (c.coeurs > dispo) avert.push(`Ce PC a ${dispo} cœurs : le banc en utilisera ${dispo}.`);
  if (c.coeursEffectifs === dispo && dispo > 1) avert.push('Tous les cœurs sont utilisés : le PC sera lent pendant le passage (et le serveur du jeu aussi, s\'il tourne).');

  // Combinaisons de scénarios inutiles.
  const sc = c.scenarios;
  if (sc.sansEvenement && ev.mode === 'aucun') avert.push('Scénario « sans événement » : le monde principal n\'a déjà aucun événement (scénario ignoré).');
  if (sc.sansConcurrents && !c.monde.concurrents) avert.push('Scénario « sans concurrents » : déjà désactivés dans le monde principal (ignoré).');
  if (sc.sansNegoce && !c.monde.negoce) avert.push('Scénario « sans nouvelles entreprises de négoce » : déjà désactivées (ignoré).');
  if (sc.sansCongestion && !c.monde.congestion) avert.push('Scénario « sans congestion » : déjà désactivée (ignoré).');

  const scenarios = erreurs.length ? [] : construireScenarios(c, regles);
  const simulations = [];
  for (const s of scenarios) for (const g of graines) simulations.push({ id: `${s.id}~g${g}`, scenario: s.id, graine: g });
  if (simulations.length > SIMULATIONS_MAX) erreurs.push(`${simulations.length} simulations : c'est trop (au plus ${SIMULATIONS_MAX}). Réduisez les graines, les scénarios ou le balayage.`);
  c.graines = graines;
  const estimation = estimer(c, scenarios, graines);
  return { ok: erreurs.length === 0, erreurs, avertissements: avert, config: c, scenarios, simulations, estimation };
}

/*
 * Les scénarios d'un passage. Chaque scénario décrit complètement le monde simulé :
 * événements, saisons, robots, mécanismes actifs, réglages d'essai.
 */
function construireScenarios(c, regles) {
  const base = {
    evenements: { mode: c.evenements.mode, types: c.evenements.types, frequence: c.evenements.frequence, injection: null },
    saisons: c.saisons,
    robots: c.robots.mode === 'grille' ? c.robots : { mode: c.robots.mode },
    monde: { ...c.monde },
    reglagesEssai: { ...c.reglagesEssai },
    options: { ...c.options },
  };
  const res = [];
  const ajouter = (id, nom, description, modif = {}) => {
    const s = fusionner(base, modif);
    s.id = id; s.nom = nom; s.description = description;
    s.mecanismes = {
      // un événement injecté (scénario isolé) compte, même dans un monde sans tirage au sort
      evenements: Boolean(s.evenements.injection) || (s.evenements.mode !== 'aucun' && s.evenements.frequence > 0),
      robots: s.robots.mode !== 'aucun', saisons: s.saisons, ...s.monde,
    };
    res.push(s);
  };
  if (c.balayage) {
    const valeurs = c.balayage.valeurs;
    for (const v of valeurs) ajouter(`balayage-${String(v).replace(/[^0-9a-z.-]/gi, '_')}`, `${c.balayage.chemin} = ${v}`, `Variante du balayage : ${c.balayage.chemin} vaut ${v} (le reste comme le monde principal).`, { reglagesEssai: { ...c.reglagesEssai, [c.balayage.chemin]: v }, balayage: { chemin: c.balayage.chemin, valeur: v } });
  } else {
    ajouter('principal', 'Monde principal', 'Le monde tel que configuré.');
  }
  const sc = c.scenarios;
  if (sc.sansEvenement && c.evenements.mode !== 'aucun') ajouter('sans-evenement', 'Référence sans événement', 'Même monde, aucun événement : ce qui y échoue est structurel.', { evenements: { mode: 'aucun' } });
  if (sc.sansConcurrents && c.monde.concurrents) ajouter('sans-concurrents', 'Sans concurrents PNJ', 'Même monde sans création d\'entreprises PNJ concurrentes.', { monde: { concurrents: false } });
  if (sc.sansNegoce && c.monde.negoce) ajouter('sans-negoce', 'Sans nouvelles entreprises de négoce', 'Même monde où aucun comptoir de négoce ne s\'ouvre ni n\'est repris en cours de partie (negoce.ouverturesMaxParJour = 0) : les comptoirs du départ vivent et ferment normalement.', { monde: { negoce: false } });
  if (sc.sansCongestion && c.monde.congestion) ajouter('sans-congestion', 'Sans congestion électrique', 'Même monde avec des lignes à haute tension de capacité illimitée.', { monde: { congestion: false } });
  if (c.evenements.isoles) {
    for (const type of c.evenements.types) {
      const def = regles.evenementParId[type];
      ajouter(`isole-${type}`, `Isolé : ${def.nom}`, `Monde calme (aucun événement tiré au sort) ; « ${def.nom} » est déclenché seul au jour ${c.evenements.isolesJour}${c.evenements.isolesVille ? ` (ville : ${regles.villeParId[c.evenements.isolesVille].nom})` : ''}, pour mesurer son amplitude, sa propagation et la récupération.`,
        { evenements: { mode: 'aucun', injection: { type, jour: c.evenements.isolesJour, ville: c.evenements.isolesVille || null } } });
    }
  }
  return res;
}

/** Estimation de la durée du passage (secondes), d'après la dernière vitesse mesurée sur ce PC. */
function estimer(c, scenarios, graines) {
  const v = vitesseMesuree();
  // Les robots ralentissent un peu le calcul (ils décident chaque heure) : un facteur grossier.
  const facteurRobots = (s) => (s.robots.mode === 'aucun' ? 0.8 : s.robots.mode === 'grille' ? 1 + (c.robots.nombreEstime || 20) / 100 : 1);
  let joursCoeur = 0;
  for (const s of scenarios) joursCoeur += c.jours * graines.length * facteurRobots(s);
  const n = scenarios.length * graines.length;
  const coeurs = Math.max(1, Math.min(c.coeursEffectifs || 1, n));
  // Plusieurs calculs en même temps se partagent la mémoire : on compte ~15 % de perte par cœur ajouté (plafonné).
  const efficacite = coeurs > 1 ? Math.max(0.6, 1 - 0.03 * (coeurs - 1)) : 1;
  // Une simulation ne se partage pas entre cœurs : le passage dure au moins autant que la plus longue.
  const plusLongue = Math.max(0, ...scenarios.map((s) => c.jours * facteurRobots(s)));
  const secondes = Math.max(joursCoeur / (v.joursParSecondeParCoeur * coeurs * efficacite), plusLongue / (v.joursParSecondeParCoeur * efficacite));
  return { simulations: n, joursSimules: c.jours * n, coeurs, secondes: Math.round(secondes), vitesse: v };
}

/** Durée lisible (« 12 min », « 1 h 05 »). */
function dureeLisible(s) {
  if (!Number.isFinite(s)) return '—';
  if (s < 90) return `${Math.max(1, Math.round(s))} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

module.exports = { RACINE, DOSSIER_RAPPORTS, DOSSIER_CONFIGS, FICHIER_VITESSE, DEFAUT, METIERS_GRILLE, valider, prereglages, configsEnregistrees, listeReglages, lireObjectifs, nombreCoeurs, vitesseMesuree, estimer, dureeLisible, fusionner, ancienFormat };
