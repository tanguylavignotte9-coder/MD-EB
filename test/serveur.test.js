'use strict';
// Tests du serveur exposé sur Internet : comptes, sessions, validation des entrées,
// limitation des tentatives, accès aux fichiers, temps réel.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const WebSocket = require('ws');
const { demarrerApp, client, JOUR } = require('./aide');

async function avecApp(fn, options) {
  const { app, horloge, base } = await demarrerApp(options);
  try {
    await fn({ app, horloge, base });
  } finally {
    await app.arreter();
  }
}

// Requête brute (sans normalisation de l'adresse par fetch).
function brut(base, chemin) {
  const u = new URL(base);
  return new Promise((resoudre, rejeter) => {
    http.get({ host: u.hostname, port: u.port, path: chemin }, (r) => {
      r.resume();
      r.on('end', () => resoudre(r.statusCode));
    }).on('error', rejeter);
  });
}

test('inscription : le premier compte est admin, pseudo unique, mot de passe haché', () => avecApp(async ({ app, base }) => {
  const a = client(base);
  const r1 = await a.post('/api/inscription', { pseudo: 'Alice', motDePasse: 'correct horse', ville: 'lyon' });
  assert.equal(r1.statut, 200);
  assert.equal(r1.donnees.compte.admin, true);
  const cookie = r1.entetes.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const r2 = await client(base).post('/api/inscription', { pseudo: 'Bob', motDePasse: 'motdepasse', ville: 'paris' });
  assert.equal(r2.donnees.compte.admin, false);
  const r3 = await client(base).post('/api/inscription', { pseudo: 'alice', motDePasse: 'motdepasse' });
  assert.equal(r3.statut, 409, 'pseudo déjà pris (sans tenir compte des majuscules)');
  const ligne = app.stockage.compteParPseudo('Alice');
  assert.ok(!JSON.stringify(ligne).includes('correct horse'));
  // Le joueur a reçu son capital de départ (fortune personnelle), sans stock : depuis P2,
  // toute marchandise est dans un lieu physique.
  const moi = await a.get('/api/moi');
  assert.equal(moi.donnees.argent.v, app.regles.parametres.argent.capitalDepartJoueur / 100);
  assert.equal(moi.donnees.villeDepart, 'lyon');
  assert.deepEqual(moi.donnees.entreprises, []);
}));

test('validation des entrées côté serveur', () => avecApp(async ({ base }) => {
  const c = client(base);
  for (const corps of [
    { pseudo: 'a', motDePasse: 'motdepasse' },
    { pseudo: '<script>', motDePasse: 'motdepasse' },
    { pseudo: 'Valide', motDePasse: 'court' },
    { pseudo: 'Valide', motDePasse: 'motdepasse', ville: 'atlantide' },
    { pseudo: ['Valide'], motDePasse: 'motdepasse' },
  ]) {
    const r = await c.post('/api/inscription', corps);
    assert.equal(r.statut, 400, JSON.stringify(corps));
  }
  await c.post('/api/inscription', { pseudo: 'Valide', motDePasse: 'motdepasse' });
  for (const corps of [
    { ville: 'paris', produit: 'pain', sens: 'achat', quantite: -5, prix: 3 },
    { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 1.5, prix: 3 },
    { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 5, prix: 3.001 },
    { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 5, prix: 'trois' },
    { ville: 'paris', produit: 'caviar', sens: 'achat', quantite: 5, prix: 3 },
    { ville: 'paris', produit: 'pain', sens: 'voler', quantite: 5, prix: 3 },
    { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 5, prix: 1e12 },
  ]) {
    const r = await c.post('/api/ordres', { entreprise: 'e:1', lieu: 's1', ...corps });
    assert.equal(r.statut, 400, JSON.stringify(corps));
  }
  // Actions sur les entreprises : action inconnue, champs manquants, identifiants mal formés, textes piégés.
  for (const corps of [
    { action: 'voler' },
    { action: '__proto__' },
    { action: 'fonderEntreprise', nom: 'Ma boîte', ville: 'paris' },
    { action: 'fonderEntreprise', nom: '<script>', ville: 'paris', capital: 2000 },
    { action: 'fonderEntreprise', nom: 'Ma boîte', ville: 'paris', capital: -5 },
    { action: 'employes', site: '../s1', nombre: 3 },
    { action: 'employes', site: 's1', nombre: 2.5 },
    { action: 'ajouterRegle', entreprise: 'e:1', type: 'achat', produit: 'pain', lieu: 's1' },
    { action: 'navette', vehicule: 'v1', de: 's1', vers: 's2', aller: 'tout', retour: [], remplissageMin: 50 },
  ]) {
    const r = await c.post('/api/action', corps);
    assert.equal(r.statut, 400, JSON.stringify(corps));
  }
  const r = await fetch(`${base}/api/ordres`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mdeb': '1', cookie: c.cookie }, body: '{pas du json' });
  assert.equal(r.status, 400);
  const gros = await fetch(`${base}/api/inscription`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mdeb': '1' }, body: JSON.stringify({ x: 'a'.repeat(20000) }) }).catch(() => ({ status: 413 }));
  assert.equal(gros.status, 413);
}));

test('protection contre les requêtes forgées depuis un autre site', () => avecApp(async ({ base }) => {
  const sansEntete = await fetch(`${base}/api/inscription`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pseudo: 'Pirate', motDePasse: 'motdepasse' }) });
  assert.equal(sansEntete.status, 403);
  const autreSite = await client(base).post('/api/inscription', { pseudo: 'Pirate', motDePasse: 'motdepasse' }, { origin: 'https://site-malveillant.example' });
  assert.equal(autreSite.statut, 403);
  const formulaire = await fetch(`${base}/api/inscription`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-mdeb': '1' }, body: 'pseudo=Pirate' });
  assert.equal(formulaire.status, 415);
}));

test('connexion : mauvais mot de passe, puis blocage après trop d\'essais', () => avecApp(async ({ base, horloge }) => {
  await client(base).post('/api/inscription', { pseudo: 'Carole', motDePasse: 'bonmotdepasse' });
  const c = client(base);
  assert.equal((await c.post('/api/connexion', { pseudo: 'Carole', motDePasse: 'mauvais!!' })).statut, 401);
  assert.equal((await c.post('/api/connexion', { pseudo: 'Inconnu', motDePasse: 'mauvais!!' })).statut, 401);
  for (let i = 0; i < 4; i++) await c.post('/api/connexion', { pseudo: 'Carole', motDePasse: 'mauvais!!' });
  const bloque = await c.post('/api/connexion', { pseudo: 'Carole', motDePasse: 'bonmotdepasse' });
  assert.equal(bloque.statut, 429, 'même le bon mot de passe est refusé pendant le blocage');
  horloge.avancer(16 * 60000);
  const ok = await c.post('/api/connexion', { pseudo: 'Carole', motDePasse: 'bonmotdepasse' });
  assert.equal(ok.statut, 200);
  assert.equal((await c.get('/api/tableau')).statut, 200);
  await c.post('/api/deconnexion');
  assert.equal((await c.get('/api/tableau')).statut, 401);
}));

test('limitation des inscriptions par adresse', () => avecApp(async ({ base }) => {
  const statuts = [];
  for (let i = 0; i < 4; i++) statuts.push((await client(base).post('/api/inscription', { pseudo: `Joueur${i}`, motDePasse: 'motdepasse' })).statut);
  assert.deepEqual(statuts, [200, 200, 200, 429]);
}));

test('les pages réservées exigent une connexion', () => avecApp(async ({ base }) => {
  const c = client(base);
  for (const chemin of ['/api/tableau', '/api/monde', '/api/moi', '/api/marche/paris/pain', '/api/ville/paris', '/api/economie']) {
    assert.equal((await c.get(chemin)).statut, 401, chemin);
  }
  assert.equal((await c.get('/api/wiki')).statut, 200, 'le wiki est public');
  assert.equal((await c.post('/api/ordres', { ville: 'paris', produit: 'pain', sens: 'achat', quantite: 1, prix: 1 })).statut, 401);
}));

test("aucun accès aux fichiers du PC en dehors de l'application", () => avecApp(async ({ base }) => {
  assert.equal(await brut(base, '/'), 200);
  assert.equal(await brut(base, '/js/app.js'), 200);
  for (const chemin of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/%2e%2e/etc/passwd', '/../data/mdeb.sqlite', '/js/../../server/main.js', '/.git/config', '/C:/Windows/win.ini', '/server/main.js', '/index.html%00.js']) {
    assert.equal(await brut(base, chemin), 404, chemin);
  }
  const r = await fetch(`${base}/`);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
}));

test('un ordre passé via l\'API est exécuté, persistant et visible dans le carnet', () => avecApp(async ({ app, base, horloge }) => {
  const c = client(base);
  await c.post('/api/inscription', { pseudo: 'Denis', motDePasse: 'motdepasse', ville: 'paris' });
  // Une entreprise, un local loué à Paris, une réserve (12 h de travaux).
  const f = await c.post('/api/action', { action: 'fonderEntreprise', nom: 'Denis & Fils', ville: 'paris', capital: 50000 });
  assert.equal(f.statut, 200, JSON.stringify(f.donnees));
  const ent = f.donnees.entreprise;
  const immo = await c.get('/api/immobilier/paris');
  const local = immo.donnees.emplacements.find((e) => e.taille === 'local' && e.libre);
  assert.equal((await c.post('/api/action', { action: 'acquerirEmplacement', entreprise: ent, emplacement: local.id, mode: 'location' })).statut, 200);
  const cs = await c.post('/api/action', { action: 'construireSite', entreprise: ent, emplacement: local.id, type: 'reserve' });
  assert.equal(cs.statut, 200, JSON.stringify(cs.donnees));
  const site = cs.donnees.site;
  // Pendant les travaux, on ne peut rien y livrer.
  const tropTot = await c.post('/api/ordres', { entreprise: ent, lieu: site, ville: 'paris', produit: 'pain', sens: 'achat', quantite: 5, prix: 3 });
  assert.equal(tropTot.statut, 400);
  // (P4 : le site neuf est un chantier qui ne reçoit que ses matériaux ; le message a changé.)
  assert.match(tropTot.donnees.erreur, /pas encore en service|ne reçoit que ses matériaux/);
  // P4 : on fait livrer les matériaux du chantier (béton, acier, planches), achetés à Paris.
  horloge.avancer(10 * 60000);
  app.tic();
  for (const [produit, q] of Object.entries(app.simulation.regles.siteParId.reserve.construction.materiaux)) {
    const m = await c.get(`/api/marche/paris/${produit}`);
    const prix = m.donnees.carnet.ventes[0].prix.v * 2;
    const o = await c.post('/api/ordres', { entreprise: ent, lieu: site, ville: 'paris', produit, sens: 'achat', quantite: q, prix });
    assert.equal(o.statut, 200, JSON.stringify(o.donnees));
    assert.equal(o.donnees.execute, q, `${produit} livré au chantier`);
  }
  horloge.avancer(13 * 3600000); // 13 h : travaux (12 h) finis, les boulangeries ont du pain en vente
  app.tic();
  const marche = await c.get('/api/marche/paris/pain');
  const meilleur = marche.donnees.carnet.ventes[0].prix.v;
  assert.deepEqual(marche.donnees.moi.entreprises[0].lieux.map((l) => l.id), [site]);
  const r = await c.post('/api/ordres', { entreprise: ent, lieu: site, ville: 'paris', produit: 'pain', sens: 'achat', quantite: 50, prix: meilleur + 0.5 });
  assert.equal(r.statut, 200, JSON.stringify(r.donnees));
  assert.equal(r.donnees.execute, 50);
  assert.equal(r.donnees.echanges[0].prix, meilleur, 'exécuté au prix du vendeur');
  assert.equal(app.simulation.etat.sites[site].stocks.pain, 50, 'le pain est physiquement dans la réserve');
  const r2 = await c.post('/api/ordres', { entreprise: ent, lieu: site, ville: 'paris', produit: 'pain', sens: 'vente', quantite: 3, prix: 99.99 });
  assert.equal(r2.donnees.reste, 3);
  const apres = await c.get('/api/marche/paris/pain');
  assert.equal(apres.donnees.moi.ordres.length, 1);
  assert.ok(apres.donnees.carnet.ventes.some((n) => n.moi));
  // Toutes les valeurs affichées sont des valeurs expliquées (valeur, unité, lignes, lien wiki).
  const fin = await c.get(`/api/finances/${ent}?periode=jour`);
  for (const e of [apres.donnees.prix, apres.donnees.moi.entreprises[0].tresorerie, apres.donnees.producteur.cout, fin.donnees.tresorerie, fin.donnees.compteDeResultat.resultat, fin.donnees.bilan.totalActif]) {
    assert.ok('v' in e && 'u' in e && Array.isArray(e.l) && e.l.length > 0 && typeof e.w === 'string', JSON.stringify(e).slice(0, 80));
  }
  assert.equal(fin.donnees.bilan.equilibre, true, 'actif = passif');
  const id = apres.donnees.moi.ordres[0].id;
  assert.equal((await c.post(`/api/ordres/${id}/annuler`)).statut, 200);
  assert.equal((await c.post(`/api/ordres/${id}/annuler`)).statut, 400);
  const moi = await c.get('/api/moi');
  // (P4 : l'historique contient aussi les achats de matériaux du chantier ; on regarde le pain.)
  const pain = moi.donnees.historique.filter((x) => x.produit === 'Pain');
  assert.equal(pain.length, 1, JSON.stringify(moi.donnees.historique));
  assert.equal(pain[0].sens, 'achat');
  assert.equal(pain[0].entreprise, 'Denis & Fils');

  // Sécurité : un autre joueur ne peut ni lire ni utiliser l'entreprise de Denis.
  const intrus = client(base);
  await intrus.post('/api/inscription', { pseudo: 'Intrus', motDePasse: 'motdepasse', ville: 'paris' });
  assert.equal((await intrus.get(`/api/entreprise/${ent}`)).statut, 404);
  assert.equal((await intrus.get(`/api/finances/${ent}`)).statut, 404);
  for (const corps of [
    { action: 'dividende', entreprise: ent, montant: 100 },
    { action: 'employes', site, nombre: 1 },
    { action: 'ordre', entreprise: ent, lieu: site, ville: 'paris', produit: 'pain', sens: 'vente', quantite: 1, prix: 0.01 },
    { action: 'transferer', depuis: site, vers: site, produit: 'pain', quantite: 1 },
  ]) {
    const x = await intrus.post('/api/action', corps);
    assert.equal(x.statut, 400, JSON.stringify(corps));
    assert.match(x.donnees.erreur, /introuvable|Lieu inconnu/i);
  }
  // Même avec sa propre entreprise, il ne peut pas vendre depuis le lieu de Denis.
  const e2 = (await intrus.post('/api/action', { action: 'fonderEntreprise', nom: 'Intrus SA', ville: 'paris', capital: 2000 })).donnees.entreprise;
  const vol = await intrus.post('/api/ordres', { entreprise: e2, lieu: site, ville: 'paris', produit: 'pain', sens: 'vente', quantite: 1, prix: 0.01 });
  assert.equal(vol.statut, 400);
  assert.equal(app.simulation.etat.sites[site].stocks.pain, 50);
  // Notifications : l'ordre manuel exécuté a été notifié à Denis, pas à l'intrus.
  assert.ok((await c.get('/api/notifications')).donnees.notifications.length >= 1);
  assert.equal((await intrus.get('/api/notifications')).donnees.notifications.length, 0);
}));

test('temps réel : connexion refusée sans session, acceptée avec, nouvelles diffusées', () => avecApp(async ({ app, base, horloge }) => {
  const url = base.replace('http', 'ws') + '/ws';
  const refus = await new Promise((resoudre) => {
    const ws = new WebSocket(url);
    ws.on('unexpected-response', (_req, res) => resoudre(res.statusCode));
    ws.on('open', () => resoudre('ouvert'));
    ws.on('error', () => {});
  });
  assert.equal(refus, 401);

  const c = client(base);
  await c.post('/api/inscription', { pseudo: 'Emma', motDePasse: 'motdepasse' });
  const ws = new WebSocket(url, { headers: { cookie: c.cookie } });
  const messages = [];
  await new Promise((resoudre, rejeter) => {
    ws.on('message', (m) => {
      messages.push(JSON.parse(m));
      if (messages.some((x) => x.type === 'pas')) resoudre();
    });
    ws.on('open', () => {
      horloge.avancer(5 * 60000);
      app.tic();
    });
    ws.on('error', rejeter);
  });
  assert.ok(messages.some((m) => m.type === 'connectes' && m.pseudos.includes('Emma')));
  const pas = messages.find((m) => m.type === 'pas');
  assert.ok(typeof pas.prix['paris|pain'] === 'number');
  assert.deepEqual(app.connectes(), ['Emma']);
  ws.close();
  const autre = new WebSocket(url, { headers: { cookie: c.cookie, origin: 'https://site-malveillant.example' } });
  const statut = await new Promise((resoudre) => {
    autre.on('unexpected-response', (_req, res) => resoudre(res.statusCode));
    autre.on('open', () => resoudre('ouvert'));
    autre.on('error', () => {});
  });
  assert.equal(statut, 403);
}));

test("sauvegarde manuelle réservée à l'administrateur", async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'mdeb-sauv-'));
  try {
    await avecApp(async ({ base }) => {
      const admin = client(base);
      await admin.post('/api/inscription', { pseudo: 'Admin', motDePasse: 'motdepasse' });
      const joueur = client(base);
      await joueur.post('/api/inscription', { pseudo: 'Joueur', motDePasse: 'motdepasse' });
      assert.equal((await joueur.post('/api/admin/sauvegarde')).statut, 403);
      const r = await admin.post('/api/admin/sauvegarde');
      assert.equal(r.statut, 200);
      assert.ok(fs.existsSync(path.join(dossier, r.donnees.fichier)));
    }, { dossierSauvegardes: dossier });
  } finally {
    fs.rmSync(dossier, { recursive: true, force: true });
  }
});
