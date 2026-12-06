'use strict';
/*
 * Banc d'équilibrage — le BLOC DE CONFIGURATION à copier-coller.
 *
 * Un bloc est un JSON lisible, marqué { "mdeb-banc": 1, ... }, qui décrit tout ce que règle l'écran
 * CONFIGURER. On le copie depuis le banc (bouton « Copier la configuration »), on le colle dans une
 * discussion, et l'on colle en retour celui du prochain passage (bouton « Coller une configuration »,
 * ou en ligne de commande : node scripts/banc.js --config bloc.json). Coller REMPLIT le formulaire ;
 * cela ne lance jamais rien.
 *
 * Format (version 1) — toutes les clés sont facultatives sauf le marqueur ; une clé absente prend la
 * valeur du préréglage de base (« prereglage »), sinon la valeur par défaut du banc :
 *   {
 *     "mdeb-banc": 1,
 *     "nom": "tour 1 - demarrage reseau pnj", "note": "hypothèse testée",
 *     "prereglage": "complet",                  préréglage de base (ou null)
 *     "jours": 365, "dateDepart": "2026-01-01",
 *     "graines": [1, 2, 3, 4, 5],               liste exacte, ou un nombre (1, 2, ... n)
 *     "evenements": { "mode": "hasard", "types": [], "frequence": 1, "isoles": false, "isolesJour": 21, "isolesVille": null },
 *     "saisons": true,
 *     "robots": { "mode": "grille", "metiers": [...], "villes": [...], "parCase": 1, "filieres": [], "vehicules": [...] },
 *     "mecanismes": { "concurrents": true, "negoce": true, "congestion": true },
 *     "scenarios": { "sansEvenement": true, "sansConcurrents": false, "sansNegoce": false, "sansCongestion": false },
 *     "reglagesEssai": { "chemin.du.parametre": valeur },
 *     "balayage": null | { "chemin": "...", "valeurs": [...] },
 *     "options": { "mesurerBase": false },
 *     "coeurs": 6,                              facultatif : absent = le réglage de ce PC est gardé
 *     "comparerAvec": "complet test 1"          NOM d'un passage, "precedent", ou null (aucune comparaison)
 *   }
 * Une clé inconnue est refusée (une faute de frappe ne doit pas passer inaperçue). Les anciennes clés
 * « mecanismes.secours » et « scenarios.sansSecours » (d'avant les entreprises de négoce) sont encore lues,
 * comme « negoce » et « sansNegoce ».
 */
const cfg = require('./config');

const MARQUEUR = 'mdeb-banc';
const VERSION = 1;

// Clés permises, par niveau (les valeurs sont vérifiées ensuite par config.valider, comme le formulaire).
const CLES = {
  '': [MARQUEUR, 'nom', 'note', 'prereglage', 'jours', 'dateDepart', 'graines', 'evenements', 'saisons', 'robots', 'mecanismes', 'scenarios', 'reglagesEssai', 'balayage', 'options', 'coeurs', 'comparerAvec'],
  evenements: ['mode', 'types', 'frequence', 'isoles', 'isolesJour', 'isolesVille'],
  robots: ['mode', 'metiers', 'villes', 'parCase', 'filieres', 'vehicules'],
  mecanismes: ['concurrents', 'negoce', 'congestion', 'secours'],
  scenarios: ['sansEvenement', 'sansConcurrents', 'sansNegoce', 'sansCongestion', 'sansSecours'],
  balayage: ['chemin', 'valeurs'],
  options: ['mesurerBase'],
};
// Type attendu de chaque valeur simple (les objets sont décrits par CLES).
const TYPES = {
  nom: 'texte', note: 'texte', prereglage: 'texte?', jours: 'nombre', dateDepart: 'texte', saisons: 'booleen', coeurs: 'nombre', comparerAvec: 'texte?',
  'evenements.mode': 'texte', 'evenements.types': 'liste', 'evenements.frequence': 'nombre', 'evenements.isoles': 'booleen', 'evenements.isolesJour': 'nombre', 'evenements.isolesVille': 'texte?',
  'robots.mode': 'texte', 'robots.metiers': 'liste', 'robots.villes': 'liste', 'robots.parCase': 'nombre', 'robots.filieres': 'liste', 'robots.vehicules': 'liste',
  'mecanismes.concurrents': 'booleen', 'mecanismes.negoce': 'booleen', 'mecanismes.secours': 'booleen', 'mecanismes.congestion': 'booleen',
  'scenarios.sansEvenement': 'booleen', 'scenarios.sansConcurrents': 'booleen', 'scenarios.sansNegoce': 'booleen', 'scenarios.sansSecours': 'booleen', 'scenarios.sansCongestion': 'booleen',
  'balayage.chemin': 'texte', 'balayage.valeurs': 'liste', 'options.mesurerBase': 'booleen',
};
const NOMS_TYPES = { texte: 'un texte entre guillemets', 'texte?': 'un texte entre guillemets ou null', nombre: 'un nombre', booleen: 'true ou false', liste: 'une liste entre crochets [ ]' };

const estObjet = (x) => x && typeof x === 'object' && !Array.isArray(x);
const copie = (x) => JSON.parse(JSON.stringify(x));

function typeOk(type, v) {
  if (type === 'texte') return typeof v === 'string';
  if (type === 'texte?') return v === null || typeof v === 'string';
  if (type === 'nombre') return typeof v === 'number' && Number.isFinite(v);
  if (type === 'booleen') return typeof v === 'boolean';
  if (type === 'liste') return Array.isArray(v);
  return true;
}

/** Le texte collé → l'objet du bloc (on tolère du texte autour, par exemple les ``` d'une discussion). */
function lireTexte(texte) {
  if (estObjet(texte)) return { bloc: texte };
  const s = String(texte || '');
  const a = s.indexOf('{'); const b = s.lastIndexOf('}');
  if (a < 0 || b < a) return { erreur: 'Aucun bloc de configuration trouvé : le texte collé doit contenir un objet JSON entre accolades { … }.' };
  try {
    return { bloc: JSON.parse(s.slice(a, b + 1)) };
  } catch (e) {
    return { erreur: `Le bloc collé n'est pas un JSON valide (${e.message}). Vérifiez les guillemets droits "…", les virgules et les accolades.` };
  }
}

/** Vérifie la forme du bloc : marqueur, version, clés connues, types simples. Retourne la liste des erreurs. */
function verifierForme(bloc) {
  const erreurs = [];
  if (!estObjet(bloc)) return ['Le bloc doit être un objet JSON { … }.'];
  if (!(MARQUEUR in bloc)) return [`Ce n'est pas un bloc de configuration du banc : le marqueur « "${MARQUEUR}": ${VERSION} » est absent.`];
  if (bloc[MARQUEUR] !== VERSION) erreurs.push(`Version de bloc « ${bloc[MARQUEUR]} » inconnue : ce banc lit la version ${VERSION}.`);
  const parcourir = (o, niveau) => {
    for (const [k, v] of Object.entries(o)) {
      const chemin = niveau ? `${niveau}.${k}` : k;
      if (!CLES[niveau].includes(k)) {
        erreurs.push(`Clé inconnue « ${chemin} »${niveau ? ` dans « ${niveau} »` : ''} : clés possibles ${CLES[niveau].filter((x) => x !== MARQUEUR).join(', ')}.`);
        continue;
      }
      if (k === MARQUEUR) continue;
      if (CLES[k] && !niveau) {
        if (k === 'balayage' && v === null) continue;
        if (!estObjet(v)) { erreurs.push(`« ${chemin} » doit être un objet { … }${k === 'balayage' ? ' ou null' : ''}.`); continue; }
        parcourir(v, k);
      } else if (k === 'graines') {
        if (!(Array.isArray(v) || (typeof v === 'number' && Number.isFinite(v)))) erreurs.push('« graines » doit être une liste de graines [1, 2, 3] ou un nombre de graines.');
      } else if (k === 'reglagesEssai') {
        if (!estObjet(v)) erreurs.push('« reglagesEssai » doit être un objet { "chemin.du.parametre": valeur }.');
      } else if (TYPES[chemin] && !typeOk(TYPES[chemin], v)) {
        erreurs.push(`« ${chemin} » doit être ${NOMS_TYPES[TYPES[chemin]]} (reçu : ${JSON.stringify(v)}).`);
      }
    }
  };
  parcourir(bloc, '');
  return erreurs;
}

/*
 * Le passage à comparer, donné par son nom : le plus récent passage terminé qui porte ce nom.
 * Retourne { comparerAvec: 'precedent' | id | null (aucun) | '' (introuvable : choix laissé vide), message }.
 */
function resoudreComparaison(valeur, passages) {
  if (valeur === undefined) return { comparerAvec: 'precedent', message: null };
  if (valeur === null || valeur === 'aucun') return { comparerAvec: null, message: null };
  if (valeur === 'precedent') return { comparerAvec: 'precedent', message: null };
  const trouves = (passages || []).filter((p) => p.nom === valeur && p.statut === 'termine').sort((a, b) => (b.debut || 0) - (a.debut || 0));
  if (!trouves.length) return { comparerAvec: '', message: `Le passage à comparer « ${valeur} » n'existe pas sur ce PC (aucun passage terminé de ce nom) : le choix de comparaison est laissé vide.` };
  return { comparerAvec: trouves[0].id, message: trouves.length > 1 ? `Plusieurs passages s'appellent « ${valeur} » : le plus récent (${trouves[0].id}) est choisi pour la comparaison.` : null };
}

/*
 * Bloc → configuration du banc (le format du formulaire, des fichiers equilibrage/configs/ et de
 * config.valider). `contexte` : { passages (liste de orchestrateur.listerPassages), coeurs (réglage
 * actuel, gardé si le bloc n'en donne pas), dossierRegles }.
 * Retourne { ok, erreurs, avertissements, config, comparerAvec, messages }.
 */
function depuisBloc(texte, contexte = {}) {
  const lu = lireTexte(texte);
  if (lu.erreur) return { ok: false, erreurs: [lu.erreur], avertissements: [], messages: [] };
  const bloc = lu.bloc;
  const erreurs = verifierForme(bloc);
  if (erreurs.length) return { ok: false, erreurs, avertissements: [], messages: [] };
  // Base : le préréglage nommé, sinon les valeurs par défaut du banc.
  let base = {};
  if (bloc.prereglage) {
    const pre = cfg.prereglages().find((p) => p.config.prereglage === bloc.prereglage);
    if (!pre) return { ok: false, erreurs: [`Préréglage inconnu « ${bloc.prereglage} » (connus : ${cfg.prereglages().map((p) => p.config.prereglage).join(', ')}).`], avertissements: [], messages: [] };
    base = copie(pre.config);
  }
  const c = cfg.fusionner(cfg.DEFAUT, base);
  const ajout = {};
  for (const k of ['nom', 'note', 'prereglage', 'jours', 'dateDepart', 'evenements', 'saisons', 'robots', 'scenarios', 'balayage', 'options']) if (k in bloc) ajout[k] = bloc[k];
  if ('mecanismes' in bloc) ajout.monde = bloc.mecanismes;
  // Anciennes clés (négociants de secours) → nouvelles (entreprises de négoce) : config.ancienFormat.
  const messagesAnciens = [];
  Object.assign(ajout, cfg.ancienFormat({ monde: ajout.monde, scenarios: ajout.scenarios }, messagesAnciens));
  if (!ajout.monde) delete ajout.monde;
  if (!ajout.scenarios) delete ajout.scenarios;
  let config = cfg.fusionner(c, ajout);
  if ('reglagesEssai' in bloc) config.reglagesEssai = copie(bloc.reglagesEssai);
  if ('balayage' in bloc) config.balayage = bloc.balayage === null ? null : copie(bloc.balayage);
  if ('graines' in bloc) {
    if (Array.isArray(bloc.graines)) { config.grainesListe = copie(bloc.graines); config.grainesNombre = bloc.graines.length; } else { config.grainesListe = null; config.grainesNombre = bloc.graines; }
  }
  config.coeurs = 'coeurs' in bloc ? bloc.coeurs : (contexte.coeurs ?? config.coeurs);
  if (!('prereglage' in bloc)) config.prereglage = null;
  // Mêmes contrôles que le formulaire.
  const v = cfg.valider(config, { dossierRegles: contexte.dossierRegles });
  if (!v.ok) return { ok: false, erreurs: v.erreurs, avertissements: v.avertissements, messages: [] };
  delete config.graines; delete config.coeursEffectifs;
  if (config.robots) delete config.robots.nombreEstime;
  const comp = resoudreComparaison(bloc.comparerAvec, contexte.passages);
  return { ok: true, erreurs: [], avertissements: [...messagesAnciens, ...v.avertissements], config, comparerAvec: comp.comparerAvec, messages: comp.message ? [comp.message] : [] };
}

/*
 * Configuration → bloc (complet, toutes les clés explicites ; les cœurs ne sont mis que si
 * `inclureCoeurs`). `comparerAvec` : le choix de comparaison ('precedent', null, ou l'id d'un passage,
 * traduit en son NOM grâce à `passages`).
 */
function versBloc(config, { comparerAvec = 'precedent', passages = [], inclureCoeurs = false } = {}) {
  const c = cfg.fusionner(cfg.DEFAUT, config || {});
  const bloc = {
    [MARQUEUR]: VERSION,
    nom: c.nom,
    note: c.note || '',
    prereglage: c.prereglage || null,
    jours: c.jours,
    dateDepart: c.dateDepart,
    graines: Array.isArray(c.grainesListe) && c.grainesListe.length ? [...c.grainesListe] : c.grainesNombre,
    evenements: { mode: c.evenements.mode, types: [...(c.evenements.types || [])], frequence: c.evenements.frequence, isoles: Boolean(c.evenements.isoles), isolesJour: c.evenements.isolesJour, isolesVille: c.evenements.isolesVille || null },
    saisons: c.saisons,
    robots: { mode: c.robots.mode, metiers: [...(c.robots.metiers || [])], villes: [...(c.robots.villes || [])], parCase: c.robots.parCase, filieres: [...(c.robots.filieres || [])], vehicules: [...(c.robots.vehicules || [])] },
    mecanismes: { concurrents: c.monde.concurrents, negoce: c.monde.negoce, congestion: c.monde.congestion },
    scenarios: { sansEvenement: c.scenarios.sansEvenement, sansConcurrents: c.scenarios.sansConcurrents, sansNegoce: c.scenarios.sansNegoce, sansCongestion: c.scenarios.sansCongestion },
    reglagesEssai: copie(c.reglagesEssai || {}),
    balayage: c.balayage && c.balayage.chemin ? { chemin: c.balayage.chemin, valeurs: [...c.balayage.valeurs] } : null,
    options: { mesurerBase: Boolean(c.options && c.options.mesurerBase) },
  };
  if (inclureCoeurs) bloc.coeurs = c.coeurs;
  if (comparerAvec === null || comparerAvec === 'aucun') bloc.comparerAvec = null;
  else if (!comparerAvec || comparerAvec === 'precedent') bloc.comparerAvec = 'precedent';
  else { const p = passages.find((x) => x.id === comparerAvec); bloc.comparerAvec = p ? p.nom : comparerAvec; }
  return bloc;
}

/** Le bloc en texte lisible (une clé de premier niveau par ligne, objets courts sur une ligne). */
function texteBloc(bloc) {
  const lignes = Object.entries(bloc).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  return `{\n${lignes.join(',\n')}\n}`;
}

// Bloc « à plat » pour lister les différences (graines, robots.villes...).
function aplatir(o, prefixe = '', res = {}) {
  for (const [k, v] of Object.entries(o || {})) {
    const c = prefixe ? `${prefixe}.${k}` : k;
    if (estObjet(v) && k !== 'reglagesEssai') aplatir(v, c, res);
    else res[c] = JSON.stringify(v);
  }
  return res;
}

/** Ce que le collage change par rapport à la configuration en cours : [« jours : 90 → 365 », ...]. */
function changements(avant, apres, { comparerAvant, comparerApres, passages } = {}) {
  const a = aplatir(versBloc(avant, { comparerAvec: comparerAvant, passages }));
  const b = aplatir(versBloc(apres, { comparerAvec: comparerApres, passages }));
  const res = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === MARQUEUR || a[k] === b[k]) continue;
    if (k === 'comparerAvec' && comparerApres === '') continue; // dit par le message « introuvable »
    res.push(`${k} : ${a[k] ?? '(absent)'} → ${b[k] ?? '(absent)'}`);
  }
  return res;
}

module.exports = { MARQUEUR, VERSION, CLES, depuisBloc, versBloc, texteBloc, changements, resoudreComparaison, lireTexte, verifierForme };
