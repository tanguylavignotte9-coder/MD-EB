'use strict';
/*
 * Serveur HTTP : fichiers de l'application (dossier public/) + API JSON (/api/...).
 *
 * Sécurité (le jeu est accessible depuis Internet via le tunnel) :
 *  - seuls les fichiers du dossier public/ peuvent être lus (aucun autre fichier du PC) ;
 *  - toutes les entrées sont validées ici (types, bornes, listes de valeurs permises) ;
 *  - limitation du nombre de requêtes par IP, des échecs de connexion, des inscriptions,
 *    des ordres ;
 *  - cookies de session HttpOnly + SameSite=Strict, et en-tête « X-MDEB » obligatoire sur
 *    les requêtes POST (protection contre les requêtes forgées depuis un autre site) ;
 *  - en-têtes de sécurité (Content-Security-Policy, etc.) ;
 *  - les erreurs internes ne sont jamais détaillées au client (seulement dans la console).
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./securite');
const { schemas, validerAction } = require('./actions-api');

const DOSSIER_PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};
const TAILLE_MAX_CORPS = 8 * 1024;

const ENTETES_SECURITE = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

class ErreurHttp extends Error {
  constructor(statut, message) {
    super(message);
    this.statut = statut;
  }
}

function lireCookies(req) {
  const res = {};
  for (const morceau of String(req.headers.cookie || '').split(';')) {
    const i = morceau.indexOf('=');
    if (i > 0) res[morceau.slice(0, i).trim()] = morceau.slice(i + 1).trim();
  }
  return res;
}

// Adresse du client. Derrière le tunnel Cloudflare, la vraie adresse est dans CF-Connecting-IP ;
// on ne la croit que si la connexion vient de ce PC (c'est cloudflared qui l'ajoute).
function ipClient(req) {
  const directe = req.socket.remoteAddress || '';
  const locale = directe === '127.0.0.1' || directe === '::1' || directe === '::ffff:127.0.0.1';
  const cf = req.headers['cf-connecting-ip'];
  if (locale && typeof cf === 'string' && cf.length < 64) return cf;
  return directe;
}

const viaHttps = (req) => req.headers['x-forwarded-proto'] === 'https' || /"scheme":"https"/.test(String(req.headers['cf-visitor'] || ''));

// L'origine (site d'où vient la requête) correspond-elle à notre propre adresse ?
function origineAutorisee(req) {
  const origine = req.headers.origin;
  if (!origine) return true; // pas d'Origin : pas un navigateur sur un autre site
  let hote;
  try { hote = new URL(origine).host; } catch { return false; }
  const nous = [req.headers.host, req.headers['x-forwarded-host']].filter(Boolean);
  if (nous.includes(hote)) return true;
  // Via le tunnel Cloudflare (adresse en *.trycloudflare.com qui change à chaque lancement).
  return Boolean(req.headers['cf-connecting-ip']) && /^[a-z0-9-]+\.trycloudflare\.com$/.test(hote);
}

function envoyerJson(res, statut, donnees, entetes = {}) {
  const corps = JSON.stringify(donnees);
  res.writeHead(statut, { ...ENTETES_SECURITE, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...entetes });
  res.end(corps);
}

function lireCorps(req) {
  return new Promise((resoudre, rejeter) => {
    const type = String(req.headers['content-type'] || '');
    if (!type.startsWith('application/json')) return rejeter(new ErreurHttp(415, 'Format attendu : JSON.'));
    let taille = 0;
    const morceaux = [];
    req.on('data', (m) => {
      taille += m.length;
      if (taille > TAILLE_MAX_CORPS) {
        rejeter(new ErreurHttp(413, 'Requête trop volumineuse.'));
        req.destroy();
      } else {
        morceaux.push(m);
      }
    });
    req.on('end', () => {
      try {
        const v = JSON.parse(Buffer.concat(morceaux).toString('utf8') || '{}');
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
        resoudre(v);
      } catch {
        rejeter(new ErreurHttp(400, 'JSON invalide.'));
      }
    });
    req.on('error', rejeter);
  });
}

function servirFichier(req, res, chemin) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErreurHttp(405, 'Méthode non permise.');
  if (chemin === '/') chemin = '/index.html';
  // Liste blanche de caractères, pas de « .. », pas de fichier caché.
  if (!/^\/[A-Za-z0-9_\-/]+\.[a-z]+$/.test(chemin) || chemin.includes('..') || chemin.includes('/.')) throw new ErreurHttp(404, 'Introuvable.');
  const complet = path.resolve(DOSSIER_PUBLIC, `.${chemin}`);
  if (!complet.startsWith(DOSSIER_PUBLIC + path.sep)) throw new ErreurHttp(404, 'Introuvable.');
  const type = TYPES[path.extname(complet)];
  if (!type) throw new ErreurHttp(404, 'Introuvable.');
  let info;
  try { info = fs.statSync(complet); } catch { throw new ErreurHttp(404, 'Introuvable.'); }
  if (!info.isFile()) throw new ErreurHttp(404, 'Introuvable.');
  const etag = `"${info.size}-${Math.floor(info.mtimeMs)}"`;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag });
    return res.end();
  }
  res.writeHead(200, { ...ENTETES_SECURITE, 'Content-Type': type, 'Content-Length': info.size, ETag: etag, 'Cache-Control': 'no-cache' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(complet).pipe(res);
}

/*
 * Crée le serveur HTTP. `app` fournit : regles, simulation, stockage, comptes, indicateurs,
 * wiki, horloge, tempsReel, sauver(), notifierMarche(), sauvegarderMaintenant().
 */
function creerServeurHttp(app) {
  const R = app.regles;
  const SEC = R.parametres.securite;
  const limites = {
    requetes: new S.Limiteur(SEC.requetesParMinuteParIp, 60000),
    echecsIp: new S.Limiteur(SEC.echecsConnexionMaxParIp, SEC.fenetreEchecsMinutes * 60000),
    echecsPseudo: new S.Limiteur(SEC.echecsConnexionMaxParPseudo, SEC.fenetreEchecsMinutes * 60000),
    inscriptions: new S.Limiteur(SEC.inscriptionsMaxParIpParHeure, 3600000),
    ordres: new S.Limiteur(SEC.ordresMaxParMinuteParJoueur, 60000),
  };
  app.limites = limites;
  const nettoyage = setInterval(() => {
    const t = app.horloge.maintenant();
    for (const l of Object.values(limites)) l.nettoyer(t);
    app.stockage.purgerSessions(t);
  }, 10 * 60000);
  nettoyage.unref();

  const villesIds = R.villes.map((v) => v.id);
  const produitsIds = R.ressources.map((p) => p.id);

  const compteDe = (req) => app.comptes.compteDeSession(lireCookies(req).mdeb_session, app.horloge.maintenant());

  const cookieSession = (req, jeton, maxAge) => {
    const secure = viaHttps(req) ? '; Secure' : '';
    return `mdeb_session=${jeton}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
  };

  // Toutes les routes /api/admin/... : le droit est vérifié à chaque requête, en base
  // (un administrateur destitué perd ses droits immédiatement).
  const exigerAdmin = (compte) => {
    if (!compte.admin) throw new ErreurHttp(403, 'Réservé à l\'administrateur.');
  };
  const champ = (corps, nom) => (Object.prototype.hasOwnProperty.call(corps, nom) ? corps[nom] : undefined);

  // Table des routes : [méthode, motif, connexion requise ?, fonction]
  const routes = [
    ['GET', /^\/api\/etat$/, false, ({ compte, t }) => ({
      horloge: app.indicateurs.horloge(t),
      compte: compte ? { pseudo: compte.pseudo, admin: !!compte.admin, id: compte.id } : null,
      villes: R.villes.map((v) => ({ id: v.id, nom: v.nom })),
      villeDepartDefaut: R.parametres.joueurs.villeDepartDefaut,
      premierCompte: app.stockage.nbComptes() === 0,
    })],

    ['POST', /^\/api\/inscription$/, false, async ({ req, corps, ip, t, res }) => {
      const pseudo = S.validerPseudo(corps.pseudo);
      const mdp = S.validerMotDePasse(corps.motDePasse);
      const ville = S.validerChoix(corps.ville ?? R.parametres.joueurs.villeDepartDefaut, villesIds, 'Ville');
      if (!limites.inscriptions.compter(ip, t)) throw new ErreurHttp(429, `Trop d'inscriptions depuis votre connexion. Réessayez dans ${Math.ceil(limites.inscriptions.attente(ip, t) / 60)} min.`);
      const { compte, premier } = await app.comptes.inscrire(pseudo, mdp, t, (c) => {
        app.simulation.creerJoueur(c.id, c.pseudo, ville, t);
        app.stockage._ecrireSimulation(app.simulation);
      });
      const jeton = app.comptes.ouvrirSession(compte.id, t);
      res.setHeader('Set-Cookie', cookieSession(req, jeton, SEC.dureeSessionJours * 86400));
      app.journal(`Nouveau joueur : ${pseudo}${premier ? ' (administrateur)' : ''}`);
      return { ok: true, compte: { pseudo: compte.pseudo, admin: !!compte.admin }, premier };
    }],

    ['POST', /^\/api\/connexion$/, false, async ({ req, corps, ip, t, res }) => {
      if (typeof corps.pseudo !== 'string' || typeof corps.motDePasse !== 'string' || corps.pseudo.length > 40 || corps.motDePasse.length > 200) {
        throw new ErreurHttp(400, 'Pseudo ou mot de passe incorrect.');
      }
      const clePseudo = corps.pseudo.toLowerCase();
      if (!limites.echecsIp.autorise(ip, t) || !limites.echecsPseudo.autorise(clePseudo, t)) {
        const attente = Math.max(limites.echecsIp.attente(ip, t), limites.echecsPseudo.attente(clePseudo, t));
        throw new ErreurHttp(429, `Trop d'essais. Réessayez dans ${Math.ceil(attente / 60)} min.`);
      }
      const compte = await app.comptes.authentifier(corps.pseudo, corps.motDePasse);
      if (!compte) {
        limites.echecsIp.compter(ip, t);
        limites.echecsPseudo.compter(clePseudo, t);
        throw new ErreurHttp(401, 'Pseudo ou mot de passe incorrect.');
      }
      limites.echecsPseudo.effacer(clePseudo);
      const jeton = app.comptes.ouvrirSession(compte.id, t);
      res.setHeader('Set-Cookie', cookieSession(req, jeton, SEC.dureeSessionJours * 86400));
      return { ok: true, compte: { pseudo: compte.pseudo, admin: !!compte.admin } };
    }],

    ['POST', /^\/api\/deconnexion$/, false, ({ req, res }) => {
      app.comptes.fermerSession(lireCookies(req).mdeb_session);
      res.setHeader('Set-Cookie', cookieSession(req, '', 0));
      return { ok: true };
    }],

    ['GET', /^\/api\/tableau$/, true, ({ compte, t }) => app.indicateurs.tableau(compte.id, t)],
    ['GET', /^\/api\/monde$/, true, ({ compte, t }) => app.indicateurs.monde(t, compte.id)],
    ['GET', /^\/api\/moi$/, true, ({ compte, t }) => app.indicateurs.joueur(compte.id, t)],
    ['GET', /^\/api\/economie$/, true, () => app.indicateurs.economie()],
    ['GET', /^\/api\/marches$/, true, ({ compte }) => app.indicateurs.marchesListe(compte.id)],
    ['GET', /^\/api\/filieres$/, true, () => app.indicateurs.filieres()],

    ['GET', /^\/api\/ville\/([a-z0-9-]+)$/, true, ({ m, t }) => {
      const ville = S.validerChoix(m[1], villesIds, 'Ville');
      return app.indicateurs.ville(ville, t);
    }],

    ['GET', /^\/api\/marche\/([a-z0-9-]+)\/([a-z0-9-]+)$/, true, ({ m, compte, t }) => {
      const ville = S.validerChoix(m[1], villesIds, 'Ville');
      const produit = S.validerChoix(m[2], produitsIds, 'Produit');
      return app.indicateurs.marche(ville, produit, t, compte.id);
    }],

    // Toutes les actions des joueurs sur leurs entreprises passent par cette route unique.
    // Forme vérifiée par actions-api.js, fond (propriété, faisabilité) par le moteur.
    ['POST', /^\/api\/action$/, true, ({ corps, compte, t }) => executerAction(compte, corps, t)],

    // Compatibilité P1 : passer / annuler un ordre (désormais au nom d'une entreprise, depuis un lieu).
    ['POST', /^\/api\/ordres$/, true, ({ corps, compte, t }) => executerAction(compte, { ...corps, action: 'ordre' }, t)],
    ['POST', /^\/api\/ordres\/(\d{1,12})\/annuler$/, true, ({ m, compte, t }) => executerAction(compte, { action: 'annulerOrdre', ordre: Number(m[1]) }, t)],

    ['GET', /^\/api\/entreprises$/, true, ({ compte }) => app.vues.resume(compte.id)],
    ['GET', /^\/api\/entreprise\/(e:\d{1,9})$/, true, ({ m, compte, t }) => trouve(app.vues.entreprise(compte.id, m[1], t))],
    ['GET', /^\/api\/immobilier\/([a-z0-9-]+)$/, true, ({ m, compte }) => app.vues.immobilier(S.validerChoix(m[1], villesIds, 'Ville'), compte.id)],
    ['GET', /^\/api\/logistique$/, true, ({ compte, t }) => app.vues.logistique(compte.id, t)],
    ['GET', /^\/api\/estimation\/(v\d{1,9})\/([a-z0-9-]+)$/, true, ({ m, compte }) => trouve(app.vues.estimation(compte.id, m[1], S.validerChoix(m[2], villesIds, 'Ville')))],
    ['GET', /^\/api\/fret$/, true, ({ compte, t }) => app.vues.fret(compte.id, t)],
    ['GET', /^\/api\/finances\/(e:\d{1,9})$/, true, ({ m, url, compte, t }) => {
      const periode = S.validerChoix(url.searchParams.get('periode') || 'jour', ['jour', 'semaine', 'mois'], 'Période');
      return trouve(app.vues.finances(compte.id, m[1], periode, t));
    }],
    ['GET', /^\/api\/notifications$/, true, ({ compte }) => ({ notifications: app.vues.notifications(compte.id), nonLues: app.stockage.nbNonLues(compte.id) })],
    ['POST', /^\/api\/notifications\/lues$/, true, ({ compte }) => {
      app.stockage.marquerLues(compte.id);
      return { ok: true };
    }],
    ['GET', /^\/api\/carte-entreprises$/, true, ({ compte, t }) => app.vues.carte(compte.id, t)],

    ['GET', /^\/api\/wiki$/, false, () => app.wiki.index()],
    ['GET', /^\/api\/wiki\/page$/, false, ({ url }) => {
      const id = String(url.searchParams.get('id') || '');
      const page = /^[a-z0-9/-]{1,80}$/.test(id) ? app.wiki.page(id) : null;
      if (!page) throw new ErreurHttp(404, 'Page introuvable.');
      return page;
    }],
    ['GET', /^\/api\/wiki\/recherche$/, false, ({ url }) => app.wiki.rechercher(String(url.searchParams.get('q') || '').slice(0, 100))],

    // ---------------------------------------------------------------- P3 : social
    ['GET', /^\/api\/classement$/, true, ({ compte }) => app.social.classement(compte.id)],
    ['GET', /^\/api\/annuaire$/, true, ({ t }) => app.social.annuaire(t)],
    ['GET', /^\/api\/profil\/(e:\d{1,9})$/, true, ({ m, t }) => {
      const p = app.social.profil(m[1], t);
      if (!p) throw new ErreurHttp(404, 'Entreprise introuvable (fermée ?).');
      return p;
    }],
    ['GET', /^\/api\/actus$/, true, ({ url }) => {
      const avant = url.searchParams.get('avant');
      const avantId = avant && /^\d{1,12}$/.test(avant) ? Number(avant) : null;
      return { actus: app.stockage.actus(30, avantId), evenements: app.vues.evenementsPublics() };
    }],
    ['GET', /^\/api\/messages$/, true, ({ compte }) => app.social.messagerie(compte.id)],
    ['GET', /^\/api\/messages\/([^/]{1,40})$/, true, ({ m, compte }) => {
      const c = app.social.conversation(compte.id, decodeURIComponent(m[1]));
      if (!c) throw new ErreurHttp(404, 'Joueur inconnu.');
      return c;
    }],
    ['POST', /^\/api\/messages$/, true, ({ corps, compte, t }) => ({ ok: true, ...app.social.envoyer(compte, champ(corps, 'vers') ?? null, champ(corps, 'texte'), t) })],
    // P5 : entreprises PNJ (profils publics) et réseau électrique.
    ['GET', /^\/api\/pnj$/, true, ({ t }) => app.vuesPnj.liste(t)],
    ['GET', /^\/api\/pnj\/(soc:\d{1,6})$/, true, ({ m, t }) => trouve(app.vuesPnj.profil(m[1], t))],
    ['GET', /^\/api\/reseau-electrique$/, true, ({ t }) => app.vuesPnj.reseau(t)],
    ['GET', /^\/api\/occasion$/, true, ({ compte, t }) => app.vues.occasion(compte.id, t)],

    // -------------------------------------------------------- P3 : administration
    ['GET', /^\/api\/admin\/sante$/, true, ({ compte, t }) => { exigerAdmin(compte); return app.administration.sante(t); }],
    ['GET', /^\/api\/admin\/reglages$/, true, ({ compte }) => { exigerAdmin(compte); return app.administration.reglages(); }],
    ['POST', /^\/api\/admin\/reglages$/, true, ({ corps, compte, t }) => {
      exigerAdmin(compte);
      return { ok: true, ...app.administration.modifierReglage(compte, champ(corps, 'chemin'), champ(corps, 'valeur') ?? null, champ(corps, 'motif'), t) };
    }],
    ['GET', /^\/api\/admin\/evenements$/, true, ({ compte }) => { exigerAdmin(compte); return app.administration.evenements(); }],
    ['POST', /^\/api\/admin\/evenements$/, true, ({ corps, compte, t }) => { exigerAdmin(compte); return { ok: true, ...app.administration.declencherEvenement(compte, corps, t) }; }],
    ['POST', /^\/api\/admin\/evenements\/annuler$/, true, ({ corps, compte, t }) => { exigerAdmin(compte); return { ok: true, ...app.administration.annulerEvenement(compte, champ(corps, 'id'), t) }; }],
    ['GET', /^\/api\/admin\/comptes$/, true, ({ compte }) => { exigerAdmin(compte); return app.administration.comptes(); }],
    ['POST', /^\/api\/admin\/comptes\/(\d{1,9})$/, true, ({ m, corps, compte }) => {
      exigerAdmin(compte);
      const champs = {};
      for (const c of ['suspendu', 'admin']) if (champ(corps, c) !== undefined) champs[c] = corps[c];
      return { ok: true, ...app.administration.modifierCompte(compte, Number(m[1]), champs) };
    }],
    ['POST', /^\/api\/admin\/comptes\/(\d{1,9})\/mot-de-passe$/, true, async ({ m, compte }) => {
      exigerAdmin(compte);
      return { ok: true, ...(await app.administration.reinitialiserMotDePasse(compte, Number(m[1]))) };
    }],
    ['GET', /^\/api\/admin\/sauvegardes$/, true, ({ compte }) => { exigerAdmin(compte); return app.administration.sauvegardes(); }],
    ['GET', /^\/api\/admin\/sauvegardes\/fichier$/, true, ({ url, compte }) => {
      exigerAdmin(compte);
      const nom = String(url.searchParams.get('nom') || '');
      return { __fichier: app.administration.fichierSauvegarde(nom), __nom: nom };
    }],
    ['POST', /^\/api\/admin\/sauvegardes\/restaurer$/, true, ({ corps, compte }) => { exigerAdmin(compte); return { ok: true, ...app.administration.restaurer(compte, champ(corps, 'nom')) }; }],
    ['POST', /^\/api\/admin\/reinitialiser$/, true, ({ corps, compte, t }) => { exigerAdmin(compte); return { ok: true, ...app.administration.reinitialiser(compte, champ(corps, 'confirmation'), t) }; }],
    ['POST', /^\/api\/admin\/annonce$/, true, ({ corps, compte, t }) => { exigerAdmin(compte); return { ok: true, ...app.administration.annonce(compte, champ(corps, 'titre'), champ(corps, 'texte'), t) }; }],

    ['POST', /^\/api\/admin\/sauvegarde$/, true, ({ compte }) => {
      if (!compte.admin) throw new ErreurHttp(403, 'Réservé à l\'administrateur.');
      const chemin = app.sauvegarderMaintenant('manuelle');
      return { ok: true, fichier: path.basename(chemin) };
    }],
    ['GET', /^\/api\/admin\/conditions$/, true, ({ compte }) => {
      if (!compte.admin) throw new ErreurHttp(403, 'Réservé à l\'administrateur.');
      return { capitalDepart: app.simulation.capitalDepart() / 100, capitalRegles: R.parametres.argent.capitalDepartJoueur / 100 };
    }],
    ['POST', /^\/api\/admin\/conditions$/, true, ({ corps, compte }) => {
      if (!compte.admin) throw new ErreurHttp(403, 'Réservé à l\'administrateur.');
      const capital = S.validerPrixEuros(corps.capitalDepart, 100_000_000);
      const r = app.simulation.changerCapitalDepart(capital);
      app.sauver();
      app.journal(`Capital de départ fixé à ${capital / 100} € par l'administrateur (${r.completes} joueur(s) complété(s)).`);
      return { ok: true, ...r, capital: capital / 100 };
    }],
  ];

  const tableActions = schemas(R);
  const trouve = (v) => {
    if (!v) throw new ErreurHttp(404, 'Introuvable parmi vos entreprises.');
    return v;
  };

  function executerAction(compte, corps, t) {
    const { nom, params } = validerAction(tableActions, corps);
    // Limite anti-abus : toutes les actions comptent (pas seulement les ordres).
    if (!limites.ordres.compter(compte.id, t)) throw new ErreurHttp(429, 'Trop d\'actions en une minute. Patientez un peu.');
    let res;
    try {
      res = app.simulation.action(compte.id, nom, params, t);
    } catch (e) {
      if (e instanceof TypeError || e instanceof ReferenceError) throw e; // bogue : erreur 500 journalisée
      throw new ErreurHttp(400, e.message);
    }
    app.sauver();
    if (res.marche) app.notifierMarche(res.marche.ville, res.marche.produit);
    return { ok: true, ...res };
  }

  async function gererApi(req, res, url, ip) {
    const t = app.horloge.maintenant();
    if (!limites.requetes.compter(ip, t)) throw new ErreurHttp(429, 'Trop de requêtes. Ralentissez un peu.');
    const route = routes.find(([methode, motif]) => methode === req.method && motif.test(url.pathname));
    if (!route) throw new ErreurHttp(404, 'Adresse inconnue.');
    const [methode, motif, connexionRequise, fn] = route;
    let corps = {};
    if (methode === 'POST') {
      if (req.headers['x-mdeb'] !== '1' || !origineAutorisee(req)) throw new ErreurHttp(403, 'Requête refusée.');
      corps = await lireCorps(req);
    }
    const compte = compteDe(req);
    if (connexionRequise && !compte) throw new ErreurHttp(401, 'Connexion requise.');
    const resultat = await fn({ req, res, url, ip, t, corps, compte, m: motif.exec(url.pathname) });
    if (resultat && resultat.__fichier) {
      // Téléchargement d'une sauvegarde (le chemin a été vérifié par l'administration).
      const info = fs.statSync(resultat.__fichier);
      res.writeHead(200, {
        ...ENTETES_SECURITE, 'Content-Type': 'application/octet-stream', 'Content-Length': info.size,
        'Content-Disposition': `attachment; filename="${resultat.__nom}"`, 'Cache-Control': 'no-store',
      });
      fs.createReadStream(resultat.__fichier).pipe(res);
      return;
    }
    envoyerJson(res, 200, resultat);
  }

  const serveur = http.createServer(async (req, res) => {
    const ip = ipClient(req);
    let url;
    try {
      url = new URL(req.url, 'http://local');
      if (url.pathname.startsWith('/api/')) await gererApi(req, res, url, ip);
      else servirFichier(req, res, decodeURIComponent(url.pathname));
    } catch (e) {
      const statut = e.statut || 500;
      if (statut === 500) app.journal(`ERREUR ${req.method} ${url ? url.pathname : '?'} : ${e.stack || e}`);
      if (res.headersSent) return res.end();
      if (url && url.pathname.startsWith('/api/')) envoyerJson(res, statut, { erreur: statut === 500 ? 'Erreur interne du serveur.' : e.message });
      else {
        res.writeHead(statut, { ...ENTETES_SECURITE, 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(statut === 404 ? 'Introuvable.' : 'Erreur.');
      }
    }
  });
  serveur.headersTimeout = 15000;
  serveur.requestTimeout = 20000;
  serveur.on('clientError', (err, socket) => socket.destroy());
  serveur.on('upgrade', (req, socket, tete) => {
    app.tempsReel.gererUpgrade(req, socket, tete, ipClient(req), origineAutorisee(req));
  });
  serveur.on('close', () => clearInterval(nettoyage));
  app.compteDeRequete = compteDe;
  return serveur;
}

module.exports = { creerServeurHttp, ipClient, origineAutorisee };
