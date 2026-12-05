'use strict';
/*
 * Banc d'équilibrage — le petit SERVEUR de l'interface (http intégré à Node, rien à installer).
 *
 * Sécurité, volontairement simple et stricte :
 *   - il écoute sur 127.0.0.1 seulement (jamais 0.0.0.0) : seul ce PC y accède, jamais le tunnel
 *     (le tunnel ne connaît que le port du jeu) ;
 *   - il refuse toute requête dont l'en-tête Host n'est pas 127.0.0.1:<port> ou localhost:<port>
 *     (protection contre le « DNS rebinding ») ;
 *   - toute action (POST) exige l'en-tête X-Banc: 1, qu'un autre site ne peut pas envoyer sans
 *     autorisation du navigateur (protection contre les requêtes forgées) ;
 *   - il n'écrit que dans equilibrage/ ; jamais dans data/, backups/ ni regles/.
 *
 * Un seul passage à la fois. Le serveur s'arrête par Ctrl+C dans la fenêtre de banc.bat ou par
 * le bouton « Quitter le banc » ; un passage en cours est alors arrêté proprement.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const cfg = require('./config');
const orch = require('./orchestrateur');
const { comparer, comparaisonMarkdown } = require('./comparaison');
const bloc = require('./bloc');
const { chargerRegles } = require('../regles');

const PORT_DEFAUT = 3210;
const DOSSIER_INTERFACE = path.join(__dirname, 'interface');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const ID_VALIDE = /^[A-Za-z0-9_.-]+$/;

/** Ouvre un dossier ou une adresse avec le programme du système (Explorateur Windows, navigateur...). */
function ouvrirAvecSysteme(cible) {
  const cmd = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  try {
    const p = spawn(cmd, [cible], { detached: true, stdio: 'ignore', windowsHide: false });
    p.on('error', () => { /* pas de programme pour ouvrir : l'adresse est affichée dans la console */ });
    p.unref();
    return true;
  } catch { return false; }
}

/** Le serveur du jeu tourne-t-il sur ce PC ? (une réponse quelconque sur son port suffit) */
function jeuEnMarche(port) {
  return new Promise((resoudre) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/', timeout: 700 }, (res) => { res.resume(); resoudre(true); });
    req.on('timeout', () => { req.destroy(); resoudre(false); });
    req.on('error', () => resoudre(false));
  });
}

function slug(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'config';
}

/** Ce que l'écran CONFIGURER doit connaître : listes de choix, préréglages, réglages, objectifs. */
function donneesInitiales() {
  const R = chargerRegles();
  const debutants = new Set();
  for (const f of R.filieres) if (f.debutant) debutants.add(f.id);
  return {
    defaut: cfg.DEFAUT,
    prereglages: cfg.prereglages(),
    configs: cfg.configsEnregistrees(),
    reglages: cfg.listeReglages(),
    objectifs: cfg.lireObjectifs(),
    coeurs: cfg.nombreCoeurs(),
    vitesse: cfg.vitesseMesuree(),
    metiers: cfg.METIERS_GRILLE,
    villes: R.villes.map((v) => ({ id: v.id, nom: v.nom })),
    filieres: R.filieres.map((f) => ({ id: f.id, nom: f.nom })),
    vehicules: R.vehicules.map((v) => ({ id: v.id, nom: v.nom })),
    evenements: R.evenements.map((e) => ({ id: e.id, nom: e.nom, portee: e.portee, probaJour: e.probaJour })),
  };
}

/** Résumé d'une validation, pour l'écran (sans les gros objets). */
function resumeValidation(v) {
  return {
    ok: v.ok, erreurs: v.erreurs, avertissements: v.avertissements, config: v.config,
    scenarios: v.scenarios.map((s) => ({ id: s.id, nom: s.nom, description: s.description })),
    simulations: v.simulations.length,
    estimation: { ...v.estimation, lisible: cfg.dureeLisible(v.estimation.secondes) },
  };
}

function lireCorps(req, max = 1e6) {
  return new Promise((resoudre, rejeter) => {
    let taille = 0; const morceaux = [];
    req.on('data', (c) => { taille += c.length; if (taille > max) { rejeter(new Error('requête trop grosse')); req.destroy(); } else morceaux.push(c); });
    req.on('end', () => { try { resoudre(morceaux.length ? JSON.parse(Buffer.concat(morceaux).toString('utf8')) : {}); } catch { rejeter(new Error('JSON invalide')); } });
    req.on('error', rejeter);
  });
}

function creerServeur({ port, racine = cfg.DOSSIER_RAPPORTS, portJeu, quitter } = {}) {
  let courant = null; // { passage, etatFinal }
  const enCours = () => courant && courant.passage && !courant.fini;

  const envoyer = (res, code, corps, type = 'application/json; charset=utf-8') => {
    res.writeHead(code, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
    });
    res.end(typeof corps === 'string' || Buffer.isBuffer(corps) ? corps : JSON.stringify(corps));
  };
  const json = (res, x, code = 200) => envoyer(res, code, x);
  const erreur = (res, code, message) => envoyer(res, code, { erreur: message });

  const routesGet = {
    '/api/init': async () => ({ ...donneesInitiales(), jeu: await jeuEnMarche(portJeu), portJeu, enCours: Boolean(enCours()) }),
    '/api/suivi': () => (courant ? { ...courant.passage.etat(), fini: Boolean(courant.fini), resultat: courant.resultat || null } : { aucun: true }),
    '/api/passages': () => orch.listerPassages(racine),
    '/api/jeu': async () => ({ jeu: await jeuEnMarche(portJeu) }),
  };

  async function traiter(req, res) {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const chemin = url.pathname;
    // Fichiers de l'interface.
    if (req.method === 'GET' && !chemin.startsWith('/api/')) {
      const nom = chemin === '/' ? 'index.html' : chemin.slice(1);
      if (!/^[a-z0-9-]+\.(html|js|css|svg)$/.test(nom)) return erreur(res, 404, 'introuvable');
      const f = path.join(DOSSIER_INTERFACE, nom);
      if (!fs.existsSync(f)) return erreur(res, 404, 'introuvable');
      return envoyer(res, 200, fs.readFileSync(f), TYPES[path.extname(f)]);
    }
    if (req.method === 'GET') {
      if (routesGet[chemin]) return json(res, await routesGet[chemin]());
      const id = url.searchParams.get('id');
      if (id && !ID_VALIDE.test(id)) return erreur(res, 400, 'identifiant invalide');
      if (chemin === '/api/passage') {
        const dossier = path.join(racine, id || '');
        if (!id || !fs.existsSync(dossier)) return erreur(res, 404, 'passage introuvable');
        const lire = (f) => { try { return fs.readFileSync(path.join(dossier, f), 'utf8'); } catch { return null; } };
        return json(res, { id, resume: JSON.parse(lire('resume.json') || '{}'), config: JSON.parse(lire('config.json') || '{}'), rapport: lire('RAPPORT.md'), diagnostics: lire(path.join('annexes', 'diagnostics.md')) });
      }
      if (chemin === '/api/comparer') {
        const avec = url.searchParams.get('avec');
        if (!id || !avec || !ID_VALIDE.test(avec)) return erreur(res, 400, 'deux passages attendus');
        const a = orch.lireDonnees(id, racine); const b = orch.lireDonnees(avec, racine);
        if (!a || !b) return erreur(res, 404, 'un des deux passages n\'a pas de résultats (arrêté ou en erreur)');
        return json(res, { markdown: comparaisonMarkdown(comparer(a, b)) });
      }
      return erreur(res, 404, 'introuvable');
    }
    if (req.method !== 'POST') return erreur(res, 405, 'méthode non permise');
    if (req.headers['x-banc'] !== '1') return erreur(res, 403, 'en-tête X-Banc manquant');
    const corps = await lireCorps(req);
    if (chemin === '/api/valider') return json(res, resumeValidation(cfg.valider(corps.config || {})));
    // Coller un bloc de configuration : vérifie, convertit et résume les changements ; ne lance JAMAIS rien.
    if (chemin === '/api/importer') {
      const passages = orch.listerPassages(racine);
      const r = bloc.depuisBloc(corps.texte, { passages, coeurs: corps.actuelle ? corps.actuelle.coeurs : undefined });
      if (!r.ok) return json(res, { ok: false, erreurs: r.erreurs, avertissements: r.avertissements || [] });
      const changements = bloc.changements(corps.actuelle || {}, r.config, { comparerAvant: corps.comparerActuel, comparerApres: r.comparerAvec, passages });
      return json(res, { ...r, changements });
    }
    // Copier la configuration en cours : le même format.
    if (chemin === '/api/exporter') {
      const passages = orch.listerPassages(racine);
      return json(res, { texte: bloc.texteBloc(bloc.versBloc(corps.config || {}, { comparerAvec: corps.comparerAvec, passages })) });
    }
    if (chemin === '/api/lancer') {
      if (enCours()) return erreur(res, 409, 'un passage est déjà en cours : arrêtez-le ou attendez sa fin');
      const v = cfg.valider(corps.config || {});
      if (!v.ok) return json(res, { ...resumeValidation(v), lance: false }, 400);
      const comparerAvec = corps.comparerAvec === null ? null : corps.comparerAvec && ID_VALIDE.test(corps.comparerAvec) ? corps.comparerAvec : 'precedent';
      const passage = orch.lancerPassage(corps.config, { racine, comparerAvec });
      courant = { passage, fini: false, resultat: null };
      const c = courant;
      passage.promesse.then((r) => { c.fini = true; c.resultat = { statut: r.statut, id: r.id }; })
        .catch((e) => { c.fini = true; c.resultat = { statut: 'erreur', id: passage.id, message: e.message }; });
      return json(res, { lance: true, id: passage.id });
    }
    if (chemin === '/api/arreter') {
      if (!enCours()) return json(res, { arrete: false });
      courant.passage.arreter();
      return json(res, { arrete: true });
    }
    if (chemin === '/api/ouvrir') {
      const id = corps.id;
      const cible = id ? path.join(racine, String(id)) : racine;
      if (id && !ID_VALIDE.test(String(id))) return erreur(res, 400, 'identifiant invalide');
      fs.mkdirSync(cible, { recursive: true });
      return json(res, { ouvert: ouvrirAvecSysteme(cible), dossier: cible });
    }
    if (chemin === '/api/enregistrer') {
      const v = cfg.valider(corps.config || {});
      if (!v.ok) return json(res, resumeValidation(v), 400);
      const nom = String(corps.titre || v.config.nom).slice(0, 60);
      const f = path.join(cfg.DOSSIER_CONFIGS, `${slug(nom)}.json`);
      if (path.basename(f).startsWith('prereglage-')) return erreur(res, 400, 'ce nom est réservé aux préréglages fournis');
      const config = { ...v.config }; delete config.graines; delete config.coeursEffectifs;
      fs.mkdirSync(cfg.DOSSIER_CONFIGS, { recursive: true });
      fs.writeFileSync(f, `${JSON.stringify({ titre: nom, enregistreLe: new Date().toISOString(), config }, null, 1)}\n`);
      return json(res, { fichier: path.relative(cfg.RACINE, f) });
    }
    if (chemin === '/api/quitter') {
      json(res, { aurevoir: true });
      setTimeout(() => quitter && quitter(), 100);
      return undefined;
    }
    return erreur(res, 404, 'introuvable');
  }

  const serveur = http.createServer((req, res) => {
    // Seules les adresses locales, avec le bon port, sont acceptées.
    const hote = String(req.headers.host || '');
    if (hote !== `127.0.0.1:${port}` && hote !== `localhost:${port}`) return erreur(res, 403, 'hôte refusé');
    traiter(req, res).catch((e) => { if (!res.headersSent) erreur(res, 500, e.message); });
    return undefined;
  });
  serveur.arreterPassage = () => { if (enCours()) courant.passage.arreter(); };
  serveur.passageCourant = () => courant;
  return serveur;
}

/** Démarre l'interface : cherche un port libre à partir de 3210, puis ouvre le navigateur. */
async function demarrerInterface({ ouvrir = true, port, racine } = {}) {
  let portJeu = 3000;
  try { portJeu = chargerRegles().parametres.serveur.port; } catch { /* défaut */ }
  const premier = port || PORT_DEFAUT;
  let serveur = null; let p = premier;
  const quitter = () => {
    if (serveur) { serveur.arreterPassage(); serveur.close(); serveur.closeAllConnections?.(); }
    console.log('Banc d\'équilibrage arrêté.');
    setTimeout(() => process.exit(0), 300).unref();
  };
  for (; p < premier + 10; p++) {
    if (p === portJeu) continue;
    const s = creerServeur({ port: p, racine, portJeu, quitter });
    const ok = await new Promise((resoudre) => {
      s.once('error', () => resoudre(false));
      s.listen(p, '127.0.0.1', () => resoudre(true));
    });
    if (ok) { serveur = s; break; }
  }
  if (!serveur) throw new Error(`aucun port libre entre ${premier} et ${premier + 9}`);
  const adresse = `http://127.0.0.1:${p}/`;
  console.log(`Banc d'équilibrage prêt : ${adresse}`);
  console.log('(accessible depuis ce PC seulement ; Ctrl+C ou le bouton « Quitter le banc » pour arrêter)');
  if (await jeuEnMarche(portJeu)) console.log(`Attention : le serveur du jeu tourne (port ${portJeu}). Le banc peut tourner en même temps, mais laissez-lui des cœurs libres.`);
  process.on('SIGINT', quitter);
  if (ouvrir) ouvrirAvecSysteme(adresse);
  return { serveur, port: p, adresse, quitter };
}

module.exports = { creerServeur, demarrerInterface };
